"""348 시안 — 프리렌더 그림을 게임 도트로 내린다.

입력: <variant>_lit.png(렌더 · 그림자 받이 포함) · <variant>_id.png(재질 색 평면) · <variant>.json(blender 쪽 기준점)
방식:
  render — ① 렌더 색을 지역 팔레트로 내림 + 그 색의 짙은 테(캐릭터와 같은 규칙)
  hand   — ③ 손그림 도트 규칙: 재질 지도 + 밝기를 송이로 뭉쳐 재질 램프 단계로 · 외톨이 점 지우기 · 아래 · 오른쪽 가장자리 한 단 어둡게 · 짙은 테
투영: 렌더는 정사영 46.77° — 세로로 1/sin e 늘려 게임 빗각(깊이 1 · 높이 0.94)으로 맞춘다(PRERENDER_ART_SPEC §2).
실행: python3.13 pixelize.py <폴더> <variant> [--lit 다른_lit.png] [--tag 이름]
"""
import json, math, sys, os, colorsys
import numpy as np
from PIL import Image

# ── 지역 공통 팔레트(속초) — 램프마다 어두운 → 밝은. 그늘은 푸른 쪽, 빛은 노란 쪽으로 색상을 민다 ──
def ramp(base, n, dl=(-0.30, -0.18, -0.08, 0, 0.09, 0.18), shift=16):
    r, g, b = [(base >> s & 255) / 255 for s in (16, 8, 0)]
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    offs = dl[:n] if n == len(dl) else [dl[0] + (dl[-1] - dl[0]) * i / (n - 1) for i in range(n)]
    out = []
    for d in offs:
        t = d / 0.3
        hh = h * 360
        # 그늘은 차가운 쪽(파랑), 빛은 따뜻한 쪽(노랑)으로 — 빨강을 거쳐 분홍이 되지 않게 방향을 정해 둔다
        if d < 0: sgn = 1 if 40 <= hh < 225 else -1
        else: sgn = -1 if 55 < hh < 235 else 1
        hh = (hh + sgn * min(1, abs(t)) * shift) % 360
        ss = min(1, max(0, s + (0.06 if d < 0 else -0.08) * abs(t)))
        ll = min(0.97, max(0.04, l + d))
        rr, gg, bb = colorsys.hls_to_rgb(hh / 360, ll, ss)
        out.append((round(rr * 255), round(gg * 255), round(bb * 255)))
    return out
