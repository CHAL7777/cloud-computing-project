// Infinite wordmark marquee for the bottom of the hero.
//
// These are *places* EduStream is built for, not partners. Showing a university's name or
// logo here would read as an endorsement; replace this list with real partner institutions
// only once they have agreed to be named.
const PLACES: { name: string; emblem: Emblem }[] = [
  { name: "Addis Ababa", emblem: "circle" },
  { name: "Bahir Dar", emblem: "triangle" },
  { name: "Hawassa", emblem: "square" },
  { name: "Mekelle", emblem: "hex" },
  { name: "Jimma", emblem: "ring" },
  { name: "Dire Dawa", emblem: "diamond" },
  { name: "Gondar", emblem: "triangle" },
  { name: "Adama", emblem: "circle" },
  { name: "Harar", emblem: "hex" },
  { name: "Dessie", emblem: "square" },
];

type Emblem = "circle" | "triangle" | "square" | "hex" | "ring" | "diamond";

function EmblemMark({ emblem }: { emblem: Emblem }) {
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      {emblem === "circle" && <circle cx="10" cy="10" r="7" />}
      {emblem === "ring" && (
        <>
          <circle cx="10" cy="10" r="7" />
          <circle cx="10" cy="10" r="3" />
        </>
      )}
      {emblem === "triangle" && <path d="M10 3l7.5 13h-15z" />}
      {emblem === "square" && <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" />}
      {emblem === "hex" && <path d="M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5z" />}
      {emblem === "diamond" && <path d="M10 2.5l7.5 7.5-7.5 7.5-7.5-7.5z" />}
    </svg>
  );
}

function Row({ hidden = false }: { hidden?: boolean }) {
  return (
    <ul className="flex shrink-0 items-center gap-12 pr-12 sm:gap-16 sm:pr-16" aria-hidden={hidden || undefined}>
      {PLACES.map((place) => (
        <li
          key={place.name}
          className="flex items-center gap-2.5 whitespace-nowrap text-lg font-semibold tracking-tight text-white/45 transition-colors hover:text-white/90"
        >
          <EmblemMark emblem={place.emblem} />
          {place.name}
        </li>
      ))}
    </ul>
  );
}

export function Marquee() {
  return (
    <section aria-label="Where EduStream is built for" className="relative">
      <p className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">
        Built for classrooms &amp; universities across Ethiopia
      </p>
      <div className="marquee mt-6 overflow-hidden">
        {/* The list twice, side by side: sliding by half the track width loops seamlessly. */}
        <div className="marquee-track flex">
          <Row />
          <Row hidden />
        </div>
      </div>
    </section>
  );
}
