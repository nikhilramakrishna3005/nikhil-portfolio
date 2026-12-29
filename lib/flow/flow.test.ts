import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  arrivals,
  ASSEMBLE_SECONDS,
  cometAlpha,
  flightOf,
  type FlowFrame,
  GLOWS,
  laneOf,
  lehmer,
  makeDots,
  makeFlight,
  makePulses,
  neckFlare,
  noPulses,
  PHONE_DOTS,
  PHONE_LINES,
  PHONE_SHARE,
  PHONE_VORTEX,
  POINTER_REACH,
  PULSE_EVERY,
  type Pulses,
  pushOf,
  readPulses,
  REFERENCE_FRAME,
  RIBBON_DOTS,
  RIBBON_LINES,
  ribbonFlare,
  ribbonLines,
  scanLight,
  scanOf,
  SEED_AFTER_VORTEX,
  seedTiles,
  seedVortex,
  stepRibbon,
  stepVortex,
  TAP_SECONDS,
  TAPS_KEPT,
  type Tiles,
  VORTEX_COUNT,
  wave,
} from "./flow.ts";
import { bandAlpha, flowFrame, placeRule, REF_CELL, REF_PORTRAIT, ruleAlpha, RULE_ABOVE, RULE_SHORT, type HeroBox } from "./frame.ts";
import { FLOW_PALETTES } from "./palette.ts";
import file from "../portrait/portrait-pixels.json" with { type: "json" };

/*
 * The prototype's own arithmetic, copied from its script as it is written there, to hold the port to.
 */
const pi = Math.PI * 2;
const cl = (x: number) => Math.max(0, Math.min(1, x));
const refEase = (x: number) => cl(x) ** 2 * (3 - 2 * cl(x));
const refBell = (x: number) => Math.exp(-x * x);
const refWave = (phases: number[]) => (x: number, width = 0.064) => {
  let v = 0;
  for (const p of phases) v += refBell((x - p) / width);
  return cl(v);
};
/** Its particles: four numbers each from its generator, seed 227. */
function refParts(): number[][] {
  let seed = 227;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 5700 }, () => [rand(), rand(), rand(), rand()]);
}
/** Its pulses at `clock` seconds, with clicks at the given moments. */
function refPhases(clock: number, taps: number[] = []): number[] {
  const t = (clock % 8) / 8;
  return [(t * 2) % 1, ...taps.map((b) => (clock - b) / 2.35)].filter((x) => x >= 0 && x <= 1);
}
function refParticle(parts: number[][], i: number, clock: number, phases: number[]) {
  const t = (clock % 8) / 8;
  const turn = pi * t;
  const wave = refWave(phases);
  const [u, v, z, b] = parts[i];
  const q = (u + t * (b > 0.91 ? 3 : 2)) % 1;
  const d = 1 - q;
  const band = wave(0.41 * q, 0.052);
  const strand = i % 3;
  const orbit = pi * (q * 0.87 - t + strand / 3 + 0.19 * (v - 0.5) + 0.07 * (z - 0.5) * d);
  const radius = (16 + 175 * Math.pow(d, 0.66)) * (0.54 + 0.54 * v + 0.4 * (z - 0.5) * b ** 6) * (1 - 0.24 * band);
  const Z = Math.sin(orbit) * radius;
  const perspective = 670 / (670 - Z);
  const depth = cl(0.5 + Z / 345);
  const x = 698 - 680 * d + Z * 0.25;
  const y = 411 + Math.cos(orbit) * radius * perspective + Math.sin(turn + q * 6.28) * 28 * d + (b - 0.5) * (17 + Math.pow(z, 5) * 134) * d;
  const a = cl(q * 6) * cl(d * 16) * cl(x / 95) * (0.19 + 0.72 * depth + 0.14 * v);
  const r = (0.85 + 1.8 * b + 1.25 * depth) * perspective;
  return {
    x,
    y,
    size: r + band * 0.9,
    alpha: a * (0.9 + 0.65 * band),
    spark: b > 0.963 || (band > 0.66 && z > 0.55) || (strand === 2 && v > 0.88),
    glow: b > 0.986 ? a * 0.6 : 0,
    band,
    radius,
  };
}
function refRibbonDot(k: number, n: number, clock: number, phases: number[]) {
  const t = (clock % 8) / 8;
  const wave = refWave(phases);
  const j = k / 11;
  const d = (n / 87 + t * 2 + 0.003 * k + 1) % 1;
  const p = wave(0.582 + 0.407 * d + 0.034 * j * j, 0.039);
  const x = 1070 + 696 * d;
  const phase = pi * (d * 0.88 - t);
  const spread = 24 + 153 * refEase(d * 1.24);
  const y = 411 + spread * j + Math.sin(phase + 0.88 * j) * d * 49 + Math.sin(d * 4.3) * 19 + p * j * 19;
  const a = cl(d * 12) * cl((1 - d) * 6) * (0.65 + 0.21 * Math.cos(phase + 1.72 * j) + 0.13 * Math.sin(k * 4));
  const r = 2.6 + 1.05 * Math.cos(phase + j) + p * 2.1;
  return { x, y, size: r, alpha: a * (1 + 1.18 * p), spark: (k % 5 !== 0 && Math.abs(k) !== 11) || p > 0.73, p };
}

