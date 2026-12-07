"""363 가게 · 인물 집 실내 붙박이 46종을 3D로 세운다(furniture.py와 같은 길 · 같은 카메라 · 1 단위 = 화면 1px).

실행(bpy 모듈 파이썬): python fixtures.py --out <폴더> --name <이름> --art <그림> --w <가로 단위> --d <깊이 단위>
                        [--yaw 도] [--goods 6자리hex,...] [--accent 6자리hex] [--var 변형]
- 크기는 실제 비율이다 — 칸 하나 = 32 단위 = 1m. 높이도 같은 축척(계산대 0.95m ≈ 30).
- 원점 = 차지하는 칸(footprint) 바닥의 한가운데 · 앞(쓰는 쪽) = 남쪽(−Y). `--w` · `--d`는 돌리기 전(앞이 남쪽일 때) 가로 · 깊이.
- `--yaw` 0 · 90 · 180 · 270 = 앞이 남 · 동 · 북 · 서.
- `--goods` = 진열 상품 색(배치마다 다르다) · `--accent` = 간판 색(계산대 앞판) · `--var najeon` = 자개장.
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser()
for k in ('--out', '--name', '--art'): ap.add_argument(k, required=True)
ap.add_argument('--w', type=float, required=True); ap.add_argument('--d', type=float, required=True)
ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--goods', default='e85a3a,f0c040,3a7fd0,4fb06a,e8e2d0,b05ab0')
ap.add_argument('--accent', default='3a8a5a'); ap.add_argument('--var', default='')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sc = C.reset(); R = random.Random(hash(a.name) & 0xffff); B = C.MeshBuilder(13)
W, D = a.w, a.d
X0, X1, Y0, Y1 = -W / 2 + 1, W / 2 - 1, -D / 2 + 1, D / 2 - 1        # 칸 안 1 단위 여백
GOODS = [int(h, 16) for h in a.goods.split(',') if h]
ACCENT = int(a.accent, 16)
M = {}
def mat(name, hex_, ramp=None, double=False):
    if name not in M: M[name] = C.Mat(name, hex_, ramp or ('x_%06x' % hex_), double)
    return M[name]
def good(i): return mat('Good%d' % i, GOODS[i % len(GOODS)])
def rgood(): return good(R.randrange(len(GOODS)))
wood = lambda: mat('Wood', 0xa8763f, 'wood')
dark = lambda: mat('DarkWood', 0x6a4728)
metal = lambda: mat('Metal', 0x4a4f58, 'metal')
white = lambda: mat('White', 0xf2efe6, 'white')
steel = lambda: mat('Steel', 0xb4bac2)
glass = lambda: mat('Glass', 0x9cc8dc, 'glass')
card = lambda: mat('Card', 0xc49a62, 'cut')

def legs(m, x0, y0, x1, y1, h, t=1.6):
    for x in (x0, x1 - t):
        for y in (y0, y1 - t): B.box(m, x, y, 0, x + t, y + t, h)

def goods_row(x0, x1, y0, y1, z, hmax, step=3.2):
    """한 칸 위 상품 — 폭 · 높이가 조금씩 다른 상자 · 병"""
    x = x0
    while x < x1 - 1.5:
        w = R.choice((1.8, 2.2, 2.6)); h = R.uniform(hmax * 0.55, hmax)
        m = rgood()
        if R.random() < 0.3: B.cyl(m, x + w / 2, (y0 + y1) / 2, w / 2, z, z + h, 8)
        else: B.box(m, x, y0, z, min(x + w, x1), y1, z + h)
        x += w + R.uniform(0.3, 0.9)

def shelving(frame, back, height, levels, depth_front=None, with_goods=True, books=False):
    """벽 진열장 — 옆판 · 뒤판 · 칸 · 칸마다 상품"""
    y0 = Y0 if depth_front is None else depth_front
    B.box(frame, X0, Y1 - 1.2, 0, X1, Y1, height)                      # 뒤판
    for x in (X0, X1 - 1.4): B.box(frame, x, y0, 0, x + 1.4, Y1, height)   # 옆판
    B.box(frame, X0, y0, height - 1.4, X1, Y1, height)                  # 지붕
    B.box(back, X0 + 1.4, Y1 - 1.4, 2, X1 - 1.4, Y1 - 1.2, height - 1.4)
    gap = (height - 4) / levels
    for k in range(levels):
        z = 2 + k * gap
        B.box(frame, X0 + 1.4, y0, z, X1 - 1.4, Y1 - 1.2, z + 1.0)
        if books:
            x = X0 + 2
            while x < X1 - 3:
                w = R.uniform(1.2, 2.2); h = gap * R.uniform(0.6, 0.85)
                B.box(mat('Book%d' % R.randrange(6), [0xb04a3a, 0x3a6ea5, 0x3f9e63, 0xc2913a, 0x8a5aa8, 0xe8e0c8][R.randrange(6)]),
                      x, Y1 - 1.6 - (Y1 - y0) * 0.7, z + 1, x + w, Y1 - 1.6, z + 1 + h)
                x += w + R.uniform(0.0, 0.4)
        elif with_goods:
            goods_row(X0 + 2, X1 - 2, y0 + 1.5, Y1 - 2, z + 1, gap * 0.75)

# ── 가게 ──
def wall_shelf():  shelving(mat('ShelfFrame', 0xbfc2c4), mat('ShelfBack', 0x9a9ea2), 56, 5, depth_front=Y0 + 3)
def back_shelf():  shelving(mat('BackFrame', 0x5a5a62), mat('BackIn', 0x3a3a40), 50, 6, depth_front=Y0 + 6)
def book_shelf():  shelving(mat('BookFrame', 0x6a4428), mat('BookIn', 0x3e2818), 56, 5, depth_front=Y0 + 6, books=True)

def cooler():                                            # 냉장 쇼케이스 — 유리문 · 안에 음료
    body = mat('CoolerBody', 0xe2e6ea, 'white'); dk = mat('CoolerIn', 0x3c4a56)
    h = 64
    for x in (X0, X1 - 1.6): B.box(body, x, Y0 + 3, 0, x + 1.6, Y1, h)          # 옆판(안이 보이게 틀만)
    B.box(body, X0, Y0 + 3, h - 8, X1, Y1, h); B.box(body, X0, Y0 + 3, 0, X1, Y1, 4); B.box(body, X0, Y1 - 2, 0, X1, Y1, h)
    B.box(dk, X0 + 1.6, Y1 - 4, 5, X1 - 1.6, Y1 - 2, h - 8)              # 안쪽 뒤판(상품이 보이게 판만)
    B.box(dk, X0 + 1.6, Y0 + 3, 4, X1 - 1.6, Y1 - 2, 5)
    B.box(mat('CoolerTop', ACCENT), X0, Y0 + 2.6, h - 7, X1, Y0 + 3.4, h - 1)   # 위 간판 띠
    for k in range(5):
        z = 6 + k * 10
        B.box(steel(), X0 + 1.6, Y0 + 4, z, X1 - 1.6, Y1 - 3, z + 0.6)
        x = X0 + 2.4
        while x < X1 - 3:
            m = rgood(); B.cyl(m, x + 1, Y0 + 5.5, 1.0, z + 0.6, z + 6.5, 8); B.cyl(m, x + 1, Y0 + 5.5, 0.5, z + 6.5, z + 8, 6)
            x += 2.6
    n = max(1, round((X1 - X0) / 30))
    for i in range(n + 1):
        x = X0 + 0.8 + i * (X1 - X0 - 1.6) / n
        B.box(steel(), x - 0.6, Y0 + 2.2, 4, x + 0.6, Y0 + 2.8, h - 7)
    B.box(mat('CoolerGlass', 0xbfe0ee, 'glass'), X0 + 1.4, Y0 + 2.3, 4, X1 - 1.4, Y0 + 2.5, 4.4)  # 문 아래 테

def bait_fridge():                                       # 미끼 냉동고 — 낮은 유리문 냉장고 두 칸
    body = mat('BaitBody', 0xd6e2ea, 'white')
    for x in (X0, X1 - 1.6): B.box(body, x, Y0 + 4, 0, x + 1.6, Y1, 44)
    B.box(body, X0, Y0 + 4, 38, X1, Y1, 44); B.box(body, X0, Y0 + 4, 0, X1, Y1, 3); B.box(body, X0, Y1 - 2, 0, X1, Y1, 44)
    B.box(mat('BaitIn', 0x2e4a5a), X0 + 1.6, Y1 - 4, 4, X1 - 1.6, Y1 - 2, 38)
    B.box(mat('BaitIn', 0x2e4a5a), X0 + 1.6, Y0 + 4, 3, X1 - 1.6, Y1 - 2, 4)
    for k in range(3):
        z = 6 + k * 11
        B.box(steel(), X0 + 1.6, Y0 + 5, z, X1 - 1.6, Y1 - 3, z + 0.6)
        x = X0 + 2.4
        while x < X1 - 3:
            B.box(mat('BaitPack%d' % (k % 3), [0xd8e6f0, 0xe8a07a, 0x7ab0d8][k % 3]), x, Y0 + 5, z + 0.6, x + 3.6, Y0 + 10, z + 3.6)
            x += 4.4
    B.box(steel(), -0.6, Y0 + 3.2, 4, 0.6, Y0 + 3.8, 38)
    B.box(mat('BaitTop', 0x2a6aa8), X0, Y0 + 3.6, 38, X1, Y0 + 4.2, 43)

def gondola():                                           # 가운데 곤돌라 — 양면 진열
    fr = mat('GondFrame', 0xc6c9cc);
    h = 42; mid = (Y0 + Y1) / 2
    B.box(fr, X0, Y0 + 2, 0, X1, Y1 - 2, 4)
    B.box(mat('GondBack', 0x9aa0a6), X0 + 1, mid - 0.6, 4, X1 - 1, mid + 0.6, h)
    for x in (X0, X1 - 1.4): B.box(fr, x, Y0 + 2, 0, x + 1.4, Y1 - 2, h)
    for side in (-1, 1):
        for k in range(4):
            z = 5 + k * 9.5
            ya, yb = (Y0 + 2, mid - 0.6) if side < 0 else (mid + 0.6, Y1 - 2)
            B.box(fr, X0 + 1.4, ya, z, X1 - 1.4, yb, z + 0.8)
            goods_row(X0 + 2, X1 - 2, ya + 1, yb - 1, z + 0.8, 7)
    B.box(mat('GondCap', ACCENT), X0, mid - 1.2, h, X1, mid + 1.2, h + 2)

def counter():                                           # 계산대 — 앞판(간판 색) · 위판 · 금전 등록기
    top = mat('CounterTop', 0xd8d2c4); body = mat('CounterBody', 0xece8dc, 'white')
    B.box(body, X0, Y0 + 3, 0, X1, Y1 - 2, 28)
    B.box(mat('CounterFront', ACCENT), X0, Y0 + 2.6, 6, X1, Y0 + 3.0, 24)
    B.box(top, X0 - 0.5, Y0 + 1.5, 28, X1 + 0.5, Y1 - 1, 30.5)
    if W >= 50:
        B.box(mat('Register', 0x3a3e44), X1 - 16, Y0 + 6, 30.5, X1 - 6, Y1 - 6, 35)
        B.box(mat('Screen', 0x5ab0c8, 'glass'), X1 - 15, Y0 + 7, 35, X1 - 7, Y0 + 8, 40)
    else:
        B.box(mat('Register', 0x3a3e44), -4, Y0 + 6, 30.5, 4, Y1 - 6, 34)
    B.box(mat('CounterKick', 0x5a5a5a), X0, Y0 + 3, 0, X1, Y0 + 3.4, 3)

def stock_boxes():                                       # 재고 상자 — 크기가 다른 골판지 상자 무더기
    x = X0
    while x < X1 - 6:
        w = R.uniform(8, 14); d = R.uniform(10, D - 6); h = R.uniform(8, 14)
        y = Y0 + R.uniform(0, max(0.5, D - 4 - d))
        B.box(card(), x, y, 0, min(x + w, X1), y + d, h, bevel=0.2)
        B.box(mat('Tape', 0xd8c49a), x + w / 2 - 1, y - 0.1, h - 0.1, x + w / 2 + 1, y + d + 0.1, h + 0.1)
        if R.random() < 0.6:
            w2 = w * R.uniform(0.6, 0.9)
            B.box(card(), x + 1, y + 1, h, x + 1 + w2, y + d - 2, h + R.uniform(6, 10), bevel=0.2)
        x += w + R.uniform(0.5, 2)

def display_table():                                     # 진열 매대 — 낮은 탁자 위 상자 · 봉지
    legs(dark(), X0 + 1, Y0 + 2, X1 - 1, Y1 - 2, 20, 1.8)
    B.box(wood(), X0, Y0 + 1, 20, X1, Y1 - 1, 22.5, bevel=0.4)
    B.box(mat('TableSkirt', ACCENT), X0, Y0 + 0.8, 16, X1, Y0 + 1.2, 20.5)
    for row in (Y0 + 4, (Y0 + Y1) / 2 + 1):
        goods_row(X0 + 2, X1 - 2, row, row + 7, 22.5, 6)

# ── 먹는 곳 ──
def table():
    legs(dark(), X0 + 3, Y0 + 4, X1 - 3, Y1 - 4, 22, 1.8); B.box(wood(), X0 + 1, Y0 + 2, 22, X1 - 1, Y1 - 2, 24.5, bevel=0.5)

def chair():                                             # 등받이 = 북쪽(뒤)
    w = wood(); legs(dark(), -7, -7, 7, 7, 14, 1.3); B.box(w, -7.6, -7.6, 14, 7.6, 7.6, 15.6, bevel=0.3)
    for x in (-6.8, 5.5): B.box(dark(), x, 5.5, 15.6, x + 1.3, 6.8, 30)
    for z in (21, 26): B.box(w, -6.8, 5.4, z, 6.8, 6.9, z + 2.4)

def fish_tank():                                         # 활어 수조 — 받침 · 물 · 고기
    B.box(mat('TankStand', 0x5a646c, 'metal'), X0, Y0 + 2, 0, X1, Y1 - 1, 14)
    B.box(mat('TankWater', 0x4e9cc6, 'aqua'), X0 + 0.6, Y0 + 2.6, 14, X1 - 0.6, Y1 - 1.6, 34)
    B.box(mat('Gravel', 0xc9b48a), X0 + 0.6, Y0 + 2.6, 14, X1 - 0.6, Y1 - 1.6, 16)
    B.box(steel(), X0, Y0 + 2, 34, X1, Y1 - 1, 35.4)
    for i in range(int((X1 - X0) / 12)):
        cx = X0 + 6 + i * 12 + R.uniform(-2, 2)
        B.blob(mat('Fish%d' % (i % 3), [0xc8c0b0, 0x8a6a5a, 0xd06a4a][i % 3]), (cx, (Y0 + Y1) / 2, R.uniform(20, 29)), 2.4, 1, squash=0.6)
    B.blob(mat('Bubble', 0xd8f0f8, 'white'), (X1 - 5, Y1 - 4, 31), 1.0, 1)

def plant():                                             # 큰 화분
    pot = mat('Pot', 0xb06a40); B.cyl(pot, 0, 0, 6.2, 0, 12, 12, 1.0, 7.6)
    B.cyl(mat('Soil', 0x5a3c22, 'soil'), 0, 0, 7.0, 11.4, 12.2, 12)
    for i in range(12):
        ang = i * 2 * math.pi / 12 + R.uniform(-0.2, 0.2); L = R.uniform(9, 14)
        tip = (math.cos(ang) * L * 0.7, math.sin(ang) * L * 0.5, 12 + L * R.uniform(1.4, 2.2))
        B.tube(mat('Stem', 0x3f6f2e), (0, 0, 12), (tip[0] * 0.5, tip[1] * 0.5, (12 + tip[2]) / 2), 0.5, 4)
        B.blob(mat('Leaf', 0x4f8f3a, 'leaf', True), tip, 3.2, 1, squash=0.6)

def barrel():                                            # 술통
    w = mat('Barrel', 0x8a5a32, 'wood')
    B.cyl(w, 0, 0, 11, 0, 28, 14, 1.0, 11); B.cyl(w, 0, 0, 12.2, 6, 22, 14)
    for z in (3, 13.4, 24): B.cyl(metal(), 0, 0, 12.4, z, z + 1.4, 14)
    B.cyl(mat('BarrelTop', 0x6a4428), 0, 0, 10.6, 28, 28.6, 14)
    B.cyl(mat('Tap', 0xd9a832, 'gold'), 0, -11.8, 1.0, 8, 10, 6)

# ── 낚시점 ──
def rod_rack():                                          # 낚싯대 거치대 — 받침 판에 세워 벽에 기댄 대
    B.box(dark(), X0, Y1 - 8, 0, X1, Y1 - 1, 5)
    B.box(dark(), X0, Y1 - 3, 40, X1, Y1 - 1, 43)                     # 윗 걸이 막대
    x = X0 + 3; i = 0
    cols = [0x2a2a30, 0x3a5a8a, 0x8a2a2a, 0x2a6a4a, 0xd9cdb4]
    while x < X1 - 2:
        top = (x + R.uniform(-1, 1), Y1 - 1.6, R.uniform(64, 74))
        B.tube(mat('Rod%d' % (i % 5), cols[i % 5]), (x, Y1 - 5, 4), top, 0.45, 5)
        B.cyl(mat('Grip', 0x3a2a20), x, Y1 - 5, 0.9, 4, 14, 6)
        if i % 2 == 0: B.cyl(mat('ReelBody', 0x9aa0a8), x, Y1 - 6.6, 1.6, 15, 18, 8)
        x += R.uniform(3.4, 4.2); i += 1

def lure_wall():                                         # 루어 벽 — 타공판 · 걸린 루어 봉투
    B.box(mat('Pegboard', 0xd8c8a8, 'cut'), X0, Y1 - 2, 4, X1, Y1, 58)
    B.box(dark(), X0, Y1 - 3, 0, X1, Y1, 4)
    for r in range(5):
        x = X0 + 2.5
        while x < X1 - 5:
            z = 10 + r * 9.5
            B.tube(steel(), (x + 2, Y1 - 2, z + 6.5), (x + 2, Y1 - 5, z + 6.5), 0.25, 4)
            B.box(mat('LurePack', 0xf2f0ea, 'white'), x, Y1 - 3.4, z, x + 4, Y1 - 2.6, z + 6)
            B.blob(rgood(), (x + 2, Y1 - 3.8, z + 3), 1.2, 1, squash=0.6)
            x += 5.2

def ice_chest():                                         # 아이스박스
    body = mat('IceBox', 0xeaf0f2, 'white'); lid = mat('IceLid', 0x3a7ad0)
    B.box(body, -12, -8, 0, 12, 8, 13, bevel=0.6); B.box(lid, -12.4, -8.4, 13, 12.4, 8.4, 16, bevel=0.6)
    B.box(lid, -5, -0.8, 16, 5, 0.8, 18)

def drying_rack():                                       # 덕장 — 나무틀에 걸린 말린 생선
    for x in (X0 + 1, X1 - 2.4):
        for y in (Y0 + 3, Y1 - 4): B.box(dark(), x, y, 0, x + 1.4, y + 1.4, 46)
    for z in (44, 30):
        for y in (Y0 + 3.6, Y1 - 3.4): B.tube(wood(), (X0 + 1, y, z), (X1 - 1, y, z), 0.6, 5)
    fish = mat('DriedFish', 0xc8a070, 'cut')
    for z in (44, 30):
        x = X0 + 4
        while x < X1 - 3:
            for y in (Y0 + 3.6, Y1 - 3.4): B.box(fish, x - 1, y - 0.6, z - 12, x + 1, y + 0.6, z - 0.6)
            x += 4

def oil_press():                                         # 방앗간 압착기 — 철 몸통 · 깔때기 · 기름 받이
    body = mat('Press', 0x4a6a5a, 'metal')
    B.box(body, X0 + 4, Y0 + 4, 0, X1 - 4, Y1 - 4, 24, bevel=0.8)
    B.cyl(steel(), 0, 0, 7, 24, 34, 12, 1.0, 11)                       # 깔때기
    B.cyl(mat('Sesame', 0xe8d8a8, 'cut'), 0, 0, 10.4, 33.4, 34.2, 12)
    B.tube(steel(), (X1 - 6, Y0 + 6, 14), (X1 - 2, Y0 + 2, 10), 0.8, 6)
    B.cyl(mat('OilJar', 0xd8a040, 'glass'), X1 - 3, Y0 + 3, 2.4, 0, 8, 10)
    B.cyl(metal(), X0 + 6, Y0 + 4, 4, 10, 18, 12)                       # 바퀴 덮개

# ── 보건소 ──
def reception():                                         # 접수대 — 높은 앞판 · 모니터 · 서류
    body = mat('RecBody', 0xe8eee8, 'white')
    B.box(body, X0, Y0 + 3, 0, X1, Y1 - 2, 30)
    B.box(mat('RecTop', 0x8ac4a8), X0 - 0.5, Y0 + 1.6, 30, X1 + 0.5, Y0 + 7, 32)
    B.box(mat('RecDesk', 0xd8d4c8), X0, Y0 + 7, 22, X1, Y1 - 2, 24)
    for x in (X0 + 8, X1 - 16):
        B.box(mat('Monitor', 0x2a2e34), x, Y1 - 8, 24, x + 9, Y1 - 6, 31)
        B.box(mat('MonScreen', 0x6ab0d0, 'glass'), x + 0.6, Y1 - 8.2, 25, x + 8.4, Y1 - 8, 30.4)
    B.box(white(), X0 + 3, Y0 + 2, 32, X0 + 8, Y0 + 6, 32.6)

def partition():                                         # 칸막이 — 세 폭 접이 가림막(얇다)
    fr = mat('PartFrame', 0x8a9a92); cloth = mat('PartCloth', 0xe8f0ea, 'white')
    n = 3; seg = (X1 - X0) / n
    for i in range(n):
        x0 = X0 + i * seg; yy = -1.5 if i % 2 else 1.5
        B.box(cloth, x0 + 0.6, yy - 0.5, 4, x0 + seg - 0.6, yy + 0.5, 48)
        B.box(fr, x0, yy - 0.8, 0, x0 + 1, yy + 0.8, 50)
    B.box(fr, X1 - 1, -0.8, 0, X1, 0.8, 50)

def exam_bed():                                          # 진료 침대 — 다리 · 흰 깔개 · 베개
    legs(steel(), X0 + 2, Y0 + 4, X1 - 2, Y1 - 4, 18, 1.4)
    B.box(mat('ExamPad', 0x6ab08a), X0, Y0 + 2, 18, X1, Y1 - 2, 22, bevel=0.8)
    B.box(white(), X0 + 0.5, Y0 + 2.5, 22, X1 - 0.5, Y1 - 2.5, 22.6)
    B.box(mat('ExamPillow', 0xf2f2ea, 'white'), X1 - 14, Y0 + 4, 22.6, X1 - 3, Y1 - 4, 26, bevel=1.2)

def med_cabinet():                                       # 약장 — 유리문 · 약병
    fr = mat('MedFrame', 0xe8eee8, 'white')
    B.box(fr, X0, Y0 + 6, 0, X1, Y1, 21); B.box(fr, X0, Y0 + 6, 56, X1, Y1, 58); B.box(fr, X0, Y1 - 1.4, 21, X1, Y1, 56)
    for x in (X0, X1 - 1.4): B.box(fr, x, Y0 + 6, 21, x + 1.4, Y1, 56)
    B.box(mat('MedIn', 0xc8d8d0), X0 + 1.4, Y1 - 3, 22, X1 - 1.4, Y1 - 1.4, 56)
    for k in range(3):
        z = 23 + k * 11
        B.box(fr, X0 + 1.4, Y0 + 6, z, X1 - 1.4, Y1 - 1.4, z + 0.8)
        x = X0 + 2.4
        while x < X1 - 3:
            m = rgood(); B.cyl(m, x + 1, Y0 + 8.5, 1.1, z + 0.8, z + R.uniform(4, 7), 8); x += 2.8
    for x in (X0 + 2, (X0 + X1) / 2 + 1):
        B.box(mat('MedDoor', 0xd8dcd8), x, Y0 + 5.6, 3, x + (X1 - X0) / 2 - 3, Y0 + 6, 20)
    B.box(mat('MedCross', 0x3a9a72), -2, Y0 + 5.4, 50, 2, Y0 + 5.8, 56)

def scale():                                             # 저울 — 바닥판 · 기둥 · 눈금판
    B.box(mat('ScaleBase', 0x5a646c, 'metal'), -9, -9, 0, 9, 9, 3, bevel=0.4)
    B.box(steel(), -1, 6, 3, 1, 8, 34)
    B.box(white(), -5, 5, 30, 5, 8, 38, bevel=0.6)
    B.box(mat('Dial', 0xc83a3a), -0.4, 4.8, 33, 0.4, 5.0, 37)

def water_cooler():                                      # 정수기 — 몸통 · 물통
    B.box(white(), -8, -7, 0, 8, 7, 32, bevel=0.6)
    B.cyl(mat('WaterBottle', 0x7ab8e0, 'glass'), 0, 0, 6, 32, 45, 12)
    for x, col in ((-3, 0x3a7ad0), (3, 0xd04a3a)): B.box(mat('Tap%x' % col, col), x - 1, -7.6, 20, x + 1, -7, 23)
    B.box(mat('Tray', 0x8a9aa4), -6, -8.4, 12, 6, -6, 13)

# ── 위판장 ──
def crate_row():                                         # 고기 상자 줄 — 얼음 깐 파란 상자에 생선
    x = X0 + 0.5
    while x < X1 - 10:
        w = 15
        B.box(mat('Crate', 0x3a7ad0), x, Y0 + 2, 0, x + w, Y1 - 2, 7, bevel=0.3)
        B.box(mat('Ice', 0xe8f4fa, 'white'), x + 1, Y0 + 3, 4, x + w - 1, Y1 - 3, 6.6)
        for k in range(3):
            cy = Y0 + 6 + k * (D - 12) / 2.5
            B.blob(mat('CrateFish%d' % (k % 2), [0x9aa8b4, 0xd04a3a][k % 2]), (x + w / 2, cy, 7.4), 2.2, 1, squash=0.45)
        x += w + 1.2

def podium():                                            # 경매대 — 낮은 단 + 뒤쪽 경매 탁자
    B.box(mat('Stage', 0x7a6a58), X0, Y0, 0, X1, Y1, 3, bevel=0.3)
    B.box(wood(), X0 + 4, Y1 - 12, 3, X1 - 4, Y1 - 3, 32, bevel=0.4)
    B.box(mat('PodFront', ACCENT), X0 + 4, Y1 - 12.4, 10, X1 - 4, Y1 - 12, 28)
    B.box(mat('Bell', 0xd9a832, 'gold'), X1 - 12, Y1 - 9, 32, X1 - 8, Y1 - 5, 35)

def ice_pile():                                          # 얼음 더미
    m = mat('IcePile', 0xe2f0f8, 'white')
    for i in range(18):
        B.blob(m, (R.uniform(X0 + 5, X1 - 5), R.uniform(Y0 + 5, Y1 - 5), R.uniform(2, 8)), R.uniform(3.4, 5.4), 1, squash=0.7)
    B.box(mat('IceWet', 0xa8c4d4), X0, Y0 + 1, 0, X1, Y1 - 1, 0.5)

def hand_cart():                                         # 손수레 — 바닥판 · 손잡이 · 바퀴 · 상자
    B.box(metal(), -9, -10, 4, 9, 10, 5.4)
    B.tube(metal(), (-8, 10, 5), (-8, 11, 30), 0.6, 6); B.tube(metal(), (8, 10, 5), (8, 11, 30), 0.6, 6)
    B.tube(metal(), (-8, 11, 30), (8, 11, 30), 0.6, 6)
    for x in (-8, 8):
        for y in (-8, 8): B.cyl(mat('Wheel', 0x2a2a2e), x, y, 2.2, 0, 4, 8)
    B.box(mat('Crate', 0x3a7ad0), -7, -8, 5.4, 7, 6, 12, bevel=0.3)

# ── 집 · 공방 · 민박 ──
def wardrobe():                                          # 옷장 · 자개장(정옥선)
    najeon = a.var == 'najeon'
    body = mat('Najeon', 0x1e1a1c) if najeon else wood()
    h = 56 if najeon else 60
    B.box(body, X0, Y0 + 6, 0, X1, Y1, h, bevel=0.4)
    B.box(dark() if not najeon else mat('NajeonTrim', 0x3a2a22), X0 - 0.4, Y0 + 5.6, h - 2, X1 + 0.4, Y1 + 0.4, h + 1)
    n = max(2, round((X1 - X0) / 15))
    for i in range(n):
        x0 = X0 + 1 + i * (X1 - X0 - 2) / n; x1 = x0 + (X1 - X0 - 2) / n - 1
        B.box(mat('WDoor', 0x9a6a36) if not najeon else mat('NajeonDoor', 0x2a2426), x0, Y0 + 5.7, 4, x1, Y0 + 6, h - 4)
        B.box(mat('Brass', 0xd9a832, 'gold'), x1 - 1.4, Y0 + 5.3, h * 0.45, x1 - 0.6, Y0 + 5.8, h * 0.55)
        if najeon:                                         # 자개 — 학 · 꽃 자리에 빛나는 점
            for _ in range(7):
                px, pz = R.uniform(x0 + 2, x1 - 2), R.uniform(10, h - 10)
                B.box(mat('Pearl%d' % R.randrange(3), [0xe8f0f8, 0xd8e8e0, 0xf0e0f0][R.randrange(3)], 'white'), px, Y0 + 5.5, pz, px + 1, Y0 + 5.7, pz + 1)
    B.box(dark(), X0, Y0 + 6, 0, X1, Y1, 2.4)

def tv():                                                # 텔레비전 — 낮은 장식장 · 납작한 화면
    B.box(dark(), X0 + 2, Y0 + 4, 0, X1 - 2, Y1 - 2, 14, bevel=0.4)
    for x in (X0 + 4, (X0 + X1) / 2 + 1): B.box(wood(), x, Y0 + 3.8, 3, x + (X1 - X0) / 2 - 6, Y0 + 4.1, 11)
    sw = min(X1 - X0 - 8, 40)
    B.box(mat('TVFrame', 0x1a1a1e), -sw / 2, Y1 - 6, 14, sw / 2, Y1 - 4, 38)
    B.box(mat('TVScreen', 0x2a3a52, 'glass'), -sw / 2 + 1, Y1 - 6.2, 15.5, sw / 2 - 1, Y1 - 6, 37)
    B.box(mat('TVFrame', 0x1a1a1e), -3, Y1 - 6, 14, 3, Y1 - 3, 15)

def sink():                                              # 부엌 — 개수대 · 조리대(폭대로)
    cab = mat('Cabinet', 0xd9cdb4); top = mat('Counter', 0x9aa0a6)
    B.box(cab, X0, Y0 + 7, 0, X1, Y1, 27); B.box(top, X0 - 0.5, Y0 + 6, 27, X1 + 0.5, Y1, 29)
    B.box(mat('Basin', 0x6f7880), X0 + 3, Y0 + 9, 26, X0 + 21, Y1 - 4, 29.2)
    B.tube(steel(), (X0 + 12, Y1 - 2, 29), (X0 + 12, Y1 - 2, 36), 0.8, 6); B.tube(steel(), (X0 + 12, Y1 - 2, 36), (X0 + 12, Y1 - 7, 35), 0.7, 6)
    x = X0 + 1
    while x < X1 - 10:
        B.box(mat('CabDoor', 0xcbbd9f), x, Y0 + 6.7, 3, x + 13, Y0 + 7, 24); x += 14
    if X1 - X0 > 50:                                       # 넓으면 가스레인지도
        B.box(mat('Hob', 0x2a2c30), X1 - 24, Y0 + 9, 29, X1 - 4, Y1 - 3, 30)
        for cx in (X1 - 19, X1 - 9): B.cyl(mat('Burner', 0x5a5d63), cx, (Y0 + Y1) / 2 + 3, 3.4, 30, 30.8, 10)

def fridge():
    body = mat('Fridge', 0xeef0ee, 'white'); seam = mat('FridgeSeam', 0xa9aeb2)
    B.box(body, -11, -10, 0, 11, 10, 57, bevel=0.6); B.box(seam, -11.2, -10.3, 38, 11.2, -9.9, 38.8)
    for z0, z1 in ((42, 52), (14, 32)): B.box(steel(), 7.5, -10.8, z0, 8.7, -10.2, z1)

def low_table():                                         # 밥상 · 거실 탁자(앉은뱅이)
    legs(dark(), X0 + 3, Y0 + 5, X1 - 3, Y1 - 5, 10, 1.8)
    B.box(mat('LowTop', 0x8a5a2e, 'wood'), X0 + 1, Y0 + 3, 10, X1 - 1, Y1 - 3, 12.5, bevel=0.6)
    for i in range(3):
        B.cyl(mat('Bowl%d' % i, [0xf2efe6, 0xc85a3a, 0x8ac06a][i]), -8 + i * 8, 0, 2.2, 12.5, 14.2, 10)

def cushion():                                           # 방석 — 칸마다 하나
    n = max(1, round(W / 32))
    for i in range(n):
        cx = X0 + (i + 0.5) * (X1 - X0) / n
        B.box(mat('Cushion', 0xb04a4a), cx - 9, -9, 0, cx + 9, 9, 2.6, bevel=1.0)
        B.box(mat('CushionTie', 0xe8c84a), cx - 1, -1, 2.6, cx + 1, 1, 3.0)

def futon():                                             # 개어 쌓은 이불
    cols = [0xd8a8b8, 0x7aa0c8, 0xe8d8a8, 0x8ac0a0]
    for i in range(4):
        B.box(mat('Futon%d' % i, cols[i], 'white' if i == 2 else None), X0 + 2 + i * 0.4, Y0 + 4, i * 5, X1 - 2 - i * 0.4, Y1 - 3, i * 5 + 4.6, bevel=1.4)

def futon_open():                                        # 펴 둔 이불 · 베개
    B.box(mat('Yo', 0xe8e0d0, 'white'), X0 + 2, Y0 + 2, 0, X1 - 2, Y1 - 2, 2.4, bevel=0.8)
    B.box(mat('Quilt', 0x7aa0c8), X0 + 2.4, Y0 + 2.4, 2.4, X1 - 2.4, Y1 - 16, 4.4, bevel=1.4)
    B.box(mat('Pillow', 0xf2e2c8), -8, Y1 - 12, 2.4, 8, Y1 - 4, 6, bevel=1.4)

def bed():                                               # 침대 1.4 × 2.0m — 머리맡 = 북쪽
    fr = wood(); mt = mat('Mattress', 0xefe6d6, 'white'); quilt = mat('Quilt', 0x3a6ea5); pillow = mat('Pillow', 0xf2e2c8)
    B.box(fr, -23, -31, 0, 23, 31, 9); B.box(fr, -23, 28, 0, 23, 31, 24, bevel=0.4)
    B.box(mt, -21.5, -29.5, 9, 21.5, 28, 14)
    B.box(quilt, -22.2, -30.2, 13.2, 22.2, 14, 16.4, bevel=1.2)
    for sx in (-10.5, 10.5): B.box(pillow, sx - 8.5, 17, 14, sx + 8.5, 26.5, 18.5, bevel=1.4)

def desk():                                              # 책상 · 모니터 · 키보드
    legs(dark(), X0 + 2, Y0 + 4, X1 - 2, Y1 - 2, 22, 1.8)
    B.box(wood(), X0 + 1, Y0 + 3, 22, X1 - 1, Y1 - 1, 24.4, bevel=0.4)
    B.box(mat('Monitor', 0x2a2e34), -9, Y1 - 6, 24.4, 9, Y1 - 4, 37)
    B.box(mat('MonScreen', 0x6ab0d0, 'glass'), -8, Y1 - 6.2, 25.5, 8, Y1 - 6, 36)
    B.box(mat('Keyboard', 0x3a3e44), -7, Y0 + 6, 24.4, 7, Y0 + 10, 25.2)
    B.box(dark(), X1 - 12, Y0 + 4, 0, X1 - 2, Y1 - 2, 20)                     # 서랍

def sofa():                                              # 소파(폭대로) — 등받이 = 북쪽
    cloth = mat('Sofa', 0x6a5a48); cush = mat('SofaCushion', 0x8a765e)
    B.box(cloth, X0, -12, 2, X1, 12, 11, bevel=0.8); B.box(cloth, X0, 5, 2, X1, 12, 28, bevel=1.2)
    for sx in (X0, X1 - 5): B.box(cloth, sx, -12, 2, sx + 5, 12, 18, bevel=1.0)
    n = max(2, round((X1 - X0 - 10) / 21))
    for i in range(n):
        x0 = X0 + 5 + i * (X1 - X0 - 10) / n
        B.box(cush, x0 + 0.4, -11, 11, x0 + (X1 - X0 - 10) / n - 0.4, 5, 15, bevel=1.0)
    legs(dark(), X0 + 1, -11, X1 - 1, 11, 2.2, 1.6)

def rug():
    B.box(mat('Rug', 0x8a3a3a), X0, Y0, 0, X1, Y1, 0.9)
    B.box(mat('RugIn', 0xb05a4a), X0 + 4, Y0 + 4, 0.9, X1 - 4, Y1 - 4, 1.0)
    B.box(mat('RugBorder', 0xe8d8a8), X0 + 6, Y0 + 6, 1.0, X1 - 6, Y1 - 6, 1.05)
    B.box(mat('RugIn2', 0xb05a4a), X0 + 8, Y0 + 8, 1.05, X1 - 8, Y1 - 8, 1.1)

def suitcase():                                          # 여행 가방 — 세워 둔 하드 케이스
    B.box(mat('Case', 0x3a8a8a), -8, -4, 1.4, 8, 4, 24, bevel=1.4)
    for x in (-3, 3): B.box(mat('CaseRib', 0x2a6a6a), x - 0.5, -4.4, 3, x + 0.5, -4, 22)
    B.tube(metal(), (-3, 2, 24), (-3, 2, 30), 0.5, 5); B.tube(metal(), (3, 2, 24), (3, 2, 30), 0.5, 5); B.tube(metal(), (-3, 2, 30), (3, 2, 30), 0.5, 5)
    for x in (-6, 6): B.cyl(mat('Wheel', 0x2a2a2e), x, 2, 1.2, 0, 1.6, 6)

def bamboo():                                            # 기대 세운 대나무 묶음
    x = X0 + 3
    while x < X1 - 2:
        top = (x + R.uniform(-2, 2), Y1 - 1.4, R.uniform(78, 92))
        B.tube(mat('Bamboo%d' % R.randrange(2), [0xb8b060, 0x9aa04a][R.randrange(2)]), (x, Y1 - 8, 0), top, R.uniform(0.9, 1.3), 6)
        x += R.uniform(2.2, 3.2)
    B.box(mat('Rope', 0xc8a870), X0 + 2, Y1 - 6, 24, X1 - 2, Y1 - 4, 26)

def tool_wall():                                         # 연장 벽 — 타공판 · 망치 · 톱 · 대패 · 끌
    B.box(mat('Pegboard', 0xc8b088, 'cut'), X0, Y1 - 2, 14, X1, Y1, 58)
    B.box(dark(), X0, Y1 - 8, 0, X1, Y1, 14)                               # 아래 서랍장
    for x in range(int(X0) + 4, int(X1) - 4, 7):
        kind = R.randrange(4); z = R.uniform(32, 46)
        if kind == 0: B.box(dark(), x, Y1 - 3, z - 10, x + 1, Y1 - 2.4, z); B.box(metal(), x - 2, Y1 - 3.4, z, x + 3, Y1 - 2.4, z + 2.4)
        elif kind == 1: B.box(steel(), x - 1, Y1 - 2.6, z - 12, x + 3, Y1 - 2.3, z); B.box(dark(), x - 1, Y1 - 3, z, x + 3, Y1 - 2.3, z + 4)
        elif kind == 2: B.box(wood(), x - 2, Y1 - 4, z - 2, x + 3, Y1 - 2.4, z + 2)
        else: B.tube(steel(), (x, Y1 - 3, z - 8), (x, Y1 - 3, z + 2), 0.4, 5)
    B.box(mat('Rope', 0xc8a870), X0 + 3, Y1 - 3, 50, X0 + 9, Y1 - 2, 56)

def workbench():                                         # 작업대 — 두꺼운 판 · 바이스 · 대나무 토막 · 대팻밥
    legs(dark(), X0 + 2, Y0 + 3, X1 - 2, Y1 - 3, 24, 2.4)
    B.box(wood(), X0, Y0 + 1, 24, X1, Y1 - 1, 28, bevel=0.4)
    B.box(dark(), X0 + 2, Y0 + 3, 6, X1 - 2, Y1 - 3, 7.4)
    B.box(metal(), X1 - 12, Y0 - 0.5, 22, X1 - 4, Y0 + 4, 31)
    for k in range(3): B.tube(mat('Bamboo0', 0xb8b060), (X0 + 10 + k * 8, Y0 + 6, 29), (X0 + 26 + k * 8, Y0 + 9, 29.5), 0.9, 6)
    for k in range(6): B.blob(mat('Shaving', 0xe0c890, 'cut'), (R.uniform(X0 + 4, X1 - 4), R.uniform(Y0 + 3, Y1 - 3), 28.6), 1.0, 1, squash=0.4)

def pen():                                               # 366 동물병원 보호 칸 — 깔개 · 물그릇 · 낮은 철망 울타리(앞은 더 낮다)
    B.box(mat('PenFloor', 0xc8b898, 'cut'), X0, Y0, 0, X1, Y1, 0.6)
    B.box(mat('PenMat', 0xd86a8a), X0 + 6, Y0 + 8, 0.6, X1 - 6, Y1 - 10, 1.8, bevel=0.6)
    B.cyl(steel(), X1 - 9, Y0 + 7, 3.2, 0.6, 3, 12)
    B.cyl(mat('PenWater', 0x7ab8e0, 'glass'), X1 - 9, Y0 + 7, 2.4, 2.6, 2.9, 12)
    rail = mat('PenRail', 0x8a949c, 'metal'); bar = mat('PenBar', 0xb4bac2, 'metal')
    def fence(x0, y0, x1, y1, h):
        n = max(2, int(math.hypot(x1 - x0, y1 - y0) / 4))
        for i in range(n + 1):
            t = i / n; x = x0 + (x1 - x0) * t; y = y0 + (y1 - y0) * t
            B.box(bar, x - 0.4, y - 0.4, 0, x + 0.4, y + 0.4, h)
        B.box(rail, min(x0, x1) - 0.6, min(y0, y1) - 0.6, h - 1, max(x0, x1) + 0.6, max(y0, y1) + 0.6, h)
        B.box(rail, min(x0, x1) - 0.6, min(y0, y1) - 0.6, 1, max(x0, x1) + 0.6, max(y0, y1) + 0.6, 2)
    fence(X0, Y1, X1, Y1, 22)          # 뒤(북)
    fence(X0, Y0, X0, Y1, 18)          # 왼쪽
    fence(X1, Y0, X1, Y1, 18)          # 오른쪽
    fence(X0, Y0, X1, Y0, 10)          # 앞(남) — 낮게(안의 아이가 보이게)

# ── 370차 식당 갈래 ──
def _yeontan(cx, cy, z):                                 # 가운데 연탄 화덕 — 쇠 테 · 붉은 연탄 · 석쇠
    B.cyl(metal(), cx, cy, 7.4, z - 0.6, z + 0.4, 16)
    B.cyl(mat('Coal', 0x3a2a26), cx, cy, 6.2, z - 0.2, z + 0.6, 16)
    for (dx, dy) in ((0, 0), (-3, -2), (3, -2), (-3, 2), (3, 2), (0, -4), (0, 4)):
        B.cyl(mat('Ember', 0xe8602a, 'white'), cx + dx, cy + dy, 0.9, z + 0.6, z + 0.9, 6)
    for i in range(-3, 4):                               # 석쇠 살
        B.box(mat('Grate', 0x8a9098, 'metal'), cx - 6.4, cy + i * 1.8 - 0.25, z + 1.0, cx + 6.4, cy + i * 1.8 + 0.25, z + 1.4)

def _duct(cx, cy, z):                                    # 배기 덕트 — 천장에서 내려온 은색 관 · 깔때기
    st = mat('Duct', 0xc8ccd2, 'metal')
    B.cyl(st, cx, cy, 2.6, z + 18, z + 44, 12)
    B.cyl(st, cx, cy, 8.5, z + 14, z + 18, 16, r1=3.0)

def grill_table():                                       # 고깃집 스테인리스 원탁(2 × 2칸) — 한 다리 · 가운데 연탄 · 배기 덕트
    st = steel()
    B.cyl(metal(), 0, 0, 3.0, 0, 21, 10); B.cyl(metal(), 0, 0, 9, 0, 1.2, 14)
    B.cyl(st, 0, 0, 24, 21, 23, 28)
    B.cyl(mat('Rim', 0x8a9098, 'metal'), 0, 0, 24.4, 22.4, 23.2, 28)
    _yeontan(0, 0, 23)
    for a_ in (30, 150, 270):                            # 쌈 접시 · 반찬
        x, y = 16 * math.cos(math.radians(a_)), 16 * math.sin(math.radians(a_))
        B.cyl(white(), x, y, 3.2, 23, 23.8, 10)
        B.blob(mat('Side%d' % a_, [0x5ab04a, 0xc8502a, 0xe8c070][a_ // 120 % 3], 'leaf'), (x, y, 24.4), 1.6, 1, squash=0.5)
    _duct(0, 0, 23)

def drum_table():                                        # 노포 드럼통 탁자 — 기름 드럼 몸통 · 둥근 상판 · 연탄
    drum = mat('Drum', 0x2f5a7a, 'metal')
    B.cyl(drum, 0, 0, 13, 0, 21, 16)
    for z in (5, 14): B.cyl(mat('DrumRib', 0x24485f), 0, 0, 13.4, z, z + 1.2, 16)
    B.cyl(mat('DrumTop', 0x9aa0a8, 'metal'), 0, 0, 22, 21, 23, 24)
    _yeontan(0, 0, 23)
    for a_ in (60, 200):
        x, y = 15 * math.cos(math.radians(a_)), 15 * math.sin(math.radians(a_))
        B.cyl(white(), x, y, 3.0, 23, 23.8, 10)
    B.cyl(mat('Soju', 0x3a9a5a, 'glass'), 12, -12, 1.4, 23, 30, 8)

def stool():                                             # 둥근 스툴 — 쇠 다리 넷 · 둥근 방석
    legs(metal(), -5, -5, 5, 5, 13, 1.1)
    B.cyl(mat('StoolSeat', 0xb03a2a), 0, 0, 7.2, 13, 15, 14)

def plastic_table():                                     # 포장마차 플라스틱 원탁(1칸) — 주황 상판 · 굵은 다리
    pl = mat('PlasticTop', 0xe07a2a)
    legs(mat('PlasticLeg', 0xd06a22), -9, -9, 9, 9, 20, 2.2)
    B.cyl(pl, 0, 0, 14.5, 20, 22, 20)
    B.cyl(mat('Pot', 0x9aa0a8, 'metal'), 0, 0, 5, 22, 26, 14)
    B.cyl(mat('Broth', 0xc8702a), 0, 0, 4.4, 25.6, 26.2, 14)
    B.cyl(mat('SojuB', 0x3a9a5a, 'glass'), 9, -7, 1.3, 22, 28.5, 8)

def plastic_stool():                                     # 빨간 플라스틱 의자 — 낮은 등받이(북쪽)
    red = mat('PlasticRed', 0xc8302a)
    legs(red, -6.5, -6.5, 6.5, 6.5, 12, 1.6)
    B.box(red, -7, -7, 12, 7, 7, 13.6, bevel=0.4)
    B.box(red, -7, 5.2, 13.6, 7, 6.8, 22, bevel=0.4)

def rotary_table():                                      # 중식 6인 회전 원탁(3 × 3칸) — 빨간 천 · 유리 돌림판 · 요리
    B.cyl(dark(), 0, 0, 4, 0, 22, 10)
    B.cyl(mat('Cloth', 0xb02a3a), 0, 0, 40, 22, 24, 32)
    B.cyl(mat('ClothHem', 0x8a1f2c), 0, 0, 40.5, 19, 22, 32)
    B.cyl(glass(), 0, 0, 20, 24, 25, 28)
    for i, c in enumerate((0x3a2a20, 0xd8a040, 0xc8502a)):
        ang = math.radians(i * 120 + 20)
        B.cyl(white(), 12 * math.cos(ang), 12 * math.sin(ang), 4.5, 25, 26, 14)
        B.blob(mat('Dish%d' % i, c), (12 * math.cos(ang), 12 * math.sin(ang), 26.6), 3, 1, squash=0.45)

MODELS = {k: v for k, v in globals().items() if callable(v) and k in {
    'wall_shelf', 'cooler', 'gondola', 'counter', 'back_shelf', 'stock_boxes', 'table', 'chair', 'fish_tank', 'plant', 'barrel',
    'book_shelf', 'rod_rack', 'lure_wall', 'bait_fridge', 'display_table', 'ice_chest', 'drying_rack', 'reception', 'partition',
    'bench', 'exam_bed', 'med_cabinet', 'scale', 'water_cooler', 'crate_row', 'podium', 'ice_pile', 'hand_cart', 'wardrobe', 'tv',
    'sink', 'fridge', 'low_table', 'cushion', 'futon', 'futon_open', 'bed', 'desk', 'sofa', 'rug', 'suitcase', 'bamboo',
    'tool_wall', 'workbench', 'oil_press', 'pen',
    'grill_table', 'drum_table', 'stool', 'plastic_table', 'plastic_stool', 'rotary_table'}}

def bench():                                             # 대기 의자 — 이어 붙은 좌석 · 등받이(북쪽)
    fr = metal(); seat = mat('BenchSeat', 0x4a8a72)
    for x in (X0 + 2, X1 - 3.4): B.box(fr, x, -7, 0, x + 1.4, 6, 13)
    B.box(fr, X0 + 2, -1, 4, X1 - 2, 1, 5)
    n = max(1, round((X1 - X0) / 16))
    for i in range(n):
        x0 = X0 + 1 + i * (X1 - X0 - 2) / n; x1 = x0 + (X1 - X0 - 2) / n - 1
        B.box(seat, x0, -8, 13, x1, 6, 15.4, bevel=0.6)
        B.box(seat, x0, 5, 15.4, x1, 7, 28, bevel=0.6)
MODELS['bench'] = bench

MODELS[a.art]()
for ob in B.build(sc): ob.rotation_euler = (0, 0, math.radians(a.yaw))
C.finish(sc, a.out, a.name, list(M.values()), ss=4)
