import { Board } from "@/lib/canvas/board";
import { disk, Glows, line, path, type Ctx } from "@/lib/canvas/draw";
import { blend, css, shade, stepOf, TAU, type Tones } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import {
  budgetAt,
  BUDGET_DOTS,
  BASKET,
  CALL_APART,
  CALL_Y,
  callSpot,
  clockAt,
  dropAt,
  duelAt,
  flipped,
  grocerySpot,
  GUARD_Y,
  LOOP,
  nextBudget,
  raceAt,
  RINGS,
  settled,
  STILL,
  type Race,
  type Side,
} from "./moves";

/**
 * The three small demos under "More work", drawn as their design draws them. Each is a picture on
 * a canvas of its own with a clock of its own. lib/more/moves.ts has the arithmetic. The words in
 * and around each picture are the page's own text, which components/work-demo.tsx sets over it.
 *
 * A picture is drawn in the design's numbers, where each column runs 222 to either side of its
 * middle, and is scaled as a whole to the canvas.
 */

/** The part of a column a picture shows: this far to either side of the middle, from this height, this tall. */
export const PICTURE = { half: 222, top: 366, height: 290 };

/** Shades the design uses, as steps from the ground to the ink. */
const SPECK = stepOf("#594541");
const QUIET = stepOf("#675951");
const TRACK = stepOf("#32282a");
const TICK = stepOf("#685852");
const SPENT = stepOf("#403534");

type Paused = { paused: boolean };

abstract class Demo<UI extends Paused> extends Board<UI> {
  protected time = 0;
  protected glows = new Glows();
  /** What never moves, painted once for the current size and theme. */
  private back: HTMLCanvasElement | null = null;
  private scale = 1;
  /** Whether the light behind the picture is red, not gold. */
  protected warm = false;

  protected begin(reduced: boolean) {
    this.time = reduced ? STILL : 0;
    this.build();
    this.set({ paused: reduced } as Partial<UI>);
    this.sync();
  }

  /** Pauses, or goes on from where it was. */
  pause(paused: boolean) {
    this.set({ paused } as Partial<UI>);
    this.refresh();
  }

  tick(dt: number): boolean {
    if (this.ui.paused) return false;
    this.time = (this.time + dt) % LOOP;
    this.sync();
    return true;
  }

  prepare(view: View) {
    this.scale = view.width / (2 * PICTURE.half);
    const layer = this.back ?? document.createElement("canvas");
    layer.width = Math.max(Math.round(view.width * view.ratio), 1);
    layer.height = Math.max(Math.round(view.height * view.ratio), 1);
    const c = layer.getContext("2d");
    if (!c) return;
    this.back = layer;
    const k = this.scale * view.ratio;
    c.setTransform(k, 0, 0, k, PICTURE.half * k, -PICTURE.top * k);
    c.clearRect(-PICTURE.half, PICTURE.top, 2 * PICTURE.half, PICTURE.height);
    const { tones } = view;
    // A faint light, and a field of specks that thins towards its edge.
    this.glows.draw(c, 0, 508, 173, this.warm ? tones.glowRed : tones.glowGold, 0.057);
    const speck = shade(tones, SPECK);
    for (let x = -190; x < 191; x += 12) {
      for (let y = 375; y < 635; y += 12) {
        const f = 1 - Math.hypot(x / 205, (y - 500) / 140);
        if (f > 0) disk(c, x, y, f * 0.94, speck);
      }
    }
    this.still(c, tones);
  }

  paint(c: Ctx, view: View) {
    const k = this.scale;
    c.save();
    c.scale(k, k);
    c.translate(PICTURE.half, -PICTURE.top);
    if (this.back) c.drawImage(this.back, -PICTURE.half, PICTURE.top, 2 * PICTURE.half, PICTURE.height);
    this.draw(c, view.tones);
    c.restore();
  }

  /** Makes the shapes the picture is drawn from. Called once the page is there. */
  protected build(): void {}
  /** Draws what never moves, over the specks. */
  protected still(c: Ctx, tones: Tones): void {
    void c;
    void tones;
  }
  /** Says in the page's words where the clock now stands. */
  protected abstract sync(): void;
  protected abstract draw(c: Ctx, tones: Tones): void;
}

/* Two calls, one attempt. */

export type GuardUI = Paused & { done: boolean; winner: Side };

const SIDES: Side[] = [-1, 1];
/** How many straight pieces a call's curved way is drawn in. */
const WAY = 50;

export class Guard extends Demo<GuardUI> {
  private flip = 0;
  private race: Race = { done: false, winner: -1, progress: 0, flare: 0 };
  private ways: Path2D[] = [];
  private phone: Path2D | null = null;
  private shield: Path2D | null = null;

  constructor() {
    super({ paused: false, done: false, winner: -1 });
  }

