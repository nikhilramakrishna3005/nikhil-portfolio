/**
 * The arithmetic of the picture beside "Let's talk": an envelope that opens, a card that rises out
 * of it with his portrait on it, and a line of light that passes over the portrait. Nothing here
 * draws or touches the page, so Node can run its tests as is. lib/contact/board.ts draws from it.
 *
 * The picture's clock runs from 0 to LOOP seconds and round again.
 */

const TAU = Math.PI * 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

export const LOOP = 6;
/** Where the clock stands when motion is not welcome: the envelope open, the card all the way up. */
export const STILL = 2.9;

/** How far the flap has opened, 0 to 1: it opens at the start and closes again before the loop ends. */
export function openAt(time: number): number {
  return ease((time - 0.12) / 1.25) * (1 - ease((time - 4.55) / 1.25));
}

/** How far the card has risen, 0 to 1: it follows the flap up and goes back down ahead of it. */
export function riseAt(time: number): number {
  return ease((time - 1) / 1.15) * (1 - ease((time - 3.95) / 1.15));
}

/** While it is this far open or less, the flap lies over the front of the envelope. Past it, it stands behind the card. */
export const FLAP_OVER = 0.48;

/** How far up the card comes. */
export const RISE = 190;

/** The tip of the flap: it swings from below the envelope's top edge to well above it. */
export function flapTip(open: number): number {
  return 56 - 345 * open;
}

/** The envelope floats: how far it has drifted down, and how far it has turned, in radians. */
export function floatAt(time: number): { drop: number; turn: number } {
  const w = (TAU * time) / LOOP;
  return { drop: 8 * Math.sin(w), turn: -0.09 + 0.025 * Math.sin(w) };
}

/** The three dots that run along the foot of the envelope: where dot `index` is. */
export function dotAt(time: number, index: number): number {
  return -144 + ((time * 48 + index * 96) % 288);
}

/* The portrait on the card. */

/** Where the line of light is, across the portrait: it sweeps over and back once a loop. */
export function scanAt(time: number): number {
  return 500 * Math.sin((time * TAU) / LOOP - 1.15);
}

/** How strong the light behind the portrait is: brightest as the line passes its middle. */
export function glowAt(scan: number): number {
  return 0.09 + 0.09 * Math.exp((-scan * scan) / 35000);
}

/** How much of the line's light falls on a square at `x`, 0 to 1. */
export function lightAt(x: number, scan: number): number {
  return Math.exp(-(((x - scan) / 62) ** 2));
}

/** A square this lit or more takes the line's own colour. */
export const LIT = 0.44;

/**
 * How strongly each level of the portrait's file is drawn, before the line's light is added:
 * nothing for an empty cell, under half for the outline of his hair, nearly full for his face.
 */
export const LEVELS = [0, 0.47, 0.98] as const;

/** How strongly a square is drawn: its level, and up to about a third more under the line. */
export function squareAt(level: number, light: number): number {
  return clamp((LEVELS[level] ?? 1) + light * 0.36);
}

/** The portrait's grid on the card: how far apart its squares are and how large, in the card's own units. */
export const PITCH = 4.6;
export const SQUARE = 3.7;
/** The top of its first row. */
export const FACE_TOP = -210;

/** The left edge of the squares in column `col` of a grid `cols` wide, with the grid centred. */
export function columnX(col: number, cols: number): number {
  return (col - (cols - 1) / 2) * PITCH - SQUARE / 2;
}

/** The filled cells of a portrait file, column by column: for each column, its rows and their levels. */
export type Face = { cols: number; rows: number; columns: { row: number; level: number }[][] };

export function faceOf(file: { cols: number; rows: number; grid: readonly string[] }): Face {
  const columns: Face["columns"] = Array.from({ length: file.cols }, () => []);
  file.grid.forEach((line, row) => {
    for (let col = 0; col < file.cols; col++) {
      const level = Number(line[col]);
      if (level > 0) columns[col].push({ row, level });
    }
  });
  return { cols: file.cols, rows: file.rows, columns };
}
