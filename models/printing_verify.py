"""Inspect the first edition and reconstruct every 3D pose without writing project files.

HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 -P models/printing_verify.py
Append -- --rerender to render all sixteen tiles again and compare both WebP files byte for byte.
"""

from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import printing as p
from stamp_verify import pose_hash
from verify_letters import digest, require, verify_shader


def contact(scene):
    """Check the underside of the settled sheet against the actual output rails."""
    tray = scene.objects["Delivery rails"]
    page = scene.objects["Paper and ink"]
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = page.evaluated_get(graph).data
    for row in (24, 60, 85, 114, 127):
        # The underside spans a straight line across the bed at each feed position.
        point = mesh.vertices[row * 4 + 3].co.copy()
        tangent = mesh.vertices[row * 4 + 7].co - mesh.vertices[row * 4 - 1].co
        down = Vector((0, -tangent.z, tangent.y)).normalized()
        for rail in (-1.816, 0.738):
            point.x = rail
            match = False
            for child in tray.children:
                transform = child.matrix_world.inverted() @ page.matrix_world
                ray = transform.to_3x3() @ down
                origin = transform @ point
                ok, q, _, _ = child.ray_cast(origin - ray * 0.04, ray, distance=0.08, depsgraph=graph)
                if ok and (q - origin).length < 0.001:
                    match = True
                    break
            require(match, f"Delivery rail contact missing under row {row}")


def poses(scene):
    bpy.context.view_layer.update()
    camera = scene.camera.matrix_world.copy()
    page = scene.objects["Paper and ink"]
    upper = scene.objects["Ink roller"]
    lower = scene.objects["Impression roller"]
    wheel = scene.objects["Handwheel"]
    require(len(page.data.shape_keys.key_blocks) == 16, "Missing editable deformation keys")
    flat, _, _ = p.newsprint()
    hashes = []
    for n, advance in enumerate(p.FEED, 1):
        scene.frame_set(n)
        require(camera == scene.camera.matrix_world, f"Camera moved on frame {n}")
        graph = bpy.context.evaluated_depsgraph_get()
        cloth = page.evaluated_get(graph).data
        xyz = np.empty(len(cloth.vertices) * 3, dtype=np.float32)
        cloth.vertices.foreach_get("co", xyz)
        xyz = xyz.reshape(-1, 3)
        # Includes the colored masthead and every rule and photograph.
        require(np.max(abs(xyz - p.transport(flat, advance))) < 0.00001, f"Detached printing at {n}")
        rings = xyz[: (p.SEGMENTS + 1) * 4].reshape(-1, 4, 3)
        mid = rings.mean(axis=1)
        length = np.linalg.norm(np.diff(mid, axis=0), axis=1).sum()
        require(abs(length - p.LENGTH) < 0.00025, f"Sheet stretched at {n}")
        require(np.allclose(rings[:, 1, 0] - rings[:, 0, 0], p.WIDTH), f"Sheet narrowed at {n}")
        for roll, sign, radius in [(upper, -1, p.UPPER), (lower, 1, p.LOWER)]:
            center = page.matrix_world.inverted() @ roll.matrix_world.translation
            gap = np.linalg.norm(xyz[:, 1:] - np.asarray(center.yz), axis=1).min() - radius
            require(gap > -0.00001, f"{roll.name}: sheet penetrates the surface at {n}")
            if advance < p.LENGTH:
                require(gap < 0.007, f"{roll.name}: no contact at {n}")
            require(
                abs(sign * roll.rotation_euler.x * radius - advance) < 0.00001,
                f"{roll.name}: inconsistent travel at {n}",
            )
        require(abs(wheel.rotation_euler.y * 0.857 + advance) < 0.00001, "Incorrect drive rate")
        for part in wheel.children:
            transform = page.matrix_world.inverted() @ part.matrix_world
            require(
                max((transform @ v.co).x for v in part.data.vertices) < -p.WIDTH / 2,
                f"Wheel overlaps paper at {n}",
            )
        hashes.append(pose_hash(scene))
    require(len(set(hashes)) == 16, "Repeated 3D pose")
    contact(scene)
    return hashes


def read(path, w, h):
    image = bpy.data.images.load(str(path))
    try:
        require(
            image.file_format == "WEBP" and image.depth == 24 and tuple(image.size) == (w, h),
            f"{path.name}: wrong dimensions or format",
        )
        data = np.empty(w * h * 4, dtype=np.float32)
        image.pixels.foreach_get(data)
        return data.reshape(h, w, 4)[::-1, :, :3]
    finally:
        bpy.data.images.remove(image)


def inspect():
    bpy.ops.wm.open_mainfile(filepath=str(p.SOURCE), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    r = scene.render
    require(
        (scene.frame_start, scene.frame_end, scene.frame_current, r.fps, r.fps_base)
        == (1, 16, 16, 15, 1),
        "Incorrect timeline",
    )
    require(
        r.engine == "CYCLES"
        and r.use_freestyle
        and scene.view_layers[0].use_freestyle
        and scene.camera.data.type == "ORTHO"
        and not r.film_transparent
        and not scene.cycles.use_animated_seed
        and r.resolution_percentage == 100
        and (r.resolution_x, r.resolution_y) == (560, 280),
        "Incorrect camera or rendering settings",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not scene.compositing_node_group
        and not (scene.sequence_editor and scene.sequence_editor.strips_all),
        "Press must use local geometry only",
    )
    for material in bpy.data.materials:
        verify_shader(material)
    stock = sum(len(mesh.vertices) for mesh in bpy.data.meshes)
    saved = poses(scene)
    atlas = read(p.ATLAS, 2240, 1120)
    last = read(p.STILL, 560, 280)
    tiles = atlas.reshape(4, 280, 4, 560, 3).transpose(0, 2, 1, 3, 4).reshape(16, 280, 560, 3)
    difference = np.abs(tiles[-1] - last).mean()
    require(difference < 0.016, "Final tile does not match still")
    require(np.abs(np.diff(tiles, axis=0)).mean(axis=(1, 2, 3)).min() > 0.003, "Duplicated frame")
    require(p.ATLAS.stat().st_size < 2_000_000, "Sheet exceeds 2 MB")
    again = p.compose()
    require(poses(again) == saved, "The saved and rebuilt meshes differ")
    print(f"VERIFIED {stock} vertices, 16 poses, still mean error {difference:.5f}", flush=True)
    return again


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    require(args in ([], ["--rerender"]), "Only --rerender is supported")
    scene = inspect()
    if args:
        with TemporaryDirectory(prefix="print-check-") as scratch:
            folder = Path(scratch)
            p.render(scene, folder)
            for path in (p.STILL, p.ATLAS):
                require(
                    digest(path) == digest(folder / path.name), f"{path.name}: regenerated file differs"
                )
                print("REPRODUCED", path.name, digest(path), flush=True)
