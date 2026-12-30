import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { readPixels } from "../portrait/pixels.ts";
import { FACE, HAIR, pairSquares, REST, squareParts, type Squares } from "./pairing.ts";
import { HEAD, INK, KIND, LENS, type Shape } from "./shape.ts";

/** The fill that only the light theme shows, and what each fills. Its groups come last. */
const fills = { hairFill: "hair", bodyFill: "body" };
const groups = ["face", "hair", "lenses", "hands", "body", "chair", "desk", "keyboard", "phone", "monitor", ...Object.keys(fills)];

/**
 * A scene with the given number of points in each group, each group a band across it, laid out in rows.
 * With `within`, the points of a group lie among those of the group named for it, and not in a band of their own.
 */
function scene(counts: Record<string, number>, within: Record<string, string> = {}): Shape {
  const count = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const banded = Object.entries(counts).reduce((sum, [name, n]) => sum + (name in within ? 0 : n), 0);
  const position = new Float32Array(count * 3);
  const look = new Float32Array(count * 4);
  const kind = new Float32Array(count * KIND);
  const group = new Uint8Array(count);
  const side = Math.ceil(Math.sqrt(banded));
  const first: Record<string, number> = {};
  let i = 0;
  let band = 0;
  for (const [name, n] of Object.entries(counts)) {
    first[name] = band;
    for (let k = 0; k < n; k++, i++) {
      // A point of fill sits half a step beside one of what it fills.
      const host = within[name];
      const at = host ? first[host] + Math.floor(((k + 0.5) * counts[host]) / n) : band++;
      position.set([((at % side) + (host ? 0.5 : 0)) / side, Math.floor(at / side) / side, 0], i * 3);
      look.set([0.004, 0.005, host ? 0 : 0.5 + (i % 7) / 20, 0.8], i * 4);
      kind.set([name === "lenses" ? LENS : INK, 1, 0], i * KIND);
      group[i] = groups.indexOf(name);
    }
  }
  return { count, aspect: 1, position, look, kind, lenses: [0.5, 0.1, 0.1, 0.05], group, head: [0.5, 0.3, 0.5] };
}

/** A picture from rows of characters: "0" for an empty cell, or a level. */
function squares(grid: string[]): Squares {
  const col: number[] = [];
  const row: number[] = [];
  const level: number[] = [];
  grid.forEach((line, r) => {
    [...line].forEach((cell, c) => {
      if (cell === "0") return;
      col.push(c);
      row.push(r);
      level.push(Number(cell));
    });
  });
  return { count: col.length, cols: grid[0].length, rows: grid.length, col: Uint16Array.from(col), row: Uint16Array.from(row), level: Uint8Array.from(level) };
}

/** A small picture of him: hair around a face, and a collar under his chin. 9 of hair, 9 of face, 11 of collar. */
const small = squares(["01110", "12221", "12221", "12221", "11011", "00000", "11111", "01010"]);
/** The desk scene, a hundredth of its size. */
const desk = { lenses: 7, face: 43, hair: 20, hands: 21, keyboard: 9, body: 49, chair: 16, desk: 25, phone: 3, monitor: 7 };
/** The picture the site draws, and a scene with as many points in each group as the site's. */
const real = readPixels(JSON.parse(readFileSync(new URL("../portrait/portrait-pixels.json", import.meta.url), "utf8")));
const full = { lenses: 653, face: 4348, hair: 1999, hands: 2066, keyboard: 934, body: 4882, chair: 1577, desk: 2506, phone: 320, monitor: 715 };

const nameOf = (to: Shape, point: number) => groups[to.group[point]];
const madeBy = (picture: Squares, to: Shape, part: number) => {
  const parts = squareParts(picture);
  const { becomes } = pairSquares(picture, to, groups);
  const made: Record<string, number> = {};
  becomes.forEach((point, square) => {
    if (parts[square] === part) made[nameOf(to, point)] = (made[nameOf(to, point)] ?? 0) + 1;
  });
  return made;
};

