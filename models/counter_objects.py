"""Toy objects for the Kyushu activities. Axis -Y faces front, Z points up."""

from math import cos, pi, sin

import kit as k
from cast_mesh import loop_rim, sweep, tilt
from kit import ball, beam, box, cylinder, local, loft

INK = "242036"
DARK = "2b2a43"
GOLD = "f6b345"
BRASS = "da9847"
BONE = "fff6d7"
RED = "da422b"
SKY = "7cd6d4"
NAVY = "264566"
TIDE = "2b8295"


def disc(x, z, r, depth, color, h=0.038, n=28):
    cylinder((x, -depth, z), r, h, color, n=n, rot=(pi / 2, 0, 0))


def card(x, z, w, h, depth, color, t=0.065, r=0.024, rot=0):
    box((x, -depth, z), (w, t, h), color, min(r, 0.335 * min(w, h, t)), tilt(0, rot))


def applique(points, depth, color, t=0.03, b=0):
    with local(rot=tilt(90)):
        k.poly(points, depth, depth + t, color, b)


def pen(coords, width, depth, color):
    path = [(x, -depth, z) for x, z in coords]
    sweep(path, width / 2, color, steps=5, n=8)
    for pt in [path[0], path[-1]]:
        ball(pt, width * 0.522, color, 9)


def tape(x, z, width, depth, turn=-9, color="f4c15d"):
    """A strip of woven washi with pinked ends."""
    with local((x, -depth, z), tilt(0, turn), width):
        edge = []
        for s in [1, -1]:
            edge += [(s * (0.5 - 0.033 * (i % 2)), s * (i / 7 - 0.5) * 0.315) for i in range(8)]
        applique(edge, 0, color, 0.022)
        for i in range(-2, 3):
            card(i * 0.184, 0, 0.033, 0.249, 0.031, "ffdf99", 0.011, 0, 13)


def cat_ear(s, light):
    outer = "fff2dc" if light else DARK
    with local((s * 0.646, 0.064, 0.594), tilt(4, 15 * s, 0)):
        for interior in (False, True):
            rings = []
            vals = (
                [
                    (-0.04, 0.461, 0.284, 0.006),
                    (0.136, 0.379, 0.251, 0.068),
                    (0.443, 0.243, 0.168, 0.148),
                    (0.736, 0.083, 0.079, 0.18),
                    (0.762, 0.034, 0.054, 0.182),
                ]
                if not interior
                else [
                    (0.104, 0.302, 0.085, 0.066),
                    (0.159, 0.269, 0.096, 0.084),
                    (0.482, 0.132, 0.053, 0.151),
                    (0.594, 0.026, 0.038, 0.169),
                ]
            )
            for z, w, h, dx in vals:
                y = -0.274 + z * 0.233 if interior else 0
                rings.append(
                    [
                        (s * dx + w * cos(k.TAU * i / 18), y + h * sin(k.TAU * i / 18), z)
                        for i in range(18)
                    ]
                )
            loft(rings, "ea847a" if interior else outer, smooth=True)
            if interior:
                ball((s * 0.061, -0.31, 0.189), (0.156, 0.042, 0.09), "f7b2a4", 12)


def cat_face(light):
    coat = "fff4d8" if light else "28243d"
    for s in [-1, 1]:
        cat_ear(s, light)
    ball((0, 0, 0.038), (1.123, 0.841, 0.906), coat, 36)
    ball((0, -0.044, -0.231), (1.169, 0.866, 0.691), coat, 32)
    if light:
        for s in [-1, 1]:
            ball(
                (s * 0.824, -0.593, 0.062),
                (0.338, 0.047, 0.085),
                "dcc7b1",
                16,
                rot=tilt(0, -s * 16, s * 37),
            )
            ball(
                (s * 0.866, -0.6, -0.143),
                (0.261, 0.044, 0.067),
                "dcc7b1",
                16,
                rot=tilt(0, -s * 19, s * 37),
            )
    for x in [-0.22, 0, 0.218]:
        ball(
            (x, -0.623, 0.629),
            (0.077, 0.076, 0.235),
            "cdae95" if light else "59526a",
            16,
            rot=tilt(-34, 24 * x, -6 * x),
        )
    for s in [-1, 1]:
        x = s * 0.461
        if light:
            pen(
                [(x - 0.181, 0.028), (x - 0.075, 0.132), (x + 0.078, 0.136), (x + 0.184, 0.038)],
                0.079,
                0.854,
                INK,
            )
            ball((x, -0.773, 0.367), (0.126, 0.025, 0.043), "ae8474", 16, rot=tilt(0, s * 16))
        else:
            ball(
                (x, -0.811, 0.069), (0.232, 0.105, 0.269), "ffbd42", 24, rot=tilt(0, s * 9, s * 18)
            )
            ball(
                (x, -0.908, 0.099), (0.158, 0.058, 0.208), "171427", 22, rot=tilt(0, s * 8, s * 13)
            )
            ball((x - 0.064, -0.963, 0.193), (0.053, 0.034, 0.067), "ffffff", 14)
            ball((x + 0.072, -0.955, 0.029), 0.025, "ffffda", 12)
        cheek = "eb9270" if light else "f29379"
        ball(
            (s * 0.612, -0.816, -0.264),
            (0.171, 0.046, 0.077),
            cheek,
            18,
            rot=tilt(0, -s * 14, s * 24),
        )
        for z, arc in [(-0.179, 0.087), (-0.321, -0.048), (-0.453, -0.233)]:
            pen(
                [(s * 0.867, z), (s * 1.059, z + 0.048 * arc), (s * 1.361, z + arc)],
                0.036,
                0.674,
                INK if light else "a09ab1",
            )
    # The light chin and pink tongue make the smile readable at a 52px chip size.
    ball((0, -0.91, -0.349), (0.19, 0.072, 0.177), "762941" if light else "151222", 22)
    ball((0.009, -0.958, -0.45), (0.111, 0.047, 0.085), "f67678", 18)
    muzzle = "fffae4" if light else "62556c"
    for s in [-1, 1]:
        ball((s * 0.124, -0.896, -0.239), (0.211, 0.122, 0.144), muzzle, 22, rot=tilt(0, -s * 8, 0))
    pen(
        [
            (-0.244, -0.279),
            (-0.164, -0.331),
            (-0.059, -0.306),
            (0, -0.248),
            (0.059, -0.306),
            (0.164, -0.331),
            (0.244, -0.279),
        ],
        0.035,
        1.012,
        INK,
    )
    ball((0, -1.033, -0.151), (0.139, 0.076, 0.088), "ca6561" if light else "f5948a", 18)
    ball((-0.038, -1.104, -0.14), (0.037, 0.012, 0.018), "ffeadd", 12)


