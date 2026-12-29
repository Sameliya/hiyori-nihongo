"""Ticket-pocket reviews, instant photographs and four memories of the Tokyo desk."""

from math import cos, sin, pi
import kit as k
from kit import box, ball, local, piece, cylinder, beam, stroke
from mementos import (
    INK,
    EDGE,
    IVORY,
    WHITE,
    NAVY,
    BLUE,
    CYAN,
    ICE,
    RED,
    PEACH,
    OCHRE,
    GOLD,
    LILAC,
    PLUM,
    disk,
    slab,
    arc,
    cut,
)

ROSE, RUBY, HONEY = "bf3944", "922e40", "eb9949"
BISCUIT, SKIN, SKY = "eac698", "ffd3a0", "80bedb"
TEAL_BLUE = "279797"
TAU = 2 * pi


def review_emblem(back):
    """Echo the hand and shoulders on the two keepsake stubs."""
    slab(0, 0.675, 0.128, 2.651, 1.53, INK, 0.102, 0.045)
    for sign in [-1, 1]:
        slab(sign * 1.181, 0.681, 0.241, 0.173, 1.301, PEACH if not back else LILAC, 0.075, 0.025)
    if back:
        for row in [0, 1]:
            for j in range(5):
                x = (j - 2) * 0.418 + (0.032 if row == 1 else -0.032)
                y = 0.428 + 0.575 * row
                tint = (ICE, WHITE, PEACH, IVORY, LILAC)[(j + 2 * row) % 5]
                ball((x, y - 0.128, 0.32), (0.194, 0.153, 0.109), tint, 10)
                ball((x, y + 0.111, 0.32), 0.144, GOLD, 10)
    else:
        with local((-0.148, 0.591, 0.246), -0.136):
            slab(0, -0.346, 0.018, 0.591, 0.269, PEACH, 0.087, 0.039)
            ball((0, 0, 0.12), (0.459, 0.347, 0.126), IVORY, 18)
            for j, h in enumerate((0.487, 0.594, 0.531, 0.38)):
                slab((j - 1.5) * 0.212, 0.144 + h / 2, 0.038, 0.178, h, IVORY, 0.164, 0.076)
            slab(0.476, 0.09, 0.036, 0.219, 0.612, IVORY, 0.167, 0.074, -53)


def review(back=False, signed=False):
    color = PLUM if back else ROSE
    patch = LILAC if back else GOLD
    angle = -0.109 if back else 0.103
    with piece("Back-row review" if back else "Front-row review", rot=(0.776, 0.042, angle)):
        # The pen and name mask sit over the same cream label on the envelope.
        slab(0, -0.241, -0.326, 3.401, 2.708, EDGE, 0.213, 0.103)
        slab(0, -0.211, -0.152, 3.269, 2.595, BISCUIT, 0.131, 0.04)
        slab(0, 0.443, -0.038, 2.962, 2.423, color, 0.201, 0.108)
        slab(0, 1.548, 0.167, 2.601, 0.059, patch, 0.033, 0.006)
        review_emblem(back)
        cut(
            [(-1.712, 0.316), (0, -0.535), (1.712, 0.316), (1.712, -1.511), (-1.712, -1.511)],
            0.214,
            IVORY,
            0.146,
        )
        cut([(-1.711, -1.469), (-0.243, -0.369), (0.243, -0.369), (1.711, -1.469)], 0.37, WHITE, 0.063)
        for sign in [-1, 1]:
            beam((sign * 1.677, -1.47, 0.388), (sign * 0.266, -0.377, 0.388), 0.058, BISCUIT)
        slab(-0.165, -0.974, 0.449, 2.316, 0.778, patch, 0.089, 0.043)
        slab(-0.165, -0.974, 0.548, 2.19, 0.645, WHITE, 0.059, 0.027)
        if signed:
            disk(-0.83, -0.859, 0.629, 0.156, NAVY, 0.06)
            ball((-0.83, -1.126, 0.671), (0.277, 0.153, 0.069), NAVY)
            with local((0.692, -0.656, 0.72), -0.831):
                cylinder((0, 0.326, 0), 0.167, 1.463, NAVY, 0.031, 20, rot=(-pi / 2, 0, 0))
                for y in [-0.354, 0.73]:
                    cylinder((0, y, 0), 0.178, 0.103, GOLD, 0.014, 20, rot=(-pi / 2, 0, 0))
                cut(
                    [(-0.123, -0.434), (-0.222, -0.676), (0, -1.139), (0.222, -0.676), (0.123, -0.434)],
                    -0.041,
                    GOLD,
                    0.146,
                )
                box((0, -0.921, 0.119), (0.036, 0.313, 0.038), INK)
                disk(0, -0.754, 0.11, 0.056, INK, 0.032)
                box((0, 0.591, 0.186), (0.064, 0.526, 0.058), HONEY, 0.019)
        else:
            # An opaque strip physically conceals the identification panel.
            with local((-0.165, -0.974, 0.632), -0.028):
                slab(0, 0, 0, 2.419, 0.538, INK, 0.099, 0.026)
                slab(1.05, 0, 0.112, 0.166, 0.552, patch, 0.046, 0.013)


