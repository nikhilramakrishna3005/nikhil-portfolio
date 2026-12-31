#!/usr/bin/env python3
"""
Completes NRK Angular, the display font, and writes it to app/fonts/ as WOFF2 and WOFF.

The original, assets-src/reference/blanka/NRK-Angular.ttf, has only A to Z, a space, a hyphen and a
full stop. This adds the digits, the punctuation, the signs and the arrows the site sets in it, and
kerning for the pairs that need it. The letters themselves are not touched.

Everything added is drawn the way the letters are: on 1250 units to the em with capitals 1000 tall,
stems 190 wide and bars 180 thick, diagonals about 190 across, bowls that are arcs of circles, and
ends cut square or at 45 degrees. A shape is put together from rectangles, polygons and rings, and
their overlaps are removed, so every outline is clean.

    .venv/bin/python scripts/build_font.py            writes the fonts, the list of characters and the sheet
    .venv/bin/python scripts/build_font.py --check    fails if the fonts on disk are not what this would write

Needs fonttools, brotli and skia-pathops (scripts/requirements.txt). The sheet, a picture of every
character, is written to scripts/previews/, which is not committed.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import sys
from pathlib import Path as File

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable
from pathops import Path, PathOp, op, simplify

ROOT = File(__file__).resolve().parent.parent
SOURCE = ROOT / "assets-src" / "reference" / "blanka" / "NRK-Angular.ttf"
OUT = ROOT / "app" / "fonts"
NAME = "NRKAngular"
# What the font can set, for lib/fonts to check the site's display text against.
COVERAGE = ROOT / "lib" / "fonts" / "angular.json"
SHEET = ROOT / "scripts" / "previews" / "nrk-angular-sheet.png"

# The letters' own measures.
CAP = 1000
STEM = 190
BAR = 180
SIDE = 50
# A ring's thickness, between a stem's and a bar's, and the thinner stroke of the hyphen, which the signs take.
BOWL = 185
THIN = 150
# Every digit but 1 takes the same room, so a column of them lines up.
FIGURE = 840

FAR = 6000


# Shapes. Each is a pathops Path, and they are joined, cut and cut out of each other.


def poly(*points: tuple[float, float]) -> Path:
    path = Path()
    pen = path.getPen()
    pen.moveTo(points[0])
    for point in points[1:]:
        pen.lineTo(point)
    pen.closePath()
    return path


def rect(x0: float, y0: float, x1: float, y1: float) -> Path:
    return poly((x0, y0), (x0, y1), (x1, y1), (x1, y0))


def disc(cx: float, cy: float, r: float) -> Path:
    """A circle as sixteen quadratic arcs, the way the letters draw theirs."""
    steps = 16
    out = r / math.cos(math.pi / steps)
    path = Path()
    pen = path.getPen()
    pen.moveTo((cx + r, cy))
    for k in range(steps):
        mid = (k + 0.5) * 2 * math.pi / steps
        end = (k + 1) * 2 * math.pi / steps
        pen.qCurveTo((cx + out * math.cos(mid), cy + out * math.sin(mid)), (cx + r * math.cos(end), cy + r * math.sin(end)))
    pen.closePath()
    return path


def add(*paths: Path) -> Path:
    total = paths[0]
    for path in paths[1:]:
        total = op(total, path, PathOp.UNION, fix_winding=True, keep_starting_points=False)
    return total


def cut(path: Path, *holes: Path) -> Path:
    for hole in holes:
        path = op(path, hole, PathOp.DIFFERENCE, fix_winding=True, keep_starting_points=False)
    return path


def both(path: Path, *others: Path) -> Path:
    for other in others:
        path = op(path, other, PathOp.INTERSECTION, fix_winding=True, keep_starting_points=False)
    return path


def ring(cx: float, cy: float, outer: float, inner: float) -> Path:
    return cut(disc(cx, cy, outer), disc(cx, cy, inner))


def at(cx: float, cy: float, r: float, degrees: float) -> tuple[float, float]:
    a = math.radians(degrees)
    return (cx + r * math.cos(a), cy + r * math.sin(a))


def wedge(cx: float, cy: float, start: float, end: float) -> Path:
    """Everything between two directions from a centre, counter-clockwise from start to end, in degrees."""
    points = [(cx, cy)]
    steps = max(1, math.ceil((end - start) / 30))
    for k in range(steps + 1):
        points.append(at(cx, cy, FAR, start + (end - start) * k / steps))
    return poly(*points)


def arc(cx: float, cy: float, outer: float, inner: float, start: float, end: float) -> Path:
    """Part of a ring, counter-clockwise from start to end, cut square across at both ends."""
    return both(ring(cx, cy, outer, inner), wedge(cx, cy, start, end))


def half(point: tuple[float, float], normal: tuple[float, float]) -> Path:
    """Every point on the side of a line that its normal points to."""
    nx, ny = normal
    length = math.hypot(nx, ny)
    nx, ny = nx / length, ny / length
    tx, ty = -ny, nx
    px, py = point
    return poly(
        (px - tx * FAR, py - ty * FAR),
        (px + tx * FAR, py + ty * FAR),
        (px + tx * FAR + nx * FAR, py + ty * FAR + ny * FAR),
        (px - tx * FAR + nx * FAR, py - ty * FAR + ny * FAR),
    )


def stroke(a: tuple[float, float], b: tuple[float, float], width: float) -> Path:
    """A straight stroke from a to b, cut square across at both ends."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    nx, ny = -dy / length * width / 2, dx / length * width / 2
    return poly((a[0] + nx, a[1] + ny), (b[0] + nx, b[1] + ny), (b[0] - nx, b[1] - ny), (a[0] - nx, a[1] - ny))


