"""Six arrangements of a linked lacquer tray, ramen bowl and plate of gyoza.

One scene unit projects to 100 px. Row zero holds plain trays with 0, 1 or 2
bowls. Row one has the same quantities plus a single plate. Keep food centres
in the authored interaction coordinates when changing the actual dish sizes.
"""

from math import cos, pi, radians, sin, sqrt

import kit as k
from cast_mesh import loop_rim, pivot, sweep, tilt
from kit import V, ball, box, cylinder, local, loft, pick, u

ANGLE = 74
TILE_WIDTH = 600
TILE_HEIGHT = 196
PIXEL = 0.01
TOP = V((0, sin(radians(ANGLE)), cos(radians(ANGLE))))
DISHES = [
    [],
    [("bowl", 300)],
    [("bowl", 210), ("bowl", 390)],
    [("plate", 300)],
    [("bowl", 210), ("plate", 390)],
    [("bowl", 138), ("bowl", 300), ("plate", 462)],
]
BONE = "fff4d7"
GOLD = "ffbc4a"
RED = "ce3b26"
INK = "272039"
BLUE = "176587"
TEAL = "5fa7a0"


def rounded_panel(w, h, r, z):
    poly = []
    for i in range(4):
        q = (i + 0.5) * pi / 2
        x = (w - r) * (1 if cos(q) > 0 else -1)
        y = (h - r) * (1 if sin(q) > 0 else -1)
        for j in range(7):
            a = (i + j / 6) * pi / 2
            poly.append((x + r * cos(a), y + r * sin(a), z))
    return poly


def profile(rows, colors, bottom, top, segments=44, oval=1):
    layers = []
    for z, r in rows:
        layers.append(
            [
                (cos(a * k.TAU / segments) * r, oval * sin(a * k.TAU / segments) * r, z)
                for a in range(segments)
            ]
        )
    palette = [tone for tone in colors for _ in range(segments)]
    loft(layers, [*palette, bottom, top], smooth=True)


def oval(centre, w, h, z, color, rings=32):
    x, y = centre
    with local((x, y, z)):
        profile([(-0.009, w * 0.995), (0, w)], [color], color, color, segments=rings, oval=h / w)


def lacquer():
    k.rng.seed(74522)
    dims = [
        (2.736, 0.787, 0.142, -0.139),
        (2.837, 0.872, 0.143, -0.099),
        (2.882, 0.904, 0.157, 0.029),
        (2.881, 0.903, 0.143, 0.082),
        (2.857, 0.87, 0.122, 0.11),
        (2.767, 0.792, 0.095, 0.109),
        (2.723, 0.751, 0.082, -0.011),
    ]
    layers = [rounded_panel(*row) for row in dims]
    palette = ["632b20", "813320", "ae4f27", "e69c58", "a84920", "7d341d"]
    loft(layers, [c for c in palette for _ in layers[0]] + ["51241e", "d68c4b"])
    # Golden mitres, recessed handles and the uneven parallel grain of keyaki.
    for s in [-1, 1]:
        box((0, 0.806 * s, 0.116), (5.329, 0.021, 0.012), "edb167")
        box((2.73 * s, 0, 0.111), (0.023, 1.419, 0.011), "edb167")
        for t in [-1, 1]:
            box((s * 2.772, t * 0.786, 0.112), (0.123, 0.011, 0.009), "793022", 0, s * t * pi / 4)
        with local((s * 2.553, 0, 0)):
            box((0, 0, 0.015), (0.21, 0.988, 0.052), "bf7333", 0.021)
            box((0.026 * s, 0, 0.047), (0.145, 0.874, 0.045), "7c381e", 0.019)
            box((0.049 * s, 0.012, 0.061), (0.073, 0.748, 0.031), "4c2823", 0.014)
            for t in [-1, 1]:
                cylinder((0, t * 0.59, 0.013), 0.064, 0.041, "975230", n=12)
                cylinder((0, t * 0.59, 0.037), 0.035, 0.019, GOLD, n=12)
    for i in range(29):
        y = -0.723 + i * 0.052
        z = -0.009 + i * 0.00031
        x = u(-2.347, 1.438)
        length = u(0.437, 1.759)
        last = min(2.363, x + length)
        color = pick(["c57840", "e59e59", "d38445", "edaf68"])
        sweep(
            [
                (x, y, z),
                (x + 0.314 * (last - x), y + u(-0.015, 0.009), z + 0.003),
                (x + 0.698 * (last - x), y + 0.02, z + 0.004),
                (last, y + 0.012, z + 0.004),
            ],
            [0.003, 0.009, 0.008, 0.003],
            color,
            normal=(0, 0, 1),
            steps=3,
            n=7,
        )
    for x, y in [(-1.766, 0.547), (-0.243, -0.218), (2.059, 0.236), (0.883, -0.513)]:
        oval((x, y), 0.154, 0.026, 0.014, "be7435", 14)
        oval((x - 0.019, y), 0.082, 0.013, 0.018, "e89b54", 13)


