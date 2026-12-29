/**
 * What the pictures on the home page are drawn with: the arithmetic the reference designs share,
 * and the colours of each theme. Nothing here touches the page, so Node can run its tests as is.
 *
 * The designs were drawn 1600 wide. A picture keeps their numbers and is scaled as a whole.
 */

export const TAU = Math.PI * 2;

export const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** 0 to 1, slow at both ends. */
export const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Red, green and blue, 0 to 255. */
export type RGB = readonly [number, number, number];

export function hex(colour: string): RGB {
  const text = colour.replace("#", "");
  return [0, 2, 4].map((at) => parseInt(text.slice(at, at + 2), 16)) as unknown as RGB;
}

/** The colour as CSS, at a strength of 0 to 1. */
export function css(colour: RGB, alpha = 1): string {
  const [r, g, b] = colour;
  return alpha >= 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${Math.max(alpha, 0).toFixed(3)})`;
}

/** One colour a share of the way to another. */
export function blend(from: RGB, to: RGB, share: number): RGB {
  return [0, 1, 2].map((i) => Math.round(mix(from[i], to[i], share))) as unknown as RGB;
}

export type ThemeName = "dark" | "light";

/**
 * The colours a picture draws with. The first six are the page's tokens in app/globals.css, and
 * the rest are mixed from them, so a picture never brings a colour of its own.
 *
 * On the dark theme gold is gold. On the light theme there is none: what was gold is forest ink,
 * every glow is tomato laid over the paper, and nothing adds light.
 */
export type Tones = {
  theme: ThemeName;
  light: boolean;
  ground: RGB;
  ink: RGB;
  red: RGB;
  gold: RGB;
  soft: RGB;
  /** A hairline: opaque, as the rule token is where it is part see-through. */
  rule: RGB;
  panel: RGB;
  /** The colour a glow of gold is drawn in, and one of red. Both are tomato on the light theme. */
  glowGold: RGB;
  glowRed: RGB;
};

/** The tokens as the stylesheet has them, for a test or a page that cannot be read. */
export const DARK: Tones = {
  theme: "dark",
  light: false,
  ground: hex("#0a0607"),
  ink: hex("#f3ece8"),
  red: hex("#e5202e"),
  gold: hex("#e9c37b"),
  soft: hex("#bdb5ae"),
  rule: hex("#393334"),
  panel: hex("#111011"),
  glowGold: hex("#e9c37b"),
  glowRed: hex("#e5202e"),
};

export const LIGHT: Tones = {
  theme: "light",
  light: true,
  ground: hex("#f2ebdc"),
  ink: hex("#144333"),
  red: hex("#f2462e"),
  gold: hex("#144333"),
  soft: blend(hex("#144333"), hex("#f2ebdc"), 0.22),
  rule: blend(hex("#f2ebdc"), hex("#144333"), 0.4),
  panel: blend(hex("#f2ebdc"), hex("#144333"), 0.06),
  glowGold: hex("#f2462e"),
  glowRed: hex("#f2462e"),
};

/** A shade between the ground and the ink: 0 is the ground, 1 the ink. For tracks, empty dots and quiet lines. */
export function shade(tones: Tones, share: number): RGB {
  return blend(tones.ground, tones.ink, share);
}

/**
 * How bright a colour of the dark designs is, 0 to 1, read as a share of the way from their ground
 * to their ink. shade() of it gives the same step on either theme.
 */
export function stepOf(colour: string): number {
  const [r, g, b] = hex(colour);
  const from = 8;
  const to = 240;
  return clamp(((r + g + b) / 3 - from) / (to - from));
}
