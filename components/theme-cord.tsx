"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { motionOK } from "@/lib/motion";
import type { CharmPicture } from "@/lib/nav/charm";
import { SETTLED, TUG, extension, hanging, released, still, swayed, swing } from "@/lib/nav/cord";
import type { BarState } from "@/lib/nav/travel";
import { afterOpening } from "@/lib/opening";
import { defaultTheme, otherTheme, readTheme, subscribeToTheme, switchTheme } from "@/lib/theme";

type Props = {
  /** What the switch is called while each theme is on: it names the theme it changes to. */
  labels: { toLight: string; toDark: string };
  /** The charm on the cord's end: its files and its shape. */
  charm: CharmPicture;
  /** The bar's shape. When it changes, the bar carries the cord sideways and the charm sways. */
  shape: BarState;
  /** Told when the cord is taken hold of, and when it is let go. */
  onHold: (held: boolean) => void;
  /** While this is so the charm says nothing: the list of links is open under the bar, where its bubble would lie. */
  quiet: boolean;
};

/** A click that comes with letting the cord go is the same press, for this long, in ms. */
const SAME_PRESS = 450;
/**
 * The bar takes 550ms to change shape: --morph-time in app/globals.css. Until a little after that
 * the charm's sway goes on being worked out, however still it looks at the start.
 */
const CARRIED = 600;
/** A sway that has not come to rest by now, in ms, is stopped. */
const SWAY_OVER = 1500;

/**
 * The theme switch of the bar: a cord hanging from the bar's right, with the theme it changes to
 * on it, a sun on the dark theme and a moon on the light one, and a keychain charm on its end.
 * Pull the charm or the cord down and let go, tap either, or press Enter or Space, and the theme
 * changes.
 *
 * The pull moves one element with a transform and nothing else, so the cord never asks the page
 * to lay itself out again. How far it gives and how it swings back is lib/nav/cord.ts, and so is
 * the charm's sway when the bar changes shape. Held, the charm tips on its ring, which the
 * stylesheet does. Where motion is not welcome the cord still follows the hand, goes straight
 * back when let go, and the charm does not sway.
 *
 * Each time the cord changes the theme, the charm says its line: a speech bubble beside it, which
 * the stylesheet brings in, holds and takes away again, and which is read out once. Taking hold
 * of the cord again puts it away at once. It is only ever the cord that makes it speak.
 */
