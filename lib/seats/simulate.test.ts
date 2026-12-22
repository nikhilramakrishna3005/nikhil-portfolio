import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crowd, defaults, simulate, takenBy, type Mode, type Outcome, type Setup } from "./simulate.ts";

const modes: Mode[] = ["first-come", "draw"];
const seeds = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Everything that must hold for any outcome, whatever the setup. */
function assertSound(outcome: Outcome) {
  const { setup, contenders, seats, taken } = outcome;
  const label = `${outcome.mode}, seed ${setup.seed}, ${setup.bots} bots, ${setup.seats} seats`;

  assert.ok(seats.length <= setup.seats, `oversold: ${label}`);
  assert.equal(seats.length, Math.min(setup.seats, setup.contenders), `seats left empty with people waiting: ${label}`);
  assert.equal(new Set(seats).size, seats.length, `one contender holds two seats: ${label}`);
  assert.equal(taken.people + taken.bots, seats.length, `tally does not match the seats: ${label}`);
  assert.equal(outcome.soldOut, seats.length === setup.seats);

  assert.equal(contenders.length, setup.contenders);
  assert.deepEqual([...outcome.line].sort((a, b) => a - b), contenders.map((contender) => contender.id), `line is not everyone once: ${label}`);

  const seated = contenders.filter((contender) => contender.seat !== null);
  assert.equal(seated.length, seats.length, `seat count differs between the two views: ${label}`);
  for (const contender of contenders) {
    assert.equal(contender.seat === null, contender.entersAt === null, `seat and entry disagree: ${label}`);
    assert.equal(outcome.line[contender.place], contender.id);
    if (contender.seat === null) continue;
    assert.equal(seats[contender.seat], contender.id, `seat given to someone else too: ${label}`);
    assert.ok(contender.entersAt! >= contender.arrivesAt, `entered before arriving: ${label}`);
    assert.ok(contender.entersAt! >= outcome.opensAt, `entered before the gate opened: ${label}`);
  }

  // One at a time: entries follow the line, each at least one gate interval after the one before.
  const entries = seats.map((id) => contenders[id].entersAt!);
  entries.forEach((time, seat) => {
    if (seat > 0) assert.ok(time - entries[seat - 1] >= setup.gateEvery - 1e-9, `two through the gate at once: ${label}`);
  });
  assert.equal(outcome.settledAt, entries.length ? entries[entries.length - 1] : outcome.opensAt);
}

describe("the same seed gives the same result", () => {
  test("twice in a row, and with other runs in between", () => {
    for (const mode of modes) {
      const first = simulate(defaults, mode);
      simulate({ ...defaults, seed: 7, bots: 80 }, mode === "draw" ? "first-come" : "draw");
      assert.deepEqual(simulate(defaults, mode), first);
      assert.deepEqual(simulate({ ...defaults }, mode), first);
    }
  });

  test("for many seeds and numbers of bots", () => {
    for (const seed of seeds(50)) {
      for (const bots of [0, 10, 40, 80, 200]) {
        for (const mode of modes) {
          const setup = { ...defaults, seed, bots };
          assert.deepEqual(simulate(setup, mode), simulate(setup, mode));
        }
      }
    }
  });

  test("another seed gives another crowd", () => {
    const times = (seed: number) => crowd({ ...defaults, seed }).map((contender) => contender.arrivesAt);
    assert.notDeepEqual(times(1), times(2));
    assert.notDeepEqual(simulate({ ...defaults, seed: 1 }, "draw").line, simulate({ ...defaults, seed: 2 }, "draw").line);
  });

  test("the setup passed in is left as it was", () => {
    const setup = Object.freeze({ ...defaults });
    for (const mode of modes) simulate(setup, mode);
    assert.deepEqual(setup, defaults);
  });
});

describe("seats are never oversold", () => {
  test("for every rule, 300 seeds and every stop of the bots control", () => {
    for (const seed of seeds(300)) {
      for (const bots of [10, 20, 30, 40, 50, 60, 70, 80]) {
        for (const mode of modes) assertSound(simulate({ ...defaults, seed, bots }, mode));
      }
    }
  });

  test("at the edges: no seats, one seat, more seats than contenders, nobody, only bots, no bots", () => {
    const edges: Partial<Setup>[] = [
      { seats: 0 },
      { seats: 1 },
      { seats: 200 },
      { seats: 250 },
      { contenders: 0, bots: 0 },
      { contenders: 1, bots: 1, seats: 1 },
      { bots: 0 },
      { bots: 200 },
      { gateEvery: 0 },
      { window: 0 },
      { window: 0, drawTakes: 0, gateEvery: 0 },
      { window: 1e9 },
    ];
    for (const edge of edges) {
      for (const seed of seeds(20)) {
        for (const mode of modes) assertSound(simulate({ ...defaults, ...edge, seed }, mode));
      }
    }
  });

  test("with no seats nobody gets in, and with seats for all everybody does", () => {
    for (const mode of modes) {
      assert.deepEqual(simulate({ ...defaults, seats: 0 }, mode).taken, { people: 0, bots: 0 });
      assert.deepEqual(simulate({ ...defaults, seats: 200 }, mode).taken, { people: 160, bots: 40 });
      assert.equal(simulate({ ...defaults, seats: 250 }, mode).soldOut, false);
    }
  });
});

