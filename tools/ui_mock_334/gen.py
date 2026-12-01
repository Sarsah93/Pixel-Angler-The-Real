# -*- coding: utf-8 -*-
"""334 — UI 개선 예시 그림(필드 화면 · 창과 말풍선 · 규격 띠). 글자는 윤곽으로 바꿔 넣는다(글꼴 없이 어디서나 같게 보인다)."""
import sys, random
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from lib import *
from icons import *

W, H = 1320, 2084
d = Doc(W, H, '#101216')
F1 = (20, 78)      # 필드 화면
F2 = (20, 934)     # 창 · 말풍선
SPEC_Y = 1772

def fit(face, s, maxw, what):
    w = FACES[face].width(s)
    if w > maxw: print(f'!! 넘침 {what}: {s!r} {w} > {maxw}')
    return w

# ───────────────────────── 배경(필드) ─────────────────────────
def field(ox, oy, clip):
    d.add(f'<clipPath id="{clip}"><rect x="{ox}" y="{oy}" width="1280" height="720"/></clipPath><g clip-path="url(#{clip})">')
    R = lambda x, y, w, h, c, op=None: d.rect(ox + x, oy + y, w, h, c, op)
    R(0, 0, 1280, 720, '#99937F')
    rnd = random.Random(7)
    for _ in range(170):   # 바닥 얼룩
        R(rnd.randrange(0, 1270, 2), rnd.randrange(0, 716, 2), rnd.choice((6, 10, 14)), 2, rnd.choice(('#A29C88', '#8F8976')))
    # 차도 + 보도
    R(0, 286, 1280, 14, '#C2BAA6'); R(0, 372, 1280, 14, '#C2BAA6'); R(0, 300, 1280, 72, '#3E4147')
    R(0, 300, 1280, 2, '#8D8776'); R(0, 370, 1280, 2, '#8D8776')
    for x in range(10, 1280, 56): R(x, 335, 30, 3, '#E0B94A')
    for x in range(520, 566, 10): R(x, 304, 6, 64, '#D9D6CC')
    # 건물(지붕 + 벽 — 2.5D)
    def bld(x, y, w, h, roof, wall, door=None):
        R(x + 4, y + h + 14, w, 6, '#000000', 0.18)
        R(x, y + h, w, 16, wall); R(x, y + h, w, 2, '#00000033')
        R(x, y, w, h, roof); R(x, y, w, 3, '#FFFFFF', 0.18); R(x, y + h - 4, w, 4, '#000000', 0.16)
        for yy in range(y + 10, y + h - 6, 9): R(x + 4, yy, w - 8, 1, '#000000', 0.10)
        if door is not None: R(x + door, y + h + 4, 12, 12, '#2B2118'); R(x + door + 1, y + h + 5, 10, 2, '#E5A93B', 0.6)
    bld(64, 96, 190, 118, '#B5533C', '#D8CDB4', 90)
    bld(300, 70, 220, 150, '#4F6D8F', '#C9C4B8', 60)
    bld(580, 110, 170, 110, '#7B8B5A', '#D2C8AE', 78)
    bld(800, 80, 150, 140, '#8A6F56', '#CFC3AA', 30)
    bld(150, 470, 250, 200, '#6F8CAE', '#C4BFB2')
    bld(470, 520, 120, 110, '#B5533C', '#D8CDB4')
    # 나무
    for (tx, ty) in ((1010, 150), (1040, 190), (40, 420), (86, 446), (430, 440)):
        R(tx + 4, ty + 22, 6, 8, '#6B4A2E'); R(tx, ty + 6, 14, 14, '#4F7F4A'); R(tx + 2, ty, 10, 8, '#5E9257'); R(tx + 3, ty + 3, 4, 3, '#7DB070')
    # 바다 + 안벽 + 방파제
    R(690, 470, 590, 250, '#2F6C88'); R(690, 470, 590, 6, '#5E5A50'); R(690, 470, 6, 250, '#5E5A50')
    for _ in range(90):
        R(700 + rnd.randrange(0, 560, 2), 482 + rnd.randrange(0, 230, 2), rnd.choice((8, 12, 16)), 2, rnd.choice(('#4A88A3', '#3F7D99', '#27607B')))
    R(1010, 470, 46, 190, '#AFA994'); R(1010, 470, 2, 190, '#8D8776'); R(1054, 470, 2, 190, '#8D8776')
    for yy in range(486, 650, 18): R(1000, yy, 8, 8, '#77736A'); R(1058, yy + 8, 8, 8, '#77736A')
    R(1022, 632, 22, 22, '#D9483B'); R(1022, 632, 22, 4, '#F3F1EA'); R(1028, 620, 10, 12, '#F3F1EA'); R(1030, 616, 6, 4, '#F2C14E')
    for xx in range(712, 1000, 44): R(xx, 474, 6, 6, '#2B2B2B')
    # 배
    R(800, 560, 84, 22, '#F3F1EA'); R(806, 582, 72, 6, '#2C6E9B'); R(824, 546, 30, 14, '#D8D2C2'); R(828, 550, 8, 6, '#4EA8DE')
    # 차
    for (cx, cy, col) in ((190, 308, '#C8553D'), (880, 342, '#3F6FB5')):
        R(cx, cy, 46, 22, col); R(cx + 8, cy + 3, 30, 16, '#1B1E24', 0.55); R(cx + 2, cy + 2, 42, 2, '#FFFFFF', 0.25)
    d.add('</g>')

