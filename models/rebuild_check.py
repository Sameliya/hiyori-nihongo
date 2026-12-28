"""Recreate the editable geometry and compare it with the meshes stored in the 11 Blender files."""

import json
import sys
from hashlib import sha256
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import districts
import haru
import kit


def digest():
    bpy.context.view_layer.update()
    rows = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        vertices = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        triangles = np.empty(len(mesh.loops), dtype=np.int32)
        faces = np.empty(len(mesh.polygons), dtype=np.int32)
        slots = np.empty(len(mesh.polygons), dtype=np.int32)
        mesh.vertices.foreach_get("co", vertices)
        mesh.loops.foreach_get("vertex_index", triangles)
        mesh.polygons.foreach_get("loop_total", faces)
        mesh.polygons.foreach_get("material_index", slots)
        h = sha256()
        for data in (vertices, triangles, faces, slots):
            h.update(data.tobytes())
        for m in obj.material_slots:
            h.update(m.material.name.encode())
        transform = (np.asarray(obj.matrix_world) * 10000).round().astype(np.int32)
        h.update(transform.tobytes())
        rows.append(h.hexdigest())
    return sha256("".join(sorted(rows)).encode()).hexdigest(), len(rows)


folder = kit.ROOT / "docs/evidence/railway"
manifest = json.loads((folder / "blender.json").read_text(encoding="utf8"))
results = []
for record in manifest["scenes"]:
    stem = Path(record["file"]).stem
    source = kit.ROOT / "models/scenes" / (stem + ".blend")
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    original, n = digest()
    if stem == "haru":
        kit.layout()
        haru.make()
    else:
        index = kit.REGIONS.index(stem.removesuffix("-square"))
        square = stem.endswith("-square")
        kit.layout(index, square)
        districts.build(index, square)
    rebuilt, count = digest()
    results.append(
        {
            "name": stem,
            "original": original,
            "rebuilt": rebuilt,
            "originalMeshes": n,
            "builtMeshes": count,
            "match": original == rebuilt and count == n,
        }
    )
    print(stem, n, count, original == rebuilt, flush=True)
result = {
    "blender": bpy.app.version_string,
    "checked": len(results),
    "same": sum(r["match"] for r in results),
    "scenes": results,
}
(folder / "geometry.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
assert result["same"] == result["checked"] == 11