def moved(path: Path, dx: float = 0, dy: float = 0) -> Path:
    out = Path()
    path.draw(TransformPen(out.getPen(), (1, 0, 0, 1, dx, dy)))
    return out


def turned(path: Path, cx: float, cy: float) -> Path:
    """Half a turn about a point."""
    out = Path()
    path.draw(TransformPen(out.getPen(), (-1, 0, 0, -1, 2 * cx, 2 * cy)))
    return out


def tangent_from(point: tuple[float, float], centre: tuple[float, float], r: float, side: int) -> float:
    """
    The direction, in degrees from the centre, of the point where a line from `point` touches a
    circle. `side` is 1 for the touch that lies counter-clockwise of the line to the centre as seen
    from the point, and -1 for the other.
    """
    dx, dy = centre[0] - point[0], centre[1] - point[1]
    to_centre = math.atan2(dy, dx)
    spread = math.asin(r / math.hypot(dx, dy))
    line = to_centre + side * spread
    # The radius to the touch is square to the line, on the side the line was turned to.
    return math.degrees(line + side * math.pi / 2) % 360


def crossing(c1: tuple[float, float], r1: float, c2: tuple[float, float], r2: float, side: int) -> tuple[float, float]:
    """
    A line that touches two circles and passes between them. Returns where it touches each, in
    degrees from that circle's centre. `side` picks one of the two such lines.
    """
    dx, dy = c2[0] - c1[0], c2[1] - c1[1]
    between = math.atan2(dy, dx)
    lean = math.acos((r1 + r2) / math.hypot(dx, dy))
    a1 = between + side * lean
    return math.degrees(a1) % 360, (math.degrees(a1) + 180) % 360


def hook(cx: float, cy: float, outer: float, inner: float, start: float, end: float, tip: str, normal: tuple[float, float]) -> Path:
    """
    Part of a ring, counter-clockwise from start to end, with one end cut at 45 degrees as the ends
    of C, G and J are, not square across. `tip` says which end, and `normal` points from the cut
    into the stroke.
    """
    angle = start if tip == "start" else end
    whole = arc(cx, cy, outer, inner, start - (60 if tip == "start" else 0), end + (60 if tip == "end" else 0))
    off = both(wedge(cx, cy, angle - 70, angle + 70), half(at(cx, cy, outer, angle), (-normal[0], -normal[1])))
    return cut(whole, off)


# The glyphs. Each is drawn with its left edge at 0 and given its room afterwards.


def zero() -> Path:
    """Straight sides and round ends, so it is not taken for the O, which is a circle."""
    w = 700
    r = w / 2
    inner = r - STEM
    outside = add(disc(r, CAP - r, r), disc(r, r, r), rect(0, r, w, CAP - r))
    inside = add(disc(r, CAP - BAR - inner, inner), disc(r, BAR + inner, inner), rect(STEM, BAR + inner, w - STEM, CAP - BAR - inner))
    return cut(outside, inside)


def one() -> Path:
    flag = 240
    rise = 210
    # The flag is as thick as a diagonal, measured across it.
    drop = STEM / math.cos(math.atan2(rise, flag))
    return poly(
        (0, CAP - rise - drop),
        (0, CAP - rise),
        (flag, CAP),
        (flag + STEM, CAP),
        (flag + STEM, 0),
        (flag, 0),
        (flag, CAP - drop),
    )


