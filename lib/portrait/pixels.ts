import { hash } from "../particles/shape.ts";
import type { Theme } from "../theme.ts";

/*
 * The hero's portrait as square pixels. The picture is portrait-pixels.json and nothing else: a grid
 * of cells, each empty or filled at one of a few levels. Nothing here reads a photo, and no cell is
 * ever blended with another. What colour a level is depends on the theme: see the palettes below.
 *
 * Everything in this file is plain arithmetic, so it can be tested without a browser. The drawing
 * itself is in components/pixel-portrait.tsx.
 */

/** portrait-pixels.json, as it is written. */
export type PixelFile = {
  cols: number;
  rows: number;
  /** The ground the picture was made on. The page keeps its own, so this is never painted. */
  background: string;
  /** The gap on the top and left of a square, as a share of its cell. */
  gapRatio: number;
  /** The colour of each level on the dark theme, "1" the darkest. */
  palette: Record<string, string>;
  /** One string for each row and one character for each cell: "0" for empty, or a level. */
  grid: string[];
};

/** The colours of one theme: for each level of the file, its squares at rest and under the pointer. */
export type Palette = Record<string, { rest: string; pointer: string }>;

/** The filled cells of the picture, as columns of numbers, row by row. */
export type Pixels = {
  cols: number;
  rows: number;
  gapRatio: number;
  /** For each theme, the colour of each level's squares, at rest and under the pointer. Nothing is at 0. */
  colours: Record<Theme, { rest: string[]; pointer: string[] }>;
  count: number;
  col: Uint16Array;
  row: Uint16Array;
  /** The level the file gives each square. */
  level: Uint8Array;
  /** When in the intro each square starts to appear, 0..1: random, and the same on every visit. */
  order: Float32Array;
  /** For each cell of the grid, row by row, the filled cell there, or -1. */
  at: Int32Array;
};

/*
 * The palettes, one for each theme.
 *
 * Dark is the file's own palette: light squares on the dark page, the brighter the more of him.
 * Light is set here: ink on the light page, the darker the more of him, so his face reads as a
 * face there and not as its negative.
 */

/**
 * Dark theme: the entry of the file's palette that the squares of level 2 are drawn in. "3" is
 * #C9BEBA. "2" is the file as it is written, #938B88. Every other level is drawn in its own entry.
 */
export const LEVEL2_COLOR: string = "3";

/**
 * The dark theme's palette, from the file's. Under the pointer a square is drawn one entry
 * brighter, and the brightest stays as it is. With LEVEL2_COLOR at "3":
 * level 1 is #5D5856 and #938B88 under the pointer, level 2 is #C9BEBA and #FFF2ED under it.
 */
export function darkPalette(palette: Record<string, string>, level2 = LEVEL2_COLOR): Palette {
  if (!palette[level2]) throw new Error(`Level 2 is to be drawn in "${level2}", which the palette does not have`);
  const top = Math.max(...Object.keys(palette).map(Number));
  return Object.fromEntries(
    Object.keys(palette).map((level) => {
      const entry = level === "2" ? Number(level2) : Number(level);
      return [level, { rest: palette[entry], pointer: palette[Math.min(entry + 1, top)] }];
    }),
  );
}

/**
 * The light theme's palette. Level 2 is his face, level 1 the edges around it. Under the pointer a
 * square is drawn one step darker, and the darkest stays as it is. The file's grid has no other
 * level. One that did would be refused, not guessed at.
 */
export const LIGHT_PALETTE: Palette = {
  "1": { rest: "#8A817D", pointer: "#5D5856" },
  "2": { rest: "#2A2523", pointer: "#2A2523" },
};

/** A square is this share of its cell across. At a cell of 14 pixels: 11, with 2 before it and 1 after. */
export const SIDE = 11 / 14;
/** Seconds the squares take to appear when the page loads. */
export const INTRO_SECONDS = 1;
/** Each square fades in over this share of that time. When it starts is its own. */
export const INTRO_FADE = 0.3;
/** Squares within this many cells of the pointer are drawn in their palette's colour for that. */
export const HOVER_REACH = 3;

/*
 * The pointer's push, in CSS pixels, as it is in the hero. In a picture drawn smaller than the
 * hero's, all three lengths are scaled by its cell against the hero's: see pushAt.
 */
