"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { BarList } from "@/components/BarList";
import { CourseCard, CourseCardSkeleton } from "@/components/CourseCard";
import { ArrowRight, PlayCircle } from "@/components/icons";
import { BentoGrid } from "@/components/landing/BentoGrid";
import { HeroPreview } from "@/components/landing/HeroPreview";
import { Marquee } from "@/components/landing/Marquee";
import { Photo } from "@/components/Photo";
import { Ribbon } from "@/components/Ribbon";
import { ButtonLink, Container, EmptyState, Eyebrow, Heading } from "@/components/ui";
import { api, type Course } from "@/lib/api";
import type { PhotoName } from "@/lib/photos";

const features: { photo: PhotoName; position: string; name: string; caption: string; body: string }[] = [
  {
    photo: "studentPhone",
    position: "50% 35%",
    name: "DataSaver 360p",
    caption: "Data-saver video",
    body: "Every upload is re-encoded to 360p H.264 with a capped bitrate, and starts playing before the download finishes.",
  },
  {
    photo: "studentEarphones",
    position: "55% 30%",
    name: "AudioMode",
    caption: "Audio-only lessons",
    body: "A 64 kbps mono MP3 of every lecture — under half a megabyte per minute, ideal for weak signals and small bundles.",
  },
  {
    photo: "studentLaptop",
    position: "45% 50%",
    name: "SecureStream",
    caption: "Secure paid access",
    body: "Media stays in private storage. Enrolled students get personal links that expire after 15 minutes.",
  },
];

