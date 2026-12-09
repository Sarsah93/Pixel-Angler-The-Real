/**
 * @file LandingGear.ts
 * @description 373 C — 뜰채 · 갸프 제원 · 등급 · 갸프 자국 값 · 이빨 고기(그물 찢어짐) · 테 한계(자루 마디 부러짐).
 *
 * 사용자 결정(2026-12-09):
 * - 자루 길이(3 · 4 · 5 · 6m)는 발판에서 수면까지 닿는 높이, 테 지름(45 · 50 · 60cm)은 담을 수 있는 고기 크기.
 * - 뜰채가 없으면 들어뽑기(대 힘 안에서 가벼운 고기만)와 턱 잡기(수면 가까울 때)만 남는다.
 * - 갸프로 찍은 고기는 상처가 남아 값이 약 15% 내리고, 놓아줘도 살기 어렵다.
 * - 이빨 있는 고기는 그물을 찢고, 테 한계를 넘는 무게는 자루 마디를 부러뜨린다.
 * - 파는 곳은 낚시용품점 · 직판장 · 사이소, 등급은 보급 · 중급 · 고급.
 *
 * 순수 데이터 + 순수 함수. Phaser/DOM 금지(§3).
 */

/** 등급 */
export type LandingGrade = 'basic' | 'mid' | 'high';
/** 그물 재질 — 나일론: 가볍고 빠르나 바늘이 엉키고 이빨에 잘 찢긴다 · 고무: 무겁고 느리나 엉킴 · 찢김이 적다 */
export type NetMesh = 'nylon' | 'rubber';

export interface LandingNetSpec {
  id: string;
  nameKo: string;
  nameEn: string;
  grade: LandingGrade;
  /** 자루를 다 뽑은 길이(m) — 손잡이 마디 0.9m 포함 */
  poleM: number;
  /** 테 지름(cm) */
  hoopCm: number;
  mesh: NetMesh;
  /** 자루 마디 수(손잡이 포함) */
  sections: number;
  weightG: number;
  /** 들 수 있는 무게 × 펴진 길이(kg·m) — 넘으면 자루가 휘어 물 위로 끌어당겨 짧게 한 뒤 든다 */
  momentKgM: number;
  price: number;
}

export interface GaffSpec {
  id: string;
  nameKo: string;
  nameEn: string;
  grade: LandingGrade;
  poleM: number;
  sections: number;
  weightG: number;
  momentKgM: number;
  price: number;
}

const net = (id: string, grade: LandingGrade, poleM: number, hoopCm: number, weightG: number, price: number): LandingNetSpec => {
  const mesh: NetMesh = grade === 'basic' ? 'nylon' : 'rubber';
  const gKo = { basic: '보급', mid: '중급', high: '고급' }[grade];
  const gEn = { basic: 'Basic', mid: 'Mid', high: 'Pro' }[grade];
  return {
    id, grade, poleM, hoopCm, mesh, weightG, price,
    nameKo: `뜰채 ${poleM}m · 테 ${hoopCm}cm (${gKo})`,
    nameEn: `Landing net ${poleM}m · ${hoopCm}cm hoop (${gEn})`,
    sections: Math.max(2, Math.round(poleM / 0.9)),
    momentKgM: { basic: 16, mid: 22, high: 30 }[grade],
  };
};

/**
 * 뜰채 여덟. 보급 = 알루미늄 자루 + 나일론 그물 · 중급 = 카본 자루 + 고무 그물 · 고급 = 고탄성 카본(가볍고 단단함) + 고무 그물.
 * 옛 id 둘(`shop_net_3` · `inv_net`)은 보급 3m · 5m로 이어 쓴다(시작 지급 = `inv_net`). `shop_net_7`은 중급 6m로 묶는다(`ItemIdAlias`).
 */
export const LANDING_NETS: readonly LandingNetSpec[] = [
  net('shop_net_3', 'basic', 3, 45, 1000, 22000),
  net('net_b4_45', 'basic', 4, 45, 1150, 28000),
  net('inv_net', 'basic', 5, 50, 1300, 36000),
  net('net_m4_50', 'mid', 4, 50, 1100, 48000),
  net('net_m5_50', 'mid', 5, 50, 1250, 58000),
  net('net_m6_60', 'mid', 6, 60, 1450, 72000),
  net('net_h5_60', 'high', 5, 60, 1050, 95000),
  net('net_h6_60', 'high', 6, 60, 1200, 120000),
];

