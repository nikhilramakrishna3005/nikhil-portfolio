import { disk, Glows, type Ctx } from "@/lib/canvas/draw";
import { clamp, shade, stepOf, TAU, type RGB, type Tones } from "@/lib/canvas/kit";
import type { Picture, Stage, View } from "@/lib/canvas/stage";
import {
  ageAt,
  CROSSING,
  GATE,
  GATE_X,
  GLOW,
  LENGTH,
  orders,
  SETTLED,
  pathAt,
  progressAt,
  SHEET,
  SLOTS,
  slotSpot,
  tallyAt,
  type Entry,
  type Point,
} from "./simulate";

/**
 * The FairShot demo's two pictures and the one run they share: the same two hundred entries under
 * first come, first served on the left and under the random draw on the right, each crossing a
 * gate to forty slots. lib/seats/simulate.ts says who is where. This draws it and keeps the clock.
 *
 * The run waits until the demo has come into view, plays once, and stops on its last frame. Pause
 * holds it and Play goes on, and Replay starts it again from the top with the same entries. Where
 * motion is not welcome it stands on its last frame from the start, and Replay still plays it.
 */

export type SeatsUI = {
  /** Not yet seen, playing, held by the visitor, or finished. */
  state: "waiting" | "running" | "paused" | "done";
  /** Slots filled so far under each rule, by kind: first come, first served, then the random draw. */
  people: readonly [number, number];
  bots: readonly [number, number];
  /** A run the visitor asked for has finished, and may be read out. */
  report: boolean;
};

/** Enough of the demo is in view to start it: this share of it, or of the screen where it is taller than that. */
const SEEN = 0.6;
/** A dot is never drawn smaller than this many CSS pixels across, however small the picture is. */
const LEAST = 1.2;
/** The dots an entry leaves behind it on the way across, and how far back along its path each one is. */
const TRAIL = 7;
const TRAIL_STEP = 0.009;
/** The design's greys, as steps between the ground and the ink: an empty slot's ring, and the place an entry has left. */
const RING = stepOf("#585151");
const LEFT = stepOf("#403a38");

const first: SeatsUI = { state: "waiting", people: [0, 0], bots: [0, 0], report: false };
const same = (a: readonly [number, number], b: readonly [number, number]) => a[0] === b[0] && a[1] === b[1];

/** One of the two pictures: the run under one rule, on one canvas. */
class Panel implements Picture {
  private stage: Stage | null = null;
  private glows = new Glows();
  private spot: Point = { x: 0, y: 0 };
  private run: SeatsRun;
  private order: Entry[];

  constructor(run: SeatsRun, order: Entry[]) {
    this.run = run;
    this.order = order;
  }

  start(stage: Stage, reduced: boolean, canvas: HTMLCanvasElement) {
    this.stage = stage;
    this.run.join(reduced, canvas);
    stage.open();
    stage.wake();
  }

  end() {
    this.stage = null;
    this.run.leave();
  }

  /** Draws once and, if the run is moving, keeps the frames coming. */
  refresh() {
    this.stage?.redraw();
    this.stage?.wake();
  }

  tick(dt: number): boolean {
    return this.run.advance(dt);
  }

  prepare() {
    this.glows.clear();
  }

  paint(c: Ctx, view: View) {
    const { tones } = view;
    const { order, spot } = this;
    const time = this.run.now();
    const k = view.width / SHEET.width;
    const least = LEAST / 2 / k;
    c.save();
    c.scale(k, k);

    // The slots, empty: forty rings. And the gate: a dotted line.
    c.strokeStyle = `rgb(${shade(tones, RING).join(" ")})`;
    c.lineWidth = Math.max(1.5, 1 / k);
    c.beginPath();
    for (let place = 0; place < SLOTS; place++) {
      const [x, y] = slotSpot(place);
      c.moveTo(x + 9.75, y);
      c.arc(x, y, 9.75, 0, TAU);
    }
    c.stroke();
    this.dots(c, tones.gold, (add) => {
      for (let dot = 0; dot < GATE.dots; dot++) add(GATE_X, GATE.top + GATE.step * dot, Math.max(1.35, least));
    });

    // Everyone who has not set off, in the crowd: people, then bots.
    for (const bots of [false, true]) {
      this.dots(c, bots ? tones.red : tones.ink, (add) => {
        for (let place = order.length - 1; place >= 0; place--) {
          const entry = order[place];
          if (entry.bot === bots && progressAt(place, time) === 0) add(entry.x, entry.y, Math.max(3.7, least));
        }
      });
    }

    // Those who have: the place each left, and the entry on its way across or in its slot. The later ones are drawn first.
    const left = shade(tones, LEFT);
    for (let place = SLOTS - 1; place >= 0; place--) {
      const progress = progressAt(place, time);
      if (progress === 0) continue;
      const entry = order[place];
      const colour = entry.bot ? tones.red : tones.ink;
      const light = this.tint(tones, colour);
      disk(c, entry.x, entry.y, Math.max(2, least), left);
      if (progress === 1) {
        const [x, y] = slotSpot(place);
        disk(c, x, y, 8.4, colour);
        // The slot glows for a moment as it is taken.
        const since = ageAt(place, time) - CROSSING;
        if (since < GLOW) this.glow(c, x, y, 19, 0.65 * (1 - since / GLOW), light);
        continue;
      }
      for (let behind = 1; behind <= TRAIL; behind++) {
        pathAt(entry, place, progress - behind * TRAIL_STEP, spot);
        c.globalAlpha = 0.38 * (1 - behind / (TRAIL + 1));
        disk(c, spot.x, spot.y, Math.max(4 - behind * 0.37, least), colour);
      }
      c.globalAlpha = 1;
      pathAt(entry, place, progress, spot);
      // The gate lights up where the entry passes it.
      this.glow(c, GATE_X, spot.y, 22, clamp(1 - Math.abs(spot.x - GATE_X) / 32), tones.glowGold);
      this.glow(c, spot.x, spot.y, 12, 0.39, light);
      disk(c, spot.x, spot.y, Math.max(4.4, least), colour);
    }
    c.restore();
  }

