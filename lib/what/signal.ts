import { Board } from "@/lib/canvas/board";
import { box, Glows, type Ctx } from "@/lib/canvas/draw";
import { css, hex, mix, type RGB, type Tones } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import {
  carries,
  follow,
  LAYERS,
  LIGHTS,
  LINE_END,
  lineEnd,
  linePacket,
  LINES,
  lineSlant,
  lineStart,
  LOOP,
  MONITOR,
  node,
  onLine,
  packet,
  pulseAt,
  SCENE,
  SCREEN_LOOP,
  screenEdge,
  screenOn,
  screenStep,
  shownAt,
  spark,
  sweep,
} from "./cycle";

/**
 * What is drawn over him at his desk in "What I do": the light of his monitor, what is on its
 * screen, the sparks over his keyboard, and the lines that carry packets from the monitor to the
 * panel being shown. The two panels are the page's own text. This says which of them is on.
 *
 * The lines leave the middle of the screen's right edge and end just before the panel's words,
 * spread about the middle of them: its number, its name and its sentence, taken together. Each is
 * an S: it sets out straight across, turns, and comes in straight across, and the bundle is widest
 * half way. They stop short of the words and never cross any.
 *
 * The picture shows the first panel, then the second, and round again. Pointing at a panel holds
 * it for as long as the pointer is there. Pressing one keeps it, and pressing it again lets the
 * loop go on.
 *
 * It is one canvas over the whole of the held screen, in .signal inside the particle field's
 * stage, so it lies over the dots and moves with them. Everything in it is placed from where
 * .desk-frame and the panels are on the page.
 */

export type SignalUI = {
  /** The panel the visitor has kept, or -1 while the loop runs. */
  kept: number;
};

/** The monitor's screen is dark on either theme, so these three do not change with it. */
const SCREEN: RGB = hex("#100d0d");
const EDGE: RGB = hex("#5a4636");
const PAPER: RGB = hex("#f2ebdc");
/** The lines to the panel are a held-back gold or red on the dark theme, and forest ink on paper. */
const LINE_GOLD: RGB = hex("#be9951");

/** How many straight pieces a line's curve is drawn in: enough that its turns are round. */
const WAY = 48;

const number = (text: string | undefined, otherwise: number) => {
  const value = parseFloat(text ?? "");
  return Number.isFinite(value) ? value : otherwise;
};

export class Signal extends Board<SignalUI> {
  private clock = 0;
  /** 0 with the first panel on, 1 with the second. */
  private on = 0;
  private written = -1;
  /** What the monitor's screen has on it: one panel's label and network, and how much of them shows. */
  private screen = screenOn(0);
  private writtenScreen = -1;
  /** Told which panel is on, whenever that changes: the particle field, which tints its dots with the monitor's light. */
  private watchers = new Set<(on: number) => void>();
  private hover = -1;
  private reduced = false;
  private glows = new Glows();

  private wrap: HTMLElement | null = null;
  private pin: HTMLElement | null = null;
  private frame: HTMLElement | null = null;
  private panels: HTMLElement[] = [];
  private sized: ResizeObserver | null = null;

  /** Design units to CSS pixels, and where the design's corner falls on the canvas. */
  private k = 1;
  private ox = 0;
  private oy = 0;
  /**
   * Where each panel's words are on the canvas: their left edge, and the middle of their height.
   * And whether the panels stand beside the scene.
   */
  private ends: [number, number][] = [];
  private pk = 1;
  private beside = false;
  private edges: Path2D[] = [];

  constructor() {
    super({ kept: -1 });
  }

