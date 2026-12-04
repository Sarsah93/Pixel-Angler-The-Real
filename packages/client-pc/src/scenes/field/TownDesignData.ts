/**
 * @file TownDesignData.ts
 * @description 340차 — 설계 격자(`design.json` · 계획기 `tools/town_plan/plan.mjs --game`)를 엔진이 읽는 옛 형식으로 푼다.
 *
 * 재설계 지역도 걷기 · 충돌 · 교통 · 가게 문 · 미니맵은 옛 길 그대로 돈다 — 그 길이 읽는 것(지형 글자 · 도로 벡터 · 건물 윤곽 · 가게 자리)을
 * 설계 격자에서 다시 만들어 줄 뿐이다. 옛 데이터 파일(`seamless.json` · `roads.json` · `buildings.json` · `pois.json`)은 건드리지 않는다.
 *
 * 끄는 법(dev): 주소에 `?design=0` — 옛 지도로 연다(비교 · 문제 가르기).
 * 계획서 `.agents/MAP_REDESIGN_SPEC.md` §5.
 */

import type { RegionBuilding, RegionOverpass, RegionPoi, RegionRoad } from '@tra/core';
import type { TownBuilding, TownDesign } from './TownArt.js';

/** 설계 격자를 구워 둔 데이터 지역 */
export const DESIGNED_REGIONS: ReadonlySet<string> = new Set([
  'sokcho_v2',
  // 344차 — 다른 데이터 지역 14(지역 설정 `tools/town_plan/regions/<지역>.json` — 큰길 셋은 자동 · 물가 옛 길은 둔다)
  'busan_gamcheon', 'busan_baegunpo', 'ulsan', 'pohang_guryongpo', 'geoje_east', 'geoje_south', 'yeosu_city',
  'taean_anheung', 'taean_manripo', 'jeju_city', 'jeju_moseulpo', 'jeju_seogwipo', 'ulleung', 'dokdo', 'incheon_yeonan',
]);

/**
 * PIXEL_GRID 7(2026-12-04) — OSM 방호 시설 · 계단(`barriers.json` — 워크플로 「OSM 방호 시설 수집」)이 있는 데이터 지역.
 * 없는 지역에서 읽으면 SPA 폴백 HTML → JSON 파싱 pageerror라 목록으로 거른다. 수집이 늘면 여기에 더한다.
 */
export const BARRIER_REGIONS: ReadonlySet<string> = new Set([
  'busan_baegunpo', 'busan_gamcheon', 'dokdo', 'geoje_east', 'geoje_south', 'incheon_yeonan',
  'jeju_city', 'jeju_seogwipo', 'sokcho_v2', 'taean_anheung', 'ulleung', 'ulsan',
  'jeju_moseulpo', 'pohang_guryongpo', 'taean_manripo', 'yeosu_city',   // 수집 요청 3(오류 페이지 캐시를 고친 뒤)
]);

/** `barriers.json` 한 벌 — 좌표는 타일 격자(설계 칸에서 c0 · r0를 빼기 전) */
export interface RegionBarriers {
  lines: { kind: string; pts: [number, number][] }[];
  points: { kind: string; x: number; y: number }[];
}

/** OSM 계단(highway=steps)이 지나는 설계 칸 번호(r × cols + c) — 해변 · 안벽 방지턱이 그 자리를 계단 · 사다리로 튼다 */
export function osmStepCells(b: RegionBarriers | undefined, d: TownDesign | undefined): Set<number> {
  const out = new Set<number>();
  if (!b || !d) return out;
  const c0 = d.c0, r0 = d.r0;
  for (const ln of b.lines) {
    if (ln.kind !== 'steps') continue;
    for (let i = 0; i + 1 < ln.pts.length; i++) {
      const [ax, ay] = ln.pts[i]!, [bx, by] = ln.pts[i + 1]!;
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
      for (let k = 0; k <= n; k++) {
        const c = Math.floor(ax + ((bx - ax) * k) / n) - c0, r = Math.floor(ay + ((by - ay) * k) / n) - r0;
        if (c >= 0 && r >= 0 && c < d.cols && r < d.rows) out.add(r * d.cols + c);
      }
    }
  }
  return out;
}

/** 그 데이터 지역을 재설계 지도로 여는가 */
export function designEnabled(dataRegion: string | undefined): boolean {
  if (!dataRegion || !DESIGNED_REGIONS.has(dataRegion)) return false;
  try {
    if (new URLSearchParams(globalThis.location?.search ?? '').get('design') === '0') return false;
  } catch { /* 주소를 못 읽는 환경 — 켠 채로 */ }
  return true;
}

