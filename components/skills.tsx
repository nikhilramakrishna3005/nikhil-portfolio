import { Eyebrow } from "@/components/eyebrow";
import { SkillsMap } from "@/components/skills-map";
import { ids, site } from "@/content/site";
import { buildMap } from "@/lib/skills/routes";

/**
 * Skills, by where they were used. The job and the projects stand in a row of tabs, each with the
 * number of skills it used. Under them the skills are grouped by what he does with them. Choosing
 * a tab lights that project's skills and draws lines to them. No levels.
 * Sizes and layouts are set in app/globals.css under "Skills".
 */
export function Skills() {
  const { eyebrow, heading, note, tabs, projects, counted, share, groups } = site.skills;
  const map = buildMap(
    groups,
    projects.map((project) => project.link),
  );

  return (
    <section id={ids.skills} className="skills" aria-labelledby="skills-heading">
      <div className="sk-sheet">
        <header className="sk-top">
          <div>
            <Eyebrow text={eyebrow} />
            <h2 id="skills-heading" className="page-heading font-wide">
              {heading}
            </h2>
          </div>
          <p className="sk-note">{note}</p>
        </header>

        <SkillsMap
          map={map}
          projects={projects.map((project) => ({ name: project.link.label, short: project.short, note: project.note }))}
          copy={{ tabs, counted, share }}
        />
      </div>
    </section>
  );
}
