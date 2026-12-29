#!/usr/bin/env python3
"""Turn the photo of him at his desk into particle data for the WebGL field.

Run it from the project root with the virtual environment:

    python3 -m venv .venv
    .venv/bin/pip install -r scripts/requirements.txt
    .venv/bin/python scripts/build_particles.py

What it reads (never written to, checked by hash on every run):
    assets-src/desk.png

What it writes:
    scripts/masks/desk-mask.png       subject mask, white = keep. Edit by hand and rerun; an
                                      existing mask is reused as it is. Pass --remask to throw
                                      it away and rebuild.
    public/particles/desk.bin         the points (layout in particles.json)
    public/particles/particles.json   layout, groups and counts
    public/particles/desk-<theme>.webp     still image drawn from the same points, with the
                                      look the page gives them. `--stills` redraws these
                                      from the stored points without rebuilding anything else.
    public/particles/desk-cover.webp       soft outline of the figure, used to hide what is
                                      behind it. `--covers` redraws it from the stored
                                      points without rebuilding anything else.
    scripts/previews/                 previews and overlays for checking by eye

Only tone is changed. Features are never redrawn, and any resizing is ordinary
bicubic interpolation.

The scene is a stipple: its dots are spread by weighted relaxation and are close to one
size, and tone is carried mostly by their strength. Two things are drawn as lines instead.
The furniture's edges are fitted with straight lines, and their dots are set along those at
one spacing. His body's outline is followed from the mask and smoothed, and dotted at that
same spacing with dots of that same size; the stipple and its shading stay inside it.

The hero's portrait is not made here. The page draws it in square pixels from
lib/portrait/portrait-pixels.json, and those squares become this scene's points as it scrolls.

The coordinates in the DESK table are tied to the photo. If the photo is replaced, they
must be measured again.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import struct
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "assets-src"
MASK_DIR = ROOT / "scripts" / "masks"
PREVIEW_DIR = ROOT / "scripts" / "previews"
OUT_DIR = ROOT / "public" / "particles"

GROUPS = ["face", "hair", "lenses", "hands", "body", "chair", "desk", "keyboard", "phone", "monitor"]
G = {name: i for i, name in enumerate(GROUPS)}
NONE = 255
# Index order inside the file: lenses first, then the rest of the head, then everything else.
ORDER = ["lenses", "face", "hair", "hands", "keyboard", "body", "chair", "desk", "phone", "monitor"]

# Points in the scene.
DEFAULT_COUNT = 20000
SEED = 3005

# Theme colours, copied from app/globals.css.
THEMES = {
    "dark": {"ground": (0x0A, 0x06, 0x07), "ink": (0xF3, 0xEC, 0xE8)},
    "light": {"ground": (0xF2, 0xEB, 0xDC), "ink": (0x14, 0x43, 0x33)},
}
VIOLET = (0xB7, 0x9C, 0xFF)
# How lens dots are drawn on the light theme (the WebGL shader should do the same).
LENS_LIGHT = {"shade_gamma": 1.5, "min_shade": 0.15, "min_alpha": 0.6}

# How the page draws the stored points, copied from lib/particles (DOT_SCALE in field.ts, the rest
# in shaders.ts and shape.ts) and --dot-peak in app/globals.css. The stills are drawn the same way,
# so the page looks the same where the live field cannot run. Change both together.
#   dot_scale        every dot is drawn this much larger than stored
#   lens_scale       but lens dots only this much, as they already nearly touch
#   highlight_trim   dark theme: the brightest dots are drawn this much smaller, so they do not touch
#   peak             dark theme: colour of the strongest dots
#   held_dark        dark theme: groups the tone curve may dim but never brighten
#   furniture        dark theme: groups drawn dimmer than the figure, by furniture_strength
#   levels           dark theme, per image: how its parts are weighed so the face comes first
#                    (deskLevels in scene.ts, applied by buildShape in shape.ts). Shares are of the
#                    strength as drawn, after the tone curve:
#                      groups     these groups at this share
#                      foot       a group's lowest part at a further share, coming in between two heights
#                      rim        a group's strongest stored dots lifted, the most at `to`, by `lift`
#                      furniture  replaces furniture_strength
#   light            the light of the monitor's screen, which falls on what faces it. Which point
#                    catches how much is worked out in lib/particles/scene.ts (sceneLife), and here
#                    by screen_light, step for step and with the same numbers. How a lit dot is
#                    drawn is in shaders.ts. Lengths are shares of the image height.
#                      colour     of the light, per theme: --screen-light in app/globals.css
#                      at_rest    the live light pulses gently. The stills are drawn at this level
#                      tint, lift how far a fully lit dot takes the light's colour, and how much
#                                 of the way to full strength it is lifted on the dark theme, so
#                                 dots that are bright already stay as they are. On the light
#                                 theme it is only coloured
#                      rim_tint, rim_lift   the same for the rim of light along an edge that faces
#                                 the screen, on top of that
#                      most       no dot takes more of the colour than this
#                      grow       a fully lit dot is this much larger on the dark theme, again
#                                 by how far it is from full strength
#                      groups     what is lit: the most of the light a group takes, the part of
#                                 that which reaches all of it, how far into him the rest reaches
#                                 before all but 1/e of it is lost, and how strong its rim is
#                      solid      what stands in the light's way
#                      reach      the light has lost half its strength this far from the screen
#                      cell       the picture is cut into cells this size to tell what is solid.
#                                 A cell next to a solid one counts as solid too
#                      skin       this much solid on the way is a point's own surface
#                      deepest    the light is followed no further into him than this
#                      rim_depth  how deep the rim is
#                      screen_edge, screen_ends, screen_line   how the lit edge of the monitor is
#                                 found among its points, and how wide the line of light on it is
LIVE = {"dot_scale": 1.25, "lens_scale": 1.05, "highlight_trim": 0.08, "peak": (0xF4, 0xEE, 0xEC),
        "held_dark": ["hair"], "furniture": ["chair", "desk", "keyboard", "phone", "monitor"],
        "furniture_strength": 0.8,
        "levels": {"desk": {"groups": {"hands": 0.78, "body": 0.7},
                            "foot": {"group": "body", "from": 0.835, "to": 0.875, "share": 0.36},
                            "rim": {"group": "hair", "from": 0.4, "to": 0.52, "lift": 0.22},
                            "furniture": 0.66}},
        "light": {"colour": {"dark": (0xE9, 0xC3, 0x7B), "light": (0xF2, 0x46, 0x2E)}, "at_rest": 0.86,
                  "tint": 0.6, "lift": 0.3, "rim_tint": 0.5, "rim_lift": 0.6, "most": 0.85, "grow": 0.05,
                  "groups": {"face": (0.85, 0.4, 0.06, 0.5), "lenses": (0.8, 0.6, 0.06, 0.0),
                             "hands": (0.7, 0.4, 0.05, 0.6), "keyboard": (0.7, 0.4, 0.05, 0.0),
                             "body": (0.8, 0.0, 0.07, 1.0), "hair": (0.35, 0.0, 0.012, 0.6)},
                  "solid": ["face", "hair", "lenses", "hands", "body", "desk"],
                  "reach": 0.32, "cell": 1 / 256, "skin": 2 / 256, "deepest": 0.3, "rim_depth": 0.006,
                  "screen_edge": 0.03, "screen_ends": 0.15, "screen_line": 0.006}}

# Dot size from tone. A dot in one of SIZED_GROUPS fills this share of its cell:
#     fill * cover(v),   cover(v) = base + (1 - base) * v ^ power,   v = its strength, 0..1
# The stored size is the dark-theme diameter, cell * fill * cover(brightness). On the light
# theme the same dot is drawn at size * cover(ink) / cover(brightness).
# Dots of the other groups have the stored size on both themes.
#
# A high base keeps the dots close to one size, so tone comes from strength and the field reads
# as an even print. `fill` is the widest a dot gets, so neighbours never touch.
COVER = {"base": 0.55, "power": 1.0, "fill": 0.82}
SIZED_GROUPS = ["face", "hair", "hands", "body"]

# Kinds of point, used only while building.
K_MAIN, K_LENS, K_LINE, K_FLAT, K_EDGE = range(5)

# --------------------------------------------------------------------------
# Hints. All coordinates are in source pixels of the photo.
# --------------------------------------------------------------------------

DESK = {
    "file": "desk.png",
    "scale": 2,
    "lens_rois": [
        [(714, 144), (745, 143), (747, 150), (746, 166), (741, 171), (722, 172), (716, 168), (713, 155)],
        [(755, 145), (782, 142), (784, 150), (783, 167), (764, 169), (758, 163), (755, 152)],
    ],
    "lens_dark": 0.2,
    "frame_half": 1.2,
    "lens_ring": 0.9,
    "lens_share": 0.15,      # of the head points, placed inside the lenses
    "lens_weight": 1.0,
    # Clear lenses: skin and eyes show through as off-white face dots. Violet lens dots
    # are used only where the photo itself is violet (the reflection and the irises).
    "lens_clear": {"range": (0.10, 0.50), "dark": (0.04, 1.00, 1.25), "light": (0.04, 1.00, 1.0),
                   "violet": (0.03, 0.13), "violet_lift": 0.15},
    "face": [(688, 104), (712, 93), (740, 90), (758, 95), (763, 112), (765, 138), (784, 141),
             (785, 169), (770, 172), (772, 182), (766, 188), (768, 200), (764, 214), (758, 226),
             (742, 232), (716, 230), (692, 220), (672, 204), (662, 192), (650, 186), (648, 170),
             (660, 160), (664, 140), (674, 118)],
    "face_grow": 4.0,
    "features": [(702, 129), (766, 127), (772, 140), (786, 141), (786, 170), (772, 173), (772, 184),
                 (766, 190), (768, 200), (764, 214), (756, 226), (742, 232), (716, 230), (702, 212),
                 (698, 182), (700, 150)],
    "beard": [(672, 196), (700, 188), (735, 184), (768, 182), (770, 200), (760, 226), (742, 232),
              (716, 230), (692, 220)],
    "hair_region": [(570, 5), (825, 5), (825, 200), (790, 215), (760, 229), (742, 233), (716, 231),
                    (692, 221), (672, 205), (668, 228), (650, 237), (628, 243), (575, 248)],
    "neck": [(664, 202), (692, 221), (716, 231), (742, 233), (762, 228), (770, 242), (778, 256),
             (765, 266), (700, 266), (668, 248)],
    "hands_roi": [(752, 408), (972, 408), (972, 482), (752, 486)],
    "keyboard": [(768, 478), (800, 468), (960, 448), (1016, 458), (1016, 476), (862, 499), (770, 492)],
    "phone": [(1040, 395), (1084, 394), (1086, 402), (1052, 490), (1076, 492), (1076, 502),
              (968, 502), (968, 492), (1004, 490), (1008, 478)],
    "monitor": [
        [(938, 150), (1214, 136), (1218, 150), (1200, 397), (928, 422), (920, 408)],
        [(1056, 316), (1132, 316), (1158, 470), (1156, 489), (1085, 495), (1040, 493), (1052, 470)],
    ],
    "chair_shell": [(478, 385), (562, 385), (562, 640), (742, 640), (742, 706), (520, 706), (478, 600)],
    "wood_region": [(470, 690), (726, 690), (726, 960), (470, 960)],
    "desk_parts": [
        [(586, 492), (1332, 456), (1332, 490), (903, 546), (586, 527)],     # top
        [(726, 530), (764, 530), (764, 966), (726, 966)],                   # left leg
        [(1082, 508), (1116, 508), (1116, 898), (1082, 898)],               # right leg
        [(610, 940), (906, 972), (906, 1014), (610, 978)],                  # left foot
        [(982, 872), (1242, 898), (1242, 932), (982, 908)],                 # right foot
    ],
    "shoe_region": [(790, 868), (1052, 868), (1052, 986), (790, 986)],
    "skin": {"warm": 0.14, "lum": 0.18, "sigma": 0.8, "close": 2.5},
    "tone": {
        "chair": {"dark": (0.12, 0.33, 1.0), "light": (0.12, 0.50, 1.0), "local": 0.30, "clahe": 0.10},
        "desk": {"dark": (0.14, 0.31, 1.0), "light": (0.12, 0.85, 1.0), "local": 0.30, "clahe": 0.10},
        "keyboard": {"dark": (0.15, 0.40, 1.0), "light": (0.12, 0.45, 1.0), "local": 0.30, "clahe": 0.10},
        "phone": {"dark": (0.15, 0.42, 1.0), "light": (0.10, 0.55, 1.0), "local": 0.30, "clahe": 0.10},
        "monitor": {"dark": (0.12, 0.27, 1.0), "light": (0.12, 0.45, 1.0), "local": 0.30, "clahe": 0.10},
    },
    "lift_gamma": 0.8,
    "local_sigma": 6.0,
    "skin_tone": {"range": (0.08, 0.66), "local": 0.35, "sigma": 3.0,
                  "dark": (0.06, 1.00, 1.00), "light": (0.04, 1.00, 1.30), "neck_gain": (1.05, 1.05)},
    "hair_tone": {"fine": (0.6, 4.0), "coarse": (1.4, 11.0), "mix": (0.35, 0.40), "contrast": 1.3,
                  "white": 0.60, "gap": 0.50, "top": 0.80,
                  "dark": (0.08, 0.42, 1.30), "light": (0.40, 1.00, 0.70), "gap_cut": 0.0},
    "cloth_tone": {"smooth": 2.5, "around": 14.0, "local": 1.9,
                   "dark": (0.24, 0.72, 1.0), "light": (0.12, 0.85, 0.8)},
    "rim": {"amount": 0.36, "width": 2.0, "base": 0.55, "dir": (0.0, -1.0), "sigma": 3.0,
            "density": 3.0, "cloth": 0.35},
    "weight": {"face": 1.0, "eyes": 1.7, "beard": 1.25, "hair": 0.7, "neck": 3.0,
               "hands": 1.0, "keyboard": 0.3,
               "body": 1.0, "shoes": 1.5, "chair": 0.35, "desk": 0.30, "desk_dark": 0.6, "monitor": 0.10,
               "phone": 0.6},
    "weight_blur": 1.5,
    "flat": (0.85, 0.5),
    # The hair keeps a thin spread of points in its shadows: unseen on dark, its body on light.
    "tone_density": {"skin": (0.85, 1.0), "hair": (0.10, 2.5), "cloth": (0.55, 1.0)},
    "head_passes": 24,
    "detail_top": 0.4023626446723938,
    "eyes_grow": 5.0,
    "detail": 1.2,
    # Share of all points: head, then hands with keyboard. The rest gets what is left.
    "share_head": 0.35,
    "share_hands": 0.15,
    "edge_share_rest": 0.34,     # of the rest, how much is spent on the furniture's outlines
    "line_share_rest": 0.10,     # and on the body's rim and the shoes' seams
    "edge_share_hands": 0.12,    # of hands + keyboard, spent on the keyboard outline
    "edge_tone": {"dark": 0.58, "light": 0.86},
    "edge_dot": 2.1,
    "seam_tone": 0.62,
    "line_dot": 2.1,
    "line_tone": (0.80, 0.97),
    "line_light": 1.2,
    "tone_blur": (0.6, 1.6),
    "cover": {"lenses": 0.95, "chair": 0.55, "desk": 0.55, "keyboard": 0.7, "phone": 0.7, "monitor": 0.5},
    # The furniture's edges are not stippled. Straight lines are fitted to them, and their dots are
    # set along those lines at one spacing. Lengths are in source pixels.
    #   groups      whose edges are redrawn. Where two of them meet, the edge belongs to the earlier one.
    #   apart       things that keep their own outline: an edge against one of them is theirs
    #   curved      inside this polygon the chair keeps its curve: its outline is smoothed, not straightened
    #   outline     groups drawn by their outline alone. The grain inside the wooden legs is no line.
    #   tolerance   an edge pixel this near a line is on it
    #   gap         a line carries on over this much missing edge
    #   shortest    no line is shorter than this
    #   against     nor, where it runs along him and not along open ground, than this: where he is in
    #               front of the furniture the edge between them is his outline, and a short straight
    #               piece of that is no edge of a desk
    #   corner      two lines that would cross this near their ends are joined there
    #   smooth      how far along its outline the chair's curve is averaged, and nicks in it
    #               narrower than this are closed first
    #   clear       fill dots give way to a line that passes this near their rim
    #   fringe      the mask is a pixel or two wider than the furniture, and that fringe is labelled
    #               body. The rim-light dots it was given are not on him: they lie along the chair's
    #               legs and the desk. Those within `fringe` of a line, where the body's label is
    #               thinner than `thin`, go into the line as well.
    # The dots of the lines are one size, that of the outline dots they replace.
    "straight": {
        "groups": ["monitor", "desk", "chair"],
        "apart": ["keyboard", "phone"],
        "curved": "chair_shell",
        "outline": ["chair"],
        "tolerance": 1.0, "gap": 2.5, "shortest": 7.0, "against": 40.0, "corner": 9.0, "smooth": 3.0, "clear": 0.6,
        "fringe": 2.5, "thin": 6.0,
    },
    # The outline of his body, his clothes and shoes, is not stippled either. It is followed from the
    # mask, smoothed, and dotted like the furniture's lines: at their spacing, with dots of their size.
    # Lengths are in source pixels.
    #   own         his other parts, which are left as they are: where the body meets one there is no line
    #   skin        nor around this polygon, where the body's label is bare skin that runs into his jaw
    #   kept        things with a stippled outline of their own, which stays where they meet him
    #   front       furniture that passes in front of him. The edge between them is the furniture's,
    #               so his outline stops `near` short of it and of its lines
    #   behind      furniture he sits in front of. Its edge along him is his outline, and the dots
    #               that drew it there, within `near`, are the first to go into his line
    #   thin        the body's label narrower than this is the fringe of the mask around the furniture
    #   least       and a piece of it smaller than this, in square pixels, is no part of him
    #   smooth      how far along itself the outline is averaged; nicks narrower than this are closed first
    #   coarse      the same against the furniture behind him. That border is not the mask's edge: it
    #               is where two groups were told apart by their tone, and it wavers by a few pixels
    #   shortest    no piece of outline is shorter than this
    #   rim         the uneven dots that marked the edge before lie within this of the mask's edge
    #   clear       no dot of his is left with its rim this near the outline: it gives way or moves in
    #   lit         the back of his sleeve is lit along its edge and is as light there as the chair it
    #               rests against, so the chair's label takes a strip of it up to 12 pixels wide.
    #               Inside this polygon what is labelled chair is his sleeve, as far as the outline goes.
    #               Its left side is the sleeve's edge, measured from the photo.
    #   shade       below that the opposite: the inside of the chair's shell is in shadow, as dark as
    #               his clothes, and the body's label takes a strip of it up to 17 pixels wide. Inside
    #               this polygon what is labelled body is the chair. Its right side is the edge of his
    #               back and hip, along the dark line where they meet the shell, measured from the photo.
    "outline": {
        "own": ["face", "hair", "lenses", "hands"], "skin": "neck", "kept": ["keyboard", "phone"],
        "front": ["desk", "monitor"], "behind": ["chair"],
        "lit": [(539, 380), (570, 380), (570, 524), (540, 524), (543, 500), (543, 460), (545, 445), (547, 430),
                (545, 410), (541, 395)],
        "shade": [(515, 520), (540, 520), (538, 528), (537, 536), (538, 544), (541, 552), (541, 566), (543, 572),
                  (548, 580), (550, 588), (552, 598), (554, 608), (557, 616), (560, 624), (564, 632), (566, 640),
                  (515, 640)],
        "thin": 6.0, "least": 1000.0, "smooth": 4.0, "coarse": 12.0, "near": 2.0, "shortest": 7.0, "rim": 1.5,
        "clear": 0.6,
    },
    "cell_max": 6.0,
    "cell_caps": {"hair": 1.8, "face": 2.4, "hands": 2.4, "body": 4.6},
    "hidden_cap": 3.6,
    "max_dot": 4.6,
    # Mask check: (part, kind, coordinates, minimum share that must be kept).
    "parts": [
        ("head", "box", (640, 60, 740, 200), 0.98),
        ("torso", "box", (580, 280, 760, 440), 0.98),
        ("thigh (trousers)", "box", (700, 570, 900, 640), 0.98),
        ("shin (trousers)", "box", (850, 700, 950, 850), 0.98),
        ("left shoe", "box", (820, 910, 940, 955), 0.98),
        ("right shoe", "box", (960, 908, 1010, 930), 0.98),
        ("hands", "box", (780, 432, 940, 458), 0.95),
        ("chair back", "box", (503, 420, 535, 540), 0.98),
        ("chair seat", "box", (560, 655, 700, 690), 0.98),
        ("wooden leg, front", "line", (578, 708, 494, 922), 0.95),
        ("wooden leg, back", "line", (654, 712, 642, 885), 0.95),
        ("wooden leg, right", "line", (678, 712, 703, 938), 0.95),
        ("desk top, left", "box", (620, 503, 880, 517), 0.98),
        ("desk top, right", "box", (1150, 476, 1300, 484), 0.98),
        ("black desk leg, left", "box", (731, 560, 759, 930), 0.98),
        ("black desk leg, right", "box", (1087, 540, 1111, 870), 0.98),
        ("desk foot, left", "line", (640, 960, 880, 992), 0.95),
        ("desk foot, right", "line", (1060, 893, 1225, 913), 0.95),
        ("keyboard", "box", (880, 470, 1000, 478), 0.95),
        ("phone", "line", (1066, 404, 1034, 480), 0.95),
        ("monitor", "box", (960, 180, 1180, 380), 0.98),
        ("monitor stand", "box", (1092, 340, 1122, 460), 0.98),
    ],
    "empty": [
        ("background, top left", (0, 0, 400, 300)),
        ("gap between chair legs", (565, 770, 625, 860)),
        ("gap under the desk", (992, 590, 1074, 850)),
        ("background, right", (1350, 300, 1536, 1024)),
    ],
}

IMAGES = {"desk": DESK}


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------

def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_rgb(path: Path) -> np.ndarray:
    """Float RGB in 0..1. The file is only ever opened for reading."""
    with Image.open(path) as im:
        return np.asarray(im.convert("RGB"), dtype=np.float32) / 255.0


def luma(rgb: np.ndarray) -> np.ndarray:
    return (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).astype(np.float32)


def smoothstep(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def disk(r: int) -> np.ndarray:
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def erode(m: np.ndarray, r: int) -> np.ndarray:
    return cv2.erode(m.astype(np.uint8), disk(r)).astype(bool) if r > 0 else m.astype(bool)


def dilate(m: np.ndarray, r: int) -> np.ndarray:
    return cv2.dilate(m.astype(np.uint8), disk(r)).astype(bool) if r > 0 else m.astype(bool)


def close_(m: np.ndarray, r: int) -> np.ndarray:
    return cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, disk(r)).astype(bool)


def open_(m: np.ndarray, r: int) -> np.ndarray:
    return cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, disk(r)).astype(bool)


def drop_small(m: np.ndarray, min_area: int) -> np.ndarray:
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    keep = np.zeros(n, dtype=bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= min_area
    return keep[lab]


def fill_holes(m: np.ndarray, max_area: int | None = None) -> np.ndarray:
    """Fill background regions that do not touch the border."""
    inv = ~m.astype(bool)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(inv.astype(np.uint8), connectivity=4)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    fill = np.ones(n, dtype=bool)
    fill[0] = False
    fill[border] = False
    if max_area is not None:
        fill &= stats[:, cv2.CC_STAT_AREA] <= max_area
    return m.astype(bool) | fill[lab]


def largest(m: np.ndarray) -> np.ndarray:
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    if n <= 1:
        return np.zeros_like(m, dtype=bool)
    return lab == (1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])))


def poly(shape: tuple[int, int], polygons, scale: float) -> np.ndarray:
    """Rasterise polygons given in source pixels onto the working grid."""
    if polygons and isinstance(polygons[0][0], (int, float)):
        polygons = [polygons]
    m = np.zeros(shape, dtype=np.uint8)
    for p in polygons:
        pts = np.round(np.asarray(p, dtype=np.float64) * scale * 16).astype(np.int32)
        cv2.fillPoly(m, [pts], 1, lineType=cv2.LINE_8, shift=4)
    return m.astype(bool)


def blur(a: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.GaussianBlur(a, (0, 0), sigma) if sigma > 0 else a


def within_blur(a: np.ndarray, m: np.ndarray, sigma: float) -> np.ndarray:
    """Blur `a` using only the pixels where m is set."""
    mf = m.astype(np.float32)
    return blur(a * mf, sigma) / np.maximum(blur(mf, sigma), 1e-3)


def sample(a: np.ndarray, x: np.ndarray, y: np.ndarray, scale: float) -> np.ndarray:
    """Bilinear lookup of a working-grid map at source-pixel positions."""
    h, w = a.shape
    fx = np.clip(x * scale - 0.5, 0.0, w - 1.0)
    fy = np.clip(y * scale - 0.5, 0.0, h - 1.0)
    x0 = np.minimum(fx.astype(int), w - 2)
    y0 = np.minimum(fy.astype(int), h - 2)
    tx, ty = fx - x0, fy - y0
    top = a[y0, x0] * (1.0 - tx) + a[y0, x0 + 1] * tx
    bottom = a[y0 + 1, x0] * (1.0 - tx) + a[y0 + 1, x0 + 1] * tx
    return (top * (1.0 - ty) + bottom * ty).astype(np.float32)


def cover(v, rule: dict = COVER) -> np.ndarray:
    """Share of its cell that a dot of strength v fills, as a diameter."""
    v = np.clip(np.asarray(v, dtype=np.float64), 0.0, 1.0)
    return rule["base"] + (1.0 - rule["base"]) * np.power(v, rule["power"])


def uncover(c, rule: dict = COVER) -> np.ndarray:
    """The strength whose cover is c."""
    c = np.clip((np.asarray(c, dtype=np.float64) - rule["base"]) / (1.0 - rule["base"]), 0.0, 1.0)
    return np.power(c, 1.0 / rule["power"])


def _tone_tables() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """How bright a field of dots looks, for every strength. The eye adds up light, not
    pixel values, so a field of small bright dots looks darker than its strength says.
    These tables undo that, so a tone asked for is the tone seen from a distance."""
    v = np.linspace(0.0, 1.0, 1025)
    area = 0.907 * np.square(COVER["fill"] * cover(v))   # share of the ground under the dots
    seen_dark = v * np.power(area, 1 / 2.2)         # light dots on the dark ground
    paper, ink = 0.90, 0.08
    dot = paper + v * (ink - paper)
    seen_light = paper - np.power((1 - area) * paper ** 2.2 + area * np.power(dot, 2.2), 1 / 2.2)
    return v, seen_dark / seen_dark[-1], seen_light / seen_light[-1]


def strength_for(tone: np.ndarray, theme: str) -> np.ndarray:
    """The dot strength that makes a sized dot field look like `tone` (0..1, 1 = the most
    the theme can show)."""
    v, seen_dark, seen_light = _TABLES
    return np.interp(np.clip(tone, 0.0, 1.0), seen_dark if theme == "dark" else seen_light, v)


def curve(n: np.ndarray, t: tuple) -> np.ndarray:
    lo, hi, gamma = t
    return lo + (hi - lo) * np.power(np.clip(n, 0.0, 1.0), gamma)


_TABLES = _tone_tables()


# --------------------------------------------------------------------------
# Masks
# --------------------------------------------------------------------------

def rembg_mask(rgb: np.ndarray, model: str = "isnet-general-use") -> np.ndarray:
    os.environ.setdefault("U2NET_HOME", str(ROOT / ".venv" / "rembg-models"))
    from rembg import new_session, remove  # imported late: slow, and not needed when masks exist

    session = new_session(model)
    im = Image.fromarray((rgb * 255).round().astype(np.uint8))
    out = remove(im, session=session, only_mask=True)
    return np.asarray(out.convert("L"), dtype=np.float32) / 255.0


def build_desk_mask(rgb: np.ndarray) -> np.ndarray:
    """The backdrop is pure black (0 to 2 of 255) and the darkest parts of the subject
    start around 6, so brightness finds almost everything. Edges catch outlines of
    near-black parts, and rembg fills pure-black pockets inside the subject. rembg is
    only trusted close to pixels the other two already found, so it cannot add backdrop."""
    m = rembg_mask(rgb)
    mx = rgb.max(axis=2)

    # Clearly lit pixels are subject. Faint ones (6 to 16 of 255) are kept only where
    # they form a solid area, like the desk legs and trousers; the faint noise that
    # clings to the outside of bright edges is too thin to survive that.
    strong = drop_small(mx > 16.5 / 255.0, 20)
    solid = open_(mx > 5.5 / 255.0, 3)

    # Outlines of near-black parts, found on a lifted copy of the image.
    v = np.clip(mx * 255.0 - 3.0, 0.0, None) / 252.0
    lifted = (np.power(v, 0.45) * 255.0).astype(np.uint8)
    edges = cv2.Canny(cv2.GaussianBlur(lifted, (0, 0), 0.8), 24, 64) > 0

    core = strong | solid
    core |= edges & dilate(core, 1)
    # rembg only fills pockets well inside its own outline.
    mask = core | erode(m > 0.9, 3)
    mask = fill_holes(close_(mask, 1), max_area=60)
    mask = drop_small(mask, 300)

    # Any lit outline left outside the mask would mean a part was missed. Outlines made
    # only of backdrop noise (below 16 of 255) hug the silhouette and are not counted.
    lit = cv2.dilate(mx, disk(2)) > 16.5 / 255.0
    stray = int((edges & lit & ~dilate(mask, 3)).sum())
    print(f"  lit outline pixels left outside the mask: {stray}")
    return np.clip(blur(mask.astype(np.float32), 0.6), 0.0, 1.0)


def get_mask(name: str, rgb: np.ndarray, remask: bool) -> tuple[np.ndarray, str]:
    path = MASK_DIR / f"{name}-mask.png"
    how = "reused"
    if remask or not path.exists():
        a = build_desk_mask(rgb)
        MASK_DIR.mkdir(parents=True, exist_ok=True)
        Image.fromarray((a * 255).round().astype(np.uint8), mode="L").save(path)
        how = "built"
    # Always work from the saved file, so a fresh mask and a reused one give the same points.
    with Image.open(path) as im:
        a = np.asarray(im.convert("L"), dtype=np.float32) / 255.0
    if a.shape != rgb.shape[:2]:
        sys.exit(f"{path} is {a.shape[1]}x{a.shape[0]}, the photo is {rgb.shape[1]}x{rgb.shape[0]}.")
    return a, how


def check_desk_mask(alpha: np.ndarray, cfg: dict) -> bool:
    """Every named part must be kept, and the known gaps must stay empty."""
    keep = alpha > 0.5
    ok = True
    print("  mask check")
    for part, kind, c, need in cfg["parts"]:
        if kind == "box":
            x0, y0, x1, y1 = c
            got = float(keep[y0:y1, x0:x1].mean())
        else:
            x0, y0, x1, y1 = c
            t = np.linspace(0.0, 1.0, 200)
            xs = np.round(x0 + (x1 - x0) * t).astype(int)
            ys = np.round(y0 + (y1 - y0) * t).astype(int)
            got = float(keep[ys, xs].mean())
        good = got >= need
        ok &= good
        print(f"    {'ok  ' if good else 'LOST'} {part:<24} {got * 100:5.1f}% kept")
    for part, (x0, y0, x1, y1) in cfg["empty"]:
        got = float(keep[y0:y1, x0:x1].mean())
        good = got <= 0.02
        ok &= good
        print(f"    {'ok  ' if good else 'FULL'} {part:<24} {got * 100:5.1f}% filled")
    return ok


# --------------------------------------------------------------------------
# Groups
# --------------------------------------------------------------------------

def find_lenses(lum: np.ndarray, mask: np.ndarray, cfg: dict, S: int) -> np.ndarray:
    """Each hint polygon runs along the middle of a frame. Inside it, everything that is
    not frame-dark is lens. Lashes and pupils are dark too and can touch the frame, so
    the lens is taken as the convex outline of that area (the lenses are convex), then
    pulled in slightly so no point can land on the frame."""
    out = np.zeros(lum.shape, dtype=bool)
    soft = blur(lum, 0.35 * S)
    for roi in cfg["lens_rois"]:
        inside = poly(lum.shape, roi, S)
        glass = largest(open_(inside & (soft > cfg["lens_dark"]) & mask, max(1, S // 2)))
        ys, xs = np.nonzero(glass)
        if len(xs) == 0:
            sys.exit("A lens was not found; check lens_rois.")
        hull = cv2.convexHull(np.stack([xs, ys], axis=1).astype(np.int32))
        lens = np.zeros(lum.shape, dtype=np.uint8)
        cv2.fillConvexPoly(lens, hull, 1)
        lens = lens.astype(bool) & erode(inside, round(cfg["frame_half"] * S))
        out |= erode(lens, max(1, round(0.5 * S)))
    return out


def skin_colour(rgb: np.ndarray, cfg: dict) -> np.ndarray:
    """Skin is warm (more red than blue) and not dark. Hair, brows and frames are neither."""
    S, t = cfg["scale"], cfg["skin"]
    warm = blur(rgb[..., 0] - rgb[..., 2], t["sigma"] * S)
    return (warm > t["warm"]) & (blur(luma(rgb), t["sigma"] * S) > t["lum"])


def find_face(rgb: np.ndarray, mask: np.ndarray, cfg: dict) -> np.ndarray:
    """The face is the skin inside the loose face outline, plus the features and the
    beard. Hair that falls over the forehead and temples is not skin-coloured, so it
    stays hair, and the hairline follows the photo."""
    S, shape = cfg["scale"], mask.shape
    drawn = poly(shape, cfg["face"], S)
    loose = dilate(drawn, round(cfg["face_grow"] * S))
    skin = close_(skin_colour(rgb, cfg) & mask, round(cfg["skin"]["close"] * S))
    always = poly(shape, cfg["features"], S) | poly(shape, cfg["beard"], S)
    always |= dilate(poly(shape, cfg["lens_rois"], S), round(3 * S))
    face = loose & mask & (skin | always)
    face = drop_small(face, 150 * S * S)
    return fill_holes(face, max_area=120 * S * S) & mask


def build_groups(rgb: np.ndarray, solid: np.ndarray, cfg: dict) -> np.ndarray:
    """The desk scene's groups."""
    S = cfg["scale"]
    shape = solid.shape
    lum = luma(rgb)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    labels = np.full(shape, NONE, dtype=np.uint8)
    mask = solid

    def put(group: str, where: np.ndarray) -> None:
        labels[where & mask & (labels == NONE)] = G[group]

    put("lenses", find_lenses(lum, mask, cfg, S))
    put("face", find_face(rgb, mask, cfg))
    put("hair", poly(shape, cfg["hair_region"], S))

    skin = (r - b > 0.12) & (r > 0.35) & (r > g) & (g > b)
    hands = poly(shape, cfg["hands_roi"], S) & skin
    hands = fill_holes(close_(drop_small(hands, 40 * S * S), S), max_area=30 * S * S)
    put("hands", hands)
    put("keyboard", poly(shape, cfg["keyboard"], S))
    put("phone", poly(shape, cfg["phone"], S))
    put("monitor", poly(shape, cfg["monitor"], S))

    sat = rgb.max(axis=2) - rgb.min(axis=2)
    # The shell is smooth and light; the knitted jumper next to it is darker once its
    # texture is averaged out.
    shell = poly(shape, cfg["chair_shell"], S) & (blur(lum, 3.0 * S) > 0.45) & (sat < 0.14)
    shell = fill_holes(close_(drop_small(shell, 200 * S * S), 3 * S), max_area=400 * S * S)
    wood = poly(shape, cfg["wood_region"], S) & (r - b > 0.1) & (r > g)
    wood = close_(drop_small(wood, 60 * S * S), S)
    put("chair", shell | wood)

    shoes = drop_small(open_(poly(shape, cfg["shoe_region"], S) & (lum > 0.55), 3 * S), 1500 * S * S)
    put("desk", poly(shape, cfg["desk_parts"], S) & ~dilate(shoes, S))
    put("body", np.ones(shape, dtype=bool))
    return labels


