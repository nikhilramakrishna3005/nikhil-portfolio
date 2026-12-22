import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { narrow, rank, stepped, type MenuGroup, type MenuItem } from "./menu.ts";

const work: MenuItem = { id: "work", label: "Work", href: "#work" };
const seats: MenuItem = { id: "seats", label: "Who gets the last seats?", href: "#last-seats" };
const fairShot: MenuItem = { id: "fairshot", label: "FairShot", hint: "Random-draw reservation queue.", href: "#fairshot" };
const tapAct: MenuItem = { id: "tapact", label: "TapAct", hint: "Activity tracker with 1v1 duels and offline sync.", href: "#tapact" };
const copy: MenuItem = { id: "copy", label: "Copy email", hint: "someone@example.com", action: "copy-email" };
const resume: MenuItem = { id: "resume", label: "Open resume", hint: "PDF", also: "cv", href: "/resume.pdf" };

const groups: MenuGroup[] = [
  { title: "Sections", items: [work, seats] },
  { title: "Projects", items: [fairShot, tapAct] },
  { title: "Actions", items: [copy, resume] },
];

const ids = (found: MenuGroup[]) => found.flatMap((group) => group.items.map((item) => item.id));

describe("rank", () => {
  test("takes anything when nothing is typed", () => {
    assert.equal(rank(work, ""), 0);
    assert.equal(rank(work, "   "), 0);
  });

  test("puts the start of a word ahead of the middle of one", () => {
    assert.equal(rank(fairShot, "fair"), 0);
    assert.equal(rank(fairShot, "shot"), 1);
    assert.equal(rank(fairShot, "tap"), -1);
  });

  test("ignores case and looks in the hint and the hidden words", () => {
    assert.equal(rank(fairShot, "QUEUE"), 0);
    assert.equal(rank(resume, "cv"), 0);
    assert.equal(rank(copy, "example"), 0);
  });

  test("needs every word typed, in any order", () => {
    assert.equal(rank(seats, "seats last"), 0);
    assert.equal(rank(seats, "last bots"), -1);
  });
});

describe("narrow", () => {
  test("keeps everything, in order, when nothing is typed", () => {
    assert.deepEqual(narrow(groups, ""), groups);
  });

  test("drops what does not match, and groups left empty", () => {
    const found = narrow(groups, "email");
    assert.deepEqual(found.map((group) => group.title), ["Actions"]);
    assert.deepEqual(ids(found), ["copy"]);
  });

  test("lists better answers first inside a group", () => {
    // "shot" is the middle of a word in the first and the start of one in the second.
    const both: MenuGroup[] = [{ title: "Projects", items: [fairShot, { ...tapAct, hint: "Shot clock." }] }];
    assert.deepEqual(ids(narrow(both, "shot")), ["tapact", "fairshot"]);
  });

  test("keeps the order of equally good answers", () => {
    // Both start a word with "w": "Work" and "Who".
    assert.deepEqual(ids(narrow([groups[0]], "w")), ["work", "seats"]);
  });

  test("finds nothing for a word that is nowhere", () => {
    assert.deepEqual(narrow(groups, "kubernetes"), []);
  });
});

describe("stepped", () => {
  test("moves on and back", () => {
    assert.equal(stepped(0, 1, 5), 1);
    assert.equal(stepped(3, -1, 5), 2);
  });

  test("goes round at either end", () => {
    assert.equal(stepped(4, 1, 5), 0);
    assert.equal(stepped(0, -1, 5), 4);
  });

  test("has no place in an empty list", () => {
    assert.equal(stepped(0, 1, 0), -1);
  });
});
