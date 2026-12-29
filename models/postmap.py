"""A schematic relief map for the travel mailbox. Coastlines are drawn by hand.

blender -b --factory-startup --python-exit-code 1 -P models/postmap.py
Append -- --check to inspect the saved model, coordinates and WebP without rendering.
The camera exports top-left Web unit coordinates from the chapter empties.
All geography, settlements and sea lanes are illustrative, not for navigation.
"""

import hashlib
from itertools import combinations
import json
from math import cos, pi, radians, sin
from pathlib import Path
import re
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import haru
import kit as k
import land
import rail
import siting
import town
from kit import V, TAU, ball, box, cylinder, local, loft, loop, piece, pick, screen, u
from letters import pigment

ROOT = k.ROOT
MODEL = ROOT / "models/postmap/japan.blend"
PLATE = ROOT / "public/mementos/postmap-japan.webp"
DATA = ROOT / "src/data/postmap.json"

# Schematic screen units, x eastwards and y southwards. Land is at z=0.
CITIES = {
    "hakata": (15.3, 68.9),
    "unzen": (13.1, 72.9),
    "naha": (11.7, 90.6),
    "kobe": (37.0, 62.9),
    "nara": (43.0, 63.4),
    "osaka": (40.0, 63.0),
    "kurashiki": (30.1, 62.7),
    "aizome": (35.3, 68.4),
    "hida": (55.6, 54.5),
    "kanazawa": (51.1, 51.3),
    "gokayama": (53.5, 52.0),
    "yokohama": (70.8, 59.0),
    "aomori": (67.0, 32.0),
    "otaru": (68.2, 16.4),
    "gunma": (65.0, 51.0),
    "theatre": (70.6, 56.4),
    "tokyo": (72.3, 56.3),
}
# Calibration for seven 48 CSS pixel hit areas at the smallest target width.
CENTRES = [CITIES[k] for k in ("otaru", "aomori", "theatre", "gokayama", "kobe", "naha")]
CENTRES.append(tuple((a + b) / 2 for a, b in zip(CITIES["hakata"], CITIES["unzen"])))

