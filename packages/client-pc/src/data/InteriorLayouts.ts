/**
 * @file InteriorLayouts.ts
 * @description 건물 실내 배치 (215차 — 실내 공간 1단계: 가게 · 보건소 · 위판장).
 *
 * 214차에 확정한 실내 공간 설계의 1단계. 집(`HomeInteriorScene`)과 달리 **배치가 데이터**다 —
 * 틀(template) 다섯 가지 × 가게 종류별 변형(진열 상품 색 · 벽 장식)으로 모든 가게가 같은 규칙을 쓴다.
 *  - store  : 편의점 · 식자재마트 · 생활용품점 · 약국 — 벽 진열대 · 냉장 쇼케이스 · 가운데 곤돌라 · 계산대(점원 뒤 담배·상품 벽)
 *  - food   : 음식점 · 카페 · 주점 — 안쪽 주방 카운터(주문) · 탁자와 의자(앉아서 먹으면 식사 보너스)
 *  - tackle : 직판장(낚시점) — 낚싯대 거치대 · 루어 벽 · 미끼 냉장고 · 진열 매대 · 계산대
 *  - clinic : 보건소 — 접수대 · 대기 의자 · 진료 침대 · 약장
 *  - auction: 위판장(수협 활어센터 등) — 위판 창구 · 경매대(경매사) · 고기 상자 줄 · 활어 수조 · 얼음
 *  - home   : 216차(2단계) — 인물의 집 · 공방 · 민박 방. 집 주인이 안에 있고, 다가가 [F]면 같은 대화(R12)
 *
 * 사용자 참고 캡처(옷 가게 · 음식점 탑다운)의 **밀도**를 따랐다 — 벽을 따라 진열, 가운데 섬 진열대,
 * 카운터 뒤 점원, 탁자 사이 통로. 그대로 베끼지 않는다(214차 사용자 지시).
 *
 * 좌표는 칸(tile) 단위 · 원점은 방 왼쪽 위. 위 `FLOOR_TOP` 줄은 벽이다(발이 들어가지 않는다).
 * 방 크기는 집과 같은 화면 틀(576×480 안)에 맞춘다 — 필드 HUD 예약 영역을 피하는 크기(198차 규칙).
 * 363차 — 칸 한 변 = 32px = 1m(바깥 · 내 집과 같은 축척). 가게 18 × 15칸 · 인물 집 15 × 12칸 · 공방 18 × 13칸.
 *   붙박이 그림은 3D로 굽는다(`tools/prerender/fixtures.py` → `PrerenderFixtureArt` · 키 = `fixtureArtKey`).
 */

import type { CharDir, CharRole, DineStyle, DineTable } from '@tra/core';
import { DINE_STYLES, DINE_STYLE_IDS } from '@tra/core';
import type { BuildingKind } from './ShopCatalog.js';

/** 실내 틀 */
export type InteriorTemplate = 'store' | 'food' | 'tackle' | 'clinic' | 'auction' | 'home';

/** [F]로 하는 일 — 실제 동작은 필드 씬이 맡는다(거래 · 위판 · 진료 흐름을 그대로 쓴다) */
export type InteriorAction = 'trade' | 'consign' | 'clinic' | 'sit' | 'schedule' | 'mill' | 'process' | 'rentPlot' | 'vet' | 'shelter';   // 366차 — 동물병원 접수대 · 보호 칸   // 300차 — 종묘사 빌린 밭 창구   // 295차 — 가공장 덕장(맡기기 · 찾기)   // 284차 — 방앗간 압착기(맡기기 · 찾기)

/** 가구 · 집기 그림 종류 (`ui/InteriorArt.ts`) */
export type FixtureArt =
  | 'wall_shelf' | 'cooler' | 'gondola' | 'counter' | 'back_shelf' | 'stock_boxes'
  | 'table' | 'chair' | 'fish_tank' | 'plant' | 'barrel' | 'book_shelf'
  | 'rod_rack' | 'lure_wall' | 'bait_fridge' | 'display_table' | 'ice_chest' | 'drying_rack'
  | 'reception' | 'partition' | 'bench' | 'exam_bed' | 'med_cabinet' | 'scale' | 'water_cooler'
  | 'crate_row' | 'podium' | 'ice_pile' | 'hand_cart'
  // 216차 — 집 · 공방 · 민박
  | 'wardrobe' | 'tv' | 'sink' | 'fridge' | 'low_table' | 'cushion' | 'futon' | 'futon_open'
  | 'bed' | 'desk' | 'sofa' | 'rug' | 'suitcase' | 'bamboo' | 'tool_wall' | 'workbench'
  // 284차 — 방앗간 압착기
  | 'oil_press'
  // 366차 — 동물병원 보호 칸(낮은 울타리 · 깔개)
  | 'pen'
  // 370차 — 식당 갈래(고깃집 석쇠 원탁 · 노포 드럼통 · 둥근 스툴 · 포차 플라스틱 원탁 · 빨간 의자 · 중식 회전 원탁)
  | 'grill_table' | 'drum_table' | 'stool' | 'plastic_table' | 'plastic_stool' | 'rotary_table';

export interface FixtureDef {
  id: string;
  art: FixtureArt;
  tx: number;
  ty: number;
  fw: number;
  fh: number;
  /** 발이 들어가지 않는다(기본 true) */
  solid?: boolean;
  action?: InteriorAction;
  /** 앉는 자리 — 방향(얼굴이 향하는 쪽) */
  seatDir?: CharDir;
  /** 363차 — 붙박이 앞(쓰는 쪽)이 보는 방향(기본 아래). 세로 계산대 = 'left'. 앉는 것은 `seatDir`를 따른다 */
  face?: CharDir;
  /** 370차 — 석쇠 원탁에 붙은 자리 — 앉으면 「구워 먹기」 */
  grill?: boolean;
}

