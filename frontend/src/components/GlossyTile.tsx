// "3D" glossy tiles from the design reference, drawn with CSS gradients + SVG only.

export type Tone = "violet" | "rose" | "indigo";
export type Shape = "cloud" | "stack" | "chart" | "audio" | "lock" | "play";

const tint: Record<Tone, string> = { violet: "#7c3aed", rose: "#e11d63", indigo: "#4f46e5" };

function Shape3D({ shape, tone }: { shape: Shape; tone: Tone }) {
  const id = `g-${shape}-${tone}`;
  const fill = `url(#${id})`;
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#ffffff" stopOpacity="0.88" />
          <stop offset="1" stopColor={tint[tone]} stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="100" rx="34" ry="6" fill={tint[tone]} opacity="0.25" />
      {shape === "cloud" && (
        <path d="M34 88a18 18 0 0 1-2-36 24 24 0 0 1 46-6 17 17 0 0 1 10 42z" fill={fill} />
      )}
      {shape === "play" && (
        <>
          <rect x="22" y="28" width="76" height="56" rx="16" fill={fill} />
          <path d="M53 44v24l20-12z" fill={tint[tone]} opacity="0.75" />
        </>
      )}
      {shape === "stack" && (
        <>
          <path d="M60 30l30 14-30 14-30-14z" fill={fill} />
          <path d="M30 56l30 14 30-14v12L60 82 30 68z" fill={fill} opacity="0.92" />
          <path d="M30 74l30 14 30-14v8L60 96 30 82z" fill={fill} opacity="0.8" />
        </>
      )}
      {shape === "chart" && (
        <>
          <rect x="28" y="60" width="16" height="30" rx="5" fill={fill} />
          <rect x="52" y="44" width="16" height="46" rx="5" fill={fill} />
          <rect x="76" y="28" width="16" height="62" rx="5" fill={fill} />
        </>
      )}
      {shape === "audio" && (
        <>
          <path d="M30 70V60a30 30 0 0 1 60 0v10" stroke="#fff" strokeWidth="8" fill="none" strokeLinecap="round" />
          <rect x="24" y="64" width="20" height="28" rx="9" fill={fill} />
          <rect x="76" y="64" width="20" height="28" rx="9" fill={fill} />
        </>
      )}
      {shape === "lock" && (
        <>
          <path d="M44 56V46a16 16 0 0 1 32 0v10" stroke="#fff" strokeWidth="8" fill="none" strokeLinecap="round" />
          <rect x="32" y="54" width="56" height="40" rx="12" fill={fill} />
          <circle cx="60" cy="72" r="6" fill={tint[tone]} opacity="0.6" />
        </>
      )}
      <ellipse cx="46" cy="40" rx="10" ry="4" fill="#fff" opacity="0.5" transform="rotate(-20 46 40)" />
    </svg>
  );
}

export function GlossyTile({ tone, shape, className = "size-20", label }: { tone: Tone; shape: Shape; className?: string; label?: string }) {
  return (
    <div className={`tile-${tone} tile-shine relative grid place-items-center overflow-hidden rounded-2xl ${className}`}>
      <div className="absolute inset-[14%]">
        <Shape3D shape={shape} tone={tone} />
      </div>
      {label && (
        // Overlaid across the lower half of the icon, as in the design reference.
        <span className="absolute inset-x-0 top-[60%] text-center text-xl font-semibold tracking-tight text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.25)] sm:text-2xl">
          {label}
        </span>
      )}
    </div>
  );
}

export const tones: Tone[] = ["violet", "rose", "indigo"];

/** Stable tone for an id, so a course keeps its colour everywhere. */
export function toneFor(id: string): Tone {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length];
}
