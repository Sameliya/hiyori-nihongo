"""Compare isolated nasal output with the word currently used to teach the mora."""
from pathlib import Path
from hashlib import sha256
from io import BytesIO
import json
import numpy as np
import soundfile as sf
from voice import render

out = Path("docs/evidence/mora")
out.mkdir(exist_ok=True, parents=True)
Path(".scratch/clips").mkdir(exist_ok=True, parents=True)
source = json.loads(Path("src/data/voice-kana.json").read_text(encoding="utf8"))
start, length = source["ほん"]
current = Path("public/voice/kana.pack").read_bytes()[start:start + length]
old = render(("ん", "ン"))[1]
report = {
    "speaker": "Open JTalk / Mei, see public/credits.txt",
    "procedure": "Span between first and last sample exceeding a given fraction of the absolute peak. Includes any within-word gaps, excludes leading and trailing padding. Not a human pronunciation rating."
}
for tag, data, label in [("former", old, "ン"), ("current", current, "ホン")]:
    x, sr = sf.read(BytesIO(data))
    peaks = np.abs(x) / np.max(np.abs(x))
    durations = {}
    for pc in [1, 3, 5, 10]:
        used = np.flatnonzero(peaks > pc / 100)
        durations[str(pc) + "%"] = round(1000 * (int(used[-1]) - int(used[0]) + 1) / sr, 2)
    report[tag] = {"text": label, "rate": sr, "fileMs": round(1000*len(x)/sr, 2),
                   "activeSpanMs":durations, "sha256":sha256(data).hexdigest()}
    (out / (tag + ".mp3")).write_bytes(data)
(out / "spans.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
print(report)
assert report["current"]["activeSpanMs"]["3%"] > 200
