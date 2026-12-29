import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  APPLICANTS,
  applicants,
  BOT_EVERY,
  filledBy,
  GATE_OPENS,
  outcome,
  queueSpot,
  RUN_LENGTH,
  SEED,
  SETTLED,
  setup,
  SLOT_EVERY,
  SLOTS,
  slotSpot,
  spotAt,
  START_PER_SPEED,
  stepAt,
  TO_QUEUE,
  TO_SLOT,
  type Spot,
} from "./simulate.ts";

/** The design's own code, word for word, to hold this file to. */
function reference(seedIn: number) {
  let seed = seedIn;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pool = Array.from({ length: 200 }, (_, i) => {
    const bot = i % 5 === 0,
      r = Math.sqrt((i + 0.5) / 200),
      a = i * 2.39996;
    return { bot, x: 213 + 117 * r * Math.cos(a), y: 451 + 120 * r * Math.sin(a), speed: rnd() * (bot ? 0.37 : 1) + (bot ? 0 : 0.09), draw: rnd(), phase: rnd() * 6.28 };
  });
  const order = (mode: number) =>
    pool
      .slice()
      .sort((a, b) => (mode ? a.draw - b.draw : a.speed - b.speed))
      .map((p, i) => ({ ...p, i, start: p.speed * 1.24, seat: i < 40 ? 2.08 + i * 0.072 : 99 }));
  return { pool, order };
}

const spot = (): Spot => ({ x: 0, y: 0, progress: 0, age: 0 });

describe("applicants", () => {
  const pool = applicants();

  test("are two hundred, every fifth a bot: 160 people and 40 bots", () => {
    assert.equal(pool.length, APPLICANTS);
    assert.equal(pool.filter((p) => p.bot).length, APPLICANTS / BOT_EVERY);
    assert.equal(pool.filter((p) => !p.bot).length, 160);
    pool.forEach((p, i) => assert.equal(p.bot, i % 5 === 0));
  });

  test("are the design's crowd, number for number", () => {
    assert.equal(SEED, 231);
    assert.deepEqual(pool, reference(231).pool);
  });

  test("are the same every time for one seed, and different for another", () => {
    assert.deepEqual(applicants(231), applicants(231));
    assert.notDeepEqual(applicants(232), applicants(231));
  });

  test("stand inside the crowd's circle", () => {
    for (const p of pool) {
      assert.ok(Math.hypot((p.x - 213) / 117, (p.y - 451) / 120) <= 1);
    }
  });

  test("make every bot faster than most people", () => {
    for (const p of pool) {
      if (p.bot) assert.ok(p.speed >= 0 && p.speed < 0.37);
      else assert.ok(p.speed >= 0.09 && p.speed < 1.09);
      assert.ok(p.draw > 0 && p.draw < 1);
    }
  });
});

describe("setup", () => {
  const pool = applicants();

  test("matches the design's order and times under both rules", () => {
    assert.deepEqual(setup(pool, 0), reference(231).order(0));
    assert.deepEqual(setup(pool, 1), reference(231).order(1));
  });

  test("puts the fastest first under first come, first served", () => {
    const runners = setup(pool, 0);
    for (let i = 1; i < runners.length; i++) assert.ok(runners[i - 1].speed <= runners[i].speed);
  });

  test("puts the lowest draw first under the random draw", () => {
    const runners = setup(pool, 1);
    for (let i = 1; i < runners.length; i++) assert.ok(runners[i - 1].draw <= runners[i].draw);
  });

  test("gives the first forty a slot, one every 0.072 seconds from 2.08, and nobody else", () => {
    for (const mode of [0, 1] as const) {
      const runners = setup(pool, mode);
      runners.forEach((runner, i) => {
        assert.equal(runner.i, i);
        assert.equal(runner.start, runner.speed * START_PER_SPEED);
        if (i < SLOTS) assert.equal(runner.seat, GATE_OPENS + i * SLOT_EVERY);
        else assert.equal(runner.seat, 99);
      });
    }
  });

  test("leaves the crowd it was given as it was", () => {
    const before = JSON.stringify(pool);
    setup(pool, 0);
    setup(pool, 1);
    assert.equal(JSON.stringify(pool), before);
  });

  test("has everyone in the queue before the gate opens", () => {
    for (const mode of [0, 1] as const) {
      for (const runner of setup(pool, mode)) assert.ok(runner.start + TO_QUEUE < GATE_OPENS);
    }
  });
});

