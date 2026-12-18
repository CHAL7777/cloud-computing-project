import Link from "next/link";
import type { Course } from "@/lib/api";
import { formatPrice, plural } from "@/lib/format";
import { GlossyTile, toneFor, type Shape } from "./GlossyTile";
import { ArrowRight } from "./icons";
import { Skeleton } from "./ui";

const shapes: Shape[] = ["play", "chart", "stack", "cloud"];

/** Stable illustration per course, so a course keeps its look across pages. */
export function shapeFor(id: string): Shape {
  let hash = 7;
  for (const char of id) hash = (hash * 17 + char.charCodeAt(0)) >>> 0;
  return shapes[hash % shapes.length];
}

export function CourseCard({ course }: { course: Course }) {
  return (
    <Link href={`/course/?id=${course.courseId}`} className="group flex flex-col rounded-[1.75rem] focus-visible:outline-offset-4">
      <div className="relative rounded-3xl transition-transform duration-300 group-hover:-translate-y-1">
        <GlossyTile tone={toneFor(course.courseId)} shape={shapeFor(course.courseId)} className="aspect-[1.45] w-full rounded-3xl" />
        <span aria-hidden className="sweep" />
        <span
          className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-bold shadow-sm ${
            course.priceETB === 0 ? "bg-white text-emerald-800" : "bg-ink text-white"
          }`}
        >
          {formatPrice(course.priceETB)}
        </span>
      </div>
      <div className="mt-4 flex-1">
        <h3 className="font-bold leading-snug tracking-tight text-ink transition-colors group-hover:text-brand-700">{course.title}</h3>
        <p className="mt-1 text-sm text-slate-500">by {course.instructorName}</p>
        {course.description && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">{course.description}</p>}
      </div>
      <p className="mt-4 flex items-center gap-3 text-xs font-semibold text-slate-600">
        <span className="tabular-nums">{String(course.lessonCount).padStart(2, "0")}</span>
        <span aria-hidden className="h-px w-8 bg-slate-300" />
        <span className="flex-1">{plural(course.lessonCount, "lesson")} · video, audio & PDF</span>
        <ArrowRight className="size-4 -translate-x-1 text-brand-600 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
      </p>
    </Link>
  );
}

export function CourseCardSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="aspect-[1.45] w-full rounded-3xl" />
      <Skeleton className="mt-4 h-4 w-3/4" />
      <Skeleton className="mt-2 h-3 w-1/3" />
      <Skeleton className="mt-4 h-3 w-full" />
      <Skeleton className="mt-2 h-3 w-5/6" />
    </div>
  );
}