  protected build() {
    this.ways = SIDES.map((side) => {
      const way = new Path2D();
      for (let n = 0; n <= WAY; n++) way.lineTo(...callSpot(side, n / WAY));
      return way;
    });
    this.phone = new Path2D("M -10 -14 Q -15 -12 -12 -4 Q -7 9 6 13 Q 12 15 15 8 L 8 3 L 4 6 Q -3 3 -6 -4 L -3 -8 L -7 -14 Z");
    this.shield = new Path2D("M0 425 L14 431 L13 443 Q12 452 0 459 Q-12 452 -13 443 L-14 431 Z");
  }

  /** Runs both calls again, and this time the other one gets the attempt. */
  again() {
    this.flip = flipped(this.time, this.flip);
    this.time = this.ui.paused ? 3 : 0;
    this.sync();
    this.refresh();
  }

  protected sync() {
    raceAt(this.time, this.flip, this.race);
    this.set({ done: this.race.done, winner: this.race.winner } as Partial<GuardUI>);
  }

  protected draw(c: Ctx, tones: Tones) {
    const { done, winner, progress, flare } = this.race;
    const { ink, gold, red, ground } = tones;
    SIDES.forEach((side, index) => {
      const colour = done ? (side === winner ? gold : red) : ink;
      const x0 = side * CALL_APART;
      // The whole way, quietly, and over it the part the call has covered.
      path(c, this.ways[index], shade(tones, QUIET), 1.65);
      c.beginPath();
      for (let n = 0; n <= WAY; n++) c.lineTo(...callSpot(side, (n / WAY) * progress));
      c.lineWidth = 2.4;
      c.strokeStyle = css(done ? colour : ink);
      c.stroke();
      if (progress > 0 && progress < 1) {
        const [x, y] = callSpot(side, progress);
        this.glows.draw(c, x, y, 25, tones.glowGold, 0.8);
        disk(c, x, y, 4, tones.light ? tones.red : ink);
      }
      disk(c, x0, CALL_Y, 32, ground);
      disk(c, x0, CALL_Y, 32, colour, 0, TAU, 1.7);
      if (this.phone) {
        c.save();
        c.translate(x0, CALL_Y);
        path(c, this.phone, colour);
        c.restore();
      }
      if (done) {
        // A tick for the call that went through, a cross for the one that was stopped.
        const x = x0 + 23;
        disk(c, x, 542, 11, colour);
        if (side === winner) {
          line(c, x - 5, 542, x - 1, 546, ground, 2);
          line(c, x - 1, 546, x + 5, 538, ground, 2);
        } else {
          line(c, x - 4, 538, x + 4, 546, ground, 2);
          line(c, x + 4, 538, x - 4, 546, ground, 2);
        }
      }
    });
    // The guard, lit brightest at the moment it decides.
    this.glows.draw(c, 0, GUARD_Y, 64, tones.glowGold, flare);
    disk(c, 0, GUARD_Y, 32, ground);
    disk(c, 0, GUARD_Y, 32, gold, 0, TAU, 1.4);
    if (this.shield) path(c, this.shield, gold, 1.9);
    line(c, -6, 441, -1, 446, gold, 2);
    line(c, -1, 446, 7, 436, gold, 2);
  }
}

/* A one-on-one duel. */

export type DuelUI = Paused & { clock: string };

/** Where the rings are centred. */
const DUEL_Y = 506;

export class Duel extends Demo<DuelUI> {
  private reverse = false;
  protected warm = true;

  constructor() {
    super({ paused: false, clock: clockAt(0) });
  }

  /** Swaps who is ahead. */
  swap() {
    this.reverse = !this.reverse;
    this.refresh();
  }

  protected sync() {
    this.set({ clock: clockAt(this.time) } as Partial<DuelUI>);
  }

  protected still(c: Ctx, tones: Tones) {
    const minor = shade(tones, TICK);
    const major = blend(tones.ground, tones.gold, 0.78);
    for (let j = 0; j < 80; j++) {
      const a = (j * TAU) / 80;
      const fifth = j % 5 === 0;
      const to = fifth ? 133 : 127;
      line(c, 123 * Math.sin(a), DUEL_Y - 123 * Math.cos(a), to * Math.sin(a), DUEL_Y - to * Math.cos(a), fifth ? major : minor, fifth ? 2 : 1);
    }
    for (const ring of RINGS) disk(c, 0, DUEL_Y, ring.radius, shade(tones, TRACK), 0, TAU, ring.width);
  }

  protected draw(c: Ctx, tones: Tones) {
    const shares = duelAt(this.time, this.reverse);
    RINGS.forEach((ring, index) => {
      const colour = index ? tones.gold : tones.red;
      const a = shares[index] * TAU - TAU / 4;
      disk(c, 0, DUEL_Y, ring.radius, colour, -TAU / 4, a, ring.width);
      const x = ring.radius * Math.cos(a);
      const y = DUEL_Y + ring.radius * Math.sin(a);
      this.glows.draw(c, x, y, 21, index ? tones.glowGold : tones.glowRed, 0.6);
      disk(c, x, y, 5.2, tones.light ? tones.ground : tones.ink);
    });
  }
}

