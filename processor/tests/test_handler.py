"""Handler tests: S3 + DynamoDB faked with moto, FFmpeg replaced by fakes.

These cover the control flow that matters in production — idempotency, retries, failure
classification — independently of how fast or available FFmpeg is.
"""

from pathlib import Path

import boto3
import pytest
from moto import mock_aws

from processor import handler, media
from processor.media import MediaInfo

RAW, PROCESSED, TABLE = "raw-bucket", "processed-bucket", "lessons"
COURSE, LESSON = "crs_" + "1" * 20, "les_" + "2" * 20
KEY = f"videos/{COURSE}/{LESSON}/source.mp4"


@pytest.fixture
def env(monkeypatch, tmp_path):
    for var in ("AWS_ENDPOINT_URL", "AWS_PROFILE"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    monkeypatch.setattr(handler, "PROCESSED_BUCKET", PROCESSED)
    monkeypatch.setattr(handler, "LESSONS_TABLE", TABLE)
    monkeypatch.setattr(handler, "WORK_DIR", str(tmp_path))
    handler._clients.clear()
    with mock_aws():
        s3 = boto3.client("s3")
        s3.create_bucket(Bucket=RAW)
        s3.create_bucket(Bucket=PROCESSED)
        ddb = boto3.resource("dynamodb")
        table = ddb.create_table(
            TableName=TABLE, BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "courseId", "KeyType": "HASH"},
                       {"AttributeName": "lessonId", "KeyType": "RANGE"}],
            AttributeDefinitions=[{"AttributeName": "courseId", "AttributeType": "S"},
                                  {"AttributeName": "lessonId", "AttributeType": "S"}])
        table.put_item(Item={"courseId": COURSE, "lessonId": LESSON, "kind": "VIDEO",
                             "status": "PENDING_UPLOAD", "processingAttempts": 0})
        yield {"s3": s3, "table": table}
    handler._clients.clear()


@pytest.fixture
def fake_ffmpeg(monkeypatch):
    calls = {"transcode": 0, "mp3": 0, "fail_with": None, "has_audio": True}

    def probe(_path):
        return MediaInfo(61.0, True, calls["has_audio"], 1920, 1080)

    def transcode(_src, dst, _has_audio, _timeout):
        calls["transcode"] += 1
        if calls["fail_with"]:
            raise calls["fail_with"]
        Path(dst).write_bytes(b"v" * 300)

    def mp3(_src, dst, _timeout):
        calls["mp3"] += 1
        Path(dst).write_bytes(b"a" * 50)

    monkeypatch.setattr(media, "probe", probe)
    monkeypatch.setattr(media, "transcode_360p", transcode)
    monkeypatch.setattr(media, "extract_mp3", mp3)
    return calls


def upload(env, body=b"0" * 1000, key=KEY):
    return env["s3"].put_object(Bucket=RAW, Key=key, Body=body)["ETag"].strip('"')


def event(key=KEY, etag="etag-1"):
    encoded = key.replace(" ", "+")
    return {"Records": [{"eventSource": "aws:s3", "eventName": "ObjectCreated:Post",
                         "s3": {"bucket": {"name": RAW},
                                "object": {"key": encoded, "eTag": etag}}}]}


def lesson(env):
    return env["table"].get_item(Key={"courseId": COURSE, "lessonId": LESSON})["Item"]


def test_happy_path(env, fake_ffmpeg):
    etag = upload(env)
    result = handler.lambda_handler(event(etag=etag), None)["results"][0]
    assert result["result"] == "processed"
    item = lesson(env)
    assert item["status"] == "READY" and item["sourceEtag"] == etag
    assert item["video360Bytes"] == 300 and item["audioBytes"] == 50
    assert item["video360Key"] == f"processed/{COURSE}/{LESSON}/video_360p.mp4"
    head = env["s3"].head_object(Bucket=PROCESSED, Key=item["video360Key"])
    assert head["ContentType"] == "video/mp4" and head["Metadata"]["source-etag"] == etag
    assert item["processingAttempts"] == 1


def test_duplicate_event_is_skipped(env, fake_ffmpeg):
    etag = upload(env)
    handler.lambda_handler(event(etag=etag), None)
    again = handler.lambda_handler(event(etag=etag), None)["results"][0]
    assert again["result"] == "skipped_duplicate"
    assert fake_ffmpeg["transcode"] == 1  # FFmpeg ran once, not twice


