import { HOLD, first, next, seedOf, type Step } from "./autoplay";
import type { Phase, SeatsPicture, Shot } from "./picture";
import { simulate, type Outcome, type Setup, type Tally } from "./simulate";

/**
 * Plays the seat demo for ever, in the order lib/seats/autoplay.ts gives: each run, its result
 * held, then a crossfade into the next run. It starts the first time it is seen.
 *
 * One clock drives it, and it only moves while the picture is on screen in a seen tab. Out of
 * sight everything waits, a run, a hold or a crossfade, and goes on from exactly where it was.
 *
 * Frames come from requestAnimationFrame and do nothing but move the clock and draw. The page hears
 * from a timer, never from a frame: where a run has got to at most four times a second, and once
 * when it ends. A held result draws nothing at all, and the next crowd is worked out while it is
 * held, so the next run starts with nothing left to do.
 */

export type LoopEvents = {
  /** A run is about to begin: called as the crossfade into it starts. */
  onRun: (step: Step, outcome: Outcome) => void;
  /** Where the run has got to. Called only when that changed, and at most every REPORT_EVERY ms. */
  onProgress: (phase: Phase, tally: Tally) => void;
  onEnd: (outcome: Outcome) => void;
};

/** Ms for one run's end to fade into the next one's start. */
export const FADE = 450;
/** Ms between reports to the page while a run plays. */
const REPORT_EVERY = 250;
/** A longer gap between frames is a stall, not time the viewer saw pass. */
const STALL = 50;
/**
 * Ms before a hold ends that the held frame is drawn once more. After a canvas has stood still,
 * the browser's first draw on it can take a frame or two longer. Spent here, on a frame that does
 * not change, it is never seen, and the crossfade after it starts on a canvas that is ready.
 */
const PRIME = 200;

type Stage = "ready" | "fade" | "run" | "hold";

export class SeatsLoop {
  private step: Step = first;
  private outcome: Outcome;
  /** The run fading out while the next one fades in. */
  private prior: Outcome | null = null;
  /** The next run's outcome, worked out during a hold. */
  private upcoming: Outcome | null = null;
  private stage: Stage = "ready";
  /** Ms into the stage. */
  private at = 0;
  private seen = false;
  private frame = 0;
  private last = 0;
  private holdTimer = 0;
  private primeTimer = 0;
  private holdFrom = 0;
  private reportTimer = 0;
  private prepareTimer = 0;
  private reported = "";

  constructor(
    private readonly picture: SeatsPicture,
    private readonly setup: Setup,
    private readonly events: LoopEvents,
  ) {
    this.outcome = this.make(first);
    picture.draw(this.shot());
  }

  /** On screen in a seen tab, or not. The first time it is, the loop begins. */
  setSeen(seen: boolean) {
    if (seen === this.seen) return;
    this.seen = seen;
    if (!seen) return this.sleep();
    if (this.stage === "ready") this.begin(null);
    this.wake();
  }

  dispose() {
    this.seen = false;
    this.sleep();
    window.clearTimeout(this.prepareTimer);
  }

  private make(step: Step) {
    return simulate({ ...this.setup, seed: seedOf(step) }, step.rule);
  }

  private shot(at = this.at): Shot {
    return { outcome: this.outcome, at };
  }

  /** Starts the run of the step on hand, fading in from the run before it if there was one. */
  private begin(prior: Outcome | null) {
    this.prior = prior;
    this.stage = prior ? "fade" : "run";
    this.at = 0;
    this.reported = "";
    this.events.onRun(this.step, this.outcome);
  }

  private wake() {
    if (!this.seen) return;
    if (this.stage === "fade" || this.stage === "run") {
      this.last = performance.now();
      if (!this.frame) this.frame = requestAnimationFrame(this.tick);
      if (this.stage === "run") this.startReports();
    } else if (this.stage === "hold" && !this.holdTimer) {
      this.holdFrom = performance.now();
      this.holdTimer = window.setTimeout(this.release, Math.max(this.at, 0));
      this.primeTimer = window.setTimeout(() => {
        this.frame = requestAnimationFrame(() => {
          this.frame = 0;
          this.picture.draw(this.shot(Infinity));
        });
      }, Math.max(this.at - PRIME, 0));
    }
  }

  private sleep() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.stopReports();
    window.clearTimeout(this.primeTimer);
    if (this.holdTimer) {
      window.clearTimeout(this.holdTimer);
      this.holdTimer = 0;
      // In a hold, `at` counts down what is left of it.
      this.at -= performance.now() - this.holdFrom;
    }
  }

  private tick = (now: number) => {
    this.frame = 0;
    this.at += Math.min(Math.max(now - this.last, 0), STALL);
    this.last = now;

    if (this.stage === "fade") {
      const way = this.at / FADE;
      if (way < 1) {
        this.picture.draw({ outcome: this.prior!, at: Infinity }, this.shot(0), way * way * (3 - 2 * way));
        this.frame = requestAnimationFrame(this.tick);
        return;
      }
      this.prior = null;
      this.stage = "run";
      this.at = 0;
      this.startReports();
    }

    const length = this.picture.length(this.outcome);
    if (this.at < length) {
      this.picture.draw(this.shot());
      this.frame = requestAnimationFrame(this.tick);
      return;
    }

    // The run is over: its end, drawn once, is held.
    this.picture.draw(this.shot(length));
    this.stopReports();
    const ended = this.outcome;
    window.setTimeout(() => {
      this.report(length);
      this.events.onEnd(ended);
    }, 0);
    this.step = next(this.step);
    this.stage = "hold";
    this.at = HOLD[this.step.rule];
    this.prepare();
    this.wake();
  };

  /** Works out the next run while this result is held, outside any frame. */
  private prepare() {
    const coming = next(this.step);
    this.prepareTimer = window.setTimeout(() => {
      this.upcoming = this.make(coming);
      this.picture.length(this.upcoming);
    }, 0);
  }

  private release = () => {
    this.holdTimer = 0;
    this.step = next(this.step);
    const prior = this.outcome;
    this.outcome = this.upcoming ?? this.make(this.step);
    this.upcoming = null;
    this.begin(prior);
    this.wake();
  };

  private startReports() {
    if (this.reportTimer) return;
    this.report(this.at);
    this.reportTimer = window.setInterval(() => this.report(this.at), REPORT_EVERY);
  }

  private stopReports() {
    window.clearInterval(this.reportTimer);
    this.reportTimer = 0;
  }

  private report(at: number) {
    const { phase, tally } = this.picture.progress(this.shot(at));
    const key = `${phase} ${tally.people} ${tally.bots}`;
    if (key === this.reported) return;
    this.reported = key;
    this.events.onProgress(phase, tally);
  }
}
