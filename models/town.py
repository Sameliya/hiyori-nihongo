"""Vernacular town models and landmark miniatures."""

from itertools import pairwise

import kit as k
import siting
from kit import (
    TAU,
    V,
    ball,
    beam,
    box,
    cos,
    cylinder,
    frustum,
    local,
    loft,
    mesh,
    pi,
    pick,
    piece,
    radians,
    screen,
    sin,
    stroke,
    u,
)
from land import tuft

CREAM = "fff2d2"
WOOD = "813f29"
BEAM = "673b34"
CHALK = "fffbed"
INK = "233544"
TILE = "29405a"
TILE_L = "536d82"
GOLD = "ffbd39"
RED = "dd3920"
VERMILION = "ec4425"


def gable(z, w, d, h, roof=TILE, trim="a9b6bf", snow=False):
    length = 0.5 * (h * h * 4 + d * d) ** 0.5
    tilt = k.atan2(2 * h, d)
    for sign in (-1, 1):
        with local((0, sign * d / 4, z + h / 2), (-sign * tilt, 0, 0)):
            box((0, 0, 0), (w, length + 0.04, 0.114), roof, 0.02)
            box((0, sign * (length * 0.5 - 0.02), -0.05), (w + 0.07, 0.075, 0.09), trim, 0.012)
            if snow:
                box((0, 0, 0.091), (w + 0.035, length + 0.08, 0.135), "fffefd", 0.046)
                for j in range(7):
                    ball((w * (j - 3) / 7, sign * length * 0.5, 0.07), (0.12, 0.09, 0.075), "f6ffff", 9)
            else:
                for i in range(1, round(w / 0.165)):
                    x = w * (i / round(w / 0.165) - 0.5)
                    box((x, 0, 0.062), (0.024, length, 0.024), roof, 0.009)
    box((0, 0, z + h + 0.066), (w + 0.145, 0.139, 0.14), "fafcfd" if snow else roof, 0.034)
    for dx in [-1, 1]:
        x = dx * (w / 2 - 0.145)
        poly3 = [(x, -d * 0.5 + 0.11, z - 0.02), (x, d * 0.5 - 0.11, z - 0.02), (x, 0, z + h - 0.03)]
        mesh(poly3, [(0, 1, 2) if dx > 0 else (2, 1, 0)], CREAM)
        beam((x, 0, z), (x, 0, z + h - 0.036), 0.05, BEAM)


def curved_roof(z, w, d, h, roof=TILE, lip=WOOD, spire=False):
    def ring(t, offset):
        a = w * 0.5 * (1 - (0.88 if spire else 0.62) * t)
        b = d * 0.5 * (1 - (0.88 if spire else 0.86) * t)
        pairs = []
        segs = 10
        for i in range(4):
            for j in range(segs):
                l = j * 2 / segs - 1
                x, y = [(l, -1), (1, l), (-l, 1), (-1, -l)][i]
                lift = 0.10 * min(w, d) * (x * y) ** 4 * (1 - t) ** 2
                pairs.append((x * a, y * b, z + h * (t * 0.48 + t * t * 0.52) + lift + offset))
        return pairs

    loft([ring(0, -0.11), ring(0, -0.044), ring(0.14, 0.012)], lip)
    loft([ring(0, -0.04), ring(0, 0.046), ring(0.35, 0.044), ring(0.67, 0.042), ring(1, 0.032)], roof)
    corners = ring(0, 0.046)
    stroke([*corners, corners[0]], 0.048, "566b7b" if roof == TILE else "516f61")
    for i in (0, 10, 20, 30):
        path = [ring(t, 0.062)[i] for t in [0, 0.3, 0.7, 1]]
        stroke(path, 0.071, roof)
    if not spire:
        box((0, 0, z + h + 0.084), (w * 0.44, 0.155, 0.117), roof, 0.031)
    else:
        cylinder((0, 0, z + h + 0.06), 0.16, 0.11, roof, 0.015)


