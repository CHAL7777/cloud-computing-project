import pytest

from processor import media
from processor.keys import parse_raw_video_key, processed_keys

COURSE = "crs_" + "a" * 20
LESSON = "les_" + "b" * 20


def test_parse_valid_key():
    ref = parse_raw_video_key(f"videos/{COURSE}/{LESSON}/source.mov")
    assert (ref.course_id, ref.lesson_id, ref.extension) == (COURSE, LESSON, "mov")
    assert processed_keys(ref) == (f"processed/{COURSE}/{LESSON}/video_360p.mp4",
                                   f"processed/{COURSE}/{LESSON}/audio_64k.mp3")


@pytest.mark.parametrize("key", [
    f"documents/{COURSE}/{LESSON}/document.pdf",      # PDFs are not videos
    f"videos/{COURSE}/{LESSON}/source.exe",           # unsupported extension
    f"videos/{COURSE}/../{LESSON}/source.mp4",        # traversal attempt
    f"videos/{COURSE}/{LESSON}/other.mp4",
    f"videos/{COURSE}/{LESSON}/source.mp4/extra",
    "videos/crs_short/les_short/source.mp4",
    "",
])
def test_reject_unexpected_keys(key):
    assert parse_raw_video_key(key) is None


SAMPLE_STDERR = """Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'source.mp4':
  Duration: 00:12:03.48, start: 0.000000, bitrate: 8123 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 7990 kb/s, 30 fps, 30 tbr
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s
At least one output file must be specified"""  # noqa: E501


def test_parse_probe_video_with_audio():
    info = media.parse_probe(SAMPLE_STDERR)
    assert info.duration_seconds == pytest.approx(723.48)
    assert (info.has_video, info.has_audio, info.width, info.height) == (True, True, 1920, 1080)


def test_parse_probe_audio_only_and_garbage():
    audio_only = "\n".join(line for line in SAMPLE_STDERR.splitlines() if "Video:" not in line)
    assert media.parse_probe(audio_only).has_video is False
    with pytest.raises(media.InvalidMediaError):
        media.parse_probe("x.mp4: Invalid data found when processing input")
    with pytest.raises(media.InvalidMediaError):
        media.parse_probe("no useful output")


def test_360p_command_has_low_bandwidth_settings():
    cmd = media.video_360p_command("ffmpeg", "in.mp4", "out.mp4", True, "libx264")
    joined = " ".join(cmd)
    assert "-movflags +faststart" in joined
    assert "min(360,ih)" in joined and "format=yuv420p" in joined
    assert "-crf 28" in joined and "-maxrate 600k" in joined and "-bufsize 1200k" in joined
    assert "-c:a aac -b:a 64k -ac 1" in joined
    assert cmd[-1] == "out.mp4"


def test_360p_command_without_audio_and_openh264():
    cmd = media.video_360p_command("ffmpeg", "in.mp4", "out.mp4", False, "libopenh264")
    assert "0:a:0" not in cmd and "-c:a" not in cmd
    assert "-crf" not in cmd and "-b:v" in cmd


def test_mp3_command():
    joined = " ".join(media.mp3_command("ffmpeg", "in.mp4", "out.mp3"))
    assert "-vn" in joined and "-c:a libmp3lame -b:a 64k -ac 1" in joined
