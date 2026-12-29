"""Haru cancels a letter. Render the 20 poses and pack them without resizing.

blender -b --factory-startup --python-exit-code 1 -P models/stamp.py
The sheet is row-major from upper left. At 15 fps the paw lands on frame 8
(467 ms, tile index 7). Stop on tile 19, or use stamp-rest.webp for reduced motion.
"""

import sys
from math import cos, pi, radians, sin, sqrt
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import haru
import kit as k
from haru import CREAM, OCHRE, RED, SUNNY, WHITE, pad
from kit import V, ball, box, cylinder, local, piece
from letters import pigment

SOURCE = k.ROOT / "models/stamp/haru.blend"
SHEET = k.ROOT / "public/mementos/stamp-haru.webp"
STILL = SHEET.with_name("stamp-rest.webp")
SIDE, COLS, ROWS, FPS = 320, 5, 4, 15
FRAMES = COLS * ROWS
PAPER = (0.53, -1.31)
DESK = -0.086
DIE = 0.072
WOOD = 0.52
GRIP = 0.172
VERMILION, INK, GOLD = "d42a24", "27384c", "ffbc46"


def post_office():
    with piece("Beech counter"):
        box((0, -1.00, DESK - 0.149), (3.86, 2.24, 0.21), "86432d", 0.094)
        box((0, -1.00, DESK - 0.081), (3.88, 2.26, 0.162), "e5a962", 0.076)
        for x, y, length in [
            (-1.59, -1.25, 0.43),
            (-1.47, -1.42, 0.25),
            (1.53, -1.63, 0.36),
            (1.50, -1.76, 0.57),
        ]:
            box((x, y, DESK + 0.002), (length, 0.023, 0.004), "c78746")
    with piece("Air mail", (-0.105, -1.15, 0), radians(5)):
        box((0, 0, DESK / 2), (2.42, 1.59, -DESK), "fff1ce", 0.027)
        for s in (-1, 1):
            for i in range(12):
                box(
                    ((i - 5.5) * 0.187, s * 0.702, 0.003),
                    (0.096, 0.121, 0.006),
                    VERMILION if i % 2 else "347599",
                    0,
                    radians(-30),
                )
        for j, width in enumerate([0.77, 0.99, 0.69]):
            box((-0.97 + width / 2, 0.078 - 0.216 * j, 0.003), (width, 0.055, 0.006), "735347")
    with piece("Contact under left paw", (-0.744, -0.724, 0.001)):
        ball((0, 0, 0), (0.256, 0.166, 0.001), "d1a870", 32)
    with piece("First class paw print", (*PAPER, -0.018), radians(17)):
        cylinder((0, 0, 0.0015), 0.314, 0.003, VERMILION, n=48)
        cylinder((0, 0, 0.0045), 0.267, 0.003, WHITE, n=48)
        ball((0, -0.064, 0.008), (0.152, 0.105, 0.002), VERMILION, 24)
        for i in (-1, 0, 1):
            ball(
                (i * 0.124, 0.136 - 0.059 * abs(i), 0.008),
                (0.049, 0.068, 0.002),
                VERMILION,
                18,
                rot=-i * 0.39,
            )
    return k.PARTS[-1]


def stamp_parts():
    with piece("Rubber die"):
        cylinder((0, 0, DIE / 2), 0.343, DIE, "392038", 0.008, 48)
    die = k.PARTS[-1]
    with piece("Lacquer handle"):
        cylinder((0, 0, 0.060), 0.365, 0.120, "a82b1d", 0.02, 48)
        cylinder((0, 0, 0.118), 0.351, 0.047, GOLD, 0.01, 48)
        cylinder((0, 0, 0.18), 0.311, 0.087, "923017", 0.015, 48, r2=0.155)
        cylinder((0, 0, 0.286), 0.134, 0.176, RED, 0.012, 40, r2=0.115)
        cylinder((0, 0, 0.333), 0.148, 0.046, GOLD, 0.008, 40)
        cylinder((0, 0, 0.417), 0.137, 0.098, "ba341f", 0.01, 40, r2=0.228)
        cylinder((0, 0, WOOD - 0.046), 0.248, 0.092, RED, 0.025, 40)
    return die, k.PARTS[-1]


def mitten(name, gripping=False):
    with piece(name):
        pad((0, 0, 0), 0.239, 0.224, GRIP, WHITE)
        if gripping:
            for i in (-1, 0, 1):
                pad(
                    (0.122 * i, -0.202 + 0.041 * abs(i), -0.088),
                    0.085,
                    0.071,
                    0.132,
                    WHITE,
                    rot=(-0.44, i * 0.12, 0),
                )
        else:
            for s in (-1, 1):
                pad(
                    (s * 0.073, -0.208, -0.02), 0.010, 0.009, 0.049, "c5875b", rot=(0, -s * 0.15, 0)
                )
    return k.PARTS[-1]


