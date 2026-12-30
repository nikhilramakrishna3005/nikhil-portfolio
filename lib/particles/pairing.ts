import { hash, HEAD, type Shape } from "./shape.ts";

/*
 * The hero's portrait is a grid of squares. As the page scrolls each square becomes a round dot and
 * goes to one point of the desk scene. Which one is decided here, so the change reads as a figure
 * rearranging itself and never as a cloud:
 *
 * - The squares of his face go to the skin of the head at the desk, lenses and all, the squares of
 *   his hair to the hair there, and the rest, his collar, to his body, his hands and the furniture,
 *   each kind of thing getting its share.
 * - A share is taken evenly from all over what it is taken from, and inside each pairing squares
 *   and points keep their order across and down. A face stays a face.
 * - The scene holds many more points than the picture has squares. Every other point of it starts
 *   where the square that lands nearest to it starts, unseen, and comes into sight on its way to
 *   its own place. So the dots multiply as they flow in, and nothing appears out of nowhere.
 * - The shader first shrinks the whole picture onto the head of the scene, as one picture. Then the
 *   head forms where it is, from the eyes outward and quickly, since a face halfway between two
 *   views is no face. Hands, body and furniture follow, each from the top down.
 * - The scene may hold fill that only the light theme shows: more points for his hair and for his
 *   trousers, in groups of their own. No square goes to one, so the squares go where they would
 *   without it. A fill point starts where the points of what it fills do, and comes in when they do.
 */

/** The picture as a grid: which cells are filled, and at which level. portrait/pixels.ts reads it from the file. */
export type Squares = {
  count: number;
  cols: number;
  rows: number;
  col: Uint16Array;
  row: Uint16Array;
  /** 2 is his face. 1 is the edges: the outline of his hair and face, and his collar. */
  level: Uint8Array;
};

/** The parts of the picture, by where their squares go. */
export const FACE = 0;
export const HAIR = 1;
export const REST = 2;

/** The groups of the scene that take the face's squares, the hair's, and the rest's. */
const SKIN = ["face", "lenses"];
const HAIRS = ["hair"];

/** The picture has landed on the head of the scene by this time, and the head forms at once. */
const TURN = 0.3;
/**
 * The head forms from the eyes outward: first the skin, then the hair around it. The last points of
 * each set off this much after its first, and each point takes this long. A point is on its way
 * for much less time than the change takes to cross his face, so it crosses as a front: inside it
 * he is at the desk already, outside it he is still the picture, and at no time is all of his face
 * on the move. The whole head takes some 100 pixels of scrolling.
 */
const FACE_SPREAD = 0.05;
const FACE_TAKES = 0.025;
const HAIR_WAITS = 0.03;
const HAIR_SPREAD = 0.04;
const HAIR_TAKES = 0.03;
/**
 * When the points of each other group set off and when they land, as 0..1 of the time the scene
 * takes to form: [first off, last off, first down, last down]. Inside a group the top goes first.
 * Nothing sets off before the turn. All of it sets off soon after: the squares of his collar are
 * dealt out among these groups, and one that waited for the monitor's turn would sit on his chest
 * until then. What differs is how long each is on its way, so the things land in order.
 */
const TIMES: Record<string, [number, number, number, number]> = {
  hands: [0.31, 0.34, 0.42, 0.5],
  body: [TURN, 0.38, 0.4, 0.74],
  keyboard: [0.32, 0.36, 0.52, 0.62],
  chair: [0.32, 0.4, 0.52, 0.86],
  desk: [0.33, 0.4, 0.58, 0.92],
  phone: [0.36, 0.4, 0.68, 0.8],
  monitor: [0.34, 0.42, 0.64, 1.0],
};
const OTHER_TIMES: [number, number, number, number] = [0.34, 0.42, 0.6, 1.0];
/**
 * Each point is this much early or late at most, so a group does not move as one hard edge, and never
 * by more than this share of the time it is on its way.
 */
const LOOSENESS = 0.02;
const LOOSE_SHARE = 0.15;

export type Pairing = {
  /** For each point of the scene, the square it starts from. */
  source: Uint32Array;
  /** For each point of the scene, 1 if it is that square, and 0 if it only starts where the square does and is not seen there. */
  carries: Uint8Array;
  /** For each square, the point of the scene it becomes. */
  becomes: Uint32Array;
  /** For each point of the scene, when it sets off for its place and when it lands: 0..1 of the time the scene takes to form. */
  stage: Float32Array;
};

/**
 * Which part of the picture each square belongs to. Level 2 is his face. Of the edges, those down
 * to his chin are his hair and the outline of his face, and those below it are his collar.
 */
export function squareParts(squares: Squares): Uint8Array {
  let chin = -1;
  for (let i = 0; i < squares.count; i++) if (squares.level[i] === 2) chin = Math.max(chin, squares.row[i]);
  return Uint8Array.from(squares.level, (level, i) => (level === 2 ? FACE : squares.row[i] <= chin ? HAIR : REST));
}

