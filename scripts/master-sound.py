"""Master the eight original Sound files or audit the shipped MP3s offline.

python3 scripts/master-sound.py --source <directory-of-wavs>
python3 scripts/master-sound.py --verify

Source WAVs use the same stems as the MP3s. Requires numpy, scipy and
ffmpeg with libmp3lame and ebur128. All I/O is between files and pipes.
"""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.signal import butter, sosfiltfilt

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'public' / 'sound'
RATE = 48000
BEDS = ('postcard', 'hakata', 'unzen')
# Source marks in milliseconds. Retain the soft tail after the impact.
# (in, out, bass roll-off Hz, gain rider threshold dB, integrated LUFS)
CUES = {
    'paper': (437, 965, 120, -32, -27.5),
    'stamp': (1030, 1380, 75, -23, -26),
    'check': (115, 244, 180, -28, -29),
    'erase': (141, 688, 100, -29, -28),
    'arrival': (23, 1390, 140, None, -27),
}
NAMES = (*BEDS, *CUES)
BED_LUFS = -25.0
PCM = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2']
FF = ['ffmpeg', '-nostdin', '-hide_banner', '-nostats']


def require(test, reason):
    if not test:
        raise ValueError(reason)


def frames(ms):
    return round(ms * RATE / 1000)


def db(level):
    return 20 * np.log10(max(float(level), 1e-9))


def ramp(size):
    return np.linspace(0, np.pi / 2, size)[:, None]


def fade(x, head_ms, tail_ms):
    x[: frames(head_ms)] *= np.sin(ramp(frames(head_ms))) ** 2
    x[-frames(tail_ms) :] *= np.cos(ramp(frames(tail_ms))) ** 2
    return x


def filter_hz(x, hz, kind='highpass'):
    return sosfiltfilt(butter(4, hz, btype=kind, fs=RATE, output='sos'), x, axis=0)


def meter(x):
    # 400 ms windows require a quiet tail on very short events.
    pad = 'apad=pad_dur=0.4,' if len(x) < RATE else ''
    run = subprocess.run(
        [
            *FF,
            *PCM,
            '-i',
            'pipe:0',
            '-af',
            pad + 'ebur128=peak=true:framelog=verbose',
            '-f',
            'null',
            '-',
        ],
        input=x.astype('<f4').tobytes(),
        check=True,
        capture_output=True,
    )
    summary = run.stderr.decode().split('Summary:')[-1]
    return tuple(float(re.search(r'\b' + k + r':\s+([-\d.]+)', summary)[1]) for k in ('I', 'Peak'))


def ride(x, threshold, reduction):
    # Stereo-linked smooth gain, with a few milliseconds of lookahead.
    peak = maximum_filter1d(np.max(np.abs(x), axis=1), frames(8))
    control = np.maximum(1.0, peak / (10 ** (threshold / 20))) ** -reduction
    return x * gaussian_filter1d(control, frames(1.5))[:, None]


def postcard(x):
    # The low register is in phase, but the melody above it is almost
    # opposite in the two source channels. Correct only the upper band.
    bass = filter_hz(x, 123, 'lowpass')
    high = x - bass
    high[:, 1] *= -1
    core = high.mean(1, keepdims=True)
    x = 0.68 * bass.mean(1, keepdims=True) + 0.75 * high + 0.25 * core
    # The recording has two 24-second sections. Preserve their timing and
    # the opening attack at 33 ms. Sustain the last chord across the short
    # head silence using its own near-periodic tail (110, 220, 277, 330 Hz).
    span, carry = frames(95), frames(52)
    lag = round(RATE * 10 / 110)
    phase = ramp(span)
    extension = x[-lag : -lag + carry].copy()
    x[-span:] = x[-span:] * np.cos(phase) ** 2 + x[-span - lag : -lag] * np.sin(phase) ** 2
    x[: frames(9)] *= np.sin(ramp(frames(9))) ** 2
    x[:carry] += extension * np.cos(ramp(carry)) ** 2
    # Move the physical decoder boundary into the quietest part of the
    # turnaround. The musical transition above is now inside the file.
    start, end = frames(23200), frames(23960)
    energy = np.max(np.abs(x[start:end]), axis=1)
    pos = start + int(np.argmin(maximum_filter1d(energy, frames(3))))
    return np.roll(x, -pos, axis=0)


