"""Build a standalone, fixed-width, one-character-at-a-time letterpress face.
python3 scripts/subset-typecase.py /path/to/node_modules/@fontsource/noto-serif-jp
This is a subset of the Japanese glyph forms only, not a replacement text font.
"""
import argparse
from io import BytesIO
import json
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / 'public/fonts/HiyoriType.woff2'
target = set(map(ord,(ROOT/'content/typecase/joyo.txt').read_text(encoding='utf8').strip()))


def assemble(folder):
    meta = json.loads((folder/'package.json').read_text(encoding='utf8'))
    assert (meta['name'],meta['version'],meta['license']) == ('@fontsource/noto-serif-jp','6.0.0','OFL-1.1')
    metrics = {'.notdef':(1000,0)}
    shapes = {'.notdef':TTGlyphPen(None).glyph()}
    table = {}
    for path in sorted((folder/'files').glob('noto-serif-jp-*-500-normal*.woff2')):
        with TTFont(path) as face:
            cmap=face.getBestCmap()
            needed=sorted((target-set(table)).intersection(cmap))
            if not needed:
                continue
            assert face['head'].unitsPerEm == 1000
            glyphs=face.getGlyphSet()
            for point in needed:
                original = cmap[point]
                item = 'uni%04X' % point if point <= 0xffff else 'u%05X' % point
                draw = DecomposingRecordingPen(glyphs)
                glyphs[original].draw(draw)
                pen = TTGlyphPen(None)
                draw.replay(pen)
                shapes[item] = pen.glyph()
                metrics[item] = face['hmtx'][original]
                table[point]=item
            ascent,descent = face['hhea'].ascent,face['hhea'].descent
            credit = face['name'].getDebugName(0)
    assert set(table)==target, ''.join(map(chr,sorted(target-set(table))))
    family = 'Hiyori Type'
    font=FontBuilder(1000,isTTF=True)
    font.setupGlyphOrder(['.notdef',*(table[g] for g in sorted(table))])
    font.setupCharacterMap(table)
    font.setupGlyf(shapes)
    font.setupHorizontalMetrics(metrics)
    font.setupHorizontalHeader(ascent=ascent,descent=descent)
    font.setupNameTable({'familyName':family, 'styleName':'Medium', 'fullName':family+' Medium',
                         'psName':'HiyoriType-Medium', 'copyright':credit,
                         'licenseDescription':'SIL Open Font License 1.1',
                         'description':'Japanese type sorted for Hiyori from Noto Serif JP.'})
    font.setupOS2(sTypoAscender=ascent,sTypoDescender=descent,usWinAscent=ascent,usWinDescent=-descent,usWeightClass=500)
    font.setupPost()
    font.font.recalcTimestamp=False
    font.font['head'].created=font.font['head'].modified=3849033600
    font.font.flavor='woff2'
    blob=BytesIO()
    font.save(blob)
    return blob.getvalue()


def verify(raw):
    with TTFont(BytesIO(raw)) as face:
        table=face.getBestCmap()
        assert set(table)==target and len(table)==2136
        assert len(set(table.values()))==len(table)
        assert all(face['glyf'][name].numberOfContours>0 for name in table.values())
        print('Verified',len(table),'Japanese characters and',len(raw),'bytes')


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('folder',nargs='?',type=Path)
    args=cli.parse_args()
    if args.folder:
        payload=assemble(args.folder)
        verify(payload)
        FILE.write_bytes(payload)
    else:
        verify(FILE.read_bytes())