SEA = -0.39
NAVY, RED, PAPER, GOLD = "20445a", "df392b", "fff4d8", "ffc057"
ICE, WHITE = "b0e8d5", "fffdf1"
BAYS = {
    "Hokkaido": [
        (73, 3.1),
        (75.8, 5.3),
        (78.2, 7.4),
        (84.6, 10.6),
        (88, 10.9),
        (91.4, 9.2),
        (90.3, 12.5),
        (92.1, 14.9),
        (95.1, 15.6),
        (91, 16.9),
        (86.8, 16.7),
        (84, 18),
        (81.1, 20.1),
        (80, 22.9),
        (75, 20.6),
        (72.7, 20.2),
        (70.9, 22.1),
        (69.5, 21.5),
        (67.4, 20.3),
        (66.3, 22.2),
        (67.8, 23.9),
        (64.5, 24.8),
        (62.6, 26.2),
        (62.2, 23.2),
        (60.3, 22.3),
        (61, 19.6),
        (64.5, 18.7),
        (63.1, 15.5),
        (67, 15.9),
        (70.1, 13.8),
        (70.7, 11.9),
        (69.8, 10.8),
        (72.4, 8.9),
        (72.0, 6.3),
    ],
    "Honshu": [
        (63.6, 29.1),
        (66, 29.1),
        (66.1, 31.0),
        (68, 30.6),
        (69.5, 31.3),
        (70.2, 28.8),
        (67.8, 29.1),
        (68.4, 27.6),
        (71.5, 27.2),
        (72.3, 31.2),
        (74.6, 32.6),
        (76.3, 35.5),
        (76, 38.8),
        (74.8, 39.3),
        (75.8, 40.3),
        (74, 41),
        (75.1, 42.2),
        (73.6, 43.2),
        (75.8, 46.1),
        (76, 49.5),
        (77.7, 52.7),
        (80.1, 54.8),
        (77.9, 56.6),
        (77, 59.1),
        (74.2, 60.6),
        (73.7, 59.9),
        (74.8, 57.9),
        (73.6, 56.9),
        (72.7, 58.3),
        (72, 59.9),
        (69.9, 59.9),
        (67.6, 59.7),
        (66.4, 62.7),
        (64.8, 64.4),
        (64, 61.9),
        (62.6, 62.2),
        (60.4, 64.6),
        (57.3, 64.2),
        (54.2, 63.6),
        (52.7, 63.8),
        (54, 61.9),
        (52.6, 61.3),
        (51.6, 63),
        (49.7, 61.4),
        (48.2, 62.4),
        (49, 64.6),
        (46.1, 66.1),
        (44.8, 68.9),
        (42.8, 69.6),
        (40.3, 67.4),
        (40.9, 65.5),
        (39.4, 64.3),
        (40.8, 63.7),
        (39.2, 63.6),
        (36.3, 63.7),
        (33.8, 62.9),
        (30.7, 63.4),
        (28.6, 64.8),
        (27.2, 64.1),
        (26.3, 65.8),
        (23, 65.1),
        (20.9, 66.2),
        (19, 65.1),
        (19.8, 62.5),
        (22.4, 61.5),
        (25.6, 59.2),
        (29.2, 57.8),
        (30.3, 56.2),
        (32.0, 56.9),
        (37.4, 56.5),
        (39.3, 55.7),
        (39.9, 57.4),
        (42.0, 56.8),
        (43.1, 58.2),
        (45.3, 57.4),
        (48, 53.9),
        (50.3, 50.3),
        (50.6, 47.7),
        (53.2, 46.4),
        (51.8, 49.7),
        (54.1, 49.4),
        (56.8, 47.4),
        (60.1, 46.1),
        (61.3, 43.8),
        (63.4, 41.9),
        (63.9, 38.6),
        (62.4, 37.4),
        (63.8, 36.6),
        (64.4, 34.6),
        (62.8, 33.9),
        (63.8, 32.2),
    ],
    "Shikoku": [
        (23.5, 70.5),
        (26.4, 68.6),
        (27.3, 67.1),
        (29.6, 67.4),
        (32.8, 65.5),
        (35.4, 66.4),
        (37.1, 67.9),
        (35.6, 70),
        (34.3, 70.2),
        (33.1, 72.4),
        (30.6, 71.0),
        (28.6, 72.1),
        (26.5, 74.5),
        (25.2, 73.5),
        (25.4, 71.7),
    ],
    "Kyushu": [
        (9.4, 68.9),
        (12.4, 69),
        (13.4, 67.6),
        (15.1, 68.1),
        (17.7, 67),
        (18.7, 68.8),
        (20.5, 68.5),
        (21.5, 70.2),
        (19.9, 71.5),
        (21.1, 72.5),
        (19.5, 75.1),
        (18.2, 79.6),
        (15.9, 81.6),
        (15.8, 79.0),
        (14.2, 79.1),
        (14.2, 81.6),
        (12.7, 80.9),
        (12.9, 77.4),
        (14.6, 75.3),
        (15.3, 72.8),
        (14.4, 71.2),
        (13.4, 71.7),
        (14.2, 73.4),
        (11.9, 74.4),
        (11, 72.9),
        (9.4, 75),
        (9.9, 71.5),
        (8.1, 70.2),
    ],
    "Okinawa": [
        (8.5, 93.1),
        (9.4, 91.1),
        (11.1, 90.1),
        (10.7, 89.3),
        (12.8, 89.3),
        (13.9, 88.0),
        (13, 87.1),
        (15.2, 87.3),
        (17.5, 85.9),
        (19.2, 86.2),
        (17.8, 88),
        (16.3, 89.5),
        (14.2, 89.8),
        (12.2, 91.5),
        (11.7, 93.5),
        (10.6, 92.7),
    ],
}


