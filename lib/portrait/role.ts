import type { Theme } from "../theme.ts";
import type { Palette, PixelFile } from "./pixels.ts";

/*
 * His role, drawn under the portrait in the portrait's kind of squares: the same share of each cell
 * a square, and the same gap, so it reads as part of the picture. Its cell is about ROLE_SCALE of
 * the portrait's, so the words read at a glance; app/globals.css rounds it to whole pixels. The
 * words are set in the small pixel font below. Everything here is plain arithmetic, so it can be
 * tested without a browser. lib/portrait/picture.ts makes the pictures from the words in
 * content/site.ts.
 */

/** The role's cell against the portrait's, before it is rounded to whole pixels. */
export const ROLE_SCALE = 1.3;

/** A letter is this many cells across and down. */
export const GLYPH_COLS = 5;
export const GLYPH_ROWS = 7;
/** Empty cells between two letters of a word, and between two words on a line. */
export const LETTER_GAP = 1;
export const WORD_GAP = 3;
/** Empty rows between two lines, where the words are set one under the other. */
export const LINE_GAP = 2;

/**
 * The letters, row by row: "#" a square, "." none. Only those the role needs; any other is refused.
 * W's middle stroke rises from its foot, which joins all three strokes, so it reads as one letter.
 */
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  N: ["#...#", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".###.", "#...#", "#....", ".###.", "....#", "#...#", ".###."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".###."],
};

/** The letters the font has. */
export const LETTERS = Object.keys(FONT).join("");

/**
 * Lines of words as rows of cells, in the file's own terms: "1" for a square, "0" for none. Each
 * line is centred on the widest, and the lines stand LINE_GAP rows apart.
 */
export function textGrid(lines: string[][]): string[] {
  const set = lines.map((words) => {
    const rows = Array.from({ length: GLYPH_ROWS }, () => "");
    words.forEach((word, w) => {
      [...word].forEach((letter, l) => {
        const glyph = FONT[letter];
        if (!glyph) throw new Error(`The font has no "${letter}"`);
        const gap = w > 0 && l === 0 ? WORD_GAP : l > 0 ? LETTER_GAP : 0;
        for (let r = 0; r < GLYPH_ROWS; r++) rows[r] += "0".repeat(gap) + glyph[r].replaceAll("#", "1").replaceAll(".", "0");
      });
    });
    return rows;
  });
  const cols = Math.max(...set.map((rows) => rows[0].length));
  const grid: string[] = [];
  set.forEach((rows, index) => {
    if (index > 0) for (let r = 0; r < LINE_GAP; r++) grid.push("0".repeat(cols));
    const before = Math.floor((cols - rows[0].length) / 2);
    for (const row of rows) grid.push(("0".repeat(before) + row).padEnd(cols, "0"));
  });
  return grid;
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

/** Lines of words as a picture file: one level, in the page's action colour, with the portrait's gap in each cell. */
export function textFile(lines: string[][], gapRatio: number): PixelFile {
  const grid = textGrid(lines);
  return { cols: grid[0].length, rows: grid.length, background: "", gapRatio, palette: { "1": ROLE_RED }, grid };
}

/** The words of a role as the font writes them: upper case, split at spaces. */
export function roleWords(role: string): string[] {
  return role.toUpperCase().split(/\s+/).filter(Boolean);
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
