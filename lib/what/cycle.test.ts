import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  carries,
  follow,
  LAYERS,
  lineEnd,
  linePacket,
  LINES,
  lineSlant,
  lineStart,
  MONITOR,
  node,
  onLine,
  packet,
  pulseAt,
  SCREEN_IN,
  SCREEN_OUT,
  screenEdge,
  screenOn,
  screenStep,
  shownAt,
  spark,
  sweep,
  type Screen,
} from "./cycle.ts";

describe("shownAt", () => {
  test("shows the first panel for the first part of the loop", () => {
    assert.equal(shownAt(0), 0);
    assert.equal(shownAt(0.3), 0);
    assert.equal(shownAt(0.465), 0);
  });

  test("changes to the second panel between 0.465 and 0.535 of the loop", () => {
    assert.ok(Math.abs(shownAt(0.5) - 0.5) < 1e-9);
    assert.equal(shownAt(0.535), 1);
    assert.equal(shownAt(0.8), 1);
    assert.equal(shownAt(0.965), 1);
  });

  test("is back on the first by the end, so the loop joins up", () => {
    assert.ok(shownAt(0.9825) > 0.49 && shownAt(0.9825) < 0.51);
    assert.equal(shownAt(1), 0);
  });

  test("never leaves the range from the first panel to the second", () => {
    for (let t = 0; t <= 1; t += 0.001) {
      const value = shownAt(t);
      assert.ok(value >= 0 && value <= 1);
    }
  });
});

describe("the monitor's networks", () => {
  test("are the request's 1, 3, 1, 1 and the model's 3, 5, 4, 2", () => {
    assert.deepEqual(LAYERS[0], [1, 3, 1, 1]);
    assert.deepEqual(LAYERS[1], [3, 5, 4, 2]);
  });

  test("stand in columns 64 apart, each centred on the middle of the screen", () => {
    assert.deepEqual(node(LAYERS[0], 0, 0), [24, 116]);
    assert.deepEqual(node(LAYERS[0], 1, 0), [88, 84]);
    assert.deepEqual(node(LAYERS[0], 1, 2), [88, 148]);
    assert.deepEqual(node(LAYERS[1], 3, 1), [216, 132]);
  });

  test("carry a packet on every edge of the request's, and on every other edge of the model's", () => {
    assert.equal(carries(0, 0, 1), true);
    assert.equal(carries(1, 0, 1), false);
    assert.equal(carries(1, 1, 1), true);
    let count = 0;
    for (let j = 0; j < 3; j++) {
      for (let a = 0; a < LAYERS[1][j]; a++) {
        for (let b = 0; b < LAYERS[1][j + 1]; b++) if (carries(1, a, b)) count++;
      }
    }
    assert.equal(count, 22);
  });

  test("move each packet along its edge three times a pass, always between its two nodes", () => {
    for (let progress = 0; progress < 1; progress += 0.01) {
      const q = packet(progress, 2, 3);
      assert.ok(q >= 0 && q < 1);
    }
    assert.ok(Math.abs(packet(1 / 3, 0, 0) - packet(0, 0, 0)) < 1e-9);
  });
});

describe("the lights", () => {
  test("swell four times a loop", () => {
    assert.equal(pulseAt(0), 0.5);
    assert.ok(Math.abs(pulseAt(1 / 16) - 1) < 1e-9);
    assert.ok(Math.abs(pulseAt(3 / 16)) < 1e-9);
    assert.ok(Math.abs(pulseAt(0.25) - 0.5) < 1e-9);
  });

  test("keep the sparks over the keyboard and no stronger than three quarters", () => {
    for (let t = 0; t < 1; t += 0.003) {
      for (let k = 0; k < 4; k++) {
        const at = spark(t, k);
        assert.ok(at.x >= 854 && at.x < 854 + 133);
        assert.ok(at.y > 580 && at.y < 600);
        assert.ok(at.strength >= 0 && at.strength <= 0.75);
      }
    }
  });

  test("run the sweep along the desk's edge twice a loop, dark at both ends", () => {
    assert.deepEqual(sweep(0), { x: 710, y: 634, strength: 0 });
    const middle = sweep(0.25);
    assert.ok(Math.abs(middle.x - 1012.5) < 1e-9);
    assert.ok(Math.abs(middle.strength - 0.68) < 1e-9);
    assert.ok(Math.abs(sweep(0.5).x - 710) < 1e-9);
  });
});