def stage_photo(audience):
    """A pair of thick instant prints of the same production, at two framings."""
    with piece(
        "Stage and audience" if audience else "The empty stage",
        rot=(0.862, -0.039, 0.092 if audience else -0.109),
    ):
        slab(0, 0, -0.201, 3.698, 3.481, INK, 0.213, 0.102)
        slab(0, 0.033, -0.018, 3.592, 3.382, WHITE, 0.168, 0.077)
        slab(0, 0.145, 0.146, 3.281, 2.798, "372c51", 0.091, 0.045)
        cut([(-0.3, 1.423), (-1.228, -0.73), (1.228, -0.73), (0.3, 1.423)], 0.235, "80516a", 0.039)
        slab(0, -0.847, 0.284, 3.102, 0.561, OCHRE, 0.042, 0.012)
        ball((0, -0.608, 0.325), (1.16, 0.269, 0.029), "ffd587", 18)
        for side in [-1, 1]:
            for j in range(3):
                x = side * (1.471 - j * 0.202)
                bottom = 0.164 * j
                cut(
                    [
                        (x - 0.162, 1.454),
                        (x + 0.152, 1.454),
                        (x + 0.136 + side * 0.04, 0.027),
                        (x + 0.139, -1.038 + bottom),
                        (x - 0.153, -1.038 + bottom),
                        (x - 0.136 + side * 0.04, 0.027),
                    ],
                    0.329 + j * 0.013,
                    [RUBY, RED, ROSE][j],
                    0.069,
                )
            slab(1.265 * side, 0.025, 0.448, 0.56, 0.137, GOLD, 0.039, 0.011, side * 9)
        for j in range(6):
            ball(((j - 2.5) * 0.53, 1.307, 0.379), (0.303, 0.268, 0.081), ROSE if j % 2 else RED)
        # The stage prop from the play: a folded letter standing in the light.
        with local((0, -0.118, 0.372), -0.124):
            slab(0, 0, 0, 1.46, 0.91, BISCUIT, 0.12, 0.039)
            slab(0, 0.036, 0.124, 1.414, 0.846, IVORY, 0.053, 0.031)
            cut([(-0.707, 0.453), (0.707, 0.453), (0, -0.14)], 0.182, WHITE, 0.056)
            disk(0, -0.086, 0.241, 0.157, RED, 0.068)
        if audience:
            for j in range(4):
                x = (j - 1.5) * 0.792
                y = -0.707 - (0.126 if j % 2 else 0)
                ball((x, -1.103, 0.562), (0.446, 0.309, 0.167), [BLUE, LILAC, BLUE, PLUM][j])
                ball((x, y, 0.601), (0.314, 0.329, 0.194), [INK, EDGE, "633439", INK][j])


def cupped_hand():
    with local((0.829, -0.361, 1.075), (0.923, -0.117, -0.411), 0.895):
        slab(-0.063, -0.489, 0.067, 0.463, 0.275, NAVY, 0.133, 0.032)
        ball((0, -0.135, 0.117), (0.262, 0.319, 0.184), SKIN, 12)
        for j, sz in enumerate([0.323, 0.368, 0.294, 0.244]):
            slab(j * 0.119 - 0.154, 0.028 + sz / 2, 0.038, 0.123, sz, SKIN, 0.198, 0.056)
        slab(-0.216, -0.016, 0.173, 0.177, 0.377, SKIN, 0.154, 0.071, 38)


