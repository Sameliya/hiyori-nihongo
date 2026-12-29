"""Portrait adaptation of the stationmaster from haru.py, with moving ears and paws."""

from math import cos, pi, sin

import haru
from cast_mesh import BRASS, PAPER, part, pivot, sweep, tilt, volume
from haru import CAP, CREAM, DARK, NOSE, OCHRE, RED, SUNNY, WHITE, pad
from kit import ball, cylinder, local


def station_hat(head):
    with part(head, "Station cap", (-0.28, 0.023, 0.71), tilt(-5, -8, -7)):
        cylinder((0, 0, 0), 0.408, 0.167, CAP, 0.034, 32, r2=0.423)
        pad((0, 0.022, 0.086), 0.513, 0.469, 0.149, "29425d")
        cylinder((0, 0, -0.054), 0.424, 0.042, "d95726", 0.011, 32)
        pad((0, -0.268, -0.076), 0.446, 0.39, 0.047, "16273d", (0.093, 0, 0))
        cylinder((0, -0.432, 0.045), 0.109, 0.042, "efaa38", 0.011, 24, rot=(pi / 2, 0, 0))
        pad((0, -0.46, 0.051), 0.06, 0.015, 0.065, "ffdd6c")


def ears(head, mood):
    for s in [-1, 1]:
        fold = {"listen": 18 if s < 0 else -5, "happy": 13, "worry": 33, "relief": 8}.get(mood, 0)
        with (
            part(head, "Mobile ear", (s * 0.564, 0.036, 0.52), tilt(0, fold * s, 0)),
            local((-s * 0.564, -0.036, -0.52)),
        ):
            haru.ear(s)


def muzzle(head, mood):
    with part(head, "Shiba • fur and urajiro"):
        pad((0, 0, 0.012), 0.965, 0.719, 0.806, SUNNY)
        pad((0, 0.026, -0.192), 1.034, 0.708, 0.562, SUNNY)
        for s in (-1, 1):
            pad((s * 0.458, -0.248, -0.278), 0.539, 0.403, 0.336, CREAM, (0.065, -s * 0.326, 0))
        pad((0, -0.316, -0.42), 0.735, 0.406, 0.332, CREAM)
        pad((0, -0.607, -0.273), 0.576, 0.214, 0.305, CREAM)
    with part(head, "Expression • eyes and white brows"):
        for s in (-1, 1):
            rise = -35 if mood == "worry" else -12 if mood == "listen" and s == 1 else 13
            lift = 0.051 if mood == "listen" else 0
            pad(
                (s * 0.403, -0.575, 0.322 + lift),
                0.13,
                0.046,
                0.071,
                CREAM,
                tilt(0, s * rise, s * 17),
            )
            if mood in ("happy", "relief"):
                peak = 0.089 if mood == "happy" else -0.067
                sweep(
                    [
                        (
                            s * (0.417 + 0.151 * i),
                            -0.735 + 0.048 * i,
                            0.072 + peak * (1 - i * i) + 0.006 * i,
                        )
                        for i in [-1, -0.48, 0, 0.48, 1]
                    ],
                    [0.015, 0.033, 0.036, 0.033, 0.012],
                    DARK,
                )
            else:
                h = 0.122 if mood == "worry" else 0.153 if mood == "listen" else 0.135
                dx = -0.025 if mood == "listen" else 0
                x = s * 0.406 + dx
                pad((x, -0.665, 0.097), 0.103, 0.063, h, DARK, (0, s * 0.039, s * 0.27))
                pad((x - 0.024, -0.728, 0.154), 0.033, 0.018, 0.037, WHITE)
                pad((x + 0.024, -0.722, 0.061), 0.019, 0.014, 0.019, "a06c51")
            pad(
                (s * 0.655, -0.639, -0.137), 0.109, 0.019, 0.047, "ef9366", (0, -s * 0.12, s * 0.27)
            )
    with part(head, "Expression • nose and muzzle"):
        if mood in ("normal", "happy"):
            h = 0.158 if mood == "normal" else 0.214
            pad((0, -0.801, -0.158 - h), 0.213, 0.064, h, DARK)
            pad((0.006, -0.85, -0.254 - h), 0.14, 0.066, h * 0.879, "f06564")
            pad((0.004, -0.886, -0.253 - h), 0.112, 0.036, h * 0.699, "ff8578")
        if mood == "listen":
            pad((0, -0.864, -0.305), 0.082, 0.048, 0.085, DARK)
        for s in [-1, 1]:
            pad((s * 0.154, -0.741, -0.164), 0.225, 0.141, 0.174, WHITE, (0, -s * 0.14, 0))
        pad((0, -0.862, -0.051), 0.168, 0.105, 0.112, NOSE)
        pad((-0.048, -0.947, -0.002), 0.038, 0.012, 0.015, "8b7684")
        for s in [-1, 1]:
            curl = {
                "normal": 0.056,
                "listen": 0.019,
                "happy": 0.09,
                "worry": -0.079,
                "relief": 0.064,
            }[mood]
            curve = [
                (0, -0.89, -0.102),
                (0, -0.884, -0.21),
                (s * 0.07, -0.887, -0.259),
                (s * 0.138, -0.874, -0.272),
                (s * 0.203, -0.859, -0.268 + curl * 0.23),
                (s * 0.267, -0.84, -0.256 + curl),
            ]
            sweep(curve, [0.015, 0.016, 0.017, 0.018, 0.017, 0.008], DARK)


