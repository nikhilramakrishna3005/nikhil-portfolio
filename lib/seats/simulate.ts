/**
 * The FairShot demo: two hundred entries, every fifth a bot, for forty appointment slots, under
 * two rules shown side by side:
 *
 * - first come, first served: the fastest forty entries get the slots.
 * - random draw: forty entries are drawn, and every entry has the same chance.
 *
 * Both panels show the same two hundred entries standing in the same places. Only the order they
 * are let through in differs: by speed in one, by their number in the draw in the other. One at a
 * time, the first forty of that order cross a gate to a slot.
 *
 * Everything here is worked out from the seed alone: no clock, no Math.random, nothing kept between
 * calls. The same seed always gives the same crowd, the same draw and the same run, so every turn
 * of the loop shows the same entries again. The speeds are made up to show the idea. They are not
 * measurements, and the outcome is not a FairShot research result.
 *
 * This file has no imports and only type syntax that can be stripped, so Node can run its tests as is.
 */

/** 0 is first come, first served. 1 is the random draw. */
export type Rule = 0 | 1;

/** The crowd the page shows. */
export const SEED = 231;
export const ENTRIES = 200;
export const SLOTS = 40;
/** Every fifth entry is a bot: 40 of the 200. */
export const BOT_EVERY = 5;

/*
 * The run's clock, in seconds. The first entry sets off at FIRST and one more every EVERY after
 * it. Each takes CROSSING to reach its slot, which glows for GLOW once it is taken. LENGTH is the
 * whole run: the fortieth entry has landed a moment before it, and the run is then done.
 */
export const FIRST = 0.42;
export const EVERY = 0.105;
export const CROSSING = 1.08;
export const GLOW = 0.33;
export const LENGTH = 5.6;
/** The last slot's glow has gone: from here on the picture stands still. */
export const SETTLED = FIRST + (SLOTS - 1) * EVERY + CROSSING + GLOW;
/*
 * The demo loops. Once the run is done its last frame is held for HOLD, with the final counts.
 * Then, over CLEAR, the slots empty and the forty who left are back in the crowd, so the picture
 * ends as it began, and the run starts again from 0. LOOP is one whole turn.
 */
export const HOLD = 3;
export const CLEAR = 0.6;
export const LOOP = LENGTH + HOLD + CLEAR;

/*
 * The picture, in its own units: a sheet 650 by 176. The crowd stands on the left, twenty to a
 * row. The gate is a dotted line down the middle, and the slots are on the right, eight to a row.
 */
export const SHEET = { width: 650, height: 176 };
export const GATE_X = 332;
/** The gate's dots: how many, where the first is, and how far apart. */
export const GATE = { dots: 20, top: 21, step: 7 };
const CROWD = { x: 17, y: 24, across: 20, dx: 12.2, dy: 14 };
const GRID = { x: 416, y: 26, across: 8, step: 31 };
/** How far an entry's path bows up or down on the way across, at most. */
const BOW = 36;

export type Entry = {
  bot: boolean;
  /** Where it stands in the crowd. */
  x: number;
  y: number;
  /** How long it takes to get going. Bots are much faster than people. */
  speed: number;
  /** Its number in the draw. */
  draw: number;
  /** Which way its path bows on the way to a slot, as an angle, and how far. */
  phase: number;
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The crowd for a seed: who is a bot, how fast each entry is, what it draws, and where it stands.
 * The entries are stood in the order of their phase, which mixes people and bots through the crowd.
 */
export function entries(seed: number = SEED): Entry[] {
  let state = seed;
  // The Lehmer generator the design uses, so this crowd is the design's crowd.
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const crowd: Entry[] = Array.from({ length: ENTRIES }, (_, id) => {
    const bot = id % BOT_EVERY === 0;
    const speed = random() * (bot ? 0.37 : 1) + (bot ? 0 : 0.09);
    const draw = random();
    const phase = random() * 6.28;
    return { bot, x: 0, y: 0, speed, draw, phase };
  });
  crowd
    .slice()
    .sort((a, b) => a.phase - b.phase)
    .forEach((entry, place) => {
      entry.x = CROWD.x + (place % CROWD.across) * CROWD.dx;
      entry.y = CROWD.y + Math.floor(place / CROWD.across) * CROWD.dy;
    });
  return crowd;
}

/** The crowd in the order a rule lets it through: the fastest first, or the lowest draw first. */
export function ordered(crowd: Entry[], rule: Rule): Entry[] {
  return crowd.slice().sort((a, b) => (rule ? a.draw - b.draw : a.speed - b.speed));
}

/** The same crowd in both orders: first come, first served, then the random draw. */
export function orders(seed: number = SEED): [Entry[], Entry[]] {
  const crowd = entries(seed);
  return [ordered(crowd, 0), ordered(crowd, 1)];
}

/** Slot `place`: eight to a row. */
export function slotSpot(place: number): [number, number] {
  return [GRID.x + (place % GRID.across) * GRID.step, GRID.y + Math.floor(place / GRID.across) * GRID.step];
}

/** Seconds since the entry at `place` in the order set off. Negative until it does. */
export function ageAt(place: number, time: number): number {
  return time - FIRST - place * EVERY;
}

/**
 * How far the entry at `place` is from the crowd to its slot at `time`, 0 to 1. Only the first
 * forty of the order ever leave: the rest stay where they stand.
 */
export function progressAt(place: number, time: number): number {
  return place >= SLOTS ? 0 : clamp(ageAt(place, time) / CROSSING);
}

/**
 * How far the picture has gone back to how it began, 0 to 1: nothing through the run and the hold,
 * then eased to all of it by the end of the loop.
 */
export function clearedAt(time: number): number {
  return ease((time - LENGTH - HOLD) / CLEAR);
}

/** The loop's clock `dt` seconds on from `time`. Past the end of the loop it is that far into the next turn. */
export function turned(time: number, dt: number): number {
  const next = time + Math.max(0, dt);
  return next >= LOOP ? next % LOOP : next;
}

export type Point = { x: number; y: number };

/**
 * Where an entry is, `progress` of the way from where it stands to slot `place`: eased along the
 * line between the two, and bowed up or down by its phase, most at the middle.
 */
export function pathAt(entry: Entry, place: number, progress: number, into: Point): Point {
  const [slotX, slotY] = slotSpot(place);
  const eased = ease(progress);
  into.x = mix(entry.x, slotX, eased);
  into.y = mix(entry.y, slotY, eased) + Math.sin(progress * Math.PI) * Math.sin(entry.phase) * BOW;
  return into;
}

export type Tally = { people: number; bots: number };

/** Who has a slot by `time`: a slot counts once its entry has arrived in it. */
export function tallyAt(order: Entry[], time: number): Tally {
  let people = 0;
  let bots = 0;
  for (let place = 0; place < SLOTS && place < order.length; place++) {
    if (progressAt(place, time) < 1) continue;
    if (order[place].bot) bots++;
    else people++;
  }
  return { people, bots };
}

/** Who ends up with the slots under this order. */
export function outcome(order: Entry[]): Tally {
  return tallyAt(order, LENGTH);
}
