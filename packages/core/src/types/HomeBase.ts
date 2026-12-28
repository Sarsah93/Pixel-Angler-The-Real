/**
 * @file HomeBase.ts
 * @description 홈타운(집) 거점 스키마 — 오브젝트 인스턴스/영속·칸 단위 배치·수족관·하우스 확장·교통비
 *
 * HOMETOWN_HOME_SPEC (2026-07-28, rev4):
 *  - 모든 맵 오브젝트(나무/바위/가구/수족관/울타리)는 정적 베이크가 아니라 **인스턴스**
 *    (instanceId) — 맵의 초기 배치 목록 − removed + moved + placed(플레이어 설치)가
 *    유효 상태이며, 변경분은 WorldObjectState로 세이브에 영속된다.
 *  - 설치형 아이템(텃밭/울타리/수족관/가구)은 지정 자리가 없다 — PlacementRule의
 *    footprint·허용 지형·scope로 canPlaceAt이 칸 단위 판정(프리뷰 초록/빨강)한다.
 *  - 수족관 2종(활어 업소용/관상용)은 스펙+저장 골격만 이번 단계 (시뮬은 후속).
 *
 * 순수 TS — 렌더/브라우저 API 없음.
 */

import type { CatchFish } from './CatchFish.js';
import type { RegionTerrain } from './RegionMap.js';

// ─────────────────────────────────────────────
// 맵 오브젝트 (인스턴스)
// ─────────────────────────────────────────────

/** 오브젝트 종류 */
export type MapObjectType =
  | 'tree' | 'rock' | 'stump' | 'well' | 'tidalRock' | 'farmPlot' | 'pier'
  | 'fence' | 'furniture' | 'aquarium_live' | 'aquarium_display'
  | 'door' | 'busStop' | 'clinic' | 'workbench'
  | 'mailbox';   // 296차 — 집 앞 우편함(유찰품 · 받지 못한 물건이 온다)

/** 상호작용 종류 (구현 전 예약 포함 — chop=벌목, mine=채굴, gather=해루질/채집, till=개간) */
export type MapObjectInteract =
  | 'none' | 'chop' | 'mine' | 'gather' | 'till' | 'board'
  | 'save' | 'storage' | 'aquarium' | 'door' | 'bus' | 'cook' | 'clinic' | 'craft' | 'well'
  | 'mailbox';   // 296차 — [F] 우편함 열기

/** 맵 오브젝트 인스턴스 — 초기 배치/플레이어 설치 공통 */
export interface MapObject {
  /** 개체 고유 id — 이동/제거/영속의 키 */
  instanceId: string;
  type: MapObjectType;
  /** 타일 좌표 (footprint 좌상단) */
  tx: number;
  ty: number;
  /** footprint 칸 수 (기본 1×1) */
  fw?: number;
  fh?: number;
  /** 이동 불가(충돌) 여부 */
  collides: boolean;
  interact?: MapObjectInteract;
  /** 배치 모드에서 이동 가능 (가구·설치형 true / 지형물 false) */
  movable: boolean;
  /** 제거 가능 (나무=벌목, 바위=채굴, 설치물=회수) */
  removable: boolean;
  placedByPlayer?: boolean;
  /** 305차 — 홈타운 마당에 놓은 것의 주인(집 id · 텃밭 구획 · 울타리 · 수조). 구세이브는 로드 때 본인 것으로 채운다 */
  ownerHomeId?: string;
  /** 회수 시 돌려줄 인벤토리 아이템 id (플레이어 설치물) */
  itemId?: string;
  /** 수족관 스펙 id (type aquarium_* 전용) */
  specId?: string;
}

/** 맵별 오브젝트 월드 상태 — 세이브 영속 (초기 배치 − removed + moved + placed) */
export interface WorldObjectState {
  /** 벌목/채굴/회수로 사라진 초기 오브젝트 */
  removedIds: string[];
  /** 초기 오브젝트 위치 변경분 */
  moved: { instanceId: string; tx: number; ty: number }[];
  /** 플레이어가 설치한 오브젝트 */
  placed: MapObject[];
}

export function createEmptyWorldObjectState(): WorldObjectState {
  return { removedIds: [], moved: [], placed: [] };
}

