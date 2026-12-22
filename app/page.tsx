import { Contact } from "@/components/contact";
import { Experience } from "@/components/experience";
import { FieldStage } from "@/components/field-stage";
import { Hero } from "@/components/hero";
import { LastSeats } from "@/components/last-seats";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { Skills } from "@/components/skills";
import { WhatIDo } from "@/components/what-i-do";
import { Work } from "@/components/work";
import { site } from "@/content/site";
import { deskFiles, particleRules, portraitFiles } from "@/lib/particles/manifest";

export default function Page() {
  return (
    <>
      <SiteNav />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* The two sections share one particle field, which FieldStage lays over both. */}
        <div className="opening">
          <Hero />
          <WhatIDo />
          <FieldStage
            points={{ portrait: portraitFiles.points, desk: deskFiles.points }}
            rules={particleRules}
            labels={{ portrait: site.portrait, desk: site.whatIDo.scene }}
          />
        </div>
        <LastSeats />
        <Work />
        <Experience />
        <Skills />
        {/* The portrait forms once more here, on a small field of its own. See ContactField. */}
        <Contact />
      </main>
      <SiteFooter />
    </>
  );
}
