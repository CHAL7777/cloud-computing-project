"use client";

import type { CSSProperties, PointerEvent } from "react";
import { ArrowRight, AudioIcon, CheckIcon, DocIcon, ShieldIcon, SignalIcon, VideoIcon } from "../icons";

// Three-card bento on the dark canvas. Copy describes what the product does today.
// Cards fade up as they scroll in, and a soft glow follows the cursor inside each card.

const card =
  "spotlight group relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm transition-colors duration-300 hover:border-white/20 hover:bg-white/[0.05] sm:p-8";

/** Moves the card's spotlight (see .spotlight in globals.css) to the cursor. */
function follow(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
}

const delay = (ms: number) => ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

function Glow({ className }: { className: string }) {
  return <div aria-hidden className={`pointer-events-none absolute rounded-full blur-3xl transition-opacity duration-500 group-hover:opacity-100 ${className}`} />;
}

function Kicker({ children }: { children: string }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-300/90">{children}</p>;
}

export function BentoGrid() {
  return (
    <section aria-labelledby="bento-heading">
      <h2 id="bento-heading" className="sr-only">
        What EduStream does
      </h2>
      <div className="grid gap-4 lg:grid-cols-5">
        {/* 1. Auto-transcoding ---------------------------------------------------------- */}
        <article data-reveal onPointerMove={follow} className={`${card} lg:col-span-3`}>
          <Glow className="-right-24 -top-24 size-72 bg-brand-600/25 opacity-60" />
          <Kicker>Automatic</Kicker>
          <h3 className="mt-3 text-2xl font-bold tracking-tight text-white">Auto-Transcoding Engine</h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/60">
            Upload a lecture once. A serverless FFmpeg function turns it into a fast-start 360p video and a 64 kbps audio track —
            3 formats per lesson, with the PDF handout alongside.
          </p>

          {/* pipeline: original → engine → outputs */}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
              <VideoIcon className="size-5 text-white/50" />
              <div>
                <p className="text-xs font-semibold text-white">lecture-04.mp4</p>
                <p className="text-[11px] text-white/40">1080p · 480 MB</p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-center text-white/30 sm:flex-col sm:gap-1">
              <span className="rounded-full border border-brand-300/30 bg-brand-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-brand-200">
                Lambda · FFmpeg
              </span>
              <ArrowRight className="size-4 rotate-90 sm:rotate-0" />
            </div>
            <ul className="grid flex-1 gap-2">
              {[
                { Icon: VideoIcon, label: "360p H.264", size: "28 MB" },
                { Icon: AudioIcon, label: "Audio · 64 kbps", size: "6 MB" },
                { Icon: DocIcon, label: "PDF handout", size: "as uploaded" },
              ].map(({ Icon, label, size }) => (
                <li key={label} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
                  <Icon className="size-4 text-brand-300" />
                  <span className="flex-1 text-xs font-medium text-white/85">{label}</span>
                  <span className="text-[11px] tabular-nums text-white/45">{size}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>

        {/* 2. Weak 3G & prepaid ------------------------------------------------------------- */}
        <article data-reveal onPointerMove={follow} style={delay(120)} className={`${card} lg:col-span-2`}>
          <Glow className="-bottom-24 -left-16 size-64 bg-emerald-500/15 opacity-50" />
          <Kicker>Low bandwidth</Kicker>
          <h3 className="mt-3 text-2xl font-bold tracking-tight text-white">Weak-3G &amp; Prepaid Friendly</h3>
          <p className="mt-2 text-sm leading-relaxed text-white/60">
            Video starts before it finishes downloading, audio-only is one tap away on a weak signal, and every lesson shows its
            data cost before it plays.
          </p>

          <div className="mt-8 space-y-2.5 rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-white/70">
                <SignalIcon className="size-4 text-amber-300" /> Your connection
              </span>
              <span className="font-semibold text-white">2G · 0.3 Mbit/s</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-brand-500/15 px-3 py-2 text-xs ring-1 ring-brand-300/25">
              <span className="flex items-center gap-2 font-medium text-brand-100">
                <AudioIcon className="size-4" /> Audio recommended
              </span>
              <span className="tabular-nums text-brand-200">0.46 MB/min</span>
            </div>
            <div className="flex items-center justify-between px-3 text-xs text-white/45">
              <span className="flex items-center gap-2">
                <VideoIcon className="size-4" /> 360p video
              </span>
              <span className="tabular-nums">≤ 5 MB/min</span>
            </div>
          </div>
        </article>

        {/* 3. Instructors & payments ---------------------------------------------------------- */}
        <article data-reveal onPointerMove={follow} style={delay(200)} className={`${card} lg:col-span-5`}>
          <Glow className="-right-10 bottom-[-9rem] size-80 bg-brand-500/20 opacity-50" />
          <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div>
              <Kicker>For instructors</Kicker>
              <h3 className="mt-3 text-2xl font-bold tracking-tight text-white">Fair Instructor Payouts</h3>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-white/60">
                Students pay in birr through Chapa — Telebirr, CBE Birr or card — and a course unlocks only after the payment is verified
                with the gateway. Instructors see what every lecture saves their students.
              </p>
              <ul className="mt-5 flex flex-wrap gap-2">
                {["Telebirr", "CBE Birr", "Cards", "via Chapa"].map((method) => (
                  <li key={method} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-white/70">
                    {method}
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "Price set by you", value: "250 ETB", hint: "per course, in birr" },
                { label: "Data saved", value: "94%", hint: "on the example lecture" },
                { label: "Access", value: "Verified", hint: "server-to-server", icon: true },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-white/10 bg-black/30 p-4">
                  <p className="text-[11px] text-white/45">{stat.label}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xl font-semibold tracking-tight text-white">
                    {stat.icon && <ShieldIcon className="size-4 text-emerald-300" />}
                    {stat.value}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-white/40">
                    {stat.icon && <CheckIcon className="size-3 text-emerald-300" />}
                    {stat.hint}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
