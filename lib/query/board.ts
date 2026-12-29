import { Board } from "@/lib/canvas/board";
import { box, disk, Glows, line, type Ctx } from "@/lib/canvas/draw";
import { blend, css, shade, stepOf, type RGB } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import {
  arriveAt,
  COLUMNS,
  elapsedAt,
  finishAt,
  lessAt,
  litAt,
  LOOP,
  minuteOf,
  MINUTES,
  progressOf,
  ROWS,
  shimmer,
  shownAt,
  STILL,
  TALL,
} from "./runtime";

/**
 * The comparison under Experience, drawn as its design draws it: two rows of dots that fill along
 * one scale of minutes, a marker at each row's leading edge, and under them the scale with a
 * cursor. lib/query/runtime.ts has the arithmetic. The words and the numbers are the page's own
 * text, which components/query-runtime.tsx sets over the picture.
 *
 * It runs by itself, round and round: both rows fill, the faster stops halfway, what it saved
 * comes in, the finished picture is held, then it fades and begins again. There is nothing to
 * press. Where motion is not welcome it stands finished.
 */

/** The part of the design's sheet the canvas shows. */
export const PICTURE = { x: 603, y: 397, width: 931, height: 284 };

/** Where the scale starts, and how wide a minute is on it. */
const SCALE_X = 626;
const MINUTE = 59;
/** The middle of each row, and of the scale's line. */
const ROW_Y = [478, 595];
const SCALE_Y = 631;
/** The dots of a row are this far apart, up and down. */
const STEP = 6.5;

const DOT = stepOf("#332e2f");
const DOT_FIRST = stepOf("#494041");
const TICK = stepOf("#756965");

export class QueryBoard extends Board<object> {
  private time = 0;
  /** True where motion is not welcome: the clock stands at the finished picture. */
  private still = false;
  private glows = new Glows();
  /** What never moves, painted once for the current size and theme: the unlit dots and the scale. */
  private back: HTMLCanvasElement | null = null;
  private scale = 1;
  /** The box "less time" fades in and out within. */
  private frame: HTMLElement | null = null;
  private less = -1;

  constructor() {
    super({});
  }

  protected begin(reduced: boolean) {
    this.time = reduced ? STILL : 0;
    this.still = reduced;
    this.frame = this.canvas?.closest<HTMLElement>(".query") ?? null;
    this.less = -1;
    this.sync();
  }

  end() {
    this.frame?.style.removeProperty("--less");
    super.end();
    this.frame = null;
  }

  tick(dt: number): boolean {
    if (this.still) return false;
    this.time = (this.time + dt) % LOOP;
    this.sync();
    return true;
  }

  /** Tells the page how far "less time" is in: it comes as the faster query finishes, and goes with the rest. */
  private sync() {
    const less = Math.round(lessAt(elapsedAt(this.time)) * shownAt(this.time) * 100) / 100;
    if (less !== this.less) {
      this.less = less;
      this.frame?.style.setProperty("--less", String(less));
    }
  }

  prepare(view: View) {
    this.scale = view.width / PICTURE.width;
    const layer = this.back ?? document.createElement("canvas");
    layer.width = Math.max(Math.round(view.width * view.ratio), 1);
    layer.height = Math.max(Math.round(view.height * view.ratio), 1);
    const c = layer.getContext("2d");
    if (!c) return;
    this.back = layer;
    const k = this.scale * view.ratio;
    c.setTransform(k, 0, 0, k, -PICTURE.x * k, -PICTURE.y * k);
    c.clearRect(PICTURE.x, PICTURE.y, PICTURE.width, PICTURE.height);
    const { tones } = view;
    const dot = shade(tones, DOT);
    const first = shade(tones, DOT_FIRST);
    for (const y of ROW_Y) {
      for (let j = 0; j < COLUMNS; j++) {
        const x = SCALE_X + minuteOf(j) * MINUTE;
        for (let k2 = -3; k2 <= 3; k2++) disk(c, x, y + STEP * k2, 1.65, j % 8 === 0 ? first : dot);
      }
    }
    const tick = shade(tones, TICK);
    for (let i = 0; i <= MINUTES; i++) box(c, SCALE_X + MINUTE * i, 632, 1, i % 5 ? 6 : 11, tick);
    line(c, SCALE_X, SCALE_Y, SCALE_X + MINUTES * MINUTE, SCALE_Y, tones.rule, 1.5);
  }

  paint(c: Ctx, view: View) {
    const { tones } = view;
    const { time } = this;
    const k = this.scale;
    const elapsed = elapsedAt(time);
    // All that is lit goes together at the end of a turn, so the next begins from what is left: the unlit dots.
    const shown = shownAt(time);
    c.save();
    c.scale(k, k);
    c.translate(-PICTURE.x, -PICTURE.y);
    if (this.back) c.drawImage(this.back, PICTURE.x, PICTURE.y, PICTURE.width, PICTURE.height);

    const half = (TALL - 1) / 2;
    ROWS.forEach((limit, row) => {
      const y = ROW_Y[row];
      const progress = progressOf(row, elapsed);
      // The slower query's dots are the ink, a little dimmed. The faster one's are red.
      const colour: RGB = row ? tones.red : blend(tones.ground, tones.ink, 0.88);
      c.fillStyle = css(colour);
      for (let j = 0; j < COLUMNS; j++) {
        const lit = litAt(progress, j);
        if (lit <= 0) break;
        const x = SCALE_X + minuteOf(j) * MINUTE;
        for (let up = -half; up <= half; up++) {
          c.globalAlpha = lit * shown * shimmer(j, up, time);
          c.beginPath();
          c.arc(x, y + STEP * up, 2.37, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.globalAlpha = 1;
      const x = SCALE_X + MINUTE * progress;
      if (progress > 0 && progress < limit) {
        // The leading edge, while the query is still running.
        this.glows.draw(c, x, y, 64, row ? tones.glowRed : tones.glowGold, 0.45);
        box(c, x - 1, y - 25, 2, 50, tones.ink);
      }
      const finish = row ? finishAt(elapsed) : 0;
      if (finish > 0) {
        // Where the faster query finished.
        c.globalAlpha = finish * shown;
        this.glows.draw(c, x, y, 56, tones.glowRed, 0.42);
        line(c, x, y - 26, x, y + 26, tones.gold, 2);
        c.globalAlpha = 1;
      }
    });

    // The cursor leaves with the rest and comes back in at the start, before the count begins.
    const cursor = SCALE_X + elapsed * MINUTE;
    c.globalAlpha = shown * arriveAt(time);
    line(c, SCALE_X, SCALE_Y, cursor, SCALE_Y, tones.gold, 1.7);
    disk(c, cursor, SCALE_Y, 5, tones.gold);
    c.globalAlpha = 1;
    c.restore();
  }
}
