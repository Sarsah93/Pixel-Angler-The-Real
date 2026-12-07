"""
식당 갈래 나누기 (370차) — 음식점 POI마다 `dine`(갈래)을 적는다. 사용자 결정 「추천대로」.

갈래 8: sashimi 횟집 · bbq 고깃집 · shellgrill 조개구이집 · gukbap 노포 국밥 · baekban 백반집 · pocha 포장마차 · chinese 중식당 · snack 분식·간식.

- 화면 이름은 게임 상호(바꾼 이름)라 갈래를 가르기에 틀리다 — **OSM 캐시의 원래 이름 · cuisine 태그**(osmId로 찾음)로 가른다.
  원래 이름은 어디에도 적지 않는다(pois.json에는 갈래 글자만). 캐시가 없는 가게(캡처 · 손 POI)는 게임 상호로 가른다(업종 말은 남겨 두었다).
- 이름으로 알 수 없는 곳은 바닷가 거리로 나눈다 — 바다('~')에서 80m 안이면 횟집 · 조개구이 · 백반, 그 밖은 백반 · 고깃집 · 국밥 …(osmId 해시로 고정).
- 같은 규칙의 TS 판(화면 이름 폴백)은 core `db-schema/DineStyles.ts` `dineStyleFromName` — 낱말 표를 고치면 둘 다 고친다.
- `merge_capture_pois.py`가 마지막에 이것을 부른다(캡처 가게도 갈래를 받는다). 몇 번을 돌려도 같다.

사용: python3 tools/classify_dine.py [region …]   (지역을 안 주면 pois.json이 있는 모든 심리스 지역)
"""
import glob
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'packages/client-pc/public/data')

# 차례가 곧 우선 — 앞에서 맞으면 끝(포차 → 조개구이 → 횟집 → 고기 → 중식 → 분식 → 국밥 → 백반)
RULES = [
    ('pocha', r'포차|포장마차|주막|호프|술집|이자카야|선술집|펍|pub'),
    ('shellgrill', r'조개|가리비|굴구이|생선구이|조개구이|장어구이|꼼장어|곰장어|양미리|도루묵'),
    ('sashimi', r'횟|회센터|회 센터|활어|물회|대게|홍게|킹크랩|수산|해녀|전복|해물|해산|곰치|복국|복어|아구|아귀|게장|문어|오징어|멍게|성게|매운탕|초밥|스시|일식|사시미|고등어|갈치|옥돔|자리|섭'),
    ('gukbap', r'국밥|해장국|순대국|설렁탕|곰탕|감자탕|뼈해장|갈비탕'),   # 「돼지국밥」 · 「갈비탕」이 고깃집으로 가지 않게
    ('bbq', r'고기|갈비|삼겹|숯불|정육|한우|돼지|흑돼지|곱창|막창|닭갈비|오리|불고기|양꼬치|생고기|목살|연탄|구이|바베큐|바비큐|고깃'),
    ('chinese', r'반점|중화|짬뽕|짜장|마라|중국|향|루$|각$|성$|원$'),
    ('snack', r'분식|김밥|떡볶이|치킨|통닭|피자|버거|돈까스|돈가스|라멘|우동|파스타|스테이크|레스토랑|브런치|샌드|타코|카레|쌀국수|베트남|Pizza|Burger|Chicken|맥도|롯데리아|맘스|서브웨이|KFC'),
    ('gukbap', r'국밥|해장|순대|설렁|곰탕|감자탕|국수|칼국수|냉면|막국수|순두부|밀면|뚝배기|탕$|탕 |추어|두부'),
    ('baekban', r'식당|밥상|백반|한정식|기사|집밥|밥집|한식|정식'),
]
CUISINE = {
    'fish': 'sashimi', 'seafood': 'sashimi', 'sushi': 'sashimi', 'japanese': 'sashimi', 'codfish': 'sashimi',
    'meat': 'bbq', 'beef': 'bbq', 'barbecue': 'bbq', 'korean_bbq': 'bbq', 'pork': 'bbq', 'grill': 'bbq',
    'chinese': 'chinese',
    'pizza': 'snack', 'chicken': 'snack', 'fried_chicken': 'snack', 'burger': 'snack', 'italian': 'snack', 'western': 'snack',
    'international': 'snack', 'mexican': 'snack', 'thai': 'snack', 'indian': 'snack', 'asian': 'snack', 'brunch': 'snack',
    'gimbap': 'snack', 'vietnamese': 'snack', 'beef_bowl': 'snack', 'sandwich': 'snack',
    'noodle': 'gukbap', 'soup': 'gukbap', 'ramen': 'snack',
    'korean': 'baekban', 'regional': 'baekban',
}
COAST_M = 80
COAST_MIX = [('sashimi', 0.55), ('shellgrill', 0.25), ('baekban', 0.20)]
INLAND_MIX = [('baekban', 0.35), ('bbq', 0.25), ('gukbap', 0.15), ('snack', 0.10), ('chinese', 0.08), ('pocha', 0.07)]


