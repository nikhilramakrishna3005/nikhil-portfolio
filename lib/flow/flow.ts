/*
 * The hero's particle flow, as arithmetic: a vortex of particles that twists in from the left and
 * converges on the portrait, a ribbon of ordered dots that leaves it on the right, and the pulses
 * that travel through both. It is a port of the approved prototype, whose numbers are kept as they
 * were written: every constant, easing and threshold below is the prototype's.
 *
 * The prototype drew on a fixed canvas of 1774 by 887 pixels. Lengths said to be "in its pixels"
 * are in those. frame.ts turns them into places on the live hero, and the functions here take that
 * frame, so the same arithmetic draws at any size. With the prototype's own frame they give the
 * prototype's own numbers: flow.test.ts holds them to that.
 *
 * Everything in this file is plain arithmetic, so it can be tested without a browser. The drawing
 * is in components/particle-flow.tsx.
 */

/** Seconds the whole motion takes to come round. Every speed below is a whole number of turns in it. */
export const CYCLE = 8;
/** A pulse sets out by itself this often, in seconds, whatever else is going on. */
export const PULSE_EVERY = 4;
/** A pulse sent by a click takes this long to cross, in seconds. */
export const TAP_SECONDS = 2.35;
/** Only this many of the latest clicks are kept. */
export const TAPS_KEPT = 5;
/** The portrait has come together this many seconds after the page loads. */
export const ASSEMBLE_SECONDS = 1.7;
/** A frame never counts for more than this many seconds, so a stall slows the motion and never skips it. */
export const STEP_MOST = 0.055;
/** The moment shown where nothing may move, in seconds. */
export const STILL_AT = 3;
/**
 * As the page starts to scroll the flow fades, and is gone by this share of the first screen. Only
 * then do the portrait's squares set off for the next section.
 */
export const PARTING = 0.07;

/** Particles in the vortex, and lines and dots to a line in the ribbon, on a wide screen. */
export const VORTEX_COUNT = 5700;
export const RIBBON_LINES = 23;
export const RIBBON_DOTS = 87;
/** A phone draws about this share of them. */
export const PHONE_SHARE = 0.4;
export const PHONE_VORTEX = Math.round(VORTEX_COUNT * PHONE_SHARE);
export const PHONE_LINES = 15;
export const PHONE_DOTS = 53;

const TURN = Math.PI * 2;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Slow at both ends. */
export const ease = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const bell = (x: number) => Math.exp(-x * x);

/** The prototype's random numbers: the same ones on every visit, so the vortex is the same vortex. */
export function lehmer(seed = 227): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** What makes one particle of the vortex itself: four numbers from 0 to 1, and all that follows from them alone. */
export type VortexSeeds = {
  count: number;
  u: Float64Array;
  v: Float64Array;
  z: Float64Array;
  b: Float64Array;
  /** How many times it crosses in one cycle: most twice, a few three times. */
  speed: Float64Array;
  /** Where on its strand it sits, in turns. */
  orbit: Float64Array;
  /** How much its strand's twist loosens toward the wide end. */
  twist: Float64Array;
  /** How far out from the axis it flies, against the others. */
  reach: Float64Array;
  /** How far it strays up or down at the wide end, in the prototype's pixels. */
  stray: Float64Array;
  /** Its size and its strength before depth is added. */
  size: Float64Array;
  alpha: Float64Array;
  /** Bit 1: always a cream spark. Bit 2: a spark while a pulse passes. Bit 4: it carries a glow. */
  kind: Uint8Array;
};

export const SPARK = 1;
export const SPARK_IN_PULSE = 2;
export const GLOWS = 4;

/** What makes one square of the portrait fly in as it does: three numbers from 0 to 1. */
export type TileSeeds = { count: number; u: Float64Array; v: Float64Array; z: Float64Array };

let vortexSeeds: VortexSeeds | undefined;
const tileSeeds = new Map<number, TileSeeds>();

/**
 * The particles of the vortex, drawn from the prototype's generator as it drew them: four numbers
 * each, 5,700 times. A phone uses the first of them.
 */
