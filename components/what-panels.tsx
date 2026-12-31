"use client";

import { useSyncExternalStore } from "react";
import type { Practice } from "@/content/site";
import { fill } from "@/lib/text";
import { signal } from "@/lib/what/signal";

type Props = {
  practices: Practice[];
  /** The name of the button that keeps a panel showing. Takes {title}. */
  keep: string;
};

/**
 * The two kinds of work, each under a line that fills while it is the one the picture shows. The
 * picture changes from one to the other by itself. Pointing at a panel, or moving to it with the
 * keyboard, holds it. Pressing it keeps it, and pressing it again lets the picture go on.
 *
 * lib/what/signal.ts sets --on on .what-pin, 0 to 1, and the stylesheet fills the lines from it.
 * Sizes and positions are set in app/globals.css under "What I do".
 */
export function WhatPanels({ practices, keep }: Props) {
  const { kept } = useSyncExternalStore(signal.subscribe, signal.snapshot, signal.snapshot);

  return (
    <div className="what-front" onPointerLeave={() => signal.point(-1)}>
      {practices.map((practice, index) => (
        <article
          key={practice.title}
          className="what-practice"
          data-index={index}
          data-kept={kept === index}
          onPointerEnter={(event) => {
            // A finger has nothing to point with: it presses.
            if (event.pointerType !== "touch") signal.point(index);
          }}
          onPointerLeave={() => signal.point(-1)}
          onFocus={() => signal.point(index)}
          onBlur={() => signal.point(-1)}
        >
          <span className="what-progress" aria-hidden="true" />
          <p className="what-meta font-label">
            <span className="what-number">{practice.number}</span>
            <span className="what-tag">{practice.tag}</span>
          </p>
          <h3 className="font-display">{practice.title}</h3>
          <p className="what-text">
            {practice.text.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </p>
          <button
            type="button"
            className="what-keep"
            aria-pressed={kept === index}
            aria-label={fill(keep, { title: practice.title })}
            onClick={() => signal.keep(index)}
          />
        </article>
      ))}
    </div>
  );
}
