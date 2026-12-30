"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";
import { afterOpening, pageAlive } from "@/lib/opening";
import { keepStops } from "@/lib/scroll/stops";

/**
 * Drives Lenis from GSAP's ticker so ScrollTrigger stays in sync. Native scroll under reduced motion.
 *
 * With Lenis comes the gentle pull to the top of a section when a scroll ends near one:
 * lib/scroll/stops.ts. It is set up once the hero's opening is over, and there is none of it under
 * reduced motion, where a link still lands on its section's top exactly.
 *
 * It is in the root layout, so it also says for every page that the page has come alive: what
 * waits its turn in lib/opening.ts starts counting from here.
 */
export function SmoothScroll() {
  useEffect(() => {
    pageAlive();
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const lenis = new Lenis({ anchors: true });
      const tick = (seconds: number) => lenis.raf(seconds * 1000);

      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      /** Looks each frame, after Lenis has moved the page, at whether the scroll is over. */
      const everyFrame = (watch: () => void) => {
        const look = () => watch();
        gsap.ticker.add(look);
        return () => gsap.ticker.remove(look);
      };
      let endStops = () => {};
      const callOff = afterOpening(() => {
        endStops = keepStops(lenis, everyFrame);
      });

      return () => {
        callOff();
        endStops();
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        lenis.destroy();
      };
    });

    return () => media.revert();
  }, []);

  return null;
}
