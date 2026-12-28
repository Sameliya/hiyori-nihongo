"""Haru, the original station attendant. Local axes +Z up, -Y muzzle."""

from math import cos, pi, radians, sin

import kit as k
from kit import ball, collection, cylinder, local, loft, piece, stroke

OCHRE = "e87721"
SUNNY = "f69231"
CREAM = "fff2d8"
WHITE = "fff9e7"
RUST = "b44c1c"
DARK = "37232b"
NOSE = "242031"
RED = "db301a"
CAP = "223853"


def pad(p, rx, ry, rz, color, rot=0):
    ball(p, (rx, ry, rz), color, 32, rot=rot)


def ear(side):
    with local((side * 0.564, 0.036, 0.52), (radians(5), side * radians(11), 0)):
        rows = []
        for h, rx, ry, x in [
            (-0.16, 0.327, 0.263, 0),
            (0.036, 0.30, 0.207, 0.011),
            (0.25, 0.23, 0.165, 0.04),
            (0.41, 0.155, 0.115, 0.053),
            (0.591, 0.075, 0.06, 0.055),
            (0.627, 0.028, 0.023, 0.055),
        ]:
            rows.append(
                [(x * side + rx * cos(t * pi / 12), ry * sin(t * pi / 12), h) for t in range(24)]
            )
        loft(rows, SUNNY, smooth=True)
        rows = []
        for h, rx, y, x in [
            (0.06, 0.14, -0.179, 0.02),
            (0.14, 0.185, -0.174, 0.025),
            (0.26, 0.132, -0.155, 0.041),
            (0.405, 0.084, -0.114, 0.055),
            (0.535, 0.015, -0.071, 0.055),
        ]:
            rows.append(
                [(x * side + rx * cos(t * pi / 9), y + 0.029 * sin(t * pi / 9), h) for t in range(18)]
            )
        loft(rows, "973d27", smooth=True)
        pad((side * 0.023, -0.20, 0.139), 0.131, 0.022, 0.077, "f88963")


def head():
    with piece("Haru • face", (0, -0.108, 0.285), (0.012, -0.078, 0.242)):
        for s in [-1, 1]:
            ear(s)
        pad((0, 0, 0.012), 0.965, 0.719, 0.806, SUNNY)
        pad((0, 0.026, -0.192), 1.034, 0.708, 0.562, SUNNY)
        for s in (-1, 1):
            # Shiba urajiro markings curve up the cheeks.
            pad((s * 0.458, -0.248, -0.278), 0.539, 0.403, 0.336, CREAM, (0.065, -s * 0.326, 0))
        pad((0, -0.316, -0.42), 0.735, 0.406, 0.332, CREAM)
        pad((0, -0.607, -0.273), 0.576, 0.214, 0.305, CREAM)
        for s in [-1, 1]:
            pad((s * 0.403, -0.575, 0.322), 0.117, 0.042, 0.070, CREAM, (0, s * 0.24, s * 0.35))
            pad((s * 0.406, -0.665, 0.097), 0.101, 0.061, 0.134, DARK, (0, s * 0.039, s * 0.27))
            pad((s * 0.406 - 0.02, -0.727, 0.154), 0.026, 0.018, 0.031, WHITE)
            pad((s * 0.421 + 0.014, -0.721, 0.065), 0.012, 0.011, 0.012, "916247")
            pad((s * 0.655, -0.639, -0.137), 0.095, 0.017, 0.044, "ef9366", (0, -s * 0.12, s * 0.27))
        pad((0, -0.801, -0.312), 0.20, 0.059, 0.163, DARK)
        pad((0.006, -0.85, -0.433), 0.136, 0.064, 0.123, "f06564")
        pad((0.004, -0.886, -0.43), 0.109, 0.035, 0.10, "ff8578")
        for s in [-1, 1]:
            pad((s * 0.154, -0.741, -0.164), 0.225, 0.141, 0.174, WHITE, (0, -s * 0.14, 0))
        pad((0, -0.862, -0.051), 0.168, 0.105, 0.112, NOSE)
        pad((-0.048, -0.947, -0.002), 0.038, 0.012, 0.015, "8b7684")
        for sign in [-1, 1]:
            curve = [
                (0, -0.89, -0.102),
                (0, -0.884, -0.21),
                (sign * 0.070, -0.887, -0.259),
                (sign * 0.138, -0.874, -0.272),
                (sign * 0.203, -0.859, -0.258),
                (sign * 0.257, -0.841, -0.196),
            ]
            stroke(k.loop(curve, 4, False), 0.027, DARK, 0, True)
            pad((sign * 0.254, -0.842, -0.194), 0.017, 0.017, 0.017, DARK)
        with local((-0.27, 0.024, 0.699), (-0.07, -0.154, -0.11)):
            cylinder((0, 0, 0), 0.411, 0.167, CAP, 0.039, 32, r2=0.423)
            pad((0, 0.022, 0.086), 0.513, 0.469, 0.149, "29425d")
            cylinder((0, 0, -0.055), 0.422, 0.042, "d95726", 0.011, 32)
            pad((0, -0.268, -0.076), 0.446, 0.39, 0.047, "16273d", (0.08, 0, 0))
            cylinder((0, -0.432, 0.045), 0.109, 0.042, "efaa38", 0.011, 24, rot=(pi / 2, 0, 0))
            pad((0, -0.46, 0.051), 0.06, 0.015, 0.065, "ffdd6c")