def people(ox, oy):
    d.icon(ox + 624, oy + 404, PERSON, PERSON_PAL, 2)
    d.icon(ox + 706, oy + 396, PERSON, NPC_PAL, 2)
    d.rect(ox + 622, oy + 440, 24, 3, '#000000', 0.2); d.rect(ox + 704, oy + 432, 24, 3, '#000000', 0.2)
    d.text(ox + 634, oy + 398, '바다', 's', '#111111', anchor='middle', outline=('#FFFFFF', 3))
    d.text(ox + 716, oy + 378, '정옥선', 's', '#111111', anchor='middle', outline=('#FFFFFF', 3))
    d.text(ox + 716, oy + 391, '[F] 말 걸기', 's', '#111111', anchor='middle', outline=('#FFFFFF', 3))

# ───────────────────────── HUD ─────────────────────────
def hud(ox, oy):
    # ① 상태
    x, y, w, h = ox + 16, oy + 16, 300, 136
    metal(d, x, y, w, h, 0.8)
    pw = plate(d, x + 10, y + 8, '상태')
    d.text(x + 10 + pw + 8, y + 21, 'Lv.1', 's', C['muted'])
    d.icon(x + w - 37, y + 13, SIZE, {'X': C['muted']}); d.icon(x + w - 23, y + 13, ALPHA, {'X': C['muted']})
    d.rect(x + 5, y + 31, w - 10, 1, C['edge']); d.rect(x + 5, y + 32, w - 10, 1, C['hi'], 0.5)
    d.icon(x + 12, y + 44, HEART, {'X': C['hp']}); gauge(d, x + 26, y + 40, 168, 14, 0.86, C['hp'], '86 / 100')
    d.icon(x + 12, y + 64, MOON, {'X': C['fat']}); gauge(d, x + 26, y + 60, 168, 14, 0.22, C['fat'], '22 / 100')
    d.icon(x + 12, y + 84, BOWL, {'X': C['hun'], 'o': '#F3F1EA'}); gauge(d, x + 26, y + 80, 76, 14, 0.74, C['hun'], '74')
    d.icon(x + 108, y + 84, DROP, {'X': C['hyd']}); gauge(d, x + 122, y + 80, 72, 14, 0.61, C['hyd'], '61')
    d.text(x + w - 12, y + 64, '13:47', 'b', C['text'], anchor='end', k=2)
    d.text(x + w - 12, y + 79, '12월 1일 (화)', 's', C['muted'], anchor='end')
    d.text(x + w - 12, y + 92, '주간', 's', C['brass'], anchor='end')
    d.rect(x + 8, y + 102, w - 16, 1, C['edge']); d.rect(x + 8, y + 103, w - 16, 1, C['hi'], 0.5)
    cx = x + 12
    for (ic, pal, s) in ((SUN, {'X': C['brass']}, '맑음 2.5℃'), (WIND, {'X': C['muted']}, '11.7m/s'), (EYE, {'X': C['muted']}, '17.9km'), (WAVE, {'X': C['hyd']}, '끝들물')):
        d.icon(cx, y + 113, ic, pal); cx += 10
        cx += d.text(cx, y + 121, s, 's', C['text']) + 9
    if cx - 9 > x + w - 8: print('!! 날씨 줄 넘침', cx - x)
    # ② 지역 명판
    px, py, pw2, ph = ox + 580, oy + 12, 120, 30
    d.rect(px + 2, py + 3, pw2, ph, '#000000', 0.3)
    d.rect(px, py, pw2, ph, C['edge']); d.rect(px + 1, py + 1, pw2 - 2, ph - 2, C['brassD']); d.rect(px + 2, py + 2, pw2 - 4, ph - 4, C['brassM'])
    d.rect(px + 2, py + 2, pw2 - 4, 2, C['brassL']); d.rect(px + 2, py + ph - 4, pw2 - 4, 2, '#A87B2E')
    for a in (px + 7, px + pw2 - 10): d.rect(a, py + 13, 3, 3, C['brassD']); d.rect(a, py + 13, 1, 1, C['brassL'])
    d.text(px + pw2 // 2, py + 21, '속초', 'h', C['onBrass'], anchor='middle')
    # ③ 지도
    x, y, w, h = ox + 1084, oy + 16, 180, 158
    metal(d, x, y, w, h, 0.8)
    plate(d, x + 10, y + 8, '지도')
    d.rect(x + 5, y + 31, w - 10, 1, C['edge'])
    mx, my, mw, mh = x + 8, y + 36, 164, 88
    d.rect(mx, my, mw, mh, '#0A0C0F'); d.rect(mx + 1, my + 1, mw - 2, mh - 2, '#B7B19F')
    d.rect(mx + 96, my + 44, mw - 97, mh - 45, '#3A7A98'); d.rect(mx + 120, my + 44, 6, 30, '#B7B19F')
    d.rect(mx + 1, my + 28, mw - 2, 5, '#55585E'); d.rect(mx + 60, my + 1, 4, mh - 2, '#55585E')
    for (a, b, cw, ch, col) in ((12, 8, 22, 14, '#B5533C'), (72, 6, 26, 16, '#4F6D8F'), (16, 44, 30, 26, '#6F8CAE'), (112, 8, 18, 14, '#8A6F56')):
        d.rect(mx + a, my + b, cw, ch, col)
    d.rect(mx + 78, my + 38, 7, 7, '#FFFFFF'); d.rect(mx + 80, my + 40, 3, 3, '#D9483B')
    d.rect(mx + 34, my + 22, 5, 5, C['brass']); d.rect(mx + 35, my + 23, 3, 3, C['onBrass'])
    d.text(x + 12, y + 144, '속초항', 's', C['muted'])
    for i, ic in enumerate((MINUS, PLUS, BOOK)):
        bx, by = x + w - 12 - (3 - i) * 28 + 2, y + 129
        d.rect(bx, by, 26, 20, C['edge']); d.rect(bx + 1, by + 1, 24, 18, C['hi']); d.rect(bx + 2, by + 2, 23, 17, C['raised'])
        d.icon(bx + 10, by + 7, ic, {'X': C['brass'] if ic is BOOK else C['text'], 'o': C['raised']})
    # ④ 지금 할 일 — 쪽지
    x, y, w, h = ox + 1064, oy + 190, 200, 96
    d.rect(x + 3, y + 3, w, h, '#000000', 0.28)
    paper(d, x, y, w, h)
    d.icon(x + 96, y - 4, PIN, {'X': C['danger']})
    d.text(x + 12, y + 20, '지금 할 일', 's', C['inkMuted'])
    d.text(x + 12, y + 38, '막차', 'B', C['ink'])
    fit('b', '아버지의 낚시 상자를 연다', w - 24, '쪽지'); d.text(x + 12, y + 56, '아버지의 낚시 상자를 연다', 'b', C['ink'])
    d.text(x + 12, y + 72, '집 안 침대 발치의 낚시 상자', 's', C['inkMuted'])
    d.rect(x + 12, y + 79, 5, 5, C['danger']); d.text(x + 22, y + 86, '속초(집)', 's', C['ink'])
    # ⑤ 얻은 물건 알림
    for i, (ic, s) in enumerate(((BOTTLE, '생수 ×5'), (KRILL, '크릴 한 갑 ×1'))):
        x, y, w, h = ox + 1064, oy + 300 + i * 33, 200, 28
        metal(d, x, y, w, h, 0.8, rivets=False)
        d.icon(x + 9, y + 6, ic, ITEM_PAL)
        d.text(x + 32, y + 18, '얻음', 's', C['muted']); d.text(x + 60, y + 19, s, 'b', C['text'])
    # ⑥ 퀵슬롯
    x, y, w, h = ox + 431, oy + 654, 418, 58
    metal(d, x, y, w, h, 0.8)
    slots = [(ROD, None), (KNIFE, None), (BOTTLE, '5'), (KRILL, '2'), (None, None), (None, None), (None, None), (None, None)]
    for i, (ic, q) in enumerate(slots):
        sx, sy = x + 12 + i * 50, y + 7
        inset(d, sx, sy, 44, 44)
        if ic: d.icon(sx + 8, sy + 10, ic, ITEM_PAL, 2)
        d.text(sx + 4, sy + 11, str(i + 1), 's', C['muted'])
        if q: d.text(sx + 41, sy + 41, q, 's', C['hun'], anchor='end', outline=('#0A0C0F', 2))
        if i == 0: brackets(d, sx, sy, 44, 44, L=8)
    # ⑦ 지역 채널 — 조용할 때(흐려진 모습)
    x, y, w, h = ox + 16, oy + 590, 300, 114
    metal(d, x, y, w, h, 0.34)
    d.add('<g opacity="0.6">'); plate(d, x + 10, y + 8, '지역 채널'); d.add('</g>')
    d.text(x + 12, y + 52, '[13:42] 속초에 도착했습니다.', 's', C['text'], op=0.8)
    d.text(x + 12, y + 68, '[13:45] 하늘: 영금정 쪽에 고등어 붙었어요', 's', C['text'], op=0.8)
    # ⑧ 비운 자리(옛 「도움말」 단추)
    d.add(f'<rect x="{ox + 1196.5}" y="{oy + 640.5}" width="63" height="63" fill="none" stroke="{C["text"]}" stroke-width="1" stroke-dasharray="4 4" opacity="0.55"/>')
    # 설명 번호
    for n, (bx, by) in enumerate(((328, 30), (712, 27), (1072, 30), (1052, 204), (1052, 314), (419, 668), (328, 604), (1228, 672)), 1):
        badge(d, ox + bx, oy + by, n)

# ───────────────────────── 창 · 말풍선 ─────────────────────────
def bag(x, y):
    w, h = 430, 584
    d.rect(x + 4, y + 5, w, h, '#000000', 0.35)
    metal(d, x, y, w, h, 0.95)
    plate(d, x + 10, y + 8, '가방')
    d.icon(x + w - 23, y + 13, CLOSE, {'X': C['muted']})
    d.rect(x + 5, y + 31, w - 10, 1, C['edge']); d.rect(x + 5, y + 32, w - 10, 1, C['hi'], 0.5)
    tabs = [('장비', '#8FA3B8'), ('소모품', C['hp']), ('음식', C['fat']), ('낚시용품', C['hyd']), ('퀘스트', C['brass']), ('기타', C['muted'])]
    tw, th, gap = 62, 26, 5
    x0 = x + (w - (6 * tw + 5 * gap)) // 2
    for i, (s, col) in enumerate(tabs):
        tx, ty, act = x0 + i * (tw + gap), y + 42, i == 3
        d.rect(tx, ty, tw, th, C['edge']); d.rect(tx + 1, ty + 1, tw - 2, th - 2, C['raised'] if act else '#191D24')
        d.rect(tx + 1, ty + 1, tw - 2, 2, col, 1 if act else 0.5)
        if act: d.rect(tx + 1, ty + th - 3, tw - 2, 2, C['brass'])
        fit('B' if act else 'b', s, tw - 6, '탭'); d.text(tx + tw // 2, ty + 18, s, 'B' if act else 'b', C['text'] if act else C['muted'], anchor='middle')
    SL, G = 66, 7
    gx, gy = x + (w - (5 * SL + 4 * G)) // 2, y + 82
    items = [(SPOOL, '나일론 3호', '1', '#8FA3B8'), (HOOK, '바늘 3호', '12', C['hyd']), (FLOAT, '구멍찌 0.8', '2', C['hyd']), (SINKER, '고리봉돌 5', '6', C['hyd']),
             (SWIVEL, '도래 8호', '10', C['hyd']), (KRILL, '크릴 한 갑', '2', C['fat']), (EGI, '에기 3.5호', None, C['brass']), (JIG, '메탈지그', None, C['brass'])]
    for r in range(5):
        for c in range(5):
            i = r * 5 + c
            sx, sy = gx + c * (SL + G), gy + r * (SL + G)
            inset(d, sx, sy, SL, SL, hover=(i == 3))
            if i < len(items):
                ic, name, q, col = items[i]
                d.rect(sx + 1, sy + 1, 2, SL - 2, col)
                d.icon(sx + 18, sy + 10, ic, ITEM_PAL, 2)
                fit('s', name, SL - 6, '칸 이름'); d.text(sx + SL // 2 + 1, sy + 58, name, 's', C['text'] if i in (1, 3) else C['muted'], anchor='middle')
                if q: d.text(sx + SL - 5, sy + 13, '×' + q, 's', C['hun'], anchor='end')
            if i == 1: brackets(d, sx, sy, SL, SL)
    d.text(x + w // 2, y + 472, '감성돔 바늘 3호 · 바늘 · 12개', 'b', C['text'], anchor='middle')
    fx, fy, fw, fh = x + 14, y + h - 62, w - 28, 40
    inset(d, fx, fy, fw, fh)
    d.icon(fx + 12, fy + 16, WEIGHT, {'X': C['muted']}); d.text(fx + 26, fy + 25, '짐 3.2kg', 'b', C['text'])
    cw = FACES['B'].width('50,000원')
    d.icon(fx + fw // 2 - cw // 2 - 14, fy + 16, COIN, {'X': C['brass'], 'o': C['brassL']}); d.text(fx + fw // 2 + 2, fy + 25, '50,000원', 'B', C['brass'], anchor='middle')
    bx, by = fx + fw - 62, fy + 8
    d.rect(bx, by, 54, 24, C['edge']); d.rect(bx + 1, by + 1, 52, 22, C['hi']); d.rect(bx + 2, by + 2, 51, 21, C['raised']); d.text(bx + 27, by + 17, '정리', 'b', C['text'], anchor='middle')
    return (gx + SL + G, gy)   # 고른 칸 자리

def bubble(x, y, w, lines, step, total, tail_y):
    h = 20 + len(lines) * 17 + 30
    d.rect(x + 3, y + 4, w, h, '#000000', 0.35)
    d.rect(x, y, w, h, C['edge']); d.rect(x + 1, y + 1, w - 2, h - 2, C['brass']); d.rect(x + 3, y + 3, w - 6, h - 6, C['raised'])
    for i in range(8):   # 꼬리(계단 세모 — 왼쪽으로)
        d.rect(x - 1 - i, tail_y - (7 - i), 1, (7 - i) * 2 + 1, C['brass'])
    for i, s in enumerate(lines):
        fit('b', s, w - 28, '말풍선'); d.text(x + 14, y + 26 + i * 17, s, 'b', C['text'])
    by = y + h - 22
    for i in range(total):
        if i < step: d.rect(x + 14 + i * 12, by, 7, 7, C['brass'])
        else: d.rect(x + 14 + i * 12, by, 7, 7, C['muted']); d.rect(x + 15 + i * 12, by + 1, 5, 5, C['raised'])
    d.text(x + 14 + total * 12 + 6, by + 8, f'{step} / {total}', 's', C['muted'])
    bw = 58
    d.rect(x + w - 14 - bw, by - 8, bw, 22, C['brassD']); d.rect(x + w - 13 - bw, by - 7, bw - 2, 20, C['brassM']); d.rect(x + w - 13 - bw, by - 7, bw - 2, 1, C['brassL'])
    d.text(x + w - 14 - bw + 10, by + 8, '다음', 'B', C['onBrass'])
    tx = x + w - 14 - 18
    for i in range(4): d.rect(tx + i, by + i, 7 - i * 2, 1, C['onBrass'])
    return h

def confirm(x, y):
    w, h = 300, 136
    d.rect(x + 4, y + 5, w, h, '#000000', 0.35)
    metal(d, x, y, w, h, 0.97)
    plate(d, x + 10, y + 8, '확인'); d.icon(x + w - 23, y + 13, CLOSE, {'X': C['muted']})
    d.rect(x + 5, y + 31, w - 10, 1, C['edge'])
    d.text(x + w // 2, y + 58, '정말 버리시겠습니까?', 'b', C['text'], anchor='middle')
    d.text(x + w // 2, y + 78, '감성돔 바늘 3호 1개', 'B', C['text'], anchor='middle')
    for (bx, s, dang) in ((x + 22, '아니오', False), (x + w - 22 - 118, '예', True)):
        by = y + h - 40
        d.rect(bx, by, 118, 26, C['edge']); d.rect(bx + 1, by + 1, 116, 24, C['danger'] if dang else C['hi']); d.rect(bx + 2, by + 2, 114, 22, '#4A231B' if dang else C['raised'])
        d.text(bx + 59, by + 18, s, 'B' if dang else 'b', '#FFD9CF' if dang else C['text'], anchor='middle')

def journal(x, y):
    w, h = 400, 322
    ribs = [('이야기', '#B5533C', True), ('나날', '#4F6D8F', False), ('인물', '#6E8B4E', False), ('기록', '#7A5C8A', False)]
    for i, (s, col, act) in enumerate(ribs):   # 책갈피 리본(탭) — 종이 뒤에서 오른쪽으로 나온다
        ry, L = y + 30 + i * 40, (66 if act else 52)
        x0 = x + w - 8
        d.add(f'<polygon points="{x0},{ry} {x0 + L},{ry} {x0 + L - 7},{ry + 14} {x0 + L},{ry + 28} {x0},{ry + 28}" fill="{col}" opacity="{1 if act else 0.82}"/>')
        d.rect(x0, ry, L - 8, 2, '#FFFFFF', 0.22); d.rect(x0, ry + 26, L - 8, 2, '#000000', 0.2)
        d.text(x0 + 14, ry + 18, s, 'B' if act else 'b', '#FFF4E0')
    d.rect(x + 4, y + 5, w, h, '#000000', 0.35)
    paper(d, x, y, w, h)
    d.rect(x + 1, y + 1, 16, h - 2, C['wood']); d.rect(x + 16, y + 1, 1, h - 2, C['woodLo']); d.rect(x + 1, y + 1, 2, h - 2, C['woodHi'])
    for yy in range(y + 10, y + h - 8, 14): d.rect(x + 8, yy, 2, 6, C['paper'])
    for yy in range(y + 86, y + 140, 22): d.rect(x + 30, yy, w - 52, 1, C['paperLo'])
    d.text(x + 30, y + 24, '조행 수첩 · 이야기', 's', C['inkMuted'])
    tw = d.text(x + 30, y + 50, '막차', 'h', C['ink'])
    lx = x + 30 + tw + 10
    lw = FACES['s'].width('진행 중') + 12
    d.rect(lx, y + 36, lw, 16, '#B5533C'); d.rect(lx, y + 36, lw, 1, '#FFFFFF', 0.25); d.text(lx + 6, y + 48, '진행 중', 's', '#FFF4E0')
    for i, s in enumerate(('속초행 막차에서 내렸다. 열쇠는 그대로였다.', '방 안은 떠나던 날과 다르지 않았다.', '침대 발치에 아버지의 낚시 상자가 있다.')):
        fit('b', s, w - 60, '수첩'); d.text(x + 30, y + 80 + i * 22, s, 'b', C['ink'])
    ry = y + 164
    steps = [('집에 들어간다', 2), ('낚시 상자를 연다', 1), ('바다로 나간다', 0)]
    for i, (s, st) in enumerate(steps):
        sx = x + 30
        sy = ry + i * 24
        if i < len(steps) - 1: d.rect(sx + 5, sy + 12, 2, 12, C['inkMuted'])
        d.rect(sx, sy, 12, 12, C['ink'])
        d.rect(sx + 1, sy + 1, 10, 10, C['ink'] if st == 2 else (C['brass'] if st == 1 else C['paper']))
        if st == 2: d.icon(sx + 3, sy + 3, CHECK, {'X': C['paper']})
        d.text(sx + 20, sy + 11, s, 'B' if st == 1 else 'b', C['ink'] if st else C['inkMuted'])
    d.rect(x + 30, y + 250, w - 52, 1, C['inkMuted'])
    lw = FACES['s'].width('보상') + 12
    d.rect(x + 30, y + 262, lw, 16, C['ink']); d.text(x + 36, y + 274, '보상', 's', C['paper'])
    d.icon(x + 30 + lw + 10, y + 256, ROD, ITEM_PAL, 2)
    d.text(x + 30 + lw + 48, y + 275, '아버지의 낚싯대 한 벌', 'b', C['ink'])
    d.text(x + w - 22, y + h - 14, '— 12월 1일', 's', C['inkMuted'], anchor='end')

def cook(x, y):
    w, h = 400, 236
    d.rect(x + 4, y + 5, w, h, '#000000', 0.35)
    wood(d, x, y, w, h)
    plate(d, x + 18, y + 10, '요리하기'); d.icon(x + w - 30, y + 15, CLOSE, {'X': C['paper']})
    sx, sy, sw, sh = x + 16, y + 40, 116, 180
    d.rect(sx, sy, sw, sh, C['woodEdge']); d.rect(sx + 1, sy + 1, sw - 2, sh - 2, C['woodIn'])
    d.icon(sx + 37, sy + 18, FLAME, {'X': C['fat'], 'o': C['hun']}, 6)
    d.text(sx + sw // 2, sy + 84, '불 세기', 's', C['paperLo'], anchor='middle')
    for i, s in enumerate(('약', '중', '강')):
        bx, by, act = sx + 10 + i * 33, sy + 92, i == 1
        d.rect(bx, by, 30, 20, C['woodEdge']); d.rect(bx + 1, by + 1, 28, 18, C['brassM'] if act else C['wood'])
        if act: d.rect(bx + 1, by + 1, 28, 1, C['brassL'])
        d.text(bx + 15, by + 15, s, 'B' if act else 'b', C['onBrass'] if act else C['paperLo'], anchor='middle')
    d.text(sx + sw // 2, sy + 134, '휴대용 화구', 'b', C['paper'], anchor='middle')
    d.text(sx + sw // 2, sy + 150, '부탄 68%', 's', C['paperLo'], anchor='middle')
    gauge(d, sx + 12, sy + 156, sw - 24, 10, 0.68, C['hyd'])
    rows = [(FISH, '고등어 소금구이', '재료 2 / 2', True), (FISH, '우럭 매운탕', '재료 3 / 5', False), (EGI, '오징어 숙회', '재료 1 / 1', True)]
    rx, rw = x + 142, w - 158
    for i, (ic, name, sub, ready) in enumerate(rows):
        ry = y + 40 + i * 50
        d.rect(rx, ry, rw, 44, C['woodEdge']); d.rect(rx + 1, ry + 1, rw - 2, 42, C['woodIn'])
        if i == 0: d.rect(rx + 1, ry + 1, rw - 2, 42, C['brass'], 0.12); d.rect(rx + 1, ry + 1, 2, 42, C['brass'])
        d.icon(rx + 10, ry + 7, ic, ITEM_PAL, 2)
        d.text(rx + 50, ry + 20, name, 'B', C['paper'])
        d.text(rx + 50, ry + 36, sub, 's', C['paperLo'])
        s = '준비됨' if ready else '모자람'
        cw2 = FACES['s'].width(s) + 12
        d.rect(rx + rw - cw2 - 8, ry + 24, cw2, 15, C['hp'] if ready else C['woodEdge']); d.text(rx + rw - cw2 - 2, ry + 35, s, 's', '#0E2A1C' if ready else C['paperLo'])
        if ready: d.icon(rx + rw - cw2 - 20, ry + 28, CHECK, {'X': C['hp']})
    bw = 110
    d.rect(rx + rw - bw, y + h - 44, bw, 26, C['woodEdge']); d.rect(rx + rw - bw + 1, y + h - 43, bw - 2, 24, C['brassM']); d.rect(rx + rw - bw + 1, y + h - 43, bw - 2, 1, C['brassL'])
    d.text(rx + rw - bw // 2, y + h - 26, '굽기 시작', 'B', C['onBrass'], anchor='middle')

def legend(x, y, items, colw, cols):
    for i, s in enumerate(items):
        cx, cy = x + (i % cols) * colw, y + (i // cols) * 22
        badge(d, cx + 8, cy + 8, i + 1)
        d.text(cx + 24, cy + 13, s, 'b', C['text'])

# ───────────────────────── 조립 ─────────────────────────
d.text(20, 32, 'UI 개선 예시 — 방향 확인용 (334차)', 'h', C['text'], k=1)
d.text(20, 52, '글자 · 창 크기는 게임 화면 1280 × 720 기준 그대로입니다. 글꼴은 한글 픽셀 글꼴 갈무리(9 · 11 · 14), 색은 저채도 남색 바탕에 황동 강조입니다.', 's', C['muted'])
d.text(20, 70, '첫째 장 — 필드 화면(늘 떠 있는 것은 바탕 80% · 글자는 100%)', 'B', C['brass'])
ox, oy = F1
field(ox, oy, 'c1'); people(ox, oy); hud(ox, oy)
d.add(f'<rect x="{ox - 0.5}" y="{oy - 0.5}" width="1281" height="721" fill="none" stroke="#3A4250"/>')
legend(20, oy + 734, [
    '상태 — 게이지 14px · 숫자는 게이지 안 · 날씨 한 줄 (높이 195 → 136)',
    '지역 이름 — 황동 명판',
    '지도 — 아래 줄에 축소 · 확대 · 도움말(오른쪽 아래 단추를 옮김)',
    '지금 할 일 — 핀으로 꽂은 쪽지(종이 재질)',
    '얻은 물건 알림 — 한 줄로 낮게',
    '퀵슬롯 — 파인 칸 · 고른 칸은 황동 꺾쇠',
    '지역 채널 — 5초 조용하면 흐려지고, 새 글 · 커서가 오면 돌아옴',
    '오른쪽 아래는 비움 — 조작 안내 글은 두지 않음(말풍선 · 도움말이 맡음)',
], 640, 2)

ox, oy = F2
d.text(20, oy - 8, '둘째 장 — 창 · 튜토리얼 말풍선(같은 틀 문법 · 재질 셋 · 창 바탕 95%)', 'B', C['brass'])
field(ox, oy, 'c2'); people(ox, oy)
d.rect(ox, oy, 1280, 720, '#0B0D10', 0.6)
sel = bag(ox + 36, oy + 40)
bubble(ox + 498, oy + 96, 300, ['칸을 눌러 고른 아이템은 네 모서리에', '꺾쇠가 선다. 그 상태에서 Delete 키를', '누르면 버릴지 묻는다.'], 2, 3, sel[1] + 33)
confirm(ox + 498, oy + 260)
journal(ox + 842, oy + 40)
cook(ox + 842, oy + 400)
d.add(f'<rect x="{ox - 0.5}" y="{oy - 0.5}" width="1281" height="721" fill="none" stroke="#3A4250"/>')
for n, (bx, by) in enumerate(((36 + 430 + 12, 54), (36 + 36 + 2 * (66 + 7) + 33, 40 + 82 - 7), (498 + 300 + 12, 110), (498 + 300 + 12, 274), (842 - 14, 54), (842 - 14, 414)), 1):
    badge(d, ox + bx, oy + by, n)
legend(20, oy + 734, [
    '가방 — 금속 재질 · 탭 위 2px 분류 색 띠 · 파인 칸 · 칸 왼쪽 분류 띠',
    '고른 칸 = 네 모서리 꺾쇠(Delete 버리기의 대상) · 커서 올린 칸 = 가는 황동 테',
    '튜토리얼 말풍선 — 창과 같은 바탕 · 본문 11 · 단계 점 · 「다음」',
    '확인 창 — 되돌릴 수 없는 일은 붉은 단추',
    '조행 수첩 — 종이 재질 · 탭은 책갈피 리본 · 진행은 칸 표시',
    '요리하기 — 나무 재질(작업대) · 준비 여부는 색 + 표시 + 글',
], 640, 2)

# ── 규격 띠 ──
y0 = SPEC_Y
d.text(20, y0, '셋째 장 — 규격(색 · 글자 · 재질 · 크기)', 'B', C['brass'])
bx = 20
# 색
metal(d, bx, y0 + 12, 400, 284, 1)
plate(d, bx + 10, y0 + 20, '색')
chips = [('바탕', C['base']), ('돋은 면', C['raised']), ('파인 칸', C['inset']), ('글자', C['text']), ('흐린 글자', C['muted']), ('강조(황동)', C['brass'])]
for i, (s, col) in enumerate(chips):
    cx, cy = bx + 16 + (i % 2) * 190, y0 + 54 + (i // 2) * 34
    d.rect(cx, cy, 26, 22, C['edge']); d.rect(cx + 1, cy + 1, 24, 20, col)
    d.text(cx + 34, cy + 10, s, 'b', C['text']); d.text(cx + 34, cy + 22, col.upper(), 's', C['muted'])
d.text(bx + 16, y0 + 170, '글자 대비(바탕 #1E2229 위)', 's', C['muted'])
for i, (s, col) in enumerate((('글자', C['text']), ('흐린 글자', C['muted']), ('강조', C['brass']))):
    d.text(bx + 16 + i * 126, y0 + 188, f'{s} {contrast(col, C["base"]):.1f} : 1', 'b', col)
d.text(bx + 16, y0 + 214, '게이지', 's', C['muted'])
for i, (ic, pal, s, col, r) in enumerate(((HEART, {'X': C['hp']}, '체력', C['hp'], .86), (MOON, {'X': C['fat']}, '피로', C['fat'], .22), (BOWL, {'X': C['hun'], 'o': '#F3F1EA'}, '허기', C['hun'], .74), (DROP, {'X': C['hyd']}, '수분', C['hyd'], .61))):
    cx, cy = bx + 16 + (i % 2) * 190, y0 + 224 + (i // 2) * 30
    d.icon(cx, cy + 4, ic, pal); d.text(cx + 12, cy + 11, s, 's', C['text']); gauge(d, cx + 40, cy, 130, 14, r, col, str(round(r * 100)))
# 글자
bx = 440
metal(d, bx, y0 + 12, 420, 284, 1)
plate(d, bx + 10, y0 + 20, '글자')
rows = [('s', 1, '작은 글 9', '수량 · 배지 · 칸 이름  ×12  3.2kg', '13px'), ('b', 1, '본문 11', '대화 · 설명 · 목록 — 가방에 담긴다', '16px'),
        ('h', 1, '머리 14', '창 제목 · 탭 · 지역 이름', '21px'), ('b', 2, '큰 숫자 22', '13:47  50,000원', '33px')]
yy = y0 + 64
for (face, k, name, sample, fhd) in rows:
    d.text(bx + 16, yy, name, 's', C['brass'])
    d.text(bx + 100, yy, sample, face, C['text'], k=k)
    d.text(bx + 404, yy, fhd, 's', C['muted'], anchor='end')
    yy += 34 if k == 1 else 44
d.text(bx + 404, y0 + 44, '1920 × 1080 화면에서', 's', C['muted'], anchor='end')
d.rect(bx + 12, y0 + 206, 396, 1, C['edge'])
for i, s in enumerate(('지금은 글자 크기가 19가지(7 ~ 42px)이고 14px 미만이 82%입니다.', '네 단계로 모으고, 줄 간격은 글자 높이의 1.4배로 둡니다.', '대화 본문은 지금처럼 20px 이상(본문 11을 두 배)으로 둡니다.')):
    d.text(bx + 16, y0 + 228 + i * 20, s, 'b', C['text'] if i else C['muted'])
# 재질
bx = 880
metal(d, bx, y0 + 12, 420, 284, 1)
plate(d, bx + 10, y0 + 20, '재질 셋 · 크기')
metal(d, bx + 16, y0 + 54, 60, 40, 1); d.text(bx + 86, y0 + 68, '금속(남색)', 'B', C['text']); d.text(bx + 86, y0 + 84, '상태 · 지도 · 가방 · 상점 · 설정 · 확인 창', 's', C['muted'])
paper(d, bx + 16, y0 + 104, 60, 40); d.text(bx + 86, y0 + 118, '종이', 'B', C['text']); d.text(bx + 86, y0 + 134, '조행 수첩 · 도감 · 도움말 · 우편함 · 할 일 쪽지', 's', C['muted'])
wood(d, bx + 16, y0 + 154, 60, 40); d.text(bx + 86, y0 + 168, '나무', 'B', C['text']); d.text(bx + 86, y0 + 184, '손질 · 요리 · 제작 · 채비 · 텃밭', 's', C['muted'])
d.rect(bx + 12, y0 + 206, 396, 1, C['edge'])
d.text(bx + 16, y0 + 226, '상태 창 크기(1/4로 줄여 그림)', 's', C['muted'])
d.text(bx + 404, y0 + 226, '넓이 35% 줄임', 'B', C['brass'], anchor='end')
d.rect(bx + 16, y0 + 236, 80, 49, C['edge']); d.rect(bx + 17, y0 + 237, 78, 47, '#16263A')
d.text(bx + 104, y0 + 256, '지금', 's', C['muted']); d.text(bx + 104, y0 + 272, '320 × 195', 'b', C['muted'])
d.rect(bx + 210, y0 + 236, 75, 34, C['edge']); d.rect(bx + 211, y0 + 237, 73, 32, C['raised']); d.rect(bx + 211, y0 + 237, 73, 1, C['hi'])
d.text(bx + 294, y0 + 249, '개선', 's', C['brass']); d.text(bx + 294, y0 + 265, '300 × 136', 'b', C['text'])

out = sys.argv[1]
open(out, 'w', encoding='utf-8').write(d.svg())
import os
print('쓰기', out, os.path.getsize(out) // 1024, 'KB', '글리프', sum(len(F.used) for F in FACES.values()))
print('대비', {k: round(contrast(C[k], C['base']), 2) for k in ('text', 'muted', 'brass', 'hp', 'fat', 'hun', 'hyd')}, '종이', round(contrast(C['ink'], C['paper']), 2), round(contrast(C['inkMuted'], C['paper']), 2), '황동 명판', round(contrast(C['onBrass'], C['brassM']), 2))
