/**
 * @file Fp3dStage.ts
 * @description 373 3D 1인칭 낚시 무대 — 지역 설계 격자(`design.json`)에서 낚시꾼이 선 자리 둘레를 잘라
 * 3D 엔진(`client-pc/src/fp3d/fp3dEngine.mjs`)이 읽는 무대 묶음으로 만든다.
 *
 * - 지형 칸(5m) · 건물 발자국(층수) · 등대 · 소품 일부(배 · 부표 · 가로등 · 나무 · 바위 · 차)만 싣는다.
 * - 같은 자리는 언제나 같은 무대다(설계 격자 · 칸 좌표만 쓴다 — 난수 없음).
 * - 지역마다 위도 · 경도(해 자리) · 달마다 표층 수온 · 먼 산 모양을 함께 싣는다.
 * - 시험장(`tools/fp3d_stage_data.mjs`)도 이 함수로 자른다.
 *
 * 순수 로직 — 렌더링 · 브라우저 API 없음.
 */

/** 설계 격자에서 읽는 것만(클라이언트 `TownDesign`의 부분 모양) */
export interface Fp3dDesignLike {
  terrain: string[];
  tileMeters?: number;
  buildings?: ReadonlyArray<{ x: number; y: number; w: number; d: number; floors: number; kind: string; seed: number; landmark?: boolean | number }>;
  propIds?: readonly string[];
  /** [소품 번호, x × 100, y × 100] 반복 */
  propList?: readonly number[];
}

/** 등대(`lights.json`) */
export interface Fp3dLightLike {
  tx: number;
  ty: number;
  colour?: string;
  kind?: string;
  name?: string | null;
}

/** 낚시 자리 — 잘라 낸 격자 칸 좌표(소수) · 바라보는 쪽(북 0° · 시계 방향) */
export interface Fp3dSpot {
  id: string;
  name: string;
  x: number;
  y: number;
  facing: number;
}

/** 먼 산 — 설악(속초 서쪽 큰 산줄기) · 땅(잘라 낸 격자에서 땅이 있는 쪽에만 낮은 산) · 없음(섬 · 먼바다) */
export type Fp3dMountains = 'seorak' | 'land' | 'none';

/** 3D 엔진이 읽는 무대 */
export interface Fp3dStage {
  region: string;
  tileM: number;
  x0: number;
  y0: number;
  W: number;
  H: number;
  rows: string[];
  /** [x, y, w, d, 층, 종류 번호, 씨앗, 랜드마크 0/1] — 잘라 낸 칸 좌표 */
  buildings: number[][];
  kinds: string[];
  /** [소품 번호, x, y] */
  props: number[][];
  propIds: string[];
  lights: { x: number; y: number; colour: string | undefined; kind: string | undefined; name: string | null }[];
  spots: Fp3dSpot[];
  /** 해 자리 셈 — 위도 · 경도(°) */
  geo: { lat: number; lon: number };
  /** 표층 수온 — [0, 1월 … 12월](°C) */
  sst: number[];
  mountains: Fp3dMountains;
}

/** 지역 바다 — 수온 표 고르기 */
type SeaKey = 'east' | 'eastIsland' | 'southEast' | 'south' | 'west' | 'jeju';

/** 데이터 지역 → 가운데 위도 · 경도(지역 bbox 가운데) · 바다 · 먼 산 */
export const FP3D_REGION_GEO: Readonly<Record<string, { lat: number; lon: number; sea: SeaKey; mountains: Fp3dMountains }>> = {
  sokcho_v2: { lat: 38.203, lon: 128.602, sea: 'east', mountains: 'seorak' },
  busan_gamcheon: { lat: 35.071, lon: 129.015, sea: 'south', mountains: 'land' },
  busan_baegunpo: { lat: 35.106, lon: 129.113, sea: 'south', mountains: 'land' },
  ulsan: { lat: 35.486, lon: 129.425, sea: 'southEast', mountains: 'land' },
  pohang_guryongpo: { lat: 35.989, lon: 129.555, sea: 'southEast', mountains: 'land' },
  geoje_east: { lat: 34.832, lon: 128.7, sea: 'south', mountains: 'land' },
  geoje_south: { lat: 34.749, lon: 128.673, sea: 'south', mountains: 'land' },
  yeosu_city: { lat: 34.745, lon: 127.763, sea: 'south', mountains: 'land' },
  taean_anheung: { lat: 36.672, lon: 126.135, sea: 'west', mountains: 'land' },
  taean_manripo: { lat: 36.788, lon: 126.145, sea: 'west', mountains: 'land' },
  jeju_city: { lat: 33.51, lon: 126.47, sea: 'jeju', mountains: 'land' },
  jeju_moseulpo: { lat: 33.215, lon: 126.255, sea: 'jeju', mountains: 'land' },
  jeju_seogwipo: { lat: 33.242, lon: 126.565, sea: 'jeju', mountains: 'land' },
  ulleung: { lat: 37.485, lon: 130.905, sea: 'eastIsland', mountains: 'land' },
  dokdo: { lat: 37.243, lon: 131.87, sea: 'eastIsland', mountains: 'none' },
  incheon_yeonan: { lat: 37.453, lon: 126.61, sea: 'west', mountains: 'land' },
};

/** 바다마다 달마다 표층 수온 어림(°C · [0, 1월 … 12월]) */
const SST_BY_SEA: Readonly<Record<SeaKey, readonly number[]>> = {
  east: [0, 11, 9.5, 9.5, 11, 14, 17, 20, 23, 22, 19, 16, 13],
  eastIsland: [0, 12, 11, 11, 12, 15, 18, 22, 25, 24, 21, 17, 14],
  southEast: [0, 13, 12, 12, 14, 16, 19, 22, 25, 23, 21, 18, 15],
  south: [0, 14, 13, 13, 14, 17, 19, 23, 26, 25, 22, 19, 16],
  west: [0, 5, 4, 5, 8, 13, 18, 22, 25, 23, 19, 14, 9],
  jeju: [0, 15, 14, 14, 15, 17, 20, 24, 27, 26, 23, 20, 17],
};

