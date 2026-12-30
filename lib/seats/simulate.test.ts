import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ageAt,
  BOT_EVERY,
  CLEAR,
  clearedAt,
  CROSSING,
  ENTRIES,
  entries,
  EVERY,
  FIRST,
  GATE,
  GATE_X,
  GLOW,
  HOLD,
  LENGTH,
  LOOP,
  ordered,
  orders,
  outcome,
  pathAt,
  progressAt,
  SEED,
  SETTLED,
  SHEET,
  SLOTS,
  slotSpot,
  tallyAt,
  turned,
  type Entry,
} from "./simulate.ts";

const near = (a: number, b: number, by = 1e-9) => Math.abs(a - b) <= by;

describe("entries", () => {
  test("is the design's crowd: seed 231, two hundred entries, every fifth a bot", () => {
    assert.equal(SEED, 231);
    assert.equal(ENTRIES, 200);
    assert.equal(BOT_EVERY, 5);
    const crowd = entries();
    assert.equal(crowd.length, 200);
    assert.equal(crowd.filter((entry) => entry.bot).length, 40);
    crowd.forEach((entry, id) => assert.equal(entry.bot, id % 5 === 0));
  });

  test("gives the same crowd for the same seed, and another for another", () => {
    assert.deepEqual(entries(231), entries(231));
    assert.notDeepEqual(entries(231), entries(232));
  });

  test("draws the numbers in the design's order: speed, draw, phase, entry by entry", () => {
    // The Lehmer generator, by hand, for the first two entries.
    let state = 231;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const crowd = entries(231);
    // Entry 0 is a bot: no head start, and at most 0.37 slow.
    assert.equal(crowd[0].speed, random() * 0.37);
    assert.equal(crowd[0].draw, random());
    assert.equal(crowd[0].phase, random() * 6.28);
    // Entry 1 is a person: 0.09 behind from the start.
    assert.equal(crowd[1].speed, random() * 1 + 0.09);
    assert.equal(crowd[1].draw, random());
    assert.equal(crowd[1].phase, random() * 6.28);
  });

  test("makes every bot faster than 0.37 and no person faster than 0.09", () => {
    for (const entry of entries()) {
      if (entry.bot) assert.ok(entry.speed >= 0 && entry.speed < 0.37);
      else assert.ok(entry.speed >= 0.09 && entry.speed < 1.09);
      assert.ok(entry.draw >= 0 && entry.draw < 1);
      assert.ok(entry.phase >= 0 && entry.phase < 6.28);
    }
  });

  test("stands the crowd twenty to a row in ten rows, in the order of their phase", () => {
    const crowd = entries();
    const byPhase = crowd.slice().sort((a, b) => a.phase - b.phase);
    byPhase.forEach((entry, place) => {
      assert.ok(near(entry.x, 17 + (place % 20) * 12.2));
      assert.equal(entry.y, 24 + Math.floor(place / 20) * 14);
    });
    assert.equal(new Set(crowd.map((entry) => `${entry.x.toFixed(1)} ${entry.y}`)).size, 200);
    // The whole crowd is on the sheet, left of the gate.
    for (const entry of crowd) {
      assert.ok(entry.x > 0 && entry.x < GATE_X - 60);
      assert.ok(entry.y > 0 && entry.y < SHEET.height);
    }
  });
});

describe("orders", () => {
  test("shows the same two hundred entries, in the same places, under both rules", () => {
    const [served, drawn] = orders();
    assert.equal(served.length, 200);
    assert.equal(drawn.length, 200);
    const key = (entry: Entry) => `${entry.bot} ${entry.x} ${entry.y} ${entry.speed} ${entry.draw} ${entry.phase}`;
    assert.deepEqual(served.map(key).sort(), drawn.map(key).sort());
    assert.deepEqual(served.map(key).sort(), entries().map(key).sort());
  });

  test("lets the fastest through first under first come, first served", () => {
    const [served] = orders();
    for (let place = 1; place < served.length; place++) assert.ok(served[place - 1].speed <= served[place].speed);
  });

  test("lets the lowest draw through first under the random draw, whatever the speed", () => {
    const [, drawn] = orders();
    for (let place = 1; place < drawn.length; place++) assert.ok(drawn[place - 1].draw <= drawn[place].draw);
    const speeds = drawn.map((entry) => entry.speed);
    assert.notDeepEqual(speeds, speeds.slice().sort((a, b) => a - b));
  });

  test("leaves the crowd it was given as it was", () => {
    const crowd = entries();
    const before = crowd.slice();
    ordered(crowd, 0);
    ordered(crowd, 1);
    assert.deepEqual(crowd, before);
  });
});