export function seedVortex(): VortexSeeds {
  if (vortexSeeds) return vortexSeeds;
  const count = VORTEX_COUNT;
  const rand = lehmer();
  const make = () => new Float64Array(count);
  const seeds: VortexSeeds = {
    count,
    u: make(),
    v: make(),
    z: make(),
    b: make(),
    speed: make(),
    orbit: make(),
    twist: make(),
    reach: make(),
    stray: make(),
    size: make(),
    alpha: make(),
    kind: new Uint8Array(count),
  };
  for (let i = 0; i < count; i++) {
    seeds.u[i] = rand();
    const v = (seeds.v[i] = rand());
    const z = (seeds.z[i] = rand());
    const b = (seeds.b[i] = rand());
    const strand = i % 3;
    seeds.speed[i] = b > 0.91 ? 3 : 2;
    seeds.orbit[i] = strand / 3 + 0.19 * (v - 0.5);
    seeds.twist[i] = 0.07 * (z - 0.5);
    seeds.reach[i] = 0.54 + 0.54 * v + 0.4 * (z - 0.5) * b ** 6;
    seeds.stray[i] = (b - 0.5) * (17 + Math.pow(z, 5) * 134);
    seeds.size[i] = 0.85 + 1.8 * b;
    seeds.alpha[i] = 0.19 + 0.14 * v;
    seeds.kind[i] = (b > 0.963 || (strand === 2 && v > 0.88) ? SPARK : 0) | (z > 0.55 ? SPARK_IN_PULSE : 0) | (b > 0.986 ? GLOWS : 0);
  }
  return (vortexSeeds = seeds);
}

/** Where the generator stands once the vortex has taken its 22,800 numbers. The squares' numbers start from here. */
export const SEED_AFTER_VORTEX = 1249896679;

/**
 * Three numbers for each square of the portrait, in the order the picture lists them: row by row,
 * as the prototype scanned its tiles. They come from the same generator, after the vortex has
 * taken its own.
 */
export function seedTiles(count: number): TileSeeds {
  const made = tileSeeds.get(count);
  if (made) return made;
  const rand = lehmer(SEED_AFTER_VORTEX);
  const seeds: TileSeeds = { count, u: new Float64Array(count), v: new Float64Array(count), z: new Float64Array(count) };
  for (let i = 0; i < count; i++) {
    seeds.u[i] = rand();
    seeds.v[i] = rand();
    seeds.z[i] = rand();
  }
  tileSeeds.set(count, seeds);
  return seeds;
}

/*
 * Pulses. One sets out every four seconds by itself, and a click sends another. Each is a number
 * from 0 to 1: how far it has come. It enters at the far left, reaches the mouth of the vortex's
 * neck at 0.41, crosses the portrait around 0.5, leaves into the ribbon at 0.582 and runs off it
 * at 1. Everything that answers a pulse asks how near one is to its own place on that line.
 */

/** Where along a pulse's way each thing is. */
export const AT_NECK = 0.415;
export const AT_PORTRAIT = 0.5;
export const AT_RIBBON = 0.582;

export type Pulses = { count: number; at: Float64Array };

export function makePulses(): Pulses {
  return { count: 0, at: new Float64Array(TAPS_KEPT + 1) };
}

/** The pulses under way at `clock` seconds: the one that sets out by itself, and each click's. */
export function readPulses(clock: number, taps: readonly number[], out: Pulses): Pulses {
  const cycles = clock / PULSE_EVERY;
  out.at[0] = cycles - Math.floor(cycles);
  out.count = 1;
  for (let i = 0; i < taps.length && out.count < out.at.length; i++) {
    const at = (clock - taps[i]) / TAP_SECONDS;
    if (at >= 0 && at <= 1) out.at[out.count++] = at;
  }
  return out;
}

/** No pulse at all: for the still frame. */
export function noPulses(out: Pulses): Pulses {
  out.count = 0;
  return out;
}

/** Past this many widths a pulse adds less than a thousandth, and is not looked at. */
const BELL_REACH = 2.7;

/** How strongly the pulses are felt at `x` along their way, 0..1, by something `width` wide. */
export function wave(pulses: Pulses, x: number, width = 0.064): number {
  let sum = 0;
  for (let i = 0; i < pulses.count; i++) {
    const away = (x - pulses.at[i]) / width;
    if (away < BELL_REACH && away > -BELL_REACH) sum += Math.exp(-away * away);
  }
  return sum > 1 ? 1 : sum;
}

