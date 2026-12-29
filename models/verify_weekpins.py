"""Check weekly pin models, Blender materials, lesson titles and transparent WebPs.

HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/verify_weekpins.py
Append -- --rerender to rebuild all fourteen WebPs in a temporary directory and compare bytes.
"""

import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bmesh
import bpy
import numpy as np
import weekpins
from verify_letters import ROOT, digest, require, verify_shader
from verify_mementos import geometry

MODELS = ROOT / "models/weekpins"
PINS = ROOT / "public/mementos"
WEEKS = ROOT / "content/weekly"
DAYS = range(7, 99, 7)


def check_series():
    names = {f"week-{day:02}" for day in DAYS}
    require(list(weekpins.ART) == list(DAYS), "Expected fourteen weekly motifs in day order")
    require({path.stem for path in MODELS.glob("*.blend")} == names, "Unexpected pin project set")
    require({path.stem for path in PINS.glob("week-*.webp")} == names, "Unexpected pin render set")
    require(
        {path.stem for path in WEEKS.glob("*.json")} == {name[5:] for name in names},
        "Weekly pins and weekly tests differ",
    )


def check_image(path):
    image = bpy.data.images.load(str(path))
    try:
        side = 384
        require(
            image.file_format == "WEBP" and tuple(image.size) == (side, side) and image.depth == 32,
            f"{path.name}: expected 384 × 384 RGBA WebP",
        )
        pixels = np.empty(side * side * 4, np.float32)
        image.pixels.foreach_get(pixels)
        alpha = pixels.reshape(side, side, 4)[:, :, 3]
        y, x = np.nonzero(alpha > 0)
        require(
            0.56 < np.mean(alpha) < 0.66 and np.all(alpha[85:-85, 85:-85] == 1),
            f"{path.name}: pin face is missing or transparent",
        )
        margins = [int(x.min()), int(y.min()), side - int(x.max()) - 1, side - int(y.max()) - 1]
        require(
            all(15 <= gap <= 36 for gap in margins), f"{path.name}: unexpected margins {margins}"
        )
        return margins
    finally:
        bpy.data.images.remove(image)


def inspect(day, compare):
    stem = f"week-{day:02}"
    source = MODELS / (stem + ".blend")
    path = PINS / (stem + ".webp")
    lesson = json.loads((WEEKS / f"{day:02}.json").read_text(encoding="utf8"))
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    render = scene.render
    require(
        lesson["end"] == day == scene["end"]
        and lesson["title"] == scene["title"]
        and scene["motif"] == weekpins.ART[day][0].__name__
        and scene["plate"] == stem,
        stem + ": incorrect lesson metadata",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not scene.compositing_node_group
        and not (scene.sequence_editor and scene.sequence_editor.strips_all),
        stem + ": external, image or composited asset",
    )
    settings = render.image_settings
    require(
        render.engine == "CYCLES"
        and scene.cycles.samples == 16
        and scene.camera.data.type == "ORTHO"
        and scene.view_settings.view_transform == "Standard"
        and render.filepath == "//rendered/" + path.name
        and render.film_transparent
        and render.resolution_x == render.resolution_y == 384
        and render.resolution_percentage == 100
        and settings.file_format == "WEBP"
        and settings.color_mode == "RGBA"
        and settings.quality == 91,
        stem + ": wrong camera or output settings",
    )
    layer = scene.view_layers[0]
    line = layer.freestyle_settings.linesets[0]
    require(
        render.use_freestyle
        and layer.use_freestyle
        and line.show_render
        and line.select_silhouette
        and line.linestyle.alpha > 0
        and line.linestyle.thickness > 0,
        stem + ": missing linework",
    )
    for mat in bpy.data.materials:
        verify_shader(mat)
    fingerprint = geometry(scene)
    for mesh in bpy.data.meshes:
        solid = bmesh.new()
        try:
            solid.from_mesh(mesh)
            require(
                all(e.is_manifold and e.is_contiguous for e in solid.edges)
                and solid.calc_volume(signed=True) > 0,
                f"{stem}: open mesh or inconsistent face winding on {mesh.name}",
            )
        finally:
            solid.free()
    motif = scene.collection.children["Weekly pin • " + lesson["title"]]
    points = [
        obj.matrix_world @ v.co
        for obj in motif.objects
        if obj.type == "MESH"
        for v in obj.data.vertices
    ]
    require(
        len(points) > 1000
        and max(v.z for v in points) - min(v.z for v in points) > 0.2
        and max(v.x for v in points) - min(v.x for v in points) > 2,
        stem + ": missing raised subject",
    )
    vertices = sum(len(m.vertices) for m in bpy.data.meshes)
    margins = check_image(path)
    original = digest(path)
    fresh = weekpins.compose(day)
    require(geometry(fresh) == fingerprint, stem + ": regenerated mesh mismatch")
    if compare:
        new = compare / path.name
        weekpins.k.save(fresh, new)
        require(digest(new) == original, stem + ": re-rendered WebP differs")
    print("PIN OK", stem, lesson["title"], vertices, margins, path.stat().st_size, flush=True)
    return fingerprint, original, vertices, path.stat().st_size


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    require(args in ([], ["--rerender"]), "Only --rerender is supported")
    check_series()
    with TemporaryDirectory(prefix="weekly-pin-check-") as temp:
        results = [inspect(day, Path(temp) if args else None) for day in DAYS]
    meshes, images, vertices, sizes = zip(*results)
    require(len(set(meshes)) == len(set(images)) == len(DAYS), "Duplicate geometry or image")
    require(sum(sizes) < 500_000, "Weekly images exceed 500 KB")
    print(f"VERIFIED {len(results)} weekly pins, {sum(vertices)} vertices, {sum(sizes)} bytes")
