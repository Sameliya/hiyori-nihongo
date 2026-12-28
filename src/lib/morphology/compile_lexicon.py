"""Build a compact lemma/POS index from the authored teaching corpus.

Offline authoring only. Run from the repository root with fugashi and unidic-lite.
The browser receives no exercise labels, grades, example sentences or answer keys.
UniDic attribution and BSD terms are in public/credits.txt.
"""
from collections import Counter, defaultdict
import json
import re
from pathlib import Path

from fugashi import Tagger

tag = Tagger()
is_japanese = re.compile(r'^[ぁ-ゖゝゞァ-ヺー一-龯々]+$')
readings = defaultdict(Counter)
classes = defaultdict(Counter)
contexts = defaultdict(set)


def category(feature):
    pos = feature.pos1
    if pos == '動詞':
        t = feature.cType or ''
        if t.startswith('五段'):
            return 'godan'
        if '一段' in t:
            return 'ichidan'
        if 'サ行変格' in t:
            return 'suru'
        if 'カ行変格' in t:
            return 'kuru'
    if pos == '名詞':
        if 'サ変' in feature.pos3:
            return 'verbalNoun'
        if '形状詞' in feature.pos3:
            return 'na'
        if feature.pos2 == '数詞':
            return 'number'
        return 'noun'
    if pos == '接尾辞' and feature.pos2 == '名詞的':
        return 'suffix'
    return {'形容詞': 'i', '形状詞': 'na', '連体詞':'determiner',
            '副詞':'adverb','代名詞':'pronoun','接続詞':'conjunction',
            '感動詞':'interjection'}.get(pos)


def add(text):
    tokens=list(tag(text))
    for i,token in enumerate(tokens):
        f = token.feature
        pos = category(f)
        if not pos or not f.orthBase or not is_japanese.fullmatch(f.orthBase):
            continue
        term = f.orthBase
        if len(term)>15:
            continue
        # Single hiragana auxiliaries are supplied by the inflection transducer.
        if len(term)==1 and ord(term)<=ord('ゖ') and ord(term)>=ord('ぁ'):
            continue
        if pos in ('ichidan','godan','kuru','suru','i'):
            if len(term)<2 or term[-1] not in 'うくぐすつぬぶむるい':
                continue
        classes[term][pos]+=1
        if pos in ('noun','pronoun') and f.pos2!='数詞':
            tail=''.join(t.surface for t in tokens[i+1:i+8])
            # Observed case frames, independent of the target being taught.
            # Ambiguous evidence is intentionally kept separate.
            if f.pos3=='人名' or re.match(r'(?:が|は|も)(?:一人|二人|何人|たくさん)?(?:います|いません|いる|いた[。よ]|いな[かい])',tail):
                contexts['animate'].add(term)
            if re.match(r'(?:が|は|も)(?:一つ|二つ|たくさん)?(?:あります|ありません|ある|あった[。よ])',tail):
                contexts['inanimate'].add(term)
            if f.pos3=='地名' or re.match(r'(?:に|へ)(?:着[くい]|住|通[っう]|到着|寄[るっ]|向か|帰)|の(?:隣|前で|近く|横に)',tail):
                contexts['location'].add(term)
            if re.match(r'に(?:乗ります|乗った|乗っ|乗る)|で(?:行[くきっ]|通[っう]|帰[るろり])',tail):
                contexts['vehicle'].add(term)
            if re.match(r'を(?:手に取|持[っちつ])',tail):
                contexts['portable'].add(term)
        if pos in ('godan','ichidan') and i>0 and tokens[i-1].surface=='を':
            contexts['objectVerb'].add(term)
        if f.kanaBase:
            reading=''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in f.kanaBase)
            readings[term][reading]+=1


def read(filename):
    return json.loads(Path(filename).read_text(encoding='utf-8-sig'))


# The same corpus supplies ruby and pronunciation, independent of assessment.
for line in read('public/furigana.json'):
    add(line)
library=read('public/library.json')
courses=library['courses']
# Add independent vocabulary from reading and listening passages, not quizzes/solutions.
for paper in library['papers'].values():
    for exercise in paper:
        if exercise['bank'] in ('阅读','听力'):
            add(exercise['material'])
for row in sorted(Path('content/glossary').glob('*.txt')):
    for line in row.read_text(encoding='utf-8-sig').splitlines():
        add(line.partition('|')[0])
for entry in courses:
    for line in [entry['recall'],entry['grammar']['contrast'],entry['grammar']['connect']]:
        for example in re.findall(r'「([^」]+)」',line):
            add(example)

for c in courses:
    for w in c['words']:
        add(w['term'])
        if w['pos'] in ('名','专名','疑问词') and is_japanese.fullmatch(w['term']):
            classes[w['term']]['noun']+=10
        if w['term'] in classes:
            readings[w['term']][w['reading']]+=1000
    for line in c['criteria']['contrast'][:2]:
        add(line)

# Accept spelling variants of adjectives already in the course, e.g. a kana
# headword written with kanji by a learner. Do not load the full supplement in JS.
# Source of candidate spellings: project's Chinese Wiktionary supplement,
# CC BY-SA 4.0 (credits and attribution in public/credits.txt).
pronounced = {y for t,types in classes.items() if types['i'] or types['na'] for y in readings[t]}
for word, reading, _gloss, pos, *_ in read('public/dictionary.json'):
    if pos=='形容词' and reading in pronounced and word not in classes:
        tokens=tag(word)
        if len(tokens)==1 and category(tokens[0].feature) in ('i','na'):
            add(word)

groups=defaultdict(list)
for term,stats in sorted(classes.items()):
    kind=stats.most_common(1)[0][0]
    if kind=='noun' and 'verbalNoun' in stats:
        kind='verbalNoun'
    alias = readings[term].most_common(1)
    entry=term
    if alias:
        reading=alias[0][0]
        if reading!=term and re.search('[一-龯]', term) and re.fullmatch('[ぁ-ゖー]+', reading):
            # A one-mora noun alias would swallow particles in ordinary sentences.
            if kind in ('godan','ichidan','i','na','kuru','suru','pronoun') or len(reading)>=2:
                entry+=':'+reading
    groups[kind].append(entry)

content={k:' '.join(entries) for k,entries in sorted(groups.items())}
valencies=defaultdict(set)
for c in courses:
    for w in c['words']:
        if '段' in w['pos'] and not '自他' in w['pos']:
            if '段他' in w['pos']:valencies['transitive'].add(w['term'])
            if '段自' in w['pos']:valencies['intransitive'].add(w['term'])
for k,v in sorted(valencies.items()):
    content[k]=' '.join(sorted(v))
content['frames']={k:' '.join(sorted(v)) for k,v in sorted(contexts.items())}
out=Path(__file__).parent/'lexicon.json'
out.write_text(json.dumps(content,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(out.name, out.stat().st_size,'bytes',sum(map(len,groups.values())), 'lexemes')
print({k:len(v) for k,v in sorted(groups.items())})