/* A basket filled to a budget. */

export type CartUI = Paused & { within: boolean };

export class Cart extends Demo<CartUI> {
  /** The visitor's own budget, or 0 while the demo goes through its own. */
  private chosen = 0;
  private shapes: Record<"leaf" | "loaf" | "carrot" | "basket", Path2D> | null = null;

  constructor() {
    super({ paused: false, within: false });
  }

  protected build() {
    this.shapes = {
      leaf: new Path2D("M-19 -20 L-5 -21 L-2 -32 L3 -22 L16 -23 L6 -17 L10 -10 L0 -16 L-10 -10 L-7 -17 Z"),
      loaf: new Path2D("M-25 20 L-25 -22 C-25 -61 25 -61 25 -22 L25 20 Q0 35 -25 20"),
      carrot: new Path2D("M-18 -24 Q0 -33 18 -24 L2 40 Z"),
      basket: new Path2D("M-127 486 L-99 586 Q-96 605 -80 605 L80 605 Q96 605 99 586 L127 486"),
    };
  }

  /** Moves on to the next budget and fills the basket again. */
  change() {
    this.chosen = nextBudget(this.time, this.chosen);
    this.time = this.ui.paused ? 2 : 0;
    this.sync();
    this.refresh();
  }

  private budget(): number {
    return budgetAt(this.time, this.chosen);
  }

  protected sync() {
    this.set({ within: settled(this.time % BASKET, this.budget()) } as Partial<CartUI>);
  }

  protected draw(c: Ctx, tones: Tones) {
    const shapes = this.shapes;
    if (!shapes) return;
    const budget = this.budget();
    const u = this.time % BASKET;
    const { ink, gold } = tones;
    const spent = shade(tones, SPENT);
    for (let j = 0; j < BUDGET_DOTS; j++) disk(c, -51 + 19 * j, 403, 5, j < budget * 3 ? gold : spent);

    for (let j = 0; j < budget; j++) {
      const z = dropAt(u, j);
      if (z <= 0) continue;
      const [x, y, scale] = grocerySpot(j, z);
      c.save();
      c.translate(x, y);
      c.scale(scale, scale);
      this.grocery(c, j, tones);
      c.restore();
    }

    // The basket goes over what is in it.
    c.save();
    c.lineJoin = "round";
    path(c, shapes.basket, ink, 3);
    line(c, -144, 486, 144, 486, ink, 4);
    for (let i = -3; i <= 3; i++) line(c, i * 33, 490, i * 25, 602, ink, 1.3, 0.48);
    line(c, -112, 546, 112, 546, ink, 1.4, 0.48);
    c.restore();
  }

  /** One of the four groceries, drawn about its own middle: a tomato, a loaf, a head of garlic, a carrot. */
  private grocery(c: Ctx, kind: number, tones: Tones) {
    const shapes = this.shapes;
    if (!shapes) return;
    const { ink, gold, red, ground, light } = tones;
    if (kind === 0) {
      disk(c, 0, 0, 28, red);
      disk(c, -5, -4, 23, red);
      path(c, shapes.leaf, gold);
      disk(c, -12, -6, 4, blend(red, light ? ground : ink, 0.7));
    } else if (kind === 1) {
      c.rotate(-0.28);
      path(c, shapes.loaf, gold);
      const score = light ? ground : blend(gold, ground, 0.55);
      for (let i = 0; i < 3; i++) line(c, -17, -19 + i * 15, 8, -29 + i * 15, score, 4);
    } else if (kind === 2) {
      const pale = light ? blend(ink, ground, 0.2) : ink;
      const deep = light ? blend(ink, ground, 0.5) : blend(gold, ground, 0.25);
      for (let i = -2; i <= 2; i++) {
        c.save();
        c.rotate(i * 0.43);
        c.beginPath();
        c.ellipse(0, -24, 11, 33, 0, 0, TAU);
        c.fillStyle = css(i % 2 ? pale : deep);
        c.fill();
        line(c, 0, 0, 0, -42, ground, 1.3);
        c.restore();
      }
    } else {
      c.rotate(0.65);
      path(c, shapes.carrot, red);
      for (let i = -1; i <= 1; i++) line(c, 0, -24, i * 13, -48, gold, 6);
      for (let i = 0; i < 3; i++) line(c, -10 + i * 2, -13 + 12 * i, 4, -13 + 12 * i, ground, 1.5);
    }
  }
}

/** The three demos. There is one of each on the page, and one Pause for all of them. */
export const guard = new Guard();
export const duel = new Duel();
export const cart = new Cart();

export function pauseAll(paused: boolean) {
  guard.pause(paused);
  duel.pause(paused);
  cart.pause(paused);
}