def house(p, size=1, angle=0, sides=1, roof=None, wall=None, store=False, steep=False):
    w = u(1.29, 1.86) if not steep else 1.43
    d = u(1.13, 1.44) if not steep else 1.56
    roof = roof or pick(
        [TILE, "38485a", "607786", "4d6379", "994933" if k.ZONE != 2 else "526886", "376359"]
    )
    wall = wall or pick([CREAM, "eedcc0", "fff2d5", "e6c59b", "e89762"])
    wood = pick(["80492e", "63392b", "8c5340"])
    glass = "+ffb84b" if (k.DUSK or k.SNOW) else pick(["43606a", "316377", "284355"])
    with piece("Townhouse" if not store else "Noodle shop", p, radians(angle), size):
        box((0, 0, 0.09), (w + 0.125, d + 0.14, 0.18), "a5927d", 0.033)
        box(
            (0, -d * 0.225, 0.013), (w + 0.44, d + 0.89, 0.034), "cedde5" if k.SNOW else "e2c281", 0.015
        )
        for level in range(sides):
            z = level * 0.84 + 0.15
            box((0, 0, z + 0.46), (w, d, 0.92), wall, 0.03)
            for dx in [-1, 1]:
                for dy in [-1, 1]:
                    box(
                        (dx * (w / 2 - 0.024), dy * (d / 2 - 0.008), z + 0.455),
                        (0.088, 0.094, 0.93),
                        wood,
                        0.012,
                    )
                box((dx * w / 2, -0.05, z + 0.5), (0.06, d * 0.62, 0.38), wood, 0.008)
                box((dx * (w / 2 + 0.032), -0.05, z + 0.5), (0.035, d * 0.55, 0.304), glass)
                for j in [-1, 0, 1]:
                    box(
                        (dx * (w * 0.5 + 0.05), -0.05 + d * 0.145 * j, z + 0.5),
                        (0.03, 0.026, 0.32),
                        wood,
                    )
            box((0, 0, z + 0.07), (w + 0.025, d + 0.025, 0.14), wood, 0.012)
            y = -d / 2
            if level == 0:
                box((-0.212 * w, y - 0.013, z + 0.38), (0.34 * w, 0.06, 0.758), wood, 0.012)
                box((-0.212 * w, y - 0.053, z + 0.438), (0.28 * w, 0.042, 0.505), glass)
                for i in [-1, 0, 1]:
                    box(((-0.212 + i * 0.08) * w, y - 0.086, z + 0.43), (0.035, 0.034, 0.52), wood)
                box((-0.22 * w, y - 0.166, z - 0.06), (0.50 * w, 0.36, 0.13), "baaaa0", 0.027)
            for c in [1, -1] if level else [1]:
                x = c * w * 0.211
                box((x, y - 0.015, z + 0.49), (w * 0.372, 0.093, 0.46), wood, 0.014)
                box((x, y - 0.065, z + 0.49), (w * 0.317, 0.018, 0.38), glass)
                for i in [-1, 0, 1]:
                    box((x + w * 0.088 * i, y - 0.084, z + 0.49), (0.024, 0.03, 0.387), wood)
                box((x, y - 0.088, z + 0.50), (w * 0.317, 0.01, 0.024), wood)
            box((0, 0, z + 0.846), (w + 0.09, d + 0.074, 0.082), wood, 0.01)
            if level == 0 and store:
                banner = pick(["126679", "aa2921", "c54421", "31426b", "e98527"])
                for i in range(5):
                    x = (i - 2) * w * 0.145
                    box((x, y - 0.15, z + 0.66), (w * 0.138, 0.036, 0.307), banner, 0.011)
                    if i in [1, 3]:
                        cylinder(
                            (x, y - 0.171, z + 0.656), 0.061, 0.013, "fff3d3", n=10, rot=(pi / 2, 0, 0)
                        )
                for x in [-0.425 * w, 0.425 * w]:
                    beam((x, y - 0.2, z + 0.93), (x, y - 0.2, z + 0.64), 0.034, wood)
                    ball((x, y - 0.205, z + 0.58), (0.103, 0.103, 0.154), "+ff6338" if k.DUSK else RED)
                    box((x, y - 0.205, z + 0.45), (0.108, 0.108, 0.036), INK)
        gable(sides * 0.84 + 0.16, w + 0.36, d + 0.31, 1.43 if steep else 0.48, roof, BEAM, k.SNOW)
        if store and not k.SNOW:
            for dx in [-1, 1]:
                cylinder((dx * w * 0.56, -d * 0.635, 0.121), 0.119, 0.24, "a35035", 0.01, n=9, r2=0.145)
                ball((dx * w * 0.56, -d * 0.635, 0.326), (0.193, 0.193, 0.22), "438957", 9)
        if sides > 1 or store:
            box((0, -d / 2 - 0.129, 1.04), (w + 0.182, 0.53, 0.094), roof, 0.024, (0.26, 0, 0))
        if k.SNOW:
            for side in [-1, 1]:
                ball((side * w / 2, -d / 2, 0.065), (0.32, 0.27, 0.18), "ecf8ff", 10)
        else:
            tuft((w * 0.5 + 0.072, -d * 0.42, 0.045), 0.9, "498859")
        if k.rng.random() < 0.42:
            box((w * 0.22, 0.32, 1.36 + (sides - 1) * 0.84), (0.19, 0.25, 0.6), "966854", 0.025)
        if k.SNOW:
            box((0.28, 0.176, 2.09), (0.219, 0.24, 0.835), "724a3e", 0.016)
            box((0.28, 0.176, 2.56), (0.303, 0.339, 0.145), "d0e2ed", 0.035)


