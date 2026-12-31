import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  blend,
  cellSize,
  cellsNear,
  darkPalette,
  fineCell,
  fineSquare,
  fineTop,
  GRID_LINE,
  HOME,
  HOVER_REACH,
  INTRO_FADE,
  introAlpha,
  LEVEL2_COLOR,
  LIGHT_BRIGHTNESS,
  LIGHT_FILL,
  LIGHT_INK,
  LIGHT_INSIDE,
  LIGHT_PALETTE,
  LIGHT_PAPER,
  placeCells,
  placeFine,
  placeSquares,
  portraitShape,
  pushAt,
  readPixels,
  REPEL_PUSH,
  REPEL_REACH,
  REPEL_SCAN,
  repelScale,
  SPRING_DAMPING,
  SPRING_STIFFNESS,
  springSpeed,
  squareIn,
  STILL_CELL,
  stillPaths,
  type Backing,
  type Palette,
  type PixelFile,
  type SilhouetteFile,
} from "./pixels.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** The picture the site draws. */
const file: PixelFile = JSON.parse(read("./portrait-pixels.json"));
const pixels = readPixels(file);
/** The outline of his hair and head, and the picture read with it, as the site reads it. */
const silhouette: SilhouetteFile = JSON.parse(read("./portrait-silhouette.json"));
const shaped = readPixels(file, undefined, portraitShape(silhouette, file.palette));
/** What it has behind it. */
const behind = ((): Backing => {
  if (!shaped.backing) throw new Error("The picture read with its outline has nothing behind it");
  return shaped.backing;
})();

/** A small picture: three cells across and two down, with every level a palette of four has. */
const small: PixelFile = {
  cols: 3,
  rows: 2,
  background: "#000000",
  gapRatio: 2 / 14,
  palette: { "1": "#111111", "2": "#222222", "3": "#333333", "4": "#444444" },
  grid: ["120", "034"],
};
/** Palettes for it with a colour for all four levels: the file as written on dark, and an ink for each on light. */
const fourInks: Palette = {
  "1": { rest: "#dddddd", pointer: "#cccccc" },
  "2": { rest: "#bbbbbb", pointer: "#aaaaaa" },
  "3": { rest: "#999999", pointer: "#888888" },
  "4": { rest: "#777777", pointer: "#777777" },
};
const four = { dark: darkPalette(small.palette, "2"), light: fourInks };

/** How bright a colour written as #rrggbb is, 0..255. */
const brightness = (colour: string) => (parseInt(colour.slice(1, 3), 16) * 299 + parseInt(colour.slice(3, 5), 16) * 587 + parseInt(colour.slice(5, 7), 16) * 114) / 1000;

describe("the file the site draws", () => {
  test("is the one in assets-src, where that is at hand", (t) => {
    const original = new URL("../../assets-src/portrait-pixels.json", import.meta.url);
    if (!existsSync(original)) return t.skip("assets-src is not here");
    assert.equal(read("./portrait-pixels.json"), readFileSync(original, "utf8"));
  });

  test("has the size it says, and only levels its palette has", () => {
    assert.equal(file.grid.length, file.rows);
    for (const line of file.grid) {
      assert.equal(line.length, file.cols);
      for (const cell of line) assert.ok(cell === "0" || cell in file.palette, `"${cell}" is not a level`);
    }
  });
});

