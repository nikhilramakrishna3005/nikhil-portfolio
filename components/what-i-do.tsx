import Image from "next/image";
import type { CSSProperties } from "react";
import { Eyebrow } from "@/components/eyebrow";
import { WhatPanels } from "@/components/what-panels";
import { site } from "@/content/site";
import { deskFiles } from "@/lib/particles/manifest";
import type { Theme } from "@/lib/theme";

const themes: Theme[] = ["dark", "light"];

/**
 * The heading at the back, him at his desk over it, the two kinds of work beside him.
 * Sizes and positions are set in app/globals.css under "What I do". The live scene is drawn by
 * FieldStage into the place of .desk-frame, out of the same points as the portrait. It holds the
 * section still while they change over, and brings the text in. The still images here show where
 * it cannot run, and then the section is an ordinary one. Either way SignalLayer draws the
 * monitor's light and screen over the scene, and WhatPanels says which panel it is showing.
 *
 * On the dark theme the monitor's light is the colour of the panel that is on, and it is drawn
 * into the still: so there are two dark stills, one over the other, and the stylesheet shows as
 * much of each as its panel is on.
 *
 * The heading's first word is a line of its own on wide screens, and its last word is in red.
 */
export function WhatIDo() {
  const { eyebrow, heading, scene, practices, keep } = site.whatIDo;
  const [first, ...rest] = heading.split(" ");
  const last = rest.pop();
  const style = {
    "--desk-cover": `url(${deskFiles.cover})`,
    "--desk-aspect": deskFiles.width / deskFiles.height,
  } as CSSProperties;

  return (
    <section className="what" style={style} aria-labelledby="what-i-do" data-stop>
      <div className="what-pin">
        <div className="what-back">
          <div className="what-title">
            <Eyebrow text={eyebrow} gold />
            <h2 id="what-i-do" className="what-heading font-display">
              <span>{first}</span>{" "}
              <span>
                {[...rest, ""].join(" ")}
                <span className="text-action">{last}</span>
              </span>
            </h2>
          </div>
        </div>
        <div className="what-scene">
          <div className="desk-floor" />
          <div className="desk-screen" />
          <div className="desk-frame">
            {themes.map((theme) => (
              // Served as built. Resizing would soften the dots.
              <Image
                key={theme}
                src={deskFiles.stills[theme]}
                alt={scene}
                width={deskFiles.width}
                height={deskFiles.height}
                unoptimized
                data-for={theme}
                className="portrait-still"
              />
            ))}
            {/* The same picture in the first panel's light. The one under it is read out. */}
            <Image
              src={deskFiles.stillFirst.dark}
              alt=""
              width={deskFiles.width}
              height={deskFiles.height}
              unoptimized
              data-for="dark"
              data-light="first"
              className="portrait-still"
            />
          </div>
        </div>
        <WhatPanels practices={practices} keep={keep} />
      </div>
    </section>
  );
}
