"""Offline build step: authorize only with gcloud and request only authored Japanese.
No playback, device inputs, model fallback, user profiles or secrets in assets.
"""

import argparse
from http.client import HTTPException
import base64
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parents[1]
MODEL = "gemini-2.5-flash-tts"
TAKES = range(16)
VOICES = {
    "rin": ("Puck", "A friendly young male student, clear and a little shy"),
    "tanaka": ("Charon", "A calm, warm male teacher in his forties"),
    "chiyo": ("Gacrux", "A gracious older woman welcoming a guest to her inn"),
    "young": ("Leda", "A bright young woman speaking gently to a friend"),
    "guide": ("Aoede", "An adult woman, calm and matter of fact"),
    "elder": ("Algenib", "An older man, down-to-earth and warm"),
    "clerk": ("Achird", "A young adult male clerk, lively and polite"),
    "reporter": ("Kore", "A precise adult female Japanese broadcast announcer"),
}


def plan(trials, exams=False, vocabulary=False):
    cmd = ["node", "--import", "tsx", "scripts/vertex-plan.ts"]
    if trials or exams:
        cmd.append("--trials")
    if exams:
        cmd.append("--exams")
    if vocabulary:
        cmd.append("--vocabulary")
    return json.loads(subprocess.check_output(cmd, cwd=ROOT))


