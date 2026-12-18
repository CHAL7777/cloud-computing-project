import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import type { LessonStatus } from "@/lib/api";
import { AlertIcon, CheckIcon, ChevronRight, GridIcon, InfoIcon } from "./icons";
import { Ribbon } from "./Ribbon";

type Variant = "primary" | "accent" | "secondary" | "light" | "ghost" | "danger" | "glass";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-black/80 disabled:bg-slate-300",
  accent: "bg-brand-600 text-white shadow-sm shadow-brand-600/30 hover:bg-brand-700 disabled:bg-slate-300 disabled:shadow-none",
  secondary: "bg-white text-ink ring-1 ring-black/10 hover:bg-surface disabled:text-slate-400",
  light: "bg-white text-ink hover:bg-brand-50",
  ghost: "text-ink hover:bg-black/5 disabled:text-slate-400",
  danger: "bg-red-600 text-white hover:bg-red-700",
  /** On the dark page bands. */
  glass: "bg-white/10 text-white ring-1 ring-white/15 backdrop-blur hover:bg-white/15 disabled:text-white/40",
};

const sizes: Record<Size, string> = {
  sm: "min-h-9 px-4 py-2 text-xs",
  md: "min-h-11 px-5 py-2.5 text-sm",
};

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,color,box-shadow,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100";

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent opacity-70" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  children,
  className = "",
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}>
      {children}
    </Link>
  );
}

/** Small pill label above section headings ("ABOUT US" in the design). */
export function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider ${
        dark ? "bg-white/10 text-white ring-1 ring-white/15" : "bg-white text-ink ring-1 ring-black/10"
      }`}
    >
      <GridIcon />
      {children}
    </span>
  );
}

/** Heading where the trailing words are highlighted in violet, as in the design. */
export function Heading({
  children,
  highlight,
  as: Tag = "h2",
  className = "",
  dark = false,
}: {
  children: ReactNode;
  highlight?: string;
  as?: "h1" | "h2";
  className?: string;
  dark?: boolean;
}) {
  return (
    <Tag className={`text-3xl font-bold leading-[1.1] tracking-tight sm:text-[2.6rem] ${dark ? "text-white" : "text-ink"} ${className}`}>
      {children}
      {highlight && <span className={dark ? "text-lavender" : "text-brand-500"}> {highlight}</span>}
    </Tag>
  );
}

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-4 sm:px-6 ${className}`}>{children}</div>;
}

export function Field({ label, hint, error, children, aside }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ink">{label}</span>
        {aside && <span className="text-xs text-slate-500">{aside}</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-500">{hint}</span>}
      {error && <span className="block text-xs font-medium text-red-700">{error}</span>}
    </label>
  );
}

export const control =
  "block w-full rounded-xl border-0 bg-white px-4 py-3 text-base text-ink ring-1 ring-black/10 transition-shadow placeholder:text-slate-400 hover:ring-black/20 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-surface disabled:text-slate-500 sm:text-sm";

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${control} ${className}`} {...props} />;
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${control} ${className}`} rows={3} {...props} />;
}

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${control} ${className}`} {...props} />;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.07] ${className}`}>{children}</div>;
}

