import { hash, HEAD, type Shape } from "./shape";

/*
 * Two images hold the same number of points, and every point of the first becomes one point of the
 * second. Which one is decided here, so the change reads as a figure rearranging itself and never
 * as a cloud:
 *
 * - Each group of the first image feeds the groups it is most like in the second: lenses stay
 *   lenses, face stays face and then becomes hands, hair becomes hair and then the furniture.
 * - Where a group feeds several, its points are dealt out evenly, so it thins all over at once.
 * - Inside each pair of groups, points keep their order across and down. A face stays a face.
 * - The shader first shrinks the whole first image onto the head of the second, as one picture. Then
 *   the head turns where it is, all at once and quickly, since a face halfway between two views is
 *   no face. Hands, body and furniture follow, each from the top down.
 * - Points of the head that are bound elsewhere go out of sight during the turn and come back on
 *   their way in, so the new head is never seen through what is left of the old one.
 */

/** Where the points of each group go, most wanted first. Anything left over goes wherever there is room. */
const FLOW: Record<string, string[]> = {
  lenses: ["lenses", "face"],
  body: ["body"],
  face: ["face", "hands", "body", "keyboard", "desk"],
  hair: ["hair", "chair", "monitor", "phone", "desk"],
};
/** Groups choose in this order. Lenses first, so they keep the skin behind the glass. Cloth next, so it keeps the chest. */
const TURNS = ["lenses", "body", "face", "hair"];

/** The first image has landed on the head of the second by this time, and the head turns at once. */
const TURN = 0.3;
/**
 * When the points bound for each group set off and when they land, as 0..1 of the time the second image
 * takes to form: [first off, last off, first down, last down]. Inside a group the top goes first.
 * Nothing sets off before the turn. The head takes 0.03 over it, which is some 30 pixels of scrolling.
 */
const TIMES: Record<string, [number, number, number, number]> = {
  lenses: [TURN, TURN + 0.003, TURN + 0.03, TURN + 0.033],
  face: [TURN, TURN + 0.003, TURN + 0.03, TURN + 0.033],
  hair: [TURN, TURN + 0.003, TURN + 0.03, TURN + 0.033],
  hands: [0.32, 0.36, 0.42, 0.5],
  body: [TURN, 0.44, 0.4, 0.74],
  keyboard: [0.38, 0.44, 0.52, 0.62],
  chair: [0.34, 0.5, 0.52, 0.86],
  desk: [0.38, 0.54, 0.58, 0.92],
  phone: [0.46, 0.5, 0.68, 0.8],
  monitor: [0.42, 0.56, 0.64, 1.0],
};
const OTHER_TIMES: [number, number, number, number] = [0.4, 0.56, 0.6, 1.0];
/**
 * Each point is this much early or late at most, so a group does not move as one hard edge, and never
 * by more than this share of the time it is on its way.
 */
const LOOSENESS = 0.02;
const LOOSE_SHARE = 0.15;

export type Pairing = {
  /** For each point of the first image, the point of the second it becomes. */
  order: Uint32Array;
  /**
   * For each point of the first image: when it sets off, when it lands, and, if it leaves the head for
   * somewhere else, when it goes out of sight. That last is 0 for a point that is always seen.
   */
  stage: Float32Array;
};

/** The points in rows from the top, each row from the left. Two sets of one size ordered this way line up. */
function inRows(points: number[], position: Float32Array): number[] {
  const down = points.slice().sort((a, b) => position[a * 3 + 1] - position[b * 3 + 1]);
  const rows = Math.max(1, Math.round(Math.sqrt(down.length)));
  const out: number[] = [];
  for (let row = 0; row < rows; row++) {
    const from = Math.floor((row * down.length) / rows);
    const to = Math.floor(((row + 1) * down.length) / rows);
    out.push(...down.slice(from, to).sort((a, b) => position[a * 3] - position[b * 3]));
  }
  return out;
}