def village(spots, roof=None):
    for j, (x, y, s, angle) in enumerate(spots):
        center = siting.place(screen(x, y), s * 1.12, s * 1.72, "home", 2.40)
        if center is not None:
            house(
                center,
                s,
                angle,
                1 if k.SNOW or j % 3 else 2,
                roof=roof,
                store=j % 3 != 1 and not k.SNOW,
                steep=k.SNOW,
            )


def torii(pos, scale, angle, wet=False):
    siting.reserve(pos, scale * 1.56)
    with piece("Torii gate", pos, radians(angle), scale):
        for i in (-1, 1):
            x = 1.26 * i
            cylinder((x, 0, 0.26), 0.24, 0.5, INK, 0.022, 16, r2=0.21)
            beam((x, 0, 0.49), (x * 0.865, 0, 2.94), 0.34, VERMILION, 0, True)
            for side in [-1, 1]:
                cylinder((x, 0.62 * side, 0.17), 0.158, 0.35, INK, 0.02)
                beam((x, 0.62 * side, 0.3), (x * 0.937, 0.52 * side, 1.27), 0.18, RED, 0, True)
            box((x * 0.925, 0, 1.21), (0.23, 1.76, 0.14), RED, 0.021)
            box((x * 0.88, 0, 2.86), (0.49, 0.55, 0.138), INK, 0.022)
            if wet:
                ball((x, 0, 0.006), (0.51, 0.91, 0.025), "f3f8dc", 10)
        box((0, 0, 2.19), (3.29, 0.17, 0.176), VERMILION, 0.027)
        box((0, 0, 2.56), (0.37, 0.22, 0.75), "f6a843", 0.014)
        box((0, -0.121, 2.55), (0.276, 0.044, 0.59), "254252", 0.013)
        box((0, 0, 3.02), (3.75, 0.37, 0.23), VERMILION, 0.03)
        for z, color, height, width in [(3.20, "d83d21", 0.14, 0.39), (3.37, "263748", 0.21, 0.54)]:
            path = [
                (-2.1, 0, z + 0.22),
                (-1.65, 0, z + 0.076),
                (-1.2, 0, z),
                (1.2, 0, z),
                (1.65, 0, z + 0.076),
                (2.1, 0, z + 0.22),
            ]
            for p, q in pairwise(path):
                a, b = V(p), V(q)
                dif = b - a
                box(
                    (a + b) * 0.5,
                    (dif.length + 0.024, width, height),
                    color,
                    0.018,
                    (0, -k.atan2(dif.z, dif.x), 0),
                )