describe("the lines to the panel", () => {
  const from: [number, number] = [100, 200];
  const to: [number, number] = [300, 500];

  test("are six, leaving the screen's right edge 11 apart, as many above its middle as below", () => {
    assert.equal(LINES, 6);
    const middle = screenEdge(MONITOR.height / 2);
    for (let j = 0; j < LINES / 2; j++) {
      const above = lineStart(j);
      const below = lineStart(LINES - 1 - j);
      assert.ok(Math.abs((above[0] + below[0]) / 2 - middle[0]) < 1e-9);
      assert.ok(Math.abs((above[1] + below[1]) / 2 - middle[1]) < 1e-9);
    }
    for (let j = 1; j < LINES; j++) assert.ok(Math.abs(lineStart(j)[1] - lineStart(j - 1)[1] - 11) < 1e-9);
  });

  test("leave from the screen's edge itself, which leans", () => {
    assert.deepEqual(screenEdge(0), [MONITOR.x + MONITOR.width, MONITOR.y + MONITOR.skewY * MONITOR.width]);
    const top = screenEdge(0);
    const bottom = screenEdge(MONITOR.height);
    for (let j = 0; j < LINES; j++) {
      const [x, y] = lineStart(j);
      const share = (y - top[1]) / (bottom[1] - top[1]);
      assert.ok(share > 0.35 && share < 0.65);
      assert.ok(Math.abs(x - (top[0] + (bottom[0] - top[0]) * share)) < 1e-9);
    }
  });

  test("end before the words, spread evenly about the middle of them", () => {
    const ends = Array.from({ length: LINES }, (_, j) => lineEnd(j, 1000, 300, 0.7));
    for (const [x] of ends) assert.ok(Math.abs(x - (1000 - 22 * 0.7)) < 1e-9);
    for (let j = 0; j < LINES / 2; j++) assert.ok(Math.abs((ends[j][1] + ends[LINES - 1 - j][1]) / 2 - 300) < 1e-9);
    for (let j = 1; j < LINES; j++) assert.ok(Math.abs(ends[j][1] - ends[j - 1][1] - 5 * 0.7) < 1e-9);
  });

  test("start and end exactly where they are told to", () => {
    for (let j = 0; j < LINES; j++) {
      const start = onLine(j, 0, from, to, 11, lineSlant(from, to));
      const end = onLine(j, 1, from, to, 11, lineSlant(from, to));
      assert.ok(Math.abs(start[0] - 100) < 1e-9 && Math.abs(start[1] - 200) < 1e-9);
      assert.ok(Math.abs(end[0] - 300) < 1e-9 && Math.abs(end[1] - 500) < 1e-9);
    }
  });

  /** The six lines for a panel whose words start `across` to the right of the screen's edge, with their middle `down` below the middle of it. */
  const bundle = (across: number, down: number) => {
    const [x, y] = screenEdge(MONITOR.height / 2);
    const slant = lineSlant([x, y], [x + across, y + down]);
    return Array.from({ length: LINES }, (_, j) => {
      const start = lineStart(j);
      const stop = lineEnd(j, x + across + 22 * 0.7, y + down, 0.7);
      return Array.from({ length: 201 }, (_, n) => onLine(j, n / 200, start, stop, 11, slant));
    });
  };
  /** The second panel, far below the screen. The first, a little above it. And one level with it. */
  const ways: [string, number, number][] = [
    ["a steep drop", 170, 330],
    ["a drop", 200, 240],
    ["a level run", 180, 0],
    ["a rise", 170, -60],
    ["a steep rise", 150, -280],
  ];
  /** How far `point` is from the nearest point of `line`. */
  const apart = (point: [number, number], line: [number, number][]) => Math.min(...line.map(([x, y]) => Math.hypot(x - point[0], y - point[1])));

  test("leave the screen going straight across, and reach the panel going straight across", () => {
    for (const [name, across, down] of ways) {
      for (const line of bundle(across, down)) {
        const out = [line[1][0] - line[0][0], line[1][1] - line[0][1]];
        const into = [line[200][0] - line[199][0], line[200][1] - line[199][1]];
        assert.ok(out[0] > 0 && Math.abs(out[1]) < 0.06 * out[0], name);
        assert.ok(into[0] > 0 && Math.abs(into[1]) < 0.06 * into[0], name);
      }
    }
  });

  test("never turn back on themselves", () => {
    for (const [name, across, down] of ways) {
      for (const line of bundle(across, down)) {
        for (let n = 1; n < line.length; n++) assert.ok(line[n][0] > line[n - 1][0], name);
      }
    }
  });

  test("are widest half way, and narrow at both ends", () => {
    for (const [name, across, down] of ways) {
      const lines = bundle(across, down);
      const width = (n: number) => apart(lines[0][n], lines[LINES - 1]);
      const middle = width(100);
      assert.ok(middle > 1.15 * width(0), `${name}: ${middle.toFixed(1)} half way, ${width(0).toFixed(1)} at the screen`);
      assert.ok(middle > 2 * width(200), `${name}: ${middle.toFixed(1)} half way, ${width(200).toFixed(1)} at the panel`);
    }
  });

  test("never cross or touch one another", () => {
    for (const [name, across, down] of ways) {
      const lines = bundle(across, down);
      for (let j = 1; j < LINES; j++) {
        for (let n = 0; n <= 200; n += 4) assert.ok(apart(lines[j][n], lines[j - 1]) > 2, `${name}, line ${j} at ${n / 200}`);
      }
    }
  });

  test("are as far to one side of the bundle's middle as the line opposite is to the other", () => {
    for (const [name, across, down] of ways) {
      const lines = bundle(across, down);
      for (const n of [0, 37, 100, 163, 200]) {
        const middle = lines.slice(0, 2).map((_, axis) => (lines[2][n][axis] + lines[3][n][axis]) / 2);
        for (let j = 0; j < LINES / 2; j++) {
          for (const axis of [0, 1]) assert.ok(Math.abs((lines[j][n][axis] + lines[LINES - 1 - j][n][axis]) / 2 - middle[axis]) < 0.75, name);
        }
      }
    }
  });

  test("bow apart up and down on a level run, the first as far up as the last is down", () => {
    const flat = lineSlant([100, 200], [300, 200]);
    assert.deepEqual(flat, { steep: 0, level: 1 });
    const first = onLine(0, 0.5, [100, 200], [300, 200], 11, flat);
    const last = onLine(5, 0.5, [100, 200], [300, 200], 11, flat);
    assert.ok(Math.abs(first[1] - (200 - 27.5)) < 1e-9);
    assert.ok(Math.abs(last[1] - (200 + 27.5)) < 1e-9);
    assert.ok(Math.abs(first[0] - 200) < 1e-9);
  });

  test("send a packet down each five times a loop, each a little after the one before", () => {
    assert.equal(linePacket(0, 0), 0);
    assert.ok(Math.abs(linePacket(0, 1) - 0.137) < 1e-9);
    assert.ok(Math.abs(linePacket(0.2, 0)) < 1e-9);
  });
});

