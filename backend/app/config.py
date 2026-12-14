"""Application settings.

Every value comes from environment variables (12-factor style), so the same code runs
against LocalStack on a laptop, inside a Lambda function in LocalStack, and on real AWS.
Only configuration changes between environments, never code.
"""

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # The project keeps one .env at the repository root; ".env" also works when the API is
    # started from the repository root. Real environment variables always take precedence.
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), env_file_encoding="utf-8",
                                      extra="ignore")

    app_env: Literal["local", "test", "staging", "production"] = "local"
    log_level: str = "INFO"

    # --- AWS -------------------------------------------------------------------------
    aws_region: str = "us-east-1"
    # Where boto3 sends API calls. LocalStack: http://localhost:4566. Real AWS: unset.
    aws_endpoint_url: str | None = None
    # Host placed inside pre-signed URLs that *browsers* use. Inside a LocalStack Lambda the
    # internal endpoint is not reachable from the browser, so it is configured separately.
    s3_public_endpoint_url: str | None = None

    raw_bucket: str = "ethio-edu-raw-uploads"
    processed_bucket: str = "ethio-edu-processed-media"

    users_table: str = "edustream-users"
    courses_table: str = "edustream-courses"
    lessons_table: str = "edustream-lessons"
    enrollments_table: str = "edustream-enrollments"
    payments_table: str = "edustream-payments"
    mock_gateway_table: str = "edustream-mock-gateway-ledger"

    # --- Authentication ----------------------------------------------------------------
    # "local": this API issues RS256 tokens itself (LocalStack's free plan has no Cognito).
    # "cognito": tokens are issued by Amazon Cognito; this API only verifies them.
    auth_mode: Literal["local", "cognito"] = "local"
    jwt_issuer: str = "edustream-local"
    jwt_audience: str = "edustream-api"
    jwt_ttl_seconds: int = Field(default=3600, ge=300, le=86400)
    jwt_private_key_pem: SecretStr | None = None
    jwt_private_key_secret_id: str | None = None  # AWS Secrets Manager id holding the PEM
    cognito_user_pool_id: str | None = None
    cognito_app_client_id: str | None = None

    # --- Uploads and media delivery -----------------------------------------------------
    upload_url_ttl_seconds: int = Field(default=900, ge=60, le=3600)
    media_url_ttl_seconds: int = Field(default=900, ge=60, le=43200)
    max_video_bytes: int = 2 * 1024**3
    max_document_bytes: int = 50 * 1024**2

    # --- Web ---------------------------------------------------------------------------
    cors_origins: list[str] = ["http://localhost:3000"]
    public_api_url: str = "http://localhost:8000"
    frontend_url: str = "http://localhost:3000"

    # --- Payments ----------------------------------------------------------------------
    payment_gateway: Literal["mock", "chapa"] = "mock"
    chapa_base_url: str = "https://api.chapa.co/v1"
    chapa_secret_key: SecretStr | None = None
    chapa_secret_key_secret_id: str | None = None
    chapa_webhook_secret: SecretStr | None = None
    chapa_webhook_secret_secret_id: str | None = None
    mock_webhook_secret: SecretStr = SecretStr("local-mock-webhook-secret")
    mock_gateway_webhook_url: str | None = None

    @property
    def is_local_like(self) -> bool:
        return self.app_env in ("local", "test")


@lru_cache
def get_settings() -> Settings:
    return Settings()
