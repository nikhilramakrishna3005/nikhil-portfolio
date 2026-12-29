import { Board } from "@/lib/canvas/board";
import { box, disk, Glows, type Ctx } from "@/lib/canvas/draw";
import { clamp, css, ease, shade, type RGB, type Tones } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import {
  applicants,
  filledBy,
  GATE_OPENS,
  GATE_X,
  outcome,
  RUN_LENGTH,
  SETTLED,
  setup,
  SLOTS,
  slotSpot,
  spotAt,
  stepAt,
  TO_SLOT,
  type Mode,
  type Runner,
  type Spot,
  type Step,
  type Tally,
} from "./simulate";

/**
 * The FairShot demo's picture and its state: a crowd, a queue, a gate and forty slots, drawn as
 * the design draws them. lib/seats/simulate.ts says who is where. This draws it and keeps the
 * run's clock.
 *
 * Left alone it plays one rule, then the other, for ever. Once the visitor picks a rule, replays
 * or pauses, it stops changing rule by itself, and each finished run is said in words.
 */

export type SeatsUI = {
  mode: Mode;
  paused: boolean;
  /** The visitor has picked something, so the demo no longer changes rule by itself. */
  manual: boolean;
  /** Slots filled so far, by kind. */
  people: number;
  bots: number;
  step: Step;
  /** The gate has opened: the crowd has gone to the queue, and the run's share of slots is shown in its place. */
  open: boolean;
  /** The finished run, to be read out. Only once the visitor has picked something. */
  report: (Tally & { mode: Mode }) | null;
};

/** The part of the design's sheet the canvas shows: from its left and top edge, this wide and tall. */
export const PICTURE = { x: 76, y: 283, width: 960, height: 309 };

/** Where the crowd stands, which the run's share of slots takes over once the gate has opened. */
const COVER = { x: 87, y: 283, width: 322, height: 295 };
/** How long the crowd takes to give way to it, in seconds. */
const COVER_TIME = 0.55;
/** The picture is wide enough to carry the run's share of slots over the crowd. Below this it stands under the picture. */
const COVERS = "(min-width: 750px)";

/** The fall-off of this design's glows. */
const INNER = 0.36;
/** A dot is never drawn smaller than this many CSS pixels across, however small the picture is. */
const LEAST = 1.2;

const first: SeatsUI = { mode: 0, paused: false, manual: false, people: 0, bots: 0, step: "arriving", open: false, report: null };

export class SeatsBoard extends Board<SeatsUI> {
  private pool = applicants();
  private runners: Runner[] = setup(this.pool, 0);
  private time = 0;
  private reported = false;
  private glows = new Glows();
  private spot: Spot = { x: 0, y: 0, progress: 0, age: 0 };
  /** What never moves, painted once for the current size and theme: the dotted ground and the gate's dots. */
  private ground: HTMLCanvasElement | null = null;
  private scale = 1;
  private covers = false;

  constructor() {
    super(first);
  }

  protected begin(reduced: boolean) {
    this.time = 0;
    this.reported = false;
    this.runners = setup(this.pool, 0);
    this.set({ ...first, paused: reduced });
  }

  /** Runs a rule from the start. */
  choose(mode: Mode) {
    this.set({ paused: false, manual: true });
    this.run(mode);
    this.refresh();
  }

  replay() {
    this.choose(this.ui.mode);
  }

  /** Pauses, or goes on from where it was. */
  toggle() {
    this.set({ paused: !this.ui.paused });
    this.refresh();
  }

  /** Whether the applicant who takes slot `slot` under the rule now running is a bot. */
  botAt(slot: number): boolean {
    return this.runners[slot]?.bot ?? false;
  }

  private run(mode: Mode) {
    this.time = 0;
    this.reported = false;
    this.runners = setup(this.pool, mode);
    this.set({ mode, people: 0, bots: 0, step: "arriving", open: false, report: null });
  }

  tick(dt: number): boolean {
    if (this.ui.paused) return false;
    this.time += dt;
    if (!this.ui.manual && this.time >= RUN_LENGTH) this.run(this.ui.mode ? 0 : 1);
    const { people, bots } = filledBy(this.runners, this.time);
    this.set({ people, bots, step: stepAt(this.time, people + bots), open: this.time > GATE_OPENS });
    if (this.time > SETTLED && !this.reported) {
      this.reported = true;
      if (this.ui.manual) this.set({ report: { ...outcome(this.runners), mode: this.ui.mode } });
    }
    return true;
  }

