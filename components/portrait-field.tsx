"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { gsap, motionOK } from "@/lib/motion";
import type { Palette } from "@/lib/particles/field";
import { loadPointCloud } from "@/lib/particles/format";
import { buildShape, pointsInView, type Erosion, type ParticleRules } from "@/lib/particles/shape";
import { expectField, supportsWebGL } from "@/lib/particles/support";
import { readColor, readTheme, subscribeToTheme, type Theme } from "@/lib/theme";

type Props = {
  /** Address of the point file. */
  points: string;
  rules: ParticleRules;
  /** Read out in place of the picture. */
  label: string;
  /** The still images, shown where the live field cannot run. */
  children: ReactNode;
};

/** Seconds for the points to gather into the portrait. */
const ASSEMBLE = 1.75;
/** The canvas is drawn at the screen's own pixel ratio, up to this. Past it the dots gain nothing. */
const MAX_RATIO = 2;
/** The canvas never holds more device pixels than this. A 6K screen at ratio 2 still fits. */
const MAX_PIXELS = 21_000_000;
/** How far the name moves against the portrait's depth shift. */
const NAME_LEAN = 0.6;
/** Room around the screen kept when cropping, so pushed points do not pop in at the edge. */
const CROP_MARGIN = 48;
/** A finger is followed from when it lands until it lifts. */
const touches = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;

function palette(theme: Theme): Palette {
  return {
    ink: readColor(theme, "--ink"),
    peak: readColor(theme, "--dot-peak"),
    // On light, lens dots shade toward that theme's ink so the eyes stay visible.
    lensInk: readColor("light", "--ink"),
    violet: readColor(theme, "--violet"),
    accent: readColor(theme, "--action"),
  };
}

