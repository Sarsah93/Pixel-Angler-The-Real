"""363 실내 — 가게 · 인물 집 붙박이를 3D로 굽고 게임에 싣는다(bake_game_furniture.py와 같은 길).

목록은 게임 배치에서 뽑는다(`dump_interior_fixtures.mjs` — `SAMPLE_LAYOUTS` × `fixtureArtKey`). 배치를 고치면 다시 굽는다.
→ public/prerender/fixtures/<키>.png · 표 src/data/PrerenderFixtureArt.ts(자동 생성 — 손으로 고치지 않는다)
실행: python3.13 tools/prerender/bake_game_fixtures.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work 폴더] [--only 키조각,..] [--jobs 4]
"""
import argparse, json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'fixtures')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderFixtureArt.ts')
YAW = {'down': 0, 'right': 90, 'up': 180, 'left': 270}
IT = 32

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--only', default=''); ap.add_argument('--jobs', type=int, default=4)
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_fx_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f'실패: {" ".join(cmd)}\n{r.stdout[-1500:]}\n{r.stderr[-1500:]}')
    return r.stdout

lst_path = os.path.join(work, 'fixtures.json')
run(['node', os.path.join(HERE, 'dump_interior_fixtures.mjs'), lst_path])
LIST = json.load(open(lst_path))

def bake(f):
    n = f['key']; side = f['face'] in ('left', 'right')
    w = (f['fh'] if side else f['fw']) * IT; d = (f['fw'] if side else f['fh']) * IT
    cmd = [a.bpy, os.path.join(HERE, 'fixtures.py'), '--out', work, '--name', n, '--art', f['art'], '--w', str(w), '--d', str(d),
           '--yaw', str(YAW[f['face']]), '--goods', ','.join('%06x' % g for g in f['goods']), '--accent', '%06x' % f['accent']]
    if f.get('najeon'): cmd += ['--var', 'najeon']
    run(cmd)
    run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
    run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three'])
    px = json.load(open(os.path.join(work, n + '_three_px.json')))
    im = Image.open(os.path.join(work, n + '_render_three.png')).convert('RGBA')
    im.save(os.path.join(PUB, n + '.png'), optimize=True)
    json.dump(dict(ax=round(px['ax']), ay=round(px['ay'])), open(os.path.join(work, n + '_game.json'), 'w'))
    print('구움', n, im.size, flush=True)

only = [s for s in a.only.split(',') if s]
jobs = [f for f in LIST if not only or any(s in f['key'] for s in only)]
with ThreadPoolExecutor(a.jobs) as ex: list(ex.map(bake, jobs))

old = open(TS).read() if os.path.exists(TS) else ''
rows = []
keep = {f['key'] for f in LIST}
for f in LIST:
    n = f['key']; png = os.path.join(PUB, n + '.png')
    if not os.path.exists(png): sys.exit(f'{n}: 그림이 없다 — --only 없이 다시 굽는다')
    gj = os.path.join(work, n + '_game.json')
    if os.path.exists(gj): px = json.load(open(gj)); ax, ay = px['ax'], px['ay']
    else:
        i = old.find(f"'{n}'")
        if i < 0: sys.exit(f'{n}: 기준점을 모른다 — --only 없이 다시 굽는다')
        seg = old[i:old.index('}', i)]
        ax = int(seg.split('ax: ')[1].split(',')[0]); ay = int(seg.split('ay: ')[1].split(',')[0])
    w, h = Image.open(png).size
    rows.append(f"  '{n}': {{ w: {w}, h: {h}, ax: {ax}, ay: {ay} }},")
for fn in os.listdir(PUB):                               # 배치에서 빠진 옛 그림은 지운다
    if fn.endswith('.png') and fn[:-4] not in keep: os.remove(os.path.join(PUB, fn))
open(TS, 'w').write('''/**
 * 363차 — 3D로 구운 실내 붙박이 그림의 표(자동 생성 — `tools/prerender/bake_game_fixtures.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/fixtures/<키>.png` · 키 = `fixtureArtKey`(`<그림>_<가로>x<세로>_<보는 쪽>[_<배치 키>]`).
 * 기준점(ax, ay) = 붙박이가 차지하는 칸 바닥의 한가운데(그림 위 px) — 게임은 그 점을 칸 한가운데에 맞춘다.
 */
export interface FixtureBakedArt { w: number; h: number; ax: number; ay: number }

export const PRERENDER_FIXTURES: Readonly<Record<string, FixtureBakedArt>> = {
''' + '\n'.join(rows) + '\n};\n')
print('표', TS, len(rows), '장 · 작업 폴더', work)
