"""Physical keepsakes for the 17 chapter letters. No text meshes or image textures.

blender -b -t 4 --factory-startup --python-exit-code 1 -P models/mementos.py -- --save
Add the chapter IDs after '--' to reconstruct selected keepsakes instead of all 17.
"""

import argparse
from math import cos, sin, pi, radians
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import kit as k
from kit import ball, box, cylinder, local, piece, poly, stroke
from letters import pigment

INK, EDGE, IVORY, WHITE = "29283c", "674738", "ffeaba", "fff9e4"
NAVY, BLUE, CYAN, ICE = "223f6b", "27758e", "56bcc1", "bce9e4"
RED, PEACH, OCHRE, GOLD = "d74430", "ff8b60", "c57a33", "ffbd43"
JADE, LEAF, LIME = "1d665a", "66a450", "b8d572"
LILAC, PLUM = "a18fc7", "674565"
SIZE = 384


def slab(x, y, z, w, h, color, thickness=0.046, bevel=0.009, angle=0):
    box((x, y, z + thickness / 2), (w, h, thickness), color, bevel, radians(angle))


def disk(x, y, z, radius, color, height=0.036):
    # The smallest paw print is scaled down to 0.013 units thick in the scene.
    cylinder((x, y, z + height / 2), radius, height, color, 0.005, n=40)


def cut(path, z, color, thickness=0.035):
    poly(path, z, z + thickness, color, 0.004)


def line(path, z, width, color):
    """Raised ink or cord along a path, with rounded joins."""
    p = [(x, y, z) for x, y in path]
    k.spine(p, width, 0, 0.024, color)
    for x, y in path:
        disk(x, y, z, width / 2, color, 0.024)


def arc(x, y, z, radius, width, color, start=0, end=360, sy=1):
    n = max(5, int(abs(end - start) / 10))
    path = [
        (x + radius * cos(a), y + sy * radius * sin(a), z)
        for a in (radians(start + j * (end - start) / n) for j in range(n + 1))
    ]
    k.spine(path, width, 0, 0.028, color)


def paper(w, h, color=WHITE, edge="b48a62", z=0):
    slab(0, 0, z - 0.16, w, h, edge, 0.136, 0.04)
    slab(0, 0, z - 0.03, w, h, color, 0.03)


def seal(x, y, z, r, face=RED):
    disk(x, y, z, r, face, 0.08)
    arc(x, y, z + 0.09, 0.76 * r, 0.075 * r, IVORY)
    with local((x, y, z + 0.11), -0.2, r):
        ball((0, -0.2, 0.013), (0.37, 0.27, 0.05), IVORY)
        for i in (-1, 0, 1):
            disk(i * 0.31, 0.34 - abs(i) * 0.12, 0.04, 0.13, IVORY)


def stitch(x, y, z, w, count, color):
    for j in range(count):
        slab(x + w * (j - (count - 1) / 2), y, z, w * 0.58, 0.046, color, 0.02, 0.003)


def ticket(w, h, face, fold=False):
    """A punched paper stock with two scallops and a tear-off perforation."""
    a, b, p = w / 2, h / 2, w * 0.25
    path = [
        (-a, -b),
        (p - 0.14, -b),
        (p, -b + 0.15),
        (p + 0.14, -b),
        (a, -b),
        (a, -0.16),
        (a - 0.13, 0),
        (a, 0.16),
        (a, b),
        (p + 0.14, b),
        (p, b - 0.15),
        (p - 0.14, b),
    ]
    path.extend([(-a + 0.80, b), (-a, b - 0.80)] if fold else [(-a, b)])
    path.extend([(-a, 0.16), (-a + 0.13, 0), (-a, -0.16)])
    cut(path, -0.145, INK, 0.115)
    cut(path, -0.035, face)
    for q in [-1, 1]:
        slab(
            -w * 0.11,
            q * (b - 0.15),
            0.002,
            w * 0.59 - (0.65 if fold and q == 1 else 0),
            0.05,
            WHITE,
        )
    for i in range(7):
        slab(p, (i - 3) * h * 0.11, 0.003, 0.052, 0.123, IVORY)
    for j in range(3):
        slab(w * 0.37, 0.24 * (j - 1), 0.012, 0.4 if j else 0.29, 0.075, WHITE)