/** The pointer pushes away the squares whose middle is within this many CSS pixels of it. */
export const REPEL_REACH = 90;
/** How far it pushes a square right under it, in CSS pixels. The push falls to nothing at the reach. */
export const REPEL_PUSH = 28;
/** Only squares this near the pointer, in CSS pixels, or not yet home are looked at each frame. */
export const REPEL_SCAN = 120;
/** The spring that carries a square to where it should be: the pull each frame, and what is kept of its speed. */
export const SPRING_STIFFNESS = 0.12;
export const SPRING_DAMPING = 0.82;
/** A square this near where it should be, in CSS pixels, and no faster than this a frame, has arrived. */
export const HOME = 0.1;

/**
 * Reads the file into the list of its filled cells. Done once. A file that does not say what it
 * should is refused, and so is a grid with a level one of the palettes has no colour for.
 */
export function readPixels(file: PixelFile, palettes: Record<Theme, Palette> = { dark: darkPalette(file.palette), light: LIGHT_PALETTE }): Pixels {
  const { cols, rows, grid, palette, gapRatio } = file;
  if (grid.length !== rows) throw new Error(`The grid has ${grid.length} rows, not ${rows}`);
  const top = Math.max(...Object.keys(palette).map(Number));
  const list = (theme: Theme, state: "rest" | "pointer") => Array.from({ length: top + 1 }, (_, level) => palettes[theme][level]?.[state] ?? "");
  const colours = {
    dark: { rest: list("dark", "rest"), pointer: list("dark", "pointer") },
    light: { rest: list("light", "rest"), pointer: list("light", "pointer") },
  };
  const col: number[] = [];
  const row: number[] = [];
  const level: number[] = [];
  const at = new Int32Array(cols * rows).fill(-1);

  grid.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`Row ${r} has ${line.length} cells, not ${cols}`);
    for (let c = 0; c < cols; c++) {
      if (line[c] === "0") continue;
      if (!palette[line[c]]) throw new Error(`Row ${r} has a cell of level "${line[c]}", which the palette does not have`);
      for (const theme of ["dark", "light"] as const) {
        if (!palettes[theme][line[c]]) throw new Error(`Row ${r} has a cell of level "${line[c]}", which the ${theme} palette has no colour for`);
      }
      at[r * cols + c] = col.length;
      col.push(c);
      row.push(r);
      level.push(Number(line[c]));
    }
  });
  return {
    cols,
    rows,
    gapRatio,
    colours,
    count: col.length,
    col: Uint16Array.from(col),
    row: Uint16Array.from(row),
    level: Uint8Array.from(level),
    order: Float32Array.from(col, (c, index) => hash(row[index] * 4096 + c, 7)),
    at,
  };
}

/** The side of a cell in CSS pixels: the largest whole number at which the grid fits the place it is given. */
export function cellSize(width: number, height: number, cols: number, rows: number): number {
  return Math.max(Math.floor(Math.min(width / cols, height / rows)), 0);
}

/** The square inside a cell of the given side: how wide it is, and how far in from the cell's top left. In CSS pixels. */
export function squareIn(cell: number, gapRatio: number): { side: number; offset: number } {
  return { side: Math.round(cell * SIDE), offset: Math.round(cell * gapRatio) };
}

/**
 * Where the squares go on a canvas that starts at the grid's top left and has `ratio` device pixels
 * to a CSS pixel. Every number is a whole device pixel, so no edge is ever smoothed. All squares
 * are the same size.
 *
 * Where a device pixel is not a whole share of a CSS pixel, rounding moves a square by up to half
 * of one. A square is then never so wide that it could meet the next: at least one device pixel
 * of gap is always left.
 */
export function placeSquares(pixels: Pixels, cell: number, ratio: number): { size: number; x: Int32Array; y: Int32Array } {
  const { side, offset } = squareIn(cell, pixels.gapRatio);
  const size = Math.round(side * ratio);
  return {
    size: side < cell ? Math.min(size, Math.floor(cell * ratio) - 1) : size,
    x: Int32Array.from(pixels.col, (c) => Math.round((c * cell + offset) * ratio)),
    y: Int32Array.from(pixels.row, (r) => Math.round((r * cell + offset) * ratio)),
  };
}

