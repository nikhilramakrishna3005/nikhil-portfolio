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
    public/particles/desk-dark-first.webp  the dark still in the monitor's other light: the red
                                      it has while the first of the two panels beside the
                                      scene is on. desk-dark.webp is the second panel's gold.
                                      `--stills` redraws it with the others.
    public/particles/desk-cover.webp       soft outline of the figure, used to hide what is
                                      behind it. `--covers` redraws it from the stored
                                      points without rebuilding anything else.
    scripts/previews/                 previews and overlays for checking by eye

Only tone is changed. Features are never redrawn, and any resizing is ordinary
bicubic interpolation.

The scene is a stipple: its dots are spread by weighted relaxation and are close to one
size, and tone is carried mostly by their strength. Every outline is drawn as a line instead:
one row of dots of one size at one spacing.

The furniture is measured from the photo as straight-sided shapes, listed from near to far in
DESK["shapes"], and each shape's edges are moved onto the photo's own edges. A shape's outline
is drawn where the shape is seen, so an edge is drawn once, by the thing in front. The chair's
shell and his body are followed from the mask and smoothed. A line that stops at another is
carried on to it. Then the dots are set: one exactly on every corner and every loose end, the
rest spread evenly between, and no two dots of different lines left crowding each other.

The stipple fills what the lines enclose and keeps a margin from them. It is as dense as it
was when it reached the edges, so the margin takes dots away: `--count` is the budget the
shares are worked out from, and the scene ends up with fewer points than that. His face, hair,
lenses and hands are placed first, from the same random numbers as ever, and do not move when
the furniture is measured again.

The two themes share the points and their places. The dark theme reads a size and a strength
for each, and the light theme reads its own pair (on_paper): there he is a finished drawing in
ink, his hair a stipple of a middle tone in which the curls show, his face, neck and hands one
open skin tone with the features dark, his clothes even fields of dots, and the things around him pale.
His hair and his trousers need more dots for that than the dark theme has, so they get fill that
only the light theme shows (FILLS). It comes after every other point in the file and has no
strength on the dark theme, which draws exactly what it drew without it. His face and hands need
fewer: the dots the light theme leaves out have no strength there. His near arm, which the dark
theme tells from his chest by shading alone, is drawn on paper: its edges in his contour and its
sleeve a step darker, both as fill of his body, in place of the sweater's dots there (paper_arm).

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
from scipy.interpolate import splev, splprep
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
# Fill that only the light theme shows: each of these groups, and the group it fills. On paper his
# hair is a solid mass and his trousers are dense, which the points above are too few for, and his
# near arm has lines and a sleeve of its own, which are the body's fill too. These come after
# every one of them in the file and have no strength on the dark theme, so the points the dark
# theme draws are the ones it always drew, in the order it always had them.
FILLS = {"hairFill": "hair", "bodyFill": "body"}
ALL_GROUPS = GROUPS + list(FILLS)
GA = {name: i for i, name in enumerate(ALL_GROUPS)}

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
#                      colour     of the light, per theme: --screen-light in app/globals.css.
#                                 That is its colour while the second of the two panels beside
#                                 the scene is on
#                      colour_first   its colour while the first panel is on:
#                                 --screen-light-first in app/globals.css. Where a theme has the
#                                 same colour for both, as paper has, one still does for both
#                      at_rest    the live light pulses gently. The stills are drawn at this level
#                      tint, lift how far a fully lit dot takes the light's colour, and how much
#                                 of the way to full strength it is lifted on the dark theme, so
#                                 dots that are bright already stay as they are. On the light
#                                 theme it is only coloured, and only if it is one of `furniture`:
#                                 he is ink alone there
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
        "light": {"colour": {"dark": (0xE9, 0xC3, 0x7B), "light": (0xF2, 0x46, 0x2E)},
                  "colour_first": {"dark": (0xE5, 0x20, 0x2E), "light": (0xF2, 0x46, 0x2E)}, "at_rest": 0.86,
                  "tint": 0.6, "lift": 0.3, "rim_tint": 0.5, "rim_lift": 0.6, "most": 0.85, "grow": 0.05,
                  "groups": {"face": (0.85, 0.4, 0.06, 0.5), "lenses": (0.8, 0.6, 0.06, 0.0),
                             "hands": (0.7, 0.4, 0.05, 0.6), "keyboard": (0.7, 0.4, 0.05, 0.0),
                             "body": (0.8, 0.0, 0.07, 1.0), "hair": (0.35, 0.0, 0.012, 0.6)},
                  "solid": ["face", "hair", "lenses", "hands", "body", "desk"],
                  "reach": 0.32, "cell": 1 / 256, "skin": 2 / 256, "deepest": 0.3, "rim_depth": 0.006,
                  "screen_edge": 0.03, "screen_ends": 0.15, "screen_line": 0.006}}

# Dot size from tone. A dot in one of SIZED_GROUPS fills this share of its cell:
#     fill * cover(v),   cover(v) = base + (1 - base) * v ^ power,   v = its strength, 0..1
# The stored size is the dark-theme diameter, cell * fill * cover(brightness). The light theme
# has a strength and a diameter of its own for every dot, stored beside them: on_paper sets both.
#
# A high base keeps the dots close to one size, so tone comes from strength and the field reads
# as an even print. `fill` is the widest a dot gets, so neighbours never touch.
COVER = {"base": 0.55, "power": 1.0, "fill": 0.82}
SIZED_GROUPS = ["face", "hair", "hands", "body"]

