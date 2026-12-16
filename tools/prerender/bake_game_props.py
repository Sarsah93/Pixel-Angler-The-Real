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
    # PIXEL_GRID 4 — 움직이는 소품(칸 = 움직임 차례 · 모든 칸이 같은 크기 · 같은 기준점) · 채소 줄
    'fishtank': ('anim', '수조'), 'parasol': ('anim', '파라솔 탁자'),
    'flag': ('anim', '깃발(빨강)'), 'flag_b': ('anim', '깃발(파랑)'), 'flag_y': ('anim', '깃발(노랑)'),
    'buoy': ('anim', '뜬 부표(주황)'), 'buoy_y': ('anim', '뜬 부표(노랑)'), 'vegrow': ('one', '채소 줄'),
    # PIXEL_GRID 5 — 방파제 피복 칸에 찍는 테트라포드(굴러 놓인 자세 여섯)
    'tetrapod': ('pose', '테트라포드'), 'bwstair': ('face', '방파제 계단'), 'bwsign': ('face', '방파제 위험 표지판'),
    # PIXEL_GRID 7 — 해변 · 항구 길 추락 방지턱(노란 블록) · 안벽 사다리
    'ybarrier': ('face', '추락 방지턱'), 'ladder': ('face', '안벽 사다리'), 'qstair': ('one', '안벽 V자 계단'), 'qstair_wide': ('one', '안벽 넓은 계단(세 칸)'),
    # MOTION_FX 2 — 부잔교 · 연결 다리(칸 = 물이 빠진 만큼 — 0 만조 ~ 4 큰 간조)
    'pontoon': ('one', '부잔교'), 'gangway': ('anim', '부잔교 연결 다리'), 'gangway_n': ('anim', '부잔교 연결 다리(북쪽 안벽 — 남쪽 그림을 뒤집음)'),
    # 386 — 홈타운 마당(우물 · 바닷가 데크 · 우편함 · 출조 버스 정류장)
    'well': ('one', '우물'), 'deck': ('one', '바닷가 데크'), 'mailbox': ('one', '우편함'), 'busstop': ('one', '버스 정류장'),
}
YAWS = {'face': [0, 90, 180, 270], 'vary': [0, 120, 240], 'one': [0]}
# 움직임 칸 수 · 서 있는 칸(게임 코드 그림의 차례와 같다 — PropArt `propTankTextures` · `propFlapTextures` · `propFlagTextures` · `propFloatTextures`)
FRAMES = {'fishtank': (8, 0), 'parasol': (10, 0), 'flag': (13, 0), 'flag_b': (13, 0), 'flag_y': (13, 0), 'buoy': (3, 1), 'buoy_y': (3, 1), 'gangway': (5, 0), 'gangway_n': (5, 0)}
POSES = {'tetrapod': 6}
def views(i, mode): return list(range(FRAMES[i][0])) if mode == 'anim' else list(range(POSES[i])) if mode == 'pose' else YAWS[mode]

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

# 393 — 북쪽 안벽 연결 다리는 남쪽 그림을 위아래로 뒤집어 만든다(사용자 리포트 — 3D로 돌려 구운 그림은 먼 끝(데크)에서 난간이 솟아
#   「위에서 아래로 내려오는 다리」로 읽혔다. 안벽 입구(난간 기둥)가 아래 · 데크 끝판이 위에 오게).
#   물이 빠질수록 데크가 내려가 다리가 짧아지므로 칸 k = 남쪽 칸 4 − k를 뒤집는다. 기준점(안벽 끝)도 뒤집은 자리.
FLIP_OF = {'gangway_n': 'gangway'}