/** Close enough: the port leaves out a pulse's far tails, under a thousandth of its light, and keeps positions as 32-bit numbers. */
const near = (actual: number, expected: number, within: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual} is not within ${within} of ${expected}`);

const pulsesAt = (clock: number, taps: number[] = []): Pulses => readPulses(clock, taps, makePulses());

/** The picture the site draws, as far as its flight needs it. */
function portraitTiles(): Tiles {
  const col: number[] = [];
  const row: number[] = [];
  // As lib/portrait/picture.ts reads it: down to the foot of the collar, the last row with more than two squares.
  let last = file.rows - 1;
  while (last >= 0 && [...file.grid[last]].filter((cell) => cell !== "0").length <= 2) last--;
  file.grid.forEach((line, r) => {
    if (r > last) return;
    [...line].forEach((cell, c) => {
      if (cell === "0") return;
      col.push(c);
      row.push(r);
    });
  });
  return { count: col.length, cols: file.cols, col, row };
}

describe("the prototype's numbers", () => {
  test("it draws exactly as many particles and dots as the prototype", () => {
    assert.equal(VORTEX_COUNT, 5700);
    assert.equal(RIBBON_LINES * RIBBON_DOTS, 2001);
    assert.equal(RIBBON_LINES, 23);
    assert.equal(RIBBON_DOTS, 87);
  });

  test("a phone draws about 40% of them", () => {
    assert.equal(PHONE_SHARE, 0.4);
    near(PHONE_VORTEX / VORTEX_COUNT, 0.4, 0.005, "the vortex");
    near((PHONE_LINES * PHONE_DOTS) / (RIBBON_LINES * RIBBON_DOTS), 0.4, 0.02, "the ribbon");
    assert.equal(PHONE_LINES % 2, 1, "an odd number of lines, so one runs down the middle");
  });

  test("the squares' numbers start where the vortex's end", () => {
    const rand = lehmer();
    for (let i = 0; i < VORTEX_COUNT * 4; i++) rand();
    const from = lehmer(SEED_AFTER_VORTEX);
    for (let i = 0; i < 5; i++) assert.equal(from(), rand());
  });

  test("the random numbers are the prototype's own", () => {
    const parts = refParts();
    const seeds = seedVortex();
    assert.equal(seeds.count, 5700);
    for (const i of [0, 1, 2, 999, 5699]) {
      assert.equal(seeds.u[i], parts[i][0]);
      assert.equal(seeds.v[i], parts[i][1]);
      assert.equal(seeds.z[i], parts[i][2]);
      assert.equal(seeds.b[i], parts[i][3]);
    }
    const rand = lehmer();
    assert.equal(rand(), (227 * 16807) / 2147483647);
  });

  test("the squares take their numbers after the vortex has taken its own", () => {
    let seed = 227;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5700 * 4; i++) rand();
    const tiles = seedTiles(12);
    for (let i = 0; i < 12; i++) {
      assert.equal(tiles.u[i], rand());
      assert.equal(tiles.v[i], rand());
      assert.equal(tiles.z[i], rand());
    }
  });

  test("the colours on dark are the prototype's", () => {
    const dark = FLOW_PALETTES.dark;
    assert.equal(dark.dot, "#ff2838");
    assert.equal(dark.spark, "#ffeddb");
    assert.equal(dark.scan, "#ff7542");
    assert.equal(dark.scanAlpha, 0.58);
    assert.deepEqual(dark.glow, ["#ff3626", "#f2151e66", "#d4031000"]);
    assert.equal(dark.head, "#fff3e6");
    assert.equal(dark.additive, true);
    assert.equal(dark.glowStrength, 1);
  });

  test("on paper nothing is added: the dots are a darker red, and glows are weaker", () => {
    const light = FLOW_PALETTES.light;
    assert.equal(light.additive, false);
    assert.ok(light.glowStrength < 1);
    const red = (hex: string) => parseInt(hex.slice(1, 3), 16);
    assert.ok(red(light.dot) < red(FLOW_PALETTES.dark.dot));
  });
});

describe("pulses", () => {
  test("one sets out every four seconds, whatever else goes on", () => {
    assert.equal(PULSE_EVERY, 4);
    for (const clock of [0, 1, 3.9, 4, 6.5, 8, 21.25, 4001.5]) {
      const pulses = pulsesAt(clock);
      assert.equal(pulses.count, 1);
      near(pulses.at[0], (clock % 4) / 4, 1e-9, `at ${clock}s`);
      near(pulses.at[0], refPhases(clock)[0], 1e-9, `the prototype's, at ${clock}s`);
    }
  });

  test("a click adds one that lasts 2.35 seconds", () => {
    assert.equal(TAP_SECONDS, 2.35);
    assert.equal(pulsesAt(10, [9]).count, 2);
    near(pulsesAt(10, [9]).at[1], 1 / 2.35, 1e-9, "a second in");
    assert.equal(pulsesAt(11.35, [9]).count, 2, "still there at the last moment");
    assert.equal(pulsesAt(11.36, [9]).count, 1, "gone after");
  });

  test("at most the last five clicks are kept", () => {
    assert.equal(TAPS_KEPT, 5);
    const pulses = pulsesAt(10, [9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7]);
    assert.equal(pulses.count, TAPS_KEPT + 1);
  });

  test("the port's measure of a pulse is the prototype's, to a thousandth", () => {
    const clock = 5.3;
    const taps = [4.1, 5.0];
    const pulses = pulsesAt(clock, taps);
    const ref = refWave(refPhases(clock, taps));
    for (let x = 0; x <= 1; x += 0.013) {
      near(wave(pulses, x), ref(x), 2e-3, `at ${x.toFixed(3)}`);
      near(wave(pulses, x, 0.039), ref(x, 0.039), 2e-3, `narrow, at ${x.toFixed(3)}`);
    }
  });

  test("with no pulse nothing is lit", () => {
    const none = noPulses(makePulses());
    assert.equal(wave(none, 0.5), 0);
    assert.equal(scanLight(none), 0);
    assert.equal(ribbonFlare(none), 0.18);
  });

  test("the flares, the scan and the comet keep step with one pulse", () => {
    // The pulse that sets out at 0: its comet is half way as the scan is at its strongest.
    const at = (clock: number) => pulsesAt(clock);
    const strongest = (measure: (pulses: Pulses) => number) => {
      let best = 0;
      let when = 0;
      for (let clock = 0; clock < 4; clock += 0.01) {
        const value = measure(at(clock));
        if (value > best) {
          best = value;
          when = clock;
        }
      }
      return when;
    };
    const neck = strongest((pulses) => neckFlare(pulses, 1e6));
    const scan = strongest(scanLight);
    const leaving = strongest(ribbonFlare);
    near(neck, 0.415 * 4, 0.011, "the neck flares");
    near(scan, 0.5 * 4, 0.011, "the scan");
    near(leaving, 0.582 * 4, 0.011, "the ribbon's flare");
    assert.ok(neck < scan && scan < leaving, "in that order");
    assert.equal(cometAlpha(0), 0);
    assert.equal(cometAlpha(0.5), 1);
    assert.equal(cometAlpha(1), 0);
  });

  test("the scan crosses the portrait from left to right", () => {
    const peak = (lane: number) => {
      let best = 0;
      let when = 0;
      for (let clock = 1; clock < 3; clock += 0.005) {
        const value = scanOf(pulsesAt(clock), lane);
        if (value > best) {
          best = value;
          when = clock;
        }
      }
      return when;
    };
    assert.ok(peak(laneOf(0, 69)) < peak(laneOf(34, 69)));
    assert.ok(peak(laneOf(34, 69)) < peak(laneOf(68, 69)));
  });
});

