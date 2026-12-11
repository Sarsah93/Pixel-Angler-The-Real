/**
 * @file Foraging.ts
 * @description 인-맵 채집(해루질) · 어장(어촌계 마을어장) 폴리곤 · 강원 조례 규제 타입 (121차).
 *
 * 리서치 근거(2026-09-09 웹 조사 — 워크로그 121 §2):
 *  - 동해안 해루질 = 서해 갯벌식이 아니라 **암반 조간대·갯바위·방파제 발밑 얕은 물**에서 소라·홍합·성게·
 *    해삼·문어를 줍거나 뜰채/갈고리로 건지는 방식(조차 수십 cm, 수심 깊음). 스킨 잠수('물질')는 별개 축.
 *  - 강원특별자치도 「비어업인의 수산자원 포획·채취 기준에 관한 조례」 2024-07-26 시행 —
 *    어촌계 어장(마을어장·협동양식장) 안 **전복·해삼·성게·홍합·문어** 포획 금지(1천만 원 이하 벌금),
 *    산란기 도루묵(10~12월)·대문어 8kg↑(3~5월) 제한, 스쿠버 금지, 채집물 **판매·유통 금지**(과태료 200만 원).
 *  - 시행령 허용 도구: 투망·뜰채·반두·손들망·외줄낚시·가리·통발·집게·갈고리·호미·삽·손 (동력 금지).
 *
 * 어장 폴리곤은 `tools/extract_fishfarms.py`가 국립해양조사원 어장정보(EPSG:5179)를 지역 타일 좌표로 클립한
 * `public/data/<region>/fishfarms.json`(RegionFishFarms)이다.
 */

/** 채집 도구 — 시행령 허용 범위 안. 'hand' = 맨손 · 'rake' = 갈퀴/호미(224차 — 갯지렁이 파기) */
export type ForageTool = 'hand' | 'tongs' | 'net' | 'gaff' | 'rake';

/**
 * 224차 — 생물이 사는 모양(미세서식지 · 사용자 지시 「서식 환경 반영」 · 웹 조사 2026-10-06).
 *  - buried  : 모래·펄·자갈 속에 묻혀 산다(갯지렁이 · 바지락) → 「파기」
 *  - attached: 바위에 붙어 산다(전복 · 삿갓조개 · 거북손 · 굴 · 홍합) → 「떼기」
 *  - crevice : 바위 틈 · 돌 밑에 숨는다(문어) → 「당기기」
 *  - crawler : 느리게 긴다(보말 · 소라 · 해삼 · 군소 · 성게) → 「줍기」
 *  - runner  : 다가가면 달아난다(쫄장게 · 갯강구 · 민꽃게 · 꽃게) → 「덮치기」
 */
export type ForageBehavior = 'buried' | 'attached' | 'crevice' | 'crawler' | 'runner'
  // 299차 — 산나물: leaf(잎을 뜯는다 → 줍기 판) · root(뿌리를 캔다 → 파기 판) · shoot(새순을 꺾는다 → 떼기 판)
  | 'leaf' | 'root' | 'shoot';

/** 224차 — 채집 손놀림 놀이 갈래 (갈래마다 판정이 다르다 — `ForageMinigame`) */
export type ForageGameKind = 'snatch' | 'pry' | 'dig' | 'pull' | 'pick';

/**
 * 접근 방식 — 'shore'(뭍에서) · 'wade'(224차 — 장화를 신고 얕은 물 1칸에 들어가서) · 'dive'(스킨/스쿠버 — 후속).
 * 물에 사는 생물은 'wade'다: 얕은 물(`shallows`) 스팟에만 나오고, 장화를 신고 그 물에 서야 잡는다.
 */
export type ForageAccess = 'shore' | 'wade' | 'dive';

/** 채집 스팟 지형 종류 — 씬이 타일 규칙으로 후보를 만든다 */
export type ForageSpotKind =
  | 'rock_shore'    // 갯바위·암반 조간대 (조도·섬/암초 셀·암반 해안)
  | 'armor_foot'    // 방파제 사석·테트라포드 발밑
  | 'tidepool'      // 간조에 드러나는 웅덩이 (암반 안쪽 물 타일)
  | 'harbor_wall'   // 항만 안벽 아래 (홍합·굴 고착)
  | 'shallows'      // 224차 — 완만한 물가(모래·자갈·흙·갯바위)의 얕은 물 1칸 (장화로 들어가 잡는다)
  | 'tidal_flat'    // 380차 — 물이 빠져 드러난 모래 · 갯벌(물때 띠 — 장화 없이 걸어 들어가 판다)
  | 'hill_grass';   // 299차 — 산자락(숲 · 풀밭 안쪽 — 도로 · 건물에서 떨어진 곳). 산나물만 난다

/** 씬이 넘기는 스팟 후보 (걷기 가능한 뭍 타일 — 물에 인접) */
export interface ForageCandidate {
  tx: number;
  ty: number;
  kind: ForageSpotKind;
  /** 224차 — 얕은 물 바닥(모래·자갈·흙 = soft / 갯바위 = rock / 섞임 = mixed). 뭍 스팟은 없음 */
  substrate?: 'soft' | 'rock' | 'mixed';
}

