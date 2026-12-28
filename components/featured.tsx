import { Arrow } from "@/components/arrow";
import { Figures } from "@/components/figures";
import { SeatsDemo } from "@/components/seats-demo";
import { SiteLink } from "@/components/site-link";
import { ids, pages, site } from "@/content/site";

/**
 * The featured project: FairShot by name, the problem in a sentence, a small simulation of its
 * idea to try, and under it the result of the real research in a line, kept apart so the demo's
 * numbers are never taken for it. On a wide screen all of it is one screen.
 * Sizes and positions are set in app/globals.css under "Featured project".
 */
export function Featured() {
  const { label, project, problem, demo, research, code, details } = site.featured;
  const { result } = project;

  return (
    <section id={ids.featured} className="featured" aria-labelledby="featured-heading">
      <header className="featured-intro">
        <h2 id="featured-heading" className="featured-heading">
          <span className="work-label">{label}</span> <span className="featured-name font-wide">{project.name}</span>
        </h2>
        <p className="featured-problem">{problem}</p>
      </header>

      <SeatsDemo copy={demo} />

      <div className="featured-research">
        <div>
          <p className="work-label">{research}</p>
          {/* The benefit is never shown without what it cost and where it stops working. */}
          <p className="featured-result">
            <Figures text={`${result.setting}, ${result.benefit} ${result.cost} ${result.limit}`} figures={result.figures} />
          </p>
        </div>
        <ul className="featured-links">
          <li>
            <a href={code.href} className="text-link">
              {code.label}
              <Arrow className="-rotate-135" />
            </a>
          </li>
          <li>
            <SiteLink href={details.href} page={pages.home} className="text-link">
              {details.label}
              <Arrow className="-rotate-90" />
            </SiteLink>
          </li>
        </ul>
      </div>
    </section>
  );
}
