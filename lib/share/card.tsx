import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";
import { site } from "@/content/site";
import { collarEnd, drawings } from "@/lib/portrait/picture";
import type { Pixels } from "@/lib/portrait/pixels";

/**
 * The picture a shared link shows, 1200 by 630, on the dark theme: his name, the tagline and his
 * role on the left, and the hero's portrait on the right. The portrait and the role are the same
 * squares the hero draws, from lib/portrait/portrait-pixels.json, and the words are the site's own
 * from content/site.ts, set in the display face as the hero sets them. It is drawn when the site
 * is built, never photographed from the page: the drawing is cached for good, so the address that
 * serves it is a file like any other.
 *
 * Its colours are the dark theme's tokens in app/globals.css, written out here because nothing
 * reads a stylesheet where this is drawn: the matte black of the page and the fluting in it, the
 * ink, and the gold of the comet on the hero's divider.
 */

export const cardSize = { width: 1200, height: 630 };
export const cardType = "image/png";
export const cardAlt = site.shareImage;

const MATTE = "#080808";
const INK = "#f3ece8";
const GOLD = "#e9c37b";
/** One flute of the page's ground, 18 pixels across: where each tone stands in it, as --flute has them. */
const FLUTE = 18;
const TONES: [number, string][] = [
  [0, "#101010"],
  [1, "#0c0c0c"],
  [3, "#080808"],
  [7, "#060606"],
  [13, "#080808"],
  [17, "#0b0b0b"],
  [18, "#101010"],
];
/** The name's letters and words, as close as the hero sets them. */
const NAME_TRACK = "-0.021em";

/** The space kept clear at the left and right edge, and the width the words have. */
const SIDE = 80;
const WORDS = 560;
/**
 * A cell of the portrait, and one of the role's lettering, which has 206 of them across: at two and
 * a half pixels it is 515 wide, which is within the name's width and well clear of the portrait.
 */
const CELL = 6;
const ROLE_CELL = 2.5;
/** The room the role has under the name, top to foot: the space over it, itself, and the space to the tagline. */
const ROLE_ROOM = { over: 40, tall: 35, under: 36 };

/**
 * The squares of a drawing as one filled path for each colour, at `cell` pixels to a cell and
 * starting at x, y. A square is 11/14 of its cell and stands 1/7 of a cell in from its top left,
 * as components/pixel-portrait.tsx draws it. A `fine` drawing has cells of two or three pixels,
 * where that share is all soft edge: its square is the nearest whole number of pixels, from its
 * cell's corner, so that half of them at least are sharp and the gaps between them stay dark.
 */
function squares(pixels: Pixels, cell: number, x: number, y: number, fine = false): { colour: string; d: string }[] {
  const side = fine ? Math.round((cell * 11) / 14) : (cell * 11) / 14;
  const inset = fine ? 0 : pixels.gapRatio * cell;
  const colours = pixels.colours.dark.rest;
  const paths = new Map<string, string[]>();
  for (let i = 0; i < pixels.count; i++) {
    const colour = colours[pixels.tone[i]];
    const left = +(x + pixels.col[i] * cell + inset).toFixed(2);
    const top = +(y + pixels.row[i] * cell + inset).toFixed(2);
    const d = `M${left} ${top}h${+side.toFixed(2)}v${+side.toFixed(2)}h${-side.toFixed(2)}z`;
    paths.set(colour, [...(paths.get(colour) ?? []), d]);
  }
  return [...paths].map(([colour, d]) => ({ colour, d: d.join("") }));
}

/** The display face. The page loads its WOFF2, which nothing here can read: this is the same font as a WOFF. */
const displayFace = () => readFile(join(process.cwd(), "app/fonts/NRKAngular.woff"));

/** The picture as a PNG file's bytes. */
async function drawCard(): Promise<ArrayBuffer> {
  "use cache";
  cacheLife("max");
  const face = await displayFace();
  const { width, height } = cardSize;

  const portrait = drawings.portrait;
  const tall = collarEnd * CELL;
  const portraitX = width - SIDE - portrait.cols * CELL;
  const portraitY = Math.round((height - tall) / 2);

  // His role, in the middle of its room. It is a little taller than the room was drawn for, and the
  // spaces over and under it give that up, so the name and the tagline stand where they did.
  const role = drawings["role-line"];
  const roleWide = Math.ceil(role.cols * ROLE_CELL);
  const roleTall = Math.ceil(role.rows * ROLE_CELL);
  const roleOver = ROLE_ROOM.over - Math.ceil((roleTall - ROLE_ROOM.tall) / 2);
  const roleUnder = ROLE_ROOM.over + ROLE_ROOM.tall + ROLE_ROOM.under - roleOver - roleTall;
  const [first, ...rest] = site.name.split(" ");

  const drawn = new ImageResponse(
    <div style={{ position: "relative", display: "flex", width, height, backgroundColor: MATTE, color: INK }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <defs>
          <linearGradient id="flute" x1="0" y1="0" x2="1" y2="0">
            {TONES.map(([at, tone]) => (
              <stop key={at} offset={at / FLUTE} stopColor={tone} />
            ))}
          </linearGradient>
          <pattern id="fluting" width={FLUTE} height={height} patternUnits="userSpaceOnUse">
            <rect width={FLUTE} height={height} fill="url(#flute)" />
          </pattern>
          <radialGradient id="warm" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor={GOLD} stopOpacity="0.2" />
            <stop offset="0.4" stopColor={GOLD} stopOpacity="0.07" />
            <stop offset="1" stopColor={GOLD} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="tail" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={GOLD} stopOpacity="0" />
            <stop offset="1" stopColor={GOLD} stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <rect width={width} height={height} fill="url(#fluting)" />
        {squares(portrait, CELL, portraitX, portraitY).map((path) => (
          <path key={path.colour} d={path.d} fill={path.colour} />
        ))}
        {/* The hero's divider, with its comet: a hairline, and a short gold tail with a light at its head. */}
        <rect x={SIDE} y={height - 96} width={WORDS} height={1} fill={INK} fillOpacity={0.22} />
        <ellipse cx={SIDE + 372} cy={height - 95.5} rx={64} ry={18} fill="url(#warm)" />
        <rect x={SIDE + 212} y={height - 97} width={160} height={2} fill="url(#tail)" />
      </svg>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: SIDE + WORDS, height: height - 96, paddingLeft: SIDE }}>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 72, lineHeight: 0.9, letterSpacing: NAME_TRACK, whiteSpace: "nowrap" }}>
          <span>{first.toUpperCase()}</span>
          <span>{rest.join(" ").toUpperCase()}</span>
        </div>
        <svg width={roleWide} height={roleTall} viewBox={`0 0 ${roleWide} ${roleTall}`} style={{ marginTop: roleOver }}>
          {squares(role, ROLE_CELL, 0, 0, true).map((path) => (
            <path key={path.colour} d={path.d} fill={path.colour} />
          ))}
        </svg>
        {/* On three lines, as a phone has it: 16.4 of its size across holds its longest line and is too narrow for two. */}
        <div style={{ display: "flex", width: 16.4 * 26, marginTop: roleUnder, fontSize: 26, lineHeight: 1.25, letterSpacing: "0.01em" }}>
          {site.statement.join(" ").toUpperCase()}
        </div>
      </div>
    </div>,
    {
      ...cardSize,
      fonts: [{ name: "NRK Angular", data: face, style: "normal", weight: 400 }],
    },
  );
  return drawn.arrayBuffer();
}

/** What the address of the picture answers with. */
export async function shareCard(): Promise<Response> {
  return new Response(await drawCard(), { headers: { "Content-Type": cardType } });
}
