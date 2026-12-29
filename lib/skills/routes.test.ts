import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import {
  arrival,
  branch,
  buildMap,
  drawn,
  feeder,
  fillAt,
  nextProject,
  rowDelay,
  sheetLayout,
  sweepAt,
  trunk,
  usedIn,
  type SkillGroup,
} from "./routes.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

const first = { label: "First", href: "/#first" };
const second = { label: "Second", href: "/projects#second" };
const third = { label: "Third", href: "/projects#third" };
const groups: SkillGroup[] = [
  {
    title: "Build",
    skills: [
      { name: "Java", proof: [first, second] },
      { name: "Go", proof: [third] },
      { name: "SQL", proof: [second, first] },
    ],
  },
  { title: "Test", skills: [{ name: "Load tests", proof: [second] }] },
];

describe("the map of skills", () => {
  const map = buildMap(groups, [first, second, third]);

  test("says where each skill was used, as places in the row of tabs, in order", () => {
    assert.deepEqual(map.columns[0].rows, [
      { name: "Java", uses: [0, 1] },
      { name: "Go", uses: [2] },
      { name: "SQL", uses: [0, 1] },
    ]);
    assert.deepEqual(map.columns[1].rows, [{ name: "Load tests", uses: [1] }]);
  });

  test("counts the skills of each project from that", () => {
    assert.deepEqual(map.counts, [2, 3, 1]);
    assert.equal(usedIn(map.columns[0], 0), 2);
    assert.equal(usedIn(map.columns[1], 0), 0);
    assert.equal(usedIn(map.columns[1], 1), 1);
  });

  test("refuses a skill proved by something that has no tab", () => {
    assert.throws(() => buildMap(groups, [first, second]), /Go is proved by Third/);
  });

  test("pressing a skill goes to the next project that used it, and round again", () => {
    assert.equal(nextProject([0, 1], 0), 1);
    assert.equal(nextProject([0, 1], 1), 0);
    assert.equal(nextProject([1, 2, 3], 2), 3);
    assert.equal(nextProject([1, 2, 3], 3), 1);
    // From a project that did not use it, to the first that did.
    assert.equal(nextProject([1, 2], 4), 1);
    assert.equal(nextProject([2], 2), 2);
  });
});

/* The design's own data and lines, word for word, to check the site's copy and the port against. */
const names = ["Mercedes-Benz R&D", "FairShot", "DialGuard", "TapAct", "NutriCart AI"];
const heads = ["Build APIs", "Store data", "Build interfaces", "Ship", "Test"];
const rows = [
  [["Java", "01"], ["Spring Boot", "01"], ["REST APIs", "0"], ["Microservices", "0"], ["Next.js API routes", "2"], ["Python and FastAPI", "4"]],
  [["SQL", "01"], ["PostgreSQL", "12"], ["Transactions and locks", "12"], ["Supabase", "3"]],
  [["React", "1"], ["Next.js", "234"], ["TypeScript", "23"], ["Offline sync", "3"]],
  [["Docker", "1"], ["nginx", "1"], ["Vercel", "23"], ["Code reviews", "0"], ["Scrum", "0"]],
  [["JUnit and Testcontainers", "1"], ["Concurrency tests", "12"], ["Playwright", "12"], ["Vitest", "23"], ["k6 load tests", "1"], ["pytest", "4"]],
];
const cl = (x: number) => Math.min(1, Math.max(0, x));
const e = (x: number) => cl(x) ** 2 * (3 - 2 * cl(x));

describe("the site's own skills", () => {
  const { groups: copy, projects } = site.skills;
  const map = buildMap(
    copy,
    projects.map((project) => project.link),
  );

  test("are the design's: the same tabs, columns, skills and uses", () => {
    assert.deepEqual(projects.map((project) => project.link.label), names);
    assert.deepEqual(map.columns.map((column) => column.title), heads);
    assert.deepEqual(
      map.columns.map((column) => column.rows.map((row) => [row.name, row.uses.join("")])),
      rows,
    );
  });

  test("count as the design counts them", () => {
    const counts = names.map((_, i) => rows.flat().filter((row) => row[1].includes(String(i))).length);
    assert.deepEqual(map.counts, counts);
    assert.deepEqual(map.counts, [7, 12, 9, 6, 3]);
  });

  test("every project has a note and a short name, and every skill was used somewhere", () => {
    for (const project of projects) {
      assert.ok(project.note.length > 0);
      assert.ok(project.short.length > 0);
    }
    for (const column of map.columns) for (const row of column.rows) assert.ok(row.uses.length > 0, row.name);
  });
});

