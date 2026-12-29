"""Build and verify the free-practice clips and 55-minute editions of N1B and N1C."""
import argparse
from dataclasses import dataclass
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import pyopenjtalk as jt
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/reserve-voice'
PAPERS = ('N1B', 'N1C')
RATE = 24_000
TOTAL = 55 * 60 * RATE
# Pitch relative to HTS Voice Mei in semitones and synthesis speed.
VOICES = {'A': (-.8, .97), 'B': (-5, .92), 'narrator': (-2.7, .955), 'number': (-2.7, .84)}
NUMBERS = 'いち に さん よん ご ろく なな はち きゅう じゅう じゅういち'.split()
NARRATION = {
    'start': 'これから、ひよりにほんごの聴解練習を始めます。音声は一度しか流れません。答えは画面で一つずつ選んでください。',
    '任务理解': '問題いち。まず、質問を聞いてください。そのあと、会話を聞いて、誰が、次に何をするか、選んでください。',
    '要点理解': '問題に。最初に質問を聞いて、選択肢に目を通してください。そのあと、会話を聞いて、答えを一つ選んでください。',
    '概要理解': '問題さん。まず、話を聞いてください。それから、質問と四つの選択肢を聞いて、答えを一つ選んでください。',
    '即时应答': '問題よん。最初のひとことを聞いたあとで、三つの返事を聞きます。その中から、最も自然な返事を一つ選んでください。',
    '综合理解': '問題ご。長い会話を聞いて、質問に答えてください。条件や、それぞれの人の考えに注意して聞いてください。メモを取ってもかまいません。',
    'shared': 'にばん。この会話には、質問が二つあります。会話を最後まで聞いてから、それぞれの質問に答えてください。',
    'first': '一つ目の質問です。',
    'second': '二つ目の質問です。',
    'close': 'これで聴解の問題はすべて終わりました。最後に、選んだ答えの番号を確かめてください。',
}

