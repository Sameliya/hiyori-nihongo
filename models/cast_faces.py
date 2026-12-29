"""The portrait heads. Mouth, brows, iris, lids, fringe and eyewear are separate solids."""

from math import cos, sin, sqrt

import kit as k
from cast_mesh import (
    BRASS,
    HAIR,
    INK,
    PAPER,
    SKIN,
    bean,
    front,
    loop_rim,
    mark,
    part,
    sakura,
    sweep,
    tilt,
    volume,
)
from kit import ball, local, loft
from mathutils.bvhtree import BVHTree

# cheek contours, mouth height and centre-to-eye distance
FACES = {
    "rin": (
        [
            (-0.838, 0.157, 0.159, -0.145),
            (-0.805, 0.306, 0.282, -0.143),
            (-0.705, 0.524, 0.488, -0.098),
            (-0.55, 0.736, 0.602, -0.078),
            (-0.4, 0.862, 0.697, -0.051),
            (-0.246, 0.929, 0.749, -0.032),
            (-0.062, 0.94, 0.772, -0.014),
            (0.182, 0.932, 0.809, 0.011),
            (0.444, 0.901, 0.815, 0.051),
            (0.633, 0.786, 0.738, 0.073),
            (0.789, 0.637, 0.61, 0.073),
            (0.964, 0.305, 0.306, 0.075),
            (1.003, 0.057, 0.06, 0.075),
        ],
        -0.467,
        0.374,
    ),
    "tanaka": (
        [
            (-0.931, 0.211, 0.182, -0.154),
            (-0.879, 0.387, 0.345, -0.127),
            (-0.731, 0.651, 0.526, -0.098),
            (-0.547, 0.807, 0.632, -0.074),
            (-0.38, 0.882, 0.695, -0.056),
            (-0.148, 0.932, 0.753, -0.041),
            (0.077, 0.938, 0.791, -0.005),
            (0.302, 0.933, 0.784, 0.013),
            (0.514, 0.873, 0.761, 0.052),
            (0.677, 0.739, 0.698, 0.098),
            (0.89, 0.432, 0.5, 0.08),
            (0.979, 0.073, 0.072, 0.08),
        ],
        -0.535,
        0.39,
    ),
    "chiyo": (
        [
            (-0.861, 0.135, 0.172, -0.156),
            (-0.807, 0.342, 0.334, -0.13),
            (-0.68, 0.589, 0.515, -0.096),
            (-0.487, 0.802, 0.682, -0.063),
            (-0.331, 0.925, 0.748, -0.037),
            (-0.169, 0.96, 0.779, -0.024),
            (0.053, 0.958, 0.804, 0.014),
            (0.282, 0.943, 0.794, 0.031),
            (0.462, 0.907, 0.772, 0.055),
            (0.658, 0.768, 0.696, 0.082),
            (0.817, 0.619, 0.546, 0.101),
            (0.961, 0.301, 0.264, 0.1),
            (1.013, 0.064, 0.059, 0.1),
        ],
        -0.495,
        0.377,
    ),
}


def face_mass(head, who):
    spec = FACES[who][0]
    with part(head, "Cheeks and jaw"):
        volume(spec, SKIN[who], 56)
        for s in [-1, 1]:
            with local((s * 0.934, -0.042, -0.169), tilt(0, s * 13, s * 39)):
                ball((0, 0, 0), (0.183, 0.132, 0.235), SKIN[who], 24)
                ball((0, -0.116, 0.004), (0.095, 0.033, 0.144), "db835f", 18)
                ball((-s * 0.047, -0.115, -0.05), (0.074, 0.038, 0.093), SKIN[who], 18)
                if who == "chiyo":
                    ball((s * 0.015, -0.066, -0.214), 0.061, BRASS, 16)
                    ball((s * 0.01, -0.073, -0.313), (0.066, 0.064, 0.092), PAPER, 16)
    with part(head, "Sunburn and nose"):
        for s in [-1, 1]:
            x = s * (0.62 if who == "tanaka" else 0.57)
            z = -0.285 if who == "tanaka" else -0.254
            bean(
                spec,
                x,
                z,
                0.151 if who != "tanaka" else 0.116,
                0.073 if who != "tanaka" else 0.053,
                "f28e6e" if who == "rin" else "db795b" if who == "tanaka" else "ef8773",
                depth=0.002,
                size=0.012,
                slant=0.012 * s,
            )
            if who == "rin":
                for dx, dz, r in [
                    (-0.08, 0.014, 0.013),
                    (0.031, 0.026, 0.013),
                    (-0.021, -0.009, 0.011),
                ]:
                    bean(spec, x + s * dx, z + dz, r, r, "bd5738", depth=0.016, size=0.01, n=10)
            if who != "rin":
                # smile creases
                for j in range(2):
                    mark(
                        spec,
                        [
                            (s * (0.663 + j * 0.018), -0.132 - j * 0.038),
                            (s * (0.747 + j * 0.009), -0.157 - j * 0.048),
                        ],
                        [0.013, 0.004],
                        "b06950",
                        depth=0.012,
                    )
        y = front(spec, 0, -0.252)
        size = {"rin": 0.051, "tanaka": 0.079, "chiyo": 0.051}[who]
        ball(
            (0, y - 0.003, -0.237),
            (size * 1.11, size * 0.812, size * 0.821),
            "f09061" if who != "tanaka" else "d67145",
            22,
        )
        ball(
            (-0.011, y - size * 0.61, -0.202),
            (size * 0.465, size * 0.25, size * 0.29),
            "ffce8c",
            16,
        )


