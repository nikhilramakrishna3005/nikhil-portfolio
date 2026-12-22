import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { currentSection } from "./current.ts";

describe("currentSection", () => {
  const line = 400;

  test("is none above the first section", () => {
    assert.equal(currentSection([900, 2400, 5000], line, false), -1);
  });

  test("is a section from the moment its top passes the line", () => {
    assert.equal(currentSection([401, 2400, 5000], line, false), -1);
    assert.equal(currentSection([400, 2400, 5000], line, false), 0);
    assert.equal(currentSection([-1200, 400, 3000], line, false), 1);
  });

  test("stays with the last section passed, through sections the bar does not list", () => {
    // Far below the second section's top, and the third has not reached the line yet.
    assert.equal(currentSection([-4000, -2500, 700], line, false), 1);
  });

  test("is the last section at the end of the page, even if its top never reached the line", () => {
    assert.equal(currentSection([-4000, -2500, 520], line, true), 2);
  });

  test("is none where there are no sections", () => {
    assert.equal(currentSection([], line, false), -1);
    assert.equal(currentSection([], line, true), -1);
  });
});
