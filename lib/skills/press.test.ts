import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import { buildMap, lit } from "./map.ts";
import { cardPress, chipPress, FIRST_OPEN, litIn, toggled } from "./press.ts";

describe("chipPress", () => {
  test("on a narrow screen a pointer only lights the chip, whatever the pointer", () => {
    assert.equal(chipPress({ keyboard: false, finger: true, wide: false }), "light");
    assert.equal(chipPress({ keyboard: false, finger: false, wide: false }), "light");
  });

  test("on a wide screen a mouse follows the chip and a finger lights it", () => {
    assert.equal(chipPress({ keyboard: false, finger: false, wide: true }), "follow");
    assert.equal(chipPress({ keyboard: false, finger: true, wide: true }), "light");
  });

  test("the keyboard always follows the chip, so it stays a real link", () => {
    assert.equal(chipPress({ keyboard: true, finger: false, wide: false }), "follow");
    assert.equal(chipPress({ keyboard: true, finger: false, wide: true }), "follow");
    assert.equal(chipPress({ keyboard: true, finger: true, wide: false }), "follow");
  });
});

describe("cardPress", () => {
  test("a press lights a card under a finger, and under any pointer on a narrow screen", () => {
    assert.equal(cardPress({ finger: true, wide: true }), true);
    assert.equal(cardPress({ finger: true, wide: false }), true);
    assert.equal(cardPress({ finger: false, wide: false }), true);
  });

  test("under a mouse on a wide screen a press does nothing: pointing is enough", () => {
    assert.equal(cardPress({ finger: false, wide: true }), false);
  });
});

describe("toggled", () => {
  test("only the first group is open when the page arrives", () => {
    assert.deepEqual(FIRST_OPEN, [0]);
  });

  test("a press opens a closed group and leaves the others as they were", () => {
    assert.deepEqual(toggled(FIRST_OPEN, 3), [0, 3]);
    assert.deepEqual(toggled([0, 3], 1), [0, 1, 3]);
  });

  test("a press closes an open group, the first one too", () => {
    assert.deepEqual(toggled([0, 3], 3), [0]);
    assert.deepEqual(toggled(FIRST_OPEN, 0), []);
  });

  test("what it is given is left untouched", () => {
    const open = [0, 2];
    toggled(open, 1);
    toggled(open, 2);
    assert.deepEqual(open, [0, 2]);
  });
});

describe("litIn", () => {
  const { groups, proofs } = site.skills;
  const map = buildMap(groups, proofs.items);

  test("with nothing lit every group counts none", () => {
    const shown = lit(map, null);
    for (const group of map.groups) assert.equal(litIn(group.skills, shown.skills), 0);
  });

  test("the groups' counts for a chip add up to the number on the chip", () => {
    for (const proof of map.proofs) {
      const shown = lit(map, { kind: "proof", id: proof.id });
      const total = map.groups.reduce((sum, group) => sum + litIn(group.skills, shown.skills), 0);
      assert.equal(total, proof.count, proof.label);
    }
  });

  test("a lit skill counts once, in its own group", () => {
    const skill = map.groups[1].skills[0];
    const shown = lit(map, { kind: "skill", id: skill.id });
    assert.deepEqual(
      map.groups.map((group) => litIn(group.skills, shown.skills)),
      map.groups.map((_, index) => (index === 1 ? 1 : 0)),
    );
  });
});