export default function HomePage() {
  const [courses, setCourses] = useState<Course[] | null>(null);

  useEffect(() => {
    api<{ items: Course[] }>("/courses?limit=6")
      .then((page) => setCourses(page.items))
      .catch(() => setCourses([]));
  }, []);

  return (
    <>
      {/* ---- Dark canvas: hero, marquee, bento ------------------------------------------ */}
      <div className="obsidian relative isolate overflow-hidden rounded-b-[2.5rem] text-white sm:rounded-b-[3rem]">
        {/* depth: violet glow rising from the bottom-centre, dot grid, film grain */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-[34rem] h-[38rem] w-[70rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(109,40,217,0.55),rgba(109,40,217,0.18)_55%,transparent)] lg:top-[30rem]" />
          <div className="absolute bottom-[-18rem] left-1/2 h-[30rem] w-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(109,40,217,0.35),transparent)]" />
          {/* Desktop only; phones and tablets get the ribbon behind the marquee instead. */}
          <Ribbon variant="hero" className="inset-x-0 top-[14rem] hidden h-[40rem] lg:block" />
          {/* Desktop readability: dims the ribbon behind the headline and copy only. */}
          <div className="absolute inset-x-0 top-0 hidden h-[54rem] bg-[radial-gradient(ellipse_42%_31%_at_26%_50%,rgba(5,5,8,0.9),rgba(5,5,8,0.45)_65%,transparent)] lg:block" />
          <div className="dot-grid-dark absolute inset-0 opacity-20" />
          <div className="noise absolute inset-0" />
        </div>

        <Container className="pb-20 pt-32 sm:pb-24 sm:pt-40">
          {/* ---- Hero ------------------------------------------------------------------- */}
          <section className="grid items-center gap-14 lg:grid-cols-[55fr_45fr] lg:gap-10">
            <div>
              <span className="enter inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-amber-300/90">
                <span aria-hidden>⚡</span> Courseware built for Ethiopian classrooms
              </span>
              {/* Sized so each phrase keeps to one line: a 4-line stack from ~360px phones to desktops. */}
              <h1 className="mt-7 text-[clamp(2rem,9vw,3rem)] font-bold leading-[1.08] tracking-tight lg:text-[3.1rem] lg:[&>span]:whitespace-nowrap xl:text-[3.5rem]">
                <span className="enter block" style={{ "--enter-delay": "90ms" } as CSSProperties}>Upload.</span>
                <span className="enter block" style={{ "--enter-delay": "170ms" } as CSSProperties}>Optimize.</span>
                <span className="enter block" style={{ "--enter-delay": "250ms" } as CSSProperties}>Teach Every Student.</span>
                <span className="enter text-lavender shimmer block pb-1" style={{ "--enter-delay": "330ms" } as CSSProperties}>On Any Connection.</span>
              </h1>
              <p className="enter mt-7 max-w-xl text-lg leading-relaxed text-white/70" style={{ "--enter-delay": "430ms" } as CSSProperties}>
                EduStream turns heavy lecture recordings into 360p video and 64 kbps audio automatically — so students can learn on prepaid
                data and weak 3G signals, and instructors get paid fairly.
              </p>
              <div className="enter mt-9 flex flex-wrap items-center gap-6" style={{ "--enter-delay": "530ms" } as CSSProperties}>
                <Link
                  href="/courses/"
                  className="btn-shine inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-black shadow-[0_8px_30px_-8px_rgba(255,255,255,0.35)] transition hover:bg-purple-100"
                >
                  Browse courses <ArrowRight />
                </Link>
                <Link href="#how" className="group inline-flex items-center gap-3 text-sm font-semibold text-white/90 hover:text-white">
                  <PlayCircle className="size-9 transition-transform group-hover:scale-105" />
                  How it works
                </Link>
              </div>
            </div>
            {/* Student photo top-right; the product card overlaps its lower-left corner,
                starting below her face so it is never covered. */}
            <div className="enter relative" style={{ "--enter-delay": "300ms" } as CSSProperties}>
              <div className="relative ml-auto w-[64%] lg:w-[62%]">
                <div aria-hidden className="absolute -inset-8 -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(139,92,246,0.45),transparent)] blur-2xl" />
                <Photo
                  name="heroStudent"
                  priority
                  sizes="(min-width: 1024px) 320px, 60vw"
                  className="aspect-[4/5] w-full rounded-[2rem] object-cover ring-1 ring-white/15"
                />
              </div>
              <div className="relative -mt-[38%] w-[94%] sm:w-[86%] lg:-mt-[36%] lg:w-[88%]">
                <HeroPreview />
              </div>
            </div>
          </section>

          {/* ---- Marquee ------------------------------------------------------------------ */}
          <div data-reveal className="relative mt-24 sm:mt-28">
            <Ribbon variant="flow" className="inset-x-0 -top-24 h-[calc(100%+12rem)] lg:hidden" />
            <div className="relative">
              <Marquee />
            </div>
          </div>

          {/* ---- Bento ---------------------------------------------------------------------- */}
          <div className="mt-20 sm:mt-24">
            <BentoGrid />
          </div>
        </Container>
      </div>

      {/* ---- About / how it works --------------------------------------------------- */}
      <section id="how" className="scroll-mt-20">
        <Container className="py-20 sm:py-28">
          <div data-reveal>
          <Eyebrow>Why EduStream</Eyebrow>
          <div className="mt-6 grid gap-10 lg:grid-cols-2">
            <Heading highlight="Every Student.">Smart Courseware Designed to Reach</Heading>
            <p className="text-lg font-semibold leading-relaxed text-ink">
              A one-hour lecture recorded on a phone can cost a student more data than a week of their bundle. We make it
              cheap to watch, simple to publish and fair to the people who teach.
            </p>
          </div>
          </div>

          <div className="mt-14 grid gap-12 lg:grid-cols-2 lg:items-center">
            <figure data-reveal="scale" className="relative">
              <Photo
                name="studentsGroup"
                sizes="(min-width: 1024px) 540px, 320px"
                position="50% 100%"
                className="aspect-video w-full rounded-[2rem] object-cover shadow-xl shadow-brand-900/10"
              />
              <div aria-hidden className="dot-grid absolute -right-4 -top-6 -z-10 hidden h-24 w-48 sm:block" />
              <figcaption className="absolute -bottom-6 left-4 right-4 flex items-center gap-4 rounded-2xl bg-white/95 p-3 pr-5 shadow-xl shadow-black/10 ring-1 ring-black/5 backdrop-blur sm:left-6 sm:right-auto sm:max-w-sm">
                <Photo name="avatar" sizes="48px" decorative className="size-12 shrink-0 rounded-full object-cover ring-2 ring-brand-100" />
                <span className="text-sm leading-snug text-slate-700">Upload once. Compression, storage and secure delivery happen automatically.</span>
              </figcaption>
            </figure>
            <div data-reveal className="pt-6 lg:pt-0" style={{ "--reveal-delay": "150ms" } as CSSProperties}>
              <h3 className="text-2xl font-bold tracking-tight">How it works</h3>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600">
                <li>
                  <b className="text-ink">1. Upload.</b> The instructor&apos;s browser sends the lecture straight to private cloud
                  storage — no size-limited server in between.
                </li>
                <li>
                  <b className="text-ink">2. Optimize.</b> A serverless function runs FFmpeg: a 360p fast-start video and a 64 kbps
                  audio track, usually ready within minutes.
                </li>
                <li>
                  <b className="text-ink">3. Learn.</b> Students choose video or audio, see the data cost first, and stream through
                  a personal link that expires.
                </li>
              </ol>
            </div>
          </div>
        </Container>
      </section>

      {/* ---- Features panel ---------------------------------------------------------- */}
      <section className="px-2 sm:px-4">
        <div className="mx-auto max-w-[1180px] rounded-[2rem] bg-surface">
          <Container className="py-16 sm:py-20">
            <div data-reveal className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-5">
                <Eyebrow>Featured tools</Eyebrow>
                <Heading highlight="Low Bandwidth">
                  Powerful Tools
                  <br />
                  Built for
                </Heading>
              </div>
              <div className="max-w-xs space-y-5">
                <p className="text-sm text-slate-600">
                  Every feature is designed around one question: what does this cost a student on a prepaid bundle?
                </p>
                <ButtonLink href="/courses/">View all courses</ButtonLink>
              </div>
            </div>

            <ul className="mt-12 grid gap-6 md:grid-cols-3">
              {features.map((feature, index) => (
                <li key={feature.name} data-reveal style={{ "--reveal-delay": `${index * 120}ms` } as CSSProperties}>
                  <div className="group relative aspect-[1.1] w-full overflow-hidden rounded-3xl bg-brand-100">
                    <Photo
                      name={feature.photo}
                      sizes="(min-width: 768px) 360px, 320px"
                      position={feature.position}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                    />
                    <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#1e0b3b]/85 via-[#1e0b3b]/10 to-transparent" />
                    <span className="absolute inset-x-0 bottom-5 text-center text-2xl font-semibold tracking-tight text-white">{feature.name}</span>
                  </div>
                  <p className="mt-5 flex items-center gap-3 text-sm font-semibold text-ink">
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <span aria-hidden className="h-px w-10 bg-ink/60" />
                    <span>{feature.caption}</span>
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{feature.body}</p>
                </li>
              ))}
            </ul>
          </Container>
        </div>
      </section>

      {/* ---- Data budget ------------------------------------------------------------------ */}
      <DataBudget />

      {/* ---- Latest courses ------------------------------------------------------------ */}
      <section>
        <Container className="py-20 sm:py-24">
          <div className="mb-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-5">
              <Eyebrow>Catalog</Eyebrow>
              <Heading highlight="Courses">Latest</Heading>
            </div>
            <Link href="/courses/" className="inline-flex w-fit items-center gap-2 border-b border-ink pb-0.5 text-sm font-semibold">
              See all <ArrowRight />
            </Link>
          </div>
          {courses === null ? (
            <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <CourseCardSkeleton key={i} />
              ))}
            </div>
          ) : courses.length === 0 ? (
            <EmptyState
              title="No published courses yet"
              body="Be the first to teach one — uploads are compressed for students automatically."
              action={<ButtonLink href="/register/?role=INSTRUCTOR">Start teaching</ButtonLink>}
            />
          ) : (
            <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((course, index) => (
                <div key={course.courseId} data-reveal style={{ "--reveal-delay": `${(index % 3) * 110}ms` } as CSSProperties}>
                  <CourseCard course={course} />
                </div>
              ))}
            </div>
          )}
        </Container>
      </section>

      {/* ---- Call to action ------------------------------------------------------------- */}
      <section className="px-2 pb-16 sm:px-4">
        <div data-reveal="scale" className="panel-glow relative isolate mx-auto max-w-[1180px] overflow-hidden rounded-[2rem] text-white">
          <Ribbon variant="band" className="inset-0 -z-10 opacity-80" />
          <Container className="grid items-center gap-10 py-16 sm:grid-cols-[1fr_auto] sm:py-20">
            <div className="space-y-7">
              <div className="space-y-4">
                <Eyebrow dark>For instructors</Eyebrow>
                <h2 className="max-w-xl text-3xl font-bold leading-tight tracking-tight sm:text-[2.6rem]">
                  Your lectures, <span className="text-brand-300">reaching students</span> on any network.
                </h2>
              </div>
              <div className="flex flex-wrap gap-3">
              <ButtonLink href="/register/?role=INSTRUCTOR" variant="light" className="btn-shine px-6">
                Start teaching
              </ButtonLink>
              <ButtonLink href="/courses/" variant="glass">
                Browse courses
              </ButtonLink>
              </div>
            </div>
            <Photo
              name="teacher"
              sizes="260px"
              position="60% 25%"
              className="hidden aspect-[4/5] w-56 rounded-[1.75rem] object-cover shadow-[0_0_60px_-10px_rgba(139,92,246,0.5)] ring-1 ring-white/15 sm:block lg:w-64"
            />
          </Container>
        </div>
      </section>
    </>
  );
}

