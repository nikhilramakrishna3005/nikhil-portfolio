import type { Theme } from "../theme.ts";
import type { FlowLook } from "./flow.ts";

/*
 * The colours of the particle flow, one set for each theme, each the approved prototype's for
 * that theme, colour for colour.
 *
 * Dark is red and gold: a red vortex with pale gold sparks runs into the portrait, and a gold
 * ribbon leaves it, with seven lines of it held red. Light adds up where it overlaps, as light
 * does on black, and a pulse turns the portrait's squares warm.
 *
 * Light is forest and tomato on oat paper: a tomato vortex with forest sparks, a forest ribbon
 * that a pulse turns tomato. Nothing is added there: a glow is a tomato wash laid over the page.
 * It has no gold, and no red line stands apart.
 *
 * The gold is for this canvas on the dark theme alone. Nothing of the page takes it.
 */

export type FlowPalette = {
  /** Whether light adds up where it overlaps. Where it does the canvas is blended onto the page by addition. */
  additive: boolean;
  /** Every dot of the vortex and the ribbon is drawn this much stronger than the arithmetic has it. */
  gain: number;
  /** The sizes that go with these colours. */
  look: FlowLook;
  /** The particles of the vortex, and the sparks among them. */
  vortex: string;
  vortexSpark: string;
  /**
   * A dot of the ribbon: on a plain line with no pulse on it, and in a pulse, where the stronger
   * dots take `ribbonHot` and the others `ribbonLow`. A red line is `ribbonRed` throughout, where
   * the look has red lines.
   */
  ribbon: string;
  ribbonHot: string;
  ribbonLow: string;
  ribbonRed: string;
  /** The short streak a ribbon dot throws while a pulse is on it: on a plain line, and on a red one. */
  streak: string;
  streakRed: string;
  /** A square of the portrait on its way in: as a dot, as a spark, and the streak it trails. */
  fly: string;
  flySpark: string;
  flyTrail: string;
  /** The scan's light on the portrait: its tiles, the streak beside a few, the glow about the picture and how much of that, and the light on his face. */
  scan: string;
  scanStreak: string;
  aura: string;
  auraAlpha: number;
  sun: string;
  /** A glow, and the warm glow of whatever lies past the portrait. Each fades from its colour to nothing. */
  glow: string;
  glowWarm: string;
  /** The comet on the divider: its tail's colour left of the middle and right of it, and its head. */
  tail: string;
  tailWarm: string;
  head: string;
  /** The divider itself. */
  rule: string;
  /** How much of the whole flow shows where nothing may move. */
  still: number;
};

export const FLOW_PALETTES: Record<Theme, FlowPalette> = {
  dark: {
    additive: true,
    gain: 1.14,
    look: { vortexSize: 1.02, vortexSizeMore: 1.87, ribbonSize: 2.92, redLines: true },
    vortex: "#ff3028",
    vortexSpark: "#ffdb9d",
    ribbon: "#e1be7c",
    ribbonHot: "#fff5d8",
    ribbonLow: "#bb8042",
    ribbonRed: "#ff2820",
    streak: "#f6ba63",
    streakRed: "#ff3028",
    fly: "#ff3028",
    flySpark: "#efdbaf",
    flyTrail: "#ff3028",
    scan: "#ffbe61",
    scanStreak: "#ff3028",
    aura: "#ffb348",
    auraAlpha: 0.49,
    sun: "#fff6dc",
    glow: "#ff3028",
    glowWarm: "#ffbc55",
    tail: "#ff3028",
    tailWarm: "#e5b666",
    head: "#efdbaf",
    rule: "rgb(243 236 232 / 0.72)",
    still: 0.5,
  },
  light: {
    additive: false,
    gain: 1.45,
    look: { vortexSize: 1.21, vortexSizeMore: 2.02, ribbonSize: 3.19, redLines: false },
    vortex: "#f2462e",
    vortexSpark: "#144333",
    ribbon: "#144333",
    ribbonHot: "#f2462e",
    ribbonLow: "#144333",
    ribbonRed: "#f2462e",
    streak: "#f2462e",
    streakRed: "#f2462e",
    fly: "#f2462e",
    flySpark: "#144333",
    flyTrail: "#f2462e",
    scan: "#f2462e",
    scanStreak: "#f2462e",
    aura: "#f2462e",
    auraAlpha: 0.56,
    sun: "#f2ebdc",
    glow: "#f2462e",
    glowWarm: "#f2462e",
    tail: "#f2462e",
    tailWarm: "#144333",
    head: "#144333",
    rule: "rgb(20 67 51 / 0.72)",
    still: 0.6,
  },
};

/** "#rrggbb" as red, green and blue, 0..1. */
export function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
}

const hex = (rgb: number[]) =>
  `#${rgb
    .map((value) =>
      Math.round(Math.min(Math.max(value, 0), 1) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/*
 * The prototype laid the scan over its picture of the portrait by "screen", and the light on his
 * face by "overlay": each depends on the colour under it. Here the portrait is on a canvas of its
 * own, under this one, so the same result is worked out for each colour a square can have and
 * drawn plainly. `additive` is whether this canvas is added to the page or laid over it.
 */

/** The colour to draw at some strength over `under`, for what "screen" with `light` at that strength would give. */
export function screened(under: string, light: string, additive: boolean): string {
  const below = channels(under);
  const lit = channels(light);
  // Screen is under + light × (1 − under). Added to the page, only the second part is drawn.
  return hex(below.map((b, i) => (additive ? 0 : b) + lit[i] * (1 - b)));
}

/** The colour to draw at some strength over `under`, for what "overlay" with `light` at that strength would give. */
export function overlaid(under: string, light: string, additive: boolean): string {
  const below = channels(under);
  const lit = channels(light);
  return hex(
    below.map((b, i) => {
      const over = b < 0.5 ? 2 * b * lit[i] : 1 - 2 * (1 - b) * (1 - lit[i]);
      return additive ? over - b : over;
    }),
  );
}