def two() -> Path:
    w = 700
    outer = 335
    inner = outer - BOWL
    cx, cy = w - outer, CAP - outer
    # The diagonal leaves the bowl along the line from the foot's corner that touches its inside.
    touch = tangent_from((0, BAR), (cx, cy), inner, -1)
    p_in, p_out = at(cx, cy, inner, touch), at(cx, cy, outer, touch)
    run = (p_in[0], p_in[1] - BAR)
    foot = (p_out[0] - p_out[1] * run[0] / run[1], 0)
    diagonal = poly((0, BAR), p_in, p_out, foot, (0, 0))
    bowl = hook(cx, cy, outer, inner, touch - 360, 150, "end", (1, 1))
    return add(bowl, diagonal, rect(0, 0, w, BAR))


def three() -> Path:
    w = 680
    lower = 312.5
    # The two bowls share the bar at the waist: the lower ring's top is the upper ring's foot.
    upper = (CAP - 2 * lower + BOWL) / 2
    cx_low, cy_low = w - lower, lower
    cx_up, cy_up = w - 25 - upper, CAP - upper
    top = hook(cx_up, cy_up, upper, upper - BOWL, -90, 148, "end", (1, 1))
    foot = hook(cx_low, cy_low, lower, lower - BOWL, -148, 90, "start", (1, -1))
    waist = rect(min(cx_low, cx_up) - 95, 2 * lower - BOWL, max(cx_low, cx_up), 2 * lower)
    return add(top, foot, waist)


def four() -> Path:
    stem_x = 470
    bar_top = 430
    w = stem_x + STEM + 60
    lean = math.atan2(CAP - bar_top, stem_x)
    across = STEM / math.sin(lean)
    diagonal = poly((0, bar_top), (stem_x, CAP), (stem_x + across, CAP), (across, bar_top))
    upright = both(add(diagonal, rect(stem_x, 0, stem_x + STEM, CAP)), rect(0, 0, stem_x + STEM, CAP))
    return add(upright, rect(0, bar_top - BAR, w, bar_top))


def five() -> Path:
    w = 680
    outer = 320
    inner = outer - BOWL
    cx, cy = w - outer, outer
    left = 30
    bowl = hook(cx, cy, outer, inner, -146, 90, "start", (1, -1))
    return add(
        rect(left, CAP - BAR, w - 30, CAP),
        rect(left, cy + inner, left + STEM, CAP),
        rect(left, cy + inner, cx, cy + outer),
        bowl,
    )


def six() -> Path:
    outer = 330
    inner = outer - STEM
    cx = cy = outer
    touch = 152
    lean = math.radians(touch - 90)
    p_out, p_in = at(cx, cy, outer, touch), at(cx, cy, inner, touch)
    top_out = (p_out[0] + (CAP - p_out[1]) / math.tan(lean), CAP)
    top_in = (p_in[0] + (CAP - p_in[1]) / math.tan(lean), CAP)
    return add(ring(cx, cy, outer, inner), poly(p_out, top_out, top_in, p_in))


def nine() -> Path:
    return turned(six(), 330, CAP / 2)


def seven() -> Path:
    w = 680
    foot = 400
    across = STEM / math.cos(math.atan2(w - foot, CAP))
    return add(rect(0, CAP - BAR, w, CAP), poly((w, CAP), (foot, 0), (foot - across, 0), (w - across, CAP)))


def eight() -> Path:
    lower = 312.5
    upper = (CAP - 2 * lower + BOWL) / 2
    return add(ring(lower, lower, lower, lower - BOWL), ring(lower, CAP - upper, upper, upper - BOWL))


DOT = 180


def comma(base: float = 0) -> Path:
    return poly((20, base + DOT), (200, base + DOT), (200, base), (110, base - 150), (0, base - 150), (80, base), (20, base))


def quote_right() -> Path:
    return comma(CAP - DOT)


def quote_left() -> Path:
    return turned(quote_right(), 100, CAP - (DOT + 150) / 2)


def pair(shape: Path, step: float) -> Path:
    return add(shape, moved(shape, step))


def quote_straight() -> Path:
    return poly((0, CAP), (DOT, CAP), (DOT - 30, CAP - 350), (30, CAP - 350))


def slash() -> Path:
    return poly((0, 0), (200, 0), (600, CAP), (400, CAP))


