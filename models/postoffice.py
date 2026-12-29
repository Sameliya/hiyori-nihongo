"""Station post office. Rebuild the complete set or pass plate names after --.

blender -b --factory-startup --python-exit-code 1 -P models/postoffice.py
The slots are genuine recessed mouths. Empty objects mark the front plane for UI registration.
"""

import argparse
from math import pi, sin, cos, radians
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import haru
import kit as k
import land
from kit import V, TAU, ball, beam, box, cylinder, local, loop, piece, poly, pick, stroke, u
from letters import pigment

ART = {"counter": (960, 480), "parcel": (384, 384), "carriage": (960, 480)}
PROJECTS = k.ROOT / "models/postoffice"
PLATES = k.ROOT / "public/mementos"
INK, NAVY, MINT, HONEY = "282336", "284253", "a6dbbf", "f5b052"
CHERRY, RED, CARAMEL, WOOD = "a53124", "e14629", "c48145", "8d5035"
PAPER, WHITE, GOLD, BRASS = "ffedbd", "fff9e9", "ffbd3c", "be773a"
FACE = (pi / 2, 0, 0)
SLOT = (-1.96, 1.46)
RACK = [
    ("Peak", "e44a32", "9e3024", "ff7951"),
    ("Tide", "198c98", "155569", "4ebac3"),
    ("Bloom", "eea630", "aa5526", "ffcd53"),
]


def medallion(x, y, z, r, color, depth=0.05):
    cylinder((x, y, z), r, depth, color, min(0.012, depth * 0.2), 40, rot=FACE)


def envelope(at, size=1, ink=RED):
    with local(at, 0, size):
        box((0, 0, 0), (1.40, 0.083, 0.902), WHITE, 0.018)
        stroke([(-0.665, -0.058, 0.412), (0, -0.058, -0.083), (0.665, -0.058, 0.412)], 0.071, ink)
        medallion(0, -0.104, -0.055, 0.144, ink)


def wax_top():
    cylinder((0, 0, 0), 0.235, 0.086, CHERRY, 0.012, 40)
    cylinder((0, 0, 0.033), 0.210, 0.063, RED, 0.012, 40)
    ball((0, -0.044, 0.072), (0.103, 0.077, 0.014), PAPER, 16)
    for i in (-1, 0, 1):
        ball((i * 0.091, 0.091 - abs(i) * 0.031, 0.071), (0.034, 0.049, 0.015), PAPER, 16)


def cord(points, radius, color, closed=False):
    """Sweep an actual circular strand along the knot, carrying its normal between sections."""
    path = [V(p) for p in points]
    n = len(path)
    normal = V((0, 0, 1))
    vs = []
    faces = []
    sides = 10
    for i, p in enumerate(path):
        delta = (
            path[(i + 1) % n if closed else min(i + 1, n - 1)] - path[i - 1 if i or closed else 0]
        )
        tangent = delta.normalized()
        normal = (normal - normal.dot(tangent) * tangent).normalized()
        across = tangent.cross(normal)
        for j in range(sides):
            a = TAU * j / sides
            vs.append(p + radius * (normal * cos(a) + across * sin(a)))
            if i < n - 1 or closed:
                q = i * sides + j
                end = i * sides + (j + 1) % sides
                faces.append((q, end, (end + sides) % (sides * n), (q + sides) % (sides * n)))
    if not closed:
        faces.extend([tuple(reversed(range(sides))), tuple(range((n - 1) * sides, n * sides))])
    k.mesh(vs, faces, color, smooth=True)


def strap(w, z, offset, rot):
    path = []
    for corner, (x, h) in enumerate([(w, z), (-w, z), (-w, 0), (w, 0)]):
        for j in range(7):
            a = (corner + j / 6) * pi / 2
            cx = x - 0.12 * (1 if x > 0 else -1)
            cz = h - 0.12 * (1 if h else -1)
            path.append((cx + 0.157 * cos(a), 0, cz + 0.157 * sin(a)))
    with local(offset, rot):
        cord(path, 0.082, RED, True)
        # Thin cotton core visible between the vermilion edges.
        cord(
            [(x * 1.04, y, (h - z * 0.5) * 1.087 + z * 0.5) for x, y, h in path], 0.026, WHITE, True
        )


