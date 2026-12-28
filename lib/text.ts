/** Puts values into the {names} of a sentence from content/site.ts. A name with no value is left as it is. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/** A piece of a sentence, and whether it is one of the sentence's key numbers. */
export type Piece = { text: string; figure: boolean };

const word = /[\p{L}\p{N}]/u;
const digit = /\p{N}/u;
const point = /[.,]/;

/**
 * Whether the character at `at` joins onto a token beside it: a letter or a digit, or a point
 * between digits, as in 27.7, which is one number and not two.
 */
const joins = (text: string, at: number, away: number) =>
  word.test(text[at] ?? "") || (point.test(text[at] ?? "") && digit.test(text[at + away] ?? ""));

/** Where `figure` first stands in `text` as a whole token, from `from` on, or -1 if it does not. */
function findFigure(text: string, figure: string, from: number): number {
  for (let at = text.indexOf(figure, from); at !== -1; at = text.indexOf(figure, at + 1)) {
    if (!joins(text, at - 1, -1) && !joins(text, at + figure.length, 1)) return at;
  }
  return -1;
}

/**
 * Splits a sentence from content/site.ts around its key numbers, so only the numbers are set in
 * red. Each figure is found once, as a whole token, in the order given: "4" in "15 to 20 ... by 4
 * plants" is the 4 and not part of another number. A figure that is not in the sentence is skipped.
 */
export function splitFigures(text: string, figures: readonly string[] = []): Piece[] {
  const found = figures
    .map((figure) => ({ figure, at: findFigure(text, figure, 0) }))
    .filter(({ at }) => at !== -1)
    .sort((a, b) => a.at - b.at);
  const pieces: Piece[] = [];
  let from = 0;
  for (const { figure, at } of found) {
    if (at < from) continue;
    if (at > from) pieces.push({ text: text.slice(from, at), figure: false });
    pieces.push({ text: figure, figure: true });
    from = at + figure.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), figure: false });
  return pieces;
}

/** Whether every figure stands in the sentence as a whole token. */
export function hasFigures(text: string, figures: readonly string[]): boolean {
  return figures.every((figure) => findFigure(text, figure, 0) !== -1);
}
