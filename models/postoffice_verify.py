"""Check the three models, 16 departure poses and four deliveries offline.

blender -b --factory-startup --python-exit-code 1 -P models/postoffice_verify.py
Append -- --record only when accepting intentional changes to the assets.
"""

import hashlib
import json
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import postoffice as office
from verify_letters import ROOT, digest, require, verify_shader
from verify_mementos import geometry

MANIFEST = ROOT / "docs/evidence/railway/postoffice.json"
DOWN = Vector((0, 0, -1))


def inspect_slots(sc):
    """Project each control and follow the viewing ray through the front panel."""
    direction = sc.camera.matrix_world.to_quaternion() @ DOWN
    dg = bpy.context.evaluated_depsgraph_get()
    slots = []
    for i in range(3):
        marker = sc.objects["Opening " + str(i + 1)].matrix_world.translation
        x, y, _ = world_to_camera_view(sc, sc.camera, marker)
        require(abs(x - (2 * i + 1) / 6) < 1e-5 and abs(1 - y - 0.68) < 1e-5, "Misaligned slot")
        ok, point, _, face, obj, _ = sc.ray_cast(dg, marker - direction * 16, direction)
        require(ok and (point - marker).length > 0.60, "Slot obscured")
        mesh = obj.evaluated_get(dg).data
        color = mesh.materials[mesh.polygons[face].material_index].name
        require(
            color.endswith(office.INK) and obj.name.startswith(office.RACK[i][0]), "Wrong chute"
        )
        slots.append(
            {
                "name": office.RACK[i][0],
                "x": round(x, 6),
                "y": round(1 - y, 6),
                "pixels": [round(960 * x, 2), round(480 * (1 - y), 2)],
            }
        )
    return slots


def contact(source, support, direction=DOWN, tolerance=0.00005):
    """Ray test the leading edge against the actual shelf, rail or stop."""
    graph = bpy.context.evaluated_depsgraph_get()

    pieces = []
    for child in source.children:
        mesh = child.evaluated_get(graph).data
        matrix = child.matrix_world
        pieces.append((mesh, [matrix @ v.co for v in mesh.vertices]))
    limit = max(direction.dot(p) for _, points in pieces for p in points)
    for mesh, points in pieces:
        tips = {i: p for i, p in enumerate(points) if limit - direction.dot(p) < 1e-5}
        if not tips:
            continue
        # A length of cord can touch a scale pan while both endpoints overhang.
        centers = [
            (tips[a] + tips[b]) * 0.5
            for a, b in (e.vertices for e in mesh.edges)
            if a in tips and b in tips
        ]
        for tip in [*centers, *tips.values()]:
            for child in support.children:
                inv = child.matrix_world.inverted()
                hit, point, _, _ = child.ray_cast(
                    inv @ (tip - direction * 0.08),
                    inv.to_3x3() @ direction,
                    distance=0.16,
                    depsgraph=graph,
                )
                if hit and (child.matrix_world @ point - tip).length <= tolerance:
                    return
    raise ValueError(
        f"{source.name} not in contact with {support.name} on frame {bpy.context.scene.frame_current}"
    )


def motion(sc):
    require(
        (sc.frame_start, sc.frame_end, sc.render.fps, sc.render.fps_base) == (1, 16, 15, 1),
        "Incorrect animation timing",
    )
    objects = sc.objects
    train = objects["Mail service"]
    hatch = objects["Sliding hatch"]
    body = objects["Travelling post office"]
    axles = [objects["Wheelset " + str(j + 1)] for j in range(4)]
    bpy.context.view_layer.update()
    camera = sc.camera.matrix_world.copy()
    poses = []
    for n in range(1, 17):
        sc.frame_set(n)
        require(camera == sc.camera.matrix_world, "Camera drift")
        if n == 1:
            start = train.location.copy()
            for key in ("Registered parcel", "Lower parcel 1", "Lower parcel 2", "Lower parcel 3"):
                require(objects[key].parent == train, "Parcel detached from van")
                contact(objects[key], body)
        distance = (train.location - start).length
        require((distance > 1e-6) == (n > 10), "Early or missing departure")
        contact(hatch, body)
        if n >= 9:
            contact(hatch, body, train.matrix_world.to_3x3() @ Vector((1, 0, 0)))
        for axle in axles:
            # A 40-sided tire has a chord deviation under 0.0014 model units.
            contact(axle, objects["Ballast"], tolerance=0.0015)
            require(abs(distance - axle.rotation_euler.y * office.RADIUS) < 1e-5, "Wheel slip")
        h = hashlib.sha256()
        for ob in sorted(train.children, key=lambda ob: ob.name):
            h.update(ob.name.encode())
            h.update(np.asarray(ob.matrix_world).round(5).tobytes())
        poses.append(
            {
                "frame": n,
                "hatchX": round(hatch.location.x, 4),
                "travel": round(distance, 4),
                "axleRadians": round(axles[0].rotation_euler.y, 5),
                "poseSHA256": h.hexdigest(),
            }
        )
    require(len({p["poseSHA256"] for p in poses}) == 16, "Duplicated pose")
    require(
        all(b["hatchX"] > a["hatchX"] for a, b in zip(poses[:8], poses[1:9])),
        "Door fails to advance",
    )
    require(
        all(b["travel"] > a["travel"] for a, b in zip(poses[9:], poses[10:])),
        "Carriage fails to advance",
    )
    return poses