def question() -> Path:
    outer = 305
    inner = outer - BOWL
    cx, cy = outer, CAP - outer
    bowl = hook(cx, cy, outer, inner, -90, 150, "end", (1, 1))
    # The stem hangs from the middle of the bowl's foot, and the dot stands under it.
    stem_x = cx - STEM / 2
    return add(bowl, rect(stem_x, 300, stem_x + STEM, cy - inner), rect(stem_x, 0, stem_x + STEM, DOT))


def exclam() -> Path:
    return add(rect(0, 330, STEM, CAP), rect(0, 0, STEM, DOT))


COLON = 520


def colon() -> Path:
    return add(rect(0, 0, DOT, DOT), rect(0, COLON, DOT, COLON + DOT))


def semicolon() -> Path:
    return add(comma(), rect(20, COLON, 200, COLON + DOT))


def ampersand() -> Path:
    """
    One stroke, 170 thick: up from the right foot, over the upper loop, down across itself, round
    the lower bowl and out to the arm on the right.
    """
    t = 170
    up_c, up_r = (325, CAP - 235), 235 - t / 2
    low_c, low_r = (330, 300), 300 - t / 2
    foot = (745, 0)
    arm = (715, 530)

    def band(c: tuple[float, float], r: float, start: float, end: float) -> Path:
        return arc(c[0], c[1], r + t / 2, r - t / 2, start, end)

    def beyond(a: tuple[float, float], b: tuple[float, float], more: float) -> tuple[float, float]:
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        return (b[0] + (b[0] - a[0]) / length * more, b[1] + (b[1] - a[1]) / length * more)

    # The leg touches the upper loop low on its left. The loop is left low on its right, along the
    # line that crosses over to the bowl's left, and the bowl is left low on its right, toward the arm.
    leg = tangent_from(foot, up_c, up_r, 1)
    leave, meet = crossing(up_c, up_r, low_c, low_r, 1)
    out = tangent_from(arm, low_c, low_r, 1)
    leave -= 360 if leave > leg else 0
    out += 360 if out < meet else 0
    leg_top, out_at = at(*up_c, up_r, leg), at(*low_c, low_r, out)
    return add(
        band(up_c, up_r, leave, leg),
        band(low_c, low_r, meet, out),
        both(stroke(leg_top, beyond(leg_top, foot, 200), t), half((0, 0), (0, 1))),
        stroke(at(*up_c, up_r, leave), at(*low_c, low_r, meet), t),
        both(stroke(out_at, beyond(out_at, arm, 200), t), half(arm, (0, -1))),
    )


def plus() -> Path:
    w = 560
    mid = 485
    return add(rect(0, mid - THIN / 2, w, mid + THIN / 2), rect(w / 2 - THIN / 2, mid - w / 2, w / 2 + THIN / 2, mid + w / 2))


def percent() -> Path:
    outer, inner = 180, 72
    w = 940
    lean = 270
    across = THIN / math.cos(math.atan2(lean, CAP))
    middle = w / 2
    bar = poly(
        (middle - lean / 2 - across / 2, 0),
        (middle - lean / 2 + across / 2, 0),
        (middle + lean / 2 + across / 2, CAP),
        (middle + lean / 2 - across / 2, CAP),
    )
    return add(ring(outer, CAP - outer, outer, inner), ring(w - outer, outer, outer, inner), bar)


def at_sign() -> Path:
    t = 125
    c = (520, 480)
    outer = 520
    bowl_outer = 235
    bowl_x = c[0] - 15
    foot = c[1] - bowl_outer
    # The outside turns from the tail up over the top, down the left and along the foot, and stops short of the tail.
    around = cut(ring(c[0], c[1], outer, outer - t), both(wedge(c[0], c[1], -64, 0), half((0, foot), (0, -1))))
    stem_x = bowl_x + bowl_outer - t
    reach = c[0] + math.sqrt((outer - t / 2) ** 2 - (foot - c[1]) ** 2)
    return add(
        around,
        ring(bowl_x, c[1], bowl_outer, bowl_outer - t),
        rect(stem_x, foot, stem_x + t, c[1] + bowl_outer),
        rect(stem_x, foot, reach, foot + t),
    )


def paren_left() -> Path:
    """An arc that runs a little past the capitals above and below, cut level at both ends."""
    t = 160
    low, high = -90, CAP + 40
    depth = 160
    reach = (high - low) / 2
    r = (reach**2 + depth**2) / (2 * depth)
    return both(ring(r, (low + high) / 2, r, r - t), rect(0, low, r, high))


