"""Hiyori app icon. Render one 2048px master and export all four opaque RGB PNGs.

blender -b --factory-startup --python-exit-code 1 -P models/icon.py
blender -b --factory-startup --python-exit-code 1 -P models/icon.py -- --check
blender -b models/icon/icon.blend -F PNG -o //rendered/hiyori- -f 1

The last command renders the editable primary composition directly at 1536px.
No desktop Python packages, bitmap textures or network resources are required.
"""

import hashlib
from math import pi, radians, hypot
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
import zlib

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import haru
import kit as k
from kit import ball, box, cylinder, local, piece, poly

SOURCE = k.ROOT / "models/icon/icon.blend"
OUT = k.ROOT / "public/icons"
FILES = {
    "hiyori-192.png": 192,
    "hiyori-512.png": 512,
    "apple-touch-icon.png": 180,
    "hiyori-maskable.png": 512,
}
WIDE, STANDARD = 2048, 1536
SPAN = 2.74
FACE = (pi / 2, 0, 0)

# Each material has three solid pigments so the cap and eye highlights stay
# distinct at small sizes without adding a bitmap or fine-grained noise.
SWATCHES = {
    haru.SUNNY: ("c44b21", "f38224", "ffa432"),
    haru.CREAM: ("dfa777", "ffe0b4", "fff3cf"),
    haru.WHITE: ("e8b883", "fff1d4", "fffdf0"),
    haru.DARK: ("25172b", "341e29", "46232a"),
    haru.NOSE: ("11132b", "23172b", "392330"),
    haru.CAP: ("101b39", "183558", "254a79"),
    "29425d": ("142341", "1c3862", "264976"),
    "16273d": ("0b1533", "112745", "162d50"),
    "d95726": ("982840", "dc3833", "ff6131"),
    "ef9366": ("df4331", "f86949", "ff7c57"),
    "efaa38": ("ec7420", "ffaf29", "ffd245"),
    "ffdd6c": ("ffb326", "ffdc54", "fff3a6"),
    "973d27": ("82222e", "af322b", "cc492b"),
    "navy": ("122643", "17436a", "236788"),
    "cherry": ("881837", "b91f2b", "e9342a"),
    "vermilion": ("b41a22", "e52a24", "fb4934"),
    "amber": ("cf5322", "ff9d24", "ffce37"),
    "flap": ("ab1e24", "ec342a", "ff5542"),
}


def enamel(key):
    if key in k.COLORS:
        return k.COLORS[key]
    colors = SWATCHES.get(key, (key, key, key))
    mat = bpy.data.materials.new("Enamel · " + key)
    mat.diffuse_color = (*k.srgb(colors[2]), 1)
    if mat.node_tree is None:
        mat.use_nodes = True
    graph = mat.node_tree
    graph.nodes.clear()

    def node(kind, x):
        n = graph.nodes.new("ShaderNode" + kind)
        n.location = (x, 0)
        return n

    geo = node("NewGeometry", -780)
    keylight = node("VectorMath", -550)
    keylight.operation = "DOT_PRODUCT"
    keylight.inputs[1].default_value = (-0.48, -0.66, 0.586)
    ramp = node("ValToRGB", -310)
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[1].position = 0.575
    ramp.color_ramp.elements.new(0.095)
    for layer, c in zip(ramp.color_ramp.elements, colors):
        layer.color = (*k.srgb(c), 1)
    emission = node("Emission", 5)
    output = node("OutputMaterial", 240)
    connect = graph.links.new
    connect(geo.outputs["Normal"], keylight.inputs[0])
    connect(keylight.outputs["Value"], ramp.inputs[0])
    connect(ramp.outputs["Color"], emission.inputs["Color"])
    connect(emission.outputs[0], output.inputs["Surface"])
    k.COLORS[key] = mat
    return mat


def portrait():
    # Reuse the original face. Raise the station cap and increase the contrast
    # of the eyes and cheek markings on this copy of Haru's editable geometry.
    haru.head()
    head = k.PARTS[-1]
    head.location = (0, 0, 0)
    head.rotation_euler = (radians(-1), radians(-4), radians(8))
    hat = {haru.CAP, "29425d", "d95726", "16273d", "efaa38", "ffdd6c"}
    for ob in head.children:
        mesh = ob.data
        keys = [mat.name.split(" · ")[1] for mat in mesh.materials]
        vertices = {}
        for face in mesh.polygons:
            vertices.setdefault(keys[face.material_index], set()).update(face.vertices)
        for color, indices in vertices.items():
            for i in indices:
                v = mesh.vertices[i]
                x, y, z = v.co
                s = 1 if x > 0 else -1
                if color in hat:
                    v.co = ((x + 0.27) * 1.20 - 0.26, y * 1.16 - 0.032, (z - 0.699) * 1.35 + 0.763)
                elif (
                    color in {haru.DARK, haru.WHITE, "916247"}
                    and 0.288 < abs(x) < 0.54
                    and -0.048 < z < 0.2315
                ):
                    if color == haru.WHITE and z < 0.119:
                        continue
                    v.co = (
                        s * 0.406 + (x - s * 0.406) * 1.14,
                        y - 0.008,
                        0.097 + (z - 0.097) * 1.09,
                    )
                elif color == "ef9366":
                    v.co = (
                        s * 0.65 + (x - s * 0.655) * 1.21,
                        y - 0.018,
                        (z + 0.137) * 1.42 - 0.125,
                    )
        mesh.update()


