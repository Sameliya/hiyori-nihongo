"""Offline authoring step. Align the Japanese text, lemma boundaries, accent and narration."""
import argparse
import hashlib
import json,re,collections
import subprocess
from pathlib import Path
import fugashi,jaconv,pyopenjtalk as jt
from sudachipy import dictionary
from functools import lru_cache

def read(p):return json.loads(Path(p).read_text(encoding='utf-8-sig'))
def write(p,d):
    file = Path(p)
    newline = '\r\n' if file.exists() and file.read_bytes().endswith(b'\r\n') else '\n'
    file.write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',
                    encoding='utf8', newline=newline)


def glossary_reference(current):
    # The published supplementary glossary predates the main word-card revisions.
    # Only this glossary may use the historical fallback. Course cards always
    # use the current dictionary, including the reviewed 喫茶店 and おっしゃる.
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release-glossary', action='store_true',
                        help='use the archived fallback for the original supplementary glossary (full Git clone)')
    if not parser.parse_args().release_glossary:
        return current
    rev = 'ed2d5ff94d6c7838d4049aed1f3fbfeba7cf7722'
    try:
        raw = subprocess.check_output(['git', 'show', rev + ':dictionary.json'],
                                      stderr=subprocess.PIPE,
                                      creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except (OSError, subprocess.CalledProcessError):
        parser.error('The original dictionary requires a full Git clone. See docs/authoring.md.')
    if hashlib.sha256(raw).hexdigest() != '45f89187feed42b05669415a2d90e8bf60ce9f66c996f35afc653f8f663b09f5':
        parser.error('Archived pronunciation reference failed its SHA-256 check.')
    print('Replaying supplementary glossary using', rev + ':dictionary.json')
    return json.loads(raw)


reference = read('public/dictionary.json')
glossary_source = glossary_reference(reference)
hira=jaconv.kata2hira
uni=fugashi.Tagger()
suda=dictionary.Dictionary().tokenizer()
lib=read('.scratch/source.json')
cfg=read('content/readings.json')
exam_edits={f.stem.split('-')[-1]:read(f) for f in Path('content').glob('exam-reading-*.json')}
speech_edits={}
for f in Path('content').glob('readings-*.json'):
    options=read(f)
    cfg['context'].update(options.get('context',{}))
    speech_edits.update(options.get('replace',{}))
exceptions=read('content/exceptions.json')
explainer={}
for name in ['phrases','core','a','b','c']:
    for line in Path('content/glossary/'+name+'.txt').read_text(encoding='utf-8-sig').splitlines():
        if not line.strip(): continue
        term,yomi,typ,meaning=line.split('|')
        explainer.setdefault((term,yomi),{'term':term,'reading':yomi,'pos':typ,'zh':meaning,'example':'','day':0,'supplement':True})
        if name=='phrases' and len(term)>1:exceptions[term]=yomi
exceptions.pop('来る',None)
exceptions.pop('得る',None)
exceptions.pop('開く',None)
exceptions.pop('開き',None)
forced=re.compile('|'.join(sorted(map(re.escape,exceptions),key=len,reverse=True))+r'|何(?=[をがにもかはとでの、。])|十分(?=かか|遅|早|以内|を過|は待|以上|も待)')
def chosen(m):
    key=m.group()
    if key=='何':return 'なん' if m.string[m.end():m.end()+1] in 'とでの' else 'なに'
    if key=='十分':return 'じゅっぷん'
    return exceptions[key]
has_kanji=re.compile('[一-龯々]')
def accent_lookup(rows):
    return {(w,r):a for w,r,_,_,_,a in rows if a is not None}
pitch_ref = accent_lookup(reference)
glossary_ref = pitch_ref if glossary_source is reference else accent_lookup(glossary_source)
all_words=collections.defaultdict(set)
pitch_log=[]
for d in lib['courses']:
    for w in d['words']:all_words[w['term']].add(w['reading'])
kanji_terms={w:next(iter(rs)) for w,rs in all_words.items() if len(rs)==1 and len(w)>=2 and has_kanji.search(w)}
@lru_cache(None)
def word_accent(term,yomi,*,supplement=False):
    if term in cfg['accent']:return cfg['accent'][term],'editor'
    tokens=uni(term)
    if len(tokens)==1:
        feat=tokens[0].feature
        if feat.kana and yomi==hira(feat.kana) and feat.aType and feat.aType.split(',')[0].isdigit():
            return int(feat.aType.split(',')[0]),'uni'
        for opt in uni.nbestToNodeList(term,9):
            if len(opt)!=1:continue
            feat=opt[0].feature
            if feat.kana and yomi==hira(feat.kana) and feat.aType and feat.aType.split(',')[0].isdigit():
                return int(feat.aType.split(',')[0]),'uni-alt'
    fallback = glossary_ref if supplement else pitch_ref
    if (term,yomi) in fallback:return fallback[(term,yomi)],'reference'
    jp=jt.run_frontend(term)
    if jp and ''.join(hira(n['read']) for n in jp)==yomi and not any(n['chain_flag']==0 for n in jp[1:]):return jp[0]['acc'],'compound'
    return None,'phrase'
def align(text,rules):
    tokens=list(suda.tokenize(text))
    local={s:y for key,v in cfg['context'].items() if key in text for s,y in v.items()}
    out=[]
    i=0
    while i<len(tokens):
        t=tokens[i];start=t.begin()
        if start>(tokens[i-1].end() if i else 0):out.append([text[tokens[i-1].end() if i else 0:start]])
        word=t.surface()
        found=False
        for j in range(min(len(tokens),i+9),i,-1):
            k=text[start:tokens[j-1].end()]
            val=local.get(k) or rules.get(k)
            if k=='店' and text.startswith('長年店を守った'):val='みせ'
            if k=='箱':val='はこ'
            if k=='雨':val='あめ'
            if k=='下' and '時計の下' in text:val='した'
            if k=='行っ' and '夜行バスで行っ' in text:val='いっ'
            if k=='方' and text[:start].endswith(('申し込んだ','店の','来られない','利用される','受付の','予約した','注文された')):val='かた'
            if k=='柄':
                val='がら' if text[:start].endswith(('同じ','布の','花','模様の')) else 'え' if text[:start].endswith(('傘の','骨や')) else val
            if k=='市場' and day==61:val='いちば'
            if k=='十分':val='じゅうぶん'
            if k=='開く':val='ひらく' if not re.search('(窓|ドア|扉|店|門)が.{0,4}開く',text) else 'あく'
            if k in ['開き','開い'] and re.search('(窓|ドア|扉|店|門|本館)が.{0,4}開[きい]',text):val='あ'+k[1]
            if k=='何' and text[tokens[j-1].end():tokens[j-1].end()+1] in ['を','が','に','も','か','は','、','。']:val='なに'
            if val and (has_kanji.search(k) or len(k)>=3):
                out.append([k,val] if has_kanji.search(k) else [k])
                i=j;found=True;break
        if found:continue
        reading=hira(t.reading_form())
        lemma=t.dictionary_form()
        item=[word]
        if has_kanji.search(word) and re.fullmatch('[ぁ-ゖー]+',reading):item.append(reading)
        if lemma!=word and lemma!='*':
            if len(item)==1:item.append('')
            item.append(lemma)
        out.append(item)
        i+=1
    start=0
    for m in forced.finditer(text):
        start=0;left=right=-1
        for i,t in enumerate(out):
            if start==m.start():left=i
            start+=len(t[0])
            if start==m.end():right=i+1;break
        if left>=0 and right>left:
            out[left:right]=[[m.group(),chosen(m)] if has_kanji.search(m.group()) else [m.group()]]
    for i in range(len(out)-2,-1,-1):
        if ''.join(x[0] for x in out[i:i+3])=='ともったいながる':
            out[i:i+3]=[['と'],['もったいながる']]
    for i,t in enumerate(out):
        if len(t)>2 and t[2]=='いらしゃる':t[2]='いらっしゃる'
        if t[0]=='今晩は':out[i:i+1]=[['今晩','こんばん'],['は']]
        if t[0]=='託せ' and len(t)>2:t[2]='託す'
    assert ''.join(t[0] for t in out)==text,(text,out)
    return out
parts={}
packs=collections.defaultdict(dict)
possible=collections.defaultdict(list)
def choose_pronunciation(term,reading):
    forced={'番号札':'バンゴーフダ','丈夫':'ジョーブ','二十日':'二十日','すし屋':'すし屋','てはいけない':'てはいけない','というのは':'というのは','わけではない':'わけではない','ならでは':'ならでは'}
    if term in forced:return forced[term]
    if term in ['拾う','通う','追う','問う','そろう']:return term
    candidate=jaconv.hira2kata(reading)
    if not re.search('ウ|イ',candidate):return candidate
    base=jt.g2p(term).lower().split()
    guess=jt.g2p(candidate).lower().split()
    if len(base)==len(guess) and base!=guess:
        changes=[(guess[i-1] if i else '',p,q) for i,(p,q) in enumerate(zip(guess,base)) if p!=q]
        if all(triple in [('o','u','o'),('e','i','e')] for triple in changes):return term
    return candidate
def audio(group,key,text=None,speed=0.97,pitch=-2,accent=None):
    pronunciation=re.sub(r'十分(?=かか|遅|早|以内|を過|は待|以上|も待)','１０分',text or key)
    pronunciation=pronunciation.replace('二十分','２０分').replace('三十分','３０分').replace('二１０分','２０分').replace('三１０分','３０分').replace('一日間違','いちにち間違')
    pronunciation=pronunciation.replace('停留所','テイリュウジョ').replace('改札口','カイサツグチ').replace('校正刷り','コウセイズリ').replace('番号札','バンゴウフダ')
    pronunciation=re.sub('(窓|ドア|扉|店|門|本館)(が.{0,4})開([きいく])',r'\1\2あ\3',pronunciation)
    pronunciation=re.sub('何(?=[をがにもかは])','なに',pronunciation)
    pronunciation=pronunciation.replace('夜市','よいち').replace('傘の柄','かさのえ').replace('同じ柄','おなじがら').replace('骨や柄','ほねやえ').replace('直売所','チョクバイジョ')
    if group=='day7' and '市場' in pronunciation and day==61:
        pronunciation=pronunciation.replace('市場','いちば')
    pronunciation=pronunciation.replace('何時ごろ','なんじごろ').replace('二杯','にはい').replace('一列','いちれつ').replace('時計の下','時計のした').replace('夜行バスで行っ','夜行バスでいっ').replace('昼ごろ雨','昼ごろあめ').replace('申し込んだ方','申し込んだかた').replace('制作会社','セイサクガイシャ')
    for old,new in speech_edits.items():
        pronunciation=pronunciation.replace(old,new)
    for old,new in exam_edits.get(group[4:],{}).items():
        pronunciation=pronunciation.replace(old,new)
    value={'text':cfg['audio'].get(key,pronunciation),'pitch':pitch,'speed':speed}
    if accent is not None:value['accent']=accent
    packs[group][key]=value
def examKeys(q,id):
    if q['bank']!='听力':return
    pack='exam'+id
    for i,line in enumerate(q['material'].splitlines()):
        audio(pack,line,speed=pace,pitch=-4.6 if i%2 else -1.2)
    if q['type']!='即时应答':audio(pack,q['prompt'],speed=pace)
    if q['type'] in ['即时应答','概要理解','发话表达']:
        for s in q['answers']:audio(pack,s,speed=pace)
for lv,paper in lib['papers'].items():
    pace={'N5':0.83,'N4':0.9,'N3':0.96,'N2':1,'N1':1.03}[lv]
    for q in paper:examKeys(q,lv)
for d in lib['courses']:
    day=d['day']
    group='day'+str((day-1)//10+1)
    pace=.85 if day<=15 else .9 if day<=35 else .97 if day<=60 else 1.0 if day<=85 else 1.045
    rules={**kanji_terms,**cfg['common'],**{w['term']:w['reading'] for w in d['words']}}
    def annotate(s):
        if s not in parts:parts[s]=align(s,rules)
        for t in parts[s]:
            if has_kanji.search(t[0]):
                possible[(t[0],t[1] if len(t)>1 else '')].append(str(day))
    for w in d['words']:
        term,yomi=w['term'],w['reading']
        accent,source=word_accent(term,yomi)
        pitch_log.append([str(day),term,yomi,str(accent),source])
        if accent is not None:w['accent']=accent
        audio(group,term+'・'+yomi,choose_pronunciation(term,yomi) if source!='phrase' or term=='番号札' else term,speed=min(.95,pace),accent=accent)
        annotate(w['example'])
        audio(group,w['example'],speed=pace)
    for s in [d['grammar']['example'],d['speak'][1],d['translation'][1],d['essay'][2],d['japanese']]:
        annotate(s)
        audio(group,s,speed=pace)
    for k,line in enumerate(d['listen']):
        s=line['jp']
        annotate(s);audio(group,s,speed=pace,pitch=-4.6 if k%2 else -1.2)
    for part in d['parts']:
        if part['tag']!='省略':annotate(part['text'])
write('public/library.json',lib)
write('public/furigana.json',parts)
for (term,yomi),w in explainer.items():
    acc,source=word_accent(term,yomi,supplement=True)
    if acc is not None and not re.search('助詞|助词|助动|接尾|接头|接续|缩约|形式名词',w['pos']) and acc<=len(re.sub('[ゃゅょぁぃぅぇぉゎ]','',yomi)):
        w['accent']=acc
terms=collections.defaultdict(list)
for w in explainer.values():terms[w['term']].append(w)
for d in lib['courses']:
    for s in [d['japanese'],*[i['jp'] for i in d['listen']],d['grammar']['example'],d['speak'][1],*[w['example'] for w in d['words']]]:
        for row in parts[s]:
            selected=terms.get(row[0]) or (terms.get(row[2]) if len(row)>2 else None)
            for w in selected or []:
                if len(row)==2 and row[1]!=w['reading']:continue
                if w['day']==0 or (len(w['example'])>75 and len(s)<65):
                    w.update({'example':s,'day':d['day']})
glossary=[w for w in explainer.values() if w['day']]
# The shortest candidate can be a different reading, or the stem of a verb
# instead of the noun. Preserve original day/voice IDs while pinning the sense.
preferred = read('content/glossary-examples.json')
for w in glossary:
    term,yomi=w['term'],w['reading']
    clue=preferred.get(term+'・'+yomi)
    if clue:
        w['example']=clue['example']
        if term not in w['example']:raise ValueError('Missing glossary term: '+term)
    shown={'は':'わ','へ':'え','を':'お'}.get(term,yomi)
    if re.search('助词|助动|接尾|接头|接续|缩约|形式名词|礼貌过去|礼貌否定|连用形',w['pos']):w.pop('accent',None)
    audio('gloss',term+'・'+yomi,choose_pronunciation(term,shown),speed=.91,accent=w.get('accent'))
for phrase,pron,accent in [('雨が','アメガ',1),('飴が','アメガ',0),('箸が','ハシガ',1),('橋が','ハシガ',2),('端が','ハシガ',0)]:
    audio('pitch',phrase,pron,speed=.8,accent=accent)
for term,yomi in read('content/kanji-focus.json').values():
    key=term+'・'+yomi
    if not any(key in pack for pack in packs.values()):
        audio('kanji',key,choose_pronunciation(term,yomi),speed=.88)
write('public/glossary.json',glossary)
for k,group in packs.items():write('content/voice-'+k+'.json',group)
Path('.scratch/pitch.tsv').write_text('\n'.join('\t'.join(x) for x in pitch_log),encoding='utf8')
Path('.scratch/reading.tsv').write_text('\n'.join('\t'.join([w,r,','.join(sorted(set(days),key=int))]) for ((w,r),days) in sorted(possible.items(),key=lambda p:(len(p[0][0]),p[0][0]))),encoding='utf8')
print(len(lib['courses']),'days',len(parts),'ruby strings',len(possible),'kanji forms',len(pitch_log),'words',collections.Counter(x[-1] for x in pitch_log))
print({k:len(v) for k,v in packs.items()})
