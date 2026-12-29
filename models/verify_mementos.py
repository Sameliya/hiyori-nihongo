"""Rebuild the 17 keepsakes in memory, verify their saved geometry and inspect the WebPs.

blender -b -t 2 --factory-startup --python-exit-code 1 -P models/verify_mementos.py
Append -- --record only to accept a new set of checked files.
"""

import hashlib
import json
from pathlib import Path
import re
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import mementos
from verify_letters import ROOT, digest, require, verify_shader

MODELS = ROOT / "models/mementos"
TOKENS = ROOT / "public/mementos"
MANIFEST = ROOT / "docs/evidence/railway/mementos.json"


def chapters():
    pairs = []
    for region in ("south", "middle", "north"):
        text = (ROOT / f"src/story/{region}.ts").read_text(encoding="utf8")
        pairs.extend(re.findall(r"\bid:\s*'([^']+)'.*?\bitem:\s*'([^']+)'", text, re.S))
    names = [key for key, _ in pairs]
    require(len(names) == 17 and names == list(mementos.ART), "Chapter order or IDs changed")
    require({f.stem for f in MODELS.glob("*.blend")} == set(names), "Wrong .blend file set")
    require(
        {f.stem for f in TOKENS.glob("token-*.webp")} == {"token-" + key for key in names},
        "Wrong WebP file set",
    )
    return pairs


def geometry(scene):
    """Fingerprint actual geometry, object transforms, face materials and edge modifiers."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    h = hashlib.sha256()
    for ob in sorted(scene.objects, key=lambda ob: ob.name):
        if ob.type != "MESH":
            continue
        require(
            not ob.hide_render and ob.parent and ob.parent.type == "EMPTY",
            f"{ob.name}: hidden or ungrouped mesh",
        )
        mesh = ob.data
        require(
            mesh.polygons and mesh.materials and not mesh.validate(verbose=False),
            f"{ob.name}: empty or invalid mesh",
        )
        evaluated = ob.evaluated_get(graph).data
        require(
            all(t.area > 0 for t in evaluated.loop_triangles),
            f"{ob.name}: degenerate triangle after modifiers",
        )
        h.update(ob.name.encode())
        h.update(np.asarray(ob.matrix_world).round(5).tobytes())
        for seq, field, count, dtype in (
            (mesh.vertices, "co", 3, np.float32),
            (mesh.loops, "vertex_index", 1, np.int32),
            (mesh.polygons, "loop_total", 1, np.int32),
            (mesh.polygons, "material_index", 1, np.int32),
        ):
            data = np.empty(len(seq) * count, dtype=dtype)
            seq.foreach_get(field, data)
            h.update(data.tobytes())
        for mat in mesh.materials:
            h.update(mat.name.encode())
        for mod in ob.modifiers:
            require(mod.type == "BEVEL", f"{ob.name}: unexpected modifier")
            h.update(str((mod.width, mod.segments, mod.angle_limit)).encode())
    return h.hexdigest()


def padding(path):
    image = bpy.data.images.load(str(path))
    try:
        side = 384
        require(
            image.file_format == "WEBP"
            and tuple(image.size) == (side, side)
            and image.depth == 32
            and path.stat().st_size <= 40_000,
            f"{path.name}: wrong format, dimension, depth or byte budget",
        )
        data = np.empty(side * side * 4, dtype=np.float32)
        image.pixels.foreach_get(data)
        alpha = data.reshape((side, side, 4))[:, :, 3]
        require(alpha.max() == 1, f"{path.name}: no opaque pixels")
        y, x = np.nonzero(alpha > 0)
        gap = int(min(x.min(), y.min(), side - x.max() - 1, side - y.max() - 1))
        require(0.05 * side <= gap <= 0.1 * side, f"{path.name}: padding {gap}px")
        return gap
    finally:
        bpy.data.images.remove(image)


def inspect(name, item):
    source = MODELS / f"{name}.blend"
    token = TOKENS / f"token-{name}.webp"
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    render = scene.render
    require(
        scene.get("chapter") == name
        and scene.get("plate") == token.stem
        and render.filepath == "//rendered/" + token.name,
        f"{name}: incorrect scene metadata",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not scene.compositing_node_group
        and not (scene.sequence_editor and scene.sequence_editor.strips_all),
        f"{name}: external or composited asset",
    )
    require(
        scene.camera.data.type == "ORTHO"
        and render.engine == "CYCLES"
        and scene.cycles.samples == 16
        and scene.cycles.max_bounces == 0
        and scene.view_settings.view_transform == "Standard",
        f"{name}: camera or render engine",
    )
    settings = render.image_settings
    require(
        render.resolution_x == render.resolution_y == 384
        and render.resolution_percentage == 100
        and render.film_transparent
        and settings.file_format == "WEBP"
        and settings.color_mode == "RGBA"
        and settings.quality == 91,
        f"{name}: output settings",
    )
    layer = scene.view_layers[0]
    lines = layer.freestyle_settings.linesets[0]
    require(
        render.use_freestyle
        and layer.use_freestyle
        and lines.show_render
        and lines.select_silhouette
        and lines.linestyle.alpha > 0
        and lines.linestyle.thickness > 0,
        f"{name}: missing contour",
    )
    for mat in bpy.data.materials:
        verify_shader(mat)
    fingerprint = geometry(scene)
    row = {
        "id": name,
        "item": item,
        "source": source.name,
        "file": token.name,
        "blendSHA256": digest(source),
        "sha256": digest(token),
        "bytes": token.stat().st_size,
        "minPaddingPx": padding(token),
        "meshVertices": sum(len(m.vertices) for m in bpy.data.meshes),
        "materials": len(bpy.data.materials),
        "geometrySHA256": fingerprint,
    }
    require(
        geometry(mementos.compose(name)) == fingerprint, f"{name}: regenerated geometry differs"
    )
    return row


def main():
    rows = [inspect(name, item) for name, item in chapters()]
    for field in ("blendSHA256", "sha256", "geometrySHA256"):
        require(len({r[field] for r in rows}) == len(rows), f"Duplicate {field}")
    result = {
        "total": len(rows),
        "bytes": sum(r["bytes"] for r in rows),
        "vertices": sum(r["meshVertices"] for r in rows),
        "resolution": [384, 384],
        "mode": "RGBA",
        "scenes": rows,
    }
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if args == ["--record"]:
        MANIFEST.write_text(
            json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf8"
        )
    else:
        require(not args, "Only --record is supported")
        expected = json.loads(MANIFEST.read_text(encoding="utf8"))
        for new, old in zip(rows, expected["scenes"]):
            require(
                new == old,
                f"{new['id']}: differs from audit on "
                + ", ".join(k for k in new if new[k] != old.get(k)),
            )
        require(result == expected, "Memento audit differs from the saved manifest")
    print(f"VERIFIED {len(rows)} mementos, {result['vertices']} vertices, {result['bytes']} bytes")


if __name__ == "__main__":
    main()
