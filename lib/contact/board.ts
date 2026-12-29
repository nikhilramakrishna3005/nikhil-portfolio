import { Board } from "@/lib/canvas/board";
import { box, disk, Glows, line, type Ctx } from "@/lib/canvas/draw";
import { blend, css, type RGB, type Tones } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import file from "@/lib/portrait/portrait-pixels.json";
import { upToCollar } from "@/lib/portrait/role";
import {
  columnX,
  dotAt,
  FACE_TOP,
  faceOf,
  flapTip,
  FLAP_OVER,
  floatAt,
  glowAt,
  lightAt,
  LIT,
  LOOP,
  openAt,
  PITCH,
  RISE,
  riseAt,
  scanAt,
  SQUARE,
  squareAt,
  STILL,
} from "./envelope";

/**
 * The picture beside "Let's talk", drawn as its design draws it: a red envelope that opens, and a
 * card that rises out of it carrying his portrait, with a line of light passing over it.
 * lib/contact/envelope.ts has the arithmetic.
 *
 * The portrait is the hero's own: the cells of lib/portrait/portrait-pixels.json, each drawn as
 * one square at the strength of its level. Nothing else is ever drawn as his face.
 */

/** The part of the design's sheet the canvas shows, from its left and top edge. It is this wide, and as tall as the canvas. */
export const PICTURE = { x: 810, y: 112, width: 790 };

/** Where the envelope rests on the sheet. */
const AT = { x: 1210, y: 510 };
/** Its corners, about its middle, and the size of the card. */
const LEFT: Pt = [-222, -110];
const RIGHT: Pt = [222, -110];
const CARD = { x: -192, y: -103, width: 384, height: 236 };
/** The portrait is drawn on the card at this scale, this far below its middle. */
const FACE = { scale: 0.49, y: 13 };

type Pt = readonly [number, number];
export type EnvelopeUI = { paused: boolean };

/** Down to the foot of his collar, as the hero draws it: the two stray squares under it are left out. */
const face = faceOf(upToCollar(file));

class Envelope extends Board<EnvelopeUI> {
  private time = 0;
  private glows = new Glows();
  private scale = 1;

  constructor() {
    super({ paused: false });
  }

  protected begin(reduced: boolean) {
    this.time = reduced ? STILL : 0;
    this.set({ paused: reduced });
  }

  /** Pauses, or goes on from where it was. */
  toggle() {
    this.set({ paused: !this.ui.paused });
    this.refresh();
  }

  tick(dt: number): boolean {
    if (this.ui.paused) return false;
    this.time = (this.time + dt) % LOOP;
    return true;
  }

  prepare(view: View) {
    this.scale = view.width / PICTURE.width;
  }

  paint(c: Ctx, view: View) {
    const { tones } = view;
    const { time } = this;
    const { red, ground, ink, light } = tones;
    // The envelope's reds: its inside, its sides, its lower flap, its upper flap, and a brighter edge.
    const inside = light ? blend(red, ink, 0.45) : blend(ground, red, 0.34);
    const sides = light ? blend(red, ink, 0.18) : blend(ground, red, 0.75);
    const lower = light ? red : blend(ground, red, 0.96);
    const upper = light ? blend(red, ground, 0.14) : blend(red, ink, 0.07);
    const edge = light ? blend(red, ground, 0.3) : blend(red, ink, 0.25);
    const open = openAt(time);
    const { drop, turn } = floatAt(time);
    const tip: Pt = [0, flapTip(open)];

    c.save();
    c.scale(this.scale, this.scale);
    c.translate(AT.x - PICTURE.x, AT.y - PICTURE.y + drop);
    c.rotate(turn);
    this.glows.draw(c, 0, 0, 390, tones.glowRed, 0.23);

    this.shape(c, [LEFT, RIGHT, [222, 135], [-222, 135]], inside, red);
    // Open, the flap stands behind the card.
    if (open > FLAP_OVER) this.shape(c, [LEFT, tip, RIGHT], inside, red);

    c.save();
    c.translate(0, -RISE * riseAt(time));
    this.card(c, tones);
    c.restore();

    this.shape(c, [LEFT, [0, 50], RIGHT, [222, 135], [-222, 135]], sides, red);
    this.shape(c, [[-222, 135], [0, -1], [222, 135]], lower, edge);
    // Shut, it lies over the front.
    if (open <= FLAP_OVER) this.shape(c, [LEFT, tip, RIGHT], upper, edge);
    const dot = light ? ground : tones.gold;
    for (let j = 0; j < 3; j++) disk(c, dotAt(time, j), 106, 2.2, dot);
    c.restore();
  }

  /**
   * The card and the portrait on it. On the dark theme it is a dark card with ivory squares and a
   * gold line of light. On paper it is a forest card with paper squares and a tomato line, so his
   * face still reads light on dark, in the page's own three colours.
   */
  private card(c: Ctx, tones: Tones) {
    const { ground, ink, gold, red, light } = tones;
    const ground2 = light ? ink : blend(ground, red, 0.05);
    const mark = light ? ground : gold;
    const square = light ? ground : blend(ink, gold, 0.25);
    const lit = light ? red : gold;
    box(c, CARD.x, CARD.y, CARD.width, CARD.height, light ? ground2 : blend(ground2, ink, 0.04));
    c.strokeStyle = css(light ? ink : gold);
    c.lineWidth = 1.6;
    c.strokeRect(CARD.x, CARD.y, CARD.width, CARD.height);

    const scan = scanAt(this.time);
    c.save();
    c.translate(0, FACE.y);
    c.scale(FACE.scale, FACE.scale);
    this.glows.draw(c, 0, 20, 270, light ? tones.glowRed : tones.glowGold, glowAt(scan));
    for (let col = 0; col < face.cols; col++) {
      const cells = face.columns[col];
      if (cells.length === 0) continue;
      const x = columnX(col, face.cols);
      // The line's light is the same all the way down a column.
      const lightHere = lightAt(x, scan);
      c.fillStyle = css(lightHere > LIT ? lit : square);
      let level = 0;
      for (const cell of cells) {
        if (cell.level !== level) {
          level = cell.level;
          c.globalAlpha = squareAt(level, lightHere);
        }
        c.fillRect(x, FACE_TOP + cell.row * PITCH, SQUARE, SQUARE);
      }
    }
    c.globalAlpha = 1;
    c.restore();

    // A short rule and a dot at either side of him.
    for (const side of [-1, 1]) {
      line(c, side * 157, 6, side * 123, 6, mark);
      disk(c, side * 117, 6, 2, mark);
    }
  }

  private shape(c: Ctx, points: readonly Pt[], fill: RGB, edge: RGB) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = css(fill);
    c.fill();
    c.strokeStyle = css(edge);
    c.lineWidth = 2;
    c.stroke();
  }
}

/** There is one envelope on the page, and its Pause is elsewhere in the section. */
export const envelope = new Envelope();
