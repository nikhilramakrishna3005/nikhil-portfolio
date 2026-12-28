import { hash, type Levels, type Shape } from "./shape.ts";

/*
 * What makes the desk scene look lived in. The monitor has its back to us, so its screen shows only
 * as the light it throws: on the edge of the monitor that faces him, and on whatever of him faces
 * it. And his hands move a little, as if typing. All of it is worked out from the groups in the
 * point file, so nothing here knows where anything is in the photo.
 *
 * scripts/build_particles.py works out the same light for the still images (screen_light there).
 * A change to the numbers or the steps here belongs there too.
 */

/**
 * The order the eye should take him in: face, hands, the rim of his hair, his clothes, the furniture.
 * As stored, his white sneakers are the brightest thing in the picture and his clothes outshine his
 * hair, so the clothes come down by a third, the sneakers to the level of the trousers above them, and
 * the hands a little, while the lit edge of the hair comes up.
 */
export const deskLevels: Levels = {
  groups: { hands: 0.78, body: 0.7 },
  foot: { group: "body", from: 0.835, to: 0.875, share: 0.36 },
  rim: { group: "hair", from: 0.4, to: 0.52, lift: 0.22 },
  furniture: 0.66,
};

/**
 * What the screen lights. `share` is the most of the light a group takes, and `floor` the part of
 * that which reaches all of it, however it is turned. The rest only reaches what faces the screen:
 * light that has to pass through him is lost, all but 1/e of it after `soak` of him. `rim` is how
 * strong the thin line of light is along the group's edge that faces the screen. His face is turned
 * to the screen, so all of it is lit a little. His clothes only catch it on their near side, so
 * his back stays as it was.
 */
const LIT: Record<string, { share: number; floor: number; soak: number; rim: number }> = {
  face: { share: 0.85, floor: 0.4, soak: 0.06, rim: 0.5 },
  lenses: { share: 0.8, floor: 0.6, soak: 0.06, rim: 0 },
  hands: { share: 0.7, floor: 0.4, soak: 0.05, rim: 0.6 },
  keyboard: { share: 0.7, floor: 0.4, soak: 0.05, rim: 0 },
  body: { share: 0.8, floor: 0, soak: 0.07, rim: 1 },
  hair: { share: 0.35, floor: 0, soak: 0.012, rim: 0.6 },
};
/** What stands in the light's way: him, and the desk, which keeps it off his legs. */
const SOLID = ["face", "hair", "lenses", "hands", "body", "desk"];
/** All lengths below are shares of the image height. The light has lost half its strength this far from the screen. */
const LIGHT_REACH = 0.32;
/** The picture is cut into cells this size to tell what is solid. A cell next to a solid one counts as solid too. */
const CELL = 1 / 256;
/** So much solid on the way to the screen is a point's own surface, and does not count. */
const SKIN = 2 * CELL;
/** The light is followed no further into him than this. Past it nothing is left of it. */
const DEEPEST = 0.3;
/** The rim is this deep: the line of light along an edge that faces the screen. */
const RIM_DEPTH = 0.006;
/** The screen is the monitor's own points this near its edge on his side, as a share of the image width. */
const SCREEN_EDGE = 0.03;
/** The ends of that edge are found in its top and bottom parts, this share of its height each. */
const SCREEN_ENDS = 0.15;
/** The monitor's points this near the screen glow with it, as a line of light down its edge. */
const SCREEN_LINE = 0.006;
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

/** The lit edge of the monitor: its two ends, x then y, 0..1 of the image. */
export type Screen = [number, number, number, number];

/**
 * Where the screen is: the edge of the monitor on the side of his face, from its top to its bottom.
 * The monitor's stand reaches lower than its screen but lies further from him, so it is not taken
 * for part of the edge. Null for an image with no monitor or no face.
 */
export function findScreen(shape: Shape, groups: string[]): Screen | null {
  const monitor = groups.indexOf("monitor");
  const box = boxOf(shape, monitor);
  const face = boxOf(shape, groups.indexOf("face"));
  if (monitor < 0 || !box.count || !face.count) return null;
  // Seen from the monitor he is on this side: -1 if he is to its left.
  const side = (box.left + box.right) / 2 > (face.left + face.right) / 2 ? -1 : 1;
  const nearest = side < 0 ? box.left : box.right;
  const onEdge = (i: number) => shape.group[i] === monitor && (shape.position[i * 3] - nearest) * -side <= SCREEN_EDGE;

  let top = 1;
  let bottom = 0;
  for (let i = 0; i < shape.count; i++) {
    if (!onEdge(i)) continue;
    top = Math.min(top, shape.position[i * 3 + 1]);
    bottom = Math.max(bottom, shape.position[i * 3 + 1]);
  }
  const ends = SCREEN_ENDS * (bottom - top);
  // The point nearest to him in each end of the edge.
  let above = -Infinity;
  let below = -Infinity;
  for (let i = 0; i < shape.count; i++) {
    if (!onEdge(i)) continue;
    const toward = shape.position[i * 3] * side;
    if (shape.position[i * 3 + 1] <= top + ends) above = Math.max(above, toward);
    if (shape.position[i * 3 + 1] >= bottom - ends) below = Math.max(below, toward);
  }
  return [above * side, top, below * side, bottom];
}

