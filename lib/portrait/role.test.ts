import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import { readPixels, type PixelFile } from "./pixels.ts";
import {
  collarRow,
  eyeLineOf,
  EYE_ROWS,
  hairRow,
  LETTER_SPACE_MOST,
  letteringFile,
  LINE_GAP,
  ROLE_PALETTES,
  ROLE_PLACE,
  ROLE_RED,
  ROLE_SCALE,
  ROLE_TOMATO,
  stacked,
  upToCollar,
  wordSpans,
  type LetteringFile,
} from "./role.ts";

const file: PixelFile = JSON.parse(readFileSync(new URL("./portrait-pixels.json", import.meta.url), "utf8"));
const portrait = readPixels(file);
/** The role's lettering, as scripts/build_role.py reads it off the drawing. */
const lettering: LetteringFile = JSON.parse(readFileSync(new URL("./role-pixels.json", import.meta.url), "utf8"));
/** The role as the site draws it: on one line, and one word over the other. */
const line = readPixels(letteringFile(lettering.grid, file.gapRatio), ROLE_PALETTES);
const stack = readPixels(letteringFile(stacked(lettering.grid), file.gapRatio), ROLE_PALETTES);
const shapes = { line, stack };

/** The columns of a grid that have no square in any row. */
const emptyColumns = (grid: string[]) => [...grid[0]].map((_, c) => c).filter((c) => grid.every((row) => row[c] === "0"));
/** The runs of columns with no square in them: how many columns each has, from the left. */
const emptyRuns = (grid: string[]) => {
  const runs: number[] = [];
  emptyColumns(grid).forEach((c, i, all) => (i > 0 && all[i - 1] === c - 1 ? runs[runs.length - 1]++ : runs.push(1)));
  return runs;
};
/** How many squares a grid has. */
const squares = (grid: string[]) => grid.join("").split("1").length - 1;
/** How bright a colour written as #rrggbb is, 0..255. */
const brightness = (colour: string) => (parseInt(colour.slice(1, 3), 16) * 299 + parseInt(colour.slice(3, 5), 16) * 587 + parseInt(colour.slice(5, 7), 16) * 114) / 1000;

describe("the role's lettering", () => {
  test("says the site's role", () => {
    assert.equal(lettering.label, site.role);
    assert.equal(lettering.label, "Software Engineer");
  });

  test("is 206 cells across and 15 down, each with a square or without", () => {
    assert.deepEqual([lettering.cols, lettering.rows], [206, 15]);
    assert.equal(lettering.grid.length, lettering.rows);
    for (const row of lettering.grid) assert.match(row, /^[01]{206}$/);
    assert.equal(squares(lettering.grid), 1549);
  });

  test("fills its grid: squares on its first and last column and row", () => {
    const { grid } = lettering;
    assert.ok(grid[0].includes("1") && grid[grid.length - 1].includes("1"));
    assert.ok(grid.some((row) => row[0] === "1") && grid.some((row) => row[row.length - 1] === "1"));
  });

  test("has sixteen letters: two empty columns between two of a word, eight between the words", () => {
    assert.deepEqual(emptyRuns(lettering.grid), [2, 2, 2, 2, 2, 2, 2, 8, 2, 2, 2, 2, 2, 2, 2]);
    assert.equal(lettering.label.replace(/\s/g, "").length, emptyRuns(lettering.grid).length + 1);
  });

  test("is bold: the stem of a letter is three cells across", () => {
    // The T's stem and the I, top to foot of their rows.
    assert.equal(lettering.grid[8].slice(37, 52), "000000111000000");
    assert.equal(lettering.grid[8].slice(152, 159), "0011100");
  });

  test("is the drawing's in assets-src, where that is at hand", (t) => {
    const drawing = new URL("../../assets-src/reference/bold-pixel/Pixel-Role.svg", import.meta.url);
    if (!existsSync(drawing)) return t.skip("assets-src is not here");
    // Each square of the drawing is a move to its corner on a pitch of 3: so many of them, and one at each this grid has.
    const corners = [...readFileSync(drawing, "utf8").matchAll(/M(-?[\d.]+) (-?[\d.]+)h/g)].map((m) => [Number(m[1]) / 3, Number(m[2]) / 3]);
    assert.equal(corners.length, squares(lettering.grid));
    for (const [col, row] of corners) assert.equal(lettering.grid[row]?.[col], "1", `a square at ${col}, ${row}`);
  });
});

describe("wordSpans", () => {
  test("finds the two words: SOFTWARE on columns 0 to 105, ENGINEER on 114 to 205", () => {
    assert.ok(LETTER_SPACE_MOST >= 2 && LETTER_SPACE_MOST < 8);
    assert.deepEqual(wordSpans(lettering.grid), [
      { from: 0, to: 106 },
      { from: 114, to: 206 },
    ]);
  });

  test("takes a grid of one word, or of none", () => {
    assert.deepEqual(wordSpans(["0110", "0100"]), [{ from: 1, to: 3 }]);
    assert.deepEqual(wordSpans(["000"]), []);
    assert.deepEqual(wordSpans([]), []);
  });
});