# Kinds of point, used only while building: stipple sized by tone, a lens's, a dot of his own
# outline, stipple of one size, a dot of the furniture's outline.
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
    # Of the rest, the share that fills his clothes and the furniture, and of hands + keyboard the
    # share that fills those. They set how closely the fill is dotted. What they leave over was once
    # spent on stippled edges and is not spent now: a line takes as many dots as its length asks.
    "fill_share_rest": 0.56,
    "fill_share_hands": 0.88,
    # How strong a dot of a line is: the furniture's on each theme, the lines inside his shoes, and
    # his outline from where it faces away from the light to where it faces it.
    "edge_tone": {"dark": 0.58, "light": 0.86},
    "seam_tone": 0.62,
    "line_tone": (0.80, 0.97),
    "line_light": 1.2,
    "tone_blur": (0.6, 1.6),
    "cover": {"lenses": 0.95, "chair": 0.55, "desk": 0.55, "keyboard": 0.7, "phone": 0.7, "monitor": 0.5},
    # The furniture, measured from the photo: each piece as the straight-sided shape it shows, the
    # nearest first, so a piece covers those after it. Its outline is dotted along the shape and its
    # fill stays inside it. A corner need only be within a few pixels of the photo: every edge is
    # moved onto the photo's own edge (see fit_shapes). A corner two shapes share is written the
    # same in both.
    #   group       the group its dots belong to
    #   over_body   it passes in front of him, so the edge between them is its edge. Without this
    #               he is in front of it, and the edge is his outline
    #   under       "shoes": his shoes stand in front of it
    #   region      "shell": the chair's shell is curved. It is found by its colour, as before, and
    #               its outline is followed and smoothed
    #   stroke      a line with nothing inside it
    #   seams       edges inside the shape, between two of its faces
    # A face too thin to hold two lines apart is left as part of its shape: the monitor's rim, the
    # keyboard's front, the two faces of a desk leg.
    "shapes": [
        {"name": "phone", "group": "phone", "over_body": True,
         "points": [(1041, 399), (1081, 397), (1049, 490.5), (1008, 494.5)]},
        # The keyboard's right end stops a pixel or two short of the phone, too little to show the
        # desk between them. It is carried on under the phone, so its long edges end on the phone's.
        {"name": "keyboard", "group": "keyboard", "over_body": True,
         "points": [(774, 481), (962, 460.5), (1019, 468.6), (1019, 475.1), (855, 494), (774, 488)]},
        # The plate the phone stands on is five pixels thick. Its near edge is drawn.
        {"name": "phone plate", "group": "phone", "stroke": True,
         "points": [(972, 497.5), (1032, 501), (1073, 497)]},
        # The stand's upright. The plate it ends in lies flat on the desk, a few pixels from the desk's
        # far edge, and is left to the desk.
        {"name": "monitor stand", "group": "monitor", "over_body": True,
         "points": [(1058, 322), (1121, 322), (1151, 477), (1147, 483), (1096, 488), (1074, 338), (1058, 333)]},
        {"name": "monitor", "group": "monitor", "over_body": True,
         "points": [(940.2, 158.2), (1212.8, 138.4), (1194.7, 394.7), (924.3, 418.2)]},
        # The desk's top is a slab: the two faces of its edge that are seen, then its upper face.
        {"name": "desk edge", "group": "desk", "over_body": True,
         "points": [(587, 501), (897.5, 525), (1325.6, 469.6), (1325.6, 483.6), (897.5, 540), (587, 518)],
         "seams": [[(897.5, 525), (897.5, 540)]]},
        {"name": "desk top", "group": "desk", "over_body": True,
         "points": [(587, 501), (1026, 455), (1325.6, 469.6), (897.5, 525)]},
        # Each foot of the desk is a bar. Its near faces come first: the leg stands on the bar's upper
        # face and ends where that face meets them.
        {"name": "left foot, near faces", "group": "desk", "under": "shoes",
         "points": [(621, 957), (872, 992), (896, 985), (896, 1001), (872, 1008), (621, 972)],
         "seams": [[(872, 992), (872, 1008)]]},
        {"name": "right foot, near faces", "group": "desk", "under": "shoes",
         "points": [(985, 884), (1214, 913.6), (1235.6, 908), (1235.6, 922), (1214, 927.6), (985, 897)],
         "seams": [[(1214, 913.6), (1214, 927.6)]]},
        {"name": "left leg", "group": "desk", "over_body": True,
         "points": [(727, 520), (763, 520), (763, 985), (727, 985)]},
        {"name": "right leg", "group": "desk", "over_body": True,
         "points": [(1082, 505), (1114.6, 505), (1114.6, 905), (1082, 905)]},
        {"name": "left foot, upper face", "group": "desk", "under": "shoes",
         "points": [(621, 957), (646, 951), (896, 985), (872, 992)]},
        {"name": "right foot, upper face", "group": "desk", "under": "shoes",
         "points": [(985, 884), (1004, 878), (1235.6, 908), (1214, 913.6)]},
        {"name": "chair shell", "group": "chair", "region": "shell"},
        # The wooden legs run up under the shell, which covers their tops.
        {"name": "chair leg, right", "group": "chair",
         "points": [(659.3, 685), (688, 685), (712, 951), (696, 950)]},
        {"name": "chair leg, front", "group": "chair",
         "points": [(570, 676), (604.5, 676), (501, 934), (481, 931)]},
        {"name": "chair leg, back", "group": "chair",
         "points": [(649, 685), (667, 685), (648, 897), (632, 896)]},
    ],
    # The lines inside his shoes: where the nearer shoe stands in front of the other, and where each
    # upper meets its sole. Each is a smooth curve through its points.
    "shoe_lines": [
        [(884, 890), (900, 900), (920, 916), (938, 930), (954, 942), (964, 953)],
        [(799, 938), (820, 946), (860, 955), (900, 959), (940, 958), (964, 953)],
        [(954, 938), (1000, 941), (1030, 938), (1044, 932)],
    ],
    # How the outlines are dotted. Every outline is one line of dots at one spacing: the furniture's
    # along its shapes, his body's along the smoothed edge of the mask. Lengths are in source pixels.
    #   spacing   from one dot to the next along a line. A dot stands on every corner and every end,
    #             and the dots between two of those are spread evenly, so a stretch may be a little
    #             closer or wider than this
    #   dot       how large a dot of a line is
    #   fit       how far an edge of a shape may be moved to lie on the photo's edge
    #   reach     a loose end is carried on this far to meet the line it stops at
    #   trim      or cut back this far
    #   margin    no fill dot's centre is nearer a line than this many spacings
    #   gap       and no fill dot is so large that less than this many spacings stay clear beside the line
    #   clear     a line stops this many spacings short of his face, hair and hands, which have no line
    #   smooth    how far along its outline the chair's curve is averaged; nicks narrower are closed first
    #   shortest  no piece of line is shorter than this
    #   island    nor is a straight piece of an edge that shows between two things in front of it, as
    #             the keyboard's far edge does between his fingers, unless it is longer than this
    #   corner    an outline that seems to stop this close to its own corner, on both sides, has the corner
    #   even      a dot is set exactly where another line stops at this one only if the steps on either
    #             side of it stay within this share of the spacing; otherwise the line keeps its even dots
    #   apart     no two dots of different lines are left nearer than this many spacings
    "lines": {"spacing": 2.85, "dot": 2.07, "fit": 4.0, "reach": 5.0, "trim": 3.0, "margin": 1.25, "gap": 0.5,
              "clear": 1.0, "smooth": 3.0, "shortest": 7.0, "island": 18.0, "corner": 3.0, "even": 0.13,
              "apart": 0.72},
    # The outline of his body, his clothes and shoes, is followed from the mask and smoothed.
    # Lengths are in source pixels.
    #   own         his other parts, which are left as they are: where the body meets one there is no line
    #   skin        nor around this polygon, where the body's label is bare skin that runs into his jaw
    #   behind      furniture he sits in front of. Its edge along him is his outline
    #   thin        the body's label narrower than this is the fringe of the mask around the furniture
    #   least       and a piece of it smaller than this, in square pixels, is no part of him
    #   smooth      how far along itself the outline is averaged; nicks narrower than this are closed first
    #   coarse      the same against the furniture behind him. That border is not the mask's edge: it
    #               is where two groups were told apart by their tone, and it wavers by a few pixels
    #   near        his outline is followed to within this of anything that passes in front of him,
    #               and from there is carried on to its line
    #   shortest    no piece of outline is shorter than this
    #   lit         the back of his sleeve is lit along its edge and is as light there as the chair it
    #               rests against, so the chair's label takes a strip of it up to 12 pixels wide.
    #               Inside this polygon what is labelled chair is his sleeve, as far as the outline goes.
    #               Its left side is the sleeve's edge, measured from the photo.
    #   shade       below that the opposite: the inside of the chair's shell is in shadow, as dark as
    #               his clothes, and the body's label takes a strip of it up to 17 pixels wide. Inside
    #               this polygon what is labelled body is the chair. Its right side is the edge of his
    #               back and hip, along the dark line where they meet the shell, measured from the photo.
    "outline": {
        "own": ["face", "hair", "lenses", "hands"], "skin": "neck", "behind": ["chair"],
        "lit": [(539, 380), (570, 380), (570, 524), (540, 524), (543, 500), (543, 460), (545, 445), (547, 430),
                (545, 410), (541, 395)],
        "shade": [(515, 520), (540, 520), (538, 528), (537, 536), (538, 544), (541, 552), (541, 566), (543, 572),
                  (548, 580), (550, 588), (552, 598), (554, 608), (557, 616), (560, 624), (564, 632), (566, 640),
                  (515, 640)],
        "thin": 6.0, "least": 1000.0, "smooth": 4.0, "coarse": 12.0, "near": 2.0, "shortest": 20.0,
    },
    "cell_max": 6.0,
    "cell_caps": {"hair": 1.8, "face": 2.4, "hands": 2.4, "body": 4.6},
    "hidden_cap": 3.6,
    "max_dot": 4.6,
    # The light theme: him as a finished drawing in forest ink on paper, and the things around him
    # drawn lightly, so he is what the eye lands on. Every dot keeps its place. What changes is
    # how strong it is and how large, part by part, and his hair and trousers get fill of their own
    # that only this theme shows (FILLS). See on_paper.
    #   skin      face, hands and neck. A dot's strength is floor + (1 - floor) * tone ^ gamma, the
    #             tone being what the photo gave it, so lit skin is a mid tone and brows, eyes and
    #             beard stay darkest. Its size follows its strength, times `size`, and it is never
    #             wider than `fit` of the way to its neighbours. That is how his neck is drawn, and
    #             the features of his face and hands. The rest of his face and hands is `open`:
    #             drawn as his neck is, which has far fewer dots, so the three are one tone. Of
    #             theirs, the ones nearest to an even spread are drawn, as many to a square pixel
    #             as his neck has, each chosen within `stray` of the neck's spacing from its place
    #             in the spread. A dot is as wide as the neck's are, by the area they have on
    #             average, only `swell` more in the darkest skin than in the lightest, and never
    #             wider than `fit` of the way to its neighbours. Its strength is the neck's, weighed
    #             by area, give or take half the way between these two `strength` percentiles of
    #             the neck's, by where the photo's tone lies in `tone`: little enough that his
    #             forehead and his cheeks are as dark as each other. The other dots are not seen,
    #             except in a feature: where the photo's tone runs from the first to the second of
    #             `features`, which is his brows, his nostrils, his lips and his beard and not the
    #             shading of a cheek, or where a dot is nearer the part's edge than the second of
    #             `edge`, in source pixels, and in full nearer than the first. There every dot is
    #             drawn as it was, from `small` of its size at the feature's edge to all of it inside
    #   lenses    what is seen through his glasses, lens dots and face dots alike: strength as for
    #             skin, and a dot is drawn as wide as the first of `size` of its spacing where the
    #             photo is lightest and the second where it is darkest, so his eyes show
    #   frames    his glasses: face dots within `reach` of a lens where the photo is darker than
    #             `dark` are at full strength and as wide as `fit` of their spacing, so the frames
    #             close up into a line
    #   hair      a stipple of a middle tone, darker than his sweater and lighter than his trousers,
    #             in which every dot shows and the curls with them. New dots are set among the
    #             ones it has until no place in it is further than `gap` from a dot. `tone` is
    #             the range of the photo's shading, smoothed over `soft` pixels, that runs from a
    #             highlight on a curl to the shadow between two. `highlight` and `shadow`: a dot's
    #             strength there, and its width as a share of the way to its neighbours, so the
    #             dots are small and pale on a highlight and stand close in shadow. No dot is wider
    #             than `dot`. `rim`: within the first of these, in source pixels, of the hair's edge
    #             it is in shadow whatever the photo has, by up to the second right at the edge: a
    #             row or two of darker dots, so its outline holds. `shut` closes the gaps between curls, a tuft smaller than
    #             `least` square pixels gets no fill, and nothing is set nearer the edge than `inset`
    #   contour   his outline, where his clothes meet the background: its strength, and its dots'
    #             width against the furniture's
    #   sweater, trousers   the cloth's fill. `tone` is the range of the photo's shading that runs
    #             from the first to the second of `strength`, so folds and shadow are darker.
    #             A dot is `dot` wide, `swell` more in the darkest shade than in the lightest, and
    #             never wider than `fit` of the way to its neighbours, nor than `apart` of the way
    #             to the nearest one as the page draws it, so no two touch. The trousers are the part
    #             of him inside `region`, with new dots set between the ones they had until no
    #             place in them is further than `gap` from a dot, so they are dense and dark with
    #             the knees and folds lighter. A hole in them smaller than `holes` square pixels is
    #             filled like the rest
    #   shoes     one mid tone: strength, size against what they had, `fit`, and the strength of
    #             the lines inside them
    #   furniture the chair, the desk, the keyboard, the phone and the monitor with its stand.
    #             `line`: the strength of an outline and its dots' width against his. `fill`: a fill
    #             dot's strength is what it had times the first, kept between the next two, and
    #             its width what it had times the last
    #   arm       his near arm, which the sweater's even field would swallow: its edges drawn in his
    #             contour, and the sleeve a step darker than his chest. All of it is the light
    #             theme's alone (see paper_arm). The lines are measured from the photo:
    #             `upper`    the upper edge of the sleeve, from his outline at the shoulder: the seam
    #                        over the shoulder, the crease where the upper arm lies against his
    #                        chest, the top of the forearm, the top of the cuff, and down the end of
    #                        the cuff to the desk, clear of his hand, which has no line. It turns at
    #                        `corners`: the crook of the arm, the cuff's seam and the end of the cuff
    #             `elbow`    the back of the arm from where it leaves his outline, round the elbow
    #                        to the desk's corner
    #             `under`    the underside of the forearm lies along the far edge of the desk's top,
    #                        from that corner to the end of the cuff. The desk's dots on this line
    #                        are not drawn on paper: his contour is, through the same places
    #             `cuff`     the seam where the cuff's ribbing begins, from the upper edge to the
    #                        desk, at the strength `seam`
    #             An end of a line is set on the dot nearest to it of the line it stops at, no
    #             further away than `snap`, and has no dot of its own; nor is a dot set nearer than
    #             `meet` spacings to a dot of that line. `smooth`: a line passes this near each of
    #             its points, in source pixels.
    #             The sleeve is the part of him these lines and his outline enclose. It is dotted
    #             afresh, `denser` than his chest is, by this share more dots to an area; the dots
    #             the sweater had there are not drawn on paper. A dot is `darker` than the sweater's
    #             rule makes it, by this much strength, and `wider`, by this share. `band`: the
    #             shade along the inside of the arm, where it lies over his body, which is the
    #             upper edge from the seam's end at `from` to the cuff's seam. It reaches this far
    #             into the sleeve, in source pixels, is this much stronger at the edge, and its
    #             dots are this share closer there. `most`: no dot is stronger than this.
    #             `mend`: beside the new lines his chest loses the dots that stood nearer than the
    #             fill's margin. Within the first of these of a line, in source pixels, new ones
    #             are set until no place is further than the second from a dot
    "paper": {
        "skin": {"face": {"floor": 0.55, "gamma": 0.85, "size": 1.12, "fit": 1.0},
                 "hands": {"floor": 0.55, "gamma": 0.75, "size": 1.10, "fit": 0.95},
                 "neck": {"floor": 0.45, "gamma": 0.85, "size": 0.85, "fit": 0.70},
                 "open": {"strength": (42, 58), "swell": 0.05, "fit": 0.70, "small": 0.6, "stray": 0.3,
                          "face": {"features": (0.60, 0.76), "tone": (0.0, 0.45)},
                          "hands": {"features": (0.62, 0.74), "edge": (0.9, 1.5), "tone": (0.0, 0.40)}}},
        "lenses": {"floor": 0.45, "gamma": 0.8, "size": (0.80, 1.20)},
        "frames": {"reach": 3.0, "dark": 0.24, "fit": 1.25, "most": 2.4},
        "hair": {"shut": 3.0, "least": 80.0, "inset": 0.8, "gap": 2.6, "soft": 1.0, "tone": (0.45, 1.0),
                 "rim": (7.0, 0.92), "highlight": (0.55, 0.48), "shadow": (0.92, 0.80), "dot": 3.4},
        "contour": {"strength": 0.98, "size": 1.10},
        "sweater": {"tone": (0.45, 0.95), "strength": (0.52, 0.84), "dot": 3.0, "swell": 0.16, "fit": 0.62, "apart": 0.98},
        "trousers": {"region": [(520, 556), (545, 566), (568, 575), (590, 578), (610, 568), (626, 553), (640, 540),
                                (680, 534), (764, 536), (1010, 518), (1010, 1000), (520, 1000)],
                     "tone": (0.55, 1.0), "strength": (0.66, 0.98), "dot": 3.0, "swell": 0.2, "fit": 0.74,
                     "apart": 0.98, "gap": 3.9, "holes": 200.0},
        "shoes": {"strength": 0.55, "size": 1.0, "fit": 0.85, "seam": 0.80},
        "furniture": {"line": (0.55, 0.85), "fill": (0.45, 0.10, 0.30, 0.85)},
        "arm": {
            "upper": [(547.3, 315.5), (552.5, 308.3), (560, 300), (570, 294), (580, 292), (590, 292.6), (600, 296),
                      (610, 302.5), (620, 312), (628.8, 323.8), (635, 333.8), (638.8, 342.5), (640.3, 351),
                      (640.6, 360), (640, 370), (638.8, 380), (637.8, 390), (637.5, 400), (637, 410), (637.2, 420),
                      (638.3, 427.2), (648, 430.2), (658, 433), (667, 432), (680, 433.6), (688.6, 435),
                      (698.6, 433.6), (708.6, 431.4), (720, 430.6), (725.6, 432.4), (731.4, 436.6), (741, 437.3),
                      (750, 437.4), (759.2, 436.5), (756, 444), (755, 448), (754.6, 452), (754.7, 456),
                      (754.8, 460), (755.5, 464.5), (756.6, 469), (757.8, 474), (758.9, 479), (759.9, 484.2)],
            "corners": [(638.3, 427.2), (725.6, 432.4), (759.2, 436.5)],
            "elbow": [(541.9, 423.9), (545.6, 431), (548.6, 437), (550.6, 442), (552.4, 450), (555.6, 460),
                      (558.9, 470), (563.9, 481), (568.9, 491.4), (573.6, 496.6), (579, 500), (584, 502), (589, 503)],
            "under": [(589, 503), (597.5, 503.6), (599.4, 501.8), (759.9, 484.2)],
            "cuff": [(725.6, 432.4), (721.6, 443), (720.2, 453), (720.5, 464), (722.3, 477), (723.3, 488.2)],
            "snap": 3.0, "smooth": 0.5, "seam": 0.80, "meet": 0.95,
            "denser": 0.30, "darker": 0.06, "wider": 0.06, "most": 0.92,
            "band": {"from": (640.3, 351), "reach": 12.0, "darker": 0.16, "denser": 0.25},
            "mend": (11.0, 5.0),
        },
    },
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


def place_figure(labels: np.ndarray, parts: dict, tone: dict,
                 cfg: dict, count: int, rng: np.random.Generator) -> tuple[dict, float, np.ndarray]:
    """The points of his head and his hands, in source pixels, with the kind of each. Also returns
    how closely the keyboard under his hands was dotted, in dots per pixel of the working grid,
    and where its dots stood.

    These are placed exactly as they were before the outlines were drawn from clean geometry, from
    the same random numbers, so no point of his face, hair, lenses or hands has moved. His hands
    are still placed in one pass with the keyboard under them. The keyboard's own dots from that
    pass are not used: it is filled afresh, inside its outline, by place_fill. They are handed on
    only so the dots at the edge of his hands are sized by the neighbours they had."""
    S = cfg["scale"]
    W = cfg["weight"]
    shape = labels.shape
    solid, hair = parts["solid"], parts["hair"]
    is_ = {g: labels == G[g] for g in GROUPS}
    lens = is_["lenses"]
    B, rim = tone["dark"], tone["rim"]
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

    n_head = int(round(count * cfg["share_head"]))
    n_hands = int(round(count * cfg["share_hands"]))
    n_lens = int(round(n_head * cfg["lens_share"]))
    in_lens = stipple(lens_w, n_lens, S, rng)
    on_head = stipple(head, n_head - n_lens, S, rng, cfg.get("head_passes", 12))

    hw = np.zeros(shape, dtype=np.float32)
    hw[is_["hands"]] = (W["hands"] * (cfg["flat"][0] + cfg["flat"][1] * det))[is_["hands"]]
    hw[is_["keyboard"]] = W["keyboard"]
    both = stipple(hw, int(round(n_hands * cfg["fill_share_hands"])), S, rng)
    px = np.clip((both[:, 0] * S).astype(int), 0, shape[1] - 1)
    py = np.clip((both[:, 1] * S).astype(int), 0, shape[0] - 1)
    on_hands = both[is_["hands"][py, px]]

    xy = np.concatenate([in_lens, on_head, on_hands])
    kind = np.concatenate([np.full(len(in_lens), K_LENS), np.full(len(on_head), K_MAIN), np.full(len(on_hands), K_MAIN)])
    density = (len(both) - len(on_hands)) / max(int(is_["keyboard"].sum()), 1)
    return {"x": xy[:, 0], "y": xy[:, 1], "kind": kind}, density, both[~is_["hands"][py, px]]


