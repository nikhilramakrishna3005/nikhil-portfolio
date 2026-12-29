/**
 * How the pull cord of the theme switch behaves in the hand: how far it gives, when a pull counts,
 * and how it swings back. Lengths are in pixels and times in seconds. Nothing here touches the page.
 */

/** The cord never gives more than this, however far it is pulled. */
export const REACH = 94;
/** A pull of this far down, let go, changes the theme. */
export const PULL = 26;
/** A press that has moved less than this is a tap. */
export const TAP = 8;
/** A tap, a click and a key all give the cord a pull of this far. */
export const TUG = 22;
/** The swing has died away by now. */
export const SETTLED = 0.85;

/** How far the cord gives when the pointer has gone `drag` down: nearly all of it at first, then less and less. */
export function extension(drag: number): number {
  return REACH * (1 - Math.exp(-Math.max(0, drag) / REACH));
}

/** How far the ball is from rest `t` seconds after it was let go `release` out. It swings past rest and back. */
export function swing(release: number, t: number): number {
  if (t >= SETTLED) return 0;
  return release * Math.exp(-8 * t) * Math.cos(16 * t);
}

/** What letting go amounts to: a tap, a pull that counts, or neither. */
export type Release = "tap" | "pull" | "none";

/**
 * Reads a press that began at one point and was let go `dx` across and `dy` down from it. A press
 * that hardly moved is a tap. A pull counts when it went far enough down and more down than across.
 */
export function released(dx: number, dy: number): Release {
  if (Math.hypot(dx, dy) < TAP) return "tap";
  return dy >= PULL && dy > Math.abs(dx) * 0.65 ? "pull" : "none";
}
