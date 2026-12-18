/**
 * @file ChumGear.ts
 * @description 405 — 밑밥 주걱 · 한 통의 양 · 주걱으로 던진 덩이가 떨어지는 자리 · 잡어 떼.
 *
 * 사용자 결정(405):
 *  - 대가 물에 있을 때 가리킨 물 위로 주걱을 던진다(탑다운 · 1인칭). 주걱 비거리 안에서만, 숙련에 따라 조금 흩어진다.
 *  - 한 통의 양은 넣은 재료만큼(재료마다 주걱 수 — 「밑밥 블렌딩」 배수는 그대로).
 *  - 쿨러의 밑밥통에는 짧은 기본 주걱이 꽂혀 있고, 가게에서 긴 주걱 · 원투 컵을 판다.
 *  - 밑밥을 치면 잡어 떼가 수면 가까이 몰리고, 그 안의 얕은 미끼를 따먹는다(분리 밑밥이 기술이 된다).
 *
 * 순수 TS — 렌더링 · 브라우저 API 없음.
 */

import type { ChumParcel } from '../simulation/ChumPhysics.js';
import { chumAlpha01, createChumParcel } from '../simulation/ChumPhysics.js';
import type { ChumTypeKey } from '../config/tuning.js';

// ─────────────────────────────────────────────
// 주걱
// ─────────────────────────────────────────────

/**
 * 밑밥 주걱 하나의 성질(406 — 비거리는 힘 · 근력이 정한다. 주걱은 정확도 · 덩이 유지 · 한 번 양).
 *  - 긴 주걱만 자루가 길어 원심력만큼 조금 더 간다(사용자 「긴 주걱 +10%」).
 */
export interface ChumScoopSpec {
  id: string;
  nameKo: string;
  nameEn: string;
  /** 비거리 배수 — 자루 길이(긴 주걱 1.1) */
  reachMul: number;
  /** 18m에서의 흩어짐(m · 1σ) — 거리에 비례 */
  scatterM: number;
  /** 덩이 유지 보탬(0 ~ 0.3) — 컵 모양이 밑밥을 감싸 쥔다 */
  cohesion: number;
  /** 한 번에 뜨는 양(주걱 수) — 큰 컵은 두 주걱 */
  cupLadles: number;
  /** 가게 값(원 — 기본 주걱은 0 · 팔지 않음) */
  priceWon: number;
  /** 무게(g — 짐 무게) */
  weightG: number;
}

/** 쿨러 밑밥통에 꽂혀 있는 기본 주걱(아이템이 아니다) */
export const CHUM_SCOOP_BASIC_ID = 'chum_scoop_basic';

/** 주걱 셋 — 기본(밑밥통에 딸림) · 긴 주걱(정확 · 조금 멀리) · 원투 컵(덩이째 멀리 · 두 주걱) */
export const CHUM_SCOOPS: readonly ChumScoopSpec[] = [
  { id: CHUM_SCOOP_BASIC_ID, nameKo: '기본 주걱', nameEn: 'Basic chum scoop', reachMul: 1, scatterM: 1.2, cohesion: 0, cupLadles: 1, priceWon: 0, weightG: 0 },
  { id: 'inv_chum_scoop_long', nameKo: '긴 밑밥 주걱 (카본 80cm)', nameEn: 'Long chum scoop (carbon 80cm)', reachMul: 1.1, scatterM: 0.75, cohesion: 0.1, cupLadles: 1, priceWon: 28000, weightG: 110 },
  { id: 'inv_chum_scoop_cup', nameKo: '원투 밑밥 컵', nameEn: 'Long-cast chum cup', reachMul: 1, scatterM: 1.0, cohesion: 0.22, cupLadles: 2, priceWon: 16000, weightG: 160 },
];

/** 주걱 성질 — 모르는 id는 기본 주걱 */
export function chumScoopSpec(id: string | null | undefined): ChumScoopSpec {
  return CHUM_SCOOPS.find((s) => s.id === id) ?? CHUM_SCOOPS[0];
}

/** 원투 컵이 나서는 거리(m) — 이보다 멀리 던지면 덩이를 지키는 컵을 쓴다 */
export const CHUM_FAR_M = 18;

/**
 * 가진 주걱 가운데 그 거리에 알맞은 것 — 멀면(18m+) 원투 컵, 아니면 흩어짐이 가장 작은 것.
 * 남은 밑밥이 컵 한 번 양보다 적으면 그 컵은 빼고 고른다.
 */
