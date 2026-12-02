"""
343차 — 뼈대 큰길을 이름으로 뽑는다(지도 재설계 계획서 §9-1).

OSM 캐시(`pixelazed/_osmcache/<지역>.part_*.json`)에서 이름이 같은 길 토막을 이어 한 줄로 만들고,
칸 좌표(1칸 = 5m)로 `tools/town_plan/regions/<지역>.json`의 `backbone`에 적는다. 계획기(`plan.mjs`)는 이 파일만 읽는다
(캐시가 없어도 굽는다).

사용: python3 -I tools/town_plan/extract_backbone.py sokcho_v2 동해대로 중앙로 청초호반로 번영로
     python3 -I tools/town_plan/extract_backbone.py ulsan --auto      (344 — 이름을 고르지 않고 큰 길 셋까지 자동으로 · 구역 = 지도 전체)
  - `main` = 그 이름에서 가장 긴 사슬(곧게 펼 줄) · `ways` = 그 이름의 모든 토막(옛 길에서 걷어 낼 것)
  - 설정 파일의 다른 키(zones · exclude · block …)는 건드리지 않는다
"""
import glob, json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
region, names = sys.argv[1], [a for a in sys.argv[2:] if not a.startswith('--')]
AUTO = '--auto' in sys.argv
meta = json.load(open(os.path.join(ROOT, 'pixelazed', region, 'meta.json'), encoding='utf8'))
lat0, lon0, lat1, lon1 = meta['bbox']
W, H = meta['width'], meta['height']
T = lambda lat, lon: ((lon - lon0) / (lon1 - lon0) * W, (lat1 - lat) / (lat1 - lat0) * H)

nodes, ways = {}, []
for f in sorted(glob.glob(os.path.join(ROOT, 'pixelazed', '_osmcache', region + '.part_*.json'))):
    c = json.load(open(f, encoding='utf8'))
    for e in c.get('elements', []):
        if e.get('type') == 'node':
            nodes[e['id']] = (e['lat'], e['lon'])
        elif e.get('type') == 'way' and 'highway' in e.get('tags', {}):
            ways.append(e)

def length(p):
    return sum(math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) for i in range(len(p) - 1))

def dist_to(p, line):
    best = 1e9
    for i in range(len(line) - 1):
        ax, ay = line[i]; bx, by = line[i + 1]; vx, vy = bx - ax, by - ay; l2 = vx * vx + vy * vy or 1
        t = max(0, min(1, ((p[0] - ax) * vx + (p[1] - ay) * vy) / l2))
        best = min(best, math.hypot(p[0] - ax - vx * t, p[1] - ay - vy * t))
    return best

CLASS_W = {'trunk': 1.6, 'primary': 1.5, 'secondary': 1.3, 'tertiary': 1.0}
if AUTO:
    # 344 — 지도 안 길이가 긴 이름 있는 간선부터(등급 가중) — 아래에서 사슬을 만든 뒤 셋까지 고른다
    best_cls = {}
    for w in ways:
        n, h = w['tags'].get('name'), w['tags'].get('highway')
        if n and h in CLASS_W: best_cls[n] = max(best_cls.get(n, 0), CLASS_W[h])
    names = sorted(best_cls)
inside = lambda p: 0 <= p[0] < W and 0 <= p[1] < H
def in_len(p):
    return sum(math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) for i in range(len(p) - 1) if inside(p[i]) and inside(p[i + 1]))