def cat_body(light, photo=False):
    coat = "fff4d9" if light else "25243a"
    tip = "e6ceae" if light else "4b475e"
    if not photo:
        points = [
            (0.64, 0.164, -1.568),
            (1.241, 0.199, -1.457),
            (1.365, 0.279, -1.041),
            (1.194, 0.158, -0.744),
            (1.135, 0.145, -0.584),
        ]
        sweep(points, [0.176, 0.203, 0.187, 0.155, 0.154], coat, n=18)
        ball(points[-1], 0.162, tip, 18)
        for i in range(2):
            ball(
                (1.305 + i * 0.062, 0.207, -0.906 - 0.206 * i),
                (0.174, 0.171, 0.058),
                tip,
                16,
                rot=tilt(0, -32 + 29 * i),
            )
    ball((0, 0.093, -1.237), (0.882, 0.72, 0.856), coat, 28)
    ball((0, -0.451, -1.277), (0.502, 0.285, 0.641), "ffe8ce" if light else "5a5367", 24)
    ball((0, -0.016, -0.822), (0.821, 0.779, 0.168), "3d97a7" if light else "dc4436", 26)
    ball((0, -0.82, -0.94), 0.185, GOLD, 20)
    ball((-0.045, -0.969, -0.877), (0.064, 0.029, 0.053), BONE, 12)
    ball((0, -0.986, -0.994), 0.038, "733c31", 10)
    for s in [-1, 1]:
        if s == -1 and not light and not photo:
            with local((-0.892, -0.282, -1.327), tilt(5, -29, 0)):
                ball((0, 0, 0.13), (0.26, 0.292, 0.465), coat, 20)
                ball((0, -0.026, 0.422), (0.269, 0.179, 0.282), coat, 20)
                for x in [-0.135, 0, 0.135]:
                    ball((x, -0.174, 0.53 - 0.28 * abs(x)), (0.058, 0.022, 0.079), "e57673", 12)
                ball((0, -0.21, 0.371), (0.119, 0.041, 0.091), "ee948a", 14)
        else:
            ball((s * 0.553, -0.064, -1.65), (0.403, 0.55, 0.43), coat, 24)
            leg = 0.323 * s
            ball((leg, -0.489, -1.51), (0.211, 0.239, 0.491), coat, 24, rot=tilt(0, 6 * s))
            ball((leg, -0.611, -1.919), (0.246, 0.298, 0.194), "fce5c8" if light else "4d475f", 22)
            for dx in [-0.055, 0.055]:
                ball(
                    (leg + dx, -0.88, -1.956),
                    (0.014, 0.022, 0.064),
                    "bda88d" if light else "282237",
                    10,
                )


def cat(light, photo=False):
    with local(rot=tilt(-14, 0, -5 if light else 7)):
        cat_body(light, photo)
        with local((0, -0.053, 0.025), tilt(1, 7 if light else -6, -7 if light else 4)):
            cat_face(light)


def photograph(light):
    with local(rot=tilt(-20, -9 if light else 8, 4)):
        card(0, 0, 3.114, 3.36, 0, BONE, 0.163, 0.039)
        card(0, 0.15, 2.793, 2.674, 0.094, NAVY if light else TIDE, 0.059)
        card(0, 0.14, 2.687, 2.548, 0.131, "62a1b9" if light else "89c6bd", 0.046)
        # A genuine miniature portrait enclosed in the print even in an angled view.
        with local((-0.019, -0.22, 0.39), 0, (0.707, 0.223, 0.707)):
            cat(light, True)
        card(-0.504, -1.417, 1.426, 0.076, 0.102, "977860", 0.039)
        disc(1.054, -1.414, 0.113, 0.104, RED)
        tape(-0.786 if light else 0.639, 1.584, 1.165, 0.301, -14 if light else 9)


