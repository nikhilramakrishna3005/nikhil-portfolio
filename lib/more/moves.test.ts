import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  BASKET,
  budgetAt,
  callSpot,
  clockAt,
  dropAt,
  duelAt,
  flipped,
  grocerySpot,
  LOOP,
  nextBudget,
  raceAt,
  RESTS,
  settled,
  STILL,
} from "./moves.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

/* The design's own lines, word for word, to check the port against. */
const cl = (x: number) => Math.min(1, Math.max(0, x));
const e = (x: number) => cl(x) ** 2 * (3 - 2 * cl(x));
const T = Math.PI * 2;

describe("two calls, one attempt", () => {
  test("matches the design at every moment of the loop, for either flip", () => {
    for (let t = 0; t < LOOP; t += 0.173) {
      for (const flip of [0, 1]) {
        const u = t % 6;
        const side = (Math.floor(t / 6) + flip) % 2 ? 1 : -1;
        const race = raceAt(t, flip);
        assert.equal(race.done, u >= 2.54);
        assert.equal(race.winner, side);
        near(race.progress, e((u - 0.62) / 1.92));
        near(race.flare, 0.18 + 0.6 * Math.exp(-((u - 2.54) ** 2) * 18));
      }
    }
  });

  test("the calls start apart and level, and meet under the guard", () => {
    assert.deepEqual(callSpot(-1, 0), [-133, 563]);
    assert.deepEqual(callSpot(1, 0), [133, 563]);
    near(callSpot(-1, 1)[0], 0);
    near(callSpot(1, 1)[1], 440);
    for (const q of [0.2, 0.5, 0.8]) near(callSpot(1, q)[0], 133 * (1 - e(q)));
  });

  test("one call wins a race and the other the next", () => {
    assert.equal(raceAt(1, 0).winner, -1);
    assert.equal(raceAt(7, 0).winner, 1);
  });

  test("running both calls again always gives the attempt to the other call", () => {
    for (const time of [0.5, 3, 5.9, 6.1, 9, 11.9]) {
      for (const flip of [0, 1]) {
        const before = raceAt(time, flip).winner;
        const after = raceAt(0, flipped(time, flip)).winner;
        assert.equal(after, -before);
      }
    }
  });

  test("at rest the guard has decided", () => {
    assert.ok(raceAt(STILL, 0).done);
    assert.ok(raceAt(3, 1).done);
  });
});

describe("the duel", () => {
  test("matches the design, both ways round", () => {
    for (let t = 0; t < LOOP; t += 0.31) {
      for (const reverse of [false, true]) {
        const q = t / 12;
        const pace = Math.sin(T * q * 2) * (reverse ? -1 : 1) * 0.064;
        const [you, rival] = duelAt(t, reverse);
        near(you, 0.08 + 0.83 * q + pace);
        near(rival, 0.08 + 0.83 * q - pace);
      }
    }
  });

  test("switching pace swaps who is ahead", () => {
    const [you, rival] = duelAt(2, false);
    const [you2, rival2] = duelAt(2, true);
    assert.ok(you > rival);
    near(you, rival2);
    near(rival, you2);
  });

  test("neither ring is ever empty or overfull", () => {
    for (let t = 0; t < LOOP; t += 0.05) {
      for (const share of duelAt(t, false)) assert.ok(share > 0 && share < 1);
    }
  });

  test("the timer counts whole seconds", () => {
    assert.equal(clockAt(0), "00:00");
    assert.equal(clockAt(3.6), "00:03");
    assert.equal(clockAt(11.99), "00:11");
  });
});

describe("the basket", () => {
  test("goes through four, two and three groceries, a third of the loop each", () => {
    assert.equal(BASKET, 4);
    assert.deepEqual([0, 3.9, 4, 7.9, 8, 11.9].map((t) => budgetAt(t, 0)), [4, 4, 2, 2, 3, 3]);
  });

  test("a budget the visitor chose stays", () => {
    for (const t of [0, 5, 9]) assert.equal(budgetAt(t, 2), 2);
  });

  test("changing the budget goes four, two, three and round, from whichever is showing", () => {
    assert.equal(nextBudget(1, 0), 2);
    assert.equal(nextBudget(5, 0), 3);
    assert.equal(nextBudget(9, 0), 4);
    assert.equal(nextBudget(9, 4), 2);
    assert.equal(nextBudget(1, 2), 3);
    assert.equal(nextBudget(1, 3), 4);
  });

  test("groceries drop one after another, as the design has it", () => {
    for (let u = 0; u < 4; u += 0.11) {
      for (let j = 0; j < 4; j++) {
        const z = cl((u - j * 0.34) / 0.7);
        near(dropAt(u, j), z);
        const [x, y] = RESTS[j];
        const [gx, gy, scale] = grocerySpot(j, z);
        assert.equal(gx, x);
        near(gy, y - (y - 463) * (1 - z * z) + 8 * Math.sin(z * T));
        near(scale, e(z * 1.85));
      }
    }
  });

  test("a grocery starts at the drop height, small, and ends at rest, full size", () => {
    for (let j = 0; j < 4; j++) {
      const [, y0, s0] = grocerySpot(j, 0);
      const [, y1, s1] = grocerySpot(j, 1);
      near(y0, 463);
      assert.equal(s0, 0);
      near(y1, RESTS[j][1]);
      assert.equal(s1, 1);
    }
  });

  test("the basket is within budget once the last grocery has landed", () => {
    assert.ok(!settled(1.7, 4));
    assert.ok(settled(1.73, 4));
    assert.ok(!settled(1.0, 2));
    assert.ok(settled(1.05, 2));
    assert.ok(settled(STILL, 4));
  });
});
