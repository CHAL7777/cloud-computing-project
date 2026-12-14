"""Test fixtures.

Unit/API tests run against `moto`, an in-process fake of S3/DynamoDB, so they need no
Docker, no LocalStack and no network — fast enough to run on every commit in CI.
The table definitions below mirror infra/terraform/dynamodb.tf; the LocalStack
integration tests (tests/integration at the repo root) catch any drift between the two.
"""

import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from app import aws as aws_factory
from app.config import Settings
from app.container import build_container, get_container
from app.main import create_app
from app.security.tokens import generate_private_key_pem

TABLES = [
    {"name": "edustream-users", "keys": [("userId", "S", "HASH")]},
    {
        "name": "edustream-courses",
        "keys": [("courseId", "S", "HASH")],
        "gsis": [
            ("status-createdAt-index", "status", "createdAt"),
            ("instructorId-createdAt-index", "instructorId", "createdAt"),
        ],
    },
    {"name": "edustream-lessons", "keys": [("courseId", "S", "HASH"), ("lessonId", "S", "RANGE")]},
    {
        "name": "edustream-enrollments",
        "keys": [("userId", "S", "HASH"), ("courseId", "S", "RANGE")],
        "gsis": [("courseId-userId-index", "courseId", "userId")],
    },
    {
        "name": "edustream-payments",
        "keys": [("txRef", "S", "HASH")],
        "gsis": [("userId-createdAt-index", "userId", "createdAt")],
    },
    {"name": "edustream-mock-gateway-ledger", "keys": [("txRef", "S", "HASH")]},
]


def create_tables(dynamodb) -> None:
    for spec in TABLES:
        attrs = {name: kind for name, kind, _ in spec["keys"]}
        gsis = []
        for index, pk, sk in spec.get("gsis", []):
            attrs.setdefault(pk, "S")
            attrs.setdefault(sk, "S")
            gsis.append({
                "IndexName": index,
                "KeySchema": [{"AttributeName": pk, "KeyType": "HASH"},
                              {"AttributeName": sk, "KeyType": "RANGE"}],
                "Projection": {"ProjectionType": "ALL"},
            })
        kwargs = {
            "TableName": spec["name"],
            "KeySchema": [{"AttributeName": n, "KeyType": t} for n, _, t in spec["keys"]],
            "AttributeDefinitions": [{"AttributeName": n, "AttributeType": k}
                                     for n, k in attrs.items()],
            "BillingMode": "PAY_PER_REQUEST",
        }
        if gsis:
            kwargs["GlobalSecondaryIndexes"] = gsis
        dynamodb.create_table(**kwargs)


@pytest.fixture(scope="session")
def private_key_pem() -> str:
    return generate_private_key_pem()


@pytest.fixture
def settings(private_key_pem, monkeypatch) -> Settings:
    # Make sure nothing in the developer's shell points boto3 at a real endpoint.
    for var in ("AWS_ENDPOINT_URL", "AWS_PROFILE", "AWS_SESSION_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    return Settings(
        _env_file=None,
        app_env="test",
        log_level="WARNING",
        jwt_private_key_pem=private_key_pem,
        public_api_url="http://testserver",
        frontend_url="http://frontend.test",
        payment_gateway="mock",
    )


@pytest.fixture
def aws(settings):
    with mock_aws():
        create_tables(aws_factory.dynamodb_resource(settings).meta.client)
        s3 = aws_factory.s3_client(settings)
        s3.create_bucket(Bucket=settings.raw_bucket)
        s3.create_bucket(Bucket=settings.processed_bucket)
        yield {"s3": s3, "dynamodb": aws_factory.dynamodb_resource(settings)}


@pytest.fixture
def container(settings, aws):
    return build_container(settings)


@pytest.fixture
def client(settings, container):
    app = create_app(settings)
    app.dependency_overrides[get_container] = lambda: container
    with TestClient(app) as test_client:
        yield test_client


# ---- Helpers used across test modules ----------------------------------------------------
_counter = {"n": 0}


def register(client, role="STUDENT", name="Abebe Kebede", password="correct-horse-1"):
    _counter["n"] += 1
    email = f"{role.lower()}{_counter['n']}@example.et"
    created = client.post("/auth/register", json={"fullName": name, "email": email,
                                                  "password": password, "role": role})
    assert created.status_code == 201, created.text
    login = client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    body = login.json()
    return {"Authorization": f"Bearer {body['accessToken']}"}, body["user"]


def create_course(client, headers, price=0, title="Intro to Cloud Computing"):
    response = client.post("/courses", headers=headers,
                           json={"title": title, "description": "Course", "priceETB": price})
    assert response.status_code == 201, response.text
    return response.json()


def create_video_lesson(client, headers, course_id, title="Lesson 1", size=1_000_000):
    response = client.post(f"/courses/{course_id}/lessons", headers=headers, json={
        "title": title, "kind": "VIDEO", "filename": "lecture one.mp4",
        "contentType": "video/mp4", "sizeBytes": size})
    assert response.status_code == 201, response.text
    return response.json()


def mark_lesson_processed(aws, settings, course_id, lesson_id, with_audio=True):
    """Simulates what the processing Lambda does (tested separately in processor/tests)."""
    video_key = f"processed/{course_id}/{lesson_id}/video_360p.mp4"
    audio_key = f"processed/{course_id}/{lesson_id}/audio_64k.mp3"
    aws["s3"].put_object(Bucket=settings.processed_bucket, Key=video_key, Body=b"v" * 100,
                         ContentType="video/mp4")
    values = {":ready": "READY", ":v": video_key, ":vb": 100, ":d": 61}
    expression = "SET #s = :ready, video360Key = :v, video360Bytes = :vb, durationSeconds = :d"
    if with_audio:
        aws["s3"].put_object(Bucket=settings.processed_bucket, Key=audio_key, Body=b"a" * 10,
                             ContentType="audio/mpeg")
        values.update({":a": audio_key, ":ab": 10})
        expression += ", audioKey = :a, audioBytes = :ab"
    aws["dynamodb"].Table(settings.lessons_table).update_item(
        Key={"courseId": course_id, "lessonId": lesson_id},
        UpdateExpression=expression,
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues=values,
    )


def published_course(client, aws, settings, price=0):
    """An instructor's published course with one READY video lesson."""
    instructor, _ = register(client, "INSTRUCTOR", name="Tigist Alemu")
    course = create_course(client, instructor, price=price)
    lesson = create_video_lesson(client, instructor, course["courseId"])["lesson"]
    mark_lesson_processed(aws, settings, course["courseId"], lesson["lessonId"])
    published = client.patch(f"/courses/{course['courseId']}", headers=instructor,
                              json={"status": "PUBLISHED"})
    assert published.status_code == 200, published.text
    return instructor, course, lesson
