import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { barCap, barFree, followed } from "./clear.ts";
import { DOWN, UP, restart, type BarState } from "./travel.ts";

/** A screen 955 tall with a hero as tall as it, and the bar 72 tall, as at 1905 by 955. */
const HERO_END = 955;
const BAR = 72;
const bottomAt = (y: number) => HERO_END - y;

/** Scrolls through each position in turn. Lists where the bar could be seen, and every shape it was told to take. */
function scroll(from: number, positions: number[]) {
  let travel = restart(from);
  const seen: number[] = [];
  const told: { y: number; to: BarState }[] = [];
  for (const y of positions) {
    if (barFree(bottomAt(y), BAR)) seen.push(y);
    const next = followed(travel, y, bottomAt(y), BAR);
    travel = next.travel;
    if (next.to) told.push({ y, to: next.to });
  }
  return { seen, told, travel };
}

/** Every position from `from` to `to`, `step` pixels apart. */
function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let y = from; step > 0 ? y <= to : y >= to; y += step) out.push(y);
  return out;
}

describe("barFree", () => {
  test("keeps the bar out of sight while any of the hero is on screen", () => {
    for (const y of range(0, HERO_END, 5)) assert.equal(barFree(bottomAt(y), BAR), false, `at ${y}`);
  });

  test("lets the bar be seen only once the hero's bottom edge is a bar's height above the screen", () => {
    assert.equal(barFree(bottomAt(HERO_END + BAR - 1), BAR), false);
    assert.equal(barFree(bottomAt(HERO_END + BAR), BAR), true);
    assert.equal(barFree(bottomAt(HERO_END + 4000), BAR), true);
  });

  test("takes the bar's own height, which is less on a narrow screen", () => {
    assert.equal(barFree(-62, 62), true);
    assert.equal(barFree(-62, 72), false);
  });

  test("is free from the start on a page with no hero", () => {
    assert.equal(barFree(-Infinity, BAR), true);
  });
});

describe("barCap", () => {
  test("is nothing while the hero is on screen, and everything while the bar is free", () => {
    assert.equal(barCap(bottomAt(0), BAR), 0);
    assert.equal(barCap(bottomAt(HERO_END - 1), BAR), 0);
    assert.equal(barCap(bottomAt(HERO_END), BAR), 0);
    assert.equal(barCap(bottomAt(HERO_END + BAR), BAR), 1);
    assert.equal(barCap(-Infinity, BAR), 1);
  });

  test("falls evenly to nothing as the hero's bottom edge comes down to the top of the screen", () => {
    assert.equal(barCap(-54, BAR), 0.75);
    assert.equal(barCap(-36, BAR), 0.5);
    assert.equal(barCap(-18, BAR), 0.25);
  });

  test("is never more than nothing wherever the bar is not free and the hero shows", () => {
    for (const y of range(0, HERO_END + BAR + 40, 1)) {
      const bottom = bottomAt(y);
      const cap = barCap(bottom, BAR);
      assert.ok(cap >= 0 && cap <= 1);
      if (bottom > 0) assert.equal(cap, 0, `at ${y}`);
      if (barFree(bottom, BAR)) assert.equal(cap, 1, `at ${y}`);
    }
  });
});

describe("followed", () => {
  test("tells the bar nothing for any scroll inside the hero", () => {
    // Down 600 pixels, back up to the top, and down again: every step inside the hero.
    const positions = [...range(0, 600, 30), ...range(600, 0, -40), ...range(0, 900, 45)];
    const { seen, told } = scroll(0, positions);
    assert.deepEqual(seen, []);
    assert.deepEqual(told, []);
  });

  test("forgets what was scrolled inside the hero once the bar is free", () => {
    // 1000 pixels down in one go, all of it under the hero's rule: the bar is not opened out for it.
    const last = HERO_END + BAR - 1;
    const first = HERO_END + BAR;
    assert.deepEqual(scroll(0, [...range(0, last, 13), last, first]).told, []);
    // From there the count is the bar's own: 36 pixels down from where it became free.
    const on = scroll(0, [last, first, first + DOWN - 1, first + DOWN]);
    assert.deepEqual(on.told, [{ y: first + DOWN, to: "expanded" }]);
  });

  test("follows the scroll's direction as before while the bar is free", () => {
    const y = HERO_END + 2000;
    assert.deepEqual(scroll(y, [y + DOWN]).told, [{ y: y + DOWN, to: "expanded" }]);
    assert.deepEqual(scroll(y, [y - UP]).told, [{ y: y - UP, to: "compact" }]);
  });

  test("stops following on the way back into the hero, and starts afresh on the way out", () => {
    const edge = HERO_END + BAR;
    // Up from below, 30 pixels at a time: not far enough to draw the bar in before it is hidden.
    const back = scroll(edge + 30, [edge, edge - 30, edge - 60, 400]);
    assert.deepEqual(back.told, []);
    assert.deepEqual(back.travel, restart(400));
    // A scroll that turns round inside the hero and comes out again has nothing counted against it.
    const out = scroll(edge + 30, [edge - 30, 400, edge - 1, edge + 10]);
    assert.deepEqual(out.told, []);
    assert.deepEqual(out.seen, [edge + 10]);
  });

  test("counts one jump out of the hero from where the bar became free", () => {
    // A link that lands deep in the page: the jump opens the bar out, as any long scroll down does.
    assert.deepEqual(scroll(0, [3000]).told, [{ y: 3000, to: "expanded" }]);
    // One that lands 20 pixels past the edge has only those 20 counted, not the hero it crossed.
    const edge = HERO_END + BAR;
    assert.deepEqual(scroll(0, [edge + 20]).told, []);
    assert.deepEqual(scroll(0, [edge + 20]).travel, { last: edge + 20, sum: 20 });
    assert.deepEqual(scroll(0, [edge + 20, edge + DOWN]).told, [{ y: edge + DOWN, to: "expanded" }]);
    // And one that lands back in the hero tells it nothing.
    assert.deepEqual(scroll(3000, [0]).told, []);
  });
});