PAL = {
    'leaf':  ramp(0x4f8f3a, 6), 'pine': ramp(0x3f7a4c, 5), 'bark': ramp(0x6e5846, 5, (-0.22, -0.12, 0, 0.1, 0.2), shift=4), 'cut': ramp(0xc9a26a, 4, (-0.2, -0.08, 0, 0.1)),
    'grass': ramp(0x6eae4c, 5, (-0.2, -0.1, 0, 0.08, 0.16)), 'stone': ramp(0x8e8c86, 5, (-0.3, -0.15, 0, 0.12, 0.24)), 'sand': ramp(0xd6c49c, 4, (-0.2, -0.08, 0, 0.08)),
    'water': ramp(0x3a7fa0, 5, (-0.2, -0.1, 0, 0.12, 0.3)), 'roofb': ramp(0x3f6198, 5, (-0.2, -0.1, 0, 0.1, 0.2)), 'roofr': ramp(0xa64b3a, 4, (-0.2, -0.08, 0, 0.12)),
    'wall': ramp(0xe9dfc8, 4, (-0.24, -0.12, -0.04, 0.04)), 'wood': ramp(0xa8763f, 4, (-0.2, -0.08, 0, 0.1)), 'metal': ramp(0x4a4f58, 4, (-0.15, -0.05, 0.05, 0.2)),
    'autumn': ramp(0xc8642e, 4, (-0.2, -0.08, 0, 0.12)), 'gold': ramp(0xd9a832, 4, (-0.2, -0.08, 0, 0.12)),
    # 348 시안 2 — 한 블록 재질
    'white': ramp(0xf2efe6, 4, (-0.22, -0.1, -0.03, 0.03)), 'glass': ramp(0x5d8fb2, 5, (-0.2, -0.1, 0, 0.14, 0.3)), 'brick': ramp(0x9c6a52, 4, (-0.18, -0.07, 0, 0.1)),
    'door': ramp(0x7b4a2a, 4, (-0.16, -0.06, 0, 0.1)), 'lampglass': ramp(0xf3e7b0, 3, (-0.15, 0, 0.06)), 'asphalt': ramp(0x4b4e57, 4, (-0.1, -0.04, 0, 0.08)),
    'pink': ramp(0xf29bb8, 4, (-0.2, -0.08, 0, 0.08)), 'violet': ramp(0x9a7fd1, 4, (-0.2, -0.08, 0, 0.1)),
    'pave': ramp(0xd6cab3, 5, (-0.24, -0.12, -0.04, 0, 0.06)), 'soil': ramp(0x8a7d68, 4, (-0.16, -0.06, 0, 0.08)),
    # 348 게임 반영 ① — 나무 종마다 잎 · 줄기
    'leafdark': ramp(0x3b7a36, 6), 'leaflight': ramp(0x62a248, 6), 'pinebark': ramp(0x8a5a40, 5, (-0.22, -0.12, 0, 0.1, 0.2), shift=4),
    'amber': ramp(0xc98a3a, 5, (-0.22, -0.12, 0, 0.08, 0.16)),
    # 349 게임 반영 ② — 소품
    'green': ramp(0x3a9a5a, 4, (-0.18, -0.07, 0, 0.1)), 'net': ramp(0x3f7f6a, 4, (-0.16, -0.06, 0, 0.08)), 'bronze': ramp(0x5a5148, 4, (-0.12, -0.04, 0.04, 0.14)),
    # 356 — 들꽃 꽃잎 · 봉오리
    'rose': ramp(0xe0457a, 4, (-0.2, -0.08, 0, 0.1)), 'orange': ramp(0xf08a24, 4, (-0.2, -0.08, 0, 0.1)), 'hydrangea': ramp(0x7f9be8, 4, (-0.2, -0.08, 0, 0.1)),
    'lavender': ramp(0xb6a0e0, 4, (-0.2, -0.08, 0, 0.08)), 'yellow': ramp(0xf4d43a, 4, (-0.2, -0.08, 0, 0.06)), 'camellia': ramp(0xd42a3a, 4, (-0.2, -0.08, 0, 0.1)),
    'budgreen': ramp(0x8ac060, 4, (-0.18, -0.07, 0, 0.08)),
    # PIXEL_GRID 3 — 차 칠 색(게임 VehicleArt 표와 같은 바탕) · 타이어
    'p_white': ramp(0xe9e9e4, 5, (-0.26, -0.14, -0.05, 0, 0.04)), 'p_silver': ramp(0xb4bac2, 5, (-0.24, -0.12, -0.04, 0.04, 0.12)),
    'p_graphite': ramp(0x4b505b, 4, (-0.12, -0.04, 0.04, 0.14)), 'p_black': ramp(0x2f323a, 4, (-0.08, -0.02, 0.05, 0.14)),
    'p_navy': ramp(0x2f4f80, 4, (-0.14, -0.05, 0.04, 0.14)), 'p_red': ramp(0xb5403a, 4, (-0.18, -0.07, 0, 0.1)),
    'p_green': ramp(0x3d7a5a, 4, (-0.16, -0.06, 0.02, 0.12)), 'p_blue': ramp(0x2f66b0, 4, (-0.16, -0.06, 0.02, 0.12)),
    'p_taxi': ramp(0xe08a2e, 4, (-0.18, -0.07, 0, 0.1)), 'tire': ramp(0x24262b, 3, (-0.04, 0.02, 0.1)),
    # PIXEL_GRID 4 — 움직이는 소품(수조 물 · 물고기 · 깃발 · 파라솔 천)
    'aqua': ramp(0x4e9cc6, 5, (-0.2, -0.1, 0, 0.14, 0.3)), 'fishor': ramp(0xe8a04a, 4, (-0.18, -0.07, 0, 0.12)),
    'flagred': ramp(0xd9553f, 4, (-0.2, -0.08, 0, 0.1)), 'flagblue': ramp(0x3f77c8, 4, (-0.18, -0.07, 0, 0.1)),
    'flagyel': ramp(0xe6b83a, 4, (-0.2, -0.08, 0, 0.08)),
    # PIXEL_GRID 6 — 건물(벽 색 · 칼라강판 지붕 · 슬레이트 · 옥상 방수)
    'wallpeach': ramp(0xe8d2b4, 4, (-0.24, -0.12, -0.04, 0.04)), 'wallblue': ramp(0xdfe6ea, 4, (-0.24, -0.12, -0.04, 0.04)),
    'walltan': ramp(0xd9bfa0, 4, (-0.24, -0.12, -0.04, 0.04)), 'wallcream': ramp(0xf2ead8, 4, (-0.24, -0.12, -0.04, 0.03)),
    'roofo': ramp(0xd9793f, 4, (-0.2, -0.08, 0, 0.1)), 'roofg': ramp(0x4f9a7a, 4, (-0.18, -0.07, 0, 0.1)),
    'roofbl': ramp(0x4f7fc0, 4, (-0.18, -0.07, 0, 0.1)), 'slate': ramp(0x5d6472, 4, (-0.12, -0.04, 0.03, 0.1)),
    'flatg': ramp(0x5f9a6b, 4, (-0.14, -0.05, 0, 0.08)), 'flatb': ramp(0x6f8fa8, 4, (-0.14, -0.05, 0, 0.08)),
    'flatgr': ramp(0x8f959c, 4, (-0.14, -0.05, 0, 0.08)), 'tin': ramp(0x8f959c, 4, (-0.16, -0.06, 0, 0.1)),
}
ALL = [(k, i, c) for k, cs in PAL.items() for i, c in enumerate(cs)]
ALLC = np.array([c for _, _, c in ALL], float)

