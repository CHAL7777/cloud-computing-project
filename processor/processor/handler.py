"""Lambda entry point, invoked asynchronously by S3 `ObjectCreated` events on the raw bucket.

Flow per record:
  1. decode the key (S3 URL-encodes it: "my lecture.mp4" arrives as "my+lecture.mp4")
  2. ignore keys outside the videos/<course>/<lesson>/source.<ext> contract
  3. claim the lesson in DynamoDB (idempotency; duplicates stop here)
  4. download to /tmp, validate with ffprobe-style parsing, transcode, upload results
  5. mark READY, or FAILED (permanent -> return; transient -> raise so Lambda retries)
Temporary files are always removed (TemporaryDirectory), because /tmp survives between
invocations of a warm Lambda container and is limited (512 MB default, 10 GB max).
"""

import json
import logging
import os
import shutil
import sys
import tempfile
import time
import urllib.parse
from datetime import UTC, datetime

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from processor import media
from processor.keys import LessonRef, parse_raw_video_key, processed_keys
from processor.status import LessonStatusStore

PROCESSED_BUCKET = os.environ.get("PROCESSED_BUCKET", "ethio-edu-processed-media")
LESSONS_TABLE = os.environ.get("LESSONS_TABLE", "edustream-lessons")
MAX_INPUT_BYTES = int(os.environ.get("MAX_INPUT_BYTES", str(2 * 1024**3)))
MAX_DURATION_SECONDS = int(os.environ.get("MAX_DURATION_SECONDS", str(4 * 3600)))
WORK_DIR = os.environ.get("WORK_DIR", tempfile.gettempdir())
SAFETY_MARGIN_SECONDS = 30
DEFAULT_TIME_BUDGET_SECONDS = 900

logger = logging.getLogger("edustream.processor")
_clients: dict = {}


