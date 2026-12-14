"""Lesson uploads and secure media delivery."""

import logging
import re

from app.errors import ConflictError, NotFoundError, ValidationFailedError
from app.repositories.common import new_id, utc_now
from app.repositories.lessons import LessonRepository
from app.security.tokens import Principal
from app.services.courses import CourseService, is_owner
from app.services.enrollments import EnrollmentService
from app.services.storage import (
    DOCUMENT_CONTENT_TYPES,
    VIDEO_CONTENT_TYPES,
    StorageService,
    processed_document_key,
    raw_document_key,
    raw_video_key,
)

logger = logging.getLogger(__name__)

PDF_MAGIC = b"%PDF-"
_SAFE_NAME = re.compile(r"[^A-Za-z0-9._ -]+")


class LessonService:
    def __init__(self, lessons: LessonRepository, courses: CourseService,
                 enrollments: EnrollmentService, storage: StorageService,
                 max_video_bytes: int, max_document_bytes: int,
                 upload_ttl: int, media_ttl: int) -> None:
        self._lessons = lessons
        self._courses = courses
        self._enrollments = enrollments
        self._storage = storage
        self._max_video = max_video_bytes
        self._max_document = max_document_bytes
        self._upload_ttl = upload_ttl
        self._media_ttl = media_ttl

    # ---- Instructor: create lesson + upload permission --------------------------------
    def create_upload(self, principal: Principal, course_id: str, title: str, kind: str,
                      filename: str, content_type: str, size_bytes: int) -> dict:
        self._courses.get_owned(principal, course_id)
        allowed, limit = (
            (VIDEO_CONTENT_TYPES, self._max_video) if kind == "VIDEO"
            else (DOCUMENT_CONTENT_TYPES, self._max_document)
        )
        if content_type not in allowed:
            raise ValidationFailedError(
                f"Unsupported content type for {kind}: {content_type}. "
                f"Allowed: {', '.join(sorted(allowed))}"
            )
        if size_bytes > limit:
            raise ValidationFailedError(f"File too large: {size_bytes} bytes (limit {limit})")

        lesson_id = new_id("les")
        key = (raw_video_key(course_id, lesson_id, allowed[content_type]) if kind == "VIDEO"
               else raw_document_key(course_id, lesson_id))
        now = utc_now()
        lesson = {
            "courseId": course_id,
            "lessonId": lesson_id,
            "title": title.strip(),
            "kind": kind,
            "position": self._courses.allocate_lesson_position(course_id),
            "status": "PENDING_UPLOAD",
            "rawKey": key,
            "contentType": content_type,
            "originalFilename": _SAFE_NAME.sub("_", filename)[:200],
            "declaredBytes": size_bytes,
            "processingAttempts": 0,
            "createdAt": now,
            "updatedAt": now,
        }
        self._lessons.create(lesson)
        upload = self._storage.presigned_upload(key, content_type, limit, self._upload_ttl)
        logger.info("upload authorized", extra={"course_id": course_id, "lesson_id": lesson_id,
                                                "kind": kind, "bytes": size_bytes})
        return {"lesson": lesson, "upload": upload}

    # ---- Instructor: confirm the browser finished uploading ---------------------------
    def complete_upload(self, principal: Principal, course_id: str, lesson_id: str) -> dict:
        self._courses.get_owned(principal, course_id)
        lesson = self._get(course_id, lesson_id)
        info = self._storage.head(self._storage.raw_bucket, lesson["rawKey"])
        if info is None:
            raise ConflictError("Upload not found in storage yet")

        if lesson["kind"] == "VIDEO":
            # The S3 event may already have started processing; that is fine.
            self._lessons.mark_uploaded(course_id, lesson_id, info.size, info.etag)
        elif lesson["status"] == "PENDING_UPLOAD":
            # Never trust the declared content type: check the file signature ("magic bytes").
            head = self._storage.read_prefix(self._storage.raw_bucket, lesson["rawKey"], 5)
            if head != PDF_MAGIC:
                self._lessons.mark_failed(course_id, lesson_id, "File is not a valid PDF")
                raise ValidationFailedError("Uploaded file is not a valid PDF")
            target = processed_document_key(course_id, lesson_id)
            self._storage.copy_to_processed(lesson["rawKey"], target, "application/pdf")
            self._lessons.mark_document_ready(course_id, lesson_id, target, info.size)
        return self._get(course_id, lesson_id)

    # ---- Read ---------------------------------------------------------------------------
    def list_for_course(self, principal: Principal | None, course_id: str) -> list[dict]:
        course = self._courses.get_visible(principal, course_id)
        owner = is_owner(principal, course)
        return [lesson_view(x, owner) for x in self._lessons.list_for_course(course_id)]

    def get(self, principal: Principal, course_id: str, lesson_id: str) -> dict:
        course = self._courses.get_visible(principal, course_id)
        return lesson_view(self._get(course_id, lesson_id), is_owner(principal, course))

    # ---- Student: secure media URL --------------------------------------------------------
    def media_url(self, principal: Principal, course_id: str, lesson_id: str, mode: str) -> dict:
        course = self._courses.get_visible(principal, course_id)
        self._enrollments.ensure_access(principal, course)  # 402/403 before anything leaks
        lesson = self._get(course_id, lesson_id)
        if lesson["status"] != "READY":
            raise ConflictError(f"Lesson is not ready (status: {lesson['status']})")

        key_field, size_field, content_type = {
            "video": ("video360Key", "video360Bytes", "video/mp4"),
            "audio": ("audioKey", "audioBytes", "audio/mpeg"),
            "document": ("documentKey", "documentBytes", "application/pdf"),
        }[mode]
        key = lesson.get(key_field)
        if not key:
            raise NotFoundError(f"This lesson has no {mode} version")
        signed = self._storage.presigned_download(key, self._media_ttl)
        logger.info("media url issued", extra={"user_id": principal.user_id,
                                               "lesson_id": lesson_id, "mode": mode})
        return {**signed, "mode": mode, "contentType": content_type,
                "sizeBytes": lesson.get(size_field), "issuedAt": utc_now()}

    def _get(self, course_id: str, lesson_id: str) -> dict:
        lesson = self._lessons.get(course_id, lesson_id)
        if not lesson:
            raise NotFoundError("Lesson not found")
        return lesson


_PUBLIC_LESSON_FIELDS = ("courseId", "lessonId", "title", "kind", "position", "status",
                         "durationSeconds", "video360Bytes", "audioBytes", "documentBytes")


def lesson_view(lesson: dict, owner: bool) -> dict:
    """Owners see everything (keys, errors, timings); students see only what a player needs."""
    if owner:
        return lesson
    view = {k: lesson[k] for k in _PUBLIC_LESSON_FIELDS if k in lesson}
    view["hasVideo"] = bool(lesson.get("video360Key"))
    view["hasAudio"] = bool(lesson.get("audioKey"))
    view["hasDocument"] = bool(lesson.get("documentKey"))
    return view