def egg():
    with local((-0.251, 0.148, 0.558), tilt(13, -6, -27)):
        # Nut-brown shell edge on a marinated half egg, pale white and jammy yolk.
        ball((0, 0, -0.045), (0.175, 0.232, 0.106), "c2742f", 26)
        ball((0, 0, 0.002), (0.174, 0.227, 0.086), "fff5cd", 26)
        ball((0.006, -0.032, 0.078), (0.119, 0.131, 0.055), "ee791d", 22)
        ball((0.009, -0.031, 0.101), (0.106, 0.116, 0.047), "ffae11", 20)
        ball((-0.026, 0.024, 0.142), (0.033, 0.019, 0.014), "fff3a3", 10)
        ball((0.014, 0.031, 0.138), 0.009, "ffffd1", 10)


def chashu():
    for i, (x, y, r) in enumerate([(0.329, 0.213, 0.185), (0.252, 0.028, 0.217)]):
        with local((x, y, 0.503 + 0.049 * i), tilt(8, -3, 28 * i)):
            cylinder((0, 0, 0), r, 0.062, "91432a", 0.014, n=28)
            cylinder((0, 0, 0.031), r * 0.909, 0.032, "d4764a", 0.008, n=28)
            spiral = []
            for j in range(18):
                a = j * 0.607
                length = r * (0.837 - 0.043 * j + 0.067 * sin(j * 0.928))
                spiral.append(
                    (length * cos(a), length * sin(a * 0.991) * 0.86, 0.049 + 0.001 * cos(j))
                )
            sweep(
                spiral,
                [0.011 + 0.0055 * sin(j * 1.037) for j in range(18)],
                "ffbf91",
                n=8,
                normal=(0, 0, 1),
                steps=3,
            )
            for j in range(4):
                angle = j * 1.569 + 0.368
                ball(
                    (r * 0.646 * cos(angle), r * 0.732 * sin(angle), 0.049),
                    (0.029, 0.012, 0.009),
                    "ad4d27",
                    10,
                    rot=angle,
                )
            for j in range(10):
                a = j * k.TAU / 10
                ball(
                    (r * 0.894 * cos(a), r * 0.894 * sin(a), 0.044),
                    (0.019, 0.011, 0.009),
                    "a14f2e",
                    10,
                    rot=a,
                )


def nori():
    for x, y, a in [(-0.147, 0.391, -32), (0.127, 0.413, -8)]:
        with local((x, y, 0.549), tilt(34, 6, a)):
            box((0, 0, 0), (0.273, 0.343, 0.032), "173434", 0.013)
            for j in range(6):
                box(
                    ((j - 2.5) * 0.041, u(-0.042, 0.034), 0.018),
                    (0.015, u(0.11, 0.25), 0.013),
                    pick(["294947", "365749", "314944", "204242"]),
                )


def curls():
    # Thin, partially submerged noodles with small changes in depth and phase.
    for i in range(12):
        base = -0.406 + i * 0.071
        half = sqrt(0.519**2 - base**2)
        path = []
        for j in range(14):
            x = half * (j / 6.5 - 1)
            y = base + 0.027 * sin(j * 1.614 + i * 0.86)
            z = 0.427 + 0.023 * cos(j * 0.967 + i * 1.176)
            path.append((x, y, z))
        sweep(path, 0.023, "ffd36a" if i % 3 else "ffdf75", normal=(0, 0, 1), n=8, steps=3)
    for i in range(3):
        sweep(
            [
                (
                    -0.394 + j * 0.061,
                    -0.179 + i * 0.069 + 0.075 * cos(j * 0.62 - i),
                    0.466 + 0.029 * sin(i + j * 0.517),
                )
                for j in range(11)
            ],
            0.022,
            "ffda76",
            n=8,
            steps=3,
            normal=(0, 0, 1),
        )


