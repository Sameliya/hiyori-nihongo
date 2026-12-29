"""Render and verify 17 phone calls and 17 follow-ups from the duty chapters."""
import argparse
from hashlib import sha256
from importlib import import_module
from importlib.metadata import version
import io
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf

# Use the same frontend, PCM mixer, pauses and 24 kHz MP3 encoder as the short
# papers. Register separate role names so the original voice presets never change.
trial = import_module('voice-trial')
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'content/duty'
DEST = ROOT / 'public/duty-voice'
LEVELS = {
    'N5': (.81, ('hakata', 'unzen', 'naha')),
    'N4': (.87, ('kobe', 'nara', 'osaka')),
    'N3': (.93, ('kurashiki', 'aizome', 'hida', 'kanazawa', 'gokayama')),
    'N2': (.98, ('yokohama', 'aomori', 'otaru', 'gunma')),
    'N1': (1.02, ('theatre', 'tokyo')),
}
CHAPTERS = {name: level for level, (_, ids) in LEVELS.items() for name in ids}
for level, (speed, _) in LEVELS.items():
    for role in ('A', 'B'):
        trial.VOICES[f'duty-{level}-{role}'] = (trial.VOICES[role][0], speed)

# Keys below omit the common duty: prefix. Each substitution is local to
# one recording. The visible lines and texts.json always retain the source.
READ_AS = {
    'naha:call': [('ずつ……あ', 'ずつ、あ', 'イチマイズツ、ア')],
    'naha:later': [('二枚ずつ箱に', '二枚ずつ、箱に', 'ニマイズツ、ハコニ')],
    'kobe:call': [('外で録ると', '外でとると', 'ソトデトルト')],
    'nara:call': [
        ('一つかこうか', '一つカコーか', 'ヒトツカコーカ'),
        ('横を向いてる', '横をむいてる', 'ヨコヲムイテル'),
    ],
    'aizome:call': [('「それじゃ、うちで一人でできないよ」って', 'それじゃ、うちで一人でできないよって',
                     'ヒトリデデキナイヨッテ')],
    'aizome:later': [('「それ、ちょっと貸して」って', 'それ、ちょっと貸してって', 'チョットカシテッテ')],
    'kanazawa:call': [('「海が折れちゃった」って', '海が折れちゃったって', 'ウミガオレチャッタッテ')],
    'kanazawa:later': [('「波のかくれんぼ」って', '波のかくれんぼって', 'ナミノカクレンボッテ')],
    'otaru:later': [
        ('「波」', '波', 'ナミノトナリニ'),
        ('「こだま」', 'コダマ', 'コダマデ'),
        ('「ひかり」', 'ヒカリ', 'モーカタホーワヒカリ'),
    ],
    'theatre:call': [
        ('札', 'ふだ', 'オワタシシタフダ'),
        ('初めての方', '初めてのかた', 'ハジメテノカタ'),
        ('ふだの方', 'ふだのかた', 'フダノカタ'),
        ('十分聞こえる', 'じゅうぶん聞こえる', 'ジューブンキコエル'),
        ('回した方', 'まわしたかた', 'マワシタカタ'),
    ],
    'theatre:later': [('照明の方', '照明のかた', 'ショーメーノカタ')],
    'tokyo:later': [('あの子に、って', 'あの子にって', 'アノコニッテ')],
}
PROBES = {
    'hakata:call': ['タナカ', 'キイロイ', 'モーイッポン'],
    'hakata:later': ['シロイフクロ', 'クロイフクロ', 'チチニアゲマス'],
    'unzen:call': ['エハガキ', 'デンワノヨコ'],
    'unzen:later': ['チヨデス', 'ケサ', 'フタツ', 'ヒトツズツ'],
    'naha:call': ['オサラヲニマイ', 'ニマイトモサカナ', 'ベツベツニ'],
    'naha:later': ['ミキデス', 'ケサノチューモン', 'ロクマイ', 'イチマイズツ'],
    'kobe:call': ['トレバ', 'ナカカラアケマス', 'リョーテデ'],
    'kobe:later': ['ニシグチ', 'キタグチ'],
    'nara:call': ['ニンギョー', 'カミノケ', 'テニモタセテ'],
    'nara:later': ['ミギニモリ', 'ヒダリニカワ'],
    'osaka:call': ['ヤマダセンセー', 'ショーテンガイ', 'ウシロカラ'],
    'osaka:later': ['アネトフタリ', 'アイダニ', 'エヲカイタ'],
    'kurashiki:call': ['アオイトヲアケテスズヲ', 'アイズノトキ'],
    'kurashiki:later': ['ナツエデス', 'スズヲアオイトニ', 'テヲタタク'],
    'aizome:call': ['チホデス', 'ナンドミテモ', 'ムスビカタ'],
    'aizome:later': ['ソデガ', 'カタホーダケノクツシタ', 'ムスビカタヲミセテ'],
    'hida:call': ['ケサノシソ', 'ハッパ', 'ハチガ', 'イチマイズツツンデ', 'ジューブン'],
    'hida:later': ['ニジューマイ', 'スッタブンカラ', 'ハチニン', 'イチマイズツ'],
    'kanazawa:call': ['ワタシノジ', 'ソーイウンデス'],
    'kanazawa:later': ['ケサ', 'チチガ'],
    'gokayama:call': ['アシオト', 'トガシマッタラ', 'ジューネンゴ'],
    'gokayama:later': ['カカリ', 'スズ', 'ヒダリテ'],
    'yokohama:call': ['ミダシノアン', 'エサ', 'サカナヤサン'],
    'yokohama:later': ['シチガツ', 'ロクガツ', 'ヒトツキ', 'ソフ'],
    'aomori:call': ['タイコヤ', 'トーサン', 'ゲタ', 'カタホーダケ', 'ジメン'],
    'aomori:later': ['ヤキイモヤ', 'パンヤノマエ', 'コゼニ'],
    'otaru:call': ['シューヘー', 'タンザク', 'フーリン', 'マッシロナ', 'ヒトリガ'],
    'otaru:later': ['ナミノウラニ', 'ニマイトモ', 'ツキノシルシ', 'ノコルイチマイ'],
    'gunma:call': ['ハルエ', 'ゴジブン', 'センポー', 'チチノカワリ'],
    'gunma:later': ['サカヤ', 'ハナヤ', 'ニケン', 'イッケン', 'ソーコ'],
    'theatre:call': ['オノデス', 'ショエンモゴランニナッタカタ', 'アオイフダノカタ', 'シロイフダノカタ',
                     'ソノカタタチ', 'モーイッポー'],
    'theatre:later': ['ケーコ', 'ヤカンガ', 'アカリヲ', 'ナニヲヒロッタ', 'ハヘン'],
    'tokyo:call': ['チョーショクカイ', 'ロクオン', 'オヤカタ', 'ウケウリ', 'テチョーニヒトコト',
                   'テチョーヲヒライテ', 'ヒトコトカコー'],
    'tokyo:later': ['タナカデス', 'イッパイ', 'アサガオ', 'テマエノヒマワリ', 'オクノハチ', 'ミオトシタ'],
}
# Keep returning speakers on the same preset even if they are the second
# person on the call and the sole voice of the following day's message.
FIRST_VOICE = {
    'hakata:call': 'B', 'hakata:later': 'B',
    'unzen:call': 'B', 'naha:call': 'B', 'kobe:later': 'B', 'nara:later': 'B',
    'kurashiki:later': 'B', 'hida:later': 'B',
    'kanazawa:later': 'B', 'gokayama:call': 'B', 'gokayama:later': 'B',
    'aomori:later': 'B', 'otaru:call': 'B', 'theatre:later': 'B', 'tokyo:later': 'B',
}