def coast(name, chart, color, width=1):
    """Continuous cliffs and submerged turquoise shelves follow the sculpted coast."""
    points = loop([screen(*p) for p in chart], 4)
    if sum(a.x * b.y - a.y * b.x for a, b in zip(points, points[1:] + points[:1])) < 0:
        points.reverse()
    siting.terrain(points)
    count = len(points)
    normal = []
    for i in range(count):
        d = points[(i + 1) % count] - points[i - 1]
        normal.append(V((d.y, -d.x, 0)).normalized())
    rings = []
    for z, displacement in [
        (SEA - 0.04, 0.46),
        (SEA + 0.024, 0.46),
        (-0.342, 0.276),
        (-0.309, 0.245),
        (-0.286, 0.134),
        (-0.155, 0.082),
        (-0.114, 0.048),
        (-0.026, 0.031),
        (0, 0),
    ]:
        rim = []
        for i, p in enumerate(points):
            swell = 1 + (0.16 * sin(0.63 * i) + 0.10 * sin(0.38 * i)) * min(1, displacement * 4)
            rim.append(p + normal[i] * (displacement * width * swell) + V((0, 0, z)))
        rings.append(rim)
    colors = ["65b9b4", "73d7c7", "90e0c3", "dbedb1", "f6d690", "b98244", "85a44e", color]
    with piece(name):
        loft(rings, [c for c in colors for j in range(count)] + ["438f8e", color])


def islands():
    k.collection("01 • Raised coastlines")
    siting.coasts.clear()
    for (name, chart), color in zip(
        BAYS.items(), ["c8dcaa", "b9d576", "abcc62", "c4d56b", "a7d568"]
    ):
        coast(name, chart, color)
    for name, x, y, rx, ry, angle in [
        ("Sado", 57.8, 42.4, 1.1, 2.0, -0.57),
        ("Awaji", 37.9, 65.5, 0.75, 1.01, -0.42),
        ("Tsushima", 10.6, 64.0, 0.81, 1.32, -0.34),
        ("Amakusa", 11.5, 76, 0.96, 0.85, 0),
        ("Yakushima", 14.0, 83.6, 0.73, 0.68, 0),
        ("Tanegashima", 17, 83.1, 0.48, 1.18, -0.31),
        ("Oki", 29.4, 53.4, 0.85, 0.67, 0),
        ("Rishiri", 69.7, 6.1, 0.89, 0.62, 0),
        ("Kerama", 6.7, 91.6, 0.62, 0.51, 0),
        ("Miyako", 6.3, 95.1, 0.9, 0.67, 0.17),
        ("Pacific headland", 87.2, 61.2, 2.55, 1.67, 0.07),
    ]:
        chart = []
        for i in range(10):
            a = TAU * i / 10
            dx, dy = rx * cos(a) * u(0.8, 1.15), ry * sin(a) * u(0.80, 1.15)
            chart.append(
                (x + dx * cos(angle) - dy * sin(angle), y + dx * sin(angle) + dy * cos(angle))
            )
        coast(name, chart, pick(["9dc65f", "9dc769", "c1cf6f"]), 0.62)


def water():
    k.collection("02 • Water, wind and foam")
    with piece("Open ocean"):
        box((0, 0, SEA - 0.51), (55, 65, 1.02), "4baebf")
    # A north-to-south wash runs through the paper shader under the islands.
    nt = k.COLORS["4baebf"].node_tree
    mix = next(o for o in nt.nodes if o.type == "MIX_RGB")
    geo = next(o for o in nt.nodes if o.type == "NEW_GEOMETRY")
    dot = nt.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = (-0.019, 0.016, 0)
    bias = nt.nodes.new("ShaderNodeMath")
    bias.operation = "ADD"
    bias.inputs[1].default_value = 0.5
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements.new(0.46)
    for stop, hue in zip(ramp.color_ramp.elements, ["4296ae", "69bec4", "a9ded1"]):
        stop.color = (*k.srgb(hue), 1)
    nt.links.new(geo.outputs["Position"], dot.inputs[0])
    nt.links.new(dot.outputs["Value"], bias.inputs[0])
    nt.links.new(bias.outputs["Value"], ramp.inputs[0])
    nt.links.new(ramp.outputs["Color"], mix.inputs[1])
    with piece("Glints"):
        for i in range(280):
            x, y = u(-1, 101), u(-1, 101)
            p = screen(x, y, SEA + 0.012)
            if siting.dry(p):
                continue
            c = pick(["a0e3d3", "e7f4d8", "84d2ca", "6fbcc0", "b6e4d4"])
            length = u(0.09, 0.45)
            box(p, (length, u(0.018, 0.048), 0.009), c, rot=u(-0.11, 0.11))
            if i % 4 == 0:
                box(p + V((0.2, -0.128, 0)), (length * 0.56, 0.033, 0.009), c)
    with piece("Swells"):
        for x, y, count in [
            (5, 14, 2),
            (17, 41, 3),
            (44, 12, 2),
            (47, 29, 3),
            (48, 40, 2),
            (85, 33, 2),
            (93, 48, 3),
            (5, 81, 2),
            (41, 80, 3),
            (91, 88, 3),
            (57, 96, 2),
            (27, 93, 2),
        ]:
            for j in range(count):
                p = screen(x + 2.26 * j, y, SEA + 0.022)
                path = [
                    p + V((s * 0.315, 0.147 * cos(s * pi / 2), 0))
                    for s in [-1, -0.66, -0.33, 0, 0.33, 0.66, 1]
                ]
                k.spine(path, 0.049, 0, 0.012, "c7ebd9")


