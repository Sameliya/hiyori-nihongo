"""Five-stage portrait plates for Hiyori's first two chapters.

HIYORI_THREADS=2 blender -b -noaudio -t 2 --factory-startup --python-exit-code 1 -P models/cast.py -- --save
Use --output for a separate render directory, followed by e.g. rin chiyo.
"""

import argparse
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import kit as k
from bevels import relieve_thin_edges
from cast_faces import human_head
from cast_haru import dog
from cast_mesh import EMOTIONS, PITCH, SIDE, paint, pivot, tilt
from cast_wardrobe import arms, lining

PEOPLE = {"rin": "林", "tanaka": "田中先生", "chiyo": "千代", "haru": "小晴"}
HEADS = {
    # chin direction, tilt and eye line are acted rather than shearing the finished picture
    "normal": (-1, -3, 12),
    "listen": (-2, 11, -16),
    "happy": (6, -7, 9),
    "worry": (-8, 5, 17),
    "relief": (-4, -5, -6),
}


def actor(who, mood, index):
    k.collection(f"{index + 1:02d} • {mood}")
    root = pivot(who + " • " + mood, at=(PITCH * (index - 2), 0, 0))
    root["role"] = who
    root["reaction"] = mood
    if who == "haru":
        return dog(root, mood)
    pitch, roll, yaw = HEADS[mood]
    if who == "chiyo":
        pitch, roll, yaw = {
            "normal": (0, -3, 7),
            "listen": (-3, 13, -16),
            "happy": (4, 5, -7),
            "worry": (-6, 7, 7),
            "relief": (2, -9, -8),
        }[mood]
    if who == "tanaka":
        pitch, roll, yaw = {
            "normal": (1, -3, 8),
            "listen": (-1, 7, -13),
            "happy": (4, -6, 8),
            "worry": (2, -5, 13),
            "relief": (7, 6, -6),
        }[mood]
    body = pivot("Body", root, rot=tilt(0, 0, yaw * 0.38))
    lining(body, who)
    arms(body, who, mood)
    head = pivot("Head", root, (0, 0, 0.313 if who == "rin" else 0.34), tilt(pitch, roll, yaw))
    human_head(head, who, mood)


def compose(who):
    k.layout()
    k.paint = paint
    for idx, mood in enumerate(EMOTIONS):
        actor(who, mood, idx)
    k.H = PITCH
    k.W = PITCH * len(EMOTIONS)
    sc = k.camera_light("cast-" + who, SIDE * len(EMOTIONS), 12, True, 4)
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.cycles.max_bounces = 0
    sc.cycles.use_denoising = False
    sc.cycles.use_animated_seed = False
    sc.render.use_freestyle = True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new("Sepia contour")
    lines.select_crease = False
    lines.select_material_boundary = False
    lines.linestyle.color = (0.052, 0.025, 0.023)
    lines.linestyle.alpha = 0.75
    lines.linestyle.thickness = 0.968
    sc.render.image_settings.quality = 92
    sc["cast"] = who
    sc["character"] = PEOPLE[who]
    sc["notes"] = (
        "Set the camera view to inspect all five expressions. Each pose has a separate Head and Body pivot."
    )
    sc["order"] = " ".join(EMOTIONS)
    sc["tile"] = SIDE
    relieve_thin_edges(sc)
    return sc


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("roles", nargs="*")
    cli.add_argument("--save", action="store_true")
    cli.add_argument("--output", type=Path, default=k.ROOT / "public/mementos")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    for who in args.roles or PEOPLE:
        if who not in PEOPLE:
            cli.error("Unknown cast member " + who)
        target = args.output.resolve() / f"cast-{who}.webp"
        source = k.ROOT / "models/cast" / f"{who}.blend" if args.save else None
        stats = k.save(compose(who), target, source)
        print("PORTRAIT", who, stats["meshVertices"], target.stat().st_size, flush=True)