def pencil(x, y, z, length, rot):
    with piece("Hexagonal pencil", (x, y, z), radians(rot)):
        R = (0, pi / 2, 0)
        cylinder((0, 0, 0), 0.124, length, GOLD, n=6, rot=R)
        cylinder((length / 2, 0, 0), 0.14, 0.21, BLUE, n=12, rot=R)
        cylinder((length / 2 + 0.19, 0, 0), 0.127, 0.17, PEACH, n=12, rot=R)
        cylinder((-length / 2 - 0.15, 0, 0), 0.044, 0.30, IVORY, n=6, r2=0.12, rot=R)
        cylinder((-length / 2 - 0.38, 0, 0), 0.008, 0.16, INK, n=6, r2=0.054, rot=R)


def hakata():
    with piece("Torn order chit"):
        torn = [(-1.43, 1.80), (1.43, 1.80)] + [
            (1.43 - i * 0.17875, -1.67 - 0.13 * (i % 2)) for i in range(17)
        ]
        cut(torn, -0.13, EDGE, 0.1)
        cut(torn, -0.035, IVORY)
        slab(0, 1.45, 0.01, 2.86, 0.33, RED)
        for y in [-0.47, -0.85, -1.23]:
            slab(-0.30, y, 0.01, 1.56, 0.075, EDGE)
            disk(0.93, y, 0.01, 0.11, RED)
    with piece("Bowl and chopsticks", (-0.25, 0.46, 0.04)):
        cut(
            [
                (-0.88, 0.12),
                (-0.64, -0.37),
                (-0.36, -0.55),
                (0.36, -0.55),
                (0.64, -0.37),
                (0.88, 0.12),
            ],
            0,
            RED,
        )
        slab(0, -0.55, 0.045, 0.81, 0.1, NAVY)
        slab(0, 0.11, 0.075, 1.91, 0.115, INK)
        for i in range(3):
            arc((i - 1) * 0.44, 0.15, 0.05, 0.22, 0.094, OCHRE, 0, 180, 1.28)
        for j in range(2):
            slab(0.69, 0.43 + j * 0.19, 0.14, 1.36, 0.095, NAVY, angle=24)
    with piece("Steel receipt clip", (-0.65, 1.73, 0.16)):
        slab(0, 0, 0, 0.75, 0.47, INK, 0.18, 0.06)
        stroke(
            [(-0.17, 0, 0.16), (-0.28, 0.62, 0.16), (0.28, 0.62, 0.16), (0.17, 0, 0.16)],
            0.069,
            GOLD,
            rounded=True,
        )


def unzen():
    with piece("Dried postcard"):
        cut([(-2, -1.38), (1.35, -1.38), (2, -0.73), (2, 1.38), (-2, 1.38)], -0.14, "c19868", 0.102)
        cut([(-2, -1.38), (1.35, -1.38), (2, -0.73), (2, 1.38), (-2, 1.38)], -0.04, WHITE, 0.04)
        with local((1.34, -0.77, 0.03), (0.20, -0.16, 0)):
            cut([(-0.55, 0.1), (0.67, 0.1), (0, -0.65)], 0, "efc47b", 0.07)
        slab(0, 0.04, 0.01, 3.61, 1.19, "acd4d4")
        ball((-0.57, 0.04, 0.08), (1.0, 0.38, 0.095), "6ca5a6")
        for i in range(3):
            x = -0.60 + (i - 1) * 0.46
            path = [(x - 0.09 * sin(j * pi / 5), -0.03 + j * 0.105) for j in range(10)]
            k.spine([(a, b, 0.18) for a, b in path], 0.18, 0, 0.055, WHITE)
        for i in range(4):
            slab(0.30 + i * 0.41, -0.39, 0.17, 0.093, 0.66, EDGE)
        slab(0.9, -0.21, 0.225, 1.62, 0.098, EDGE)
        for i in range(2):
            slab(-0.82, -0.92 - 0.21 * i, 0.005, 1.73 - 0.4 * i, 0.048, EDGE)
        seal(1.31, 0.87, 0.12, 0.40)


def fish(x, y, z, size, hue):
    with local((x, y, z), 0.21, size):
        ball((-0.10, 0, 0.055), (0.82, 0.48, 0.10), hue, 24)
        cut([(0.42, 0), (1.0, 0.49), (0.90, 0), (1.0, -0.49)], 0, hue, 0.08)
        cut([(-0.38, 0.31), (0.18, 0.67), (0.27, 0.28)], 0, hue, 0.09)
        disk(-0.52, 0.065, 0.162, 0.103, WHITE)
        disk(-0.51, 0.08, 0.201, 0.053, NAVY)
        for i in [0, 0.29]:
            arc(i - 0.23, 0, 0.16, 0.29, 0.051, ICE, -55, 55)


