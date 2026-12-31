"""Optional local transcription screen. Never play audio or retain transcripts.

Use an existing whisper.cpp Japanese-capable model. Scores flag candidates for
human review, they are not pitch measurements or certification of pronunciation.
"""

import io
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from argparse import ArgumentParser
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

import fugashi
import numpy as np
import soundfile as sf
from rapidfuzz.distance import Levenshtein
from scipy.signal import resample_poly

sys.path.insert(0, str(Path(__file__).resolve().parent))
from master import (
    WORK,
    aivis,
    cached_pair,
    committed,
    encode,
    inventory,
    recipe,
    report,
    select,
    signature,
    source_index,
)

tagger = fugashi.Tagger()
letters = re.compile(r"[^一-龯々ぁ-ゖァ-ヺー0-9a-zA-Z]")
syllables = str.maketrans({n: n + 96 for n in range(0x3041, 0x3097)})


def numeric_form(text):
    # 6時, ６時 and 六時 are equivalent. Preserve leading zeroes in codes.
    digits = "〇一二三四五六七八九"

    def numeral(match):
        raw = match[0]
        if len(raw) > 4 or raw.startswith("0"):
            return "".join(digits[int(n)] for n in raw)
        out = ""
        for i, ch in enumerate(raw):
            unit = len(raw) - i - 1
            if ch == "0":
                continue
            if ch != "1" or not unit:
                out += digits[int(ch)]
            out += ("", "十", "百", "千")[unit]
        return out

    return re.sub("[0-9]+", numeral, unicodedata.normalize("NFKC", text))


def clean(text):
    return letters.sub("", numeric_form(text)).translate(syllables)


def kana(text):
    return clean("".join(t.feature.pron or t.surface for t in tagger(numeric_form(text))))


def score(tape, response):
    written = "".join(p["text"] for p in tape["parts"])
    spoken = "".join(p.get("spoken", p["text"]) for p in tape["parts"])
    rates = []
    for compare in (clean, kana):
        observed = compare(response)
        for ref in [written, spoken]:
            expected = compare(ref)
            if expected:
                rates.append(Levenshtein.normalized_distance(expected, observed))
    best = min(rates)
    # Preserve numbers, negation and counters as a review priority. Different
    # transcriptions of the same numeral are possible, so do not auto-rewrite.
    normalized = numeric_form(response)
    digits = re.compile("[〇一二三四五六七八九十百千]+[時分秒本枚冊回人件個円月日]")
    negative = re.compile("ません|ない|なかった|ずに|なくて|なければ")
    expected_digits = digits.findall(numeric_form(written))
    risk = best > 0 and (
        (expected_digits and expected_digits != digits.findall(normalized))
        or bool(negative.search(written)) != bool(negative.search(normalized))
    )
    return {
        "distance": round(best, 4),
        "chars": len(clean(written)),
        "empty": not clean(response),
        "review": bool(risk or best > 0.18),
        "checkNumberOrNegative": bool(risk),
    }


def sources(tapes, directory):
    if directory:
        for name in sorted({t["volume"] for t in tapes}):
            root = Path(directory) / name
            pos = json.loads((root / "index.json").read_bytes())
            data = json.loads((root / "manifest.json").read_bytes())["clips"]
            pack = root / "data.pack"
            for t in tapes:
                if t["volume"] != name:
                    continue
                k = t["key"]
                yield t, data[k], (pack, pos[k])
    else:
        with aivis.connect() as db:
            models = {v: aivis.previous_model(db, v) for v in aivis.VOICES}
            ready, hashes = committed(db), source_index(db)
        for t in tapes:
            rec = recipe(t, models, ready, hashes)
            if rec and (pair := cached_pair(rec[0])):
                yield t, pair[0], rec[0]


def get_clip(source, expected):
    if isinstance(source, str):
        data = cached_pair(source)[1]
    else:
        path, (at, size) = source
        with path.open("rb") as stream:
            stream.seek(at)
            data = stream.read(size)
    if signature(data) != expected:
        raise ValueError("changed clip")
    x, sr = sf.read(io.BytesIO(data), dtype="float32")
    if sr != 24000:
        raise ValueError("sample rate")
    y = resample_poly(x, 2, 3)
    return np.pad(y, (2400, 5600))