def parcel(at=(0, 0, 0), size=1, angle=-23, tag=True):
    """The same tied parcel appears on the weighing scale and in the open baggage door."""
    with piece("Kraft paper and cotton", at, radians(angle), size):
        box((0, 0, 0.724), (3.2, 2.31, 1.448), "dda060", 0.136)
        box((0, 0, 1.394), (3.22, 2.336, 0.255), "f1bb74", 0.083)
        for s in (-1, 1):
            with local((s * 1.583, 0, 0.04), (0, 0, s * pi / 2)):
                with local(rot=FACE):
                    poly([(-1.08, 0.094), (0, 0.69), (1.08, 0.094)], 0, 0.037, "ebae69", 0.011)
                    poly([(-1.1, 1.24), (0, 0.51), (1.1, 1.24)], 0.041, 0.076, "b4703f", 0.012)
                    poly([(-1.1, 1.26), (0, 0.56), (1.1, 1.26)], 0.079, 0.105, "f1b877", 0.011)
        strap(1.634, 1.52, (0, 0.135, 0), 0)
        strap(1.17, 1.59, (-0.24, 0, 0), pi / 2)
        with local((-0.24, 0.135, 1.655), -0.10):
            for s in (-1, 1):
                path = [
                    (0.05 * s, -0.052, 0.033),
                    (0.42 * s, -0.18, 0.28),
                    (0.825 * s, 0.079, 0.42),
                    (0.73 * s, 0.47, 0.35),
                    (0.36 * s, 0.34, 0.16),
                    (0.061 * s, 0.005, 0.105),
                ]
                cord(loop(path, 6, False), 0.082, RED)
                path = [
                    (0.015 * s, 0.009, 0.10),
                    (0.31 * s, -0.26, 0.137),
                    (0.51 * s, -0.63, -0.001),
                    (0.79 * s, -0.85, -0.018 if s < 0 else 0.085),
                ]
                cord(loop(path, 5, False), 0.062, CHERRY)
            ball((0, 0, 0.165), (0.221, 0.192, 0.156), RED, 24)
            ball((-0.057, -0.089, 0.273), (0.064, 0.075, 0.043), "ff9e74", 14)
        if tag:
            with local((1.016, -0.483, 1.565), -0.284):
                points = [
                    (-0.43, 0.15),
                    (-0.30, 0.33),
                    (0.462, 0.33),
                    (0.462, -0.33),
                    (-0.30, -0.33),
                    (-0.43, -0.15),
                ]
                poly(points, -0.031, 0.008, WOOD, 0.009)
                poly(points, 0.001, 0.053, WHITE, 0.008)
                for i in range(3):
                    box(
                        (0.376, 0.179 - 0.171 * i, 0.061),
                        (0.109, 0.096, 0.018),
                        CHERRY if i != 1 else NAVY,
                    )
                cylinder((-0.269, 0, 0.063), 0.067, 0.034, BRASS, n=24)
                with local((0.041, 0, 0.097)):
                    wax_top()
            cord(
                loop(
                    [
                        (-0.24, 0.135, 1.72),
                        (0.08, 0.051, 1.79),
                        (0.425, -0.082, 1.712),
                        (0.76, -0.41, 1.627),
                    ],
                    5,
                    False,
                ),
                0.027,
                WOOD,
            )


def distant_view(warm=False):
    """The station faces the same ridge from both the sorting room and the platform."""
    with piece("Sunlit ridge", (0, 0, 1.48 if warm else 0)):
        box((0, 9, 1), (38, 0.23, 25), "f8c880" if warm else "92d8df")
        cylinder((3.8, 8.76, 2.5 if warm else 2.23), 0.703, 0.10, "fff5b6", n=56, rot=FACE)
        for x, z, r in [(-4, 2.12, 0.72), (-0.83, 2.66, 0.54), (3.54, 1.95, 0.43), (6, 2.72, 0.56)]:
            for j in (-1, 0, 1):
                ball(
                    (x + j * r * 0.94, 8.54, z - r * abs(j) * 0.21),
                    (r, 0.20, 0.47 * r * (1.62 - abs(j))),
                    "fff4cd",
                    16,
                )
        for i in range(10):
            x = -8 + 1.76 * i
            ball((x, 7, 0.02), (u(1.6, 2.8), 1, u(1.05, 1.81)), "76aa99", 16)
        for i in range(16):
            ball(
                (-7 + 1 * i, 5.4, 0.46),
                (u(0.89, 1.38), 0.72, u(0.53, 1.14)),
                pick(["88b966", "9ec76a", "599b72"]),
                12,
            )
    with piece("Rice fields", (0, 3 if warm else 0, 0)):
        box((0, 4, 0.014), (22, 8, 0.205), "e9c278")
        for i in range(8):
            box((0, 4 - 0.46 * i, 0.161), (19, 0.41, 0.04), pick(["ffce53", "e0c151", "b2bf44"]))