def make(part, group, take=0):
    voice, tone = VOICES[part["role"]]
    body = part.get("spoken") or part["text"]
    if group in {"trial", "exam"}:
        style = "At a natural conversational pace for advanced Japanese listening comprehension"
    elif group in ["reading", "letter"]:
        style = "Slow, flowing phrasing, breathe at Japanese punctuation"
    else:
        style = "Slightly slow, clear Tokyo Japanese"
    prompt = f"{tone}. {style}. Read exactly once in Japanese, only this line: {body}"
    if group == "word":
        # Keep kanji in the direction so homophones get different pitch accents.
        accent = {
            "雨": "rain, Tokyo high-low",
            "飴": "candy, Tokyo low-high",
            "橋": "bridge, Tokyo low-high",
            "何時": "what time",
            "一日": "one whole day",
        }
        label = part["text"]
        note = " (" + accent[label] + ")" if label in accent else ""
        prompt = (
            f"Record a single Japanese dictionary headword, {label}{note}. "
            f"Natural Tokyo pitch, slightly slow, no additional words or repetition. "
            f"Read only this: {body}。"
        )
    if group == "accent":
        shape = {
            "雨が": "高低低",
            "飴が": "低高高",
            "箸が": "高低低",
            "橋が": "低高低",
            "端が": "低高高",
        }[part["text"]]
        prompt = f"日本語の発音教材を収録します。東京のアクセントで、{shape}の三拍を、ゆっくりはっきり一度だけ読んでください。読むのはこの一言だけです。\n{body}。"
    if take == 1:
        for original, reading in [
            ("博多駅", "はかた駅"),
            ("昨日は", "きのうは"),
            ("絵はがき", "絵葉書"),
            ("ではがき", "で葉書"),
            ("美術館へ", "びじゅつかんへ"),
            ("封筒", "ふうとう"),
            ("餃子", "ギョウザ"),
            ("切手も", "きっても"),
        ]:
            body = body.replace(original, reading)
        prompt = f"明瞭な標準語で、次の台詞だけを一度読み上げてください。余分な言葉は加えません：{body}"
    elif take == 2:
        for a, b in [
            ("博多駅", "ハカタえき"),
            ("絵はがき", "えはがき"),
            ("千代です", "ちよです"),
            ("刷る", "する"),
            ("版画", "はんが"),
            ("明日", "あした"),
            ("餃子", "ぎょうざ"),
        ]:
            body = body.replace(a, b)
        prompt = f"Read aloud in a clear, natural Japanese voice: {body}"
    elif take == 3:
        for a, b in [
            ("電車で博多駅へ", "電車で、はかたえきへ"),
            ("千代です", "ちよ、です"),
            ("餃子", "ぎょうざ"),
            ("一皿", "ひとさら"),
            ("執筆者", "しっぴつしゃ"),
            ("見学会", "けんがくかい"),
            ("何日くらい持てば", "なんにちくらい、もてば"),
            ("当たるよ", "あたるよ"),
            ("代わるよ", "かわるよ"),
            ("当番", "とうばん"),
            ("版画", "はんが"),
            ("製本", "せいほん"),
            ("表紙", "ひょうし"),
            ("刷った", "すった"),
            ("で刷る", "でする"),
            ("刷るのは", "するのは"),
        ]:
            body = body.replace(a, b)
        prompt = f"日本語の音声教材です。落ち着いた声で一度だけ、次の一節だけを読んでください：{body}"
    elif take == 4:
        updates = [
            ("屋台", "やたい"),
            ("博多駅へ", "はかたえきへ"),
            ("郵便局", "ゆうびんきょく"),
            ("かごは", "かごは、"),
            ("見学会", "けんがくかい"),
            ("記事には", "記事には、"),
            ("愚痴", "ぐち"),
            ("便り", "たより"),
            ("日持ち", "ひもち"),
            ("丘の畑", "おかの畑"),
            ("館でやった", "かんで、やった"),
            ("紙をすけば", "かみを、すけば"),
            ("顔を背け", "かおをそむけ"),
            ("たった一語", "たったいちご"),
            ("戯曲", "ぎきょく"),
            ("接続詞", "せつぞくし"),
            ("省く", "はぶく"),
            ("索引", "さくいん"),
            ("随筆集", "ずいひつしゅう"),
            ("見出し", "みだし"),
            ("お出かけの間に", "お出かけのあいだに"),
            ("刷り", "すり"),
            ("額に入れて", "がくに入れて"),
        ]
        for k, v in updates:
            body = body.replace(k, v)
        prompt = f"{tone}. Speak in standard Japanese. Read verbatim once, including all introductory words, without paraphrasing: {body}"
    elif take == 5:
        for a, b in [
            ("屋台で", "やたいで、"),
            ("夜九時", "よるくじ"),
            ("かごは", "カゴは、"),
            ("日持ち", "ひもち"),
            ("ですがねえ", "ですがねぇ"),
            ("丘の畑", "おかの、はたけ"),
            ("台所の隣", "だいどころのとなり"),
            ("ごばん。", "五番。"),
            ("索引", "さくいん"),
            ("随筆集", "ずいひつしゅう"),
            ("一字", "いちじ"),
            ("刷り直す", "すりなおす"),
            ("刷り増し", "すりまし"),
            ("芝を敷こう", "しばを、しこう"),
            ("便り", "たより"),
        ]:
            body = body.replace(a, b)
        prompt = f"日本語の教材の収録です。聞き取りやすい速さで、次のせりふだけを正確に一度読んでください。\n{body}"
    elif take == 6:
        for a, b in [
            ("索引", "サクイン"),
            ("随筆集", "ずいひつしゅう"),
            ("刷り増しましょう", "すり増しましょう"),
            ("使う気になれませんでした", "使う気に、なれませんでした"),
        ]:
            body = body.replace(a, b)
        prompt = f"{tone}. Articulate every mora clearly in natural Japanese. Read only this sentence, exactly as written: {body}"
    elif take == 7:
        for a, b in [
            ("索引", "さく・いん"),
            ("随筆集", "ずいひつしゅう"),
            ("刷り増しましょう", "すり、ましましょう"),
        ]:
            body = body.replace(a, b)
        prompt = f"次の一節を、聞き取りやすい日本語で、はっきりと一回だけ朗読してください。\n{body}"
    elif take == 8:
        for a, b in [
            ("確認を怠ったのは私", "確認をおこたったのは、わたし"),
            ("撮影地点", "さつえいちてん"),
            ("波打ち際に近づく", "なみうちぎわに、ちかづく"),
            ("決め手", "きめて"),
            ("いただいたまま", "いただいた、まま"),
            ("索引", "さくいん"),
            ("随筆集", "ずいひつしゅう"),
        ]:
            body = body.replace(a, b)
        guide = (
            " The keyword is the index of a book, pronounced sa-ku-in in Japanese."
            if "さくいん" in body
            else ""
        )
        prompt = f"{tone}.{guide} Read verbatim once with careful articulation in natural spoken Japanese. Speak the following text only:\n{body}"
    elif take == 9:
        for a, b in [
            ("聴解", "ちょうかい"),
            ("木陰", "こかげ"),
            ("今月号", "こんげつごう"),
            ("腕章", "わんしょう"),
            ("何枚かありますから", "なんまいか、ありますから"),
            ("お二組とも", "おふたくみとも"),
            ("練習試合", "れんしゅうじあい"),
            ("一度でも", "いちどでも"),
        ]:
            body = body.replace(a, b)
        prompt = f"{tone}. Read this line exactly once in clearly articulated conversational Japanese: {body}"
    elif take == 10:
        for a, b in [
            ("入口って", "いりぐちって"),
            ("この漁港", "この、ぎょこう"),
            ("ひさしを伸ばした", "ひさしを、のばした"),
            ("星空の解説", "星空のかいせつ"),
            ("かき足して", "かきたして"),
            ("入るんなら", "はいるんなら"),
            ("洗ってあってさ", "あらってあってさ"),
            ("欲しかったんだ", "ほしかったんだ"),
            ("いちばは", "市場は、"),
            ("持って帰るしかないか。", "持って帰るしかないか。　"),
        ]:
            body = body.replace(a, b)
        prompt = f"{tone}. Read this Japanese sentence as written, once, pronouncing the last syllable of each phrase: {body}"
    elif take == 11:
        for a, b in [
            ("折りたたみ椅子", "おりたたみいす"),
            ("折り畳み椅子", "おりたたみいす"),
            ("布の椅子", "ぬののいす"),
            ("いつもの木箱", "いつものきばこ、"),
            ("歩けるだろう", "あるけるだろう"),
            ("運転手", "うんてんしゅ"),
            ("地名が", "ちめいが"),
            ("網を繕う", "あみをつくろう"),
            ("二度", "にど"),
            ("気を利かせて", "気をきかせて"),
            ("始めたころ", "はじめたころ"),
            ("思わぬ", "おもわぬ"),
            ("苗屋さん", "なえやさん"),
            ("いつもは", "いつもは、"),
        ]:
            body = body.replace(a, b)
        prompt = (
            f"{tone}. Speak calmly, one line in Japanese exactly as written: {body}"
        )
    elif take == 12:
        for a, b in [
            ("道具の値段", "どうぐのねだん"),
            ("紙すきでどう", "かみすきで、どう"),
            ("指していたか", "さしていたか"),
            ("承ります", "うけたまわります"),
            ("新居に", "しんきょに"),
            ("工事が済めば", "工事がすめば"),
            ("そんなに違う", "そんなにちがう"),
            ("戯曲", "ぎきょく"),
            ("使えるかどうか", "使えるか、どうか"),
            ("難しいこと", "難しいこと。"),
            ("苗屋さん", "なえやさん"),
            ("畑に出す", "畑にだす"),
            ("くいの脇", "くいのわき"),
            ("回る時間", "回るじかん"),
            ("見えなくなったって", "みえなくなったって"),
        ]:
            body = body.replace(a, b)
        prompt = f"{tone}. Standard Japanese. Read exactly once in a natural, deliberate voice, without adding any words: {body}"
    elif take == 13:
        for a, b in [
            ("はがき", "ハガキ"),
            ("住所", "じゅうしょ"),
            ("図書館", "としょかん"),
            ("見覚えのある服", "みおぼえのある服"),
            ("始めたころ", "はじめたころ"),
            ("済めば", "すめば、"),
            ("漁港", "ぎょこう"),
            ("かき足して", "かきたして"),
        ]:
            body = body.replace(a, b)
        if group in {"word", "accent"}:
            prompt = f"自然な東京の発音で次の単語だけを一回読んでください。最後は伸ばしません。\n{part['text']}。"
        else:
            prompt = f"音読教材です。標準語で、次の一節だけを原文どおりに一度はっきりと発音してください。\n{body}"
    elif take == 14:
        if group == "word":
            prompt = f"日本語辞書の見出しの録音です。「{part['text']}」と一度だけ発音します。はっきりした標準語で読んでください。\n{body}。"
        elif group == "accent":
            label = part["text"]
            body = "あめが" if label in ("雨が", "飴が") else "はしが"
            prompt = f"次の三拍の発音を録音します。東京のアクセントで、母音を無声化せず、ていねいに一回だけ読んでください。\n{body}。"
        else:
            for a, b in [
                ("受付", "うけつけ"),
                ("この漁港", "この、ぎょこう"),
                ("講座", "こうざ"),
                ("索引", "さくいん"),
                ("かき足して", "描き足して"),
                ("住所", "じゅうしょ"),
                ("済めば", "すめば"),
            ]:
                body = body.replace(a, b)
            prompt = f"ニュース原稿の音読です。聞き取りやすい速さで一音ずつはっきり、文を繰り返さずこの一節だけを読みあげてください。\n{body}"
    elif take == 15:
        if group == "word":
            prompt = f"Read this Japanese word once. Natural pitch, brief duration, clear pronunciation: {part['text']}。"
        else:
            for a, b in [
                ("索引", "さく、いん"),
                ("随筆集", "ずいひつしゅう"),
                ("かき足してきました", "かきたして、きました"),
            ]:
                body = body.replace(a, b)
            prompt = f"{tone}. Standard Tokyo pronunciation, articulate every syllable. Read once in Japanese: {body}"
    req = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "languageCode": "ja-JP",
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}},
            },
        },
    }
    return (
        req,
        sha256(
            (MODEL + json.dumps(req, ensure_ascii=False, sort_keys=True)).encode()
        ).hexdigest()[:24],
    )


