"""Publish verified, levelled MP3 ranges from the HomeOps sentence cache.

No synthesis calls. A partial pass touches only the ignored working directory.
A publication is assembled under a fresh directory before it is made visible.
"""

from __future__ import annotations

import io
import json
import os
import re
import subprocess
import sys
import time
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pitch import measure, shape
from worker import WORK, aivis, committed, inventory, report, select, unit

RATE = 24_000
MS = RATE // 1000
FILTER = butter(2, 55, btype="highpass", fs=RATE, output="sos")
STAMP = "aivis-1"
LEXICON = {"word", "example", "gloss", "teaching", "examples", "typecase", "kanji", "onyomi"}
CACHE = WORK / "master"
SHORT = re.compile("[ぁ-ゖ][ゃゅょ]?")


def signature(data):
    return sha256(data).hexdigest()


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def silence(ms):
    return np.zeros(MS * ms, dtype=np.float64)


def active_level(x):
    hop = 5 * MS
    frames = x[: len(x) // hop * hop].reshape(-1, hop)
    check(len(frames) >= 10, "too_short")
    energy = np.sqrt(np.mean(frames * frames, axis=1))
    reference = np.percentile(energy, 94)
    active = np.flatnonzero(energy >= max(0.00032, reference * 0.012))
    check(len(active) >= 10 and reference > 0.002, "silent")
    rms = np.sqrt(np.mean(energy[energy >= reference * 0.10] ** 2))
    return int(active[0]) * hop, (int(active[-1]) + 1) * hop, float(rms)


def prepare(pcm, accent=None):
    # Do not compress the ends of short vowels or sibilants. Keep release
    # margins on every segment. The boundary pause is added only once.
    raw = np.frombuffer(pcm, dtype="<i2").astype(np.float64) / 32768
    x = sosfilt(FILTER, resample_poly(raw, 80, 147))
    start, end, _ = active_level(x)
    if accent:
        y = shape(accent, pcm, x)
    else:
        y = x[max(0, start - 50 * MS) : end + 90 * MS].copy()
    check(len(y) > 90 * MS and np.isfinite(y).all(), "bad_pcm")
    _, _, rms = active_level(y)
    y *= min(10 ** (-20.5 / 20) / rms, 0.82 / np.max(np.abs(y)), 6)
    ramp = np.sin(np.linspace(0, np.pi / 2, MS * 6)) ** 2
    y[: len(ramp)] *= ramp
    y[-len(ramp) :] *= ramp[::-1]
    return y


def mp3(x, kind, path):
    # Keep the Xing header for accurate seeking and gapless decoding. Use
    # higher quality for short prompts that are re-encoded on the exam clock.
    if kind in ("exam", "trial", "duty", "weekly", "edition"):
        quality = ["-q:a", "2"] if len(x) <= 2 * RATE else ["-b:a", "48k"]
    elif kind in LEXICON:
        # Variable bitrate saves the most space on isolated words. At similar
        # sizes it retained consonant detail better than a fixed low rate.
        quality = ["-q:a", "6"]
    else:
        quality = ["-q:a", "4"] if len(x) <= 2 * RATE else ["-b:a", "40k"]
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostdin",
            "-xerror",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "f32le",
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
            "-codec:a",
            "libmp3lame",
            *quality,
            "-write_xing",
            "1",
            "-ar",
            str(RATE),
            "-f",
            "mp3",
            str(path),
        ],
        input=x.astype("<f4").tobytes(),
        capture_output=True,
        check=False,
    )
    check(proc.returncode == 0, "encoder")
    return path.read_bytes()


def inspect(data, frames, tape):
    check(len(data) > 200 and data[0] == 255, "mp3_header")
    y, rate = sf.read(io.BytesIO(data), dtype="float64")
    check(y.ndim == 1 and rate == RATE and len(y) == frames, "decode_length")
    check(np.isfinite(y).all(), "invalid_samples")
    peak = np.max(np.abs(y))
    check(0.025 < peak < 0.999, "peak")
    first, last, rms = active_level(y)
    check(first >= MS * 12 and frames - last >= MS * 15, "edge")
    check(0.008 <= rms <= 0.19, "gain")
    loud = np.flatnonzero(np.abs(y) > peak * 0.03)
    active = (int(loud[-1]) - int(loud[0]) + 1) / MS
    if tape["kind"] == "kana" and (SHORT.fullmatch(tape["key"]) or tape["key"] == "ほん"):
        check(active >= (250 if tape["key"] == "ほん" else 135), "short_kana")
    stats = {
        "peak": round(float(20 * np.log10(peak)), 2),
        "level": round(float(20 * np.log10(rms)), 2),
        "active": round(active),
        "lead": first // MS,
        "tail": (frames - last) // MS,
    }
    if tape["kind"] == "accent":
        stats["accent"] = measure(tape["key"], y)
    return stats