describe("the vortex", () => {
  const parts = refParts();
  const seeds = seedVortex();

  for (const [clock, taps] of [
    [0.3, []],
    [1.7, []],
    [2.5, []],
    [5, []],
    [7.99, []],
    [13.4, [12.6, 13.1]],
  ] as [number, number[]][]) {
    test(`is the prototype's at ${clock}s${taps.length ? ", with clicks" : ""}`, () => {
      const out = makeDots(VORTEX_COUNT);
      stepVortex(seeds, VORTEX_COUNT, clock, pulsesAt(clock, taps), REFERENCE_FRAME, out);
      const phases = refPhases(clock, taps);
      for (let i = 0; i < VORTEX_COUNT; i++) {
        const ref = refParticle(parts, i, clock, phases);
        near(out.x[i], ref.x, 0.02, `x of ${i}`);
        near(out.y[i], ref.y, 0.3, `y of ${i}`);
        near(out.size[i], ref.size, 5e-3, `size of ${i}`);
        near(out.alpha[i], ref.alpha, 3e-3, `alpha of ${i}`);
        near(out.lit[i], ref.glow, 3e-3, `glow of ${i}`);
        // A spark that depends on the pulse may differ only right at its threshold.
        if (Math.abs(ref.band - 0.66) > 2e-3) assert.equal(out.spark[i], ref.spark ? 1 : 0, `spark of ${i}`);
      }
    });
  }

  test("has three strands", () => {
    const strands = new Set<number>();
    for (let i = 0; i < 30; i++) strands.add(Math.round((seeds.orbit[i] - 0.19 * (seeds.v[i] - 0.5)) * 3));
    assert.deepEqual([...strands].sort(), [0, 1, 2]);
  });

  test("contracts as a pulse passes: its radius shrinks by up to 24%, and each particle grows and brightens", () => {
    // A pulse a third of the way along the vortex, and the same moment with none.
    const clock = 0.41 * 0.5 * 4;
    const withPulse = makeDots(VORTEX_COUNT);
    const without = makeDots(VORTEX_COUNT);
    stepVortex(seeds, VORTEX_COUNT, clock, pulsesAt(clock), REFERENCE_FRAME, withPulse);
    stepVortex(seeds, VORTEX_COUNT, clock, noPulses(makePulses()), REFERENCE_FRAME, without);
    const phases = refPhases(clock);
    let most = 0;
    // Among the particles the pulse is well on: how large and how strong they are, with it and without.
    const sum = { size: 0, sizeLit: 0, alpha: 0, alphaLit: 0 };
    for (let i = 0; i < VORTEX_COUNT; i++) {
      const lit = refParticle(parts, i, clock, phases);
      const plain = refParticle(parts, i, clock, []);
      if (lit.band === 0) continue;
      most = Math.max(most, lit.band);
      near(lit.radius / plain.radius, 1 - 0.24 * lit.band, 1e-9, `radius of ${i}`);
      assert.ok(lit.radius / plain.radius >= 0.76 - 1e-9, "never by more than 24%");
      if (lit.band < 0.8) continue;
      sum.size += without.size[i];
      sum.sizeLit += withPulse.size[i];
      sum.alpha += without.alpha[i];
      sum.alphaLit += withPulse.alpha[i];
    }
    assert.ok(most > 0.99, "some particle is right on the pulse");
    assert.ok(sum.sizeLit > sum.size * 1.1, "they grow");
    assert.ok(sum.alphaLit > sum.alpha * 1.4, "they brighten");
  });

  test("a phone's fewer particles are the first of the same ones", () => {
    const all = makeDots(VORTEX_COUNT);
    const few = makeDots(VORTEX_COUNT);
    const pulses = pulsesAt(2.2);
    stepVortex(seeds, VORTEX_COUNT, 2.2, pulses, REFERENCE_FRAME, all);
    stepVortex(seeds, PHONE_VORTEX, 2.2, pulses, REFERENCE_FRAME, few);
    assert.equal(few.count, PHONE_VORTEX);
    for (let i = 0; i < PHONE_VORTEX; i += 7) assert.equal(few.x[i], all.x[i]);
  });

  test("only a few carry a glow", () => {
    let glows = 0;
    for (let i = 0; i < VORTEX_COUNT; i++) if (seeds.kind[i] & GLOWS) glows++;
    assert.ok(glows > 40 && glows < 130, `${glows}`);
  });
});

