/** How far a card may lean toward the pointer, in degrees. */
export const MAX_TILT = 4;

export type Tilt = { rotateX: number; rotateY: number };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How a card leans so that it faces a pointer at (x, y), given the card's box on the screen.
 * Level under the middle of the card, `max` degrees at an edge, and never more than that.
 */
export function tilt(x: number, y: number, box: { left: number; top: number; width: number; height: number }, max = MAX_TILT): Tilt {
  if (box.width <= 0 || box.height <= 0) return { rotateX: 0, rotateY: 0 };
  const across = clamp((x - box.left) / box.width) - 0.5;
  const down = clamp((y - box.top) / box.height) - 0.5;
  // A positive rotateY turns the face to the right, a positive rotateX turns it up.
  return { rotateX: -down * 2 * max, rotateY: across * 2 * max };
}
