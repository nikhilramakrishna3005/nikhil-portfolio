"use client";

import { useEffect, useRef } from "react";
import {
  arrivals,
  clamp01,
  cometAlpha,
  flightOf,
  laneOf,
  makeDots,
  makeFlight,
  makePulses,
  neckFlare,
  noPulses,
  PARTING,
  PHONE_DOTS,
  PHONE_LINES,
  PHONE_VORTEX,
  POINTER_LIFT,
  POINTER_REACH,
  pushOf,
  readPulses,
  RIBBON_DOTS,
  RIBBON_GLOW_FROM,
  RIBBON_LINES,
  ribbonFlare,
  ribbonGlow,
  ribbonLines,
  scanLight,
  scanOf,
  seedTiles,
  seedVortex,
  stepRibbon,
  stepVortex,
  STEP_MOST,
  STILL_AT,
  STREAK_FROM,
  STREAK_LENGTH,
  streakAlpha,
  TAP_SECONDS,
  TAPS_KEPT,
  VORTEX_COUNT,
  type FlowFrame,
} from "@/lib/flow/flow";
import { bandAlpha, flowFrame, placeRule, ruleAlpha, type Obstacle, type Rule } from "@/lib/flow/frame";
import { FLOW_PALETTES } from "@/lib/flow/palette";
import { gsap, motionOK } from "@/lib/motion";
import { mainSquares, mainSquaresTaken, watchMainSquares, type MainSquares } from "@/lib/portrait/main-picture";
import { picture } from "@/lib/portrait/picture";
import { squareIn } from "@/lib/portrait/pixels";
import { readTheme, subscribeToTheme } from "@/lib/theme";

/** Device pixels to a CSS pixel on the canvas, at most. Past it the dots gain nothing and every frame costs more. */
const RATIO_MOST = 2;
/** A hero narrower than this is a phone's, and draws fewer particles. */
const PHONE_BELOW = 640;
/** Strengths are drawn in this many steps, so everything of one colour and strength goes to the canvas together. */
const LEVELS = 32;
/** Nothing fainter than this is drawn. */
const FAINT = 0.004;

/*
 * What is drawn, in the order it is drawn: each is one colour of the palette. A streak lies under
 * the dot that throws it, and a spark over the red dots around it.
 */
const STREAK = 0;
const DOT = 1;
const SPARK = 2;
const FLY_TRAIL = 3;
const FLY = 4;
const FLY_SPARK = 5;
/** A square of the portrait in its own colour: one for each level of the picture. */
const SQUARE = 6;
const SCAN = SQUARE + picture.colours.dark.rest.length;
const SCAN_STREAK = SCAN + 1;
const COLOURS = SCAN_STREAK + 1;

/** As many rectangles as one frame can ask for: every dot and its streak, and every square three times over. */
const CAPACITY = VORTEX_COUNT + 2 * RIBBON_LINES * RIBBON_DOTS + 3 * picture.count + 64;
/** As many glows: one to a few particles, and one to every third dot of the ribbon. */
const GLOWS = 1024;

/**
 * Rectangles waiting to be drawn, sorted as they come by colour and strength. Each is put on the
 * list of its kind; the lists are then drawn one after another, so the canvas is told a colour and
 * a strength once for each list and not once for each dot. Nothing is allocated after this is made.
 */
