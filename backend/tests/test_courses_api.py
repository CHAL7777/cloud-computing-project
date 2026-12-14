from tests.conftest import (
    create_course,
    create_video_lesson,
    mark_lesson_processed,
    published_course,
    register,
)


def test_only_instructors_create_courses(client):
    student, _ = register(client, "STUDENT")
    response = client.post("/courses", headers=student, json={"title": "Hack", "priceETB": 0})
    assert response.status_code == 403


def test_new_course_is_a_draft_hidden_from_catalog(client):
    instructor, user = register(client, "INSTRUCTOR")
    course = create_course(client, instructor, price=250)
    assert course["status"] == "DRAFT" and course["instructorId"] == user["userId"]
    assert client.get("/courses").json()["items"] == []
    # The owner can still open the draft; anyone else gets 404 (drafts do not "exist").
    assert client.get(f"/courses/{course['courseId']}", headers=instructor).status_code == 200
    student, _ = register(client)
    assert client.get(f"/courses/{course['courseId']}", headers=student).status_code == 404
    assert client.get(f"/courses/{course['courseId']}").status_code == 404


def test_publish_requires_a_ready_lesson(client, aws, settings):
    instructor, _ = register(client, "INSTRUCTOR")
    course = create_course(client, instructor)
    path = f"/courses/{course['courseId']}"
    assert client.patch(path, headers=instructor, json={"status": "PUBLISHED"}).status_code == 409
    lesson = create_video_lesson(client, instructor, course["courseId"])["lesson"]
    mark_lesson_processed(aws, settings, course["courseId"], lesson["lessonId"])
    assert client.patch(path, headers=instructor, json={"status": "PUBLISHED"}).status_code == 200
    catalog = client.get("/courses").json()["items"]
    assert [c["courseId"] for c in catalog] == [course["courseId"]]


def test_other_instructor_cannot_edit(client):
    owner, _ = register(client, "INSTRUCTOR")
    intruder, _ = register(client, "INSTRUCTOR")
    course = create_course(client, owner)
    response = client.patch(f"/courses/{course['courseId']}", headers=intruder,
                            json={"title": "Taken over"})
    assert response.status_code == 403


def test_price_validation(client):
    instructor, _ = register(client, "INSTRUCTOR")
    response = client.post("/courses", headers=instructor, json={"title": "X course",
                                                                  "priceETB": -5})
    assert response.status_code == 422


def test_catalog_pagination(client, aws, settings):
    for i in range(3):
        published_course(client, aws, settings, price=i * 100)
    first = client.get("/courses?limit=2").json()
    assert len(first["items"]) == 2 and first["nextCursor"]
    second = client.get(f"/courses?limit=2&cursor={first['nextCursor']}").json()
    assert len(second["items"]) == 1
    ids = {c["courseId"] for c in first["items"] + second["items"]}
    assert len(ids) == 3
    assert client.get("/courses?cursor=@@bad@@").status_code == 422


def test_instructor_dashboard_lists_own_courses_only(client):
    a, _ = register(client, "INSTRUCTOR")
    b, _ = register(client, "INSTRUCTOR")
    create_course(client, a, title="Course A1")
    create_course(client, a, title="Course A2")
    create_course(client, b, title="Course B1")
    titles = {c["title"] for c in client.get("/instructor/courses", headers=a).json()["items"]}
    assert titles == {"Course A1", "Course A2"}
