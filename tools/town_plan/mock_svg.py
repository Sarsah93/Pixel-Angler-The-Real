# -*- coding: utf-8 -*-
"""339 — 지도 재설계 예시 그림(SVG) 조립기.

「전」 = 지금 게임 렌더러로 찍은 화면, 「후」 = 계획기(`plan.mjs`) + 그리기 모듈(`TownArt.ts`)이 같은 데이터로 뽑은 화면.
그림은 PNG로 SVG 안에 넣고(도트 그림은 벡터로 풀면 수십만 칸이 된다), 설명 글은 윤곽으로 넣는다(글꼴 없이 같게 보인다).

쓰기:
  GALMURI_DIST=<갈무리 ttf 폴더> python3 tools/town_plan/mock_svg.py <그림 폴더> <design.json> docs/mockups/map_redesign_339.svg
  그림 폴더 = before_full.png · after_full.png(전체 · 2560 × 2048) · before_crop{0,1}.png · after_crop{0,1}.png(1280 × 720)
  갈무리 ttf = 저장소의 woff2(`packages/client-pc/public/fonts/`)를 fontTools로 푼 것(글꼴 파일은 따로 넣지 않는다)
"""
import base64, io, json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'ui_mock_334'))
import lib  # noqa: E402  (334의 글자 → 윤곽 · 번호 딱지)
from PIL import Image  # noqa: E402

SRC, DESIGN, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
D = json.load(open(DESIGN, encoding='utf-8'))
# 창 안에 문이 있는 가게 칸(POI가 물린 칸) 수
SHOPS = sum(1 for b in D['buildings'] for u in b['units'] if u.get('poi') is not None and 0 <= b['x'] + u['dx'] + u['door'] < D['cols'] and 0 < b['y'] + b['d'] <= D['rows'])

INK, MUTED, BG, PANEL, LINE, BRASS = '#F0ECE1', '#A9B0BE', '#171A20', '#20242C', '#39414E', '#E5A93B'


def png_uri(path, size=None, colors=None):
    """PNG → data URI. `size`로 줄이고 `colors`로 색 수를 줄인다(전체 그림은 크다)."""
    im = Image.open(path).convert('RGB')
    if size and im.size != size:
        im = im.resize(size, Image.LANCZOS)
    if colors:
        im = im.quantize(colors=colors, method=Image.MEDIANCUT, dither=Image.NONE)
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii'), len(buf.getvalue())


W = 2680
OV_W, OV_H = 1280, 1024          # 전체 그림(타일당 16px)
CR_W, CR_H = 1280, 720           # 게임 화면 크기 조각
X1, X2 = 40, 1360
y = 0
d = lib.Doc(W, 3400, BG)
total = 0


def image(x, yy, w, h, path, size=None, colors=None):
    global total
    uri, n = png_uri(path, size, colors)
    total += n
    d.rect(x - 3, yy - 3, w + 6, h + 6, '#0A0C0F')
    d.rect(x - 2, yy - 2, w + 4, h + 4, LINE)
    d.add(f'<image x="{x}" y="{yy}" width="{w}" height="{h}" href="{uri}" style="image-rendering:pixelated"/>')


def label(x, yy, tag, text, col):
    """그림 위 꼬리표 — [전]/[후] 딱지 + 한 줄"""
    tw = lib.FACES['B'].width(tag) * 2 + 20
    d.rect(x, yy, tw, 32, col)
    d.text(x + 10, yy + 24, tag, 'B', '#14171D', k=2)
    d.text(x + tw + 14, yy + 24, text, 'b', INK, k=2)


# ── 머리
d.text(X1, 62, '지도 재설계 예시', 'h', INK, k=3)
d.text(X1 + lib.FACES['h'].width('지도 재설계 예시') * 3 + 24, 62, '339차', 'h', BRASS, k=2)
d.text(X1, 100, f'속초 동명항 앞 — 실제 지역 데이터 {D["cols"]} × {D["rows"]}칸({D["cols"] * 5} × {D["rows"] * 5}m). 같은 데이터 · 같은 칸 좌표를 다르게 그린 것입니다.', 'b', MUTED, k=2)
y = 132

