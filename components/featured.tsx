import { Fragment } from "react";
import { Arrow } from "@/components/arrow";
import { Eyebrow } from "@/components/eyebrow";
import { SeatsDemo } from "@/components/seats-demo";
import { SiteLink } from "@/components/site-link";
import { ids, pages, site, type Change } from "@/content/site";
import { splitFigures } from "@/lib/text";

/**
 * A result from the research: what was measured, the figure it went from and the one it went to,
 * and a sentence under them. FairShot's own figures are in gold where `gold` says so.
 */
function Result({ change, gold, to }: { change: Change; gold?: boolean; to: string }) {
  return (
    <div className="fs-result" data-gold={gold || undefined}>
      <Eyebrow text={change.label} gold={gold} />
      <p className="fs-change font-display">
        <span>{change.title}</span>
        <span className="fs-change-figures">
          {change.from}
          <Arrow className="-rotate-90" />
          <span className="sr-only">{to}</span>
          <em>{change.to}</em>
        </span>
      </p>
      <p className="fs-result-text">
        {splitFigures(change.text, change.figures).map((piece, index) =>
          piece.figure ? <strong key={index}>{piece.text}</strong> : <Fragment key={index}>{piece.text}</Fragment>,
        )}
      </p>
    </div>
  );
}

/**
 * The featured project: FairShot by name beside the question it asks, a live demo of its idea
 * under two rules side by side, and under it the result of the real research with what it cost,
 * kept apart so the demo's numbers are never taken for it. How to read the two is there to be
 * opened. On a tablet or wider all of it is one screen.
 * Sizes and positions are set in app/globals.css under "Featured project".
 */
export function Featured() {
  const { eyebrow, project, headline, intro, stack, demo, research, tradeOff, read, code, details } = site.featured;

  return (
    <section id={ids.featured} className="featured" aria-labelledby="featured-heading" data-stop>
      <div className="featured-sheet">
        <header className="fs-head">
          <div>
            <Eyebrow text={eyebrow} />
            <h2 id="featured-heading" className="page-heading font-display">
              {project.name}
            </h2>
          </div>
          <div>
            <p className="fs-headline font-display">{headline}</p>
            <p className="fs-intro">{intro}</p>
            <ul className="fs-stack">
              {stack.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </header>

        <SeatsDemo copy={demo} />

        {/* The benefit is never shown without what it cost and where it stops working. */}
        <div className="fs-research">
          <Result change={research} gold to={read.to} />
          <Result change={tradeOff} to={read.to} />
        </div>

        <div className="fs-last">
          <details className="fs-read">
            <summary>
              {read.summary}
              <Arrow />
            </summary>
            {read.text.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </details>
          <footer className="fs-foot">
            <ul>
              <li>
                <a href={code.href}>
                  {code.label}
                  <Arrow className="-rotate-135" />
                </a>
              </li>
              <li>
                <SiteLink href={details.href} page={pages.home}>
                  {details.label}
                  <Arrow className="-rotate-90" />
                </SiteLink>
              </li>
            </ul>
          </footer>
        </div>
      </div>
    </section>
  );
}