/** 실내의 사람(점원 · 간호사 · 경매사) — 발 위치(칸 단위 실수) */
export interface InteriorPerson {
  tx: number;
  ty: number;
  dir: CharDir;
  role: CharRole;
  /** 들어오면 머리 위에 한 번 하는 말 */
  greetKo?: string;
  /**
   * 216차 — 이야기 인물(집 주인). 있으면 얼굴은 필드와 같은 `characterOf(npcId)`이고,
   * 다가가 [F]면 「말 걸기」 → 평소와 같은 대화창(R12 — 일과는 만나는 곳만 바꾼다).
   */
  npcId?: string;
}

export type FloorStyle = 'vinyl' | 'wood' | 'dark_wood' | 'tackle_tile' | 'clinic' | 'concrete' | 'ondol';
export type WallStyle = 'shop' | 'warm' | 'pub' | 'tackle' | 'clinic' | 'hall' | 'home';

export interface InteriorLayout {
  /** 텍스처 캐시 키에 들어간다(틀 + 변형) */
  key: string;
  template: InteriorTemplate;
  /** 칸 한 변(px) */
  it: number;
  cols: number;
  rows: number;
  floor: FloorStyle;
  wall: WallStyle;
  /** 벽 위 띠 색(가게 간판 색) */
  accent: number;
  /** 진열 상품 색(선반 위 물건) */
  goods: number[];
  /** 벽에 그리는 장식(배경에 구워진다) */
  wallDecor: ('kitchen' | 'espresso' | 'bottles' | 'menu' | 'poster' | 'clock' | 'window' | 'shutter' | 'notice'
    | 'calendar' | 'photo' | 'fish_print')[];
  fixtures: FixtureDef[];
  people: InteriorPerson[];
  /** 현관 매트 — 아래 벽에 붙는다 */
  mat: { tx: number; fw: number };
}

/** 위 벽 줄 수(발이 들어가지 않는다) */
export const FLOOR_TOP = 2;

/** 363차 — 실내 칸 한 변(px) = 1m. 집(`HomeFurniture.IT`) · 바깥과 같은 축척 */
export const IT = 32;

/** 수협 위판장으로 볼 직판장 이름 (나머지 직판장은 낚시점 틀) */
const AUCTION_NAME = /수협|위판|활어\s*센터|어판장|공판장|공동어시장/;   // 263차 — 부산공동어시장(남항) = 위판장

/** 건물 종류 + 상호 → 실내 틀 */
export function interiorTemplateOf(kind: BuildingKind, name: string): InteriorTemplate {
  if (kind === 'market') return AUCTION_NAME.test(name) ? 'auction' : 'tackle';
  if (kind === 'tackle') return 'tackle';   // 292차 — 낚시용품점은 직판장의 낚시점 틀 그대로
  if (kind === 'restaurant' || kind === 'cafe' || kind === 'pub') return 'food';
  return 'store';
}

// ── 변형 팔레트 ─────────────────────────────────────

const STORE_VARIANT: Record<string, { accent: number; goods: number[]; cooler: boolean; greet: string }> = {
  convenience: { accent: 0x3a8a5a, goods: [0xd8483a, 0xf2c14e, 0x3a7fd0, 0x4fb06a, 0xe8e2d0, 0xb05ab0], cooler: true, greet: '어서 오세요.' },
  mart: { accent: 0xd0702a, goods: [0x7ab84a, 0xe0b040, 0xc8503a, 0xe8d8b0, 0x8a5a3a, 0x4a9ad0], cooler: true, greet: '어서 오세요. 오늘 생선 좋아요.' },
  daily: { accent: 0xc83a4a, goods: [0x5a8ac8, 0xe8a030, 0x6ab08a, 0xd8d0c0, 0x9a6ac0, 0x3a4a5a], cooler: false, greet: '어서 오세요. 천천히 보세요.' },
  pharmacy: { accent: 0x2a9a8a, goods: [0xf0f0e8, 0x58b0d8, 0xe86a6a, 0x9ad070, 0xf0d070, 0xc8c8d8], cooler: false, greet: '어디가 불편하세요?' },
  // 238차 — 종묘사: 초록 모종판 · 흙 포대 · 약병
  nursery: { accent: 0x4a8a3a, goods: [0x5cb84a, 0x8fd16a, 0x5c3f24, 0xd8b878, 0x3a8ad0, 0xe8d040], cooler: false, greet: '모종은 철 봐 가며 들여요. 뭐 찾으세요?' },
  // 284차 — 방앗간: 기름병 · 깨 자루 · 고춧가루 봉지 · 떡
  mill: { accent: 0x8a5a2a, goods: [0xd8a040, 0xb8862a, 0x5a4a3a, 0xe8d8b0, 0xc8402a, 0xf0e8d8], cooler: false, greet: '깨 털어 오셨어요? 볶아서 바로 짜 드려요.' },
  // 311차 — 철물점: 철사 타래 · 목재 · 도료 통 · 공구
  // 359(2) — 옷가게: 걸린 점퍼 · 우비 · 조끼 · 개킨 옷
  clothes: { accent: 0x8a4a7a, goods: [0x2a3a5a, 0xe8c84a, 0xc84a3a, 0x5a8a5a, 0xe8e0d0, 0x3a6ab0], cooler: false, greet: '날이 차죠? 겉옷은 이쪽이에요.' },
  // 359(2) — 브랜드 매장: 진열장 · 한 브랜드 색
  brand: { accent: 0x2a3a5a, goods: [0x1a2a3a, 0x3a5a7a, 0xd8dee4, 0xe8a03a, 0x2a2a2a, 0xc8d0d8], cooler: false, greet: '어서 오세요. 이번 철 새로 들어온 거 보세요.' },
  hardware: { accent: 0x5a6a7a, goods: [0x9aa4ac, 0xc8a070, 0x3a6ab0, 0xd84a3a, 0x5a5a5a, 0xe8e0c8], cooler: false, greet: '뭐 만드시게요? 철사 · 목재는 안쪽이에요.' },
  // 295차 — 가공장: 말린 생선 · 장독 · 소금 자루
  processor: { accent: 0x9a6a3a, goods: [0xd8b090, 0x7a5a3a, 0xe8e0d0, 0xc89070, 0x4a5a52, 0xf0e8d8], cooler: false, greet: '맡기러 오셨어요? 재료 보여 주세요.' },
};

