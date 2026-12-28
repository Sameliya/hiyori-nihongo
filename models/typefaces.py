"""Create offline CJK web-font subsets from SIL OFL Noto fonts, with the original notices."""

import json
import os
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

home = Path(__file__).resolve().parents[1]
fontdir = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("WINDIR", "C:/Windows") + "/Fonts")
target = home / "public/fonts"
target.mkdir(parents=True, exist_ok=True)
source = {
    c
    for f in (home / "src").rglob("*")
    if f.suffix in [".ts", ".tsx"]
    for c in f.read_text(encoding="utf-8-sig")
}
source.update("日和日语百日巡礼正月假名学习日本語の旅上一站下一站港町来信四季手帐")
body = source.copy()
for key in ["library", "glossary", "furigana"]:
    body.update((home / f"public/{key}.json").read_text(encoding="utf8"))
for a, b in [(32, 126), (0x3000, 0x30FF), (0xFF01, 0xFF9F)]:
    body.update(chr(x) for x in range(a, b + 1))
    source.update(chr(x) for x in range(a, b + 1))
for row in json.loads((home / "public/library.json").read_text(encoding="utf8"))["courses"]:
    source.update(row["title"])
    source.update(row["grammar"]["name"])
for name, output, corpus in [
    ("NotoSansSC-VF", "HiyoriSC", body),
    ("NotoSansJP-VF", "HiyoriJP", body),
    ("NotoSerifSC-VF", "HiyoriTitle", source),
]:
    original = fontdir / (name + ".ttf")
    font = TTFont(original, recalcTimestamp=False)
    assert "Open Font License" in font["name"].getDebugName(13)
    options = subset.Options()
    options.layout_features = ["kern", "liga", "locl", "ccmp", "tnum", "palt", "mark", "mkmk"]
    options.hinting = False
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.recalc_timestamp = False
    sub = subset.Subsetter(options=options)
    sub.populate(unicodes=sorted({ord(c) for c in corpus}))
    sub.subset(font)
    for rec in font["name"].names:
        if rec.nameID in [1, 3, 4, 6, 16, 25]:
            label = output if rec.nameID != 3 else "Hiyori:" + output + ":1"
            rec.string = label.encode(rec.getEncoding())
    font.flavor = "woff2"
    dest = target / (output + ".woff2")
    font.save(dest)
    print(dest.name, len(font.getBestCmap()), dest.stat().st_size, flush=True)
