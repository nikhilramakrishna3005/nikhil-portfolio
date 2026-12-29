import { Board } from "@/lib/canvas/board";
import { disk, Glows, type Ctx } from "@/lib/canvas/draw";
import { blend, css, type RGB } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import {
  arrival,
  branch,
  climb,
  CYCLE,
  dotDelay,
  drawn,
  DURATION,
  feeder,
  lengthOf,
  nextInLoop,
  rowDelay,
  sameHeld,
  showing,
  SPEED,
  stem,
  STILL,
  sweepAt,
  trunk,
  type Held,
  type Layout,
  type Point,
  type SkillMap,
} from "./routes";

/**
 * The lines of the Skills section, drawn as its design draws them. For a project: from its tab
 * down to a bus, along it to each column that has a skill of that project, and down a rail into
 * each of those skills, with a lit end that travels ahead and a light that sweeps each row as the
 * line reaches it. For a skill: the same way back, out of its row, up the rail and along the bus
 * into each tab that used it, and nothing else. lib/skills/routes.ts has the arithmetic.
 *
 * Nothing is pressed. Pointing at a tab or a skill, moving to it with the keyboard, or tapping it
 * shows it for as long as it is held. Left alone, the map shows each project in turn. The turns
 * are kept here, by a timer of the board's own and not by the frames of the canvas, since on a
 * narrow screen there are no lines and no canvas to be seen, and the list still takes its turns.
 *
 * The tabs and the rows are the page's own elements. The canvas lies over them, measures where
 * they stand, and draws between them, so the lines meet their ends at any size.
 */

export type RoutesUI = {
  /** The project the loop has come to, as its place in the row of tabs. It shows while nothing is held. */
  project: number;
  /** What the visitor holds: a tab, a skill, or nothing. */
  held: Held;
  /**
   * Counts the times the map has changed what it shows, so the page can start its rows filling
   * again each time. 0 is the page as it is sent: lit, without having moved. -1 is waiting, unlit,
   * to be seen for the first time.
   */
  run: number;
};

export class RoutesBoard extends Board<RoutesUI> {
  private time = STILL;
  private reduced = true;
  private glows = new Glows();
  private layout: Layout | null = null;

  /** What the pointer is over, what was last tapped, and what the keyboard has moved to. The first of them there is, is held. */
  private pointed: Held = null;
  private tapped: Held = null;
  private focused: Held = null;

  /**
   * Letting go waits this long, in case the pointer or the keyboard is only on its way to the next
   * thing: the map then goes straight from one to the other.
   */
  private static LET_GO = 140;
  private letting = 0;

  /** The loop's timer, and whether the tabs are on screen: it takes no turns nobody could see. */
  private timer = 0;
  private inView = false;
  private watching: IntersectionObserver | null = null;

  constructor(private map: SkillMap) {
    super({ project: 0, held: null, run: 0 });
  }

  protected begin(reduced: boolean) {
    this.reduced = reduced;
    this.time = STILL;
    this.pointed = this.tapped = this.focused = null;
    // Where motion is welcome the first project plays when the section is first seen.
    this.set({ held: null, run: reduced ? 0 : -1 });
    const tabs = this.canvas?.closest(".sk-map")?.querySelector(".sk-tabs");
    if (tabs && !reduced) {
      this.watching = new IntersectionObserver(([entry]) => {
        this.inView = entry.isIntersecting;
        this.wait();
      });
      this.watching.observe(tabs);
      document.addEventListener("visibilitychange", this.wait);
    }
  }

