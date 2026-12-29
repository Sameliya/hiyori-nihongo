"""Check two orthographic handoff scenes, pickup geometry and mobile texture sizes.

HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/handoff_verify.py
Append -- --rerender to compare the stored scenes and the reconstructed models independently.
"""

import argparse
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bmesh
import bpy
import handoff
import kit as k
import numpy as np
from verify_letters import digest, require, verify_shader
from verify_mementos import geometry

SOURCE = k.ROOT / "models/handoff"
ART = k.ROOT / "public/mementos"
SCENES = {"seats": (720, 240, False, 88), "kitchen": (1800, 392, True, 81)}
BOWL = "Vermilion • tonkotsu"
PLATE = "Porcelain • gyoza"
TRAY = "Keyaki tray"
CENTRES = ((), (300,), (210, 390), (300,), (210, 390), (138, 300, 462))


def hit(scene, x, y):
    camera = scene.camera.matrix_world
    w = scene.camera.data.ortho_scale
    h = w * scene.render.resolution_y / scene.render.resolution_x
    start = camera @ k.V((w * (x - 0.5), h * (0.5 - y), 0))
    axis = camera.to_quaternion() @ k.V((0, 0, -1))
    graph = bpy.context.evaluated_depsgraph_get()
    active, _, _, _, obj, _ = scene.ray_cast(graph, start, axis)
    require(active, f"{scene.name}: missed interaction at {x}, {y}")
    return obj.parent.name.split(".")[0]


def inspect_seats(sc):
    require(set(sc["targets"].keys()) == {"window", "aisle"}, "Seat labels changed")
    require(
        len({ob.parent for ob in sc.objects if ob.type == "MESH"}) == 5, "Unexpected prop on seat"
    )
    for i, (key, name) in enumerate(
        [("window", "Window • left cushion"), ("aisle", "Aisle • right cushion")]
    ):
        x, y = 0.25 + i * 0.5, 0.52
        require(np.allclose(sc["targets"][key], (x, y)), key + ": wrong target")
        for dx, dy in [(0, 0), (-0.084, 0), (0.084, 0), (0, 0.141), (0, -0.141)]:
            require(hit(sc, x + dx, y + dy) == name, key + ": chair not beneath target")