  /** Many dots of one colour, filled together. */
  private dots(c: Ctx, colour: RGB, each: (add: (x: number, y: number, r: number) => void) => void) {
    c.fillStyle = `rgb(${colour.join(" ")})`;
    c.beginPath();
    each((x, y, r) => {
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, TAU);
    });
    c.fill();
  }

  /** A soft light that falls off evenly from its middle, as the design's does. */
  private glow(c: Ctx, x: number, y: number, r: number, k: number, colour: RGB) {
    this.glows.draw(c, x, y, r, colour, clamp(k), 1, 0.5, 0.5);
  }

  /** The colour of the light a dot gives off: its own on the dark theme, tomato on paper. */
  private tint(tones: Tones, colour: RGB): RGB {
    return tones.light ? tones.glowRed : colour;
  }
}

export class SeatsRun {
  private orders = orders();
  private time = 0;
  /** The frame the clock was last moved on in. Both pictures tick in every frame, and the clock moves once. */
  private frame = -1;
  /** The visitor started this run, so its result is read out when it ends. */
  private asked = false;
  private watching: IntersectionObserver | null = null;
  private joined = 0;
  private listeners = new Set<() => void>();
  private ui: SeatsUI = first;

  /** The two pictures: first come, first served, then the random draw. usePicture gives each its canvas. */
  readonly panels: readonly [Panel, Panel] = [new Panel(this, this.orders[0]), new Panel(this, this.orders[1])];

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.ui;

  /** The run's clock, in seconds. */
  now(): number {
    return this.time;
  }

  private set(patch: Partial<SeatsUI>) {
    const next = { ...this.ui, ...patch };
    const was = this.ui;
    if (next.state === was.state && next.report === was.report && same(next.people, was.people) && same(next.bots, was.bots)) return;
    this.ui = next;
    for (const listener of this.listeners) listener();
  }

  /**
   * A picture has its canvas. The first one sets the run up: on its last frame where motion is not
   * welcome, and otherwise waiting until enough of the demo is in view.
   */
  join(reduced: boolean, canvas: HTMLCanvasElement) {
    this.joined++;
    if (this.joined > 1) return;
    this.asked = false;
    if (reduced) {
      this.time = SETTLED;
      this.count("done");
      return;
    }
    this.time = 0;
    this.set({ ...first });
    const demo = canvas.closest("[data-demo]") ?? canvas;
    this.watching = new IntersectionObserver(
      ([entry]) => {
        const screen = entry.rootBounds?.height ?? window.innerHeight;
        if (entry.intersectionRatio < SEEN && entry.intersectionRect.height < SEEN * screen) return;
        this.watching?.disconnect();
        this.watching = null;
        if (this.ui.state === "waiting") this.play();
      },
      { threshold: [0.2, 0.4, SEEN, 0.8, 1] },
    );
    this.watching.observe(demo);
  }

  /** A picture has lost its canvas. With the last one gone, nothing is waited for any longer. */
  leave() {
    this.joined = Math.max(0, this.joined - 1);
    if (this.joined > 0) return;
    this.watching?.disconnect();
    this.watching = null;
  }

  /** Pauses, or goes on from where it was. A finished run has nothing to go on with. */
  toggle() {
    const { state } = this.ui;
    if (state === "done") return;
    // Held before it has begun, it waits for Play and no longer for being seen.
    if (state === "running" || state === "waiting") this.set({ state: "paused" });
    else this.play();
  }

  /** Starts the run again from the top, with the same entries and the same draw. */
  replay() {
    this.time = 0;
    this.asked = true;
    this.set({ people: [0, 0], bots: [0, 0], report: false });
    this.play();
  }

  private play() {
    this.set({ state: "running" });
    for (const panel of this.panels) panel.refresh();
  }

  /** Counts the slots filled under each rule, and says where the run stands. */
  private count(state: SeatsUI["state"]) {
    const [served, drawn] = [tallyAt(this.orders[0], this.time), tallyAt(this.orders[1], this.time)];
    this.set({
      state,
      people: [served.people, drawn.people],
      bots: [served.bots, drawn.bots],
      report: state === "done" && this.asked,
    });
  }

  /**
   * Moves the run on by `dt` seconds, once a frame however many pictures ask. True while it will
   * look different next frame. The run is done at LENGTH, and the pictures go on a moment longer,
   * until the last slot's glow has gone.
   */
  advance(dt: number): boolean {
    const { state } = this.ui;
    if (state === "waiting" || state === "paused" || this.time >= SETTLED) return false;
    const frame = Number(document.timeline?.currentTime ?? performance.now());
    if (frame !== this.frame) {
      this.frame = frame;
      this.time = Math.min(this.time + dt, SETTLED);
      this.count(this.time >= LENGTH ? "done" : "running");
    }
    return this.time < SETTLED;
  }
}
