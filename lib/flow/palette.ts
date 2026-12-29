import type { Theme } from "../theme.ts";

/*
 * The colours of the particle flow, one set for each theme.
 *
 * Dark is the approved prototype's, colour for colour: crimson dots with warm ivory sparks, and
 * light that adds up where it overlaps, as light does on black.
 *
 * Light is designed for paper, where adding light does nothing: the dots are a deeper red ink, the
 * sparks are the page's own ink, and what glows on dark is a faint red wash here, laid over the
 * page and never added to it. A pulse makes the ink denser instead of brighter.
 */

export type FlowPalette = {
  /** Whether light adds up where it overlaps. Where it does the canvas is blended onto the page by addition. */
  additive: boolean;
  /** The dots of the vortex and the ribbon, and the sparks among them. */
  dot: string;
  spark: string;
  /** The short streak a ribbon dot throws while a pulse is on it. */
  streak: string;
  /** A square of the portrait on its way in: as a dot, as a spark, and the streak it trails. */
  fly: string;
  flySpark: string;
  flyTrail: string;
  /** The scan's light on a square of the portrait, how strong it is at its strongest, and the streak beside a few squares. */
  scan: string;
  scanAlpha: number;
  scanStreak: string;
  /** A glow, from its middle outward: the colour and how much of it at the middle, at 22% and at the rim. */
  glow: [string, string, string];
  /** Every glow is drawn at this share of the prototype's strength. */
  glowStrength: number;
  /** The comet on the divider: its tail from faint to full, and its head. */
  tail: [string, string];
  head: string;
  /** The divider itself. */
  rule: string;
  /** How much of the whole flow shows where nothing may move. */
  still: number;
};

export const FLOW_PALETTES: Record<Theme, FlowPalette> = {
  dark: {
    additive: true,
    dot: "#ff2838",
    spark: "#ffeddb",
    streak: "#ff3438",
    fly: "#fa2136",
    flySpark: "#fff0d9",
    flyTrail: "#ff3526",
    scan: "#ff7542",
    scanAlpha: 0.58,
    scanStreak: "#ff432e",
    glow: ["#ff3626", "#f2151e66", "#d4031000"],
    glowStrength: 1,
    tail: ["#f7193000", "#ff2838"],
    head: "#fff3e6",
    rule: "rgb(243 236 232 / 0.72)",
    still: 0.5,
  },
  light: {
    additive: false,
    dot: "#b3101d",
    spark: "#24090d",
    streak: "#9c0c18",
    fly: "#c21522",
    flySpark: "#24090d",
    flyTrail: "#b3101d",
    scan: "#e5202e",
    scanAlpha: 0.46,
    scanStreak: "#b3101d",
    glow: ["#e5202e59", "#e5202e21", "#e5202e00"],
    glowStrength: 0.55,
    tail: ["#c2152200", "#c21522"],
    head: "#24090d",
    rule: "rgb(36 9 13 / 0.36)",
    still: 0.6,
  },
};
