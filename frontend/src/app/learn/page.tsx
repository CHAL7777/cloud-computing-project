"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlossyTile, type Shape, type Tone } from "@/components/GlossyTile";
import { RequireRole } from "@/components/RequireRole";
import {
  AudioIcon,
  CheckIcon,
  ChevronLeft,
  ChevronRight,
  DocIcon,
  DownloadIcon,
  ExternalIcon,
  LockIcon,
  PlayIcon,
  ShieldIcon,
  SignalIcon,
  SpeedIcon,
  VideoIcon,
} from "@/components/icons";
import { Alert, Breadcrumbs, Button, ButtonLink, Card, Eyebrow, PageBand, ProgressBar, Skeleton } from "@/components/ui";
import { api, ApiError, type Course, type Lesson, type MediaLink } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDuration, mbPerMinute } from "@/lib/format";
import { describeConnection, isConstrained, readConnection, useConnection } from "@/lib/network";
import { getCourseProgress, getPosition, markCompleted, markIncomplete, recordVisit, savePosition } from "@/lib/progress";
import { useToast } from "@/lib/toast";

type Mode = "video" | "audio" | "document";
const MODE_KEY = "edustream.preferredMode";
const RATE_KEY = "edustream.playbackRate";
const RATES = [1, 1.25, 1.5, 2];
const look: Record<Mode, { tone: Tone; shape: Shape }> = {
  video: { tone: "violet", shape: "play" },
  audio: { tone: "rose", shape: "audio" },
  document: { tone: "indigo", shape: "stack" },
};

interface LoadError {
  status: number;
  message: string;
}
const toError = (err: unknown): LoadError => ({ status: err instanceof ApiError ? err.status : 0, message: (err as Error).message });

