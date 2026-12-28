import { Figures } from "@/components/figures";
import { QueryRace } from "@/components/query-race";
import { ids, site } from "@/content/site";

/**
 * Experience: one job at length, with one change from it shown as a comparison, then the two
 * internships and the two degrees in a few lines each. Sizes and layouts are set in
 * app/globals.css under "Experience".
 */
export function Experience() {
  const { heading, main, earlier, education } = site.experience;
  const nameId = `${main.id}-name`;

  return (
    <section id={ids.experience} className="experience" aria-labelledby="experience-heading">
      <h2 id="experience-heading" className="experience-heading font-wide">
        {heading}
      </h2>

      <article id={main.id} className="job" aria-labelledby={nameId}>
        <header className="job-head">
          <h3 id={nameId} className="job-name font-wide">
            {main.company}
          </h3>
          <ul className="work-stack job-terms">
            <li>{main.title}</li>
            <li>{main.location}</li>
            <li>{main.period}</li>
          </ul>
        </header>

        <dl className="job-facts">
          {main.facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>
                <Figures text={fact.text} figures={fact.figures} />
              </dd>
            </div>
          ))}
        </dl>

        <QueryRace query={main.query} />
      </article>

      <div className="records">
        <section className="record-group" aria-labelledby="earlier-label">
          <h3 id="earlier-label" className="work-label">
            {earlier.label}
          </h3>
          <ul>
            {earlier.roles.map((role) => (
              <li key={`${role.company} ${role.period}`} className="record">
                <p className="record-name">
                  {role.title}, {role.company}
                </p>
                <p className="record-when">{role.period}</p>
                {role.summary && <p className="record-text">{role.summary}</p>}
              </li>
            ))}
          </ul>
        </section>

        <section className="record-group" aria-labelledby="education-label">
          <h3 id="education-label" className="work-label">
            {education.label}
          </h3>
          <ul>
            {education.degrees.map((degree) => (
              <li key={degree.degree} className="record">
                <p className="record-name">{degree.degree}</p>
                <p className="record-when">{degree.date}</p>
                <p className="record-text">{degree.school}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}