describe("the outcome", () => {
  const pool = applicants();

  test("shares forty slots between people and bots under either rule", () => {
    for (const mode of [0, 1] as const) {
      const { people, bots } = outcome(setup(pool, mode));
      assert.equal(people + bots, SLOTS);
    }
  });

  test("gives bots most of the slots when the fastest go first", () => {
    const { people, bots } = outcome(setup(pool, 0));
    assert.ok(bots > people);
  });

  test("gives people most of the slots under the draw, about in step with their share of the crowd", () => {
    const { people, bots } = outcome(setup(pool, 1));
    assert.ok(people > bots);
    assert.ok(bots <= 14);
  });

  test("is the same crowd under both rules: only the order differs", () => {
    const key = (list: { x: number; y: number }[]) => list.map((p) => `${p.x},${p.y}`).sort().join("|");
    assert.equal(key(setup(pool, 0)), key(setup(pool, 1)));
  });
});

describe("filledBy", () => {
  const runners = setup(applicants(), 0);

  test("has no slot filled until the first applicant has crossed from the gate", () => {
    assert.deepEqual(filledBy(runners, 0), { people: 0, bots: 0 });
    assert.deepEqual(filledBy(runners, GATE_OPENS), { people: 0, bots: 0 });
    const first = filledBy(runners, GATE_OPENS + TO_SLOT);
    assert.equal(first.people + first.bots, 1);
  });

  test("fills one slot at a time and never empties one", () => {
    let last = 0;
    for (let time = 0; time < RUN_LENGTH; time += 0.01) {
      const { people, bots } = filledBy(runners, time);
      assert.ok(people + bots >= last && people + bots - last <= 1);
      last = people + bots;
    }
    assert.equal(last, SLOTS);
  });

  test("has every slot filled by the time the result is said, and it is the outcome", () => {
    assert.ok(GATE_OPENS + (SLOTS - 1) * SLOT_EVERY + TO_SLOT <= SETTLED);
    assert.deepEqual(filledBy(runners, SETTLED), outcome(runners));
    assert.ok(SETTLED < RUN_LENGTH);
  });
});

describe("stepAt", () => {
  test("is arriving until the gate opens, then allocating, then full", () => {
    assert.equal(stepAt(0, 0), "arriving");
    assert.equal(stepAt(2.07, 0), "arriving");
    assert.equal(stepAt(2.08, 0), "allocating");
    assert.equal(stepAt(4, 39), "allocating");
    assert.equal(stepAt(5.4, 40), "full");
  });
});

describe("spotAt", () => {
  const runners = setup(applicants(), 0);

  test("puts the queue sixteen to a column and the slots five to a row", () => {
    assert.deepEqual(queueSpot(0), [678, 339]);
    assert.deepEqual(queueSpot(15), [678, 564]);
    assert.deepEqual(queueSpot(16), [661, 339]);
    assert.deepEqual(queueSpot(199), [678 - 12 * 17, 339 + 7 * 15]);
    assert.deepEqual(slotSpot(0), [820, 337]);
    assert.deepEqual(slotSpot(4), [988, 337]);
    assert.deepEqual(slotSpot(39), [988, 561]);
  });

  test("keeps an applicant within four units of their place until they set off", () => {
    const runner = runners[199];
    const at = spotAt(runner, 0, spot());
    assert.equal(at.progress, 0);
    assert.ok(Math.hypot(at.x - runner.x, at.y - runner.y) <= 4 * Math.SQRT2);
  });

  test("has them standing in the queue once they have crossed", () => {
    const runner = runners[120];
    const at = spotAt(runner, runner.start + TO_QUEUE + 0.001, spot());
    assert.equal(at.progress, 1);
    const [x, y] = queueSpot(120);
    assert.ok(Math.abs(at.x - x) < 1e-9 && Math.abs(at.y - y) < 1e-9);
  });

  test("takes a seated applicant from the queue to their slot in a straight line", () => {
    const runner = runners[7];
    const leaving = spotAt(runner, runner.seat, spot());
    assert.deepEqual([leaving.x, leaving.y], queueSpot(7));
    const halfway = spotAt(runner, runner.seat + TO_SLOT / 2, spot());
    const [qx, qy] = queueSpot(7);
    const [sx, sy] = slotSpot(7);
    assert.ok(Math.abs(halfway.x - (qx + sx) / 2) < 1e-9 && Math.abs(halfway.y - (qy + sy) / 2) < 1e-9);
    const there = spotAt(runner, runner.seat + TO_SLOT + 0.001, spot());
    assert.deepEqual([there.x, there.y], slotSpot(7));
  });

  test("leaves those without a slot in the queue for good", () => {
    const runner = runners[150];
    const at = spotAt(runner, RUN_LENGTH, spot());
    assert.ok(at.age < 0);
    assert.deepEqual([at.x, at.y], queueSpot(150));
  });

  test("writes into the spot it is given", () => {
    const into = spot();
    assert.equal(spotAt(runners[0], 1, into), into);
  });
});
