import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ARRIVE, CARD_STEP, cardDelay, chipDelay, HEADING_STEP, headingDelay, iconDelay, sweepDelay } from "./entrance.ts";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

describe("the order things come in", () => {
  test("headings rise from left to right, 80ms apart", () => {
    assert.equal(HEADING_STEP, 0.08);
    for (let group = 1; group < 5; group++) near(headingDelay(group) - headingDelay(group - 1), 0.08);
  });

  test("cards follow the first heading, 40ms from one step of the wave to the next", () => {
    assert.equal(CARD_STEP, 0.04);
    assert.ok(cardDelay(0, 0) > headingDelay(0));
    near(cardDelay(0, 1) - cardDelay(0, 0), 0.04);
    near(cardDelay(1, 0) - cardDelay(0, 0), 0.04);
    near(cardDelay(2, 3), cardDelay(3, 2));
  });

  test("the chips lead and an icon follows its card", () => {
    assert.equal(chipDelay(0), 0);
    assert.ok(chipDelay(4) < cardDelay(0, 0));
    assert.ok(iconDelay(1, 2) > cardDelay(1, 2));
  });

  test("the line sweeps once the last card has arrived", () => {
    const cards: [number, number][] = [
      [0, 0],
      [4, 5],
      [2, 1],
    ];
    near(sweepDelay(cards), cardDelay(4, 5) + ARRIVE);
    assert.ok(sweepDelay([]) > 0);
  });
});
