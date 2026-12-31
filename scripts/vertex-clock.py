"""Assemble the three N1 listening tracks from an existing authored MP3 pack.

    python3 -B scripts/vertex-clock.py --self-test
    python3 -B scripts/vertex-clock.py --source /tmp/voice --out /tmp/exams
    python3 -B scripts/vertex-clock.py --source /tmp/voice --out /tmp/exams --verify

Use --paper N1B for one edition or --plan to check the timing before encoding.
The pack can contain other courses. Only the selected scripts and the sound
check are read. No API, credentials, audio devices or authoring writes.
"""

import argparse
import copy
from dataclasses import dataclass, replace
from functools import cache
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PAPERS = ('N1', 'N1B', 'N1C')
RATE = 24_000
TOTAL = 55 * 60 * RATE
FINAL_REVIEW = 90 * RATE
MIN_CLIP = RATE // 10
MIN_GAP_RATIO = 0.78
GROUPS = ('任务理解',) * 5 + ('要点理解',) * 6 + ('概要理解',) * 5 + ('即时应答',) * 11 + ('综合理解',) * 3
RESPONSES = {'任务理解': 24, '要点理解': 24, '概要理解': 32, '即时应答': 10, '综合理解': 40}
READINGS = {'任务理解': 12, '要点理解': 19}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def seconds(n):
    return round(n / RATE, 3)


def reference(paper):
    location = ('src/data/n1-timeline.json' if paper == 'N1'
                else f'public/reserve-voice/{paper}/timeline.json')
    return read(ROOT / location)


@cache
def authoring():
    source = ("import { examLines, examSchedule } from './scripts/vertex-exams.ts';"
              "const lines=Object.fromEntries(examLines().map(t=>[t.key,t.parts]));"
              "const aivis=Object.fromEntries(examLines('aivis').map(t=>[t.key,t.parts]));"
              "process.stdout.write(JSON.stringify({lines,aivis,schedules:examSchedule()}))")
    return json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module', '-e', source], cwd=ROOT))


def schedules():
    return authoring()['schedules']


def validate(spec, old):
    """Keep assigned positions and legacy edition seeds independent of the new voices."""
    require(spec['check'] == old['check'], 'Wrong sound check')
    require(spec['orderSeed'] == old['orderSeed'], 'Wrong shuffle seed')
    require(len(spec['items']) == len(old['items']) == 30, 'Expected 30 listening questions')
    closing = spec['closing']['audio']
    require(isinstance(closing, str) and closing and closing != spec['check'], 'Invalid closing')
    for i, (q, ref, category) in enumerate(zip(spec['items'], old['items'], GROUPS), 72):
        require(q['number'] == i == ref['index'] + 1 and q['type'] == category, f'Wrong item {i}')
        expected = range(3 if category == '即时应答' else 4)
        require(q['order'] == ref['order'] and sorted(q['order']) == list(expected),
                f'Wrong response order at {i}')
        parts = q['parts']
        for part in parts:
            require(len(part) == 1 and set(part) <= {'audio', 'fixed', 'reading', 'response'},
                    f'Unknown part at {i}')
            if 'audio' in part:
                key = part['audio']
                require(isinstance(key, str) and key and key not in (spec['check'], closing),
                        f'Unexpected clip at {i}')
            if 'fixed' in part:
                require(0 < part['fixed'] <= 2.2, f'Invalid transition at {i}')
        preview = 21 if i in (99, 100) else READINGS.get(category)
        require([p['reading'] for p in parts if 'reading' in p] == ([preview] if preview else []),
                f'Wrong reading window at {i}')
        require(parts[-1] == {'response': RESPONSES[category]} and
                not any('response' in p for p in parts[:-1]), f'Wrong answer window at {i}')
        require('audio' in parts[-2], f'Question {i} needs a prompt or final response')
        if preview:
            marker = next(j for j, p in enumerate(parts) if 'reading' in p)
            require(0 < marker < len(parts) - 2 and 'audio' in parts[marker + 1],
                    f'Wrong cue after preview at {i}')
        if i == 101:
            require(sum('audio' in p for p in parts) == 2, 'Do not replay the shared passage')