def read_cli(*args):
    return subprocess.check_output(
        ["gcloud", *args], text=True, stderr=subprocess.DEVNULL
    ).strip()


def authorize():
    project = os.getenv("GOOGLE_CLOUD_PROJECT") or read_cli(
        "config", "get-value", "project"
    )
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{4,62}", project):
        raise SystemExit("Choose a project using GOOGLE_CLOUD_PROJECT.")
    token = read_cli("auth", "print-access-token")
    return (
        f"https://aiplatform.googleapis.com/v1beta1/projects/{project}/locations/global/"
        f"publishers/google/models/{MODEL}:generateContent",
        {
            "Authorization": "Bearer " + token,
            "x-goog-user-project": project,
            "Content-Type": "application/json",
        },
    )


def request(service, req):
    url, headers = service
    for attempt in range(4):
        try:
            with urlopen(
                Request(
                    url,
                    data=json.dumps(req, ensure_ascii=False).encode(),
                    headers=headers,
                ),
                timeout=180,
            ) as reply:
                obj = json.load(reply)
            break
        except HTTPError as error:
            if error.code not in {429, 500, 503} or attempt == 3:
                raise RuntimeError("Vertex HTTP " + str(error.code)) from None
            time.sleep(3 * (2**attempt))
        except (URLError, HTTPException, TimeoutError):
            raise RuntimeError("Vertex connection unavailable") from None
    if obj.get("promptFeedback", {}).get("blockReason"):
        raise RuntimeError("Vertex did not accept this line")
    candidate = obj.get("candidates", [{}])[0]
    if candidate.get("finishReason") != "STOP":
        raise RuntimeError("Vertex incomplete: " + str(candidate.get("finishReason")))
    audio = []
    for part in candidate["content"]["parts"]:
        d = part.get("inlineData", {})
        if not re.fullmatch("audio/L16;codec=pcm;rate=24000", d.get("mimeType", "")):
            raise ValueError("Unexpected audio encoding")
        audio.append(base64.b64decode(d["data"], validate=True))
    raw = b"".join(audio)
    if len(raw) < 4800 or len(raw) % 2:
        raise ValueError("Invalid PCM")
    return raw


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "folder", type=Path, help="Private workspace outside the repository"
    )
    cli.add_argument(
        "--synthesize",
        action="store_true",
        help="Explicitly request the selected lines from Vertex AI",
    )
    cli.add_argument("--trials", action="store_true")
    cli.add_argument("--exams", action="store_true")
    cli.add_argument("--vocabulary", action="store_true")
    cli.add_argument(
        "--select", default="all", help="List of zero-based line numbers, ranges or all"
    )
    cli.add_argument("--take", type=int, choices=TAKES, default=0)
    cli.add_argument("--jobs", type=int, choices=range(1, 5), default=2)
    args = cli.parse_args()
    root = args.folder.resolve()
    if root.is_relative_to(ROOT):
        raise SystemExit("Choose a private work directory outside the project")
    root.mkdir(exist_ok=True, parents=True)
    entries = plan(args.trials, args.exams, args.vocabulary)
    rows = []
    for tape in entries:
        for part in tape["parts"]:
            recipes = [make(part, tape["group"], t) for t in TAKES]
            part["files"] = [r[1] for r in recipes]
            part["n"] = len(rows)
            rows.append((part, recipes[args.take]))
    listing = root / f"plan-{os.getpid()}.partial"
    listing.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n")
    listing.replace(root / "plan.json")
    selection = set()
    if args.select == "all":
        selection = set(range(len(rows)))
    else:
        for spec in args.select.split(","):
            i, _, j = spec.partition("-")
            if not i:
                continue
            selection.update(range(int(i), int(j or i) + 1))
    if not selection or min(selection) < 0 or max(selection) >= len(rows):
        raise SystemExit("Check --select")
    pending = {}
    for i in sorted(selection):
        part, (req, name) = rows[i]
        target = root / (name + ".pcm")
        if not target.is_file():
            pending[target] = (i, part, req)
    print(
        len(entries), "keys", len(rows), "parts", len(pending), "requests", flush=True
    )
    if not args.synthesize or not pending:
        return
    service = authorize()

    def synth(entry):
        target, (i, part, req) = entry
        try:
            raw = request(service, req)
            with target.open("xb") as f:
                f.write(raw)
            print(
                i,
                part["role"],
                round(len(raw) / 48000, 2),
                "s",
                len(part["text"]),
                "chars",
                flush=True,
            )
            return True
        except (KeyError, RuntimeError, ValueError, TimeoutError) as problem:
            print("Failed", i, str(problem)[:100], flush=True)
            return False

    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        successes = list(pool.map(synth, pending.items()))
    print("complete", sum(successes), "/", len(pending))
    return 0 if all(successes) else 1


if __name__ == "__main__":
    sys.exit(main())
