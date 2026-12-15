"""349 게임 반영 ② — 게임의 길가 · 물가 소품을 3D로 세운다.

실행(bpy 모듈 파이썬): python props.py --out <폴더> --id <소품 id> [--yaw 도] [--name 이름]
놓는 점(원점) = 바닥 가운데. 1 단위 = 게임 화면 1px. 앞(벤치가 앉는 쪽 · 가로등 팔 · 표지 판 · 자판기 앞면) = 남쪽(−Y, 화면 아래).
`--yaw`로 세로축을 돌린다 — 바라보는 쪽이 있는 소품은 0 · 90 · 180 · 270(남 · 동 · 북 · 서), 둥근 것은 다양성용.
PIXEL_GRID 4 — 움직이는 소품(수조 · 파라솔 · 깃발 · 뜬 부표)은 `--frame k`로 그 움직임 칸의 모양을 세운다(칸 차례 = 게임 코드 그림과 같다).
배는 차 · 배 띠(`vehicles.py`)를 쓰고, 시장 지붕 · 문 · 간판 판은 건물 부품과 함께 굽는다.
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--name', default=None); ap.add_argument('--frame', type=int, default=0)
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sc = C.reset(); R = random.Random(hash(a.id) & 0xffff); B = C.MeshBuilder(7)
M = {}
def mat(name, hex_, ramp, double=False):
    if name not in M: M[name] = C.Mat(name, hex_, ramp, double)
    return M[name]
metal = lambda: mat('Metal', 0x3a3f47, 'metal')
white = lambda: mat('White', 0xf2efe6, 'white')

def pole(h, r=1.6, m=None, base=True):
    m = m or metal()
    if base: B.cyl(m, 0, 0, r + 1.6, 0, 2.2, 12, 1.0, r + 1.1)
    B.cyl(m, 0, 0, r, 0, h, 10, 1.0, r * 0.8)

def lamp(h=88, m=None, arm=12):
    m = m or metal(); gl = mat('LampGlass', 0xf3e7b0, 'lampglass')
    pole(h, 1.7, m)
    for zz in (h * 0.35, h * 0.7): B.cyl(m, 0, 0, 2.1, zz, zz + 1.5, 10)
    B.tube(m, (0, 0, h - 1), (0, -arm * 0.45, h + 3.5), 0.9, 6); B.tube(m, (0, -arm * 0.45, h + 3.5), (0, -arm, h + 4), 0.9, 6)
    B.cyl(m, 0, -arm, 5.0, h, h + 2.2, 4, 1.0, 1.2)
    B.box(gl, -3.2, -arm - 3.2, h - 7.5, 3.2, -arm + 3.2, h)
    B.box(m, -3.8, -arm - 3.8, h - 8.4, 3.8, -arm + 3.8, h - 7.4)

def bench():
    wd = mat('BenchWood', 0xa8763f, 'wood'); mt = metal()
    for sx in (-23, 23):
        B.tube(mt, (sx, -12.5, 0), (sx, -12.5, 11), 1.1, 8); B.tube(mt, (sx, -0.5, 0), (sx, 0.5, 11), 1.1, 8)
        B.tube(mt, (sx, 0.5, 11), (sx, 4.5, 26), 1.0, 8); B.box(mt, sx - 1, -14, 10, sx + 1, 1, 11.2)
        B.tube(mt, (sx, -12, 11), (sx, -11.8, 17), 0.8, 6); B.tube(mt, (sx, -12.8, 17.2), (sx, 0.5, 18.5), 0.9, 6)
    for i in range(4):
        y0 = -13.8 + i * 3.8; B.box(wd, -26, y0, 11.2, 26, y0 + 2.5, 12.8, 1.08 if i % 2 else 0.9, bevel=0.35)
    B.box(mt, -24, -13.5, 10.6, 24, 0, 11.0, 0.7)
    for i in range(3):
        z0 = 14.5 + i * 3.7; y0 = 1 + (z0 - 12) * 0.27; B.box(wd, -26, y0, z0, 26, y0 + 1.6, z0 + 2.9, R.uniform(0.92, 1.08), bevel=0.3)

def traffic():
    mt = mat('SignalPole', 0x5f646c, 'metal'); bx = mat('SignalBox', 0x26292e, 'metal')
    pole(96, 2.0, mt)
    B.tube(mt, (0, 0, 92), (0, -30, 93), 1.2, 8)
    B.box(bx, -11, -33, 86, 11, -29, 95, 1.0, bevel=0.5)
    for k, (nm, hx, rp) in enumerate([('LightR', 0xe0453a, 'roofr'), ('LightY', 0xf2c34a, 'gold'), ('LightG', 0x3fbf6a, 'green')]):
        B.box(mat(nm, hx, rp), -8.6 + k * 7, -33.6, 88.4, -5.4 + k * 7, -33.0, 92.6, 1.15 if k == 0 else 0.8)
    B.box(mt, -2, -2, 40, 2, 2, 54, 1.0)                                                      # 보행 신호 상자
    B.box(mat('Walk', 0x3fbf6a, 'green'), -1.4, -2.3, 42, 1.4, -2.0, 52)

def sign(kind):
    pole(66, 1.0, mat('SignPole', 0x8d9099, 'stone'), base=False)
    if kind == 'stop':
        red = mat('SignRed', 0xd8402c, 'roofr'); n = 8; r = 10
        pts = [(r * math.cos(math.pi / 8 + 2 * math.pi * i / n), r * math.sin(math.pi / 8 + 2 * math.pi * i / n)) for i in range(n)]
        B.quad(red, [(x, -1.3, 70 + z) for x, z in pts]); B.quad(red, [(x, -0.6, 70 + z) for x, z in reversed(pts)], 0.8)
        B.box(white(), -6.5, -1.6, 68.6, 6.5, -1.3, 71.4)
    elif kind == 'warn':
        y = mat('SignYellow', 0xf2c34a, 'gold'); k = mat('SignInk', 0x2a2a30, 'metal')
        tri = lambda r, d, m, t=1.0: B.quad(m, [(0, d, 70 + r * 0.9), (-r, d, 70 - r * 0.6), (r, d, 70 - r * 0.6)], t)
        tri(12, -1.0, k); tri(10, -1.3, y); B.box(k, -0.8, -1.5, 66, 0.8, -1.3, 73); B.box(k, -0.8, -1.5, 64.2, 0.8, -1.3, 65.4)
    else:
        bl = mat('SignBlue', 0x3f77c8, 'roofb')
        B.box(bl, -11, -1.4, 62, 11, -0.4, 76, 1.0, bevel=0.3); B.box(white(), -8, -1.6, 68, 8, -1.4, 70)
        B.quad(white(), [(4, -1.65, 72), (8, -1.65, 69), (4, -1.65, 66)])

def bin_(mesh=False):
    if mesh:
        mt = mat('BinWire', 0x7a808c, 'metal'); inn = mat('BinBag', 0x2e3138, 'metal')
        B.cyl(inn, 0, 0, 7.2, 1, 22, 12)
        for i in range(16):
            a_ = 2 * math.pi * i / 16; B.tube(mt, (7.8 * math.cos(a_), 7.8 * math.sin(a_), 0), (8.4 * math.cos(a_), 8.4 * math.sin(a_), 24), 0.45, 4)
        for z in (2, 12, 23.5): B.cyl(mt, 0, 0, 8.6, z, z + 1, 16)
    else:
        g = mat('BinGreen', 0x3f7a58, 'pine')
        B.cyl(g, 0, 0, 8, 0, 22, 14, 1.0, 8.6); B.cyl(g, 0, 0, 9.2, 22, 24.5, 14, 1.12, 8.4)
        B.box(mat('BinSlot', 0x22262c, 'metal'), -4, -9, 17, 4, -8.2, 20)

def hydrant():
    r = mat('Hydrant', 0xd8402c, 'roofr')
    B.cyl(r, 0, 0, 5, 0, 2, 10); B.cyl(r, 0, 0, 3.6, 2, 17, 10); B.cyl(r, 0, 0, 4.4, 17, 19, 10); B.cyl(r, 0, 0, 3.2, 19, 22, 10, 1.0, 1.2)
    for sx in (-1, 1): B.tube(r, (sx * 3, 0, 13), (sx * 6.2, 0, 13), 1.5, 8)
    B.tube(r, (0, -3, 11), (0, -6, 11), 1.8, 8)

def pot():
    tc = mat('Pot', 0xb5653f, 'brick'); lf = mat('Leaf', 0x4f9a4a, 'leaf', True); fl = mat('FlowerP', 0xf29bb8, 'pink')
    B.cyl(tc, 0, 0, 5.5, 0, 12, 12, 1.0, 7.5); B.cyl(tc, 0, 0, 8, 12, 14, 12, 1.1)
    B.cyl(mat('Soil', 0x6f6352, 'soil'), 0, 0, 7, 13.5, 14.2, 12)
    for (x, y, z, r) in [(0, 0, 18, 6), (-4, 1, 16.5, 4.5), (4, -1, 16.5, 4.5)]:
        B.blob(lf, (x, y, z), r * 0.8, 2); B.leaves(lf, (x, y, z), r, int(r * r * 3), (2.6, 1.5))
    for i in range(7):
        x, y = R.uniform(-5, 5), R.uniform(-4, 3); z = 20 + R.uniform(-1, 2)
        B.box(fl, x - 1.1, y - 1.1, z, x + 1.1, y + 1.1, z + 1.2, R.uniform(0.9, 1.1), bevel=0.2)

def aboard():
    wd = mat('BoardFrame', 0x8a5a30, 'wood'); bd = mat('Board', 0x2c3a34, 'pine')
    for s_ in (-1, 1):
        y0 = s_ * 0.5; dz = 26; lean = 4.5 * s_
        B.quad(bd, [(-8, y0, 0), (8, y0, 0), (8, lean, dz), (-8, lean, dz)], 1.0 if s_ < 0 else 0.8)
        for x in (-8.6, 8.6): B.tube(wd, (x, y0 - s_ * 0.3, 0), (x, lean, dz), 0.8, 6)
    B.tube(wd, (-8.6, -4.5, 26), (8.6, -4.5, 26), 0.8, 6)
    for i, w in enumerate((10, 8, 11, 6)):
        z = 20 - i * 4.4; t = (z / 26) * -4.5
        B.box(white(), -w / 2, t - 0.6, z, w / 2, t - 0.3, z + 1.5, 0.95)

def crate():
    b = mat('Crate', 0x3f77c8, 'roofb'); ice = mat('Ice', 0xe6f3fa, 'white')
    for k, (dz, dx) in enumerate([(0, 0), (9, 1.5)]):
        B.box(b, -15 + dx, -9, dz, 15 + dx, 9, dz + 8.5, 1.0 if k else 0.92)
        for x in (-10, -3, 4, 11): B.box(mat('CrateDark', 0x2b4f8a, 'roofb'), x + dx, -9.3, dz + 2, x + 2.5 + dx, -9, dz + 6.5)
    B.box(ice, -13.5 + 1.5, -7.5, 17.4, 13.5 + 1.5, 7.5, 17.8)
    for i in range(5):
        x = -10 + i * 5 + 1.5; B.blob(mat('Fish', 0x9aa6b2, 'stone'), (x, R.uniform(-3, 3), 18.4), 2.2, 1, 1.0, 0.4, 0.1)

def vending():
    r = mat('Vend', 0xc8402a, 'roofr'); gl = mat('VendGlass', 0x5d8fb2, 'glass')
    B.box(r, -13, -9, 0, 13, 9, 50, 1.0, bevel=0.6)
    B.box(gl, -10, -9.3, 22, 7, -9.0, 46)
    cans = [mat('CanY', 0xf2c34a, 'gold'), mat('CanW', 0xf4f1e8, 'white'), mat('CanB', 0x3f77c8, 'roofb'), mat('CanG', 0x3fbf6a, 'green')]
    for row in range(4):
        for col in range(5):
            x = -8.5 + col * 3.2; z = 24.5 + row * 5.6
            B.box(cans[(row + col) % 4], x, -9.6, z, x + 2.2, -9.3, z + 3.6)
    B.box(white(), 8.5, -9.4, 30, 11.5, -9.1, 40); B.box(mat('VendSlot', 0x22262c, 'metal'), -9, -9.4, 6, 7, -9.1, 12)

def bollard():
    s = mat('Bollard', 0x9a9ca3, 'stone')
    B.cyl(s, 0, 0, 3.6, 0, 15, 12, 1.0, 3.2); B.blob(s, (0, 0, 15), 3.2, 2, 1.0, 0.7, 0.02)
    B.cyl(mat('BollardBand', 0xf2c34a, 'gold'), 0, 0, 3.55, 10, 12, 12)

def netpile():
    n = mat('Net', 0x3f7f6a, 'net', True); fl = mat('Float', 0xe0703a, 'autumn')
    for (x, y, z, r) in [(0, 0, 4, 9), (-8, 1, 3, 6.5), (8, -1, 3, 6.5), (2, 3, 7, 6)]:
        B.blob(n, (x, y, z), r, 2, R.uniform(0.85, 1.1), 0.55, 0.2)
        B.leaves(n, (x, y, z), r * 0.9, int(r * r * 2), (3.5, 0.6))
    for i in range(6): B.blob(fl, (R.uniform(-12, 12), R.uniform(-5, 5), R.uniform(5, 9)), 1.7, 1)

def buoys():
    cols = [mat('BuoyO', 0xe0703a, 'autumn'), mat('BuoyW', 0xf2efe6, 'white')]
    for i, (x, y, z) in enumerate([(-7, 0, 5), (2, -1, 5), (10, 1, 5), (-3, 4, 12), (6, 3, 12), (1, 1, 18)]):
        B.blob(cols[i % 2], (x, y, z), 5.2, 2, R.uniform(0.9, 1.08), 1.0, 0.03)

def fence():
    w = mat('Fence', 0xb7a58a, 'pave')
    for x in range(-30, 31, 10): B.box(w, x - 1.2, -1.2, 0, x + 1.2, 1.2, 18, 1.0, bevel=0.3)
    for z in (6, 14): B.box(w, -32, -0.8, z, 32, 0.8, z + 2.2, 0.95)

def boulder(wet=False):
    s = mat('RockWet' if wet else 'Rock', 0x5f625f if wet else 0x928c80, 'stone')
    for (x, y, z, r) in [(0, 0, 6, 10), (-6, 2, 4, 7), (7, -1, 3.5, 6.5)]:
        B.blob(s, (x, y, z), r, 2, R.uniform(0.85, 1.05), 0.65, 0.22)
    if wet:
        fm = mat('Foam', 0xe6f3fa, 'white')
        for i in range(20):
            a_ = 2 * math.pi * i / 20; rr = 15 + R.uniform(-1, 2)
            B.box(fm, rr * math.cos(a_) - 1, rr * math.sin(a_) * 0.8 - 1, 0, rr * math.cos(a_) + 1, rr * math.sin(a_) * 0.8 + 1, 0.4)

def lighthouse(h, body, bodyRamp, cap, capRamp, band=None):
    b = mat('LhBody', body, bodyRamp); c = mat('LhCap', cap, capRamp); gl = mat('LhGlass', 0xf3e7b0, 'lampglass')
    r0 = h * 0.13
    B.cyl(mat('LhBase', 0x9a9ca3, 'stone'), 0, 0, r0 + 3, 0, 3, 16)
    B.cyl(b, 0, 0, r0, 3, h * 0.78, 16, 1.0, r0 * 0.68)
    if band:
        bb = mat('LhBand', band, 'roofr')
        for f in (0.3, 0.55): B.cyl(bb, 0, 0, r0 * (1 - f * 0.32) + 0.1, h * f, h * f + h * 0.08, 16, 1.0, r0 * (1 - (f + 0.08) * 0.32) + 0.1)
    zt = h * 0.78; rt = r0 * 0.68
    B.cyl(c, 0, 0, rt + 3, zt, zt + 1.6, 16)
    for i in range(16):
        a_ = 2 * math.pi * i / 16; B.tube(c, ((rt + 2.6) * math.cos(a_), (rt + 2.6) * math.sin(a_), zt + 1.6), ((rt + 2.6) * math.cos(a_), (rt + 2.6) * math.sin(a_), zt + 4), 0.3, 4)
    B.cyl(gl, 0, 0, rt * 0.75, zt + 1.6, zt + h * 0.1, 12)
    B.cyl(c, 0, 0, rt * 0.95, zt + h * 0.1, zt + h * 0.13, 12, 1.0, 1.0)
    B.box(mat('LhDoor', 0x5a4a3a, 'door'), -2.6, -r0 - 0.3, 3, 2.6, -r0 + 0.5, 14)

def beacon():
    g = mat('BeaconG', 0x3a9a5a, 'green'); m = metal()
    B.cyl(mat('LhBase', 0x9a9ca3, 'stone'), 0, 0, 7, 0, 3, 12)
    for (sx, sy) in ((-4, -4), (4, -4), (4, 4), (-4, 4)): B.tube(g, (sx, sy, 3), (sx * 0.4, sy * 0.4, 66), 0.9, 6)
    for z in (20, 40, 58): B.cyl(g, 0, 0, 4.4 - z * 0.04, z, z + 1.2, 8)
    B.cyl(m, 0, 0, 4, 66, 68, 10); B.cyl(mat('LhGlass', 0x7fdc8a, 'green'), 0, 0, 2.6, 68, 74, 10); B.cyl(m, 0, 0, 3, 74, 75.5, 10, 1.0, 0.8)

def pavilion():
    wd = mat('PavWood', 0x8a4a2a, 'door'); rf = mat('PavRoof', 0x4a4f58, 'metal'); fl = mat('PavFloor', 0xa8763f, 'wood'); st = mat('PavStone', 0x9a9ca3, 'stone')
    B.box(st, -36, -36, 0, 36, 36, 5, 1.0, bevel=0.6); B.box(fl, -34, -34, 5, 34, 34, 7, 1.0)
    for sx in (-30, 30):
        for sy in (-30, 30): B.cyl(wd, sx, sy, 2.4, 7, 40, 10)
    for sy in (-30, 30): B.box(wd, -32, sy - 1.6, 38, 32, sy + 1.6, 42)
    for sx in (-30, 30): B.box(wd, sx - 1.6, -32, 38, sx + 1.6, 32, 42)
    # 기와 지붕 — 네 모서리가 들린 모임지붕
    E = 46; top = 62
    for k in range(4):
        a0 = k * math.pi / 2
        c = [(E * math.cos(a0 + t) * 1.41, E * math.sin(a0 + t) * 1.41) for t in (math.pi / 4, 3 * math.pi / 4)]
        B.quad(rf, [(c[0][0], c[0][1], 44), (c[1][0], c[1][1], 44), (0, 0, top)], [0.85, 1.05, 1.12, 0.92][k])
    for k in range(4):
        x, y = [(E, E), (-E, E), (-E, -E), (E, -E)][k]
        B.tube(rf, (x * 0.8, y * 0.8, 45), (x, y, 48), 1.4, 6)
    B.cyl(rf, 0, 0, 3, top - 1, top + 3, 8, 1.0, 1.5)

def pojang():
    tarp = mat('Tarp', 0xe0703a, 'autumn', True); cart = mat('Cart', 0x8a8f99, 'stone'); wd = mat('Counter', 0xa8763f, 'wood')
    B.box(cart, -40, -22, 0, 40, 22, 20, 1.0, bevel=0.5); B.box(wd, -42, -24, 20, 42, 24, 22)
    for sx in (-38, 38):
        for sy in (-20, 20): B.tube(cart, (sx, sy, 22), (sx, sy, 52), 0.9, 6)
    # 둥근 천막 지붕 · 앞으로 늘어진 자락
    n = 10
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
        y0, z0 = -26 * math.cos(a0), 52 + 12 * math.sin(a0); y1, z1 = -26 * math.cos(a1), 52 + 12 * math.sin(a1)
        B.quad(tarp, [(-44, y0, z0), (44, y0, z0), (44, y1, z1), (-44, y1, z1)], 1.0 + 0.15 * math.sin(a0) - 0.12)
    for x in range(-44, 44, 8):
        B.quad(tarp, [(x, -26.2, 52), (x + 8, -26.2, 52), (x + 8, -26.2, 46 + (2 if (x // 8) % 2 else 0)), (x, -26.2, 46 + (2 if (x // 8) % 2 else 0))], 0.82)
    B.box(mat('Lantern', 0xf2c34a, 'gold'), -3, -24, 40, 3, -20, 46)

# ── PIXEL_GRID 4(2026-12-04) — 움직이는 소품 · 채소 줄. 크기는 옛 코드 그림(아트 칸 2px)과 같은 자리를 덮게 ──

def fishtank(f):
    """가게 앞 수조 — 받침 · 유리 상자(물 · 수면) · 물고기 둘이 엇갈려 오간다(옛 그림 8칸 차례) · 물풀"""
    mt = mat('TankStand', 0x8a94a0, 'stone'); fr = metal(); wa = mat('TankWater', 0x4e9cc6, 'aqua'); sf = mat('TankTop', 0x9bd6ee, 'aqua')
    for sx in (-17, 17): B.box(mt, sx - 2, -5, 0, sx + 2, 5, 5)
    B.box(mt, -20, -6, 5, 20, 6, 7, 1.0)
    B.box(wa, -21.5, -6.5, 7, 21.5, 6.5, 26, 1.0); B.box(sf, -21.2, -6.2, 25.9, 21.2, 6.2, 26.2, 1.25)
    for (x0, x1) in ((-22, -21), (21, 22)): B.box(fr, x0, -7, 7, x1, 7, 27)
    for (y0, y1) in ((-7, -6), (6, 7)): B.box(fr, -22, y0, 26.2, 22, y1, 27.2, 1.0)          # 윗테(가장자리만 — 수면이 보이게)
    B.box(fr, -22, -7, 6.6, 22, 7, 7.6, 0.8)
    B.box(mat('TankGlint', 0xd6f0fa, 'white'), -19, -6.8, 11, -17, -6.6, 22)              # 유리 빛
    path = [0, 1, 2, 3, 4, 3, 2, 1]
    a_ = f % 8; b_ = (a_ + 3) % 8
    def fish(x, z, right, body, head, ramp):
        bm = mat('Fish' + ramp, body, ramp); hm = mat('FishEye', head, 'metal' if head < 0x404040 else 'fishor')
        B.box(bm, x, -6.9, z, x + 8, -6.7, z + 4, 1.05)
        tx = x - 2 if right else x + 8; B.box(bm, tx, -6.9, z + 1, tx + 2, -6.7, z + 3, 0.85)
        hx = x + 6 if right else x; B.box(hm, hx, -7.0, z + 2, hx + 2, -6.8, z + 4, 1.1)
    fish(-10 + path[a_] * 2, 15, a_ < 4, 0xe8a04a, 0xf6c070, 'fishor')
    fish(2 - path[b_] * 2, 11, b_ >= 4, 0xcfd6dc, 0x2a2a38, 'p_silver')
    lean = 2 if a_ in (2, 3, 4) else 0
    pl = mat('TankWeed', 0x3f8a5a, 'green')
    for (x, s_) in ((-14, 1), (14, -1)):
        B.box(pl, x, -6.8, 8, x + 2, -6.6, 12); B.box(pl, x + s_ * lean, -6.8, 12, x + 2 + s_ * lean, -6.6, 15)
    if a_ % 4 == 1: B.box(mat('TankBubble', 0xd6f0fa, 'white'), 0, -6.9, 21, 2, -6.7, 23)

def parasol(f):
    """파라솔 탁자 — 줄무늬 파라솔(16쪽) · 둥근 탁자 · 의자 둘. f 0 선 것 · 1~3 펄럭임 · 4~6 왼쪽으로 기운 펄럭임 · 7~9 오른쪽"""
    wd = mat('TableWood', 0xb98a5a, 'wood'); ch = white(); leg = mat('ChairLeg', 0xb9c0c8, 'stone'); mt = mat('ParasolPole', 0x8a8f98, 'stone')
    B.cyl(wd, 0, 0, 11, 15, 17, 14); B.cyl(wd, 0, 0, 1.6, 0, 15, 8); B.cyl(wd, 0, 0, 5, 0, 1.2, 10)
    for sx in (-19, 19):
        B.box(ch, sx - 4, -4, 9, sx + 4, 4, 11, 1.0, bevel=0.3)
        for dx in (-3, 3):
            for dy in (-3, 3): B.tube(leg, (sx + dx, dy, 0), (sx + dx, dy, 9), 0.5, 4)
        bx = sx + (4 if sx > 0 else -4); B.box(ch, bx - 1, -4, 11, bx + 1, 4, 19, 0.92)
    B.cyl(mt, 0, 0, 1.0, 17, 50, 8)
    flap = 0 if f == 0 else (f - 1) % 3 + 1
    lean = 0 if f <= 3 else (-1 if f <= 6 else 1)
    red = mat('ParasolRed', 0xd9553f, 'flagred', True); wh = mat('ParasolWhite', 0xf6f2e8, 'white', True)
    n = 16; apex = (0, 0, 54); R0 = 27
    def tilt(p):                                                     # 지붕만 기둥 꼭대기를 축으로 기운다
        if not lean: return p
        ang = math.radians(9 * lean); x, y, z = p; cz = 46
        return (x * math.cos(ang) + (z - cz) * math.sin(ang), y, cz - x * math.sin(ang) + (z - cz) * math.cos(ang))
    rim = []
    for i in range(n):
        th = 2 * math.pi * i / n
        drop = 2.2 if flap and (math.floor((i + flap * 1.0) / 1.5) % 2 == 1) else 0
        rim.append((R0 * math.cos(th), R0 * math.sin(th) * 0.95, 41 - drop))
    for i in range(n):
        p0, p1 = rim[i], rim[(i + 1) % n]
        B.quad(red if (i // 2) % 2 == 0 else wh, [tilt(apex), tilt(p0), tilt(p1)], 1.0)

def flag(color, ramp, f):
    """항구 깃발 — 장대 · 받침 · 삼색 띠 천(색 · 흰 · 색). f 0 늘어진 천 · 1~6 오른쪽으로 날리는 물결(한 바퀴) · 7~12 왼쪽으로(그림자가 빛대로 남게 따로 굽는다)"""
    pm = mat('FlagPole', 0xc9ced6, 'stone'); bs = mat('FlagBase', 0x6a6f78, 'metal'); top = mat('FlagTop', 0xe6c14b, 'gold')
    B.box(bs, -6, -4, 0, 6, 4, 3, 1.0); B.cyl(pm, 0, 0, 1.1, 3, 84, 8); B.cyl(top, 0, 0, 1.8, 84, 86.5, 8)
    cm = mat('Flag' + ramp, color, ramp, True); wm = mat('FlagWhite', 0xf6f2e8, 'white', True)
    zt = 82
    if f == 0:
        for i in range(4):                                         # 늘어진 천 — 장대에 붙어 처진다
            x0, x1 = 1.2 + i * 2, 3.2 + i * 2; zb = zt - (30 if i < 2 else 26 if i == 2 else 22)
            B.quad(cm if i != 1 else wm, [(x0, -0.3 - i * 0.4, zt), (x1, -0.3 - (i + 1) * 0.4, zt), (x1, -0.3 - (i + 1) * 0.4, zb), (x0, -0.3 - i * 0.4, zb)], 0.95)
        return
    side = -1 if f > 6 else 1; ph = ((f - 1) % 6) / 6 * math.pi * 2
    cols = 14
    def at(i):
        a_ = i / (cols - 1); t = i * 0.75 - ph
        return side * (1.2 + i * 2.1), math.sin(t) * a_ * 4.5, math.cos(t) * a_
    for i in range(cols - 1):
        x0, y0, s0 = at(i); x1, y1, s1 = at(i + 1)
        hgt = 18 if i < 11 else 16
        tint = 0.82 if s0 > 0.4 else 1.15 if s0 < -0.4 else 1.0
        for (z0, z1, m) in ((zt - 6, zt, cm), (zt - 12, zt - 6, wm), (zt - hgt, zt - 12, cm)):
            B.quad(m, [(x0, y0, z1), (x1, y1, z1), (x1, y1, z0), (x0, y0, z0)], tint)

def buoy(color, ramp, top, topRamp):
    """물에 뜬 부표 — 반쯤 잠긴 몸 · 흰 띠 · 짧은 기둥 · 꼭대기 표지 · 둘레 잔물결"""
    b = mat('Buoy' + ramp, color, ramp); w = white(); pm = mat('BuoyPole', 0x8a8f98, 'stone'); tp = mat('BuoyTop' + topRamp, top, topRamp)
    B.cyl(b, 0, 0, 8.5, 0, 4, 14, 1.0, 8.5); B.cyl(w, 0, 0, 8.6, 4, 5.6, 14, 1.0, 8.0); B.cyl(b, 0, 0, 8.0, 5.6, 9, 14, 1.0, 3.6)
    B.cyl(pm, 0, 0, 1.1, 9, 21, 6); B.box(tp, -4, -1.5, 21, 4, 1.5, 27, 1.0, bevel=0.3)
    fm = mat('Ripple', 0xd6ecf5, 'white')
    for (x0, x1, y) in ((-14, -9, -9), (9, 14, -9), (-4, 4, -12)): B.box(fm, x0, y - 0.6, 0, x1, y + 0.6, 0.3)

def vegrow():
    """텃밭 채소 한 줄(타일 한 칸 폭) — 두둑 · 잎 뭉치 여섯"""
    so = mat('Ridge', 0x9a7748, 'soil')
    B.box(so, -31, -5, 0, 31, 5, 3.5, 1.0, bevel=0.8)
    leafs = [mat('VegA', 0x5aa552, 'leaf', True), mat('VegB', 0x7cbd5f, 'leaflight', True), mat('VegC', 0x3f8a52, 'leafdark', True)]
    rr = random.Random(23)
    for i in range(6):
        x = -25 + i * 10; k = rr.random(); lf = leafs[0 if k < 0.5 else 1 if k < 0.8 else 2]
        B.blob(lf, (x, 0, 7), 3.6, 2, 1.0, 0.8, 0.12); B.leaves(lf, (x, 0, 7.5), 4.2, 22, (2.6, 1.4))
        if k > 0.9: B.blob(mat('VegFruit', 0xd9553f, 'flagred'), (x + 1.5, -2, 8), 1.4, 1)

def tetrapod(pose):
    """PIXEL_GRID 5 — 테트라포드(네 발 콘크리트 블록). 다리 넷 = 정사면체 꼭짓점 쪽 · 굴러 놓인 자세 `pose`마다 다르게 돌린다.
    한 덩이 폭 약 44px(사람 56px보다 조금 작게 — 옛 무늬 블록 28px보다 크게). 방파제 피복 칸에 겹겹이 찍힌다(SeamlessChunks)"""
    cm = mat('Tetra', 0xb2b4b0, 'stone')
    rr = random.Random(1000 + pose)
    ax_, ay_, az_ = rr.uniform(0, 2 * math.pi), rr.uniform(0, 2 * math.pi), rr.uniform(0, 2 * math.pi)
    def rot(v):
        x, y, z = v
        y, z = y * math.cos(ax_) - z * math.sin(ax_), y * math.sin(ax_) + z * math.cos(ax_)
        x, z = x * math.cos(ay_) + z * math.sin(ay_), -x * math.sin(ay_) + z * math.cos(ay_)
        x, y = x * math.cos(az_) - y * math.sin(az_), x * math.sin(az_) + y * math.cos(az_)
        return (x, y, z)
    dirs = [rot(v) for v in ((1, 1, 1), (1, -1, -1), (-1, 1, -1), (-1, -1, 1))]
    L = 15.0
    ends = []
    for d in dirs:
        n = math.sqrt(sum(c * c for c in d)); ends.append(tuple(c / n * L for c in d))
    zmin = min(e[2] for e in ends)
    c = (0, 0, -zmin + 4.0)                                   # 가장 낮은 발끝이 땅에 닿게
    for e in ends:
        tip = (c[0] + e[0], c[1] + e[1], c[2] + e[2])
        B.tube(cm, c, tip, 4.6, 8, rr.uniform(0.94, 1.06))
        B.blob(cm, tip, 3.4, 1, 1.0, 1.0, 0.02)
    B.blob(cm, c, 6.2, 2, 1.0, 1.0, 0.03)

def bwstair():
    """PIXEL_GRID 5 — 방파제 상판에서 테트라포드 단으로 내려가는 콘크리트 계단(칸 한 칸 · 높은 쪽 = 북 · 앞(남) = 낮은 쪽).
    높이 18 = 게임 층 한 단의 옆면(FACE_PX). 디딤단 여섯 · 디딤단 앞 끝은 밝게.
    PIXEL_GRID 5(5)(사용자 답 2026-12-04) — 옆 옹벽은 디딤단 경사를 따라 낮게(위 끝은 상판 · 옆 돌판과 같은 높이 —
    옆에서 넘어야 하는 벽이 아니다). 쇠 난간(기둥 셋 + 손잡이 관)은 높은 쪽 절반(상판 쪽)에만 — 「난간은 계단이 높은 쪽에」"""
    cm = mat('StairConc', 0xb9bbb6, 'stone'); wl = mat('StairWall', 0x8e9296, 'stone'); st = mat('Rail', 0x8a9098, 'metal')
    n = 6; H = 18.0; D = 60.0
    for i in range(n):
        y0 = -D / 2 + i * D / n; z = H * (i + 1) / n
        B.box(cm, -24, y0, 0, 24, y0 + D / n, z, 1.0 + (0.06 if i % 2 else 0), bevel=0.2)
    for sx in (-28, 24):                                                  # 경사 옹벽 — 디딤단 높이 + 1.5
        for i in range(n):
            y0 = -D / 2 + i * D / n; z = H * (i + 1) / n + 1.5
            B.box(wl, sx, y0, 0, sx + 4, y0 + D / n, min(H, z), 0.92)
        xs = sx + 2
        ys = (0, D / 4, D / 2 - 2)                                        # 높은 쪽 절반(상판 쪽 — 사용자 지적 2026-12-04) — 기둥 셋 · 손잡이
        tops = []
        for y in ys:
            zb = H * ((y + D / 2) / D) + 1.5; tops.append((xs, y, zb + 12))
            B.tube(st, (xs, y, zb), (xs, y, zb + 12), 0.7, 6)
        B.tube(st, tops[0], tops[-1], 0.8, 6)
        B.tube(st, (xs, ys[0], tops[0][2] - 6), (xs, ys[-1], tops[-1][2] - 6), 0.5, 6)

def bwsign():
    """PIXEL_GRID 5(5) — 방파제 입구 위험 표지판(사용자 답 「수영 금지 · 방파제 위험 아이콘 + 설명글 · 상호작용하면 팝업」).
    기둥 둘 + 흰 판(빨간 테) · 그림 둘(빨간 고리 — 수영하는 사람 + 빗금 / 테트라포드 + 느낌표) · 설명글 자리는 회색 줄(글자는 [F] 팝업)"""
    pm = mat('SignPole', 0x8d9099, 'stone'); wh = white(); rd = mat('SignRed', 0xd8402c, 'roofr'); ink = mat('SignInk', 0x2a2a30, 'metal')
    bl = mat('SignWave', 0x3f77c8, 'roofb'); gy = mat('SignText', 0x9aa0a8, 'stone')
    for x in (-19, 17):
        B.box(pm, x, -1, 0, x + 2, 1, 62, 1.0)
    B.box(rd, -24, -1.6, 28, 24, -0.4, 64, 1.0, bevel=0.3)
    B.box(wh, -23, -1.8, 29, 23, -1.6, 63, 1.0)
    def ring(cx, cz, r=9.0):
        for i in range(24):
            a0 = 2 * math.pi * i / 24; a1 = 2 * math.pi * (i + 1) / 24
            B.quad(rd, [(cx + r * math.cos(a0), -1.9, cz + r * math.sin(a0)), (cx + r * math.cos(a1), -1.9, cz + r * math.sin(a1)),
                        (cx + (r - 2) * math.cos(a1), -1.9, cz + (r - 2) * math.sin(a1)), (cx + (r - 2) * math.cos(a0), -1.9, cz + (r - 2) * math.sin(a0))])
    def pix(cx, cz, rows, m):
        h = len(rows) * 2; w = len(rows[0]) * 2
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch == '#': B.box(m, cx - w / 2 + i * 2, -2.0, cz + h / 2 - (j + 1) * 2, cx - w / 2 + i * 2 + 2, -1.9, cz + h / 2 - j * 2, 1.0)
    ring(-11, 50); ring(11, 50)
    pix(-11, 51.5, ['...##', '.###.', '#.#..'], ink)                                                   # 수영하는 사람(머리 · 팔)
    pix(-11, 46.5, ['#.#.#', '.#.#.'], bl)                                                             # 물결
    B.quad(rd, [(-16.6, -2.1, 55.0), (-15.4, -2.1, 56.2), (-5.4, -2.1, 45.0), (-6.6, -2.1, 43.8)])                     # 빗금
    pix(11, 50, ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'], ink)                                   # 테트라포드
    for z, w in ((38.5, 17), (35, 13), (31.5, 15)): B.box(gy, -19, -1.9, z, -19 + w * 2, -1.8, z + 1.2, 1.0)  # 설명글 줄

def ybarrier():
    """PIXEL_GRID 7 — 차량 추락 방지턱(사용자 사진 — 노란 콘크리트 블록 · 흰 띠). 블록 하나(길이 26 · 폭 9 · 높이 16) — 게임이 변을 따라 띄엄띄엄 놓는다"""
    yl = mat('BarrierYellow', 0xf2c234, 'gold'); wb = white()
    B.box(yl, -13, -4.5, 0, 13, 4.5, 16, 1.0, bevel=0.8)
    B.box(wb, -13.2, -4.7, 6.5, 13.2, 4.7, 9.5, 1.0)

def ladder():
    """PIXEL_GRID 7 — 안벽에서 물로 내려가는 쇠 사다리(위 손잡이 고리 둘 + 안벽 앞면을 타고 내려가는 두 줄 · 디딤봉)"""
    st = mat('Ladder', 0x8a9098, 'metal')
    for x in (-6, 6):
        B.tube(st, (x, 2, 10), (x, -3, 10), 0.9, 6); B.tube(st, (x, -3, 10), (x, -3, -26), 0.9, 6)
    for z in range(-24, 8, 6): B.tube(st, (-6, -3, z), (6, -3, z), 0.7, 6)

def qstair_cut(flat, sw, n, D):
    """PIXEL_GRID 7 → 357(2) — 항구 안벽 끝을 깎아 그 안에 넣은 V자 계단(사용자 지적 2026-12-04 — 「계단 아래 하중은 뭘로 받쳐주는데?」 ·
    「바로 위 블럭 끝부분에 배치 … 뒤 블럭 안에 식립된 느낌」). 양 끝 상판 높이에서 가운데로 한 단씩 내려와 물 높이 평지 디딤판에서 만난다.
    단마다 안벽 바닥까지 통짜 콘크리트(벽이 하중을 받는다) · 난간 없음 · 파낸 자리 뒷벽.
    flat = 가운데 디딤판 반폭 · sw = 한쪽 계단 폭 · n = 한쪽 단 수 · D = 파 넣은 깊이(뭍 쪽).
    원점 = 안벽 윗변 가운데(상판 높이 z = 0 · y = 0이 물가 변 · +y가 뭍 쪽). 안벽 앞면 높이 = 게임 물가 옆면(18px)."""
    cm = mat('QStair', 0xb3b0a6, 'stone'); sh = mat('QStairShade', 0x7d7a71, 'x_7d7a71'); wt = mat('QStairWet', 0x4c584b, 'net')
    bk = mat('QStairBack', 0x8e8b82, 'x_8e8b82')
    H = 18 / 0.94; W = flat + sw; step = sw / n
    for side in (-1, 1):
        for i in range(n):
            x0 = side * (W - i * step); x1 = side * (W - (i + 1) * step)
            z = -H * (i + 1) / (n + 1)
            lo, hi = min(x0, x1), max(x0, x1)
            B.box(cm, lo, 0, -H - 3, hi, D, z, 1.0)                                    # 디딤단 — 안벽 바닥까지 통짜
            B.box(sh, lo, -0.3, -H - 3, hi, 0.2, z - 1.6, 1.0)                         # 앞면(물 쪽 벽면) 그늘
    B.box(cm, -flat, 0, -H - 3, flat, D, -H + 1.0, 1.0)                                # 물 높이 평지 디딤판(가운데)
    B.box(wt, -flat, -0.3, -H - 3, flat, 0.2, -H + 0.2, 1.0)                           # 젖은 아랫단(물이끼)
    B.box(bk, -W, D, -H - 3, W, D + 3, 0, 1.0)                                         # 파낸 자리 뒷벽(뭍 쪽 — 앞에서 보인다)
    for sx in (-1, 1):                                                                 # 양 끝 옆벽(상판 높이 테)
        B.box(bk, sx * W - (1.5 if sx > 0 else 0), 0, -H / (n + 1), sx * W + (0 if sx > 0 else 1.5), D + 3, 0, 1.0)

def pontoon():
    """MOTION_FX 2(2026-12-04) — 부잔교(사용자 답 「항구 안벽 · OSM 부두 끝 · 올라가 낚시 · 물때로 높이 · 파고에 출렁 · 작은 배 계류」).
    세 칸 길이(192) × 폭 52. 원점 = 데크 가운데 물 높이(z = 0). 검은 부력체 위에 철 틀 · 판재 데크 · 긴 변 고무 방현재 ·
    네 귀 계선 고리 · 동쪽 끝 구명환."""
    fl = mat('Float', 0x2b3036, 'x_2b3036'); fr = mat('PontoonFrame', 0x8d939a, 'metal'); wd = mat('Deck', 0xa48d70, 'wood')
    rb = mat('Fender', 0x1f2226, 'x_1f2226'); cl = mat('Cleat', 0x5a6068, 'metal')
    L, W = 96, 26
    for i in range(8):                                                           # 부력체 — 물 위로 드러난 윗부분
        x0 = -L + 2 + i * 24; B.box(fl, x0, -W + 3, -1, x0 + 21, W - 3, 4.5, 1.0, bevel=0.8)
    B.box(fr, -L, -W, 4.5, L, W, 6.0, 1.0)                                       # 철 틀
    for i in range(int(2 * L / 6)):                                              # 판재(폭 방향) — 6px마다 한 장 · 결 다르게
        x0 = -L + 1 + i * 6; B.box(wd, x0, -W + 1.5, 6.0, x0 + 5.0, W - 1.5, 7.2, R.uniform(0.9, 1.1))
    for sy in (-1, 1):                                                           # 긴 변 고무 방현재
        B.box(rb, -L - 1, sy * W - (2.5 if sy > 0 else 0), 2.0, L + 1, sy * W + (0 if sy > 0 else 2.5), 6.5, 1.0)
    for sx in (-1, 1):
        for sy in (-1, 1):                                                       # 네 귀 계선 고리
            B.cyl(cl, sx * (L - 6), sy * (W - 5), 1.8, 7.2, 10.0, 8)
            B.box(cl, sx * (L - 6) - 3, sy * (W - 5) - 1, 9.4, sx * (L - 6) + 3, sy * (W - 5) + 1, 10.6, 1.0)
    rg = mat('RingBuoy', 0xe0703a, 'autumn'); wt = white()                       # 동쪽 끝 구명환 걸이
    B.tube(cl, (L - 12, W - 8, 7.2), (L - 12, W - 8, 24), 0.9, 6)
    for k in range(12):
        a0 = k / 12 * math.tau; a1 = (k + 1) / 12 * math.tau; m = rg if k % 3 else wt
        B.tube(m, (L - 12 + 6 * math.cos(a0), W - 9.5, 17 + 6 * math.sin(a0)), (L - 12 + 6 * math.cos(a1), W - 9.5, 17 + 6 * math.sin(a1)), 1.6, 6)

def gangway(k, north=False):
    """MOTION_FX 2 — 안벽에서 부잔교로 내려가는 연결 다리(알루미늄 · 양쪽 난간). 원점 = 안벽 윗변 가운데(z = 0) — 남쪽(아래)으로 내려간다.
    칸 k(0 ~ 4) = 물이 빠진 만큼 아래 끝이 3px씩 더 내려간다(게임이 물때로 칸을 고른다). 위 끝은 안벽 위에 걸친다."""
    al = mat('Gangway', 0xb8bec6, 'metal'); tr_ = mat('GangTread', 0x7d848c, 'x_7d848c')
    zTop = 0.0; zBot = -(12 + 3 * k) / 0.94; y0, y1 = 8.0, -70.0; Wd = 9.0
    if north: y0, y1 = -8.0, 70.0                                                # 북쪽 안벽(바다가 위) — 위로 내려간다
    def zAt(y): return zTop + (zBot - zTop) * (y0 - y) / (y0 - y1)
    n = 14; sg = -1 if north else 1
    for i in range(n):                                                           # 디딤판(미끄럼 막이 줄)
        ya = y0 - (y0 - y1) * i / n; yb = y0 - (y0 - y1) * (i + 1) / n
        B.box(tr_ if i % 2 else al, -Wd, min(ya, yb), min(zAt(ya), zAt(yb)) - 1.0, Wd, max(ya, yb), max(zAt(ya), zAt(yb)), 1.0)
    for sx in (-1, 1):                                                           # 양쪽 난간(기둥 + 손잡이)
        for yy in (y0 - 2 * sg, (y0 + y1) / 2, y1 + 2 * sg): B.tube(al, (sx * Wd, yy, zAt(yy)), (sx * Wd, yy, zAt(yy) + 14), 0.7, 6)
        B.tube(al, (sx * Wd, y0 - 2 * sg, zAt(y0 - 2 * sg) + 14), (sx * Wd, y1 + 2 * sg, zAt(y1 + 2 * sg) + 14), 0.8, 6)
        B.tube(al, (sx * Wd, y0 - 2 * sg, zAt(y0 - 2 * sg) + 7), (sx * Wd, y1 + 2 * sg, zAt(y1 + 2 * sg) + 7), 0.6, 6)

# ── 386 — 홈타운 마당 소품(우물 · 바닷가 데크 · 우편함 · 출조 버스 정류장). 원점 = 발자국 가운데 ──
def well():
    """돌 우물 — 둥근 돌담(돌 결) · 안쪽 검은 물 · 나무 기둥 둘 위 작은 맞배 지붕 · 도르래 대 · 줄 · 테두리에 얹은 두레박"""
    st_ = mat('WellStone', 0x9a948a, 'stone'); dk = mat('WellStoneD', 0x7c776e, 'x_7c776e'); wd = mat('WellWood', 0x8a5a34, 'wood')
    rf = mat('WellRoof', 0x8a5a34, 'wood'); wt = mat('WellWater', 0x1d2a33, 'x_1d2a33')
    R0, R1, Hh = 13.0, 9.5, 12.0
    B.cyl(st_, 0, 0, R0, 0, Hh, 18, 1.0, R0)                                     # 바깥 돌담
    for row in range(3):                                                         # 돌 결 — 어두운 줄눈 돌(앞쪽 반만 보인다)
        for i in range(9):
            t = math.pi * (1.05 + i / 9 * 0.9) + (0.17 if row % 2 else 0); z0 = 0.6 + row * 3.9
            x, y = (R0 + 0.15) * math.cos(t), (R0 + 0.15) * math.sin(t)
            B.box(dk, x - 1.6, y - 0.5, z0, x + 1.6, y + 0.5, z0 + 0.7, 1.0)
    B.cyl(mat('WellCap', 0xb5b0a6, 'pave'), 0, 0, R0 + 0.6, Hh, Hh + 1.6, 18, 1.0, R0 + 0.6)
    B.cyl(wt, 0, 0, R1, Hh + 1.4, Hh + 1.7, 18, 1.0, R1)                          # 안쪽 물(테두리 바로 아래 검게)
    for sx in (-1, 1): B.box(wd, sx * (R0 - 1) - 1.4, -1.4, Hh, sx * (R0 - 1) + 1.4, 1.4, Hh + 26, 1.0)
    B.tube(wd, (-(R0 + 1), 0, Hh + 20), (R0 + 1, 0, Hh + 20), 1.3, 8)             # 도르래 대
    B.tube(mat('Rope', 0xc9b48a, 'sand'), (2, 0, Hh + 20), (2, 0, Hh + 6), 0.4, 4)
    for sy in (-1, 1):                                                           # 작은 맞배 지붕(나무 널 — 널마다 어두운 이음)
        B.quad(rf, [(-(R0 + 3), sy * 9, Hh + 24), (R0 + 3, sy * 9, Hh + 24), (R0 + 3, 0, Hh + 31), (-(R0 + 3), 0, Hh + 31)], 1.08 if sy < 0 else 0.8)
        for x in range(-int(R0) - 1, int(R0) + 3, 4):
            d_ = 0.3 * sy
            B.quad(mat('WellRoofD', 0x6a4a2a, 'x_6a4a2a'), [(x, sy * 9 + d_, Hh + 24.2), (x + 0.9, sy * 9 + d_, Hh + 24.2), (x + 0.9, d_, Hh + 31.2), (x, d_, Hh + 31.2)], 1.0)
    B.box(mat('WellRidge', 0x5a4636, 'x_5a4636'), -(R0 + 3), -1, Hh + 30.4, R0 + 3, 1, Hh + 31.6, 1.0)
    bk = mat('Bucket', 0x7b4a2a, 'door')                                         # 두레박(테두리 앞에 얹음)
    B.cyl(bk, -6, -R0 + 1.5, 3.2, Hh + 1.6, Hh + 7, 10, 1.0, 3.6)
    B.cyl(mat('BucketBand', 0x3a3f47, 'metal'), -6, -R0 + 1.5, 3.7, Hh + 5, Hh + 5.8, 10)

def deck():
    """바닷가 나무 데크(선착장) — 발자국 100 × 20(홈타운 5칸 × 1칸). 판재 · 물속 기둥 · 바다 쪽 끝 계선주 · 밧줄 사리 · 낮은 사다리"""
    wd = mat('DeckWood', 0xa48d70, 'wood'); wdd = mat('DeckWoodD', 0x7d6a52, 'x_7d6a52'); po = mat('DeckPost', 0x5a4636, 'x_5a4636')
    L, W, Z = 50.0, 10.0, 5.0
    for i in range(int(2 * L / 5)):                                              # 판재(가로 방향 5px마다 · 결 다르게)
        x0 = -L + i * 5; B.box(wd if i % 4 else wdd, x0 + 0.3, -W, Z - 1.4, x0 + 4.7, W, Z, R.uniform(0.9, 1.1))
    for sy in (-1, 1): B.box(wdd, -L, sy * W - (0.8 if sy > 0 else 0), Z - 3.2, L, sy * W + (0 if sy > 0 else 0.8), Z - 1.4, 1.0)   # 긴 변 띠장
    for x in (-L + 2, -L + 26, -L + 52, L - 22):                                 # 기둥(물속까지)
        for sy in (-1, 1): B.cyl(po, x, sy * (W - 1.5), 1.6, -12, Z + (3 if x < -L + 5 else 0), 8)
    B.cyl(mat('Bitt', 0x3a3f47, 'metal'), -L + 6, 0, 2.4, Z, Z + 5, 10, 1.0, 2.0)  # 바다 쪽 끝 계선주
    B.cyl(mat('BittTop', 0x5a6068, 'metal'), -L + 6, 0, 3.2, Z + 5, Z + 6.2, 10)
    rope = mat('Rope', 0xc9b48a, 'sand')
    for k in range(3): B.cyl(rope, -L + 16, 4, 4.2 - k * 1.1, Z + k * 0.7, Z + k * 0.7 + 0.8, 12, 1.0, 4.2 - k * 1.1)   # 밧줄 사리
    lad = mat('Ladder', 0x6a6f78, 'metal')                                        # 바다 쪽 끝 낮은 사다리(물로 내려감)
    for sy in (-3.5, 3.5): B.box(lad, -L - 1.6, sy - 0.6, -10, -L - 0.6, sy + 0.6, Z + 3, 1.0)
    for z in (-6, -2, 2): B.box(lad, -L - 1.8, -3.5, z, -L - 0.4, 3.5, z + 0.8, 1.0)

def mailbox():
    """집 앞 우편함 — 기둥 위 녹색 철함(둥근 지붕 · 앞 투입구). 깃발은 게임이 따로 그린다(편지가 있으면 올라간다)"""
    gp = mat('MailPost', 0x6a4a2a, 'wood'); bx = mat('MailBox', 0x3f7f5a, 'green'); mt = metal()
    B.box(gp, -1.4, -1.4, 0, 1.4, 1.4, 18, 1.0)
    B.box(gp, -4, -4, 17, 4, 4, 18.6, 1.0)                                        # 받침판
    B.box(bx, -7.5, -6, 18.6, 7.5, 6, 25, 1.0, bevel=0.5)
    B.tube(bx, (0, -6, 25), (0, 6, 25), 7.5, 16)                                  # 둥근 지붕(통 반쪽)
    B.box(mt, -4, -7.9, 20.5, 4, -6, 21.6, 1.0)                                   # 앞 투입구
    B.box(mat('MailPlate', 0xf2efe6, 'white'), -3, -6.6, 22.8, 3, -6.2, 24.4, 1.0) # 이름판

def busstop():
    """시골 버스 정류장 — 파란 둥근 표지 기둥 · 시간표 판 · 나무 긴 의자(지붕 없음)"""
    pl = mat('StopPole', 0x8a8f98, 'stone'); bl = mat('StopSign', 0x2f5fb0, 'roofb'); wt = white()
    B.cyl(pl, 12, 0, 1.4, 0, 46, 8)
    B.cyl(bl, 12, -1.6, 7, 40, 41.2, 18, 1.0, 7)                                  # 둥근 판(앞 · 기둥 위)
    B.tube(bl, (12, -1.0, 40.6), (12, -2.6, 40.6), 7, 18)
    B.tube(wt, (12, -2.7, 40.6), (12, -2.9, 40.6), 4.6, 16)                      # 흰 테 안 버스 자리
    B.tube(bl, (12, -3.0, 40.6), (12, -3.1, 40.6), 3.4, 14)
    B.box(wt, 9, -1.8, 22, 15, -1.4, 32, 1.0)                                     # 시간표 판
    for z in (24, 26.5, 29): B.box(mat('StopText', 0x5a5f68, 'metal'), 10, -2.0, z, 14, -1.8, z + 0.8, 1.0)
    wd = mat('BenchWood', 0xa8763f, 'wood')                                       # 긴 의자
    for sx in (-14, 2): B.box(metal(), sx, -4, 0, sx + 1.6, 2, 9, 1.0)
    for i in range(3): B.box(wd, -16, -4 + i * 2.2, 9, 5, -2.4 + i * 2.2, 10.4, 1.05 if i % 2 else 0.92, bevel=0.3)
    B.box(wd, -16, 2, 11, 5, 3.4, 18, 1.0, bevel=0.3)

MODELS = {
    'lamp': lambda: lamp(88), 'lamp2': lambda: lamp(80, mat('Bronze', 0x5a5148, 'bronze'), 9), 'bench': bench, 'traffic': traffic,
    'sign_stop': lambda: sign('stop'), 'sign_warn': lambda: sign('warn'), 'sign_blue': lambda: sign('blue'),
    'trash': lambda: bin_(False), 'trash2': lambda: bin_(True), 'hydrant': hydrant, 'pot': pot, 'aboard': aboard, 'crate': crate,
    'vending': vending, 'bollard': bollard, 'netpile': netpile, 'buoys': buoys, 'fence': fence,
    'boulder': lambda: boulder(False), 'searock': lambda: boulder(True),
    'lighthouse_red': lambda: lighthouse(118, 0xd8402c, 'roofr', 0xb5332a, 'roofr'),
    'lighthouse_green': lambda: lighthouse(118, 0xf0f0ec, 'white', 0x3a9a5a, 'green'),
    'lighthouse_white': lambda: lighthouse(118, 0xf0f0ec, 'white', 0x6a6f76, 'metal'),
    'lighthouse_major': lambda: lighthouse(176, 0xf0f0ec, 'white', 0x6a6f76, 'metal', 0xd8402c),
    'beacon_green': beacon, 'pavilion': pavilion, 'pojang': pojang,
    'fishtank': lambda: fishtank(a.frame), 'parasol': lambda: parasol(a.frame),
    'flag': lambda: flag(0xd9553f, 'flagred', a.frame), 'flag_b': lambda: flag(0x3f77c8, 'flagblue', a.frame), 'flag_y': lambda: flag(0xe6b83a, 'flagyel', a.frame),
    'buoy': lambda: buoy(0xe0703a, 'autumn', 0xd8402c, 'roofr'), 'buoy_y': lambda: buoy(0xe6c14b, 'gold', 0x3a9a5a, 'green'),
    'vegrow': vegrow, 'tetrapod': lambda: tetrapod(a.frame), 'bwstair': bwstair, 'bwsign': bwsign, 'ybarrier': ybarrier, 'ladder': ladder, 'qstair': lambda: qstair_cut(4, 28, 5, 12), 'qstair_wide': lambda: qstair_cut(32, 64, 6, 64),
    'pontoon': pontoon, 'gangway': lambda: gangway(a.frame), 'gangway_n': lambda: gangway(a.frame, True),
    'well': well, 'deck': deck, 'mailbox': mailbox, 'busstop': busstop,
}
TILT = {'buoy': [-10, 0, 10], 'buoy_y': [-10, 0, 10]}                 # 뜬 부표 — 칸 0 왼쪽 · 1 선 것 · 2 오른쪽으로 기운다
MODELS[a.id]()
tilt = math.radians(TILT[a.id][a.frame]) if a.id in TILT else 0
for ob in B.build(sc): ob.rotation_euler = (0, tilt, math.radians(a.yaw))   # 세로축 둘레 +Y 회전 = 꼭대기가 동(오른쪽)으로
C.finish(sc, a.out, a.name or a.id, list(M.values()), ss=4)
