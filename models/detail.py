"""Trackside objects, neighbourhoods, planted grounds and lights."""

from math import cos, pi, radians, sin

import kit as k
import rail
import siting
from kit import V, ball, beam, box, collection, cylinder, frustum, local, pick, piece, screen, spaced, u
from land import broad, rock, tuft
from town import BEAM, CHALK, GOLD, RED, TILE, VERMILION, WOOD


def tunnel(where, heading, size=1):
    # A masonry horseshoe with a brass keystone, seen from the direction of approach.
    with piece("Tunnel mouth", where, heading, size):
        box((0, 0.13, 0.488), (1.96, 0.51, 1.187), "646971", 0.06)
        for side in [-1, 1]:
            box((side * 0.825, -0.045, 0.46), (0.427, 0.698, 1.046), "82818a", 0.026)
            for j in range(3):
                box((side * 0.8, -0.404, 0.197 + j * 0.316), (0.392, 0.075, 0.264), "aba596", 0.017)
            box((side * 1.083, 0.314, 0.333), (0.194, 1.34, 0.673), "787782", 0.038)
        cylinder((0, 0.085, 0.993), 0.993, 0.409, "74787e", 0.025, 32, rot=(pi / 2, 0, 0))
        box((0, -0.234, 0.564), (1.192, 0.024, 1.051), "141f2b")
        cylinder((0, -0.256, 1.035), 0.615, 0.029, "141f2b", n=28, rot=(pi / 2, 0, 0))
        for i in range(15):
            a = pi * (i + 0.5) / 15
            with local((0.803 * cos(a), -0.013, 0.979 + 0.803 * sin(a)), (0, -a, 0)):
                box((0, -0.11, 0), (0.373, 0.551, 0.164), "bdb5a0" if i % 2 else "a6988c", 0.018)
        box((0, -0.438, 1.809), (0.32, 0.082, 0.209), BEAM, 0.021)
        box((0, -0.491, 1.805), (0.218, 0.027, 0.101), "e5be65")
        for s in [-1, 1]:
            tuft((s * 0.996, -0.333, 0), 1.05, "528449")


def signal(pt, a, level=0):
    with local(pt, a):
        box((0, 0, 0.101), (0.246, 0.24, 0.202), "806651", 0.026)
        cylinder((0, 0, 0.684), 0.045, 1.305, "f9e8c0", n=9)
        for i in range(3):
            cylinder((0, 0, 0.291 + 0.21 * i), 0.046, 0.093, TILE, n=9)
        box((0, 0, 1.319), (0.259, 0.168, 0.646), "2c3a44", 0.062)
        for i in range(3):
            bulb = ["ff301f", "ffa923", "25c68e"][i] if i == level else "4d5159"
            cylinder(
                (0, -0.102, 1.49 - i * 0.178),
                0.065,
                0.072,
                "+" + bulb if i == level else bulb,
                n=12,
                rot=(pi / 2, 0, 0),
            )
            box((0, -0.153, 1.567 - i * 0.178), (0.192, 0.139, 0.03), TILE)


def station(at, angle, sz):
    with piece("Country stop", at, angle, sz):
        box((0, 0, 0.085), (2.172, 1.159, 0.17), "bca582", 0.034)
        box((0, -0.512, 0.177), (2.065, 0.063, 0.02), "ffce56")
        box((0, 0.37, 0.761), (1.821, 0.096, 1.156), CHALK, 0.02)
        for x in [-0.878, 0.878]:
            for y in [-0.313, 0.399]:
                box((x, y, 0.793), (0.096, 0.096, 1.298), BEAM, 0.015)
        box((-0.35, -0.023, 0.449), (0.983, 0.33, 0.11), "b9582f", 0.03)
        for x in [-0.738, 0.049]:
            box((x, -0.024, 0.29), (0.067, 0.251, 0.271), BEAM)
        box((-0.31, 0.298, 0.876), (0.993, 0.069, 0.429), "294c63", 0.012)
        box((-0.31, 0.251, 0.878), (0.875, 0.036, 0.294), "ffefc8")
        box((-0.31, 0.222, 0.803), (0.889, 0.034, 0.09), "2b805b")
        box((0.505, -0.027, 0.671), (0.426, 0.404, 1.03), VERMILION, 0.036)
        for j in range(2):
            box((0.505, -0.237, 0.91 + 0.124 * j), (0.362, 0.021, 0.105), "+ffe6a4")
            for i in range(3):
                box(
                    (0.405 + 0.096 * i, -0.255, 0.9 + 0.121 * j),
                    (0.052, 0.021, 0.065),
                    [RED, "3b6477", GOLD][i],
                )
        box((0.509, -0.24, 0.392), (0.319, 0.015, 0.077), TILE)
        box(
            (0, 0, 1.404),
            (2.341, 1.502, 0.15),
            "3a6566" if not k.SNOW else "c9dfee",
            0.035,
            (0.139, 0, 0),
        )
        box((0, -0.733, 1.32), (2.39, 0.072, 0.142), "5c8e86", 0.018)
        if k.SNOW:
            box((0, 0, 1.514), (2.375, 1.525, 0.119), "f9fffe", 0.05, (0.139, 0, 0))