def source(chapters):
    texts = {}
    for name in chapters:
        item = json.loads((SOURCE / f'{name}.json').read_bytes())
        if item['id'] != name:
            raise ValueError(f'Chapter ID mismatch: {name}')
        for scene in ('call', 'later'):
            key = f'duty:{name}:{scene}'
            lines = item[scene]['script']
            if (not isinstance(lines, list) or not lines or
                    (len(lines) != 1 and (scene == 'later' or len(lines) < 4))):
                raise ValueError(f'{key}: expected a monologue or alternating dialogue')
            for line in lines:
                if (not isinstance(line, str) or line != line.strip() or
                        not re.search('[ぁ-ゖァ-ヺ]', line) or re.search('[\n\rA-Za-zＡ-Ｚａ-ｚ0-9０-９]', line)):
                    raise ValueError(f'{key}: unexpected spoken line: {line!r}')
            if not any(item[scene]['quote'] and item[scene]['quote'] in line for line in lines):
                raise ValueError(f'{key}: evidence no longer matches the speech')
            texts[key] = lines
    if len(set(map(tuple, texts.values()))) != 2 * len(chapters):
        raise ValueError('Duplicate chapter or speech')
    return texts


def prepare(key, lines, audit):
    _, name, scene = key.split(':')
    label = f'{name}:{scene}'
    first = FIRST_VOICE.get(label, 'A')
    if first not in ('A', 'B'):
        raise ValueError(f'{key}: unknown voice')
    voices = (first, 'B' if first == 'A' else 'A')
    edits = READ_AS.get(label, ())
    probes = list(PROBES.get(label, ()))
    spoken = lines.copy()
    for src, dst, probe in edits:
        if not any(src in line for line in spoken):
            raise ValueError(f'{key}: obsolete pronunciation override for {src}')
        spoken = [line.replace(src, dst) for line in spoken]
        probes.append(probe)
    readings, cues = [], []
    mora = 0
    for i, line in enumerate(spoken):
        role = voices[i % 2]
        nodes = [node for group in trial.frontend(line) for node in group]
        kana = ''.join(node['pron'] for node in nodes).replace('’', '')
        if not re.search('[ァ-ヺ]', kana):
            raise ValueError(f'{key}: empty speech at {i + 1}')
        readings.append(kana)
        mora += sum(node['mora_size'] for node in nodes)
        cues.append(trial.Cue(f'duty-{CHAPTERS[name]}-{role}', line, 460 if i < len(lines) - 1 else 350))
        if audit:
            print(label, role, lines[i], kana, sep='\t')
    for probe in probes:
        if not any(probe in line for line in readings):
            raise ValueError(f'{key}: review reading of {probe}')
    return cues, mora


