import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MAX_TILT, tilt } from "./tilt.ts";

const box = { left: 100, top: 50, width: 200, height: 80 };

/** Zero whatever its sign. */
const flat = (value: number) => assert.equal(Math.abs(value), 0);

describe("tilt", () => {
  test("is level under the middle of the card", () => {
    const { rotateX, rotateY } = tilt(200, 90, box);
    flat(rotateX);
    flat(rotateY);
  });

  test("faces the pointer: right for a pointer on the right, up for one above", () => {
    assert.ok(tilt(290, 90, box).rotateY > 0);
    assert.ok(tilt(110, 90, box).rotateY < 0);
    assert.ok(tilt(200, 55, box).rotateX > 0);
    assert.ok(tilt(200, 125, box).rotateX < 0);
  });

  test("reaches the limit at a corner", () => {
    assert.deepEqual(tilt(300, 50, box), { rotateX: MAX_TILT, rotateY: MAX_TILT });
    assert.deepEqual(tilt(100, 130, box), { rotateX: -MAX_TILT, rotateY: -MAX_TILT });
  });

  test("never leans further than the limit, wherever the pointer is", () => {
    for (const [x, y] of [[-500, -500], [5000, 5000], [200, 9999], [-1, 90]]) {
      const { rotateX, rotateY } = tilt(x, y, box);
      assert.ok(Math.abs(rotateX) <= MAX_TILT && Math.abs(rotateY) <= MAX_TILT, `${x},${y}`);
    }
  });

  test("the limit is four degrees unless another is given", () => {
    assert.equal(MAX_TILT, 4);
    assert.equal(tilt(300, 90, box, 10).rotateY, 10);
  });

  test("a card with no size does not lean", () => {
    assert.deepEqual(tilt(10, 10, { left: 0, top: 0, width: 0, height: 0 }), { rotateX: 0, rotateY: 0 });
  });
});
