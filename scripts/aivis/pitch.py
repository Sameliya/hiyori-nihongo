"""Only the five contrast drills. Align on nise, one source per homophone set."""

from hashlib import sha256

import numpy as np
import parselmouth as pm
from parselmouth.praat import call

SHAPES = {"雨が": "HLL", "飴が": "LHH", "箸が": "HLL", "橋が": "LHL", "端が": "LHH"}
# The landmarks below are in untrimmed 44.1-kHz source time. A model
# update or re-take invalidates them, including when the text is unchanged.
SOURCES = {
    "あめが": (
        "8b14849aaf4153d20e6ba297112396c293815b36ed5f230f213cb4de4d610af1",
        (0.304, 0.453, 0.607),
    ),
    "はしが": (
        "bb041a1c7080105976ca69530516b998461a074b880d26375ce6a0ab510bdaa5",
        (0.332, 0.495, 0.606),
    ),
}
CUT = 0.130
RATE = 24_000


def family(word):
    return "あめが" if word in ("雨が", "飴が") else "はしが"


def shape(word, pcm, x):
    expected, centres = SOURCES[family(word)]
    if sha256(pcm).hexdigest() != expected:
        raise ValueError("realign pitch")
    x = x[round(RATE * CUT) : round(RATE * 0.800)]
    sound = pm.Sound(x, sampling_frequency=RATE)
    obj = call(sound, "To Manipulation", 0.005, 85, 440)
    tier = call(obj, "Extract pitch tier")
    call(tier, "Remove points between", 0, sound.duration)
    for i, (vowel, target) in enumerate(zip(centres, SHAPES[word])):
        hz = (218 if target == "H" else 154) - 2 * i
        for delta, change in [(-0.041, -1), (0, 3), (0.041, -3)]:
            call(tier, "Add point", vowel - CUT + delta, hz + change)
    call(tier, "Add point", sound.duration, hz - 12)
    call([tier, obj], "Replace pitch tier")
    y = call(obj, "Get resynthesis (overlap-add)").values[0]
    if len(x) != len(y):
        raise ValueError("pitch length")
    return y


def measure(word, y):
    # Measure *decoded* MP3s. The short /shi/ vowel is between unvoiced
    # consonants. Exclude the consonant noise from the median.
    pitch = pm.Sound(y, sampling_frequency=RATE).to_pitch(
        time_step=0.0025, pitch_floor=85, pitch_ceiling=440
    )
    frequency = pitch.selected_array["frequency"]
    hz = []
    for at in SOURCES[family(word)][1]:
        t = at - CUT + 0.035
        samples = frequency[(np.abs(pitch.xs() - t) < 0.032) & (frequency > 0)]
        if len(samples) < 6:
            raise ValueError("voicing")
        hz.append(round(float(np.median(samples)), 1))
    high = min(v for v, mark in zip(hz, SHAPES[word]) if mark == "H")
    low = max(v for v, mark in zip(hz, SHAPES[word]) if mark == "L")
    if high < 1.22 * low or min(hz) < 135 or max(hz) > 295:
        raise ValueError("contrast")
    return {"pattern": SHAPES[word], "medianHz": hz}