export function pairPoints(from: Shape, to: Shape, groups: string[]): Pairing {
  if (from.count !== to.count) throw new Error("Both images need the same number of points");
  const count = from.count;
  const sources: number[][] = groups.map(() => []);
  const pools: number[][] = groups.map(() => []);
  for (let i = 0; i < count; i++) {
    sources[from.group[i]].push(i);
    pools[to.group[i]].push(i);
  }

  // A group that is shared out is taken from the front. The face goes eyes first, the body top first.
  const [lensX, lensY, lensWide, lensHigh] = to.lenses;
  const fromLenses = (i: number) =>
    Math.hypot(
      Math.max(Math.abs(to.position[i * 3] - lensX) - lensWide, 0) * to.aspect,
      Math.max(Math.abs(to.position[i * 3 + 1] - lensY) - lensHigh, 0),
    );
  pools[groups.indexOf("face")]?.sort((a, b) => fromLenses(a) - fromLenses(b));
  pools[groups.indexOf("body")]?.sort((a, b) => to.position[a * 3 + 1] - to.position[b * 3 + 1]);

  // How far down its group each point of the second image sits, 0..1.
  const span = groups.map(() => [1, 0]);
  for (let i = 0; i < count; i++) {
    const y = to.position[i * 3 + 1];
    const range = span[to.group[i]];
    range[0] = Math.min(range[0], y);
    range[1] = Math.max(range[1], y);
  }

  const order = new Uint32Array(count);
  const stage = new Float32Array(count * 3);
  const turns = [...TURNS.map((name) => groups.indexOf(name)), ...groups.map((_, index) => index)];
  const served = new Set<number>();

  for (const source of turns) {
    if (source < 0 || served.has(source)) continue;
    served.add(source);
    const points = sources[source];
    if (points.length === 0) continue;
    const fromHead = HEAD.includes(groups[source]);

    // What this group gets: its wishes in order, then whatever is left anywhere.
    const wishes = [...(FLOW[groups[source]] ?? []).map((name) => groups.indexOf(name)), ...groups.map((_, i) => i)];
    const shares: number[][] = [];
    let wanted = points.length;
    for (const target of wishes) {
      if (wanted === 0) break;
      if (target < 0 || pools[target].length === 0) continue;
      const share = pools[target].splice(0, wanted);
      shares.push(share);
      wanted -= share.length;
    }

    // Deal the group's points out among those shares evenly, so each share is spread over all of it.
    const hands: number[][] = shares.map(() => []);
    points.forEach((point, dealt) => {
      let next = 0;
      let behind = -Infinity;
      shares.forEach((share, index) => {
        const gap = ((dealt + 1) * share.length) / points.length - hands[index].length;
        if (hands[index].length < share.length && gap > behind) {
          behind = gap;
          next = index;
        }
      });
      hands[next].push(point);
    });

    shares.forEach((share, index) => {
      const here = inRows(hands[index], from.position);
      const there = inRows(share, to.position);
      here.forEach((point, k) => {
        const target = there[k];
        const group = to.group[target];
        const [top, bottom] = span[group];
        const down = bottom > top ? (to.position[target * 3 + 1] - top) / (bottom - top) : 0;
        const [firstOff, lastOff, firstDown, lastDown] = TIMES[groups[group]] ?? OTHER_TIMES;
        const leaves = firstOff + (lastOff - firstOff) * down;
        const lands = firstDown + (lastDown - firstDown) * down;
        const loose = (hash(point, 11) - 0.5) * 2 * Math.min(LOOSENESS, LOOSE_SHARE * (lands - leaves));
        order[point] = target;
        stage[point * 3] = leaves + loose;
        stage[point * 3 + 1] = lands + loose;
        stage[point * 3 + 2] = fromHead && !HEAD.includes(groups[group]) ? TURN : 0;
      });
    });
  }

  return { order, stage };
}

/** The second image with its points put in the order of the first, and their timing added. */
export function arrange(shape: Shape, { order, stage }: Pairing): Shape {
  const pick = <T extends Float32Array | Uint8Array>(source: T, width: number): T => {
    const out = new (source.constructor as new (length: number) => T)(order.length * width);
    for (let i = 0; i < order.length; i++) {
      for (let k = 0; k < width; k++) out[i * width + k] = source[order[i] * width + k];
    }
    return out;
  };
  return {
    ...shape,
    position: pick(shape.position, 3),
    look: pick(shape.look, 4),
    kind: pick(shape.kind, 3),
    group: pick(shape.group, 1),
    life: shape.life && pick(shape.life, 3),
    stage,
  };
}
