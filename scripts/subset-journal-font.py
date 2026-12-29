"""Build the journal title subset from the OFL font in lxgw-wenkai-webfont@1.7.0.
Usage: python scripts/subset-journal-font.py /path/to/node_modules/lxgw-wenkai-webfont
Requires fonttools[woff]. The webfont is split across multiple unicode ranges.
"""
import json
from pathlib import Path
import sys
import re
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

source = Path(sys.argv[1]) / 'files'
courses = json.loads(Path('public/library.json').read_text('utf8'))['courses']
chars = ''.join(c['title'] + c['grammar']['tag'] for c in courses)
for f in ['pages/Journal.tsx', 'adventure/route.ts', 'ui/SiteHeader.tsx', 'story/Letters.tsx', 'story/Handoff.tsx', 'story/south.ts', 'story/middle.ts', 'story/north.ts']:
    chars += Path('src', f).read_text('utf8')
for f in [
    'story/Keepsakes.tsx', 'story/Photos.tsx', 'story/ReplyBoard.tsx', 'story/returnSlip.ts', 'story/snapshots.ts', 'story/Postmap.tsx',
    'adventure/Atlas.tsx', 'adventure/ReturnVisit.tsx', 'adventure/afterword.ts',
    'weekly/Pins.tsx', 'duty/Book.tsx', 'duty/Duty.tsx', 'ui/CloseReading.tsx', 'pages/Exam.tsx',
    'postoffice/PostOffice.tsx', 'study/Readiness.tsx', 'study/Revisit.tsx',
    'trial/Trial.tsx', 'trial/RepairPage.tsx', 'departure/Departure.tsx', 'press/Press.tsx', 'typecase/Typecase.tsx',
    'adventure/Morning.tsx', 'adventure/Objects.tsx', 'story/MapTabs.tsx', 'cast/replies.ts',
    'finale/index.tsx', 'finale/story.ts', 'today/index.tsx', 'today/plan.ts',
    'encounter/index.tsx', 'pilot/NewNotes.tsx', 'pilot/slips.ts', 'sound/Controls.tsx',
]:
    chars += Path('src', f).read_text('utf8')
chars += ''.join(re.findall(r"title: '([^']+)'", Path('src/departure/cards.ts').read_text('utf8')))
# Accumulate all dialogue headings without embedding the whole textbook in the face.
for part in sorted(Path('content/journey').glob('*.ts')):
    chars += ''.join(re.findall(r"^    (?:title|action|intro|ending): '([^']+)'",part.read_text('utf8'),re.M))
for folder in ('weekly', 'duty'):
    for part in sorted(Path('content', folder).glob('*.json')):
        row = json.loads(part.read_text('utf8'))
        chars += row['title']
        if folder == 'duty':
            chars += row['call']['from'] + row['later']['from'] + row['desk']['heading']
chars += '今天，到博多！月日曜日一二三四五六手帐新知听力口语精读写作小测课文开始学习完成下一站第零九州关西中部关东东京我的旅程回到地图查看笔记沿途委托旅行伙伴练习今日一句旅途中的日语小剧场再演的最后单日和日语沿途来信·！？0123456789'
wanted = {ord(c) for c in chars if ord(c) >= 32}
glyphs = {'.notdef': TTGlyphPen(None).glyph()}
metrics = {'.notdef': (1000, 0)}
table = {}
for path in sorted(source.glob('lxgwwenkai-regular-subset-*.woff2')):
    with TTFont(path) as font:
        cmap = font.getBestCmap()
        matches = sorted(wanted.intersection(cmap))
        if not matches:
            continue
        glyph_set = font.getGlyphSet()
        for code in matches:
            source_name = cmap[code]
            name = 'uni%04X' % code
            rec = DecomposingRecordingPen(glyph_set)
            glyph_set[source_name].draw(rec)
            out = TTGlyphPen(None)
            rec.replay(out)
            glyphs[name] = out.glyph()
            metrics[name] = font['hmtx'][source_name]
            table[code] = name
            wanted.remove(code)
        ascent, descent = font['hhea'].ascent, font['hhea'].descent
        copyright_text = font['name'].getDebugName(0)
if not table:
    raise SystemExit('No original font shards found')
builder = FontBuilder(1000, isTTF=True)
builder.setupGlyphOrder(list(glyphs))
builder.setupCharacterMap(table)
builder.setupGlyf(glyphs)
builder.setupHorizontalMetrics(metrics)
builder.setupHorizontalHeader(ascent=ascent, descent=descent)
builder.setupNameTable({'familyName':'Hiyori Journal','styleName':'Regular',
                        'fullName':'Hiyori Journal','psName':'HiyoriJournal-Regular',
                        'copyright':copyright_text,'licenseDescription':'SIL Open Font License 1.1'})
builder.setupOS2(sTypoAscender=ascent,sTypoDescender=descent,usWinAscent=ascent,usWinDescent=-descent)
builder.setupPost()
builder.font.recalcTimestamp = False
builder.font['head'].created=builder.font['head'].modified=3849033600
builder.font.flavor = 'woff2'
builder.save('src/fonts/HiyoriJournal.woff2')
print('Journal glyphs', len(table), 'system fallback', ''.join(map(chr, sorted(wanted))))