export function Alert({ tone = "error", children, action }: { tone?: "error" | "info" | "success" | "warning"; children: ReactNode; action?: ReactNode }) {
  const tones = {
    error: "bg-red-50 text-red-800 ring-red-200",
    info: "bg-brand-50 text-brand-900 ring-brand-200",
    success: "bg-emerald-50 text-emerald-900 ring-emerald-200",
    warning: "bg-amber-50 text-amber-900 ring-amber-200",
  };
  const Icon = tone === "success" ? CheckIcon : tone === "info" ? InfoIcon : AlertIcon;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-sm ring-1 ${tones[tone]}`}>
      <Icon className="mt-px size-4 shrink-0" />
      <div className="flex-1">{children}</div>
      {action}
    </div>
  );
}

/**
 * Full-width dark band at the top of every inner page (same obsidian + violet glow + dot
 * grid + grain as the landing hero); the page content below stays on white.
 */
export function PageBand({ children, className = "", overlap = false }: { children: ReactNode; className?: string; overlap?: boolean }) {
  return (
    <div className={`full-bleed obsidian relative isolate overflow-hidden rounded-b-[2rem] text-white sm:rounded-b-[2.5rem] ${overlap ? "" : "mb-10 sm:mb-12"} ${className}`}>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute bottom-[-16rem] left-1/2 h-[26rem] w-[70rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(109,40,217,0.5),rgba(109,40,217,0.14)_60%,transparent)]" />
        <Ribbon variant="band" className="inset-0" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_80%_at_18%_55%,rgba(5,5,8,0.75),transparent)]" />
        <div className="dot-grid-dark band-fade absolute inset-0 opacity-20" />
        <div className="noise absolute inset-0" />
      </div>
      <div className={`mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8 ${overlap ? "pb-32 sm:pb-36" : "pb-10 sm:pb-14"}`}>{children}</div>
    </div>
  );
}

export function PageHeader({
  title,
  highlight,
  eyebrow,
  subtitle,
  action,
  breadcrumbs,
  aside,
}: {
  title: string;
  highlight?: string;
  eyebrow?: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  breadcrumbs?: Crumb[];
  /** Optional visual on the right of the band (e.g. a photo), desktop only. */
  aside?: ReactNode;
}) {
  return (
    <PageBand>
      <div className="flex items-center gap-10">
        <div className="min-w-0 flex-1 space-y-5">
          {breadcrumbs && <Breadcrumbs items={breadcrumbs} dark />}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 space-y-3">
              {eyebrow && <Eyebrow dark>{eyebrow}</Eyebrow>}
              <Heading as="h1" highlight={highlight} dark className="break-words">
                {title}
              </Heading>
              {subtitle && <div className="max-w-xl text-sm leading-relaxed text-white/70 sm:text-base">{subtitle}</div>}
            </div>
            {action && <div className="shrink-0">{action}</div>}
          </div>
        </div>
        {aside && <div className="hidden shrink-0 lg:block">{aside}</div>}
      </div>
    </PageBand>
  );
}

export interface Crumb {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items, dark = false }: { items: Crumb[]; dark?: boolean }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className={`flex flex-wrap items-center gap-1.5 text-xs font-medium ${dark ? "text-white/55" : "text-slate-500"}`}>
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
            {index > 0 && <ChevronRight className={`size-3.5 shrink-0 ${dark ? "text-white/30" : "text-slate-400"}`} />}
            {item.href ? (
              <Link href={item.href} className={`truncate ${dark ? "hover:text-white" : "hover:text-ink"}`}>
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className={`max-w-[16rem] truncate ${dark ? "text-white" : "text-ink"}`}>
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

const statusStyles: Record<LessonStatus | "DRAFT" | "PUBLISHED", { className: string; label: string }> = {
  PENDING_UPLOAD: { className: "bg-slate-100 text-slate-700", label: "Awaiting upload" },
  UPLOADED: { className: "bg-sky-100 text-sky-800", label: "Uploaded" },
  PROCESSING: { className: "bg-amber-100 text-amber-900", label: "Processing" },
  READY: { className: "bg-emerald-100 text-emerald-800", label: "Ready" },
  FAILED: { className: "bg-red-100 text-red-800", label: "Failed" },
  DRAFT: { className: "bg-slate-100 text-slate-700", label: "Draft" },
  PUBLISHED: { className: "bg-brand-100 text-brand-800", label: "Published" },
};

export function StatusBadge({ status }: { status: keyof typeof statusStyles }) {
  const style = statusStyles[status];
  const live = status === "PROCESSING" || status === "UPLOADED";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${style.className}`}>
      <span aria-hidden className={`size-1.5 rounded-full bg-current ${live ? "animate-pulse" : "opacity-70"}`} />
      {style.label}
    </span>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-10 text-sm text-slate-500">
      <span className="size-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" aria-hidden />
      {label}…
    </div>
  );
}

/** Grey placeholder block shown while content loads (keeps the layout from jumping). */
export function Skeleton({ className = "", dark = false }: { className?: string; dark?: boolean }) {
  return <div aria-hidden className={`${dark ? "skeleton-dark" : "skeleton"} rounded-xl ${className}`} />;
}

export function EmptyState({ title, body, action, art }: { title: string; body?: ReactNode; action?: ReactNode; art?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[2rem] bg-surface px-6 py-12 text-center sm:py-16">
      {art}
      <p className={`text-lg font-bold tracking-tight text-ink ${art ? "mt-6" : ""}`}>{title}</p>
      {body && <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-600">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** KPI tile: sentence-case label, semibold value, optional hint underneath. */
export function StatCard({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-white p-5 ring-1 ring-black/[0.07]">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{label}</p>
        {icon && <span className="grid size-8 place-items-center rounded-xl bg-brand-50 text-brand-700">{icon}</span>}
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** Meter: brand fill on a lighter step of the same ramp, so the whole bar reads as one state. */
export function ProgressBar({ value, label, className = "", size = "md" }: { value: number; label: string; className?: string; size?: "sm" | "md" }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={`overflow-hidden rounded-full bg-brand-100 ${size === "sm" ? "h-1.5" : "h-2"} ${className}`}
    >
      <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Segmented control (pill tabs). Each option shows an optional count. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-1 rounded-full bg-surface p-1 ring-1 ring-black/[0.04]">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${
              active ? "bg-ink text-white shadow-sm" : "text-slate-600 hover:text-ink"
            }`}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${active ? "bg-white/15" : "bg-black/5"}`}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
