"""PIXEL_GRID 3(2026-12-04) — 달리는 차 · 운항하는 배를 3D로 세운다(옛 2px 복셀 모형 `StackArt.carModel` · `boatModel`을 대신한다).

실행(bpy 모듈 파이썬): python vehicles.py --out <폴더> --id <모습 id> [--yaw 도] [--name 이름]
  id = car_<kind>_<paint>[_taxi][_<cargo>] (kind: sedan · compact · van · truck / cargo: boxes · net)
       boat_<길이>_<폭>_<선체 색>_<바닥 칠>_<조타실 자리 %>[_nolamp]
놓는 점(원점) = 차 · 배 한가운데 바닥. 1 단위 = 게임 화면 1px. 앞(전조등 · 이물) = 북쪽(+Y, 화면 위).
`--yaw`는 세로축을 돌린다 — 굽는 쪽이 각도 16개(22.5도씩, 시계 방향 = 음수 yaw)를 준다. 빛 · 카메라는 그대로(밝은 쪽 = 늘 왼쪽 위).
치수는 옛 그림과 같다(아트 칸 × 2) — 가장 작은 차도 캐릭터(56px)보다 길다(R8).
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--name', default=None)
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sc = C.reset(); R = random.Random(hash(a.id) & 0xffff); B = C.MeshBuilder(11)
M = {}
def mat(name, hex_, ramp, double=False):
    if name not in M: M[name] = C.Mat(name, hex_, ramp, double)
    return M[name]

# 칠 색 — 게임의 `VehicleArt` 표와 같은 값(램프는 pixelize.py PAL의 p_*)
PAINTS = {
    'white': (0xe9e9e4, 'p_white'), 'silver': (0xb4bac2, 'p_silver'), 'graphite': (0x4b505b, 'p_graphite'), 'black': (0x2f323a, 'p_black'),
    'navy': (0x2f4f80, 'p_navy'), 'red': (0xb5403a, 'p_red'), 'green': (0x3d7a5a, 'p_green'), 'blue': (0x2f66b0, 'p_blue'), 'taxi': (0xe08a2e, 'p_taxi'),
}

def xprism(m, prof, x0, x1, tint=1.0):
    """옆모습(y, z) 다각형(반시계)을 x0 → x1로 민 덩어리(차체 · 객실).
    면마다 밝기를 조금 달리한다 — 윗면은 밝게 · 동쪽 끝면 · 아래를 보는 면은 어둡게(빛 = 왼쪽 위 · 칠 색 하나로도 덩어리가 읽히게)"""
    n = len(prof)
    B._face(m, [(x1, y, z) for y, z in prof], tint * 0.84)      # 동쪽(빛 반대)
    B._face(m, [(x0, y, z) for y, z in reversed(prof)], tint * 1.04)
    for i in range(n):
        (ya, za), (yb, zb) = prof[i], prof[(i + 1) % n]
        dy, dz = yb - ya, zb - za; ln = math.hypot(dy, dz) or 1
        ny, nz = dz / ln, -dy / ln                               # 바깥 법선
        k = 0.9 + 0.22 * max(0.0, nz) - 0.12 * max(0.0, -nz) - 0.04 * max(0.0, -ny)
        B._face(m, [(x0, ya, za), (x0, yb, zb), (x1, yb, zb), (x1, ya, za)], tint * k)

def wheel(x, y, r=5.5, w=4.5):
    tire = mat('Tire', 0x24262b, 'tire'); hub = mat('Hub', 0x8a9098, 'stone')
    s = 1 if x > 0 else -1
    B.tube(tire, (x - s * w, y, r), (x, y, r), r, 10)
    B.tube(hub, (x - s * 0.2, y, r), (x + s * 0.3, y, r), r * 0.45, 8)

# 차종 치수 — 길이 L · 폭 W(옛 그림 아트 칸 × 2) · 차체 윗면 · 객실 옆모습(앞 유리 밑 → 앞 유리 위 → 뒷유리 위 → 뒷유리 밑) · 지붕 높이
CARS = {
    'sedan':   dict(L=72, W=36, body=12, cab=(15, 7, -15, -22), roof=22),
    'compact': dict(L=56, W=32, body=11, cab=(11, 4, -15, -18), roof=21),
    'van':     dict(L=76, W=36, body=12, cab=(26, 19, -36, -37), roof=27),
    'truck':   dict(L=80, W=36, body=12, cab=(36, 30, 17, 16), roof=26),
}

def car(kind, paint, taxi=False, cargo=None):
    sp = CARS[kind]; L, W = sp['L'], sp['W']; hw = W / 2 - 1; hl = L / 2
    hexp, rp = PAINTS[paint]
    body = mat('Paint', hexp, rp); trim = mat('Trim', 0x2a2d34, 'tire'); glass = mat('Glass', 0x2c3a48, 'glass')
    lamp = mat('Lamp', 0xfff0b0, 'lampglass'); tail = mat('Tail', 0xc8322e, 'camellia')
    bz = sp['body']
    # 바퀴 넷 — 앞 · 뒤 차축
    for wy in (hl - 13, -hl + 13): wheel(-hw + 1, wy); wheel(hw - 1, wy)
    # 차체 — 옆모습: 앞뒤 끝을 비스듬히 깎은 판(범퍼 둥근 맛)
    xprism(body, [(-hl, 4), (hl, 4), (hl, bz - 3), (hl - 3, bz), (-hl + 3, bz), (-hl, bz - 3)], -hw, hw)
    B.box(trim, -hw + 1, hl - 0.6, 3, hw - 1, hl + 0.6, 6)                    # 앞 범퍼
    B.box(trim, -hw + 1, -hl - 0.6, 3, hw - 1, -hl + 0.6, 6)                  # 뒤 범퍼
    for sx in (-1, 1):
        B.box(lamp, sx * (hw - 7) - 3, hl - 0.5, 7, sx * (hw - 7) + 3, hl + 0.7, 9.5)
        B.box(tail, sx * (hw - 6) - 3, -hl - 0.7, 7, sx * (hw - 6) + 3, -hl + 0.5, 9.5)
    f0, f1, r1, r0 = sp['cab']; rz = sp['roof']; ci = 2.5                      # 객실은 차체보다 한 뼘 안쪽
    if kind == 'truck':
        # 1톤 트럭 — 객실(앞) + 짐칸(뒤)
        xprism(body, [(f1 - 14, bz), (f0, bz), (f1, rz), (f1 - 14, rz)], -hw + 1, hw - 1)
        xprism(glass, [(f0 - 0.6, bz + 3), (f0 + 0.6, bz + 3), (f1 + 0.6, rz - 1), (f1 - 0.6, rz - 1)], -hw + 3, hw - 3)
        B.box(glass, -hw + 0.6, f1 - 10, bz + 4, -hw + 1.2, f1 - 2, rz - 2); B.box(glass, hw - 1.2, f1 - 10, bz + 4, hw - 0.6, f1 - 2, rz - 2)
        B.box(mat('Roof', hexp, rp), -hw + 1, f1 - 14, rz, hw - 1, f1 + 0.5, rz + 1)
        bed = mat('Bed', 0x8b9097, 'stone'); y0, y1 = -hl + 1, f1 - 15
        B.box(bed, -hw + 1, y0, bz, hw - 1, y1, bz + 0.6)
        for x0, x1 in ((-hw, -hw + 1.4), (hw - 1.4, hw)): B.box(body, x0, y0, bz, x1, y1, bz + 6)
        B.box(body, -hw, y0 - 1.2, bz, hw, y0, bz + 6); B.box(body, -hw, y1, bz, hw, y1 + 1.2, bz + 7)
        if cargo == 'boxes':
            tones = [(0xeef2f4, 'white'), (0xeef2f4, 'white'), (0x3f7fc0, 'roofb'), (0xe0b23a, 'gold')]
            k = 0
            yy = y0 + 2
            while yy + 9 <= y1 - 1:
                for bx in (-hw + 3, 2):
                    hx, rr = tones[(k * 7 + len(paint)) % len(tones)]; k += 1
                    h = 4 if k % 3 == 0 else 6
                    B.box(mat(f'Box{rr}', hx, rr), bx, yy, bz + 0.6, bx + hw - 5, yy + 8.5, bz + 0.6 + h, 0.95 + 0.1 * (k % 2))
                yy += 10
        elif cargo == 'net':
            net = mat('Net', 0x3f7a58, 'net')
            for i in range(9):
                cx = R.uniform(-hw + 6, hw - 6); cy = R.uniform(y0 + 6, y1 - 6)
                B.blob(net, (cx, cy, bz + 2), R.uniform(4.5, 7), 1, R.uniform(0.85, 1.1), squash=0.55, jitter=0.18)
            buoy = mat('Buoy', 0xe86a3a, 'orange')
            B.blob(buoy, (-hw + 6, y0 + 6, bz + 3), 2.6, 1); B.blob(buoy, (hw - 6, y1 - 5, bz + 3), 2.4, 1)
        return
    # 승용 · 소형 · 승합 — 유리 객실 + 칠 지붕 · 기둥
    xprism(glass, [(r0, bz), (f0, bz), (f1, rz), (r1, rz)], -hw + ci, hw - ci)
    roof = mat('Roof', hexp, rp)
    B.box(roof, -hw + ci, r1 + 1, rz, hw - ci, f1 - 1, rz + 1.2, 1.0, bevel=0.6)
    for sx in (-1, 1):                                                       # 가운데 기둥(B필러)
        xm = sx * (hw - ci) - (0.8 if sx > 0 else 0)
        B.box(roof, xm, (f1 + r1) / 2 - 1.2, bz, xm + 0.8, (f1 + r1) / 2 + 1.2, rz)
    if kind == 'van':                                                        # 승합 — 지붕 가로대
        for sx in (-1, 1): B.box(trim, sx * 7 - 0.8, r1 + 4, rz + 1.2, sx * 7 + 0.8, f1 - 4, rz + 2.2)
    if taxi:
        B.box(mat('TaxiSign', 0xf7d65a, 'yellow'), -4, (f1 + r1) / 2 - 2, rz + 1.2, 4, (f1 + r1) / 2 + 2, rz + 4, 1.0, bevel=0.5)

def boat(L, Wb, hull_hex, keel_hex=0x9a3a30, house=0.4, lamps=True):
    """연안 채낚기 어선 — 이물 뾰족 · 고물 평평 · 조타실 · 돛대 · 집어등 줄 · 그물 더미(옛 `boatModel`과 같은 구성)"""
    ramp_of = {0x2f66b0: 'p_blue', 0xe8eef2: 'white', 0xb5403a: 'p_red', 0x9a3a30: 'roofr', 0x3a3f4a: 'p_graphite'}
    hull = mat('Hull', hull_hex, ramp_of.get(hull_hex, 'white')); white = mat('Bulwark', 0xe8eef2, 'white')
    keel = mat('Keel', keel_hex, ramp_of.get(keel_hex, 'roofr')); deck = mat('Deck', 0xc9a878, 'wood'); glass = mat('Glass', 0x2c3a48, 'glass')
    hl = L / 2
    def half(y):
        t = (hl - y) / L                                                     # 0 = 이물(+Y) · 1 = 고물
        bow = min(1, math.sqrt(max(0.0, t) / 0.34)); stern = 1 - (t - 0.92) * 2.2 if t > 0.92 else 1
        return (Wb / 2) * max(0.08, bow) * stern
    ys = [hl - i * L / 24 for i in range(25)]
    pts = [(half(y), y) for y in ys]
    poly = [(x, y) for x, y in pts] + [(-x, y) for x, y in reversed(pts)]
    poly = list(reversed(poly))                                             # 반시계
    B.prism(keel, [(x * 0.95, y) for x, y in poly], 0, 3)                  # 물에 잠기는 칠은 물 위 한 뼘만(운항 중 수면 아래는 그리지 않는다)
    B.prism(hull, poly, 3, 12)
    B.prism(deck, [(x * 0.86, y * 0.98) for x, y in poly], 12, 12.5)
    for i in range(len(pts) - 1):                                           # 뱃전(불워크) — 둘레 낮은 벽
        for sx in (-1, 1):
            (xa, ya), (xb, yb) = pts[i], pts[i + 1]
            B.quad(white, [(sx * xa, ya, 12), (sx * xb, yb, 12), (sx * xb, yb, 15), (sx * xa, ya, 15)], 1.0)
    h0 = hl - L * house; hlen = L * 0.2; hx = Wb / 2 - 4
    B.box(white, -hx, h0 - hlen, 12.5, hx, h0, 26)                            # 조타실
    B.box(glass, -hx - 0.3, h0 - hlen + 2, 20, hx + 0.3, h0 + 0.3, 23.5)
    B.box(mat('HouseRoof', 0xdfe5ea, 'white'), -hx - 1.5, h0 - hlen - 1.5, 26, hx + 1.5, h0 + 1.5, 27.5, 1.0, bevel=0.5)
    B.box(mat('Radar', 0x9aa0ac, 'stone'), -2, h0 - 6, 27.5, 2, h0 - 2, 30)
    my = hl - L * 0.3; mast = mat('Mast', 0x8a6a48, 'wood')
    B.tube(mast, (0, my, 12), (0, my, 56), 1.1, 6); B.tube(mast, (-10, my, 50), (10, my, 50), 0.7, 6)
    if lamps:
        lampm = mat('FishLamp', 0xfff0b0, 'lampglass')
        for ey, ez in ((hl - 6, 20), (-hl + 8, 22)):
            n = max(2, round(abs(ey - my) / 9))
            for k in range(1, n + 1):
                t = k / (n + 1); y = my + (ey - my) * t; z = 50 + (ez - 50) * t - math.sin(t * math.pi) * 4
                B.blob(lampm, (0, y, z), 1.4, 1)
    net = mat('Net', 0x3f7a58, 'net')
    for i in range(6):
        B.blob(net, (R.uniform(-Wb / 2 + 7, Wb / 2 - 7), R.uniform(-hl + L * 0.12, -hl + L * 0.3), 14), R.uniform(3.5, 5.5), 1, squash=0.5, jitter=0.2)
    buoy = mat('Buoy', 0xe86a3a, 'orange')
    B.blob(buoy, (-Wb / 2 + 5, -hl + L * 0.34, 14), 2.2, 1); B.blob(buoy, (Wb / 2 - 5, -hl + L * 0.1, 14), 2.2, 1)

parts = a.id.split('_')
if parts[0] == 'car':
    kind, paint = parts[1], parts[2]
    car(kind, paint, taxi='taxi' in parts[3:], cargo=next((p for p in parts[3:] if p in ('boxes', 'net')), None))
elif parts[0] == 'boat':
    # boat_<길이>_<폭>_<선체 색>_<바닥 칠>_<조타실 자리 %>[_nolamp]
    boat(int(parts[1]), int(parts[2]), int(parts[3], 16), int(parts[4], 16), int(parts[5]) / 100, lamps='nolamp' not in parts)
else:
    sys.exit('모르는 id: ' + a.id)
for ob in B.build(sc): ob.rotation_euler = (0, 0, math.radians(a.yaw))
C.finish(sc, a.out, a.name or a.id, list(M.values()), ss=4)
