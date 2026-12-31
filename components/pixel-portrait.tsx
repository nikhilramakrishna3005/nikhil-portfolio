"use client";

import { useEffect, useRef } from "react";
import { arrivals, arrivalsBehind, ASSEMBLE_SECONDS, STEP_MOST } from "@/lib/flow/flow";
import { gsap, motionOK } from "@/lib/motion";
import { holdOpening, whenSet, type Opening } from "@/lib/opening";
import {
  mainCell,
  mainSquaresTaken,
  setMainCell,
  showMainSquares,
  watchMainCell,
  watchMainSquaresTaken,
  type MainSquares,
} from "@/lib/portrait/main-picture";
import {
  cellSize,
  cellsNear,
  fineCell,
  fineTop,
  HOME,
  HOVER_REACH,
  INTRO_SECONDS,
  introAlpha,
  placeCells,
  placeFine,
  placeSquares,
  pushAt,
  REPEL_PUSH,
  REPEL_SCAN,
  repelScale,
  springSpeed,
} from "@/lib/portrait/pixels";
import { drawings, places, type DrawingName } from "@/lib/portrait/picture";
import { readTheme, subscribeToTheme } from "@/lib/theme";

type Props = {
  /** Read out in place of the picture. Without one the canvas is hidden from screen readers: the page says it in words. */
  label?: string;
  /** What is drawn: the portrait, or his role in the same squares. */
  picture?: DrawingName;
  /**
   * How the squares appear. "load": in no order, as the page loads. "seen": the same, when a
   * picture further down the page first comes on screen. "assemble" is the hero's: the picture
   * comes together as the page loads, each square drawn from the moment it lands in its place,
   * while ParticleFlow draws the squares still on their way. Its clock starts once the hero is
   * set up and the page has nothing else to do, and until it is over the rest of the page waits:
   * see lib/opening.ts. "none": they are simply there.
   * Everything else about the picture is the same.
   */
  intro?: "load" | "seen" | "assemble" | "none";
  /**
   * How far the pointer reaches into the picture and pushes its squares. "full" is the hero's: the
   * lengths as they are written, in pixels. That picture is the page's main one: the particle
   * field takes its squares over as the page scrolls. "scaled" is for any other picture, at a
   * cell of its own: the same lengths in cells, so the pointer opens the same share of it as it
   * does of the hero's. Smaller cells are pushed less, larger ones more.
   */
  pointer?: "full" | "scaled";
};

/** Milliseconds the layout has to hold still before the squares are placed again. */
const SETTLE = 150;
/** Milliseconds a square stays brighter after the pointer has left it. */
const LINGER = 140;
/**
 * CSS pixels of canvas left clear on each side of the grid, for squares the pointer pushes out of
 * it. Twice the push, because a square on a spring swings past where it is going. Less, by as much
 * as the push is, in a picture where that is scaled.
 */
const ROOM = REPEL_PUSH * 2;
/** A sixtieth of a second, in milliseconds: the frame the spring's numbers are written for. */
const FRAME = 1000 / 60;
/** With `intro="seen"`, the squares appear once this share of the picture's place is on screen. */
const SEEN = 0.35;

