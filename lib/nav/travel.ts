/**
 * Which way the page has been scrolled, and how far, since it last turned round. The bar opens out
 * after enough of a scroll down and draws in after enough of a scroll up. Nothing here touches the page.
 */

/** The bar's two shapes: the full-width bar, and the small capsule. */
export type BarState = "expanded" | "compact";

/** Pixels scrolled down, in one go, before the bar opens out. */
export const DOWN = 36;
/** Pixels scrolled up, in one go, before the bar draws in. */
export const UP = 44;

/** Where the page was last seen, and how far it has gone in one direction since: down is positive. */
export type Travel = { last: number; sum: number };

/** A scroll position kept inside the page, so a rubber-band past either end counts for nothing. */
export function inPage(y: number, limit: number): number {
  return Math.max(0, Math.min(y, Math.max(0, limit)));
}

/** A fresh start from `y`: nothing counted yet. */
export function restart(y: number): Travel {
  return { last: y, sum: 0 };
}

/**
 * The page has moved to `y`. Returns the travel from here on, and the shape the bar should take if
 * the scroll has gone far enough one way: `DOWN` pixels down opens it out, `UP` pixels up draws it
 * in. Turning round starts the count again, and so does reaching either mark. A scroll that stops
 * short of the mark changes nothing.
 */
export function travelled(was: Travel, y: number): { travel: Travel; to?: BarState } {
  const step = y - was.last;
  if (step === 0) return { travel: was };
  const turned = Math.sign(step) !== Math.sign(was.sum);
  const sum = (turned ? 0 : was.sum) + step;
  if (sum >= DOWN) return { travel: restart(y), to: "expanded" };
  if (sum <= -UP) return { travel: restart(y), to: "compact" };
  return { travel: { last: y, sum } };
}
