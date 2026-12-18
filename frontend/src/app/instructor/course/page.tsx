"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { BarList } from "@/components/BarList";
import { GlossyTile } from "@/components/GlossyTile";
import { AlertIcon, CheckIcon, CloseIcon, DocIcon, ExternalIcon, EyeIcon, PencilIcon, UploadIcon, VideoIcon } from "@/components/icons";
import { RequireRole } from "@/components/RequireRole";
import { Photo } from "@/components/Photo";
import { Alert, Breadcrumbs, Button, Card, EmptyState, Eyebrow, Field, Input, PageBand, ProgressBar, Skeleton, StatCard, StatusBadge, Textarea } from "@/components/ui";
import { api, ApiError, uploadToStorage, type Course, type Lesson, type LessonStatus, type UploadGrant } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDuration, formatLength, formatPrice, plural, savedFraction, titleFromFilename } from "@/lib/format";
import { useToast } from "@/lib/toast";

const VIDEO_TYPES: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm" };
const MAX_VIDEO = 2 * 1024 ** 3;
const MAX_PDF = 50 * 1024 ** 2;
const ACCEPT = "video/mp4,video/quicktime,video/x-matroska,video/webm,application/pdf,.mp4,.mov,.mkv,.webm,.pdf";

interface Picked {
  file: File;
  kind: "VIDEO" | "DOCUMENT";
  contentType: string;
}

/** Decide lesson kind and content type; some browsers report "" for .mkv, so fall back to the extension. */
function inspect(file: File): Picked | string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const videoType = Object.values(VIDEO_TYPES).includes(file.type) ? file.type : VIDEO_TYPES[ext];
  if (file.type === "application/pdf" || (!file.type && ext === "pdf")) {
    return file.size > MAX_PDF ? "Handouts must be at most 50 MB." : { file, kind: "DOCUMENT", contentType: "application/pdf" };
  }
  if (videoType) {
    return file.size > MAX_VIDEO ? "Videos must be at most 2 GB." : { file, kind: "VIDEO", contentType: videoType };
  }
  return "Choose an MP4, MOV, MKV or WebM video, or a PDF handout.";
}

const IN_FLIGHT: LessonStatus[] = ["UPLOADED", "PROCESSING"];

