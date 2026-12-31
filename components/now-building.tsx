import { site } from "@/content/site";
import { fill } from "@/lib/text";

/**
 * What he is building now, as a note under a line: not a project and not a job. One line, no
 * picture, no link. It closes "More work" on the home page and the projects page, and is the same
 * on both. Its look is set in app/globals.css on .more-now.
 */
export function NowBuilding() {
  const now = site.nowBuilding;

  return (
    <p className="more-now">
      <span className="work-label">{now.label}</span>
      <span>
        <strong className="font-display">{now.name}</strong> {now.summary}{" "}
        <span className="more-now-by">{fill(now.byline, { role: now.role, since: now.since })}</span>
      </span>
    </p>
  );
}