// What one gigabyte buys, from the encoder's bitrate caps in processor/media.py:
// 360p video <= 600 kbps + 64 kbps audio, audio-only = 64 kbps MP3. 1 GB = 10^9 bytes.
const GIGABYTE_BITS = 8e9;
const budget = [
  { label: "Audio-only lessons", detail: "64 kbps mono MP3", bitsPerSecond: 64_000, prefix: "≈" },
  { label: "360p data-saver video", detail: "capped at 664 kbps", bitsPerSecond: 664_000, prefix: "≥" },
];

function DataBudget() {
  const hours = budget.map((b) => GIGABYTE_BITS / b.bitsPerSecond / 3600);
  return (
    <section aria-labelledby="budget-heading">
      <Container className="pt-20 sm:pt-28">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-16">
          <div data-reveal className="space-y-5">
            <Eyebrow>Data budget</Eyebrow>
            <h2 id="budget-heading" className="text-3xl font-bold leading-[1.1] tracking-tight text-ink sm:text-[2.6rem]">
              What one gigabyte <span className="text-brand-500">really buys.</span>
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-slate-600">
              Students see the exact size of every lesson before it plays, and can switch to audio-only at any moment — the
              lecture keeps going, the data meter barely moves.
            </p>
          </div>

          <div data-reveal className="rounded-[2rem] bg-white p-6 ring-1 ring-black/[0.07] sm:p-8" style={{ "--reveal-delay": "140ms" } as CSSProperties}>
            <BarList
              caption="Hours of lessons from a 1 GB bundle"
              items={budget.map((item, index) => ({
                label: item.label,
                detail: item.detail,
                value: hours[index],
                display: `${item.prefix} ${Math.floor(hours[index])} h`,
              }))}
            />
            <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-black/5 pt-6">
              {[
                { value: "≤ 5 MB", label: "per minute of 360p" },
                { value: "0.48 MB", label: "per minute of audio" },
                { value: "15 min", label: "personal link lifetime" },
              ].map((stat) => (
                <div key={stat.label} className="flex flex-col-reverse">
                  <dt className="mt-0.5 text-xs leading-snug text-slate-500">{stat.label}</dt>
                  <dd className="text-lg font-semibold tracking-tight text-ink sm:text-xl">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Container>
    </section>
  );
}
