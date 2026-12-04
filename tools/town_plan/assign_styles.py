"""PIXEL_GRID 6(2026-12-04) — 설계 지도 건물마다 3D 껍데기 스타일 · 변형을 정한다(사용자 답 「OSM 건물 정보 + 규칙」).

실행: python3.13 tools/town_plan/assign_styles.py [지역 …]   (지역을 빼면 design.json이 있는 16곳 전부)
결과: design.json 건물마다 `st` = "스타일:변형"(예 "fishing:5"). 계획기(`plan.mjs`)로 다시 구우면 이것도 다시 돌린다.
      `st`가 없는 건물은 게임이 옛 그림으로 그린다(좌판 줄 · 시장 · 주유소 · 터미널 — 다음 단계).

규칙(사용자 답 — 2026-12-04)
- 살림집: 바닷가 · 시장 둘레 = 어촌 슬래브(변형 0 ~ 3 칼라강판 맞배 · 4 ~ 7 평지붕 옥상 — 절반씩).
          안쪽 = 붉은 벽돌 양옥 · 다세대 빌라(2층 이상) · 어촌 슬래브. 모래사장 가까이 = 펜션 · 민박이 섞인다.
- 가게 건물: 바닷가 식당 · 찻집 = 횟집 건물, 그 밖 = 상가주택. 숙박 = 모텔(2층 이상) · 펜션. 공판장 · 창고 = 창고.
- OSM 건물 윤곽과 겹치면 그 종류가 먼저다(apartments → 빌라 · commercial → 상가주택 · industrial → 창고 · house → 벽돌/어촌).
변형 수는 스타일마다 4(어촌만 8) — 굽는 그림 수를 줄인다(`bake_game_buildings.py`가 쓰인 조합만 굽는다).
"""
import json, os, sys
from collections import deque

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DATA = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'data')
SKIP = {'stalls', 'market', 'fuel', 'terminal'}          # 다음 단계(트인 앞 · 캐노피 · 채광창)

def h2(a, b, s):
    """결정적 해시 0 ~ 1(지역 · 다시 굽기와 무관하게 같은 건물은 같은 값)."""
    n = (a * 374761393 + b * 668265263 + s * 2147483647) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffffff) / 0x1000000

def dist_field(ground, cols, rows, chars, cap):
    """그 글자 칸까지의 칸 거리(4-연결 · cap에서 멈춤)."""
    D = [cap] * (cols * rows); q = deque()
    for y, row in enumerate(ground):
        for x, ch in enumerate(row):
            if ch in chars: D[y * cols + x] = 0; q.append(y * cols + x)
    while q:
        i = q.popleft(); d = D[i] + 1
        if d >= cap: continue
        x, y = i % cols, i // cols
        for j in ((i - 1) if x else -1, (i + 1) if x + 1 < cols else -1, i - cols, i + cols):
            if 0 <= j < cols * rows and D[j] > d: D[j] = d; q.append(j)
    return D

def assign(region):
    p = os.path.join(DATA, region, 'design.json')
    d = json.load(open(p)); cols, rows, g = d['cols'], d['rows'], d['ground']
    water = dist_field(g, cols, rows, '~-', 40)
    sand = dist_field(g, cols, rows, 's', 20)
    mk = [b for b in d['buildings'] if b['kind'] in ('market', 'stalls')]
    osm = {}
    op = os.path.join(DATA, region, 'buildings.json')
    if os.path.exists(op):
        for o in json.load(open(op)):
            if o['kind'] in ('yes', 'roof', 'public'): continue
            xs = [q[0] for q in o['pts']]; ys = [q[1] for q in o['pts']]
            osm[(int(sum(xs) / len(xs)) - d['c0'], int(sum(ys) / len(ys)) - d['r0'])] = o['kind']
    tally = {}
    for b in d['buildings']:
        b.pop('st', None)
        if b['kind'] in SKIP or b.get('landmark') and b['kind'] in ('public',): continue
        x0, y0, w, dp = b['x'], b['y'], b['w'], b['d']
        cells = [(x, y) for y in range(y0, y0 + dp) for x in range(x0, x0 + w)]
        wd = min(water[y * cols + x] for x, y in cells if 0 <= x < cols and 0 <= y < rows)
        sd = min(sand[y * cols + x] for x, y in cells if 0 <= x < cols and 0 <= y < rows)
        md = min((max(abs(m['x'] - x0) - m['w'], abs(m['y'] - y0) - m['d']) for m in mk), default=99)
        coastal = wd <= 12 or md <= 8
        ok = next((osm[c] for c in cells if c in osm), None)
        r, k, f = h2(x0, y0, 61), b['kind'], b['floors']
        if ok == 'apartments' and f >= 2: st = 'villa'
        elif ok == 'industrial' or k == 'hall': st = 'warehouse'
        elif ok == 'commercial' and k == 'house': st = 'shophouse'
        elif k == 'villa': st = 'villa'
        elif k in ('restaurant', 'cafe'): st = 'raw' if coastal else 'shophouse'
        elif k == 'lodging': st = 'motel' if f >= 2 and r < 0.7 else 'pension'
        elif k in ('shop', 'bank', 'pharmacy', 'public'): st = 'shophouse'
        elif coastal: st = 'pension' if r < (0.3 if sd <= 6 else 0.12) else 'fishing'
        elif ok == 'house': st = 'brick' if r < 0.6 else 'fishing'
        elif r < (0.3 if sd <= 6 else 0.08): st = 'pension'
        elif f >= 2: st = 'villa' if r < 0.3 else 'brick' if r < 0.7 else 'fishing'
        else: st = 'brick' if r < 0.45 else 'fishing'
        if st == 'villa' and f < 2: st = 'brick'
        nv = 8 if st == 'fishing' else 4
        v = int(h2(x0, y0, 97) * nv) % nv
        if st == 'fishing':                                  # 바닷가는 맞배 · 평지붕 절반씩 — 안쪽은 맞배가 더 많다
            v = (v % 4) + (4 if h2(x0, y0, 13) < (0.5 if coastal else 0.3) else 0)
        b['st'] = f'{st}:{v}'
        tally[st] = tally.get(st, 0) + 1
    with open(p, 'w') as fh: json.dump(d, fh, separators=(',', ':'), ensure_ascii=False)
    return tally

if __name__ == '__main__':
    regs = sys.argv[1:] or sorted(r for r in os.listdir(DATA) if os.path.exists(os.path.join(DATA, r, 'design.json')))
    total = {}
    for r in regs:
        t = assign(r)
        for k, v in t.items(): total[k] = total.get(k, 0) + v
        print(r, dict(sorted(t.items(), key=lambda kv: -kv[1])))
    print('전체', dict(sorted(total.items(), key=lambda kv: -kv[1])))