def inspect_model(name):
    path = office.PROJECTS / f"{name}.blend"
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    sc = bpy.context.scene
    render = sc.render
    require(
        sc.get("plate") == f"office-{name}" and render.filepath == f"//rendered/office-{name}.webp",
        f"Wrong output for {name}",
    )
    require(
        render.engine == "CYCLES"
        and sc.camera.data.type == "ORTHO"
        and render.use_freestyle
        and sc.view_layers[0].use_freestyle
        and sc.cycles.samples == 16
        and not sc.cycles.use_animated_seed
        and render.film_transparent == (name == "parcel")
        and (render.resolution_x, render.resolution_y) == office.ART[name]
        and render.resolution_percentage == 100,
        "Unexpected rendering settings",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not sc.compositing_node_group
        and not (sc.sequence_editor and sc.sequence_editor.strips_all),
        "External resources",
    )
    for material in bpy.data.materials:
        verify_shader(material)
    row = {
        "source": path.name,
        "blendSHA256": digest(path),
        "vertices": sum(len(mesh.vertices) for mesh in bpy.data.meshes),
    }
    if name == "counter":
        row["openings"] = inspect_slots(sc)
        contact(sc.objects["Outgoing parcel"], sc.objects["Parcel balance"])
    if name == "carriage":
        require(sc.frame_current == 16, "Model should open on its final pose")
        row["poses"] = motion(sc)
    row["geometrySHA256"] = geometry(sc)
    rebuilt = office.compose(name)
    if name == "carriage":
        require(motion(rebuilt) == row["poses"], "Rebuilt animation differs")
    require(geometry(rebuilt) == row["geometrySHA256"], f"Rebuilt geometry differs on {name}")
    return row


def webp(name, w, h):
    path = office.PLATES / f"office-{name}.webp"
    im = bpy.data.images.load(str(path))
    try:
        require(
            im.file_format == "WEBP"
            and tuple(im.size) == (w, h)
            and im.depth == (32 if name == "parcel" else 24),
            f"Wrong WebP format for {name}",
        )
        pixels = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(pixels)
        pixels = pixels.reshape(h, w, 4)[::-1]
        info = {
            "file": path.name,
            "resolution": [w, h],
            "bytes": path.stat().st_size,
            "sha256": digest(path),
        }
        if name == "parcel":
            y, x = np.nonzero(pixels[:, :, 3])
            padding = int(min(y.min(), x.min(), h - 1 - y.max(), w - 1 - x.max()))
            require(19 <= padding <= 37, "Unexpected parcel padding")
            info["minPaddingPx"] = padding
        return info, pixels[:, :, :3]
    finally:
        bpy.data.images.remove(im)


def inspect():
    models = [inspect_model(name) for name in office.ART]
    files = {}
    images = {}
    for name, size in {**office.ART, "departure": (1920, 960)}.items():
        files[name], images[name] = webp(name, *size)
    total = sum(r["bytes"] for r in files.values())
    require(total <= 450_000, "Delivery exceeds 450 KB")
    atlas = images["departure"]
    frames = atlas.reshape(4, 240, 4, 480, 3).transpose(0, 2, 1, 3, 4).reshape(16, 240, 480, 3)
    still = images["carriage"].reshape(240, 2, 480, 2, 3).mean(axis=(1, 3))
    static = float(frames[:, :30].std(axis=0).mean())
    error = float(np.abs(still - frames[-1]).mean())
    require(static < 0.007 and error < 0.026, "Sky flicker or different final pose")
    require(np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2, 3)).min() > 0.001, "Repeated tile")
    return {
        "bytes": total,
        "models": models,
        "files": files,
        "animation": {
            "columns": 4,
            "rows": 4,
            "frames": 16,
            "fps": 15,
            "tile": [480, 240],
            "latched": 9,
            "firstMotion": 11,
            "meanStillError": round(error, 5),
            "meanSkyTemporalDeviation": round(static, 5),
        },
    }


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    data = inspect()
    if args == ["--record"]:
        MANIFEST.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8")
    else:
        require(not args, "Only --record is supported")
        require(
            data == json.loads(MANIFEST.read_text(encoding="utf8")),
            "Post office differs from audit",
        )
    print("VERIFIED 3 slots, 16 departure poses,", data["bytes"], "bytes")