describe("squareParts", () => {
  test("level 2 is his face, the edges down to his chin are his hair, and those under it his collar", () => {
    const parts = squareParts(small);
    const count = (part: number) => parts.filter((value) => value === part).length;
    assert.deepEqual([count(FACE), count(HAIR), count(REST)], [9, 9, 11]);
    small.level.forEach((level, i) => assert.equal(parts[i] === FACE, level === 2));
    small.row.forEach((row, i) => {
      if (small.level[i] === 1) assert.equal(parts[i], row <= 3 ? HAIR : REST);
    });
  });

  test("the site's picture has all three, and every square is in one of them", () => {
    const parts = squareParts(real);
    const count = (part: number) => parts.filter((value) => value === part).length;
    assert.equal(count(FACE), real.level.filter((level) => level === 2).length);
    assert.ok(count(HAIR) > 0 && count(REST) > 0);
    assert.equal(count(FACE) + count(HAIR) + count(REST), real.count);
  });
});

describe("pairSquares", () => {
  test("gives every square one point of the scene, and no point to two squares", () => {
    for (const [picture, to] of [[small, scene(desk)], [real, scene(full)]] as const) {
      const { becomes, carries, source } = pairSquares(picture, to, groups);
      assert.equal(becomes.length, picture.count);
      assert.equal(new Set(becomes).size, picture.count);
      assert.equal(carries.filter((carried) => carried === 1).length, picture.count);
      becomes.forEach((point, square) => {
        assert.equal(carries[point], 1);
        assert.equal(source[point], square);
      });
    }
  });

  test("sends his face to the skin of the head, his hair to the hair, and the rest to everything else", () => {
    for (const [picture, to] of [[small, scene(desk)], [real, scene(full)]] as const) {
      assert.deepEqual(Object.keys(madeBy(picture, to, FACE)).filter((name) => !["face", "lenses"].includes(name)), []);
      assert.deepEqual(Object.keys(madeBy(picture, to, HAIR)), ["hair"]);
      assert.deepEqual(Object.keys(madeBy(picture, to, REST)).filter((name) => HEAD.includes(name)), []);
    }
  });

  test("shares the rest among the other things by how many points each has", () => {
    const to = scene(full);
    const made = madeBy(real, to, REST);
    const rest = Object.values(made).reduce((sum, n) => sum + n, 0);
    const room = Object.entries(full).filter(([name]) => !HEAD.includes(name)).reduce((sum, [, n]) => sum + n, 0);
    for (const [name, n] of Object.entries(full)) {
      if (HEAD.includes(name)) continue;
      assert.ok(Math.abs((made[name] ?? 0) - (rest * n) / room) <= 1, `${name} gets ${made[name]} of ${rest}`);
    }
    // Every kind of thing gets at least one square to grow from.
    assert.deepEqual(Object.keys(made).sort(), Object.keys(full).filter((name) => !HEAD.includes(name)).sort());
  });

  test("takes the points a part lands on from all over what it makes", () => {
    const to = scene(full);
    const { carries } = pairSquares(real, to, groups);
    // The face's squares land in every tenth of the scene's face points, in the file's order.
    const face = [...carries.keys()].filter((point) => nameOf(to, point) === "face");
    for (let tenth = 0; tenth < 10; tenth++) {
      const part = face.slice(Math.floor((tenth * face.length) / 10), Math.floor(((tenth + 1) * face.length) / 10));
      const landed = part.filter((point) => carries[point]).length;
      assert.ok(landed > 0, `no square lands in tenth ${tenth} of the face`);
    }
  });

  test("keeps the squares of a part in order, across and down", () => {
    const to = scene(full);
    const parts = squareParts(real);
    const { becomes } = pairSquares(real, to, groups);
    // Of two face squares far apart in height, the upper lands higher. The same across, within a row.
    const face = [...becomes.keys()].filter((square) => parts[square] === FACE);
    let asked = 0;
    let kept = 0;
    for (let a = 0; a < face.length; a += 7) {
      for (let b = a + 3; b < face.length; b += 11) {
        const [upper, lower] = [face[a], face[b]];
        if (real.row[lower] - real.row[upper] < 12) continue;
        asked++;
        if (to.position[becomes[upper] * 3 + 1] <= to.position[becomes[lower] * 3 + 1]) kept++;
      }
    }
    assert.ok(asked > 100);
    assert.ok(kept / asked > 0.97, `${kept} of ${asked} pairs keep their order`);
  });

  test("starts every other point where a square bound for the same kind of thing starts", () => {
    const to = scene(full);
    const { source, carries, becomes } = pairSquares(real, to, groups);
    const family = (point: number) => (["face", "lenses"].includes(nameOf(to, point)) ? "skin" : nameOf(to, point));
    let others = 0;
    for (let point = 0; point < to.count; point++) {
      if (carries[point]) continue;
      others++;
      assert.equal(family(becomes[source[point]]), family(point));
    }
    assert.equal(others, to.count - real.count);
  });

  test("starts a point from the square that lands nearest to it", () => {
    const to = scene(desk);
    const { source, carries, becomes } = pairSquares(small, to, groups);
    const body = [...carries.keys()].filter((point) => nameOf(to, point) === "body");
    const landed = body.filter((point) => carries[point]);
    assert.ok(landed.length > 0);
    const apart = (a: number, b: number) => Math.hypot(to.position[a * 3] - to.position[b * 3], to.position[a * 3 + 1] - to.position[b * 3 + 1]);
    for (const point of body) {
      if (carries[point]) continue;
      const nearest = Math.min(...landed.map((other) => apart(point, other)));
      assert.ok(Math.abs(apart(point, becomes[source[point]]) - nearest) < 1e-9);
    }
  });

  test("still gives every square a point when the scene has no room where it would go", () => {
    // No hair at all, and less skin than the face has squares.
    const to = scene({ lenses: 1, face: 4, hands: 6, body: 20, chair: 5, desk: 5, monitor: 3 });
    const { becomes, carries } = pairSquares(small, to, groups);
    assert.equal(new Set(becomes).size, small.count);
    assert.equal(carries.filter((carried) => carried === 1).length, small.count);
  });

  test("refuses a scene with fewer points than the picture has squares", () => {
    assert.throws(() => pairSquares(small, scene({ face: 5, hair: 5, body: 5 }), groups), /at least as many points/);
  });

  test("is the same every time", () => {
    const to = scene(full);
    const one = pairSquares(real, to, groups);
    const two = pairSquares(real, to, groups);
    assert.deepEqual(one.becomes, two.becomes);
    assert.deepEqual(one.source, two.source);
    assert.deepEqual(one.stage, two.stage);
  });
});