def test_reupload_with_new_etag_is_reprocessed(env, fake_ffmpeg):
    handler.lambda_handler(event(etag=upload(env)), None)
    new_etag = upload(env, body=b"1" * 2000)
    assert handler.lambda_handler(event(etag=new_etag), None)["results"][0]["result"] == "processed"
    assert lesson(env)["sourceEtag"] == new_etag and fake_ffmpeg["transcode"] == 2


def test_permanent_failure_is_recorded_and_not_retried(env, fake_ffmpeg):
    etag = upload(env)
    fake_ffmpeg["fail_with"] = media.InvalidMediaError("ffmpeg could not decode the input")
    result = handler.lambda_handler(event(etag=etag), None)["results"][0]  # no exception
    assert result["result"] == "failed_permanent"
    item = lesson(env)
    assert item["status"] == "FAILED" and item["failureRetryable"] is False
    # A duplicate delivery of the same bad file must not burn another FFmpeg run.
    assert handler.lambda_handler(event(etag=etag), None)["results"][0]["result"] == \
        "skipped_duplicate"


def test_transient_failure_raises_so_lambda_retries_then_succeeds(env, fake_ffmpeg):
    etag = upload(env)
    fake_ffmpeg["fail_with"] = media.TranscodeError("ffmpeg exited with 137 (out of memory)")
    with pytest.raises(media.TranscodeError):
        handler.lambda_handler(event(etag=etag), None)
    assert lesson(env)["status"] == "FAILED" and lesson(env)["failureRetryable"] is True

    fake_ffmpeg["fail_with"] = None  # Lambda's automatic retry
    assert handler.lambda_handler(event(etag=etag), None)["results"][0]["result"] == "processed"
    assert lesson(env)["processingAttempts"] == 2


def test_video_without_audio_track(env, fake_ffmpeg):
    fake_ffmpeg["has_audio"] = False
    handler.lambda_handler(event(etag=upload(env)), None)
    item = lesson(env)
    assert item["status"] == "READY" and "audioKey" not in item and fake_ffmpeg["mp3"] == 0


def test_unknown_lesson_and_foreign_keys(env, fake_ffmpeg):
    orphan = f"videos/{COURSE}/les_{'9' * 20}/source.mp4"
    upload(env, key=orphan)
    assert handler.lambda_handler(event(key=orphan), None)["results"][0]["result"] == \
        "skipped_missing"
    other = "uploads/random file.mp4"
    assert handler.lambda_handler(event(key=other), None)["results"][0]["result"] == "ignored_key"
    assert fake_ffmpeg["transcode"] == 0


def test_stale_processing_claim_is_taken_over(env, fake_ffmpeg):
    etag = upload(env)
    env["table"].update_item(
        Key={"courseId": COURSE, "lessonId": LESSON},
        UpdateExpression="SET #s = :p, processingStartedAt = :t, sourceEtag = :e",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":p": "PROCESSING", ":t": "2020-01-01T00:00:00.000Z",
                                   ":e": etag})
    # A crashed/timed-out invocation left the lesson PROCESSING long ago: take over.
    assert handler.lambda_handler(event(etag=etag), None)["results"][0]["result"] == "processed"


def test_fresh_processing_claim_blocks_concurrent_duplicate(env, fake_ffmpeg):
    etag = upload(env)
    store = handler.LessonStatusStore(env["table"])
    ref = handler.parse_raw_video_key(KEY)
    assert store.begin(ref, etag, KEY) == "started"
    assert store.begin(ref, etag, KEY) == "duplicate"


def test_source_deleted_before_processing_is_permanent(env, fake_ffmpeg):
    # Event arrives, but the object is gone (deleted/replaced): do not retry forever.
    result = handler.lambda_handler(event(etag="etag-of-deleted-object"), None)["results"][0]
    assert result["result"] == "failed_permanent" and "no longer exists" in result["error"]
    assert lesson(env)["failureRetryable"] is False


def test_oversized_source_is_permanent_failure(env, fake_ffmpeg, monkeypatch):
    monkeypatch.setattr(handler, "MAX_INPUT_BYTES", 10)
    result = handler.lambda_handler(event(etag=upload(env)), None)["results"][0]
    assert result["result"] == "failed_permanent" and fake_ffmpeg["transcode"] == 0
