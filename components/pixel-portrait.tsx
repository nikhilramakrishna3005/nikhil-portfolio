"use client";

import { useEffect, useRef } from "react";
import { gsap, motionOK } from "@/lib/motion";
import { cellSize, cellsNear, INTRO_SECONDS, introAlpha, placeSquares, readPixels } from "@/lib/portrait/pixels";
import file from "@/lib/portrait/portrait-pixels.json";
import { readTheme, subscribeToTheme } from "@/lib/theme";

type Props = {
  /** Read out in place of the picture. */
  label: string;
};

/** The filled cells of the picture. Read once, when this file loads. */
const pixels = readPixels(file);

/** Milliseconds the layout has to hold still before the squares are placed again. */
const SETTLE = 150;
/** Milliseconds a square stays brighter after the pointer has left it. */
const LINGER = 140;

/**
 * The hero's portrait: the squares of portrait-pixels.json on a canvas, in the middle of the place
 * the page gives it. The canvas is exactly as large as the grid and has nothing painted behind the
 * squares, so the page and its glow show between them.
 *
 * Every square lies on whole device pixels and is filled in one colour of the theme's palette, so
 * its edges are never smoothed. The squares appear in no order when the page loads, and those near
 * the pointer are drawn in their palette's colour for that while it is there: a step brighter on
 * the dark theme, a step darker on the light one. Only those are drawn again. Where motion is not
 * welcome the picture is simply drawn.
 */
