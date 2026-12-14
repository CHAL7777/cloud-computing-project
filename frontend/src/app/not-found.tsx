import { Photo } from "@/components/Photo";
import { ButtonLink, Eyebrow, PageBand } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <PageBand>
        <div className="max-w-2xl space-y-4">
          <Eyebrow dark>Error 404</Eyebrow>
          <h1 className="text-3xl font-bold tracking-tight sm:text-[2.6rem] sm:leading-[1.1]">
            This page drifted <span className="text-lavender">off the cloud.</span>
          </h1>
          <p className="text-sm text-white/70 sm:text-base">The link may be old or mistyped. Your courses are still where you left them.</p>
        </div>
      </PageBand>
      <div className="grid items-center gap-10 sm:grid-cols-[auto_1fr]">
        <Photo name="studentGrass" sizes="224px" position="50% 30%" className="aspect-square w-40 rounded-[1.75rem] object-cover sm:w-56" />
        <div className="space-y-5">
          <p className="max-w-md text-lg font-semibold leading-relaxed text-ink">Let&apos;s get you back to learning.</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/courses/">Browse courses</ButtonLink>
            <ButtonLink href="/" variant="secondary">
              Go home
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}