/** Where the flow is drawn on the hero. See frame.ts, which works it out from the page. */
export type FlowFrame = {
  /** The hero, in CSS pixels. Everything else is in those, from its top left. */
  width: number;
  height: number;
  /** A CSS pixel of the hero in the prototype's: how much larger the portrait is here than there. */
  unit: number;
  /** The line the flow runs along: the middle of the portrait, down to the collar. */
  cy: number;
  /** The middle of the portrait across. */
  cx: number;
  /** The vortex: where it converges, how long it is, and its three scales: along, across and of a dot. */
  vx: number;
  vLength: number;
  vAlong: number;
  vAcross: number;
  vDot: number;
  /** The ribbon: where it starts, how long it is, and its three scales. */
  rx: number;
  rLength: number;
  rAlong: number;
  rAcross: number;
  rDot: number;
  /** Nothing is drawn above `bandTop` or below `bandBottom`, and dots fade toward each over the given length. */
  bandTop: number;
  bandTopFade: number;
  bandBottom: number;
  bandBottomFade: number;
};

/** The prototype's own frame: the flow where the prototype drew it. */
export const REFERENCE_FRAME: FlowFrame = {
  width: 1774,
  height: 887,
  unit: 1,
  cy: 411,
  cx: 882,
  vx: 698,
  vLength: 680,
  vAlong: 1,
  vAcross: 1,
  vDot: 1,
  rx: 1070,
  rLength: 696,
  rAlong: 1,
  rAcross: 1,
  rDot: 1,
  bandTop: 138,
  bandTopFade: 38,
  bandBottom: 658,
  bandBottomFade: 36,
};

/** What is worked out for each dot, each frame. */
export type Dots = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  size: Float32Array;
  alpha: Float32Array;
  /** 1 where the dot is a cream spark just now. */
  spark: Uint8Array;
  /** The ribbon only: how strongly a pulse is on the dot, 0..1. The vortex: the strength of its glow, or 0. */
  lit: Float32Array;
};

export function makeDots(count: number): Dots {
  return {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    size: new Float32Array(count),
    alpha: new Float32Array(count),
    spark: new Uint8Array(count),
    lit: new Float32Array(count),
  };
}

/** Where a pulse is felt along the vortex, and how wide: it runs from the far end, 0, to the neck, 0.41. */
const VORTEX_PULSE = 0.41;
const VORTEX_PULSE_WIDTH = 0.052;

/**
 * The vortex at `clock` seconds: `count` particles in three strands that twist about the line of
 * flow, wide and loose at the far left and drawn tight where they meet the portrait. Each has a
 * depth, as if the strands turned toward and away from the eye: nearer is larger and brighter.
 *
 * As a pulse passes a particle the vortex contracts there: its radius shrinks by up to 24%, and
 * the particle grows and brightens.
 */
