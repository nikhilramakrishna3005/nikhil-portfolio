import type { PointCloud } from "./format";

/** The drawing rules stored in particles.json, for one image. */
export type ParticleRules = {
  groups: string[];
  /** How a dot's size on the light theme follows from its two strengths. Each image may have its own. */
  dotSize: { base: number; power: number; groups: string[] };
  lensLight: { shadeGamma: number; minShade: number; minAlpha: number };
  /** Where the points gather from, 0..1 of the image: between his eyes. Without it, the middle of the lenses. */
  focus?: [number, number];
};

/** Where an image sits inside the canvas, in CSS pixels. */
export type Frame = { x: number; y: number; width: number; height: number };

/**
 * How an image breaks into loose dots toward its lower edge.
 * A point is untouched above `from` and gone below `to`, both 0..1 down the image.
 * `bowl` makes the outer sides go first. `drift` is how far loose dots wander, as a share of the image height.
 */
export type Erosion = { from: number; to: number; bowl: number; drift: number };

export const noErosion: Erosion = { from: 2, to: 3, bowl: 0, drift: 0 };

/**
 * How one image weighs its parts on the dark theme, so the eye goes to the face first. The shares are of
 * a dot's strength as drawn, after the tone curve, so shading inside a part keeps its shape.
 * build_particles.py draws the still images by the same numbers (LIVE there).
 */
export type Levels = {
  /** No dot of this image is red. */
  plain?: boolean;
  /** These groups are drawn at this share of their strength. */
  groups?: Record<string, number>;
  /** A group's lowest part is drawn at a further share, coming in between two heights, 0..1 down the image. */
  foot?: { group: string; from: number; to: number; share: number };
  /** A group's strongest dots are lifted: those stored stronger than `from`, the most at `to`, by `lift` of their strength. */
  rim?: { group: string; from: number; to: number; lift: number };
  /** The things around him are drawn at this share of their stored strength. */
  furniture?: number;
};

/** Kinds of dot, as the shader reads them. */
export const INK = 0;
export const LENS = 1;
export const ACCENT = 2;

/** One image as the shader needs it. Every value follows from the point file and the rules alone. */
export type Shape = {
  count: number;
  /** Image width over height. */
  aspect: number;
  /** x and y as 0..1 of the image from its top left, then depth from -1 to 1, nearer is larger. */
  position: Float32Array;
  /** Dot diameter on dark and on light as a share of the image height, then strength on dark and on light. */
  look: Float32Array;
  /**
   * Kind of dot. Then, for a lens dot, how far it shades from violet toward ink on the light theme;
   * for any other dot, 1 if the dark theme's tone curve may brighten it and 0 if it may only dim it.
   * Then 1 if the point may break away from the image and 0 if it always holds its place.
   */
  kind: Float32Array;
  /** Box around the lens points: centre x, centre y, half width, half height. The whole image where there are none. */
  lenses: [number, number, number, number];
  /** Where the points gather from when the image forms, 0..1 of the image. */
  focus: [number, number];
  /** Which group each point belongs to, as an index into the rules' groups. */
  group: Uint8Array;
  /** The head, which is every face, hair and lens point: its centre x and y, then its height, all 0..1 of the image. */
  head: [number, number, number];
  /**
   * Only for an image that another one turns into: when each point sets off for its place here, when it
   * lands and, if it is out of sight for part of the way, from when. All 0..1 of the time the image
   * takes to form. See pairing.ts.
   */
  stage?: Float32Array;
  /**
   * Only for a scene with life in it: how much of the screen's light a point catches, how far it moves
   * with the typing, and where it falls in the rhythm of that, all 0..1. See scene.ts.
   */
  life?: Float32Array;
};

/** Only cloth breaks into loose dots. The head always keeps its outline. */
const LOOSE = ["body"];
/** Hair stays a dark shape: the tone curve that brightens lit skin never brightens these. */
const HELD_DARK = ["hair"];
/** The head: these groups travel together and stay together. */
export const HEAD = ["face", "hair", "lenses"];
/** The things around him are drawn dimmer than he is, by this much, so he stands out from them. */
const FURNITURE = ["chair", "desk", "keyboard", "phone", "monitor"];
const FURNITURE_STRENGTH = 0.8;
/** Red dots sit only this far down the image, 0..1: next to the glow at its foot, never in the hair. */
const ACCENT_BELOW = 0.86;
/** One in this many dots down there is red, in an image of this many points. A fuller image has no more of them. */
const ACCENT_EVERY = 190;
const ACCENT_COUNT = 20000;
/** Red is kept off the face and hands, and off the lenses, which are the only violet. */
const NO_ACCENT = ["lenses", "face", "hands"];
/** A red dot has to be seen on both themes, so very faint points are skipped. */
const ACCENT_MIN_STRENGTH = 0.3;