/** How much of a square is there at `time`, 0..1 of the intro, if it starts at `order`: none, then fading in, then all. */
export function introAlpha(time: number, order: number): number {
  return Math.min(Math.max((time - order * (1 - INTRO_FADE)) / INTRO_FADE, 0), 1);
}

/** The filled cells whose middle is within `reach` cells of a place on the grid, given in cells from its top left. */
export function cellsNear(pixels: Pixels, x: number, y: number, reach = HOVER_REACH): number[] {
  const found: number[] = [];
  const first = Math.max(Math.floor(y - reach), 0);
  const last = Math.min(Math.ceil(y + reach), pixels.rows - 1);
  for (let r = first; r <= last; r++) {
    for (let c = Math.max(Math.floor(x - reach), 0); c <= Math.min(Math.ceil(x + reach), pixels.cols - 1); c++) {
      const index = pixels.at[r * pixels.cols + c];
      if (index >= 0 && Math.hypot(c + 0.5 - x, r + 0.5 - y) <= reach) found.push(index);
    }
  }
  return found;
}

/**
 * How far the pointer pushes a square whose home is `distance` CSS pixels from it: all of the push
 * right under it, none from the reach on, and the square of what is left of the reach between.
 *
 * `scale` is for a picture drawn smaller than the hero's: its cell against the hero's. The reach
 * and the push are that much shorter, so the pointer opens the same share of either picture.
 */
export function pushAt(distance: number, scale = 1): number {
  const reach = REPEL_REACH * scale;
  return distance >= reach ? 0 : (1 - Math.max(distance, 0) / reach) ** 2 * REPEL_PUSH * scale;
}

/**
 * How much shorter the pointer's reach and push are in a picture drawn at `cell`, when the page's
 * main picture is drawn at `main`: the one against the other. With no main picture, not at all.
 */
export function repelScale(cell: number, main: number): number {
  return main > 0 && cell > 0 ? cell / main : 1;
}

/**
 * A square's speed after `frames` sixtieths of a second on its spring, in pixels a frame, when it
 * is `gap` pixels short of where it should be. Its place then moves by this for each frame.
 *
 * At one frame this is the spring as it is written: pull, then damp. A screen that draws faster or
 * slower takes other steps along nearly the same path, so the squares take as long on any screen.
 */
export function springSpeed(speed: number, gap: number, frames = 1): number {
  return (speed + gap * SPRING_STIFFNESS * frames) * SPRING_DAMPING ** frames;
}

/** The side of a cell in the still picture's own units. A square there is 11 across with 2 before it, as drawn. */
export const STILL_CELL = 14;

/**
 * The picture as an SVG, for a browser that runs no script: for each colour, one path of dashed
 * strokes. Each run of squares along a row is one stroke as tall as a square, and its dashes are
 * the squares. `width` and `height` are the picture's size in the path's units.
 *
 * It is in the dark theme's colours. Without script the page is never on the light theme: only a
 * script can switch to it.
 */
export function stillPaths(pixels: Pixels): { width: number; height: number; side: number; gap: number; paths: { colour: string; d: string }[] } {
  const { side, offset } = squareIn(STILL_CELL, pixels.gapRatio);
  const colours = pixels.colours.dark.rest;
  const runs = new Map<string, string[]>();
  for (let index = 0; index < pixels.count; index++) {
    const colour = colours[pixels.level[index]];
    let length = 1;
    while (
      index + 1 < pixels.count &&
      pixels.row[index + 1] === pixels.row[index] &&
      pixels.col[index + 1] === pixels.col[index] + 1 &&
      colours[pixels.level[index + 1]] === colour
    ) {
      index++;
      length++;
    }
    const first = pixels.col[index] - length + 1;
    const x = first * STILL_CELL + offset;
    const y = pixels.row[index] * STILL_CELL + offset + side / 2;
    runs.set(colour, [...(runs.get(colour) ?? []), `M${x} ${y}h${(length - 1) * STILL_CELL + side}`]);
  }
  return {
    width: pixels.cols * STILL_CELL,
    height: pixels.rows * STILL_CELL,
    side,
    gap: STILL_CELL - side,
    paths: [...runs].map(([colour, d]) => ({ colour, d: d.join("") })),
  };
}