def postmaster(at, scale=1, wave=False):
    with local(at, 0, scale):
        with piece("Red scarf and cream paws"):
            ball((0, 0.11, -0.403), (0.67, 0.53, 0.71), haru.OCHRE, 24)
            ball((0, -0.32, -0.469), (0.433, 0.24, 0.576), haru.CREAM, 24)
            ball((0, -0.084, -0.375), (0.766, 0.594, 0.218), haru.RED, 24)
            medallion(0.04, -0.674, -0.478, 0.126, GOLD)
            for s in (-1, 1):
                if s == 1 and wave:
                    with piece("Waving paw", V(at) + V((0.642, -0.331, -0.565)) * scale, 0, scale):
                        ball(
                            (0.318, -0.115, 0.341),
                            (0.197, 0.192, 0.547),
                            haru.SUNNY,
                            20,
                            rot=(0, 0.755, 0),
                        )
                        ball((0.661, -0.243, 0.72), (0.275, 0.213, 0.305), WHITE, 24)
                        medallion(0.661, -0.447, 0.653, 0.113, "b96341")
                        for j in (-1, 0, 1):
                            medallion(
                                0.661 + j * 0.125, -0.422, 0.855 - abs(j) * 0.057, 0.047, "b96341"
                            )
                else:
                    ball((s * 0.689, -0.392, -0.587), (0.183, 0.363, 0.224), haru.SUNNY, 20)
                    ball((s * 0.705, -0.684, -0.614), (0.233, 0.237, 0.193), WHITE, 24)
                    for a in (-1, 1):
                        ball(
                            (s * 0.705 + a * 0.067, -0.91, -0.60),
                            (0.009, 0.012, 0.051),
                            "bd7952",
                            12,
                        )
        haru.head()
        k.PARTS[-1].rotation_euler = (radians(-10), radians(-5), radians(6 if not wave else -8))
        if not wave:
            k.PARTS[-1].scale *= 0.917


def slots():
    k.collection("02 • Three destinations")
    for i, (name, color, shade, lit) in enumerate(RACK):
        x = (i - 1) * 4
        mouth = bpy.data.objects.new("Opening " + str(i + 1), None)
        k.CURRENT.objects.link(mouth)
        mouth.location = (x, *SLOT)
        mouth.empty_display_type = "CUBE"
        mouth.empty_display_size = 0.12
        with piece(name + " • enamel chute", (x, -1.10, 0)):
            # Front plane is y=-0.86. A dark recess behind the four boards
            # remains open to the camera at the same height on all three chutes.
            box((0.08, -0.09, 0.013), (3.55, 1.86, 0.022), "a55b33", 0.008)
            box((0, 0, 0.087), (3.35, 1.70, 0.16), shade, 0.063)
            box((0, 0.346, 1.19), (3.32, 0.96, 2.17), color, 0.096)
            box((0, -0.151, 1.423), (2.82, 0.062, 0.696), INK, 0.023)
            box((0, -0.555, 0.679), (3.33, 0.608, 1.083), color, 0.054)
            box((0, -0.555, 1.966), (3.33, 0.608, 0.55), color, 0.054)
            for s in (-1, 1):
                box((s * 1.484, -0.555, 1.442), (0.354, 0.608, 0.63), color, 0.046)
                box((s * 1.296, -0.519, 1.454), (0.07, 0.741, 0.49), shade, 0.014)
            box((0, -0.534, 1.168), (2.64, 0.724, 0.109), shade, 0.022)
            box((0, -0.551, 1.715), (2.621, 0.70, 0.088), shade, 0.012)
            box((0, -0.974, 1.674), (2.832, 0.459, 0.103), shade, 0.039, (0.155, 0, 0))
            box((0, -0.985, 1.737), (2.91, 0.473, 0.118), lit, 0.048, (0.155, 0, 0))
            box((0, -0.948, 1.202), (2.748, 0.321, 0.107), lit, 0.035, (-0.16, 0, 0))
            for s in (-1, 1):
                for z in (0.361, 1.961):
                    medallion(s * 1.414, -0.878, z, 0.064, BRASS)
                    medallion(s * 1.414, -0.912, z, 0.037, GOLD, 0.027)
            box((0, 0, 2.228), (3.441, 1.844, 0.15), shade, 0.061)
            box((0, 0, 2.343), (3.472, 1.892, 0.211), lit, 0.085)
            box((0, -0.884, 0.213), (3.305, 0.076, 0.054), shade, 0.021)
            with local((0, -0.901, 0.69), FACE):
                if i == 0:
                    poly([(-0.67, -0.231), (-0.205, 0.295), (0.247, -0.231)], 0, 0.048, PAPER)
                    poly([(-0.22, -0.235), (0.256, 0.247), (0.67, -0.235)], 0.057, 0.10, WHITE)
                    cylinder((0.39, 0.237, 0.045), 0.105, 0.081, GOLD, n=24)
                elif i == 1:
                    for j in range(2):
                        path = [
                            (-0.661 + 0.046 * t, 0.133 - 0.255 * j + 0.091 * sin(t * 0.448), 0.052)
                            for t in range(30)
                        ]
                        k.spine(path, 0.102, 0, 0.034, WHITE)
                else:
                    for j in range(5):
                        a = j * TAU / 5 + pi / 2
                        ball(
                            (0.235 * cos(a), 0.235 * sin(a), 0.053),
                            (0.201, 0.111, 0.045),
                            WHITE,
                            18,
                            rot=a,
                        )
                    cylinder((0, 0, 0.101), 0.109, 0.069, CHERRY, n=28)


