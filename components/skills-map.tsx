"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type PointerEvent } from "react";
import { usePicture } from "@/lib/canvas/use-picture";
import { RoutesBoard } from "@/lib/skills/board";
import { listed, litIn, rowDelay, rowLit, sheetLayout, showing, tabDelay, tabLit, usedIn, type Held, type SkillMap } from "@/lib/skills/routes";
import { fill } from "@/lib/text";

type Props = {
  map: SkillMap;
  projects: { name: string; short: string; note: string }[];
  copy: {
    tabs: string;
    counted: string;
    share: string;
    usedIn: string;
    and: string;
    usedBy: { one: string; many: string };
    said: string;
  };
};

const two = (count: number) => String(count).padStart(2, "0");

/** What a tab or a skill is called in the page, so a tap anywhere can be told from a tap on one of them. */
const mark = (held: Exclude<Held, null>) => ("project" in held ? `p${held.project}` : `s${held.column}-${held.row}`);

function read(text: string | undefined): Held {
  const tab = /^p(\d+)$/.exec(text ?? "");
  if (tab) return { project: Number(tab[1]) };
  const skill = /^s(\d+)-(\d+)$/.exec(text ?? "");
  return skill ? { column: Number(skill[1]), row: Number(skill[2]) } : null;
}

/**
 * The map of skills: a row of tabs, one for the job and each project, and under it every skill in
 * columns. Nothing in it is pressed. Pointing at a tab, or moving to it with the keyboard, lights
 * the skills that project used, each as the line from the tab reaches it. Pointing at a skill
 * lights that skill alone and the tabs of the projects that used it, as its line reaches them.
 * A finger taps in place of pointing, and a tap beside them all lets go. Left alone, the map shows
 * each project in turn. The lines are a canvas, drawn by lib/skills/board.ts, which also keeps
 * what is held and whose turn it is. Everything else is the page's own text.
 *
 * Below 760px there are no columns or lines: the tabs wrap, and under them is the list of the
 * skills of the project whose turn it is. The same holds there: a held tab lists its project, and
 * a held skill stays lit in the list while the rest of it dims and its tabs light.
 *
 * The line along the foot says what is shown. What is held is also said, politely, to a screen
 * reader. The loop's turns are not, or it would speak every few seconds.
 *
 * Sizes and positions are set in app/globals.css under "Skills".
 */
