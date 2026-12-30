"use client";

import { useEffect, useRef } from "react";
import {
  arrivals,
  arrivalsBehind,
  AURA,
  clamp01,
  cometAlpha,
  EDGE,
  flightOf,
  HOT,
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
  PLAIN,
  POINTER_LIFT,
  POINTER_REACH,
  pushOf,
  readPulses,
  RIBBON_DOTS,
  RIBBON_GLOW_FROM,
  RIBBON_LINES,
  RIBBON_LIT,
  ribbonFlare,
  ribbonGlow,
  ribbonLines,
  SCAN_TILE,
  scanAlpha,
  scanDamp,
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
  SUN,
  SUN_ALPHA,
  TAP_SECONDS,
  TAPS_KEPT,
  VORTEX_COUNT,
  WARM_FROM,
  type FlowFrame,
} from "@/lib/flow/flow";
import { bandAlpha, flowFrame, gridCol, gridRow, REF_GRID, ruleAt, type Rule } from "@/lib/flow/frame";
import { channels, FLOW_PALETTES, overlaid, screened } from "@/lib/flow/palette";
import { gsap, motionOK } from "@/lib/motion";
import { openingWaits, settingUp, watchOpening } from "@/lib/opening";
import { mainSquares, mainSquaresTaken, watchMainSquares, type MainSquares } from "@/lib/portrait/main-picture";
import { eyeLine, picture } from "@/lib/portrait/picture";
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

/** The cells of his hair, which the light theme fills behind the picture's squares. None in a picture with no outline. */
const hair = picture.backing;
const HAIRS = hair?.count ?? 0;

/*
 * What is drawn, in the order it is drawn: each is one colour of the palette. A streak lies under
 * the dot that throws it, the ribbon's red lines over its others, and a spark over the particles
 * around it.
 */
const STREAK = 0;
const STREAK_RED = 1;
const RIBBON_LOW = 2;
const RIBBON = 3;
const RIBBON_HOT = 4;
const RIBBON_RED = 5;
const VORTEX = 6;
const VORTEX_SPARK = 7;
const FLY_TRAIL = 8;
const FLY = 9;
const FLY_SPARK = 10;
/** A cell of his hair, landing. */
const HAIR = 11;
/** A square of the portrait in its own colour: one for each tone of the picture. */
const SQUARE = 12;
const TONES = picture.colours.dark.rest.length;
/** The scan's light on a square, for each tone it can lie on. The first is for a cell of his hair. */
const SCAN = SQUARE + TONES;
const SCAN_STREAK = SCAN + TONES;
const COLOURS = SCAN_STREAK + 1;

/** As many rectangles as one frame can ask for: every dot and its streak, and every square and cell of hair three times over. */
const CAPACITY = VORTEX_COUNT + 2 * RIBBON_LINES * RIBBON_DOTS + 3 * (picture.count + HAIRS) + 64;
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

/** A round glow as a small picture, drawn once and stamped wherever a glow is wanted: its colour, a third of it at 22% of the way out, none at the rim. */
function glowSprite(size: number, colour: string): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = size;
  const context = sprite.getContext("2d");
  if (!context) return sprite;
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, colour);
  gradient.addColorStop(0.22, `${colour}55`);
  gradient.addColorStop(1, `${colour}00`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return sprite;
}

/** The comet's tail as a picture one pixel tall: nothing at its start, its colour at its head. */
function tailSprite(size: number, colour: string): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = 1;
  const context = sprite.getContext("2d");
  if (!context) return sprite;
  const gradient = context.createLinearGradient(0, 0, size, 0);
  gradient.addColorStop(0, `${colour}00`);
  gradient.addColorStop(1, colour);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, 1);
  return sprite;
}

/** The comet in the prototype's pixels: the length its line had, its tail, the glow about its head and the head itself. */
const COMET_LINE = 1640;
const COMET_TAIL = 134;
const COMET_GLOW = 29;
const COMET_HEAD = 4;

/** A picture drawn once and laid on the canvas as it is: where its corner goes on the hero, and how large it is there, in CSS pixels. */
type Light = { sprite: HTMLCanvasElement; x: number; y: number; width: number; height: number };

/** One thing of the portrait as the lights see it: its box on the hero in CSS pixels from the grid's corner, and its colour. */
type Patch = { x: number; y: number; wide: number; tall: number; colour: string };

/** The blur of the glow about the portrait is worked out on a grid this coarse: its spread is this many of that grid's cells. */
const BLUR_CELLS = 6;

/**
 * `values`, a grid `wide` by `tall`, blurred as light spreads: every cell shared out to those
 * around it by a bell curve `spread` cells wide, across and then down.
 */
