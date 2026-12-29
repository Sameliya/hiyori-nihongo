"""Check the saved Blender poses, contact and exported tiles without re-rendering.

blender -b --factory-startup --python-exit-code 1 -P models/stamp_verify.py
Append -- --record after an intentional change to the animation or its exports.
"""

import hashlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import stamp
from verify_letters import ROOT, digest, require, verify_shader

AUDIT = ROOT / "docs/evidence/railway/stamp.json"
EPS = 0.00001


def vertices(parent, *, widest=False, center=False):
    children = parent.children
    if widest:
        children = [max(children, key=lambda c: c.dimensions.x)]
    return [
        ob.matrix_world @ v.co
        for ob in children
        for v in ob.data.vertices
        if not center or v.co.x**2 + v.co.y**2 < 0.001
    ]


def limits(parent, **opts):
    z = [v.z for v in vertices(parent, **opts)]
    return min(z), max(z)


def pose_hash(scene):
    """Include evaluated bevels, blink geometry and every part's world transform."""
    graph = bpy.context.evaluated_depsgraph_get()
    h = hashlib.sha256()
    for ob in sorted(scene.objects, key=lambda ob: ob.name):
        if ob.type != "MESH":
            continue
        mesh = ob.evaluated_get(graph).data
        data = np.empty(3 * len(mesh.vertices), dtype=np.float32)
        mesh.vertices.foreach_get("co", data)
        h.update(ob.name.encode())
        h.update(data.tobytes())
        h.update(np.asarray(ob.matrix_world).round(5).tobytes())
    return h.hexdigest()


def motion(scene):
    parts = scene.objects
    a, b = parts["Haru • shoulder"], parts["Haru • foreleg"]
    paw = parts["Haru • stamping paw"]
    die, handle = parts["Rubber die"], parts["Lacquer handle"]
    ink = parts["First class paw print"]
    bottom, paper = limits(parts["Air mail"], widest=True)
    desk = limits(parts["Beech counter"], widest=True)[1]
    require(abs(bottom - desk) < EPS, "Envelope is not on the counter")
    require(abs(limits(parts["Haru • holding paw"])[0] - paper) < EPS, "Left paw is not on paper")
    camera = scene.camera.matrix_world.copy()
    poses = []
    for n in range(1, 21):
        scene.frame_set(n)
        require(scene.camera.matrix_world == camera, "Camera moved")
        for start, end, length in [(a, b, 0.736), (b, paw, 0.718)]:
            require(
                ((start.matrix_world @ Vector((0, 0, length))) - end.location).length < EPS,
                f"Frame {n}: detached joint",
            )
        for ob in (handle, paw):
            require((ob.location.xy - die.location.xy).length < EPS, f"Frame {n}: stamp alignment")
        low, high = limits(die)
        grip, top = limits(handle)
        require(
            abs(high - grip) < EPS and abs(top - limits(paw, center=True)[0]) < EPS,
            f"Frame {n}: handle is detached",
        )
        contact = 8 <= n <= 10
        if contact:
            require(
                abs(low - paper) < EPS and (ink.location.xy - die.location.xy).length < EPS,
                f"Frame {n}: die misses impression",
            )
        elif n >= 18:
            require(abs(low - desk) < EPS, f"Frame {n}: die is not resting on the counter")
        else:
            require(low > (paper if n < 17 else desk), f"Frame {n}: early contact")
        require((limits(ink)[1] > paper) == (n >= 8), f"Frame {n}: impression timing")
        poses.append(
            {
                "frame": n,
                "dieBottom": round(low, 4),
                "rubberHeight": round(high - low, 4),
                "geometrySHA256": pose_hash(scene),
            }
        )
    require(len({p["geometrySHA256"] for p in poses}) == 20, "Repeated pose")
    require(
        poses[7]["rubberHeight"] < poses[9]["rubberHeight"] < poses[10]["rubberHeight"],
        "Missing impact compression",
    )
    return poses


def read(path, width, height):
    im = bpy.data.images.load(str(path))
    try:
        require(
            im.file_format == "WEBP" and im.depth == 32 and tuple(im.size) == (width, height),
            f"{path.name}: unexpected format or dimensions",
        )
        data = np.empty(width * height * 4, dtype=np.float32)
        im.pixels.foreach_get(data)
        return data.reshape(height, width, 4)[::-1]
    finally:
        bpy.data.images.remove(im)


def inspect_tiles():
    sheet = read(stamp.SHEET, 1600, 1280)
    rest = read(stamp.STILL, 320, 320)
    gaps = []
    for i in range(20):
        y, x = i // 5 * 320, i % 5 * 320
        tile = sheet[y : y + 320, x : x + 320]
        v, u = np.nonzero(tile[:, :, 3] > 0)
        gaps.append(int(min(v.min(), u.min(), 319 - v.max(), 319 - u.max())))
        require(gaps[-1] >= 10 and len(u) > 30000, f"Tile {i}: clipping or empty image")
    require(
        np.array_equal(tile[:, :, 3], rest[:, :, 3]) and np.abs(tile - rest).mean() < 0.01,
        "Still differs from the last pose",
    )
    return min(gaps)


def validate():
    bpy.ops.wm.open_mainfile(filepath=str(stamp.SOURCE), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    r = scene.render
    require(
        (scene.frame_start, scene.frame_end, r.fps, r.fps_base) == (1, 20, 15, 1),
        "Unexpected timing",
    )
    require(
        r.engine == "CYCLES"
        and r.film_transparent
        and r.use_freestyle
        and scene.view_layers[0].use_freestyle
        and scene.camera.data.type == "ORTHO"
        and r.resolution_x == r.resolution_y == 320
        and r.resolution_percentage == 100,
        "Unexpected camera or render settings",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not scene.compositing_node_group
        and not (scene.sequence_editor and scene.sequence_editor.strips_all),
        "Linked, scripted or composited content",
    )
    for mat in bpy.data.materials:
        verify_shader(mat)
    poses = motion(scene)
    vertices = sum(len(mesh.vertices) for mesh in bpy.data.meshes)
    require(poses == motion(stamp.compose()), "Regenerated poses differ from the saved animation")
    size = stamp.SHEET.stat().st_size + stamp.STILL.stat().st_size
    require(size <= 300_000, "WebP delivery exceeds 300 KB")
    return {
        "frames": 20,
        "fps": 15,
        "columns": 5,
        "rows": 4,
        "tileSize": 320,
        "contactFrames": [8, 9, 10],
        "minPaddingPx": inspect_tiles(),
        "vertices": vertices,
        "bytes": size,
        "files": [
            {"file": f.relative_to(ROOT).as_posix(), "bytes": f.stat().st_size, "sha256": digest(f)}
            for f in (stamp.SOURCE, stamp.SHEET, stamp.STILL)
        ],
        "poses": poses,
    }


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    data = validate()
    if args == ["--record"]:
        AUDIT.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8")
    else:
        require(not args, "Only --record is supported")
        require(
            data == json.loads(AUDIT.read_text(encoding="utf8")), "Animation differs from audit"
        )
    print(
        f"VERIFIED {data['frames']} poses, {data['vertices']} mesh vertices, {data['bytes']} bytes"
    )
