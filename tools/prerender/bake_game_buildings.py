"""PIXEL_GRID 6(2026-12-04) — 설계 지도 건물 껍데기(벽 · 위층 창 · 지붕)를 3D로 굽고 게임에 싣는다.

설계 지도(design.json)의 건물마다 `st`(스타일:변형 — `tools/town_plan/assign_styles.py`)가 정해져 있다.
쓰인 (스타일, 가로, 세로, 층수, 변형) 조합만 굽는다 → public/prerender/buildings/<스타일>_<가로>x<세로>_<층>_<변형>.png
표 src/data/PrerenderBuildingArt.ts(자동 생성) — 그림 크기 · 기준점(발자국 남서쪽 모서리 땅) · 밤 창 칸(화면 좌표).
그림은 소품 · 나무 · 차와 같은 깨끗한 면 출력(render) + 바깥 1px 어두운 테다(사용자 답 2026-12-04). 지붕 골 · 벽돌 줄은 한 단 어두운 결 재질로 살린다.
1층(문 · 창 · 간판 · 차양 · 수조 · 셔터)까지 건물마다 통째로 굽는다 — 키에 가게 칸 배치가 들어간다(사용자 답 「1층까지 통째로」).

실행: python3.13 tools/prerender/bake_game_buildings.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work 폴더] [--jobs 6] [--only 스타일,…]
"""
import argparse, glob, json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
DATA = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'data')
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'buildings')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderBuildingArt.ts')
KZ = 0.94                                                  # 높이 1 단위 = 화면 0.94px · 깊이(북쪽) 1 단위 = 화면 1px

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--jobs', type=int, default=6); ap.add_argument('--only', default='')
# 366차 — 그림 이름(키)으로 몇 개만 굽는다(계획기를 다시 돌려 가게 칸이 바뀐 건물만 — 나머지 표는 옛 줄을 잇는다)
ap.add_argument('--keys', default='')
# 386 — 홈타운(레거시 맵 · 칸 20px) 건물만 굽는다 — 그 맵 '#' 칸 발자국에 딱 맞춘 집 · 보건소(키 = 이름 · 나머지 표는 옛 줄을 잇는다)
ap.add_argument('--hometown', action='store_true')
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_bld_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)

combos = set()
for f in glob.glob(os.path.join(DATA, '*', 'design.json')):
    for b in json.load(open(f))['buildings']:
        if 'st' not in b: continue
        st, v = b['st'].split(':')
        units = ';'.join(f"{u['dx']},{u['w']},{u['door']},{u['kind']}" for u in b['units'])
        combos.add((st, b['w'], b['d'], b['floors'], int(v), units))
combos = sorted(combos)
if a.only: combos = [c for c in combos if c[0] in a.only.split(',')]
print('조합', len(combos))

KIND = {'house': 'h', 'restaurant': 'r', 'cafe': 'c', 'shop': 's', 'pharmacy': 'p', 'bank': 'b', 'lodging': 'l', 'hall': 'a', 'villa': 'v',
        'public': 'u', 'market': 'm', 'fuel': 'f', 'terminal': 't'}
def unit_sig(units):
    """가게 칸 배치 → 파일 이름 꼬리(칸마다 dx · 폭 · 문 · 종류 글자) — 게임 `TownArt.townShellKey`와 같은 규칙"""
    return ''.join(f'{q[0]}-{q[1]}-{q[2]}{KIND[q[3]]}' for q in (u.split(',') for u in units.split(';') if u))

# 386 — 홈타운: (이름, 스타일, 가로, 세로, 층, 변형, 칸 배치, 칸 px). 발자국 = 집 '#' 8 × 5칸 · 보건소 7 × 4칸(core HOMETOWN_OBJECTS)
# 전부 굽기(--only · --keys 없음)에도 함께 굽는다 — 빠지면 표에서 사라진다
HOMETOWN = [('home_house', 'fishing', 8, 5, 1, 0, '0,8,3,house', 20), ('home_clinic', 'clinic', 7, 4, 1, 0, '0,7,3,clinic', 20)]
if a.hometown: combos = []
if a.keys:
    want = set(a.keys.split(','))
    combos = [c for c in combos if f'{c[0]}_{c[1]}x{c[2]}_{c[3]}_{c[4]}_{unit_sig(c[5])}' in want]
    print('키로 고른 조합', len(combos))

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f'실패: {" ".join(cmd)}\n{r.stdout[-1500:]}\n{r.stderr[-1500:]}')
    return r.stdout

def bake(c):
    if len(c) == 8: n, st, w, d, fl, v, units, tile = c                         # 386 — 홈타운(이름 · 칸 px)
    else: (st, w, d, fl, v, units), tile = c, 64; n = f'{st}_{w}x{d}_{fl}_{v}_{unit_sig(units)}'
    run([a.bpy, os.path.join(HERE, 'buildings.py'), '--out', work, '--style', st, '--w', str(w), '--d', str(d), '--floors', str(fl), '--var', str(v), '--units', units, '--name', n, '--tile', str(tile)])
    run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
    run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three', '--edge', '2c2a36'])
    px = json.load(open(os.path.join(work, n + '_three_px.json')))
    im = Image.open(os.path.join(work, n + '_render_three.png')).convert('RGBA')
    im.save(os.path.join(PUB, n + '.png'), optimize=True)
    ax, ay = round(px['ax']), round(px['ay'])
    win = []
    for (x, y, z, ww, hh) in json.load(open(os.path.join(work, n + '_win.json'))):
        sx = round(ax + x); sy = round(ay - y - (z + hh) * KZ)
        win += [sx, sy, max(1, round(ww)), max(1, round(hh * KZ))]
    return n, dict(w=im.width, h=im.height, ax=ax, ay=ay, win=win)

out = {}
with ThreadPoolExecutor(a.jobs) as ex:
    for i, (n, row) in enumerate(ex.map(bake, combos + (HOMETOWN if a.hometown or not (a.only or a.keys) else []))):
        out[n] = row
        if i % 25 == 0: print(i, n, flush=True)

# 표 — 이번에 굽지 않은 조합(--only)은 옛 표에서 잇는다
old = {}
if os.path.exists(TS) and (a.only or a.keys or a.hometown):
    for line in open(TS):
        line = line.strip()
        if line.startswith("'") and ': {' in line:
            k = line.split("'")[1]; old[k] = line
rows = []
for k in sorted(set(out) | set(old)):
    if k in out:
        r = out[k]
        rows.append(f"  '{k}': {{ w: {r['w']}, h: {r['h']}, ax: {r['ax']}, ay: {r['ay']}, win: [{', '.join(map(str, r['win']))}] }},")
    else: rows.append('  ' + old[k])
open(TS, 'w').write('''/**
 * PIXEL_GRID 6 — 3D로 구운 설계 지도 건물 껍데기의 표(자동 생성 — `tools/prerender/bake_game_buildings.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/buildings/<스타일>_<가로>x<세로>_<층>_<변형>.png`. 기준점(ax, ay) = 발자국 남서쪽 모서리(땅).
 * `win` = 밤에 불이 켜지는 앞면 유리 칸 [x, y, 폭, 높이, …](그림 좌표 px).
 */
export interface PrerenderBuilding { w: number; h: number; ax: number; ay: number; win: readonly number[] }

export const PRERENDER_BUILDINGS: Readonly<Record<string, PrerenderBuilding>> = {
''' + '\n'.join(rows) + '\n};\n')
print('표', TS, len(rows), '· 작업 폴더', work)