def lantern(p, scale):
    with local(p, 0, scale):
        box((0, 0, 0.098), (0.46, 0.46, 0.197), "777574", 0.019)
        cylinder((0, 0, 0.45), 0.119, 0.553, "aba59b", 0.018, n=8)
        box((0, 0, 0.748), (0.443, 0.444, 0.109), "716864", 0.019)
        box((0, 0, 0.953), (0.277, 0.277, 0.318), "+ffb44d", 0.012)
        for s in [-1, 1]:
            for j in [-1, 1]:
                box((s * 0.154, j * 0.154, 0.961), (0.072, 0.072, 0.357), "63514a", 0.01)
        frustum((0, 0, 1.119), (0.579, 0.579), (0.176, 0.177), 0.224, "605b60", 0.024)
        ball((0, 0, 1.393), 0.093, "a39a84", 8)


def guy(p, angle, cap=False):
    with local(p, angle, 1):
        cloth = pick([RED, "375678", "3c7166", "f6a82d", "ec693a"])
        for s in [-1, 1]:
            box((0.073 * s, 0, 0.141), (0.091, 0.137, 0.272), "35485b", 0.029)
        cylinder((0, 0, 0.345), 0.156, 0.272, cloth, 0.034, n=12, r2=0.098)
        ball((0, 0, 0.59), 0.159, "f8c7a1", 12)
        ball((0, 0.039, 0.664), (0.178, 0.151, 0.131), ("f0cf73" if cap else "372a25"), 12)
        if cap:
            cylinder((0, 0, 0.63), 0.231, 0.048, "fff0b0", 0.01, n=12)


def local_features():
    collection("07 Stations")
    points = rail.chart_path()
    centers = (
        [(44, 42), (49, 50), (35, 46), (67, 58), (66, 32)]
        if not k.COMPACT
        else [(66, 52), (27, 49), (74, 61), (30, 54), (29, 58)]
    )
    offset = [19, -25, 27, -18, 15][k.ZONE]
    scale = 0.726 if k.COMPACT else 0.901
    s = siting.place(screen(*centers[k.ZONE]), 1.065 * scale, 0.76, "platform", 2.62)
    if s is not None:
        station(s, radians(offset), scale)
        with piece("Passengers", s, radians(offset), scale):
            guy((-0.48, -0.978, 0), 0.8, True)
            guy((-0.129, -0.945, 0), -0.63)
    with piece("Signals and fences"):
        for i, (pt, a) in enumerate(spaced(points, 1.52, 0.88)):
            nx = V((-sin(a), cos(a), 0))
            if i % 4 == 0:
                p = pt + nx * 0.641
                if siting.allowed(p, 0.099, 0.819, 0.015):
                    signal(p, -0.28 if i % 8 else 0.33, 2 if i % 8 else 0)
                    siting.reserve(p, 0.18)
            q = pt - nx * 0.602
            if not siting.allowed(q, 0.083, 0, 0.01) or i % 5 > 2:
                continue
            for delta in (-0.63, 0, 0.63):
                with local(q, a):
                    box((delta, 0, 0.191), (0.07, 0.077, 0.383), CHALK, 0.008)
            with local(q, a):
                box((0, 0, 0.277), (1.353, 0.068, 0.084), CHALK, 0.012)
                box((0, 0, 0.136), (1.334, 0.052, 0.056), "efe3c5", 0.009)
    with piece("Stone lanterns"):
        for i in range(11 if k.ZONE == 1 else 5):
            uv = [(u(13, 87), u(24, 78)), (u(16, 92), u(25, 87))][int(k.COMPACT)]
            p = siting.place(screen(*uv), 0.24, 0.757, "lantern", 0.67)
            if p is not None:
                lantern(p, u(0.41, 0.84))
    if k.ZONE == 0 and not k.COMPACT:
        tunnel(screen(77, 11.9), 0.81, 1.029)
    if k.ZONE == 3 and not k.COMPACT:
        tunnel(screen(93, 19), -0.86, 0.914)
    if k.ZONE == 2 and not k.COMPACT:
        tunnel(screen(43.51, 18), 0.60, 0.973)