/** A fixed pseudo-random number in 0..1 for a point, the same on every visit. */
export function hash(index: number, salt: number): number {
  let h = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The dark theme's tone curve, as the shader applies it, and its inverse. */
const tone = (s: number) => (s < 0.5 ? 2 * s * s : 1 - 2 * (1 - s) * (1 - s));
const untone = (t: number) => (t < 0.5 ? Math.sqrt(t / 2) : 1 - Math.sqrt((1 - t) / 2));
const ramp = (value: number, from: number, to: number) => {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

export function buildShape(cloud: PointCloud, rules: ParticleRules, levels: Levels = {}): Shape {
  const { count } = cloud;
  const { base, power } = rules.dotSize;
  const { shadeGamma, minShade, minAlpha } = rules.lensLight;
  const sized = rules.groups.map((name) => rules.dotSize.groups.includes(name));
  const plain = rules.groups.map((name) => NO_ACCENT.includes(name));
  const loose = rules.groups.map((name) => LOOSE.includes(name));
  const held = rules.groups.map((name) => HELD_DARK.includes(name));
  const dimmed = rules.groups.map((name) => FURNITURE.includes(name));
  const shares = rules.groups.map((name) => levels.groups?.[name] ?? 1);
  const footGroup = levels.foot ? rules.groups.indexOf(levels.foot.group) : -1;
  const rimGroup = levels.rim ? rules.groups.indexOf(levels.rim.group) : -1;
  const furniture = levels.furniture ?? FURNITURE_STRENGTH;
  const inHead = rules.groups.map((name) => HEAD.includes(name));
  const lensGroup = rules.groups.indexOf("lenses");
  const accentEvery = ACCENT_EVERY * Math.max(count / ACCENT_COUNT, 1);
  // The share of its cell a dot fills at a given strength.
  const cover = (v: number) => base + (1 - base) * Math.pow(v, power);

  const position = new Float32Array(count * 3);
  const look = new Float32Array(count * 4);
  const kind = new Float32Array(count * 3);
  let left = 1;
  let top = 1;
  let right = 0;
  let bottom = 0;
  // Left, top, right and bottom of the head.
  const head = [1, 1, 0, 0];

  for (let i = 0; i < count; i++) {
    const x = cloud.x[i] / 65535;
    const y = cloud.y[i] / 65535;
    const group = cloud.group[i];
    const stored = cloud.brightness[i] / 255;
    let dark = stored * (dimmed[group] ? furniture : 1);
    let share = shares[group];
    if (levels.foot && group === footGroup) share *= 1 + (levels.foot.share - 1) * ramp(y, levels.foot.from, levels.foot.to);
    if (share !== 1) dark = untone(tone(dark) * share);
    if (levels.rim && group === rimGroup) dark *= 1 + levels.rim.lift * ramp(stored, levels.rim.from, levels.rim.to);
    const ink = cloud.ink[i] / 255;
    const lens = group === lensGroup;

    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = cloud.depth[i] / 127;

    // The stored size is the dark diameter. Tone groups are resized for light, the rest keep it.
    const diameter = (cloud.size[i] / 255) * cloud.sizeMax;
    look[i * 4] = diameter;
    look[i * 4 + 1] = sized[group] ? (diameter * cover(ink)) / cover(stored) : diameter;
    look[i * 4 + 2] = dark;
    // A lens dot never fades out fully on light, so the eyes stay readable.
    look[i * 4 + 3] = lens ? minAlpha + (1 - minAlpha) * ink : ink;

    kind[i * 3 + 1] = held[group] ? 0 : 1;
    kind[i * 3 + 2] = loose[group] ? 1 : 0;
    if (inHead[group]) {
      head[0] = Math.min(head[0], x);
      head[1] = Math.min(head[1], y);
      head[2] = Math.max(head[2], x);
      head[3] = Math.max(head[3], y);
    }
    if (lens) {
      kind[i * 3] = LENS;
      kind[i * 3 + 1] = minShade + (1 - minShade) * Math.pow(ink, shadeGamma);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    } else if (
      !levels.plain &&
      y >= ACCENT_BELOW &&
      !plain[group] &&
      Math.min(dark, ink) >= ACCENT_MIN_STRENGTH &&
      hash(i, 7) < 1 / accentEvery
    ) {
      kind[i * 3] = ACCENT;
    }
  }

  const lenses: Shape["lenses"] =
    right > left ? [(left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2] : [0.5, 0.5, 0.5, 0.5];

  return {
    count,
    aspect: cloud.width / cloud.height,
    position,
    look,
    kind,
    lenses,
    focus: rules.focus ?? [lenses[0], lenses[1]],
    group: cloud.group,
    head: head[2] > head[0] ? [(head[0] + head[2]) / 2, (head[1] + head[3]) / 2, head[3] - head[1]] : [0.5, 0.5, 1],
  };
}

/** How far a point at x, y has broken away: 0 untouched, 1 gone. The shader uses the same formula. */
export function erosionAt(x: number, y: number, erosion: Erosion): number {
  const side = x - 0.5;
  const t = (y + erosion.bowl * side * side - erosion.from) / (erosion.to - erosion.from);
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
}

/**
 * The points that can ever be seen for a given placement, one image or two: inside the canvas, with room
 * to move, not fully broken away and not below where the image is cut off. A point is kept if either of
 * its two places can be seen. Used where the screen crops an image, so the rest is never sent to the GPU.
 */
export function pointsInView(
  images: { shape: Shape; frame: Frame; erosion: Erosion; cutAt: number }[],
  view: { width: number; height: number },
  margin: number,
): Uint32Array {
  const count = images[0].shape.count;
  const keep = new Uint32Array(count);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const seen = images.some(({ shape, frame, erosion, cutAt }) => {
      const x = shape.position[i * 3];
      const y = shape.position[i * 3 + 1];
      const px = frame.x + x * frame.width;
      const py = frame.y + y * frame.height;
      const gone = shape.kind[i * 3 + 2] === 1 && erosionAt(x, y, erosion) >= 1;
      const inside = px >= -margin && px <= view.width + margin && py >= -margin && py <= view.height + margin;
      return inside && !gone && y < cutAt;
    });
    if (seen) keep[n++] = i;
  }
  return keep.subarray(0, n);
}
