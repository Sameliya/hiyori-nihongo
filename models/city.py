"""The last stop. Office neighbourhoods, an old brick station and a lit river embankment."""

from math import cos, pi, radians, sin

import kit as k
import siting
from kit import (
    V,
    ball,
    beam,
    box,
    cylinder,
    local,
    loop,
    pick,
    piece,
    screen,
    spaced,
    spine,
    u,
)
from land import broad

DARK = "27344b"
TRIM = "8e8a9a"
ROSE = "ad6e68"
LIT = "+ffd185"


def lamp(name, loc, power, colour=(1, 0.45, 0.12), radius=0.46):
    bulb = k.bpy.data.lights.new(name, "POINT")
    bulb.energy = power
    bulb.color = colour
    bulb.shadow_soft_size = radius
    ob = k.bpy.data.objects.new(name, bulb)
    k.CURRENT.objects.link(ob)
    ob.location = loc


def ticker(base, h, w, c):
    with local(base):
        box((0, 0, 0), (w, 0.159, h), "343454", 0.036)
        box((0, -0.082, 0), (0.83 * w, 0.027, h * 0.919), c)
        for i in range(4):
            box((0, -0.101, (i - 1.5) * h * 0.181), (w * 0.69, 0.01, 0.056), "eadad9")


def building(p, w, d, h, a, kind):
    base = pick(["425276", "72778d", "5f6582", "536985", "645c7b", "855f6e", "b38786", "758398"])
    rowh = 0.418 if h > 3 else 0.376
    glow = pick(["+ffba79", "+ffc786", "+ffcf88", "+ffbc72", "+a4ecfc", "+ffdc9a"])
    glass = pick(["485a81", "283457", "546382", "355272"])
    with piece("Ward • " + ["shop", "flats", "office", "clock", "hotel"][kind], p, a):
        box((0, 0, 0.077), (w + 0.27, d + 0.27, 0.162), "928f99", 0.029)
        box((0, 0, h / 2 + 0.069), (w, d, h), base, 0.025)
        box((0, 0, h + 0.082), (w + 0.103, d + 0.113, 0.126), TRIM, 0.022)
        box((0, 0, h + 0.15), (w - 0.106, d - 0.148, 0.039), "4b5267")
        if kind in (1, 2, 4):
            box((-w * 0.156, 0.14, h + 0.289), (0.384 * w, 0.334 * d, 0.325), "abb1bc", 0.021)
            box((w * 0.22, -0.127, h + 0.237), (0.305 * w, 0.43 * d, 0.18), "777888", 0.011)
            for i in [-0.25, 0.25]:
                cylinder((w * 0.22, -0.127 + d * 0.34 * i, h + 0.348), 0.106, 0.033, "484e68", n=9)
        if kind == 2 or kind == 4:
            for dx in [-1, 1]:
                box((w * dx * 0.423, -d * 0.499, h * 0.5 + 0.07), (0.081, 0.064, h), "a7adba")
            beam((-0.15, 0.204, h + 0.259), (-0.15, 0.204, h + 1.06), 0.034, TRIM)
            ball((-0.15, 0.204, h + 1.11), 0.053, "+ff5846", 10)
        for side in [0, 1, 3]:
            with local(rot=side * pi / 2):
                width, depth = (w, d) if side == 0 else (d, w)
                n = max(2, int(width / 0.303))
                for i in range(1, int(h / rowh)):
                    if i == 1 and kind == 0:
                        continue
                    if kind == 2 or (kind == 4 and i % 2 == 1):
                        box(
                            (0, -depth * 0.5 - 0.009, i * rowh + 0.08),
                            (width * 0.81, 0.033, 0.251),
                            glass,
                        )
                        for q in range(n):
                            x = (q - (n - 1) / 2) * width / (n + 0.51)
                            box(
                                (x, -depth * 0.5 - 0.025, i * rowh + 0.08),
                                (0.875 * width / (n + 0.61), 0.028, 0.199),
                                glow if u(0, 1) < 0.32 else DARK,
                            )
                    else:
                        for q in range(n):
                            x = (q - (n - 1) / 2) * width / (n + 0.55)
                            box(
                                (x, -depth * 0.5 - 0.009, i * rowh + 0.081),
                                (0.545 * width / n, 0.039, 0.229),
                                glow if u(0, 1) < 0.55 else glass,
                            )
                        if kind == 1:
                            box(
                                (0, -depth * 0.5 - 0.052, i * rowh - 0.08),
                                (width + 0.032, 0.134, 0.058),
                                TRIM,
                            )
                if kind == 0 or kind == 3:
                    box((0, -depth * 0.5 - 0.006, 0.412), (width * 0.836, 0.07, 0.488), LIT, 0.009)
                    for s in [-1, 0, 1]:
                        box(
                            (s * width * 0.254, -depth * 0.5 - 0.05, 0.409), (0.041, 0.058, 0.522), DARK
                        )
                    box(
                        (0, -depth * 0.5 - 0.134, 0.751),
                        (width + 0.166, 0.322, 0.151),
                        pick(["d95741", "146373", "b73a32", "427270"]),
                        0.021,
                    )
                if kind == 4:
                    box((0, -depth * 0.5 - 0.012, h - 0.122), (width * 0.815, 0.029, 0.059), glow)
        if kind == 3 or kind == 0:
            ticker(
                (w * 0.454, -d / 2 - 0.068, h * 0.629),
                min(1.422, h * 0.672),
                0.23,
                pick(["+e8442e", "+56bed1", "+e86e42", "+65b17a"]),
            )
        if kind == 3:
            cylinder((0, 0, h + 0.302), 0.403, 0.3, "8e5b50", 0.013, 8)
            ball((0, 0, h + 0.421), (0.428, 0.428, 0.378), "46526b", 12)
            cylinder((0, 0, h + 0.862), 0.043, 0.376, "c18f5d", n=8)
            ball((0, 0, h + 1.08), 0.046, LIT, 10)


