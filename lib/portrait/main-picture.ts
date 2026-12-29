/*
 * The page's main picture of him is the hero's portrait. Two other things on the page need to know
 * about it as it is just now, and this is where they find it. It is browser state, kept here so
 * that components/pixel-portrait.tsx, which owns it, and those that read it need not know each other.
 *
 * - Where the same picture is drawn again, smaller, the pointer pushes its squares in proportion:
 *   as far as it pushes the main picture's, measured in cells. So it needs the main picture's cell.
 * - As the page scrolls, the particle field takes the squares over where they stand and carries
 *   them to the next section. So it needs every square as it is drawn, and a way to say it has them.
 */

/** The main picture's squares as they are drawn just now. The arrays are the picture's own: they change under the reader. */
export type MainSquares = {
  /** The canvas they are drawn on. Where it is on the page is where they are. */
  canvas: HTMLCanvasElement;
  /** Device pixels to a CSS pixel, the side of a cell in CSS pixels, and the side of a square in device pixels. */
  ratio: number;
  cell: number;
  size: number;
  /** For each square, in the file's order, its home and where it is drawn now: device pixels from the canvas's top left. */
  homeX: Int32Array;
  homeY: Int32Array;
  x: Int32Array;
  y: Int32Array;
  /** For each square, 1 while it is drawn in its pointer colour. */
  lifted: Uint8Array;
  /** How far through appearing the picture is, 0..1. See introAlpha in pixels.ts. */
  intro: number;
  /**
   * While the picture is still coming together: the seconds since it began. Each square is drawn
   * here from the moment it lands, see arrivals in lib/flow/flow.ts, and the particle flow draws
   * the others on their way. Below 0 once all are there.
   */
  landing: number;
};

/** What has changed: where the squares belong, or only how they are drawn just now. */
export type SquaresChange = "placed" | "drawn";

let cell = 0;
const cellWatchers = new Set<() => void>();
let squares: MainSquares | null = null;
const squareWatchers = new Set<(change: SquaresChange) => void>();
let taken = false;
const takenWatchers = new Set<(taken: boolean) => void>();

/** The side of a cell of the main picture, in CSS pixels. 0 while the page has none laid out. */
export function mainCell(): number {
  return cell;
}

/** The main picture says how large its cells are, each time it is laid out, and 0 when it goes. */
export function setMainCell(next: number) {
  if (next === cell) return;
  cell = next;
  for (const watcher of cellWatchers) watcher();
}

/** Calls `watcher` whenever the main picture's cell changes. Returns what stops it. */
export function watchMainCell(watcher: () => void): () => void {
  cellWatchers.add(watcher);
  return () => {
    cellWatchers.delete(watcher);
  };
}

/** The main picture's squares, or null while the page has none laid out. */
export function mainSquares(): MainSquares | null {
  return squares;
}

/** The main picture hands out its squares once it has laid them out, says so each time they change, and takes them back when it goes. */
export function showMainSquares(next: MainSquares | null, change: SquaresChange = "placed") {
  squares = next;
  for (const watcher of squareWatchers) watcher(change);
}

/** Calls `watcher` whenever the main picture's squares are placed anew or drawn differently. Returns what stops it. */
export function watchMainSquares(watcher: (change: SquaresChange) => void): () => void {
  squareWatchers.add(watcher);
  return () => {
    squareWatchers.delete(watcher);
  };
}

/**
 * The particle field says it has taken the squares over, or given them back. While it has them
 * the main picture is not on show, and lets go of whatever the pointer was holding.
 */
export function takeMainSquares(away: boolean) {
  if (away === taken) return;
  taken = away;
  for (const watcher of takenWatchers) watcher(taken);
}

/** Whether the particle field has the squares just now. */
export function mainSquaresTaken(): boolean {
  return taken;
}

/** Calls `watcher` whenever the squares are taken over or given back. Returns what stops it. */
export function watchMainSquaresTaken(watcher: (taken: boolean) => void): () => void {
  takenWatchers.add(watcher);
  return () => {
    takenWatchers.delete(watcher);
  };
}