def recognize(items, model, context, threads, beam):
    with TemporaryDirectory(dir=WORK) as root:
        files = []
        for i, (_, info, source, _) in enumerate(items):
            path = Path(root) / f"{i}.wav"
            sf.write(path, get_clip(source, info["sha256"]), 16000, subtype="PCM_16")
            files.append(str(path))
        command = [
            "whisper-cli",
            "-m",
            str(model),
            "-l",
            "ja",
            "-t",
            str(threads),
            "-bs",
            str(beam),
            "-nf",
            "-np",
            "-mc",
            "0",
            "-ac",
            str(context),
            "-otxt",
            *files,
        ]
        # Only transient recognition files inside the mode-0700 directory.
        result = subprocess.run(
            command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL,
            timeout=900,
            check=False,
        )
        if result.returncode:
            raise RuntimeError("recognizer")
        # A recognizer can stop between two bytes of a Japanese character.
        # Only its transient output gets a replacement marker. Never repair
        # the manuscript or count an unreadable result as a match.
        return [Path(file + ".txt").read_text(encoding="utf8", errors="replace") for file in files]


def main():
    os.umask(0o077)
    cli = ArgumentParser(description=__doc__)
    cli.add_argument(
        "--model", type=Path, default=Path.home() / ".cache/whisper.cpp/ggml-large-v3-turbo-q5_0.bin"
    )
    cli.add_argument(
        "--source", help="Published pack directory. Otherwise use the local mastering cache."
    )
    cli.add_argument("--volume")
    cli.add_argument("--kind")
    cli.add_argument("--id", action="append")
    cli.add_argument("--limit", type=int)
    cli.add_argument("--min-chars", type=int, default=5)
    cli.add_argument("--threads", type=int, default=3)
    cli.add_argument("--beam", type=int, default=3)
    cli.add_argument("--full-context", action="store_true")
    cli.add_argument("--review-from", help="Only rescan flags from an earlier local run")
    args = cli.parse_args()
    if not args.model.is_file():
        report(stopped="missing_local_model")
        return 2
    tag = signature(
        encode([args.model.name, args.model.stat().st_size, args.beam, args.full_context, "screen2"])
    )[:12]
    folder = WORK / "asr" / tag
    folder.mkdir(exist_ok=True, parents=True)
    tapes = select(inventory(), args.volume, args.id)
    chosen = []
    for t in tapes:
        if args.kind and t["kind"] not in args.kind.split(","):
            continue
        if len(clean("".join(p["text"] for p in t["parts"]))) < args.min_chars:
            continue
        chosen.append(t)
    batch = []
    result = Counter()
    for t, info, source in sources(chosen, args.source):
        if args.review_from:
            if not re.fullmatch("[a-f0-9]{12}", args.review_from):
                raise ValueError("run")
            prior = folder.parent / args.review_from / (info["sha256"] + ".json")
            if not prior.is_file() or not json.loads(prior.read_bytes())["review"]:
                continue
        dest = folder / (info["sha256"] + ".json")
        if dest.is_file():
            result["cached"] += 1
            continue
        seconds = info["samples"] / 24000
        context = (
            0
            if args.full_context
            else next((n for n in [250, 400, 650, 1000] if n > 50 * (seconds + 1.3)), 0)
        )
        batch.append((context, (t, info, source, dest)))
        if args.limit and len(batch) >= args.limit:
            break
    report(selected=len(batch), cached=result["cached"], label=tag)
    start = time.monotonic()
    for ctx in sorted({c for c, _ in batch}):
        group = [row for c, row in batch if c == ctx]
        for i in range(0, len(group), 16):
            chunk = group[i : i + 16]
            output = recognize(chunk, args.model, ctx, args.threads, args.beam)
            for (t, info, _, dest), response in zip(chunk, output, strict=True):
                if "\ufffd" in response:
                    row = score(t, "")
                    row["invalidTranscript"] = True
                    result["invalidTranscript"] += 1
                else:
                    row = score(t, response)
                record = dict(
                    sha=info["sha256"],
                    key=signature(t["key"].encode()),
                    volume=t["volume"],
                    kind=t["kind"],
                    day=t["day"],
                    ctx=ctx,
                    **row,
                )
                tmp = dest.with_suffix(".tmp")
                tmp.write_bytes(encode(record))
                tmp.replace(dest)
                result["processed"] += 1
                result["review"] += int(row["review"])
                result["empty"] += int(row["empty"])
                result["exact"] += int(row["distance"] == 0)
            report(**result, elapsed=round(time.monotonic() - start))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        report(stopped=type(e).__name__)
        sys.exit(1)