def naha():
    with piece("Round rubbing and braided rim"):
        disk(0, 0, -0.17, 1.84, NAVY, 0.16)
        disk(0, 0, 0, 1.78, IVORY, 0.068)
        for r, col in [(1.59, BLUE), (1.39, NAVY)]:
            arc(0, 0, 0.069, r, 0.067, col)
        for i in range(20):
            a = i * pi / 10
            disk(1.49 * cos(a), 1.49 * sin(a), 0.069, 0.061, NAVY)
    with piece("Cobalt fish rubbing"):
        fish(0, 0.06, 0.08, 1.14, "1756a3")
        for x, y, r in [(-0.97, 0.47, 0.084), (-0.71, 0.75, 0.124), (-0.41, 0.9, 0.069)]:
            disk(x, y, 0.11, r, CYAN)
        arc(0.04, -0.16, 0.11, 0.92, 0.10, BLUE, 230, 314)


def kobe():
    with piece("Cloth spine and yellowed pages"):
        slab(0, 0, -0.48, 3.06, 3.80, NAVY, 0.19, 0.067)
        slab(0.05, 0.03, -0.30, 2.83, 3.56, IVORY, 0.29, 0.06)
        slab(0, 0, 0.005, 3.06, 3.80, JADE, 0.115, 0.041)
        slab(-1.29, 0, 0.13, 0.23, 3.74, NAVY)
        for y in [-1.42, 1.42]:
            slab(-1.30, y, 0.18, 0.30, 0.08, GOLD)
        cut(
            [(-0.71, -1.52), (-0.36, -1.52), (-0.36, -2.24), (-0.54, -2.04), (-0.71, -2.24)],
            -0.09,
            RED,
            0.05,
        )
    with piece("Folded plan and harbour tower", (0.49, 0.1, 0.23), 0.24):
        paper(2.65, 2.40)
        slab(0.42, -0.1, 0.01, 1.49, 2.02, "b6e0df")
        cut(
            [
                (-1.23, 0.95),
                (0.91, 1.10),
                (0.59, 0.53),
                (-0.22, 0.06),
                (-0.49, -0.96),
                (-1.23, -0.96),
            ],
            0.07,
            IVORY,
        )
        line([(-1.10, -0.57), (-0.67, -0.57), (-0.43, 0.55), (0.21, 0.55)], 0.13, 0.11, OCHRE)
        cut(
            [(0.21, -0.49), (0.45, 0.16), (0.31, 0.79), (0.87, 0.79), (0.74, 0.16), (0.97, -0.49)],
            0.18,
            RED,
        )
        for y in [-0.28, 0.51]:
            slab(0.59, y, 0.23, 0.52, 0.073, WHITE)
        slab(0.59, 0.77, 0.24, 0.76, 0.14, INK)
        arc(-0.68, -0.54, 0.24, 0.30, 0.086, RED)
        slab(-0.68, -0.54, 0.24, 0.33, 0.08, EDGE)


def nara():
    with piece("Half-folded kimono"):
        cut([(-0.8, 0.87), (0.80, 0.87), (0.83, -1.89), (-0.83, -1.89)], -0.14, PLUM, 0.14)
        cut([(-0.76, 0.76), (0.72, 0.76), (0.65, -1.75), (-0.68, -1.75)], 0.02, RED, 0.06)
        with local((-0.66, 0.71, 0.05), (-0.20, 0, 0.02)):
            cut([(0, 0), (-1.06, -0.77), (-0.52, -1.55), (0.18, -1.10)], 0, "e57574")
        with local((0.49, 0.78, 0.06), (0, -0.32, 0)):
            cut([(0, 0), (1.56, -0.23), (1.56, -1.57), (0, -1.38)], 0, "f8bc86")
            cut([(0.05, 0), (1.6, -0.23), (0.05, -1.31)], 0.04, IVORY)
        line([(-0.68, 0.75), (0.4, -0.29)], 0.115, 0.22, WHITE)
        line([(0.69, 0.74), (-0.44, -0.39)], 0.153, 0.22, WHITE)
        slab(0, -0.50, 0.21, 1.58, 0.44, GOLD)
        slab(0, -0.50, 0.26, 1.57, 0.084, RED)
        for x, y in [(-0.35, -1.05), (0.19, -1.36), (-1.15, -0.10), (1.54, -0.40)]:
            for i in range(5):
                disk(
                    x + 0.10 * cos(i * 2 * pi / 5),
                    y + 0.10 * sin(i * 2 * pi / 5),
                    0.12,
                    0.092,
                    WHITE,
                )
    with piece("Paper doll's hair"):
        disk(0, 1.39, 0.06, 0.74, INK, 0.20)
        disk(0.13, 2.04, 0.09, 0.37, INK, 0.12)
        disk(0, 1.23, 0.27, 0.57, "ffd7ad")
        cut([(-0.61, 1.73), (0.55, 1.84), (0.62, 1.4), (-0.60, 1.4)], 0.34, INK)
        for x in [-0.22, 0.22]:
            disk(x, 1.20, 0.38, 0.053, INK)
        disk(-0.53, 1.77, 0.39, 0.22, RED)
        disk(-0.53, 1.77, 0.44, 0.084, GOLD)


