"use client";

import { useEffect, useRef } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";
import type { Palette } from "@/lib/particles/field";
import { loadPointCloud } from "@/lib/particles/format";
import { palette } from "@/lib/particles/palette";
import { arrange, pairPoints } from "@/lib/particles/pairing";
import { deskLevels, sceneLife } from "@/lib/particles/scene";
import { buildShape, noErosion, pointsInView, type Erosion, type Frame, type ParticleRules } from "@/lib/particles/shape";
import { canvasRatio, expectField, supportsWebGL } from "@/lib/particles/support";
import { readTheme, subscribeToTheme, type Theme } from "@/lib/theme";

type Props = {
  /** Addresses of the two point files: the portrait, and the desk scene it turns into. */
  points: { portrait: string; desk: string };
  /** How each of the two is drawn. They share their groups. */
  rules: { portrait: ParticleRules; desk: ParticleRules };
  /** Read out in place of each picture. */
  labels: { portrait: string; desk: string };
};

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
/** The name has faded by this share of the first screen, and the hero's squares, as the particles come in, by this. */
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
  const front = find(".hero-front");
  const texts = Array.from(what.querySelectorAll<HTMLElement>(".what-practice"));

  // three.js is only fetched here, so visitors who get the still images never download it.
  const [{ ParticleField }, portraitCloud, deskCloud] = await Promise.all([
    import("@/lib/particles/field"),
    loadPointCloud(points.portrait, signal),
    loadPointCloud(points.desk, signal),
  ]);
  signal.throwIfAborted();

  // Every point of the portrait goes to one point of the desk scene. Which one is worked out once.
  // The portrait holds more points than the scene: those left over follow the others and fade on the way.
  const portrait = buildShape(portraitCloud, rules.portrait);
  const seated = buildShape(deskCloud, rules.desk, deskLevels);
  seated.life = sceneLife(seated, rules.desk.groups);
  const desk = arrange(seated, pairPoints(portrait, seated, rules.desk.groups));
  const palettes: Record<Theme, Palette> = { dark: palette("dark"), light: palette("light") };

  const canvas = document.createElement("canvas");
  canvas.className = "field-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", labels.portrait);
  stage.append(canvas);

  const field = new ParticleField(canvas, { onFail });
  // The portrait is whole from the start. The hero's own canvas plays the intro.
  field.assemble = 1;
  /*
   * While the page is at rest the hero shows the portrait in square pixels on a canvas of its own,
   * and this one is clear and does not draw. As the page starts to scroll this one comes in at the
   * same place, as that one goes, and carries its dots to the desk.
   */
  let visible = true;
  let silent = false;
  // The placement the points on the GPU were last cropped for. "all" is every point, "" nothing sent yet.
  let cropped = "";
  // Where the hero starts on the page, the scroll from there to where the section is held still, and
  // how long it is held.
  let top = 0;
  let lead = 1;
  let hold = 1;
  // It only draws while it is on the screen and has something to show.
  let onScreen = true;
  const sync = () => field.setRunning(onScreen && visible && !document.hidden);
  // 1 where the hero's text lies in the portrait's way and fades with its squares.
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

    // The name goes as the portrait leaves, and before it the hero's squares, which the particles replace.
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

    canvas.style.opacity = away.toFixed(3);
    if (away > 0 !== visible) {
      visible = away > 0;
      sync();
    }

    const label = progress < 0.5 ? labels.portrait : labels.desk;
    if (label !== showing) {
      showing = label;
      canvas.setAttribute("aria-label", label);
    }
    // The hero's canvas is the one read out as his portrait. This one speaks once it shows the desk.
    const quiet = label === labels.portrait;
    if (quiet !== silent) {
      silent = quiet;
      if (quiet) canvas.setAttribute("aria-hidden", "true");
      else canvas.removeAttribute("aria-hidden");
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
    const ratio = canvasRatio(view.width, view.height);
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
    // The portrait ends where its dots have fallen away. A dot that has fallen all the way is not drawn
    // there, so none lie over the text beside him. It is still needed for the desk, so it is kept and
    // shows again as it leaves for it.
    field.setErosion(0, erosion, true);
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

  const stop = () => {
    trigger.kill();
    for (const property of ["--away", "--leaving"]) hero.style.removeProperty(property);
    front?.style.removeProperty("pointer-events");
    for (const property of ["--lead", "--held"]) opening.style.removeProperty(property);
    for (const property of ["--scene", "--arrived"]) what.style.removeProperty(property);
    for (const text of texts) text.style.removeProperty("--shown");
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

  return stop;
}

/**
 * The live particles, laid over the hero and the section after it: the portrait, which turns into him
 * at his desk as the page scrolls. At the top of the page the hero's own squares show instead, and this
 * comes in as the scroll begins. Where motion is not welcome or WebGL is missing this draws nothing:
 * the hero keeps its squares, and the next section shows its still image.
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