@dataclass(frozen=True)
class Span:
    key: str | None
    samples: int
    phase: str = 'fixed'


@dataclass
class Score:
    timeline: dict
    spans: list[Span]
    mode: str
    review_samples: int


def distribute(lengths, budget):
    """Cumulative rounding prevents off-by-one sample drift over the whole test."""
    total, allocated, running = sum(lengths), 0, 0
    for size in lengths:
        running += size
        boundary = round(running * budget / total)
        yield boundary - allocated
        allocated = boundary


def phrases(parts, lengths, duration):
    """Preserve every clip. A small rounding difference can go into existing breaths."""
    voices = sum(lengths[p['audio']] for p in parts if 'audio' in p)
    gaps = [round(p['fixed'] * RATE) for p in parts if 'fixed' in p]
    room = duration - voices
    if not gaps:
        if not 0 <= room <= RATE // 1000:
            return None
        return [Span(p['audio'], lengths[p['audio']]) for p in parts] + ([Span(None, room)] if room else [])
    # Each end of a phase is rounded to a millisecond in the public JSON.
    # Allow one millisecond plus one distributed sample at a scaling limit.
    tolerance = RATE // 1000 + 1
    if not MIN_GAP_RATIO * sum(gaps) - tolerance <= room <= 1.20 * sum(gaps) + tolerance:
        return None
    breath = iter(distribute(gaps, room))
    return [Span(p['audio'], lengths[p['audio']]) if 'audio' in p else Span(None, next(breath))
            for p in parts]


def original_slots(spec, old, lengths):
    """Try exact public marks before retiming. Never add a long gap to extend an utterance."""
    result = []
    for q, mark in zip(spec['items'], old['items']):
        start, stop = round(mark['begin'] * RATE), round(mark['answer'] * RATE)
        parts = q['parts'][:-1]
        if 'preview' in mark:
            split = next(i for i, p in enumerate(parts) if 'reading' in p)
            first, second = round(mark['preview'] * RATE), round(mark['resume'] * RATE)
            before = phrases(parts[:split], lengths, first - start)
            if before is None:
                return None
            result.extend(before)
            result.append(Span(None, second - first, 'reading'))
            parts, start = parts[split + 1:], second
        after = phrases(parts, lengths, stop - start)
        if after is None:
            return None
        result.extend(after)
        result.append(Span(None, round(mark['end'] * RATE) - stop, 'response'))
    return result


def natural_slots(spec, lengths, review):
    """Speech is always at native rate. Keep the same relative weight for every task type."""
    parts = [part for q in spec['items'] for part in q['parts']]
    spoken = sum(lengths[p['audio']] for p in parts if 'audio' in p)
    gaps = [round(p['fixed'] * RATE) for p in parts if 'fixed' in p]
    units = [p.get('reading') or p['response'] for p in parts if 'reading' in p or 'response' in p]
    remaining = review - spoken
    # Only tighten transitions if needed to keep at least one second per original unit.
    gap_budget = min(sum(gaps), max(round(sum(gaps) * MIN_GAP_RATIO), remaining - sum(units) * RATE))
    windows = remaining - gap_budget
    scale = windows / (sum(units) * RATE)
    # Reject an unusually long take before it can eat into the 12-second
    # preview or 10-second answer floors checked by vertex-library.mjs.
    require(1 <= scale <= 1.8,
            f'Check source durations: {seconds(spoken)}s speech, {scale:.3f}s per answer unit')
    gap_lengths = iter(distribute(gaps, gap_budget))
    wait_lengths = iter(distribute(units, windows))
    result = []
    for part in parts:
        if 'audio' in part:
            result.append(Span(part['audio'], lengths[part['audio']]))
        elif 'fixed' in part:
            result.append(Span(None, next(gap_lengths)))
        else:
            result.append(Span(None, next(wait_lengths), next(iter(part))))
    return result