def clock(x, y, z, r):
    with local((x, y, z), 0, r):
        disk(0, 0, 0, 1, INK, 0.12)
        disk(0, 0, 0.128, 0.84, WHITE)
        line([(0.12, 0.41), (0, 0), (0, -0.61)], 0.195, 0.13, INK)
        disk(0, 0, 0.24, 0.12, RED)


def osaka():
    with piece("Revised station placard"):
        slab(0, -1.42, -0.21, 0.42, 1.74, OCHRE, 0.18, 0.047)
        paper(4.25, 2.64, BLUE, NAVY)
        slab(0, 0.04, 0.015, 4.04, 2.36, WHITE)
        slab(0, -1.0, 0.071, 4.08, 0.27, RED)
        clock(-1.02, 0.13, 0.11, 0.78)
        cut(
            [
                (0.03, 0.40),
                (0.81, 0.4),
                (0.81, 0.83),
                (1.80, 0.21),
                (0.81, -0.39),
                (0.81, 0.0),
                (0.03, 0.0),
            ],
            0.11,
            RED,
            0.079,
        )
        for j in range(2):
            slab(
                0.75 + j * 0.22,
                -0.55 - 0.17 * j,
                0.146 + j * 0.031,
                1.62,
                0.17,
                ["b3c4c2", IVORY][j],
                angle=7 - j * 14,
            )
            slab(
                0.75 + j * 0.22,
                -0.55 - 0.17 * j,
                0.202 + j * 0.031,
                0.88,
                0.038,
                EDGE,
                angle=-4 + j * 8,
            )
            slab(
                0.75 + j * 0.22,
                -0.55 - 0.17 * j,
                0.23 + j * 0.031,
                1.02,
                0.060,
                RED,
                angle=14 - j * 27,
            )


def kurashiki():
    with piece("Willow postcard"):
        paper(4.15, 3.06)
        slab(0, 0, 0.01, 3.85, 2.75, ICE)
        slab(0, -0.93, 0.07, 3.84, 0.85, CYAN)
        slab(1.05, 0.08, 0.06, 1.40, 1.41, WHITE)
        cut([(0.02, 0.72), (1.02, 1.30), (1.91, 0.72)], 0.112, INK)
        slab(1.05, 0.02, 0.12, 0.63, 0.93, BLUE)
        disk(1.05, 0.41, 0.168, 0.109, GOLD)
        for i in range(4):
            slab(-1.35 + i * 0.74, -1 - 0.10 * cos(i * 3), 0.121, 0.43, 0.058, ICE)
    with piece("Footbridge and willow"):
        arc(-0.10, -0.85, 0.14, 1.72, 0.24, EDGE, 12, 168, 0.47)
        arc(-0.10, -0.54, 0.174, 1.72, 0.092, RED, 12, 168, 0.47)
        for i in range(7):
            x = (i - 3) * 0.51
            slab(
                x - 0.10,
                -0.86 + 0.79 * (1 - (x / 1.72) ** 2) ** 0.5 + 0.15,
                0.227,
                0.089,
                0.48,
                RED,
            )
        line([(-1.58, -0.15), (-1.66, 0.62), (-1.28, 1.38), (-0.72, 1.52)], 0.17, 0.164, EDGE)
        for j in range(6):
            x = -1.79 + j * 0.37
            y = 1.25 + sin(j * 0.85) * 0.29
            ball((x, y, 0.29), (0.44, 0.31, 0.16), LEAF if j % 2 else JADE)
            line(
                [(x, y), (x - 0.11, y - 0.31), (x - 0.069, y - 0.69 - j % 3 * 0.18)],
                0.35,
                0.081,
                JADE if j % 2 else LEAF,
            )


