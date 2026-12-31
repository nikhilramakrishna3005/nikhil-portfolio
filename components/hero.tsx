import type { CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { ParticleFlow } from "@/components/particle-flow";
import { PixelPortrait } from "@/components/pixel-portrait";
import { pixelGrid, PixelStill } from "@/components/pixel-still";
import { ThemeToggle } from "@/components/theme-toggle";
import { pages, site } from "@/content/site";
import { hrefOn } from "@/lib/nav/href";
import { collarEnd, hairStart } from "@/lib/portrait/picture";
import { ROLE_PLACE, ROLE_SCALE } from "@/lib/portrait/role";

/** The two shapes of his role: on one line, and one word over the other. The stylesheet shows one: the line, but for a narrow band of widths. */
const shapes = ["line", "stack"] as const;

/**
 * The portrait's grid, where his hair starts and his collar ends on it, and the place of the role's two shapes in
 * cells, with that cell against the portrait's: for the stylesheet to lay the hero out by.
 */
const heroGrid = {
  ...pixelGrid,
  "--hair-row": hairStart,
  "--collar-end": collarEnd,
  "--role-scale": ROLE_SCALE,
  "--line-cols": ROLE_PLACE.line.cols,
  "--line-rows": ROLE_PLACE.line.rows,
  "--stack-cols": ROLE_PLACE.stack.cols,
  "--stack-rows": ROLE_PLACE.stack.rows,
} as CSSProperties;

/**
 * Four layers: the name at the back, the portrait over it, the particle flow over that, and the
 * rest of the text in front. Sizes and positions are set in app/globals.css under "Hero". The
 * portrait is drawn in square pixels by PixelPortrait, in the middle of .portrait-pixels: as the
 * page loads its squares fly in from the left and it comes together. ParticleFlow draws them on
 * their way, and from then on the vortex that runs into the portrait, the ribbon that leaves it and
 * the comet on the divider at the foot. As the page scrolls the flow fades, and FieldStage takes
 * the squares over where they are and carries them to the desk.
 *
 * Under his collar his role is drawn in the same kind of squares, in red: bold lettering of its
 * own, in cells much smaller than the portrait's, in the middle of a place the stylesheet lays
 * out. Its words are in the page as text for screen readers and search; the squares are hidden
 * from them. Under the role is the tagline on a line of its own, then
 * the divider, then the row of actions and links. On a phone it is laid out from the top of the
 * screen down, the name first and the portrait right under it, and the two actions are quiet
 * outlined buttons on a row over the links.
 */
export function Hero() {
  const [first, ...rest] = site.name.split(" ");

  return (
    <section className="hero" aria-labelledby="name" style={heroGrid} data-stop>
      <div className="hero-back">
        <h1 id="name" className="hero-name font-display">
          <span>{first}</span>{" "}
          {rest.map((word) => (
            <span key={word}>{word} </span>
          ))}
        </h1>
      </div>

      <div className="portrait-stage">
        <div className="portrait-pixels">
          <PixelPortrait label={site.pixelPortrait} intro="assemble" />
          {/* The same squares as an SVG, for a browser that runs no script. */}
          <PixelStill label={site.pixelPortrait} />
        </div>
        <p className="hero-role">
          <span className="sr-only">{site.role}</span>
          {shapes.map((shape) => (
            <span key={shape} className="role-pixels" data-shape={shape} aria-hidden="true">
              <PixelPortrait picture={`role-${shape}`} intro="none" pointer="scaled" />
              <PixelStill picture={`role-${shape}`} />
            </span>
          ))}
        </p>
      </div>

      {/* Drawn over the portrait and under the text. It is decoration: nothing in it is said aloud. */}
      <ParticleFlow />

      <div className="hero-front">
        <p className="hero-tagline">
          {site.statement.map((sentence, i) => (
            <span key={sentence}>
              {i > 0 && " "}
              <span className="hero-sentence">{sentence}</span>
            </span>
          ))}
        </p>

        {/* The divider: a hairline the stylesheet places. ParticleFlow finds it and runs its comet along it. */}
        <div className="hero-rule" aria-hidden="true">
          <span />
        </div>

        <div className="hero-actions">
          <a href={hrefOn(pages.home, site.work.href)} className="action">
            <span>{site.work.label}</span>
            <span className="action-end">
              <Arrow className="action-arrow" />
            </span>
          </a>
          <a href={site.resume.href} className="text-link">
            {site.resume.label}{" "}
            <span className="text-[0.7em] font-medium tracking-wider text-muted">{site.resume.format}</span>
          </a>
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
