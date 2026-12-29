import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  COLUMNS,
  elapsedAt,
  END,
  finishAt,
  lessAt,
  litAt,
  minuteOf,
  MINUTES,
  progressOf,
  ROWS,
  shimmer,
  stateAt,
  STILL,
  timeAt,
} from "./runtime.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

/* The design's own lines, word for word, to check the port against. */
const cl = (x: number) => Math.min(1, Math.max(0, x));
const e = (x: number) => cl(x) ** 2 * (3 - 2 * cl(x));

describe("the query's clock", () => {
  test("counts fifteen minutes in six seconds after a short wait, as the design does", () => {
    for (let t = -1; t < 9; t += 0.07) near(elapsedAt(t), cl((t - 0.25) / 6) * 15);
    assert.equal(elapsedAt(0), 0);
    assert.equal(elapsedAt(0.25), 0);
    near(elapsedAt(3.25), 7.5);
    assert.equal(elapsedAt(END), MINUTES);
    assert.equal(elapsedAt(STILL), MINUTES);
  });

  test("the slider puts the clock where its minutes are", () => {
    for (let minutes = 0; minutes <= 15; minutes += 0.37) {
      near(timeAt(minutes), 0.25 + minutes * 0.4);
      near(elapsedAt(timeAt(minutes)), minutes);
    }
  });

  test("the button offers pause while it runs, play while it is stopped, and replay once it is over", () => {
    assert.equal(stateAt(1, false), "pause");
    assert.equal(stateAt(1, true), "play");
    assert.equal(stateAt(END, true), "replay");
    assert.equal(stateAt(STILL, true), "replay");
    assert.equal(stateAt(6.24, false), "pause");
  });
});

describe("the rows of dots", () => {
  test("the slower query fills the whole scale and the faster one half of it", () => {
    assert.deepEqual([...ROWS], [15, 7.5]);
    assert.equal(progressOf(0, 4), 4);
    assert.equal(progressOf(1, 4), 4);
    assert.equal(progressOf(0, 12), 12);
    assert.equal(progressOf(1, 12), 7.5);
    assert.equal(progressOf(0, 15), 15);
  });

  test("columns stand eight to a minute across the scale", () => {
    near(minuteOf(0), 0.0625);
    near(minuteOf(COLUMNS - 1), 14.9375);
    assert.equal(COLUMNS / 8, MINUTES);
  });

  test("a column lights as the row reaches it, as the design has it", () => {
    for (let progress = 0; progress <= 15; progress += 0.21) {
      for (let j = 0; j < COLUMNS; j += 7) near(litAt(progress, j), cl((progress - (j + 0.5) / 8) * 8 + 0.5));
    }
    assert.equal(litAt(0, 5), 0);
    assert.equal(litAt(15, COLUMNS - 1), 1);
    assert.equal(litAt(7.5, 59), 1);
    assert.equal(litAt(7.5, 60), 0);
  });

  test("every dot of a finished row is lit, and none of an unstarted one", () => {
    for (let j = 0; j < COLUMNS; j++) {
      assert.equal(litAt(progressOf(0, 15), j), 1);
      assert.equal(litAt(progressOf(0, 0), j), 0);
    }
    const lit = Array.from({ length: COLUMNS }, (_, j) => litAt(progressOf(1, 15), j)).filter((share) => share === 1).length;
    assert.equal(lit, COLUMNS / 2);
  });

  test("a lit dot stays between three quarters and full strength", () => {
    for (let j = 0; j < COLUMNS; j += 3) {
      for (let k = -3; k <= 3; k++) {
        for (const t of [0, 1.3, 5.9]) {
          const strength = shimmer(j, k, t);
          near(strength, 0.88 + 0.12 * Math.cos(j * 0.38 + k * 0.7 - t * 3));
          assert.ok(strength >= 0.76 - 1e-9 && strength <= 1 + 1e-9);
        }
      }
    }
  });
});

describe("what the faster query's end brings", () => {
  test("less time comes in between 6.75 and 8 minutes, as the design has it", () => {
    for (let m = 0; m <= 15; m += 0.13) near(lessAt(m), e((m - 6.75) / 1.25));
    assert.equal(lessAt(6.75), 0);
    assert.equal(lessAt(8), 1);
    assert.equal(lessAt(15), 1);
  });

  test("the finishing line comes in over half a minute from the seventh", () => {
    assert.equal(finishAt(6.99), 0);
    near(finishAt(7.25), 0.5);
    assert.equal(finishAt(7.5), 1);
    assert.equal(finishAt(15), 1);
  });
});
