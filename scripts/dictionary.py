"""Build the 6-field teaching lexicon and Chinese Wiktionary supplement.

The editorial partition is independently authored. Tatoeba supplies only aggregate
usage counts. See docs/lexicon.md and public/credits.txt for scope and licensing.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

from fugashi import Tagger
from opencc import OpenCC
import jaconv
import pyopenjtalk as jt

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'content/lexicon'
CC = OpenCC('t2s')
UNI = Tagger()
KANJI = re.compile('[一-龯々]')
HEAD = re.compile('[ぁ-ゖァ-ヺー一-龯々ヶ]{1,16}')
KANA = re.compile('[ぁ-ゖー]+')
SMALL = re.compile('[ゃゅょぁぃぅぇぉゎ]')
TOKEN = 'https://kaikki.org/zhwiktionary/日語/index.html'
PC = {'noun':'名词','verb':'动词','adj':'形容词','adj_noun':'形容动词','pron':'代词',
      'prefix':'前缀','suffix':'后缀','adv':'副词','conj':'接续','phrase':'短语',
      'interj':'感叹词','particle':'助词','postp':'后置词','num':'数词','det':'连体词',
      'counter':'量词','classifier':'量词','intj':'感叹词','proverb':'谚语','adnominal':'连体词'}
BLOCK = set('archaic obsolete historical rare slang vulgar offensive derogatory dated dialectal regional '
            'nonstandard alt-of form-of no-gloss poetic literary colloquial uncommon slur proscribed '
            'pejorative Internet expletive sarcastic childish error-lua-exec'.split())
RAW_TAG = re.compile('古典|不常用|已廢|棄用|舊式|古舊|方言|地方用語|區域用語|粗俗|隱語|俗語|罵|俚語|貶義|近畿|鹿兒島|津輕|關西|江戶時代|俗寫|舊字')
GLOSS_BAD = re.compile(r'[a-zA-Z]{4,}|異體|异体|假名[寫写]|古音|拼写|缩写|俗写|异形|变体|异表记|变形词'
                       r'|旧字体|旧字形|的另一种写法|旧假名|非标准写法|带有侮辱|轻蔑的称呼|蠢货|笨蛋'
                       r'|⟨|[{}\[\]\n<>#]|^指代$|弃用|古典日语|古旧|粤语|方言中|侮辱语|粗口|脏话|詈语|詈词|骂人'
                       r'|[贬貶]义|下流|粗俗|贱人|色情|性交|性器|交配|阴茎|阴道|精液|自慰|淫|妓女|乳房|睾丸|性欲|排泄物|粪便|大便|拉屎|妓院|裸照|性行为')
# Restrict the imported learner-facing supplement to unmarked modern uses.
REJECT = set('い わ て が ど ぢ じ け ぬ 儂 俺 おれ 御前 おまえ あんた あいつ 奴 ばか 馬鹿 くそ 糞 畜生 ちくしょう '
             'お前 しね あんた 自殺 罵詈雑言 尻拭い くそっ ばば けつ まし 田中 食う ざまあ 覚醒剤 露出狂 おい ケモナー くたばれ てめえ 貴様 こいつ そいつ やばい ケモナー あほ アホ ばばあ じじい くだらねえ ちんこ 馬鹿野郎'.split())
PREFERRED = {
    '三':'さん','四':'よん','七':'なな','手紙':'てがみ','日本語':'にほんご','日本':'にほん',
    '明日':'あした','私':'わたし','明後日':'あさって','喫茶店':'きっさてん',
}
def load(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))

def write(path,value):
    p = Path(path)
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',
                 encoding='utf8',newline='\n')

def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()

def morae(reading):
    return SMALL.sub('',reading)

@lru_cache(None)
def candidates(term, sound):
    """UniDic entries for the requested reading, including alternate parses."""
    accents = []
    for nodes in UNI.nbestToNodeList(term,18):
        if len(nodes)!=1: continue
        item = nodes[0].feature
        if not item.kana or jaconv.kata2hira(item.kana)!=sound: continue
        for mark in (item.aType or '').split(','):
            if mark.isdigit() and int(mark) not in accents:
                accents.append(int(mark))
    return accents

@lru_cache(None)
def jtalk(term,sound):
    units=jt.run_frontend(term)
    if not units or any(n['chain_flag']==0 for n in units[1:]): return None,''
    if ''.join(jaconv.kata2hira(n['read']) for n in units)==sound:
        return units[0]['acc'], 'jt' if len(units)==1 else 'jt-compound'
    # Some counters have contextual voicing, e.g. 何本 → なんぼん.
    if ''.join(jaconv.kata2hira(n['pron']) for n in units).replace('’','')==sound:
        return units[0]['acc'],'jt-pron'
    return None,''

def wiki_accent(sound, entry):
    """Reject incomplete pitch encodings; never guess a missing mora.

    kìssáꜜtèǹ marks the drop after さ in きっさてん. The geminate consonant っ
    occupies its own mora despite there being no corresponding accented vowel.
    """
    units=morae(sound)
    tags=entry.get('tags',[])
    if '東京' not in entry.get('raw_tags',[]): return None
    if 'Heiban' in tags:return 0
    if 'Atamadaka' in tags:return 1
    if 'Odaka' in tags:return len(units)
    roman=entry.get('roman','')
    if 'Nakadaka' not in tags or roman.count('ꜜ')!=1: return None
    def tones(s):
        return len(re.findall('[\u0300\u0301]',unicodedata.normalize('NFD',s)))
    voiced_positions=[i+1 for i,syllable in enumerate(units) if syllable!='っ']
    before=tones(roman.split('ꜜ')[0])
    if tones(roman)!=len(voiced_positions) or not 1<before<len(voiced_positions):return None
    return voiced_positions[before-1]

def reading(d):
    word=d['word']
    for form in d.get('forms',[]):
        if 'canonical' in form.get('tags',[]) and form.get('form')==word:
            s=word
            for char,sound in form.get('ruby',[]):s=s.replace(char,sound,1)
            s=jaconv.kata2hira(s)
            if KANA.fullmatch(s):return s
    s=jaconv.kata2hira(word)
    return s if KANA.fullmatch(s) else ''

def load_counts():
    snapshot=DATA/'frequency.tsv'
    meta=load(DATA/'frequency-source.json')
    assert digest(snapshot)==meta['snapshotSha256'], 'Frequency snapshot changed without metadata'
    freq={};totals=defaultdict(Counter)
    for line in snapshot.read_text(encoding='utf8').splitlines():
        word,sound,t,c=line.split('\t')
        freq[word,sound]=int(t)+20*int(c)
        totals[word].update({'public':int(t),'lesson':int(c)})
    return freq,totals,meta

def load_core():
    rows=[]
    for line in (DATA/'core.tsv').read_text(encoding='utf-8-sig').splitlines():
        word,r,pos,zh,ex,accent,method,gloss_source,ex_source=line.split('|')
        assert all([word,r,pos,zh,ex,method,gloss_source,ex_source]),word
        rows.append(([word,r,zh,pos,ex,int(accent)],method,gloss_source,ex_source))
    assert len(rows)==len({r[0] for r,*_ in rows})==len({r[4] for r,*_ in rows})==3000
    return rows

def clean_wiki(path, freq, core):
    stats=Counter()
    variants=defaultdict(list)
    accents=defaultdict(list)
    for line in Path(path).open(encoding='utf8'):
        d=json.loads(line)
        if d.get('lang_code')!='ja' or d.get('pos') not in PC:continue
        w=d['word']
        if w in REJECT or not HEAD.fullmatch(w) or (len(w)==1 and not KANJI.search(w)):continue
        r=reading(d)
        if not r or r.startswith('ー') or len(r)>32:continue
        key=w,r
        # Verified Tokyo accent metadata only. Multiple established readings
        # such as 明日/あす・あした are never merged into one phonetic form.
        for snd in d.get('sounds',[]):
            value=wiki_accent(r,snd)
            if value is not None and value not in accents[key]: accents[key].append(value)
        if key in core:continue
        if (w in {'三','手紙'} and PREFERRED[w]!=r) or (w=='一' and r!='いち') or (w=='昨日' and r not in {'きのう','さくじつ'}):
            stats['rejectedRareReading']+=1
            continue
        examples=[];meanings=[]
        for sense in d.get('senses',[]):
            if BLOCK.intersection(sense.get('tags',[])) or RAW_TAG.search(' '.join(sense.get('raw_tags',[]))):
                stats['excludedSenses']+=1
                continue
            accepted=False
            for g in sense.get('glosses',[]):
                if not 1<=len(g)<=50:continue
                z=CC.convert(g.strip('。 　 '))
                if not KANJI.search(z) or GLOSS_BAD.search(z) or (z==w and len(w)==1):continue
                if re.search(r"以下词条|尚未创建|请求添加|请求补充|参见|仅按字面|按字面意思|已废|古语|古代用|古时|\(过时|主要用于西日本|卑称|蔑称|地方话|下流话|闭嘴|滚出去|垃圾话|淫|妓|性交|买春|强奸|肛门|屁|屎|粪|约炮|白痴|低能|傻子|混蛋|蠢货|死去吧|汝：|畜生|裸露|大麻|自慰|屌|王八蛋|性器|性欲|死ね",z): continue
                if re.search(r"[：:，、；]$|[【】〔〕]",z): continue
                if z not in meanings:meanings.append(z)
                accepted=True
            if not accepted:continue
            for ex in sense.get('examples',[]):
                txt=ex.get('text','').strip()
                if ex.get('ref') or w not in txt or not 7<=len(txt)<=38:continue
                if not re.fullmatch('[一-龯々ぁ-ゖァ-ヺー、]+[。？]',txt):continue
                if re.search('てめ|くそ|ちくしょう|ぶっ|馬鹿|ふざけ|バカ|ねえ|だろうが|殺|殴|死|犯|嫌い|うるせ|じゃね|やが|しろ|しね|エロ|性欲|裸|人種|糞|暴力|おまえ|奴|私達はみんな',txt):continue
                examples.append(txt)
        if not meanings:continue
        attrs=PC[d['pos']]
        if attrs in ('助词','前缀','后缀','量词','后置词'):continue
        gloss='；'.join(meanings[:2])
        variants[key].append((gloss,attrs,examples[0] if examples else ''))
    records=[]
    for (w,r),opts in variants.items():
        # Resolve unlabelled, very rare readings when an independently attested
        # default exists. Do not prefer the existence of an example over usage.
        uni=candidates(w,r)
        tokyo=accents[w,r]
        if w in PREFERRED and PREFERRED[w]!=r and not(uni or tokyo or freq.get((w,r),0)):
            stats['unattestedVariant']+=1
            continue
        a=next(iter(uni or tokyo),None)
        if a is not None and a>len(morae(r)):a=None
        z,p,e=opts[0]
        records.append([w,r,z,p,e,a])
    records.sort(key=lambda x:(-freq.get((x[0],x[1]),0),x[5] is None,len(x[0]),x[0],x[1]))
    return records,accents,stats

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('wiktionary',type=Path,help=TOKEN)
    cli.add_argument('--output',type=Path,default=ROOT/'public/dictionary.json')
    args=cli.parse_args()
    core=load_core()
    freq,totals,meta=load_counts()
    rank=lambda x:totals[x]['public']+20*totals[x]['lesson']
    core.sort(key=lambda item:(-rank(item[0][0]),item[0][0]))
    additional=[]
    for line in (DATA/'additional.tsv').read_text(encoding='utf8').splitlines():
        w,r,pos,zh,ex,accent=line.split('|')
        value=int(accent) if accent else None
        assert w in ex and r and zh and pos
        if value is not None:
            assert value in candidates(w,r) or value==jtalk(w,r)[0],(w,r,value)
        additional.append([w,r,zh,pos,ex,value])
    source={(r[0],r[1]) for r,*_ in core}
    source.update((row[0],row[1]) for row in additional)
    wiki,accents,counts=clean_wiki(args.wiktionary,freq,source)
    methods=Counter()
    settings=load(ROOT/'content/readings.json')['accent']
    for row,method,_,_ in core:
        w,r,z,p,e,a=row
        assert rank(w)>0 and KANA.fullmatch(r) and w in e and len(e)>=6 and e[-1] in '。？！',row
        assert 0<=a<=len(morae(r)),row
        if method.startswith('uni'):assert a in candidates(w,r), (row,candidates(w,r))
        elif method.startswith('jt'):assert (a,method)==jtalk(w,r),(row,method,jtalk(w,r))
        elif method=='setting':
            assert a==settings.get(w) and (a in candidates(w,r) or a==jtalk(w,r)[0]),(w,r,a)
        elif method.startswith('zhw-'):assert a in accents[w,r],(row,accents[w,r])
        else:raise AssertionError(method)
        methods[method]+=1
    out=[row for row,*_ in core]+additional+wiki
    assert len({(w,r) for w,r,*_ in out})==len(out)
    write(args.output,out)
    if args.output.resolve()==(ROOT/'public/dictionary.json').resolve():
        write(ROOT/'src/data/lexicon-meta.json', {'core':len(core),'usage':len(additional)})
    print('Entries:',len(out),'ranked:',len(core),'usage:',len(additional),'supplement:',len(wiki))
    print('Corpus sentences:',meta['publicSentences'],'methods:',dict(methods),'source filters:',dict(counts))
    print('Input SHA256:',digest(args.wiktionary),'output:',digest(args.output))

if __name__=='__main__':main()
