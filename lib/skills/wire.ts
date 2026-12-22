/**
 * The shape of one wire of the proof map: from a chip in the row above the grid down to a skill's
 * card. It leaves the chip downwards, swings over to the gap beside the card's column, runs down
 * that gap and turns into the card's side. So a wire never crosses a card, and wires to cards in
 * one column share a trunk. All lengths are px in the overlay's own box.
 */

export type Box = { left: number; top: number; width: number; height: number };

/** The end a wire is drawn from: the chip, for a project or job in focus, or the card, for a skill. */
export type From = "proof" | "skill";

/** How far beside a card its trunk runs, and the radius of the turn into the card. */
export const REACH = 12;

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The path of a wire, as the `d` of an SVG path.
 * `lane` is the height where the trunks begin: the top of the grid, under the row of chips.
 */
export function wirePath(chip: Box, card: Box, lane: number, from: From, reach = REACH): string {
  // Out of the middle of the chip's lower edge.
  const startX = round(chip.left + chip.width / 2);
  const startY = round(chip.top + chip.height);
  // Into the middle of the card's side.
  const endX = round(card.left);
  const endY = round(card.top + card.height / 2);
  const trunk = round(card.left - reach);
  // The trunk begins at the lane, or at the chip where the lane lies above it.
  const top = round(Math.max(lane, startY));
  // It ends where the turn into the card begins. A card too close under the lane leaves no trunk.
  const turn = round(Math.max(endY - reach, top));
  const drop = top - startY;
  // Both ends of the swing are upright, so it leaves the chip and joins the trunk without a kink.
  const first = round(startY + drop * 0.85);
  const second = round(top - drop * 0.85);

  if (from === "proof") {
    return `M${startX} ${startY}C${startX} ${first} ${trunk} ${second} ${trunk} ${top}L${trunk} ${turn}Q${trunk} ${endY} ${endX} ${endY}`;
  }
  return `M${endX} ${endY}Q${trunk} ${endY} ${trunk} ${turn}L${trunk} ${top}C${trunk} ${second} ${startX} ${first} ${startX} ${startY}`;
}
