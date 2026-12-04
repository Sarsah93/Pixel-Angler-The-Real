"""356차 — 바닷가 들꽃 8종의 3D 포기(꽃핀 · 봉오리 · 잎만 · 꺾인 모습 — 동백은 나무 · 잎만 나무 · 떨어진 꽃).

실행(bpy 모듈 파이썬): python wildflowers.py --out <폴더> --id <종>_<모습>
  종: haedanghwa · gaetmekkot · wonchuri · suguk · haeguk · gujeolcho · yuchae · dongbaek
  모습: bloom · bud · leaf · picked (동백: tree · tree_bare · bloom(땅에 떨어진 꽃))
1 단위 = 게임 화면 1px · 원점 = 포기 밑동(땅). 크기는 캐릭터(56px)의 무릎 ~ 허벅지(355 「절반」 결정 — 꽃 포기 20 ~ 30px).
같은 씨앗이면 같은 모양 — 모습만 꽃 · 봉오리를 바꾼다(잎은 그대로라 꺾고 다시 피어도 같은 포기로 읽힌다).
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
from mathutils import Vector

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--yaw', type=float, default=0)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sp, look = args.id.rsplit('_', 1) if not args.id.endswith('tree_bare') else (args.id[:-10], 'tree_bare')

sc = C.reset()
SEED = {'haedanghwa': 11, 'gaetmekkot': 12, 'wonchuri': 13, 'suguk': 14, 'haeguk': 15, 'gujeolcho': 16, 'yuchae': 17, 'dongbaek': 18}[sp]
R = random.Random(SEED)
B = C.MeshBuilder(SEED)
leaf = C.Mat('FlLeaf', 0x3f7f31, 'leaf', True)
inner = C.Mat('FlLeafInner', 0x1d3b16, 'leafdark')
stem = C.Mat('FlStem', 0x4f8a3a, 'leaflight')
bud = C.Mat('FlBud', 0x8ac060, 'budgreen')
center = C.Mat('FlCenter', 0xf2d24a, 'gold')
mats = [leaf, inner, stem, bud, center]
FLOWER = {
    'haedanghwa': ('FlRose', 0xe0457a, 'rose'), 'gaetmekkot': ('FlPink', 0xf2a8c6, 'pink'), 'wonchuri': ('FlOrange', 0xf08a24, 'orange'),
    'suguk': ('FlHydr', 0x7f9be8, 'hydrangea'), 'haeguk': ('FlLav', 0xb6a0e0, 'lavender'), 'gujeolcho': ('FlWhite', 0xf4f0ec, 'white'),
    'yuchae': ('FlYellow', 0xf4d43a, 'yellow'), 'dongbaek': ('FlRed', 0xd42a3a, 'camellia'),
}
fl = C.Mat(*FLOWER[sp]); mats.append(fl)
bark = C.Mat('Bark', 0x6e5846, 'bark'); mats.append(bark)
OPEN = look == 'bloom'
BUD = look == 'bud'
PICKED = look == 'picked'

def daisy(c, r, petals=8, tilt=0.0):
    """들국화 · 해당화 · 동백 — 가운데 둘레에 꽃잎(작은 판) + 노란 가운데"""
    x, y, z = c
    pr = max(0.55, r * 0.42)
    for i in range(petals):
        a = 2 * math.pi * i / petals + R.uniform(-0.15, 0.15)
        px, py = x + r * 0.62 * math.cos(a), y + r * 0.62 * math.sin(a) * 0.9
        B.box(fl, px - pr, py - pr, z - 0.3 + tilt * math.cos(a), px + pr, py + pr, z + 0.35 + tilt * math.cos(a), R.uniform(0.9, 1.1), bevel=pr * 0.3)
    cr = max(0.5, r * 0.32)
    B.box(center, x - cr, y - cr, z + 0.1, x + cr, y + cr, z + 0.1 + cr)

def budknob(c, r, mat=None):
    B.blob(mat or bud, c, r, 1, R.uniform(0.9, 1.1), 1.3, 0.05)

def stems(base, n, h0, h1, spread, lean=0.25):
    """땅에서 갈라진 줄기 끝 자리"""
    tips = []
    for i in range(n):
        a = 2 * math.pi * i / n + R.uniform(-0.3, 0.3); d = R.uniform(0.6, 1.0) * spread
        bx, by = base[0] + d * math.cos(a) * 0.5, base[1] + d * math.sin(a) * 0.5
        h = R.uniform(h0, h1)
        tx, ty = base[0] + d * math.cos(a) + R.uniform(-lean, lean) * h * 0.2, base[1] + d * math.sin(a) * 0.8
        B.tube(stem, (bx, by, 0), (tx, ty, h), 0.42, 4)
        tips.append(Vector((tx, ty, h)))
    return tips

def broken(tips):
    """꺾인 모습 — 꽃대 끝이 비고 꺾인 자리에 짧은 줄기만"""
    for t in tips:
        B.tube(stem, (t.x, t.y, t.z - 1.6), (t.x + 0.4, t.y, t.z - 0.4), 0.4, 4)

def bush(cx, cy, cz, r, n=5, dens=3.2, size=(2.4, 1.5)):
    for k in range(n):
        a = 2 * math.pi * k / n + R.uniform(-0.3, 0.3); rr = r * (0.55 if k else 0)
        c = Vector((cx + rr * math.cos(a), cy + rr * math.sin(a) * 0.8, cz + R.uniform(-1, 1.2) - rr * 0.25))
        q = r * R.uniform(0.55, 0.7)
        B.blob(inner, (c.x, c.y, c.z), q * 0.8, 2)
        B.leaves(leaf, (c.x, c.y, c.z), q, int(q * q * dens) + 6, size)

def surface_points(cx, cy, cz, rx, ry, rz, n, top=0.15):
    """덤불 겉면(위쪽 반) 위 점 — 꽃 · 봉오리를 얹는 자리"""
    pts = []
    for i in range(n):
        z = R.uniform(top, 1.0); ph = R.uniform(0, 2 * math.pi); s = math.sqrt(1 - z * z)
        pts.append(Vector((cx + rx * s * math.cos(ph), cy + ry * s * math.sin(ph), cz + rz * z)))
    return pts

# ─────────────────────────────────────────────

if sp == 'haedanghwa':
    # 해당화 — 낮고 둥근 가시 덤불(주름진 잎) · 진분홍 다섯 꽃잎 · 노란 수술
    bush(0, 0, 8, 9.5, 6, 3.4, (2.2, 1.4))
    for p in surface_points(0, 0, 8, 8.4, 7.2, 6.4, 7, 0.0):
        if OPEN: daisy((p.x, p.y, p.z + 0.4), 2.9, 5)
        elif BUD: budknob((p.x, p.y, p.z + 0.5), 1.0, fl)
        elif PICKED: B.tube(stem, (p.x, p.y, p.z - 1), (p.x, p.y, p.z + 0.6), 0.35, 4)
elif sp == 'gaetmekkot':
    # 갯메꽃 — 모래 위를 기는 덩굴(콩팥 모양 잎이 낮게 깔림) · 연분홍 나팔꽃이 하늘을 본다
    for k in range(9):
        a = k * 2.39996; d = 2 + k * 1.15
        x, y = d * math.cos(a), d * math.sin(a) * 0.8
        B.tube(stem, (0, 0, 0.6), (x, y, 0.6), 0.35, 4)
        B.blob(inner, (x, y, 1.1), 1.6, 1, 1.0, 0.45)
        B.leaves(leaf, (x, y, 1.4), 2.0, 7, (2.4, 1.8), 0.0)
    for k in range(5):
        a = k * 1.3 + 0.5; d = 3 + k * 1.6
        x, y = d * math.cos(a), d * math.sin(a) * 0.8
        if OPEN:
            B.cyl(fl, x, y, 0.7, 1.4, 3.4, 8, 1.0, 2.4)          # 나팔 — 밑이 좁고 위가 넓다
            B.box(center, x - 0.5, y - 0.5, 3.3, x + 0.5, y + 0.5, 3.6)
        elif BUD: B.tube(fl, (x, y, 1.4), (x + 0.3, y, 3.4), 0.55, 5)
        elif PICKED: B.tube(stem, (x, y, 1.2), (x, y, 2.2), 0.3, 4)
elif sp == 'wonchuri':
    # 원추리 — 밑에서 활처럼 휘는 띠 잎 · 긴 꽃대 끝에 주황 나리꽃(꽃잎 여섯)
    for k in range(10):
        a = 2 * math.pi * k / 10 + R.uniform(-0.2, 0.2); L = R.uniform(9, 13)
        mid = (math.cos(a) * L * 0.45, math.sin(a) * L * 0.36, L * 0.6)
        tip = (math.cos(a) * L, math.sin(a) * L * 0.8, R.uniform(2.5, 4.5))
        B.tube(leaf, (0, 0, 0), mid, 0.75, 4); B.tube(leaf, mid, tip, 0.6, 4)
    if not (look == 'leaf'):
        tips = []
        for k in range(3):
            a = k * 2.1 + 0.4; h = R.uniform(20, 25)
            tx, ty = math.cos(a) * 3.5, math.sin(a) * 2.6
            B.tube(stem, (0, 0, 0), (tx, ty, h), 0.5, 4); tips.append(Vector((tx, ty, h)))
        for t in tips:
            if OPEN: daisy((t.x, t.y, t.z + 0.8), 3.6, 6, 0.6)
            elif BUD:
                for j in range(2): B.tube(fl, (t.x, t.y, t.z), (t.x + (j - 0.5) * 1.6, t.y, t.z + 3), 0.6, 5)
            elif PICKED: broken([t])
elif sp == 'suguk':
    # 수국 — 둥근 덤불 · 커다란 공 모양 꽃송이(작은 꽃 여럿이 뭉친 덩이)
    bush(0, 0, 9, 10.5, 6, 3.0, (3.0, 2.0))
    heads = [Vector((math.cos(a) * 6.0, math.sin(a) * 4.8, 13.5 + math.sin(a) * 1.5)) for a in (0.3, 1.55, 2.8, 4.05, 5.3)] + [Vector((0, 0, 17.5))]
    for p in heads:
        if OPEN:
            for j in range(26):
                q = Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.2, 1))).normalized() * 2.9
                B.box(fl, p.x + q.x - 0.75, p.y + q.y - 0.75, p.z + q.z - 0.4, p.x + q.x + 0.75, p.y + q.y + 0.75, p.z + q.z + 0.45, R.uniform(0.8, 1.2))
        elif BUD:
            for j in range(10):
                q = Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.2, 1))).normalized() * 2.0
                B.box(bud, p.x + q.x - 0.6, p.y + q.y - 0.6, p.z + q.z - 0.3, p.x + q.x + 0.6, p.y + q.y + 0.6, p.z + q.z + 0.4, R.uniform(0.85, 1.15))
        elif PICKED: B.tube(stem, (p.x, p.y, p.z - 2.5), (p.x, p.y, p.z - 0.8), 0.45, 4)
elif sp == 'haeguk':
    # 해국 — 바위 틈의 낮은 방석 덤불(두툼한 주걱 잎) · 연보라 들국화 여럿 · 노란 가운데
    bush(0, 0, 4.5, 8.0, 5, 3.6, (2.2, 1.6))
    for p in surface_points(0, 0, 4.5, 7.0, 5.8, 4.6, 8, 0.45):
        if OPEN: daisy((p.x, p.y, p.z + 0.9), 2.7, 10)
        elif BUD: budknob((p.x, p.y, p.z + 0.6), 0.9)
        elif PICKED: B.tube(stem, (p.x, p.y, p.z - 0.6), (p.x, p.y, p.z + 0.8), 0.32, 4)
elif sp == 'gujeolcho':
    # 구절초 — 가는 줄기 떨기(밑에 깃꼴 잎) · 줄기 끝마다 흰 들국화
    bush(0, 0, 3.0, 6.5, 4, 3.0, (2.0, 1.2))
    tips = stems((0, 0, 0), 6, 11, 19, 9.5)
    for t in tips:
        if OPEN: daisy((t.x, t.y, t.z + 0.3), 2.8, 10)
        elif BUD: budknob((t.x, t.y, t.z + 0.4), 0.9)
        elif PICKED: broken([t])
elif sp == 'yuchae':
    # 유채 — 푸른빛 잎 · 곧은 줄기 끝에 작은 노란 꽃 뭉치
    leaf = C.Mat('FlLeafB', 0x4f8a5a, 'green', True); mats.append(leaf)
    bush(0, 0, 5.0, 7.5, 4, 2.6, (3.2, 2.0))
    tips = stems((0, 0, 0), 6, 15, 24, 9.0, 0.1)
    for t in tips:
        if OPEN:
            for j in range(6):
                q = Vector((R.uniform(-1.6, 1.6), R.uniform(-1.4, 1.4), R.uniform(-1.2, 1.6)))
                B.box(fl, t.x + q.x - 0.75, t.y + q.y - 0.75, t.z + q.z - 0.3, t.x + q.x + 0.75, t.y + q.y + 0.75, t.z + q.z + 0.5, R.uniform(0.9, 1.15))
        elif BUD: B.blob(bud, (t.x, t.y, t.z + 0.6), 1.4, 1, 1.0, 1.2)
        elif PICKED: broken([t])
elif sp == 'dongbaek':
    if look in ('tree', 'tree_bare'):
        # 동백나무 — 작은 상록 나무(짙고 반질한 잎) · 철이면 붉은 꽃이 군데군데
        darkleaf = C.Mat('FlLeafD', 0x2a5e30, 'leafdark', True); mats.append(darkleaf)
        leaf = darkleaf
        for k in range(3):
            a = k * 2.1; B.tube(bark, (0, 0, -1), (math.cos(a) * 2.5, math.sin(a) * 2, 16), 2.0 - k * 0.3, 6)
        for k in range(9):
            a = k * 2.39996; rr = 0 if k == 0 else 11
            c = Vector((rr * math.cos(a), rr * math.sin(a) * 0.8, 34 + R.uniform(-6, 7) - rr * 0.35))
            q = R.uniform(9, 11.5)
            B.blob(inner, (c.x, c.y, c.z), q * 0.82, 2)
            B.leaves(darkleaf, (c.x, c.y, c.z), q, int(q * q * 3.0), (3.0, 1.8))
        if look == 'tree':
            for p in surface_points(0, 0, 32, 19, 15, 17, 16, -0.3):
                daisy((p.x, p.y, p.z), 2.3, 6)
    else:
        # 떨어진 동백꽃 — 송이째 땅에 놓인 붉은 꽃 세 송이(꽃잎 · 노란 수술)
        for k, (x, y) in enumerate([(0, 0), (4.5, 2.2), (-3.8, 2.8)]):
            daisy((x, y, 0.6), 2.6, 6, 0.4)
            B.box(fl, x - 1.4, y - 1.4, 0.0, x + 1.4, y + 1.4, 0.7, 0.85)

for ob in B.build(sc): ob.rotation_euler = (0, 0, math.radians(args.yaw))
C.finish(sc, args.out, args.id, mats, ss=4)