function makeBatch(context: CanvasRenderingContext2D) {
  const x = new Float32Array(CAPACITY);
  const y = new Float32Array(CAPACITY);
  const w = new Float32Array(CAPACITY);
  const h = new Float32Array(CAPACITY);
  const next = new Int32Array(CAPACITY);
  const heads = new Int32Array(COLOURS * LEVELS).fill(-1);
  let used = 0;

  return {
    put(colour: number, alpha: number, left: number, top: number, wide: number, tall: number) {
      const level = (alpha * LEVELS + 0.5) | 0;
      if (level <= 0 || used >= CAPACITY) return;
      const list = colour * LEVELS + (level > LEVELS ? LEVELS : level) - 1;
      x[used] = left;
      y[used] = top;
      w[used] = wide;
      h[used] = tall;
      next[used] = heads[list];
      heads[list] = used++;
    },
    /** Draws the colours from `from` up to `to`, and empties their lists. */
    flush(colours: string[], from: number, to: number) {
      for (let colour = from; colour < to; colour++) {
        let told = false;
        for (let level = 0; level < LEVELS; level++) {
          const list = colour * LEVELS + level;
          let at = heads[list];
          if (at < 0) continue;
          if (!told) {
            context.fillStyle = colours[colour];
            told = true;
          }
          context.globalAlpha = (level + 1) / LEVELS;
          for (; at >= 0; at = next[at]) context.fillRect(x[at], y[at], w[at], h[at]);
          heads[list] = -1;
        }
      }
    },
    /** Starts a new frame. */
    clear() {
      used = 0;
    },
  };
}

/** A round glow as a small picture, drawn once and stamped wherever a glow is wanted. */
function glowSprite(size: number, stops: [string, string, string]): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = size;
  const context = sprite.getContext("2d");
  if (!context) return sprite;
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, stops[0]);
  gradient.addColorStop(0.22, stops[1]);
  gradient.addColorStop(1, stops[2]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return sprite;
}

/** The comet's tail as a picture one pixel tall: nothing at its start, full at its head. */
function tailSprite(size: number, stops: [string, string]): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = 1;
  const context = sprite.getContext("2d");
  if (!context) return sprite;
  const gradient = context.createLinearGradient(0, 0, size, 0);
  gradient.addColorStop(0, stops[0]);
  gradient.addColorStop(1, stops[1]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, 1);
  return sprite;
}

/** The comet in the prototype's pixels: the length its line had, its tail, the glow about its head and the head itself. */
const COMET_LINE = 1640;
const COMET_TAIL = 134;
const COMET_GLOW = 29;
const COMET_HEAD = 4;

/**
 * Sets the flow going on its canvas, over the hero it lies in. What it returns stops it and lets
 * go of everything it held.
 */
