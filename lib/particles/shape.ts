import type { PointCloud } from "./format";

/** The drawing rules stored in particles.json. */
export type ParticleRules = {
  groups: string[];
  lensLight: { shadeGamma: number; minShade: number; minAlpha: number };
  /**
   * Groups whose points only the light theme shows, each with the group it fills: on paper his hair
   * is a solid mass and his trousers are dense. They are the last points in the file and have no
   * strength on the dark theme, so that theme draws what it always drew.
   */
  lightFill: Record<string, string>;
};

/** Where a picture sits inside the canvas, in CSS pixels. */
export type Frame = { x: number; y: number; width: number; height: number };

/**
 * How one image weighs its parts on the dark theme, so the eye goes to the face first. The shares are of
 * a dot's strength as drawn, after the tone curve, so shading inside a part keeps its shape.
 * build_particles.py draws the still images by the same numbers (LIVE there).
 */
export type Levels = {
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

/** The scene as the shader needs it. Every value follows from the point file and the rules alone. */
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
   * Then how much of the screen's colour the dot takes on the light theme, 0..1: there he is ink
   * alone, and the light colours only the things around him.
   */
  kind: Float32Array;
  /** Box around the lens points: centre x, centre y, half width, half height. The whole image where there are none. */
  lenses: [number, number, number, number];
  /** Which group each point belongs to, as an index into the rules' groups. */
  group: Uint8Array;
  /** The head, which is every face, hair and lens point: its centre x and y, then its height, all 0..1 of the image. */
  head: [number, number, number];
  /**
   * Only for a scene with life in it: how much of the screen's light a point catches, how far it moves
   * with the typing, where it falls in the rhythm of that, and how much of the light's rim it is,
   * all 0..1. See scene.ts.
   */
  life?: Float32Array;
};

/** Hair stays a dark shape: the tone curve that brightens lit skin never brightens these. */
const HELD_DARK = ["hair"];
/** The head: these groups travel together and stay together. */
export const HEAD = ["face", "hair", "lenses"];
/** The things around him are drawn dimmer than he is, by this much, so he stands out from them. */
const FURNITURE = ["chair", "desk", "keyboard", "phone", "monitor"];
/** Values per point in `kind`. */
export const KIND = 3;
const FURNITURE_STRENGTH = 0.8;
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
  const { shadeGamma, minShade, minAlpha } = rules.lensLight;
  const held = rules.groups.map((name) => HELD_DARK.includes(name));
  const dimmed = rules.groups.map((name) => FURNITURE.includes(name));
  const shares = rules.groups.map((name) => levels.groups?.[name] ?? 1);
  const footGroup = levels.foot ? rules.groups.indexOf(levels.foot.group) : -1;
  const rimGroup = levels.rim ? rules.groups.indexOf(levels.rim.group) : -1;
  const furniture = levels.furniture ?? FURNITURE_STRENGTH;
  const inHead = rules.groups.map((name) => HEAD.includes(name));
  const lensGroup = rules.groups.indexOf("lenses");

  const position = new Float32Array(count * 3);
  const look = new Float32Array(count * 4);
  const kind = new Float32Array(count * KIND);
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

    // Each theme has its own diameter stored, as it has its own strength.
    look[i * 4] = (cloud.size[i] / 255) * cloud.sizeMax;
    look[i * 4 + 1] = (cloud.inkSize[i] / 255) * cloud.inkSizeMax;
    look[i * 4 + 2] = dark;
    // A lens dot never fades out fully on light, so the eyes stay readable.
    look[i * 4 + 3] = lens ? minAlpha + (1 - minAlpha) * ink : ink;

    kind[i * KIND + 1] = held[group] ? 0 : 1;
    kind[i * KIND + 2] = dimmed[group] ? 1 : 0;
    if (inHead[group]) {
      head[0] = Math.min(head[0], x);
      head[1] = Math.min(head[1], y);
      head[2] = Math.max(head[2], x);
      head[3] = Math.max(head[3], y);
    }
    if (lens) {
      kind[i * KIND] = LENS;
      kind[i * KIND + 1] = minShade + (1 - minShade) * Math.pow(ink, shadeGamma);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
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
    group: cloud.group,
    head: head[2] > head[0] ? [(head[0] + head[2]) / 2, (head[1] + head[3]) / 2, head[3] - head[1]] : [0.5, 0.5, 1],
  };
}
