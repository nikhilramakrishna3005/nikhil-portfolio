import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  columnX,
  dotAt,
  faceOf,
  FACE_TOP,
  flapTip,
  FLAP_OVER,
  floatAt,
  glowAt,
  LEVELS,
  lightAt,
  LIT,
  LOOP,
  openAt,
  PITCH,
  riseAt,
  scanAt,
  SQUARE,
  squareAt,
  STILL,
} from "./envelope.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

/* The design's own lines, word for word, to check the port against. */
const T = Math.PI * 2;
const cl = (x: number) => Math.min(1, Math.max(0, x));
const e = (x: number) => cl(x) ** 2 * (3 - 2 * cl(x));

describe("the envelope", () => {
  test("opens, lets the card up and closes again, as the design has it", () => {
    for (let t = 0; t < LOOP; t += 0.037) {
      near(openAt(t), e((t - 0.12) / 1.25) * (1 - e((t - 4.55) / 1.25)));
      near(riseAt(t), e((t - 1) / 1.15) * (1 - e((t - 3.95) / 1.15)));
    }
  });

  test("starts and ends shut with the card down, so the loop has no seam", () => {
    for (const t of [0, LOOP]) {
      assert.equal(openAt(t), 0);
      assert.equal(riseAt(t), 0);
    }
  });

  test("the card never rises before the flap is out of its way, and is down before it shuts", () => {
    for (let t = 0; t < LOOP; t += 0.01) {
      if (riseAt(t) > 0.02) assert.ok(openAt(t) > FLAP_OVER, `at ${t}`);
    }
  });

  test("at rest it is wide open with the card all the way up", () => {
    assert.equal(openAt(STILL), 1);
    assert.equal(riseAt(STILL), 1);
  });

  test("the flap's tip swings from below the top edge to above it", () => {
    assert.equal(flapTip(0), 56);
    assert.equal(flapTip(1), -289);
  });

  test("floats and turns a little, once a loop", () => {
    for (let t = 0; t < LOOP; t += 0.21) {
      const w = (T * t) / 6;
      const { drop, turn } = floatAt(t);
      near(drop, 8 * Math.sin(w));
      near(turn, -0.09 + 0.025 * Math.sin(w));
    }
    near(floatAt(0).drop, floatAt(LOOP).drop);
  });

  test("three dots run along its foot, evenly apart, and stay on it", () => {
    for (let t = 0; t < LOOP; t += 0.13) {
      for (let j = 0; j < 3; j++) {
        const x = dotAt(t, j);
        near(x, -144 + ((t * 48 + j * 96) % 288));
        assert.ok(x >= -144 && x < 144);
      }
    }
    // Six seconds is one whole trip, so the loop has no seam here either.
    near(dotAt(0, 1), dotAt(LOOP, 1));
  });
});

describe("the line of light", () => {
  test("sweeps over the portrait and back, as the design has it", () => {
    for (let t = 0; t < LOOP; t += 0.11) {
      const scan = 500 * Math.sin((t * T) / 6 - 1.15);
      near(scanAt(t), scan);
      near(glowAt(scan), 0.09 + 0.09 * Math.exp((-scan * scan) / 35000));
      for (const a of [-160, -40, 0, 75, 155]) near(lightAt(a, scan), Math.exp(-(((a - scan) / 62) ** 2)));
    }
  });

  test("a square right under it is fully lit and takes its colour, and one far from it does not", () => {
    assert.equal(lightAt(30, 30), 1);
    assert.ok(lightAt(30, 30) > LIT);
    assert.ok(lightAt(30, 400) < 0.001);
  });

  test("squares are drawn by their level, and a little more under the line", () => {
    assert.equal(squareAt(1, 0), LEVELS[1]);
    assert.equal(squareAt(2, 0), LEVELS[2]);
    near(squareAt(1, 1), LEVELS[1] + 0.36);
    assert.equal(squareAt(2, 1), 1);
    // The design's own: v / 210 + p * 0.36, for its dim squares and its bright ones.
    near(squareAt(1, 0.5), cl(98.7 / 210 + 0.5 * 0.36));
    near(squareAt(2, 0.01), cl(205.8 / 210 + 0.01 * 0.36));
  });
});

describe("the portrait on the card", () => {
  const file = JSON.parse(readFileSync(new URL("../portrait/portrait-pixels.json", import.meta.url), "utf8"));
  const face = faceOf(file);

  test("is the hero's file: every filled cell, at its level, and nothing else", () => {
    assert.equal(face.cols, file.cols);
    assert.equal(face.rows, file.rows);
    const filled = file.grid.join("").replaceAll("0", "").length;
    assert.equal(face.columns.flat().length, filled);
    for (let col = 0; col < face.cols; col++) {
      for (const { row, level } of face.columns[col]) assert.equal(String(level), file.grid[row][col]);
    }
  });

  test("uses only levels it has a strength for", () => {
    for (const cell of face.columns.flat()) assert.ok(LEVELS[cell.level] > 0, `level ${cell.level}`);
  });

  test("is centred on the card and fits inside it", () => {
    near(columnX(0, face.cols) + SQUARE / 2, -(columnX(face.cols - 1, face.cols) + SQUARE / 2));
    // The card is 384 by 236 and the portrait is drawn on it at 0.49, 13 below its middle.
    const scale = 0.49;
    const left = columnX(0, face.cols) * scale;
    const right = (columnX(face.cols - 1, face.cols) + SQUARE) * scale;
    const top = 13 + FACE_TOP * scale;
    const bottom = 13 + (FACE_TOP + (face.rows - 1) * PITCH + SQUARE) * scale;
    assert.ok(left > -192 && right < 192);
    assert.ok(top > -103 && bottom < 133, `${top} to ${bottom}`);
  });
});
