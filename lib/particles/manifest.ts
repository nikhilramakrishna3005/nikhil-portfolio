import manifest from "@/public/particles/particles.json";
import type { ParticleRules } from "./shape";

/** Server side view of particles.json: only what the page needs is passed on to the browser. */

export const particleRules: ParticleRules = {
  groups: manifest.groups,
  dotSize: manifest.dotSize,
  lensLight: manifest.lensLight,
};

const base = "/particles/";
const { portrait, desk } = manifest.images;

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