export function PixelPortrait({ label }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const place = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    if (!canvas || !place || !context) return;

    // How far through the intro the squares are, 0..1. They are whole at 1.
    const state = { intro: 1 };
    // The colours of the theme on show, by level: at rest and under the pointer.
    let colours = pixels.colours[readTheme()];
    // Where each square goes, in device pixels from the canvas's top left, and how wide they all are.
    let squares = placeSquares(pixels, 0, 1);
    // Everything the placing depends on, as it last was.
    let laidOut = "";
    // The squares the pointer has lit just now, and for each of them: whether the pointer was on it at the
    // last look, whether it is on it at this one, and when it goes back once the pointer has left.
    const lit = new Uint8Array(pixels.count);
    const held = new Uint8Array(pixels.count);
    const under = new Uint8Array(pixels.count);
    const until = new Float64Array(pixels.count);
    let bright: number[] = [];
    // Where the pointer is on the screen, if it is on the page.
    let pointer: { x: number; y: number } | null = null;
    // Whether motion is welcome, whether any of the picture is on the screen, and whether the
    // squares are being stepped frame by frame just now.
    let moving = false;
    let onScreen = true;
    let ticking = false;
    let played = false;
    let intro: gsap.core.Tween | null = null;
    let timer = 0;

    /** Fills one square in its level's colour: the one for under the pointer, or the one at rest. */
    const fill = (index: number, lifted: boolean) => {
      context.fillStyle = (lifted ? colours.pointer : colours.rest)[pixels.level[index]];
      context.fillRect(squares.x[index], squares.y[index], squares.size, squares.size);
    };

    /** The whole picture, as far as the intro has brought it. No square is lit when this runs. */
    const drawAll = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < pixels.count; index++) {
        const alpha = state.intro < 1 ? introAlpha(state.intro, pixels.order[index]) : 1;
        if (alpha <= 0) continue;
        context.globalAlpha = alpha;
        fill(index, false);
      }
      context.globalAlpha = 1;
    };

    /** Lets go of every square the pointer has lit. They are drawn as they are by whatever draws next. */
    const release = () => {
      lit.fill(0);
      held.fill(0);
      bright = [];
    };

    // Each frame while squares are waiting to go back: those near the pointer are lit, and those it
    // has left go back once they have lingered. Only squares that change colour are drawn. With
    // nothing left waiting, this stops.
    const step = () => {
      const now = performance.now();
      const near: number[] = [];
      if (pointer) {
        const box = canvas.getBoundingClientRect();
        if (box.width > 0) {
          const x = ((pointer.x - box.left) / box.width) * pixels.cols;
          const y = ((pointer.y - box.top) / box.height) * pixels.rows;
          near.push(...cellsNear(pixels, x, y));
        }
      }
      for (const index of near) {
        // A level whose colour is the same under the pointer has nothing to draw.
        const level = pixels.level[index];
        if (colours.pointer[level] === colours.rest[level]) continue;
        under[index] = 1;
        if (lit[index]) continue;
        lit[index] = 1;
        held[index] = 1;
        bright.push(index);
        fill(index, true);
      }
      let waiting = false;
      for (let k = bright.length - 1; k >= 0; k--) {
        const index = bright[k];
        if (under[index]) {
          held[index] = 1;
        } else if (held[index]) {
          // The pointer has just left it. It lingers from now.
          held[index] = 0;
          until[index] = now + LINGER;
          waiting = true;
        } else if (now >= until[index]) {
          lit[index] = 0;
          fill(index, false);
          bright[k] = bright[bright.length - 1];
          bright.pop();
        } else {
          waiting = true;
        }
      }
      for (const index of near) under[index] = 0;
      if (!waiting) {
        gsap.ticker.remove(step);
        ticking = false;
      }
    };
    /**
     * Looks at the pointer on the next frame, if the squares may answer it. A picture that is out
     * of sight with no square lit has nothing to do.
     */
    const wake = () => {
      if (ticking || !moving || state.intro < 1 || squares.size === 0) return;
      if (!onScreen && bright.length === 0) return;
      ticking = true;
      gsap.ticker.add(step);
    };

    /**
     * Sizes the canvas to the grid and puts it in the middle of its place, if anything about that
     * has changed. The canvas starts on a whole device pixel of the page and holds exactly the
     * device pixels it covers, so the browser shows it as it is.
     */
    const layout = () => {
      const box = place.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const ratio = window.devicePixelRatio || 1;
      const cell = cellSize(box.width, box.height, pixels.cols, pixels.rows);
      const wide = Math.round(pixels.cols * cell * ratio);
      const tall = Math.round(pixels.rows * cell * ratio);
      // Where the place is on the page, and from there the grid's corner, on a whole pixel of the
      // page: a CSS pixel where each of those is a whole number of device pixels, else a device pixel.
      const grain = Number.isInteger(ratio) ? 1 : ratio;
      const pageX = box.left + window.scrollX;
      const pageY = box.top + window.scrollY;
      const left = Math.round((pageX + (box.width - wide / ratio) / 2) * grain) / grain - pageX;
      const top = Math.round((pageY + (box.height - tall / ratio) / 2) * grain) / grain - pageY;
      const key = [cell, ratio, left.toFixed(3), top.toFixed(3)].join();
      if (key === laidOut) return;
      laidOut = key;

      canvas.width = wide;
      canvas.height = tall;
      canvas.style.left = `${left}px`;
      canvas.style.top = `${top}px`;
      canvas.style.width = `${wide / ratio}px`;
      canvas.style.height = `${tall / ratio}px`;
      // Nothing is ever scaled on this canvas. This says so, should anything come to be.
      context.imageSmoothingEnabled = false;
      squares = placeSquares(pixels, cell, ratio);
      release();
      drawAll();
      wake();
    };

    // The canvas never gets a pointer event itself: the text in front covers the hero. The window does.
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer = { x: event.clientX, y: event.clientY };
      wake();
    };
    const leave = () => {
      pointer = null;
      wake();
    };

    layout();

    // Where motion is welcome the squares fade in, once, and then answer the pointer.
    const media = gsap.matchMedia();
    media.add(motionOK, () => {
      moving = true;
      if (!played) {
        played = true;
        state.intro = 0;
        drawAll();
        intro = gsap.to(state, { intro: 1, duration: INTRO_SECONDS, ease: "none", onUpdate: drawAll, onComplete: wake });
      }
      window.addEventListener("pointermove", move, { passive: true });
      // The page moves under a pointer that stays where it is.
      window.addEventListener("scroll", wake, { passive: true });
      document.documentElement.addEventListener("pointerleave", leave);

      return () => {
        moving = false;
        intro?.kill();
        gsap.ticker.remove(step);
        ticking = false;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("scroll", wake);
        document.documentElement.removeEventListener("pointerleave", leave);
        pointer = null;
        // The picture as it is, with no motion.
        state.intro = 1;
        release();
        drawAll();
      };
    });

    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(layout, SETTLE);
    };
    const sized = new ResizeObserver(settle);
    sized.observe(place);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    });
    seen.observe(place);
    // The other theme has its own colours. The picture is drawn again in them, where it is.
    const stopTheme = subscribeToTheme(() => {
      colours = pixels.colours[readTheme()];
      release();
      drawAll();
      wake();
    });
    // Zooming changes the device pixels to a CSS pixel without always changing the size of the place.
    window.addEventListener("resize", settle, { passive: true });

    return () => {
      window.clearTimeout(timer);
      sized.disconnect();
      seen.disconnect();
      stopTheme();
      window.removeEventListener("resize", settle);
      media.revert();
    };
  }, []);

  return <canvas ref={ref} role="img" aria-label={label} />;
}
