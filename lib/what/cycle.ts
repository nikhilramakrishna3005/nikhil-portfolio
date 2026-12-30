/**
 * The arithmetic of the "What I do" picture, as its design has it. Nothing here touches the page.
 *
 * The design's lengths are those of the picture it was drawn over, 2047 wide. The desk scene in it
 * stood where SCENE says, so anything placed against him, his monitor or his keyboard is placed
 * against the scene's own frame and follows it to any size.
 */

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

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

/**
 * What is on the monitor's screen: the label and the network of one panel, `shows`, and how much
 * of them shows, `level`, 0 to 1. The screen never shows two at once. When the panels change over,
 * what it has fades out, all the way, and only then does the other panel's fade in. `wanted` is
 * the panel the picture was last on its way to, and `to` the panel it is heading for.
 */
export type Screen = { shows: number; level: number; wanted: number; to: number };

/** The screen with one panel's label and network on it, whole. */
export const screenOn = (panel: number): Screen => ({ shows: panel, level: 1, wanted: panel, to: panel });

/** Seconds for what the screen has to fade out, and for what comes next to fade in. */
export const SCREEN_OUT = 0.18;
export const SCREEN_IN = 0.22;
/**
 * The screen starts to change once the panels are this far from the one it shows. The loop takes
 * about half a second to change them over, and this puts the middle of the screen's change at the
 * middle of the monitor's light changing colour.
 */
export const SCREEN_LEAVES = 0.2;

/**
 * The screen `dt` seconds on. `wanted` is the panel the picture is on its way to, 0 the first and
 * 1 the second, and anything between while the loop changes them over. Which way it is moving says
 * which panel the screen is heading for, so half way through a change it does not turn back. A
 * change of mind is followed from wherever the screen has got to: what it shows comes back, or
 * goes out first.
 */
export function screenStep(screen: Screen, wanted: number, dt: number): Screen {
  const { shows, level } = screen;
  const to = wanted > screen.wanted ? 1 : wanted < screen.wanted ? 0 : screen.to;
  const next = { wanted, to };
  if (to === shows || Math.abs(wanted - shows) <= SCREEN_LEAVES) return { shows, level: Math.min(1, level + dt / SCREEN_IN), ...next };
  const left = level * SCREEN_OUT;
  if (dt < left) return { shows, level: level - dt / SCREEN_OUT, ...next };
  // It went out part of the way through this step. The rest of the step brings the other in.
  return { shows: to, level: Math.min(1, (dt - left) / SCREEN_IN), ...next };
}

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
 * How a line bends. It leaves the monitor going straight across and reaches the panel going
 * straight across, and turns between the two: an S. LEAD is how far each of those two level runs
 * reaches, as a share of the way across. Where the bundle climbs or drops steeply the runs of each
 * line differ by FAN of the way across for each place it is from the bundle's middle: the line on
 * the outside of a turn goes further before it turns, which opens the bundle out through the turn.
 */
export const LINE_LEAD = 0.62;
export const LINE_FAN = 0.12;

/** How the bundle lies: how steep, from -1 straight up to 1 straight down, and how level, 1 when it is flat. */
export type Slant = { steep: number; level: number };

/** How a bundle lies that runs from the middle of the screen's edge, `from`, to the middle of where it lands, `to`. */
export function lineSlant(from: [number, number], to: [number, number]): Slant {
  const across = to[0] - from[0];
  const down = to[1] - from[1];
  const reach = Math.hypot(across, down) || 1;
  return { steep: down / reach, level: (across / reach) ** 2 };
}

/**
 * The point `q` of the way along line `j`, which runs from `from` to `to` in a bundle that lies as
 * `slant` says. Each line is one smooth curve, level at both ends. The bundle is narrow where it
 * leaves the screen and where it lands, and widest half way: on a level stretch the lines bow
 * apart up and down, `bow` for each place from the middle, and on a steep one they spread sideways
 * as the turns open them out. `bow` is 11 design units at the picture's own scale.
 */
export function onLine(j: number, q: number, from: [number, number], to: [number, number], bow: number, slant: Slant): [number, number] {
  const across = to[0] - from[0];
  const out = across * (LINE_LEAD - fan(j) * LINE_FAN * slant.steep);
  const into = across * (LINE_LEAD + fan(j) * LINE_FAN * slant.steep);
  // A cubic curve whose two handles lie level: one `out` long from the start, one `into` long before the end.
  const a = 3 * q * (1 - q) ** 2;
  const b = 3 * q * q * (1 - q);
  const c = q ** 3;
  // The bow grows from nothing and dies away to nothing, so it leaves both ends level.
  const apart = Math.sin(q * Math.PI) ** 2 * fan(j) * bow * slant.level;
  return [from[0] + a * out + b * (across - into) + c * across, from[1] + (b + c) * (to[1] - from[1]) + apart];
}

/** How far along line `j` its packet is, at `t` of the loop. */
export const linePacket = (t: number, j: number) => (t * 5 + j * 0.137) % 1;