def ambience(name, x):
    if name == 'hakata':
        # Let the train recede, then ease back to platform air before the
        # long quiet section. Ride the train gently to avoid sudden jumps.
        x = x[frames(160) : frames(22360)]
        envelope = np.mean(x.reshape(-1, frames(50), 2) ** 2, axis=(1, 2))
        smoothed = gaussian_filter1d(envelope, 10)
        control = (np.maximum(smoothed, 1e-12) / smoothed.mean()) ** -0.18
        at = (np.arange(len(control)) + 0.5) * frames(50)
        x = x * np.interp(np.arange(len(x)), at, control)[:, None]
        overlap = frames(3000)
    else:
        # The stream has a very low source level. Filter before bringing it
        # up to target so rumble and high-frequency noise do not dominate.
        x = filter_hz(x[frames(240) : frames(23540)], 11000, 'lowpass')
        overlap = frames(2100)
    x = 0.72 * x + 0.28 * x.mean(1, keepdims=True)
    phase = ramp(overlap)
    joint = x[-overlap:] * np.cos(phase) + x[:overlap] * np.sin(phase)
    return np.concatenate((joint[overlap // 2 :], x[overlap:-overlap], joint[: overlap // 2]))


def master(name, wav):
    rate, x = wavfile.read(wav)
    require(
        rate == RATE and x.dtype == np.int16 and x.ndim == 2 and x.shape[1] == 2,
        f'{name}: expected stereo PCM16 at 48 kHz',
    )
    x = x.astype(float) / 32768
    if name in BEDS:
        x = filter_hz(x, {'postcard': 34, 'hakata': 48, 'unzen': 78}[name])
        if name == 'postcard':
            x = fade(postcard(x), 1.5, 1.5)
        else:
            x = ambience(name, x)
            # Leave a 1-2 ms guard at the physical boundary. This absorbs
            # LAME's transform ringing without a long dropout on repeat.
            guard = frames(1 if name == 'hakata' else 2)
            x[:guard] = x[-guard:] = 0
            fade(x[guard:-guard], 5, 5)
        target = BED_LUFS
    else:
        start, end, cutoff, threshold, target = CUES[name]
        x = filter_hz(x, cutoff)[frames(start) : frames(end)]
        if threshold is not None:
            x = ride(x, threshold, 0.70)
        x = fade(x, 4, min(43, (end - start) // 5))
    level, peak = meter(x)
    gain = min(target - level, -4 - peak)
    return x * 10 ** (gain / 20)


def encode(name, x, dest):
    mono = name not in BEDS and name != 'arrival'
    bitrate = 64 if mono else (112 if name == 'postcard' else 96)
    subprocess.run(
        [
            *FF,
            '-v',
            'error',
            *PCM,
            '-i',
            'pipe:0',
            '-map_metadata',
            '-1',
            '-ac',
            '1' if mono else '2',
            '-codec:a',
            'libmp3lame',
            '-b:a',
            f'{bitrate}k',
            '-write_xing',
            '1',
            '-id3v2_version',
            '0',
            '-n',
            str(dest),
        ],
        input=x.astype('<f4').tobytes(),
        check=True,
    )


def check(name, path, frames_in=None):
    raw = path.read_bytes()
    pcm = subprocess.check_output(
        [
            *FF,
            '-xerror',
            '-v',
            'error',
            '-i',
            str(path),
            '-map',
            '0:a:0',
            *PCM,
            'pipe:1',
        ]
    )
    x = np.frombuffer(pcm, dtype='<f4').reshape(-1, 2).astype(float)
    require(len(x) > 0 and np.isfinite(x).all(), f'{name}: invalid decode')
    require(frames_in is None or len(x) == frames_in, f'{name}: encoder delay or padding')
    level, peak = meter(x)
    loop = name in BEDS
    duration = len(x) / RATE
    mono = x.mean(axis=1)
    expected_ms = (
        {'postcard': 48000, 'hakata': 19200, 'unzen': 21200}[name]
        if loop
        else CUES[name][1] - CUES[name][0]
    )
    require(len(x) == frames(expected_ms), f'{name}: missing samples or added silence')
    require(peak <= -1.5, f'{name}: little peak headroom ({peak} dBTP)')
    require(max(abs(x.mean(axis=0))) < 0.0008, f'{name}: DC offset')
    require(np.mean(mono**2) >= 0.45 * np.mean(x**2), f'{name}: poor mono compatibility')
    # Use the decoded samples to check the seam and event timings.
    if loop:
        require(abs(level - BED_LUFS) < 1.2, f'{name}: unexpected bed level or length')
        jump = db(np.abs(x[0] - x[-1]).max())
        require(jump < -60, f'{name}: abrupt seam ({jump:.1f} dBFS)')
        step = frames(100)
        blocks = x[: len(x) // step * step].reshape(-1, step, 2)
        floor = db(np.sqrt(np.mean(blocks**2, axis=(1, 2))).min())
        require(floor > -56, f'{name}: near-silent section')
        report = f'seam {jump:.1f} dBFS, quietest 100 ms {floor:.1f} dBFS'
    else:
        require(abs(level - CUES[name][-1]) < 1.5, f'{name}: event level or duration')
        active = np.flatnonzero(np.max(abs(x), axis=1) > np.max(abs(x)) * 0.032)
        attack = active[0] * 1000 / RATE
        require(attack < 75, f'{name}: late attack')
        report = f'onset {attack:.1f} ms'
    print(f'{name:8} {duration:6.3f}s {level:5.1f} LUFS {peak:5.1f} dBTP  {report}')
    return {
        'duration': round(duration, 6),
        'bytes': len(raw),
        'sha256': hashlib.sha256(raw).hexdigest(),
        'loop': loop,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument('--verify', action='store_true')
    mode.add_argument('--source', type=Path, help='Directory of named original WAVs')
    cli.add_argument('--out', type=Path, default=OUTPUT)
    args = cli.parse_args()
    if args.verify:
        require({p.stem for p in args.out.glob('*.mp3')} == set(NAMES), 'Unexpected file set')
        expected = json.loads((args.out / 'index.json').read_bytes())
        actual = {name: check(name, args.out / (name + '.mp3')) for name in NAMES}
        require(actual == expected, 'Decoded edition differs from index')
    else:
        args.out.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=args.out) as temp:
            folder = Path(temp)
            actual = {}
            for name in NAMES:
                x = master(name, args.source / (name + '.wav'))
                path = folder / (name + '.mp3')
                encode(name, x, path)
                actual[name] = check(name, path, len(x))
            (folder / 'index.json').write_text(json.dumps(actual, indent=2) + '\n', encoding='utf8')
            for path in [*(folder / (name + '.mp3') for name in NAMES), folder / 'index.json']:
                path.replace(args.out / path.name)
    print('Total', sum(row['bytes'] for row in actual.values()), 'bytes')


if __name__ == '__main__':
    main()