def route(path):
    waterline = loop([screen(x, y, SEA + 0.016) for x, y in path], 12, False)
    with piece("Mail boat passage"):
        for p, angle in k.spaced(waterline, 0.51):
            box(p, (0.267, 0.066, 0.017), PAPER, rot=angle)


def boat():
    """The captain and mailbag face the camera, while the prow points along the lane."""
    k.collection("03 • Haru's mail boat")
    with local(screen(24, 25.8, SEA), radians(10), 1.13):
        with piece("Bow wave"):
            for s in (-1, 1):
                for j in range(3):
                    path = loop(
                        [
                            (2.78, 0.02 * s, 0.064),
                            (1.62, 1.05 * s, 0.03),
                            (-1.27, (1.14 + 0.32 * j) * s, 0.02),
                            (-3.95 - j * 0.65, (1.64 + 0.47 * j) * s, 0.04),
                        ],
                        7,
                        False,
                    )
                    k.spine(path, 0.139 - j * 0.043, 0, 0.021, WHITE)
                for i in range(7):
                    ball((u(-3.4, -2.8), s * u(0.05, 0.98), 0.04), (0.34, 0.112, 0.041), ICE, 12)
        with piece("Coastal packet"):

            def hull(r, z):
                return [
                    (x * r, y * r, z)
                    for x, y in [
                        (-2.4, -0.76),
                        (-1.5, -0.96),
                        (0.98, -0.93),
                        (1.90, -0.65),
                        (2.77, 0),
                        (1.90, 0.65),
                        (0.98, 0.93),
                        (-1.50, 0.96),
                        (-2.40, 0.76),
                    ]
                ]

            for z0, r0, z1, r1, col in [
                (-0.13, 0.83, 0.34, 0.93, NAVY),
                (0.31, 0.92, 0.73, 0.99, RED),
                (0.70, 0.98, 0.93, 1.03, PAPER),
                (0.91, 1.03, 1.04, 1.07, NAVY),
                (1.01, 0.93, 1.07, 0.96, "c78c4d"),
            ]:
                loft([hull(r0, z0), hull(r1, z1)], col, 0.027)
            for x in [-1.39, -0.77, -0.15, 0.47]:
                cylinder((x, -0.92, 0.567), 0.137, 0.115, NAVY, 0.012, 24, rot=(pi / 2, 0, 0))
                cylinder((x, -0.99, 0.567), 0.087, 0.052, GOLD, 0.008, 20, rot=(pi / 2, 0, 0))
            box((-1.73, 0.24, 1.56), (0.93, 1.0, 1.09), PAPER, 0.083)
            box((-1.73, 0.24, 1.756), (0.96, 1.04, 0.41), "2d616c", 0.051)
            box((-1.73, 0.24, 2.17), (1.16, 1.24, 0.207), RED, 0.058)
            cylinder((-1.73, 0.24, 2.65), 0.301, 0.82, NAVY, 0.02, 24)
            cylinder((-1.73, 0.24, 2.68), 0.318, 0.315, RED, 0.024, 24)
            for x, y, z, r in [
                (-1.84, 0.24, 3.43, 0.23),
                (-2.22, 0.24, 3.87, 0.36),
                (-2.84, 0.24, 4.15, 0.50),
                (-3.37, 0.24, 4.41, 0.52),
                (-3.91, 0.23, 4.28, 0.357),
            ]:
                ball((x, y, z), (1.32 * r, r, r), "fff8dc", 20)
        with piece("Outward sack"):
            box((-1.31, -0.818, 1.42), (1.505, 0.156, 1.00), PAPER, 0.045, (radians(-19), 0, 0))
            with local((-1.31, -0.93, 1.46), (radians(-19), 0, 0)):
                k.stroke([(-0.727, 0, 0.459), (0, 0, -0.034), (0.727, 0, 0.459)], 0.064, RED)
                cylinder((0, -0.052, -0.047), 0.168, 0.111, RED, 0.018, 24, rot=(pi / 2, 0, 0))
        with piece("Captain's scarf and paws"):
            ball((0.55, 0, 1.52), (0.82, 0.67, 0.92), haru.OCHRE, 24)
            ball((0.55, -0.086, 1.81), (1.04, 0.72, 0.33), RED, 24)
            for s in (-1, 1):
                ball((0.59 + s * 0.66, -0.728, 1.35), (0.276, 0.395, 0.31), haru.WHITE, 24)
        with local((0.46, 0.26, 2.35), 0, 1.60):
            haru.head()
        k.PARTS[-1].rotation_euler = (radians(-35), radians(-6), radians(15))