/** 설계 건물 번호 → 건물 단위 id */
export const designBuildingId = (i: number): string => `td_${i}`;
/** 건물 단위 id → 설계 건물 번호(설계 건물이 아니면 −1) */
export const designBuildingIndex = (id: string): number => (id.startsWith('td_') ? Number(id.slice(3)) : -1);

const KIND: Record<string, RegionBuilding['kind']> = {
  house: 'house', hall: 'industrial', public: 'public', terminal: 'public', villa: 'apartments', lodging: 'apartments',
};

/** 건물 윤곽 — 네모(칸 좌표 · 시계 방향). 문은 남쪽 변이다 */
export function designBuildings(d: TownDesign): RegionBuilding[] {
  return d.buildings.map((b: TownBuilding, i: number): RegionBuilding => ({
    id: designBuildingId(i),
    kind: KIND[b.kind] ?? 'commercial',
    levels: b.floors,
    ...(b.name ? { name: b.name } : {}),
    pts: [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.d], [b.x, b.y + b.d]],
  }));
}

/**
 * 도로 벡터 — 차가 다니는 길(큰길 4칸 · 동네 길 2칸)만. 가운데 줄 = 격자 줄이라 좌표가 그대로 가운데 줄이다.
 * 이어진 토막(두 토막만 만나는 마디)은 한 줄로 잇는다 — 교통이 마디마다 멈칫하지 않게.
 */
export function designRoads(d: TownDesign): RegionRoad[] {
  type Seg = { a: string; b: string; tier: number; line: number; used: boolean };
  const key = (x: number, y: number): string => `${x},${y}`;
  const segs: Seg[] = d.lanes.filter((s) => s.tier <= 2 && (s.ax !== s.bx || s.ay !== s.by))
    .map((s) => ({ a: key(s.ax, s.ay), b: key(s.bx, s.by), tier: s.tier, line: s.line ?? 0, used: false }));
  const at = new Map<string, Seg[]>();
  for (const s of segs) for (const k of [s.a, s.b]) { const l = at.get(k); if (l) l.push(s); else at.set(k, [s]); }
  const pt = (k: string): [number, number] => { const [x, y] = k.split(',').map(Number); return [x, y]; };
  const out: RegionRoad[] = [];
  /** 한쪽 끝에서 이어 붙일 수 있는 다음 토막 — 그 마디에 토막이 둘뿐이고 등급이 같을 때 */
  const next = (node: string, from: Seg): Seg | null => {
    const l = at.get(node) ?? [];
    if (l.length !== 2) return null;
    const o = l[0] === from ? l[1] : l[0];
    return !o.used && o.tier === from.tier && o.line === from.line ? o : null;
  };
  for (const s of segs) {
    if (s.used) continue;
    s.used = true;
    const chain: string[] = [s.a, s.b];
    for (let cur = s, node = s.b; ;) { const n = next(node, cur); if (!n) break; n.used = true; node = n.a === node ? n.b : n.a; chain.push(node); cur = n; }
    for (let cur = s, node = s.a; ;) { const n = next(node, cur); if (!n) break; n.used = true; node = n.a === node ? n.b : n.a; chain.unshift(node); cur = n; }
    out.push({
      cls: s.tier === 1 ? 'primary' : s.line ? 'tertiary' : 'residential',
      w: s.tier === 1 ? 4 : 2,
      lanes: s.tier === 1 ? 2 : 1,
      pts: chain.map(pt),
    });
  }
  // 고가 · 대교 — 차는 상판 위를 달린다(옛 지도와 같다). 두 끝이 편 길의 마디라 그래프가 이어진다
  for (const r of d.deckRoads ?? []) {
    const pts = r.pts.filter((p, i) => i === 0 || p[0] !== r.pts[i - 1][0] || p[1] !== r.pts[i - 1][1]);
    if (pts.length >= 2) out.push({ cls: 'tertiary', w: 4, lanes: 1, pts });
  }
  return out;
}

/** 가게 자리 — 계획기가 문을 정한 가게는 그 문 앞 칸으로 옮긴다(문 · [F] 자리 · 미니맵 핀이 그 좌표를 쓴다) */
export function designPois(d: TownDesign, pois: RegionPoi[]): RegionPoi[] {
  const map = d.poiDoor;
  if (!map) return pois;
  return pois.map((p, i) => { const q = map[String(i)]; return q ? { ...p, tx: q[0], ty: q[1] } : p; });
}

