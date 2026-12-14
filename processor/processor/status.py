"""Lesson processing state in DynamoDB, made idempotent with conditional writes.

Why: S3 delivers event notifications *at least once*, and an asynchronously invoked Lambda
that fails is retried (twice by default). The same upload can therefore reach this code
several times, possibly concurrently. `begin()` is an atomic compare-and-set: only one
invocation can move a lesson into PROCESSING for a given source object (ETag).
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from botocore.exceptions import ClientError

from processor.keys import LessonRef

STALE_AFTER = timedelta(minutes=20)  # longer than the Lambda timeout (15 min max)


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _dynamo(value):
    return Decimal(str(value)) if isinstance(value, float) else value


class LessonStatusStore:
    def __init__(self, table) -> None:
        self._table = table

    def _key(self, ref: LessonRef) -> dict:
        return {"courseId": ref.course_id, "lessonId": ref.lesson_id}

    def begin(self, ref: LessonRef, source_etag: str, raw_key: str) -> str:
        """Returns "started", "duplicate" or "missing"."""
        now = _now()
        try:
            self._table.update_item(
                Key=self._key(ref),
                UpdateExpression=(
                    "SET #s = :processing, processingStartedAt = :now, sourceEtag = :etag, "
                    "rawKey = :raw, updatedAt = :now ADD processingAttempts :one "
                    "REMOVE errorMessage, failureRetryable"
                ),
                ConditionExpression=(
                    "attribute_exists(lessonId) AND kind = :video AND ("
                    " #s IN (:pending, :uploaded)"
                    " OR (#s = :failed AND (failureRetryable = :true OR sourceEtag <> :etag))"
                    " OR (#s = :ready AND sourceEtag <> :etag)"
                    " OR (#s = :processing AND processingStartedAt < :stale))"
                ),
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues={
                    ":processing": "PROCESSING", ":pending": "PENDING_UPLOAD",
                    ":uploaded": "UPLOADED", ":failed": "FAILED", ":ready": "READY",
                    ":video": "VIDEO", ":true": True, ":etag": source_etag, ":raw": raw_key,
                    ":now": _iso(now), ":stale": _iso(now - STALE_AFTER), ":one": 1,
                },
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            exists = self._table.get_item(Key=self._key(ref)).get("Item")
            return "duplicate" if exists else "missing"
        return "started"

    def complete(self, ref: LessonRef, source_etag: str, result: dict) -> bool:
        to_set = {k: _dynamo(v) for k, v in result.items() if v is not None}
        to_remove = [k for k, v in result.items() if v is None]
        to_set.update({"status": "READY", "processedAt": _iso(_now()), "updatedAt": _iso(_now())})
        expression = "SET " + ", ".join(f"#{k} = :{k}" for k in to_set)
        if to_remove:
            expression += " REMOVE " + ", ".join(f"#{k}" for k in to_remove)
        return self._guarded_update(ref, source_etag, expression,
                                    names={f"#{k}": k for k in [*to_set, *to_remove]},
                                    values={f":{k}": v for k, v in to_set.items()})

    def fail(self, ref: LessonRef, source_etag: str, message: str, retryable: bool) -> bool:
        return self._guarded_update(
            ref, source_etag,
            "SET #status = :failed, errorMessage = :msg, failureRetryable = :retry, "
            "updatedAt = :now",
            names={"#status": "status"},
            values={":failed": "FAILED", ":msg": message[:500], ":retry": retryable,
                    ":now": _iso(_now())},
        )

    def _guarded_update(self, ref, source_etag, expression, names, values) -> bool:
        """Only the invocation that owns this PROCESSING run may finish it. If a newer
        upload (different ETag) started meanwhile, our stale result is discarded."""
        try:
            self._table.update_item(
                Key=self._key(ref),
                UpdateExpression=expression,
                ConditionExpression="#cs = :processing AND sourceEtag = :etag",
                ExpressionAttributeNames={**names, "#cs": "status"},
                ExpressionAttributeValues={**values, ":processing": "PROCESSING",
                                           ":etag": source_etag},
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return False
            raise
        return True