export function stepVortex(seeds: VortexSeeds, count: number, clock: number, pulses: Pulses, frame: FlowFrame, out: Dots): void {
  const turns = clock / CYCLE;
  const t = turns - Math.floor(turns);
  const sway = TURN * t;
  const { vx, vLength, vAlong, vAcross, vDot, cy } = frame;
  const fade = 95 * vAlong;
  // A pulse past the neck no longer touches the vortex. With none on it, none is asked after.
  let felt = false;
  for (let i = 0; i < pulses.count; i++) if (pulses.at[i] < VORTEX_PULSE + VORTEX_PULSE_WIDTH * BELL_REACH) felt = true;
  out.count = count;

  for (let i = 0; i < count; i++) {
    const along = seeds.u[i] + t * seeds.speed[i];
    const q = along - Math.floor(along);
    const d = 1 - q;
    const band = felt ? wave(pulses, VORTEX_PULSE * q, VORTEX_PULSE_WIDTH) : 0;
    const orbit = TURN * (q * 0.87 - t + seeds.orbit[i] + seeds.twist[i] * d);
    const radius = (16 + 175 * Math.pow(d, 0.66)) * seeds.reach[i] * (1 - 0.24 * band);
    const z = Math.sin(orbit) * radius;
    const perspective = 670 / (670 - z);
    const depth = clamp01(0.5 + z / 345);
    const x = vx - vLength * d + z * 0.25 * vAlong;
    const y = cy + (Math.cos(orbit) * radius * perspective + Math.sin(sway + q * 6.28) * 28 * d + seeds.stray[i] * d) * vAcross;
    const alpha = clamp01(q * 6) * clamp01(d * 16) * clamp01(x / fade) * (seeds.alpha[i] + 0.72 * depth);
    const kind = seeds.kind[i];

    out.x[i] = x;
    out.y[i] = y;
    out.size[i] = ((seeds.size[i] + 1.25 * depth) * perspective + band * 0.9) * vDot;
    out.alpha[i] = alpha * (0.9 + 0.65 * band);
    out.spark[i] = kind & SPARK || (band > 0.66 && kind & SPARK_IN_PULSE) ? 1 : 0;
    out.lit[i] = kind & GLOWS ? alpha * 0.6 : 0;
  }
}

/** One line of the ribbon: what follows from which line it is. */
export type RibbonLines = {
  lines: number;
  dots: number;
  /** -1 at the top line to 1 at the bottom. */
  j: Float64Array;
  /** How far the line runs ahead of the middle one. */
  lead: Float64Array;
  /** Its own share of brightness. */
  shade: Float64Array;
  /** How much later a pulse reaches it: the outer lines last. */
  late: Float64Array;
  /** 1 where the line is cream. Every fifth and the two outermost are red. */
  cream: Uint8Array;
};

/** The ribbon's lines. The prototype has 23, numbered -11 to 11; fewer are spread over the same numbers. */
export function ribbonLines(lines = RIBBON_LINES, dots = RIBBON_DOTS): RibbonLines {
  const half = (lines - 1) / 2;
  const made: RibbonLines = {
    lines,
    dots,
    j: new Float64Array(lines),
    lead: new Float64Array(lines),
    shade: new Float64Array(lines),
    late: new Float64Array(lines),
    cream: new Uint8Array(lines),
  };
  for (let line = 0; line < lines; line++) {
    const own = line - half;
    // The line's number among the prototype's 23.
    const k = Math.round((own * 11) / half);
    const j = k / 11;
    made.j[line] = j;
    made.lead[line] = 0.003 * k + 1;
    made.shade[line] = 0.65 + 0.13 * Math.sin(k * 4);
    made.late[line] = 0.034 * j * j;
    made.cream[line] = k % 5 !== 0 && Math.abs(k) !== 11 ? 1 : 0;
  }
  return made;
}

/** How wide a pulse is on the ribbon, and how much of its way the ribbon takes up. */
const RIBBON_PULSE_WIDTH = 0.039;
const RIBBON_PULSE = 0.407;
/**
 * The prototype's dots stood 8 pixels apart along a line, and the largest a pulse made one was
 * 5.75: it filled that share of the way to the next and no more, so a lit stretch stayed a row of
 * dashes. Where the ribbon has less room its dots stand closer, and are held to the same share.
 */
const RIBBON_GAP = 8;
const RIBBON_FILL = 5.75 / RIBBON_GAP;

/**
 * The ribbon at `clock` seconds: lines of evenly spaced dots that leave the portrait together and
 * fan out toward the right edge, rising and falling in a slow wave. Dot `n` of line `line` is at
 * `line * dots + n` in `out`. A pulse runs along it and lifts the dots it is on.
 */