def place_fill(first: np.ndarray, labels: np.ndarray, parts: dict, tone: dict, lines: dict,
               cfg: dict, count: int, keyboard_density: float, rng: np.random.Generator) -> dict:
    """The fill of his clothes and of the furniture: points in source pixels, inside the lines.

    No point is nearer a line than the margin, none of his lies outside his outline, and none of
    the chair's inside it. Everything is dotted as closely as it was when the fill reached to the
    edges: the dots there were for the groups as `first` had them are spread over the weight those
    had, and the same rate is kept here. So the margin takes dots away. It does not crowd the rest."""
    S = cfg["scale"]
    W, td, t = cfg["weight"], cfg["tone_density"], cfg["lines"]
    shape = labels.shape
    neck, norm = parts["neck"], tone["norm"]
    det = detail_map(tone["dark"], first != NONE, S, cfg.get("detail_top"))
    in_shoes = poly(shape, cfg["shoe_region"], S) & (tone["lum"] > 0.5)

    def weigh(groups: np.ndarray) -> np.ndarray:
        is_ = {g: groups == G[g] for g in GROUPS}
        cloth = is_["body"] & ~neck
        rw = np.zeros(shape, dtype=np.float32)
        cloth_tf = td["cloth"][0] + (1 - td["cloth"][0]) * norm
        rw[cloth] = (W["body"] * (0.7 + det) * cloth_tf)[cloth]
        shoes = cloth & in_shoes
        rw[shoes] = W["shoes"] * (1.0 + det[shoes])
        skin = neck & is_["body"]
        rw[skin] = W["neck"] * (1.0 + det[skin])
        rw[is_["chair"]] = W["chair"]
        rw[is_["desk"]] = np.where(norm < 0.35, W["desk_dark"], W["desk"])[is_["desk"]]
        rw[is_["monitor"]] = W["monitor"]
        rw[is_["phone"]] = W["phone"]
        return rw

    n_rest = count - int(round(count * cfg["share_head"])) - int(round(count * cfg["share_hands"]))
    rate = n_rest * cfg["fill_share_rest"] / float(weigh(first).sum())       # dots for each unit of weight
    rw = weigh(labels)
    rw[labels == G["keyboard"]] = keyboard_density / rate
    figure = lines["figure"]
    allowed = lines["distance"] >= t["margin"] * t["spacing"]
    allowed &= np.where(labels == G["body"], figure, True) & np.where(labels == G["chair"], ~figure, True)
    rw[~allowed] = 0.0
    p = stipple(rw, int(round(float(rw.sum()) * rate)), S, rng)
    return {"x": p[:, 0], "y": p[:, 1], "kind": np.full(len(p), -1)}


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
                  size_hw: tuple[int, int], lines: dict, first: np.ndarray, under: np.ndarray) -> dict:
    """The stippled points as they are stored: group, strength on both themes, size, depth. The
    dots of the lines are added after, by add_lines.

    His face, hair, lenses and hands are sized and given their depth as they were before the
    outlines were redrawn: by the groups of the first pass, `first`, and with the keyboard dots
    that stood under his hands, `under`, still counted among their neighbours."""
    S = cfg["scale"]
    h, w = size_hw
    x, y, kind = pts["x"], pts["y"], pts["kind"].copy()
    dark, light = tone["dark"], tone["light"]

    px = np.clip((x * S).astype(int), 0, labels.shape[1] - 1)
    py = np.clip((y * S).astype(int), 0, labels.shape[0] - 1)
    group = labels[py, px].copy()
    if (group == NONE).any():
        sys.exit("A point landed outside the mask.")
    sized_group = np.isin(group, [G[g] for g in SIZED_GROUPS])
    # Fill points take their kind from the group they landed in.
    kind[kind == -1] = np.where(sized_group[kind == -1], K_MAIN, K_FLAT)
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

    # Spacing: how far each dot is from its three nearest neighbours, the dots of the lines among them.
    xy = np.stack([x, y], axis=1)
    his = np.isin(group, [G[g] for g in ("face", "hair", "lenses", "hands")]) | is_lens
    dist, _ = cKDTree(np.concatenate([xy, lines["dots"]["xy"]])).query(xy, k=4, workers=-1)
    spacing = dist[:, 1:].mean(axis=1)
    dist, _ = cKDTree(np.concatenate([xy, lines["dots"]["xy"], under])).query(xy[his], k=4, workers=-1)
    spacing[his] = dist[:, 1:].mean(axis=1)

    # Skin, hair and cloth: from the tone wanted to the dot strength that shows it.
    by_tone = np.isin(group, [G[g] for g in SIZED_GROUPS]) | is_lens
    bd = np.where(by_tone, strength_for(bd, "dark"), bd)
    bl = np.where(by_tone, strength_for(bl, "light"), bl)
    bd, bl = q8(bd), q8(bl)

    sized = np.isin(group, [G[g] for g in SIZED_GROUPS])
    cell = np.clip(spacing, 0.3, cfg["cell_max"])
    # The caps are for dots that show on the dark theme. A dot that only shows on the light
    # theme has no neighbours there to match.
    hidden = bd <= 0.0
    for g, cap in cfg.get("cell_caps", {}).items():
        cell = np.where((group == G[g]) & ~hidden, np.minimum(cell, cap), cell)
    cell = np.where(hidden, np.minimum(cell, cfg.get("hidden_cap", cfg["cell_max"])), cell)
    diam = cell * COVER["fill"] * cover(bd)       # dark theme
    diam_light = cell * COVER["fill"] * cover(bl)
    # Groups with an even dot size.
    flat_cover = np.array([cfg["cover"].get(g, 0.95) for g in GROUPS])[group]
    even = np.clip(spacing * flat_cover, 0.6, cfg["max_dot"])
    # Violet reflection dots shrink with their tone like the face dots around them.
    even = np.where(is_lens, cell * COVER["fill"] * cover(bd), even)
    diam = np.where(sized, diam, even)
    diam_light = np.where(sized, diam_light, even)

    # Beside a line a fill dot is no larger than leaves the gap clear between its rim and the line's dots.
    ln = cfg["lines"]
    every = np.concatenate([path["points"] for path in lines["paths"]])
    away, _ = cKDTree(every).query(xy, workers=-1)
    room = 2.0 * (away - ln["dot"] / 2.0 - ln["gap"] * ln["spacing"])
    held = ~his & (np.maximum(diam, diam_light) > room)
    shrink = np.where(held, np.maximum(room, 0.6) / np.maximum(np.maximum(diam, diam_light), 1e-9), 1.0)
    diam, diam_light = diam * shrink, diam_light * shrink

    depth = np.where(his, sample(depth_map(first, tone["dark"], S), x, y, S), sample(depth_map(labels, tone["dark"], S), x, y, S))
    return {"x": x, "y": y, "diam": diam, "diam_light": diam_light, "dark": bd, "light": bl, "depth": depth,
            "group": group, "kind": kind, "in_lens": is_lens, "seam": np.zeros(len(x), dtype=bool), "w": w, "h": h}


def add_lines(P: dict, lines: dict, labels: np.ndarray, tone: dict, cfg: dict) -> dict:
    """Adds the dots of the lines and puts every point in the order of the file.

    A line's dots are all one size. The furniture's are one strength as well. Those of his outline
    have the strength the rim light has there, strongest where the outline faces the light from
    above, and are a little wider on the light theme, as his line always was."""
    S, ln, et = cfg["scale"], cfg["lines"], cfg["edge_tone"]
    xy, of = lines["dots"]["xy"], lines["dots"]["path"]
    n = len(xy)
    paths = lines["paths"]
    his = np.array([paths[k]["kind"] == K_LINE for k in of])
    set_tone = np.array([paths[k]["tone"] if paths[k]["tone"] is not None else np.nan for k in of], dtype=np.float64)
    rim = sample(rim_tone(tone["facing"], cfg), xy[:, 0], xy[:, 1], S)
    dark = q8(np.where(his, np.where(np.isnan(set_tone), rim, set_tone), et["dark"]))
    light = q8(np.where(his, uncover(np.minimum(cover(dark) * cfg["line_light"], 0.97)), et["light"]))
    add = {
        "x": xy[:, 0], "y": xy[:, 1], "diam": np.full(n, ln["dot"]),
        "diam_light": np.where(his, ln["dot"] * cover(light) / cover(dark), ln["dot"]),
        "dark": dark, "light": light,
        "depth": sample(depth_map(labels, tone["dark"], S), xy[:, 0], xy[:, 1], S),
        "group": np.array([G[paths[k]["group"]] for k in of]),
        "kind": np.array([paths[k]["kind"] for k in of]), "in_lens": np.zeros(n, dtype=bool),
        # A line of his with a tone of its own is one inside his shoes, not his outline.
        "seam": np.array([paths[k]["tone"] is not None for k in of]),
    }
    out = {k: np.concatenate([P[k], add[k].astype(P[k].dtype)]) for k in add}
    # Lenses first, then by group, and along a Hilbert curve inside each group.
    rank = np.array([ORDER.index(g) for g in GROUPS])[out["group"]]
    order = np.lexsort((hilbert(out["x"] / P["w"], out["y"] / P["h"]), rank))
    out = {k: v[order] for k, v in out.items()}
    out["w"], out["h"] = P["w"], P["h"]
    return out


# --------------------------------------------------------------------------
# The light theme
# --------------------------------------------------------------------------

def neighbours(xy: np.ndarray, among: np.ndarray | None = None) -> np.ndarray:
    """How far each point is from its three nearest neighbours, on average. `among` are others that count as neighbours too."""
    every = xy if among is None or len(among) == 0 else np.concatenate([xy, among])
    dist, _ = cKDTree(every).query(xy, k=4, workers=-1)
    return dist[:, 1:].mean(axis=1)


def fill_between(region: np.ndarray, held: np.ndarray, gap: float, S: int, iters: int = 8) -> np.ndarray:
    """New points in `region`, set among the points `held`, which stay where they are, until no place
    in it is further than `gap` from a point. Each goes where there is the most room, so they come
    out evenly; then the new ones settle between their neighbours, by the same relaxation as stipple.
    Returns them in source pixels."""
    ys, xs = np.nonzero(region)
    sites = np.stack([(xs + 0.5) / S, (ys + 0.5) / S], axis=1)
    if len(sites) == 0:
        return np.zeros((0, 2), dtype=np.float64)
    tree = cKDTree(sites)
    room, _ = cKDTree(held).query(sites, workers=-1)
    new = []
    while True:
        j = int(np.argmax(room))
        if room[j] < gap:
            break
        new.append(sites[j])
        # Only places nearer to this point than to any other have less room now.
        near = np.asarray(tree.query_ball_point(sites[j], room[j]), dtype=np.int64)
        room[near] = np.minimum(room[near], np.hypot(*(sites[near] - sites[j]).T))
    if not new:
        return np.zeros((0, 2), dtype=np.float64)
    pts = np.array(new)
    for _ in range(iters):
        every = np.concatenate([held, pts])
        _, idx = cKDTree(every).query(sites, workers=-1)
        sw = np.bincount(idx, minlength=len(every))[len(held):]
        sx = np.bincount(idx, weights=sites[:, 0], minlength=len(every))[len(held):]
        sy = np.bincount(idx, weights=sites[:, 1], minlength=len(every))[len(held):]
        live = sw > 0
        pts[live, 0] = sx[live] / sw[live]
        pts[live, 1] = sy[live] / sw[live]
    # A centroid can drift just off a concave region. Put any such point back on its nearest pixel.
    off = ~at(region, pts, S)
    if off.any():
        _, j = tree.query(pts[off])
        pts[off] = sites[j]
    return pts


def nearest_spread(points: np.ndarray, ideal: np.ndarray, stray: float, passes: int = 4) -> np.ndarray:
    """Which of `points` to keep so that they are spread as `ideal` is: the one nearest each ideal
    place first. That alone leaves some too close and some too far apart, since the points are
    where they are. So each in turn is traded for the one, among those within `stray` of its ideal
    place, that stands furthest from the others kept. Returns their indices, sorted."""
    tree = cKDTree(points)
    kept = tree.query(ideal, workers=-1)[1]
    options = tree.query_ball_point(ideal, stray)
    for _ in range(passes):
        for i, among in enumerate(options):
            if len(among) < 2:
                continue
            others = np.delete(points[kept], i, axis=0)
            room = cKDTree(others).query(points[among])[0]
            kept[i] = among[int(np.argmax(room))]
    return np.unique(kept)


def spread_of(points: np.ndarray, region: np.ndarray, density: float, stray: float, S: int, seed: int) -> np.ndarray:
    """Which of `points` to draw so that `region` has `density` of them to a square source pixel,
    evenly spread: the ones nearest to an even spread of that many. Two places in the spread can
    fall to the same point, which leaves fewer than were wanted, so it is done again asking for
    that many more. Returns their indices, sorted."""
    wanted = float(region.sum()) / (S * S) * density
    count = int(round(wanted))
    for _ in range(3):
        ideal = stipple(region.astype(np.float32), count, S, np.random.default_rng(seed))
        chosen = nearest_spread(points, ideal, stray)
        if abs(len(chosen) - wanted) <= 0.01 * wanted:
            break
        count = int(round(count * wanted / len(chosen)))
    return chosen


def curve_through(points, corners=(), smooth: float = 0.5) -> np.ndarray:
    """A smooth line through measured points, as points FINE apart or less. It passes within about
    `smooth` source pixels of each, and exactly through its two ends and through `corners`, which
    are among the points and are where it may turn."""
    points = np.asarray(points, dtype=np.float64)
    turns = [i for i, point in enumerate(points) if any(np.allclose(point, c) for c in corners)]
    cuts = sorted({0, len(points) - 1, *turns})
    out = []
    for a, b in zip(cuts[:-1], cuts[1:]):
        part = points[a:b + 1]
        if len(part) > 3:
            weight = np.ones(len(part))
            weight[[0, -1]] = 1e3
            spline, _ = splprep(part.T, w=weight, s=len(part) * smooth * smooth, k=3)
            length = float(np.hypot(*np.diff(part, axis=0).T).sum())
            fine = np.stack(splev(np.linspace(0.0, 1.0, 2 * int(np.ceil(length / FINE)) + 1), spline), axis=1)
            fine[0], fine[-1] = part[0], part[-1]
            part = fine
        dense, _ = densify(part, False)
        out.append(dense if not out else dense[1:])
    return np.concatenate(out)