def neck_skin(rgb: np.ndarray, labels: np.ndarray, cfg: dict) -> np.ndarray:
    """Bare neck in the desk scene. It is in the body group, but it is toned and filled as skin,
    so the jaw runs into the neck the way it does in the photo."""
    S = cfg["scale"]
    body = labels == G["body"]
    skin = (rgb[..., 0] - rgb[..., 2] > 0.1) & (rgb[..., 0] > rgb[..., 1])
    return body & poly(labels.shape, cfg["neck"], S) & skin


# --------------------------------------------------------------------------
# Tone
# --------------------------------------------------------------------------

def flat_tone(lum: np.ndarray, labels: np.ndarray, cfg: dict):
    """Tone of the groups listed in cfg['tone'], each mapped into its own range.
    Returns (dark, light, norm): dot strength on the dark theme, ink strength on the
    light theme, and the tone inside each group as 0..1."""
    S = cfg["scale"]
    mask = labels != NONE
    m = mask.astype(np.float32)

    lifted = np.power(np.clip(lum, 0.0, 1.0), cfg["lift_gamma"])

    # Local contrast, measured inside the subject only so the backdrop never bleeds in.
    sig = cfg["local_sigma"] * S
    local_mean = blur(lifted * m, sig) / np.maximum(blur(m, sig), 1e-3)
    med = float(np.median(lifted[mask]))
    flat = np.where(mask, lifted, med)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    eq = clahe.apply((np.clip(flat, 0, 1) * 65535).astype(np.uint16)).astype(np.float32) / 65535.0

    norm = np.zeros_like(lifted)
    dark = np.zeros_like(lifted)
    light = np.zeros_like(lifted)
    for group, t in cfg["tone"].items():
        sel = labels == G[group]
        if not sel.any():
            continue
        v = lifted[sel]
        v = v + t["local"] * (v - local_mean[sel]) + t["clahe"] * (eq[sel] - v)
        lo, hi = np.percentile(v, [0.5, 99.5])
        n = np.clip((v - lo) / max(hi - lo, 1e-4), 0.0, 1.0)
        norm[sel] = n
        dark[sel] = curve(n, t["dark"])
        light[sel] = curve(1.0 - n, t["light"])
    return dark, light, norm


