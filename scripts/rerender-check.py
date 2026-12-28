"""Independently render every model in the release archive, without touching the game's pictures."""

import argparse
import json
import sys
import zipfile
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from time import perf_counter

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def now():
    return datetime.now(UTC).isoformat()


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def pixels(path):
    pic = bpy.data.images.load(str(path), check_existing=False)
    try:
        data = np.empty(pic.size[0] * pic.size[1] * 4, np.float32)
        pic.pixels.foreach_get(data)
        return data.reshape(-1, 4)
    finally:
        bpy.data.images.remove(pic)


def compare(a, b):
    first, second = pixels(a), pixels(b)
    assert first.shape == second.shape
    difference = np.abs(first - second)
    touched = (difference > 0).any(axis=1)
    return {
        "pixels": len(first),
        "changed": int(touched.sum()),
        "maxLinearDelta": float(difference.max()),
        "rmsLinearDelta": float(np.sqrt(np.mean(difference.astype(np.float64) ** 2))),
    }


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--out", type=Path, default=ROOT / "docs/evidence/railway/rerender.json")
    args.add_argument("--bundle", type=Path, default=ROOT / "release/Hiyori-models.zip")
    params = args.parse_args()
    out = params.out.resolve()
    out.parent.mkdir(exist_ok=True, parents=True)
    actual = digest(params.bundle)
    scratch = ROOT / ".scratch" / "rerender" / actual[:16]
    scratch.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ROOT / "docs/evidence/railway/blender.json").read_text(encoding="utf8"))
    assert len(manifest["scenes"]) == 11
    assert bpy.app.version_string == manifest["blender"]
    state = {
        "started": now(),
        "zipSha256": actual,
        "blender": bpy.app.version_string,
        "scenes": [],
        "passed": False,
    }

    def write():
        out.write_text(
            json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf8", newline="\n"
        )

    with zipfile.ZipFile(params.bundle) as z:
        prefix = "Hiyori-models/"
        assert (
            z.read(prefix + "docs/evidence/railway/blender.json")
            == (ROOT / "docs/evidence/railway/blender.json").read_bytes()
        )
        for info in sorted(manifest["scenes"], key=lambda row: row["elapsed"]):
            start = perf_counter()
            filename = info["file"]
            assert Path(filename).name == filename
            name = Path(filename).stem
            copy = scratch / (name + ".blend")
            copy.write_bytes(z.read(prefix + "models/scenes/" + copy.name))
            original = ROOT / "public/art" / filename
            assert z.read(prefix + "public/art/" + filename) == original.read_bytes()
            assert digest(copy) == info["blendSHA256"] and digest(original) == info["sha256"]
            bpy.ops.wm.open_mainfile(filepath=str(copy), load_ui=False, use_scripts=False)
            scene = bpy.context.scene
            assert not bpy.data.libraries and not bpy.data.texts
            assert not any(i.source == "FILE" or i.packed_file for i in bpy.data.images)
            assert not any(
                n.type in {"TEX_IMAGE", "TEX_ENVIRONMENT"}
                for m in bpy.data.materials
                if m.node_tree
                for n in m.node_tree.nodes
            )
            assert scene.camera.data.type == "ORTHO" and scene.render.engine == "CYCLES"
            assert scene["plate"] == name and scene.cycles.samples == info["samples"]
            assert [scene.render.resolution_x, scene.render.resolution_y] == info["resolution"]
            generated = scratch / filename
            scene.render.filepath = str(generated)
            print(
                "RENDER",
                name,
                scene.cycles.device,
                scene.render.threads,
                scene.cycles.samples,
                flush=True,
            )
            assert "FINISHED" in bpy.ops.render.render(write_still=True)
            match = compare(generated, original)
            key = digest(generated)
            row = {
                "file": filename,
                "source": digest(copy),
                "release": digest(original),
                "rendered": key,
                "exactBytes": key == digest(original),
                "elapsed": round(perf_counter() - start, 3),
                **match,
            }
            state["scenes"].append(row)
            state["totalPixels"] = sum(r["pixels"] for r in state["scenes"])
            state["changedPixels"] = sum(r["changed"] for r in state["scenes"])
            state["identicalBytes"] = sum(r["exactBytes"] for r in state["scenes"])
            state["exactPixels"] = sum(r["changed"] == 0 for r in state["scenes"])
            write()
            print("COMPARED", filename, row["exactBytes"], match, flush=True)
    state["finished"] = now()
    state["passed"] = state["exactPixels"] == state["identicalBytes"] == len(manifest["scenes"])
    write()
    if not state["passed"]:
        sys.exit("Files differ. Inspect pixel counts and render settings in " + str(out))
    print("Identical", len(state["scenes"]), state["totalPixels"], flush=True)


if __name__ == "__main__":
    main()
