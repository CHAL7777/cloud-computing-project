"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { shapeFor } from "@/components/CourseCard";
import { GlossyTile, toneFor } from "@/components/GlossyTile";
import { Photo } from "@/components/Photo";
import { RequireRole } from "@/components/RequireRole";
import { ArrowRight, BookIcon, CheckIcon, FlagIcon, PlayIcon } from "@/components/icons";
import { Alert, ButtonLink, EmptyState, PageHeader, ProgressBar, Skeleton, StatCard } from "@/components/ui";
import { api, ApiError, type Course, type Enrollment } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, plural } from "@/lib/format";
import { getCourseProgress, getLastVisit, type LastVisit } from "@/lib/progress";

interface Row extends Enrollment {
  lessonCount?: number;
  instructorName?: string;
  completed: number;
}

const gatewayLabel: Record<string, string> = { FREE: "Free", CHAPA: "Paid via Chapa", MOCK: "Paid (sandbox)" };

function MyLearning() {
  const { token, user } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<LastVisit | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await api<{ items: Enrollment[] }>("/me/enrollments", { token });
        const base = page.items.map((item) => ({ ...item, completed: getCourseProgress(item.courseId).completed.length }));
        if (cancelled) return;
        setRows(base);
        // Lesson totals for the progress bars: small JSON requests, fetched in parallel.
        const details = await Promise.all(base.map((item) => api<Course>(`/courses/${item.courseId}`, { token }).catch(() => null)));
        if (cancelled) return;
        setRows(base.map((item, i) => ({ ...item, lessonCount: details[i]?.lessonCount, instructorName: details[i]?.instructorName })));
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load your courses");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => setLast(getLastVisit()), []);

  const firstName = user?.fullName.split(" ")[0] ?? "";
  const resume = last && rows?.some((row) => row.courseId === last.courseId) ? last : null;
  const lessonsDone = rows?.reduce((sum, row) => sum + row.completed, 0) ?? 0;
  const finished = rows?.filter((row) => row.lessonCount && row.completed >= row.lessonCount).length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="My learning"
        title="Selam,"
        highlight={`${firstName}.`}
        subtitle="Pick up where you left off. Progress is saved on this device."
        aside={<Photo name="studentEarphones" sizes="288px" position="55% 30%" className="h-44 w-72 rounded-[1.75rem] object-cover shadow-[0_0_60px_-12px_rgba(139,92,246,0.55)] ring-1 ring-white/15" />}
        action={
          <ButtonLink href="/courses/" variant="light">
            <BookIcon className="size-4" /> Browse courses
          </ButtonLink>
        }
      />

      {error && <Alert>{error}</Alert>}

      {rows === null && !error && (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-28 rounded-3xl" />
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-36 rounded-3xl" />
            ))}
          </div>
        </div>
      )}

      {rows?.length === 0 && (
        <EmptyState
          art={<Photo name="studentEarphones" sizes="176px" position="55% 30%" className="h-32 w-44 rounded-3xl object-cover" />}
          title="You haven't enrolled in a course yet"
          body="Free courses unlock instantly. Paid courses unlock as soon as Chapa or Telebirr confirms your payment."
          action={<ButtonLink href="/courses/">Find your first course</ButtonLink>}
        />
      )}

      {rows && rows.length > 0 && (
        <div className="space-y-10">
          <div data-reveal className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Enrolled courses" value={rows.length} icon={<BookIcon className="size-4" />} />
            <StatCard label="Lessons completed" value={lessonsDone} icon={<CheckIcon />} hint="On this device" />
            <StatCard label="Courses finished" value={finished} icon={<FlagIcon className="size-4" />} />
          </div>

          {resume && (
            <Link
              href={`/learn/?course=${resume.courseId}&lesson=${resume.lessonId}`}
              data-reveal="scale"
              className="panel-glow group flex flex-col gap-5 overflow-hidden rounded-[2rem] p-6 text-white sm:flex-row sm:items-center sm:p-8"
            >
              <GlossyTile tone={toneFor(resume.courseId)} shape="play" className="size-16 shrink-0 sm:size-20" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/60">Continue where you left off</p>
                <p className="mt-1 truncate text-xl font-bold tracking-tight sm:text-2xl">{resume.lessonTitle}</p>
                {resume.courseTitle && <p className="mt-1 truncate text-sm text-white/70">{resume.courseTitle}</p>}
              </div>
              <span className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-ink transition group-hover:bg-brand-50">
                <PlayIcon className="size-3.5" /> Resume
              </span>
            </Link>
          )}

          <section aria-labelledby="my-courses">
            <h2 id="my-courses" className="mb-4 text-lg font-bold tracking-tight">
              Your courses
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {rows.map((row, index) => {
                const total = row.lessonCount ?? 0;
                const fraction = total ? Math.min(1, row.completed / total) : 0;
                return (
                  <li key={row.courseId} data-reveal style={{ "--reveal-delay": `${(index % 2) * 120}ms` } as CSSProperties}>
                    <Link
                      href={`/course/?id=${row.courseId}`}
                      className="group flex h-full flex-col gap-5 rounded-3xl bg-white p-5 ring-1 ring-black/[0.07] transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand-900/5 hover:ring-brand-300"
                    >
                      <div className="flex items-start gap-4">
                        <GlossyTile tone={toneFor(row.courseId)} shape={shapeFor(row.courseId)} className="size-16 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold leading-snug text-ink group-hover:text-brand-700">{row.courseTitle}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {row.instructorName ? `${row.instructorName} · ` : ""}
                            {gatewayLabel[row.paymentGateway] ?? row.paymentGateway.toLowerCase()} · {formatDate(row.enrolledAt)}
                          </p>
                        </div>
                        <ArrowRight className="size-5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                      </div>
                      <div className="mt-auto space-y-2">
                        <div className="flex justify-between text-xs font-semibold text-slate-600">
                          <span>
                            {total ? `${row.completed} of ${plural(total, "lesson")}` : row.completed ? `${plural(row.completed, "lesson")} completed` : "Not started"}
                          </span>
                          {total > 0 && <span className="tabular-nums">{Math.round(fraction * 100)}%</span>}
                        </div>
                        <ProgressBar value={fraction} label={`${row.courseTitle} progress`} size="sm" />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}

export default function DashboardPage() {
  return (
    <RequireRole role="STUDENT">
      <MyLearning />
    </RequireRole>
  );
}