def aizome():
    with piece("Indigo bookmark"):
        cut(
            [(-0.92, 1.7), (0.92, 1.7), (0.92, -2.14), (0, -1.73), (-0.92, -2.14)],
            -0.18,
            NAVY,
            0.18,
        )
        for x, y, r in [
            (-0.19, 0.20, 0.52),
            (0.40, -0.76, 0.29),
            (-0.40, -1.31, 0.23),
            (0.54, 1, 0.17),
        ]:
            disk(x, y, 0.01, r, BLUE)
            arc(x, y, 0.064, r, 0.096, IVORY)
            arc(x, y, 0.072, r * 0.48, 0.06, CYAN)
        for j in range(14):
            for dx in [-0.81, 0.81]:
                slab(dx, 1.53 - j * 0.251, 0.01, 0.04, 0.139, ICE)
        disk(0, 1.42, 0.03, 0.19, GOLD)
        disk(0, 1.42, 0.08, 0.119, INK)
    with piece("Knotted vermilion tassel"):
        line([(0, 1.40), (0.26, 2.08), (0.82, 2.30), (1.36, 2.26), (1.70, 1.84)], 0.17, 0.094, RED)
        ball((1.70, 1.87, 0.22), 0.17, RED)
        for j in range(7):
            line(
                [
                    (1.70 + 0.017 * (j - 3), 1.76),
                    (1.70 + 0.042 * (j - 3), 1.33),
                    (1.8 + (j - 3) * 0.13, 0.81 + 0.07 * sin(j)),
                ],
                0.18,
                0.098,
                [RED, PEACH][j % 2],
            )
        slab(1.7, 1.63, 0.32, 0.31, 0.14, GOLD)


def hida():
    with piece("Sketchbook and wire binding"):
        paper(3.59, 3.04)
        for j in range(6):
            y = 1.40
            x = (j - 2.5) * 0.52
            disk(x, 1.29, 0.03, 0.081, INK)
            slab(x, y + 0.07, 0.09, 0.109, 0.48, NAVY, 0.103, 0.025)
        for y in [-1.25, -1.03, -0.81]:
            slab(0, y, 0.006, 3.26, 0.026, "d9c791")
    with piece("Bento lunch", (-0.03, 0.06, 0.09), -0.06):
        slab(0, 0, 0, 2.89, 1.78, INK, 0.10, 0.047)
        slab(0, 0, 0.11, 2.76, 1.63, "cb7241", 0.06, 0.029)
        slab(0, 0, 0.18, 2.47, 1.36, IVORY)
        slab(0.00, 0, 0.24, 0.12, 1.47, EDGE)
        for i in range(3):
            ball(
                (0.43 + 0.23 * i, 0.20, 0.28), (0.17, 0.43, 0.05), LEAF, rot=(0, 0, 0.63 - i * 0.58)
            )
        for x in [0.38, 0.92]:
            ball((x, -0.23, 0.39), (0.29, 0.30, 0.132), RED, 20)
            disk(x - 0.07, -0.16, 0.51, 0.06, WHITE)
        k.spine(
            [
                (-0.24 + 0.71 * cos(a), 0.32 + 0.69 * sin(a), 0.25)
                for a in [pi + j * 0.11 for j in range(15)]
            ],
            0.365,
            0,
            0.13,
            JADE,
        )
        for x, y in [(-0.95, 0.32), (-0.28, -0.36)]:
            ball((x, y, 0.31), (0.18, 0.18, 0.069), JADE)
        for x, y in [(-0.94, 0.20), (-0.88, -0.04), (-0.70, -0.28), (-0.42, -0.36)]:
            disk(x, y, 0.39, 0.043, LIME)
    pencil(0.39, -1.27, 0.30, 2.81, 9)


def kanazawa():
    with piece("Two-day blue admission stub"):
        ticket(4.37, 2.46, "297ab1", True)
        disk(-0.32, 0.24, 0.055, 0.47, GOLD)
        for x, y, r in [(-0.42, -0.82, 0.96), (-1.10, -0.69, 0.72), (0.29, -0.90, 0.69)]:
            arc(x, y, 0.127, r, 0.153, ICE, 20, 146, 0.75)
        for y in [-0.47, -0.76]:
            slab(-0.51, y, 0.176, 2.17, 0.071, WHITE)
    with piece("Raised dog-ear", (-1.39, 1.20, 0.05), (-0.24, 0.21, 0.0)):
        cut([(0, 0), (0, -0.78), (-0.80, -0.78)], 0, "b7f2e6", 0.08)