def paren_right() -> Path:
    shape = paren_left()
    left, _, right, _ = shape.bounds
    out = Path()
    shape.draw(TransformPen(out.getPen(), (-1, 0, 0, 1, left + right, 0)))
    return out


def number_sign() -> Path:
    t = 140
    lean = 110
    w = 760

    def post(x: float) -> Path:
        return poly((x, 0), (x + t, 0), (x + t + lean, CAP), (x + lean, CAP))

    return add(post(110), post(400), rect(0, 600, w, 600 + t), rect(0, 260, w, 260 + t))


def middle_dot() -> Path:
    return rect(0, 485 - DOT / 2, DOT, 485 + DOT / 2)


def dash(length: float) -> Path:
    return rect(0, 410, length, 560)


def approx() -> Path:
    t = 130

    def wave(mid: float) -> Path:
        line = [(0, mid - 55), (190, mid + 60), (470, mid - 60), (660, mid + 55)]
        return poly(*[(x, y + t / 2) for x, y in line], *[(x, y - t / 2) for x, y in reversed(line)])

    return add(wave(650), wave(330))


def tilde() -> Path:
    """One of the two waves of the sign above, at the height of the hyphen."""
    t = 130
    line = [(0, 430), (190, 545), (470, 425), (660, 540)]
    return poly(*[(x, y + t / 2) for x, y in line], *[(x, y - t / 2) for x, y in reversed(line)])


ARROW = 150


def arrow_right() -> Path:
    mid = 485
    tip = 950
    reach = 350
    step = ARROW / math.sqrt(2)
    head = poly(
        (tip - reach, mid + reach),
        (tip, mid),
        (tip - reach, mid - reach),
        (tip - reach - step, mid - reach + step),
        (tip - 2 * step, mid),
        (tip - reach - step, mid + reach - step),
    )
    return add(head, rect(0, mid - ARROW / 2, tip - step, mid + ARROW / 2))


def arrow_down() -> Path:
    shape = arrow_right()
    out = Path()
    # A quarter turn clockwise, then set so its point stands on the baseline.
    shape.draw(TransformPen(out.getPen(), (0, -1, 1, 0, -135, 950)))
    return out


def arrow_up_right() -> Path:
    low, high = 110, 860
    step = ARROW / math.sqrt(2) / 2
    shaft = poly((low, low + 2 * step), (low + 2 * step, low), (high - step, high - 3 * step), (high - 3 * step, high - step))
    corner = add(rect(high - 560, high - ARROW, high, high), rect(high - ARROW, high - 560, high, high))
    return moved(add(shaft, corner), -low, 0)


# name, Unicode values, shape, and its advance if it is not its width and 50 on each side.
GLYPHS: list[tuple[str, list[int], object, int | None]] = [
    ("zero", [0x30], zero, FIGURE),
    ("one", [0x31], one, None),
    ("two", [0x32], two, FIGURE),
    ("three", [0x33], three, FIGURE),
    ("four", [0x34], four, FIGURE),
    ("five", [0x35], five, FIGURE),
    ("six", [0x36], six, FIGURE),
    ("seven", [0x37], seven, FIGURE),
    ("eight", [0x38], eight, FIGURE),
    ("nine", [0x39], nine, FIGURE),
    ("comma", [0x2C], comma, None),
    ("quotesingle", [0x27], quote_straight, None),
    ("quotedbl", [0x22], lambda: pair(quote_straight(), 270), None),
    ("quoteleft", [0x2018], quote_left, None),
    ("quoteright", [0x2019], quote_right, None),
    ("quotedblleft", [0x201C], lambda: pair(quote_left(), 290), None),
    ("quotedblright", [0x201D], lambda: pair(quote_right(), 290), None),
    ("slash", [0x2F], slash, None),
    ("question", [0x3F], question, None),
    ("exclam", [0x21], exclam, None),
    ("colon", [0x3A], colon, None),
    ("semicolon", [0x3B], semicolon, None),
    ("ampersand", [0x26], ampersand, None),
    ("plus", [0x2B], plus, None),
    ("percent", [0x25], percent, None),
    ("at", [0x40], at_sign, None),
    ("parenleft", [0x28], paren_left, None),
    ("parenright", [0x29], paren_right, None),
    ("numbersign", [0x23], number_sign, None),
    ("periodcentered", [0xB7], middle_dot, None),
    ("endash", [0x2013], lambda: dash(620), None),
    ("emdash", [0x2014], lambda: dash(1000), None),
    ("approxequal", [0x2248], approx, None),
    ("asciitilde", [0x7E], tilde, None),
    ("arrowright", [0x2192], arrow_right, None),
    ("arrowupright", [0x2197], arrow_up_right, None),
    ("arrowdown", [0x2193], arrow_down, None),
]