def castle(pos, size=1, angle=23):
    siting.reserve(pos, size * 2.02)
    with piece("Castle keep", pos, radians(angle), size):
        frustum((0, 0, 0), (4.62, 3.66), (3.72, 2.88), 1.1, "78828a", 0.036)
        for i in range(4):
            w = 4.51 - i * 0.21
            d = 3.6 - i * 0.20
            for j in range(6):
                box(
                    ((j - 2.5) * w / 6, -d * 0.499, 0.156 + i * 0.247),
                    (w * 0.154, 0.092, 0.224),
                    pick(["6f7376", "929492", "7c8587", "9ca2a4"]),
                    0.017,
                )
            for j in range(5):
                box(
                    (w * 0.497, (j - 2) * d / 5, 0.156 + i * 0.247),
                    (0.09, d * 0.18, 0.224),
                    pick(["65747b", "859193", "7d8c9a"]),
                    0.014,
                )
        for i, (w, d, z, h) in enumerate(
            [(3.29, 2.55, 1.05, 1.10), (2.38, 1.98, 2.41, 1.01), (1.48, 1.47, 3.58, 0.91)]
        ):
            frustum((0, 0, z), (w, d), (w * 0.946, d * 0.95), h, "fffbed", 0.018)
            box((0, 0, z + 0.125), (w + 0.042, d + 0.04, 0.198), TILE, 0.01)
            for f in range(4):
                with local((0, 0, 0), pi * f / 2):
                    a = w if f % 2 == 0 else d
                    y = -(d if f % 2 == 0 else w) * 0.493
                    n = 5 - i
                    for j in range(n):
                        x = (j - (n - 1) / 2) * a / (n + 0.66)
                        box((x, y, z + 0.55 * h), (0.174, 0.046, 0.316), INK, 0.01)
                        box((x, y - 0.018, z + 0.55 * h), (0.021, 0.042, 0.31), "775941")
                    for j in range(9):
                        box(
                            ((j - 4) * a / 9, y - 0.082, z + h - 0.092), (0.056, 0.24, 0.13), BEAM, 0.01
                        )
            ze = z + h
            curved_roof(ze, w + 0.98, d + 0.9, 0.64 if i < 2 else 0.81, lip=TILE_L)
            if i < 2:
                for a in [0, pi] if i == 0 else [pi / 2, -pi / 2]:
                    with (
                        local((0, 0, ze), a),
                        local((0, -(d * 0.475 if i == 0 else w * 0.45), 0), pi / 2),
                    ):
                        gable(0.121, 0.79, 1.135, 0.51, TILE, TILE)
        for x in [-0.5, 0.5]:
            with local((x, 0, 5.39)):
                ball((0, 0, 0), 0.105, GOLD)
                beam((0, 0, 0), (x * 0.24, 0, 0.221), 0.095, GOLD)
        with local((-1.85, -0.78, 0.74), 0, 0.68):
            box((0, 0, 0.59), (1.45, 1.35, 1.24), CHALK, 0.026)
            for j in [-0.39, 0, 0.39]:
                box((j, -0.69, 0.60), (0.123, 0.06, 0.40), INK)
            curved_roof(1.19, 2.18, 2.04, 0.65)


def pagoda(pos, size=1, angle=24):
    siting.reserve(pos, size * 1.66)
    with piece("Five-storey pagoda", pos, radians(angle), size):
        for j in range(3):
            a = 3.22 - 0.26 * j
            box((0, 0, 0.104 + j * 0.16), (a, a, 0.19), "baafa2", 0.026)
        for i in range(5):
            z = i * 1.47 + 0.46
            w = 1.93 - 0.158 * i
            box((0, 0, z + 0.68), (w, w, 1.39), "f3732a", 0.016)
            box((0, 0, z + 0.29), (w * 1.3, w * 1.3, 0.12), BEAM, 0.023)
            for face in range(4):
                with local((0, 0, z), face * pi / 2):
                    for x in [-0.33, 0, 0.33]:
                        box((x * w, -w * 0.504, 0.55), (0.244 * w, 0.054, 0.476), CREAM)
                        box((x * w, -w * 0.522, 0.53), (0.15 * w, 0.049, 0.401), BEAM)
                    for j in range(10):
                        box(
                            ((j - 4.5) * w * 0.133, -w * 0.622, 0.484),
                            (0.039, 0.049, 0.328),
                            VERMILION,
                            0.012,
                        )
                    box((0, -w * 0.622, 0.613), (1.32 * w, 0.069, 0.058), VERMILION, 0.012)
            curved_roof(z + 1.26, w + 1.28, w + 1.28, 0.574, roof="344553", lip="cf3922", spire=True)
        cylinder((0, 0, 9.025), 0.057, 1.87, GOLD, n=8)
        for j in range(8):
            cylinder((0, 0, 8.322 + j * 0.126), 0.24 - j * 0.015, 0.054, "d58623", n=10)
        ball((0, 0, 9.862), 0.106, GOLD)


