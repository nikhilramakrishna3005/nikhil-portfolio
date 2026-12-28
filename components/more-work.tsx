import { Arrow } from "@/components/arrow";
import { Figures } from "@/components/figures";
import { SiteLink } from "@/components/site-link";
import { TileScene } from "@/components/tile-scene";
import { ids, pages, site } from "@/content/site";
import { fill } from "@/lib/text";

/**
 * More work: three projects as tiles side by side, each a link to its chapter on the projects
 * page, with a small animation of its own idea. Then the button to that page, and a line on what
 * he is building now. On a wide screen all of it is one screen.
 * Sizes and positions are set in app/globals.css under "More work".
 */
export function MoreWork() {
  const { heading, all, tiles } = site.moreWork;
  const now = site.nowBuilding;

  return (
    <section id={ids.moreWork} className="more" aria-labelledby="more-heading">
      <h2 id="more-heading" className="more-heading font-wide">
        {heading}
      </h2>

      <ul className="tiles">
        {tiles.map((tile) => {
          const nameId = `tile-${tile.id}`;
          return (
            <li key={tile.id} className="tile" data-scene={tile.scene.kind}>
              {/* The whole tile is the link. Its name is the link's name, and the rest describes it. */}
              <SiteLink href={tile.href} page={pages.home} className="tile-link" aria-labelledby={nameId} aria-describedby={`${nameId}-summary`}>
                <h3 id={nameId} className="tile-name font-wide">
                  {tile.name}
                  <Arrow className="tile-arrow -rotate-90" />
                </h3>
                <p id={`${nameId}-summary`} className="tile-summary">
                  <Figures text={tile.summary} figures={tile.figures} />
                </p>
                <TileScene scene={tile.scene} />
                <ul className="work-stack tile-stack">
                  {tile.stack.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </SiteLink>
            </li>
          );
        })}
      </ul>

      <SiteLink href={all.href} page={pages.home} className="action more-all">
        <span>{all.label}</span>
        <span className="action-end">
          <Arrow className="action-arrow-right -rotate-90" />
        </span>
      </SiteLink>

      {/* A note, not a project: one line, no picture, no link. */}
      <p className="more-now">
        <span className="work-label">{now.label}</span>
        <span>
          <strong className="font-wide">{now.name}</strong> {now.summary}{" "}
          <span className="more-now-by">{fill(now.byline, { role: now.role, since: now.since })}</span>
        </span>
      </p>
    </section>
  );
}
