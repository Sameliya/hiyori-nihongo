"""Hand-modelled close-ups for the last snowbound stops and the little theatre.

Coordinates use the same stage as letters. Ribbons, embroidery, footprints, glass
reflections and shadows are all solid pieces of the model. No text or images.
"""

from math import cos, sin, pi, radians
import kit as k
import land
import letters
import rail
from kit import ball, beam, box, cylinder, local, piece, stroke, u, pick
from letters import PAPER, RED, BLUE, WOOD, INK, setting, shop

TAU = 2 * pi
FRONT = (pi / 2, 0, 0)
SIDE = (0, pi / 2, 0)
PLUM, DARK, CREAM = "743748", "24374a", "fff9e9"
GOLD, HONEY, BRASS, COPPER = "ffbd43", "e59639", "db9541", "ae5d3c"
MINT, JADE, TEAL, SEA = "9fdabd", "347d6c", "1e635e", "47a4b2"
CORAL, ROSE, PEACH, PINK = "e45942", "bd3446", "fca17e", "f695a0"
SNOW, ICE, POOL = "fcfcf6", "c2dceb", "448daa"
OAK, NUT, MAPLE = "e4ae70", "6e4538", "a66342"
FACE, HAIR = "ffd7ac", "432d30"


def ellipse(point, rx, ry, color, depth=0.028, turn=0):
    """Small oval of darker pigment where an object touches a flat surface."""
    ball(point, (rx, ry, depth), color, 16, rot=turn)


def ring(p, radius, wire, color, rot=0, n=32):
    """Circular hoop in local xy. The seam is welded for a clean outline."""
    sides = 8
    vertices, faces = [], []
    for i in range(n):
        a = TAU * i / n
        for j in range(sides):
            b = TAU * j / sides
            r = radius + wire * cos(b)
            vertices.append((r * cos(a), r * sin(a), wire * sin(b)))
            r0 = i * sides
            r1 = (i + 1) % n * sides
            t = (j + 1) % sides
            faces.append((r0 + j, r1 + j, r1 + t, r0 + t))
    with local(p, rot):
        k.mesh(vertices, faces, color, smooth=True)


def cord(nodes, width, color, smoothness=4):
    stroke(k.loop(nodes, smoothness, False), width, color, rounded=True)


def wheel(x, y, z, r, depth, color, b=0.012, n=36):
    cylinder((x, y, z), r, depth, color, b, n, rot=FRONT)


def faceted_plant(p, size, pot=CORAL):
    with local(p, 0, size):
        cylinder((0, 0, 0.27), 0.3, 0.54, pot, 0.018, 16, 0.42)
        cylinder((0, 0, 0.51), 0.45, 0.12, pot, 0.02)
        cylinder((0, 0, 0.57), 0.38, 0.04, NUT)
        for j in range(11):
            a = j * 2.4
            reach = 0.34 if j < 7 else 0.15
            with local((0, 0, 0.57), a):
                ball(
                    (reach, 0, 0.11 + 0.024 * j),
                    (0.115, 0.15, 0.44),
                    [JADE, MINT, "649c50", "80b554"][j % 4],
                    8,
                    False,
                    (0, 1.25 if j < 7 else 0.53, 0),
                )


def timber(counter_z, gap=0.74, hues=("c78254", "dc995e", "e9ae6a", "da955d")):
    with piece("Counter · joined planks"):
        box((0, 0, counter_z - 0.28), (14, 13, 0.36), WOOD)
        for i in range(-9, 10):
            box(
                (0, i * gap, counter_z - 0.06),
                (14, gap - 0.014, 0.12),
                hues[(i + 12) % len(hues)],
                0.014,
            )


def snowbank(p, s):
    with local(p, 0, s):
        for dx in [-0.66, -0.13, 0.46]:
            ball((dx, 0.06, 0.06), (u(0.55, 0.74), u(0.44, 0.65), u(0.24, 0.46)), SNOW, 10)


def blossom(x, y, z, scale, petals, heart):
    with local((x, y, z), 0, scale):
        for j in range(5):
            with local(rot=j * TAU / 5):
                ball((0.24, 0, 0.02), (0.255, 0.175, 0.09), petals, 10)
        ball((0, 0, 0.095), (0.14, 0.14, 0.067), heart, 12)


def parcel(x, y, z, angle, size, cover, ribbon):
    with local((x, y, z), radians(angle), size):
        box((0, 0, 0.26), (1.56, 1.16, 0.51), cover, 0.035)
        box((0, 0, 0.43), (1.59, 1.18, 0.06), NUT, 0.012)
        box((0, 0, 0.55), (1.63, 1.23, 0.22), cover, 0.038)
        box((0, 0, 0.34), (0.125, 1.252, 0.68), ribbon, 0.012)
        box((0, 0, 0.345), (1.65, 0.126, 0.681), ribbon, 0.012)
        for sign in (-1, 1):
            with local(rot=0 if sign == 1 else pi):
                cord(
                    [
                        (0, 0, 0.69),
                        (0.22, 0.056, 0.88),
                        (0.42, 0.09, 0.83),
                        (0.33, 0.068, 0.69),
                        (0, 0, 0.71),
                    ],
                    0.072,
                    ribbon,
                )
                stroke([(0, 0, 0.70), (0.12, -0.22, 0.70), (0.4, -0.4, 0.692)], (0.09, 0.032), ribbon)
        ball((0, 0, 0.743), (0.13, 0.14, 0.1), ribbon)


