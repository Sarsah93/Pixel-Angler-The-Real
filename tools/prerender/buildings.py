"""PIXEL_GRID 6(2026-12-04) — 설계 지도 건물의 껍데기(벽 · 위층 창 · 지붕)를 3D로 세운다. 스타일 8(사용자 답).

실행(bpy 모듈 파이썬): python buildings.py --out <폴더> --style fishing --w 3 --d 2 --floors 1 --var 0 [--name 이름]
놓는 점(원점) = 발자국 남서쪽 모서리(땅). x = 동쪽 · y = 북쪽 · 앞면(가게 문) = 남쪽(y = 0). 1 단위 = 화면 1px.
벽 높이는 옛 그림의 벽 높이(화면 px)를 그대로 낸다(세로 1px = 1/0.94 단위 — 빗각 카메라). 그림 틀 · 깊이 · 가림이 그대로다.
문 · 1층 창 · 차양 · 간판 · 셔터는 부품이라 여기 없다 — 게임이 가게 칸 문 자리에 찍는다.

스타일(`--style`)
  fishing  어촌 슬래브 + 칼라강판 덧지붕        brick    붉은 벽돌 양옥(맞배 · 베란다 새시 · 바깥 철계단)
  villa    다세대 빌라(타일 · 발코니 새시 줄)       pension  펜션 · 민박(흰 벽 · 나무 테 · 높은 맞배)
  shophouse 상가주택(1층 가게 띠 · 위층 타일 · 옥상) raw      횟집 건물(1층 수조 줄 · 2층 큰 창)
  motel    모텔 · 숙박(타일 · 세로 간판 기둥 · 주차 가림막) warehouse 창고 · 공판장(골함석 벽 · 지붕)
변형 `--var` 0 ~ 7 = 벽 · 지붕 색 조합(스타일마다 표).
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True); ap.add_argument('--style', default='fishing')
ap.add_argument('--w', type=int, required=True); ap.add_argument('--d', type=int, required=True)
ap.add_argument('--floors', type=int, default=1); ap.add_argument('--var', type=int, default=0); ap.add_argument('--name', default=None)
ap.add_argument('--units', default='', help='1층 가게 칸 "dx,w,door,kind;…"(design.json units) — 비면 1층 민벽')
# 386 — 칸 크기(px). 설계 지도는 64 · 홈타운(레거시 맵)은 20 — 발자국을 그 맵의 '#' 칸에 딱 맞춰 굽는다
ap.add_argument('--tile', type=int, default=64)
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sc = C.reset(); R = random.Random(a.var * 7919 + a.w * 131 + a.d * 17 + a.floors * 3 + len(a.style)); B = C.MeshBuilder(5)
M = {}
def mat(name, hex_, ramp, double=False):
    if name not in M: M[name] = C.Mat(name, hex_, ramp, double)
    return M[name]

T = a.tile; K = 1 / 0.94
FLOOR1, FLOORN = 34 * 2, 22 * 2
W, D = a.w * T, a.d * T
H = (FLOOR1 + (a.floors - 1) * FLOORN) * K
st, v = a.style, a.var % 8
zf = lambda f: (FLOOR1 + (f - 1) * FLOORN) * K           # f층 바닥 높이(f ≥ 1 = 2층부터)
UNITS = [(int(q[0]), int(q[1]), int(q[2]), q[3]) for q in (u.split(',') for u in a.units.split(';') if u)]

# ── 색 표 ──
CEMENT = [('Cement', 0xe9e4da, 'white'), ('CementTan', 0xd9bfa0, 'walltan'), ('CementCream', 0xf2ead8, 'wallcream'), ('CementBlue', 0xdfe6ea, 'wallblue')]
STEEL = [('SteelBlue', 0x4f7fc0, 'roofbl'), ('SteelOrange', 0xd9793f, 'roofo'), ('SteelGreen', 0x4f9a7a, 'roofg'), ('SteelRed', 0xb5563a, 'roofr')]
TILE = [('TileWhite', 0xf2efe6, 'white'), ('TileBeige', 0xe9dfc8, 'wall'), ('TilePeach', 0xe8d2b4, 'wallpeach'), ('TileGray', 0xdfe6ea, 'wallblue')]
FLAT = [('FlatGreen', 0x5f9a6b, 'flatg'), ('FlatGray', 0x8f959c, 'flatgr'), ('FlatBlue', 0x6f8fa8, 'flatb')]
frame = mat('WinFrame', 0x3a3a48, 'metal'); glass = mat('Glass', 0x5d8fb2, 'glass'); trim = mat('Trim', 0x8e8c86, 'stone')
white = lambda: mat('White', 0xf2efe6, 'white')
def dark(m, f=0.78, tag='D'):
    """그 재질보다 한 단 어두운 결 재질(골 · 줄눈 · 벽돌 줄) — 깨끗한 면 출력(render)은 같은 재질 안 명암을 한 색으로 묶으므로 램프를 따로 둔다"""
    h = m.hex; c = tuple(max(0, min(255, round(((h >> sh) & 255) * f))) for sh in (16, 8, 0))
    hx = (c[0] << 16) | (c[1] << 8) | c[2]
    return mat(m.name + tag, hx, 'x_%06x' % hx)
WIN = []                               # 밤 창 불 — 앞면 유리 판(x, z, 폭, 높이 · 3D 단위). 굽기가 화면 칸으로 옮긴다

def body(wm, top=H):
    B.box(wm, 0, 0, 0, W, D, top, 1.0)
    B.box(trim, -0.5, -0.6, 0, W + 0.5, D, 3 * K, 0.8)

def bands(wm, f0=1):
    for f in range(f0, a.floors):
        B.box(dark(wm, 0.84), -0.6, -1.0, zf(f) - 1.6, W + 0.6, D, zf(f), 1.0)

def window(x0, z0, ww, hh, sill=True, bars=False, fr=None):
    fr = fr or frame
    B.box(fr, x0 - 1, -0.9, z0 - 1, x0 + ww + 1, 0, z0 + hh + 1, 0.9)
    glass_pane(x0, z0, ww, hh, R.choice((0, 1, 1, 2, 3)))
    if sill: B.box(white(), x0 - 1.5, -2.4, z0 - 2.2, x0 + ww + 1.5, 0, z0 - 1, 1.0)
    if bars:
        for bx in range(int(x0) + 2, int(x0 + ww), 3): B.box(mat('Bars', 0x5a5f68, 'metal'), bx, -2.2, z0, bx + 0.8, -1.8, z0 + hh, 1.0)

def window_row(f, ww=16, hh=18, gap=30, **kw):
    n = max(1, int((W - 12) // gap)); step = (W - 12) / n
    for i in range(n): window(6 + i * step + (step - ww) / 2, zf(f) + 12 * K, ww, hh * K, **kw)

def ribs_wall(wm, top, every=5):
    for x in range(2, int(W) - 1, every): B.box(dark(wm, 0.8), x, -0.8, 0, x + 1.6, 0, top, 1.0)

def gable(rm, z0, rh, o=4, rib=6, tilt=(1.08, 0.78), ends=None):
    yM = D / 2
    for (y0, t) in ((-o, tilt[0]), (D + o, tilt[1])):
        B.quad(rm, [(-o, y0, z0), (W + o, y0, z0), (W + o, yM, z0 + rh), (-o, yM, z0 + rh)], t)
        if rib:
            for x in range(-o + 3, int(W + o) - 2, rib):                                 # 골 — 2px 어두운 줄(1px 결로 남게 대비를 크게)
                dy = 0.6 if y0 < 0 else -0.6
                B.quad(dark(rm, 0.74), [(x, y0 + dy, z0 + 0.8), (x + 2, y0 + dy, z0 + 0.8), (x + 2, yM, z0 + rh + 0.9), (x, yM, z0 + rh + 0.9)], t)
    B.box(mat('Ridge', 0xdfe2e4, 'white'), -o, yM - 1.6, z0 + rh - 0.4, W + o, yM + 1.6, z0 + rh + 1.6, 1.0)
    for x in (0, W): B.quad(ends or rm, [(x, 0, z0), (x, D, z0), (x, yM, z0 + rh)], 0.9)
    B.box(mat('Fascia', 0x3a3a48, 'metal'), -o, -o - 0.8, z0 - 2.2, W + o, -o, z0, 1.0)              # 처마 끝 그늘 띠

def flat_roof(rm, rim, things=()):
    B.box(rm, 2, 2, H, W - 2, D - 2, H + 0.8, 1.0)
    for _ in range(3 + int(W * D / 9000)):                                                  # 덧칠한 방수 자국 · 배수 줄
        px, py = R.uniform(6, W - 30), R.uniform(6, D - 24); pw, ph = R.uniform(14, 40), R.uniform(10, 24)
        B.box(rm, px, py, H + 0.8, min(W - 4, px + pw), min(D - 4, py + ph), H + 1.0, R.choice((0.84, 1.14)))
    B.box(mat('Drain', 0x5a5f68, 'metal'), 4, 4, H + 0.8, W - 4, 5.5, H + 1.1, 1.0)
    for (x0, y0, x1, y1) in ((0, 0, W, 3), (0, D - 3, W, D), (0, 0, 3, D), (W - 3, 0, W, D)):
        B.box(rim, x0, y0, H, x1, y1, H + 4, 1.0)
    for th in things:
        if th == 'tank':
            tx = 10 + R.random() * max(1, W - 40); ty = 10 + R.random() * max(1, D - 34)
            for dy in (0, 16): B.box(mat('TankStand', 0x5a5f68, 'metal'), tx, ty + dy, H, tx + 18, ty + dy + 2, H + 4)
            B.tube(mat('Tank', 0xe6b93a, 'gold'), (tx - 1, ty + 9, H + 11), (tx + 19, ty + 9, H + 11), 8.5, 12)
        elif th == 'ac' and W > 70:
            ax0 = W - 24
            B.box(mat('AC', 0xe9eaec, 'white'), ax0, 8, H, ax0 + 16, 18, H + 11, 1.0, bevel=0.3)
            B.box(mat('ACFan', 0x7f8792, 'metal'), ax0 + 3, 7.7, H + 2, ax0 + 13, 8, H + 9)
        elif th == 'laundry':
            lx0, lx1, ly = 8, min(W - 8, 60), D - 14
            for lx in (lx0, lx1): B.tube(mat('Pole', 0x8a8f98, 'stone'), (lx, ly, H), (lx, ly, H + 20), 0.8, 6)
            cols = [('ClothR', 0xd9553f, 'flagred'), ('ClothB', 0x3f77c8, 'flagblue'), ('ClothW', 0xf2efe6, 'white'), ('ClothY', 0xe6b83a, 'flagyel')]
            x = lx0 + 3
            while x < lx1 - 8:
                cw = R.choice((6, 8, 10)); B.quad(mat(*cols[R.randrange(4)], True), [(x, ly, H + 19), (x + cw, ly, H + 19), (x + cw, ly, H + 8), (x, ly, H + 9)], 1.0); x += cw + 3
        elif th == 'jars':                                                                    # 장독 두셋
            jx = W - 22 - R.random() * max(1, W * 0.3); jy = 8 + R.random() * max(1, D - 30)
            for i in range(2 + (W > 150)):
                B.tube(mat('Jar', 0x6a3f2a, 'door'), (jx + i * 8, jy, H + 0.8), (jx + i * 8, jy, H + 8), 3.2, 10)
                B.tube(mat('JarLid', 0x4a2f22, 'door'), (jx + i * 8, jy, H + 8), (jx + i * 8, jy, H + 9.4), 2.2, 10)
        elif th == 'penthouse' and W >= 120:
            px0, py0 = W - 36, D - 30
            B.box(rim, px0, py0, H, px0 + 30, py0 + 24, H + 22, 1.0)
            B.box(mat('PentDoor', 0x6a5038, 'door'), px0 + 10, py0 - 0.4, H, px0 + 20, py0, H + 17)

# ── 1층(가게 칸마다 문 · 창 · 간판 · 차양 · 수조 · 셔터) — 칸 자리는 게임 옛 그림(`TownArt.drawBuilding`)의 계산 그대로(px) ──
SIGN = {'restaurant': [0xc8402a, 0x2a6aa8, 0xd9772a, 0x2f8a6a, 0xb83a5a], 'cafe': [0x6a4a2a, 0x3f6a55], 'shop': [0x2f8a57, 0x3a6ad0, 0xd9602a],
        'pharmacy': [0x2a8a7a], 'bank': [0x2a3f7a], 'lodging': [0x7a4ab0, 0xb04a6a, 0x3f6ab0], 'fuel': [0xd9602a], 'public': [0x2f5fb0], 'terminal': [0x2f5fb0],
        'market': [0x1f7fb0], 'villa': [0x8a8f98], 'hall': [0x6a7078], 'house': [0x8a6a4a], 'clinic': [0x2f8a57]}
GLYPH = {'restaurant': ['..##...#', '.####.##', '######.#', '.####.##', '..##...#'], 'cafe': ['.####..', '.####.#', '.####.#', '.####..', '..##...', '######.'],
         'shop': ['.#..#.', '######', '#....#', '#....#', '######'], 'pharmacy': ['..#..', '..#..', '#####', '..#..', '..#..'],
         'bank': ['.###.', '#.#.#', '#.###', '#.#.#', '.###.'], 'lodging': ['#......', '#.##...', '#######', '#.....#'],
         'fuel': ['###..', '#.#.#', '###.#', '###.#', '###..'], 'public': ['..#..', '.###.', '#####', '.#.#.', '.#.#.'],
         'terminal': ['..#..', '.###.', '..#..', '#.#.#', '.###.'], 'clinic': ['..##..', '..##..', '######', '######', '..##..', '..##..'], 'market': ['..##...#', '.####.##', '######.#', '.####.##', '..##...#']}
CURT = [('CurtCream', 0xf0e6cf, 'white'), ('CurtRose', 0xe8a0a8, 'pink'), ('CurtMint', 0xa8d8c0, 'budgreen'), ('CurtBlue', 0xa8c0e0, 'hydrangea')]

def glass_pane(x0, z0, ww, hh, deco, y=-1.1):
    """유리 한 판 + 커튼 · 블라인드 변주(deco 0 없음 · 1 양쪽 커튼 · 2 블라인드 · 3 반만 내린 커튼)"""
    B.box(glass, x0, y, z0, x0 + ww, y + 0.2, z0 + hh, 1.0); WIN.append((x0, y, z0, ww, hh))
    B.box(mat('GlassHi', 0x9bd6ee, 'glass'), x0 + 1, y - 0.1, z0 + hh * 0.4, x0 + 2.4, y, z0 + hh - 1.5, 1.0)
    if deco == 0: return
    cm = mat(*CURT[R.randrange(4)])
    if deco == 1:
        cw = max(2, ww * 0.22)
        for cx in (x0, x0 + ww - cw): B.box(cm, cx, y - 0.15, z0, cx + cw, y - 0.05, z0 + hh, 1.0)
    elif deco == 2:
        for zz in range(int(z0 + 2), int(z0 + hh * 0.7), 2): B.box(mat('Blind', 0xe6e2d8, 'white'), x0, y - 0.15, zz, x0 + ww, y - 0.05, zz + 1, 1.0)
    else: B.box(cm, x0, y - 0.15, z0 + hh * 0.55, x0 + ww, y - 0.05, z0 + hh, 1.0)

def ground_floor(wm):
    stone = mat('Pilaster', 0x8e8c86, 'stone')
    for (dx, uw, door, kind) in UNITS:
        ux, uW = dx * T, uw * T
        dX = ux + door * T + T / 2 - 16                                           # 문 잎 왼쪽(px) — 문 칸 가운데에 폭 32
        if dx > 0: B.box(dark(wm, 0.82), ux - 1.5, -1.2, 0, ux + 1.5, 0, FLOOR1 * K - 1, 1.0)   # 칸 사이 기둥
        if st == 'warehouse' or kind == 'hall':                                   # 셔터 80 × 52 + 셔터 통
            sx = dX - 24; sh = mat('Shutter', 0x8f959c, 'tin')
            B.box(frame, sx - 2, -0.8, 0, sx + 82, 0, 54 * K, 1.0)
            for z in range(0, 48, 3): B.box(sh if (z // 3) % 2 else dark(sh, 0.86), sx, -1.4, z * K, sx + 80, -1.0, (z + 2.4) * K, 1.0)
            B.box(sh, sx - 3, -5, 48 * K, sx + 83, -0.8, 56 * K, 1.0, bevel=0.4)
            continue
        shop = kind != 'house'
        raw = st == 'raw' and kind in ('restaurant', 'market')
        # 문 양옆 — 살림집은 창(커튼 변주) · 가게는 큰 진열 유리 · 횟집은 수조
        L0, L1 = ux + 6, dX - 4; R0, R1 = dX + 36, ux + uW - 6
        for (x0, x1) in ((L0, L1), (R0, R1)):
            if x1 - x0 < 24: continue
            if raw:
                tk = mat('TankWater', 0x4e9cc6, 'aqua'); tf = mat('TankFrame', 0x8a94a0, 'stone')
                n = max(1, int((x1 - x0) // 22)); stp = (x1 - x0) / n
                for i in range(n):
                    tx = x0 + i * stp
                    B.box(tf, tx, -9, 0, tx + stp - 2, -1, 10 * K, 1.0)
                    B.box(tk, tx + 1, -8.6, 10 * K, tx + stp - 3, -1.4, 26 * K, 1.0)
                    B.box(mat('TankTop', 0x9bd6ee, 'aqua'), tx + 1, -8.6, 26 * K - 0.5, tx + stp - 3, -1.4, 26 * K, 1.0)
                    B.box(mat('Fish', 0xe8a04a, 'fishor'), tx + 4 + R.random() * 6, -8.8, 16 * K, tx + 9 + R.random() * 6, -8.6, 19 * K, 1.0)
            elif shop:
                gw = x1 - x0 - 2
                B.box(frame, x0 - 1, -0.9, 6 * K, x1 + 1, 0, 42 * K, 1.0)
                glass_pane(x0, 8 * K, gw, 32 * K, R.choice((0, 0, 2, 3)))
                B.box(frame, x0 + gw / 2 - 0.8, -1.4, 8 * K, x0 + gw / 2 + 0.8, -1.0, 40 * K, 1.0)
                B.box(white(), x0 - 1.5, -2.4, 5 * K, x1 + 1.5, 0, 7 * K, 1.0)
            else:
                gw = min(44, x1 - x0 - 6) // 2 * 2; gx = (x1 - 2 - gw) if x1 <= dX else (x0 + 2)
                B.box(frame, gx - 2, -0.9, 12 * K, gx + gw + 2, 0, 38 * K, 1.0)
                glass_pane(gx, 14 * K, gw, 22 * K, R.choice((0, 1, 1, 2, 3)))
                if gw >= 28: B.box(frame, gx + gw / 2 - 1, -1.4, 14 * K, gx + gw / 2 + 1, -0.9, 36 * K, 1.0)
                B.box(white(), gx - 3, -2.6, 10 * K, gx + gw + 3, 0, 12 * K, 1.0)
        # 문 36 × 44(테) — 살림집 · 식당 나무 / 그 밖 유리
        B.box(frame, dX - 2, -1.2, 0, dX + 34, 0, 44 * K, 1.0)
        if kind in ('house', 'restaurant'):
            wd = mat('DoorWood', 0x8a5a34, 'wood')
            B.box(wd, dX, -1.8, 0, dX + 32, -1.2, 42 * K, 1.0)
            B.box(dark(wd, 0.72), dX + 15, -2.0, 0, dX + 17, -1.8, 42 * K, 1.0)
            for q in (3, 18): B.box(dark(wd, 0.86), dX + q, -2.1, 6 * K, dX + q + 11, -1.9, 18 * K, 1.0); B.box(dark(wd, 0.86), dX + q, -2.1, 22 * K, dX + q + 11, -1.9, 34 * K, 1.0)
            B.box(mat('Knob', 0xe6c14b, 'gold'), dX + 23, -3.0, 20 * K, dX + 26, -1.8, 23 * K, 1.0)
        else:
            glass_pane(dX, 0, 32, 40 * K, 0, y=-1.6)
            B.box(frame, dX + 14, -2.2, 0, dX + 18, -1.2, 42 * K, 1.0); B.box(frame, dX, -2.2, 38 * K, dX + 32, -1.2, 42 * K, 1.0)
        B.box(mat('Step', 0xb9b4aa, 'pave'), dX - 4, -5, 0, dX + 36, -1.2, 1.6 * K, 1.0)
        if not shop: continue
        # 간판 판(50 ~ 66px) + 흰 그림 + 조명 둘 · 식당 · 찻집은 차양
        col = SIGN.get(kind, SIGN['house']); c = col[(v + dx) % len(col)]
        sgn = mat('Sign%06x' % c, c, 'x_%06x' % c)
        sx0, sx1 = ux + 4, ux + uW - 4
        B.box(mat('SignBack', 0x2a2a34, 'metal'), sx0, -1, 50 * K, sx1, 0, 66 * K, 1.0)
        B.box(sgn, sx0 + 1, -3.4, 51 * K, sx1 - 1, -1, 65 * K, 1.0)
        B.box(mat('SignTop%06x' % c, c, 'x_%06x' % c), sx0 + 1, -3.6, 63.5 * K, sx1 - 1, -3.4, 65 * K, 1.3)
        gl = GLYPH.get(kind)
        if gl:
            gx = ux + uW / 2 - len(gl[0]); gz = 65 * K - ((6 - len(gl)) // 2 + 2) * 2 * K
            for j, row in enumerate(gl):
                for i, ch in enumerate(row):
                    if ch == '#': B.box(mat('Glyph', 0xfdfaf0, 'white'), gx + i * 2, -3.8, gz - (j + 1) * 2 * K, gx + i * 2 + 2, -3.4, gz - j * 2 * K, 1.0)
        for lx in (sx0 + 6, sx1 - 10):                                           # 간판 조명 — 가는 팔 + 흰 갓(판 위)
            B.box(mat('LampArm', 0x5a5f68, 'metal'), lx + 1.6, -6, 67 * K, lx + 2.4, -1, 68 * K, 1.0)
            B.box(mat('LampHead', 0xe9eaec, 'white'), lx, -7, 66.5 * K, lx + 4, -5, 68.5 * K, 1.0)
        if kind in ('restaurant', 'cafe'):                                        # 줄무늬 차양 — 벽 50px → 6px 앞 47px · 드림 45px
            cream = mat('Cream', 0xf4efe2, 'white'); x = ux + 6; i = 0; ax1 = ux + uW - 6
            while x < ax1:
                x1 = min(ax1, x + 8); cm2 = cream if i % 2 else sgn
                B.quad(cm2, [(x, 0, 50 * K), (x1, 0, 50 * K), (x1, -6, 47 * K), (x, -6, 47 * K)], 1.0)
                B.quad(dark(cm2, 0.86, 'V'), [(x, -6.1, 44 * K), (x1, -6.1, 44 * K), (x1, -6, 47 * K), (x, -6, 47 * K)], 1.0)
                x = x1; i += 1

# ── 스타일 ──
if st == 'fishing':                    # 어촌 슬래브 + 칼라강판 덧지붕(기둥 위에 얹은 맞배)
    wm = mat(*CEMENT[v % 4]); body(wm); bands(wm)
    for f in range(1, a.floors): window_row(f, bars=True)
    if v < 4:                          # 변형 0 ~ 3 — 슬래브 위 기둥에 얹은 칼라강판 맞배
        slab = mat('Slab', 0xc9cbc6, 'pave')
        B.box(slab, -2, -2, H, W + 2, D + 2, H + 3, 1.0)
        for (x, y) in ((4, 4), (W - 6, 4), (4, D - 6), (W - 6, D - 6)): B.box(mat('Post', 0x6a6f78, 'metal'), x, y, H + 3, x + 2, y + 2, H + 12)
        gable(mat(*STEEL[v % 4]), H + 12, min(18.0, D * 0.2), o=5)
    else:                              # 변형 4 ~ 7 — 평지붕 옥상(방수 칠 · 물탱크 · 빨래 · 장독)
        flat_roof(mat(*FLAT[v % 3]), mat('SlabRim', 0xc9cbc6, 'pave'), ('tank', 'laundry', 'jars') if v % 2 else ('tank', 'ac', 'jars'))
elif st == 'brick':                    # 붉은 벽돌 양옥 — 벽돌 줄 · 흰 창 테 · 베란다 새시 · 바깥 철계단 · 맞배
    br = [('Brick', 0x9c5a46, 'brick'), ('BrickDark', 0x7f4a3a, 'brick'), ('BrickOrange', 0xb0684a, 'brick'), ('Brick', 0x9c5a46, 'brick')][v % 4]
    wm = mat(*br); body(wm)
    for z in range(4, int(H) - 2, 5): B.box(dark(wm, 0.82), -0.4, -0.7, z, W + 0.4, 0, z + 0.8, 1.0)              # 벽돌 줄
    bands(white())
    for f in range(1, a.floors):
        sx0, sx1 = 8, min(W - 10, W * 0.62)                                                   # 베란다 새시(앞으로 4px)
        B.box(white(), sx0, -5, zf(f), sx1, 0, zf(f) + 3 * K, 1.0)
        B.box(glass, sx0 + 1, -5.2, zf(f) + 3 * K, sx1 - 1, -4.8, zf(f) + 30 * K, 1.0); WIN.append((sx0 + 1, -5.2, zf(f) + 3 * K, sx1 - sx0 - 2, 27 * K))
        for x in range(int(sx0), int(sx1), 12): B.box(white(), x, -5.6, zf(f) + 3 * K, x + 1.4, -4.6, zf(f) + 31 * K, 1.0)
        B.box(white(), sx0, -5.6, zf(f) + 30 * K, sx1, -4.6, zf(f) + 32 * K, 1.0)
        window(sx1 + 8, zf(f) + 12 * K, 16, 18 * K, fr=white())
    if a.floors >= 2 and not any(dx * T + door * T + T / 2 - 16 + 40 > W - 56 for (dx, uw_, door, kd) in UNITS):   # 바깥 철계단(동쪽 끝 — 문 · 창과 겹치면 뺀다)
        stm = mat('Stair', 0x5a5f68, 'metal'); x1 = W - 4; x0 = W - 4 - min(42, W * 0.35)
        n = 8
        for i in range(n):
            t = i / n; x = x1 - (x1 - x0) * t; z = zf(1) * t
            B.box(stm, x - 6, -9, z, x, -3, z + 1.6, 1.0)
        B.tube(stm, (x1, -9, 6), (x0, -9, zf(1) + 6), 0.6, 4)
        B.box(stm, x0 - 14, -9, zf(1), x0, -1, zf(1) + 1.6, 1.0)
    rf = [('SlateDark', 0x5d6472, 'slate'), ('RoofGreen', 0x4f9a7a, 'roofg'), ('RoofBrown', 0x7b4a2a, 'door'), ('RoofRed', 0xb5563a, 'roofr')][(v + 1) % 4]
    gable(mat(*rf), H, min(26.0, D * 0.24), o=5, rib=0, ends=wm)
elif st == 'villa':                    # 다세대 빌라 — 타일 벽 · 층마다 발코니 새시 줄 · 평지붕
    wm = mat(*TILE[v % 4]); body(wm)
    for x in range(8, int(W), 16): B.box(dark(wm, 0.9), x, -0.6, 3, x + 0.6, 0, H, 1.0)
    bands(mat('Band', 0x8e8c86, 'stone'))
    for f in range(1, a.floors):
        n = max(1, int((W - 16) // 48)); step = (W - 16) / n
        for i in range(n):
            x0 = 8 + i * step + 4; x1 = x0 + step - 8
            B.box(mat('Balcony', 0xd2d5d9, 'pave'), x0, -6, zf(f), x1, 0, zf(f) + 2 * K, 1.0)
            B.box(glass, x0 + 1, -6.2, zf(f) + 2 * K, x1 - 1, -5.8, zf(f) + 26 * K, 1.0); WIN.append((x0 + 1, -6.2, zf(f) + 2 * K, x1 - x0 - 2, 24 * K))
            for x in range(int(x0), int(x1), 10): B.box(white(), x, -6.6, zf(f) + 2 * K, x + 1.2, -5.6, zf(f) + 27 * K, 1.0)
    flat_roof(mat(*FLAT[v % 3]), mat('Parapet', 0xd2d5d9, 'pave'), ('tank', 'ac', 'penthouse'))
elif st == 'pension':                  # 펜션 · 민박 — 흰 벽 · 세로 나무 테 · 높은 맞배 · 큰 창
    wm = white(); body(wm)
    wood = mat('PenWood', [0x8a5a34, 0x6a4a2a, 0xa8763f, 0x5a4636][v % 4], 'wood')
    for x in (0, W - 3): B.box(wood, x, -1, 0, x + 3, 0, H, 1.0)
    for x in range(20, int(W) - 10, 40): B.box(wood, x, -1, 3, x + 2, 0, H, 0.9)
    bands(wood)
    for f in range(1, a.floors): window_row(f, ww=22, hh=20, gap=40, fr=wood)
    B.box(wood, -2, -8, 0, W + 2, 0, 3 * K, 1.0)                                               # 앞 데크
    rf = [('RoofNavy', 0x3f5f8a, 'roofb'), ('RoofRed', 0xb5563a, 'roofr'), ('RoofGreen', 0x4f9a7a, 'roofg'), ('SlateDark', 0x5d6472, 'slate')][v % 4]
    gable(mat(*rf), H, min(40.0, D * 0.36), o=6, rib=0, ends=wood)
elif st == 'shophouse':                # 상가주택 — 1층 가게 띠(어둡게) · 위층 타일 · 옥상
    wm = mat(*TILE[(v + 1) % 4]); body(wm)
    bands(mat('Band', 0x8e8c86, 'stone'))
    for f in range(1, a.floors): window_row(f, ww=24, hh=20, gap=38)
    flat_roof(mat(*FLAT[v % 3]), mat('Parapet', 0xd2d5d9, 'pave'), ('tank', 'ac', 'laundry') if v % 2 else ('tank', 'penthouse'))
elif st == 'raw':                      # 횟집 건물 — 1층 수조 줄 · 위층 큰 창 · 평지붕(간판 틀)
    wm = mat(*TILE[v % 4]); body(wm)
    bands(mat('Band', 0x8e8c86, 'stone'))
    for f in range(1, a.floors): window_row(f, ww=28, hh=22, gap=40)
    flat_roof(mat(*FLAT[v % 3]), mat('Parapet', 0xd2d5d9, 'pave'), ('tank', 'ac'))
elif st == 'motel':                    # 모텔 · 숙박 — 타일 · 작은 창 격자 · 모서리 세로 간판 기둥 · 1층 주차 가림막
    wm = mat(*[('MotelPink', 0xe8c6c6, 'pink'), ('MotelBeige', 0xe9dfc8, 'wall'), ('MotelLav', 0xd6cbe6, 'lavender'), ('MotelBlue', 0xdfe6ea, 'wallblue')][v % 4])
    body(wm); bands(mat('Band', 0x8e8c86, 'stone'))
    for f in range(1, a.floors): window_row(f, ww=12, hh=14, gap=22)
    pyl = mat('Pylon', [0x7a4ab0, 0xd9553f, 0x2f5fb0, 0xb04a6a][v % 4], ['violet', 'flagred', 'roofb', 'rose'][v % 4])
    B.box(pyl, 2, -10, zf(1) if a.floors > 1 else 8, 12, -2, H + 26, 1.0, bevel=0.4)
    B.box(mat('PylonLight', 0xf3e7b0, 'lampglass'), 3, -10.3, (zf(1) if a.floors > 1 else 8) + 4, 11, -10, H + 22, 1.0)
    flat_roof(mat(*FLAT[v % 3]), mat('Parapet', 0xd2d5d9, 'pave'), ('tank', 'ac'))
elif st == 'warehouse':                # 창고 · 공판장 — 골함석 벽 · 낮은 골함석 맞배
    tin = [('TinGray', 0x8f959c, 'tin'), ('TinBlue', 0x3f7fc0, 'roofb'), ('TinGreen', 0x4f9a7a, 'roofg'), ('TinRed', 0xb5563a, 'roofr')]
    wm = mat(*([('WallHall', 0xb9bec6, 'tin'), ('WallHallW', 0xdfe2e4, 'white')][v % 2])); body(wm)
    ribs_wall(wm, H)
    gable(mat(*tin[v % 4]), H, min(24.0, D * 0.12), o=4, rib=5, ends=wm)
elif st == 'clinic':                   # 386 — 보건소(작은 마을 공공 의원) · 흰 타일 벽 · 초록 띠 · 평지붕(난간) · 문 옆 경사로
    wm = mat('ClinicWall', 0xf1efe8, 'white'); body(wm)
    for x in range(10, int(W), 18): B.box(dark(wm, 0.92), x, -0.6, 3, x + 0.6, 0, H, 1.0)        # 타일 줄눈
    grn = mat('ClinicGreen', 0x2f8a57, 'green')
    B.box(grn, -0.8, -1.2, H - 7 * K, W + 0.8, 0, H - 3 * K, 1.0)                                # 처마 밑 초록 띠
    flat_roof(mat('ClinicRoof', 0x8f959c, 'flatgr'), mat('Parapet', 0xd2d5d9, 'pave'), ('ac', 'tank'))
    B.box(mat('Ramp', 0xb9b4aa, 'pave'), W * 0.55, -16, 0, W - 8, -1, 1.2 * K, 1.0)                # 문 옆 경사로
else:
    raise SystemExit(f'모르는 스타일: {st}')

ground_floor(wm)
B.build(sc)
_name = a.name or f'{st}_{a.w}x{a.d}_{a.floors}_{v}'
import json
with open(os.path.join(a.out, _name + '_win.json'), 'w') as fh: json.dump([[round(q, 2) for q in w] for w in WIN], fh)
C.finish(sc, a.out, _name, list(M.values()), ss=3, shadow_catcher=False)
