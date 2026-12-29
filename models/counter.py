"""Hiyori • 24 hand-sized props and the lantern-lit courtyard in a second scene.

From the repo root, rebuild both assets and the editable .blend with
HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/counter.py -- --save
Use --output /path/to/preview without --save to preview both renders separately.
"""

import argparse
import sys
from math import cos, radians, sin
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import counter_objects as objects
import counter_yard as yard
import kit as k
from bevels import relieve_thin_edges
from cast_mesh import paint
from letters import pigment
from mathutils import Matrix


def lighting(name, width, transparent, tilt):
    sc = k.camera_light(name, width, 10, transparent, tilt)
    sc.name = name
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.cycles.max_bounces = 0
    sc.cycles.use_denoising = False
    sc.cycles.use_animated_seed = False
    sc.render.image_settings.quality = 90
    sc.render.use_freestyle = True
    bpy.context.view_layer.use_freestyle = True
    options = bpy.context.view_layer.freestyle_settings.linesets
    lines = options[0] if options else options.new("Visible contour")
    lines.linestyle = bpy.data.linestyles.new("Dried walnut ink")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.048, 0.022, 0.034)
    lines.linestyle.alpha = 0.82
    lines.linestyle.thickness = 1.21 if transparent else 0.89
    relieve_thin_edges(sc)
    return sc


def evening(col):
    if col in k.COLORS:
        return k.COLORS[col]
    mat = pigment(col)
    rgb = k.srgb(col.lstrip("+"))
    nt = mat.node_tree
    step = next(n for n in nt.nodes if n.type == "VALTORGB")
    light = next(n for n in nt.nodes if n.type == "VECT_MATH")
    glow = col.startswith("+")
    light.inputs[1].default_value = (0.43, -0.338, 0.827)
    shades = [(0.43, 0.545, 0.819), (0.78, 0.835, 0.941), (1.091, 1.064, 1.114)]
    for slot, tone in zip(step.color_ramp.elements, shades):
        slot.color = (*[min(1, v * (1.23 if glow else n) + 0.005) for v, n in zip(rgb, tone)], 1)
    if not glow:
        wash_light(nt)
    return mat


def wash_light(graph):
    # Add the falloff of two stone lanterns and the light leaking from the
    # windows. All distances use the same world space as the paper grain.
    new = graph.nodes.new
    link = graph.links.new
    position = next(n for n in graph.nodes if n.type == "NEW_GEOMETRY").outputs["Position"]
    emit = next(n for n in graph.nodes if n.type == "EMISSION")
    grain = next(n for n in graph.nodes if n.type == "MIX_RGB")
    sources = [
        (-5.21, 2.363, 1.74),
        (6.344, 1.299, 1.65),
        (-5.276, 7.356, 2.052),
        (5.276, 7.356, 2.052),
    ]
    floor = None
    for i, point in enumerate(sources):
        low = -600 - i * 228
        dist = new("ShaderNodeVectorMath")
        dist.operation = "DISTANCE"
        dist.location = (-696, low)
        dist.inputs[1].default_value = point
        link(position, dist.inputs[0])
        grad = new("ShaderNodeMapRange")
        grad.location = (-463, low)
        grad.interpolation_type = "SMOOTHERSTEP"
        grad.clamp = True
        grad.inputs[1].default_value = 0.34
        grad.inputs[2].default_value = 3.66 if i < 2 else 4.736
        grad.inputs[3].default_value = 0.595 if i < 2 else 0.336
        grad.inputs[4].default_value = 0
        link(dist.outputs["Value"], grad.inputs[0])
        total = grad.outputs[0]
        if floor:
            blend = new("ShaderNodeMath")
            blend.location = (-198 + i * 176, low + 179)
            blend.operation = "MAXIMUM"
            link(floor, blend.inputs[0])
            link(total, blend.inputs[1])
            total = blend.outputs[0]
        floor = total
    tint = new("ShaderNodeMixRGB")
    tint.location = (425, 120)
    tint.blend_type = "ADD"
    tint.inputs[2].default_value = (0.315, 0.124, 0.042, 1)
    link(grain.outputs[0], tint.inputs[1])
    link(total, tint.inputs[0])
    link(tint.outputs[0], emit.inputs[0])
    ao = new("ShaderNodeAmbientOcclusion")
    ao.location = (-239, -154)
    ao.inputs["Distance"].default_value = 0.81
    ao.samples = 3
    occlusion = new("ShaderNodeMath")
    occlusion.operation = "MULTIPLY_ADD"
    occlusion.location = (49, -154)
    occlusion.inputs[1].default_value = 0.569
    occlusion.inputs[2].default_value = 0.511
    link(ao.outputs["AO"], occlusion.inputs[0])
    link(occlusion.outputs[0], emit.inputs["Strength"])
    emit.location = (696, 139)
    next(n for n in graph.nodes if n.type == "OUTPUT_MATERIAL").location = (932, 139)