describe("stacked", () => {
  const grid = stacked(lettering.grid);

  test("sets one word under the other, four empty rows between", () => {
    assert.equal(LINE_GAP, 4);
    assert.equal(grid.length, 2 * lettering.rows + LINE_GAP);
    assert.deepEqual([stack.cols, stack.rows], [106, 34]);
    for (const row of grid) assert.equal(row.length, 106);
    for (let r = lettering.rows; r < lettering.rows + LINE_GAP; r++) assert.ok(!grid[r].includes("1"), `row ${r} is empty`);
  });

  test("keeps every square: the first word as it is, the second in the middle under it", () => {
    assert.equal(squares(grid), squares(lettering.grid));
    assert.equal(stack.count, line.count);
    lettering.grid.forEach((row, r) => {
      assert.equal(grid[r], row.slice(0, 106));
      // ENGINEER is 92 across, so it starts 7 in and ends 7 short.
      assert.equal(grid[lettering.rows + LINE_GAP + r], "0".repeat(7) + row.slice(114) + "0".repeat(7));
    });
  });
});

describe("the role's place", () => {
  test("is what the hero was laid out with: 97 by 7 on one line, 47 by 16 with one word over the other", () => {
    assert.deepEqual(ROLE_PLACE, { line: { cols: 97, rows: 7 }, stack: { cols: 47, rows: 16 } });
  });

  test("has fewer cells than the lettering both ways, and nearly its shape", () => {
    for (const [name, shape] of Object.entries(shapes)) {
      const place = ROLE_PLACE[name as keyof typeof ROLE_PLACE];
      assert.ok(shape.cols > 2 * place.cols && shape.rows > 2 * place.rows, name);
      // Drawn as wide as its place, the lettering is within a seventh of the place's height.
      const tall = (shape.rows * place.cols) / shape.cols;
      assert.ok(Math.abs(tall / place.rows - 1) < 1 / 7, `${name}: ${tall} against ${place.rows}`);
    }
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

describe("a cell of the role's place", () => {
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

describe("eyeLineOf", () => {
  const outline: { grid: string[] } = JSON.parse(readFileSync(new URL("./portrait-silhouette.json", import.meta.url), "utf8"));
  const eyes = eyeLineOf(file, outline);
  /** The columns of a row, inside his face, that have no square: the dark of an eye. His nose is lit from column 32 to 36. */
  const dark = (row: number, from: number, to: number) => [...file.grid[row]].map((cell, c) => (cell === "0" && c >= from && c < to ? c : -1)).filter((c) => c >= 0);

  test("his eyes are on rows 39 to 41: dark on both sides of his nose, with their lights in them", () => {
    assert.deepEqual(EYE_ROWS, { first: 39, last: 41 });
    for (let row = EYE_ROWS.first; row <= EYE_ROWS.last; row++) {
      assert.ok(dark(row, 22, 32).length > 0, `the left eye is on row ${row}`);
      assert.ok(dark(row, 37, 47).length > 0, `the right eye is on row ${row}`);
    }
    // The light in each eye: squares with dark on both sides of them.
    assert.equal(file.grid[40].slice(23, 32), "011001100");
    assert.equal(file.grid[40].slice(37, 47), "0011001100");
    // Under them his cheeks are whole again from one side of his face to the other.
    assert.deepEqual(dark(43, 17, 52), []);
  });

  test("is the row through the middle of them, and the outer edges of his hair about it", () => {
    assert.equal(eyes.row, 40);
    assert.deepEqual([eyes.from, eyes.to], [1, 66]);
    // On the rows of his eyes and one more each way the outline is whole from column 2, and ends before 64 to 66.
    for (let r = 38; r <= 42; r++) {
      const line = outline.grid[r];
      assert.equal(line.indexOf("1"), 2, `row ${r}`);
      assert.ok(line.lastIndexOf("1") + 1 <= eyes.to && line.lastIndexOf("1") + 1 >= 64, `row ${r}`);
      assert.equal(line.slice(2, line.lastIndexOf("1") + 1).includes("0"), false, `row ${r} is whole`);
      // Nothing is drawn on it outside the two edges.
      assert.equal(/[^0]/.test(file.grid[r].slice(0, eyes.from) + file.grid[r].slice(eyes.to)), false, `row ${r}`);
    }
    assert.equal(outline.grid[39].lastIndexOf("1") + 1, 66);
    // The picture has a loose square of his hair just outside the outline, on two of those rows.
    assert.equal(file.grid[39][1] + file.grid[40][1], "11");
  });

  test("his face is well inside those edges", () => {
    // The squares of his face on the row: all but the loose one of his hair.
    const face = [...file.grid[eyes.row]].map((cell, c) => (cell !== "0" && c > 2 ? c : -1)).filter((c) => c >= 0);
    assert.deepEqual([face[0], face[face.length - 1]], [17, 49]);
    assert.ok(face[0] - eyes.from >= 15 && eyes.to - 1 - face[face.length - 1] >= 15);
  });

  test("with nothing drawn outside the outline the edges are the outline's own", () => {
    const bare = { ...file, grid: file.grid.map((row, r) => (r >= 38 && r <= 42 ? "00" + row.slice(2) : row)) };
    assert.deepEqual([eyeLineOf(bare, outline).from, eyeLineOf(bare, outline).to], [2, 66]);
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
