"use client";

import { useEffect, useRef } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";
import type { Palette } from "@/lib/particles/field";
import { loadPointCloud } from "@/lib/particles/format";
import { palette } from "@/lib/particles/palette";
import { buildShape, type Erosion, type Frame, type ParticleRules } from "@/lib/particles/shape";
import { fieldAttribute, supportsWebGL } from "@/lib/particles/support";
import { readTheme, subscribeToTheme, type Theme } from "@/lib/theme";

type Props = {
  /** Address of the portrait's point file: the one the hero draws. */
  points: string;
  rules: ParticleRules;
  /** Read out in place of the picture. */
  label: string;
};

/** The canvas is drawn at the screen's own pixel ratio, up to this. Past it the dots gain nothing. */
const MAX_RATIO = 2;
/** The field is fetched and built once the section is this near the screen, as a margin around it. */
const NEAR = "150% 0px";
/*
 * How the gathering is laid over the scroll, as heights up the screen from its top. The dots begin to
 * gather when the section's top edge has risen to FROM, and the portrait is whole when it reaches BY.
 * A page that ends before then has it whole SPARE of a screen ahead of its end.
 */
const FROM = 0.95;
const BY = 0.25;
const SPARE = 0.12;
/** The picture is smaller than the hero's, so the pointer pushes its dots less far. */
const PUSH = 0.7;
/** A finger is followed from when it lands until it lifts. */
const touches = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;

const share = (value: number, from: number, to: number) => Math.min(Math.max((value - from) / (to - from), 0), 1);

/** Starts the live portrait. Resolves to a function that removes it again. */
async function startField(
  stage: HTMLElement,
  { points, rules, label }: Props,
  signal: AbortSignal,
  onFail: () => void,
): Promise<() => void> {
  if (!supportsWebGL()) throw new Error("WebGL 2 is not available");

  // The page lays the section out. This reads where it put the portrait and draws into that place.
  const section = stage.closest<HTMLElement>(".contact");
  const frame = section?.querySelector<HTMLElement>(".contact-frame");
  if (!section || !frame) throw new Error("The page has no place for the field");

  // The engine and the points are the hero's. By now the browser holds both.
  const [{ ParticleField }, cloud] = await Promise.all([import("@/lib/particles/field"), loadPointCloud(points, signal)]);
  signal.throwIfAborted();

  const portrait = buildShape(cloud, rules);
  // In the hero a few falling dots catch the red light behind him. Nothing glows behind this one, so
  // all of its dots keep the ink's colour.
  const plain = (colours: Palette): Palette => ({ ...colours, accent: colours.ink });
  const palettes: Record<Theme, Palette> = { dark: plain(palette("dark")), light: plain(palette("light")) };

  const canvas = document.createElement("canvas");
  canvas.className = "field-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  stage.append(canvas);

  const field = new ParticleField(canvas, { onFail, push: PUSH });
  field.setShapes(portrait);

  const applyTheme = () => {
    const theme = readTheme();
    field.setTheme(palettes[theme], theme === "light");
  };

  // How far the dots have gathered follows from the scroll alone, so scrolling back scatters them again.
  const follow = () => {
    const screen = window.innerHeight;
    const top = section.getBoundingClientRect().top;
    // Where the section's top edge will be when the page can scroll no further.
    const atEnd = top - (document.documentElement.scrollHeight - screen - window.scrollY);
    const whole = Math.max(BY * screen, atEnd + SPARE * screen);
    field.assemble = share(FROM * screen - top, 0, Math.max(FROM * screen - whole, 1));
  };

  // The canvas lies over the whole section, so the dots have room to gather from. The portrait's
  // place in it, and how its lower edge breaks into loose dots, come from the stylesheet.
  const layout = () => {
    const page = section.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    if (page.width === 0 || box.height === 0) return;

    const ratio = Math.min(window.devicePixelRatio, MAX_RATIO);
    field.setView(page.width, page.height, Math.round(page.width * ratio), Math.round(page.height * ratio));

    const at: Frame = { x: box.left - page.left, y: box.top - page.top, width: box.width, height: box.height };
    const number = (property: string) => parseFloat(getComputedStyle(frame).getPropertyValue(property)) || 0;
    const erosion: Erosion = {
      from: number("--erode-from"),
      to: number("--erode-to"),
      bowl: number("--erode-bowl"),
      drift: number("--erode-drift"),
    };
    // One image: its second place is its first.
    field.setFrame(0, at);
    field.setFrame(1, at);
    field.setErosion(0, erosion);
    field.setErosion(1, erosion);
    follow();
    field.draw();
  };

  // ScrollTrigger reports the scroll in step with the smooth scrolling, once a frame at most.
  const trigger = ScrollTrigger.create({ trigger: section, start: "top bottom", end: "bottom top", onUpdate: follow, onRefresh: follow });

  let onScreen = false;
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

  // The text lies over the canvas, so the window is asked where the pointer is, as in the hero.
  let last: { x: number; y: number; lean: boolean } | null = null;
  const place = () => {
    if (!last || !onScreen) return;
    const box = stage.getBoundingClientRect();
    field.pointerAt(last.x - box.left, last.y - box.top, last.lean);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    last = { x: event.clientX, y: event.clientY, lean: true };
    place();
  };
  const leave = () => {
    last = null;
    field.pointerAway();
  };
  const finger = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return leave();
    last = { x: touch.clientX, y: touch.clientY, lean: false };
    place();
  };

  const stop = () => {
    trigger.kill();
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
    section.removeAttribute("data-live");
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

  for (const element of [section, frame]) sized.observe(element);
  seen.observe(section);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pointermove", move, { passive: true });
  // The page moves under a pointer that stays where it is.
  window.addEventListener("scroll", place, { passive: true });
  for (const type of touches) window.addEventListener(type, finger, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  // From here the still image is not needed.
  section.setAttribute("data-live", "");

  return stop;
}

/**
 * The portrait once more, smaller, at the end of the page: the hero's points drawn by the hero's
 * engine on a canvas of this section's own. They gather as the section scrolls into view.
 *
 * Nothing is fetched or built until the section is near. Where motion is not welcome or WebGL is
 * missing this draws nothing, and the still image in the section shows instead, in the same place.
 */
export function ContactField({ points, rules, label }: Props) {
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const host = stage.current;
      const section = host?.closest<HTMLElement>(".contact");
      if (!host || !section) return;

      const abort = new AbortController();
      let stop: (() => void) | undefined;
      // The still image takes over: it is in the section all along, and only hidden while this draws.
      const fallBack = () => {
        stop?.();
        stop = undefined;
        if (!abort.signal.aborted) section.setAttribute("data-still", "");
      };

      const near = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          near.disconnect();
          // Where the hero has already fallen back to its still, so does this.
          if (document.documentElement.getAttribute(fieldAttribute) !== "live") return;
          startField(host, { points, rules, label }, abort.signal, fallBack).then(
            (started) => {
              if (abort.signal.aborted) started();
              else stop = started;
            },
            fallBack,
          );
        },
        { rootMargin: NEAR },
      );
      near.observe(section);

      return () => {
        near.disconnect();
        abort.abort();
        stop?.();
        section.removeAttribute("data-still");
      };
    });

    return () => media.revert();
  }, [points, rules, label]);

  return <div ref={stage} className="contact-field" />;
}