def rim_light(solid: np.ndarray, cfg: dict) -> tuple[np.ndarray, np.ndarray]:
    """A thin band just inside the outline, strongest where the outline faces the light.
    Returns (rim, facing), both 0..1."""
    S, t = cfg["scale"], cfg["rim"]
    soft = blur(solid.astype(np.float32), t["sigma"] * S)
    gy, gx = np.gradient(soft)
    mag = np.maximum(np.hypot(gx, gy), 1e-6)
    facing = np.clip((-gx / mag) * t["dir"][0] + (-gy / mag) * t["dir"][1], 0.0, 1.0)
    # Well inside the subject there is no outline to face anything.
    facing = t["base"] + (1.0 - t["base"]) * facing * smoothstep(0.1, 0.3, mag / float(mag.max()))
    inside = cv2.distanceTransform(solid.astype(np.uint8), cv2.DIST_L2, 5) / S
    rim = np.exp(-np.square(inside / t["width"])) * facing * solid
    return rim.astype(np.float32), facing.astype(np.float32)


def rim_tone(facing: np.ndarray, cfg: dict) -> np.ndarray:
    """The strength of his outline on the dark theme: strongest where it faces the light from above."""
    lt = cfg["line_tone"]
    return lt[0] + (lt[1] - lt[0]) * np.clip((facing - cfg["rim"]["base"]) / (1 - cfg["rim"]["base"]), 0, 1)


def build_tone(rgb: np.ndarray, labels: np.ndarray, parts: dict, cfg: dict) -> dict:
    """Dot strength for both themes in the desk scene, as maps over the working grid.

    Skin, hair and cloth each have one tone curve that reads the photo's own brightness.
    Where two of them meet, the curves are blended over about a pixel, so there is no
    seam where the face meets the hair or the jaw meets the neck: the only edges are
    the ones in the photo."""
    S = cfg["scale"]
    shape = labels.shape
    lum = luma(rgb)
    solid, skin, hair, cloth, neck = parts["solid"], parts["skin"], parts["hair"], parts["cloth"], parts["neck"]

    dark, light, norm = flat_tone(lum, labels, cfg)
    rim, facing = rim_light(solid, cfg)
    L = blur(lum, 0.5 * S)

    # Skin: face, neck, hands.
    t = cfg["skin_tone"]
    Lc = L + t["local"] * (L - within_blur(L, skin, t["sigma"] * S))
    n = np.clip((Lc - t["range"][0]) / (t["range"][1] - t["range"][0]), 0.0, 1.0)
    # The neck is held back so the face stays the brightest part; less so on the light
    # theme, where a heavy neck would read as a collar.
    ng = t.get("neck_gain", (1.0, 1.0))
    skin_d = curve(np.clip(n * np.where(neck, ng[0], 1.0), 0.0, 1.0), t["dark"])
    skin_l = curve(1.0 - np.clip(n * np.where(neck, ng[1], 1.0), 0.0, 1.0), t["light"])

    # Hair: each curl is compared with the hair around it, so highlights and shadows
    # separate everywhere, in the lit top as well as in the dark sides.
    t = cfg["hair_tone"]

    # Hair is read from hair alone. Next to skin the photo's pixels are part skin, and
    # would show up as a pale line tracing the hairline.
    core = hair & ~dilate(skin | (labels == G["lenses"]), round(1.5 * S))

    def standing_out(pre: float, around: float) -> tuple[np.ndarray, np.ndarray]:
        base = np.sqrt(np.clip(within_blur(lum, core, pre * S), 0.0, 1.0))
        mu = within_blur(base, core, around * S)
        sd = np.sqrt(np.maximum(within_blur(base * base, core, around * S) - mu * mu, 1e-5))
        return 1.0 / (1.0 + np.exp(-t["contrast"] * (base - mu) / (sd + 0.03))), base

    fine, _ = standing_out(*t["fine"])
    curl, base = standing_out(*t["coarse"])
    wf, wc = t["mix"]
    mix = wf * fine + wc * curl + (1.0 - wf - wc) * np.clip(base / t["white"], 0.0, 1.0)
    m = np.clip((mix - t["gap"]) / (t["top"] - t["gap"]), 0.0, 1.0)
    hair_d = np.where(m > 0, curve(m, t["dark"]), 0.0)
    hair_d = hair_d + cfg["rim"]["amount"] * rim * (0.5 + 0.5 * curl)
    hair_l = curve(1.0 - m, t["light"])

    # Cloth: its broad shading (folds, the shadow under an arm), not the weave.
    t = cfg["cloth_tone"]
    if cloth.any():
        smooth = np.power(np.clip(within_blur(lum, cloth, t["smooth"] * S), 0.0, 1.0), cfg["lift_gamma"])
        shaded = smooth + t["local"] * (smooth - within_blur(smooth, cloth, t["around"] * S))
        lo, hi = np.percentile(shaded[cloth], [1, 99])
        norm[cloth] = np.clip((shaded[cloth] - lo) / max(hi - lo, 1e-4), 0.0, 1.0)
    cloth_d = curve(norm, t["dark"]) + cfg["rim"]["cloth"] * rim
    cloth_l = curve(1.0 - norm, t["light"])

    # Blend the three where they meet.
    sig = 1.2 * S
    ws, wh, wc = (blur(x.astype(np.float32), sig) for x in (skin, hair, cloth))
    total = np.maximum(ws + wh + wc, 1e-4)
    sized = skin | hair | cloth
    B = np.clip((ws * skin_d + wh * hair_d + wc * cloth_d) / total, 0.0, 1.0)
    K = np.clip((ws * skin_l + wh * hair_l + wc * cloth_l) / total, 0.0, 1.0)
    dark[sized], light[sized] = B[sized], K[sized]

    # The deepest hair shadows are left empty on the dark theme.
    gap = hair & (dark < t_gap(cfg))
    dark[gap] = 0.0

    # Clear glass: what is behind the lens is toned like the skin around it.
    lens = labels == G["lenses"]
    t = cfg["lens_clear"]
    nl = np.clip((L - t["range"][0]) / (t["range"][1] - t["range"][0]), 0.0, 1.0)
    violet = blur(rgb[..., 2] - rgb[..., 1], 0.6 * S)
    dark[lens] = curve(nl, t["dark"])[lens]
    light[lens] = curve(1.0 - nl, t["light"])[lens]

    # The lens area stops just short of the frame so no violet point can touch it. The
    # sliver left between the two is toned as frame, otherwise it shows as a pale line.
    ring = dilate(lens, max(1, round(cfg["lens_ring"] * S))) & ~lens & (labels == G["face"])
    dark[ring] = np.minimum(dark[ring], 0.14)
    light[ring] = np.maximum(light[ring], 0.8)

    return {"dark": dark, "light": light, "norm": norm, "gap": gap, "rim": rim, "facing": facing,
            "curl": curl, "violet": violet, "lum": L}


def t_gap(cfg: dict) -> float:
    return cfg["hair_tone"]["gap_cut"]


# --------------------------------------------------------------------------
# Point placement
# --------------------------------------------------------------------------

