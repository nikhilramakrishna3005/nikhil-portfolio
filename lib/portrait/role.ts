import type { Theme } from "../theme.ts";
import type { Palette, PixelFile } from "./pixels.ts";

/*
 * His role, drawn under the portrait in the portrait's kind of squares: the same share of each cell
 * a square, and the same gap, so it reads as part of the picture. Its letters are artwork:
 * role-pixels.json is the approved lettering, bold and cut at an angle as the display face is, as a
 * grid of cells with a square in some. scripts/build_role.py reads it off the drawing, and nothing
 * here draws a letter.
 *
 * The hero is laid out by the role's place, not by the lettering: a box under his collar,
 * ROLE_PLACE cells across and down, each about ROLE_SCALE of the portrait's cell and a whole
 * number of pixels. app/globals.css works it out. The lettering has more than twice as many cells
 * as its place, so its own are smaller, down to a pixel and a half on a phone. It is drawn in the
 * middle of the place and as wide as it, at the nearest cell that is a whole number of the
 * screen's own pixels: see fineCell in pixels.ts. So nothing else on the page moves with it.
 *
 * Everything here is plain arithmetic, so it can be tested without a browser.
 * lib/portrait/picture.ts makes the pictures.
 */

/** A cell of the role's place against the portrait's, before it is rounded to whole pixels. */
export const ROLE_SCALE = 1.3;

/**
 * The role's place, in cells of its own: on one line, and where one word stands over the other.
 * These are the measures the hero's layout was approved with, those of the lettering the role
 * first had. They are kept as numbers so that the layout stays as it is whatever is drawn there.
 */
export const ROLE_PLACE = { line: { cols: 97, rows: 7 }, stack: { cols: 47, rows: 16 } };

/** role-pixels.json, as it is written: the words it says, and one string for each row, "1" for a cell with a square. */
export type LetteringFile = { label: string; cols: number; rows: number; grid: string[] };

/** The letters of a word stand two empty columns apart, and the words eight. More in a row than this end a word. */
export const LETTER_SPACE_MOST = 4;
/** Empty rows between two lines, where the words are set one under the other. */
export const LINE_GAP = 4;

/** The columns each word of the lettering stands on: its first, and the one after its last. */
export function wordSpans(grid: string[]): { from: number; to: number }[] {
  const cols = grid[0]?.length ?? 0;
  const spans: { from: number; to: number }[] = [];
  let empty = Infinity;
  for (let c = 0; c < cols; c++) {
    if (grid.every((row) => row[c] === "0")) {
      empty++;
      continue;
    }
    if (empty > LETTER_SPACE_MOST) spans.push({ from: c, to: c + 1 });
    else spans[spans.length - 1].to = c + 1;
    empty = 0;
  }
  return spans;
}

/** The lettering with one word under the other: each centred on the widest, and LINE_GAP empty rows between two. */
export function stacked(grid: string[]): string[] {
  const spans = wordSpans(grid);
  const cols = Math.max(...spans.map((span) => span.to - span.from));
  const lines: string[] = [];
  spans.forEach(({ from, to }, index) => {
    if (index > 0) for (let r = 0; r < LINE_GAP; r++) lines.push("0".repeat(cols));
    const before = Math.floor((cols - (to - from)) / 2);
    for (const row of grid) lines.push(("0".repeat(before) + row.slice(from, to)).padEnd(cols, "0"));
  });
  return lines;
}

/**
 * The role's colours: the page's --action in app/globals.css, on each theme. On dark that is the
 * red #E5202E, and on light the tomato #F2462E. Under the pointer, and while pushed out of place, a
 * square goes one step as the portrait's do: brighter on the dark theme, darker on the light one,
 * to that theme's --action-hover: the tomato with a seventh of the forest ink in it. The step on
 * dark is the red a little lighter in the same hue: OKLab lightness 0.08 up, its chroma a tenth
 * less, so it stays in sRGB.
 */
export const ROLE_RED = "#E5202E";
export const ROLE_TOMATO = "#F2462E";
export const ROLE_PALETTES: Record<Theme, Palette> = {
  dark: { "1": { rest: ROLE_RED, pointer: "#F95351" } },
  light: { "1": { rest: ROLE_TOMATO, pointer: "#D3462F" } },
};

/** A grid of the lettering as a picture file: one level, in the page's action colour, with the portrait's gap in each cell. */
export function letteringFile(grid: string[], gapRatio: number): PixelFile {
  return { cols: grid[0].length, rows: grid.length, background: "", gapRatio, palette: { "1": ROLE_RED }, grid };
}

/**
 * The last row of a picture file that has more than two squares in it. In the portrait that is the
 * foot of his collar: under it the file has only a stray square here and there.
 */
export function collarRow(file: PixelFile): number {
  for (let r = file.rows - 1; r >= 0; r--) {
    if ([...file.grid[r]].filter((cell) => cell !== "0").length > 2) return r;
  }
  return -1;
}

/**
 * The first row of a picture file that has more than two squares in it. In the portrait that is the
 * top of his hair: a stray square above it would not count.
 */
export function hairRow(file: PixelFile): number {
  return file.grid.findIndex((line) => [...line].filter((cell) => cell !== "0").length > 2);
}

/** The rows of the portrait's grid his eyes are on, first and last: under his brows and over his cheeks. */
export const EYE_ROWS = { first: 39, last: 41 };

/** His eye line: the row through the middle of his eyes, and about it the column his hair starts on and the one it ends before. */
export type EyeLine = { row: number; from: number; to: number };

/**
 * Where his hair is level with his eyes: the row through the middle of them, and the outer edges
 * of his hair there. The edges are the widest the hair is on the rows of his eyes and one more
 * above and below, which is as far up and down as the ends of the particle flow reach where they
 * meet the portrait on a phone. `outline` is the cells inside the outline of his hair and head. A
 * loose square of his hair that the picture has on those rows outside the outline counts as his
 * hair too, so nothing drawn there lies outside the two edges.
 */
export function eyeLineOf(file: PixelFile, outline: { grid: string[] }): EyeLine {
  let from = file.cols;
  let to = 0;
  for (let r = EYE_ROWS.first - 1; r <= EYE_ROWS.last + 1; r++) {
    const filled = [...outline.grid[r]].map((cell, c) => cell !== "0" || file.grid[r][c] !== "0");
    if (!filled.includes(true)) continue;
    from = Math.min(from, filled.indexOf(true));
    to = Math.max(to, filled.lastIndexOf(true) + 1);
  }
  return { row: Math.round((EYE_ROWS.first + EYE_ROWS.last) / 2), from, to };
}

/**
 * The portrait down to the foot of his collar: every row under it emptied, so the stray squares
 * there do not show among the letters of his role, which is written under it. The grid keeps its
 * size, so everything else lies where it did.
 */
export function upToCollar(file: PixelFile): PixelFile {
  const last = collarRow(file);
  return { ...file, grid: file.grid.map((line, r) => (r > last ? "0".repeat(file.cols) : line)) };
}