def gokayama():
    with piece("Screening clearance form"):
        paper(2.94, 3.66, WHITE)
        for y in [0.04, -0.58, -1.20]:
            slab(0.35, y, 0.02, 1.37, 0.086, EDGE)
            slab(-0.84, y, 0.025, 0.45, 0.45, ICE)
        for y in [0.04, -0.58]:
            line([(-1.08, y), (-0.86, y - 0.17), (-0.52, y + 0.23)], 0.079, 0.136, JADE)
        seal(0.90, -1.30, 0.07, 0.58)
    with piece("Film strip", (0.02, 1.11, 0.10), -0.125):
        slab(0, 0, 0, 3.38, 1.12, INK, 0.11, 0.026)
        for i in range(8):
            for y in [-0.402, 0.402]:
                slab((i - 3.5) * 0.41, y, 0.121, 0.19, 0.13, IVORY)
        for x in [-1.04, 0, 1.04]:
            slab(x, 0, 0.12, 0.94, 0.59, BLUE, 0.06)
        cut([(-0.166, -0.221), (0.245, 0), (-0.166, 0.221)], 0.184, GOLD)


def yokohama():
    with piece("Clear sleeve with folded blue insert"):
        with local((0.22, 0.27, 0), -0.24):
            paper(3.24, 3.47, ICE, BLUE)
            slab(0, 0, 0.011, 3, 3.23, "4e84ad")
        paper(3.18, 3.39, WHITE, CYAN, 0.23)
        slab(0, 0.19, 0.26, 2.86, 2.55, "f0b972")
        for i in range(3):
            slab(-0.63 + i * 0.63, -1.33, 0.243, 0.47, 0.058, EDGE)
    with piece("Photograph of the other cat", (-0.15, 0.10, 0.35)):
        curve = [(0.46, -0.75, 0.07), (1.01, -0.57, 0.07), (1.16, -0.07, 0.07), (0.88, 0.07, 0.07)]
        k.spine(k.loop(curve, 6, False), 0.19, 0, 0.115, INK)
        ball((0, -0.30, 0.1), (0.66, 0.66, 0.13), INK, 24)
        disk(0, 0.50, 0.21, 0.68, INK, 0.09)
        for s in [-1, 1]:
            cut([(s * 0.70, 0.56), (s * 0.76, 1.35), (s * 0.04, 0.94)], 0.22, INK, 0.08)
            disk(s * 0.27, 0.52, 0.30, 0.144, GOLD)
            disk(s * 0.26, 0.54, 0.34, 0.07, INK)
        slab(0, -0.074, 0.36, 1.07, 0.153, RED)
        disk(0.02, -0.20, 0.40, 0.122, GOLD)
    with piece("Reflection along the sleeve edge"):
        for s in [-1, 1]:
            slab(s * 1.54, 0, 0.32, 0.09, 3.42, CYAN)
        for x in [0.95, 1.17]:
            slab(x, 1.04, 0.74, 0.077, 0.73, WHITE, angle=-30)


def aomori():
    with piece("Trifold map"):
        for i in [-1, 0, 1]:
            with local((1.2 * i, 0, -0.035), (0.0, (-0.16 if i else 0.16), 0)):
                paper(1.22, 2.95, IVORY if i else "f6d093")
                for q in [-0.98, -0.31, 0.43, 1.13]:
                    slab(0, q, 0.018, 1.09, 0.103, "b99e77")
                slab(-0.22, 0, 0.019, 0.104, 2.86, "b99e77")
        line(
            [(-1.65, -0.64), (-0.44, -0.64), (-0.44, 0.29), (0.86, 0.29), (0.86, 1.30)],
            0.14,
            0.152,
            "226aaf",
        )
        line([(-1.30, 1.27), (-1.30, 0.28), (-0.48, 0.28)], 0.14, 0.105, "226aaf")
        disk(0.86, 1.15, 0.19, 0.21, RED)
        fish(-1.28, 0.86, 0.20, 0.39, NAVY)
        clock(0.48, -0.52, 0.19, 0.67)
        for s in [-1, 1]:
            for j in [-1, 1]:
                line(
                    [(0.48 + 0.51 * s, -0.57 + j * 0.02), (0.48 + 0.95 * s, -0.57 + j * 0.12)],
                    0.34,
                    0.057,
                    INK,
                )
    pencil(-0.37, -1.50, 0.31, 3.20, 8)


