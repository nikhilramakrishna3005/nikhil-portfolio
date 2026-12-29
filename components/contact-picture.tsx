"use client";

import { envelope } from "@/lib/contact/board";
import { usePicture } from "@/lib/canvas/use-picture";

/**
 * The picture beside "Let's talk": an envelope that opens on a card with his portrait. It is a
 * canvas, drawn by lib/contact/board.ts, and plays round by itself for as long as it is on screen.
 * There is nothing to stop it with. Where motion is not welcome it stands open.
 */
export function ContactPicture({ label }: { label: string }) {
  const canvas = usePicture(envelope);
  return (
    <div className="contact-picture">
      <canvas ref={canvas} role="img" aria-label={label} />
    </div>
  );
}