def umbrella():
    with local(rot=tilt(-7, 21, 0)):
        cylinder((0, 0, 0.243), 0.072, 3.887, "7c4332", n=14)
        sweep(
            [
                (0, 0, -1.565),
                (-0.042, 0, -1.831),
                (-0.287, 0, -2.02),
                (-0.591, 0, -1.935),
                (-0.708, 0, -1.674),
            ],
            [0.106, 0.111, 0.124, 0.115, 0.114],
            "674036",
            n=12,
        )
        ball((-0.708, 0, -1.674), 0.112, BRASS, 14)
        # Each of eight lacquered panels has a scalloped edge, raised rib and tip.
        for n in range(8):
            layers = []
            a = k.TAU * n / 8
            for z, r, scallop in [
                (0.559, 2.16, 0.159),
                (0.906, 1.946, 0.089),
                (1.394, 1.439, 0.044),
                (1.732, 0.719, 0),
                (1.889, 0.043, 0),
            ]:
                row = []
                for j in range(9):
                    t = a + 0.003 + j * (k.TAU / 8 - 0.006) / 8
                    row.append((r * cos(t), r * sin(t), z + scallop * sin(pi * j / 8)))
                for j in range(8, -1, -1):
                    t = a + 0.003 + j * (k.TAU / 8 - 0.006) / 8
                    row.append(
                        (
                            0.97 * r * cos(t),
                            0.97 * r * sin(t),
                            z + scallop * sin(pi * j / 8) - 0.053,
                        )
                    )
                layers.append(row)
            # Follow each panel with a rounded cane rib.
            loft(layers, "c62f27" if n % 2 else "ed5034", smooth=True)
            sweep(
                [
                    (r * cos(a), r * sin(a), z)
                    for r, z in [
                        (2.19, 0.562),
                        (1.961, 0.928),
                        (1.444, 1.41),
                        (0.727, 1.749),
                        (0.038, 1.897),
                    ]
                ],
                [0.029, 0.023, 0.022, 0.026, 0.018],
                "ffab56",
                n=8,
            )
            ball((2.168 * cos(a), 2.168 * sin(a), 0.561), 0.079, GOLD, 12)
        ball((0, 0, 1.893), (0.179, 0.179, 0.12), "c78c43", 18)


def envelope(red):
    with local(rot=tilt(-11, 7 if red else -9, -11 if red else 14)):
        color = "c93c30" if red else "306398"
        flap = "f06244" if red else "528fc3"
        line = "86232e" if red else "23436e"
        card(0, 0, 3.672, 2.592, 0, color, 0.266, 0.106)
        for s in [-1, 1]:
            beam((s * 1.724, -0.136, -1.158), (s * 0.32, -0.159, -0.047), 0.066, line, 0.018)
        applique(
            [
                (-1.712, 1.269),
                (-1.73, 0.81),
                (-0.23, -0.433),
                (0.202, -0.433),
                (1.73, 0.81),
                (1.712, 1.269),
            ],
            0.157,
            line,
            0.041,
        )
        applique(
            [
                (-1.711, 1.245),
                (-1.71, 0.935),
                (-0.149, -0.349),
                (0.121, -0.349),
                (1.71, 0.935),
                (1.711, 1.245),
            ],
            0.196,
            flap,
            0.035,
        )
        disc(0, -0.266, 0.419, 0.245, line, 0.097)
        disc(0, -0.216, 0.395, 0.331, GOLD, 0.106)
        loop_rim(0, -0.395, -0.216, 0.286, 0.286, 0.027, "aa5e23")
        if red:
            for i in range(5):
                a = k.TAU * i / 5
                ball(
                    (0.115 * sin(a), -0.395, -0.216 + 0.115 * cos(a)),
                    (0.059, 0.027, 0.099),
                    BONE,
                    14,
                    rot=tilt(0, i * 72),
                )
        else:
            applique(
                [(-0.206, -0.274), (0.206, -0.274), (0.131, -0.35), (-0.135, -0.35)], 0.397, BONE
            )
            applique([(-0.049, -0.037), (0.144, -0.227), (-0.049, -0.228)], 0.397, BONE)


def wave(x, z, w, depth, color=BONE):
    pen(
        [(x + w * (j / 8 - 0.5), z + 0.058 * sin(j * pi * 0.5)) for j in range(9)],
        0.069,
        depth,
        color,
    )


def liner(x, z, scale, depth):
    with local((x, -depth, z), 0, scale):
        applique(
            [(-1.066, -0.036), (1.126, -0.036), (0.831, -0.403), (-0.815, -0.403)], 0, NAVY, 0.071
        )
        applique([(-0.866, -0.31), (0.9, -0.31), (0.746, -0.451), (-0.736, -0.451)], 0.089, RED)
        card(0.074, 0.089, 1.326, 0.27, 0.068, BONE)
        card(-0.054, 0.376, 0.874, 0.298, 0.036, BONE)
        card(-0.237, 0.606, 0.236, 0.194, 0.011, RED)
        for i in range(4):
            disc((i - 1.5) * 0.29, 0.117, 0.079, 0.152, TIDE)
        card(0.048, 0.37, 0.406, 0.099, 0.096, TIDE)
        wave(-0.03, -0.586, 2.266, 0.104)