def boat(pos, angle, size=1, liner=False):
    with piece("Island ferry" if liner else "Fishing boat", pos, radians(angle), size):
        for i in range(3):
            for sign in [-1, 1]:
                x = u(-0.04, 0.09)
                path = [
                    (-1.34 + x, 0.04 * sign, 0.016),
                    (-0.57, 0.58 * sign, 0.014),
                    (0.75, 0.66 * sign, 0.014),
                    (2.09 + i * 0.47, (1.04 + i * 0.17) * sign, 0.019),
                ]
                stroke(k.loop(path, 5, False), 0.065 if not i else 0.032, "e8fffc")

        def shell(w, z):
            return [
                (x * w, y * w, z)
                for x, y in [
                    (-1.44, 0),
                    (-0.85, -0.46),
                    (0.56, -0.46),
                    (1.14, -0.36),
                    (1.14, 0.36),
                    (0.56, 0.46),
                    (-0.85, 0.46),
                ]
            ]

        loft([shell(0.85, -0.115), shell(0.935, 0.158)], RED, 0.016)
        loft([shell(0.94, 0.132), shell(1, 0.363)], CHALK, 0.016)
        loft([shell(0.903, 0.353), shell(0.903, 0.387)], "daa571", 0.011)
        levels = 2 if liner else 1
        for level in range(levels):
            with local((0.063 * level, 0.0, level * 0.409)):
                w = 1.623 - level * 0.378 if liner else 0.841
                box((0.033, 0, 0.619), (w, 0.66, 0.479), CHALK, 0.059)
                box((0.03, 0, 0.689), (w + 0.024, 0.696, 0.186), "255568", 0.053)
                for n in range(5):
                    box(((n - 2) * w / 5, 0.0, 0.689), (0.043, 0.713, 0.211), CHALK)
                box((0, 0, 0.846), (w + 0.108, 0.73, 0.085), CHALK, 0.033)
        z = 0.77 + levels * 0.405
        box((0.56, 0, z - 0.167), (0.326, 0.393, 0.523), RED, 0.039)
        box((0.56, 0, z + 0.073), (0.336, 0.399, 0.138), TILE, 0.015)
        cylinder((-0.226, 0, z + 0.123), 0.026, 0.635, STEEL, n=8)
        box((-0.16, 0, z + 0.39), (0.268, 0.049, 0.04), CHALK)
        for side in [1, -1]:
            ball((0.144, 0.46 * side, 0.215), (0.129, 0.054, 0.129), TILE, 10)


STEEL = "b7cad1"


def lighthouse(pos, size=1, angle=20):
    siting.reserve(pos, size * 0.95)
    with piece("Cape lighthouse", pos, radians(angle), size):
        cylinder((0, 0, 0.172), 0.937, 0.344, "849796", 0.036, 16, r2=0.832)
        for i in range(5):
            r = 0.68 - 0.061 * i
            cylinder(
                (0, 0, 0.63 + i * 0.62), r, 0.636, RED if i % 2 == 1 else CHALK, n=24, r2=r - 0.061
            )
            cylinder((0, -r + 0.024, 0.61 + i * 0.62), 0.104, 0.077, INK, n=12, rot=(pi / 2, 0, 0))
        cylinder((0, 0, 3.505), 0.713, 0.131, INK, 0.021, 24)
        cylinder((0, 0, 3.85), 0.378, 0.628, "+ffce56", n=16)
        cylinder((0, 0, 4.24), 0.566, 0.343, RED, n=22, r2=0.175)
        cylinder((0, 0, 4.501), 0.036, 0.409, INK, n=10)
        for i in range(14):
            with local(rot=i * TAU / 14):
                box((0, -0.653, 3.746), (0.034, 0.034, 0.41), INK)
                box((0, -0.651, 3.927), (0.302, 0.047, 0.045), INK)
                if i % 2 == 0:
                    box((0, -0.377, 3.852), (0.054, 0.063, 0.566), INK)
        box((0, -0.684, 0.764), (0.333, 0.092, 0.78), TILE, 0.024)


