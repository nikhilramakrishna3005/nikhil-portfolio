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
 * It has nothing to press. It starts the first time enough of it is in view and then loops: the
 * run plays, its last frame is held with the final counts, the picture clears and the counts go
 * back to nothing, and it plays again with the same entries. It waits while it is off screen or
 * the tab is hidden, and goes on from where it was. Where motion is not welcome it stands on its
 * finished frame.
 *
 * Sizes and positions are set in app/globals.css under "Featured project".
 */
export function SeatsDemo({ copy }: Props) {
  const [run] = useState(() => new SeatsRun());
  const ui = useSyncExternalStore(run.subscribe, run.snapshot, run.snapshot);
  const served = usePicture(run.panels[0]);
  const drawn = usePicture(run.panels[1]);

  return (
    <div className="fs-demo" data-state={ui.state}>
      <div className="fs-bar">
        <div className="fs-key">
          <p className="fs-live font-label">{copy.label}</p>
          <ul>
            <li data-kind="people">{copy.legend.people}</li>
            <li data-kind="bots">{copy.legend.bots}</li>
          </ul>
          <p className="fs-slots">{copy.legend.slots}</p>
        </div>
      </div>

      {/* The run starts once enough of this is in view. */}
      <div className="fs-panels" data-demo>
        {copy.panels.map((panel, rule) => (
          <article key={panel.name} className="fs-panel">
            <h3 className="font-display">{panel.name}</h3>
            <p className="fs-rule">{panel.rule}</p>
            <canvas ref={rule === 0 ? served : drawn} role="img" aria-label={panel.picture} />
            <p className="fs-count">
              <span data-kind="people">
                <b className="font-display">{ui.people[rule]}</b>
                {copy.kinds.people}
              </span>
              <span data-kind="bots">
                <b className="font-display">{ui.bots[rule]}</b>
                {copy.kinds.bots}
              </span>
              <span className="fs-filled font-mono">{fill(copy.filled, { count: ui.people[rule] + ui.bots[rule] })}</span>
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
