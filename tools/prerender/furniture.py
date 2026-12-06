"""363 실내 — 집 가구를 3D로 세운다(props.py와 같은 길 · 바깥 소품과 같은 카메라 · 1 단위 = 화면 1px).

실행(bpy 모듈 파이썬): python furniture.py --out <폴더> --id <가구 종류> [--yaw 도] [--name 이름] [--var 변형]
- 크기는 실제 비율이다 — 칸 하나 = 32px = 약 1m(캐릭터 키 56px ≈ 1.7m).
- 놓는 점(원점) = 가구가 차지하는 칸(footprint) 바닥의 한가운데. 앞(쓰는 쪽 · 앉는 쪽) = 남쪽(−Y, 화면 아래).
- `--yaw` 0 · 90 · 180 · 270 = 앞이 남 · 동 · 북 · 서(게임 방향 down · right · up · left).
- `--var` — 화분 `dry`(목마름) · 스탠드 `on`(불 켬).
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--name', default=None); ap.add_argument('--var', default='')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
sc = C.reset(); R = random.Random(hash(a.id) & 0xffff); B = C.MeshBuilder(11)
M = {}
def mat(name, hex_, ramp=None, double=False):
    if name not in M: M[name] = C.Mat(name, hex_, ramp or ('x_%06x' % hex_), double)
    return M[name]
wood = lambda: mat('Wood', 0xa8763f, 'wood')
dark = lambda: mat('DarkWood', 0x6a4728)
metal = lambda: mat('Metal', 0x4a4f58, 'metal')
white = lambda: mat('White', 0xf2efe6, 'white')
steel = lambda: mat('Steel', 0xb4bac2)

def legs(m, x0, y0, x1, y1, h, t=1.6):
    for x in (x0, x1 - t):
        for y in (y0, y1 - t): B.box(m, x, y, 0, x + t, y + t, h)

# ── 부엌 ──
def fridge():                                            # 0.7 × 0.65 × 1.8m
    body = mat('Fridge', 0xeef0ee, 'white'); seam = mat('FridgeSeam', 0xa9aeb2)
    B.box(body, -11, -10, 0, 11, 10, 57, bevel=0.6)
    B.box(seam, -11.2, -10.3, 38, 11.2, -9.9, 38.8)        # 냉동실 · 냉장실 이음
    for z0, z1 in ((42, 52), (14, 32)): B.box(steel(), 7.5, -10.8, z0, 8.7, -10.2, z1)   # 손잡이

def sink():                                              # 개수대 장 — 0.8 × 0.6 × 0.9m
    cab = mat('Cabinet', 0xd9cdb4); top = mat('Counter', 0x9aa0a6)
    B.box(cab, -13, -9, 0, 13, 9, 27); B.box(top, -14, -10, 27, 14, 10, 29)
    B.box(mat('Basin', 0x6f7880), -9, -6, 26, 9, 5, 29.2)          # 개수대 구멍
    B.tube(steel(), (0, 7, 29), (0, 7, 36), 0.8, 6); B.tube(steel(), (0, 7, 36), (0, 2, 35), 0.7, 6)   # 수도꼭지
    for x in (-12, 1): B.box(mat('CabDoor', 0xcbbd9f), x, -9.3, 3, x + 11, -9, 24)
    for x in (-2, 3): B.box(steel(), x, -9.6, 18, x + 0.9, -9.2, 22)

def stove():                                             # 가스레인지 붙은 조리대 — 1.6 × 0.6 × 0.9m
    cab = mat('Cabinet', 0xd9cdb4); top = mat('Counter', 0x9aa0a6); hob = mat('Hob', 0x2a2c30)
    B.box(cab, -28, -9, 0, 28, 9, 27); B.box(top, -29, -10, 27, 29, 10, 29)
    B.box(hob, -20, -7, 29, 20, 7, 30)
    for cx in (-10, 10):
        B.cyl(mat('Burner', 0x5a5d63), cx, 0, 4.2, 30, 30.8, 12)
        B.cyl(mat('Flame', 0x3b4048), cx, 0, 2.0, 30.8, 31.4, 10)
    for x in (-27, -13, 1, 15): B.box(mat('CabDoor', 0xcbbd9f), x, -9.3, 3, x + 12, -9, 24)
    for k in range(4): B.cyl(mat('Knob', 0x30333a), -12 + k * 8, -9.6, 1.0, 25, 26.4, 8)

# ── 침실 ──
def bed():                                               # 1.4 × 2.0m — 머리맡 = 북쪽(뒤)
    fr = wood(); mt = mat('Mattress', 0xefe6d6, 'white'); quilt = mat('Quilt', 0x8a3a34); foot = mat('QuiltFoot', 0x3a6ea5)
    pillow = mat('Pillow', 0xf2e2c8)
    B.box(fr, -23, -31, 0, 23, 31, 9)
    B.box(fr, -23, 28, 0, 23, 31, 24, bevel=0.4)            # 머리판
    B.box(mt, -21.5, -29.5, 9, 21.5, 28, 14)
    B.box(quilt, -22.2, -30.2, 13.2, 22.2, 14, 16.4, bevel=1.2)
    B.box(foot, -22.4, -30.4, 13.6, 22.4, -20, 16.8, bevel=0.8)   # 발치 이불단
    for sx in (-10.5, 10.5): B.box(pillow, sx - 8.5, 17, 14, sx + 8.5, 26.5, 18.5, bevel=1.4)

def stand():                                             # 협탁 + 스탠드
    B.box(wood(), -8, -7, 0, 8, 7, 16, bevel=0.3)
    B.box(dark(), -6.5, -7.3, 9, 6.5, -7, 13); B.box(mat('Brass', 0xd9a832, 'gold'), -1, -7.6, 10.6, 1, -7.2, 11.4)
    B.cyl(mat('LampBase', 0x5a5148, 'bronze'), 0, 1, 2.4, 16, 17, 10)
    B.tube(mat('LampBase', 0x5a5148, 'bronze'), (0, 1, 17), (0, 1, 26), 0.6, 6)
    shade = mat('ShadeOn', 0xffe9a8, 'lampglass') if a.var == 'on' else mat('Shade', 0xe8dcc0)
    B.cyl(shade, 0, 1, 5.0, 24, 31, 12, 1.0, 3.4)

def wardrobe():                                          # 옷장 1.0 × 0.55 × 1.9m
    B.box(wood(), -15, -8, 0, 15, 8, 60, bevel=0.4); B.box(dark(), -15.6, -8.6, 59, 15.6, 8.6, 62)
    for x in (-14, 0.6): B.box(mat('WDoor', 0x9a6a36), x, -8.3, 3, x + 13.4, -8, 57)
    for x in (-1.6, 1.0): B.box(mat('Brass', 0xd9a832, 'gold'), x, -8.7, 28, x + 0.8, -8.2, 34)
    B.box(dark(), -15, -8, 0, 15, 8, 2.4)

# ── 거실 ──
def island():                                            # 식탁 1.6 × 0.8m
    legs(dark(), -24, -11, 24, 11, 22, 1.8); B.box(wood(), -26, -13, 22, 26, 13, 24.5, bevel=0.5)

def chair():                                             # 등받이 = 북쪽(뒤) · 앉는 쪽 = 남쪽
    w = wood(); legs(dark(), -7, -7, 7, 7, 14, 1.3); B.box(w, -7.6, -7.6, 14, 7.6, 7.6, 15.6, bevel=0.3)
    for x in (-6.8, 5.5): B.box(dark(), x, 5.5, 15.6, x + 1.3, 6.8, 30)
    for z in (21, 26): B.box(w, -6.8, 5.4, z, 6.8, 6.9, z + 2.4)

def sofa():                                              # 2인 소파 1.7 × 0.8m — 등받이 = 북쪽
    cloth = mat('Sofa', 0x7a5aa0, 'violet'); cush = mat('SofaCushion', 0x9277bd)
    B.box(cloth, -27, -12, 2, 27, 12, 11, bevel=0.8)
    B.box(cloth, -27, 5, 2, 27, 12, 28, bevel=1.2)           # 등받이
    for sx in (-1, 1): B.box(cloth, sx * 27 - (5 if sx > 0 else 0), -12, 2, sx * 27 + (5 if sx < 0 else 0), 12, 18, bevel=1.0)  # 팔걸이
    for sx in (-11, 11): B.box(cush, sx - 10.5, -11, 11, sx + 10.5, 5, 15, bevel=1.0)
    legs(dark(), -26, -11, 26, 11, 2.2, 1.6)

def rug():                                               # 러그 2.8 × 1.8m — 바닥에 깐다
    B.box(mat('Rug', 0x2f7a50), -44, -29, 0, 44, 29, 0.9)
    B.box(mat('RugBorder', 0xe8d8a8), -44, -29, 0.9, 44, -27, 1.0); B.box(mat('RugBorder', 0xe8d8a8), -44, 27, 0.9, 44, 29, 1.0)
    B.box(mat('RugBorder', 0xe8d8a8), -44, -29, 0.9, -42, 29, 1.0); B.box(mat('RugBorder', 0xe8d8a8), 42, -29, 0.9, 44, 29, 1.0)
    B.box(mat('RugIn', 0x3a8a5e), -36, -21, 0.9, 36, 21, 1.0)

def shelf():                                             # 낮은 수납 선반 1.6 × 0.4 × 0.8m
    B.box(wood(), -26, -6, 0, 26, 6, 25, bevel=0.3)
    B.box(mat('ShelfIn', 0x5a3c22), -24.5, -6.2, 2, 24.5, 4, 11); B.box(mat('ShelfIn', 0x5a3c22), -24.5, -6.2, 13, 24.5, 4, 23)
    books = [0xb04a3a, 0x3a6ea5, 0x3f9e63, 0xc2913a, 0x8a5aa8, 0xd9cdb4]
    for i, col in enumerate(books):
        x = -23 + i * 4.2; B.box(mat('Book%d' % i, col), x, -5, 13, x + 3.6, 3, 13 + 7 + (i % 3) * 1.2)
    B.box(mat('Box', 0x8a9aa8), 6, -5.5, 2, 16, 3, 9); B.box(mat('Basket', 0xc9a26a, 'cut'), -22, -5.5, 2, -8, 3, 8)

def plant():                                             # 화분 — 목마르면 잎이 처지고 누렇다
    pot = mat('Pot', 0xb06a40); B.cyl(pot, 0, 0, 5.2, 0, 9, 12, 1.0, 6.4); B.cyl(mat('Soil', 0x5a3c22, 'soil'), 0, 0, 5.8, 8.6, 9.2, 12)
    leaf = mat('PlantDry', 0xb5a24a) if a.var == 'dry' else mat('Leaf', 0x4f8f3a, 'leaf', True)
    droop = 0.55 if a.var == 'dry' else 1.0
    for i in range(9):
        ang = i * 2 * math.pi / 9 + R.uniform(-0.2, 0.2); L = R.uniform(7, 10)
        tip = (math.cos(ang) * L * 0.8, math.sin(ang) * L * 0.6, 9 + L * droop * R.uniform(0.8, 1.3))
        B.tube(mat('Stem', 0x3f6f2e), (0, 0, 9), (tip[0] * 0.5, tip[1] * 0.5, (9 + tip[2]) / 2), 0.4, 4)
        B.blob(leaf, tip, 2.4, 1, squash=0.6)

def vase():                                              # 꽃병 받침 + 빈 꽃병(꽃은 게임이 위에 꽂는다)
    B.box(wood(), -6, -6, 0, 6, 6, 14, bevel=0.3)
    B.cyl(mat('Vase', 0x6f9ab8, 'glass'), 0, 0, 2.6, 14, 23, 10, 1.0, 1.6)

def father_box():                                        # 아버지의 낚시 상자
    body = mat('TackleBox', 0x7b4a2a, 'door'); band = mat('BoxBand', 0x3a3f47, 'metal')
    B.box(body, -11, -7, 0, 11, 7, 11, bevel=0.5); B.box(band, -11.3, -7.3, 9, 11.3, 7.3, 10.2)
    B.box(mat('Brass', 0xd9a832, 'gold'), -2, -7.7, 6, 2, -7.2, 8.6)
    B.tube(band, (-5, 0, 11), (-5, 0, 14), 0.6, 6); B.tube(band, (5, 0, 11), (5, 0, 14), 0.6, 6); B.tube(band, (-5, 0, 14), (5, 0, 14), 0.6, 6)

def side_table():                                        # 363 원탁 — 둥근 나무 받침(지름 0.6 · 높이 0.55m) · 윗면 z 18 = 위에 올리는 것의 바닥
    B.cyl(dark(), 0, 0, 6.2, 0, 1.4, 16)                          # 받침
    B.cyl(dark(), 0, 0, 1.4, 1.4, 16.6, 8)                        # 기둥
    B.cyl(wood(), 0, 0, 9.4, 16.6, 18, 18)                        # 둥근 상판

def radio_set():                                         # 363 라디오 몸통만(원탁 · 긴 선반 위에 게임이 얹는다) — 0.38 × 0.14 × 0.24m
    B.box(mat('Radio', 0xa83a2a), -6, -2.4, 0, 6, 2.4, 7.4, bevel=0.5)
    B.box(mat('Grille', 0x3a2a24), -5, -2.7, 1.2, 0, -2.4, 6.2)
    B.box(mat('Dial', 0xe8d8a8), 1.2, -2.7, 2.6, 4.8, -2.4, 5.6)
    B.box(mat('RadioTop', 0x6a2418), -6, -2.4, 7.4, 6, 2.4, 7.9)
    B.tube(steel(), (4.6, 1.2, 7.9), (8, 2.4, 17), 0.3, 4)          # 안테나

def aquarium():                                          # 관상 수조 1.2 × 0.4m + 받침장
    B.box(dark(), -19, -7, 0, 19, 7, 15, bevel=0.3)
    B.box(mat('TankWater', 0x4e9cc6, 'aqua'), -18, -6, 15, 18, 6, 32)
    B.box(mat('Gravel', 0xc9b48a), -18, -6, 15, 18, 6, 17.5)
    B.box(metal(), -18.6, -6.6, 32, 18.6, 6.6, 33.4)
    for x in (-10, 8): B.blob(mat('Weed', 0x3f8f4a, 'leaf'), (x, 2, 21), 2.5, 1, squash=2.0)

def sprout_jar():                                        # 콩나물 시루 — 받침 위 질그릇 + 덮개 천
    B.box(dark(), -7, -7, 0, 7, 7, 8, bevel=0.3)
    B.cyl(mat('Clay', 0x8a5a3a), 0, 0, 6, 8, 18, 12, 1.0, 7)
    B.cyl(mat('Cloth', 0xe8e0cc, 'white'), 0, 0, 7.3, 18, 19.6, 12, 1.0, 6)

def hydro_rack():                                        # 수경 재배기 — 세 칸 선반 + 초록 잎
    m = steel()
    for x in (-10, 9): B.box(m, x, -6, 0, x + 1, 6, 40)
    for z in (6, 19, 32):
        B.box(mat('Tray', 0xe8ecee, 'white'), -10, -6, z, 10, 6, z + 2)
        for k in range(4): B.blob(mat('Leaf', 0x4f8f3a, 'leaf', True), (-7 + k * 4.6, 0, z + 4), 2.4, 1, squash=0.7)

# ── 365 반려용품 ──
def pet_bowl():                                          # 밥그릇 지름 0.22m — 변형 full = 사료가 담김
    st = steel(); B.cyl(st, 0, 0, 4.0, 0, 3.0, 16, 1.0, 5.0)
    B.cyl(mat('BowlIn', 0x8a9098), 0, 0, 4.4, 3.0, 3.1, 16)
    if a.var == 'full':
        for i in range(7):
            ang = i * 2 * math.pi / 7; B.blob(mat('Kibble', 0x9a5a2a), (math.cos(ang) * 2.2, math.sin(ang) * 2.2, 3.3), 1.3, 1, squash=0.7)
        B.blob(mat('Kibble', 0x9a5a2a), (0, 0, 3.8), 1.8, 1, squash=0.7)

def water_bowl():                                        # 물그릇 — 파란 사기 · 물
    B.cyl(mat('Ceramic', 0x3a7ac8), 0, 0, 4.2, 0, 3.0, 16, 1.0, 5.2)
    B.cyl(mat('Water', 0x9ad4f0, 'aqua'), 0, 0, 4.6, 3.0, 3.1, 16)

def litter_box():                                        # 고양이 화장실 0.55 × 0.42m 열린 통 — 변형 dirty = 덩어리
    tr = mat('LitterTray', 0x6a8aa8)
    B.box(tr, -9, -7, 0, 9, 7, 1.2)
    B.box(tr, -9, -7, 1.2, 9, -5.8, 5.2); B.box(tr, -9, 5.8, 1.2, 9, 7, 5.2)
    B.box(tr, -9, -5.8, 1.2, -7.8, 5.8, 5.2); B.box(tr, 7.8, -5.8, 1.2, 9, 5.8, 5.2)
    B.box(mat('Sand', 0xd8ccb0), -7.8, -5.8, 1.2, 7.8, 5.8, 3.6)
    if a.var == 'dirty':
        for (x, y) in ((-4, -2), (2, 2.5), (4.5, -3), (-1, 3)):
            B.blob(mat('Clump', 0x7a5a30), (x, y, 3.7), 1.4, 1, squash=0.6)

def pad_tray():                                          # 강아지 배변판 0.6 × 0.45m + 패드 — 변형 dirty = 얼룩
    B.box(mat('PadTray', 0xd8dce4), -10, -8, 0, 10, 8, 1.6)
    B.box(mat('Pad', 0xf4f8fa, 'white'), -8.8, -6.8, 1.6, 8.8, 6.8, 1.9)
    B.box(mat('PadLine', 0x8ab4e0), -8.8, -0.4, 1.9, 8.8, 0.4, 1.95)
    if a.var == 'dirty':
        B.cyl(mat('Stain', 0xd8c050), 2, -2, 3.2, 1.9, 2.0, 12)

def cat_tower():                                         # 캣타워 0.6 × 0.6 × 1.3m — 기둥 둘 · 판 둘 · 꼭대기 잠자리 · 아래 굴
    carpet = mat('TowerCarpet', 0x8a6a8a); sisal = mat('Sisal', 0xb89a62, 'cut')
    B.box(carpet, -10, -10, 0, 10, 10, 2, bevel=0.4)
    B.box(carpet, -10, -2, 2, 2, 10, 14, bevel=0.4); B.box(mat('Hole', 0x2a2018), -6.5, -2.3, 3, -1.5, -2, 10)
    B.cyl(sisal, 6, -4, 2.2, 2, 30); B.cyl(sisal, -4, 4, 2.2, 14, 42)
    B.box(carpet, -10, -10, 28, 10, 2, 30, bevel=0.4)
    B.cyl(carpet, -4, 4, 7.2, 42, 44.5, 16); B.cyl(mat('BedIn', 0xd8c0d8), -4, 4, 5.4, 44.5, 45, 16)
    B.tube(mat('ToyString', 0xe8e0cc), (8, -8, 28), (8, -8, 21), 0.2, 4); B.blob(mat('ToyBall', 0xe84a6a), (8, -8, 20), 1.2, 1)

def scratcher():                                         # 골판지 스크래처 0.5 × 0.25m — 결무늬
    cb = mat('Cardboard', 0xb88a50, 'cut')
    B.box(cb, -8, -4, 0, 8, 4, 3.6, bevel=0.3)
    B.box(cb, -8, -4, 3.6, -4, 4, 5.6, bevel=0.3); B.box(cb, 4, -4, 3.6, 8, 4, 5.6, bevel=0.3)
    for x in range(-7, 8, 2): B.box(mat('Groove', 0x8a6030), x, -4.1, 1, x + 0.6, 4.1, 3.7)

def pet_cushion():                                       # 둥근 방석 지름 0.6m — 볼록한 테두리
    cloth = mat('Cushion', 0x7a9ac8); inner = mat('CushionIn', 0xb8cce8)
    B.cyl(cloth, 0, 0, 9, 0, 2.4, 20, 1.0, 9.2); B.cyl(inner, 0, 0, 6.6, 2.4, 2.9, 20)
    for i in range(14):
        ang = i * 2 * math.pi / 14; B.blob(cloth, (math.cos(ang) * 7.8, math.sin(ang) * 7.8, 3.2), 2.2, 1, squash=0.8, jitter=0.02)

def dog_house():                                         # 실내 개집 0.7 × 0.6m — 입구 = 남쪽(앞)
    wd = wood(); roof = mat('DogRoof', 0xb04a3a)
    B.box(wd, -11, -9, 0, 11, 9, 13, bevel=0.3)
    B.box(mat('DogDoor', 0x2a1a10), -4.5, -9.3, 0.5, 4.5, -9, 10)
    for y0, y1 in ((-9, -8.6), (8.6, 9)):
        B._face(wd, [(-11, y0, 13), (11, y0, 13), (0, y0, 20)], 1.0)
        B._face(wd, [(11, y1, 13), (-11, y1, 13), (0, y1, 20)], 1.0)
    B._face(roof, [(-12.5, -10, 12), (0, -10, 21), (0, 10, 21), (-12.5, 10, 12)], 1.0)
    B._face(roof, [(0, -10, 21), (12.5, -10, 12), (12.5, 10, 12), (0, 10, 21)], 1.0)
    B.box(mat('DogMat', 0xd8c8a0), -9.5, -8.6, 0.2, 9.5, 8.6, 0.8)

def toy_basket():                                        # 장난감 바구니 — 공 · 뼈 · 쥐 인형
    B.cyl(mat('Wicker', 0xc9a26a, 'cut'), 0, 0, 5.2, 0, 7, 14, 1.0, 6.2)
    B.cyl(mat('WickerIn', 0x7a5a30), 0, 0, 5.6, 7, 7.1, 14)
    B.blob(mat('Ball', 0xd8e04a), (2, 1, 8.2), 2.2, 1, jitter=0.01)
    B.tube(mat('Bone', 0xf0e8d8), (-4, -1, 8), (-1, 3, 9.5), 0.8, 6)
    B.blob(mat('ToyMouse', 0x9a9098), (-1.5, -3, 8.2), 1.6, 1, squash=0.7)

MODELS = {
    'fridge': fridge, 'sink': sink, 'stove': stove, 'bed': bed, 'stand': stand, 'island': island, 'chair': chair,
    'sofa': sofa, 'rug': rug, 'wardrobe': wardrobe, 'shelf': shelf, 'plant': plant, 'vase': vase,
    'father_box': father_box, 'side_table': side_table, 'radio_set': radio_set, 'aquarium': aquarium, 'sprout_jar': sprout_jar, 'hydro_rack': hydro_rack,
    'pet_bowl': pet_bowl, 'water_bowl': water_bowl, 'litter_box': litter_box, 'pad_tray': pad_tray, 'cat_tower': cat_tower,
    'scratcher': scratcher, 'pet_cushion': pet_cushion, 'dog_house': dog_house, 'toy_basket': toy_basket,
}
MODELS[a.id]()
for ob in B.build(sc): ob.rotation_euler = (0, 0, math.radians(a.yaw))
C.finish(sc, a.out, a.name or a.id, list(M.values()), ss=4)
