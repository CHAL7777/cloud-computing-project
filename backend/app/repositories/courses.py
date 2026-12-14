"""Courses table.

Access patterns -> key design:
  * get one course .............................. PK courseId
  * catalog: published courses, newest first .... GSI status-createdAt-index (status, createdAt)
  * instructor dashboard: my courses ............ GSI instructorId-createdAt-index
"""

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from app.errors import NotFoundError
from app.repositories.common import decode_cursor, encode_cursor, is_condition_failure, plain

STATUS_INDEX = "status-createdAt-index"
INSTRUCTOR_INDEX = "instructorId-createdAt-index"


class CourseRepository:
    def __init__(self, table) -> None:
        self._table = table

    def create(self, course: dict) -> None:
        self._table.put_item(Item=course, ConditionExpression="attribute_not_exists(courseId)")

    def get(self, course_id: str) -> dict | None:
        item = self._table.get_item(Key={"courseId": course_id}).get("Item")
        return plain(item) if item else None

    def list_published(self, limit: int, cursor: str | None) -> tuple[list[dict], str | None]:
        kwargs = {
            "IndexName": STATUS_INDEX,
            "KeyConditionExpression": Key("status").eq("PUBLISHED"),
            "ScanIndexForward": False,
            "Limit": limit,
        }
        if start := decode_cursor(cursor):
            kwargs["ExclusiveStartKey"] = start
        page = self._table.query(**kwargs)
        return plain(page["Items"]), encode_cursor(page.get("LastEvaluatedKey"))

    def list_by_instructor(self, instructor_id: str) -> list[dict]:
        page = self._table.query(
            IndexName=INSTRUCTOR_INDEX,
            KeyConditionExpression=Key("instructorId").eq(instructor_id),
            ScanIndexForward=False,
        )
        return plain(page["Items"])

    def update(self, course_id: str, changes: dict) -> dict:
        names = {f"#{k}": k for k in changes}
        values = {f":{k}": v for k, v in changes.items()}
        expression = "SET " + ", ".join(f"#{k} = :{k}" for k in changes)
        try:
            result = self._table.update_item(
                Key={"courseId": course_id},
                UpdateExpression=expression,
                ConditionExpression="attribute_exists(courseId)",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
        except ClientError as exc:
            if is_condition_failure(exc):
                raise NotFoundError("Course not found") from exc
            raise
        return plain(result["Attributes"])

    def next_lesson_position(self, course_id: str) -> int:
        """Atomic counter: concurrent uploads never receive the same position."""
        result = self._table.update_item(
            Key={"courseId": course_id},
            UpdateExpression="ADD lessonCount :one",
            ConditionExpression="attribute_exists(courseId)",
            ExpressionAttributeValues={":one": 1},
            ReturnValues="UPDATED_NEW",
        )
        return int(result["Attributes"]["lessonCount"])