function start(canvas: HTMLCanvasElement, hero: HTMLElement, context: CanvasRenderingContext2D): () => void {
  // The picture's squares: what makes each fly as it does, when it lands, and where its column is across the scan.
  const seeds = seedVortex();
  const tiles = seedTiles(picture.count);
  const flight = arrivals(picture);
  const lanes = Float64Array.from({ length: picture.cols }, (_, col) => laneOf(col, picture.cols));
  const scanned = new Float32Array(picture.cols);
  const flying = makeFlight();
  const pulses = makePulses();
  const batch = makeBatch(context);
  const glows = new Float32Array(GLOWS * 4);
  let glowing = 0;

  // The dots of the vortex and of the ribbon, as many as the screen is given.
  const vortex = makeDots(VORTEX_COUNT);
  let count = VORTEX_COUNT;
  let ribbon = ribbonLines();
  let ribbonDots = makeDots(ribbon.lines * ribbon.dots);

  // The theme's colours, in the order above, and its glows as pictures.
  let palette = FLOW_PALETTES[readTheme()];
  let colours: string[] = [];
  let glowLarge = canvas;
  let glowSmall = canvas;
  let tail = canvas;
  // The divider as a picture, drawn again only when it moves.
  const strip = document.createElement("canvas");

  // Where everything is: the hero on the page, the portrait's canvas in the hero, the flow's frame and the divider.
  let ratio = 1;
  let top = 0;
  let left = 0;
  let lead = 0;
  let ox = 0;
  let oy = 0;
  // How far into its cell a square of the portrait starts.
  let squareInset = 0;
  let frame: FlowFrame | null = null;
  let rule: Rule | null = null;

  // Seconds the flow has run, the moments of the latest clicks on that clock, and whether the
  // portrait has been seen coming together.
  let clock = 0;
  const taps: number[] = [];
  let began = false;
  // Whether the pointer is on the page, and where on the screen.
  let pointerOn = false;
  let pointerX = 0;
  let pointerY = 0;
  // Whether motion is welcome, whether any of the hero is on screen, how far the flow has faded
  // as the page scrolls away, and whether frames are being drawn.
  let moving = false;
  let onScreen = true;
  let parting = 0;
  let ticking = false;

  const paint = () => {
    palette = FLOW_PALETTES[readTheme()];
    const { rest } = picture.colours[readTheme()];
    colours = [palette.streak, palette.dot, palette.spark, palette.flyTrail, palette.fly, palette.flySpark, ...rest, palette.scan, palette.scanStreak];
    glowLarge = glowSprite(256, palette.glow);
    glowSmall = glowSprite(64, palette.glow);
    tail = tailSprite(128, palette.tail);
  };

  /** The divider, drawn once: a hairline from gutter to gutter, fading out where something stands in its way. */
  const drawStrip = () => {
    if (!rule) return;
    const wide = Math.max(Math.round((rule.to - rule.from) * ratio), 1);
    strip.width = wide;
    strip.height = Math.max(Math.round(ratio), 1);
    const pen = strip.getContext("2d");
    if (!pen) return;
    pen.fillStyle = palette.rule;
    pen.fillRect(0, 0, wide, strip.height);
    // The same fade the comet has, cut out of the line a pixel column at a time.
    pen.globalCompositeOperation = "destination-out";
    pen.fillStyle = "#000";
    // With no gap both of these are past the end, and nothing is cut.
    const first = Math.max(Math.floor((rule.gapFrom - rule.from - 18) * ratio), 0);
    const last = Math.min(Math.ceil((rule.gapTo - rule.from + 18) * ratio), wide);
    for (let column = first; column < last; column++) {
      pen.globalAlpha = 1 - ruleAlpha(rule, rule.from + (column + 0.5) / ratio);
      pen.fillRect(column, 0, 1, strip.height);
    }
  };

  /** One glow, now. */
  const glow = (x: number, y: number, radius: number, alpha: number) => {
    if (alpha < FAINT) return;
    context.globalAlpha = Math.min(alpha, 1) * palette.glowStrength;
    context.drawImage(radius > 40 ? glowLarge : glowSmall, x - radius, y - radius, radius * 2, radius * 2);
  };
  /** A lens flare: a glow, and the same again pressed flat into a long streak. */
  const flare = (x: number, y: number, radius: number, alpha: number) => {
    if (alpha < FAINT) return;
    glow(x, y, radius, alpha * 0.74);
    const long = radius * 1.75;
    context.globalAlpha = Math.min(alpha, 1) * palette.glowStrength;
    context.drawImage(glowLarge, x - long, y - long * 0.049, long * 2, long * 2 * 0.049);
  };
  /** A glow for later, over the dots. */
  const lateGlow = (x: number, y: number, radius: number, alpha: number) => {
    if (alpha < FAINT || glowing >= GLOWS) return;
    const at = glowing++ * 4;
    glows[at] = x;
    glows[at + 1] = y;
    glows[at + 2] = radius;
    glows[at + 3] = alpha;
  };

  /*
   * One frame is drawn a layer at a time, each by a function of its own. They are apart for
   * speed as much as for reading: a function this hot is compiled with its helpers folded into
   * it, there is a limit to how much is folded into any one function, and a helper left out is
   * handed its numbers boxed, a little garbage for every dot. Each layer keeps within the limit.
   */

  /** The vortex: every dot where it is now, pushed off by the pointer, and faded out at the band's edges. */
  const drawVortex = (at: FlowFrame, now: number, strength: number, pointing: boolean, px: number, py: number, reach: number) => {
    // A glow keeps a little further from the band's edges than a dot does.
    const glowTop = at.bandTop + at.bandTopFade * 0.18;
    const glowBottom = at.bandBottom - at.bandBottomFade * 0.36;
    const halo = 14 * at.vDot;
    stepVortex(seeds, count, now, pulses, at, vortex);
    for (let i = 0; i < count; i++) {
      const alpha = vortex.alpha[i];
      if (alpha < FAINT) continue;
      let x = vortex.x[i];
      let y = vortex.y[i];
      let lift = 0;
      if (pointing) {
        const dx = x - px;
        const dy = y - py;
        lift = pushOf(dx, dy, reach);
        x += dx * lift;
        y += dy * lift;
      }
      const band = bandAlpha(at, y);
      if (band <= 0) continue;
      const size = vortex.size[i];
      batch.put(vortex.spark[i] ? SPARK : DOT, Math.min(alpha + POINTER_LIFT * lift, 1) * band * strength, x, y, size, size);
      if (vortex.lit[i] > 0) {
        lateGlow(x, y, halo, vortex.lit[i] * strength * clamp01((y - glowTop) / at.bandTopFade) * clamp01((glowBottom - y) / at.bandBottomFade));
      }
    }
  };

  /** The ribbon: its dots, and where a pulse is passing the streak each throws behind it and a glow on every third. */
  const drawRibbon = (at: FlowFrame, now: number, strength: number, pointing: boolean, px: number, py: number, reach: number) => {
    stepRibbon(ribbon, now, pulses, at, ribbonDots);
    const streak = STREAK_LENGTH * at.rAlong;
    const thin = Math.max(1.3 * at.rDot, 1);
    const halo = 19 * at.rDot;
    for (let i = 0; i < ribbonDots.count; i++) {
      const alpha = ribbonDots.alpha[i];
      if (alpha < FAINT) continue;
      let x = ribbonDots.x[i];
      let y = ribbonDots.y[i];
      const d = (x - at.rx) / at.rLength;
      let lift = 0;
      if (pointing) {
        const dx = x - px;
        const dy = y - py;
        lift = pushOf(dx, dy, reach);
        x += dx * lift;
        y += dy * lift;
      }
      const band = bandAlpha(at, y);
      if (band <= 0) continue;
      const p = ribbonDots.lit[i];
      if (p > STREAK_FROM) {
        const n = i % ribbon.dots;
        if (n % 2 === 0) batch.put(STREAK, streakAlpha(alpha, p) * band, x - streak * p, y, streak * p, thin);
        if (p > RIBBON_GLOW_FROM && n % 3 === 0) lateGlow(x, y, halo, ribbonGlow(p, d) * band);
      }
      const size = ribbonDots.size[i];
      batch.put(ribbonDots.spark[i] ? SPARK : DOT, Math.min(alpha + POINTER_LIFT * lift, 1) * band * strength, x, y, size, size);
    }
  };

  /** The squares of the portrait still on their way in, `landing` seconds after they set out. */
  const drawFlyers = (at: FlowFrame, squares: MainSquares, landing: number) => {
    const side = squares.size / squares.ratio;
    const trail = Math.max(1.35 * at.unit, 1);
    for (let k = 0; k < picture.count; k++) {
      const index = flight.order[k];
      const arrival = flight.at[index];
      if (arrival <= landing) continue;
      flightOf(tiles, index, landing, arrival, ox + squares.homeX[index] / squares.ratio, oy + squares.homeY[index] / squares.ratio, at, flying);
      if (flying.square > 0) batch.put(SQUARE + picture.level[index], flying.square, flying.x, flying.y, side, side);
      if (flying.dot >= FAINT) {
        if (flying.trail > 0) batch.put(FLY_TRAIL, flying.trailAlpha, flying.x - flying.trail, flying.y, flying.trail, trail);
        batch.put(flying.spark ? FLY_SPARK : FLY, flying.dot, flying.x, flying.y, side * flying.grown, side * flying.grown);
      }
    }
  };

  /** The scan: as a pulse crosses the portrait it lights the squares, column by column, and a few throw a streak. */
  const drawScan = (at: FlowFrame, squares: MainSquares) => {
    for (let col = 0; col < picture.cols; col++) scanned[col] = scanOf(pulses, lanes[col]);
    // On dark the light fills a square's whole cell and a little over, so the gaps glow too. On paper it colours the square alone.
    const cell = squares.cell;
    const inset = palette.additive ? squareInset + 0.16 * cell : 0;
    const lit = palette.additive ? 1.32 * cell : squares.size / squares.ratio;
    const thin = Math.max(1.3 * at.unit, 1);
    const reach = 27 * at.unit;
    const strength = palette.scanAlpha;
    for (let index = 0; index < picture.count; index++) {
      const on = scanned[picture.col[index]];
      if (on < FAINT) continue;
      const x = ox + squares.x[index] / squares.ratio;
      const y = oy + squares.y[index] / squares.ratio;
      batch.put(SCAN, on * strength, x - inset, y - inset, lit, lit);
      if (tiles.v[index] > 0.9) {
        const long = reach * tiles.u[index];
        batch.put(SCAN_STREAK, on * 0.42, x - long, y, long, thin);
      }
    }
  };

  /** The divider, and a comet on it for every pulse: a red tail, a glow and a cream head. */
  const drawRule = (line: Rule) => {
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.drawImage(strip, line.from, line.y, line.to - line.from, 1);
    const scale = Math.min(Math.max((line.to - line.from) / COMET_LINE, 0.6), 1.25);
    const long = COMET_TAIL * scale;
    const head = COMET_HEAD * Math.max(scale, 0.75);
    for (let i = 0; i < pulses.count; i++) {
      const x = line.from + (line.to - line.from) * pulses.at[i];
      const alpha = cometAlpha(pulses.at[i]) * ruleAlpha(line, x);
      if (alpha < FAINT) continue;
      // The tail starts where the line does: at the gutter, or where the line picks up again.
      const from = Math.max(x - long, x > line.gapTo ? line.gapTo : line.from);
      if (x > from) {
        const cut = ((from - (x - long)) / long) * tail.width;
        context.globalCompositeOperation = "source-over";
        context.globalAlpha = alpha;
        context.drawImage(tail, cut, 0, tail.width - cut, 1, from, line.y - 1, x - from, 2);
      }
      context.globalCompositeOperation = palette.additive ? "lighter" : "source-over";
      glow(x, line.y + 0.5, COMET_GLOW * scale, alpha);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = alpha;
      context.fillStyle = palette.head;
      context.fillRect(x - head / 2, line.y + 0.5 - head / 2, head, head);
    }
  };

  /**
   * One frame. `still` is the frame for where nothing may move: the vortex and the ribbon as
   * they stand at one moment, faint, with no pulse on them.
   */
  const draw = (still: boolean) => {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    if (!frame) return;
    const now = still ? STILL_AT : clock;
    const strength = still ? palette.still : 1;
    const squares = mainSquares();
    const placed = squares && squares.size > 0 ? squares : null;
    const landing = !still && placed ? placed.landing : -1;
    if (still) noPulses(pulses);
    else readPulses(clock, taps, pulses);
    batch.clear();
    glowing = 0;

    // The pointer, in the hero's own pixels. Its reach is the prototype's, at the portrait's scale.
    const pointing = !still && pointerOn;
    const px = pointerX - left;
    const py = pointerY - (top - window.scrollY);
    const reach = POINTER_REACH * frame.unit * frame.unit;

    // Soft light behind the vortex.
    const soft = Math.sqrt(frame.vAlong * frame.vAcross);
    glow(frame.vx - 180 * frame.vAlong, frame.cy - 5 * frame.vAcross, 245 * soft, 0.17 * strength);
    glow(frame.vx - 428 * frame.vAlong, frame.cy - 11 * frame.vAcross, 254 * soft, 0.1 * strength);

    drawVortex(frame, now, strength, pointing, px, py, reach);
    drawRibbon(frame, now, strength, pointing, px, py, reach);
    if (landing >= 0 && placed) drawFlyers(frame, placed, landing);
    batch.flush(colours, 0, SCAN);

    // Light, over the dots: on dark it adds up, on paper it is a wash.
    context.globalCompositeOperation = palette.additive ? "lighter" : "source-over";
    for (let at = 0; at < glowing * 4; at += 4) glow(glows[at], glows[at + 1], glows[at + 2], glows[at + 3]);
    const lens = 143 * Math.min(frame.vAcross, frame.rAcross);
    flare(frame.vx - 7 * frame.unit, frame.cy, lens, (still ? 0.18 : neckFlare(pulses, began ? clock : 1e6)) * strength);
    flare(frame.rx + 6 * frame.unit, frame.cy, lens, (still ? 0.18 : ribbonFlare(pulses)) * strength);

    // The scan, once the portrait is whole.
    const light = landing < 0 ? scanLight(pulses) : 0;
    if (light > 0.0004 && placed) {
      drawScan(frame, placed);
      batch.flush(colours, SCAN, COLOURS);
      glow(frame.cx + 5 * frame.unit, frame.cy - frame.unit, 229 * frame.unit, light * 0.19);
    }

    if (rule) drawRule(rule);
  };

  /** The part of the hero the hairline must not cross: the role, and the tagline's own letters. */
  const obstacles = (box: DOMRect): Obstacle[] => {
    const found: Obstacle[] = [];
    for (const role of hero.querySelectorAll<HTMLElement>(".role-pixels")) {
      const at = role.getBoundingClientRect();
      if (at.width > 0) found.push({ left: at.left - box.left, right: at.right - box.left, top: at.top - box.top, bottom: at.bottom - box.top });
    }
    const tagline = hero.querySelector<HTMLElement>(".hero-tagline");
    if (tagline) {
      // Its lines of text, not its box: a sentence that wraps has a box as wide as the room it was given.
      const range = document.createRange();
      const walker = document.createTreeWalker(tagline, NodeFilter.SHOW_TEXT);
      const size = parseFloat(getComputedStyle(tagline).fontSize) || 0;
      const text = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        range.selectNodeContents(node);
        for (const at of range.getClientRects()) {
          if (at.width === 0) continue;
          text.left = Math.min(text.left, at.left - box.left);
          text.right = Math.max(text.right, at.right - box.left);
          text.top = Math.min(text.top, at.top - box.top);
          text.bottom = Math.max(text.bottom, at.bottom - box.top);
        }
      }
      // The boxes are a little taller than the letters in them.
      if (text.right > text.left) found.push({ ...text, top: text.top + 0.25 * size, bottom: text.bottom - 0.12 * size });
    }
    return found;
  };

  /**
   * Reads where the page has put everything, and sizes the canvas to the hero. Run whenever the
   * hero changes size, and whenever the portrait is laid out anew.
   */
  const layout = () => {
    const box = hero.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    ratio = Math.min(window.devicePixelRatio || 1, RATIO_MOST);
    const wide = Math.round(box.width * ratio);
    const tall = Math.round(box.height * ratio);
    if (canvas.width !== wide || canvas.height !== tall) {
      canvas.width = wide;
      canvas.height = tall;
    }
    top = box.top + window.scrollY;
    left = box.left;
    lead = box.height;

    // A phone draws fewer particles, on fewer lines.
    const small = box.width < PHONE_BELOW;
    count = small ? PHONE_VORTEX : VORTEX_COUNT;
    const lines = small ? PHONE_LINES : RIBBON_LINES;
    const dots = small ? PHONE_DOTS : RIBBON_DOTS;
    if (ribbon.lines !== lines || ribbon.dots !== dots) {
      ribbon = ribbonLines(lines, dots);
      ribbonDots = makeDots(lines * dots);
    }

    // The portrait: where its canvas is in the hero, and from one of its squares where its grid starts.
    frame = null;
    const squares = mainSquares();
    if (squares && squares.size > 0 && picture.count > 0) {
      const at = squares.canvas.getBoundingClientRect();
      ox = at.left - box.left;
      oy = at.top - box.top;
      const { offset } = squareIn(squares.cell, picture.gapRatio);
      squareInset = offset;
      const gridLeft = ox + squares.homeX[0] / squares.ratio - picture.col[0] * squares.cell - offset;
      const gridTop = oy + squares.homeY[0] / squares.ratio - picture.row[0] * squares.cell - offset;
      const rows = picture.row[picture.count - 1] + 1;
      // The name's letters end a little above the foot of its box. The role's squares start at the top of theirs.
      const name = hero.querySelector<HTMLElement>(".hero-name");
      const nameBox = name?.getBoundingClientRect();
      const ceiling = name && nameBox ? nameBox.bottom - box.top - 0.075 * (parseFloat(getComputedStyle(name).fontSize) || 0) : 0;
      let floor = box.height;
      for (const role of hero.querySelectorAll<HTMLElement>(".role-pixels")) {
        const roleBox = role.getBoundingClientRect();
        if (roleBox.width > 0) floor = Math.min(floor, roleBox.top - box.top);
      }
      frame = flowFrame({
        width: box.width,
        height: box.height,
        left: gridLeft,
        right: gridLeft + picture.cols * squares.cell,
        top: gridTop,
        bottom: gridTop + rows * squares.cell,
        cell: squares.cell,
        ceiling,
        floor,
      });
    }

    // The divider: above the row of actions and links, from the one's left edge to the other's right.
    const actions = hero.querySelector<HTMLElement>(".hero-actions")?.getBoundingClientRect();
    const aside = hero.querySelector<HTMLElement>(".hero-aside")?.getBoundingClientRect();
    rule =
      actions && aside && actions.width > 0 && aside.width > 0
        ? placeRule(
            Math.min(actions.top, aside.top) - box.top,
            Math.min(actions.left, aside.left) - box.left,
            Math.max(actions.right, aside.right) - box.left,
            obstacles(box),
          )
        : null;
    drawStrip();
    if (!moving) draw(true);
  };

  /** How far the flow has faded as the page scrolls away from the hero: only where the particle field takes the portrait on. */
  const part = () => {
    const next = mainSquaresTaken() && lead > 0 ? clamp01((window.scrollY - top) / (PARTING * lead)) : 0;
    if (next === parting) return;
    parting = next;
    canvas.style.opacity = next > 0 ? (1 - next).toFixed(3) : "";
    canvas.style.visibility = next >= 1 ? "hidden" : "";
  };

  // Each frame: the clock moves on by the time that has passed, and the flow is drawn as it is
  // then. While the portrait comes together the clock is the portrait's, so the two keep step.
  const tick = (_time: number, elapsed: number) => {
    part();
    if (parting >= 1) return sync();
    const landing = mainSquares()?.landing ?? -1;
    if (landing >= 0) {
      clock = landing;
      began = true;
    } else {
      clock += Math.min(Math.max(elapsed, 0) / 1000, STEP_MOST);
    }
    while (taps.length > 0 && clock - taps[0] > TAP_SECONDS) taps.shift();
    draw(false);
  };
  /** Frames are drawn only while there is something to see: in motion, on screen, in a tab being looked at, not faded out. */
  const sync = () => {
    const run = moving && onScreen && !document.hidden && parting < 1;
    if (run === ticking) return;
    ticking = run;
    if (run) gsap.ticker.add(tick);
    else gsap.ticker.remove(tick);
  };
  const scrolled = () => {
    part();
    sync();
  };

  // The canvas never gets a pointer event itself: it lies under the text and lets everything
  // through. The window hears the pointer, wherever it is, and the hero hears a click. Every
  // listener is passive and none stops anything, so links, buttons, scrolling and touch are untouched.
  const point = (x: number, y: number) => {
    pointerOn = true;
    pointerX = x;
    pointerY = y;
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "touch") point(event.clientX, event.clientY);
  };
  const leave = () => {
    pointerOn = false;
  };
  const touch = (event: TouchEvent) => {
    const finger = event.touches[0];
    if (finger) point(finger.clientX, finger.clientY);
    else leave();
  };
  const lift = (event: TouchEvent) => {
    if (event.touches.length === 0) leave();
  };
  /** A click on the hero sends a pulse. One on a link or a button is that link's or button's alone. */
  const tap = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("a, button")) return;
    taps.push(clock);
    if (taps.length > TAPS_KEPT) taps.shift();
  };

  paint();

  const media = gsap.matchMedia();
  media.add(motionOK, () => {
    moving = true;
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("touchmove", touch, { passive: true });
    window.addEventListener("touchend", lift, { passive: true });
    window.addEventListener("touchcancel", lift, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    document.addEventListener("visibilitychange", sync);
    hero.addEventListener("click", tap, { passive: true });
    scrolled();

    return () => {
      moving = false;
      sync();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("touchmove", touch);
      window.removeEventListener("touchend", lift);
      window.removeEventListener("touchcancel", lift);
      window.removeEventListener("scroll", scrolled);
      document.removeEventListener("visibilitychange", sync);
      hero.removeEventListener("click", tap);
      pointerOn = false;
      taps.length = 0;
      parting = 0;
      canvas.style.opacity = "";
      canvas.style.visibility = "";
      // The flow as it stands, with no motion.
      draw(true);
    };
  });

  // The hero's size is reported once as soon as it is watched, and that first report lays everything out.
  const sized = new ResizeObserver(layout);
  sized.observe(hero);
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  seen.observe(hero);
  const stopTheme = subscribeToTheme(() => {
    paint();
    drawStrip();
    if (!moving) draw(true);
  });
  // The portrait says when its squares are laid out anew. Where they are is where the flow goes.
  const stopSquares = watchMainSquares((change) => {
    if (change === "placed") layout();
  });
  // The name and the tagline are measured, and both change when their fonts arrive.
  let gone = false;
  document.fonts?.ready.then(() => {
    if (!gone) layout();
  });

  return () => {
    gone = true;
    sized.disconnect();
    seen.disconnect();
    stopTheme();
    stopSquares();
    media.revert();
  };
}

