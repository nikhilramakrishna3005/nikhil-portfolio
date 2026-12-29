import type { Picture, Stage, View } from "./stage";

/**
 * A picture that also has a few things the page shows in words or lets the visitor change: whether
 * it is paused, which rule is running, a count. Those live here as one small object, `ui`, which
 * the page reads with useSyncExternalStore. It changes when the visitor presses something or the
 * picture reaches a new step, never once a frame, so drawing never makes React work.
 *
 * The board is made when its component is, before there is a canvas. usePicture gives it the stage
 * once the canvas is there, and says whether motion is welcome.
 */
export abstract class Board<UI extends object> implements Picture {
  protected stage: Stage | null = null;
  private listeners = new Set<() => void>();
  protected ui: UI;

  constructor(ui: UI) {
    this.ui = ui;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.ui;

  /** Changes what the page shows. Nothing happens if nothing changed. */
  protected set(patch: Partial<UI>) {
    let changed = false;
    for (const key of Object.keys(patch) as (keyof UI)[]) {
      if (this.ui[key] !== patch[key]) changed = true;
    }
    if (!changed) return;
    this.ui = { ...this.ui, ...patch };
    for (const listener of this.listeners) listener();
  }

  protected canvas: HTMLCanvasElement | null = null;

  /** The canvas is there. `reduced` is true where motion is not welcome: the picture then starts paused. */
  start(stage: Stage, reduced: boolean, canvas: HTMLCanvasElement) {
    this.stage = stage;
    this.canvas = canvas;
    this.begin(reduced);
    stage.open();
    stage.wake();
  }

  end() {
    this.stage = null;
    this.canvas = null;
  }

  /** Sets the picture up for a visitor who does, or does not, want motion. */
  protected abstract begin(reduced: boolean): void;

  /** Draws once and, if the picture is moving, keeps the frames coming. */
  protected refresh() {
    this.stage?.redraw();
    this.stage?.wake();
  }

  prepare?(view: View): void;
  abstract tick(dt: number): boolean;
  abstract paint(c: CanvasRenderingContext2D, view: View): void;
}