def compass():
    """A small eight-point rose embossed in the sea. North is straight up."""
    with piece("Wind rose", screen(26.8, 44.2, SEA + 0.042), 0, (1, 1 / sin(k.ANGLE), 1)):
        for j in range(32):
            with local(rot=TAU * j / 32):
                box((0, 1.35, 0), (0.035, 0.192 if j % 4 else 0.319, 0.027), "f7f2d2")
        for j in range(8):
            r = 1.72 if j % 2 == 0 else 0.94
            w = 0.268 if j % 2 == 0 else 0.17
            with local((0, 0, 0.05 if j % 2 == 0 else 0.021), TAU * j / 8):
                a, b = ("c34b2b", "f69447") if j == 0 else ("528992", "f5ebc5")
                k.mesh(
                    [(0, r, 0), (-w, 0.25, 0), (0, 0.105, 0), (w, 0.25, 0), (0, 0.25, 0.105)],
                    [(3, 2, 1, 0), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)],
                    [a, a, a, b, b],
                )
        cylinder((0, 0, 0.105), 0.177, 0.052, NAVY, n=24)
        cylinder((0, 0, 0.145), 0.117, 0.055, GOLD, n=24)


def daytime_crossing():
    k.collection("04 • Island connections")
    route([(13, 94), (27, 96), (44, 86), (66, 86), (79, 77), (82, 68), (78, 61)])
    route([(36, 25), (45, 23), (52, 18.2), (60, 17)])
    town.boat(screen(73.2, 81.8, SEA), -21, 1.54, True)
    town.lighthouse(screen(87.2, 61.2), 0.60)
    compass()
    with piece("Gulls"):
        for x, y, s in [
            (31.5, 12, 1.32),
            (38, 10, 1),
            (40, 15, 0.85),
            (81, 79, 1.02),
            (86, 76, 0.86),
            (91, 66, 0.93),
            (91, 69, 0.73),
            (7, 57, 1.15),
            (13, 55, 0.79),
        ]:
            with local(screen(x, y, 1), u(-0.35, 0.35), s):
                path = [
                    (-0.69, 0.09, 0.09),
                    (-0.37, 0.04, 0.21),
                    (0, 0, 0),
                    (0.37, 0.04, 0.21),
                    (0.69, 0.09, 0.09),
                ]
                k.stroke(path, 0.105, WHITE)