def paper_arm(P: dict, light: np.ndarray, sweater: np.ndarray, sweater_at: np.ndarray, shading: np.ndarray,
              labels: np.ndarray, lines: dict, cfg: dict) -> dict:
    """His near arm on the light theme: its edges in his contour, and the sleeve a step darker.

    On the dark theme the arm is told from his chest by the photo's shading alone. On paper the
    sweater is an even field, and without a line the arm is lost in it. So its edges are drawn as
    his outline is, in dots of the same strength, width and spacing: the upper edge of the sleeve
    from the shoulder to the end of the cuff, the back of the arm round the elbow, the underside of
    the forearm, which lies along the desk's far edge, and the seam of the cuff. The sleeve they
    enclose is dotted afresh, a little closer than his chest, in dots a little wider and stronger,
    with a soft shade along the inside of the arm where it lies over his body.

    Nothing the dark theme reads is touched. The new lines and the sleeve's dots are points of the
    body's fill, which only the light theme shows. What they replace is not drawn on paper: the
    sweater's dots inside the sleeve and within the fill's margin of a new line, and the desk's
    dots along the underside of the forearm. `light` is the strength every point has on paper so
    far, `sweater` the points of his sweater's fill, `sweater_at` where the sweater is.

    Returns the new points, and the points that are not drawn on paper."""
    S, t, ln = cfg["scale"], cfg["paper"], cfg["lines"]
    rule, cloth = t["arm"], t["sweater"]
    shape = labels.shape
    xy = np.stack([P["x"], P["y"]], axis=1).astype(np.float64)
    group, kind = P["group"], P["kind"]
    spacing, margin = ln["spacing"], ln["margin"] * ln["spacing"]
    strong, wide = t["contour"]["strength"], ln["dot"] * t["contour"]["size"]
    share = lambda v, lo, hi: np.clip((np.asarray(v, dtype=np.float64) - lo) / (hi - lo), 0.0, 1.0)

    outline = np.flatnonzero((group == G["body"]) & (kind == K_LINE) & ~P["seam"])
    desk = np.flatnonzero((group == G["desk"]) & (kind == K_EDGE))

    def on(point, among):
        """The dot of a line that an end stops at."""
        far, j = cKDTree(xy[among]).query(point)
        if far > rule["snap"]:
            sys.exit(f"The arm: no dot of the line within {rule['snap']} px of {tuple(point)}. Measure it again.")
        return xy[among[j]]

    upper, elbow, seam = (np.array(rule[key], dtype=np.float64) for key in ("upper", "elbow", "cuff"))
    upper[0], upper[-1] = on(upper[0], outline), on(upper[-1], desk)
    elbow[0], elbow[-1] = on(elbow[0], outline), on(elbow[-1], desk)
    seam[-1] = on(seam[-1], desk)
    paths = []
    for name, points, corners, tone in (("sleeve", upper, rule["corners"], None), ("elbow", elbow, (), None),
                                        ("cuff", seam, (), rule["seam"])):
        path = new_path(curve_through(points, corners, rule["smooth"]), False, "body", K_LINE, corners=corners,
                        name=name, tone=tone, curved=True)
        # Each end stops at a line that has a dot there already.
        path["met"] = [True, True]
        paths.append(path)

    # The underside of the forearm: the desk's dots between the elbow's end and the cuff's.
    under = np.array(rule["under"], dtype=np.float64)
    under[0], under[-1] = elbow[-1], upper[-1]
    along, _ = densify(under, False)
    far, place = cKDTree(along).query(xy[desk])
    below = desk[far <= 0.6][np.argsort(place[far <= 0.6])]
    steps = np.hypot(*np.diff(xy[below], axis=0).T)
    if len(below) < 3 or steps.min() < 0.8 * spacing or steps.max() > 1.2 * spacing:
        sys.exit("The arm: the desk's edge under the forearm is not where it was measured. Measure it again.")

    # Their dots. One that would crowd a dot of an older line, where the two meet, is left out.
    older = cKDTree(lines["dots"]["xy"])
    dots, tones = [xy[below]], [np.full(len(below), strong)]
    for path in paths:
        own, _, _ = dots_along(path, spacing, ln["even"])
        own = own[older.query(own)[0] >= rule["meet"] * spacing]
        dots.append(own)
        tones.append(np.full(len(own), strong if path["tone"] is None else path["tone"]))
    line_xy, line_light = np.concatenate(dots), np.concatenate(tones)
    line_diam = np.where(line_light == strong, wide, ln["dot"])
    closest = cKDTree(line_xy).query(line_xy, k=2)[0][:, 1]
    hands = np.flatnonzero((group == G["hands"]) & (light > 0))
    from_hands = cKDTree(xy[hands]).query(line_xy)[0]

    # A dot of the furniture's lines that one of these would touch, as the page draws them, is not drawn.
    rest = np.setdiff1d(np.flatnonzero((kind == K_EDGE) & (light > 0)), below)
    touch = (wide + ln["dot"] * t["furniture"]["line"][1]) * LIVE["dot_scale"] / 2.0
    crowded = rest[cKDTree(line_xy).query(xy[rest])[0] < touch]

    # The sleeve: what the lines and his outline enclose.
    back = np.array([[elbow[0][0] - 20.0, elbow[0][1]], [upper[0][0] - 20.0, upper[0][1]]])
    ring = np.concatenate([paths[0]["points"], along[::-1], paths[1]["points"][::-1], back])
    # The back of the sleeve is lit along its edge, and that strip is labelled as the chair it rests
    # against (see body_region). It is his sleeve all the same, as far as his outline goes.
    sleeve = poly(shape, [[tuple(point) for point in ring]], S) & (sweater_at | (lines["figure"] & (labels == G["chair"])))
    every = paths + [new_path(along, False, "body", K_LINE, name="under")]
    away = line_distance(every, shape, S)
    clear = (lines["distance"] >= margin) & (away >= margin)

    # How closely his chest is dotted.
    chest = sweater & ~at(sleeve, xy, S)
    density = float(chest.sum()) / (float((sweater_at & ~sleeve & (lines["distance"] >= margin)).sum()) / (S * S))

    # The sweater's dots that are not drawn: the sleeve's, and those within the margin of a new line.
    gone = np.flatnonzero(sweater & (at(sleeve, xy, S) | (at(away, xy, S) < margin)))

    # The shade along the inside of the arm: from the end of the shoulder's seam to the cuff's seam.
    band = rule["band"]
    fine = paths[0]["points"]
    first = int(np.argmin(np.hypot(*(fine - np.array(band["from"])).T)))
    last = int(np.argmin(np.hypot(*(fine - np.array(rule["corners"][1])).T)))
    inner = line_distance([new_path(fine[first:last + 1], False, "body", K_LINE)], shape, S)
    shade_at = 1.0 - smoothstep(0.0, band["reach"], inner)

    # The sleeve's own dots, spread evenly inside its lines, closer in the shade.
    room = sleeve & clear
    weight = np.where(room, 1.0 + band["denser"] * shade_at, 0.0).astype(np.float32)
    count = int(round(float(weight.sum()) / (S * S) * density * (1.0 + rule["denser"])))
    inside = stipple(weight, count, S, np.random.default_rng(SEED + 40), iters=24)

    # His chest beside the new lines, where it lost dots: new ones, until it is as close as it was.
    reach, gap = rule["mend"]
    kept = np.setdiff1d(np.flatnonzero(sweater), gone)
    held = np.concatenate([xy[kept], lines["dots"]["xy"], line_xy, inside])
    beside = fill_between(sweater_at & ~sleeve & clear & (away < reach), held, gap, S)

    # Their tone is the sweater's, by the photo's shading there. The sleeve's is a step darker, and
    # darker again in the shade. No dot crowds a line or touches the next dot.
    both = np.concatenate([inside, beside])
    is_sleeve = np.arange(len(both)) < len(inside)
    tones = q8(strength_for(sample(shading, both[:, 0], both[:, 1], S), "light"))
    depth = share(tones, *cloth["tone"])
    lo, hi = cloth["strength"]
    shadow = sample(shade_at.astype(np.float32), both[:, 0], both[:, 1], S)
    strength = lo + (hi - lo) * depth
    strength = np.where(is_sleeve, np.minimum(strength + rule["darker"] + band["darker"] * shadow, rule["most"]), strength)
    all_lines = np.concatenate([lines["dots"]["xy"], line_xy])
    field = np.concatenate([both, xy[kept]])
    near = neighbours(field, all_lines)[:len(both)]
    nearest = cKDTree(field).query(both, k=2, workers=-1)[0][:, 1]
    from_line = np.minimum(sample(lines["distance"].astype(np.float32), both[:, 0], both[:, 1], S),
                           sample(away.astype(np.float32), both[:, 0], both[:, 1], S))
    most = np.maximum(2.0 * (from_line - wide / 2.0 - ln["gap"] * spacing), 0.6)
    size = cloth["dot"] * (1.0 + cloth["swell"] * (depth - 0.5)) * np.where(is_sleeve, 1.0 + rule["wider"], 1.0)
    size = np.minimum(np.minimum(size, near * cloth["fit"]), np.minimum(nearest * cloth["apart"] / LIVE["dot_scale"], most))

    return {
        "xy": np.concatenate([line_xy, both]), "light": np.concatenate([line_light, strength]),
        "diam": np.concatenate([line_diam, size]),
        "unseen": np.concatenate([gone, below, crowded]),
        "told": (f"his arm: {len(line_xy)} dots of line, {len(below)} of them the desk's edge under his forearm, "
                 f"from one to the next {closest.min():.2f} px at the least, {from_hands.min():.2f} px from his hand; "
                 f"sleeve {len(inside)} dots for the {int((sweater & at(sleeve, xy, S)).sum())} the sweater had there, "
                 f"{len(beside)} more for the {len(gone) - int((sweater & at(sleeve, xy, S)).sum())} his chest lost beside the lines, "
                 f"{len(crowded)} of the furniture's dots left out; his chest has {density * 100:.2f} dots to 100 square px, "
                 f"the sleeve {len(inside) / (float(room.sum()) / (S * S)) * 100:.2f}; strength {strength[is_sleeve].mean():.2f} "
                 f"against {light[kept].mean():.2f}, width {size[is_sleeve].mean():.2f} against {P['diam_light'][kept].mean():.2f}"),
    }


