import { hash } from "../particles/shape.ts";
import type { Theme } from "../theme.ts";

/*
 * The hero's portrait as square pixels. The picture is portrait-pixels.json and nothing else: a grid
 * of cells, each empty or filled at one of a few levels. Nothing here reads a photo, and no cell is
 * ever blended with another. What colour a level is depends on the theme: see the palettes below.
 *
 * On the light theme the picture also has a shape behind it: portrait-silhouette.json, the outline
 * of his hair and head on the same grid. Every cell inside it is filled, so his hair is a dark
 * shape and his face reads as a face on paper.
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

/** portrait-silhouette.json, as it is written: one string for each row of the picture's grid, "1" for a cell inside the outline. */
export type SilhouetteFile = { cols: number; rows: number; grid: string[] };

/** The colours of one theme: for each level of the file, its squares at rest and under the pointer. */
export type Palette = Record<string, { rest: string; pointer: string }>;

/** What a picture with an outline behind it is drawn by, beyond its own file and palettes. */
export type Shape = {
  /** The cells inside the outline. */
  file: SilhouetteFile;
  /** For each theme, the colours of the squares that lie inside it. */
  palettes: Record<Theme, Palette>;
  /**
   * For each theme that fills the outline: the colour of a square in a cell that has none of the
   * picture's, and of the gaps between the cells. A theme left out draws nothing behind the picture.
   */
  fill: Partial<Record<Theme, { square: string; gap: string }>>;
};

/** The outline behind a picture: its cells that have no square of the picture's, and what fills them. */
export type Backing = {
  /** For each cell of the grid, row by row, 1 inside the outline. */
  inside: Uint8Array;
  /** The cells inside it with no square of the picture's: in the portrait, his hair. Row by row. */
  count: number;
  col: Uint16Array;
  row: Uint16Array;
  /** When in the intro each of those starts to appear, 0..1, as the picture's squares have it. */
  order: Float32Array;
  fill: Shape["fill"];
};

/** The filled cells of the picture, as columns of numbers, row by row. */
export type Pixels = {
  cols: number;
  rows: number;
  gapRatio: number;
  /**
   * For each theme, the colour of each tone's squares, at rest and under the pointer. Nothing is at
   * 0. A tone is a level, for a square outside the picture's outline or in a picture with none,
   * and a level and `levels` more for a square inside it.
   */
  colours: Record<Theme, { rest: string[]; pointer: string[] }>;
  /** The highest level the file's palette has. */
  levels: number;
  count: number;
  col: Uint16Array;
  row: Uint16Array;
  /** The level the file gives each square. */
  level: Uint8Array;
  /** The tone each square is drawn in: where its colour is in `colours`. */
  tone: Uint8Array;
  /** The outline behind the picture, where it has one. */
  backing: Backing | null;
  /** When in the intro each square starts to appear, 0..1: random, and the same on every visit. */
  order: Float32Array;
  /** For each cell of the grid, row by row, the filled cell there, or -1. */
  at: Int32Array;
};

/*
 * The palettes, one for each theme.
 *
 * Dark is the file's own palette: light squares on the dark page, the brighter the more of him.
 * Light is set here, further down: forest ink and oat paper, with his hair filled in behind the
 * squares, so his face reads as a face there and not as its negative.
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

/*
 * The light theme: forest ink on oat paper, as app/globals.css has them in --ink and --ground.
 * How much of him a level shows is its brightness, 0..1: the approved light prototype's own tones
 * for the two levels the file uses. A level with none here is refused, not guessed at.
 *
 * Inside the outline of his hair and head a cell is dark unless he is lit there: a square runs
 * from ink to paper by its brightness, and a cell with no square is ink. Outside it the paper
 * shows, and a square runs from paper to ink. So his face is paper in a dark shape: a face, and
 * never its negative. The gaps between the cells inside are ink at GRID_LINE of its strength,
 * which shows as the thin grid the prototype drew over his hair.
 */
export const LIGHT_PAPER = "#F2EBDC";
export const LIGHT_INK = "#144333";
export const LIGHT_BRIGHTNESS: Record<string, number> = { "1": 0.68, "2": 0.96 };
export const GRID_LINE = 0.86;