def layout(spec, old, lengths):
    validate(spec, old)
    close = spec['closing']['audio']
    require(lengths[spec['check']] >= MIN_CLIP, 'Missing sound check')
    review = min(round(old['review'] * RATE), TOTAL - lengths[close] - FINAL_REVIEW)
    spans = None
    if seconds(review) == old['review']:
        spans = original_slots(spec, old, lengths)
        if spans is not None:
            # Public marks have millisecond precision. Rounding one such
            # boundary can borrow up to 12 samples from the end of the test.
            # Settle that difference in the last *pause*, never in the audio.
            delta = review - sum(span.samples for span in spans)
            require(abs(delta) <= RATE // 2000, 'Unexpected rounding discrepancy')
            spans[-1] = replace(spans[-1], samples=spans[-1].samples + delta)
    mode = 'original' if spans is not None else 'weighted'
    if spans is None:
        spans = natural_slots(spec, lengths, review)
    cursor, items, mark = 0, [], {}
    for part in spans:
        if not mark:
            i = len(items)
            mark = {'index': i + 71, 'begin': seconds(cursor), 'order': spec['items'][i]['order']}
        require(part.samples > 0, 'Invalid sample count')
        if part.phase == 'reading':
            require(part.samples >= min(READINGS.values()) * RATE, 'Preview shorter than 12 seconds')
            mark.update(preview=seconds(cursor), resume=seconds(cursor + part.samples))
        elif part.phase == 'response':
            require(part.samples >= min(RESPONSES.values()) * RATE, 'Answer shorter than 10 seconds')
            mark.update(answer=seconds(cursor), end=seconds(cursor + part.samples))
            require(mark.get('resume', mark['begin']) < mark['answer'] < mark['end'],
                    f'Invalid boundaries for {mark["index"] + 1}')
            items.append(mark)
            mark = {}
        cursor += part.samples
    require(cursor == review and len(items) == 30, 'Bad review boundary')
    spans += [Span(close, lengths[close]), Span(None, TOTAL - cursor - lengths[close], 'review')]
    require(spans[-1].samples >= FINAL_REVIEW, 'Not enough final review time')
    spoken = sum(span.samples for span in spans if span.key is not None)
    timeline = dict(total=TOTAL // RATE, spoken=seconds(spoken), review=seconds(review),
                    orderSeed=spec['orderSeed'], check=spec['check'], items=items)
    if mode == 'original':
        require(items == old['items'], 'Unexpected drift from original clock')
    return Score(timeline, spans, mode, spans[-1].samples)


def ffmpeg(*args):
    exe = shutil.which('ffmpeg')
    if not exe:
        from imageio_ffmpeg import get_ffmpeg_exe
        exe = get_ffmpeg_exe()
    subprocess.run([exe, '-nostdin', '-hide_banner', '-v', 'error', '-xerror', '-y', *args],
                   check=True, stdin=subprocess.DEVNULL)


def decode(path, folder):
    """Always use named files, including during read-only verification."""
    target = folder / 'decode.wav'
    ffmpeg('-f', 'mp3', '-i', path, '-map', '0:a:0', '-c:a', 'pcm_s16le', target)
    stream = wave.open(str(target), 'rb')
    if (stream.getnchannels(), stream.getsampwidth(), stream.getframerate()) != (1, 2, RATE):
        stream.close()
        raise ValueError(f'{path.name}: expected mono 24 kHz')
    return stream


def validate_take(key, row, digest, samples, aivis=False):
    # An edition-keyed clip can outlive a correction to the underlying text.
    # A byte fingerprint alone cannot show whether it was re-recorded.
    require(row['sha256'] == digest and row['samples'] == samples, f'Invalid recording: {key}')
    parts = authoring()['aivis' if aivis else 'lines'][key]
    require(len(row['parts']) == len(parts), f'Incorrect dialogue length: {key}')
    for cut, part in zip(row['parts'], parts):
        text = part['text'] + '\n' + part.get('spoken', part['text'])
        require(cut['speaker'] == part['role'] and cut['pause'] == part['pause']
                and cut['script'] == sha256(text.encode()).hexdigest(), f'Stale speech: {key}')


def clips(source, spec, tmp):
    """Accept a larger shared pack without implicitly adding unused clips to the track."""
    keys = {p['audio'] for q in spec['items'] for p in q['parts'] if 'audio' in p}
    keys.update((spec['check'], spec['closing']['audio']))
    index = read(source / 'index.json')
    missing = keys.difference(index)
    require(not missing, f'Missing {len(missing)} clock keys: {sorted(missing)[:3]}')
    size = (source / 'data.pack').stat().st_size
    meta_path = source / 'manifest.json'
    manifest = read(meta_path) if meta_path.is_file() else {}
    metadata = manifest.get('clips')
    require(not meta_path.is_file() or isinstance(metadata, dict), 'Missing clip manifest')
    waves, hashes, known = {}, [], {}
    mp3 = tmp / 'single.mp3'
    with (source / 'data.pack').open('rb') as data:
        for key in sorted(keys):
            at, count = index[key]
            require(type(at) is int and type(count) is int and at >= 0 and
                    count > 200 and at + count <= size, f'Invalid source range: {key}')
            if (at, count) not in known:
                data.seek(at)
                block = data.read(count)
                digest = sha256(block).hexdigest()
                mp3.write_bytes(block)
                with decode(mp3, tmp) as clip:
                    frames = np.frombuffer(clip.readframes(clip.getnframes()), dtype='<i2')
                require(len(frames) >= MIN_CLIP and max(int(frames.max()), -int(frames.min())) > 512,
                        f'Silent or short clip: {key}')
                known[at, count] = frames, digest
            frames, digest = known[at, count]
            if metadata is not None:
                validate_take(key, metadata[key], digest, len(frames), manifest.get('provider') == 'AivisSpeech')
            waves[key] = frames
            hashes.append([key, digest])
    last = 0
    for at, count in sorted(known):
        require(at >= last, 'Overlapping source ranges')
        last = at + count
    source_hash = sha256(json.dumps(hashes, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
    return waves, source_hash


def write_mp3(score, waves, target, tmp):
    # Write each speech clip exactly once per scheduled occurrence. The source
    # has already been levelled. No resampling, hard cuts or time stretching.
    raw = tmp / 'track.s16'
    with raw.open('wb') as f:
        for part in score.spans:
            f.write(waves[part.key].tobytes() if part.key else bytes(2 * part.samples))
    require(raw.stat().st_size == 2 * TOTAL, 'Clock does not contain exactly 55 minutes of PCM')
    # Variable quality spends more bits on sibilants in short answer numbers
    # and less on the many answer pauses. Keep the Xing frame for gapless
    # decoding, duration and players that build their seek index from it.
    ffmpeg('-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', raw,
           '-map_metadata', '-1', '-id3v2_version', '0', '-fflags', '+bitexact', '-flags:a', '+bitexact',
           '-codec:a', 'libmp3lame', '-q:a', '3', '-ar', str(RATE), '-write_xing', '1', target)
    raw.unlink()


def compare(recorded, expected):
    delta = recorded.astype(np.float32) - expected
    source = expected.astype(np.float32)
    power = np.mean(source * source)
    require(power > 0, 'Empty reference')
    return float(np.sqrt(np.mean(delta * delta) / power))


def verify_audio(score, waves, target, tmp):
    # Map EVERY decoded position back to its free-practice recording. Verifying
    # timings alone cannot detect two spoken choices exchanged in the mix.
    worst, quiet = 0., 0
    with decode(target, tmp) as stream:
        require(stream.getnframes() == TOTAL, f'Wrong duration: {stream.getnframes()} decoded samples')
        for span in score.spans:
            pcm = np.frombuffer(stream.readframes(span.samples), dtype='<i2')
            require(len(pcm) == span.samples, 'Unexpected end of file')
            if span.key:
                error = compare(pcm, waves[span.key])
                require(error < .25, f'Wrong clip or alignment: {span.key} ({error:.3f})')
                worst = max(worst, error)
            elif len(pcm) > RATE // 10:
                # MPEG encoder ringing at the edges is not a spoken event.
                interior = pcm[RATE // 20:-RATE // 20]
                quiet = max(quiet, int(interior.max()), -int(interior.min()))
                require(quiet <= .005 * 32768, f'Unexpected audio in {span.phase} interval')
    return round(worst, 6), quiet


def assemble(args, paper, spec, directory):
    old = reference(paper)
    validate(spec, old)
    with TemporaryDirectory(prefix='vertex-clock-') as scratch:
        tmp = Path(scratch)
        waves, digest = clips(args.source, spec, tmp)
        score = layout(spec, old, {k: len(w) for k, w in waves.items()})
        mark = score.timeline
        print(f'{paper}: {score.mode}, {len(waves)} required keys, {mark["spoken"]}s clips, '
              f'{seconds(score.review_samples)}s final review', flush=True)
        if args.plan:
            return
        target = directory / 'listen.mp3'
        timeline = directory / 'timeline.json'
        report = directory / 'audit.json'
        if not args.verify:
            directory.mkdir()
            write_mp3(score, waves, target, tmp)
            timeline.write_bytes(encode(mark))
        require(read(timeline) == mark, 'Timing or choice order differs from the current recording')
        worst, quiet = verify_audio(score, waves, target, tmp)
        result = {
            'paper': paper, 'orderSeed': mark['orderSeed'], 'mode': score.mode,
            'sampleRate': RATE, 'samples': TOTAL, 'total': TOTAL // RATE, 'spoken': mark['spoken'],
            'reviewSeconds': seconds(score.review_samples), 'keys': len(waves),
            'placements': sum(span.key is not None for span in score.spans),
            'previewCount': sum('preview' in item for item in mark['items']),
            'answerCount': len(mark['items']),
            'minimumAnswer': round(min(item['end'] - item['answer'] for item in mark['items']), 3),
            'minimumPreview': round(min(item['resume'] - item['preview'] for item in mark['items']
                                        if 'preview' in item), 3),
            'sourceSHA256': digest,
            'trackSHA256': sha256(target.read_bytes()).hexdigest(),
            'timelineSHA256': sha256(timeline.read_bytes()).hexdigest(),
        }
        if args.verify:
            require(read(report) == result, 'Clock metadata, source, timeline or file digest changed')
        else:
            report.write_bytes(encode(result))
        print(f'{paper}: verified {result["placements"]} placements, worst relative RMSE {worst}, '
              f'peak room tone {quiet}/32768, {target.stat().st_size:,} bytes', flush=True)


def self_test():
    """Exercise all clock paths with lengths, not generated speech."""
    def rejected(test, *args):
        try:
            test(*args)
        except ValueError:
            return
        raise AssertionError('Accepted invalid input for ' + test.__name__)

    seeds = set()
    for paper, spec in schedules().items():
        old = reference(paper)
        validate(spec, old)
        seeds.add(old['orderSeed'])
        # One deterministic source duration per key, including duplicate prompts.
        keys = [p['audio'] for q in spec['items'] for p in q['parts'] if 'audio' in p]
        lengths = dict.fromkeys(keys, round(1850 * RATE / len(keys)))
        lengths.update({spec['closing']['audio']: 6 * RATE, spec['check']: 5 * RATE})
        first = layout(spec, old, lengths)
        require(first.mode == 'weighted', 'Expected retiming for synthetic clip lengths')
        rounded = {**lengths, spec['closing']['audio']: TOTAL - FINAL_REVIEW
                   - round(first.timeline['review'] * RATE) + 2}
        again = layout(spec, first.timeline, rounded)
        require(again.mode == 'original' and again.timeline['items'] == first.timeline['items'],
                'Clock drifted over a sub-millisecond rounding difference')
        # Very slow speech reaches the lower limit on inter-utterance breaks.
        # Reopening a rounded timeline at that limit must not move any marker.
        ending = 8 * RATE + 11
        limit = min(round(old['review'] * RATE), TOTAL - FINAL_REVIEW - ending)
        pauses = [p for q in spec['items'] for p in q['parts'] if 'audio' not in p]
        gaps = sum(round(p.get('fixed', 0) * RATE) for p in pauses)
        windows = sum(p.get('reading', 0) + p.get('response', 0) for p in pauses) * RATE
        longest = (limit - round(gaps * MIN_GAP_RATIO) - windows) // len(keys)
        tight = {**lengths, **dict.fromkeys(keys, longest), spec['closing']['audio']: ending}
        slow = layout(spec, old, tight)
        require(min(s.samples for s in slow.spans if s.phase == 'reading') == 12 * RATE and
                min(s.samples for s in slow.spans if s.phase == 'response') == 10 * RATE,
                'Failed to preserve minimum reading and response windows')
        rejected(layout, spec, old, {**tight, **dict.fromkeys(keys, longest + 1)})
        reopened = layout(spec, slow.timeline, tight)
        require(reopened.mode == 'original' and reopened.timeline == slow.timeline, 'Clock drift at limit')
        for score in (first, again, slow, reopened):
            require(sum(s.samples for s in score.spans) == TOTAL, 'Clock length mismatch')
            require([s.key for s in score.spans if s.key] == keys + [spec['closing']['audio']],
                    'Clock omitted or repeated a clip')
            require(sum(s.phase == 'reading' for s in score.spans) == 13, 'Wrong preview count')
            require(sum(s.phase == 'response' for s in score.spans) == 30, 'Wrong answer count')
        bad = copy.deepcopy(spec)
        bad['items'][16]['order'].reverse()
        rejected(layout, bad, old, lengths)
        rejected(layout, spec, old, {**lengths, keys[-1]: TOTAL})
        bad = copy.deepcopy(spec)
        bad['items'][-1]['parts'].insert(0, {'audio': keys[0]})
        rejected(layout, bad, old, lengths)
        bad = copy.deepcopy(spec)
        bad['items'][0]['parts'].insert(0, {'reading': 12})
        rejected(layout, bad, old, lengths)
        key = spec['check']
        wrong = {'sha256': 'mock', 'samples': 10000, 'parts': [
            {'speaker': p['role'], 'pause': p['pause'], 'script': 'old'}
            for p in authoring()['lines'][key]]}
        rejected(validate_take, key, wrong, 'mock', 10000)
        require(compare(np.array([7, 0]), np.array([0, 7])) > .25, 'Wrong sample order accepted')
        print(f'{paper}: exact and remapped windows, 30 questions, 13 previews, 90s review, '
              'order, stale transcript and overflow guards passed')
    require(len(seeds) == len(PAPERS), 'Expected three different editions')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, help='Input folder with index.json and data.pack')
    parser.add_argument('--out', type=Path, help='Private staging root outside the repository')
    parser.add_argument('--paper', choices=PAPERS, help='One paper. Defaults to all three')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--plan', action='store_true', help='Read the pack and report timings only')
    mode.add_argument('--verify', action='store_true', help='Recheck the complete output without writing')
    mode.add_argument('--self-test', action='store_true', help='Run the numeric clock tests')
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if not args.source or (not args.plan and not args.out):
        parser.error('Supply --source and --out, or --source and --plan.')
    specs = schedules()
    names = [args.paper] if args.paper else list(PAPERS)
    if args.plan or args.verify:
        for name in names:
            assemble(args, name, specs[name], args.out / name if args.out else None)
        return
    output = args.out.resolve()
    require(not output.is_relative_to(ROOT), 'Use a temporary base outside the checkout')
    require(output != args.source.resolve(), 'Use a separate output folder')
    for name in names:
        require(not (output / name).exists(), f'{name} already exists. Use --verify or a fresh folder.')
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix='clock-set-', dir=output) as temp:
        for name in names:
            assemble(args, name, specs[name], Path(temp) / name)
        for name in names:
            (Path(temp) / name).rename(output / name)


if __name__ == '__main__':
    main()
