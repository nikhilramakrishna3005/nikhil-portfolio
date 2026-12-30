import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { drawn, ease, glideTime, LONGEST, REACH, SHORTEST, SLOW, STILL, still, stopFor } from "./rest.ts";

/** A 1440x900 screen: the hero, the held span of "What I do", then five sections a screen tall each. */
const SCREEN = 900;
const HERO = 0;
const WHAT = 900;
const FEATURED = 3000;
const MORE = 3900;
const CONTACT = 6600;
const STOPS = [HERO, WHAT, FEATURED, MORE, 4800, 5700, CONTACT];
const reach = REACH * SCREEN;

describe("stopFor", () => {
  it("draws a scroll that ends just short of a section on to it", () => {
    assert.equal(stopFor(MORE - 120, FEATURED, STOPS, reach), MORE);
  });

  it("draws a scroll that ran a little past a section back to it", () => {
    assert.equal(stopFor(MORE + 150, FEATURED, STOPS, reach), MORE);
  });

  it("leaves a scroll that ends in the middle of a section where it is", () => {
    assert.equal(stopFor(FEATURED + 450, FEATURED, STOPS, reach), undefined);
    assert.equal(stopFor(MORE - reach - 1, FEATURED, STOPS, reach), undefined);
  });

  it("reaches as far as 22% of the screen and no farther", () => {
    assert.equal(stopFor(MORE - reach, FEATURED, STOPS, reach), MORE);
    assert.equal(stopFor(MORE + reach, CONTACT, STOPS, reach), MORE);
    assert.equal(stopFor(MORE + reach + 1, CONTACT, STOPS, reach), undefined);
  });

  it("never pulls back a scroll that left a stop, however short", () => {
    assert.equal(stopFor(MORE + 40, MORE, STOPS, reach), undefined);
    assert.equal(stopFor(MORE + 190, MORE, STOPS, reach), undefined);
    assert.equal(stopFor(MORE - 100, MORE, STOPS, reach), undefined);
  });

  it("lets a scroll that began near a stop go on past it", () => {
    assert.equal(stopFor(MORE + 70, MORE - 50, STOPS, reach), undefined);
  });

  it("draws a scroll that turned back toward a stop it had left", () => {
    assert.equal(stopFor(MORE + 60, MORE + 180, STOPS, reach), MORE);
  });

  it("does nothing for a page already on a stop", () => {
    assert.equal(stopFor(MORE, FEATURED, STOPS, reach), undefined);
    assert.equal(stopFor(MORE + 0.5, FEATURED, STOPS, reach), undefined);
  });

  it("draws to the top of the hero, to the start of the held span and to the section after it", () => {
    assert.equal(stopFor(110, WHAT, STOPS, reach), HERO);
    assert.equal(stopFor(WHAT - 130, HERO, STOPS, reach), WHAT);
    assert.equal(stopFor(WHAT + 90, FEATURED, STOPS, reach), WHAT);
    assert.equal(stopFor(FEATURED - 160, WHAT, STOPS, reach), FEATURED);
  });

  it("never draws into the middle of the held span", () => {
    for (let y = WHAT + reach + 1; y < FEATURED - reach; y += 37) {
      assert.equal(stopFor(y, WHAT, STOPS, reach), undefined, `from its start to ${y}`);
      assert.equal(stopFor(y, FEATURED, STOPS, reach), undefined, `from its end to ${y}`);
    }
  });

  it("only ever answers with a stop", () => {
    for (let from = 0; from <= CONTACT; from += 173) {
      for (let y = 0; y <= CONTACT; y += 41) {
        const to = stopFor(y, from, STOPS, reach);
        if (to !== undefined) assert.ok(STOPS.includes(to), `${from} to ${y} gave ${to}`);
      }
    }
  });

  it("on a phone draws only to the top of a tall section, never to a place inside it", () => {
    // Sections taller than the 844px screen.
    const tops = [0, 844, 2700, 4200, 6167, 7473, 8500];
    const near = REACH * 844;
    assert.equal(stopFor(4200 - 100, 2700, tops, near), 4200);
    assert.equal(stopFor(4200 + 700, 4200, tops, near), undefined);
    assert.equal(stopFor(6167 - near - 20, 4200, tops, near), undefined);
  });

  it("leaves out a stop past the end of the page", () => {
    assert.equal(stopFor(6500, 5700, STOPS, reach, 6520), undefined);
    assert.equal(stopFor(6500, 5700, STOPS, reach, CONTACT), CONTACT);
  });

  it("has nothing to draw to on a page with no stops", () => {
    assert.equal(stopFor(300, 0, [], reach), undefined);
  });
});

describe("still", () => {
  const at = { now: 10_000, touched: false, handed: 9_000, moved: 9_000, smooth: false, speed: 0 };

  it("is true once nothing has moved the page for a moment", () => {
    assert.equal(still(at), true);
    assert.equal(still({ ...at, moved: at.now - STILL }), true);
  });

  it("is false while the page is still moving", () => {
    assert.equal(still({ ...at, moved: at.now - STILL + 1 }), false);
  });

  it("is false while a finger is on the screen", () => {
    assert.equal(still({ ...at, touched: true }), false);
  });

  it("is false just after the wheel or a finger has scrolled", () => {
    assert.equal(still({ ...at, handed: at.now - STILL + 1 }), false);
    assert.equal(still({ ...at, handed: at.now - STILL + 1, smooth: true, speed: 0 }), false);
  });

  it("waits for a smoothed scroll to slow to nothing, whichever way it runs", () => {
    assert.equal(still({ ...at, smooth: true, speed: 6, moved: at.now }), false);
    assert.equal(still({ ...at, smooth: true, speed: -6, moved: at.now }), false);
    assert.equal(still({ ...at, smooth: true, speed: SLOW, moved: at.now }), true);
    assert.equal(still({ ...at, smooth: true, speed: -SLOW, moved: at.now }), true);
  });
});

describe("drawn", () => {
  it("is for the wheel and a finger", () => {
    assert.equal(drawn("wheel"), true);
    assert.equal(drawn("touch"), true);
  });

  it("is never for the keyboard, nor for a scroll the visitor did not make", () => {
    assert.equal(drawn("keys"), false);
    assert.equal(drawn(""), false);
  });
});

describe("glideTime", () => {
  it("is between 450 and 600 ms, longer the farther", () => {
    assert.equal(glideTime(0, reach), SHORTEST);
    assert.equal(glideTime(reach, reach), LONGEST);
    assert.equal(glideTime(-reach, reach), LONGEST);
    assert.equal(glideTime(reach * 4, reach), LONGEST);
    const half = glideTime(reach / 2, reach);
    assert.ok(half > SHORTEST && half < LONGEST);
    assert.ok(SHORTEST >= 0.45 && LONGEST <= 0.6);
  });
});

describe("ease", () => {
  it("starts at 0, ends at 1 and never runs backwards", () => {
    assert.equal(ease(0), 0);
    assert.equal(ease(1), 1);
    assert.equal(ease(0.5), 0.5);
    let last = 0;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const now = ease(t);
      assert.ok(now >= last, `at ${t}`);
      last = now;
    }
  });

  it("leaves and arrives slowly", () => {
    assert.ok(ease(0.1) < 0.02);
    assert.ok(ease(0.9) > 0.98);
  });
});
