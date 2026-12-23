import type { CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { PixelPortrait } from "@/components/pixel-portrait";
import { ThemeToggle } from "@/components/theme-toggle";
import { pages, site } from "@/content/site";
import { hrefOn } from "@/lib/nav/href";
import { portraitFiles } from "@/lib/particles/manifest";
import { readPixels, stillPaths } from "@/lib/portrait/pixels";
import file from "@/lib/portrait/portrait-pixels.json";

/** The same squares as an SVG, for a browser that runs no script. */
const still = stillPaths(readPixels(file));

/**
 * Three layers: the name at the back, the portrait over it, the rest of the text in front.
 * Sizes and positions are set in app/globals.css under "Hero". The portrait is drawn in square
 * pixels by PixelPortrait, in the middle of the place .portrait-frame marks. As the page scrolls
 * FieldStage comes in at that place with the particles and carries them to the desk.
 */
export function Hero() {
  const [first, ...rest] = site.name.split(" ");
  const style = { "--portrait-top": portraitFiles.top } as CSSProperties;

  return (
    <section className="hero" style={style} aria-labelledby="name">
      <div className="hero-back">
        <h1 id="name" className="hero-name font-wide">
          <span>{first}</span>{" "}
          {rest.map((word) => (
            <span key={word}>{word} </span>
          ))}
        </h1>
      </div>

      <div className="portrait-stage">
        {/* Nothing is drawn in this one. It marks the place, and FieldStage reads it. */}
        <div className="portrait-frame" />
        <div className="portrait-pixels" style={{ "--cols": file.cols, "--rows": file.rows } as CSSProperties}>
          <PixelPortrait label={site.pixelPortrait} />
          <noscript>
            <svg
              viewBox={`0 0 ${still.width} ${still.height}`}
              role="img"
              aria-label={site.pixelPortrait}
              fill="none"
              strokeWidth={still.side}
              strokeDasharray={`${still.side} ${still.gap}`}
              shapeRendering="crispEdges"
            >
              {still.paths.map((path) => (
                <path key={path.colour} stroke={path.colour} d={path.d} />
              ))}
            </svg>
          </noscript>
        </div>
      </div>

      <div className="hero-front">
        <div className="hero-lead">
          <p className="hero-statement">
            <span className="hero-role text-muted">{site.role}.</span> {site.statement}
          </p>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
            <a href={hrefOn(pages.home, site.work.href)} className="action">
              <span>{site.work.label}</span>
              <span className="action-end">
                <Arrow className="action-arrow" />
              </span>
            </a>
            <a href={site.resume.href} className="text-link">
              {site.resume.label}{" "}
              <span className="text-[0.7em] font-medium tracking-wider text-muted">
                {site.resume.format}
              </span>
            </a>
          </div>
        </div>

        <ul className="hero-aside">
          {site.profiles.map((profile) => (
            <li key={profile.href}>
              <a href={profile.href} className="quiet-link">
                {profile.label}
                <Arrow className="-rotate-135 text-action" />
              </a>
            </li>
          ))}
          <li>
            <ThemeToggle />
          </li>
        </ul>
      </div>
    </section>
  );
}