/** 초기 배치 + 월드 상태 → 유효 오브젝트 목록 */
export function effectiveObjects(initial: MapObject[], state: WorldObjectState | undefined): MapObject[] {
  if (!state) return initial.slice();
  const removed = new Set(state.removedIds);
  const movedMap = new Map(state.moved.map((m) => [m.instanceId, m]));
  const out: MapObject[] = [];
  for (const o of initial) {
    if (removed.has(o.instanceId)) continue;
    const mv = movedMap.get(o.instanceId);
    out.push(mv ? { ...o, tx: mv.tx, ty: mv.ty } : o);
  }
  return out.concat(state.placed);
}

// ─────────────────────────────────────────────
// 칸 단위 자유 배치 (PlacementRule / canPlaceAt)
// ─────────────────────────────────────────────

/** 배치 허용 지형 — RegionTerrain + 실내 바닥('floor') */
export type PlaceTerrain = RegionTerrain | 'floor';

export interface PlacementRule {
  /** 차지 칸 (텃밭 4×3, 활어수조 3×2, 울타리 1×1 …) */
  footprint: { w: number; h: number };
  /** 허용 지형 (~바다/#건물은 자동 배제) */
  allowedTerrain: PlaceTerrain[];
  scope: ('interior' | 'exterior')[];
  /** 필요 도구 (텃밭=괭이 등 — 선택, 후속) */
  requiresTool?: string;
}

/** canPlaceAt이 소비하는 월드 뷰 (씬이 클로저로 전달) */
export interface PlaceWorld {
  cols: number;
  rows: number;
  /** 타일 지형 조회 (범위 밖 null). 실내 씬은 'floor' 반환 */
  terrainAt: (c: number, r: number) => PlaceTerrain | null;
  /** 유효 오브젝트 목록 (초기 − removed + moved + placed) — 겹침 금지 판정 대상 */
  objects: MapObject[];
  scope: 'interior' | 'exterior';
}

export interface PlacementCheck {
  ok: boolean;
  /** footprint 각 칸의 판정 (프리뷰 초록/빨강 렌더용) */
  cells: { c: number; r: number; ok: boolean }[];
}

/** 오브젝트 footprint가 (c,r) 칸을 덮는지 */
function objectCovers(o: MapObject, c: number, r: number): boolean {
  const fw = o.fw ?? 1, fh = o.fh ?? 1;
  return c >= o.tx && c < o.tx + fw && r >= o.ty && r < o.ty + fh;
}

/**
 * 칸 단위 배치 판정 — footprint 전 칸에 대해
 *  ① 지형이 allowedTerrain 포함 ② 오브젝트 겹침 없음 ③ scope 일치.
 * 설치물의 collides는 이후 판정에 다시 영향(연쇄) — objects에 placed가 포함되므로 자동.
 */
export function canPlaceAt(tx: number, ty: number, rule: PlacementRule, world: PlaceWorld): PlacementCheck {
  if (!rule.scope.includes(world.scope)) {
    return { ok: false, cells: [] };
  }
  const cells: { c: number; r: number; ok: boolean }[] = [];
  let ok = true;
  for (let dr = 0; dr < rule.footprint.h; dr++) {
    for (let dc = 0; dc < rule.footprint.w; dc++) {
      const c = tx + dc, r = ty + dr;
      let cellOk = c >= 0 && c < world.cols && r >= 0 && r < world.rows;
      if (cellOk) {
        const t = world.terrainAt(c, r);
        cellOk = t !== null && rule.allowedTerrain.includes(t);
      }
      if (cellOk && world.objects.some((o) => objectCovers(o, c, r))) cellOk = false;
      if (!cellOk) ok = false;
      cells.push({ c, r, ok: cellOk });
    }
  }
  return { ok, cells };
}

/**
 * 설치형 정의 — 인벤토리 아이템(InvItem.placeKey)이 참조.
 * 목업의 텃밭/수족관 위치 표시는 전부 "예시 위치" — 실제로는 어디든 이 규칙으로 설치.
 */
export interface PlacementDef {
  key: string;
  label: string;
  objectType: MapObjectType;
  rule: PlacementRule;
  collides: boolean;
  interact?: MapObjectInteract;
}

