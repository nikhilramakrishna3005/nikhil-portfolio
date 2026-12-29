/**
 * The arithmetic of the three small demos under "More work", as their design has it: two calls
 * racing for one attempt, a one-on-one duel, and a basket filled to a budget. Nothing here draws
 * or touches the page, so Node can run its tests as is. lib/more/boards.ts draws from it.
 *
 * Each demo has a clock of its own that runs from 0 to LOOP seconds and round again.
 */

export const LOOP = 12;
/** Where the clocks stand when motion is not welcome: every demo is showing its result. */
export const STILL = 3.6;

const TAU = Math.PI * 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

/* Two calls, one attempt. */

export type Side = -1 | 1;

/** A race lasts this long. Two fit in the loop, and the winner changes between them. */
export const RACE = 6;
/** The calls leave at this second of a race and take this long to reach the guard, which then decides. */
export const CALLS_LEAVE = 0.62;
export const CALLS_TAKE = 1.92;
export const DECIDED = 2.54;
/** How far to either side of the guard a call starts, and where the calls and the guard stand. */
export const CALL_APART = 133;
export const CALL_Y = 564;
export const GUARD_Y = 442;

export type Race = {
  /** Whether the guard has decided. */
  done: boolean;
  /** The call that gets the attempt: -1 the left one, 1 the right. */
  winner: Side;
  /** How far the calls have come, 0 to 1. */
  progress: number;
  /** How brightly the guard is lit: it flares as it decides. */
  flare: number;
};

export function raceAt(time: number, flip: number, into: Race = { done: false, winner: -1, progress: 0, flare: 0 }): Race {
  const u = time % RACE;
  into.done = u >= DECIDED;
  into.winner = (Math.floor(time / RACE) + flip) % 2 ? 1 : -1;
  into.progress = ease((u - CALLS_LEAVE) / CALLS_TAKE);
  into.flare = 0.18 + 0.6 * Math.exp(-((u - DECIDED) ** 2) * 18);
  return into;
}

/** Where a call is when it is `share` of the way to the guard: it starts level, then curves in under it. */
export function callSpot(side: Side, share: number): [number, number] {
  return [side * CALL_APART * (1 - ease(share)), 563 - 123 * share];
}

/** "Run both calls": the flip that makes the next race, started now, go to the other call. */
export function flipped(time: number, flip: number): number {
  return (flip + 1 + Math.floor(time / RACE)) % 2;
}

/* A one-on-one duel. */

/** The rings: you on the outer one, the rival on the inner. */
export const RINGS = [
  { radius: 110, width: 8 },
  { radius: 90, width: 6 },
] as const;

/**
 * How much of each ring is filled, 0 to 1: yours, then the rival's. Both fill with the clock, and
 * the lead passes between them twice a loop. `reverse` swaps who is ahead.
 */
export function duelAt(time: number, reverse: boolean): [number, number] {
  const q = time / LOOP;
  const pace = Math.sin(TAU * q * 2) * (reverse ? -1 : 1) * 0.064;
  const base = 0.08 + 0.83 * q;
  return [base + pace, base - pace];
}

/** The duel's timer, as it is written. */
export function clockAt(time: number): string {
  return `00:${String(Math.floor(time)).padStart(2, "0")}`;
}

/* A basket filled to a budget. */

/** The budgets the demo goes through by itself, in groceries: each lasts a third of the loop. */
export const BUDGETS = [4, 2, 3] as const;
export const BASKET = LOOP / BUDGETS.length;
/** The budget is shown as this many dots: three to a grocery. */
export const BUDGET_DOTS = 12;
/** Each grocery starts this long after the one before and takes this long to land. */
export const DROP_EVERY = 0.34;
export const DROP_TAKES = 0.7;
/** Where each grocery comes to rest in the basket, and the height they all drop from. */
export const RESTS: readonly (readonly [number, number])[] = [
  [-68, 568],
  [4, 563],
  [59, 581],
  [54, 511],
];
export const DROP_FROM = 463;

/** How many groceries the budget buys now. `chosen` is the visitor's own budget, or 0 for the demo's. */
export function budgetAt(time: number, chosen: number): number {
  return chosen || BUDGETS[Math.floor(time / BASKET) % BUDGETS.length];
}

/** "Change budget": the one after the budget showing now. */
export function nextBudget(time: number, chosen: number): number {
  const now = budgetAt(time, chosen);
  return now === 4 ? 2 : now === 2 ? 3 : 4;
}

/** How far grocery `item` has dropped, 0 to 1, `u` seconds into a basket. */
export function dropAt(u: number, item: number): number {
  return clamp((u - item * DROP_EVERY) / DROP_TAKES);
}

/** Where grocery `item` is and how large, when it has dropped `z` of the way: it falls, bobs once and grows as it comes. */
export function grocerySpot(item: number, z: number): [x: number, y: number, scale: number] {
  const [x, y] = RESTS[item];
  return [x, y - (y - DROP_FROM) * (1 - z * z) + 8 * Math.sin(z * TAU), ease(z * 1.85)];
}

/** Whether every grocery the budget buys has landed. */
export function settled(u: number, budget: number): boolean {
  return u > (budget - 1) * DROP_EVERY + DROP_TAKES;
}