def stipple(weight: np.ndarray, n: int, S: int, rng: np.random.Generator, iters: int = 12) -> np.ndarray:
    """Place n points so their density follows `weight` (weighted Lloyd relaxation).
    Returns positions in source pixels. Points only ever sit on pixels with weight."""
    if n <= 0:
        return np.zeros((0, 2), dtype=np.float64)
    ys, xs = np.nonzero(weight > 0)
    w = weight[ys, xs].astype(np.float64)
    sites = np.stack([(xs + 0.5) / S, (ys + 0.5) / S], axis=1)
    if len(sites) < n:
        sys.exit(f"Only {len(sites)} pixels for {n} points; raise the working scale.")
    pick = rng.choice(len(sites), size=n, replace=False, p=w / w.sum())
    pts = sites[pick] + rng.uniform(-0.25, 0.25, size=(n, 2)) / S
    for _ in range(iters):
        _, idx = cKDTree(pts).query(sites, workers=-1)
        sw = np.bincount(idx, weights=w, minlength=n)
        sx = np.bincount(idx, weights=w * sites[:, 0], minlength=n)
        sy = np.bincount(idx, weights=w * sites[:, 1], minlength=n)
        live = sw > 0
        pts[live, 0] = sx[live] / sw[live]
        pts[live, 1] = sy[live] / sw[live]
        dead = np.nonzero(~live)[0]
        if len(dead):
            pts[dead] = sites[rng.choice(len(sites), size=len(dead), p=w / w.sum())]
    # A centroid can drift just off its region where the region is concave. Put any
    # such point back on the nearest pixel that belongs to the region.
    px = np.clip((pts[:, 0] * S).astype(int), 0, weight.shape[1] - 1)
    py = np.clip((pts[:, 1] * S).astype(int), 0, weight.shape[0] - 1)
    off = weight[py, px] <= 0
    if off.any():
        _, j = cKDTree(sites).query(pts[off])
        pts[off] = sites[j]
    return pts


