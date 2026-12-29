"""The first copy of the travel gazette. Animated meshes, no bitmap inputs.

HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 -P models/printing.py
HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 -P models/printing_verify.py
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
from kit import TAU, ball, box, cylinder, local, piece, pick, u
from letters import pigment
from stamp import face

SOURCE = k.ROOT / "models/printing/press.blend"
ATLAS = k.ROOT / "public/mementos/press-sheet.webp"
STILL = ATLAS.with_name("press-rest.webp")
W, H = 560, 280
FPS, COLS, ROWS = 15, 4, 4
# Distance of the leading edge from the rollers' common tangent.
FEED = (
    0.012,
    0.088,
    0.243,
    0.498,
    0.831,
    1.209,
    1.608,
    2.013,
    2.414,
    2.811,
    3.17,
    3.469,
    3.713,
    3.871,
    3.948,
    3.979,
)
WIDTH, LENGTH, HALF = 4.53, 3.74, 0.014
NIP, BEND, SLOPE = 3.041, 0.696, radians(57)
UPPER, LOWER = 0.561, 0.43
SEGMENTS = 128
JADE, DEEP, SEA = "187a74", "165458", "51ada0"
NAVY, INK, IRON = "22425b", "29283a", "485261"
PAPER, WHITE, CREAM = "fff2ce", "fffbed", "fbe4ab"
RED, WINE, ORANGE = "d73521", "942831", "ff7043"
GOLD, BRASS, WOOD = "ffbd3f", "bb732c", "8e4935"
FACE = (pi / 2, 0, 0)
AXLE = (0, pi / 2, 0)
SIGNS = (-1, 1)
TURN = radians(5)


def guide(dist, front=None):
    """Arc-length transport around the nip, down the slope, then onto the lip.

    At speed a loosely supported leading edge lifts slightly from the delivery
    bed. Varying the tangent and integrating it keeps the stock inextensible.
    """
    ds = 0.002
    s = np.arange(0, 4.32, ds)
    a = np.minimum((s + ds / 2) / BEND, SLOPE)
    a -= np.clip((s + ds / 2 - 3.05) / 0.71, 0, SLOPE - radians(9))
    if front is not None:
        curl = 0.46 * sin(pi * front / FEED[-1])
        flex = np.clip((s - front + 0.87) / 0.87, 0, 1)
        a -= curl * flex**2 * np.clip((s - 0.72) / 0.74, 0, 1)
    d = np.maximum(0, dist) / ds
    indices = np.arange(len(s) + 1)
    y = np.interp(d, indices, np.r_[0, -ds * np.cumsum(np.cos(a))]) - np.minimum(dist, 0)
    z = NIP - np.interp(d, indices, np.r_[0, ds * np.cumsum(np.sin(a))])
    angle = np.interp(d, np.arange(len(a)) + 0.5, a, left=0)
    return y, z, angle


def transport(flat, front):
    x, s, h = flat.T
    y, z, angle = guide(front + s - LENGTH, front)
    return np.column_stack((x, y - h * np.sin(angle), z + h * np.cos(angle)))


def newsprint():
    """A thick sheet with the first 4*(SEGMENTS+1) vertices in transverse rings."""
    vertices = []
    faces = []
    colors = []

    def patch(points, color):
        faces.append(points)
        colors.append(color)

    for j in range(SEGMENTS + 1):
        d = LENGTH * j / SEGMENTS
        vertices.extend(
            [(-WIDTH / 2, d, HALF), (WIDTH / 2, d, HALF), (WIDTH / 2, d, -HALF), (-WIDTH / 2, d, -HALF)]
        )
        if j == 0:
            continue
        for i in range(4):
            p = (j - 1) * 4 + i
            q = (j - 1) * 4 + (i + 1) % 4
            patch((p, p + 4, q + 4, q), PAPER if i == 0 else "dab47c")
    patch((0, 1, 2, 3), CREAM)
    patch(tuple(4 * SEGMENTS + i for i in reversed(range(4))), "dda86a")

    def strip(x1, x2, y0, y1, c, z=0.001):
        # Shared rows prevent cracks even where a border curves over the drum.
        count = max(1, round((y1 - y0) * 34))
        start = len(vertices)
        for i in range(count + 1):
            s = y0 + (y1 - y0) * i / count
            vertices.extend([(x1, s, HALF + z), (x2, s, HALF + z)])
            if i > 0:
                p = start + 2 * (i - 1)
                patch((p, p + 2, p + 3, p + 1), c)

    def emboss(points, c, z):
        # Scan a convex motif in paper space. Its individual strips follow
        # the sheet rather than sliding across it like a rigid sticker.
        edges = list(zip(points, points[1:] + points[:1]))
        start = len(vertices)
        lo = min(p[1] for p in points)
        hi = max(p[1] for p in points)
        count = max(4, round((hi - lo) * 38))
        for i in range(count + 1):
            s = min(hi - 0.0001, max(lo + 0.0001, lo + (hi - lo) * i / count))
            xs = [
                x + (s - a) * (y - x) / (b - a) for (x, a), (y, b) in edges if min(a, b) <= s < max(a, b)
            ]
            vertices.extend([(min(xs), s, HALF + z), (max(xs), s, HALF + z)])
            if i > 0:
                p = start + 2 * (i - 1)
                patch((p, p + 2, p + 3, p + 1), c)

    def spot(x, y, r, c, z):
        emboss([(x + r * cos(TAU * i / 28), y + r * sin(TAU * i / 28)) for i in range(28)], c, z)

    # Masthead, registration dots, rules. No type or word-shaped marks.
    strip(-2.083, 2.083, 0.154, 0.198, NAVY)
    strip(-2.083, 2.083, 0.728, 0.793, NAVY)
    strip(-1.431, 1.111, 0.287, 0.607, NAVY)
    spot(-1.78, 0.448, 0.191, RED, 0.002)
    for i, c in enumerate([RED, GOLD, JADE]):
        spot(1.383 + 0.261 * i, 0.449, 0.089, c, 0.0018)
    strip(-0.024, 0.024, 0.915, 3.411, "9d7958")
    strip(-2.064, 2.064, 3.481, 3.54, NAVY)
    # Two columns. The travel photograph is a sunrise above the coast.
    strip(-2.063, -0.169, 0.936, 2.315, "77c9d5")
    spot(-1.612, 1.289, 0.221, ORANGE, 0.002)
    emboss([(-1.865, 2.05), (-0.926, 1.047), (-0.182, 2.05)], "317878", 0.003)
    emboss([(-1.243, 1.386), (-0.926, 1.047), (-0.621, 1.457)], WHITE, 0.004)
    strip(-2.063, -0.169, 1.956, 2.316, "33688a", 0.005)
    for j in range(2):
        strip(-1.736 + 0.371 * j, -1.133 + 0.37 * j, 2.003 + j * 0.14, 2.071 + j * 0.14, WHITE, 0.006)
    strip(-2.063, -0.692, 2.478, 2.627, RED)
    for i, length in enumerate([1.88, 1.76, 1.257]):
        strip(-2.063, -2.063 + length, 2.806 + 0.201 * i, 2.889 + 0.201 * i, NAVY)
    strip(0.156, 1.729, 0.945, 1.127, RED)
    for i, length in enumerate([1.861, 1.902, 1.479, 1.745]):
        strip(0.156, 0.156 + length, 1.287 + 0.199 * i, 1.376 + 0.199 * i, "495869")
    strip(0.156, 2.063, 2.193, 2.241, "a2764c")
    strip(0.156, 1.234, 2.397, 3.324, "efb540")
    strip(0.226, 1.159, 2.609, 3.109, RED, 0.002)
    strip(0.226, 1.159, 2.667, 2.928, PAPER, 0.003)
    for j in range(3):
        strip(0.276 + 0.313 * j, 0.47 + 0.313 * j, 2.702, 2.879, NAVY, 0.004)
    for x in (0.396, 0.981):
        spot(x, 3.126, 0.091, NAVY, 0.003)
    strip(1.399, 2.052, 2.409, 2.558, JADE)
    for i in range(3):
        strip(1.399, 2.033 - i * 0.048, 2.741 + i * 0.193, 2.831 + i * 0.193, NAVY)
    return np.asarray(vertices), faces, colors


def issue():
    flat, faces, colors = newsprint()
    with piece("First edition"):
        k.mesh(transport(flat, FEED[0]), faces, colors)
    ob = k.PARTS[-1].children[0]
    ob.name = "Paper and ink"
    ob.shape_key_add(name="Fed into the press")
    for frame, front in enumerate(FEED[1:], 2):
        pose = ob.shape_key_add(name=f"Feed {frame:02}")
        pose.data.foreach_set("co", np.asarray(transport(flat, front), dtype=np.float32).ravel())
        for f, w in [(frame - 1, 0), (frame, 1), (frame + 1, 0)]:
            if f <= len(FEED):
                pose.value = w
                pose.keyframe_insert(data_path="value", frame=f)


def disk(x, y, z, r, h, c):
    cylinder((x, y, z), r, h, c, min(h * 0.24, 0.032), 40, rot=FACE)


def roller(name, z, r, hue):
    with piece(name, (0, 0, z)):
        # Registration bands are part of the same lathed surface. Nothing
        # protrudes into the narrow gap that the stock must pass through.
        rings = []
        inks = []
        sections = (-2.423, -2.07, -1.899, -1.576, -1.412, 1.412, 1.576, 1.899, 2.07, 2.423)
        for i, x in enumerate(sections):
            rings.append([(x, r * cos(TAU * j / 96), r * sin(TAU * j / 96)) for j in range(96)])
            if i > 0:
                for j in range(96):
                    if j % 32 in (1, 2):
                        inks.append("81989c")
                    elif j % 32 in (6, 7, 8) and i in (2, 4, 6, 8):
                        inks.append(GOLD)
                    else:
                        inks.append(hue)
        k.loft(rings, inks + [hue, hue])
        for s in SIGNS:
            cylinder((s * 2.349, 0, 0), r + 0.025, 0.126, BRASS, 0.018, 48, rot=AXLE)
            cylinder((s * 2.547, 0, 0), r * 0.516, 0.653, NAVY, 0.016, 40, rot=AXLE)
            cylinder((s * 2.913, 0, 0), r * 0.377, 0.132, GOLD, 0.017, 32, rot=AXLE)
    return k.PARTS[-1]


def press():
    k.collection("02 • Iron and brass")
    with piece("Cast iron frame"):
        box((0, 0.266, 0.158), (5.964, 3.313, 0.316), DEEP, 0.112)
        box((0, 0.19, 0.347), (5.823, 2.993, 0.157), JADE, 0.051)
        box((0, 0.721, 1.097), (5.244, 1.472, 1.575), DEEP, 0.091)
        box((0, 2.345, 2.901), (4.915, 4.146, 0.203), JADE, 0.049)
        box((0, 2.412, 3.218), (4.982, 3.701, 0.193), DEEP, 0.057)
        box((0, 2.514, 3.303), (4.877, 3.399, 0.092), SEA, 0.026)
        for s in SIGNS:
            x = s * 2.655
            box((x, 0, 2.144), (0.52, 1.102, 3.817), JADE, 0.148)
            box((x, -0.551, 2.267), (0.324, 0.119, 2.913), DEEP, 0.052)
            box((x, 0.714, 1.241), (0.548, 2.432, 1.835), JADE, 0.092)
            box((x, 0.087, 4.104), (0.639, 1.271, 0.224), DEEP, 0.067)
            box((x, 0.087, 4.247), (0.693, 1.352, 0.094), SEA, 0.028)
            for h in (0.732, 1.912, 2.534, 3.618):
                disk(x, -0.64, h, 0.123, 0.117, BRASS)
                disk(x, -0.704, h, 0.074, 0.032, GOLD)
            for y in (-0.452, 0.452):
                cylinder((x, y, 4.311), 0.106, 0.125, BRASS, n=6)
        for j in range(3):
            box(
                (0.157, 1.898, 3.384 + j * 0.063),
                (4.201, 2.249, 0.053),
                CREAM if j == 1 else PAPER,
                rot=(j - 1) * 0.008,
            )
    with piece("Delivery rails"):
        d = np.linspace(0.825, 4.065, 88)
        y, z, a = guide(d)

        def bed(x0, x1, depth, thick, color):
            rings = []
            for i in range(len(d)):
                rings.append(
                    [
                        (x, y[i] - h * sin(a[i]), z[i] + h * cos(a[i]))
                        for x, h in [(x0, depth), (x0, depth - thick), (x1, depth - thick), (x1, depth)]
                    ]
                )
            k.loft(rings, color)

        bed(-2.443, 2.443, -0.063, 0.149, "20485c")
        for s in SIGNS:
            for center in (s * 1.816, s * 0.738):
                bed(center - 0.066, center + 0.066, -HALF, 0.054, "949b91")
            x = s * 2.351
            bed(x - 0.084, x + 0.084, 0.078, 0.193, BRASS)
            bed(x - 0.036, x + 0.036, 0.115, 0.063, GOLD)
            box((s * 2.173, y[-1] - 0.066, z[-1] + 0.021), (0.477, 0.125, 0.24), JADE, 0.04)
            box((s * 2.09, y[-1] + 0.128, z[-1] / 2), (0.359, 0.408, z[-1]), DEEP, 0.052)
    upper = roller("Ink roller", NIP + HALF + 0.006 + UPPER, UPPER, NAVY)
    lower = roller("Impression roller", NIP - HALF - LOWER, LOWER, IRON)
    with piece("Gear housing", (-3.491, -0.406, 2.491)):
        box((0.313, 0.483, -0.889), (1.324, 1.045, 2.398), DEEP, 0.142)
        box((0.234, 0.483, -2.255), (1.456, 1.481, 0.472), JADE, 0.075)
        disk(0, 0.105, 0, 0.601, 1.192, JADE)
        disk(0, -0.516, 0, 0.44, 0.276, DEEP)
    with piece("Handwheel", (-3.491, -1.389, 2.491), 0, 0.938):
        disk(0, 0.321, 0, 0.193, 0.949, BRASS)
        disk(0, -0.141, 0, 0.259, 0.244, WINE)
        disk(0, -0.302, 0, 0.129, 0.102, GOLD)
        for j in range(5):
            with local(rot=(0, j * TAU / 5, 0)):
                box((0, 0, 0.592), (0.156, 0.177, 0.828), RED, 0.041)
        # Lathed rim around a fixed axle. No coincident closing faces.
        pts = []
        faces = []
        for j in range(56):
            with_angle = j * TAU / 56
            for q in range(12):
                a = TAU * q / 12
                r = 0.991 + 0.118 * cos(a)
                pts.append((r * cos(with_angle), 0.121 * sin(a), r * sin(with_angle)))
                i = j * 12 + q
                z = j * 12 + (q + 1) % 12
                faces.append((i, z, (z + 12) % 672, (i + 12) % 672))
        k.mesh(pts, faces, RED, smooth=True)
        disk(0, -0.239, 0.951, 0.109, 0.563, NAVY)
        disk(0, -0.481, 0.951, 0.143, 0.222, GOLD)
    hand = k.PARTS[-1]
    for n, slide in enumerate(FEED, 1):
        for obj, angle in [(upper, -slide / UPPER), (lower, slide / LOWER), (hand, -slide / 0.857)]:
            obj.rotation_euler = (0, angle, TURN) if obj == hand else (angle, 0, TURN)
            obj.keyframe_insert(data_path="rotation_euler", frame=n)
    k.collection("03 • Newsprint")
    issue()


def assistant():
    k.collection("04 • Waiting for the first issue")
    with local((3.039, -0.389, 2.051), -0.076, 1.465):
        haru.body()
        # Compress the haunches at the workbench without shifting the paws.
        for child in k.PARTS[-1].children:
            mesh = child.data
            lower = {
                i
                for p in mesh.polygons
                if mesh.materials[p.material_index].name.endswith(haru.OCHRE)
                for i in p.vertices
            }
            for i in lower:
                co = mesh.vertices[i].co
                if co.z < 0.22:
                    co.z = 0.22 + (co.z - 0.22) * 0.595
            mesh.update()
        head, blink = face()
    for n in range(1, 17):
        t = (n - 1) / 15
        turn = min(1, max(0, (t - 0.52) / 0.46))
        rise = turn * turn * (3 - 2 * turn)
        head.location = (
            3.051 - 0.194 * sin(t * pi),
            -0.556 - 0.193 * sin(t * pi),
            2.485 - 0.191 * sin(pi * t) + 0.108 * rise,
        )
        head.rotation_euler = (
            radians(-2 + 12 * sin(pi * t) - 15 * rise),
            radians(3 + 6 * sin(pi * t) - 8 * rise),
            radians(-24 - 5 * sin(pi * t) + 28 * rise),
        )
        for key in ("location", "rotation_euler"):
            head.keyframe_insert(data_path=key, frame=n)
        blink.value = {8: 0.25, 9: 1, 10: 0.5}.get(n, 0)
        blink.keyframe_insert(data_path="value", frame=n)


def studio():
    k.collection("01 • Station print shop")
    with piece("Beech workbench"):
        box((0, -0.7, -0.266), (16, 12, 0.399), WOOD)
        for i in range(10):
            y = 4.1 - i * 1.032
            box((0, y, -0.083), (16, 1.022, 0.166), "d6995e", 0.035)
            for _ in range(9):
                box((u(-6, 6), y + u(-0.454, 0.454), 0.006), (u(0.174, 0.689), 0.037, 0.009), "bd7e46")
        ball((3.21, -0.561, 0.019), (1.792, 1.162, 0.018), "bb7546", 32)
    with piece("Clerestory"):
        box((0, 7, 1), (20, 0.303, 15), "a0d8dc")
        disk(4.785, 6.715, 1.992, 0.652, 0.145, "fff4ba")
        for i in range(14):
            x = i * 1.347 - 7.974
            ball(
                (x, 6.319, u(0.055, 1.4)),
                (u(0.852, 1.752), 0.407, u(0.754, 1.36)),
                pick(["5e9b87", "7bab8a", "77b5a1"]),
                16,
            )
        box((0, 4.836, 0.947), (16, 0.415, 2.008), "bd7347")
        for x in [-5.245, -2.311, 0.893, 4.164]:
            box((x, 4.761, 2.63), (0.18, 0.347, 5.436), WOOD, 0.035)
            box((x + 0.07, 4.578, 2.63), (0.068, 0.06, 5.336), "f1af62")
        box((0, 4.491, 1.961), (16, 0.583, 0.198), "f0b85b", 0.053)
    with piece("Printer's ink", (5.143, 1.421, 0)):
        for i, hue in enumerate([RED, JADE, GOLD]):
            x, y, h = [(-0.57, 0, 0), (0.293, 0.212, 0), (-0.38, 0, 0.85)][i]
            cylinder((x, y, 0.389 + h), 0.381, 0.77, NAVY, 0.042, 24)
            cylinder((x, y, 0.404 + h), 0.401, 0.441, hue, 0.032, 24)
            cylinder((x, y, 0.787 + h), 0.419, 0.124, CREAM, 0.021, 24)
    with piece("Wax pencil cup", (5.394, -1.722, 0)):
        cylinder((0, 0, 0.511), 0.404, 1.005, JADE, 0.048, 32)
        cylinder((0, 0, 0.964), 0.458, 0.147, DEEP, 0.033, 32)
        for j, c in enumerate([RED, GOLD, NAVY]):
            with local(((j - 1) * 0.182, 0.034, 0.923), (0, (j - 1) * 0.178, 0)):
                h = [1.084, 1.436, 1.216][j]
                cylinder((0, 0, h / 2), 0.092, h, c, n=7)
                cylinder((0, 0, h + 0.139), 0.093, 0.29, PAPER, n=7, r2=0.018)
                cylinder((0, 0, h + 0.291), 0.031, 0.092, c, n=7, r2=0.006)
    with piece("Laid paper", (2.949, -2.718, 0.02), -0.178):
        for i in range(6):
            box(
                (0, 0, 0.052 + i * 0.093),
                (2.411, 1.379, 0.094),
                PAPER if i % 2 else "dbb675",
                0.032,
                rot=i * 0.015,
            )
        box((0, 0, 0.584), (0.341, 1.392, 0.081), WINE)


def compose():
    k.layout()
    k.W, k.H = 12.4, 6.2
    k.paint = pigment
    studio()
    with local((-1.436, 0.058, 0), TURN):
        press()
    assistant()
    sc = k.camera_light("First edition", W, 10, False, 21)
    sc.camera.location.z += 2.011
    sc.render.fps = FPS
    sc.frame_start = 1
    sc.frame_end = 16
    sc.cycles.max_bounces = 0
    sc.cycles.use_denoising = False
    sc.cycles.use_animated_seed = False
    sc.render.dither_intensity = 0
    sc.view_settings.gamma = 1
    sc.view_settings.exposure = 0
    sc.render.use_freestyle = True
    lines = sc.view_layers[0].freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Printing ink")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.062, 0.033, 0.035)
    lines.linestyle.alpha = 0.77
    lines.linestyle.thickness = 0.74
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.filepath = "//rendered/press-"
    for frame, name in [(1, "Feed"), (9, "Leading edge"), (14, "Released"), (16, "First copy")]:
        sc.timeline_markers.new(name, frame=frame)
    sc.frame_set(16)
    return sc


def save(source):
    bpy.context.preferences.filepaths.save_version = 0
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active
                view.region_3d.view_perspective = "CAMERA"
                view.overlay.show_overlays = False
                view.shading.color_type = "MATERIAL"
    k.portable_browser_paths()
    bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True, check_existing=False)


def render(scene, folder):
    """Produce complete temporary files first. Both outputs share one rendered final frame."""
    canvas = np.empty((H * ROWS, W * COLS, 4), np.float32)
    scene.render.filepath = str(folder / "frame.png")
    for i in range(len(FEED)):
        scene.frame_set(i + 1)
        bpy.ops.render.render(write_still=True)
        tile = bpy.data.images.load(scene.render.filepath)
        pixels = np.empty(H * W * 4, np.float32)
        tile.pixels.foreach_get(pixels)
        pixels = pixels.reshape(H, W, 4)
        # Blender's buffers begin at the bottom. The player begins at the top left.
        y, x = (ROWS - 1 - i // COLS) * H, (i % COLS) * W
        canvas[y : y + H, x : x + W] = pixels
        bpy.data.images.remove(tile)
    for target, data in [(ATLAS, canvas), (STILL, pixels)]:
        height, width, _ = data.shape
        path = folder / target.name
        out = bpy.data.images.new(
            target.stem, width=width, height=height, alpha=False, float_buffer=False
        )
        out.pixels.foreach_set(data.ravel())
        out.file_format = "WEBP"
        out.save(filepath=str(path), quality=86, save_copy=True)
        bpy.data.images.remove(out)
        check = bpy.data.images.load(str(path))
        if check.file_format != "WEBP" or tuple(check.size) != (width, height) or check.depth != 24:
            raise ValueError(f"Bad export {path.name}")
        bpy.data.images.remove(check)
        print("PRESS", path.name, path.stat().st_size, flush=True)
    if (folder / ATLAS.name).stat().st_size > 2_000_000:
        raise ValueError("Over animation size budget")


if __name__ == "__main__":
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    ATLAS.parent.mkdir(parents=True, exist_ok=True)
    # One filesystem for the atomic renames, away from the live public directory.
    with TemporaryDirectory(prefix=".press-", dir=SOURCE.parent) as scratch:
        folder = Path(scratch)
        sc = compose()
        save(folder / SOURCE.name)
        render(sc, folder)
        for path in (SOURCE, STILL, ATLAS):
            (folder / path.name).replace(path)
