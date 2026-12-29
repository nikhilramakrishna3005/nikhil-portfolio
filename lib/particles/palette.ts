import { readColor, type Theme } from "@/lib/theme";
import type { Palette } from "./field";

/** The colours a field draws with on one theme, read from the tokens in app/globals.css. */
export function palette(theme: Theme): Palette {
  return {
    ink: readColor(theme, "--ink"),
    peak: readColor(theme, "--dot-peak"),
    // On light, lens dots shade toward that theme's ink so the eyes stay visible.
    lensInk: readColor("light", "--ink"),
    // On paper there is no violet: his lenses are ink like the rest of him.
    violet: readColor(theme, theme === "light" ? "--ink" : "--violet"),
    screen: readColor(theme, "--screen-light"),
  };
}
