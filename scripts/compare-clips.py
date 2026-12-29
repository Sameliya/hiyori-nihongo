"""Read-only comparison for check-authoring.py --portable.

Run from the regenerated tree, passing the published tree and sample group names.
The expected container is the specific LAME/Xing MPEG-2 stream from voice.py,
not arbitrary MP3 files. Do not resample, shift, trim, time-warp or normalize.
"""
import argparse
import io
import json
from pathlib import Path

import numpy as np
import soundfile as sf

from pitch import measured

RATE = 24000
BITRATES = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0)
# With comparable levels, 0.995 cosine limits residual power to about 1%.
# Use an independent gain bound too, since cosine alone is scale invariant.
MIN_COSINE = 0.995
MAX_LEVEL_CHANGE = 0.01
# 20 ms windows every 10 ms. Limit local residual power to 1/4 of the
# reference, using -40 dBFS as the denominator floor during quiet passages.
MAX_LOCAL_ERROR = 0.5


def unique(entries):
    result = {}
    for key, value in entries:
        if not key or key in result:
            raise ValueError(f'Empty or duplicate JSON key: {key!r}')
        result[key] = value
    return result


def load(path):
    obj = json.loads(path.read_bytes(), object_pairs_hook=unique)
    if not isinstance(obj, dict) or not obj:
        raise ValueError(f'Expected nonempty object in {path}')
    return obj


def clips(root, group, source):
    index = load(root / f'src/data/voice-{group}.json')
    if list(index) != list(source):
        raise ValueError(f'{root}: {group} index keys or order differ from the source')
    data = (root / f'public/voice/{group}.pack').read_bytes()
    cursor = 0
    for key, span in index.items():
        if (not isinstance(span, list) or len(span) != 2 or
                any(type(n) is not int for n in span) or
                span[0] != cursor or not 0 < span[1] <= len(data) - cursor):
            raise ValueError(f'{root}: {group}/{key}: bad range {span}, expected offset {cursor}')
        end = cursor + span[1]
        yield data[cursor:end]
        cursor = end
    if cursor != len(data):
        raise ValueError(f'{root}: {group} pack has {len(data) - cursor} unindexed bytes')


def remainder(n):
    for _ in range(8):
        n = (n >> 1) ^ (0xA001 if n & 1 else 0)
    return n


CRC_TABLE = tuple(map(remainder, range(256)))


def lame_crc(data):
    value = 0
    for byte in data:
        value = (value >> 8) ^ CRC_TABLE[(value ^ byte) & 255]
    return value


def decode(blob):
    # 64 kbps at 24 kHz gives a 192-byte metadata frame. The mono side
    # information ends at byte 13. Xing flags 15 include frames/bytes/TOC/VBR.
    if (blob[:21] != b'\xff\xf3\x84\xc4' + bytes(9) + b'Xing\x00\x00\x00\x0f'
            or blob[133:137] != b'LAME' or len(blob) <= 192 or any(blob[169:192])):
        raise ValueError('Unexpected MPEG-2 mono Xing/LAME header')
    if (int.from_bytes(blob[25:29], 'big') != len(blob) or
            int.from_bytes(blob[161:165], 'big') != len(blob)):
        raise ValueError('Xing/LAME clip size disagrees with index')
    if (lame_crc(blob[:167]) != int.from_bytes(blob[167:169], 'big') or
            lame_crc(blob[192:]) != int.from_bytes(blob[165:167], 'big')):
        raise ValueError('LAME tag or audio CRC mismatch')

    pos = 192
    frames = 0
    while pos < len(blob):
        header = blob[pos:pos + 4]
        if (len(header) != 4 or header[:2] != b'\xff\xf3' or header[2] & 0x0f != 4 or
                header[3] >> 6 != 3 or not BITRATES[header[2] >> 4]):
            raise ValueError(f'Invalid 24 kHz mono Layer III frame at byte {pos}')
        pos += 72000 * BITRATES[header[2] >> 4] // RATE
        frames += 1
    if pos != len(blob) or frames != int.from_bytes(blob[21:25], 'big'):
        raise ValueError('Incomplete frame or wrong Xing frame count')
    # Two packed 12-bit LAME fields describe encoder delay and final padding.
    trim = int.from_bytes(blob[154:157], 'big')
    samples = frames * 576 - (trim >> 12) - (trim & 4095)
    with sf.SoundFile(io.BytesIO(blob)) as stream:
        if (stream.format, stream.subtype, stream.channels, stream.samplerate) != (
                'MP3', 'MPEG_LAYER_III', 1, RATE):
            raise ValueError('Unexpected decoded stream format')
        pcm = stream.read()
    if samples <= 0 or len(pcm) != samples or not np.isfinite(pcm).all():
        raise ValueError('Invalid or incomplete decoded PCM')
    if np.mean(pcm ** 2) < 0.01 ** 2:
        raise ValueError('Silent or near-silent clip')
    return pcm