  protected begin(reduced: boolean) {
    this.reduced = reduced;
    this.clock = 0;
    this.on = Math.max(this.ui.kept, 0);
    this.written = -1;
    this.screen = screenOn(this.on);
    this.writtenScreen = -1;
    const canvas = this.canvas;
    const opening = canvas?.closest<HTMLElement>(".opening") ?? null;
    this.wrap = canvas?.parentElement ?? null;
    this.pin = opening?.querySelector<HTMLElement>(".what-pin") ?? null;
    this.frame = opening?.querySelector<HTMLElement>(".desk-frame") ?? null;
    this.panels = Array.from(opening?.querySelectorAll<HTMLElement>(".what-practice") ?? []);
    // The panels and the scene can move without the canvas changing size: a font arrives, a line wraps.
    this.sized?.disconnect();
    this.sized = new ResizeObserver(() => {
      this.measure();
      this.stage?.redraw();
    });
    for (const element of [this.frame, ...this.panels]) if (element) this.sized.observe(element);
    this.edges = LAYERS.map((layers) => {
      const lines = new Path2D();
      for (let j = 0; j < 3; j++) {
        for (let a = 0; a < layers[j]; a++) {
          for (let b = 0; b < layers[j + 1]; b++) {
            lines.moveTo(...node(layers, j, a));
            lines.lineTo(...node(layers, j + 1, b));
          }
        }
      }
      return lines;
    });
    this.measure();
    this.write();
  }

  end() {
    this.sized?.disconnect();
    this.sized = null;
    for (const element of [this.pin, this.wrap]) element?.style.removeProperty("--on");
    for (const property of ["top", "height", "--k", "--mx", "--my", "--shows", "--level"]) this.wrap?.style.removeProperty(property);
    super.end();
  }

  /** Pointing at a panel holds it. -1 when the pointer has left. */
  point(panel: number) {
    this.hover = panel;
  }

  /** Keeps a panel, or lets the loop go on if it is the one already kept. */
  keep(panel: number) {
    const kept = this.ui.kept === panel ? -1 : panel;
    this.set({ kept });
    if (this.reduced) {
      // Nothing moves, so the picture changes over at once.
      this.on = Math.max(kept, 0);
      this.screen = screenOn(this.on);
      this.write();
      this.stage?.redraw();
    }
  }

  prepare() {
    this.measure();
  }

  private measure() {
    const { canvas, frame, wrap } = this;
    if (!canvas || !frame || !wrap) return;
    const at = canvas.getBoundingClientRect();
    const scene = frame.getBoundingClientRect();
    if (scene.height === 0) return;
    this.k = scene.height / SCENE.height;
    this.ox = scene.left - at.left - SCENE.x * this.k;
    this.oy = scene.top - at.top - SCENE.y * this.k;
    // The canvas covers the screen the section is held on, wherever the stage has it just now.
    const held = this.pin?.getBoundingClientRect();
    const stage = wrap.parentElement?.getBoundingClientRect();
    if (held && stage && held.height > 0) {
      const top = `${(held.top - stage.top).toFixed(2)}px`;
      const height = `${held.height.toFixed(2)}px`;
      if (wrap.style.top !== top) wrap.style.top = top;
      if (wrap.style.height !== height) wrap.style.height = height;
    }
    this.ends = this.panels.map((panel) => {
      // The words are the number, the name and the sentence. The line over them is not part of them.
      const words = Array.from(panel.querySelectorAll<HTMLElement>(".what-meta, h3, .what-text"), (element) =>
        element.getBoundingClientRect(),
      );
      const place = panel.getBoundingClientRect();
      // A panel rises into place as the page brings it in, and nothing says when it has arrived. The
      // lines end where it comes to rest, so what is left of the rise is taken off.
      const [, rise = 0] = getComputedStyle(panel).translate.split(" ").map(parseFloat);
      const y = at.top + (Number.isFinite(rise) ? rise : 0);
      if (words.length === 0) return [place.left - at.left, place.top + place.height / 2 - y];
      const top = Math.min(...words.map((word) => word.top));
      const bottom = Math.max(...words.map((word) => word.bottom));
      return [Math.min(...words.map((word) => word.left)) - at.left, (top + bottom) / 2 - y];
    });
    // The panel's own design unit: it was drawn 532 wide.
    this.pk = (this.panels[0]?.getBoundingClientRect().width ?? 0) / 532 || this.k;
    // The lines only run where the panels stand to the right of the monitor, clear of it.
    const out = this.ox + (MONITOR.x + MONITOR.width + 26) * this.k;
    this.beside = this.ends.length === 2 && this.ends.every(([x]) => x > out);
    wrap.style.setProperty("--k", this.k.toFixed(5));
    wrap.style.setProperty("--mx", `${(this.ox + MONITOR.x * this.k).toFixed(2)}px`);
    wrap.style.setProperty("--my", `${(this.oy + MONITOR.y * this.k).toFixed(2)}px`);
  }

