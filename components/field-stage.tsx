"use client";

import { useEffect, useRef } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";
import type { Palette } from "@/lib/particles/field";
import { loadPointCloud } from "@/lib/particles/format";
import { arrange, pairPoints } from "@/lib/particles/pairing";
import { deskLevels, sceneLife } from "@/lib/particles/scene";
import { buildShape, noErosion, pointsInView, type Erosion, type Frame, type ParticleRules } from "@/lib/particles/shape";
import { expectField, supportsWebGL } from "@/lib/particles/support";
import { readColor, readTheme, subscribeToTheme, type Theme } from "@/lib/theme";

type Props = {
  /** Addresses of the two point files: the portrait, and the desk scene it turns into. */
  points: { portrait: string; desk: string };
  rules: ParticleRules;
  /** Read out in place of each picture. */
  labels: { portrait: string; desk: string };
};

/** Seconds for the points to gather into the portrait. */
const ASSEMBLE = 1.75;
/** The canvas is drawn at the screen's own pixel ratio, up to this. Past it the dots gain nothing. */
const MAX_RATIO = 2;
/** The canvas never holds more device pixels than this. It is two screens tall, so large screens get a lower ratio. */
const MAX_PIXELS = 21_000_000;
/** How far the name moves against the portrait's depth shift. */
const NAME_LEAN = 0.6;
/** Room around the screen kept when cropping, so pushed points do not pop in at the edge. */
const CROP_MARGIN = 48;
/** A finger is followed from when it lands until it lifts. */
const touches = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;

/*
 * How the change from the portrait to the desk is laid over the scroll. The first screen of scroll
 * brings the section up, and it is then held still for a while.
 */
/** The portrait has shrunk onto his head at the desk when this much of the first screen has gone by. */
const SHRUNK = 0.96;
/** The desk scene is whole this far into the hold. */
const FORMED = 0.48;
/** The portrait has landed this far into the time the scene takes to form. pairing.ts times the rest from it. */
const LANDED = 0.3;
/** Where the heading lies in the portrait's way it waits, and comes in over this part of the first screen. */
const HEADING_FROM = 0.8;
/** The name has faded by this share of the first screen, and the outline it hides behind by this. */
const NAME_GONE = 0.3;
const OUTLINE_GONE = 0.16;
/** The scene's own outline and the light on its floor come in over this last part of the change. */
const SCENE_FROM = 0.8;
/** How far into the hold the first text comes in, how far apart the texts are, and how long each takes. */
const TEXT_FROM = 0.5;
const TEXT_APART = 0.2;
const TEXT_TAKES = 0.13;

const share = (value: number, from: number, to: number) => Math.min(Math.max((value - from) / (to - from), 0), 1);
const eased = (t: number) => t * t * (3 - 2 * t);

function palette(theme: Theme): Palette {
  return {
    ink: readColor(theme, "--ink"),
    peak: readColor(theme, "--dot-peak"),
    // On light, lens dots shade toward that theme's ink so the eyes stay visible.
    lensInk: readColor("light", "--ink"),
    violet: readColor(theme, "--violet"),
    accent: readColor(theme, "--action"),
    screen: readColor(theme, "--screen-light"),
  };
}

