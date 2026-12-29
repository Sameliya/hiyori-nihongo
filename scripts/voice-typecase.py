"""Produce local headwords and example readings for the type cases."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from contextlib import chdir
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
import io
import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory

for setting in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ[setting] = '1'

import jaconv
import numpy as np
import pyopenjtalk as jt
import soundfile as sf
from voice import render

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/typecase-voice'
BATCHES = tuple(range(1, 13))
RATE = 24_000

# Context-specific homographs outside the target itself. Only synthesis sees
# the replacement. Neither the spelling in the TSV nor the public key changes.
READ_AS = {
    '畏': ('念を抱いた', '念をいだいた'),
    '威': ('市場', 'いちば'),
    '詠': ('一句', 'いっく'),
    '華': ('踊り手', 'おどりて'),
    '芽': ('種を', 'たねを'),
    '崖': ('崖の下', '崖のした'),
    '滑': ('滑り台の下', '滑り台のした'),
    '褐': ('写真の縁', '写真のふち'),
    '含': ('何か', 'なにか'),
    '偽': ('骨董市', '骨董いち'),
    '沙': ('何の', 'なんの'),
    '至': ('お忘れの方', 'お忘れのかた'),
    '礁': ('船底', 'ふなぞこ'),
    '甚': ('農作物', 'ノーサクモツ'),
    '瀬': ('紙で', 'かみで'),
    '羨': ('弾ける', 'ひける'),
    '壇': ('花壇の縁', '花壇のふち'),
    '嘲': ('混じる', 'まじる'),
    '懲': ('何度', 'なんど'),
    '鈍': ('何か', 'なにか'),
    '氾': ('一面水', '一面みず'),
    '倣': ('落語の修業', '落語のシュギョー'),
    '頰': ('行き交う', 'ゆきかう'),
    '愉': ('何度', 'なんど'),
    '癒': ('何より', 'なにより'),
    '揚': ('鶏の', 'とりの'),
    '瘍': ('病院に通った', '病院にかよった'),
    '慄': ('一行', 'イチギョー'),
    '粒': ('市場', 'いちば'),
    '林': ('風に', 'かぜに'),
    '隷': ('横画', 'おうかく'),
}

# The frontend's unknown-katakana path can turn /oo/ into /ou/. The
# orthographic reading stays in the key. These are rendering inputs only.
LONG = {
    '剛速球': 'ゴーソッキュー',
    '容赦なく': 'ヨーシャナク',
    '発祥の地': 'ハッショーノチ',
    '搭乗口': 'トージョーグチ',
}


@dataclass(frozen=True)
class Entry:
    label: str
    glyph: str
    term: str
    reading: str
    example: str

    @property
    def key(self):
        return self.term + '・' + self.reading


def rows(numbers):
    result = []
    for number in numbers:
        path = ROOT / f'content/typecase/case{number:02}.tsv'
        lines = path.read_text(encoding='utf-8-sig').splitlines()
        if len(lines) != 82:
            raise ValueError(f'{path.name} needs 82 rows')
        for i, line in enumerate(lines, 1):
            glyph, term, kana, _, example = line.split('|')
            if (len(glyph) != 1 or term.count(glyph) != 1 or example.count(term) != 1
                    or example.count(glyph) != 1 or not re.fullmatch(r'[ぁ-ゖー]+', kana)
                    or not re.fullmatch(r'[^。！？\n]+[。？]', example)):
                raise ValueError(f'{path.name}:{i}: invalid source: {line}')
            result.append(Entry(f'{number:02}.{i:02}', glyph, term, kana, example))
    if (len({row.glyph for row in result}) != len(result)
            or len({t for row in result for t in (row.key, row.example)}) != len(result) * 2):
        raise ValueError('Duplicate character or audio key')
    return result


def existing():
    sources = {}
    for path in sorted((ROOT/'src/data').glob('voice-*.json')):
        sources[path] = ROOT / 'public/voice' / (path.stem[6:] + '.pack')
    for path in sorted((ROOT/'public').glob('*-voice/index.json')):
        if path.parent != DEST:
            sources[path] = path.with_name('data.pack')
    found = {}
    for manifest, pack in sources.items():
        for key, span in json.loads(manifest.read_bytes()).items():
            found.setdefault(key, (pack, *span))
    return found


def pronunciation(ns):
    return ''.join(n['pron'] for n in ns).replace('’', '')


@lru_cache(maxsize=4096)
def parse(text):
    return jt.run_frontend(text)


# Printed spelling must match exactly. Pronunciation can devoice, merge the
# yotsugana, or lengthen a vowel (トウキョウ -> トーキョー).
LENGTH = {kana: endings for kana_list, endings in [
    ('アカサタナハマヤラワガザダバパャァ', 'ア'),
    ('イキシチニヒミリギジヂビピィ', 'イ'),
    ('ウクスツヌフムユルグズヅブプュゥヴ', 'ウ'),
    ('エケセテネヘメレゲゼデベペェ', 'エイ'),
    ('オコソトノホモヨロゴゾドボポョォ', 'オウ'),
] for kana in kana_list}


def agrees(target, heard):
    def merged(t):
        return t.replace('ヂ', 'ジ').replace('ヅ', 'ズ')
    a, b = merged(target), merged(heard)
    return len(a) == len(b) and all(
        x == y or (i > 0 and y == 'ー' and x in LENGTH.get(a[i - 1], ''))
        for i, (x, y) in enumerate(zip(a, b)))


def head(row):
    target = jaconv.hira2kata(row.reading)
    morae = len(re.sub('[ャュョァィゥェォヮ]', '', target))
    fallback = LONG.get(row.term, target)
    for text in (row.term, fallback, row.reading):
        if not re.search('[一-龯々ぁ-ゖァ-ヺ]', text):
            continue
        ns = parse(text)
        if (ns and ''.join(n['read'] for n in ns) == (fallback if text == fallback else target)
                and agrees(target, pronunciation(ns))
                and sum(n['mora_size'] for n in ns) == morae
                and all(n['chain_flag'] != 0 for n in ns[1:])):
            return {'text': text, 'pitch': -2, 'speed': .78 if morae == 1 else .91}
    raise ValueError(f'{row.label} {row.key}: check standalone pronunciation')


def span(text, token):
    # Locate the target at its actual position, not some other occurrence
    # of the same sound in the sentence.
    start = text.index(token)
    end = start + len(token)
    pos = 0
    result = []
    for n in parse(text):
        after = pos + len(n['string'])
        if pos < start < after or pos < end < after:
            return []
        if pos >= start and after <= end:
            result.append(n)
        pos = after
        if pos >= end:
            break
    return result if ''.join(n['string'] for n in result) == token else []


def sentence(row):
    text = row.example
    if row.glyph in READ_AS:
        before, after = READ_AS[row.glyph]
        if text.count(before) != 1:
            raise ValueError(f'{row.label}: review obsolete reading rule for {before}')
        text = text.replace(before, after)
    target = jaconv.hira2kata(row.reading)
    fallback = LONG.get(row.term, target)
    for candidate in (row.term, fallback, row.reading):
        utterance = text.replace(row.term, candidate)
        if utterance.count(candidate) != 1:
            continue
        focus = span(utterance, candidate)
        if (focus and ''.join(n['read'] for n in focus) == (fallback if candidate == fallback else target)
                and agrees(target, pronunciation(focus))):
            return {'text': utterance, 'pitch': -2, 'speed': .94}
    raise ValueError(f'{row.label} {row.key}: check target in {text}')


def plan(entries, report):
    prompts, issues = {}, []
    for row in entries:
        try:
            word, example = head(row), sentence(row)
        except ValueError as issue:
            issues.append(str(issue))
            continue
        prompts[row.key], prompts[row.example] = word, example
        if report:
            print(row.label, row.key, word['text'], pronunciation(parse(word['text'])),
                  row.example, example['text'], pronunciation(parse(example['text'])), sep='\t')
    if issues:
        raise ValueError('\n' + '\n'.join(issues))
    return prompts


def record(job):
    key, prompt = job
    text = prompt['text']
    # With this voice, the phones my+a and by+o may sound identical to m+a
    # and b+o (脈/膜, 描写/某社). Realise the glide as a separate consonant,
    # retaining the original mora count, accents and vowel lengths.
    nodes = parse(text)
    if not re.search('ミャ|ビョ', pronunciation(nodes)):
        return render(job)
    phones, contexts = [], []
    for label in jt.make_label(nodes):
        prefix, context = label.split('/', 1)
        phone = prefix.split('-')[1].split('+')[0]
        pieces = list(phone) if re.search(r'-(?:my\+a|by\+o)=', prefix) else [phone]
        phones.extend(pieces)
        contexts.extend([context] * len(pieces))
    padded = ['xx', 'xx', *phones, 'xx', 'xx']
    labels = ['{}^{}-{}+{}={}/{}'.format(*padded[i:i+5], context)
              for i, context in enumerate(contexts)]
    wav, rate = jt.synthesize(labels, speed=prompt['speed'], half_tone=prompt['pitch'])
    # Same trim, pause, anti-alias filter and encoding as voice.render.
    if rate != 48000 or not wav.size:
        raise ValueError(f'Check synthesis: {key}')
    wav /= max(1, np.abs(wav).max())
    active = np.flatnonzero(np.abs(wav) > .003)
    wav = wav[max(0, active[0]-4800):active[-1]+7200]
    wav = np.convolve(np.append(wav, np.zeros(5800)), [.05, .24, .42, .24, .05], 'same')[::2]
    buf = io.BytesIO()
    sf.write(buf, (wav * .94).astype('float32'), RATE, format='MP3', compression_level=.73)
    return key, buf.getvalue()


def inspect(key, clip):
    with sf.SoundFile(io.BytesIO(clip)) as file:
        if file.format != 'MP3' or file.samplerate != RATE or file.channels != 1:
            raise ValueError(f'Not a mono 24 kHz MP3: {key}')
        pcm = file.read(dtype='float32')
    if (not np.isfinite(pcm).all() or len(pcm) < .19 * RATE or np.max(np.abs(pcm)) < .06
            or np.count_nonzero(np.abs(pcm) > .02) < .01 * RATE):
        raise ValueError(f'Check waveform: {key}')
    return len(pcm)


def clips(data, index):
    offset = 0
    for key, (at, size) in index.items():
        if at != offset or size <= 0 or at + size > len(data):
            raise ValueError(f'Invalid range: {key}')
        offset += size
        yield key, data[at:offset]
    if offset != len(data):
        raise ValueError('Unexpected extra bytes in the audio pack')


def verify(prompts, legacy, data, index):
    if list(index) != [k for k in prompts if k not in legacy]:
        raise ValueError('Key set or order does not match the current type cases and shared audio')
    seen = {}

    def checked(key, clip):
        duplicate = seen.setdefault(sha256(clip).digest(), key)
        # Homophones such as 旋律 and 戦慄 may have identical recordings.
        if duplicate != key and (key.endswith(('。', '？'))
                                 or key.rpartition('・')[2] != duplicate.rpartition('・')[2]):
            raise ValueError(f'Identical clips for different readings: {key} and {duplicate}')
        return inspect(key, clip)

    samples = sum(checked(key, clip) for key, clip in clips(data, index))
    shared = 0
    for key in prompts.keys() & legacy.keys():
        path, start, size = legacy[key]
        with path.open('rb') as handle:
            handle.seek(start)
            clip = handle.read(size)
        if start < 0 or size <= 0 or len(clip) != size:
            raise ValueError(f'Invalid shared clip: {key}')
        samples += checked(key, clip)
        shared += 1
    print(f'Checked {len(prompts)} clips ({len(index)} packed, {shared} shared), '
          f'{samples / RATE:.2f}s, {len(data):,} bytes, SHA-256 {sha256(data).hexdigest()}')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, default=DEST, help='Directory for data.pack and index.json')
    cli.add_argument('--batch', type=int, action='append', choices=BATCHES, help='Inspect specific sheets')
    cli.add_argument('--redo', action='append', default=[], help='Force both recordings for one character')
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument('--readings', action='store_true', help='Audit words and their contextual readings')
    modes.add_argument('--verify', action='store_true', help='Validate keys, ranges and decoded MP3 signals')
    modes.add_argument('--incremental', action='store_true', help='Reuse previously recorded keys')
    args = cli.parse_args()
    dest = args.out.resolve()
    numbers = sorted(set(args.batch or BATCHES))
    if args.redo and not args.incremental:
        cli.error('--redo requires --incremental')
    if args.batch and not args.readings and dest == DEST.resolve():
        cli.error('Use --out for partial builds')
    entries = rows(numbers)
    if not args.batch and (set(READ_AS) - {row.glyph for row in entries}
                           or set(LONG) - {row.term for row in entries}):
        raise ValueError('Remove obsolete pronunciation rules')
    prompts = plan(entries, args.readings)
    if args.readings:
        return
    legacy = existing()
    data, manifest = dest / 'data.pack', dest / 'index.json'
    if args.verify:
        verify(prompts, legacy, data.read_bytes(), json.loads(manifest.read_bytes()))
        return

    previous = {}
    if args.incremental and (data.exists() or manifest.exists()):
        previous = dict(clips(data.read_bytes(), json.loads(manifest.read_bytes())))
    todo = {k: v for k, v in prompts.items() if k not in legacy}
    refresh = set(args.redo)
    if refresh - {r.glyph for r in entries}:
        cli.error('Unknown character to refresh')
    for row in entries:
        # A changed reading also invalidates the pronunciation of an unchanged sentence.
        if row.glyph in refresh or (row.key not in previous and row.key not in legacy):
            previous.pop(row.example, None)
        if row.glyph in refresh:
            previous.pop(row.key, None)
    jobs = [(k, v) for k, v in todo.items() if k not in previous]
    print(f'Rendering {len(jobs)} clips, reusing {len(todo)-len(jobs)} and sharing '
          f'{len(prompts)-len(todo)}', flush=True)
    if jobs:
        with TemporaryDirectory(prefix='typecase-tts-') as tmp, chdir(tmp):
            Path('.scratch/clips').mkdir(parents=True)
            with ProcessPoolExecutor(max_workers=2) as workers:
                for i, (key, clip) in enumerate(workers.map(record, jobs, chunksize=3), 1):
                    previous[key] = clip
                    if i % 160 == 0:
                        print(f'Rendered {i}/{len(jobs)}', flush=True)
    pack, index = bytearray(), {}
    for key in todo:
        blob = previous[key]
        index[key] = [len(pack), len(blob)]
        pack.extend(blob)
    verify(prompts, legacy, bytes(pack), index)
    if entries != rows(numbers) or prompts.keys() & existing().keys() != prompts.keys() & legacy.keys():
        raise ValueError('Type cases or shared audio changed while rendering')
    dest.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest) as tmp:
        stage = Path(tmp)
        (stage/data.name).write_bytes(pack)
        (stage/manifest.name).write_bytes(
            (json.dumps(index, ensure_ascii=False, separators=(',', ':'))+'\n').encode('utf8'))
        (stage/data.name).replace(data)
        (stage/manifest.name).replace(manifest)


if __name__ == '__main__':
    main()
