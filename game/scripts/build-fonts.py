#!/usr/bin/env python3
"""字体管线（OFL 字体）：
1) 牌面字（Noto Serif SC 900）转成 SVG 路径 → src/design/glyphs.ts。
   牌面是 data-URI SVG 图片，图片里拿不到网页字体，所以把字刻成路径，任何机型都一样。
2) 界面字体子集化 → src/assets/fonts/*.woff2（随包分发，不走网络）。
   字符集 = src 下全部源码里出现过的字符。
用法：FONT_SRC=<含 NotoSerifSC[wght].ttf / ZCOOLXiaoWei-Regular.ttf / BodoniModa[opsz,wght].ttf 的目录> python3 scripts/build-fonts.py
源字体下载自 github.com/google/fonts（ofl/notoserifsc、ofl/zcoolxiaowei、ofl/bodonimoda）。
"""
import json, os, re, sys, pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(os.environ.get('FONT_SRC', '/private/tmp/fonts'))
TILE_CHARS = '一二三四五六七八九萬東南西北中發梅兰竹菊春夏秋冬'

def instance(path, **axes):
    f = TTFont(path)
    if 'fvar' in f:
        f = instancer.instantiateVariableFont(f, axes)
    return f

def glyphs():
    f = instance(SRC / 'NotoSerifSC[wght].ttf', wght=900)
    gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    asc = f['hhea'].ascent
    out = {}
    for ch in TILE_CHARS:
        name = cmap[ord(ch)]
        pen = SVGPathPen(gs, lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
        # y 轴翻转：基线在 asc，单位 = upm
        gs[name].draw(TransformPen(pen, (1, 0, 0, -1, 0, asc)))
        out[ch] = {'d': pen.getCommands(), 'w': gs[name].width}
    src = '// 由 scripts/build-fonts.py 生成（Noto Serif SC 900，OFL），勿手改\n'
    src += f'export const GLYPH_UPM = {upm};\nexport const GLYPH_ASC = {asc};\n'
    src += 'export const GLYPHS: Record<string, { d: string; w: number }> = ' + json.dumps(out, ensure_ascii=False) + ';\n'
    (ROOT / 'src/design/glyphs.ts').write_text(src)
    print('glyphs', len(out))

def used_chars():
    s = set()
    for p in list((ROOT / 'src').rglob('*.ts')) + [ROOT / 'index.html']:
        if p.name in ('glyphs.ts',):
            continue
        s.update(p.read_text(encoding='utf-8'))
    return ''.join(sorted(c for c in s if ord(c) > 32))

def sub(font, text, out, extra=''):
    opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']; opts.name_IDs = ['*']
    ss = subset.Subsetter(opts); ss.populate(text=text + extra); ss.subset(font)
    font.flavor = 'woff2'; font.save(str(ROOT / 'src/assets/fonts' / out))
    print(out, os.path.getsize(ROOT / 'src/assets/fonts' / out) // 1024, 'KB')

def subsets():
    chars = used_chars()
    ascii_ = ''.join(chr(i) for i in range(32, 127))
    sub(TTFont(SRC / 'ZCOOLXiaoWei-Regular.ttf'), chars, 'zcool-xiaowei.woff2', ascii_)
    sub(instance(SRC / 'NotoSerifSC[wght].ttf', wght=700), chars, 'noto-serif-sc-700.woff2', ascii_)
    sub(instance(SRC / 'BodoniModa[opsz,wght].ttf', wght=700, opsz=28), ascii_ + '×−·，', 'bodoni-moda-700.woff2')

if __name__ == '__main__':
    glyphs()
    if '--glyphs-only' not in sys.argv:
        subsets()
