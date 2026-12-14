from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.container import Container, get_container
from app.schemas import CourseCreate, CourseUpdate, LessonCreate
from app.security.dependencies import current_principal, require_instructor
from app.security.tokens import Principal

router = APIRouter(tags=["courses"])
_optional_bearer = HTTPBearer(auto_error=False)


def optional_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    c: Container = Depends(get_container),
) -> Principal | None:
    """The catalog is public; a valid token additionally reveals the caller's own drafts."""
    if credentials is None:
        return None
    return c.token_verifier.verify(credentials.credentials)


# ---- Catalog ----------------------------------------------------------------------------
@router.get("/courses")
def catalog(limit: int = Query(20, ge=1, le=50), cursor: str | None = None,
            c: Container = Depends(get_container)) -> dict:
    items, next_cursor = c.courses.catalog(limit, cursor)
    return {"items": items, "nextCursor": next_cursor}


@router.get("/courses/{course_id}")
def get_course(course_id: str, principal: Principal | None = Depends(optional_principal),
               c: Container = Depends(get_container)) -> dict:
    course = c.courses.get_visible(principal, course_id)
    enrolled = bool(principal) and c.enrollments.is_enrolled(principal.user_id, course_id)
    return {**course, "enrolled": enrolled}


# ---- Instructor -------------------------------------------------------------------------
@router.post("/courses", status_code=201)
def create_course(body: CourseCreate, principal: Principal = Depends(require_instructor),
                  c: Container = Depends(get_container)) -> dict:
    return c.courses.create(principal, body.title, body.description, body.price_etb)


@router.patch("/courses/{course_id}")
def update_course(course_id: str, body: CourseUpdate,
                  principal: Principal = Depends(require_instructor),
                  c: Container = Depends(get_container)) -> dict:
    return c.courses.update(principal, course_id, body.changes())


@router.get("/instructor/courses")
def my_courses(principal: Principal = Depends(require_instructor),
               c: Container = Depends(get_container)) -> dict:
    return {"items": c.courses.mine(principal)}


# ---- Lessons ----------------------------------------------------------------------------
@router.get("/courses/{course_id}/lessons")
def list_lessons(course_id: str, principal: Principal | None = Depends(optional_principal),
                 c: Container = Depends(get_container)) -> dict:
    return {"items": c.lessons.list_for_course(principal, course_id)}


@router.post("/courses/{course_id}/lessons", status_code=201)
def create_lesson(course_id: str, body: LessonCreate,
                  principal: Principal = Depends(require_instructor),
                  c: Container = Depends(get_container)) -> dict:
    return c.lessons.create_upload(principal, course_id, body.title, body.kind, body.filename,
                                   body.content_type, body.size_bytes)


@router.get("/courses/{course_id}/lessons/{lesson_id}")
def get_lesson(course_id: str, lesson_id: str, principal: Principal = Depends(current_principal),
               c: Container = Depends(get_container)) -> dict:
    return c.lessons.get(principal, course_id, lesson_id)


@router.post("/courses/{course_id}/lessons/{lesson_id}/complete")
def complete_upload(course_id: str, lesson_id: str,
                    principal: Principal = Depends(require_instructor),
                    c: Container = Depends(get_container)) -> dict:
    return c.lessons.complete_upload(principal, course_id, lesson_id)


@router.get("/courses/{course_id}/lessons/{lesson_id}/media")
def media(course_id: str, lesson_id: str,
          mode: Literal["video", "audio", "document"] = "video",
          principal: Principal = Depends(current_principal),
          c: Container = Depends(get_container)) -> dict:
    return c.lessons.media_url(principal, course_id, lesson_id, mode)


# ---- Enrollment -------------------------------------------------------------------------
@router.post("/courses/{course_id}/enroll", status_code=201)
def enroll(course_id: str, principal: Principal = Depends(current_principal),
           c: Container = Depends(get_container)) -> dict:
    return c.enrollments.enroll_free(principal, course_id)


@router.get("/me/enrollments")
def my_enrollments(principal: Principal = Depends(current_principal),
                   c: Container = Depends(get_container)) -> dict:
    return {"items": c.enrollments.mine(principal)}