def uniform():
    with piece("Haru • seated haunches", (-0.20, 0.53, -0.047)):
        pad((0, 0, 0), 0.548, 0.381, 0.532, OCHRE)
        for s in (-1, 1):
            pad((s * 0.429, 0.05, -0.055), 0.253, 0.34, 0.411, OCHRE)
        pad((0, -0.205, 0.051), 0.421, 0.202, 0.437, CREAM)
    with piece("Haru • coat and scarf"):
        pad((0, 0.075, 0.60), 0.615, 0.51, 0.718, OCHRE)
        pad((0, -0.180, 0.61), 0.444, 0.345, 0.59, CREAM)
        pad((0, -0.027, 0.98), 0.663, 0.568, 0.203, RED)
        with local((0, -0.444, 0.89), (0.09, 0, 0)):
            rows = []
            for z, width, y in [
                (-0.38, 0.024, -0.18),
                (-0.31, 0.121, -0.18),
                (-0.064, 0.377, -0.137),
                (0.115, 0.427, -0.08),
            ]:
                rows.append(
                    [(width * cos(t * pi / 10), y + 0.061 * sin(t * pi / 10), z) for t in range(20)]
                )
            k.loft(rows, RED, smooth=True)
        for i in range(2):
            pad(
                (-0.54, -0.337, 0.817 - 0.145 * i),
                0.332,
                0.15,
                0.14,
                RED,
                rot=(0.092, -0.52 + 0.78 * i, -0.125),
            )
        for r, y, c in [(0.129, -0.63, "f59524"), (0.086, -0.66, "ffde76")]:
            cylinder((0, y, 0.745), r, 0.047, c, 0.008, 32, rot=(pi / 2, 0, 0))
    return k.PARTS[-1]


def tail():
    # A swept, tapered double coat with the same cream tip as the seated model.
    with piece("Haru • curled tail", (-0.64, 0.52, 0.25)):
        rows = []
        for i in range(45):
            t = i / 44
            angle = -pi / 2 + t * 1.66 * pi
            radius = 0.488 - 0.164 * t
            center = V((-0.61 - cos(angle) * radius, 0.05 * cos(angle), 0.50 + sin(angle) * radius))
            width = (0.184 + 0.076 * sin(t * pi)) * min(
                1, sin((1 - t) * pi * 3.5) * 0.87 + 0.13 if t > 0.85 else 1
            )
            normal = V((-cos(angle), 0, sin(angle)))
            rows.append(
                [
                    center + width * (normal * cos(j * pi / 10) - V((0, sin(j * pi / 10), 0)))
                    for j in range(20)
                ]
            )
        colors = [OCHRE] * (34 * 20) + [CREAM] * (10 * 20) + [OCHRE, CREAM]
        k.loft(rows, colors, smooth=True)
        pad((-0.265, 0, 0.08), 0.466, 0.211, 0.199, OCHRE)
    return k.PARTS[-1]


def face():
    # The saved stationmaster's original mesh and cap remain editable.
    haru.head()
    head = k.PARTS[-1]
    child = max(head.children, key=lambda ob: len(ob.data.vertices))
    child.shape_key_add(name="Basis")
    blink = child.shape_key_add(name="Blink")
    # The eyes and their catchlights are separate closed components in the face mesh.
    for poly in child.data.polygons:
        mat = child.data.materials[poly.material_index].name
        color = mat.split(" · ")[-1]
        if color not in (haru.DARK, WHITE, "916247"):
            continue
        for i in poly.vertices:
            x, y, z = child.data.vertices[i].co
            if (
                0.271 < abs(x) < 0.55
                and y < -0.48
                and -0.06 < z < 0.25
                and (color != WHITE or z > 0.12)
            ):
                d = (abs(x) - 0.406) / 0.104
                blink.data[i].co.z = 0.103 + (z - 0.097) * 0.131 - 0.063 * d * d
                if color != haru.DARK:
                    blink.data[i].co.y = y + 0.064
    return head, blink


def limb(name, length):
    with piece(name):
        pad((0, 0, length / 2), 0.182, 0.186, length / 2 + 0.14, SUNNY)
    joint = k.PARTS[-1]
    joint.rotation_mode = "QUATERNION"
    return joint


