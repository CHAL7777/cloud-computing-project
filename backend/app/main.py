"""FastAPI application factory."""

import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.config import Settings, get_settings
from app.errors import AppError, UnauthorizedError
from app.logging_config import configure_logging
from app.routers import auth, courses, mock_gateway, payments

logger = logging.getLogger("edustream.api")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="EthioCloud EduStream API",
        version=__version__,
        description="Low-bandwidth courseware platform: courses, uploads, secure media, payments.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def request_log(request: Request, call_next):
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        started = time.perf_counter()
        response = await call_next(request)
        response.headers["x-request-id"] = request_id
        logger.info("request", extra={
            "request_id": request_id, "method": request.method, "path": request.url.path,
            "status": response.status_code,
            "duration_ms": round((time.perf_counter() - started) * 1000, 1),
        })
        return response

    @app.exception_handler(AppError)
    async def app_error(_: Request, exc: AppError) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if isinstance(exc, UnauthorizedError) else None
        return JSONResponse({"error": {"code": exc.code, "message": exc.message}},
                            status_code=exc.status_code, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]}
                   for e in exc.errors()]
        return JSONResponse({"error": {"code": "validation_failed",
                                       "message": "Request validation failed",
                                       "details": details}}, status_code=422)

    @app.exception_handler(Exception)
    async def unexpected(request: Request, exc: Exception) -> JSONResponse:
        # Log the stack trace server-side; never send internals to the client.
        logger.exception("unhandled error", extra={"path": request.url.path})
        return JSONResponse({"error": {"code": "internal_error",
                                       "message": "Something went wrong"}}, status_code=500)

    @app.get("/health", tags=["ops"])
    def health() -> dict:
        return {"status": "ok", "version": __version__, "env": settings.app_env}

    app.include_router(auth.router)
    app.include_router(courses.router)
    app.include_router(payments.router)
    if settings.payment_gateway == "mock" and settings.is_local_like:
        app.include_router(mock_gateway.router)
    return app


app = create_app()
