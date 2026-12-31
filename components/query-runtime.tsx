"use client";

import { useState } from "react";
import type { QueryCopy } from "@/content/site";
import { usePicture } from "@/lib/canvas/use-picture";
import { QueryBoard } from "@/lib/query/board";

type Props = { copy: QueryCopy };

/**
 * One SQL query before and after it was rewritten: two rows of dots that fill along one scale of
 * minutes, the slower in fifteen and the faster in half that. The picture is a canvas, drawn by
 * lib/query/board.ts. The times and every label are the page's own text, set over it.
 *
 * It runs by itself and has nothing to press: the rows fill, the faster stops at its time, what
 * it saved comes in, the finished picture is held, then it fades and begins again. Where motion is
 * not welcome it stands finished.
 *
 * Sizes and positions are set in app/globals.css under "Experience".
 */
export function QueryRuntime({ copy }: Props) {
  const [board] = useState(() => new QueryBoard());
  const canvas = usePicture(board);

  return (
    <div className="query">
      <p className="xp-label query-label font-label">
        {copy.label.split(" / ").map((part, index) => (
          <span key={part}>
            {index > 0 && <span aria-hidden="true">/</span>}
            {part}
          </span>
        ))}
      </p>
      {/* The change in a line, for a screen too narrow to read it off the picture. */}
      <div className="query-summary">
        <p className="eyebrow font-label" data-gold>
          {copy.summary.label}
        </p>
        <p className="query-change font-display">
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
    </div>
  );
}