  /**
   * Tells the page which panel is on: the lines over the panels fill from it. And which of the
   * screen's two labels it shows, and how much of it: one goes out before the other comes in.
   */
  private write() {
    const level = Math.round(this.screen.level * 1000) / 1000;
    const screen = this.screen.shows * 2 + level;
    if (screen !== this.writtenScreen) {
      this.writtenScreen = screen;
      this.wrap?.style.setProperty("--shows", String(this.screen.shows));
      this.wrap?.style.setProperty("--level", String(level));
    }
    const value = Math.round(this.on * 1000) / 1000;
    if (value === this.written) return;
    this.written = value;
    for (const element of [this.pin, this.wrap]) element?.style.setProperty("--on", String(value));
    for (const watcher of this.watchers) watcher(value);
  }

  /**
   * Calls `watcher` with the panel that is on, 0 the first and 1 the second and between as they
   * change over: now, and at every change. Returns what stops it.
   */
  watch(watcher: (on: number) => void): () => void {
    this.watchers.add(watcher);
    watcher(Math.max(this.written, 0));
    return () => {
      this.watchers.delete(watcher);
    };
  }

  /**
   * One of the monitor's lights. It is the colour of the panel that is on, red for the first and
   * gold for the second, and one fades into the other as the panels change over. On paper both
   * are the same tomato, and it is drawn once.
   */
  private light(c: Ctx, tones: Tones, x: number, y: number, r: number, k: number, stretch: number) {
    const { on } = this;
    const [first, second] = [tones.glowRed, tones.glowGold];
    const same = first.every((value, i) => value === second[i]);
    if (same || on >= 0.999) this.glows.draw(c, x, y, r, second, k, stretch, 0.3, 0.376);
    else {
      this.glows.draw(c, x, y, r, first, k * (1 - on), stretch, 0.3, 0.376);
      this.glows.draw(c, x, y, r, second, k * on, stretch, 0.3, 0.376);
    }
  }

  tick(dt: number): boolean {
    if (this.reduced) return false;
    this.clock += dt;
    const wanted = this.hover >= 0 ? this.hover : this.ui.kept >= 0 ? this.ui.kept : shownAt((this.clock % LOOP) / LOOP);
    this.on += (wanted - this.on) * follow(dt);
    this.screen = screenStep(this.screen, wanted, dt);
    this.write();
    return true;
  }

