import type { CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { WorkMotion } from "@/components/work-motion";
import { site, type Chapter, type Project, type Screenshot, type WorkCopy } from "@/content/site";
import { fill } from "@/lib/text";
import { shotFiles } from "@/lib/work/shots";

/** How a chapter is laid out on wide screens. Each has its own, set in app/globals.css under "Work". */
type Layout = "picture-first" | "text-first" | "phone";

/**
 * How wide each layout shows its screenshot, so the browser can pick a file before it has laid the
 * page out. These follow the widths set in globals.css and only have to be roughly right.
 */
const sizes: Record<Layout, string> = {
  "picture-first": "(min-width: 1100px) 64vw, 90vw",
  "text-first": "(min-width: 1100px) 61vw, 90vw",
  phone: "(min-width: 640px) 20rem, 72vw",
};

const layoutOf = (chapter: Chapter, index: number): Layout =>
  chapter.shot.phone ? "phone" : index % 2 === 0 ? "picture-first" : "text-first";

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/**
 * A real screenshot, whole, served as built: WebP at several widths, fetched only as it nears the
 * screen. The files are already the right sizes, so next/image has nothing to add.
 */
function Shot({ shot, layout }: { shot: Screenshot; layout: Layout }) {
  const files = shotFiles(shot.file);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={files.src}
      srcSet={files.srcSet}
      sizes={sizes[layout]}
      width={files.width}
      height={files.height}
      alt={shot.alt}
      loading="lazy"
      decoding="async"
    />
  );
}

function Stack({ items }: { items: string[] }) {
  return (
    <ul className="work-stack">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function RepoLink({ project, source }: { project: Project; source: string }) {
  return (
    <a href={project.repo.href} className="quiet-link">
      {project.repo.label} {source}
      <Arrow className="-rotate-135 text-action" />
    </a>
  );
}

/**
 * One project at length: what it is, one real screenshot, the problem, the hardest decision, the
 * stack, where to see it, and the path of one request, which opens on demand.
 */
function ChapterView({ chapter, layout, copy }: { chapter: Chapter; layout: Layout; copy: WorkCopy }) {
  const { id, live, demo, path } = chapter;
  const nameId = `${id}-name`;
  const { width, height } = shotFiles(chapter.shot.file);

  return (
    // --shape is the screenshot's width over its height. A wide layout sizes its picture by it.
    <article
      id={id}
      className="chapter"
      data-layout={layout}
      aria-labelledby={nameId}
      style={{ "--shape": (width / height).toFixed(4) } as CSSProperties}
    >
      <header className="chapter-head">
        <h3 id={nameId} className="chapter-name font-wide">
          {chapter.name}
        </h3>
        <div className="chapter-intro">
          <p className="chapter-summary">{chapter.summary}</p>
          {chapter.note && <p className="chapter-note">{chapter.note}</p>}
        </div>
      </header>

      <figure className="chapter-figure">
        <div className="chapter-shot" data-phone={chapter.shot.phone}>
          <Shot shot={chapter.shot} layout={layout} />
        </div>
        <figcaption>{chapter.shot.caption}</figcaption>
      </figure>

      <dl className="chapter-facts">
        <div>
          <dt>{copy.labels.problem}</dt>
          <dd>{chapter.problem}</dd>
        </div>
        <div>
          <dt>{copy.labels.decision}</dt>
          <dd>{chapter.decision}</dd>
        </div>
        <div>
          <dt>{copy.labels.stack}</dt>
          <dd>
            <Stack items={chapter.stack} />
          </dd>
        </div>
      </dl>

      <ul className="chapter-links">
        {live && (
          <li>
            <a href={live.href} className="text-link">
              {live.label}
              <Arrow className="-rotate-135" />
            </a>
            {live.note && (
              <p className="chapter-access">
                {live.note}{" "}
                {live.access && (
                  <a href={live.access.href} className="inline-link">
                    {live.access.label}
                  </a>
                )}
              </p>
            )}
          </li>
        )}
        <li>
          <RepoLink project={chapter} source={copy.source} />
        </li>
        {demo && (
          <li>
            <a href={demo.href} className="quiet-link">
              {demo.label}
              <Arrow className="rotate-180 text-action" />
            </a>
          </li>
        )}
      </ul>

      {/* Closed, the diagram is still in the page for search and for readers. Opening it plays it once. */}
      <details className="how">
        <summary>
          <span className="how-mark">
            <Arrow className="how-arrow" />
          </span>
          {copy.how}
        </summary>
        <div className="how-body" style={{ "--stops": path.length } as CSSProperties}>
          <ol className="path" aria-label={fill(copy.path, { name: chapter.name })}>
            {path.map((stop, index) => (
              <li key={stop.name} style={{ "--at": index } as CSSProperties}>
                <p className="path-name">{stop.name}</p>
                <p className="path-text">{stop.text}</p>
              </li>
            ))}
          </ol>
          <p className="path-after">{chapter.after}</p>
        </div>
      </details>
    </article>
  );
}

/**
 * Work: three projects as chapters, each with its own layout, then a smaller entry, then a short
 * note on what he is building now. Sizes, layouts and the diagram's animation are set in
 * app/globals.css under "Work". WorkMotion moves the chapters back and forward as the page scrolls.
 */
export function Work() {
  const copy = site.projects;
  const { more } = copy;
  const now = site.nowBuilding;
  // The hero's button leads here.
  const id = site.work.href.slice(1);
  const moreId = slug(more.name);

  return (
    <section id={id} className="work" aria-labelledby="work-heading">
      <div className="work-top">
        <h2 id="work-heading" className="work-heading font-wide">
          {copy.heading}
        </h2>
        <nav aria-label={copy.index}>
          <ul className="work-index">
            {[...copy.chapters.map((chapter) => ({ id: chapter.id, name: chapter.name })), { id: moreId, name: more.name }].map(
              (entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className="quiet-link">
                    {entry.name}
                  </a>
                </li>
              ),
            )}
          </ul>
        </nav>
      </div>

      <div className="chapters">
        {copy.chapters.map((chapter, index) => (
          <ChapterView key={chapter.id} chapter={chapter} layout={layoutOf(chapter, index)} copy={copy} />
        ))}
      </div>

      <article id={moreId} className="work-more" aria-labelledby={`${moreId}-name`}>
        <div>
          <h3 id={`${moreId}-name`} className="work-more-name font-wide">
            {more.name}
          </h3>
          {more.note && <p className="chapter-note">{more.note}</p>}
        </div>
        <p className="work-more-text">
          {more.summary} {more.detail}
        </p>
        <div className="work-more-end">
          <Stack items={more.stack} />
          <RepoLink project={more} source={copy.source} />
        </div>
      </article>

      {/* A note, not a project: no screenshot, no links. */}
      <div className="work-now">
        <h3 className="work-label">{now.label}</h3>
        <p>
          <strong className="font-wide">{now.name}</strong> {now.summary}{" "}
          <span>{fill(now.byline, { role: now.role, since: now.since })}</span>
        </p>
      </div>

      <WorkMotion target={id} />
    </section>
  );
}