const FOOD_VARIANT: Record<string, { floor: FloorStyle; wall: WallStyle; accent: number; decor: InteriorLayout['wallDecor']; role: CharRole; greet: string }> = {
  restaurant: { floor: 'wood', wall: 'warm', accent: 0xb0402a, decor: ['kitchen', 'menu', 'window'], role: 'cook', greet: '어서 오세요. 편한 자리에 앉으세요.' },
  cafe: { floor: 'wood', wall: 'warm', accent: 0x6a4a2a, decor: ['espresso', 'menu', 'window'], role: 'office', greet: '어서 오세요. 주문은 여기서 도와드릴게요.' },
  pub: { floor: 'dark_wood', wall: 'pub', accent: 0x8a2a3a, decor: ['bottles', 'menu', 'clock'], role: 'cook', greet: '어서 와요. 한잔하고 가요.' },
};

// ── 틀 ─────────────────────────────────────────────

/**
 * 가게(편의점 · 마트 · 생활용품점 · 약국 …) — 18×15칸 · 1m 칸(363).
 * 벽 진열대(위 벽) · 냉장 쇼케이스 · 세로 계산대(손님은 왼쪽에서) · 점원 뒤 상품 벽 · 가운데 곤돌라 둘 · 재고 상자.
 */
function storeLayout(kind: BuildingKind): InteriorLayout {
  const v = STORE_VARIANT[kind] ?? STORE_VARIANT.convenience!;
  return {
    key: `store_${kind}`, template: 'store', it: IT, cols: 18, rows: 15,
    floor: 'vinyl', wall: 'shop', accent: v.accent, goods: v.goods,
    wallDecor: ['poster', 'clock'],
    fixtures: [
      { id: 'shelf_a', art: 'wall_shelf', tx: 1, ty: 2, fw: 7, fh: 1 },
      { id: 'shelf_b', art: v.cooler ? 'cooler' : 'wall_shelf', tx: 9, ty: 2, fw: 5, fh: 1 },
      { id: 'back', art: 'back_shelf', tx: 14, ty: 4, fw: 4, fh: 1 },
      { id: 'counter', art: 'counter', tx: 12, ty: 5, fw: 1, fh: 3, action: 'trade', face: 'left' },
      { id: 'gondola_a', art: 'gondola', tx: 2, ty: 6, fw: 6, fh: 1 },
      // 284차 — 방앗간은 아래 곤돌라 자리에 압착기(맡기기 · 찾기)
      kind === 'mill'
        ? { id: 'press', art: 'oil_press', tx: 2, ty: 9, fw: 3, fh: 1, action: 'mill' }
        // 295차 — 가공장은 아래 곤돌라 자리에 덕장(맡기기 · 찾기)
        : kind === 'processor'
          ? { id: 'rack', art: 'drying_rack', tx: 2, ty: 9, fw: 5, fh: 1, action: 'process' }
          // 300차 — 종묘사는 아래 곤돌라 자리에 밭 빌리는 탁자(그 고장에 빌릴 밭이 있는 종묘사만 [F] — 필드 씬이 `action`을 뗀다)
          : kind === 'nursery'
            ? { id: 'plot_desk', art: 'display_table', tx: 2, ty: 9, fw: 4, fh: 1, action: 'rentPlot' }
            : { id: 'gondola_b', art: 'gondola', tx: 2, ty: 9, fw: 6, fh: 1 },
      { id: 'stock', art: 'stock_boxes', tx: 14, ty: 11, fw: 3, fh: 1 },
    ],
    people: [{ tx: 15.2, ty: 7.2, dir: 'left', role: kind === 'pharmacy' ? 'expert' : 'office', greetKo: v.greet }],
    mat: { tx: 8, fw: 2 },
  };
}

/**
 * 먹는 곳(음식점 · 카페 · 주점) — 18×15칸 · 1m 칸(363).
 * 왼쪽 위 모퉁이(수조 · 화분과 책장 · 술통) · 안쪽 주문 카운터(점원은 카운터 뒤) · 두 사람 탁자 다섯(의자는 위를 본다).
 */
