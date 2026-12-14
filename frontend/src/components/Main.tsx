"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The landing page is full-bleed (dark hero); every other page sits in a centered column
 *  and starts with its own full-width dark band (PageBand), so there is no top padding. */
export function Main({ children }: { children: ReactNode }) {
  const fullBleed = usePathname() === "/";
  return (
    <main id="main" className={fullBleed ? "" : "mx-auto w-full max-w-6xl px-4 pb-14 sm:px-6 sm:pb-20"}>
      {children}
    </main>
  );
}
