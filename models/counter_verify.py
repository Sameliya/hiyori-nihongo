"""Read-only checks for Hiyori's counter scenes and pointer locations.

HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/counter_verify.py
Append -- --rerender to compare each stored scene and its reconstruction with the WebP.
"""

import argparse
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bmesh
import bpy
import counter
import kit as k
import numpy as np
from verify_letters import digest, require, verify_shader
from verify_mementos import geometry

SOURCE = k.ROOT / "models/counter/counter.blend"
ASSETS = k.ROOT / "public/mementos"
TRAY = "counter-pieces"
GARDEN = "counter-courtyard"
EXPECTED = [
    "ferry-ticket",
    "islands",
    "red-envelope",
    "blue-envelope",
    "red-umbrella",
    "black-cat",
    "white-cat",
    "black-photo",
    "white-photo",
    "train",
    "bus",
    "bento",
    "postcard",
    "stamp",
    "letter",
    "gallery-ticket",
    "cinema-ticket",
    "seaside",
    "sun",
    "rain",
    "snowflake",
    "tea",
    "lit-bridge",
    "clock",
]
SLOTS = {
    "seat": (0.47, 0.52),
    "under": (0.47, 0.78),
    "beside": (0.74, 0.71),
    "behind": (0.44, 0.21),
}


def switch(scene):
    bpy.context.window.scene = scene
    bpy.context.view_layer.update()


def check_scene(scene, w, h, transparent):
    switch(scene)
    render = scene.render
    output = render.image_settings
    settings = scene.view_layers[0].freestyle_settings
    require(
        scene["plate"] == scene.name and render.filepath == f"//rendered/{scene.name}.webp",
        f"{scene.name}: invalid relative path",
    )
    require(
        scene.camera.data.type == "ORTHO"
        and render.engine == "CYCLES"
        and scene.view_settings.view_transform == "Standard"
        and render.resolution_percentage == 100
        and render.resolution_x == w
        and render.resolution_y == h
        and render.film_transparent == transparent
        and output.file_format == "WEBP"
        and output.color_mode == ("RGBA" if transparent else "RGB")
        and output.quality == 90
        and scene.cycles.samples == 10,
        f"{scene.name}: unexpected camera or output settings",
    )
    require(
        render.use_freestyle
        and settings.linesets
        and settings.linesets[0].show_render
        and settings.linesets[0].linestyle.thickness > 0
        and scene.view_layers[0].use_freestyle,
        f"{scene.name}: linework missing",
    )
    require(
        not scene.compositing_node_group
        and not (scene.sequence_editor and scene.sequence_editor.strips_all),
        f"{scene.name}: unexpected compositing",
    )
    for ob in scene.objects:
        if ob.type != "MESH":
            continue
        solid = bmesh.new()
        try:
            solid.from_mesh(ob.data)
            require(
                all(e.is_manifold and e.is_contiguous for e in solid.edges)
                and solid.calc_volume(signed=True) > 0,
                f"{ob.name}: invalid solid",
            )
        finally:
            solid.free()
    return geometry(scene)


def check_shader(material):
    # The lantern wash adds a second MixRGB after the conventional paper shader.
    tree = material.node_tree
    require(
        tree and not any(n.type in {"TEX_IMAGE", "TEX_ENVIRONMENT"} for n in tree.nodes),
        material.name + ": raster source",
    )
    output = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
    surface = output.inputs[0].links[0].from_node
    final = surface.inputs["Color"].links[0].from_node
    if final.type != "MIX_RGB" or final.blend_type != "ADD":
        verify_shader(material)
        return
    pigment = final.inputs[1].links[0].from_node
    ramp = pigment.inputs[1].links[0].from_node
    light = ramp.inputs[0].links[0].from_node
    noise = pigment.inputs[2].links[0].from_node
    require(
        surface.type == "EMISSION"
        and pigment.blend_type == "MULTIPLY"
        and ramp.type == "VALTORGB"
        and ramp.color_ramp.interpolation == "CONSTANT"
        and len(ramp.color_ramp.elements) == 3
        and light.operation == "DOT_PRODUCT"
        and light.inputs[0].links[0].from_socket.name == "Normal"
        and noise.type == "TEX_NOISE"
        and noise.inputs["Vector"].links[0].from_socket.name == "Position"
        and sum(n.type == "VECT_MATH" and n.operation == "DISTANCE" for n in tree.nodes) == 4,
        material.name + ": invalid lantern or pigment graph",
    )


