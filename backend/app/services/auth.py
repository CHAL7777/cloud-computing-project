"""Registration, sign-in and session management.

Two interchangeable implementations behind one interface, chosen by AUTH_MODE:

* LocalAuthService   — this API stores scrypt password hashes and signs its own RS256
                       tokens. For LocalStack (whose free plan has no Cognito) and tests.
* CognitoAuthService — Amazon Cognito stores the credentials, verifies the e-mail address,
                       issues and refreshes tokens, and handles password resets. The API
                       keeps only the profile (name, role) in DynamoDB, keyed by the
                       Cognito user's `sub`, which is also the token's subject.

The routes and the frontend are identical for both; a response tells the client whether
an e-mail confirmation step is needed (`confirmationRequired`).
"""

import logging
from typing import Protocol

from app.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    NotSupportedError,
    UnauthorizedError,
)
from app.repositories.common import new_id, utc_now
from app.repositories.users import UserRepository, normalize_email
from app.security.passwords import DUMMY_HASH, hash_password, verify_password
from app.security.tokens import LocalTokenService, MissingRoleError, Role, TokenVerifier
from app.services.identity import CognitoIdentity, Tokens

logger = logging.getLogger(__name__)


class AuthService(Protocol):
    def register(self, full_name: str, email: str, password: str, role: Role) -> dict: ...
    def login(self, email: str, password: str) -> dict: ...
    def confirm(self, email: str, code: str) -> None: ...
    def resend_code(self, email: str) -> None: ...
    def refresh(self, refresh_token: str) -> dict: ...
    def logout(self, refresh_token: str | None) -> None: ...
    def forgot_password(self, email: str) -> None: ...
    def reset_password(self, email: str, code: str, new_password: str) -> None: ...


def public_user(user: dict | None) -> dict:
    """Never return the password hash."""
    assert user is not None  # noqa: S101 — callers pass an existing user
    return {k: user[k] for k in ("userId", "fullName", "email", "role", "createdAt")}


def _session(
    access_token: str, expires_in: int, user: dict, refresh_token: str | None = None
) -> dict:
    session = {
        "accessToken": access_token,
        "tokenType": "Bearer",
        "expiresIn": expires_in,
        "user": public_user(user),
    }
    if refresh_token:
        session["refreshToken"] = refresh_token
    return session


# ---- Local mode ------------------------------------------------------------------------------
class LocalAuthService:
    def __init__(self, users: UserRepository, tokens: LocalTokenService) -> None:
        self._users = users
        self._tokens = tokens

    def register(self, full_name: str, email: str, password: str, role: Role) -> dict:
        user = {
            "userId": new_id("usr"),
            "fullName": full_name.strip(),
            "email": email,
            "role": role,
            "passwordHash": hash_password(password),
            "createdAt": utc_now(),
        }
        self._users.create(user)
        logger.info("user registered", extra={"user_id": user["userId"], "role": role})
        return {**public_user(self._users.get(user["userId"])), "confirmationRequired": False}

    def login(self, email: str, password: str) -> dict:
        user = self._users.get_by_email(email)
        # Always run the hash check so both failure paths take the same time.
        valid = verify_password(password, user["passwordHash"] if user else DUMMY_HASH)
        if not user or not valid:
            logger.info("login failed")
            raise UnauthorizedError("Invalid e-mail or password")
        token, ttl = self._tokens.issue(user["userId"], user["role"], user["email"])
        return _session(token, ttl, user)

    def logout(self, refresh_token: str | None) -> None:
        """Local tokens are short-lived and stateless; the client simply forgets them."""

    def confirm(self, email: str, code: str) -> None:
        raise NotSupportedError("E-mail verification needs Amazon Cognito (AUTH_MODE=cognito)")

    def resend_code(self, email: str) -> None:
        self.confirm(email, "")

    def refresh(self, refresh_token: str) -> dict:
        raise NotSupportedError("Session refresh needs Amazon Cognito; sign in again")

    def forgot_password(self, email: str) -> None:
        raise NotSupportedError("Password reset needs Amazon Cognito (AUTH_MODE=cognito)")

    def reset_password(self, email: str, code: str, new_password: str) -> None:
        self.forgot_password(email)