/**
 * 고가 · 대교 — 재설계 지도에서는 곧게 편 줄(`design.overpasses`)로 놓는다. 손 패치(`patch.overpasses`)는 건드리지 않는다
 * (dev 편집기가 패치를 통째로 저장한다 — 실제 모양이 덮이면 안 된다). 아치는 새 길이에 맞게 줄인다.
 */
export function designOverpasses(d: TownDesign, real: RegionOverpass[]): RegionOverpass[] {
  const by = new Map((d.overpasses ?? []).map((o) => [o.id, o]));
  return real.map((o) => {
    const dz = by.get(o.id);
    const pts = dz?.pts;
    if (!dz || !pts || pts.length < 2) return o;
    const len = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]);
    // 343차 — 옆 계단은 설계 격자가 정한다(편 줄의 호길이라 손 패치의 실제 모양에는 맞지 않는다)
    return { ...o, pts: pts.map((p) => [p[0], p[1]] as [number, number]), ...(o.arch ? { arch: [Math.min(o.arch[0], len * 0.1), Math.min(o.arch[1], len * 0.55)] as [number, number] } : {}),
      ...(dz.stairs?.length ? { stairs: dz.stairs.map((q) => ({ s: q.s, side: q.side })) } : {}) };
  });
}

/** 소품을 청크마다 — [id 번호, x × 100, y × 100] 세 값씩. 자리는 그림의 밑 가운데(칸 좌표) */
export function designPropsByChunk(d: TownDesign, chunkTiles: number, chunkCols: number): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const list = d.propList ?? [];
  for (let i = 0; i + 2 < list.length; i += 3) {
    const tx = list[i + 1] / 100, ty = list[i + 2] / 100;
    if (tx < 0 || ty < 0 || tx >= d.cols || ty >= d.rows + 1) continue;      // 지도 밖(계획기 여유 칸의 것)은 버린다
    const cx = Math.floor(tx / chunkTiles), cy = Math.floor(Math.min(d.rows - 0.01, ty) / chunkTiles);
    const k = cy * chunkCols + cx;
    const l = out.get(k);
    if (l) l.push(list[i], list[i + 1], list[i + 2]); else out.set(k, [list[i], list[i + 1], list[i + 2]]);
  }
  return out;
}

/** 지도(미니맵 · 전체 지도) 색 — 설계 격자의 땅 종류대로. 건물 칸은 부르는 쪽 지형 색(건물)을 쓴다 */
const MINI_GROUND: Record<string, number> = {
  '~': 0x4a86b0, '-': 0x5f9cc4, s: 0xe2d2a2, k: 0x8d887c, q: 0xb9b6af, b: 0x9aa5b0, t: 0x6d747c,
  a: 0x4c4f54, P: 0x5d6068, y: 0xc4bba6, v: 0xcfc8b6, z: 0xc79d7c, d: 0xb59a6e, g: 0x7ba352,
};
export function designMiniColor(d: TownDesign): (c: number, r: number) => number | undefined {
  const terr = d.terrain;
  return (c, r) => (terr?.[r]?.[c] === '#' ? undefined : MINI_GROUND[d.ground[r]?.[c] ?? '']);
}

/** 살림집(가게가 들지 않은 집 · 빌라)의 문 앞 칸 — 인물의 집 문을 설계 건물에 붙일 때 쓴다 */
export function designHomeDoors(d: TownDesign): { i: number; col: number; row: number; far: number }[] {
  const out: { i: number; col: number; row: number; far: number }[] = [];
  d.buildings.forEach((b, i) => {
    // 가게가 든 건물 · 장터 · 주유소 · 터미널은 집이 아니다. 항구 쪽처럼 살림집이 드문 곳은 창고 · 숙소 · 공공 건물의 문도 쓴다(조금 덜 좋게 — `far`)
    const home = b.kind === 'house' || b.kind === 'villa';
    if ((!home && b.kind !== 'hall' && b.kind !== 'lodging' && b.kind !== 'public') || b.units.some((u) => u.poi !== undefined)) return;
    const u = b.units[0];
    out.push({ i, col: b.x + (u ? u.dx + u.door : Math.floor(b.w / 2)), row: b.y + b.d, far: home ? 0 : 8 });
  });
  return out;
}
