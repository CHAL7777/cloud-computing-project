"""Failure scenarios against the deployed stack."""

import json
import time

import httpx
import pytest

from tests.integration.conftest import create_lesson, make_video, register, upload, wait_for


@pytest.fixture
def course(api):
    instructor = register(api, "INSTRUCTOR")
    created = api.post("/courses", headers=instructor, json={"title": "Failure modes",
                                                             "priceETB": 0}).json()
    return instructor, created["courseId"]


def test_corrupt_video_fails_permanently(api, course, tmp_path):
    instructor, cid = course
    fake = tmp_path / "corrupt.mp4"
    fake.write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"garbage" * 5000)  # MP4 header, no media
    created = create_lesson(api, instructor, cid, fake)
    assert upload(created["upload"], fake, "video/mp4").status_code == 204
    lesson = wait_for(api, instructor, cid, created["lesson"]["lessonId"])
    assert lesson["status"] == "FAILED"
    assert lesson["failureRetryable"] is False
    assert lesson["errorMessage"]


def test_video_without_audio_track(api, course, ffmpeg, tmp_path):
    instructor, cid = course
    silent = make_video(ffmpeg, tmp_path / "silent.mp4", seconds=4, size="640x360", audio=False)
    created = create_lesson(api, instructor, cid, silent)
    assert upload(created["upload"], silent, "video/mp4").status_code == 204
    lesson = wait_for(api, instructor, cid, created["lesson"]["lessonId"])
    assert lesson["status"] == "READY" and "audioKey" not in lesson
    response = api.get(f"/courses/{cid}/lessons/{lesson['lessonId']}/media?mode=audio",
                       headers=instructor)
    assert response.status_code == 404


def test_duplicate_s3_event_does_not_reprocess(api, course, ffmpeg, tmp_path, outputs,
                                               aws_client):
    instructor, cid = course
    clip = make_video(ffmpeg, tmp_path / "dup.mp4", seconds=3, size="640x360")
    created = create_lesson(api, instructor, cid, clip)
    upload(created["upload"], clip, "video/mp4")
    lesson = wait_for(api, instructor, cid, created["lesson"]["lessonId"])
    assert lesson["status"] == "READY"

    # Replay the exact event S3 would deliver a second time (at-least-once delivery).
    event = {"Records": [{"eventSource": "aws:s3", "eventName": "ObjectCreated:Post", "s3": {
        "bucket": {"name": outputs["raw_bucket"]},
        "object": {"key": lesson["rawKey"], "eTag": lesson["sourceEtag"]}}}]}
    response = aws_client("lambda").invoke(FunctionName=outputs["processor_function"],
                                           Payload=json.dumps(event).encode())
    result = json.loads(response["Payload"].read())["results"][0]
    assert result["result"] == "skipped_duplicate"
    after = api.get(f"/courses/{cid}/lessons/{lesson['lessonId']}", headers=instructor).json()
    assert after["processingAttempts"] == lesson["processingAttempts"] == 1


def test_s3_rejects_upload_with_other_content_type(api, course, tmp_path):
    instructor, cid = course
    clip = tmp_path / "x.mp4"
    clip.write_bytes(b"0" * 1000)
    created = create_lesson(api, instructor, cid, clip)
    fields = {**created["upload"]["fields"], "Content-Type": "text/html"}
    with clip.open("rb") as handle:
        response = httpx.post(created["upload"]["url"], data=fields,
                              files={"file": ("x.html", handle, "text/html")})
    assert response.status_code == 403  # the signed policy pins the content type


def test_expired_link_is_rejected(outputs, s3):
    s3.put_object(Bucket=outputs["processed_bucket"], Key="processed/probe/expiry.txt", Body=b"x")
    url = s3.generate_presigned_url("get_object", ExpiresIn=1, Params={
        "Bucket": outputs["processed_bucket"], "Key": "processed/probe/expiry.txt"})
    assert httpx.get(url).status_code == 200
    time.sleep(2.5)
    assert httpx.get(url).status_code == 403


@pytest.mark.xfail(strict=True, reason="LocalStack (free plan) serves anonymous GETs on private "
                   "buckets; AWS S3 with Block Public Access returns 403. Verify on AWS.")
def test_anonymous_access_to_processed_media_is_denied(outputs, s3):
    s3.put_object(Bucket=outputs["processed_bucket"], Key="processed/probe/anon.txt", Body=b"x")
    response = httpx.get(f"http://localhost:4566/{outputs['processed_bucket']}/processed/probe/anon.txt")
    assert response.status_code == 403


def test_requests_without_valid_identity(api, course):
    _, cid = course
    assert api.get("/me/enrollments").status_code == 401
    assert api.get("/me/enrollments",
                   headers={"Authorization": "Bearer eyJhbGciOiJub25lIn0.e30."}).status_code == 401
    student = register(api, "STUDENT")
    assert api.post("/courses", headers=student, json={"title": "Nope"}).status_code == 403


@pytest.mark.slow
def test_crashing_event_is_retried_then_sent_to_dead_letter_queue(outputs, aws_client):
    """An event that crashes the handler is retried by Lambda (2x) and then parked in SQS."""
    sqs = aws_client("sqs")
    queue = outputs["processing_failures_queue_url"]
    sqs.purge_queue(QueueUrl=queue)
    aws_client("lambda").invoke(FunctionName=outputs["processor_function"],
                                InvocationType="Event",
                                Payload=json.dumps({"Records": [{"s3": "malformed"}]}).encode())
    deadline = time.monotonic() + 420
    while time.monotonic() < deadline:
        messages = sqs.receive_message(QueueUrl=queue, WaitTimeSeconds=10).get("Messages", [])
        if messages:
            record = json.loads(messages[0]["Body"])
            assert record["requestContext"]["condition"] == "RetriesExhausted"
            assert record["requestContext"]["approximateInvokeCount"] == 3
            return
    pytest.fail("no dead-letter message within 7 minutes")
