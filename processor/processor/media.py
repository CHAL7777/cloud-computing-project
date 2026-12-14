"""FFmpeg wrapper: probe, 360p H.264 transcode, MP3 extraction.

Encoding choices (all aimed at cheap mobile data and weak 3G/4G links):
  * 360p, never upscaled, even dimensions (H.264 with yuv420p requires even width/height).
  * Capped CRF: CRF 28 sets the quality target, -maxrate/-bufsize cap the bitrate so a
    high-motion scene cannot spike data usage.
  * -movflags +faststart moves the MP4 index ("moov atom") to the front, so playback
    starts after the first bytes arrive instead of after the whole file downloads.
  * Frame rate capped at 30 fps; a keyframe every 4 s keeps seeking responsive.
  * Mono audio: lectures are speech; stereo would double audio data for no benefit.
"""

import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from functools import lru_cache

TARGET_HEIGHT = 360
CRF = "28"
MAX_VIDEO_RATE = "600k"
VIDEO_BUFFER = "1200k"
VIDEO_AUDIO_RATE = "64k"
MP3_RATE = "64k"


class MediaError(Exception):
    """Base class. Unexpected failures are retryable (Lambda retries the event)."""


class PermanentMediaError(MediaError):
    """Retrying cannot help (bad input, too large, too long)."""


class InvalidMediaError(PermanentMediaError):
    pass


class CapacityError(PermanentMediaError):
    pass


class TranscodeError(MediaError):
    pass


@lru_cache
def ffmpeg_path() -> str:
    """FFMPEG_PATH env var, else the static binary bundled via imageio-ffmpeg, else PATH."""
    if explicit := os.environ.get("FFMPEG_PATH"):
        return explicit
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        found = shutil.which("ffmpeg")
        if not found:
            raise MediaError("ffmpeg binary not found") from None
        return found


@lru_cache
def h264_encoder(ffmpeg: str) -> str:
    """libx264 (best quality per bit) if compiled in; Fedora's ffmpeg-free only has openh264."""
    listing = subprocess.run(  # noqa: S603 — fixed argument list, no shell
        [ffmpeg, "-hide_banner", "-encoders"], capture_output=True, text=True, timeout=30
    ).stdout
    for encoder in ("libx264", "libopenh264"):
        if f" {encoder} " in listing:
            return encoder
    raise MediaError("No H.264 encoder available in this ffmpeg build")


@dataclass(frozen=True)
class MediaInfo:
    duration_seconds: float
    has_video: bool
    has_audio: bool
    width: int | None
    height: int | None


_DURATION = re.compile(r"Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)")
_VIDEO = re.compile(r"Stream #\d+:\d+.*?: Video: [^\n]*?, (\d{2,5})x(\d{2,5})")
_AUDIO = re.compile(r"Stream #\d+:\d+.*?: Audio: ")


def parse_probe(stderr: str) -> MediaInfo:
    if "Invalid data found when processing input" in stderr:
        raise InvalidMediaError("Not a recognizable media file")
    duration = _DURATION.search(stderr)
    if not duration:
        raise InvalidMediaError("Could not read media duration")
    hours, minutes, seconds = duration.groups()
    video = _VIDEO.search(stderr)
    return MediaInfo(
        duration_seconds=int(hours) * 3600 + int(minutes) * 60 + float(seconds),
        has_video=video is not None,
        has_audio=_AUDIO.search(stderr) is not None,
        width=int(video.group(1)) if video else None,
        height=int(video.group(2)) if video else None,
    )


def probe(path: str, timeout: float = 60) -> MediaInfo:
    # With no output file ffmpeg exits with code 1, but prints the stream table on stderr.
    result = subprocess.run(  # noqa: S603
        [ffmpeg_path(), "-hide_banner", "-nostdin", "-i", path],
        capture_output=True, text=True, timeout=timeout,
    )
    return parse_probe(result.stderr)


def video_360p_command(ffmpeg: str, src: str, dst: str, has_audio: bool, encoder: str) -> list[str]:
    cmd = [ffmpeg, "-hide_banner", "-nostdin", "-y", "-i", src, "-map", "0:v:0"]
    if has_audio:
        cmd += ["-map", "0:a:0"]
    cmd += ["-vf", f"scale=-2:'trunc(min({TARGET_HEIGHT},ih)/2)*2',format=yuv420p",
            "-fpsmax", "30", "-g", "120"]
    if encoder == "libx264":
        cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", CRF, "-profile:v", "main",
                "-maxrate", MAX_VIDEO_RATE, "-bufsize", VIDEO_BUFFER]
    else:  # openh264 has no CRF mode: use an average bitrate with the same cap
        cmd += ["-c:v", encoder, "-b:v", "450k", "-maxrate", MAX_VIDEO_RATE]
    if has_audio:
        cmd += ["-c:a", "aac", "-b:a", VIDEO_AUDIO_RATE, "-ac", "1"]
    cmd += ["-movflags", "+faststart", dst]
    return cmd


def mp3_command(ffmpeg: str, src: str, dst: str) -> list[str]:
    return [ffmpeg, "-hide_banner", "-nostdin", "-y", "-i", src, "-map", "0:a:0", "-vn",
            "-c:a", "libmp3lame", "-b:a", MP3_RATE, "-ac", "1", "-ar", "44100", dst]


def run(cmd: list[str], timeout: float) -> None:
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)  # noqa: S603
    except subprocess.TimeoutExpired as exc:
        raise TranscodeError(f"ffmpeg timed out after {int(timeout)} s") from exc
    if result.returncode != 0:
        tail = result.stderr[-800:]
        if "Invalid data found" in tail or "does not contain any stream" in tail:
            raise InvalidMediaError(f"ffmpeg could not decode the input: {tail[-200:]}")
        raise TranscodeError(f"ffmpeg exited with {result.returncode}: {tail}")


def transcode_360p(src: str, dst: str, has_audio: bool, timeout: float) -> None:
    ffmpeg = ffmpeg_path()
    run(video_360p_command(ffmpeg, src, dst, has_audio, h264_encoder(ffmpeg)), timeout)


def extract_mp3(src: str, dst: str, timeout: float) -> None:
    run(mp3_command(ffmpeg_path(), src, dst), timeout)
