"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";

/** Drives Lenis from GSAP's ticker so ScrollTrigger stays in sync. Native scroll under reduced motion. */
export function SmoothScroll() {
  useEffect(() => {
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
