/**
 * How the pull cord of the theme switch behaves in the hand: how far it gives, when a pull counts,
 * and how it swings back. And how the charm on its end sways when the bar carries the cord sideways.
 * Lengths are in pixels, times in seconds and angles in degrees. Nothing here touches the page.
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

/** How far the charm is from rest `t` seconds after it was let go `release` out. It swings past rest and back. */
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

/** The charm never sways further than this from hanging straight down. */
export const SWAY_MOST = 8;
/** However fast the cord is carried, the charm leans towards no more than this. */
const SWAY_LEAN = 7;
/** A cord carried at this speed, in pixels a second, leans the charm about three quarters of that. */
const SWAY_SPEED = 350;
/** How quickly the charm swings, and how soon the swing dies: at these it is still within 900ms of the bar starting to change. */
const SWAY_RATE = 18;
const SWAY_DAMPING = 0.55;
/** The sway is worked out in steps no longer than this, so it is the same at any frame rate. */
const SWAY_STEP = 0.004;

/** How the charm hangs: its angle from straight down, clockwise, and how fast that is changing. */
export type Sway = { angle: number; speed: number };

/** Hanging straight down, and still. */
export const hanging: Sway = { angle: 0, speed: 0 };

/**
 * The charm `dt` seconds on, while the cord is carried sideways at `velocity`, rightwards. It is a
 * weight on a pin: carried one way it trails behind, the other way from the movement, and when
 * the cord stops it swings through and settles. Clockwise brings its foot to the left, so it is
 * clockwise that a cord carried to the right leans it.
 */
export function swayed(sway: Sway, velocity: number, dt: number): Sway {
  if (!(dt > 0)) return sway;
  const lean = SWAY_LEAN * Math.tanh(velocity / SWAY_SPEED);
  const steps = Math.ceil(dt / SWAY_STEP);
  const step = dt / steps;
  let { angle, speed } = sway;
  for (let i = 0; i < steps; i++) {
    speed += (SWAY_RATE * SWAY_RATE * (lean - angle) - 2 * SWAY_DAMPING * SWAY_RATE * speed) * step;
    angle += speed * step;
  }
  if (Math.abs(angle) > SWAY_MOST) return { angle: Math.sign(angle) * SWAY_MOST, speed: 0 };
  return { angle, speed };
}

/** Whether the charm has come to rest, near enough that the eye sees nothing more: its foot is within a fifth of a pixel. */
export function still(sway: Sway): boolean {
  return Math.abs(sway.angle) < 0.1 && Math.abs(sway.speed) < 2;
}
