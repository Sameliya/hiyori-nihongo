"""Render supplemental Japanese MP3s and aligned ruby with the project's local workflow."""
import argparse
from contextlib import chdir
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
import io
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import pyopenjtalk as jt
import soundfile as sf
from sudachipy import dictionary

from voice import render

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/travel-voice'


def sources():
    # Resolve the actual exported strings (including escapes) without parsing TypeScript with regex.
    query = """
    import { chapters } from './src/story/chapters.ts'
    import { bundles } from './src/advanced/vocabulary.ts'
    console.log(JSON.stringify({
      letters: chapters.map(({ id, start, letter }) => ({ id, start, letter })),
      words: bundles.flatMap(b => b.terms.map(({term, reading, example}) => ({term, reading, example})))
    }))
    """
    result = json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module', '-e', query], cwd=ROOT
    ))

    result['examples'] = json.loads((ROOT/'content/glossary-examples.json').read_text(encoding='utf8'))
    return result

# Restrict pronunciation fixes to the letter where that sense of the word occurs.
# Preserve the published text exactly as the audio lookup key.
READ_AS = {
    'kobe': {'タワーの下': 'タワーのした'},
    'aizome': {'この札': 'このふだ'},
    'hida': {'宿の分': '宿のぶん'},
    'gokayama': {'店の方': '店のかた', '話していた方': '話していたかた'},
    'aomori': {'しか入れません': 'しかはいれません'},
    'otaru': {'係の方': '係のかた'},
    'theatre': {'席の方': '席のかた'},
    'tokyo': {'あの方': 'あのかた', 'その方': 'そのかた', '何でしょう': 'なんでしょう'},
}
# Open JTalk's surface pronunciation uses ー for long vowels and ’ for devoicing.
CHECKS = {
    'hakata': 'ロクジ シチジ イッパイ フタツ ギョーザワシチジニヒトサラ',
    'unzen': 'ヨルクジ イリグチ',
    'naha': 'ゲンカン テンジシツ',
    'kobe': 'サンジ タワーノシタ',
    'nara': 'アトヒトリ ゴヒャクエン',
    'osaka': 'ヤマダセンセー イチジハン ヒガシグチ',
    'kurashiki': 'ヤナギ ハシヲヒトツ フルホンヤ',
    'aizome': 'ナンボン ニマイ イモートノホーニコノフダ',
    'hida': 'イッポン フタツ ヤドノブン シソノハ サンマイ',
    'kanazawa': 'ベッカン コーニュービ フツカカン',
    'gokayama': 'ミセノカタ イロリ ハナシテイタカタ',
    'yokohama': 'モトエキチョー クロニゴー ソフノヒトコト',
    'aomori': 'キタグチ ネブタ カドヲマガル ハシノシタ カカリノモノシカハイレマセン',
    'otaru': 'フーリン サンバシ ジョーセンケン カカリノカタ',
    'gunma': 'タメシズリ フタリ ナンニン ジューブン',
    'theatre': 'オフタリ セキノカタカラ セキノカタニ ニマイ イチマイ カタガタ',
    'tokyo': 'タナカセンセーエ アノカタガ チズノハシ ナンデショー アノカタワ ソノカタガ リン',
    '心細い': 'ヤマミチ ココロボソイ',
    'ずばり': 'ヒトクチ カクシアジ',
    '根本': 'ナンノタメニ ミセヲヒライタ コンポン',
    '専念': 'イチネンカン シューギョーニセンネン',
}


def word_prompt(term, reading):
    target = ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c for c in reading)
    morae = len(re.sub('[ァィゥェォャュョヮ]', '', target))
    for text in (term, target, reading):
        nodes = jt.run_frontend(text)
        if (nodes and ''.join(n['read'] for n in nodes) == target
                and sum(n['mora_size'] for n in nodes) == morae
                and all(n['chain_flag'] != 0 for n in nodes[1:])):
            return {'text': text, 'pitch': -2, 'speed': .91}
    raise ValueError(f'Check word reading: {term} ({reading})')