# Each entry is (surface, synthesis spelling, expected pronunciation). Key by the
# exact utterance so a homograph elsewhere retains its own contextual reading.
READ_AS = {
    'item:7': [('はちばん', '八番', 'ハチバン')],
    'N1B-73:line:3': [('札を', 'ふだを', 'フダヲ')],
    'N1B-73:line:8': [('札を', 'ふだを', 'フダヲ')],
    'N1B-74:line:0': [('二幕', 'にまく', 'ニマクデ')],
    'N1B-75:line:1': [('古本市', 'ふるほんいち', 'フルホンイチ')],
    'N1B-76:line:1': [('分と', 'ぶんと', 'ブント')],
    'N1B-76:line:7': [('取り置きの分', '取り置きのぶん', 'トリオキノブン')],
    'N1B-77:line:3': [('足跡の主', '足跡のぬし', 'アシアトノヌシ')],
    'N1B-78:line:0': [('陶器市', '陶器いち', 'トーキイチ')],
    'N1B-78:prompt': [('陶器市', '陶器いち', 'トーキイチ')],
    'N1B-79:line:0': [('札の', 'ふだの', 'フダノ')],
    'N1B-81:line:3': [('店が開いてる', '店があいてる', 'ミセガアイテル')],
    'N1B-82:line:1': [('口を挟もう', '口をはさもう', 'クチヲハサモー')],
    'N1B-82:line:7': [('一呼吸', 'ひと呼吸', 'ヒトコキュー')],
    'N1B-83:line:0': [
        ('一目で何の店', 'ひとめでなんのみせ', 'ヒトメデナンノミセ'),
        ('絵を描いた', '絵をかいた', 'エヲカイタ'),
        ('描き足して', 'かき足して', 'カキタシテ'),
    ],
    'N1B-83:prompt': [('看板を描いた', '看板をかいた', 'カンバンヲカイタ')],
    'N1B-84:line:0': [('五分', 'ごふん', 'ゴフン')],
    'N1B-87:line:0': [('録って', 'とって', 'ハキカエテトッテ'), ('録った', 'とった', 'シテトッタ')],
    'N1B-90:choice:2': [('間を空け', 'あいだを空け', 'アイダヲアケ')],
    'N1B-94:line:0': [('描ける', 'かける', 'モヨーガカケル')],
    'N1B-94:choice:2': [('描くんだ', 'かくんだ', 'カクンダ')],
    'N1B-98:choice:2': [('全冊刷り直せ', '全冊、刷り直せ', 'ゼンサツ、スリナオセ')],
    'N1B-99:line:8': [('いっぺん外へ', 'いっぺんそとへ', 'イッペンソトエ')],
    'N1B-99:line:9': [('行き来', 'ゆきき', 'ユキキ')],
    'N1B-99:line:10': [('何とか', 'なんとか', 'ナントカ')],
    'N1B-100:line:2': [('広いったって', 'ひろいったって', 'ヒロイッタッテ')],
    'N1C-72:line:4': [('増えた分', '増えたぶん', 'フエタブン')],
    'N1C-74:line:1': [('札に', 'ふだに', 'フダニ')],
    'N1C-74:line:2': [('札なら', 'ふだなら', 'フダナラ')],
    'N1C-74:line:4': [('札に', 'ふだに', 'フダニ')],
    'N1C-74:line:7': [('お手数', 'おてすう', 'オテスー'), ('札の', 'ふだの', 'フダノ')],
    'N1C-76:line:0': [('回そう', 'まわそう', 'マワソー')],
    'N1C-79:line:3': [('台の上', 'だいの上', 'ダイノウエ')],
    'N1C-80:prompt': [('同じ組', '同じくみ', 'オナジクミ')],
    'N1C-81:line:0': [('何分って', 'なんぷんって', 'ナンプンッテ')],
    'N1C-82:line:0': [('同じ人', '同じひと', 'オナジヒト')],
    'N1C-86:line:0': [('一行で', 'イチギョーで', 'イチギョーデ')],
    'N1C-98:choice:2': [('何でも', 'なんでも', 'ナンデモ')],
    'N1C-99:line:6': [('同じ人', '同じひと', 'オナジヒト')],
    **{f'N1C-100:line:{i}': [('市場', 'いちば', 'イチバ')] for i in (3, 5, 8, 9, 10, 11, 12)},
    'N1C-100:line:13': [('手が空く', '手があく', 'テガアク')],
}


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def write_json(path, obj, compact=False):
    options = {'separators': (',', ':')} if compact else {'indent': 2}
    path.write_bytes((json.dumps(obj, ensure_ascii=False, **options) + '\n').encode())


def source(name):
    raw = subprocess.check_output(['node', '--import', 'tsx', 'scripts/reserve-audio.ts', name], cwd=ROOT)
    return json.loads(raw)


@dataclass(frozen=True)
class Clip:
    role: str
    text: str


def clips(name, items):
    free, aliases = {}, {}
    for n, item in enumerate(items, 72):
        key, q = item['key'], item['text']
        reply = q['type'] == '即时应答'
        first = (n + PAPERS.index(name)) % 2
        for i, line in enumerate(q['material'].split('\n')):
            label = f'{key}:line:{i}'
            if n == 101:
                aliases[label] = f'{name}-100:line:{i}'
                free[label] = free[aliases[label]]
            else:
                voice = first if q['type'] == '概要理解' else (first + i) % 2
                free[label] = Clip('AB'[voice], line)
        if not reply:
            free[key + ':prompt'] = Clip('narrator', q['prompt'])
        if item['oral']:
            role = 'BA'[first] if reply else 'narrator'
            for j, text in enumerate(q['answers']):
                free[f'{key}:choice:{j}'] = Clip(role, text)
    cues = {k: Clip('narrator', v) for k, v in NARRATION.items()}
    cues.update({f'item:{i}': Clip('number', s + 'ばん。') for i, s in enumerate(NUMBERS)})
    cues.update({f'option:{i}': Clip('number', s + '。') for i, s in enumerate(NUMBERS[:4])})
    return free, aliases, cues


