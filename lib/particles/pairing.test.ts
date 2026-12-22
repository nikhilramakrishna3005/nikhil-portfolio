import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { arrange, pairPoints } from "./pairing.ts";
import { INK, LENS, type Shape } from "./shape.ts";

const groups = ["face", "hair", "lenses", "hands", "body", "chair", "desk", "keyboard", "phone", "monitor"];

/** An image with the given number of points in each group, laid out in rows. Every `unseen`-th point has no strength on dark. */
function image(counts: Record<string, number>, unseen = 0): Shape {
  const count = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const position = new Float32Array(count * 3);
  const look = new Float32Array(count * 4);
  const kind = new Float32Array(count * 3);
  const group = new Uint8Array(count);
  const side = Math.ceil(Math.sqrt(count));
  let i = 0;
  for (const [name, n] of Object.entries(counts)) {
    for (let k = 0; k < n; k++, i++) {
      position.set([(i % side) / side, Math.floor(i / side) / side, 0], i * 3);
      look.set([0.004, 0.005, unseen && i % unseen === 0 ? 0 : 0.5 + (i % 7) / 20, 0.8], i * 4);
      kind.set([name === "lenses" ? LENS : INK, 1, name === "body" ? 1 : 0], i * 3);
      group[i] = groups.indexOf(name);
    }
  }
  return { count, aspect: 1, position, look, kind, lenses: [0.5, 0.5, 0.5, 0.5], focus: [0.5, 0.5], group, head: [0.5, 0.3, 0.5] };
}

const portrait = { face: 90, hair: 140, body: 150 };
const desk = { face: 12, hair: 14, lenses: 4, hands: 8, body: 30, chair: 10, desk: 9, keyboard: 5, phone: 2, monitor: 6 };

describe("pairPoints", () => {
  test("gives every point of the second image to one point of the first when both are the same size", () => {
    const from = image({ face: 30, hair: 30, lenses: 4, body: 36 });
    const to = image(desk);
    const { order, carries } = pairPoints(from, to, groups);
    assert.equal(order.length, 100);
    assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: 100 }, (_, i) => i));
    assert.ok(carries.every((carried) => carried === 1));
  });

  test("lets as many points carry the change as the second image has, each to a place of its own", () => {
    const from = image(portrait);
    const to = image(desk);
    const { order, carries } = pairPoints(from, to, groups);
    const carriers = [...carries.keys()].filter((i) => carries[i]);
    assert.equal(order.length, from.count);
    assert.equal(carriers.length, to.count);
    assert.deepEqual(carriers.map((i) => order[i]).sort((a, b) => a - b), Array.from({ length: to.count }, (_, i) => i));
  });

  test("takes from each group what that group is going to make", () => {
    const from = image(portrait);
    const to = image(desk);
    const { order, carries } = pairPoints(from, to, groups);
    const made = (source: string) =>
      [...carries.keys()].filter((i) => carries[i] && from.group[i] === groups.indexOf(source)).map((i) => groups[to.group[order[i]]]);
    // Cloth stays cloth, a face makes the head's skin, the lenses, the hands and the keys, and hair the rest.
    assert.deepEqual(new Set(made("body")), new Set(["body"]));
    assert.deepEqual(new Set(made("face")), new Set(["face", "lenses", "hands", "keyboard"]));
    assert.deepEqual(new Set(made("hair")), new Set(["hair", "chair", "monitor", "phone", "desk"]));
    assert.equal(made("body").length, 30);
    assert.equal(made("face").length, 12 + 4 + 8 + 5);
  });

  test("picks the points that can be seen on the dark theme before those that cannot", () => {
    const from = image(portrait, 3);
    const to = image(desk);
    const { carries } = pairPoints(from, to, groups);
    const body = groups.indexOf("body");
    const chosen = [...carries.keys()].filter((i) => carries[i] && from.group[i] === body);
    assert.equal(chosen.length, 30);
    assert.ok(chosen.every((i) => from.look[i * 4 + 2] > 0));
  });

  test("sends every other point after a carrier of its own group, at the same time", () => {
    const from = image(portrait);
    const to = image(desk);
    const { order, stage, carries } = pairPoints(from, to, groups);
    for (let i = 0; i < from.count; i++) {
      if (carries[i]) continue;
      const led = [...carries.keys()].some(
        (c) =>
          carries[c] &&
          from.group[c] === from.group[i] &&
          order[c] === order[i] &&
          stage[c * 3] === stage[i * 3] &&
          stage[c * 3 + 1] === stage[i * 3 + 1] &&
          stage[c * 3 + 2] === stage[i * 3 + 2],
      );
      assert.ok(led, `point ${i} follows no carrier of its group`);
    }
  });

  test("refuses a first image with fewer points than the second", () => {
    assert.throws(() => pairPoints(image(desk), image(portrait), groups));
  });
});

describe("arrange", () => {
  test("gives the second image one point for each point of the first", () => {
    const from = image(portrait);
    const to = image(desk);
    const pairing = pairPoints(from, to, groups);
    const arranged = arrange(to, pairing);
    assert.equal(arranged.count, from.count);
    assert.equal(arranged.position.length, from.count * 3);
    assert.equal(arranged.look.length, from.count * 4);
    assert.equal(arranged.stage, pairing.stage);
  });

  test("keeps what a carrier lands on and takes all strength from a point that only follows", () => {
    const from = image(portrait);
    const to = image(desk);
    const pairing = pairPoints(from, to, groups);
    const arranged = arrange(to, pairing);
    let shown = 0;
    for (let i = 0; i < from.count; i++) {
      const target = pairing.order[i];
      assert.equal(arranged.position[i * 3], to.position[target * 3]);
      assert.equal(arranged.position[i * 3 + 1], to.position[target * 3 + 1]);
      if (pairing.carries[i]) {
        assert.equal(arranged.look[i * 4 + 2], to.look[target * 4 + 2]);
        assert.equal(arranged.look[i * 4 + 3], to.look[target * 4 + 3]);
        assert.equal(arranged.kind[i * 3], to.kind[target * 3]);
        shown++;
      } else {
        assert.equal(arranged.look[i * 4 + 2], 0);
        assert.equal(arranged.look[i * 4 + 3], 0);
        assert.equal(arranged.kind[i * 3], INK);
      }
    }
    assert.equal(shown, to.count);
  });
});
