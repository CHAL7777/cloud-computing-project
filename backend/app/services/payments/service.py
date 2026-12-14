"""Checkout, verification and webhook handling.

Golden rule: a course is unlocked only after OUR server asks the gateway "did tx X really
succeed, for amount Y, in currency Z?" A redirect to a success page, a query-string
`status=success`, or a webhook body are all just hints that trigger that check.
"""

import json
import logging
import uuid
from collections.abc import Mapping
from decimal import Decimal

from app.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    UpstreamError,
    ValidationFailedError,
)
from app.repositories.common import utc_now
from app.repositories.payments import PaymentRepository
from app.repositories.users import UserRepository
from app.security.tokens import Principal
from app.services.courses import CourseService
from app.services.enrollments import EnrollmentService
from app.services.payments.gateway import CheckoutRequest, PaymentGateway

logger = logging.getLogger(__name__)


class PaymentService:
    def __init__(self, payments: PaymentRepository, gateway: PaymentGateway,
                 courses: CourseService, enrollments: EnrollmentService,
                 users: UserRepository, public_api_url: str, frontend_url: str) -> None:
        self._payments = payments
        self.gateway = gateway
        self._courses = courses
        self._enrollments = enrollments
        self._users = users
        self._api_url = public_api_url.rstrip("/")
        self._frontend_url = frontend_url.rstrip("/")

    def start_checkout(self, principal: Principal, course_id: str) -> dict:
        if principal.role != "STUDENT":
            raise ForbiddenError("Only students can buy courses")
        course = self._courses.get_visible(principal, course_id)
        if course["status"] != "PUBLISHED":
            raise ConflictError("Course is not published")
        if course["priceETB"] <= 0:
            raise ConflictError("This course is free; enroll directly")
        if self._enrollments.is_enrolled(principal.user_id, course_id):
            raise ConflictError("Already enrolled")

        user = self._users.get(principal.user_id) or {}
        first, _, last = (user.get("fullName") or "EduStream Student").partition(" ")
        tx_ref = f"edu-{uuid.uuid4().hex}"
        now = utc_now()
        payment = {
            "txRef": tx_ref,
            "userId": principal.user_id,
            "courseId": course_id,
            "courseTitle": course["title"],
            "amount": course["priceETB"],  # price is copied: later price edits do not apply
            "currency": "ETB",
            "gateway": self.gateway.name,
            "status": "PENDING",
            "createdAt": now,
            "updatedAt": now,
        }
        self._payments.create(payment)
        request = CheckoutRequest(
            tx_ref=tx_ref,
            amount=course["priceETB"],
            currency="ETB",
            email=user.get("email") or principal.email or "student@example.com",
            first_name=first,
            last_name=last or first,
            callback_url=f"{self._api_url}/payments/webhook/{self.gateway.name.lower()}",
            return_url=f"{self._frontend_url}/checkout/return?tx_ref={tx_ref}",
        )
        try:
            checkout_url = self.gateway.initialize(request)
        except UpstreamError:
            self._payments.mark_failed(tx_ref, "Gateway initialization failed")
            raise
        self._payments.set_checkout_url(tx_ref, checkout_url)
        logger.info("checkout started", extra={"tx_ref": tx_ref, "course_id": course_id})
        return {"txRef": tx_ref, "checkoutUrl": checkout_url, "amount": payment["amount"],
                "currency": "ETB", "status": "PENDING"}

    def get_for_user(self, principal: Principal, tx_ref: str) -> dict:
        payment = self._payments.get(tx_ref)
        # Someone else's payment looks exactly like a missing one: no existence leak.
        if not payment or payment["userId"] != principal.user_id:
            raise NotFoundError("Payment not found")
        return public_payment(payment)

    def verify_for_user(self, principal: Principal, tx_ref: str) -> dict:
        self.get_for_user(principal, tx_ref)
        return self.confirm(tx_ref)

    def confirm(self, tx_ref: str) -> dict:
        """Idempotent: safe to call any number of times, from any trigger."""
        payment = self._payments.get(tx_ref)
        if not payment:
            raise NotFoundError("Payment not found")
        if payment["status"] != "PENDING":
            return public_payment(payment)

        result = self.gateway.verify(tx_ref)  # the only source of truth
        if result.status == "pending":
            return public_payment(payment)
        if result.status == "failed":
            self._payments.mark_failed(tx_ref, "Gateway reported the payment as failed")
            return public_payment(self._payments.get(tx_ref))

        if (result.tx_ref != tx_ref or result.currency != payment["currency"]
                or result.amount is None or result.amount != Decimal(payment["amount"])):
            logger.warning("payment verification mismatch", extra={
                "tx_ref": tx_ref, "expected": payment["amount"],
                "got_amount": str(result.amount), "got_currency": result.currency})
            self._payments.mark_failed(tx_ref, "Amount, currency or reference mismatch")
            return public_payment(self._payments.get(tx_ref))

        enrollment = {
            "userId": payment["userId"],
            "courseId": payment["courseId"],
            "courseTitle": payment.get("courseTitle", ""),
            "paymentRef": tx_ref,
            "paymentGateway": payment["gateway"],
            "accessStatus": "ACTIVE",
            "enrolledAt": utc_now(),
        }
        activated = self._payments.complete_and_enroll(payment, result.reference, enrollment)
        logger.info("payment confirmed", extra={"tx_ref": tx_ref, "activated_now": activated})
        return public_payment(self._payments.get(tx_ref))

    def handle_webhook(self, provider: str, raw_body: bytes, headers: Mapping[str, str]) -> dict:
        if provider != self.gateway.name.lower():
            raise NotFoundError("Unknown payment provider")
        if not self.gateway.webhook_signature_valid(raw_body, headers):
            logger.warning("webhook rejected: bad signature", extra={"provider": provider})
            raise UnauthorizedError("Invalid webhook signature")
        try:
            payload = json.loads(raw_body)
        except json.JSONDecodeError as exc:
            raise ValidationFailedError("Webhook body is not JSON") from exc
        tx_ref = payload.get("tx_ref") or payload.get("trx_ref")
        if not tx_ref:
            raise ValidationFailedError("Webhook has no tx_ref")
        if not self._payments.get(tx_ref):
            logger.warning("webhook for unknown tx_ref", extra={"tx_ref": tx_ref})
            return {"received": True, "known": False}
        return {"received": True, "known": True, "payment": self.confirm(tx_ref)}


def public_payment(payment: dict | None) -> dict:
    assert payment is not None  # noqa: S101
    keys = ("txRef", "courseId", "courseTitle", "amount", "currency", "gateway", "status",
            "checkoutUrl", "failureReason", "createdAt", "verifiedAt")
    return {k: payment[k] for k in keys if k in payment}