# Characters that are set with a glyph the font has already: a space that does not break, and the other hyphens.
SAME = {0xA0: "space", 0x2010: "hyphen", 0x2011: "hyphen"}

# Kerning, in units, by the shape of each side. A pair is tightened only where the two leave a hole between them.
LEFT = {
    "A": ["A"],
    "T": ["T"],
    "V": ["V", "W"],
    "Y": ["Y"],
    "L": ["L"],
    "F": ["F"],
    "P": ["P"],
    "K": ["K", "X"],
    "R": ["R"],
    "O": ["O", "D", "Q"],
    "seven": ["seven"],
    "low": ["period", "comma"],
    "high": ["quoteright", "quotedblright", "quotesingle", "quotedbl"],
    "dash": ["hyphen", "endash", "emdash"],
}
RIGHT = {
    "A": ["A"],
    "T": ["T"],
    "V": ["V", "W"],
    "Y": ["Y"],
    "J": ["J"],
    "O": ["O", "C", "G", "Q"],
    "low": ["period", "comma"],
    "high": ["quoteright", "quotedblright", "quoteleft", "quotedblleft", "quotesingle", "quotedbl"],
    "dash": ["hyphen", "endash", "emdash"],
    "four": ["four"],
}
PAIRS: dict[tuple[str, str], int] = {
    ("A", "T"): -150, ("A", "V"): -170, ("A", "Y"): -170, ("A", "O"): -50, ("A", "high"): -160,
    ("T", "A"): -150, ("T", "J"): -150, ("T", "O"): -40, ("T", "low"): -150, ("T", "dash"): -130, ("T", "four"): -90,
    ("V", "A"): -170, ("V", "J"): -130, ("V", "O"): -50, ("V", "low"): -150, ("V", "dash"): -70, ("V", "four"): -80,
    ("Y", "A"): -170, ("Y", "J"): -170, ("Y", "O"): -70, ("Y", "low"): -170, ("Y", "dash"): -130, ("Y", "four"): -110,
    ("L", "T"): -160, ("L", "V"): -160, ("L", "Y"): -170, ("L", "O"): -40, ("L", "high"): -200, ("L", "dash"): -110,
    ("F", "A"): -110, ("F", "J"): -150, ("F", "low"): -150,
    ("P", "A"): -110, ("P", "J"): -130, ("P", "low"): -150,
    ("K", "O"): -50, ("K", "dash"): -70,
    ("R", "T"): -30, ("R", "V"): -40, ("R", "Y"): -50,
    ("O", "A"): -50, ("O", "T"): -40, ("O", "V"): -50, ("O", "Y"): -70,
    ("seven", "low"): -140, ("seven", "A"): -120, ("seven", "four"): -70,
    ("low", "high"): -90, ("low", "T"): -110, ("low", "V"): -110, ("low", "Y"): -120,
    ("high", "A"): -160, ("high", "J"): -130,
    ("dash", "T"): -130, ("dash", "V"): -70, ("dash", "Y"): -130, ("dash", "A"): -50,
}


def outline(path: Path) -> list[tuple[str, tuple]]:
    """A shape's outline with its overlaps gone, the outside turning clockwise as TrueType has it, on whole units."""
    clean = simplify(path, fix_winding=True, keep_starting_points=False, clockwise=True)
    pen = RecordingPen()
    clean.draw(pen)
    out: list[tuple[str, tuple]] = []
    last = None
    for name, points in pen.value:
        # A contour made of curves alone ends on None: its last point is implied, as TrueType allows.
        points = tuple(None if point is None else (round(point[0]), round(point[1])) for point in points)
        if name == "lineTo" and points[0] == last:
            continue
        if points:
            last = points[-1]
        out.append((name, points))
    return out


