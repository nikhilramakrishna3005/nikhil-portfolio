import Image from "next/image";
import type { CSSProperties } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { site } from "@/content/site";
import { portraitFiles } from "@/lib/particles/manifest";
import type { Theme } from "@/lib/theme";

const themes: Theme[] = ["dark", "light"];

/** Points down. Turn it with a rotate class. */
function Arrow({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      className={`size-[0.8em] shrink-0 ${className ?? ""}`}
    >
      <path d="M8 2v11.5M3 8.75 8 13.75l5-5" />
    </svg>
  );
}

/**
 * Three layers: the name at the back, the portrait over it, the rest of the text in front.
 * Sizes and positions are set in app/globals.css under "Hero". The live portrait is drawn by
 * FieldStage into the place of .portrait-frame. The still images here show where it cannot run.
 */
export function Hero() {
  const [first, ...rest] = site.name.split(" ");
  const style = {
    "--portrait-cover": `url(${portraitFiles.cover})`,
    "--portrait-top": portraitFiles.top,
  } as CSSProperties;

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
        {/* The figure blocks the glow behind it, so the light reads as coming from the back. */}
        <div className="portrait-shade" />
        <div className="portrait-frame">
          {themes.map((theme) => (
            // Served as built. Resizing would soften the dots.
            <Image
              key={theme}
              src={portraitFiles.stills[theme]}
              alt={site.portrait}
              width={portraitFiles.width}
              height={portraitFiles.height}
              unoptimized
              fetchPriority="high"
              data-for={theme}
              className="portrait-still"
            />
          ))}
        </div>
      </div>

      <div className="hero-front">
        <div className="hero-lead">
          <p className="hero-statement">
            <span className="hero-role text-muted">{site.role}.</span> {site.statement}
          </p>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
            <a href={site.work.href} className="action">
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
