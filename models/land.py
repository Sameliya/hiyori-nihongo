"""Ground forms, breaking water, terraced orchards and forests."""

import kit as k
import siting
from kit import (
    TAU,
    V,
    ball,
    beam,
    box,
    collection,
    cos,
    cylinder,
    local,
    loft,
    loop,
    pi,
    pick,
    piece,
    poly,
    radians,
    screen,
    sin,
    u,
)

BLOSSOM = ["ec7e94", "ff9cad", "ffb6bb", "f894a4", "ffb1bc"]
GREEN = ["629849", "6eab4e", "8aba4c", "a4c84c", "96b940"]
JADE = ["34765c", "428855", "367e57", "398965", "67a760"]
MAPLE = ["f45824", "da4229", "ff7e20", "f48828", "e75723"]
GOLD = ["f7aa2b", "ffbe2a", "ffc437", "f79531"]
PINE = ["26645a", "1f6e5a", "337653", "287453", "3d7b52"]
PINK = ["ffcdd4", "ffd5d0", "ffb6c1"]
GROUNDS = ["acd454", "d9b552", "eef6f9", "99c963", "938381"]
WATER = ["42b8ce", "62b5ac", "409bbb", "35b5cf", "42577b"]
SHALLOW = ["66d6d5", "7ac8b5", "a8d6eb", "6dd9cf", "5d7187"]


def sea():
    collection("01 Ground and water")
    z = -0.62
    with piece("Bay"):
        box((0, 0, z - 0.2), (80, 90, 0.4), WATER[k.ZONE])
        # Parallel short crests break up the matte surface without a bitmap.
        for _ in range(400):
            x, y, _ = screen(u(-5, 105), u(-5, 105))
            col = pick(
                ["83dee1", "87e0dc", "bef5ee", "69ccd7", "5fc5d2"]
                if not k.DUSK
                else ["8b899f", "adb2c8", "bc8379", "646987"]
            )
            l = u(0.08, 0.49)
            a = u(-0.38, 0.38)
            box((x, y, z + 0.006), (l, u(0.013, 0.046), 0.012), col, 0, a)
            if k.rng.random() < 0.14:
                box((x + 0.11, y - 0.105, z + 0.006), (0.47 * l, 0.02, 0.011), col, 0, a)


def meadow(label, points, grass=None, bank=None, beach=0.33):
    """The top and apron share a contoured edge, including concave inlets."""
    pts = loop([screen(x, y) for x, y in points], 5)
    siting.terrain(pts)
    bank = bank or ("a7c1ca" if k.SNOW else "ab7855" if not k.DUSK else "61495b")
    with piece(label):
        poly(pts, -0.91, -0.1, bank, 0.045)
        poly(pts, -0.14, 0, grass or GROUNDS[k.ZONE], 0.042)
        # The sand and the light blue shelf follow the shoreline out to sea.
        for i, p in enumerate(pts):
            q = pts[(i + 1) % len(pts)]
            if not (-0.54 * k.W < p.x < 0.54 * k.W and -0.59 * k.H < p.y * sin(k.ANGLE) < 0.59 * k.H):
                continue
            dist = (q - p).length
            count = max(1, int(dist / 0.24))
            for j in range(count):
                v = p + (q - p) * j / count
                swell = beach * (1 + sin(i * 0.72) * 0.18)
                if beach > 0:
                    ball(
                        (v.x, v.y, -0.61),
                        (swell * 2 + 0.51, swell * 2 + 0.5, 0.04),
                        SHALLOW[k.ZONE],
                        10,
                    )
                    ball(
                        (v.x, v.y, -0.57),
                        (swell + 0.22, swell + 0.2, 0.11),
                        "ffe5a5" if not k.SNOW else "ecfaff",
                        10,
                    )
                if k.rng.random() < 0.29:
                    rock((v.x + u(-0.4, 0.45), v.y + u(-0.37, 0.45), -0.5), u(0.12, 0.4))