function foodLayout(kind: BuildingKind): InteriorLayout {
  const v = FOOD_VARIANT[kind] ?? FOOD_VARIANT.restaurant!;
  const table = (id: string, tx: number, ty: number): FixtureDef[] => [
    { id: `${id}`, art: 'table', tx, ty, fw: 2, fh: 1 },
    { id: `${id}_c1`, art: 'chair', tx, ty: ty + 1, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
    { id: `${id}_c2`, art: 'chair', tx: tx + 1, ty: ty + 1, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
  ];
  const corner: FixtureDef[] = kind === 'cafe'
    ? [
      { id: 'plant_a', art: 'plant', tx: 0, ty: 2, fw: 1, fh: 1 },
      { id: 'books', art: 'book_shelf', tx: 1, ty: 2, fw: 4, fh: 1 },
    ]
    : kind === 'pub'
      ? [
        { id: 'barrel_a', art: 'barrel', tx: 0, ty: 2, fw: 1, fh: 1 },
        { id: 'barrel_b', art: 'barrel', tx: 1, ty: 2, fw: 1, fh: 1 },
        { id: 'barrel_c', art: 'barrel', tx: 3, ty: 2, fw: 1, fh: 1 },
      ]
      : [{ id: 'tank', art: 'fish_tank', tx: 0, ty: 2, fw: 4, fh: 1 }];
  return {
    key: `food_${kind}`, template: 'food', it: IT, cols: 18, rows: 15,
    floor: v.floor, wall: v.wall, accent: v.accent, goods: [0xe8c070, 0xc85a3a, 0x8ac06a, 0xf0e8d8],
    wallDecor: v.decor,
    fixtures: [
      ...corner,
      { id: 'counter_side', art: 'counter', tx: 9, ty: 2, fw: 1, fh: 2, face: 'left' },
      { id: 'counter', art: 'counter', tx: 9, ty: 4, fw: 9, fh: 1, action: 'trade' },
      ...table('t1', 1, 6),
      ...table('t2', 6, 7),
      ...table('t3', 13, 7),
      ...table('t4', 2, 10),
      ...table('t5', 12, 11),
    ],
    people: [{ tx: 12.5, ty: 3.3, dir: 'down', role: v.role, greetKo: v.greet }],
    mat: { tx: 8, fw: 2 },
  };
}

/**
 * 370차 — 식당 갈래별 배치(18×15칸 · 1m 칸 · 계산대 · 문 매트 자리는 옛 식당과 같다).
 *  - 석쇠 원탁(스테인리스 · 노포 드럼통) 2×2칸 + 둥근 스툴 넷(탁자를 바라본다 · 앉으면 「구워 먹기」) — 고깃집 · 조개구이집
 *  - 플라스틱 원탁 + 빨간 의자 넷 — 포장마차
 *  - 앉은뱅이 밥상 + 방석 넷 — 국밥집 · 백반집 · 횟집(좌식)
 *  - 6인 회전 원탁 — 중식당 · 2인 탁자 — 분식
 * 가운데 8 · 9열은 문 매트에서 계산대로 가는 길이라 비운다.
 */
const DINE_LOOK: Record<DineTable, { floor: FloorStyle; wall: WallStyle; decor: InteriorLayout['wallDecor']; corner: FixtureDef[] }> = {
  two_seat: { floor: 'wood', wall: 'warm', decor: ['kitchen', 'menu', 'window'], corner: [{ id: 'plant_a', art: 'plant', tx: 0, ty: 2, fw: 1, fh: 1 }] },
  grill_steel: { floor: 'concrete', wall: 'warm', decor: ['menu', 'window', 'clock'], corner: [{ id: 'ice', art: 'ice_chest', tx: 0, ty: 2, fw: 2, fh: 1 }, { id: 'boxes', art: 'stock_boxes', tx: 3, ty: 2, fw: 2, fh: 1 }] },
  grill_drum: { floor: 'concrete', wall: 'pub', decor: ['menu', 'clock', 'bottles'], corner: [{ id: 'barrel_a', art: 'barrel', tx: 0, ty: 2, fw: 1, fh: 1 }, { id: 'boxes', art: 'stock_boxes', tx: 2, ty: 2, fw: 2, fh: 1 }] },
  plastic_round: { floor: 'concrete', wall: 'pub', decor: ['bottles', 'menu', 'clock'], corner: [{ id: 'barrel_a', art: 'barrel', tx: 0, ty: 2, fw: 1, fh: 1 }, { id: 'ice', art: 'ice_chest', tx: 2, ty: 2, fw: 2, fh: 1 }] },
  floor: { floor: 'ondol', wall: 'warm', decor: ['kitchen', 'menu', 'window'], corner: [{ id: 'tank', art: 'fish_tank', tx: 0, ty: 2, fw: 4, fh: 1 }] },
  rotary: { floor: 'dark_wood', wall: 'warm', decor: ['menu', 'window', 'clock'], corner: [{ id: 'plant_a', art: 'plant', tx: 0, ty: 2, fw: 1, fh: 1 }, { id: 'plant_b', art: 'plant', tx: 6, ty: 2, fw: 1, fh: 1 }] },
};

function dineSeats(table: DineTable): FixtureDef[] {
  const out: FixtureDef[] = [];
  const S = (id: string, art: FixtureArt, tx: number, ty: number, dir: CharDir, grill = false): FixtureDef =>
    ({ id, art, tx, ty, fw: 1, fh: 1, action: 'sit', seatDir: dir, ...(grill ? { grill: true } : {}) });
  if (table === 'grill_steel' || table === 'grill_drum') {
    const art: FixtureArt = table === 'grill_drum' ? 'drum_table' : 'grill_table';
    ([[2, 7], [12, 7], [2, 11], [12, 11]] as const).forEach(([tx, ty], i) => {
      out.push({ id: `g${i}`, art, tx, ty, fw: 2, fh: 2 },
        S(`g${i}_l`, 'stool', tx - 1, ty, 'right', true), S(`g${i}_r`, 'stool', tx + 2, ty + 1, 'left', true),
        S(`g${i}_t`, 'stool', tx + 1, ty - 1, 'down', true), S(`g${i}_b`, 'stool', tx, ty + 2, 'up', true));
    });
  } else if (table === 'plastic_round') {
    ([[2, 7], [5, 7], [12, 7], [15, 7], [2, 11], [5, 11], [12, 11], [15, 11]] as const).forEach(([tx, ty], i) => {
      out.push({ id: `p${i}`, art: 'plastic_table', tx, ty, fw: 1, fh: 1 },
        S(`p${i}_l`, 'plastic_stool', tx - 1, ty, 'right'), S(`p${i}_r`, 'plastic_stool', tx + 1, ty, 'left'),
        S(`p${i}_t`, 'plastic_stool', tx, ty - 1, 'down'), S(`p${i}_b`, 'plastic_stool', tx, ty + 1, 'up'));
    });
  } else if (table === 'floor') {
    ([[1, 7], [4, 7], [12, 7], [15, 7], [1, 11], [4, 11], [12, 11], [15, 11]] as const).forEach(([tx, ty], i) => {
      out.push({ id: `f${i}`, art: 'low_table', tx, ty, fw: 2, fh: 1 },
        S(`f${i}_a`, 'cushion', tx, ty - 1, 'down'), S(`f${i}_b`, 'cushion', tx + 1, ty - 1, 'down'),
        S(`f${i}_c`, 'cushion', tx, ty + 1, 'up'), S(`f${i}_d`, 'cushion', tx + 1, ty + 1, 'up'));
    });
  } else if (table === 'rotary') {
    ([[2, 7], [12, 7]] as const).forEach(([tx, ty], i) => {
      out.push({ id: `r${i}`, art: 'rotary_table', tx, ty, fw: 3, fh: 3 },
        S(`r${i}_t1`, 'chair', tx, ty - 1, 'down'), S(`r${i}_t2`, 'chair', tx + 2, ty - 1, 'down'),
        S(`r${i}_b1`, 'chair', tx, ty + 3, 'up'), S(`r${i}_b2`, 'chair', tx + 2, ty + 3, 'up'),
        S(`r${i}_l`, 'chair', tx - 1, ty + 1, 'right'), S(`r${i}_r`, 'chair', tx + 3, ty + 1, 'left'));
    });
  } else {
    ([[1, 6], [6, 7], [13, 7], [2, 10], [12, 11]] as const).forEach(([tx, ty], i) => out.push({ id: `t${i}`, art: 'table', tx, ty, fw: 2, fh: 1 },
      S(`t${i}_c1`, 'chair', tx, ty + 1, 'up'), S(`t${i}_c2`, 'chair', tx + 1, ty + 1, 'up')));
  }
  return out;
}

/** 370차 — 식당 한 곳의 배치(갈래 · 탁자 모양) */
export function dineLayout(style: DineStyle, table: DineTable): InteriorLayout {
  const d = DINE_STYLES[style], look = DINE_LOOK[table];
  return {
    key: `dine_${style}_${table}`, template: 'food', it: IT, cols: 18, rows: 15,
    floor: look.floor, wall: look.wall, accent: d.accent, goods: [0xe8c070, 0xc85a3a, 0x8ac06a, 0xf0e8d8],
    wallDecor: look.decor,
    fixtures: [
      ...look.corner,
      { id: 'counter_side', art: 'counter', tx: 9, ty: 2, fw: 1, fh: 2, face: 'left' },
      { id: 'counter', art: 'counter', tx: 9, ty: 4, fw: 9, fh: 1, action: 'trade' },
      ...dineSeats(table),
    ],
    people: [{ tx: 12.5, ty: 3.3, dir: 'down', role: 'cook', greetKo: d.greetKo }],
    mat: { tx: 8, fw: 2 },
  };
}

/**
 * 직판장(낚시점) — 18×15칸 · 1m 칸(363).
 * 낚싯대 거치대 · 루어 벽 · 미끼 냉장고(위 벽) · 릴 진열장(점원 뒤) · 세로 계산대 · 진열 매대 둘 · 아이스박스 · 재고 상자.
 */
function tackleLayout(): InteriorLayout {
  return {
    key: 'tackle', template: 'tackle', it: IT, cols: 18, rows: 15,
    floor: 'tackle_tile', wall: 'tackle', accent: 0x2a6aa8,
    goods: [0xe85a3a, 0xf0c040, 0x3ab0d0, 0x8ad04a, 0xd060b0, 0xf0f0f0, 0xff8a3a],
    wallDecor: ['poster', 'clock'],
    fixtures: [
      { id: 'rods', art: 'rod_rack', tx: 1, ty: 2, fw: 6, fh: 1 },
      { id: 'lures', art: 'lure_wall', tx: 8, ty: 2, fw: 4, fh: 1 },
      { id: 'bait', art: 'bait_fridge', tx: 14, ty: 2, fw: 2, fh: 1 },
      { id: 'back', art: 'back_shelf', tx: 14, ty: 5, fw: 4, fh: 1 },
      { id: 'counter', art: 'counter', tx: 12, ty: 6, fw: 1, fh: 3, action: 'trade', face: 'left' },
      { id: 'table_a', art: 'display_table', tx: 2, ty: 7, fw: 4, fh: 1 },
      { id: 'table_b', art: 'display_table', tx: 2, ty: 10, fw: 4, fh: 1 },
      { id: 'ice', art: 'ice_chest', tx: 8, ty: 10, fw: 1, fh: 1 },
      { id: 'stock', art: 'stock_boxes', tx: 14, ty: 12, fw: 3, fh: 1 },
    ],
    people: [{ tx: 15.2, ty: 8.2, dir: 'left', role: 'vendor', greetKo: '어서 와요. 찾는 채비 있어요?' }],
    mat: { tx: 8, fw: 2 },
  };
}

/**
 * 보건소 — 18×15칸 · 1m 칸(363).
 * 약장 · 간호사 · 접수대(왼쪽 위) · 칸막이 너머 진료 침대 · 체중계 · 대기 의자 둘 · 정수기.
 */
function clinicLayout(): InteriorLayout {
  return {
    key: 'clinic', template: 'clinic', it: IT, cols: 18, rows: 15,
    floor: 'clinic', wall: 'clinic', accent: 0x3a9a72, goods: [0xf0f0e8, 0x58b0d8, 0xe86a6a, 0x9ad070],
    wallDecor: ['poster', 'clock', 'window'],
    fixtures: [
      { id: 'meds', art: 'med_cabinet', tx: 0, ty: 2, fw: 5, fh: 1 },
      { id: 'part', art: 'partition', tx: 7, ty: 2, fw: 1, fh: 3, face: 'right' },
      { id: 'desk', art: 'reception', tx: 0, ty: 5, fw: 6, fh: 1, action: 'clinic' },
      { id: 'bed', art: 'exam_bed', tx: 12, ty: 2, fw: 2, fh: 1 },
      { id: 'scale', art: 'scale', tx: 16, ty: 7, fw: 1, fh: 1 },
      { id: 'bench_a', art: 'bench', tx: 1, ty: 9, fw: 3, fh: 1, action: 'sit', seatDir: 'down' },
      { id: 'bench_b', art: 'bench', tx: 1, ty: 12, fw: 3, fh: 1, action: 'sit', seatDir: 'down' },
      { id: 'water', art: 'water_cooler', tx: 16, ty: 12, fw: 1, fh: 1 },
    ],
    people: [{ tx: 3, ty: 4.4, dir: 'down', role: 'official', greetKo: '접수 도와드릴게요.' }],
    mat: { tx: 8, fw: 2 },
  };
}

/**
 * 동물병원(보호소 겸) — 366차 · 18×15칸 · 1m 칸.
 * 왼쪽 위 약장 · 접수대(수의사 · [F] 진료 · 맡기기 · 입양) · 진료대 · 저울 · 대기 의자 둘 · 오른쪽 아래 보호 칸 넷(그 주 보호소 아이들).
 * 진열(이동장 · 용품)은 안쪽 벽 선반 계산대에서 판다.
 */
function vetLayout(): InteriorLayout {
  return {
    key: 'vet', template: 'clinic', it: IT, cols: 18, rows: 15,
    floor: 'clinic', wall: 'clinic', accent: 0x3a9ab0, goods: [0xf0f0e8, 0x58b0d8, 0xe8a04a, 0x9ad070, 0xd86a8a, 0xc8b8a0],
    wallDecor: ['poster', 'clock', 'window'],
    fixtures: [
      { id: 'meds', art: 'med_cabinet', tx: 0, ty: 2, fw: 5, fh: 1 },
      { id: 'part', art: 'partition', tx: 7, ty: 2, fw: 1, fh: 3, face: 'right' },
      { id: 'desk', art: 'reception', tx: 0, ty: 5, fw: 6, fh: 1, action: 'vet' },
      { id: 'bed', art: 'exam_bed', tx: 9, ty: 2, fw: 2, fh: 1 },
      { id: 'shelf', art: 'wall_shelf', tx: 12, ty: 2, fw: 5, fh: 1, action: 'trade' },
      { id: 'scale', art: 'scale', tx: 9, ty: 5, fw: 1, fh: 1 },
      { id: 'bench_a', art: 'bench', tx: 1, ty: 9, fw: 3, fh: 1, action: 'sit', seatDir: 'down' },
      { id: 'bench_b', art: 'bench', tx: 1, ty: 12, fw: 3, fh: 1, action: 'sit', seatDir: 'down' },
      { id: 'pen_0', art: 'pen', tx: 11, ty: 7, fw: 2, fh: 2, action: 'shelter' },
      { id: 'pen_1', art: 'pen', tx: 14, ty: 7, fw: 2, fh: 2, action: 'shelter' },
      { id: 'pen_2', art: 'pen', tx: 11, ty: 11, fw: 2, fh: 2, action: 'shelter' },
      { id: 'pen_3', art: 'pen', tx: 14, ty: 11, fw: 2, fh: 2, action: 'shelter' },
      { id: 'water', art: 'water_cooler', tx: 6, ty: 12, fw: 1, fh: 1 },
    ],
    people: [{ tx: 3, ty: 4.4, dir: 'down', role: 'expert', greetKo: '어서 오세요. 아이 데려오셨어요?' }],
    mat: { tx: 8, fw: 2 },
  };
}

/**
 * 위판장(수협 활어센터) — 18×15칸 · 1m 칸(363 — 옛 14×12 · 40px 홀).
 * 칸막이 · 창구 직원 · 위판 창구 · 경매대(경매사) · 활어 수조 · 고기 상자 넷 줄 · 저울 · 얼음 더미 · 손수레.
 */
function auctionLayout(): InteriorLayout {
  return {
    key: 'auction', template: 'auction', it: IT, cols: 18, rows: 15,
    floor: 'concrete', wall: 'hall', accent: 0x2a6ab0, goods: [0x3a7ad0, 0xd04a3a, 0x9aa8b4, 0xe8eef2],
    wallDecor: ['shutter', 'notice', 'clock'],
    fixtures: [
      { id: 'part', art: 'partition', tx: 5, ty: 2, fw: 1, fh: 3, face: 'right' },
      { id: 'window', art: 'reception', tx: 0, ty: 5, fw: 5, fh: 1, action: 'consign' },
      { id: 'podium', art: 'podium', tx: 9, ty: 2, fw: 3, fh: 2, action: 'schedule' },
      { id: 'tank', art: 'fish_tank', tx: 14, ty: 2, fw: 4, fh: 1 },
      { id: 'crates_a', art: 'crate_row', tx: 6, ty: 7, fw: 5, fh: 1 },
      { id: 'crates_b', art: 'crate_row', tx: 12, ty: 7, fw: 4, fh: 1 },
      { id: 'crates_c', art: 'crate_row', tx: 6, ty: 10, fw: 5, fh: 1 },
      { id: 'crates_d', art: 'crate_row', tx: 12, ty: 10, fw: 4, fh: 1 },
      { id: 'scale', art: 'scale', tx: 3, ty: 9, fw: 1, fh: 1 },
      { id: 'ice', art: 'ice_pile', tx: 0, ty: 12, fw: 2, fh: 1 },
      { id: 'cart', art: 'hand_cart', tx: 15, ty: 13, fw: 1, fh: 1 },
    ],
    people: [
      { tx: 2.4, ty: 4.4, dir: 'down', role: 'office', greetKo: '위판이세요? 창구로 오세요.' },
      { tx: 10.5, ty: 3.4, dir: 'down', role: 'captain' },
    ],
    mat: { tx: 8, fw: 2 },
  };
}

// ── 216차 — 인물의 집 (실내 공간 2단계) ─────────────────

/**
 * 집 한 칸 방 — 15×12칸 · 1m 칸(공방은 18×13 — 363). 집 주인 자리(`people[0]`)가 곧 일과의 `home` 자리다.
 * 사람마다 사는 모양이 다르다 — 같은 틀을 돌려쓰지 않고 인물마다 한 장씩 그린다.
 */
function homeBase(key: string, cols: number, rows: number, floor: FloorStyle, wall: WallStyle, accent: number,
  wallDecor: InteriorLayout['wallDecor'], fixtures: FixtureDef[], owner: InteriorPerson): InteriorLayout {
  return {
    key: `home_${key}`, template: 'home', it: IT, cols, rows, floor, wall, accent,
    goods: [0xc84a3a, 0x3a6ea5, 0xe8c070, 0x6aa86a, 0xe8e0d0],
    wallDecor, fixtures, people: [owner], mat: { tx: Math.floor(cols / 2) - 1, fw: 2 },
  };
}

/**
 * 정옥선의 집 — 장판 방 하나에 부엌 한쪽. 자개장 · 텔레비전 · 밥상 · 개어 둔 이불.
 */
function grandmaHome(npcId: string): InteriorLayout {
  return homeBase('okseon', 15, 12, 'ondol', 'home', 0x8a5a3a, ['window', 'photo', 'calendar'], [
    { id: 'wardrobe', art: 'wardrobe', tx: 0, ty: 2, fw: 3, fh: 1 },
    { id: 'tv', art: 'tv', tx: 8, ty: 2, fw: 2, fh: 1 },
    { id: 'sink', art: 'sink', tx: 12, ty: 2, fw: 3, fh: 1 },
    { id: 'futon', art: 'futon', tx: 0, ty: 6, fw: 2, fh: 1 },
    { id: 'table', art: 'low_table', tx: 6, ty: 6, fw: 2, fh: 1 },
    { id: 'cushion', art: 'cushion', tx: 6, ty: 7, fw: 2, fh: 1, action: 'sit', seatDir: 'up' },
    { id: 'plant', art: 'plant', tx: 14, ty: 8, fw: 1, fh: 1 },
  ], { tx: 10.5, ty: 7, dir: 'down', role: 'vendor', npcId });
}

/**
 * 도현수의 집 — 낚시꾼 원룸. 침대 · 책상(모니터) · 벽 낚싯대 · 쿨러 · 작은 개수대.
 */
function anglerHome(npcId: string): InteriorLayout {
  return homeBase('hyeonsu', 15, 12, 'wood', 'home', 0x2a5a8a, ['calendar', 'clock'], [
    { id: 'bed', art: 'bed', tx: 0, ty: 2, fw: 2, fh: 2 },
    { id: 'desk', art: 'desk', tx: 4, ty: 2, fw: 2, fh: 1 },
    { id: 'chair', art: 'chair', tx: 4, ty: 3, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
    { id: 'rods', art: 'rod_rack', tx: 8, ty: 2, fw: 4, fh: 1 },
    { id: 'sink', art: 'sink', tx: 13, ty: 2, fw: 2, fh: 1 },
    { id: 'rug', art: 'rug', tx: 5, ty: 7, fw: 3, fh: 2, solid: false },
    { id: 'cooler', art: 'ice_chest', tx: 12, ty: 7, fw: 1, fh: 1 },
  ], { tx: 10, ty: 6.5, dir: 'down', role: 'angler', npcId });
}

/**
 * 강두철의 집 — 거실. 벽 텔레비전 · 거실 탁자 · 소파(앉기) · 장식장 · 어탁 · 식탁.
 */
function elderHome(npcId: string): InteriorLayout {
  return homeBase('kang_ducheol', 15, 12, 'wood', 'home', 0x5a3a2a, ['fish_print', 'clock'], [
    { id: 'tv', art: 'tv', tx: 3, ty: 2, fw: 3, fh: 1 },
    { id: 'case', art: 'book_shelf', tx: 9, ty: 2, fw: 3, fh: 1 },
    { id: 'plant', art: 'plant', tx: 14, ty: 2, fw: 1, fh: 1 },
    { id: 'ltable', art: 'low_table', tx: 3, ty: 6, fw: 3, fh: 1 },
    { id: 'sofa', art: 'sofa', tx: 3, ty: 8, fw: 3, fh: 1, action: 'sit', seatDir: 'up' },
    { id: 'dining', art: 'table', tx: 10, ty: 8, fw: 2, fh: 1 },
    { id: 'dining_c1', art: 'chair', tx: 10, ty: 9, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
    { id: 'dining_c2', art: 'chair', tx: 11, ty: 9, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
  ], { tx: 9.5, ty: 5.8, dir: 'down', role: 'angler', npcId });
}

/**
 * 탁씨 죽간 공방 — 12×9. 기대 세운 대나무 · 다 깎은 대 · 연장 벽 · 작업대 · 재료 상자.
 */
function workshopHome(npcId: string): InteriorLayout {
  return homeBase('tak_mansu', 18, 13, 'wood', 'tackle', 0x6a4a1a, ['window', 'clock'], [
    { id: 'bamboo', art: 'bamboo', tx: 0, ty: 2, fw: 4, fh: 1 },
    { id: 'rods', art: 'rod_rack', tx: 6, ty: 2, fw: 4, fh: 1 },
    { id: 'tools', art: 'tool_wall', tx: 12, ty: 2, fw: 4, fh: 1 },
    { id: 'bench', art: 'workbench', tx: 5, ty: 6, fw: 5, fh: 1 },
    { id: 'stool', art: 'chair', tx: 7, ty: 7, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
    { id: 'stock', art: 'stock_boxes', tx: 14, ty: 9, fw: 3, fh: 1 },
  ], { tx: 12.5, ty: 7, dir: 'left', role: 'artisan', npcId });
}

/**
 * 공방 살림채 — 탁새벽의 방. 침대 · 책상 · 책장 · 옷장 · 깔개.
 */
function kidRoom(npcId: string): InteriorLayout {
  return homeBase('tak_saebyeok', 15, 12, 'ondol', 'home', 0xc86a8a, ['window', 'calendar'], [
    { id: 'bed', art: 'bed', tx: 0, ty: 2, fw: 2, fh: 2 },
    { id: 'desk', art: 'desk', tx: 4, ty: 2, fw: 2, fh: 1 },
    { id: 'chair', art: 'chair', tx: 4, ty: 3, fw: 1, fh: 1, action: 'sit', seatDir: 'up' },
    { id: 'books', art: 'book_shelf', tx: 9, ty: 2, fw: 2, fh: 1 },
    { id: 'wardrobe', art: 'wardrobe', tx: 12, ty: 2, fw: 2, fh: 1 },
    { id: 'rug', art: 'rug', tx: 5, ty: 7, fw: 3, fh: 2, solid: false },
    { id: 'plant', art: 'plant', tx: 14, ty: 8, fw: 1, fh: 1 },
  ], { tx: 10, ty: 6.5, dir: 'down', role: 'student', npcId });
}

/**
 * 배누리가 묵는 민박 — 장판 손님방. 펴 둔 이불 · 작은 상 · 텔레비전 · 여행 가방 · 작은 냉장고.
 */
function guestRoom(npcId: string): InteriorLayout {
  return homeBase('bae_nuri', 15, 12, 'ondol', 'home', 0x3a8a8a, ['window', 'clock'], [
    { id: 'wardrobe', art: 'wardrobe', tx: 0, ty: 2, fw: 2, fh: 1 },
    { id: 'tv', art: 'tv', tx: 8, ty: 2, fw: 2, fh: 1 },
    { id: 'suitcase', art: 'suitcase', tx: 11, ty: 2, fw: 1, fh: 1 },
    { id: 'fridge', art: 'fridge', tx: 13, ty: 2, fw: 1, fh: 1 },
    { id: 'futon', art: 'futon_open', tx: 0, ty: 6, fw: 2, fh: 2 },
    { id: 'table', art: 'low_table', tx: 6, ty: 6, fw: 2, fh: 1 },
    { id: 'cushion', art: 'cushion', tx: 6, ty: 7, fw: 2, fh: 1, action: 'sit', seatDir: 'up' },
  ], { tx: 10.8, ty: 6.9, dir: 'down', role: 'student', npcId });
}

/**
 * 인물 → 집 안 배치. 없으면 그 집은 문 앞에서만 만난다(문 두드리기).
 *  - 어촌계 사무실(coop): 계장은 퇴근했고 당직 계원이 문을 연다 — 안으로 들이지 않는다(대사가 그렇다).
 */
const HOME_LAYOUTS: Record<string, (npcId: string) => InteriorLayout> = {
  okseon: grandmaHome,
  hyeonsu: anglerHome,
  kang_ducheol: elderHome,
  tak_mansu: workshopHome,
  tak_saebyeok: kidRoom,
  bae_nuri: guestRoom,
};

/** 인물의 집 안 배치 — 들일 수 없는 집이면 null */
export function homeLayoutOf(npcId: string): InteriorLayout | null {
  const f = HOME_LAYOUTS[npcId];
  return f ? f(npcId) : null;
}

/** 건물 종류 + 상호 → 실내 배치. 보건소는 `kind = null` */
export function interiorLayoutOf(kind: BuildingKind | null, name: string, dine?: { style: DineStyle; table: DineTable }): InteriorLayout {
  if (kind === null) return clinicLayout();
  if (kind === 'restaurant' && dine) return dineLayout(dine.style, dine.table);   // 370차
  if (kind === 'vet') return vetLayout();   // 366차
  const t = interiorTemplateOf(kind, name);
  if (t === 'auction') return auctionLayout();
  if (t === 'tackle') return tackleLayout();
  if (t === 'food') return foodLayout(kind);
  return storeLayout(kind);
}

/** 개발 · 검증용 — 다섯 틀의 대표 배치 */
export const SAMPLE_LAYOUTS = (): InteriorLayout[] => [
  storeLayout('convenience'), storeLayout('mart'), storeLayout('daily'), storeLayout('pharmacy'), storeLayout('nursery'), storeLayout('mill'), storeLayout('processor'), storeLayout('hardware'), storeLayout('clothes'), storeLayout('brand'),
  foodLayout('restaurant'), foodLayout('cafe'), foodLayout('pub'),
  // 370차 — 식당 갈래 배치(탁자 모양마다 · 간판 색이 든 계산대는 갈래마다)
  ...DINE_STYLE_IDS.map((st) => dineLayout(st, DINE_STYLES[st].table)), dineLayout('bbq', 'grill_drum'),
  tackleLayout(), clinicLayout(), vetLayout(), auctionLayout(),
  ...Object.entries(HOME_LAYOUTS).map(([id, f]) => f(id)),
];

/** 363차 — 진열 상품 색(goods) · 간판 색(accent)이 그림에 들어가는 붙박이 — 배치 키마다 따로 굽는다 */
const GOODS_ART: ReadonlySet<FixtureArt> = new Set<FixtureArt>(['wall_shelf', 'cooler', 'gondola', 'back_shelf', 'display_table', 'counter', 'med_cabinet']);

/** 363차 — 붙박이가 실제로 보는 쪽(앉는 것은 앉은 사람이 보는 쪽 · 나머지는 `face` · 기본 아래) */
export function fixtureFace(f: FixtureDef): CharDir {
  if (f.seatDir && (f.art === 'chair' || f.art === 'sofa' || f.art === 'cushion' || f.art === 'bench' || f.art === 'plastic_stool')) return f.seatDir;   // 370 — 빨간 의자도 등받이가 있다
  return f.face ?? 'down';
}

/**
 * 363차 — 구운 붙박이 그림 키 `<그림>_<가로>x<세로>_<보는 쪽>[_<배치 키>]`.
 * 굽기 도구(`tools/prerender/bake_game_fixtures.py`)가 `SAMPLE_LAYOUTS`에서 같은 함수로 목록을 만든다 — 그림과 게임이 한 키를 쓴다.
 * 공방 · 직판장처럼 같은 그림을 돌려쓰는 집기는 배치 키가 붙지 않는다(상품 색이 들어가는 것만 붙는다).
 */
export function fixtureArtKey(L: InteriorLayout, f: FixtureDef): string {
  const base = `${f.art}_${f.fw}x${f.fh}_${fixtureFace(f)}`;
  if (GOODS_ART.has(f.art)) return `${base}_${L.key}`;
  if (f.art === 'wardrobe' && L.key === 'home_okseon') return `${base}_najeon`;   // 정옥선의 자개장
  return base;
}