export function pickChumScoop(ownedIds: readonly string[], wantM: number, remaining = Infinity): ChumScoopSpec {
  const have = CHUM_SCOOPS.filter((s) => (s.id === CHUM_SCOOP_BASIC_ID || ownedIds.includes(s.id)) && s.cupLadles <= Math.max(1, remaining));
  if (wantM >= CHUM_FAR_M) {
    const cup = have.filter((s) => s.cupLadles > 1).sort((a, b) => b.cohesion - a.cohesion)[0];
    if (cup) return cup;
  }
  return have.filter((s) => s.cupLadles === 1).reduce((a, b) => (b.scatterM < a.scatterM ? b : a), CHUM_SCOOPS[0]);
}

/** 한 번 던지고 다음 주걱까지(초) — 떠서 휘두르는 동작 */
export const CHUM_THROW_COOLDOWN_S = 1.1;

/** 주걱 하나가 한 번에 쓰는 밑밥(한 통의 단위 = 주걱) */
export const CHUM_LADLE_COST = 1;

// ─────────────────────────────────────────────
// 한 통의 양 — 재료마다 주걱 수
// ─────────────────────────────────────────────

/**
 * 재료 하나가 보태는 주걱 수(주걱 한 번 약 50g · 물과 갠 부피 기준 — 추정).
 * 크릴 블록 600g ≈ 12 · 집어 파우더 한 봉 ≈ 30 · 빵가루 ≈ 16 · 압맥 · 보리 한 줌 ≈ 10 · 옥수수 캔 ≈ 7.
 */
export const CHUM_LADLES_BY_ITEM: Readonly<Record<string, number>> = {
  inv_chum: 30,
  inv_chum_powder: 30,
  inv_chum_powder_heavy: 30,
  inv_chum_bread: 16,
  inv_chum_krill_block: 12,
  inv_chum_krill_block_thawed: 12,
  inv_chum_apmac: 10,
  inv_chum_corn: 7,
};

/** 종류별 기본 주걱 수 — 표에 없는 재료(손질 부산물 · 작물 낟알 등) */
export const CHUM_LADLES_BY_KIND: Readonly<Record<'powder' | 'krill' | 'grain', number>> = { powder: 20, krill: 10, grain: 10 };

/** 재료 하나의 주걱 수 */
export function chumLadlesOf(itemId: string | undefined, kind: 'powder' | 'krill' | 'grain'): number {
  const base = itemId ? itemId.split('#')[0].split('@')[0] : '';
  return CHUM_LADLES_BY_ITEM[base] ?? CHUM_LADLES_BY_KIND[kind] ?? 10;
}

/** 한 통의 주걱 수 — 재료 합 × 「밑밥 블렌딩」 배수 */
export function chumTubLadles(
  ingredients: readonly { itemId?: string; kind: 'powder' | 'krill' | 'grain' }[], amountMult = 1,
): number {
  const sum = ingredients.reduce((s, i) => s + chumLadlesOf(i.itemId, i.kind), 0);
  return Math.max(0, Math.round(sum * amountMult));
}

// ─────────────────────────────────────────────
// 던지기 — 힘 · 근력 · 민첩 · 점도 · 투척 형태(406)
// ─────────────────────────────────────────────

/** 가득 힘 · 기본 주걱 · 근력 12의 비거리(m) — 상한이 아니라 팔이 내는 힘의 끝 */
export const CHUM_THROW_MAX_M = 22;
/** C를 누른 채 힘이 가득 차는 데(초) */
export const CHUM_CHARGE_S = 1.1;
/** 가득 찬 뒤 이만큼 더 누르면 「헛힘」이 들기 시작한다(초) */
export const CHUM_OVERHOLD_S = 0.35;
/** 헛힘이 가득 차는 데(가득 뒤 초) */
export const CHUM_OVERHOLD_FULL_S = 1.1;
/** 기본 근력 · 민첩(캐릭터 기본값 — `DEFAULT_ANGLER_STATS`) */
export const CHUM_BASE_STRENGTH = 12;
export const CHUM_BASE_DEXTERITY = 10;