def eyes(head, who, mood):
    spec, _, gap = FACES[who]
    col = HAIR[who][0]
    xoffset = 0.041 if mood == "listen" else -0.028 if mood == "worry" else 0.012
    with part(head, "Expression • brows, eyes and catchlights"):
        for s in [-1, 1]:
            x = s * gap
            z = -0.021 if who != "chiyo" else 0.006
            if mood in ("relief", "happy"):
                up = mood == "happy"
                bend = 0.088 if up else -0.055
                z -= 0.051 if up else -0.004
                mark(
                    spec,
                    [
                        (x + s * i * 0.156, z + bend * (1 - i * i) + 0.015 * i)
                        for i in (-1, -0.5, 0, 0.5, 1)
                    ],
                    [0.014, 0.032, 0.034, 0.032, 0.012],
                    INK,
                    depth=0.024,
                )
                if who == "chiyo":
                    mark(
                        spec,
                        [
                            (x + s * 0.121, z + bend * 0.37),
                            (x + s * 0.171, z + 0.024),
                            (x + s * 0.204, z + 0.071),
                        ],
                        [0.015, 0.024, 0.004],
                        INK,
                        depth=0.023,
                    )
                if up and who == "rin":
                    bean(spec, x + s * 0.013, z - 0.080, 0.093, 0.028, "eb986c", depth=0.007)
            else:
                ex = x + xoffset
                h = {"rin": 0.156, "tanaka": 0.119, "chiyo": 0.128}[who]
                if mood == "listen":
                    h *= 1.12
                if mood == "worry":
                    h *= 0.89
                    z -= 0.032
                w = h * ({"rin": 0.725, "chiyo": 0.806, "tanaka": 0.709}[who])
                bean(spec, ex, z, w, h, "2b1b23", depth=0.023, size=0.037, n=24)
                bean(
                    spec,
                    ex + s * 0.004,
                    z - h * 0.515,
                    w * 0.703,
                    h * 0.367,
                    "915039" if who == "rin" else "76454a",
                    depth=0.046,
                    size=0.014,
                )
                bean(spec, ex, z + 0.012, w * 0.673, h * 0.701, "221622", depth=0.061, size=0.011)
                bean(
                    spec,
                    ex - w * 0.384,
                    z + h * 0.363,
                    w * 0.36,
                    h * 0.286,
                    "ffffff",
                    depth=0.079,
                    size=0.008,
                    n=16,
                )
                bean(
                    spec,
                    ex + w * 0.415,
                    z - h * 0.357,
                    w * 0.14,
                    h * 0.124,
                    PAPER,
                    depth=0.074,
                    size=0.006,
                    n=12,
                )
                if who == "chiyo":
                    mark(
                        spec,
                        [
                            (ex - s * w, z + h * 0.38),
                            (ex - s * 0.023, z + h),
                            (ex + s * 0.064, z + h * 0.92),
                            (ex + s * 0.114, z + h * 0.685),
                            (ex + s * 0.168, z + h * 0.87),
                        ],
                        [0.008, 0.024, 0.027, 0.025, 0.004],
                        INK,
                        depth=0.049,
                    )
                    mark(
                        spec,
                        [(ex + s * 0.104, z + 0.046), (ex + s * 0.164, z + 0.062)],
                        [0.014, 0.004],
                        INK,
                        depth=0.05,
                    )
            y = 0.260 if who == "rin" else 0.283 if who == "chiyo" else 0.296
            if mood == "happy":
                y += 0.014
            if mood == "listen":
                y += 0.036 if s > 0 else 0.012
            w = 0.167 if who == "rin" else 0.178
            rise = 0.051 if mood not in ("worry", "relief") else 0.027
            b = 0.039 if who == "rin" else 0.047 if who == "tanaka" else 0.028
            slope = -0.111 if mood == "worry" else -0.044 if mood == "relief" else -0.017
            mark(
                spec,
                [
                    (x + s * w * i, y + rise * (1 - i * i) + i * slope)
                    for i in (-1, -0.51, 0, 0.52, 1)
                ],
                [b * 0.42, b, b * 0.93, b * 0.72, 0.004],
                col,
                depth=0.029,
            )


