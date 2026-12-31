"""Read-only, local inspection of the actual compressed recordings.

This has no dependency on the synthesis server or a sound device. The regular
Node distribution audit separately links all delivered byte ranges to these
files. Use --screen and --review with the run IDs printed by asr.py.
"""

import json
import os
import statistics
import sys
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from master import RATE, WORK, check, inspect, inventory, report, select, signature
from worker import unit


def screen(run, sha):
    if not run:
        return None
    if len(run) != 12 or any(c not in "0123456789abcdef" for c in run):
        raise ValueError("invalid_run")
    path = WORK / "asr" / run / (sha + ".json")
    if not path.exists():
        return None
    row = json.loads(path.read_bytes())
    check(row["sha"] == sha, "screen_key")
    return row


def collect(args):
    tapes = select(inventory(), args.volume)
    stats, cast, tags = Counter(), Counter(), Counter()
    models = None
    measured = {}
    flags = []
    levels, peaks, rate_changes = [], [], []
    contrasts = {}
    rows = {}
    unique = set()
    for name in sorted({t["volume"] for t in tapes}):
        root = args.source / name
        offsets = json.loads((root / "index.json").read_bytes())
        info = json.loads((root / "manifest.json").read_bytes())
        check(
            info["provider"] == "AivisSpeech" and info["model"] == "aivis-ja" and info["rate"] == RATE,
            "provider",
        )
        if models is None:
            models = info["voices"]
        check(models == info["voices"], "mixed_models")
        refs = info["clips"]
        named = [t for t in tapes if t["volume"] == name]
        check(set(offsets) == set(refs) == {t["key"] for t in named}, "different_keys")
        path = root / "data.pack"
        with path.open("rb") as src:
            digest = sha256()
            while chunk := src.read(1024 * 1024):
                digest.update(chunk)
            check(digest.hexdigest() == info["sha256"], "source_digest")
            for t in named:
                key = t["key"]
                at, size = offsets[key]
                r = refs[key]
                src.seek(at)
                data = src.read(size)
                check(len(data) == size and signature(data) == r["sha256"], "range")
                unique.add(r["sha256"])
                metrics = inspect(data, r["samples"], t)
                for metric, value in metrics.items():
                    check(value == r[metric], "metric")
                if "accent" in metrics:
                    contrasts[key] = metrics["accent"]
                levels.append(metrics["level"])
                peaks.append(metrics["peak"])
                stats["samples"] += r["samples"]
                stats["parts"] += len(r["parts"])
                stats["clips"] += 1
                for p, log in zip(t["parts"], r["parts"], strict=True):
                    check(
                        p["role"] == log["speaker"]
                        and p["voice"] == log["voice"]
                        and p["speed"] == log["speed"]
                        and p["pause"] == log["pause"],
                        "cast",
                    )
                    check(
                        signature((p["text"] + "\n" + p.get("spoken", p["text"])).encode())
                        == log["script"],
                        "stale_text",
                    )
                    cast[p["voice"]] += 1
                    stats["segments"] += log["sentences"]
                if len(t["parts"]) == 1:
                    measured[unit(t["parts"][0])] = (r["samples"], r["sha256"])
                transcript = screen(args.screen, r["sha256"])
                if transcript:
                    tags["examined"] += 1
                    follow = screen(args.review, r["sha256"]) if transcript["review"] else None
                    if follow:
                        tags["secondPass"] += 1
                        if follow["distance"] <= transcript["distance"]:
                            transcript = follow
                    if transcript["empty"]:
                        tags["empty"] += 1
                    if transcript["review"]:
                        tags["flagged"] += 1
                        flags.append(
                            {
                                "reason": "transcription",
                                "key": signature(key.encode()),
                                "sha": r["sha256"],
                                "day": t["day"],
                                "kind": t["kind"],
                                "distance": transcript["distance"],
                                "checkNumberOrNegative": transcript["checkNumberOrNegative"],
                            }
                        )
        rows[name] = {"clips": len(named), "bytes": path.stat().st_size, "sha256": info["sha256"]}
    for (code, voice, speed), (frames, sha) in measured.items():
        if speed != 80:
            continue
        normal = measured.get((code, voice, 100))
        if not normal:
            check(bool(args.volume), "missing_normal")
            continue
        check(sha != normal[1], "duplicate_speed")
        ratio = frames / normal[0]
        rate_changes.append(ratio)
        if not 1 < ratio < 1.85:
            flags.append(
                {"reason": "duration", "key": code, "voice": voice, "sha": sha, "ratio": round(ratio, 3)}
            )
    stats["uniqueMp3s"] = len(unique)
    stats["seconds"] = round(stats.pop("samples") / RATE, 3)
    stats["bytes"] = sum(v["bytes"] for v in rows.values())
    if rate_changes:
        stats["slowPairs"] = len(rate_changes)
        stats["medianRelativeDuration"] = round(statistics.median(rate_changes), 4)
        stats["inspectDuration"] = sum(1 for row in flags if row["reason"] == "duration")
    return {
        "totals": dict(stats),
        "voices": dict(cast),
        "models": models,
        "volumes": rows,
        "accent": contrasts,
        "maxPeakDbfs": max(peaks),
        "medianActiveDbfs": statistics.median(levels),
        "transcription": dict(tags),
        "reviewCandidates": flags,
    }


def main():
    os.umask(0o077)
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("--source", type=Path, default=Path("public/aivis-voice"))
    cli.add_argument("--volume")
    cli.add_argument("--screen")
    cli.add_argument("--review")
    cli.add_argument("--out", type=Path)
    args = cli.parse_args()
    result = collect(args)
    if args.out:
        with args.out.open("x", encoding="utf8") as file:
            json.dump(result, file, ensure_ascii=False, indent=2)
            file.write("\n")
    report(
        **{
            k: v
            for k, v in result.items()
            if k not in ("models", "volumes", "reviewCandidates", "accent")
        }
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report(stopped=type(exc).__name__)
        sys.exit(1)