/** 누른 시간 → 힘 0~1 · 헛힘 0~1 */
export function chumChargeOf(holdSec: number): { power01: number; over01: number } {
  const h = Math.max(0, holdSec);
  const power01 = Math.min(1, h / CHUM_CHARGE_S);
  const over01 = Math.max(0, Math.min(1, (h - CHUM_CHARGE_S - CHUM_OVERHOLD_S) / (CHUM_OVERHOLD_FULL_S - CHUM_OVERHOLD_S)));
  return { power01, over01 };
}

/** 민첩 — 레벨을 따라 조금씩(4레벨마다 1 · 최대 +10) */
export function anglerDexterity(level: number): number {
  return CHUM_BASE_DEXTERITY + Math.min(10, Math.floor(Math.max(0, level) / 4));
}

/** 근력이 비거리에 주는 배수(±8% 안) */
export function chumStrengthMult(strength: number): number {
  return 1 + Math.max(-0.08, Math.min(0.08, (strength - CHUM_BASE_STRENGTH) * 0.015));
}

/** 민첩이 흩어짐을 줄이는 배수(최대 −10%) */
export function chumDexterityScatterMult(dexterity: number): number {
  return 1 - Math.max(0, Math.min(0.1, (dexterity - CHUM_BASE_DEXTERITY) * 0.01));
}

/** 힘 → 던지는 거리(m) — 누르기 시작하면 발치에서 앞으로 나간다 · 헛힘이면 조금 덜 간다 */
export function chumThrowDistance(power01: number, over01: number, scoop: ChumScoopSpec, strength: number): number {
  const p = Math.max(0, Math.min(1, power01));
  return CHUM_THROW_MAX_M * scoop.reachMul * chumStrengthMult(strength) * (0.12 + 0.88 * p) * (1 - 0.1 * Math.max(0, Math.min(1, over01)));
}

/** 배합 상태 — 점도(물 양) · 치대기 · 점착 재료 몫 */
export interface ChumMixState {
  /** 물 양 1(되게) ~ 5(질게) — 3이 알맞다 · 시간이 지나면 마른다 */
  water: number;
  /** 치댄 정도 0~1 */
  knead01: number;
  /** 점착 재료(파우더 · 빵가루) 몫 0~1 */
  binder01: number;
  /** 407 크릴을 으깬 정도 0~1(크릴이 없으면 0) — 으깰수록 반죽이 찰지고 물속에서 넓게 퍼진다 */
  crush01?: number;
}

/** 알맞은 물 양 */
export const CHUM_WATER_IDEAL = 3;
/** 밑밥이 마르는 빠르기 — 이 분마다 물 한 칸 */
export const CHUM_DRY_MIN_PER_LEVEL = 25;

/** 시간이 지난 물 양(1 ~ 5) */
export function chumDriedWater(water: number, minutes: number): number {
  return Math.max(1, Math.min(5, water - Math.max(0, minutes) / CHUM_DRY_MIN_PER_LEVEL));
}

/**
 * 배합이 덩이를 지키는 힘 0~1 — 점착 재료 · 치대기가 올리고, 너무 되거나(흩날림) 너무 질면(늘어져 깨짐) 내린다.
 */
export function chumMixCohesion(mix: ChumMixState): number {
  const dry = Math.max(0, CHUM_WATER_IDEAL - mix.water) * 0.18;
  const wet = Math.max(0, mix.water - (CHUM_WATER_IDEAL + 0.5)) * 0.16;
  return Math.max(0, Math.min(1, 0.42 + 0.25 * clamp01(mix.binder01) + 0.2 * clamp01(mix.knead01) + 0.06 * clamp01(mix.crush01 ?? 0) - dry - wet));
}

// ─────────────────────────────────────────────
// 407 배합 창 — 쥐어 보기 · 그림 칸 셋 · 배합 수첩
// ─────────────────────────────────────────────

/** 쥐어 보기 — 한 줌 쥐었다 폈을 때 */
export type ChumSqueeze = 'crumble' | 'hold' | 'drip';

/**
 * 407 쥐어 보기 — 낚시꾼이 배합을 확인하듯 한 덩이 쥐어 본다.
 *  - 너무 되면(물 2.2 아래) 또는 뭉치는 힘이 0.45 아래면 손을 펴자 부서진다
 *  - 너무 질면(물 3.8 위) 손가락 사이로 흘러내린다
 *  - 그 밖은 덩이로 남는다(firm = 뭉치는 힘 0.6 이상 — 세게 던져도 버틴다)
 */
