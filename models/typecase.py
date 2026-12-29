"""Still lifes from the hand-setting room.

HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 -P models/typecase.py
HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 -P models/typecase_verify.py

The type face is deliberately empty. In a 256px square its center is (128,120).
"""

from math import cos, pi, radians, sin
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import haru
import kit as k
from kit import TAU, V, ball, beam, box, cylinder, local, piece, pick, poly, u
from letters import pigment
from printing import LENGTH, newsprint

MODELS = k.ROOT / "models/typecase"
OUTPUT = k.ROOT / "public/mementos"
ART = {"room": (900, 360), "block": (256, 256)}
CENTER = (0.5, 0.46875)
ELEV = -13
FACE = (pi / 2, 0, 0)
SIDE = (-1, 1)
WOOD, TEAK, OAK, DARK = "975335", "b36b37", "e5ac62", "532d2b"
JADE, SEA, MINT = "1b6564", "3b9290", "a8d4ad"
GOLD, BRASS, ORANGE = "ffbd42", "bc7736", "ee7142"
PAPER, WHITE, RED, NAVY, INK = "ffe0a5", "fff6dc", "d93925", "243e56", "2c2430"


def block():
    """A standing end-grain block. Slight irregularities are cut into its profile."""
    k.W = k.H = 4.48
    k.collection("01 • Pearwood and boxwood")
    # Each corner has a slightly different facet. The relief widens away from
    # the letter plane, leaving all nicks and rubbing outside the central pad.
    with piece("Pearwood body", rot=FACE):
        levels = [
            (-1.087, 0.907, DARK),
            (-1.026, 0.968, "6f3829"),
            (-0.849, 0.984, "914831"),
            (-0.691, 0.991, "b86736"),
            (-0.642, 0.978, "71321e"),
            (-0.568, 0.983, "93502c"),
            (-0.298, 1, "ac6035"),
            (-0.207, 0.993, "d18b46"),
            (-0.084, 0.962, "754430"),
            (-0.051, 0.94, "be7c49"),
        ]
        outline = [
            (-1.77, -1.996),
            (-1.351, -1.996),
            (-1.17, -1.938),
            (-1.079, -1.993),
            (0.66, -1.992),
            (0.765, -1.957),
            (0.881, -1.993),
            (1.74, -1.99),
            (1.924, -1.888),
            (1.978, -1.723),
            (1.977, -0.669),
            (1.95, -0.539),
            (1.983, -0.419),
            (1.977, 1.79),
            (1.815, 1.994),
            (0.438, 1.995),
            (0.352, 1.958),
            (0.16, 1.992),
            (-1.742, 1.996),
            (-1.91, 1.899),
            (-1.985, 1.722),
            (-1.977, 0.812),
            (-1.944, 0.381),
            (-1.984, 0.304),
            (-1.979, -1.737),
            (-1.904, -1.896),
        ]
        rings = [[(x * scale, y * scale, z) for x, y in outline] for z, scale, _ in levels]
        k.loft(rings, [color for _, _, color in levels[:-1] for _ in outline] + [DARK, "ac723c"])
        box((0, 0, -0.073), (3.677, 3.748, 0.109), "673824", 0.047)
    with piece("Ink-free face", rot=FACE):
        # Correct the height for the shallow view of the lower wooden shoulder.
        box((0, 0, -0.064), (3.426, 3.426 / cos(radians(ELEV)), 0.128), "+f4dfbc", 0.057)
    with piece("Edge wear", rot=FACE):
        for x, y, length, r, c in [
            (-1.29, 1.854, 0.442, 0.051, PAPER),
            (0.916, 1.856, 0.591, -0.063, WOOD),
            (-0.495, -1.856, 0.61, 0.038, "dea465"),
            (1.13, -1.849, 0.312, 0.068, "6f371e"),
            (-1.822, -0.894, 0.46, 1.59, "e9ad6b"),
            (1.821, 0.602, 0.513, 1.527, "dda053"),
        ]:
            with local((x, y, -0.045), r):
                poly(
                    [
                        (-0.52 * length, -0.026),
                        (0.37 * length, -0.025),
                        (0.56 * length, 0.021),
                        (-0.294 * length, 0.049),
                    ],
                    0,
                    0.034,
                    c,
                )
        for x, z, length, c in [
            (-1.07, -0.339, 0.744, "a85930"),
            (-0.189, -0.447, 0.591, "f2ac65"),
            (1.321, -0.378, 0.626, "8c4024"),
            (-0.741, -0.81, 1.176, "ab5f31"),
        ]:
            box((x, -1.968 if z < -0.6 else -1.991, z), (length, 0.028, 0.038), c, 0.01)
    return ELEV, 0


