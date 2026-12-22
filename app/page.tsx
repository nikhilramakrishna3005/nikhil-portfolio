import { Contact } from "@/components/contact";
import { Experience } from "@/components/experience";
import { Featured } from "@/components/featured";
import { FieldStage } from "@/components/field-stage";
import { Hero } from "@/components/hero";
import { MoreWork } from "@/components/more-work";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { Skills } from "@/components/skills";
import { WhatIDo } from "@/components/what-i-do";
import { pages, site } from "@/content/site";
import { deskFiles, deskRules, portraitFiles, portraitRules } from "@/lib/particles/manifest";

export default function Page() {
  return (
    <>
      <SiteNav page={pages.home} />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* The two sections share one particle field, which FieldStage lays over both. */}
        <div className="opening">
          <Hero />
          <WhatIDo />
          <FieldStage
            points={{ portrait: portraitFiles.points, desk: deskFiles.points }}
            rules={{ portrait: portraitRules, desk: deskRules }}
            labels={{ portrait: site.portrait, desk: site.whatIDo.scene }}
          />
        </div>
        {/* From here each section is one screen on a wide display. The full projects are on their own page. */}
        <Featured />
        <MoreWork />
        <Experience />
        <Skills />
        {/* The portrait forms once more here, on a small field of its own. See ContactField. */}
        <Contact />
      </main>
      <SiteFooter />
    </>
  );
}
