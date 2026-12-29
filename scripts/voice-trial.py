"""Build a local, independently seekable MP3 for each original short-paper hearing."""
import argparse
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import pyopenjtalk as jt
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/trial-voice'
PAPERS = ('archive', 'design', 'press', 'harvest', 'museum', 'residency')
KINDS = ('課題', '要点', '概要', '応答', '応答', '統合')
NUMBERS = ('いち。', 'に。', 'さん。', 'よん。')
# Pitch relative to Mei (semitones), then playback-independent synthesis speed.
VOICES = {'A': (-1.2, 1.025), 'B': (-4.6, .98), 'narrator': (-2.7, .96)}
RATE = 24000

# Changes are scoped to an individual hearing. Only synthesis sees these spellings.
READ_AS = {
    'trial:archive:2': {'行き来': 'ゆきき'},
    'trial:design:1': {'同じ物': '同じもの'},
    'trial:press:0': {'値段の札': '値段のふだ'},
    'trial:press:1': {'録った': 'とった'},
    'trial:harvest:3': {'何度も通った': '何度もかよった'},
    'trial:harvest:4': {'棚が空く': '棚があく'},
    'trial:harvest:5': {'バスが入れない': 'バスがはいれない', '五分': 'ごふん'},
    'trial:museum:2': {'館でやった': 'かんでやった'},
    'trial:residency:2': {'描き込まなかった': 'かきこまなかった'},
    'trial:residency:5': {'午前に回そう': '午前にまわそう'},
}
PROBES = {
    'trial:archive:1': ['イチレツ'],
    'trial:archive:2': ['ユキキ'],
    'trial:design:1': ['オナジモノ', 'リユーワナンデスカ'],
    'trial:design:5': ['モーイッキャク'],
    'trial:press:0': ['ネダンノフダ'],
    'trial:press:1': ['ソバデトッタ'],
    'trial:harvest:0': ['ニコヲイッコ', 'ハンコッテ', 'ヒャクマイ'],
    'trial:harvest:3': ['ナンドモカヨッタ'],
    'trial:harvest:4': ['タナガアク'],
    'trial:harvest:5': ['バスガハイレナイ', 'ゴフンホド', 'ゴフンナラ'],
    'trial:museum:1': ['ナフダ'],
    'trial:museum:2': ['カンデヤッタ'],
    'trial:residency:2': ['ヒトッコヒトリカキコマナカッタ'],
    'trial:residency:5': ['ゴゼンニマワソー'],
}


@dataclass(frozen=True)
class Cue:
    role: str
    text: str
    gap_ms: int
    number: bool = False


def sequence(q):
    """The short reply exercise hides its options, so their order must never change."""
    response = q['kind'] == '応答'
    lines = q['script']
    if not lines or (response and len(lines) != 1):
        raise ValueError(f"Unexpected script length: {q['ask']}")
    if len(q['options']) != 4 or len(set(q['options'])) != 4:
        raise ValueError(f"Invalid options: {q['ask']}")
    if not response:
        yield Cue('narrator', q['ask'], 850)
    for i, (role, text) in enumerate(lines):
        yield Cue(role, text, 850 if i == len(lines) - 1 else 460)
    yield Cue('narrator', q['ask'], 760 if response else 350)
    if response:
        reply = 'A' if lines[0][0] == 'B' else 'B'
        for i, (number, option) in enumerate(zip(NUMBERS, q['options'], strict=True)):
            yield Cue('narrator', number, 320, number=True)
            yield Cue(reply, option, 870 if i < 3 else 350)


def papers(names):
    query = """
    for (const name of process.argv.slice(1)) {
      const {packet} = await import('./content/trial/' + name + '.ts')
      console.log(JSON.stringify({id:packet.id, listening:packet.listening}))
    }
    """
    lines = subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module', '-e', query, *names], cwd=ROOT
    ).splitlines()
    result, texts = {}, {}
    for name, line in zip(names, lines, strict=True):
        paper = json.loads(line)
        if not paper['id'] or tuple(q['kind'] for q in paper['listening']) != KINDS:
            raise ValueError(f'Check listening order in {name}')
        for i, q in enumerate(paper['listening']):
            key = f"trial:{paper['id']}:{i}"
            if key in result:
                raise ValueError(f'Duplicate audio key: {key}')
            texts[key] = {'ask': q['ask'], 'script': q['script']}
            if q['kind'] == '応答':
                texts[key]['options'] = q['options']
            cues = list(sequence(q))
            for cue in cues:
                if cue.role not in VOICES or not cue.text.strip() or re.match('[ABＡＢ][:：]', cue.text):
                    raise ValueError(f'{key} invalid speech cue: {cue}')
            result[key] = cues
    return result, texts


@lru_cache(maxsize=256)
def frontend(text):
    # Run one grammatical sentence at a time, as in scripts/voice.py.
    lines = re.findall(r'[^。！？\n]+[。！？]*', text)
    groups = [jt.run_frontend(line, predict_nani=False) for line in lines if re.search(r'\w', line)]
    if not groups or not all(groups):
        raise ValueError(f'No speech in {text!r}')
    return groups