def source_index(db):
    return {k: digest for k, digest in db.execute("SELECT cache_key,audio_sha256 FROM speech_cache")}


def recipe(tape, models, ready, hashes):
    ids, recipe = [], []
    for p in tape["parts"]:
        keys, _ = aivis.recipe(p, models[p["voice"]])
        if ready.get(unit(p)) != list(enumerate(keys)) or any(k not in hashes for k in keys):
            return None
        ids.append(keys)
        recipe.append(signature(encode([[k, hashes[k]] for k in keys])))
    preset = STAMP + "-lexicon6" if tape["kind"] in LEXICON else STAMP
    version = signature(encode([preset, tape, recipe]))
    return version, ids, recipe


def render(tape, recipe, db, tmp, captured=None):
    _version, list_of_keys, hashes = recipe
    kind = tape["kind"]
    sequence = [silence(120 if kind == "trial" else 35)]
    cuts = []
    for part, keys, source in zip(tape["parts"], list_of_keys, hashes, strict=True):
        waves = aivis.load_passage(db, keys) if captured is None else {k: captured[k][0] for k in keys}
        check(set(waves) == set(keys), "checksum")
        pieces = []
        spoken = part.get("spoken", part["text"])
        lines = list(aivis.split(spoken))
        check(len(lines) == len(keys), "sentence_count")
        for index, key in enumerate(keys):
            if index:
                # Keep a shorter boundary for a clause of a long sentence.
                pieces.append(silence(145 if re.search("[。！？][」』]*$", lines[index - 1]) else 35))
            pieces.append(prepare(waves[key], tape["key"] if kind == "accent" else None))
        segment = np.concatenate(pieces)
        sequence += [segment, silence(part["pause"])]
        cuts.append(
            {
                "speaker": part["role"],
                "voice": part["voice"],
                "speed": part["speed"],
                "samples": len(segment),
                "pause": part["pause"],
                "sentences": len(keys),
                "script": signature((part["text"] + "\n" + spoken).encode()),
                "source": source,
            }
        )
    sequence.append(silence(25 if kind == "trial" else 65))
    x = np.concatenate(sequence)
    # Give libmp3lame enough samples for a final granule without borrowing
    # samples from the last phoneme. The padding is below four milliseconds.
    remain = len(x) % 576
    if 0 < remain < 96:
        x = np.pad(x, (0, 96 - remain))
    data = mp3(x, kind, tmp / "take.mp3")
    stats = inspect(data, len(x), tape)
    info = {"sha256": signature(data), "samples": len(x), "parts": cuts, **stats}
    return info, data


def file_for(version):
    return CACHE / version[:2] / version


def cached_pair(version):
    base = file_for(version)
    try:
        record = json.loads(base.with_suffix(".json").read_bytes())
        data = base.with_suffix(".mp3").read_bytes()
        if (
            record["version"] == version
            and signature(data) == record["info"]["sha256"]
            and signature(encode(record["info"])) == record["check"]
        ):
            return record["info"], data
    except (OSError, KeyError, ValueError, TypeError):
        pass
    return None


def remember(version, info, data):
    base = file_for(version)
    base.parent.mkdir(parents=True, exist_ok=True)
    meta = encode({"version": version, "info": info, "check": signature(encode(info))})
    for ext, buf in [(".mp3", data), (".json", meta)]:
        temp = base.with_suffix("." + str(os.getpid()) + ".tmp")
        temp.write_bytes(buf)
        temp.replace(base.with_suffix(ext))