# ── 1. 전체 — 전 / 후
label(X1, y, '전', '지금 — 측량값(OSM)을 그대로 그린 지도', '#C8553D')
label(X2, y, '후', '재설계 — 같은 정보를 타일 지도로 다시 짠 것', '#52B788')
y += 46
image(X1, y, OV_W, OV_H, os.path.join(SRC, 'before_full.png'), (OV_W, OV_H), 200)
image(X2, y, OV_W, OV_H, os.path.join(SRC, 'after_full.png'), (OV_W, OV_H), 200)
# 번호 딱지(후 그림 위) — 칸 좌표 → 그림 좌표(칸당 16px)
MARK = [
    (1, 33, 11.5, '비스듬하던 길을 가로 · 세로로 폈습니다. 큰길 3칸 · 동네 길 2칸 · 골목 1칸, 갈림목마다 건널목.'),
    (2, 24, 19.2, f'가게 {SHOPS}곳은 종류와 대강의 자리를 지키고, 남향 건물의 한 칸(문 · 간판 · 차양)이 됐습니다.'),
    (3, 23, 37, '베이지색 맨땅이던 곳은 풀밭 · 마당 · 가게 앞 블록 · 항만 바닥 · 갯바위로 나뉩니다.'),
    (4, 57, 44.5, '물가는 3/4 시점입니다 — 안벽 옆면 · 물띠 · 물거품, 안벽에는 계선주와 배.'),
    (5, 71.5, 25.5, '손으로 고친 것(고도 층 · 계단 · 정자)은 그대로 둡니다.'),
    (6, 50, 37.3, '얇고 긴 건물은 좌판 줄(줄무늬 천막 · 수조)로 읽습니다.'),
]
for n, tx, ty, _ in MARK:
    cx, cy = X2 + round(tx * 16), y + round(ty * 16)
    d.add(f'<circle cx="{cx}" cy="{cy}" r="15" fill="#14171D" stroke="{BRASS}" stroke-width="3" shape-rendering="geometricPrecision"/>')
    d.text(cx, cy + 8, str(n), 'B', '#F6D58A', anchor='middle', k=2)