def car(p, a, scale):
    with local(p, a, scale):
        mat = pick(["ededdf", "e9b129", "b04330", "496d89", "254044"])
        box((0, 0, 0.115), (0.725, 0.321, 0.158), mat, 0.038)
        box((0.007, 0, 0.239), (0.402, 0.304, 0.159), DARK, 0.042)
        box((0.025, 0, 0.312), (0.402, 0.317, 0.066), mat, 0.03)
        for side in [1, -1]:
            box((0.359, 0.11 * side, 0.156), (0.024, 0.081, 0.051), "+fff1b8")
            box((-0.362, 0.113 * side, 0.148), (0.031, 0.064, 0.042), "+ff4226")
            for x in [-0.241, 0.241]:
                ball((x, 0.153 * side, 0.075), (0.066, 0.049, 0.072), DARK, 8)


def road(path, width=1.046, bridge=False):
    coords = loop([screen(x, y, 0.013 if not bridge else 0.196) for x, y in path], 16, False)
    with piece("Canal crossing" if bridge else "Side street"):
        spine(coords, width + 0.26, -0.09, 0.105, "a7a2a8")
        spine(coords, width, 0.012, 0.028, "4c5868" if not bridge else "43526c")
        for p, a in spaced(coords, 0.646):
            siting.reserve(p, 0.523 * width)
            box(p + V((0, 0, 0.051)), (0.229, 0.039, 0.013), "e5c997", 0, a)
        for i, (p, a) in enumerate(spaced(coords, 2.239, 0.848)):
            if not bridge and not siting.dry(p):
                continue
            n = V((-sin(a), cos(a), 0))
            side = 1 if i % 2 else -1
            if siting.mainline.find(p)[2] < 0.784:
                continue
            if i % 3:
                car(p + n * width * 0.246 * side + V((0, 0, 0.031)), a if side == 1 else a + pi, 0.848)
            q = p + n * (width * 0.47 + 0.12) * side
            if bridge:
                box(p + V((0, 0, -0.53)), (0.285, width, 1.1), "695664", 0.037, a)
            with local(q, a):
                cylinder((0, 0, 0.473), 0.029, 0.954, DARK, n=9)
                ball((0, 0, 0.974), (0.079, 0.079, 0.137), "+ffc76b", 10)
                cylinder((0, 0, 1.094), 0.106, 0.077, DARK, n=10, r2=0.024)
        if bridge:
            for side in [-1, 1]:
                spine(coords, 0.065, 0.123, 0.078, "d97446", side * (width * 0.48 + 0.093))
                for p, a in spaced(coords, 0.23):
                    n = V((-sin(a), cos(a), 0))
                    box(
                        p + n * (width * 0.48 + 0.093) * side + V((0, 0, 0.116)),
                        (0.036, 0.059, 0.21),
                        DARK,
                        0,
                        a,
                    )