def power(pcm):
    hop = RATE // 100
    bins = np.pad(pcm, (0, -len(pcm) % hop)).reshape(-1, hop)
    energy = np.mean(bins ** 2, axis=1)
    return (energy[:-1] + energy[1:]) / 2


def compare_pcm(x, y):
    if len(x) != len(y):
        raise ValueError(f'Duration differs: {len(x)} vs {len(y)} samples')
    xx, yy = np.sum(x * x), np.sum(y * y)
    cosine = float(np.sum(x * y) / np.sqrt(xx * yy))
    gain = float(np.sqrt(yy / xx))
    local = float(np.sqrt(np.max(power(y - x) / np.maximum(power(x), 0.01 ** 2))))
    if not (cosine >= MIN_COSINE and abs(gain - 1) <= MAX_LEVEL_CHANGE and local <= MAX_LOCAL_ERROR):
        raise ValueError(f'Waveform differs: cosine={cosine:.8f}, gain={gain:.6f}, local={local:.6f}')
    return cosine, gain, local


def compare_group(reference, rebuilt, group):
    path = f'content/voice-{group}.json'
    source = load(reference / path)
    copy = load(rebuilt / path)
    if list(source.items()) != list(copy.items()):
        raise ValueError(f'{group}: different keys, text or voice parameters')
    original = clips(reference, group, source)
    current = clips(rebuilt, group, source)
    total = identical = same_length = 0
    results = {}
    for key, a, b in zip(source, original, current, strict=True):
        try:
            x, y = decode(a), decode(b)
            results[key] = compare_pcm(x, y)
            # Keep frame count, VBR quality, encoder version, delay and padding
            # fixed. Byte counts, seek tables and CRCs depend on encoded data.
            if a[:25] != b[:25] or a[129:161] != b[129:161]:
                raise ValueError('Xing/LAME encoding parameters differ')
            if group == 'pitch' and not all(measured(key, z, RATE)['pass'] for z in (x, y)):
                raise ValueError('Expected accent contour not detected')
        except Exception as exc:
            raise ValueError(f'{group}/{key}: {exc}') from exc
        total += len(x)
        identical += a == b
        same_length += len(a) == len(b)

    def extreme(fn, column):
        key = fn(results, key=lambda k: results[k][column])
        return {'key': key, 'value': round(results[key][column], 8)}

    return {
        'pack': group, 'keys': len(results), 'identicalClips': identical,
        'sameByteLength': same_length, 'equalDurationSamples': total, 'sampleRate': RATE,
        'minCosine': extreme(min, 0), 'minGain': extreme(min, 1), 'maxGain': extreme(max, 1),
        'maxLocalError': extreme(max, 2),
    }


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('reference', type=Path)
    cli.add_argument('groups', nargs='+')
    args = cli.parse_args()
    for name in args.groups:
        print(json.dumps(compare_group(args.reference, Path.cwd(), name), ensure_ascii=False), flush=True)