def shelves():
    with piece("Cedar pigeonholes"):
        box((-4.08, 2.48, 3.146), (4.71, 0.167, 5.92), "784435")
        for i in range(4):
            box((-6.303 + 1.477 * i, 2.055, 3.24), (0.123, 1.045, 5.6), "b36d41", 0.029)
        for j in range(5):
            z = 1.62 + 0.888 * j
            box((-4.079, 2.046, z), (4.601, 1.093, 0.151), "d18d58", 0.034)
            for i in range(3):
                x = -5.565 + 1.48 * i
                if (i + j) % 3 == 0:
                    for q in range(5):
                        box(
                            (x + u(-0.08, 0.07), 2.078, z + 0.121 + q * 0.088),
                            (1.04, 0.701, 0.087),
                            pick(["dfa062", "ebc581", PAPER, "a0bfaa"]),
                            0.017,
                            u(-0.13, 0.13),
                        )
                else:
                    for q in range(3):
                        w = u(0.161, 0.279)
                        h = u(0.421, 0.626)
                        box(
                            (x + (q - 1) * 0.283, 2.021, z + 0.091 + h / 2),
                            (w, 0.703, h),
                            pick(["e7c384", "b38358", "b86a4c", "e1a16a"]),
                            0.012,
                            (0, 0.076 * (1 - i), 0),
                        )
                        box(
                            (x + (q - 1) * 0.283, 1.661, z + 0.104 + h * 0.49),
                            (w + 0.009, 0.04, 0.063),
                            PAPER,
                        )
    with piece("Hanging enamel seal", (-3.932, 0.547, 3.768)):
        for s in (-1, 1):
            cylinder((0.503 * s, 0, 0.971), 0.038, 1.52, BRASS, n=10)
        medallion(0, 0, 0, 0.855, CHERRY, 0.174)
        medallion(0, -0.077, 0, 0.804, GOLD, 0.087)
        medallion(0, -0.139, 0, 0.744, RED, 0.072)
        envelope((0, -0.23, 0), 0.758)