/**
 * Per point: how much of the screen's light it catches, how far it moves with the typing, where it
 * falls in that rhythm, and how much of the light's rim it is. All 0..1, and all zero for an image
 * with no monitor or no hands.
 */
export function sceneLife(shape: Shape, groups: string[]): Float32Array {
  const life = new Float32Array(shape.count * 4);
  const hands = boxOf(shape, groups.indexOf("hands"));
  const screen = findScreen(shape, groups);
  const { aspect } = shape;

  // What is solid, as a grid over the picture. Lengths across are in image heights, like those down.
  const cols = Math.ceil(aspect / CELL);
  const rows = Math.ceil(1 / CELL);
  const solid = new Uint8Array(cols * rows);
  const blocks = groups.map((name) => SOLID.includes(name));
  for (let i = 0; i < shape.count; i++) {
    if (!blocks[shape.group[i]]) continue;
    const col = Math.min(Math.floor((shape.position[i * 3] * aspect) / CELL), cols - 1);
    const row = Math.min(Math.floor(shape.position[i * 3 + 1] / CELL), rows - 1);
    for (let r = Math.max(row - 1, 0); r <= Math.min(row + 1, rows - 1); r++) {
      for (let c = Math.max(col - 1, 0); c <= Math.min(col + 1, cols - 1); c++) solid[r * cols + c] = 1;
    }
  }
  /** How much solid lies on the straight way from one place to another, both in image heights, the start's own surface left out. */
  const through = (x: number, y: number, toX: number, toY: number): number => {
    const far = Math.hypot(toX - x, toY - y);
    const steps = Math.floor(Math.min(far, DEEPEST) / CELL);
    let met = 0;
    for (let k = 0; k < steps; k++) {
      const at = ((k + 0.5) * CELL) / far;
      const col = Math.min(Math.max(Math.floor((x + (toX - x) * at) / CELL), 0), cols - 1);
      const row = Math.min(Math.max(Math.floor((y + (toY - y) * at) / CELL), 0), rows - 1);
      met += solid[row * cols + col];
    }
    return Math.max(met * CELL - SKIN, 0);
  };

  const monitor = groups.indexOf("monitor");
  for (let i = 0; i < shape.count; i++) {
    const x = shape.position[i * 3];
    const y = shape.position[i * 3 + 1];
    const name = groups[shape.group[i]];
    const lit = LIT[name];

    if (screen && (lit || shape.group[i] === monitor)) {
      // The nearest place on the screen's edge, in image heights.
      const [ax, ay, bx, by] = [screen[0] * aspect, screen[1], screen[2] * aspect, screen[3]];
      const px = x * aspect;
      const along = share((px - ax) * (bx - ax) + (y - ay) * (by - ay), 0, (bx - ax) ** 2 + (by - ay) ** 2);
      const toX = ax + (bx - ax) * along;
      const toY = ay + (by - ay) * along;
      const away = Math.hypot(toX - px, toY - y);
      if (lit) {
        const fall = 1 / (1 + (away / LIGHT_REACH) ** 2);
        const inside = through(px, y, toX, toY);
        life[i * 4] = lit.share * fall * (lit.floor + (1 - lit.floor) * Math.exp(-inside / lit.soak));
        life[i * 4 + 3] = lit.rim * fall * Math.exp(-inside / RIM_DEPTH);
      } else {
        // The edge of the monitor itself.
        const line = Math.exp(-((away / SCREEN_LINE) ** 2));
        life[i * 4] = line;
        life[i * 4 + 3] = line;
      }
    }

    if (hands.count && TYPING[name]) {
      // Fingertips are the far, low end of the hands. Keys only move right under them.
      const along = share(x, hands.left, hands.right);
      const tip = share(y, hands.top, hands.bottom);
      const reach =
        name === "hands"
          ? 0.3 + 0.7 * tip
          : 1 - share(Math.max(hands.left - x, x - hands.right, hands.top - y, y - hands.bottom, 0), 0, KEY_REACH);
      const finger = Math.min(Math.floor(along * FINGERS), FINGERS - 1);
      life[i * 4 + 1] = TYPING[name] * reach;
      life[i * 4 + 2] = hash(finger, 5);
    }
  }
  return life;
}
