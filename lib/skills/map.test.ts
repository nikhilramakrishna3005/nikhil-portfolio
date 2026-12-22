import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import { allSkills, buildMap, lit, proofId, sameFocus, slug, standing, type ProofLink, type SkillGroup } from "./map.ts";

const job: ProofLink = { label: "A job", href: "/#a-job" };
const first: ProofLink = { label: "First", href: "/projects#first" };
const second: ProofLink = { label: "Second", href: "/projects#second" };

const groups: SkillGroup[] = [
  {
    title: "Build",
    skills: [
      { name: "Java", proof: [job, first] },
      { name: "REST APIs", proof: [job] },
    ],
  },
  { title: "Test", skills: [{ name: "Load tests", proof: [first, second] }] },
];

const map = buildMap(groups, [job, first, second]);

describe("slug and proofId", () => {
  test("a name becomes lower case words joined by hyphens", () => {
    assert.equal(slug("Next.js API routes"), "next-js-api-routes");
    assert.equal(slug("  k6 load tests "), "k6-load-tests");
  });

  test("a project or job is known by the place its link leads to", () => {
    assert.equal(proofId(first), "first");
    assert.equal(proofId(job), "a-job");
    assert.equal(proofId({ label: "No Place", href: "/projects" }), "no-place");
  });
});

describe("buildMap", () => {
  test("keeps the given order and counts the skills each one proves", () => {
    assert.deepEqual(
      map.proofs.map((proof) => [proof.id, proof.count]),
      [
        ["a-job", 2],
        ["first", 2],
        ["second", 1],
      ],
    );
  });

  test("keeps every group and skill in place, with what proves each", () => {
    assert.deepEqual(
      map.groups.map((group) => group.title),
      ["Build", "Test"],
    );
    assert.deepEqual(allSkills(map), [
      { id: "java", name: "Java", group: 0, row: 0, proofs: ["a-job", "first"] },
      { id: "rest-apis", name: "REST APIs", group: 0, row: 1, proofs: ["a-job"] },
      { id: "load-tests", name: "Load tests", group: 1, row: 0, proofs: ["first", "second"] },
    ]);
  });

  test("adds what proves a skill but is missing from the order, after the rest", () => {
    const short = buildMap(groups, [first]);
    assert.deepEqual(
      short.proofs.map((proof) => [proof.id, proof.label, proof.count]),
      [
        ["first", "First", 2],
        ["a-job", "A job", 2],
        ["second", "Second", 1],
      ],
    );
  });

  test("lists one that proves nothing, with a count of zero", () => {
    const idle = buildMap(groups, [job, first, second, { label: "Idle", href: "/projects#idle" }]);
    assert.equal(idle.proofs.at(-1)?.count, 0);
  });
});

describe("lit", () => {
  test("nothing in focus lights nothing", () => {
    const none = lit(map, null);
    assert.equal(none.skills.size, 0);
    assert.equal(none.proofs.size, 0);
    assert.deepEqual(none.wires, []);
  });

  test("a skill lights itself and everything that proves it", () => {
    const found = lit(map, { kind: "skill", id: "java" });
    assert.deepEqual([...found.skills], ["java"]);
    assert.deepEqual([...found.proofs], ["a-job", "first"]);
    assert.deepEqual(found.wires, [
      { skill: "java", proof: "a-job" },
      { skill: "java", proof: "first" },
    ]);
  });

  test("a project lights itself and every skill it proves", () => {
    const found = lit(map, { kind: "proof", id: "first" });
    assert.deepEqual([...found.proofs], ["first"]);
    assert.deepEqual([...found.skills], ["java", "load-tests"]);
    assert.deepEqual(found.wires, [
      { skill: "java", proof: "first" },
      { skill: "load-tests", proof: "first" },
    ]);
  });

  test("a focus the map does not hold lights nothing", () => {
    assert.deepEqual(lit(map, { kind: "skill", id: "cobol" }).wires, []);
    assert.deepEqual(lit(map, { kind: "proof", id: "nowhere" }).wires, []);
  });
});

describe("standing", () => {
  test("is idle while nothing is in focus, then lit or dim", () => {
    const ids = new Set(["java"]);
    assert.equal(standing(ids, "java", false), "idle");
    assert.equal(standing(ids, "java", true), "lit");
    assert.equal(standing(ids, "rest-apis", true), "dim");
  });

  test("two focuses are the same when kind and id match", () => {
    assert.equal(sameFocus({ kind: "skill", id: "java" }, { kind: "skill", id: "java" }), true);
    assert.equal(sameFocus({ kind: "skill", id: "java" }, { kind: "proof", id: "java" }), false);
    assert.equal(sameFocus(null, null), true);
    assert.equal(sameFocus(null, { kind: "skill", id: "java" }), false);
  });
});

describe("the site's own skills", () => {
  const { groups: copy, proofs } = site.skills;
  const built = buildMap(copy, proofs.items);
  const skills = allSkills(built);

  test("every skill and group is kept, in order", () => {
    assert.deepEqual(
      built.groups.map((group) => [group.title, group.skills.map((skill) => skill.name)]),
      copy.map((group) => [group.title, group.skills.map((skill) => skill.name)]),
    );
  });

  test("every skill has an id of its own", () => {
    assert.equal(new Set(skills.map((skill) => skill.id)).size, skills.length);
  });

  test("every proof link of every skill has a chip, and the chips are only those listed", () => {
    assert.deepEqual(
      built.proofs.map((proof) => proof.label),
      proofs.items.map((proof) => proof.label),
    );
    for (const group of copy) {
      for (const skill of group.skills) {
        for (const proof of skill.proof) {
          const chip = built.proofs.find((each) => each.id === proofId(proof));
          assert.deepEqual(chip && { label: chip.label, href: chip.href }, proof, `${skill.name}: ${proof.label}`);
        }
      }
    }
  });

  test("a chip's count is the number of skills that link to it, and every chip proves something", () => {
    for (const chip of built.proofs) {
      const linked = copy.flatMap((group) => group.skills).filter((skill) => skill.proof.some((proof) => proof.href === chip.href));
      assert.equal(chip.count, linked.length, chip.label);
      assert.ok(chip.count > 0, chip.label);
      assert.equal(lit(built, { kind: "proof", id: chip.id }).skills.size, chip.count, chip.label);
    }
  });

  test("the counts add up to every proof link in the copy", () => {
    const links = copy.flatMap((group) => group.skills).reduce((sum, skill) => sum + skill.proof.length, 0);
    assert.equal(
      built.proofs.reduce((sum, proof) => sum + proof.count, 0),
      links,
    );
  });
});
