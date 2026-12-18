"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { shapeFor } from "@/components/CourseCard";
import { GlossyTile, toneFor } from "@/components/GlossyTile";
import { Photo } from "@/components/Photo";
import { RequireRole } from "@/components/RequireRole";
import { BookIcon, ChevronRight, EyeIcon, PencilIcon, PlusIcon, VideoIcon } from "@/components/icons";
import { Alert, Button, Card, EmptyState, Field, Input, PageHeader, Segmented, Skeleton, StatCard, StatusBadge, Textarea } from "@/components/ui";
import { api, ApiError, type Course } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatPrice, plural } from "@/lib/format";
import { useToast } from "@/lib/toast";

type Filter = "all" | "PUBLISHED" | "DRAFT";

function InstructorHome() {
  const { token, user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [description, setDescription] = useState("");

  useEffect(() => {
    api<{ items: Course[] }>("/instructor/courses", { token })
      .then((page) => setCourses(page.items))
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Could not load courses"));
  }, [token]);

  const stats = useMemo(() => {
    const list = courses ?? [];
    return {
      total: list.length,
      published: list.filter((c) => c.status === "PUBLISHED").length,
      drafts: list.filter((c) => c.status === "DRAFT").length,
      lessons: list.reduce((sum, c) => sum + c.lessonCount, 0),
    };
  }, [courses]);

  const visible = (courses ?? []).filter((c) => filter === "all" || c.status === filter);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title")).trim();
    if (title.length < 3) return setFormError("Give the course a title of at least 3 characters.");
    setBusy(true);
    setFormError(null);
    try {
      const course = await api<Course>("/courses", {
        method: "POST",
        token,
        body: { title, description: description.trim(), priceETB: Number(form.get("price") || 0) },
      });
      toast("Course created — now add your first lesson");
      router.push(`/instructor/course/?id=${course.courseId}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create the course");
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Instructor"
        title="Your"
        highlight="Courses"
        subtitle={`Welcome back, ${user?.fullName.split(" ")[0] ?? ""}. Upload a lecture once — students get 360p video and audio-only versions automatically.`}
        aside={<Photo name="teacher" sizes="288px" position="60% 25%" className="h-52 w-44 rounded-[1.75rem] object-cover shadow-[0_0_60px_-12px_rgba(139,92,246,0.55)] ring-1 ring-white/15" />}
        action={
          <a href="#new-course" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-600 px-5 text-sm font-semibold text-white shadow-sm shadow-brand-600/30 hover:bg-brand-700 lg:hidden">
            <PlusIcon /> New course
          </a>
        }
      />

      {loadError && (
        <div className="mb-8">
          <Alert>{loadError}</Alert>
        </div>
      )}

      <div data-reveal className="mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {courses === null && !loadError ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-3xl" />)
        ) : (
          <>
            <StatCard label="Courses" value={stats.total} icon={<BookIcon className="size-4" />} />
            <StatCard label="Published" value={stats.published} icon={<EyeIcon className="size-4" />} hint={stats.total ? "Visible in the catalog" : undefined} />
            <StatCard label="Lessons" value={stats.lessons} icon={<VideoIcon className="size-4" />} />
            <StatCard label="Drafts" value={stats.drafts} icon={<PencilIcon />} hint={stats.drafts ? "Publish when a lesson is ready" : undefined} />
          </>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <section aria-labelledby="course-list" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="course-list" className="text-lg font-bold tracking-tight">
              All courses
            </h2>
            {courses && courses.length > 0 && (
              <Segmented
                label="Filter by status"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: "All", count: stats.total },
                  { value: "PUBLISHED", label: "Published", count: stats.published },
                  { value: "DRAFT", label: "Drafts", count: stats.drafts },
                ]}
              />
            )}
          </div>

          {courses === null && !loadError && (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-[5.5rem] rounded-3xl" />
              ))}
            </div>
          )}
          {courses?.length === 0 && (
            <EmptyState
              art={<Photo name="teacher" sizes="128px" position="60% 25%" className="h-36 w-28 rounded-3xl object-cover" />}
              title="Create your first course"
              body="Start with a title and a price. You can add lectures and PDF handouts right after."
            />
          )}
          {courses && courses.length > 0 && visible.length === 0 && (
            <p className="rounded-3xl bg-surface p-8 text-center text-sm text-slate-600">No {filter === "DRAFT" ? "drafts" : "published courses"} right now.</p>
          )}
          <ul className="space-y-3">
            {visible.map((course, index) => (
              <li key={course.courseId} data-reveal style={{ "--reveal-delay": `${Math.min(index, 6) * 70}ms` } as CSSProperties}>
                <Link
                  href={`/instructor/course/?id=${course.courseId}`}
                  className="group flex items-center gap-4 rounded-3xl bg-white p-4 ring-1 ring-black/[0.07] transition hover:shadow-lg hover:shadow-brand-900/5 hover:ring-brand-300"
                >
                  <GlossyTile tone={toneFor(course.courseId)} shape={shapeFor(course.courseId)} className="size-14 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-ink group-hover:text-brand-700">{course.title}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {plural(course.lessonCount, "lesson")} · {formatPrice(course.priceETB)} · created {formatDate(course.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={course.status} />
                  <ChevronRight className="hidden size-5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600 sm:block" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <Card className="h-fit lg:sticky lg:top-24">
          <div id="new-course" className="scroll-mt-24" />
          <h2 className="text-lg font-bold tracking-tight">
            New <span className="text-brand-500">course</span>
          </h2>
          <p className="mt-1 text-sm text-slate-500">Courses start as drafts — only you can see them.</p>
          <form onSubmit={create} className="mt-5 space-y-4" noValidate>
            {formError && <Alert>{formError}</Alert>}
            <Field label="Title">
              <Input name="title" required minLength={3} maxLength={120} placeholder="Introduction to Cloud Computing" />
            </Field>
            <Field label="Description" aside={`${description.length}/2000`}>
              <Textarea
                name="description"
                maxLength={2000}
                rows={4}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What will students be able to do after this course?"
              />
            </Field>
            <Field label="Price" hint="Set 0 to make the course free">
              <span className="relative block">
                <Input name="price" type="number" min={0} max={100000} step={1} defaultValue={0} inputMode="numeric" className="pr-14" />
                <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-semibold text-slate-400">ETB</span>
              </span>
            </Field>
            <Button type="submit" variant="accent" className="w-full" loading={busy}>
              {busy ? "Creating…" : "Create course"}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}

export default function InstructorPage() {
  return (
    <RequireRole role="INSTRUCTOR">
      <InstructorHome />
    </RequireRole>
  );
}
