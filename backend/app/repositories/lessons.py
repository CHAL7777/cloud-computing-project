"""Lessons table.

The original schema stored one rawKey/video360Key/audioKey on the Course, which allows
only one video per course. A course is a list of lessons, so media keys and processing
status live here instead.

Key design: PK courseId + SK lessonId -> "all lessons of a course" is a single Query.

Lesson status machine:
  PENDING_UPLOAD -> UPLOADED -> PROCESSING -> READY
                                    \\-> FAILED (retryable or not)
  Documents (PDF) skip processing: PENDING_UPLOAD -> READY.
"""

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from app.repositories.common import is_condition_failure, plain, utc_now


class LessonRepository:
    def __init__(self, table) -> None:
        self._table = table

    def create(self, lesson: dict) -> None:
        self._table.put_item(Item=lesson, ConditionExpression="attribute_not_exists(lessonId)")

    def get(self, course_id: str, lesson_id: str) -> dict | None:
        item = self._table.get_item(Key={"courseId": course_id, "lessonId": lesson_id}).get("Item")
        return plain(item) if item else None

    def list_for_course(self, course_id: str) -> list[dict]:
        items = self._table.query(KeyConditionExpression=Key("courseId").eq(course_id))["Items"]
        return sorted(plain(items), key=lambda lesson: lesson.get("position", 0))

    def mark_uploaded(self, course_id: str, lesson_id: str, size: int, etag: str) -> bool:
        """PENDING_UPLOAD -> UPLOADED. Returns False if the processor already moved on."""
        return self._transition(
            course_id,
            lesson_id,
            expected="PENDING_UPLOAD",
            changes={"status": "UPLOADED", "sourceBytes": size, "uploadEtag": etag},
        )

    def mark_document_ready(self, course_id: str, lesson_id: str, key: str, size: int) -> bool:
        return self._transition(
            course_id,
            lesson_id,
            expected="PENDING_UPLOAD",
            changes={"status": "READY", "documentKey": key, "documentBytes": size,
                     "processedAt": utc_now()},
        )

    def mark_failed(self, course_id: str, lesson_id: str, reason: str) -> bool:
        return self._transition(
            course_id,
            lesson_id,
            expected="PENDING_UPLOAD",
            changes={"status": "FAILED", "errorMessage": reason, "failureRetryable": False},
        )

    def _transition(self, course_id: str, lesson_id: str, expected: str, changes: dict) -> bool:
        changes = {**changes, "updatedAt": utc_now()}
        try:
            self._table.update_item(
                Key={"courseId": course_id, "lessonId": lesson_id},
                UpdateExpression="SET " + ", ".join(f"#{k} = :{k}" for k in changes),
                ConditionExpression="#status = :expected",
                ExpressionAttributeNames={"#status": "status", **{f"#{k}": k for k in changes}},
                ExpressionAttributeValues={":expected": expected,
                                           **{f":{k}": v for k, v in changes.items()}},
            )
        except ClientError as exc:
            if is_condition_failure(exc):
                return False
            raise
        return True