def mouth(head, who, mood):
    spec, z, _ = FACES[who]
    with part(head, "Expression • smile"):
        if mood == "happy":
            w = 0.256 if who != "chiyo" else 0.221
            bean(spec, 0, z - 0.011, w, 0.141, "7e2936", curve=0.093, depth=0.022, size=0.018, n=32)
            bean(
                spec,
                0,
                z - 0.092,
                w * 0.555,
                0.047,
                "f97166",
                curve=0.023,
                depth=0.042,
                size=0.011,
                n=26,
            )
            bean(spec, 0, z + 0.092, w * 0.811, 0.031, "fff6db", depth=0.046, size=0.008, n=26)
        elif mood == "listen":
            bean(spec, 0.025, z + 0.035, 0.075, 0.070, "752632", depth=0.022, size=0.019, n=22)
            bean(spec, 0.025, z + 0.004, 0.04, 0.025, "f97166", depth=0.043, size=0.008)
        else:
            bend = {"normal": 0.069, "relief": 0.087, "worry": -0.055}[mood]
            z += 0.044 if mood == "worry" else 0
            w = 0.128 if mood == "worry" else 0.181 if mood == "normal" else 0.209
            mark(
                spec,
                [
                    (w * i, z + bend * i * i + (0.018 * i if who == "rin" else 0))
                    for i in (-1, -0.76, -0.34, 0, 0.34, 0.76, 1)
                ],
                [0.012, 0.022, 0.023, 0.023, 0.023, 0.022, 0.01],
                "742b29",
                depth=0.017,
            )
            if who == "tanaka":
                bean(spec, -0.01, z - 0.105, 0.076, 0.016, "b66643", depth=0.009)
            if mood == "worry":
                bean(spec, 0, z - 0.059, 0.074, 0.017, "d77c5b", depth=0.012)


def hair_glints(head, who, locks):
    # Project a pair of fine, raised strokes onto the sculpted forelock. The
    # intersection makes them follow the real volume under changing head angles.
    coords, faces = [], []
    for obj in locks.children:
        shift = len(coords)
        coords.extend(v.co[:] for v in obj.data.vertices)
        faces.extend([i + shift for i in f.vertices] for f in obj.data.polygons)
    surface = BVHTree.FromPolygons(coords, faces)
    strands = {
        "rin": [
            ([(-0.221, 0.854), (-0.307, 0.716), (-0.407, 0.64), (-0.483, 0.59)], 0.031, "8a5640"),
            ([(-0.28, 0.89), (-0.34, 0.802), (-0.424, 0.727)], 0.017, "a96b43"),
            ([(0.3, 0.78), (0.35, 0.709), (0.425, 0.658)], 0.018, "a46947"),
        ],
        "tanaka": [
            ([(-0.040, 0.844), (-0.231, 0.726), (-0.433, 0.648), (-0.614, 0.575)], 0.026, "817c8f"),
            ([(-0.184, 0.876), (-0.316, 0.801), (-0.476, 0.733)], 0.018, "b2abac"),
        ],
        "chiyo": [
            ([(-0.072, 0.758), (0.059, 0.712), (0.261, 0.69), (0.463, 0.622)], 0.022, "d3b7aa"),
            ([(-0.112, 0.804), (0.039, 0.773), (0.171, 0.766)], 0.016, "ae8b92"),
        ],
    }
    with part(head, "Tapered highlights"):
        for path, r, color in strands[who]:
            curve = k.loop([(x, 0, z) for x, z in path], 4, False)
            points, widths = [], []
            for j, (x, _, z) in enumerate(curve):
                hit = surface.ray_cast((x, -1.5, z), (0, 1, 0))[0]
                if hit is None:
                    continue
                points.append((x, hit.y - 0.003, z))
                widths.append((0.003 + r * sin(j * k.TAU * 0.5 / (len(curve) - 1)), 0.011))
            if len(points) >= 3:
                sweep(points, widths, color, n=10, steps=2)


