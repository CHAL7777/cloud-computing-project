from fastapi import APIRouter, Depends, Response

from app.container import Container, get_container
from app.errors import NotFoundError
from app.schemas import (
    ConfirmRequest,
    EmailRequest,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.security.dependencies import current_principal
from app.security.tokens import Principal
from app.services.auth import public_user

router = APIRouter(tags=["auth"])

# Same answer whether or not the address has an account (no account enumeration).
_CODE_SENT = {"message": "If an account exists for this e-mail, a code is on its way."}


@router.post("/auth/register", status_code=201)
def register(body: RegisterRequest, c: Container = Depends(get_container)) -> dict:
    """Creates the account. With Cognito, `confirmationRequired` is true and a 6-digit code
    is e-mailed; the client then calls /auth/confirm before /auth/login."""
    return c.auth.register(body.full_name, body.email, body.password, body.role)


@router.post("/auth/confirm")
def confirm(body: ConfirmRequest, c: Container = Depends(get_container)) -> dict:
    c.auth.confirm(body.email, body.code)
    return {"confirmed": True}


@router.post("/auth/resend-code", status_code=202)
def resend_code(body: EmailRequest, c: Container = Depends(get_container)) -> dict:
    c.auth.resend_code(body.email)
    return _CODE_SENT


@router.post("/auth/login")
def login(body: LoginRequest, c: Container = Depends(get_container)) -> dict:
    return c.auth.login(body.email, body.password)


@router.post("/auth/refresh")
def refresh(body: RefreshRequest, c: Container = Depends(get_container)) -> dict:
    return c.auth.refresh(body.refresh_token)


@router.post("/auth/logout", status_code=204)
def logout(body: LogoutRequest, c: Container = Depends(get_container)) -> Response:
    c.auth.logout(body.refresh_token)
    return Response(status_code=204)


@router.post("/auth/forgot-password", status_code=202)
def forgot_password(body: EmailRequest, c: Container = Depends(get_container)) -> dict:
    c.auth.forgot_password(body.email)
    return _CODE_SENT


@router.post("/auth/reset-password")
def reset_password(body: ResetPasswordRequest, c: Container = Depends(get_container)) -> dict:
    c.auth.reset_password(body.email, body.code, body.password)
    return {"reset": True}


@router.get("/auth/me")
def me(principal: Principal = Depends(current_principal),
       c: Container = Depends(get_container)) -> dict:
    user = c.users.get(principal.user_id)
    if user:
        return public_user(user)
    return {"userId": principal.user_id, "role": principal.role, "email": principal.email}


@router.get("/.well-known/jwks.json")
def jwks(c: Container = Depends(get_container)) -> dict:
    """Public keys for verifying our tokens (local auth mode only)."""
    if c.local_tokens is None:
        raise NotFoundError("JWKS is served by Amazon Cognito in this environment")
    return c.local_tokens.jwks()