def publish(tapes, recipes, models, out, recheck):
    dest = Path(out)
    check(not dest.exists(), "destination_exists")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".speech-", dir=dest.parent) as stage:
        root = Path(stage)
        for name in sorted({t["volume"] for t in tapes}):
            volume = root / name
            volume.mkdir()
            offsets, meta, shared = {}, {}, {}
            pack = sha256()
            with (volume / "data.pack").open("xb") as file:
                for t in tapes:
                    if t["volume"] != name:
                        continue
                    info, buf = cached_pair(recipes[t["key"]][0])
                    if recheck:
                        for k, actual in inspect(buf, info["samples"], t).items():
                            check(actual == info[k], "audit_mismatch")
                    digest = info["sha256"]
                    if digest not in shared:
                        shared[digest] = [file.tell(), len(buf)]
                        file.write(buf)
                        pack.update(buf)
                    offsets[t["key"]] = shared[digest]
                    meta[t["key"]] = {"day": t["day"], "group": t["kind"], **info}
                size = file.tell()
                check(0 < size < 95 * 1024**2, "volume_too_large")
            manifest = {
                "provider": "AivisSpeech",
                "model": "aivis-ja",
                "voices": models,
                "master": STAMP,
                "rate": RATE,
                "sha256": pack.hexdigest(),
                "clips": meta,
            }
            (volume / "index.json").write_bytes(encode(offsets) + b"\n")
            (volume / "manifest.json").write_bytes(encode(manifest) + b"\n")
            report(volume=name, clips=len(meta), unique=len(shared), size=size, sha=pack.hexdigest())
        # publish the directory only after all selected volumes pass
        root.rename(dest)


def run(args):
    tapes = select(inventory(), args.volume, args.id)
    if args.kind:
        tapes = [t for t in tapes if t["kind"] in set(args.kind.split(","))]
    check(tapes, "selection")
    if args.out and (args.kind or args.id or args.partial):
        raise ValueError("incomplete_selection")
    ok = fail = old = 0
    missing = Counter()
    start = time.monotonic()
    CACHE.mkdir(parents=True, exist_ok=True)
    with aivis.connect() as db, TemporaryDirectory(dir=WORK) as stage:
        models = {v: aivis.previous_model(db, v) for v in aivis.VOICES}
        ready, hashes = committed(db), source_index(db)
        recipes = {}
        for t in tapes:
            recipe_data = recipe(t, models, ready, hashes)
            if recipe_data is None:
                missing[t["volume"]] += 1
                continue
            recipes[t["key"]] = recipe_data
        report(total=len(tapes), ready=len(recipes), missing=dict(missing))
        if missing and not args.partial:
            return 2
        for i, tape in enumerate(tapes, 1):
            rec = recipes.get(tape["key"])
            if not rec:
                continue
            if not args.rebuild and cached_pair(rec[0]):
                old += 1
                continue
            try:
                info, data = render(tape, rec, db, Path(stage))
                remember(rec[0], info, data)
                ok += 1
                if ok % 50 == 0:
                    report(
                        i=i,
                        volume=tape["volume"],
                        rendered=ok,
                        reused=old,
                        errors=fail,
                        elapsed=round(time.monotonic() - start),
                    )
            except (ValueError, RuntimeError, OSError) as exc:
                fail += 1
                reason = (
                    str(exc)
                    if type(exc) is ValueError and re.fullmatch("[a-z_]+", str(exc))
                    else type(exc).__name__
                )
                report(i=i, volume=tape["volume"], id=signature(tape["key"].encode()), error=reason)
                if fail >= 15:
                    return 3
    if args.out and not fail:
        publish(tapes, recipes, models, args.out, args.recheck)
    report(
        rendered=ok,
        reused=old,
        missing=sum(missing.values()),
        errors=fail,
        elapsed=round(time.monotonic() - start),
    )
    return int(fail > 0)


def main():
    os.umask(0o077)
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("--volume")
    cli.add_argument("--id", action="append")
    cli.add_argument("--kind")
    cli.add_argument(
        "--partial", action="store_true", help="Stage completed recordings during inference"
    )
    cli.add_argument("--rebuild", action="store_true", help="Read and verify WAVs again before encoding")
    cli.add_argument(
        "--recheck", action="store_true", help="Repeat full MP3 decoding during publication"
    )
    cli.add_argument("--out", help="Write complete packs under a new directory")
    try:
        return run(cli.parse_args())
    except Exception as exc:
        report(stopped=type(exc).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())
