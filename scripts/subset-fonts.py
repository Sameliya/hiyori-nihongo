"""Build small, OFL-licensed app fonts. Re-run after changing map copy.
The complete authoring fonts are not downloaded when entering the app.
"""
from fontTools import subset
from fontTools.ttLib import TTFont
from pathlib import Path
import json, re
src = Path('src')
target = src/'fonts'
target.mkdir(exist_ok=True)
courses=json.loads(Path('public/library.json').read_text('utf-8'))['courses']
def grab(*paths):
    return ''.join((src/p).read_text('utf8') for p in paths)
basic=''.join(map(chr,range(32,127))) + '・。、？！：，（）「」『』《》　～…—•＋▶×①②③④⑤⑥⑦⑧⑨⑩◎↑↓←→∞·—'
home=grab('main.tsx','pages/Map.tsx','ui/SiteHeader.tsx','lib/course.ts','ui/Emblem.tsx')
texts = {
    'HiyoriSC': home + ''.join(c['title']+c['goal'] for c in courses[:15]),
    'HiyoriTitle': '日和日语百巡礼我的地图五十音复习模考工具御朱印小晴同行本周旅程今天练什么九州初见东京登顶' + ''.join(c['title'] for c in courses[:15]),
    'HiyoriJP': ''.join(map(chr,range(0x3041,0x3100))) + ''.join(c['listen'][0]['jp'] for c in courses)
}
for name,text in texts.items():
    chars=set(basic+''.join(re.findall(r'[^\x00-\x7f]',text)))
    font=TTFont(Path('public/fonts')/(name+'.woff2'))
    options=subset.Options()
    options.flavor='woff2'
    sub=subset.Subsetter(options)
    sub.populate(text=''.join(sorted(chars)))
    sub.subset(font)
    for row in font['name'].names:
        if row.nameID in (1,4,6,16): row.string=('HiyoriMap'+name[6:]).encode(row.getEncoding())
    file=target/(name+'.woff2')
    font.save(file)
    print(name,len(font.getBestCmap()),file.stat().st_size)
