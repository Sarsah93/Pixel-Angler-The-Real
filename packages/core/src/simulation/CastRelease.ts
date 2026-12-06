/**
 * @file CastRelease.ts
 * @description 362 던지기 — 채비마다 다른 휘두름 · 「놓는 때」 표적 · 놓친 만큼의 실수(옆으로 샘 · 짧게 떨어짐 · 줄 엉킴 · 백래시 · 미끼 떨어짐 · 뒤에 걸림).
 *
 * 사용자 결정(362):
 *  - 표적은 대 끝이 그리는 호 위 — 힘이 그 칸에 있을 때 놓으면 정투(산포 절반) · 벗어날수록 샌다.
 *  - 실수는 「적당한 정도」 — 옆으로 샘 · 짧게 떨어짐 · 줄 엉킴 · 베이트릴 백래시를 주로, 미끼 떨어짐 · 뒤 장애물 걸림은 드물게.
 *  - 채비마다 휘두름이 다르다 — 원투 = 크게 넘겨 낮고 길게 · 찌 = 부드럽게 높이 · 루어 = 짧고 빠르게(옆으로 비스듬히) · 에기 = 빠르게.
 *
 * 순수 TS — 렌더링 · 브라우저 API 없음. 무작위는 호출자가 넘긴다(시험에서 고정).
 */

/** 휘두름 종류 — 채비대로 */
export type CastStyle = 'float' | 'surf' | 'lure' | 'egi';

/** 휘두름 하나의 생김새 — 대 기울기(도 · 앞 수평 0 · 위 90 · 뒤 180) · 시간 · 비행 */
export interface CastStyleSpec {
  /** 힘 0일 때 대 기울기(대를 세운 자리) */
  thetaRest: number;
  /** 힘 1일 때 대 기울기(가장 젖힌 자리) */
  thetaBack: number;
  /** 놓는 자리(채비가 대 끝을 떠나는 기울기) */
  thetaRelease: number;
  /** 휘두름이 끝나는 자리(대를 앞으로 뻗은 기울기) */
  thetaFollow: number;
  /** 휘두름 시간(ms) — 젖힌 자리 → 끝 자리 */
  swingMs: number;
  /** 쥔 손 쪽으로 눕힘(도) — 0 = 머리 위로 곧게 · 클수록 옆으로 비스듬히 */
  sideDeg: number;
  /** 비행 높이 배율(`CastLaunchParams.loft`) */
  loft: number;
  /** 표적 반폭(힘 0~1) — 넓을수록 쉽다 */
  targetHalf: number;
}

/** 채비별 휘두름 — 원투는 크게 넘기고 루어 · 에기는 짧고 빠르다 */
export const CAST_STYLES: Record<CastStyle, CastStyleSpec> = {
  float: { thetaRest: 80, thetaBack: 140, thetaRelease: 72, thetaFollow: 30, swingMs: 320, sideDeg: 14, loft: 1.3, targetHalf: 0.1 },
  surf: { thetaRest: 85, thetaBack: 172, thetaRelease: 66, thetaFollow: 18, swingMs: 260, sideDeg: 8, loft: 0.82, targetHalf: 0.1 },
  lure: { thetaRest: 70, thetaBack: 128, thetaRelease: 44, thetaFollow: 12, swingMs: 170, sideDeg: 34, loft: 0.78, targetHalf: 0.06 },
  egi: { thetaRest: 75, thetaBack: 150, thetaRelease: 52, thetaFollow: 14, swingMs: 190, sideDeg: 22, loft: 0.86, targetHalf: 0.065 },
};

/** 젖힘(누른 채 뒤로 끌기)이 더 싣는 기울기(도) · 수평 속도 배율 */
export const CAST_WINDUP_DEG = 18;
export const CAST_WINDUP_SPEED = 0.12;

/** 힘 → 대 기울기(젖힘 더함) */
export function castTheta(spec: CastStyleSpec, power: number, windup = 0): number {
  const p = Math.max(0, Math.min(1, power));
  return spec.thetaRest + (spec.thetaBack - spec.thetaRest) * p + CAST_WINDUP_DEG * Math.max(0, Math.min(1, windup));
}

/** 휘두름 진행(0~1) → 대 기울기 — 처음엔 천천히 · 가운데 빠르게 · 끝에서 멎는다(대가 휘며 튕겨 나가는 느낌) */
export function swingTheta(spec: CastStyleSpec, fromTheta: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  return fromTheta + (spec.thetaFollow - fromTheta) * e;
}