export function chumSqueezeResult(mix: ChumMixState): { kind: ChumSqueeze; firm: boolean; cohesion: number } {
  const c = chumMixCohesion(mix);
  if (mix.water > 3.8) return { kind: 'drip', firm: false, cohesion: c };
  if (mix.water < 2.2 || c < 0.45) return { kind: 'crumble', firm: false, cohesion: c };
  return { kind: 'hold', firm: c >= 0.6, cohesion: c };
}

/** 밑밥 종류별 성질(TUNING.chumTypes와 같은 뜻 — 가라앉는 빠르기 m/s · 퍼짐) */
export interface ChumTypeTraits { sinkRate: number; spreadGrow: number }

/**
 * 407 배합 그림 칸 셋(0~1) — 가라앉는 빠르기 · 물속 퍼짐 · 잡어 꼬임.
 *  - 가라앉기 = 종류의 침강 ÷ 0.5m/s(경단이 1)
 *  - 퍼짐 = 종류의 퍼짐 ÷ 0.05 × (1 + 으깸 0.3) × (질면 1.1)
 *  - 잡어 = 얕은 곳에 오래 머물수록(가라앉기의 반대) — 곡물은 잡어 입에 덜 맞아 0.8배
 */
export function chumMixProfile(traits: ChumTypeTraits, mix: ChumMixState, grainShare01 = 0): { sink01: number; spread01: number; zako01: number } {
  const sink01 = clamp01(traits.sinkRate / 0.5);
  const spread01 = clamp01((traits.spreadGrow / 0.05) * (1 + 0.3 * clamp01(mix.crush01 ?? 0)) * (mix.water > 3.5 ? 1.1 : 1));
  const zako01 = clamp01((0.15 / Math.max(0.05, traits.sinkRate)) * (1 - 0.2 * clamp01(grainShare01)));
  return { sink01, spread01, zako01 };
}

/** 배합 수첩 — 누구에게 배웠나(처음부터 · 낚시점 주인 · 어촌계) */
export type ChumRecipeSource = 'start' | 'tackle' | 'coop';

/** 배합 수첩 한 장 */
export interface ChumRecipe {
  id: string;
  nameKo: string;
  nameEn: string;
  /** 넣는 재료(아이템 id · 개수) */
  items: readonly { itemId: string; qty: number }[];
  /** 맞추는 물 양(1 ~ 5) */
  water: number;
  /** 치대는 횟수 */
  kneads: number;
  /** 노리는 고기 그림(어종 id) */
  forSpecies: string;
  source: ChumRecipeSource;
}

/**
 * 407 배합 수첩 — 사람에게 배운 배합(옛 「추천 배합」 글 다섯 줄을 카드로).
 *  - 국민 표준: 처음부터(방파제 · 갯바위 감성돔 — 크릴 + 파우더 + 압맥)
 *  - 바닥 경단: 낚시점 주인(빠른 물 · 깊은 바닥 — 고비중 파우더로 단단히)
 *  - 잡어 피하기: 어촌계(여름 ~ 가을 — 곡물 위주 · 크릴 적게)
 *  - 표층 벵에돔: 낚시점 주인(빵가루로 가볍게 · 묽게 흩뿌림)
 */
export const CHUM_RECIPES: readonly ChumRecipe[] = [
  { id: 'std', nameKo: '국민 표준', nameEn: 'Standard mix', items: [{ itemId: 'inv_chum_krill_block', qty: 3 }, { itemId: 'inv_chum_powder', qty: 1 }, { itemId: 'inv_chum_apmac', qty: 1 }], water: 3, kneads: 3, forSpecies: 'black_seabream', source: 'start' },
  { id: 'deep', nameKo: '바닥 경단', nameEn: 'Deep-water ball', items: [{ itemId: 'inv_chum_krill_block', qty: 3 }, { itemId: 'inv_chum_powder_heavy', qty: 2 }, { itemId: 'inv_chum_apmac', qty: 2 }], water: 3, kneads: 5, forSpecies: 'black_seabream', source: 'tackle' },
  { id: 'zako', nameKo: '잡어 피하기', nameEn: 'Bait-thief dodge', items: [{ itemId: 'inv_chum_krill_block', qty: 2 }, { itemId: 'inv_chum_powder', qty: 1 }, { itemId: 'inv_chum_apmac', qty: 3 }, { itemId: 'inv_chum_corn', qty: 2 }], water: 3, kneads: 3, forSpecies: 'black_seabream', source: 'coop' },
  { id: 'surface', nameKo: '표층 흩뿌림', nameEn: 'Surface spray', items: [{ itemId: 'inv_chum_krill_block', qty: 2 }, { itemId: 'inv_chum_bread', qty: 2 }], water: 4, kneads: 1, forSpecies: 'largescale_blackfish', source: 'tackle' },
];

