"""Prepare missing core headwords and optionally normalize old TTS inputs."""
import argparse
from collections import Counter
import json
import re

import jaconv
import pyopenjtalk as jt

from dictionary import ROOT, load, morae, write


def spoken(term, reading):
    """Prefer the lexical pronunciation only for a matching kana reading.

    For example, ミツケル can be parsed incorrectly as ミッケル, but using 見つける
    gives the right pronunciation. Conversely, 金 by itself may elicit キン
    instead of the target かね. Use Kana explicitly for the latter case.
    """
    kana = jaconv.hira2kata(reading)
    for candidate in (term, kana, reading):
        nodes = jt.run_frontend(candidate)
        if not nodes or ''.join(n['read'] for n in nodes) != kana:
            continue
        if any(n['chain_flag'] == 0 for n in nodes[1:]):
            continue
        if sum(n['mora_size'] for n in nodes) != len(morae(reading)):
            continue
        return candidate
    raise ValueError((term, reading, 'review audio pronunciation'))


def align_existing(rows):
    """Fix legacy kana input that Open JTalk interprets as several phrases.

    For example, キッサテン can be segmented as キッ + サテン. Assigning acc
    to the first node alone then fails to model the whole word. A greeting
    like ありがとうございます is a natural multi-phrase utterance.
    """
    accents = {t+'・'+r: a for t, r, _, _, _, a in rows}
    for path in sorted((ROOT/'content').glob('voice-*.json')):
        if not re.fullmatch('voice-(day[0-9]+|gloss|kanji)', path.stem):
            continue
        source = load(path)
        changes = Counter()
        for key, item in source.items():
            if not re.fullmatch('[^・]+・[ぁ-ゖー]+', key):
                continue
            term, reading = key.split('・')
            if term == 'ありがとうございます':
                continue
            accent = accents.get(key, item.get('accent'))
            if accent is None:
                continue
            nodes = jt.run_frontend(item['text'])
            breaks = any(n['chain_flag'] == 0 for n in nodes[1:])
            differs = item.get('accent', nodes[0]['acc']) != accent
            if not breaks and not differs:
                continue
            if breaks:
                item['text'] = spoken(term, reading)
                changes['coreSplit' if key in accents else 'otherSplit'] += 1
            elif differs:
                changes['accent'] += 1
            item['accent'] = accent
        if changes:
            newline = '\r\n' if path.read_bytes().endswith(b'\r\n') else '\n'
            path.write_text(json.dumps(source,ensure_ascii=False,separators=(',',':'))+'\n',
                            encoding='utf8',newline=newline)
            print(path.stem, dict(changes))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--align-existing',action='store_true',
                        help='also repair legacy word pronunciations before regenerating packs')
    parser.add_argument('--align-only', action='store_true',
                        help='repair word pronunciations before the first set of indexes exists')
    options=parser.parse_args()
    count = load(ROOT / 'src/data/lexicon-meta.json')['core']
    rows = load(ROOT / 'public/dictionary.json')[:count]
    if options.align_existing or options.align_only:
        align_existing(rows)
    if options.align_only:
        return
    existing = set()
    for manifest in (ROOT/'src/data').glob('voice-*.json'):
        if manifest.stem != 'voice-teaching':
            existing.update(load(manifest))
    new = {}
    for term, reading, _, _, _, accent in rows:
        key = term + '・' + reading
        if key in existing:
            continue
        assert 0 <= accent <= len(morae(reading)), key
        new[key] = {'text': spoken(term, reading), 'pitch': -2,
                    'speed': .78 if len(morae(reading)) == 1 else .91, 'accent': accent}
    assert not existing.intersection(new)
    write(ROOT / 'content/voice-teaching.json', new)
    print('Headwords:', count, 'reused:', count-len(new), 'new:', len(new))


if __name__ == '__main__':
    main()