def validate(plan, data, index):
    if list(index) != list(plan):
        raise ValueError('Audio index differs from source keys or order')
    offset, total = 0, 0
    seen = set()
    for key, (at, size) in index.items():
        if at != offset or size <= 600 or at + size > len(data):
            raise ValueError(f'{key}: invalid MP3 byte range')
        offset += size
        blob = data[at:offset]
        digest = sha256(blob).digest()
        if digest in seen:
            raise ValueError(f'{key}: duplicate MP3')
        seen.add(digest)
        with sf.SoundFile(io.BytesIO(blob)) as clip:
            if clip.format != 'MP3' or clip.samplerate != trial.RATE or clip.channels != 1:
                raise ValueError(f'{key}: expected a mono 24 kHz MP3')
            pcm = clip.read(dtype='float32')
        seconds = len(pcm) / trial.RATE
        if seconds < 2 or not np.isfinite(pcm).all() or np.max(np.abs(pcm)) < .07:
            raise ValueError(f'{key}: missing signal')
        if np.max(np.abs(pcm)) >= 1 or np.sqrt(np.mean(pcm ** 2)) < .025:
            raise ValueError(f'{key}: check clipping or sustained level')
        if np.max(np.abs(pcm[:1200])) > .003 or np.max(np.abs(pcm[-3600:])) > .003:
            raise ValueError(f'{key}: check leading or trailing silence')
        active = np.flatnonzero(np.abs(pcm) > .01)
        if np.diff(active, prepend=0, append=len(pcm)).max() > trial.RATE * 1.5:
            raise ValueError(f'{key}: excessive pause')
        rate = plan[key][1] / seconds
        if not 2 < rate < 10.5:
            raise ValueError(f'{key}: check speech duration or source length')
        print(f'{key}  {seconds:.2f}s  {rate:.2f} mora/s  {size:,} bytes')
        total += len(pcm)
    if offset != len(data):
        raise ValueError('Trailing bytes after the final clip')
    print(f'{len(index)} clips, {offset:,} bytes, {total / trial.RATE:.2f}s, SHA-256 {sha256(data).hexdigest()}')


