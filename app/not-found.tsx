import type { Metadata } from "next";
import Link from "next/link";
import { Arrow } from "@/components/arrow";
import { Eyebrow } from "@/components/eyebrow";
import { SiteNav } from "@/components/site-nav";
import { site } from "@/content/site";
import { fill } from "@/lib/text";

const { title, eyebrow, heading, text, home } = site.missing;

export const metadata: Metadata = {
  title: fill(site.pageTitle, { page: title }),
};

/**
 * Any address the site has no page for. One screen in the site's look, on whichever theme the
 * visitor has, with the bar over it and the way home under a line of text. Its look is set in
 * app/globals.css on .missing.
 */
export default function NotFound() {
  return (
    <>
      <SiteNav page="/404" />
      <main id="main" tabIndex={-1} className="missing outline-none">
        <Eyebrow text={eyebrow} />
        <h1 className="page-heading font-display">{heading}</h1>
        <p className="missing-text">{text}</p>
        <Link href={home.href} className="action">
          <span>{home.label}</span>
          <span className="action-end">
            <Arrow className="rotate-90" />
          </span>
        </Link>
      </main>
    </>
  );
}