def window():
    with piece("Window on the hill"):
        box((-3.968, 9, 2), (12, 0.227, 13), "9edbe1")
        cylinder((-5.819, 8.424, 1.411), 0.73, 0.082, "+fff1bc", n=56, rot=FACE)
        for x, z, s in [(-7.44, 1.231, 0.453), (-3.5, 1.573, 0.616), (-1.024, 1.417, 0.427)]:
            for j in (-1, 0, 1):
                ball(
                    (x + 0.759 * s * j, 7.948, z - 0.133 * abs(j)),
                    (0.858 * s, 0.126, 0.37 * s * (1.764 - abs(j))),
                    WHITE,
                    18,
                )
        for i in range(12):
            x = -9 + 0.889 * i
            ball(
                (x, 6.762, 0.112),
                (u(0.734, 1.831), 0.481, u(0.234, 1.41)),
                pick(["6fa58f", "579290", "7aaa9f"]),
                16,
            )
        for i in range(15):
            x = -8.24 + i * 0.651
            ball(
                (x, 5.269, 0.827),
                (u(0.411, 0.91), 0.381, u(0.356, 0.945)),
                pick(["a4bd63", "73a351", "73af78", "528d6c"]),
                14,
            )
        box((-3.387, 3.917, 0.63), (11, 0.204, 1.665), "e6b66d")
        for i in range(14):
            box((-7.93 + i * 0.68, 3.774, 0.663), (0.061, 0.143, 1.56), TEAK)
        box((-3.42, 3.587, 1.472), (10.449, 0.691, 0.138), WOOD, 0.039)
        box((-3.42, 3.554, 1.589), (10.48, 0.712, 0.139), OAK, 0.045)
        for x in (-6.838, -4.371, -0.889, 0.631):
            box((x, 3.837, 3.624), (0.185, 0.208, 4.917), WOOD, 0.031)
            box((x + 0.055, 3.713, 3.534), (0.062, 0.068, 4.927), OAK, 0.019)
        box((-3.272, 3.827, 3.801), (10.355, 0.161, 0.096), WOOD)
    with piece("Sill planter", (-5.872, 3.337, 1.669)):
        cylinder((0, 0, 0.352), 0.366, 0.69, "236768", 0.041, 24, 0.483)
        cylinder((0, 0, 0.621), 0.522, 0.161, SEA, 0.042, 28)
        for j in range(8):
            a = j * TAU / 8
            tip = (0.592 * cos(a), 0.413 * sin(a), u(1.093, 1.593))
            beam((0, 0, 0.646), tip, 0.043, "466f38")
            ball(
                tip, (0.542, 0.231, 0.106), pick(["2f855f", "5c9d49", "a2bc43"]), 20, rot=(0, -0.678, a)
            )


