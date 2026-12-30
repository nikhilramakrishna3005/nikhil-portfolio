import { ScrollTrigger } from "@/lib/motion";
import { idle } from "@/lib/opening";
import { PARTING } from "@/lib/flow/flow";
import { mainSquares, takeMainSquares, watchMainSquares } from "@/lib/portrait/main-picture";
import { picture } from "@/lib/portrait/picture";
import { readTheme, subscribeToTheme, type Theme } from "@/lib/theme";
import { signal as panels } from "@/lib/what/signal";
import type { Palette, RGB, Tones } from "./field";
import { loadPointCloud } from "./format";
import { palette } from "./palette";
import { pairSquares, squareParts, type Pairing, type Squares } from "./pairing";
import { deskLevels, sceneLife } from "./scene";
import type { SceneAnswer, SceneRequest } from "./scene.worker";
import { buildShape, type Frame, type ParticleRules, type Shape } from "./shape";
import { canvasRatio, supportsWebGL } from "./support";

/*
 * The live particle field, set going on the page: components/field-stage.tsx asks for this file
 * once the hero's opening is over, so none of it, three.js included, is fetched or run before.
 * The scene itself is worked out in a worker, scene.worker.ts, off the page's thread. What has to
 * be done on the page is spread over idle moments, a piece at a time. Either way the hero's
 * particle flow keeps its frames while the scene is made ready behind it.
 */

export type FieldSetup = {
  /** Address of the point file of the desk scene, which the hero's portrait turns into. */
  points: string;
  /** How the scene is drawn. */
  rules: ParticleRules;
  /** Read out in place of the scene. */
  label: string;
};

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
/** The name has faded by this share of the first screen, and the text that lies in the portrait's way by this. */
const NAME_GONE = 0.3;
const OUTLINE_GONE = 0.16;
/** The scene's own outline, the light on its floor and the light of its screen come in over this last part of the change. */
const SCENE_FROM = 0.8;
/** How far into the hold the first text comes in, how far apart the texts are, and how long each takes. */
const TEXT_FROM = 0.5;
const TEXT_APART = 0.2;
const TEXT_TAKES = 0.13;

const share = (value: number, from: number, to: number) => Math.min(Math.max((value - from) / (to - from), 0), 1);
const eased = (t: number) => t * t * (3 - 2 * t);
/** "#RRGGBB" as 0..1 sRGB. */
const rgb = (hex: string): RGB => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as RGB;
/** The colours of the picture's squares on a theme, as the field wants them: outside the picture's outline, then inside it. */
const tonesOf = (theme: Theme): Tones => {
  const { rest, pointer } = picture.colours[theme];
  const inside = picture.levels;
  return [
    rgb(rest[1]),
    rgb(rest[2]),
    rgb(pointer[1]),
    rgb(pointer[2]),
    rgb(rest[inside + 1]),
    rgb(rest[inside + 2]),
    rgb(pointer[inside + 1]),
    rgb(pointer[inside + 2]),
  ];
};
/** For each square of the picture, 1 if it lies inside the picture's outline. */
const insideOf = () => Uint8Array.from(picture.tone, (tone) => (tone > picture.levels ? 1 : 0));

/**
 * The desk scene and the pairing of the portrait's squares with its points, from a worker. It
 * rejects where there is no worker to be had or the worker fails, and the page then works them
 * out itself.
 */
function sceneFromWorker(request: SceneRequest, signal: AbortSignal): Promise<{ scene: Shape; pairing: Pairing }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./scene.worker.ts", import.meta.url), { type: "module" });
    const end = () => {
      signal.removeEventListener("abort", stopped);
      worker.terminate();
    };
    const stopped = () => {
      end();
      reject(signal.reason);
    };
    signal.addEventListener("abort", stopped);
    worker.onmessage = ({ data }: MessageEvent<SceneAnswer>) => {
      end();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = (event) => {
      end();
      reject(new Error(event.message || "The scene's worker failed"));
    };
    worker.postMessage(request);
  });
}

