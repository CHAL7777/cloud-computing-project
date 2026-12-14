"""JWT issuing (local development) and verification (local or Amazon Cognito).

Design: the API *verifies* tokens the same way in every environment — RS256 signature,
issuer, audience/client, expiry, role claim. Only the source of the public key changes:

* local   -> this API holds an RSA key pair, signs tokens on /auth/login and publishes the
             public key at /.well-known/jwks.json (LocalStack's free plan has no Cognito).
* cognito -> Amazon Cognito signs tokens; the public keys are fetched from the user pool's
             JWKS URL. No private key exists in the API at all.
"""

import base64
import hashlib
import time
from dataclasses import dataclass
from typing import Literal, Protocol

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

from app.errors import UnauthorizedError, UpstreamError

Role = Literal["STUDENT", "INSTRUCTOR"]
ROLES: tuple[Role, ...] = ("STUDENT", "INSTRUCTOR")


@dataclass(frozen=True)
class Principal:
    """The authenticated caller, as proven by a verified token."""

    user_id: str
    role: Role
    email: str | None = None


class MissingRoleError(UnauthorizedError):
    """A genuine token whose user has no role (e.g. not in a Cognito role group)."""


class TokenVerifier(Protocol):
    def verify(self, token: str) -> Principal: ...


def generate_private_key_pem() -> str:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()


class LocalTokenService:
    """Issues and verifies tokens with a locally held RSA key (development only)."""

    algorithm = "RS256"

    def __init__(self, private_key_pem: str, issuer: str, audience: str, ttl_seconds: int):
        self._private_key = serialization.load_pem_private_key(
            private_key_pem.encode(), password=None
        )
        self._public_key = self._private_key.public_key()
        der = self._public_key.public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )
        self.kid = base64.urlsafe_b64encode(hashlib.sha256(der).digest()[:12]).decode().rstrip("=")
        self.issuer, self.audience, self.ttl_seconds = issuer, audience, ttl_seconds

    def issue(self, user_id: str, role: Role, email: str) -> tuple[str, int]:
        now = int(time.time())
        claims = {
            "iss": self.issuer,
            "aud": self.audience,
            "sub": user_id,
            "email": email,
            "role": role,
            "iat": now,
            "nbf": now,
            "exp": now + self.ttl_seconds,
        }
        token = jwt.encode(claims, self._private_key, self.algorithm, headers={"kid": self.kid})
        return token, self.ttl_seconds

    def jwks(self) -> dict:
        jwk = RSAAlgorithm.to_jwk(self._public_key, as_dict=True)
        jwk.update({"kid": self.kid, "use": "sig", "alg": self.algorithm})
        return {"keys": [jwk]}

    def verify(self, token: str) -> Principal:
        claims = _decode(
            token,
            key=self._public_key,
            issuer=self.issuer,
            audience=self.audience,
        )
        return _principal(claims, role=claims.get("role"))


class CognitoTokenVerifier:
    """Verifies Amazon Cognito *access* tokens (production)."""

    def __init__(self, region: str, user_pool_id: str, app_client_id: str, jwks_client=None):
        self.issuer = f"https://cognito-idp.{region}.amazonaws.com/{user_pool_id}"
        self.app_client_id = app_client_id
        # PyJWKClient downloads the pool's public keys once per Lambda container (cold
        # start) and caches them, selecting one by "kid". Tests inject their own key source.
        self._jwks = jwks_client or jwt.PyJWKClient(
            f"{self.issuer}/.well-known/jwks.json", cache_keys=True, timeout=5
        )

    def verify(self, token: str) -> Principal:
        try:
            signing_key = self._jwks.get_signing_key_from_jwt(token).key
        except jwt.PyJWKClientConnectionError as exc:
            # Cognito's key endpoint unreachable: a server-side outage, not a bad token —
            # a 401 here would make every client sign its user out.
            raise UpstreamError("Cannot verify sign-in right now. Please retry.") from exc
        except (jwt.PyJWKClientError, jwt.DecodeError) as exc:
            raise UnauthorizedError("Unknown signing key") from exc
        # Cognito access tokens carry no "aud"; the app client is in "client_id" instead.
        claims = _decode(token, key=signing_key, issuer=self.issuer, audience=None)
        if claims.get("token_use") != "access" or claims.get("client_id") != self.app_client_id:
            raise UnauthorizedError("Token was not issued for this application")
        groups = claims.get("cognito:groups") or []
        role = next((r for r in ("INSTRUCTOR", "STUDENT") if r in groups), None)
        return _principal(claims, role=role)


def _decode(token: str, key, issuer: str, audience: str | None) -> dict:
    try:
        return jwt.decode(
            token,
            key=key,
            algorithms=["RS256"],  # never accept "none" or HS256 with a public key
            issuer=issuer,
            audience=audience,
            options={"require": ["exp", "iat", "sub", "iss"], "verify_aud": audience is not None},
            leeway=30,
        )
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Invalid token") from exc


def _principal(claims: dict, role: str | None) -> Principal:
    if role not in ROLES:
        raise MissingRoleError("Token has no valid role")
    return Principal(user_id=claims["sub"], role=role, email=claims.get("email"))
