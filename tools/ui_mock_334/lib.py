# -*- coding: utf-8 -*-
"""334 — UI 개선 예시 그림 생성기의 공통 부품(글자 → 윤곽 · 픽셀 아이콘 · 창 틀).

쓰기: GALMURI_DIST=<갈무리 dist 폴더> python3 tools/ui_mock_334/gen.py docs/mockups/ui_redesign_334.svg  (pip: fonttools)
"""
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

import os
# 글꼴은 저장소에 넣지 않는다 — `npm pack galmuri` 로 받은 꾸러미의 dist 폴더를 GALMURI_DIST 로 넘긴다(SIL OFL 1.1).
FD = os.environ.get('GALMURI_DIST', '').rstrip('/') + '/'
if not os.path.exists(FD + 'Galmuri11.ttf'):
    raise SystemExit('GALMURI_DIST 에 갈무리 글꼴 폴더(dist)를 넣으세요 — 예: npm pack galmuri && tar xzf galmuri-*.tgz → package/dist')

class Face:
    def __init__(self, key, file):
        self.key = key
        self.f = TTFont(FD + file)
        self.cmap = self.f.getBestCmap()
        self.gs = self.f.getGlyphSet()
        self.hmtx = self.f['hmtx']
        self.used = {}
    def glyph(self, ch):
        g = self.cmap.get(ord(ch))
        if g is None:
            print('!! 글리프 없음', self.key, repr(ch)); g = self.cmap[ord('?')]
        return g
    def adv(self, ch):
        return self.hmtx[self.glyph(ch)][0] // 100
    def width(self, s):
        return sum(self.adv(c) for c in s)
    def use(self, ch):
        g = self.glyph(ch)
        if g not in self.used:
            pen = SVGPathPen(self.gs, lambda v: ('%g' % v))
            self.gs[g].draw(TransformPen(pen, (0.01, 0, 0, -0.01, 0, 0)))
            self.used[g] = (f'{self.key}{len(self.used)}', pen.getCommands())
        return self.used[g][0]

FACES = {
    's': Face('s', 'Galmuri9.ttf'),        # 작은 글 9
    'b': Face('b', 'Galmuri11.ttf'),       # 본문 11
    'B': Face('B', 'Galmuri11-Bold.ttf'),  # 본문 굵게
    'h': Face('h', 'Galmuri14.ttf'),       # 머리 14
}

class Doc:
    def __init__(self, w, h, bg):
        self.w, self.h, self.bg = w, h, bg
        self.out = []
    def add(self, s):
        self.out.append(s)
    def rect(self, x, y, w, h, fill, op=None, extra=''):
        if w <= 0 or h <= 0: return
        o = f' opacity="{op}"' if op is not None else ''
        self.add(f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{fill}"{o}{extra}/>')
    def text(self, x, y, s, face='b', fill='#F0ECE1', anchor='start', k=1, op=None, outline=None):
        """y = 기준선. 반환 = 너비(px)."""
        F = FACES[face]
        w = F.width(s) * k
        x0 = x if anchor == 'start' else (x - w if anchor == 'end' else x - w // 2)
        x0 = round(x0)
        o = f' opacity="{op}"' if op is not None else ''
        sc = f' scale({k})' if k != 1 else ''
        parts = []
        cx = 0
        for ch in s:
            if ch != ' ':
                parts.append(f'<use href="#{F.use(ch)}" x="{cx}"/>')
            cx += F.adv(ch)
        body = ''.join(parts)
        if outline:
            col, sw = outline
            self.add(f'<g transform="translate({x0},{round(y)}){sc}" fill="{col}" stroke="{col}" stroke-width="{sw / k:g}" stroke-linejoin="miter"{o}>{body}</g>')
        self.add(f'<g transform="translate({x0},{round(y)}){sc}" fill="{fill}"{o}>{body}</g>')
        return w
    def icon(self, x, y, rows, pal, s=1, op=None):
        """rows = 글자 지도 · pal = 글자 → 색. 가로로 이어진 같은 색을 한 칸으로 묶는다."""
        o = f' opacity="{op}"' if op is not None else ''
        buf = []
        for j, row in enumerate(rows):
            i = 0
            while i < len(row):
                c = row[i]
                if c in pal:
                    n = 1
                    while i + n < len(row) and row[i + n] == c: n += 1
                    buf.append(f'<rect x="{x + i * s:g}" y="{y + j * s:g}" width="{n * s:g}" height="{s:g}" fill="{pal[c]}"/>')
                    i += n
                else:
                    i += 1
        self.add(f'<g{o}>' + ''.join(buf) + '</g>')
    def svg(self):
        defs = []
        for F in FACES.values():
            for gid, (i, d) in F.used.items():
                defs.append(f'<path id="{i}" d="{d}"/>')
        head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}" shape-rendering="crispEdges">'
                f'<title>UI 개선 예시 (334차)</title><defs>{"".join(defs)}</defs><rect width="{self.w}" height="{self.h}" fill="{self.bg}"/>')
        return head + '\n' + '\n'.join(self.out) + '\n</svg>\n'

