"""Blender 5.2 / bpy. Build and render all railway miniatures and the attendant, offline."""

import argparse
import hashlib
import json
import sys
from pathlib import Path
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import haru
import kit as k


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("names", nargs="*", help="kyushu, kyushu-square, kansai, chubu, kanto, tokyo, haru")
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--output", type=Path)
    ap.add_argument("--width", type=int)
    ap.add_argument("--samples", type=int)
    ap.add_argument("--models", type=Path, help="Optional folder for editable .blend projects")
    args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else None)
    output = args.output or (
        k.ROOT / ".scratch/renewal/test" if args.preview else k.ROOT / "public/art"
    )
    output = output.resolve()
    names = args.names or [n + s for n in k.REGIONS for s in ("", "-square")] + ["haru"]
    for name in names:
        start = perf_counter()
        dog = name == "haru"
        small = name.endswith("-square")
        zone = k.REGIONS.index(name.removesuffix("-square")) if not dog else 0
        k.layout(zone, small)
        if dog:
            haru.make()
        else:
            import districts

            districts.build(zone, small)
        native = 768 if dog else 1440 if small else 2160
        preview_width = 512 if dog else 680 if small else 1080
        width = args.width or (preview_width if args.preview else native)
        sc = k.camera_light(
            name, width, args.samples or (5 if args.preview else 32), dog, 10 if dog else None
        )
        target = output / (name + ".webp")
        data = k.save(sc, target, args.models.resolve() / (name + ".blend") if args.models else None)
        data["sha256"] = hashlib.sha256(target.read_bytes()).hexdigest()
        if args.models:
            data["blendSHA256"] = hashlib.sha256(
                (args.models.resolve() / (name + ".blend")).read_bytes()
            ).hexdigest()
        data["elapsed"] = round(perf_counter() - start, 3)
        data["blender"] = k.bpy.app.version_string
        data["imageTextures"] = sum(
            len([n for n in m.node_tree.nodes if n.type == "TEX_IMAGE"]) for m in k.COLORS.values()
        )
        data["plate"] = "companion" if dog else "square" if small else "wide"
        if not dog:
            import siting

            data["siteChecks"] = len(siting.record)
            data["stops"] = k.PLAN["compact"] if small else k.PLAN["wide"][zone]
        report = output if args.output or args.preview else k.ROOT / "docs/evidence/railway"
        report.mkdir(parents=True, exist_ok=True)
        (report / (name + ".json")).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
        )
        print("SAVED", name, data["elapsed"], data["sha256"], flush=True)


if __name__ == "__main__":
    main()
