"""Amazon Cognito user pool client: sign-up, e-mail verification, sign-in, password reset.

The browser never talks to Cognito directly: it calls this API, which calls Cognito with
the app client id (a *public* client — no client secret exists to leak). That keeps the
frontend contract identical in local and Cognito mode, and lets the API assign roles:
the role is a Cognito *group* that only this API (with IAM admin rights) can set, so a
user cannot promote themselves to INSTRUCTOR by editing an attribute.

Every Cognito error is translated into the API's own error types here, so callers never
see botocore exceptions, and so "unknown e-mail" and "wrong password" stay
indistinguishable (no account enumeration).
"""

import logging
from dataclasses import dataclass

from botocore.exceptions import ClientError

from app.errors import (
    AppError,
    ConflictError,
    EmailNotConfirmedError,
    ForbiddenError,
    TooManyRequestsError,
    UnauthorizedError,
    UpstreamError,
    ValidationFailedError,
)

logger = logging.getLogger(__name__)

_THROTTLED = {
    "LimitExceededException",
    "TooManyRequestsException",
    "TooManyFailedAttemptsException",
}
_INVALID_CREDENTIALS = "Invalid e-mail or password"
_WRONG_CODE = "That code is not correct. Check the latest e-mail we sent you."


@dataclass(frozen=True)
class SignUpResult:
    user_sub: str
    confirmed: bool
    destination: str | None  # masked, e.g. "a***@e***"


@dataclass(frozen=True)
class Tokens:
    access_token: str
    expires_in: int
    refresh_token: str | None


def _code(exc: ClientError) -> str:
    return exc.response.get("Error", {}).get("Code", "")


def _message(exc: ClientError) -> str:
    return exc.response.get("Error", {}).get("Message", "")