# ── 색 토큰 ──
C = dict(
    base='#1E2229', raised='#252A34', inset='#14171D', edge='#0C0E12', hi='#3A4250', lo='#15181D',
    text='#F0ECE1', muted='#9EA5B4', brass='#E5A93B', brassD='#7A5A22', brassM='#C9973F', brassL='#F6D58A', onBrass='#2A1F0E',
    hp='#52B788', fat='#E07A5F', hun='#E9C46A', hyd='#4EA8DE', danger='#C8553D',
    paper='#E9DCC0', paperHi='#F5ECD6', paperLo='#CDBB95', paperEdge='#5A4630', ink='#3A2E22', inkMuted='#6A5840',
    wood='#6B4A2E', woodHi='#8A623C', woodLo='#4A321E', woodEdge='#2C1D10', woodIn='#3B2816',
)

def lum(hexc):
    r, g, b = [int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
def contrast(a, b):
    la, lb = lum(a), lum(b)
    if la < lb: la, lb = lb, la
    return (la + 0.05) / (lb + 0.05)

def rivet(d, x, y):
    d.rect(x, y, 3, 3, C['brassM']); d.rect(x, y, 1, 1, C['brassL']); d.rect(x + 2, y + 2, 1, 1, C['brassD'])

def metal(d, x, y, w, h, alpha=1.0, rivets=True, fill=None):
    """금속(남색) 창 틀 — 바깥 1px 먹선 · 2px 빗면 · 안쪽 황동 가는 줄 · 모서리 리벳"""
    d.add(f'<g opacity="{alpha}">')
    d.rect(x, y, w, h, C['edge'])
    d.rect(x + 1, y + 1, w - 2, h - 2, C['hi'])
    d.rect(x + 2, y + 2, w - 3, h - 3, C['lo'])
    d.rect(x + 2, y + 2, w - 4, h - 4, fill or C['base'])
    d.add('</g>')
    for (a, b, cw, ch) in ((x + 4, y + 4, w - 8, 1), (x + 4, y + h - 5, w - 8, 1), (x + 4, y + 4, 1, h - 8), (x + w - 5, y + 4, 1, h - 8)):
        d.rect(a, b, cw, ch, C['brassD'], op=0.55)
    if rivets:
        for (a, b) in ((x + 6, y + 6), (x + w - 9, y + 6), (x + 6, y + h - 9), (x + w - 9, y + h - 9)):
            rivet(d, a, b)

def plate(d, x, y, s, face='B', pad=7, h=17):
    """황동 명판(창 제목) — 반환 = 너비"""
    w = FACES[face].width(s) + pad * 2
    d.rect(x, y, w, h, C['brassD']); d.rect(x + 1, y + 1, w - 2, h - 2, C['brassM'])
    d.rect(x + 1, y + 1, w - 2, 1, C['brassL']); d.rect(x + 1, y + h - 2, w - 2, 1, '#A87B2E')
    d.text(x + pad, y + h - 5, s, face, C['onBrass'])
    return w

def inset(d, x, y, w, h, fill=None, hover=False):
    """파인 칸 — 위 · 왼쪽 어두운 그늘 / 아래 · 오른쪽 밝은 턱"""
    d.rect(x, y, w, h, '#0A0C0F'); d.rect(x + 1, y + 1, w - 1, h - 1, '#2F3642')
    d.rect(x + 1, y + 1, w - 2, h - 2, fill or C['inset'])
    d.rect(x + 1, y + 1, w - 2, 2, '#0E1014')
    if hover:
        for (a, b, cw, ch) in ((x, y, w, 1), (x, y + h - 1, w, 1), (x, y, 1, h), (x + w - 1, y, 1, h)):
            d.rect(a, b, cw, ch, C['brassM'])

def brackets(d, x, y, w, h, col=None, L=10, t=2, o=2):
    col = col or C['brass']
    x0, y0, x1, y1 = x - o, y - o, x + w + o, y + h + o
    for (cx, cy, dx, dy) in ((x0, y0, 1, 1), (x1, y0, -1, 1), (x0, y1, 1, -1), (x1, y1, -1, -1)):
        hx = cx if dx > 0 else cx - L; vy = cy if dy > 0 else cy - L
        d.rect(hx, cy if dy > 0 else cy - t, L, t, col)
        d.rect(cx if dx > 0 else cx - t, vy, t, L, col)

def gauge(d, x, y, w, h, ratio, col, label=None, face='s'):
    d.rect(x, y, w, h, '#0A0C0F'); d.rect(x + 1, y + 1, w - 2, h - 2, C['inset'])
    fw = max(0, round((w - 2) * ratio))
    d.rect(x + 1, y + 1, fw, h - 2, col); d.rect(x + 1, y + 1, fw, 2, '#FFFFFF', op=0.22); d.rect(x + 1, y + h - 3, fw, 2, '#000000', op=0.18)
    if label:
        d.text(x + w // 2, y + h - 4, label, face, '#FFFFFF', anchor='middle', outline=('#0A0C0F', 2))

def paper(d, x, y, w, h):
    d.rect(x, y, w, h, C['paperEdge']); d.rect(x + 1, y + 1, w - 2, h - 2, C['paperLo'])
    d.rect(x + 1, y + 1, w - 4, h - 4, C['paper']); d.rect(x + 1, y + 1, w - 4, 1, C['paperHi'])

def wood(d, x, y, w, h):
    d.rect(x, y, w, h, C['woodEdge']); d.rect(x + 1, y + 1, w - 2, h - 2, C['woodHi'])
    d.rect(x + 2, y + 2, w - 3, h - 3, C['woodLo']); d.rect(x + 2, y + 2, w - 4, h - 4, C['wood'])
    import random
    rnd = random.Random(334)
    yy = y + 9
    while yy < y + h - 6:
        a = x + 4 + rnd.randint(0, 40)
        while a < x + w - 20:
            ln = rnd.randint(26, 90); ln = min(ln, x + w - 6 - a)
            d.rect(a, yy, ln, 1, '#5C3F26'); a += ln + rnd.randint(14, 50)
        yy += rnd.choice((7, 9, 11))
    for (a, b) in ((x + 3, y + 3), (x + w - 12, y + 3), (x + 3, y + h - 12), (x + w - 12, y + h - 12)):
        d.rect(a, b, 9, 9, C['brassD']); d.rect(a + 1, b + 1, 7, 7, C['brassM']); d.rect(a + 1, b + 1, 7, 1, C['brassL']); d.rect(a + 4, b + 4, 1, 1, C['brassD'])

def badge(d, x, y, n, r=8):
    """설명 번호 — 황동 원 + 숫자"""
    d.add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{C["brassM"]}" stroke="#0A0C0F" stroke-width="1.5" shape-rendering="geometricPrecision"/>')
    d.text(x, y + 4, str(n), 's', C['onBrass'], anchor='middle')
