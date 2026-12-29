"""Enamel pins for the fourteen weekly letters, built from closed meshes.

HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/weekpins.py -- --save
Pass end days such as 07 98 after -- to rebuild a selection.
"""

import argparse
import json
import sys
from math import cos, pi, radians, sin
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import kit as k
from kit import V, ball, box, cylinder, local, piece
from letters import pigment

SIZE = 384
INK, UMBER, BRONZE, BRASS, GOLD = "34202b", "713a22", "b4642b", "ed9f39", "ffd575"
CREAM, MILK, LEMON, SUN, HONEY = "ffe4a2", "fff8dd", "ffd72c", "ffac12", "eb7b13"
RED, TOMATO, PEACH, PINK, WINE = "d61b23", "ff4734", "ff965c", "ff918b", "971536"
TEAL, JADE, MINT, LEAF, LIME = "006975", "087458", "80d7b3", "58a941", "b2db5d"
NAVY, BLUE, SKY, ICE = "193958", "13699b", "45becd", "bdf2ee"


def ellipse(x, y, rx, ry, n=48):
    return [(x + rx * cos(k.TAU * j / n), y + ry * sin(k.TAU * j / n)) for j in range(n)]


def round_corners(points, radius):
    """Quadratic fillets leave short straight spans between adjacent corners."""
    points = list(map(V, points))
    path = []
    for i, p in enumerate(points):
        a = points[i - 1] - p
        b = points[(i + 1) % len(points)] - p
        d = min(radius, a.length * 0.44, b.length * 0.44)
        for j in range(6):
            t = j / 5
            path.append(p + d * ((1 - t) ** 2 * a.normalized() + t**2 * b.normalized()))
    return path


def enamel(path, color, z=0, edge=0.055, corner=0, rise=0.14, metal=GOLD):
    """Loft one enamel cell, its burnished wire and the dark undercut as one solid.

    The path follows the boundary of the coloured fill. The cross-section rises
    past the fill, then rolls back down into the shallow cup on the inner side.
    """
    pts = round_corners(path, corner) if corner else list(map(V, path))
    if sum(p.x * q.y - p.y * q.x for p, q in zip(pts, pts[1:] + pts[:1])) < 0:
        pts.reverse()
    outward = []
    for i, p in enumerate(pts):
        a = (p - pts[i - 1]).normalized()
        b = (pts[(i + 1) % len(pts)] - p).normalized()
        v = (a + b) / max(0.65, 1 + a.dot(b))
        outward.append(V((v.y, -v.x)) * edge)
    layers, colors = [], []
    for width, height, shade in [
        (1.1, -0.12, None),
        (1.1, 0.42, UMBER),
        (1, 0.69, BRONZE),
        (0.73, 0.98, BRASS),
        (0.35, 1.04, metal),
        (0, 0.91, BRASS),
        (-0.12, 1, color),
    ]:
        layers.append([(*(p + width * d), z + height * rise) for p, d in zip(pts, outward)])
        if shade:
            colors.extend([shade] * len(pts))
    k.loft(layers, colors + [UMBER, color])


def oval(x, y, rx, ry, color, z=0, **kwargs):
    enamel(ellipse(x, y, rx, ry), color, z, **kwargs)


def cabochon(x, y, z, rx, ry, color, turn=0):
    ball((x, y, z), (rx, ry, min(0.07, rx * 0.64, ry * 0.64)), color, 20, rot=radians(turn))


def wire(path, z, width, color, smooth=False):
    """A swept round wire. An optional third coordinate raises individual crossings."""
    points = [V((p[0], p[1], z + (p[2] if len(p) > 2 else 0))) for p in path]
    if smooth:
        points = k.loop(points, 6, False)
    rings = []
    r = width * 0.5
    for j, p in enumerate(points):
        direction = (points[min(j + 1, len(points) - 1)] - points[max(j - 1, 0)]).normalized()
        a = V((-direction.y, direction.x, 0)).normalized()
        b = direction.cross(a)
        cap = (
            [-80, -60, -40, -20, 0]
            if j == 0
            else [0, 20, 40, 60, 80]
            if j == len(points) - 1
            else [0]
        )
        for angle in map(radians, cap):
            center = p + r * sin(angle) * direction
            rings.append(
                [
                    center + r * cos(angle) * (cos(t * k.TAU / 12) * a + sin(t * k.TAU / 12) * b)
                    for t in range(12)
                ]
            )
    k.loft(rings, color, smooth=True)


def arc(x, y, z, rx, ry, start, end, width, color):
    count = max(4, int(abs(end - start) / 7))
    angles = [radians(start + (end - start) * j / count) for j in range(count + 1)]
    wire([(x + rx * cos(t), y + ry * sin(t)) for t in angles], z, width, color)


def glint(x, y, size, color=GOLD, z=0):
    pts = [
        (x + size * dx, y + size * dy)
        for dx, dy in [
            (0, 1.15),
            (0.22, 0.25),
            (0.87, 0),
            (0.22, -0.25),
            (0, -1.15),
            (-0.22, -0.25),
            (-0.87, 0),
            (-0.22, 0.25),
        ]
    ]
    k.poly(pts, z - 0.005, z + 0.043, color)


def bud(x, y, size, color=CREAM, z=0):
    cabochon(x, y, z, size, size, color)


def leaf(x, y, z, length, width, angle, shade):
    with local((x, y, z), radians(angle)):
        top = [(i / 16, sin(pi * i / 16)) for i in range(17)]
        pts = top + [(t, -v) for t, v in reversed(top[1:-1])]
        enamel([(length * t, width * v) for t, v in pts], shade, edge=0.034, rise=0.08)
        wire([(0, 0), (0.72 * length, 0)], 0.08, 0.037, LIME)


