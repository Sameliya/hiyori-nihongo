"""Compile additional annotations for N5 classroom prompts and short quoted phrases.
Do not give away an answer in reading tests or turn Chinese commentary into Japanese.
"""
import json,re
from pathlib import Path
import jaconv
from sudachipy import dictionary
t=dictionary.Dictionary().tokenizer()
courses=json.loads(Path('public/library.json').read_text('utf8'))['courses'][:15]
annotated=json.loads(Path('public/furigana.json').read_text('utf8'))
kanji=re.compile('[一-龯々]')
special={'私':'わたし','明日':'あした','今日':'きょう','日本語':'にほんご','大阪':'おおさか','今回':'こんかい','兄':'あに','写真':'しゃしん','靴':'くつ','眼鏡':'めがね','何時':'なんじ','何':'なん','博多駅':'はかたえき','九時':'くじ','九時半':'くじはん','一皿':'ひとさら','一個':'いっこ','二皿':'ふたさら','一つ':'ひとつ','二つ':'ふたつ','二杯':'にはい','餃子':'ぎょうざ','何回':'なんかい','行き':'いき','行っ':'いっ','一緒':'いっしょ','空港行き':'くうこうゆき','今夜':'こんや','明日行きます':'あしたいきます','田中':'たなか','雨':'あめ','飴':'あめ','生':'せい','中':'なか','上':'うえ','時':'とき','会':'かい','紙':'かみ','水':'みず','安':'あん','行':'こう','出':'しゅつ','入':'にゅう','旅':'たび','着':'ちゃく','雨傘':'あまがさ','東口':'ひがしぐち','西口':'にしぐち','長崎':'ながさき','日本':'にほん','京都':'きょうと','切手':'きって','先生':'せんせい','和洋室':'わようしつ','一人':'ひとり','集合':'しゅうごう','時計':'とけい','黒い':'くろい','今度':'こんど','窓口':'まどぐち','駅前':'えきまえ','一度':'いちど','昼':'ひる'}
first={'六時':'ろくじ','七時':'しちじ','八時':'はちじ','九時':'くじ','五時':'ごじ','二杯':'にはい','一杯':'いっぱい','一皿':'ひとさら','一個':'いっこ','二つ':'ふたつ','一つ':'ひとつ','一度':'いちど','一緒':'いっしょ','日本語':'にほんご','何時':'なんじ','何も':'なにも','何を':'なにを','博多駅':'はかたえき','空港行き':'くうこうゆき'}
extra=[]
for d in courses:
    idx=d['day']
    out={}
    targets=[d['kanji'][0], d['essay'][2], d['translation'][1],d['speak'][1],*d['criteria']['contrast'][:2],*([d['grammar']['name']] if idx==5 else [])]
    targets.extend(w['term'] for w in d['words'])
    targets.extend(re.findall('「([^」]+)」',json.dumps(d,ensure_ascii=False)))
    for key in targets:
        if not kanji.search(key) or re.search(r'[（＋，：]',key) or key in annotated or key in out: continue
        vals=[]
        offset=0
        def normal(chunk):
            for item in t.tokenize(chunk):
                surface=item.surface()
                reading=special.get(surface) or jaconv.kata2hira(item.reading_form())
                if not kanji.search(surface): vals.append([surface]);continue
                if not re.fullmatch('[ぁ-ゖー]+',reading):raise Exception((idx,key,surface,reading))
                if surface=='箱':reading='はこ'
                if surface=='出' and key!='出':reading='で'
                if surface=='着' and key!='着':reading='き'
                if surface=='下' and '下' in key:reading='した'
                if surface=='方' and '店の方' in key:reading='かた'
                if surface=='来' and key.endswith('たいです。'):reading='き'
                base=item.dictionary_form()
                vals.append([surface,reading]+([base] if base!=surface else []))
        for hit in re.finditer('|'.join(first),key):
            normal(key[offset:hit.start()])
            vals.append([hit.group(),first[hit.group()]])
            offset=hit.end()
        normal(key[offset:])
        if ''.join(x[0] for x in vals)!=key:raise ValueError(key)
        out[key]=vals
    for w in d['words']:
        if kanji.search(w['term']):out[w['term']]=[[w['term'],w['reading']]]
    extra.append(out)
Path('content/intro-ruby.json').write_text(json.dumps(extra,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
print(sum(map(len,extra)),'N5 supplemental readings')
