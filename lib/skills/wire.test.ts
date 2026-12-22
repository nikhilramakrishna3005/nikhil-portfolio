import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { REACH, wirePath, type Box } from "./wire.ts";

const chip: Box = { left: 100, top: 10, width: 80, height: 30 };
const card: Box = { left: 400, top: 200, width: 220, height: 60 };
const LANE = 90;

/** Every number in a path, in order. */
const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("wirePath", () => {
  test("from a chip: leaves the middle of its lower edge and ends at the middle of the card's side", () => {
    const path = wirePath(chip, card, LANE, "proof");
    const all = numbers(path);
    assert.ok(path.startsWith("M140 40C"), path);
    assert.deepEqual(all.slice(-2), [400, 230]);
  });

  test("swings to the gap beside the card, runs down it, and turns into the card", () => {
    const trunk = card.left - REACH;
    assert.equal(
      wirePath(chip, card, LANE, "proof"),
      `M140 40C140 82.5 ${trunk} 47.5 ${trunk} 90L${trunk} 218Q${trunk} 230 400 230`,
    );
  });

  test("from a skill: the same line, drawn the other way", () => {
    const down = numbers(wirePath(chip, card, LANE, "proof"));
    const up = numbers(wirePath(chip, card, LANE, "skill"));
    const points = (all: number[]) => all.reduce<string[]>((pairs, value, index) => (index % 2 ? pairs : [...pairs, `${value},${all[index + 1]}`]), []);
    assert.deepEqual(points(up), points(down).reverse());
    assert.ok(wirePath(chip, card, LANE, "skill").startsWith("M400 230Q"));
  });

  test("never crosses the card: no point lies to the right of its side", () => {
    const left: Box = { ...chip, left: 20 };
    for (const path of [wirePath(left, card, LANE, "proof"), wirePath(left, card, LANE, "skill")]) {
      const all = numbers(path);
      const xs = all.filter((_, index) => index % 2 === 0);
      assert.ok(Math.max(...xs) <= card.left, path);
    }
  });

  test("a chip to the right of the card swings back to the same trunk", () => {
    const right: Box = { ...chip, left: 900 };
    const path = wirePath(right, card, LANE, "proof");
    assert.ok(path.startsWith("M940 40C940 82.5 388 47.5 388 90L"), path);
  });

  test("a card right under the lane gets no trunk, only the turn", () => {
    const high: Box = { ...card, top: 70 };
    // Its middle is at 100, so the turn would begin at 88, above the lane at 90.
    assert.equal(wirePath(chip, high, LANE, "proof"), "M140 40C140 82.5 388 47.5 388 90L388 90Q388 100 400 100");
  });

  test("a lane above the chip starts the trunk at the chip", () => {
    const path = wirePath(chip, card, 0, "proof");
    assert.ok(path.startsWith("M140 40C140 40 388 40 388 40L388 218"), path);
  });

  test("lengths are rounded to a tenth of a pixel", () => {
    const fine: Box = { left: 100.123, top: 10.456, width: 80.07, height: 30.02 };
    for (const value of numbers(wirePath(fine, card, LANE, "proof"))) {
      assert.equal(Math.round(value * 10) / 10, value);
    }
  });
});
