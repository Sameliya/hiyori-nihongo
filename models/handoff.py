"""Lesson-one railcar and the six physical trays for the evening stall.

Run from the repository root:
HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/handoff.py -- --save
For a preview use --output /path/to/preview without --save. Add seats or
kitchen to select one stage. Food mesh instances are shared across tiles.
"""

import argparse
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import handoff_kitchen as kitchen
import handoff_seats as seats
import kit as k
from bevels import relieve_thin_edges
from cast_mesh import paint


def setup(name, width, samples, transparent, tilt, quality, thickness):
    sc = k.camera_light(name, width, samples, transparent, tilt)
    sc.name = "handoff-" + name
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.cycles.max_bounces = 0
    sc.cycles.use_denoising = False
    sc.cycles.use_animated_seed = False
    sc.render.image_settings.quality = quality
    sc.render.use_freestyle = True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Tea brown")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.051, 0.026, 0.017)
    lines.linestyle.thickness = thickness
    lines.linestyle.alpha = 0.72
    relieve_thin_edges(sc)
    return sc


def compose(name):
    k.layout()
    k.paint = paint
    if name == "seats":
        seats.layout()
        k.W, k.H = 12, 4
        sc = setup("seats", 720, 10, False, seats.ANGLE, 88, 0.786)
        sc.camera.location.z += seats.FOCUS
        sc["targets"] = dict(seats.TARGETS)
        sc["notes"] = "Left window, right aisle. The seat occupants may change places on replay."
        return sc
    if name == "kitchen":
        kitchen.layout()
        k.W, k.H = 18, 3.92
        sc = setup("kitchen", 1800, 10, True, kitchen.ANGLE, 81, 0.629)
        sc["columns"] = 3
        sc["rows"] = 2
        sc["tile"] = (kitchen.TILE_WIDTH, kitchen.TILE_HEIGHT)
        sc["notes"] = (
            "Cells 0–5 from top left. Index = noodle bowls + three times the number of plates."
        )
        sc["centres"] = "Single dish 300. Two dishes 210,390. Full tray 138,300,462. Y = 98px."
        return sc
    raise ValueError(name)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("names", nargs="*")
    cli.add_argument("--save", action="store_true")
    cli.add_argument("--output", type=Path, default=k.ROOT / "public/mementos")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    for name in args.names:
        if name not in ("kitchen", "seats"):
            cli.error(f"Unknown scene {name}")
    for name in args.names or ["seats", "kitchen"]:
        target = args.output.resolve() / f"handoff-{name}.webp"
        model = k.ROOT / "models/handoff" / f"{name}.blend" if args.save else None
        k.save(compose(name), target, model)
        print("HANDOFF", name, target.stat().st_size, "bytes", flush=True)
