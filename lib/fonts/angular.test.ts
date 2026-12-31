import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";

/*
 * NRK Angular, the display face, is the site's own font and has only the characters it was given:
 * scripts/build_font.py writes the list of them beside this file. A word set in it with a
 * character it lacks would show that one character in another face, so the site's copy is checked
 * against the list here.
 */
const font = JSON.parse(readFileSync(new URL("./angular.json", import.meta.url), "utf8")) as { family: string; characters: string };
const has = new Set([...font.characters]);

/*
 * Characters in the copy that are never set in the display face: the bar in a page's title, which
 * no page shows; the braces of a placeholder, which are filled in before anything is shown; and
 * three that stand only in text set in the other faces.
 */
const ELSEWHERE = new Set(["|", "{", "}", "…", "©", "⌘"]);

/** Every string of the copy, with where it is. */
function strings(value: unknown, path: string, into: [string, string][] = []): [string, string][] {
  if (typeof value === "string") into.push([path, value]);
  else if (Array.isArray(value)) value.forEach((item, index) => strings(item, `${path}[${index}]`, into));
  else if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) strings(item, `${path}.${key}`, into);
  return into;
}

describe("NRK Angular", () => {
  test("has the capitals, the digits and the signs the brief asked for", () => {
    const asked = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -.,'’‘\"“”/?!:;&+%@()#·–—≈→↗↓";
    for (const character of asked) assert.ok(has.has(character), `no ${JSON.stringify(character)}`);
  });

  test("has every character of the site's copy, set in capitals", () => {
    for (const [path, text] of strings(site, "site")) {
      for (const character of text.toUpperCase()) {
        if (ELSEWHERE.has(character)) continue;
        assert.ok(has.has(character), `${path} has ${JSON.stringify(character)}, which the display face lacks: ${text}`);
      }
    }
  });

  test("is on disk in both formats", () => {
    const file = (name: string) => readFileSync(new URL(`../../app/fonts/${name}`, import.meta.url));
    assert.equal(file("NRKAngular.woff2").subarray(0, 4).toString("latin1"), "wOF2");
    assert.equal(file("NRKAngular.woff").subarray(0, 4).toString("latin1"), "wOFF");
  });
});
