/**
 * The arithmetic of the comparison under Experience: one SQL query before and after it was
 * rewritten, as two rows of dots filling along one scale of minutes. Nothing here draws or touches
 * the page, so Node can run its tests as is. lib/query/board.ts draws from it.
 *
 * The picture has a clock in seconds. It waits a moment, then counts fifteen simulated minutes in
 * six seconds, and stops.
 */

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

/** How many minutes the scale shows: the slower query's time. */
export const MINUTES = 15;
/** The clock waits this long, then takes this long to count the whole scale. */
export const WAIT = 0.25;
export const COUNT = 6;
/** When the clock stops. */
export const END = WAIT + COUNT;
/** Where the clock stands when motion is not welcome: the count is over. */
export const STILL = 7;

/** Simulated minutes gone by at `time` seconds on the clock. */
export function elapsedAt(time: number): number {
  return clamp((time - WAIT) / COUNT) * MINUTES;
}

/** The clock's time when `minutes` have gone by: where the slider puts it. */
export function timeAt(minutes: number): number {
  return WAIT + minutes * (COUNT / MINUTES);
}

export type State = "pause" | "play" | "replay";

/** What the button offers: to play it again once it is over, otherwise to stop or go on. */
export function stateAt(time: number, paused: boolean): State {
  return time >= END ? "replay" : paused ? "play" : "pause";
}

/** The two rows: how many minutes each query runs. The faster is the middle of "7 to 8". */
export const ROWS = [15, 7.5] as const;
/** Each row is this many columns of dots, eight to a minute, and seven dots tall. */
export const COLUMNS = 120;
export const PER_MINUTE = 8;
export const TALL = 7;

/** The minute a column of dots stands at. */
export function minuteOf(column: number): number {
  return (column + 0.5) / PER_MINUTE;
}

/** How far a row has filled, in minutes: it stops when its query is done. */
export function progressOf(row: number, elapsed: number): number {
  return Math.min(elapsed, ROWS[row]);
}

/** How lit a column is, 0 to 1, when its row has filled to `progress` minutes. The edge is one column wide. */
export function litAt(progress: number, column: number): number {
  return clamp((progress - minuteOf(column)) * PER_MINUTE + 0.5);
}

/** A lit dot is never quite still: its strength, for a dot `up` rows from the middle of its column. */
export function shimmer(column: number, up: number, time: number): number {
  return 0.88 + 0.12 * Math.cos(column * 0.38 + up * 0.7 - time * 3);
}

/** How far "less time" has come in, 0 to 1: it appears as the faster query finishes. */
export function lessAt(elapsed: number): number {
  return ease((elapsed - 6.75) / 1.25);
}

/** How strongly the faster row's finishing line is drawn, 0 to 1. */
export function finishAt(elapsed: number): number {
  return elapsed >= 7 ? clamp((elapsed - 7) * 2) : 0;
}
