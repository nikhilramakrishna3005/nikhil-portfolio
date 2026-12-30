import manifest from "@/public/particles/particles.json";
import type { ParticleRules } from "./shape";

/** Server side view of particles.json: only what the page needs is passed on to the browser. */

const base = "/particles/";
const { desk } = manifest.images;

/** How the desk scene's points are drawn. */
export const deskRules: ParticleRules = {
  groups: manifest.groups,
  lensLight: manifest.lensLight,
  lightFill: manifest.lightFill,
};

export const deskFiles = {
  points: base + desk.file,
  cover: base + desk.cover,
  stills: { dark: base + desk.stills.dark, light: base + desk.stills.light },
  /** The dark still in the monitor's red light, which it has while the first panel beside the scene is on. Paper has one light for both. */
  stillFirst: { dark: base + desk.stillsFirst.dark },
  width: desk.width,
  height: desk.height,
};
