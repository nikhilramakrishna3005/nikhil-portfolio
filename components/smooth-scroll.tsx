"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";
import { pageAlive } from "@/lib/opening";

/**
 * Drives Lenis from GSAP's ticker so ScrollTrigger stays in sync. Native scroll under reduced motion.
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

      return () => {
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        lenis.destroy();
      };
    });

    return () => media.revert();
  }, []);

  return null;
}