def srgb2lab(c):
    c = np.asarray(c, float) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.9505, 1.0, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
ALLLAB = srgb2lab(ALLC)

def load(p):
    return np.asarray(Image.open(p).convert('RGBA'), float) / 255

def downsample(img, ss, sin_e):
    """premultiplied 면적 평균으로 줄이며 세로를 1/sin e 늘린다"""
    H, W = img.shape[:2]
    w, h = W // ss, int(round(H / ss / sin_e))
    pm = img.copy(); pm[..., :3] *= pm[..., 3:4]
    out = np.zeros((h, w, 4))
    for ch in range(4):
        im = Image.fromarray(pm[..., ch].astype(np.float32), 'F').resize((w, h), Image.BOX)
        out[..., ch] = np.asarray(im)
    a = out[..., 3:4]; out[..., :3] = np.where(a > 1e-4, out[..., :3] / np.maximum(a, 1e-4), 0)
    return out

def id_mode(idimg, ss, sin_e, keys):
    """재질 지도를 블록마다 가장 많은 재질로(세로 늘림은 가장 가까운 줄로)"""
    H, W = idimg.shape[:2]
    w, h = W // ss, int(round(H / ss / sin_e))
    lin = np.array([v for v in keys.values()], float)            # 재질 색은 선형 — 렌더 그림(sRGB)과 견주려면 바꾼다
    cols = np.where(lin > 0.0031308, 1.055 * lin ** (1 / 2.4) - 0.055, lin * 12.92)
    names = list(keys.keys())
    lab = np.full((H, W), -1, int)
    a = idimg[..., 3] > 0.5
    d = ((idimg[..., None, :3] - cols[None, None]) ** 2).sum(-1)
    lab[a] = d[a].argmin(-1)
    out = np.full((h, w), -1, int)
    for y in range(h):
        y0 = int(y * ss * sin_e); y1 = max(y0 + 1, int((y + 1) * ss * sin_e))
        for x in range(w):
            blk = lab[y0:y1, x * ss:(x + 1) * ss].ravel()
            if (blk >= 0).sum() * 2 < blk.size: continue
            v = blk[blk >= 0]; out[y, x] = np.bincount(v).argmax()
    return out, names