export function ThemeCord({ labels, charm, shape, onHold, quiet }: Props) {
  const theme = useSyncExternalStore(subscribeToTheme, readTheme, () => defaultTheme);
  const [held, setHeld] = useState(false);
  /** Which time the charm is speaking: each has a number, so the bubble starts afresh and is read out again. 0 while it is silent. */
  const [saying, setSaying] = useState(0);
  const said = useRef(0);
  const cord = useRef<HTMLButtonElement>(null);
  /** The cord below the cap, with the icon and the charm: what a pull moves. */
  const hang = useRef<HTMLSpanElement>(null);
  /** The charm on its ring: what sways. */
  const pin = useRef<HTMLSpanElement>(null);
  const art = useRef<HTMLImageElement>(null);
  /** The press that has hold of the cord: where it began, and how far down it has gone. */
  const press = useRef<{ id: number; x: number; y: number; drag: number } | null>(null);
  const frame = useRef(0);
  /** Until this time a click belongs to the press that has just let go. */
  const samePress = useRef(0);
  /** How the charm is swaying, and the shape of the bar it last swayed for. */
  const sway = useRef({ now: hanging, frame: 0, shape });

  useEffect(() => {
    const swaying = sway.current;
    // The bar is out of sight until the hero has gone. The artwork is made ready meanwhile, so it comes in with the cord and not a
    // frame after it: once the hero's opening is over, which on the home page is still well before the bar is called for.
    const cancel = afterOpening(() => {
      art.current?.decode?.().catch(() => {});
    });
    return () => {
      cancel();
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(swaying.frame);
    };
  }, []);

  /*
   * The bar has changed shape, and its edge takes the cord with it. Each frame reads how fast the
   * cord is being carried and lets the charm trail behind, swing through as the cord stops, and
   * settle. A second change before the first has settled carries on from how the charm hangs.
   */
  useEffect(() => {
    const swaying = sway.current;
    if (swaying.shape === shape) return;
    swaying.shape = shape;
    const carried = cord.current;
    const charm = pin.current;
    if (!carried || !charm || !window.matchMedia(motionOK).matches) return;
    cancelAnimationFrame(swaying.frame);
    const began = performance.now();
    let last = began;
    let x = carried.getBoundingClientRect().left;
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = Math.max(last, now);
      const next = carried.getBoundingClientRect().left;
      swaying.now = swayed(swaying.now, dt > 0 ? (next - x) / dt : 0, dt);
      x = next;
      const since = now - began;
      if ((since > CARRIED && still(swaying.now)) || since > SWAY_OVER) {
        swaying.now = hanging;
        charm.style.rotate = "";
        return;
      }
      charm.style.rotate = `${swaying.now.angle.toFixed(2)}deg`;
      swaying.frame = requestAnimationFrame(step);
    };
    swaying.frame = requestAnimationFrame(step);
  }, [shape]);

  /** Puts the charm `distance` pixels below where it rests. */
  const shift = (distance: number) => {
    if (hang.current) hang.current.style.translate = distance ? `0 ${distance.toFixed(2)}px` : "";
  };

  /** Lets the charm go from `distance` out, to swing back to rest. */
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

  /** Changes the theme, and the charm says its line. */
  const change = () => {
    switchTheme(otherTheme(readTheme()));
    if (!quiet) setSaying(++said.current);
  };

  /** A press on the cord or on the charm: both are inside the button, and it takes hold for both. */
  const onDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelAnimationFrame(frame.current);
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, drag: 0 };
    samePress.current = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    setSaying(0);
    setHeld(true);
    onHold(true);
  };

  const onMove = (event: PointerEvent<HTMLButtonElement>) => {
    const grip = press.current;
    if (!grip || event.pointerId !== grip.id) return;
    grip.drag = Math.max(0, event.clientY - grip.y);
    shift(extension(grip.drag));
  };

  /** The press ends: by letting go, or by being taken away, which never changes the theme. */
  const end = (event: PointerEvent<HTMLButtonElement>, taken: boolean) => {
    const grip = press.current;
    if (!grip || event.pointerId !== grip.id) return;
    const how = taken ? "none" : released(event.clientX - grip.x, event.clientY - grip.y);
    press.current = null;
    samePress.current = performance.now() + SAME_PRESS;
    setHeld(false);
    onHold(false);
    if (how !== "none") change();
    letGo(how === "tap" ? TUG : extension(grip.drag));
  };

  /** A key, or a click that no press of the pointer came with. Letting the cord go has already been dealt with. */
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 && performance.now() < samePress.current) return;
    change();
    letGo(TUG);
  };

  // The list of links has opened under the bar: the bubble would lie over it.
  if (quiet && saying !== 0) setSaying(0);

  return (
    <>
      <button
        ref={cord}
        type="button"
        role="switch"
        aria-checked={theme === "light"}
        aria-label={theme === "dark" ? labels.toLight : labels.toDark}
        className="site-bar-cord"
        data-held={held || undefined}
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
              <span className="site-bar-cord-icon">
                <svg className="site-bar-cord-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4.3" />
                  <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.2 2.2m11.2 11.2 2.2 2.2M4.2 19.8l2.2-2.2M17.6 6.4l2.2-2.2" />
                </svg>
                <svg className="site-bar-cord-moon" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21.4 14.2A9.9 9.9 0 0 1 9.8 2.6a9.6 9.6 0 1 0 11.6 11.6Z" />
                </svg>
              </span>
              <span className="site-bar-cord-charm">
                <span ref={pin} className="site-bar-cord-pin">
                  {/* One picture, in the files scripts/build_keychain.py makes: the browser takes the one for this screen, and the stylesheet sets how large it is drawn. */}
                  <picture>
                    <source type="image/avif" srcSet={charm.avif} sizes={charm.sizes} />
                    <img
                      ref={art}
                      className="site-bar-cord-art"
                      src={charm.src}
                      srcSet={charm.webp}
                      sizes={charm.sizes}
                      alt={charm.alt}
                      width={charm.width}
                      height={charm.height}
                      decoding="async"
                      draggable={false}
                    />
                  </picture>
                </span>
              </span>
            </span>
          </span>
        </span>
        {saying !== 0 && (
          <span
            key={saying}
            className="site-bar-bubble"
            aria-hidden="true"
            onAnimationEnd={() => setSaying((now) => (now === saying ? 0 : now))}
          >
            <span className="site-bar-bubble-body">
              <span className="site-bar-bubble-words">
                {charm.says.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </span>
              <svg className="site-bar-bubble-tail" viewBox="-2 0 11 10">
                <path d="M-2 0H0L9 5L0 10H-2Z" />
                <path d="M0 0L9 5L0 10" />
              </svg>
            </span>
          </span>
        )}
      </button>
      {/* The same words, read out once each time it speaks. The switch's own name hides what is inside it from a screen reader. */}
      <p role="status" className="sr-only">
        {saying !== 0 && <span key={saying}>{charm.says.join(" ")}</span>}
      </p>
    </>
  );
}
