import type { EyeLine } from "../portrait/role.ts";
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
/**
 * Where the flow meets the portrait at the edges of his hair, each end stops this many pixels
 * short of them: near enough to touch, and never inside. A dot is drawn from its place to the
 * right and down. So the vortex, whose last dots are up to 3 pixels across on a phone and stray
 * about one more, converges 4 before the left edge, and the ribbon, whose first dot starts where
 * the ribbon does, 1 after the right one. That keeps both within about 6 pixels of the outline on
 * the row of his eyes itself, where his hair is a cell narrower than just above it.
 */
const NECK_CLEAR = 4;
const RIBBON_CLEAR = 1;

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
  /** Given where the flow is to meet the portrait at the outer edges of his hair, level with his eyes: a phone. Left out, it is level with the portrait's middle. */
  eyes?: EyeLine;
};

/**
 * The frame the flow is drawn in, from where the hero has its parts.
 *
 * Along the flow, lengths follow the room there is: the vortex runs from the left edge to the
 * portrait, the ribbon from the portrait to the right edge. Across it they follow the portrait,
 * which the flow stays level with, as far as the room above and below allows. A dot's size follows
 * both, so the flow is as dense as the prototype's whatever shape it takes.
 *
 * With an eye line the flow is level with his eyes: its line is the middle of that row. The vortex
 * converges just outside the outline of his hair on that row and the ribbon starts just outside it
 * on the other side, NECK_CLEAR and RIBBON_CLEAR away, however little room there is beside the
 * portrait: it never runs in over his hair. Only where it is anchored changes. Its lengths and
 * sizes follow from the room that leaves, as they do everywhere.
 */
export function flowFrame(box: HeroBox): FlowFrame {
  const unit = box.cell / REF_CELL;
  const tall = box.bottom - box.top;
  const middle = (box.top + box.bottom) / 2 + 0.5 * unit;

  // The band the dots keep to, and the room the flow has in it about the portrait's middle.
  const bandTop = Math.max(box.top - REF_ABOVE * unit, box.ceiling);
  const bandBottom = Math.min(box.bottom + REF_BELOW * unit, box.floor);
  const widest = Math.max(Math.min(middle - bandTop, bandBottom - middle), 1) / REF_HALF_BAND;

  const inset = (room: number) => Math.min(Math.max(ROOM_WANTED * tall - room, 0), FACE_INSET * (box.right - box.left));
  const eyes = box.eyes;
  const vx = eyes ? box.left + eyes.from * box.cell - NECK_CLEAR : box.left + (REF_NECK - REF_PORTRAIT.left) * unit + inset(box.left);
  const rx = eyes ? box.left + eyes.to * box.cell + RIBBON_CLEAR : box.right + (REF_RIBBON_FROM - REF_PORTRAIT.right) * unit - inset(box.width - box.right);

  // The line, and from it to the nearer edge of the band: the dots fade toward each edge over a share of that.
  const cy = eyes ? box.top + (eyes.row + 0.5) * box.cell : middle;
  const half = Math.max(Math.min(cy - bandTop, bandBottom - cy), 1);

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
 * Where the picture's own grid lies in the prototype's picture: its top left corner, and the side
 * of a cell. Measured from that picture, as scripts/build_silhouette.py says. What the prototype
 * placed on the portrait itself is placed by it here: where the scan is held back, the light on
 * his face and the glow about him. Everything else keeps to REF_PORTRAIT above, as it did.
 */
export const REF_GRID = { x: 702.9, y: 190.5, cell: 5.24 };

/** The prototype's `x` across its picture as columns of the portrait's grid from its left edge, and its `y` as rows from its top. */
export const gridCol = (x: number) => (x - REF_GRID.x) / REF_GRID.cell;
export const gridRow = (y: number) => (y - REF_GRID.y) / REF_GRID.cell;

/*
 * The divider: one hairline at the foot of the hero, between the tagline and the row of actions and
 * links. The page draws it and the stylesheet places it, so it is one even line that nothing is
 * drawn across. The comet runs along it, so all the flow needs is where the page has put it. Where
 * the page leaves it out, as on a phone with no clear room for it, there is no comet either.
 */

export type Rule = {
  /** The top of the hairline. */
  y: number;
  /** The hairline runs from `from` to `to`. */
  from: number;
  to: number;
};

/** A line shorter than this, or one the page has not drawn at all, has no comet. */
export const RULE_LEAST = 48;

/**
 * Where the comet runs: `line` is the hairline's box as the page has laid it out, from the hero's
 * top left corner in CSS pixels. The browser paints a hairline on whole device pixels, `ratio` of
 * them to a CSS pixel, and the comet is drawn on the same ones. Null where there is no line.
 */
export function ruleAt(line: { top: number; left: number; right: number }, ratio: number): Rule | null {
  if (!(line.right - line.left >= RULE_LEAST)) return null;
  const device = ratio > 0 ? ratio : 1;
  return { y: Math.round(line.top * device) / device, from: line.left, to: line.right };
}
