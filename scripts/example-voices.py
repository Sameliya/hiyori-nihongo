"""Build missing local pronunciation and ruby for the authored lexicon only.

Use --prepare for the text sources. --render uses the same TTS as scripts/voice.py.
After editing the dictionary, use --incremental --verify instead of --prepare
and --render. It compares the new prompts to the current pack's source snapshot,
reuses identical clips by key, and renders just the new or changed prompts.
--verify checks new and reused keys and writes the small release-audit report.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import io
import json
import os
from pathlib import Path
import re
import sys

import jaconv
import numpy as np
import pyopenjtalk as jt
import soundfile as sf
from sudachipy import dictionary

ROOT = Path(__file__).resolve().parents[1]
SCRATCH = ROOT/'.scratch/sensei'
sys.path.insert(0, str(ROOT/'scripts'))
from voice import render

def read(name):
    return json.loads((ROOT/name).read_text(encoding='utf-8-sig'))

def save(name, data, compact=True):
    source = json.dumps(data, ensure_ascii=False, separators=(',',':') if compact else None,
                        indent=None if compact else 2)
    (ROOT/name).parent.mkdir(parents=True, exist_ok=True)
    (ROOT/name).write_text(source+'\n', encoding='utf8', newline='\n')


def data():
    meta = read('src/data/lexicon-meta.json')
    return read('public/dictionary.json')[:meta['core']+meta['usage']]


def legacy():
    # Index first. A text in an existing pack must never get a second recording.
    found = {}
    for path in sorted((ROOT/'src/data').glob('voice-*.json')):
        if path.stem == 'voice-examples':
            continue
        group = path.stem[6:]
        src = read(Path('content')/path.name)
        for key, (i,n) in read(path).items():
            found[key] = (group, i, n, src[key])
    return found


hira = jaconv.kata2hira
KANJI = re.compile('[一-龯々]')
RULES = {
    **read('content/readings.json')['common'], **read('content/exceptions.json'),
    '何時間':'なんじかん','何歳':'なんさい','何百':'なんびゃく','何千':'なんぜん',
    '何枚':'なんまい','何本':'なんぼん','何頭':'なんとう','何事':'なにごと',
    '十歳':'じゅっさい','五十個':'ごじゅっこ','三列':'さんれつ','九時':'くじ',
    '四人組':'よにんぐみ','一点':'いってん','十ポンド':'じゅっぽんど','四秒':'よんびょう','四冊':'よんさつ','四月':'しがつ','半分':'はんぶん',
    '一時半':'いちじはん','一万歩':'いちまんぽ','二冊':'にさつ','二週間':'にしゅうかん',
    '十ページ':'じゅっぺーじ', '十二人':'じゅうににん','十人':'じゅうにん',
    '一日':'いちにち','その後':'そのご','日本語':'にほんご','箱':'はこ',
    '案内所':'あんないじょ','休憩所':'きゅうけいじょ','案内人':'あんないにん',
    '今日中':'きょうじゅう','金属板':'きんぞくばん','鏡':'かがみ','米':'こめ',
    '休館日':'きゅうかんび','翌日':'よくじつ','一組':'ひとくみ','気に入る':'きにいる',
    '人手不足':'ひとでぶそく','確認不足':'かくにんぶそく','富士山':'ふじさん',
    '得る':'える','言う':'いう','端':'はし','下':'した',
}

# Scope each disambiguation to a phrase that identifies the intended meaning.
# A third field supplies the dictionary form for an inflected visible token.
CONTEXT = {
    '朝九時に開く':('開く','あく'),
    '何時に開きます':('開き','あき','開く'),
    '穴が開いた':('開い','あい','開く'),
    '雪が降ります':('降り','ふり','降る'),
    '自転車で行った':('行っ','いっ','行く'),
    '実を結んだ':('実','み'),
    '席が空く':('空く','あく'),
    '夕食はその後で':('その後','そのあと'),
    'その後で散歩':('その後','そのあと'),
    '商店街の灯':('灯','ひ'),
    '休む方には':('方','かた'),
    '得意な方に':('方','かた'),
    '営業を始めた方':('方','かた'),
    'こっちにある方':('方','ほう'),
    '話し方の方に':('方','ほう'),
    '私の方が':('方','ほう'),
    '胸に抱いた':('抱い','だい','抱く'),
    '朝の市場':('市場','いちば'),
    '封筒の表':('表','おもて'),
    '日本語の訳':('訳','やく'),
    '靴が汚れる':('汚れる','よごれる'),
    '今日の社会':('今日','こんにち'),
    '私が入れなくても':('入れ','はいれ','入る'),
    '予約なしで入れ':('入れ','はいれ','入る'),
    '予約無しで入れ':('入れ','はいれ','入る'),
    '十人入れます':('入れ','はいれ','入る'),
    'お客さんが入れます':('入れ','はいれ','入る'),
    'この料理はとても辛い':('辛い','からい'),
}

# TTS substitutions do not affect the spelling students see or the audio key.
NARRATE = {
    '何を':'なにを','何が':'なにが','何に':'なにに','何か':'なにか',
    '木の下で':'木のしたで','時計の下で':'時計のしたで',
    '何ですか':'なんですか','何と名づける':'なんと名づける',
    '何千部':'なんぜんぶ','何百枚':'なんびゃくまい',
    '五分です':'ごふんです','五分しか':'ごふんしか',
    '朝九時に開く':'朝九時にあく','何時に開きます':'何時にあきます',
    '穴が開いた':'穴があいた','雪が降ります':'雪がふります',
    '申し出を断って':'申し出をことわって','席が空く':'席があく',
    '夕食はその後で':'夕食はそのあとで','その後で散歩':'そのあとで散歩',
    '案内人':'あんないにん','こっちにある方':'こっちにあるほう',
    '始めた方が対象':'始めたかたが対象',
    '庭によく日が':'庭によくひが','一言添える':'ひとこと添える',
    'ため船は':'ためふねは','ため道が':'ためみちが',
    '同じ話ばかり':'同じハナシばかり','左腕に':'ひだりうでに',
    '封筒の表に':'封筒のおもてに','朝の市場':'朝のいちば',
    '日本語の訳を':'日本語のやくを','すぐ上に':'すぐうえに',
    '少しずつ手を':'すこしずつテを','とても辛い':'とてもからい',
    '自ら店に':'自らみせに','同じ人は':'同じひとは',
    '一目で':'ひとめで','靴が汚れる':'靴がよごれる',
    'ごとに分別':'ごとにぶんべつ','銅版で':'ドーハンで',
    '今日の社会':'こんにちの社会','私が入れなくても':'私がハイレなくても',
    '予約なしで入れ':'予約なしでハイレ','予約無しで入れ':'予約無しでハイレ',
    '十人入れます':'十人ハイレます','お客さんが入れます':'お客さんがハイレます',
}

def segment(text,term,reading,tokenizer):
    if text == '写真に一言添える。':
        return [['写真','しゃしん'],['に'],['一言','ひとこと'],['添える','そえる'],['。']]
    tokens = list(tokenizer.tokenize(text))
    rules = RULES.copy()
    if KANJI.search(term) or len(term)>=3:
        rules[term] = reading
    fixed = {}
    for scope, value in CONTEXT.items():
        if scope in text:
            target=value[0]
            fixed[text.index(scope)+scope.index(target)] = value
    out = []
    i = 0
    while i<len(tokens):
        token = tokens[i]
        pos = token.begin()
        word = token.surface()
        item = None
        for j in range(min(i+7,len(tokens)), i, -1):
            part = text[pos:tokens[j-1].end()]
            if pos in fixed and fixed[pos][0]==part:
                item=list(fixed[pos])
            elif part=='何':
                item=[part, 'なに' if text[pos+1:pos+2] in 'をがにもかは、。' else 'なん']
            elif part in rules:
                item = [part,rules[part]] if KANJI.search(part) else [part]
            if item:
                out.append(item)
                i=j
                break
        else:
            lemma=token.dictionary_form()
            item=[word]
            if KANJI.search(word):
                item.append(hira(token.reading_form()))
            if lemma!=word and lemma!='*':
                if len(item)==1:item.append('')
                item.append(lemma)
            out.append(item)
            i+=1
    assert ''.join(x[0]for x in out)==text, (text,out)
    return out


def pronounce(text):
    for source,corrected in NARRATE.items():
        text=text.replace(source,corrected)
    return text


def surface(parts, phonetic=False):
    text=''
    for token in parts:
        w=token[0]
        r=token[1] if len(token)>1 and token[1] else w
        if phonetic:
            r={'は':'わ','へ':'え','てはいけない':'てわいけない','ならでは':'ならでわ',
               'こんにちは':'こんにちわ','どういう':'どうゆう','そういう':'そうゆう'}.get(w,r)
        text+=r
    return text.replace('そういうこと','そうゆうこと') if phonetic else text


def sounds(text):
    return ''.join(n['pron'] for n in jt.run_frontend(text))


def cleaned(text):
    return re.sub('[^ぁ-ゖー]','',hira(text)).replace('ぢ','じ').replace('づ','ず')


LENGTHS = {
    c: tails for vowels, tails in [
        ('あかさたなはまやらわがざだばぱゃぁ','あ'),
        ('いきしちにひみりぎじぢびぴぃ','い'),
        ('うくすつぬふむゆるぐずづぶぷゅぅゔ','う'),
        ('えけせてねへめれげぜでべぺぇ','いえ'),
        ('おこそとのほもよろごぞどぼぽょぉ','うお'),
    ] for c in vowels
}


def agrees(written, heard):
    a,b=cleaned(written),cleaned(heard)
    if len(a)!=len(b):return False
    return all(x==y or (i>0 and y=='ー' and x in LENGTHS.get(a[i-1],'')) for i,(x,y) in enumerate(zip(a,b)))


def contains(phonetic, expected):
    value,target=cleaned(phonetic),cleaned(expected)
    return any(agrees(target,value[i:i+len(target)]) for i in range(len(value)-len(target)+1))

# The word changes in compounds, greetings and conversational contractions.
# Keep the learner's orthography while checking the pronunciation they hear.
SANDHI = {
    '刷り': ('校正刷り','こうせいずり','こうせいずり','连浊，刷り单独读すり'),
    '歩': ('一万歩','いちまんぽ','いちまんぽ','数步时受前一拍影响，ほ变为ぽ'),
    'どういう': ('どういう','どういう','どうゆう','会话中いう常读作ゆう'),
    'こんにちは': ('こんにちは','こんにちは','こんにちわ','问候语末尾は读わ'),
}
HEAD_READ = {'今日':'こんにち','あさ':'朝','いぬ':'犬','かさ':'傘'}
ALIASES = {'い・い':'い','わ・わ':'わ','おばさん・おばさん':'おばさん'}


def source_text(item):
    return item if isinstance(item,str) else item['text']


def prepare(write=True):
    old=legacy()
    previous=read('public/furigana.json')
    tokenizer=dictionary.Dictionary().tokenizer()
    ruby, entries={}, {}
    for term,r,_,_,ex,accent in data():
        key=term+'・'+r
        if key not in old:
            text=source_text(old[ALIASES[key]][3]) if key in ALIASES else HEAD_READ.get(term,term)
            item={'text':text,'pitch':-2,'speed':.91}
            if key in ALIASES:
                item['speed']=.83 if len(text)<=2 else .97
            if accent is not None:item['accent']=accent
            entries[key]=item
        if ex not in previous:
            ruby[ex]=segment(ex,term,r,tokenizer)
        if ex not in old:
            entries[ex]={'text':pronounce(ex),'pitch':-2,'speed':.94}
    assert not (old.keys() & entries.keys() or previous.keys() & ruby.keys())
    if write:
        save('content/dictionary-ruby.json',ruby)
        save('content/voice-examples.json',entries)
    print('Prepared',len(entries),'audio keys and',len(ruby),'readings')
    return ruby, entries


def alias_clip(old,key):
    group,i,n,_=old[key]
    with (ROOT/f'public/voice/{group}.pack').open('rb') as handle:
        handle.seek(i)
        return handle.read(n)


def reusable_clips(entries):
    # Offsets change whenever an earlier phrase changes length. Only reuse
    # the bytes, never the old offset, and compare pitch, pace and accent too.
    previous = read('content/voice-examples.json')
    index = read('src/data/voice-examples.json')
    body = (ROOT/'public/voice/examples.pack').read_bytes()
    if previous.keys() != index.keys():
        raise ValueError('Example sources and index differ. Restore the matching source or use --render.')
    clips = {}
    end = 0
    for key, (offset, size) in index.items():
        if offset != end or size <= 0 or offset + size > len(body):
            raise ValueError('Invalid example clip offset or size: ' + key)
        end += size
        if key in entries and entries[key] == previous[key] and key not in ALIASES:
            clips[key] = body[offset:end]
    if end != len(body):
        raise ValueError('Example index does not cover the full pack.')
    return clips


def build(incremental=False):
    old=legacy()
    if incremental:
        ruby, entries = prepare(write=False)
    else:
        entries=read('content/voice-examples.json')
    assert not old.keys()&entries.keys()
    # scripts/voice.py writes the TTS cache relative to the current folder.
    (SCRATCH/'.scratch/clips').mkdir(parents=True,exist_ok=True)
    os.chdir(SCRATCH)
    blobs = reusable_clips(entries) if incremental else {}
    blobs.update({key:alias_clip(old,src) for key,src in ALIASES.items() if key in entries})
    jobs=[(key,clip) for key,clip in entries.items() if key not in blobs]
    print('Reusing', len(blobs), 'clips; rendering', len(jobs), flush=True)
    if jobs:
        with ProcessPoolExecutor(max_workers=4) as pool:
            for index,(key,blob) in enumerate(pool.map(render,jobs,chunksize=6), 1):
                blobs[key]=blob
                if index%500==0:print('Rendered',index,'of',len(jobs),flush=True)
    manifest={}
    packed=bytearray()
    for key in entries:
        part=blobs[key]
        signal,sr=sf.read(io.BytesIO(part))
        assert sr==24000 and len(signal)/sr>.19 and np.isfinite(signal).all() and np.max(np.abs(signal))>.05,key
        manifest[key]=[len(packed),len(part)]
        packed.extend(part)
    if incremental:
        save('content/dictionary-ruby.json', ruby)
        save('content/voice-examples.json', entries)
    (ROOT/'public/voice/examples.pack').write_bytes(packed)
    save('src/data/voice-examples.json',manifest)
    print('Examples',len(manifest),'bytes',len(packed))

# Short phrases checked in addition to the full normalized pronunciation pass.
# The first half of each pair is visible Japanese, the second its written reading.
PROBES = {
    '店は朝九時に開く':'みせはあさくじにあく',
    'この店は何時に開きますか':'このみせはなんじにあきますか',
    '朝の市場':'あさのいちば','市場に新鮮な':'しじょうにしんせんな',
    '封筒の表':'ふうとうのおもて','今日の社会':'こんにちのしゃかい',
    'この料理はとても辛い':'このりょうりはとてもからい',
    '日本語の訳':'にほんごのやく','写真に一言添える':'しゃしんにひとことそえる',
    '時計の下で':'とけいのしたで','私が入れなくても':'わたしがはいれなくても',
    '紅茶にミルクを入れますか':'こうちゃにみるくをいれますか',
    '五分です':'ごふんです','二杯':'にはい','一列':'いちれつ',
    '何千部':'なんぜんぶ','何百枚':'なんびゃくまい','何本':'なんぼん',
    '七月二十日':'しちがつはつか','四人組':'よにんぐみ','一万歩':'いちまんぽ',
}


def verify():
    old=legacy()
    base=read('public/furigana.json')
    extra=read('content/dictionary-ruby.json')
    all_ruby={**base,**extra}
    source=read('content/voice-examples.json')
    manifest=read('src/data/voice-examples.json')
    body=(ROOT/'public/voice/examples.pack').read_bytes()
    rows=data()
    heads={t+'・'+r for t,r,_,_,_,_ in rows}
    examples={ex for _,_,_,_,ex,_ in rows}
    assert len(rows)==len(heads)==len(examples)
    assert set(extra)==examples-base.keys()
    assert set(manifest)==set(source)==(heads|examples)-old.keys()
    end=0
    for key,(offset,size) in manifest.items():
        assert offset==end and size>0,key
        end+=size
        if key in ALIASES:
            assert body[offset:end]==alias_clip(old,ALIASES[key]),key
    assert len(body)==end
    packs={'examples':body}
    all_slots=old.copy()
    for key,(start,size) in manifest.items():
        all_slots[key]=('examples',start,size,source[key])

    durations={}
    for key in sorted(examples|heads):
        group,i,n,_=all_slots[key]
        if group not in packs:
            packs[group]=(ROOT/f'public/voice/{group}.pack').read_bytes()
        clip=packs[group][i:i+n]
        assert len(clip)==n,key
        waveform,rate=sf.read(io.BytesIO(clip))
        assert rate==24000 and np.isfinite(waveform).all() and np.max(np.abs(waveform))>.05,key
        duration=len(waveform)/rate
        assert duration>.19,key
        durations[key]=duration

    variants={}
    hits={}
    examples_with_numbers=0
    for term,r,_,_,ex,accent in rows:
        key=term+'・'+r
        head=all_slots[key][-1]
        spoken_head=source_text(head)
        head_phonemes=sounds(spoken_head)
        head_reading={'どういう':'どうゆう','こんにちは':'こんにちわ'}.get(term,r)
        assert agrees(head_reading,head_phonemes), (key,head_phonemes)
        if accent is not None:
            assert head.get('accent',jt.run_frontend(spoken_head)[0]['acc'])==accent,key
        parts=all_ruby[ex]
        assert ''.join(token[0] for token in parts)==ex, ex
        assert all(1<=len(token)<=3 and token[0] and
                   (not KANJI.search(token[0]) or
                    (len(token)>1 and re.fullmatch('[ぁ-ゖー]+',token[1]))) for token in parts), (ex,parts)
        tts=source_text(all_slots[ex][-1])
        audio=sounds(tts)
        written=surface(parts)
        assert agrees(surface(parts,True),audio),(ex,written,tts,audio)
        expected=r
        contextual=r
        if term in SANDHI:
            phrase,expected,contextual,note=SANDHI[term]
            assert phrase in ex, (term,ex)
            variants[key]={'phrase':phrase,'ruby':expected,'heard':contextual,'reason':note}
        assert contains(written,expected) and contains(audio,contextual),(key,ex,written,audio)
        if re.search('[一二三四五六七八九十百千万何０-９]',ex):
            examples_with_numbers+=1
        for sample,reading in PROBES.items():
            if sample in ex and sample not in hits:
                if reading in hira(written):
                    hits[sample]={'reading':reading,'word':term,'pack':all_slots[ex][0]}
    assert set(hits)==PROBES.keys(),set(PROBES)-set(hits)
    assert len(variants)==len(SANDHI)
    core_count=read('src/data/lexicon-meta.json')['core']
    extrema={}
    for kind,subset in [('headwords',heads),('sentences',examples)]:
        ordered=sorted(subset,key=lambda k:(durations[k],k))
        extrema[kind]=[{'key':k,'seconds':round(durations[k],4),'pack':all_slots[k][0]}
                       for k in (ordered[0],ordered[-1])]
    output={
        'rows':len(rows),'decodedHeadwords':len(heads),'decodedSentences':len(examples),
        'checkedTotalAudio':len(durations),'shortestSeconds':round(min(durations.values()),4),
        'longestSeconds':round(max(durations.values()),4),'durationExtremes':extrema,
        'examplesPack':{
            'keys':len(source),'newCoreSentences':sum(r[4] in source for r in rows[:core_count]),
            'newUsageSentences':sum(r[4] in source for r in rows[core_count:]),
            'newHeadwordKeys':len(heads & source.keys()),'existingSentenceKeys':len(examples & old.keys()),
            'existingHeadwordKeys':len(heads & old.keys()),'reusedKanaClips':sorted(ALIASES),
            'synthesized':len(source)-len(ALIASES),'bytes':len(body),'sha256':sha256(body).hexdigest(),
        },
        'ruby':{'new':len(extra),'existing':len(examples & base.keys()),'overlap':len(base.keys() & extra.keys()),
                'alignedSentences':len(rows),'numericOrQuestionCharacterSentences':examples_with_numbers,
                'sha256':sha256((ROOT/'content/dictionary-ruby.json').read_bytes()).hexdigest()},
        'pronunciation':{
            'matchedFullSentences':len(examples),
            'sentencesUsingRewrittenTtsInput':sum(source_text(source[k])!=k for k in examples & source.keys()),
            'contextualVariants':variants,'readingProbes':hits,
            'scope':'按完整注音和合成前端的实际音拍逐句比对。对齐长音、ぢ／じ、づ／ず、助词和固定读法。另解码全部音频验证有效性，未做真人逐句听审。'
        },
    }
    save('docs/rework/example-audio.json',output,compact=False)
    print('Verified',len(durations),'audio clips,',len(rows),'sentences,',len(hits),'reading probes')


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--prepare',action='store_true')
    cli.add_argument('--render',action='store_true')
    cli.add_argument('--verify',action='store_true')
    cli.add_argument('--incremental', action='store_true',
                     help='prepare and render using the existing manifest, audio and prompt snapshot')
    flags=cli.parse_args()
    if flags.incremental:
        build(incremental=True)
    else:
        if flags.prepare:prepare()
        if flags.render:build()
    if flags.verify or not (flags.prepare or flags.render or flags.incremental):verify()