def garden():
    collection("08 Countryside")
    choice = [
        ("green", "jade", "pink"),
        ("gold", "red", "red"),
        ("pine", "pine", "pine"),
        ("jade", "green", "pine"),
        ("jade", "pink", "jade"),
    ][k.ZONE]
    with piece("Garden groups"):
        n = 25 if k.COMPACT else 43
        for i in range(n):
            x, y = u(-1, 103), u(0, 96)
            sz = u(0.473, 0.98)
            if 25 < x < 76 and 30 < y < 70:
                sz *= 0.697
            p = siting.place(screen(x, y), 0.641 * sz, 1.45 * sz, "tree", 0.95)
            if p is None:
                continue
            broad(p, sz, pick(choice))
            for j in range(3):
                a = j * pi * 0.67
                q = p + V((0.503 * cos(a) * sz, 0.503 * sin(a) * sz, 0))
                if siting.dry(q):
                    tuft(q, sz, pick(["477a4a", "89ac3e", "507e46"]) if not k.SNOW else "dcecf3")
    with piece("Petals in the grass"):
        for i in range(90 if k.COMPACT else 176):
            pos = screen(u(0, 100), u(5, 101), 0.009)
            if not siting.allowed(pos, 0.065, 0.0, 0.17):
                continue
            if k.SNOW:
                if u(0, 1) < 0.5:
                    ball(pos, (u(0.11, 0.28), u(0.16, 0.24), 0.099), "f9feff", 9)
                else:
                    ball(pos, (u(0.063, 0.102), 0.21, 0.013), "dae9ef", 7)
            elif k.ZONE == 1:
                for _ in range(6):
                    q = pos + V((u(-0.28, 0.28), u(-0.25, 0.25), 0.011))
                    ball(
                        q,
                        (u(0.044, 0.092), u(0.029, 0.063), 0.017),
                        pick(["dc7332", "e59926", "fff0a9", "ec4d19"]),
                        7,
                    )
            else:
                col = pick(["729c46", "75a446", "80b154", "a8d555", "bee172"])
                for j in range(4):
                    a = -0.336 + j * 0.183
                    q = pos + V((a, u(-0.22, 0.22), 0.013))
                    box(q, (u(0.047, 0.175), u(0.039, 0.133), 0.018), col, rot=u(-0.5, 0.5))
    if k.ZONE == 1:
        for px, py in [(44, 19), (22, 68), (94, 47)] if not k.COMPACT else [(26, 84), (59, 19)]:
            with piece("Bamboo grove"):
                for i in range(36):
                    point = screen(px + u(-3.32, 3.32), py + u(-4.25, 4.25))
                    if not siting.allowed(point, 0.13, 1.49):
                        continue
                    h = u(1.17, 2.68)
                    with local(point):
                        cylinder((0, 0, h / 2), 0.041, h, "719342", n=7)
                        for j in range(4):
                            a = u(0, 2 * pi)
                            with local((0, 0, h * 0.73 + j * h * 0.084), a):
                                ball(
                                    (0.074, 0, 0),
                                    (0.218, 0.068, 0.086),
                                    pick(["537735", "9aa82d", "75943a"]),
                                    7,
                                    False,
                                    (0, -0.3, 0),
                                )
    if k.SNOW:
        with piece("Footprints"):
            for px, py, size in [(23, 67, 0.843), (69, 71, 0.64), (42, 86, 0.825), (80, 26, 0.805)]:
                p = siting.place(screen(px, py), size * 0.422, 1, "snowman", 2.7)
                if p is None:
                    continue
                with local(p, 0.42, size):
                    ball((0, 0, 0.395), 0.462, "f4fbff", 16)
                    ball((0, 0, 1), 0.333, "fafdff", 14)
                    cylinder((0, 0, 0.775), 0.353, 0.156, RED, 0.034, n=16)
                    for s in [-1, 1]:
                        ball((s * 0.133, -0.294, 1.014), 0.036, TILE, 8)
                        beam((s * 0.338, 0, 0.506), (s * 0.694, 0, 0.727), 0.058, WOOD)
                    cylinder((0, 0, 1.352), 0.251, 0.234, "df4230", 0.019, n=14, r2=0.20)
                    cylinder(
                        (0, -0.417, 0.931), 0.06, 0.226, "ef7c25", n=9, r2=0.006, rot=(pi / 2, 0, 0)
                    )
                    for dy in range(9):
                        ball(
                            (0.188 * (-1) ** dy, -0.49 - dy * 0.218, 0),
                            (0.086, 0.12, 0.02),
                            "bed6e8",
                            9,
                        )


def waves():
    collection("09 Banks")
    with piece("Ripples and breakers"):
        # Restrict surface highlights to open water and leave gaps for the ferries.
        for i in range(350 if k.COMPACT else 470):
            pos = screen(u(0, 100), u(0, 100), -0.606)
            if siting.dry(pos):
                continue
            light = (
                pick(["f5fbfc", "95e0dd", "adf4ea"])
                if not k.DUSK
                else pick(["fa9a53", "ffbb7f", "90b8bc"])
            )
            size = u(0.10, 0.58)
            with local(pos, u(-0.27, 0.24)):
                ball((0, 0, 0), (size, 0.043, 0.013), light, 9)
                if u(0, 1) < 0.47:
                    ball((0.21, -0.17, 0), (size * 0.41, 0.023, 0.014), light, 7)
        for path in siting.coasts:
            pts = [V((x, y, -0.458)) for x, y in path]
            for p, a in spaced(pts, 0.33):
                if abs(p.x) > k.W * 0.55 or abs(p.y) > k.H:
                    continue
                if u(0, 1) > 0.49:
                    continue
                off = V((0.46 * sin(a), -0.46 * cos(a), -0.019))
                if siting.dry(p + off):
                    off *= -1
                if not k.DUSK:
                    rock(p + off, u(0.083, 0.232))