# ---- Cognito mode ----------------------------------------------------------------------------
class CognitoAuthService:
    def __init__(
        self, users: UserRepository, identity: CognitoIdentity, verifier: TokenVerifier
    ) -> None:
        self._users = users
        self._idp = identity
        self._verifier = verifier

    def register(self, full_name: str, email: str, password: str, role: Role) -> dict:
        email = normalize_email(email)
        try:
            result = self._idp.sign_up(email, password, full_name.strip())
        except ConflictError:
            # Someone signed up with this address but never entered the code (closed the
            # tab, typo'd the password...). Whoever controls the inbox may start over;
            # confirmed accounts are never touched.
            existing = self._idp.status(email)
            if not existing or existing[1] != "UNCONFIRMED":
                raise
            self._idp.delete_user(existing[0])
            self._users.delete(existing[0], email)
            result = self._idp.sign_up(email, password, full_name.strip())

        user = {
            "userId": result.user_sub,
            "fullName": full_name.strip(),
            "email": email,
            "role": role,
            "createdAt": utc_now(),
        }
        try:
            self._idp.add_to_group(result.user_sub, role)
            self._users.put_profile(user)
        except Exception:
            # Undo the Cognito user so the person can simply try again.
            logger.exception("registration failed after sign-up; rolling back")
            self._idp.delete_user(result.user_sub)
            raise
        logger.info("user registered", extra={"user_id": result.user_sub, "role": role})
        return {
            **public_user(user),
            "confirmationRequired": not result.confirmed,
            "codeDeliveryDestination": result.destination,
        }

    def confirm(self, email: str, code: str) -> None:
        self._idp.confirm(normalize_email(email), code)

    def resend_code(self, email: str) -> None:
        self._idp.resend_code(normalize_email(email))

    def login(self, email: str, password: str) -> dict:
        tokens = self._idp.password_auth(normalize_email(email), password)
        return self._open_session(tokens)

    def refresh(self, refresh_token: str) -> dict:
        tokens = self._idp.refresh(refresh_token)
        # Cognito does not rotate refresh tokens by default: the client keeps its current one.
        return self._open_session(tokens)

    def logout(self, refresh_token: str | None) -> None:
        if refresh_token:
            self._idp.revoke(refresh_token)

    def forgot_password(self, email: str) -> None:
        self._idp.forgot_password(normalize_email(email))

    def reset_password(self, email: str, code: str, new_password: str) -> None:
        self._idp.reset_password(normalize_email(email), code, new_password)

    def _open_session(self, tokens: Tokens) -> dict:
        try:
            principal = self._verifier.verify(tokens.access_token)
        except MissingRoleError as exc:
            # A valid Cognito login without a role group: the registration did not finish.
            logger.error("cognito user has no role group")
            raise ForbiddenError("This account is not fully set up. Contact support.") from exc
        user = self._users.get(principal.user_id) or self._restore_profile(
            principal.user_id, principal.role
        )
        return _session(tokens.access_token, tokens.expires_in, user, tokens.refresh_token)

    def _restore_profile(self, user_id: str, role: Role) -> dict:
        """Recreate a missing DynamoDB profile from Cognito (e.g. after a table restore)."""
        attributes = self._idp.profile(user_id)
        email = attributes.get("email")
        if not email:
            raise AppError("Account profile is incomplete")
        user = {
            "userId": user_id,
            "fullName": attributes.get("name") or email.split("@")[0],
            "email": normalize_email(email),
            "role": role,
            "createdAt": utc_now(),
        }
        self._users.put_profile(user)
        logger.warning("restored missing user profile", extra={"user_id": user_id})
        return user