def scallions(x, y, z, count):
    for i in range(count):
        a = i * 2.387
        r = 0.188 * sqrt(i / count)
        with local(
            (x + r * cos(a), y + r * sin(a), z + i * 0.002),
            tilt(u(-14, 13), u(-11, 15), u(-33, 33)),
            u(0.813, 1.232),
        ):
            # Bright green rounds of negi with a pale centre.
            # Thin cut edges and hollow centres, with a few V-shaped slivers.
            if i % 4 == 0:
                box((0, 0, 0.025), (0.135, 0.036, 0.035), "3c8938", 0.01, 0.448)
                box((0, 0, 0.044), (0.13, 0.014, 0.015), "93bf47", 0.004, 0.448)
            else:
                with local(rot=tilt(90)):
                    loop_rim(0, 0.013, 0, 0.043, 0.033, 0.016, "217240", n=12)
                    loop_rim(0, -0.011, 0, 0.043, 0.033, 0.015, "73b333", n=12)
                    loop_rim(0, -0.016, 0, 0.029, 0.019, 0.008, "a2df57", n=12)


def soup():
    k.rng.seed(3749)
    profile(
        [
            (0.018, 0.369),
            (0.052, 0.376),
            (0.078, 0.467),
            (0.349, 0.662),
            (0.359, 0.671),
            (0.387, 0.688),
            (0.442, 0.713),
            (0.46, 0.704),
            (0.468, 0.691),
            (0.468, 0.656),
            (0.461, 0.64),
            (0.406, 0.614),
        ],
        ["a39482", "e8bb95", BONE, "c18153", RED, BONE, "fffbe2", BONE, RED, "fff6d8", "fbdfad"],
        "edc59d",
        "d3883c",
    )
    # Rim dashes alternate in the same pattern on both bowls.
    for i in range(18):
        a = k.TAU * i / 18
        with local((0.676 * cos(a), 0.676 * sin(a), 0.471), a):
            box((0, 0, 0), (0.032, 0.047, 0.009), BONE)
    cylinder((0, 0, 0.408), 0.597, 0.013, "efbb63", n=44)
    for i in range(38):
        a = u(0, k.TAU)
        r = u(0.342, 0.552)
        cylinder(
            (r * cos(a), r * sin(a), 0.421),
            u(0.012, 0.042),
            0.009,
            pick(["fce2a6", "ffeca6", "ce8e41"]),
            n=9,
        )
    curls()
    nori()
    chashu()
    egg()
    scallions(0.187, -0.281, 0.51, 16)
    with local((-0.321, -0.146, 0.514)):
        for i in range(7):
            x, y = u(-0.078, 0.055), u(-0.054, 0.054)
            box(
                (x, y, 0.017 * i),
                (0.041, u(0.122, 0.246), 0.035),
                pick(["d62536", "ee5362", "fc7770"]),
                0.009,
                tilt(3, 12, u(-47, 43)),
            )
    for i in range(11):
        a = u(-2.099, -1.301)
        r = u(0.37, 0.509)
        ball((r * cos(a), r * sin(a), 0.457), (0.022, 0.013, 0.009), "fff2ba", 10, rot=u(0, pi))


def dumpling(x, y, angle, toasted):
    # Each pleat is an individually modelled fold pinched to the half moon.
    with local((x, y, 0.186), tilt(0, 0, angle)):
        rows = []
        for i in range(19):
            a = (i / 18 - 0.5) * pi * 0.981
            t = sin(a)
            bend = 0.071 * (1 - t * t) - 0.039
            h = cos(a)
            row = []
            for j in range(16):
                b = k.TAU * j / 16
                row.append((0.208 * t, bend + 0.142 * h * cos(b), 0.103 * h * sin(b) + 0.047 * h))
            rows.append(row)
        loft(rows, "eaa550", smooth=True)
        for j in range(-3, 4):
            t = j / 3
            y0 = 0.095 * (1 - t * t) - 0.037
            with local((t * 0.17, y0, 0.109 - 0.061 * t * t), tilt(0, t * 39, -14 + 29 * t)):
                ball(
                    (0, 0, 0),
                    (0.044, 0.119 * (1 - 0.42 * t * t), 0.062),
                    "ffe098" if j % 2 else "fff0bd",
                    14,
                )
                ball((0, -0.069, 0.044), (0.016, 0.043, 0.011), "e49c4c", 12)
        sweep(
            [
                (-0.196, -0.076, 0.051),
                (-0.113, -0.092, 0.107),
                (0.003, -0.113, 0.121),
                (0.117, -0.097, 0.116),
                (0.206, -0.073, 0.037),
            ],
            [0.013, 0.027, 0.029, 0.026, 0.011],
            "b9612c" if toasted else "e88539",
            normal=(0, 0, 1),
            n=9,
        )
        if toasted:
            ball((0, -0.034, 0.146), (0.167, 0.047, 0.021), "d88a33", 18)
            for i in (-1, 0, 1):
                ball((i * 0.079, -0.042, 0.166), (0.021, 0.012, 0.007), "b25821", 10)


