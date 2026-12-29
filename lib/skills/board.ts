import { Board } from "@/lib/canvas/board";
import { disk, Glows, type Ctx } from "@/lib/canvas/draw";
import { blend, css, type RGB } from "@/lib/canvas/kit";
import type { View } from "@/lib/canvas/stage";
import {
  arrival,
  branch,
  drawn,
  DURATION,
  feeder,
  rowDelay,
  SPEED,
  STILL,
  sweepAt,
  trunk,
  type Layout,
  type Point,
  type SkillMap,
} from "./routes";

/**
 * The lines of the Skills section, drawn as its design draws them: from the chosen tab down to a
 * bus, along it to each column that has a skill of that project, and down a rail into each of
 * those skills, with a lit end that travels ahead and a light that sweeps each row as the line
 * reaches it. lib/skills/routes.ts has the arithmetic.
 *
 * The tabs and the rows are the page's own elements. The canvas lies over them, measures where
 * they stand, and draws between them, so the lines meet their ends at any size.
 */

export type RoutesUI = {
  /** The chosen project, as its place in the row of tabs. */
  project: number;
  /**
   * Counts the selections, so the page can start its rows filling again each time. 0 is the page
   * as it is sent: lit, without having moved. -1 is waiting, unlit, to be seen for the first time.
   */
  run: number;
};

export class RoutesBoard extends Board<RoutesUI> {
  private time = STILL;
  private reduced = true;
  private glows = new Glows();
  private layout: Layout | null = null;

  constructor(private map: SkillMap) {
    super({ project: 0, run: 0 });
  }

  protected begin(reduced: boolean) {
    this.reduced = reduced;
    this.time = STILL;
    // Where motion is welcome the first selection plays when the section is first seen.
    this.set({ run: reduced ? 0 : -1 });
  }

  /** Chooses a project, and the lines set out again from its tab. */
  select(project: number) {
    this.set({ project, run: Math.max(this.ui.run, 0) + 1 });
    this.time = this.reduced ? STILL : 0;
    this.refresh();
  }

  tick(dt: number): boolean {
    if (this.ui.run < 0) {
      // Seen for the first time.
      this.set({ run: 1 });
      this.time = 0;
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
    const { project } = this.ui;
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

    route(trunk(layout, project), speed * time);
    this.map.columns.forEach((column, j) => {
      const used = column.rows.map((row) => row.uses.includes(project));
      if (!used.includes(true)) return;
      const reached = arrival(layout, project, j);
      const { rail, left, node, rows } = layout.columns[j];
      route(feeder(layout, project, j), speed * time - 29 * k);
      used.forEach((active, row) => {
        if (!active || rows[row] === undefined) return;
        const { points, behind } = branch(layout, j, row, used);
        route(points, (time - reached) * speed - behind);
        // A light crosses the row as the line reaches it.
        const delay = rowDelay(layout, project, j, row);
        const q = waiting ? 1 : sweepAt(time, delay);
        if (q > 0 && q < 1) this.glows.draw(c, left + 240 * k * q, rows[row], 46 * k, tones.glowGold, 0.23 * Math.sin(q * Math.PI));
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