describe("follow", () => {
  test("covers nothing in no time and nearly all the way in half a second", () => {
    assert.equal(follow(0), 0);
    assert.ok(follow(0.5) > 0.999);
    assert.ok(follow(1 / 60) > 0.2 && follow(1 / 60) < 0.25);
  });
});

describe("the monitor's screen", () => {
  const frame = 1 / 60;
  /** Runs the screen for `seconds`, with `wanted` read at each frame, and returns every state it passed through. */
  const run = (from: Screen, wanted: (t: number) => number, seconds: number, step = frame) => {
    const states: Screen[] = [];
    let screen = from;
    for (let t = 0; t < seconds; t += step) {
      screen = screenStep(screen, wanted(t), step);
      states.push(screen);
    }
    return states;
  };
  const whole = (screen: Screen, panel: number) => screen.shows === panel && screen.level === 1;

  test("stays as it is while the panel it shows is on", () => {
    assert.deepEqual(screenStep(screenOn(0), 0, frame), screenOn(0));
    assert.deepEqual(screenStep(screenOn(1), 1, frame), screenOn(1));
  });

  test("fades what it has out in about 180ms, then the other in over about 220ms", () => {
    const states = run(screenOn(0), () => 1, 0.5);
    const gone = states.findIndex((state) => state.shows === 1);
    const back = states.findIndex((state) => whole(state, 1));
    assert.ok(Math.abs((gone + 1) * frame - SCREEN_OUT) <= frame);
    assert.ok(Math.abs((back + 1) * frame - SCREEN_OUT - SCREEN_IN) <= frame);
    // Until then it still shows the first, less and less, and from then the second, more and more.
    for (let i = 1; i < gone; i++) assert.ok(states[i].level < states[i - 1].level);
    for (let i = gone + 1; i <= back; i++) assert.ok(states[i].level > states[i - 1].level);
  });

  test("goes back the same way", () => {
    const states = run(screenOn(1), () => 0, 0.5);
    assert.ok(whole(states.at(-1)!, 0));
    assert.ok(states.some((state) => state.shows === 1 && state.level < 0.1));
  });

  test("changes over once each way in the loop, taking no longer than the two fades", () => {
    // The loop itself, at 60 and at 24 frames a second, from the first panel round to the first again
    // and a second more, for the screen to finish the change the loop ends on.
    for (const step of [1 / 60, 1 / 24]) {
      const states = run(screenOn(0), (t) => shownAt((t % 8) / 8), 9, step);
      let changes = 0;
      let started = -1;
      const took: number[] = [];
      states.forEach((state, i) => {
        const before = states[i - 1] ?? screenOn(0);
        assert.ok(state.level >= 0 && state.level <= 1);
        if (state.shows !== before.shows) {
          changes++;
          // It only changes from nothing showing, or within the one step that brought it to nothing.
          assert.ok(before.level * SCREEN_OUT <= step);
        }
        if (before.level === 1 && state.level < 1) started = i;
        if (before.level < 1 && state.level === 1) took.push((i - started + 1) * step);
      });
      assert.equal(changes, 2);
      assert.equal(took.length, 2);
      for (const seconds of took) assert.ok(seconds <= SCREEN_OUT + SCREEN_IN + 2 * step);
      assert.ok(whole(states.at(-1)!, 0));
    }
  });

  test("does not turn back half way through the loop's change", () => {
    // The second panel is on its way and only part of the way there: the screen keeps to it.
    const states = run(screenOn(0), (t) => Math.min(0.3 + t, 0.6), 0.6);
    assert.ok(states.at(-1)!.shows === 1 && states.at(-1)!.level === 1);
    assert.equal(states.filter((state, i) => i > 0 && state.shows !== states[i - 1].shows).length, 1);
  });

  test("follows a change of mind from where it has got to", () => {
    // Half way out, the first panel is wanted again: it comes back, and the second never shows.
    const out = run(screenOn(0), () => 1, 0.09).at(-1)!;
    assert.equal(out.shows, 0);
    assert.ok(out.level > 0.3 && out.level < 0.7);
    const back = run(out, () => 0, 0.3);
    assert.ok(back.every((state) => state.shows === 0));
    assert.ok(whole(back.at(-1)!, 0));
    // Half way in, the first is wanted again: the second goes out first.
    const half = run({ shows: 1, level: 0.5, wanted: 1, to: 1 }, () => 0, 0.5);
    assert.ok(half[0].shows === 1 && half[0].level < 0.5);
    assert.ok(whole(half.at(-1)!, 0));
  });

  test("starts to change once the loop is a fifth of the way from the panel it shows", () => {
    assert.equal(screenStep(screenOn(0), 0.15, frame).level, 1);
    assert.ok(screenStep(screenOn(0), 0.25, frame).level < 1);
    assert.ok(screenStep(screenOn(1), 0.75, frame).level < 1);
  });

  test("carries what is left of a step over the change", () => {
    const next = screenStep({ shows: 0, level: 0.05, wanted: 1, to: 1 }, 1, 0.02);
    assert.equal(next.shows, 1);
    assert.ok(Math.abs(next.level - (0.02 - 0.05 * SCREEN_OUT) / SCREEN_IN) < 1e-9);
  });
});