def on_paper(P: dict, rgb: np.ndarray, labels: np.ndarray, first: np.ndarray, tone: dict, lines: dict,
             cfg: dict, quiet: bool = False) -> dict:
    """How every point is drawn on the light theme, and the fill that only that theme shows.

    Until here a point's light strength and size are those of a plain positive of the photo, which
    leaves his grey sweater and his hair as a few faint dots between heavy outlines. This makes a
    drawing of him instead, part by part, by cfg["paper"]: his hair a stipple of a middle tone in
    which the curls show, his face, neck and hands one open skin tone with the features dark, his glasses'
    frames closed up, his sweater an even field of mid-tone dots that deepen in the folds, his
    trousers dense and dark with the knees and folds lighter, his shoes a mid tone, and one dark
    line where his clothes meet the background. The furniture is drawn lightly: a thin pale outline
    and a few faint dots inside it.

    His near arm is drawn last (paper_arm): its edges in his contour, and its sleeve a step darker
    than his chest.

    No point moves and none of what the dark theme reads is touched: only `light` and `diam_light`
    are set. A dot that this theme leaves out has no strength here: one of his face or hands, one of
    his sweater where the sleeve is dotted afresh or a new line passes, one of the desk's edge
    where the underside of his forearm is drawn along it. The fill is added after every other
    point, in the groups of FILLS, with no strength on the dark theme."""
    S, t, ln = cfg["scale"], cfg["paper"], cfg["lines"]
    shape = labels.shape
    xy = np.stack([P["x"], P["y"]], axis=1)
    group, kind = P["group"], P["kind"]
    was, wide = P["light"].copy(), P["diam_light"].copy()
    light, diam = was.copy(), wide.copy()
    spacing = neighbours(xy)
    here = lambda raster: at(raster, xy, S)
    share = lambda v, lo, hi: np.clip((np.asarray(v, dtype=np.float64) - lo) / (hi - lo), 0.0, 1.0)

    # The parts of him. His neck is skin, though it is in the body's group.
    body = group == G["body"]
    line, seam = kind == K_LINE, P["seam"]
    shoes_at = fill_holes(close_(poly(shape, cfg["shoe_region"], S) & (tone["lum"] > 0.5), 2 * S))
    trousers_at = poly(shape, t["trousers"]["region"], S) & ~shoes_at
    neck_at = neck_skin(rgb, labels, cfg)
    neck = body & here(neck_at) & ~line
    shoes = body & here(shoes_at)
    trousers = body & here(trousers_at) & ~shoes
    cloth = {"trousers": trousers & ~line & ~neck, "sweater": body & ~trousers & ~shoes & ~neck & ~line}

    # Skin: a mid tone, with the features dark. Each dot is as large as its new strength makes it.
    for name, sel in (("face", group == G["face"]), ("hands", group == G["hands"]), ("neck", neck)):
        rule = t["skin"][name]
        light[sel] = rule["floor"] + (1.0 - rule["floor"]) * np.power(was[sel], rule["gamma"])
        diam[sel] = np.minimum(wide[sel] * cover(light[sel]) / cover(was[sel]) * rule["size"], spacing[sel] * rule["fit"])

    # Through his glasses: skin and eyes, like the rest of his face. The dots there are small and
    # close, lens dots and face dots among each other, and too faint on paper at the size the dark
    # theme has them. So each is as wide as its share of the way to its neighbours, by its tone:
    # skin seen through the glass stays open, and his eyes and their shadow close up.
    rule = t["lenses"]
    glass = group == G["lenses"]
    sel = glass | (P["in_lens"] & (group == G["face"]))
    light[sel] = rule["floor"] + (1.0 - rule["floor"]) * np.power(was[sel], rule["gamma"])
    drawn = spacing[sel] * (rule["size"][0] + (rule["size"][1] - rule["size"][0]) * was[sel])
    diam[sel] = drawn / np.where(glass[sel], min(LIVE["dot_scale"], LIVE["lens_scale"]), LIVE["dot_scale"])

    # His glasses: the dark of the frames, around the lenses, closes up into a line.
    rule = t["frames"]
    lens = labels == G["lenses"]
    frames = dilate(poly(shape, cfg["lens_rois"], S), int(round(rule["reach"] * S))) & ~lens & (tone["lum"] < rule["dark"])
    sel = (group == G["face"]) & here(frames)
    light[sel] = 1.0
    diam[sel] = np.maximum(diam[sel], np.minimum(spacing[sel] * rule["fit"], rule["most"]))

    # His face and his hands, opened up to the stipple of his neck, so the three are one skin. The
    # dark theme has many more dots on them than his neck has. Here a share of them is drawn, the
    # ones nearest to an even spread as close as the neck's, at the size and the strength of the
    # neck's dots, and the rest are not seen. The features are the exception: where the photo is
    # darkest, every dot is drawn as it was, small, close and dark, so his brows, nostrils, lips and
    # beard, the edge of his face and the gaps between his fingers stay drawn in full. The shading
    # of his cheeks and his temple is not a feature. His glasses and what is seen through them are
    # left as they are.
    rule = t["skin"]["open"]
    pitch = float(np.median(spacing[neck]))
    # The neck as one tone: how many dots it has to a square source pixel, the width of a dot with
    # the area its dots have on average, and their strength, weighed by area. Skin drawn with these
    # three is as dark as the neck is, taken as a whole.
    density = float(neck.sum()) / (float(neck_at.sum()) / (S * S))
    dot = float(np.sqrt(np.mean(np.square(diam[neck]))))
    even = float((light[neck] * np.square(diam[neck])).sum() / np.square(diam[neck]).sum())
    low, high = np.percentile(light[neck], rule["strength"])
    pale, deep = even - (high - low) / 2.0, even + (high - low) / 2.0
    glasses = glass | P["in_lens"] | ((group == G["face"]) & here(frames))
    opened = {}
    for name in ("face", "hands"):
        own = rule[name]
        part = np.nonzero((group == G[name]) & ~glasses)[0]
        region = (labels == G[name]) & ~frames
        chosen = spread_of(xy[part], region, density, rule["stray"] * pitch, S, SEED + 30 + len(opened))
        feature = smoothstep(*own["features"], was[part])
        if "edge" in own:
            inside = cv2.distanceTransform((labels == G[name]).astype(np.uint8), cv2.DIST_L2, 5) / S
            feature = np.maximum(feature, 1.0 - smoothstep(*own["edge"], sample(inside.astype(np.float32), xy[part, 0], xy[part, 1], S)))
        shade = share(was[part[chosen]], *own["tone"])
        near = neighbours(xy[part[chosen]])
        size = np.minimum(dot * (1.0 + rule["swell"] * (shade - 0.5)), near * rule["fit"])
        # A dot that is not of the spread is seen only in a feature, and comes in with it.
        fine_light = np.where(feature > 0, light[part], 0.0)
        fine_diam = diam[part] * (rule["small"] + (1.0 - rule["small"]) * feature)
        f = feature[chosen]
        fine_light[chosen] = (pale + (deep - pale) * shade) * (1.0 - f) + light[part[chosen]] * f
        fine_diam[chosen] = size * (1.0 - f) + diam[part[chosen]] * f
        light[part], diam[part] = fine_light, fine_diam
        drawn = feature > 0
        drawn[chosen] = False
        opened[name] = (len(chosen), int(drawn.sum()), len(part), float(np.median(near)),
                        len(chosen) / (float(region.sum()) / (S * S)))

    # Hair: a stipple of its own, of a middle tone, in which the curls show. The dots it has stay
    # where they are, and new ones are set between them until none of it is bare. Where the photo has
    # a highlight on a curl a dot is paler and smaller, and in the shadow between two curls the dots
    # are dark and stand close. A strand that lies apart from the mass keeps its tone.
    rule = t["hair"]
    region = close_(labels == G["hair"], int(round(rule["shut"] * S))) & ~np.isin(labels, [G["face"], G["lenses"]])
    region = drop_small(region, int(round(rule["least"] * S * S)))
    inside = cv2.distanceTransform(region.astype(np.uint8), cv2.DIST_L2, 5) / S     # source pixels in from its edge
    sel = group == G["hair"]
    within = sel & here(region)
    more = fill_between(region & (inside >= rule["inset"]), xy[within], rule["gap"], S)
    both = np.concatenate([xy[within], more])
    near = neighbours(both)
    shade = share(sample(blur(tone["light"], rule["soft"] * S), both[:, 0], both[:, 1], S), *rule["tone"])
    # Along its edge the hair is in shade whatever the photo has there, so its outline holds.
    rim = 1.0 - smoothstep(rule["inset"], rule["rim"][0], sample(inside.astype(np.float32), both[:, 0], both[:, 1], S))
    shade = np.maximum(shade, rule["rim"][1] * rim)
    (lit_k, lit_fit), (dark_k, dark_fit) = rule["highlight"], rule["shadow"]
    strength = lit_k + (dark_k - lit_k) * shade
    size = np.minimum(near * (lit_fit + (dark_fit - lit_fit) * shade), rule["dot"])
    n = int(within.sum())
    light[within], diam[within] = strength[:n], size[:n]
    hair_fill = {"xy": more, "light": strength[n:], "diam": size[n:]}

    # His outline, and the lines inside his shoes.
    sel = body & line & ~seam
    light[sel] = t["contour"]["strength"]
    diam[sel] = ln["dot"] * t["contour"]["size"]
    light[body & seam] = t["shoes"]["seam"]

    # The furniture: a thin pale outline, and a few faint dots inside it.
    rule = t["furniture"]
    sel = kind == K_EDGE
    light[sel], diam[sel] = rule["line"][0], ln["dot"] * rule["line"][1]
    sel = kind == K_FLAT
    light[sel] = np.clip(was[sel] * rule["fill"][0], rule["fill"][1], rule["fill"][2])
    diam[sel] = wide[sel] * rule["fill"][3]

    # His shoes: one mid tone.
    rule = t["shoes"]
    sel = shoes & ~line
    light[sel] = rule["strength"]
    diam[sel] = np.minimum(wide[sel] * rule["size"], spacing[sel] * rule["fit"])

    # The trousers' fill: new dots between the ones they have, inside his outline and clear of every line.
    rule = t["trousers"]
    held = cloth["trousers"]
    every_line = np.concatenate([path["points"] for path in lines["paths"]])
    allowed = fill_holes((labels == G["body"]) & trousers_at & lines["figure"], int(round(rule["holes"] * S * S)))
    allowed &= lines["distance"] >= ln["margin"] * ln["spacing"]
    more = fill_between(allowed, np.concatenate([xy[held], lines["dots"]["xy"]]), rule["gap"], S)

    # Cloth: an even field of dots. The photo's shading runs from the lighter strength to the darker.
    # A new dot is shaded as the ones around it were: by the tone of the patch it stands for.
    mask = (labels != NONE).astype(np.float32)
    sigma = cfg["tone_blur"][1] * S
    shading = blur(tone["light"] * mask, sigma) / np.maximum(blur(mask, sigma), 1e-3)
    more_was = q8(strength_for(sample(shading, more[:, 0], more[:, 1], S), "light"))
    new = {}
    for name, sel in cloth.items():
        rule = t[name]
        extra = more if name == "trousers" else np.zeros((0, 2))
        both = np.concatenate([xy[sel], extra])
        tones = np.concatenate([was[sel], more_was if name == "trousers" else np.zeros(0)])
        shade = share(tones, *rule["tone"])
        lo, hi = rule["strength"]
        near = neighbours(both, lines["dots"]["xy"])
        nearest = cKDTree(both).query(both, k=2, workers=-1)[0][:, 1]
        away, _ = cKDTree(every_line).query(both, workers=-1)
        # No dot is so wide that it crowds a line: the same gap the fill has always kept.
        room = np.maximum(2.0 * (away - ln["dot"] * t["contour"]["size"] / 2.0 - ln["gap"] * ln["spacing"]), 0.6)
        size = np.minimum(rule["dot"] * (1.0 + rule["swell"] * (shade - 0.5)), near * rule["fit"])
        # Nor does it touch the dot next to it, at the size the page draws them.
        size = np.minimum(np.minimum(size, nearest * rule["apart"] / LIVE["dot_scale"]), room)
        strength = lo + (hi - lo) * shade
        n = int(sel.sum())
        light[sel], diam[sel] = strength[:n], size[:n]
        if len(extra):
            new["bodyFill"] = {"xy": extra, "light": strength[n:], "diam": size[n:]}

    # His near arm: its edges and its sleeve, which are fill, and what is not drawn in their place.
    sweater_at = (labels == G["body"]) & lines["figure"] & ~trousers_at & ~shoes_at & ~neck_at
    arm = paper_arm({**P, "diam_light": diam}, light, cloth["sweater"], sweater_at, shading, labels, lines, cfg)
    light[arm["unseen"]] = 0.0
    new["bodyFill"] = {key: np.concatenate([new["bodyFill"][key], arm[key]]) for key in ("xy", "light", "diam")}

    new["hairFill"] = hair_fill

    out = dict(P)
    out["light"], out["diam_light"] = q8(light), diam
    for name in FILLS:
        if name not in new:
            continue
        f = new[name]
        fx, fy = f["xy"][:, 0], f["xy"][:, 1]
        m = len(fx)
        order = np.argsort(hilbert(fx / P["w"], fy / P["h"]), kind="stable")
        add = {
            "x": fx, "y": fy,
            # Not seen on the dark theme: no strength, and the smallest size the file can hold.
            "diam": np.zeros(m), "dark": np.zeros(m),
            "diam_light": f["diam"], "light": q8(f["light"]),
            # It moves with what it fills when the scene turns toward the pointer.
            "depth": sample(depth_map(first, tone["dark"], S), fx, fy, S),
            "group": np.full(m, GA[name]), "kind": np.full(m, K_MAIN), "in_lens": np.zeros(m, dtype=bool),
            "seam": np.zeros(m, dtype=bool),
        }
        for key, values in add.items():
            out[key] = np.concatenate([out[key], values[order].astype(out[key].dtype)])
    if not quiet:
        print("  light theme: " + ", ".join(f"{name} {len(new[name]['xy'])}" for name in FILLS if name in new)
              + f" fill points; sweater {int(cloth['sweater'].sum())}, trousers {int(cloth['trousers'].sum())}, "
              + f"shoes {int((shoes & ~line).sum())}, frames {int(((group == G['face']) & here(frames)).sum())}")
        print(f"  light theme: his neck has {density * 100:.2f} dots to 100 square px, {pitch:.2f} px apart, {dot:.2f} px wide, "
              f"strength {even:.2f}; drawn as it is, strength {pale:.2f} to {deep:.2f}: "
              + "; ".join(f"{name} {spread} of {every} dots, {per * 100:.2f} to 100 square px, {apart:.2f} px apart, {fine} more in its features"
                          for name, (spread, fine, every, apart, per) in opened.items()))
        print("  light theme: " + arm["told"])
    return out


# --------------------------------------------------------------------------
# Outlines: clean geometry
# --------------------------------------------------------------------------
#
# Every outline is a line of dots at one spacing, with a dot on each corner and each end. The
# furniture's lines run along the shapes measured in cfg["shapes"]. The chair's shell and his body
# are curved, and theirs run along the smoothed edge of what the mask shows of them. A line is
# drawn only where its thing is seen: where something stands in front, the edge between the two is
# the nearer thing's, and the line behind stops exactly at it. Fill dots keep clear of every line.

def crossing(a: np.ndarray, b: np.ndarray):
    """Where the lines through two pairs of points cross, or None if they are nearly parallel."""
    da, db = a[1] - a[0], b[1] - b[0]
    den = da[0] * db[1] - da[1] * db[0]
    if abs(den) < 0.17 * np.hypot(*da) * np.hypot(*db):      # nearer than 10 degrees to parallel
        return None
    t = ((b[0][0] - a[0][0]) * db[1] - (b[0][1] - a[0][1]) * db[0]) / den
    return a[0] + da * t


def fit_edge(image: np.ndarray, a: np.ndarray, b: np.ndarray, reach: float, rng: np.random.Generator):
    """The photo's own edge along the line from `a` to `b`, as its two ends, or None if there is none.

    Across the line, at many places along it, the place is found where the photo changes most, and
    the nearer the line the more a change counts. The straight line most of those places agree on is
    the edge. Where something covers the edge the places found are scattered and are left out."""
    d = b - a
    length = float(np.hypot(*d))
    if length < 12.0:
        return None
    d = d / length
    n = np.array([-d[1], d[0]])
    ts = np.linspace(0.12, 0.88, max(int(0.76 * length), 8)) * length
    offs = np.arange(-reach, reach + 0.125, 0.25)
    px = a[0] + ts[:, None] * d[0] + offs[None, :] * n[0]
    py = a[1] + ts[:, None] * d[1] + offs[None, :] * n[1]
    one = lambda x, y: sample(image, x.ravel(), y.ravel(), 1.0).reshape(x.shape)
    step = np.abs(one(px + 0.5 * n[0], py + 0.5 * n[1]) - one(px - 0.5 * n[0], py - 0.5 * n[1]))
    step = step * np.exp(-np.square(offs / reach))[None, :]
    strong = step.max(axis=1) >= 0.012
    t, o = ts[strong], offs[step.argmax(axis=1)[strong]]
    need = max(6, int(0.45 * len(ts)))
    if len(t) < need:
        return None
    best = None
    for _ in range(300):
        i, j = rng.choice(len(t), size=2, replace=False)
        if abs(t[j] - t[i]) < 0.25 * length:
            continue
        slope = (o[j] - o[i]) / (t[j] - t[i])
        agree = np.abs(o - (o[i] + slope * (t - t[i]))) <= 0.5
        if best is None or agree.sum() > best.sum():
            best = agree
    if best is None or best.sum() < need:
        return None
    slope, start = np.polyfit(t[best], o[best], 1)
    ends = start + slope * np.array([0.0, length])
    if np.abs(ends).max() > reach:
        return None
    return np.array([a + n * ends[0], b + n * ends[1]])


