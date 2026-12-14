"""Integration tests against the stack deployed to LocalStack by scripts/deploy_local.sh.

Everything here goes through the real moving parts: API Gateway -> Lambda (FastAPI) ->
DynamoDB/S3, browser-style pre-signed uploads, S3 event notifications -> processor Lambda
-> FFmpeg. Test media is generated with the local ffmpeg (synthetic patterns, no
copyrighted content).

Run:  backend/.venv/bin/python -m pytest tests/integration -c tests/integration/pytest.ini
"""

import itertools
import json
import shutil
import subprocess
import time
from pathlib import Path

import boto3
import httpx
import pytest
from botocore.config import Config

ROOT = Path(__file__).resolve().parents[2]
OUTPUTS = ROOT / "build" / "outputs.local.json"
ENDPOINT = "http://localhost:4566"
AWS = dict(endpoint_url=ENDPOINT, region_name="us-east-1",
           aws_access_key_id="test", aws_secret_access_key="test")
_ids = itertools.count(1)


@pytest.fixture(scope="session")
def outputs() -> dict:
    try:
        httpx.get(f"{ENDPOINT}/_localstack/health", timeout=3).raise_for_status()
    except httpx.HTTPError:
        pytest.skip("LocalStack is not running")
    if not OUTPUTS.exists():
        pytest.skip("Stack not deployed: run scripts/deploy_local.sh")
    return {k: v["value"] for k, v in json.loads(OUTPUTS.read_text()).items()}


@pytest.fixture(scope="session")
def api(outputs):
    with httpx.Client(base_url=outputs["api_base_url"], timeout=60) as client:
        yield client


@pytest.fixture(scope="session")
def s3():
    return boto3.client("s3", config=Config(s3={"addressing_style": "path"}), **AWS)


@pytest.fixture(scope="session")
def aws_client():
    return lambda service: boto3.client(service, **AWS)


@pytest.fixture(scope="session")
def ffmpeg():
    path = shutil.which("ffmpeg")
    if not path:
        pytest.skip("ffmpeg is needed to generate test media")
    return path


def register(api, role: str) -> dict:
    n = next(_ids)
    email = f"it-{role.lower()}-{n}-{int(time.time() * 1000)}@example.et"
    body = {"fullName": f"Test {role.title()} {n}", "email": email,
            "password": "integration-pass-1", "role": role}
    assert api.post("/auth/register", json=body).status_code == 201
    login = api.post("/auth/login", json={"email": email, "password": body["password"]})
    assert login.status_code == 200, login.text
    return {"Authorization": f"Bearer {login.json()['accessToken']}"}


def make_video(ffmpeg: str, path: Path, seconds=10, size="1280x720", audio=True) -> Path:
    cmd = [ffmpeg, "-hide_banner", "-nostdin", "-y", "-f", "lavfi",
           "-i", f"testsrc2=size={size}:rate=30:duration={seconds}"]
    if audio:
        cmd += ["-f", "lavfi", "-i", f"sine=frequency=330:duration={seconds}"]
    cmd += ["-c:v", "mpeg4", "-q:v", "3"] + (["-c:a", "aac", "-b:a", "128k"] if audio else [])
    subprocess.run([*cmd, str(path)], check=True, capture_output=True, timeout=120)
    return path


def create_lesson(api, headers, course_id, path: Path, kind="VIDEO", content_type="video/mp4",
                  title="Lesson"):
    response = api.post(f"/courses/{course_id}/lessons", headers=headers, json={
        "title": title, "kind": kind, "filename": path.name, "contentType": content_type,
        "sizeBytes": path.stat().st_size})
    assert response.status_code == 201, response.text
    return response.json()


def upload(grant: dict, path: Path, content_type: str) -> httpx.Response:
    """Exactly what the browser does: multipart POST of the policy fields + file to S3."""
    with path.open("rb") as handle:
        return httpx.post(grant["url"], data=grant["fields"],
                          files={"file": (path.name, handle, content_type)}, timeout=120)


def wait_for(api, headers, course_id, lesson_id, done=("READY", "FAILED"), timeout=300) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        lesson = api.get(f"/courses/{course_id}/lessons/{lesson_id}", headers=headers).json()
        if lesson["status"] in done:
            return lesson
        time.sleep(2)
    raise AssertionError(f"lesson stayed {lesson['status']} for {timeout}s")


def probe(ffmpeg: str, path: Path) -> str:
    return subprocess.run([ffmpeg, "-hide_banner", "-i", str(path)], capture_output=True,
                          text=True, timeout=60).stderr
