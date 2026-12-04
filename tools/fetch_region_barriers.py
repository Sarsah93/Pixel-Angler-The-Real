"""
PIXEL_GRID 7(2026-12-04) — OSM 방호 시설(차량 추락 방지턱 · 방호벽 · 가드레일 · 연석) · 계단 추출 → `barriers.json`

사용자 답(2026-12-04) — 「OSM 다시 수집 + 규칙으로 채움」. 지역 수집 캐시(`fetch_region_osm.py`)는 barrier 태그를 받지 않아서,
이 도구가 barrier만 따로 받는다(캐시 `pixelazed/_osmcache/<region>_barrier.json` — 있으면 받지 않는다).
계단(highway=steps)은 지역 캐시에 이미 있어 거기서 뽑는다.

출력: packages/client-pc/public/data/<region>/barriers.json
  { "lines": [ { "kind": "guard_rail" | "wall" | "retaining_wall" | "kerb" | "jersey_barrier" | "fence" | "handrail" | "steps", "pts": [[tx, ty], …] } ],
    "points": [ { "kind": "bollard" | "block", "x": tx, "y": ty } ] }
  좌표는 타일 격자(1타일 = 5m · 소수 둘째 자리) — 설계 지도 칸과 같다.

사용: python tools/fetch_region_barriers.py <region> [--offline]   (--offline = 받지 않고 캐시만 — 컨테이너에서는 Overpass가 막혀 있다)
워크플로 「OSM 방호 시설 수집」(.github/workflows/osm-barriers.yml)이 러너에서 돌린다.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_osm_tilemap import load_parts, make_proj, way_pts  # noqa: E402
from fetch_region_osm import SERVERS  # noqa: E402
from regions_config import REGIONS  # noqa: E402

QUERY = """
[out:json][timeout:240];
(
  way["barrier"~"^(guard_rail|wall|retaining_wall|kerb|jersey_barrier|fence|handrail|city_wall)$"]({bbox});
  node["barrier"~"^(bollard|block|kerb)$"]({bbox});
  way["man_made"="embankment"]({bbox});
);
out body; >; out skel qt;
"""
LINE_KINDS = {'guard_rail', 'wall', 'retaining_wall', 'kerb', 'jersey_barrier', 'fence', 'handrail', 'city_wall'}


# 지역 수집 서버 + 하나 더(2026-12-04 — 두 서버가 함께 502 · 오류 페이지를 돌려준 날이 있었다)
BARRIER_SERVERS = SERVERS + ['https://overpass.private.coffee/api/interpreter']


def fetch(region: str, cache: Path) -> dict:
    if cache.exists():
        try:
            doc = json.loads(cache.read_text(encoding='utf-8'))
            if isinstance(doc, dict) and 'elements' in doc:
                return doc
        except ValueError:
            pass
        print(f'[warn] {cache.name} 캐시가 데이터가 아니다(오류 페이지) — 지우고 다시 받는다')
        cache.unlink()
    s, w, n, e = REGIONS[region]['bbox']
    data = urllib.parse.urlencode({'data': QUERY.format(bbox=f'{s},{w},{n},{e}')}).encode('utf-8')
    last = None
    for server in BARRIER_SERVERS:
        for attempt in range(3):
            try:
                req = urllib.request.Request(server, data=data, headers={'User-Agent': 'PixelAnglerTheReal-mapbuilder/2.0 (personal game project)'})
                with urllib.request.urlopen(req, timeout=300) as resp:
                    raw = resp.read()
                doc = json.loads(raw)                      # 오류 페이지(HTML)면 여기서 실패 — 캐시에 쓰지 않는다
                if not isinstance(doc, dict) or 'elements' not in doc:
                    raise ValueError('elements 없음')
                cache.write_bytes(raw)
                return doc
            except Exception as ex:  # noqa: BLE001 — 서버 · 재시도 폴백
                last = ex
                print(f'[warn] {server} 실패({attempt + 1}): {ex}')
                time.sleep(20)
    raise SystemExit(f'모든 Overpass 서버 실패: {last}')


def main() -> None:
    region = sys.argv[1]
    offline = '--offline' in sys.argv
    if region not in REGIONS:
        raise SystemExit(f'지역 없음: {region}')
    root = Path(__file__).resolve().parent.parent
    cache = root / 'pixelazed' / '_osmcache' / f'{region}_barrier.json'
    proj, W, H = make_proj(REGIONS[region]['bbox'])
    lines, points = [], []

    def keep(pts) -> bool:
        return any(0 <= x < W and 0 <= y < H for x, y in pts)

    if cache.exists() or not offline:
        doc = fetch(region, cache)
        nodes = {el['id']: el for el in doc['elements'] if el['type'] == 'node'}
        for el in doc['elements']:
            t = el.get('tags', {})
            if el['type'] == 'way':
                k = t.get('barrier') or ('retaining_wall' if t.get('man_made') == 'embankment' else None)
                if k not in LINE_KINDS:
                    continue
                pts = [(round(x, 2), round(y, 2)) for x, y in way_pts(el, nodes, proj)]
                if len(pts) >= 2 and keep(pts):
                    lines.append({'kind': 'wall' if k == 'city_wall' else k, 'pts': [list(p) for p in pts]})
            elif el['type'] == 'node' and t.get('barrier') in ('bollard', 'block', 'kerb'):
                x, y = proj(el['lat'], el['lon'])
                if 0 <= x < W and 0 <= y < H:
                    points.append({'kind': t['barrier'], 'x': round(x, 2), 'y': round(y, 2)})
    # 계단 — 지역 캐시(highway=steps)
    try:
        nodes, ways, _ = load_parts(root, region)
        for wy in ways.values():
            if wy.get('tags', {}).get('highway') != 'steps':
                continue
            pts = [(round(x, 2), round(y, 2)) for x, y in way_pts(wy, nodes, proj)]
            if len(pts) >= 2 and keep(pts):
                lines.append({'kind': 'steps', 'pts': [list(p) for p in pts]})
    except SystemExit as ex:
        print(f'[warn] 지역 캐시 없음 — 계단 생략: {ex}')
    out = root / 'packages' / 'client-pc' / 'public' / 'data' / region / 'barriers.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({'lines': lines, 'points': points}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    kinds = {}
    for ln in lines:
        kinds[ln['kind']] = kinds.get(ln['kind'], 0) + 1
    print(f'[barriers] {region}: 선 {len(lines)} {kinds} · 점 {len(points)} → {out}')


if __name__ == '__main__':
    main()
