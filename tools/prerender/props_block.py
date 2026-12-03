"""348 시안 2 — 한 블록의 소품 3D 모형(집 · 덤불 · 벤치 · 가로등 · 땅). 나무는 tree_broadleaf.py.

실행: python props_block.py --out <폴더> --obj house|bush|bench|lamp|ground [--seed 3]
놓는 점(원점) = 바닥 앞 가운데. 땅은 화면 640 × 360(블렌더 x 0 … 640 · y 0 … −360 — 화면 아래 = 남쪽 = −Y).
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--obj', required=True); ap.add_argument('--seed', type=int, default=3)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sc = C.reset(); R = random.Random(args.seed)
B = C.MeshBuilder(args.seed)
def vn(x, y, s=7):                                      # 부드러운 값 잡음(0 … 1)
    h = lambda i, j: ((math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453) % 1 + 1) % 1
    xi, yi = math.floor(x), math.floor(y); fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b, c, d = h(xi, yi), h(xi + 1, yi), h(xi, yi + 1), h(xi + 1, yi + 1)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy

def house():
    M = dict(wall=C.Mat('Wall', 0xeee5cf, 'wall'), trim=C.Mat('Trim', 0xf4f1e8, 'white'), stone=C.Mat('Stone', 0x9c938a, 'stone'),
             roof=C.Mat('Roof', 0x3f6198, 'roofb'), rdark=C.Mat('RoofDark', 0x2b3f63, 'roofb'), door=C.Mat('Door', 0x7b4a2a, 'door'),
             glass=C.Mat('Glass', 0x5d8fb2, 'glass'), brick=C.Mat('Brick', 0x9c6a52, 'brick'), gold=C.Mat('Gold', 0xd7b04a, 'gold'), metal=C.Mat('Metal', 0x6b7178, 'metal'))
    HW, WD, WH, RH, E = 131, 118, 62, 34, 6
    holes = [(-40, 2, 18, 44), (60, 102, 18, 44), (17, 55, 5, 47)]          # 창 둘 · 문 — (x0, x1, z0, z1)
    # 벽 속 · 기초
    B.box(M['wall'], -HW, 0, 5, HW, WD, WH)
    x = -HW - 1
    for row in range(2):
        x = -HW - 1 - (row * 5)
        while x < HW + 1:
            L = R.uniform(8, 13); x1 = min(HW + 1, x + L)
            B.box(M['stone'], max(-HW - 1, x) + 0.25, -1.2, row * 2.5, x1 - 0.25, WD, row * 2.5 + 2.4, R.uniform(0.82, 1.12), bevel=0.35); x = x1
    # 앞 비늘판(창 · 문 자리는 비움) · 옆 비늘판
    z = 5
    while z < WH:
        z1 = min(WH, z + 6.2)
        segs = [(-HW, HW)]
        for hx0, hx1, hz0, hz1 in holes:
            if z1 > hz0 and z < hz1:
                ns = []
                for a, b in segs:
                    if hx1 <= a or hx0 >= b: ns.append((a, b))
                    else:
                        if hx0 > a: ns.append((a, hx0))
                        if hx1 < b: ns.append((hx1, b))
                segs = ns
        t = R.uniform(0.95, 1.04)
        for a, b in segs: B.box(M['wall'], a, -0.9, z, b, 0.2, z1 - 0.15, t, bevel=0.25)
        B.box(M['wall'], HW - 0.2, 0, z, HW + 0.9, WD, z1 - 0.15, t * 0.98, bevel=0.25)
        B.box(M['wall'], -HW - 0.9, 0, z, -HW + 0.2, WD, z1 - 0.15, t, bevel=0.25)
        z = z1
    for cx in (-HW, HW): B.box(M['trim'], cx - 2, -1.4, 5, cx + 2, 2.5, WH, 1.0, bevel=0.3)
    # 창 — 틀 · 유리 · 십자살 · 창턱
    for x0, x1, z0, z1 in holes[:2]:
        B.quad(M['glass'], [(x0, -0.3, z0), (x1, -0.3, z0), (x1, -0.3, z1), (x0, -0.3, z1)], 1.0)
        B.quad(M['glass'], [(x0, -0.35, (z0 + z1) / 2 + 2), (x1, -0.35, (z0 + z1) / 2 + 2), (x1, -0.35, z1), (x0, -0.35, z1)], 1.18)
        for a in ((x0 - 2.5, x0), (x1, x1 + 2.5)): B.box(M['trim'], a[0], -1.6, z0 - 2, a[1], 0.4, z1 + 2.5, 1.0, bevel=0.3)
        B.box(M['trim'], x0 - 2.5, -1.6, z1, x1 + 2.5, 0.4, z1 + 2.5, 1.0, bevel=0.3)
        B.box(M['trim'], (x0 + x1) / 2 - 0.8, -0.9, z0, (x0 + x1) / 2 + 0.8, -0.3, z1, 1.0)
        B.box(M['trim'], x0, -0.9, (z0 + z1) / 2 - 0.8, x1, -0.3, (z0 + z1) / 2 + 0.8, 1.0)
        B.box(M['trim'], x0 - 4, -4, z0 - 3.2, x1 + 4, 0.4, z0 - 1.2, 0.96, bevel=0.4)
    # 문 — 두 짝 · 판 · 손잡이 · 디딤돌
    x0, x1, z0, z1 = holes[2]
    for a in ((x0 - 2.5, x0), (x1, x1 + 2.5)): B.box(M['trim'], a[0], -1.6, z0, a[1], 0.4, z1 + 2.5, 1.0, bevel=0.3)
    B.box(M['trim'], x0 - 2.5, -1.6, z1, x1 + 2.5, 0.4, z1 + 2.5)
    mid = (x0 + x1) / 2
    for a, b in ((x0, mid - 0.4), (mid + 0.4, x1)):
        B.box(M['door'], a, -0.5, z0, b, 0.0, z1, R.uniform(0.95, 1.03))
        for pz0, pz1 in ((z0 + 4, z0 + 19), (z0 + 23, z1 - 4)): B.box(M['door'], a + 2.5, -1.2, pz0, b - 2.5, -0.5, pz1, 1.1, bevel=0.5)
    for hx in (mid - 3, mid + 2): B.box(M['gold'], hx, -1.8, 24, hx + 1.2, -0.5, 27)
    B.box(M['stone'], x0 - 5, -7, 0, x1 + 5, 0, 2.6, 1.0, bevel=0.6)
    # 박공(옆 세모 벽)
    for sx, d in ((-HW, -1), (HW, 1)):
        pts = [(sx, 0, WH), (sx, WD, WH), (sx, WD / 2, WH + RH - 2)]
        B.quad(M['wall'], pts if d > 0 else list(reversed(pts)))
    # 지붕 — 밑판(짙은) + 기와 장(줄마다 어긋남 · 아랫단이 들림)
    run = WD / 2 + E; Ls = math.hypot(run, RH + 1.5); ang = math.atan2(RH + 1.5, run)
    def sp(side, s, x, t):
        # side −1 = 앞(남) 경사 · +1 = 뒤(북) 경사. s = 처마에서 용마루 쪽으로 · t = 경사면 바깥쪽
        yb = -E if side < 0 else WD + E; zb = WH - 1.5
        y = yb - side * s * math.cos(ang); zz = zb + s * math.sin(ang)
        ny, nz = side * math.sin(ang), math.cos(ang)
        return (x, y + ny * t, zz + nz * t)
    X0, X1 = -HW - 5, HW + 5
    for side in (-1, 1):
        B.quad(M['rdark'], [sp(side, 0, X0, 0), sp(side, 0, X1, 0), sp(side, Ls, X1, 0), sp(side, Ls, X0, 0)] if side < 0 else [sp(side, 0, X1, 0), sp(side, 0, X0, 0), sp(side, Ls, X0, 0), sp(side, Ls, X1, 0)])
        nrow = int(Ls // 6.2)
        for r in range(nrow):
            s0 = r * 6.2; s1 = min(Ls - 1.5, s0 + 7.2); off = 5 if r % 2 else 0
            x = X0 - off
            while x < X1:
                xa, xb = max(X0, x + 0.5), min(X1, x + 10 - 0.5)
                if xb - xa > 1:
                    t = R.uniform(0.82, 1.14) * (0.86 if R.random() < 0.1 else 1)
                    lo, hi = 1.6, 0.6
                    v = [sp(side, s0, xa, 0.2), sp(side, s0, xb, 0.2), sp(side, s1, xb, 0.2), sp(side, s1, xa, 0.2),
                         sp(side, s0, xa, lo), sp(side, s0, xb, lo), sp(side, s1, xb, hi), sp(side, s1, xa, hi)]
                    if side > 0: v = [v[1], v[0], v[3], v[2], v[5], v[4], v[7], v[6]]
                    # 윗면을 둘로 — 아랫단 1.6은 그늘(다음 줄 밑으로 드는 그림자) · 나머지는 장 색
                    k = 1.6 / max(0.1, s1 - s0)
                    mlo = [v[4][j] + (v[7][j] - v[4][j]) * k for j in range(3)]; mhi = [v[5][j] + (v[6][j] - v[5][j]) * k for j in range(3)]
                    B.quad(M['roof'], [v[4], v[5], mhi, mlo], t * 0.68); B.quad(M['roof'], [mlo, mhi, v[6], v[7]], t)
                    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7)): B.quad(M['roof'], [v[i] for i in f], t * 0.6)
                x += 10
    top = sp(-1, Ls, 0, 0.8)
    B.tube(M['rdark'], (X0 - 1, WD / 2, top[2] + 0.4), (X1 + 1, WD / 2, top[2] + 0.4), 2.4, 8)
    # 처마 판 · 박공 판 · 물받이 · 선홈통
    B.tube(M['trim'], sp(-1, 0, X0, 0.2), sp(-1, 0, X1, 0.2), 1.4, 4)
    for xx in (X0, X1):
        for side in (-1, 1): B.tube(M['trim'], sp(side, 0, xx, 1.0), sp(side, Ls, xx, 1.0), 1.3, 4)
    g0 = sp(-1, 0, X0, -1.4); g1 = sp(-1, 0, X1, -1.4)
    B.tube(M['metal'], (g0[0], g0[1] - 1.2, g0[2]), (g1[0], g1[1] - 1.2, g1[2]), 1.3, 8)
    B.tube(M['metal'], (-HW + 3, -E - 1.2, g0[2]), (-HW + 3, -2.2, 3), 0.9, 6)
    # 굴뚝(벽돌 줄 · 갓돌)
    cx0, cx1, cy0, cy1, cz1 = 78, 90, 66, 78, WH + RH + 6
    B.box(M['brick'], cx0, cy0, WH, cx1, cy1, cz1)
    zz = WH + 14; row = 0
    while zz < cz1 - 1:
        off = 2 if row % 2 else 0; x = cx0 - off
        while x < cx1:
            B.box(M['brick'], max(cx0, x) + 0.2, cy0 - 0.35, zz, min(cx1, x + 4) - 0.2, cy0, zz + 1.7, R.uniform(0.85, 1.12)); x += 4
        zz += 2; row += 1
    B.box(M['stone'], cx0 - 1, cy0 - 1, cz1, cx1 + 1, cy1 + 1, cz1 + 1.6, 1.0, bevel=0.3)
    return list(M.values())

def bush():
    lf = C.Mat('BushLeaf', 0x4c8a40, 'leaf', True); inn = C.Mat('BushInner', 0x1d3b16, 'leaf')
    for (x, y, z, r) in [(0, 4, 9.5, 8), (-8, 3, 7.5, 6.5), (8, 5, 7.5, 6.5), (-3, -2, 6.5, 6), (4, -1, 6.5, 6)]:
        B.blob(inn, (x, y, z), r * 0.85); B.leaves(lf, (x, y, z), r, int(r * r * 3.0), (3.0, 1.8))
    return [lf, inn]

def bench():
    # 공원 벤치 — 앉는 살 넷(틈) · 뒤로 기운 등받이 살 셋 · 둥근 주물 다리 · 팔걸이
    wd = C.Mat('BenchWood', 0xa8763f, 'wood'); mt = C.Mat('BenchMetal', 0x3a3d45, 'metal')
    for sx in (-23, 23):
        B.tube(mt, (sx, 2.5, 0), (sx, 2.5, 11), 1.1, 8); B.tube(mt, (sx, 14.5, 0), (sx, 15.5, 11), 1.1, 8)
        B.tube(mt, (sx, 15.5, 11), (sx, 19.5, 26), 1.0, 8)                                  # 뒤 다리가 등받이 기둥으로
        B.box(mt, sx - 1, 1, 10, sx + 1, 16, 11.2)                                           # 앉는 판 받침
        B.tube(mt, (sx, 3, 11), (sx, 3.2, 17), 0.8, 6); B.tube(mt, (sx, 2.2, 17.2), (sx, 15.5, 18.5), 0.9, 6)   # 팔걸이
    for i in range(4):
        y0 = 1.2 + i * 3.8; B.box(wd, -26, y0, 11.2, 26, y0 + 2.5, 12.8, (1.08 if i % 2 else 0.9) * R.uniform(0.97, 1.03), bevel=0.35)
    B.box(mt, -24, 1.5, 10.6, 24, 15, 11.0, 0.7)                                           # 살 사이로 보이는 받침(틈이 어둡게)
    for i in range(3):
        z0 = 14.5 + i * 3.7; y0 = 16 + (z0 - 12) * 0.27
        B.box(wd, -26, y0, z0, 26, y0 + 1.6, z0 + 2.9, R.uniform(0.92, 1.08), bevel=0.3)
    return [wd, mt]

def lamp():
    mt = C.Mat('LampMetal', 0x34383f, 'metal'); gl = C.Mat('LampGlass', 0xf3e7b0, 'lampglass')
    B.cyl(mt, 0, 0, 3.8, 0, 2.5, 12, 1.0, 3.2); B.cyl(mt, 0, 0, 3.0, 2.5, 5, 12, 1.0, 1.9)
    B.cyl(mt, 0, 0, 1.7, 5, 84, 10, 1.0, 1.3)
    for zz in (30, 60): B.cyl(mt, 0, 0, 2.0, zz, zz + 1.5, 10)
    B.tube(mt, (0, 0, 83), (5, 0, 87), 0.9, 6); B.tube(mt, (5, 0, 87), (11, 0, 87.5), 0.9, 6)
    B.tube(mt, (11, 0, 87.5), (11, 0, 85), 0.6, 6)
    B.cyl(mt, 11, 0, 5.2, 83, 85.2, 4, 1.0, 1.2)
    B.box(gl, 7.6, -3.4, 75.5, 14.4, 3.4, 83.2, 1.0)
    for ex in (7.3, 14.1):
        for ey in (-3.7, 3.1): B.box(mt, ex, ey, 75.5, ex + 0.6, ey + 0.6, 83.2)
    B.box(mt, 7, -4, 74.5, 15, 4, 75.6)
    return [mt, gl]

# 한 블록 배치(화면 640 × 420) — 2차선 차도 0 … 66 · 보도 66 … 120 · 풀밭 120 … · 디딤돌 길 x 36 … 90
ROAD1, WALK1, PATH = 66, 120, (36, 90)
def ground():
    gr = C.Mat('Grass', 0x6aa84a, 'grass'); bl = C.Mat('Blade', 0x74b252, 'grass', True)
    asph = C.Mat('Asphalt', 0x4b4e57, 'asphalt'); paint = C.Mat('Paint', 0xe8e6dc, 'white'); yel = C.Mat('PaintY', 0xe2b33c, 'gold'); curb = C.Mat('Curb', 0x9a9ca3, 'stone')
    mort = C.Mat('Mortar', 0xb4a994, 'pave'); pave = C.Mat('Paver', 0xdacfb9, 'pave'); soil = C.Mat('Soil', 0x6f6352, 'soil'); step = C.Mat('Step', 0x9d9482, 'stone')
    gravel = C.Mat('Gravel', 0x8f8676, 'soil'); moss = C.Mat('Moss', 0x5f7d42, 'grass')
    flw = [C.Mat('FlowerR', 0xe8574a, 'roofr'), C.Mat('FlowerY', 0xf2c34a, 'gold'), C.Mat('FlowerW', 0xf4f1e8, 'white'), C.Mat('FlowerP', 0xf29bb8, 'pink'), C.Mat('FlowerV', 0x9a7fd1, 'violet')]
    leafm = C.Mat('FlowerLeaf', 0x3f7f31, 'leaf'); center = C.Mat('FlowerC', 0xf2d24a, 'gold')
    Y = lambda sy: -sy
    HOUSE = (347, 282, 610, 402)
    for gy in range(WALK1, 420, 4):
        for gx in range(0, 640, 4):
            if PATH[0] <= gx and gx + 4 <= PATH[1]: continue
            t = 0.76 + 0.36 * vn(gx / 30, gy / 30) + 0.18 * (vn(gx / 7, gy / 7, 3) - 0.5)
            B.quad(gr, [(gx, Y(gy + 4), 0), (gx + 4, Y(gy + 4), 0), (gx + 4, Y(gy), 0), (gx, Y(gy), 0)], t)
    for gy in range(0, ROAD1 - 3, 2):
        for gx in range(0, 640, 2):
            t = 0.9 + 0.2 * vn(gx / 3, gy / 3, 9) - (0.06 if 10 < gy < 22 or 42 < gy < 54 else 0)    # 바퀴 자국
            B.quad(asph, [(gx, Y(gy + 2), 0), (gx + 2, Y(gy + 2), 0), (gx + 2, Y(gy), 0), (gx, Y(gy), 0)], t)
    for x in range(0, 640, 40): B.box(paint, x, Y(5.4), 0, x + 22, Y(4), 0.12)              # 바깥 차선(끊김)
    B.box(yel, 0, Y(32.6), 0, 640, Y(31.2), 0.12); B.box(yel, 0, Y(34.6), 0, 640, Y(33.2), 0.12)   # 가운데 겹 노란 선
    B.box(paint, 0, Y(61.6), 0, 640, Y(60.4), 0.12)                                              # 가장자리 실선
    B.box(curb, 0, Y(ROAD1 + 0.5), 0, 640, Y(ROAD1 - 3), 1.6, 1.0, bevel=0.4)
    B.quad(mort, [(0, Y(WALK1), 0.01), (640, Y(WALK1), 0.01), (640, Y(ROAD1), 0.01), (0, Y(ROAD1), 0.01)], 1.0)
    for r in range(6):
        y0 = ROAD1 + 0.5 + r * 9; off = 8 if r % 2 else 0; x = -off
        while x < 640:
            B.box(pave, max(0, x) + 0.6, Y(min(WALK1, y0 + 8.4)), 0, min(640, x + 16) - 0.6, Y(y0), 0.9, R.uniform(0.9, 1.08), bevel=0.55); x += 16
    B.quad(soil, [(PATH[0], Y(420), 0.03), (PATH[1], Y(420), 0.03), (PATH[1], Y(WALK1), 0.03), (PATH[0], Y(WALK1), 0.03)], 1.0)
    # 자갈 — 흙 위에 작은 돌 알(색 여럿)
    for gy in range(WALK1, 420, 2):
        for gx in range(PATH[0], PATH[1], 2):
            if R.random() < 0.45:
                x = gx + R.uniform(0, 1.2); y = gy + R.uniform(0, 1.2); sz = R.uniform(0.7, 1.4)
                B.box(gravel, x, Y(y + sz), 0.03, x + sz, Y(y), 0.35, R.uniform(0.75, 1.2), bevel=0.15)
    # 디딤돌 — 한 줄로 어긋나게 놓인 넓적한 돌(걸음 한 폭마다) · 크기 · 색 제각각 · 가장자리 이끼
    cx0 = (PATH[0] + PATH[1]) / 2; k = 0
    for cy in range(WALK1 + 8, 424, 16):
        x = cx0 + (6 if k % 2 else -6) + R.uniform(-2, 2); y = cy + R.uniform(-1.5, 1.5); k += 1; n = 10
        rx = R.uniform(8.5, 11.5); ry = R.uniform(0.62, 0.78) * rx
        rr = [R.uniform(0.86, 1.08) for _ in range(n)]
        poly = [(x + rx * rr[i] * math.cos(2 * math.pi * i / n), Y(y) + ry * rr[i] * math.sin(2 * math.pi * i / n)) for i in range(n)]
        top = [(x + (rx * rr[i] - 1.2) * math.cos(2 * math.pi * i / n), Y(y) + (ry * rr[i] - 1.0) * math.sin(2 * math.pi * i / n)) for i in range(n)]
        t = R.uniform(0.8, 1.06)
        B.quad(step, [(px, py, 1.4) for px, py in top], t)
        for i in range(n):
            j = (i + 1) % n
            B.quad(step, [(poly[i][0], poly[i][1], 0.05), (poly[j][0], poly[j][1], 0.05), (top[j][0], top[j][1], 1.4), (top[i][0], top[i][1], 1.4)], t * 0.85)
        for m in range(R.randint(1, 3)):                    # 이끼 몇 점(돌 가장자리 쪽)
            a_ = R.uniform(0, 2 * math.pi); mx = x + (rx - 2.5) * math.cos(a_); my = Y(y) + (ry - 2) * math.sin(a_)
            B.box(moss, mx - 0.9, my - 0.7, 1.4, mx + 0.9, my + 0.7, 1.55, R.uniform(0.85, 1.15))
    for gy in range(WALK1 + 4, 420, 5):
        for gx in range(2, 640, 5):
            if PATH[0] - 2 <= gx < PATH[1] + 2 or (HOUSE[0] < gx < HOUSE[2] and HOUSE[1] < gy < HOUSE[3]): continue
            if R.random() > 0.55: continue
            bx, by = gx + R.uniform(0, 4), gy + R.uniform(0, 4)
            for k in range(3):
                h = R.uniform(2.2, 4.2); lean = R.uniform(-0.9, 0.9) + (k - 1) * 0.6
                t = R.uniform(1.05, 1.5); x0 = bx + k * 0.7
                mid = [(x0 - 0.3 + lean * 0.5, Y(by) + 0.1, h * 0.5), (x0 + 0.3 + lean * 0.5, Y(by) + 0.1, h * 0.5)]
                B.quad(bl, [(x0 - 0.5, Y(by), 0), (x0 + 0.5, Y(by), 0), mid[1], mid[0]], (0.62, 0.66, 0.55))          # 포기 아래 — 그늘
                B.quad(bl, [mid[0], mid[1], (x0 + lean, Y(by) + 0.2, h), (x0 + lean - 0.05, Y(by) + 0.2, h)], (t * 0.95, t, t * 0.78))   # 잎 끝 — 빛
    # 꽃 무더기 — 무더기마다 5 ~ 8송이 · 꽃잎 다섯 장 + 노란 가운데 · 잎 · 줄기
    patches = [(250, 362, 0), (126, 338, 1), (214, 348, 2), (236, 380, 3), (278, 352, 4), (102, 330, 2), (340, 410, 3), (372, 412, 0), (404, 411, 4), (130, 400, 1), (300, 300, 3)]
    for px, py, k in patches:
        for i in range(R.randint(5, 8)):
            fx = px + R.uniform(-6, 6); fy = py + R.uniform(-4, 4); h = R.uniform(3.5, 5.5)
            B.tube(leafm, (fx, Y(fy), 0), (fx + R.uniform(-0.6, 0.6), Y(fy), h), 0.35, 4)
            B.blob(leafm, (fx + R.uniform(-1.4, 1.4), Y(fy) + R.uniform(-1, 1), 1.2), 1.4, 1, 1.0, 0.45, 0.2)
            m = flw[(k + (1 if R.random() < 0.15 else 0)) % len(flw)]
            for pi in range(5):
                a_ = 2 * math.pi * pi / 5 + R.uniform(0, 0.4)
                cx_, cy_ = fx + 1.3 * math.cos(a_), Y(fy) + 1.1 * math.sin(a_)
                B.box(m, cx_ - 0.75, cy_ - 0.75, h - 0.3, cx_ + 0.75, cy_ + 0.75, h + 0.3, R.uniform(0.92, 1.1), bevel=0.2)
            B.box(center, fx - 0.55, Y(fy) - 0.55, h, fx + 0.55, Y(fy) + 0.55, h + 0.55)
    return [gr, bl, asph, paint, yel, curb, mort, pave, soil, step, gravel, moss, leafm, center] + flw

mats = {'house': house, 'bush': bush, 'bench': bench, 'lamp': lamp, 'ground': ground}[args.obj]()
B.build(sc)
if args.obj == 'ground':
    C.finish(sc, args.out, 'ground', mats, ss=3, ground=True, frame=(0, 640, -420, 0), shadow_catcher=False)
else:
    C.finish(sc, args.out, args.obj, mats, ss=4)
