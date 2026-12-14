"""Domain errors.

Services raise these; one exception handler in main.py converts them into a consistent
JSON body: {"error": {"code": "...", "message": "..."}}. Routers stay free of
HTTP-status bookkeeping.
"""


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class UnauthorizedError(AppError):
    status_code = 401
    code = "unauthorized"


class PaymentRequiredError(AppError):
    status_code = 402
    code = "payment_required"


class ForbiddenError(AppError):
    status_code = 403
    code = "forbidden"


class EmailNotConfirmedError(ForbiddenError):
    """The account exists but its e-mail address has not been verified yet."""

    code = "email_not_confirmed"


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class ValidationFailedError(AppError):
    status_code = 422
    code = "validation_failed"


class NotSupportedError(AppError):
    """The feature exists only in another configuration (e.g. needs Amazon Cognito)."""

    status_code = 404
    code = "not_supported"


class TooManyRequestsError(AppError):
    status_code = 429
    code = "too_many_requests"


class UpstreamError(AppError):
    status_code = 502
    code = "upstream_error"