def setting(ground):
    """A pressed, fourteen-lobed frame with a circular seat and proper pin back."""
    with piece("01 • Post and butterfly clutch"):
        cylinder((0, 0, -0.27), 0.28, 0.18, BRONZE, 0.03, 32)
        cylinder((0, 0, -0.46), 0.065, 0.32, BRASS, 0.015)
        cylinder((0, 0, -0.63), 0.4, 0.09, GOLD, 0.02, 40)
        for side in (-1, 1):
            with local((side * 0.19, 0, -0.76), (0, side * 0.42, 0)):
                box((0, 0, 0), (0.33, 0.4, 0.12), BRASS, 0.05)
    with piece("02 • Fluted bronze and rolled gold lip"):
        n = 14 * 16
        layers, colors = [], []
        # Profile, scallop depth and material of the strip arriving at this ring.
        for r, wave, z, shade in [
            (1.95, 0.039, -0.23, None),
            (2.00, 0.047, -0.16, UMBER),
            (2.00, 0.047, -0.07, BRONZE),
            (2.00, 0.047, 0.015, BRASS),
            (1.97, 0.047, 0.06, BRONZE),
            (1.93, 0.044, 0.088, GOLD),
            (1.86, 0.032, 0.088, BRASS),
            (1.82, 0.012, 0.064, BRONZE),
            (1.8, 0, 0.065, CREAM),
            (1.77, 0, 0.045, GOLD),
            (1.75, 0, -0.045, UMBER),
        ]:
            row = []
            for i in range(n):
                a = k.TAU * i / n
                d = r - wave * cos(14 * a)
                row.append((d * cos(a), d * sin(a), z))
                if shade:
                    glints = i / n
                    shine = (
                        0.292 < glints < 0.414 or 0.78 < glints < 0.845 or 0.125 < glints < 0.149
                    )
                    colors.append(
                        {GOLD: MILK, BRASS: GOLD, BRONZE: BRASS}.get(shade, shade)
                        if shine and z > 0
                        else shade
                    )
            layers.append(row)
        k.loft(layers, colors + [UMBER, BRONZE])
        for i in range(14):
            a = k.TAU * (i + 0.5) / 14
            bud(1.92 * cos(a), 1.92 * sin(a), 0.042, CREAM, 0.09)
    with piece("03 • Recessed enamel ground"):
        cylinder((0, 0, -0.04), 1.754, 0.08, ground, n=128)


def breakfast():
    with piece("Butter toast • crust", (-0.22, 0.018, 0), radians(16)):
        crust = [
            (-0.93, -0.81),
            (-0.93, 0.33),
            (-1.1, 0.56),
            (-1.12, 0.87),
            (-0.78, 1.13),
            (-0.18, 1.22),
            (0.56, 1.17),
            (1, 0.98),
            (1.09, 0.67),
            (0.93, 0.36),
            (0.93, -0.81),
            (0.78, -1),
            (-0.76, -1),
        ]
        enamel(crust, "bf5620", corner=0.31)
        with local((0, 0, 0.135), 0, (0.85, 0.85, 1)):
            enamel(crust, "ffcb64", edge=0.03, corner=0.31, rise=0.065)
        for x, y in [(-0.63, 0.27), (-0.42, 0.67), (0.35, 0.74), (-0.65, -0.45)]:
            bud(x, y, 0.044, HONEY, 0.205)
    with piece("Sunny egg", (0.34, -0.362, 0.2), radians(-11)):
        egg = [
            (-0.91, 0.08),
            (-0.63, 0.55),
            (-0.44, 0.81),
            (0.1, 0.76),
            (0.56, 0.53),
            (0.85, 0.15),
            (0.79, -0.42),
            (0.44, -0.68),
            (0.15, -0.81),
            (-0.32, -0.84),
            (-0.54, -0.59),
            (-0.83, -0.45),
        ]
        enamel(k.loop(egg, 5), MILK, edge=0.034, rise=0.107)
        oval(-0.04, -0.03, 0.44, 0.415, SUN, 0.103, rise=0.093, edge=0.028, metal=LEMON)
        cabochon(-0.17, 0.14, 0.199, 0.13, 0.07, MILK, 33)
        bud(0.03, 0.18, 0.04, CREAM, 0.202)
    with piece("Morning sparkles"):
        glint(1.12, 0.76, 0.18, LEMON)
        glint(-1.15, -0.81, 0.175)
        bud(-0.921, -1.117, 0.062)
        bud(1.39, 0.5, 0.065)