  paint(c: Ctx, view: View) {
    const { tones } = view;
    const { k, on } = this;
    const t = (this.clock % LOOP) / LOOP;
    const progress = (this.clock % SCREEN_LOOP) / SCREEN_LOOP;
    const second = on > 0.5;
    const glowGold = tones.glowGold;
    const glowRed = tones.glowRed;

    c.save();
    c.translate(this.ox, this.oy);
    c.scale(k, k);

    const pulse = pulseAt(t);
    for (const light of LIGHTS) {
      this.light(c, tones, light.x, light.y, light.r, light.rest + light.swell * pulse, light.stretch);
    }

    // The screen, then the network of the panel it shows. The two are never drawn together.
    c.save();
    c.transform(1, MONITOR.skewY, MONITOR.skewX, 1, MONITOR.x, MONITOR.y);
    box(c, 0, 0, MONITOR.width, MONITOR.height, SCREEN);
    for (let i = 0; i < 2; i++) {
      const strength = i === this.screen.shows ? this.screen.level : 0;
      if (strength <= 0.003) continue;
      const layers = LAYERS[i];
      c.globalAlpha = strength;
      c.strokeStyle = css(EDGE);
      c.lineWidth = 1.2;
      c.stroke(this.edges[i]);
      const glow = i ? glowGold : glowRed;
      for (let j = 0; j < 3; j++) {
        for (let a = 0; a < layers[j]; a++) {
          for (let b = 0; b < layers[j + 1]; b++) {
            if (!carries(i, a, b)) continue;
            const q = packet(progress, a, b);
            const [x, y] = node(layers, j, a);
            const [X, Y] = node(layers, j + 1, b);
            const px = mix(x, X, q);
            const py = mix(y, Y, q);
            this.glows.draw(c, px, py, 12, glow, 0.7, 1, 0.3, 0.376);
            box(c, px - 2, py - 2, 4, 4, tones.light ? PAPER : tones.ink);
          }
        }
      }
      // The request's nodes are red and the model's gold. On paper the model's are paper, and the last layer tomato.
      const body = i ? (tones.light ? PAPER : tones.gold) : tones.red;
      const last = tones.light ? tones.red : tones.gold;
      layers.forEach((count, j) => {
        for (let a = 0; a < count; a++) {
          const [x, y] = node(layers, j, a);
          box(c, x - 5, y - 5, 10, 10, j === 3 ? last : body);
        }
      });
    }
    c.restore();

    for (let s = 0; s < 4; s++) {
      const at = spark(t, s);
      this.light(c, tones, at.x, at.y, 13, at.strength, 0.46);
    }
    const run = sweep(t);
    this.glows.draw(c, run.x, run.y, 33, second ? glowGold : glowRed, run.strength, 0.24, 0.3, 0.376);
    c.restore();

    if (this.beside) this.lines(c, view, t);
  }

  /** The six lines from the monitor to the panel that is on, each with a packet on its way. */
  private lines(c: Ctx, { tones }: View, t: number) {
    const { k, on, panels, ends } = this;
    // A panel that has not come in yet has no lines to it.
    const shown = mix(number(panels[0]?.style.getPropertyValue("--shown"), 1), number(panels[1]?.style.getPropertyValue("--shown"), 1), on);
    if (shown <= 0.003) return;
    const second = on > 0.5;
    const stroke = tones.light ? css(tones.ink, 0.5) : second ? css(LINE_GOLD, 0.37) : css(tones.red, 0.35);
    const glow = second ? tones.glowGold : tones.glowRed;
    // Between two panels the lines are part of the way from one's words to the other's.
    const left = mix(ends[0][0], ends[1][0], on);
    const middle = mix(ends[0][1], ends[1][1], on);

    c.save();
    c.globalAlpha = shown;
    c.lineWidth = 1.25 * k;
    c.strokeStyle = stroke;
    // How the bundle lies, from the middle of the screen's edge to the middle of where it lands.
    const [mx, my] = screenEdge(MONITOR.height / 2);
    const slant = lineSlant([this.ox + mx * k, this.oy + my * k], [left - LINE_END.before * this.pk, middle]);
    for (let j = 0; j < LINES; j++) {
      const [sx, sy] = lineStart(j);
      const from: [number, number] = [this.ox + sx * k, this.oy + sy * k];
      const to = lineEnd(j, left, middle, this.pk);
      c.beginPath();
      for (let n = 0; n <= WAY; n++) c.lineTo(...onLine(j, n / WAY, from, to, 11 * k, slant));
      c.stroke();
      const [x, y] = onLine(j, linePacket(t, j), from, to, 11 * k, slant);
      this.glows.draw(c, x, y, 15 * k, glow, 0.85, 1, 0.3, 0.376);
      box(c, x - 2 * k, y - 2 * k, 4.6 * k, 4.6 * k, tones.ink);
    }
    c.restore();
  }
}

/** The one picture of the page. Its canvas and its panels are different components, and both hold this. */
export const signal = new Signal();
