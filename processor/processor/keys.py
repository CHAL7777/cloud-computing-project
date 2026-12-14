"""Object-key contract between the API (which builds raw keys) and this processor.

  raw:       videos/<courseId>/<lessonId>/source.<ext>
  processed: processed/<courseId>/<lessonId>/video_360p.mp4
             processed/<courseId>/<lessonId>/audio_64k.mp3

The pattern is strict on purpose: anything else in the bucket (or a crafted key such as
"videos/../../x") is ignored rather than processed.
"""

import re
from dataclasses import dataclass

_RAW_VIDEO = re.compile(
    r"^videos/(?P<course>crs_[0-9a-f]{20})/(?P<lesson>les_[0-9a-f]{20})/"
    r"source\.(?P<ext>mp4|mov|mkv|webm)$"
)


@dataclass(frozen=True)
class LessonRef:
    course_id: str
    lesson_id: str
    extension: str


def parse_raw_video_key(key: str) -> LessonRef | None:
    match = _RAW_VIDEO.match(key)
    if not match:
        return None
    return LessonRef(match["course"], match["lesson"], match["ext"])


def processed_keys(ref: LessonRef) -> tuple[str, str]:
    base = f"processed/{ref.course_id}/{ref.lesson_id}"
    return f"{base}/video_360p.mp4", f"{base}/audio_64k.mp3"