/** 투척 형태 — 처음부터 흩날림 · 날다가 공중에서 풀림 · 덩이째 떨어져 물속에서 풀림 */
export type ChumThrowForm = 'spray' | 'break' | 'lump';

/** 던지기 입력 — 좌표는 낚시꾼 기준(x 오른쪽 · d 앞 · m) */
export interface ChumThrowInput {
  /** 던지는 쪽(길이 1이 아니어도 된다) */
  dir: { x: number; d: number };
  power01: number;
  over01: number;
  scoop: ChumScoopSpec;
  strength: number;
  dexterity: number;
  /** 「밑밥 감각」 숙련 0~1 */
  skill01: number;
  mix: ChumMixState;
  /** 바람(m/s) — 낚시꾼 기준 */
  wind: { x: number; d: number };
  /** 0~1 난수 */
  rand: () => number;
}

/** 물에 닿는 한 덩이(공중에서 풀리면 여럿) */
export interface ChumThrowPiece {
  x: number;
  d: number;
  /** 물에 들 때 이미 내려간 깊이(m) — 덩이째 떨어지면 깊이 꽂힌다 */
  z0: number;
  /** 양(주걱 몫 — 동조 · 잡어에 곱한다) */
  amount: number;
  /** 가라앉는 빠르기 배수 — 흩날린 가루는 수면에 오래 뜬다 */
  sinkMul: number;
  /** 퍼지는 빠르기 배수 */
  spreadMul: number;
  /** 이 조각이 물에 닿는 때(던진 뒤 초) */
  atSec: number;
}

