import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DOWN, UP, inPage, restart, travelled, type BarState, type Travel } from "./travel.ts";

/** Scrolls through each position in turn and lists every shape the bar was told to take. */
function scroll(from: number, positions: number[]): { told: BarState[]; travel: Travel } {
  let travel = restart(from);
  const told: BarState[] = [];
  for (const y of positions) {
    const next = travelled(travel, y);
    travel = next.travel;
    if (next.to) told.push(next.to);
  }
  return { told, travel };
}

describe("travelled", () => {
  test("opens the bar out after 36 pixels down, counted over many small steps", () => {
    assert.deepEqual(scroll(500, [510, 520, 530]).told, []);
    assert.deepEqual(scroll(500, [510, 520, 530, 536]).told, ["expanded"]);
    assert.equal(DOWN, 36);
  });

  test("draws the bar in after 44 pixels up", () => {
    assert.deepEqual(scroll(500, [480, 460, 457]).told, []);
    assert.deepEqual(scroll(500, [480, 460, 456]).told, ["compact"]);
    assert.equal(UP, 44);
  });

  test("starts counting again when the scroll turns round", () => {
    // 30 down, 10 up, 30 down: never 36 in one go.
    assert.deepEqual(scroll(500, [530, 520, 550]).told, []);
    // 40 up, 5 down, 40 up: never 44 in one go.
    assert.deepEqual(scroll(500, [460, 465, 425]).told, []);
  });

  test("keeps what was counted when the page stops and goes on the same way", () => {
    assert.deepEqual(scroll(500, [520, 520, 520, 536]).told, ["expanded"]);
  });

  test("starts counting again once a mark is reached", () => {
    const { told, travel } = scroll(0, [36]);
    assert.deepEqual(told, ["expanded"]);
    assert.deepEqual(travel, { last: 36, sum: 0 });
    // A long scroll says so each time another 36 pixels have gone by, which changes nothing.
    assert.deepEqual(scroll(0, [36, 72, 100]).told, ["expanded", "expanded"]);
  });

  test("follows quick reversals without losing its place", () => {
    assert.deepEqual(scroll(1000, [1040, 990, 1030, 980]).told, ["expanded", "compact", "expanded", "compact"]);
  });

  test("takes one large jump as it would the same distance in steps", () => {
    assert.deepEqual(scroll(0, [4000]).told, ["expanded"]);
    assert.deepEqual(scroll(4000, [0]).told, ["compact"]);
  });
});

describe("inPage", () => {
  test("keeps a position between the top and the end of the page", () => {
    assert.equal(inPage(-40, 2000), 0);
    assert.equal(inPage(900, 2000), 900);
    assert.equal(inPage(2060, 2000), 2000);
  });

  test("is the top on a page too short to scroll", () => {
    assert.equal(inPage(12, 0), 0);
    assert.equal(inPage(12, -30), 0);
  });

  test("makes a rubber-band past the end count for nothing", () => {
    // At the end of the page, pulled 60 pixels past it and let go.
    const end = 2000;
    const positions = [2020, 2060, 2030, 2000].map((y) => inPage(y, end));
    assert.deepEqual(scroll(end, positions).told, []);
  });
});