def ridge(x, y, r, h, hue, ice=False):
    with piece("Snowline" if ice else "Folded foothills", screen(x, y)):
        n = 16
        pattern = [u(0.84, 1.14) for _ in range(n)]
        rows = []
        for j, (radius, height) in enumerate(
            [(1, -0.04), (0.88, 0.21), (0.57, 0.56), (0.26, 0.96), (0.18, 1)]
        ):
            row = []
            for i in range(n):
                a = TAU * i / n
                lip = u(-0.16, 0.16) if ice and j == 2 else 0
                w = (radius - lip) * r * pattern[i]
                row.append((w * cos(a), w * 0.74 * sin(a), (height + lip) * h))
            rows.append(row)
        colors = (
            [hue] * (n * 2) + ([WHITE] if ice else [hue]) * (n * 2) + [hue, WHITE if ice else hue]
        )
        loft(rows, colors)


def forests(x, y, n, step, size, kind):
    with piece("Copses • " + kind, screen(x, y)):
        for i in range(n):
            pos = V(((i - (n - 1) * 0.5) * step, u(-0.25, 0.25), 0.0))
            scale = size * u(0.76, 1.13)
            if not siting.dry(screen(x, y) + pos):
                continue
            ball(pos + V((0.07, -0.025, 0.004)), (0.58 * scale, 0.42 * scale, 0.005), "85ac53", 10)
            if kind == "pine":
                with local(pos, u(0, TAU), scale):
                    cylinder((0, 0, 0.42), 0.09, 0.84, "805334", n=7)
                    for level in range(3):
                        cylinder(
                            (0, 0, 0.8 + 0.49 * level),
                            0.61 - 0.107 * level,
                            1,
                            pick(land.PINE),
                            n=10,
                            r2=0.047,
                        )
            else:
                land.broad(pos, scale, kind)


def fields(x, y, angle, rows=3):
    with piece("Rice paddies", screen(x, y), radians(angle)):
        for i in range(rows):
            for j in range(3):
                pos = ((i - (rows - 1) * 0.5) * 0.502, (j - 1) * 0.423)
                box(
                    (*pos, 0.017),
                    (0.47, 0.398, 0.046),
                    pick(["d8db62", "f0be4b", "e6e88c", "8ac467"]),
                    0.022,
                )
                for t in [-1, 0, 1]:
                    box((pos[0] + 0.113 * t, pos[1], 0.043), (0.023, 0.31, 0.013), "fff2a5")


def countryside():
    k.collection("05 • Hills and orchards")
    for x, y, r, h, c in [
        (72, 13.3, 0.72, 1.11, "82ab74"),
        (80, 16, 0.91, 1.45, "81b984"),
        (68.7, 35, 0.75, 1.5, "79a85b"),
        (69.5, 45.7, 0.82, 1.3, "74aa5d"),
        (63.2, 46.4, 0.67, 1.11, "76a74e"),
        (58.7, 53.5, 0.85, 1.32, "638e62"),
        (45.9, 63.3, 0.71, 1.12, "6c9f5d"),
        (33, 60.3, 0.52, 0.73, "7fb44e"),
        (29.4, 69.8, 0.75, 1.06, "669a5b"),
        (17.6, 75.2, 0.82, 1.16, "8a995d"),
    ]:
        ridge(x, y, r, h, c)
    for x, y, r, h, c in [
        (76.5, 12.4, 1.14, 1.72, "6f9f9d"),
        (65.7, 39.2, 0.90, 1.61, "6ca692"),
        (60.0, 61.4, 1.41, 2.41, "477e9f"),
        (55, 50.4, 0.78, 1.29, "729988"),
    ]:
        ridge(x, y, r, h, c, True)
    for x, y, a, n in [
        (85.6, 14.2, 24, 3),
        (72.4, 47.1, -21, 3),
        (26, 61.6, 26, 3),
        (55.5, 58.8, -13, 2),
        (15.7, 70.4, -27, 2),
    ]:
        fields(x, y, a, n)
    for site in [
        (74.5, 7.5, 3, 0.41, 0.47, "pine"),
        (76.7, 15.1, 4, 0.35, 0.50, "pine"),
        (82.8, 17.8, 3, 0.34, 0.41, "jade"),
        (65, 18.8, 2, 0.48, 0.41, "pine"),
        (68, 37, 3, 0.4, 0.45, "red"),
        (72.8, 34.9, 2, 0.42, 0.41, "gold"),
        (64.2, 42.1, 3, 0.41, 0.46, "pine"),
        (67.4, 48.5, 4, 0.40, 0.52, "pine"),
        (60.1, 48.9, 3, 0.42, 0.55, "pine"),
        (60, 54.9, 3, 0.44, 0.46, "jade"),
        (54.4, 54.8, 3, 0.46, 0.45, "gold"),
        (47.6, 57.4, 4, 0.38, 0.45, "pine"),
        (43.7, 66.7, 2, 0.42, 0.43, "pink"),
        (31.7, 58.4, 3, 0.41, 0.39, "jade"),
        (29.3, 63.1, 2, 0.4, 0.38, "pink"),
        (32.4, 68.5, 3, 0.48, 0.36, "jade"),
        (18, 71.7, 3, 0.35, 0.35, "jade"),
        (15.7, 77.4, 3, 0.41, 0.42, "green"),
        (16.4, 87.9, 2, 0.38, 0.42, "jade"),
        (63.8, 22.3, 2, 0.41, 0.35, "pine"),
        (77.7, 19.8, 3, 0.38, 0.36, "jade"),
        (73.8, 50.4, 3, 0.34, 0.35, "green"),
        (28.1, 71.3, 2, 0.39, 0.33, "jade"),
    ]:
        forests(*site)