def parting(head, who):
    """Sculpt a continuous crown, where the hairline drops behind the ears."""
    hair, middle, light = HAIR[who]
    with part(head, "Crown • shaped hairline"):
        shell = []
        n = 64
        for j in range(19):
            row = []
            for i in range(n):
                a = k.TAU * i / n
                forward = cos(a)
                split = max(0, min(1, (forward - 0.28) / 0.46))
                threshold = split * split * (3 - 2 * split)
                base = -0.43 + 0.46 * forward + threshold * (0.78 - 0.34 * forward)
                base += 0.053 * sin(4 * a) * threshold
                q = base + (1.553 - base) * (j / 18)
                x, y, z = sin(a) * cos(q), -cos(a) * cos(q), sin(q)
                row.append((1.031 * x, 0.06 + 0.929 * y, 0.042 + 1.052 * z))
            shell.append(row)
        loft(shell, hair, smooth=True)
        for s in [-1, 1]:
            sweep(
                [
                    (s * 0.811, -0.296, 0.593),
                    (s * 0.914, -0.287, 0.304),
                    (s * 0.928, -0.265, 0.021),
                    (s * 0.904, -0.248, -0.218),
                ],
                [(0.062, 0.095), (0.123, 0.138), (0.08, 0.082), (0.012, 0.01)],
                middle,
            )
            sweep(
                [(s * 0.942, -0.11, 0.285), (s * 1.004, -0.119, 0.236), (s * 1.011, -0.054, 0.104)],
                [0.035, 0.051, 0.005],
                hair,
            )
        if who == "chiyo":
            ball((0.661, 0.446, 0.445), (0.555, 0.456, 0.477), hair, 30)
            ball((0.912, 0.375, 0.512), (0.344, 0.338, 0.319), middle, 26)
            ball((0.672, 0.2, 0.753), (0.406, 0.202, 0.209), "a34b43", 24, rot=tilt(0, 33, 0))
    with part(head, "Forelock • swept locks"):
        if who == "rin":
            # tufts gathered towards an off-centre whorl
            tufts = [
                (
                    [
                        (-0.25, 0.88),
                        (-0.36, 0.79),
                        (-0.626, 0.544),
                        (-0.779, 0.323),
                        (-0.843, 0.096),
                    ],
                    [0.077, 0.188, 0.192, 0.111, 0.004],
                    hair,
                ),
                (
                    [
                        (-0.015, 0.97),
                        (-0.069, 0.842),
                        (-0.265, 0.579),
                        (-0.509, 0.443),
                        (-0.627, 0.319),
                    ],
                    [0.071, 0.218, 0.186, 0.079, 0.005],
                    middle,
                ),
                (
                    [(-0.244, 0.819), (-0.213, 0.748), (-0.026, 0.527), (0.047, 0.319)],
                    [0.061, 0.135, 0.111, 0.005],
                    hair,
                ),
                (
                    [
                        (-0.116, 0.945),
                        (0.142, 0.809),
                        (0.351, 0.57),
                        (0.661, 0.446),
                        (0.766, 0.324),
                    ],
                    [0.041, 0.197, 0.166, 0.073, 0.005],
                    middle,
                ),
                (
                    [(0.13, 0.87), (0.497, 0.795), (0.711, 0.601), (0.798, 0.41), (0.827, 0.219)],
                    [0.08, 0.158, 0.134, 0.085, 0.005],
                    hair,
                ),
            ]
        elif who == "tanaka":
            tufts = [
                (
                    [
                        (0.372, 0.856),
                        (0.153, 0.836),
                        (-0.25, 0.682),
                        (-0.585, 0.531),
                        (-0.915, 0.418),
                    ],
                    [0.105, 0.216, 0.201, 0.175, 0.025],
                    middle,
                ),
                (
                    [
                        (0.279, 0.899),
                        (-0.087, 0.966),
                        (-0.556, 0.841),
                        (-0.879, 0.632),
                        (-0.982, 0.608),
                    ],
                    [0.011, 0.156, 0.183, 0.124, 0.004],
                    hair,
                ),
                (
                    [(0.259, 0.854), (0.53, 0.781), (0.791, 0.635), (0.905, 0.366), (0.922, 0.217)],
                    [0.06, 0.133, 0.151, 0.088, 0.009],
                    middle,
                ),
            ]
        else:
            tufts = [
                (
                    [
                        (-0.31, 0.838),
                        (-0.113, 0.789),
                        (0.244, 0.772),
                        (0.617, 0.611),
                        (0.894, 0.405),
                        (0.901, 0.203),
                    ],
                    [0.063, 0.185, 0.239, 0.174, 0.079, 0.005],
                    middle,
                ),
                (
                    [(-0.134, 0.878), (0.269, 0.89), (0.505, 0.754), (0.71, 0.678)],
                    [0.03, 0.154, 0.168, 0.021],
                    hair,
                ),
                (
                    [
                        (-0.237, 0.869),
                        (-0.495, 0.756),
                        (-0.738, 0.553),
                        (-0.892, 0.332),
                        (-0.91, 0.145),
                    ],
                    [0.082, 0.188, 0.127, 0.091, 0.008],
                    middle,
                ),
            ]
        for line, r, col in tufts:
            coords = [
                (x, -sqrt(max(0.075, 1.068**2 - x * x - z * z)) * 0.824 + 0.005, z) for x, z in line
            ]
            sweep(coords, [(v, max(0.026, v * 0.77)) for v in r], col, n=16)
        if who == "rin":
            sweep(
                [
                    (-0.33, -0.081, 0.927),
                    (-0.393, -0.086, 1.063),
                    (-0.538, 0.01, 1.114),
                    (-0.64, 0.034, 1.063),
                ],
                [0.058, 0.084, 0.051, 0.005],
                middle,
            )
            sweep(
                [(-0.359, -0.018, 0.921), (-0.261, -0.061, 1.074), (-0.131, -0.04, 1.113)],
                [0.087, 0.063, 0.004],
                hair,
            )
            for s in [-1, 1]:
                for j in range(3):
                    x = 0.85 + 0.03 * j
                    sweep(
                        [
                            (s * x, 0.017, 0.567 - 0.208 * j),
                            (s * 1.003, 0.035, 0.434 - 0.19 * j),
                            (s * (1.15 - 0.018 * j), 0.078, 0.438 - 0.186 * j),
                        ],
                        [0.126, 0.097, 0.004],
                        middle if j == 1 else hair,
                    )
        elif who == "tanaka":
            for s in [-1, 1]:
                sweep(
                    [
                        (s * 0.897, -0.274, 0.487),
                        (s * 0.934, -0.343, 0.259),
                        (s * 0.911, -0.303, -0.049),
                        (s * 0.874, -0.271, -0.237),
                    ],
                    [(0.051, 0.053), (0.117, 0.111), (0.085, 0.09), (0.028, 0.031)],
                    light,
                )
                sweep(
                    [
                        (s * 0.921, -0.386, 0.327),
                        (s * 0.925, -0.454, 0.249),
                        (s * 0.942, -0.384, 0.109),
                    ],
                    [0.011, 0.022, 0.003],
                    "b9b5ad",
                )
        else:
            for s in [-1, 1]:
                sweep(
                    [
                        (s * 0.797, -0.48, 0.399),
                        (s * 0.911, -0.39, 0.271),
                        (s * 0.921, -0.331, 0.108),
                        (s * 0.902, -0.294, -0.056),
                    ],
                    [0.003, 0.024, 0.018, 0.004],
                    "bc908d",
                )
            sakura((0.872, -0.438, 0.485), 0.224, "e55342", rotation=-0.193)
            sakura((1.033, -0.362, 0.333), 0.122, PAPER, rotation=0.652)
    return k.PARTS[-1]