describe("the crowd", () => {
  test("has exactly the number of bots asked for, and is the same for both rules", () => {
    for (const bots of [0, 10, 40, 80, 200]) {
      const setup = { ...defaults, bots };
      assert.equal(crowd(setup).filter((contender) => contender.kind === "bot").length, bots);
      const pick = (outcome: Outcome) => outcome.contenders.map(({ id, kind, arrivesAt, arrival }) => ({ id, kind, arrivesAt, arrival }));
      assert.deepEqual(pick(simulate(setup, "first-come")), pick(simulate(setup, "draw")));
    }
  });

  test("more bots turns people into bots and leaves everyone else as they were", () => {
    const fewer = crowd({ ...defaults, bots: 40 });
    const more = crowd({ ...defaults, bots: 50 });
    let turned = 0;
    fewer.forEach((before, id) => {
      const after = more[id];
      if (before.kind === "bot") assert.deepEqual(after, before);
      else if (after.kind === "person") assert.deepEqual(after, before);
      else turned += 1;
    });
    assert.equal(turned, 10);
  });

  test("bots are faster than people", () => {
    const all = crowd({ ...defaults, bots: 100 });
    const times = (kind: string) => all.filter((contender) => contender.kind === kind).map((contender) => contender.arrivesAt);
    assert.ok(Math.max(...times("bot")) <= 450);
    assert.ok(Math.min(...times("person")) >= 350);
    assert.ok(median(times("bot")) < median(times("person")));
  });
});

describe("first come, first served", () => {
  test("seats go to the earliest arrivals, in order", () => {
    for (const seed of seeds(100)) {
      const { contenders, seats, setup } = simulate({ ...defaults, seed }, "first-come");
      const byArrival = [...contenders].sort((a, b) => a.arrivesAt - b.arrivesAt);
      assert.deepEqual(seats, byArrival.slice(0, setup.seats).map((contender) => contender.id));
      for (const contender of contenders) assert.equal(contender.place, contender.arrival);
    }
  });

  test("the gate opens at once and nobody is in a draw", () => {
    const outcome = simulate(defaults, "first-come");
    assert.equal(outcome.opensAt, 0);
    assert.equal(outcome.drawn, 0);
    assert.ok(outcome.contenders.every((contender) => !contender.drawn));
  });

  test("bots take most seats when there are as many bots as seats", () => {
    const shares = seeds(300).map((seed) => simulate({ ...defaults, seed }, "first-come").taken.bots / defaults.seats);
    assert.ok(Math.min(...shares) > 0.5, "bots held fewer than half the seats for some seed");
    assert.ok(median(shares) >= 0.85);
  });
});