def lin(listening):
    with piece("Lin · listening" if listening else "Lin · thinking", rot=(0, 0, -0.116)):
        # The same jacket, scarf and hair part identify Lin in both memories.
        cylinder((0, 0, 0.375), 0.764, 0.783, BLUE, 0.085, 28, 0.56)
        cylinder((0, 0, 0.113), 0.774, 0.183, NAVY, 0.035, 28, 0.741)
        for s in [-1, 1]:
            ball((s * 0.514, -0.033, 0.39), (0.241, 0.358, 0.335), BLUE, 16)
        cylinder((0, 0, 0.681), 0.568, 0.224, GOLD, 0.062, 24, 0.47)
        ball((-0.217, -0.582, 0.524), (0.136, 0.102, 0.269), HONEY, 12, rot=(0, -0.38, 0))
        with local((0, -0.095, 1.379), (-0.324 if listening else -0.443, 0.042, -0.067)):
            ball((0, 0.084, 0.072), (0.844, 0.73, 0.878), INK, 22)
            ball((0, -0.108, -0.082), (0.793, 0.705, 0.749), SKIN, 24)
            for s in [-1, 1]:
                ball((s * 0.737, -0.113, -0.138), (0.158, 0.155, 0.203), SKIN, 14)
                eye_x = s * 0.295
                ball((eye_x, -0.761, -0.129), (0.067, 0.054, 0.101), INK, 14)
                ball((eye_x - 0.016, -0.812, -0.101), 0.022, WHITE, 8)
                ball((s * 0.462, -0.638, -0.278), (0.126, 0.057, 0.069), PEACH, 12, rot=s * 0.648)
                ball((s * 0.68, -0.115, 0.245), (0.162, 0.37, 0.314), INK, 14)
            ball((-0.273, -0.466, 0.481), (0.553, 0.354, 0.217), INK, 16, rot=(0, -0.429, 0.14))
            ball((0.409, -0.431, 0.504), (0.379, 0.274, 0.185), INK, 16, rot=(0, 0.459, -0.274))
            if listening:
                ball((0, -0.771, -0.341), (0.104, 0.054, 0.106), RUBY, 14)
            else:
                box((0, -0.78, -0.333), (0.17, 0.032, 0.042), EDGE, 0.018)
        if listening:
            cupped_hand()
        else:
            beam((0.483, -0.263, 0.221), (0.456, -0.806, 0.807), 0.311, NAVY, 0.071, True)
            ball((0.391, -0.854, 0.844), (0.239, 0.201, 0.207), SKIN)
    if listening:
        with piece("A question spoken aloud", (-1.248, -0.098, 2.531), (0.961, 0.045, 0.096)):
            slab(0, 0, -0.13, 1.492, 1.147, NAVY, 0.285, 0.14)
            slab(0, 0, 0.094, 1.381, 1.022, IVORY, 0.165, 0.081)
            cut([(0.115, -0.434), (0.628, -0.93), (0.454, -0.438)], 0.091, IVORY, 0.147)
            for j in range(2):
                arc(0.329, 0, 0.271, 0.316 + 0.244 * j, 0.097, RED, 135, 225)
            disk(0.301, 0, 0.276, 0.109, RED, 0.083)
    else:
        with piece("The station Lin imagines", (1.19, 0.138, 3.08), (0.926, 0.041, 0.107)):
            for x, y, r in [
                (-0.521, 0.126, 0.428),
                (-0.091, 0.344, 0.524),
                (0.458, 0.201, 0.477),
                (0.612, -0.14, 0.431),
                (-0.644, -0.16, 0.391),
                (-0.066, -0.169, 0.707),
            ]:
                ball((x, y, 0), (r + 0.021, r + 0.021, 0.149), BLUE, 14)
                ball((x, y, 0.102), (r * 0.924, r * 0.924, 0.134), WHITE, 14)
            for x, y, r in [(-0.596, -0.922, 0.12), (-0.749, -1.083, 0.081)]:
                ball((x, y, 0.192), r, SKY)
            # Foreshortened rails lead into a front-facing local train.
            for side in [-1, 1]:
                slab(side * 0.327, -0.451, 0.264, 0.087, 0.501, EDGE, 0.051, 0.018, -side * 26)
            slab(0, 0.027, 0.306, 1.071, 1.13, RED, 0.225, 0.112)
            slab(0, 0.211, 0.538, 0.924, 0.434, INK, 0.082, 0.031)
            for side in [-1, 1]:
                slab(side * 0.214, 0.244, 0.622, 0.301, 0.242, CYAN, 0.057, 0.021)
                disk(side * 0.326, -0.244, 0.56, 0.101, "+ffdb69", 0.066)
            slab(0, -0.063, 0.561, 0.981, 0.084, IVORY, 0.048, 0.018)
            slab(0, -0.434, 0.496, 0.799, 0.127, NAVY, 0.083, 0.035)
            slab(0, 0.641, 0.429, 0.463, 0.168, BLUE, 0.093, 0.036)