def otaru():
    with piece("Glass bell and hanging string"):
        arc(0, 1.77, 0.0, 0.246, 0.061, OCHRE)
        stroke([(0, 1.80, 0), (0, 0.52, 0.38), (0.035, -0.097, 0.23)], 0.078, EDGE, rounded=True)
        ball((0, 1.13, 0.06), (0.85, 0.809, 0.52), CYAN, 28)
        slab(0, 0.71, 0.15, 1.61, 0.35, CYAN)
        ball((0, 0.58, 0.23), (0.93, 0.19, 0.23), BLUE, 28)
        ball((0, 0.58, 0.37), (0.78, 0.102, 0.112), ICE, 24)
        arc(-0.06, 1.07, 0.55, 0.57, 0.106, WHITE, 109, 159)
        for i in [0, 0.43]:
            disk(0.17 + i, 0.99 + i * 0.52, 0.56, 0.095, WHITE)
        ball((0, 0.48, 0.44), 0.15, RED)
    with piece("Paper strip under the chime", (0.04, 0.125, 0.04), 0.267):
        with local((0, -1.10, 0)):
            paper(1.05, 2.23, "fff2c5", OCHRE)
            disk(0, 0.89, 0.026, 0.091, JADE)
            ball((0, 0.89, 0.148), 0.096, RED)
            with local((0, -0.11, 0.01), 0.73):
                fish(0, 0, 0.055, 0.50, RED)
            for y in [-0.95, -0.81]:
                slab(0, y, 0.02, 0.98, 0.067, BLUE)
            for x, y in [(-0.22, 0.38), (0.19, 0.66)]:
                disk(x, y, 0.03, 0.10, CYAN)


def gunma():
    with piece("Duty roster and hanging cord"):
        stroke(
            [(-1.5, 1.06, -0.095), (0, 2.02, -0.10), (1.5, 1.06, -0.095)], 0.123, EDGE, rounded=True
        )
        slab(0, -0.11, -0.25, 3.97, 2.84, EDGE, 0.19, 0.065)
        slab(0, -0.11, -0.06, 3.80, 2.67, OCHRE, 0.10, 0.04)
        slab(0, -0.22, 0.055, 3.43, 2.07, WHITE)
        for i in [-1, 1]:
            disk(1.59 * i, 1, 0.06, 0.089, GOLD)
        for x in [-0.56, 0.57]:
            slab(x, -0.22, 0.112, 0.05, 2, BLUE)
        slab(0, -0.24, 0.112, 3.4, 0.06, BLUE)
        for x in [0.02, 1.13]:
            arc(x, -0.75, 0.134, 0.363, 0.108, RED, -4, 348)
        disk(-1.12, -0.55, 0.145, 0.20, NAVY)
        ball((-1.12, -0.99, 0.17), (0.326, 0.198, 0.077), NAVY)
        arc(0, 0.24, 0.16, 0.33, 0.152, BLUE, 28, 155)
        for x in [-0.27, 0.27]:
            slab(x, 0.30, 0.201, 0.246, 0.209, BLUE)
        slab(1.08, 0.29, 0.15, 0.103, 0.66, JADE, angle=-23)
        slab(0.98, 0.055, 0.22, 0.37, 0.32, JADE, angle=-23)
        for i in range(6):
            ball((-1.32 + 0.53 * i, 1.18, 0.13), (0.43, 0.17 + (i % 2) * 0.07, 0.086), ICE)
        for r in [0, 60, 120]:
            slab(-1.10, 0.27, 0.145, 0.79, 0.084, BLUE, angle=r)


def theatre():
    for i in [0, 1]:
        with piece(
            "Back row stub" if i else "Front row stub",
            (i * 0.4 - 0.2, 0.62 - i * 1.40, 0.26 * i),
            radians(9 if i == 0 else -12),
        ):
            ticket(4.15, 1.77, RED if not i else PLUM)
            slab(-0.49, 0.01, 0.05, 2.65, 1.20, INK)
            for x in [-1.59, 0.60]:
                slab(x, 0.01, 0.11, 0.23, 1.12, RED)
            if i:
                for j in range(5):
                    x = -1.22 + j * 0.366
                    disk(x, 0.17, 0.147, 0.123, GOLD)
                    ball((x, -0.19, 0.19), (0.179, 0.146, 0.042), WHITE, 12)
            else:
                ball((-0.56, -0.14, 0.16), (0.368, 0.26, 0.045), IVORY, 20)
                for j, h in enumerate([0.41, 0.54, 0.53, 0.36]):
                    slab(-0.83 + j * 0.181, 0.031 + h / 2, 0.188, 0.14, h, IVORY, 0.07, 0.03)
                slab(-0.195, 0.013, 0.186, 0.14, 0.56, IVORY, 0.07, 0.03, -51)


