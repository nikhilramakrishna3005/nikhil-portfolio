/**
 * Whether the bar may be seen, on a page that opens with the hero. The bar, in both its shapes, and
 * the cord and the charm with it, stay out of sight for as long as any of the hero is on screen.
 * Nothing here touches the page.
 */

import { restart, travelled, type BarState, type Travel } from "./travel.ts";

/**
 * The bar may be seen once the hero's bottom edge is a bar's height above the top of the screen.
 * `heroBottom` is that edge in pixels from the top of the screen, negative once it has left, and
 * `bar` is the bar's height opened out. A page with no hero has its bottom edge at -Infinity, and
 * the bar is free from the start.
 */
export function barFree(heroBottom: number, bar: number): boolean {
  return heroBottom <= -bar;
}

/**
 * The most of the bar that may show, from 0 to 1, while the page is on its way back to the hero.
 * It is all there while the bar is free, and all gone by the time the hero's bottom edge reaches
 * the top of the screen, however fast the page is moving. So a fade that takes time can never be
 * seen over the hero.
 */
export function barCap(heroBottom: number, bar: number): number {
  if (bar <= 0) return heroBottom <= 0 ? 1 : 0;
  return Math.max(0, Math.min(1, -heroBottom / bar));
}

/**
 * The page has moved to `y`, where the hero's bottom edge is `heroBottom` pixels from the top of
 * the screen. While the bar may not be seen, the scroll counts for nothing: the count starts again
 * from `y`, and the bar is told nothing. Once it may, the count starts from where on the page it
 * became free, so what was scrolled inside the hero never opens the bar out or draws it in, not
 * even as part of one long jump. From there on this is `travelled`.
 */
export function followed(was: Travel, y: number, heroBottom: number, bar: number): { travel: Travel; to?: BarState } {
  if (!barFree(heroBottom, bar)) return { travel: restart(y) };
  const edge = y + heroBottom + bar;
  return travelled(was.last < edge ? restart(edge) : was, y);
}
