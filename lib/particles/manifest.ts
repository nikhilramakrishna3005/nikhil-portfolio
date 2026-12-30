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
  width: desk.width,
  height: desk.height,
};