describe("when the lines arrive", () => {
  const layout = sheetLayout(rows.map((group) => group.length));

  test("the design's layout puts tabs, rails and rows where it draws them", () => {
    assert.deepEqual(layout.tabs, [211, 505, 799, 1093, 1387]);
    assert.deepEqual(layout.columns.map((column) => column.rail), [66, 360, 654, 948, 1242]);
    assert.deepEqual(layout.columns[0].rows, [423, 488, 553, 618, 683, 748]);
  });

  test("a column's dot and its rows are reached when the design says", () => {
    const speed = 1450;
    for (let i = 0; i < 5; i++) {
      const sx = 211 + i * 294;
      for (let j = 0; j < 5; j++) {
        const rail = 78 + 294 * j - 12;
        const reached = (29 + Math.abs(rail - sx) + 30) / speed;
        near(arrival(layout, i, j), reached);
        rows[j].forEach((_, k) => {
          const y = 394 + 65 * k;
          near(rowDelay(layout, i, j, k), reached + (y + 29 - 363) / speed);
        });
      }
    }
  });

  test("everything has arrived before a selection is over", () => {
    let last = 0;
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) rows[j].forEach((_, k) => (last = Math.max(last, rowDelay(layout, i, j, k) + 0.46)));
    }
    assert.ok(last < 1.7, `${last}`);
  });

  test("a page half the size keeps the same times", () => {
    const half = { ...layout, unit: 0.5, tabs: layout.tabs.map((x) => x / 2), columns: layout.columns.map((c) => ({ ...c, rail: c.rail / 2, node: c.node / 2, rows: c.rows.map((y) => y / 2) })) };
    near(arrival(half, 1, 4), arrival(layout, 1, 4));
    near(rowDelay(half, 3, 0, 5), rowDelay(layout, 3, 0, 5));
  });

  test("a row fills just before the line reaches it, and the sweep crosses it after", () => {
    for (let t = 0; t < 2; t += 0.013) {
      near(fillAt(t, 0.5), e((t - 0.5 + 0.03) / 0.18));
      near(sweepAt(t, 0.5), cl((t - 0.5) / 0.46));
    }
    assert.equal(fillAt(0.4, 0.5), 0);
    assert.equal(fillAt(0.7, 0.5), 1);
    assert.equal(sweepAt(0.5, 0.5), 0);
    assert.equal(sweepAt(0.97, 0.5), 1);
  });
});

describe("the lines", () => {
  const layout = sheetLayout(rows.map((group) => group.length));

  test("the trunk drops from the tab to the bus", () => {
    assert.deepEqual(trunk(layout, 1), [
      [505, 292],
      [505, 321],
    ]);
  });

  test("a feeder runs along the bus, cuts the corner and drops to the column's dot, on either side", () => {
    assert.deepEqual(feeder(layout, 1, 0), [
      [505, 321],
      [76, 321],
      [66, 331],
      [66, 363],
    ]);
    assert.deepEqual(feeder(layout, 1, 4), [
      [505, 321],
      [1232, 321],
      [1242, 331],
      [1242, 363],
    ]);
  });

  test("a branch starts at the dot, or at the row above that is also used", () => {
    const used = [true, false, true, false];
    assert.deepEqual(branch(layout, 1, 0, used), {
      points: [
        [360, 363],
        [360, 423],
        [372, 423],
      ],
      behind: 0,
    });
    const lower = branch(layout, 1, 2, used);
    assert.deepEqual(lower.points, [
      [360, 423],
      [360, 553],
      [372, 553],
    ]);
    // The design's own start: 423 + 65 * prev, less the dot's 363.
    assert.equal(lower.behind, 423 + 65 * 0 - 363);
  });

  test("nothing is drawn before the line sets out", () => {
    assert.deepEqual(drawn(trunk(layout, 0), 0), { lit: [], head: null });
    assert.deepEqual(drawn(trunk(layout, 0), -5), { lit: [], head: null });
  });

  test("part of the way, the line ends at its head", () => {
    const part = drawn(feeder(layout, 1, 4), 100);
    assert.deepEqual(part.lit, [
      [505, 321],
      [605, 321],
    ]);
    assert.deepEqual(part.head, [605, 321]);
  });

  test("round a corner, the covered legs are whole and the head is on the next", () => {
    const route = feeder(layout, 1, 4);
    const along = 1232 - 505;
    const part = drawn(route, along + Math.SQRT2 * 5);
    assert.equal(part.lit.length, 3);
    near(part.head![0], 1237);
    near(part.head![1], 326);
  });

  test("once it has arrived the whole route is lit and there is no head", () => {
    const route = feeder(layout, 1, 0);
    const whole = drawn(route, 5000);
    assert.deepEqual(whole.lit, route);
    assert.equal(whole.head, null);
  });
});