def day_79():
    timber(0.63)
    with piece("Shop · shelves and winter noren"):
        box((0, 4, 2), (15, 0.16, 10), "efd6a3")
        box((0, 3.55, 1.35), (11, 1.05, 1.64), NUT)
        for z in [1.05, 2.02]:
            box((0, 3.12, z), (11, 1.28, 0.1), OAK, 0.025)
            for i in range(9):
                x = (i - 4) * 1.28
                box(
                    (x, 3.03, z + 0.35),
                    (1.13, 0.78, 0.51),
                    [TEAL, "c05b4f", "698958"][(i + int(z)) % 3],
                    0.06,
                )
                box((x, 3.03, z + 0.635), (1.15, 0.82, 0.112), PAPER, 0.025)
                for dz in [0.18, 0.38]:
                    box((x, 2.63, z + dz), (0.98, 0.036, 0.024), GOLD)
        for i in range(6):
            x = (i - 2.5) * 1.76
            box((x, 2.34, 3.76), (1.72, 0.072, 1.88), JADE if i % 2 else TEAL, 0.03)
            for z in (2.9, 3.0):
                box((x, 2.295, z), (1.7, 0.024, 0.031), PAPER)
    with piece("Lacquered tray · plum and leaf confections", (-1.36, -0.91, 0.64), -0.175):
        ellipse((0.1, 0, 0), 2.44, 1.74, "af6843")
        box((0, 0, 0.12), (4.14, 2.91, 0.21), PLUM, 0.048)
        box((0, 0, 0.239), (4.02, 2.79, 0.08), PAPER, 0.03)
        for s in [-1, 1]:
            box((0, 1.387 * s, 0.35), (4.12, 0.146, 0.51), RED, 0.03)
            box((0, 1.387 * s, 0.61), (4.13, 0.15, 0.04), NUT, 0.008)
            box((1.991 * s, 0, 0.36), (0.14, 2.72, 0.54), RED, 0.024)
            box((1.991 * s, 0, 0.636), (0.13, 2.72, 0.032), NUT)
            box((s * 0.65, 0, 0.408), (0.045, 2.65, 0.29), OAK)
        box((0, 0, 0.407), (3.91, 0.05, 0.27), OAK)
        for j in range(6):
            with local(((j % 3 - 1) * 1.3, (j // 3 - 0.5) * 1.31, 0.3), j * 0.68):
                cylinder((0, 0, 0.014), 0.53, 0.065, "edbf8c", n=16)
                if j in (0, 4):
                    ball((0, 0, 0.23), (0.476, 0.476, 0.285), PINK, 16)
                    blossom(0, 0, 0.42, 1.04, "ffbdc4", GOLD)
                elif j in (2, 3):
                    ball((0, 0, 0.245), (0.48, 0.48, 0.29), "92c472", 16)
                    for side in [-1, 1]:
                        ball((side * 0.15, 0, 0.46), (0.14, 0.32, 0.068), JADE, 10, rot=-side * 0.52)
                    ball((0, 0.18, 0.54), 0.086, CORAL)
                else:
                    ball((0, 0, 0.25), (0.476, 0.476, 0.315), CREAM, 16)
                    blossom(0, 0.02, 0.51, 0.58, PEACH, CORAL)
    with piece("Gift boxes and gold mizuhiki"):
        for i, c in enumerate(["417599", PEACH, CORAL]):
            parcel(2.28, 0.6, 0.64 + i * 0.75, 6 - i * 4, 1.12, c, GOLD if i == 2 else PAPER)
        parcel(1.96, -1.34, 0.64, 10, 1.46, TEAL, "+ffd267")
        parcel(-3.22, 1.49, 0.65, -5, 1.17, "d05c6a", PAPER)
        parcel(-3.17, 1.49, 1.45, 3, 1.17, PLUM, GOLD)
    with piece("Wrapping bench · paper spool, plum blossom and trailing silk"):
        for x, y, s, col in [(3.86, 1.26, 1.23, TEAL), (3.74, 0.44, 0.91, ROSE)]:
            with local((x, y, 0.63), 0, s):
                cylinder((0, 0, 0.4), 0.305, 0.66, col, n=32)
                for z in [0.06, 0.75]:
                    cylinder((0, 0, z), 0.398, 0.09, PAPER, 0.012, 32)
                cylinder((0, 0, 0.8), 0.104, 0.035, NUT, n=20)
        stroke(
            [
                (3.73, 0.1, 0.66),
                (4, -0.28, 0.66),
                (3.9, -1.62, 0.66),
                (3.3, -2.35, 0.66),
                (1.5, -2.72, 0.66),
                (0.85, -3.34, 0.66),
            ],
            (0.125, 0.032),
            ROSE,
        )
        for j in range(3):
            blossom(-0.5 + j * 0.57, -2.9 - 0.12 * j, 0.69, 0.43, [CREAM, PINK, PAPER][j], BRASS)
        faceted_plant((-0.31, 1.82, 0.638), 1.23, POOL)
    return 34, 1.43


def face(p, hair=HAIR, coiffure="bob", cap=None, angle=0, tilt=0):
    with local(p, (tilt, 0, angle)):
        ball((0, 0.125, 0.04), (0.587, 0.49, 0.583), hair, 18)
        ball((0, -0.013, -0.025), (0.517, 0.482, 0.503), FACE, 20)
        for sign in (-1, 1):
            ball((sign * 0.507, 0, -0.07), (0.096, 0.115, 0.13), FACE)
            ball((sign * 0.195, -0.461, -0.052), (0.043, 0.031, 0.065), INK)
            ball((sign * 0.307, -0.394, -0.161), (0.083, 0.024, 0.039), "fa9d87", 10, rot=sign * 0.56)
            if coiffure == "bob":
                ball((sign * 0.46, -0.038, 0.005), (0.126, 0.286, 0.443), hair, 14)
            else:
                ball((sign * 0.444, -0.076, 0.21), (0.111, 0.28, 0.215), hair, 12)
        stroke(
            [(-0.054, -0.469, -0.163), (0, -0.475, -0.183), (0.054, -0.469, -0.163)],
            0.02,
            NUT,
            rounded=True,
        )
        ball((-0.145, -0.27, 0.324), (0.413, 0.249, 0.159), hair, 16, rot=(0, -0.39, 0.18))
        ball((0.294, -0.231, 0.31), (0.214, 0.224, 0.138), hair, 14, rot=(0, 0.43, 0.04))
        if coiffure == "ponytail":
            ball((0, 0.498, 0.213), 0.188, ROSE, 12)
            ball((0, 0.662, 0.092), (0.232, 0.234, 0.346), hair, 14, rot=(0.77, 0, 0))
        if cap:
            ball((0, 0.045, 0.443), (0.596, 0.558, 0.382), cap, 20)
            cylinder((0, 0.03, 0.365), 0.627, 0.165, cap, 0.052, n=24)
            ball((0, 0.082, 0.85), 0.168, CREAM, 14)
            for i in range(9):
                a = pi * (1.1 + i * 0.10)
                box(
                    (0.626 * cos(a), 0.03 + 0.626 * sin(a), 0.364),
                    (0.036, 0.02, 0.096),
                    PAPER,
                    0.008,
                    rot=a + pi / 2,
                )


def traveller(p, angle, size, coat, scarf, hat, wave=False):
    with piece(
        "Platform · waving goodbye" if wave else "Platform · sister with suitcase", p, angle, size
    ):
        ellipse((0.055, 0.05, 0.018), 0.816, 0.4, "a88976")
        for s in [-1, 1]:
            x = 0.211 * s
            cylinder((x, 0, 0.478), 0.133, 0.71, DARK, n=14)
            cylinder((x, 0, 0.284), 0.158, 0.26, NUT, 0.02)
            box((x, -0.084, 0.125), (0.331, 0.535, 0.214), NUT, 0.083)
            box((x, -0.097, 0.04), (0.34, 0.553, 0.08), INK, 0.025)
        cylinder((0, 0, 1.079), 0.494, 1.03, coat, 0.053, 20, 0.326)
        cylinder((0, 0, 0.605), 0.5, 0.081, coat, 0.028, 20, 0.491)
        for i in range(3):
            ball((0, -0.475 + i * 0.039, 0.744 + i * 0.237), 0.041, GOLD, 10)
        if wave:
            arms = [
                [(-0.282, 0, 1.44), (-0.516, -0.079, 1.15), (-0.442, -0.215, 0.828)],
                [(0.298, 0, 1.43), (0.718, -0.124, 1.51), (0.862, -0.221, 1.963)],
            ]
        else:
            arms = [
                [(-0.291, 0.03, 1.438), (-0.48, -0.059, 1.163), (-0.527, -0.23, 0.85)],
                [(0.318, 0, 1.48), (0.548, 0.086, 1.282), (0.765, 0.088, 1.243)],
            ]
        for a, b, c in arms:
            ball(b, 0.159, coat)
            stroke([a, b, c], 0.328, coat, rounded=True)
            ball(c, (0.145, 0.143, 0.168), PAPER)
        cylinder((0, 0, 1.532), 0.434, 0.231, scarf, 0.064, 22)
        box((-0.223, -0.425, 1.273), (0.23, 0.097, 0.595), scarf, 0.047, (0, 0.185, 0))
        for j in (1.08, 1.14):
            box((-0.265, -0.48, j), (0.21, 0.013, 0.025), PAPER, rot=(0, 0.18, 0))
        face((0, 0, 2.095), HAIR if wave else NUT, "bob", hat, 0.09 if wave else -0.17)
        if not wave:
            with local((1.006, 0.086, 0), 0.175):
                for dx in [-0.269, 0.269]:
                    ball((dx, 0, 0.077), 0.073, INK)
                box((0, 0, 0.578), (0.893, 0.477, 0.909), MAPLE, 0.075)
                for dx in [-0.265, 0.265]:
                    box((dx, 0, 0.577), (0.072, 0.494, 0.93), NUT, 0.012)
                    box((dx, -0.256, 0.773), (0.106, 0.045, 0.102), GOLD, 0.012)
                stroke(
                    [(-0.243, 0, 1.008), (-0.243, 0, 1.22), (0.198, 0, 1.22), (0.198, 0, 1.008)],
                    0.069,
                    INK,
                )
                box((0.017, -0.25, 0.535), (0.245, 0.038, 0.16), PAPER, 0.007, -0.204)


def day_80():
    setting("otaru", snow=True)
    with piece("Sea-green siding in the snow", (0, 2.35, 0.079), 0.038):
        with local(scale=2.22):
            rail.carriage(-1.33, TEAL, "9ac5cc", CREAM)
            rail.carriage(2.6, TEAL, "9ac5cc", CREAM)
        box((0, -0.7, 0.255), (18, 1, 0.22), DARK)
    with piece("Platform · tiles and safety studs"):
        box((0, -2.49, 0.202), (15, 6.62, 0.405), "d9bf99")
        for i in range(-7, 9):
            box((i * 0.748, -2.26, 0.409), (0.01, 6, 0.01), "b49880")
        for j in range(7):
            box((0, 0.69 - j * 0.79, 0.41), (14, 0.015, 0.008), "ac9377")
        box((0, 0.51, 0.435), (12, 0.365, 0.06), GOLD, 0.01)
        for i in range(65):
            box(((i - 32) * 0.15, 0.51, 0.474), (0.052, 0.227, 0.022), "ffe584", 0.007)
    with piece("Signal posts and overhang"):
        for x in [-4.04, 3.98]:
            box((x, 0.65, 2.82), (0.27, 0.27, 5.25), BLUE, 0.039)
            box((x, 0.65, 0.81), (0.46, 0.45, 0.802), "617d86", 0.045)
            for j, col in enumerate([GOLD, INK, GOLD]):
                box((x, 0.65, 1.866 + j * 0.201), (0.29, 0.29, 0.203), col)
            beam((x, 0.65, 3.28), (x * 0.66, 0.65, 4.375), 0.174, BLUE)
        box((0, 0.64, 4.44), (12, 0.56, 0.27), BLUE, 0.028)
        for x in (-2.4, 0.1, 2.6):
            box((x, 0.306, 4.39), (1.88, 0.161, 0.149), "+ffedba", 0.023)
    traveller((-1.45, -1.28, 0.441), 0.54, 1.18, CORAL, CREAM, GOLD, True)
    traveller((0.922, -0.736, 0.441), -0.475, 1.14, BLUE, PINK, TEAL)
    with piece("Platform bench and winter baggage", (-3.859, -1.474, 0.416), 0.18):
        for x in [-0.59, 0.59]:
            box((x, 0, 0.29), (0.092, 0.522, 0.58), BLUE)
            box((x, 0.316, 0.896), (0.085, 0.11, 0.736), BLUE)
        for i in range(3):
            box((0, -0.22 + i * 0.228, 0.626), (1.675, 0.204, 0.106), OAK, 0.02)
            box((0, 0.354, 0.829 + i * 0.169), (1.675, 0.111, 0.146), MAPLE, 0.015)
        parcel(0.143, -0.02, 0.71, -7, 0.665, ROSE, CREAM)
    with piece("Snow at the platform edge"):
        for side in [-1, 1]:
            snowbank((side * 3.9, -3.99, 0.403), 1.24)
    return 13, 2.055


def leg_stand(p, size, wood=OAK):
    """Brass collar, working traverse joint and telescoping legs."""
    with local(p, 0.33, size):
        for j in range(3):
            with local(rot=j * TAU / 3):
                beam((0, -1.18, 0), (0, -0.162, 2.15), 0.099, INK)
                for s in [-1, 1]:
                    beam((s * 0.075, -0.85, 0.72), (s * 0.075, -0.15, 2.171), 0.114, wood, 0.014)
                for z in [0.782, 1.879]:
                    box((0, -1.2 + 0.49 * z, z), (0.31, 0.189, 0.142), BLUE, 0.014, (-0.44, 0, 0))
                beam((0, -0.735, 1.024), (0, 0, 0.94), 0.055, BRASS)
                ball((0, -1.154, 0.066), 0.095, INK)
        cylinder((0, 0, 2.12), 0.317, 0.22, DARK, 0.03, 24)
        cylinder((0, 0, 2.26), 0.295, 0.086, BRASS, 0.012, 24)
        cylinder((0, 0, 2.397), 0.129, 0.262, BLUE, 0.021, 20)


def day_81():
    k.SNOW = k.DUSK = True
    with piece("Midnight · northern sky"):
        box((0, 10, 1), (26, 0.08, 16), "182743")
        for i in range(58):
            x, z = u(-5, 5), u(-1, 2.72)
            r = u(0.011, 0.037)
            wheel(x, 8.1, z, r, 0.021, "+fff1b3", 0, 8)
            if i % 5 == 1:
                box((x, 8.096, z), (0.024, 0.036, 0.202), "+ffdfa4")
                box((x, 8.096, z), (0.139, 0.036, 0.024), "+ffdfa4")
        wheel(-3.15, 7.86, 1.486, 0.505, 0.087, "+ffeba6")
        wheel(-2.968, 7.736, 1.616, 0.432, 0.067, "182743")
        for j in range(17):
            ball(
                (-5.65 + j * 0.722, 6.55, -0.707),
                (1.09, 0.65, u(1.17, 1.91)),
                pick(["2d4158", "2a465c", "354d66"]),
                10,
                False,
            )
    with piece("Lamp reflections in the canal"):
        box((0, 0, -0.127), (18, 15, 0.233), "235070")
        box((0, 4.23, 0.12), (17, 3.41, 0.24), "94bad3")
        box((0, 2.9, 0.255), (16, 0.917, 0.123), ICE)
        for j in range(52):
            box(
                (u(-4.55, 4.55), u(-1.98, 2.237), 0.004),
                (u(0.104, 0.837), 0.052, 0.007),
                pick(["4b7c9b", "619cac", "2c6c8c"]),
            )
        for x in (-3.12, 2.66, 3.89):
            for j in range(10):
                box(
                    (x + u(-0.231, 0.248), 1.76 - 0.318 * j, 0.019),
                    (u(0.127, 0.55), 0.068, 0.02),
                    "+ffb751",
                )
    for i in range(4):
        shop(0.644 + i * 1.512, 3.702, 0.818, 3 - 2 * i, BLUE, pick([PAPER, WOOD]), 1)
    with piece("Stone arch · snowy parapet", (-2.756, 2.32, 0.089), -0.042):
        # The underside of each voussoir follows the same ellipse as its neighbours.
        for i in range(17):
            rows = []
            for a in (pi * i / 17, pi * (i + 1) / 17):
                xi = 2.307 * cos(a)
                lo = 0.065 + 0.862 * sin(a)
                rows.append([(xi, -0.3, lo), (xi, -0.3, 1.313), (xi, 0.3, 1.313), (xi, 0.3, lo)])
            k.loft(rows, "627893" if i % 2 else "697f95", 0.012)
        box((0, 0, 1.294), (4.953, 0.685, 0.173), "34475b", 0.012)
        box((0, 0, 1.425), (4.941, 0.586, 0.19), ICE, 0.034)
        for x in [-1.23, 1.35]:
            cylinder((x, 0, 1.883), 0.049, 0.831, DARK)
            cylinder((x, 0, 2.296), 0.188, 0.424, "+ffb846", n=8, r2=0.235)
            cylinder((x, 0, 2.62), 0.291, 0.242, BLUE, n=8, r2=0.064)
    with piece("Wooden lookout"):
        for i in range(8):
            box(
                (0, -1.794 - i * 0.613, 0.187),
                (14, 0.605, 0.387),
                "56434a" if i % 2 else "764a41",
                0.016,
            )
        for x in [-3.92, -2.58, 2.726, 4.09]:
            box((x, -1.576, 0.72), (0.185, 0.197, 0.86), NUT, 0.012)
        box((0, -1.557, 1.056), (15, 0.179, 0.121), NUT)
        box((0, -1.56, 1.166), (15, 0.22, 0.116), ICE, 0.024)
        for s in [-1, 1]:
            snowbank((s * 4.013, -2.13, 0.41), 0.966)
    with piece("Stargazer · brass and enamel refractor", (-0.314, -2.41, 0.405)):
        leg_stand((0, 0, 0), 1.04)
        wheel(0, -0.04, 2.59, 0.234, 0.445, BRASS, 0.023)
        with local((0, 0, 2.786), (0, -0.421, -0.252)):
            for x, r, h, col in [
                (-1.957, 0.155, 0.353, INK),
                (-1.84, 0.187, 0.071, BRASS),
                (-1.54, 0.142, 0.554, BRASS),
                (-1.29, 0.263, 0.252, DARK),
                (-0.91, 0.279, 0.624, OAK),
                (0.34, 0.375, 2.17, PAPER),
                (1.365, 0.443, 0.27, BRASS),
                (1.715, 0.482, 0.51, TEAL),
                (1.983, 0.498, 0.083, GOLD),
                (2.028, 0.428, 0.064, INK),
                (2.067, 0.352, 0.027, POOL),
            ]:
                cylinder((x, 0, 0), r, h, col, 0.014, 32, rot=SIDE)
            for x in [-0.674, 0.743]:
                cylinder((x, 0, 0), 0.406, 0.078, BRASS, 0.009, 32, rot=SIDE)
            for x in [-0.225, 0.31]:
                box((x, 0, 0.463), (0.086, 0.14, 0.226), BRASS)
            cylinder((0.051, 0, 0.596), 0.108, 0.94, TEAL, 0.009, 24, rot=SIDE)
            cylinder((0.522, 0, 0.596), 0.137, 0.151, GOLD, 0.012, 24, rot=SIDE)
            ball((2.088, -0.117, 0.162), (0.036, 0.068, 0.085), CREAM)
    with piece("Wax lantern and rolled star charts", (2.935, -2.927, 0.41), 0.021):
        cylinder((0, 0, 0.082), 0.522, 0.165, RED, 0.034, 24)
        cylinder((0, 0, 0.591), 0.328, 0.851, "+ffda76", 0.038, 24)
        for s in [-1, 1]:
            cylinder((s * 0.407, 0, 0.633), 0.036, 1.019, DARK, n=8)
            ball((s * 0.407, 0, 1.029), 0.08, GOLD)
        cylinder((0, 0, 1.102), 0.479, 0.275, RED, 0.022, 24, 0.23)
        cylinder((0, 0, 1.289), 0.247, 0.141, ROSE, 0.022, 24)
        ring((0, 0, 1.507), 0.215, 0.036, DARK, FRONT, 18)
        for j in range(2):
            cylinder(
                (-1, -0.201 - j * 0.299, 0.178), 0.147, 1.286, CREAM, 0.012, 16, rot=(0, pi / 2, 0.306)
            )
            cylinder(
                (-1, -0.201 - j * 0.299, 0.178), 0.158, 0.179, BRASS, 0.012, 16, rot=(0, pi / 2, 0.306)
            )
    return 13, 1.763


def day_83():
    setting("gunma", snow=True)
    with piece("Snowdrifts and the winter stream"):
        box((0, 0, 0.038), (17, 5.39, 0.066), "67b9c4")
        for i in range(43):
            box(
                (u(-5, 5), u(-2.41, 2.41), 0.077),
                (u(0.21, 1.04), 0.053, 0.011),
                pick([ICE, CREAM, "409aad"]),
            )
        for s in [-1, 1]:
            box((0, s * 4.936, 0.165), (16, 4.94, 0.351), SNOW, 0.045)
            for i in range(18):
                x = -6.33 + i * 0.75
                y = s * u(2.04, 2.55)
                ball((x, y, 0.123), (0.53, 0.46, 0.304), "7895a1", 9, False)
                ball((x, y, 0.318), (0.511, 0.431, 0.219), SNOW, 10)
        for x, y, z in [(-3, -1.19, 0.064), (3.32, 0.6, 0.04), (2.21, -1.06, -0.086)]:
            ball((x, y, z), (0.6, 0.37, 0.335), "627381", 10, False)
            ball((x, y, z + 0.253), (0.526, 0.312, 0.241), SNOW, 12)
    shop(-2.271, 3.985, 1.23, 11, INK, PAPER, 1, True)
    shop(3.874, 4.217, 1.06, -11, INK, PEACH, 1, True)
    with piece("Spruce, pine, rowan fruit"):
        for x, y, s in [
            (-3.9, 2.859, 1.842),
            (-3.23, 2.977, 1.23),
            (-0.855, 3.475, 1.218),
            (4.259, 2.882, 1.431),
            (3.595, 2.705, 0.981),
        ]:
            land.pine((x, y, 0.31), s)
        for s in [-1, 1]:
            for j in range(8):
                x, y = s * u(3.5, 4.67), u(-3.81, -2.601)
                z = u(0.938, 2.58)
                beam((s * 4.61, -3.365, 0.31), (x, y, z), 0.048, NUT, round=True)
                for d in range(3):
                    ball((x + u(-0.115, 0.115), y, z + u(-0.046, 0.131)), u(0.054, 0.119), RED, 10)
            snowbank((s * 4.04, -3.135, 0.36), 1.221)
    with piece("Carpenter's bridge · cambered deck and handrails", (0.031, 0, 0), -0.358):

        def arch(t, lat=0, h=0):
            return (lat * (1.59 - 0.561 * t), -3.323 + t * 6.646, 0.506 + 0.76 * sin(pi * t) + h)

        k.loft(
            [
                [
                    arch(i / 32, side, h)
                    for side, h in [(-1, -0.017), (-1, 0.091), (1, 0.091), (1, -0.017)]
                ]
                for i in range(33)
            ],
            ICE,
        )
        for i in range(32):
            t = (i + 0.5) / 32
            w = 3.207 - 1.122 * t
            tilt = 0.33 * cos(pi * t)
            box(arch(t, 0, -0.128), (w, 0.226, 0.265), MAPLE, 0.017, rot=(tilt, 0, 0))
            if i % 2 == 1:
                for side in [-1, 1]:
                    left = 1 if i % 4 == 1 else -1
                    footprint = arch(t, side * 0.371 + left * 0.062, 0.093)
                    with local(footprint, (tilt, 0, -0.02 * side + 0.18 * left)):
                        ellipse((0, 0, 0.003), 0.082, 0.146, "829baa", 0.009)
                        ellipse((0, 0.039, 0.014), 0.062, 0.081, "b2cddd", 0.01)
            if i % 4 == 0:
                for side in [-1, 1]:
                    box(arch(i / 32, side, 0.388), (0.151, 0.151, 1.264), RED, 0.016)
                    box(arch(i / 32, side, 0.974), (0.189, 0.19, 0.19), NUT, 0.016)
                    ball(arch(i / 32, side, 1.105), (0.148, 0.153, 0.092), SNOW, 10)
        for side in [-1, 1]:
            for high, sz, col in [
                (-0.173, 0.208, NUT),
                (0.361, 0.078, RED),
                (0.828, 0.141, RED),
                (0.939, 0.122, SNOW),
            ]:
                stroke([arch(j / 32, side, high) for j in range(33)], sz, col)
            for t in [0, 1]:
                with local(arch(t, side, 0.021)):
                    box((0, 0, 0.671), (0.276, 0.276, 1.342), RED, 0.029)
                    for z in [0.185, 0.987, 1.26]:
                        box((0, 0, z), (0.326, 0.326, 0.094), NUT, 0.012)
                    cylinder((0, 0, 1.45), 0.184, 0.181, BRASS, n=18, r2=0.073)
                    ball((0, 0, 1.649), 0.156, GOLD, 14)
                    ball((0, 0, 1.747), (0.16, 0.154, 0.112), SNOW, 12)
    with piece("An interviewer's cassette deck", (2.544, -3.643, 0.372), 0.172):
        box((0, 0, 0.357), (2.502, 1.54, 0.636), NUT, 0.044)
        box((0, 0, 0.705), (2.639, 1.638, 0.141), OAK, 0.03)
        box((0, 0, 0.965), (1.991, 1.192, 0.385), BLUE, 0.093)
        box((0, 0, 1.137), (1.86, 1.083, 0.082), "d4ddd8", 0.026)
        box((-0.253, 0, 1.2), (1.09, 0.724, 0.056), DARK, 0.026)
        box((-0.253, 0.055, 1.234), (0.958, 0.38, 0.031), NUT, 0.012)
        for x in [-0.522, 0.022]:
            ring((x, 0.052, 1.259), 0.109, 0.034, PAPER, n=18)
        for i in range(5):
            box((0.421 + 0.091 * i, 0.031, 1.19), (0.037, 0.796, 0.038), BLUE)
            box(
                (-0.68 + 0.215 * i, -0.519, 1.184),
                (0.174, 0.18, 0.173),
                CORAL if i == 0 else INK,
                0.024,
            )
        for x in [-0.747, 0.747]:
            wheel(x, -0.614, 0.96, 0.091, 0.068, DARK)
    return 26, 1.406


def pennants(y, z, width, dip, count):
    def point(t):
        return (width * (t - 0.5), y, z + dip * (2 * t - 1) ** 2)

    stroke([point(i / 32) for i in range(33)], 0.032, DARK, rounded=True)
    for i in range(count):
        p = point((i + 0.5) / count)
        a = point((i + 0.15) / count)
        b = point((i + 0.85) / count)
        tip = (p[0] + 0.084, y - 0.051, p[2] - 0.417)
        k.mesh([a, tip, b], [(0, 1, 2)], [CORAL, PAPER, POOL, GOLD][i % 4])


def runner(receiving):
    primary, accent = (TEAL, PEACH) if receiving else (CORAL, GOLD)
    with local((0.029, 0, 1.08), (0, 0.211, 0)):
        cylinder((0, 0, 0.213), 0.334, 0.698, primary, 0.057, 18, 0.293)
        cylinder((0, 0, -0.104), 0.347, 0.086, PAPER, 0.02)
        cylinder((0, 0, 0.457), 0.326, 0.111, accent, 0.018)
        ball((0, 0, -0.212), (0.359, 0.316, 0.223), DARK, 14)
        face(
            (0.031, -0.025, 1.046),
            NUT if receiving else HAIR,
            "ponytail" if receiving else "short",
            None,
            0.779 if receiving else 0.925,
            -0.037,
        )
        with local((0.031, -0.025, 1.046), 0.779 if receiving else 0.925):
            cylinder((0, 0.026, 0.32), 0.595, 0.114, PAPER, 0.028, 24)
            cylinder((0, 0.026, 0.315), 0.603, 0.044, accent, 0.009, 24)
            if not receiving:
                ball((0, 0.064, 0.398), (0.572, 0.543, 0.277), primary, 17)
                ball((0, -0.477, 0.297), (0.465, 0.405, 0.057), primary, 18)
    knees = (
        [(-0.398, 0.166, 0.547), (0.369, -0.108, 0.756)]
        if receiving
        else [(-0.484, -0.161, 0.658), (0.41, 0.101, 0.641)]
    )
    feet = (
        [(-0.866, 0.165, 0.835), (0.39, -0.176, 0.237)]
        if receiving
        else [(-0.963, -0.122, 0.87), (0.691, 0.081, 0.171)]
    )
    for (x, y, z), foot in zip(knees, feet):
        hip = (0, y, 0.916)
        knee = (x, y, z)
        beam(hip, knee, 0.268, DARK, 0.025, True)
        ball(knee, 0.138, DARK)
        beam(knee, foot, 0.206, DARK, 0.026, True)
        with local(foot, (0, 1.121 if x < 0 else 0.142, 0)):
            box((0.087, 0, -0.03), (0.457, 0.266, 0.203), CREAM, 0.075)
            box((0.079, 0, -0.125), (0.484, 0.279, 0.077), accent, 0.031)
            for j in (0, 1):
                box(
                    (0.143 + j * 0.066, -0.13, -0.041),
                    (0.029, 0.025, 0.129),
                    primary,
                    0.01,
                    (0, -0.31, 0),
                )
    if receiving:
        arms = [
            ((0, -0.234, 1.536), (-0.404, -0.317, 1.394), (-0.866, -0.365, 1.35)),
            ((0.247, 0.146, 1.465), (0.682, 0.145, 1.216), (1, 0.11, 1.668)),
        ]
    else:
        arms = [
            ((0.078, 0.088, 1.487), (-0.4, 0.114, 1.402), (-0.777, 0.11, 1.136)),
            ((0.072, -0.234, 1.469), (0.489, -0.441, 1.314), (0.912, -0.376, 1.337)),
        ]
    for shoulder, elbow, wrist in arms:
        beam(shoulder, elbow, 0.269, primary, 0.027, True)
        ball(elbow, 0.127, primary)
        beam(elbow, wrist, 0.222, primary, 0.016, True)
        ball(wrist, 0.135, FACE)
    if not receiving:
        with local((1.117, -0.384, 1.348), (0, -0.059, 0)):
            cylinder((0, 0, 0), 0.076, 0.891, GOLD, 0.009, 20, rot=SIDE)
            for s in (-1, 1):
                cylinder((s * 0.39, 0, 0), 0.08, 0.072, CREAM, 0.009, 20, rot=SIDE)


def day_84():
    setting("gunma", snow=True)
    with piece("Winter training · spectator stands"):
        for x in [-4.14, -2.6, 3.48, 4.94]:
            land.pine((x, 3.626, 0), u(1.237, 1.637))
        for j in range(3):
            y = 2.859 + j * 0.317
            box((0.312, y, 0.289 + j * 0.22), (5.828, 0.483, 0.47), BLUE, 0.026)
            box((0.312, y, 0.575 + j * 0.22), (5.89, 0.52, 0.105), OAK, 0.021)
        for x in [-4.04, 4.04]:
            cylinder((x, 1.557, 2.247), 0.05, 4.495, BLUE)
            ball((x, 1.557, 4.54), 0.113, GOLD)
        pennants(1.548, 3.382, 8.081, 0.926, 13)
    with piece("Track · white lane paint"):
        box((0, -0.814, 0.018), (14, 5.279, 0.045), "b66950")
        for j in range(4):
            y = 1.68 - j * 1.68
            box((0, y, 0.052), (14, 0.078, 0.018), CREAM)
        for j in range(-2, 4):
            box((j * 1.398, -0.42, 0.049), (0.659, 0.027, 0.017), PAPER)
        for x, y in [(-3.89, -0.77), (3.93, 1.186), (-3.31, 1.158)]:
            box((x, y, 0.129), (0.691, 0.658, 0.131), CORAL, 0.034)
            cylinder((x, y, 0.558), 0.282, 0.795, CORAL, 0.014, 16, 0.068)
            cylinder((x, y, 0.593), 0.198, 0.126, CREAM, 0.014, 16, 0.16)
        for s in [-1, 1]:
            snowbank((s * 4.039, -3.617, 0.047), 1.079)
    for i, (x, y) in enumerate([(-1.291, -0.786), (1.288, -0.761)]):
        with piece("Relay · reach back" if i else "Relay · pass the baton", (x, y, 0.068), 0, 1.282):
            ellipse((0, 0.043, 0), 1.096, 0.363, "945243")
            runner(i)
    with piece("Practice water · insulated flask and paper cups", (-3.37, -2.707, 0.052), 0.196):
        box((0.308, 0, 0.218), (2.409, 1.077, 0.414), OAK, 0.026)
        box((0.308, 0, 0.454), (2.461, 1.127, 0.14), NUT, 0.025)
        cylinder((-0.249, 0, 1.176), 0.416, 1.273, SEA, 0.048, 24)
        cylinder((-0.249, 0, 1.779), 0.435, 0.191, PAPER, 0.043, 24)
        cylinder((-0.249, 0, 1.953), 0.264, 0.216, TEAL, 0.031, 24)
        box((0.021, -0.359, 1.619), (0.214, 0.258, 0.204), BLUE, 0.023)
        for x in [0.536, 1.02]:
            cylinder((x, -0.166, 0.785), 0.159, 0.522, PAPER, 0.014, 20, 0.204)
            ring((x, -0.166, 1.054), 0.204, 0.025, CREAM, n=18)
            cylinder((x, -0.166, 1.062), 0.175, 0.012, OAK, n=20)
    return 15, 1.741


def forms(p, rot, trim):
    with piece("Unmarked application · brass clip", p, rot):
        box((0, 0, 0), (2.654, 3.631, 0.098), trim, 0.038)
        box((0.045, -0.018, 0.081), (2.416, 3.366, 0.074), PAPER, 0.016)
        box((0, 0, 0.142), (2.416, 3.361, 0.054), CREAM, 0.012)
        for j in range(3):
            y = 0.734 - j * 0.817
            box((-0.813, y, 0.18), (0.314, 0.318, 0.012), trim, 0.012)
            box((-0.813, y, 0.191), (0.239, 0.237, 0.013), CREAM, 0.009)
            for i in range(2):
                box(
                    (0.223 - 0.168 * i, y + 0.075 - 0.149 * i, 0.18),
                    (1.471 - 0.329 * i, 0.035, 0.016),
                    "d1ba97" if i == 1 else "a7b6b6",
                )
        box((0, 1.593, 0.228), (1.024, 0.406, 0.104), BRASS, 0.038)
        box((0, 1.394, 0.281), (1.134, 0.104, 0.089), GOLD, 0.02)
        cylinder((0, 1.81, 0.17), 0.099, 1.077, GOLD, 0.014, 14, rot=SIDE)
        for sx in [-1, 1]:
            box((sx * 1.154, 1.75, 0.024), (0.219, 0.111, 0.042), GOLD, 0.018)


def day_85():
    timber(0.317, 0.824, ("bb8058", "da985f", "c78a58", "e4a264"))
    with piece("Counselling desk · stitched leather mat"):
        box((-0.25, 0, 0.365), (10.49, 6.619, 0.081), TEAL, 0.036, -0.058)
        with local(rot=-0.058):
            for s in (-1, 1):
                for i in range(43):
                    box(((i - 21) * 0.24, s * 3.191, 0.417), (0.155, 0.021, 0.01), "8dc8aa")
    forms((-0.905, 0.059, 0.462), 0.105, "c35746")
    forms((1.879, 0.157, 0.465), -0.092, "426b99")
    with piece("Interpretation headphones and microphone", (-3.118, 0.23, 0.45), 0.184):
        points = [(1.165 * cos(j * pi / 30), 1.295 * sin(j * pi / 30), 0.318) for j in range(31)]
        stroke(points, 0.304, DARK)
        stroke([(x, y, z + 0.17) for x, y, z in points], 0.079, BRASS)
        for s in (-1, 1):
            x = s * 1.139
            cable = [(x, 0.377, 0.34), (x, -0.657, 0.34)]
            stroke(cable, 0.206, GOLD)
            with local((x, -0.476, 0.383), (0, 0, s * -0.091)):
                cylinder((0, 0, 0), 0.484, 0.423, BLUE, 0.092, 20, rot=SIDE)
                cylinder((s * 0.234, 0, 0), 0.357, 0.09, TEAL, 0.024, 20, rot=SIDE)
                cylinder((-s * 0.26, 0, 0), 0.432, 0.178, INK, 0.064, 20, rot=SIDE)
                box((0, 0, 0.473), (0.2, 0.38, 0.062), GOLD, 0.022)
        cord(
            [
                (-1.267, -0.466, 0.32),
                (-1.214, -1.236, 0.28),
                (-0.714, -1.794, 0.279),
                (0.164, -1.802, 0.281),
                (0.4, -1.649, 0.299),
            ],
            0.072,
            DARK,
        )
        ball((0.397, -1.649, 0.299), (0.234, 0.158, 0.154), INK, 14, rot=0.37)
        cord(
            [
                (1.239, -0.697, 0.244),
                (0.343, -2.186, 0.048),
                (-0.626, -2.334, 0.043),
                (-1.278, -2.767, 0.042),
                (-1.488, -4.172, 0.021),
            ],
            0.047,
            INK,
        )
    with piece("Laid-down fountain pen · split nib", (0.481, -2.335, 0.616), -0.126):
        ellipse((0.046, -0.114, -0.186), 2.457, 0.179, "16504c")
        for x, r, length, shade in [
            (0, 0.149, 2.156, ROSE),
            (-1.28, 0.116, 0.599, INK),
            (-1.518, 0.146, 0.105, GOLD),
            (-0.959, 0.158, 0.1, GOLD),
            (1.683, 0.194, 1.806, DARK),
            (2.521, 0.186, 0.135, GOLD),
            (0.819, 0.211, 0.101, BRASS),
        ]:
            cylinder((x, 0, 0), r, length, shade, 0.021, 20, rot=SIDE)
        box((1.869, -0.061, 0.188), (1.115, 0.091, 0.059), BRASS, 0.021)
        k.poly(
            [(-1.56, 0.089), (-1.89, 0.184), (-2.422, 0), (-1.89, -0.184), (-1.56, -0.09)],
            -0.014,
            0.049,
            GOLD,
        )
        box((-2.151, 0, 0.059), (0.505, 0.03, 0.019), INK)
        cylinder((-1.925, 0, 0.07), 0.046, 0.024, INK, n=12)
    with piece("Steaming tea and reading glasses"):
        with local((3.654, 1.99, 0.412)):
            cylinder((0, 0, 0.049), 0.847, 0.091, BLUE, 0.028, 36)
            cylinder((0, 0, 0.099), 0.774, 0.028, PAPER, n=36)
            ring((-0.543, 0, 0.565), 0.247, 0.076, CREAM, FRONT, 20)
            cylinder((0, 0, 0.508), 0.401, 0.842, CREAM, 0.045, 30, 0.557)
            cylinder((0, 0, 0.933), 0.515, 0.042, "997341", n=30)
            ring((0, 0, 0.954), 0.553, 0.037, CREAM, n=32)
        with local((0.328, 2.641, 0.512), -0.134):
            for s in [-1, 1]:
                ring((s * 0.45, 0, 0.063), 0.382, 0.042, NUT, n=30)
                beam((s * 0.828, 0, 0.064), (s * 0.137, 0.50, 0.121), 0.045, GOLD, round=True)
            beam((-0.125, 0.064, 0.054), (0.125, 0.064, 0.054), 0.048, BRASS, round=True)
        faceted_plant((-3.877, 2.716, 0.381), 1.128, PEACH)
        with local((3.732, -0.424, 0.408)):
            box((0, 0, 0.303), (0.755, 0.788, 0.595), DARK, 0.142)
            cylinder((0, 0, 0.694), 0.301, 0.224, BRASS, 0.039, 20)
            cylinder((0, 0, 0.824), 0.267, 0.158, INK, 0.033, 20)
            cylinder((0, 0, 0.907), 0.165, 0.016, CORAL, n=16)
    return 52, 0.63


def umbrella(p, angle, size):
    with local(p, (0, angle, 0), size):
        cylinder((0, 0, -0.986), 0.037, 2.631, INK, n=12)
        cord(
            [
                (0, 0, -2.278),
                (0, 0, -2.517),
                (0.104, 0, -2.613),
                (0.225, 0, -2.599),
                (0.284, 0, -2.445),
            ],
            0.092,
            NUT,
        )
        for j in range(12):

            def panel(a, r, h):
                return (r * cos(a), r * sin(a), h)

            a = TAU * j / 12
            step = TAU / 12
            rows = []
            for r, h in [(0.024, 0.253), (0.548, 0.176), (1.017, -0.009), (1.366, -0.415)]:
                rows.extend(
                    [
                        panel(
                            a + kx * step,
                            r * (0.981 if kx == 0.5 else 1),
                            h - (0.035 * r if kx == 0.5 else 0),
                        )
                        for kx in [0, 0.5, 1]
                    ]
                )
            faces = [(i + 0, i + 3, i + 4, i + 1) for i in [0, 1, 3, 4, 6, 7]]
            color = [ROSE, CORAL, RED][j % 3]
            k.mesh(rows, faces, color)
            stroke([rows[i] for i in (0, 3, 6, 9)], 0.029, "ff9868", rounded=True)
            stroke(rows[9:12], 0.033, PAPER, rounded=True)
            ball(rows[9], 0.043, BRASS)
        ball((0, 0, 0.223), 0.087, BRASS)


def day_86():
    with piece("Rain-polished tiles · threshold"):
        box((0, 0, -0.166), (16, 12, 0.3), DARK)
        for j in range(8):
            for i in range(10):
                box(
                    ((i - 4.56) * 1.14, 1.476 - j * 0.764, -0.037),
                    (1.118, 0.744, 0.1),
                    pick(["587b8d", "6592a5", "6d97a1"]),
                    0.014,
                )
        for x, y, rad in [(-2.297, -2.096, 1.229), (0.896, -1.556, 0.857), (2.67, -3.499, 1.309)]:
            ellipse((x, y, 0.032), rad, 0.591, "407187")
            for j in range(6):
                box(
                    (x + u(-0.325, 0.342), y + u(-0.47, 0.44), 0.063),
                    (u(0.126, 0.473), 0.026, 0.012),
                    pick(["88bed0", "f7bf70"]),
                )
    with piece("Theatre · velvet, low footlights and oak doors"):
        box((0, 4.472, 1), (16, 0.23, 10), PLUM)
        box((0, 2.425, 0.093), (10, 4.091, 0.195), MAPLE)
        box((0, 1.189, 0.227), (5.13, 2.917, 0.068), RED, 0.016)
        for side in [-1, 1]:
            for i in range(6):
                cylinder(
                    (side * (0.62 + 0.289 * i), 3.158 + 0.078 * (i % 2), 2.23),
                    0.236,
                    4.45,
                    [PLUM, RED, "af3045"][i % 3],
                    n=18,
                )
            box((side * 3.783, 0.891, 2.039), (3.597, 0.244, 5.612), TEAL, 0.025)
            for j in range(7):
                box((side * (2.174 + 0.371 * j), 0.729, 1.913), (0.087, 0.1, 4.178), BLUE)
            for dz in (0.35, 3.661):
                box((side * 3.686, 0.621, dz), (3.617, 0.122, 0.162), DARK, 0.018)
            with local((side * 2.04, 0.489, 0), side * 0.89):
                box((side * 0.752, 0, 1.931), (1.52, 0.186, 3.498), NUT, 0.027)
                box((side * 0.752, -0.105, 2.31), (1.24, 0.062, 2.077), "+ffbb65", 0.025)
                box((side * 0.752, -0.117, 0.746), (1.171, 0.064, 0.684), MAPLE, 0.019)
                for j in [-1, 0, 1]:
                    box((side * 0.752, -0.164, 2.418 + j * 0.61), (1.245, 0.092, 0.067), NUT)
                box((side * 0.752, -0.17, 2.341), (0.049, 0.091, 2.053), NUT)
                cylinder((side * 1.287, -0.216, 1.34), 0.068, 0.842, GOLD, n=14)
        for j in range(4):
            x = (j - 1.5) * 0.811
            box((x, 2.31, 0.653), (0.666, 0.327, 0.811), PLUM, 0.122)
            box((x, 2.184, 0.493), (0.733, 0.452, 0.256), ROSE, 0.066)
            for dx in [-0.343, 0.343]:
                box((x + dx, 2.038, 0.541), (0.081, 0.385, 0.084), BRASS)
        box((0, 0.451, 4.221), (12, 1.422, 0.691), PLUM, 0.059)
        for h in [3.91, 4.41]:
            box((0, -0.276, h), (12, 0.12, 0.082), GOLD, 0.027)
        for j in range(25):
            ball(((j - 12) * 0.407, -0.284, 4.162), 0.093, "+ffe791", 12)
        for side in [-1, 1]:
            letters.lamp((side * 3.971, 0.224, 3.037), 1.23)
        for i in range(2):
            x = 0.221 + i * 1.299
            cylinder((x, -0.013, 0.295), 0.29, 0.092, BRASS, n=20)
            cylinder((x, -0.013, 0.887), 0.054, 1.148, BRASS)
            ball((x, -0.013, 1.479), 0.143, GOLD)
        cord([(0.221, -0.014, 1.332), (0.833, -0.057, 1.063), (1.51, -0.014, 1.332)], 0.094, PLUM)
    with piece("A wet arrival", (-1.555, -1.595, 0.052), 0.357, 1.071):
        for s in [-1, 1]:
            cylinder((s * 0.215, 0, 0.55), 0.125, 0.707, INK)
            cylinder((s * 0.215, 0, 0.285), 0.153, 0.419, ROSE, 0.022)
            box((s * 0.215, -0.092, 0.116), (0.342, 0.497, 0.222), CORAL, 0.091)
        cylinder((0, 0, 1.152), 0.527, 1.081, GOLD, 0.062, 20, 0.314)
        cylinder((0, 0, 1.563), 0.446, 0.148, HONEY, 0.026, 20)
        face((0, 0.015, 2.089), NUT, "bob")
        for i in range(3):
            ball((0, -0.484 + 0.054 * i, 0.861 + 0.232 * i), 0.05, NUT, 10)
        stroke(
            [(-0.283, 0.042, 1.473), (-0.508, -0.024, 1.202), (-0.576, -0.177, 1.002)],
            0.301,
            GOLD,
            rounded=True,
        )
        ball((-0.576, -0.177, 0.961), 0.139, FACE)
        arm = [(0.341, 0, 1.426), (0.558, -0.157, 1.182), (0.643, -0.377, 1.429)]
        stroke(arm, 0.296, GOLD, rounded=True)
        ball(arm[1], 0.153, GOLD)
        ball(arm[2], 0.155, FACE)
        umbrella((-0.066, -0.357, 3.734), -0.302, 1.262)
        box((-0.563, -0.192, 0.729), (0.684, 0.281, 0.53), JADE, 0.065)
    with piece("Freestanding brass-edged direction board", (2.555, -1.214, 0.036), 0.52):
        ellipse((0, 0, 0.012), 1.114, 0.399, "416777")
        for s in [-1, 1]:
            box((s * 0.755, 0, 1.179), (0.141, 0.159, 2.326), MAPLE, 0.021)
            box((s * 0.755, 0, 0.085), (0.452, 0.929, 0.157), NUT, 0.023)
            ball((s * 0.755, 0, 2.343), 0.113, BRASS)
        box((0, 0, 1.637), (1.683, 0.219, 1.092), BRASS, 0.052)
        box((0, -0.133, 1.637), (1.482, 0.049, 0.881), PAPER, 0.024)
        # Mask emblem instead of letters or a correct route.
        for x, shade in [(-0.212, ROSE), (0.214, TEAL)]:
            with local((x, -0.171, 1.67), (0, 0.43 if x < 0 else -0.43, 0)):
                ball((0, 0, 0), (0.253, 0.037, 0.299), shade, 14)
                for dx in [-0.101, 0.101]:
                    ball((dx, -0.041, 0.066), (0.049, 0.024, 0.05), CREAM, 8)
                stroke(
                    [(-0.086, -0.052, -0.061), (0, -0.052, -0.134), (0.086, -0.052, -0.061)],
                    0.032,
                    CREAM,
                )
        faceted_plant((1.118, 0.256, 0.012), 1.18, RED)
    with piece("Passing rain · blue streaks"):
        for i in range(62):
            x = u(-4.658, 4.658)
            y, z = u(-3.644, -1.534), u(0.141, 4.738)
            if not (-2.918 < x < 0.216 and z < 3.861 or 1.522 < x < 3.487 and z < 2.53):
                beam((x, y, z), (x - 0.066, y, z - u(0.16, 0.419)), 0.018, "a9dbe7")
    return 14, 1.794


def old_key(p, size, tilt, shade=GOLD):
    with local(p, (0, tilt, 0), size):
        ring((0, 0, 0), 0.132, 0.043, shade, FRONT, 18)
        box((0, 0, -0.359), (0.075, 0.058, 0.46), shade, 0.012)
        box((0.083, 0, -0.546), (0.191, 0.064, 0.085), shade, 0.012)
        box((0.066, 0, -0.412), (0.134, 0.059, 0.068), shade, 0.009)


def day_87():
    with piece("Locksmith · stained pine panelling"):
        box((0, 2, 2), (14, 1.4, 9), "926146")
        for i in range(25):
            box(
                ((i - 12) * 0.566, 1.278, 2),
                (0.555, 0.18, 8),
                pick(["c48251", "cf8e51", "c08250"]),
                0.012,
            )
        for x in [-3.749, -1.675, 1.994]:
            box((x, 1.1, 2), (0.133, 0.32, 8), NUT, 0.012)
        for z in [0.486, 4.483]:
            box((0, 1.101, z), (12, 0.363, 0.179), NUT, 0.012)
        for j in range(14):
            box((0, -5 + j * 0.494, -0.089), (15, 0.475, 0.196), "be835d")
    with piece("Key blanks on brass hooks", (-2.692, 1.041, 2.773)):
        box((0, 0, 0), (1.858, 0.172, 2.87), NUT, 0.035)
        box((0, -0.096, 0), (1.698, 0.079, 2.715), BLUE, 0.019)
        for row in range(3):
            for n in range(3):
                if (row, n) == (1, 1):
                    continue
                x, z = (n - 1) * 0.475, 1.15 - row * 0.855
                wheel(x, -0.199, z, 0.055, 0.176, COPPER, n=12)
                old_key(
                    (x, -0.254, z - 0.118),
                    [0.89, 0.759, 1.041][(row + n) % 3],
                    u(-0.246, 0.197),
                    GOLD if (row + n) % 3 else PAPER,
                )
    with piece("Pendulum case · enamel face, brass bezel and finials", (0.185, 0.447, 0.104)):
        box((0, 0, 1.426), (2.49, 0.674, 2.356), NUT, 0.119)
        box((0, -0.371, 1.426), (2.211, 0.131, 2.006), COPPER, 0.094)
        box((0, -0.448, 1.426), (1.842, 0.079, 1.927), TEAL, 0.085)
        box((0, -0.008, 0.28), (2.79, 0.802, 0.167), NUT, 0.027)
        box((0, -0.027, 0.402), (2.682, 0.748, 0.122), OAK, 0.027)
        for s in (-1, 1):
            for z in [0.17, 2.396]:
                ball((s * 1.052, 0, z), (0.163, 0.204, 0.149), NUT, 10)
            cylinder((s * 1.083, -0.496, 1.302), 0.106, 1.591, MAPLE, 0.021, 16)
            for z in [0.67, 1.85]:
                cylinder((s * 1.083, -0.506, z), 0.118, 0.106, BRASS, n=20)
        beam((0, -0.566, 2.22), (0.224, -0.566, 1.143), 0.074, GOLD, 0.01)
        wheel(0.22, -0.574, 1.109, 0.391, 0.112, GOLD, 0.022)
        wheel(0.22, -0.649, 1.109, 0.273, 0.044, BRASS, 0.021)
        wheel(0.22, -0.686, 1.109, 0.161, 0.044, "ffdb84", 0.021)
        wheel(0, -0.21, 2.905, 1.592, 0.704, NUT, 0.075, 56)
        wheel(0, -0.561, 2.905, 1.474, 0.155, "ab5434", 0.029, 52)
        wheel(0, -0.653, 2.905, 1.383, 0.101, GOLD, 0.024, 60)
        wheel(0, -0.72, 2.905, 1.275, 0.073, CREAM, 0.03, 56)
        ring((0, -0.767, 2.905), 1.164, 0.019, BRASS, FRONT, 48)
        for j in range(60):
            a = TAU * j / 60
            extent = 1.024 if j % 5 == 0 else 1.098
            box(
                (extent * cos(a), -0.768, 2.905 + extent * sin(a)),
                ((0.203 if j % 5 == 0 else 0.063), 0.024, (0.072 if j % 5 == 0 else 0.018)),
                INK if j % 5 == 0 else BRASS,
                0.007,
                rot=(0, -a, 0),
            )
        for a, r, w in [(2.529, 0.645, 0.104), (0.614, 0.958, 0.083)]:
            beam((0, -0.813, 2.905), (r * cos(a), -0.813, 2.905 + r * sin(a)), w, DARK, 0.014)
        wheel(0, -0.848, 2.905, 0.107, 0.097, RED, 0.014)
        wheel(0, -0.903, 2.905, 0.056, 0.041, GOLD, 0.01)
    with piece("Side window · flowering tree beyond the panes", (3.302, 1.003, 2.741)):
        box((0, 0, 0), (2.36, 0.24, 3.646), NUT, 0.024)
        box((0, -0.155, 0), (2.151, 0.177, 3.418), "a4d6d9")
        stem = (0.762, -0.278, 0.061)
        stroke([(1, -0.27, -1.82), stem, (0.32, -0.278, 1.43)], 0.082, MAPLE)
        for i, (x, z) in enumerate(
            [(0.73, 1.222), (0.216, 0.594), (0.95, 0.423), (-0.244, 1.183), (0.361, 1.518)]
        ):
            beam(stem, (x, -0.291, z), 0.046, MAPLE)
            for j in range(4):
                a = TAU * j / 4
                ball(
                    (x + 0.127 * cos(a), -0.315, z + 0.147 * sin(a)),
                    (0.196, 0.043, 0.17),
                    ["81ad77", "c4d875", "fff1b5", "6eac92"][(i + j) % 4],
                    10,
                )
        for x in [-0.518, 0.413]:
            box((x, -0.339, 0.015), (0.083, 0.026, 1.226), "d3ece0", rot=(0, 0.41, 0))
        for j in [-1, 0, 1]:
            box((0, -0.349, j * 0.851), (2.178, 0.088, 0.073), MAPLE)
        box((0, -0.349, 0), (0.069, 0.092, 3.416), MAPLE)
        box((0, -0.261, -1.824), (2.613, 0.742, 0.134), WOOD, 0.028)
    with piece("Counter and lock blanks", (-3.137, -0.812, 0.014), 0.054):
        box((0, 0, 0.526), (2.84, 1.554, 1.053), NUT, 0.047)
        box((0, -0.036, 1.079), (3.033, 1.618, 0.137), OAK, 0.031)
        for j in range(3):
            box((0, -0.839, 0.234 + 0.303 * j), (2.569, 0.12, 0.256), MAPLE, 0.017)
            wheel(0, -0.911, 0.236 + 0.303 * j, 0.066, 0.09, GOLD, n=16)
        with local((0.459, -0.114, 1.21), (pi / 2, 0, -0.572)):
            ring((0, 0, 0), 0.282, 0.036, GOLD, FRONT, 24)
            for j in range(3):
                old_key(
                    (0.153 * j, -0.034 * j, -0.17), 1.251, -0.49 * j + 0.34, GOLD if j == 0 else PAPER
                )
        faceted_plant((-1.056, 0.156, 1.16), 0.838, TEAL)
    with piece("A satchel, a small key and an upward glance", (2.52, -1.313, 0.018), -0.73, 1.185):
        ellipse((0, 0.044, 0.02), 0.871, 0.421, MAPLE)
        for x in [-0.208, 0.208]:
            cylinder((x, 0, 0.492), 0.139, 0.82, DARK, n=14)
            box((x, -0.083, 0.107), (0.326, 0.507, 0.225), NUT, 0.073)
            cylinder((x, 0, 0.223), 0.143, 0.152, CREAM, n=14)
        cylinder((0, 0, 0.955), 0.524, 0.541, "486482", 0.021, 20, 0.336)
        cylinder((0, 0, 1.367), 0.383, 0.523, PEACH, 0.045, 20, 0.327)
        box((0, 0.424, 1.201), (0.914, 0.47, 0.926), RED, 0.11)
        box((0, 0.642, 1.284), (0.96, 0.139, 0.757), CORAL, 0.083)
        for s in [-1, 1]:
            beam((s * 0.308, 0.311, 1.457), (s * 0.314, -0.197, 1.361), 0.115, RED, 0.021, True)
            beam((s * 0.306, 0, 1.478), (s * 0.448, -0.224, 1.098), 0.243, PEACH, 0.021, True)
            ball((s * 0.448, -0.224, 1.098), 0.127, FACE)
        face((0, 0, 2.018), HAIR, "bob", None, -0.357, -0.465)
        with local((0, 0, 2.027), (-0.49, 0, -0.228)):
            cylinder((0, 0, 0.28), 0.681, 0.08, GOLD, 0.027, 28)
            ball((0, 0, 0.346), (0.551, 0.524, 0.319), GOLD, 18)
            cylinder((0, 0, 0.319), 0.551, 0.095, HONEY, 0.018, 24)
    return 11, 1.951


def baguette(p, angle=0, length=1):
    with local(p, (0, angle, 0), length):
        ball((0, 0, 0), (0.119, 0.125, 0.501), HONEY, 14)
        for dz in [-0.189, 0, 0.189]:
            ball((0, -0.118, dz), (0.094, 0.017, 0.026), PAPER, 9, rot=(0, 0.379, 0))


def bicycle(p, angle, size):
    with local(p, angle, size):
        for wx in (-0.859, 0.879):
            ring((wx, 0, 0.616), 0.554, 0.068, INK, FRONT, 32)
            ring((wx, 0, 0.616), 0.472, 0.031, OAK, FRONT, 32)
            for j in range(12):
                a = j * TAU / 12
                beam((wx, 0, 0.616), (wx + 0.493 * cos(a), 0, 0.616 + 0.493 * sin(a)), 0.018, "a3aeb4")
            wheel(wx, 0, 0.616, 0.099, 0.247, BLUE, n=14)
        stroke(
            [
                (-0.859, -0.087, 0.616),
                (-0.019, -0.09, 0.529),
                (-0.309, -0.08, 1.304),
                (-0.859, -0.087, 0.616),
            ],
            0.081,
            TEAL,
            rounded=True,
        )
        stroke(
            [
                (-0.209, -0.059, 1.09),
                (0.102, -0.048, 0.786),
                (0.289, -0.039, 0.798),
                (0.722, -0.042, 1.342),
            ],
            0.111,
            JADE,
            rounded=True,
        )
        beam((-0.019, -0.077, 0.529), (0.722, -0.045, 1.202), 0.077, TEAL, round=True)
        beam((0.88, -0.116, 0.609), (0.641, -0.034, 1.598), 0.092, JADE, round=True)
        beam((-0.291, 0, 1.301), (-0.353, 0, 1.536), 0.076, INK, round=True)
        ball((-0.364, 0, 1.544), (0.297, 0.133, 0.091), NUT)
        stroke(
            [(0.617, -0.343, 1.676), (0.658, 0.039, 1.57), (0.644, 0.347, 1.672)],
            0.079,
            INK,
            rounded=True,
        )
        wheel(0.016, -0.164, 0.491, 0.182, 0.066, BRASS, n=26)
        beam((0, -0.236, 0.474), (-0.083, -0.236, 0.266), 0.057, INK)
        box((-0.079, -0.236, 0.251), (0.083, 0.27, 0.086), DARK)
        k.frustum((1.068, 0, 1.253), (0.439, 0.375), (0.608, 0.453), 0.409, MAPLE, 0.027)
        for j in range(3):
            box((1.068, -0.214 - 0.01 * j, 1.325 + j * 0.136), (0.478 + j * 0.059, 0.029, 0.029), OAK)
        for j in range(2):
            baguette((1.024 + j * 0.156, 0, 1.811), -0.125 + 0.524 * j, 0.873)


def day_88():
    with piece("Station street · bakery"):
        box((0, 1, -0.17), (17, 19, 0.319), "cda678")
        for i in range(14):
            box((0, -5.067 + i * 0.659, -0.047), (16, 0.646, 0.143), "deb68a", 0.015)
        box((0, 3.238, 2.306), (15, 1.71, 6.012), PAPER)
        box((1.06, 2.288, 2.424), (7, 0.319, 5.689), "d48262")
        for x in [-3.448, -1.273, 1.412]:
            box((x, 2.068, 1.845), (2.013, 0.13, 3.636), NUT, 0.043)
            box((x, 1.965, 1.899), (1.834, 0.105, 3.219), BLUE, 0.022)
            for dx in [-0.591, 0, 0.591]:
                box((x + dx, 1.888, 2.29), (0.054, 0.079, 2.248), MAPLE)
            for z in [0.912, 1.889, 2.927]:
                box((x, 1.887, z), (1.894, 0.109, 0.077), WOOD)
        for z in [1.308, 2.05]:
            box((0.268, 1.644, z), (4.461, 0.559, 0.12), OAK, 0.019)
            for j in range(7):
                x = 1.922 - j * 0.498
                if z > 1.5:
                    ball((x, 1.592, z + 0.198), (0.202, 0.195, 0.162), HONEY)
                    box((x, 1.428, z + 0.295), (0.146, 0.046, 0.041), PAPER, 0.017)
                else:
                    baguette((x, 1.643, z + 0.381), -0.537, 0.812)
        box((3.589, 2.062, 1.925), (1.992, 0.263, 3.798), TEAL, 0.017)
        box((3.577, 1.908, 2.423), (1.403, 0.101, 2.105), "+ffdd8e", 0.034)
        for z in [1.941, 2.665]:
            box((3.577, 1.797, z), (1.431, 0.103, 0.081), TEAL)
        for x in [3.258, 3.952]:
            box((x, 1.798, 2.38), (0.077, 0.111, 2.093), TEAL)
        wheel(2.912, 1.751, 1.221, 0.104, 0.144, BRASS)
        for i in range(13):
            x = -1.822 + i * 0.512
            col = RED if i % 2 else CREAM
            box((x, 1.485, 3.566), (0.519, 1.661, 0.131), col, 0.014, (0.281, 0, 0))
            box((x, 0.703, 3.167), (0.505, 0.131, 0.329), col, 0.025)
            wheel(x, 0.702, 3.04, 0.25, 0.127, col, 0.013, 20)
        box((1.08, 1.305, 3.885), (7.152, 1.194, 0.19), NUT, 0.026)
        for s in (-1, 1):
            faceted_plant((s * 3.944, 0.803, 0.026), 1.34, TEAL)
    with piece("Bakery run · city bicycle and wicker basket"):
        ellipse((1.657, -0.409, 0.038), 2.04, 0.276, "ae8760", 0.024, 0.038)
        bicycle((1.606, -0.418, 0.051), 0.085, 1.243)
    with piece("Grandfather's camera · clockwork reels", (-1.939, -1.818, 0.04), -0.268):
        ellipse((0, 0, 0.012), 1.72, 0.767, "b28460")
        leg_stand((0, 0, 0), 0.827, MAPLE)
        box((0, 0, 2.429), (2.288, 1.059, 1.148), INK, 0.148)
        box((-0.066, -0.53, 2.429), (1.98, 0.104, 0.927), BLUE, 0.076)
        wheel(-0.179, -0.653, 2.415, 0.3, 0.127, BRASS, 0.021)
        ring((-0.179, -0.734, 2.415), 0.245, 0.029, GOLD, FRONT)
        wheel(-0.179, -0.761, 2.415, 0.104, 0.141, DARK, 0.019)
        for x in [-0.663, 0.574]:
            wheel(x, 0, 3.508, 0.668, 0.443, DARK, 0.035, 40)
            wheel(x, -0.232, 3.508, 0.582, 0.063, "9da8a4", 0.012, 40)
            wheel(x, -0.283, 3.508, 0.091, 0.076, BRASS)
            for j in range(5):
                a = j * TAU / 5 + 0.37
                wheel(x + 0.341 * cos(a), -0.284, 3.508 + 0.341 * sin(a), 0.134, 0.046, INK, 0.013, 16)
        for x, r, h, c in [
            (-1.222, 0.155, 0.377, BRASS),
            (-1.459, 0.184, 0.201, DARK),
            (1.232, 0.385, 0.264, BRASS),
            (1.551, 0.358, 0.452, DARK),
            (1.659, 0.357, 0.07, BRASS),
            (1.85, 0.435, 0.226, INK),
            (1.968, 0.378, 0.062, TEAL),
        ]:
            cylinder((x, 0, 2.507), r, h, c, 0.013, 24, rot=SIDE)
        for x, z in [(-0.767, 2.672), (0.737, 2.599), (0.739, 2.318)]:
            wheel(x, -0.61, z, 0.076, 0.099, PEACH if x < 0 else CREAM)
        stroke(
            [(-0.777, -0.636, 2.22), (-1.128, -0.849, 1.95), (-1.362, -0.896, 1.764)],
            0.095,
            BRASS,
            rounded=True,
        )
        ball((-1.358, -0.899, 1.76), 0.125, NUT)
    return 15, 1.697


def task_lamp(x, y, z, shade):
    with local((x, y, z)):
        cylinder((0, 0, 1.127), 0.037, 1.822, INK, n=10)
        cylinder((0, 0, 0.421), 0.153, 0.457, BRASS, n=16)
        cylinder((0, 0, 0.156), 0.637, 0.454, shade, 0.015, 24, 0.185)
        cylinder((0, 0, -0.067), 0.647, 0.065, NUT, 0.017, 24)
        cylinder((0, 0, -0.108), 0.583, 0.021, "+ffdc70", n=24)
        ball((0, 0, -0.138), (0.178, 0.183, 0.15), "+fff3c4")


def day_89():
    with piece("Type foundry · pigeonholes and high windows"):
        box((0, 0, -0.194), (15, 12, 0.382), "9e6948")
        for j in range(13):
            box((0, 3.31 - j * 0.633, 0.008), (16, 0.625, 0.04), pick([MAPLE, "c98054"]))
        box((0, 3.199, 2), (15, 0.8, 12), "bdac91")
        box((-2.545, 2.68, 2.928), (5.746, 0.422, 3.524), NUT, 0.041)
        box((-2.545, 2.424, 2.928), (5.523, 0.133, 3.294), "acd4c5")
        for i in range(5):
            box((-4.15 + i * 1.025, 2.342, 2.941), (0.097, 0.103, 3.271), NUT)
        for i in range(4):
            box((-2.545, 2.347, 1.756 + i * 0.867), (5.563, 0.094, 0.074), NUT)
        box((2.807, 2.15, 2.119), (4.623, 1.204, 4.286), NUT, 0.047)
        for j in range(8):
            for i in range(5):
                x, z = 0.988 + i * 0.886, 0.335 + j * 0.518
                box((x, 1.492, z), (0.829, 0.214, 0.475), pick([WOOD, MAPLE, "b87949"]), 0.017)
                box((x, 1.371, z), (0.329, 0.087, 0.139), NUT, 0.012)
                box((x, 1.334, z + 0.049), (0.286, 0.108, 0.059), BRASS, 0.013)
        task_lamp(-3.97, -0.013, 3.672, TEAL)
        task_lamp(3.443, -0.39, 3.652, RED)
    with piece("Iron press · cast side plates and inking table", (-0.559, -0.19, 0.031), 0.106):
        ellipse((0, 0, 0.017), 3.141, 1.436, WOOD)
        box((0, 0, 0.163), (4.238, 1.651, 0.29), DARK, 0.092)
        k.frustum((-0.067, 0, 0.253), (3.749, 1.46), (3.123, 1.132), 0.713, TEAL, 0.059)
        box((0, 0, 0.965), (3.917, 1.486, 0.221), JADE, 0.043)
        for side in (-1, 1):
            x = side * 1.438
            box((x, 0.224, 1.8), (0.6, 0.793, 1.801), TEAL, 0.047)
            wheel(x, 0.153, 2.583, 0.311, 0.739, TEAL, 0.05)
            wheel(x, -0.272, 2.583, 0.174, 0.213, BRASS, 0.032)
            beam((x, 0.23, 1.682), (x * 0.682, 0.355, 3.208), 0.266, JADE, 0.036)
            cylinder((x * 0.733, 0.201, 3.161), 0.119, 0.62, NUT, 0.043, 16)
            ball((x * 0.733, 0.201, 3.498), 0.159, BRASS)
        for y, z, r, c in [
            (0.34, 2.946, 0.325, DARK),
            (-0.055, 2.48, 0.276, ROSE),
            (-0.165, 1.979, 0.228, "55918d"),
        ]:
            cylinder((0, y, z), r, 2.727, c, 0.022, 26, rot=SIDE)
            for side in (-1, 1):
                cylinder((side * 1.221, y, z), r + 0.021, 0.126, BRASS, 0.013, 22, rot=SIDE)
        box((0.516, -0.505, 1.402), (2.443, 1.746, 0.175), DARK, 0.039)
        box((0.338, -0.616, 1.511), (1.917, 1.461, 0.081), OAK, 0.012)
        box((0.338, -0.73, 1.573), (1.804, 1.519, 0.031), CREAM, 0.012)
        box((0.35, -1.175, 1.584), (1.488, 0.023, 0.017), BRASS)
        box((0.356, -0.021, 1.776), (2.409, 0.803, 0.193), TEAL, 0.031)
        for x in [-0.463, 0.103, 0.669, 1.224]:
            wheel(x, -0.471, 1.78, 0.061, 0.062, GOLD, 0.009, 10)
        # Moving platen, brake handle and brass knob.
        beam((1.567, -0.24, 1.013), (2.354, -0.399, 2.509), 0.097, INK, 0.017, True)
        ball((2.372, -0.394, 2.584), 0.168, CORAL, 14)
        wheel(1.526, -0.566, 1.116, 0.257, 0.286, BLUE)
        for x in [-0.925, 0.719]:
            wheel(x, -0.786, 0.607, 0.079, 0.168, GOLD, n=14)
    with piece("Flywheel · seven cast spokes and crank", (-2.187, -1.535, 1.878), -0.163):
        cylinder((0, 0.675, 0), 0.153, 1.473, BRASS, 0.016, 16, rot=FRONT)
        ring((0, 0, 0), 1.238, 0.161, INK, FRONT, 44)
        ring((0, -0.136, 0), 1.23, 0.057, BRASS, FRONT, 48)
        ring((0, 0.016, 0), 0.978, 0.061, TEAL, FRONT, 40)
        for j in range(7):
            with local(rot=(0, j * TAU / 7, 0)):
                beam((0, 0, 0.12), (0.134, 0, 1.131), 0.127, JADE, 0.027)
                wheel(0.138, -0.131, 1.222, 0.052, 0.079, CREAM, n=14)
        wheel(0, -0.051, 0, 0.321, 0.353, TEAL, 0.03)
        wheel(0, -0.262, 0, 0.174, 0.113, GOLD, 0.02, 8)
        wheel(0.769, -0.24, -0.808, 0.107, 0.594, NUT, 0.019)
        wheel(0.769, -0.573, -0.808, 0.126, 0.074, CORAL, 0.017)
    with piece("Compositor's case · loose metal sorts", (2.476, -1.864, 0.045), -0.196):
        box((0, 0, 0.437), (3.345, 2.281, 0.855), NUT, 0.059)
        for x in [-1.53, 1.53]:
            box((x, -1.151, 0.486), (0.197, 0.122, 0.64), BRASS, 0.018)
        box((0, -1.166, 0.427), (0.637, 0.156, 0.162), OAK, 0.035)
        with local((0, 0, 1.019), (0.292, 0, 0)):
            box((0, 0, 0), (3.466, 2.488, 0.174), WOOD, 0.019)
            for j in range(7):
                box(((j - 3) * 0.553, 0, 0.151), (0.075, 2.412, 0.288), OAK, 0.016)
            for j in range(5):
                box((0, (j - 2) * 0.595, 0.156), (3.409, 0.075, 0.315), OAK, 0.01)
            for row in range(4):
                for col in range(6):
                    with local(((col - 2.5) * 0.553, (row - 1.5) * 0.595, 0.104)):
                        for i in range(k.rng.randint(1, 4)):
                            x = (i % 2 - 0.5) * 0.221
                            y = (i // 2 - 0.5) * 0.235
                            h = u(0.146, 0.347)
                            box((x, y, h / 2), (0.181, 0.207, h), BLUE, 0.012)
                            box(
                                (x, y, h), (0.163, 0.181, 0.034), pick(["acb7b4", "859794", ICE]), 0.012
                            )
    return 21, 1.676


def spool(p, scale, thread, wood=PAPER):
    with local(p, 0, scale):
        ellipse((0.09, 0, 0.021), 0.647, 0.531, "b47449")
        cylinder((0, 0, 0.583), 0.491, 1.01, thread, 0.047, 28)
        for z in [0.091, 1.105]:
            cylinder((0, 0, z), 0.581, 0.118, wood, 0.043, 28)
        for i in range(9):
            ring((0, 0, 0.224 + 0.092 * i), 0.478, 0.039, thread, n=24)
        cylinder((0, 0, 1.165), 0.125, 0.026, NUT, n=18)


def stitched(p, q, thread, width=0.03, step=0.125):
    start, end = k.V(p), k.V(q)
    count = max(int((end - start).length / step), 1)
    for i in range(count):
        a = start.lerp(end, (i + 0.093) / count)
        b = start.lerp(end, (i + 0.882) / count)
        beam(a, b, width, thread, round=True)


def day_90():
    timber(0.452, 0.766, ("ecb875", "efc488", "e2ab6d"))
    with piece("Folded striped cotton and dressmaker's shears", (-3.883, 0.135, 0.482), -0.171):
        box((0, 0, 0.063), (2.51, 8.401, 0.121), TEAL, 0.05)
        for j in range(8):
            box(((j - 3.5) * 0.288, 0, 0.137), (0.08, 8.247, 0.012), JADE)
        with local((0, -0.469, 0.197), 0.277):
            for s in [-1, 1]:
                with local((s * 0.265, -0.848, 0.105), (0, 0, -0.16 * s), (0.771, 1, 1)):
                    ring((0, 0, 0), 0.264, 0.077, BRASS, n=28)
                beam((s * 0.201, -0.592, 0.106), (0, -0.194, 0.106), 0.084, GOLD)
                k.poly(
                    [(-s * 0.071, -0.212), (s * 0.087, -0.212), (0.338 * s, 1.086), (0.187 * s, 0.949)],
                    0.064 + 0.046 * s,
                    0.134 + 0.046 * s,
                    "cedbd6",
                    0.009,
                )
            cylinder((0, 0, 0.235), 0.094, 0.118, NUT, n=18)
    with piece("Embroidery frame · brass clamp and raw linen", (-0.614, 0.015, 0.48), 0.035):
        ellipse((0.073, -0.029, 0.021), 2.941, 2.766, "aa704a")
        cylinder((0, 0, 0.223), 2.755, 0.331, MAPLE, 0.039, 80)
        cylinder((0, 0, 0.381), 2.739, 0.161, OAK, 0.026, 80)
        cylinder((0, 0, 0.463), 2.543, 0.041, "fff1d5", n=80)
        ring((0, 0, 0.466), 2.582, 0.046, NUT, n=76)
        ring((0, 0, 0.463), 2.735, 0.031, PAPER, n=76)
        for s in [-1, 1]:
            box((s * 0.253, 2.851, 0.255), (0.209, 0.529, 0.249), BRASS, 0.018)
        cylinder((0, 3.017, 0.242), 0.061, 1.056, NUT, 0.01, 16, rot=SIDE)
        cylinder((0.565, 3.017, 0.242), 0.164, 0.168, GOLD, 0.017, 12, rot=SIDE)
        for j in range(60):
            a, b = (j + 0.087) * TAU / 60, (j + 0.786) * TAU / 60
            beam(
                (2.401 * cos(a), 2.401 * sin(a), 0.498),
                (2.401 * cos(b), 2.401 * sin(b), 0.498),
                0.042,
                "d3ad7d",
            )
        with local((0, 0, 0.501)):
            # Satin-stitched sun, morning clouds, forest and a winding mountain river.
            cylinder((1.059, 1.339, 0.017), 0.39, 0.036, HONEY, n=36)
            for i in range(-4, 5):
                dx = 0.079 * i
                dy = (0.363**2 - dx**2) ** 0.5
                beam(
                    (1.06 + dx, 1.339 - dy, 0.047),
                    (1.06 + dx, 1.339 + dy, 0.047),
                    0.065,
                    GOLD,
                    round=True,
                )
            for x, y, w in [(-0.516, 1.825, 0.99), (-1.318, 1.256, 0.697), (0.578, 1.102, 0.773)]:
                stitched((x - w / 2, y, 0.037), (x + w / 2, y, 0.037), SEA, 0.055, 0.16)
                stitched(
                    (x - 0.221, y + 0.086, 0.037), (x + 0.172, y + 0.086, 0.037), SEA, 0.051, 0.176
                )
            k.poly(
                [(-2.012, 0.115), (-0.406, 1.45), (0.655, 0.34), (1.268, 0.882), (2.119, 0.116)],
                0.011,
                0.043,
                "7ab1ac",
            )
            k.poly(
                [
                    (-0.917, 1.014),
                    (-0.403, 1.454),
                    (0.041, 0.979),
                    (-0.161, 1.042),
                    (-0.38, 0.916),
                    (-0.542, 1.105),
                ],
                0.054,
                0.076,
                "f8fcf0",
            )
            k.poly(
                [
                    (-2.242, 0.169),
                    (-1.431, 0.44),
                    (-0.413, 0.289),
                    (0.287, 0.496),
                    (0.642, 0.443),
                    (1.556, 0.637),
                    (2.188, 0.197),
                    (2.041, -0.723),
                    (1.628, -1.242),
                    (0.948, -1.618),
                    (-0.512, -1.861),
                    (-1.271, -1.753),
                    (-2.04, -0.798),
                ],
                0.052,
                0.104,
                "a9c37d",
            )
            river = [
                (-1.684, -1.447),
                (-0.168, -0.728),
                (0.454, -0.537),
                (0.556, -0.29),
                (-0.445, -0.092),
                (-0.643, 0.177),
                (-0.047, 0.403),
                (0.386, 0.434),
                (0.064, 0.319),
                (-0.331, 0.16),
                (0.672, -0.098),
                (1.003, -0.274),
                (0.969, -0.574),
                (0.493, -0.964),
                (-0.546, -1.716),
                (-0.907, -2.018),
                (-1.307, -1.756),
            ]
            k.poly(river, 0.112, 0.142, POOL)
            for j in range(3):
                pts = [
                    (-1.356 + 0.243 * j, -1.456 - 0.144 * j, 0.155),
                    (0.34 + 0.098 * j, -0.605 - 0.145 * j, 0.155),
                    (0.606 + 0.153 * j, -0.4 - 0.017 * j, 0.155),
                    (0.417, -0.215 + 0.06 * j, 0.155),
                    (-0.421, 0.08, 0.155),
                ]
                for p, q in zip(pts[:-1], pts[1:]):
                    stitched(p, q, "9adee4" if j != 1 else PAPER, 0.046, 0.165)
            for x, y, s in [
                (-1.733, 0.245, 0.639),
                (-1.268, 0.093, 0.824),
                (-0.865, 0.052, 0.478),
                (1.453, 0.271, 0.814),
                (1.858, 0.163, 0.541),
                (1.631, -0.653, 0.536),
            ]:
                with local((x, y, 0.126), 0, s):
                    box((0, -0.055, 0), (0.109, 0.377, 0.043), WOOD)
                    k.poly([(-0.436, 0.04), (0, 1.103), (0.436, 0.04)], 0.023, 0.073, TEAL)
                    for j in range(5):
                        width = 0.317 - j * 0.062
                        for side in [-1, 1]:
                            beam(
                                (0, 0.25 + j * 0.154, 0.082),
                                (side * width, 0.105 + j * 0.154, 0.082),
                                0.044,
                                "6ea686",
                            )
            for x, y in [
                (-1.747, -0.545),
                (-1.36, -0.417),
                (-1.516, -0.902),
                (0.93, -1.428),
                (1.256, -1.071),
            ]:
                blossom(x, y, 0.157, 0.335, CORAL, PAPER)
    with piece("Sewing basket · perle cotton and needle"):
        spool((3.322, 1.891, 0.462), 1.087, CORAL)
        spool((2.686, 0.825, 0.462), 0.808, TEAL)
        spool((3.79, 0.599, 0.462), 0.77, GOLD)
        with local((1.802, -1.772, 1.097), 0.713):
            box((0, 0, 0.028), (0.072, 2.256, 0.067), BLUE, 0.015)
            with local((0, 1.151, 0.034), 0, (0.618, 1, 1)):
                ring((0, 0, 0), 0.172, 0.049, BLUE, n=18)
        cord(
            [
                (3.688, 1.61, 0.749),
                (4.151, 1.257, 0.551),
                (4.178, -0.514, 0.516),
                (3.411, -0.557, 0.583),
                (3.13, 0.02, 0.658),
                (2.917, 0.33, 0.738),
                (2.271, -0.265, 0.884),
                (1.05, -0.9, 1.142),
                (0.107, -1.503, 1.141),
                (0.126, -2.01, 1.161),
                (0.467, -2.166, 1.074),
                (1.721, -2.184, 0.652),
                (3.156, -2.47, 0.529),
                (3.876, -3.124, 0.538),
            ],
            0.061,
            ROSE,
        )
        with local((3.35, -1.463, 0.56)):
            ball((0, 0, 0.18), (0.721, 0.611, 0.312), ROSE, 20)
            for j in range(4):
                with local(rot=j * 0.792):
                    ellipse((0, 0, 0.218), 0.687, 0.032, PEACH, 0.283)
            for j, col in enumerate([GOLD, TEAL, CREAM]):
                end = (-0.393 + j * 0.342, -0.04, 0.841 + j * 0.133)
                beam((0, 0, 0.273), end, 0.028, INK)
                ball(end, 0.077, col)
    return 59, 0.844


def build(day):
    """Build only the chosen vignette. Rendering and scene lifecycle live in waypoints."""
    return {
        79: day_79,
        80: day_80,
        81: day_81,
        83: day_83,
        84: day_84,
        85: day_85,
        86: day_86,
        87: day_87,
        88: day_88,
        89: day_89,
        90: day_90,
    }[day]()
