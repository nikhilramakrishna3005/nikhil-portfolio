import Image from "next/image";
import type { CSSProperties } from "react";
import { site } from "@/content/site";
import { deskFiles } from "@/lib/particles/manifest";
import type { Theme } from "@/lib/theme";

const themes: Theme[] = ["dark", "light"];

/**
 * The heading at the back, him at his desk over it, the two kinds of work beside him.
 * Sizes and positions are set in app/globals.css under "What I do". The live scene is drawn by
 * FieldStage into the place of .desk-frame, out of the same points as the portrait. It holds the
 * section still while they change over, and brings the text in. The still images here show where
 * it cannot run, and then the section is an ordinary one.
 *
 * The heading's first word is a line of its own on wide screens, and its last word is in red.
 */
export function WhatIDo() {
  const { heading, scene, practices } = site.whatIDo;
  const [first, ...rest] = heading.split(" ");
  const last = rest.pop();
  const style = {
    "--desk-cover": `url(${deskFiles.cover})`,
    "--desk-aspect": deskFiles.width / deskFiles.height,
  } as CSSProperties;

  return (
    <section className="what" style={style} aria-labelledby="what-i-do">
      <div className="what-pin">
        <div className="what-back">
          <h2 id="what-i-do" className="what-heading font-wide">
            <span>{first}</span>{" "}
            <span>
              {[...rest, ""].join(" ")}
              <span className="text-action">{last}</span>
            </span>
          </h2>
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
          </div>
        </div>

        <div className="what-front">
          {practices.map((practice) => (
            <article key={practice.title} className="what-practice">
              <h3 className="font-wide">{practice.title}</h3>
              <p>{practice.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
