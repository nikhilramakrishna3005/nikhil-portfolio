import { Arrow } from "@/components/arrow";
import { Eyebrow } from "@/components/eyebrow";
import { SiteLink } from "@/components/site-link";
import { DemoPause, WorkDemo } from "@/components/work-demo";
import { ids, pages, site } from "@/content/site";
import { fill } from "@/lib/text";

/**
 * More work: three projects side by side, each with its name as a link, a line on what it does,
 * a small live demo of its idea with one button, and what it is built with. Over them the button
 * to the projects page, and under them a line on what he is building now, with the one button that
 * stops the demos. On a wide screen all of it is one screen.
 * Sizes and positions are set in app/globals.css under "More work".
 */
export function MoreWork() {
  const { eyebrow, heading, all, tiles, byline, pause, play } = site.moreWork;
  const now = site.nowBuilding;

  return (
    <section id={ids.moreWork} className="more" aria-labelledby="more-heading">
      <div className="more-sheet">
        <header className="more-head">
          <div>
            <Eyebrow text={eyebrow} />
            <h2 id="more-heading" className="page-heading font-wide">
              {heading}
            </h2>
          </div>
          <SiteLink href={all.href} page={pages.home} className="action more-all">
            <span>{all.label}</span>
            <span className="action-end">
              <Arrow className="action-arrow-right -rotate-90" />
            </span>
          </SiteLink>
        </header>

        <ul className="more-list">
          {tiles.map((tile) => (
            <li key={tile.id} className="more-item">
              <div className="more-item-head">
                <h3 className="more-name font-wide">
                  <a href={tile.link.href}>
                    {tile.name}
                    <Arrow className="-rotate-135" />
                  </a>
                </h3>
                <span className="more-number font-mono" aria-hidden="true">
                  {tile.number}
                </span>
                <p className="more-summary">{tile.summary}</p>
                {tile.award && <p className="more-award">{tile.award}</p>}
              </div>
              <WorkDemo demo={tile.demo} />
              <ul className="more-stack">
                {tile.stack.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>

        {/* A note, not a project: one line, no picture, no link. */}
        <div className="more-building">
          <p>
            <span className="more-building-label font-mono">{now.label}</span>
            <strong className="font-wide">{now.name}</strong>
            <span className="more-building-text">{now.summary}</span>
            <span className="more-building-by">{fill(byline, { role: now.role, since: now.since })}</span>
          </p>
          <DemoPause pause={pause} play={play} />
        </div>
      </div>
    </section>
  );
}
