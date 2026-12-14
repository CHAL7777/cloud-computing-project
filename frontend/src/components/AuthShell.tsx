import type { ReactNode } from "react";
import { CheckIcon } from "./icons";
import { Photo } from "./Photo";
import { Eyebrow, PageBand } from "./ui";

const points = [
  "See the data cost of every lesson before it plays",
  "Switch to audio-only on a weak signal",
  "Pay with Chapa or Telebirr — access unlocks automatically",
];

/**
 * Sign-in / sign-up layout: the title sits in the dark page band, and the form card
 * overlaps the band's lower edge. On desktop the card's left half is a student photo
 * (hidden — and therefore never downloaded, thanks to lazy loading — on phones).
 */
export function AuthShell({
  eyebrow,
  title,
  highlight,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  highlight: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PageBand overlap>
        <div className="mx-auto max-w-2xl text-center">
          <Eyebrow dark>{eyebrow}</Eyebrow>
          <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-[2.6rem] sm:leading-[1.1]">
            {title} <span className="text-lavender">{highlight}</span>
          </h1>
          {subtitle && <div className="mt-3 text-sm text-white/70 sm:text-base">{subtitle}</div>}
        </div>
      </PageBand>

      <div className="relative z-10 mx-auto -mt-24 grid max-w-5xl overflow-hidden rounded-[2rem] bg-white shadow-2xl shadow-brand-900/15 ring-1 ring-black/[0.07] lg:grid-cols-[1fr_1.05fr]">
        <aside className="relative hidden min-h-[36rem] overflow-hidden bg-[#1e0b3b] lg:block">
          <Photo name="studentGrass" sizes="520px" position="50% 35%" className="absolute inset-0 h-full w-full object-cover" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/55 to-[#050508]/5" />
          <div className="absolute inset-x-0 bottom-0 p-10 text-white">
            <p className="text-3xl font-bold leading-tight tracking-tight">
              Learn on <span className="text-lavender">any connection.</span>
            </p>
            <ul className="mt-6 space-y-3">
              {points.map((point) => (
                <li key={point} className="flex items-start gap-3 text-sm text-white/85">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur">
                    <CheckIcon className="size-3" strokeWidth={2.5} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <div className="p-6 sm:p-10 lg:p-12 [&>*:first-child]:mt-0">{children}</div>
      </div>
    </>
  );
}