def fit_shapes(cfg: dict, rgb_src: np.ndarray, quiet: bool = False) -> list[dict]:
    """The furniture's shapes with their straight edges moved onto the photo's own edges, and their
    corners set where those edges cross. An edge the photo does not show clearly, because it is
    short or mostly covered, stays where it was measured. A corner written the same in two shapes
    is the same corner in both."""
    reach = cfg["lines"]["fit"]
    # The photo with its dark end lifted, so the black desk legs stand off the black ground.
    image = blur(np.power(np.clip(luma(rgb_src), 0.0, 1.0), 0.45), 0.7)
    rng = np.random.default_rng(SEED + 23)
    shared: dict[tuple, np.ndarray] = {}
    key = lambda point: (round(float(point[0]), 3), round(float(point[1]), 3))
    shapes = []
    for piece in cfg["shapes"]:
        piece = dict(piece)
        if "points" in piece:
            hint = np.asarray(piece["points"], dtype=np.float64)
            n = len(hint)
            sides = [(i, i + 1) for i in range(n - 1)] + ([] if piece.get("stroke") else [(n - 1, 0)])
            lines, fitted = [], 0
            for i, j in sides:
                both = key(hint[i]) in shared and key(hint[j]) in shared      # an edge of a shape already fitted
                found = None if both else fit_edge(image, hint[i], hint[j], reach, rng)
                fitted += found is not None
                lines.append(found if found is not None else np.array([hint[i], hint[j]]))
            points = hint.copy()
            for v in range(n):
                if key(hint[v]) in shared:
                    points[v] = shared[key(hint[v])]
                    continue
                into = [line for line, (i, j) in zip(lines, sides) if j == v]
                out = [line for line, (i, j) in zip(lines, sides) if i == v]
                if into and out:
                    at = crossing(into[0], out[0])
                    if at is not None and np.hypot(*(at - hint[v])) <= 1.5 * reach:
                        points[v] = at
                elif into:
                    points[v] = into[0][1]
                elif out:
                    points[v] = out[0][0]
            moved = np.hypot(*(points - hint).T)
            for v in range(n):
                shared.setdefault(key(hint[v]), points[v])
            piece["points"] = points
            piece["seams"] = [np.array([shared.get(key(p), np.asarray(p, dtype=np.float64)) for p in seam])
                              for seam in piece.get("seams", [])]
            if not quiet:
                print(f"    {piece['name']:<24} {fitted} of {len(sides)} edges fitted to the photo, corners moved "
                      f"{moved.mean():.2f} px on average, {moved.max():.2f} px at most")
        shapes.append(piece)
    return shapes


def chair_shell(rgb: np.ndarray, cfg: dict) -> np.ndarray:
    """The chair's shell, by its colour: smooth and light, where the knitted jumper next to it is
    darker once its texture is averaged out."""
    S = cfg["scale"]
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    shell = poly(rgb.shape[:2], cfg["chair_shell"], S) & (blur(luma(rgb), 3.0 * S) > 0.45) & (sat < 0.14)
    return fill_holes(close_(drop_small(shell, 200 * S * S), 3 * S), max_area=400 * S * S)


def white_shoes(rgb: np.ndarray, cfg: dict) -> np.ndarray:
    """His shoes, which stand in front of the desk's feet."""
    S = cfg["scale"]
    return drop_small(open_(poly(rgb.shape[:2], cfg["shoe_region"], S) & (luma(rgb) > 0.55), 3 * S), 1500 * S * S)


def shape_groups(labels: np.ndarray, rgb: np.ndarray, solid: np.ndarray, shapes: list[dict], cfg: dict):
    """The groups again, with the furniture cut to its measured shapes, and for each pixel the shape
    it shows: its place in `shapes`, or NONE. His face, hair, lenses and hands are as build_groups
    found them. What no shape claims is his body, or the pixel or two of fringe the mask leaves
    around the furniture."""
    S = cfg["scale"]
    his = np.isin(labels, [G[g] for g in ("lenses", "face", "hair", "hands")])
    groups = np.where(his, labels, NONE).astype(np.uint8)
    owner = np.full(labels.shape, NONE, dtype=np.uint8)
    shoes = dilate(white_shoes(rgb, cfg), S)
    for i, piece in enumerate(shapes):
        where = chair_shell(rgb, cfg) if piece.get("region") == "shell" else None
        if where is None:
            if piece.get("stroke"):
                continue
            where = poly(labels.shape, [tuple(p) for p in piece["points"]], S)
        if piece.get("under") == "shoes":
            where = where & ~shoes
        take = where & solid & (groups == NONE)
        groups[take] = G[piece["group"]]
        owner[take] = i
    groups[solid & (groups == NONE)] = G["body"]
    return groups, owner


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
            paths.append({"points": smooth, "closed": True})
            continue
        # Start where the outline is outside the zone, so no run inside it is cut in two.
        start = int(np.argmin(inside))
        inside = np.roll(inside, -start)
        smooth = np.roll(smooth, -start, axis=0)
        edges = np.flatnonzero(np.diff(np.concatenate([[False], inside, [False]]).astype(np.int8)))
        for a, b in zip(edges[::2], edges[1::2]):
            if b - a >= shortest:
                paths.append({"points": smooth[a:b], "closed": False})
    if whole is not None:
        # Even-odd: an outline inside another is a hole in it.
        cv2.fillPoly(whole, [np.round(loop * 16).astype(np.int32) for loop in loops], 1, lineType=cv2.LINE_8, shift=4)
    return paths


# Along a line there is a point every quarter of a source pixel.
FINE = 0.25


def densify(points: np.ndarray, closed: bool) -> tuple[np.ndarray, list[int]]:
    """The line through `points` with a point every FINE or less, and where its corners are among them."""
    points = np.asarray(points, dtype=np.float64)
    ring = np.concatenate([points, points[:1]]) if closed else points
    out, corners, count = [], [], 0
    for a, b in zip(ring[:-1], ring[1:]):
        n = max(int(np.ceil(np.hypot(*(b - a)) / FINE)), 1)
        corners.append(count)
        out.append(a + (b - a) * (np.arange(n) / n)[:, None])
        count += n
    if not closed:
        corners.append(count)
        out.append(ring[-1:])
    return np.concatenate(out), corners


def at(raster: np.ndarray, xy: np.ndarray, S: int) -> np.ndarray:
    """What a map over the working grid holds at positions given in source pixels."""
    ix = np.clip((xy[:, 0] * S).astype(int), 0, raster.shape[1] - 1)
    iy = np.clip((xy[:, 1] * S).astype(int), 0, raster.shape[0] - 1)
    return raster[iy, ix]


def stretches(seen: np.ndarray, closed: bool, gap: int, least: int):
    """The stretches of a line that are seen, each as its first point and how many follow. On a
    closed line a stretch may run past the last point to the first. A break shorter than `gap`
    points is closed, and a stretch shorter than `least` is dropped. None if a closed line is seen
    all the way round."""
    n = len(seen)
    if seen.all():
        return None if closed else [(0, n)]
    if not seen.any():
        return []
    runs = lambda mask: list(zip(*[iter(np.flatnonzero(np.diff(np.concatenate([[False], mask, [False]]).astype(np.int8))))] * 2))
    shift, work = 0, seen.copy()
    if closed:
        # Start in the middle of the longest break, so no stretch is cut in two.
        longest = max(runs(np.concatenate([~work, ~work])), key=lambda run: run[1] - run[0])
        shift = int((longest[0] + (longest[1] - longest[0]) // 2) % n)
        work = np.roll(work, -shift)
    for a, b in runs(~work):
        if a > 0 and b < n and b - a < gap:
            work[a:b] = True
    return [(int((a + shift) % n), int(b - a)) for a, b in runs(work) if b - a >= least]


def new_path(points: np.ndarray, closed: bool, group: str, kind: int, corners=(), name: str = "", tone=None,
             curved: bool = False) -> dict:
    """A line to be dotted: its points FINE apart, its corners, the places other lines stop at it
    (filled in by join_ends), for each of its two ends whether it stops at another line, and
    whether it is a followed curve and not a measured straight edge."""
    return {"points": np.asarray(points, dtype=np.float64), "closed": closed, "group": group, "kind": kind,
            "corners": [np.asarray(c, dtype=np.float64) for c in corners], "joins": [], "met": [False, False],
            "name": name, "tone": tone, "curved": curved}


def shape_paths(shapes: list[dict], owner: np.ndarray, figure: np.ndarray, his: np.ndarray, near_him: np.ndarray,
                cfg: dict) -> list[dict]:
    """The outlines of the straight-sided shapes, where they are seen.

    A stretch of a shape's edge is drawn if the shape itself is seen just inside it, and what lies
    just outside is the open ground or something further away. If what lies outside is nearer, the
    edge is that thing's and it draws it. Against him the edge belongs to whichever is in front.
    Nothing is drawn within `near_him`, close to his face, hair and hands, `his`, except a corner
    they leave in sight."""
    S, t = cfg["scale"], cfg["lines"]
    gap, least = int(round(1.0 / FINE)), int(round(t["shortest"] / FINE))
    paths = []
    for i, piece in enumerate(shapes):
        if "points" not in piece:
            continue
        group, name = piece["group"], piece["name"]
        if piece.get("stroke"):
            dense, corners = densify(piece["points"], False)
            under = at(owner, dense, S)
            seen = (under != NONE) & (under > i) & ~at(near_him, dense, S)
            for first, count in stretches(seen, False, gap, least):
                inner = [dense[c] for c in corners if first < c < first + count - 1]
                paths.append(new_path(dense[first:first + count], False, group, K_EDGE, inner, name))
            continue
        dense, corners = densify(piece["points"], True)
        x, y = piece["points"][:, 0], piece["points"][:, 1]
        turn = np.sign(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))
        ahead = np.roll(dense, -1, axis=0) - dense
        ahead /= np.maximum(np.hypot(ahead[:, 0], ahead[:, 1]), 1e-9)[:, None]
        inward = turn * np.stack([-ahead[:, 1], ahead[:, 0]], axis=1)
        # The mask may stop a pixel or two short of a measured edge, so the shape is looked for twice.
        own = (at(owner, dense + 1.0 * inward, S) == i) | (at(owner, dense + 2.5 * inward, S) == i)
        beyond = at(owner, dense - 1.0 * inward, S)
        him = at(figure, dense - 1.0 * inward, S)
        open_ground = (beyond == NONE) & (~him | bool(piece.get("over_body")))
        hidden = ((beyond != NONE) & (beyond < i)) | (him & ~bool(piece.get("over_body"))) | at(his, dense, S)
        seen = own & (((beyond != NONE) & (beyond > i)) | open_ground) & ~hidden & ~at(near_him, dense, S)
        # Right at a corner the look inward leaves the shape, and the edge seems to stop a pixel or
        # two short of it on both sides. If nothing stands in front there, the corner is seen.
        span, n = int(round(t["corner"] / FINE)), len(dense)
        for c in corners:
            before = [k for k in range(1, span + 1) if seen[(c - k) % n]]
            after = [k for k in range(1, span + 1) if seen[(c + k) % n]]
            if before and after:
                between = (c + np.arange(-before[0], after[0] + 1)) % n
                if not hidden[between].any():
                    seen[between] = True
        found = stretches(seen, True, gap, least)
        if found is None:
            paths.append(new_path(dense, True, group, K_EDGE, [dense[c] for c in corners], name))
        else:
            for first, count in found:
                idx = (first + np.arange(count)) % len(dense)
                inside = set(idx[1:-1].tolist())
                inner = [dense[c] for c in corners if c in inside]
                if inner or count * FINE >= t["island"]:
                    paths.append(new_path(dense[idx], False, group, K_EDGE, inner, name))
        for seam in piece.get("seams", []):
            dense, corners = densify(seam, False)
            seen = (at(owner, dense, S) == i) & ~at(near_him, dense, S)
            for first, count in stretches(seen, False, gap, least):
                inner = [dense[c] for c in corners if first < c < first + count - 1]
                paths.append(new_path(dense[first:first + count], False, group, K_EDGE, inner, name + ", seam"))
    return paths


def refine(points: np.ndarray, closed: bool) -> np.ndarray:
    """A followed outline with a point every FINE or less."""
    return densify(points, closed)[0]


def body_region(labels: np.ndarray, owner: np.ndarray, shapes: list[dict], cfg: dict):
    """His body as one region, and its outline as smooth paths in source pixels.

    The body is its label without the fringe the mask leaves around the furniture. Its outline is
    followed all the way round: against the open ground, and against the chair he sits in front of.
    It is left out where he meets his own face, hair or hands, which are drawn as they were, and
    where the desk, the monitor, the keyboard or the phone passes in front of him: that edge is
    theirs, and his outline is carried on to it by join_ends.

    Two places need telling. The back of his sleeve is lit along its edge and is as light there as
    the chair it rests against, so the chair's label takes a strip of it up to 12 pixels wide:
    inside `lit`, what is labelled chair is his sleeve. Below that the opposite: the inside of the
    chair's shell is in shadow, as dark as his clothes, and the body's label takes a strip of it up
    to 17 pixels wide: inside `shade`, what is labelled body is the chair. The polygons' sides
    along him are measured from the photo."""
    S, t = cfg["scale"], cfg["outline"]
    shape = labels.shape
    figure = drop_small(open_(labels == G["body"], int(round(t["thin"] * S / 2.0))), int(t["least"] * S * S))
    lit, shade = poly(shape, t["lit"], S), poly(shape, t["shade"], S)
    behind = np.isin(labels, [G[g] for g in t["behind"]])
    figure = (figure | (lit & behind)) & ~shade
    reach = int(round(t["near"] * S))
    over = [i for i, piece in enumerate(shapes) if piece.get("over_body")]
    taken = dilate(np.isin(labels, [G[g] for g in t["own"]]) | np.isin(owner, over), reach)
    taken |= dilate(poly(shape, cfg[t["skin"]], S), reach)
    rough = dilate(behind | lit | shade, reach)
    whole = np.zeros(shape, dtype=np.uint8)
    found = smooth_outlines(figure, ~taken, t["smooth"] * S, t["shortest"] * S, rough, t["coarse"] * S, whole)
    paths = [new_path(refine(path["points"] / S, path["closed"]), path["closed"], "body", K_LINE, name="body", curved=True)
             for path in found]
    return whole.astype(bool), paths


def shell_paths(owner: np.ndarray, labels: np.ndarray, figure: np.ndarray, shapes: list[dict], cfg: dict) -> list[dict]:
    """The outline of the chair's shell, smoothed, where nothing stands in front of it: not along
    him, and not behind the desk. Against its own wooden legs, which run up under it, it is drawn."""
    S, t = cfg["scale"], cfg["lines"]
    paths = []
    for i, piece in enumerate(shapes):
        if piece.get("region") != "shell":
            continue
        region = (owner == i) & ~figure
        nearer = np.isin(labels, [G[g] for g in ("lenses", "face", "hair", "hands")]) | (owner < i) | figure
        zone = ~dilate(nearer, int(round(cfg["outline"]["near"] * S)))
        for path in smooth_outlines(region, zone, t["smooth"] * S, t["shortest"] * S):
            paths.append(new_path(refine(path["points"] / S, path["closed"]), path["closed"], piece["group"], K_EDGE,
                                  name=piece["name"], curved=True))
    return paths


def shoe_paths(labels: np.ndarray, owner: np.ndarray, figure: np.ndarray, cfg: dict) -> list[dict]:
    """The lines inside his shoes, as smooth curves."""
    S, t = cfg["scale"], cfg["lines"]
    least = int(round(t["shortest"] / FINE))
    paths = []
    for line in cfg["shoe_lines"]:
        dense, _ = densify(np.asarray(line, dtype=np.float64), False)
        ends = dense[[0, -1]].copy()
        dense = gaussian_filter1d(dense, 4.0 / FINE, axis=0, mode="nearest")
        dense[[0, -1]] = ends
        seen = at(figure, dense, S) & (at(labels, dense, S) == G["body"])
        for first, count in stretches(seen, False, int(round(1.0 / FINE)), least):
            paths.append(new_path(refine(dense[first:first + count], False), False, "body", K_LINE, name="shoe",
                                  tone=cfg["seam_tone"], curved=True))
    return paths


def join_ends(paths: list[dict], cfg: dict) -> int:
    """Takes every loose end of a line to the line it stops at, so the two meet in a point.

    An end is carried straight on, or cut straight back, to the first place where it crosses
    another line. A curve that would pass the other line by, running beside it, turns to the
    nearest place on it instead; a straight edge never turns. That place is noted on the other
    line, which may set a dot there, and the end is marked as met: its own last dot would be that
    same one. Returns how many ends were joined."""
    t = cfg["lines"]
    every = np.concatenate([path["points"] for path in paths])
    which = np.concatenate([np.full(len(path["points"]), k) for k, path in enumerate(paths)])
    tree = cKDTree(every)
    ts = np.arange(-t["trim"], t["reach"] + FINE / 2.0, FINE)
    ts = ts[np.argsort(np.abs(ts), kind="stable")]
    found = []
    for k, path in enumerate(paths):
        points = path["points"]
        if path["closed"] or len(points) < 10:
            continue
        for end in (0, 1):
            tip = points[0] if end == 0 else points[-1]
            back = points[8] if end == 0 else points[-9]
            way = tip - back
            way = way / max(float(np.hypot(*way)), 1e-9)
            for step in ts:
                place = tip + step * way
                near = [j for j in tree.query_ball_point(place, 0.4) if which[j] != k]
                if near:
                    j = min(near, key=lambda j: float(np.hypot(*(every[j] - place))))
                    found.append((k, end, float(step), every[j].copy(), int(which[j])))
                    break
            else:
                if path["curved"]:
                    near = [j for j in tree.query_ball_point(tip, t["reach"]) if which[j] != k]
                    if near:
                        j = min(near, key=lambda j: float(np.hypot(*(every[j] - tip))))
                        found.append((k, end, 0.0, every[j].copy(), int(which[j])))
    for k, end, step, place, other in found:
        path = paths[k]
        points = path["points"] if end == 1 else path["points"][::-1]
        if step < 0:
            # Cut back to where it crossed.
            gone = np.cumsum(np.hypot(*np.diff(points[::-1], axis=0).T))
            keep = len(points) - 1 - int(np.searchsorted(gone, -step))
            points = points[:max(keep, 2)]
        last = points[-1]
        n = max(int(np.ceil(np.hypot(*(place - last)) / FINE)), 1)
        points = np.concatenate([points, last + (place - last) * (np.arange(1, n + 1) / n)[:, None]])
        path["points"] = points if end == 1 else points[::-1]
        path["met"][end] = True
        paths[other]["joins"].append(place)
    # A corner that was cut away with the end of its line is no corner of it now.
    for path in paths:
        if path["corners"]:
            near, _ = cKDTree(path["points"]).query(np.array(path["corners"]))
            path["corners"] = [c for c, far in zip(path["corners"], near) if far < 1e-6]
    return len(found)


def trim_stubs(paths: list[dict], spacing: float) -> int:
    """A loose end less than a spacing past a corner of its line is cut back to the corner, so the
    line ends on its corner and not on a stub too short to hold a dot of its own."""
    cut = 0
    for path in paths:
        if path["closed"] or not path["corners"]:
            continue
        for end in (0, 1):
            if path["met"][end]:
                continue
            points = path["points"] if end == 1 else path["points"][::-1]
            back = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(points[::-1], axis=0).T))])
            far, j = cKDTree(points[::-1]).query(np.array(path["corners"]))
            near = [int(i) for i, d in zip(j, far) if d < 1e-6 and 0 < back[i] < spacing]
            if near and len(points) - max(near) >= 3:
                points = points[:len(points) - max(near)]
                path["points"] = points if end == 1 else points[::-1]
                cut += 1
    return cut