function blurred(values: Float32Array, wide: number, tall: number, spread: number): Float32Array {
  const reach = Math.ceil(spread * 3);
  const weights = Float32Array.from({ length: reach * 2 + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * spread * spread)));
  const sum = weights.reduce((total, weight) => total + weight, 0);
  const pass = (from: Float32Array, step: number, along: number, lines: number, lineStep: number) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      for (let at = 0; at < along; at++) {
        let total = 0;
        const first = Math.max(at - reach, 0);
        const last = Math.min(at + reach, along - 1);
        for (let other = first; other <= last; other++) total += from[line * lineStep + other * step] * weights[other - at + reach];
        to[line * lineStep + at * step] = total / sum;
      }
    }
    return to;
  };
  return pass(pass(values, 1, wide, tall, wide), wide, tall, wide, 1);
}

/**
 * Sets the flow going on its canvas, over the hero it lies in. What it returns stops it and lets
 * go of everything it held. `set` is called once everything the first frame needs has been made:
 * the seeds, the theme's pictures, and the lights for the portrait where the page has put it.
 */
function start(canvas: HTMLCanvasElement, hero: HTMLElement, context: CanvasRenderingContext2D, set: () => void): () => void {
  // The picture's squares, and after them the cells of his hair: what makes each fly as it does,
  // when it lands, where its column is across the scan and how far the scan is held back on it.
  const seeds = seedVortex();
  const tiles = seedTiles(picture.count + HAIRS);
  const flight = arrivals(picture);
  const hairFlight = hair ? arrivalsBehind(picture, hair) : null;
  const lanes = Float64Array.from({ length: picture.cols }, (_, col) => laneOf(col, picture.cols));
  const dampAt = (col: number, row: number) => scanDamp(REF_GRID.x + col * REF_GRID.cell, REF_GRID.y + row * REF_GRID.cell);
  const damp = Float32Array.from(picture.col, (col, index) => dampAt(col, picture.row[index]));
  const hairDamp = Float32Array.from(hair?.col ?? [], (col, index) => dampAt(col, hair?.row[index] ?? 0));
  const scanned = new Float32Array(picture.cols);
  const flying = makeFlight();
  const pulses = makePulses();
  const batch = makeBatch(context);
  const glows = new Float32Array(GLOWS * 5);
  let glowing = 0;

  // The dots of the vortex and of the ribbon, as many as the screen is given.
  const vortex = makeDots(VORTEX_COUNT);
  let count = VORTEX_COUNT;
  let ribbon = ribbonLines();
  let ribbonDots = makeDots(ribbon.lines * ribbon.dots);

  // The theme's colours, in the order above, and its glows and the comet's tails as pictures: each plain, and warm.
  let theme = readTheme();
  let palette = FLOW_PALETTES[theme];
  let colours: string[] = [];
  let glowLarge = [canvas, canvas];
  let glowSmall = [canvas, canvas];
  let tail = [canvas, canvas];
  // What the theme fills his hair with, if it does.
  let fill = hair?.fill[theme];
  // The glow about the portrait and the light on his face in a scan, and what they were last drawn for.
  let aura: Light | null = null;
  let sun: Light | null = null;
  let lit = "";

  // Where everything is: the hero on the page, the portrait's canvas in the hero, its grid, the flow's frame and the divider.
  let ratio = 1;
  let top = 0;
  let left = 0;
  let lead = 0;
  // How far the page is scrolled, as last read. While the portrait comes together it is not read
  // again: the page has not moved since, or the portrait would be whole.
  let scrollTop = window.scrollY;
  let ox = 0;
  let oy = 0;
  let gridX = 0;
  let gridY = 0;
  let cell = 0;
  // Where each cell of his hair has its square, in the hero's pixels.
  const hairX = new Float32Array(HAIRS);
  const hairY = new Float32Array(HAIRS);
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

  /** The theme's colours and pictures. Nothing that moves is touched: a change of theme is a change of colour. */
  const paint = () => {
    theme = readTheme();
    palette = FLOW_PALETTES[theme];
    fill = hair?.fill[theme];
    const { rest } = picture.colours[theme];
    colours = new Array<string>(COLOURS).fill("");
    colours[STREAK] = palette.streak;
    colours[STREAK_RED] = palette.streakRed;
    colours[RIBBON_LOW] = palette.ribbonLow;
    colours[RIBBON] = palette.ribbon;
    colours[RIBBON_HOT] = palette.ribbonHot;
    colours[RIBBON_RED] = palette.ribbonRed;
    colours[VORTEX] = palette.vortex;
    colours[VORTEX_SPARK] = palette.vortexSpark;
    colours[FLY_TRAIL] = palette.flyTrail;
    colours[FLY] = palette.fly;
    colours[FLY_SPARK] = palette.flySpark;
    colours[HAIR] = fill?.square ?? "";
    colours[SCAN] = fill ? screened(fill.square, palette.scan, palette.additive) : "";
    for (let tone = 1; tone < TONES; tone++) {
      colours[SQUARE + tone] = rest[tone];
      colours[SCAN + tone] = rest[tone] ? screened(rest[tone], palette.scan, palette.additive) : "";
    }
    colours[SCAN_STREAK] = palette.scanStreak;
    glowLarge = [glowSprite(256, palette.glow), glowSprite(256, palette.glowWarm)];
    glowSmall = [glowSprite(64, palette.glow), glowSprite(64, palette.glowWarm)];
    tail = [tailSprite(128, palette.tail), tailSprite(128, palette.tailWarm)];
  };

  /**
   * The glow about the portrait and the light on his face, each drawn once for a theme and a size
   * of the picture, from the picture's own grid: a scan then lays each on the canvas whole.
   */
  const light = () => {
    if (cell <= 0) {
      aura = sun = null;
      lit = "";
      return;
    }
    // A pixel of the prototype's picture here, and the pictures' corners: on a whole pixel of the canvas from the grid's.
    const scale = cell / REF_GRID.cell;
    const whole = (length: number) => Math.round(length * ratio) / ratio;
    const auraLeft = whole(-gridCol(587) * cell);
    const auraTop = whole(-gridRow(AURA.top) * cell);
    const reach = SUN.to * scale;
    const sunLeft = whole(reach - gridCol(SUN.x) * cell);
    const sunTop = whole(reach - gridRow(SUN.y) * cell);
    const key = [theme, cell, ratio].join();
    if (key !== lit || !aura || !sun) {
      lit = key;
      const { rest } = picture.colours[theme];
      const { side, offset } = squareIn(cell, picture.gapRatio);
      // Everything of the portrait that is drawn on this theme, from the back: the cells inside
      // his outline, the squares of his hair in them, and the picture's own squares.
      const patches: Patch[] = [];
      if (hair && fill) {
        for (let at = 0; at < hair.inside.length; at++) {
          if (hair.inside[at]) patches.push({ x: (at % picture.cols) * cell, y: Math.floor(at / picture.cols) * cell, wide: cell, tall: cell, colour: fill.gap });
        }
        for (let k = 0; k < hair.count; k++) patches.push({ x: hair.col[k] * cell + offset, y: hair.row[k] * cell + offset, wide: side, tall: side, colour: fill.square });
      }
      for (let index = 0; index < picture.count; index++) {
        patches.push({ x: picture.col[index] * cell + offset, y: picture.row[index] * cell + offset, wide: side, tall: side, colour: rest[picture.tone[index]] });
      }
      aura = { sprite: auraSprite(patches, scale, auraLeft, auraTop), x: 0, y: 0, width: 600 * scale, height: 590 * scale };
      sun = { sprite: sunSprite(patches, scale, sunLeft, sunTop), x: 0, y: 0, width: 2 * reach, height: 2 * reach };
    }
    aura.x = gridX - auraLeft;
    aura.y = gridY - auraTop;
    sun.x = gridX - sunLeft;
    sun.y = gridY - sunTop;
  };

  /**
   * The glow about the portrait: the picture's own shape in the palette's colour, blurred, with the
   * shape itself cut out of it, fading in at the top and out toward the foot. How much of a patch
   * is shape is the prototype's measure: how far its red is from the ground's, on either theme.
   * `left` and `top` are how far the grid's corner is into the picture, in CSS pixels.
   */
  const auraSprite = (patches: Patch[], scale: number, left: number, top: number): HTMLCanvasElement => {
    const sprite = document.createElement("canvas");
    sprite.width = Math.ceil(600 * scale * ratio);
    sprite.height = Math.ceil(590 * scale * ratio);
    const pen = sprite.getContext("2d");
    if (!pen) return sprite;
    const share = (colour: string) => clamp01(palette.additive ? channels(colour)[0] - 10 / 255 : 242 / 255 - channels(colour)[0]);

    // The shape, sharp: each patch takes the place of whatever lies under it.
    const shape = document.createElement("canvas");
    shape.width = sprite.width;
    shape.height = sprite.height;
    const sharp = shape.getContext("2d");
    if (!sharp) return sprite;
    sharp.fillStyle = "#000";
    // And coarse, for the blur: how much of each coarse cell the shape covers.
    const grain = (AURA.blur * scale) / BLUR_CELLS;
    const wide = Math.ceil((600 * scale) / grain);
    const tall = Math.ceil((590 * scale) / grain);
    const cover = new Float32Array(wide * tall);
    const under = new Map<number, number>();
    for (const patch of patches) {
      const alpha = share(patch.colour);
      const x0 = Math.round((left + patch.x) * ratio);
      const y0 = Math.round((top + patch.y) * ratio);
      const x1 = Math.round((left + patch.x + patch.wide) * ratio);
      const y1 = Math.round((top + patch.y + patch.tall) * ratio);
      sharp.clearRect(x0, y0, x1 - x0, y1 - y0);
      sharp.globalAlpha = alpha;
      sharp.fillRect(x0, y0, x1 - x0, y1 - y0);
      // A square lies in a cell that may be filled already: it adds what it has more than that, or less.
      const at = Math.floor(patch.y / cell + 0.5) * picture.cols + Math.floor(patch.x / cell + 0.5);
      const more = alpha - (patch.wide < cell ? (under.get(at) ?? 0) : 0);
      if (patch.wide >= cell) under.set(at, alpha);
      const fromX = (left + patch.x) / grain;
      const toX = (left + patch.x + patch.wide) / grain;
      const fromY = (top + patch.y) / grain;
      const toY = (top + patch.y + patch.tall) / grain;
      for (let gy = Math.max(Math.floor(fromY), 0); gy < Math.min(Math.ceil(toY), tall); gy++) {
        const down = Math.min(toY, gy + 1) - Math.max(fromY, gy);
        for (let gx = Math.max(Math.floor(fromX), 0); gx < Math.min(Math.ceil(toX), wide); gx++) {
          cover[gy * wide + gx] += more * down * (Math.min(toX, gx + 1) - Math.max(fromX, gx));
        }
      }
    }
    const soft = blurred(cover, wide, tall, BLUR_CELLS);
    const small = document.createElement("canvas");
    small.width = wide;
    small.height = tall;
    const fine = small.getContext("2d");
    if (!fine) return sprite;
    const image = fine.createImageData(wide, tall);
    const [red, green, blue] = channels(palette.aura).map((value) => Math.round(value * 255));
    for (let at = 0; at < soft.length; at++) {
      image.data[at * 4] = red;
      image.data[at * 4 + 1] = green;
      image.data[at * 4 + 2] = blue;
      image.data[at * 4 + 3] = Math.round(clamp01(soft[at]) * 255);
    }
    fine.putImageData(image, 0, 0);
    pen.imageSmoothingEnabled = true;
    pen.imageSmoothingQuality = "high";
    pen.drawImage(small, 0, 0, wide * grain * ratio, tall * grain * ratio);
    pen.globalCompositeOperation = "destination-out";
    pen.drawImage(shape, 0, 0);
    pen.globalCompositeOperation = "destination-in";
    const fade = pen.createLinearGradient(0, 0, 0, sprite.height);
    const stop = (y: number) => (y - AURA.top) / 590;
    fade.addColorStop(0, "transparent");
    fade.addColorStop(stop(AURA.full), "white");
    fade.addColorStop(stop(AURA.fading), "white");
    fade.addColorStop(stop(AURA.gone), "transparent");
    pen.fillStyle = fade;
    pen.fillRect(0, 0, sprite.width, sprite.height);
    return sprite;
  };

  /**
   * The light on his face: each patch in the colour the prototype's light would turn it, whole
   * near the middle of his face and gone at the light's rim.
   */
  const sunSprite = (patches: Patch[], scale: number, left: number, top: number): HTMLCanvasElement => {
    const sprite = document.createElement("canvas");
    const reach = SUN.to * scale;
    sprite.width = sprite.height = Math.ceil(2 * reach * ratio);
    const pen = sprite.getContext("2d");
    if (!pen) return sprite;
    const middleX = gridCol(SUN.x) * cell;
    const middleY = gridRow(SUN.y) * cell;
    const turned = new Map<string, string>();
    for (const patch of patches) {
      const away = Math.hypot(patch.x + patch.wide / 2 - middleX, patch.y + patch.tall / 2 - middleY) / scale;
      const alpha = clamp01((SUN.to - away) / (SUN.to - SUN.from));
      const x0 = Math.round((left + patch.x) * ratio);
      const y0 = Math.round((top + patch.y) * ratio);
      const x1 = Math.round((left + patch.x + patch.wide) * ratio);
      const y1 = Math.round((top + patch.y + patch.tall) * ratio);
      pen.clearRect(x0, y0, x1 - x0, y1 - y0);
      if (alpha <= 0) continue;
      let colour = turned.get(patch.colour);
      if (!colour) turned.set(patch.colour, (colour = overlaid(patch.colour, palette.sun, palette.additive)));
      pen.globalAlpha = alpha;
      pen.fillStyle = colour;
      pen.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    return sprite;
  };

  /** One glow, now: the palette's own, or its warm one. */
  const glow = (x: number, y: number, radius: number, alpha: number, warm: number) => {
    if (alpha < FAINT) return;
    context.globalAlpha = Math.min(alpha, 1);
    context.drawImage((radius > 40 ? glowLarge : glowSmall)[warm], x - radius, y - radius, radius * 2, radius * 2);
  };
  /** A lens flare: a glow, and the same again pressed flat into a long streak. */
  const flare = (x: number, y: number, radius: number, alpha: number, warm: number) => {
    if (alpha < FAINT) return;
    glow(x, y, radius, alpha * 0.74, warm);
    const long = radius * 1.75;
    context.globalAlpha = Math.min(alpha, 1);
    context.drawImage(glowLarge[warm], x - long, y - long * 0.049, long * 2, long * 2 * 0.049);
  };
  /** A glow for later, over the dots. */
  const lateGlow = (x: number, y: number, radius: number, alpha: number, warm: number) => {
    if (alpha < FAINT || glowing >= GLOWS) return;
    const at = glowing++ * 5;
    glows[at] = x;
    glows[at + 1] = y;
    glows[at + 2] = radius;
    glows[at + 3] = alpha;
    glows[at + 4] = warm;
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
    const gain = palette.gain;
    stepVortex(seeds, count, now, pulses, at, palette.look, vortex);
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
      batch.put(vortex.spark[i] ? VORTEX_SPARK : VORTEX, Math.min(alpha * gain + POINTER_LIFT * lift, 1) * band * strength, x, y, size, size);
      if (vortex.lit[i] > 0) {
        lateGlow(x, y, halo, vortex.lit[i] * strength * clamp01((y - glowTop) / at.bandTopFade) * clamp01((glowBottom - y) / at.bandBottomFade), 0);
      }
    }
  };

  /**
   * The ribbon: its dots, and where a pulse is passing the streak each throws behind it and a glow
   * on every third. A plain line is in its own colour until a pulse is on it, and in the pulse's
   * two while it is. A red line, where the look has them, is red throughout, with a red streak and
   * a red glow. Its outer four are drawn at the strength every line had before the looks.
   */
  const drawRibbon = (at: FlowFrame, now: number, strength: number, pointing: boolean, px: number, py: number, reach: number) => {
    const look = palette.look;
    stepRibbon(ribbon, now, pulses, at, look, ribbonDots);
    const streak = STREAK_LENGTH * at.rAlong;
    const thin = Math.max(1.3 * at.rDot, 1);
    const halo = 19 * at.rDot;
    for (let line = 0, i = 0; line < ribbon.lines; line++) {
      const plain = ribbon.kind[line] === PLAIN;
      const red = look.redLines && !plain;
      const gain = red && ribbon.kind[line] === EDGE ? 1 : palette.gain;
      const throws = red ? STREAK_RED : STREAK;
      const warm = red ? 0 : 1;
      for (let n = 0; n < ribbon.dots; n++, i++) {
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
          if (n % 2 === 0) batch.put(throws, streakAlpha(ribbonDots.plain[i], p) * band, x - streak * p, y, streak * p, thin);
          if (p > RIBBON_GLOW_FROM && n % 3 === 0) lateGlow(x, y, halo, ribbonGlow(p, d) * band, warm);
        }
        const size = ribbonDots.size[i];
        const colour = red ? RIBBON_RED : plain && p < RIBBON_LIT ? RIBBON : alpha * band > HOT ? RIBBON_HOT : RIBBON_LOW;
        batch.put(colour, Math.min(alpha * gain + POINTER_LIFT * lift, 1) * band * strength, x, y, size, size);
      }
    }
  };

  /** One square or cell on its way in, as flightOf has it: the dot it is, the streak it trails, and its own colour coming up over it. */
  const drawFlyer = (own: number, side: number, trail: number) => {
    if (flying.square > 0) batch.put(own, flying.square, flying.x, flying.y, side, side);
    if (flying.dot >= FAINT) {
      if (flying.trail > 0) batch.put(FLY_TRAIL, flying.trailAlpha, flying.x - flying.trail, flying.y, flying.trail, trail);
      batch.put(flying.spark ? FLY_SPARK : FLY, flying.dot, flying.x, flying.y, side * flying.grown, side * flying.grown);
    }
  };

  /** The squares of the portrait still on their way in, `landing` seconds after they set out: and, where the theme fills it, the cells of his hair. */
  const drawFlyers = (at: FlowFrame, squares: MainSquares, landing: number) => {
    const side = squares.size / squares.ratio;
    const trail = Math.max(1.35 * at.unit, 1);
    for (let k = 0; k < picture.count; k++) {
      const index = flight.order[k];
      const arrival = flight.at[index];
      if (arrival <= landing) continue;
      flightOf(tiles, index, landing, arrival, ox + squares.homeX[index] / squares.ratio, oy + squares.homeY[index] / squares.ratio, at, flying);
      drawFlyer(SQUARE + picture.tone[index], side, trail);
    }
    if (!hairFlight || !fill) return;
    for (let k = 0; k < HAIRS; k++) {
      const arrival = hairFlight.at[k];
      if (arrival <= landing) continue;
      flightOf(tiles, picture.count + k, landing, arrival, hairX[k], hairY[k], at, flying);
      drawFlyer(HAIR, side, trail);
    }
  };

  /**
   * The scan: as a pulse crosses the portrait it lights the squares, column by column, less where
   * the picture is most solidly lit, and a few throw a streak. Each square is lit in the colour
   * the prototype's light turns its own.
   */
  const drawScan = (at: FlowFrame, squares: MainSquares, whole: number) => {
    for (let col = 0; col < picture.cols; col++) scanned[col] = scanOf(pulses, lanes[col]);
    const side = SCAN_TILE * at.unit;
    const thin = Math.max(1.3 * at.unit, 1);
    const reach = 27 * at.unit;
    for (let index = 0; index < picture.count; index++) {
      const on = scanned[picture.col[index]];
      const alpha = scanAlpha(on, whole) * damp[index];
      if (alpha < FAINT) continue;
      const x = ox + squares.x[index] / squares.ratio;
      const y = oy + squares.y[index] / squares.ratio;
      batch.put(SCAN + picture.tone[index], alpha, x, y, side, side);
      if (tiles.v[index] > 0.9) {
        const long = reach * tiles.u[index];
        batch.put(SCAN_STREAK, on * 0.42, x - long, y, long, thin);
      }
    }
    if (!hair || !fill) return;
    for (let k = 0; k < HAIRS; k++) {
      const on = scanned[hair.col[k]];
      const alpha = scanAlpha(on, whole) * hairDamp[k];
      if (alpha < FAINT) continue;
      batch.put(SCAN, alpha, hairX[k], hairY[k], side, side);
      if (tiles.v[picture.count + k] > 0.9) {
        const long = reach * tiles.u[picture.count + k];
        batch.put(SCAN_STREAK, on * 0.42, hairX[k] - long, hairY[k], long, thin);
      }
    }
  };

  /**
   * A comet on the divider for every pulse: a tail, a glow and a head. Past the middle of the line
   * the tail is the warm one. The line itself is the page's: see .hero-rule in app/globals.css.
   */
  const drawRule = (line: Rule) => {
    const scale = Math.min(Math.max((line.to - line.from) / COMET_LINE, 0.6), 1.25);
    const long = COMET_TAIL * scale;
    const head = COMET_HEAD * Math.max(scale, 0.75);
    const middle = (line.from + line.to) / 2;
    for (let i = 0; i < pulses.count; i++) {
      const x = line.from + (line.to - line.from) * pulses.at[i];
      const alpha = cometAlpha(pulses.at[i]);
      if (alpha < FAINT) continue;
      // The tail starts where the line does.
      const from = Math.max(x - long, line.from);
      if (x > from) {
        const sprite = tail[x < middle ? 0 : 1];
        const cut = ((from - (x - long)) / long) * sprite.width;
        context.globalCompositeOperation = "source-over";
        context.globalAlpha = alpha;
        context.drawImage(sprite, cut, 0, sprite.width - cut, 1, from, line.y - 1, x - from, 2);
      }
      context.globalCompositeOperation = palette.additive ? "lighter" : "source-over";
      glow(x, line.y + 0.5, COMET_GLOW * scale, alpha, pulses.at[i] > WARM_FROM ? 1 : 0);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = alpha;
      context.fillStyle = palette.head;
      context.fillRect(x - head / 2, line.y + 0.5 - head / 2, head, head);
    }
  };

  /**
   * One frame. `still` is the frame for where nothing may move: the vortex and the ribbon as
   * they stand at one moment, faint, with no pulse on them. `rehearsed` is the frame the portrait's
   * clock will start on, drawn before it has: see rehearse.
   */
  const draw = (still: boolean, rehearsed = false) => {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    if (!frame) return;
    const now = still ? STILL_AT : clock;
    const strength = still ? palette.still : 1;
    const squares = mainSquares();
    const placed = squares && squares.size > 0 ? squares : null;
    const landing = rehearsed ? 0 : !still && placed ? placed.landing : -1;
    if (still) noPulses(pulses);
    else readPulses(clock, taps, pulses);
    batch.clear();
    glowing = 0;

    // The pointer, in the hero's own pixels. Its reach is the prototype's, at the portrait's scale.
    const pointing = !still && pointerOn;
    const px = pointerX - left;
    const py = pointerY - (top - (landing >= 0 ? scrollTop : window.scrollY));
    const reach = POINTER_REACH * frame.unit * frame.unit;

    // Soft light behind the vortex.
    const soft = Math.sqrt(frame.vAlong * frame.vAcross);
    glow(frame.vx - 180 * frame.vAlong, frame.cy - 5 * frame.vAcross, 245 * soft, 0.07 * strength, 0);
    glow(frame.vx - 428 * frame.vAlong, frame.cy - 11 * frame.vAcross, 254 * soft, 0.04 * strength, 0);

    drawVortex(frame, now, strength, pointing, px, py, reach);
    drawRibbon(frame, now, strength, pointing, px, py, reach);
    if (landing >= 0 && placed) drawFlyers(frame, placed, landing);
    batch.flush(colours, 0, SCAN);

    // Light, over the dots: on dark it adds up, on paper it is a wash. The neck's is the palette's own, the ribbon's the warm one.
    context.globalCompositeOperation = palette.additive ? "lighter" : "source-over";
    for (let at = 0; at < glowing * 5; at += 5) glow(glows[at], glows[at + 1], glows[at + 2], glows[at + 3], glows[at + 4]);
    const lens = 143 * Math.min(frame.vAcross, frame.rAcross);
    flare(frame.vx - 7 * frame.unit, frame.cy, lens, (still ? 0.18 : neckFlare(pulses, began ? clock : 1e6)) * strength, 0);
    flare(frame.rx + 6 * frame.unit, frame.cy, lens, (still ? 0.18 : ribbonFlare(pulses)) * strength, 1);

    // The scan, once the portrait is whole: the glow about it, the light on its squares, and the light on his face over that.
    const whole = landing < 0 ? scanLight(pulses) : 0;
    if (whole > 0.0004 && placed) {
      context.globalCompositeOperation = "source-over";
      if (aura) {
        context.globalAlpha = Math.min(whole * palette.auraAlpha, 1);
        context.drawImage(aura.sprite, aura.x, aura.y, aura.width, aura.height);
      }
      drawScan(frame, placed, whole);
      batch.flush(colours, SCAN, COLOURS);
      if (sun) {
        context.globalAlpha = whole * SUN_ALPHA;
        context.drawImage(sun.sprite, sun.x, sun.y, sun.width, sun.height);
      }
    }

    if (rule) drawRule(rule);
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
    scrollTop = window.scrollY;
    top = box.top + scrollTop;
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
    cell = 0;
    const squares = mainSquares();
    if (squares && squares.size > 0 && picture.count > 0) {
      const at = squares.canvas.getBoundingClientRect();
      ox = at.left - box.left;
      oy = at.top - box.top;
      cell = squares.cell;
      const { offset } = squareIn(cell, picture.gapRatio);
      gridX = ox + squares.homeX[0] / squares.ratio - picture.col[0] * cell - offset;
      gridY = oy + squares.homeY[0] / squares.ratio - picture.row[0] * cell - offset;
      for (let k = 0; k < HAIRS; k++) {
        hairX[k] = gridX + (hair?.col[k] ?? 0) * cell + offset;
        hairY[k] = gridY + (hair?.row[k] ?? 0) * cell + offset;
      }
      const rows = picture.row[picture.count - 1] + 1;
      // The name's letters end a little above the foot of its box. The role's squares start at the top of theirs.
      const name = hero.querySelector<HTMLElement>(".hero-name");
      const nameBox = name?.getBoundingClientRect();
      // Where the stylesheet says so, on a phone, the flow meets the portrait at the edges of his hair, level with his eyes.
      const atEyes = getComputedStyle(hero).getPropertyValue("--flow-line").trim() === "eyes";
      const ceiling = name && nameBox ? nameBox.bottom - box.top - 0.075 * (parseFloat(getComputedStyle(name).fontSize) || 0) : 0;
      let floor = box.height;
      for (const role of hero.querySelectorAll<HTMLElement>(".role-pixels")) {
        const roleBox = role.getBoundingClientRect();
        if (roleBox.width > 0) floor = Math.min(floor, roleBox.top - box.top);
      }
      frame = flowFrame({
        width: box.width,
        height: box.height,
        left: gridX,
        right: gridX + picture.cols * cell,
        top: gridY,
        bottom: gridY + rows * cell,
        cell,
        ceiling,
        floor,
        eyes: atEyes ? eyeLine : undefined,
      });
    }
    light();

    // The divider: the page draws the hairline, and the comet runs where the page has put it. Where
    // the page leaves the line out it has no box, and there is no comet.
    const line = hero.querySelector<HTMLElement>(".hero-rule > span")?.getBoundingClientRect();
    rule = line ? ruleAt({ top: line.top - box.top, left: line.left - box.left, right: line.right - box.left }, window.devicePixelRatio || 1) : null;
    if (!moving) draw(true);
  };

  /**
   * The frame the portrait's clock will start on, drawn once while the clock still waits and wiped
   * in the same turn, so none of it is ever shown. The first time a frame is drawn the browser is
   * still making the code that draws it fast, and that takes several frames' time on a slow
   * machine. Spent here, it is no part of the portrait coming together.
   */
  const rehearse = () => {
    if (!moving || !frame || !openingWaits()) return;
    draw(false, true);
    context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
  };

  /** How far the flow has faded as the page scrolls away from the hero: only where the particle field takes the portrait on. */
  const part = () => {
    scrollTop = window.scrollY;
    const next = mainSquaresTaken() && lead > 0 ? clamp01((scrollTop - top) / (PARTING * lead)) : 0;
    if (next === parting) return;
    parting = next;
    canvas.style.opacity = next > 0 ? (1 - next).toFixed(3) : "";
    canvas.style.visibility = next >= 1 ? "hidden" : "";
  };

  // Each frame: the clock moves on by the time that has passed, and the flow is drawn as it is
  // then. While the portrait comes together the clock is the portrait's, so the two keep step.
  const tick = (_time: number, elapsed: number) => {
    const landing = mainSquares()?.landing ?? -1;
    // While the portrait comes together the page stands where it was, so nothing about it is read.
    if (landing < 0) {
      part();
      if (parting >= 1) return sync();
    }
    if (landing >= 0) {
      clock = landing;
      began = true;
    } else {
      clock += Math.min(Math.max(elapsed, 0) / 1000, STEP_MOST);
    }
    while (taps.length > 0 && clock - taps[0] > TAP_SECONDS) taps.shift();
    draw(false);
  };
  /**
   * Frames are drawn only while there is something to see: in motion, on screen, in a tab being
   * looked at, not faded out. And not before the portrait's clock has started, where it has one
   * to wait for: the flow and the portrait begin on the same frame.
   */
  const sync = () => {
    const run = moving && onScreen && !document.hidden && parting < 1 && !openingWaits();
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

  // The hero's size is reported once as soon as it is watched, and that first report lays everything
  // out. With it the flow has all its first frame needs.
  let tried = false;
  const sized = new ResizeObserver(() => {
    layout();
    if (!tried) rehearse();
    tried = true;
    set();
  });
  sized.observe(hero);
  const stopOpening = watchOpening(sync);
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  seen.observe(hero);
  // The other theme: its colours, and its lights drawn again. The clock, the clicks and every dot go on as they were.
  const stopTheme = subscribeToTheme(() => {
    paint();
    light();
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
    stopOpening();
    media.revert();
  };
}

/**
 * The hero's particle flow, on a canvas over the portrait and under the text: requests arriving as
 * a loose vortex from the left, converging on his portrait, and leaving on the right as an ordered
 * ribbon. A pulse runs through all of it every four seconds, and another at each click on the hero:
 * the vortex draws tight around it, the neck flares, a light sweeps across the squares of the
 * portrait with a glow about them, the ribbon lifts, and a comet keeps pace on the divider over
 * the links at the foot. Dots near the pointer are pushed away and lit, as the portrait's squares are.
 *
 * On the dark theme it is red and gold, on the light one forest and tomato: lib/flow/palette.ts.
 * Changing theme changes the colours and nothing else: nothing here starts again.
 *
 * As the page loads, the portrait's squares fly in from the left through the vortex, and on the
 * light theme the cells of his hair with them. This draws them on their way; PixelPortrait draws
 * each from the moment it lands, and keeps the clock both follow. The arithmetic is
 * lib/flow/flow.ts, a port of the approved prototype, and lib/flow/frame.ts places it by where the
 * page has the portrait, the name and the role, so no dot covers any text.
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
    // then a frame's work, and none of it holds up the page becoming usable. The portrait's clock
    // waits for it to be done, so none of it is done while the portrait comes together.
    const set = settingUp();
    let stop: (() => void) | undefined;
    const wait = requestAnimationFrame(() => {
      stop = start(canvas, hero, context, set);
    });
    return () => {
      cancelAnimationFrame(wait);
      stop?.();
      set();
    };
  }, []);

  return <canvas ref={ref} className="hero-flow" aria-hidden="true" />;
}