def settlements():
    k.collection("06 • Towns and railway")
    for x, y, s, a, roof in [
        (73, 17.6, 0.43, -14, RED),
        (69.8, 16.6, 0.34, 22, NAVY),
        (81.9, 11.5, 0.37, -5, "8b4753"),
        (72.2, 37.6, 0.38, -25, "8b4753"),
        (62.1, 51.6, 0.39, 23, RED),
        (51.4, 55.2, 0.42, -12, "61423b"),
        (38.1, 59.4, 0.32, 25, RED),
        (40.4, 59.6, 0.34, 14, NAVY),
        (45.7, 60.1, 0.41, 19, "994939"),
        (20.9, 63.8, 0.34, 16, RED),
        (34.6, 68.9, 0.27, 14, NAVY),
        (12.5, 70, 0.31, 26, NAVY),
        (12.2, 90.9, 0.32, -16, RED),
    ]:
        town.house(screen(x, y), s, a, 1, roof=roof, steep=x == 51.4)
    town.torii(screen(24, 65.8, SEA), 0.51, -8, True)
    town.castle(screen(43.3, 59.7), 0.36, 16)
    town.tower(screen(72.9, 54.4), 0.38, 20)
    with piece("Harbour warehouses", screen(71.7, 57)):
        for x, y, h, c in [
            (-1, 0, 0.84, "88adaf"),
            (-0.47, 0.52, 1.02, "f7e4aa"),
            (-0.25, -0.21, 0.57, "80b8ae"),
            (0.475, -0.12, 0.66, "669b9d"),
            (0.95, 0.42, 0.81, "ebbb73"),
        ]:
            box((x, y, h / 2), (0.50, 0.47, h), c, 0.035)
            for j in range(int(h / 0.19)):
                box((x, y - 0.24, 0.16 + j * 0.17), (0.349, 0.049, 0.087), NAVY)
    rail.express(screen(69.0, 41.3, 0.15), -18, 0.327, cars=2, span=9.6)
    rail.express(screen(33.3, 61.3, 0.106), 5, 0.235, cars=1, span=8.4)


