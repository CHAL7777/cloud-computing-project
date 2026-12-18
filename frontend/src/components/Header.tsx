"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { initials } from "@/lib/format";
import { BookIcon, ChevronDown, CloseIcon, GridIcon, LogoMark, MenuIcon, PlusIcon, UserIcon } from "./icons";

interface NavLink {
  href: string;
  label: string;
  /** Routes (without trailing slash) that count as "inside" this link. */
  match: string[];
}

const trim = (path: string) => path.replace(/\/+$/, "") || "/";

/**
 * Site header: a glass pill. On the landing page it floats over the dark hero (and turns
 * into darker glass once scrolled, so it stays readable over the light sections below);
 * on every other page it sits in a dark strip that flows into the page's dark band.
 */
export function Header() {
  const { user, logout, ready } = useAuth();
  const router = useRouter();
  const pathname = trim(usePathname());
  const landing = pathname === "/";
  const [open, setOpen] = useState<"account" | "nav" | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  const links: NavLink[] = [
    { href: "/courses/", label: "Courses", match: ["/courses", "/course"] },
    { href: "/#how", label: "How it works", match: [] },
    ...(user?.role === "STUDENT" ? [{ href: "/dashboard/", label: "My learning", match: ["/dashboard", "/learn"] }] : []),
    ...(user?.role === "INSTRUCTOR" ? [{ href: "/instructor/", label: "Teach", match: ["/instructor"] }] : []),
    ...(!user ? [{ href: "/register/?role=INSTRUCTOR", label: "For instructors", match: [] }] : []),
  ];
  const isActive = (link: NavLink) => link.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));

  // Close any open menu on navigation...
  useEffect(() => setOpen(null), [pathname]);

  // ...and on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function signOut() {
    setOpen(null);
    logout();
    router.push("/");
  }

  const home = user?.role === "INSTRUCTOR" ? "/instructor/" : "/dashboard/";

  // Landing: fixed over the hero. Other pages: a dark strip that flows into the page's
  // dark band, with the same glass pill inside.
  const headerClass = landing ? "fixed inset-x-0 top-3 z-40 px-3 sm:top-4 sm:px-6" : "sticky top-0 z-40 bg-[#050508] px-3 py-3 sm:px-6";
  const barClass = `relative mx-auto max-w-6xl rounded-full border backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-300 ${
    landing && (scrolled || open) ? "border-white/15 bg-[#0a0a12]/90 shadow-lg shadow-black/30" : "border-white/10 bg-white/[0.03]"
  }`;
  const navClass = "flex h-14 items-center gap-4 pl-4 pr-2 sm:pl-5";

  return (
    <header className={headerClass}>
      <div ref={barRef} className={barClass}>
        <nav className={navClass} aria-label="Main">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 text-[15px] font-bold text-white">
            <LogoMark className="size-7" />
            EduStream
          </Link>

          <ul className="hidden flex-1 items-center justify-center gap-1 text-[13px] font-medium md:flex">
            {links.map((link) => {
              const active = isActive(link);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(null)}
                    className={`rounded-full px-3.5 py-2 transition-colors ${
                      active ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="ml-auto flex items-center gap-2 md:ml-0">
            {!ready && <span className="size-9 rounded-full bg-white/10" aria-hidden />}

            {ready && !user && (
              <>
                <Link
                  href="/login/"
                  className="hidden rounded-full px-4 py-2 text-[13px] font-semibold text-white/75 transition hover:text-white sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link
                  href="/register/"
                  className="btn-shine hidden rounded-full bg-white px-4 py-2 text-[13px] font-medium text-black transition hover:bg-purple-100 sm:inline-flex"
                >
                  Get started
                </Link>
                <Link href="/login/" aria-label="Sign in" className="grid size-9 place-items-center rounded-full bg-white text-ink sm:hidden">
                  <UserIcon />
                </Link>
              </>
            )}

            {ready && user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpen(open === "account" ? null : "account")}
                  aria-expanded={open === "account"}
                  aria-haspopup="menu"
                  aria-label={`Account menu for ${user.fullName}`}
                  className="flex items-center gap-1.5 rounded-full p-0.5 pr-2 text-white transition hover:bg-white/10"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-white text-xs font-bold text-ink">{initials(user.fullName)}</span>
                  <ChevronDown className={`size-3.5 text-white/70 transition-transform ${open === "account" ? "rotate-180" : ""}`} />
                </button>
                {open === "account" && (
                  <div role="menu" className="fade-up absolute right-0 mt-3 w-64 rounded-2xl bg-white p-2 text-sm shadow-2xl shadow-black/20 ring-1 ring-black/10">
                    <div className="flex items-center gap-3 border-b border-black/5 px-3 pb-3 pt-2">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-800">
                        {initials(user.fullName)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{user.fullName}</span>
                        <span className="block truncate text-xs text-slate-500">{user.email}</span>
                      </span>
                    </div>
                    <div className="py-1">
                      <MenuLink href={home} icon={<GridIcon className="size-4" />}>
                        {user.role === "INSTRUCTOR" ? "Instructor dashboard" : "My learning"}
                      </MenuLink>
                      <MenuLink href="/courses/" icon={<BookIcon className="size-4" />}>
                        Browse courses
                      </MenuLink>
                      {user.role === "INSTRUCTOR" && (
                        <MenuLink href="/instructor/#new-course" icon={<PlusIcon />}>
                          New course
                        </MenuLink>
                      )}
                    </div>
                    <div className="border-t border-black/5 pt-1">
                      <button role="menuitem" onClick={signOut} className="block w-full rounded-xl px-3 py-2 text-left text-slate-700 hover:bg-surface hover:text-ink">
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setOpen(open === "nav" ? null : "nav")}
              aria-expanded={open === "nav"}
              aria-controls="mobile-nav"
              aria-label={open === "nav" ? "Close menu" : "Open menu"}
              className="grid size-9 place-items-center rounded-full text-white ring-1 ring-white/25 md:hidden"
            >
              {open === "nav" ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </nav>

        {open === "nav" && (
          <div
            id="mobile-nav"
            className="fade-up absolute inset-x-0 top-full mt-2 rounded-3xl border border-white/15 bg-[#0b0b13] px-4 pb-6 pt-3 shadow-2xl shadow-black/50 md:hidden"
          >
            <ul className="space-y-1">
              {links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setOpen(null)}
                    aria-current={isActive(link) ? "page" : undefined}
                    className={`block rounded-2xl px-4 py-3 text-base font-semibold ${isActive(link) ? "bg-white/10 text-white" : "text-white/80"}`}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            {ready && !user && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Link href="/login/" className="rounded-full py-3 text-center text-sm font-semibold text-white ring-1 ring-white/30">
                  Sign in
                </Link>
                <Link href="/register/" className="rounded-full bg-white py-3 text-center text-sm font-medium text-black hover:bg-purple-100">
                  Get started
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

function MenuLink({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Link role="menuitem" href={href} className="flex items-center gap-3 rounded-xl px-3 py-2 text-slate-700 hover:bg-surface hover:text-ink">
      <span className="text-slate-400">{icon}</span>
      {children}
    </Link>
  );
}