def bridge(pos, angle=0, s=1):
    siting.bridge(pos, radians(angle), s * 7.2, s * 0.706)
    with piece("Red bridge", pos, radians(angle), s):
        for i in range(24):
            a = -3.6 + 0.3 * i
            z = 0.72 * cos((a + 0.15) / 3.6 * pi / 2)
            pitch = 0.72 * pi / 7.2 * sin((a + 0.15) * pi / 7.2)
            box((a + 0.15, 0, z), (0.337, 1.23, 0.121), "c8824c", 0.012, (0, pitch, 0))
            for side in [-1, 1]:
                y = side * 0.577
                box((a + 0.15, y, z - 0.04), (0.346, 0.139, 0.221), RED, 0.017, (0, pitch, 0))
                box((a + 0.15, y, z + 0.244), (0.341, 0.059, 0.051), RED, 0.009, (0, pitch, 0))
                box((a + 0.15, y, z + 0.515), (0.354, 0.13, 0.106), "ea3526", 0.021, (0, pitch, 0))
                if i % 2 == 0:
                    box((a, y, z + 0.256), (0.086, 0.088, 0.678), RED, 0.011)
                if i % 6 == 1:
                    cylinder((a, y, (z - 0.74) / 2), 0.147, z + 0.75, BEAM, n=9)
                if i % 4 == 0:
                    box((a, y, z + 0.638), (0.111, 0.111, 0.132), TILE, 0.026)


def pier(p, deg=20, length=4):
    with piece("Harbour pier", p, radians(deg)):
        for i in range(int(length / 0.26)):
            x = i * 0.26 - length / 2
            box((x, 0, -0.11), (0.246, 1.024, 0.123), pick(["bf7c3c", "e4a467", "ce9056"]), 0.012)
            if i % 4 == 0:
                for side in [-1, 1]:
                    cylinder((x, side * 0.47, -0.299), 0.093, 0.97, WOOD, n=10)
                    cylinder((x, side * 0.47, 0.2), 0.097, 0.075, "edc88f", n=10)


def gull(p, size):
    with local(p, u(-0.35, 0.35), size):
        for j in [-1, 1]:
            mesh(
                [
                    (0, -0.083, 0),
                    (0.32 * j, 0, 0.164),
                    (0.68 * j, 0.084, 0.052),
                    (0.35 * j, 0.093, 0.094),
                    (0, 0.098, 0),
                ],
                [(0, 1, 2, 3, 4)],
                "fffef9",
            )


def tower(p, size, angle):
    siting.reserve(p, 1.75 * size)
    with piece("Broadcast tower", p, radians(angle), size):
        for j in range(4):
            with local(rot=j * pi / 2):
                shape = [
                    (0, 1.49),
                    (1.52, 0.919),
                    (3.4, 0.446),
                    (4.2, 0.393),
                    (5.74, 0.275),
                    (6.54, 0.164),
                ]
                for index, ((z, w), (z2, w2)) in enumerate(pairwise(shape)):
                    col = "+f24818" if index % 2 == 0 else "+ffefcb"
                    beam((-w, -w, z), (-w2, -w2, z2), 0.165 - index * 0.016, col, 0.018)
                    for q in range(3):
                        a1, a2 = q / 3, (q + 1) / 3
                        v1 = z + (z2 - z) * a1
                        v2 = z + (z2 - z) * a2
                        d1 = w + (w2 - w) * a1
                        d2 = w + (w2 - w) * a2
                        beam((-d2, -d2, v2), (d2, -d2, v2), 0.061, col)
                        for dx in [-1, 1]:
                            beam((dx * d1, -d1, v1), (0, -d2, v2), 0.048, col)
                box((-1.49, -1.49, 0.205), (0.665, 0.665, 0.44), TILE, 0.059)
        for z, w in [(3.49, 1.73), (6.43, 0.876)]:
            box((0, 0, z), (w, w, 0.36), "+ffad48", 0.05)
            for side in [-1, 1]:
                box((0, 0, z + side * 0.18), (w + 0.079, w + 0.079, 0.077), RED, 0.018)
            for s in range(4):
                with local(rot=pi * s / 2):
                    for j in range(7):
                        box(((j - 3) * w / 7, w * 0.5, z), (0.041, 0.058, 0.401), TILE)
        for i in range(7):
            cylinder((0, 0, 6.78 + i * 0.331), 0.139 - 0.012 * i, 0.336, CHALK if i % 2 else RED, n=9)
        ball((0, 0, 8.985), 0.103, "+ff3f24")