/**
 * The hero's portrait: the squares of portrait-pixels.json on a canvas, in the middle of the place
 * the page gives it. Nothing is painted behind the squares, so the page's flutes show between
 * them. The canvas is the grid and some clear room around it.
 *
 * Every square lies on whole device pixels and is filled in one colour of the theme's palette, so
 * its edges are never smoothed. The squares appear in no order when the page loads, or when the
 * picture first comes on screen if it is asked to wait for that. The hero's come together instead:
 * they fly in from the left, and each is drawn here once it has landed. After that they answer the
 * pointer, or a finger moving on the screen:
 *   - those within three cells of it are drawn in their palette's colour for that: a step brighter
 *     on the dark theme, a step darker on the light one;
 *   - those within 90 pixels of it are pushed away from it, and are drawn in that colour for as
 *     long as they are out of place. Each has a home, its cell, and goes back to it on a spring.
 *     A picture drawn at another cell, such as the portrait in Contact or his role under the
 *     hero's, is asked to scale that reach and the push to its own cells.
 * Only the part of the canvas where something changed is drawn again, and nothing runs once every
 * square has arrived. Where motion is not welcome the picture is simply drawn.
 *
 * The hero's picture also hands its squares out, as they are drawn, through lib/portrait/main-picture.
 * As the page scrolls the particle field draws them in its place and carries them off. For as long
 * as it has them this one lets go of the pointer, so its squares are at home when they come back.
 *
 * His role is drawn the same way under the hero's portrait, on a canvas of its own. Its lettering
 * has cells too small to be whole CSS pixels, so it is given a place instead: a box measured in
 * larger cells of the place's own, which the page is laid out by. The lettering is drawn in the
 * middle of that place and as wide as it, at the nearest cell that is a whole number of device
 * pixels, and never wider than the place's max-width. Its last squares end where the place's would,
 * so the text under it is as far from it as ever. The pointer reaches into it as far as it
 * would at the place's cell, so it opens the same share of the role whatever it is drawn in. Both
 * canvases follow the same pointer, so near both they move together.
 *
 * On the light theme the portrait has his hair behind it: the cells inside the outline of his hair
 * and head are filled, on a second canvas under the squares, so his face is paper in a dark shape.
 * That shape holds still: the pointer moves the picture's squares over it. It appears as the
 * squares do, cell by cell, and in the hero it fades as the page starts to scroll, while the
 * particle field takes the squares.
 */
