"""Fabric, props and hand poses below the chin of a Hiyori portrait."""

from math import pi

from cast_mesh import (
    BRASS,
    INK,
    PAPER,
    SKIN,
    front,
    mark,
    part,
    sakura,
    sweep,
    tilt,
    volume,
)
from kit import V, ball, box, cylinder, local

# The last row turns inwards at the clavicle. The bottom is rolled up like
# a netsuke, so the transparent outline works against either paper colour.
COAT = [
    (-1.548, 0.294, 0.211, -0.044),
    (-1.533, 0.539, 0.342, -0.036),
    (-1.487, 0.756, 0.414, -0.032),
    (-1.391, 0.892, 0.482, -0.027),
    (-1.221, 0.953, 0.527, -0.007),
    (-1.023, 0.945, 0.495, -0.004),
    (-0.838, 0.874, 0.449, 0.011),
    (-0.715, 0.737, 0.398, 0.026),
    (-0.592, 0.472, 0.338, 0.024),
    (-0.522, 0.33, 0.283, 0.016),
    (-0.494, 0.257, 0.242, 0.021),
]
CLOTH = {
    "rin": ("24777f", "34a4ac", "9ce0d9"),
    "tanaka": ("294461", "42638a", "83a5bd"),
    "chiyo": ("a2393d", "cf5544", "f9a984"),
}


def seam(coords, radii, color, depth=0.027):
    mark(COAT, coords, radii, color, depth)


def panel(coords, widths, color, depth=0.042):
    seam(coords, [(width, 0.054) for width in widths], color, depth)


def lining(body, who):
    with part(body, "Shoulders and collar"):
        volume(COAT, CLOTH[who][0])
        ball((0, 0, -0.54), (0.289, 0.265, 0.241), SKIN[who], 26)
        if who == "rin":
            # Folded hood
            ball((0, 0.21, -0.735), (0.864, 0.462, 0.306), CLOTH[who][1], 30)
        elif who == "chiyo":
            ball((0, 0.117, -0.614), (0.628, 0.439, 0.196), CLOTH[who][1], 26)
    if who == "rin":
        rain_jacket(body)
    elif who == "tanaka":
        jacket(body)
    else:
        inn_uniform(body)


def rain_jacket(body):
    body_col, lapel, thread = CLOTH["rin"]
    with part(body, "Waxed rain jacket • hood, drawcords and zipper"):
        panel(
            [(0, -0.64), (0, -0.789), (0, -1.03), (0, -1.201)],
            [0.324, 0.244, 0.129, 0.026],
            PAPER,
            0.029,
        )
        for s in [-1, 1]:
            panel(
                [(s * 0.509, -0.692), (s * 0.41, -0.706), (s * 0.229, -0.808), (s * 0.039, -1.036)],
                [0.071, 0.128, 0.112, 0.046],
                lapel,
                0.071,
            )
            seam(
                [(s * 0.461, -0.66), (s * 0.324, -0.667), (s * 0.159, -0.807), (s * 0.005, -1.02)],
                0.016,
                thread,
                0.122,
            )
            x = s * 0.303
            mark(
                COAT,
                [(x, -0.901), (x + s * 0.044, -1.142), (x + s * 0.018, -1.292)],
                0.018,
                thread,
                0.079,
            )
            y = front(COAT, x, -0.901)
            ball((x, y - 0.084, -0.901), (0.049, 0.044, 0.049), BRASS, 14)
            ball((x, y - 0.12, -0.901), 0.022, INK, 12)
            color = "ef9f3d"
            box((x + 0.019 * s, -0.638, -1.303), (0.053, 0.045, 0.105), color, 0.014)
        seam([(0, -1.012), (0, -1.191), (0, -1.359), (0, -1.505)], 0.027, "265165", 0.018)
        box((0, -0.617, -1.047), (0.094, 0.038, 0.133), BRASS, 0.013)
        box((0, -0.64, -1.081), (0.048, 0.012, 0.018), body_col, 0.004)
    with part(body, "Ochre pack • straps, fittings and canvas tabs"):
        for s in [-1, 1]:
            ball((s * 0.729, 0.23, -0.977), (0.362, 0.378, 0.514), "b75129", 22)
            x = s * 0.637
            sweep(
                [
                    (s * 0.716, 0.143, -0.737),
                    (s * 0.729, -0.205, -0.769),
                    (x, -0.441, -0.92),
                    (s * 0.594, -0.531, -1.192),
                    (s * 0.593, -0.476, -1.421),
                    (s * 0.644, -0.237, -1.472),
                ],
                [
                    (0.117, 0.067),
                    (0.121, 0.069),
                    (0.118, 0.059),
                    (0.109, 0.053),
                    (0.104, 0.054),
                    (0.093, 0.047),
                ],
                "ec8d29",
                n=16,
            )
            sweep(
                [
                    (s * 0.672, -0.407, -0.853),
                    (s * 0.63, -0.502, -0.958),
                    (s * 0.588, -0.578, -1.17),
                    (s * 0.594, -0.531, -1.396),
                ],
                [(0.079, 0.021)] * 4,
                "f8be4a",
            )
            with local((s * 0.619, -0.565, -1.067), tilt(2, -s * 9, s * 9)):
                box((0, 0, 0), (0.254, 0.088, 0.128), "6b4535", 0.021)
                box((0, -0.048, 0.012), (0.174, 0.044, 0.053), "fece57", 0.013)
            ball((s * 0.583, -0.554, -1.39), (0.048, 0.031, 0.051), "f6d986", 16)