def pronunciation(text):
    # Split at the same boundaries as voice.render to catch context-sensitive readings.
    lines = re.findall(r'[^。！？\n]+[。！？]*', text)
    return ''.join(n['pron'] for line in lines if re.search(r'\w', line)
                   for n in jt.run_frontend(line)).replace('’', '')


def plan(items, extra, show):
    existing = {key for path in (ROOT / 'src/data').glob('voice-*.json')
                for key in json.loads(path.read_text(encoding='utf-8-sig'))}
    prompts = {}

    def add(key, item, label, checks=''):
        if not key.strip() or key in prompts or key in existing:
            raise ValueError(f'Empty or duplicate audio key: {key!r}')
        actual = pronunciation(item['text'])
        for part in checks.split():
            if part not in actual:
                raise ValueError(f'{label}: missing pronunciation {part} in {actual}')
        if show:
            print(label, actual)
        prompts[key] = item

    for word in items['words']:
        term, reading = word['term'], word['reading']
        key = term + '・' + reading
        if key not in existing:
            add(key, word_prompt(term, reading), key)
    words = len(prompts)
    for ch in items['letters']:
        name, day, raw = ch['id'], ch['start'], ch['letter']
        text = raw
        for source, target in READ_AS.get(name, {}).items():
            if source not in raw:
                raise ValueError(f'{name}: review obsolete replacement {source}')
            text = text.replace(source, target)
        speed = next(s for end, s in [(15, .85), (35, .9), (60, .97), (85, 1), (100, 1.045)]
                     if day <= end)
        add(raw, {'text': text, 'pitch': -2, 'speed': speed}, name, CHECKS.get(name, ''))
    # Append examples after the original clips to keep their byte offsets stable.
    examples = 0
    for word in items['words']:
        raw, label = word['example'], word['term']
        if raw not in existing and raw not in prompts:
            add(raw, {'text': raw, 'pitch': -2, 'speed': .94}, label, CHECKS.get(label, ''))
            examples += 1
    for key, sample in items['examples'].items():
        if 'spoken' in sample:
            add(sample['example'], {'text': sample['spoken'], 'pitch': -2, 'speed': .96},
                key, sample['expect'])
        elif sample['example'] not in existing:
            raise ValueError('Missing previously recorded example: ' + key)
    for path in extra:
        for key, entry in json.loads(path.read_text(encoding='utf-8-sig')).items():
            item = {'text': entry} if isinstance(entry, str) else dict(entry)
            add(key, item, key, item.pop('expect', ''))
    print(f"{words} missing words, {len(items['letters'])} letters, "
          f"{examples} examples, {len(prompts)} total clips")
    return prompts


def annotations(items, prompts):
    # Reuse the dictionary's Sudachi segmentation and orthography / sound checks.
    spec = spec_from_file_location('examples', ROOT / 'scripts/example-voices.py')
    examples = module_from_spec(spec)
    spec.loader.exec_module(examples)
    tokenizer = dictionary.Dictionary().tokenizer()
    examples.RULES.update({
        '山道': 'やまみち', '修業': 'しゅうぎょう', '餃子': 'ぎょうざ',
        '購入日': 'こうにゅうび', '田中': 'たなか', '山田': 'やまだ',
        'お茶': 'おちゃ', 'お風呂': 'おふろ', '六時': 'ろくじ', '三時': 'さんじ',
        '五百円': 'ごひゃくえん', '二号': 'にごう', '一枚': 'いちまい', '二枚': 'にまい',
        '三枚': 'さんまい', '一年間': 'いちねんかん', '当番表': 'とうばんひょう',
    })
    for scope in ('店の方', '話していた方', '係の方', '前の席の方', '後ろの席の方', 'あの方', 'その方'):
        examples.CONTEXT[scope] = ('方', 'かた')
    examples.CONTEXT.update({
        'しか入れません': ('入れ', 'はいれ', '入る'),
        'この札': ('札', 'ふだ'),
        '明日の当番': ('明日', 'あした'),
    })
    rows = [(ch['letter'], '', '') for ch in items['letters']]
    rows.extend((w['example'], w['term'], w['reading']) for w in items['words'])
    examples.CONTEXT.update({
        '説明を持ち得る': ('得る','うる'),
        'サービスは行って': ('行っ','おこなっ','行う'),
        '夜市を月に': ('夜市','よいち'),
    })
    rows.extend((ex['example'], '', '') for ex in items['examples'].values() if 'spoken' in ex)
    ruby = {}
    for text, term, reading in rows:
        parts = examples.segment(text, term, reading, tokenizer)
        if ''.join(p[0] for p in parts) != text:
            raise ValueError(f'Tokenization changed the text: {text}')
        for part in parts:
            if not 1 <= len(part) <= 3 or not part[0]:
                raise ValueError(f'Invalid segment: {part}')
            if examples.KANJI.search(part[0]) and (
                len(part) < 2 or not re.fullmatch('[ぁ-ゖー]+', part[1])
            ):
                raise ValueError(f'Missing kanji reading: {part}')
        if term and not any(p[0] == term or (len(p) == 3 and p[2] == term) for p in parts):
            raise ValueError(f'Example lost the lookup target: {term}')
        written = examples.surface(parts, phonetic=True)
        spoken = pronunciation(prompts[text]['text'] if text in prompts else text)
        if not examples.agrees(written, spoken):
            raise ValueError(f'Check reading for {text}: {written} / {spoken}')
        ruby[text] = parts
    print(f'{len(ruby)} annotated texts, {sum(map(len, ruby.values()))} segments')
    return ruby


