"""Pitch-only controls for the five isolated, three-mora listening contrasts.

The short vowels are aligned on these two Vertex AI takes after trimming.
Keep consonants, timing and voice identical within each minimal pair/set.
Do not apply this classroom emphasis to words in narrative or exam speech.
python3 scripts/vertex_accent.py [path/to/vertex-voice] verifies *encoded* files.
"""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import numpy as np
import parselmouth as pm
from parselmouth.praat import call

shapes = {"雨が": "HLL", "飴が": "LHH", "箸が": "HLL", "橋が": "LHL", "端が": "LHH"}
sources = {
    "あめが": (
        "5036fbe984e94127cc636009020c1a722a5394d61e29aecfb785281b9c4bcca2",
        (0.169, 0.409, 0.681),
    ),
    "はしが": (
        "855c80d82f93329ebe3e0300a704c097da1e9167a1bb068b4c8bbaca5c3fea8b",
        (0.191, 0.555, 0.833),
    ),
}


def family(text):
    return "あめが" if text[0] in ("雨", "飴") else "はしが"


def contrast(word, x, raw, rate):
    expected, centres = sources[family(word)]
    if sha256(raw).hexdigest() != expected:
        raise ValueError("Realign the three vowels for the new take of " + word)
    src = pm.Sound(x, sampling_frequency=rate)
    obj = call(src, "To Manipulation", 0.005, 105, 440)
    tier = call(obj, "Extract pitch tier")
    call(tier, "Remove points between", 0, src.duration)
    for i, (at, level) in enumerate(zip(centres, shapes[word])):
        hz = (245 if level == "H" else 174) - 4 * i
        for delta, step in [(-0.065, -1), (-0.01, 5), (0.056, -4)]:
            call(tier, "Add point", at + delta, hz + step)
    call(tier, "Add point", src.duration, hz - 13)
    call([tier, obj], "Replace pitch tier")
    y = call(obj, "Get resynthesis (overlap-add)").values[0]
    assert len(y) == len(x)
    return y * min(np.linalg.norm(x) / np.linalg.norm(y), 0.83 / np.max(np.abs(y)))


def measure(word, samples, rate):
    centres = sources[family(word)][1]
    pitch = pm.Sound(samples, sampling_frequency=rate).to_pitch(
        time_step=0.005, pitch_floor=105, pitch_ceiling=440
    )
    values = pitch.selected_array["frequency"]
    hz = []
    for at in centres:
        # The MP3 contains a 35 ms safety margin before the trimmed take.
        section = values[(np.abs(pitch.xs() - at - 0.035) < 0.048) & (values > 0)]
        assert len(section) >= 9, (word, at, len(section))
        hz.append(round(float(np.median(section)), 1))
    high = min(v for v, label in zip(hz, shapes[word]) if label == "H")
    low = max(v for v, label in zip(hz, shapes[word]) if label == "L")
    assert high / low > 1.22 and max(hz) < 295 and min(hz) > 135, (word, hz)
    return {"pattern": shapes[word], "medianHz": hz}


def check(directory):
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    table = json.loads((directory / "index.json").read_text(encoding="utf-8"))
    seen = set()
    durations = {}
    with (directory / "data.pack").open("rb") as src:
        for word in shapes:
            start, length = table[word]
            src.seek(start)
            audio = src.read(length)
            digest = sha256(audio).hexdigest()
            info = manifest["clips"][word]
            assert digest == info["sha256"] and digest not in seen
            seen.add(digest)
            # Read a regular file for gapless encoder delay compensation.
            from tempfile import TemporaryDirectory

            with TemporaryDirectory() as tmp:
                file = Path(tmp) / "word.mp3"
                file.write_bytes(audio)
                pcm = subprocess.check_output(
                    [
                        "ffmpeg",
                        "-nostdin",
                        "-v",
                        "error",
                        "-i",
                        str(file),
                        "-ac",
                        "1",
                        "-ar",
                        "24000",
                        "-f",
                        "f32le",
                        "-",
                    ]
                )
            samples = np.frombuffer(pcm, dtype="<f4")
            proof = measure(word, samples, 24000)
            assert (
                info["samples"]
                == len(samples)
                == durations.setdefault(family(word), len(samples))
            )
            assert info["accent"]["pattern"] == proof["pattern"]
            assert np.allclose(proof["medianHz"], info["accent"]["medianHz"], atol=1.0)
            print(word, proof["pattern"], proof["medianHz"], "Hz")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "directory", nargs="?", type=Path, default=Path("public/vertex-voice")
    )
    check(cli.parse_args().directory)
