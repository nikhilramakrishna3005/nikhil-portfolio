import { Arrow } from "@/components/arrow";
import { Eyebrow } from "@/components/eyebrow";
import { SeatsDemo } from "@/components/seats-demo";
import { SiteLink } from "@/components/site-link";
import { ids, pages, site } from "@/content/site";

/**
 * The featured project: FairShot by name beside the question it asks, a live demo of its idea,
 * and under it the result of the real research with what it cost, kept apart so the demo's
 * numbers are never taken for it. On a wide screen all of it is one screen.
 * Sizes and positions are set in app/globals.css under "Featured project".
 */
export function Featured() {
  const { eyebrow, project, headline, demo, research, tradeOff, foot, code, details } = site.featured;
  const [what, field] = foot.split(" / ");

  return (
    <section id={ids.featured} className="featured" aria-labelledby="featured-heading">
      <div className="featured-sheet">
        <header className="fs-head">
          <div>
            <Eyebrow text={eyebrow} />
            <h2 id="featured-heading" className="page-heading font-wide">
              {project.name}
            </h2>
          </div>
          <p className="fs-headline font-wide">
            {headline.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </p>
        </header>

        <SeatsDemo copy={demo} />

        <div className="fs-research">
          <div className="fs-results">
            <p className="fs-research-head">
              <span className="eyebrow font-mono" data-gold>
                {research.label}
              </span>
              <span>{research.note}</span>
            </p>
            {/* The benefit is never shown without what it cost and where it stops working. */}
            <dl className="fs-metrics">
              {research.metrics.map((metric) => (
                <div key={metric.label} data-gold={metric.gold || undefined}>
                  <dd className="font-wide">{metric.value}</dd>
                  <dt>{metric.label}</dt>
                </div>
              ))}
            </dl>
          </div>
          <div className="fs-trade">
            <p className="eyebrow font-mono">{tradeOff.label}</p>
            <p className="fs-trade-cost">{tradeOff.cost}</p>
            <p className="fs-trade-limit">{tradeOff.limit}</p>
          </div>
        </div>

        <footer className="fs-foot">
          <p>
            {what} <span aria-hidden="true">/</span> {field}
          </p>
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
    </section>
  );
}
