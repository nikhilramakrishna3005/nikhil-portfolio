import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { site } from "../../content/site.ts";
import {
  arrival,
  branch,
  buildMap,
  climb,
  CYCLE,
  dotDelay,
  drawn,
  DURATION,
  feeder,
  fillAt,
  lengthOf,
  listed,
  litIn,
  nextInLoop,
  rowDelay,
  rowLit,
  sameHeld,
  sheetLayout,
  showing,
  stem,
  sweepAt,
  tabDelay,
  tabLit,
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

});

describe("what the map shows", () => {
  const map = buildMap(groups, [first, second, third]);
  const all = (shown: ReturnType<typeof showing>) =>
    map.columns.flatMap((column, j) => column.rows.filter((_, k) => rowLit(map, shown, j, k)).map((row) => row.name));
  const tabs = (shown: ReturnType<typeof showing>) => [0, 1, 2].filter((project) => tabLit(shown, project));

  test("left alone, the project whose turn it is, every four seconds the next, and round again", () => {
    assert.equal(CYCLE, 4);
    assert.deepEqual(showing(map, 1, null), { kind: "project", project: 1 });
    assert.deepEqual([0, 1, 2, 3, 4].map((project) => nextInLoop(project, 5)), [1, 2, 3, 4, 0]);
  });

  test("a held tab shows its project: that tab alone, and every skill the project used", () => {
    const shown = showing(map, 0, { project: 1 });
    assert.deepEqual(tabs(shown), [1]);
    assert.deepEqual(all(shown), ["Java", "SQL", "Load tests"]);
    assert.equal(litIn(map, shown, 0), 2);
    assert.equal(litIn(map, shown, 1), 1);
  });

  test("a held skill shows that skill alone, and the tabs of the projects that used it", () => {
    const shown = showing(map, 2, { column: 0, row: 2 });
    assert.deepEqual(tabs(shown), [0, 1]);
    assert.deepEqual(all(shown), ["SQL"]);
    assert.equal(litIn(map, shown, 0), 1);
    assert.equal(litIn(map, shown, 1), 0);
    // Java was used by the same two projects, and still stays dim.
    assert.equal(rowLit(map, shown, 0, 0), false);
  });

  test("a skill one project used lights one tab", () => {
    const shown = showing(map, 0, { column: 0, row: 1 });
    assert.deepEqual(tabs(shown), [2]);
    assert.deepEqual(all(shown), ["Go"]);
  });

  test("tells one held thing from another", () => {
    assert.ok(sameHeld(null, null));
    assert.ok(sameHeld({ project: 1 }, { project: 1 }));
    assert.ok(sameHeld({ column: 0, row: 2 }, { column: 0, row: 2 }));
    assert.ok(!sameHeld({ project: 1 }, { project: 2 }));
    assert.ok(!sameHeld({ project: 1 }, null));
    assert.ok(!sameHeld(null, { column: 0, row: 0 }));
    assert.ok(!sameHeld({ column: 0, row: 2 }, { column: 1, row: 2 }));
    assert.ok(!sameHeld({ project: 0 }, { column: 0, row: 0 }));
  });

  test("names the projects that used a skill in a sentence", () => {
    assert.equal(listed(["A"], " and "), "A");
    assert.equal(listed(["A", "B"], " and "), "A and B");
    assert.equal(listed(["A", "B", "C"], " and "), "A, B and C");
    assert.equal(listed([], " and "), "");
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

describe("a skill's line back to its tabs", () => {
  const layout = sheetLayout([6, 4, 4, 5, 6]);

  test("leaves its row, runs up the rail past the column's dot and stops just under the bus", () => {
    assert.deepEqual(stem(layout, 1, 2), [
      [372, 553],
      [360, 553],
      [360, 331],
    ]);
    near(lengthOf(stem(layout, 1, 2)), 12 + 222);
  });

  test("goes on round the cut corner, along the bus and up into a tab, on either side", () => {
    assert.deepEqual(climb(layout, 1, 2), [
      [360, 331],
      [370, 321],
      [799, 321],
      [799, 292],
    ]);
    assert.deepEqual(climb(layout, 1, 0), [
      [360, 331],
      [350, 321],
      [211, 321],
      [211, 292],
    ]);
  });

  test("is the way a project's line comes down, walked back", () => {
    // Down: the tab's trunk, the feeder to the column's dot, then the rail to the row and into it.
    for (const [column, row, project] of [
      [0, 0, 0],
      [1, 2, 2],
      [4, 5, 4],
      [3, 2, 0],
    ]) {
      const down = [...trunk(layout, project), ...feeder(layout, project, column).slice(1)];
      const up = [...stem(layout, column, row), ...climb(layout, column, project).slice(1)];
      // From the corner under the bus to the tab, the two are the same points in the opposite order.
      assert.deepEqual(up.slice(2).reverse(), down.slice(0, -1));
      near(lengthOf(climb(layout, column, project)), lengthOf(down) - (layout.columns[column].node - (layout.bus + 10)));
    }
  });

  test("passes the column's dot, then reaches each tab, all before a turn is over", () => {
    near(dotDelay(layout, 1, 2), (12 + 190) / 1450);
    near(tabDelay(layout, 1, 2, 2), (12 + 222 + Math.hypot(10, 10) + 429 + 29) / 1450);
    for (let column = 0; column < 5; column++) {
      layout.columns[column].rows.forEach((_, row) => {
        for (let project = 0; project < 5; project++) {
          assert.ok(dotDelay(layout, column, row) < tabDelay(layout, column, row, project));
          assert.ok(tabDelay(layout, column, row, project) < DURATION);
        }
      });
    }
  });

  test("a page half the size keeps the same times", () => {
    const half = sheetLayout([6, 4, 4, 5, 6]);
    half.unit = 0.5;
    half.tabs = half.tabs.map((x) => x / 2);
    half.tabBottom /= 2;
    half.bus /= 2;
    half.columns = half.columns.map((column) => ({
      rail: column.rail / 2,
      left: column.left / 2,
      node: column.node / 2,
      rows: column.rows.map((y) => y / 2),
    }));
    near(tabDelay(half, 1, 2, 2), tabDelay(layout, 1, 2, 2));
    near(dotDelay(half, 3, 4), dotDelay(layout, 3, 4));
  });
});
