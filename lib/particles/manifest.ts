import manifest from "@/public/particles/particles.json";
import type { ParticleRules } from "./shape";

/** Server side view of particles.json: only what the page needs is passed on to the browser. */

const base = "/particles/";
const { portrait, desk } = manifest.images;

/** How the desk scene's points are drawn. */
export const deskRules: ParticleRules = {
  groups: manifest.groups,
  dotSize: manifest.dotSize,
  lensLight: manifest.lensLight,
};

/** How the portrait's are: a halftone, so it has a dot size rule of its own, and it forms from between his eyes. */
export const portraitRules: ParticleRules = {
  ...deskRules,
  dotSize: portrait.dotSize,
  focus: [portrait.focus[0], portrait.focus[1]],
};

export const portraitFiles = {
  points: base + portrait.file,
  cover: base + portrait.cover,
  stills: { dark: base + portrait.stills.dark, light: base + portrait.stills.light },
  width: portrait.width,
  height: portrait.height,
  /** How far down the image the hair starts, 0..1. The name is tucked behind it. */
  top: portrait.bounds[1],
};

export const deskFiles = {
  points: base + desk.file,
  cover: base + desk.cover,
  stills: { dark: base + desk.stills.dark, light: base + desk.stills.light },
  width: desk.width,
  height: desk.height,
};
