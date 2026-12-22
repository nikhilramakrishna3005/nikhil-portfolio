import { ids, site } from "@/content/site";

/**
 * Skills, grouped by what he does with them. Each one is followed by links to the project or the
 * job on this page that proves it. No levels, no logos. Sizes and layouts are set in
 * app/globals.css under "Skills".
 */
export function Skills() {
  const { heading, note, groups } = site.skills;

  return (
    <section id={ids.skills} className="skills" aria-labelledby="skills-heading">
      <div className="skills-top">
        <h2 id="skills-heading" className="skills-heading font-wide">
          {heading}
        </h2>
        <p className="skills-note">{note}</p>
      </div>

      {groups.map((group, index) => (
        <section key={group.title} className="skill-group" aria-labelledby={`skills-${index}`}>
          <h3 id={`skills-${index}`} className="skill-verb font-wide">
            {group.title}
          </h3>
          <dl className="skill-list">
            {group.skills.map((skill) => (
              <div key={skill.name} className="skill">
                <dt>{skill.name}</dt>
                {skill.proof.map((proof) => (
                  <dd key={proof.href}>
                    <a href={proof.href} className="proof-link">
                      {proof.label}
                    </a>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </section>
      ))}
    </section>
  );
}