export const PLACEMENT_DEFS: Record<string, PlacementDef> = {
  /**
   * 텃밭 한 구획 = 4×3칸. 247차 — 한 칸 = 2×2 타일(사용자 「한 칸이 캐릭터 머리보다 작아 어느 칸인지 알기 어렵다 — 2×2를 한 칸으로」)
   * → 발자국 8×6 타일. 칸 수(`FARM_CELLS`)와 자람 계산은 그대로다. 구세이브의 4×3 구획은 씬이 자리가 나면 넓힌다.
   */
  farm_plot: {
    key: 'farm_plot', label: '텃밭 (개간)', objectType: 'farmPlot',
    rule: { footprint: { w: 8, h: 6 }, allowedTerrain: ['grass'], scope: ['exterior'] },
    collides: false, interact: 'till',
  },
  /**
   * 고급 제작대 (129차 P7) — 설치 후 근접 [F] 로 고급 도면(루어·에기·통발·로드·릴)을 연다.
   * 기본 제작(U 창 '제작' 탭)은 설치 없이 되고, **이 제작대는 고급 품목 전용**이다(§2-5).
   * ⚠ scope 는 **exterior 만**이다 — 실내 배치 모드가 아직 없다(44차 잔여: 스키마만 완비).
   *   실내 작업대가 자연스럽긴 하나, 놓을 수 없는 곳을 목록에 띄우지 않는다.
   *   설치 자체는 홈타운에서만 된다(`startPlacement` 규칙).
   */
  workbench: {
    key: 'workbench', label: '작업대', objectType: 'workbench',
    rule: { footprint: { w: 2, h: 1 }, allowedTerrain: ['grass', 'land', 'sidewalk'], scope: ['exterior'] },
    collides: true, interact: 'craft',
  },
  fence: {
    key: 'fence', label: '울타리', objectType: 'fence',
    rule: { footprint: { w: 1, h: 1 }, allowedTerrain: ['grass', 'land'], scope: ['exterior'] },
    collides: true,
  },
  aquarium_live: {
    key: 'aquarium_live', label: '활어 수조 (업소용)', objectType: 'aquarium_live',
    rule: { footprint: { w: 3, h: 2 }, allowedTerrain: ['grass', 'land', 'floor'], scope: ['interior', 'exterior'] },
    collides: true, interact: 'aquarium',
  },
  aquarium_display: {
    key: 'aquarium_display', label: '관상용 수족관', objectType: 'aquarium_display',
    rule: { footprint: { w: 2, h: 1 }, allowedTerrain: ['floor'], scope: ['interior'] },
    collides: true, interact: 'aquarium',
  },
};

// ─────────────────────────────────────────────
// 수족관 2종 (rev3 · 412 보관 수조)
// ─────────────────────────────────────────────

export interface AquariumSpec {
  id: string;
  /** 활어 업소용(횟집 수조) / 관상용(전시) */
  kind: 'live_commercial' | 'ornamental';
  placeable: ('interior' | 'exterior')[];
  sizeTiles: { w: number; h: number };
  /** 수용 마릿수 · 모두의 무게(kg) · 가장 긴 몸(cm) */
  capacity: number;
  maxKg: number;
  maxCm: number;
  /** 414 — 칸막이를 뺀 채일 때 가장 긴 몸(cm). 없으면 칸막이가 없는 수조 */
  openMaxCm?: number;
}

export const AQUARIUM_SPECS: Record<string, AquariumSpec> = {
  aq_live_std: {
    id: 'aq_live_std', kind: 'live_commercial', placeable: ['interior', 'exterior'],
    sizeTiles: { w: 3, h: 2 }, capacity: 12, maxKg: 20, maxCm: 60, openMaxCm: 90,
  },
  aq_display_std: {
    id: 'aq_display_std', kind: 'ornamental', placeable: ['interior'],
    sizeTiles: { w: 2, h: 1 }, capacity: 3, maxKg: 6, maxCm: 45,
  },
};

/** 수조가 놓인 곳 — 집 · 횟집 가게(나중) */
export type TankPlace = 'home' | 'shop';
/** 칸막이 왼쪽 · 오른쪽 */
export type TankSide = 0 | 1;
/** 장사 몫 · 내 몫 */
export type TankLot = 'trade' | 'mine';