/** `points` in rows from the top, each row from the left. Two sets of one size ordered this way line up. */
function inRows(points: number[], x: (point: number) => number, y: (point: number) => number): number[] {
  const down = points.slice().sort((a, b) => y(a) - y(b));
  const rows = Math.max(1, Math.round(Math.sqrt(down.length)));
  const out: number[] = [];
  for (let row = 0; row < rows; row++) {
    const from = Math.floor((row * down.length) / rows);
    const to = Math.floor(((row + 1) * down.length) / rows);
    out.push(...down.slice(from, to).sort((a, b) => x(a) - x(b)));
  }
  return out;
}

/** `take` of `points`, spread evenly along the list. The scene's file follows a curve that fills the picture, so that is an even spread over it. */
function evenly(points: number[], take: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < take; k++) out.push(points[Math.floor(((k + 0.5) * points.length) / take)]);
  return out;
}

/**
 * `fills` names the groups that are fill, each with the group it fills: lightFill in particles.json.
 */
export function pairSquares(squares: Squares, scene: Shape, groups: string[], fills: Record<string, string> = {}): Pairing {
  const isFill = groups.map((name) => name in fills);
  // The points a square may go to: all but the fill.
  const open: number[] = [];
  for (let i = 0; i < scene.count; i++) if (!isFill[scene.group[i]]) open.push(i);
  if (open.length < squares.count) throw new Error("The scene needs at least as many points as the picture has squares");
  const parts = squareParts(squares);
  const source = new Uint32Array(scene.count);
  const carries = new Uint8Array(scene.count);
  const becomes = new Uint32Array(squares.count);

  // The scene's points by group, in the file's order, and which of them no square has yet.
  const pools: number[][] = groups.map(() => []);
  for (const i of open) pools[scene.group[i]].push(i);
  const free = (points: number[]) => points.filter((point) => !carries[point]);
  const named = (names: string[]) => names.flatMap((name) => pools[groups.indexOf(name)] ?? []);
  const sceneX = (point: number) => scene.position[point * 3];
  const sceneY = (point: number) => scene.position[point * 3 + 1];

  /** Gives each of `from` one of `to`: both in rows, so they keep their order across and down. */
  const join = (from: number[], to: number[]) => {
    const here = inRows(from, (square) => squares.col[square], (square) => squares.row[square]);
    const there = inRows(to, sceneX, sceneY);
    here.forEach((square, k) => {
      becomes[square] = there[k];
      source[there[k]] = square;
      carries[there[k]] = 1;
    });
  };

  /** Pairs the squares of one part with points of the pools it wishes for, in that order, then with whatever is left. */
  const settle = (part: number, wishes: number[][]) => {
    let waiting: number[] = [];
    for (let i = 0; i < squares.count; i++) if (parts[i] === part) waiting.push(i);
    waiting = inRows(waiting, (square) => squares.col[square], (square) => squares.row[square]);
    for (const wish of [...wishes, open]) {
      if (waiting.length === 0) break;
      const left = free(wish);
      const take = Math.min(waiting.length, left.length);
      if (take === 0) continue;
      // Those that go are taken evenly from those waiting, so what is left over is spread as evenly.
      const going = new Set(evenly(waiting, take));
      join([...going], evenly(left, take));
      waiting = waiting.filter((square) => !going.has(square));
    }
  };

  settle(FACE, [named(SKIN), named(HAIRS)]);
  settle(HAIR, [named(HAIRS), named(SKIN)]);

  // The rest is shared out among everything that is not his head, by how many points each thing has.
  const others = groups.map((name, group) => (HEAD.includes(name) ? [] : pools[group]));
  const rest: number[] = [];
  for (let i = 0; i < squares.count; i++) if (parts[i] === REST) rest.push(i);
  const room = others.reduce((sum, pool) => sum + pool.length, 0);
  if (rest.length > 0 && room > 0) {
    const given = Math.min(rest.length, room);
    const quota = others.map((pool) => Math.floor((given * pool.length) / room));
    // What rounding down left over goes to the groups that lost most by it.
    const short = others
      .map((pool, group) => ({ group, lost: (given * pool.length) / room - quota[group] }))
      .sort((a, b) => b.lost - a.lost);
    for (let k = 0, left = given - quota.reduce((sum, n) => sum + n, 0); k < left; k++) quota[short[k % short.length].group]++;

    // The squares are dealt out among the groups evenly, so each group's share is spread over all of them.
    const hands: number[][] = others.map(() => []);
    inRows(rest, (square) => squares.col[square], (square) => squares.row[square])
      .slice(0, given)
      .forEach((square, dealt) => {
        let next = -1;
        let behind = -Infinity;
        quota.forEach((wanted, group) => {
          const gap = ((dealt + 1) * wanted) / given - hands[group].length;
          if (hands[group].length < wanted && gap > behind) {
            behind = gap;
            next = group;
          }
        });
        hands[next].push(square);
      });
    hands.forEach((hand, group) => {
      if (hand.length > 0) join(hand, evenly(others[group], hand.length));
    });
  }
  // Squares that found no room where they wished to go, in a scene too small for them there.
  const strays = Array.from(becomes.keys()).filter((square) => !carries[becomes[square]] || source[becomes[square]] !== square);
  if (strays.length > 0) {
    const left = free(open);
    join(strays, evenly(left, strays.length));
  }

  // Every other point starts from the square that lands nearest to it, among those bound for the same
  // kind of thing: the skin of his head, his hair, or its own group. Failing that, the nearest of all.
  // Fill is of the kind of thing it fills.
  const families: number[] = groups.map((name, group) => (SKIN.includes(name) ? -1 : isFill[group] ? groups.indexOf(fills[name]) : group));
  const landed: Map<number, number[]> = new Map();
  for (let point = 0; point < scene.count; point++) {
    if (!carries[point]) continue;
    const family = families[scene.group[point]];
    const list = landed.get(family);
    if (list) list.push(point);
    else landed.set(family, [point]);
  }
  const everyone = Array.from({ length: scene.count }, (_, i) => i).filter((point) => carries[point]);
  for (let point = 0; point < scene.count; point++) {
    if (carries[point]) continue;
    const near = landed.get(families[scene.group[point]]) ?? everyone;
    const x = sceneX(point);
    const y = sceneY(point);
    let best = near[0];
    let least = Infinity;
    for (const other of near) {
      const away = ((sceneX(other) - x) * scene.aspect) ** 2 + (sceneY(other) - y) ** 2;
      if (away < least) {
        least = away;
        best = other;
      }
    }
    source[point] = source[best];
  }

  return { source, carries, becomes, stage: stages(scene, groups, fills) };
}

