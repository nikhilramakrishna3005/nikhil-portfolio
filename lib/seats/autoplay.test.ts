import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CROWDS, HOLD, first, next, seedOf, type Step } from "./autoplay.ts";
import { defaults, simulate, type Mode } from "./simulate.ts";

const modes: Mode[] = ["first-come", "draw"];
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("the demo plays in order", () => {
  test("first come, its result, the draw on the same crowd, both results, then a new crowd", () => {
    const steps: Step[] = [first];
    for (let index = 0; index < 4; index++) steps.push(next(steps[steps.length - 1]));
    assert.deepEqual(steps, [
      { crowd: 0, rule: "first-come", held: false },
      { crowd: 0, rule: "first-come", held: true },
      { crowd: 0, rule: "draw", held: false },
      { crowd: 0, rule: "draw", held: true },
      { crowd: 1, rule: "first-come", held: false },
    ]);
  });

  test("it starts on the page's own crowd, and after the last crowd comes the first again", () => {
    assert.equal(seedOf(first), defaults.seed);
    let step = first;
    for (let index = 0; index < CROWDS.length * 4; index++) step = next(step);
    assert.deepEqual(step, first);
  });

  test("every crowd is a new one", () => {
    assert.equal(new Set(CROWDS).size, CROWDS.length);
  });
});

describe("the crowds are typical ones", () => {
  test("for both rules, each crowd's result is the median over 500 seeds, to within a seat", () => {
    const seeds = Array.from({ length: 500 }, (_, index) => index + 1);
    for (const mode of modes) {
      const typical = median(seeds.map((seed) => simulate({ ...defaults, seed }, mode).taken.people));
      for (const seed of CROWDS) {
        const shown = simulate({ ...defaults, seed }, mode).taken.people;
        assert.ok(Math.abs(shown - typical) <= 1, `${mode}, seed ${seed}: ${shown} seats for people, the median is ${typical}`);
      }
    }
  });
});

describe("results are held", () => {
  test("first come's for about 2.5 s, both for about 3 s", () => {
    assert.deepEqual(HOLD, { "first-come": 2500, draw: 3000 });
  });
});
