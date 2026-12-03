"""349 게임 반영 ② — 길가 · 물가 소품 그림을 3D로 굽고 게임에 싣는다(bake_game_trees.py와 같은 길).

소품마다 각도:
  face — 바라보는 쪽이 있는 것: 세로축 0 · 90 · 180 · 270도 = 앞이 남 · 동 · 북 · 서(게임이 가까운 길 쪽을 고른다)
  vary — 둥근 것: 0 · 120 · 240도(자리마다 고른다 — 되풀이 방지)
  one  — 한 장
→ public/prerender/props/<id>_<v>.png · 표 src/data/PrerenderPropArt.ts(자동 생성)
실행: python3.13 tools/prerender/bake_game_props.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work 폴더] [--only lamp,bench]
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'props')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderPropArt.ts')
SPEC = {   # id: (각도, 이름)
    'lamp': ('face', '가로등'), 'lamp2': ('face', '가로등 B'), 'bench': ('face', '벤치'), 'traffic': ('face', '신호등'),
    'sign_stop': ('face', '정지 표지'), 'sign_warn': ('face', '경고 표지'), 'sign_blue': ('face', '안내 표지'),
    'aboard': ('face', '세움 간판'), 'vending': ('face', '자판기'), 'pojang': ('face', '포장마차'),
    'trash': ('vary', '쓰레기통'), 'trash2': ('vary', '철망 휴지통'), 'hydrant': ('vary', '소화전'), 'pot': ('vary', '화분'),
    'bollard': ('one', '볼라드'), 'crate': ('one', '어상자'), 'netpile': ('vary', '그물 더미'), 'buoys': ('vary', '부표 더미'),
    'fence': ('one', '울타리'), 'boulder': ('vary', '바윗돌'), 'searock': ('vary', '물속 바위'),
    'lighthouse_red': ('one', '빨간 등대'), 'lighthouse_green': ('one', '초록 등대'), 'lighthouse_white': ('one', '흰 등대'),
    'lighthouse_major': ('one', '큰 등대'), 'beacon_green': ('one', '초록 등표'), 'pavilion': ('one', '정자'),
}
YAWS = {'face': [0, 90, 180, 270], 'vary': [0, 120, 240], 'one': [0]}

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--only', default='')
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_props_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: sys.exit(f'실패: {" ".join(cmd)}\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}')
    return r.stdout

def measure(png, ax, ay):
    im = Image.open(png).convert('RGBA'); w, h = im.size; px = im.load()
    solid = lambda x, y: 0 <= x < w and 0 <= y < h and px[x, y][3] == 255
    y = max(0, ay - 3); l = r = ax
    while solid(l - 1, y): l -= 1
    while solid(r + 1, y): r += 1
    xs = [x for x in range(w) for yy in range(h) if px[x, yy][3] == 255]
    ys = [yy for yy in range(h) for x in range(w) if px[x, yy][3] == 255]
    return dict(trunkW=max(4, r - l + 1), halfW=max(ax - min(xs), max(xs) - ax), up=ay - min(ys))

for i, (mode, _) in SPEC.items():
    if a.only and i not in a.only.split(','): continue
    for v, yaw in enumerate(YAWS[mode]):
        n = f'{i}_{v}'
        run([a.bpy, os.path.join(HERE, 'props.py'), '--out', work, '--id', i, '--yaw', str(yaw), '--name', n])
        run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
        print(run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three']).strip())
        shutil.copyfile(os.path.join(work, n + '_render_three.png'), os.path.join(PUB, n + '.png'))
        json.dump(json.load(open(os.path.join(work, n + '_three_px.json'))), open(os.path.join(work, n + '_game.json'), 'w'))

old = open(TS).read() if os.path.exists(TS) else ''
rows, facing = [], []
for i, (mode, label) in SPEC.items():
    arts = []
    for v in range(len(YAWS[mode])):
        n = f'{i}_{v}'; png = os.path.join(PUB, n + '.png')
        if not os.path.exists(png): continue
        gj = os.path.join(work, n + '_game.json')
        if os.path.exists(gj): px = json.load(open(gj)); ax, ay = round(px['ax']), round(px['ay'])
        else:
            k = old.find(f'/* {n} */')
            if k < 0: sys.exit(f'{n}: 기준점을 모른다 — --only 없이 다시 굽는다')
            seg = old[k:old.index('}', k)]
            ax = int(seg.split('ax: ')[1].split(',')[0]); ay = int(seg.split('ay: ')[1].split(',')[0])
        w, h = Image.open(png).size; m = measure(png, ax, ay)
        fixed = (h - ay) + round(m['up'] * 0.4); sway = 1
        arts.append(f"/* {n} */ {{ w: {w}, h: {h}, ax: {ax}, ay: {ay}, up: {m['up']}, halfW: {m['halfW']}, trunkW: {m['trunkW']}, fixed: {fixed}, sway: {sway} }}")
    if arts:
        rows.append(f"  // {label}\n  {i}: [\n    " + ',\n    '.join(arts) + ',\n  ],')
        if mode == 'face': facing.append(i)
open(TS, 'w').write('''/**
 * 349차 — 3D로 구운 길가 · 물가 소품 그림의 표(자동 생성 — `tools/prerender/bake_game_props.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/props/<id>_<v>.png`. 기준점(ax, ay) = 바닥 가운데. 값의 뜻은 `PrerenderTreeArt.ts`와 같다.
 * `PRERENDER_FACING`의 소품은 v = 바라보는 쪽(0 남 · 1 동 · 2 북 · 3 서 — 화면 아래가 남), 나머지는 자리마다 고르는 각도다.
 */
import type { PrerenderArt } from './PrerenderTreeArt.js';

export const PRERENDER_PROPS: Readonly<Record<string, readonly PrerenderArt[]>> = {
''' + '\n'.join(rows) + '\n};\n\nexport const PRERENDER_FACING: ReadonlySet<string> = new Set([' + ', '.join(f"'{i}'" for i in facing) + ']);\n')
print('표', TS, len(rows), '종 · 작업 폴더', work)
