import { ProofMap } from "@/components/proof-map";
import { ids, pages, site } from "@/content/site";
import { buildMap } from "@/lib/skills/map";

/**
 * Skills, as a map of what proves them. The job and the projects stand in a row of chips, each
 * with the number of skills it proves. Under them the skills are grouped by what he does with
 * them, each one a small card with links to what proves it: a project's chapter on the projects
 * page, or the job on this one. No levels. ProofMap ties the two rows together when one of them is
 * pointed at. Sizes and layouts are set in app/globals.css under "Skills".
 */
export function Skills() {
  const { heading, note, proofs, groups } = site.skills;

  return (
    <section id={ids.skills} className="skills" aria-labelledby="skills-heading">
      <div className="skills-top">
        <h2 id="skills-heading" className="skills-heading font-wide">
          {heading}
        </h2>
        <p className="skills-note">{note}</p>
      </div>

      <ProofMap map={buildMap(groups, proofs.items)} page={pages.home} copy={proofs} />
    </section>
  );
}