def dots_along(path: dict, spacing: float, even: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Dots along a line, `spacing` apart, with one exactly on each corner and on each loose end.
    Between two of those the dots are spread evenly, as near to the spacing as a whole number of
    steps allows. Two corners less than about half a spacing apart share one dot.

    Where another line stops at this one a dot is set exactly there too, if that leaves the steps on
    both sides within `even` of the spacing. Less than a spacing from a corner or an end, that dot
    serves. Otherwise the line keeps its even dots, and the other line stops between two of them.
    An end that stops at another line has no dot of its own. Returns the dots, and for each
    whether it is a loose end's and whether it stands on a corner, an end or a meeting."""
    points, closed = path["points"], path["closed"]
    ring = np.concatenate([points, points[:1]]) if closed else points
    marks = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(ring, axis=0).T))])
    total = float(marks[-1])
    tree = cKDTree(points)

    def places(found, within):
        if not len(found):
            return []
        far, j = tree.query(np.array(found))
        return sorted(float(marks[i]) for i, d in zip(j, far) if d <= within)

    kept: list[float] = [] if closed else [0.0]
    for place in places(path["corners"], 1e-6):
        if place >= total or (place <= 0.0 and not closed):
            continue
        if kept and place - kept[-1] < 0.55 * spacing:
            continue
        kept.append(place)
    if not closed:
        if len(kept) > 1 and total - kept[-1] < 0.55 * spacing:
            kept.pop()
        kept.append(total)
    elif len(kept) > 1 and kept[0] + total - kept[-1] < 0.55 * spacing:
        kept.pop()

    def steps_even(length):
        return abs(length / max(int(round(length / spacing)), 1) - spacing) <= even * spacing

    for place in places(path["joins"], 0.5):
        if not kept:
            kept.append(place)
            continue
        k = int(np.searchsorted(kept, place))
        before = kept[k - 1] if k > 0 else kept[-1] - total
        after = kept[k] if k < len(kept) else kept[0] + total
        if not closed and (k == 0 or k == len(kept)):
            continue
        if min(place - before, after - place) < spacing:
            continue
        if steps_even(place - before) and steps_even(after - place):
            kept.insert(k, place)

    if not kept:
        n = max(int(round(total / spacing)), 3)
        along, fixed = np.arange(n) * total / n, np.zeros(n, dtype=bool)
    else:
        along, fixed = [], []
        for a, b in zip(kept, kept[1:] + ([kept[0] + total] if closed else [])):
            n = max(int(round((b - a) / spacing)), 1)
            along.append(a + (b - a) * np.arange(n) / n)
            fixed.append(np.arange(n) == 0)
        if not closed:
            along.append(np.array([total]))
            fixed.append(np.array([True]))
        along, fixed = np.concatenate(along), np.concatenate(fixed)
        if closed:
            along = along % total
    loose = np.zeros(len(along), dtype=bool)
    if not closed:
        loose[0], loose[-1] = True, True
        keep = np.ones(len(along), dtype=bool)
        keep[0], keep[-1] = not path["met"][0], not path["met"][1]
        along, loose, fixed = along[keep], loose[keep], fixed[keep]
    xy = np.stack([np.interp(along, marks, ring[:, 0]), np.interp(along, marks, ring[:, 1])], axis=1)
    return xy, loose, fixed