def worktop():
    with piece("Counter and sill"):
        box((0, -0.41, -0.78), (15, 6.78, 1.267), WOOD)
        box((0, -0.316, -0.092), (15, 5.72, 0.186), "dea566", 0.071)
        for i in range(40):
            box(
                (u(-6.2, 6.2), u(-3.2, 1.1), 0.005),
                (u(0.144, 0.74), 0.034, 0.008),
                pick(["d7995b", "ecc181"]),
                rot=0.054,
            )
        box((0, 0.69, 1.23), (15, 0.563, 2.46), "b46c43")
        box((0, 0.583, 2.389), (15, 0.953, 0.191), WOOD, 0.046)
        box((0, 0.574, 2.498), (15, 0.983, 0.124), "e5af6d", 0.047)
        for x in [-1.71, 1.68, 5.18]:
            box((x, 1.817, 3.41), (0.176, 0.322, 5.20), WOOD, 0.028)
            box((x + 0.066, 1.634, 3.57), (0.061, 0.049, 5.21), "d9925b")
        box((0, 1.814, 2.513), (15, 0.215, 0.212), WOOD)
        box((6.045, 1.87, 3.38), (1.592, 0.238, 4.34), "eabb79")
    with piece("Red bell"):
        with local((-2.083, 0.366, 2.565)):
            cylinder((0, 0, 0.07), 0.322, 0.142, NAVY, 0.023, 32)
            ball((0, 0, 0.127), (0.259, 0.259, 0.258), GOLD, 24)
            cylinder((0, 0, 0.39), 0.046, 0.16, BRASS, n=16)
            ball((0, 0, 0.47), (0.076, 0.076, 0.037), GOLD, 14)
    with piece("Rubber plant", (5.203, 0.505, 2.557)):
        cylinder((0, 0, 0.281), 0.243, 0.555, "387378", 0.023, 24, r2=0.35)
        cylinder((0, 0, 0.532), 0.359, 0.103, MINT, 0.022, 24)
        for i in range(6):
            a = i * TAU / 6
            h = u(0.51, 1.03)
            stem = (0.452 * cos(a), 0.346 * sin(a), 0.49 + h)
            beam((0, 0, 0.527), stem, 0.038, "45744a")
            ball(
                stem,
                (0.382, 0.159, 0.097),
                pick(["83ac40", "428457", "55954e"]),
                18,
                rot=(0, -0.628, a),
            )
    with piece("Parcel balance", (3.239, 0.571, 2.557)):
        box((0, 0, 0.437), (1.295, 0.576, 0.869), "286169", 0.111)
        medallion(0, -0.327, 0.469, 0.465, BRASS, 0.096)
        medallion(0, -0.399, 0.469, 0.40, PAPER, 0.085)
        for i in range(9):
            a = i * pi / 8
            box(
                (0.328 * cos(a), -0.459, 0.469 + 0.328 * sin(a)),
                (0.083, 0.027, 0.038),
                INK,
                rot=(0, -a, 0),
            )
        beam((0, -0.481, 0.468), (0.183, -0.481, 0.669), 0.049, RED)
        medallion(0, -0.507, 0.468, 0.061, RED)
        box((0, 0, 0.888), (1.731, 0.823, 0.151), "eab54a", 0.052)
    on_shelf("Outgoing parcel", 3.18, 0.551, 3.5205, 0.451, -7, False)


def counter():
    k.W, k.H = 12, 6
    k.collection("01 • Sorting room")
    distant_view()
    shelves()
    worktop()
    postmaster((0, 0.991, 3.369))
    slots()
    angle = 14
    z = SLOT[1] + (SLOT[0] * sin(radians(angle)) + 0.18 * k.H) / cos(radians(angle))
    return angle, z


def token():
    k.W = k.H = 4.65
    k.collection("01 • Parcel")
    parcel()
    return 36, 0.897


TURN = radians(-18)
TRACK = 1.08
RADIUS = 0.444
RUN = 1.42
ATLAS = PLATES / "office-departure.webp"


def on_shelf(name, x, y, z, size, angle, tag):
    parcel((x, y, z), size, angle, tag)
    ob = k.PARTS[-1]
    ob.name = name
    # The cord under the parcel, rather than the paper, rests on the shelf.
    ob.location.z -= min(v.co.z for part in ob.children for v in part.data.vertices) * size


