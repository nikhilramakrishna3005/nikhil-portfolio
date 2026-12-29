/**
 * The FairShot demo: two hundred applicants, every fifth a bot, compete for forty appointment
 * slots. They leave a crowd, wait in a queue, pass a gate and take a slot. Two rules decide who
 * gets in:
 *
 * - first come, first served: the fastest applicants get the slots.
 * - random draw: every entry has an equal chance.
 *
 * Everything here is worked out from the seed alone: no clock, no Math.random, nothing kept between
 * calls. The same seed always gives the same crowd and the same draw. The speeds are made up to
 * show the idea. They are not measurements, and the outcome is not a FairShot research result.
 *
 * This file has no imports and only type syntax that can be stripped, so Node can run its tests as is.
 */

/** 0 is first come, first served. 1 is the random draw. */
export type Mode = 0 | 1;

/** The crowd the page shows. */
export const SEED = 231;
export const APPLICANTS = 200;
export const SLOTS = 40;
/** Every fifth applicant is a bot: 40 of the 200. */
export const BOT_EVERY = 5;

/*
 * The run's clock, in seconds. The gate opens, then lets one applicant through every SLOT_EVERY.
 * An applicant takes TO_QUEUE to reach the queue and TO_SLOT to go from the gate to a slot.
 */
export const GATE_OPENS = 2.08;
export const SLOT_EVERY = 0.072;
export const TO_QUEUE = 0.68;
export const TO_SLOT = 0.49;
/** An applicant sets off for the queue this many seconds for each unit of their speed. */
export const START_PER_SPEED = 1.24;
/** Left alone, the demo starts the other rule this long after a run began. */
export const RUN_LENGTH = 6.5;
/** By now every slot is taken, and the result can be said. */
export const SETTLED = 5.38;
/** An applicant who gets no slot never reaches one. */
const NEVER = 99;

export type Applicant = {
  bot: boolean;
  /** Where they stand in the crowd, in the picture's own units. */
  x: number;
  y: number;
  /** How long they take to get going. Bots are much faster than people. */
  speed: number;
  /** Their number in the draw. */
  draw: number;
  /** Where they are in their idle sway, in radians. */
  phase: number;
};

export type Runner = Applicant & {
  /** Their place in the order the gate works through. */
  i: number;
  /** When they leave the crowd, and when they pass the gate. */
  start: number;
  seat: number;
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The crowd for a seed: where each applicant stands, how fast they are and what they draw. */
export function applicants(seed: number = SEED): Applicant[] {
  let state = seed;
  // The Lehmer generator the design uses, so this crowd is the design's crowd.
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: APPLICANTS }, (_, i) => {
    const bot = i % BOT_EVERY === 0;
    const r = Math.sqrt((i + 0.5) / APPLICANTS);
    const a = i * 2.39996;
    const x = 213 + 117 * r * Math.cos(a);
    const y = 451 + 120 * r * Math.sin(a);
    const speed = random() * (bot ? 0.37 : 1) + (bot ? 0 : 0.09);
    const draw = random();
    const phase = random() * 6.28;
    return { bot, x, y, speed, draw, phase };
  });
}

/** The crowd in the order a rule lets it through the gate, with each applicant's times. */
export function setup(pool: Applicant[], mode: Mode): Runner[] {
  const order = pool.slice().sort((a, b) => (mode ? a.draw - b.draw : a.speed - b.speed));
  return order.map((applicant, i) => ({
    ...applicant,
    i,
    start: applicant.speed * START_PER_SPEED,
    seat: i < SLOTS ? GATE_OPENS + i * SLOT_EVERY : NEVER,
  }));
}

export type Tally = { people: number; bots: number };

/** Who has a slot by `time`: a slot counts once its applicant has arrived in it. */
export function filledBy(runners: Runner[], time: number): Tally {
  let people = 0;
  let bots = 0;
  for (const runner of runners) {
    if (time < runner.seat + TO_SLOT) continue;
    if (runner.bot) bots++;
    else people++;
  }
  return { people, bots };
}

/** Who ends up with the slots under this order. */
export function outcome(runners: Runner[]): Tally {
  const bots = runners.slice(0, SLOTS).filter((runner) => runner.bot).length;
  return { people: SLOTS - bots, bots };
}

/** What a run is doing: applicants still arriving, the gate letting them in, or every slot taken. */
export type Step = "arriving" | "allocating" | "full";

export function stepAt(time: number, filled: number): Step {
  if (time < GATE_OPENS) return "arriving";
  return filled >= SLOTS ? "full" : "allocating";
}

/*
 * Where things are in the picture, in the design's units. It was drawn on a sheet 1600 wide: the
 * crowd around 213, 451, the queue in columns ending at 678, the gate at 723, the slots from 820.
 */
export const GATE_X = 723;
export const CROWD = { x: 213, y: 451 };

/** Place `i` in the queue: sixteen to a column, the columns filling from the gate outward. */
export function queueSpot(i: number): [number, number] {
  return [678 - Math.floor(i / 16) * 17, 339 + (i % 16) * 15];
}

/** Slot `i`: five to a row. */
export function slotSpot(i: number): [number, number] {
  return [820 + (i % 5) * 42, 337 + Math.floor(i / 5) * 32];
}

export type Spot = {
  x: number;
  y: number;
  /** How far from the crowd to the queue they are, 0 to 1. */
  progress: number;
  /** Seconds since they passed the gate. Negative until then. */
  age: number;
};

/** Where a runner is at `time`: swaying in the crowd, on the way to the queue, waiting, or crossing to a slot. */
export function spotAt(runner: Runner, time: number, into: Spot): Spot {
  const [qx, qy] = queueSpot(runner.i);
  const progress = clamp((time - runner.start) / TO_QUEUE);
  const u = ease(progress);
  into.progress = progress;
  into.age = time - runner.seat;
  into.x = mix(runner.x + Math.sin(time * 1.8 + runner.phase) * 4, qx, u);
  into.y = mix(runner.y + Math.cos(time * 1.6 + runner.phase) * 4, qy, u) + Math.sin(progress * Math.PI) * 18 * Math.sin(runner.phase);
  if (into.age >= 0) {
    const [sx, sy] = slotSpot(runner.i);
    const a = clamp(into.age / TO_SLOT);
    into.x = mix(qx, sx, a);
    into.y = mix(qy, sy, a);
  }
  return into;
}
