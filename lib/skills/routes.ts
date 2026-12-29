/**
 * The Skills section as a map: which skill was used in which project, the counts that follow from
 * that, what the map shows when the visitor points at a project or at a skill, and the arithmetic
 * of the lines that run between the two. Built from the copy in content/site.ts, so nothing here
 * names a skill or types in a count. Nothing here draws or touches the page either, so Node can
 * run its tests as is.
 *
 * The design draws the lines 1600 wide. The numbers below are its own, and a page of another size
 * measures where its tabs, columns and rows stand and passes that in as a Layout.
 */

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

/* What was used where. */

/** A project or a job, by the name it is shown under and where its link leads. */
export type ProjectRef = { label: string; href: string };

/** Skills as the copy holds them: grouped by what he does with them, each with where it was used. */
export type SkillGroup = { title: string; skills: { name: string; proof: ProjectRef[] }[] };

/** A skill and the projects it was used in, as their places in the row of tabs, in that order. */
export type Row = { name: string; uses: number[] };
export type Column = { title: string; rows: Row[] };
export type SkillMap = {
  /** How many skills each project used. */
  counts: number[];
  columns: Column[];
};

export function buildMap(groups: readonly SkillGroup[], projects: readonly ProjectRef[]): SkillMap {
  const place = new Map(projects.map((project, index) => [project.href, index]));
  const columns = groups.map((group) => ({
    title: group.title,
    rows: group.skills.map((skill) => ({
      name: skill.name,
      uses: skill.proof
        .map((proof) => {
          const at = place.get(proof.href);
          if (at === undefined) throw new Error(`${skill.name} is proved by ${proof.label}, which has no tab`);
          return at;
        })
        .sort((a, b) => a - b),
    })),
  }));
  const counts = projects.map((_, project) => columns.reduce((sum, column) => sum + usedIn(column, project), 0));
  return { counts, columns };
}

/** How many of a column's skills a project used. */
export function usedIn(column: Column, project: number): number {
  return column.rows.filter((row) => row.uses.includes(project)).length;
}

/* What the map shows. */

/** Left alone, the map shows each project in turn for this many seconds. */
export const CYCLE = 4;

/** The project after this one in the row of tabs, and the first again after the last. */
export const nextInLoop = (project: number, count: number) => (project + 1) % count;

/** What the visitor points at, has moved to with the keyboard, or has tapped: a project's tab, a skill, or nothing. */
export type Held = { project: number } | { column: number; row: number } | null;

export const sameHeld = (a: Held, b: Held) =>
  a === b ||
  (a !== null &&
    b !== null &&
    ("project" in a ? "project" in b && a.project === b.project : "column" in b && a.column === b.column && a.row === b.row));

/**
 * What the map shows: one project with every skill it used, or one skill with the projects that
 * used it and nothing else.
 */
export type Showing =
  | { kind: "project"; project: number }
  | { kind: "skill"; column: number; row: number; uses: readonly number[] };

/** A held tab shows its project and a held skill shows itself. With nothing held, the loop's project shows. */
export function showing(map: SkillMap, loop: number, held: Held): Showing {
  if (held === null) return { kind: "project", project: loop };
  if ("project" in held) return { kind: "project", project: held.project };
  return { kind: "skill", column: held.column, row: held.row, uses: map.columns[held.column].rows[held.row].uses };
}

/** Whether a project's tab is lit: the one shown, or one of those that used the skill shown. */
export function tabLit(shown: Showing, project: number): boolean {
  return shown.kind === "project" ? shown.project === project : shown.uses.includes(project);
}

/** Whether a skill is lit: one the project shown used, or the skill shown and no other. */
export function rowLit(map: SkillMap, shown: Showing, column: number, row: number): boolean {
  return shown.kind === "project"
    ? map.columns[column].rows[row].uses.includes(shown.project)
    : shown.column === column && shown.row === row;
}

/** How many of a column's skills are lit. */
export function litIn(map: SkillMap, shown: Showing, column: number): number {
  return map.columns[column].rows.filter((_, row) => rowLit(map, shown, column, row)).length;
}

/** Names in a sentence: "A", "A and B", "A, B and C". `and` is the word between the last two, with its spaces. */
export function listed(names: readonly string[], and: string): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")}${and}${names[names.length - 1]}`;
}

/* Where things stand. */

/**
 * Where the map's parts are, in whatever unit the page is drawn in.
 * `unit` is the size of one of the design's pixels in that unit.
 */
export type Layout = {
  unit: number;
  /** The middle of each tab, and the bottom edge they share. */
  tabs: number[];
  tabBottom: number;
  /** The height the lines run along before they turn down into the columns. */
  bus: number;
  columns: {
    /** The line that runs down beside the column, and the column's left edge. */
    rail: number;
    left: number;
    /** The dot beside the column's name. */
    node: number;
    /** The middle of each row. */
    rows: number[];
  }[];
};

/** The design's own layout, for a map with these many rows to a column. */
export function sheetLayout(rows: readonly number[], tabs = 5): Layout {
  return {
    unit: 1,
    tabs: Array.from({ length: tabs }, (_, i) => 211 + 294 * i),
    tabBottom: 292,
    bus: 321,
    columns: rows.map((count, j) => ({
      rail: 66 + 294 * j,
      left: 78 + 294 * j,
      node: 363,
      rows: Array.from({ length: count }, (_, k) => 394 + 65 * k + 29),
    })),
  };
}