y += OV_H + 22
# 번호 설명 — 두 단
for i, (n, _, _, text) in enumerate(MARK):
    cx = X1 + (i % 2) * 1320
    cy = y + (i // 2) * 36
    d.add(f'<circle cx="{cx + 14}" cy="{cy + 12}" r="13" fill="#14171D" stroke="{BRASS}" stroke-width="2.5" shape-rendering="geometricPrecision"/>')
    d.text(cx + 14, cy + 20, str(n), 'B', '#F6D58A', anchor='middle', k=2)
    d.text(cx + 40, cy + 20, text, 'b', INK, k=2)
y += 3 * 36 + 26

# ── 2 · 3. 게임 화면 크기 조각
for i, title in enumerate(['게임 화면 크기(1280 × 720)로 본 가게 거리 — 같은 자리', '항만 — 같은 자리']):
    d.rect(X1, y, W - 80, 2, LINE)
    y += 18
    d.text(X1, y + 26, title, 'h', INK, k=2)
    y += 44
    image(X1, y, CR_W, CR_H, os.path.join(SRC, f'before_crop{i}.png'))
    image(X2, y, CR_W, CR_H, os.path.join(SRC, f'after_crop{i}.png'))
    for x, tag, col in ((X1, '전', '#C8553D'), (X2, '후', '#52B788')):
        d.rect(x + 10, y + 10, 44, 32, col)
        d.text(x + 20, y + 34, tag, 'B', '#14171D', k=2)
    y += CR_H + 30

# ── 4. 어떻게 바꾸나 — 다섯 단계
d.rect(X1, y, W - 80, 2, LINE)
y += 18
d.text(X1, y + 26, '어떻게 바꾸나 — 계획기가 지역 데이터를 다섯 단계로 다시 짭니다', 'h', INK, k=2)
y += 46
STEPS = [
    ('A 읽기', ['지형 격자를 바탕 종류로 줄입니다', '(물 · 방파제 · 안벽 · 모래 · 풀 · 땅)', '손으로 고친 칸 · 층은 먼저 얹습니다']),
    ('B 길 펴기', ['길을 4칸 격자점에 붙이고', '가로 · 세로 토막으로만 잇습니다', '(비스듬한 길 = 긴 계단)']),
    ('C 필지', ['길을 낀 자리에 남향 건물', '가게마다 문 · 간판 한 칸', '지붕이 길을 가리지 않게']),
    ('D 땅 입히기', ['남은 땅을 풀 · 마당 · 가게 앞 블록', '· 항만 바닥 · 갯바위로 나눕니다', '(곧은 물가 = 안벽)']),
    ('E 꾸미기', ['가로수 · 가로등 · 수조 · 화분', '계선주 · 어상자 · 배 · 울타리', '나무 무더기 · 꽃 · 긴 의자']),
]
bw, gap = 496, 30
for i, (name, lines) in enumerate(STEPS):
    x = X1 + i * (bw + gap)
    d.rect(x, y, bw, 150, '#0A0C0F'); d.rect(x + 1, y + 1, bw - 2, 148, LINE); d.rect(x + 2, y + 2, bw - 4, 146, PANEL)
    d.rect(x + 2, y + 2, bw - 4, 40, '#2A303A')
    d.text(x + 18, y + 31, name, 'B', '#F6D58A', k=2)
    for j, ln in enumerate(lines):
        d.text(x + 18, y + 72 + j * 30, ln, 'b', INK, k=2)
    if i < len(STEPS) - 1:
        ax = x + bw + 6
        d.add(f'<path d="M{ax} {y + 66} h10 v-8 l12 17 l-12 17 v-8 h-10 z" fill="{BRASS}" shape-rendering="geometricPrecision"/>')
y += 150 + 26

# ── 5. 지키는 것 / 고쳐 쓰는 것 / 숫자
kinds = {}
for b in D['buildings']:
    kinds[b['kind']] = kinds.get(b['kind'], 0) + 1
COLS = [
    ('지키는 것', '#52B788', [
        '해안선 · 항만 · 방파제의 모양',
        '큰길이 서로 이어지는 순서',
        '가게의 종류와 대강의 자리',
        '손으로 고친 고도 층 · 계단 · 놓은 소품',
        '칸 좌표(1칸 = 5m) — 인물 · 수심 · 세이브 그대로',
    ]),
    ('고쳐 쓰는 것', '#E5A93B', [
        '길의 각도 → 가로 · 세로',
        '길의 폭 → 큰길 3칸 · 동네 길 2칸 · 골목 1칸',
        '건물 윤곽 → 남쪽 정면이 보이는 네모',
        '맨땅 → 풀 · 마당 · 블록 · 항만 바닥 · 갯바위',
        '빈 자리 → 살림집 · 나무 · 꽃 · 울타리',
    ]),
    ('이 그림의 숫자', '#4EA8DE', [
        f'이 창의 가게 {SHOPS}곳 전부 자리를 잡았습니다',
        f'건물 {len(D["buildings"])}동(가게 줄 · 숙소 · 살림집 · 좌판 줄 · 큰 건물)',
        f'소품 {len(D["props"])}개 · 사람 · 차는 본보기',
        '「후」는 손으로 그린 그림이 아니라 코드가 뽑은 것입니다',
        '아직 게임에는 물리지 않았습니다(확인 뒤 진행)',
    ]),
]
cw = 846
for i, (name, col, lines) in enumerate(COLS):
    x = X1 + i * (cw + 31)
    d.rect(x, y, cw, 214, '#0A0C0F'); d.rect(x + 1, y + 1, cw - 2, 212, LINE); d.rect(x + 2, y + 2, cw - 4, 210, PANEL)
    d.rect(x + 2, y + 2, 8, 210, col)
    d.text(x + 26, y + 36, name, 'B', col, k=2)
    for j, ln in enumerate(lines):
        d.rect(x + 28, y + 62 + j * 30, 6, 6, col)
        d.text(x + 46, y + 72 + j * 30, ln, 'b', INK, k=2)
y += 214 + 40

d.h = y
svg = d.svg().replace('<title>UI 개선 예시 (334차)</title>', '<title>지도 재설계 예시 (339차)</title>')
# 그림은 또렷하게(도트) · 글자 윤곽은 원래 설정대로
open(OUT, 'w', encoding='utf-8').write(svg)
print(f'{OUT} — {W} × {y} · 그림 {total / 1024:.0f} KB · 파일 {os.path.getsize(OUT) / 1024:.0f} KB')
