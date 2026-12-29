"""Offline inspection only. Run in Blender, optionally passing -- --record to update the audit."""
import ast
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[1]
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
DAILY = "--waypoints" in ARGS
CATEGORY = "waypoints" if DAILY else "letters"
SCENES = ROOT / "models" / CATEGORY
POSTCARDS = ROOT / "public/postcards"
MANIFEST = ROOT / "docs/evidence/railway" / (CATEGORY + ".json")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def names():
    # Do not import or execute the builder during verification.
    tree = ast.parse((ROOT / "models/letters.py").read_text(encoding="utf8"))
    art = next(ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign)
               and any(isinstance(t, ast.Name) and t.id == "ART" for t in n.targets))
    require(len(art) == len(set(art)) == 21, "Expected 21 distinct postcard names")
    if DAILY:
        anchors = {1, 2, 7, 8, 12, 16, 22, 29, 36, 40, 43, 50, 57, 61, 71, 78, 82, 91, 92}
        art = ["station-%03d" % day for day in range(1,101) if day not in anchors]
    prefix = "" if DAILY else "letter-"
    for folder, pattern, expected in [
        (SCENES, "*.blend", {name + ".blend" for name in art}),
        (POSTCARDS, "station-*.webp" if DAILY else "letter-*.webp", {prefix + name + ".webp" for name in art}),
    ]:
        actual = {f.name for f in folder.glob(pattern)}
        require(actual == expected, f"{folder.name}: missing {expected-actual}, extra {actual-expected}")
    return art


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_shader(material):
    # Trace the live surface, not unused nodes that happen to exist in the file.
    def source(node, socket, kind):
        links = node.inputs[socket].links
        require(len(links) == 1 and links[0].from_node.type == kind, f"{material.name}: expected {kind}")
        return links[0].from_node

    graph = material.node_tree
    require(graph and not any(n.type in {"TEX_IMAGE", "TEX_ENVIRONMENT"} for n in graph.nodes),
            f"{material.name}: missing node tree or bitmap texture")
    output = next(n for n in graph.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
    mix = source(source(output, "Surface", "EMISSION"), "Color", "MIX_RGB")
    require(mix.blend_type == "MULTIPLY", f"{material.name}: grain blend")
    ramp = source(mix, 1, "VALTORGB")
    require(ramp.color_ramp.interpolation == "CONSTANT" and len(ramp.color_ramp.elements) == 3,
            f"{material.name}: expected three tonal steps")
    light = source(ramp, 0, "VECT_MATH")
    require(light.operation == "DOT_PRODUCT" and light.inputs[0].links[0].from_socket.name == "Normal",
            f"{material.name}: expected normal-based key light")
    source(light, 0, "NEW_GEOMETRY")
    source(source(mix, 2, "TEX_NOISE"), "Vector", "NEW_GEOMETRY")


def inspect(name):
    source = SCENES / (name + ".blend")
    card = POSTCARDS / (("" if DAILY else "letter-") + name + ".webp")
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    sc = bpy.context.scene
    render = sc.render
    require(sc.get("plate") == card.stem and render.filepath == "//rendered/" + card.name,
            f"{name}: wrong plate name or nonportable render path")
    require(not bpy.data.images and not bpy.data.libraries and not bpy.data.texts
            and not bpy.utils.blend_paths(absolute=False), f"{name}: image, library or linked resource")
    require(not getattr(sc, "compositing_node_group", None) and not (sc.sequence_editor and sc.sequence_editor.strips_all),
            f"{name}: unexpected composition or sequencer")
    dog = name == "haru"
    size = (480, 480) if dog else (960, 446 if name == "coast" else 624)
    if DAILY:
        require(sc.get("day") == int(name[-3:]), f"{name}: chapter/day mismatch")
        size = (880, 572)
    require((render.resolution_x, render.resolution_y) == size and render.resolution_percentage == 100,
            f"{name}: unexpected render resolution")
    require(render.engine == "CYCLES" and sc.cycles.samples == 8 and sc.cycles.max_bounces == 0
            and sc.view_settings.view_transform == "Standard", f"{name}: unexpected Cycles settings")
    settings = render.image_settings
    mode = "RGBA" if dog else "RGB"
    require(settings.file_format == "WEBP" and settings.color_mode == mode and settings.quality == (88 if DAILY else 90)
            and render.film_transparent == dog, f"{name}: unexpected output settings")
    camera = sc.camera.data
    require(camera.type == "ORTHO" and math.isclose(camera.ortho_scale, 3.06 if dog else 9, abs_tol=1e-5),
            f"{name}: expected orthographic camera")
    layer = sc.view_layers[0]
    lines = [ls for ls in layer.freestyle_settings.linesets if ls.show_render]
    require(render.use_freestyle and layer.use_freestyle and len(lines) == 1
            and lines[0].select_silhouette and lines[0].linestyle and lines[0].linestyle.alpha > 0
            and lines[0].linestyle.thickness > 0, f"{name}: inactive Freestyle contours")
    meshes = [obj for obj in sc.objects if obj.type == "MESH" and not obj.hide_render]
    require(meshes and all(obj.data.polygons and obj.data.vertices and obj.material_slots
                           and obj.parent and obj.parent.type == "EMPTY" for obj in meshes),
            f"{name}: empty geometry, missing material or non-editable prop")
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        triangles = obj.evaluated_get(graph).data.loop_triangles
        require(all(t.area > 0 for t in triangles),
                f"{name}: zero-area triangle after modifiers on {obj.name}")
    materials = {slot.material for obj in meshes for slot in obj.material_slots}
    require(None not in materials, f"{name}: empty material slot")
    for material in materials:
        verify_shader(material)
    image = bpy.data.images.load(str(card))
    try:
        require(image.file_format == "WEBP" and tuple(image.size) == size and image.depth == (32 if dog else 24),
                f"{name}: unexpected WebP resolution or color depth")
        require(image.pixels[3] == (0 if dog else 1), f"{name}: unexpected corner alpha")
    finally:
        bpy.data.images.remove(image)
    return {
        "source": source.name,
        "file": card.name,
        "blendSHA256": digest(source),
        "sha256": digest(card),
        "bytes": card.stat().st_size,
        "resolution": list(size),
        "mode": mode,
        "meshObjects": len(meshes),
        "meshVertices": sum(len(obj.data.vertices) for obj in meshes),
        "faces": sum(len(obj.data.polygons) for obj in meshes),
        "props": len({obj.parent for obj in meshes}),
        "materials": len(materials),
        "camera": camera.type,
        "engine": render.engine,
        "samples": sc.cycles.samples,
        "freestyle": lines[0].linestyle.name,
        "images": len(bpy.data.images),
    }


def main():
    rows = [inspect(name) for name in names()]
    for key in ("blendSHA256", "sha256"):
        require(len({row[key] for row in rows}) == len(rows), f"Duplicate files for {key}")
    result = {
        "total": len(rows),
        "bytes": sum(row["bytes"] for row in rows),
        "vertices": sum(row["meshVertices"] for row in rows),
        "scenes": rows,
    }
    args = [opt for opt in ARGS if opt != "--waypoints"]
    if args == ["--record"]:
        MANIFEST.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    else:
        require(not args, "Only --record is supported")
        reference = json.loads(MANIFEST.read_text(encoding="utf8"))
        for old, new in zip(reference["scenes"], rows):
            require(old == new, f"{new['source']}: differs from audit on "
                    + ", ".join(k for k in new if new[k] != old.get(k)))
        require(result == reference, "Postcard audit differs from the saved manifest")
    print(f"VERIFIED {result['total']} postcards, {result['vertices']} vertices, {result['bytes']} bytes")


if __name__ == "__main__":
    main()