def check(pack, index, prompts):
    if list(index) != list(prompts):
        raise ValueError('Audio manifest does not match current sources')
    offset = 0
    seconds = 0
    for key, (at, size) in index.items():
        if at != offset or size <= 0 or at + size > len(pack):
            raise ValueError(f'Invalid byte range for {key}')
        pcm, sr = sf.read(io.BytesIO(pack[at:at + size]), dtype='float32')
        if (sr != 24000 or pcm.ndim != 1 or len(pcm) < .19 * sr
                or not np.isfinite(pcm).all() or np.max(np.abs(pcm)) < .07):
            raise ValueError(f'Invalid decoded audio for {key}')
        seconds += len(pcm) / sr
        offset += size
    if offset != len(pack):
        raise ValueError('Trailing bytes in audio pack')
    print(f'{offset:,} bytes, {seconds:.2f} seconds, SHA-256 {sha256(pack).hexdigest()}')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--extra', type=Path, action='append', default=[], help='Additional voice JSON')
    cli.add_argument('--out', type=Path, default=DEST, help='Directory for data.pack, index.json and ruby.json')
    cli.add_argument('--readings', action='store_true', help='Print the pronunciation audit')
    cli.add_argument('--verify', action='store_true', help='Inspect the existing files without rendering')
    args = cli.parse_args()
    items = sources()
    prompts = plan(items, args.extra, args.readings)
    ruby = annotations(items, prompts)
    data, manifest = args.out / 'data.pack', args.out / 'index.json'
    readings = args.out / 'ruby.json'
    if args.verify:
        check(data.read_bytes(), json.loads(manifest.read_text(encoding='utf8')), prompts)
        if json.loads(readings.read_text(encoding='utf8')) != ruby:
            raise ValueError('Ruby data does not match current sources')
        return
    index, pack = {}, bytearray()
    # voice.py caches paths relative to the working directory. Isolate authoring caches.
    with TemporaryDirectory() as tmp, chdir(tmp):
        Path('.scratch/clips').mkdir(parents=True)
        for key, blob in map(render, prompts.items()):
            index[key] = [len(pack), len(blob)]
            pack.extend(blob)
    check(pack, index, prompts)
    args.out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out) as staging:
        pairs = [
            (data, pack),
            (manifest, (json.dumps(index, ensure_ascii=False, indent=2) + '\n').encode()),
            (readings, (json.dumps(ruby, ensure_ascii=False, separators=(',', ':')) + '\n').encode()),
        ]
        for dest, payload in pairs:
            (Path(staging) / dest.name).write_bytes(payload)
        for dest, _ in pairs:
            (Path(staging) / dest.name).replace(dest)


if __name__ == '__main__':
    main()
