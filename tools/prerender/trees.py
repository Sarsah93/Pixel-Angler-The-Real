"""348 게임 반영 ① — 게임의 나무 · 풀 소품을 3D로 세운다(종마다 · 크기마다).

실행(bpy 모듈 파이썬): python trees.py --out <폴더> --id <소품 id>
  넓은잎: tree(활엽수) · tree_m1(산 활엽수 · 짙은) · tree_m2(큰 활엽수) · streettree(가로수) · bush(둥근 나무)
  침엽수: pine(측백 · 초록) · pine2(측백 · 단풍) · pine_m(큰 소나무)
  낮은 것: tree2(관목) · shrub(덤불) · flowers(꽃 무더기)
놓는 점(원점) = 줄기 밑동. `--yaw`로 세로축만 돌려 같은 나무의 다른 각도를 굽는다(게임은 자리마다 하나를 고른다 — 숲이 되풀이되지 않게). 1 단위 = 게임 화면 1px. 굽기 순서는 README(trees.py → three_render.cjs → pixelize.py → bake_game_trees.mjs).
부위는 재질로 갈린다(줄기 Bark* · 잎 Leaf* · 바늘잎 Needle · 속 덩어리 *Inner) — 벌목 그림(그루터기 · 통나무)은 같은 뼈대에서 나중에.
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
from mathutils import Vector

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--yaw', type=float, default=0)      # 세로축으로 돌린 각(도) — 빛 · 카메라는 그대로라 명암 방향이 같다
ap.add_argument('--name', default=None)             # 내보내는 이름(기본 = id)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])

# 소품 id → (모양, 배율, 씨앗, 잎 재질 이름 · 색 · 램프)
#   배율 1 = 높이 약 110px. 큰 나무(tree)는 캐릭터(56px)의 3배 = 169px(348 사용자 결정)
SPEC = {
    'tree':       ('broad', 1.536, 7,  ('Leaf', 0x4f8f3a, 'leaf')),
    'tree_m2':    ('broad', 1.62, 33, ('Leaf', 0x5a9a3e, 'leaf')),
    'tree_m1':    ('broad', 1.36, 21, ('LeafDark', 0x3b7a36, 'leafdark')),
    'streettree': ('broad', 1.06, 41, ('Leaf', 0x58a048, 'leaf')),
    'bush':       ('round', 1.0, 5,  ('LeafLight', 0x5f9f44, 'leaflight')),
    'pine':       ('cone', 1.0, 3,  ('Needle', 0x3f7a4c, 'pine')),
    'pine2':      ('cone', 1.0, 9,  ('NeedleAutumn', 0xc98a3a, 'amber')),
    'pine_m':     ('pine', 1.0, 13, ('Needle', 0x356e44, 'pine')),
    'tree2':      ('low', 1.0, 11, ('Leaf', 0x5aa046, 'leaf')),
    'shrub':      ('shrub', 1.0, 4, ('Leaf', 0x4c8a40, 'leaf')),
    'flowers':    ('flowers', 0.5, 17, ('FlowerLeaf', 0x3f7f31, 'leaf')),
}
shape, S, seed, (LN, LHEX, LRAMP) = SPEC[args.id]
sc = C.reset(); R = random.Random(seed)
B = C.MeshBuilder(seed)
leaf = C.Mat(LN, LHEX, LRAMP, True)
inner = C.Mat(LN + 'Inner', 0x1d3b16 if 'Autumn' not in LN else 0x6a4420, 'leafdark' if 'Autumn' not in LN else 'amber')
bark = C.Mat('Bark', 0x6e5846, 'bark')
mats = [leaf, inner, bark]

def spline(p0, d, length, n, r0, r1, bend, up=0.6):
    pts = []; p = Vector(p0); d = Vector(d).normalized()
    for i in range(n + 1):
        t = i / n; pts.append((p.copy(), r0 + (r1 - r0) * t))
        d = (d + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.3, up))) * bend).normalized()
        p = p + d * (length / n)
    return pts
def limb(m, pts, sides=8):
    """곡선 뼈대를 굵기가 줄어드는 원통 마디로(마디 끝에 작은 공을 얹어 꺾인 데가 비지 않게)"""
    for (a, ra), (b, rb) in zip(pts, pts[1:]):
        B.tube(m, a, b, (ra + rb) / 2, sides)
def clump(c, r, dens=3.0, size=(3.4, 2.0), up=0.55, squash=1.0):
    B.blob(inner, (c.x, c.y, c.z - r * (1 - squash) * 0.3), r * 0.82, 2, 1.0, squash, 0.12)
    B.leaves(leaf, (c.x, c.y, c.z), r, int(r * r * dens), size, up)

def broad(round_=False):
    """넓은잎 — 느티나무형 둥근 갓(tree_broadleaf.py와 같은 뼈대 · 잎 송이)"""
    TH = (40 if not round_ else 30) * S
    trunk = spline((0, 0, -1), (0.05, 0.03, 1), TH + 1, 10, 4.6 * S, 2.6 * S, 0.06)
    limb(bark, trunk, 10)
    for k in range(5):
        a = k * 2 * math.pi / 5 + R.uniform(-0.3, 0.3)
        limb(bark, spline((0, 0, 2.2 * S), (math.cos(a), math.sin(a), -0.55), 9 * S, 5, 2.2 * S, 0.6 * S, 0.12), 6)
    top = trunk[-1][0]; tips = []
    for k in range(5):
        a = k * 2 * math.pi / 5 + R.uniform(-0.35, 0.35); z0 = TH * R.uniform(0.72, 0.98)
        base = Vector((0, 0, 0)).lerp(top, z0 / TH); base.z = z0
        el = R.uniform(0.75, 1.05)
        br = spline(base, (math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)), R.uniform(20, 26) * S, 6, 2.0 * S, 0.9 * S, 0.12)
        limb(bark, br, 6); tips.append(br[-1][0])
        for j in range(2):
            p, rr = br[R.randint(2, 5)]
            a2 = a + R.uniform(-1.1, 1.1); el2 = R.uniform(0.5, 1.2)
            sb = spline(p, (math.cos(a2) * math.cos(el2), math.sin(a2) * math.cos(el2), math.sin(el2)), R.uniform(9, 14) * S, 4, rr * 0.7, 0.5 * S, 0.15)
            limb(bark, sb, 5); tips.append(sb[-1][0])
    tips.append(top + Vector((0, 0, 6 * S)))
    centers = [(tp + Vector((0, 0, 2 * S)), R.uniform(8.5, 10.5) * S) for tp in tips]
    cz = TH + 20 * S
    RX, RY, RZ = (30 * S, 26 * S, 19 * S) if not round_ else (25 * S, 24 * S, 21 * S)
    n_s = 22
    for k in range(n_s):
        zz = 1 - 1.6 * (k + 0.5) / n_s
        if zz < -0.55: continue
        ph = k * 2.39996; rr = math.sqrt(max(0, 1 - zz * zz))
        c = Vector((rr * math.cos(ph) * RX, rr * math.sin(ph) * RY, 0)) * R.uniform(0.82, 0.95); c.z = cz + zz * RZ * R.uniform(0.85, 1.0)
        centers.append((c, R.uniform(8.0, 11.5) * S))
    for k in range(5): centers.append((Vector((R.uniform(-12, 12) * S, R.uniform(-10, 10) * S, cz + R.uniform(-6, 6) * S)), 12 * S))
    for c, r in centers: clump(c, r, 3.2, (3.9 * S, 2.2 * S))

def cone():
    """원뿔 침엽수(측백 · 편백) — 밑동이 조금 보이고, 위로 갈수록 좁아지는 바늘잎 층(층마다 아래가 그늘져 켜가 읽힌다)"""
    H = 120 * S; base = 14 * S; R0 = 23 * S
    limb(bark, spline((0, 0, -1), (0, 0, 1), H * 0.8, 8, 3.8 * S, 1.2 * S, 0.02), 8)
    tiers = 11
    for k in range(tiers):
        t = k / (tiers - 1); z = base + t * (H - base - 8 * S)
        rad = R0 * (1 - t) ** 0.62 + 2 * S                  # 불꽃 모양(아래가 꽉 차고 끝이 뾰족)
        n = max(1, int(round(rad / (4.2 * S))))
        r = max(4.2 * S, rad * 0.5)
        for i in range(n):
            a = i * 2 * math.pi / n + k * 0.9
            rr = (rad - r * 0.8) if n > 1 else 0
            c = Vector((rr * math.cos(a), rr * math.sin(a), z + R.uniform(-1, 1) * S))
            clump(c, r, 3.8, (2.4 * S, 1.2 * S), 0.25, 0.7)
        if n > 2: clump(Vector((0, 0, z + 3 * S)), r * 1.1, 3.8, (2.4 * S, 1.2 * S), 0.4, 0.75)
    clump(Vector((0, 0, H)), 3.6 * S, 3.6, (2.2 * S, 1.1 * S), 0.6)

def pine():
    """큰 소나무(적송 · 해송) — 붉은 줄기가 굽어 오르고, 위쪽 절반에서 옆으로 뻗은 가지 끝마다 납작한 솔잎 구름(층층 우산)"""
    global bark
    bark = C.Mat('BarkPine', 0x8a5a40, 'pinebark'); mats[2] = bark
    TH = 124
    trunk = spline((0, 0, -1), (0.22, 0.08, 1), TH, 12, 4.6, 1.8, 0.1, 0.9)
    limb(bark, trunk, 10)
    for k in range(4):
        a = k * 2 * math.pi / 4 + R.uniform(-0.3, 0.3)
        limb(bark, spline((0, 0, 1.6), (math.cos(a), math.sin(a), -0.6), 6, 4, 1.8, 0.5, 0.1), 6)
    pads = []
    for k in range(8):
        i = 5 + k * 7 // 8; p, rr = trunk[i]                    # 아래 가지가 길고 위로 갈수록 짧다
        a = k * 2.39996 + R.uniform(-0.25, 0.25); el = R.uniform(0.05, 0.3)
        L = R.uniform(26, 34) * (1.2 - k / 9)
        br = spline(p, (math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)), L, 5, rr * 0.5, 0.7, 0.1, 0.2)
        limb(bark, br, 5); pads.append((br[-1][0], 1.0 - k / 14))
    pads.append((trunk[-1][0] + Vector((0, 0, 3)), 0.8))
    for p, k in pads:
        for j in range(R.randint(4, 5)):                       # 구름 하나 = 옆으로 퍼진 납작한 송이 너덧(위는 볕 · 아래는 그늘)
            a = j * 1.7 + R.uniform(-0.4, 0.4); d = R.uniform(3, 9) * k
            c = p + Vector((d * math.cos(a), d * math.sin(a), R.uniform(-1, 1.5)))
            r = R.uniform(7, 9.5) * k + 1.5
            B.blob(inner, (c.x, c.y, c.z - 1.2), r * 0.85, 2, 1.0, 0.32, 0.1)
            B.leaves(leaf, (c.x, c.y, c.z), r, int(r * r * 4.0), (4.4, 0.9), 0.9)

def low():
    """관목 — 땅에서 갈라진 가는 줄기 서넛 · 둥근 잎 덩어리"""
    for k in range(3):
        a = k * 2.1 + R.uniform(-0.3, 0.3)
        limb(bark, spline((0, 0, -1), (math.cos(a) * 0.35, math.sin(a) * 0.35, 1), 22, 4, 1.6, 0.8, 0.12), 6)
    for k in range(9):
        a = k * 2.39996; rr = 9 if k else 0
        c = Vector((rr * math.cos(a), rr * math.sin(a) * 0.8, 30 + R.uniform(-5, 6) - (rr * 0.4)))
        clump(c, R.uniform(8, 10.5), 3.0, (3.2, 1.9))

def shrub():
    """덤불 — 줄기 없이 땅에서 솟은 잎 덩어리(props_block bush보다 조금 크게)"""
    for (x, y, z, r) in [(0, 5, 11, 9), (-10, 3, 8.5, 7.5), (10, 6, 8.5, 7.5), (-4, -3, 7.5, 7), (5, -2, 7.5, 7), (0, 10, 7, 6.5)]:
        B.blob(inner, (x, y, z), r * 0.85, 2); B.leaves(leaf, (x, y, z), r, int(r * r * 3.0), (3.0, 1.8))

def flowers():
    """꽃 무더기 — 잎 받침 위에 꽃잎 다섯 장 + 노란 가운데(한 무더기에 네 가지 색)
    355 — 크기는 배율 S를 따른다(사용자 「꽃 오브젝트가 너무 커」 → 절반). 꽃잎 · 가운데는 1px 아래로 사라지지 않게 하한을 둔다"""
    cols = [C.Mat('FlowerP', 0xf29bb8, 'pink'), C.Mat('FlowerY', 0xf2c34a, 'gold'), C.Mat('FlowerW', 0xf4f1e8, 'white'), C.Mat('FlowerR', 0xe8574a, 'roofr')]
    center = C.Mat('FlowerC', 0xf2d24a, 'gold'); mats.extend(cols + [center])
    k = S
    for i in range(max(6, round(14 * k))):
        x = R.uniform(-14, 14) * k; y = R.uniform(-7, 7) * k
        B.blob(leaf, (x, y, 2 * k), R.uniform(3.4, 4.6) * max(k, 0.55), 1, R.uniform(0.85, 1.1), 0.5, 0.2)
    pr = max(0.75, 1.15 * k); po = max(1.2, 2.0 * k); cr = max(0.6, 0.8 * k)
    for i in range(max(7, round(16 * k))):
        fx = R.uniform(-14, 14) * k; fy = R.uniform(-7, 7) * k; h = R.uniform(5, 9) * k
        B.tube(leaf, (fx, fy, 0), (fx + R.uniform(-0.8, 0.8) * k, fy, h), max(0.4, 0.5 * k), 4)
        m = cols[i % len(cols)]
        for pi in range(5):
            a_ = 2 * math.pi * pi / 5 + R.uniform(0, 0.4)
            cx_, cy_ = fx + po * math.cos(a_), fy + po * 0.85 * math.sin(a_)
            B.box(m, cx_ - pr, cy_ - pr, h - 0.4 * k, cx_ + pr, cy_ + pr, h + 0.45 * k + 0.2, R.uniform(0.92, 1.1), bevel=0.25 * k)
        B.box(center, fx - cr, fy - cr, h, fx + cr, fy + cr, h + cr)

{'broad': broad, 'round': lambda: broad(True), 'cone': cone, 'pine': pine, 'low': low, 'shrub': shrub, 'flowers': flowers}[shape]()
for ob in B.build(sc): ob.rotation_euler = (0, 0, math.radians(args.yaw))   # 원점(줄기 밑동) 둘레로 돈다
C.finish(sc, args.out, args.name or args.id, mats, ss=4)
