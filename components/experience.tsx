import { Eyebrow } from "@/components/eyebrow";
import { QueryRuntime } from "@/components/query-runtime";
import { ids, site } from "@/content/site";

/**
 * Experience: one job at length, with three counts from it and one change shown as a picture,
 * then the two internships and the two degrees in a few lines each. On a wide screen all of it is
 * one screen. Sizes and layouts are set in app/globals.css under "Experience".
 */
export function Experience() {
  const { eyebrow, heading, main, earlier, education } = site.experience;
  const nameId = `${main.id}-name`;

  return (
    <section id={ids.experience} className="experience" aria-labelledby="experience-heading" data-stop>
      <div className="xp-sheet">
        <header className="xp-head">
          <Eyebrow text={eyebrow} />
          <h2 id="experience-heading" className="page-heading font-display">
            {heading}
          </h2>
        </header>

        <article id={main.id} className="xp-job" aria-labelledby={nameId}>
          <header className="xp-job-head">
            <h3 id={nameId} className="xp-company">
              {main.company}
            </h3>
            <p className="xp-role">
              <span className="xp-title">{main.title}</span>
              <span className="xp-terms">
                <span>{main.location}</span>
                <span aria-hidden="true">/</span>
                <span>{main.period}</span>
              </span>
            </p>
          </header>

          <div className="xp-systems">
            <p className="xp-label font-label">{main.systems.label}</p>
            <dl>
              {main.systems.stats.map((stat) => (
                <div key={stat.unit}>
                  <dt>
                    <strong>{stat.value}</strong> {stat.unit}
                  </dt>
                  <dd>{stat.text}</dd>
                </div>
              ))}
            </dl>
          </div>

          <QueryRuntime copy={main.query} />
        </article>

        <div className="xp-records">
          <section className="xp-earlier" aria-labelledby="earlier-label">
            <h3 id="earlier-label" className="eyebrow font-label">
              {earlier.label}
            </h3>
            <ul>
              {earlier.roles.map((role) => (
                <li key={`${role.company} ${role.period}`} className="xp-record">
                  <p className="xp-record-name">
                    {role.company} <span aria-hidden="true">·</span> {role.title}
                  </p>
                  <p className="xp-record-when">{role.period}</p>
                  {role.summary && <p className="xp-record-text">{role.summary}</p>}
                </li>
              ))}
            </ul>
          </section>

          <section className="xp-education" aria-labelledby="education-label">
            <h3 id="education-label" className="eyebrow font-label">
              {education.label}
            </h3>
            <ul>
              {education.degrees.map((degree) => (
                <li key={degree.degree} className="xp-record">
                  <p className="xp-record-name">{degree.degree}</p>
                  <p className="xp-record-when">{degree.date}</p>
                  <p className="xp-record-text">{degree.school}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </section>
  );
}
