"use client";

import { useState } from "react";
import { AudioIcon, CheckIcon, LockIcon, PlayIcon } from "../icons";

type ModeId = "original" | "360p" | "audio";

// One example lecture (12.5 min). Sizes match the encoder caps in processor/media.py:
// 360p ≈ 300 kbps for a slide-heavy lecture, audio = 64 kbps; the original is a phone
// recording at ~5 Mbit/s. 1 − 28/480 = 94% saved, 1 − 6/480 = 99% saved.
const ORIGINAL_MB = 480;
const modes: {
  id: ModeId;
  label: string;
  sizeMb: number;
  status: string;
  tone: "amber" | "emerald" | "violet";
  bars: number;
}[] = [
  { id: "original", label: "Original 1080p", sizeMb: 480, status: "Stalls on 3G • 0% Saved", tone: "amber", bars: 1 },
  { id: "360p", label: "EduStream 360p", sizeMb: 28, status: "3G Ready • 94% Data Saved", tone: "emerald", bars: 3 },
  { id: "audio", label: "Audio 64 kbps", sizeMb: 6, status: "2G Ready • 99% Data Saved", tone: "violet", bars: 3 },
];

const toneClass = {
  amber: { pill: "border-amber-300/25 bg-amber-400/10 text-amber-200", dot: "bg-amber-300" },
  emerald: { pill: "border-emerald-300/25 bg-emerald-400/10 text-emerald-200", dot: "bg-emerald-400" },
  violet: { pill: "border-brand-300/30 bg-brand-500/15 text-brand-100", dot: "bg-brand-300" },
};

// Deterministic waveform (same on server and client: no hydration mismatch).
const WAVE = Array.from({ length: 36 }, (_, i) => 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45)));

