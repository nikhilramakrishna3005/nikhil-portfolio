import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

/** Media query to pass to gsap.matchMedia() so motion only runs when it is welcome. */
export const motionOK = "(prefers-reduced-motion: no-preference)";

export { gsap, ScrollTrigger };