/** 건물 종류(엔진 색 · 지붕 고르기 번호) */
export const FP3D_BUILDING_KINDS: readonly string[] = ['house', 'villa', 'restaurant', 'shop', 'cafe', 'lodging', 'hall', 'stalls', 'bank', 'market', 'fuel', 'terminal', 'pharmacy', 'public'];

/** 싣는 소품(엔진이 그리는 것만) */
export const FP3D_PROP_IDS: readonly string[] = ['lamp', 'streettree', 'tree', 'tree2', 'tree_m1', 'pine', 'bush', 'boat', 'buoys', 'buoy', 'buoy_y', 'searock', 'boulder', 'car', 'flag', 'flag_b', 'flag_y', 'parasol', 'netpile', 'crate', 'bench'];

/** 무대 반지름 기본값(칸) — 300칸 = 1.5km(지름 3km · 시험장 속초 무대와 같은 넓이) */
export const FP3D_STAGE_RADIUS = 300;

/** 두 점 사이 방위(북 0° · 시계 방향 · 칸 좌표 — y가 남쪽으로 늘어난다) */
export function fp3dBearing(ax: number, ay: number, bx: number, by: number): number {
  return (Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI + 360) % 360;
}

export interface BuildFp3dStageInput {
  /** 데이터 지역 키(`sokcho_v2` 등) */
  region: string;
  design: Fp3dDesignLike;
  lights?: readonly Fp3dLightLike[];
  /** 선 자리(지도 칸 좌표 · 소수 가능) */
  standX: number;
  standY: number;
  /** 바라보는 쪽(°) */
  facing: number;
  /** 자를 반지름(칸) */
  radius?: number;
  /** 낚시 자리 이름(시험장 표시용) */
  name?: string;
  /** 같은 자리에서 더 볼 쪽(시험장 — 낚시 자리 여럿) */
  extraSpots?: readonly Fp3dSpot[];
  /** 398 — 필드가 세우지 않은 소품(낚시꾼 줄 자리를 비켜 선 매어 둔 배 등 · 소품 id · 지도 칸 좌표) */
  skipProp?: (id: string, x: number, y: number) => boolean;
}

/**
 * 설계 격자를 선 자리 둘레로 잘라 3D 무대를 만든다.
 * 결과의 `spots[0]`이 선 자리다(엔진 원점). 격자 밖은 엔진이 바다로 본다.
 */
export function buildFp3dStage(inp: BuildFp3dStageInput): Fp3dStage {
  const D = inp.design;
  const Hh = D.terrain.length, Ww = D.terrain[0]?.length ?? 0;
  const R = Math.max(16, Math.round(inp.radius ?? FP3D_STAGE_RADIUS));
  const cx = Math.floor(inp.standX), cy = Math.floor(inp.standY);
  const x0 = Math.max(0, cx - R), y0 = Math.max(0, cy - R);
  const x1 = Math.min(Ww, cx + R), y1 = Math.min(Hh, cy + R);
  const inC = (x: number, y: number): boolean => x >= x0 && x < x1 && y >= y0 && y < y1;

  const rows = D.terrain.slice(y0, y1).map((r) => r.slice(x0, x1));
  const buildings = (D.buildings ?? [])
    .filter((b) => inC(b.x, b.y) || inC(b.x + b.w - 1, b.y + b.d - 1))
    .map((b) => [b.x - x0, b.y - y0, b.w, b.d, b.floors, Math.max(0, FP3D_BUILDING_KINDS.indexOf(b.kind)), b.seed % 9973, b.landmark ? 1 : 0]);

  const props: number[][] = [];
  const ids = D.propIds ?? [], pl = D.propList ?? [];
  for (let i = 0; i + 2 < pl.length; i += 3) {
    const id = ids[pl[i]], x = pl[i + 1] / 100, y = pl[i + 2] / 100;
    const k = id ? FP3D_PROP_IDS.indexOf(id) : -1;
    if (k < 0 || !inC(x, y) || inp.skipProp?.(id!, x, y)) continue;
    props.push([k, Math.round((x - x0) * 100) / 100, Math.round((y - y0) * 100) / 100]);
  }

  const lights = (inp.lights ?? [])
    .filter((l) => inC(l.tx, l.ty))
    .map((l) => ({ x: l.tx - x0, y: l.ty - y0, colour: l.colour, kind: l.kind, name: l.name ?? null }));

  const g = FP3D_REGION_GEO[inp.region] ?? { lat: 36, lon: 128, sea: 'south' as SeaKey, mountains: 'land' as Fp3dMountains };
  const stand: Fp3dSpot = { id: 'stand', name: inp.name ?? '', x: inp.standX - x0, y: inp.standY - y0, facing: ((inp.facing % 360) + 360) % 360 };
  const extra = (inp.extraSpots ?? []).map((s) => ({ ...s, x: s.x - x0, y: s.y - y0 }));

  return {
    region: inp.region,
    tileM: D.tileMeters ?? 5,
    x0, y0, W: x1 - x0, H: y1 - y0,
    rows, buildings, kinds: [...FP3D_BUILDING_KINDS], props, propIds: [...FP3D_PROP_IDS], lights,
    spots: [stand, ...extra],
    geo: { lat: g.lat, lon: g.lon },
    sst: [...SST_BY_SEA[g.sea]],
    mountains: g.mountains,
  };
}