/** Starts the live field. Resolves to a function that removes it again. */
async function startField(
  stage: HTMLElement,
  frame: HTMLElement,
  { points, rules, label }: Omit<Props, "children">,
  signal: AbortSignal,
  onFail: () => void,
): Promise<() => void> {
  if (!supportsWebGL()) throw new Error("WebGL 2 is not available");

  // three.js is only fetched here, so visitors who get the still image never download it.
  const [{ ParticleField }, cloud] = await Promise.all([
    import("@/lib/particles/field"),
    loadPointCloud(points, signal),
  ]);
  signal.throwIfAborted();

  const hero = stage.parentElement ?? stage;
  const shape = buildShape(cloud, rules);
  const palettes: Record<Theme, Palette> = { dark: palette("dark"), light: palette("light") };

  const canvas = document.createElement("canvas");
  canvas.className = "portrait-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  stage.append(canvas);

  // The name sits behind the head, so it shifts the other way, and less.
  const name = hero.querySelector<HTMLElement>(".hero-name");
  const field = new ParticleField(canvas, {
    onFail,
    onLean: (x, y) => {
      if (name) name.style.translate = `${(-x * NAME_LEAN).toFixed(2)}px ${(-y * NAME_LEAN).toFixed(2)}px`;
    },
  });
  // The placement the points on the GPU were last cropped for. "all" is every point, "" nothing sent yet.
  let cropped = "";

  const applyTheme = () => {
    const theme = readTheme();
    field.setTheme(palettes[theme], theme === "light");
  };

  // The composition lives in CSS. This reads where it put the portrait and follows it.
  const layout = () => {
    const view = stage.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    if (view.width === 0 || view.height === 0) return;
    const ratio = Math.min(window.devicePixelRatio, MAX_RATIO, Math.sqrt(MAX_PIXELS / (view.width * view.height)));
    field.setView(view.width, view.height, Math.round(view.width * ratio), Math.round(view.height * ratio));

    const placed = { x: box.left - view.left, y: box.top - view.top, width: box.width, height: box.height };
    const style = getComputedStyle(frame);
    const number = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
    const erosion: Erosion = {
      from: number("--erode-from"),
      to: number("--erode-to"),
      bowl: number("--erode-bowl"),
      drift: number("--erode-drift"),
    };
    field.setFrame(0, placed);
    field.setFrame(1, placed);
    field.setErosion(0, erosion);
    field.setErosion(1, erosion);

    // Where the screen crops the portrait, only the points that can be seen are drawn. They are not
    // thinned any further: the hair's tone depends on how close its dots sit, and thinning breaks it up.
    const crop =
      number("--field-crop") === 1
        ? [placed.x, placed.y, placed.width, view.width, view.height, erosion.from, erosion.to, erosion.bowl].join()
        : "all";
    if (crop !== cropped) {
      cropped = crop;
      if (crop === "all") field.setShapes(shape);
      else field.setShapes(shape, null, pointsInView(shape, placed, view, erosion, CROP_MARGIN));
    }
    field.draw();
  };

  let onScreen = true;
  const sync = () => field.setRunning(onScreen && !document.hidden);
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  });
  const sized = new ResizeObserver(layout);
  const stopTheme = subscribeToTheme(() => {
    applyTheme();
    field.draw();
  });

  // The text in front covers the whole hero, so the canvas itself never gets a pointer event. The
  // window does, wherever the pointer is: over the name, the face or the text. Each place is turned
  // into the canvas's own coordinates. Every listener is passive, so none can hold up scrolling.
  let last: { x: number; y: number; lean: boolean } | null = null;
  const place = () => {
    if (!last) return;
    const box = stage.getBoundingClientRect();
    field.pointerAt(last.x - box.left, last.y - box.top, last.lean);
  };
  const move = (event: PointerEvent) => {
    // A finger is followed through touch events, which keep coming while the page scrolls under it.
    if (event.pointerType === "touch") return;
    last = { x: event.clientX, y: event.clientY, lean: true };
    place();
  };
  const finger = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return leave();
    last = { x: touch.clientX, y: touch.clientY, lean: false };
    place();
  };
  const leave = () => {
    last = null;
    field.pointerAway();
  };

  // The points gather, and the name slips behind the head as it forms. Held until the field is ready.
  const intro = gsap
    .timeline({ paused: true })
    .to(field, { assemble: 1, duration: ASSEMBLE, ease: "none" })
    .to(hero, { "--head-cover": 1, duration: 0.7, ease: "power2.inOut" }, ASSEMBLE * 0.45);

  const stop = () => {
    intro.kill();
    hero.style.removeProperty("--head-cover");
    name?.style.removeProperty("translate");
    seen.disconnect();
    sized.disconnect();
    stopTheme();
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("scroll", place);
    for (const type of touches) window.removeEventListener(type, finger);
    document.documentElement.removeEventListener("pointerleave", leave);
    field.dispose();
    canvas.remove();
  };

  try {
    applyTheme();
    layout();
    await field.prepare();
    signal.throwIfAborted();
  } catch (error) {
    stop();
    throw error;
  }

  sized.observe(stage);
  sized.observe(frame);
  seen.observe(stage);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pointermove", move, { passive: true });
  // The page moves under a pointer that stays where it is.
  window.addEventListener("scroll", place, { passive: true });
  for (const type of touches) window.addEventListener(type, finger, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  sync();

  intro.play();

  return stop;
}

/**
 * The portrait as live particles, over the whole hero. Where motion is not welcome or WebGL
 * is missing, the still images passed as children show instead, in the same place.
 */
export function PortraitField({ points, rules, label, children }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const abort = new AbortController();
      let stop: (() => void) | undefined;
      const fallBack = () => {
        stop?.();
        stop = undefined;
        expectField(false);
      };

      if (stage.current && frame.current) {
        expectField(true);
        startField(stage.current, frame.current, { points, rules, label }, abort.signal, fallBack).then(
          (started) => {
            if (abort.signal.aborted) started();
            else stop = started;
          },
          () => {
            if (!abort.signal.aborted) expectField(false);
          },
        );
      }

      return () => {
        abort.abort();
        fallBack();
      };
    });

    return () => media.revert();
  }, [points, rules, label]);

  return (
    <div ref={stage} className="portrait-stage">
      {/* The figure blocks the glow behind it, so the light reads as coming from the back. */}
      <div className="portrait-shade" />
      <div ref={frame} className="portrait-frame">
        {children}
      </div>
    </div>
  );
}
