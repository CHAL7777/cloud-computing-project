"""Composition root: builds every repository and service once per process.

In Lambda, module-level state survives between invocations of a warm container, so AWS
clients and keys are created once (cold start) and reused — not rebuilt per request.
"""

import logging
from dataclasses import dataclass
from functools import lru_cache

from app import aws
from app.config import Settings, get_settings
from app.repositories.courses import CourseRepository
from app.repositories.enrollments import EnrollmentRepository
from app.repositories.lessons import LessonRepository
from app.repositories.payments import PaymentRepository
from app.repositories.users import UserRepository
from app.security.tokens import (
    CognitoTokenVerifier,
    LocalTokenService,
    TokenVerifier,
    generate_private_key_pem,
)
from app.services.auth import AuthService, CognitoAuthService, LocalAuthService
from app.services.courses import CourseService
from app.services.enrollments import EnrollmentService
from app.services.identity import CognitoIdentity
from app.services.lessons import LessonService
from app.services.payments.chapa import ChapaGateway
from app.services.payments.gateway import PaymentGateway
from app.services.payments.mock import MockGateway
from app.services.payments.service import PaymentService
from app.services.storage import StorageService

logger = logging.getLogger(__name__)


@dataclass
class Container:
    settings: Settings
    users: UserRepository
    local_tokens: LocalTokenService | None
    token_verifier: TokenVerifier
    auth: AuthService
    courses: CourseService
    enrollments: EnrollmentService
    lessons: LessonService
    storage: StorageService
    payments: PaymentService
    gateway: PaymentGateway


def _token_services(s: Settings) -> tuple[LocalTokenService | None, TokenVerifier]:
    if s.auth_mode == "cognito":
        if not (s.cognito_user_pool_id and s.cognito_app_client_id):
            raise RuntimeError("AUTH_MODE=cognito requires COGNITO_USER_POOL_ID and APP_CLIENT_ID")
        return None, CognitoTokenVerifier(s.aws_region, s.cognito_user_pool_id,
                                          s.cognito_app_client_id)
    direct = s.jwt_private_key_pem.get_secret_value() if s.jwt_private_key_pem else None
    pem = aws.resolve_secret(s, direct, s.jwt_private_key_secret_id)
    if not pem:
        if not s.is_local_like:
            raise RuntimeError("No JWT signing key configured")
        logger.warning("no JWT key configured: using an ephemeral key (tokens reset on restart)")
        pem = generate_private_key_pem()
    service = LocalTokenService(pem, s.jwt_issuer, s.jwt_audience, s.jwt_ttl_seconds)
    return service, service


def _gateway(s: Settings, dynamodb) -> PaymentGateway:
    if s.payment_gateway == "chapa":
        direct = s.chapa_secret_key.get_secret_value() if s.chapa_secret_key else None
        key = aws.resolve_secret(s, direct, s.chapa_secret_key_secret_id)
        if not key:
            raise RuntimeError("PAYMENT_GATEWAY=chapa requires a Chapa secret key")
        hook = s.chapa_webhook_secret.get_secret_value() if s.chapa_webhook_secret else None
        webhook = aws.resolve_secret(s, hook, s.chapa_webhook_secret_secret_id)
        return ChapaGateway(s.chapa_base_url, key, webhook)
    if not s.is_local_like:
        raise RuntimeError("The mock payment gateway is only allowed in local/test")
    return MockGateway(dynamodb.Table(s.mock_gateway_table), s.public_api_url,
                       s.mock_webhook_secret.get_secret_value(), s.mock_gateway_webhook_url)


def _auth_service(s: Settings, users: UserRepository, local_tokens: LocalTokenService | None,
                  verifier: TokenVerifier) -> AuthService:
    if local_tokens is not None:
        return LocalAuthService(users, local_tokens)
    identity = CognitoIdentity(aws.cognito_client(s), s.cognito_user_pool_id or "",
                               s.cognito_app_client_id or "")
    return CognitoAuthService(users, identity, verifier)


def build_container(s: Settings) -> Container:
    dynamodb = aws.dynamodb_resource(s)
    users = UserRepository(dynamodb.Table(s.users_table))
    courses_repo = CourseRepository(dynamodb.Table(s.courses_table))
    lessons_repo = LessonRepository(dynamodb.Table(s.lessons_table))
    enrollments_repo = EnrollmentRepository(dynamodb.Table(s.enrollments_table))
    payments_repo = PaymentRepository(dynamodb.Table(s.payments_table), s.enrollments_table)
    storage = StorageService(aws.s3_client(s), aws.s3_presign_client(s),
                             s.raw_bucket, s.processed_bucket)

    local_tokens, verifier = _token_services(s)
    courses = CourseService(courses_repo, lessons_repo, users)
    enrollments = EnrollmentService(enrollments_repo, courses)
    lessons = LessonService(lessons_repo, courses, enrollments, storage,
                            s.max_video_bytes, s.max_document_bytes,
                            s.upload_url_ttl_seconds, s.media_url_ttl_seconds)
    gateway = _gateway(s, dynamodb)
    payments = PaymentService(payments_repo, gateway, courses, enrollments, users,
                              s.public_api_url, s.frontend_url)
    return Container(
        settings=s, users=users, local_tokens=local_tokens, token_verifier=verifier,
        auth=_auth_service(s, users, local_tokens, verifier), courses=courses,
        enrollments=enrollments,
        lessons=lessons, storage=storage, payments=payments, gateway=gateway,
    )


@lru_cache
def get_container() -> Container:
    return build_container(get_settings())