/** 412 — 보관 수조 속 한 마리 */
export interface TankBody {
  uid: string;
  side: TankSide;
  /** 넣을 때의 고기(꼬리표까지) — 빠진 살은 꺼낼 때 던다 */
  fish: CatchFish;
  /** 기력 0 ~ 100 */
  vigor: number;
  /** 넘긴 밤 */
  nights: number;
  dead: boolean;
  lot: TankLot;
}

/** 보관 수조 한 대 — 설치물 instanceId를 키로 저장한다. 규칙은 `simulation/LiveTank` */
export interface AquariumState {
  specId: string;
  place: TankPlace;
  /** 마지막으로 셈한 이야기 날짜 */
  lastDay: number;
  bodies: TankBody[];
  nextUid: number;
  /** 414 — 칸막이를 뺐다(한 통 — 큰 고기가 들어가고, 서로 다치는 사이는 함께 못 둔다). 없으면 칸막이가 있다 */
  open?: true;
}

// ─────────────────────────────────────────────
// 하우스 확장 (Tier 0 원룸 → 평수/지하/2층)
// ─────────────────────────────────────────────

export interface HouseTier {
  tier: 0 | 1 | 2 | 3;
  /** Tier별 실내 맵 (JSON/파라메트릭 레이아웃 id — 교체 방식, 가구 배치는 이전) */
  interiorMapId: string;
  sizeW: number;
  sizeH: number;
  features: ('kitchen' | 'basement' | 'floor2' | 'storage')[];
}

export const HOUSE_TIERS: HouseTier[] = [
  { tier: 0, interiorMapId: 'home_t0', sizeW: 12, sizeH: 10, features: [] },
  { tier: 1, interiorMapId: 'home_t1', sizeW: 16, sizeH: 12, features: ['kitchen'] },
  { tier: 2, interiorMapId: 'home_t2', sizeW: 16, sizeH: 12, features: ['kitchen', 'basement'] },
  { tier: 3, interiorMapId: 'home_t3', sizeW: 16, sizeH: 12, features: ['kitchen', 'basement', 'floor2'] },
];

// ─────────────────────────────────────────────
// 교통수단 · 출조 요금
// ─────────────────────────────────────────────

/**
 * 교통수단 프로필 — 추후 자가용/보트 확장 대비.
 * (자전거는 필드 내 이동 수단(기존 R키 구현)이므로 여기 불포함)
 */
export interface TransportProfile {
  id: 'bus' | 'car' | 'boat';
  label: string;
  fareMode: 'flat' | 'perRegion';
  baseFareKrw: number;
}

export const TRANSPORT_PROFILES: Record<string, TransportProfile> = {
  bus: { id: 'bus', label: '출조 버스', fareMode: 'flat', baseFareKrw: 10000 },
};

/** 출조 요금 산출 — 현재 일괄(flat). regionId는 perRegion 확장 자리 */
export function computeTravelFare(_regionId: string, transport: 'bus' | 'car' | 'boat' = 'bus'): number {
  const p = TRANSPORT_PROFILES[transport];
  return p ? p.baseFareKrw : 10000;
}

// ─────────────────────────────────────────────
// 홈타운 초기 배치 (hometown_home — 목업 레이아웃 기준)
// ─────────────────────────────────────────────

/** 새 게임/기본 진입 스폰 — 집 문 앞 */
export const HOMETOWN_SPAWN = { col: 23, row: 9 };

/**
 * 홈타운 초기 오브젝트 배치.
 * 나무/바위 = removable(추후 벌목/채굴), 문/버스정류장 = 트리거.
 * (JSON objects 배열 대신 core 데이터로 관리 — 타입 안전 + 재생성 없이 조정 가능.
 *  타 지역 오브젝트가 생기면 JSON 스키마로 이관 검토)
 */