def jacket(body):
    _, lapel, _ = CLOTH["tanaka"]
    with part(body, "Teacher • blue lapels, shirt and tie"):
        panel(
            [(0, -0.571), (0, -0.677), (0, -0.915), (0, -1.294)],
            [0.235, 0.368, 0.283, 0.041],
            PAPER,
            0.027,
        )
        for s in [-1, 1]:
            panel(
                [
                    (s * 0.528, -0.688),
                    (s * 0.47, -0.791),
                    (s * 0.355, -0.915),
                    (s * 0.286, -1.022),
                    (s * 0.123, -1.23),
                    (s * 0.045, -1.37),
                ],
                [0.031, 0.14, 0.113, 0.115, 0.059, 0.021],
                lapel,
                0.064,
            )
            seam(
                [
                    (s * 0.511, -0.751),
                    (s * 0.466, -0.822),
                    (s * 0.506, -0.89),
                    (s * 0.296, -1.115),
                    (s * 0.057, -1.345),
                ],
                0.011,
                "87aab6",
                0.122,
            )
            panel(
                [(s * 0.234, -0.569), (s * 0.215, -0.677), (s * 0.087, -0.814)],
                [0.059, 0.114, 0.071],
                "fff2d9",
                0.098,
            )
        panel(
            [(0, -0.722), (0, -0.819), (0, -0.931), (0, -1.157), (0, -1.271)],
            [0.109, 0.068, 0.086, 0.105, 0.038],
            "a03b2b",
            0.106,
        )
        box((0, -0.58, -0.809), (0.142, 0.087, 0.136), "ba4d32", 0.03, tilt(1, 45))
        seam([(-0.064, -1.032), (0.077, -0.962)], 0.015, "ebb34d", 0.155)
        seam([(-0.093, -1.182), (0.087, -1.096)], 0.016, "ebb34d", 0.155)
        seam([(0, -1.314), (0, -1.404), (0, -1.519)], 0.014, INK, 0.039)
        ball((0.024, -0.527, -1.397), (0.058, 0.034, 0.061), BRASS, 16)
        with local((0.567, -0.495, -1.137), tilt(0, -4, 21)):
            box((0, 0.005, -0.077), (0.326, 0.072, 0.238), lapel, 0.028)
            box((0, -0.032, 0.037), (0.34, 0.061, 0.052), "668ba0", 0.011)
            box((-0.04, 0.004, 0.088), (0.055, 0.054, 0.161), "a22c2f", 0.011)
            box((-0.04, -0.025, 0.093), (0.059, 0.034, 0.058), BRASS, 0.006)
            box((0.057, 0.007, 0.091), (0.06, 0.036, 0.139), PAPER, 0.011)


