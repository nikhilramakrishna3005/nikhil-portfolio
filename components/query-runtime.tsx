"use client";

import { useState, useSyncExternalStore } from "react";
import type { QueryCopy } from "@/content/site";
import { usePicture } from "@/lib/canvas/use-picture";
import { QueryBoard } from "@/lib/query/board";
import { MINUTES } from "@/lib/query/runtime";

type Props = { copy: QueryCopy };

/**
 * One SQL query before and after it was rewritten: two rows of dots that fill along one scale of
 * minutes, the slower in fifteen and the faster in half that. The picture is a canvas, drawn by
 * lib/query/board.ts. The times and every label are the page's own text, set over it.
 *
 * It plays once when it is first seen and stops. The button pauses it, then offers to play it
 * again. The slider under the rows moves it by hand, with a pointer or the arrow keys. Where
 * motion is not welcome it stands finished.
 *
 * Sizes and positions are set in app/globals.css under "Experience".
 */
export function QueryRuntime({ copy }: Props) {
  const [board] = useState(() => new QueryBoard());
  const ui = useSyncExternalStore(board.subscribe, board.snapshot, board.snapshot);
  const canvas = usePicture(board);

  return (
    <div className="query">
      <p className="xp-label query-label font-mono">
        {copy.label.split(" / ").map((part, index) => (
          <span key={part}>
            {index > 0 && <span aria-hidden="true">/</span>}
            {part}
          </span>
        ))}
      </p>
      {/* The change in a line, for a screen too narrow to read it off the picture. */}
      <div className="query-summary">
        <p className="eyebrow font-mono" data-gold>
          {copy.summary.label}
        </p>
        <p className="query-change font-wide">
          {copy.before.value} <span aria-hidden="true">→</span> <em>{copy.after.value}</em>
        </p>
        <p>{copy.summary.text}</p>
      </div>

      <div className="query-picture">
        <canvas ref={canvas} role="img" aria-label={copy.picture} />
        <p className="query-row" data-row="before">
          <span>{copy.before.label}</span>
          <strong>{copy.before.value}</strong>
        </p>
        <p className="query-row" data-row="after">
          <span>{copy.after.label}</span>
          <strong>{copy.after.value}</strong>
        </p>
        <p className="query-less">{copy.less}</p>
        <ol className="query-scale font-mono" aria-hidden="true">
          {copy.scale.map((mark) => (
            <li key={mark}>{mark}</li>
          ))}
        </ol>
      </div>

      <input
        type="range"
        className="query-slider"
        min={0}
        max={MINUTES}
        step={0.01}
        defaultValue={0}
        aria-label={copy.slider}
        onInput={(event) => board.scrub(Number(event.currentTarget.value))}
      />
      <button type="button" className="query-button font-mono" data-state={ui.state} onClick={() => board.press()}>
        <svg aria-hidden="true" viewBox="0 0 12 14">
          {ui.state === "pause" ? <path d="M0 1h3v12H0zM6 1h3v12H6z" /> : <path d="M0 0l11 7L0 14z" />}
        </svg>
        {copy[ui.state]}
      </button>
    </div>
  );
}
