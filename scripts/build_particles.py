#!/usr/bin/env python3
"""Turn the two source photos into particle data for the WebGL field.

Run it from the project root with the virtual environment:

    python3 -m venv .venv
    .venv/bin/pip install -r scripts/requirements.txt
    .venv/bin/python scripts/build_particles.py

What it reads (never written to, checked by hash on every run):
    assets-src/nikhil-portrait.png, assets-src/desk.png

What it writes:
    scripts/masks/<name>-mask.png     subject mask, white = keep. Edit by hand and rerun; an
                                      existing mask is reused as it is. Pass --remask to throw
                                      it away and rebuild.
    public/particles/<name>.bin       the points (layout in particles.json)
    public/particles/particles.json   layout, groups and counts
    public/particles/desk-<theme>.webp     still image drawn from the same points, with the
                                      look the page gives them. `--stills` redraws these
                                      from the stored points without rebuilding anything else.
    public/particles/desk-cover.webp       soft outline of the figure, used to hide what is
                                      behind it. `--covers` redraws it from the stored
                                      points without rebuilding anything else.
                                      Only the desk scene has these. Where the particles do
                                      not run, the page draws the portrait in square pixels.
    scripts/previews/                 previews and overlays for checking by eye

Only tone is changed. Features are never redrawn, and any resizing is ordinary
bicubic interpolation.

The two pictures are drawn in two ways.

The portrait is a halftone: its dots sit on one even lattice, every dot is a round disc, and
the only thing that sets a dot's size is the tone of the photo under it. Lit skin is large
dots, hair and cloth are small ones or none, and the outline is the photo's own, cut clean.

The desk scene is a stipple: its dots are spread by weighted relaxation and are close to one
size, and tone is carried mostly by their strength.

The coordinates in the PORTRAIT and DESK tables are tied to these two photos. If a photo is
replaced, they must be measured again.
"""

from __future__ import annotations

import argparse
import functools
import hashlib
import json
import os
import struct
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "assets-src"
MASK_DIR = ROOT / "scripts" / "masks"
PREVIEW_DIR = ROOT / "scripts" / "previews"
OUT_DIR = ROOT / "public" / "particles"

GROUPS = ["face", "hair", "lenses", "hands", "body", "chair", "desk", "keyboard", "phone", "monitor"]
G = {name: i for i, name in enumerate(GROUPS)}
NONE = 255
# Index order inside each file: lenses first, then the rest of the head, then everything else.
# Only the desk scene has lens points: in the portrait he wears no glasses.
ORDER = ["lenses", "face", "hair", "hands", "keyboard", "body", "chair", "desk", "phone", "monitor"]

# Points in the desk scene. The portrait has as many as its lattice puts inside his outline.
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

# Dot size from tone, one rule per picture. A dot in one of SIZED_GROUPS fills this share of its cell:
#     fill * cover(v),   cover(v) = base + (1 - base) * v ^ power,   v = its strength, 0..1
# The stored size is the dark-theme diameter, cell * fill * cover(brightness). On the light
# theme the same dot is drawn at size * cover(ink) / cover(brightness).
# Dots of the other groups have the stored size on both themes.
#
# The desk scene: a high base keeps the dots close to one size, so tone comes from strength and
# the field reads as an even print. `fill` is the widest a dot gets, so neighbours never touch.
COVER = {"base": 0.55, "power": 1.0, "fill": 0.82}
# The portrait: a low base and a steep power, so size runs over a wide range while strength stays
# near full. Tone is carried by the size of the dot and every dot is the same clean colour, as in
# a halftone print. `fill` is the share of its cell the largest dot is stored at. The page draws
# every dot LIVE["dot_scale"] larger, so on the light theme the darkest dots run into each other
# and the hair closes up into solid ink. On the dark theme the largest stop short of touching:
#   top_dot   widest a dot is drawn on the dark theme, as a share of the lattice pitch
#   least     strength of the faintest dot that is stored as seen
HALFTONE = {"base": 0.09, "power": 6.0, "fill": 0.9, "top_dot": 0.8, "least": 0.3}
RULES = {"portrait": HALFTONE, "desk": COVER}
SIZED_GROUPS = ["face", "hair", "hands", "body"]

# Kinds of point, used only while building.
K_MAIN, K_LENS, K_LINE, K_FLAT, K_EDGE = range(5)

# --------------------------------------------------------------------------
# Hints. All coordinates are in source pixels of the photo they belong to.
# --------------------------------------------------------------------------

