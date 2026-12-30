import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  arrivals,
  arrivalsBehind,
  ASSEMBLE_SECONDS,
  AURA,
  cometAlpha,
  EDGE,
  flightOf,
  type FlowFrame,
  type FlowLook,
  GLOWS,
  HOT,
  INNER,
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
  PLAIN,
  POINTER_REACH,
  PULSE_EVERY,
  type Pulses,
  pushOf,
  readPulses,
  REFERENCE_FRAME,
  RIBBON_DOTS,
  RIBBON_LINES,
  RIBBON_LIT,
  ribbonFlare,
  ribbonLines,
  SCAN_TILE,
  scanAlpha,
  scanDamp,
  scanLight,
  scanOf,
  SEED_AFTER_VORTEX,
  seedTiles,
  seedVortex,
  stepRibbon,
  stepVortex,
  streakAlpha,
  SUN,
  SUN_ALPHA,
  TAP_SECONDS,
  TAPS_KEPT,
  type Tiles,
  VORTEX_COUNT,
  WARM_FROM,
  wave,
} from "./flow.ts";
import {
  bandAlpha,
  flowFrame,
  gridCol,
  gridRow,
  REF_CELL,
  REF_GRID,
  REF_PORTRAIT,
  ruleAt,
  RULE_LEAST,
  type HeroBox,
} from "./frame.ts";
import { channels, FLOW_PALETTES, overlaid, screened } from "./palette.ts";
import { eyeLineOf } from "../portrait/role.ts";
import file from "../portrait/portrait-pixels.json" with { type: "json" };
import silhouette from "../portrait/portrait-silhouette.json" with { type: "json" };

/*
 * The prototype's own arithmetic, copied from its two scripts as it is written there, to hold the
 * port to: the dark one's and the light one's. They move everything alike, and differ in how large
 * they draw a dot and in what colour.
 */
