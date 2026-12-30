import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import { readPixels, type PixelFile } from "./pixels.ts";
import {
  collarRow,
  crownOf,
  hairRow,
  GLYPH_COLS,
  GLYPH_ROWS,
  LETTER_GAP,
  LETTERS,
  LINE_GAP,
  ROLE_PALETTES,
  ROLE_RED,
  ROLE_SCALE,
  ROLE_TOMATO,
  roleWords,
  textFile,
  textGrid,
  upToCollar,
  WORD_GAP,
} from "./role.ts";

const file: PixelFile = JSON.parse(readFileSync(new URL("./portrait-pixels.json", import.meta.url), "utf8"));
const portrait = readPixels(file);
const words = roleWords(site.role);
/** The role as the site draws it: on one line, and one word over the other. */
const line = readPixels(textFile([words], file.gapRatio), ROLE_PALETTES);
const stack = readPixels(textFile(words.map((word) => [word]), file.gapRatio), ROLE_PALETTES);
const shapes = { line, stack };

/** The columns of a grid that have no square in any row. */
const emptyColumns = (grid: string[]) => [...grid[0]].map((_, c) => c).filter((c) => grid.every((row) => row[c] === "0"));
/** How bright a colour written as #rrggbb is, 0..255. */
const brightness = (colour: string) => (parseInt(colour.slice(1, 3), 16) * 299 + parseInt(colour.slice(3, 5), 16) * 587 + parseInt(colour.slice(5, 7), 16) * 114) / 1000;

describe("the role's words", () => {
  test("are the site's role, in capitals the font has", () => {
    assert.deepEqual(words, ["SOFTWARE", "ENGINEER"]);
    for (const letter of words.join("")) assert.ok(LETTERS.includes(letter), `the font has ${letter}`);
  });
});

describe("textGrid", () => {
  test("sets every letter five cells across and seven down", () => {
    for (const letter of LETTERS) {
      const grid = textGrid([[letter]]);
      assert.equal(grid.length, GLYPH_ROWS);
      for (const row of grid) assert.equal(row.length, GLYPH_COLS);
      // Each letter stands the full height of its box. All but I are as wide as it: I sits in its middle three columns.
      assert.ok(grid[0].includes("1") && grid[GLYPH_ROWS - 1].includes("1"), `${letter} reaches top and bottom`);
      const empty = emptyColumns(grid);
      assert.deepEqual(empty, letter === "I" ? [0, GLYPH_COLS - 1] : [], `${letter} is as wide as it should be`);
    }
  });

  test("on one line: one empty cell between letters, three between the words", () => {
    const grid = textGrid([words]);
    assert.equal(grid.length, GLYPH_ROWS);
    const first = words[0].length;
    const second = words[1].length;
    assert.equal(grid[0].length, (first + second) * GLYPH_COLS + (first - 1 + second - 1) * LETTER_GAP + WORD_GAP);
    assert.equal(grid[0].length, 97);
    // The gaps between letters, and the three columns between the words, are empty.
    const gaps: number[] = [];
    let at = 0;
    words.forEach((word, w) => {
      if (w > 0) for (let k = 0; k < WORD_GAP; k++) gaps.push(at++);
      [...word].forEach((_, l) => {
        if (l > 0) for (let k = 0; k < LETTER_GAP; k++) gaps.push(at++);
        at += GLYPH_COLS;
      });
    });
    // Those are empty, and so are only the two side columns of the I's box besides.
    const i = words[1].indexOf("I");
    const iAt = (first * (GLYPH_COLS + LETTER_GAP) - LETTER_GAP + WORD_GAP) + i * (GLYPH_COLS + LETTER_GAP);
    assert.deepEqual(emptyColumns(grid), [...gaps, iAt, iAt + GLYPH_COLS - 1].sort((a, b) => a - b));
  });

  test("one word over the other: each centred, two empty rows between", () => {
    const grid = textGrid(words.map((word) => [word]));
    assert.equal(grid.length, 2 * GLYPH_ROWS + LINE_GAP);
    assert.equal(grid[0].length, 47);
    for (let r = GLYPH_ROWS; r < GLYPH_ROWS + LINE_GAP; r++) assert.ok(!grid[r].includes("1"));
    // Both words are eight letters, so both lines are full width.
    assert.ok(grid.slice(0, GLYPH_ROWS).some((row) => row[0] === "1"));
    assert.ok(grid.slice(GLYPH_ROWS + LINE_GAP).some((row) => row[0] === "1"));
  });

  test("draws W with its middle stroke rising from its foot, and the foot joining all three strokes", () => {
    const grid = textGrid([["W"]]);
    const middle = grid.map((row) => row[2]).join("");
    assert.equal(middle, "0001111");
    assert.equal(grid[GLYPH_ROWS - 1], "01110");
    // The two outer strokes run from the top down to the row over the foot.
    for (let r = 0; r < GLYPH_ROWS - 1; r++) assert.ok(grid[r][0] === "1" && grid[r][GLYPH_COLS - 1] === "1", `row ${r}`);
  });

  test("refuses a letter the font does not have", () => {
    assert.throws(() => textGrid([["SQL"]]), /no "Q"/);
  });
});

