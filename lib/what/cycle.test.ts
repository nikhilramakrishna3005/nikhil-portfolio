import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { carries, follow, LAYERS, linePacket, LINES, lineStart, node, onLine, packet, pulseAt, shownAt, spark, sweep } from "./cycle.ts";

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

  test("are six, leaving the monitor 11 apart", () => {
    assert.equal(LINES, 6);
    assert.deepEqual(lineStart(0), [1208, 403]);
    assert.deepEqual(lineStart(5), [1208, 458]);
  });

  test("start and end exactly where they are told to", () => {
    for (let j = 0; j < LINES; j++) {
      const start = onLine(j, 0, from, to, 11);
      const end = onLine(j, 1, from, to, 11);
      assert.ok(Math.abs(start[0] - 100) < 1e-9 && Math.abs(start[1] - 200) < 1e-9);
      assert.ok(Math.abs(end[0] - 300) < 1e-9 && Math.abs(end[1] - 500) < 1e-9);
    }
  });

  test("bow apart in the middle, the first up and the last down", () => {
    const first = onLine(0, 0.5, from, to, 11);
    const fourth = onLine(3, 0.5, from, to, 11);
    const last = onLine(5, 0.5, from, to, 11);
    assert.deepEqual(fourth, [200, 350]);
    assert.ok(Math.abs(first[1] - (350 - 33)) < 1e-9);
    assert.ok(Math.abs(last[1] - (350 + 22)) < 1e-9);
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
