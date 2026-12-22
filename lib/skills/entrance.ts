/**
 * When each part of the Skills section comes in, in seconds after the section is first seen.
 * The chips lead, the headings rise from left to right, the cards follow as a wave from the top
 * left, each card's icon a moment after its card, and a line sweeps the grid once all are in.
 */

/** Between one heading and the next. */
export const HEADING_STEP = 0.08;
/** Between one card and the next of the wave. */
export const CARD_STEP = 0.04;
/** How long a heading or a card takes to arrive. */
export const ARRIVE = 0.5;
/** How long an icon takes to draw or to come into focus. */
export const ICON = 0.7;
/** How long the line takes to cross the grid. */
export const SWEEP = 1;

const CHIP_STEP = 0.05;
const HEADINGS_AT = 0.1;
const CARDS_AT = 0.3;
const ICON_AFTER = 0.15;

export const chipDelay = (index: number) => index * CHIP_STEP;
export const headingDelay = (group: number) => HEADINGS_AT + group * HEADING_STEP;
/** A card's place in the wave is its column plus its row. */
export const cardDelay = (group: number, row: number) => CARDS_AT + (group + row) * CARD_STEP;
export const iconDelay = (group: number, row: number) => cardDelay(group, row) + ICON_AFTER;

/** The line starts once the last card has arrived. `cards` is every card as [group, row]. */
export function sweepDelay(cards: [number, number][]): number {
  const last = cards.reduce((latest, [group, row]) => Math.max(latest, cardDelay(group, row)), CARDS_AT);
  return last + ARRIVE;
}
