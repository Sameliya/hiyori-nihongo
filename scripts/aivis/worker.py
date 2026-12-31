"""Serial HomeOps renderer for the closed, published Japanese inventory.

The renderer holds no credentials. The Mac's Python clients authenticate.
No learner input, audio device, arbitrary text option or cloud provider.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from argparse import ArgumentParser
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))
import aivis

WORK = ROOT / ".scratch/aivis"


def inventory():
    # The only plaintext transfer is a private pipe from the local script reader.
    source = subprocess.run(
        ["node", "--import", "tsx", "scripts/aivis/plan.mjs", "--pipe"],
        cwd=ROOT,
        capture_output=True,
        check=False,
    )
    if source.returncode:
        raise RuntimeError("plan")
    return json.loads(source.stdout)


def report(**row):
    print(json.dumps(dict(t=round(time.time(), 2), **row), separators=(",", ":")), flush=True)


def unit(part):
    return (part["id"], part["voice"], round(100 * part["speed"]))


def select(tapes, volumes, jobs=None):
    names = set(volumes.split(",")) if volumes else {t["volume"] for t in tapes}
    if not names or names.difference(t["volume"] for t in tapes):
        raise ValueError("invalid volume")
    chosen = [
        t
        for t in tapes
        if t["volume"] in names and (not jobs or any(p["id"] in jobs for p in t["parts"]))
    ]
    if not chosen:
        raise ValueError("nothing selected")
    return chosen


def priority(tape):
    """Expose pronunciation and timing problems early without parallel inference."""
    if tape["kind"] in ("accent", "kana"):
        return 0
    if tape["volume"].startswith("course"):
        return 1
    if tape["volume"] == "exam":
        return 2
    if tape["volume"] == "journey":
        return 3
    if tape["volume"] == "edition":
        return 4
    return 5 if tape["kind"] == "slow" else 6


def committed(db):
    # One metadata query allows an interrupted production run to resume without
    # transferring gigabytes of old PCM back to this Mac. Recompute every key.
    # Mastering always verifies every source WAV, regardless of this fast path.
    result = defaultdict(list)
    rows = db.execute("""
        SELECT clip_id,c.voice,c.speed_x100,segment,c.cache_key
        FROM speech_clips c JOIN speech_cache s ON c.cache_key=s.cache_key
        WHERE c.voice=s.voice AND c.speed_x100=s.speed_x100 AND s.frames>0
        ORDER BY clip_id,c.voice,c.speed_x100,segment
    """)
    for code, voice, speed, index, key in rows:
        result[code, voice, speed].append((index, key))
    return result


def pending(tapes, models, previous):
    todo, already = [], Counter()
    for tape in sorted(tapes, key=priority):
        for part in tape["parts"]:
            keys, _ = aivis.recipe(part, models[part["voice"]])
            if previous.get(unit(part)) == list(enumerate(keys)):
                already[tape["volume"]] += 1
            else:
                todo.append((tape, part))
    return todo, already


def summary(tapes):
    return {
        "clips": len(tapes),
        "jobs": sum(len(t["parts"]) for t in tapes),
        "volumes": dict(Counter(t["volume"] for t in tapes)),
    }


def audit_cache(db, tapes, previous, models):
    # Only inspect this selection and version. Hash the original bytes on
    # PostgreSQL in short batches instead of streaming the whole WAV library
    # over the LAN. Do not hold an inference lock or an open transaction.
    wanted = {}
    missing = set()
    uses = 0
    for tape in tapes:
        for part in tape["parts"]:
            keys, _ = aivis.recipe(part, models[part["voice"]])
            uses += len(keys)
            for key in keys:
                wanted.setdefault(key, set()).add(unit(part))
    keys = list(wanted)
    size = 0
    for start in range(0, len(keys), 64):
        group = keys[start : start + 64]
        verified = set()
        for key, n in db.execute(
            """
            SELECT cache_key, octet_length(wav) FROM speech_cache
            WHERE cache_key = ANY(%s::text[])
              AND octet_length(wav) >= 44 + 2 * frames
              AND audio_sha256 = encode(pg_catalog.sha256(wav), 'hex')
        """,
            (group,),
        ):
            verified.add(key)
            size += n
        missing.update(set(group) - verified)
    for key in missing:
        for item in wanted[key]:
            previous.pop(item, None)
    report(
        sentenceUses=uses,
        distinctSentences=len(keys),
        verifiedSentences=len(keys) - len(missing),
        invalidOrMissing=len(missing),
        verifiedBytes=size,
    )


def run(tapes, apply=False, recheck=False, stage=None):
    db = aivis.connect()
    models = aivis.versions()
    links = committed(db)
    if recheck:
        audit_cache(db, tapes, links, models)
    todo, previous = pending(tapes, models, links)
    missing = {t["key"] for t, _ in todo}
    ready = [t for t in tapes if t["key"] not in missing]
    report(
        remainingJobs=len(todo),
        readyClips=len(ready),
        readyByVolume=dict(Counter(t["volume"] for t in ready)),
        readyCourseClips=sum(t["volume"].startswith("course") for t in ready),
        remainingClips=len(missing),
        pid=os.getpid(),
        plan=summary(tapes),
        reused=dict(previous),
        models=models,
        apply=apply,
    )
    if not apply:
        db.close()
        return int(recheck and bool(todo))
    failed = 0
    consecutive = 0
    last_health = time.monotonic()
    for i, (tape, part) in enumerate(todo, 1):
        if (WORK / "pause").exists():
            report(paused=True, i=i)
            return 25
        start = time.monotonic()
        success = False
        tag = {
            "i": i,
            "id": part["id"],
            "voice": part["voice"],
            "speed": part["speed"],
            "volume": tape["volume"],
            "kind": tape["kind"],
            "day": tape["day"],
        }
        for attempt in range(6):
            try:
                if db is None or db.closed:
                    db = aivis.connect()
                if attempt or time.monotonic() - last_health >= 300:
                    if aivis.versions() != models:
                        report(changed=True, **tag)
                        return 27
                    last_health = time.monotonic()
                captured = {} if stage else None
                wav, cached = aivis.render(db, dict(part, model=models[part["voice"]]), captured)
                duration = len(aivis.pcm(wav)) / (aivis.RATE * 2)
                report(
                    **tag,
                    sec=round(duration, 4),
                    elapsed=round(time.monotonic() - start, 3),
                    hit=cached,
                    sha=sha256(wav).hexdigest(),
                )
                success = True
                break
            except Exception as error:
                # Do not dump exceptions, text, URI, SQL, keys or request objects.
                code = error.code if isinstance(error, HTTPError) else None
                report(**tag, attempt=attempt, error=type(error).__name__, code=code)
                if db is not None:
                    db.close()
                    db = None
                if code in (401, 403):
                    return 28
                if code in (400, 422) or isinstance(error, ValueError):
                    break
                if attempt < 5:
                    time.sleep(2 ** (attempt + 1))
        if success:
            if stage:
                stage(tape, part, models, captured)
            consecutive = 0
        else:
            failed += 1
            consecutive += 1
            report(**tag, failed=True)
            if consecutive >= 4:
                return 29
    if db:
        db.close()
    report(done=len(todo) - failed, failures=failed)
    return int(failed > 0)


def main(stage=None):
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--volume", help="Comma separated inventory volumes")
    parser.add_argument("--id", action="append", help="Select a published clip ID")
    parser.add_argument("--apply", action="store_true", help="Synthesize missing audio in the LAN")
    parser.add_argument("--recheck", action="store_true", help="Read and verify existing WAVs too")
    args = parser.parse_args()
    try:
        return run(select(inventory(), args.volume, args.id), args.apply, args.recheck, stage)
    except Exception as error:
        report(stopped=type(error).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())
