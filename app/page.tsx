import { Contact } from "@/components/contact";
import { Experience } from "@/components/experience";
import { Featured } from "@/components/featured";
import { FieldStage } from "@/components/field-stage";
import { Hero } from "@/components/hero";
import { MoreWork } from "@/components/more-work";
import { SideLinks } from "@/components/side-links";
import { SiteNav } from "@/components/site-nav";
import { Skills } from "@/components/skills";
import { WhatIDo } from "@/components/what-i-do";
import { pages, site } from "@/content/site";
import { pageMeta, personJson } from "@/lib/meta";
import { deskFiles, deskRules } from "@/lib/particles/manifest";

export const metadata = pageMeta({ description: site.description, path: pages.home });

export default function Page() {
  return (
    <>
      {/* Who the page is about, for search engines. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: personJson() }} />
      <SiteNav page={pages.home} />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* The two sections share one particle field, which FieldStage lays over both. */}
        <div className="opening">
          <Hero />
          <WhatIDo />
          <FieldStage
            points={deskFiles.points}
            rules={deskRules}
            label={site.whatIDo.scene}
            screens={site.whatIDo.practices.map((practice) => practice.screen)}
          />
        </div>
        {/* From here each section is one screen on a wide display. The full projects are on their own page. */}
        <Featured />
        <MoreWork />
        <Experience />
        <Skills />
        {/* The last screen, and the page's last line with it. */}
        <Contact />
      </main>
      <SideLinks />
    </>
  );
}