export function stepRibbon(ribbon: RibbonLines, clock: number, pulses: Pulses, frame: FlowFrame, out: Dots): void {
  const turns = clock / CYCLE;
  const t = turns - Math.floor(turns);
  const { rx, rLength, rAcross, rDot, cy } = frame;
  const { lines, dots } = ribbon;
  const gap = rLength / dots;
  const most = gap < RIBBON_GAP * rDot ? RIBBON_FILL * gap : Infinity;
  let felt = false;
  for (let i = 0; i < pulses.count; i++) if (pulses.at[i] > AT_RIBBON - RIBBON_PULSE_WIDTH * BELL_REACH) felt = true;
  out.count = lines * dots;

  for (let line = 0; line < lines; line++) {
    const j = ribbon.j[line];
    const lead = ribbon.lead[line];
    const shade = ribbon.shade[line];
    const late = AT_RIBBON + ribbon.late[line];
    const cream = ribbon.cream[line];
    for (let n = 0; n < dots; n++) {
      const along = n / dots + t * 2 + lead;
      const d = along - Math.floor(along);
      const p = felt ? wave(pulses, late + RIBBON_PULSE * d, RIBBON_PULSE_WIDTH) : 0;
      const phase = TURN * (d * 0.88 - t);
      const spread = 24 + 153 * ease(d * 1.24);
      const at = line * dots + n;
      out.x[at] = rx + rLength * d;
      out.y[at] = cy + (spread * j + Math.sin(phase + 0.88 * j) * d * 49 + Math.sin(d * 4.3) * 19 + p * j * 19) * rAcross;
      out.size[at] = Math.min((2.6 + 1.05 * Math.cos(phase + j) + p * 2.1) * rDot, most);
      out.alpha[at] = clamp01(d * 12) * clamp01((1 - d) * 6) * (shade + 0.21 * Math.cos(phase + 1.72 * j)) * (1 + 1.18 * p);
      out.spark[at] = cream || p > 0.73 ? 1 : 0;
      out.lit[at] = p;
    }
  }
}

/** How strong a lit ribbon dot's streak is, how long in the prototype's pixels, and which dots have one. */
export const streakAlpha = (alpha: number, p: number) => (0.4 * alpha * p) / (1 + 1.18 * p);
export const STREAK_FROM = 0.1;
export const STREAK_LENGTH = 16;
/** How strong the glow on a lit ribbon dot is, given how far along its line the dot is, and which dots have one. */
export const ribbonGlow = (p: number, d: number) => p * p * 0.57 * clamp01(d * 14) * clamp01((1 - d) * 8);
export const RIBBON_GLOW_FROM = 0.17;

/*
 * The portrait coming together. Each square flies in from the left on a curved path and locks into
 * its place. The left columns land first; each square is then later by an amount of its own and by
 * how far it is from the line of flow. The prototype's tiles were 5 pixels apart over a region 405
 * wide that began 20 pixels left of the portrait, and the picture's rows ran from 222 above the
 * line of flow to 218 below it.
 */

/** How far across the prototype's tile region a column of the picture is, 0..1. The scan crosses by the same measure. */
export function laneOf(col: number, cols: number): number {
  return (20 + (col * 350) / Math.max(cols - 1, 1)) / 405;
}

/** How far a row of the picture is from the line of flow, as the prototype measured it: 0 on the line, about 0.9 at the top. */
export function offLineOf(row: number, rows: number): number {
  return Math.abs((row * 440) / Math.max(rows - 1, 1) - 222) / 244;
}

/** The picture's squares, as far as their flight needs to know them. */
export type Tiles = { count: number; cols: number; col: ArrayLike<number>; row: ArrayLike<number> };

/** When each square lands, in seconds from the start, and the squares in the order they land. */
export type Landings = { at: Float32Array; order: Uint16Array };

const landings = new WeakMap<Tiles, Landings>();

/**
 * When each square of a picture lands. The picture's rows are taken to run from its first to the
 * last that has a square in it: in the portrait, from the top of his hair to the foot of his collar.
 * Worked out once for a picture, and the same on every visit.
 */
export function arrivals(tiles: Tiles): Landings {
  const made = landings.get(tiles);
  if (made) return made;
  const seeds = seedTiles(tiles.count);
  let rows = 1;
  for (let i = 0; i < tiles.count; i++) rows = Math.max(rows, tiles.row[i] + 1);
  const at = new Float32Array(tiles.count);
  for (let i = 0; i < tiles.count; i++) {
    at[i] = 0.52 + 0.63 * laneOf(tiles.col[i], tiles.cols) + 0.36 * seeds.u[i] + 0.15 * offLineOf(tiles.row[i], rows);
  }
  const order = Uint16Array.from(at.keys()).sort((a, b) => at[a] - at[b]);
  const found = { at, order };
  landings.set(tiles, found);
  return found;
}