def plate():
    k.rng.seed(64316)
    profile(
        [
            (0.018, 0.493),
            (0.042, 0.524),
            (0.114, 0.708),
            (0.17, 0.728),
            (0.181, 0.7),
            (0.173, 0.677),
            (0.158, 0.646),
            (0.146, 0.634),
            (0.133, 0.606),
            (0.109, 0.557),
        ],
        ["b2c4bf", BONE, TEAL, "244485", "fffce1", BONE, BLUE, BONE, "fff9d9"],
        "cea16d",
        "fffbe7",
        oval=0.78,
    )
    for i in range(24):
        a = k.TAU * i / 24
        with local((0.681 * cos(a), 0.531 * sin(a), 0.179), a):
            box((0, 0, 0), (0.039, 0.062, 0.01), BLUE)
    for i, (x, y, a) in enumerate(
        [
            (-0.384, 0.102, 29),
            (0, 0.167, -3),
            (0.382, 0.12, -26),
            (-0.219, -0.147, -8),
            (0.192, -0.179, 7),
        ]
    ):
        dumpling(x, y, a, i in [1, 3])
    # A sliver of citrus and two shiso leaves on the same plate.
    with local((0.385, -0.138, 0.199), tilt(12, 0, -24), 0.669):
        for angle in [28, -15]:
            ball(
                (0.096, 0.018, angle * 0.00037),
                (0.155, 0.229, 0.039),
                "43854c" if angle == 28 else "629840",
                18,
                rot=tilt(0, 0, angle),
            )
        cylinder((0, 0.017, 0.033), 0.143, 0.088, "e3a125", 0.013, n=20)
        cylinder((0, 0.017, 0.077), 0.126, 0.012, "fff2ac", n=19)
        for j in range(7):
            with local((0, 0.017, 0.084), k.TAU * j / 7):
                ball((0.061, 0, 0.018), (0.057, 0.026, 0.016), "ffc92e", 10)
    for i in range(6):
        x, y = u(-0.221, -0.061), u(0.279, 0.373)
        ball((x, y, 0.126), (0.046, 0.016, 0.013), "469651", 12, rot=u(0, pi))


def contact(plate):
    oval((0.047, -0.071), 0.705 if plate else 0.654, 0.546 if plate else 0.603, 0.018, "a15b32")
    oval((0.019, -0.041), 0.588 if plate else 0.517, 0.485 if plate else 0.506, 0.026, "7d3928")


def instance(cache, key, build, parent, at=(0, 0, 0), rot=0):
    """Linked meshes let one edit to a dish update every tray where it appears."""
    if key not in cache:
        with k.piece(key):
            build()
        node = k.PARTS[-1]
        cache[key] = node
    else:
        original = cache[key]
        node = original.copy()
        k.CURRENT.objects.link(node)
        for child in original.children:
            copy = child.copy()
            k.CURRENT.objects.link(copy)
            copy.parent = node
    node.parent = parent
    node.matrix_local = k.frame(at, rot)
    return node


def layout():
    cache = {}
    for i, items in enumerate(DISHES):
        name = f"{i:02d} • {i % 3} ramen + {i // 3} gyoza"
        k.collection(name)
        target = (
            V(((i % 3 - 1) * TILE_WIDTH * PIXEL, 0, 0)) + (0.5 - i // 3) * TILE_HEIGHT * PIXEL * TOP
        )
        holder = pivot(name, at=target)
        holder["cell"] = i
        instance(cache, "Keyaki tray", lacquer, holder)
        for j, (kind, x) in enumerate(items):
            is_plate = kind == "plate"
            centre = (x - TILE_WIDTH / 2) * PIXEL
            if is_plate:
                instance(cache, "Porcelain • gyoza", plate, holder, (centre, -0.062, 0))
                instance(
                    cache, "Contact • oval", lambda: contact(True), holder, (centre, -0.062, 0)
                )
            else:
                instance(
                    cache,
                    "Vermilion • tonkotsu",
                    soup,
                    holder,
                    (centre, -0.124, 0),
                    0.607 if j else -0.051,
                )
                instance(
                    cache, "Contact • round", lambda: contact(False), holder, (centre, -0.124, 0)
                )
