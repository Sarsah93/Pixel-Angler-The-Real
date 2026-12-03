"""349 게임 반영 ② — 게임의 길가 · 물가 소품을 3D로 세운다.

실행(bpy 모듈 파이썬): python props.py --out <폴더> --id <소품 id> [--yaw 도] [--name 이름]
놓는 점(원점) = 바닥 가운데. 1 단위 = 게임 화면 1px. 앞(벤치가 앉는 쪽 · 가로등 팔 · 표지 판 · 자판기 앞면) = 남쪽(−Y, 화면 아래).
`--yaw`로 세로축을 돌린다 — 바라보는 쪽이 있는 소품은 0 · 90 · 180 · 270(남 · 동 · 북 · 서), 둥근 것은 다양성용.
움직이는 소품(파라솔 · 깃발 · 뜬 부표 · 수조 · 배)과 큰 구조물(시장 지붕 · 문 · 채소 줄)은 아직 코드 그림이다.
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--name', default=None)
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
}
MODELS[a.id]()
for ob in B.build(sc): ob.rotation_euler = (0, 0, math.radians(a.yaw))
C.finish(sc, a.out, a.name or a.id, list(M.values()), ss=4)
