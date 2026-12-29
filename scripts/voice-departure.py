"""Five short spoken messages for choosing a starting chapter. All text is local."""
import argparse
from contextlib import chdir
import io
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import pyopenjtalk as jt
import soundfile as sf

from voice import render

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/departure-voice'
READ_AS = {
    1: {'水を二本': '水をにほん', '林さん': 'リンさん'},
    4: {'林さん': 'リンさん'},
    7: {'描いて': 'かいて'},
    10: {'林さん': 'リンさん', '三羽': 'さんば', '六羽': 'ろっぱ', '数の方': 'かずのほう'},
    13: {'百通': 'ひゃくつう', '一通一通': 'いっつう、いっつう'},
}


def sources():
    code = """import {stationCards} from './src/departure/cards.ts'
    console.log(JSON.stringify(stationCards.map((card, i)=>({...card, i})).filter(c=>c.kind==='听留言')))"""
    lines = json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module', '-e', code], cwd=ROOT))
    assert [c['i'] for c in lines] == [1, 4, 7, 10, 13]
    return {f"departure:{c['i']}": c['text'] for c in lines}


def plan(script):
    for key, text in script.items():
        num = int(key.split(':')[1])
        for written, spoken in READ_AS.get(num, {}).items():
            assert written in text
            text = text.replace(written, spoken)
        lines = re.findall(r'[^。！？\n]+[。！？]*', text)
        sound = ''.join(n['pron'] for line in lines for n in jt.run_frontend(line))
        print(key, sound)
        yield key, {'text': text, 'speed': [.87, .93, .99, 1.02, 1.05][num // 3],
                    'pitch': 1 if num in [7, 13] else -3}


def check(target, script):
    assert json.loads((target / 'texts.json').read_text()) == script
    slots = json.loads((target / 'index.json').read_text())
    assert list(slots) == list(script)
    data = (target / 'data.pack').read_bytes()
    pos, seconds = 0, 0
    for key, (start, size) in slots.items():
        assert pos == start and size > 0
        pos += size
        wave, rate = sf.read(io.BytesIO(data[start:pos]))
        assert rate == 24000 and 3 < len(wave) / rate < 45
        assert np.max(np.abs(wave)) > .1 and np.all(np.isfinite(wave))
        seconds += len(wave) / rate
        print(key, round(len(wave) / rate, 2))
    assert pos == len(data)
    print(len(slots), 'messages', round(seconds, 2), 'seconds', len(data), 'bytes')


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--verify', action='store_true')
    cli.add_argument('--readings', action='store_true')
    script = sources()
    args = cli.parse_args()
    if args.readings:
        list(plan(script))
    else:
        if not args.verify:
            pack, index = bytearray(), {}
            with TemporaryDirectory() as temp, chdir(temp):
                Path('.scratch/clips').mkdir(parents=True)
                for item in plan(script):
                    name, piece = render(item)
                    index[name] = [len(pack), len(piece)]
                    pack.extend(piece)
            DEST.mkdir(parents=True, exist_ok=True)
            for key, content in [('texts', script), ('index', index)]:
                (DEST / (key + '.json')).write_text(json.dumps(content, ensure_ascii=False, indent=2)+'\n')
            (DEST / 'data.pack').write_bytes(pack)
        check(DEST, script)