def build() -> tuple[TTFont, list[str]]:
    font = TTFont(SOURCE)
    glyf, hmtx = font["glyf"], font["hmtx"]
    added: list[str] = []
    for name, codes, shape, advance in GLYPHS:
        path = shape()
        left, _, right, _ = path.bounds
        width = right - left
        room = advance if advance is not None else round(width) + 2 * SIDE
        bearing = round((room - width) / 2)
        pen = TTGlyphPen(None)
        for step, points in outline(moved(path, bearing - left)):
            getattr(pen, step)(*points)
        glyf[name] = pen.glyph()
        glyf[name].recalcBounds(glyf)
        hmtx[name] = (room, glyf[name].xMin)
        added.append(name)
        for table in font["cmap"].tables:
            for code in codes:
                table.cmap[code] = name
    for table in font["cmap"].tables:
        for code, name in SAME.items():
            table.cmap[code] = name
    # Adding to the glyphs added to the font's order too.
    font["maxp"].numGlyphs = len(font.getGlyphOrder())

    lines = ["languagesystem DFLT dflt;", "languagesystem latn dflt;"]
    for name, members in LEFT.items():
        lines.append(f"@L_{name} = [{' '.join(members)}];")
    for name, members in RIGHT.items():
        lines.append(f"@R_{name} = [{' '.join(members)}];")
    lines.append("feature kern {")
    for (left_class, right_class), value in PAIRS.items():
        lines.append(f"  pos @L_{left_class} @R_{right_class} {value};")
    lines.append("} kern;")
    addOpenTypeFeaturesFromString(font, "\n".join(lines))

    # No glyph has hints, so Windows is asked to smooth every size both ways.
    gasp = newTable("gasp")
    gasp.version = 1
    gasp.gaspRange = {0xFFFF: 0x000A}
    font["gasp"] = gasp
    font["OS/2"].fsSelection = 0x40

    # The widest advance and the bounds have changed, and so has what the font covers.
    font["hhea"].advanceWidthMax = max(advance for advance, _ in hmtx.metrics.values())
    widths = [advance for advance, _ in hmtx.metrics.values() if advance > 0]
    font["OS/2"].xAvgCharWidth = round(sum(widths) / len(widths))
    font["OS/2"].recalcUnicodeRanges(font)
    codes = sorted(font.getBestCmap())
    font["OS/2"].usFirstCharIndex = min(codes)
    font["OS/2"].usLastCharIndex = min(max(codes), 0xFFFF)
    # The files are made the same each time, so --check can compare them.
    font["head"].modified = font["head"].created
    font.recalcTimestamp = False
    return font, added


def packed(font: TTFont, flavor: str) -> bytes:
    font.flavor = flavor
    out = io.BytesIO()
    font.save(out, reorderTables=True)
    return out.getvalue()


def coverage(font: TTFont) -> str:
    """Every character the font can set but the lower-case letters, which are set as capitals."""
    codes = [code for code in sorted(font.getBestCmap()) if not 0x61 <= code <= 0x7A]
    return json.dumps({"family": "NRK Angular", "characters": "".join(chr(code) for code in codes)}, ensure_ascii=False, indent=2) + "\n"


def kerning() -> dict[tuple[str, str], int]:
    """Every kerned pair of glyphs, by name."""
    pairs: dict[tuple[str, str], int] = {}
    for (left, right), value in PAIRS.items():
        for first in LEFT[left]:
            for second in RIGHT[right]:
                pairs[(first, second)] = value
    return pairs


