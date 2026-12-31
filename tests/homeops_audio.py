"""In-memory format/cache tests. No output device, model or real connection."""
import io
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch
from hashlib import sha256
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
import aivis

MODEL = {"engine": "e1", "version": "s1", "style": 32}


def sample(value=1, rate=44100, length=3000):
    stream = io.BytesIO()
    with wave.open(stream, "wb") as handle:
        handle.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        handle.writeframes(bytes((value, 0)) * length)
    return stream.getvalue()


class AudioChecks(unittest.TestCase):
    def test_long_reading(self):
        text = "「こんにちは。」" + "あ" * 62 + "、" + "か" * 250 + "。つづきです。"
        chunks = list(aivis.split(text))
        self.assertEqual(chunks[0], "「こんにちは。」")
        self.assertEqual(chunks[1][-1], "、")
        self.assertTrue(all(0 < len(c) <= 100 for c in chunks))
        self.assertEqual("".join(chunks), text)

    def test_pcm(self):
        self.assertEqual(len(aivis.pcm(sample())), 6000)
        for invalid in (b"not wave", sample(0), sample(rate=8000), sample()[:-1], sample(length=1)):
            with self.assertRaises((ValueError, wave.Error, EOFError)):
                aivis.pcm(invalid)

    def test_key_covers_the_reading_and_model(self):
        args = ("橋", "はし", "nise", 100, MODEL)
        original = aivis.segment_key(*args)
        self.assertEqual(original, aivis.segment_key(*args))
        for i, value in enumerate(("端", "ハシ", "mao", 80)):
            self.assertNotEqual(original, aivis.segment_key(*args[:i], value, *args[i+1:]))
        for field in MODEL:
            self.assertNotEqual(original, aivis.segment_key(*args[:4], {**MODEL, field: 999}))

    def test_publisher_and_player_use_identical_sentence_keys(self):
        req = {"id": "a"*64, "voice": "mao", "speed": 0.8, "text": "甲。乙。甲。",
               "spoken": "こう。おつ。こう。", "model": MODEL}
        keys, parts = aivis.recipe(req, MODEL)
        self.assertEqual(parts, ["こう。", "おつ。", "こう。"])
        self.assertEqual(keys[0], keys[2])
        self.assertNotEqual(keys, aivis.recipe(dict(req, speed=1), MODEL)[0])
        with patch.object(aivis, "load_passage", return_value={
                keys[0]: aivis.pcm(sample(1)), keys[1]: aivis.pcm(sample(2))
        }) as load, patch.object(aivis, "synthesize") as service:
            db = Mock()
            db.execute.return_value.fetchall.return_value = list(enumerate(keys))
            wav, hit = aivis.render(db, req)
            load.assert_called_once_with(db, keys, None)
            self.assertTrue(hit)
            self.assertEqual(aivis.pcm(wav), b"".join(aivis.pcm(sample(v)) for v in [1, 2, 1]))
            service.assert_not_called()
            db.transaction.assert_not_called()

    def test_offline_does_not_infer(self):
        with patch.object(aivis, "load", return_value=None), patch.object(aivis, "synthesize") as engine:
            with self.assertRaises(RuntimeError):
                aivis.segment(None, "k", "はし", "nise", 100, MODEL, False)
            engine.assert_not_called()

    def test_cached_passage(self):
        db = Mock()
        wav = sample()
        checksum = sha256(wav).hexdigest()
        db.execute.return_value = [
            ("bad frames", wav, checksum, 12),
            ("valid", wav, checksum, 3000),
            ("corrupt", wav, "0" * 64, 3000),
        ]
        captured = {}
        result = aivis.load_passage(db, ["valid", "corrupt", "valid", "bad frames"], captured)
        self.assertEqual(captured, {"valid": (aivis.pcm(wav), checksum)})
        self.assertEqual(result, {"valid": aivis.pcm(wav)})
        self.assertEqual(db.execute.call_count, 1)
        self.assertTrue(db.execute.call_args.kwargs["binary"])
        self.assertEqual(db.execute.call_args.args[1], (["valid", "corrupt", "bad frames"],))

    def test_concurrent_cache_fill(self):
        # Another process completed the sentence while this one waited.
        with patch.object(aivis, "load", side_effect=(None, b"cached")), \
                patch.object(aivis, "synthesize") as engine:
            db = Mock()
            self.assertEqual(aivis.segment(db, "k", "はし", "nise", 100, MODEL, True), (b"cached", True))
            engine.assert_not_called()
            self.assertIn("pg_advisory_unlock", db.execute.call_args[0][0])


if __name__ == "__main__":
    unittest.main()