def inn_uniform(body):
    _, lapel, _ = CLOTH["chiyo"]
    with part(body, "Inn • overlapping kimono and broad obi"):
        panel(
            [(0, -0.617), (0, -0.754), (0, -1.107), (0, -1.266)],
            [0.269, 0.344, 0.18, 0.07],
            "244550",
            0.02,
        )
        for s in (-1, 1):
            path = [
                (s * 0.396, -0.597),
                (s * 0.316, -0.68),
                (s * 0.142, -0.861),
                (-s * 0.151, -1.092),
                (-s * 0.341, -1.291),
            ]
            depth = 0.086 if s < 0 else 0.154
            panel(path, [0.049, 0.129, 0.119, 0.107, 0.05], lapel, depth - 0.045)
            seam(
                [(x - s * 0.081, z + 0.022) for x, z in path],
                [(0.041, 0.043)] * 5,
                "fff3cf",
                depth - 0.003,
            )
            seam(path, 0.018, "f6b967", depth + 0.003)
        box((0, -0.506, -1.37), (1.061, 0.18, 0.278), "223d4e", 0.069)
        box((0, -0.541, -1.35), (1.02, 0.159, 0.121), "327d81", 0.051)
        box((0, -0.623, -1.361), (1.022, 0.045, 0.043), "ffc25d", 0.019)
        with local((0.015, -0.651, -1.359), tilt(0, -7)):
            for s in [-1, 1]:
                ball((s * 0.086, 0.03, 0), (0.092, 0.044, 0.054), BRASS, 16, rot=tilt(0, 22 * s))
            ball((0, 0, 0), 0.065, "ef633c", 16)
    with part(body, "Chiyo • scattered plum blossoms"):
        for s in [-1, 1]:
            for x, z, r in [
                (0.569, -0.89, 0.123),
                (0.68, -1.069, 0.069),
                (0.489, -1.111, 0.054),
                (0.54, -0.695, 0.043),
            ]:
                y = front(COAT, x, z)
                with local((s * x, y - 0.045, z), tilt(0, 27 * s, 27 * s)):
                    sakura((0, 0, 0), r, "fca989" if r < 0.1 else PAPER, rotation=x)
            for x, z, rot in [(0.676, -0.768, -57), (0.555, -1.048, 32)]:
                y = front(COAT, x, z)
                ball(
                    (s * x, y - 0.039, z),
                    (0.023, 0.019, 0.066),
                    "fcb968",
                    12,
                    rot=tilt(0, rot * s, 19 * s),
                )


def hand(at, skin, sign, style, rotation):
    """Local wrist at z=0. Fingers are posed in the palm's local frame."""
    with local(at, rotation):
        s = sign
        ball((0, 0, 0.093), (0.148, 0.106, 0.175), skin, 22)
        if style in ("grip", "fist", "up", "chin"):
            for j in range(4):
                x = s * (j - 1.5) * 0.076
                h = 0.185 - 0.033 * abs(j - 1.13)
                ball((x, -0.058, h), (0.052, 0.078, 0.102), skin, 14, rot=tilt(0, 4))
            if style == "up":
                ball(
                    (-s * 0.12, -0.062, 0.231),
                    (0.079, 0.079, 0.181),
                    skin,
                    18,
                    rot=tilt(0, -s * 23),
                )
            else:
                ball(
                    (-s * 0.064, -0.118, 0.133),
                    (0.122, 0.068, 0.061),
                    skin,
                    16,
                    rot=tilt(0, -s * 32),
                )
            return
        lengths = [0.15, 0.18, 0.168, 0.117]
        for j, length in enumerate(lengths):
            x = s * (j - 1.5) * 0.068
            sign1 = s * (j - 1.5)
            if style == "point" and j > 0:
                ball((x, -0.064, 0.17), (0.05, 0.071, 0.099), skin, 14)
                continue
            if style == "point":
                length = 0.237
            spread = 0.037 if style == "cup" else 0.009
            sweep(
                [
                    (x, 0, 0.153),
                    (x + 0.5 * spread * sign1, 0.008, 0.205 + length * 0.48),
                    (x + sign1 * spread, 0.018, 0.191 + length),
                ],
                [0.052, 0.043, 0.039],
                skin,
                n=10,
            )
            ball((x + sign1 * spread, 0.018, 0.191 + length), 0.039, skin, 12)
        ball((-s * 0.123, -0.047, 0.132), (0.064, 0.064, 0.124), skin, 16, rot=tilt(0, -s * 42))