export function PixelPortrait({ label, picture: name = "portrait", intro: when = "load", pointer: reach = "full" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const place = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    if (!canvas || !place || !context) return;

    const pixels = drawings[name];
    // A picture drawn finer than its place is measured: the cells its place has across and down.
    const spot = places[name];
    // The outline behind the picture, if it has one, and the canvas it is filled in on: under the squares, and never read out.
    const backing = pixels.backing;
    const back = backing ? document.createElement("canvas") : null;
    const behind = back?.getContext("2d") ?? null;
    if (back) {
      back.className = "pixel-backing";
      back.setAttribute("aria-hidden", "true");
      place.insertBefore(back, canvas);
    }

    // How far through the intro the squares are, 0..1. They are whole at 1.
    const state = { intro: 1 };
    // The colours of the theme on show, by tone: at rest and under the pointer. And what it fills the outline with, if it does.
    let colours = pixels.colours[readTheme()];
    let fill = backing?.fill[readTheme()];
    // How wide the squares are, in device pixels, and how many of those make a CSS pixel.
    let size = 0;
    let ratio = 1;
    // The side of a cell, in CSS pixels, and the clear room around the grid, in device pixels.
    let cell = 0;
    let room = 0;
    // The pointer's reach and push here against the hero's: 1 in the hero, and in any other picture as its cell is to the hero's.
    const scaled = reach === "scaled";
    let scale = 1;
    // How many cells from the pointer a square is lit: more of them where the cells are finer than the picture's place.
    let glow = HOVER_REACH;
    // Where each square's home is on the canvas, in device pixels from its top left.
    const baseX = new Int32Array(pixels.count);
    const baseY = new Int32Array(pixels.count);
    // The middle of each square, in CSS pixels from the grid's top left: at home, and where it is now.
    const homeX = new Float32Array(pixels.count);
    const homeY = new Float32Array(pixels.count);
    const nowX = new Float32Array(pixels.count);
    const nowY = new Float32Array(pixels.count);
    // How fast each is going, in CSS pixels a frame.
    const speedX = new Float32Array(pixels.count);
    const speedY = new Float32Array(pixels.count);
    // The squares that are not at home, or are held away from it by the pointer.
    const isOut = new Uint8Array(pixels.count);
    let out: number[] = [];
    // Each square as it was last drawn: where, in device pixels, and whether in its pointer colour.
    const shownX = new Int32Array(pixels.count);
    const shownY = new Int32Array(pixels.count);
    const shownLifted = new Uint8Array(pixels.count);
    // The outline's cells with no square: where each has its square on the canvas, in device pixels. And every cell's own edges.
    let hairX: Int32Array = new Int32Array(0);
    let hairY: Int32Array = new Int32Array(0);
    let edgeX: Int32Array = new Int32Array(0);
    let edgeY: Int32Array = new Int32Array(0);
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
    // Whether the intro is waiting for the picture to come on screen.
    let due = false;
    let intro: gsap.core.Tween | null = null;
    let timer = 0;
    // A picture that comes together: when each square lands, the seconds since it began, below 0
    // when it is not under way, and how many squares have landed and been drawn.
    const flight = when === "assemble" ? arrivals(pixels) : null;
    const hairFlight = flight && backing ? arrivalsBehind(pixels, backing) : null;
    let landing = -1;
    let landed = 0;
    let hairLanded = 0;
    // That picture's opening, from when it is held until it is over, and what calls its start off while it waits.
    let opening: Opening | null = null;
    let stopWaiting: (() => void) | null = null;
    // The hero's picture: its squares as they are drawn, for the particle field, and whether that has them just now.
    const live: MainSquares | null = scaled
      ? null
      : { canvas, ratio: 1, cell: 0, size: 0, homeX: baseX, homeY: baseY, x: shownX, y: shownY, lifted: shownLifted, intro: 1, landing: -1 };
    let taken = !scaled && mainSquaresTaken();
    /** Says that the squares are drawn differently now, if anything is listening. */
    const drawn = () => {
      if (!live || live.size === 0) return;
      live.intro = state.intro;
      live.landing = landing;
      showMainSquares(live, "drawn");
    };

    /** The colour a square was last drawn in: its tone's, for under the pointer or at rest. */
    const colourOf = (index: number) => (shownLifted[index] ? colours.pointer : colours.rest)[pixels.tone[index]];
    /** How much of a square is there, as far as the intro has brought the picture: all of it once that is over. */
    const alphaOf = (index: number) => {
      if (state.intro >= 1) return 1;
      if (flight) return landing >= flight.at[index] ? 1 : 0;
      return introAlpha(state.intro, pixels.order[index]);
    };

    /** How much of a cell of the outline that has no square is there: it appears as the squares do. */
    const hairAlphaOf = (k: number) => {
      if (state.intro >= 1 || !backing) return 1;
      if (hairFlight) return landing >= hairFlight.at[k] ? 1 : 0;
      return introAlpha(state.intro, backing.order[k]);
    };
    /** One cell of the outline, filled from edge to edge in the colour of the gaps. */
    const fillCell = (col: number, row: number) => {
      behind?.fillRect(room + edgeX[col], room + edgeY[row], edgeX[col + 1] - edgeX[col], edgeY[row + 1] - edgeY[row]);
    };
    /**
     * The outline behind the picture, as far as the intro has brought it: every cell inside it
     * filled, and over that a square in each cell that has none of the picture's. On a theme that
     * does not fill it, nothing.
     */
    const drawBacking = () => {
      if (!back || !behind || !backing) return;
      behind.clearRect(0, 0, back.width, back.height);
      hairLanded = 0;
      if (hairFlight) while (hairLanded < backing.count && hairFlight.at[hairFlight.order[hairLanded]] <= landing) hairLanded++;
      if (!fill || size === 0) return;
      behind.fillStyle = fill.gap;
      for (let index = 0; index < pixels.count; index++) {
        if (!backing.inside[pixels.row[index] * pixels.cols + pixels.col[index]]) continue;
        const alpha = alphaOf(index);
        if (alpha <= 0) continue;
        behind.globalAlpha = alpha;
        fillCell(pixels.col[index], pixels.row[index]);
      }
      for (let k = 0; k < backing.count; k++) {
        const alpha = hairAlphaOf(k);
        if (alpha <= 0) continue;
        behind.globalAlpha = alpha;
        fillCell(backing.col[k], backing.row[k]);
      }
      behind.fillStyle = fill.square;
      for (let k = 0; k < backing.count; k++) {
        const alpha = hairAlphaOf(k);
        if (alpha <= 0) continue;
        behind.globalAlpha = alpha;
        behind.fillRect(hairX[k], hairY[k], size, size);
      }
      behind.globalAlpha = 1;
    };

    /** The whole picture, each square where it is, as far as the intro has brought it. */
    const drawAll = () => {
      drawBacking();
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < pixels.count; index++) {
        const alpha = alphaOf(index);
        if (alpha <= 0) continue;
        context.globalAlpha = alpha;
        context.fillStyle = colourOf(index);
        context.fillRect(shownX[index], shownY[index], size, size);
      }
      context.globalAlpha = 1;
      drawn();
    };

    /**
     * One part of the picture again, given in device pixels: cleared, and then every square that
     * reaches into it, in the order drawAll draws them, so squares that overlap do so the same way.
     * Nothing outside the part is touched.
     */
    const drawPart = (left: number, top: number, right: number, bottom: number) => {
      context.clearRect(left, top, right - left, bottom - top);
      let colour = "";
      for (let index = 0; index < pixels.count; index++) {
        const x = shownX[index];
        const y = shownY[index];
        if (x >= right || y >= bottom || x + size <= left || y + size <= top) continue;
        const next = colourOf(index);
        if (next !== colour) context.fillStyle = colour = next;
        const x0 = Math.max(x, left);
        const y0 = Math.max(y, top);
        context.fillRect(x0, y0, Math.min(x + size, right) - x0, Math.min(y + size, bottom) - y0);
      }
    };

    /** Puts every square at home, at rest, in its colour at rest. Whatever draws next shows it. */
    const release = () => {
      lit.fill(0);
      held.fill(0);
      bright = [];
      nowX.set(homeX);
      nowY.set(homeY);
      speedX.fill(0);
      speedY.fill(0);
      isOut.fill(0);
      out = [];
      shownX.set(baseX);
      shownY.set(baseY);
      shownLifted.fill(0);
    };

    // Each frame while any square is on its way: those near the pointer are lit and pushed, those
    // it has left go back, and the part of the picture that changed is drawn again. With every
    // square arrived and none waiting to go dark, this stops.
    const step = (_time: number, elapsed: number) => {
      const now = performance.now();
      // How much of a sixtieth of a second this frame is. A stall is not made up in one leap.
      const frames = Math.min(Math.max(elapsed / FRAME, 0.25), 2);
      // The pointer, in CSS pixels from the grid's top left.
      let here = false;
      let px = 0;
      let py = 0;
      // While the particle field has the squares the pointer holds none of them here.
      if (pointer && !taken) {
        const box = canvas.getBoundingClientRect();
        if (box.width > 0) {
          here = true;
          px = pointer.x - box.left - room / ratio;
          py = pointer.y - box.top - room / ratio;
        }
      }
      // The squares to look at again for drawing. One may be in here twice: the second look finds nothing new.
      const look: number[] = [];

      // Lit: within three cells of the pointer, and for a moment after it has left.
      const near = here ? cellsNear(pixels, px / cell, py / cell, glow) : [];
      for (const index of near) {
        // A tone whose colour is the same under the pointer has nothing to draw.
        const tone = pixels.tone[index];
        if (colours.pointer[tone] === colours.rest[tone]) continue;
        under[index] = 1;
        if (lit[index]) continue;
        lit[index] = 1;
        held[index] = 1;
        bright.push(index);
        look.push(index);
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
          look.push(index);
          bright[k] = bright[bright.length - 1];
          bright.pop();
        } else {
          waiting = true;
        }
      }
      for (const index of near) under[index] = 0;

      // Pushed: the squares at home that the pointer has come near enough to move join those already out.
      if (here) {
        const scan = REPEL_SCAN * scale;
        const lastCol = Math.min(Math.floor((px + scan) / cell), pixels.cols - 1);
        const lastRow = Math.min(Math.floor((py + scan) / cell), pixels.rows - 1);
        for (let r = Math.max(Math.floor((py - scan) / cell), 0); r <= lastRow; r++) {
          for (let c = Math.max(Math.floor((px - scan) / cell), 0); c <= lastCol; c++) {
            const index = pixels.at[r * pixels.cols + c];
            if (index < 0 || isOut[index]) continue;
            if (pushAt(Math.hypot(homeX[index] - px, homeY[index] - py), scale) <= 0) continue;
            isOut[index] = 1;
            out.push(index);
          }
        }
      }
      // Every square that is out goes a frame along its spring: to its place away from the pointer,
      // or home. One that has arrived home is out no longer.
      let travelling = false;
      for (let k = out.length - 1; k >= 0; k--) {
        const index = out[k];
        let toX = homeX[index];
        let toY = homeY[index];
        let pushed = false;
        if (here) {
          const dx = toX - px;
          const dy = toY - py;
          const distance = Math.hypot(dx, dy);
          const push = pushAt(distance, scale);
          if (push > 0) {
            pushed = true;
            // Away from the pointer, along the line from it to the square's home. Right under it: up.
            toX += distance > 0 ? (dx / distance) * push : 0;
            toY += distance > 0 ? (dy / distance) * push : -push;
          }
        }
        speedX[index] = springSpeed(speedX[index], toX - nowX[index], frames);
        speedY[index] = springSpeed(speedY[index], toY - nowY[index], frames);
        nowX[index] += speedX[index] * frames;
        nowY[index] += speedY[index] * frames;
        const arrived =
          Math.abs(toX - nowX[index]) < HOME &&
          Math.abs(toY - nowY[index]) < HOME &&
          Math.abs(speedX[index]) < HOME &&
          Math.abs(speedY[index]) < HOME;
        if (arrived) {
          nowX[index] = toX;
          nowY[index] = toY;
          speedX[index] = 0;
          speedY[index] = 0;
          if (!pushed) {
            isOut[index] = 0;
            out[k] = out[out.length - 1];
            out.pop();
          }
        } else {
          travelling = true;
        }
        look.push(index);
      }

      // Drawing. A square is drawn on whole device pixels, and in its pointer colour while it is
      // lit or drawn out of place. The part that holds every change, before and after, is drawn again.
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (const index of look) {
        const x = baseX[index] + Math.round((nowX[index] - homeX[index]) * ratio);
        const y = baseY[index] + Math.round((nowY[index] - homeY[index]) * ratio);
        const lifted = lit[index] || x !== baseX[index] || y !== baseY[index] ? 1 : 0;
        if (x === shownX[index] && y === shownY[index] && lifted === shownLifted[index]) continue;
        left = Math.min(left, x, shownX[index]);
        top = Math.min(top, y, shownY[index]);
        right = Math.max(right, x, shownX[index]);
        bottom = Math.max(bottom, y, shownY[index]);
        shownX[index] = x;
        shownY[index] = y;
        shownLifted[index] = lifted;
      }
      if (right >= left) {
        drawPart(Math.max(left, 0), Math.max(top, 0), Math.min(right + size, canvas.width), Math.min(bottom + size, canvas.height));
        drawn();
      }

      if (!waiting && !travelling) {
        gsap.ticker.remove(step);
        ticking = false;
      }
    };
    /**
     * Looks at the pointer on the next frame, if the squares may answer it. A picture that is out
     * of sight with no square lit or out of place has nothing to do.
     */
    const wake = () => {
      if (ticking || !moving || state.intro < 1 || size === 0) return;
      if (!onScreen && bright.length === 0 && out.length === 0) return;
      ticking = true;
      gsap.ticker.add(step);
    };

    /**
     * Sizes the canvas to the grid and the room around it, and puts the grid in the middle of its
     * place, if anything about that has changed. The grid starts on a whole device pixel of the
     * page, and the canvas holds exactly the device pixels it covers, so the browser shows it as it is.
     */
    const layout = () => {
      const box = place.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const pixelRatio = window.devicePixelRatio || 1;
      // A picture with a place is drawn at a whole number of device pixels to a cell: as wide as its
      // place, or nearly, and no wider than the place may ever be. Any other, at whole CSS pixels.
      const most = spot ? parseFloat(getComputedStyle(place).maxWidth) : NaN;
      const fine = spot ? fineCell(box.width, pixels.cols, pixelRatio, Number.isFinite(most) ? most : Infinity) : 0;
      const side = fine ? fine / pixelRatio : cellSize(box.width, box.height, pixels.cols, pixels.rows);
      const wide = fine ? pixels.cols * fine : Math.round(pixels.cols * side * pixelRatio);
      const tall = fine ? pixels.rows * fine : Math.round(pixels.rows * side * pixelRatio);
      // The cell the pointer's lengths go by: the picture's own, or its place's.
      const unit = spot ? box.width / spot.cols : side;
      // Where the place is on the page, and from there the grid's corner, on a whole pixel of the
      // page: a CSS pixel where each of those is a whole number of device pixels, else a device pixel.
      const grain = Number.isInteger(pixelRatio) ? 1 : pixelRatio;
      const pageX = box.left + window.scrollX;
      const pageY = box.top + window.scrollY;
      const left = Math.round((pageX + (box.width - wide / pixelRatio) / 2) * grain) / grain - pageX;
      // In the middle of its place, down as across. A picture with a place ends where the place's own squares would.
      const under = fine && spot ? fineTop(pixels, fine, pixelRatio, spot.rows, unit) : (box.height - tall / pixelRatio) / 2;
      const top = Math.round((pageY + under) * grain) / grain - pageY;
      // The hero's picture is the measure. Any other takes its reach and push from the two cells.
      if (!scaled) setMainCell(side);
      const pushed = scaled ? repelScale(unit, mainCell()) : 1;
      const key = [side, pixelRatio, left.toFixed(3), top.toFixed(3), pushed, unit.toFixed(3)].join();
      if (key === laidOut) return;
      laidOut = key;

      ratio = pixelRatio;
      cell = side;
      scale = pushed;
      glow = side > 0 ? (HOVER_REACH * unit) / side : HOVER_REACH;
      // The room is a whole number of device pixels, so the grid stays where it would be without it.
      // Where a CSS pixel is a whole number of device pixels, the room and the canvas are whole CSS
      // pixels as well: given half a pixel, a browser may stretch the canvas to the next whole one,
      // and one row of squares with it. What that adds is clear room at the right and the foot.
      const whole = Number.isInteger(ratio) ? ratio : 1;
      room = Math.ceil((ROOM * scale * ratio) / whole) * whole;
      canvas.width = Math.ceil((wide + room * 2) / whole) * whole;
      canvas.height = Math.ceil((tall + room * 2) / whole) * whole;
      canvas.style.left = `${left - room / ratio}px`;
      canvas.style.top = `${top - room / ratio}px`;
      canvas.style.width = `${canvas.width / ratio}px`;
      canvas.style.height = `${canvas.height / ratio}px`;
      // Nothing is ever scaled on this canvas. This says so, should anything come to be.
      context.imageSmoothingEnabled = false;
      const squares = fine ? placeFine(pixels, fine) : placeSquares(pixels, cell, ratio);
      size = squares.size;
      // The outline's canvas lies exactly under this one, and its cells on the same device pixels.
      if (back && backing) {
        back.width = canvas.width;
        back.height = canvas.height;
        for (const property of ["left", "top", "width", "height"] as const) back.style[property] = canvas.style[property];
        const hairs = placeSquares(pixels, cell, ratio, backing);
        hairX = hairs.x.map((x) => x + room);
        hairY = hairs.y.map((y) => y + room);
        ({ x: edgeX, y: edgeY } = placeCells(pixels, cell, ratio));
      }
      for (let index = 0; index < pixels.count; index++) {
        baseX[index] = squares.x[index] + room;
        baseY[index] = squares.y[index] + room;
        homeX[index] = (squares.x[index] + size / 2) / ratio;
        homeY[index] = (squares.y[index] + size / 2) / ratio;
      }
      release();
      if (live) {
        live.ratio = ratio;
        live.cell = cell;
        live.size = size;
        live.intro = state.intro;
        live.landing = landing;
        showMainSquares(live, "placed");
      }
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
    // A finger: the same while it moves on the screen, and the squares go back when it lifts.
    const touch = (event: TouchEvent) => {
      const finger = event.touches[0];
      if (!finger) return;
      pointer = { x: finger.clientX, y: finger.clientY };
      wake();
    };
    const lift = (event: TouchEvent) => {
      if (event.touches.length === 0) leave();
    };

    layout();

    /** The picture is whole: every square at home, and from here on they answer the pointer. The rest of the page may start. */
    const whole = () => {
      gsap.ticker.remove(assemble);
      stopWaiting?.();
      stopWaiting = null;
      window.removeEventListener("scroll", leftEarly);
      landing = -1;
      state.intro = 1;
      drawAll();
      opening?.over();
      opening = null;
      wake();
    };
    /** The page has started to scroll before the picture was whole: it is whole at once. */
    const leftEarly = () => {
      if (window.scrollY <= 0) return;
      played = true;
      whole();
    };
    // Each frame while the picture comes together: the squares that have landed since the last one
    // are drawn, at home and whole. A frame never counts for more than a moment, so a busy page
    // slows the picture down and never skips it, and a page nobody is looking at waits.
    const assemble = (_time: number, elapsed: number) => {
      if (!flight || document.hidden) return;
      landing = Math.min(landing + Math.min(Math.max(elapsed, 0) / 1000, STEP_MOST), ASSEMBLE_SECONDS);
      if (landing >= ASSEMBLE_SECONDS) return whole();
      state.intro = landing / ASSEMBLE_SECONDS;
      context.globalAlpha = 1;
      const filling = behind && backing && fill ? fill : null;
      if (filling && behind) behind.fillStyle = filling.gap;
      while (landed < pixels.count && flight.at[flight.order[landed]] <= landing) {
        const index = flight.order[landed++];
        context.fillStyle = colourOf(index);
        context.fillRect(shownX[index], shownY[index], size, size);
        // Its cell of the outline lands with it.
        if (filling && backing?.inside[pixels.row[index] * pixels.cols + pixels.col[index]]) fillCell(pixels.col[index], pixels.row[index]);
      }
      // And the cells of the outline that have no square land by the same rule, each whole.
      if (hairFlight && backing) {
        while (hairLanded < backing.count && hairFlight.at[hairFlight.order[hairLanded]] <= landing) {
          const k = hairFlight.order[hairLanded++];
          if (!filling || !behind) continue;
          fillCell(backing.col[k], backing.row[k]);
          behind.fillStyle = filling.square;
          behind.fillRect(hairX[k], hairY[k], size, size);
          behind.fillStyle = filling.gap;
        }
      }
      drawn();
    };

    /** The squares appear: in no order, or flying in to land one by one. */
    const appear = () => {
      due = false;
      played = true;
      if (flight) {
        landing = 0;
        landed = 0;
        hairLanded = 0;
        gsap.ticker.add(assemble);
        // What moves with the picture is told its clock has started, after the picture's own step
        // is in line: each frame the picture moves on first, and the rest is drawn to match.
        opening?.begun();
        // Scrolled away from already: the particle field has the squares, and they are whole.
        if (taken) whole();
        return;
      }
      intro = gsap.to(state, { intro: 1, duration: INTRO_SECONDS, ease: "none", onUpdate: drawAll, onComplete: wake });
    };

    /**
     * The picture that comes together waits for its moment: until the hero is set up, a frame of
     * it has been drawn and the thread is free. It holds the opening from now, so nothing else on
     * the page starts work under it. A page that is scrolled away from already has nothing to play.
     */
    const wait = () => {
      if (taken || window.scrollY > 0) {
        played = true;
        whole();
        return;
      }
      opening = holdOpening();
      window.addEventListener("scroll", leftEarly, { passive: true });
      stopWaiting = whenSet(() => {
        stopWaiting = null;
        appear();
      });
    };

    // Where motion is welcome the squares fade in, once, and then answer the pointer.
    const media = gsap.matchMedia();
    media.add(motionOK, () => {
      moving = true;
      if (when === "none") played = true;
      if (!played) {
        state.intro = 0;
        drawAll();
        if (when === "seen") due = true;
        else if (flight) wait();
        else appear();
      }
      window.addEventListener("pointermove", move, { passive: true });
      // The page moves under a pointer that stays where it is.
      window.addEventListener("scroll", wake, { passive: true });
      document.documentElement.addEventListener("pointerleave", leave);
      window.addEventListener("touchmove", touch, { passive: true });
      window.addEventListener("touchend", lift, { passive: true });
      window.addEventListener("touchcancel", lift, { passive: true });

      return () => {
        moving = false;
        due = false;
        intro?.kill();
        gsap.ticker.remove(assemble);
        stopWaiting?.();
        stopWaiting = null;
        window.removeEventListener("scroll", leftEarly);
        landing = -1;
        opening?.over();
        opening = null;
        gsap.ticker.remove(step);
        ticking = false;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("scroll", wake);
        document.documentElement.removeEventListener("pointerleave", leave);
        window.removeEventListener("touchmove", touch);
        window.removeEventListener("touchend", lift);
        window.removeEventListener("touchcancel", lift);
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
    const seen = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        onScreen = entry.isIntersecting;
        if (due && entry.intersectionRatio >= SEEN) appear();
        wake();
      },
      { threshold: [0, SEEN] },
    );
    seen.observe(place);
    // The other theme has its own colours. The picture is drawn again in them, each square where it is.
    const stopTheme = subscribeToTheme(() => {
      colours = pixels.colours[readTheme()];
      fill = backing?.fill[readTheme()];
      drawAll();
      wake();
    });
    // Zooming changes the device pixels to a CSS pixel without always changing the size of the place.
    window.addEventListener("resize", settle, { passive: true });
    // Any other picture is laid out again when the hero's cell changes, which its own place may not show.
    const stopWatching = scaled
      ? watchMainCell(layout)
      : watchMainSquaresTaken((away) => {
          taken = away;
          // The page has started to scroll before the picture was whole: it is whole at once.
          if (away && (landing >= 0 || opening)) {
            played = true;
            whole();
          }
          wake();
        });

    return () => {
      stopWatching();
      if (!scaled) {
        setMainCell(0);
        showMainSquares(null);
      }
      window.clearTimeout(timer);
      sized.disconnect();
      seen.disconnect();
      stopTheme();
      window.removeEventListener("resize", settle);
      media.revert();
      back?.remove();
    };
  }, [name, when, reach]);

  return label ? <canvas ref={ref} role="img" aria-label={label} /> : <canvas ref={ref} aria-hidden="true" />;
}