def ticket(kind):
    with local(rot=tilt(-17, -9 if kind != "museum" else 11, -4 if kind != "ship" else 6)):
        bg, accent = {
            "ship": ("74c5c8", "267d94"),
            "museum": ("f5bc69", "a35343"),
            "cinema": ("ce3d3d", "973239"),
        }[kind]
        card(0, 0, 4.01, 2.461, 0, accent, 0.194, 0.078)
        card(0, 0, 3.842, 2.298, 0.111, BONE, 0.074, 0.028)
        card(-0.442, 0.026, 2.864, 2.089, 0.154, bg)
        for j in range(6):
            card(1.073, (j - 2.5) * 0.356, 0.039, 0.184, 0.174, accent)
        for j in range(7):
            card(1.515, (j - 3) * 0.194, 0.45, 0.047 if j % 3 else 0.112, 0.172, NAVY)
        if kind == "ship":
            disc(0.42, 0.674, 0.26, 0.197, "f99835")
            liner(-0.432, -0.067, 1.146, 0.293)
        if kind == "museum":
            # Museum pediment on a miniature ochre ticket.
            for j in range(4):
                x = -0.44 + (j - 1.5) * 0.456
                card(x, -0.122, 0.203, 0.95, 0.241, "704254", 0.081)
                card(x, -0.114, 0.097, 0.826, 0.292, BONE, 0.037)
            card(-0.44, -0.637, 2.208, 0.152, 0.275, "714351")
            card(-0.44, -0.776, 2.337, 0.136, 0.231, "87514a")
            card(-0.44, 0.391, 2.009, 0.141, 0.231, "714351")
            applique([(-1.632, 0.409), (0.758, 0.409), (-0.439, 0.898)], 0.229, "734343", 0.08)
            disc(-0.44, 0.617, 0.112, 0.36, BONE)
        if kind == "cinema":
            for s in [-1, 1]:
                card(-0.44, 0.854 * s, 2.84, 0.38, 0.196, INK, 0.061)
                for j in range(7):
                    card(-0.44 + (j - 3) * 0.386, s * 0.846, 0.21, 0.154, 0.251, BONE)
            disc(-0.446, 0.019, 0.579, 0.196, BONE, 0.091)
            for j in range(5):
                a = j * k.TAU / 5
                disc(-0.446 + 0.331 * sin(a), 0.019 + 0.331 * cos(a), 0.137, 0.271, INK)
            disc(-0.446, 0.019, 0.075, 0.276, RED)


def islands():
    with local(rot=tilt(-17, -7, -6)):
        for i in range(3):
            x = (i - 1) * 1.147
            with local((x, 0, 0.105 if i == 1 else 0), tilt(0, 0, 12 if i % 2 else -12)):
                card(0, 0, 1.203, 2.784, 0, BONE, 0.101, 0.021)
                card(0, 0, 1.166, 2.439, 0.074, "75bfc6" if i != 1 else "67acbf", 0.044, 0.016)
        for x, z, w, h, ang in [
            (-0.882, -0.442, 0.783, 0.49, -19),
            (0.236, 0.126, 0.731, 0.348, 19),
            (0.91, 0.644, 0.665, 0.399, -35),
            (-1.225, 0.582, 0.206, 0.289, -12),
            (0.884, -0.91, 0.199, 0.14, 16),
        ]:
            ball((x, -0.251, z), (w, 0.06, h), "eacc81", 22, rot=tilt(0, ang))
            ball(
                (x - 0.041, -0.296, z + 0.043),
                (w * 0.88, 0.055, h * 0.81),
                "4a9a54",
                22,
                rot=tilt(0, ang),
            )
        for i in range(8):
            t = i / 7
            disc(
                -0.825 + 1.387 * t, -0.583 + 0.853 * t + 0.109 * sin(t * k.TAU), 0.059, 0.402, BONE
            )
        # Two brass anchors for an imaginary crossing.
        for x, z in [(-0.969, -0.558), (0.811, 0.301)]:
            disc(x, z, 0.155, 0.407, RED)
            disc(x, z, 0.069, 0.441, BONE)
        applique([(0.808, 0.386), (0.479, 0.944), (1.162, 0.944)], 0.479, "dc3d2e", 0.061)
        disc(0.812, 0.966, 0.355, 0.535, RED, 0.113)
        disc(0.812, 0.988, 0.158, 0.634, BONE)
        wave(-0.969, 1.029, 0.783, 0.408)