def registers(scene):
    k.collection("07 • Chapter origins")
    ids = []
    for region in ["south", "middle", "north"]:
        text = (ROOT / f"src/story/{region}.ts").read_text(encoding="utf8")
        ids += re.findall(r"\bid:\s*'([^']+)'", text)
    if ids != list(CITIES):
        raise ValueError("Chapter IDs or story order changed")
    output = {}
    bpy.context.view_layer.update()
    for name, (x, y) in CITIES.items():
        pos = screen(x, y)
        if not siting.dry(pos):
            raise ValueError(f"{name} outside coastline")
        marker = bpy.data.objects.new(name, None)
        k.CURRENT.objects.link(marker)
        marker.location = pos
        marker.empty_display_size = 0.12
        marker.empty_display_type = "CIRCLE"
        u0, v0, _ = world_to_camera_view(scene, scene.camera, pos)
        output[name] = [round(u0, 5), round(1 - v0, 5)]
        if abs(x / 100 - u0) > 0.00001 or abs(y / 100 - (1 - v0)) > 0.00001:
            raise ValueError(f"{name} camera projection")
    gap = min(
        max(abs(x - u0) * 3.2, abs(y - v0) * 3.2 * 8 / 7)
        for (x, y), (u0, v0) in combinations(CENTRES, 2)
    )
    if gap < 48:
        raise ValueError("Stamp targets overlap")
    print(
        f"{len(ids)} origins on land. Minimum target spacing {gap:.1f}px at width 320.", flush=True
    )
    return output


def compose():
    k.layout()
    k.rng.seed(374)
    k.W, k.H, k.ANGLE = 28, 32, radians(49)
    k.paint = pigment
    islands()
    water()
    boat()
    daytime_crossing()
    countryside()
    settlements()
    scene = k.camera_light("Mailbox", 840, 16)
    scene.camera.data.ortho_scale = k.H
    scene.view_settings.gamma = 1
    scene.view_settings.exposure = 0
    scene.cycles.max_bounces = 0
    scene.cycles.use_denoising = False
    scene.render.use_freestyle = True
    scene.render.image_settings.quality = 93
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Coastal pencil")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.067, 0.060, 0.041)
    lines.linestyle.thickness = 0.79
    lines.linestyle.alpha = 0.69
    scene["description"] = "旅途示意图。地形、比例与船线为故事示意。"
    return scene


def check(coords):
    """Check registration against the actual saved camera after a fresh in-memory build."""
    bpy.ops.wm.open_mainfile(filepath=str(MODEL), load_ui=False, use_scripts=False)
    sc = bpy.context.scene
    if not (
        sc.camera.data.type == "ORTHO"
        and sc.render.use_freestyle
        and sc.render.engine == "CYCLES"
        and sc.get("plate") == PLATE.stem
    ):
        raise ValueError("Camera or rendering settings changed")
    if (
        bpy.data.images
        or bpy.data.libraries
        or bpy.data.texts
        or bpy.utils.blend_paths(absolute=False)
    ):
        raise ValueError("Non-portable model")
    if coords != json.loads(DATA.read_text(encoding="utf8")):
        raise ValueError("Coordinate export differs from camera")
    for name, expected in coords.items():
        marker = sc.objects[name]
        x, y, _ = world_to_camera_view(sc, sc.camera, marker.matrix_world.translation)
        if [round(x, 5), round(1 - y, 5)] != expected:
            raise ValueError(f"Saved chapter marker differs for {name}")
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in sc.objects:
        if ob.type != "MESH":
            continue
        mesh = ob.evaluated_get(dg).data
        if not mesh.polygons or any(t.area == 0 for t in mesh.loop_triangles):
            raise ValueError(f"Broken geometry in {ob.name}")
    plate = bpy.data.images.load(str(PLATE))
    if (
        tuple(plate.size) != (840, 960)
        or plate.file_format != "WEBP"
        or plate.depth != 24
        or PLATE.stat().st_size > 190000
    ):
        raise ValueError("Incorrect WebP format, dimensions or size")
    print(
        "POSTMAP",
        len(coords),
        "origins",
        sum(len(m.vertices) for m in bpy.data.meshes),
        "vertices",
        PLATE.stat().st_size,
        "bytes",
        hashlib.sha256(PLATE.read_bytes()).hexdigest(),
        flush=True,
    )


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if args not in ([], ["--check"]):
        raise ValueError("Only --check is supported")
    sc = compose()
    coords = registers(sc)
    if not args:
        k.save(sc, PLATE, MODEL)
        DATA.write_text(json.dumps(coords, indent=2) + "\n", encoding="utf8")
    check(coords)
