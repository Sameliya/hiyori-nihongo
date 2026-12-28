"""Extract ordered kana paths directly from KanjiVG, Ulrich Apel, CC BY-SA 3.0."""
from pathlib import Path
from urllib.request import urlopen
from concurrent.futures import ThreadPoolExecutor
import json,re,time
def paths(letter):
    for i in range(3):
        try:
            with urlopen(f'https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/{ord(letter):05x}.svg',timeout=15) as src:
                data=src.read().decode()
            strokes=re.findall(r'<path [^>]*\bd="([^"]*)"',data)
            if strokes:return letter,strokes
        except Exception as err:
            if i==2: print(letter,err)
            time.sleep(0.5+i)
    return letter,[]
letters='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽっゃゅょゔ'
with ThreadPoolExecutor(6) as pool:
    data=dict(pool.map(paths,letters+''.join(chr(ord(c)+96) for c in letters)))
data['ー']=['M14,55 C19,57 22,57 33,56 L91,53']
print(len(data), [c for c,d in data.items() if not d])
Path('.scratch/strokes.json').write_text(json.dumps(data,ensure_ascii=False,indent=1),encoding='utf8')
