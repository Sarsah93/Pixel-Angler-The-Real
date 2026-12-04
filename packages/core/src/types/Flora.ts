/**
 * @file Flora.ts
 * @description 356차 — 들꽃(바닷가 들꽃 8종)의 계약. 데이터는 `db-schema/WildFlowerDatabase.ts`, 계산은 `simulation/FloraEngine.ts`.
 *
 * 들꽃은 갯것 · 산나물처럼 「굴려서 뜨는 스팟」이 아니라 **해마다 같은 자리에 피는 여러해살이 군락**이다(사용자 결정 — 「그 바위 밑 해국」).
 * 군락 자리는 지역마다 정해진 씨앗으로 한 번 뽑고, 철이 아니면 잎만 남는다. 피는 날은 실측 기온으로 앞뒤로 움직인다(최대 ±10일).
 */

/** 군락이 서는 자리 종류(지형에서 고른다 — client `FloraSystem`) */
export type FlowerSpotKind =
  | 'dune'       // 바닷가 모래언덕 — 물에서 한두 칸 떨어진 모래 · 모래와 맞닿은 풀
  | 'rock'       // 갯바위 · 벼랑 위 — 바위 · 벼랑과 맞닿은 뭍(해국)
  | 'roadside'   // 길가 풀밭 — 차도 · 보도와 맞닿은 풀(원추리 · 수국 · 유채)
  | 'meadow'     // 들판 한가운데 — 둘레가 다 풀인 칸(구절초 · 유채)
  | 'hill';      // 산자락 · 숲 가장자리(원추리 · 구절초 · 동백)

/** 얻는 법 — 꺾기(한 송이) · 줍기(나무 밑에 떨어진 꽃 — 동백) */
export type FlowerPickMode = 'pick' | 'fallen';

/** 지역 기후대 — 평년 기온 표의 열쇠 */
export type FloraClimateZone = 'east' | 'south' | 'west' | 'jeju' | 'ulleung';

/** 들꽃 한 종 */
export interface WildFlowerSpecies {
  /** 종 id(`flower_<이름>`) — 가방 아이템 id와 같다 */
  id: string;
  nameKo: string;
  nameEn: string;
  /** 학명 */
  scientific: string;
  /** 피기 시작하는 날 · 지는 날(평년 — 월 * 100 + 일). 끝이 시작보다 작으면 해를 넘긴다(동백 12월 → 3월) */
  bloomFrom: number;
  bloomTo: number;
  /** 피는 지역(월드 노드 id · 'hometown') */
  regions: readonly string[];
  /** 군락이 서는 자리 */
  spots: readonly FlowerSpotKind[];
  /** 군락 하나의 포기 수 [최소, 최대] */
  plants: readonly [number, number];
  pickMode: FlowerPickMode;
  /** 가게가 사 주는 값(원 · 한 송이) */
  basePrice: number;
  /** 꽃 색(나비 · 지도 표시 · 대체 그림) */
  color: number;
  /** 도감 한 줄(사람 말) */
  noteKo: string;
  noteEn: string;
}

/** 포기 하나의 지금 모습 */
export type FlowerPlantLook =
  | 'bloom'    // 꽃이 핌 — [F] 꺾기
  | 'bud'      // 봉오리 — 철 시작 일주일 앞 · 꺾고 하루 뒤
  | 'leaf'     // 잎만 — 철이 아님 · 비바람에 꽃잎이 떨어짐 · 철 가장자리라 아직 안 핀 포기
  | 'picked';  // 꺾은 자리 — 꺾고 하루 동안(잎만 + 꺾인 줄기)

/** 군락 하나 — 자리 · 종 · 포기 자리(타일 좌표 · 칸 안 소수) */
export interface FlowerCluster {
  /** 지역 안 차례(세이브 열쇠 — 같은 씨앗이면 같은 차례) */
  idx: number;
  speciesId: string;
  spot: FlowerSpotKind;
  /** 군락 가운데(타일 좌표 · 소수) */
  cx: number;
  cy: number;
  /** 포기 자리(타일 좌표 · 소수) */
  plants: { x: number; y: number }[];
}