describe("the ribbon", () => {
  const ribbon = ribbonLines();

  for (const [clock, taps] of [
    [0.3, []],
    [2.5, []],
    [3.5, []],
    [5, []],
    [13.4, [12.6]],
  ] as [number, number[]][]) {
    test(`is the prototype's at ${clock}s${taps.length ? ", with a click" : ""}`, () => {
      const out = makeDots(RIBBON_LINES * RIBBON_DOTS);
      stepRibbon(ribbon, clock, pulsesAt(clock, taps), REFERENCE_FRAME, out);
      const phases = refPhases(clock, taps);
      assert.equal(out.count, 2001);
      for (let k = -11; k <= 11; k++) {
        for (let n = 0; n < 87; n++) {
          const ref = refRibbonDot(k, n, clock, phases);
          const at = (k + 11) * 87 + n;
          near(out.x[at], ref.x, 0.02, `x of ${k}, ${n}`);
          near(out.y[at], ref.y, 0.1, `y of ${k}, ${n}`);
          near(out.size[at], ref.size, 6e-3, `size of ${k}, ${n}`);
          near(out.alpha[at], ref.alpha, 5e-3, `alpha of ${k}, ${n}`);
          near(out.lit[at], ref.p, 2e-3, `pulse on ${k}, ${n}`);
          if (Math.abs(ref.p - 0.73) > 2e-3) assert.equal(out.spark[at], ref.spark ? 1 : 0, `spark of ${k}, ${n}`);
        }
      }
    });
  }

  test("every fifth line and the two outermost are red, the rest cream", () => {
    const red = [...ribbon.cream].flatMap((cream, line) => (cream ? [] : [line - 11]));
    assert.deepEqual(red, [-11, -10, -5, 0, 5, 10, 11]);
  });

  test("with less room than the prototype's, a lit dot still leaves a gap to the next on its line", () => {
    // The ribbon at 1440 wide: two thirds as long, its dots nearly the prototype's size.
    const tight = { ...REFERENCE_FRAME, rLength: 696 * 0.66, rAlong: 0.66, rDot: 0.94 };
    const gap = tight.rLength / RIBBON_DOTS;
    const lit = makeDots(RIBBON_LINES * RIBBON_DOTS);
    const plain = makeDots(RIBBON_LINES * RIBBON_DOTS);
    const roomy = makeDots(RIBBON_LINES * RIBBON_DOTS);
    stepRibbon(ribbon, 2.5, pulsesAt(2.5), tight, lit);
    stepRibbon(ribbon, 2.5, noPulses(makePulses()), tight, plain);
    stepRibbon(ribbon, 2.5, noPulses(makePulses()), { ...tight, rLength: 696 }, roomy);
    let most = 0;
    let swollen = 0;
    for (let at = 0; at < lit.count; at++) {
      most = Math.max(most, lit.size[at]);
      if (lit.lit[at] > 0.5) swollen++;
      // A dot no pulse is on is as large as it would be with all the room there is.
      assert.equal(plain.size[at], roomy.size[at]);
    }
    assert.ok(swollen > 50, "the pulse is on the ribbon");
    near(most, (5.75 / 8) * gap, 1e-6, "the largest fills what the prototype's largest did");
    assert.ok(gap - most > 1.4, "and leaves more than a pixel dark");
  });

  test("a phone's fewer lines fan out as far", () => {
    const few = ribbonLines(PHONE_LINES, PHONE_DOTS);
    assert.equal(few.j[0], -1);
    assert.equal(few.j[PHONE_LINES - 1], 1);
    assert.equal(few.j[(PHONE_LINES - 1) / 2], 0);
    assert.equal(few.cream[0], 0);
    assert.equal(few.cream[PHONE_LINES - 1], 0);
  });
});