/** A colour this far from one to another, as "#RRGGBB". */
export function blend(from: string, to: string, share: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

/**
 * A light palette: each level `from` one colour `to` another by its brightness. Under the pointer
 * a square is drawn as the next level up, more of him, and the highest stays as it is.
 */
function lightPalette(from: string, to: string): Palette {
  const levels = Object.keys(LIGHT_BRIGHTNESS).sort();
  return Object.fromEntries(
    levels.map((level, at) => [
      level,
      {
        rest: blend(from, to, LIGHT_BRIGHTNESS[level]),
        pointer: blend(from, to, LIGHT_BRIGHTNESS[levels[Math.min(at + 1, levels.length - 1)]]),
      },
    ]),
  );
}

/** The light theme's squares outside the outline, and in a picture with none: ink on paper, the more of him the darker. */
export const LIGHT_PALETTE: Palette = lightPalette(LIGHT_PAPER, LIGHT_INK);
/** The light theme's squares inside the outline: paper in the dark shape, the more of him the lighter. */
export const LIGHT_INSIDE: Palette = lightPalette(LIGHT_INK, LIGHT_PAPER);
/** What fills the outline on the light theme: ink in the cells with no square, and the grid between the cells. */
export const LIGHT_FILL = { square: LIGHT_INK, gap: blend(LIGHT_PAPER, LIGHT_INK, GRID_LINE) };

/**
 * The portrait's outline and what it is drawn by. The dark theme draws nothing behind the picture,
 * and its squares are the same colour inside the outline as outside it.
 */
export function portraitShape(file: SilhouetteFile, palette: Record<string, string>): Shape {
  return { file, palettes: { dark: darkPalette(palette), light: LIGHT_INSIDE }, fill: { light: LIGHT_FILL } };
}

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
 *
 * With a `shape`, the picture has an outline behind it: its squares inside the outline take that
 * shape's colours, and the cells inside it that have no square are listed as its backing.
 */
export function readPixels(
  file: PixelFile,
  palettes: Record<Theme, Palette> = { dark: darkPalette(file.palette), light: LIGHT_PALETTE },
  shape?: Shape,
): Pixels {
  const { cols, rows, grid, palette, gapRatio } = file;
  if (grid.length !== rows) throw new Error(`The grid has ${grid.length} rows, not ${rows}`);
  if (shape && (shape.file.cols !== cols || shape.file.rows !== rows || shape.file.grid.length !== rows)) {
    throw new Error(`The outline is not on the picture's grid of ${cols} by ${rows}`);
  }
  const top = Math.max(...Object.keys(palette).map(Number));
  // The tones: the levels, and after them the levels again for the squares inside the outline.
  const list = (theme: Theme, state: "rest" | "pointer") => [
    ...Array.from({ length: top + 1 }, (_, level) => palettes[theme][level]?.[state] ?? ""),
    ...(shape ? Array.from({ length: top }, (_, level) => shape.palettes[theme][level + 1]?.[state] ?? "") : []),
  ];
  const colours = {
    dark: { rest: list("dark", "rest"), pointer: list("dark", "pointer") },
    light: { rest: list("light", "rest"), pointer: list("light", "pointer") },
  };
  const col: number[] = [];
  const row: number[] = [];
  const level: number[] = [];
  const tone: number[] = [];
  const at = new Int32Array(cols * rows).fill(-1);
  const inside = new Uint8Array(cols * rows);
  const emptyCol: number[] = [];
  const emptyRow: number[] = [];

  grid.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`Row ${r} has ${line.length} cells, not ${cols}`);
    if (shape && shape.file.grid[r].length !== cols) throw new Error(`Row ${r} of the outline has ${shape.file.grid[r].length} cells, not ${cols}`);
    for (let c = 0; c < cols; c++) {
      const within = shape?.file.grid[r][c] === "1";
      if (within) inside[r * cols + c] = 1;
      if (line[c] === "0") {
        if (within) {
          emptyCol.push(c);
          emptyRow.push(r);
        }
        continue;
      }
      if (!palette[line[c]]) throw new Error(`Row ${r} has a cell of level "${line[c]}", which the palette does not have`);
      for (const theme of ["dark", "light"] as const) {
        if (!(within && shape ? shape.palettes : palettes)[theme][line[c]]) {
          throw new Error(`Row ${r} has a cell of level "${line[c]}", which the ${theme} palette has no colour for`);
        }
      }
      at[r * cols + c] = col.length;
      col.push(c);
      row.push(r);
      level.push(Number(line[c]));
      tone.push(Number(line[c]) + (within ? top : 0));
    }
  });
  const order = (c: number, r: number) => hash(r * 4096 + c, 7);
  return {
    cols,
    rows,
    gapRatio,
    colours,
    levels: top,
    count: col.length,
    col: Uint16Array.from(col),
    row: Uint16Array.from(row),
    level: Uint8Array.from(level),
    tone: Uint8Array.from(tone),
    order: Float32Array.from(col, (c, index) => order(c, row[index])),
    at,
    backing: shape
      ? {
          inside,
          count: emptyCol.length,
          col: Uint16Array.from(emptyCol),
          row: Uint16Array.from(emptyRow),
          order: Float32Array.from(emptyCol, (c, index) => order(c, emptyRow[index])),
          fill: shape.fill,
        }
      : null,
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
 * are the same size. `cells` is for other cells of the same grid than the picture's own squares:
 * those of its backing.
 *
 * Where a device pixel is not a whole share of a CSS pixel, rounding moves a square by up to half
 * of one. A square is then never so wide that it could meet the next: at least one device pixel
 * of gap is always left.
 */
export function placeSquares(
  pixels: Pixels,
  cell: number,
  ratio: number,
  cells: { col: ArrayLike<number>; row: ArrayLike<number> } = pixels,
): { size: number; x: Int32Array; y: Int32Array } {
  const { side, offset } = squareIn(cell, pixels.gapRatio);
  const size = Math.round(side * ratio);
  return {
    size: side < cell ? Math.min(size, Math.floor(cell * ratio) - 1) : size,
    x: Int32Array.from(cells.col, (c) => Math.round((c * cell + offset) * ratio)),
    y: Int32Array.from(cells.row, (r) => Math.round((r * cell + offset) * ratio)),
  };
}

/**
 * The side of a cell, in device pixels, for a picture whose cells are too small to be whole CSS
 * pixels: his role's lettering, whose cell is a pixel and a half on a phone. It is the whole
 * number that brings the picture's `cols` cells nearest to `width` CSS pixels across, on a screen
 * with `ratio` device pixels to a CSS pixel. Never so many that the picture is wider than `most`
 * CSS pixels, and never less than one.
 */
export function fineCell(width: number, cols: number, ratio: number, most = Infinity): number {
  // A width that is a whole number of cells but for the last bit of a float still counts as fitting.
  const fits = Math.floor((most * ratio) / cols + 1e-6);
  return Math.max(Math.min(Math.round((width * ratio) / cols), fits), 1);
}

/**
 * The square in a cell of such a picture, at `cell` device pixels to a cell: its side and how far
 * in it starts, as squareIn has them, but in device pixels and not in CSS pixels. At 3 device
 * pixels a square of 2 and a gap of 1, at 4 one of 3, at 8 one of 6 with a pixel before it and one
 * after. A gap of at least one device pixel is always left, until a cell is a single device pixel,
 * which is all square.
 */
export function fineSquare(cell: number, gapRatio: number): { side: number; offset: number } {
  const side = cell > 1 ? Math.min(Math.max(Math.round(cell * SIDE), 1), cell - 1) : 1;
  return { side, offset: Math.min(Math.round(cell * gapRatio), cell - side) };
}

/**
 * Where the squares of such a picture go, at `cell` device pixels to a cell: every number a whole
 * device pixel from the grid's top left. Every cell is as many device pixels as the next and the
 * square stands in the same place in each, so the squares are all one size and the gaps between
 * them all alike.
 */
export function placeFine(
  pixels: Pixels,
  cell: number,
  cells: { col: ArrayLike<number>; row: ArrayLike<number> } = pixels,
): { size: number; x: Int32Array; y: Int32Array } {
  const { side, offset } = fineSquare(cell, pixels.gapRatio);
  return {
    size: side,
    x: Int32Array.from(cells.col, (c) => c * cell + offset),
    y: Int32Array.from(cells.row, (r) => r * cell + offset),
  };
}

/**
 * How far under the top of its place the grid of such a picture starts, in CSS pixels. Its last
 * squares end where the place's own would: those of a grid `rows` cells down, at `unit` CSS pixels
 * to a cell. So what stands under the picture is as far from it as it is from its place, and a
 * picture taller or shorter than the place is so at its top.
 */
export function fineTop(pixels: Pixels, cell: number, ratio: number, rows: number, unit: number): number {
  const place = squareIn(unit, pixels.gapRatio);
  const own = fineSquare(cell, pixels.gapRatio);
  return place.offset + (rows - 1) * unit + place.side - (own.offset + (pixels.rows - 1) * cell + own.side) / ratio;
}

/**
 * Where the cells themselves begin on that canvas, in whole device pixels: one number for each
 * column and each row, and one more for the far edge. A cell runs from its own to the next, so
 * cells filled side by side leave no seam between them and never overlap.
 */
export function placeCells(pixels: Pixels, cell: number, ratio: number): { x: Int32Array; y: Int32Array } {
  return {
    x: Int32Array.from({ length: pixels.cols + 1 }, (_, c) => Math.round(c * cell * ratio)),
    y: Int32Array.from({ length: pixels.rows + 1 }, (_, r) => Math.round(r * cell * ratio)),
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
    const colour = colours[pixels.tone[index]];
    let length = 1;
    while (
      index + 1 < pixels.count &&
      pixels.row[index + 1] === pixels.row[index] &&
      pixels.col[index + 1] === pixels.col[index] + 1 &&
      colours[pixels.tone[index + 1]] === colour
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
