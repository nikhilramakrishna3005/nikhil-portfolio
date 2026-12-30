"use client";

import { useState, useSyncExternalStore } from "react";
import type { SeatsCopy } from "@/content/site";
import { usePicture } from "@/lib/canvas/use-picture";
import { SeatsRun } from "@/lib/seats/board";
import { fill } from "@/lib/text";

type Props = { copy: SeatsCopy };

/**
 * The FairShot demo: the same two hundred entries, a fifth of them bots, for forty slots under
 * first come, first served on the left and under a random draw on the right. The two pictures are
 * canvases, drawn by lib/seats/board.ts from the simulation in lib/seats/simulate.ts. Every word
 * and number around them is the page's own text.
 *
 * It starts the first time enough of it is in view and plays once. Pause holds it and Play goes
 * on, the same button says Done once it is over, and Replay starts it again with the same entries.
 * A run the visitor started is read out when it ends. Where motion is not welcome it stands on its
 * finished frame.
 *
 * Sizes and positions are set in app/globals.css under "Featured project".
 */
export function SeatsDemo({ copy }: Props) {
  const [run] = useState(() => new SeatsRun());
  const ui = useSyncExternalStore(run.subscribe, run.snapshot, run.snapshot);
  const served = usePicture(run.panels[0]);
  const drawn = usePicture(run.panels[1]);
  const done = ui.state === "done";

  return (
    <div className="fs-demo" data-state={ui.state}>
      <div className="fs-bar">
        <div className="fs-key">
          <p className="fs-live font-mono">{copy.label}</p>
          <ul>
            <li data-kind="people">{copy.legend.people}</li>
            <li data-kind="bots">{copy.legend.bots}</li>
          </ul>
          <p className="fs-slots">{copy.legend.slots}</p>
        </div>
        <div className="fs-controls">
          <button type="button" disabled={done} onClick={() => run.toggle()}>
            {done ? copy.done : ui.state === "paused" ? copy.play : copy.pause}
          </button>
          <button type="button" className="fs-replay" onClick={() => run.replay()}>
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
              <path d="M13.3 8a5.3 5.3 0 1 1-1.7-3.9M13.4 1.9v2.6h-2.6" />
            </svg>
            {copy.replay}
          </button>
        </div>
      </div>

      {/* The run starts once enough of this is in view. */}
      <div className="fs-panels" data-demo>
        {copy.panels.map((panel, rule) => (
          <article key={panel.name} className="fs-panel">
            <h3 className="font-wide">{panel.name}</h3>
            <p className="fs-rule">{panel.rule}</p>
            <canvas ref={rule === 0 ? served : drawn} role="img" aria-label={panel.picture} />
            <p className="fs-count">
              <span data-kind="people">
                <b className="font-wide">{ui.people[rule]}</b>
                {copy.kinds.people}
              </span>
              <span data-kind="bots">
                <b className="font-wide">{ui.bots[rule]}</b>
                {copy.kinds.bots}
              </span>
              <span className="fs-filled font-mono">{fill(copy.filled, { count: ui.people[rule] + ui.bots[rule] })}</span>
            </p>
          </article>
        ))}
      </div>

      <output className="sr-only" aria-live="polite">
        {ui.report &&
          copy.panels
            .map((panel, rule) => fill(copy.report, { rule: panel.name, people: ui.people[rule], bots: ui.bots[rule] }))
            .join(" ")}
      </output>
    </div>
  );
}
