"use client";

import { useSyncExternalStore } from "react";
import { envelope } from "@/lib/contact/board";
import { usePicture } from "@/lib/canvas/use-picture";

/**
 * The picture beside "Let's talk": an envelope that opens on a card with his portrait. It is a
 * canvas, drawn by lib/contact/board.ts, and plays for as long as it is on screen. Where motion is
 * not welcome it stands open.
 */
export function ContactPicture({ label }: { label: string }) {
  const canvas = usePicture(envelope);
  return (
    <div className="contact-picture">
      <canvas ref={canvas} role="img" aria-label={label} />
    </div>
  );
}

/** The button that stops and starts it. */
export function ContactPause({ pause, play }: { pause: string; play: string }) {
  const { paused } = useSyncExternalStore(envelope.subscribe, envelope.snapshot, envelope.snapshot);
  return (
    <button type="button" className="contact-pause" onClick={() => envelope.toggle()}>
      {paused ? play : pause}
    </button>
  );
}