def key(ob, frame, **attrs):
    for prop, value in attrs.items():
        setattr(ob, prop, value)
        ob.keyframe_insert(data_path=prop, frame=frame)


def arm(pair, shoulder, paw, outward, n):
    """Two rigid bones. Solve for the elbow with a fixed outward pole."""
    a, b = 0.736, 0.718
    delta = paw - shoulder
    axis = delta.normalized()
    pole = V((outward, 0.50, 0.22))
    bend = (pole - pole.dot(axis) * axis).normalized()
    root = (a * a - b * b + delta.length_squared) / (2 * delta.length)
    reach = sqrt(a * a - root * root)
    elbow = shoulder + axis * root + bend * reach
    for joint, p, q in [(pair[0], shoulder, elbow), (pair[1], elbow, paw)]:
        key(joint, n, location=p, rotation_quaternion=(q - p).to_track_quat("Z", "Y"))


# x/y shift, die clearance from paper, compression, nod, yaw, head tilt,
# torso lift, blink, tail swing. Frames 8–10 are a continuous contact.
POSES = [
    (-0.04, 0.02, 0.078, 0, 3, 23, -7, 0.00, 0, 4),
    (-0.02, 0.01, 0.074, 0, 7, 23, -5, -0.03, 0, 9),
    (0.00, 0.00, 0.095, 0, 9, 24, -4, -0.05, 0, 16),
    (0.02, 0.00, 0.193, 0, 7, 25, -5, 0.00, 0, 22),
    (0.04, 0.00, 0.331, 0, 3, 23, -7, 0.07, 0, 24),
    (0.03, 0.00, 0.383, 0, 0, 22, -7, 0.09, 0, 20),
    (0.01, 0.00, 0.251, 0, 4, 21, -4, 0.01, 0.33, 9),
    (0.00, 0.00, 0.000, 0.032, 11, 20, 1, -0.115, 1, 0),
    (0.00, 0.00, 0.000, 0.027, 14, 19, 2, -0.142, 1, -5),
    (0.00, 0.00, 0.000, 0.012, 11, 17, 1, -0.10, 0.37, -3),
    (0.02, 0.02, 0.102, 0, 7, 15, 0, -0.04, 0, 7),
    (0.10, 0.06, 0.269, 0, 4, 13, -2, 0.01, 0, 21),
    (0.27, 0.12, 0.395, 0, 0, 10, -4, 0.07, 0, 32),
    (0.53, 0.21, 0.401, 0, -7, 6, -6, 0.11, 0, 37),
    (0.76, 0.36, 0.282, 0, -15, 3, -8, 0.15, 0, 30),
    (0.90, 0.49, 0.115, 0, -23, 1, -10, 0.17, 0, 16),
    (0.96, 0.56, -0.033, 0, -26, -2, -10, 0.155, 0, 6),
    (0.97, 0.58, DESK, 0.008, -24, -3, -8, 0.131, 0, 7),
    (0.97, 0.58, DESK, 0.002, -20, -2, -6, 0.103, 0, 18),
    (0.97, 0.58, DESK, 0, -19, 0, -5, 0.10, 0, 26),
]