/** A square on its way, at one moment. */
export type Flight = {
  /** Its top left, in the frame's pixels. */
  x: number;
  y: number;
  /** The side of the dot it is drawn as, against the side of the square it becomes: about a third at first, 1 on landing. */
  grown: number;
  /** How much of the dot is there, 0..1, and how much of the square in its real colour over it. */
  dot: number;
  square: number;
  /** 1 where the dot is cream, 0 where red. */
  spark: number;
  /** The streak it trails: how long, toward the left, and how strong. 0 for most squares. */
  trail: number;
  trailAlpha: number;
};

export function makeFlight(): Flight {
  return { x: 0, y: 0, grown: 0, dot: 0, square: 0, spark: 0, trail: 0, trailAlpha: 0 };
}

/**
 * Where square `i` is `time` seconds in, on its way to `homeX`, `homeY`, if it lands at `arrival`.
 * It starts as a small dot off the left edge, grows as it comes, takes its real colour over the
 * last third of the way and is at home, whole, when it lands.
 */
export function flightOf(seeds: TileSeeds, i: number, time: number, arrival: number, homeX: number, homeY: number, frame: FlowFrame, out: Flight): Flight {
  const u = seeds.u[i];
  const v = seeds.v[i];
  const z = seeds.z[i];
  const f = clamp01(time / arrival);
  const q = 1 - (1 - f) ** 2;
  const away = 1 - q;
  const along = frame.vAlong;
  const x = mix((-350 + v * 390) * along, homeX, q);
  const y = mix(frame.cy + (z - 0.5) * 248 * frame.vAcross, homeY, q ** 4) + Math.sin(TURN * (v + away * 1.2)) * away * 95 * frame.vAcross;
  const seen = ease(f * 4) * clamp01((x - 10 * along) / (120 * along)) * clamp01((frame.width - 14 * along - x) / (120 * along));
  const square = ease((f - 0.66) / 0.34);
  const rest = seen * (1 - square);
  out.x = x;
  out.y = y;
  out.grown = (1.45 + q * 3.1) / 4.55;
  out.square = square;
  out.dot = rest * (0.38 + 0.55 * q);
  out.spark = q > 0.84 + 0.13 * z || u > 0.88 ? 1 : 0;
  out.trail = v > 0.79 ? (2 + away * 67) * along : 0;
  out.trailAlpha = 0.39 * rest;
  return out;
}

/** How strongly the scan lights a column of the portrait: a pulse crosses it from left to right. */
export function scanOf(pulses: Pulses, lane: number): number {
  return wave(pulses, 0.425 + 0.15 * lane, 0.025);
}

/** The light the pulses throw: on the whole portrait, at the vortex's neck and where the ribbon leaves. */
export const scanLight = (pulses: Pulses) => wave(pulses, AT_PORTRAIT, 0.063);
/** `since` is seconds since the portrait began to come together: the neck flares once as it does. */
export const neckFlare = (pulses: Pulses, since: number) => 0.18 + 0.76 * wave(pulses, AT_NECK, 0.047) + 0.32 * bell((since - 0.64) / 0.28);
export const ribbonFlare = (pulses: Pulses) => 0.18 + 0.8 * wave(pulses, AT_RIBBON, 0.05);

/** How much of a pulse's comet shows: it fades in over the first tenth of its way and out over the last. */
export const cometAlpha = (at: number) => clamp01(at * 10) * clamp01((1 - at) * 10);

/**
 * The pointer pushes dots away and lifts them: by how much, 0..1, for a dot `dx`, `dy` from it.
 * `reach` is the square of how far it reaches. The dot moves by this share of its distance, so one
 * right under the pointer stays and those around it open out.
 */
export function pushOf(dx: number, dy: number, reach: number): number {
  const near = 1 - (dx * dx + dy * dy) / reach;
  return near <= 0 ? 0 : near * near;
}

/** The pointer's reach in the prototype's pixels, squared, and how much it lifts a dot right under it. */
export const POINTER_REACH = 31000;
export const POINTER_LIFT = 0.4;