def finger_map():
    with piece("Map · three stiff folds", rot=(0.796, -0.086, 0.129)):
        # Three panels fold about the same upright seam.
        for i in [-1, 0, 1]:
            with local((i * 1.136, 0, 0), (0, -0.19 if i == 0 else 0.19, 0)):
                slab(0, 0, 0, 1.174, 2.628, EDGE, 0.143, 0.029)
                slab(0, 0, 0.134, 1.125, 2.533, IVORY if i else WHITE, 0.086, 0.019)
                for y in [-0.621, 0.558]:
                    slab(0, y, 0.221, 1.141, 0.137, BISCUIT, 0.035, 0.009)
                slab(0.199, 0, 0.222, 0.116, 2.509, BISCUIT, 0.026, 0.006)
                if i != 1:
                    slab(-0.224, 0.042, 0.221, 0.395, 0.653, "9ac59b", 0.055, 0.017)
        k.spine(
            [
                (-1.68, 0.707, 0.332),
                (-1.124, 0.556, 0.253),
                (-0.572, 0.422, 0.178),
                (0.009, -0.082, 0.266),
                (0.576, -0.49, 0.363),
                (1.153, -0.519, 0.291),
                (1.687, -0.731, 0.181),
            ],
            0.197,
            0,
            0.058,
            BLUE,
        )
        with local((-0.957, 0.889, 0.356), -0.121):
            slab(0, 0, 0, 0.471, 0.284, ROSE, 0.068, 0.013)
            cut([(-0.29, 0.142), (0, 0.381), (0.286, 0.142)], 0.045, INK, 0.069)
            slab(0.062, -0.052, 0.081, 0.119, 0.163, IVORY, 0.041, 0.008)
        # A cuffed hand pointing to the edge, with three folded fingers.
        with local((1.333, -0.791, 0.475), -0.385):
            slab(0.17, -0.848, 0.054, 0.879, 0.829, PLUM, 0.209, 0.092)
            slab(0.17, -0.542, 0.191, 0.977, 0.178, LILAC, 0.101, 0.036)
            ball((0.114, -0.034, 0.17), (0.531, 0.608, 0.224), SKIN, 14)
            slab(-0.165, 0.698, 0.02, 0.324, 1.22, SKIN, 0.307, 0.146)
            for j in range(3):
                slab(0.143 + j * 0.221, 0.264 - j * 0.106, 0.084, 0.226, 0.518, SKIN, 0.326, 0.097)
            slab(-0.342, 0.004, 0.111, 0.279, 0.641, SKIN, 0.231, 0.109, 47)


def telephone():
    with piece("A telephone call home", rot=(0, 0, -0.153)):
        box((0, 0, 0.158), (3.197, 2.003, 0.377), NAVY, 0.184)
        k.frustum((0, 0, 0.24), (3.057, 1.963), (2.49, 1.619), 0.765, BLUE, 0.108)
        with local((0, -0.162, 1.061), (0.283, 0, 0)):
            disk(0, 0, -0.13, 0.895, NAVY, 0.167)
            disk(0, 0, 0.036, 0.792, IVORY, 0.099)
            for j in range(10):
                a = (j + 0.8) * TAU / 10
                disk(0.591 * cos(a), 0.591 * sin(a), 0.145, 0.119, BLUE, 0.029)
            disk(0, 0, 0.144, 0.384, GOLD, 0.056)
            # Little heart on the rotary dial.
            cut(
                [
                    (-0.26, 0.087),
                    (-0.143, 0.21),
                    (0, 0.118),
                    (0.143, 0.21),
                    (0.26, 0.087),
                    (0.222, -0.058),
                    (0, -0.236),
                    (-0.222, -0.058),
                ],
                0.209,
                RUBY,
                0.045,
            )
        for s in [-1, 1]:
            box((s * 1.078, 0.44, 1.11), (0.34, 0.441, 0.518), NAVY, 0.085)
            cylinder((s * 1.078, 0.444, 1.394), 0.122, 0.169, GOLD, 0.026, 14)
        with local((0, 0.343, 1.804), (0.47, 0.109, 0)):
            box((0, 0, 0.147), (2.809, 0.623, 0.416), TEAL_BLUE, 0.183)
            for s in [-1, 1]:
                ball((s * 1.138, 0, 0.067), (0.536, 0.427, 0.364), TEAL_BLUE, 18)
                cylinder((s * 1.153, 0, -0.164), 0.404, 0.342, TEAL_BLUE, 0.049, 22, 0.345)
                cylinder((s * 1.153, 0, -0.369), 0.411, 0.146, NAVY, 0.038, 24)
        cable = []
        for j in range(61):
            a = j / 60 * TAU
            cable.append(
                (
                    -1.681 - 0.266 * sin(a / 2) + 0.104 * sin(a * 7),
                    0.284 - 0.76 * j / 60 + 0.103 * cos(a * 7),
                    1.97 - 1.535 * j / 60,
                )
            )
        stroke([(-1.197, 0.34, 1.832), *cable, (-1.436, -0.36, 0.366)], 0.092, INK, rounded=True)


def build(chapter, index):
    if chapter == "theatre":
        if index in (2, 4):
            stage_photo(index == 4)
        elif index in (0, 1, 3):
            review(back=index == 1, signed=index == 0)
        else:
            raise IndexError(index)
    elif chapter == "tokyo":
        if index in (0, 3):
            lin(listening=index == 0)
        elif index == 1:
            finger_map()
        elif index == 2:
            telephone()
        else:
            raise IndexError(index)
    else:
        raise ValueError(chapter)
