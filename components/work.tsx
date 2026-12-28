import type { CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { Figures } from "@/components/figures";
import { SiteLink } from "@/components/site-link";
import { WorkMotion } from "@/components/work-motion";
import { pages, site, type Chapter, type Project, type Screenshot, type WorkCopy } from "@/content/site";
import { fill } from "@/lib/text";
import { shotFiles } from "@/lib/work/shots";

/** How a chapter is laid out on wide screens. Each has its own, set in app/globals.css under "Projects page". */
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
        <h2 id={nameId} className="chapter-name font-wide">
          {chapter.name}
        </h2>
        <div className="chapter-intro">
          <p className="chapter-summary">{chapter.summary}</p>
          {chapter.note && (
            <p className="chapter-note">
              <Figures text={chapter.note} figures={chapter.noteFigures} />
            </p>
          )}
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
            <SiteLink href={demo.href} page={pages.projects} className="quiet-link">
              {demo.label}
              <Arrow className="-rotate-90 text-action" />
            </SiteLink>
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
 * The projects page: three projects as chapters, each with its own layout and its own address,
 * then a smaller entry and the way back home. The bar over the page leads home too. Sizes, layouts
 * and the diagram's animation are set in app/globals.css under "Projects page". WorkMotion moves
 * the chapters back and forward as the page scrolls.
 */
export function Work() {
  const copy = site.projects;
  const { more, back } = copy;
  const id = "projects";
  const moreId = more.id;

  return (
    <div id={id} className="work">
      <header className="work-top">
        <h1 className="work-heading font-wide">{copy.heading}</h1>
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
      </header>

      <div className="chapters">
        {copy.chapters.map((chapter, index) => (
          <ChapterView key={chapter.id} chapter={chapter} layout={layoutOf(chapter, index)} copy={copy} />
        ))}
      </div>

      <article id={moreId} className="work-more" aria-labelledby={`${moreId}-name`}>
        <div>
          <h2 id={`${moreId}-name`} className="work-more-name font-wide">
            {more.name}
          </h2>
          {more.note && (
            <p className="chapter-note">
              <Figures text={more.note} figures={more.noteFigures} />
            </p>
          )}
        </div>
        <p className="work-more-text">
          {more.summary} {more.detail}
        </p>
        <div className="work-more-end">
          <Stack items={more.stack} />
          <RepoLink project={more} source={copy.source} />
        </div>
      </article>

      <p className="work-foot">
        <SiteLink href={back.href} page={pages.projects} className="quiet-link work-back">
          <Arrow className="rotate-90 text-action" />
          {back.label}
        </SiteLink>
      </p>

      <WorkMotion target={id} />
    </div>
  );
}