def drawers():
    """A well-used bank of type drawers with scooped brass pulls and a few open cases."""
    with piece("Type cabinet", (4.107, 2.601, 0.134), -0.081):
        box((0, 0, 2.387), (7.46, 1.796, 5.143), DARK, 0.041)
        for j in range(5):
            z = 0.431 + j * 0.933
            for i in range(4):
                x = -2.699 + i * 1.799
                shift = {(1, 2): 0.424, (2, 0): 0.296, (3, 3): 0.153}.get((j, i), 0)
                y = -0.98 - shift
                if shift:
                    box((x, -0.874 - shift * 0.5, z - 0.31), (1.648, shift, 0.107), WOOD)
                    for s in SIDE:
                        box((x + s * 0.799, -0.894 - shift * 0.5, z), (0.121, shift, 0.677), OAK)
                color = pick(["a65934", "b36840", "b56634", "9d583a"])
                box((x, y, z), (1.712, 0.191, 0.855), color, 0.048)
                box((x, y - 0.105, z + 0.352), (1.557, 0.049, 0.059), "db8c46", 0.013)
                box((x, y - 0.121, z - 0.087), (0.825, 0.096, 0.281), DARK, 0.041)
                for s in SIDE:
                    cylinder((x + s * 0.314, y - 0.17, z - 0.071), 0.044, 0.078, OAK, n=10, rot=FACE)
                ball((x, y - 0.206, z - 0.035), (0.315, 0.136, 0.126), BRASS, 16)
                box((x, y - 0.313, z + 0.003), (0.479, 0.071, 0.072), "ecad59", 0.026)
        for i in (-1, 1):
            box((i * 3.741, -0.804, 2.091), (0.18, 0.831, 6), WOOD, 0.036)
        box((0, -1.114, 2.754), (7.681, 0.161, 0.112), DARK, 0.029)


def bench():
    with piece("Maple bench"):
        box((0, -0.594, -0.345), (18, 9, 0.456), WOOD)
        for j in range(9):
            y = 3.147 - j * 0.979
            box((0, y, -0.071), (18, 0.973, 0.142), "d79755", 0.032)
            for i in range(9):
                box(
                    (u(-7.7, 7.7), y + u(-0.371, 0.334), 0.005),
                    (u(0.211, 1.047), 0.023, 0.007),
                    "b87341",
                )
        for x, w in [(-7.153, 1.55), (-5.049, 0.46), (-3.777, 2.688), (0.064, 2.034)]:
            poly(
                [(x - 2, -4.76), (x + w - 2, -4.76), (x + w + 2.65, 2.84), (x + 2.65, 2.84)],
                0.01,
                0.016,
                "efb567",
            )
        ball((-2.64, -0.481, 0.037), (1.89, 1.222, 0.018), "a85f35", 36)