describe("fill that only the light theme shows", () => {
  const plain = scene(full);
  const more = { ...full, hairFill: 3400, bodyFill: 2100 };
  const filled = scene(more, fills);
  const before = pairSquares(real, plain, groups);
  const after = pairSquares(real, filled, groups, fills);
  const fill = [...filled.group.keys()].filter((point) => nameOf(filled, point) in fills);

  test("comes after every other point, which are where they were", () => {
    assert.equal(fill.length, more.hairFill + more.bodyFill);
    assert.equal(fill[0], plain.count);
    assert.deepEqual(filled.position.slice(0, plain.count * 3), plain.position);
    assert.deepEqual(filled.group.slice(0, plain.count), plain.group);
  });

  test("changes nothing for the squares or for any other point: the dark theme pairs as it did", () => {
    assert.deepEqual(after.becomes, before.becomes);
    assert.deepEqual(after.source.slice(0, plain.count), before.source);
    assert.deepEqual(after.carries.slice(0, plain.count), before.carries);
    assert.deepEqual(after.stage.slice(0, plain.count * 2), before.stage);
  });

  test("is never a square, and starts where a square bound for what it fills does", () => {
    for (const point of fill) {
      assert.equal(after.carries[point], 0);
      const landsOn = nameOf(filled, after.becomes[after.source[point]]);
      assert.equal(landsOn, fills[nameOf(filled, point) as keyof typeof fills]);
    }
  });

  test("comes in while what it fills does", () => {
    for (const [name, host] of Object.entries(fills)) {
      const times = (group: string, slot: 0 | 1) =>
        [...filled.group.keys()].filter((point) => nameOf(filled, point) === group).map((point) => after.stage[point * 2 + slot]);
      // A point is early or late by 0.02 at most.
      assert.ok(Math.min(...times(name, 0)) >= Math.min(...times(host, 0)) - 0.04, `${name} sets off too early`);
      assert.ok(Math.max(...times(name, 1)) <= Math.max(...times(host, 1)) + 0.04, `${name} lands too late`);
    }
  });

  test("without any, a scene pairs as it always did", () => {
    const named = pairSquares(real, plain, groups, fills);
    assert.deepEqual(named.becomes, before.becomes);
    assert.deepEqual(named.source, before.source);
    assert.deepEqual(named.stage, before.stage);
  });

  test("a square never goes to fill, even where the scene is short of points", () => {
    // Too few points of hair for the hair's squares: they go on to the skin, not to the hair's fill.
    const few = { face: 20, hair: 2, body: 10, hairFill: 40, bodyFill: 40 };
    const to = scene(few, fills);
    const { becomes, carries } = pairSquares(small, to, groups, fills);
    assert.equal(new Set(becomes).size, small.count);
    for (const point of becomes) assert.ok(!(nameOf(to, point) in fills));
    for (const point of to.group.keys()) if (nameOf(to, point) in fills) assert.equal(carries[point], 0);
    assert.throws(() => pairSquares(small, scene({ face: 5, hair: 5, body: 5, hairFill: 40 }, fills), groups, fills), /at least as many points/);
  });
});

