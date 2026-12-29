import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PULL, REACH, SETTLED, TUG, extension, released, swing } from "./cord.ts";

const near = (value: number, wanted: number, within = 0.01) => assert.ok(Math.abs(value - wanted) <= within, `${value} is not ${wanted}`);

describe("extension", () => {
  test("is 94 * (1 - exp(-drag / 94))", () => {
    assert.equal(REACH, 94);
    for (const drag of [1, 26, 94, 300]) near(extension(drag), 94 * (1 - Math.exp(-drag / 94)), 1e-9);
  });

  test("follows the hand at first and never passes its reach", () => {
    assert.equal(extension(0), 0);
    near(extension(10), 9.49);
    near(extension(94), 59.42);
    assert.ok(extension(5000) <= REACH);
    assert.ok(extension(5000) > REACH - 0.001);
  });

  test("does not give upwards", () => {
    assert.equal(extension(-40), 0);
  });
});

describe("swing", () => {
  test("is release * exp(-8t) * cos(16t)", () => {
    for (const t of [0.05, 0.2, 0.5]) near(swing(60, t), 60 * Math.exp(-8 * t) * Math.cos(16 * t), 1e-9);
  });

  test("starts where the cord was let go", () => {
    assert.equal(swing(60, 0), 60);
    assert.equal(swing(TUG, 0), 22);
  });

  test("swings past rest and comes back", () => {
    assert.ok(swing(60, 0.15) < 0);
    assert.ok(swing(60, 0.35) > 0);
  });

  test("never rises further than a quarter of the release, so the ball stays under its cap", () => {
    let highest = 0;
    for (let t = 0; t < SETTLED; t += 0.001) highest = Math.min(highest, swing(REACH, t));
    assert.ok(highest > -REACH * 0.25, String(highest));
    assert.ok(highest < -REACH * 0.2, String(highest));
  });

  test("has died away by 850 ms and is at rest from then on", () => {
    assert.equal(SETTLED, 0.85);
    assert.ok(Math.abs(swing(REACH, 0.849)) < 0.11);
    assert.equal(swing(REACH, 0.85), 0);
    assert.equal(swing(REACH, 3), 0);
  });
});

describe("released", () => {
  test("is a tap when the press hardly moved", () => {
    assert.equal(released(0, 0), "tap");
    assert.equal(released(3, 5), "tap");
    assert.equal(released(0, 7.9), "tap");
  });

  test("counts a pull of 26 pixels or more down", () => {
    assert.equal(PULL, 26);
    assert.equal(released(0, 26), "pull");
    assert.equal(released(4, 120), "pull");
  });

  test("does not count a pull that stops short", () => {
    assert.equal(released(0, 25.9), "none");
    assert.equal(released(0, 12), "none");
  });

  test("does not count a drag that goes more across than down, or up", () => {
    assert.equal(released(60, 30), "none");
    assert.equal(released(0, -40), "none");
    // Down, and across by less than the pull allows.
    assert.equal(released(40, 30), "pull");
  });
});
