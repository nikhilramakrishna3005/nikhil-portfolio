import { FieldStage } from "@/components/field-stage";
import { Hero } from "@/components/hero";
import { LastSeats } from "@/components/last-seats";
import { WhatIDo } from "@/components/what-i-do";
import { Work } from "@/components/work";
import { site } from "@/content/site";
import { deskFiles, particleRules, portraitFiles } from "@/lib/particles/manifest";

export default function Page() {
  return (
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
    </main>
  );
}