for i, (mode, _) in SPEC.items():
    if a.only and i not in a.only.split(','): continue
    if i in FLIP_OF:
        src = FLIP_OF[i]; nf = FRAMES[i][0]
        for v in range(nf):
            sn = f'{src}_{nf - 1 - v}'; png = os.path.join(PUB, sn + '.png')
            if not os.path.exists(png): sys.exit(f'{i}: {sn}.png가 없다 — {src}를 먼저 굽는다')
            im = Image.open(png).convert('RGBA').transpose(Image.FLIP_TOP_BOTTOM)
            gj = os.path.join(work, sn + '_game.json')
            if os.path.exists(gj): ax, ay = (round(t) for t in (json.load(open(gj))['ax'], json.load(open(gj))['ay']))
            else:
                old_ts = open(TS).read(); k = old_ts.find(f'/* {sn} */'); seg = old_ts[k:old_ts.index('}', k)]
                ax = int(seg.split('ax: ')[1].split(',')[0]); ay = int(seg.split('ay: ')[1].split(',')[0])
            n = f'{i}_{v}'
            im.save(os.path.join(PUB, n + '.png'), optimize=True)
            json.dump(dict(ax=ax, ay=im.height - 1 - ay), open(os.path.join(work, n + '_game.json'), 'w'))
            print('flip', sn, '→', n)
        continue
    shots = []
    for v, yv in enumerate(views(i, mode)):
        n = f'{i}_{v}'
        extra = ['--frame', str(yv), '--yaw', '0'] if mode in ('anim', 'pose') else ['--yaw', str(yv)]
        run([a.bpy, os.path.join(HERE, 'props.py'), '--out', work, '--id', i, '--name', n] + extra)
        run(['node', os.path.join(HERE, 'three_render.cjs'), work, n, a.three])
        print(run(['python3.13', os.path.join(HERE, 'pixelize.py'), work, n, '--lit', os.path.join(work, n + '_lit3.png'), '--tag', '_three']).strip())
        px = json.load(open(os.path.join(work, n + '_three_px.json')))
        shots.append((n, Image.open(os.path.join(work, n + '_render_three.png')).convert('RGBA'), round(px['ax']), round(px['ay'])))
    if mode == 'anim':
        # 칸마다 크기 · 기준점이 다르다 — 가장 큰 테두리에 같은 기준점으로 맞춘다(게임이 그림만 갈아 끼운다)
        L = max(ax for _, _, ax, _ in shots); Rr = max(im.width - ax for _, im, ax, _ in shots)
        U = max(ay for _, _, _, ay in shots); D = max(im.height - ay for _, im, _, ay in shots)
        for n, im, ax, ay in shots:
            out = Image.new('RGBA', (L + Rr, U + D), (0, 0, 0, 0)); out.alpha_composite(im, (L - ax, U - ay))
            out.save(os.path.join(PUB, n + '.png'), optimize=True)
            json.dump(dict(ax=L, ay=U), open(os.path.join(work, n + '_game.json'), 'w'))
    else:
        for n, im, ax, ay in shots:
            im.save(os.path.join(PUB, n + '.png'), optimize=True)
            json.dump(dict(ax=ax, ay=ay), open(os.path.join(work, n + '_game.json'), 'w'))

old = open(TS).read() if os.path.exists(TS) else ''
rows, facing, anim = [], [], []
for i, (mode, label) in SPEC.items():
    arts = []
    for v in range(len(views(i, mode))):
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
        if mode == 'anim': anim.append(f"{i}: {FRAMES[i][1]}")
open(TS, 'w').write('''/**
 * 349차 — 3D로 구운 길가 · 물가 소품 그림의 표(자동 생성 — `tools/prerender/bake_game_props.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/props/<id>_<v>.png`. 기준점(ax, ay) = 바닥 가운데. 값의 뜻은 `PrerenderTreeArt.ts`와 같다.
 * `PRERENDER_FACING`의 소품은 v = 바라보는 쪽(0 남 · 1 동 · 2 북 · 3 서 — 화면 아래가 남), 나머지는 자리마다 고르는 각도다.
 */
import type { PrerenderArt } from './PrerenderTreeArt.js';

export const PRERENDER_PROPS: Readonly<Record<string, readonly PrerenderArt[]>> = {
''' + '\n'.join(rows) + '\n};\n\nexport const PRERENDER_FACING: ReadonlySet<string> = new Set([' + ', '.join(f"'{i}'" for i in facing) + ']);\n'
    + '\n/** PIXEL_GRID 4 — 움직이는 소품: v = 움직임 칸(게임 코드 그림과 같은 차례) · 값 = 서 있는 칸 */\n'
    + 'export const PRERENDER_ANIM: Readonly<Record<string, number>> = { ' + ', '.join(anim) + ' };\n')
print('표', TS, len(rows), '종 · 작업 폴더', work)