out = []
for name in names:
    segs = [[n for n in w.get('nodes', []) if n in nodes] for w in ways if w['tags'].get('name') == name]
    segs = [s for s in segs if len(s) >= 2]
    if not segs:
        print('없음:', name); continue
    all_ways = [[[round(v, 2) for v in T(*nodes[n])] for n in s] for s in segs]
    # 끝 마디가 같은 토막끼리 잇는다(가장 긴 사슬이 본줄)
    chains, left = [], [list(s) for s in segs]
    while left:
        ch = left.pop()
        grew = True
        while grew:
            grew = False
            for i, s in enumerate(left):
                if s[0] == ch[-1]: ch += s[1:]
                elif s[-1] == ch[-1]: ch += s[-2::-1]
                elif s[-1] == ch[0]: ch = s[:-1] + ch
                elif s[0] == ch[0]: ch = s[:0:-1] + ch
                else: continue
                left.pop(i); grew = True; break
        chains.append([T(*nodes[n]) for n in ch])
    chains.sort(key=length, reverse=True)
    # 본줄 — 가장 긴 사슬에서 시작해, 끝이 24칸 안에 닿는 다른 사슬을 이어 붙인다(이름이 끊긴 자리 · 교차로).
    #   나란히 가는 반대 차로(점의 60%가 본줄 4칸 안)는 같은 길이라 붙이지 않는다.
    def dist_to(p, line):
        best = 1e9
        for i in range(len(line) - 1):
            ax, ay = line[i]; bx, by = line[i + 1]; vx, vy = bx - ax, by - ay; l2 = vx * vx + vy * vy or 1
            t = max(0, min(1, ((p[0] - ax) * vx + (p[1] - ay) * vy) / l2))
            best = min(best, math.hypot(p[0] - ax - vx * t, p[1] - ay - vy * t))
        return best
    path, rest = list(chains[0]), chains[1:]
    grew = True
    while grew:
        grew = False
        for i, c in enumerate(rest):
            if sum(1 for p in c if dist_to(p, path) < 4) > 0.6 * len(c):
                rest.pop(i); grew = True; break
            ends = [(math.hypot(c[0][0] - path[-1][0], c[0][1] - path[-1][1]), 'tail', c),
                    (math.hypot(c[-1][0] - path[-1][0], c[-1][1] - path[-1][1]), 'tail', c[::-1]),
                    (math.hypot(c[-1][0] - path[0][0], c[-1][1] - path[0][1]), 'head', c),
                    (math.hypot(c[0][0] - path[0][0], c[0][1] - path[0][1]), 'head', c[::-1])]
            d, where, cc = min(ends, key=lambda t: t[0])
            if d > 24: continue        # 로터리 · 큰 교차로를 건너 잇는다
            path = path + cc if where == 'tail' else cc + path
            rest.pop(i); grew = True; break
    chains = [path] + rest
    main = [[round(x, 2), round(y, 2)] for x, y in path]
    out.append({'name': name, 'main': main, 'ways': all_ways, '_score': in_len(path) * (best_cls.get(name, 1) if AUTO else 1)})
    if AUTO: continue
    print(f'{name}: 토막 {len(segs)} · 사슬 {len(chains)} · 본줄 {length(chains[0]):.0f}칸 ({main[0]} → {main[-1]})' + (f' · 둘째 {length(chains[1]):.0f}칸' if len(chains) > 1 else ''))

if AUTO:
    # 지도 안 120칸 넘는 것 · 이미 고른 줄과 나란히(점의 60%가 10칸 안) 달리지 않는 것 · 셋까지
    picked = []
    for b in sorted(out, key=lambda b: -b['_score']):
        if b['_score'] < 120 or len(picked) >= 3: continue
        pts = [p for p in b['main'] if inside(p)]
        if any(sum(1 for p in pts if dist_to(p, q['main']) < 10) > 0.6 * len(pts) for q in picked): continue
        picked.append(b)
    out = picked
    for b in out: print(f"{b['name']}: 지도 안 {b['_score']:.0f}(가중)")
for b in out: b.pop('_score', None)

path = os.path.join(ROOT, 'tools', 'town_plan', 'regions', region + '.json')
cfg = json.load(open(path, encoding='utf8')) if os.path.exists(path) else {}
cfg['backbone'] = out
if AUTO:
    # 구역 = 지도 전체(시가지 가늠이 빈터 · 산을 뺀다) · 블록 12 × 8칸 · 물가 옛 길은 둔다 · 이야기 지역 id(가게 놓는 순서)
    cfg.setdefault('zones', [[0, 0, W, H]])
    cfg.setdefault('block', [12, 8])
    cfg.setdefault('keepCoast', True)
    story = open(os.path.join(ROOT, 'packages', 'client-pc', 'src', 'data', 'StoryNpcs.ts'), encoding='utf8').read()
    import re
    m = re.search(r"regionId: '([a-z_]+)', dataRegion: '" + re.escape(region) + "'", story)
    if m: cfg.setdefault('storyRegion', m.group(1))
json.dump(cfg, open(path, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print('→', os.path.relpath(path, ROOT), os.path.getsize(path) // 1024, 'KB')
