"""Inspect the four editable character plates, their poses and alpha margins.

HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/cast_verify.py
Append -- --rerender to compare Cycles renders of both the saved scenes and the reconstructed
models with their shipped WebP files. Render checks use a temporary directory.
"""

import argparse
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bmesh
import bpy
import cast
import kit as k
import numpy as np
from verify_letters import digest, require, verify_shader
from verify_mementos import geometry

SOURCE = k.ROOT / "models/cast"
ART = k.ROOT / "public/mementos"
TILE = 320
SLOTS = ("normal", "listen", "happy", "worry", "relief")


def image_metrics(path):
    image = bpy.data.images.load(str(path))
    try:
        require(
            image.file_format == "WEBP"
            and tuple(image.size) == (TILE * 5, TILE)
            and image.depth == 32
            and path.stat().st_size < 125000,
            f"{path.name}: invalid dimensions or encoding",
        )
        values = np.empty(TILE * TILE * 4 * 5, dtype=np.float32)
        image.pixels.foreach_get(values)
        tiles = np.split(values.reshape((TILE, TILE * 5, 4)), 5, axis=1)
        tightest = TILE
        for i, tile in enumerate(tiles):
            label = f"{path.name}, {SLOTS[i]}"
            alpha = tile[:, :, 3]
            require(
                0.29 < alpha.mean() < 0.57 and alpha[TILE // 2, TILE // 2] == 1,
                label + ": unexpected opacity",
            )
            y, x = np.nonzero(alpha)
            margin = min(min(x), min(y), TILE - 1 - max(x), TILE - 1 - max(y))
            require(
                margin >= 8 and max(y) - min(y) >= 250 and max(x) - min(x) >= 200,
                label + ": crossed or underfilled cell",
            )
            tightest = min(tightest, margin)
            for other in tiles[:i]:
                # Comparing premultiplied colour avoids counting transparent-pixel noise.
                delta = np.abs(
                    tile[:, :, :3] * alpha[:, :, None] - other[:, :, :3] * other[:, :, 3, None]
                )
                require(delta.mean() > 0.025, label + ": duplicate expression")
        return int(tightest)
    finally:
        bpy.data.images.remove(image)


def inspect_scene(who, scene):
    require(
        scene["plate"] == "cast-" + who
        and scene["cast"] == who
        and scene["character"] == cast.PEOPLE[who]
        and scene["tile"] == TILE
        and scene["order"] == " ".join(SLOTS),
        who + ": inaccurate metadata",
    )
    require(
        not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False)
        and not scene.compositing_node_group
        and not (scene.sequence_editor and scene.sequence_editor.strips_all),
        who + ": unexpected external or composited source",
    )
    render = scene.render
    settings = render.image_settings
    require(
        render.engine == "CYCLES"
        and scene.camera.data.type == "ORTHO"
        and render.film_transparent
        and scene.view_settings.view_transform == "Standard"
        and render.resolution_x == TILE * 5
        and render.resolution_y == TILE
        and render.resolution_percentage == 100
        and settings.file_format == "WEBP"
        and settings.color_mode == "RGBA"
        and settings.quality == 92
        and scene.cycles.samples == 12
        and render.filepath == f"//rendered/cast-{who}.webp",
        who + ": camera or export settings differ",
    )
    lines = scene.view_layers[0].freestyle_settings.linesets[0]
    require(
        render.use_freestyle
        and lines.show_render
        and lines.select_silhouette
        and lines.linestyle.alpha > 0
        and lines.linestyle.thickness > 0,
        who + ": missing linework",
    )
    for mat in bpy.data.materials:
        verify_shader(mat)
    for me in bpy.data.meshes:
        solid = bmesh.new()
        try:
            solid.from_mesh(me)
            require(
                all(e.is_manifold and e.is_contiguous for e in solid.edges)
                and solid.calc_volume(signed=True) > 0,
                f"{who}: open mesh or wrong winding on {me.name}",
            )
        finally:
            solid.free()
    heads = set()
    body_parts = set()
    for i, slot in enumerate(SLOTS):
        root = scene.objects[who + " • " + slot]
        require(
            root["role"] == who
            and root["reaction"] == slot
            and abs(root.location.x - (i - 2) * cast.PITCH) < 1e-5,
            f"{who}: pose {slot} in wrong tile",
        )
        pivots = {obj.name.split(".")[0]: obj for obj in root.children}
        require(
            set(pivots) == {"Head", "Body"}, f"{who}: {slot} needs separate head and body joints"
        )
        heads.add(tuple(round(n, 4) for n in pivots["Head"].rotation_euler))
        body_parts.update(c.name.split(".")[0] for c in pivots["Body"].children)
        meshes = [c for c in root.children_recursive if c.type == "MESH"]
        require(
            sum(len(o.data.vertices) for o in meshes) > 8000 and len(meshes) >= 9,
            f"{who}: {slot} missing geometry",
        )
        points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
        require(
            max(v.y for v in points) - min(v.y for v in points) > 1.3,
            f"{who}: flat {slot} geometry",
        )
    require(len(heads) == 5 and len(body_parts) >= 4, who + ": poses missing")


def verify(who, work):
    model = SOURCE / (who + ".blend")
    image = ART / ("cast-" + who + ".webp")
    bpy.ops.wm.open_mainfile(filepath=str(model), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    inspect_scene(who, scene)
    original = geometry(scene)
    count = sum(len(m.vertices) for m in bpy.data.meshes)
    margin = image_metrics(image)
    if work:
        target = work / ("stored-" + who + ".webp")
        scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True)
        require(digest(target) == digest(image), who + ": saved model re-render differs")
    rebuilt = cast.compose(who)
    require(geometry(rebuilt) == original, who + ": regenerated geometry differs")
    if work:
        target = work / ("built-" + who + ".webp")
        k.save(rebuilt, target)
        require(digest(target) == digest(image), who + ": reconstructed portrait re-render differs")
    size = image.stat().st_size
    print(f"CAST OK {who} · {count} vertices · {size} bytes · margin {margin}px", flush=True)
    return count, size


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--rerender", action="store_true")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    people = {"rin", "tanaka", "chiyo", "haru"}
    require(
        people == set(cast.PEOPLE) == {p.stem for p in SOURCE.glob("*.blend")},
        "Wrong actor project set",
    )
    require(
        {f"cast-{key}" for key in people} == {p.stem for p in ART.glob("cast-*.webp")},
        "Wrong actor render set",
    )
    with TemporaryDirectory(prefix="hiyori-cast-verify-") as scratch:
        metrics = [verify(who, Path(scratch) if args.rerender else None) for who in cast.PEOPLE]
        print(
            "VERIFIED 20 portraits,",
            sum(v for v, _ in metrics),
            "vertices,",
            sum(n for _, n in metrics),
            "bytes",
        )