def shiba_body(body, mood):
    with part(body, "Vest and bib"):
        pad((0, 0.124, -0.843), 0.714, 0.513, 0.638, OCHRE)
        pad((0, -0.14, -0.924), 0.527, 0.41, 0.541, CREAM)
    with part(body, "Station scarf"):
        pad((0, -0.027, -0.554), 0.733, 0.617, 0.25, RED)
        with local((0, -0.434, -0.638), (0.09, 0, 0)):
            volume(
                [
                    (-0.393, 0.025, 0.045, -0.20),
                    (-0.317, 0.118, 0.078, -0.18),
                    (-0.056, 0.41, 0.121, -0.14),
                    (0.123, 0.46, 0.129, -0.094),
                ],
                RED,
                30,
            )
        for i in [0, 1]:
            pad(
                (-0.564, -0.379, -0.664 - i * 0.136),
                0.364,
                0.15,
                0.145,
                RED,
                (0.092, -0.52 + 0.78 * i, -0.125),
            )
        cylinder((0, -0.703, -0.805), 0.122, 0.063, BRASS, 0.013, 24, rot=(pi / 2, 0, 0))
        cylinder((0, -0.741, -0.805), 0.088, 0.023, "ffdc76", 0.009, 24, rot=(pi / 2, 0, 0))
        ball((-0.003, -0.759, -0.813), 0.035, PAPER, 12)
    with part(
        body,
        "Rolled tail",
        (0.774, 0.331, -1.054),
        tilt(0, {"listen": 9, "happy": -8, "worry": 20}.get(mood, 0)),
    ):
        fur = []
        for i in range(21):
            t = i / 20
            a = -pi * 0.68 + t * 1.51 * pi
            r = 0.429 - 0.131 * t
            point = (cos(a) * r, 0.102 * cos(a), sin(a) * r + 0.202)
            fur.append((point, 0.147 + 0.056 * sin(pi * t)))
        for interval, col in [(fur[:18], OCHRE), (fur[17:], CREAM)]:
            sweep([pt for pt, r in interval], [r for _, r in interval], col, n=20)
        ball(fur[-1][0], fur[-1][1], CREAM, 24)


def paws(body, mood):
    for s in [-1, 1]:
        lift = (s == -1 and mood == "listen") or (s == 1 and mood == "normal") or mood == "happy"
        cover = mood == "worry"
        at = (s * 0.825, -0.453, -0.852) if lift else (s * 0.285, -0.592, -1.283)
        if mood == "happy":
            at = (s * 0.796, -0.474, -0.634)
        if cover:
            at = (s * 0.298, -0.851, -0.645)
        with part(body, "Sleeve of ochre fur"):
            path = [
                (s * 0.493, -0.046, -0.873),
                (s * (0.627 if lift else 0.546), -0.274, -1.018),
                at,
            ]
            sweep(path, [0.221, 0.205, 0.174], SUNNY, n=16, normal=(0.584, 0.816, 0))
        with part(body, "White mitten", at, tilt(-7, s * 19 if lift else -s * 19, 0)):
            pad((0, 0, 0), 0.211, 0.194, 0.222, WHITE)
            if lift:
                for x in [-0.107, 0, 0.107]:
                    pad((x, -0.164, 0.086 - abs(x) * 0.233), 0.043, 0.021, 0.053, "c96b55")
                pad((0, -0.187, -0.054), 0.092, 0.022, 0.07, "b45947")
            else:
                for x in [-0.052, 0.052]:
                    pad((x, -0.182, 0.064), 0.012, 0.009, 0.057, "dbb48d")


def dog(root, mood):
    body = pivot("Body", root, (0, 0, 0), tilt(0, 0, 5), 0.991)
    angles = {
        "normal": (-4, -6, 13),
        "listen": (-2, 13, -19),
        "happy": (-3, -10, 7),
        "worry": (8, 6, 13),
        "relief": (3, -6, -5),
    }
    head = pivot("Head", root, (0, -0.098, 0.298), tilt(*angles[mood]), 1.037)
    station_hat(head)
    ears(head, mood)
    muzzle(head, mood)
    shiba_body(body, mood)
    paws(body, mood)