class _JsonFormatter(logging.Formatter):
    _std = set(logging.LogRecord("", 0, "", 0, "", None, None).__dict__) | {"message"}

    def format(self, record: logging.LogRecord) -> str:
        payload = {"ts": datetime.fromtimestamp(record.created, UTC).isoformat(),
                   "level": record.levelname, "msg": record.getMessage()}
        payload.update({k: v for k, v in record.__dict__.items() if k not in self._std})
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def _configure_logging() -> None:
    root = logging.getLogger()
    if not any(isinstance(h.formatter, _JsonFormatter) for h in root.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(_JsonFormatter())
        root.handlers = [handler]
        root.setLevel(os.environ.get("LOG_LEVEL", "INFO"))


def _s3():
    if "s3" not in _clients:
        style = "path" if os.environ.get("AWS_ENDPOINT_URL") else "virtual"
        _clients["s3"] = boto3.client("s3", config=Config(s3={"addressing_style": style}))
    return _clients["s3"]


def _lessons_table():
    if "table" not in _clients:
        _clients["table"] = boto3.resource("dynamodb").Table(LESSONS_TABLE)
    return _clients["table"]


def lambda_handler(event: dict, context) -> dict:
    _configure_logging()
    results = [process_record(record, context) for record in event.get("Records", [])]
    return {"results": results}


def process_record(record: dict, context) -> dict:
    s3_part = record.get("s3", {})
    bucket = s3_part.get("bucket", {}).get("name", "")
    raw_key = urllib.parse.unquote_plus(s3_part.get("object", {}).get("key", ""))
    etag = s3_part.get("object", {}).get("eTag", "").strip('"')
    base = {"bucket": bucket, "key": raw_key}

    ref = parse_raw_video_key(raw_key)
    if ref is None:
        logger.warning("ignored object outside the video key layout", extra=base)
        return {**base, "result": "ignored_key"}

    store = LessonStatusStore(_lessons_table())
    claim = store.begin(ref, etag, raw_key)
    if claim != "started":
        logger.info("skipped event", extra={**base, "reason": claim})
        return {**base, "result": f"skipped_{claim}"}

    started = time.monotonic()
    try:
        outcome = _process(bucket, raw_key, ref, etag, context)
    except media.PermanentMediaError as exc:
        store.fail(ref, etag, str(exc), retryable=False)
        logger.warning("permanent processing failure", extra={**base, "error": str(exc)})
        return {**base, "result": "failed_permanent", "error": str(exc)}
    except Exception as exc:
        store.fail(ref, etag, f"{type(exc).__name__}: {exc}", retryable=True)
        logger.exception("transient processing failure; Lambda will retry", extra=base)
        raise
    outcome["processingMs"] = int((time.monotonic() - started) * 1000)
    if not store.complete(ref, etag, outcome):
        logger.warning("result discarded: a newer upload superseded this one", extra=base)
        return {**base, "result": "superseded"}
    logger.info("lesson processed", extra={**base, **outcome})
    return {**base, "result": "processed", **outcome}


def _time_budget(context) -> float:
    if context is None:
        return DEFAULT_TIME_BUDGET_SECONDS
    return max(context.get_remaining_time_in_millis() / 1000 - SAFETY_MARGIN_SECONDS, 1)


def _process(bucket: str, raw_key: str, ref: LessonRef, etag: str, context) -> dict:
    s3 = _s3()
    try:
        size = int(s3.head_object(Bucket=bucket, Key=raw_key)["ContentLength"])
    except ClientError as exc:
        if exc.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            # Deleted or replaced before we ran: retrying cannot bring it back.
            raise media.InvalidMediaError("Source object no longer exists") from exc
        raise
    if size > MAX_INPUT_BYTES:
        raise media.InvalidMediaError(f"Source is {size} bytes; limit is {MAX_INPUT_BYTES}")

    with tempfile.TemporaryDirectory(prefix="edustream-", dir=WORK_DIR) as work:
        # Source + 360p + MP3 must fit in ephemeral storage at the same time.
        free = shutil.disk_usage(work).free
        if free < size * 1.6 + 50 * 1024**2:
            raise media.CapacityError(f"Not enough /tmp space: need ~{int(size * 1.6)} bytes, "
                                      f"have {free}")
        src = os.path.join(work, f"source.{ref.extension}")
        t0 = time.monotonic()
        s3.download_file(bucket, raw_key, src)
        download_ms = int((time.monotonic() - t0) * 1000)

        info = media.probe(src)
        if not info.has_video:
            raise media.InvalidMediaError("File contains no video stream")
        if info.duration_seconds <= 0 or info.duration_seconds > MAX_DURATION_SECONDS:
            raise media.InvalidMediaError(f"Unsupported duration: {info.duration_seconds:.0f} s")

        video_out = os.path.join(work, "video_360p.mp4")
        t1 = time.monotonic()
        media.transcode_360p(src, video_out, info.has_audio, _time_budget(context))
        video_ms = int((time.monotonic() - t1) * 1000)

        audio_out, audio_ms = None, None
        if info.has_audio:
            audio_out = os.path.join(work, "audio_64k.mp3")
            t2 = time.monotonic()
            media.extract_mp3(src, audio_out, _time_budget(context))
            audio_ms = int((time.monotonic() - t2) * 1000)

        video_key, audio_key = processed_keys(ref)
        meta = {"source-etag": etag, "lesson-id": ref.lesson_id}
        s3.upload_file(video_out, PROCESSED_BUCKET, video_key, ExtraArgs={
            "ContentType": "video/mp4", "CacheControl": "private, max-age=86400",
            "Metadata": meta})
        if audio_out:
            s3.upload_file(audio_out, PROCESSED_BUCKET, audio_key, ExtraArgs={
                "ContentType": "audio/mpeg", "CacheControl": "private, max-age=86400",
                "Metadata": meta})

        return {
            "video360Key": video_key,
            "video360Bytes": os.path.getsize(video_out),
            "audioKey": audio_key if audio_out else None,
            "audioBytes": os.path.getsize(audio_out) if audio_out else None,
            "durationSeconds": round(info.duration_seconds, 1),
            "sourceBytes": size,
            "sourceWidth": info.width,
            "sourceHeight": info.height,
            "downloadMs": download_ms,
            "videoTranscodeMs": video_ms,
            "audioExtractMs": audio_ms,
        }
