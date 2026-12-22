"use client";

import { useEffect } from "react";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";

/*
 * How a chapter's place on the screen becomes its depth. Heights are shares of the screen, from the top.
 * A chapter comes forward while its top edge rises from the bottom of the screen to NEAR_BY, and
 * recedes while its bottom edge rises from FAR_FROM to FAR_BY. The two overlap, so one chapter
 * goes back as the next one arrives.
 */
const NEAR_BY = 0.45;
const FAR_FROM = 0.7;
const FAR_BY = 0.1;
/** After the section changes height, as when a diagram opens, the scroll positions are measured again this much later, in seconds. */
const SETTLE = 0.25;

const share = (value: number) => Math.min(Math.max(value, 0), 1);
const eased = (t: number) => t * t * (3 - 2 * t);

/**
 * Gives each chapter of the projects page its depth as the page scrolls: --near runs from 0 to 1 as
 * it comes forward, --far from 0 to 1 as it recedes. What they do is set in app/globals.css under
 * "Projects page": the screenshot changes size and the chapter dims. Text is never scaled or blurred.
 *
 * Nothing here remembers anything, so scrolling back undoes it exactly. Without this, and where
 * motion is not welcome, every chapter simply stands at the front.
 */
export function WorkMotion({ target }: { target: string }) {
  useEffect(() => {
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const section = document.getElementById(target);
      if (!section) return;
      const chapters = Array.from(section.querySelectorAll<HTMLElement>(".chapter"));
      const last = chapters.map(() => "");

      const follow = () => {
        const screen = window.innerHeight;
        chapters.forEach((chapter, index) => {
          const box = chapter.getBoundingClientRect();
          const near = eased(share((screen - box.top) / (screen * (1 - NEAR_BY))));
          const far = eased(share((screen * FAR_FROM - box.bottom) / (screen * (FAR_FROM - FAR_BY))));
          const depth = `${near.toFixed(3)} ${far.toFixed(3)}`;
          if (depth === last[index]) return;
          last[index] = depth;
          chapter.style.setProperty("--near", near.toFixed(3));
          chapter.style.setProperty("--far", far.toFixed(3));
        });
      };

      // ScrollTrigger reports the scroll in step with the smooth scrolling, once a frame at most.
      const trigger = ScrollTrigger.create({
        trigger: section,
        start: "top bottom",
        end: "bottom top",
        onUpdate: follow,
        onRefresh: follow,
      });
      // A diagram opening moves every chapter below it. They are placed again at once, and the
      // scroll positions are measured again when the section has settled.
      const settle = gsap.delayedCall(SETTLE, () => ScrollTrigger.refresh()).pause();
      let height = section.offsetHeight;
      const sized = new ResizeObserver(() => {
        follow();
        if (section.offsetHeight === height) return;
        height = section.offsetHeight;
        settle.restart(true);
      });
      sized.observe(section);
      follow();

      return () => {
        sized.disconnect();
        settle.kill();
        trigger.kill();
        for (const chapter of chapters) {
          chapter.style.removeProperty("--near");
          chapter.style.removeProperty("--far");
        }
      };
    });

    return () => media.revert();
  }, [target]);

  return null;
}