const gaff = (id: string, grade: LandingGrade, poleM: number, sections: number, weightG: number, momentKgM: number, price: number): GaffSpec => ({
  id, grade, poleM, sections, weightG, momentKgM, price,
  nameKo: `갸프 ${poleM}m (${{ basic: '보급', mid: '중급', high: '고급' }[grade]})`,
  nameEn: `Gaff ${poleM}m (${{ basic: 'Basic', mid: 'Mid', high: 'Pro' }[grade]})`,
});

/** 갸프 셋 — 보급 손 갸프 · 중급 3m · 고급 5m 늘이는 자루 */
export const GAFFS: readonly GaffSpec[] = [
  gaff('gaff_b15', 'basic', 1.5, 2, 400, 40, 15000),
  gaff('gaff_m30', 'mid', 3, 3, 600, 60, 38000),
  gaff('gaff_h50', 'high', 5, 4, 850, 80, 72000),
];

export function landingNetSpecOf(id: string): LandingNetSpec | undefined {
  const base = id.replace(/#\d+$/, '');
  return LANDING_NETS.find((n) => n.id === base);
}
export function gaffSpecOf(id: string): GaffSpec | undefined {
  const base = id.replace(/#\d+$/, '');
  return GAFFS.find((g) => g.id === base);
}

/**
 * 테 지름이 담을 수 있는 고기 무게(kg) — 이 무게를 넘는 고기를 떠서 들면 자루 마디가 부러질 수 있다.
 * 45cm ≈ 감성돔 40cm대(1.5kg) 여유 3kg · 50cm 5kg · 60cm 8kg.
 */
export function hoopRatedKg(hoopCm: number): number {
  return hoopCm >= 60 ? 8 : hoopCm >= 50 ? 5 : 3;
}

/** 들어 올릴 때 자루 마디가 부러질 확률 — 테 한계 × 1.25를 넘으면 넘은 만큼(최대 0.85) */
export function netPoleBreakChance(fishKg: number, hoopCm: number, grade: LandingGrade): number {
  const over = fishKg / (hoopRatedKg(hoopCm) * 1.25);
  if (over <= 1) return 0;
  const k = { basic: 1, mid: 0.8, high: 0.6 }[grade];
  return Math.min(0.85, (over - 1) * 1.6 * k + 0.25 * k);
}

/**
 * 이빨 있는 고기 — 떠 올리는 동안 그물을 찢을 수 있다(갈치 · 삼치 · 갯장어 · 붕장어 · 넙치 · 복어 셋 · 쥐치).
 * 어종 id 목록은 `ORACLE_FISH_DB` 기준.
 */
export const NET_TEETH_SPECIES: ReadonlySet<string> = new Set([
  'hairtail', 'spanish_mackerel', 'pike_conger', 'conger_eel', 'flatfish',
  'tiger_puffer', 'grass_puffer', 'yellowfin_puffer', 'filefish',
]);

/** 떠 올린 고기가 그물을 찢을 확률 — 이빨 고기 × 재질(나일론 0.3 · 고무 0.1) */
export function netTearChance(speciesId: string, mesh: NetMesh): number {
  if (!NET_TEETH_SPECIES.has(speciesId)) return 0;
  return mesh === 'nylon' ? 0.3 : 0.1;
}

/** 찢어진 그물 — 떠도 구멍으로 빠져나갈 확률 */
export const NET_TORN_SLIP_CHANCE = 0.35;

/** 가방에서 꺼내는 데 드는 시간(초) — 허리 칸이나 손에 있으면 0 */
export const LANDING_DRAW_SEC = 2.5;

/** 갸프가 들어간 자리 */
export type GaffMark = 'head' | 'body' | 'tail';

/** 갸프 자국 값 배수 — 아가미 뒤 −10% · 몸통 −20% · 꼬리 −15%(평균 약 −15%) */
export function gaffSellMult(mark: GaffMark | undefined | null): number {
  if (!mark) return 1;
  return mark === 'head' ? 0.9 : mark === 'body' ? 0.8 : 0.85;
}

/** 갸프 자국이 있는 고기를 놓아줬을 때 살 확률(사람 눈에는 보이지 않는 값 — 일지 문장 · 평판만) */
export function gaffReleaseSurvival(mark: GaffMark | undefined | null): number {
  if (!mark) return 1;
  return mark === 'head' ? 0.15 : mark === 'body' ? 0.1 : 0.3;
}