describe("the stages of the change", () => {
  const to = scene(full);
  const { stage } = pairSquares(real, to, groups);
  const leaves = (point: number) => stage[point * 2];
  const lands = (point: number) => stage[point * 2 + 1];
  const points = (name: string) => [...to.group.keys()].filter((point) => nameOf(to, point) === name);

  test("nothing sets off before the picture has landed, and everything is down by the end", () => {
    for (let point = 0; point < to.count; point++) {
      assert.ok(leaves(point) >= 0.3 - 0.021, `point ${point} leaves at ${leaves(point)}`);
      assert.ok(lands(point) > leaves(point));
      assert.ok(lands(point) <= 1, `point ${point} lands at ${lands(point)}, after the end`);
    }
  });

  test("his head forms first and quickly, from the eyes outward", () => {
    const head = HEAD.flatMap(points);
    const last = Math.max(...head.map(lands));
    assert.ok(last < 0.42, `the head is down at ${last}`);
    for (const name of ["body", "chair", "desk", "monitor"]) {
      const most = points(name).map(lands).sort((a, b) => a - b)[Math.floor(points(name).length / 2)];
      assert.ok(most > last, `${name} is down before the head`);
    }
    const [x, y] = to.lenses;
    const fromEyes = (point: number) => Math.hypot(to.position[point * 3] - x, to.position[point * 3 + 1] - y);
    const sorted = head.slice().sort((a, b) => fromEyes(a) - fromEyes(b));
    const mean = (list: number[]) => list.reduce((sum, point) => sum + leaves(point), 0) / list.length;
    assert.ok(mean(sorted.slice(0, 500)) < mean(sorted.slice(-500)));
  });

  test("each other thing forms from the top down", () => {
    for (const name of ["body", "chair", "desk", "monitor"]) {
      const sorted = points(name).sort((a, b) => to.position[a * 3 + 1] - to.position[b * 3 + 1]);
      const tenth = Math.ceil(sorted.length / 10);
      const mean = (list: number[]) => list.reduce((sum, point) => sum + lands(point), 0) / list.length;
      assert.ok(mean(sorted.slice(0, tenth)) < mean(sorted.slice(-tenth)), name);
    }
  });
});
