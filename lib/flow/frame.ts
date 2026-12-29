import type { FlowFrame } from "./flow.ts";

/*
 * Where the particle flow goes on the live hero. The prototype drew over one fixed picture of the
 * hero, 1774 by 887, and its numbers are places on that picture. Here each is measured from the
 * same thing on the live page instead: the portrait's own edges, the hero's edges, the foot of the
 * name and the top of the role. So the vortex always converges on the portrait's left side, the
 * ribbon always starts at its right, both run out to the edges of the screen, and nothing is drawn
 * over the text.
 *
 * Plain arithmetic, tested in flow.test.ts.
 */

/** The portrait in the prototype's picture: its edges, down to the foot of the collar, and the side of a cell. */
export const REF_PORTRAIT = { left: 706, right: 1058, top: 188, bottom: 633 };
export const REF_CELL = 5.2;

/** The prototype's vortex: where it converged, how long it was, and how far from the left edge its far end began. */
const REF_NECK = 698;
const REF_VORTEX = 680;
/** The prototype's ribbon: where it started, how long it was, and how wide the picture was. */
const REF_RIBBON_FROM = 1070;
const REF_RIBBON = 696;
const REF_WIDTH = 1774;
/** The prototype let its dots fade out between these heights: 50 above the portrait and 25 below it. */
const REF_ABOVE = REF_PORTRAIT.top - 138;
const REF_BELOW = 658 - REF_PORTRAIT.bottom;
const REF_FADE_TOP = 38;
const REF_FADE_BOTTOM = 36;
/** From the line of flow to the nearer of those two heights, in the prototype. */
const REF_HALF_BAND = 247;

/**
 * Where the flow has less room beside the portrait than this share of the portrait's height, it
 * starts and ends further in, over the loose squares of his hair, up to where his face begins.
 */
const ROOM_WANTED = 0.45;
/** His face begins this share of the picture's width in from either side. */
const FACE_INSET = 15 / 69;
/**
 * The prototype's vortex was 680 long and about 412 across at its mouth. With less room beside the
 * portrait it is shorter, and it may then be this much wider for its length than the prototype's,
 * and no more: past that it stops reading as a funnel.
 */
const FATTEST = 2.2;
/** A dot is never drawn smaller than this share of the prototype's. */
const DOT_LEAST = 0.5;

export type HeroBox = {
  /** The hero, in CSS pixels. */
  width: number;
  height: number;
  /** The portrait's edges, from the hero's top left: the grid across, and from its top to the foot of the collar. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The side of a cell of the portrait. */
  cell: number;
  /** The flow stays under this height and over this one: the foot of the name, and the top of the role. */
  ceiling: number;
  floor: number;
};

/**
 * The frame the flow is drawn in, from where the hero has its parts.
 *
 * Along the flow, lengths follow the room there is: the vortex runs from the left edge to the
 * portrait, the ribbon from the portrait to the right edge. Across it they follow the portrait,
 * which the flow stays level with, as far as the room above and below allows. A dot's size follows
 * both, so the flow is as dense as the prototype's whatever shape it takes.
 */
export function flowFrame(box: HeroBox): FlowFrame {
  const unit = box.cell / REF_CELL;
  const tall = box.bottom - box.top;
  const cy = (box.top + box.bottom) / 2 + 0.5 * unit;

  // The band the dots keep to.
  const bandTop = Math.max(box.top - REF_ABOVE * unit, box.ceiling);
  const bandBottom = Math.min(box.bottom + REF_BELOW * unit, box.floor);
  const half = Math.max(Math.min(cy - bandTop, bandBottom - cy), 1);
  const widest = half / REF_HALF_BAND;

  const inset = (room: number) => Math.min(Math.max(ROOM_WANTED * tall - room, 0), FACE_INSET * (box.right - box.left));
  const vx = box.left + (REF_NECK - REF_PORTRAIT.left) * unit + inset(box.left);
  const rx = box.right + (REF_RIBBON_FROM - REF_PORTRAIT.right) * unit - inset(box.width - box.right);

  const vAlong = Math.max(vx, 1) / REF_NECK;
  const rAlong = Math.max(box.width - rx, 1) / (REF_WIDTH - REF_RIBBON_FROM);
  const vAcross = Math.min(unit, widest, FATTEST * vAlong);
  const rAcross = Math.min(unit, widest, FATTEST * rAlong);
  const dot = (along: number, across: number) => Math.min(Math.max(Math.sqrt(along * across), DOT_LEAST), Math.max(unit, DOT_LEAST));

  return {
    width: box.width,
    height: box.height,
    unit,
    cy,
    cx: (box.left + box.right) / 2,
    vx,
    vLength: REF_VORTEX * vAlong,
    vAlong,
    vAcross,
    vDot: dot(vAlong, vAcross),
    rx,
    rLength: REF_RIBBON * rAlong,
    rAlong,
    rAcross,
    rDot: dot(rAlong, rAcross),
    bandTop,
    bandTopFade: Math.min(REF_FADE_TOP * unit, half * 0.4),
    bandBottom,
    bandBottomFade: Math.min(REF_FADE_BOTTOM * unit, half * 0.4),
  };
}