describe("readPixels", () => {
  test("lists every filled cell once, row by row, and no empty one", () => {
    const filled = file.grid.join("").replaceAll("0", "").length;
    assert.equal(pixels.count, filled);
    for (let index = 0; index < pixels.count; index++) {
      const cell = file.grid[pixels.row[index]][pixels.col[index]];
      assert.equal(String(pixels.level[index]), cell);
      assert.equal(pixels.at[pixels.row[index] * pixels.cols + pixels.col[index]], index);
    }
    assert.equal(pixels.at.filter((index) => index >= 0).length, filled);
  });

  test("keeps each cell's level and place as they are written, and each theme's colours by level", () => {
    const read = readPixels(small, four);
    assert.deepEqual([...read.level], [1, 2, 3, 4]);
    assert.deepEqual([...read.col], [0, 1, 1, 2]);
    assert.deepEqual([...read.row], [0, 0, 1, 1]);
    assert.deepEqual(read.colours.dark.rest.slice(1), ["#111111", "#222222", "#333333", "#444444"]);
    assert.deepEqual(read.colours.dark.pointer.slice(1), ["#222222", "#333333", "#444444", "#444444"]);
    assert.deepEqual(read.colours.light.rest.slice(1), ["#dddddd", "#bbbbbb", "#999999", "#777777"]);
    assert.deepEqual(read.colours.light.pointer.slice(1), ["#cccccc", "#aaaaaa", "#888888", "#777777"]);
  });

  test("told nothing, draws the site's picture in the two palettes of this file", () => {
    const dark = darkPalette(file.palette);
    for (const level of [1, 2]) {
      assert.equal(pixels.colours.dark.rest[level], dark[level].rest);
      assert.equal(pixels.colours.dark.pointer[level], dark[level].pointer);
      assert.equal(pixels.colours.light.rest[level], LIGHT_PALETTE[level].rest);
      assert.equal(pixels.colours.light.pointer[level], LIGHT_PALETTE[level].pointer);
    }
  });

  test("has a colour in both themes for every level the site's picture uses", () => {
    for (const level of new Set(pixels.level)) {
      for (const theme of ["dark", "light"] as const) {
        assert.match(pixels.colours[theme].rest[level], /^#[0-9a-f]{6}$/i);
        assert.match(pixels.colours[theme].pointer[level], /^#[0-9a-f]{6}$/i);
      }
    }
  });

  test("refuses a level a palette has no colour for, and says which palette", () => {
    // The light palette of this file knows levels 1 and 2 only. The small picture has 3 and 4.
    assert.throws(() => readPixels(small), /light palette/);
    assert.throws(() => readPixels(small, { dark: { "1": four.dark["1"] }, light: fourInks }), /dark palette/);
    assert.doesNotThrow(() => readPixels({ ...small, grid: ["120", "021"] }));
  });

  test("gives each square its own moment in the intro, the same on every visit", () => {
    const again = readPixels(file);
    assert.deepEqual([...pixels.order], [...again.order]);
    assert.ok(pixels.order.every((order) => order >= 0 && order < 1));
    // Spread over the whole of it, not bunched: a tenth of the squares or so in each tenth.
    for (let tenth = 0; tenth < 10; tenth++) {
      const share = pixels.order.filter((order) => Math.floor(order * 10) === tenth).length / pixels.count;
      assert.ok(share > 0.06 && share < 0.14, `${share} of the squares start in tenth ${tenth}`);
    }
  });

  test("refuses a grid that is not what the file says", () => {
    assert.throws(() => readPixels({ ...small, rows: 3 }, four));
    assert.throws(() => readPixels({ ...small, grid: ["12", "034"] }, four));
    assert.throws(() => readPixels({ ...small, grid: ["120", "035"] }, four));
  });
});

describe("the dark palette", () => {
  test("with level 2 in its own entry is the file as it is written, one entry brighter under the pointer", () => {
    assert.deepEqual(darkPalette(file.palette, "2"), {
      "1": { rest: "#5D5856", pointer: "#938B88" },
      "2": { rest: "#938B88", pointer: "#C9BEBA" },
      "3": { rest: "#C9BEBA", pointer: "#FFF2ED" },
      "4": { rest: "#FFF2ED", pointer: "#FFF2ED" },
    });
  });

  test("with level 2 in entry 3 draws his face in #C9BEBA, and changes no other level", () => {
    const palette = darkPalette(file.palette, "3");
    assert.deepEqual(palette["2"], { rest: "#C9BEBA", pointer: "#FFF2ED" });
    assert.deepEqual({ ...palette, "2": null }, { ...darkPalette(file.palette, "2"), "2": null });
  });

  test("told nothing, draws level 2 in the entry LEVEL2_COLOR names, which the file has", () => {
    assert.ok(LEVEL2_COLOR in file.palette);
    assert.deepEqual(darkPalette(file.palette), darkPalette(file.palette, LEVEL2_COLOR));
    assert.throws(() => darkPalette(file.palette, "5"));
  });

  test("is light on dark: more of him is brighter, and the pointer never dims a square", () => {
    const palette = darkPalette(file.palette);
    assert.ok(brightness(palette["2"].rest) > brightness(palette["1"].rest));
    for (const { rest, pointer } of Object.values(palette)) assert.ok(brightness(pointer) >= brightness(rest));
  });
});

describe("the light palette", () => {
  test("is forest ink on oat paper, and nothing else", () => {
    assert.equal(LIGHT_PAPER, "#F2EBDC");
    assert.equal(LIGHT_INK, "#144333");
    assert.equal(blend(LIGHT_PAPER, LIGHT_INK, 0), LIGHT_PAPER);
    assert.equal(blend(LIGHT_PAPER, LIGHT_INK, 1), LIGHT_INK);
    assert.equal(blend("#000000", "#FFFFFF", 0.5), "#808080");
  });

  test("outside the outline is ink on paper: the more of him the darker", () => {
    assert.equal(LIGHT_PALETTE["1"].rest, blend(LIGHT_PAPER, LIGHT_INK, LIGHT_BRIGHTNESS["1"]));
    assert.equal(LIGHT_PALETTE["2"].rest, blend(LIGHT_PAPER, LIGHT_INK, LIGHT_BRIGHTNESS["2"]));
    assert.equal(LIGHT_PALETTE["1"].rest, "#5B7969");
    assert.equal(LIGHT_PALETTE["2"].rest, "#1D4A3A");
    assert.ok(brightness(LIGHT_PALETTE["2"].rest) < brightness(LIGHT_PALETTE["1"].rest));
    for (const { rest, pointer } of Object.values(LIGHT_PALETTE)) assert.ok(brightness(pointer) <= brightness(rest));
  });

  test("inside the outline is paper in a dark shape: the more of him the lighter, so his face is a face and not its negative", () => {
    assert.equal(LIGHT_INSIDE["1"].rest, "#ABB5A6");
    assert.equal(LIGHT_INSIDE["2"].rest, "#E9E4D5");
    assert.ok(brightness(LIGHT_INSIDE["2"].rest) > brightness(LIGHT_INSIDE["1"].rest));
    assert.ok(brightness(LIGHT_INSIDE["1"].rest) > brightness(LIGHT_FILL.square));
    for (const { rest, pointer } of Object.values(LIGHT_INSIDE)) assert.ok(brightness(pointer) >= brightness(rest));
  });

  test("goes one step under the pointer, and the highest level stays", () => {
    assert.equal(LIGHT_PALETTE["1"].pointer, LIGHT_PALETTE["2"].rest);
    assert.equal(LIGHT_PALETTE["2"].pointer, LIGHT_PALETTE["2"].rest);
    assert.equal(LIGHT_INSIDE["1"].pointer, LIGHT_INSIDE["2"].rest);
    assert.equal(LIGHT_INSIDE["2"].pointer, LIGHT_INSIDE["2"].rest);
  });

  test("fills his hair with ink, and the grid between the cells with ink at 0.86 of its strength", () => {
    assert.equal(GRID_LINE, 0.86);
    assert.equal(LIGHT_FILL.square, LIGHT_INK);
    assert.equal(LIGHT_FILL.gap, "#335B4B");
  });
});

describe("the outline behind the picture", () => {
  test("is on the picture's own grid, and only says inside or outside", () => {
    assert.equal(silhouette.cols, file.cols);
    assert.equal(silhouette.rows, file.rows);
    assert.equal(silhouette.grid.length, file.rows);
    for (const line of silhouette.grid) assert.match(line, new RegExp(`^[01]{${file.cols}}$`));
  });

  test("leaves the picture's squares, levels and places as they are", () => {
    assert.equal(shaped.count, pixels.count);
    assert.deepEqual(shaped.col, pixels.col);
    assert.deepEqual(shaped.row, pixels.row);
    assert.deepEqual(shaped.level, pixels.level);
    assert.deepEqual(shaped.order, pixels.order);
    assert.equal(pixels.backing, null);
    assert.deepEqual(pixels.tone, pixels.level);
  });

  test("gives a square inside it a tone of its own: its level, and the picture's highest more", () => {
    assert.equal(shaped.levels, 4);
    let inside = 0;
    for (let index = 0; index < shaped.count; index++) {
      const within = behind.inside[shaped.row[index] * shaped.cols + shaped.col[index]] === 1;
      assert.equal(shaped.tone[index], shaped.level[index] + (within ? shaped.levels : 0));
      if (within) inside++;
    }
    // Nearly all of him is inside his own outline: only a few squares at the rim of his hair lie past it.
    assert.ok(inside > shaped.count * 0.95, `${inside} of ${shaped.count}`);
  });

  test("draws a tone by its level: on dark the same inside as outside, on light the other way about", () => {
    const { dark, light } = shaped.colours;
    for (const level of [1, 2]) {
      assert.equal(dark.rest[shaped.levels + level], dark.rest[level]);
      assert.equal(dark.pointer[shaped.levels + level], dark.pointer[level]);
      assert.equal(light.rest[level], LIGHT_PALETTE[level].rest);
      assert.equal(light.rest[shaped.levels + level], LIGHT_INSIDE[level].rest);
      assert.equal(light.pointer[shaped.levels + level], LIGHT_INSIDE[level].pointer);
    }
  });

  test("lists the cells inside it with no square, which are his hair: once each, row by row", () => {
    const backing = behind;
    let cells = 0;
    let empty = 0;
    silhouette.grid.forEach((line, r) => {
      [...line].forEach((cell, c) => {
        if (cell !== "1") return;
        cells++;
        if (file.grid[r][c] === "0") empty++;
      });
    });
    assert.equal(backing.inside.reduce((sum, value) => sum + value, 0), cells);
    assert.equal(backing.count, empty);
    assert.ok(empty > 2000, "most of the outline is hair");
    const seen = new Set<number>();
    for (let k = 0; k < backing.count; k++) {
      const at = backing.row[k] * shaped.cols + backing.col[k];
      assert.equal(shaped.at[at], -1, "no square there");
      assert.equal(backing.inside[at], 1);
      assert.ok(!seen.has(at));
      seen.add(at);
      if (k > 0) assert.ok(at > backing.row[k - 1] * shaped.cols + backing.col[k - 1]);
      assert.ok(backing.order[k] >= 0 && backing.order[k] < 1);
    }
  });

  test("is filled on the light theme only", () => {
    assert.deepEqual(shaped.backing?.fill.light, LIGHT_FILL);
    assert.equal(shaped.backing?.fill.dark, undefined);
  });

  test("refuses an outline that is not on the picture's grid", () => {
    assert.throws(() => readPixels(small, four, portraitShape(silhouette, small.palette)), /not on the picture's grid/);
  });

  test("stops at his collar: none of it is under the picture", () => {
    let last = 0;
    for (let index = 0; index < pixels.count; index++) last = Math.max(last, pixels.row[index]);
    silhouette.grid.forEach((line, r) => {
      if (r > 83) assert.ok(!line.includes("1"), `row ${r}`);
    });
    assert.ok(last >= 83);
  });
});

describe("placeCells", () => {
  test("gives every cell's edges on whole device pixels, each cell meeting the next", () => {
    for (const [cell, ratio] of [
      [14, 1],
      [6.4, 2],
      [5, 1.5],
    ]) {
      const { x, y } = placeCells(shaped, cell, ratio);
      assert.equal(x.length, shaped.cols + 1);
      assert.equal(y.length, shaped.rows + 1);
      assert.equal(x[0], 0);
      assert.equal(x[shaped.cols], Math.round(shaped.cols * cell * ratio));
      for (let c = 1; c <= shaped.cols; c++) assert.ok(x[c] > x[c - 1]);
    }
  });

  test("holds each square inside its own cell", () => {
    const squares = placeSquares(shaped, 14, 1);
    const { x, y } = placeCells(shaped, 14, 1);
    for (let index = 0; index < shaped.count; index += 31) {
      assert.ok(squares.x[index] >= x[shaped.col[index]] && squares.x[index] + squares.size <= x[shaped.col[index] + 1]);
      assert.ok(squares.y[index] >= y[shaped.row[index]] && squares.y[index] + squares.size <= y[shaped.row[index] + 1]);
    }
  });

  test("the cells of his hair are placed as squares are", () => {
    const backing = behind;
    const hairs = placeSquares(shaped, 14, 1, backing);
    assert.equal(hairs.x.length, backing.count);
    assert.equal(hairs.size, placeSquares(shaped, 14, 1).size);
    assert.equal(hairs.x[0], backing.col[0] * 14 + 2);
    assert.equal(hairs.y[0], backing.row[0] * 14 + 2);
  });
});

describe("cellSize", () => {
  test("is the largest whole cell at which the grid fits both ways", () => {
    assert.equal(cellSize(966, 1302, 69, 93), 14);
    assert.equal(cellSize(965, 1302, 69, 93), 13);
    assert.equal(cellSize(801.05, 801.05, 69, 93), 8);
    assert.equal(cellSize(2000, 801.05, 69, 93), 8);
    assert.equal(cellSize(512.2, 417.5, 69, 93), 4);
  });

  test("is nothing where not even one pixel a cell fits", () => {
    assert.equal(cellSize(60, 500, 69, 93), 0);
  });
});

describe("squareIn", () => {
  test("at a cell of 14 is 11 across, 2 in from the top left", () => {
    assert.deepEqual(squareIn(14, 2 / 14), { side: 11, offset: 2 });
  });

  test("is whole pixels at every cell size, with a gap left wherever a square is more than two across", () => {
    for (let cell = 1; cell <= 40; cell++) {
      const { side, offset } = squareIn(cell, 2 / 14);
      assert.ok(Number.isInteger(side) && Number.isInteger(offset));
      assert.ok(offset + side <= cell, `a square of ${side} at ${offset} leaves its cell of ${cell}`);
      if (cell > 2) assert.ok(side < cell, `no gap at a cell of ${cell}`);
    }
  });
});

describe("placeSquares", () => {
  test("at a cell of 14 puts each square 2 in from its cell's corner", () => {
    const { size, x, y } = placeSquares(readPixels(small, four), 14, 1);
    assert.equal(size, 11);
    assert.deepEqual([...x], [2, 16, 16, 30]);
    assert.deepEqual([...y], [2, 2, 16, 16]);
  });

  test("on a screen of twice the pixels doubles every number", () => {
    const { size, x, y } = placeSquares(readPixels(small, four), 14, 2);
    assert.equal(size, 22);
    assert.deepEqual([...x], [4, 32, 32, 60]);
    assert.deepEqual([...y], [4, 4, 32, 32]);
  });

  test("lands on whole device pixels at any ratio, all squares one size, none touching the next", () => {
    for (const ratio of [1, 1.25, 1.5, 2, 2.625, 3]) {
      for (const cell of [4, 5, 7, 8, 9, 14]) {
        const { size, x, y } = placeSquares(pixels, cell, ratio);
        assert.ok(Number.isInteger(size) && size > 0);
        for (let index = 0; index < pixels.count; index++) {
          const next = pixels.at[pixels.row[index] * pixels.cols + pixels.col[index] + 1];
          if (pixels.col[index] + 1 < pixels.cols && next >= 0) {
            assert.ok(x[next] - (x[index] + size) >= 1, `no gap at ratio ${ratio}, cell ${cell}`);
          }
          const below = pixels.row[index] + 1 < pixels.rows ? pixels.at[(pixels.row[index] + 1) * pixels.cols + pixels.col[index]] : -1;
          if (below >= 0) assert.ok(y[below] - (y[index] + size) >= 1, `no gap at ratio ${ratio}, cell ${cell}`);
        }
      }
    }
  });
});

/** A picture too fine for whole CSS pixels: 206 cells across and 15 down, as his role's lettering is, with a square in each. */
const oneInk: Palette = { "1": { rest: "#111111", pointer: "#222222" } };
const fine = readPixels(
  { cols: 206, rows: 15, background: "", gapRatio: 2 / 14, palette: { "1": "#111111" }, grid: Array.from({ length: 15 }, () => "1".repeat(206)) },
  { dark: oneInk, light: oneInk },
);

describe("fineCell", () => {
  test("is the whole number of device pixels that brings the picture nearest its place's width", () => {
    // His role's place at 1440 wide is 776 across: 3.77 a cell, so 4 on a screen of one pixel to a pixel, and 8 of two.
    assert.equal(fineCell(776, 206, 1), 4);
    assert.equal(fineCell(776, 206, 2), 8);
    // On a phone it is 291 across: a pixel and a half at two to a pixel, a pixel and a third at three.
    assert.equal(fineCell(291, 206, 2), 3);
    assert.equal(fineCell(291, 206, 3), 4);
    assert.equal(fineCell(679, 206, 1), 3);
    assert.equal(fineCell(679, 206, 2), 7);
  });

  test("is never so many that the picture is wider than it may be", () => {
    // 388 across at two to a pixel is nearest 4, which is 412 wide: more than the 400 there is.
    assert.equal(fineCell(388, 206, 2), 4);
    assert.equal(fineCell(388, 206, 2, 400), 3);
    assert.equal(fineCell(388, 206, 3, 400), 5);
    // A width it fills exactly still fits.
    assert.equal(fineCell(309, 206, 2, 309), 3);
    assert.equal(fineCell(823.9999999, 206, 1, 824), 4);
  });

  test("is never less than one device pixel", () => {
    assert.equal(fineCell(291, 206, 1), 1);
    assert.equal(fineCell(60, 206, 1), 1);
    assert.equal(fineCell(291, 206, 2, 100), 1);
  });
});

describe("fineSquare", () => {
  test("is the portrait's share of a cell, in whole device pixels", () => {
    assert.deepEqual(fineSquare(3, 2 / 14), { side: 2, offset: 0 });
    assert.deepEqual(fineSquare(4, 2 / 14), { side: 3, offset: 1 });
    assert.deepEqual(fineSquare(5, 2 / 14), { side: 4, offset: 1 });
    assert.deepEqual(fineSquare(7, 2 / 14), { side: 6, offset: 1 });
    assert.deepEqual(fineSquare(8, 2 / 14), { side: 6, offset: 1 });
    assert.deepEqual(fineSquare(14, 2 / 14), squareIn(14, 2 / 14));
  });

  test("leaves a gap of at least a device pixel at every cell of two or more, and stays in its cell", () => {
    for (let cell = 2; cell <= 40; cell++) {
      const { side, offset } = fineSquare(cell, 2 / 14);
      assert.ok(Number.isInteger(side) && Number.isInteger(offset) && side >= 1 && offset >= 0);
      assert.ok(side < cell, `no gap at a cell of ${cell}`);
      assert.ok(offset + side <= cell, `a square of ${side} at ${offset} leaves its cell of ${cell}`);
    }
  });

  test("at one device pixel to a cell is the whole cell", () => {
    assert.deepEqual(fineSquare(1, 2 / 14), { side: 1, offset: 0 });
  });
});

describe("placeFine", () => {
  test("puts every square the same whole number of device pixels from the last", () => {
    for (const cell of [1, 2, 3, 4, 5, 7, 8, 9]) {
      const { size, x, y } = placeFine(fine, cell);
      const { side, offset } = fineSquare(cell, fine.gapRatio);
      assert.equal(size, side);
      for (let index = 0; index < fine.count; index++) {
        assert.equal(x[index], fine.col[index] * cell + offset);
        assert.equal(y[index], fine.row[index] * cell + offset);
      }
      // So the gap between two is the same everywhere, and the grid is no wider than its cells.
      assert.equal(x[1] - (x[0] + size), cell - side);
      assert.ok(x[fine.count - 1] + size <= fine.cols * cell && y[fine.count - 1] + size <= fine.rows * cell);
    }
  });

  test("at three device pixels is a square of two and a gap of one", () => {
    const { size, x, y } = placeFine(readPixels(small, four), 3);
    assert.equal(size, 2);
    assert.deepEqual([...x], [0, 3, 3, 6]);
    assert.deepEqual([...y], [0, 0, 3, 3]);
  });
});

describe("fineTop", () => {
  /** Where the last squares of a grid end: `rows` cells down at `unit` to a cell, as squareIn has them. */
  const foot = (rows: number, unit: number) => squareIn(unit, fine.gapRatio).offset + (rows - 1) * unit + squareIn(unit, fine.gapRatio).side;

  test("ends the picture's last squares where its place's would end", () => {
    // His role at 1440 wide: a place of 7 rows at 8, and the lettering at 4.
    for (const [cell, ratio, rows, unit] of [[4, 1, 7, 8], [8, 2, 7, 8], [3, 1, 7, 7], [7, 2, 7, 7], [3, 2, 7, 3], [4, 3, 7, 3], [5, 3, 7, 4], [3, 2, 7, 4]]) {
      const top = fineTop(fine, cell, ratio, rows, unit);
      const own = fineSquare(cell, fine.gapRatio);
      const ends = top + (own.offset + (fine.rows - 1) * cell + own.side) / ratio;
      assert.ok(Math.abs(ends - foot(rows, unit)) < 1e-9, `cell ${cell} at ${ratio}`);
    }
  });

  test("so a picture taller than its place starts above it, and a shorter one inside it", () => {
    // 15 rows at 4 are 60 tall in a place of 56; at 3 they are 45 in a place of 49.
    assert.ok(fineTop(fine, 4, 1, 7, 8) < 0);
    assert.ok(fineTop(fine, 3, 1, 7, 7) > 0);
  });
});

describe("introAlpha", () => {
  test("has nothing at the start and everything at the end, whenever a square starts", () => {
    for (const order of [0, 0.3, 0.999]) {
      assert.equal(introAlpha(0, order), 0);
      assert.equal(introAlpha(1, order), 1);
    }
  });

  test("fades a square in from its own moment, steadily, and never back", () => {
    const starts = 0.5 * (1 - INTRO_FADE);
    assert.equal(introAlpha(starts, 0.5), 0);
    assert.ok(Math.abs(introAlpha(starts + INTRO_FADE / 2, 0.5) - 0.5) < 1e-9);
    assert.ok(Math.abs(introAlpha(starts + INTRO_FADE, 0.5) - 1) < 1e-9);
    assert.equal(introAlpha(starts + INTRO_FADE + 0.01, 0.5), 1);
    let last = 0;
    for (let time = 0; time <= 1; time += 0.01) {
      const alpha = introAlpha(time, 0.5);
      assert.ok(alpha >= last);
      last = alpha;
    }
  });
});

describe("cellsNear", () => {
  test("finds the filled cells whose middle is within three cells, and no others", () => {
    const x = 34.2;
    const y = 30.7;
    const found = new Set(cellsNear(pixels, x, y));
    assert.ok(found.size > 0);
    for (let index = 0; index < pixels.count; index++) {
      const near = Math.hypot(pixels.col[index] + 0.5 - x, pixels.row[index] + 0.5 - y) <= HOVER_REACH;
      assert.equal(found.has(index), near);
    }
  });

  test("finds nothing well away from the picture, and does not look outside the grid", () => {
    assert.deepEqual(cellsNear(pixels, -10, -10), []);
    assert.deepEqual(cellsNear(pixels, pixels.cols + 10, pixels.rows + 10), []);
    assert.doesNotThrow(() => cellsNear(pixels, -1, 0.5));
  });
});

describe("pushAt", () => {
  test("is (1 - distance / 90) squared, times 28 pixels", () => {
    assert.deepEqual([REPEL_REACH, REPEL_PUSH], [90, 28]);
    assert.equal(pushAt(0), 28);
    assert.equal(pushAt(45), 7);
    assert.ok(Math.abs(pushAt(30) - 28 * (2 / 3) ** 2) < 1e-9);
    assert.ok(Math.abs(pushAt(89) - 28 / 8100) < 1e-9);
  });

  test("is nothing from the reach on, and never grows with distance", () => {
    assert.equal(pushAt(90), 0);
    assert.equal(pushAt(120), 0);
    assert.equal(pushAt(1e6), 0);
    for (let d = 0; d < 130; d++) assert.ok(pushAt(d + 1) <= pushAt(d));
  });

  test("leaves alone every square the frame does not look at", () => {
    assert.ok(REPEL_SCAN >= REPEL_REACH);
    assert.equal(pushAt(REPEL_SCAN), 0);
  });

  test("is the hero's own, to the last bit, at a scale of 1", () => {
    for (let d = 0; d <= 95; d += 0.37) {
      assert.equal(pushAt(d, 1), pushAt(d));
      assert.equal(pushAt(d), d >= 90 ? 0 : (1 - d / REPEL_REACH) ** 2 * REPEL_PUSH);
    }
  });

  test("in a smaller picture, reaches and pushes as many cells as in the hero", () => {
    // The hero at a cell of 8 pixels, the same picture at 4: half the reach, half the push.
    assert.equal(pushAt(0, 0.5), 14);
    assert.equal(pushAt(22.5, 0.5), 3.5);
    assert.equal(pushAt(45, 0.5), 0);
    assert.equal(pushAt(60, 0.5), 0);
    // The same share of the push at the same number of cells from the pointer, whatever the scale.
    for (const scale of [0.3, 0.5, 0.75, 1, 1.25]) {
      for (let cells = 0; cells < 12; cells += 0.5) {
        const inHero = pushAt(cells * 8) / 8;
        const here = pushAt(cells * 8 * scale, scale) / (8 * scale);
        assert.ok(Math.abs(inHero - here) < 1e-9, `${scale} at ${cells} cells`);
      }
      assert.equal(pushAt(REPEL_SCAN * scale, scale), 0);
    }
  });
});

describe("repelScale", () => {
  test("is the picture's cell against the main picture's", () => {
    assert.equal(repelScale(4, 8), 0.5);
    assert.equal(repelScale(3, 4), 0.75);
    assert.equal(repelScale(5, 10), 0.5);
    assert.equal(repelScale(8, 8), 1);
  });

  test("is 1 where the page has no main picture, or the picture has no size yet", () => {
    assert.equal(repelScale(4, 0), 1);
    assert.equal(repelScale(0, 8), 1);
  });
});

describe("springSpeed", () => {
  /** Runs a square from `from` to `to` on its spring. Returns the frames it took to arrive and how far past it went. */
  const run = (from: number, to: number, frames = 1) => {
    let place = from;
    let speed = 0;
    let past = 0;
    for (let n = 1; n <= 2000; n++) {
      speed = springSpeed(speed, to - place, frames);
      place += speed * frames;
      past = Math.max(past, (place - to) * Math.sign(to - from));
      if (Math.abs(to - place) < HOME && Math.abs(speed) < HOME) return { frames: n * frames, past };
    }
    return { frames: Infinity, past };
  };

  test("pulls by 0.12 of the gap and keeps 0.82 of the speed, each frame", () => {
    assert.deepEqual([SPRING_STIFFNESS, SPRING_DAMPING], [0.12, 0.82]);
    assert.ok(Math.abs(springSpeed(0, 10) - 10 * 0.12 * 0.82) < 1e-12);
    assert.ok(Math.abs(springSpeed(2, -5) - (2 - 5 * 0.12) * 0.82) < 1e-12);
    assert.equal(springSpeed(0, 0), 0);
  });

  test("brings a square home from the whole push in about a second, and it stays", () => {
    const back = run(REPEL_PUSH, 0);
    assert.ok(back.frames > 20 && back.frames < 90, `${back.frames} frames`);
    // It swings past home a little, as a spring does, and never by half of where it came from.
    assert.ok(back.past > 0 && back.past < REPEL_PUSH / 2, `${back.past} pixels past`);
  });

  test("takes about as long on a screen that draws twice as often, or half", () => {
    const at60 = run(REPEL_PUSH, 0, 1).frames;
    for (const frames of [0.5, 2]) {
      const other = run(REPEL_PUSH, 0, frames);
      assert.ok(Math.abs(other.frames - at60) < at60 * 0.25, `${other.frames} against ${at60}`);
      assert.ok(other.past < REPEL_PUSH / 2);
    }
  });
});

describe("stillPaths", () => {
  test("draws every square in its dark colour, as dashes one square long", () => {
    const still = stillPaths(pixels);
    assert.equal(still.width, pixels.cols * STILL_CELL);
    assert.equal(still.height, pixels.rows * STILL_CELL);
    assert.deepEqual([still.side, still.gap], [11, 3]);
    const drawn = new Map<string, string>();
    for (const { colour, d } of still.paths) {
      for (const [, x, y, length] of d.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)/g)) {
        // The middle of the stroke is the middle of the square, and the stroke ends where a square does.
        const row = (Number(y) - 2 - still.side / 2) / STILL_CELL;
        const squares = (Number(length) + still.gap) / STILL_CELL;
        assert.ok(Number.isInteger(row) && Number.isInteger(squares));
        for (let k = 0; k < squares; k++) {
          const col = (Number(x) - 2) / STILL_CELL + k;
          drawn.set(`${col},${row}`, colour);
        }
      }
    }
    assert.equal(drawn.size, pixels.count);
    for (let index = 0; index < pixels.count; index++) {
      assert.equal(drawn.get(`${pixels.col[index]},${pixels.row[index]}`), pixels.colours.dark.rest[pixels.level[index]]);
    }
  });

  test("has one path for each colour that is drawn, and none for a level no square has", () => {
    assert.equal(stillPaths(readPixels({ ...small, grid: ["120", "010"] }, four)).paths.length, 2);
    // Two levels drawn in one colour are one path.
    const merged = { dark: darkPalette(small.palette, "3"), light: fourInks };
    assert.equal(stillPaths(readPixels({ ...small, grid: ["120", "030"] }, merged)).paths.length, 2);
  });
});
