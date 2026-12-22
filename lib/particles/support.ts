import { motionOK } from "@/lib/motion";
import type { Theme } from "@/lib/theme";

let supported: boolean | undefined;

/** True when the browser can create the WebGL 2 context three.js needs, on real graphics hardware. */
export function supportsWebGL(): boolean {
  if (supported === undefined) {
    try {
      const gl = document
        .createElement("canvas")
        .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
      supported = gl !== null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      supported = false;
    }
  }
  return supported;
}

/** A field's canvas has at least this many device pixels to a CSS pixel, so its dots are sharp on any screen. */
const MIN_RATIO = 2;
/** And at most this many. Past it the dots gain nothing. */
const MAX_RATIO = 3;
/** It never holds more device pixels than this. A canvas two screens tall on a large screen gets a lower ratio. */
const MAX_PIXELS = 21_000_000;

/**
 * Device pixels per CSS pixel for a field's canvas of the given size in CSS pixels: the screen's own
 * ratio, and never less than two, so that every dot keeps a round, clean edge.
 */
export function canvasRatio(width: number, height: number): number {
  return Math.min(Math.max(window.devicePixelRatio, MIN_RATIO), MAX_RATIO, Math.sqrt(MAX_PIXELS / (width * height)));
}

/** Set on <html> while the live particle field is expected. Without it the still image shows. */
export const fieldAttribute = "data-field";

/**
 * Runs in <head> before first paint. Where motion is welcome and WebGL 2 exists, it hides the still
 * image so it is never downloaded. Otherwise it starts fetching the still for the current theme
 * straight away. The real check happens when the field starts, and puts the still back on failure.
 */
export function fieldScript(stills: Record<Theme, string>) {
  return `(function(){try{var d=document,r=d.documentElement;if(matchMedia("${motionOK}").matches&&"WebGL2RenderingContext"in window){r.setAttribute("${fieldAttribute}","live")}else{var l=d.createElement("link");l.rel="preload";l.as="image";l.fetchPriority="high";l.href=${JSON.stringify(stills)}[r.getAttribute("data-theme")==="light"?"light":"dark"];d.head.appendChild(l)}}catch(e){}})()`;
}

export function expectField(live: boolean) {
  document.documentElement.setAttribute(fieldAttribute, live ? "live" : "still");
}