def type_tray():
    with piece("Sloping compositor case", (3.475, -0.99, 1.041), (0.437, 0, -0.108)):
        w, h = 6.445, 3.068
        box((0, 0, -0.109), (w, h, 0.262), DARK, 0.042)
        for s in SIDE:
            box((s * (w / 2 - 0.103), 0, 0.18), (0.217, h, 0.492), TEAK, 0.046)
            box((0, s * (h / 2 - 0.101), 0.18), (w, 0.209, 0.489), OAK, 0.037)
        for i in range(1, 8):
            box(((i - 4) * 0.752, 0, 0.221), (0.072, h - 0.402, 0.381), WOOD, 0.017)
        for j in (-1, 0, 1):
            box((0, j * 0.662, 0.217), (w - 0.421, 0.086, 0.414), TEAK, 0.017)
        for j in range(4):
            for i in range(8):
                x = (i - 3.5) * 0.752
                y = (j - 1.5) * 0.661
                if (j, i) in {(0, 4), (1, 0), (1, 6), (2, 3), (3, 5)}:
                    continue
                height = pick([0.392, 0.43, 0.451, 0.498, 0.542])
                if (i + j * 2) % 5 in (0, 1):
                    for t in SIDE:
                        for s in SIDE:
                            z = height + u(-0.027, 0.067)
                            box((x + 0.161 * s, y + 0.134 * t, z / 2), (0.301, 0.241, z), NAVY, 0.013)
                            box(
                                (x + 0.161 * s, y + 0.134 * t, z),
                                (0.279, 0.228, 0.065),
                                pick(["7e938f", "a8b8b1", "c2b999"]),
                                0.024,
                            )
                    continue
                box(
                    (x, y, 0.5 * height), (0.603, 0.529, height), pick([INK, "4d4c53", "395359"]), 0.036
                )
                box((x, y, height), (0.561, 0.479, 0.073), pick(["97a6a1", "b6bbae", "708894"]), 0.024)
                if (i + j) % 3 == 0:
                    box((x, y - 0.157, height + 0.043), (0.119, 0.078, 0.028), NAVY, 0.01)
        for s in SIDE:
            box((s * 1.962, -h / 2 - 0.041, 0.126), (0.731, 0.133, 0.199), DARK, 0.03)
            cylinder(
                (s * 1.962, -h / 2 - 0.171, 0.127), 0.091, 0.66, BRASS, 0.021, 16, rot=(0, pi / 2, 0)
            )
        with local((1.15, 0.653, 0.694), -0.271):
            for s in SIDE:
                beam((-1.546, 0, 0.023), (1.371, 0.139 * s, 0.019), 0.079, GOLD, 0.011)
                beam((1.37, 0.139 * s, 0.019), (1.741, 0.089 * s, -0.125), 0.083, BRASS, 0.01)
            cylinder((-1.376, 0, 0.058), 0.071, 0.141, BRASS, n=16)
    with piece("Oak supports", (3.475, -0.99, 0), -0.108):
        for s in SIDE:
            with local((s * 2.417, 0.031, 0), rot=(pi / 2, 0, pi / 2)):
                poly(
                    [(-1.264, 0.003), (1.218, 0.003), (1.218, 1.419), (-1.264, 0.31)],
                    -0.103,
                    0.105,
                    WOOD,
                    0.036,
                )
        box((0, -1.241, 0.121), (6.238, 0.301, 0.23), WOOD, 0.021)
    with piece("Composing stick and stray sorts", (3.77, -3.161, 0.068), -0.038):
        box((0, 0, 0.042), (4.01, 0.546, 0.103), NAVY, 0.025)
        box((0, 0.233, 0.169), (4.011, 0.083, 0.286), "859590", 0.021)
        for i in range(5):
            box((-1.737 + 0.515 * i, 0, 0.197), (0.461, 0.387, 0.213), "b6b495", 0.031)
        box((0.762, 0, 0.211), (0.137, 0.559, 0.346), BRASS, 0.026)
        for j in range(2):
            with local((-2.642 - 0.804 * j, 0.071 + 0.064 * j, 0.017), -0.218 + j * 0.541):
                box((0, 0, 0.234), (0.638, 0.619, 0.476), WOOD, 0.055)
                box((0, 0, 0.492), (0.592, 0.552, 0.108), WHITE, 0.021)


def papers():
    vertices, faces, colors = newsprint()
    with piece("Bundled editions", (-5.881, -0.986, 0.024), 0.161):
        for j in range(12):
            box(
                (0, 0, 0.054 + 0.109 * j),
                (3.431, 2.855, 0.109),
                PAPER if j % 3 else "edc78e",
                0.022,
                rot=u(-0.026, 0.027),
            )
        x, s, h = vertices.T
        k.mesh(np.column_stack((x * 0.734, (LENGTH / 2 - s) * 0.734, h * 0.734 + 1.327)), faces, colors)
        for x in (-1.111, 1.079):
            box((x, 0, 1.379), (0.146, 2.917, 0.068), RED, 0.023)
            box((x, -1.429, 0.703), (0.147, 0.071, 1.413), RED, 0.023)


