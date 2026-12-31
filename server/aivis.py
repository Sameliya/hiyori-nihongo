"""Synthesize approved course sentences, never browser-supplied text or learner audio."""
from __future__ import annotations

from functools import lru_cache
from hashlib import sha256
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
import io
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
import wave

sys.path.insert(0, str(Path(__file__).resolve().parent))
from avalon import connect

RATE = 44100
VOICES = ("nise", "kohaku", "mao")
MAX_BYTES = 48 * 1024 * 1024
CLIENT = Path.home() / ".local/bin/homeops-aivis"


@lru_cache(maxsize=1)
def client():
    # Reuse the configured Python CLI's mTLS implementation. It owns the CA,
    # key location and proxy settings. Do not load or copy key material here.
    loader = SourceFileLoader("homeops_aivis", str(CLIENT))
    spec = spec_from_loader(loader.name, loader)
    module = module_from_spec(spec)
    loader.exec_module(module)
    return module


def versions():
    ready = json.loads(client().request("/healthz"))
    settings = json.loads(client().request("/v1/voices"))
    if ready.get("ready") is not True or ready.get("model") != "aivis-ja":
        raise ValueError("not ready")
    models = {row["voice"]: {"engine": ready["engine"], "version": row["version"],
                             "style": row["style_id"]}
              for row in settings["voices"] if row["voice"] in VOICES}
    if set(models) != set(VOICES):
        raise ValueError("missing voice")
    return models


def split(text):
    # Keep closing quotation marks with their sentence. Prefer a clause break
    # to a hard cut and never send the engine more than 100 code points.
    for match in re.finditer(r"[^。！？\n]+(?:[。！？]+[」』]*)?", text):
        sentence = match[0].strip()
        while len(sentence) > 100:
            pivot = sentence.rfind("、", 24, 100) + 1 or 100
            yield sentence[:pivot]
            sentence = sentence[pivot:]
        if sentence:
            yield sentence


