import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import { DENSITIES, charmPicture, charmWidths, type CharmFiles } from "./charm.ts";

const charm = site.nav.charm;
const folder = new URL("../../public/keychain/", import.meta.url);
const files: CharmFiles = JSON.parse(readFileSync(new URL("charm.json", folder), "utf8"));

describe("the charm's sizes", () => {
  test("are the approved ones: art 108 and 76 on a wide screen, 88 from 1000px to 1350px, 70 and 63 below, at half", () => {
    assert.deepEqual(charm.art, { wide: [108, 76], mid: [88, 76], narrow: [70, 63] });
    assert.equal(charm.scale, 0.5);
  });

  test("hang from the ring at the top of the artwork", () => {
    assert.deepEqual(charm.pivot, { x: 50, y: 3.4 });
  });

  test("need a file at one, two and three device pixels for each width it is drawn at", () => {
    assert.deepEqual(DENSITIES, [1, 2, 3]);
    assert.deepEqual(charmWidths(charm), [32, 35, 38, 44, 54, 63, 70, 76, 88, 95, 105, 108, 114, 132, 162]);
  });
});

describe("the charm's files", () => {
  test("are the ones its sizes ask for: run `npm run keychain` after changing the charm in content/site.ts", () => {
    assert.deepEqual(files.widths, charmWidths(charm));
  });

  test("are all in public/keychain, as AVIF and as WebP, and none is empty", () => {
    for (const width of files.widths) {
      for (const type of ["avif", "webp"]) {
        const file = new URL(`${charm.src.split("/").pop()}-${width}.${type}`, folder);
        assert.ok(existsSync(file) && statSync(file).size > 0, file.pathname);
      }
    }
  });

  test("are never wider than the artwork: it is only ever made smaller", () => {
    assert.ok(Math.max(...files.widths) <= files.width);
  });
});

describe("charmPicture", () => {
  const picture = charmPicture(charm, files);

  test("lists every file with its width, AVIF and WebP", () => {
    assert.equal(picture.avif.split(", ").length, files.widths.length);
    assert.ok(picture.avif.startsWith("/keychain/charm-32.avif 32w, /keychain/charm-35.avif 35w"));
    assert.ok(picture.webp.endsWith("/keychain/charm-162.webp 162w"));
    assert.equal(picture.src, "/keychain/charm-108.webp");
  });

  test("tells the browser how wide the charm is laid out at each width of screen", () => {
    assert.equal(picture.sizes, "(min-width: 1351px) 54px, (min-width: 1000px) 44px, 35px");
  });

  test("gives the picture its shape before it loads, and no words: it is decoration", () => {
    assert.equal(picture.width, 54);
    assert.equal(picture.height, 81);
    assert.equal(picture.alt, "");
  });

  test("carries what the charm says to the cord: two lines, as content/site.ts has them", () => {
    assert.deepEqual(picture.says, ["“I never go back on my word.", "That’s my ninja way.”"]);
  });

  test("hands the stylesheet the art sizes as plain numbers, the scale, the shape and the pivot", () => {
    assert.deepEqual(picture.style, {
      "--art-narrow": "70",
      "--art-narrow-shut": "63",
      "--art-mid": "88",
      "--art-mid-shut": "76",
      "--art-wide": "108",
      "--art-wide-shut": "76",
      "--charm-scale": "0.5",
      "--charm-ratio": "1.5",
      "--charm-pivot": "50% 3.4%",
    });
  });
});