const DARK = FLOW_PALETTES.dark.look;
const LIGHT = FLOW_PALETTES.light.look;
const LOOKS: [string, FlowLook][] = [
  ["dark", DARK],
  ["light", LIGHT],
];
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
function refParticle(parts: number[][], i: number, clock: number, phases: number[], dark = true) {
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
  const r = dark ? (1.02 + 1.87 * b + 1.24 * depth) * perspective : (1.21 + 2.02 * b + 1.24 * depth) * perspective;
  return {
    x,
    y,
    size: r + band * 0.9,
    alpha: a * (0.9 + 0.65 * band),
    spark: b > 0.966 || (band > 0.63 && z > 0.62) || (strand === 2 && v > 0.9),
    glow: b > 0.986 ? a * 0.6 : 0,
    band,
    radius,
  };
}
function refRibbonDot(k: number, n: number, clock: number, phases: number[], dark = true) {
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
  // The dark script holds its middle line and the fifth to either side red: larger, and as strong all along.
  const red = dark && (k === 0 || Math.abs(k) === 5);
  const r = (dark ? 2.92 : 3.19) + 0.86 * Math.cos(phase + j) + p * 2.1;
  return {
    x,
    y,
    size: red ? Math.max(3.55, r + 0.52) : r,
    alpha: red ? cl(d * 12) * cl((1 - d) * 6) * (0.84 + 0.16 * p) : a * (1 + 1.18 * p),
    // What its streak is drawn with, and the dot as the site drew every line before the looks.
    streak: 0.4 * a * p,
    before: { size: 2.6 + 1.05 * Math.cos(phase + j) + p * 2.1, alpha: a * (1 + 1.18 * p) },
    p,
  };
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

  test("the colours on dark are the red and gold prototype's", () => {
    const dark = FLOW_PALETTES.dark;
    assert.equal(dark.additive, true);
    assert.equal(dark.gain, 1.14);
    assert.deepEqual(dark.look, { vortexSize: 1.02, vortexSizeMore: 1.87, ribbonSize: 2.92, redLines: true });
    assert.deepEqual([dark.vortex, dark.vortexSpark], ["#ff3028", "#ffdb9d"]);
    assert.deepEqual([dark.ribbon, dark.ribbonHot, dark.ribbonLow, dark.ribbonRed], ["#e1be7c", "#fff5d8", "#bb8042", "#ff2820"]);
    assert.deepEqual([dark.streak, dark.streakRed], ["#f6ba63", "#ff3028"]);
    assert.deepEqual([dark.fly, dark.flySpark, dark.flyTrail], ["#ff3028", "#efdbaf", "#ff3028"]);
    assert.deepEqual([dark.scan, dark.scanStreak, dark.aura, dark.auraAlpha, dark.sun], ["#ffbe61", "#ff3028", "#ffb348", 0.49, "#fff6dc"]);
    assert.deepEqual([dark.glow, dark.glowWarm], ["#ff3028", "#ffbc55"]);
    assert.deepEqual([dark.tail, dark.tailWarm, dark.head], ["#ff3028", "#e5b666", "#efdbaf"]);
  });

  test("the colours on light are the oat prototype's: forest and tomato, and nothing else", () => {
    const light = FLOW_PALETTES.light;
    assert.equal(light.additive, false);
    assert.equal(light.gain, 1.45);
    assert.deepEqual(light.look, { vortexSize: 1.21, vortexSizeMore: 2.02, ribbonSize: 3.19, redLines: false });
    assert.deepEqual([light.vortex, light.vortexSpark], ["#f2462e", "#144333"]);
    assert.deepEqual([light.ribbon, light.ribbonHot, light.ribbonLow], ["#144333", "#f2462e", "#144333"]);
    assert.deepEqual([light.auraAlpha, light.sun, light.tailWarm, light.head], [0.56, "#f2ebdc", "#144333", "#144333"]);
    for (const [name, value] of Object.entries(light)) {
      if (typeof value === "string") assert.ok(["#144333", "#f2462e", "#f2ebdc"].includes(value), `${name} is ${value}`);
    }
  });

  test("what turns a dot's colour is the prototype's: a pulse from 0.71, and its brighter colour past 0.77", () => {
    assert.equal(RIBBON_LIT, 0.71);
    assert.equal(HOT, 0.77);
  });

  test("a glow past the portrait is the warm one: from 950 of the prototype's pixels", () => {
    near(66 + 1640 * WARM_FROM, 950, 1e-9, "on the divider");
    assert.ok(REFERENCE_FRAME.vx < 950 && REFERENCE_FRAME.rx > 950, "the vortex's side is plain, the ribbon's warm");
  });

  test("screen and overlay are worked out for the colour under them", () => {
    // Laid over the page: what the blend gives. Added to it: only what the blend adds.
    assert.equal(screened("#000000", "#ffbe61", true), "#ffbe61");
    assert.equal(screened("#ffffff", "#ffbe61", true), "#000000");
    assert.equal(screened("#144333", "#f2462e", false), "#f37758");
    const [under, lit, both] = [channels("#c9beba"), channels("#ffbe61"), channels(screened("#c9beba", "#ffbe61", true))];
    for (let i = 0; i < 3; i++) near(both[i], lit[i] * (1 - under[i]), 0.003, `channel ${i}`);
    assert.equal(overlaid("#808080", "#ffffff", false), "#ffffff");
    assert.equal(overlaid("#404040", "#000000", false), "#000000");
    assert.equal(overlaid("#f2ebdc", "#f2ebdc", true), "#0c1119");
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
    for (const [name, look] of LOOKS) {
      test(`is the ${name} prototype's at ${clock}s${taps.length ? ", with clicks" : ""}`, () => {
        const out = makeDots(VORTEX_COUNT);
        stepVortex(seeds, VORTEX_COUNT, clock, pulsesAt(clock, taps), REFERENCE_FRAME, look, out);
        const phases = refPhases(clock, taps);
        for (let i = 0; i < VORTEX_COUNT; i++) {
          const ref = refParticle(parts, i, clock, phases, look === DARK);
          near(out.x[i], ref.x, 0.02, `x of ${i}`);
          near(out.y[i], ref.y, 0.3, `y of ${i}`);
          near(out.size[i], ref.size, 5e-3, `size of ${i}`);
          near(out.alpha[i], ref.alpha, 3e-3, `alpha of ${i}`);
          near(out.lit[i], ref.glow, 3e-3, `glow of ${i}`);
          // A spark that depends on the pulse may differ only right at its threshold.
          if (Math.abs(ref.band - 0.63) > 2e-3) assert.equal(out.spark[i], ref.spark ? 1 : 0, `spark of ${i}`);
        }
      });
    }
  }

  test("the two looks move every particle alike", () => {
    const dark = makeDots(VORTEX_COUNT);
    const light = makeDots(VORTEX_COUNT);
    stepVortex(seeds, VORTEX_COUNT, 2.5, pulsesAt(2.5), REFERENCE_FRAME, DARK, dark);
    stepVortex(seeds, VORTEX_COUNT, 2.5, pulsesAt(2.5), REFERENCE_FRAME, LIGHT, light);
    assert.deepEqual(light.x, dark.x);
    assert.deepEqual(light.y, dark.y);
    assert.deepEqual(light.alpha, dark.alpha);
    assert.deepEqual(light.spark, dark.spark);
  });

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
    stepVortex(seeds, VORTEX_COUNT, clock, pulsesAt(clock), REFERENCE_FRAME, DARK, withPulse);
    stepVortex(seeds, VORTEX_COUNT, clock, noPulses(makePulses()), REFERENCE_FRAME, DARK, without);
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
    stepVortex(seeds, VORTEX_COUNT, 2.2, pulses, REFERENCE_FRAME, DARK, all);
    stepVortex(seeds, PHONE_VORTEX, 2.2, pulses, REFERENCE_FRAME, DARK, few);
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
    for (const [name, look] of LOOKS) {
      test(`is the ${name} prototype's at ${clock}s${taps.length ? ", with a click" : ""}`, () => {
        const out = makeDots(RIBBON_LINES * RIBBON_DOTS);
        stepRibbon(ribbon, clock, pulsesAt(clock, taps), REFERENCE_FRAME, look, out);
        const phases = refPhases(clock, taps);
        assert.equal(out.count, 2001);
        for (let k = -11; k <= 11; k++) {
          // On dark the four red lines at the edges are not the prototype's, which has them gold: they are as the site had every line.
          const kept = look === DARK && Math.abs(k) >= 10;
          for (let n = 0; n < 87; n++) {
            const ref = refRibbonDot(k, n, clock, phases, look === DARK);
            const at = (k + 11) * 87 + n;
            near(out.x[at], ref.x, 0.02, `x of ${k}, ${n}`);
            near(out.y[at], ref.y, 0.1, `y of ${k}, ${n}`);
            near(out.size[at], kept ? ref.before.size : ref.size, 6e-3, `size of ${k}, ${n}`);
            near(out.alpha[at], kept ? ref.before.alpha : ref.alpha, 5e-3, `alpha of ${k}, ${n}`);
            near(out.lit[at], ref.p, 2e-3, `pulse on ${k}, ${n}`);
            near(streakAlpha(out.plain[at], out.lit[at]), ref.streak, 2e-3, `streak of ${k}, ${n}`);
          }
        }
      });
    }
  }

  test("seven lines are red, as they were: every fifth and the two outermost", () => {
    const red = [...ribbon.kind].flatMap((kind, line) => (kind === PLAIN ? [] : [line - 11]));
    assert.deepEqual(red, [-11, -10, -5, 0, 5, 10, 11]);
    const inner = [...ribbon.kind].flatMap((kind, line) => (kind === INNER ? [line - 11] : []));
    assert.deepEqual(inner, [-5, 0, 5]);
    const edge = [...ribbon.kind].flatMap((kind, line) => (kind === EDGE ? [line - 11] : []));
    assert.deepEqual(edge, [-11, -10, 10, 11]);
  });

  test("on dark the inner red lines are larger and as strong all along, pulse or none", () => {
    const out = makeDots(RIBBON_LINES * RIBBON_DOTS);
    const plain = makeDots(RIBBON_LINES * RIBBON_DOTS);
    stepRibbon(ribbon, 2.5, pulsesAt(2.5), REFERENCE_FRAME, DARK, out);
    stepRibbon(ribbon, 2.5, pulsesAt(2.5), REFERENCE_FRAME, LIGHT, plain);
    for (const k of [-5, 0, 5]) {
      for (let n = 0; n < 87; n++) {
        const at = (k + 11) * 87 + n;
        const d = (out.x[at] - REFERENCE_FRAME.rx) / REFERENCE_FRAME.rLength;
        const ends = cl(d * 12) * cl((1 - d) * 6);
        assert.ok(out.size[at] >= 3.55 - 1e-6, `size of ${k}, ${n}`);
        assert.ok(out.alpha[at] >= ends * 0.84 - 1e-4 && out.alpha[at] <= ends + 1e-4, `alpha of ${k}, ${n}`);
      }
    }
    // The light look has no line stand apart: its middle line follows the wave like the rest.
    let least = 1;
    for (let n = 20; n < 60; n++) least = Math.min(least, plain.alpha[11 * 87 + n]);
    assert.ok(least < 0.84);
  });

  test("with less room than the prototype's, a lit dot still leaves a gap to the next on its line", () => {
    // The ribbon at 1440 wide: two thirds as long, its dots nearly the prototype's size.
    const tight = { ...REFERENCE_FRAME, rLength: 696 * 0.66, rAlong: 0.66, rDot: 0.94 };
    const gap = tight.rLength / RIBBON_DOTS;
    const lit = makeDots(RIBBON_LINES * RIBBON_DOTS);
    const plain = makeDots(RIBBON_LINES * RIBBON_DOTS);
    const roomy = makeDots(RIBBON_LINES * RIBBON_DOTS);
    stepRibbon(ribbon, 2.5, pulsesAt(2.5), tight, DARK, lit);
    stepRibbon(ribbon, 2.5, noPulses(makePulses()), tight, DARK, plain);
    stepRibbon(ribbon, 2.5, noPulses(makePulses()), { ...tight, rLength: 696 }, DARK, roomy);
    let most = 0;
    let swollen = 0;
    for (let at = 0; at < lit.count; at++) {
      most = Math.max(most, lit.size[at]);
      if (lit.lit[at] > 0.5) swollen++;
      // A dot no pulse is on is as large as it would be with all the room there is: but for the largest of an inner red line's, held to the same share.
      assert.equal(plain.size[at], Math.min(roomy.size[at], Math.fround((5.75 / 8) * gap)));
      if (ribbon.kind[Math.floor(at / RIBBON_DOTS)] !== INNER) assert.equal(plain.size[at], roomy.size[at]);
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
    assert.equal(few.kind[0], EDGE);
    assert.equal(few.kind[PHONE_LINES - 1], EDGE);
    assert.equal(few.kind[(PHONE_LINES - 1) / 2], INNER);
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

describe("where the flow meets the portrait on a phone", () => {
  const eyes = eyeLineOf(file, silhouette);
  /** The phone's hero, measured in a browser: the standard phone, one with Safari's bars showing, and the target's. */
  const phones: Record<string, HeroBox> = {
    "390x844": { width: 390, height: 844, left: 57, right: 333, top: 222, bottom: 558, cell: 4, ceiling: 194.1, floor: 584 },
    "390x664": { width: 390, height: 664, left: 92, right: 299, top: 191, bottom: 443, cell: 3, ceiling: 177.2, floor: 455 },
    "440x770": { width: 440, height: 770, left: 117, right: 324, top: 246, bottom: 498, cell: 3, ceiling: 215.8, floor: 523 },
  };

  for (const [name, box] of Object.entries(phones)) {
    test(`at ${name} it is level with his eyes, and both ends touch the outer edges of his hair`, () => {
      const frame = flowFrame({ ...box, eyes });
      // The line is the middle of the row through his eyes.
      near((frame.cy - box.top) / box.cell, eyes.row + 0.5, 1e-9, "the line of flow");
      // Each end is outside his hair on that row, and within 6 pixels of it.
      const hairLeft = box.left + eyes.from * box.cell;
      const hairRight = box.left + eyes.to * box.cell;
      near(hairLeft - frame.vx, 4, 1e-9, "the vortex converges at the left edge of his hair");
      near(frame.rx - hairRight, 1, 1e-9, "the ribbon starts at the right edge of his hair");
      assert.ok(hairLeft - frame.vx > 0 && hairLeft - frame.vx <= 6 && frame.rx - hairRight > 0 && frame.rx - hairRight <= 6);
      // The vortex's last dots, drawn from their place to the right, still end before his hair: the largest is under 3 pixels across here.
      const largest = (FLOW_PALETTES.light.look.vortexSize + FLOW_PALETTES.light.look.vortexSizeMore + 1.24) * 1.05 * frame.vDot + 0.9 * frame.vDot;
      assert.ok(largest < 3 && frame.vx + largest + 20 * 0.25 * frame.vAlong < hairLeft + 0.5, `a dot ${largest} across`);
      // The vortex ends at its neck, and the ribbon runs on from its start: neither has a dot inside the outline.
      assert.ok(frame.vx - frame.vLength >= 0 && frame.rx + frame.rLength <= box.width, "and both stay on the screen");
    });

    test(`at ${name} only its anchor is the phone's own: its sizes follow from the room, as everywhere`, () => {
      const level = flowFrame(box);
      const frame = flowFrame({ ...box, eyes });
      for (const key of ["width", "height", "unit", "cx", "bandTop", "bandBottom"] as const) assert.equal(frame[key], level[key], key);
      // As long as the room beside the portrait, and as near the screen's edges as the prototype's were.
      near(frame.vLength, (680 * frame.vx) / 698, 1e-9, "the vortex's length");
      near(frame.rLength, (696 * (box.width - frame.rx)) / 704, 1e-9, "the ribbon's length");
      assert.ok(frame.vAcross <= frame.unit + 1e-9 && frame.rAcross <= frame.unit + 1e-9);
      assert.ok(frame.vAcross <= 2.2 * frame.vAlong + 1e-9, "the vortex still reads as a funnel");
      assert.ok(frame.vDot >= 0.5 && frame.rDot >= 0.5, "a dot is never too small to see");
      // Nothing over the name or the role, and all of a dot on the line itself.
      assert.equal(bandAlpha(frame, box.ceiling), 0);
      assert.equal(bandAlpha(frame, box.floor), 0);
      assert.equal(bandAlpha(frame, frame.cy), 1);
      // The vortex's mouth, about 250 of its own pixels across, fits between the name and the role.
      assert.ok(frame.cy - 125 * frame.vAcross > box.ceiling && frame.cy + 125 * frame.vAcross < box.floor);
    });
  }

  test("the ends keep to the outline however little room there is beside the portrait", () => {
    // A portrait as wide as the screen: level with its middle the flow would start well inside it.
    const tight: HeroBox = { width: 280, height: 700, left: 2, right: 278, top: 200, bottom: 536, cell: 4, ceiling: 180, floor: 560 };
    const level = flowFrame(tight);
    const frame = flowFrame({ ...tight, eyes });
    assert.ok(level.vx > tight.left + eyes.from * tight.cell && level.rx < tight.left + eyes.to * tight.cell, "without the eye line it runs in over his hair");
    near(frame.vx, tight.left + eyes.from * tight.cell - 4, 1e-9, "the vortex");
    near(frame.rx, tight.left + eyes.to * tight.cell + 1, 1e-9, "the ribbon");
  });

  test("without an eye line nothing changes: wider screens are as they were", () => {
    const box = phones["390x844"];
    const frame = flowFrame(box);
    near(frame.cy, (box.top + box.bottom) / 2 + 0.5 * frame.unit, 1e-9, "level with the portrait's middle");
  });
});

describe("the divider", () => {
  test("the comet runs where the page has drawn the line, from its one end to its other", () => {
    // 1905 by 955: the line the stylesheet places between the tagline and the row.
    assert.deepEqual(ruleAt({ top: 866, left: 40, right: 1865 }, 1), { y: 866, from: 40, to: 1865 });
  });

  test("it is drawn on the device pixels the browser paints the line on", () => {
    assert.equal(ruleAt({ top: 866.4, left: 40, right: 1865 }, 1)?.y, 866);
    assert.equal(ruleAt({ top: 866.6, left: 40, right: 1865 }, 1)?.y, 867);
    assert.equal(ruleAt({ top: 866.4, left: 40, right: 1865 }, 2)?.y, 866.5);
    assert.equal(ruleAt({ top: 866.2, left: 40, right: 1865 }, 2)?.y, 866);
    assert.equal(ruleAt({ top: 866.4, left: 40, right: 1865 }, 0)?.y, 866);
  });

  test("the colours of the flow have none for the line: it is the page's, not the canvas's", () => {
    for (const palette of Object.values(FLOW_PALETTES)) assert.equal("rule" in palette, false);
  });

  test("where the page leaves the line out there is no comet", () => {
    // An element that is not shown has an empty box.
    assert.equal(ruleAt({ top: 0, left: 0, right: 0 }, 2), null);
    assert.equal(ruleAt({ top: 800, left: 0, right: RULE_LEAST - 1 }, 1), null);
    assert.ok(ruleAt({ top: 800, left: 0, right: RULE_LEAST }, 1));
    assert.equal(ruleAt({ top: 800, left: Number.NaN, right: 400 }, 1), null);
  });
});

describe("the scan", () => {
  const tiles = portraitTiles();

  test("a tile's light is the prototype's: from the scan on its column, a little from the whole, held back in two places", () => {
    assert.equal(SCAN_TILE, 4.4);
    const bell = refBell;
    for (const [x, y, a, scan] of [
      [705, 190, 0, 1],
      [887, 364, 1, 1],
      [887, 438, 0.5, 0.8],
      [940, 400, 0.3, 0.6],
      [1050, 600, 1, 0.2],
    ]) {
      const ref = (0.55 * a + 0.035 * scan) * (1 - 0.76 * bell((y - 364) / 26) * bell((x - 887) / 91) - 0.54 * bell((y - 438) / 27) * bell((x - 887) / 65));
      near(scanAlpha(a, scan) * scanDamp(x, y), ref, 1e-12, `at ${x}, ${y}`);
    }
    near(scanDamp(887, 364), 1 - 0.76 - 0.54 * refBell(74 / 27), 1e-12, "most where the picture is most solid");
    assert.equal(scanDamp(705, 190), 1);
  });

  test("the light on his face and the glow about him are the prototype's, placed by the picture's own grid", () => {
    assert.equal(SUN_ALPHA, 0.15);
    assert.deepEqual(SUN, { x: 887, y: 399, from: 38, to: 160 });
    assert.equal(AURA.blur, 18);
    near(AURA.full, 105 + 0.112 * 590, 1e-9, "all of it from");
    near(AURA.gone, 105 + 0.93 * 590, 1e-9, "none of it from");
    // The middle of the light is on his face: between his eyes, in the middle columns of the grid.
    const col = gridCol(SUN.x);
    const row = gridRow(SUN.y);
    assert.ok(col > 30 && col < 39, `${col}`);
    assert.ok(row > 35 && row < 45, `${row}`);
    near(gridCol(REF_GRID.x + 69 * REF_GRID.cell), 69, 1e-9, "the grid's right edge");
  });

  test("the cells of his hair land by the squares' rule, on numbers that follow the squares' own", () => {
    const col: number[] = [];
    const row: number[] = [];
    const taken = new Set(Array.from({ length: tiles.count }, (_, i) => tiles.row[i] * tiles.cols + tiles.col[i]));
    silhouette.grid.forEach((line, r) => {
      [...line].forEach((cell, c) => {
        if (cell === "1" && !taken.has(r * tiles.cols + c)) {
          col.push(c);
          row.push(r);
        }
      });
    });
    const cells = { count: col.length, col, row };
    const behind = arrivalsBehind(tiles, cells);
    const squares = arrivals(tiles);
    assert.equal(arrivalsBehind(tiles, cells), behind);
    assert.equal(behind.at.length, cells.count);
    for (const at of behind.at) assert.ok(at >= 0.52 && at < ASSEMBLE_SECONDS, `${at}`);
    // The squares' own numbers are the same with the cells after them.
    const all = seedTiles(tiles.count + cells.count);
    const own = seedTiles(tiles.count);
    for (let i = 0; i < tiles.count; i += 97) assert.equal(all.u[i], own.u[i]);
    // A cell lands when a square at its place, with its number, would.
    const rows = Math.max(...Array.from({ length: tiles.count }, (_, i) => tiles.row[i])) + 1;
    for (let i = 0; i < cells.count; i += 211) {
      const lane = laneOf(col[i], tiles.cols);
      const least = 0.52 + 0.63 * lane + 0.36 * all.u[tiles.count + i];
      assert.ok(behind.at[i] >= least - 1e-6 && behind.at[i] <= least + 0.15 * (rows / 83) + 1e-6, `cell ${i}`);
    }
    assert.equal(squares.at.length, tiles.count);
  });
});
