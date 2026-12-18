"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BarList } from "@/components/BarList";
import { shapeFor } from "@/components/CourseCard";
import { GlossyTile, toneFor } from "@/components/GlossyTile";
import { AudioIcon, CheckIcon, ClockIcon, DocIcon, LockIcon, PencilIcon, PlayIcon, ShieldIcon, VideoIcon } from "@/components/icons";
import { Photo } from "@/components/Photo";
import { Alert, Breadcrumbs, Button, ButtonLink, Card, EmptyState, Eyebrow, PageBand, ProgressBar, Skeleton, StatusBadge } from "@/components/ui";
import { api, ApiError, type Course, type Lesson, type Payment } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDuration, formatLength, formatPrice, initials, plural } from "@/lib/format";
import { getCourseProgress, type CourseProgress } from "@/lib/progress";
import { useToast } from "@/lib/toast";

function CourseDetail() {
  const courseId = useSearchParams().get("id") ?? "";
  const { token, user, ready } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CourseProgress | null>(null);

  const load = useCallback(async () => {
    try {
      const [detail, list] = await Promise.all([
        api<Course>(`/courses/${courseId}`, { token }),
        api<{ items: Lesson[] }>(`/courses/${courseId}/lessons`, { token }),
      ]);
      setCourse(detail);
      setLessons(list.items);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err : new ApiError(0, "error", "Could not load course"));
    }
  }, [courseId, token]);

  useEffect(() => {
    if (ready && courseId) load();
  }, [ready, courseId, load]);

  useEffect(() => {
    if (courseId) setProgress(getCourseProgress(courseId));
  }, [courseId]);

  const stats = useMemo(() => {
    const videos = lessons.filter((l) => l.kind === "VIDEO");
    return {
      videos: videos.length,
      documents: lessons.length - videos.length,
      seconds: lessons.reduce((sum, l) => sum + (l.durationSeconds ?? 0), 0),
      video: lessons.reduce((sum, l) => sum + (l.video360Bytes ?? 0), 0),
      audio: lessons.reduce((sum, l) => sum + (l.audioBytes ?? 0), 0),
      documentBytes: lessons.reduce((sum, l) => sum + (l.documentBytes ?? 0), 0),
    };
  }, [lessons]);

  async function enroll() {
    if (!course) return;
    if (!user) {
      router.push(`/login/?next=${encodeURIComponent(`/course/?id=${courseId}`)}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (course.priceETB === 0) {
        await api(`/courses/${courseId}/enroll`, { method: "POST", token });
        await load();
        toast("You're enrolled — enjoy the course!");
      } else {
        const checkout = await api<Payment>("/payments/checkout", { method: "POST", token, body: { courseId } });
        window.location.assign(checkout.checkoutUrl!); // hosted checkout (Chapa / mock gateway)
        return;
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Enrollment failed");
    }
    setBusy(false);
  }

  if (!courseId || loadError?.status === 404) {
    return (
      <EmptyState
        art={<Photo name="studentPhone" sizes="128px" className="size-32 rounded-3xl object-cover" />}
        title="Course not found"
        body="It may have been unpublished, or the link is incomplete."
        action={<ButtonLink href="/courses/">Browse courses</ButtonLink>}
      />
    );
  }
  if (loadError) return <Alert action={<button onClick={() => { setLoadError(null); load(); }} className="font-semibold underline">Retry</button>}>{loadError.message}</Alert>;
  if (!course) return <CourseSkeleton />;

  const owner = user?.userId === course.instructorId;
  const canLearn = owner || Boolean(course.enrolled);
  const readyLessons = lessons.filter((l) => l.status === "READY");
  const completed = new Set(progress?.completed ?? []);
  const doneCount = readyLessons.filter((l) => completed.has(l.lessonId)).length;
  const nextLesson = readyLessons.find((l) => !completed.has(l.lessonId)) ?? readyLessons[0];
  const started = doneCount > 0 || Object.keys(progress?.positions ?? {}).length > 0;
  const learnHref = (lesson: Lesson) => `/learn/?course=${courseId}&lesson=${lesson.lessonId}`;

  return (
    <>
      <PageBand>
        <div className="space-y-5">
          <Breadcrumbs dark items={[{ label: "Courses", href: "/courses/" }, { label: course.title }]} />
          <div className="flex flex-wrap items-center gap-2">
            <Eyebrow dark>Course</Eyebrow>
            {course.status === "DRAFT" && <StatusBadge status="DRAFT" />}
          </div>
          <h1 className="max-w-3xl text-3xl font-bold leading-tight tracking-tight sm:text-[2.6rem]">{course.title}</h1>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-white/70">
            <span className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-full bg-white/10 text-xs font-bold text-white ring-1 ring-white/15">
                {initials(course.instructorName)}
              </span>
              <span>
                by <span className="font-semibold text-white">{course.instructorName}</span>
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <VideoIcon className="size-4 text-white/40" /> {plural(lessons.length, "lesson")}
            </span>
            {stats.seconds > 0 && (
              <span className="flex items-center gap-1.5">
                <ClockIcon className="size-4 text-white/40" /> {formatLength(stats.seconds)}
              </span>
            )}
          </div>
        </div>
      </PageBand>

      <div className="grid gap-10 lg:grid-cols-[1fr_360px] lg:gap-12">
        <div className="min-w-0">
          {course.description && <p className="max-w-2xl whitespace-pre-line text-lg leading-relaxed text-slate-700">{course.description}</p>}

          <ul data-reveal className="mt-10 grid gap-3 sm:grid-cols-2">
            {[
              { icon: VideoIcon, title: `${plural(stats.videos, "video lecture")}`, body: stats.seconds ? `${formatLength(stats.seconds)} in data-saving 360p` : "Data-saving 360p" },
              { icon: AudioIcon, title: "Audio-only mode", body: "Every lecture as a 64 kbps MP3 — listen with the screen off" },
              { icon: DocIcon, title: stats.documents ? plural(stats.documents, "PDF handout") : "PDF handouts", body: stats.documents ? `${formatBytes(stats.documentBytes)} in total` : "When the instructor adds them" },
              { icon: ShieldIcon, title: "Private, secure links", body: "Personal streaming links that expire automatically" },
            ].map((item) => (
              <li key={item.title} className="flex gap-3.5 rounded-2xl bg-surface p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-700 ring-1 ring-black/5">
                  <item.icon />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink">{item.title}</span>
                  <span className="block text-xs leading-relaxed text-slate-600">{item.body}</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-12 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-xl font-bold tracking-tight">Lessons</h2>
            {canLearn && readyLessons.length > 0 && (
              <p className="text-sm text-slate-500">
                {doneCount} of {readyLessons.length} completed
              </p>
            )}
          </div>
          {lessons.length === 0 ? (
            <p className="mt-4 rounded-3xl bg-surface p-8 text-center text-sm text-slate-600">Lessons are on their way.</p>
          ) : (
            <ol data-reveal className="mt-4 divide-y divide-black/5 overflow-hidden rounded-3xl bg-white ring-1 ring-black/[0.07]">
              {lessons.map((lesson) => {
                const lessonReady = lesson.status === "READY";
                const done = completed.has(lesson.lessonId);
                const playable = canLearn && lessonReady;
                const Icon = lesson.kind === "DOCUMENT" ? DocIcon : VideoIcon;
                const meta =
                  lesson.kind === "DOCUMENT"
                    ? `PDF · ${formatBytes(lesson.documentBytes)}`
                    : `${formatDuration(lesson.durationSeconds)} · video ${formatBytes(lesson.video360Bytes)} · audio ${formatBytes(lesson.audioBytes)}`;
                const body = (
                  <>
                    <span
                      className={`grid size-11 shrink-0 place-items-center rounded-2xl ${
                        done ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700"
                      }`}
                    >
                      {done ? <CheckIcon className="size-5" /> : <Icon />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">
                        <span className="mr-2 tabular-nums text-slate-400">{String(lesson.position).padStart(2, "0")}</span>
                        {lesson.title}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{lessonReady ? meta : "Being prepared"}</span>
                    </span>
                    {playable ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-brand-600">
                        {lesson.kind === "DOCUMENT" ? "Open" : <><PlayIcon className="size-3" /> Play</>}
                      </span>
                    ) : !lessonReady ? (
                      <StatusBadge status={lesson.status} />
                    ) : (
                      <span className="shrink-0 text-slate-400">
                        <LockIcon className="size-4" />
                        <span className="sr-only">Locked — enroll to watch</span>
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={lesson.lessonId}>
                    {playable ? (
                      <Link href={learnHref(lesson)} className="group flex items-center gap-4 p-4 transition-colors hover:bg-brand-50/50 sm:p-5">
                        {body}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-4 p-4 sm:p-5">{body}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="relative">
            <GlossyTile tone={toneFor(course.courseId)} shape={shapeFor(course.courseId)} className="aspect-[1.6] w-full rounded-3xl" />
          </div>
          <Card className="space-y-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-4xl font-bold tracking-tight text-ink">{formatPrice(course.priceETB)}</p>
              {course.priceETB > 0 && <p className="text-xs text-slate-500">one-time · lifetime access</p>}
            </div>

            {error && <Alert>{error}</Alert>}

            {canLearn ? (
              <div className="space-y-4">
                {!owner && readyLessons.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-slate-600">
                      <span>Your progress</span>
                      <span className="tabular-nums">{Math.round((doneCount / readyLessons.length) * 100)}%</span>
                    </div>
                    <ProgressBar value={doneCount / readyLessons.length} label="Course progress" />
                  </div>
                )}
                {nextLesson ? (
                  <ButtonLink href={learnHref(nextLesson)} variant="accent" className="w-full">
                    <PlayIcon className="size-3.5" />
                    {owner ? "Preview lessons" : started ? "Continue learning" : "Start learning"}
                  </ButtonLink>
                ) : (
                  <Alert tone="info">Lessons are still being prepared.</Alert>
                )}
                {!owner && nextLesson && started && <p className="truncate text-center text-xs text-slate-500">Next: {nextLesson.title}</p>}
              </div>
            ) : user?.role === "INSTRUCTOR" ? (
              <Alert tone="info">Sign in with a student account to enroll.</Alert>
            ) : (
              <div className="space-y-3">
                <Button variant="accent" className="w-full" onClick={enroll} loading={busy}>
                  {course.priceETB === 0 ? "Enroll for free" : "Buy with Chapa · Telebirr"}
                </Button>
                <p className="text-center text-xs text-slate-500">
                  {!user
                    ? "You'll sign in first — it takes a minute."
                    : course.priceETB > 0
                      ? "Access unlocks once the gateway confirms your payment."
                      : "Instant access, no payment needed."}
                </p>
              </div>
            )}

            {owner && (
              <ButtonLink href={`/instructor/course/?id=${courseId}`} variant="secondary" className="w-full">
                <PencilIcon /> Manage course
              </ButtonLink>
            )}
          </Card>

          {(stats.video > 0 || stats.audio > 0) && (
            <Card>
              <BarList
                caption="Data for the whole course"
                items={[
                  { label: "360p video", value: stats.video, display: formatBytes(stats.video) },
                  { label: "Audio only", value: stats.audio, display: formatBytes(stats.audio) },
                ]}
              />
              <p className="mt-5 text-xs leading-relaxed text-slate-500">
                Switch between video and audio on any lesson. Each lesson&apos;s size is shown before it plays.
              </p>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}

function CourseSkeleton() {
  return (
    <div role="status" aria-label="Loading course">
      <PageBand>
        <Skeleton dark className="h-3 w-40" />
        <Skeleton dark className="mt-6 h-7 w-24 rounded-full" />
        <Skeleton dark className="mt-5 h-10 w-3/5" />
        <Skeleton dark className="mt-5 h-4 w-1/3" />
      </PageBand>
      <div className="grid gap-10 lg:grid-cols-[1fr_360px] lg:gap-12">
        <div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-11/12" />
          <div className="mt-10 grid gap-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="mt-12 h-64 rounded-3xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="aspect-[1.6] w-full rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}

export default function CoursePage() {
  return (
    <Suspense fallback={<CourseSkeleton />}>
      <CourseDetail />
    </Suspense>
  );
}
