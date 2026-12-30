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
 * from content/site.ts. It is drawn when the site is built, never photographed from the page:
 * the drawing is cached for good, so the address that serves it is a file like any other.
 *
 * Its colours are the dark theme's tokens in app/globals.css, written out here because nothing
 * reads a stylesheet where this is drawn: the ground, the ink, the red glow of the page, and the
 * gold of the comet on the hero's divider.
 */

export const cardSize = { width: 1200, height: 630 };
export const cardType = "image/png";
export const cardAlt = site.shareImage;

const GROUND = "#0a0607";
const INK = "#f3ece8";
const GLOW = "#cc1826";
const GOLD = "#e9c37b";

/** The space kept clear at the left and right edge, and the width the words have. */
const SIDE = 80;
const WORDS = 560;
/** A cell of the portrait, and the widest the role may be drawn. */
const CELL = 6;
const ROLE_WIDE = 540;

/**
 * The squares of a drawing as one filled path for each colour, at `cell` pixels to a cell and
 * starting at x, y. A square is 11/14 of its cell and stands 1/7 of a cell in from its top left,
 * as components/pixel-portrait.tsx draws it.
 */
function squares(pixels: Pixels, cell: number, x: number, y: number): { colour: string; d: string }[] {
  const side = (cell * 11) / 14;
  const inset = pixels.gapRatio * cell;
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

const font = (file: string) => readFile(join(process.cwd(), "lib/share/fonts", file));

/** The picture as a PNG file's bytes. */
async function drawCard(): Promise<ArrayBuffer> {
  "use cache";
  cacheLife("max");
  const [wide, text] = await Promise.all([font("archivo-expanded-700.woff"), font("hanken-grotesk-500.woff")]);
  const { width, height } = cardSize;

  const portrait = drawings.portrait;
  const tall = collarEnd * CELL;
  const portraitX = width - SIDE - portrait.cols * CELL;
  const portraitY = Math.round((height - tall) / 2);

  const role = drawings["role-line"];
  const roleCell = Math.floor(ROLE_WIDE / role.cols);
  const [first, ...rest] = site.name.split(" ");
  // The glow stands behind his collar, as the page's does behind his role.
  const glowX = portraitX + (portrait.cols * CELL) / 2;
  const glowY = portraitY + tall * 0.86;

  const drawn = new ImageResponse(
    <div style={{ position: "relative", display: "flex", width, height, backgroundColor: GROUND, color: INK }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <defs>
          <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor={GLOW} stopOpacity="0.3" />
            <stop offset="0.16" stopColor={GLOW} stopOpacity="0.25" />
            <stop offset="0.34" stopColor={GLOW} stopOpacity="0.17" />
            <stop offset="0.52" stopColor={GLOW} stopOpacity="0.09" />
            <stop offset="0.7" stopColor={GLOW} stopOpacity="0.04" />
            <stop offset="0.86" stopColor={GLOW} stopOpacity="0.01" />
            <stop offset="1" stopColor={GLOW} stopOpacity="0" />
          </radialGradient>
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
        <ellipse cx={glowX} cy={glowY} rx={620} ry={400} fill="url(#glow)" />
        {squares(portrait, CELL, portraitX, portraitY).map((path) => (
          <path key={path.colour} d={path.d} fill={path.colour} />
        ))}
        {/* The hero's divider, with its comet: a hairline, and a short gold tail with a light at its head. */}
        <rect x={SIDE} y={height - 96} width={WORDS} height={1} fill={INK} fillOpacity={0.22} />
        <ellipse cx={SIDE + 372} cy={height - 95.5} rx={64} ry={18} fill="url(#warm)" />
        <rect x={SIDE + 212} y={height - 97} width={160} height={2} fill="url(#tail)" />
      </svg>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: SIDE + WORDS, height: height - 96, paddingLeft: SIDE }}>
        <div style={{ display: "flex", flexDirection: "column", fontFamily: "Archivo", fontSize: 68, lineHeight: 1.02, letterSpacing: "-0.03em", whiteSpace: "nowrap" }}>
          <span>{first}</span>
          <span>{rest.join(" ")}</span>
        </div>
        <svg
          width={role.cols * roleCell}
          height={role.rows * roleCell}
          viewBox={`0 0 ${role.cols * roleCell} ${role.rows * roleCell}`}
          style={{ marginTop: 40 }}
        >
          {squares(role, roleCell, 0, 0).map((path) => (
            <path key={path.colour} d={path.d} fill={path.colour} />
          ))}
        </svg>
        <div style={{ display: "flex", marginTop: 36, fontFamily: "Hanken Grotesk", fontSize: 30, lineHeight: 1.3, letterSpacing: "-0.018em" }}>
          {site.statement.join(" ")}
        </div>
      </div>
    </div>,
    {
      ...cardSize,
      fonts: [
        { name: "Archivo", data: wide, style: "normal", weight: 700 },
        { name: "Hanken Grotesk", data: text, style: "normal", weight: 500 },
      ],
    },
  );
  return drawn.arrayBuffer();
}

/** What the address of the picture answers with. */
export async function shareCard(): Promise<Response> {
  return new Response(await drawCard(), { headers: { "Content-Type": cardType } });
}