def line():
    k.collection("01 • Station platform")
    distant_view(True)
    with piece("Ballast", rot=TURN):
        box((0, 0, -0.597), (26, 25, 0.43), "c49262")
        box((0, 0, -0.361), (26, 3.77, 0.156), "65616a", 0.046)
        for i in range(36):
            box(((i - 17.5) * 0.568, 0, -0.211), (0.282, 3.2, 0.179), WOOD, 0.023)
        for s in (-1, 1):
            box((0, s * TRACK, -0.065), (26, 0.182, 0.13), "717581")
            box((0, s * TRACK, -0.018), (26, 0.225, 0.036), "b7c9c0")
            for i in range(36):
                box(
                    ((i - 17.5) * 0.568, s * (TRACK + 0.18), -0.096),
                    (0.155, 0.146, 0.081),
                    NAVY,
                    0.021,
                )
    with piece("Passing rows"):
        for x in (-8, -6, -3.1, 4.9, 6.7, 7.8):
            land.broad((x, 4.4, 0.12), u(1.3, 2.37), "jade")
        for j in range(30):
            box(((j - 14.5) * 0.596, 3.18, 0.49), (0.151, 0.081, 1.08), PAPER, 0.021)
        box((0, 3.2, 0.66), (19, 0.109, 0.112), PAPER)
        for x in (-6.3, 5.96):
            cylinder((x, 3.93, 2.52), 0.137, 5.04, "7b4736", 0.022, 16)
            box((x, 3.93, 4.76), (1.52, 0.172, 0.173), WOOD, 0.025)
            for s in (-1, 1):
                cylinder((x + s * 0.537, 3.93, 4.95), 0.089, 0.247, WHITE, n=16)
        cord(
            loop(
                [
                    (-9, 3.92, 4.83),
                    (-6.9, 3.92, 5.07),
                    (-0.33, 3.92, 4.52),
                    (5.43, 3.92, 5.07),
                    (9.5, 3.92, 4.8),
                ],
                12,
                False,
            ),
            0.024,
            NAVY,
        )


def ironwork():
    with piece("Bolsters and buffers"):
        box((0, 0, 0.82), (11.52, 2.597, 0.317), NAVY, 0.085)
        box((0, 0, 0.547), (4.276, 2, 0.391), INK, 0.067)
        for i in range(10):
            box(((i - 4.5) * 0.381, -1.035, 0.532), (0.173, 0.097, 0.295), "4e6471", 0.026)
        for s in (-1, 1):
            box((3.752 * s, 0, 0.585), (2.863, 1.66, 0.541), INK, 0.106)
            box((5.824 * s, 0, 0.634), (0.564, 1.135, 0.241), INK, 0.085)
            box((6.057 * s, 0, 0.661), (0.253, 1.35, 0.375), NAVY, 0.096)
    wheels = []
    for i, x in enumerate([-4.571, -2.918, 2.918, 4.571]):
        with piece("Wheelset " + str(i + 1), (x, 0, RADIUS)):
            for s in (-1, 1):
                y = s * TRACK
                medallion(0, y, 0, RADIUS, INK, 0.244)
                medallion(0, y + s * 0.139, 0, 0.373, "617684", 0.105)
                medallion(0, y + s * 0.196, 0, 0.31, NAVY, 0.065)
                for j in range(3):
                    box(
                        (0, y + s * 0.237, 0),
                        (0.607, 0.058, 0.063),
                        "98adaf",
                        0.018,
                        (0, pi * j / 3, 0),
                    )
                medallion(0, y + s * 0.264, 0, 0.124, BRASS, 0.074)
                medallion(0, y + s * 0.31, 0, 0.071, GOLD, 0.041)
        wheels.append(k.PARTS[-1])
    return wheels