export function HeroPreview() {
  const [modeId, setModeId] = useState<ModeId>("360p");
  const mode = modes.find((m) => m.id === modeId)!;
  const tone = toneClass[mode.tone];
  const stalls = mode.id === "original";

  return (
    <div className="relative [perspective:1600px]">
      {/* Floating side chips (desktop only) */}
      <div className="floaty absolute -left-10 top-[54%] z-10 hidden items-center gap-2 rounded-full border border-white/15 bg-[#0d0b18]/80 px-3.5 py-2 text-xs font-medium text-white/85 shadow-xl backdrop-blur-md [animation-delay:-3s] xl:flex">
        <span className="grid size-5 place-items-center rounded-full bg-emerald-400/20 text-emerald-300">
          <CheckIcon className="size-3" strokeWidth={2.6} />
        </span>
        Auto-transcoded on upload
      </div>
      <div className="floaty absolute -bottom-5 right-10 z-10 hidden items-center gap-2 rounded-full border border-white/15 bg-[#0d0b18]/80 px-3.5 py-2 text-xs font-medium text-white/85 shadow-xl backdrop-blur-md [animation-delay:-5s] xl:flex">
        <LockIcon className="size-3.5 text-brand-300" />
        Personal link · expires in 15 min
      </div>

      <div className="floaty">
        <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-4 shadow-[0_0_80px_-15px_rgba(139,92,246,0.35)] backdrop-blur-xl transition-transform duration-700 sm:p-6 lg:[transform:rotateY(-9deg)_rotateX(4deg)] lg:hover:[transform:rotateY(0deg)_rotateX(0deg)]">
          {/* Window chrome */}
          <div className="mb-4 flex items-center justify-between">
            <div className="flex gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
            </div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-white/40">Example · 12-min lecture</span>
          </div>

          {/* Quality switcher */}
          <div role="radiogroup" aria-label="Lesson format" className="grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-black/30 p-1">
            {modes.map((m) => {
              const active = m.id === modeId;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setModeId(m.id)}
                  className={`rounded-full px-2 py-1.5 text-center leading-tight transition ${
                    active ? "bg-white text-black shadow-sm" : "text-white/60 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="block text-[11px] font-semibold sm:text-xs">{m.label}</span>
                  <span className={`block text-[10px] tabular-nums ${active ? "text-black/55" : "text-white/40"}`}>{m.sizeMb} MB</span>
                </button>
              );
            })}
          </div>

          {/* Preview frame */}
          <div className="relative mt-4 aspect-video overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#13102a] via-[#0e0c1c] to-[#1d1240]">
            {mode.id === "audio" ? (
              <div className="absolute inset-0 grid place-items-center">
                <div className="flex flex-col items-center gap-3">
                  <span className="grid size-14 place-items-center rounded-full bg-brand-500/20 text-brand-200 ring-1 ring-brand-300/30">
                    <AudioIcon className="size-7" />
                  </span>
                  <span className="text-xs font-medium text-white/60">Audio only · screen can stay off</span>
                </div>
              </div>
            ) : (
              <div className={`absolute inset-0 p-4 transition sm:p-5 ${stalls ? "opacity-45 blur-[1.5px]" : ""}`}>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-brand-300/80">Lecture 04</p>
                <p className="mt-1 text-sm font-bold text-white sm:text-base">Storage with Amazon S3</p>
                <div className="mt-3 space-y-1.5" aria-hidden>
                  <span className="block h-1.5 w-2/5 rounded-full bg-white/20" />
                  <span className="block h-1.5 w-1/3 rounded-full bg-white/15" />
                  <span className="block h-1.5 w-1/4 rounded-full bg-white/15" />
                </div>
                {/* simple diagram: upload → bucket → students */}
                <svg viewBox="0 0 120 60" className="absolute bottom-9 right-4 w-[42%] text-brand-300/70" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <rect x="4" y="20" width="22" height="18" rx="4" />
                  <path d="M30 29h16M42 25l4 4-4 4" />
                  <path d="M52 18h26l-3 24H55z" fill="rgba(167,139,250,0.15)" />
                  <path d="M82 29h16M94 25l4 4-4 4" />
                  <circle cx="108" cy="22" r="4" />
                  <circle cx="108" cy="38" r="4" />
                </svg>
                <span className="absolute right-3 top-3 rounded-md bg-black/40 px-1.5 py-0.5 text-[10px] font-bold text-white/80">
                  {mode.id === "original" ? "1080p" : "360p"}
                </span>
              </div>
            )}

            {stalls && (
              <div className="absolute inset-0 grid place-items-center">
                <div className="flex items-center gap-2.5 rounded-full bg-black/60 px-4 py-2 text-xs font-medium text-amber-100 ring-1 ring-amber-300/20">
                  <span className="size-3.5 animate-spin rounded-full border-2 border-amber-200 border-r-transparent" aria-hidden />
                  Buffering on 3G…
                </div>
              </div>
            )}

            {/* Player controls */}
            <div className="absolute inset-x-0 bottom-0 flex items-center gap-2.5 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2.5 pt-6">
              <PlayIcon className="size-3 text-white/90" />
              <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                {stalls ? (
                  <span className="absolute inset-y-0 left-0 w-[7%] rounded-full bg-amber-300" />
                ) : (
                  <span className="playhead absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-brand-400 to-white" />
                )}
              </div>
              <span className="text-[10px] tabular-nums text-white/60">{stalls ? "00:52" : "04:12"} / 12:30</span>
            </div>
          </div>

          {/* Status + signal */}
          <div className="mt-4 flex items-center justify-between gap-3">
            <span aria-live="polite" className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${tone.pill}`}>
              <span className={`size-1.5 rounded-full ${tone.dot} ${stalls ? "" : "animate-pulse"}`} aria-hidden />
              {mode.status}
            </span>
            <span className="flex items-center gap-2 text-[11px] font-medium text-white/50" aria-label="Signal strength: 3G">
              <span className="flex items-end gap-[3px]" aria-hidden>
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={`w-[3px] rounded-sm ${i < mode.bars ? (stalls ? "bg-amber-300" : "bg-emerald-400") : "bg-white/15"}`}
                    style={{ height: `${5 + i * 3}px` }}
                  />
                ))}
              </span>
              3G
            </span>
          </div>

          {/* Data meter */}
          <div className="mt-4">
            <div className="flex items-baseline justify-between text-[11px] text-white/50">
              <span>Data for this lecture</span>
              <span className="tabular-nums">
                <b className="font-semibold text-white">{mode.sizeMb} MB</b> of {ORIGINAL_MB} MB
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${stalls ? "bg-amber-300" : "bg-gradient-to-r from-brand-500 to-brand-300"}`}
                style={{ width: `${Math.max(2, (mode.sizeMb / ORIGINAL_MB) * 100)}%` }}
              />
            </div>
          </div>

          {/* Audio waveform */}
          <div className="mt-4 flex h-8 items-end gap-[3px]" aria-hidden>
            {WAVE.map((height, i) => (
              <span
                key={i}
                className={`wave-bar flex-1 rounded-full ${mode.id === "audio" ? "bg-brand-300/80" : "bg-white/20"}`}
                style={{ height: `${Math.round(height * 100)}%`, animationDelay: `${(i % 9) * 0.11}s`, animationPlayState: stalls ? "paused" : undefined }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