def by_name(name):
    for k, p in RULES:
        if name and re.search(p, name):
            return k
    return None


def by_cuisine(c):
    for part in (c or '').split(';'):
        k = CUISINE.get(part.strip())
        if k:
            return k
    return None


def hash01(n):
    h = (int(n) * 2654435761) & 0xFFFFFFFF
    return h / 4294967296


def pick(mix, u):
    acc = 0.0
    for k, w in mix:
        acc += w
        if u < acc:
            return k
    return mix[-1][0]


def osm_index(region):
    idx = {}
    for f in glob.glob(os.path.join(ROOT, 'pixelazed/_osmcache', f'{region}.part_*.json')):
        try:
            d = json.load(open(f, encoding='utf-8'))
        except Exception:
            continue
        for el in d.get('elements', []):
            t = el.get('tags') or {}
            if t.get('amenity') in ('restaurant', 'fast_food', 'food_court', 'pub', 'bar'):
                idx[el.get('id')] = (t.get('name') or t.get('name:ko') or '', t.get('cuisine') or '')
    return idx


def sea_dist_fn(region):
    p = os.path.join(PUB, region, 'seamless.json')
    if not os.path.exists(p):
        return None
    d = json.load(open(p, encoding='utf-8'))
    rows = d['terrain']
    meta = json.load(open(os.path.join(PUB, region, 'meta.json'), encoding='utf-8'))
    tm = float(meta.get('tileMeters') or 5)
    R = int(math.ceil(COAST_M / tm))

    def near_sea(tx, ty):
        for dy in range(-R, R + 1):
            y = ty + dy
            if y < 0 or y >= len(rows):
                continue
            row = rows[y]
            for dx in range(-R, R + 1):
                x = tx + dx
                if 0 <= x < len(row) and row[x] == '~' and dx * dx + dy * dy <= R * R:
                    return True
        return False
    return near_sea


def classify_region(region, quiet=False):
    files = [os.path.join(ROOT, 'pixelazed', region, 'pois.json'), os.path.join(PUB, region, 'pois.json')]
    files = [f for f in files if os.path.exists(f)]
    if not files:
        return None
    idx = osm_index(region)
    near_sea = sea_dist_fn(region)
    stats = {}
    for f in files:
        raw = open(f, encoding='utf-8').read()
        compact = raw.startswith('[{')   # 파일마다 원래 모양(한 줄 · 들여쓰기)을 지킨다
        pois = json.loads(raw)
        for p in pois:
            if p.get('type') != 'restaurant':
                p.pop('dine', None)
                continue
            real = idx.get(p.get('osmId'))
            k = None
            if real:
                k = by_name(real[0]) or by_cuisine(real[1])
            if not k:
                k = by_name(p.get('name') or '')
            if not k:
                u = hash01(abs(p.get('osmId') or (p['tx'] * 7919 + p['ty'])))
                coast = near_sea(p['tx'], p['ty']) if near_sea else False
                k = pick(COAST_MIX if coast else INLAND_MIX, u)
            p['dine'] = k
            if f == files[-1]:
                stats[k] = stats.get(k, 0) + 1
        with open(f, 'w', encoding='utf-8') as fo:
            fo.write(json.dumps(pois, ensure_ascii=False, separators=(',', ':')) if compact else json.dumps(pois, ensure_ascii=False, indent=1))
    if not quiet:
        print(region, sum(stats.values()), dict(sorted(stats.items(), key=lambda x: -x[1])))
    return stats


if __name__ == '__main__':
    regions = sys.argv[1:] or sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(PUB, '*/pois.json')))
    tot = {}
    for r in regions:
        s = classify_region(r) or {}
        for k, v in s.items():
            tot[k] = tot.get(k, 0) + v
    print('합계', sum(tot.values()), dict(sorted(tot.items(), key=lambda x: -x[1])))
