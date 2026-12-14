import pytest

from tests.conftest import create_course, create_video_lesson, register


def test_video_upload_authorization(client, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    body = create_video_lesson(client, instructor, course["courseId"], size=5_000_000)
    lesson, upload = body["lesson"], body["upload"]

    assert lesson["status"] == "PENDING_UPLOAD" and lesson["position"] == 1
    assert lesson["rawKey"] == f"videos/{course['courseId']}/{lesson['lessonId']}/source.mp4"
    assert lesson["originalFilename"] == "lecture one.mp4"
    assert upload["url"].endswith(f"/{settings.raw_bucket}") or settings.raw_bucket in upload["url"]
    assert upload["fields"]["key"] == lesson["rawKey"]
    assert upload["fields"]["Content-Type"] == "video/mp4"
    assert "policy" in upload["fields"] and upload["maxBytes"] == settings.max_video_bytes

    second = create_video_lesson(client, instructor, course["courseId"], title="Lesson 2")
    assert second["lesson"]["position"] == 2


@pytest.mark.parametrize("kind,content_type", [
    ("VIDEO", "image/png"), ("VIDEO", "application/x-msdownload"), ("DOCUMENT", "video/mp4"),
])
def test_unsupported_types_rejected(client, kind, content_type):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    response = client.post(f"/courses/{course['courseId']}/lessons", headers=instructor, json={
        "title": "Bad file", "kind": kind, "filename": "x", "contentType": content_type,
        "sizeBytes": 100})
    assert response.status_code == 422


def test_oversized_upload_rejected_before_any_url_is_issued(client, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    response = client.post(f"/courses/{course['courseId']}/lessons", headers=instructor, json={
        "title": "Huge", "kind": "VIDEO", "filename": "huge.mp4", "contentType": "video/mp4",
        "sizeBytes": settings.max_video_bytes + 1})
    assert response.status_code == 422


def test_only_the_owner_instructor_can_upload(client):
    owner, _ = register(client, "INSTRUCTOR")
    other, _ = register(client, "INSTRUCTOR")
    student, _ = register(client, "STUDENT")
    course = create_course(client, owner)
    payload = {"title": "Lesson", "kind": "VIDEO", "filename": "a.mp4", "contentType": "video/mp4",
               "sizeBytes": 10}
    path = f"/courses/{course['courseId']}/lessons"
    assert client.post(path, headers=other, json=payload).status_code == 403
    assert client.post(path, headers=student, json=payload).status_code == 403
    assert client.post(path, json=payload).status_code == 401


def _document_lesson(client, headers, course_id):
    response = client.post(f"/courses/{course_id}/lessons", headers=headers, json={
        "title": "Handout", "kind": "DOCUMENT", "filename": "notes.pdf",
        "contentType": "application/pdf", "sizeBytes": 2048})
    assert response.status_code == 201
    return response.json()["lesson"]


def test_pdf_is_verified_by_magic_bytes_and_copied_to_processed(client, aws, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    lesson = _document_lesson(client, instructor, course["courseId"])
    path = f"/courses/{course['courseId']}/lessons/{lesson['lessonId']}/complete"

    assert client.post(path, headers=instructor).status_code == 409  # nothing uploaded yet
    aws["s3"].put_object(Bucket=settings.raw_bucket, Key=lesson["rawKey"],
                         Body=b"%PDF-1.7\n...", ContentType="application/pdf")
    done = client.post(path, headers=instructor)
    assert done.status_code == 200 and done.json()["status"] == "READY"
    copied = aws["s3"].head_object(Bucket=settings.processed_bucket, Key=done.json()["documentKey"])
    assert copied["ContentType"] == "application/pdf"


def test_fake_pdf_is_rejected(client, aws, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    lesson = _document_lesson(client, instructor, course["courseId"])
    aws["s3"].put_object(Bucket=settings.raw_bucket, Key=lesson["rawKey"],
                         Body=b"MZ\x90\x00 this is an .exe renamed to .pdf")
    path = f"/courses/{course['courseId']}/lessons/{lesson['lessonId']}/complete"
    assert client.post(path, headers=instructor).status_code == 422
    status = client.get(f"/courses/{course['courseId']}/lessons/{lesson['lessonId']}",
                        headers=instructor).json()["status"]
    assert status == "FAILED"


def test_video_complete_marks_uploaded(client, aws, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    lesson = create_video_lesson(client, instructor, course["courseId"])["lesson"]
    aws["s3"].put_object(Bucket=settings.raw_bucket, Key=lesson["rawKey"], Body=b"0" * 64)
    response = client.post(
        f"/courses/{course['courseId']}/lessons/{lesson['lessonId']}/complete", headers=instructor)
    assert response.json()["status"] == "UPLOADED"
    assert response.json()["sourceBytes"] == 64
