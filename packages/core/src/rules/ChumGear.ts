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
import { chumAlpha01 } from '../simulation/ChumPhysics.js';

// ─────────────────────────────────────────────
// 주걱
// ─────────────────────────────────────────────

/** 밑밥 주걱 하나의 성질 */
export interface ChumScoopSpec {
  id: string;
  nameKo: string;
  nameEn: string;
  /** 닿는 거리(m) — 이보다 먼 곳을 가리키면 이 거리에 떨어진다 */
  reachM: number;
  /** 비거리 끝에서의 흩어짐(m · 1σ) — 가까울수록 비례해 준다 */
  scatterM: number;
  /** 가게 값(원 — 기본 주걱은 0 · 팔지 않음) */
  priceWon: number;
  /** 무게(g — 짐 무게) */
  weightG: number;
}

/** 쿨러 밑밥통에 꽂혀 있는 기본 주걱(아이템이 아니다) */
export const CHUM_SCOOP_BASIC_ID = 'chum_scoop_basic';

/** 주걱 셋 — 기본(밑밥통에 딸림) · 긴 주걱 · 원투 컵 */
export const CHUM_SCOOPS: readonly ChumScoopSpec[] = [
  { id: CHUM_SCOOP_BASIC_ID, nameKo: '기본 주걱', nameEn: 'Basic chum scoop', reachM: 15, scatterM: 1.2, priceWon: 0, weightG: 0 },
  { id: 'inv_chum_scoop_long', nameKo: '긴 밑밥 주걱 (카본 80cm)', nameEn: 'Long chum scoop (carbon 80cm)', reachM: 25, scatterM: 0.9, priceWon: 28000, weightG: 110 },
  { id: 'inv_chum_scoop_cup', nameKo: '원투 밑밥 컵', nameEn: 'Long-cast chum cup', reachM: 35, scatterM: 1.8, priceWon: 16000, weightG: 160 },
];

/** 주걱 성질 — 모르는 id는 기본 주걱 */
export function chumScoopSpec(id: string | null | undefined): ChumScoopSpec {
  return CHUM_SCOOPS.find((s) => s.id === id) ?? CHUM_SCOOPS[0];
}

/** 가진 주걱 가운데 그 거리에 가장 알맞은 것 — 닿는 것 중 흩어짐이 가장 작은 것, 없으면 가장 멀리 가는 것 */
export function pickChumScoop(ownedIds: readonly string[], wantM: number): ChumScoopSpec {
  const have = CHUM_SCOOPS.filter((s) => s.id === CHUM_SCOOP_BASIC_ID || ownedIds.includes(s.id));
  const reach = have.filter((s) => s.reachM >= wantM);
  if (reach.length) return reach.reduce((a, b) => (b.scatterM < a.scatterM ? b : a));
  return have.reduce((a, b) => (b.reachM > a.reachM ? b : a));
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
// 떨어지는 자리
// ─────────────────────────────────────────────

/** 던진 덩이의 결과 */
export interface ChumThrowLanding {
  /** 떨어진 자리 — 좌우 x(m) · 앞 거리 d(m), 낚시꾼 기준 */
  x: number;
  d: number;
  /** 날아가는 시간(초) */
  flightSec: number;
  /** 가리킨 곳이 주걱 비거리 밖이었나 */
  clamped: boolean;
}

/**
 * 주걱으로 던진 덩이가 떨어지는 자리.
 *  - 가리킨 곳이 비거리 밖이면 같은 방향 비거리 끝으로 줄인다.
 *  - 흩어짐 = 주걱 흩어짐 × (거리 ÷ 비거리) × (1 − 0.6 × 숙련) — 정규 분포(두 균등 난수).
 *  - 바람은 나는 동안 덩이를 민다(낮은 포물선 · 약 45° — 바람 × 나는 시간 × 0.15).
 * @param skill01 「밑밥 감각」 숙련 0~1
 * @param rand 0~1 난수 둘을 내는 함수(시험은 고정값)
 */
export function chumThrowLanding(
  target: { x: number; d: number }, scoop: ChumScoopSpec,
  wind: { x: number; d: number }, skill01: number, rand: () => number,
): ChumThrowLanding {
  let { x, d } = target;
  const dist0 = Math.hypot(x, d);
  const clamped = dist0 > scoop.reachM;
  if (clamped) { x *= scoop.reachM / dist0; d *= scoop.reachM / dist0; }
  const dist = Math.max(0.5, Math.hypot(x, d));
  const sigma = scoop.scatterM * Math.min(1, dist / scoop.reachM) * (1 - 0.6 * Math.max(0, Math.min(1, skill01)));
  // 상자-뮬러 — 정규 분포 두 값
  const u1 = Math.max(1e-6, rand()), u2 = rand();
  const r = Math.sqrt(-2 * Math.log(u1)) * sigma;
  x += r * Math.cos(2 * Math.PI * u2);
  d += r * Math.sin(2 * Math.PI * u2);
  // 45° 포물선의 나는 시간 = √(2·거리 / g)
  const flightSec = Math.sqrt((2 * dist) / 9.81);
  x += wind.x * flightSec * 0.15;
  d += wind.d * flightSec * 0.15;
  return { x, d: Math.max(1, d), flightSec, clamped };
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
    const k = chumAlpha01(p) * (1 - p.z / ZAKO_DEPTH_M);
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
