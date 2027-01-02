"""make-font.py : draws icons.json as one font, its strokes outlined, and lists the letters for the app.

Every platform then shows the same icon, at the price of a letter. Needs fonttools and skia-pathops.
"""

import json
from pathlib import Path

import pathops
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path

HERE, UPM, EM, STROKE = Path(__file__).parent, 1200, 24, 1.8
ROOT = HERE.parent.parent
icons = json.loads((HERE / 'icons.json').read_text())


def read(d):
    path = pathops.Path()
    parse_path(d, path.getPen(glyphSet=None))
    return path


def outline(d, width=STROKE):
    path = read(d)
    path.stroke(width, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    path.convertConicsToQuads()
    return pathops.op(path, pathops.Path(), pathops.PathOp.UNION)


def joined(shapes):
    whole = pathops.Path()
    for shape in shapes:
        whole = pathops.op(whole, shape, pathops.PathOp.UNION)
    return whole


def line(part):
    return joined([read(part['d']), outline(part['d'])]) if part.get('fill') else outline(part['d'])


shapes = {name: joined([line(p) for p in parts]) for name, parts in icons.items()}
# The marks of the round button: bolder than a line icon, which looks thin inside of a circle.
shapes['send'] = joined([outline('M12 19V5.5', 2.8), outline('M5.8 11.2L12 5L18.2 11.2', 2.8)])
shapes['stop-solid'] = joined([outline('M8.5 8.5H15.5V15.5H8.5Z', 5), read('M8.5 8.5H15.5V15.5H8.5Z')])

names = ['.notdef', 'space']
glyphs = {name: TTGlyphPen(None).glyph() for name in names}
letters, table, scale = {32: 'space'}, {}, UPM / EM
for code, (name, shape) in enumerate(sorted(shapes.items()), 0xE000):
    shape.simplify(fix_winding=True, keep_starting_points=False)
    pen = TTGlyphPen(None)
    shape.draw(TransformPen(Cu2QuPen(pen, 0.6, reverse_direction=True), (scale, 0, 0, -scale, 0, UPM)))
    glyph = f'u{code:04X}'
    names.append(glyph)
    glyphs[glyph], letters[code], table[name] = pen.glyph(), glyph, code

font = FontBuilder(UPM, isTTF=True)
font.setupGlyphOrder(names)
font.setupCharacterMap(letters)
font.setupGlyf(glyphs)
font.setupHorizontalMetrics({n: (UPM, getattr(font.font['glyf'][n], 'xMin', 0) or 0) for n in names})
font.setupHorizontalHeader(ascent=UPM, descent=0)
named = ('familyName', 'psName', 'fullName', 'uniqueFontIdentifier')
font.setupNameTable({key: 'KettuIcons' for key in named} | {'styleName': 'Regular'})
font.setupOS2(sTypoAscender=UPM, sTypoDescender=0, sTypoLineGap=0, usWinAscent=UPM, usWinDescent=0)
font.setupPost()
font.save(ROOT / 'assets/fonts/KettuIcons.ttf')
rows = ''.join(f"  '{name}': 0x{code:x},\n" for name, code in table.items())
(ROOT / 'src/design/icon-codes.ts').write_text(
    f'// Made by tools/icons/make-font.py.\nexport const codes = {{\n{rows}}} as const\n'
)
print(len(table), 'icons')