describe("outcome", () => {
  test("ends, for seed 231, with 17 people and 23 bots first come, first served", () => {
    const [served] = orders(231);
    assert.deepEqual(outcome(served), { people: 17, bots: 23 });
  });

  test("ends, for seed 231, with 34 people and 6 bots under the random draw", () => {
    const [, drawn] = orders(231);
    assert.deepEqual(outcome(drawn), { people: 34, bots: 6 });
  });

  test("fills all forty slots under either rule, with the first forty of the order", () => {
    for (const order of orders()) {
      const { people, bots } = outcome(order);
      assert.equal(people + bots, SLOTS);
      assert.equal(bots, order.slice(0, SLOTS).filter((entry) => entry.bot).length);
    }
  });

  test("gives bots more than their fifth of the slots only when speed decides", () => {
    const [served, drawn] = orders();
    assert.ok(outcome(served).bots > SLOTS / BOT_EVERY);
    assert.ok(outcome(drawn).bots <= outcome(served).bots);
  });
});

describe("the run's clock", () => {
  test("is 5.6 seconds long, with the first entry off at 0.42 and one more every 0.105", () => {
    assert.equal(LENGTH, 5.6);
    assert.equal(FIRST, 0.42);
    assert.equal(EVERY, 0.105);
    assert.equal(CROSSING, 1.08);
    assert.ok(near(ageAt(0, 0.42), 0));
    assert.ok(near(ageAt(1, 0.525), 0));
    assert.ok(near(ageAt(39, 0.42 + 39 * 0.105), 0));
  });

  test("keeps everyone in the crowd until the first entry sets off", () => {
    for (let place = 0; place < ENTRIES; place++) {
      assert.equal(progressAt(place, 0), 0);
      assert.equal(progressAt(place, FIRST), 0);
    }
    assert.ok(progressAt(0, FIRST + 0.01) > 0);
    assert.equal(progressAt(1, FIRST + 0.01), 0);
  });

  test("never moves anyone past the fortieth place", () => {
    for (const time of [1, 3, LENGTH, 60]) {
      for (let place = SLOTS; place < ENTRIES; place++) assert.equal(progressAt(place, time), 0);
    }
  });

  test("has the fortieth entry in its slot just before the run is over", () => {
    const lands = FIRST + (SLOTS - 1) * EVERY + CROSSING;
    assert.ok(lands < LENGTH && LENGTH - lands < 0.05);
    assert.ok(progressAt(SLOTS - 1, lands - 0.01) < 1);
    assert.equal(progressAt(SLOTS - 1, LENGTH), 1);
  });

  test("stands still once the last slot's glow has gone", () => {
    assert.ok(near(SETTLED, FIRST + (SLOTS - 1) * EVERY + CROSSING + GLOW));
    assert.ok(SETTLED > LENGTH && SETTLED < LENGTH + GLOW);
    assert.ok(ageAt(SLOTS - 1, SETTLED) - CROSSING >= GLOW - 1e-9);
  });
});

describe("the loop", () => {
  test("holds the finished run for 3 seconds, clears over 0.6, and is 9.2 seconds a turn", () => {
    assert.equal(HOLD, 3);
    assert.equal(CLEAR, 0.6);
    assert.ok(near(LOOP, LENGTH + HOLD + CLEAR));
    assert.ok(near(LOOP, 9.2));
  });

  test("leaves the picture alone through the run and the hold, the last glow included", () => {
    for (const time of [0, FIRST, 3, LENGTH, SETTLED, LENGTH + HOLD - 0.001, LENGTH + HOLD]) assert.equal(clearedAt(time), 0);
    assert.ok(SETTLED < LENGTH + HOLD);
  });

  test("clears steadily, starting and ending gently, and is all cleared as the loop ends", () => {
    const from = LENGTH + HOLD;
    let last = 0;
    for (let step = 1; step <= 60; step++) {
      const cleared = clearedAt(from + (CLEAR * step) / 60);
      assert.ok(cleared > last && cleared <= 1);
      last = cleared;
    }
    assert.ok(near(clearedAt(from + CLEAR / 2), 0.5));
    assert.ok(clearedAt(from + CLEAR * 0.05) < 0.01);
    assert.ok(clearedAt(from + CLEAR * 0.95) > 0.99);
    assert.equal(clearedAt(LOOP), 1);
  });

  test("keeps the final counts until the loop ends, and starts the next turn from nothing", () => {
    const [served, drawn] = orders();
    for (const order of [served, drawn]) {
      assert.deepEqual(tallyAt(order, LENGTH + HOLD), outcome(order));
      assert.deepEqual(tallyAt(order, LOOP - 0.001), outcome(order));
      assert.deepEqual(tallyAt(order, turned(LOOP - 0.001, 0.002)), { people: 0, bots: 0 });
    }
  });

  test("ends a turn with everyone where the next one begins", () => {
    // At the start of a turn nobody has left, and the first entry has a moment before it sets off.
    const start = turned(LOOP - 0.01, 0.016);
    assert.ok(start >= 0 && start < FIRST);
    for (let place = 0; place < ENTRIES; place++) assert.equal(progressAt(place, start), 0);
    assert.equal(clearedAt(start), 0);
  });

  test("moves the clock on by what has passed, and carries what is left over into the next turn", () => {
    assert.equal(turned(1, 0.5), 1.5);
    assert.equal(turned(1, 0), 1);
    assert.equal(turned(1, -1), 1);
    assert.ok(near(turned(LOOP - 0.01, 0.03), 0.02));
    assert.ok(near(turned(0, LOOP), 0));
    assert.ok(turned(LOOP - 0.001, 0.0005) < LOOP);
  });
});