def railcar(bus=False):
    # Strongly different silhouettes, with a diamond pickup on the local train
    # and body-coloured wing mirrors anchored above the bus windscreen.
    with local(rot=tilt(-8, 0, -33 if bus else 32)):
        color = "e1772e" if bus else "338688"
        roof = "e9a42c" if bus else "438082"
        box((0, 0, 1.281), (2.19, 3.629, 1.867), color, 0.179)
        box((0, 0, 1.676), (2.225, 3.692, 1.365), BONE, 0.152)
        box((0, 0, 2.361), (2.188, 3.623, 0.218), roof, 0.1)
        box((0, 0, 1.021), (2.208, 3.664, 0.143), GOLD if bus else "cd4038", 0.049)
        for s in [-1, 1]:
            for j in range(3):
                box((1.107 * s, -1.126 + j * 1.135, 1.676), (0.069, 0.986, 0.779), NAVY, 0.027)
                box((1.133 * s, -1.126 + j * 1.135, 1.802), (0.035, 0.87, 0.309), "5689a9", 0.009)
            for y in [-1.115, 1.113]:
                r = 0.441 if bus else 0.364
                cylinder((s * 0.983, y, 0.402), r, 0.284, INK, 0.043, n=24, rot=(0, pi / 2, 0))
                cylinder(
                    (s * 1.131, y, 0.402),
                    r * 0.516,
                    0.064,
                    "b5c6c4",
                    0.02,
                    n=20,
                    rot=(0, pi / 2, 0),
                )
                cylinder(
                    (s * 1.181, y, 0.402),
                    r * 0.231,
                    0.048,
                    "425365",
                    0.01,
                    n=20,
                    rot=(0, pi / 2, 0),
                )
            disc(0.748 * s, 0.751, 0.203, 1.818, INK, 0.109)
            disc(0.748 * s, 0.758, 0.15, 1.903, "ffdd79", 0.09)
            disc(0.737 * s, 0.786, 0.104, 1.966, BONE, 0.033)
        if bus:
            card(0, 1.61, 1.897, 0.824, 1.87, NAVY, 0.097, 0.044)
            card(0, 1.734, 1.795, 0.458, 1.929, "598cac")
            card(0, 1.61, 0.043, 0.778, 1.968, INK)
            card(0, 2.166, 0.981, 0.291, 1.865, INK)
            card(0, 2.166, 0.628, 0.081, 1.913, GOLD)
            box((0, -1.821, 0.417), (2.042, 0.221, 0.176), "3c485f", 0.038)
            box((0, -1.948, 0.462), (0.561, 0.079, 0.224), GOLD, 0.028)
            for s in [-1, 1]:
                beam((s * 0.993, -1.736, 2.095), (s * 1.367, -1.944, 2.12), 0.091, INK, 0.023)
                beam((s * 1.37, -1.942, 2.143), (s * 1.363, -1.968, 1.758), 0.084, INK, 0.016)
                card(s * 1.353, 1.671, 0.279, 0.376, 1.996, color, 0.139, 0.06)
            for z in [0.581, 0.734, 0.86]:
                card(0, z, 0.841, 0.048, 1.907, INK)
            box((0, 0.397, 2.512), (1.543, 1.286, 0.207), BONE, 0.065)
        else:
            for s in [-1, 1]:
                card(0.536 * s, 1.664, 0.837, 0.854, 1.873, NAVY, 0.103, 0.042)
                card(0.536 * s, 1.812, 0.73, 0.426, 1.935, "497b9d")
                card(0.627 * s, 1.827, 0.117, 0.341, 1.971, SKY, 0.031, 0.008, 26)
                box((s * 0.616, 0, 0.103), (0.151, 4.513, 0.167), "3b3852", 0.032)
            card(0, 2.197, 0.955, 0.201, 1.9, RED)
            card(0, 2.197, 0.638, 0.054, 1.949, BONE)
            card(0, 0.523, 0.711, 0.263, 1.822, "3a4859", 0.124, 0.04)
            for i in range(7):
                box((0, -2.134 + i * 0.697, 0.021), (1.91, 0.225, 0.119), "854232", 0.024)
            box((0, 0.133, 2.511), (1.687, 1.36, 0.193), "6d7784", 0.061)
            for x in [-0.646, 0.646]:
                for j in [-1, 1]:
                    cylinder((x, 0.119 + j * 0.48, 2.682), 0.112, 0.237, NAVY, 0.021, n=12)
            for j in [-1, 1]:
                y = 0.119 + j * 0.413
                for x in [-0.784, 0.784]:
                    beam((x, y, 3.102), (0, y, 2.767), 0.093, INK, 0.017)
                    beam((x, y, 3.102), (0, y, 3.531), 0.093, INK, 0.017)
                beam((-1.034, y, 3.531), (1.034, y, 3.531), 0.073, INK, 0.014)


def bento():
    with local(rot=tilt(37, -8, 2)):
        box((0, 0, 0), (3.812, 3.02, 0.719), "592930", 0.235)
        box((0, 0, 0.238), (3.876, 3.076, 0.26), RED, 0.122)
        box((0, 0, 0.371), (3.668, 2.813, 0.226), "78362b", 0.095)
        box((0.174, 0, 0.498), (0.109, 2.621, 0.186), "c84e32", 0.04)
        box((-0.779, 0, 0.517), (1.563, 2.447, 0.455), "fff2d3", 0.184)
        for j in range(5):
            for i in range(3):
                ball(
                    (-1.336 + 0.531 * i, -0.932 + 0.453 * j, 0.629), (0.32, 0.302, 0.181), BONE, 14
                )
        for i in range(31):
            ball(
                (k.u(-1.39, -0.169), k.u(-1.024, 1.039), 0.809),
                (0.032, 0.098, 0.02),
                "fff8de",
                10,
                rot=k.u(-1.391, 1.224),
            )
        ball((-0.836, 0.134, 0.879), (0.379, 0.381, 0.264), "d4352d", 24)
        ball((-0.956, 0.187, 1.092), (0.106, 0.068, 0.044), "f99d89", 12)
        for j in range(2):
            with local((0.554 + 0.566 * j, 0.731, 0.774), -0.173):
                box((0, 0, 0), (0.528, 0.846, 0.534), "f5a82e", 0.123)
                for i in range(2):
                    box((0, -0.139 + 0.344 * i, 0.256), (0.494, 0.125, 0.061), "ffce58", 0.023)
        for p in [(0.522, 0.47, 0.644), (1.472, 0.461, 0.785), (0.528, -0.889, 0.604)]:
            with local(p):
                for j in range(4):
                    a = k.TAU * j / 4
                    ball(
                        (0.132 * cos(a), 0.111 * sin(a), 0.111),
                        (0.224, 0.289, 0.212),
                        "6da13f" if j % 2 else "3d8a47",
                        13,
                    )
        with local((0.953, -0.115, 0.857), 0.258):
            box((0, 0, 0), (1.284, 0.566, 0.342), "f56e4b", 0.116)
            for i in range(4):
                box((-0.439 + 0.295 * i, 0, 0.176), (0.071, 0.408, 0.027), "ffde93", 0.009, 0.41)
        for j in range(2):
            ball((0.933 + 0.412 * j, -0.891, 0.724), (0.211, 0.279, 0.211), "b73d2c", 18)
            ball((0.923 + 0.412 * j, -0.842, 0.91), (0.065, 0.069, 0.046), "f99966", 12)