/** 던지기 결과 */
export interface ChumThrowResult {
  form: ChumThrowForm;
  /** 겨눈 거리(m — 힘이 정한) */
  aimM: number;
  /** 겨눈 자리 */
  aim: { x: number; d: number };
  /** 덩이가 날아가는 시간(초 — 끝까지 갔을 때) */
  flightSec: number;
  /** 공중에서 풀리는 때(날기 시작한 뒤 초 · 흩날림은 0 · 덩이째는 없음) */
  breakSec: number | null;
  pieces: ChumThrowPiece[];
  /** 이번에 쓴 주걱 수 */
  ladles: number;
  /** 덩이를 지키는 힘 − 깨려는 힘(형태를 가른 값 · 표시 · 시험용) */
  margin: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const gauss = (rand: () => number): number => Math.sqrt(-2 * Math.log(Math.max(1e-6, rand()))) * Math.cos(2 * Math.PI * rand());

/**
 * 주걱 한 번 — 힘이 거리를, 점도 · 주걱 · 숙련 · 민첩이 덩이를 지키고, 힘 · 헛힘 · 맞바람이 덩이를 깬다.
 *  - 덩이째(lump): 겨눈 자리 둘레(흩어짐)에 떨어져 깊이 꽂힌 뒤 물속에서 풀린다
 *  - 공중 분해(break): 날다가 비행 55 ~ 90%에서 풀려 끝 구간에 길게 셋으로 흩어진다(조금 짧게)
 *  - 흩날림(spray): 처음부터 퍼져 겨눈 거리의 60% 언저리에 넓게 다섯으로 · 바람에 크게 밀리고 수면에 오래 뜬다
 *  - 되게 갠 밑밥(물 2.2 아래)은 모자라면 흩날리고, 질게 갠 밑밥(물 3.8 위)은 흩날리지 않고 늘어져 깨진다
 */
export function chumThrowPlan(inp: ChumThrowInput): ChumThrowResult {
  const { scoop, rand } = inp;
  const dl = Math.hypot(inp.dir.x, inp.dir.d) || 1;
  const ux = inp.dir.x / dl, ud = inp.dir.d / dl;
  const aimM = chumThrowDistance(inp.power01, inp.over01, scoop, inp.strength);
  const aim = { x: ux * aimM, d: ud * aimM };
  const over = clamp01(inp.over01), skill = clamp01(inp.skill01);
  // 덩이 지키기 vs 깨기
  const headwind = Math.max(0, -(inp.wind.x * ux + inp.wind.d * ud));
  const cohesion = chumMixCohesion(inp.mix) + scoop.cohesion + 0.12 * skill + Math.max(0, Math.min(0.05, (inp.dexterity - CHUM_BASE_DEXTERITY) * 0.005));
  const stress = 0.15 + 0.6 * Math.pow(clamp01(inp.power01), 1.6) + 0.25 * over + 0.03 * headwind;
  const margin = cohesion - stress + gauss(rand) * 0.06;
  const dry = inp.mix.water < 2.2, wet = inp.mix.water > 3.8;
  const form: ChumThrowForm = margin >= 0 ? 'lump'
    : wet ? 'break'
    : dry || margin < -0.22 ? 'spray' : 'break';
  // 떨어지는 자리의 흩어짐 — 거리 비례 · 숙련 · 민첩 · 헛힘
  const sigma = scoop.scatterM * (aimM / 18) * (1 - 0.6 * skill) * chumDexterityScatterMult(inp.dexterity) * (1 + 0.6 * over);
  const flight = (m: number): number => Math.sqrt((2 * Math.max(0.5, m)) / 9.81);   // 45° 포물선
  const ladles = scoop.cupLadles;
  const pieces: ChumThrowPiece[] = [];
  let flightSec: number, breakSec: number | null = null;
  if (form === 'lump') {
    flightSec = flight(aimM);
    const x = aim.x + gauss(rand) * sigma + inp.wind.x * flightSec * 0.15;
    const d = aim.d + gauss(rand) * sigma + inp.wind.d * flightSec * 0.15;
    pieces.push({ x, d: Math.max(1, d), z0: 0.5 + 0.5 * clamp01(inp.power01), amount: ladles, sinkMul: 1, spreadMul: 0.85, atSec: flightSec });
  } else if (form === 'break') {
    flightSec = flight(aimM * 0.92);
    const at = 0.55 + 0.35 * clamp01(1 + margin / 0.22);
    breakSec = flightSec * at;
    for (let k = 0; k < 3; k++) {
      const f = at + (0.92 - at) * (0.25 + k * 0.35);
      const tk = flightSec * (0.75 + 0.1 * k);
      const lat = gauss(rand) * (sigma * 1.6 + 0.6);
      pieces.push({
        x: ux * aimM * f - ud * lat + inp.wind.x * tk * 0.3, d: Math.max(1, ud * aimM * f + ux * lat + inp.wind.d * tk * 0.3),
        z0: 0, amount: ladles * 0.4, sinkMul: 1, spreadMul: 1.2, atSec: tk,
      });
    }
  } else {
    const m = aimM * (0.55 + 0.1 * rand());
    flightSec = flight(m) * 0.8;
    breakSec = 0;
    for (let k = 0; k < 5; k++) {
      const r = 1.2 + 1.8 * rand(), a = 2 * Math.PI * rand();
      pieces.push({
        x: ux * m + Math.cos(a) * r + inp.wind.x * flightSec * 0.6, d: Math.max(1, ud * m + Math.sin(a) * r + inp.wind.d * flightSec * 0.6),
        z0: 0, amount: ladles * 0.28, sinkMul: 0.5, spreadMul: 1.5, atSec: flightSec * (0.8 + 0.3 * rand()),
      });
    }
  }
  return { form, aimM, aim, flightSec, breakSec, pieces, ladles, margin };
}

/** 조각 → 물속 덩이(밑밥 종류 물성 위에 조각의 깊이 · 양 · 가라앉음 · 퍼짐) */
export function chumParcelFromPiece(piece: ChumThrowPiece, type: ChumTypeKey): ChumParcel {
  const p = createChumParcel(piece.x, piece.d, type);
  p.z = piece.z0;
  p.amount = piece.amount;
  p.sinkRateMps *= piece.sinkMul;
  p.vz = p.sinkRateMps;
  p.spreadGrowPerSec *= piece.spreadMul;
  return p;
}

// ─────────────────────────────────────────────
// 잡어 떼
// ─────────────────────────────────────────────

/** 잡어가 노는 깊이(m) — 이보다 얕은 밑밥에 몰리고, 이 언저리보다 얕은 미끼를 따먹는다 */
export const ZAKO_DEPTH_M = 4;
/** 찌 둘레 빛이 켜지는 동조율 — 미끼가 밑밥 구름 안에 들었다 */
export const CHUM_SYNC_GLOW = 0.35;

/** 잡어 떼 상태 — 낚시꾼 기준 좌표(m) */
export interface ZakoSwarm {
  x: number;
  d: number;
  /** 떼의 크기 0~1 */
  strength: number;
  /** 떼가 퍼진 반경(m) */
  radiusM: number;
}

/** 빈 떼(낚시를 시작할 때) */
export function newZakoSwarm(): ZakoSwarm {
  return { x: 0, d: 10, strength: 0, radiusM: 1.5 };
}

/**
 * 잡어가 얼마나 많은 철 · 물인가 0~1 — 수온이 오를수록 많다(여름 · 가을 자리돔 · 전갱이 새끼 · 복어 새끼).
 * 수온을 모르면 0.6.
 */
export function zakoPresence(waterTempC: number | null | undefined): number {
  if (waterTempC == null || !Number.isFinite(waterTempC)) return 0.6;
  if (waterTempC < 10) return 0.15;
  if (waterTempC < 14) return 0.15 + (waterTempC - 10) / 4 * 0.4;
  if (waterTempC < 20) return 0.55 + (waterTempC - 14) / 6 * 0.4;
  return 1;
}

/**
 * 잡어 떼 한 걸음 — 얕은 밑밥(ZAKO_DEPTH_M 위)이 끌고, 밑밥이 없으면 약 1분에 흩어진다.
 *  - 끄는 힘 = 얕은 덩이마다 농도 × (1 − 깊이 ÷ 잡어 깊이)
 *  - 떼는 끄는 곳의 무게 중심으로 초속 0.6m까지 헤엄쳐 간다
 *  - 크기는 끄는 힘 × 철(presence)로 오르고(초당 0.25), 없으면 초당 1/60씩 준다
 */
export function stepZakoSwarm(
  s: ZakoSwarm, parcels: readonly ChumParcel[], dtSec: number, presence01: number,
): void {
  let w = 0, cx = 0, cd = 0;
  for (const p of parcels) {
    if (p.z >= ZAKO_DEPTH_M) continue;
    const k = chumAlpha01(p) * (1 - p.z / ZAKO_DEPTH_M) * Math.min(2, p.amount ?? 1);
    if (k <= 0) continue;
    w += k; cx += p.x * k; cd += p.d * k;
  }
  const want = Math.min(1, w * 0.6) * Math.max(0, Math.min(1, presence01));
  if (w > 0) {
    cx /= w; cd /= w;
    if (s.strength < 0.02) { s.x = cx; s.d = cd; }   // 새로 모이는 떼는 그 자리에서 솟는다
    // 위치 — 무게 중심으로 헤엄쳐 감
    const dx = cx - s.x, dd = cd - s.d;
    const dist = Math.hypot(dx, dd);
    const step = Math.min(dist, 0.6 * dtSec);
    if (dist > 1e-6) { s.x += (dx / dist) * step; s.d += (dd / dist) * step; }
  }
  // 크기
  if (want > s.strength) s.strength = Math.min(want, s.strength + 0.25 * dtSec);
  else s.strength = Math.max(want, s.strength - dtSec / 60);
  s.radiusM = 1.5 + 2.5 * s.strength;
}

/**
 * 잡어가 미끼를 따먹을 초당 확률 — 떼 반경 안 · 얕은 미끼만.
 * 떼가 가득(1)하고 한가운데 얕은 미끼면 초당 3.5%(평균 약 30초면 따먹힌다).
 */
export function zakoStealHazard(s: ZakoSwarm, bait: { x: number; d: number; z: number }): number {
  if (s.strength <= 0.01) return 0;
  const dist = Math.hypot(bait.x - s.x, bait.d - s.d);
  if (dist >= s.radiusM) return 0;
  const depthK = bait.z <= ZAKO_DEPTH_M ? 1 : Math.max(0, 1 - (bait.z - ZAKO_DEPTH_M) / 1.5);
  return 0.035 * s.strength * (1 - dist / s.radiusM) * depthK;
}
