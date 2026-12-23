import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  cellSize,
  cellsNear,
  darkPalette,
  HOME,
  HOVER_REACH,
  INTRO_FADE,
  introAlpha,
  LEVEL2_COLOR,
  LIGHT_PALETTE,
  placeSquares,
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
  type Palette,
  type PixelFile,
} from "./pixels.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** The picture the site draws. */
const file: PixelFile = JSON.parse(read("./portrait-pixels.json"));
const pixels = readPixels(file);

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
  test("is his face in #2A2523 and the edges in #8A817D", () => {
    assert.equal(LIGHT_PALETTE["2"].rest, "#2A2523");
    assert.equal(LIGHT_PALETTE["1"].rest, "#8A817D");
  });

  test("goes one step darker under the pointer: the edges to #5D5856, and his face stays", () => {
    assert.equal(LIGHT_PALETTE["1"].pointer, "#5D5856");
    assert.equal(LIGHT_PALETTE["2"].pointer, "#2A2523");
  });

  test("is dark on light: more of him is darker, and the pointer never lightens a square", () => {
    assert.ok(brightness(LIGHT_PALETTE["2"].rest) < brightness(LIGHT_PALETTE["1"].rest));
    for (const { rest, pointer } of Object.values(LIGHT_PALETTE)) assert.ok(brightness(pointer) <= brightness(rest));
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