def tokyo():
    with piece("Envelope", (0, -0.44, -0.10)):
        paper(3.84, 2.34, "cc453d", EDGE)
        cut([(-1.92, 1.14), (0, 2.55), (1.92, 1.14)], 0, "c96c44")
    with piece("Leave the last line blank", (0.007, 0.69, 0.06), 0.053):
        paper(3.08, 2.45, WHITE, OCHRE)
        for y, w in [(0.70, 1.68), (0.33, 2.20), (-0.05, 2.53)]:
            slab(-1.24 + w / 2, y, 0.04, w, 0.063, NAVY)
        stitch(0, -0.47, 0.04, 0.231, 11, "bd9e79")
        seal(0.992, 0.72, 0.059, 0.357)
    with piece("Folded wings", (0, -0.44, 0.285)):
        for s in [-1, 1]:
            cut([(s * 1.92, -1.17), (s * 1.92, 1.17), (-s * 0.12, -0.26)], 0, PEACH)
        cut([(-1.94, -1.15), (0, 0.12), (1.94, -1.15)], 0.07, RED, 0.092)
        disk(0, -0.34, 0.18, 0.355, IVORY)
        for j in range(5):
            angle = 2 * pi * j / 5
            ball(
                (0.157 * cos(angle), -0.34 + 0.16 * sin(angle), 0.30),
                (0.158, 0.112, 0.067),
                RED,
                rot=angle,
            )
        disk(0, -0.34, 0.37, 0.095, GOLD)


ART = {
    "hakata": (hakata, -12),
    "unzen": (unzen, 13),
    "naha": (naha, -14),
    "kobe": (kobe, 10),
    "nara": (nara, -9),
    "osaka": (osaka, -7),
    "kurashiki": (kurashiki, -9),
    "aizome": (aizome, -13),
    "hida": (hida, 14),
    "kanazawa": (kanazawa, 21),
    "gokayama": (gokayama, -10),
    "yokohama": (yokohama, 12),
    "aomori": (aomori, -12),
    "otaru": (otaru, 6),
    "gunma": (gunma, 7),
    "theatre": (theatre, -6),
    "tokyo": (tokyo, -8),
}


def compose(name):
    draw, angle = ART[name]
    k.layout()
    k.collection("Along the Way • " + name)
    k.paint = pigment
    with local(rot=(radians(2), radians(-5), radians(angle))):
        draw()
    k.W = k.H = 5
    sc = k.camera_light(name, SIZE, 16, True, 58)
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.image_settings.quality = 91
    sc.render.use_freestyle = True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Bookplate pencil")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.082, 0.041, 0.032)
    lines.linestyle.alpha = 0.85
    lines.linestyle.thickness = 1.16
    # Use real projected vertices instead of object boxes so the tilted accessories fit.
    bpy.context.view_layer.update()
    cam = sc.camera
    inverse = cam.matrix_world.inverted()
    vertices = []
    for obj in sc.objects:
        if obj.type == "MESH":
            project = inverse @ obj.matrix_world
            vertices.extend(project @ v.co for v in obj.data.vertices)
    x0, x1 = min(v.x for v in vertices), max(v.x for v in vertices)
    y0, y1 = min(v.y for v in vertices), max(v.y for v in vertices)
    cam.data.ortho_scale = max(x1 - x0, y1 - y0) * 1.165
    cam.location += cam.matrix_world.to_3x3() @ k.V(((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0))
    sc["chapter"] = name
    return sc


def build(name, output, models):
    sc = compose(name)
    path = output / ("token-" + name + ".webp")
    info = k.save(sc, path, models / (name + ".blend") if models else None)
    print("MEMENTO", name, info["meshVertices"], path.stat().st_size, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--save", action="store_true", help="Also update the editable .blend files")
    parser.add_argument("--output", type=Path, default=k.ROOT / "public/mementos")
    opts = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    for key in opts.names or ART:
        if key not in ART:
            parser.error(key)
        build(key, opts.output.resolve(), k.ROOT / "models/mementos" if opts.save else None)
