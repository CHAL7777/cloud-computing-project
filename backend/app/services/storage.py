"""S3 access: object-key layout, pre-signed upload/download URLs, object inspection.

Why pre-signed URLs?
  API Gateway rejects request bodies over 10 MB and synchronous Lambda payloads are capped
  at 6 MB, so a lecture video can never pass *through* the API. Instead the API signs a
  short-lived permission ("you may POST exactly this key, this content type, at most N
  bytes, for 15 minutes") and the browser sends the bytes straight to S3.
  Downloads work the same way: buckets stay private and the API hands out GET URLs that
  expire.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from botocore.exceptions import ClientError

VIDEO_CONTENT_TYPES = {
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/x-matroska": "mkv",
    "video/webm": "webm",
}
DOCUMENT_CONTENT_TYPES = {"application/pdf": "pdf"}


# ---- Object key layout ----------------------------------------------------------------
# The processing Lambda receives only (bucket, key) from S3, so the key itself must carry
# the IDs it needs to find the lesson in DynamoDB.
def raw_video_key(course_id: str, lesson_id: str, extension: str) -> str:
    return f"videos/{course_id}/{lesson_id}/source.{extension}"


def raw_document_key(course_id: str, lesson_id: str) -> str:
    return f"documents/{course_id}/{lesson_id}/document.pdf"


def processed_document_key(course_id: str, lesson_id: str) -> str:
    return f"processed/{course_id}/{lesson_id}/document.pdf"


@dataclass(frozen=True)
class ObjectInfo:
    size: int
    etag: str
    content_type: str | None


class StorageService:
    def __init__(self, s3, presign_s3, raw_bucket: str, processed_bucket: str) -> None:
        self._s3 = s3
        self._presign = presign_s3
        self.raw_bucket = raw_bucket
        self.processed_bucket = processed_bucket

    def presigned_upload(self, key: str, content_type: str, max_bytes: int, ttl: int) -> dict:
        """Pre-signed POST. Unlike a pre-signed PUT, a POST policy lets S3 itself reject
        files that are too large or of the wrong type."""
        post = self._presign.generate_presigned_post(
            Bucket=self.raw_bucket,
            Key=key,
            Fields={"Content-Type": content_type},
            Conditions=[
                {"Content-Type": content_type},
                ["content-length-range", 1, max_bytes],
            ],
            ExpiresIn=ttl,
        )
        return {
            "url": post["url"],
            "fields": post["fields"],
            "maxBytes": max_bytes,
            "expiresAt": _expires_at(ttl),
        }

    def head(self, bucket: str, key: str) -> ObjectInfo | None:
        try:
            meta = self._s3.head_object(Bucket=bucket, Key=key)
        except ClientError as exc:
            if exc.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
                return None
            raise
        return ObjectInfo(
            size=int(meta["ContentLength"]),
            etag=meta["ETag"].strip('"'),
            content_type=meta.get("ContentType"),
        )

    def read_prefix(self, bucket: str, key: str, length: int) -> bytes:
        """Fetch only the first bytes (HTTP Range) — enough to check a file signature."""
        body = self._s3.get_object(Bucket=bucket, Key=key, Range=f"bytes=0-{length - 1}")["Body"]
        return body.read()

    def copy_to_processed(self, source_key: str, target_key: str, content_type: str) -> None:
        self._s3.copy_object(
            Bucket=self.processed_bucket,
            Key=target_key,
            CopySource={"Bucket": self.raw_bucket, "Key": source_key},
            ContentType=content_type,
            MetadataDirective="REPLACE",
        )

    def presigned_download(self, key: str, ttl: int, filename: str | None = None) -> dict:
        params = {"Bucket": self.processed_bucket, "Key": key}
        if filename:
            params["ResponseContentDisposition"] = f'inline; filename="{filename}"'
        url = self._presign.generate_presigned_url("get_object", Params=params, ExpiresIn=ttl)
        return {"url": url, "expiresAt": _expires_at(ttl)}


def _expires_at(ttl: int) -> str:
    return (datetime.now(UTC) + timedelta(seconds=ttl)).isoformat(timespec="seconds")
