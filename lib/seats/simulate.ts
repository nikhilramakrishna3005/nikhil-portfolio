/**
 * "Who gets the last seats?": a small model of a rush for a few seats, run in the browser.
 *
 * A crowd of people and bots wants the seats. Bots answer the moment the gate opens, people take
 * longer. One gate lets them in one at a time. Two rules decide the order:
 *
 * - first come: in order of arrival.
 * - draw: everyone who arrives before a short window closes is put in a random order. Whoever comes
 *   later joins behind them.
 *
 * Everything here is worked out from the setup alone: no clock, no Math.random, nothing kept between
 * calls. The same setup always gives the same outcome. The arrival times are made up to show the
 * idea. They are not measurements, and the outcome is not a FairShot research result.
 *
 * This file has no imports and only type syntax that can be stripped, so Node can run its tests as is.
 */

export type Mode = "first-come" | "draw";
export type Kind = "person" | "bot";

export type Setup = {
  /** The same seed always gives the same crowd and the same draw. */
  seed: number;
  /** How many want a seat, people and bots together. */
  contenders: number;
  seats: number;
  bots: number;
  /** Draw only: how long the queue stays open before the draw, in ms. */
  window: number;
  /** Draw only: how long the draw takes, in ms. The gate opens when it is done. */
  drawTakes: number;
  /** The gate lets one in at a time, this many ms apart. */
  gateEvery: number;
};

export type Tally = { people: number; bots: number };

export type Contender = {
  id: number;
  kind: Kind;
  /** When they reach the gate, in ms after it is announced. */
  arrivesAt: number;
  /** Their place in the order of arrival, from 0. */
  arrival: number;
  /** Their place in the line the gate works through, from 0. */
  place: number;
  /** Draw only: they arrived in time and their place was drawn. */
  drawn: boolean;
  /** When they pass the gate, or null if the seats ran out first. */
  entersAt: number | null;
  /** Their seat, numbered in order of entry from 0, or null. */
  seat: number | null;
};

export type Outcome = {
  mode: Mode;
  setup: Setup;
  /** Everyone, by id. */
  contenders: Contender[];
  /** Ids in the order the gate works through them. */
  line: number[];
  /** Who holds each seat, by id. Never longer than the number of seats. */
  seats: number[];
  taken: Tally;
  /** How many were in the draw. 0 for first come. */
  drawn: number;
  /** When the queue closes for the draw and when the gate opens. Both 0 for first come. */
  closesAt: number;
  opensAt: number;
  /** When the last seat is taken. */
  settledAt: number;
  soldOut: boolean;
};

/** The setup the page starts from. */
export const defaults: Setup = {
  // Picked as a typical crowd, not a flattering one: see "the page's seed is a typical one" in the tests.
  seed: 33,
  contenders: 200,
  seats: 40,
  bots: 40,
  window: 3000,
  drawTakes: 700,
  gateEvery: 45,
};

/** A bot reaches the gate somewhere in this span after it opens, in ms. */
const BOT_FROM = 50;
const BOT_TO = 450;
/** A person needs at least this long, and on average this much longer. */
const PERSON_FROM = 350;
const PERSON_MEAN = 1800;

/** What each stream of random numbers is for. They never share numbers, so one cannot disturb another. */
const WHO_IS_A_BOT = 0;
const PERSON_TIMES = 1;
const BOT_TIMES = 2;
const THE_DRAW = 3;