describe("the portrait coming together", () => {
  const tiles = portraitTiles();
  const flight = arrivals(tiles);
  const seeds = seedTiles(tiles.count);

  test("every square has landed by 1.7 seconds, and none before half a second", () => {
    assert.equal(ASSEMBLE_SECONDS, 1.7);
    assert.equal(flight.at.length, tiles.count);
    for (const at of flight.at) assert.ok(at >= 0.52 && at < ASSEMBLE_SECONDS, `${at}`);
  });

  test("the arrival is the prototype's: the left columns first, then by a number of its own and by distance from the line of flow", () => {
    for (let i = 0; i < tiles.count; i += 37) {
      // The prototype's tile for this square: 5 pixels a column from 705, and rows from 188 to 628.
      const x = 705 + (tiles.col[i] * 350) / 68;
      const y = 188 + (tiles.row[i] * 440) / 83;
      const arrival = 0.52 + (0.63 * (x - 685)) / 405 + 0.36 * seeds.u[i] + (0.15 * Math.abs(y - 410)) / 244;
      near(flight.at[i], arrival, 1e-5, `square ${i}`);
    }
    const mean = (pick: (col: number) => boolean) => {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < tiles.count; i++) {
        if (!pick(tiles.col[i])) continue;
        sum += flight.at[i];
        count++;
      }
      return sum / count;
    };
    assert.ok(mean((col) => col < 23) < mean((col) => col >= 23 && col < 46));
    assert.ok(mean((col) => col >= 23 && col < 46) < mean((col) => col >= 46));
  });

  test("the order is the order of landing, and is the same each time", () => {
    for (let k = 1; k < tiles.count; k++) assert.ok(flight.at[flight.order[k - 1]] <= flight.at[flight.order[k]]);
    assert.equal(new Set(flight.order).size, tiles.count);
    assert.equal(arrivals(tiles), flight);
  });

  test("a square's flight is the prototype's", () => {
    const frame: FlowFrame = { ...REFERENCE_FRAME, cy: 410 };
    const out = makeFlight();
    for (let i = 0; i < tiles.count; i += 53) {
      const [u, v, z] = [seeds.u[i], seeds.v[i], seeds.z[i]];
      const x = 705 + tiles.col[i] * 5;
      const y = 188 + tiles.row[i] * 5;
      for (const time of [0.05, 0.3, 0.7, 1.0, 1.4]) {
        const arrival = flight.at[i];
        const f = cl(time / arrival);
        const q = 1 - (1 - f) ** 2;
        const dist = 1 - q;
        const X = -350 + v * 390 + (x - (-350 + v * 390)) * q;
        const Y = 410 + (z - 0.5) * 248 + (y - (410 + (z - 0.5) * 248)) * q ** 4 + Math.sin(pi * (v + dist * 1.2)) * dist * 95;
        let opacity = refEase(f * 4) * cl((X - 10) / 120) * cl((1760 - X) / 120);
        const blend = refEase((f - 0.66) / 0.34);
        opacity *= 1 - blend;
        flightOf(seeds, i, time, arrival, x, y, frame, out);
        near(out.x, X, 1e-6, "x");
        near(out.y, Y, 1e-6, "y");
        near(out.square, blend, 1e-9, "the square's share");
        near(out.dot, opacity * (0.38 + 0.55 * q), 1e-9, "the dot's share");
        near(out.grown * 4.55, 1.45 + q * 3.1, 1e-9, "the dot's size");
        assert.equal(out.spark, q > 0.84 + 0.13 * z || u > 0.88 ? 1 : 0);
        near(out.trail, v > 0.79 ? 2 + dist * 67 : 0, 1e-9, "the trail");
        near(out.trailAlpha, 0.39 * opacity, 1e-9, "the trail's share");
      }
    }
  });

  test("a square starts as a small dot off to the left, and is at home, whole, when it lands", () => {
    const out = makeFlight();
    for (let i = 0; i < tiles.count; i += 101) {
      flightOf(seeds, i, 0, flight.at[i], 900, 400, REFERENCE_FRAME, out);
      assert.ok(out.x < 41, "left of the page's edge, or just inside it");
      assert.equal(out.dot, 0);
      assert.equal(out.square, 0);
      near(out.grown, 1.45 / 4.55, 1e-9, "a third of a square");
      flightOf(seeds, i, flight.at[i], flight.at[i], 900, 400, REFERENCE_FRAME, out);
      near(out.x, 900, 1e-9, "at home across");
      near(out.y, 400, 1e-9, "at home down");
      assert.equal(out.square, 1);
      assert.equal(out.dot, 0);
      assert.equal(out.grown, 1);
    }
  });
});

