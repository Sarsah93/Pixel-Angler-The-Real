"""363 실내 — 집 가구를 3D로 굽고 게임에 싣는다(bake_game_props.py와 같은 길).

가구마다 각도: 바라보는 쪽 넷(0 · 90 · 180 · 270도 = 앞이 남 · 동 · 북 · 서 = 게임 down · right · up · left)
  · 둥근 것(화분 · 꽃병 · 시루)은 한 장. 변형: 화분 dry · 스탠드 on.
→ public/prerender/furniture/<kind>_<dir>[_var].png · 표 src/data/PrerenderFurnitureArt.ts(자동 생성 — 손으로 고치지 않는다)
실행: python3.13 tools/prerender/bake_game_furniture.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work 폴더] [--only bed,sofa] [--jobs 3]
"""
import argparse, json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'furniture')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderFurnitureArt.ts')
DIRS = [('down', 0), ('right', 90), ('up', 180), ('left', 270)]
ROUND = {'plant', 'vase', 'sprout_jar', 'side_table', 'pet_bowl', 'water_bowl', 'litter_box', 'pad_tray', 'pet_cushion', 'toy_basket'}
VARS = {'plant': ['', 'dry'], 'stand': ['', 'on'], 'pet_bowl': ['', 'full'], 'litter_box': ['', 'dirty'], 'pad_tray': ['', 'dirty']}
KINDS = ['fridge', 'sink', 'stove', 'bed', 'stand', 'island', 'chair', 'sofa', 'rug', 'wardrobe', 'shelf', 'plant', 'vase',
         'father_box', 'side_table', 'radio_set', 'aquarium', 'sprout_jar', 'hydro_rack',
         'pet_bowl', 'water_bowl', 'litter_box', 'pad_tray', 'cat_tower', 'scratcher', 'pet_cushion', 'dog_house', 'toy_basket']

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--only', default=''); ap.add_argument('--jobs', type=int, default=3)
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_furn_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f'실패: {" ".join(cmd)}\n{r.stdout[-1500:]}\n{r.stderr[-1500:]}')
    return r.stdout

def shots_of(k):
    out = []
    for var in VARS.get(k, ['']):
        for d, yaw in (DIRS[:1] if k in ROUND else DIRS):
            out.append((k, d, yaw, var, f"{k}_{d}" + (f"_{var}" if var else '')))
    return out

def bake(job):
    k, d, yaw, var, n = job
    run([a.bpy, os.path.join(HERE, 'furniture.py'), '--out', work, '--id', k, '--name', n, '--yaw', str(yaw)] + (['--var', var] if var else []))
    run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
    run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three'])
    px = json.load(open(os.path.join(work, n + '_three_px.json')))
    im = Image.open(os.path.join(work, n + '_render_three.png')).convert('RGBA')
    im.save(os.path.join(PUB, n + '.png'), optimize=True)
    json.dump(dict(ax=round(px['ax']), ay=round(px['ay'])), open(os.path.join(work, n + '_game.json'), 'w'))
    print('구움', n, im.size, flush=True)

jobs = [j for k in KINDS if not a.only or k in a.only.split(',') for j in shots_of(k)]
with ThreadPoolExecutor(a.jobs) as ex: list(ex.map(bake, jobs))

old = open(TS).read() if os.path.exists(TS) else ''
rows = []
for k in KINDS:
    arts = []
    for (_, d, _, var, n) in shots_of(k):
        png = os.path.join(PUB, n + '.png')
        if not os.path.exists(png): continue
        gj = os.path.join(work, n + '_game.json')
        if os.path.exists(gj): px = json.load(open(gj)); ax, ay = px['ax'], px['ay']
        else:
            i = old.find(f"'{n}'")
            if i < 0: sys.exit(f'{n}: 기준점을 모른다 — --only 없이 다시 굽는다')
            seg = old[i:old.index('}', i)]
            ax = int(seg.split('ax: ')[1].split(',')[0]); ay = int(seg.split('ay: ')[1].split(',')[0])
        w, h = Image.open(png).size
        arts.append(f"  '{n}': {{ w: {w}, h: {h}, ax: {ax}, ay: {ay} }},")
    rows += arts
open(TS, 'w').write('''/**
 * 363차 — 3D로 구운 집 가구 그림의 표(자동 생성 — `tools/prerender/bake_game_furniture.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/furniture/<키>.png` · 키 = `<종류>_<방향>[_<변형>]`(둥근 것은 `_down` 한 장).
 * 라디오는 원탁(`side_table`) 위에 라디오 몸통(`radio_set`)을 게임이 얹는다(363 — 나중에 긴 선반 위에도).
 * 기준점(ax, ay) = 가구가 차지하는 칸 바닥의 한가운데(그림 위 px) — 게임은 그 점을 칸 한가운데에 맞춘다.
 */
export interface FurnitureArt { w: number; h: number; ax: number; ay: number }

export const PRERENDER_FURNITURE: Readonly<Record<string, FurnitureArt>> = {
''' + '\n'.join(rows) + '\n};\n\n/** 둥근 것 — 방향과 상관없이 `_down` 한 장 */\nexport const FURNITURE_ROUND: ReadonlySet<string> = new Set([' + ', '.join(f"'{k}'" for k in sorted(ROUND)) + ']);\n')
print('표', TS, len(rows), '장 · 작업 폴더', work)