def proof():
    """Drape the same illustrated page that comes out of the little press."""
    with local((-2.697, 0.133, 2.127), -0.213, 1.523):
        haru.body()
        haru.head()
    head = k.PARTS[-1]
    head.rotation_euler = (radians(-14), radians(-6), radians(13))
    bpy.context.view_layer.update()
    grip = head.matrix_world @ V((0, -0.883, -0.252))
    with piece("Signed proof", grip, (0, -0.086, 0.038)):
        vertices, faces, colors = newsprint()
        x, s, h = vertices.T
        d = s * 0.51

        # The upper edge is held just below the muzzle. The lower edge curls
        # towards the bench. Every cross-section remains straight across.
        def warp(x, d, h):
            return (x, -0.022 - 0.183 * d - 0.093 * d * d - h, -d - 0.053)

        k.mesh([warp(a * 0.52, b, c * 0.60) for a, b, c in zip(x, d, h)], faces, colors)
        # A wax pencil's single broad loop across the header, with no glyphs.
        path = []
        for i in range(40):
            a = (i / 39) * TAU * 1.054
            path.append(warp(-0.458 + 0.421 * cos(a), 0.224 + 0.135 * sin(a), 0.023))
        for start, end in zip(path, path[1:]):
            beam(start, end, 0.041, RED, round=True)
    with piece("Getting ready to set type", (-4.733, -3.191, 0.064), 0.068):
        axis = (0, pi / 2, 0)
        cylinder((0, 0, 0.068), 0.091, 2.835, RED, n=7, rot=axis)
        cylinder((1.557, 0, 0.068), 0.088, 0.295, PAPER, n=7, r2=0.02, rot=axis)
        cylinder((1.745, 0, 0.068), 0.033, 0.111, INK, n=7, r2=0.006, rot=axis)
    with piece("Ink brayer", (-0.581, -1.418, 0.319), -0.212):
        cylinder((0, 0, 0), 0.298, 1.111, NAVY, 0.044, 32, rot=axis)
        for s in SIDE:
            cylinder((s * 0.581, 0, 0), 0.184, 0.121, BRASS, 0.018, 16, rot=axis)
            beam((0.609 * s, 0, 0), (0.478 * s, -0.436, 0), 0.096, GOLD, 0.019)
        box((0, -0.439, 0), (1.056, 0.107, 0.096), GOLD, 0.022)
        cylinder((0, -1.103, 0), 0.161, 1.281, RED, 0.048, 20, rot=FACE)
        cylinder((0, -0.643, 0), 0.175, 0.233, BRASS, 0.017, 20, rot=FACE)


def lamp():
    with piece("Enamel task light", (1.771, 0.031, 3.157)):
        beam((0, 0, 0.544), (0, 0, 2.594), 0.061, NAVY, round=True)
        cylinder((0, 0, 0.582), 0.182, 0.41, BRASS, 0.039, 24)
        cylinder((0, 0, 0.305), 0.404, 0.254, JADE, 0.058, 32, 0.314)
        cylinder((0, 0, 0.006), 0.943, 0.474, JADE, 0.05, 40, 0.367)
        cylinder((0, 0, -0.194), 0.941, 0.103, SEA, 0.024, 40)
        ball((0, 0, -0.222), (0.339, 0.339, 0.231), "+ffde75", 24)


def room():
    k.W, k.H = 15, 6
    k.collection("01 • Japanese type cabinet")
    window()
    drawers()
    bench()
    lamp()
    k.collection("02 • At the composing bench")
    type_tray()
    papers()
    proof()
    return 17, 1.977


def compose(name):
    k.layout()
    k.rng.seed(18365)
    k.paint = pigment
    angle, height = block() if name == "block" else room()
    scene = k.camera_light(name, ART[name][0], 16, name == "block", angle)
    if name == "block":
        up = V((0, sin(radians(ELEV)), cos(radians(ELEV))))
        scene.camera.location += up * (k.H * (CENTER[1] - 0.5))
        scene["glyph_center"] = list(CENTER)
    else:
        scene.camera.location.z += height
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.render.dither_intensity = 0
    scene.render.use_freestyle = True
    scene.render.image_settings.quality = 93
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    lines = scene.view_layers[0].freestyle_settings.linesets[0]
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle = bpy.data.linestyles.new("Type shop pencil")
    lines.linestyle.color = (0.073, 0.043, 0.032)
    lines.linestyle.alpha = 0.77
    lines.linestyle.thickness = 1.022 if name == "room" else 0.924
    bpy.context.view_layer.update()
    return scene


def render(name, folder):
    scene = compose(name)
    image = folder / ("type-" + name + ".webp")
    info = k.save(scene, image, folder / (name + ".blend"))
    print("SORT", name, info["meshVertices"], image.stat().st_size, flush=True)


if __name__ == "__main__":
    MODELS.mkdir(exist_ok=True, parents=True)
    OUTPUT.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(prefix=".type-", dir=MODELS) as scratch:
        folder = Path(scratch)
        for name in ART:
            render(name, folder)
        for name in ART:
            for path in (MODELS / (name + ".blend"), OUTPUT / ("type-" + name + ".webp")):
                (folder / path.name).replace(path)
