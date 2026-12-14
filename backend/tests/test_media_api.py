from urllib.parse import parse_qs, urlparse

from tests.conftest import create_course, create_video_lesson, published_course, register


def media(client, headers, course, lesson, mode="video"):
    return client.get(f"/courses/{course['courseId']}/lessons/{lesson['lessonId']}/media",
                      params={"mode": mode}, headers=headers)


def test_paid_course_requires_payment(client, aws, settings):
    _, course, lesson = published_course(client, aws, settings, price=300)
    student, _ = register(client)
    response = media(client, student, course, lesson)
    assert response.status_code == 402
    assert client.post(f"/courses/{course['courseId']}/enroll", headers=student).status_code == 402


def test_free_course_requires_enrollment_then_issues_short_lived_url(client, aws, settings):
    _, course, lesson = published_course(client, aws, settings, price=0)
    student, _ = register(client)
    assert media(client, student, course, lesson).status_code == 403

    assert client.post(f"/courses/{course['courseId']}/enroll", headers=student).status_code == 201
    assert client.post(f"/courses/{course['courseId']}/enroll", headers=student).status_code == 409

    response = media(client, student, course, lesson)
    assert response.status_code == 200
    body = response.json()
    query = parse_qs(urlparse(body["url"]).query)
    assert query["X-Amz-Expires"] == [str(settings.media_url_ttl_seconds)]
    assert "X-Amz-Signature" in query
    assert urlparse(body["url"]).path.endswith("video_360p.mp4")
    assert body["contentType"] == "video/mp4" and body["sizeBytes"] == 100

    audio = media(client, student, course, lesson, "audio").json()
    assert audio["contentType"] == "audio/mpeg" and audio["url"].split("?")[0].endswith(".mp3")
    assert media(client, student, course, lesson, "document").status_code == 404
    assert media(client, student, course, lesson, "4k").status_code == 422


def test_unauthenticated_and_wrong_role(client, aws, settings):
    _, course, lesson = published_course(client, aws, settings)
    assert media(client, {}, course, lesson).status_code == 401
    other_instructor, _ = register(client, "INSTRUCTOR")
    assert media(client, other_instructor, course, lesson).status_code == 403
    # Instructors cannot enroll as students.
    assert client.post(f"/courses/{course['courseId']}/enroll",
                       headers=other_instructor).status_code == 403


def test_owner_can_preview_without_enrollment(client, aws, settings):
    instructor, course, lesson = published_course(client, aws, settings, price=999)
    assert media(client, instructor, course, lesson).status_code == 200


def test_lesson_not_ready_returns_conflict(client, aws, settings):
    instructor, course, _ = published_course(client, aws, settings, price=0)
    pending = create_video_lesson(client, instructor, course["courseId"],
                                  title="Lesson 2")["lesson"]
    student, _ = register(client)
    client.post(f"/courses/{course['courseId']}/enroll", headers=student)
    assert media(client, student, course, pending).status_code == 409


def test_students_never_see_storage_keys(client, aws, settings):
    instructor, course, _ = published_course(client, aws, settings)
    student_view = client.get(f"/courses/{course['courseId']}/lessons").json()["items"][0]
    assert "rawKey" not in student_view and "video360Key" not in student_view
    assert student_view["hasVideo"] and student_view["hasAudio"]
    owner_view = client.get(f"/courses/{course['courseId']}/lessons",
                            headers=instructor).json()["items"][0]
    assert "rawKey" in owner_view


def test_draft_course_media_is_invisible(client, aws, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    lesson = create_video_lesson(client, instructor, course["courseId"])["lesson"]
    student, _ = register(client)
    assert media(client, student, course, lesson).status_code == 404


def test_my_enrollments(client, aws, settings):
    _, course, _ = published_course(client, aws, settings)
    student, _ = register(client)
    client.post(f"/courses/{course['courseId']}/enroll", headers=student)
    items = client.get("/me/enrollments", headers=student).json()["items"]
    assert [(e["courseId"], e["accessStatus"], e["paymentGateway"]) for e in items] == [
        (course["courseId"], "ACTIVE", "FREE")]
    detail = client.get(f"/courses/{course['courseId']}", headers=student).json()
    assert detail["enrolled"] is True