def parcel():
    with piece("Island post • kraft parcel", (0, -0.185, 0), radians(7)):
        enamel(
            [
                (-1.09, -0.83),
                (1.075, -0.83),
                (1.075, 0.51),
                (0.86, 0.92),
                (-0.9, 0.92),
                (-1.09, 0.51),
            ],
            "ef9c40",
            corner=0.111,
        )
        k.poly(
            [(-1.044, 0.51), (-0.86, 0.916), (0.835, 0.916), (1.044, 0.51)], 0.139, 0.169, "ffd577"
        )
        wire([(-1.073, 0.51), (1.07, 0.51)], 0.168, 0.033, UMBER)
        box((0, -0.046, 0.164), (2.194, 0.217, 0.063), RED, 0.019)
        box((-0.254, -0.16, 0.181), (0.248, 1.409, 0.069), RED, 0.019)
        box((-0.254, 0.729, 0.184), (0.248, 0.45, 0.062), WINE, 0.017)
        for x, y in [(-0.784, -0.512), (-0.635, -0.61), (0.765, 0.311)]:
            bud(x, y, 0.036, BRONZE, 0.142)
    with piece("Double loop of vermilion twine", (-0.34, 0.661, 0.161), radians(7)):
        for s in (-1, 1):
            wire(
                [
                    (s * x, y)
                    for x, y in [
                        (0, 0),
                        (0.36, 0.52),
                        (0.63, 0.54),
                        (0.71, 0.323),
                        (0.546, 0.13),
                        (0.064, 0),
                    ]
                ],
                0.069,
                0.126,
                RED,
                True,
            )
        cabochon(0, 0.028, 0.147, 0.181, 0.156, TOMATO)
        bud(-0.048, 0.081, 0.05, PEACH, 0.207)
    with piece("Small letter to grandmother", (0.59, -0.55, 0.227), radians(-13)):
        enamel(
            [(-0.55, -0.358), (0.55, -0.358), (0.55, 0.358), (-0.55, 0.358)],
            MILK,
            corner=0.06,
            rise=0.081,
            edge=0.034,
        )
        wire([(-0.512, 0.3), (0, -0.062), (0.512, 0.3)], 0.083, 0.035, BRONZE)
        bud(0, -0.062, 0.114, RED, 0.113)
    with piece("Crossing the bay"):
        glint(1.08, 0.908, 0.176, MILK)
        glint(-0.679, -1.331, 0.112, MILK)
        bud(0.873, 1.178, 0.043)


def string_star():
    # The first crossing of each span passes over, the second one under.
    tips = [V((1.247 * sin(4 * pi * i / 5), 1.247 * cos(4 * pi * i / 5) + 0.003)) for i in range(5)]
    with piece("Two players • five coiled spans"):
        for i, tip in enumerate(tips):
            next_tip = tips[(i + 1) % 5]
            path = [
                (*(tip.lerp(next_tip, t)), z)
                for t, z in [
                    (0, 0.2),
                    (0.13, 0.23),
                    (0.382, 0.328),
                    (0.618, 0.104),
                    (0.88, 0.17),
                    (1, 0.2),
                ]
            ]
            wire(path, 0, 0.162, RED, True)
            ball((*tip, 0.2), 0.085, RED)
    with piece("Cuffs and fingers holding the string"):
        for sign, cuff in [(-1, SKY), (1, "8559ab")]:
            hand = [
                (1.251, -0.421),
                (1.07, -0.26),
                (0.953, -0.186),
                (0.884, -0.044),
                (0.906, 0.109),
                (1.032, 0.138),
                (1.144, 0.042),
                (1.1, 0.37),
                (1.15, 0.526),
                (1.283, 0.546),
                (1.36, 0.436),
                (1.49, 0.11),
                (1.488, -0.156),
                (1.462, -0.269),
            ]
            enamel([(sign * x, y) for x, y in hand], "ffc181", edge=0.031, corner=0.084, rise=0.119)
            enamel(
                [
                    (sign * x, y)
                    for x, y in [(1.171, -0.348), (1.478, -0.178), (1.575, -0.455), (1.295, -0.62)]
                ],
                cuff,
                0.104,
                edge=0.024,
                corner=0.056,
                rise=0.067,
            )
            cabochon(sign * 1.209, 0.426, 0.263, 0.092, 0.122, "ffd397", sign * 14)
    with piece("Tiny star caught in the middle"):
        glint(0, -0.027, 0.236, SUN)
        glint(-0.74, 1.022, 0.162, MILK)
        glint(0.757, 1.043, 0.18, MILK)
        bud(0.992, 0.851, 0.052, SUN)
        bud(-0.97, 0.787, 0.057, SUN)
        bud(0, -1.08, 0.074, MILK)


def deer_bag():
    with piece("Nara sweet bag • folded gussets"):
        outline = [
            (-1.051, 1.041),
            (-0.917, 0.79),
            (-1.042, -0.827),
            (-0.813, -1.1),
            (0.813, -1.1),
            (1.042, -0.827),
            (0.917, 0.79),
            (1.051, 1.041),
        ]
        enamel(outline, "ffca48", corner=0.126)
        for y, width in [(0.98, 1.983), (-0.982, 1.824)]:
            box((0, y, 0.158), (width, 0.143, 0.066), RED, 0.025)
        for i in range(-4, 5):
            box((i * 0.185, 0.963, 0.19), (0.065, 0.101, 0.029), CREAM, 0.009, -0.384)
        for side in (-1, 1):
            wire([(0.785 * side, -0.62), (0.932 * side, -0.828)], 0.149, 0.04, HONEY)
    with piece("Fawn • forked antlers", (0, -0.167, 0.168)):
        for s in (-1, 1):
            wire(
                [(0.182 * s, 0.528), (0.336 * s, 0.751), (0.357 * s, 0.929)],
                0.032,
                0.106,
                UMBER,
                True,
            )
            wire(
                [(0.322 * s, 0.729), (0.503 * s, 0.784), (0.569 * s, 0.908)],
                0.036,
                0.09,
                UMBER,
                True,
            )
            cabochon(s * 0.564, 0.397, 0.021, 0.315, 0.181, UMBER, s * 32)
            cabochon(s * 0.599, 0.419, 0.087, 0.182, 0.093, PINK, s * 32)
    with piece("Fawn • winter spots", (0, -0.167, 0.197)):
        face = [
            (-0.5, 0.176),
            (-0.313, 0.494),
            (0, 0.571),
            (0.313, 0.494),
            (0.5, 0.176),
            (0.563, -0.213),
            (0.373, -0.452),
            (0, -0.569),
            (-0.373, -0.452),
            (-0.563, -0.213),
        ]
        enamel(k.loop(face, 5), "ac5125", edge=0.039, rise=0.094)
        cabochon(0, -0.294, 0.106, 0.354, 0.246, CREAM)
        for s in (-1, 1):
            cabochon(0.254 * s, 0.001, 0.114, 0.073, 0.087, INK)
            cabochon(0.363 * s, -0.184, 0.132, 0.081, 0.046, PINK)
            bud(0.169 * s, 0.29, 0.053, MILK, 0.095)
        bud(0, 0.367, 0.064, MILK, 0.095)
        cabochon(0, -0.204, 0.183, 0.142, 0.099, INK)
        bud(-0.048, -0.176, 0.027, MILK, 0.249)
    with piece("Sweetshop flecks"):
        glint(-1.352, 0.265, 0.18, GOLD)
        glint(1.322, -0.256, 0.135, MILK)
        bud(1.349, 0.145, 0.06, GOLD)
        bud(-1.409, -0.085, 0.058, MILK)


