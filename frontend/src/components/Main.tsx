"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

/** The landing page is full-bleed (dark hero); every other page sits in a centered column
 *  and starts with its own full-width dark band (PageBand), so there is no top padding. */
export function Main({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const fullBleed = pathname === "/";
  useScrollReveal();
  return (
    <main id="main" className={fullBleed ? "" : "mx-auto w-full max-w-6xl px-4 pb-14 sm:px-6 sm:pb-20"}>
      {/* Keyed by path: each page fades in on navigation (query changes, e.g. switching
          lessons, keep the page mounted). */}
      <div key={pathname} className="page-enter">
        {children}
      </div>
    </main>
  );
}

/**
 * Fades and lifts every [data-reveal] element as it scrolls into view (stagger with the
 * --reveal-delay CSS variable). Elements already on screen when this runs are never hidden,
 * and nothing is hidden before this script has loaded — on a slow connection the page is
 * fully readable without it. Content added later (e.g. after a fetch) is picked up too.
 */
function useScrollReveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;

    const reveal = (el: Element) => {
      el.classList.add("is-visible");
      // Once revealed, hand transitions back to the element's own (hover) styles.
      const delay = parseInt(getComputedStyle(el).getPropertyValue("--reveal-delay")) || 0;
      window.setTimeout(() => el.removeAttribute("data-reveal"), 900 + delay);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            reveal(entry.target);
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );

    const track = (el: Element) => {
      if (el.classList.contains("is-visible")) return;
      const rect = el.getBoundingClientRect();
      if (!root.classList.contains("reveal-ready") && rect.top < window.innerHeight && rect.bottom > 0) {
        el.classList.add("is-visible"); // on screen at first paint: show as-is
        return;
      }
      observer.observe(el);
    };

    document.querySelectorAll("[data-reveal]").forEach(track);
    root.classList.add("reveal-ready");

    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches("[data-reveal]")) track(node);
          node.querySelectorAll("[data-reveal]").forEach(track);
        });
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutations.disconnect();
      root.classList.remove("reveal-ready");
    };
  }, []);
}