def body():
    with piece("Haru • paws and curled tail", (0, 0, -1.39), 0.219):
        pad((0, 0.135, 0.579), 0.619, 0.51, 0.737, OCHRE)
        pad((0, -0.183, 0.574), 0.454, 0.348, 0.579, CREAM)
        for s in [-1, 1]:
            pad((s * 0.464, 0.10, 0.306), 0.272, 0.363, 0.302, OCHRE)
            pad((s * 0.551, -0.128, 0.139), 0.195, 0.237, 0.141, CREAM)
            with local((s * 0.234, -0.307, 0.29), (-0.17, s * 0.067, 0)):
                pad((0, 0, 0.125), 0.183, 0.201, 0.38, SUNNY)
                pad((0, -0.07, -0.118), 0.204, 0.235, 0.195, WHITE)
                for a in [-1, 1]:
                    pad((0.067 * a, -0.289, -0.115), 0.009, 0.011, 0.034, "d2aa77")
        for i in range(30):
            t = i / 29
            a = -pi * 0.56 + t * 1.6 * pi
            radius = 0.39 - 0.105 * t
            center = (0.769 + cos(a) * radius, 0.27 + 0.108 * cos(a), 0.503 + sin(a) * radius)
            rad = 0.16 + 0.053 * sin(pi * t)
            ball(center, rad, OCHRE if t < 0.76 else CREAM, 18)
        # Neckerchief, folded tip and brass clasp.
        pad((0, -0.027, 0.962), 0.662, 0.565, 0.211, RED)
        with local((0, -0.434, 0.881), (0.09, 0, 0)):
            rows = []
            for z, ww, yy in [
                (-0.375, 0.024, -0.18),
                (-0.32, 0.106, -0.18),
                (-0.058, 0.377, -0.143),
                (0.123, 0.423, -0.081),
            ]:
                rows.append(
                    [(ww * cos(t * pi / 10), yy + 0.061 * sin(t * pi / 10), z) for t in range(20)]
                )
            loft(rows, RED, smooth=True)
        for i in [0, 1]:
            pad(
                (-0.56, -0.338, 0.832 - i * 0.128),
                0.324,
                0.146,
                0.139,
                RED,
                (0.092, -0.52 + 0.78 * i, -0.125),
            )
        cylinder((0, -0.633, 0.729), 0.109, 0.052, "f5b341", 0.012, 24, rot=(pi / 2, 0, 0))
        cylinder((0, -0.661, 0.729), 0.075, 0.026, "ffdc76", 0.01, 24, rot=(pi / 2, 0, 0))


def make():
    k.W = 3.06
    k.H = 3.06
    collection("Haru • Stationmaster")
    body()
    head()