def letter():
    # The envelope occupies the foreground, with folded wings, a raised flap
    # and an enamel seal. Its top edge sits under the muzzle.
    with piece(
        "Letter from the station", (0.047, -0.974, -0.660), (0, 0.061, 0), (0.986, 1, 0.948)
    ):
        box((0, 0, 0), (1.522, 0.146, 0.837), "cherry", 0.066)
        with local((0, -0.075, 0), FACE):
            for s in (-1, 1):
                poly(
                    [(s * 0.74, -0.395), (s * 0.74, 0.385), (-s * 0.087, -0.086)],
                    0,
                    0.026,
                    "vermilion",
                    0.006,
                )
            poly([(-0.738, -0.399), (0, 0.006), (0.738, -0.399)], 0.024, 0.048, "cherry", 0.008)
            poly([(-0.739, 0.396), (0, -0.185), (0.739, 0.396)], 0.045, 0.074, haru.WHITE, 0.009)
            poly([(-0.666, 0.392), (0, -0.090), (0.666, 0.392)], 0.075, 0.101, "flap", 0.009)
            cylinder((0, -0.08, 0.125), 0.151, 0.079, "cherry", 0.016, 40)
            cylinder((0, -0.068, 0.157), 0.139, 0.081, "amber", 0.017, 40)
            ball((-0.033, -0.023, 0.194), (0.045, 0.032, 0.01), "fff196", 16)
    with piece("Paws and collar", (-0.019, 0, 0.026)):
        ball((0, -0.019, -0.615), (0.782, 0.49, 0.414), "navy", 36)
        for s in (-1, 1):
            ball((s * 0.723 + 0.055, -0.677, -0.641), (0.211, 0.358, 0.246), haru.SUNNY, 28)
            with local((s * 0.722 + 0.056, -1.048, -0.693 - 0.04 * s), (0, 0.199 * s, 0)):
                ball((0, 0, 0), (0.18, 0.151, 0.211), haru.CREAM, 32)
                for j in (-1, 1):
                    ball((0.056 * j, -0.134, 0.034), (0.01, 0.016, 0.046), "cd975d", 16)


def sunrise():
    with piece("Sunlit platform"):
        box((0, 3.7, 0), (7, 0.15, 7), "ffcc48")
        cylinder((0, 3.1, 0.22), 1.233, 0.128, "fff39f", n=144, rot=FACE)
        ball((-0.342, 2.7, -2.253), (3.31, 0.11, 1.643), "22698a", 96)


def compose():
    k.layout()
    k.W = k.H = SPAN
    k.paint = enamel
    k.collection("Portrait • Haru")
    portrait()
    letter()
    k.collection("Sky")
    sunrise()
    sc = k.camera_light("App icon", STANDARD, 12, False, 0)
    sc.camera.location.x = 0.016
    sc.camera.location.z = 0.022
    sc.camera.name = "Primary"
    sc.camera.data.name = "Primary"
    safe = sc.camera.copy()
    safe.data = sc.camera.data.copy()
    safe.name = "Maskable"
    safe.data.name = "Maskable"
    safe.data.ortho_scale = SPAN * WIDE / STANDARD
    sc.collection.objects.link(safe)
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.dither_intensity = 0
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.compression = 100
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.render.use_freestyle = True
    lines = sc.view_layers[0].freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Postal ink")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.091, 0.021, 0.026)
    lines.linestyle.thickness = 5.9
    lines.linestyle.alpha = 0.9
    sc.render.filepath = "//rendered/hiyori-"
    bpy.context.view_layer.update()
    return sc


def save():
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


