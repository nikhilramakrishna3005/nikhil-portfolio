import { hash, type Levels, type Shape } from "./shape";

/*
 * What makes the desk scene look lived in. The monitor has its back to us, so the screen shows only
 * as light on whoever sits at it, and the hands move a little, as if typing. Both are worked out
 * from the groups in the point file, so nothing here knows where anything is in the photo.
 */

/**
 * The order the eye should take him in: face, hands, the rim of his hair, his clothes, the furniture.
 * As stored, his white sneakers are the brightest thing in the picture and his clothes outshine his
 * hair, so the clothes come down by a third, the sneakers to the level of the trousers above them, and
 * the hands a little, while the lit edge of the hair comes up. Red is left to the glow on the floor.
 */
export const deskLevels: Levels = {
  plain: true,
  groups: { hands: 0.78, body: 0.7 },
  foot: { group: "body", from: 0.835, to: 0.875, share: 0.36 },
  rim: { group: "hair", from: 0.4, to: 0.52, lift: 0.22 },
  furniture: 0.66,
};

/** Groups the screen lights, and how much of the light each takes. */
const LIT: Record<string, number> = { face: 1, hands: 0.85 };
/** The light has lost half its strength this far from the screen, as a share of the image height. */
const LIGHT_REACH = 0.32;
/** Groups that move with the typing, and by how much against the fingertips. */
const TYPING: Record<string, number> = { hands: 1, keyboard: 0.35 };
/** Fingers across both hands. Each has its own rhythm. */
const FINGERS = 9;
/** Keys only move this near the hands, as a share of the image height. */
const KEY_REACH = 0.03;

type Box = { left: number; top: number; right: number; bottom: number; count: number };

function boxOf(shape: Shape, group: number): Box {
  const box = { left: 1, top: 1, right: 0, bottom: 0, count: 0 };
  for (let i = 0; i < shape.count; i++) {
    if (shape.group[i] !== group) continue;
    box.left = Math.min(box.left, shape.position[i * 3]);
    box.right = Math.max(box.right, shape.position[i * 3]);
    box.top = Math.min(box.top, shape.position[i * 3 + 1]);
    box.bottom = Math.max(box.bottom, shape.position[i * 3 + 1]);
    box.count++;
  }
  return box;
}

const share = (value: number, low: number, high: number) =>
  high > low ? Math.min(Math.max((value - low) / (high - low), 0), 1) : 0;

/**
 * Per point: how much of the screen's light it catches, how far it moves with the typing, and where it
 * falls in that rhythm. All 0..1, and all zero for an image with no monitor or no hands.
 */
export function sceneLife(shape: Shape, groups: string[]): Float32Array {
  const life = new Float32Array(shape.count * 3);
  const boxes = groups.map((_, group) => boxOf(shape, group));
  const monitor = boxes[groups.indexOf("monitor")];
  const hands = boxes[groups.indexOf("hands")];
  const face = boxes[groups.indexOf("face")];

  // The screen is on the side of the monitor that faces him.
  const lit = monitor?.count && face?.count;
  const onRight = lit ? (monitor.left + monitor.right) / 2 > (face.left + face.right) / 2 : true;
  const screenX = lit ? (onRight ? monitor.left : monitor.right) : 0;
  const screenY = lit ? (monitor.top + monitor.bottom) / 2 : 0;

  for (let i = 0; i < shape.count; i++) {
    const x = shape.position[i * 3];
    const y = shape.position[i * 3 + 1];
    const name = groups[shape.group[i]];
    const box = boxes[shape.group[i]];

    if (lit && LIT[name]) {
      const away = Math.hypot((x - screenX) * shape.aspect, y - screenY) / LIGHT_REACH;
      // The side of each thing that is turned to the screen takes most of it.
      const turned = share(x, box.left, box.right);
      const facing = 0.25 + 0.75 * (onRight ? turned : 1 - turned);
      life[i * 3] = Math.min((LIT[name] * facing * 1.6) / (1 + away * away), 1);
    }

    if (hands?.count && TYPING[name]) {
      // Fingertips are the far, low end of the hands. Keys only move right under them.
      const along = share(x, hands.left, hands.right);
      const tip = share(y, hands.top, hands.bottom);
      const reach =
        name === "hands"
          ? 0.3 + 0.7 * tip
          : 1 - share(Math.max(hands.left - x, x - hands.right, hands.top - y, y - hands.bottom, 0), 0, KEY_REACH);
      const finger = Math.min(Math.floor(along * FINGERS), FINGERS - 1);
      life[i * 3 + 1] = TYPING[name] * reach;
      life[i * 3 + 2] = hash(finger, 5);
    }
  }
  return life;
}