def detail_map(tone: np.ndarray, mask: np.ndarray, S: int, top: float | None = None) -> np.ndarray:
    """Where the image changes quickly: eyes, frames, curls, creases. 0..1.
    `top` is the change that counts as full detail. Without it, the 97th percentile is used."""
    soft = blur(tone, 0.6 * S)
    gx = cv2.Sobel(soft, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(soft, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.hypot(gx, gy) * erode(mask, S)
    top = top or float(np.percentile(mag[mask], 97)) or 1.0
    return blur(np.clip(mag / top, 0.0, 1.0), 0.8 * S)


def edge_sites(labels: np.ndarray, norm: np.ndarray, groups: list[str], S: int) -> np.ndarray:
    """Outline pixels of the given groups, plus strong lines inside them."""
    w = np.zeros(labels.shape, dtype=np.float32)
    img = (np.clip(blur(norm, 0.5 * S), 0, 1) * 255).astype(np.uint8)
    canny = cv2.Canny(img, 40, 100) > 0
    for group in groups:
        sel = labels == G[group]
        if not sel.any():
            continue
        w[sel & ~erode(sel, 1)] = 1.0
        inner = canny & erode(sel, 2 * S)
        w[inner] = np.maximum(w[inner], 0.7)
    return w


def place_points(labels: np.ndarray, parts: dict, tone: dict,
                 cfg: dict, count: int, rng: np.random.Generator) -> dict:
    """The desk scene's points. Returns x, y in source pixels, the kind of each point, and for
    line points the strength they are drawn with."""
    S = cfg["scale"]
    W = cfg["weight"]
    shape = labels.shape
    solid, skin, hair, cloth, neck = (parts[k] for k in ("solid", "skin", "hair", "cloth", "neck"))
    is_ = {g: labels == G[g] for g in GROUPS}
    lens = is_["lenses"]
    B, norm, rim, facing = tone["dark"], tone["norm"], tone["rim"], tone["facing"]
    det = detail_map(B, labels != NONE, S, cfg.get("detail_top"))

    eyes = dilate(poly(shape, cfg["lens_rois"], S), int(cfg["eyes_grow"] * S))
    beard = poly(shape, cfg["beard"], S)

    # Skin and hair. Density = pull of the area x detail x tone. On skin the last two count
    # for little, so the dots are spread close to evenly. In hair they gather on the
    # highlights, and the gaps get none.
    head_area = is_["face"] | (hair & solid)
    pull = np.zeros(shape, dtype=np.float32)
    pull[is_["face"]] = W["face"]
    pull[is_["face"] & beard] = W["beard"]
    pull[is_["face"] & eyes] = W["eyes"]
    pull[hair & solid] = W["hair"]
    pull = within_blur(pull, head_area, cfg["weight_blur"] * S)
    td = cfg["tone_density"]
    tf = np.where(hair, td["hair"][0] + (1 - td["hair"][0]) * np.power(np.clip(B / cfg["hair_tone"]["dark"][1], 0, 1), td["hair"][1]),
                  td["skin"][0] + (1 - td["skin"][0]) * np.power(B, td["skin"][1]))
    head = pull * (cfg["flat"][0] + cfg["flat"][1] * det) * tf
    head = np.where(hair, head * (1.0 + cfg["rim"]["density"] * rim), head)
    head[~head_area | tone["gap"] | dilate(lens, 1)] = 0.0

    lens_w = np.where(erode(lens, 1), cfg["lens_weight"] * (1.0 + cfg["detail"] * det), 0.0).astype(np.float32)

    xs, ys, kinds, lines = [], [], [], []

    def add(weight: np.ndarray, n: int, kind: int = -1, line: np.ndarray | None = None, iters: int = 12) -> None:
        p = stipple(weight, n, S, rng, iters)
        xs.append(p[:, 0])
        ys.append(p[:, 1])
        kinds.append(np.full(len(p), kind))
        lines.append(sample(line, p[:, 0], p[:, 1], S) if line is not None else np.zeros(len(p), dtype=np.float32))

    n_head = int(round(count * cfg["share_head"]))
    n_hands = int(round(count * cfg["share_hands"]))
    n_rest = count - n_head - n_hands
    n_lens = int(round(n_head * cfg["lens_share"]))
    add(lens_w, n_lens, K_LENS)
    add(head, n_head - n_lens, K_MAIN, iters=cfg.get("head_passes", 12))

    hw = np.zeros(shape, dtype=np.float32)
    hw[is_["hands"]] = (W["hands"] * (cfg["flat"][0] + cfg["flat"][1] * det))[is_["hands"]]
    hw[is_["keyboard"]] = W["keyboard"]
    n_kedge = int(round(n_hands * cfg["edge_share_hands"]))
    add(hw, n_hands - n_kedge)
    add(edge_sites(labels, norm, ["keyboard"], S), n_kedge, K_EDGE)

    rw = np.zeros(shape, dtype=np.float32)
    cloth_tf = td["cloth"][0] + (1 - td["cloth"][0]) * norm
    rw[cloth] = (W["body"] * (0.7 + det) * cloth_tf)[cloth]
    shoes = cloth & poly(shape, cfg["shoe_region"], S) & (tone["lum"] > 0.5)
    rw[shoes] = W["shoes"] * (1.0 + det[shoes])
    rw[neck] = W["neck"] * (1.0 + det[neck])
    rw[is_["chair"]] = W["chair"]
    rw[is_["desk"]] = np.where(norm < 0.35, W["desk_dark"], W["desk"])[is_["desk"]]
    rw[is_["monitor"]] = W["monitor"]
    rw[is_["phone"]] = W["phone"]
    n_edge = int(round(n_rest * cfg["edge_share_rest"]))
    n_line = int(round(n_rest * cfg["line_share_rest"]))
    add(rw, n_rest - n_edge - n_line)

    # Furniture keeps its outlines.
    add(edge_sites(labels, norm, ["chair", "desk", "monitor", "phone"], S), n_edge, K_EDGE)

    # The body's outline is its rim light; the shoes also get their seams and soles.
    body_outline = is_["body"] & ~erode(solid, 1)
    bw = edge_sites(labels, tone["lum"], ["body"], S) * dilate(shoes, 2 * S) * 0.6
    bw[body_outline] = 1.0
    line_b = np.where(dilate(body_outline, S), rim_tone(facing, cfg), cfg["seam_tone"])
    add(bw.astype(np.float32), n_line, K_LINE, line_b.astype(np.float32))

    return {"x": np.concatenate(xs), "y": np.concatenate(ys), "kind": np.concatenate(kinds),
            "line": np.concatenate(lines)}


def hilbert(x: np.ndarray, y: np.ndarray, bits: int = 12) -> np.ndarray:
    """Position along a Hilbert curve, so neighbours in the file are neighbours in space."""
    n = 1 << bits
    x = np.clip((x * n).astype(np.int64), 0, n - 1)
    y = np.clip((y * n).astype(np.int64), 0, n - 1)
    d = np.zeros_like(x)
    s = n >> 1
    while s > 0:
        rx = ((x & s) > 0).astype(np.int64)
        ry = ((y & s) > 0).astype(np.int64)
        d += s * s * ((3 * rx) ^ ry)
        flip = (ry == 0) & (rx == 1)
        x = np.where(flip, s - 1 - x, x)
        y = np.where(flip, s - 1 - y, y)
        swap = ry == 0
        x, y = np.where(swap, y, x), np.where(swap, x, y)
        x &= s - 1
        y &= s - 1
        s >>= 1
    return d


def depth_map(labels: np.ndarray, norm: np.ndarray, S: float) -> np.ndarray:
    """A small made-up depth, -1..1, for parallax. Nearer is larger."""
    def dome(sel: np.ndarray) -> np.ndarray:
        d = cv2.distanceTransform(sel.astype(np.uint8), cv2.DIST_L2, 5)
        return np.sqrt(d / max(float(d.max()), 1.0))

    is_ = {g: labels == G[g] for g in GROUPS}
    z = np.zeros(labels.shape, dtype=np.float32)
    base = {"face": 0.25, "hair": 0.15, "lenses": 0.3, "hands": 0.2, "body": 0.1, "chair": -0.05,
            "desk": 0.0, "keyboard": 0.12, "phone": 0.0, "monitor": -0.25}
    slope = -0.5 * (np.arange(labels.shape[1], dtype=np.float32) / labels.shape[1] - 0.5)
    for g, b in base.items():
        if is_[g].any():
            z[is_[g]] = (b + 0.25 * dome(is_[g]) + slope[None, :])[is_[g]]
    z = blur(z, 2.0 * S) + 0.06 * (norm - 0.5)
    z[is_["lenses"]] += 0.06
    return np.clip(z, -1.0, 1.0)


def q8(v: np.ndarray) -> np.ndarray:
    """Round to what one byte can hold, so sizes are worked out from the stored strength."""
    return np.round(np.clip(v, 0.0, 1.0) * 255.0) / 255.0


def finish_points(pts: dict, labels: np.ndarray, tone: dict, cfg: dict,
                  size_hw: tuple[int, int]) -> dict:
    """The desk scene's points as they are stored: group, strength on both themes, size, depth."""
    S = cfg["scale"]
    h, w = size_hw
    x, y, kind, line = pts["x"], pts["y"], pts["kind"].copy(), pts["line"]
    dark, light = tone["dark"], tone["light"]

    px = np.clip((x * S).astype(int), 0, labels.shape[1] - 1)
    py = np.clip((y * S).astype(int), 0, labels.shape[0] - 1)
    group = labels[py, px].copy()
    if (group == NONE).any():
        sys.exit("A point landed outside the mask.")
    sized_group = np.isin(group, [G[g] for g in SIZED_GROUPS])
    # Fill points take their kind from the group they landed in.
    kind[kind == -1] = np.where(sized_group[kind == -1], K_MAIN, K_FLAT)
    # An outline point of the body is a line of rim light; other outlines stay as they were.
    kind[(kind == K_EDGE) & sized_group] = K_LINE
    is_lens = kind == K_LENS
    if (is_lens != (group == G["lenses"])).any():
        sys.exit("A point is on the wrong side of a lens edge.")

    # Each dot stands for a small patch, so it takes the average tone of about that
    # patch (finer on the head, coarser elsewhere) instead of one noisy pixel. The
    # average is taken inside the subject and never across a lens edge.
    mask = (labels != NONE).astype(np.float32)
    lens = (labels == G["lenses"]).astype(np.float32)
    fine = np.isin(group, [G[g] for g in ("face", "lenses", "hands")])
    in_hair = group == G["hair"]
    bd = np.zeros(len(x), dtype=np.float32)
    bl = np.zeros(len(x), dtype=np.float32)
    for sel, sigma, within in ((fine & ~is_lens, cfg["tone_blur"][0], mask - lens),
                               (in_hair, cfg.get("hair_blur", cfg["tone_blur"][0]), mask - lens),
                               (~fine & ~in_hair, cfg["tone_blur"][1], mask - lens),
                               (is_lens, cfg["tone_blur"][0], lens)):
        if not sel.any():
            continue
        weight = np.maximum(blur(within, sigma * S), 1e-3)
        bd[sel] = sample(blur(dark * within, sigma * S) / weight, x[sel], y[sel], S)
        bl[sel] = sample(blur(light * within, sigma * S) / weight, x[sel], y[sel], S)

    # Clear lenses: a lens point is violet only where the photo is violet. The others
    # are face points seen through the glass.
    t = cfg["lens_clear"]
    # The more violet the photo is at a point, the likelier the point is violet, so the
    # reflection fades into the skin instead of ending at a line.
    chance = smoothstep(t["violet"][0], t["violet"][1], sample(tone["violet"], x, y, S))
    violet = np.random.default_rng(SEED + 7).random(len(x)) < chance
    group[is_lens & ~violet] = G["face"]
    bd = np.where(is_lens & violet, np.clip(bd * (1.0 + t["violet_lift"]), 0, 1), bd)

    # Spacing: how far each dot is from its three nearest neighbours.
    xy = np.stack([x, y], axis=1)
    dist, _ = cKDTree(xy).query(xy, k=4, workers=-1)
    spacing = dist[:, 1:].mean(axis=1)

    # Lines.
    is_line = kind == K_LINE
    bd = np.where(is_line, line, bd)
    edge = kind == K_EDGE
    et = cfg.get("edge_tone")
    if edge.any():
        bd = np.where(edge, np.maximum(bd, et["dark"]), bd)
        bl = np.where(edge, np.maximum(bl, et["light"]), bl)

    # Skin, hair and cloth: from the tone wanted to the dot strength that shows it.
    by_tone = np.isin(group, [G[g] for g in SIZED_GROUPS]) & ~is_line
    by_tone |= is_lens
    bd = np.where(by_tone, strength_for(bd, "dark"), bd)
    bl = np.where(by_tone, strength_for(bl, "light"), bl)
    bd, bl = q8(bd), q8(bl)
    if is_line.any():
        # A line dot has a set width on the dark theme and is a little wider on the light one.
        bl = np.where(is_line, q8(uncover(np.minimum(cover(bd) * cfg["line_light"], 0.97))), bl)

    sized = np.isin(group, [G[g] for g in SIZED_GROUPS])
    cell = np.clip(spacing, 0.3, cfg["cell_max"])
    # The caps are for dots that show on the dark theme. A dot that only shows on the light
    # theme has no neighbours there to match.
    hidden = bd <= 0.0
    for g, cap in cfg.get("cell_caps", {}).items():
        cell = np.where((group == G[g]) & ~hidden, np.minimum(cell, cap), cell)
    cell = np.where(hidden, np.minimum(cell, cfg.get("hidden_cap", cfg["cell_max"])), cell)
    cell = np.where(is_line, cfg["line_dot"] / (COVER["fill"] * cover(bd)), cell)
    diam = cell * COVER["fill"] * cover(bd)       # dark theme
    diam_light = cell * COVER["fill"] * cover(bl)
    # Groups with an even dot size.
    flat_cover = np.array([cfg["cover"].get(g, 0.95) for g in GROUPS])[group]
    even = np.clip(spacing * flat_cover, 0.6, cfg["max_dot"])
    if edge.any():
        even = np.where(edge, np.minimum(np.maximum(spacing * 0.95, 1.0), cfg["edge_dot"]), even)
    # Violet reflection dots shrink with their tone like the face dots around them.
    even = np.where(is_lens, cell * COVER["fill"] * cover(bd), even)
    diam = np.where(sized, diam, even)
    diam_light = np.where(sized, diam_light, even)

    depth = sample(depth_map(labels, tone["dark"], S), x, y, S)

    # Lenses first, then by group, and along a Hilbert curve inside each group.
    rank = np.array([ORDER.index(g) for g in GROUPS])[group]
    order = np.lexsort((hilbert(x / w, y / h), rank))
    return {
        "x": x[order], "y": y[order], "diam": diam[order], "diam_light": diam_light[order],
        "dark": bd[order], "light": bl[order], "depth": depth[order], "group": group[order],
        "kind": kind[order], "in_lens": is_lens[order], "w": w, "h": h,
    }


# --------------------------------------------------------------------------
# Furniture: straight edges
# --------------------------------------------------------------------------

def fit_lines(edge: np.ndarray, tol: float, gap: float, shortest: float, rng: np.random.Generator) -> list[np.ndarray]:
    """Straight lines through the pixels of `edge`, longest first. Each is its two ends, x then y,
    in pixels of the grid. All lengths are in those pixels.

    A line is the longest unbroken run of edge pixels that lie within `tol` of one straight line,
    fitted to them by least squares. It is taken out and the next is looked for, until none is as
    long as `shortest`. What is left over is the edge's curves and its noise, and is not drawn."""
    ys, xs = np.nonzero(edge)
    pts = np.stack([xs, ys], axis=1).astype(np.float64) + 0.5
    if len(pts) < 2:
        return []
    tree = cKDTree(pts)
    left = np.ones(len(pts), dtype=bool)

    def run(origin: np.ndarray, d: np.ndarray, idx: np.ndarray) -> np.ndarray:
        """The unbroken run, among the points `idx`, along the line through `origin` in direction `d`."""
        rel = pts[idx] - origin
        on = np.abs(rel[:, 1] * d[0] - rel[:, 0] * d[1]) <= tol
        cand = idx[on]
        if len(cand) < 2:
            return cand
        t = rel[on] @ d
        order = np.argsort(t)
        ts = t[order]
        k = int(np.clip(np.searchsorted(ts, 0.0), 1, len(ts) - 1))
        if min(abs(ts[k]), abs(ts[k - 1])) > gap:
            return cand[:0]
        breaks = np.nonzero(np.diff(ts) > gap)[0]          # a break lies after each of these
        before = breaks[breaks < k - 1] if abs(ts[k - 1]) <= gap else breaks[breaks < k]
        lo = int(before.max()) + 1 if len(before) else 0
        after = breaks[breaks >= (k - 1 if abs(ts[k - 1]) <= gap else k)]
        hi = int(after.min()) if len(after) else len(ts) - 1
        return cand[order[lo:hi + 1]]

    def fit(members: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        c = pts[members].mean(axis=0)
        _, _, vt = np.linalg.svd(pts[members] - c, full_matrices=False)
        return c, vt[0]

    def grow(seed: int, idx: np.ndarray):
        """The line through one edge pixel: its direction from the pixels around it, then fitted twice to its run."""
        near = [j for j in tree.query_ball_point(pts[seed], 6.0 * tol + 4.0) if left[j]]
        if len(near) < 4:
            return None
        c, d = fit(np.array(near))
        members = run(pts[seed], d, idx)
        for _ in range(2):
            if len(members) < 4:
                return None
            c, d = fit(members)
            origin = pts[members[np.argmin(np.abs((pts[members] - c) @ d))]]
            members = run(origin, d, idx)
        if len(members) < 4:
            return None
        c, d = fit(members)
        t = (pts[members] - c) @ d
        return float(t.max() - t.min()), members, c, d, float(t.min()), float(t.max())

    lines = []
    misses = 0
    while left.sum() >= 4:
        idx = np.nonzero(left)[0]
        # A few hundred pixels at a time are tried as the start of a line. Near the end every one is.
        seeds = idx if len(idx) <= 400 or misses else rng.choice(idx, size=400, replace=False)
        best = None
        for seed in seeds:
            got = grow(int(seed), idx)
            if got and (best is None or got[0] > best[0]):
                best = got
        if best is None or best[0] < shortest:
            if misses or len(idx) <= 400:
                break
            misses += 1
            continue
        misses = 0
        _, members, c, d, t0, t1 = best
        lines.append(np.array([c + d * t0, c + d * t1]))
        left[members] = False
        # What is left beside the line is its own fringe, and would only make a second line of it.
        rel = pts[idx] - c
        along = rel @ d
        beside = (np.abs(rel[:, 1] * d[0] - rel[:, 0] * d[1]) <= tol + 1.0) & (along >= t0 - 1.0) & (along <= t1 + 1.0)
        left[idx[beside]] = False
    return lines


def join_lines(lines: list[np.ndarray], reach: float, shortest: float) -> tuple[list[np.ndarray], list[list[bool]]]:
    """Joins lines into clean corners. Two lines that would cross within `reach` of an end of each
    are both taken to that point. A line that would run into the side of another within `reach` of
    its end is taken to it. Then one of two lines that lie along each other is dropped, and any line
    left shorter than `shortest`. Returns the lines and, for each end, whether it stops at another line."""
    lines = [line.copy() for line in lines]
    n = len(lines)
    met = [[False, False] for _ in range(n)]

    def crossing(a: np.ndarray, b: np.ndarray):
        da, db = a[1] - a[0], b[1] - b[0]
        den = da[0] * db[1] - da[1] * db[0]
        if abs(den) < 0.26 * np.hypot(*da) * np.hypot(*db):      # nearer than 15 degrees to parallel
            return None
        t = ((b[0][0] - a[0][0]) * db[1] - (b[0][1] - a[0][1]) * db[0]) / den
        return a[0] + da * t

    # Corners: the nearest pairs first, and each end once.
    pairs = []
    for i in range(n):
        for j in range(i + 1, n):
            x = crossing(lines[i], lines[j])
            if x is None:
                continue
            di = np.hypot(*(lines[i] - x).T)
            dj = np.hypot(*(lines[j] - x).T)
            ei, ej = int(np.argmin(di)), int(np.argmin(dj))
            if di[ei] <= reach and dj[ej] <= reach:
                pairs.append((di[ei] + dj[ej], i, ei, j, ej, x))
    corner = [[False, False] for _ in range(n)]
    for _, i, ei, j, ej, x in sorted(pairs, key=lambda pair: pair[0]):
        if corner[i][ei] or corner[j][ej]:
            continue
        lines[i][ei] = x
        lines[j][ej] = x
        corner[i][ei] = corner[j][ej] = True
    # An end that stops at the side of another line.
    for i in range(n):
        for e in (0, 1):
            if corner[i][e]:
                continue
            best = None
            for j in range(n):
                if j == i:
                    continue
                x = crossing(lines[i], lines[j])
                if x is None:
                    continue
                dj = lines[j][1] - lines[j][0]
                along = (x - lines[j][0]) @ dj / (dj @ dj)
                far = float(np.hypot(*(lines[i][e] - x)))
                if 0.0 <= along <= 1.0 and far <= 0.7 * reach and (best is None or far < best[0]):
                    best = (far, x)
            if best:
                lines[i][e] = best[1]
                met[i][e] = True
    # Two lines along each other, as the two sides of one thin stroke give: the longer stays.
    length = [float(np.hypot(*(line[1] - line[0]))) for line in lines]
    keep = [l >= shortest for l in length]
    for i in sorted(range(n), key=lambda k: -length[k]):
        if not keep[i]:
            continue
        d = (lines[i][1] - lines[i][0]) / length[i]
        for j in range(n):
            if j == i or not keep[j] or length[j] > length[i]:
                continue
            rel = lines[j] - lines[i][0]
            off = np.abs(rel[:, 1] * d[0] - rel[:, 0] * d[1])
            along = np.sort(rel @ d)
            shared = min(along[1], length[i]) - max(along[0], 0.0)
            if off.max() <= 0.3 * reach and shared >= 0.6 * length[j]:
                keep[j] = False
    return [lines[i] for i in range(n) if keep[i]], [met[i] for i in range(n) if keep[i]]


def chain_lines(lines: list[np.ndarray], met: list[list[bool]]) -> list[dict]:
    """Lines that share an end become one path through their corners. Each path is its points, whether
    it closes on itself, and for each of its two ends whether it stops at another line."""
    key = lambda point: (round(float(point[0]), 3), round(float(point[1]), 3))
    ends: dict[tuple, list[tuple[int, int]]] = {}
    for i, line in enumerate(lines):
        for e in (0, 1):
            ends.setdefault(key(line[e]), []).append((i, e))
    used = [False] * len(lines)
    paths = []

    def walk(i: int, e: int) -> tuple[list[np.ndarray], bool, bool]:
        """From end `e` of line `i` onward through corners of two. Returns the points, whether it came back, and how it stopped."""
        points = [lines[i][e], lines[i][1 - e]]
        used[i] = True
        at, end = i, 1 - e
        while True:
            others = [o for o in ends[key(lines[at][end])] if o[0] != at]
            if len(others) != 1 or len(ends[key(lines[at][end])]) != 2:
                return points, False, met[at][end]
            nxt, ne = others[0]
            if used[nxt]:
                return points, nxt == i, False
            used[nxt] = True
            points.append(lines[nxt][1 - ne])
            at, end = nxt, 1 - ne

    # Paths with a free end first, from that end. What is left are closed loops.
    for i in range(len(lines)):
        for e in (0, 1):
            if not used[i] and len(ends[key(lines[i][e])]) != 2:
                points, _, stops = walk(i, e)
                paths.append({"points": np.array(points), "closed": False, "met": [met[i][e], stops]})
    for i in range(len(lines)):
        if not used[i]:
            points, closed, _ = walk(i, 0)
            paths.append({"points": np.array(points[:-1] if closed else points), "closed": closed, "met": [False, False]})
    return paths


def smooth_outlines(region: np.ndarray, zone: np.ndarray, sigma: float, shortest: float,
                    rough: np.ndarray | None = None, coarse: float = 0.0,
                    whole: np.ndarray | None = None) -> list[dict]:
    """The outline of `region` where it lies in `zone`, as smooth paths: nicks and spurs narrower
    than `sigma` are taken out of the region, then each outline is followed pixel by pixel,
    averaged along its length, and cut where it leaves the zone.

    Where the outline runs through `rough` it is averaged over `coarse` instead: there it is not an
    edge of the mask but a border between two groups, which is only roughly known. The one average
    passes into the other gradually. `whole`, if given, is filled with what the smooth outlines enclose."""
    r = int(round(sigma))
    region = np.where(zone, open_(close_(region, r), r), region)
    contours, _ = cv2.findContours(region.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    paths = []
    loops = []
    for contour in contours:
        raw = contour[:, 0, :].astype(np.float64) + 0.5
        if len(raw) < 2 * shortest:
            continue
        inside = zone[contour[:, 0, 1], contour[:, 0, 0]]
        smooth = gaussian_filter1d(raw, sigma, axis=0, mode="wrap")
        if rough is not None:
            share = rough[contour[:, 0, 1], contour[:, 0, 0]].astype(np.float64)
            if share.any():
                share = np.clip(gaussian_filter1d(share, coarse, mode="wrap"), 0.0, 1.0)[:, None]
                smooth = smooth * (1.0 - share) + gaussian_filter1d(raw, coarse, axis=0, mode="wrap") * share
        loops.append(smooth)
        if not inside.any():
            continue
        if inside.all():
            paths.append({"points": smooth, "closed": True, "met": [False, False]})
            continue
        # Start where the outline is outside the zone, so no run inside it is cut in two.
        start = int(np.argmin(inside))
        inside = np.roll(inside, -start)
        smooth = np.roll(smooth, -start, axis=0)
        edges = np.flatnonzero(np.diff(np.concatenate([[False], inside, [False]]).astype(np.int8)))
        for a, b in zip(edges[::2], edges[1::2]):
            if b - a >= shortest:
                paths.append({"points": smooth[a:b], "closed": False, "met": [False, False]})
    if whole is not None:
        # Even-odd: an outline inside another is a hole in it.
        cv2.fillPoly(whole, [np.round(loop * 16).astype(np.int32) for loop in loops], 1, lineType=cv2.LINE_8, shift=4)
    return paths


def path_length(path: dict) -> tuple[np.ndarray, float]:
    """How far along the path each of its points is, and how long it is."""
    points = path["points"]
    if path["closed"]:
        points = np.concatenate([points, points[:1]])
    steps = np.hypot(*np.diff(points, axis=0).T)
    return np.concatenate([[0.0], np.cumsum(steps)]), float(steps.sum())


def dots_on(path: dict, spacing: float, count_only: bool = False):
    """Dots along a path, `spacing` apart, measured along it. A closed path takes the whole number
    of dots nearest to that. An open one has them centred between its ends, and they keep half a
    space clear of an end that stops at another line, whose own dots are there."""
    marks, total = path_length(path)
    if path["closed"]:
        n = max(int(round(total / spacing)), 3)
        at = (np.arange(n) + 0.5) * total / n
    else:
        m0, m1 = (0.5 * spacing if met else 0.0 for met in path["met"])
        room = total - m0 - m1
        if room < 0:
            return 0 if count_only else np.zeros((0, 2))
        n = int(np.floor(room / spacing + 1e-9)) + 1
        at = m0 + (room - (n - 1) * spacing) / 2.0 + np.arange(n) * spacing
    if count_only:
        return n
    points = path["points"]
    if path["closed"]:
        points = np.concatenate([points, points[:1]])
    return np.stack([np.interp(at, marks, points[:, 0]), np.interp(at, marks, points[:, 1])], axis=1)


def furniture_paths(labels: np.ndarray, tone: dict, cfg: dict) -> list[dict]:
    """The clean edges of the furniture, as paths on the working grid, each with its group."""
    S, t = cfg["scale"], cfg["straight"]
    shape = labels.shape
    curved = poly(shape, cfg[t["curved"]], S)
    rng = np.random.default_rng(SEED + 11)
    paths = []
    owned = np.isin(labels, [G[g] for g in t["apart"]])
    # Him, grown by a pixel of the photo: an edge pixel in here runs along his outline.
    figure = dilate(np.isin(labels, [G[g] for g in ("body", "hands", "face", "hair", "lenses")]), S)
    for group in t["groups"]:
        sel = labels == G[group]
        sites = edge_sites(labels, tone["norm"], [group], S)
        outline = sites >= 1.0
        edge = outline if group in t["outline"] else sites > 0
        # An edge against something that has its own outline, or against furniture already drawn, is that thing's.
        edge = edge & ~dilate(owned, 1)
        zone = curved if group == "chair" else np.zeros(shape, dtype=bool)
        lines = fit_lines(edge & ~zone, t["tolerance"] * S, t["gap"] * S, t["shortest"] * S, rng)

        def along_him(line: np.ndarray) -> bool:
            """Whether most of a line lies along his outline."""
            n = max(int(np.hypot(*(line[1] - line[0]))), 2)
            at = np.linspace(line[0], line[1], n).astype(int)
            return bool(figure[np.clip(at[:, 1], 0, shape[0] - 1), np.clip(at[:, 0], 0, shape[1] - 1)].mean() > 0.5)

        lines = [line for line in lines if np.hypot(*(line[1] - line[0])) >= t["against"] * S or not along_him(line)]
        lines, met = join_lines(lines, t["corner"] * S, t["shortest"] * S)
        found = chain_lines(lines, met)
        if zone.any():
            found += smooth_outlines(sel, zone & ~dilate(owned, 1), t["smooth"] * S, t["shortest"] * S)
        for path in found:
            path["group"] = group
        paths += found
        owned |= sel
    return paths


def straighten_furniture(P: dict, labels: np.ndarray, tone: dict, cfg: dict, debug: bool = False) -> dict:
    """Redraws the furniture's edges from clean geometry. The dots that stippled its outlines are
    taken away, and as many are set along the fitted lines, at one spacing. Fill dots that would
    touch a line give way to it too, and so do the rim-light dots that lay on the furniture's
    edges and not on him. Every other point is left exactly as it was: nothing on his face, hair,
    hands or body, and nothing of the keyboard or the phone, moves or changes."""
    S, t = cfg["scale"], cfg["straight"]
    paths = furniture_paths(labels, tone, cfg)
    furniture = np.isin(P["group"], [G[g] for g in t["groups"]])
    old = furniture & (P["kind"] == K_EDGE)

    # Fill dots whose rim comes within `clear` of a line, nearest first.
    dense = np.concatenate([dots_on(path, 0.5) for path in paths]) / S
    near, _ = cKDTree(dense).query(np.stack([P["x"], P["y"]], axis=1))
    gives = np.flatnonzero(furniture & (P["kind"] == K_FLAT) & (near - P["diam"] / 2.0 <= t["clear"]))
    gives = gives[np.argsort(near[gives], kind="stable")]
    # Rim-light dots on the fringe of the mask around the furniture.
    is_body = labels == G["body"]
    px = np.clip((P["x"] * S).astype(int), 0, labels.shape[1] - 1)
    py = np.clip((P["y"] * S).astype(int), 0, labels.shape[0] - 1)
    figure = open_(is_body, int(round(t["thin"] * S / 2.0)))
    fringe = (P["group"] == G["body"]) & (P["kind"] == K_LINE) & ~figure[py, px] & (near <= t["fringe"])
    old_size = float(np.sqrt(np.square(P["diam"][old]).mean()))
    old = old | fringe

    # The one spacing at which the lines take the dots there are to give: found by halving.
    budget = int(old.sum()) + len(gives)
    count = lambda spacing: sum(dots_on(path, spacing * S, count_only=True) for path in paths)
    lo, hi = 0.2, 40.0
    if not count(lo) > budget >= count(hi):
        sys.exit("The furniture's lines cannot take the dots of its old outlines.")
    for _ in range(60):
        mid = (lo + hi) / 2.0
        lo, hi = (mid, hi) if count(mid) > budget else (lo, mid)
    spacing = hi
    placed = [dots_on(path, spacing * S) / S for path in paths]
    n = sum(len(xy) for xy in placed)
    # The count falls in steps as the spacing grows. What one step leaves over stays as fill: the
    # dots furthest from a line among those that were to give way.
    gives = gives[:n - int(old.sum())]
    drop = old.copy()
    drop[gives] = True
    assert n == int(drop.sum())

    xy = np.concatenate(placed)
    group = np.concatenate([np.full(len(dots), G[path["group"]]) for dots, path in zip(placed, paths)]).astype(P["group"].dtype)
    et = cfg["edge_tone"]
    # As large as the outline dots that went, taken together: the root of their mean square.
    diam = np.full(n, old_size)
    add = {
        "x": xy[:, 0], "y": xy[:, 1], "diam": diam, "diam_light": diam,
        "dark": np.full(n, q8(np.float64(et["dark"]))), "light": np.full(n, q8(np.float64(et["light"]))),
        "depth": sample(depth_map(labels, tone["dark"], S), xy[:, 0], xy[:, 1], S),
        "group": group, "kind": np.full(n, K_EDGE), "in_lens": np.zeros(n, dtype=bool),
    }
    out = {k: np.concatenate([P[k][~drop], add[k].astype(P[k].dtype)]) for k in add}
    # The same order as before: by group, and along a Hilbert curve inside each. A stable sort,
    # so points that were not touched keep their places among themselves.
    rank = np.array([ORDER.index(g) for g in GROUPS])[out["group"]]
    order = np.lexsort((hilbert(out["x"] / P["w"], out["y"] / P["h"]), rank))
    out = {k: v[order] for k, v in out.items()}
    out["w"], out["h"] = P["w"], P["h"]
    # What his outline is drawn with as well: see outline_body.
    out["line"] = {"spacing": spacing, "dot": old_size}
    if out["diam"].max() != P["diam"].max():
        sys.exit("The largest dot changed, so stored sizes would be scaled differently.")

    lengths = [path_length(path)[1] / S for path in paths]
    print(f"  furniture: {len(paths)} paths, {sum(lengths):.0f} px of edge, {n} dots {spacing:.3f} px apart and "
          f"{diam[0]:.2f} px across; replaced {int(old.sum()) - int(fringe.sum())} outline dots, {len(gives)} fill dots "
          f"and {int(fringe.sum())} rim-light dots that lay on the furniture")
    if debug:
        save_furniture(paths, labels, out, cfg, np.stack([P["x"][fringe], P["y"][fringe]], axis=1))
    return out


def save_furniture(paths: list[dict], labels: np.ndarray, P: dict, cfg: dict, fringe: np.ndarray) -> None:
    """The fitted edges over the groups, and the new dots, for checking by eye. In magenta, the
    rim-light dots that were taken off the furniture's edges."""
    S = cfg["scale"]
    k = 2
    img = np.zeros(labels.shape + (3,), dtype=np.uint8)
    for g, c in (("chair", (60, 40, 20)), ("desk", (20, 40, 70)), ("monitor", (25, 60, 35)), ("body", (40, 40, 40)),
                 ("hands", (70, 50, 40)), ("keyboard", (60, 20, 60)), ("phone", (20, 60, 60)), ("face", (70, 60, 50)),
                 ("hair", (30, 30, 30)), ("lenses", (50, 40, 80))):
        img[labels == G[g]] = c
    img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_NEAREST)
    for path in paths:
        points = np.round(path["points"] * k * 16).astype(np.int32)
        cv2.polylines(img, [points], path["closed"], (255, 80, 80), 1, lineType=cv2.LINE_AA, shift=4)
    furniture = np.isin(P["group"], [G[g] for g in cfg["straight"]["groups"]])
    for x, y, d, kind in zip(P["x"][furniture], P["y"][furniture], P["diam"][furniture], P["kind"][furniture]):
        colour = (255, 220, 80) if kind == K_EDGE else (235, 235, 235)
        cv2.circle(img, (int(round(x * S * k * 16)), int(round(y * S * k * 16))), int(round(d * S * k * 8)), colour, -1,
                   lineType=cv2.LINE_AA, shift=4)
    for x, y in fringe:
        cv2.circle(img, (int(round(x * S * k * 16)), int(round(y * S * k * 16))), int(round(S * k * 8)), (255, 0, 255), 1,
                   lineType=cv2.LINE_AA, shift=4)
    Image.fromarray(img).save(PREVIEW_DIR / "desk-furniture.png")


# --------------------------------------------------------------------------
# His body: one clean outline
# --------------------------------------------------------------------------

def stamp(shape: tuple[int, int], x: np.ndarray, y: np.ndarray, radius: float, S: int) -> np.ndarray:
    """Discs of `radius` around points, both in source pixels, drawn on the working grid."""
    m = np.zeros(shape, dtype=np.uint8)
    r = int(round(radius * S * 16))
    for cx, cy in zip(np.round(x * S * 16).astype(np.int64), np.round(y * S * 16).astype(np.int64)):
        cv2.circle(m, (int(cx), int(cy)), r, 1, -1, lineType=cv2.LINE_8, shift=4)
    return m.astype(bool)


def body_paths(P: dict, labels: np.ndarray, cfg: dict) -> tuple[list[dict], np.ndarray]:
    """The outline of his body as smooth paths on the working grid, and what they enclose.

    The body is its label without the fringe the mask leaves around the furniture. Its outline is
    followed all the way round: against the open ground, and against the chair he sits in front of.
    It is left out where he meets his own face, hair or hands, which are drawn as they were, and
    where the desk or the monitor passes in front of him: that edge is theirs."""
    S, t = cfg["scale"], cfg["outline"]
    shape = labels.shape
    figure = drop_small(open_(labels == G["body"], int(round(t["thin"] * S / 2.0))), int(t["least"] * S * S))
    lit, shade = poly(shape, t["lit"], S), poly(shape, t["shade"], S)
    figure = (figure | (lit & np.isin(labels, [G[g] for g in t["behind"]]))) & ~shade
    reach = int(round(t["near"] * S))
    taken = dilate(np.isin(labels, [G[g] for g in t["own"] + t["kept"] + t["front"]]), reach)
    taken |= dilate(poly(shape, cfg[t["skin"]], S), reach)
    front = np.isin(P["group"], [G[g] for g in t["front"]]) & (P["kind"] == K_EDGE)
    taken |= stamp(shape, P["x"][front], P["y"][front], t["near"], S)
    rough = dilate(np.isin(labels, [G[g] for g in t["behind"]]) | lit | shade, reach)
    whole = np.zeros(shape, dtype=np.uint8)
    paths = smooth_outlines(figure, ~taken, t["smooth"] * S, t["shortest"] * S, rough, t["coarse"] * S, whole)
    for path in paths:
        path["group"] = "body"
    return paths, whole.astype(bool)


def outline_body(P: dict, labels: np.ndarray, tone: dict, cfg: dict, debug: bool = False) -> dict:
    """Draws his body's outline as one crisp line: back, shoulders, arms, the front of his torso,
    trousers, legs and shoes. Its dots are set along the smoothed outline at the spacing of the
    furniture's lines and are of their size, and each has the strength the rim light had there.

    There are as many points as before. The uneven dots that marked his edge all go into the line.
    So do the dots that drew the chair's edge where he sits against it: that edge is his outline.
    The rest come out of his fill: the dots the line leaves outside it or passes through, the
    farthest out first. A dot the line still touches after that moves in from it by a pixel or so.
    Everything else is left exactly as it was: the fill and its shading inside the outline, the
    seams of his shoes, and every point of his face, hair, lenses and hands."""
    S, t = cfg["scale"], cfg["outline"]
    spacing, dot = P["line"]["spacing"], P["line"]["dot"]
    paths, inside = body_paths(P, labels, cfg)
    placed = [dots_on(path, spacing * S) / S for path in paths]
    xy = np.concatenate(placed)
    n = len(xy)
    at0 = np.stack([P["x"], P["y"]], axis=1)

    px = np.clip((P["x"] * S).astype(int), 0, labels.shape[1] - 1)
    py = np.clip((P["y"] * S).astype(int), 0, labels.shape[0] - 1)
    body = P["group"] == G["body"]
    dense = np.concatenate([dots_on(path, 0.5) for path in paths]) / S
    line = cKDTree(dense)
    near, _ = line.query(np.stack([P["x"], P["y"]], axis=1))

    # The old edge: line dots along the edge of the mask. Those round the bare skin of his neck stay.
    edge_of_mask = dilate((labels == G["body"]) & ~erode(labels != NONE, 1), int(round(t["rim"] * S)))
    skin = dilate(poly(labels.shape, cfg[t["skin"]], S), int(round(t["near"] * S)))
    rim = body & (P["kind"] == K_LINE) & edge_of_mask[py, px] & ~skin[py, px]
    # The chair's edge where it runs along him, or is drawn inside his outline.
    behind = np.isin(P["group"], [G[g] for g in t["behind"]]) & (P["kind"] == K_EDGE)
    behind &= (near <= t["near"]) | inside[py, px]
    drop = rim | behind
    short = n - int(drop.sum())
    if short < 0:
        sys.exit("His outline is shorter than the dots that marked his edge before.")
    # Then the dots of his that the line leaves outside it or passes through, the farthest out first.
    # Seams of the shoes that lie along their edge are among them.
    his = body & ~drop & ~skin[py, px]
    out_by = np.where(inside[py, px], -near, near) + P["diam"] / 2.0      # how far a dot's rim reaches past the line
    gives = np.flatnonzero(his & (out_by >= -t["clear"]))
    gives = gives[np.argsort(-out_by[gives], kind="stable")][:short]
    drop[gives] = True
    # If the line needs more than that, the fill is thinned where it is most crowded for its size.
    thinned = 0
    fill = np.flatnonzero(his & ~drop & (P["kind"] == K_MAIN))
    while int(drop.sum()) < n:
        at = np.stack([P["x"][fill], P["y"][fill]], axis=1)
        dist, _ = cKDTree(at).query(at, k=3)
        cell = np.maximum(P["diam"][fill], 1e-6)
        worst = int(np.lexsort((dist[:, 2] / cell, dist[:, 1] / cell))[0])
        drop[fill[worst]] = True
        fill = np.delete(fill, worst)
        thinned += 1
    assert n == int(drop.sum())

    # Any dot of his the line still touches moves straight in from it, until its rim is clear.
    P = {**P, "x": P["x"].copy(), "y": P["y"].copy()}
    gy, gx = np.gradient(blur(inside.astype(np.float32), 2.0 * S))
    moved = np.zeros(len(near), dtype=bool)
    for _ in range(4):
        at = np.stack([P["x"], P["y"]], axis=1)
        near, j = line.query(at)
        ix = np.clip((P["x"] * S).astype(int), 0, labels.shape[1] - 1)
        iy = np.clip((P["y"] * S).astype(int), 0, labels.shape[0] - 1)
        touch = np.flatnonzero(his & ~drop & (np.where(inside[iy, ix], -near, near) + P["diam"] / 2.0 > -t["clear"]))
        if len(touch) == 0:
            break
        foot = dense[j[touch]]
        inward = np.stack([sample(gx, foot[:, 0], foot[:, 1], S), sample(gy, foot[:, 0], foot[:, 1], S)], axis=1)
        inward /= np.maximum(np.hypot(inward[:, 0], inward[:, 1]), 1e-9)[:, None]
        to = foot + inward * (t["clear"] + P["diam"][touch] / 2.0 + 0.05)[:, None]
        P["x"][touch], P["y"][touch] = to[:, 0], to[:, 1]
        moved[touch] = True
    moved_by = np.hypot(P["x"] - at0[:, 0], P["y"] - at0[:, 1])[moved] if moved.any() else np.zeros(1)

    lt = sample(rim_tone(tone["facing"], cfg), xy[:, 0], xy[:, 1], S)
    dark = q8(lt)
    # As any line dot of his: a set width on the dark theme, a little wider on the light one.
    light = q8(uncover(np.minimum(cover(dark) * cfg["line_light"], 0.97)))
    add = {
        "x": xy[:, 0], "y": xy[:, 1], "diam": np.full(n, dot), "diam_light": dot * cover(light) / cover(dark),
        "dark": dark, "light": light,
        "depth": sample(depth_map(labels, tone["dark"], S), xy[:, 0], xy[:, 1], S),
        "group": np.full(n, G["body"]), "kind": np.full(n, K_LINE), "in_lens": np.zeros(n, dtype=bool),
    }
    out = {k: np.concatenate([P[k][~drop], add[k].astype(P[k].dtype)]) for k in add}
    # The same order as before, and a stable sort, so untouched points keep their places among themselves.
    rank = np.array([ORDER.index(g) for g in GROUPS])[out["group"]]
    order = np.lexsort((hilbert(out["x"] / P["w"], out["y"] / P["h"]), rank))
    out = {k: v[order] for k, v in out.items()}
    out["w"], out["h"], out["line"] = P["w"], P["h"], P["line"]
    if out["diam"].max() != P["diam"].max():
        sys.exit("The largest dot changed, so stored sizes would be scaled differently.")

    length = sum(path_length(path)[1] for path in paths) / S
    print(f"  body outline: {len(paths)} paths, {length:.0f} px, {n} dots {spacing:.3f} px apart and {dot:.2f} px across; "
          f"took {int(rim.sum())} old edge dots, {int(behind.sum())} dots of the chair's edge along him, {len(gives)} "
          f"dots of his the line left out or crossed and {thinned} from crowded fill; moved {int(moved.sum())} dots in "
          f"by {moved_by.mean():.2f} px on average, {moved_by.max():.2f} px at most")
    if debug:
        save_outline(paths, labels, out, cfg, at0[drop])
    return out


def save_outline(paths: list[dict], labels: np.ndarray, P: dict, cfg: dict, gone: np.ndarray) -> None:
    """His outline over the groups, with his dots, for checking by eye. In magenta, the dots that went into it."""
    S = cfg["scale"]
    k = 2
    img = np.zeros(labels.shape + (3,), dtype=np.uint8)
    for g, c in (("chair", (60, 40, 20)), ("desk", (20, 40, 70)), ("monitor", (25, 60, 35)), ("body", (40, 40, 40)),
                 ("hands", (70, 50, 40)), ("keyboard", (60, 20, 60)), ("phone", (20, 60, 60)), ("face", (70, 60, 50)),
                 ("hair", (30, 30, 30)), ("lenses", (50, 40, 80))):
        img[labels == G[g]] = c
    img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_NEAREST)
    for path in paths:
        points = np.round(path["points"] * k * 16).astype(np.int32)
        cv2.polylines(img, [points], path["closed"], (255, 80, 80), 1, lineType=cv2.LINE_AA, shift=4)
    mark = lambda x, y, d, colour, width: cv2.circle(
        img, (int(round(x * S * k * 16)), int(round(y * S * k * 16))), int(round(d * S * k * 8)), colour, width,
        lineType=cv2.LINE_AA, shift=4)
    for x, y in gone:
        mark(x, y, 1.0, (255, 0, 255), 1)
    shown = np.isin(P["group"], [G[g] for g in ("body", "chair")])
    for x, y, d, kind, group in zip(P["x"][shown], P["y"][shown], P["diam"][shown], P["kind"][shown], P["group"][shown]):
        colour = (255, 220, 80) if kind == K_LINE else (150, 110, 60) if group == G["chair"] else (235, 235, 235)
        mark(x, y, d, colour, -1)
    Image.fromarray(img).save(PREVIEW_DIR / "desk-outline.png")


# --------------------------------------------------------------------------
# Output
# --------------------------------------------------------------------------

HEADER = struct.Struct("<4sHHIHHfH10x")   # 32 bytes
ATTRS = [("x", "uint16"), ("y", "uint16"), ("size", "uint8"), ("brightness", "uint8"),
         ("ink", "uint8"), ("depth", "int8"), ("group", "uint8")]


def write_bin(path: Path, P: dict) -> dict:
    n = len(P["x"])
    size_max = float(P["diam"].max() / P["h"])
    arrays = {
        "x": np.round(np.clip(P["x"] / P["w"], 0, 1) * 65535).astype("<u2"),
        "y": np.round(np.clip(P["y"] / P["h"], 0, 1) * 65535).astype("<u2"),
        "size": np.clip(np.round(P["diam"] / P["h"] / size_max * 255), 1, 255).astype(np.uint8),
        "brightness": np.clip(np.round(P["dark"] * 255), 0, 255).astype(np.uint8),
        "ink": np.clip(np.round(P["light"] * 255), 0, 255).astype(np.uint8),
        "depth": np.clip(np.round(P["depth"] * 127), -127, 127).astype(np.int8),
        "group": P["group"].astype(np.uint8),
    }
    blob = HEADER.pack(b"NRKP", 1, HEADER.size, n, P["w"], P["h"], size_max, len(GROUPS))
    offsets = {}
    for key, _ in ATTRS:
        offsets[key] = len(blob)
        blob += arrays[key].tobytes()
    blob += b"\0" * (-len(blob) % 4)
    path.write_bytes(blob)
    return {"sizeMax": size_max, "offsets": offsets, "bytes": len(blob)}


def read_bin(path: Path) -> dict:
    """Read a file back exactly as the site will, so renders come from the stored data."""
    blob = path.read_bytes()
    magic, version, hsize, n, w, h, size_max, _ = HEADER.unpack_from(blob, 0)
    assert magic == b"NRKP" and version == 1
    off = hsize
    out = {}
    for key, dtype in ATTRS:
        a = np.frombuffer(blob, dtype=np.dtype(dtype).newbyteorder("<"), count=n, offset=off)
        off += a.nbytes
        out[key] = a
    return {
        "x": out["x"] / 65535.0 * w, "y": out["y"] / 65535.0 * h,
        "diam": out["size"] / 255.0 * size_max * h,
        "dark": out["brightness"] / 255.0, "light": out["ink"] / 255.0,
        "depth": out["depth"] / 127.0, "group": out["group"].astype(np.uint8), "w": w, "h": h,
    }


def theme_diameter(P: dict, theme: str) -> np.ndarray:
    """Dot diameters for a theme, worked out from the stored values alone."""
    if theme == "dark":
        return P["diam"]
    sized = np.isin(P["group"], [G[g] for g in SIZED_GROUPS])
    return np.where(sized, P["diam"] * cover(P["light"]) / cover(P["dark"]), P["diam"])


def live_tone(s: np.ndarray) -> np.ndarray:
    """The dark theme's tone curve, tone() in lib/particles/shaders.ts: strengths above the middle
    rise toward full and those below sink."""
    return np.where(s < 0.5, 2.0 * s * s, 1.0 - 2.0 * np.square(1.0 - s))


def live_untone(t: np.ndarray) -> np.ndarray:
    """The inverse of live_tone."""
    return np.where(t < 0.5, np.sqrt(np.maximum(t, 0.0) / 2.0), 1.0 - np.sqrt(np.maximum(1.0 - t, 0.0) / 2.0))


def live_dark(P: dict, levels: dict) -> np.ndarray:
    """Dark strengths as the page weighs them before its tone curve: buildShape in lib/particles/shape.ts."""
    stored = P["dark"].astype(np.float64)
    furniture = np.isin(P["group"], [G[g] for g in LIVE["furniture"]])
    dark = np.where(furniture, stored * levels.get("furniture", LIVE["furniture_strength"]), stored)
    share = np.ones_like(stored)
    for name, value in levels.get("groups", {}).items():
        share[P["group"] == G[name]] = value
    foot = levels.get("foot")
    if foot:
        low = smoothstep(foot["from"], foot["to"], P["y"] / P["h"])
        share = np.where(P["group"] == G[foot["group"]], share * (1.0 + (foot["share"] - 1.0) * low), share)
    dark = np.where(share != 1.0, live_untone(live_tone(dark) * share), dark)
    rim = levels.get("rim")
    if rim:
        lift = 1.0 + rim["lift"] * smoothstep(rim["from"], rim["to"], stored)
        dark = np.where(P["group"] == G[rim["group"]], dark * lift, dark)
    return dark


def screen_light(P: dict) -> tuple[np.ndarray, np.ndarray]:
    """Per point, how much of the screen's light it catches and how much of the light's rim it is,
    both 0..1: sceneLife in lib/particles/scene.ts, step for step.

    The screen is the edge of the monitor on his side. Light from it falls off with distance, and
    what has to pass through him, or through the desk, is lost on the way. So the side of him that
    faces the screen is lit, his back and his legs are not, and the edges that face it get a rim."""
    t = LIVE["light"]
    aspect = P["w"] / P["h"]
    x, y, group = P["x"] / P["w"], P["y"] / P["h"], P["group"]
    light, rim = np.zeros(len(x)), np.zeros(len(x))
    monitor, face = group == G["monitor"], group == G["face"]
    if not monitor.any() or not face.any():
        return light, rim

    # The edge of the monitor on the side of his face, from its top to its bottom. The stand reaches
    # lower than the screen but lies further from him.
    middle = lambda sel: (x[sel].min() + x[sel].max()) / 2.0
    side = -1.0 if middle(monitor) > middle(face) else 1.0
    nearest = x[monitor].min() if side < 0 else x[monitor].max()
    edge = monitor & ((x - nearest) * -side <= t["screen_edge"])
    top, bottom = y[edge].min(), y[edge].max()
    ends = t["screen_ends"] * (bottom - top)
    ax, ay = (x[edge & (y <= top + ends)] * side).max() * side * aspect, top
    bx, by = (x[edge & (y >= bottom - ends)] * side).max() * side * aspect, bottom

    # What is solid, as a grid over the picture. Lengths across are in image heights, like those down.
    cell = t["cell"]
    cols, rows = int(np.ceil(aspect / cell)), int(np.ceil(1.0 / cell))
    solid = np.zeros((rows, cols), dtype=np.uint8)
    blocks = np.isin(group, [G[g] for g in t["solid"]])
    solid[np.minimum((y[blocks] / cell).astype(int), rows - 1), np.minimum((x[blocks] * aspect / cell).astype(int), cols - 1)] = 1
    solid = cv2.dilate(solid, np.ones((3, 3), dtype=np.uint8))

    # The nearest place on the screen's edge, and how much solid lies on the straight way there.
    px = x * aspect
    along = np.clip(((px - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0.0, 1.0)
    to_x, to_y = ax + (bx - ax) * along, ay + (by - ay) * along
    away = np.hypot(to_x - px, to_y - y)
    steps = np.floor(np.minimum(away, t["deepest"]) / cell).astype(int)
    met = np.zeros(len(x))
    for k in range(int(steps.max())):
        at = (k + 0.5) * cell / np.maximum(away, 1e-12)
        col = np.clip(np.floor((px + (to_x - px) * at) / cell).astype(int), 0, cols - 1)
        row = np.clip(np.floor((y + (to_y - y) * at) / cell).astype(int), 0, rows - 1)
        met += np.where(steps > k, solid[row, col], 0)
    inside = np.maximum(met * cell - t["skin"], 0.0)

    fall = 1.0 / (1.0 + np.square(away / t["reach"]))
    for name, (share, floor, soak, edge_share) in t["groups"].items():
        sel = group == G[name]
        light[sel] = share * fall[sel] * (floor + (1.0 - floor) * np.exp(-inside[sel] / soak))
        rim[sel] = edge_share * fall[sel] * np.exp(-inside[sel] / t["rim_depth"])
    # The edge of the monitor itself.
    line = np.exp(-np.square(away / t["screen_line"]))
    light[monitor], rim[monitor] = line[monitor], line[monitor]
    return light, rim


def render(P: dict, width: int, theme: str, levels: dict | None = None) -> np.ndarray:
    """Draw the points as antialiased discs, as the page draws them (see LIVE).

    Returns straight-alpha RGBA float, 0..1.
    """
    height = int(round(width * P["h"] / P["w"]))
    k = width / P["w"]
    lens = P["group"] == G["lenses"]
    scale = np.where(lens, min(LIVE["dot_scale"], LIVE["lens_scale"]), LIVE["dot_scale"])
    dark = live_dark(P, levels or {})
    if theme == "dark":
        scale = np.where(lens, scale, scale * (1.0 - LIVE["highlight_trim"] * smoothstep(0.6, 1.0, dark)))

    strength = (dark if theme == "dark" else P["light"]).astype(np.float64)
    ink = np.array(THEMES[theme]["ink"], dtype=np.float64) / 255.0
    colour = np.tile(ink, (len(strength), 1))
    if theme == "dark":
        toned = live_tone(strength)
        held = np.isin(P["group"], [G[g] for g in LIVE["held_dark"]])
        strength = np.where(lens, strength, np.where(held, np.minimum(strength, toned), toned))
        peak = np.array(LIVE["peak"], dtype=np.float64) / 255.0
        t = smoothstep(0.5, 1.0, strength)[:, None]
        colour = ink * (1.0 - t) + peak * t
    # On paper there is no violet: his lenses are ink like the rest of him.
    violet = ink if theme == "light" else np.array(VIOLET, dtype=np.float64) / 255.0
    colour[lens] = violet
    if theme == "light":
        # Violet cannot get dark enough on a light ground to show the eyes, so lens dots
        # shade from violet toward ink as they get stronger, and never fade out fully.
        t = np.power(strength[lens], LENS_LIGHT["shade_gamma"])[:, None]
        t = LENS_LIGHT["min_shade"] + (1.0 - LENS_LIGHT["min_shade"]) * t
        colour[lens] = violet * (1.0 - t) + ink * t
        strength = np.where(lens, LENS_LIGHT["min_alpha"] + (1.0 - LENS_LIGHT["min_alpha"]) * strength, strength)

    # The light of the screen, at the level it rests at. What it lights takes its colour, and on the
    # dark theme is drawn a little stronger and larger, by how far it is from full strength.
    lv = LIVE["light"]
    lit, edge = (a * lv["at_rest"] for a in screen_light(P))
    t = np.minimum(lv["tint"] * lit + lv["rim_tint"] * edge, lv["most"])[:, None]
    colour = colour * (1.0 - t) + np.array(lv["colour"][theme], dtype=np.float64) / 255.0 * t
    if theme == "dark":
        room = 1.0 - strength
        strength = strength * (1.0 + (lv["lift"] * lit + lv["rim_lift"] * edge) * room)
        scale = scale * (1.0 + lv["grow"] * lit * room)

    radius = theme_diameter(P, theme) * k * 0.5 * scale
    # Tiny dots are drawn larger on an oversized canvas and averaged down.
    ss = int(np.clip(np.ceil(1.5 / max(float(np.median(radius)), 1e-3)), 1, max(1, 4400 // width)))
    Wc, Hc = width * ss, height * ss
    cx, cy, rad = P["x"] * k * ss, P["y"] * k * ss, radius * ss

    # The soft edge below adds a little area to every disc, which matters for dots under
    # a pixel wide. This factor gives each dot exactly the light of its true area.
    drawn = np.pi / 3.0 * (np.power(rad + 0.5, 3) - np.power(np.maximum(rad - 0.5, 0.0), 3))
    strength = strength * np.minimum(np.pi * rad * rad / np.maximum(drawn, 1e-9), 1.0)

    log_t = np.zeros(Wc * Hc)
    sum_a = np.zeros(Wc * Hc)
    sum_c = np.zeros((3, Wc * Hc))
    half = np.ceil(rad + 1.0).astype(int)
    for hw_ in np.unique(half):
        sel = half == hw_
        o = np.arange(-hw_, hw_ + 1)
        ox, oy = np.meshgrid(o, o)
        ox, oy = ox.ravel()[None], oy.ravel()[None]
        ix = np.floor(cx[sel]).astype(int)[:, None] + ox
        iy = np.floor(cy[sel]).astype(int)[:, None] + oy
        d = np.hypot(ix + 0.5 - cx[sel][:, None], iy + 0.5 - cy[sel][:, None])
        a = np.clip(rad[sel][:, None] - d + 0.5, 0.0, 1.0) * strength[sel][:, None]
        ok = (ix >= 0) & (ix < Wc) & (iy >= 0) & (iy < Hc) & (a > 0)
        flat = (iy * Wc + ix)[ok]
        a_ok = np.minimum(a[ok], 0.999)
        log_t += np.bincount(flat, weights=np.log1p(-a_ok), minlength=Wc * Hc)
        sum_a += np.bincount(flat, weights=a_ok, minlength=Wc * Hc)
        for c in range(3):
            cc = np.broadcast_to(colour[sel][:, c][:, None], a.shape)[ok]
            sum_c[c] += np.bincount(flat, weights=a_ok * cc, minlength=Wc * Hc)

    alpha = 1.0 - np.exp(log_t)
    rgb = np.where(sum_a > 0, sum_c / np.maximum(sum_a, 1e-9), ink[:, None])
    pre = np.concatenate([rgb * alpha, alpha[None]], axis=0).reshape(4, Hc, Wc).transpose(1, 2, 0)
    if ss > 1:
        pre = cv2.resize(pre, (width, height), interpolation=cv2.INTER_AREA)
    a = pre[..., 3:4]
    out = np.concatenate([np.where(a > 1e-6, pre[..., :3] / np.maximum(a, 1e-6), ink), a], axis=2)
    return np.clip(out, 0.0, 1.0).astype(np.float32)


def on_ground(rgba: np.ndarray, theme: str) -> np.ndarray:
    ground = np.array(THEMES[theme]["ground"], dtype=np.float32) / 255.0
    a = rgba[..., 3:4]
    return rgba[..., :3] * a + ground * (1.0 - a)


def save_png(path: Path, rgb: np.ndarray) -> None:
    Image.fromarray((np.clip(rgb, 0, 1) * 255).round().astype(np.uint8)).save(path)


def save_webp(path: Path, rgba: np.ndarray) -> None:
    im = Image.fromarray((np.clip(rgba, 0, 1) * 255).round().astype(np.uint8), mode="RGBA")
    # The picture is almost all transparency, so that channel decides the file size.
    # alpha_quality 70 halves the file; the error is under 2 of 255 on average.
    im.save(path, format="WEBP", quality=84, alpha_quality=70, method=6)


# The still images, and their width in pixels.
STILLS = {"desk": 2880}


def save_stills(name: str, P: dict) -> None:
    for theme in THEMES:
        save_webp(OUT_DIR / f"{name}-{theme}.webp", render(P, STILLS[name], theme, LIVE["levels"].get(name)))


# Images that get a cover, and its width in pixels. It is scaled up in the page, so it is small.
COVERS = {"desk": 768}


def cover_mask(P: dict, width: int) -> np.ndarray:
    """The outline of the figure as soft alpha, 0..1: solid inside, clear outside.

    The page uses it as a CSS mask so the heading behind the head does not show through
    the gaps between dots. Gaps inside the hair and the shirt are filled.
    """
    ss = 4
    k = width * ss / P["w"]
    W, H = width * ss, int(round(width * P["h"] / P["w"])) * ss
    m = np.zeros((H, W), dtype=np.uint8)
    for x, y in zip(np.round(P["x"] * k * 16).astype(np.int32), np.round(P["y"] * k * 16).astype(np.int32)):
        cv2.circle(m, (int(x), int(y)), int(round(4.0 * k * 16)), 1, -1, lineType=cv2.LINE_8, shift=4)
    solid = close_(m.astype(bool), int(round(8.0 * k)))
    # The shirt runs off the bottom of the photo. Close that edge so it counts as inside.
    solid[-1, :] |= solid[-2 * ss:, :].any(axis=0)
    padded = np.pad(solid, 1, constant_values=False)
    padded[-1, 1:-1] = solid[-1]
    solid = fill_holes(padded)[1:-1, 1:-1]
    # Back to the outline of the outermost dots, with an edge soft enough not to look cut.
    solid = erode(solid, int(round(4.4 * k)))
    alpha = blur(solid.astype(np.float32), 0.45 * k)
    return np.clip(cv2.resize(alpha, (width, H // ss), interpolation=cv2.INTER_AREA), 0.0, 1.0)


def save_cover(name: str, P: dict) -> str:
    alpha = cover_mask(P, COVERS[name])
    rgba = np.zeros(alpha.shape + (4,), dtype=np.uint8)
    rgba[..., 3] = np.round(alpha * 255).astype(np.uint8)
    file = f"{name}-cover.webp"
    Image.fromarray(rgba, mode="RGBA").save(OUT_DIR / file, format="WEBP", lossless=True, method=6)
    return file


GROUP_COLOURS = np.array([
    (255, 170, 120), (120, 90, 220), (255, 0, 255), (255, 220, 60), (70, 160, 255),
    (60, 220, 140), (230, 230, 230), (0, 230, 230), (255, 90, 90), (150, 150, 160),
], dtype=np.float32) / 255.0


def save_overlays(name: str, rgb_src: np.ndarray, alpha: np.ndarray, rgb: np.ndarray, labels: np.ndarray) -> None:
    lifted = np.power(rgb_src, 0.6)
    red = np.array([1.0, 0.0, 0.0], dtype=np.float32)
    a = alpha[..., None]
    side = np.concatenate([lifted, lifted * a + red * (1.0 - a) * 0.85 + lifted * (1.0 - a) * 0.15], axis=1)
    save_png(PREVIEW_DIR / f"{name}-mask-check.png", side)

    tint = np.power(rgb, 0.6) * 0.45
    has = labels != NONE
    tint[has] += GROUP_COLOURS[labels[has]] * 0.55
    tint[~has] *= 0.3
    save_png(PREVIEW_DIR / f"{name}-groups.png", tint)


def save_previews(name: str, P: dict, rgb_src: np.ndarray, alpha: np.ndarray) -> None:
    for theme in THEMES:
        for width in (1440, 390):
            save_png(PREVIEW_DIR / f"{name}-{theme}-{width}.png", on_ground(render(P, width, theme), theme))
    # Original next to the dots, same size, for a like-for-like comparison.
    for width in (1440, 390):
        half = width // 2
        hh = int(round(half * P["h"] / P["w"]))
        src = cv2.resize(rgb_src * np.clip(alpha * 2.0, 0, 1)[..., None], (half, hh), interpolation=cv2.INTER_AREA)
        dots = on_ground(render(P, half, "dark"), "dark")
        save_png(PREVIEW_DIR / f"{name}-compare-{width}.png", np.concatenate([src, dots], axis=1))


def build_desk(count: int, remask: bool = False, quiet: bool = False, debug: bool = False) -> dict:
    """Everything up to the final points for the desk scene."""
    name, cfg = "desk", DESK
    S = cfg["scale"]
    rgb_src = load_rgb(SRC_DIR / cfg["file"])
    h, w = rgb_src.shape[:2]
    alpha_src, how = get_mask(name, rgb_src, remask)
    if not quiet:
        print(f"{name}: {w}x{h}, mask {how} ({(alpha_src > 0.5).mean() * 100:.1f}% of the frame)")
    mask_ok = quiet or check_desk_mask(alpha_src, cfg)

    # Ordinary bicubic resize to the working grid.
    rgb = np.clip(cv2.resize(rgb_src, (w * S, h * S), interpolation=cv2.INTER_CUBIC), 0.0, 1.0)
    alpha = np.clip(cv2.resize(alpha_src, (w * S, h * S), interpolation=cv2.INTER_CUBIC), 0.0, 1.0)
    solid = alpha > 0.5

    labels = build_groups(rgb, solid, cfg)
    neck = neck_skin(rgb, labels, cfg)
    is_ = {g: labels == G[g] for g in GROUPS}
    parts = {
        "solid": solid, "neck": neck,
        "skin": is_["face"] | is_["hands"] | neck,
        "hair": is_["hair"] & solid,
        "cloth": is_["body"] & ~neck,
    }
    tone = build_tone(rgb, labels, parts, cfg)
    rng = np.random.default_rng(SEED + 1)
    pts = place_points(labels, parts, tone, cfg, count, rng)
    P = finish_points(pts, labels, tone, cfg, (h, w))
    P = straighten_furniture(P, labels, tone, cfg, debug)
    P = outline_body(P, labels, tone, cfg, debug)
    if debug:
        for key in ("dark", "light"):
            save_png(PREVIEW_DIR / f"{name}-tone-{key}.png", tone[key])
    return {"P": P, "rgb_src": rgb_src, "alpha_src": alpha_src, "rgb": rgb, "labels": labels,
            "tone": tone, "mask_ok": mask_ok, "cfg": cfg}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--count", type=int, default=DEFAULT_COUNT, help="points in the scene")
    ap.add_argument("--remask", action="store_true", help="rebuild the mask, discarding hand edits")
    ap.add_argument("--debug", action="store_true", help="also save the tone maps to scripts/previews")
    ap.add_argument("--covers", action="store_true",
                    help="only redraw the cover image from the stored points, and note it in particles.json")
    ap.add_argument("--stills", action="store_true",
                    help="only redraw the still images from the stored points; nothing else is written")
    args = ap.parse_args()

    for d in (MASK_DIR, PREVIEW_DIR, OUT_DIR):
        d.mkdir(parents=True, exist_ok=True)
    if args.stills:
        for name in STILLS:
            save_stills(name, read_bin(OUT_DIR / f"{name}.bin"))
            print(f"{name}: " + ", ".join(f"{name}-{theme}.webp" for theme in THEMES))
        return
    path = OUT_DIR / "particles.json"
    if args.covers:
        stored = json.loads(path.read_text())
        for name in COVERS:
            stored["images"][name]["cover"] = save_cover(name, read_bin(OUT_DIR / f"{name}.bin"))
            print(f"{name}: {stored['images'][name]['cover']}")
        path.write_text(json.dumps(stored, indent=2) + "\n")
        return
    originals = {n: SRC_DIR / c["file"] for n, c in IMAGES.items()}
    before = {n: sha256(p) for n, p in originals.items()}

    manifest = {
        "version": 1,
        "groups": GROUPS,
        "header": {"bytes": HEADER.size, "layout": "magic 'NRKP', u16 version, u16 headerBytes, u32 count, "
                   "u16 width, u16 height, f32 sizeMax, u16 groupCount, 10 bytes padding; little-endian"},
        "attributes": [{"name": k, "type": t} for k, t in ATTRS],
        "notes": {
            "layout": "After the header, one whole array per attribute, in the order listed.",
            "x, y": "0..65535 across the image width and height, origin top left.",
            "size": "Dot diameter on the dark theme = size / 255 * sizeMax * image height. On the light "
                    "theme, dots of the groups in dotSize.groups are drawn at size * cover(ink / 255) / "
                    "cover(brightness / 255), with cover(v) = base + (1 - base) * v ^ power. "
                    "Dots of the other groups have the same diameter on both themes.",
            "brightness": "Dot strength on the dark theme, 0..255. 0 means the dot is not seen on the dark "
                          "theme: such dots are dark hair and cloth, which show on the light theme only.",
            "ink": "Dot strength on the light theme, 0..255. Dark areas are strong, so the light "
                   "theme is a positive image and not a negative.",
            "colour": "Dots are the theme's ink colour and lens dots are violet #B79CFF, with strength as "
                      "alpha. On the light theme a lens dot is mix(violet, ink, t) with "
                      "t = minShade + (1 - minShade) * s ^ shadeGamma, at alpha minAlpha + (1 - minAlpha) * s, "
                      "where s is its ink strength; see lensLight.",
            "depth": "-127..127, nearer is larger. Made up for parallax, not measured.",
            "group": "Index into groups. Lens points are always inside a lens. The lenses are clear: face "
                     "points inside a lens are skin and eyes seen through the glass, and lens points are "
                     "the violet reflection.",
            "bounds": "Box around all points as [left, top, right, bottom], 0..1 of the image.",
            "order": "Lenses first, then " + ", ".join(ORDER[1:]) + ". Inside a group points follow a "
                     "Hilbert curve.",
        },
        "lensLight": {"shadeGamma": LENS_LIGHT["shade_gamma"], "minShade": LENS_LIGHT["min_shade"],
                      "minAlpha": LENS_LIGHT["min_alpha"]},
        "dotSize": {"base": COVER["base"], "power": COVER["power"], "groups": SIZED_GROUPS},
        "images": {},
    }

    all_ok = True
    for name in IMAGES:
        B = build_desk(args.count, args.remask, debug=args.debug)
        all_ok &= B["mask_ok"]
        info = write_bin(OUT_DIR / f"{name}.bin", B["P"])
        P = read_bin(OUT_DIR / f"{name}.bin")      # everything below is drawn from the stored file
        count = len(P["x"])
        assert count == len(B["P"]["x"])

        # Lens points must be inside the lenses.
        S = B["cfg"]["scale"]
        px = np.clip((P["x"] * S).astype(int), 0, B["labels"].shape[1] - 1)
        py = np.clip((P["y"] * S).astype(int), 0, B["labels"].shape[0] - 1)
        in_lens = B["labels"][py, px] == G["lenses"]
        is_lens = P["group"] == G["lenses"]
        stray = int((is_lens & ~in_lens).sum())
        others = int((~is_lens & in_lens).sum())
        through = int((B["P"]["in_lens"] & (B["P"]["group"] != G["lenses"])).sum())

        counts = {g: int((P["group"] == G[g]).sum()) for g in GROUPS}
        dl = theme_diameter(P, "light")
        seen = P["dark"] > 0
        manifest["images"][name] = {
            "file": f"{name}.bin", "count": count, "width": P["w"], "height": P["h"], "sizeMax": info["sizeMax"],
            "bounds": [round(float(P["x"].min() / P["w"]), 4), round(float(P["y"].min() / P["h"]), 4),
                       round(float(P["x"].max() / P["w"]), 4), round(float(P["y"].max() / P["h"]), 4)],
            "bytes": info["bytes"], "offsets": info["offsets"],
            "groupCounts": {g: c for g, c in counts.items() if c},
            "unseenOnDark": int((~seen).sum()),
            "stills": {t: f"{name}-{t}.webp" for t in THEMES},
            "cover": save_cover(name, P),
        }
        share = lambda *gs: sum(counts[g] for g in gs) / count * 100
        print(f"  {count} points, {info['bytes'] / 1024:.0f} KB")
        print("  " + ", ".join(f"{g} {c}" for g, c in counts.items() if c))
        print(f"  head {share('face', 'hair', 'lenses'):.1f}%, hands and keyboard {share('hands', 'keyboard'):.1f}%, "
              f"rest {share('body', 'chair', 'desk', 'phone', 'monitor'):.1f}%")
        pc = lambda a: ", ".join(f"{v:.2f}" for v in np.percentile(a, [1, 25, 50, 75, 99]))
        print(f"  dot diameter in source pixels (1st, 25th, 50th, 75th, 99th percentile): "
              f"dark {pc(P['diam'][seen])}; light {pc(dl)}; largest {P['diam'].max():.2f} / {dl.max():.2f}")
        print(f"  points not seen on the dark theme (dark hair and cloth, seen on the light theme): {int((~seen).sum())}")
        print(f"  lens points outside a lens: {stray}; face points seen through the lenses: {through}")
        all_ok &= stray == 0 and others == through

        save_stills(name, P)
        save_overlays(name, B["rgb_src"], B["alpha_src"], B["rgb"], B["labels"])
        save_previews(name, P, B["rgb_src"], B["alpha_src"])

    path.write_text(json.dumps(manifest, indent=2) + "\n")

    after = {n: sha256(p) for n, p in originals.items()}
    if before != after:
        sys.exit("An original in assets-src changed during the run. This must never happen.")
    print("original untouched (hash matches)")
    if not all_ok:
        sys.exit("One or more checks failed, see above.")


if __name__ == "__main__":
    main()
