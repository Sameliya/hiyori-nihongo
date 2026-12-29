"""Validate the hand-setting room, face alignment and delivered WebPs.

HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 -P models/typecase_verify.py
Use -- --rerender for a byte comparison using a scratch directory.
"""

from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import typecase
from verify_letters import digest, require, verify_shader
from verify_mementos import geometry


def project(sc, point):
    u, v, _ = world_to_camera_view(sc, sc.camera, point)
    return np.array((u, 1 - v))


def check_face(sc, pixels):
    face = sc.objects["Ink-free face"]
    origin = face.matrix_world.translation
    center = project(sc, origin) * 256
    require(np.allclose(center, (128, 120), atol=0.001), "Incorrect glyph center")
    require(np.allclose(sc["glyph_center"], center / 256), "Stale alignment metadata")
    # Trace the corners and edges in the camera plane to exclude projecting
    # wood and beveled edges from the area reserved for the dynamic glyph.
    graph = bpy.context.evaluated_depsgraph_get()
    axes = sc.camera.matrix_world.to_3x3()
    ray = axes @ Vector((0, 0, -1))
    pixel = sc.camera.data.ortho_scale / 256
    for x in (-90, 0, 90):
        for y in (-90, 0, 90):
            start = origin + axes @ Vector((x * pixel, y * pixel, 5))
            ok, _, normal, _, ob, _ = sc.ray_cast(graph, start, ray)
            require(ok and ob.parent == face and normal.y < -0.999, "Content over the flat glyph plane")
    safe = pixels[30:210, 38:218]
    require(safe[:, :, 3].min() == 1, "Translucency in the glyph area")
    require(
        np.all(safe[:, :, :3].min(axis=(0, 1)) > [0.90, 0.85, 0.65])
        and safe[:, :, :3].std(axis=(0, 1)).max() < 0.024,
        "Marks or low contrast in the glyph area",
    )
    y, x = np.nonzero(pixels[:, :, 3] > 0)
    require(6 <= min(x.min(), y.min(), 255 - x.max(), 255 - y.max()) <= 20, "Unexpected outer padding")
    print("Glyph center (128,120) = 50%, 46.875%. Clear 180×180 px.", flush=True)


def check_room(sc, pixels):
    head = sc.objects["Haru • face"]
    proof = sc.objects["Signed proof"]
    mouth = head.matrix_world @ Vector((0, -0.883, -0.252))
    require((mouth - proof.matrix_world.translation).length < 1e-5, "Detached proof")
    x, y = project(sc, head.matrix_world.translation)
    require(0.26 < x < 0.41 and 0.14 < y < 0.52, "Haru is outside the intended framing")
    # Confirm that the reprographics are visible on the front of the proof.
    corners = np.array(
        [project(sc, ob.matrix_world @ v.co) for ob in proof.children for v in ob.data.vertices]
    )
    x, y = (corners.min(axis=0) * [900, 360]).astype(int)
    x1, y1 = (corners.max(axis=0) * [900, 360]).astype(int)
    require(x > 0 and x1 < 900 and y > 0 and y1 < 360, "Clipped proof")
    r, g, b = pixels[y:y1, x:x1, :3].transpose(2, 0, 1)
    require(
        (b > r + 0.129).sum() > 800 and ((r > 0.72) & (g < 0.49)).sum() > 380,
        "Missing color panels on the proof",
    )


def inspect(name):
    src = typecase.MODELS / (name + ".blend")
    webp = typecase.OUTPUT / ("type-" + name + ".webp")
    bpy.ops.wm.open_mainfile(filepath=str(src), load_ui=False, use_scripts=False)
    sc = bpy.context.scene
    render = sc.render
    width, height = typecase.ART[name]
    block = name == "block"
    require(
        sc["plate"] == webp.stem and render.filepath == "//rendered/" + webp.name,
        "Unmatched scene and output",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not sc.compositing_node_group
        and not (sc.sequence_editor and sc.sequence_editor.strips_all),
        "Unexpected external assets",
    )
    require(
        render.engine == "CYCLES"
        and sc.camera.data.type == "ORTHO"
        and render.use_freestyle
        and render.film_transparent == block
        and (render.resolution_x, render.resolution_y) == (width, height)
        and render.resolution_percentage == 100
        and sc.cycles.samples == 16,
        "Render settings changed",
    )
    for material in bpy.data.materials:
        verify_shader(material)
    saved = geometry(sc)
    image = bpy.data.images.load(str(webp))
    try:
        require(
            image.file_format == "WEBP"
            and tuple(image.size) == (width, height)
            and image.depth == (32 if block else 24),
            f"Invalid WebP {name}",
        )
        values = np.empty(width * height * 4, np.float32)
        image.pixels.foreach_get(values)
        pixels = values.reshape(height, width, 4)[::-1]
        if block:
            check_face(sc, pixels)
        else:
            check_room(sc, pixels)
    finally:
        bpy.data.images.remove(image)
    require(geometry(typecase.compose(name)) == saved, f"{name} geometry changed")
    print("VERIFIED", webp.name, webp.stat().st_size, digest(webp), flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    require(args in ([], ["--rerender"]), "Only --rerender is supported")
    for name in typecase.ART:
        inspect(name)
    if args:
        with TemporaryDirectory(prefix="type-check-") as scratch:
            folder = Path(scratch)
            for name in typecase.ART:
                typecase.render(name, folder)
                out = f"type-{name}.webp"
                require(
                    digest(folder / out) == digest(typecase.OUTPUT / out), f"{out} is not reproducible"
                )
                print("REPRODUCED", out, flush=True)
