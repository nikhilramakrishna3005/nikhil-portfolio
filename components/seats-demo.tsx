"use client";

import { useState, useSyncExternalStore } from "react";
import type { SeatsCopy } from "@/content/site";
import { usePicture } from "@/lib/canvas/use-picture";
import { SeatsBoard } from "@/lib/seats/board";
import { SLOTS, type Mode } from "@/lib/seats/simulate";
import { fill } from "@/lib/text";

type Props = { copy: SeatsCopy };

const modes: Mode[] = [0, 1];
const percent = (count: number) => `${((count / SLOTS) * 100).toFixed(1)}%`;

/** A line whose slashes are spaced wide and not read out, as in "200 applicants / 40 slots". */
function Slashed({ text }: { text: string }) {
  return text.split(" / ").map((part, index) => (
    <span key={part}>
      {index > 0 && <span aria-hidden="true"> / </span>}
      {part}
    </span>
  ));
}

/**
 * The FairShot demo: two hundred applicants and forty slots, under first come, first served or a
 * random draw. The picture is a canvas, drawn by lib/seats/board.ts from the simulation in
 * lib/seats/simulate.ts. Every word and number around it is the page's own text.
 *
 * Left alone it plays one rule and then the other. The two rule buttons, Replay and Pause are the
 * visitor's: once one is pressed the demo stays on the chosen rule, and each finished run is read
 * out. Where motion is not welcome it waits, paused at the start, for Play.
 *
 * Sizes and positions are set in app/globals.css under "Featured project".
 */
export function SeatsDemo({ copy }: Props) {
  const [board] = useState(() => new SeatsBoard());
  const ui = useSyncExternalStore(board.subscribe, board.snapshot, board.snapshot);
  const canvas = usePicture(board);
  const filled = ui.people + ui.bots;
  const status = ui.step === "full" ? copy.status.full : copy.status[ui.step][ui.mode];
  const kinds = [
    { kind: "people", name: copy.kinds.people, count: ui.people },
    { kind: "bots", name: copy.kinds.bots, count: ui.bots },
  ];

  return (
    <div className="fs-demo" data-paused={ui.paused}>
      <div className="fs-live">
        <div className="fs-live-head">
          <p className="fs-live-label font-mono">{copy.label}</p>
          <p className="fs-live-note">
            <Slashed text={copy.note} />
          </p>
          <ul className="fs-legend">
            {kinds.map(({ kind, name }) => (
              <li key={kind} data-kind={kind}>
                {name}
              </li>
            ))}
          </ul>
        </div>
        <div className="fs-stage" data-open={ui.open}>
          <div className="fs-picture">
            <canvas ref={canvas} role="img" aria-label={copy.picture} />
            <ul className="fs-zones font-mono" aria-hidden="true">
              {Object.entries(copy.zones).map(([zone, name]) => (
                <li key={zone} data-zone={zone}>
                  {name}
                </li>
              ))}
            </ul>
          </div>
          {/* Where the crowd stood, once it has gone to the queue. */}
          <div className="fs-run" data-shown={ui.open}>
            <p className="fs-label font-mono">{copy.run.label}</p>
            <p className="fs-run-title font-wide">{copy.run.title}</p>
            <dl>
              {kinds.map(({ kind, name, count }) => (
                <div key={kind} data-kind={kind}>
                  <dt>{name}</dt>
                  <dd className="font-wide">{percent(count)}</dd>
                  <span className="fs-run-bar" aria-hidden="true">
                    <span style={{ width: percent(count) }} />
                  </span>
                </div>
              ))}
            </dl>
            <p className="fs-run-crowd">
              <Slashed text={copy.run.crowd} />
            </p>
          </div>
        </div>
        <div className="fs-status">
          <p>{status}</p>
          <p className="fs-status-count font-mono">{fill(copy.count, { count: filled })}</p>
        </div>
      </div>

      <div className="fs-side">
        <p className="fs-label font-mono" id="fs-rule">
          {copy.rule}
        </p>
        <div className="fs-toggle" role="group" aria-labelledby="fs-rule" data-mode={ui.mode}>
          {modes.map((mode) => (
            <button key={mode} type="button" aria-pressed={ui.mode === mode} onClick={() => board.choose(mode)}>
              {copy.modes[mode].name}
            </button>
          ))}
        </div>
        <p className="fs-rule-text">{copy.modes[ui.mode].rule}</p>
        <div className="fs-filled">
          <p className="fs-label font-mono">{copy.filled}</p>
          <dl className="fs-counts">
            {kinds.map(({ kind, name, count }) => (
              <div key={kind} data-kind={kind}>
                <dd className="font-wide">{count}</dd>
                <dt>{name}</dt>
              </div>
            ))}
          </dl>
          {/* One mark for each slot, in the order they fill, in the colour of who took it. */}
          <div className="fs-bar" aria-hidden="true">
            {Array.from({ length: SLOTS }, (_, slot) => (
              <i key={slot} data-kind={slot < filled ? (board.botAt(slot) ? "bots" : "people") : undefined} />
            ))}
          </div>
        </div>
        <div className="fs-actions">
          <button type="button" className="fs-replay" onClick={() => board.replay()}>
            {copy.replay}
          </button>
          <button type="button" onClick={() => board.toggle()}>
            {ui.paused ? copy.play : copy.pause}
          </button>
        </div>
      </div>

      <output className="sr-only" aria-live="polite">
        {ui.report && fill(copy.report, { rule: copy.modes[ui.report.mode].name, people: ui.report.people, bots: ui.report.bots })}
      </output>
    </div>
  );
}
