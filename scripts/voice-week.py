"""Compile the 28 week-specific listening exercises to files. No sound device."""
import argparse
from importlib import import_module
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

# Share the existing Open JTalk phoneme frontend, two speaker presets,
# pause mixer, encoder and independent range validation.
audio = import_module('voice-duty')
trial = audio.trial
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'content/weekly'
OUTPUT = ROOT / 'public/weekly-voice'
LEVELS = [(15, 'N5'), (35, 'N4'), (60, 'N3'), (85, 'N2'), (100, 'N1')]
# Only adjust the analyzer input. Visible scripts retain the author's spelling.
READ_AS = {
    41: {'表に': 'おもてに'},
    55: {'箱は空だ': '箱はからだ', '穴が開いてる': '穴があいてる'},
    62: {'翌朝の方が': '翌朝のかたが'},
    80: {'この角から': 'このかどから', '灯りが': 'あかりが'},
    87: {'最後の一行': '最後のイチギョー'},
}
PROBES = {
    3: ['ダレノデスカ'], 6: ['サンジュップン'], 10: ['ナニモ'], 13: ['ツキマシタ', 'ハコンデ'],
    17: ['フッテミテ'], 20: ['アイテイル'], 24: ['チャイロ'], 27: ['ヒトリニヒトツズツ'],
    31: ['アイテル'], 34: ['オワタシニナル'], 38: ['ニマイ'], 41: ['オモテニ', 'ボンオドリ'],
    45: ['カドガオレテル', 'ボクガモッテルヨ'], 48: ['ビーダマ'], 52: ['ショニチ', 'ヒトリアタリ'],
    55: ['ハコワカラダ', 'アナガアイテル'], 59: ['カキヲ'], 62: ['ヨクアサノカタガ'],
    66: ['ホヲヌイナオシタ'], 69: ['カタガミヲ'], 73: ['モーケタモノノ'], 76: ['センニューカン'],
    80: ['コノカドカラ', 'アカリガ'], 83: ['ジュッポン','ワンショー'], 87: ['イチギョー'],
    90: ['イチレツニ'], 94: ['ニマイガサネ'], 97: ['オドロキヲキンジエマセン'],
}


def collect(partial=False):
    texts = {}
    for end in range(7, 99, 7):
        path = SOURCE / f'{end:02d}.json'
        if partial and not path.exists():
            continue
        week = json.loads(path.read_bytes())
        if week['end'] != end or len(week['items']) != 7:
            raise ValueError(f'Invalid week {end}')
        for i in (2, 5):
            item = week['items'][i]
            if item['bank'] != '听力' or item['day'] != end - 6 + i:
                raise ValueError(f'Wrong ordering in week {end}')
            key = f"weekly:{item['day']}"
            lines = item['material']
            if not lines or any(not line or re.search(r'[A-Za-z0-9０-９]', line) for line in lines):
                raise ValueError(f'{key}: use Japanese spelling in all recorded lines')
            texts[key] = lines
    if len(set(map(tuple, texts.values()))) != len(texts):
        raise ValueError('Weekly audio scripts must be distinct')
    return texts


def prepare(key, lines, audit):
    day = int(key.split(':')[-1])
    level = next(k for end, k in LEVELS if day <= end)
    voices = ('A', 'B') if day % 2 else ('B', 'A')
    edits = READ_AS.get(day, {})
    probes = PROBES.get(day, [])
    cues, readings, used = [], [], set()
    mora = 0
    for i, line in enumerate(lines):
        role = voices[i % 2]
        text = line
        for phrase, replacement in edits.items():
            if phrase in text:
                text = text.replace(phrase, replacement)
                used.add(phrase)
        nodes = [n for group in trial.frontend(text) for n in group]
        kana = ''.join(n['pron'] for n in nodes).replace('’', '')
        readings.append(kana)
        mora += sum(n['mora_size'] for n in nodes)
        if audit:
            print(day, role, line, kana, sep='\t')
        gap = 470 if i < len(lines) - 1 else 350
        cues.append(trial.Cue(f'duty-{level}-{role}', text, gap))
    if used != edits.keys():
        raise ValueError(f'{day}: review obsolete substitutions {edits.keys()-used}')
    for expected in probes:
        if not any(expected in line for line in readings):
            raise ValueError(f'{day}: expected {expected}')
    return cues, mora


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument('--readings', action='store_true', help='Inspect pronunciation as text only')
    modes.add_argument('--verify', action='store_true', help='Validate source, timing, frames and levels')
    cli.add_argument('--cache', type=Path, help='Optional temporary encoder cache outside the repository')
    cli.add_argument('--out', type=Path, default=OUTPUT)
    args = cli.parse_args()
    if args.cache and (args.verify or args.readings or args.cache.resolve().is_relative_to(ROOT)):
        cli.error('Use an external cache only when compiling audio')
    texts = collect(args.readings)
    plan = {key: prepare(key, lines, args.readings) for key, lines in texts.items()}
    if args.readings:
        return
    dest = args.out.resolve()
    if len(plan) != 28:
        raise ValueError('Expected two listening tasks per weekly test')
    if args.verify:
        if json.loads((dest / 'texts.json').read_bytes()) != texts:
            raise ValueError('Changed scripts, please rebuild weekly audio')
        audio.validate(plan, (dest / 'data.pack').read_bytes(),
                       json.loads((dest / 'index.json').read_bytes()))
        return
    data, index = audio.build(plan, args.cache)
    audio.validate(plan, data, index)
    if texts != collect():
        raise ValueError('Weekly source changed during compilation')
    dest.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest) as tmp:
        stage = Path(tmp)
        (stage / 'data.pack').write_bytes(data)
        for filename, obj in (('index.json', index), ('texts.json', texts)):
            body = json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n'
            (stage / filename).write_bytes(body.encode('utf8'))
        for filename in ('data.pack', 'index.json', 'texts.json'):
            (stage / filename).replace(dest / filename)


if __name__ == '__main__':
    main()