def png(path, data):
    """Write sRGB PNG directly. No alpha plane or machine-specific metadata."""

    def chunk(kind, payload):
        return (
            struct.pack(">I", len(payload))
            + kind
            + payload
            + struct.pack(">I", zlib.crc32(kind + payload))
        )

    height, width, _ = data.shape
    payload = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    rows = data.reshape(height, width * 3)
    plain = np.zeros((height, 1), dtype=np.uint8)
    raw = np.hstack([plain, rows]).tobytes()
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", payload)
        + chunk(b"sRGB", bytes([0]))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def downsample(rgb, size):
    """Supersample the rendered scene with a band-limited separable filter."""
    n = rgb.shape[0]
    ratio = n / size
    pos = (np.arange(size) + 0.5) * ratio - 0.5
    idx = np.floor(pos[:, None]).astype(np.int32) + np.arange(-int(2 * ratio), int(2 * ratio) + 2)
    offset = (pos[:, None] - idx) / ratio
    weights = np.sinc(offset) * np.sinc(offset / 2)
    weights[np.abs(offset) >= 2] = 0
    weights = (weights / weights.sum(axis=1, keepdims=True)).astype(np.float32)
    idx = np.clip(idx, 0, n - 1)

    def reduce_axis(arr):
        return np.einsum("ij,ijxy->ixy", weights, arr[idx], optimize=True)

    filtered = reduce_axis(reduce_axis(rgb).transpose(1, 0, 2)).transpose(1, 0, 2)
    rgb = np.clip(np.rint(filtered * 255), 0, 255).astype(np.uint8)
    # Group nearly identical antialiasing shades without moving the outlines.
    codes = (rgb.reshape(-1, 3).astype(np.int32) // 8) @ [1024, 32, 1]
    count = np.maximum(1, np.bincount(codes))
    palette = np.stack(
        [np.bincount(codes, weights=channel) / count for channel in rgb.reshape(-1, 3).T], axis=1
    )
    return np.rint(palette[codes]).astype(np.uint8).reshape(rgb.shape)


def render(sc):
    OUT.mkdir(exist_ok=True, parents=True)
    sc.camera = sc.objects["Maskable"]
    sc.render.resolution_x = sc.render.resolution_y = WIDE
    with TemporaryDirectory(prefix="station-icon-") as scratch:
        path = str(Path(scratch) / "master.png")
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(path)
        rgba = np.empty(WIDE * WIDE * 4, dtype=np.float32)
        image.pixels.foreach_get(rgba)
        bpy.data.images.remove(image)
    rgb = rgba.reshape(WIDE, WIDE, 4)[::-1, :, :3]
    inset = (WIDE - STANDARD) // 2
    main = rgb[inset:-inset, inset:-inset]
    for name, size in FILES.items():
        png(OUT / name, downsample(rgb if "maskable" in name else main, size))


def check():
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE), load_ui=False, use_scripts=False)
    sc = bpy.context.scene
    if (
        bpy.data.images
        or bpy.data.libraries
        or bpy.data.texts
        or bpy.utils.blend_paths(absolute=False)
    ):
        raise ValueError("Linked assets found")
    if not (
        sc.camera.name == "Primary"
        and sc.render.engine == "CYCLES"
        and sc.render.use_freestyle
        and sc.render.image_settings.color_mode == "RGB"
        and not sc.render.film_transparent
        and sc.render.resolution_x == sc.render.resolution_y == STANDARD
    ):
        raise ValueError("Incorrect rendering settings")
    dg = bpy.context.evaluated_depsgraph_get()
    objects = sc.collection.children["Portrait • Haru"].objects
    points = []
    for o in objects:
        if o.type != "MESH":
            continue
        mesh = o.evaluated_get(dg).data
        if not mesh.polygons or any(t.area <= 0 for t in mesh.loop_triangles):
            raise ValueError(o.name + " invalid mesh")
        points.extend(o.matrix_world @ v.co for v in mesh.vertices)
    for label in ("Primary", "Maskable"):
        camera = sc.objects[label]
        mat = camera.matrix_world.inverted()
        coords = [mat @ p for p in points]
        diameter = camera.data.ortho_scale
        reach = max(hypot(v.x, v.y) for v in coords) / diameter
        radius = max(max(abs(v.x), abs(v.y)) for v in coords) / diameter
        print(f"{label}: radius={reach:.4f}, minimum margin={0.5 - radius:.4f}", flush=True)
        if radius > 0.48 or (label == "Maskable" and reach > 0.395):
            raise ValueError(label + " margin violation")
    for name, size in FILES.items():
        path = OUT / name
        raw = path.read_bytes()
        icon = bpy.data.images.load(str(path))
        if raw[24:26] != bytes((8, 2)) or tuple(icon.size) != (size, size) or icon.depth != 24:
            raise ValueError(name + " incorrect dimensions or alpha")
        bpy.data.images.remove(icon)
        print("ICON", name, len(raw), hashlib.sha256(raw).hexdigest(), flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if args not in ([], ["--check"]):
        raise ValueError("Only --check is supported")
    if not args:
        sc = compose()
        save()
        render(sc)
    check()
