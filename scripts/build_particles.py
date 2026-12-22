#!/usr/bin/env python3
"""Turn the two source photos into particle data for the WebGL field.

Run it from the project root with the virtual environment:

    python3 -m venv .venv
    .venv/bin/pip install -r scripts/requirements.txt
    .venv/bin/python scripts/build_particles.py

What it reads (never written to, checked by hash on every run):
    assets-src/portrait.png, assets-src/desk.png

What it writes:
    scripts/masks/<name>-mask.png     subject mask, white = keep, grey = loose strands.
                                      Edit by hand and rerun; an existing mask is reused
                                      as it is. Pass --remask to throw it away and rebuild.
    public/particles/<name>.bin       the points (layout in particles.json)
    public/particles/particles.json   layout, groups and counts
    public/particles/<name>-<theme>.webp   still image drawn from the same points, with the
                                      look the page gives them. `--stills` redraws these
                                      from the stored points without rebuilding anything else.
    public/particles/<name>-cover.webp     soft outline of the figure, used to hide what is
                                      behind it. `--covers` redraws these from the stored
                                      points without rebuilding anything else.
    scripts/previews/                 previews and overlays for checking by eye

Only tone is changed. Features are never redrawn, and any resizing is ordinary
bicubic interpolation.

Tone is carried mostly by dot strength, as in a halftone print: skin dots are evenly
spaced and close to one size, bright in the light and dim in shadow. Hair is left almost
black: sparse dim dots on its highlights, a thin rim along its outline, nothing in between.

The coordinates in the PORTRAIT and DESK tables are tied to these two photos. If a photo is
replaced, they must be measured again.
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
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "assets-src"
MASK_DIR = ROOT / "scripts" / "masks"
PREVIEW_DIR = ROOT / "scripts" / "previews"
OUT_DIR = ROOT / "public" / "particles"

GROUPS = ["face", "hair", "lenses", "hands", "body", "chair", "desk", "keyboard", "phone", "monitor"]
G = {name: i for i, name in enumerate(GROUPS)}
NONE = 255
# Index order inside each file: lenses first, so the violet points line up between
# the two images, then the rest of the head, then everything else.
ORDER = ["lenses", "face", "hair", "hands", "keyboard", "body", "chair", "desk", "phone", "monitor"]

DEFAULT_COUNT = 20000
SEED = 3005

# Theme colours, copied from app/globals.css.
THEMES = {
    "dark": {"ground": (0x0A, 0x06, 0x07), "ink": (0xF3, 0xEC, 0xE8)},
    "light": {"ground": (0xEB, 0xE4, 0xE4), "ink": (0x24, 0x09, 0x0D)},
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
LIVE = {"dot_scale": 1.25, "lens_scale": 1.05, "highlight_trim": 0.08, "peak": (0xF4, 0xEE, 0xEC),
        "held_dark": ["hair"], "furniture": ["chair", "desk", "keyboard", "phone", "monitor"],
        "furniture_strength": 0.8,
        "levels": {"desk": {"groups": {"hands": 0.78, "body": 0.7},
                            "foot": {"group": "body", "from": 0.835, "to": 0.875, "share": 0.36},
                            "rim": {"group": "hair", "from": 0.4, "to": 0.52, "lift": 0.22},
                            "furniture": 0.66}}}

# Dot size from tone. A dot in one of SIZED_GROUPS fills this share of its cell:
#     fill * cover(v),   cover(v) = base + (1 - base) * v ^ power,   v = its strength, 0..1
# A high base keeps the dots close to one size, so tone comes from strength and the field
# reads as an even print. `fill` is the widest a dot gets, so neighbours never touch.
# The stored size is the dark-theme diameter, cell * fill * cover(brightness). On the light
# theme the same dot is drawn at size * cover(ink) / cover(brightness).
# Dots of the other groups have the stored size on both themes.
COVER = {"base": 0.55, "power": 1.0, "fill": 0.82}
SIZED_GROUPS = ["face", "hair", "hands", "body"]

# Kinds of point, used only while building.
K_MAIN, K_LENS, K_FILL, K_WISP, K_LINE, K_FLAT, K_EDGE = range(7)

# --------------------------------------------------------------------------
# Hints. All coordinates are in source pixels of the photo they belong to.
# --------------------------------------------------------------------------

PORTRAIT = {
    "file": "portrait.png",
    "scale": 4,  # working resolution = source x 4, bicubic
    "lens_rois": [
        [(146, 157), (199, 154), (200, 178), (192, 194), (164, 198), (150, 192), (145, 170)],
        [(213, 155), (267, 152), (269, 176), (261, 193), (232, 198), (219, 191), (213, 172)],
    ],
    "lens_dark": 0.2,
    "frame_half": 2.0,       # half the frame thickness, in source pixels
    "lens_ring": 3.5,
    "lens_points": 1781,     # of 20,000; the lenses are kept as they were
    "lens_cover": 0.95,
    "lens_weight": 1.9,
    "hair_max_y": 292,
    # A loose outline of the face. Inside it skin colour decides what is face and what
    # is hair, so the hairline is the one in the photo and not the outline drawn here.
    "face": [(200, 95), (172, 100), (153, 115), (144, 140), (141, 160), (137, 185), (136, 212),
             (142, 236), (152, 258), (170, 275), (195, 284), (212, 285), (232, 281), (250, 269),
             (262, 251), (271, 229), (277, 208), (276, 185), (272, 160), (266, 148), (250, 130),
             (240, 112), (230, 99), (220, 96)],
    "face_grow": 6.0,
    # Brows, glasses, nose and mouth: always face, whatever their colour.
    "features": [(152, 142), (250, 141), (263, 153), (268, 170), (266, 205), (258, 238), (242, 262),
                 (214, 282), (196, 282), (172, 266), (152, 240), (146, 205), (145, 170), (146, 152)],
    "beard": [(142, 225), (160, 215), (183, 211), (200, 207), (217, 211), (240, 215), (270, 225),
              (262, 251), (250, 269), (232, 281), (212, 285), (195, 284), (170, 275), (152, 258)],
    # Everything in the mask below this line is body (neck and T-shirt).
    # The top edge runs along the shoulders, up the sides of the neck and along the jaw.
    # The hair that hangs beside the neck is left outside.
    "body": [(0, 362), (60, 327), (110, 301), (140, 288), (150, 284), (150, 255), (170, 275),
             (195, 284), (212, 285), (232, 281), (250, 269), (262, 255), (263, 284), (272, 287),
             (300, 297), (350, 325), (400, 358), (400, 400), (0, 400)],
    "collar_min_y": 284,
    "skin": {"warm": 0.17, "lum": 0.20, "sigma": 1.0, "close": 2.5},
    # Tone of the groups that keep an even dot size. dark and light are (floor, ceiling,
    # gamma) for the two themes; local and clahe say how much local contrast they get.
    "tone": {
        "lenses": {"dark": (0.10, 1.00, 1.3), "light": (0.00, 1.00, 1.0), "local": 0.40, "clahe": 0.10},
    },
    "lift_gamma": 0.8,
    "local_sigma": 9.0,
    # Tone of skin, hair and cloth, as it should look from a distance: dark and light are
    # (floor, ceiling, gamma) for the two themes. Dot strength and size follow from it.
    # neck_fade: on the dark theme the neck dims over this many pixels above the cloth, down
    # to this share, so it sinks into the shirt and its lower edge does not read as a collar.
    "skin_tone": {"range": (0.04, 0.62), "local": 0.30, "sigma": 3.0,
                  "dark": (0.05, 1.00, 0.90), "light": (0.04, 1.00, 1.30), "neck_gain": (0.54, 0.85),
                  "neck_fade": (16.0, 0.35)},
    # Hair is read at two scales, single curls and whole clumps, plus its plain brightness.
    # fine and coarse are (blur, neighbourhood) in source pixels; mix is their share.
    # Below `gap` the hair is left black; `top` and above is a full highlight. On the dark
    # theme only the highlights get dots, and those stay dim: the hair is a black shape.
    "hair_tone": {"fine": (0.8, 5.0), "coarse": (1.6, 14.0), "mix": (0.32, 0.43), "contrast": 1.3,
                  "white": 0.60, "gap": 0.53, "top": 0.82,
                  "dark": (0.08, 0.42, 1.30), "light": (0.34, 1.00, 0.70), "gap_cut": 0.05,
                  "key": 0.6, "hairline": (9.0, 0.16)},
    # fade: the cloth dims from the first y to the second, down to this share of its tone.
    "cloth_tone": {"smooth": 1.5, "around": 10.0, "local": 0.5,
                   "dark": (0.05, 0.22, 1.0), "light": (0.36, 0.62, 1.0), "key": 0.5,
                   "fade": (300, 400, 0.25)},
    "wisp_tone": {"dark": (0.14, 0.42), "light": (0.30, 0.60)},
    # Key light: the gain runs from the first value at the first x to the second at the second x.
    "key": {"x": (150, 268), "gain": (0.62, 1.10)},
    # Rim light: a thin line just inside the outline of the hair, so the black shape reads
    # against the dark ground. dir points at the light.
    "rim": {"amount": 0.36, "width": 1.3, "base": 0.58, "dir": (0.35, -0.94), "sigma": 3.0,
            "density": 3.0, "cloth": 0.10},
    # How strongly each area pulls points.
    "weight": {"face": 1.0, "eyes": 2.2, "beard": 1.8, "hair": 1.3, "neck": 1.0},
    "weight_blur": 4.0,
    # density = flat[0] + flat[1] * detail. Mostly even, so lit skin has no clumps or holes.
    "flat": (0.85, 0.5),
    # Hair dots gather on the highlights, so a curl shows as a few dots and the rest stays empty.
    "tone_density": {"skin": (0.85, 1.0), "hair": (0.0, 2.5), "cloth": (0.5, 1.0)},
    "head_passes": 24,           # relaxation passes for skin and hair: more is more even
    # The change in tone that counts as full detail. Measured once (the 97th percentile over
    # the subject) and then fixed, so retoning one area does not move the points of another.
    "detail_top": 0.39396965503692627,
    "eyes_grow": 8.0,
    "detail": 1.2,               # for the lenses only
    # Share of all points for the smaller classes.
    "share_fill": 0.19,          # unseen on dark, they keep the hair solid on light
    "fill_cell": 2.6,
    "hidden_cap": 3.4,           # widest cell of a dot that only shows on the light theme
    "share_wisp": 0.022,
    "wisp_cell": 2.2,
    "share_lines": 0.012,        # shoulder line
    "line_dot": 1.0,
    "line_tone": (0.26, 0.42),   # dark strength: away from the light, facing it
    "line_light": 1.25,          # line dots are this much wider on the light theme
    "share_shirt": 0.04,
    "shirt_fall": 14.0,
    "tone_blur": (0.5, 1.2),     # patch a dot averages, in source pixels: head, the rest
    "hair_blur": 1.2,            # hair dots average a little wider, so a curl reads as one stroke
    "beard_grain": 2.6,          # how much of the stubble's own fine grain is kept
    "beard_depth": 0.55,         # the beard is pushed this much further below the skin around it
    # The shadow and small patch under the lower lip, lifted toward the skin around it so it
    # does not read as one large black patch: (outline, share of the way, feather).
    "soften": [([(195, 239), (225, 239), (226, 253), (194, 253)], 0.42, 2.5)],
    "cell_max": 5.0,
    "cell_caps": {"hair": 1.45, "face": 2.4, "body": 2.2},    # no large dots where points are few
    "max_dot": 6.5,
}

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
                  "dark": (0.08, 0.42, 1.30), "light": (0.40, 1.00, 0.70), "gap_cut": 0.0,
                  "key": 0.0},
    "cloth_tone": {"smooth": 2.5, "around": 14.0, "local": 1.9,
                   "dark": (0.24, 0.72, 1.0), "light": (0.12, 0.85, 0.8), "key": 0.0},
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

IMAGES = {"portrait": PORTRAIT, "desk": DESK}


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


def cover(v) -> np.ndarray:
    """Share of its cell that a dot of strength v fills, as a diameter."""
    v = np.clip(np.asarray(v, dtype=np.float64), 0.0, 1.0)
    return COVER["base"] + (1.0 - COVER["base"]) * np.power(v, COVER["power"])


def uncover(c) -> np.ndarray:
    """The strength whose cover is c."""
    c = np.clip((np.asarray(c, dtype=np.float64) - COVER["base"]) / (1.0 - COVER["base"]), 0.0, 1.0)
    return np.power(c, 1.0 / COVER["power"])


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


def build_portrait_mask(rgb: np.ndarray, cfg: dict) -> np.ndarray:
    """rembg only says roughly where he is; its outline is a smooth blob. The real outline
    comes from alpha matting: around rembg's edge every pixel is left undecided, except
    those that are plainly hair (much darker than the wall) or plainly wall (flat and
    wall-coloured), and closed-form matting solves the rest from the photo's own colours.
    Loose strands outside the solid outline are kept as a faint grey fringe."""
    from pymatting import estimate_alpha_cf  # imported late, like rembg

    h, w = rgb.shape[:2]
    m = rembg_mask(rgb)
    lum = luma(rgb)
    inside = m > 0.5
    sure_bg = erode(m < 0.1, 8)

    # Smooth model of the wall: a quadratic surface per channel, fitted to sure wall.
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn, yn = xx / w - 0.5, yy / h - 0.5
    feats = np.stack([np.ones_like(xn), xn, yn, xn * xn, xn * yn, yn * yn], axis=-1)
    wall = np.zeros_like(rgb)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(feats[sure_bg], rgb[..., c][sure_bg], rcond=None)
        wall[..., c] = feats @ coef
    differs = np.linalg.norm(rgb - wall, axis=2)
    darker = luma(wall) - lum
    mean = cv2.blur(lum, (3, 3))
    texture = np.sqrt(np.maximum(cv2.blur(lum * lum, (3, 3)) - mean * mean, 0.0))

    band = dilate(inside, 20)
    fg = erode(inside, 8) | ((darker > 0.2) & band)
    bg = ~band | ((differs < 0.035) & (texture < 0.012) & ~dilate(fg, 1) & ~erode(inside, 2))
    trimap = np.full((h, w), 0.5, dtype=np.float64)
    trimap[bg] = 0.0
    trimap[fg] = 1.0
    alpha = estimate_alpha_cf(rgb.astype(np.float64), trimap).astype(np.float32)

    # Keep what is attached to him.
    n, lab = cv2.connectedComponents((alpha > 0.5).astype(np.uint8), connectivity=8)
    keep = np.zeros(n, dtype=bool)
    keep[np.unique(lab[erode(inside, 8)])] = True
    keep[0] = False
    solid = keep[lab]
    alpha[(alpha > 0.5) & ~solid] = 0.0
    alpha[~dilate(solid, 3)] = 0.0

    # Loose strands: pixels close to the hair that differ a little from the wall right
    # around them, darker or lighter. They stay below half, so they count as fringe
    # (small sparse dots) and never as solid hair.
    wall_px = ~dilate(solid, 1)
    soft = np.stack([blur(rgb[..., c], 0.6) for c in range(3)], axis=-1)
    local = np.stack([within_blur(rgb[..., c], wall_px, 5.0) for c in range(3)], axis=-1)
    off = np.linalg.norm(soft - local, axis=2)
    noise = float(off[~dilate(solid, 16) & (yy < cfg["hair_max_y"])].std())
    strands = smoothstep(3.0 * noise, 8.0 * noise, off)
    near = dilate(solid, 10) & ~solid
    near[cfg["hair_max_y"]:] = False
    alpha = np.where(near, np.maximum(np.minimum(alpha, 0.45), 0.45 * strands), alpha)
    return np.clip(alpha, 0.0, 1.0)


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
        a = build_portrait_mask(rgb, IMAGES[name]) if name == "portrait" else build_desk_mask(rgb)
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
    if "body" in cfg:
        loose &= ~(poly(shape, cfg["body"], S) & ~drawn)
    skin = close_(skin_colour(rgb, cfg) & mask, round(cfg["skin"]["close"] * S))
    always = poly(shape, cfg["features"], S) | poly(shape, cfg["beard"], S)
    always |= dilate(poly(shape, cfg["lens_rois"], S), round(3 * S))
    face = loose & mask & (skin | always)
    face = drop_small(face, 150 * S * S)
    return fill_holes(face, max_area=120 * S * S) & mask


def build_groups(name: str, rgb: np.ndarray, solid: np.ndarray, fringe: np.ndarray, cfg: dict) -> np.ndarray:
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

    if name == "portrait":
        put("body", poly(shape, cfg["body"], S))
        top = np.zeros(shape, dtype=bool)
        top[: cfg["hair_max_y"] * S] = True
        put("hair", top)
        put("body", np.ones(shape, dtype=bool))
        labels[fringe & (labels == NONE)] = G["hair"]      # loose strands outside the outline
        return labels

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


def neck_skin(name: str, rgb: np.ndarray, labels: np.ndarray, cfg: dict) -> np.ndarray:
    """Bare neck. It is in the body group, but it is toned and filled as skin, so the
    jaw runs into the neck the way it does in the photo."""
    S = cfg["scale"]
    body = labels == G["body"]
    if name == "portrait":
        # The shirt is the one large dark area below the collar. Everything else inside
        # the body outline is neck, the shadow under the beard included.
        dark = body & ~skin_colour(rgb, cfg)
        dark[: cfg["collar_min_y"] * S] = False
        shirt = largest(open_(dark, S))
        return body & ~fill_holes(shirt, max_area=40 * S * S)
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


def key_gain(shape: tuple[int, int], cfg: dict) -> np.ndarray:
    """The key light: a smooth gain across the frame, so one side of the face is brighter."""
    t = cfg.get("key")
    if not t:
        return np.ones(shape, dtype=np.float32)
    xs = (np.arange(shape[1], dtype=np.float32) + 0.5) / cfg["scale"]
    g = t["gain"][0] + (t["gain"][1] - t["gain"][0]) * smoothstep(t["x"][0], t["x"][1], xs)
    return np.broadcast_to(g[None, :], shape).astype(np.float32)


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


def build_tone(name: str, rgb: np.ndarray, alpha: np.ndarray, labels: np.ndarray, parts: dict, cfg: dict) -> dict:
    """Dot strength for both themes, as maps over the working grid.

    Skin, hair and cloth each have one tone curve that reads the photo's own brightness.
    Where two of them meet, the curves are blended over about a pixel, so there is no
    seam where the face meets the hair or the jaw meets the neck: the only edges are
    the ones in the photo."""
    S = cfg["scale"]
    shape = labels.shape
    lum = luma(rgb)
    solid, skin, hair, cloth, neck = parts["solid"], parts["skin"], parts["hair"], parts["cloth"], parts["neck"]

    dark, light, norm = flat_tone(lum, labels, cfg)
    gain = key_gain(shape, cfg)
    rim, facing = rim_light(solid, cfg)
    L = blur(lum, 0.5 * S)

    # Skin: face, neck, hands.
    t = cfg["skin_tone"]
    Lc = L + t["local"] * (L - within_blur(L, skin, t["sigma"] * S))
    if cfg.get("beard_grain"):
        # Stubble: keep the photo's own fine grain inside the beard, so it reads as hair
        # and not as a smooth shadow.
        fine_l = blur(lum, 0.35 * S)
        beard = blur((poly(shape, cfg["beard"], S) & skin).astype(np.float32), 2.0 * S)
        Lc = Lc + cfg["beard_grain"] * beard * (fine_l - within_blur(fine_l, skin, 1.5 * S))
        Lc = Lc - cfg.get("beard_depth", 0.0) * beard * np.maximum(within_blur(Lc, skin, 8.0 * S) - Lc, 0.0)
    for outline, amount, feather in cfg.get("soften", []):
        zone = blur(poly(shape, outline, S).astype(np.float32), feather * S)
        around = within_blur(Lc, skin, 6.0 * S)
        Lc = Lc + amount * zone * np.maximum(around - Lc, 0.0)
    n = np.clip((Lc - t["range"][0]) / (t["range"][1] - t["range"][0]), 0.0, 1.0)
    n = n * gain
    # The neck is held back so the face stays the brightest part; less so on the light
    # theme, where a heavy neck would read as a collar.
    ng = t.get("neck_gain", (1.0, 1.0))
    neck_d = np.where(neck, ng[0], 1.0)
    if t.get("neck_fade") and cloth.any():
        reach, low = t["neck_fade"]
        above = cv2.distanceTransform((~cloth).astype(np.uint8), cv2.DIST_L2, 5) / S
        neck_d = neck_d * np.where(neck, low + (1.0 - low) * smoothstep(0.0, reach, above), 1.0)
    skin_d = curve(np.clip(n * neck_d, 0.0, 1.0), t["dark"])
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
    if t.get("hairline"):
        # The curls that fall over the forehead and temples sit in the hair's own shadow.
        # Their lit strands are lifted so they show; the shadow between them stays empty.
        reach, lift = t["hairline"]
        near = blur(dilate(labels == G["face"], round(reach * S)).astype(np.float32), 0.35 * reach * S)
        mix = mix + lift * near * np.clip((fine - 0.4) / 0.6, 0.0, 1.0)
    m = np.clip((mix - t["gap"]) / (t["top"] - t["gap"]), 0.0, 1.0)
    hair_gain = 1.0 + t["key"] * (gain - 1.0)
    hair_d = np.where(m > 0, curve(m, t["dark"]), 0.0) * hair_gain
    hair_d = hair_d + cfg["rim"]["amount"] * rim * (0.5 + 0.5 * curl)
    hair_l = curve(1.0 - m, t["light"])

    # Cloth: its broad shading (folds, the shadow under an arm), not the weave.
    t = cfg["cloth_tone"]
    if cloth.any():
        smooth = np.power(np.clip(within_blur(lum, cloth, t["smooth"] * S), 0.0, 1.0), cfg["lift_gamma"])
        shaded = smooth + t["local"] * (smooth - within_blur(smooth, cloth, t["around"] * S))
        lo, hi = np.percentile(shaded[cloth], [1, 99])
        norm[cloth] = np.clip((shaded[cloth] - lo) / max(hi - lo, 1e-4), 0.0, 1.0)
    cloth_gain = 1.0 + t["key"] * (gain - 1.0)
    cloth_d = (curve(norm, t["dark"]) * cloth_gain + cfg["rim"]["cloth"] * rim) * cloth_fade(shape, cfg)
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

    # Loose strands outside the outline: faint, and fainter the thinner they are.
    wisp = parts["wisp"]
    if wisp.any():
        t = cfg["wisp_tone"]
        a = np.clip(alpha / 0.45, 0.0, 1.0)
        dark[wisp] = (t["dark"][0] + (t["dark"][1] - t["dark"][0]) * a)[wisp]
        light[wisp] = (t["light"][0] + (t["light"][1] - t["light"][0]) * a)[wisp]

    lens = labels == G["lenses"]
    violet = np.zeros(shape, dtype=np.float32)
    if "lens_clear" in cfg:
        # Clear glass: what is behind the lens is toned like the skin around it.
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


def cloth_fade(shape: tuple[int, int], cfg: dict) -> np.ndarray:
    """Cloth dims toward the bottom of the frame, so the figure ends in the dark and not at
    an edge. One column, to multiply a map by."""
    t = cfg["cloth_tone"].get("fade")
    if not t:
        return np.ones((shape[0], 1), dtype=np.float32)
    y0, y1, low = t
    ys = (np.arange(shape[0], dtype=np.float32) + 0.5) / cfg["scale"]
    return (1.0 - (1.0 - low) * smoothstep(y0, y1, ys))[:, None].astype(np.float32)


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


def place_points(name: str, rgb: np.ndarray, labels: np.ndarray, parts: dict, tone: dict,
                 cfg: dict, count: int, rng: np.random.Generator) -> dict:
    """Returns x, y in source pixels, the kind of each point, and for line points the
    strength they are drawn with."""
    S = cfg["scale"]
    W = cfg["weight"]
    shape = labels.shape
    solid, skin, hair, cloth, neck, wisp = (parts[k] for k in ("solid", "skin", "hair", "cloth", "neck", "wisp"))
    is_ = {g: labels == G[g] for g in GROUPS}
    lens = is_["lenses"]
    B, norm, rim, facing = tone["dark"], tone["norm"], tone["rim"], tone["facing"]
    det = detail_map(B, labels != NONE, S, cfg.get("detail_top"))

    eyes = dilate(poly(shape, cfg["lens_rois"], S), int(cfg["eyes_grow"] * S))
    beard = poly(shape, cfg["beard"], S)

    # Skin and hair. Density = pull of the area x detail x tone. On skin the last two count
    # for little, so the dots are spread close to evenly. In hair they gather on the
    # highlights, and the gaps get none.
    head_area = is_["face"] | (hair & solid) | (neck if name == "portrait" else np.zeros(shape, dtype=bool))
    pull = np.zeros(shape, dtype=np.float32)
    pull[is_["face"]] = W["face"]
    pull[is_["face"] & beard] = W["beard"]
    pull[is_["face"] & eyes] = W["eyes"]
    pull[hair & solid] = W["hair"]
    if name == "portrait":
        pull[neck] = W["neck"]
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

    if name == "portrait":
        n_lens = int(round(count * cfg["lens_points"] / DEFAULT_COUNT))
        add(lens_w, n_lens, K_LENS)

        # Hair shadows: unseen on the dark theme, solid on the light one.
        gap = tone["gap"] & erode(hair & solid, max(1, S // 2))
        cell = cfg["fill_cell"]
        n_fill = min(int(round(count * cfg["share_fill"])), int(gap.sum() / (S * S) / (0.866 * cell * cell)))
        add(gap.astype(np.float32), n_fill, K_FILL)

        # Loose strands.
        n_wisp = int(round(count * cfg["share_wisp"]))
        strands = wisp & ~dilate(solid, S)     # not the soft edge of the outline itself
        add(np.where(strands, np.square(np.clip(parts["alpha"] / 0.45, 0, 1)), 0.0).astype(np.float32), n_wisp, K_WISP)

        # T-shirt: a dim shoulder line, then a loose fill that thins out and dims toward the
        # bottom. The collar gets no line of its own: the neck ends where the cloth begins.
        outline = cloth & ~erode(solid, 1) & ~dilate(hair | wisp, 3 * S)
        outline[:, :2] = outline[:, -2:] = False
        outline[-2:, :] = False
        collar = cloth & dilate(neck, 1)
        collar[: cfg["collar_min_y"] * S] = False
        lt = cfg["line_tone"]
        line_b = lt[0] + (lt[1] - lt[0]) * np.clip((facing - cfg["rim"]["base"]) / (1 - cfg["rim"]["base"]), 0, 1)
        line_b = (line_b * cloth_fade(shape, cfg)).astype(np.float32)
        n_lines = int(round(count * cfg["share_lines"]))
        add(outline.astype(np.float32), n_lines, K_LINE, line_b)

        from_line = cv2.distanceTransform((~outline).astype(np.uint8), cv2.DIST_L2, 5) / S
        from_top = cv2.distanceTransform((~(outline | collar)).astype(np.uint8), cv2.DIST_L2, 5) / S
        shirt = (0.06 + np.exp(-from_top / cfg["shirt_fall"])) * (0.6 + 0.8 * det)
        shirt[~(cloth & erode(solid, 1)) | (from_line < 1.5)] = 0.0
        n_shirt = int(round(count * cfg["share_shirt"]))
        add(shirt.astype(np.float32), n_shirt, K_MAIN)

        add(head, count - n_lens - n_fill - n_wisp - n_lines - n_shirt, K_MAIN, iters=cfg.get("head_passes", 12))
    else:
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
        lt = cfg["line_tone"]
        line_b = lt[0] + (lt[1] - lt[0]) * np.clip((facing - cfg["rim"]["base"]) / (1 - cfg["rim"]["base"]), 0, 1)
        line_b = np.where(dilate(body_outline, S), line_b, cfg["seam_tone"])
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


def depth_map(name: str, labels: np.ndarray, norm: np.ndarray, S: int) -> np.ndarray:
    """A small made-up depth, -1..1, for parallax. Nearer is larger."""
    def dome(sel: np.ndarray) -> np.ndarray:
        d = cv2.distanceTransform(sel.astype(np.uint8), cv2.DIST_L2, 5)
        return np.sqrt(d / max(float(d.max()), 1.0))

    is_ = {g: labels == G[g] for g in GROUPS}
    z = np.zeros(labels.shape, dtype=np.float32)
    if name == "portrait":
        head = is_["face"] | is_["hair"] | is_["lenses"]
        face = is_["face"] | is_["lenses"]
        z[head] = (-0.25 + 0.45 * dome(head) + 0.5 * dome(face))[head]
        z[is_["body"]] = (-0.5 + 0.25 * dome(is_["body"]))[is_["body"]]
    else:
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


def finish_points(name: str, pts: dict, labels: np.ndarray, tone: dict, cfg: dict,
                  size_hw: tuple[int, int]) -> dict:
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

    if "lens_clear" in cfg:
        # Clear lenses: a lens point is violet only where the photo is violet. The others
        # are face points seen through the glass.
        t = cfg["lens_clear"]
        # The more violet the photo is at a point, the likelier the point is violet, so the
        # reflection fades into the skin instead of ending at a line.
        chance = smoothstep(t["violet"][0], t["violet"][1], sample(tone["violet"], x, y, S))
        violet = np.random.default_rng(SEED + 7).random(len(x)) < chance
        group[is_lens & ~violet] = G["face"]
        bd = np.where(is_lens & violet, np.clip(bd * (1.0 + t["violet_lift"]), 0, 1), bd)

    # Spacing is measured among the dots that show on the dark theme.
    xy = np.stack([x, y], axis=1)
    seen = kind != K_FILL
    dist, _ = cKDTree(xy[seen]).query(xy, k=4, workers=-1)
    spacing = np.where(seen, dist[:, 1:].mean(axis=1), dist[:, :3].mean(axis=1))
    fill = kind == K_FILL
    if fill.sum() > 3:
        df, _ = cKDTree(xy[fill]).query(xy[fill], k=4, workers=-1)
        spacing[fill] = df[:, 1:].mean(axis=1)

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
    if "lens_clear" in cfg:
        by_tone |= is_lens
    bd = np.where(by_tone, strength_for(bd, "dark"), bd)
    bl = np.where(by_tone, strength_for(bl, "light"), bl)
    bd = np.where(fill, 0.0, bd)
    bd, bl = q8(bd), q8(bl)
    if is_line.any():
        # A line dot has a set width on the dark theme and is a little wider on the light one.
        bl = np.where(is_line, q8(uncover(np.minimum(cover(bd) * cfg["line_light"], 0.97))), bl)

    sized = np.isin(group, [G[g] for g in SIZED_GROUPS])
    cell = np.clip(spacing, 0.3, cfg["cell_max"])
    # The caps are for dots that show on the dark theme. A dot that only shows on the light
    # theme has no neighbours there to match, and keeps the hair solid on light.
    hidden = bd <= 0.0
    for g, cap in cfg.get("cell_caps", {}).items():
        cell = np.where((group == G[g]) & ~hidden, np.minimum(cell, cap), cell)
    cell = np.where(hidden, np.minimum(cell, cfg.get("hidden_cap", cfg["cell_max"])), cell)
    cell = np.where(kind == K_WISP, np.minimum(cell, cfg.get("wisp_cell", 2.0)), cell)
    cell = np.where(is_line, cfg["line_dot"] / (COVER["fill"] * cover(bd)), cell)
    diam = cell * COVER["fill"] * cover(bd)       # dark theme
    diam_light = cell * COVER["fill"] * cover(bl)
    # Groups with an even dot size.
    flat_cover = np.array([cfg.get("cover", {}).get(g, cfg.get("lens_cover", 0.95)) for g in GROUPS])[group]
    even = np.clip(spacing * flat_cover, 0.6, cfg["max_dot"])
    if edge.any():
        even = np.where(edge, np.minimum(np.maximum(spacing * 0.95, 1.0), cfg["edge_dot"]), even)
    if "lens_clear" in cfg:
        # Violet reflection dots shrink with their tone like the face dots around them.
        even = np.where(is_lens, cell * COVER["fill"] * cover(bd), even)
    diam = np.where(sized, diam, even)
    diam_light = np.where(sized, diam_light, even)

    depth = sample(depth_map(name, labels, tone["dark"], S), x, y, S)

    # Lenses first, then by group, and along a Hilbert curve inside each group.
    rank = np.array([ORDER.index(g) for g in GROUPS])[group]
    order = np.lexsort((hilbert(x / w, y / h), rank))
    return {
        "x": x[order], "y": y[order], "diam": diam[order], "diam_light": diam_light[order],
        "dark": bd[order], "light": bl[order], "depth": depth[order], "group": group[order],
        "kind": kind[order], "in_lens": is_lens[order], "w": w, "h": h,
    }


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
    radius = theme_diameter(P, theme) * k * 0.5 * scale
    # Tiny dots are drawn larger on an oversized canvas and averaged down.
    ss = int(np.clip(np.ceil(1.5 / max(float(np.median(radius)), 1e-3)), 1, max(1, 4400 // width)))
    Wc, Hc = width * ss, height * ss
    cx, cy, rad = P["x"] * k * ss, P["y"] * k * ss, radius * ss

    strength = (dark if theme == "dark" else P["light"]).astype(np.float64)
    ink = np.array(THEMES[theme]["ink"], dtype=np.float64) / 255.0
    colour = np.tile(ink, (len(cx), 1))
    if theme == "dark":
        toned = live_tone(strength)
        held = np.isin(P["group"], [G[g] for g in LIVE["held_dark"]])
        strength = np.where(lens, strength, np.where(held, np.minimum(strength, toned), toned))
        peak = np.array(LIVE["peak"], dtype=np.float64) / 255.0
        t = smoothstep(0.5, 1.0, strength)[:, None]
        colour = ink * (1.0 - t) + peak * t
    violet = np.array(VIOLET, dtype=np.float64) / 255.0
    colour[lens] = violet
    if theme == "light":
        # Violet cannot get dark enough on a light ground to show the eyes, so lens dots
        # shade from violet toward ink as they get stronger, and never fade out fully.
        t = np.power(strength[lens], LENS_LIGHT["shade_gamma"])[:, None]
        t = LENS_LIGHT["min_shade"] + (1.0 - LENS_LIGHT["min_shade"]) * t
        colour[lens] = violet * (1.0 - t) + ink * t
        strength = np.where(lens, LENS_LIGHT["min_alpha"] + (1.0 - LENS_LIGHT["min_alpha"]) * strength, strength)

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


# Width of each still image in pixels.
STILLS = {"portrait": 2000, "desk": 2880}


def save_stills(name: str, P: dict) -> None:
    for theme in THEMES:
        save_webp(OUT_DIR / f"{name}-{theme}.webp", render(P, STILLS[name], theme, LIVE["levels"].get(name)))


# Images that get a cover, and its width in pixels. It is scaled up in the page, so it is small.
COVERS = {"portrait": 512, "desk": 768}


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


def build(name: str, count: int, remask: bool = False, quiet: bool = False, debug: bool = False) -> dict:
    """Everything up to the final points for one photo."""
    cfg = IMAGES[name]
    S = cfg["scale"]
    rgb_src = load_rgb(SRC_DIR / cfg["file"])
    h, w = rgb_src.shape[:2]
    alpha_src, how = get_mask(name, rgb_src, remask)
    if not quiet:
        print(f"{name}: {w}x{h}, mask {how} ({(alpha_src > 0.5).mean() * 100:.1f}% of the frame)")
    mask_ok = True
    if name == "desk" and not quiet:
        mask_ok = check_desk_mask(alpha_src, cfg)

    # Ordinary bicubic resize to the working grid.
    rgb = np.clip(cv2.resize(rgb_src, (w * S, h * S), interpolation=cv2.INTER_CUBIC), 0.0, 1.0)
    alpha = np.clip(cv2.resize(alpha_src, (w * S, h * S), interpolation=cv2.INTER_CUBIC), 0.0, 1.0)
    solid = alpha > 0.5
    fringe = np.zeros_like(solid)
    if name == "portrait":
        solid = drop_small(solid, 60 * S * S)
        # Grey in the mask: loose strands around the hair.
        fringe = (alpha > 0.1) & ~solid
        fringe[cfg["hair_max_y"] * S:] = False

    labels = build_groups(name, rgb, solid, fringe, cfg)
    neck = neck_skin(name, rgb, labels, cfg)
    is_ = {g: labels == G[g] for g in GROUPS}
    parts = {
        "solid": solid, "alpha": alpha, "neck": neck,
        "skin": is_["face"] | is_["hands"] | neck,
        "hair": is_["hair"] & solid,
        "wisp": is_["hair"] & ~solid,
        "cloth": is_["body"] & ~neck,
    }
    tone = build_tone(name, rgb, alpha, labels, parts, cfg)
    rng = np.random.default_rng(SEED + (0 if name == "portrait" else 1))
    pts = place_points(name, rgb, labels, parts, tone, cfg, count, rng)
    P = finish_points(name, pts, labels, tone, cfg, (h, w))
    if debug:
        for key in ("dark", "light"):
            save_png(PREVIEW_DIR / f"{name}-tone-{key}.png", tone[key])
    return {"P": P, "rgb_src": rgb_src, "alpha_src": alpha_src, "rgb": rgb, "labels": labels,
            "tone": tone, "mask_ok": mask_ok, "cfg": cfg}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--count", type=int, default=DEFAULT_COUNT, help="points per image (same for both)")
    ap.add_argument("--remask", action="store_true", help="rebuild the masks, discarding hand edits")
    ap.add_argument("--only", choices=list(IMAGES), help="build one image only (particles.json is not rewritten)")
    ap.add_argument("--debug", action="store_true", help="also save the tone maps to scripts/previews")
    ap.add_argument("--covers", action="store_true",
                    help="only redraw the cover images from the stored points, and note them in particles.json")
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
    if args.covers:
        path = OUT_DIR / "particles.json"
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
        "count": args.count,
        "groups": GROUPS,
        "header": {"bytes": HEADER.size, "layout": "magic 'NRKP', u16 version, u16 headerBytes, u32 count, "
                   "u16 width, u16 height, f32 sizeMax, u16 groupCount, 10 bytes padding; little-endian"},
        "attributes": [{"name": k, "type": t} for k, t in ATTRS],
        "notes": {
            "layout": "After the header, one whole array per attribute, in the order listed.",
            "x, y": "0..65535 across the image width and height, origin top left.",
            "size": "Dot diameter on the dark theme = size / 255 * sizeMax * image height. On the light "
                    "theme, dots of the groups in dotSize.groups are drawn at size * cover(ink / 255) / "
                    "cover(brightness / 255), with cover(v) = base + (1 - base) * v ^ power; see dotSize. "
                    "Dots of the other groups have the same diameter on both themes.",
            "brightness": "Dot strength on the dark theme, 0..255. 0 means the dot is not seen on the dark "
                          "theme: such dots fill the deepest hair shadows on the light theme only.",
            "ink": "Dot strength on the light theme, 0..255. Dark areas are strong, so the light "
                   "theme is a positive image and not a negative.",
            "colour": "Dots are the theme's ink colour and lens dots are violet #B79CFF, with strength as "
                      "alpha. On the light theme a lens dot is mix(violet, ink, t) with "
                      "t = minShade + (1 - minShade) * s ^ shadeGamma, at alpha minAlpha + (1 - minAlpha) * s, "
                      "where s is its ink strength; see lensLight.",
            "depth": "-127..127, nearer is larger. Made up for parallax, not measured.",
            "group": "Index into groups. Lens points are always inside a lens. In the portrait they are "
                     "the only points there. In the desk image the lenses are clear: face points inside a "
                     "lens are skin and eyes seen through the glass, and lens points are the violet reflection.",
            "bounds": "Box around all points as [left, top, right, bottom], 0..1 of the image.",
            "order": "Lenses first, then " + ", ".join(ORDER[1:]) + ". Inside a group points follow a "
                     "Hilbert curve, so taking every k-th point thins the image evenly.",
        },
        "lensLight": {"shadeGamma": LENS_LIGHT["shade_gamma"], "minShade": LENS_LIGHT["min_shade"],
                      "minAlpha": LENS_LIGHT["min_alpha"]},
        "dotSize": {"base": COVER["base"], "power": COVER["power"], "groups": SIZED_GROUPS},
        "images": {},
    }

    all_ok = True
    names = [args.only] if args.only else list(IMAGES)
    for name in names:
        B = build(name, args.count, args.remask, debug=args.debug)
        all_ok &= B["mask_ok"]
        info = write_bin(OUT_DIR / f"{name}.bin", B["P"])
        P = read_bin(OUT_DIR / f"{name}.bin")      # everything below is drawn from the stored file
        assert len(P["x"]) == args.count

        # Lens points must be inside the lenses. In the portrait nothing else may be.
        S = B["cfg"]["scale"]
        px = np.clip((P["x"] * S).astype(int), 0, B["labels"].shape[1] - 1)
        py = np.clip((P["y"] * S).astype(int), 0, B["labels"].shape[0] - 1)
        in_lens = B["labels"][py, px] == G["lenses"]
        is_lens = P["group"] == G["lenses"]
        stray = int((is_lens & ~in_lens).sum())
        others = int((~is_lens & in_lens).sum())
        clear = "lens_clear" in B["cfg"]
        through = int((B["P"]["in_lens"] & (B["P"]["group"] != G["lenses"])).sum())

        counts = {g: int((P["group"] == G[g]).sum()) for g in GROUPS}
        dl = theme_diameter(P, "light")
        seen = P["dark"] > 0
        manifest["images"][name] = {
            "file": f"{name}.bin", "width": P["w"], "height": P["h"], "sizeMax": info["sizeMax"],
            "bounds": [round(float(P["x"].min() / P["w"]), 4), round(float(P["y"].min() / P["h"]), 4),
                       round(float(P["x"].max() / P["w"]), 4), round(float(P["y"].max() / P["h"]), 4)],
            "bytes": info["bytes"], "offsets": info["offsets"],
            "groupCounts": {g: c for g, c in counts.items() if c},
            "unseenOnDark": int((~seen).sum()),
            "stills": {t: f"{name}-{t}.webp" for t in THEMES},
        }
        if name in COVERS:
            manifest["images"][name]["cover"] = save_cover(name, P)
        share = lambda *gs: sum(counts[g] for g in gs) / args.count * 100
        print(f"  {args.count} points, {info['bytes'] / 1024:.0f} KB")
        print("  " + ", ".join(f"{g} {c}" for g, c in counts.items() if c))
        if name == "desk":
            print(f"  head {share('face', 'hair', 'lenses'):.1f}%, hands and keyboard {share('hands', 'keyboard'):.1f}%, "
                  f"rest {share('body', 'chair', 'desk', 'phone', 'monitor'):.1f}%")
        pc = lambda a: ", ".join(f"{v:.2f}" for v in np.percentile(a, [1, 25, 50, 75, 99]))
        print(f"  dot diameter in source pixels (1st, 25th, 50th, 75th, 99th percentile): "
              f"dark {pc(P['diam'][seen])}; light {pc(dl)}; largest {P['diam'].max():.2f} / {dl.max():.2f}")
        print(f"  points not seen on the dark theme (they fill hair shadows on the light theme): {int((~seen).sum())}")
        if clear:
            print(f"  lens points outside a lens: {stray}; face points seen through the lenses: {through}")
            all_ok &= stray == 0 and others == through
        else:
            print(f"  lens points outside a lens: {stray}; other points inside a lens: {others}")
            all_ok &= stray == 0 and others == 0

        save_stills(name, P)
        save_overlays(name, B["rgb_src"], B["alpha_src"], B["rgb"], B["labels"])
        save_previews(name, P, B["rgb_src"], B["alpha_src"])

    if not args.only:
        (OUT_DIR / "particles.json").write_text(json.dumps(manifest, indent=2) + "\n")

    after = {n: sha256(p) for n, p in originals.items()}
    if before != after:
        sys.exit("An original in assets-src changed during the run. This must never happen.")
    print("originals untouched (hashes match)")
    if not all_ok:
        sys.exit("One or more checks failed, see above.")


if __name__ == "__main__":
    main()
