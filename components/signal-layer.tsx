"use client";

import { usePicture } from "@/lib/canvas/use-picture";
import { signal } from "@/lib/what/signal";

type Props = {
  /** What the monitor's screen says while each panel is on, in the panels' order. */
  screens: string[];
};

/**
 * What is drawn over the desk scene in "What I do": the monitor's light, its screen and the lines
 * to the panel that is on. lib/what/signal.ts draws it. FieldStage puts this inside the particle
 * field's stage, so it lies over the dots and is held still with them.
 *
 * The two labels on the screen are text, leaning as the screen leans. The picture is for the eye
 * only: the panels say the same in words, so all of this is hidden from a screen reader.
 */
export function SignalLayer({ screens }: Props) {
  const canvas = usePicture(signal);

  return (
    <div className="signal" aria-hidden="true">
      <canvas ref={canvas} />
      <div className="signal-screen font-mono">
        {screens.map((screen, index) => (
          <span key={screen} data-for={index}>
            {screen}
          </span>
        ))}
      </div>
    </div>
  );
}