/** 롤링된 채집 스팟 (세션 메모리 — 시간 시드로 재현 가능하므로 세이브 불필요) */
export interface ForageSpot {
  id: string;
  tx: number;
  ty: number;
  kind: ForageSpotKind;
  creatureId: string;
  /** 발견에 필요한 최소 랜턴 루멘 (0 = 낮에도 보임) — 생물 DB 승계 */
  minLampLumens: number;
  /** 어장 안이면 그 어장 이름 (조례 판정용) */
  farmName?: string;
  farmKind?: FishFarmKind;
}

// ─────────────────────────────────────────────
// 어장 폴리곤 (fishfarms.json)
// ─────────────────────────────────────────────

export type FishFarmKind = 'village' | 'coop' | 'setnet' | 'shellfish_farm' | 'cage' | 'other';

export interface FishFarm {
  gid: number;
  kind: FishFarmKind;
  /** 원문 어업 종류 (마을어업 · 협동양식업 · 정치망어업 …) */
  kindKo: string;
  /** 면허 번호 = 표시 이름 (예: 마을어업속초9) */
  name: string;
  license: string;
  method: string;
  farmDesc: string;
  areaHa: number;
  validFrom: string;
  validUntil: string;
  admin: string;
  /** 링 목록 — 타일 좌표 [tx, ty] (첫 링 = 외곽, 이후 = 구멍 또는 별도 조각) */
  rings: [number, number][][];
}

export interface RegionFishFarms {
  region: string;
  source: string;
  crs: 'tile';
  farms: FishFarm[];
}

/** 강원 조례가 "어촌계 어장"으로 보는 종류 — 마을어장 + 협동양식장 */
export function isProtectedFarmKind(kind: FishFarmKind): boolean {
  return kind === 'village' || kind === 'coop';
}

export const FISH_FARM_KIND_LABEL: Record<FishFarmKind, string> = {
  village: '마을어장',
  coop: '협동양식장',
  setnet: '정치망',
  shellfish_farm: '패류 양식장',
  cage: '가두리 양식장',
  other: '어장',
};

/** 점-폴리곤(짝수-홀수 규칙). ring은 닫혀 있지 않아도 된다. */
export function pointInRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    const cross = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (cross) inside = !inside;
  }
  return inside;
}

/** 어떤 어장 링이든 포함하면 그 어장 (구멍 링은 구분하지 않는다 — 실데이터 링 = 조각 단위) */
export function farmAt(farms: FishFarm[], tx: number, ty: number): FishFarm | undefined {
  for (const f of farms) {
    for (const ring of f.rings) {
      if (pointInRing(tx, ty, ring)) return f;
    }
  }
  return undefined;
}

// ─────────────────────────────────────────────
// 강원 조례 규제 상수
// ─────────────────────────────────────────────

export const GANGWON_FORAGE_ORDINANCE = {
  effectiveFrom: '2025-01-13',   // 229차 — 사용자 조사(강원 조례 시행일)
  /** 어촌계 어장 안 포획 금지 정착성 5종 — ShoreCreatureDatabase id */
  protectedCreatureIds: [
    'haliotis_discus',            // 전복
    'stichopus_japonicus',        // 해삼
    'strongylocentrotus_nudus',   // 둥근성게(288 — 옛 표기 「성게」)
    'heliocidaris_crassispina',    // 보라성게(288 — 옛 표기 「말똥성게」)
    'mytilus_coruscus',           // 홍합(섭)
    'octopus_vulgaris',           // 문어
    // 188차 — 오분자기는 DB에 `ordinanceProtected: true`로 적혀 있는데 이 표에서 빠져 단속이 없었다(AG ②f).
    //   판정(`isOrdinanceViolation`)은 이 표만 본다 — DB 플래그와 이 표를 같이 맞출 것.
    'haliotis_diversicolor',      // 오분자기 (소형 전복류 — 전복과 같은 정착성 자원)
  ] as readonly string[],
  /** 법정 벌금 상한 (참고값 — 게임 벌금은 `TUNING.law.fines` · `enforcementFineWon`) */
  fineMaxWon: 10_000_000,
  saleFineMaxWon: 2_000_000,
  /** 도내 전 수역 — 산란기 도루묵 (통발 등 포획 제한) */
  sandfishSpawnMonths: [10, 11, 12] as readonly number[],
  /** 도내 전 수역 — 산란기 대문어 8kg 이상 */
  giantOctopusSpawnMonths: [3, 4, 5] as readonly number[],
  giantOctopusProtectKg: 8,
} as const;

/**
 * 강원 조례 — 산란기(3~5월) 대문어 8kg 이상 포획 금지 (188차 — AG ②g).
 * 상수(`giantOctopusSpawnMonths`·`giantOctopusProtectKg`)만 있고 판정이 없어 8kg 넘는 대문어를
 * 산란기에도 그대로 가져갈 수 있었다. 도내 전 수역(강원 지역 id = `gangwon_` 접두)에 적용한다.
 */
export function isGiantOctopusSpawnProtected(speciesId: string, weightG: number, month: number, regionId: string): boolean {
  if (speciesId !== 'giant_octopus') return false;
  if (!regionId.startsWith('gangwon')) return false;
  return GANGWON_FORAGE_ORDINANCE.giantOctopusSpawnMonths.includes(month)
    && weightG >= GANGWON_FORAGE_ORDINANCE.giantOctopusProtectKg * 1000;
}

/** 채집물(해루질·통발 포획 생물)은 판매·유통 금지 — 자가 소비·요리 sink 전용 */
export const FORAGE_CATCH_SELLABLE = false;
