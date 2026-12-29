import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PULL, REACH, SETTLED, SWAY_MOST, TUG, extension, hanging, released, still, swayed, swing, type Sway } from "./cord.ts";

const near = (value: number, wanted: number, within = 0.01) => assert.ok(Math.abs(value - wanted) <= within, `${value} is not ${wanted}`);

describe("extension", () => {
  test("is 94 * (1 - exp(-drag / 94))", () => {
    assert.equal(REACH, 94);
    for (const drag of [1, 26, 94, 300]) near(extension(drag), 94 * (1 - Math.exp(-drag / 94)), 1e-9);
  });

  test("follows the hand at first and never passes its reach", () => {
    assert.equal(extension(0), 0);
    near(extension(10), 9.49);
    near(extension(94), 59.42);
    assert.ok(extension(5000) <= REACH);
    assert.ok(extension(5000) > REACH - 0.001);
  });

  test("does not give upwards", () => {
    assert.equal(extension(-40), 0);
  });
});

describe("swing", () => {
  test("is release * exp(-8t) * cos(16t)", () => {
    for (const t of [0.05, 0.2, 0.5]) near(swing(60, t), 60 * Math.exp(-8 * t) * Math.cos(16 * t), 1e-9);
  });

  test("starts where the cord was let go", () => {
    assert.equal(swing(60, 0), 60);
    assert.equal(swing(TUG, 0), 22);
  });

  test("swings past rest and comes back", () => {
    assert.ok(swing(60, 0.15) < 0);
    assert.ok(swing(60, 0.35) > 0);
  });

  test("never rises further than a quarter of the release, so the charm stays under its cap", () => {
    let highest = 0;
    for (let t = 0; t < SETTLED; t += 0.001) highest = Math.min(highest, swing(REACH, t));
    assert.ok(highest > -REACH * 0.25, String(highest));
    assert.ok(highest < -REACH * 0.2, String(highest));
  });

  test("has died away by 850 ms and is at rest from then on", () => {
    assert.equal(SETTLED, 0.85);
    assert.ok(Math.abs(swing(REACH, 0.849)) < 0.11);
    assert.equal(swing(REACH, 0.85), 0);
    assert.equal(swing(REACH, 3), 0);
  });
});

describe("released", () => {
  test("is a tap when the press hardly moved", () => {
    assert.equal(released(0, 0), "tap");
    assert.equal(released(3, 5), "tap");
    assert.equal(released(0, 7.9), "tap");
  });

  test("counts a pull of 26 pixels or more down", () => {
    assert.equal(PULL, 26);
    assert.equal(released(0, 26), "pull");
    assert.equal(released(4, 120), "pull");
  });

  test("does not count a pull that stops short", () => {
    assert.equal(released(0, 25.9), "none");
    assert.equal(released(0, 12), "none");
  });

  test("does not count a drag that goes more across than down, or up", () => {
    assert.equal(released(60, 30), "none");
    assert.equal(released(0, -40), "none");
    // Down, and across by less than the pull allows.
    assert.equal(released(40, 30), "pull");
  });
});

/** The bar's change of shape, as app/globals.css times it: its edge on the S-curve over 550ms. */
function carried(distance: number, t: number): number {
  const along = Math.min(1, Math.max(0, t / 0.55));
  // cubic-bezier(0.33, 0, 0.67, 1), solved for its own time.
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    const x = 3 * (1 - mid) ** 2 * mid * 0.33 + 3 * (1 - mid) * mid * mid * 0.67 + mid ** 3;
    if (x < along) low = mid;
    else high = mid;
  }
  const s = (low + high) / 2;
  return distance * (3 * (1 - s) * s * s + s ** 3);
}

/** The charm through one change of shape that carries the cord `distance` pixels, frame by frame. */
function through(distance: number, fps = 60, seconds = 1.5): { t: number; sway: Sway }[] {
  const frames: { t: number; sway: Sway }[] = [];
  let sway = hanging;
  let x = 0;
  for (let frame = 1; frame <= seconds * fps; frame++) {
    const t = frame / fps;
    const next = carried(distance, t);
    sway = swayed(sway, (next - x) * fps, 1 / fps);
    x = next;
    frames.push({ t, sway });
  }
  return frames;
}

describe("swayed", () => {
  test("hangs still while nothing carries it", () => {
    assert.deepEqual(swayed(hanging, 0, 1 / 60), hanging);
    assert.ok(still(hanging));
  });

  test("trails behind the way the cord is carried", () => {
    // Carried to the left, its foot is left behind on the right: anticlockwise.
    assert.ok(swayed(hanging, -800, 0.1).angle < 0);
    assert.ok(swayed(hanging, 800, 0.1).angle > 0);
  });

  test("never passes 8 degrees, however far and fast the bar carries it", () => {
    assert.equal(SWAY_MOST, 8);
    for (const distance of [-76, 76, -400, -806, 806, -3000, 9000]) {
      const most = Math.max(...through(distance).map((frame) => Math.abs(frame.sway.angle)));
      assert.ok(most <= SWAY_MOST, `${distance}: ${most}`);
    }
    assert.ok(Math.abs(swayed({ angle: 7.9, speed: 400 }, 5000, 0.05).angle) <= SWAY_MOST);
  });

  test("can be seen on a phone, where the cord is carried 76 pixels", () => {
    const most = Math.max(...through(-76).map((frame) => Math.abs(frame.sway.angle)));
    assert.ok(most > 2.5 && most < 5, String(most));
  });

  test("swings back past straight down once the cord stops", () => {
    const after = through(-806).filter((frame) => frame.t > 0.55);
    assert.ok(Math.max(...after.map((frame) => frame.sway.angle)) > 0.3);
  });

  test("has settled within 900 ms of the bar starting to change", () => {
    for (const distance of [-76, 76, -400, -806, 806]) {
      for (const frame of through(distance)) {
        if (frame.t >= 0.9) assert.ok(Math.abs(frame.sway.angle) < 0.15, `${distance} at ${frame.t}: ${frame.sway.angle}`);
      }
      assert.ok(still(through(distance).at(-1)!.sway));
    }
  });

  test("is the same at 30, 60 and 120 frames a second", () => {
    const at = (fps: number) => through(-806, fps).find((frame) => Math.abs(frame.t - 0.3) < 1e-9)!.sway.angle;
    near(at(30), at(60), 0.6);
    near(at(120), at(60), 0.3);
  });
});