class CognitoIdentity:
    def __init__(self, client, user_pool_id: str, app_client_id: str) -> None:
        self._client = client
        self._pool = user_pool_id
        self._app = app_client_id

    # ---- Sign-up and verification ---------------------------------------------------------
    def sign_up(self, email: str, password: str, full_name: str) -> SignUpResult:
        try:
            result = self._client.sign_up(
                ClientId=self._app,
                Username=email,
                Password=password,
                UserAttributes=[
                    {"Name": "email", "Value": email},
                    {"Name": "name", "Value": full_name},
                ],
            )
        except ClientError as exc:
            code = _code(exc)
            if code == "UsernameExistsException":
                raise ConflictError("An account with this e-mail already exists") from exc
            if code == "InvalidPasswordException":
                raise ValidationFailedError(_password_message(exc)) from exc
            if code == "InvalidParameterException":
                raise ValidationFailedError(_message(exc) or "Invalid sign-up details") from exc
            raise self._unexpected("SignUp", exc) from exc
        delivery = result.get("CodeDeliveryDetails") or {}
        return SignUpResult(
            result["UserSub"], bool(result.get("UserConfirmed")), delivery.get("Destination")
        )

    def status(self, email: str) -> tuple[str, str] | None:
        """(username/sub, status) of an existing user, or None."""
        try:
            user = self._client.admin_get_user(UserPoolId=self._pool, Username=email)
        except ClientError as exc:
            if _code(exc) == "UserNotFoundException":
                return None
            raise self._unexpected("AdminGetUser", exc) from exc
        return user["Username"], user["UserStatus"]

    def profile(self, email_or_sub: str) -> dict:
        """Standard attributes (email, name, sub) of a user."""
        try:
            user = self._client.admin_get_user(UserPoolId=self._pool, Username=email_or_sub)
        except ClientError as exc:
            raise self._unexpected("AdminGetUser", exc) from exc
        return {a["Name"]: a["Value"] for a in user.get("UserAttributes", [])}

    def add_to_group(self, username: str, group: str) -> None:
        try:
            self._client.admin_add_user_to_group(
                UserPoolId=self._pool, Username=username, GroupName=group
            )
        except ClientError as exc:
            raise self._unexpected("AdminAddUserToGroup", exc) from exc

    def delete_user(self, username: str) -> None:
        try:
            self._client.admin_delete_user(UserPoolId=self._pool, Username=username)
        except ClientError as exc:
            if _code(exc) != "UserNotFoundException":
                raise self._unexpected("AdminDeleteUser", exc) from exc

    def confirm(self, email: str, code: str) -> None:
        try:
            self._client.confirm_sign_up(ClientId=self._app, Username=email, ConfirmationCode=code)
        except ClientError as exc:
            error = _code(exc)
            if error == "NotAuthorizedException" and "status is CONFIRMED" in _message(exc):
                return  # already confirmed: confirming twice is harmless
            if error in (
                "CodeMismatchException",
                "UserNotFoundException",
                "NotAuthorizedException",
            ):
                raise ValidationFailedError(_WRONG_CODE) from exc
            if error == "ExpiredCodeException":
                raise ValidationFailedError("That code has expired. Request a new one.") from exc
            raise self._mapped("ConfirmSignUp", exc) from exc

    def resend_code(self, email: str) -> None:
        try:
            self._client.resend_confirmation_code(ClientId=self._app, Username=email)
        except ClientError as exc:
            # Unknown or already-confirmed users get the same silent answer as everyone else.
            if _code(exc) in (
                "UserNotFoundException",
                "InvalidParameterException",
                "NotAuthorizedException",
            ):
                return
            raise self._mapped("ResendConfirmationCode", exc) from exc

    # ---- Sign-in and sessions -------------------------------------------------------------
    def password_auth(self, email: str, password: str) -> Tokens:
        try:
            result = self._client.initiate_auth(
                ClientId=self._app,
                AuthFlow="USER_PASSWORD_AUTH",
                AuthParameters={"USERNAME": email, "PASSWORD": password},
            )
        except ClientError as exc:
            error = _code(exc)
            if error in ("NotAuthorizedException", "UserNotFoundException"):
                raise UnauthorizedError(_INVALID_CREDENTIALS) from exc
            if error == "UserNotConfirmedException":
                raise EmailNotConfirmedError("Verify your e-mail address to sign in.") from exc
            if error == "PasswordResetRequiredException":
                raise ForbiddenError(
                    "A password reset is required. Use “Forgot password”."
                ) from exc
            raise self._mapped("InitiateAuth", exc) from exc
        if "AuthenticationResult" not in result:
            # Challenges (e.g. NEW_PASSWORD_REQUIRED for admin-created users) are not offered.
            raise ForbiddenError("This account needs a password reset. Use “Forgot password”.")
        return _tokens(result["AuthenticationResult"])

    def refresh(self, refresh_token: str) -> Tokens:
        try:
            result = self._client.initiate_auth(
                ClientId=self._app,
                AuthFlow="REFRESH_TOKEN_AUTH",
                AuthParameters={"REFRESH_TOKEN": refresh_token},
            )
        except ClientError as exc:
            if _code(exc) in ("NotAuthorizedException", "UserNotFoundException"):
                raise UnauthorizedError("Session expired. Please sign in again.") from exc
            raise self._mapped("InitiateAuth", exc) from exc
        return _tokens(result["AuthenticationResult"])

    def revoke(self, refresh_token: str) -> None:
        """Sign out this device: the refresh token (and tokens minted from it) stop working."""
        try:
            self._client.revoke_token(Token=refresh_token, ClientId=self._app)
        except ClientError as exc:
            logger.info("token revocation failed", extra={"code": _code(exc)})

    # ---- Password reset ---------------------------------------------------------------------
    def forgot_password(self, email: str) -> None:
        try:
            self._client.forgot_password(ClientId=self._app, Username=email)
        except ClientError as exc:
            # Unknown, unverified or unconfirmed accounts: same answer as a real one.
            if _code(exc) in (
                "UserNotFoundException",
                "InvalidParameterException",
                "NotAuthorizedException",
            ):
                return
            raise self._mapped("ForgotPassword", exc) from exc

    def reset_password(self, email: str, code: str, new_password: str) -> None:
        try:
            self._client.confirm_forgot_password(
                ClientId=self._app, Username=email, ConfirmationCode=code, Password=new_password
            )
        except ClientError as exc:
            error = _code(exc)
            if error == "InvalidPasswordException":
                raise ValidationFailedError(_password_message(exc)) from exc
            if error in (
                "CodeMismatchException",
                "UserNotFoundException",
                "NotAuthorizedException",
            ):
                raise ValidationFailedError(_WRONG_CODE) from exc
            if error == "ExpiredCodeException":
                raise ValidationFailedError("That code has expired. Request a new one.") from exc
            raise self._mapped("ConfirmForgotPassword", exc) from exc

    # ---- Error helpers ------------------------------------------------------------------------
    def _mapped(self, operation: str, exc: ClientError) -> AppError:
        if _code(exc) in _THROTTLED:
            return TooManyRequestsError("Too many attempts. Wait a few minutes and try again.")
        return self._unexpected(operation, exc)

    @staticmethod
    def _unexpected(operation: str, exc: ClientError) -> AppError:
        logger.error("cognito call failed", extra={"operation": operation, "code": _code(exc)})
        return UpstreamError("The sign-in service is unavailable. Please try again.")


def _tokens(result: dict) -> Tokens:
    return Tokens(result["AccessToken"], int(result["ExpiresIn"]), result.get("RefreshToken"))


def _password_message(exc: ClientError) -> str:
    # Cognito: "Password did not conform with policy: Password must have numeric characters"
    detail = _message(exc).split(":", 1)[-1].strip()
    return detail if detail else "Choose a stronger password."
