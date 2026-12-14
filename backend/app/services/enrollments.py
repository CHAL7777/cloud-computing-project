"""Enrollment rules: who may open a course's lessons."""

from app.errors import ConflictError, ForbiddenError, PaymentRequiredError
from app.repositories.common import utc_now
from app.repositories.enrollments import EnrollmentRepository
from app.security.tokens import Principal
from app.services.courses import CourseService, is_owner


class EnrollmentService:
    def __init__(self, enrollments: EnrollmentRepository, courses: CourseService) -> None:
        self._enrollments = enrollments
        self._courses = courses

    def enroll_free(self, principal: Principal, course_id: str) -> dict:
        course = self._courses.get_visible(principal, course_id)
        if principal.role != "STUDENT":
            raise ForbiddenError("Only students enroll in courses")
        if course["priceETB"] > 0:
            raise PaymentRequiredError("This course is paid; start a checkout instead")
        existing = self._enrollments.get(principal.user_id, course_id)
        if existing and existing["accessStatus"] == "ACTIVE":
            raise ConflictError("Already enrolled")
        enrollment = build_enrollment(principal.user_id, course, payment_ref="FREE", gateway="FREE")
        self._enrollments.put(enrollment)
        return enrollment

    def ensure_access(self, principal: Principal, course: dict) -> None:
        """Owner instructor, or a student with an ACTIVE enrollment. Nothing else."""
        if is_owner(principal, course):
            return
        enrollment = self._enrollments.get(principal.user_id, course["courseId"])
        if not enrollment or enrollment.get("accessStatus") != "ACTIVE":
            if course["priceETB"] > 0:
                raise PaymentRequiredError("Enroll in this course to access its lessons")
            raise ForbiddenError("Enroll in this course to access its lessons")

    def is_enrolled(self, user_id: str, course_id: str) -> bool:
        enrollment = self._enrollments.get(user_id, course_id)
        return bool(enrollment and enrollment.get("accessStatus") == "ACTIVE")

    def mine(self, principal: Principal) -> list[dict]:
        return self._enrollments.list_for_user(principal.user_id)


def build_enrollment(user_id: str, course: dict, payment_ref: str, gateway: str) -> dict:
    return {
        "userId": user_id,
        "courseId": course["courseId"],
        "courseTitle": course["title"],
        "paymentRef": payment_ref,
        "paymentGateway": gateway,
        "accessStatus": "ACTIVE",
        "enrolledAt": utc_now(),
    }
