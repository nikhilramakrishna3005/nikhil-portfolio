import type { Metadata } from "next";
import { SideLinks } from "@/components/side-links";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { Work } from "@/components/work";
import { pages, site } from "@/content/site";

const { heading, description } = site.projects;
const title = `${heading}, ${site.name}`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: pages.projects },
  openGraph: { type: "website", url: pages.projects, siteName: site.name, title, description, locale: "en_US" },
  twitter: { card: "summary", title, description },
};

/**
 * Every project at length, each at an address of its own. The home page shows them in brief and
 * links here. The profile icons stand at the foot of the screen as they do there, and the page
 * keeps the same margins clear for them.
 */
export default function Page() {
  return (
    <>
      <SiteNav page={pages.projects} />
      <main id="main" tabIndex={-1} className="outline-none">
        <Work />
      </main>
      <SideLinks />
      <SiteFooter />
    </>
  );
}
