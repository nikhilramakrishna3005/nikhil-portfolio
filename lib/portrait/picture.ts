import { site } from "@/content/site";
import { portraitShape, readPixels, type Pixels } from "./pixels";
import file from "./portrait-pixels.json";
import silhouette from "./portrait-silhouette.json";
import { collarRow, eyeLineOf, hairRow, ROLE_PALETTES, roleWords, textFile, upToCollar } from "./role";

/**
 * The filled cells of portrait-pixels.json, down to the foot of his collar: his role is written
 * under it, so the two stray squares there are left out. Read once, for everything that draws or
 * moves them. Behind them is the outline of his hair and head, portrait-silhouette.json, which the
 * light theme fills.
 */
export const picture = readPixels(upToCollar(file), undefined, portraitShape(silhouette, file.palette));

/** How many cells the grid has across and down. */
export const pictureGrid = { cols: file.cols, rows: file.rows };

/** The first row of the grid under his collar. His role starts just below it. */
export const collarEnd = collarRow(file) + 1;

/** The row of the grid the top of his hair is on. */
export const hairStart = hairRow(file);

/** His eye line, and the outer edges of his hair on it: where the particle flow meets the portrait on a phone. */
export const eyeLine = eyeLineOf(file, silhouette);

/** His role in the portrait's kind of squares, in red. */
const role = (lines: string[][]) => readPixels(textFile(lines, file.gapRatio), ROLE_PALETTES);

const words = roleWords(site.role);

/**
 * Everything drawn in square pixels, by name. The role has two shapes: on one line, and one word
 * over the other. app/globals.css says which is shown where.
 */
export const drawings = {
  portrait: picture,
  "role-line": role([words]),
  "role-stack": role(words.map((word) => [word])),
} satisfies Record<string, Pixels>;

export type DrawingName = keyof typeof drawings;