describe("the pointer", () => {
  test("pushes and lifts dots within its reach, and none beyond", () => {
    const reach = Math.sqrt(POINTER_REACH);
    near(reach, 176, 0.1, "the reach");
    assert.equal(pushOf(0, 0, POINTER_REACH), 1);
    assert.equal(pushOf(reach, 0, POINTER_REACH), 0);
    assert.equal(pushOf(reach + 50, 20, POINTER_REACH), 0);
    // The prototype's own measure.
    for (const [dx, dy] of [
      [30, 40],
      [-90, 12],
      [100, 100],
    ]) {
      near(pushOf(dx, dy, POINTER_REACH), cl(1 - (dx * dx + dy * dy) / 31000) ** 2, 1e-12, `${dx}, ${dy}`);
    }
  });
});

describe("where the flow goes on the page", () => {
  /** The prototype's picture of the hero. */
  const prototype: HeroBox = { width: 1774, height: 887, ...REF_PORTRAIT, cell: REF_CELL, ceiling: 124, floor: 665 };
  /** The live hero, measured in a browser: 1440 by 900, 1905 by 955, an upright tablet and a phone. */
  const live: Record<string, HeroBox> = {
    "1440x900": { width: 1440, height: 900, left: 478, right: 961, top: 123, bottom: 711, cell: 7, ceiling: 106.5, floor: 728 },
    "1905x955": { width: 1905, height: 955, left: 711, right: 1194, top: 170, bottom: 758, cell: 7, ceiling: 140, floor: 791 },
    "768x1024": { width: 768, height: 1024, left: 177, right: 591, top: 216, bottom: 720, cell: 6, ceiling: 176, floor: 731 },
    "390x844": { width: 390, height: 844, left: 57, right: 333, top: 219, bottom: 555, cell: 4, ceiling: 204, floor: 567.5 },
  };

  test("on the prototype's own picture it is where the prototype drew it", () => {
    const frame = flowFrame(prototype);
    for (const key of Object.keys(REFERENCE_FRAME) as (keyof FlowFrame)[]) near(frame[key], REFERENCE_FRAME[key], 1e-9, key);
  });

  for (const [name, box] of Object.entries(live)) {
    test(`at ${name} the vortex runs from the left edge to the portrait, and the ribbon from the portrait to the right edge`, () => {
      const frame = flowFrame(box);
      const tall = box.bottom - box.top;
      // The far end of each is as near the screen's edge as the prototype's was, in proportion.
      near(frame.vx - frame.vLength, 18 * frame.vAlong, 1e-6, "the vortex's far end");
      assert.ok(frame.vx - frame.vLength >= 0 && frame.vx - frame.vLength < 0.03 * box.width);
      near(box.width - (frame.rx + frame.rLength), 8 * frame.rAlong, 1e-6, "the ribbon's far end");
      assert.ok(frame.rx + frame.rLength <= box.width, "nothing past the right edge");
      // They meet the portrait at its sides, or over its hair where there is little room beside it.
      assert.ok(frame.vx <= box.left + 0.25 * (box.right - box.left) && frame.vx >= box.left - 2 * box.cell);
      assert.ok(frame.rx >= box.right - 0.25 * (box.right - box.left) && frame.rx <= box.right + 3 * box.cell);
      // Level with the portrait.
      near(frame.cy, (box.top + box.bottom) / 2, box.cell, "the line of flow");
      // Never wider than the portrait is scaled, nor than the room over and under it.
      assert.ok(frame.vAcross <= frame.unit + 1e-9 && frame.rAcross <= frame.unit + 1e-9);
      assert.ok(250 * frame.vAcross <= tall, "the vortex's mouth fits beside the portrait");
      assert.ok(frame.vDot >= 0.5 && frame.rDot >= 0.5, "a dot is never too small to see");
    });

    test(`at ${name} no dot is drawn over the name or the role`, () => {
      const frame = flowFrame(box);
      assert.ok(frame.bandTop >= box.ceiling);
      assert.ok(frame.bandBottom <= box.floor);
      assert.equal(bandAlpha(frame, box.ceiling), 0);
      assert.equal(bandAlpha(frame, box.ceiling - 40), 0);
      assert.equal(bandAlpha(frame, box.floor), 0);
      assert.equal(bandAlpha(frame, box.floor + 40), 0);
      assert.equal(bandAlpha(frame, frame.cy), 1);
      const within = bandAlpha(frame, frame.bandTop + frame.bandTopFade / 2);
      near(within, 0.5, 1e-9, "half way into the fade");
    });
  }

  test("sizes follow the portrait's cell", () => {
    const small = flowFrame({ ...live["1905x955"] });
    const large = flowFrame({ ...live["1905x955"], cell: 14, left: 469, right: 1435, top: -124, bottom: 1052, ceiling: -400, floor: 1400 });
    near(large.unit / small.unit, 2, 1e-9, "the unit");
  });

  test("with room beside the portrait the flow is the prototype's size against it", () => {
    const frame = flowFrame(live["1905x955"]);
    near(frame.vAlong, 1, 0.02, "along");
    assert.ok(frame.vAcross > 1.1 && frame.vAcross <= frame.unit);
  });
});