def medal():
    with piece("Neighbourhood race • folded ribbon"):
        for s, color, lift in [(-1, BLUE, 0), (1, RED, 0.095)]:
            enamel(
                [
                    (s * x, y)
                    for x, y in [(0.981, 1.114), (0.355, 1.263), (-0.195, 0.128), (0.215, -0.027)]
                ],
                color,
                lift,
                edge=0.032,
                corner=0.063,
                rise=0.109,
            )
            wire([(s * 0.661, 1.177), (s * 0.047, 0.123)], 0.115 + lift, 0.116, MILK)
        arc(0, 0.214, 0.236, 0.219, 0.258, 0, 360, 0.113, BRASS)
    with piece("Finisher's medal", (0, -0.512, 0.214)):
        oval(0, 0, 0.87, 0.87, HONEY, edge=0.072)
        oval(0, 0, 0.732, 0.732, SUN, 0.138, rise=0.082, edge=0.047, metal=MILK)
        points = [
            (
                (0.579 if i % 2 == 0 else 0.295) * sin(pi * i / 5),
                (0.579 if i % 2 == 0 else 0.295) * cos(pi * i / 5) + 0.033,
            )
            for i in range(10)
        ]
        enamel(points, MILK, 0.212, edge=0.033, corner=0.067, rise=0.08)
        arc(0, 0, 0.149, 0.811, 0.811, 105, 147, 0.045, MILK)
    with piece("Finish-line glints"):
        glint(-1.192, 0.423, 0.175, MILK)
        glint(1.201, 0.311, 0.202, LEMON)
        bud(-1.407, 0.151, 0.057)
        bud(1.441, 0.521, 0.063)


def uchiwa():
    with piece("Summer festival • bamboo ribs", (0, 0.03, 0), radians(-18)):
        enamel(
            [(-0.105, -0.169), (0.105, -0.169), (0.093, -1.562), (-0.093, -1.562)],
            BRASS,
            corner=0.088,
            edge=0.035,
            rise=0.083,
        )
        for i in range(-3, 4):
            wire([(0, -0.75), (0.294 * i, -0.183 + 0.047 * abs(i))], 0.062, 0.064, CREAM)
        wire([(-0.123, -0.779), (0.123, -0.779)], 0.112, 0.073, RED)
    with piece("Uchiwa • cut paper", (0, 0.03, 0.088), radians(-18)):
        edge = [
            (-1.137, 0.309),
            (-1.043, 0.876),
            (-0.58, 1.211),
            (0.014, 1.316),
            (0.609, 1.21),
            (1.052, 0.901),
            (1.139, 0.354),
            (0.98, -0.28),
            (0.58, -0.61),
            (0.334, -0.579),
            (0, -0.495),
            (-0.36, -0.569),
            (-0.62, -0.614),
            (-0.992, -0.265),
        ]
        enamel(k.loop(edge, 5), ICE, edge=0.057, rise=0.109)
        for x, y, r in [(-0.82, 0.647, 0.077), (-0.59, 0.878, 0.098), (-0.342, 0.968, 0.053)]:
            oval(x, y, r, r, MILK, 0.112, edge=0.018, rise=0.036, metal=SKY)
        for x, y, w in [(-0.283, -0.219, 0.392), (0.133, -0.354, 0.199), (0.537, -0.189, 0.28)]:
            wire([(x - w / 2, y), (x + w / 2, y)], 0.117, 0.054, SKY)
    with piece("Goldfish • split tail", (0.128, 0.303, 0.192), radians(-7)):
        tail = [
            (0.11, 0.096),
            (0.372, 0.317),
            (0.772, 0.495),
            (0.665, 0.198),
            (0.485, 0.004),
            (0.682, -0.139),
            (0.782, -0.396),
            (0.428, -0.315),
            (0.121, -0.082),
        ]
        enamel(tail, TOMATO, edge=0.029, corner=0.137, rise=0.082)
        enamel(
            [(-0.397, 0.207), (0.007, 0.547), (0.087, 0.132)],
            RED,
            corner=0.073,
            edge=0.019,
            rise=0.069,
        )
        oval(-0.242, 0.062, 0.533, 0.362, RED, 0.066, rise=0.08, edge=0.024)
        bud(-0.536, 0.157, 0.111, MILK, 0.15)
        bud(-0.561, 0.165, 0.062, INK, 0.207)
        cabochon(-0.066, -0.054, 0.155, 0.176, 0.096, PEACH, -19)
    with piece("Summer night"):
        glint(-1.149, -0.684, 0.174, CREAM)
        bud(-1.283, -0.43, 0.051, MILK)
        bud(0.925, -1.033, 0.07, GOLD)


