export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** "1 h 52 min" / "14 min": for totals, where a clock format reads like a timestamp. */
export function formatLength(seconds?: number): string {
  if (!seconds) return "—";
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

export function formatPrice(priceETB: number): string {
  return priceETB === 0 ? "Free" : `${priceETB.toLocaleString("en-US")} ETB`;
}

export function plural(count: number, word: string, pluralWord = `${word}s`): string {
  return `${count} ${count === 1 ? word : pluralWord}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Megabytes a student spends per minute of lesson: the number that matters on prepaid data. */
export function mbPerMinute(bytes?: number, seconds?: number): string | null {
  if (!bytes || !seconds) return null;
  return `${(bytes / 1024 ** 2 / (seconds / 60)).toFixed(2)} MB/min`;
}

/** Share of the original upload that compression removed, e.g. 0.91. */
export function savedFraction(original?: number, optimized?: number): number | null {
  if (!original || !optimized || optimized >= original) return null;
  return 1 - optimized / original;
}

export function initials(fullName?: string): string {
  return (fullName ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Lesson title suggested from an uploaded file name: "week_02-intro.mp4" -> "Week 02 intro". */
export function titleFromFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  return base ? base[0].toUpperCase() + base.slice(1) : "";
}