def courtyard():
    k.paint = evening
    k.W, k.H = 16, 10
    yard.layout()
    sc = lighting("counter-courtyard", 960, False, 31)
    sc.camera.location.z += 2.8734
    sc["targets"] = dict(yard.TARGETS)
    sc["plate"] = sc.name
    sc["notes"] = (
        "Chapter 1. Normalized top-left targets for the courtyard chair, in question order."
    )
    sc.render.filepath = "//rendered/counter-courtyard.webp"
    return sc


KEYS = [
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
COLUMNS, ROWS, SIDE = 6, 4, 192
CELL = 4
ANGLE = 20


def centre(values):
    return (max(values) + min(values)) / 2


def tray():
    k.paint = paint
    k.W, k.H = COLUMNS * CELL, ROWS * CELL
    sc = bpy.context.scene
    up = k.V((0, sin(radians(ANGLE)), cos(radians(ANGLE))))
    depth = k.V((0, -up.z, up.y))
    for i, key in enumerate(KEYS):
        name = f"{i:02d} • {key}"
        k.collection(name)
        with k.piece(name):
            objects.build(i)
        root = k.PARTS[-1]
        root["index"] = i
        root["key"] = key
        coords = [v.co for child in root.children for v in child.data.vertices]
        bounds_x = [v.x for v in coords]
        bounds_y = [v.dot(up) for v in coords]
        bounds_z = [v.dot(depth) for v in coords]
        focus = k.V((centre(bounds_x), 0, 0)) + up * centre(bounds_y) + depth * centre(bounds_z)
        extent = max(max(bounds_x) - min(bounds_x), max(bounds_y) - min(bounds_y))
        scale = 3.457 / extent
        target = k.V(((i % COLUMNS - 2.5) * CELL, 0, 0)) + (1.5 - i // COLUMNS) * CELL * up
        root.matrix_world = (
            Matrix.Translation(target) @ Matrix.Scale(scale, 4) @ Matrix.Translation(-focus)
        )
    sc = lighting("counter-pieces", SIDE * COLUMNS, True, ANGLE)
    sc["notes"] = "Chapters 1 and 2. Prop index starts at the upper left, then follows each row."
    sc["columns"] = COLUMNS
    sc["rows"] = ROWS
    sc["tile"] = SIDE
    return sc


def compose():
    k.layout()
    k.rng.seed(12856)
    tiles = tray()
    bpy.ops.scene.new(type="NEW")
    k.COLORS.clear()
    garden = courtyard()
    bpy.context.window.scene = tiles
    return tiles, garden


def draw_scenes(scenes, output, source=None):
    images = []
    for index, sc in enumerate(scenes):
        bpy.context.window.scene = sc
        image = output / (sc.name + ".webp")
        k.save(sc, image, source if index == 0 else None)
        images.append(image)
    bpy.context.window.scene = scenes[0]
    return images


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--save", action="store_true")
    cli.add_argument("--output", type=Path, default=k.ROOT / "public/mementos")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    source = k.ROOT / "models/counter/counter.blend" if args.save else None
    images = draw_scenes(compose(), args.output.resolve(), source)
    print(
        "COUNTER 24 objects, courtyard,", sum(p.stat().st_size for p in images), "bytes", flush=True
    )