describe("the role's colours", () => {
  test("are the page's action colour at rest: red on dark, tomato on light", () => {
    assert.equal(ROLE_RED, "#E5202E");
    assert.equal(ROLE_TOMATO, "#F2462E");
    assert.equal(line.colours.dark.rest[1], "#E5202E");
    assert.equal(line.colours.light.rest[1], "#F2462E");
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    const light = css.slice(css.indexOf('[data-theme="light"] {'));
    assert.match(light.slice(0, light.indexOf("}")), /--action: #f2462e;/);
  });

  test("go one step as the portrait's do: brighter on dark, darker on light", () => {
    assert.ok(brightness(line.colours.dark.pointer[1]) > brightness(ROLE_RED));
    assert.ok(brightness(line.colours.light.pointer[1]) < brightness(ROLE_TOMATO));
  });

  test("use the portrait's gap in every cell, so the squares are the same size", () => {
    for (const shape of Object.values(shapes)) assert.equal(shape.gapRatio, portrait.gapRatio);
  });
});

describe("the role's cell", () => {
  test("is about 30% larger than the portrait's at every cell the hero uses, once rounded to whole pixels", () => {
    assert.equal(ROLE_SCALE, 1.3);
    for (let cell = 3; cell <= 14; cell++) {
      // As the stylesheet rounds it: to the nearest whole pixel.
      const role = Math.round(cell * ROLE_SCALE);
      assert.ok(role / cell >= 1.25 && role / cell <= 1.4, `${cell}px gives ${role}px`);
    }
  });
});

describe("hairRow", () => {
  test("finds the top of his hair at the grid's first row, which has more than two squares", () => {
    assert.equal(hairRow(file), 0);
    assert.equal(hairRow({ ...file, grid: ["0".repeat(file.cols), "1" + "0".repeat(file.cols - 1), ...file.grid.slice(2)] }), 2);
  });
});

describe("crownOf", () => {
  const outline: { grid: string[] } = JSON.parse(readFileSync(new URL("./portrait-silhouette.json", import.meta.url), "utf8"));
  const crown = crownOf(file, outline);

  test("is his hair from its first row to the last row over his face", () => {
    assert.equal(crown.row, hairRow(file));
    // Rows 0 to 21: the first square lighter than his hair, his forehead, is on row 22.
    assert.equal(crown.from.length, 22);
    assert.equal(crown.to.length, 22);
    assert.ok([...file.grid[22]].some((cell) => cell > "1"));
    assert.ok(file.grid.slice(0, 22).every((line) => [...line].every((cell) => cell <= "1")));
  });

  test("says where the outline starts and ends on each row, and it is wider toward his forehead", () => {
    assert.deepEqual([crown.from[0], crown.to[0]], [21, 40]);
    assert.deepEqual([crown.from[8], crown.to[8]], [14, 53]);
    assert.deepEqual([crown.from[18], crown.to[18]], [5, 61]);
    assert.ok(crown.to[18] - crown.from[18] > crown.to[8] - crown.from[8]);
    crown.from.forEach((from, r) => assert.equal(outline.grid[crown.row + r].slice(from, crown.to[r]).includes("0"), false, `row ${r} is whole`));
  });
});

describe("upToCollar", () => {
  test("finds his collar at row 83, the last row with more than two squares", () => {
    assert.equal(collarRow(file), 83);
  });

  test("keeps the grid's size and every row down to the collar as it is", () => {
    const kept = upToCollar(file);
    assert.equal(kept.cols, file.cols);
    assert.equal(kept.rows, file.rows);
    assert.equal(kept.grid.length, file.grid.length);
    for (let r = 0; r <= 83; r++) assert.equal(kept.grid[r], file.grid[r]);
    for (let r = 84; r < file.rows; r++) assert.ok(!/[^0]/.test(kept.grid[r]), `row ${r} is empty`);
  });

  test("leaves out only the two stray squares under the collar", () => {
    const kept = readPixels(upToCollar(file));
    assert.equal(portrait.count - kept.count, 2);
    const strays = [...portrait.row.keys()].filter((index) => portrait.row[index] > 83).map((index) => [portrait.row[index], portrait.col[index]]);
    assert.deepEqual(strays, [
      [86, 10],
      [92, 12],
    ]);
  });
});