export const HOMETOWN_OBJECTS: MapObject[] = [
  // 집 문 (집 남쪽 벽 중앙) → 실내 진입
  { instanceId: 'home_door', type: 'door', tx: 23, ty: 7, collides: false, interact: 'door', movable: false, removable: false },
  // 296차 — 집 앞 우편함(문 앞 길 오른쪽 · 벽 띠(7행) 아래 두 칸 — 깃발 · 느낌표가 벽에 가리지 않는 자리 · 사용자 결정 2026-11-02).
  //  위판 유찰품 · 가방이 가득해 받지 못한 물건이 여기로 온다
  { instanceId: 'mailbox_1', type: 'mailbox', tx: 24, ty: 10, collides: true, interact: 'mailbox', movable: false, removable: false },
  // 버스정류장 (남동쪽 길 끝) → 전국 지도(출조)
  { instanceId: 'bus_stop', type: 'busStop', tx: 42, ty: 27, collides: true, interact: 'bus', movable: false, removable: false },
  // 우물 (188차 — [F] 물 마시기 · 프롤로그 「우물물을 한 모금 마신다」)
  { instanceId: 'well_1', type: 'well', tx: 31, ty: 10, collides: true, interact: 'well', movable: false, removable: false },
  // 보건소 (129차 P7 — 병원 진료. 구급품으로 못 고치는 감기·독감·생물중독은 여기서 치료한다)
  //  ⚠ 출조 지역(속초 등)의 병원은 OSM 태그(amenity=hospital|clinic)를 받아와야 하는데
  //    파이프라인 질의에 빠져 있었다 → 질의·POI_TAGS는 추가했고, 이미 구운 지역은
  //    `tools/backfill_hospital_poi.py` 로 채운다(네트워크 필요). 홈타운은 절차 배치라 즉시 사용 가능.
  //  386 — 7 × 4칸 한 채(3D로 구운 그림 `home_clinic` · 문은 아래 가운데 열 38)
  { instanceId: 'clinic_1', type: 'clinic', tx: 35, ty: 7, fw: 7, fh: 4, collides: true, interact: 'clinic', movable: false, removable: false },
  // 선착장 (바다 위 — 추후 개인 보트 출조)
  { instanceId: 'pier_1', type: 'pier', tx: 9, ty: 13, fw: 5, fh: 1, collides: false, interact: 'board', movable: false, removable: false },
  // 숲 — 상단 (추후 벌목)
  { instanceId: 'tree_n1', type: 'tree', tx: 31, ty: 3, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n2', type: 'tree', tx: 35, ty: 2, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n3', type: 'tree', tx: 40, ty: 4, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n4', type: 'tree', tx: 44, ty: 2, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n5', type: 'tree', tx: 17, ty: 3, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n6', type: 'tree', tx: 14, ty: 6, collides: true, interact: 'chop', movable: false, removable: true },
  // 숲 — 우측/하단
  // 387 — 집 · 보건소 둘레 들판에 나무를 더 심는다(사용자 「흙 길을 제외한 들판 부분들에(집과 병원 주변) 나무와 야생 풀」)
  { instanceId: 'tree_n7', type: 'tree', tx: 30, ty: 1, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n8', type: 'tree', tx: 38, ty: 1, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_n9', type: 'tree', tx: 46, ty: 5, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_e3', type: 'tree', tx: 43, ty: 8, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_e4', type: 'tree', tx: 46, ty: 15, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_e5', type: 'tree', tx: 43, ty: 22, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_e6', type: 'tree', tx: 46, ty: 25, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_e1', type: 'tree', tx: 45, ty: 12, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_e2', type: 'tree', tx: 44, ty: 18, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_s1', type: 'tree', tx: 24, ty: 24, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_s2', type: 'tree', tx: 29, ty: 27, collides: true, interact: 'chop', movable: false, removable: true },
  { instanceId: 'tree_s3', type: 'tree', tx: 20, ty: 28, collides: true, interact: 'chop', movable: false, removable: true },
  // 바위 (추후 채굴)
  { instanceId: 'rock_1', type: 'rock', tx: 33, ty: 19, collides: true, interact: 'mine', movable: false, removable: true },
  { instanceId: 'rock_2', type: 'rock', tx: 18, ty: 20, collides: true, interact: 'mine', movable: false, removable: true },
  // 갯바위 (좌하 만 — 추후 해루질/채집. 바다 타일 위라 이동 자체가 막혀 collides 불필요)
  { instanceId: 'tidal_1', type: 'tidalRock', tx: 14, ty: 28, collides: false, interact: 'gather', movable: false, removable: false },
  { instanceId: 'tidal_2', type: 'tidalRock', tx: 16, ty: 30, collides: false, interact: 'gather', movable: false, removable: false },
];