# A pose gives each hand's task, wrist point and palm rotations (degrees).
GESTURES = {
    "cup": ((1.108, -0.413, -0.256), (4, 21, 8)),
    "grip": ((0.649, -0.629, -1.228), (5, -18, 15)),
    "fist": ((1.024, -0.526, -0.808), (8, -13, 14)),
    "up": ((0.929, -0.61, -0.947), (4, 12, 0)),
    "heart": ((0.339, -0.778, -1.033), (9, -65, 9)),
    "adjust": ((0.962, -0.951, -0.163), (13, -24, 1)),
    "mouth": ((0.227, -0.947, -0.503), (3, -23, 11)),
    "touch": ((1.117, -0.578, 0.003), (7, -18, 13)),
    "book": ((0.391, -0.887, -1.297), (4, 32, 6)),
    "towel": ((0.465, -0.797, -1.353), (-4, 25, 12)),
    "clasp": ((0.111, -0.746, -1.127), (3, -19, 57)),
    "chin": ((0.313, -0.932, -0.628), (9, -26, 17)),
}
POSE = {
    "rin": {
        "normal": ("grip", None),
        "listen": (None, "cup"),
        "happy": ("fist", "fist"),
        "worry": (None, "touch"),
        "relief": ("heart", None),
    },
    "tanaka": {
        "normal": ("book", None),
        "listen": (None, "adjust"),
        "happy": ("up", None),
        "worry": ("chin", None),
        "relief": (None, "heart"),
    },
    "chiyo": {
        "normal": (None, "towel"),
        "listen": (None, "cup"),
        "happy": ("clasp", "clasp"),
        "worry": ("mouth", None),
        "relief": (None, "heart"),
    },
}


def arms(body, who, mood):
    coat, trim, thread = CLOTH[who]
    for s, pose in zip([-1, 1], POSE[who][mood]):
        with part(body, "Right sleeve" if s < 0 else "Left sleeve"):
            if not pose:
                ball(
                    (s * 0.876, 0.038, -1.151),
                    (0.297, 0.337, 0.346),
                    coat,
                    22,
                    rot=tilt(0, -s * 15, 2),
                )
                continue
            anchor, angles = GESTURES[pose]
            wrist = V((s * anchor[0], *anchor[1:]))
            rot = tilt(angles[0], s * angles[1], s * angles[2])
            shoulder = V((s * 0.725, 0.027, -1.015))
            elbow = V((s * 0.934, -0.257, -1.193))
            if pose in ("adjust", "touch", "cup"):
                elbow = V((s * 1.103, -0.308, -1.054))
            elif pose in ("fist", "up", "chin"):
                elbow = V((s * 1.037, -0.315, -1.226))
            elif pose in ("book", "towel", "grip"):
                elbow = V((s * 0.919, -0.432, -1.216))
            elif pose == "clasp":
                elbow = V((s * 0.934, -0.432, -1.135))
            vector = (wrist - elbow).normalized()
            cuff = wrist - 0.049 * vector
            sweep(
                [shoulder, elbow, cuff],
                [0.234, 0.237, 0.175],
                coat,
                steps=6,
                n=20,
                normal=(0.224, 0.919, 0.85),
            )
            with local(cuff, vector.to_track_quat("Z", "Y").to_euler()):
                cylinder((0, 0, -0.015), 0.194, 0.145, trim, 0.027, n=20, r2=0.166)
                cylinder((0, 0, 0.042), 0.168, 0.033, thread, 0.009, n=20)
        with part(body, pose + " • hand"):
            hand(wrist, SKIN[who], s, "point" if pose in ("adjust", "touch") else pose, rot)
    if who == "tanaka" and mood == "normal":
        with part(body, "A worn travel journal", (-0.532, -0.674, -1.054), tilt(-12, -13, 11)):
            box((0, 0.045, 0), (0.594, 0.097, 0.696), PAPER, 0.034)
            box((0, -0.034, 0), (0.634, 0.078, 0.735), "276265", 0.027)
            box((-0.24, -0.068, 0), (0.061, 0.039, 0.721), "448e8b", 0.013)
            box((0.032, -0.083, 0.163), (0.392, 0.04, 0.182), PAPER, 0.012)
            cylinder(
                (0.031, -0.111, 0.158), 0.067, 0.022, "cc4d34", 0.005, n=20, rot=(pi / 2, 0, 0)
            )
    if who == "chiyo" and mood == "normal":
        with part(body, "Blue edge towels", (0.467, -0.552, -1.083), tilt(4, 8, -4)):
            for n in range(2):
                z = -0.088 + 0.162 * n
                box((0, 0.076 * n, z), (0.787, 0.379, 0.181), "ffe4c3" if not n else PAPER, 0.075)
                for x in [-0.212, -0.164]:
                    box((x, -0.182 + 0.076 * n, z), (0.024, 0.024, 0.142), "568d90", 0.008)
