"""Course management and the public catalog."""

from app.errors import ConflictError, ForbiddenError, NotFoundError
from app.repositories.common import new_id, utc_now
from app.repositories.courses import CourseRepository
from app.repositories.lessons import LessonRepository
from app.repositories.users import UserRepository
from app.security.tokens import Principal


class CourseService:
    def __init__(self, courses: CourseRepository, lessons: LessonRepository,
                 users: UserRepository) -> None:
        self._courses = courses
        self._lessons = lessons
        self._users = users

    def create(self, principal: Principal, title: str, description: str, price_etb: int) -> dict:
        instructor = self._users.get(principal.user_id)
        now = utc_now()
        course = {
            "courseId": new_id("crs"),
            "instructorId": principal.user_id,
            "instructorName": instructor["fullName"] if instructor else "Instructor",
            "title": title.strip(),
            "description": description.strip(),
            "priceETB": price_etb,
            "status": "DRAFT",
            "lessonCount": 0,
            "createdAt": now,
            "updatedAt": now,
        }
        self._courses.create(course)
        return course

    def get_visible(self, principal: Principal | None, course_id: str) -> dict:
        """Published courses are visible to everyone signed in; drafts only to the owner."""
        course = self._courses.get(course_id)
        if not course or (course["status"] != "PUBLISHED" and not is_owner(principal, course)):
            raise NotFoundError("Course not found")
        return course

    def get_owned(self, principal: Principal, course_id: str) -> dict:
        course = self._courses.get(course_id)
        if not course:
            raise NotFoundError("Course not found")
        if not is_owner(principal, course):
            raise ForbiddenError("Only the course instructor can do this")
        return course

    def update(self, principal: Principal, course_id: str, changes: dict) -> dict:
        self.get_owned(principal, course_id)
        if changes.get("status") == "PUBLISHED":
            ready = [x for x in self._lessons.list_for_course(course_id) if x["status"] == "READY"]
            if not ready:
                raise ConflictError("Publish requires at least one lesson in READY state")
        return self._courses.update(course_id, {**changes, "updatedAt": utc_now()})

    def allocate_lesson_position(self, course_id: str) -> int:
        return self._courses.next_lesson_position(course_id)

    def catalog(self, limit: int, cursor: str | None) -> tuple[list[dict], str | None]:
        return self._courses.list_published(limit, cursor)

    def mine(self, principal: Principal) -> list[dict]:
        return self._courses.list_by_instructor(principal.user_id)


def is_owner(principal: Principal | None, course: dict) -> bool:
    return (principal is not None and principal.role == "INSTRUCTOR"
            and course["instructorId"] == principal.user_id)