/**
 * The hero's particle flow, on a canvas over the portrait and under the text: requests arriving as
 * a loose vortex from the left, converging on his portrait, and leaving on the right as an ordered
 * ribbon. A pulse runs through all of it every four seconds, and another at each click on the hero:
 * the vortex draws tight around it, the neck flares, a warm light sweeps across the squares of the
 * portrait, the ribbon lifts, and a comet keeps pace on the divider at the foot. Dots near the
 * pointer are pushed away and lit, as the portrait's squares are.
 *
 * As the page loads, the portrait's squares fly in from the left through the vortex. This draws
 * them on their way; PixelPortrait draws each from the moment it lands, and keeps the clock both
 * follow. The arithmetic is lib/flow/flow.ts, a port of the approved prototype, and lib/flow/frame.ts
 * places it by where the page has the portrait, the name and the role, so no dot covers any text.
 *
 * It draws with Canvas 2D, one frame at a time from how much time has passed, and only while the
 * hero is on screen in a tab that is being looked at. As the page starts to scroll it fades, before
 * the squares leave for the next section. Where motion is not welcome it draws one still frame,
 * faintly. Without script it is not there.
 */
export function ParticleFlow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const hero = canvas?.closest<HTMLElement>(".hero");
    const context = canvas?.getContext("2d");
    if (!canvas || !hero || !context) return;
    // Set going a frame after the page has come alive, not while it does: the work of starting is
    // then a frame's work, and none of it holds up the page becoming usable.
    let stop: (() => void) | undefined;
    const wait = requestAnimationFrame(() => {
      stop = start(canvas, hero, context);
    });
    return () => {
      cancelAnimationFrame(wait);
      stop?.();
    };
  }, []);

  return <canvas ref={ref} className="hero-flow" aria-hidden="true" />;
}