def stamp():
    with local(rot=tilt(-17, 8, 4)):
        card(0, 0, 2.617, 3.082, 0, BONE, 0.162, 0.044)
        for s in [-1, 1]:
            for i in range(10):
                disc(s * 1.291, (i - 4.5) * 0.313, 0.109, 0, BONE, 0.159, n=12)
            for i in range(9):
                disc((i - 4) * 0.299, s * 1.531, 0.105, 0, BONE, 0.158, n=12)
        card(0, 0, 2.293, 2.773, 0.106, "4e819e")
        card(0, 0, 2.095, 2.542, 0.15, "61b9c6")
        disc(0.413, 0.642, 0.404, 0.201, "ffbd6b")
        applique(
            [
                (-1.02, -0.387),
                (-0.428, -0.096),
                (0.761, -0.49),
                (1.018, -0.214),
                (1.018, -1.203),
                (-1.02, -1.203),
            ],
            0.209,
            "296382",
        )
        for i in range(2):
            wave(0.03, -0.794 - i * 0.259, 1.598, 0.297, BONE)
        # A broad, folding gull in white enamel.
        applique(
            [
                (-0.936, 0.582),
                (-0.326, 0.43),
                (0, 0.13),
                (0.278, 0.387),
                (0.946, 0.478),
                (0.48, 0.086),
                (0.21, 0.016),
                (0.03, -0.348),
                (-0.333, -0.014),
            ],
            0.292,
            BONE,
            0.069,
        )
        disc(-0.72, 0.924, 0.192, 0.281, BONE)


def letter():
    with local(rot=tilt(-12, -7, 3)):
        card(0.001, 0.019, 2.8, 3.393, 0.016, "ae7745", 0.156, 0.048)
        card(-0.011, 0.036, 2.737, 3.354, 0.086, BONE, 0.073, 0.027)
        for j, w in enumerate([1.136, 1.847, 1.432, 1.834, 1.046]):
            card(-1.017 + w / 2, 1.249 - 0.349 * j, w, 0.122, 0.149, "6e4741")
        applique([(0.522, -1.647), (1.36, -1.647), (1.36, -0.849)], 0.142, "edc48b")
        applique([(0.534, -0.893), (0.537, -1.665), (1.352, -0.868)], 0.205, "ffe2a3")
        pen(
            [(-0.904, -1.234), (-0.593, -0.767), (-0.208, -0.612), (0.243, -0.694)],
            0.05,
            0.261,
            "568057",
        )
        for x, z, ang in [(-0.331, -0.851, -47), (-0.731, -0.651, -39), (-0.071, -0.45, 62)]:
            ball((x, -0.263, z), (0.142, 0.072, 0.311), "63a45e", 16, rot=tilt(0, ang))
        disc(0.362, -0.763, 0.143, 0.308, RED)
        tape(0.439, 1.618, 1.261, 0.224, 12)


def postcard():
    with local(rot=tilt(-13, -9, -7)):
        card(0, 0, 3.845, 2.71, 0, "dba266", 0.126, 0.043)
        card(0, 0, 3.744, 2.613, 0.064, BONE, 0.075, 0.024)
        for s in (-1, 1):
            for j in range(11):
                card(
                    (j - 5) * 0.318,
                    1.171 * s,
                    0.17,
                    0.138,
                    0.132,
                    RED if j % 2 else "437a9d",
                    0.021,
                    0.006,
                    31,
                )
            for j in range(6):
                card(
                    1.713 * s,
                    (j - 2.5) * 0.368,
                    0.129,
                    0.196,
                    0.132,
                    RED if j % 2 else "437a9d",
                    0.021,
                    0.006,
                    7,
                )
        card(0, 0, 0.045, 1.731, 0.129, "b59677")
        for j in range(3):
            card(0.867, -0.142 - 0.285 * j, 1.173, 0.063, 0.133, "9a7964")
        card(1.227, 0.602, 0.609, 0.686, 0.136, TIDE)
        disc(1.222, 0.637, 0.176, 0.209, "ffca53")
        loop_rim(0.825, 0.482, 0.455, 0.335, 0.323, 0.039, INK)
        for i in range(2):
            wave(0.363, 0.523 - 0.115 * i, 0.676, 0.459, INK)
        for j, w in enumerate([1.221, 1.04, 0.708]):
            card(-1.397 + w / 2, 0.671 - 0.236 * j, w, 0.077, 0.133, TIDE)
        applique(
            [(-1.527, -0.288), (-0.547, -0.379), (-0.194, -0.188), (-0.734, -0.872)], 0.144, RED
        )
        applique([(-0.946, -0.512), (-0.211, -0.209), (-1.207, -0.779)], 0.198, "8a3741")


