"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { CourseCard, CourseCardSkeleton } from "@/components/CourseCard";
import { Photo } from "@/components/Photo";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { Alert, Button, EmptyState, PageHeader, Segmented, Select } from "@/components/ui";
import { api, ApiError, type Course } from "@/lib/api";
import { plural } from "@/lib/format";

interface Page {
  items: Course[];
  nextCursor: string | null;
}

type PriceFilter = "all" | "free" | "paid";
type Sort = "newest" | "price-asc" | "price-desc" | "lessons";

// The API's maximum page size: one request covers the whole catalog for a long time,
// so search and filters work instantly, without another round trip on a slow network.
const PAGE_SIZE = 50;

export default function CatalogPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [price, setPrice] = useState<PriceFilter>("all");
  const [sort, setSort] = useState<Sort>("newest");

  async function load(after: string | null) {
    setLoading(true);
    setError(null);
    try {
      const page = await api<Page>(`/courses?limit=${PAGE_SIZE}${after ? `&cursor=${encodeURIComponent(after)}` : ""}`);
      setCourses((previous) => (after ? [...previous, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load courses");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(null);
  }, []);

  const counts = useMemo(
    () => ({ all: courses.length, free: courses.filter((c) => c.priceETB === 0).length, paid: courses.filter((c) => c.priceETB > 0).length }),
    [courses],
  );

  const visible = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = courses.filter((course) => {
      if (price === "free" && course.priceETB > 0) return false;
      if (price === "paid" && course.priceETB === 0) return false;
      const haystack = `${course.title} ${course.instructorName} ${course.description}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
    const sorted = [...filtered];
    if (sort === "price-asc") sorted.sort((a, b) => a.priceETB - b.priceETB);
    if (sort === "price-desc") sorted.sort((a, b) => b.priceETB - a.priceETB);
    if (sort === "lessons") sorted.sort((a, b) => b.lessonCount - a.lessonCount);
    return sorted;
  }, [courses, query, price, sort]);

  const filtering = query.trim() !== "" || price !== "all";
  const firstLoad = loading && courses.length === 0;

  return (
    <>
      <PageHeader
        eyebrow="Catalog"
        title="Explore"
        highlight="Courses"
        subtitle="Every lesson comes as data-saving 360p video and as audio only — pick what your bundle allows."
      />

      <div className="-mx-4 mb-8 bg-white/90 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:sticky lg:top-20 lg:z-20">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search courses</span>
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by course, topic or instructor"
              className="block w-full rounded-full border-0 bg-surface py-3 pl-11 pr-11 text-base text-ink ring-1 ring-black/[0.04] placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-black/5 hover:text-ink"
              >
                <CloseIcon className="size-4" />
              </button>
            )}
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              label="Price"
              value={price}
              onChange={setPrice}
              options={[
                { value: "all", label: "All", count: counts.all },
                { value: "free", label: "Free", count: counts.free },
                { value: "paid", label: "Paid", count: counts.paid },
              ]}
            />
            <label className="flex items-center gap-2">
              <span className="sr-only">Sort courses</span>
              <Select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className="!w-auto !rounded-full !py-2.5 pr-9 text-[13px] font-semibold">
                <option value="newest">Newest first</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
                <option value="lessons">Most lessons</option>
              </Select>
            </label>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-8">
          <Alert
            action={
              <button onClick={() => load(null)} className="font-semibold underline underline-offset-2">
                Retry
              </button>
            }
          >
            {error}
          </Alert>
        </div>
      )}

      {!firstLoad && !error && (
        <p className="mb-6 text-sm text-slate-500" aria-live="polite">
          {filtering ? `${plural(visible.length, "course")} match` : `${plural(courses.length, "course")} available`}
        </p>
      )}

      {firstLoad ? (
        <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <CourseCardSkeleton key={i} />
          ))}
        </div>
      ) : visible.length === 0 && !error ? (
        <EmptyState
          art={<Photo name="studentPhone" sizes="128px" className="size-32 rounded-3xl object-cover" />}
          title={filtering ? "No courses match" : "No published courses yet"}
          body={filtering ? "Try a different word, or clear the filters." : "Check back soon — instructors are uploading lectures."}
          action={
            filtering && (
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setPrice("all");
                }}
              >
                Clear filters
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((course, index) => (
            <div key={course.courseId} data-reveal style={{ "--reveal-delay": `${(index % 3) * 110}ms` } as CSSProperties}>
              <CourseCard course={course} />
            </div>
          ))}
        </div>
      )}

      {cursor && !firstLoad && (
        <div className="mt-12 text-center">
          <Button variant="secondary" loading={loading} onClick={() => load(cursor)}>
            Load more courses
          </Button>
        </div>
      )}
    </>
  );
}
