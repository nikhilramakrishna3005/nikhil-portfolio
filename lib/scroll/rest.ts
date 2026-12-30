/**
 * Where the page comes to rest. A stop is the top of a section. When a scroll ends near one, the
 * page is drawn the rest of the way to it, gently, so the section sits whole under the bar. The
 * scroll itself is never held: this only looks at where it ended. Nothing here touches the page.
 */

/** How near a stop a scroll must end to be drawn to it: this share of the screen's height. */
export const REACH = 0.22;
/** The page lies still once nothing has moved it, and nobody has scrolled it, for this long, in ms. */
export const STILL = 140;
/** A smoothed scroll counts as over once it moves the page by no more than this in a frame, in pixels. */
export const SLOW = 0.4;
/** A movement this soon after the wheel, a finger or a key, in ms, was made by it. */
export const HANDED = 150;
/** The shortest and the longest the page takes to be drawn to a stop, in seconds. */
export const SHORTEST = 0.45;
export const LONGEST = 0.6;
/** Nearer a stop than this, in pixels, the page is on it already. */
export const ON = 1;

/** What scrolled the page: the wheel or a trackpad, a finger, the keyboard, or nothing of the visitor's. */
export type Hand = "wheel" | "touch" | "keys" | "";

/** How the page is moving at one moment. Times are in ms on one clock. */
export type Motion = {
  now: number;
  /** A finger is on the screen. */
  touched: boolean;
  /** When the visitor last scrolled, and when the page last moved. */
  handed: number;
  moved: number;
  /** A smoothed scroll is still running, and how far it moved the page in its last frame. */
  smooth: boolean;
  speed: number;
};

/**
 * Whether the scroll is over. Never while a finger is down or the visitor has just scrolled. A
 * smoothed scroll is over when it has slowed to nothing; any other when the page has stopped moving.
 */
export function still(motion: Motion): boolean {
  if (motion.touched || motion.now - motion.handed < STILL) return false;
  return motion.smooth ? Math.abs(motion.speed) <= SLOW : motion.now - motion.moved >= STILL;
}

/** Whether a scroll made this way may be drawn to a stop. The keyboard's never is, nor one the visitor did not make. */
export function drawn(hand: Hand): boolean {
  return hand === "wheel" || hand === "touch";
}

/**
 * The stop to draw the page to, for a scroll that began at rest at `from` and ended at `y`, or
 * nothing. It is the nearest stop, if the scroll ended within `reach` of it and nearer to it than
 * it began. So a scroll away from a stop is never pulled back, however short: the visitor can
 * always leave. Stops beyond `limit`, the end of the page, cannot be reached and are left out.
 */
export function stopFor(
  y: number,
  from: number,
  stops: readonly number[],
  reach: number,
  limit = Infinity,
): number | undefined {
  let near: number | undefined;
  for (const stop of stops) {
    if (stop > limit + ON) continue;
    if (near === undefined || Math.abs(y - stop) < Math.abs(y - near)) near = stop;
  }
  if (near === undefined) return undefined;
  const left = Math.abs(y - near);
  if (left < ON || left > reach) return undefined;
  if (Math.abs(from - near) <= left) return undefined;
  return near;
}

/** How long the page takes to cover `distance` to a stop, in seconds: longer the farther, up to `reach`. */
export function glideTime(distance: number, reach: number): number {
  const share = reach > 0 ? Math.min(1, Math.abs(distance) / reach) : 1;
  return SHORTEST + (LONGEST - SHORTEST) * share;
}

/** The glide's pace: away slowly, in slowly. 0 to 1 in, 0 to 1 out. */
export function ease(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}
