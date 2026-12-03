"""348 게임 반영 ① — 나무 · 풀 소품 그림을 3D로 굽고 게임에 싣는다.

순서(소품 id마다): trees.py(bpy — 모형 · 재질 지도 · 삼각형 배열) → three_render.cjs(three.js 렌더)
  → pixelize.py(빗각 늘림 · 재질 램프 · 짙은 테 · 그림자) → public/prerender/trees/<id>_<0 · 1 · 2>.png(세로축 0 · 120 · 240도)
마지막에 기준점 · 줄기 폭 · 수관 크기를 재서 src/data/PrerenderTreeArt.ts(자동 생성)를 쓴다.

실행: python3.13 tools/prerender/bake_game_trees.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work <작업 폴더>] [--only tree,pine]
  bpy 파이썬 = `uv venv -p 3.13 && uv pip install bpy numpy pillow` 한 가상환경의 python(사용자 PC Blender의 python도 된다)
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'trees')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderTreeArt.ts')
IDS = ['tree', 'tree_m2', 'tree_m1', 'streettree', 'bush', 'pine', 'pine2', 'pine_m', 'tree2', 'shrub', 'flowers']
LABEL = {'tree': '활엽수', 'tree_m2': '큰 활엽수', 'tree_m1': '산 활엽수', 'streettree': '가로수', 'bush': '둥근 나무',
         'pine': '측백(초록)', 'pine2': '측백(단풍)', 'pine_m': '큰 소나무', 'tree2': '관목', 'shrub': '덤불', 'flowers': '꽃 무더기'}

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--only', default='')
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_trees_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)
ids = [i for i in IDS if not a.only or i in a.only.split(',')]

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: sys.exit(f'실패: {" ".join(cmd)}\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}')
    return r.stdout

def measure(png, ax, ay):
    """줄기 폭(밑동 조금 위 줄) · 수관 반폭 · 기준점 위 높이 — 불투명(그림자 아닌) 칸으로 잰다"""
    im = Image.open(png).convert('RGBA'); w, h = im.size; px = im.load()
    solid = lambda x, y: 0 <= x < w and 0 <= y < h and px[x, y][3] == 255
    y = max(0, ay - 5); l = r = ax
    while solid(l - 1, y): l -= 1
    while solid(r + 1, y): r += 1
    xs = [x for x in range(w) for yy in range(h) if px[x, yy][3] == 255]
    ys = [yy for yy in range(h) for x in range(w) if px[x, yy][3] == 255]
    return dict(trunkW=max(4, r - l + 1), halfW=max(ax - min(xs), max(xs) - ax), up=ay - min(ys))

YAWS = [0, 120, 240]                                         # 같은 모형을 세로축으로 돌린 세 각도(348 사용자 제안)
for i in ids:
    for v, yaw in enumerate(YAWS):
        n = f'{i}_{v}'
        run([a.bpy, os.path.join(HERE, 'trees.py'), '--out', work, '--id', i, '--yaw', str(yaw), '--name', n])
        run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
        print(run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three']).strip())
        shutil.copyfile(os.path.join(work, n + '_render_three.png'), os.path.join(PUB, n + '.png'))
        px = json.load(open(os.path.join(work, n + '_three_px.json')))
        json.dump(px, open(os.path.join(work, n + '_game.json'), 'w'))

# 표 — 이번에 굽지 않은 id도 이전 값을 지킨다(작업 폴더에 남은 것 → 없으면 옛 표의 기준점)
old = open(TS).read() if os.path.exists(TS) else ''
rows = []
for i in IDS:
    arts = []
    for v in range(len(YAWS)):
        n = f'{i}_{v}'; png = os.path.join(PUB, n + '.png')
        if not os.path.exists(png): continue
        gj = os.path.join(work, n + '_game.json')
        if os.path.exists(gj): px = json.load(open(gj)); ax, ay = round(px['ax']), round(px['ay'])
        else:
            k = old.find(f'/* {n} */')
            if k < 0: sys.exit(f'{n}: 기준점을 모른다 — --only 없이 다시 굽는다')
            seg = old[k:old.index('}', k)]
            ax = int(seg.split('ax: ')[1].split(',')[0]); ay = int(seg.split('ay: ')[1].split(',')[0])
        w, h = Image.open(png).size
        m = measure(png, ax, ay)
        fixed = (h - ay) + round(m['up'] * 0.12)                 # 밑에서 그대로 두는 줄(그림자 · 밑동)
        sway = max(1, min(4, round(m['up'] / 48)))               # 꼭대기를 가장 크게 미는 px
        arts.append(f"/* {n} */ {{ w: {w}, h: {h}, ax: {ax}, ay: {ay}, up: {m['up']}, halfW: {m['halfW']}, trunkW: {m['trunkW']}, fixed: {fixed}, sway: {sway} }}")
    if arts: rows.append(f"  // {LABEL[i]}\n  {i}: [\n    " + ',\n    '.join(arts) + ',\n  ],')

open(TS, 'w').write('''/**
 * 348차 — 3D로 구운 나무 · 풀 소품 그림의 표(자동 생성 — `tools/prerender/bake_game_trees.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/trees/<id>_<각도>.png`(1px 도트 · 그림자 포함 · 세로축으로 0 · 120 · 240도 돌린 세 장). 기준점(ax, ay) = 줄기 밑동 — 소품을 놓는 점.
 * up = 기준점 위 높이 · halfW = 수관 반폭 · trunkW = 줄기 폭 · fixed = 흔들 때 밑에서 그대로 두는 줄 · sway = 꼭대기를 미는 px.
 */
export interface PrerenderArt { w: number; h: number; ax: number; ay: number; up: number; halfW: number; trunkW: number; fixed: number; sway: number }

export const PRERENDER_TREES: Readonly<Record<string, readonly PrerenderArt[]>> = {
''' + '\n'.join(rows) + '\n};\n')
print('표', TS, len(rows), '줄 · 작업 폴더', work)