export function SkillsMap({ map, projects, copy }: Props) {
  const [board] = useState(() => new RoutesBoard(map));
  const ui = useSyncExternalStore(board.subscribe, board.snapshot, board.snapshot);
  const canvas = usePicture(board);
  const root = useRef<HTMLDivElement>(null);
  const [layout] = useState(() => sheetLayout(map.columns.map((column) => column.rows.length), projects.length));
  const shown = showing(map, ui.project, ui.held);
  // "wait" until it is first seen, "still" as the page was sent, "go" once the lines have set out.
  const run = ui.run < 0 ? "wait" : ui.run === 0 ? "still" : "go";
  // Each change of what is shown starts the fills again. The stylesheet has every one of them under
  // two names, and takes them in turn by this, since a new name is what starts an animation again.
  // Nothing under the pointer is ever made anew for it: an element that goes while the pointer is
  // on it takes the news of the pointer's leaving with it.
  const beat = Math.max(ui.run, 0) % 2;

  // A finger has nothing to point with. Lifting it from a tab or a skill holds that, and lifting it anywhere else lets go.
  useEffect(() => {
    const lifted = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== "touch") return;
      const on = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sk]") : null;
      board.tap(on && root.current?.contains(on) ? read(on.dataset.sk) : null);
    };
    document.addEventListener("pointerup", lifted);
    return () => document.removeEventListener("pointerup", lifted);
  }, [board]);

  /** What makes a tab or a skill something to point at and to move to. */
  const holds = (held: Exclude<Held, null>) => ({
    tabIndex: 0,
    "data-sk": mark(held),
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== "touch") board.point(held);
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType !== "touch") board.point(null);
    },
    // Only the keyboard's focus holds. A click also focuses, and would keep hold after the pointer has gone.
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(":focus-visible")) board.focus(held);
    },
    onBlur: () => board.focus(null),
  });

  const foot =
    shown.kind === "project"
      ? {
          name: projects[shown.project].name,
          note: projects[shown.project].note,
          count: fill(copy.counted, { count: map.counts[shown.project] }),
        }
      : {
          name: map.columns[shown.column].rows[shown.row].name,
          note: fill(copy.usedIn, { projects: listed(shown.uses.map((use) => projects[use].name), copy.and) }),
          count: fill(shown.uses.length === 1 ? copy.usedBy.one : copy.usedBy.many, { count: shown.uses.length }),
        };

  return (
    <div className="sk-map" data-run={run} data-beat={beat} data-shows={shown.kind} ref={root}>
      <canvas ref={canvas} className="sk-lines" aria-hidden="true" />

      <ul className="sk-tabs" aria-label={copy.tabs}>
        {projects.map((item, index) => {
          const lit = tabLit(shown, index);
          // A skill's line takes a moment to reach its tabs. A project's own tab is where its lines begin.
          const delay = lit && shown.kind === "skill" ? tabDelay(layout, shown.column, shown.row, index) : 0;
          return (
            <li
              key={item.name}
              className="sk-tab"
              data-lit={lit}
              style={{ "--delay": `${delay.toFixed(3)}s` } as CSSProperties}
              {...holds({ project: index })}
            >
              <span className="sk-tab-fill" aria-hidden="true" />
              <span className="sk-tab-name">{item.name}</span>
              <span className="sk-tab-count font-mono" aria-hidden="true">
                {two(map.counts[index])}
              </span>
              <span className="sr-only">{fill(copy.counted, { count: map.counts[index] }).toLowerCase()}</span>
            </li>
          );
        })}
      </ul>

      <div className="sk-grid">
        {map.columns.map((column, j) => {
          const used = litIn(map, shown, j);
          return (
            <section
              key={column.title}
              className="sk-column"
              data-used={used > 0}
              data-listed={usedIn(column, ui.project) > 0}
              aria-labelledby={`sk-head-${j}`}
            >
              <div className="sk-head">
                <h3 id={`sk-head-${j}`} className="font-display">
                  {column.title}
                </h3>
                <p className="font-mono">{fill(copy.share, { used, all: column.rows.length })}</p>
              </div>
              <ul>
                {column.rows.map((row, k) => {
                  const active = rowLit(map, shown, j, k);
                  // A project's line takes a moment to reach each of its skills. A skill's own row is where its line begins.
                  const delay = active && shown.kind === "project" ? rowDelay(layout, shown.project, j, k) : 0;
                  return (
                    <li
                      key={row.name}
                      className="sk-item"
                      data-active={active}
                      data-listed={row.uses.includes(ui.project)}
                      style={{ "--delay": `${delay.toFixed(3)}s` } as CSSProperties}
                    >
                      <div className="sk-row" {...holds({ column: j, row: k })}>
                        <span className="sk-fill" aria-hidden="true" />
                        <span className="sk-name">{row.name}</span>
                        <span className="sk-uses">
                          {row.uses.map((use) => (
                            <span key={use} data-chosen={active && tabLit(shown, use)}>
                              {projects[use].short}
                            </span>
                          ))}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="sk-foot">
        <p className="sk-foot-name">{foot.name}</p>
        <p className="sk-foot-note">{foot.note}</p>
        <p className="sk-foot-count font-mono">{foot.count}</p>
      </div>
      <p className="sr-only" aria-live="polite">
        {ui.held ? fill(copy.said, { name: foot.name, note: foot.note, count: foot.count.toLowerCase() }) : ""}
      </p>
    </div>
  );
}
