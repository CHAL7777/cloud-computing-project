"""Enrollments table.

Key design: PK userId + SK courseId
  * "is this student enrolled in this course?" -> GetItem (the hot path on every lesson play)
  * "my courses" (student dashboard)           -> Query on userId
  * "who is enrolled in my course?"            -> GSI courseId-userId-index
"""

from boto3.dynamodb.conditions import Key

from app.repositories.common import plain

COURSE_INDEX = "courseId-userId-index"


class EnrollmentRepository:
    def __init__(self, table) -> None:
        self._table = table

    @property
    def table_name(self) -> str:
        return self._table.name

    def get(self, user_id: str, course_id: str) -> dict | None:
        item = self._table.get_item(Key={"userId": user_id, "courseId": course_id}).get("Item")
        return plain(item) if item else None

    def put(self, enrollment: dict) -> None:
        self._table.put_item(Item=enrollment)

    def list_for_user(self, user_id: str) -> list[dict]:
        page = self._table.query(KeyConditionExpression=Key("userId").eq(user_id))
        return plain(page["Items"])

    def count_for_course(self, course_id: str) -> int:
        page = self._table.query(
            IndexName=COURSE_INDEX,
            KeyConditionExpression=Key("courseId").eq(course_id),
            Select="COUNT",
        )
        return int(page["Count"])
