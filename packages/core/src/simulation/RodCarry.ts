/**
 * @file RodCarry.ts
 * @description 369 대를 들고 뛰다 생기는 초릿대 사고 — 줄 감김 · 무거운 채비 · 부딪힘(순수 판정).
 *
 * 사용자 결정(369 — 「추천대로」):
 *  - 감김: 매단 채비가 크게 흔들릴 때(뛰다 급히 멈추거나 꺾을 때) · 바람이 셀수록 잦다. 훅 키퍼 · 감아올리기면 없다.
 *  - 무거운 채비: 대가 받는 무게를 넘는 봉돌 · 지그가 흔들려 끝 가이드를 때린다. 훅 키퍼면 없고, 감아올리면 반으로 준다
 *    (끝까지 감아 붙인 봉돌은 뛸 때 끝 가이드를 두드린다 — 그래서 실제로도 무거운 채비는 훅 키퍼, 찌 채비는 감아올리기).
 *  - 부딪힘: 채비와 상관없이 대를 들고 **뛸 때만**(걸으면 없다). 훅 키퍼 · 감아올리기로는 못 막는다 — 대가 머리 위로 서 있다.
 *    접은 뽑기식은 초릿대가 둘째 마디 속에 들어가 끝 가이드만 드러난다 → 대개 끝 가이드가 깨진다. 꽂기식은 초릿대가 드러나 있다.
 *  - 흔들림 판정은 그림(화면 평면 진자) 각도가 아니라 **바닥 위 속도 변화**로 한다 — 그림 진자는 위아래로 뛰면 흔들림이 0이고,
 *    361 상한 때문에 대 끝을 넘어 돌지 않는다(369 모의 실험). 방향과 상관없이 같은 판정이다.
 * 확률은 모두 `TUNING.rodCarry`(F8) × 대 품질(`gearQualityMult` — 싼 대 1 · 고급 약 1/3).
 * 순수 TS — 렌더 없음.
 */

import { TUNING } from '../config/tuning.js';
import type { CarryImpact, RigStow, RodLoadState } from '../types/RodItem.js';

/** [H]를 누를 때마다 — 매달기 → 훅 키퍼(바늘이 있을 때만) → 감아올리기 → 매달기 */
export function nextRigStow(cur: RigStow, canKeeper: boolean): RigStow {
  if (cur === 'hang') return canKeeper ? 'keeper' : 'reeled';
  if (cur === 'keeper') return 'reeled';
  return 'hang';
}

/**
 * 이번 프레임 속도 변화가 「흔들림 한 번」인가 — 바닥 위 속도(px/s) 앞 · 뒤를 견준다(방향 무관).
 * 앞 속도가 뛰는 빠르기(`wasFast`)였고, 변화가 걷기 속도 × `joltMinRel` 이상일 때 — 달리다 멈춤 · 꺾음 · 뒤돌기.
 */
export function isCarryJolt(
  prev: { x: number; y: number }, cur: { x: number; y: number }, walkSpeed: number, wasFast: boolean,
): boolean {
  if (!wasFast || !(walkSpeed > 0)) return false;
  return Math.hypot(cur.x - prev.x, cur.y - prev.y) / walkSpeed >= TUNING.rodCarry.joltMinRel;
}

/** 흔들림 한 번에 줄이 대 끝에 감길 확률 — 매단 채일 때만 · 바람이 셀수록 */
export function carryTangleChance(stow: RigStow, windMs: number, qualityMult = 1): number {
  if (stow !== 'hang') return 0;
  const R = TUNING.rodCarry;
  return Math.min(0.5, R.tangleBase * (1 + Math.max(0, windMs) / Math.max(1, R.tangleWindRefMs)) * qualityMult);
}

/** 흔들림 한 번에 무거운 채비가 끝 가이드를 때려 깰 확률 — 대가 받는 무게를 넘을 때만 */
export function carryHeavyHitChance(stow: RigStow, load: RodLoadState, qualityMult = 1): number {
  if (stow === 'keeper' || (load !== 'over' && load !== 'danger')) return 0;
  const R = TUNING.rodCarry;
  return Math.min(0.5, R.heavyHitBase * (load === 'danger' ? 2 : 1) * (stow === 'reeled' ? R.reeledHeavyMult : 1) * qualityMult);
}

/** 뛰다 대 끝이 닿을 확률(채비와 상관없음 — 부른 쪽이 「뛰는 중」을 확인한다) */
export function carryImpactChance(kind: CarryImpact, qualityMult = 1): number {
  const R = TUNING.rodCarry;
  const base = kind === 'wall' ? R.wallHit : kind === 'branch' ? R.branchHit : R.doorHit;
  return Math.min(0.5, base * qualityMult);
}

/** 부딪힌 대 끝이 어떻게 상했나 — 뽑기식은 대개 끝 가이드, 꽂기식은 반반 */
export function carryImpactFault(telescopic: boolean, rnd: number): 'rod_guide' | 'rod_tip' {
  const R = TUNING.rodCarry;
  return rnd < (telescopic ? R.tipShareTelescopic : R.tipSharePlugIn) ? 'rod_tip' : 'rod_guide';
}

/** 감긴 줄을 풀지 않고 던질 때 초릿대가 부러질 확률 */
export function wrappedCastSnapChance(qualityMult = 1): number {
  return Math.min(0.9, TUNING.rodCarry.wrappedCastSnap * Math.max(0.5, qualityMult));
}

/**
 * 진자에 거는 바람 가속(칸/s²) — 바람이 **불어 가는** 쪽. 화면 x = 동쪽 · 바닥 깊이 d = 남쪽.
 * 세기는 풍속²에 비례(공기 저항) · 돌풍은 느린 사인 두 개를 겹친다.
 */
export function carryWindAccel(windMs: number, windFromDeg: number, tSec: number): { x: number; d: number } {
  const R = TUNING.rodCarry;
  const w = Math.max(0, windMs);
  if (w <= 0) return { x: 0, d: 0 };
  const to = ((windFromDeg + 180) * Math.PI) / 180;   // 북 0 · 동 90 (시계 방향)
  const gust = 1 + R.windGust * (0.6 * Math.sin(tSec * 1.7) + 0.4 * Math.sin(tSec * 4.3 + 1.1));
  const a = R.windAccelPerMs2 * w * w * gust;
  return { x: Math.sin(to) * a, d: -Math.cos(to) * a };
}
