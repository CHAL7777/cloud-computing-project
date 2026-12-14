"""Runs the real encoder pipeline with whatever ffmpeg is on PATH (skipped if none).

On Fedora's `ffmpeg-free` this exercises the libopenh264 fallback; inside Lambda the
bundled static build uses libx264. Test media is generated synthetically (no copyrighted
content): a moving test pattern with a 440 Hz tone.
"""

import shutil
import subprocess

import pytest

from processor import media

pytestmark = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not on PATH")


@pytest.fixture(autouse=True)
def system_ffmpeg(monkeypatch):
    monkeypatch.setenv("FFMPEG_PATH", shutil.which("ffmpeg"))
    media.ffmpeg_path.cache_clear()
    yield
    media.ffmpeg_path.cache_clear()


def _make_source(path, size="854x480", audio=True, seconds=3):
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-f", "lavfi",
           "-i", f"testsrc2=size={size}:rate=30:duration={seconds}"]
    if audio:
        cmd += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}"]
    cmd += ["-c:v", "mpeg4", "-q:v", "4"]
    if audio:
        cmd += ["-c:a", "aac"]
    subprocess.run([*cmd, str(path)], check=True, capture_output=True, timeout=60)


def test_transcode_and_extract(tmp_path):
    src = tmp_path / "source.mp4"
    _make_source(src)
    info = media.probe(str(src))
    assert info.has_video and info.has_audio and info.height == 480
    assert info.duration_seconds == pytest.approx(3, abs=0.2)

    video = tmp_path / "video_360p.mp4"
    media.transcode_360p(str(src), str(video), info.has_audio, timeout=120)
    out = media.probe(str(video))
    assert out.height == 360 and out.width % 2 == 0 and out.has_audio
    # faststart: the 'moov' index must appear before the 'mdat' media payload.
    head = video.read_bytes()
    assert head.find(b"moov") < head.find(b"mdat")

    mp3 = tmp_path / "audio.mp3"
    media.extract_mp3(str(src), str(mp3), timeout=60)
    audio = media.probe(str(mp3))
    assert audio.has_audio and not audio.has_video


def test_small_source_is_not_upscaled(tmp_path):
    src = tmp_path / "tiny.mp4"
    _make_source(src, size="320x240", audio=False, seconds=1)
    out = tmp_path / "out.mp4"
    media.transcode_360p(str(src), str(out), has_audio=False, timeout=60)
    assert media.probe(str(out)).height == 240


def test_garbage_input_is_permanent_error(tmp_path):
    bogus = tmp_path / "fake.mp4"
    bogus.write_bytes(b"\x00\x01this is not a video" * 100)
    with pytest.raises(media.InvalidMediaError):
        media.probe(str(bogus))
