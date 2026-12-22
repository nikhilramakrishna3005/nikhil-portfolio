import type { PointCloud } from "./format";

/** The drawing rules stored in particles.json. */
export type ParticleRules = {
  groups: string[];
  dotSize: { base: number; power: number; groups: string[] };
  lensLight: { shadeGamma: number; minShade: number; minAlpha: number };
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
  /** Box around the lens points: centre x, centre y, half width, half height. */
  lenses: [number, number, number, number];
};

/** Only cloth breaks into loose dots. The head always keeps its outline. */
const LOOSE = ["body"];
/** Hair stays a dark shape: the tone curve that brightens lit skin never brightens these. */
const HELD_DARK = ["hair"];
/** Red dots sit only this far down the image, 0..1: next to the glow at its foot, never in the hair. */
const ACCENT_BELOW = 0.86;
/** One in this many dots down there is red. */
const ACCENT_EVERY = 190;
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

export function buildShape(cloud: PointCloud, rules: ParticleRules): Shape {
  const { count } = cloud;
  const { base, power } = rules.dotSize;
  const { shadeGamma, minShade, minAlpha } = rules.lensLight;
  const sized = rules.groups.map((name) => rules.dotSize.groups.includes(name));
  const plain = rules.groups.map((name) => NO_ACCENT.includes(name));
  const loose = rules.groups.map((name) => LOOSE.includes(name));
  const held = rules.groups.map((name) => HELD_DARK.includes(name));
  const lensGroup = rules.groups.indexOf("lenses");
  // The share of its cell a dot fills at a given strength.
  const cover = (v: number) => base + (1 - base) * Math.pow(v, power);

  const position = new Float32Array(count * 3);
  const look = new Float32Array(count * 4);
  const kind = new Float32Array(count * 3);
  let left = 1;
  let top = 1;
  let right = 0;
  let bottom = 0;

  for (let i = 0; i < count; i++) {
    const x = cloud.x[i] / 65535;
    const y = cloud.y[i] / 65535;
    const group = cloud.group[i];
    const dark = cloud.brightness[i] / 255;
    const ink = cloud.ink[i] / 255;
    const lens = group === lensGroup;

    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = cloud.depth[i] / 127;

    // The stored size is the dark diameter. Tone groups are resized for light, the rest keep it.
    const diameter = (cloud.size[i] / 255) * cloud.sizeMax;
    look[i * 4] = diameter;
    look[i * 4 + 1] = sized[group] ? (diameter * cover(ink)) / cover(dark) : diameter;
    look[i * 4 + 2] = dark;
    // A lens dot never fades out fully on light, so the eyes stay readable.
    look[i * 4 + 3] = lens ? minAlpha + (1 - minAlpha) * ink : ink;

    kind[i * 3 + 1] = held[group] ? 0 : 1;
    kind[i * 3 + 2] = loose[group] ? 1 : 0;
    if (lens) {
      kind[i * 3] = LENS;
      kind[i * 3 + 1] = minShade + (1 - minShade) * Math.pow(ink, shadeGamma);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    } else if (
      y >= ACCENT_BELOW &&
      !plain[group] &&
      Math.min(dark, ink) >= ACCENT_MIN_STRENGTH &&
      hash(i, 7) < 1 / ACCENT_EVERY
    ) {
      kind[i * 3] = ACCENT;
    }
  }

  return {
    count,
    aspect: cloud.width / cloud.height,
    position,
    look,
    kind,
    lenses:
      right > left
        ? [(left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2]
        : [0.5, 0.5, 0.5, 0.5],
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
 * The points that can ever be seen for a given placement: inside the canvas, with room to move, and not
 * fully broken away. Used where the image is cropped by the screen, so the rest is never sent to the GPU.
 */
export function pointsInView(
  shape: Shape,
  frame: Frame,
  view: { width: number; height: number },
  erosion: Erosion,
  margin: number,
): Uint32Array {
  const keep = new Uint32Array(shape.count);
  let n = 0;
  for (let i = 0; i < shape.count; i++) {
    const x = shape.position[i * 3];
    const y = shape.position[i * 3 + 1];
    const px = frame.x + x * frame.width;
    const py = frame.y + y * frame.height;
    const gone = shape.kind[i * 3 + 2] === 1 && erosionAt(x, y, erosion) >= 1;
    if (px >= -margin && px <= view.width + margin && py >= -margin && py <= view.height + margin && !gone) {
      keep[n++] = i;
    }
  }
  return keep.subarray(0, n);
}