def check_tiles(scene):
    switch(scene)
    require((scene["columns"], scene["rows"], scene["tile"]) == (6, 4, 192), "Tray layout changed")
    props = sorted([o for o in scene.objects if "index" in o], key=lambda o: o["index"])
    require(
        [o["index"] for o in props] == list(range(24)) and [o["key"] for o in props] == EXPECTED,
        "Tiles have been moved or renamed",
    )
    inverse = scene.camera.matrix_world.inverted()
    for i, root in enumerate(props):
        points = [
            inverse @ (ob.matrix_world @ v.co) for ob in root.children for v in ob.data.vertices
        ]
        centre_x = (i % 6 - 2.5) * 4
        centre_y = (1.5 - i // 6) * 4
        require(
            len(points) > 100
            and (max(p.z for p in points) - min(p.z for p in points)) > 0.1
            and all(abs(p.x - centre_x) < 1.81 and abs(p.y - centre_y) < 1.81 for p in points),
            f"Tile {i} • {root.name}: missing depth or crossing a tile border",
        )


def check_clicks(scene):
    switch(scene)
    require(
        set(scene["targets"].keys()) == set(SLOTS)
        and not any("cat" in ob.name.lower() for ob in scene.objects),
        "Unexpected creature or hot spot",
    )
    graph = bpy.context.evaluated_depsgraph_get()
    camera = scene.camera.matrix_world
    direction = camera.to_quaternion() @ k.V((0, 0, -1))
    for label, (u, v) in SLOTS.items():
        require(np.allclose(scene["targets"][label], (u, v)), label + ": off target")
        start = camera @ k.V(((u - 0.5) * 16, (0.5 - v) * 10, 0))
        hit, _, _, _, ob, _ = scene.ray_cast(graph, start, direction)
        expected = "Kiso cypress chair" if label == "seat" else "Courtyard • blue gravel"
        require(
            hit and ob.parent.name == expected,
            f"{label}: should hit {expected}, got {ob.name if ob else None}",
        )


def check_image(name):
    path = ASSETS / (name + ".webp")
    image = bpy.data.images.load(str(path))
    try:
        w, h = image.size
        require(image.file_format == "WEBP", name + ": not a WebP")
        values = np.empty(w * h * 4, dtype=np.float32)
        image.pixels.foreach_get(values)
        pixels = values.reshape((h, w, 4))[::-1, :, :]
        if name == TRAY:
            require((w, h, image.depth) == (1152, 768, 32), name + ": wrong tile geometry")
            seen = set()
            for i, label in enumerate(EXPECTED):
                x, y = 192 * (i % 6), 192 * (i // 6)
                tile = pixels[y : y + 192, x : x + 192]
                alpha = tile[:, :, 3]
                rows, cols = np.nonzero(alpha > 0)
                margin = min(min(rows), min(cols), 191 - max(rows), 191 - max(cols))
                require(
                    margin >= 8 and margin <= 17 and alpha.mean() > 0.09 and alpha.max() == 1,
                    f"{label}: poor spacing or missing object",
                )
                seen.add(tile.tobytes())
            require(len(seen) == 24, "Duplicate object")
        else:
            require(
                (w, h) == (960, 600) and np.all(pixels[:, :, 3] == 1),
                name + ": missing courtyard background",
            )
            # Contrast in the seat and darker ground is deliberate.
            require(pixels[312, 451, 0] > pixels[466, 451, 0], name + ": chair missing")
        return path.stat().st_size
    finally:
        bpy.data.images.remove(image)


def verify(work):
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE), load_ui=False, use_scripts=False)
    require(
        {s.name for s in bpy.data.scenes} == {TRAY, GARDEN}
        and not bpy.data.images
        and not bpy.data.libraries
        and not bpy.data.texts
        and not bpy.utils.blend_paths(absolute=False),
        "Unexpected scenes or external content",
    )
    for material in bpy.data.materials:
        check_shader(material)
    scenes = [bpy.data.scenes[n] for n in (TRAY, GARDEN)]
    keys = [check_scene(scenes[0], 1152, 768, True), check_scene(scenes[1], 960, 600, False)]
    check_tiles(scenes[0])
    check_clicks(scenes[1])
    sizes = [check_image(s.name) for s in scenes]
    require(sum(sizes) < 420000, "Counter textures exceed 420 KB")
    vertices = [sum(len(o.data.vertices) for o in s.objects if o.type == "MESH") for s in scenes]
    if work:
        for path in counter.draw_scenes(scenes, work / "stored"):
            require(
                digest(path) == digest(ASSETS / path.name), path.name + ": saved scene has changed"
            )
    fresh = counter.compose()
    for scene, expected in zip(fresh, keys):
        switch(scene)
        require(geometry(scene) == expected, scene.name + ": regenerated geometry differs")
    if work:
        for path in counter.draw_scenes(fresh, work / "rebuilt"):
            require(digest(path) == digest(ASSETS / path.name), path.name + ": new render differs")
    print(
        "VERIFIED counter, 24 tiles, 4 light targets,",
        vertices,
        "vertices,",
        sizes,
        "bytes",
        flush=True,
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--rerender", action="store_true")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    with TemporaryDirectory(prefix="hiyori-counter-") as scratch:
        verify(Path(scratch) if args.rerender else None)
