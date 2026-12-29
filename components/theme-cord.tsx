"use client";

import { useEffect, useRef, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { motionOK } from "@/lib/motion";
import { SETTLED, TUG, extension, released, swing } from "@/lib/nav/cord";
import { defaultTheme, otherTheme, readTheme, subscribeToTheme, switchTheme } from "@/lib/theme";

type Props = {
  /** What the switch is called while each theme is on: it names the theme it changes to. */
  labels: { toLight: string; toDark: string };
  /** Told when the cord is taken hold of, and when it is let go. */
  onHold: (held: boolean) => void;
};

/** A click that comes with letting the cord go is the same press, for this long, in ms. */
const SAME_PRESS = 450;

/**
 * The theme switch of the bar: a cord with a ball on its end, hanging from the bar's right. Pull
 * it down and let go, tap it, or press Enter or Space on it, and the theme changes. The ball shows
 * the theme it changes to: a sun on the dark theme, a moon on the light one.
 *
 * The pull moves one element with a transform and nothing else, so the cord never asks the page
 * to lay itself out again. How far it gives and how it swings back is lib/nav/cord.ts. Where
 * motion is not welcome the cord still follows the hand, and goes straight back when let go.
 */
export function ThemeCord({ labels, onHold }: Props) {
  const theme = useSyncExternalStore(subscribeToTheme, readTheme, () => defaultTheme);
  /** The cord below the cap, and the ball: what a pull moves. */
  const hang = useRef<HTMLSpanElement>(null);
  /** The press that has hold of the cord: where it began, and how far down it has gone. */
  const press = useRef<{ id: number; x: number; y: number; drag: number } | null>(null);
  const frame = useRef(0);
  /** Until this time a click belongs to the press that has just let go. */
  const samePress = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /** Puts the ball `distance` pixels below where it rests. */
  const shift = (distance: number) => {
    if (hang.current) hang.current.style.translate = distance ? `0 ${distance.toFixed(2)}px` : "";
  };

  /** Lets the ball go from `distance` out, to swing back to rest. */
  const letGo = (distance: number) => {
    cancelAnimationFrame(frame.current);
    if (!window.matchMedia(motionOK).matches) {
      shift(0);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      shift(swing(distance, t));
      if (t < SETTLED) frame.current = requestAnimationFrame(step);
    };
    shift(distance);
    frame.current = requestAnimationFrame(step);
  };

  const change = () => switchTheme(otherTheme(readTheme()));

  const onDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelAnimationFrame(frame.current);
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, drag: 0 };
    samePress.current = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    onHold(true);
  };

  const onMove = (event: PointerEvent<HTMLButtonElement>) => {
    const held = press.current;
    if (!held || event.pointerId !== held.id) return;
    held.drag = Math.max(0, event.clientY - held.y);
    shift(extension(held.drag));
  };

  /** The press ends: by letting go, or by being taken away, which never changes the theme. */
  const end = (event: PointerEvent<HTMLButtonElement>, taken: boolean) => {
    const held = press.current;
    if (!held || event.pointerId !== held.id) return;
    const how = taken ? "none" : released(event.clientX - held.x, event.clientY - held.y);
    press.current = null;
    samePress.current = performance.now() + SAME_PRESS;
    onHold(false);
    if (how !== "none") change();
    letGo(how === "tap" ? TUG : extension(held.drag));
  };

  /** A key, or a click that no press of the pointer came with. Letting the cord go has already been dealt with. */
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 && performance.now() < samePress.current) return;
    change();
    letGo(TUG);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === "light"}
      aria-label={theme === "dark" ? labels.toLight : labels.toDark}
      className="site-bar-cord"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(event) => end(event, false)}
      onPointerCancel={(event) => end(event, true)}
      onLostPointerCapture={(event) => end(event, true)}
      onClick={onClick}
    >
      <span className="site-bar-cord-run" aria-hidden="true">
        <span className="site-bar-cord-rest">
          <span ref={hang} className="site-bar-cord-hang">
            <span className="site-bar-cord-line" />
            <span className="site-bar-cord-ball">
              <svg className="site-bar-cord-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="4.3" />
                <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.2 2.2m11.2 11.2 2.2 2.2M4.2 19.8l2.2-2.2M17.6 6.4l2.2-2.2" />
              </svg>
              <svg className="site-bar-cord-moon" viewBox="0 0 24 24" fill="currentColor">
                <path d="M21.4 14.2A9.9 9.9 0 0 1 9.8 2.6a9.6 9.6 0 1 0 11.6 11.6Z" />
              </svg>
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}
