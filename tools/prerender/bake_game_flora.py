"""356차 — 들꽃 포기 그림을 3D로 굽고 게임에 싣는다(꽃핀 · 봉오리 · 잎만 · 꺾인 모습 · 동백 나무 · 떨어진 꽃).

순서(그림마다): wildflowers.py(bpy) → three_render.cjs → pixelize.py → public/prerender/flora/<종>_<모습>.png
마지막에 기준점(밑동)을 src/data/PrerenderFloraArt.ts(자동 생성)에 쓴다. 게임 텍스처 키 = `flora_flower_<종>_<모습>`.

실행: python3.13 tools/prerender/bake_game_flora.py --bpy <bpy 파이썬> --three <three.min.js r128> [--work <작업 폴더>] [--only haeguk,suguk]
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PUB = os.path.join(ROOT, 'packages', 'client-pc', 'public', 'prerender', 'flora')
TS = os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'PrerenderFloraArt.ts')
SPECIES = ['haedanghwa', 'gaetmekkot', 'wonchuri', 'suguk', 'haeguk', 'gujeolcho', 'yuchae', 'dongbaek']
LOOKS = {s: ['bloom', 'bud', 'leaf', 'picked'] for s in SPECIES}
LOOKS['dongbaek'] = ['tree', 'tree_bare', 'bloom']

ap = argparse.ArgumentParser()
ap.add_argument('--bpy', required=True); ap.add_argument('--three', required=True)
ap.add_argument('--work', default=None); ap.add_argument('--only', default='')
a = ap.parse_args()
work = a.work or tempfile.mkdtemp(prefix='prerender_flora_')
os.makedirs(work, exist_ok=True); os.makedirs(PUB, exist_ok=True)
only = [s for s in a.only.split(',') if s]

def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if r.returncode: sys.exit(f'실패: {" ".join(cmd)}\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}')
    return r.stdout

for s in SPECIES:
    if only and s not in only: continue
    for lk in LOOKS[s]:
        n = f'{s}_{lk}'
        run([a.bpy, os.path.join(HERE, 'wildflowers.py'), '--out', work, '--id', n])
        run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
        print(run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three']).strip())
        shutil.copyfile(os.path.join(work, n + '_render_three.png'), os.path.join(PUB, n + '.png'))
        shutil.copyfile(os.path.join(work, n + '_three_px.json'), os.path.join(work, n + '_game.json'))

# 표 — 이번에 굽지 않은 그림은 옛 표의 기준점을 지킨다
old = open(TS).read() if os.path.exists(TS) else ''
rows = []
for s in SPECIES:
    for lk in LOOKS[s]:
        n = f'{s}_{lk}'; png = os.path.join(PUB, n + '.png')
        if not os.path.exists(png): continue
        gj = os.path.join(work, n + '_game.json')
        if os.path.exists(gj): px = json.load(open(gj)); ax, ay = round(px['ax']), round(px['ay'])
        else:
            k = old.find(f"'flora_flower_{n}'")
            if k < 0: sys.exit(f'{n}: 기준점을 모른다 — --only 없이 다시 굽는다')
            seg = old[k:old.index('}', k)]
            ax = int(seg.split('ax: ')[1].split(',')[0]); ay = int(seg.split('ay: ')[1].split(' ')[0].rstrip(','))
        w, h = Image.open(png).size
        rows.append(f"  'flora_flower_{n}': {{ file: 'prerender/flora/{n}.png', w: {w}, h: {h}, ax: {ax}, ay: {ay} }},")

open(TS, 'w').write('''/**
 * 356차 — 3D로 구운 들꽃 포기 그림의 표(자동 생성 — `tools/prerender/bake_game_flora.py` · 손으로 고치지 않는다).
 * 텍스처 키 = `flora_<종 id>_<모습>`(모습: bloom · bud · leaf · picked — 동백은 tree · tree_bare · bloom = 떨어진 꽃).
 * 기준점(ax, ay) = 포기 밑동(땅) — 필드는 포기 자리에 이 점을 놓는다. 그림에 그림자가 들어 있다.
 */
export interface PrerenderFloraArt { file: string; w: number; h: number; ax: number; ay: number }

export const PRERENDER_FLORA: Readonly<Record<string, PrerenderFloraArt>> = {
''' + '\n'.join(rows) + '\n};\n')
print('표', TS, len(rows), '장 · 작업 폴더', work)
