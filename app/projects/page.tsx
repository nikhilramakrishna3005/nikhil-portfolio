import { SideLinks } from "@/components/side-links";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { Work } from "@/components/work";
import { pages, site } from "@/content/site";
import { pageMeta } from "@/lib/meta";

const { heading, description } = site.projects;

export const metadata = pageMeta({ title: heading, description, path: pages.projects });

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