describe("random draw", () => {
  test("everyone who arrives before the window closes is drawn, and nobody else", () => {
    for (const seed of seeds(100)) {
      const outcome = simulate({ ...defaults, seed }, "draw");
      const inTime = outcome.contenders.filter((contender) => contender.arrivesAt <= outcome.closesAt);
      assert.equal(outcome.drawn, inTime.length);
      for (const contender of outcome.contenders) {
        assert.equal(contender.drawn, contender.arrivesAt <= outcome.closesAt);
        assert.equal(contender.drawn, contender.place < outcome.drawn);
      }
    }
  });

  test("nobody enters before the draw is done", () => {
    const outcome = simulate(defaults, "draw");
    assert.equal(outcome.closesAt, defaults.window);
    assert.equal(outcome.opensAt, defaults.window + defaults.drawTakes);
    assert.equal(outcome.contenders[outcome.seats[0]].entersAt, outcome.opensAt);
  });

  test("seats go to the first drawn, and latecomers stand behind them in order of arrival", () => {
    for (const seed of seeds(100)) {
      const outcome = simulate({ ...defaults, seed }, "draw");
      assert.deepEqual(outcome.seats, outcome.line.slice(0, defaults.seats));
      const late = outcome.line.slice(outcome.drawn).map((id) => outcome.contenders[id].arrivesAt);
      assert.deepEqual(late, [...late].sort((a, b) => a - b));
      assert.ok(late.every((time) => time > outcome.closesAt));
    }
  });

  test("latecomers get only the seats the draw left over", () => {
    // A window so short that fewer arrive in time than there are seats.
    for (const seed of seeds(50)) {
      const outcome = simulate({ ...defaults, seed, window: 120 }, "draw");
      assert.ok(outcome.drawn < defaults.seats);
      assertSound(outcome);
      const lateSeated = outcome.contenders.filter((contender) => !contender.drawn && contender.seat !== null);
      assert.equal(lateSeated.length, defaults.seats - outcome.drawn);
      assert.ok(lateSeated.every((contender) => contender.seat! >= outcome.drawn));
    }
  });

  test("arriving early is no advantage: bots win seats only in proportion to their number", () => {
    let botSeats = 0;
    let drawnSeats = 0;
    let botsDrawn = 0;
    let drawn = 0;
    let rankOfWinners = 0;
    let rankOfAll = 0;
    for (const seed of seeds(1000)) {
      const outcome = simulate({ ...defaults, seed }, "draw");
      for (const contender of outcome.contenders) {
        if (!contender.drawn) continue;
        drawn += 1;
        rankOfAll += contender.arrival;
        if (contender.kind === "bot") botsDrawn += 1;
        if (contender.seat === null) continue;
        drawnSeats += 1;
        rankOfWinners += contender.arrival;
        if (contender.kind === "bot") botSeats += 1;
      }
    }
    // Bots' share of the seats matches their share of the draw to within a point.
    assert.ok(Math.abs(botSeats / drawnSeats - botsDrawn / drawn) < 0.01);
    // And winners arrived, on average, no earlier than everyone else in the draw.
    assert.ok(Math.abs(rankOfWinners / drawnSeats - rankOfAll / drawn) < 2);
  });

  test("every order of the draw comes up about equally often", () => {
    // Three in the draw: each of the six orders should turn up near one time in six.
    const counts = new Map<string, number>();
    const runs = 6000;
    for (const seed of seeds(runs)) {
      const outcome = simulate({ ...defaults, seed, contenders: 3, bots: 3, seats: 3 }, "draw");
      const order = outcome.line.join("");
      counts.set(order, (counts.get(order) ?? 0) + 1);
    }
    assert.equal(counts.size, 6);
    for (const count of counts.values()) assert.ok(Math.abs(count / runs - 1 / 6) < 0.02);
  });

  test("people get more seats than under first come, on the same crowd", () => {
    const gains = seeds(300).map((seed) => {
      const setup = { ...defaults, seed };
      return simulate(setup, "draw").taken.people - simulate(setup, "first-come").taken.people;
    });
    assert.ok(Math.min(...gains) > 0);
  });
});

describe("counting seats as a run plays", () => {
  test("starts at none, never goes down, never passes the number of seats and ends on the final tally", () => {
    for (const mode of modes) {
      const outcome = simulate(defaults, mode);
      assert.deepEqual(takenBy(outcome, -1), { people: 0, bots: 0 });
      if (mode === "draw") assert.deepEqual(takenBy(outcome, outcome.opensAt - 1), { people: 0, bots: 0 });
      let before = 0;
      for (let time = 0; time <= outcome.settledAt + 100; time += 7) {
        const { people, bots } = takenBy(outcome, time);
        assert.ok(people + bots >= before);
        assert.ok(people + bots <= defaults.seats);
        before = people + bots;
      }
      assert.deepEqual(takenBy(outcome, outcome.settledAt), outcome.taken);
      assert.deepEqual(takenBy(outcome, Infinity), outcome.taken);
    }
  });
});

describe("setups that make no sense are refused", () => {
  const bad: Partial<Setup>[] = [
    { seed: 1.5 },
    { seed: Number.NaN },
    { contenders: -1 },
    { contenders: 2.5 },
    { seats: -1 },
    { seats: 0.5 },
    { bots: -1 },
    { bots: 201 },
    { bots: 1.5 },
    { window: -1 },
    { window: Number.NaN },
    { drawTakes: Number.POSITIVE_INFINITY },
    { gateEvery: -30 },
  ];
  for (const change of bad) {
    test(JSON.stringify(change, (_, value) => (typeof value === "number" && !Number.isFinite(value) ? String(value) : value)), () => {
      for (const mode of modes) assert.throws(() => simulate({ ...defaults, ...change }, mode), RangeError);
      assert.throws(() => crowd({ ...defaults, ...change }), RangeError);
    });
  }
});

describe("the page's setup", () => {
  test("is 200 contenders for 40 seats, with most of them people", () => {
    assert.equal(defaults.contenders, 200);
    assert.equal(defaults.seats, 40);
    assert.ok(defaults.bots < defaults.contenders / 2);
  });

  test("the page's seed is a typical one: its result is the median over 500 seeds, to within a seat", () => {
    for (const mode of modes) {
      const typical = median(seeds(500).map((seed) => simulate({ ...defaults, seed }, mode).taken.people));
      const shown = simulate(defaults, mode).taken.people;
      assert.ok(Math.abs(shown - typical) <= 1, `${mode}: the page shows ${shown} seats for people, the median is ${typical}`);
    }
  });
});
