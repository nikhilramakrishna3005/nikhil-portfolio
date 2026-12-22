import { Arrow } from "@/components/arrow";
import { SeatsDemo } from "@/components/seats-demo";
import { ids, site } from "@/content/site";

/**
 * "Who gets the last seats?": the problem in a sentence, a small simulation to try, and under it
 * the result of the real research, kept apart so the demo's numbers are never taken for it.
 * Sizes and positions are set in app/globals.css under "Who gets the last seats?".
 */
export function LastSeats() {
  const { heading, problem, research, ...copy } = site.lastSeats;
  const { result, repo } = research.project;

  return (
    <section className="seats" aria-labelledby={ids.seats}>
      <div className="seats-intro">
        <h2 id={ids.seats} className="seats-heading font-wide">
          {heading}
        </h2>
        <p className="seats-problem">{problem}</p>
      </div>

      <SeatsDemo copy={copy} />

      <div className="seats-research">
        <p className="seats-label">{research.label}</p>
        <div>
          {/* The benefit is never shown without what it cost and where it stops working. */}
          <p>
            {result.setting}, {result.benefit} {result.cost} {result.limit}
          </p>
          <a href={repo.href} className="quiet-link">
            {repo.label} {research.source}
            <Arrow className="-rotate-135 text-action" />
          </a>
        </div>
      </div>
    </section>
  );
}
