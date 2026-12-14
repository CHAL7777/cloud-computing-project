"""FastAPI dependencies that turn an Authorization header into a Principal."""

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.container import Container, get_container
from app.errors import ForbiddenError, UnauthorizedError
from app.security.tokens import Principal

_bearer = HTTPBearer(auto_error=False)


def current_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    container: Container = Depends(get_container),
) -> Principal:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Missing bearer token")
    return container.token_verifier.verify(credentials.credentials)


def require_instructor(principal: Principal = Depends(current_principal)) -> Principal:
    if principal.role != "INSTRUCTOR":
        raise ForbiddenError("Instructor role required")
    return principal