/** How much of a dot at height `y` shows: all of it inside the band, less toward its edges, none outside. */
export function bandAlpha(frame: FlowFrame, y: number): number {
  const top = (y - frame.bandTop) / frame.bandTopFade;
  if (top <= 0) return 0;
  const bottom = (frame.bandBottom - y) / frame.bandBottomFade;
  if (bottom <= 0) return 0;
  return (top < 1 ? top : 1) * (bottom < 1 ? bottom : 1);
}

/*
 * The divider: a hairline above the row of actions and links at the foot of the hero, from gutter
 * to gutter, which the comet runs along. The prototype's picture had the tagline on a line of its
 * own over that row, and the hairline between the two. On the live hero the tagline and the role
 * can stand in the hairline's way, so it is measured: it lies a little above the row, and where
 * something stands on that height it stops short of it on either side and goes on beyond.
 */

/** Something the hairline must not cross: its box, in the hero's pixels. */
export type Obstacle = { left: number; right: number; top: number; bottom: number };

export type Rule = {
  y: number;
  /** The hairline runs from `from` to `to`, less the gap between `gapFrom` and `gapTo`. Both are infinite where it has none. */
  from: number;
  to: number;
  gapFrom: number;
  gapTo: number;
};

/** The hairline lies this far above the row at most, in CSS pixels, and this far at least. */
export const RULE_ABOVE = 14;
export const RULE_ABOVE_LEAST = 9;
/** It stays this far clear of anything above or below it, and stops this far short of anything in its way. */
export const RULE_CLEAR = 8;
export const RULE_SHORT = 24;
/** A piece of it shorter than this is not drawn. */
export const RULE_LEAST = 48;

/**
 * Where the hairline goes: `rowTop` is the top of the row of actions and links, `from` and `to` the
 * gutters. Null where no piece of it would be long enough to read as a line.
 */
export function placeRule(rowTop: number, from: number, to: number, obstacles: Obstacle[]): Rule | null {
  let y = rowTop - RULE_ABOVE;
  // Something that ends just over it: it moves down, clear of that, if it can stay clear of the row too.
  for (const { bottom } of obstacles) {
    if (bottom <= y && bottom + RULE_CLEAR > y && bottom + RULE_CLEAR <= rowTop - RULE_ABOVE_LEAST) y = bottom + RULE_CLEAR;
  }
  y = Math.round(y);
  let gapFrom = Infinity;
  let gapTo = -Infinity;
  for (const { left, right, top, bottom } of obstacles) {
    if (y + RULE_CLEAR <= top || y - RULE_CLEAR >= bottom) continue;
    gapFrom = Math.min(gapFrom, left - RULE_SHORT);
    gapTo = Math.max(gapTo, right + RULE_SHORT);
  }
  if (gapTo < gapFrom) return to - from >= RULE_LEAST ? { y, from, to, gapFrom: Infinity, gapTo: Infinity } : null;
  gapFrom = Math.max(gapFrom, from);
  gapTo = Math.min(gapTo, to);
  if (gapFrom - from < RULE_LEAST && to - gapTo < RULE_LEAST) return null;
  return { y, from, to, gapFrom, gapTo };
}

/** How much of the hairline, and of a comet on it, there is at `x`: none in the gap, and fading over `soft` pixels at its two ends. */
export function ruleAlpha(rule: Rule, x: number, soft = 18): number {
  if (x <= rule.gapFrom - soft || x >= rule.gapTo + soft) return 1;
  if (x >= rule.gapFrom && x <= rule.gapTo) return 0;
  return x < rule.gapFrom ? (rule.gapFrom - x) / soft : (x - rule.gapTo) / soft;
}