def specs(head):
    with part(head, "Tortoiseshell reading glasses"):
        for s in [-1, 1]:
            with local((s * 0.398, -0.818, -0.034), tilt(0, 0, 12 * s)):
                loop_rim(0, 0, 0, 0.308, 0.267, 0.029, "492831")
                ball((s * 0.317, 0, 0.049), (0.057, 0.037, 0.048), BRASS, 16)
                sweep(
                    [
                        (s * 0.312, 0.001, 0.069),
                        (s * 0.322, 0.261, 0.076),
                        (s * 0.342, 0.491, 0.047),
                        (s * 0.346, 0.61, 0.038),
                    ],
                    [0.029, 0.031, 0.024, 0.023],
                    INK,
                    normal=(1, 0, 0),
                )
                sweep(
                    [(-0.224, -0.039, 0.103), (-0.202, -0.041, 0.141), (-0.151, -0.04, 0.174)],
                    [0.007, 0.014, 0.004],
                    PAPER,
                )
        sweep(
            [
                (-0.108, -0.864, 0.011),
                (-0.041, -0.892, 0.061),
                (0.041, -0.892, 0.061),
                (0.108, -0.864, 0.011),
            ],
            [0.024, 0.027, 0.027, 0.024],
            INK,
        )


def human_head(head, who, mood):
    face_mass(head, who)
    eyes(head, who, mood)
    mouth(head, who, mood)
    locks = parting(head, who)
    hair_glints(head, who, locks)
    if who == "tanaka":
        specs(head)
