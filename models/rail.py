"""Two scales of railway. The running line uses the same stops as the DOM buttons."""

from math import cos, pi, radians, sin

import kit as k
from kit import V, beam, box, cylinder, local, loop, piece, screen, spaced, spine, stroke

CHARCOAL = "263441"
STEEL = "b8cccb"
TIMBER = "80583f"
BODY = ["d94228", "a0281e", "ea392c", "147e60", "f4b125"]


def chart_points():
    coords = k.PLAN["compact"] if k.COMPACT else k.PLAN["wide"][k.ZONE]
    return [screen(a, b) + V((0, -0.136 * cos(k.ANGLE) / sin(k.ANGLE), 0)) for a, b in coords]


def chart_path():
    stops = chart_points()
    a, b = stops[0], stops[-1]
    prefix = [a + (a - stops[1]) * 1.83, a + (a - stops[1]) * 0.94]
    suffix = [b + (b - stops[-2]) * 0.99, b + (b - stops[-2]) * 1.98]
    if k.ZONE == 2 and not k.COMPACT:
        suffix[-1] = screen(38, 8)
    if k.ZONE == 0 and not k.COMPACT:
        suffix[-1] = screen(67, -6)
    return loop([*prefix, *stops, *suffix], 26, False)


def line():
    k.collection("05 Local line")
    path = chart_path()
    with piece("Local line • stations and ties"):
        spine(path, 0.76, -0.156, 0.182, "847862")
        spine(path, 0.79, 0.026, 0.028, "d8ad76" if not k.SNOW else "ccd6de")
        for pos, ang in spaced(path, 0.217):
            box(pos + V((0, 0, 0.073)), (0.082, 0.61, 0.061), "846352", 0.011, ang)
        for side in [-1, 1]:
            spine(path, 0.061, 0.09, 0.056, "3c464f", 0.18 * side)
            spine(path, 0.033, 0.146, 0.012, "dbe3d5", 0.18 * side)
        for pos, ang in spaced(path, 1.12):
            with local(pos, ang):
                for sx in [-1, 1]:
                    cylinder((0, 0.242 * sx, -0.534), 0.118, 1.02, "705346", n=10)
                box((0, 0, -0.19), (0.196, 0.924, 0.12), TIMBER)


def carriage(offset, color, roof="b2c4c9", accent="fff4d6", striped=True):
    # Front of the train points down the negative X axis.
    glass = "254658" if not k.DUSK else "+ffc24e"
    with local((offset, 0, 0.017)):
        box((0, 0, 0.266), (3.49, 0.958, 0.231), CHARCOAL, 0.057)
        for x in [-1.224, 1.224]:
            box((x, 0, 0.17), (0.695, 0.889, 0.23), CHARCOAL, 0.053)
            for xx in [x - 0.2, x + 0.2]:
                cylinder((xx, 0, 0.14), 0.139, 1.006, "1e2633", 0.01, 14, rot=(pi / 2, 0, 0))
        box((0, 0, 0.81), (3.69, 1.055, 1.034), color, 0.103)
        box((0, 0, 0.967), (3.712, 1.078, 0.57), accent if striped else color, 0.076)
        box((0, 0, 1.303), (3.739, 1.109, 0.191), roof, 0.082)
        for dx in [-1, 0, 1]:
            box((dx * 0.86, 0.02, 1.422), (0.559, 0.627, 0.096), STEEL, 0.03)
            for pos in [-0.132, -0.044, 0.044, 0.132]:
                box((dx * 0.86 + pos, 0.02, 1.477), (0.043, 0.466, 0.027), "899eaa")
        for sign in [-1, 1]:
            y = sign * 0.542
            for x in [-1.531, -0.815, -0.406, 0, 0.406, 0.815, 1.531]:
                w = 0.342 if abs(x) < 1 else 0.283
                box((x, y, 0.97), (w, 0.029, 0.356), CHARCOAL, 0.011)
                box((x, y * 1.04, 0.987), (w * 0.879, 0.017, 0.271), glass, 0.006)
                box((x - 0.136 * w, y * 1.06, 1.067), (w * 0.52, 0.009, 0.026), "86b4c0")
            for x in [-1.141, 1.141]:
                box((x, y, 0.772), (0.296, 0.041, 0.86), color, 0.012)
                box((x, y * 1.057, 0.947), (0.19, 0.017, 0.293), glass, 0.008)
                box((x, y * 1.058, 0.398), (0.272, 0.023, 0.037), STEEL)
            box((sign * 1.858, 0, 0.972), (0.057, 0.966, 0.54), color, 0.022)
            for y in [-0.257, 0.257]:
                box((sign * 1.895, y, 0.957), (0.037, 0.4, 0.41), CHARCOAL, 0.018)
                box((sign * 1.918, y, 0.979), (0.015, 0.339, 0.316), "274452", 0.006)
                box((sign * 1.931, y + 0.051, 1.053), (0.014, 0.18, 0.043), "6d9eab")
                cylinder(
                    (sign * 1.881, y * 1.28, 0.561),
                    0.09,
                    0.06,
                    CHARCOAL,
                    0.009,
                    n=16,
                    rot=(0, pi / 2, 0),
                )
                cylinder(
                    (sign * 1.922, y * 1.28, 0.561), 0.062, 0.039, "+ffe392", n=16, rot=(0, pi / 2, 0)
                )
            box((sign * 1.901, 0, 1.217), (0.049, 0.416, 0.118), "192c38", 0.02)
            box((sign * 1.929, 0, 1.217), (0.019, 0.202, 0.054), "+ffc773")
            box((sign * 1.856, 0, 0.318), (0.143, 0.98, 0.116), "cdd3cb", 0.032)
            for x in [sign * 0.323, sign * 0.511]:
                box((x, 0.523, 0.571), (0.123, 0.034, 0.047), accent)
        # Roof-mounted pantograph, insulators and contact strip.
        for side in [-0.12, 0.12]:
            box((-0.326, side, 1.426), (0.452, 0.081, 0.071), CHARCOAL)
            stroke(
                [(-0.60, side, 1.442), (-0.155, side, 1.658), (-0.516, side, 1.856)], 0.034, CHARCOAL
            )
        box((-0.515, 0, 1.86), (0.072, 0.803, 0.056), CHARCOAL, 0.014)


