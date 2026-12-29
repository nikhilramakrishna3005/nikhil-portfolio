import { css, TAU, type RGB, type Tones } from "./kit";

/**
 * The few shapes the pictures are made of, drawn on a 2D canvas. Colours come in as RGB and leave
 * as CSS, so a strength can always be given beside one.
 */

export type Ctx = CanvasRenderingContext2D;

export function box(c: Ctx, x: number, y: number, w: number, h: number, colour: RGB, alpha = 1) {
  c.fillStyle = css(colour, alpha);
  c.fillRect(x, y, w, h);
}

export function line(c: Ctx, x: number, y: number, X: number, Y: number, colour: RGB, width = 1, alpha = 1) {
  c.strokeStyle = css(colour, alpha);
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(X, Y);
  c.stroke();
}

/** A filled disc, or with a width a ring or an arc of one. */
export function disk(c: Ctx, x: number, y: number, r: number, colour: RGB, start = 0, end = TAU, width = 0, alpha = 1) {
  c.beginPath();
  c.arc(x, y, r, start, end);
  if (width) {
    c.lineWidth = width;
    c.strokeStyle = css(colour, alpha);
    c.stroke();
  } else {
    c.fillStyle = css(colour, alpha);
    c.fill();
  }
}

/** A shape given as an SVG path: filled, or with a width its outline. */
export function path(c: Ctx, shape: Path2D, colour: RGB, width = 0) {
  if (width) {
    c.strokeStyle = css(colour);
    c.lineWidth = width;
    c.stroke(shape);
  } else {
    c.fillStyle = css(colour);
    c.fill(shape);
  }
}

/** Side of a glow's picture, in pixels. A glow is soft, so it scales up from this without showing. */
const SPRITE = 128;

/**
 * A soft round light, as the designs draw it: full at the middle, a third as strong three tenths
 * of the way out, gone at the edge. Each colour is painted once and then only copied, since a page
 * draws dozens of these a frame.
 */
export class Glows {
  private sprites = new Map<string, HTMLCanvasElement>();

  private sprite(colour: RGB, inner: number, mid: number): HTMLCanvasElement {
    const key = `${colour.join(",")}/${inner}/${mid}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = SPRITE;
      const c = sprite.getContext("2d");
      if (c) {
        const half = SPRITE / 2;
        const fade = c.createRadialGradient(half, half, 0, half, half, half);
        fade.addColorStop(0, css(colour, 1));
        fade.addColorStop(inner, css(colour, mid));
        fade.addColorStop(1, css(colour, 0));
        c.fillStyle = fade;
        c.fillRect(0, 0, SPRITE, SPRITE);
      }
      this.sprites.set(key, sprite);
    }
    return sprite;
  }

  /**
   * The light at x, y with radius r and strength k. `stretch` flattens it or draws it tall.
   * It is laid over what is there. On the dark theme that reads as light. On the light theme the
   * colour is tomato, which only ever darkens the paper. `inner` and `mid` are the design's own
   * fall-off: how far out the middle stop is, and how strong the light still is there.
   */
  draw(c: Ctx, x: number, y: number, r: number, colour: RGB, k: number, stretch = 1, inner = 0.3, mid = 1 / 3) {
    if (k <= 0.002 || r <= 0) return;
    const before = c.globalAlpha;
    c.globalAlpha = before * Math.min(k, 1);
    c.drawImage(this.sprite(colour, inner, mid), x - r, y - r * stretch, 2 * r, 2 * r * stretch);
    c.globalAlpha = before;
  }

  clear() {
    this.sprites.clear();
  }
}

/** The colour a glow is drawn in on this theme, for one that is gold or red on the dark theme. */
export const glowOf = (tones: Tones, gold: boolean): RGB => (gold ? tones.glowGold : tones.glowRed);
