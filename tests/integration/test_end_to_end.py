"""The complete user journey, through API Gateway and both Lambda functions."""

import json
import time
from urllib.parse import parse_qs, urlparse

import httpx

from tests.integration.conftest import (
    ROOT,
    create_lesson,
    make_video,
    probe,
    register,
    upload,
    wait_for,
)

RESULTS = ROOT / "build" / "e2e-results.json"


def test_instructor_to_paying_student(api, ffmpeg, tmp_path):
    timings: dict[str, float] = {}

    # --- Instructor publishes a course with a video lesson and a PDF handout ----------
    instructor = register(api, "INSTRUCTOR")
    course = api.post("/courses", headers=instructor, json={
        "title": "Cloud Computing Fundamentals", "description": "Integration test course",
        "priceETB": 300}).json()
    cid = course["courseId"]

    source = make_video(ffmpeg, tmp_path / "lecture.mp4", seconds=10, size="1280x720")
    created = create_lesson(api, instructor, cid, source, title="What is the cloud?")
    lesson = created["lesson"]

    started = time.monotonic()
    uploaded = upload(created["upload"], source, "video/mp4")
    assert uploaded.status_code == 204, uploaded.text  # straight to S3, not through the API
    completed = api.post(f"/courses/{cid}/lessons/{lesson['lessonId']}/complete", headers=instructor)
    assert completed.status_code == 200

    ready = wait_for(api, instructor, cid, lesson["lessonId"])
    timings["upload_to_ready_seconds"] = round(time.monotonic() - started, 1)
    assert ready["status"] == "READY", ready.get("errorMessage")
    assert abs(ready["durationSeconds"] - 10) < 0.5
    assert ready["video360Bytes"] > 0 and ready["audioBytes"] > 0

    pdf = tmp_path / "handout.pdf"
    pdf.write_bytes(b"%PDF-1.4\n% EduStream handout\n" + b"0" * 2048 + b"\n%%EOF\n")
    doc = create_lesson(api, instructor, cid, pdf, kind="DOCUMENT",
                        content_type="application/pdf", title="Handout")
    assert upload(doc["upload"], pdf, "application/pdf").status_code == 204
    doc_ready = api.post(f"/courses/{cid}/lessons/{doc['lesson']['lessonId']}/complete",
                         headers=instructor).json()
    assert doc_ready["status"] == "READY"

    published = api.patch(f"/courses/{cid}", headers=instructor, json={"status": "PUBLISHED"})
    assert published.status_code == 200
    assert cid in [c["courseId"] for c in api.get("/courses?limit=50").json()["items"]]

    # --- The processed media really is 360p, fast-start MP4 + MP3 ----------------------
    video_link = api.get(f"/courses/{cid}/lessons/{lesson['lessonId']}/media?mode=video",
                         headers=instructor).json()
    video = httpx.get(video_link["url"], timeout=60)
    assert video.status_code == 200 and video.headers["content-type"] == "video/mp4"
    (tmp_path / "out.mp4").write_bytes(video.content)
    info = probe(ffmpeg, tmp_path / "out.mp4")
    assert "x360" in info and "h264" in info, info
    assert video.content.find(b"moov") < video.content.find(b"mdat")  # +faststart

    audio_link = api.get(f"/courses/{cid}/lessons/{lesson['lessonId']}/media?mode=audio",
                         headers=instructor).json()
    audio = httpx.get(audio_link["url"], timeout=60)
    (tmp_path / "out.mp3").write_bytes(audio.content)
    assert "mp3" in probe(ffmpeg, tmp_path / "out.mp3")

    # --- A student must pay before any media URL is issued ----------------------------
    student = register(api, "STUDENT")
    media_path = f"/courses/{cid}/lessons/{lesson['lessonId']}/media"
    assert api.get(media_path, headers=student).status_code == 402

    checkout = api.post("/payments/checkout", headers=student, json={"courseId": cid}).json()
    tx = checkout["txRef"]
    assert api.post(f"/payments/{tx}/verify", headers=student).json()["status"] == "PENDING"
    assert api.get(media_path, headers=student).status_code == 402

    page = httpx.get(checkout["checkoutUrl"], timeout=30)  # the hosted checkout page
    assert page.status_code == 200 and "300 ETB" in page.text
    paid = httpx.post(f"{checkout['checkoutUrl']}?outcome=success", timeout=30)
    assert paid.status_code == 303 and tx in paid.headers["location"]

    confirmed = api.post(f"/payments/{tx}/verify", headers=student).json()
    assert confirmed["status"] == "SUCCESS"
    assert api.post(f"/payments/{tx}/verify", headers=student).json()["status"] == "SUCCESS"
    enrollments = api.get("/me/enrollments", headers=student).json()["items"]
    assert [(e["courseId"], e["paymentRef"]) for e in enrollments] == [(cid, tx)]

    # --- Enrolled student streams: full GET, byte-range seek, audio, PDF -----------------
    link = api.get(media_path, headers=student).json()
    assert parse_qs(urlparse(link["url"]).query)["X-Amz-Expires"] == ["900"]
    assert httpx.get(link["url"], timeout=60).status_code == 200
    seek = httpx.get(link["url"], headers={"Range": "bytes=1000-1999"}, timeout=60)
    assert seek.status_code == 206 and len(seek.content) == 1000
    assert api.get(f"{media_path}?mode=audio", headers=student).status_code == 200
    doc_link = api.get(f"/courses/{cid}/lessons/{doc['lesson']['lessonId']}/media?mode=document",
                       headers=student).json()
    assert httpx.get(doc_link["url"], timeout=30).content.startswith(b"%PDF-")

    # --- A modified link is rejected by S3 --------------------------------------------
    tampered = link["url"].replace("X-Amz-Expires=900", "X-Amz-Expires=99999")
    assert httpx.get(tampered, timeout=30).status_code == 403

    RESULTS.write_text(json.dumps({
        **timings,
        "source_bytes": source.stat().st_size,
        "video360_bytes": ready["video360Bytes"],
        "audio_bytes": ready["audioBytes"],
        "processing_ms": ready.get("processingMs"),
        "video_transcode_ms": ready.get("videoTranscodeMs"),
        "audio_extract_ms": ready.get("audioExtractMs"),
    }, indent=2))
