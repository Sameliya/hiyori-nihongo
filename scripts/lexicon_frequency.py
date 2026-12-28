"""Count Japanese lexical tokens in a public sentence corpus and this course.

No source sentence or personal data is republished. The frequency snapshot is enough
to rebuild the dictionary from the same Chinese Wiktionary export.
"""
import argparse
import bz2
from collections import Counter
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import re
from importlib.metadata import version

from fugashi import Tagger
from sudachipy import dictionary

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / "content" / "lexicon"
SOURCE = "https://downloads.tatoeba.org/exports/per_language/jpn/jpn_sentences_detailed.tsv.bz2"
alphabet = re.compile("[ぁ-ゖァ-ヺー一-龯々]+")
hira = str.maketrans({chr(i):chr(i-96) for i in range(0x30a1,0x30f7)})
sudachi = dictionary.Dictionary().tokenizer()
tag = Tagger()

@lru_cache(100000)
def stem_reading(base, current):
    # Inflected forms need a dictionary reading, not the surface reading.
    choices = tag(base)
    if len(choices)==1 and choices[0].feature.kana:
        return choices[0].feature.kana
    return ''.join(t.reading_form() for t in sudachi.tokenize(base))

def count_tokens(lines):
    count = Counter()
    n = 0
    for text in lines:
        n += 1
        for t in sudachi.tokenize(text):
            if t.part_of_speech()[0] in {'空白','記号','補助記号','助動詞','助詞','接頭辞','接尾辞'}:
                continue
            key = t.dictionary_form()
            if len(key)>16 or not alphabet.fullmatch(key):continue
            reading = t.reading_form() if key==t.surface() else stem_reading(key, t.reading_form())
            reading = reading.translate(hira)
            if not re.fullmatch('[ぁ-ゖー]+',reading):continue
            count[key,reading] += 1
    return n,count

def lessons():
    for course in sorted((ROOT/'content'/'courses').glob('[0-9]*.txt')):
        for line in course.read_text(encoding='utf-8-sig').splitlines():
            values = line.split('|')
            index = {'W':5,'G':5,'L':1,'R':1,'P':2,'T':2,'E':3}.get(values[0])
            if index is not None:yield values[index]

def corpus(path):
    with bz2.open(path,'rt',encoding='utf8') as stream:
        for row in stream:
            cols=row.split('\t')
            if len(cols)>=3 and cols[1]=='jpn':yield cols[2]

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('tatoeba', type=Path, help=SOURCE)
    cli.add_argument('--output', type=Path, default=DEFAULT)
    args=cli.parse_args()
    sentences,external=count_tokens(corpus(args.tatoeba))
    fields,home=count_tokens(lessons())
    args.output.mkdir(parents=True,exist_ok=True)
    keys=sorted(set(external)|set(home))
    freq_file=args.output/'frequency.tsv'
    with freq_file.open('w',encoding='utf8',newline='\n') as f:
        for k in keys:f.write(f'{k[0]}\t{k[1]}\t{external[k]}\t{home[k]}\n')
    meta={
        'publicSource':SOURCE,
        'attribution':'Tatoeba contributors, https://tatoeba.org/en/downloads, CC BY 2.0 France. Derived aggregate counts only.',
        'sourceSha256':sha256(args.tatoeba.read_bytes()).hexdigest(),
        'publicSentences':sentences,'publicTokens':external.total(),
        'courseFields':fields,'courseTokens':home.total(),
        'courseFieldDefinition':'W/G examples, L, R, P/T/E model answers. No duplicate counting of sentence breakdowns.',
        'combinedKeys':len(keys),'snapshotSha256':sha256(freq_file.read_bytes()).hexdigest(),
        'versions':{pkg:version(pkg) for pkg in ('fugashi','unidic-lite','SudachiPy','SudachiDict-core')},
    }
    (args.output/'frequency-source.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(meta)

if __name__=='__main__':main()