def express(pos, angle=14, size=1, cars=2, span=33, bridge=False):
    k.collection("06 Seaside train")
    with piece("Viaduct and trackside details", pos, radians(angle), size):
        box((0, 0, -0.236), (span, 1.665, 0.236), "7a756b", 0.025)
        box((0, 0, -0.142), (span, 1.75, 0.105), "c8bdb0", 0.023)
        for j in range(-int(span / 2.9), int(span / 2.9) + 1):
            x = j * 1.44
            if bridge:
                box((x, 0, -1.21), (0.339, 1.39, 1.76), "738183", 0.072)
                box((x, 0, -0.451), (0.788, 1.528, 0.22), "9aa1a0", 0.04)
                beam((x - 0.036, -0.786, -0.827), (x + 1.435, -0.786, -0.355), 0.135, "c95136")
            else:
                box((x, 0, -0.54), (1.462, 1.56, 0.54), "9e9c8c", 0.033)
                box((x, -0.81, -0.39), (1.37, 0.065, 0.23), "b5ab9e", 0.02)
        for i in range(-int(span * 1.6), int(span * 1.6) + 1):
            box((i * 0.31, 0, -0.046), (0.13, 1.195, 0.103), TIMBER, 0.016)
        for y in [-0.385, 0.385]:
            box((0, y, 0.017), (span, 0.07, 0.079), CHARCOAL)
            box((0, y, 0.058), (span, 0.068, 0.014), STEEL)
        if bridge:
            for j in range(-int(span * 0.87), int(span * 0.87) + 1):
                box((j * 0.563, -0.827, -0.004), (0.035, 0.033, 0.364), "de7548")
            box((0, -0.826, 0.172), (span, 0.058, 0.046), "c95136")
        for j in range(-int(span / 8.1), int(span / 8.1) + 1):
            x = j * 4.046 + 1.23
            if abs(x) > span * 0.45:
                continue
            y = 0.793
            cylinder((x, y, 1.071), 0.051, 2.44, "575762", n=9, r2=0.041)
            box((x, 0.156, 2.159), (0.079, 1.58, 0.066), "4c5060")
            beam((x, 0.78, 1.793), (x, -0.12, 2.143), 0.041, CHARCOAL)
            for yy in [0.144, 0.618]:
                cylinder((x, yy, 2.247), 0.064, 0.139, "d8e7da", n=10)
        for yi in [0.144, 0.618]:
            for j in range(-int(span / 8.1), int(span / 8.1)):
                x = j * 4.046 + 1.23
                if x + 4.046 > span * 0.46 or x < -span * 0.46:
                    continue
                stroke(
                    [(x + 4.046 * s / 6, yi, 2.309 - 0.106 * sin(pi * s / 6)) for s in range(7)],
                    0.017,
                    "3d464b",
                )
    with piece("Hiyori • two-car local", pos, radians(angle), size):
        for i in range(cars):
            carriage((i - (cars - 1) / 2) * 3.94, BODY[k.ZONE], striped=k.ZONE != 1)