  prepare(view: View) {
    this.scale = view.width / PICTURE.width;
    this.covers = window.matchMedia(COVERS).matches;
    const layer = this.ground ?? document.createElement("canvas");
    layer.width = Math.max(Math.round(view.width * view.ratio), 1);
    layer.height = Math.max(Math.round(view.height * view.ratio), 1);
    const c = layer.getContext("2d");
    if (!c) return;
    this.ground = layer;
    const k = this.scale * view.ratio;
    c.setTransform(k, 0, 0, k, -PICTURE.x * k, -PICTURE.y * k);
    c.clearRect(PICTURE.x, PICTURE.y, PICTURE.width, PICTURE.height);
    const { tones } = view;
    const speck = shade(tones, 0.15);
    for (let x = 86; x <= 1021; x += 22) {
      for (let y = 331; y <= 566; y += 22) box(c, x, y, 1.6, 1.6, speck);
    }
    for (let j = 0; j < 36; j++) disk(c, GATE_X, 329 + j * 7, this.least(1.45), tones.gold);
  }

  /** A radius, or the least one that still shows at this size. */
  private least(r: number): number {
    return Math.max(r, LEAST / 2 / this.scale);
  }

  private glow(c: Ctx, x: number, y: number, r: number, k: number, colour: RGB) {
    this.glows.draw(c, x, y, r, colour, clamp(k), 1, INNER);
  }

  paint(c: Ctx, view: View) {
    const { tones } = view;
    const { runners, time, spot } = this;
    const k = this.scale;
    c.save();
    c.scale(k, k);
    c.translate(-PICTURE.x, -PICTURE.y);
    if (this.ground) c.drawImage(this.ground, PICTURE.x, PICTURE.y, PICTURE.width, PICTURE.height);

    const ink = tones.ink;
    const red = tones.red;
    const empty = shade(tones, 0.4);
    const filled = this.ui.people + this.ui.bots;

    // The slots: a ring while empty, a dot once taken, and a pop as each is.
    for (let i = 0; i < SLOTS; i++) {
      const [x, y] = slotSpot(i);
      const age = time - runners[i].seat - TO_SLOT;
      const colour = runners[i].bot ? red : ink;
      if (age < 0) {
        disk(c, x, y, 10, empty, 0, Math.PI * 2, 1.3);
      } else {
        disk(c, x, y, 8, colour);
        if (age < 0.4) {
          const p = age / 0.4;
          c.globalAlpha = 1 - p;
          disk(c, x, y, 10 + p * 9, tones.gold, 0, Math.PI * 2, 1.3);
          this.glow(c, x, y, 23, (1 - p) * 0.65, this.tint(tones, colour));
          c.globalAlpha = 1;
        }
      }
    }

    // Everyone else: in the crowd, on the way to the queue, waiting, or crossing from the gate.
    let gate = 0;
    for (const runner of runners) {
      const colour = runner.bot ? red : ink;
      spotAt(runner, time, spot);
      const { x, y, progress, age } = spot;
      if (runner.bot && progress > 0 && progress < 1) {
        // A bot leaves a trail behind it.
        for (let j = 1; j < 8; j++) {
          c.globalAlpha = (8 - j) * 0.085;
          disk(c, x - j * 4 * Math.sin(progress * Math.PI), y, this.least(3 - j * 0.18), colour);
        }
        c.globalAlpha = 1;
      }
      if (age >= TO_SLOT) continue;
      if (age >= 0) {
        const near = clamp(1 - Math.abs(GATE_X - x) / 24);
        gate = Math.max(gate, near);
        this.glow(c, GATE_X, y, 22, near * 0.95, tones.glowGold);
        this.glow(c, x, y, 13, 0.5, this.tint(tones, colour));
      }
      if (runner.bot && progress < 1) this.glow(c, x, y, 11, 0.35, tones.glowRed);
      disk(c, x, y, this.least(age >= 0 ? 4.8 : 3.7), colour);
    }

    // The gate is lit from when it opens until the last slot is taken, and flares as each one passes.
    if (time >= GATE_OPENS && filled < SLOTS) {
      c.fillStyle = css(tones.gold, 0.25 + gate * 0.6);
      c.fillRect(GATE_X - 1, 328, 2, 248);
      this.glow(c, GATE_X, 326, 12, 0.85, tones.glowGold);
    }

    // The crowd gives way to the run's share of slots, which the page sets in its place.
    if (this.covers && time > GATE_OPENS) {
      c.globalCompositeOperation = "destination-out";
      c.globalAlpha = ease((time - GATE_OPENS) / COVER_TIME);
      c.fillRect(COVER.x, COVER.y, COVER.width, COVER.height);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    }
    c.restore();
  }

  /** The colour of the light a dot gives off: its own on the dark theme, tomato on paper. */
  private tint(tones: Tones, colour: RGB): RGB {
    return tones.light ? tones.glowRed : colour;
  }
}
