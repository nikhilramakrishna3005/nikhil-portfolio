import { readColors, readTheme, subscribeToTheme, type Theme } from "@/lib/theme";
import { blend, DARK, LIGHT, type RGB, type Tones } from "./kit";

/**
 * Runs one picture on one canvas. It keeps the canvas as sharp as the screen, reads the colours of
 * the current theme, and asks for frames only while there is something to see: the canvas is on
 * screen, the tab is seen, and the picture says it is still moving. One requestAnimationFrame at
 * most is ever waiting. A change of theme or size redraws the picture where it is: its clock is its
 * own and is never touched here.
 */

export type View = {
  /** CSS pixels the canvas covers. */
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
  tones: Tones;
};

export type Picture = {
  /** The canvas has a new size or the theme changed: throw away anything painted ahead. */
  prepare?(view: View): void;
  /** Moves the picture on by `dt` seconds. True while it will look different next frame. */
  tick(dt: number): boolean;
  /** Draws the picture as it stands. The canvas is cleared and scaled to CSS pixels already. */
  paint(c: CanvasRenderingContext2D, view: View): void;
};

export type Stage = {
  /** Sizes the canvas, draws the first frame and starts watching. Called once, when the picture is ready to be drawn. */
  open(): void;
  /** Ask for frames again, after something set the picture moving. */
  wake(): void;
  /** Draw once, as it stands. */
  redraw(): void;
  stop(): void;
};

/** A longer gap between two frames is a stall, not time the viewer saw pass. */
const STALL = 0.05;
/** A canvas is never sharper than this, and never holds more device pixels than this. */
const MAX_RATIO = 2;
const MAX_PIXELS = 6_000_000;

/** The tokens a picture is drawn in. Those after the first four are only read on the dark theme: on paper they are mixed here. */
const TOKENS = ["--ground", "--ink", "--action", "--gold", "--soft", "--rule", "--panel"];

/** The page's tokens on a theme, as the pictures want them. All of them are read from the page together. */
export function readTones(theme: Theme): Tones {
  const fallback = theme === "light" ? LIGHT : DARK;
  try {
    const light = theme === "light";
    const read = readColors(theme, light ? TOKENS.slice(0, 4) : TOKENS).map((colour) => colour.map((v) => Math.round(v * 255)) as unknown as RGB);
    const [ground, ink, red, gold, soft, rule, panel] = read;
    return {
      theme,
      light,
      ground,
      ink,
      red,
      gold,
      soft: light ? blend(ink, ground, 0.22) : soft,
      rule: light ? blend(ground, ink, 0.4) : rule,
      panel: light ? blend(ground, ink, 0.06) : panel,
      glowGold: light ? red : gold,
      glowRed: red,
    };
  } catch {
    return fallback;
  }
}

export function runStage(canvas: HTMLCanvasElement, picture: Picture): Stage {
  const context = canvas.getContext("2d");
  if (!context) return { open() {}, wake() {}, redraw() {}, stop() {} };
  const c = context;

  let view: View = { width: 0, height: 0, ratio: 1, tones: readTones(readTheme()) };
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let stopped = false;

  const paint = () => {
    if (view.width === 0 || view.height === 0) return;
    c.setTransform(view.ratio, 0, 0, view.ratio, 0, 0);
    c.clearRect(0, 0, view.width, view.height);
    picture.paint(c, view);
  };

  const step = (now: number) => {
    frame = 0;
    if (stopped) return;
    const dt = last ? Math.min((now - last) / 1000, STALL) : 0;
    last = now;
    const moving = picture.tick(dt);
    paint();
    if (moving) request();
    else last = 0;
  };

  const request = () => {
    if (frame || stopped || !onScreen || document.hidden) return;
    frame = requestAnimationFrame(step);
  };

  const pause = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    // Time spent out of sight does not count.
    last = 0;
  };

  const measure = () => {
    const box = canvas.getBoundingClientRect();
    const width = box.width;
    const height = box.height;
    if (width === 0 || height === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO, Math.sqrt(MAX_PIXELS / (width * height)));
    const w = Math.max(Math.round(width * ratio), 1);
    const h = Math.max(Math.round(height * ratio), 1);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    view = { width, height, ratio: w / width, tones: view.tones };
    picture.prepare?.(view);
    paint();
  };

  const seen = new IntersectionObserver(
    ([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) request();
      else pause();
    },
    { rootMargin: "80px" },
  );
  const sized = new ResizeObserver(measure);
  const onHidden = () => (document.hidden ? pause() : request());
  const stopTheme = subscribeToTheme(() => {
    view = { ...view, tones: readTones(readTheme()) };
    picture.prepare?.(view);
    paint();
  });

  return {
    open() {
      measure();
      seen.observe(canvas);
      sized.observe(canvas);
      document.addEventListener("visibilitychange", onHidden);
      // A window moved to a screen of another sharpness keeps its size and changes its ratio.
      window.addEventListener("resize", measure);
    },
    wake: request,
    redraw: paint,
    stop() {
      stopped = true;
      pause();
      seen.disconnect();
      sized.disconnect();
      stopTheme();
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("resize", measure);
    },
  };
}