def sweets():
    with piece("Last lollipop • striped spiral", (-0.32, 0.292, 0), radians(29)):
        wire([(0, -0.16), (0, -1.877)], 0.077, 0.176, MILK)
        oval(0, 0, 0.962, 0.962, RED, 0.104, rise=0.126, edge=0.062)
        swirl = []
        for i in range(127):
            a = 4.39 * pi * i / 126
            r = 0.029 + 0.84 * i / 126
            swirl.append((r * cos(a), r * sin(a)))
        wire(swirl, 0.235, 0.187, MILK)
        arc(0, 0, 0.291, 0.861, 0.861, 96, 134, 0.057, CREAM)
    with piece("Wrapped ramune sweet", (-0.571, -1.045, 0.028), radians(-22), 0.852):
        for s in (-1, 1):
            enamel(
                [
                    (s * x, y)
                    for x, y in [
                        (0.268, 0.113),
                        (0.563, 0.328),
                        (0.701, 0.224),
                        (0.641, 0.094),
                        (0.706, -0.12),
                        (0.661, -0.292),
                        (0.277, -0.113),
                    ]
                ],
                MINT,
                edge=0.026,
                corner=0.046,
                rise=0.093,
            )
        oval(0, 0, 0.376, 0.332, TEAL, 0.086, edge=0.033, rise=0.092)
        wire([(-0.191, -0.26), (0.015, 0.299)], 0.178, 0.102, SKY)
        wire([(0.017, -0.291), (0.206, 0.252)], 0.178, 0.086, ICE)
    with piece("Penny candy sparkles"):
        glint(0.998, 0.851, 0.206, LEMON)
        glint(1.164, -0.478, 0.152, MILK)
        bud(1.341, 0.441, 0.077, PINK)
        bud(1.339, -0.223, 0.055)


def chestnut():
    with piece("Spiny chestnut bur", (-0.35, 0.124, 0), radians(11)):
        spikes = []
        for i in range(36):
            a = k.TAU * i / 36
            r = 1.235 + 0.055 * sin(9 * a) if i % 2 == 0 else 1.0
            spikes.append((r * cos(a), r * sin(a)))
        enamel(spikes, LEAF, corner=0.068, edge=0.034, rise=0.126)
        oval(0, 0, 0.808, 0.808, JADE, 0.115, edge=0.027, rise=0.066)
        for i in range(5):
            a = pi * (0.41 + i * 0.155)
            wire(
                [(0.837 * cos(a), 0.837 * sin(a)), (1.028 * cos(a), 1.028 * sin(a))],
                0.158,
                0.045,
                LIME,
            )
    with piece("Roasted chestnut • shell", (0.192, -0.198, 0.169), radians(-11)):
        nut = [
            (-0.986, -0.319),
            (-0.891, 0.159),
            (-0.528, 0.481),
            (-0.154, 0.782),
            (-0.073, 0.971),
            (0, 1.099),
            (0.095, 0.923),
            (0.223, 0.756),
            (0.539, 0.525),
            (0.857, 0.21),
            (0.988, -0.258),
            (0.83, -0.714),
            (0.497, -0.852),
            (-0.549, -0.85),
            (-0.847, -0.707),
        ]
        enamel(k.loop(nut, 4), "973f20", edge=0.059)
        base = [
            (-0.879, -0.492),
            (-0.441, -0.393),
            (0, -0.37),
            (0.469, -0.396),
            (0.879, -0.49),
            (0.716, -0.717),
            (0.344, -0.824),
            (-0.379, -0.818),
            (-0.726, -0.713),
        ]
        enamel(k.loop(base, 4), "ffbc68", 0.135, edge=0.021, rise=0.062)
        for i in range(5):
            cabochon((i - 2) * 0.223, -0.564 - 0.08 * (i % 2), 0.195, 0.037, 0.073, BRONZE, 13)
        wire([(-0.65, -0.103), (-0.551, 0.151), (-0.348, 0.308)], 0.141, 0.139, "f39362", True)
        cabochon(-0.482, 0.206, 0.205, 0.098, 0.044, MILK, 43)
        bud(-0.694, -0.277, 0.062, PEACH, 0.145)
        wire([(0.471, 0.319), (0.691, 0.068), (0.739, -0.228)], 0.137, 0.066, UMBER, True)
    with piece("Sun between leaves"):
        glint(0.932, 1.032, 0.174, HONEY)
        glint(-0.967, -1.133, 0.151, HONEY)
        bud(1.201, 0.789, 0.053, JADE)


def persimmon(x, y, scale, turn):
    with piece("Persimmon • drying under the eaves", (x, y, 0.079), radians(turn), scale):
        shape = [
            (-0.552, 0.156),
            (-0.471, 0.463),
            (-0.163, 0.54),
            (0, 0.472),
            (0.212, 0.538),
            (0.483, 0.422),
            (0.541, 0.059),
            (0.394, -0.364),
            (0.108, -0.67),
            (-0.19, -0.617),
            (-0.47, -0.262),
        ]
        enamel(k.loop(shape, 5), "f6600b", edge=0.04, rise=0.127)
        wire([(-0.337, 0.184), (-0.329, -0.053), (-0.197, -0.298)], 0.121, 0.114, SUN, True)
        cabochon(-0.334, 0.071, 0.179, 0.051, 0.088, CREAM, 5)
        wire([(0.331, 0.136), (0.289, -0.112), (0.139, -0.449)], 0.123, 0.055, RED, True)
        enamel(
            [
                (-0.489, 0.47),
                (-0.19, 0.687),
                (0.18, 0.661),
                (0.477, 0.454),
                (0.171, 0.491),
                (-0.032, 0.317),
                (-0.196, 0.482),
            ],
            JADE,
            0.117,
            corner=0.077,
            edge=0.026,
            rise=0.071,
        )
        wire([(0, 0.546), (0, 0.773)], 0.195, 0.083, UMBER)