def inspect_trays(sc):
    require(
        sc["columns"] == 3 and sc["rows"] == 2 and tuple(sc["tile"]) == (600, 196),
        "Expected six 600×196 trays",
    )
    holders = sorted([o for o in sc.objects if "cell" in o], key=lambda ob: ob["cell"])
    require([h["cell"] for h in holders] == list(range(6)), "Tray order or count changed")
    shared = {}
    for i, holder in enumerate(holders):
        menu = [BOWL] * (i % 3) + [PLATE] * (i // 3)
        visible = [ob for ob in holder.children if not ob.name.startswith("Contact")]
        require(
            sorted(o.name.split(".")[0] for o in visible) == sorted([TRAY, *menu]),
            f"Tray {i}: wrong menu",
        )
        for ob in visible:
            key = ob.name.split(".")[0]
            pieces = {child.data for child in ob.children}
            require(
                pieces and pieces == shared.setdefault(key, pieces),
                key + ": unlinked dish instance",
            )

        def check(x, y, label, i=i):
            u, v = (i % 3 + x / 600) / 3, (i // 3 + y / 196) / 2
            require(hit(sc, u, v) == label, f"Tray {i}: wrong dish at {x}, {y}")

        check(50, 98, TRAY)
        check(551, 98, TRAY)
        if not menu:
            check(300, 98, TRAY)
        for x, dish in zip(CENTRES[i], menu, strict=True):
            for dx, dy in [(0, 0), (-43, 0), (43, 0), (0, -39), (0, 39)]:
                check(x + dx, 98 + dy, dish)


def pixels(path, w, h, transparent):
    image = bpy.data.images.load(str(path))
    try:
        require(
            image.file_format == "WEBP" and tuple(image.size) == (w, h),
            path.name + ": wrong encoding or dimensions",
        )
        values = np.empty(w * h * 4, dtype=np.float32)
        image.pixels.foreach_get(values)
        art = values.reshape(h, w, 4)[::-1, :, :]
        if not transparent:
            require(np.all(art[:, :, 3] == 1), path.name + ": unexpected transparency")
            return
        require(image.depth == 32, path.name + ": missing alpha")
        cells = []
        for i in range(6):
            x, y = i % 3 * 600, i // 3 * 196
            tile = art[y : y + 196, x : x + 600]
            alpha = tile[:, :, 3]
            yy, xx = np.nonzero(alpha > 0)
            require(
                0.811 < alpha.mean() < 0.93
                and min(xx.min(), yy.min(), 599 - xx.max(), 195 - yy.max()) >= 5
                and np.all(alpha[27:169, 61:539] == 1),
                f"Tray {i}: edge bleed, clipping or incomplete wood",
            )
            if i:
                require(
                    np.mean(np.abs(alpha - cells[0][:, :, 3])) < 0.002,
                    f"Tray {i}: moved relative to empty tray",
                )
            for prior in cells:
                delta = np.abs(tile[:, :, :3] - prior[:, :, :3])
                require(delta.mean() > 0.009, f"Tray {i}: duplicate illustration")
            cells.append(tile)
    finally:
        bpy.data.images.remove(image)


def inspect(name, work):
    stem = "handoff-" + name
    target = ART / (stem + ".webp")
    w, h, transparent, quality = SCENES[name]
    bpy.ops.wm.open_mainfile(
        filepath=str(SOURCE / (name + ".blend")), load_ui=False, use_scripts=False
    )
    sc = bpy.context.scene
    require(
        len(bpy.data.scenes) == 1
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.data.images
        and not bpy.utils.blend_paths(absolute=False)
        and not sc.compositing_node_group
        and not (sc.sequence_editor and sc.sequence_editor.strips_all),
        stem + ": external or composited asset",
    )
    render = sc.render
    image = render.image_settings
    line = sc.view_layers[0].freestyle_settings.linesets[0]
    require(
        sc.name == stem == sc["plate"]
        and render.filepath == f"//rendered/{stem}.webp"
        and render.engine == "CYCLES"
        and sc.camera.data.type == "ORTHO"
        and render.film_transparent == transparent
        and render.resolution_x == w
        and render.resolution_y == h
        and render.resolution_percentage == 100
        and image.file_format == "WEBP"
        and image.quality == quality
        and image.color_mode == ("RGBA" if transparent else "RGB")
        and sc.view_settings.view_transform == "Standard"
        and sc.cycles.samples == 10
        and render.use_freestyle
        and line.linestyle.thickness > 0
        and line.show_render
        and line.select_silhouette,
        stem + ": inconsistent settings",
    )
    for mat in bpy.data.materials:
        verify_shader(mat)
    for mesh in bpy.data.meshes:
        solid = bmesh.new()
        try:
            solid.from_mesh(mesh)
            require(
                all(e.is_manifold and e.is_contiguous for e in solid.edges)
                and solid.calc_volume(signed=True) > 0,
                f"{mesh.name}: open or inverted geometry",
            )
        finally:
            solid.free()
    fingerprint = geometry(sc)
    if name == "seats":
        inspect_seats(sc)
    else:
        inspect_trays(sc)
    count = sum(len(o.data.vertices) for o in sc.objects if o.type == "MESH")
    unique = sum(len(m.vertices) for m in bpy.data.meshes)
    pixels(target, w, h, transparent)
    if work:
        rendered = work / f"stored-{name}.webp"
        render.filepath = str(rendered)
        bpy.ops.render.render(write_still=True)
        require(digest(rendered) == digest(target), stem + ": stored model re-render differs")
    fresh = handoff.compose(name)
    require(geometry(fresh) == fingerprint, stem + ": reconstructed geometry differs")
    if work:
        rendered = work / f"rebuilt-{name}.webp"
        k.save(fresh, rendered)
        require(digest(rendered) == digest(target), stem + ": reconstructed WebP differs")
    size = target.stat().st_size
    print("HANDOFF OK", name, count, "vertices,", unique, "unique,", size, "bytes", flush=True)
    return size


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--rerender", action="store_true")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    require({f.stem for f in SOURCE.glob("*.blend")} == set(SCENES), "Wrong handoff model set")
    require(
        {f.stem for f in ART.glob("handoff-*.webp")} == {"handoff-" + name for name in SCENES},
        "Wrong handoff image set",
    )
    with TemporaryDirectory(prefix="hiyori-handoff-") as scratch:
        used = sum(inspect(name, Path(scratch) if args.rerender else None) for name in SCENES)
        require(used < 155000, "Exceeded 155 kB for the two handoff scenes")
        print("VERIFIED two seat targets, six trays,", used, "bytes", flush=True)