def build(plan, cache):
    index, data = {}, bytearray()
    renderer = (sha256(Path(trial.__file__).read_bytes()).hexdigest(), sf.__libsndfile_version__,
                version('pyopenjtalk-plus'), np.__version__)
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
    for key, (cues, _) in plan.items():
        settings = [(c.text, c.gap_ms, trial.VOICES[c.role]) for c in cues]
        identifier = sha256(json.dumps((renderer, settings)).encode()).hexdigest()
        path = cache / f'{identifier}.mp3' if cache else None
        if path and path.exists():
            clip = path.read_bytes()
        else:
            print('Rendering', key, flush=True)
            clip = trial.render(cues)
            if path:
                path.write_bytes(clip)
        index[key] = [len(data), len(clip)]
        data.extend(clip)
    return bytes(data), index


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--chapter', choices=CHAPTERS, action='append', help='Preview one chapter')
    cli.add_argument('--out', type=Path, default=DEST, help='Destination directory for the three files')
    cli.add_argument('--cache', type=Path, help='Optional temporary reuse directory outside the project')
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument('--verify', action='store_true', help='Compare scripts and decode all byte ranges')
    modes.add_argument('--readings', action='store_true', help='Print original lines and TTS readings')
    args = cli.parse_args()
    if args.chapter and not args.readings and args.out.resolve() == DEST.resolve():
        cli.error('Use --out for a partial preview. The release must contain all 17 chapters.')
    if args.cache and (args.cache.resolve().is_relative_to(ROOT) or args.verify or args.readings):
        cli.error('Use --cache only for rendering, with a temporary directory outside this project.')
    chapters = args.chapter or list(CHAPTERS)
    texts = source(chapters)
    if not args.chapter:
        unknown = (READ_AS.keys() | PROBES.keys() | FIRST_VOICE.keys()) - {k[5:] for k in texts}
        if unknown:
            raise ValueError(f'Unknown recording labels: {sorted(unknown)}')
    plan = {key: prepare(key, lines, args.readings) for key, lines in texts.items()}
    if args.readings:
        return
    output = args.out.resolve()
    if args.verify:
        if texts != json.loads((output / 'texts.json').read_bytes()):
            raise ValueError('Recorded lines differ from the source. Rebuild the duty audio.')
        validate(plan, (output / 'data.pack').read_bytes(), json.loads((output / 'index.json').read_bytes()))
        return
    data, index = build(plan, args.cache)
    validate(plan, data, index)
    if texts != source(chapters):
        raise ValueError('Lines changed during synthesis. Rebuild before publishing.')
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as tmp:
        stage = Path(tmp)
        (stage / 'data.pack').write_bytes(data)
        for filename, obj in (('index.json', index), ('texts.json', texts)):
            body = json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n'
            (stage / filename).write_bytes(body.encode('utf8'))
        for filename in ('data.pack', 'index.json', 'texts.json'):
            (stage / filename).replace(output / filename)


if __name__ == '__main__':
    main()