def drying_rack():
    with piece("Persimmon rack • hanging loops"):
        wire([(-1.157, 0.913), (1.16, 0.913)], 0.084, 0.165, UMBER)
        for x, y in [(-0.471, 0.614), (0.512, 0.132)]:
            wire([(x, 0.954), (x, y)], 0.136, 0.092, CREAM)
            bud(x, y, 0.075, GOLD, 0.327)
            for off in (-0.052, 0.052):
                wire([(x + off, 0.811), (x + off + 0.036, 1.01)], 0.156, 0.067, GOLD)
    persimmon(-0.567, -0.153, 1.034, -7)
    persimmon(0.619, -0.536, 0.91, 9)
    with piece("Autumn light"):
        glint(1.262, 0.303, 0.215, LEMON)
        glint(-0.559, -1.263, 0.14, MILK)
        bud(-1.391, -0.332, 0.066)
        bud(1.027, 0.513, 0.055, MILK)
        bud(-0.2, -1.321, 0.064, GOLD)


def sail_bag():
    with piece("Remade sail • stitched handles"):
        for x, y, z, color in [(0.11, 0.019, 0.033, BLUE), (-0.088, 0, 0.13, NAVY)]:
            wire(
                [
                    (x + dx, y + dy)
                    for dx, dy in [
                        (-0.574, 0.31),
                        (-0.521, 0.975),
                        (-0.328, 1.32),
                        (0.005, 1.422),
                        (0.321, 1.302),
                        (0.512, 0.975),
                        (0.557, 0.31),
                    ]
                ],
                z,
                0.201,
                color,
                True,
            )
    with piece("Canvas tote • navy hem"):
        enamel(
            [
                (-1.194, 0.653),
                (1.194, 0.653),
                (0.977, -1.037),
                (0.819, -1.159),
                (-0.819, -1.159),
                (-0.977, -1.037),
            ],
            MILK,
            0.161,
            corner=0.129,
            edge=0.049,
        )
        enamel(
            [
                (-0.998, -0.746),
                (0.998, -0.746),
                (0.951, -1.026),
                (0.829, -1.133),
                (-0.829, -1.133),
                (-0.951, -1.026),
            ],
            NAVY,
            0.296,
            corner=0.075,
            edge=0.025,
            rise=0.068,
        )
        for i in range(-5, 6):
            box((i * 0.151, -0.897, 0.364), (0.088, 0.029, 0.018), CREAM)
        for s in (-1, 1):
            wire([(s * 0.564, 0.678), (s * 0.564, 0.324)], 0.321, 0.18, NAVY)
            bud(s * 0.564, 0.385, 0.054, GOLD, 0.415)
    with piece("Little training ship • applique", (0, -0.039, 0.294)):
        enamel(
            [(-0.634, -0.298), (0.654, -0.298), (0.441, -0.566), (-0.402, -0.566)],
            BLUE,
            corner=0.064,
            edge=0.029,
            rise=0.071,
        )
        enamel(
            [(-0.048, 0.504), (-0.048, -0.196), (-0.502, -0.196)],
            RED,
            corner=0.044,
            edge=0.023,
            rise=0.076,
        )
        enamel(
            [(0.079, 0.281), (0.486, -0.196), (0.079, -0.196)],
            SKY,
            corner=0.045,
            edge=0.023,
            rise=0.076,
        )
    with piece("Salt and sun"):
        glint(-1.014, 1.007, 0.155, MILK)
        glint(1.355, -0.318, 0.18, LEMON)
        bud(1.301, -0.683, 0.063)
        bud(-1.348, -0.314, 0.052)


def apple():
    with piece("Aomori • crimson peel", (0, -0.25, 0), radians(-7)):
        shape = [
            (-0.01, 0.87),
            (-0.61, 1),
            (-1, 0.8),
            (-1.14, 0.24),
            (-0.98, -0.44),
            (-0.62, -0.94),
            (-0.3, -1.05),
            (0.06, -0.97),
            (0.47, -1.04),
            (0.81, -0.84),
            (1.07, -0.29),
            (1.12, 0.28),
            (0.96, 0.78),
            (0.56, 0.99),
        ]
        enamel(k.loop(shape, 6), RED, edge=0.064)
        wire([(-0.85, 0.24), (-0.78, 0.52), (-0.59, 0.67), (-0.42, 0.69)], 0.14, 0.15, PINK, True)
        cabochon(-0.67, 0.62, 0.204, 0.143, 0.058, MILK, 37)
        bud(-0.85, 0.029, 0.071, MILK, 0.147)
        wire([(0.39, -0.83), (0.66, -0.69), (0.85, -0.32)], 0.142, 0.104, WINE, True)
        for x, y in [(0.635, -0.24), (0.74, -0.026), (0.58, 0.112)]:
            bud(x, y, 0.034, PEACH, 0.144)
    with piece("Picked stem and leaf"):
        wire([(-0.01, 0.47), (0.047, 0.91), (0.31, 1.35)], 0.14, 0.153, UMBER, True)
        wire([(-0.14, 0.46), (0, 0.42), (0.19, 0.5)], 0.147, 0.065, WINE, True)
        leaf(0.063, 0.89, 0.164, 1.01, 0.224, 155, JADE)
    with piece("Orchard glints"):
        glint(0.95, 0.997, 0.202, MILK)
        glint(-1.14, -0.79, 0.153, MILK)
        bud(1.24, 0.849, 0.063)
        bud(-0.97, -1.14, 0.05)