def seaside():
    with local(rot=tilt(-14, 7, -6)):
        card(0, 0, 3.92, 3.274, 0, "713928", 0.213, 0.063)
        card(0, 0, 3.712, 3.085, 0.113, BRASS, 0.062, 0.029)
        card(0, 0, 3.412, 2.817, 0.168, "70c3cb")
        card(0, -0.493, 3.377, 1.728, 0.211, "317e9f")
        disc(0.981, 0.901, 0.347, 0.239, "ffc656")
        applique(
            [
                (-1.684, 0.341),
                (-0.802, 0.479),
                (-0.682, 0.335),
                (-1.015, 0.058),
                (-0.748, -0.316),
                (0.293, -0.513),
                (1.096, -0.801),
                (1.678, -0.824),
                (1.678, -1.351),
                (-1.684, -1.349),
            ],
            0.284,
            "f2cd7a",
        )
        pen(
            [
                (-0.761, 0.211),
                (-0.823, -0.188),
                (-0.492, -0.454),
                (0.246, -0.534),
                (1.014, -0.845),
                (1.487, -0.904),
            ],
            0.065,
            0.336,
            "f9f6dd",
        )
        for x, z, a in [(-1.182, -0.117, -21), (-0.942, -0.803, -65), (-0.358, -1.017, -82)]:
            with local((x, -0.367, z), tilt(0, a + 158, 0)):
                ball((0, 0, -0.084), (0.098, 0.036, 0.176), "835539", 18)
                ball((0, 0, 0.116), (0.157, 0.047, 0.193), "8b603e", 18)
                for j in [-1, 0, 1]:
                    ball((j * 0.107, 0, 0.368 - 0.044 * abs(j)), 0.051, "8a5038", 12)
        # One white sail and a waterside hill identify the scene from a distance.
        applique([(0.192, 0.14), (1.097, 0.144), (0.958, -0.056), (0.327, -0.069)], 0.268, RED)
        applique([(0.533, 0.999), (0.566, 0.191), (0.051, 0.207)], 0.314, BONE)
        applique([(0.603, 0.737), (0.606, 0.192), (1.091, 0.185)], 0.329, BONE)
        for x, z in [(-0.711, 0.881), (-0.152, 0.668)]:
            pen(
                [
                    (x - 0.211, z + 0.058),
                    (x - 0.097, z + 0.06),
                    (x, z - 0.041),
                    (x + 0.114, z + 0.047),
                    (x + 0.184, z + 0.05),
                ],
                0.046,
                0.287,
                BONE,
            )


def sun():
    with local(rot=tilt(-18, 4, 0)):
        for j in range(12):
            with local(rot=tilt(0, 30 * j)):
                z = 1.911 if j % 2 else 2.061
                applique(
                    [(-0.253, 1.275), (0, z), (0.261, 1.275)],
                    0.065,
                    "ee8424" if j % 2 else "ffb432",
                    0.119,
                    0.034,
                )
        ball((0, 0, 0), (1.191, 0.312, 1.191), "e7611e", 32)
        ball((0, -0.137, 0.059), (1.121, 0.407, 1.097), "ffac19", 32)
        ball((-0.039, -0.317, 0.133), (0.976, 0.272, 0.932), "ffcf38", 32)
        pen(
            [(-0.728, 0.199), (-0.557, 0.506), (-0.293, 0.689), (0.028, 0.748)],
            0.091,
            0.626,
            "fff4a1",
        )
        disc(0.431, 0.631, 0.075, 0.642, "fff5bd")


def cloud():
    with local(rot=tilt(-13, 0, 0)):
        for x, z, w, h, color in [
            (0, 0.711, 0.962, 0.986, "526c9d"),
            (-0.996, 0.318, 0.795, 0.726, "5e729a"),
            (0.942, 0.421, 0.764, 0.653, "466890"),
            (0.112, 0.166, 1.423, 0.648, "6882aa"),
        ]:
            ball((x, 0.153 * z, z), (w, 0.602, h), color, 26)
        for x in [-0.873, 0, 0.882]:
            h = 0.639 if not x else 0.503
            z = -1.056 if not x else -0.866
            with local((x, 0, z), tilt(-3, 14, 0)):
                layers = []
                for height, r in [
                    (-h, 0.066),
                    (-h * 0.85, 0.201),
                    (-h * 0.61, 0.282),
                    (-h * 0.22, 0.291),
                    (h * 0.31, 0.175),
                    (h * 0.82, 0.056),
                    (h, 0.019),
                ]:
                    layers.append(
                        [
                            (r * cos(i * k.TAU / 16), r * sin(i * k.TAU / 16), height)
                            for i in range(16)
                        ]
                    )
                loft(layers, "3189ca", smooth=True)
                ball((-0.096, -0.24, -0.086), (0.072, 0.057, 0.144), "a4e3ea", 12)


def frost():
    with local(rot=tilt(-19, 1, -1)):
        for j in range(6):
            with local(rot=tilt(0, 60 * j)):
                for depth, width, tint in [(0, 0.246, "256b96"), (0.11, 0.151, "a5ecf8")]:
                    beam((0, -depth, 0.245), (0, -depth, 1.873), width, tint, width * 0.26)
                    for s in [-1, 1]:
                        for length, z in [(0.391, 0.92), (0.293, 1.334)]:
                            beam(
                                (0, -depth - 0.022, z),
                                (s * length, -depth - 0.022, z + length * 0.724),
                                width * 0.81,
                                tint,
                                width * 0.137,
                            )
                ball((0, -0.092, 1.869), 0.127, "4aa4c6", 14)
                ball((0, -0.181, 1.869), 0.073, BONE, 12)
        disc(0, 0, 0.681, 0.187, "2f78a4", 0.167, n=6)
        disc(0, 0, 0.541, 0.289, "8fd9eb", 0.128, n=6)
        disc(0, 0, 0.326, 0.377, "fff5d9", 0.14, n=6)