/** 휘두름 진행 중 채비를 놓는 순간(0~1) — 대가 놓는 자리를 지날 때 */
export function swingReleaseT(spec: CastStyleSpec, fromTheta: number): number {
  let lo = 0, hi = 1;
  if (fromTheta <= spec.thetaRelease) return 0;
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (swingTheta(spec, fromTheta, m) > spec.thetaRelease) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

/** 던진 결과의 실수 */
export type CastFlaw = 'none' | 'short' | 'tangle' | 'backlash' | 'bait_off' | 'snag';

export interface CastReleaseInput {
  /** 놓은 순간의 힘(0~1) */
  power: number;
  /** 표적 가운데(0~1) — 조준한 곳까지 닿는 힘. 닿지 못하면 null(가장 센 쪽이 표적) */
  target: number | null;
  /** 표적 반폭 */
  half: number;
  /** 릴 생김새 — 베이트릴만 백래시가 난다 */
  reel: 'spin' | 'bait' | 'drum' | 'drum_l' | 'none';
  /** 미끼(생미끼 · 크릴 등)를 꿴 채비인가 — 세게 휘두르면 떨어질 수 있다 */
  naturalBait: boolean;
  /** 젖힘(0~1) */
  windup: number;
  /** 뒤(대 길이 안)에 건물 · 벽이 있나 — 크게 젖히면 걸린다 */
  obstacleBehind: boolean;
  /** 0~1 무작위 */
  rand: () => number;
}

export interface CastReleaseResult {
  /** 표적 안에서 놓았나 */
  onTarget: boolean;
  /** 표적에서 벗어난 만큼(힘 단위 · 0 = 표적 안) */
  miss: number;
  /** 늦게(세게) 놓았나 · 일찍(약하게) 놓았나 */
  over: boolean;
  /** 실수 — 'none'이면 그냥 날아간다(옆으로 샘 · 산포는 아래 값) */
  flaw: CastFlaw;
  /** 옆으로 샌 각도(도 · 부호 = 쪽) */
  driftDeg: number;
  /** 힘 배율(짧게 떨어짐 · 엉킴) */
  powerMult: number;
  /** 착수 산포 배율(정투 = 0.5) */
  scatterMult: number;
}

/**
 * 놓은 순간 → 결과. 「적당한 정도」(사용자 결정) — 표적 안이면 실수가 없고, 조금 벗어나면 옆으로 조금 샐 뿐이다.
 * 크게 벗어날 때만 짧게 떨어지거나 줄이 엉킨다. 미끼 떨어짐 · 뒤에 걸림은 드물다.
 */
export function evaluateCastRelease(inp: CastReleaseInput): CastReleaseResult {
  const t = inp.target ?? 1;
  const d = inp.power - t;
  const miss = Math.max(0, Math.abs(d) - inp.half);
  const over = d > 0;
  const r = inp.rand;
  const res: CastReleaseResult = { onTarget: miss === 0, miss, over, flaw: 'none', driftDeg: 0, powerMult: 1, scatterMult: miss === 0 ? 0.5 : 1 + miss * 1.5 };
  // 뒤에 걸림 — 크게 젖혔을 때만(표적과 상관없이)
  if (inp.obstacleBehind && inp.windup > 0.35 && r() < 0.35 * inp.windup) { res.flaw = 'snag'; res.powerMult = 0; return res; }
  if (miss > 0) res.driftDeg = (r() < 0.5 ? -1 : 1) * Math.min(18, miss * 45);
  // 세게 놓음 — 베이트릴 백래시 · 줄 엉킴 · 미끼 떨어짐
  if (over && inp.reel === 'bait' && miss > 0.12 && r() < Math.min(0.45, (miss - 0.12) * 2.2)) { res.flaw = 'backlash'; res.powerMult = 0.22; return res; }
  if (miss > 0.18 && r() < Math.min(0.2, (miss - 0.18) * 1.0)) { res.flaw = 'tangle'; res.powerMult = 0.25; return res; }
  if (inp.naturalBait && inp.power > 0.85 && miss > 0.08 && r() < 0.08) { res.flaw = 'bait_off'; return res; }
  // 약하게 놓음 — 짧게 떨어짐
  if (!over && miss > 0.15 && r() < Math.min(0.5, (miss - 0.15) * 2.5)) { res.flaw = 'short'; res.powerMult = 0.55; }
  return res;
}

/** 휘두름 종류 고르기 — 루어 채비 · 에기 · 봉돌만 단 바닥 채비(원투) · 그 밖(찌) */
export function castStyleOf(o: { lure: boolean; egi: boolean; hasFloat: boolean; heavySinker: boolean }): CastStyle {
  if (o.egi) return 'egi';
  if (o.lure) return 'lure';
  if (!o.hasFloat && o.heavySinker) return 'surf';
  return 'float';
}