/** Starts the live field. Resolves to a function that removes it again. */
async function startField(
  stage: HTMLElement,
  { points, rules, labels }: Props,
  signal: AbortSignal,
  onFail: () => void,
): Promise<() => void> {
  if (!supportsWebGL()) throw new Error("WebGL 2 is not available");

  // The page lays the pieces out. This finds them, reads where they are and draws into those places.
  const opening = stage.closest<HTMLElement>(".opening");
  const find = (selector: string) => opening?.querySelector<HTMLElement>(selector) ?? null;
  const hero = find(".hero");
  const portraitFrame = find(".portrait-frame");
  const what = find(".what");
  const pin = find(".what-pin");
  const deskFrame = find(".desk-frame");
  if (!opening || !hero || !portraitFrame || !what || !pin || !deskFrame) throw new Error("The page has no place for the field");
  const name = find(".hero-name");
  const front = find(".hero-front");
  const texts = Array.from(what.querySelectorAll<HTMLElement>(".what-practice"));

  // three.js is only fetched here, so visitors who get the still images never download it.
  const [{ ParticleField }, portraitCloud, deskCloud] = await Promise.all([
    import("@/lib/particles/field"),
    loadPointCloud(points.portrait, signal),
    loadPointCloud(points.desk, signal),
  ]);
  signal.throwIfAborted();

  // Every point of the portrait becomes one point of the desk scene. Which one is worked out once.
  const portrait = buildShape(portraitCloud, rules);
  const seated = buildShape(deskCloud, rules, deskLevels);
  seated.life = sceneLife(seated, rules.groups);
  const desk = arrange(seated, pairPoints(portrait, seated, rules.groups));
  const palettes: Record<Theme, Palette> = { dark: palette("dark"), light: palette("light") };

  const canvas = document.createElement("canvas");
  canvas.className = "field-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", labels.portrait);
  stage.append(canvas);

  // The name sits behind the head, so it shifts the other way, and less.
  const field = new ParticleField(canvas, {
    onFail,
    onLean: (x, y) => {
      if (name) name.style.translate = `${(-x * NAME_LEAN).toFixed(2)}px ${(-y * NAME_LEAN).toFixed(2)}px`;
    },
  });
  // The placement the points on the GPU were last cropped for. "all" is every point, "" nothing sent yet.
  let cropped = "";
  // Where the hero starts on the page, the scroll from there to where the section is held still, and
  // how long it is held.
  let top = 0;
  let lead = 1;
  let hold = 1;
  // 1 where the hero's text lies in the portrait's way and fades with its outline.
  let yields = 0;
  let showing = labels.portrait;

  const applyTheme = () => {
    const theme = readTheme();
    field.setTheme(palettes[theme], theme === "light");
  };

  // Everything that follows the scroll, worked out from how far the page has been scrolled. Nothing
  // here remembers anything, so scrolling back undoes it exactly.
  const follow = () => {
    const scrolled = Math.max(window.scrollY - top, 0);
    const progress = share(scrolled, 0, lead + FORMED * hold);
    field.progress = progress;

    // The name goes as the portrait leaves, and before it the outline of the head it was hidden behind.
    const away = share(scrolled, 0, OUTLINE_GONE * lead);
    hero.style.setProperty("--away", away.toFixed(3));
    hero.style.setProperty("--leaving", share(scrolled, 0, NAME_GONE * lead).toFixed(3));
    // Text that has faded out of the portrait's way cannot be clicked by accident.
    if (front) front.style.pointerEvents = away * yields === 1 ? "none" : "";
    what.style.setProperty("--arrived", eased(share(scrolled, HEADING_FROM * lead, SHRUNK * lead)).toFixed(3));
    what.style.setProperty("--scene", eased(share(progress, SCENE_FROM, 1)).toFixed(3));
    texts.forEach((text, index) => {
      const from = (TEXT_FROM + index * TEXT_APART) * hold;
      text.style.setProperty("--shown", eased(share(scrolled - lead, from, from + TEXT_TAKES * hold)).toFixed(3));
    });

    const label = progress < 0.5 ? labels.portrait : labels.desk;
    if (label !== showing) {
      showing = label;
      canvas.setAttribute("aria-label", label);
    }
  };

  // The composition lives in CSS. This reads where it put the two pictures and follows it. The canvas
  // lies over the hero and the first screen of the section and scrolls with them, so the points only
  // ever need placing against the page, never against the scroll.
  const layout = () => {
    const page = opening.getBoundingClientRect();
    const section = what.getBoundingClientRect();
    const held = pin.getBoundingClientRect();
    const first = portraitFrame.getBoundingClientRect();
    const second = deskFrame.getBoundingClientRect();
    if (page.width === 0 || first.height === 0 || second.height === 0) return;

    top = page.top + window.scrollY;
    lead = Math.max(section.top - page.top, 1);
    hold = Math.max(section.height - held.height, 1);
    opening.style.setProperty("--lead", `${lead}px`);
    opening.style.setProperty("--held", `${held.height}px`);

    const view = { width: page.width, height: lead + held.height };
    const ratio = Math.min(window.devicePixelRatio, MAX_RATIO, Math.sqrt(MAX_PIXELS / (view.width * view.height)));
    field.setView(view.width, view.height, Math.round(view.width * ratio), Math.round(view.height * ratio));

    const portraitAt: Frame = { x: first.left - page.left, y: first.top - page.top, width: first.width, height: first.height };
    // Where the desk sits inside the part that is held still, wherever that part is just now.
    const deskAt: Frame = {
      x: section.left - page.left + second.left - held.left,
      y: lead + second.top - held.top,
      width: second.width,
      height: second.height,
    };
    const number = (element: HTMLElement, property: string) =>
      parseFloat(getComputedStyle(element).getPropertyValue(property)) || 0;
    const erosion: Erosion = {
      from: number(portraitFrame, "--erode-from"),
      to: number(portraitFrame, "--erode-to"),
      bowl: number(portraitFrame, "--erode-bowl"),
      drift: number(portraitFrame, "--erode-drift"),
    };
    const cut = { from: number(deskFrame, "--cut-from"), to: number(deskFrame, "--cut-to") };
    yields = number(hero, "--front-yields");
    // Where the screen crops a picture, only the points that can be seen in one or the other are drawn.
    // They are not thinned any further: the hair's tone depends on how close its dots sit.
    const close = number(portraitFrame, "--field-crop") === 1;
    field.setFrame(0, portraitAt);
    field.setFrame(1, deskAt);
    // A close crop of the portrait ends where its dots have fallen away. Those points are still needed
    // for the desk, so they are kept but not drawn until they leave for it.
    field.setErosion(0, erosion, close);
    field.setCut(1, cut.from, cut.to);

    const whole = lead + FORMED * hold;
    const shrunk = (SHRUNK * lead) / whole;
    field.setPace(shrunk, Math.max((shrunk - LANDED) / (1 - LANDED), 0));

    const crop =
      close
        ? [...Object.values(portraitAt), ...Object.values(deskAt), view.width, view.height, ...Object.values(erosion), cut.to].join()
        : "all";
    if (crop !== cropped) {
      cropped = crop;
      const seen =
        crop === "all"
          ? undefined
          : pointsInView(
              [
                { shape: portrait, frame: portraitAt, erosion, cutAt: Infinity },
                { shape: desk, frame: deskAt, erosion: noErosion, cutAt: cut.to },
              ],
              view,
              CROP_MARGIN,
            );
      field.setShapes(portrait, desk, seen);
    }
    follow();
    field.draw();
  };

  // ScrollTrigger reports the scroll in step with the smooth scrolling, once a frame at most.
  const trigger = ScrollTrigger.create({ trigger: opening, start: "top bottom", end: "bottom top", onUpdate: follow });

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

  // The text in front covers each section, so the canvas itself never gets a pointer event. The
  // window does, wherever the pointer is: over a heading, a face or the text. Each place is turned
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
    trigger.kill();
    for (const property of ["--head-cover", "--away", "--leaving"]) hero.style.removeProperty(property);
    front?.style.removeProperty("pointer-events");
    for (const property of ["--lead", "--held"]) opening.style.removeProperty(property);
    for (const property of ["--scene", "--arrived"]) what.style.removeProperty(property);
    for (const text of texts) text.style.removeProperty("--shown");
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

  for (const element of [opening, portraitFrame, what, pin, deskFrame]) sized.observe(element);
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
 * The live particles, laid over the hero and the section after it: the portrait, which turns into him
 * at his desk as the page scrolls. Where motion is not welcome or WebGL is missing this draws nothing,
 * and the still images in each section show instead, in the same places.
 */
export function FieldStage({ points, rules, labels }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const { portrait, desk } = points;
  const { portrait: portraitLabel, desk: deskLabel } = labels;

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

      if (stage.current) {
        expectField(true);
        startField(
          stage.current,
          { points: { portrait, desk }, rules, labels: { portrait: portraitLabel, desk: deskLabel } },
          abort.signal,
          fallBack,
        ).then(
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
  }, [portrait, desk, rules, portraitLabel, deskLabel]);

  return (
    <div className="field-rail">
      <div ref={stage} className="field-stage" />
    </div>
  );
}