def snow_lamp():
    with piece("Otaru • ice bowl"):
        body = [
            (-1.096, 0.024),
            (-0.967, -0.714),
            (-0.68, -1.117),
            (0, -1.269),
            (0.68, -1.117),
            (0.967, -0.714),
            (1.096, 0.024),
        ]
        enamel(body, SKY, corner=0.351)
        oval(0, 0.067, 1.062, 0.247, CREAM, 0.129, edge=0.054, metal=MILK, rise=0.086)
        for s in (-1, 1):
            wire(
                [(s * 0.819, -0.463), (s * 0.702, -0.732), (s * 0.572, -0.871)],
                0.145,
                0.066,
                ICE,
                True,
            )
    with piece("Snow crystal and red marker thread"):
        wire(
            [(-1.066, -0.196), (-0.565, -0.296), (0.029, -0.332), (0.565, -0.296), (1.066, -0.196)],
            0.19,
            0.124,
            RED,
            True,
        )
        for i in range(3):
            with local((0, -0.75, 0.192), radians(60 * i)):
                wire([(0, -0.338), (0, 0.338)], 0, 0.078, MILK)
                for s in (-1, 1):
                    wire([(-0.089, s * 0.261), (0, s * 0.176), (0.089, s * 0.261)], 0, 0.053, MILK)
        bud(0, -0.75, 0.079, LEMON, 0.231)
    with piece("Candlelight • two-colour flame"):
        flame = [
            (-0.306, 0.202),
            (-0.469, 0.501),
            (-0.405, 0.791),
            (-0.178, 1.069),
            (-0.102, 1.383),
            (0.171, 1.161),
            (0.426, 0.79),
            (0.461, 0.481),
            (0.251, 0.188),
            (0, 0.12),
        ]
        enamel(k.loop(flame, 5), HONEY, 0.211, edge=0.06, rise=0.089)
        center = [
            (-0.149, 0.222),
            (-0.258, 0.485),
            (-0.084, 0.794),
            (0.002, 0.95),
            (0.242, 0.548),
            (0.209, 0.267),
            (0, 0.196),
        ]
        enamel(k.loop(center, 4), MILK, 0.294, edge=0.034, rise=0.058, metal=LEMON)
    with piece("Snow at night"):
        glint(0.882, 0.861, 0.174, GOLD)
        glint(-0.948, 0.703, 0.198, MILK)
        for x, y, r in [
            (-0.721, 1.224, 0.069),
            (-1.306, 0.459, 0.05),
            (1.289, 0.53, 0.079),
            (-1.276, -0.608, 0.091),
            (1.236, -0.783, 0.052),
        ]:
            bud(x, y, r, MILK)


def aroma_tin():
    with piece("Scent tin • open lid", (0.928, 0.738, 0.027), radians(-63), 0.894):
        oval(0, 0, 0.92, 0.36, JADE, edge=0.046, rise=0.114)
        oval(0, -0.094, 0.926, 0.352, GOLD, 0.089, edge=0.039, rise=0.08)
        oval(0, -0.094, 0.803, 0.247, BRONZE, 0.166, edge=0.019, rise=0.044)
    with piece("Neighbourhood smells • tea-green tin", (0, -0.047, 0.087)):
        shape = [
            (-0.962, 0.156),
            (-0.916, -0.914),
            (-0.648, -1.094),
            (-0.143, -1.17),
            (0.456, -1.129),
            (0.901, -0.971),
            (0.962, 0.156),
        ]
        enamel(shape, JADE, corner=0.151)
        oval(0, 0.156, 0.98, 0.255, UMBER, 0.121, edge=0.059, rise=0.084)
        arc(0, -0.886, 0.142, 0.9, 0.18, 184, 356, 0.063, GOLD)
        for s in (-1, 1):
            wire([(0.811 * s, -0.251), (0.787 * s, -0.718)], 0.145, 0.046, MINT)
    with piece("Roasted seaweed rice cracker", (0, -0.649, 0.235), radians(8)):
        oval(0, 0, 0.451, 0.414, "f9ab41", edge=0.029, rise=0.083)
        for x, y in [
            (-0.222, 0.163),
            (-0.042, 0.231),
            (0.194, 0.121),
            (0.034, 0.056),
            (-0.321, -0.01),
        ]:
            bud(x, y, 0.041, BRONZE, 0.082)
        box((0.007, -0.246, 0.093), (0.431, 0.4, 0.104), NAVY, 0.042)
    with piece("Two curls of warm soy sauce"):
        wire(
            [(-0.269, 0.178), (-0.167, 0.443), (-0.523, 0.826), (-0.516, 1.123), (-0.259, 1.401)],
            0.313,
            0.153,
            MILK,
            True,
        )
        wire(
            [(0.156, 0.284), (0.225, 0.574), (0.076, 0.844), (0.164, 1.129)],
            0.311,
            0.124,
            CREAM,
            True,
        )
    with piece("Scent cabinet glints"):
        glint(-1.123, 0.852, 0.158, GOLD)
        glint(1.298, -0.421, 0.156, MILK)
        bud(-1.353, 0.516, 0.052, MILK)
        bud(-1.303, -0.499, 0.075, GOLD)