/* When things happen. */

/** The lines are drawn at this many of the design's pixels a second, and a selection is over after this long. */
export const SPEED = 1450;
export const DURATION = 1.7;
/** Where the clock stands when motion is not welcome: everything has arrived. */
export const STILL = 2;

/** Seconds after a selection at which the line reaches a column's dot. */
export function arrival(layout: Layout, project: number, column: number): number {
  const across = Math.abs(layout.columns[column].rail - layout.tabs[project]) / layout.unit;
  return (29 + across + 30) / SPEED;
}

/** Seconds after a selection at which the line reaches a row. */
export function rowDelay(layout: Layout, project: number, column: number, row: number): number {
  const { node, rows } = layout.columns[column];
  return arrival(layout, project, column) + (rows[row] - node) / layout.unit / SPEED;
}

/** How far a row has filled, 0 to 1, `time` seconds after a selection. It starts just before the line arrives. */
export const FILL_LEAD = 0.03;
export const FILL_TAKES = 0.18;
export function fillAt(time: number, delay: number): number {
  return ease((time - delay + FILL_LEAD) / FILL_TAKES);
}

/** How far the light that sweeps a row has crossed it, 0 to 1. */
export const SWEEP_TAKES = 0.46;
export function sweepAt(time: number, delay: number): number {
  return clamp((time - delay) / SWEEP_TAKES);
}

/* The lines themselves. */

export type Point = readonly [number, number];

/** From the chosen tab down to the bus. */
export function trunk(layout: Layout, project: number): Point[] {
  const x = layout.tabs[project];
  return [
    [x, layout.tabBottom],
    [x, layout.bus],
  ];
}

/** Along the bus to a column, round a cut corner and down to its dot. */
export function feeder(layout: Layout, project: number, column: number): Point[] {
  const x = layout.tabs[project];
  const { rail, node } = layout.columns[column];
  const bend = 10 * layout.unit;
  const sign = Math.sign(rail - x);
  return [
    [x, layout.bus],
    [rail - sign * bend, layout.bus],
    [rail, layout.bus + bend],
    [rail, node],
  ];
}

/**
 * Down the rail to a row and into it. `from` is where on the rail it starts: the column's dot, or
 * the row above that the project also used. `behind` is how far down the rail that start is, which
 * is how much later the line gets there.
 */
export function branch(layout: Layout, column: number, row: number, used: readonly boolean[]): { points: Point[]; behind: number } {
  const { rail, left, node, rows } = layout.columns[column];
  const above = used.slice(0, row).lastIndexOf(true);
  const from = above < 0 ? node : rows[above];
  return {
    points: [
      [rail, from],
      [rail, rows[row]],
      [left, rows[row]],
    ],
    behind: from - node,
  };
}

/**
 * From a skill back towards the tabs: out of its row, and up the rail past the column's dot to
 * where the lines to the tabs part, just under the bus.
 */
export function stem(layout: Layout, column: number, row: number): Point[] {
  const { rail, left, rows } = layout.columns[column];
  return [
    [left, rows[row]],
    [rail, rows[row]],
    [rail, layout.bus + 10 * layout.unit],
  ];
}

/** From the top of a column's stem to a tab: round the cut corner, along the bus and up into the tab. */
export function climb(layout: Layout, column: number, project: number): Point[] {
  const x = layout.tabs[project];
  const { rail } = layout.columns[column];
  const bend = 10 * layout.unit;
  const sign = Math.sign(x - rail) || 1;
  return [
    [rail, layout.bus + bend],
    [rail + sign * bend, layout.bus],
    [x, layout.bus],
    [x, layout.tabBottom],
  ];
}

/** How long a route is. */
export function lengthOf(points: readonly Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return length;
}

/** Seconds after a skill is shown at which its line passes the column's dot. */
export function dotDelay(layout: Layout, column: number, row: number): number {
  const { rail, left, node, rows } = layout.columns[column];
  return (Math.abs(left - rail) + Math.abs(rows[row] - node)) / layout.unit / SPEED;
}

/** Seconds after a skill is shown at which its line reaches a tab that used it. */
export function tabDelay(layout: Layout, column: number, row: number, project: number): number {
  return (lengthOf(stem(layout, column, row)) + lengthOf(climb(layout, column, project))) / layout.unit / SPEED;
}

export type Drawn = {
  /** The part of the route the line has covered, as points to join. */
  lit: Point[];
  /** Where the line's leading end is, while it is still on its way. */
  head: Point | null;
};

/** How much of a route is drawn when the line has travelled `distance` along it. */
export function drawn(points: readonly Point[], distance: number): Drawn {
  const lit: Point[] = [];
  let head: Point | null = null;
  let remain = distance;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1];
    const [X, Y] = points[i];
    const length = Math.hypot(X - x, Y - y);
    if (remain > 0) {
      const share = length ? clamp(remain / length) : 1;
      const end: Point = [x + (X - x) * share, y + (Y - y) * share];
      if (lit.length === 0) lit.push([x, y]);
      lit.push(end);
      if (share < 1) head = end;
    }
    remain -= length;
  }
  return { lit, head };
}
