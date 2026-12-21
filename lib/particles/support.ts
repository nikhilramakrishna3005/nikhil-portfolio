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
