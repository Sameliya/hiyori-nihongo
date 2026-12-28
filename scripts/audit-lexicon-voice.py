"""Verify spoken forms, accent phrase boundaries and decodable local audio."""
import argparse
from collections import Counter
from hashlib import sha256
import io
import json
from pathlib import Path
import re

import jaconv
import numpy as np
import pyopenjtalk as jt
import soundfile as sf

from dictionary import ROOT, load, morae


def decoded(data, name):
    wave, rate = sf.read(io.BytesIO(data))
    assert rate == 24000 and len(wave) > .19 * rate, name
    assert np.isfinite(wave).all() and np.max(np.abs(wave)) > .05, name
    return round(len(wave) / rate, 4)


def inspect():
    count = load(ROOT/'src/data/lexicon-meta.json')['core']
    rows = load(ROOT/'public/dictionary.json')[:count]
    expected = {t+'・'+r: a for t,r,_,_,_,a in rows}
    samples = {'喫茶店・きっさてん','おっしゃる・おっしゃる','何・なに','結婚式・けっこんしき',
               '見つける・みつける','ところ・ところ','点検・てんけん','カップ','カップを洗う'}
    summary, examples, found = Counter(), {}, set()
    for path in sorted((ROOT/'src/data').glob('voice-*.json')):
        if not re.fullmatch('voice-(day[0-9]+|gloss|kanji|kana|contrast|teaching)', path.stem):
            continue
        group = path.stem[6:]
        data = (ROOT/'public/voice'/f'{group}.pack').read_bytes()
        source = load(ROOT/'content'/path.name)
        for key,(start, size) in load(path).items():
            if group != 'kana' and key not in expected:
                continue
            blob = data[start:start+size]
            duration = decoded(blob,key)
            summary['decodedKana' if group=='kana' else 'decodedWordClips'] += 1
            item = source[key]
            text = item if isinstance(item,str) else item['text']
            nodes = jt.run_frontend(text)
            groups = 1+sum(n['chain_flag']==0 for n in nodes[1:])
            accent = None
            if key in expected:
                target = key.split('・')[1]
                # In the existing audio this long vowel is explicitly notated.
                written = ''.join(jaconv.kata2hira(n['read']) for n in nodes)
                assert written == target or (key=='丈夫・じょうぶ' and written=='じょーぶ'), key
                assert sum(n['mora_size'] for n in nodes)==len(morae(target)), key
                assert groups==1, key
                accent = item.get('accent',nodes[0]['acc'])
                assert accent == expected[key], (key, accent, expected[key])
                found.add(key)
            if key in samples:
                examples[key] = dict(group=group, seconds=duration, ttsInput=text,
                                     pronounced=jt.g2p(text,kana=True), phrases=groups,
                                     accent=accent, sha256=sha256(blob).hexdigest())
    assert found==expected.keys() and samples==examples.keys()
    return {'uniqueHeadwords':len(found), **summary, 'examples':examples}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path)
    result=inspect()
    print({k:v for k,v in result.items() if k!='examples'})
    file=parser.parse_args().output
    if file:
        file.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