def van():
    with piece("Travelling post office"):
        # Cutaway cargo bay with shelf and a separate cab window.
        box((0, 0, 0.994), (11.348, 2.552, 0.168), RED, 0.048)
        box((0, 1.19, 2.498), (11.304, 0.187, 3.071), "724336", 0.064)
        for x, w in [(-3.951, 3.425), (1.638, 1.242), (5.304, 0.711)]:
            box((x, 0, 2.469), (w, 2.558, 2.994), RED, 0.094)
        for x in (-2.348, 1.142):
            box((x, -1.309, 2.435), (0.185, 0.127, 2.852), CHERRY, 0.026)
        box((3.571, 0, 1.512), (3.405, 2.576, 1.03), RED, 0.078)
        box((3.54, -1.268, 1.984), (3.026, 0.375, 0.118), GOLD, 0.036)
        box((3.451, 0.847, 2.87), (3.25, 0.247, 2.34), "294b59", 0.047)
        box((-0.605, -0.098, 1.838), (3.292, 2.255, 0.14), CARAMEL, 0.026)
        box((-0.605, -1.261, 1.841), (3.318, 0.089, 0.189), WOOD, 0.012)
        for i in range(5):
            box((-0.604, 0.865, 1.361 + 0.461 * i), (3.331, 0.023, 0.089), WOOD)
        box((0, 0, 3.963), (11.313, 2.626, 0.311), RED, 0.068)
        box((0, 0, 4.148), (11.437, 2.712, 0.195), PAPER, 0.081)
        box((0, 0, 4.339), (11.458, 2.733, 0.343), "365561", 0.16)
        for i in (-1, 0, 1):
            box((3.106 * i, 0, 4.563), (1.454, 1.233, 0.175), "89a5a6", 0.056)
            for j in range(6):
                box((3.106 * i + (j - 2.5) * 0.199, 0, 4.654), (0.104, 0.978, 0.077), NAVY, 0.022)
        for s in (-1, 1):
            box((s * 5.60, 0, 1.303), (0.18, 2.621, 0.16), PAPER, 0.032)
            for j in (-1, 1):
                with local((s * 5.68, j * 0.764, 1.849), s * pi / 2):
                    medallion(0, 0, 0, 0.298, NAVY, 0.131)
                    medallion(0, -0.08, 0, 0.221, GOLD, 0.081)
                    medallion(0, -0.133, 0, 0.149, WHITE, 0.041)
        for x, w in [(-3.939, 3.377), (3.343, 4.483)]:
            box((x, -1.286, 1.315), (w, 0.063, 0.143), PAPER, 0.019)
        for i in range(6):
            box((1.631, -1.32, 2.439 + 0.142 * i), (0.597, 0.134, 0.061), CHERRY, 0.017)
        box((-2.21, -1.373, 3.861), (7.018, 0.247, 0.116), NAVY, 0.033)
        box((-2.202, -1.551, 0.927), (7.218, 0.526, 0.118), NAVY, 0.024)
        box((-2.179, -1.596, 0.948), (7.173, 0.359, 0.086), GOLD, 0.024)
        box((1.203, -1.571, 2.42), (0.127, 0.236, 2.9), NAVY, 0.023)
        with local((-3.913, -1.337, 2.797)):
            envelope((0, 0, 0), 1.011, CHERRY)
    with piece("Cab glazing", (5.686, 0, 3.082), (0, 0, pi / 2)):
        for s in (-1, 1):
            box((0.587 * s, 0, 0), (0.973, 0.084, 1.294), NAVY, 0.037)
            box((0.587 * s, -0.053, 0), (0.831, 0.045, 1.11), "396a82", 0.019)
            box((0.621 * s, -0.089, 0.16), (0.077, 0.031, 0.699), "a2dada", 0.009, (0, 0.309, 0))
    for j in (-1, 0, 1):
        on_shelf(
            "Lower parcel " + str(j + 2), -0.605 + 1.061 * j, -0.767, 1.078, 0.283, j * 6, False
        )
    on_shelf("Registered parcel", -0.672, -0.372, 1.908, 0.641, -13, True)
    postmaster((3.405, -0.802, 2.557), 0.752, True)


def slide():
    with piece("Sliding hatch", (-3.943, -1.598, 0)):
        box((0, 0, 1.511), (3.423, 0.165, 1.04), "cc3927", 0.044)
        box((0, 0, 3.749), (3.422, 0.163, 0.21), "cc3927", 0.044)
        for s in (-1, 1):
            box((1.563 * s, 0, 2.874), (0.297, 0.165, 1.977), "cc3927", 0.038)
            box((1.431 * s, -0.091, 2.821), (0.054, 0.039, 1.68), NAVY, 0.012)
            box((0, -0.091, 2.821 + 0.821 * s), (2.927, 0.038, 0.067), NAVY, 0.014)
        box((0, -0.093, 1.319), (3.398, 0.051, 0.147), PAPER, 0.016)
        for i in range(11):
            box(((i - 5) * 0.294, -0.095, 1.683), (0.087, 0.039, 0.348), "a73626", 0.018)
        for z in (2.117, 2.524):
            cylinder((1.559, -0.171, z), 0.059, 0.186, GOLD, 0.012, 16, rot=FACE)
        cylinder((1.559, -0.241, 2.33), 0.055, 0.445, BRASS, 0.01, 16)
        for i in (0, 1):
            box(
                (1.017 - 0.177 * i, -0.051, 3.429),
                (0.064, 0.041, 0.373),
                PAPER,
                0.013,
                (0, 0.354, 0),
            )
    return k.PARTS[-1]