def nearest_pal(rgb):
    lab = srgb2lab(rgb.reshape(-1, 3) * 255)
    d = ((lab[:, None] - ALLLAB[None]) ** 2).sum(-1)
    return d.argmin(-1).reshape(rgb.shape[:2])

def outline(px, solid, rampof):
    """투명 칸 중 물건과 4방향으로 맞닿은 칸 → 맞닿은 칸 램프의 가장 어두운 색"""
    h, w = solid.shape; add = []
    for y in range(h):
        for x in range(w):
            if solid[y, x]: continue
            best = None
            for dx, dy in ((0, 1), (1, 0), (-1, 0), (0, -1)):
                xx, yy = x + dx, y + dy
                if 0 <= xx < w and 0 <= yy < h and solid[yy, xx]: best = (yy, xx); break
            if best: add.append((y, x, rampof(*best)))
    return add

def main():
    folder, variant = sys.argv[1], sys.argv[2]
    lit_p = os.path.join(folder, variant + '_lit.png'); tag = ''
    if '--lit' in sys.argv: lit_p = sys.argv[sys.argv.index('--lit') + 1]
    if '--tag' in sys.argv: tag = sys.argv[sys.argv.index('--tag') + 1]
    meta = json.load(open(os.path.join(folder, variant + '.json')))
    ss, sin_e = meta['ss'], math.sin(meta['elev'])
    lit = downsample(load(lit_p), ss, sin_e)
    idd, names = id_mode(load(os.path.join(folder, variant + '_id.png')), ss, sin_e, meta['ids'])
    h, w = idd.shape
    lit = lit[:h, :w]
    solid = idd >= 0
    shadow = (~solid) & (lit[..., 3] > 0.22)
    ax, ay = -meta['x0'], meta['v1'] / sin_e                     # 줄기 밑동(0, 0, 0) — 그림 안 자리(가로 · 세로 1px)
    res = {}
    # ① 렌더 → 팔레트
    # 재질마다 그 재질 램프 안에서만 가장 가까운 색(지역 팔레트를 재질별로 나눠 쓴다)
    RMAP = {'Leaf': 'leaf', 'LeafInner': 'leaf', 'Bark': 'bark', 'Cut': 'cut'}
    RMAP.update({k: v['ramp'] for k, v in meta.get('mats', {}).items()})
    for rp in set(RMAP.values()):                                     # PIXEL_GRID 6 — 'x_<hex>' = 그 색으로 만든 램프(간판 · 차양 색)
        if rp.startswith('x_') and rp not in PAL: PAL[rp] = ramp(int(rp[2:], 16), 4, (-0.2, -0.08, 0, 0.1))
    RLAB = {k: srgb2lab(np.array(v, float)) for k, v in PAL.items()}
    GROUND = meta.get('ground', False)
    if GROUND: shadow[:] = False
    labs = srgb2lab(lit[..., :3] * 255)
    out = np.zeros((h, w, 4), np.uint8); rn = np.full((h, w), '', object)
    for y in range(h):
        for x in range(w):
            if solid[y, x]:
                rp = RMAP[names[idd[y, x]]]; rl = RLAB[rp]
                k = int(((rl - labs[y, x]) ** 2).sum(-1).argmin()); out[y, x, :3] = PAL[rp][k]; out[y, x, 3] = 255; rn[y, x] = rp
            elif shadow[y, x]: out[y, x] = (24, 40, 20, 90)
    EDGE = None                                                       # PIXEL_GRID 6 — 건물은 바깥 테를 한 색(어두운 테)으로
    if '--edge' in sys.argv: e = int(sys.argv[sys.argv.index('--edge') + 1], 16); EDGE = ((e >> 16) & 255, (e >> 8) & 255, e & 255)
    if not GROUND:
        for y, x, c in outline(out, solid, lambda yy, xx: EDGE or PAL[rn[yy, xx]][0]): out[y, x, :3] = c; out[y, x, 3] = 255
    res['render'] = out
    # ③ 손그림 규칙 — 재질 램프 단계(송이로 뭉친 밝기)
    lum = (lit[..., :3] * [0.3, 0.59, 0.11]).sum(-1)
    blur = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(1.3)), float) / 255
    lum2 = 0.3 * lum + 0.7 * blur
    cp = os.path.join(folder, variant + '_clump.png'); clump = None
    if os.path.exists(cp):                                            # 송이 덩어리 빛이 있으면 잎은 그 명암 + 잎 결은 반짝임만
        cl = downsample(load(cp), ss, sin_e)[:h, :w]
        clum = (cl[..., :3] * [0.3, 0.59, 0.11]).sum(-1)
        clump = np.where(cl[..., 3] > 0.3, clum, np.nan)
    tone = np.full((h, w), -1, int)
    for mi, nm in enumerate(names):
        m = idd == mi
        if not m.any(): continue
        rp = PAL[RMAP[nm]]; n = len(rp)
        vals = lum2[m]
        qs = np.quantile(vals, [(i + 1) / n for i in range(n - 1)]) if nm != 'LeafInner' else None
        if nm == 'LeafInner': tone[m] = 1; continue
        # 밝은 끝 · 어두운 끝은 덜 쓰도록 분위를 당긴다
        if clump is not None and nm == 'Leaf':
            cv_ = clump[m]; ok = ~np.isnan(cv_); base = np.where(ok, cv_, np.nanmedian(cv_))
            qs = np.quantile(base, np.linspace(0.1, 0.9, n - 2))
            t = np.searchsorted(qs, base)                                # 0 .. n-2 — 덩어리 명암(맨 위 한 단은 반짝임 몫)
            dev = vals - np.quantile(vals, 0.5) - (base - np.quantile(base, 0.5))
            hi = dev > np.quantile(dev, 0.9); lo = dev < np.quantile(dev, 0.06)
            t = np.where(hi, np.minimum(n - 1, t + 1), np.where(lo, np.maximum(0, t - 1), t))
            tone[m] = t; continue
        qs = np.quantile(vals, np.linspace(0.08, 0.93, n - 1))
        tone[m] = np.searchsorted(qs, vals)
    # 외톨이 점 지우기(네 이웃이 같은 재질 · 같은 단계로 둘러싸면 그 단계)
    for _ in range(3):
        t2 = tone.copy()
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                if tone[y, x] < 0: continue
                nb = [(idd[y + dy, x + dx], tone[y + dy, x + dx]) for dx, dy in ((0, 1), (1, 0), (-1, 0), (0, -1))]
                same = [t for m_, t in nb if m_ == idd[y, x]]
                if len(same) >= 3 and tone[y, x] not in same:
                    t2[y, x] = max(set(same), key=same.count)
        tone = t2
    out = np.zeros((h, w, 4), np.uint8)
    rampname = lambda yy, xx: RMAP[names[idd[yy, xx]]]
    for y in range(h):
        for x in range(w):
            if solid[y, x]:
                t = tone[y, x]
                # 아래 · 오른쪽이 비면 한 단 어둡게(선택적 테두리)
                if (y + 1 >= h or not solid[y + 1, x]) or (x + 1 >= w or not solid[y, x + 1]): t = max(0, t - 1)
                out[y, x, :3] = PAL[rampname(y, x)][t]; out[y, x, 3] = 255
            elif shadow[y, x]: out[y, x] = (24, 40, 20, 90)
    for y, x, c in outline(out, solid, lambda yy, xx: PAL[rampname(yy, xx)][0]): out[y, x, :3] = c; out[y, x, 3] = 255
    res['hand'] = out
    for k, o in res.items():
        nm = f'{variant}_{k}{tag}'
        Image.fromarray(o, 'RGBA').save(os.path.join(folder, nm + '.png'))
    json.dump({'w': w, 'h': h, 'ax': ax, 'ay': ay}, open(os.path.join(folder, f'{variant}{tag}_px.json'), 'w'))
    print('ok', variant, w, h, 'anchor', round(ax, 1), round(ay, 1), 'colors', {k: len({tuple(c) for c in o[o[..., 3] == 255][:, :3]}) for k, o in res.items()})

main()
