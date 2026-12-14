import Link from "next/link";
import { LogoMark } from "./icons";

const columns = [
  {
    title: "Learn",
    links: [
      { href: "/courses/", label: "Browse courses" },
      { href: "/#how", label: "How it works" },
      { href: "/dashboard/", label: "My learning" },
    ],
  },
  {
    title: "Teach",
    links: [
      { href: "/register/?role=INSTRUCTOR", label: "Become an instructor" },
      { href: "/instructor/", label: "Instructor dashboard" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/login/", label: "Sign in" },
      { href: "/register/", label: "Create account" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-black/5 bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-14">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="max-w-xs space-y-4">
            <Link href="/" className="flex items-center gap-2 font-bold text-ink">
              <LogoMark className="size-7" />
              EthioCloud EduStream
            </Link>
            <p className="text-sm leading-relaxed text-slate-600">
              Low-bandwidth courseware for Ethiopian learners: 360p video, 64 kbps audio and PDF handouts, with the data cost shown
              before you press play.
            </p>
          </div>
          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{column.title}</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-slate-700 transition-colors hover:text-brand-700">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-black/5 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} EthioCloud EduStream · Serverless on AWS · development build</p>
          <p>Payments via Chapa · Telebirr</p>
        </div>
      </div>
    </footer>
  );
}