def pose(ob, n, field, value):
    setattr(ob, field, value)
    ob.keyframe_insert(data_path=field, frame=n)


def carriage():
    k.W, k.H = 14.2, 7.1
    line()
    k.collection("02 • Mail van")
    start = len(k.PARTS)
    train = bpy.data.objects.new("Mail service", None)
    k.CURRENT.objects.link(train)
    train.rotation_euler.z = TURN
    wheels = ironwork()
    van()
    door = slide()
    for ob in k.PARTS[start:]:
        ob.parent = train
    wave = bpy.data.objects["Waving paw"]
    head = bpy.data.objects["Haru • face"]
    lead = V((cos(TURN), sin(TURN), 0))
    for n in range(1, 17):
        t = min(1, max(0, (n - 1) / 8))
        eased = (3 - 2 * t) * t * t
        # The latch seats before power is applied. Forward travel is tied to
        # wheel radius, so the bottom of each wheel rolls against a fixed rail.
        travel = RUN * (max(0, (n - 10) / 6) ** 2)
        pose(train, n, "location", lead * (travel - RUN * 0.5))
        pose(door, n, "location", (-3.943 + 3.371 * eased, -1.598, 0))
        for axle in wheels:
            pose(axle, n, "rotation_euler", (0, travel / RADIUS, 0))
        pose(wave, n, "rotation_euler", (0, radians(14 * sin(0.80 * n) - 4), 0))
        pose(
            head,
            n,
            "rotation_euler",
            tuple(map(radians, (-10 + 3 * sin(n * 0.42), -6 - 3 * sin(0.58 * n), -8))),
        )
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, 16
    scene.render.fps = 15
    scene.timeline_markers.new("Loaded", frame=1)
    scene.timeline_markers.new("Hatch shut", frame=9)
    scene.timeline_markers.new("Rolling", frame=11)
    scene.frame_set(16)
    return 11, 2.55


def pack(scene):
    """Pack unscaled Cycles frames in reading order from the top left."""
    scene.render.resolution_percentage = 50
    scene.view_layers[0].freestyle_settings.linesets[0].linestyle.thickness = 0.52
    scene.render.image_settings.file_format = "PNG"
    canvas = np.empty((960, 1920, 4), dtype=np.float32)
    with TemporaryDirectory(prefix="office-") as scratch:
        scene.render.filepath = str(Path(scratch) / "frame.png")
        for i in range(16):
            scene.frame_set(i + 1)
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(scene.render.filepath)
            pixels = np.empty(240 * 480 * 4, dtype=np.float32)
            image.pixels.foreach_get(pixels)
            y, x = (3 - i // 4) * 240, i % 4 * 480
            canvas[y : y + 240, x : x + 480] = pixels.reshape(240, 480, 4)
            bpy.data.images.remove(image)
    out = bpy.data.images.new(ATLAS.stem, width=1920, height=960, alpha=False, float_buffer=False)
    out.pixels.foreach_set(canvas.ravel())
    out.file_format = "WEBP"
    out.save(filepath=str(ATLAS), quality=82, save_copy=True)
    bpy.data.images.remove(out)
    print("OFFICE departure", ATLAS.stat().st_size, flush=True)


def compose(key):
    k.layout()
    k.paint = pigment
    k.rng.seed(374)
    angle, z = counter() if key == "counter" else token() if key == "parcel" else carriage()
    scene = k.camera_light(key, ART[key][0], 16, key == "parcel", angle)
    scene.camera.location.z += z
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.cycles.max_bounces = 0
    scene.cycles.use_denoising = False
    scene.render.image_settings.quality = 92
    scene.render.use_freestyle = True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Cedar pencil")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.084, 0.045, 0.035)
    lines.linestyle.alpha = 0.80
    lines.linestyle.thickness = 1.02
    return scene


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plates", nargs="*")
    parser.add_argument("--still", action="store_true", help="Skip rendering the departure atlas")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    for key in args.plates or ART:
        if key not in ART:
            parser.error(key)
        scene = compose(key)
        out = PLATES / f"office-{key}.webp"
        info = k.save(scene, out, PROJECTS / f"{key}.blend")
        print("OFFICE", key, info["meshVertices"], out.stat().st_size, flush=True)
        if key == "carriage" and not args.still:
            pack(scene)