  end() {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.letting);
    this.timer = this.letting = 0;
    this.watching?.disconnect();
    this.watching = null;
    this.inView = false;
    document.removeEventListener("visibilitychange", this.wait);
    super.end();
  }

  /** The pointer is over a tab or a skill, or has left it. */
  point(held: Held) {
    this.pointed = held;
    this.hold();
  }

  /** A finger tapped a tab or a skill, or tapped beside them all, which lets go. */
  tap(held: Held) {
    this.tapped = held;
    this.hold();
  }

  /** The keyboard moved to a tab or a skill, or away from it. */
  focus(held: Held) {
    this.focused = held;
    this.hold();
  }

  /** Shows what is now held. Letting go of a tab leaves its project showing, and the loop goes on from it. */
  private hold() {
    const held = this.pointed ?? this.tapped ?? this.focused;
    window.clearTimeout(this.letting);
    this.letting = 0;
    if (held === null && this.ui.held !== null) {
      this.letting = window.setTimeout(() => {
        this.letting = 0;
        this.settle(null);
      }, RoutesBoard.LET_GO);
      return;
    }
    this.settle(held);
  }

  private settle(held: Held) {
    if (!sameHeld(held, this.ui.held)) {
      const before = showing(this.map, this.ui.project, this.ui.held);
      const project = held && "project" in held ? held.project : this.ui.project;
      const after = showing(this.map, project, held);
      const same = before.kind === "project" && after.kind === "project" && before.project === after.project;
      // The same project, held or let go, is already drawn: its lines do not set out again.
      if (same) this.set({ held, project });
      else this.show({ held, project });
    }
    this.wait();
  }

  /** Changes what the map shows, and its lines set out again. */
  private show(patch: Partial<RoutesUI>) {
    this.set({ ...patch, run: Math.max(this.ui.run, 0) + 1 });
    this.time = this.reduced ? STILL : 0;
    this.refresh();
  }

  /**
   * Starts the wait for the loop's next turn afresh, or calls it off: while something is held,
   * while the tabs are out of sight, and where motion is not welcome, the map stays as it is.
   */
  private wait = () => {
    window.clearTimeout(this.timer);
    this.timer = 0;
    if (this.reduced || this.ui.held !== null || !this.inView || document.hidden) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.show({ project: nextInLoop(this.ui.project, this.map.counts.length) });
      this.wait();
    }, CYCLE * 1000);
  };

  tick(dt: number): boolean {
    if (this.ui.run < 0) {
      // Seen for the first time.
      this.set({ run: 1 });
      this.time = 0;
      this.wait();
      return true;
    }
    if (this.time >= DURATION) return false;
    this.time += dt;
    return true;
  }

  /** Reads where the tabs, the columns and the rows stand, from the page. */
  prepare() {
    const canvas = this.canvas;
    const root = canvas?.closest<HTMLElement>(".sk-map");
    if (!canvas || !root) return;
    const origin = canvas.getBoundingClientRect();
    const tabs = [...root.querySelectorAll<HTMLElement>(".sk-tab")].map((tab) => tab.getBoundingClientRect());
    const columns = [...root.querySelectorAll<HTMLElement>(".sk-column")];
    if (tabs.length < 2 || columns.length === 0) {
      this.layout = null;
      return;
    }
    const heads = columns.map((column) => column.querySelector<HTMLElement>(".sk-head")?.getBoundingClientRect());
    const pitch = tabs[1].left - tabs[0].left;
    // Stacked one under another there is nothing to draw between.
    if (pitch <= 0 || heads.some((head) => !head)) {
      this.layout = null;
      return;
    }
    const unit = pitch / 294;
    const gap = pitch - tabs[0].width;
    const tabBottom = tabs[0].bottom - origin.top;
    const headTop = (heads[0]?.top ?? 0) - origin.top;
    this.layout = {
      unit,
      tabs: tabs.map((tab) => tab.left + tab.width / 2 - origin.left),
      tabBottom,
      bus: tabBottom + (headTop - tabBottom) / 2,
      columns: columns.map((column, j) => {
        const box = column.getBoundingClientRect();
        const head = heads[j] ?? box;
        return {
          rail: box.left - origin.left - (gap * 12) / 27,
          left: box.left - origin.left,
          node: head.top + head.height / 2 - origin.top,
          rows: [...column.querySelectorAll<HTMLElement>(".sk-row")].map((row) => {
            const at = row.getBoundingClientRect();
            return at.top + at.height / 2 - origin.top;
          }),
        };
      }),
    };
  }

  paint(c: Ctx, view: View) {
    const layout = this.layout;
    if (!layout) return;
    const { tones } = view;
    const shown = showing(this.map, this.ui.project, this.ui.held);
    // Before it has been seen it waits with nothing lit. Otherwise the clock says how far the lines have come.
    const time = this.ui.run < 0 ? 0 : this.time;
    const waiting = this.ui.run < 0;
    const speed = SPEED * layout.unit;
    const k = layout.unit;
    const quiet = tones.light ? blend(tones.ground, tones.red, 0.3) : blend(tones.ground, tones.red, 0.2);
    const head = tones.light ? tones.ground : blend(tones.gold, tones.ink, 0.45);
    c.lineCap = "round";
    c.lineJoin = "round";

    const route = (points: Point[], distance: number) => {
      this.stroke(c, points, quiet, 1.5 * k);
      if (waiting) return;
      const { lit, head: end } = drawn(points, distance);
      if (lit.length > 1) this.stroke(c, lit, tones.red, 1.6 * k);
      if (end) {
        this.glows.draw(c, end[0], end[1], 28 * k, tones.glowRed, 0.66);
        disk(c, end[0], end[1], 3.2 * k, head);
      }
    };
    /** A light crosses a row as its line reaches it, or leaves it. */
    const sweep = (column: number, row: number, delay: number) => {
      const { left, rows } = layout.columns[column];
      const q = waiting ? 1 : sweepAt(time, delay);
      if (q > 0 && q < 1) this.glows.draw(c, left + 240 * k * q, rows[row], 46 * k, tones.glowGold, 0.23 * Math.sin(q * Math.PI));
    };

    if (shown.kind === "skill") {
      // One skill: its own line up to the bus, and from there one to each tab that used it.
      const { column, row, uses } = shown;
      const { rail, node, rows } = layout.columns[column];
      if (rows[row] === undefined) return;
      const up = stem(layout, column, row);
      route(up, speed * time);
      for (const project of uses) route(climb(layout, column, project), speed * time - lengthOf(up));
      sweep(column, row, 0);
      disk(c, rail, node, 4 * k, !waiting && time >= dotDelay(layout, column, row) ? tones.gold : tones.rule);
      return;
    }

    const { project } = shown;
    route(trunk(layout, project), speed * time);
    this.map.columns.forEach((column, j) => {
      const used = column.rows.map((row) => row.uses.includes(project));
      if (!used.includes(true)) return;
      const reached = arrival(layout, project, j);
      const { rail, node, rows } = layout.columns[j];
      route(feeder(layout, project, j), speed * time - 29 * k);
      used.forEach((active, row) => {
        if (!active || rows[row] === undefined) return;
        const { points, behind } = branch(layout, j, row, used);
        route(points, (time - reached) * speed - behind);
        sweep(j, row, rowDelay(layout, project, j, row));
      });
      disk(c, rail, node, 4 * k, !waiting && time >= reached ? tones.gold : tones.rule);
    });
  }

  private stroke(c: Ctx, points: readonly Point[], colour: RGB, width: number) {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.strokeStyle = css(colour);
    c.lineWidth = width;
    c.stroke();
  }
}