def sheet(font: TTFont, added: list[str], target: File) -> None:
    """A picture of every character on its baseline and cap height, the new ones in gold, and lines set with the kerning."""
    from PIL import Image, ImageDraw, ImageFont

    font.flavor = None
    raw = io.BytesIO()
    font.save(raw)
    cmap, hmtx, pairs = font.getBestCmap(), font["hmtx"], kerning()
    em = font["head"].unitsPerEm
    rise = font["hhea"].ascent / em

    def face(size: float) -> ImageFont.FreeTypeFont:
        return ImageFont.truetype(io.BytesIO(raw.getvalue()), round(size))

    def measure(text: str) -> float:
        """A line's width in ems, kerned."""
        total, before = 0, None
        for char in text:
            glyph = cmap[ord(char)]
            total += hmtx[glyph][0] + pairs.get((before, glyph), 0)
            before = glyph
        return total / em

    def write(draw: ImageDraw.ImageDraw, x: float, baseline: float, text: str, size: float, fill: tuple[int, int, int]) -> None:
        """Pillow has no kerning without Raqm, so each character is placed here."""
        font_face, before = face(size), None
        for char in text:
            glyph = cmap[ord(char)]
            x += pairs.get((before, glyph), 0) / em * size
            draw.text((x, baseline - rise * size), char, font=font_face, fill=fill)
            x += hmtx[glyph][0] / em * size
            before = glyph

    by_glyph: dict[str, int] = {}
    for code, name in sorted(cmap.items()):
        if 0x61 <= code <= 0x7A or code in SAME:
            continue
        by_glyph.setdefault(name, code)
    names = [name for name in font.getGlyphOrder() if name in by_glyph]
    cells = sorted(n for n in names if len(n) == 1) + [n for n in names if len(n) != 1 and n not in added] + added

    ground, ink, dim, gold, line, faint = (10, 6, 7), (243, 236, 232), (173, 156, 153), (233, 195, 123), (58, 36, 39), (38, 24, 27)
    cols, cell_w, cell_h, pad, head, size = 11, 168, 196, 48, 170, 100
    rows = math.ceil(len(cells) / cols)
    proof = [
        "NIKHIL RAMA KRISHNA",
        "I BUILD FULL-STACK APPS THAT STAY CORRECT WHEN EVERYONE CLICKS AT ONCE.",
        "01 / EXPERTISE    02 / FEATURED PROJECT    06 / CONTACT",
        "WHAT I DO    FAIRSHOT    MORE WORK    LET’S TALK.",
        "MERCEDES-BENZ R&D    15–20    32+    27.7%    +47.3%    5 → 157 S",
        "0123456789    (2021–2024)    #1    A@B    WHO? YES!    ONE; TWO: THREE",
        "AVATAR  LTA  TAY  VA  Y.  T.  P.  F,  “STAY”  ‘A’  \"B\"  7.4  ≈50%  A — B · C  ↗ ↓",
    ]
    width = pad * 2 + cols * cell_w
    proof_size = min(76, min((width - 2 * pad) / measure(text) for text in proof))
    height = head + rows * cell_h + 90 + round(len(proof) * proof_size * 1.5) + pad
    image = Image.new("RGB", (width, height), ground)
    draw = ImageDraw.Draw(image)
    try:
        label = ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", 16)
        note = ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", 21)
    except OSError:
        label = note = ImageFont.load_default()
    write(draw, pad, 86, "NRK ANGULAR", 56, ink)
    draw.text((pad, 112), f"{len(cells)} characters. Gold: the {len(added)} added. White: the original's letters, space, hyphen and full stop.", font=note, fill=dim)
    draw.text((pad, 140), "Each stands on its baseline, under the line of the capitals' height. The lines below are set with the kerning.", font=note, fill=dim)
    for index, name in enumerate(cells):
        x = pad + (index % cols) * cell_w
        y = head + (index // cols) * cell_h
        draw.rectangle((x + 4, y + 4, x + cell_w - 4, y + cell_h - 4), outline=line)
        base = y + 132
        draw.line((x + 5, base, x + cell_w - 5, base), fill=line)
        draw.line((x + 5, base - size * CAP / em, x + cell_w - 5, base - size * CAP / em), fill=faint)
        char = chr(by_glyph[name])
        write(draw, x + (cell_w - hmtx[name][0] / em * size) / 2, base, char, size, gold if name in added else ink)
        draw.text((x + 14, y + cell_h - 32), f"U+{by_glyph[name]:04X}", font=label, fill=dim)
    y = head + rows * cell_h + 60
    for text in proof:
        y += proof_size * 1.5
        write(draw, pad, y, text, proof_size, ink)
    target.parent.mkdir(parents=True, exist_ok=True)
    image.save(target)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument("--check", action="store_true", help="compare with the files on disk and write nothing")
    parser.add_argument("--sheet", type=File, default=SHEET, help="where the picture of every character goes")
    args = parser.parse_args()

    font, added = build()
    files = {
        OUT / f"{NAME}.woff2": packed(font, "woff2"),
        OUT / f"{NAME}.woff": packed(font, "woff"),
        COVERAGE: coverage(font).encode(),
    }
    if args.check:
        stale = [str(path.relative_to(ROOT)) for path, data in files.items() if not path.exists() or path.read_bytes() != data]
        if stale:
            print("Not what this script writes: " + ", ".join(stale))
            return 1
        print("The fonts are up to date.")
        return 0
    for path, data in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        print(f"{path.relative_to(ROOT)}  {len(data)} bytes")
    sheet(font, added, args.sheet)
    print(f"{args.sheet}  {len(font.getGlyphOrder())} glyphs, {len(added)} added")
    return 0


if __name__ == "__main__":
    sys.exit(main())
