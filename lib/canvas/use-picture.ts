"use client";

import { useEffect, useRef, type RefObject } from "react";
import { gsap, motionOK } from "@/lib/motion";
import { whenNear } from "@/lib/opening";
import { runStage, type Picture, type Stage } from "./stage";

type Started = Picture & { start(stage: Stage, reduced: boolean, canvas: HTMLCanvasElement): void; end(): void };

/**
 * Puts a picture on a canvas for as long as the component is on the page. Returns the ref to give
 * the canvas. Where motion is not welcome the picture is told so and starts paused on the frame
 * its design holds still on. If that preference changes, the picture is set up again.
 *
 * A picture is not set up as the page loads. It waits until the hero's opening is over and its
 * canvas is within a screen of being seen, and is then set up in idle time: lib/opening.ts.
 */
export function usePicture(picture: Started): RefObject<HTMLCanvasElement | null> {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const media = gsap.matchMedia();
    media.add({ moving: motionOK, still: "(prefers-reduced-motion: reduce)" }, (context) => {
      let stage: Stage | null = null;
      const cancel = whenNear(element, () => {
        stage = runStage(element, picture);
        picture.start(stage, !context.conditions?.moving, element);
      });
      return () => {
        cancel();
        if (!stage) return;
        stage.stop();
        picture.end();
      };
    });
    return () => media.revert();
  }, [picture]);

  return canvas;
}