/**
 * When each point of the scene sets off for its place and when it lands. It depends on the scene
 * alone: on which group a point is in, and where in that group it sits. A point of fill is timed as
 * a point of what it fills would be in its place, and has no say in the timing of the others.
 */
function stages(scene: Shape, groups: string[], fills: Record<string, string>): Float32Array {
  const stage = new Float32Array(scene.count * 2);
  const isFill = groups.map((name) => name in fills);
  // The group whose timing each group keeps: its own, or that of what it fills.
  const timed = groups.map((name, group) => (isFill[group] ? groups.indexOf(fills[name]) : group));
  const inHead = groups.map((_, group) => HEAD.includes(groups[timed[group]]));
  const unit = (value: number) => Math.min(Math.max(value, 0), 1);

  // How far down its group each point sits, 0..1.
  const span = groups.map(() => [1, 0]);
  for (let i = 0; i < scene.count; i++) {
    if (isFill[scene.group[i]]) continue;
    const range = span[scene.group[i]];
    range[0] = Math.min(range[0], scene.position[i * 3 + 1]);
    range[1] = Math.max(range[1], scene.position[i * 3 + 1]);
  }
  // How far from his eyes each point of his head is. His skin and his hair each run from their own
  // nearest point to their own farthest.
  const isSkin = groups.map((_, group) => SKIN.includes(groups[timed[group]]));
  const [lensX, lensY] = scene.lenses;
  const fromEyes = (i: number) => Math.hypot((scene.position[i * 3] - lensX) * scene.aspect, scene.position[i * 3 + 1] - lensY);
  const reach = [
    [Infinity, 0],
    [Infinity, 0],
  ];
  for (let i = 0; i < scene.count; i++) {
    if (!inHead[scene.group[i]] || isFill[scene.group[i]]) continue;
    const range = reach[isSkin[scene.group[i]] ? 0 : 1];
    range[0] = Math.min(range[0], fromEyes(i));
    range[1] = Math.max(range[1], fromEyes(i));
  }

  for (let i = 0; i < scene.count; i++) {
    const group = timed[scene.group[i]];
    // Fill may lie a little outside what it fills. It keeps to that thing's times all the same.
    const within = isFill[scene.group[i]] ? unit : (value: number) => value;
    let leaves: number;
    let lands: number;
    if (inHead[group]) {
      const [nearest, farthest] = reach[isSkin[group] ? 0 : 1];
      const out = farthest > nearest ? within((fromEyes(i) - nearest) / (farthest - nearest)) : 0;
      leaves = isSkin[group] ? TURN + FACE_SPREAD * out : TURN + HAIR_WAITS + HAIR_SPREAD * out;
      lands = leaves + (isSkin[group] ? FACE_TAKES : HAIR_TAKES);
    } else {
      const [top, bottom] = span[group];
      const down = bottom > top ? within((scene.position[i * 3 + 1] - top) / (bottom - top)) : 0;
      const [firstOff, lastOff, firstDown, lastDown] = TIMES[groups[group]] ?? OTHER_TIMES;
      leaves = firstOff + (lastOff - firstOff) * down;
      lands = firstDown + (lastDown - firstDown) * down;
    }
    // Early or late, but never so late that the scene is not whole at the end.
    let loose = (hash(i, 11) - 0.5) * 2 * Math.min(LOOSENESS, LOOSE_SHARE * (lands - leaves));
    loose = Math.min(loose, 1 - lands);
    stage[i * 2] = leaves + loose;
    stage[i * 2 + 1] = lands + loose;
  }
  return stage;
}