PORTRAIT = {
    "file": "nikhil-portrait.png",
    "scale": 1,                  # worked on at its own size, 1254 x 1254
    # Distance between neighbouring dots, in photo pixels. Rows are pitch * sqrt(3) / 2 apart and
    # every other row is shifted by half a pitch, so each dot has six neighbours at one distance.
    "pitch": 3.6,
    # The wall is an even light grey. `wall` is how far a pixel may be from the fitted wall and
    # still be wall; `differs` how far it must be to be him. A place counts as inside when half
    # of what is around it (`density`, the blur in pixels) is him, so the outline follows the
    # mass of the hair and loose strands fall outside it. `open` then removes what is thinner
    # than twice that many pixels, and `smooth` rounds the outline off.
    "mask": {"wall": 0.03, "differs": 0.20, "density": 5.0, "open": 5, "smooth": 3.0},
    # A loose outline of the face, ears included. Inside it skin colour decides what is face and
    # what is hair, so the hairline is the one in the photo and not the outline drawn here.
    "face": [(650, 285), (540, 292), (468, 330), (424, 420), (408, 520), (402, 600), (392, 640),
             (398, 722), (430, 792), (474, 812), (520, 866), (600, 905), (650, 915), (700, 905),
             (780, 866), (830, 812), (872, 792), (898, 722), (902, 640), (886, 600), (880, 520),
             (866, 430), (832, 340), (760, 296)],
    "face_grow": 12,
    # Brows, eyes, nose and mouth, then the beard: always face, whatever their colour.
    "features": [(456, 472), (560, 452), (650, 444), (740, 452), (800, 478), (846, 510), (868, 560),
                 (872, 650), (862, 745), (832, 808), (470, 808), (440, 745), (430, 650), (432, 560)],
    "beard": [(440, 745), (430, 650), (470, 640), (560, 668), (650, 640), (740, 668), (830, 640),
              (872, 650), (862, 745), (832, 808), (780, 866), (700, 904), (650, 914), (600, 904),
              (520, 866), (470, 808)],
    # Everything in the mask below this line is body (neck and T-shirt). The top edge runs along
    # the shoulders, up the sides of the neck and along the lower edge of the beard. The hair
    # that hangs beside the neck is left outside.
    "body": [(0, 1150), (60, 1100), (190, 1035), (380, 940), (452, 903), (476, 890), (476, 812),
             (520, 866), (600, 905), (650, 915), (700, 905), (780, 866), (828, 812), (828, 890),
             (852, 903), (930, 945), (1070, 1010), (1190, 1080), (1254, 1130), (1254, 1254), (0, 1254)],
    "collar_min_y": 890,
    # Left and right of these two columns the wall shows between his hair and his shoulders. There
    # the shirt is whatever reaches up from the foot of the photo, to the pixel.
    "shoulders": (452, 852),
    "skin": {"warm": 0.17, "lum": 0.22, "sigma": 3.0, "close": 6},
    # Where assembly starts on the page: between his eyes.
    "eyes": (645, 534),
    # Levels. Each part is read from the photo, stretched between the two ends of `range` so its
    # darkest and lightest tones use the whole scale, and sharpened against its surroundings:
    # `local` is (blur in pixels, amount) pairs, broad first. The result, 0 black to 1 white, goes
    # through one curve per theme, given as the points it passes through, as in a levels dialog.
    # `dark` is how light the part is on the dark theme and `light` how much ink it takes on the
    # light one: the tone it should have from a distance, which the size of its dots follows.
    #   neck   (dark, light) share of its tone: held back so the face stays the brightest part.
    #   sink   on the dark theme the neck dims over this many pixels above the cloth, down to
    #          this share, so it sinks into the shirt and its lower edge does not read as a collar.
    "skin_tone": {"grain": 1.0, "range": (0.04, 0.72), "local": [(14.0, 0.25), (3.0, 0.5)],
                  "dark": [(0.0, 0.0), (0.12, 0.04), (0.3, 0.30), (0.5, 0.62), (0.68, 0.86), (0.85, 0.97), (1.0, 1.0)],
                  "light": [(0.0, 0.95), (0.2, 0.8), (0.5, 0.42), (0.75, 0.16), (1.0, 0.04)],
                  "neck": (0.62, 0.85), "sink": (60.0, 0.4)},
    # Hair is a dark shape with its lit curls picked out, small. `edge`: its tone comes in over
    # these distances from the outline, in pixels, because the photo's pixels there are part
    # wall and would trace a pale fringe. `gap`: wall seen through the curls, closer than this to
    # the wall's colour, is a shadow and not a highlight.
    "hair_tone": {"grain": 1.2, "range": (0.04, 0.40), "local": [(12.0, 0.8)],
                  "dark": [(0.0, 0.0), (0.2, 0.04), (0.55, 0.28), (1.0, 0.55)],
                  "light": [(0.0, 1.0), (0.5, 0.86), (1.0, 0.6)],
                  "edge": (1.0, 9.0), "gap": 0.14},
    # Cloth keeps its broad shading only, dim. fade: it dims from the first height to the
    # second, 0..1 down the photo, to this share of its tone, so the figure ends in the dark.
    "cloth_tone": {"grain": 4.0, "local": [(30.0, 0.5)],
                   "dark": [(0.0, 0.0), (1.0, 0.2)], "light": [(0.0, 0.74), (1.0, 0.5)],
                   "fade": (0.80, 1.0, 0.25)},
    # Rim light: a thin line of dots just inside the outline, so the dark hair and the shoulders
    # read against the dark ground. dir points at the light. amount is for hair, cloth for cloth.
    "rim": {"amount": 0.62, "cloth": 0.4, "width": 4.2, "base": 0.6, "dir": (0.35, -0.94), "sigma": 9.0},
    "blend": 1.5,                # the three tone curves run into each other over this many pixels
    "cell_blur": 0.42,           # patch a dot averages, as a share of the pitch
    # A dot whose cell lies part outside the outline is drawn smaller, down to `least` of its
    # size. `blur` is the patch that is measured, as a share of the pitch, and from/to the share
    # of it that must be inside for the smallest and for the full size.
    "edge": {"blur": 0.55, "from": 0.5, "to": 0.88, "least": 0.7},
    "cut": 0.03,                 # dark theme: tones below this get no dot at all
    # Mask check: (part, box as x0, y0, x1, y1, minimum share that must be kept).
    "parts": [
        ("forehead", (520, 330, 780, 430), 0.99),
        ("eyes", (480, 500, 820, 570), 0.99),
        ("beard", (500, 720, 800, 880), 0.99),
        ("hair, top", (520, 110, 780, 250), 0.99),
        ("hair, left", (320, 400, 400, 640), 0.99),
        ("hair, right", (900, 400, 990, 640), 0.99),
        ("neck", (520, 930, 780, 1020), 0.99),
        ("shirt", (150, 1140, 1100, 1250), 0.99),
    ],
    "empty": [
        ("wall, top left", (0, 0, 200, 300)),
        ("wall, top right", (1060, 0, 1254, 300)),
        ("wall, beside the neck, left", (0, 880, 180, 1000)),
        ("wall, beside the neck, right", (1100, 860, 1254, 980)),
    ],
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


def curve_through(n: np.ndarray, points: list) -> np.ndarray:
    """A tone curve through the given (in, out) points: smooth, and it never overshoots them."""
    xs, ys = zip(*points)
    return PchipInterpolator(xs, ys)(np.clip(n, xs[0], xs[-1])).astype(np.float32)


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


def wall_model(rgb: np.ndarray, wall_px: np.ndarray) -> np.ndarray:
    """The wall behind him as a smooth surface: a quadratic per channel, fitted to pixels known to be wall."""
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn, yn = xx / w - 0.5, yy / h - 0.5
    feats = np.stack([np.ones_like(xn), xn, yn, xn * xn, xn * yn, yn * yn], axis=-1)
    wall = np.zeros_like(rgb)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(feats[wall_px], rgb[..., c][wall_px], rcond=None)
        wall[..., c] = feats @ coef
    return wall


def build_portrait_mask(rgb: np.ndarray, cfg: dict) -> np.ndarray:
    """The wall is an even light grey, and nothing of him is that colour: skin is warm, hair and
    shirt are far darker. So the wall is fitted as a smooth surface and he is whatever differs
    from it.

    Curly hair ends in loose strands with wall between them. A place counts as inside only when
    half of what is around it is him, so the outline follows the mass of the hair, lobe by lobe,
    and the strands fall outside. What is left is one piece with a smooth edge: nothing of the
    wall is kept, and nothing is kept apart from him."""
    t = cfg["mask"]
    h, w = rgb.shape[:2]
    # Wall for certain, to start from: the top of the frame and the upper part of both sides.
    edge = np.zeros((h, w), dtype=bool)
    edge[: h // 30] = True
    edge[: h // 2, : w // 20] = True
    edge[: h // 2, -(w // 20):] = True
    wall_px = np.linalg.norm(rgb - np.median(rgb[edge], axis=0), axis=2) < 2.0 * t["wall"]
    for _ in range(2):
        differs = np.linalg.norm(rgb - wall_model(rgb, wall_px), axis=2)
        wall_px = erode(differs < t["wall"], 6)

    him = (differs > t["differs"]).astype(np.float32)
    dense = blur(him, t["density"]) > 0.5
    solid = fill_holes(largest(dense))
    solid = largest(open_(solid, t["open"]))
    solid = largest(blur(solid.astype(np.float32), t["smooth"]) > 0.5)
    loose = int((dense & ~solid).sum())
    print(f"  wall fitted to {wall_px.mean() * 100:.0f}% of the frame, off by {differs[wall_px].std():.4f} on average; "
          f"{loose} pixels of loose strands and specks left out")
    return np.clip(blur(solid.astype(np.float32), 0.6), 0.0, 1.0)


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


def check_portrait_mask(alpha: np.ndarray, cfg: dict) -> bool:
    """He must be kept whole and in one piece, with no hole in him, and the wall must be empty."""
    keep = alpha > 0.5
    ok = True
    print("  mask check")
    for part, (x0, y0, x1, y1), need in cfg["parts"]:
        got = float(keep[y0:y1, x0:x1].mean())
        good = got >= need
        ok &= good
        print(f"    {'ok  ' if good else 'LOST'} {part:<28} {got * 100:5.1f}% kept")
    for part, (x0, y0, x1, y1) in cfg["empty"]:
        got = float(keep[y0:y1, x0:x1].mean())
        good = got <= 0.0
        ok &= good
        print(f"    {'ok  ' if good else 'FULL'} {part:<28} {got * 100:5.1f}% filled")
    pieces = cv2.connectedComponents(keep.astype(np.uint8), connectivity=8)[0] - 1
    holes = int((fill_holes(keep) & ~keep).sum())
    good = pieces == 1 and holes == 0
    ok &= good
    print(f"    {'ok  ' if good else 'BAD '} {'one piece, no holes':<28} {pieces} piece(s), {holes} pixels of holes")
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


def portrait_groups(rgb: np.ndarray, solid: np.ndarray, cfg: dict) -> tuple[np.ndarray, np.ndarray]:
    """The portrait's three groups, and where the bare neck is.

    The face is the skin inside the loose face outline, plus the features and the beard. Hair
    that falls over the forehead and temples is not skin-coloured, so it stays hair, and the
    hairline follows the photo. Below the shoulder line everything is body."""
    shape = solid.shape
    body = poly(shape, cfg["body"], 1) & solid
    # The outline drawn for the body runs a little inside the shirt along the shoulders. What it
    # leaves out there would be grouped with the hair and never break away with the cloth.
    rises = np.logical_and.accumulate(solid[::-1], axis=0)[::-1]
    left, right = cfg["shoulders"]
    rises[:, left + 1:right] = False
    body |= rises
    skin = close_(skin_colour(rgb, cfg) & solid, cfg["skin"]["close"])
    always = poly(shape, cfg["features"], 1) | poly(shape, cfg["beard"], 1)
    face = dilate(poly(shape, cfg["face"], 1), cfg["face_grow"]) & solid & ~body & (skin | always)
    face = fill_holes(largest(face)) & solid & ~body

    labels = np.full(shape, NONE, dtype=np.uint8)
    labels[solid] = G["hair"]
    labels[body] = G["body"]
    labels[face] = G["face"]

    # The shirt is the one large dark area below the collar. Everything else inside the body
    # outline is neck, the shadow under the beard included. It is in the body group, but it is
    # toned as skin, so the jaw runs into the neck the way it does in the photo.
    dark = body & ~skin_colour(rgb, cfg)
    dark[: cfg["collar_min_y"]] = False
    shirt = fill_holes(largest(open_(dark, 3)))
    return labels, body & ~shirt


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


def portrait_tone(rgb: np.ndarray, solid: np.ndarray, labels: np.ndarray, neck: np.ndarray, cfg: dict) -> dict:
    """The tone each place in the portrait should have from a distance, 0..1, for both themes:
    `dark` is how light it is on the dark theme, `light` how much ink it takes on the light one.

    The photo is evenly lit, so on its own it would print as a pale oval. Each part gets its
    own levels first: its darkest and lightest tones are stretched over the whole scale and
    sharpened against their surroundings, so brows, eyes, the nose and the beard stand clear
    of the skin. Skin, hair and cloth then each have one curve, blended where they meet, so
    the only edges are the ones in the photo."""
    h, w = solid.shape
    lum = luma(rgb)
    face, hair, body = (labels == G[g] for g in ("face", "hair", "body"))
    skin, cloth = face | neck, body & ~neck
    inside = cv2.distanceTransform(solid.astype(np.uint8), cv2.DIST_L2, 5)
    rim, _ = rim_light(solid, cfg)

    def levels(L: np.ndarray, within: np.ndarray, t: dict, ends: tuple[float, float]) -> np.ndarray:
        n = np.clip((L - ends[0]) / max(ends[1] - ends[0], 1e-4), 0.0, 1.0)
        sharp = n
        for sigma, amount in t["local"]:
            sharp = sharp + amount * (n - within_blur(n, within, sigma))
        return np.clip(sharp, 0.0, 1.0)

    # Skin: face and neck.
    t = cfg["skin_tone"]
    n = levels(blur(lum, t["grain"]), skin, t, t["range"])
    reach, low = t["sink"]
    above = cv2.distanceTransform((~cloth).astype(np.uint8), cv2.DIST_L2, 5)
    sunk = np.where(neck, t["neck"][0] * (low + (1.0 - low) * smoothstep(0.0, reach, above)), 1.0)
    skin_d = curve_through(n, t["dark"]) * sunk
    skin_l = curve_through(n, t["light"]) * np.where(neck, t["neck"][1], 1.0)

    # Hair is read from hair alone. Next to skin the photo's pixels are part skin, and would
    # show up as a pale line tracing the hairline.
    t = cfg["hair_tone"]
    core = hair & ~dilate(skin, 2)
    hn = levels(within_blur(lum, core, t["grain"]), core, t, t["range"])
    wall = wall_model(rgb, ~dilate(solid, 12))
    gaps = np.linalg.norm(rgb - wall, axis=2) < t["gap"]
    hn = np.where(gaps, 0.0, hn) * smoothstep(t["edge"][0], t["edge"][1], inside)
    hair_d = curve_through(hn, t["dark"]) + cfg["rim"]["amount"] * rim
    hair_l = curve_through(hn, t["light"])

    # Cloth: its broad shading, not the weave.
    t = cfg["cloth_tone"]
    smooth = within_blur(lum, cloth, t["grain"])
    cn = levels(smooth, cloth, t, tuple(np.percentile(smooth[cloth], [1, 99])))
    y0, y1, low = t["fade"]
    ys = (np.arange(h, dtype=np.float32) + 0.5) / h
    fade = (1.0 - (1.0 - low) * smoothstep(y0, y1, ys))[:, None]
    cloth_d = (curve_through(cn, t["dark"]) + cfg["rim"]["cloth"] * rim) * fade
    cloth_l = curve_through(cn, t["light"])

    # Blend the three where they meet.
    ws, wh, wc = (blur(x.astype(np.float32), cfg["blend"]) for x in (skin, hair, cloth))
    total = np.maximum(ws + wh + wc, 1e-4)
    dark = np.clip((ws * skin_d + wh * hair_d + wc * cloth_d) / total, 0.0, 1.0) * solid
    light = np.clip((ws * skin_l + wh * hair_l + wc * cloth_l) / total, 0.0, 1.0) * solid
    return {"dark": dark.astype(np.float32), "light": light.astype(np.float32), "rim": rim}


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


def depth_map(name: str, labels: np.ndarray, norm: np.ndarray, S: float) -> np.ndarray:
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


@functools.lru_cache(maxsize=None)
def _lattice_cover() -> tuple[np.ndarray, np.ndarray]:
    """Share of the ground that round dots on the lattice cover, against their diameter in
    pitches. Up to one pitch they stand apart. Past it they run into each other, and at
    2 / sqrt(3) pitches nothing shows between them."""
    n = 360
    u, v = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
    # One cell of the lattice, spanned by (1, 0) and (1/2, sqrt(3)/2). Every place in it is
    # nearest to one of the cell's own four corners.
    x, y = u + 0.5 * v, v * np.sqrt(3.0) / 2.0
    corners = [(0.0, 0.0), (1.0, 0.0), (0.5, np.sqrt(3.0) / 2.0), (1.5, np.sqrt(3.0) / 2.0)]
    near = np.min([np.hypot(x - cx, y - cy) for cx, cy in corners], axis=0)
    d = np.linspace(0.0, 1.2, 481)
    return d, np.array([float((near <= r / 2.0).mean()) for r in d])


@functools.lru_cache(maxsize=None)
def _halftone_tables() -> tuple:
    """How light or dark a field of the portrait's dots looks for every strength, as the page
    draws them (LIVE): on the dark theme for dots the tone curve may brighten and for those it
    may not, and on the light theme. Also the strength of the widest dot the dark theme draws.
    The eye adds up light, not pixel values, hence the powers of 2.2."""
    v = np.linspace(0.0, 1.0, 2049)
    d, covered = _lattice_cover()
    wide = HALFTONE["fill"] * cover(v, HALFTONE) * LIVE["dot_scale"]              # diameter in pitches
    trimmed = wide * (1.0 - LIVE["highlight_trim"] * smoothstep(0.6, 1.0, v))    # dark theme only
    # Below `least` the size no longer changes with the strength, so the widest dot is looked up above it.
    rising = v >= HALFTONE["least"]
    assert (np.diff(trimmed[rising]) > 0).all()
    top = float(np.interp(HALFTONE["top_dot"], trimmed[rising], v[rising]))
    ground = np.power(np.interp(trimmed, d, covered), 1.0 / 2.2)
    free = ground * live_tone(v)
    held = ground * np.minimum(v, live_tone(v))
    full = float(np.interp(top, v, free))
    paper, ink = 0.90, 0.08
    area = np.interp(wide, d, covered)
    dot = paper + v * (ink - paper)
    light = paper - np.power((1.0 - area) * paper ** 2.2 + area * np.power(dot, 2.2), 1.0 / 2.2)
    return v, top, free / full, held / full, light / light[-1]


def halftone_strength(tone: np.ndarray, theme: str, held: np.ndarray | None = None) -> np.ndarray:
    """The strength of the portrait dot that makes its patch of lattice look like `tone`
    (0..1, 1 = the most the theme shows). Its size follows from the strength, by HALFTONE."""
    v, top, free, kept, light = _halftone_tables()
    tone = np.clip(tone, 0.0, 1.0)
    if theme == "light":
        return np.clip(np.interp(tone, light, v), HALFTONE["least"], 1.0)
    s = np.where(held, np.interp(tone, kept, v), np.interp(tone, free, v))
    return np.clip(s, HALFTONE["least"], top)


def lattice(w: int, h: int, pitch: float) -> tuple[np.ndarray, np.ndarray]:
    """Centres of an even triangular lattice over the photo, in pixels: rows pitch * sqrt(3) / 2
    apart, every other row shifted by half a pitch. It is centred on the photo."""
    row = pitch * np.sqrt(3.0) / 2.0
    rows = int(np.floor(h / row))
    cols = int(np.floor(w / pitch))
    y = (h - (rows - 1) * row) / 2.0 + np.arange(rows) * row
    x = (w - (cols - 0.5) * pitch) / 2.0 + np.arange(cols) * pitch
    xs = x[None, :] + (np.arange(rows) % 2)[:, None] * pitch / 2.0
    ys = np.broadcast_to(y[:, None], xs.shape)
    return xs.ravel().astype(np.float64), ys.ravel().astype(np.float64)


def portrait_points(solid: np.ndarray, labels: np.ndarray, tone: dict, cfg: dict) -> dict:
    """One dot for every place of the lattice inside his outline. Nothing is placed outside it.

    A dot takes the average tone of its own cell, and its size follows from that tone alone.
    A dot on the outline, with part of its cell outside, is drawn smaller, so the edge is
    clean instead of stepped."""
    h, w = solid.shape
    pitch = cfg["pitch"]
    x, y = lattice(w, h, pitch)
    px = np.clip(x.astype(int), 0, w - 1)
    py = np.clip(y.astype(int), 0, h - 1)
    keep = solid[py, px]
    x, y, px, py = x[keep], y[keep], px[keep], py[keep]
    group = labels[py, px].copy()
    if (group == NONE).any():
        sys.exit("A point landed outside the mask.")

    m = solid.astype(np.float32)
    patch = cfg["cell_blur"] * pitch
    weight = np.maximum(blur(m, patch), 1e-3)
    tone_d = sample(blur(tone["dark"] * m, patch) / weight, x, y, 1)
    tone_l = sample(blur(tone["light"] * m, patch) / weight, x, y, 1)

    held = np.isin(group, [G[g] for g in LIVE["held_dark"]])
    bd = np.where(tone_d < cfg["cut"], 0.0, halftone_strength(tone_d, "dark", held))
    bl = halftone_strength(tone_l, "light")
    bd, bl = q8(bd), q8(bl)

    t = cfg["edge"]
    covered = sample(blur(m, t["blur"] * pitch), x, y, 1)
    cell = pitch * (t["least"] + (1.0 - t["least"]) * smoothstep(t["from"], t["to"], covered))
    diam = cell * HALFTONE["fill"] * cover(bd, HALFTONE)        # dark theme
    diam_light = cell * HALFTONE["fill"] * cover(bl, HALFTONE)

    # The depth map was tuned on a photo 400 pixels wide. Its blur is scaled to this one.
    depth = sample(depth_map("portrait", labels, tone["dark"], w / 400.0), x, y, 1)

    # By group, and along a Hilbert curve inside each group.
    rank = np.array([ORDER.index(g) for g in GROUPS])[group]
    order = np.lexsort((hilbert(x / w, y / h), rank))
    return {
        "x": x[order], "y": y[order], "diam": diam[order], "diam_light": diam_light[order],
        "dark": bd[order], "light": bl[order], "depth": depth[order], "group": group[order],
        "in_lens": np.zeros(len(x), dtype=bool), "w": w, "h": h, "rule": HALFTONE,
    }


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

    depth = sample(depth_map("desk", labels, tone["dark"], S), x, y, S)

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


def read_bin(path: Path, rule: dict) -> dict:
    """Read a file back exactly as the site will, so renders come from the stored data.
    `rule` is the picture's dot size rule, one of RULES."""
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
        "rule": rule,
    }


def theme_diameter(P: dict, theme: str) -> np.ndarray:
    """Dot diameters for a theme, worked out from the stored values alone."""
    if theme == "dark":
        return P["diam"]
    sized = np.isin(P["group"], [G[g] for g in SIZED_GROUPS])
    return np.where(sized, P["diam"] * cover(P["light"], P["rule"]) / cover(P["dark"], P["rule"]), P["diam"])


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


# Images that get still images, and their width in pixels. The portrait has none: the page draws
# him in square pixels wherever the particles do not run.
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
    P["rule"] = COVER
    if debug:
        for key in ("dark", "light"):
            save_png(PREVIEW_DIR / f"{name}-tone-{key}.png", tone[key])
    return {"P": P, "rgb_src": rgb_src, "alpha_src": alpha_src, "rgb": rgb, "labels": labels,
            "tone": tone, "mask_ok": mask_ok, "cfg": cfg}


def build_portrait(remask: bool = False, quiet: bool = False, debug: bool = False) -> dict:
    """Everything up to the final points for the portrait. The photo is worked on at its own size."""
    name, cfg = "portrait", PORTRAIT
    rgb = load_rgb(SRC_DIR / cfg["file"])
    h, w = rgb.shape[:2]
    alpha, how = get_mask(name, rgb, remask)
    if not quiet:
        print(f"{name}: {w}x{h}, mask {how} ({(alpha > 0.5).mean() * 100:.1f}% of the frame)")
    mask_ok = quiet or check_portrait_mask(alpha, cfg)
    # A hand-edited mask may hold more than one piece. Only he is kept.
    solid = largest(alpha > 0.5)

    labels, neck = portrait_groups(rgb, solid, cfg)
    tone = portrait_tone(rgb, solid, labels, neck, cfg)
    P = portrait_points(solid, labels, tone, cfg)
    if debug:
        for key in ("dark", "light"):
            save_png(PREVIEW_DIR / f"{name}-tone-{key}.png", tone[key])
    return {"P": P, "rgb_src": rgb, "alpha_src": alpha, "rgb": rgb, "labels": labels,
            "tone": tone, "mask_ok": mask_ok, "cfg": cfg}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--count", type=int, default=DEFAULT_COUNT,
                    help="points in the desk scene (the portrait has one per place of its lattice)")
    ap.add_argument("--remask", action="store_true", help="rebuild the masks, discarding hand edits")
    ap.add_argument("--only", choices=list(IMAGES),
                    help="build one image only; the other keeps its files and its entry in particles.json")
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
            save_stills(name, read_bin(OUT_DIR / f"{name}.bin", RULES[name]))
            print(f"{name}: " + ", ".join(f"{name}-{theme}.webp" for theme in THEMES))
        return
    path = OUT_DIR / "particles.json"
    if args.covers:
        stored = json.loads(path.read_text())
        for name in COVERS:
            stored["images"][name]["cover"] = save_cover(name, read_bin(OUT_DIR / f"{name}.bin", RULES[name]))
            print(f"{name}: {stored['images'][name]['cover']}")
        path.write_text(json.dumps(stored, indent=2) + "\n")
        return
    originals = {n: SRC_DIR / c["file"] for n, c in IMAGES.items()}
    before = {n: sha256(p) for n, p in originals.items()}

    rule = lambda r: {"base": r["base"], "power": r["power"], "groups": SIZED_GROUPS}
    manifest = {
        "version": 1,
        "groups": GROUPS,
        "header": {"bytes": HEADER.size, "layout": "magic 'NRKP', u16 version, u16 headerBytes, u32 count, "
                   "u16 width, u16 height, f32 sizeMax, u16 groupCount, 10 bytes padding; little-endian"},
        "attributes": [{"name": k, "type": t} for k, t in ATTRS],
        "notes": {
            "layout": "After the header, one whole array per attribute, in the order listed.",
            "count": "Each image has its own number of points. The portrait has one for every place of "
                     "its lattice inside his outline; the desk scene has a set number.",
            "x, y": "0..65535 across the image width and height, origin top left.",
            "size": "Dot diameter on the dark theme = size / 255 * sizeMax * image height. On the light "
                    "theme, dots of the groups in dotSize.groups are drawn at size * cover(ink / 255) / "
                    "cover(brightness / 255), with cover(v) = base + (1 - base) * v ^ power. The rule is the "
                    "image's own dotSize where it has one, and the one at the top otherwise. "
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
            "group": "Index into groups. Lens points are always inside a lens. The portrait has none: he "
                     "wears no glasses in it. In the desk image the lenses are clear: face points inside a "
                     "lens are skin and eyes seen through the glass, and lens points are the violet reflection.",
            "bounds": "Box around all points as [left, top, right, bottom], 0..1 of the image.",
            "order": "Lenses first, then " + ", ".join(ORDER[1:]) + ". Inside a group points follow a "
                     "Hilbert curve.",
            "lattice": "Portrait only: its dots sit on an even triangular lattice. pitch is the distance "
                       "between neighbours as a share of the image width; rows are pitch * sqrt(3) / 2 apart.",
            "focus": "Portrait only: the place between his eyes, 0..1 of the image. The points gather from there.",
        },
        "lensLight": {"shadeGamma": LENS_LIGHT["shade_gamma"], "minShade": LENS_LIGHT["min_shade"],
                      "minAlpha": LENS_LIGHT["min_alpha"]},
        "dotSize": rule(COVER),
        "images": {},
    }
    # An image that is not built now keeps the entry it has.
    names = [args.only] if args.only else list(IMAGES)
    if args.only:
        if not path.exists():
            sys.exit("--only needs a particles.json from a full run to keep the other image's entry.")
        manifest["images"] = {n: e for n, e in json.loads(path.read_text())["images"].items() if n != args.only}
        manifest["images"].get("desk", {}).setdefault("count", DEFAULT_COUNT)

    all_ok = True
    for name in names:
        B = build_portrait(args.remask, debug=args.debug) if name == "portrait" else build_desk(args.count, args.remask, debug=args.debug)
        all_ok &= B["mask_ok"]
        info = write_bin(OUT_DIR / f"{name}.bin", B["P"])
        P = read_bin(OUT_DIR / f"{name}.bin", RULES[name])      # everything below is drawn from the stored file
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
        entry = {
            "file": f"{name}.bin", "count": count, "width": P["w"], "height": P["h"], "sizeMax": info["sizeMax"],
            "bounds": [round(float(P["x"].min() / P["w"]), 4), round(float(P["y"].min() / P["h"]), 4),
                       round(float(P["x"].max() / P["w"]), 4), round(float(P["y"].max() / P["h"]), 4)],
            "bytes": info["bytes"], "offsets": info["offsets"],
            "groupCounts": {g: c for g, c in counts.items() if c},
            "unseenOnDark": int((~seen).sum()),
            **({"stills": {t: f"{name}-{t}.webp" for t in THEMES}} if name in STILLS else {}),
        }
        if name == "portrait":
            cfg = B["cfg"]
            entry["dotSize"] = rule(HALFTONE)
            entry["lattice"] = {"pitch": round(cfg["pitch"] / P["w"], 6)}
            entry["focus"] = [round(cfg["eyes"][0] / P["w"], 4), round(cfg["eyes"][1] / P["h"], 4)]
        if name in COVERS:
            entry["cover"] = save_cover(name, P)
        manifest["images"][name] = entry
        share = lambda *gs: sum(counts[g] for g in gs) / count * 100
        print(f"  {count} points, {info['bytes'] / 1024:.0f} KB")
        print("  " + ", ".join(f"{g} {c}" for g, c in counts.items() if c))
        if name == "desk":
            print(f"  head {share('face', 'hair', 'lenses'):.1f}%, hands and keyboard {share('hands', 'keyboard'):.1f}%, "
                  f"rest {share('body', 'chair', 'desk', 'phone', 'monitor'):.1f}%")
        pc = lambda a: ", ".join(f"{v:.2f}" for v in np.percentile(a, [1, 25, 50, 75, 99]))
        print(f"  dot diameter in source pixels (1st, 25th, 50th, 75th, 99th percentile): "
              f"dark {pc(P['diam'][seen])}; light {pc(dl)}; largest {P['diam'].max():.2f} / {dl.max():.2f}")
        print(f"  points not seen on the dark theme (dark hair and cloth, seen on the light theme): {int((~seen).sum())}")
        if name == "desk":
            print(f"  lens points outside a lens: {stray}; face points seen through the lenses: {through}")
            all_ok &= stray == 0 and others == through
        else:
            # Every dot must sit on the kept side of the outline, and on the lattice.
            mask = B["alpha_src"] > 0.5
            outside = int((~mask[np.clip(P["y"].astype(int), 0, P["h"] - 1), np.clip(P["x"].astype(int), 0, P["w"] - 1)]).sum())
            near, _ = cKDTree(np.stack([P["x"], P["y"]], axis=1)).query(np.stack([P["x"], P["y"]], axis=1), k=2)
            off = float(np.abs(near[:, 1] - B["cfg"]["pitch"]).max())
            print(f"  dots outside the outline: {outside}; lens points: {int(is_lens.sum())}; "
                  f"nearest neighbour is one pitch away to within {off:.3f} px")
            all_ok &= outside == 0 and not is_lens.any() and off < 0.05

        if name in STILLS:
            save_stills(name, P)
        save_overlays(name, B["rgb_src"], B["alpha_src"], B["rgb"], B["labels"])
        save_previews(name, P, B["rgb_src"], B["alpha_src"])

    manifest["images"] = {n: manifest["images"][n] for n in IMAGES if n in manifest["images"]}
    path.write_text(json.dumps(manifest, indent=2) + "\n")

    after = {n: sha256(p) for n, p in originals.items()}
    if before != after:
        sys.exit("An original in assets-src changed during the run. This must never happen.")
    print("originals untouched (hashes match)")
    if not all_ok:
        sys.exit("One or more checks failed, see above.")


if __name__ == "__main__":
    main()