def frontend(key, clip, audit=False):
    spoken = clip.text.replace('何ですか', 'なんですか')
    edits = READ_AS.get(key, ())
    for src, replacement, _ in edits:
        if src not in spoken:
            raise ValueError(f'{key}: stale reading for {src}')
        spoken = spoken.replace(src, replacement)
    sentences = re.findall(r'[^。！？\n]+[。！？]*', spoken)
    groups = [jt.run_frontend(s, predict_nani=False) for s in sentences if re.search(r'\w', s)]
    if not groups or not all(groups):
        raise ValueError(f'{key}: empty pronunciation')
    kana = ''.join(n['pron'] for nodes in groups for n in nodes).replace('’', '')
    if not re.search('[ァ-ヺ]', kana):
        raise ValueError(f'{key}: empty speech')
    if audit:
        print(key, clip.role, clip.text, kana, sep='\t')
    for _, _, expected in edits:
        if expected not in kana:
            raise ValueError(f'{key}: expected {expected} in {kana}')
    return groups


def synthesize(key, clip):
    pitch, speed = VOICES[clip.role]
    pieces = [silence(.06)]
    for i, nodes in enumerate(frontend(key, clip)):
        wave, rate = jt.synthesize(jt.make_label(nodes), speed=speed, half_tone=pitch)
        if rate != RATE * 2 or not wave.size:
            raise ValueError(f'{key}: invalid speech')
        wave /= max(1, np.max(np.abs(wave)))
        voiced = np.flatnonzero(np.abs(wave) > .003)
        if not voiced.size:
            raise ValueError(f'{key}: silent speech')
        if i:
            pieces.append(silence(.35))
        filtered = np.convolve(wave, [.05, .24, .42, .24, .05], mode='same')[::2]
        part = filtered[voiced[0] // 2:voiced[-1] // 2 + 1]
        pieces.append((.91 * part).astype('float32'))
    pieces.append(silence(.10))
    return np.concatenate(pieces)


def silence(seconds):
    return np.zeros(round(seconds * RATE), np.float32)


def render_pack(folder, free, aliases):
    index, waves = {}, {}
    with (folder / 'data.pack').open('wb') as pack:
        for key, clip in free.items():
            if key in aliases:
                index[key] = index[aliases[key]]
                continue
            waves[key] = synthesize(key, clip)
            encoded = io.BytesIO()
            sf.write(encoded, waves[key], RATE, format='MP3', compression_level=.73)
            data = encoded.getvalue()
            index[key] = [pack.tell(), len(data)]
            pack.write(data)
    write_json(folder / 'index.json', index)
    return waves


@dataclass(frozen=True)
class Window:
    phase: str
    units: int


def schedule(items):
    """Strings address clips, numbers are fixed seconds and windows share the remaining time."""
    counts = {}
    for n, item in enumerate(items, 72):
        key, q = item['key'], item['text']
        kind = q['type']
        count = counts.get(kind, 0)
        counts[kind] = count + 1
        reply = kind == '即时应答'
        parts = [1.2, 'start', 2] if n == 72 else []
        if not count:
            parts.extend([kind, 2.2])
        if n == 100:
            parts.extend(['shared', 1.5])
        elif n != 101:
            parts.extend([f'item:{count}', 1.15])
        if kind in ('任务理解', '要点理解'):
            parts.extend([key + ':prompt', Window('preview', 12 if kind == '任务理解' else 19)])
        if n in (99, 100):
            parts.append(Window('preview', 21))
        if n != 101:
            for i, _ in enumerate(q['material'].split('\n')):
                parts.extend([f'{key}:line:{i}', 1 if reply else .54])
        if n >= 100:
            parts.extend(['first' if n == 100 else 'second', .5])
        if not reply:
            parts.extend([1.4, key + ':prompt'])
        if item['oral']:
            for j, choice in enumerate(item['order']):
                parts.extend([1.3 if j else .9, f'option:{j}', .35, f'{key}:choice:{choice}'])
        parts.append(Window('answer', {'即时应答': 10, '综合理解': 40, '概要理解': 32}.get(kind, 24)))
        yield parts


def layout(spec, waves):
    groups = list(schedule(spec['items']))
    parts = [p for group in groups for p in group] + ['close']
    voiced = sum(len(waves[p]) for p in parts if isinstance(p, str))
    fixed = sum(round(p * RATE) for p in parts if isinstance(p, (float, int)))
    units = sum(p.units for p in parts if isinstance(p, Window))
    weight = (TOTAL - voiced - fixed - 90 * RATE) / units
    if voiced < 1800 * RATE or not RATE <= weight <= 1.8 * RATE:
        raise ValueError(f'Review speech duration {voiced/RATE:.3f}s and window scale {weight/RATE:.3f}')
    spans, items = [], []
    cursor = 0

    def sec():
        return round(cursor / RATE, 3)

    def append(key, frames):
        nonlocal cursor
        spans.append((key, cursor, cursor + frames))
        cursor += frames

    for i, group in enumerate(groups):
        mark = {'index': i + 71, 'begin': sec(), 'order': spec['items'][i]['order']}
        for part in group:
            if isinstance(part, str):
                append(part, len(waves[part]))
            elif isinstance(part, Window):
                mark[part.phase] = sec()
                append(None, round(part.units * weight))
                if part.phase == 'preview':
                    mark['resume'] = sec()
            else:
                append(None, round(part * RATE))
        mark['end'] = sec()
        items.append(mark)
    review = sec()
    append('close', len(waves['close']))
    append(None, TOTAL - cursor)
    check = read_json(ROOT / 'src/data/n1-timeline.json')['check']
    if check not in read_json(ROOT / 'src/data/voice-cue.json'):
        raise ValueError('Missing sound check in the shared cue pack')
    return {
        'total': TOTAL / RATE, 'spoken': round(voiced / RATE, 3), 'review': review,
        'orderSeed': spec['orderSeed'], 'check': check, 'items': items
    }, spans


def render_track(folder, spec, waves):
    timeline, spans = layout(spec, waves)
    with sf.SoundFile(folder / 'listen.mp3', mode='w', format='MP3', channels=1,
                      samplerate=RATE, compression_level=.73) as out:
        for key, start, end in spans:
            out.write(waves[key] if key else np.zeros(end - start, np.float32))
    write_json(folder / 'timeline.json', timeline)


def decode(key, source, ffmpeg):
    """Two independent decoders. Only SoundFile's samples are used for comparisons."""
    data = source if isinstance(source, bytes) else None
    path = 'pipe:0' if data is not None else str(source)
    run = subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin',
                          '-i', path, '-f', 'null', '-'], input=data, capture_output=True)
    if run.returncode or run.stderr:
        raise ValueError(f'{key}: FFmpeg error: {run.stderr[:250]}')
    with sf.SoundFile(io.BytesIO(data) if data is not None else source) as stream:
        if stream.format != 'MP3' or stream.samplerate != RATE or stream.channels != 1:
            raise ValueError(f'{key}: expected mono 24 kHz MP3')
        pcm = stream.read(dtype='float32')
    if (len(pcm) < RATE / 5 or not np.isfinite(pcm).all()
            or max(pcm.max(), -pcm.min()) < .07):
        raise ValueError(f'{key}: invalid decoded signal')
    return pcm


