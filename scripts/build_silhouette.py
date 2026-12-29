#!/usr/bin/env python3
"""Draw the outline of his hair and head onto the portrait's grid, once.

    python3 scripts/build_silhouette.py

What it reads:
    lib/portrait/portrait-pixels.json     only for the size of the grid. Never written to.

What it writes:
    lib/portrait/portrait-silhouette.json     for each cell of that grid, 1 inside the outline

On the light theme the page fills the cells inside the outline, so his hair is a dark shape
and his face reads as a face. lib/portrait/pixels.ts says how.

The outline is the one drawn by hand in the approved light prototype
(assets-src/reference/Oat-Portrait.html, in its palette()). It is in the prototype's pixels,
from the corner of its portrait region. The prototype tested it on tiles of 5 pixels. Its
picture of the portrait has cells of about 5.24, so its tiles are not this grid's cells, and
no shift by whole cells lays the one on the other: the best, 5 across and 7 down, agrees on
65% of the lit cells. The grid is laid on the prototype's picture at its true size instead,
by the one registration below, which agrees on 86% by the same measure and on 96% of all
cells. The prototype's picture is not an exact copy of the grid, so neither is exact.

Each cell is tested at its middle. Nothing here needs more than Python itself.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PIXELS = ROOT / "lib" / "portrait" / "portrait-pixels.json"
OUT = ROOT / "lib" / "portrait" / "portrait-silhouette.json"

# The outline, as the prototype has it: x and y by turns, in its pixels from REGION.
OUTLINE = (
    "54 274 25 266 29 230 18 202 28 169 46 144 34 127 55 111 62 85 90 67 111 48 123 28 146 19 "
    "179 22 209 20 238 28 265 45 285 46 296 70 314 84 337 107 340 134 352 162 371 201 367 222 "
    "352 244 347 281 333 306 339 342 320 369 281 371 271 393 275 433 244 457 210 465 172 461 "
    "143 451 126 430 130 399 117 372 91 362 75 370 56 348 57 310"
)
# The corner of the prototype's portrait region, in its picture of the hero.
REGION = (685.0, 168.0)
# Where this grid lies on that picture: its top left corner, and the side of a cell.
GRID = (702.9, 190.5)
CELL = 5.24


def inside(x: float, y: float, points: list[tuple[float, float]]) -> bool:
    """Whether a point is inside a closed outline: an odd number of its edges lie to one side."""
    found = False
    for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            found = not found
    return found


def main() -> None:
    grid = json.loads(PIXELS.read_text())
    cols, rows = grid["cols"], grid["rows"]
    numbers = [float(n) for n in OUTLINE.split()]
    points = list(zip(numbers[0::2], numbers[1::2]))
    lines = []
    for row in range(rows):
        y = GRID[1] + (row + 0.5) * CELL - REGION[1]
        lines.append("".join("1" if inside(GRID[0] + (col + 0.5) * CELL - REGION[0], y, points) else "0" for col in range(cols)))
    body = ",\n".join(f'  "{line}"' for line in lines)
    OUT.write_text(f'{{\n "cols": {cols},\n "rows": {rows},\n "grid": [\n{body}\n ]\n}}\n')
    print(f"{OUT.relative_to(ROOT)}: {sum(line.count('1') for line in lines)} of {cols * rows} cells inside")


if __name__ == "__main__":
    main()
