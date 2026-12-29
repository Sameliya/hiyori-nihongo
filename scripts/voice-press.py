"""Render and verify the 240 local news and proofreading clips in public/press-voice."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from contextlib import chdir
from hashlib import sha256
import io
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

for var in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ[var] = '1'

import numpy as np
import pyopenjtalk as jt
import soundfile as sf
from voice import render

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/press-voice'
RATE = 24_000

# A number identifies one note in publication order. "a" is the proof, "b" is
# the new context. Each tuple holds visible text, TTS input and a reading probe.
# Only the TTS input changes. Never replace pieces of the public index key.
READ_AS = {
    '1a': [('市場', 'いちば', 'イチバノマエ')],
    '3a': [('港の市場', '港のいちば', 'ミナトノイチバ')],
    '3b': [('会場で描いた', '会場でかいた', 'カイジョーデカイタ')],
    '7a': [('今週中', 'こんしゅうじゅう', 'コンシュージュー')],
    '8a': [('林が', 'リンが', 'リンガイッケン')],
    '12a': [('予約した方', '予約したかた', 'ヨヤクシタカタ')],
    '21b': [('誰の声か', '誰のこえか', 'ダレノコエカ')],
    '23a': [('同じ人', '同じひと', 'オナジヒト')],
    '26a': [('手書きの表', '手書きのヒョー', 'テガキノヒョー')],
    '29a': [('何も', 'なにも', 'ナニモナイ')],
    '39a': [('入れるものなら', 'はいれるものなら', 'ハイレルモノナラ')],
    '41a': [('五十八分', 'ごじゅうはっぷん', 'ゴジゴジューハップン')],
    '45a': [('何より', 'なにより', 'ナニヨリ')],
    '56a': [('いくら箱', 'いくらハコ', 'イクラハコ')],
    '57a': [('何度か', 'なんどか', 'ナンドカ')],
    '59a': [('この訳', 'このやく', 'コノヤクノ'), ('一行を', 'イチギョーを', 'イチギョーヲ')],
    '60b': [('何時間', 'なんじかん', 'ナンジカン')],
    '69b': [('中から', 'なかから', 'ナカカラ')],
    '73b': [('空の皿', 'からの皿', 'カラノサラ')],
    '86b': [('一人で描いた', '一人でかいた', 'ヒトリデカイタ')],
    '88b': [('十名の方', '十名のかた', 'ジューメーノカタ')],
    '92a': [('稽古場', 'ケーコバ', 'ケーコバ')],
    '92b': [('逆に描く', '逆にかく', 'ギャクニカク')],
    '97a': [('林さん', 'リンさん', 'リンサン')],
    '103a': [('書いた札', '書いたふだ', 'カイタフダ')],
    '103b': [('花の絵を描いた', '花の絵をかいた', 'エヲカイタ')],
    '106a': [('銅版画展', 'どうはんがてん', 'ドーハンガテン')],
    '107a': [('小晴', 'ハル', 'ハルガマエアシ')],
    '109a': [('印刷に回そう', '印刷にまわそう', 'インサツニマワソー')],
    '114b': [('日記帳', 'ニッキチョー', 'ニッキチョー')],
    '115a': [('何人', 'なんにん', 'ナンニン')],
    '115b': [('何より', 'なにより', 'ナニヨリ')],
    '117a': [('描いてない', 'かいてない', 'カイテナイ')],
    '120b': [('最初の一節', '最初のひとふし', 'サイショノヒトフシ')],
}
PROBES = {
    '1a': ['イツカカン'], '1b': ['ニヒャクメートル'],
    '2b': ['イチネン', 'サンカゲツ', 'イチビン'], '3b': ['ヒトリイチマイ'],
    '8a': ['ミオ'], '17a': ['イッテンゴバイ'], '17b': ['ヨニンブン'],
    '19a': ['カマクラ'], '21b': ['イッショーセツ'], '23a': ['サンニン'],
    '34a': ['アオモリ'], '38a': ['キョージュー', 'ヒトハコ'],
    '41a': ['ニフン', 'ロクジ'], '44a': ['チナツサン'], '46a': ['エキマエヒロバ'],
    '54a': ['シューヘー'], '63a': ['ゴガツ', 'オタル', 'ロクガツ', 'アサヒカワ',
                                      'シチガツ', 'ハコダテ'],
    '71b': ['サンゾク'], '77a': ['シモキタザワ', 'ハチジュッサイ'],
    '87a': ['センダイ', 'フタリ', 'オーサカ'], '87b': ['ヨジ'],
    '90b': ['ナガサキ', 'コーベ', 'カナザワ', 'トーキョー'],
    '93a': ['ロクジュッサイ', 'シモキタザワ'], '96a': ['サンギョー'],
    '99b': ['カンダ'], '110a': ['イチニチ'], '118a': ['リンサン'], '120a': ['リンサン'],
}


def source():
    query = """
    import { papers } from './content/press/index.ts'
    console.log(JSON.stringify(papers.map(p => [p.day, p.notes.map(({proof,news}) => {
      if (proof[0].split('＿＿').length !== 2) throw Error('Invalid blank in ' + proof[0])
      return [proof[0].replace('＿＿',proof[1]), news[0]]
    })])))
    """
    rows = json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module', '-e', query], cwd=ROOT))
    if [day for day, _ in rows] != list(range(61, 101)):
        raise ValueError('Expected the 40 issues in order, from station 61 to 100')
    result = {}
    for day, notes in rows:
        if len(notes) != 3:
            raise ValueError(f'Expected three notes at station {day}')
        for i, pair in enumerate(notes, 1):
            for suffix, text in zip('ab', pair, strict=True):
                if not text.strip() or '＿' in text or '\n' in text:
                    raise ValueError(f'Invalid text: {text!r}')
                result[f'{3 * (day - 61) + i}{suffix}'] = text
    if len(set(result.values())) != 240:
        raise ValueError('The 240 original Japanese keys must be unique')
    return result


def prompt(label, text, audit=False):
    spoken = text
    probes = list(PROBES.get(label, ()))
    for original, replacement, expected in READ_AS.get(label, ()):
        if original not in spoken:
            raise ValueError(f'{label}: outdated reading rule for {original!r}')
        spoken = spoken.replace(original, replacement)
        probes.append(expected)
    # Keep "what" and proper names independent of model-based disambiguation.
    if re.search('何|林|小晴', spoken):
        raise ValueError(f'{label}: check the new name or counter before rendering')
    # Mirror voice.render's sentence boundaries, including dialogue punctuation.
    sentences = [s for s in re.findall(r'[^。！？\n]+[。！？]*', spoken)
                 if re.search('[一-龯々ぁ-ゖァ-ヺa-zA-Z0-9０-９]', s)]
    nodes = [jt.run_frontend(s) for s in sentences]
    kana = ''.join(n['pron'] for group in nodes for n in group).replace('’', '')
    if not nodes or not all(nodes) or not re.search('[ァ-ヺ]', kana):
        raise ValueError(f'{label}: empty spoken sentence')
    for probe in probes:
        if probe not in kana:
            raise ValueError(f'{label}: missing {probe} in {kana}')
    if audit:
        print(label, text, kana, sep='\t')
    return {'text': spoken, 'pitch': -2, 'speed': .96}


def decode(pack, index, expected=None):
    if expected is not None and list(index) != list(expected):
        raise ValueError('Audio keys or order differ from the current edition')
    clips, end, durations = {}, 0, []
    for text, (start, length) in index.items():
        if start != end or length < 600 or start + length > len(pack):
            raise ValueError(f'Invalid byte range: {text}')
        end += length
        blob = pack[start:end]
        with sf.SoundFile(io.BytesIO(blob)) as clip:
            if clip.format != 'MP3' or clip.samplerate != RATE or clip.channels != 1:
                raise ValueError(f'Expected a mono 24 kHz MP3: {text}')
            pcm = clip.read(dtype='float32')
        if len(pcm) < RATE or not np.isfinite(pcm).all() or np.max(np.abs(pcm)) < .07:
            raise ValueError(f'Check audio levels or duration: {text}')
        clips[text] = blob
        durations.append(len(pcm) / RATE)
    if not clips or end != len(pack) or len(set(clips.values())) != len(clips):
        raise ValueError('Empty, duplicate, or unindexed audio')
    if expected is not None:
        print(f'{len(clips)} clips, {end:,} bytes, {sum(durations):.2f}s '
              f'({min(durations):.2f}–{max(durations):.2f}s), SHA-256 {sha256(pack).hexdigest()}')
    return clips


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, default=DEST, help='Directory for index.json and data.pack')
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument('--readings', action='store_true', help='Print source text and kana, without writing audio')
    modes.add_argument('--verify', action='store_true', help='Check the release keys and decode every clip')
    modes.add_argument('--incremental', action='store_true', help='Reuse the existing MP3s by source text')
    cli.add_argument('--redo', action='append', default=[], help='Refresh a reading by note label, e.g. 8a')
    args = cli.parse_args()
    rows = source()
    if args.redo and not args.incremental:
        cli.error('--redo requires --incremental')
    unknown = (set(READ_AS) | set(PROBES) | set(args.redo)) - rows.keys()
    if unknown:
        cli.error(f'Unknown labels: {sorted(unknown)}')
    plan = {text: prompt(label, text, args.readings) for label, text in rows.items()}
    if args.readings:
        return
    dest = args.out.resolve()
    data, manifest = dest / 'data.pack', dest / 'index.json'
    if args.verify:
        decode(data.read_bytes(), json.loads(manifest.read_bytes()), plan)
        return
    old = {}
    if args.incremental and (data.exists() or manifest.exists()):
        old = decode(data.read_bytes(), json.loads(manifest.read_bytes()))
    redo = {rows[k] for k in args.redo}
    tasks = [(key, spec) for key, spec in plan.items() if key not in old or key in redo]
    print(f'Rendering {len(tasks)} clips, reusing {len(plan) - len(tasks)}', flush=True)
    if tasks:
        # voice.render keeps its internal cache relative to cwd. Never touch
        # the main course cache, and keep at most two synthesis workers active.
        with TemporaryDirectory(prefix='press-clips-') as temp, chdir(temp):
            Path('.scratch/clips').mkdir(parents=True)
            with ProcessPoolExecutor(max_workers=2) as workers:
                for i, (text, audio) in enumerate(workers.map(render, tasks), 1):
                    old[text] = audio
                    if i % 40 == 0:
                        print('Rendered', i, 'of', len(tasks), flush=True)
    pack, index = bytearray(), {}
    for text in plan:
        clip = old[text]
        index[text] = [len(pack), len(clip)]
        pack.extend(clip)
    decode(bytes(pack), index, plan)
    if rows != source():
        raise ValueError('The source changed during rendering. Re-run before publishing.')
    dest.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest) as temp:
        stage = Path(temp)
        (stage / data.name).write_bytes(pack)
        (stage / manifest.name).write_bytes(
            (json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf8'))
        (stage / data.name).replace(data)
        (stage / manifest.name).replace(manifest)


if __name__ == '__main__':
    main()