def carp_streamer():
    with piece("Koinobori • halyard and pole"):
        wire([(-1.295, -0.777), (-1.295, 0.794)], 0.099, 0.105, BRONZE)
        wire([(-0.822, 0.744), (-1.292, 0.346), (-1.048, -0.306)], 0.128, 0.052, CREAM)
        bud(-1.295, 0.825, 0.121, SUN, 0.126)
        bud(-1.32, 0.856, 0.039, MILK, 0.181)
    with piece("Scarlet windsock • forked tail", (0.162, -0.078, 0.11), radians(-13)):
        outline = [
            (-1.194, 0.613),
            (-0.498, 0.681),
            (0.188, 0.571),
            (0.738, 0.323),
            (1.297, 0.569),
            (1.081, 0.002),
            (1.214, -0.629),
            (0.626, -0.418),
            (0.164, -0.612),
            (-0.549, -0.646),
            (-1.194, -0.521),
        ]
        enamel(outline, RED, corner=0.124, edge=0.05, rise=0.126)
        wire([(-1.113, 0.573), (-1.113, -0.512)], 0.135, 0.109, MILK)
        arc(-0.526, -0.017, 0.154, 0.262, 0.586, -75, 75, 0.056, CREAM)
        oval(-0.723, 0.126, 0.288, 0.291, MILK, 0.122, edge=0.034, rise=0.078)
        bud(-0.75, 0.135, 0.196, INK, 0.209)
        bud(-0.808, 0.205, 0.062, MILK, 0.274)
        wire([(1.036, 0.292), (0.943, -0.027), (0.991, -0.359)], 0.127, 0.067, PEACH, True)
    with piece("Indigo scale patches and a red flower", (0.162, -0.078, 0.252), radians(-13)):
        # Each row overlaps the next, as pieces of fabric would at the seam.
        scales = [
            (0.386, 0.145, 0.157, PEACH),
            (0.386, -0.188, 0.153, SKY),
            (0.105, 0.302, 0.149, BLUE),
            (0.105, -0.032, 0.172, MILK),
            (0.105, -0.376, 0.143, NAVY),
            (-0.182, 0.207, 0.203, SKY),
            (-0.182, -0.222, 0.205, BLUE),
        ]
        for index, (x, y, height, color) in enumerate(scales):
            cloth = [(x - 0.019, y - height), (x + 0.145, y - height)]
            for j in range(1, 13):
                angle = pi * (j / 12 - 0.5)
                cloth.append((x + 0.145 + 0.173 * cos(angle), y + height * sin(angle)))
            cloth.append((x - 0.019, y + height))
            enamel(cloth, color, index * 0.004, edge=0.016, rise=0.052)
        for i in range(5):
            a = i * k.TAU / 5
            bud(0.273 + 0.082 * cos(a), -0.032 + 0.082 * sin(a), 0.056, RED, 0.073)
        bud(0.273, -0.032, 0.046, SUN, 0.109)
    with piece("A spring breeze"):
        for x, y, w in [(-0.299, -1.013, 1.292), (0.075, -1.287, 0.835), (0.404, 0.949, 1.075)]:
            wire(
                [
                    (x - 0.5 * w, y),
                    (x - 0.17 * w, y + 0.045),
                    (x + 0.17 * w, y - 0.047),
                    (x + 0.5 * w, y),
                ],
                0.043,
                0.084,
                ICE,
                True,
            )
        glint(-0.188, 1.321, 0.15, MILK)
        bud(0.125, 1.226, 0.062, GOLD)


ART = {
    7: (breakfast, TEAL),
    14: (parcel, "4782a4"),
    21: (string_star, "87d5c8"),
    28: (deer_bag, "336a74"),
    35: (medal, "405385"),
    42: (uchiwa, "d9544b"),
    49: (sweets, "835785"),
    56: (chestnut, "ffdf9b"),
    63: (drying_rack, "317e8b"),
    70: (sail_bag, "c45f65"),
    77: (apple, "7dceac"),
    84: (snow_lamp, "20375e"),
    91: (aroma_tin, "7a4c72"),
    98: (carp_streamer, "1b96ac"),
}


def pin_pigment(name):
    """Scale the pigment light by occlusion from the real raised cells."""
    if name in k.COLORS:
        return k.COLORS[name]
    material = pigment(name)
    graph = material.node_tree
    emit = next(node for node in graph.nodes if node.type == "EMISSION")
    ao = graph.nodes.new("ShaderNodeAmbientOcclusion")
    ao.location = (-320, -140)
    ao.inputs["Distance"].default_value = 0.41
    ao.samples = 4
    scale = graph.nodes.new("ShaderNodeMath")
    scale.location = (-85, -160)
    scale.operation = "MULTIPLY_ADD"
    scale.inputs[1].default_value = 0.8
    scale.inputs[2].default_value = 0.28
    graph.links.new(ao.outputs["AO"], scale.inputs[0])
    graph.links.new(scale.outputs[0], emit.inputs["Strength"])
    return material


def compose(day):
    lesson = json.loads((k.ROOT / f"content/weekly/{day:02}.json").read_text(encoding="utf8"))
    draw, background = ART[day]
    k.layout()
    k.paint = pin_pigment
    k.collection("Weekly pin • Setting")
    setting(background)
    k.collection("Weekly pin • " + lesson["title"])
    draw()
    k.W = k.H = 4.52
    scene = k.camera_light(f"week-{day:02}", SIZE, 16, True, 69)
    # Centre the visible rolled edge. The post is hidden behind it.
    scene.camera.location.z -= 0.1
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.render.image_settings.quality = 91
    scene.render.use_freestyle = True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Warm sepia ink")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.057, 0.023, 0.019)
    lines.linestyle.alpha = 0.83
    lines.linestyle.thickness = 1.02
    scene["end"] = day
    scene["title"] = lesson["title"]
    scene["motif"] = draw.__name__
    return scene


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("days", nargs="*", type=int)
    parser.add_argument("--save", action="store_true", help="Save editable Blender scenes too")
    parser.add_argument("--output", type=Path, default=k.ROOT / "public/mementos")
    opts = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    for day in opts.days:
        if day not in ART:
            parser.error(f"Unknown weekly end day {day}")
    for day in opts.days or ART:
        target = opts.output.resolve() / f"week-{day:02}.webp"
        model = k.ROOT / f"models/weekpins/week-{day:02}.blend" if opts.save else None
        info = k.save(compose(day), target, model)
        print("PIN", day, info["meshVertices"], target.stat().st_size, flush=True)
