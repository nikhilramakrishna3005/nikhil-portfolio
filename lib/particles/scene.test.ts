import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { parsePointCloud } from "./format.ts";
import { deskLevels, findScreen, sceneLife } from "./scene.ts";
import { buildShape, KIND, type ParticleRules } from "./shape.ts";

/* The light of the monitor's screen, on the desk scene as it is published. */

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const manifest = JSON.parse(read("../../public/particles/particles.json").toString("utf8"));
const rules: ParticleRules = { groups: manifest.groups, lensLight: manifest.lensLight, lightFill: manifest.lightFill };
const file = read("../../public/particles/desk.bin");
const cloud = parsePointCloud(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const shape = buildShape(cloud, rules, deskLevels);
const life = sceneLife(shape, rules.groups);

/** The share of the light, or of its rim, on every point of a group that passes `keep`. */
function shares(group: string, slot: 0 | 3, keep: (x: number, y: number) => boolean = () => true): number[] {
  const index = rules.groups.indexOf(group);
  const found: number[] = [];
  for (let i = 0; i < shape.count; i++) {
    if (shape.group[i] === index && keep(shape.position[i * 3], shape.position[i * 3 + 1])) found.push(life[i * 4 + slot]);
  }
  return found;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const most = (values: number[]) => values.reduce((top, value) => Math.max(top, value), 0);

/** The sides of a group: left, top, right, bottom, 0..1 of the image. */
function box(group: string): [number, number, number, number] {
  const index = rules.groups.indexOf(group);
  const sides: [number, number, number, number] = [1, 1, 0, 0];
  for (let i = 0; i < shape.count; i++) {
    if (shape.group[i] !== index) continue;
    sides[0] = Math.min(sides[0], shape.position[i * 3]);
    sides[1] = Math.min(sides[1], shape.position[i * 3 + 1]);
    sides[2] = Math.max(sides[2], shape.position[i * 3]);
    sides[3] = Math.max(sides[3], shape.position[i * 3 + 1]);
  }
  return sides;
}

describe("sceneLife: the light of the screen", () => {
  test("one set of four values for every point, each 0..1", () => {
    assert.equal(life.length, shape.count * 4);
    for (const value of life) assert.ok(value >= 0 && value <= 1);
  });

  test("the screen is the edge of the monitor that faces him", () => {
    const screen = findScreen(shape, rules.groups);
    assert.ok(screen);
    const [left, top, right, bottom] = box("monitor");
    const face = box("face");
    // He sits to the left of it, so it is the left edge, from the monitor's top to above its stand.
    assert.ok(face[2] < left);
    for (const x of [screen[0], screen[2]]) assert.ok(x >= left && x < left + 0.03);
    assert.ok(Math.abs(screen[1] - top) < 0.02);
    assert.ok(screen[3] > top + 0.15 && screen[3] < bottom);
    assert.ok(right > left);
  });

  test("what faces the screen is lit: his face, his glasses, his hands and the keyboard", () => {
    for (const group of ["face", "lenses", "hands", "keyboard"]) {
      assert.ok(mean(shares(group, 0)) > 0.25, `${group} is lit`);
      assert.ok(most(shares(group, 0)) < 0.9, `${group} is not lit all the way`);
    }
  });

  test("his clothes catch it on the side that faces the screen, and his back stays as it was", () => {
    const [left] = box("body");
    const face = box("face");
    const hands = box("hands");
    // His back: the half of his clothes that lies behind his face, down to the desk.
    const behind = (x: number, y: number) => x < (left + face[0]) / 2 && y < hands[3];
    const back = shares("body", 0, behind);
    assert.ok(back.length > 100);
    assert.ok(most(back) < 0.06);
    assert.ok(mean(back) < 0.03);
    assert.ok(most(shares("body", 3, behind)) < 0.01);
    // His front: his chest and arm, between his face and his hands.
    const front = shares("body", 0, (x, y) => x > face[2] && y < hands[3]);
    assert.ok(front.length > 20);
    assert.ok(mean(front) > 0.25);
    assert.ok(most(shares("body", 3)) > 0.5);
  });

  test("little of it gets past the desk to his legs", () => {
    const below = box("keyboard")[3] + 0.1;
    const legs = shares("body", 0, (_, y) => y > below);
    assert.ok(legs.length > 500);
    assert.ok(mean(legs) < 0.03);
    assert.ok(most(legs) < 0.2);
  });

  test("the furniture is not lit, but for the monitor's own edge", () => {
    for (const group of ["chair", "desk", "phone"]) {
      assert.equal(most(shares(group, 0)), 0);
      assert.equal(most(shares(group, 3)), 0);
    }
    const monitor = shares("monitor", 0);
    assert.ok(most(monitor) > 0.9);
    assert.ok(monitor.filter((value) => value > 0.1).length < monitor.length / 4);
  });

  test("the light fades with distance: the hand nearer the screen is lit more", () => {
    const [left, , right] = box("hands");
    const middle = (left + right) / 2;
    assert.ok(mean(shares("hands", 0, (x) => x > middle)) > mean(shares("hands", 0, (x) => x <= middle)));
  });
});

describe("the desk scene on the two themes", () => {
  const index = (name: string) => rules.groups.indexOf(name);
  const fill = Object.keys(rules.lightFill).map(index);
  const isFill = (point: number) => fill.includes(shape.group[point]);

  test("the file is the one particles.json describes", () => {
    const { desk } = manifest.images;
    assert.equal(cloud.count, desk.count);
    assert.equal(file.byteLength, desk.bytes);
    assert.ok(Math.abs(cloud.sizeMax - desk.sizeMax) < 1e-9 && Math.abs(cloud.inkSizeMax - desk.inkSizeMax) < 1e-9);
    const counts: Record<string, number> = {};
    for (const group of cloud.group) counts[rules.groups[group]] = (counts[rules.groups[group]] ?? 0) + 1;
    assert.deepEqual(counts, desk.groupCounts);
  });

  test("the fill comes last, fills his hair and his trousers and draws his near arm, and is not there on the dark theme", () => {
    assert.deepEqual(rules.lightFill, { hairFill: "hair", bodyFill: "body" });
    const first = [...shape.group.keys()].find(isFill) ?? shape.count;
    assert.ok(first > 0 && first < shape.count);
    for (let point = 0; point < shape.count; point++) {
      assert.equal(isFill(point), point >= first);
      if (!isFill(point)) continue;
      // No strength on the dark theme, so the shader drops it there. It takes no light and does not type.
      assert.equal(shape.look[point * 4 + 2], 0);
      assert.ok(shape.look[point * 4 + 3] > 0.5 && shape.look[point * 4 + 1] > 0);
      for (let slot = 0; slot < 4; slot++) assert.equal(life[point * 4 + slot], 0);
    }
    // It lies inside what it fills.
    for (const [name, host] of Object.entries(rules.lightFill)) {
      const [left, top, right, bottom] = box(host);
      const own = box(name);
      assert.ok(own[0] >= left - 0.01 && own[1] >= top - 0.01 && own[2] <= right + 0.01 && own[3] <= bottom + 0.01, name);
    }
  });

  test("on paper his near arm is drawn: a line of his contour round it, and a sleeve a step darker than his chest", () => {
    const within = (x: number, y: number, [left, top, right, bottom]: number[]) =>
      x > left / cloud.width && x < right / cloud.width && y > top / cloud.height && y < bottom / cloud.height;
    // Measured on the photo, in its pixels: the middle of the upper arm, and his chest beside it.
    const sleeve = [560, 330, 625, 430];
    const chest = [660, 300, 760, 410];
    const ink = (name: string, place: number[]) => {
      const found: number[] = [];
      for (let i = 0; i < shape.count; i++) {
        if (shape.group[i] === index(name) && within(shape.position[i * 3], shape.position[i * 3 + 1], place)) found.push(shape.look[i * 4 + 3]);
      }
      return found;
    };
    // The sweater's own dots are not drawn in the sleeve, on paper. The dark theme still has them.
    const had = ink("body", sleeve);
    assert.ok(had.length > 80 && most(had) === 0);
    // The fill draws it instead: closer than his chest is dotted, and stronger.
    const drawn = ink("bodyFill", sleeve);
    const beside = ink("body", chest).filter((value) => value > 0);
    const area = (place: number[]) => (place[2] - place[0]) * (place[3] - place[1]);
    assert.ok(drawn.length / area(sleeve) > (beside.length / area(chest)) * 1.1);
    assert.ok(mean(drawn) > mean(beside) + 0.04 && mean(drawn) < mean(beside) + 0.2);
    // Its edges are lines of the fill at the strength of his outline, which the sweater's fill never has.
    const outline = (name: string) => {
      let count = 0;
      for (let i = 0; i < shape.count; i++) if (shape.group[i] === index(name) && shape.look[i * 4 + 3] > 0.97) count++;
      return count;
    };
    assert.ok(outline("bodyFill") > 150);
    // The underside of his forearm lies along the desk's far edge. The desk's dots on that edge are not drawn
    // there, and his contour is, dot for dot. One more of the desk's is left out, which a dot of his would touch.
    const edge = [585, 480, 765, 506];
    const unseen = ink("desk", edge).filter((value) => value === 0);
    assert.ok(unseen.length > 40);
    assert.ok(ink("bodyFill", edge).filter((value) => value > 0.97).length >= unseen.length - 1);
  });

  test("on paper he is ink alone: the screen's light colours only the things around him", () => {
    const things = ["chair", "desk", "keyboard", "phone", "monitor"].map(index);
    for (let point = 0; point < shape.count; point++) {
      assert.equal(shape.kind[point * KIND + 2], things.includes(shape.group[point]) ? 1 : 0);
    }
  });

  test("on paper his hair is a stipple of a middle tone, darker than his sweater, his skin is one open tone, his clothes are darker than the furniture, and the furniture is pale", () => {
    const ink = (name: string, keep: (x: number, y: number) => boolean = () => true) => {
      const found: number[] = [];
      for (let i = 0; i < shape.count; i++) {
        if (shape.group[i] === index(name) && keep(shape.position[i * 3], shape.position[i * 3 + 1])) found.push(shape.look[i * 4 + 3]);
      }
      return found;
    };
    const least = (values: number[]) => values.reduce((low, value) => Math.min(low, value), 1);
    // His hair is a stipple, not a flat mass: its dots, the ones it had and the fill, are stronger than
    // his sweater's, but not all dark. A good share are the pale dots of a highlight on a curl, more are
    // the dark ones of the shadow between two, and none is too faint to read.
    const hair = [...ink("hair"), ...ink("hairFill")];
    const sweater = ink("body", (_, y) => y < box("hands")[1]);
    const share = (keep: (value: number) => boolean) => hair.filter(keep).length / hair.length;
    assert.ok(mean(hair) > mean(sweater) && mean(hair) > 0.7 && mean(hair) < 0.88);
    assert.ok(share((value) => value < 0.7) > 0.15 && share((value) => value > 0.85) > 0.3);
    assert.ok(least(hair) >= 0.5);
    assert.ok(mean(ink("bodyFill")) > mean(sweater));
    for (const name of ["face", "hands"]) {
      // His face and hands are dotted as his neck is, which takes fewer dots than the dark theme has there.
      // The others have no strength on paper. The ones that are drawn are a mid tone.
      const all = ink(name);
      const drawn = all.filter((value) => value > 0);
      assert.ok(drawn.length > all.length * 0.4 && drawn.length < all.length * 0.8, `${name} is opened up`);
      assert.ok(mean(drawn) > 0.55 && mean(drawn) < 0.9, `${name} is a mid tone`);
      assert.ok(least(drawn) >= 0.4, `${name} has no dot too faint to read`);
    }
    for (const name of ["chair", "desk", "monitor", "phone"]) {
      assert.ok(most(ink(name)) <= 0.6, `${name} is pale`);
      assert.ok(mean(ink(name)) < mean(ink("body")), `${name} is paler than his clothes`);
    }
  });
});