def prepare(key, cues, audit):
    edits = READ_AS.get(key, {})
    used = set()
    planned = []
    readings = []
    for cue in cues:
        spoken = cue.text.replace('何ですか', 'なんですか')
        for src, target in edits.items():
            if src in spoken:
                spoken = spoken.replace(src, target)
                used.add(src)
        kana = ''.join(n['pron'] for nodes in frontend(spoken) for n in nodes).replace('’', '')
        readings.append(kana)
        if audit:
            print(key, cue.role, cue.text, kana, sep='\t')
        planned.append(Cue(cue.role, spoken, cue.gap_ms, cue.number))
    if used != set(edits):
        raise ValueError(f'{key} outdated pronunciations: {set(edits) - used}')
    for probe in PROBES.get(key, []):
        if not any(probe in reading for reading in readings):
            raise ValueError(f'{key}: review pronunciation of {probe}')
    return planned


@lru_cache(maxsize=32)
def speech(role, text, number):
    # Keep the project's 48 kHz synthesis, normalization and downsampling filter.
    # Work with PCM until the entire hearing is assembled to avoid double MP3 encoding.
    pitch, speed = VOICES[role]
    if number:
        speed = .84
    pieces = []
    for nodes in frontend(text):
        wave, rate = jt.synthesize(jt.make_label(nodes), speed=speed, half_tone=pitch)
        if rate != RATE * 2 or not wave.size:
            raise ValueError(f'Unexpected synthesizer output: {text}')
        wave = wave / max(1, np.max(np.abs(wave)))
        active = np.flatnonzero(np.abs(wave) > .003)
        if not active.size:
            raise ValueError(f'Silent line: {text}')
        if pieces:
            pieces.append(np.zeros(round(.35 * RATE), np.float32))
        clip = np.convolve(wave, [.05, .24, .42, .24, .05], mode='same')[::2]
        pieces.append((.94 * clip[active[0] // 2:active[-1] // 2 + 1]).astype('float32'))
    return np.concatenate(pieces)


def render(cues):
    parts = [np.zeros(round(.12 * RATE), np.float32)]
    for cue in cues:
        parts.append(speech(cue.role, cue.text, cue.number))
        parts.append(np.zeros(round(cue.gap_ms * RATE / 1000), np.float32))
    out = io.BytesIO()
    sf.write(out, np.concatenate(parts), RATE, format='MP3', compression_level=.73)
    return out.getvalue()


def validate(plan, pack, index):
    if list(index) != list(plan):
        raise ValueError('Audio keys or order differ from the source papers')
    offset = 0
    total = 0
    for key, (at, size) in index.items():
        if at != offset or size <= 0 or at + size > len(pack):
            raise ValueError(f'{key}: invalid offset or size')
        pcm, sr = sf.read(io.BytesIO(pack[at:at + size]), dtype='float32')
        if (sr != RATE or pcm.ndim != 1 or not np.isfinite(pcm).all()
                or np.max(np.abs(pcm)) < .07 or len(pcm) < sr * 4):
            raise ValueError(f'{key}: invalid decoded signal')
        print(f'{key}  {len(pcm) / sr:.2f}s  {size:,} bytes')
        total += len(pcm)
        offset += size
    if offset != len(pack):
        raise ValueError('Unexpected trailing bytes')
    print(f'{len(index)} clips, {offset:,} bytes, {total / RATE:.2f}s, SHA-256 {sha256(pack).hexdigest()}')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--packet', choices=PAPERS, action='append', help='Preview selected papers')
    cli.add_argument('--out', type=Path, default=DEST, help='Directory for data.pack and index.json')
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument('--readings', action='store_true', help='Print the script and pronunciations only')
    modes.add_argument('--verify', action='store_true', help='Check all byte ranges and decode every MP3')
    args = cli.parse_args()
    if args.packet and not args.readings and args.out.resolve() == DEST.resolve():
        cli.error('Use --out for a partial preview. The release must contain all six papers.')
    prompts, texts = papers(args.packet or PAPERS)
    plan = {key: prepare(key, cues, args.readings) for key, cues in prompts.items()}
    if args.readings:
        return
    data, manifest, scripts = (args.out / name for name in ('data.pack', 'index.json', 'texts.json'))
    if args.verify:
        if texts != json.loads(scripts.read_bytes()):
            raise ValueError('The recorded scripts no longer match the source papers')
        validate(plan, data.read_bytes(), json.loads(manifest.read_bytes()))
        return
    index, pack = {}, bytearray()
    for key, cues in plan.items():
        clip = render(cues)
        index[key] = [len(pack), len(clip)]
        pack.extend(clip)
    validate(plan, pack, index)
    args.out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out) as tmp:
        staging = Path(tmp)
        (staging / data.name).write_bytes(pack)
        (staging / manifest.name).write_bytes((json.dumps(index, indent=2) + '\n').encode())
        (staging / scripts.name).write_bytes(
            (json.dumps(texts, ensure_ascii=False, separators=(',', ':')) + '\n').encode()
        )
        (staging / data.name).replace(data)
        (staging / manifest.name).replace(manifest)
        (staging / scripts.name).replace(scripts)


if __name__ == '__main__':
    main()