/** Numbers from 0 up to 1, the same every time for the same seed and stream (mulberry32). */
function random(seed: number, stream: number): () => number {
  let state = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(stream + 1, 0xc2b2ae35)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The numbers 0 to count - 1 in a random order, every order equally likely (Fisher-Yates). */
function shuffled(count: number, next: () => number): number[] {
  const order = Array.from({ length: count }, (_, index) => index);
  for (let last = count - 1; last > 0; last--) {
    const pick = Math.floor(next() * (last + 1));
    [order[last], order[pick]] = [order[pick], order[last]];
  }
  return order;
}

function check(setup: Setup) {
  const whole = (value: number) => Number.isInteger(value) && value >= 0;
  const span = (value: number) => Number.isFinite(value) && value >= 0;
  if (!Number.isInteger(setup.seed)) throw new RangeError("seed must be a whole number");
  if (!whole(setup.contenders)) throw new RangeError("contenders must be a whole number, 0 or more");
  if (!whole(setup.seats)) throw new RangeError("seats must be a whole number, 0 or more");
  if (!whole(setup.bots) || setup.bots > setup.contenders) throw new RangeError("bots must be a whole number from 0 to contenders");
  if (!span(setup.window) || !span(setup.drawTakes) || !span(setup.gateEvery)) throw new RangeError("times must be 0 or more");
}

/**
 * Who is in the crowd and when each reaches the gate. It is the same for both rules, so they are
 * compared on the same crowd. Raising the number of bots turns more of the same people into bots
 * and leaves everyone else exactly as they were.
 */
export function crowd(setup: Setup): Pick<Contender, "id" | "kind" | "arrivesAt">[] {
  check(setup);
  const bots = new Set(shuffled(setup.contenders, random(setup.seed, WHO_IS_A_BOT)).slice(0, setup.bots));
  const asPerson = random(setup.seed, PERSON_TIMES);
  const asBot = random(setup.seed, BOT_TIMES);

  return Array.from({ length: setup.contenders }, (_, id) => {
    // Both times are drawn for everyone, so a contender's own numbers do not depend on who else is a bot.
    const person = PERSON_FROM - Math.log(1 - asPerson()) * PERSON_MEAN;
    const bot = BOT_FROM + asBot() * (BOT_TO - BOT_FROM);
    const kind: Kind = bots.has(id) ? "bot" : "person";
    return { id, kind, arrivesAt: kind === "bot" ? bot : person };
  });
}

/** Runs one rule on the crowd and says who ends up in which seat. */
export function simulate(setup: Setup, mode: Mode): Outcome {
  const everyone = crowd(setup);
  const byArrival = [...everyone].sort((a, b) => a.arrivesAt - b.arrivesAt || a.id - b.id);
  const arrival = new Array<number>(everyone.length);
  byArrival.forEach((contender, index) => (arrival[contender.id] = index));

  let line = byArrival;
  let drawn = 0;
  let closesAt = 0;
  let opensAt = 0;
  if (mode === "draw") {
    closesAt = setup.window;
    opensAt = setup.window + setup.drawTakes;
    // Those in time are taken by id, not by arrival, so how early someone came plays no part in the draw.
    const inTime = everyone.filter((contender) => contender.arrivesAt <= closesAt);
    const late = byArrival.filter((contender) => contender.arrivesAt > closesAt);
    drawn = inTime.length;
    line = [...shuffled(drawn, random(setup.seed, THE_DRAW)).map((index) => inTime[index]), ...late];
  }

  // One gate, one at a time, in line order. A seat is only ever given out here, and only while one is left.
  const contenders = new Array<Contender>(everyone.length);
  const seats: number[] = [];
  const taken: Tally = { people: 0, bots: 0 };
  let free = opensAt;
  let settledAt = opensAt;
  line.forEach((contender, place) => {
    let entersAt: number | null = null;
    let seat: number | null = null;
    if (seats.length < setup.seats) {
      entersAt = Math.max(free, contender.arrivesAt);
      free = entersAt + setup.gateEvery;
      settledAt = entersAt;
      seat = seats.length;
      seats.push(contender.id);
      taken[contender.kind === "bot" ? "bots" : "people"] += 1;
    }
    contenders[contender.id] = {
      ...contender,
      arrival: arrival[contender.id],
      place,
      drawn: place < drawn,
      entersAt,
      seat,
    };
  });

  return {
    mode,
    setup,
    contenders,
    line: line.map((contender) => contender.id),
    seats,
    taken,
    drawn,
    closesAt,
    opensAt,
    settledAt,
    soldOut: seats.length === setup.seats,
  };
}

/** How many seats people and bots hold at a given moment of an outcome. */
export function takenBy(outcome: Outcome, time: number): Tally {
  const tally: Tally = { people: 0, bots: 0 };
  for (const id of outcome.seats) {
    const { entersAt, kind } = outcome.contenders[id];
    if (entersAt !== null && entersAt <= time) tally[kind === "bot" ? "bots" : "people"] += 1;
  }
  return tally;
}
