"""boto3 client factories.

boto3 talks to AWS through HTTPS API calls. Pointing `endpoint_url` at LocalStack
(http://localhost:4566) sends the exact same calls to the emulator instead.
"""

import boto3
from botocore.config import Config

from app.config import Settings


def _s3_config(endpoint_url: str | None) -> Config:
    # Path-style URLs (http://host/bucket/key) work with LocalStack without wildcard DNS.
    # Real AWS uses virtual-hosted style (https://bucket.s3.region.amazonaws.com/key).
    style = "path" if endpoint_url else "virtual"
    return Config(signature_version="s3v4", s3={"addressing_style": style})


def s3_client(settings: Settings):
    return boto3.client(
        "s3",
        region_name=settings.aws_region,
        endpoint_url=settings.aws_endpoint_url,
        config=_s3_config(settings.aws_endpoint_url),
    )


def s3_presign_client(settings: Settings):
    """Client used only to *sign* URLs for browsers. Signing makes no network call, but the
    host name is part of the signature, so it must be the host the browser will contact."""
    endpoint = settings.s3_public_endpoint_url or settings.aws_endpoint_url
    return boto3.client(
        "s3", region_name=settings.aws_region, endpoint_url=endpoint, config=_s3_config(endpoint)
    )


def dynamodb_resource(settings: Settings):
    return boto3.resource(
        "dynamodb", region_name=settings.aws_region, endpoint_url=settings.aws_endpoint_url
    )


def cognito_client(settings: Settings):
    return boto3.client(
        "cognito-idp", region_name=settings.aws_region, endpoint_url=settings.aws_endpoint_url
    )


def secrets_client(settings: Settings):
    return boto3.client(
        "secretsmanager", region_name=settings.aws_region, endpoint_url=settings.aws_endpoint_url
    )


def resolve_secret(settings: Settings, direct: str | None, secret_id: str | None) -> str | None:
    """Prefer a value fetched from Secrets Manager; fall back to a plain env value (local dev)."""
    if secret_id:
        return secrets_client(settings).get_secret_value(SecretId=secret_id)["SecretString"]
    return direct