function ManageCourse() {
  const courseId = useSearchParams().get("id") ?? "";
  const { token } = useAuth();
  const toast = useToast();
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const previousStatus = useRef<Map<string, LessonStatus>>(new Map());

  const load = useCallback(async () => {
    try {
      const [detail, list] = await Promise.all([
        api<Course>(`/courses/${courseId}`, { token }),
        api<{ items: Lesson[] }>(`/courses/${courseId}/lessons`, { token }),
      ]);
      // Announce lessons that finished processing since the last poll.
      for (const lesson of list.items) {
        const before = previousStatus.current.get(lesson.lessonId);
        if (before && before !== lesson.status) {
          if (lesson.status === "READY") toast(`“${lesson.title}” is ready for students`);
          if (lesson.status === "FAILED") toast(`“${lesson.title}” could not be processed`, "error");
        }
        previousStatus.current.set(lesson.lessonId, lesson.status);
      }
      setCourse(detail);
      setLessons(list.items);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err : new ApiError(0, "error", "Could not load the course"));
    }
  }, [courseId, token, toast]);

  useEffect(() => {
    if (courseId) load();
  }, [courseId, load]);

  // Poll while the Lambda pipeline is working on an upload. (An abandoned upload stays
  // PENDING_UPLOAD forever, so that state does not keep the poll alive.)
  const pending = lessons.some((l) => IN_FLIGHT.includes(l.status));
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(load, 4000);
    return () => window.clearInterval(timer);
  }, [pending, load]);

  const stats = useMemo(() => {
    const ready = lessons.filter((l) => l.status === "READY");
    const videos = ready.filter((l) => l.kind === "VIDEO");
    const source = videos.reduce((sum, l) => sum + (l.sourceBytes ?? 0), 0);
    const optimized = videos.reduce((sum, l) => sum + (l.video360Bytes ?? 0), 0);
    return {
      ready: ready.length,
      seconds: lessons.reduce((sum, l) => sum + (l.durationSeconds ?? 0), 0),
      source,
      optimized,
      saved: savedFraction(source, optimized),
    };
  }, [lessons]);

  async function setStatus(status: Course["status"]) {
    setActionError(null);
    setPublishing(true);
    try {
      setCourse(await api<Course>(`/courses/${courseId}`, { method: "PATCH", token, body: { status } }));
      toast(status === "PUBLISHED" ? "Course published — students can now find it" : "Course moved back to draft");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Update failed");
    }
    setPublishing(false);
  }

  if (!courseId || loadError?.status === 404) {
    return (
      <EmptyState
        art={<Photo name="teacher" sizes="128px" position="60% 25%" className="h-36 w-28 rounded-3xl object-cover" />}
        title="Course not found"
        action={
          <Link href="/instructor/" className="font-semibold text-brand-700 hover:underline">
            Back to your courses
          </Link>
        }
      />
    );
  }
  if (loadError && !course) return <Alert>{loadError.message}</Alert>;
  if (!course) return <ManageSkeleton />;

  const canPublish = stats.ready > 0;

  return (
    <>
      <PageBand>
        <div className="space-y-5">
        <Breadcrumbs dark items={[{ label: "Your courses", href: "/instructor/" }, { label: course.title }]} />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Eyebrow dark>Manage course</Eyebrow>
              <StatusBadge status={course.status} />
            </div>
            <h1 className="break-words text-3xl font-bold leading-[1.1] tracking-tight sm:text-[2.6rem]">{course.title}</h1>
            <p className="text-sm text-white/70">
              {formatPrice(course.priceETB)} · {plural(lessons.length, "lesson")}
              {stats.seconds > 0 && ` · ${formatLength(stats.seconds)}`}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 lg:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="#add-lesson"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/15 lg:hidden"
              >
                <UploadIcon className="size-4" /> Add lesson
              </a>
              <Link
                href={`/course/?id=${courseId}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/15"
              >
                <EyeIcon className="size-4" /> Student view
              </Link>
              {course.status === "DRAFT" ? (
                <Button variant="accent" onClick={() => setStatus("PUBLISHED")} disabled={!canPublish} loading={publishing}>
                  Publish course
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setStatus("DRAFT")} loading={publishing}>
                  Unpublish
                </Button>
              )}
            </div>
            {course.status === "DRAFT" && !canPublish && <p className="text-xs text-white/60">Publishing needs at least one ready lesson.</p>}
          </div>
        </div>
        </div>
      </PageBand>

      {actionError && (
        <div className="mb-6">
          <Alert>{actionError}</Alert>
        </div>
      )}

      <div data-reveal className="mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Ready lessons" value={`${stats.ready}/${lessons.length}`} hint={pending ? "Processing in progress…" : undefined} />
        <StatCard label="Total length" value={stats.seconds ? formatLength(stats.seconds) : "—"} />
        <StatCard label="Original uploads" value={formatBytes(stats.source)} hint="Ready video lessons" />
        <StatCard
          label="Data saved for students"
          value={stats.saved !== null ? `${Math.round(stats.saved * 100)}%` : "—"}
          hint={stats.saved !== null ? `${formatBytes(stats.optimized)} at 360p` : "Once a video is ready"}
        />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <section aria-labelledby="lessons" className="min-w-0">
          <h2 id="lessons" className="mb-4 text-lg font-bold tracking-tight">
            Lessons
          </h2>
          {lessons.length === 0 ? (
            <EmptyState
              art={<Photo name="teacher" sizes="128px" position="60% 25%" className="h-36 w-28 rounded-3xl object-cover" />}
              title="Upload your first lecture"
              body="Drop a video into the upload box. We create a 360p version and an audio-only track automatically."
            />
          ) : (
            <ul className="space-y-3">
              {lessons.map((lesson) => (
                <LessonRow key={lesson.lessonId} lesson={lesson} courseId={courseId} />
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <UploadCard courseId={courseId} onUploaded={load} />
          <SettingsCard course={course} onSaved={setCourse} />
        </div>
      </div>
    </>
  );
}

// ---- Lesson row with processing pipeline ---------------------------------------------------

const STEPS = ["Uploaded", "Compressing", "Ready"];

function stepState(status: LessonStatus, step: number): "done" | "active" | "failed" | "todo" {
  const reached = { PENDING_UPLOAD: 0, UPLOADED: 1, PROCESSING: 1, READY: 3, FAILED: 1 }[status];
  if (status === "FAILED" && step === 1) return "failed";
  if (step < reached) return "done";
  if (step === reached) return status === "PENDING_UPLOAD" ? "todo" : "active";
  return "todo";
}

function Pipeline({ status }: { status: LessonStatus }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5" aria-label="Processing steps">
      {STEPS.map((label, step) => {
        const state = stepState(status, step);
        return (
          <li key={label} className="flex items-center gap-2">
            {step > 0 && <span aria-hidden className={`h-px w-3 sm:w-8 ${state === "todo" ? "bg-slate-200" : "bg-brand-300"}`} />}
            <span
              className={`flex items-center gap-1.5 text-xs font-medium ${
                state === "done" ? "text-brand-800" : state === "active" ? "text-amber-800" : state === "failed" ? "text-red-700" : "text-slate-400"
              }`}
            >
              <span
                aria-hidden
                className={`grid size-4 place-items-center rounded-full ${
                  state === "done"
                    ? "bg-brand-600 text-white"
                    : state === "active"
                      ? "border-2 border-amber-500 border-r-transparent animate-spin"
                      : state === "failed"
                        ? "bg-red-600 text-white"
                        : "border-2 border-slate-200"
                }`}
              >
                {state === "done" && <CheckIcon className="size-2.5" strokeWidth={3} />}
                {state === "failed" && <CloseIcon className="size-2.5" strokeWidth={3} />}
              </span>
              {label}
              <span className="sr-only">: {state}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function LessonRow({ lesson, courseId }: { lesson: Lesson; courseId: string }) {
  const Icon = lesson.kind === "DOCUMENT" ? DocIcon : VideoIcon;
  const ready = lesson.status === "READY";
  const saved = savedFraction(lesson.sourceBytes, lesson.video360Bytes);
  return (
    <li className="rounded-3xl bg-white p-4 ring-1 ring-black/[0.07] sm:p-5">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <p className="min-w-0 font-semibold text-ink">
              <span className="mr-2 tabular-nums text-slate-400">{String(lesson.position).padStart(2, "0")}</span>
              {lesson.title}
            </p>
            <StatusBadge status={lesson.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {lesson.kind === "DOCUMENT"
              ? `PDF handout${lesson.documentBytes ? ` · ${formatBytes(lesson.documentBytes)}` : ""}`
              : [lesson.durationSeconds ? formatDuration(lesson.durationSeconds) : null, lesson.sourceBytes ? `original ${formatBytes(lesson.sourceBytes)}` : null]
                  .filter(Boolean)
                  .join(" · ") || "Lecture video"}
          </p>

          {lesson.kind === "VIDEO" && !ready && (
            <div className="mt-4">
              <Pipeline status={lesson.status} />
            </div>
          )}

          {lesson.status === "PENDING_UPLOAD" && (
            <p className="mt-3 text-xs text-slate-500">The upload did not finish. Upload the file again as a new lesson.</p>
          )}
          {lesson.status === "FAILED" && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">
              <AlertIcon className="mt-px size-3.5 shrink-0" />
              {lesson.errorMessage ?? "Processing failed."} Try re-exporting the video and uploading it again.
            </p>
          )}

          {ready && lesson.kind === "VIDEO" && lesson.sourceBytes ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <BarList
                compact
                items={[
                  { label: "Original", value: lesson.sourceBytes, display: formatBytes(lesson.sourceBytes) },
                  { label: "360p video", value: lesson.video360Bytes ?? 0, display: formatBytes(lesson.video360Bytes) },
                  { label: "Audio", value: lesson.audioBytes ?? 0, display: formatBytes(lesson.audioBytes) },
                ]}
              />
              {saved !== null && (
                <p className="w-fit rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">{Math.round(saved * 100)}% smaller</p>
              )}
            </div>
          ) : null}

          {ready && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-black/5 pt-3 text-xs">
              <Link href={`/learn/?course=${courseId}&lesson=${lesson.lessonId}`} className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">
                <ExternalIcon className="size-3.5" /> Preview as student
              </Link>
              {lesson.processingMs ? <span className="text-slate-500">Processed in {(lesson.processingMs / 1000).toFixed(1)} s</span> : null}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

// ---- Upload ------------------------------------------------------------------------------------

function UploadCard({ courseId, onUploaded }: { courseId: string; onUploaded: () => Promise<void> }) {
  const { token } = useAuth();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ fraction: number; bytesPerSecond: number } | null>(null);
  const started = useRef(0);

  function choose(file: File | undefined) {
    if (!file) return;
    const result = inspect(file);
    if (typeof result === "string") {
      setError(result);
      return;
    }
    setError(null);
    setPicked(result);
    if (!titleTouched || !title) {
      setTitle(titleFromFilename(file.name).slice(0, 160));
      setTitleTouched(false);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  function clear() {
    setPicked(null);
    setTitle("");
    setTitleTouched(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!picked) return setError("Choose a file first.");
    if (title.trim().length < 2) return setError("Give the lesson a title of at least 2 characters.");
    setError(null);
    try {
      setProgress({ fraction: 0, bytesPerSecond: 0 });
      started.current = performance.now();
      const { lesson, upload: grant } = await api<{ lesson: Lesson; upload: UploadGrant }>(`/courses/${courseId}/lessons`, {
        method: "POST",
        token,
        body: { title: title.trim(), kind: picked.kind, filename: picked.file.name, contentType: picked.contentType, sizeBytes: picked.file.size },
      });
      await uploadToStorage(grant, picked.file, (fraction) => {
        const seconds = (performance.now() - started.current) / 1000;
        setProgress({ fraction, bytesPerSecond: seconds > 0.5 ? (fraction * picked.file.size) / seconds : 0 });
      });
      await api(`/courses/${courseId}/lessons/${lesson.lessonId}/complete`, { method: "POST", token });
      toast(picked.kind === "VIDEO" ? "Uploaded — creating the 360p and audio versions now" : "Handout published");
      clear();
      await onUploaded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
    } finally {
      setProgress(null);
    }
  }

  const uploading = progress !== null;
  const remaining = progress && picked && progress.bytesPerSecond > 0 ? ((1 - progress.fraction) * picked.file.size) / progress.bytesPerSecond : null;

  return (
    <Card>
      <h2 id="add-lesson" className="scroll-mt-24 text-lg font-bold tracking-tight">
        Add a <span className="text-brand-500">lesson</span>
      </h2>
      <p className="mt-1 text-sm text-slate-500">Lecture video or PDF handout. Files go straight to private storage.</p>
      <form onSubmit={upload} className="mt-5 space-y-4" noValidate>
        {!picked ? (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`dropzone relative rounded-2xl px-5 py-8 text-center transition-colors ${dragging ? "bg-brand-50" : "bg-surface/60 hover:bg-brand-50/60"}`}
          >
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm ring-1 ring-black/5">
              <UploadIcon />
            </span>
            <p className="mt-3 text-sm font-semibold text-ink">
              {dragging ? "Drop to add it" : "Drag a file here, or "}
              {!dragging && (
                <button type="button" onClick={() => inputRef.current?.click()} className="text-brand-700 underline underline-offset-2 hover:text-brand-800">
                  browse
                </button>
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">MP4, MOV, MKV, WebM up to 2 GB · PDF up to 50 MB</p>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose a lecture video or PDF"
              onChange={(event) => choose(event.target.files?.[0])}
            />
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl bg-surface p-3">
            <GlossyTile tone={picked.kind === "VIDEO" ? "violet" : "indigo"} shape={picked.kind === "VIDEO" ? "play" : "stack"} className="size-12 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{picked.file.name}</p>
              <p className="text-xs text-slate-500">
                {picked.kind === "VIDEO" ? "Lecture video" : "PDF handout"} · {formatBytes(picked.file.size)}
              </p>
            </div>
            {!uploading && (
              <button type="button" onClick={clear} aria-label="Remove file" className="grid size-9 place-items-center rounded-full text-slate-400 hover:bg-white hover:text-ink">
                <CloseIcon className="size-4" />
              </button>
            )}
          </div>
        )}

        <Field label="Lesson title" hint={picked && !titleTouched ? "Suggested from the file name — edit freely" : undefined}>
          <Input
            name="title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setTitleTouched(true);
            }}
            maxLength={160}
            placeholder="e.g. Week 1 — What is the cloud?"
            disabled={uploading}
          />
        </Field>

        {error && <Alert>{error}</Alert>}

        {progress && (
          <div aria-live="polite" className="space-y-2">
            <ProgressBar value={progress.fraction} label="Upload progress" />
            <p className="flex justify-between text-xs text-slate-600">
              <span>
                {Math.round(progress.fraction * 100)}% · {formatBytes(progress.bytesPerSecond)}/s
              </span>
              <span>{remaining !== null && remaining > 1 ? `about ${formatLength(Math.max(60, remaining))} left` : "Finishing…"}</span>
            </p>
          </div>
        )}

        <Button type="submit" variant="accent" className="w-full" loading={uploading} disabled={!picked}>
          {uploading ? "Uploading…" : "Upload lesson"}
        </Button>
        {picked?.kind === "VIDEO" && !uploading && (
          <p className="text-center text-xs text-slate-500">Compression starts automatically and usually takes a few minutes.</p>
        )}
      </form>
    </Card>
  );
}

// ---- Course settings ----------------------------------------------------------------------------

function SettingsCard({ course, onSaved }: { course: Course; onSaved: (course: Course) => void }) {
  const { token } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description);
  const [price, setPrice] = useState(String(course.priceETB));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changes: Partial<Pick<Course, "title" | "description" | "priceETB">> = {};
  if (title.trim() !== course.title) changes.title = title.trim();
  if (description.trim() !== course.description) changes.description = description.trim();
  if (Number(price || 0) !== course.priceETB) changes.priceETB = Number(price || 0);
  const dirty = Object.keys(changes).length > 0;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (title.trim().length < 3) return setError("The title needs at least 3 characters.");
    const priceValue = Number(price || 0);
    if (!Number.isInteger(priceValue) || priceValue < 0 || priceValue > 100000) return setError("Price must be a whole number between 0 and 100,000 ETB.");
    setBusy(true);
    setError(null);
    try {
      const updated = await api<Course>(`/courses/${course.courseId}`, { method: "PATCH", token, body: changes });
      onSaved(updated);
      toast("Course details saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save changes");
    }
    setBusy(false);
  }

  function reset() {
    setTitle(course.title);
    setDescription(course.description);
    setPrice(String(course.priceETB));
    setError(null);
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
        <PencilIcon className="size-4 text-slate-400" /> Course details
      </h2>
      <form onSubmit={save} className="mt-5 space-y-4" noValidate>
        <Field label="Title">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} />
        </Field>
        <Field label="Description" aside={`${description.length}/2000`}>
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={4} />
        </Field>
        <Field label="Price" hint={course.status === "PUBLISHED" ? "Changes apply to new enrollments only" : "Set 0 to make the course free"}>
          <span className="relative block">
            <Input type="number" min={0} max={100000} step={1} inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} className="pr-14" />
            <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-semibold text-slate-400">ETB</span>
          </span>
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={!dirty} loading={busy}>
            Save changes
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" onClick={reset} disabled={busy}>
              Reset
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function ManageSkeleton() {
  return (
    <div role="status" aria-label="Loading course">
      <PageBand>
        <Skeleton dark className="h-3 w-40" />
        <Skeleton dark className="mt-6 h-7 w-36 rounded-full" />
        <Skeleton dark className="mt-4 h-10 w-2/3" />
      </PageBand>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-3xl" />
        ))}
      </div>
      <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 rounded-3xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    </div>
  );
}

export default function ManageCoursePage() {
  return (
    <RequireRole role="INSTRUCTOR">
      <Suspense fallback={<ManageSkeleton />}>
        <ManageCourse />
      </Suspense>
    </RequireRole>
  );
}