def lay_lines(paths: list[dict], cfg: dict, quiet: bool = False) -> dict:
    """The dots of every line: where they are, the path each is on, and whether it is a loose end's.

    Where two lines run into each other at a flat angle their dots would crowd for a few steps
    before the lines part or meet. So each line gives up the dots at its ends that stand nearer
    than `apart` spacings to another line's: a line further away before a nearer one, since `paths`
    runs from near to far. What is then still too close is a line passing a corner of another, and
    there the corner's dot stays."""
    t = cfg["lines"]
    spacing, apart = t["spacing"], t["apart"] * t["spacing"]
    xy, of, loose, fixed = [], [], [], []
    for k, path in enumerate(paths):
        dots, ends, set_ = dots_along(path, spacing, t["even"])
        xy.append(dots)
        of.append(np.full(len(dots), k))
        loose.append(ends)
        fixed.append(set_)
    xy, of, loose, fixed = np.concatenate(xy), np.concatenate(of), np.concatenate(loose), np.concatenate(fixed)
    # A meeting with no dot near it gets its own end's dot after all.
    tree = cKDTree(xy)
    back = [(path["points"][0 if end == 0 else -1], k, end) for k, path in enumerate(paths) if not path["closed"]
            for end in (0, 1) if path["met"][end]]
    back = [(tip, k, end) for tip, k, end in back if tree.query(tip)[0] > 0.8 * spacing]
    for tip, k, end in back:
        at_ = int(np.flatnonzero(of == k)[0]) if end == 0 else int(np.flatnonzero(of == k)[-1]) + 1
        xy = np.insert(xy, at_, tip, axis=0)
        of, loose, fixed = np.insert(of, at_, k), np.insert(loose, at_, True), np.insert(fixed, at_, True)
    tree = cKDTree(xy)
    drop = np.zeros(len(xy), dtype=bool)

    def crowded(i):
        return any(of[j] != of[i] and not drop[j] for j in tree.query_ball_point(xy[i], apart))

    yielded = 0
    for k in range(len(paths) - 1, -1, -1):
        if paths[k]["closed"]:
            continue
        own = np.flatnonzero(of == k)
        for walk in (own, own[::-1]):
            for i in walk[:max(len(own) // 2, 1)]:
                if drop[i] or not crowded(i):
                    break
                drop[i] = True
                yielded += 1
    passed = 0
    for a, b in sorted(tree.query_pairs(apart)):
        if drop[a] or drop[b] or of[a] == of[b]:
            continue
        drop[a if fixed[b] and not fixed[a] else b] = True
        passed += 1
    xy, of, loose, fixed = xy[~drop], of[~drop], loose[~drop], fixed[~drop]
    if not quiet:
        steps = np.concatenate([np.hypot(*np.diff(xy[of == k], axis=0).T) for k in range(len(paths)) if (of == k).sum() > 1])
        whole = steps[steps < 1.8 * spacing]      # not the jump across a dot another line holds
        nearest = cKDTree(xy).query(xy, k=2)[0][:, 1]
        length = sum(float(np.hypot(*np.diff(path["points"], axis=0).T).sum()) for path in paths)
        print(f"  lines: {len(paths)} paths, {length:.0f} px, {len(xy)} dots; from one dot to the next {whole.min():.2f} to "
              f"{whole.max():.2f} px, {np.median(whole):.2f} px in the middle; {100 * np.mean(np.abs(whole / spacing - 1) <= 0.1):.1f}% "
              f"within a tenth of {spacing} px; no two dots nearer than {nearest.min():.2f} px; {len(back)} ends given their "
              f"own dot back, {yielded} dots given up at the ends of lines that run into another, {passed} where a line "
              f"passes another's corner, {int((steps >= 1.8 * spacing).sum())} jumps across such a dot")
    return {"xy": xy, "path": of, "loose": loose, "fixed": fixed}


def line_distance(paths: list[dict], shape: tuple[int, int], S: int) -> np.ndarray:
    """How far every pixel of the working grid is from the nearest line, in source pixels."""
    drawn = np.zeros(shape, dtype=np.uint8)
    for path in paths:
        cv2.polylines(drawn, [np.round(path["points"] * S * 16).astype(np.int32)], path["closed"], 1, lineType=cv2.LINE_8, shift=4)
    return cv2.distanceTransform(1 - drawn, cv2.DIST_L2, 5) / S


def build_lines(labels: np.ndarray, owner: np.ndarray, shapes: list[dict], cfg: dict, quiet: bool = False) -> dict:
    """Every outline of the scene: its paths, their dots, his body as a region, and how far each
    pixel is from the nearest line."""
    S, t = cfg["scale"], cfg["lines"]
    figure, body = body_region(labels, owner, shapes, cfg)
    his = np.isin(labels, [G[g] for g in ("lenses", "face", "hair", "hands")])
    near_him = dilate(his, int(round(t["clear"] * t["spacing"] * S)))
    paths = shape_paths(shapes, owner, figure, his, near_him, cfg) + shell_paths(owner, labels, figure, shapes, cfg)
    paths += body + shoe_paths(labels, owner, figure, cfg)
    joined = join_ends(paths, cfg)
    cut = trim_stubs(paths, t["spacing"])
    if not quiet:
        ends = 2 * sum(not path["closed"] for path in paths)
        print(f"  lines: {joined} of {ends} loose ends carried to the line they stop at, {cut} cut back to a corner")
    dots = lay_lines(paths, cfg, quiet)
    return {"paths": paths, "dots": dots, "figure": figure, "distance": line_distance(paths, labels.shape, S)}


def save_lines(lines: dict, rgb_src: np.ndarray, P: dict, cfg: dict) -> None:
    """The lines and every dot over the photo, for checking by eye: the paths in red, a line's dots
    in yellow, fill dots in white, and in green the dots on corners, ends and meetings."""
    k = 3
    lifted = np.power(np.clip(rgb_src, 0.0, 1.0), 0.45) * 0.55
    img = cv2.resize((lifted * 255).astype(np.uint8), None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    for path in lines["paths"]:
        cv2.polylines(img, [np.round(path["points"] * k * 16).astype(np.int32)], path["closed"], (255, 70, 70), 1,
                      lineType=cv2.LINE_AA, shift=4)
    line = np.isin(P["kind"], [K_EDGE, K_LINE])
    for x, y, d, is_line in zip(P["x"], P["y"], P["diam"], line):
        cv2.circle(img, (int(round(x * k * 16)), int(round(y * k * 16))), int(round(d * k * 8)),
                   (255, 220, 80) if is_line else (235, 235, 235), -1, lineType=cv2.LINE_AA, shift=4)
    for x, y in lines["dots"]["xy"][lines["dots"]["fixed"]]:
        cv2.circle(img, (int(round(x * k * 16)), int(round(y * k * 16))), int(round(0.6 * k * 16)), (60, 255, 120), -1,
                   lineType=cv2.LINE_AA, shift=4)
    Image.fromarray(img).save(PREVIEW_DIR / "desk-outline.png")


# --------------------------------------------------------------------------
# Output
# --------------------------------------------------------------------------

VERSION = 2
# The widest dot the file can hold on the light theme, as a share of the image's height. It is set
# here and not measured from the points, so that a change to one part of him does not shift the
# rounding of every other dot's size. It is the widest dot the file held when his clothes and the
# furniture were drawn as they are, so they are stored to the bit as they were.
INK_SIZE_MAX = 0.005286969143095032
HEADER = struct.Struct("<4sHHIHHfH2xf4x")   # 32 bytes
ATTRS = [("x", "uint16"), ("y", "uint16"), ("size", "uint8"), ("brightness", "uint8"),
         ("ink", "uint8"), ("depth", "int8"), ("group", "uint8"), ("inkSize", "uint8")]


def write_bin(path: Path, P: dict) -> dict:
    n = len(P["x"])
    size_max = float(P["diam"].max() / P["h"])
    ink_size_max = max(INK_SIZE_MAX, float(P["diam_light"].max() / P["h"]))
    arrays = {
        "x": np.round(np.clip(P["x"] / P["w"], 0, 1) * 65535).astype("<u2"),
        "y": np.round(np.clip(P["y"] / P["h"], 0, 1) * 65535).astype("<u2"),
        "size": np.clip(np.round(P["diam"] / P["h"] / size_max * 255), 1, 255).astype(np.uint8),
        "brightness": np.clip(np.round(P["dark"] * 255), 0, 255).astype(np.uint8),
        "ink": np.clip(np.round(P["light"] * 255), 0, 255).astype(np.uint8),
        "depth": np.clip(np.round(P["depth"] * 127), -127, 127).astype(np.int8),
        "group": P["group"].astype(np.uint8),
        "inkSize": np.clip(np.round(P["diam_light"] / P["h"] / ink_size_max * 255), 1, 255).astype(np.uint8),
    }
    blob = HEADER.pack(b"NRKP", VERSION, HEADER.size, n, P["w"], P["h"], size_max, len(ALL_GROUPS), ink_size_max)
    offsets = {}
    for key, _ in ATTRS:
        offsets[key] = len(blob)
        blob += arrays[key].tobytes()
    blob += b"\0" * (-len(blob) % 4)
    path.write_bytes(blob)
    return {"sizeMax": size_max, "inkSizeMax": ink_size_max, "offsets": offsets, "bytes": len(blob)}


def read_bin(path: Path) -> dict:
    """Read a file back exactly as the site will, so renders come from the stored data."""
    blob = path.read_bytes()
    magic, version, hsize, n, w, h, size_max, _, ink_size_max = HEADER.unpack_from(blob, 0)
    assert magic == b"NRKP" and version == VERSION
    off = hsize
    out = {}
    for key, dtype in ATTRS:
        a = np.frombuffer(blob, dtype=np.dtype(dtype).newbyteorder("<"), count=n, offset=off)
        off += a.nbytes
        out[key] = a
    return {
        "x": out["x"] / 65535.0 * w, "y": out["y"] / 65535.0 * h,
        "diam": out["size"] / 255.0 * size_max * h, "diam_light": out["inkSize"] / 255.0 * ink_size_max * h,
        "dark": out["brightness"] / 255.0, "light": out["ink"] / 255.0,
        "depth": out["depth"] / 127.0, "group": out["group"].astype(np.uint8), "w": w, "h": h,
    }


def theme_diameter(P: dict, theme: str) -> np.ndarray:
    """Dot diameters for a theme: each has its own stored."""
    return P["diam"] if theme == "dark" else P["diam_light"]


def without_fills(P: dict) -> dict:
    """The points without the light theme's fill: all that the dark theme has."""
    keep = P["group"] < len(GROUPS)
    return {key: value[keep] if isinstance(value, np.ndarray) else value for key, value in P.items()}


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


def render(P: dict, width: int, theme: str, levels: dict | None = None, first: bool = False) -> np.ndarray:
    """Draw the points as antialiased discs, as the page draws them (see LIVE).

    With `first` the monitor's light is the colour it has while the first panel is on.
    Returns straight-alpha RGBA float, 0..1.
    """
    if theme == "dark":
        P = without_fills(P)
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
    if theme == "light":
        # On paper he is ink alone: the light colours only the things around him.
        t = np.where(np.isin(P["group"], [G[g] for g in LIVE["furniture"]])[:, None], t, 0.0)
    colour = colour * (1.0 - t) + np.array(lv["colour_first" if first else "colour"][theme], dtype=np.float64) / 255.0 * t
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


def first_stills(name: str) -> dict:
    """The stills of the first panel's light: for each theme whose light is another colour then, its file."""
    lv = LIVE["light"]
    return {theme: f"{name}-{theme}-first.webp" for theme in THEMES if lv["colour_first"][theme] != lv["colour"][theme]}


def save_stills(name: str, P: dict) -> None:
    for theme in THEMES:
        save_webp(OUT_DIR / f"{name}-{theme}.webp", render(P, STILLS[name], theme, LIVE["levels"].get(name)))
    for theme, file in first_stills(name).items():
        save_webp(OUT_DIR / file, render(P, STILLS[name], theme, LIVE["levels"].get(name), first=True))


# Images that get a cover, and its width in pixels. It is scaled up in the page, so it is small.
COVERS = {"desk": 768}


def cover_mask(P: dict, width: int) -> np.ndarray:
    """The outline of the figure as soft alpha, 0..1: solid inside, clear outside.

    The page uses it as a CSS mask so the heading behind the head does not show through
    the gaps between dots. Gaps inside the hair and the shirt are filled.
    """
    P = without_fills(P)      # the same outline on both themes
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
    # His head and hands first, as they always were. Then the furniture's shapes, every outline,
    # and the fill inside the outlines.
    his, keyboard_density, under = place_figure(labels, parts, tone, cfg, count, np.random.default_rng(SEED + 1))
    if not quiet:
        print("  shapes")
    shapes = fit_shapes(cfg, rgb_src, quiet)
    first = labels
    labels, owner = shape_groups(first, rgb, solid, shapes, cfg)
    lines = build_lines(labels, owner, shapes, cfg, quiet)
    fill = place_fill(first, labels, parts, tone, lines, cfg, count, keyboard_density, np.random.default_rng(SEED + 2))
    pts = {k: np.concatenate([his[k], fill[k]]) for k in his}
    P = finish_points(pts, labels, tone, cfg, (h, w), lines, first, under)
    P = add_lines(P, lines, labels, tone, cfg)
    if not quiet:
        moved = int((at(first, np.stack([P["x"], P["y"]], axis=1), S) != P["group"]).sum())
        print(f"  {len(fill['x'])} fill points inside the lines; {moved} points are in another group than the first pass gave their pixel")
    P = on_paper(P, rgb, labels, first, tone, lines, cfg, quiet)
    if debug:
        save_lines(lines, rgb_src, P, cfg)
        for key in ("dark", "light"):
            save_png(PREVIEW_DIR / f"{name}-tone-{key}.png", tone[key])
    return {"P": P, "rgb_src": rgb_src, "alpha_src": alpha_src, "rgb": rgb, "labels": labels,
            "tone": tone, "mask_ok": mask_ok, "cfg": cfg, "lines": lines}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--count", type=int, default=DEFAULT_COUNT,
                    help="the budget of points the shares are worked out from; the scene holds somewhat fewer")
    ap.add_argument("--remask", action="store_true", help="rebuild the mask, discarding hand edits")
    ap.add_argument("--debug", action="store_true",
                    help="also save the tone maps, and every line and dot over the photo, to scripts/previews")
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
            print(f"{name}: " + ", ".join([f"{name}-{theme}.webp" for theme in THEMES] + list(first_stills(name).values())))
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
        "version": VERSION,
        "groups": ALL_GROUPS,
        "header": {"bytes": HEADER.size, "layout": "magic 'NRKP', u16 version, u16 headerBytes, u32 count, "
                   "u16 width, u16 height, f32 sizeMax, u16 groupCount, 2 bytes padding, f32 inkSizeMax, "
                   "4 bytes padding; little-endian"},
        "attributes": [{"name": k, "type": t} for k, t in ATTRS],
        "notes": {
            "layout": "After the header, one whole array per attribute, in the order listed.",
            "x, y": "0..65535 across the image width and height, origin top left.",
            "size": "Dot diameter on the dark theme = size / 255 * sizeMax * image height.",
            "inkSize": "Dot diameter on the light theme = inkSize / 255 * inkSizeMax * image height.",
            "brightness": "Dot strength on the dark theme, 0..255. 0 means the dot is not seen on the dark "
                          "theme: such dots are dark hair and cloth, and the fill, which show on the light "
                          "theme only: more dots for his hair and his trousers, and his near arm, which "
                          "is its edges and its sleeve.",
            "ink": "Dot strength on the light theme, 0..255. The light theme is a drawing of its own and "
                   "not a negative: his hair is a dark stipple, his skin one open tone with the "
                   "features dark, his clothes even fields of dots, and the furniture is pale. 0 means "
                   "the dot is not seen on the light theme: such dots are skin of his face and hands, "
                   "which that theme draws with fewer dots, the sweater's dots where the fill draws his "
                   "near arm, and the desk's along the underside of his forearm, where his contour is.",
            "lightFill": "Groups whose points only the light theme shows, and the group each one fills. "
                         "They come after every other point, with brightness 0.",
            "colour": "Dots are the theme's ink colour and lens dots are violet #B79CFF, with strength as "
                      "alpha. On the light theme a lens dot is mix(violet, ink, t) with "
                      "t = minShade + (1 - minShade) * s ^ shadeGamma, at alpha minAlpha + (1 - minAlpha) * s, "
                      "where s is its ink strength; see lensLight.",
            "depth": "-127..127, nearer is larger. Made up for parallax, not measured.",
            "group": "Index into groups. Lens points are always inside a lens. The lenses are clear: face "
                     "points inside a lens are skin and eyes seen through the glass, and lens points are "
                     "the violet reflection.",
            "bounds": "Box around all points as [left, top, right, bottom], 0..1 of the image.",
            "order": "Lenses first, then " + ", ".join(ORDER[1:]) + ", then the fill: " + ", ".join(FILLS)
                     + ". Inside a group points follow a Hilbert curve.",
        },
        "lensLight": {"shadeGamma": LENS_LIGHT["shade_gamma"], "minShade": LENS_LIGHT["min_shade"],
                      "minAlpha": LENS_LIGHT["min_alpha"]},
        "lightFill": FILLS,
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

        counts = {g: int((P["group"] == GA[g]).sum()) for g in ALL_GROUPS}
        dl = theme_diameter(P, "light")
        seen = P["dark"] > 0
        manifest["images"][name] = {
            "file": f"{name}.bin", "count": count, "width": P["w"], "height": P["h"], "sizeMax": info["sizeMax"],
            "inkSizeMax": info["inkSizeMax"],
            "bounds": [round(float(P["x"].min() / P["w"]), 4), round(float(P["y"].min() / P["h"]), 4),
                       round(float(P["x"].max() / P["w"]), 4), round(float(P["y"].max() / P["h"]), 4)],
            "bytes": info["bytes"], "offsets": info["offsets"],
            "groupCounts": {g: c for g, c in counts.items() if c},
            "unseenOnDark": int((~seen).sum()),
            "stills": {t: f"{name}-{t}.webp" for t in THEMES},
            "stillsFirst": first_stills(name),
            "cover": save_cover(name, P),
        }
        drawn = count - sum(counts[g] for g in FILLS)
        share = lambda *gs: sum(counts[g] for g in gs) / drawn * 100
        print(f"  {count} points, {info['bytes'] / 1024:.0f} KB")
        print("  " + ", ".join(f"{g} {c}" for g, c in counts.items() if c))
        print(f"  head {share('face', 'hair', 'lenses'):.1f}%, hands and keyboard {share('hands', 'keyboard'):.1f}%, "
              f"rest {share('body', 'chair', 'desk', 'phone', 'monitor'):.1f}%")
        pc = lambda a: ", ".join(f"{v:.2f}" for v in np.percentile(a, [1, 25, 50, 75, 99]))
        print(f"  dot diameter in source pixels (1st, 25th, 50th, 75th, 99th percentile): "
              f"dark {pc(P['diam'][seen])}; light {pc(dl)}; largest {P['diam'].max():.2f} / {dl.max():.2f}")
        print(f"  points not seen on the dark theme (dark hair and cloth, and the fill, seen on the light theme): {int((~seen).sum())}")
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