describe("the divider", () => {
  test("lies a little above the row of actions and links, from gutter to gutter", () => {
    // 1440 by 900: the role ends at 791, the tagline's letters start at 825, the row at 827.
    const rule = placeRule(827, 40, 1400, [
      { left: 283.5, right: 1156.5, top: 728, bottom: 791.1 },
      { left: 380, right: 1061, top: 825, bottom: 876 },
    ]);
    assert.ok(rule);
    assert.equal(rule.y, 827 - RULE_ABOVE);
    assert.equal(rule.from, 40);
    assert.equal(rule.to, 1400);
    assert.equal(ruleAlpha(rule, 40), 1);
    assert.equal(ruleAlpha(rule, 720), 1);
    assert.equal(ruleAlpha(rule, 1399), 1);
  });

  test("stops short of the role where the role stands on its height, and goes on beyond", () => {
    // 1905 by 955: the role reaches down to 854, the row starts at 864.
    const rule = placeRule(864.2, 40, 1865, [{ left: 516, right: 1389, top: 790.9, bottom: 853.9 }]);
    assert.ok(rule);
    assert.equal(rule.gapFrom, 516 - RULE_SHORT);
    assert.equal(rule.gapTo, 1389 + RULE_SHORT);
    assert.equal(ruleAlpha(rule, 300), 1);
    assert.equal(ruleAlpha(rule, 516), 0);
    assert.equal(ruleAlpha(rule, 950), 0);
    assert.equal(ruleAlpha(rule, 1389), 0);
    assert.equal(ruleAlpha(rule, 1600), 1);
    const fading = ruleAlpha(rule, rule.gapFrom - 9);
    assert.ok(fading > 0 && fading < 1);
  });

  test("moves down, clear of something that ends just over it, where the row leaves room", () => {
    const rule = placeRule(100, 0, 400, [{ left: 100, right: 300, top: 50, bottom: 82 }]);
    assert.ok(rule);
    assert.equal(rule.y, 90);
    assert.equal(ruleAlpha(rule, 200), 1);
  });

  test("is left out where no piece of it would be long enough", () => {
    // A phone 390 wide: the tagline ends right over the row, nearly from gutter to gutter.
    assert.equal(placeRule(740, 20, 370, [{ left: 44, right: 346, top: 652, bottom: 724 }]), null);
    // One 360 wide, where the row stands further under the tagline: there the hairline has room.
    assert.equal(placeRule(636, 20, 340, [{ left: 40, right: 320, top: 534, bottom: 605 }])?.y, 622);
  });
});