def tea():
    with local(rot=tilt(4, -2, -19)):
        cylinder((0, 0, -0.982), 1.611, 0.185, "703829", 0.042, n=44, r2=1.689)
        cylinder((0, 0, -0.871), 1.626, 0.064, "aa4636", 0.024, n=44)
        cylinder((0, 0, -0.805), 1.304, 0.106, "712e34", 0.028, n=44)
        cylinder((0, 0, -0.686), 0.687, 0.241, "f8dec0", 0.047, n=36)
        cylinder((0, 0, -0.03), 0.713, 1.352, "fff6dd", 0.076, n=40, r2=1.063)
        cylinder((0, 0, 0.63), 1.067, 0.11, "244c81", 0.034, n=40, r2=1.088)
        cylinder((0, 0, 0.686), 1.019, 0.037, "fce7be", 0.012, n=40)
        cylinder((0, 0, 0.721), 0.941, 0.039, "788735", 0.008, n=40)
        for i in range(5):
            x, z = k.u(-0.617, 0.632), k.u(-0.442, 0.47)
            ball((x, z, 0.748), (0.082, 0.039, 0.023), "bec34f", 11)
        for i in range(17):
            a = k.TAU * i / 17
            with local((0.925 * sin(a), -0.925 * cos(a), 0.127), a):
                ball((0, -0.036, 0.029), (0.083, 0.045, 0.237), TIDE, 16, rot=tilt(14))
                ball((0, -0.113, 0.282), 0.069, NAVY, 12)
        cylinder((0, 0, -0.375), 0.815, 0.078, "184979", 0.023, n=34, r2=0.841)
        for s in [-1, 1]:
            sweep(
                [
                    (s * 0.286, 0.059, 0.951),
                    (s * 0.277 + 0.119, 0.059, 1.214),
                    (s * 0.277 - 0.069, 0.061, 1.557),
                    (s * 0.269 + 0.094, 0.044, 1.881),
                ],
                [0.023, 0.061, 0.072, 0.012],
                "9eb4b5",
            )


def bridge():
    with local(rot=tilt(-14, 0, 3)):
        # The curved bridge sits against an enamel sky, so its lamps remain
        # luminous on the light journal page.
        ball((0, 0.348, 0.051), (1.736, 0.321, 1.458), "263777", 42)
        disc(0.691, 0.986, 0.261, 0.086, "ffeb98")
        for x, z in [(-0.873, 0.902), (-1.384, 0.58), (-0.153, 1.201), (1.146, 0.574)]:
            disc(x, z, 0.053, 0.076, BONE)
        for i in range(3):
            x = i * 1.151 - 1.151
            wave(x, -0.786, 0.921, 0.307, SKY)
        wave(0.076, -1.123, 1.454, 0.254, "73a39f")

        def elevation(x):
            return -0.052 - 0.468 * (x / 2.145) ** 2

        for s in [-1, 1]:
            x = s * 1.647
            card(x, -0.831, 0.301, 0.934, 0.11, "795447", 0.445)
            card(x, -1.204, 0.512, 0.243, 0.143, "a16a46", 0.503)
            card(x, -0.963, 0.323, 0.139, 0.181, BRASS, 0.471)
        for z, r, color in [
            (-0.206, 0.095, "6c2e35"),
            (-0.086, 0.146, "d54a34"),
            (0.433, 0.056, "de4a37"),
            (0.493, 0.031, "ff8a3e"),
        ]:
            sweep(
                [
                    (x, -0.201, z + elevation(x))
                    for x in [-2.03, -1.519, -0.661, 0, 0.661, 1.519, 2.03]
                ],
                r,
                color,
            )
        for j in range(9):
            x = (j - 4) * 0.467
            z = elevation(x)
            card(x, z + 0.187, 0.078, 0.496, 0.158, RED, 0.139)
            if j % 2 == 0:
                card(x, z + 0.379, 0.127, 0.882, 0.132, "9b3927", 0.168)
                card(x, z + 0.874, 0.306, 0.348, 0.142, "ffcb55", 0.202)
                card(x, z + 0.855, 0.187, 0.267, 0.241, "ffefac", 0.073)
                card(x, z + 1.081, 0.386, 0.103, 0.159, "d54832", 0.207)
                disc(x, z + 1.168, 0.056, 0.25, BRASS)


def clock():
    with local(rot=tilt(-20, 0, 0)):
        card(0, 1.797, 2.896, 0.231, 0.079, "573938", 0.241)
        for s in [-1, 1]:
            card(s * 0.607, 1.382, 0.193, 0.766, 0.062, "5b3a39", 0.206)
            card(s * 0.607, 1.61, 0.222, 0.124, 0.101, BRASS, 0.217)
        disc(0, -0.221, 1.521, 0, "235461", 0.38, n=48)
        disc(0, -0.221, 1.391, 0.212, "b37b45", 0.146, n=48)
        disc(0, -0.221, 1.266, 0.302, "fff6d7", 0.072, n=48)
        for i in range(12):
            a = k.TAU * i / 12
            scale = 1.314 if i % 3 == 0 else 1
            card(
                1.051 * sin(a),
                -0.221 + 1.051 * cos(a),
                0.084 * scale,
                0.211 * scale,
                0.354,
                NAVY,
                0.075,
                0.019,
                i * 30,
            )
        # The meeting time at the end of the second chapter.
        card(0, 0.213, 0.128, 0.879, 0.391, INK, 0.097)
        card(0, -0.57, 0.185, 0.647, 0.417, NAVY, 0.103)
        disc(0, -0.221, 0.174, 0.508, RED, 0.09)


def build(n):
    if n == 0:
        ticket("ship")
    elif n == 1:
        islands()
    elif n in (2, 3):
        envelope(n == 2)
    elif n == 4:
        umbrella()
    elif n in (5, 6):
        cat(n == 6)
    elif n in (7, 8):
        photograph(n == 8)
    elif n in (9, 10):
        railcar(n == 10)
    elif n == 11:
        bento()
    elif n == 12:
        postcard()
    elif n == 13:
        stamp()
    elif n == 14:
        letter()
    elif n == 15:
        ticket("museum")
    elif n == 16:
        ticket("cinema")
    elif n == 17:
        seaside()
    elif n == 18:
        sun()
    elif n == 19:
        cloud()
    elif n == 20:
        frost()
    elif n == 21:
        tea()
    elif n == 22:
        bridge()
    elif n == 23:
        clock()
    else:
        raise ValueError(n)