def segment_key(written, spoken, voice, speed, model):
    fields = ["aivis-ja", model["engine"], voice, model["version"], model["style"], speed,
              written, spoken]
    return sha256(json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def pcm(wav):
    if len(wav) > 16 * 1024**2 or wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
        raise ValueError("not a WAV")
    with wave.open(io.BytesIO(wav), "rb") as src:
        if (src.getnchannels(), src.getsampwidth(), src.getframerate(), src.getcomptype()) != (1, 2, RATE, "NONE"):
            raise ValueError("wrong PCM format")
        count = src.getnframes()
        if not RATE // 40 <= count <= 180 * RATE:
            raise ValueError("invalid duration")
        raw = src.readframes(count)
        if len(raw) != count * 2 or not any(raw):
            raise ValueError("empty or truncated recording")
        return raw


def synthesize(spoken, voice, speed):
    # Same input as the HomeOps Python example. The installed client reads
    # the user certificate, verifies the server and uses a 155s request timeout.
    body = {"model": "aivis-ja", "input": spoken, "voice": voice,
            "speed": speed / 100, "response_format": "wav"}
    for attempt in range(3):
        try:
            return client().request("/v1/audio/speech", body)
        except HTTPError as error:
            if error.code != 429 or attempt == 2:
                raise
            time.sleep(0.5 * 2**attempt)


def checked(wav, checksum, frames):
    if sha256(wav).hexdigest() != checksum:
        return None
    try:
        data = pcm(wav)
    except (ValueError, EOFError, wave.Error):
        return None
    return data if len(data) == frames * 2 else None


def load(db, key, capture=None):
    row = db.execute(
        "SELECT wav, audio_sha256, frames FROM speech_cache WHERE cache_key=%s",
        (key,), binary=True,
    ).fetchone()
    data = checked(*row) if row else None
    if capture is not None and data is not None:
        capture[key] = (data, row[1])
    return data


def load_passage(db, keys, capture=None):
    # Binary bytea avoids hexadecimal expansion across the LAN. Fetch a
    # paragraph in a few round trips; assemble only in the authored order.
    result = {}
    size = 0
    distinct = list(dict.fromkeys(keys))
    for start in range(0, len(distinct), 12):
        rows = db.execute("""
            SELECT cache_key, wav, audio_sha256, frames FROM speech_cache
            WHERE cache_key = ANY(%s::text[])
        """, (distinct[start:start+12],), binary=True)
        for key, wav, checksum, frames in rows:
            data = checked(wav, checksum, frames)
            if data is not None:
                size += len(data)
                if size > MAX_BYTES:
                    raise ValueError("too long")
                result[key] = data
                if capture is not None:
                    capture[key] = (data, checksum)
    return result


def segment(db, key, text, voice, speed, model, online, capture=None):
    hit = load(db, key, capture)
    if hit is not None:
        return hit, True
    if not online:
        raise RuntimeError("cache miss")
    # One CPU renderer across app instances. Keep this lock separate from
    # account transactions. Recheck under it before requesting any work.
    db.execute("SELECT pg_advisory_lock(17892, 2)")
    try:
        hit = load(db, key, capture)
        if hit is not None:
            return hit, True
        wav = synthesize(text, voice, speed)
        data = pcm(wav)
        checksum = sha256(wav).hexdigest()
        db.execute("""
          INSERT INTO speech_cache(cache_key,engine,voice,voice_version,style_id,speed_x100,frames,audio_sha256,wav)
               VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)
          ON CONFLICT(cache_key) DO UPDATE SET wav=excluded.wav, frames=excluded.frames,
              audio_sha256=excluded.audio_sha256, created_at=clock_timestamp()
        """, (key, model["engine"], voice, model["version"], model["style"], speed,
              len(data) // 2, checksum, wav))
        if capture is not None:
            capture[key] = (data, checksum)
        return data, False
    finally:
        db.execute("SELECT pg_advisory_unlock(17892, 2)")


def previous_model(db, voice):
    row = db.execute("""
        SELECT engine, voice_version, style_id FROM speech_cache
        WHERE voice=%s ORDER BY created_at DESC LIMIT 1
    """, (voice,)).fetchone()
    if row is None:
        raise RuntimeError("unavailable")
    return dict(zip(("engine", "version", "style"), row))


def recipe(request, model):
    """Keep the online player and offline publisher on exactly the same cache keys."""
    voice = request["voice"]
    code = request["id"]
    if voice not in VOICES or request["speed"] not in (0.8, 1.0) or not re.fullmatch("[0-9a-f]{64}", code):
        raise ValueError("invalid request")
    speed = round(100 * request["speed"])
    text = request["text"]
    spoken = request.get("spoken") or text
    if not (0 < len(text) <= 4096 and 0 < len(spoken) <= 4096):
        raise ValueError("input length")
    original, lines = list(split(text)), list(split(spoken))
    if not lines:
        raise ValueError("no sentences")
    keys = [
        segment_key(original[index] if len(original) == len(lines) else text, line, voice, speed, model)
        for index, line in enumerate(lines)
    ]
    return keys, lines


def render(db, request, capture=None):
    # Only the optional local mastering worker provides this in-memory sink.
    # The HTTP handler and every ordinary request keep no extra copies.
    voice, code = request["voice"], request["id"]
    if voice not in VOICES:
        raise ValueError("invalid voice")
    online = request.get("model") is not None
    model = request["model"] if online else previous_model(db, voice)
    keys, lines = recipe(request, model)
    speed = round(100 * request["speed"])
    available = load_passage(db, keys, capture) if len(keys) > 1 else {}
    hit = True
    audio = io.BytesIO()
    with wave.open(audio, "wb") as dst:
        dst.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        for key, line in zip(keys, lines):
            data = available.get(key)
            if data is None:
                data, cached = segment(db, key, line, voice, speed, model, online, capture)
                hit = hit and cached
            if audio.tell() + len(data) + 44 > MAX_BYTES:
                raise ValueError("too long")
            dst.writeframesraw(data)

    # A cache hit needs no write. A crash half-way through a long passage
    # preserves finished sentences without publishing an incomplete clip.
    params = (code, voice, speed)
    existing = db.execute("""
        SELECT segment, cache_key FROM speech_clips WHERE clip_id=%s AND voice=%s AND speed_x100=%s
        ORDER BY segment
    """, params).fetchall()
    if existing != list(enumerate(keys)):
        with db.transaction():
            db.execute("SELECT pg_advisory_xact_lock(17892, 3)")
            db.execute("DELETE FROM speech_clips WHERE clip_id=%s AND voice=%s AND speed_x100=%s", params)
            with db.cursor() as cur:
                cur.executemany("""
                  INSERT INTO speech_clips(clip_id,voice,speed_x100,segment,cache_key) VALUES(%s,%s,%s,%s,%s)
                """, [(*params, index, key) for index, key in enumerate(keys)])
    return audio.getvalue(), hit


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--versions"]:
            print(json.dumps(versions()))
        else:
            request = json.loads(sys.stdin.buffer.read(65536))
            with connect() as db:
                wav, hit = render(db, request)
            # One byte flags a hit on the private pipe, never in the HTTP body.
            sys.stdout.buffer.write((b"H" if hit else b"M") + wav)
    except Exception:
        # Exceptions may include server details, SQL parameters or material.
        sys.exit(1)
