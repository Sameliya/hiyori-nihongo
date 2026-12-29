"""Trim, level and encode verified, authored Vertex AI utterances. File I/O only.
Inputs are the private work folder of voice-vertex.py and an offline Japanese
transcript comparison. The web application never needs cloud credentials.
"""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from importlib import import_module
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import numpy as np
from scipy.signal import butter, sosfilt

voice = import_module("voice-vertex")
ROOT = voice.ROOT
RATE = 24000
GAP = RATE // 1000
FILTER = butter(2, 62, btype="highpass", fs=RATE, output="sos")


def silence(ms):
    return np.zeros(ms * GAP, dtype=np.float64)


def prepare(data):
    signal = np.frombuffer(data, dtype="<i2").astype(np.float64) / 32768.0
    assert len(signal) > RATE // 8
    x = sosfilt(FILTER, signal)
    peak = np.max(np.abs(x))
    assert peak > 0.002
    hop = RATE // 100
    frames = x[: len(x) // hop * hop].reshape(-1, hop)
    level = np.sqrt(np.mean(frames * frames, axis=1))
    active = np.flatnonzero(level >= max(0.0003, np.percentile(level, 92) * 0.016))
    if len(active) < 6:
        raise ValueError("Empty utterance")
    start = max(0, (active[0] - 6) * hop)
    end = min(len(x), (active[-1] + 10) * hop)
    spoken = x[start:end].copy()
    # Match active speech, not pauses. Keep consonant releases around the edges.
    accent = level[level > np.percentile(level, 95) * 0.10]
    rms = np.sqrt(np.mean(accent**2))
    gain = min(10 ** (-20.5 / 20) / rms, 0.87 / np.max(np.abs(spoken)), 7)
    spoken *= gain
    ramp = np.sin(np.linspace(0, np.pi / 2, GAP * 6)) ** 2
    spoken[: len(ramp)] *= ramp
    spoken[-len(ramp) :] *= ramp[::-1]
    return spoken


def script_hash(line):
    return sha256(
        (line["text"] + "\n" + (line.get("spoken") or line["text"])).encode()
    ).hexdigest()


def existing(source, plan, cast, replace):
    """Reuse only unchanged, byte-checked utterances. A changed multi-person
    utterance needs all of its source parts to avoid lossy splicing."""
    read = lambda name: json.loads(
        (source / (name + ".json")).read_text(encoding="utf-8")
    )
    meta = read("manifest")
    index = read("index")
    data = (source / "data.pack").read_bytes()
    if (
        meta["provider"] != "Vertex AI"
        or meta["model"] != voice.MODEL
        or meta["rate"] != RATE
        or sha256(data).hexdigest() != meta["sha256"]
    ):
        raise ValueError("Mismatched or damaged source recordings")
    keep = {}
    for tape in plan:
        k = tape["key"]
        old = meta["clips"].get(k)
        if (
            not old
            or old["group"] != tape["group"]
            or old["day"] != tape["day"]
            or len(tape["parts"]) != len(old["parts"])
        ):
            continue
        for line, cut in zip(tape["parts"], old["parts"]):
            selected = cast.get(line["files"][0], cut["take"])
            if (
                line["n"] in replace
                or line["role"] != cut["speaker"]
                or line["pause"] != cut["pause"]
                or script_hash(line) != cut["script"]
                or meta["voices"][line["role"]] != voice.VOICES[line["role"]][0]
                or not 0 <= selected < len(line["files"])
                or line["files"][selected] != cut["input"]
            ):
                break
        else:
            offset, length = index[k]
            clip = data[offset : offset + length]
            if (
                offset < 0
                or length <= 0
                or len(clip) != length
                or sha256(clip).hexdigest() != old["sha256"]
            ):
                raise ValueError("Source index mismatch for " + k)
            keep[k] = (k, clip, old)
    return keep


def encode(tape, root, cast, folder):
    parts = tape["parts"]
    group = tape["group"]
    audio = [silence(120 if group == "trial" else 35)]
    cuts = []
    for line in parts:
        take = int(cast.get(line["files"][0], 0))
        if not 0 <= take < len(line["files"]):
            raise ValueError("Invalid take for line " + str(line["n"]))
        name = line["files"][take]
        raw = (root / (name + ".pcm")).read_bytes()
        piece = prepare(raw)
        if group == "accent":
            from vertex_accent import contrast

            piece = contrast(tape["key"], piece, raw, RATE)
        audio.extend([piece, silence(line["pause"])])
        cuts.append(
            {
                "speaker": line["role"],
                "take": take,
                "samples": len(piece),
                "pause": line["pause"],
                "input": name,
                "script": script_hash(line),
            }
        )
    audio.append(silence(25 if group == "trial" else 65))
    signal = np.concatenate(audio)
    # libmp3lame pads very short final granules. Add up to four ms
    # of silence here so the gapless decode has an exact sample count.
    remain = len(signal) % 576
    if 0 < remain < 96:
        signal = np.pad(signal, (0, 96 - remain))
    bitrate = 48 if group in ("trial", "exam", "weekly", "duty") else 40
    # Give isolated numbers enough bits to survive full-paper assembly.
    quality = ["-q:a", "2"] if len(signal) <= 2 * RATE else ["-b:a", str(bitrate) + "k"]
    if group in ("word", "example"):
        quality = ["-q:a", "7"]
    target = folder / (str(parts[0]["n"]) + ".mp3")
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-n",
            "-f",
            "s16le",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-map_metadata",
            "-1",
            "-id3v2_version",
            "0",
            "-fflags",
            "+bitexact",
            "-flags:a",
            "+bitexact",
            "-c:a",
            "libmp3lame",
            *quality,
            "-ar",
            str(RATE),
            str(target),
        ],
        input=np.rint(signal * 32767).astype("<i2").tobytes(),
        check=True,
    )
    b = target.read_bytes()
    decoded = subprocess.check_output(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(target),
            "-ac",
            "1",
            "-ar",
            str(RATE),
            "-f",
            "f32le",
            "-",
        ]
    )
    seq = np.frombuffer(decoded, dtype="<f4")
    assert abs(len(seq) - len(signal)) <= 1, (parts[0]["n"], len(seq), len(signal))
    assert np.max(np.abs(seq)) < 1 and np.max(np.abs(seq)) > 0.02, (
        parts[0]["n"],
        "level",
    )
    meta = {
        "sha256": sha256(b).hexdigest(),
        "group": group,
        "day": tape["day"],
        "samples": len(seq),
        "parts": cuts,
    }
    if group == "accent":
        from vertex_accent import measure

        meta["accent"] = measure(tape["key"], seq, RATE)
    return tape["key"], b, meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--only",
        choices=["exam", "story", "trial", "vocabulary", "accent", "all"],
        default="all",
    )
    parser.add_argument(
        "--takes",
        type=Path,
        help="Override selection by the stable ID of the first take",
    )
    parser.add_argument("--jobs", type=int, default=3, choices=range(1, 6))
    parser.add_argument(
        "--reuse",
        type=Path,
        help="Reuse verified unchanged keys from an existing voice pack",
    )
    parser.add_argument(
        "--replace",
        type=int,
        nargs="+",
        default=[],
        help="Re-encode every clip containing one of these line numbers",
    )
    opts = parser.parse_args()
    folder = opts.work.resolve()
    dest = opts.out.resolve()
    plan = json.loads((folder / "plan.json").read_text(encoding="utf-8"))
    if opts.reuse and opts.reuse.resolve() == dest:
        parser.error("Use a staging directory separate from --reuse")
    if opts.only != "all":

        def group(t):
            g = t["group"]
            if g == "accent" and opts.only == "accent":
                return "accent"
            if g in ("word", "example", "accent"):
                return "vocabulary"
            return g if g in ("exam", "trial") else "story"

        plan = [v for v in plan if group(v) == opts.only]
    assert plan and len({o["key"] for o in plan}) == len(plan)
    cast = {}
    if opts.takes:
        cast = json.loads(opts.takes.read_text())
    elif (dest / "manifest.json").is_file():
        prior = json.loads((dest / "manifest.json").read_text())
        for tape in plan:
            entry = prior["clips"].get(tape["key"])
            if not entry:
                continue
            for line, cut in zip(tape["parts"], entry["parts"]):
                if cut["input"] in line["files"]:
                    cast[line["files"][0]] = line["files"].index(cut["input"])
    replaced = set(opts.replace)
    if replaced.difference(line["n"] for tape in plan for line in tape["parts"]):
        parser.error("Replacement line outside selected plan")
    prior_clips = existing(opts.reuse, plan, cast, replaced) if opts.reuse else {}
    if prior_clips:
        print("Retained", len(prior_clips), "unchanged clips")
    pack = bytearray()
    index = {}
    metadata = {}
    offsets = {}
    with TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=opts.jobs) as pool:

        def render(tape):
            return prior_clips.get(tape["key"]) or encode(tape, folder, cast, Path(tmp))

        for key, b, meta in pool.map(render, plan):
            digest = meta["sha256"]
            if digest not in offsets:
                offsets[digest] = [len(pack), len(b)]
                pack.extend(b)
            index[key] = offsets[digest]
            metadata[key] = meta
    dest.mkdir(parents=True, exist_ok=True)
    manifest = {
        "provider": "Vertex AI",
        "model": voice.MODEL,
        "voices": {k: v[0] for k, v in voice.VOICES.items()},
        "rate": RATE,
        "sha256": sha256(pack).hexdigest(),
        "clips": metadata,
    }
    with TemporaryDirectory(dir=dest) as tmp:
        stage = Path(tmp)
        (stage / "data.pack").write_bytes(pack)
        for name, obj in [("index", index), ("manifest", manifest)]:
            (stage / (name + ".json")).write_text(
                json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
            )
        for name in ["data.pack", "index.json", "manifest.json"]:
            (stage / name).replace(dest / name)
    print(
        len(index),
        "recordings",
        len(pack),
        "bytes",
        sum(row["samples"] for row in metadata.values()) / RATE,
        "seconds",
    )
    print(dict(Counter(m["group"] for m in metadata.values())))


if __name__ == "__main__":
    main()