describe("tallyAt", () => {
  test("counts nobody until the first entry has landed, then one more as each lands", () => {
    const [served] = orders();
    assert.deepEqual(tallyAt(served, 0), { people: 0, bots: 0 });
    assert.deepEqual(tallyAt(served, FIRST + CROSSING - 0.001), { people: 0, bots: 0 });
    for (let place = 0; place < SLOTS; place++) {
      const landed = FIRST + place * EVERY + CROSSING + 0.001;
      const { people, bots } = tallyAt(served, landed);
      assert.equal(people + bots, place + 1);
    }
  });

  test("never counts down, and ends on the outcome", () => {
    for (const order of orders()) {
      let last = 0;
      for (let time = 0; time <= SETTLED + 1; time += 0.05) {
        const { people, bots } = tallyAt(order, time);
        assert.ok(people + bots >= last);
        last = people + bots;
      }
      assert.deepEqual(tallyAt(order, LENGTH), outcome(order));
      assert.deepEqual(tallyAt(order, SETTLED), outcome(order));
    }
  });
});

describe("the picture", () => {
  test("lays the forty slots out eight to a row in five rows, 31 apart, right of the gate", () => {
    assert.deepEqual(slotSpot(0), [416, 26]);
    assert.deepEqual(slotSpot(7), [416 + 7 * 31, 26]);
    assert.deepEqual(slotSpot(8), [416, 57]);
    assert.deepEqual(slotSpot(39), [416 + 7 * 31, 26 + 4 * 31]);
    const spots = Array.from({ length: SLOTS }, (_, place) => slotSpot(place));
    assert.equal(new Set(spots.map(([x]) => x)).size, 8);
    assert.equal(new Set(spots.map(([, y]) => y)).size, 5);
    for (const [x, y] of spots) {
      assert.ok(x - 10.5 > GATE_X && x + 10.5 < SHEET.width);
      assert.ok(y - 10.5 > 0 && y + 10.5 < SHEET.height);
    }
  });

  test("draws the gate as twenty dots down the sheet, between the crowd and the slots", () => {
    assert.equal(GATE_X, 332);
    assert.deepEqual(GATE, { dots: 20, top: 21, step: 7 });
    assert.ok(GATE.top + (GATE.dots - 1) * GATE.step < SHEET.height);
  });

  test("takes an entry from where it stands to its slot", () => {
    const [served] = orders();
    const spot = { x: 0, y: 0 };
    for (let place = 0; place < SLOTS; place++) {
      const entry = served[place];
      pathAt(entry, place, 0, spot);
      assert.ok(near(spot.x, entry.x) && near(spot.y, entry.y));
      pathAt(entry, place, 1, spot);
      const [x, y] = slotSpot(place);
      assert.ok(near(spot.x, x, 1e-6) && near(spot.y, y, 1e-6));
    }
  });

  test("moves an entry steadily to the right, through the gate, bowing by no more than 36", () => {
    const [, drawn] = orders();
    const spot = { x: 0, y: 0 };
    for (let place = 0; place < SLOTS; place++) {
      const entry = drawn[place];
      const [, slotY] = slotSpot(place);
      let last = -Infinity;
      let crossed = false;
      for (let step = 0; step <= 100; step++) {
        const progress = step / 100;
        pathAt(entry, place, progress, spot);
        assert.ok(spot.x >= last - 1e-9);
        if (last < GATE_X && spot.x >= GATE_X) crossed = true;
        last = spot.x;
        const eased = progress * progress * (3 - 2 * progress);
        const straight = entry.y + (slotY - entry.y) * eased;
        assert.ok(Math.abs(spot.y - straight) <= 36 + 1e-9);
      }
      assert.ok(crossed);
    }
  });

  test("writes into the point it is given, and makes no other", () => {
    const [served] = orders();
    const spot = { x: 0, y: 0 };
    assert.equal(pathAt(served[0], 0, 0.5, spot), spot);
  });
});
