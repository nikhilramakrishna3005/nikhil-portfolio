#!/usr/bin/env python3
"""Read the lettering of his role off its drawing, onto a grid.

    npm run role            (which is python3 scripts/build_role.py)
    npm run role -- --check     says whether the file is what the drawing gives, and writes nothing

What it reads:
    assets-src/reference/bold-pixel/Pixel-Role.svg     the approved lettering. Never written to.

What it writes:
    lib/portrait/role-pixels.json     the words it says, the grid's size, and for each cell 1 where
                                      the drawing has a square

The drawing is one path of small squares, each 2.48 across, on a pitch of 3: bold letters in the
display face's angular cut. Each square is one cell here. Nothing is redrawn, moved or left out:
a square that is not on the pitch, or lies on another, stops the script.

Only where the squares are is kept. Their size in a cell, their colour and how they are laid on
the screen are the page's own, as for the portrait: lib/portrait/role.ts says how.

Nothing here needs more than Python itself.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets-src" / "reference" / "bold-pixel" / "Pixel-Role.svg"
OUT = ROOT / "lib" / "portrait" / "role-pixels.json"

# From one square of the drawing to the next, in its own units.
PITCH = 3

NUMBER = r"(-?\d+(?:\.\d+)?)"
# One square as the drawing writes it: to its corner, across, down, back, closed.
SQUARE = re.compile(rf"M{NUMBER} {NUMBER}h{NUMBER}v{NUMBER}h{NUMBER}Z")


def whole(length: float, what: str) -> int:
    """A length of the drawing in cells, which it has to be a whole number of."""
    cells = length / PITCH
    if cells != int(cells):
        raise SystemExit(f"{what} is {length}, which is not on the pitch of {PITCH}")
    return int(cells)


def read() -> tuple[str, int, int, list[str]]:
    """The words the drawing says, its size in cells, and its rows."""
    svg = SOURCE.read_text(encoding="utf-8")
    box = re.search(r'viewBox="([^"]+)"', svg)
    label = re.search(r'aria-label="([^"]+)"', svg)
    paths = re.findall(r'<path[^>]*\sd="([^"]+)"', svg)
    if not box or not label or len(paths) != 1:
        raise SystemExit("The drawing should be one path, with a viewBox and a label")
    left, top, width, height = (float(n) for n in box.group(1).split())
    if left or top:
        raise SystemExit("The drawing should start at 0 0")
    cols, rows = whole(width, "The drawing's width"), whole(height, "The drawing's height")

    squares = SQUARE.findall(paths[0])
    if SQUARE.sub("", paths[0]).strip():
        raise SystemExit("The path has something in it that is not a square")
    grid = [["0"] * cols for _ in range(rows)]
    for x, y, across, down, back in squares:
        if not (float(across) == float(down) == -float(back)) or not 0 < float(across) <= PITCH:
            raise SystemExit(f"The square at {x} {y} is not a square within its cell")
        col, row = whole(float(x), "A square's left"), whole(float(y), "A square's top")
        if not (0 <= col < cols and 0 <= row < rows):
            raise SystemExit(f"The square at {x} {y} is outside the drawing")
        if grid[row][col] == "1":
            raise SystemExit(f"Two squares lie on the cell at {x} {y}")
        grid[row][col] = "1"
    return label.group(1), cols, rows, ["".join(line) for line in grid]


def written(label: str, cols: int, rows: int, lines: list[str]) -> str:
    """The file, as it is kept: one row of the grid to a line."""
    body = ",\n".join(f'  "{line}"' for line in lines)
    return f'{{\n "label": "{label}",\n "cols": {cols},\n "rows": {rows},\n "grid": [\n{body}\n ]\n}}\n'


def main() -> None:
    label, cols, rows, lines = read()
    text = written(label, cols, rows, lines)
    count = sum(line.count("1") for line in lines)
    if "--check" in sys.argv[1:]:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit(f"{OUT.relative_to(ROOT)} is not what the drawing gives. Run: npm run role")
        print(f"{OUT.relative_to(ROOT)} is up to date: {count} squares on {cols} by {rows}")
        return
    OUT.write_text(text, encoding="utf-8")
    print(f'{OUT.relative_to(ROOT)}: "{label}", {count} squares on {cols} by {rows}')


if __name__ == "__main__":
    main()