def rock(at, size=1, col=None):
    with local(at, u(0, TAU), size):
        ball(
            (0, 0, 0.13),
            (1, 0.83, 0.57),
            col or pick(["849b91", "788c82", "96a6a1", "93a390"]),
            7,
            False,
        )
        if k.SNOW:
            ball((0, 0, 0.48), (0.87, 0.72, 0.35), "fafdff", 9)


def mound(at, rx, ry, h, c="87bb5c", n=14, facets=False):
    factors = [u(0.89, 1.1) for _ in range(n)]
    with local(at):
        layers = []
        for height, rad in [
            (-0.14, 1),
            (0.19, 0.99),
            (0.49, 0.87),
            (0.78, 0.71),
            (0.94, 0.43),
            (1, 0.17),
        ]:
            layers.append(
                [
                    (
                        rx * rad * factors[j] * cos(j * TAU / n),
                        ry * rad * factors[j] * sin(j * TAU / n),
                        h * height,
                    )
                    for j in range(n)
                ]
            )
        loft(layers, c, smooth=not facets)


def tuft(at, r=1, c="73af46"):
    with local(at, u(0, TAU), r):
        for px, py, s in [(0, 0.04, 0.22), (0.11, -0.03, 0.136), (-0.14, -0.085, 0.12)]:
            ball((px, py, 0.05), (s, s, s * 1.2), c, 8)


def scatter(x, y, dx, dy, n=30, flowers=True):
    with piece("Grass and wild daisies"):
        for _ in range(n):
            pos = screen(x + u(-dx, dx), y + u(-dy, dy))
            if not siting.allowed(pos, 0.055):
                continue
            size = u(0.7, 1.1)
            if k.SNOW:
                ball(pos, (size * 0.25, size * 0.25, 0.12), "f8fffe", 10)
                continue
            if flowers and k.rng.random() < 0.42:
                for _ in range(3):
                    ball(
                        pos + V((u(-0.17, 0.17), u(-0.17, 0.17), u(0.08, 0.15))),
                        u(0.039, 0.071),
                        pick(["fffce7", "fff5af", "eaa637"]),
                        7,
                    )
            else:
                for j in range(3):
                    beam(
                        pos + V(((j - 1) * 0.054, 0, 0)),
                        pos + V(((j - 1) * 0.102, 0, 0.14 * u(0.68, 1.3))),
                        0.033,
                        pick(["93b943", "6ea047", "759b3e"]),
                    )


def broad(at, size, kind="green", detailed=False):
    wood = "79513a"
    if kind == "pine":
        pine(at, size)
        return
    with local(at, u(0, TAU), size):
        cylinder((0, 0, 0.54), 0.098, 1.08, wood, 0, 8, 0.064)
        palette = {
            "pink": BLOSSOM,
            "gold": GOLD,
            "green": GREEN,
            "jade": JADE,
            "red": MAPLE,
            "snow": ["d1e0e7", "cee3ef", "d9e8f4"],
        }.get(kind, GREEN)
        base = pick(palette)
        for j in range(3):
            a = TAU * j / 3
            beam((0, 0, 0.37), (0.44 * cos(a), 0.44 * sin(a), 0.96), 0.078, wood, 0, True)
        if kind == "pink" or detailed:
            ball((0, 0, 1.19), (0.61, 0.60, 0.65), base, 14)
            for j in range(7):
                a = j * TAU / 7
                r = u(0.33, 0.51)
                ball((0.48 * cos(a), 0.48 * sin(a), u(0.96, 1.28)), (r, r, r * 0.94), pick(palette), 10)
            for j in range(4):
                a = j * pi / 2
                ball(
                    (0.29 * cos(a), 0.29 * sin(a), u(1.38, 1.58)),
                    (0.38, 0.38, 0.32),
                    pick(PINK if kind == "pink" else palette),
                    11,
                )
            if kind == "pink":
                for j in range(26):
                    a = u(0, TAU)
                    z = u(-0.35, 0.85)
                    radius = 0.805 * (1 - 0.66 * z * z)
                    ball(
                        (radius * cos(a), radius * sin(a), 1.14 + 0.83 * z),
                        u(0.052, 0.11),
                        pick(PINK),
                        7,
                    )
        else:
            ball((0, 0, 1.1), (0.61, 0.61, 0.72), base, 10)
            for j in range(3):
                a = j * TAU / 3
                ball((0.35 * cos(a), 0.35 * sin(a), u(0.87, 1.1)), (0.4, 0.39, 0.47), base, 9)
            if k.SNOW:
                ball((0, 0, 1.48), (0.57, 0.59, 0.40), "f9ffff", 11)


