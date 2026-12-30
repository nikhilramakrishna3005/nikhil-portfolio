import type { Charm } from "@/content/site";

/**
 * The charm on the pull cord, made ready for the page: which file a screen is sent, and the sizes
 * the stylesheet draws it at. The charm itself is set in content/site.ts, and its files are
 * written by scripts/build_keychain.py, which lists them in public/keychain/charm.json.
 */

/** What the script found and wrote: the artwork's own size, and every width it saved. */
export type CharmFiles = { width: number; height: number; widths: number[] };

/** From these screen widths the bar is `mid` and `wide`, as app/globals.css has them under "Navigation". */
export const MID = 1000;
export const WIDE = 1351;

/** A screen has this many device pixels for each pixel of the page, and a file is saved for each. */
export const DENSITIES = [1, 2, 3];

export type CharmPicture = {
  /** Every file of each type with its width: AVIF for the browsers that read it, WebP for the rest. */
  avif: string;
  webp: string;
  /** One file, for a browser that reads neither list. */
  src: string;
  /** How wide the charm is laid out at each width of screen, so the browser can choose a file. */
  sizes: string;
  /** The charm as it is laid out on a wide screen, in whole pixels: the picture's shape, known before it loads. */
  width: number;
  height: number;
  alt: "";
  /** What the charm says after a pull of the cord, in two lines. */
  says: [string, string];
  /** The charm's sizes, for the stylesheet. Art sizes are plain numbers of pixels. */
  style: Record<`--${string}`, string>;
};

/** Every width the page draws the charm at, at every density, in whole pixels: the files it needs. */
export function charmWidths(charm: Charm): number[] {
  const drawn = Object.values(charm.art).flat().map((art) => art * charm.scale);
  const needed = drawn.flatMap((width) => DENSITIES.map((density) => Math.ceil(width * density - 1e-6)));
  return [...new Set(needed)].sort((a, b) => a - b);
}

export function charmPicture(charm: Charm, files: CharmFiles): CharmPicture {
  const { art, scale, pivot } = charm;
  const wide = (size: number) => `${+(size * scale).toFixed(2)}px`;
  const list = (type: string) => files.widths.map((width) => `${charm.src}-${width}.${type} ${width}w`).join(", ");
  const width = Math.round(art.wide[0] * scale);
  // The file a wide screen with two device pixels for each one is sent, if it was saved.
  const one = files.widths.includes(width * 2) ? width * 2 : files.widths[files.widths.length - 1];
  return {
    avif: list("avif"),
    webp: list("webp"),
    src: `${charm.src}-${one}.webp`,
    sizes: `(min-width: ${WIDE}px) ${wide(art.wide[0])}, (min-width: ${MID}px) ${wide(art.mid[0])}, ${wide(art.narrow[0])}`,
    width,
    height: Math.round((width * files.height) / files.width),
    alt: charm.alt,
    says: charm.says,
    style: {
      "--art-narrow": String(art.narrow[0]),
      "--art-narrow-shut": String(art.narrow[1]),
      "--art-mid": String(art.mid[0]),
      "--art-mid-shut": String(art.mid[1]),
      "--art-wide": String(art.wide[0]),
      "--art-wide-shut": String(art.wide[1]),
      "--charm-scale": String(scale),
      "--charm-ratio": String(+(files.height / files.width).toFixed(5)),
      "--charm-pivot": `${pivot.x}% ${pivot.y}%`,
    },
  };
}
