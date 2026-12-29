/**
 * The arithmetic of the "What I do" picture, as its design has it. Nothing here touches the page.
 *
 * The design's lengths are those of the picture it was drawn over, 2047 wide. The desk scene in it
 * stood where SCENE says, so anything placed against him, his monitor or his keyboard is placed
 * against the scene's own frame and follows it to any size.
 */

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Seconds for the whole loop: the first panel, then the second. */
export const LOOP = 8;
/** Seconds for a packet to cross the monitor's network. */
export const SCREEN_LOOP = 4;

/**
 * Where the scene's frame stood in the design: its left and top edge, and how many design units
 * its height was. Measured by laying the design's frame over the page at 1600 by 900.
 */
export const SCENE = { x: 102.35, y: 142.66, height: 973 };

/** The monitor's screen in the design: where its top left corner is, its size, and how it leans. */
export const MONITOR = { x: 1000, y: 300, width: 242, height: 217, skewY: -0.08, skewX: -0.057 };

/** How many nodes each layer of a network has: the request's, then the model's. */
export const LAYERS = [
  [1, 3, 1, 1],
  [3, 5, 4, 2],
] as const;

/** Where node `k` of layer `j` is on the monitor's screen. */
export function node(layers: readonly number[], j: number, k: number): [number, number] {
  return [24 + 64 * j, 116 + (k - (layers[j] - 1) / 2) * 32];
}

/** How far along its edge a packet is, 0 to 1, for the edge from node `k` to node `b` of the next layer. */
export function packet(progress: number, k: number, b: number): number {
  return (3 * progress + 1 - k * 0.083 - b * 0.04) % 1;
}

/** In the model's network only every other edge carries a packet. */
export const carries = (network: number, k: number, b: number) => network === 0 || (k + b) % 2 === 0;

/**
 * Which panel the loop shows by itself, 0 the first and 1 the second, and everything between as
 * it changes over. `t` is how far through the loop it is, 0 to 1.
 */
export function shownAt(t: number): number {
  return Math.min(smooth((t - 0.465) / 0.07), 1 - smooth((t - 0.965) / 0.035));
}

/** How quickly the picture follows a change of panel: the share of the way left that it covers in `dt` seconds. */
export const follow = (dt: number) => 1 - Math.exp(-dt * 16);

/** How strong the three lights are, 0 to 1, as they swell four times a loop. */
export const pulseAt = (t: number) => 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 4);

/** The three lights: where, how wide, how strong at rest and how much more at the top of a pulse, and how flat. */
export const LIGHTS = [
  { x: 963, y: 394, r: 198, rest: 0.17, swell: 0.09, stretch: 1.27 },
  { x: 823, y: 295, r: 52, rest: 0.15, swell: 0.12, stretch: 0.5 },
  { x: 904, y: 563, r: 100, rest: 0.11, swell: 0.08, stretch: 0.6 },
] as const;

/** One of the four sparks over the keyboard: where it is and how strong, at `t` of the loop. */
export function spark(t: number, k: number): { x: number; y: number; strength: number } {
  const u = t * 36 + k * 2.37;
  const j = Math.floor(u);
  const x = 854 + ((j * 43) % 133);
  return { x, y: 593 - (x - 854) * 0.07 + (j % 3) * 3, strength: 0.75 * Math.sin((u % 1) * Math.PI) };
}

/** The light that runs along the desk's edge, twice a loop. */
export function sweep(t: number): { x: number; y: number; strength: number } {
  const q = (t * 2) % 1;
  return { x: 710 + q * 605, y: 634 - 42 * q, strength: Math.sin(q * Math.PI) * 0.68 };
}

/** How many lines run from the monitor to the panel. */
export const LINES = 6;
/** How far apart the lines leave the monitor. */
export const LINE_GAP = 11;
/** Line `j`'s place in the bundle: 0 is its middle, the first line as far above it as the last is below. */
export const fan = (j: number) => j - (LINES - 1) / 2;

/** The point `y` down the right edge of the monitor's screen, which leans as the screen does. */
export function screenEdge(y: number): [number, number] {
  return [MONITOR.x + MONITOR.width + MONITOR.skewX * y, MONITOR.y + MONITOR.skewY * MONITOR.width + y];
}

/** Where line `j` leaves the monitor: on its screen's right edge, the six spread evenly about the middle of it. */
export const lineStart = (j: number): [number, number] => screenEdge(MONITOR.height / 2 + fan(j) * LINE_GAP);

/**
 * Where the lines end: this far before the panel's text, and this far apart, spread evenly about
 * the middle of the text's height. Both are in the panel's own units.
 */
export const LINE_END = { before: 22, apart: 5 };

/** Where line `j` ends, for a text whose left edge and middle are at `left` and `middle`. `unit` is one unit of the panel. */
export function lineEnd(j: number, left: number, middle: number, unit: number): [number, number] {
  return [left - LINE_END.before * unit, middle + fan(j) * LINE_END.apart * unit];
}

/**
 * The point `q` of the way along line `j`, which runs from `from` to `to`: straight across, eased
 * down, and bowed apart from the other lines in the middle, as far above the bundle's middle as
 * below it. `bow` is 11 design units at the picture's own scale.
 */
export function onLine(j: number, q: number, from: [number, number], to: [number, number], bow: number): [number, number] {
  return [mix(from[0], to[0], q), mix(from[1], to[1], smooth(q)) + Math.sin(q * Math.PI) * fan(j) * bow];
}

/** How far along line `j` its packet is, at `t` of the loop. */
export const linePacket = (t: number, j: number) => (t * 5 + j * 0.137) % 1;