def pine(at, size, c=None):
    with local(at, u(0, TAU), size):
        cylinder((0, 0, 0.46), 0.09, 0.92, "754932", 0, 7, 0.063)
        for j, (radius, level, hei) in enumerate(
            [(0.57, 0.35, 0.94), (0.47, 0.80, 0.94), (0.34, 1.23, 0.91)]
        ):
            cylinder((0, 0, level + hei / 2), radius, hei, c or pick(PINE), 0.034, 10, 0.045)
            if k.SNOW:
                cylinder(
                    (0, 0, level + 0.21 + hei * 0.45),
                    radius * 0.96,
                    0.91 * hei,
                    "f6fbff",
                    0.028,
                    10,
                    0.038,
                )


def grove(x, y, dx, dy, n, size=1, kind="mix", elevation=0):
    with piece("Grove · " + kind):
        for j in range(n):
            a = u(0, TAU)
            r = u(0.1, 1) ** 0.55
            pos = screen(x + dx * r * cos(a), y + dy * r * sin(a), elevation)
            if kind == "mix":
                mode = pick(["green", "pine", "jade", "pine"])
            elif kind == "autumn":
                mode = pick(["red", "red", "gold", "pine"])
            else:
                mode = kind
            s = u(0.59, 1.12) * size
            target = siting.place(
                pos, s * (0.50 if mode == "pine" else 0.59), 1.12 * s, "tree", size * 1.66
            )
            if target is None:
                continue
            broad(target, s, mode)
            if j % 3 == 2:
                tuft(target, u(0.64, 1.18), "6b923c")


def ridges(spots):
    collection("02 Hills")
    for x, y, sz, h, snow in spots:
        siting.reserve(screen(x, y), sz * 0.895)
        with piece("Ridge", screen(x, y, -0.75)):
            shade = pick(["487e78", "488072", "33695a", "367661", "6d9454"])
            if k.SNOW:
                shade = pick(["7294b5", "689ba8", "9bb5c7"])
            if k.DUSK:
                shade = pick(["68587b", "586082"])
            mound((0, 0, 0), sz, sz * 0.89, h, shade, 13, True)
            if snow:
                mound((0, 0, h * 0.64), sz * 0.67, sz * 0.62, h * 0.46, "f5fbff", 13, True)
            for _ in range(20):
                a = u(-pi * 0.92, -pi * 0.08)
                r = u(0.63, 1.04)
                pos = (
                    r * sz * cos(a),
                    r * sz * 0.93 * sin(a),
                    h * max(0.22, min(0.84, 1.87 - 1.52 * r)),
                )
                if (
                    not k.COMPACT
                    and k.ZONE == 0
                    and abs(pos[0] + screen(x, y).x - screen(77, 11.9).x) < 1.25
                ):
                    continue
                if (
                    not k.COMPACT
                    and k.ZONE == 3
                    and abs(pos[0] + screen(x, y).x - screen(93, 19).x) < 1.17
                ):
                    continue
                pine(pos, u(0.41, 0.86), pick(PINE + JADE) if not k.SNOW else None)


def terraces(pos, width, rows, direction, colors=None):
    with piece("Tea garden", pos, radians(direction)):
        colors = colors or ["9aca37", "c4db50", "a4ce42"]
        for j in range(rows):
            y = 0.58 * j
            length = width - j * 0.14
            box((0, y, 0.065 + j * 0.065), (length, 0.62, 0.13 + j * 0.13), "8eae39", 0.055)
            box((0, y, 0.2 + j * 0.13), (length - 0.12, 0.44, 0.18), colors[j % len(colors)], 0.075)
            for i in range(1, 9):
                x = length * (i / 9 - 0.5)
                ball((x, y, 0.24 + j * 0.13), (length * 0.077, 0.20, 0.095), colors[j % len(colors)], 8)