def riverwalk(path, side):
    coords = loop([screen(x, y) for x, y in path], 16, False)
    with piece("Riverside boardwalk"):
        spine(coords, 0.54, -0.674, 0.713, "646579")
        spine(coords, 0.59, 0.034, 0.058, "a08e8a")
        spine(coords, 0.047, 0.127, 0.046, "ffbc6b", side * 0.219)
        for j, (p, a) in enumerate(spaced(coords, 0.463)):
            off = V((-sin(a), cos(a), 0))
            box(p + V((0, 0, 0.104)) + off * (0.217 * side), (0.061, 0.064, 0.213), DARK)
            if j % 4 == 1 and siting.mainline.find(p)[2] > 0.785:
                stick = p + off * (side * 0.216)
                cylinder(stick + V((0, 0, 0.474)), 0.035, 0.908, DARK, n=8)
                ball(stick + V((0, 0, 0.942)), 0.104, LIT, 10)
                if j % 12 == 1:
                    lamp("Quay light", stick + V((0, 0, 0.961)), 4)


def avenues():
    k.collection("03 Tokyo avenues")
    west = [(-4, 62), (4, 60), (28, 63), (41, 48), (64, 40), (96, 43), (106, 44)]
    east = [(-3, 77), (34, 79), (52, 62), (82, 55), (109, 58)]
    riverwalk(west, -1)
    riverwalk(east, 1)
    for path in [
        [(-3, 39), (18, 36), (37, 29), (60, 16), (81, 9), (104, 1)],
        [(4, -5), (12, 18), (25, 45), (28, 63)],
        [(46, -3), (47, 13), (50, 27), (57, 41)],
        [(69, -4), (74, 16), (83, 42)],
        [(-5, 89), (22, 87), (43, 84), (63, 73), (86, 67), (110, 66)],
        [(76, 55), (84, 75), (93, 106)],
        [(15, 75), (21, 92), (25, 105)],
        [(48, 67), (52, 83), (61, 110)],
    ]:
        road(path, 0.851)
    road([(26, 57), (29, 67), (33, 77), (38, 83)], 1.024, True)
    road([(82, 40), (86, 48), (88, 56)], 0.91, True)
    for side in [-1, 1]:
        for j in range(2):
            x, y = (49, 51) if k.COMPACT else (60, 37)
            q = screen(x, y, 0.446)
            lamp(
                "Tower wash",
                q + V((1.78 * side, -1.45, 1.03 + j * 1.75)),
                90 if j == 0 else 37,
                (1, 0.29, 0.056),
                0.765,
            )
    for p, r in [((1, 13), 3.6), ((94, 7), 3.9), ((16, 80), 2.4), ((98, 78), 2.6)]:
        lamp("Shopfront glow", screen(*p, 1.4), 40, (1, 0.46, 0.24), r * 0.5)


def fill():
    for j in range(126 if k.COMPACT else 180):
        x, y = u(-4, 104), u(-5, 105)
        wid = u(0.676, 1.443)
        dep = u(0.767, 1.484)
        height = u(0.96, 2.7) if y > 30 else u(1.446, 4.54)
        if y > 88 and 30 < x < 78:
            continue
        p = siting.place(screen(x, y), max(wid, dep) * 0.691, height * 0.82, "city", 0.69)
        if p is not None:
            building(
                p, wid, dep, height, radians(pick([19, 19, 14, -16, -8])), pick([0, 0, 1, 2, 2, 4])
            )
    with piece("Pocket parks"):
        for i in range(99):
            p = siting.place(screen(u(-1, 101), u(1, 97)), 0.28, 0.485, limit=1.05)
            if p is not None:
                broad(p, u(0.386, 0.627), pick(["jade", "jade", "green", "pink"]))
