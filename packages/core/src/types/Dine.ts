/**
 * @file Dine.ts
 * @description 370차 식당 갈래 타입 — 음식점 POI마다 붙는 갈래(`RegionPoi.dine`)와 그 갈래의 상차림 · 탁자 · 영업시간.
 * 데이터는 `db-schema/DineStyles.ts`, 손님 북적임은 `simulation/DineCrowd.ts`.
 */

/** 식당 갈래 — 횟집 · 고깃집 · 조개구이집 · 노포 국밥 · 백반집 · 포장마차 · 중식당 · 분식 · 간식 */
export type DineStyle = 'sashimi' | 'bbq' | 'shellgrill' | 'gukbap' | 'baekban' | 'pocha' | 'chinese' | 'snack';

/** 탁자 모양 — 실내 틀이 이것으로 갈린다 */
export type DineTable =
  | 'two_seat'        // 2인 나무 탁자 + 의자(분식 · 지금의 식당)
  | 'grill_steel'     // 스테인리스 원탁 · 가운데 연탄 · 배기 덕트 · 둥근 스툴 넷(고깃집 · 조개구이)
  | 'grill_drum'      // 드럼통 탁자 · 가운데 연탄 · 둥근 스툴 넷(노포 고깃집)
  | 'plastic_round'   // 플라스틱 원탁 · 빨간 의자 넷(포장마차)
  | 'floor'           // 평상 + 방석(노포 국밥 · 백반 · 횟집 좌식)
  | 'rotary';         // 6인 회전 원탁(중식당)

export interface DineStyleDef {
  id: DineStyle;
  nameKo: string;
  nameEn: string;
  /** 영업 시작 시(KST) — `open === close`면 24시간 */
  open: number;
  /** 영업 끝 시 — `close <= open`이면 자정을 넘긴다(포차 18 → 3) */
  close: number;
  /** 기본 탁자(노포 고깃집은 `grill_drum`으로 바뀐다 — `dineTableOf`) */
  table: DineTable;
  /** 탁자 위에 석쇠 · 연탄이 있어 「구워 먹기」가 되는가 */
  grill: boolean;
  /** 간판 · 실내 장식 색(0xRRGGBB) */
  accent: number;
  /** 사장이 들어서는 손님에게 하는 말 */
  greetKo: string;
  greetEn: string;
  /** 손님 한 명이 머무는 평균 분 */
  stayMin: number;
  /** 텃밭 채소를 사 가는가(쌈 · 반찬) */
  buysProduce: boolean;
}

/** 북적임 계산에 쓰는 지금 형편 */
export interface DineCrowdEnv {
  /** KST 시(0 ~ 23) · 분 */
  hour: number;
  minute: number;
  /** 요일(0 일 ~ 6 토) */
  weekday: number;
  /** 비 · 눈이 오는가 */
  rain: boolean;
  /** 그 고장 축제 중인가(절정 주면 true) */
  festival: boolean;
}
