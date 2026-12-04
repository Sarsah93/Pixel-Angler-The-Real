"""PIXEL_GRID 3(2026-12-04) — 달리는 차 · 세워 둔 차 · 운항하는 배를 3D로 굽고 게임에 싣는다(bake_game_props.py와 같은 길).

모습마다 각도 16개(22.5도씩 · 0 = 앞이 위 · 시계 방향)를 굽고, 한 모습 = 한 장(16칸 가로 띠)으로 묶는다.
칸마다 기준점(차 · 배 한가운데 바닥)이 같은 자리에 오게 맞춘다 — 게임은 칸 크기 · 기준점 하나로 다 쓴다.
→ public/prerender/vehicles/<id>.png · 표 src/data/PrerenderVehicleArt.ts(자동 생성)
실행: python3.13 tools/prerender/bake_game_vehicles.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work 폴더] [--only car_sedan_red,...]
모습 목록은 게임 표(`VehicleArt.TRAFFIC_LOOKS` · `PARKED_LOOKS` · `PROP_CARS` · `BoatTraffic.LOOKS`)와 같아야 한다 — 표를 고치면 여기도 고친다.
"""
import argparse, json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'vehicles')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderVehicleArt.ts')
N = 16
LOOKS = [
    # 달리는 차 16
    'car_sedan_white', 'car_sedan_silver', 'car_sedan_graphite', 'car_sedan_black', 'car_sedan_navy', 'car_sedan_red',
    'car_compact_white', 'car_compact_red', 'car_compact_green', 'car_van_white', 'car_van_graphite',
    'car_truck_blue_boxes', 'car_truck_blue', 'car_truck_white_net', 'car_sedan_silver_taxi', 'car_sedan_taxi_taxi',
    # 세워 둔 차 · 편집기 차에만 있는 것
    'car_van_silver', 'car_sedan_green', 'car_truck_green_net', 'car_truck_red', 'car_truck_red_boxes',
    # 배 셋
    'boat_156_48_2f66b0_9a3a30_40', 'boat_124_40_e8eef2_2f66b0_50', 'boat_140_44_b5403a_3a3f4a_42_nolamp',
]

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--only', default=''); ap.add_argument('--jobs', type=int, default=3)
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_veh_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f'실패: {" ".join(cmd)}\n{r.stdout[-1500:]}\n{r.stderr[-1500:]}')
    return r.stdout

def bake_one(look, k):
    n = f'{look}_{k}'
    run([a.bpy, os.path.join(HERE, 'vehicles.py'), '--out', work, '--id', look, '--yaw', str(-k * 360 / N), '--name', n])
    run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
    run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three'])
    px = json.load(open(os.path.join(work, n + '_three_px.json')))
    return Image.open(os.path.join(work, n + '_render_three.png')).convert('RGBA'), round(px['ax']), round(px['ay'])

todo = [l for l in LOOKS if not a.only or l in a.only.split(',')]
for look in todo:
    with ThreadPoolExecutor(a.jobs) as ex:
        frames = list(ex.map(lambda k: bake_one(look, k), range(N)))
    L = max(ax for _, ax, _ in frames); Rr = max(im.width - ax for im, ax, _ in frames)
    U = max(ay for _, _, ay in frames); D = max(im.height - ay for im, _, ay in frames)
    fw, fh = L + Rr, U + D
    sheet = Image.new('RGBA', (fw * N, fh), (0, 0, 0, 0))
    for k, (im, ax, ay) in enumerate(frames): sheet.alpha_composite(im, (k * fw + L - ax, U - ay))
    sheet.save(os.path.join(PUB, look + '.png'), optimize=True)
    json.dump(dict(fw=fw, fh=fh, ax=L, ay=U), open(os.path.join(work, look + '_sheet.json'), 'w'))
    print('ok', look, fw, fh, 'anchor', L, U, flush=True)

# 표 — 이번에 안 구운 모습은 옛 표에서 그대로 가져온다
old = {}
if os.path.exists(TS):
    for line in open(TS):
        if line.strip().startswith("'"):
            k = line.split("'")[1]; old[k] = line.rstrip().rstrip(',')
rows = []
for look in LOOKS:
    sj = os.path.join(work, look + '_sheet.json')
    if os.path.exists(sj):
        d = json.load(open(sj))
        rows.append(f"  '{look}': {{ file: 'prerender/vehicles/{look}.png', fw: {d['fw']}, fh: {d['fh']}, ax: {d['ax']}, ay: {d['ay']} }}")
    elif look in old: rows.append(old[look])
with open(TS, 'w') as f:
    f.write('/**\n * @file PrerenderVehicleArt.ts\n * @description 자동 생성 — `tools/prerender/bake_game_vehicles.py`(PIXEL_GRID 3). 손으로 고치지 않는다.\n'
            ' *\n * 차 · 배 모습 하나 = 가로 16칸 띠(칸 k = 앞이 위에서 시계 방향으로 k × 22.5도). 칸마다 기준점(한가운데 바닥) = (ax, ay).\n */\n'
            'export interface PrerenderVehicleArt { file: string; fw: number; fh: number; ax: number; ay: number }\n\n'
            f'/** 각도 칸 수 */\nexport const VEHICLE_ANGLES = {N};\n\n'
            'export const PRERENDER_VEHICLES: Readonly<Record<string, PrerenderVehicleArt>> = {\n' + ',\n'.join(rows) + ',\n};\n')
print('표', TS, len(rows))
