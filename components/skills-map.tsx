"use client";

import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePicture } from "@/lib/canvas/use-picture";
import { RoutesBoard } from "@/lib/skills/board";
import { nextProject, rowDelay, sheetLayout, usedIn, type SkillMap } from "@/lib/skills/routes";
import { fill } from "@/lib/text";

type Props = {
  map: SkillMap;
  projects: { name: string; short: string; note: string }[];
  copy: { tabs: string; counted: string; share: string };
};

/** From this width the skills stand in columns with lines drawn to them. Below it they are a list. */
const COLUMNS = "(min-width: 900px)";

function watchColumns(change: () => void) {
  const media = window.matchMedia(COLUMNS);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

const two = (count: number) => String(count).padStart(2, "0");

/**
 * The map of skills: a row of tabs, one for the job and each project, and under it every skill in
 * columns. Choosing a tab lights the skills that project used, each as the line from the tab
 * reaches it. The lines are a canvas, drawn by lib/skills/board.ts. Everything else is the page's
 * own text and buttons.
 *
 * Pressing a skill goes to the next project that used it. Below 900px there are no columns or
 * lines: the tabs wrap, and under them is the list of the chosen project's skills, which are then
 * plain text.
 *
 * Sizes and positions are set in app/globals.css under "Skills".
 */
export function SkillsMap({ map, projects, copy }: Props) {
  const [board] = useState(() => new RoutesBoard(map));
  const ui = useSyncExternalStore(board.subscribe, board.snapshot, board.snapshot);
  const columns = useSyncExternalStore(
    watchColumns,
    () => window.matchMedia(COLUMNS).matches,
    () => true,
  );
  const canvas = usePicture(board);
  const [layout] = useState(() => sheetLayout(map.columns.map((column) => column.rows.length), projects.length));
  const { project } = ui;
  const chosen = projects[project];
  // "wait" until it is first seen, "still" as the page was sent, "go" once a selection has set the lines off.
  const run = ui.run < 0 ? "wait" : ui.run === 0 ? "still" : "go";

  return (
    <div className="sk-map" data-run={run}>
      <canvas ref={canvas} className="sk-lines" aria-hidden="true" />

      <nav className="sk-tabs" aria-label={copy.tabs}>
        {projects.map((item, index) => (
          <button key={item.name} type="button" className="sk-tab" aria-pressed={index === project} onClick={() => board.select(index)}>
            <span>{item.name}</span>
            <span className="sk-tab-count font-mono" aria-hidden="true">
              {two(map.counts[index])}
            </span>
            <span className="sr-only">{fill(copy.counted, { count: map.counts[index] }).toLowerCase()}</span>
          </button>
        ))}
      </nav>

      <div className="sk-grid">
        {map.columns.map((column, j) => {
          const used = usedIn(column, project);
          return (
            <section key={column.title} className="sk-column" data-used={used > 0} aria-labelledby={`sk-head-${j}`}>
              <div className="sk-head">
                <h3 id={`sk-head-${j}`} className="font-wide">
                  {column.title}
                </h3>
                <p className="font-mono">{fill(copy.share, { used, all: column.rows.length })}</p>
              </div>
              <ul>
                {column.rows.map((row, k) => {
                  const active = row.uses.includes(project);
                  const style = { "--delay": `${rowDelay(layout, project, j, k).toFixed(3)}s` } as CSSProperties;
                  // Made anew at each selection, so the row fills again as the line reaches it. The row itself stays, and keeps the focus.
                  const body = (
                    <>
                      <span key={`fill-${ui.run}`} className="sk-fill" aria-hidden="true" />
                      <span key={`name-${ui.run}`} className="sk-name">
                        {row.name}
                      </span>
                      <span key={`uses-${ui.run}`} className="sk-uses">
                        {row.uses.map((use) => (
                          <span key={use} data-chosen={use === project}>
                            {projects[use].short}
                          </span>
                        ))}
                      </span>
                    </>
                  );
                  return (
                    <li key={row.name} className="sk-item" data-active={active} style={active ? style : undefined}>
                      {columns ? (
                        <button
                          type="button"
                          className="sk-row"
                          aria-current={active ? "true" : undefined}
                          onClick={() => board.select(nextProject(row.uses, project))}
                        >
                          {body}
                        </button>
                      ) : (
                        <div className="sk-row">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="sk-foot" aria-live="polite">
        <p className="sk-foot-name">{chosen.name}</p>
        <p className="sk-foot-note">{chosen.note}</p>
        <p className="sk-foot-count font-mono">{fill(copy.counted, { count: map.counts[project] })}</p>
      </div>
    </div>
  );
}
