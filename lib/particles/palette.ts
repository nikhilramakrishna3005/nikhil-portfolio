import { readColors, type Theme } from "@/lib/theme";
import type { Palette } from "./field";

/** The colours a field draws with on one theme, read from the tokens in app/globals.css. */
export function palette(theme: Theme): Palette {
  // On paper there is no violet: his lenses are ink like the rest of him.
  const [ink, peak, violet, screen, screenFirst] = readColors(theme, [
    "--ink",
    "--dot-peak",
    theme === "light" ? "--ink" : "--violet",
    "--screen-light",
    "--screen-light-first",
  ]);
  // On light, lens dots shade toward that theme's ink so the eyes stay visible.
  const [lensInk] = readColors("light", ["--ink"]);
  return { ink, peak, lensInk, violet, screen, screenFirst };
}