def compare(key, pcm, reference):
    if len(pcm) != len(reference):
        raise ValueError(f'{key}: unexpected sample count')
    error = np.sqrt(np.mean((pcm - reference) ** 2) / np.mean(reference ** 2))
    if not error < .25:
        raise ValueError(f'{key}: waveform mismatch ({error:.3f})')
    return error


def verify(folder, spec, free, aliases, cues, ffmpeg, originals=None):
    index = read_json(folder / 'index.json')
    if list(index) != list(free):
        raise ValueError(f'{folder}: clip keys or order differ from the script')
    pack = (folder / 'data.pack').read_bytes()
    offset, waves, worst = 0, {}, 0
    for key, (at, length) in index.items():
        if key in aliases:
            if index[key] != index[aliases[key]]:
                raise ValueError(f'{key}: not the same range as {aliases[key]}')
            continue
        if at != offset or length <= 0 or at + length > len(pack):
            raise ValueError(f'{key}: invalid byte range')
        waves[key] = decode(key, pack[at:at + length], ffmpeg)
        # Verification from disk re-synthesizes each line, including any current
        # reading overrides. A transcript match alone cannot detect stale audio.
        source_pcm = originals[key] if originals is not None else synthesize(key, free[key])
        worst = max(worst, compare(key, waves[key], source_pcm))
        offset += length
    if offset != len(pack):
        raise ValueError(f'{folder}: trailing data in MP3 pack')
    waves.update(cues)
    expected, spans = layout(spec, waves)
    if read_json(folder / 'timeline.json') != expected:
        raise ValueError(f'{folder}: timeline differs from recorded slots or answer order')
    track = folder / 'listen.mp3'
    pcm = decode(track, track, ffmpeg)
    if len(pcm) != TOTAL:
        raise ValueError(f'{folder}: expected {TOTAL} samples, got {len(pcm)}')
    # A question can have valid sound yet still contain a swapped option. Compare
    # every decoded utterance in situ, allowing for independent lossy encodes.
    for key, start, end in spans:
        if key is None:
            quiet = pcm[start + RATE // 20:end - RATE // 20]
            if quiet.size and max(quiet.max(), -quiet.min()) > .005:
                raise ValueError(f'{folder}: sound in pause at {start / RATE:.3f}s')
            continue
        error = compare(f'{key} at {start / RATE:.3f}s', pcm[start:end], waves[key])
        worst = max(worst, error)
    print(f'{folder.name}: {len(index)} keys, {len(index) - len(aliases)} clips, '
          f'{len(pack):,} bytes, {expected["spoken"]}s spoken, review at {expected["review"]}s, '
          f'worst relative error {worst:.4f}')
    print(f'pack {sha256(pack).hexdigest()}  track {sha256(track.read_bytes()).hexdigest()}', flush=True)


def process(name, args):
    spec = source(name)
    free, aliases, narration = clips(name, spec['items'])
    if list(free) != [key for item in spec['items'] for key in item['keys']]:
        raise ValueError(f'{name}: practice clip keys differ from the player')
    unknown = {k for k in READ_AS if k.startswith(name + '-') and (k not in free or k in aliases)}
    if unknown:
        raise ValueError(f'Unused pronunciation keys: {unknown}')
    if args.readings:
        for key, clip in (narration | free).items():
            if key not in aliases:
                frontend(key, clip, audit=True)
        return
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        from imageio_ffmpeg import get_ffmpeg_exe
        ffmpeg = get_ffmpeg_exe()
    cues = {key: synthesize(key, clip) for key, clip in narration.items()}
    target = args.out / name
    texts = {item['key']: item['text'] for item in spec['items']}
    if args.verify:
        if read_json(target / 'texts.json') != texts:
            raise ValueError(f'{name}: transcripts do not match the current paper')
        verify(target, spec, free, aliases, cues, ffmpeg)
        return
    args.out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out) as temp:
        folder = Path(temp) / name
        folder.mkdir()
        print(f'{name}: rendering free practice and timed track', flush=True)
        waves = render_pack(folder, free, aliases)
        waves.update(cues)
        render_track(folder, spec, waves)
        write_json(folder / 'texts.json', texts, compact=True)
        verify(folder, spec, free, aliases, cues, ffmpeg, waves)
        if source(name) != spec:
            raise ValueError(f'{name}: paper changed while recording')
        target.mkdir(exist_ok=True)
        for path in folder.iterdir():
            path.replace(target / path.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--paper', choices=PAPERS, help='Select one paper. Default: both')
    parser.add_argument('--out', type=Path, default=DEST, help='Parent directory for N1B and N1C')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--readings', action='store_true', help='Print speaker, text and pronunciation only')
    mode.add_argument('--verify', action='store_true', help='Check existing output without writing')
    args = parser.parse_args()
    for name in ([args.paper] if args.paper else PAPERS):
        process(name, args)


if __name__ == '__main__':
    main()