function Player() {
  const params = useSearchParams();
  const courseId = params.get("course") ?? "";
  const lessonId = params.get("lesson") ?? "";
  const { token } = useAuth();
  const toast = useToast();
  const connection = useConnection();

  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  // The mode is tied to the lesson it was chosen for, so a stale mode never fetches
  // media for the next lesson (which might not even have that format).
  const [selection, setSelection] = useState<{ lessonId: string; mode: Mode } | null>(null);
  const [link, setLink] = useState<MediaLink | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [completed, setCompleted] = useState<string[]>([]);
  const [rate, setRate] = useState(1);
  const [resumedAt, setResumedAt] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);

  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const refreshedOnce = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  const lastSaved = useRef(0);
  const requestId = useRef(0);

  const mode = selection?.lessonId === lessonId ? selection.mode : null;

  // Course + lesson list: for the playlist and prev/next.
  useEffect(() => {
    if (!courseId) return;
    Promise.all([api<Course>(`/courses/${courseId}`, { token }), api<{ items: Lesson[] }>(`/courses/${courseId}/lessons`, { token })])
      .then(([detail, list]) => {
        setCourse(detail);
        setLessons(list.items);
      })
      .catch(() => {
        /* the lesson request below reports access problems */
      });
    setCompleted(getCourseProgress(courseId).completed);
    try {
      const stored = Number(window.localStorage.getItem(RATE_KEY));
      if (RATES.includes(stored)) setRate(stored);
    } catch {
      /* storage unavailable */
    }
  }, [courseId, token]);

  // The lesson itself; picks the starting mode.
  useEffect(() => {
    let cancelled = false;
    setLesson(null);
    setLink(null);
    setError(null);
    setFinished(false);
    setResumedAt(null);
    pendingSeek.current = null;
    lastSaved.current = 0;
    api<Lesson>(`/courses/${courseId}/lessons/${lessonId}`, { token })
      .then((value) => {
        if (cancelled) return;
        setLesson(value);
        if (value.status !== "READY") return;
        if (value.kind === "DOCUMENT") return setSelection({ lessonId, mode: "document" });
        let preferred: string | null = null;
        try {
          preferred = window.localStorage.getItem(MODE_KEY);
        } catch {
          /* storage unavailable */
        }
        const hasVideo = Boolean(value.hasVideo ?? value.video360Key);
        const hasAudio = Boolean(value.hasAudio ?? value.audioKey);
        const wantsAudio = preferred === "audio" || (!preferred && isConstrained(readConnection()));
        setSelection({ lessonId, mode: (wantsAudio && hasAudio) || !hasVideo ? "audio" : "video" });
      })
      .catch((err) => !cancelled && setError(toError(err)));
    return () => {
      cancelled = true;
    };
  }, [courseId, lessonId, token]);

  const fetchLink = useCallback(
    async (selected: Mode) => {
      const id = ++requestId.current;
      setError(null);
      try {
        const result = await api<MediaLink>(`/courses/${courseId}/lessons/${lessonId}/media?mode=${selected}`, { token });
        if (id === requestId.current) setLink(result);
      } catch (err) {
        if (id === requestId.current) setError(toError(err));
      }
    },
    [courseId, lessonId, token],
  );

  useEffect(() => {
    if (!mode) return;
    refreshedOnce.current = false;
    fetchLink(mode);
  }, [mode, fetchLink]);

  // "Continue where you left off" on the dashboard, once we know the student has access.
  useEffect(() => {
    if (link && lesson) recordVisit({ courseId, lessonId: lesson.lessonId, lessonTitle: lesson.title, courseTitle: course?.title });
  }, [link, lesson, course, courseId]);

  // Save the playback position when leaving the lesson.
  useEffect(() => {
    return () => {
      const media = mediaRef.current;
      if (media && media.currentTime > 0 && !media.ended) savePosition(courseId, lessonId, media.currentTime);
    };
  }, [courseId, lessonId]);

  function choose(next: Mode) {
    if (next === mode) return;
    const media = mediaRef.current;
    if (media && media.currentTime > 0) pendingSeek.current = media.currentTime; // continue at the same moment
    setLink(null);
    setSelection({ lessonId, mode: next });
    try {
      if (next !== "document") window.localStorage.setItem(MODE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  function changeRate(next: number) {
    setRate(next);
    if (mediaRef.current) mediaRef.current.playbackRate = next;
    try {
      window.localStorage.setItem(RATE_KEY, String(next));
    } catch {
      /* ignore */
    }
  }

  function onLoadedMetadata() {
    const media = mediaRef.current;
    if (!media) return;
    media.playbackRate = rate;
    const fromSwitch = pendingSeek.current !== null;
    const target = pendingSeek.current ?? getPosition(courseId, lessonId);
    pendingSeek.current = null;
    if (target > 5 && (!Number.isFinite(media.duration) || target < media.duration - 10)) {
      media.currentTime = target;
      if (!fromSwitch) setResumedAt(target);
    }
  }

  function onTimeUpdate() {
    const media = mediaRef.current;
    if (media && Math.abs(media.currentTime - lastSaved.current) >= 5) {
      lastSaved.current = media.currentTime;
      savePosition(courseId, lessonId, media.currentTime);
    }
  }

  function onEnded() {
    markCompleted(courseId, lessonId);
    setCompleted(getCourseProgress(courseId).completed);
    setFinished(true);
  }

  function toggleComplete() {
    const done = completed.includes(lessonId);
    if (done) markIncomplete(courseId, lessonId);
    else markCompleted(courseId, lessonId);
    setCompleted(getCourseProgress(courseId).completed);
    toast(done ? "Marked as not completed" : "Lesson marked as completed");
  }

  // Pre-signed URLs expire. If playback/seek fails (e.g. the link expired mid-lecture),
  // fetch a fresh link once and resume from the same position.
  async function onMediaError() {
    if (!mode || refreshedOnce.current) return;
    refreshedOnce.current = true;
    pendingSeek.current = mediaRef.current?.currentTime ?? 0;
    await fetchLink(mode);
  }

  function startOver() {
    if (mediaRef.current) mediaRef.current.currentTime = 0;
    savePosition(courseId, lessonId, 0);
    setResumedAt(null);
  }

  const playable = useMemo(() => lessons.filter((l) => l.status === "READY"), [lessons]);
  const index = playable.findIndex((l) => l.lessonId === lessonId);
  const previous = index > 0 ? playable[index - 1] : null;
  const next = index >= 0 && index < playable.length - 1 ? playable[index + 1] : null;
  const href = (l: Lesson) => `/learn/?course=${courseId}&lesson=${l.lessonId}`;
  const isDone = completed.includes(lessonId);
  const doneCount = playable.filter((l) => completed.includes(l.lessonId)).length;

  const crumbs = [
    { label: "Courses", href: "/courses/" },
    { label: course?.title ?? "Course", href: `/course/?id=${courseId}` },
    { label: lesson?.title ?? "Lesson" },
  ];

  const band = (
    <PageBand>
      <div className="space-y-4">
        <Breadcrumbs dark items={crumbs} />
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300/90">Now learning</p>
          {course ? (
            <p className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{course.title}</p>
          ) : (
            <Skeleton dark className="mt-3 h-8 w-2/3" />
          )}
        </div>
      </div>
    </PageBand>
  );

  if (error && (error.status === 402 || error.status === 403)) {
    return (
      <>
        {band}
        <div className="mx-auto flex max-w-md flex-col items-center py-4 text-center">
          <GlossyTile tone="indigo" shape="lock" className="size-24 rounded-3xl" />
          <h1 className="mt-8 text-2xl font-bold tracking-tight text-ink">
            This lesson is <span className="text-brand-500">locked.</span>
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {course ? (
              <>
                Enroll in <b className="text-ink">{course.title}</b> to watch it, listen to it or read its handouts.
              </>
            ) : (
              error.message
            )}
          </p>
          <ButtonLink href={`/course/?id=${courseId}`} variant="accent" className="mt-8">
            <LockIcon className="size-4" /> View enrollment options
          </ButtonLink>
        </div>
      </>
    );
  }
  if (error && !lesson) {
    return (
      <Alert
        action={
          <Link href={`/course/?id=${courseId}`} className="font-semibold underline">
            Back to course
          </Link>
        }
      >
        {error.message}
      </Alert>
    );
  }

  const options: { mode: Mode; label: string; size?: number; available: boolean; Icon: typeof VideoIcon }[] = !lesson
    ? []
    : lesson.kind === "DOCUMENT"
      ? [{ mode: "document", label: "PDF handout", size: lesson.documentBytes, available: true, Icon: DocIcon }]
      : [
          { mode: "video", label: "Video 360p", size: lesson.video360Bytes, available: Boolean(lesson.hasVideo ?? lesson.video360Key), Icon: VideoIcon },
          { mode: "audio", label: "Audio only", size: lesson.audioBytes, available: Boolean(lesson.hasAudio ?? lesson.audioKey), Icon: AudioIcon },
        ];
  const audioAvailable = options.some((o) => o.mode === "audio" && o.available);
  const slow = isConstrained(connection);
  const connectionText = describeConnection(connection);

  return (
    <>
      {band}

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          {/* ---- Player ------------------------------------------------------------ */}
          {!lesson ? (
            <Skeleton className="aspect-video w-full rounded-3xl" />
          ) : lesson.status !== "READY" ? (
            <div className="grid aspect-video place-items-center rounded-3xl bg-surface p-6 text-center">
              <div>
                <GlossyTile tone="indigo" shape="cloud" className="mx-auto size-16" />
                <p className="mt-4 font-semibold text-ink">This lesson is still being prepared</p>
                <p className="mt-1 text-sm text-slate-600">Compression usually takes a few minutes. Check back soon.</p>
              </div>
            </div>
          ) : !link ? (
            <div className={`grid place-items-center rounded-3xl ${mode === "document" ? "h-56 bg-surface text-slate-500" : "aspect-video bg-ink text-white/60"}`}>
              <span role="status" className="flex items-center gap-3 text-sm">
                <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
                Preparing your secure link…
              </span>
            </div>
          ) : link.mode === "video" ? (
            <video
              key={link.url}
              ref={mediaRef}
              src={link.url}
              controls
              playsInline
              preload="metadata"
              controlsList="nodownload"
              onLoadedMetadata={onLoadedMetadata}
              onTimeUpdate={onTimeUpdate}
              onPause={onTimeUpdate}
              onEnded={onEnded}
              onError={onMediaError}
              className="aspect-video w-full rounded-3xl bg-black shadow-xl shadow-brand-900/10"
            />
          ) : link.mode === "audio" ? (
            <div className="panel-glow overflow-hidden rounded-3xl p-6 text-white sm:p-10">
              <div className="flex items-center gap-5">
                <GlossyTile tone="rose" shape="audio" className="size-20 shrink-0 sm:size-24" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/60">Audio-only mode</p>
                  <p className="mt-1 truncate text-xl font-bold tracking-tight sm:text-2xl">{lesson.title}</p>
                  <p className="mt-1 text-sm text-white/70">You can turn the screen off and keep listening.</p>
                </div>
              </div>
              <audio
                key={link.url}
                ref={mediaRef}
                src={link.url}
                controls
                preload="metadata"
                controlsList="nodownload"
                onLoadedMetadata={onLoadedMetadata}
                onTimeUpdate={onTimeUpdate}
                onPause={onTimeUpdate}
                onEnded={onEnded}
                onError={onMediaError}
                className="mt-8 w-full"
              />
            </div>
          ) : (
            <div className="flex flex-col items-start gap-6 rounded-3xl bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
              <GlossyTile tone="indigo" shape="stack" className="size-20 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">PDF handout</p>
                <p className="mt-1 text-xl font-bold tracking-tight text-ink">{lesson.title}</p>
                <p className="mt-1 text-sm text-slate-600">{formatBytes(link.sizeBytes)} · opens in your browser&apos;s PDF viewer</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    markCompleted(courseId, lessonId);
                    setCompleted(getCourseProgress(courseId).completed);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-black/80"
                >
                  Open PDF <ExternalIcon />
                </a>
                <a
                  href={link.url}
                  download
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-ink ring-1 ring-black/10 hover:bg-white/70"
                >
                  <DownloadIcon className="size-4" /> Save
                </a>
              </div>
            </div>
          )}

          {resumedAt !== null && (
            <div className="fade-up flex items-center justify-between gap-3 rounded-2xl bg-brand-50 px-4 py-2.5 text-sm text-brand-900">
              <span>Resumed at {formatDuration(resumedAt)}, where you left off.</span>
              <button onClick={startOver} className="font-semibold underline underline-offset-2">
                Start over
              </button>
            </div>
          )}

          {finished && (
            <div className="fade-up flex flex-col gap-4 rounded-3xl bg-ink p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-center gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-500">
                  <CheckIcon className="size-5" />
                </span>
                <div>
                  <p className="font-bold">Lesson complete</p>
                  <p className="text-sm text-white/70">{next ? `Up next: ${next.title}` : "That was the last lesson in this course."}</p>
                </div>
              </div>
              {next ? (
                <ButtonLink href={href(next)} variant="light">
                  Next lesson <ChevronRight />
                </ButtonLink>
              ) : (
                <ButtonLink href={`/course/?id=${courseId}`} variant="light">
                  Back to course
                </ButtonLink>
              )}
            </div>
          )}

          {/* ---- Title + format choice ------------------------------------------------ */}
          {lesson ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 space-y-3">
                  <Eyebrow>
                    Lesson {String(lesson.position).padStart(2, "0")}
                    {playable.length > 0 && index >= 0 && ` · ${index + 1} of ${playable.length}`}
                  </Eyebrow>
                  <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{lesson.title}</h1>
                  {lesson.durationSeconds ? <p className="text-sm text-slate-500">{formatDuration(lesson.durationSeconds)} long</p> : null}
                </div>
                {lesson.status === "READY" && (
                  <Button variant={isDone ? "secondary" : "ghost"} size="sm" onClick={toggleComplete} className={isDone ? "" : "ring-1 ring-black/10"}>
                    <CheckIcon className={`size-4 ${isDone ? "text-brand-600" : ""}`} />
                    {isDone ? "Completed" : "Mark complete"}
                  </Button>
                )}
              </div>

              {lesson.status === "READY" && (
                <div role="radiogroup" aria-label="Playback format" className="grid gap-3 sm:grid-cols-2">
                    {options.map((option) => {
                      const perMinute = mbPerMinute(option.size, lesson.durationSeconds);
                      const selected = mode === option.mode;
                      return (
                        <button
                          key={option.mode}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={!option.available}
                          onClick={() => choose(option.mode)}
                          className={`flex items-center gap-4 rounded-2xl p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            selected ? "bg-white shadow-lg shadow-brand-500/10 ring-2 ring-brand-500" : "bg-surface ring-1 ring-transparent hover:ring-black/10"
                          }`}
                        >
                          <GlossyTile tone={look[option.mode].tone} shape={look[option.mode].shape} className="size-12 shrink-0 rounded-xl" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2 font-bold text-ink">
                              {option.label}
                              {selected && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-800">Playing</span>}
                            </span>
                            <span className="block text-sm text-slate-600">
                              {formatBytes(option.size)}
                              {perMinute && ` · ${perMinute}`}
                              {!option.available && " · not available"}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}

              {mode === "video" && slow && audioAvailable && (
                <Alert
                  tone="warning"
                  action={
                    <button onClick={() => choose("audio")} className="whitespace-nowrap font-semibold underline underline-offset-2">
                      Switch to audio
                    </button>
                  }
                >
                  Your connection looks slow{connectionText ? ` (${connectionText})` : ""}. Audio-only uses about a tenth of the data and won&apos;t
                  stall.
                </Alert>
              )}

              {error && <Alert>{error.message}</Alert>}

              {lesson.status === "READY" && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {mode && mode !== "document" ? (
                    <div className="inline-flex items-center gap-0.5 rounded-full bg-surface p-1" role="group" aria-label="Playback speed">
                      <span className="flex items-center gap-1.5 pl-2.5 pr-1.5 text-xs font-medium text-slate-500">
                        <SpeedIcon className="size-4" /> Speed
                      </span>
                      {RATES.map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => changeRate(value)}
                          aria-pressed={rate === value}
                          className={`min-h-8 rounded-full px-3 text-xs font-semibold tabular-nums transition ${
                            rate === value ? "bg-white text-ink shadow-sm ring-1 ring-black/5" : "text-slate-500 hover:text-ink"
                          }`}
                        >
                          {value}×
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span />
                  )}
                  {connectionText && (
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <SignalIcon className="text-slate-400" /> {connectionText}
                    </p>
                  )}
                </div>
              )}

              <nav aria-label="Lesson navigation" className="grid grid-cols-2 gap-3 border-t border-black/5 pt-6">
                {previous ? (
                  <Link href={href(previous)} className="group flex min-w-0 items-center gap-3 rounded-2xl p-3 ring-1 ring-black/[0.07] transition hover:ring-brand-500">
                    <ChevronLeft className="size-5 shrink-0 text-slate-400 group-hover:text-brand-600" />
                    <span className="min-w-0">
                      <span className="block text-xs text-slate-500">Previous</span>
                      <span className="block truncate text-sm font-semibold text-ink">{previous.title}</span>
                    </span>
                  </Link>
                ) : (
                  <span />
                )}
                {next && (
                  <Link
                    href={href(next)}
                    className="group col-start-2 flex min-w-0 items-center justify-end gap-3 rounded-2xl p-3 text-right ring-1 ring-black/[0.07] transition hover:ring-brand-500"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs text-slate-500">Next</span>
                      <span className="block truncate text-sm font-semibold text-ink">{next.title}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-slate-400 group-hover:text-brand-600" />
                  </Link>
                )}
              </nav>

              {link && (
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <ShieldIcon className="size-4 text-slate-400" />
                  Personal secure link · valid until {new Date(link.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <Skeleton className="h-7 w-32 rounded-full" />
              <Skeleton className="h-8 w-2/3" />
              <div className="grid gap-3 pt-3 sm:grid-cols-2">
                <Skeleton className="h-20 rounded-2xl" />
                <Skeleton className="h-20 rounded-2xl" />
              </div>
            </div>
          )}
        </div>

        {/* ---- Playlist ------------------------------------------------------------------ */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="overflow-hidden p-0">
            <div className="space-y-3 border-b border-black/5 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Course content</p>
              {course ? (
                <Link href={`/course/?id=${courseId}`} className="block font-bold leading-snug text-ink hover:text-brand-700">
                  {course.title}
                </Link>
              ) : (
                <Skeleton className="h-5 w-3/4" />
              )}
              {playable.length > 0 && (
                <div className="space-y-1.5">
                  <ProgressBar value={doneCount / playable.length} label="Course progress" size="sm" />
                  <p className="text-xs text-slate-500">
                    {doneCount} of {playable.length} completed · saved on this device
                  </p>
                </div>
              )}
            </div>
            <ol className="max-h-[26rem] overflow-y-auto p-2 lg:max-h-[calc(100vh-16rem)]">
              {lessons.length === 0 &&
                [0, 1, 2, 3].map((i) => (
                  <li key={i} className="p-2">
                    <Skeleton className="h-10" />
                  </li>
                ))}
              {lessons.map((item) => {
                const current = item.lessonId === lessonId;
                const done = completed.includes(item.lessonId);
                const ready = item.status === "READY";
                const content = (
                  <>
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums ${
                        done ? "bg-brand-600 text-white" : current ? "bg-ink text-white" : "bg-surface text-slate-500"
                      }`}
                    >
                      {done ? <CheckIcon className="size-4" /> : current ? <PlayIcon className="size-3" /> : item.position}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${current ? "font-bold text-ink" : "font-medium text-slate-700"}`}>{item.title}</span>
                      <span className="flex items-center gap-1.5 text-xs text-slate-500">
                        {item.kind === "DOCUMENT" ? <DocIcon className="size-3.5" /> : <VideoIcon className="size-3.5" />}
                        {!ready ? "Being prepared" : item.kind === "DOCUMENT" ? `PDF · ${formatBytes(item.documentBytes)}` : formatDuration(item.durationSeconds)}
                      </span>
                    </span>
                  </>
                );
                return (
                  <li key={item.lessonId}>
                    {ready ? (
                      <Link
                        href={href(item)}
                        aria-current={current ? "page" : undefined}
                        className={`flex items-center gap-3 rounded-2xl p-2.5 transition-colors ${current ? "bg-brand-50" : "hover:bg-surface"}`}
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3 rounded-2xl p-2.5 opacity-60">{content}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
        </aside>
      </div>
    </>
  );
}

export default function LearnPage() {
  return (
    <RequireRole>
      <Suspense fallback={<Skeleton className="aspect-video w-full rounded-3xl" />}>
        <Player />
      </Suspense>
    </RequireRole>
  );
}