def animate():
    k.collection("01 • Letters")
    ink = post_office()
    # Contact occlusion is a thin solid on the receiving surface. It recedes
    # into the paper or wood as soon as the die lifts clear of it.
    with piece("Letter contact"):
        cylinder((0, 0, 0.001), 0.393, 0.002, "dab784", n=40)
    paper_shade = k.PARTS[-1]
    with piece("Counter contact"):
        cylinder((0, 0, 0.001), 0.383, 0.002, "ad613a", n=40)
    desk_shade = k.PARTS[-1]
    die, handle = stamp_parts()
    k.collection("02 • Haru")
    coat = uniform()
    head, blink = face()
    plume = tail()
    holding = mitten("Haru • holding paw")
    binding = mitten("Haru • stamping paw", gripping=True)
    pair = (limb("Haru • shoulder", 0.736), limb("Haru • foreleg", 0.718))
    support = limb("Haru • supporting foreleg", 0.98)
    fixed = V((-0.757, -0.728, GRIP))
    holding.location = fixed
    holding.rotation_euler.z = -0.167
    for n, (dx, dy, lift, compression, pitch, yaw, tilt, bob, shut, wag) in enumerate(POSES, 1):
        x, y = PAPER[0] + dx, PAPER[1] + dy
        z = lift + DIE - compression
        key(
            die,
            n,
            location=(x, y, lift),
            scale=(1 + compression, 1 + compression, 1 - compression / DIE),
        )
        key(handle, n, location=(x, y, z))
        hand = V((x, y, z + WOOD + GRIP))
        key(binding, n, location=hand, rotation_euler=(0, 0, radians(13 + dx * 27)))
        key(ink, n, location=(*PAPER, -0.025 if n < 8 else 0.0001))
        shadow = max(0.02, 1 - lift * 3.5) if n <= 10 else 0.02
        key(
            paper_shade,
            n,
            location=(x + 0.026, y, 0 if n <= 10 else -0.05),
            scale=(shadow, shadow, 1),
        )
        key(
            desk_shade,
            n,
            location=(x + 0.013, y, DESK if n >= 17 else DESK - 0.02),
            scale=(1, 1, 1) if n >= 18 else (0.81, 0.81, 1),
        )
        base = V((-0.255 + dx * 0.218, 0.22 + 0.38 * bob, bob))
        key(coat, n, location=base, rotation_euler=(radians(pitch * 0.23), 0, radians(9 - 7 * dx)))
        key(
            head,
            n,
            location=base + V((0.058, -0.164 + 0.35 * bob, 1.756 + 0.32 * bob)),
            rotation_euler=tuple(map(radians, (pitch, tilt, yaw))),
        )
        key(blink, n, value=shut)
        key(plume, n, rotation_euler=(0, radians(wag), radians(wag * 0.25)))
        arm(pair, base + V((0.494, -0.248, 0.776)), hand, 1, n)
        start = base + V((-0.44, -0.204, 0.745))
        key(
            support,
            n,
            location=start,
            rotation_quaternion=(fixed - start).to_track_quat("Z", "Y"),
            scale=(1, 1, (fixed - start).length / 0.98),
        )


def compose():
    k.layout()
    k.paint = pigment
    k.W = k.H = 4.68
    animate()
    sc = k.camera_light("Post office", SIDE, 12, True, 24)
    sc.camera.location.z += 1.07
    sc.frame_start, sc.frame_end = 1, FRAMES
    sc.render.fps = FPS
    sc.cycles.max_bounces = 0
    sc.cycles.use_denoising = False
    sc.cycles.use_animated_seed = False
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.render.use_freestyle = True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Pencil")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.084, 0.052, 0.045)
    lines.linestyle.alpha = 0.80
    lines.linestyle.thickness = 0.65
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.filepath = "//rendered/stamp-"
    sc.timeline_markers.new("Read", frame=1)
    sc.timeline_markers.new("Lift", frame=6)
    sc.timeline_markers.new("Contact", frame=8)
    sc.timeline_markers.new("Release", frame=11)
    sc.timeline_markers.new("Set down", frame=18)
    sc.frame_set(1)
    return sc


def save(scene):
    SOURCE.parent.mkdir(exist_ok=True, parents=True)
    bpy.context.preferences.filepaths.save_version = 0
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
                area.spaces.active.overlay.show_overlays = False
                area.spaces.active.shading.color_type = "MATERIAL"
    k.portable_browser_paths()
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE), compress=True, check_existing=False)


def pack(scene):
    """Copy complete RGBA tiles. All motion comes from 3D poses rendered by Cycles."""
    SHEET.parent.mkdir(exist_ok=True, parents=True)
    canvas = np.zeros((SIDE * ROWS, SIDE * COLS, 4), dtype=np.float32)
    with TemporaryDirectory(prefix="haru-") as scratch:
        path = str(Path(scratch) / "frame.png")
        scene.render.filepath = path
        for i in range(FRAMES):
            scene.frame_set(i + 1)
            bpy.ops.render.render(write_still=True)
            tile = bpy.data.images.load(path)
            pixels = np.empty(SIDE * SIDE * 4, dtype=np.float32)
            tile.pixels.foreach_get(pixels)
            # Both the PNG tiles and the byte canvas use straight alpha and sRGB.
            pixels = pixels.reshape((SIDE, SIDE, 4))
            y, x = (ROWS - 1 - i // COLS) * SIDE, (i % COLS) * SIDE
            canvas[y : y + SIDE, x : x + SIDE] = pixels
            bpy.data.images.remove(tile)
    for file, data in [(SHEET, canvas), (STILL, pixels)]:
        height, width, _ = data.shape
        out = bpy.data.images.new(
            file.stem, width=width, height=height, alpha=True, float_buffer=False
        )
        out.pixels.foreach_set(data.ravel())
        out.file_format = "WEBP"
        out.save(filepath=str(file), quality=86, save_copy=True)
        bpy.data.images.remove(out)
        print("STAMP", file.name, file.stat().st_size, flush=True)


if __name__ == "__main__":
    scene = compose()
    save(scene)
    pack(scene)
