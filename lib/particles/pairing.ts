import { hash, HEAD, INK, type Shape } from "./shape.ts";

/*
 * Every point of the first image goes to one point of the second. Which one is decided here, so the
 * change reads as a figure rearranging itself and never as a cloud:
 *
 * - The first image may hold more points than the second: the portrait is a fine halftone, the desk
 *   scene a looser stipple. Then as many of its points as the second image has carry the change,
 *   chosen evenly from each group, and from the points that can be seen before those that cannot.
 *   Every other point follows the carrier next to it and fades out on the way, so the picture thins
 *   evenly as it goes and nothing is left behind.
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
  // In a portrait without glasses, the lenses of the second image are made from the face.
  face: ["face", "lenses", "hands", "body", "keyboard", "desk"],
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
  /** For each point of the first image, the point of the second it goes to. */
  order: Uint32Array;
  /**
   * For each point of the first image: when it sets off, when it lands, and, if it leaves the head for
   * somewhere else, when it goes out of sight. That last is 0 for a point that is always seen.
   */
  stage: Float32Array;
  /**
   * For each point of the first image, 1 if it becomes that point of the second and 0 if it only
   * follows a neighbour there and is gone when it arrives. All 1 when both images are the same size.
   */
  carries: Uint8Array;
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

/**
 * Which points of the first image carry the change, when it holds more points than the second: as
 * many as the second has. Each group of the second is made from the group of the first that asks
 * for it first in FLOW, so a group carries exactly what it is going to make.
 */
function pickCarriers(from: Shape, to: Shape, groups: string[]): Uint8Array {
  const has = groups.map(() => 0);
  const pool = groups.map(() => 0);
  for (let i = 0; i < from.count; i++) has[from.group[i]]++;
  for (let i = 0; i < to.count; i++) pool[to.group[i]]++;

  // How many points each group of the first image is to make.
  const makes = groups.map(() => 0);
  let unclaimed = 0;
  const turns = [...TURNS.map((name) => groups.indexOf(name)), ...groups.map((_, index) => index)];
  groups.forEach((name, target) => {
    let maker = -1;
    let rank = Infinity;
    for (const source of turns) {
      if (source < 0 || has[source] === 0) continue;
      const wish = (FLOW[groups[source]] ?? []).indexOf(name);
      if (wish >= 0 && wish < rank) {
        rank = wish;
        maker = source;
      }
    }
    if (maker < 0) unclaimed += pool[target];
    else makes[maker] += pool[target];
  });
  // No group can carry more than it has. What is over, and what nobody asked for, goes to those with points to spare.
  makes.forEach((wanted, group) => {
    unclaimed += Math.max(wanted - has[group], 0);
    makes[group] = Math.min(wanted, has[group]);
  });
  for (const group of turns) {
    if (group < 0 || unclaimed === 0) continue;
    const more = Math.min(has[group] - makes[group], unclaimed);
    makes[group] += more;
    unclaimed -= more;
  }

  // In each group: points seen on the dark theme first, then the rest, each taken evenly along the file.
  // The file follows a curve that fills the picture, so every k-th point is an even spread.
  const members: number[][] = groups.map(() => []);
  for (let i = 0; i < from.count; i++) members[from.group[i]].push(i);
  const carries = new Uint8Array(from.count);
  members.forEach((points, group) => {
    let left = makes[group];
    for (const part of [points.filter((i) => from.look[i * 4 + 2] > 0), points.filter((i) => from.look[i * 4 + 2] <= 0)]) {
      const take = Math.min(left, part.length);
      for (let k = 0; k < take; k++) carries[part[Math.floor(((k + 0.5) * part.length) / take)]] = 1;
      left -= take;
    }
  });
  return carries;
}

export function pairPoints(from: Shape, to: Shape, groups: string[]): Pairing {
  if (from.count < to.count) throw new Error("The first image needs at least as many points as the second");
  const count = from.count;
  const carries = from.count === to.count ? new Uint8Array(count).fill(1) : pickCarriers(from, to, groups);
  const sources: number[][] = groups.map(() => []);
  const pools: number[][] = groups.map(() => []);
  for (let i = 0; i < count; i++) if (carries[i]) sources[from.group[i]].push(i);
  for (let i = 0; i < to.count; i++) pools[to.group[i]].push(i);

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
  for (let i = 0; i < to.count; i++) {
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

  // Every other point goes where the nearer of the two carriers beside it in the file goes, at the same
  // time. Neighbours in the file are neighbours in the picture, group by group.
  const follow = (point: number, carrier: number) => {
    order[point] = order[carrier];
    for (let k = 0; k < 3; k++) stage[point * 3 + k] = stage[carrier * 3 + k];
  };
  const away = (a: number, b: number) =>
    Math.hypot((from.position[a * 3] - from.position[b * 3]) * from.aspect, from.position[a * 3 + 1] - from.position[b * 3 + 1]);
  const waiting: number[][] = groups.map(() => []);
  const last = groups.map(() => -1);
  for (let i = 0; i < count; i++) {
    const group = from.group[i];
    if (!carries[i]) {
      waiting[group].push(i);
      continue;
    }
    for (const point of waiting[group]) follow(point, last[group] >= 0 && away(point, last[group]) < away(point, i) ? last[group] : i);
    waiting[group] = [];
    last[group] = i;
  }
  // Points after the last carrier of their group follow it. A group with no carrier of its own follows the first there is.
  const anyone = carries.indexOf(1);
  waiting.forEach((points, group) => {
    for (const point of points) follow(point, last[group] >= 0 ? last[group] : anyone);
  });

  return { order, stage, carries };
}

/**
 * The second image with one point for every point of the first, in the order of the first, and their
 * timing added. A point that only follows has the place and size of the point it follows and no
 * strength on either theme, so it fades out on its way and is not there when it lands.
 */
export function arrange(shape: Shape, { order, stage, carries }: Pairing): Shape {
  const pick = <T extends Float32Array | Uint8Array>(source: T, width: number): T => {
    const out = new (source.constructor as new (length: number) => T)(order.length * width);
    for (let i = 0; i < order.length; i++) {
      for (let k = 0; k < width; k++) out[i * width + k] = source[order[i] * width + k];
    }
    return out;
  };
  const look = pick(shape.look, 4);
  const kind = pick(shape.kind, 3);
  const life = shape.life && pick(shape.life, 3);
  for (let i = 0; i < order.length; i++) {
    if (carries[i]) continue;
    look[i * 4 + 2] = 0;
    look[i * 4 + 3] = 0;
    kind[i * 3] = INK;
    life?.fill(0, i * 3, i * 3 + 3);
  }
  return {
    ...shape,
    count: order.length,
    position: pick(shape.position, 3),
    look,
    kind,
    group: pick(shape.group, 1),
    life,
    stage,
  };
}
