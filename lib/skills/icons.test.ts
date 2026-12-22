import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import { FALLBACK, iconKeys, iconsFor } from "./icons.ts";

const names = site.skills.groups.flatMap((group) => group.skills.map((skill) => skill.name));

describe("iconsFor", () => {
  test("every skill on the site has an icon of its own", () => {
    for (const name of names) {
      const icons = iconsFor(name);
      assert.ok(icons.length >= 1, name);
      assert.ok(!icons.includes(FALLBACK), `${name} has only the neutral icon`);
    }
  });

  test("a skill named after two things shows both", () => {
    assert.deepEqual(iconsFor("Python and FastAPI"), ["python", "fastapi"]);
    assert.deepEqual(iconsFor("JUnit and Testcontainers"), ["junit", "testcontainers"]);
  });

  test("only known icons are named", () => {
    for (const name of names) {
      for (const icon of iconsFor(name)) assert.ok(iconKeys.includes(icon), `${name}: ${icon}`);
    }
  });

  test("a skill it does not know gets the neutral icon", () => {
    assert.deepEqual(iconsFor("COBOL"), [FALLBACK]);
  });
});