/** Starts the live field. Resolves to a function that removes it again. */
export async function startField(
  stage: HTMLElement,
  { points, rules, label }: FieldSetup,
  signal: AbortSignal,
  onFail: () => void,
): Promise<() => void> {
  if (!supportsWebGL()) throw new Error("WebGL 2 is not available");
  /** A pause until the thread is free, between two pieces of the work. It ends the work if the field is no longer wanted. */
  const pause = async () => {
    await idle();
    signal.throwIfAborted();
  };

  // The page lays the pieces out. This finds them, reads where they are and draws into those places.
  const opening = stage.closest<HTMLElement>(".opening");
  const find = (selector: string) => opening?.querySelector<HTMLElement>(selector) ?? null;
  const hero = find(".hero");
  const what = find(".what");
  const pin = find(".what-pin");
  const deskFrame = find(".desk-frame");
  if (!opening || !hero || !what || !pin || !deskFrame) throw new Error("The page has no place for the field");
  const front = find(".hero-front");
  const texts = Array.from(what.querySelectorAll<HTMLElement>(".what-practice"));
  // The glow the screen throws into the room is the page's. The field tells it how strong the light is.
  const screen = find(".desk-screen");
  const onLight = (level: number) => screen?.style.setProperty("--level", level.toFixed(3));

  // Every square of the portrait becomes one point of the desk scene. Which one is worked out once.
  // The scene holds many more points than that: the others start where a square does, and come into
  // sight on their way.
  const squares: Squares = { count: picture.count, cols: picture.cols, rows: picture.rows, col: picture.col, row: picture.row, level: picture.level };
  /** The same on the page's own thread, a piece to an idle moment: for where the worker cannot be had. */
  const sceneHere = async () => {
    const cloud = await loadPointCloud(points, signal);
    await pause();
    const scene = buildShape(cloud, rules, deskLevels);
    await pause();
    scene.life = sceneLife(scene, rules.groups);
    await pause();
    return { scene, pairing: pairSquares(squares, scene, rules.groups, rules.lightFill) };
  };
  // Where the worker cannot be had, the scene is worked out on the page.
  const made = sceneFromWorker({ points, rules, squares }, signal).catch(() => {
    signal.throwIfAborted();
    return sceneHere();
  });

  // three.js is only fetched here, so visitors who get the still images never download it.
  const [{ ParticleField }, { scene, pairing }] = await Promise.all([import("./field"), made]);
  await pause();
  const palettes: Record<Theme, Palette> = { dark: palette("dark"), light: palette("light") };
  const tones: Record<Theme, Tones> = { dark: tonesOf("dark"), light: tonesOf("light") };
  const facts = { level: picture.level, inside: insideOf(), order: picture.order, parts: squareParts(picture) };
  await pause();

  const canvas = document.createElement("canvas");
  canvas.className = "field-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.opacity = "0";
  stage.append(canvas);

  const field = new ParticleField(canvas, { onFail, onLight });
  try {
    await pause();
    field.setScene(scene, pairing, facts);
    await pause();
  } catch (error) {
    field.dispose();
    canvas.remove();
    throw error;
  }
  /*
   * While the page is at the top the hero shows the portrait on a canvas of its own, and this one is
   * clear and does not draw. With the first pixel of scroll this one takes the squares over: it
   * draws them where they are, as they are, and the hero's canvas is hidden. From there on they are
   * this one's to carry to the desk. Back at the top the hero has them again.
   */
  let taken = false;
  // Whether the hero's squares have been laid out, so there is something to take over.
  let placed = false;
  let silent = true;
  // Where the hero starts on the page, the scroll from there to where the section is held still, and
  // how long it is held.
  let top = 0;
  let lead = 1;
  let hold = 1;
  // It only draws while it is on the screen and has something to show.
  let onScreen = true;
  const sync = () => field.setRunning(onScreen && taken && !document.hidden);
  // 1 where the hero's text lies in the portrait's way and fades as it leaves.
  let yields = 0;

  // The monitor's light is the colour of the panel that is on, and changes over as the panels do.
  const unwatch = panels.watch((on) => {
    field.panel = on;
  });

  const applyTheme = () => {
    const theme = readTheme();
    field.setTheme(palettes[theme], tones[theme], theme === "light");
  };

  // Everything that follows the scroll, worked out from how far the page has been scrolled. Nothing
  // here remembers anything, so scrolling back undoes it exactly.
  const follow = () => {
    const scrolled = Math.max(window.scrollY - top, 0);
    // The squares stay where they are while the hero's particle flow fades out of their way.
    const progress = share(scrolled, PARTING * lead, lead + FORMED * hold);
    field.progress = progress;
    // In that time what the hero has behind the squares fades too: on the light theme, his hair.
    const parted = share(scrolled, 0, PARTING * lead);
    field.parted = parted;
    hero.style.setProperty("--parted", parted.toFixed(3));

    // The name goes as the portrait leaves, and before it the text that lies in its way.
    const away = share(scrolled, 0, OUTLINE_GONE * lead);
    hero.style.setProperty("--away", away.toFixed(3));
    hero.style.setProperty("--leaving", share(scrolled, 0, NAME_GONE * lead).toFixed(3));
    // Text that has faded out of the portrait's way cannot be clicked by accident.
    if (front) front.style.pointerEvents = away * yields === 1 ? "none" : "";
    what.style.setProperty("--arrived", eased(share(scrolled, HEADING_FROM * lead, SHRUNK * lead)).toFixed(3));
    // The monitor is the last thing to form. Its light comes on with it, on the dots and in the room.
    const formed = eased(share(progress, SCENE_FROM, 1));
    field.screenOn = formed;
    what.style.setProperty("--scene", formed.toFixed(3));
    // What is drawn over the scene, the monitor's screen and its light, comes on with it.
    stage.style.setProperty("--scene", formed.toFixed(3));
    texts.forEach((text, index) => {
      const from = (TEXT_FROM + index * TEXT_APART) * hold;
      text.style.setProperty("--shown", eased(share(scrolled - lead, from, from + TEXT_TAKES * hold)).toFixed(3));
    });

    // The squares change hands. Both canvases change in this one frame, and this one is drawn now,
    // so the page never shows the squares twice or not at all.
    const taking = placed && scrolled > 0;
    if (taking !== taken) {
      taken = taking;
      const squares = mainSquares();
      if (taken && squares) field.showSquares(squares);
      hero.style.setProperty("--taken", taken ? "1" : "0");
      canvas.style.opacity = taken ? "1" : "0";
      takeMainSquares(taken);
      sync();
      if (taken) field.draw();
    }

    // The hero's canvas is the one read out as his portrait. This one speaks once it shows the desk.
    const quiet = progress < 0.5;
    if (quiet !== silent) {
      silent = quiet;
      if (quiet) canvas.setAttribute("aria-hidden", "true");
      else canvas.removeAttribute("aria-hidden");
    }
  };

  // The composition lives in CSS. This reads where it put the portrait and the desk and follows it. The
  // canvas lies over the hero and the first screen of the section and scrolls with them, so the points
  // only ever need placing against the page, never against the scroll.
  const layout = () => {
    const page = opening.getBoundingClientRect();
    const section = what.getBoundingClientRect();
    const held = pin.getBoundingClientRect();
    const second = deskFrame.getBoundingClientRect();
    if (page.width === 0 || second.height === 0) return;

    top = page.top + window.scrollY;
    lead = Math.max(section.top - page.top, 1);
    hold = Math.max(section.height - held.height, 1);
    opening.style.setProperty("--lead", `${lead}px`);
    opening.style.setProperty("--held", `${held.height}px`);

    const view = { width: page.width, height: lead + held.height };
    const ratio = canvasRatio(view.width, view.height);
    field.setView(view.width, view.height, Math.round(view.width * ratio), Math.round(view.height * ratio));

    // The hero's squares, where its canvas has them on the page just now.
    const squares = mainSquares();
    placed = Boolean(squares && squares.size > 0);
    if (squares && placed) {
      const at = squares.canvas.getBoundingClientRect();
      field.placeSquares(squares, at.left - page.left, at.top - page.top);
    }
    // Where the desk sits inside the part that is held still, wherever that part is just now.
    const deskAt: Frame = {
      x: section.left - page.left + second.left - held.left,
      y: lead + second.top - held.top,
      width: second.width,
      height: second.height,
    };
    const number = (element: HTMLElement, property: string) =>
      parseFloat(getComputedStyle(element).getPropertyValue(property)) || 0;
    yields = number(hero, "--front-yields");
    field.setFrame(deskAt);
    field.setCut(number(deskFrame, "--cut-from"), number(deskFrame, "--cut-to"));

    // The squares set off once the hero's particle flow has gone, PARTING of the first screen in.
    const whole = lead + FORMED * hold - PARTING * lead;
    const shrunk = ((SHRUNK - PARTING) * lead) / whole;
    field.setPace(shrunk, Math.max((shrunk - LANDED) / (1 - LANDED), 0));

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
  // The hero says when its squares are laid out anew, and each time it draws them differently:
  // pushed by the pointer, or further through appearing. While this has them it draws them the same.
  const stopSquares = watchMainSquares((change) => {
    const squares = mainSquares();
    if (change === "placed" || !squares) layout();
    else if (taken) field.showSquares(squares);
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
    stopSquares();
    takeMainSquares(false);
    for (const property of ["--away", "--leaving", "--taken", "--parted"]) hero.style.removeProperty(property);
    front?.style.removeProperty("pointer-events");
    for (const property of ["--lead", "--held"]) opening.style.removeProperty(property);
    for (const property of ["--scene", "--arrived"]) what.style.removeProperty(property);
    for (const text of texts) text.style.removeProperty("--shown");
    stage.style.removeProperty("--scene");
    screen?.style.removeProperty("--level");
    seen.disconnect();
    sized.disconnect();
    stopTheme();
    unwatch();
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
    // The shader is built before anything is drawn with it, without holding the page up for it:
    // the first drawing, in layout, then has nothing to wait for.
    await field.prepare();
    await pause();
    layout();
  } catch (error) {
    stop();
    throw error;
  }

  for (const element of [opening, what, pin, deskFrame]) sized.observe(element);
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

