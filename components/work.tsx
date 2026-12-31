import type { CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { Figures } from "@/components/figures";
import { NowBuilding } from "@/components/now-building";
import { SiteLink } from "@/components/site-link";
import { WorkMotion } from "@/components/work-motion";
import { pages, site, type Chapter, type Project, type Screenshot, type WorkCopy } from "@/content/site";
import { fill } from "@/lib/text";
import { shotFiles } from "@/lib/work/shots";

/** The side of a wide screen a chapter's screenshot stands on. They alternate down the page. */
type Side = "left" | "right";

const sideOf = (index: number): Side => (index % 2 === 0 ? "left" : "right");

/** The outline a screenshot is shown in: a browser window, or a phone for one taken at a phone's size. */
type Frame = "browser" | "phone";

const frameOf = (shot: Screenshot): Frame => (shot.phone ? "phone" : "browser");

/**
 * How wide each frame shows its screenshot, so the browser can pick a file before it has laid the
 * page out. These follow the widths set in globals.css and only have to be roughly right.
 */
const sizes: Record<Frame, string> = {
  browser: "(min-width: 1100px) 60vw, (min-width: 640px) calc(100vw - 4.75rem), calc(100vw - 3.125rem)",
  phone: "(min-width: 640px) 18.75rem, 55vw",
};

/**
 * A real screenshot, whole, served as built: WebP at several widths, fetched only as it nears the
 * screen. The files are already the right sizes, so next/image has nothing to add. The page's
 * `first` is on the screen as it opens, and the largest thing there: it is fetched at once.
 */
function Shot({ shot, first = false }: { shot: Screenshot; first?: boolean }) {
  const files = shotFiles(shot.file);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={files.src}
      srcSet={files.srcSet}
      sizes={sizes[frameOf(shot)]}
      width={files.width}
      height={files.height}
      alt={shot.alt}
      loading={first ? "eager" : "lazy"}
      fetchPriority={first ? "high" : undefined}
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
 * One project at length: its name and what it is, one real screenshot, the problem and the hardest
 * decision in a box each, the stack, where to see it, and the path of one request, which opens on
 * demand. On a wide screen the screenshot stands on `side` and the rest beside it.
 */
function ChapterView({ chapter, side, copy, first }: { chapter: Chapter; side: Side; copy: WorkCopy; first: boolean }) {
  const { id, live, demo, path } = chapter;
  const nameId = `${id}-name`;
  const { width, height } = shotFiles(chapter.shot.file);

  return (
    // --shape is the screenshot's width over its height. Its frame is sized by it to fit the screen.
    <article
      id={id}
      className="chapter"
      data-side={side}
      data-frame={frameOf(chapter.shot)}
      aria-labelledby={nameId}
      style={{ "--shape": (width / height).toFixed(4) } as CSSProperties}
    >
      <header className="chapter-head">
        <h2 id={nameId} className="chapter-name font-display">
          {chapter.name}
        </h2>
        <p className="chapter-summary">{chapter.summary}</p>
        {chapter.note && (
          <p className="chapter-note">
            <Figures text={chapter.note} figures={chapter.noteFigures} />
          </p>
        )}
      </header>

      <figure className="chapter-figure">
        <div className="chapter-shot">
          <Shot shot={chapter.shot} first={first} />
        </div>
        <figcaption>{chapter.shot.caption}</figcaption>
      </figure>

      <dl className="chapter-facts">
        <div className="panel">
          <dt>{copy.labels.problem}</dt>
          <dd>{chapter.problem}</dd>
        </div>
        <div className="panel">
          <dt>{copy.labels.decision}</dt>
          <dd>{chapter.decision}</dd>
        </div>
        <div className="chapter-stack">
          <dt>{copy.labels.stack}</dt>
          <dd>
            <Stack items={chapter.stack} />
          </dd>
        </div>
      </dl>

      {/* The one place to try it leads, with the red underline. The code follows, quieter. */}
      <ul className="chapter-links">
        {live && (
          <li>
            {/* Its words are an address, so they are set as written, in the text face. */}
            <a href={live.href} className="text-link as-written">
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
        {demo && (
          <li>
            <SiteLink href={demo.href} page={pages.projects} className={live ? "quiet-link" : "text-link"}>
              {demo.label}
              <Arrow className={live ? "-rotate-90 text-action" : "-rotate-90"} />
            </SiteLink>
          </li>
        )}
        <li>
          <RepoLink project={chapter} source={copy.source} />
        </li>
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
 * The projects page, in the home page's terms: its margins, its heading gap, its labels and its
 * boxes. The heading with the list of projects, then three projects as chapters, each at an
 * address of its own and each one screen on a wide display, the screenshot on alternate sides.
 * Then a smaller entry in one row, what he is building now, and the way back home. Sizes, the grid
 * and the diagram's animation are set in app/globals.css under "Projects page". WorkMotion moves
 * the chapters back and forward as the page scrolls.
 */
export function Work() {
  const copy = site.projects;
  const { more, back } = copy;
  const id = "projects";
  const moreId = more.id;
  // The squarest of the screenshots shown in a window. It is the tallest for its width, so on a
  // short screen it sets how wide the chapters' wider column can be.
  const squarest = Math.min(
    ...copy.chapters
      .filter((chapter) => frameOf(chapter.shot) === "browser")
      .map((chapter) => shotFiles(chapter.shot.file))
      .map(({ width, height }) => width / height),
  );

  return (
    <div id={id} className="work" style={{ "--squarest": squarest.toFixed(4) } as CSSProperties}>
      <header className="work-top">
        <h1 className="work-heading font-display">{copy.heading}</h1>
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
          <ChapterView key={chapter.id} chapter={chapter} side={sideOf(index)} copy={copy} first={index === 0} />
        ))}
      </div>

      {/* No picture: its repository holds no screenshot, and one is never drawn in its place. */}
      <article id={moreId} className="work-more" aria-labelledby={`${moreId}-name`}>
        <header className="work-more-head">
          <h2 id={`${moreId}-name`} className="work-more-name font-display">
            {more.name}
          </h2>
          <p className="chapter-summary">{more.summary}</p>
        </header>
        {more.note && (
          <p className="work-more-result">
            <Figures text={more.note} figures={more.noteFigures} />
          </p>
        )}
        <p className="work-more-text">{more.detail}</p>
        <div className="work-more-end">
          <p className="work-label">{copy.labels.stack}</p>
          <Stack items={more.stack} />
          <RepoLink project={more} source={copy.source} />
        </div>
      </article>

      <NowBuilding />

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
