"""Inspect saved Blender scenes independently of the procedural builder and audit rendered plates."""

import json
from hashlib import sha256
from pathlib import Path

import bpy

root = Path(__file__).resolve().parents[1]
report = root / "docs/evidence/railway"
scenes = root / "models/scenes"
names = [r + t for r in ["kyushu", "kansai", "chubu", "kanto", "tokyo"] for t in ("", "-square")] + [
    "haru"
]
items = []
assert sorted(p.stem for p in scenes.glob("*.blend")) == sorted(names)
assert sorted(p.stem for p in (root / "public/art").glob("*.webp")) == sorted(names)
for name in names:
    meta = json.loads((report / (name + ".json")).read_text(encoding="utf8"))
    source = scenes / (name + ".blend")
    output = root / "public/art" / (name + ".webp")
    assert sha256(source.read_bytes()).hexdigest() == meta["blendSHA256"]
    assert sha256(output.read_bytes()).hexdigest() == meta["sha256"]
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    assert scene.camera.data.type == "ORTHO"
    assert scene.render.engine == "CYCLES"
    assert scene["plate"] == name
    assert not scene.render.use_compositing or getattr(scene, "compositing_node_group", None) is None
    mesh = [o for o in scene.objects if o.type == "MESH"]
    elements = [o for o in scene.objects if o.type == "EMPTY"]
    verts = sum(len(o.data.vertices) for o in mesh)
    mats = {slot.material for o in mesh for slot in o.material_slots if slot.material}
    textures = [
        n.type for m in mats for n in m.node_tree.nodes if n.type in {"TEX_IMAGE", "TEX_ENVIRONMENT"}
    ]
    images = [i.name for i in bpy.data.images if i.source == "FILE" or i.packed_file]
    assert not textures and not images, (name, images, textures)
    assert verts == meta["meshVertices"] and verts > 30000
    assert len(elements) == meta["props"]
    assert not bpy.data.libraries and not bpy.data.texts
    expected = (
        [768, 768] if name == "haru" else [1440, 1440] if name.endswith("-square") else [2160, 1200]
    )
    assert expected == meta["resolution"]
    assert expected == [scene.render.resolution_x, scene.render.resolution_y]
    image = bpy.data.images.load(str(output))
    assert expected == list(image.size)
    assert image.pixels[0] > -1
    if name == "haru":
        assert image.pixels[3] < 0.01
    else:
        assert len(meta["stops"]) == 8
        assert len(elements) > 35
    items.append(
        {
            **meta,
            "verifiedInBlender": bpy.app.version_string,
            "meshObjects": len(mesh),
            "externalOrPackedImages": len(images),
            "imageTextures": len(textures),
            "bytes": output.stat().st_size,
        }
    )
    print("CHECKED", name, len(elements), len(mesh), verts, len(mats), flush=True)
assert len({o["sha256"] for o in items}) == 11
out = {
    "passed": True,
    "total": len(items),
    "vertices": sum(o["meshVertices"] for o in items),
    "bytes": sum(o["bytes"] for o in items),
    "images": sum(o["externalOrPackedImages"] for o in items),
    "blender": bpy.app.version_string,
    "scenes": items,
}
(report / "blender.json").write_text(
    json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
)
