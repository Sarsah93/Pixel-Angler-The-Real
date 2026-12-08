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
  // 371(5) 찌는 낮게(꼭대기 6 ~ 12m — 옛 100°는 18m로 떠 오래 머물렀다 · 살짝 누르면 3m · 힘껏 41m)
  // 371(4) 놓기 좋은 순간(thetaRelease)은 던지기 물리(`CastFlightSim`)가 가장 멀리 보내는 대 각도 — 대가 줄 힘으로 휘었다 풀리며 끝이 위로 튀어 채비가 30 ~ 40°로 뜬다
  float: { thetaRest: 85, thetaBack: 140, thetaRelease: 78, thetaFollow: 30, swingMs: 320, sideDeg: 14, loft: 1.3, targetHalf: 0.1 },
  surf: { thetaRest: 115, thetaBack: 172, thetaRelease: 105, thetaFollow: 18, swingMs: 260, sideDeg: 8, loft: 0.82, targetHalf: 0.1 },
  lure: { thetaRest: 115, thetaBack: 150, thetaRelease: 105, thetaFollow: 12, swingMs: 170, sideDeg: 34, loft: 0.78, targetHalf: 0.06 },
  egi: { thetaRest: 110, thetaBack: 150, thetaRelease: 100, thetaFollow: 14, swingMs: 190, sideDeg: 22, loft: 0.86, targetHalf: 0.065 },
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
export type CastFlaw = 'none' | 'short' | 'tangle' | 'backlash' | 'bait_off' | 'snag' | 'crackoff';   // 371 crackoff = 힘줄이 약해 봉돌이 끊겨 날아감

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

// ═══════════════════════════════════════════════════════════════════════════
// 371 — 던지기 자세(오버헤드 · 쓰리쿼터) · 젖힘 + 방아쇠
//  사용자 결정(371 인계 §1): 힘은 누른 동안 한 번 차오르고(왕복 없음) 떼면 휘두른다 · 휘두르는 도중 다시 누르는 순간 = 원줄을 놓는 순간
//  (그 대 각도가 날아가는 각도 — 이르면 높고 짧게 · 늦으면 낮게 처박힘). 쓰리쿼터는 이야기 후반에 배우고 고른다 · 득실은 현실대로
//  (조사 — 비거리는 숙련자 기준 더 멀다 · 좌우 오차 · 뒤 · 옆 공간 · 힘줄 하중이 더 크다).
// ═══════════════════════════════════════════════════════════════════════════

/** 던지기 자세 */
export type CastForm = 'overhead' | 'threequarter';

export interface CastFormSpec {
  /** 쥔 손 쪽으로 눕힘(도) — 오버헤드는 거의 곧게 · 쓰리쿼터는 비스듬한 면 */
  sideDeg: number;
  /** 가장 젖힌 대 기울기(도) — 쓰리쿼터는 대 끝이 뒤 땅 가까이(180 넘음) */
  thetaBack: number;
  /** 방아쇠 창 반폭(도) — 371 첫 판(371(2)부터 판정은 `windowMs`) */
  windowDeg: number;
  /** 371(2) 방아쇠 창 반폭(ms) — 놓기 좋은 순간 ± 이 안에서 누르면 정투(사용자 결정 「판정은 시간으로」 — 채찍처럼 빨라져도 누를 수 있게) */
  windowMs: number;
  /** 371(2) 젖힌 자리 → 놓는 자리까지 끌어오는 시간(ms) — 갈수록 빨라진다 */
  driveMs: number;
  /** 숙련 끝의 비거리 배율(쓰리쿼터만 1보다 크다) */
  distMax: number;
  /** 놓는 때가 어긋난 만큼 옆으로 새는 정도 */
  driftK: number;
  /** 뒤 · 옆에 비어 있어야 하는 거리(m) — 사람 · 벽이 있으면 이 자세로 던지지 못한다 */
  spaceM: number;
  /** 힘줄 규칙(봉돌 1온스당 10lb)에 더 얹는 lb */
  leaderExtraLb: number;
}

export const CAST_FORMS: Record<CastForm, CastFormSpec> = {
  overhead: { sideDeg: 6, thetaBack: 165, windowDeg: 12, windowMs: 70, driveMs: 280, distMax: 1, driftK: 0.3, spaceM: 0, leaderExtraLb: 0 },
  threequarter: { sideDeg: 42, thetaBack: 200, windowDeg: 9, windowMs: 55, driveMs: 330, distMax: 1.3, driftK: 1, spaceM: 2.5, leaderExtraLb: 10 },
};

/** 방아쇠를 맞출 수 있게 휘두름을 늘인 시간(ms) — 실제 0.2 ~ 0.3초로는 사람이 누를 수 없다 */
export const CAST_TRIGGER_SWING_MS = 720;
/** 힘이 다 차는 시간(ms) */
export const CAST_FILL_MS = 1100;

/**
 * 371(2) 채찍 휘두름의 시간 곡선(사용자 결정 「멈춤 → 급가속 → 탁 멈춤」).
 *  - 젖힌 끝에서 `CAST_HOLD_MS` 동안 조금 더 젖혀지며(대가 실린다) 멈칫한다.
 *  - `driveMs` 동안 놓는 기울기까지 갈수록 빨라진다(u^2.2 — 놓는 순간이 가장 빠르다).
 *  - 놓은 뒤 `CAST_FOLLOW_MS` 동안 45° 언저리(끝 자리)로 급히 잦아들어 탁 멈춘다.
 */
export const CAST_HOLD_MS = 90;
export const CAST_FOLLOW_MS = 170;
const HOLD_EXTRA_DEG = 5;
/** 371(4) 힘에 따른 끌어오는 시간(ms) — 살짝 젖히면 힘도 살살(힘 1 = `driveMs` · 힘 0 = 3.2배 느리게). 판정 창 · 그림 · 물리가 같은 값 */
export function castDriveMs(driveMs: number, power: number): number { const q = 1 - Math.max(0, Math.min(1, power)); return driveMs * (1 + 2.2 * q * q); }
/** 휘두름 전체 시간(ms) */
export function swingTotalMs(driveMs: number): number { return CAST_HOLD_MS + driveMs + CAST_FOLLOW_MS + CAST_SETTLE_MS; }
/** 371(4) 마무리 뒤 대를 마무리 기울기까지 천천히 내리는 시간(ms) */
export const CAST_SETTLE_MS = 220;
/** 놓기 좋은 순간(ms — 휘두름 시작부터) */
export function swingReleaseAtMs(driveMs: number): number { return CAST_HOLD_MS + driveMs; }
/** 휘두름 ms 뒤 대 기울기(도) */
export function swingThetaAt(spec: CastStyleSpec, fromTheta: number, ms: number, driveMs: number): number {
  const top = fromTheta + HOLD_EXTRA_DEG;
  if (ms <= CAST_HOLD_MS) { const k = Math.max(0, ms) / CAST_HOLD_MS; return fromTheta + HOLD_EXTRA_DEG * (1 - (1 - k) * (1 - k)); }
  const t = ms - CAST_HOLD_MS;
  if (t <= driveMs) { const u = t / driveMs; return top + (spec.thetaRelease - top) * Math.pow(u, 2.2); }
  // 371(4) 마무리 — 놓는 순간의 각속도에서 줄어들기만 한다(옛: 놓은 뒤가 4배 빨라 10 ~ 20ms 늦게 놓으면 비거리가 몇 배로 튀었다).
  //   그 빠르기로 고르게 멈추며(`CAST_FOLLOW_MS` 안 · 마무리 기울기를 넘지 않게) · 남은 만큼은 천천히 내린다(`CAST_SETTLE_MS`)
  const w0 = ((spec.thetaRelease - top) * 2.2) / driveMs, gap = spec.thetaFollow - spec.thetaRelease;
  const T = w0 !== 0 && gap / w0 > 0 ? Math.min(CAST_FOLLOW_MS, (2 * gap) / w0) : CAST_FOLLOW_MS;
  const t2 = t - driveMs;
  if (t2 <= T) return spec.thetaRelease + w0 * (t2 - (t2 * t2) / (2 * T));
  const th1 = spec.thetaRelease + (w0 * T) / 2;
  const v = Math.min(1, (t2 - T) / CAST_SETTLE_MS), e = v * v * (3 - 2 * v);
  return th1 + (spec.thetaFollow - th1) * e;
}

/** 채비 휘두름 + 자세 → 이번에 쓸 휘두름 */
export function castSpecFor(style: CastStyleSpec, form: CastForm): CastStyleSpec {
  const f = CAST_FORMS[form];
  return {
    ...style,
    sideDeg: form === 'threequarter' ? Math.max(style.sideDeg, f.sideDeg) : Math.min(style.sideDeg, f.sideDeg),
    thetaBack: form === 'threequarter' ? Math.max(style.thetaBack, f.thetaBack) : Math.min(style.thetaBack, f.thetaBack),
    swingMs: Math.max(CAST_TRIGGER_SWING_MS, style.swingMs),
  };
}

/** 누른 시간 → 힘(0 ~ 1) — 처음엔 빠르게 · 끝에서 느리게 차오른다(왕복 없음) */
export function chargePowerAt(heldMs: number, fillMs = CAST_FILL_MS): number {
  const k = Math.max(0, Math.min(1, heldMs / fillMs));
  return 1 - (1 - k) * (1 - k);
}

/** 쓰리쿼터 숙련(0 ~ 1) — 던진 횟수로 늘어난다(200번이면 다 익는다) */
export function threeQuarterSkill(throws: number): number { return Math.max(0, Math.min(1, throws / 200)); }

/** 봉돌 무게(g) · 자세 → 힘줄(원줄)이 버텨야 하는 세기(kg) — 「1온스(28.35g)당 10lb」 · 쓰리쿼터는 +10lb */
export function leaderNeedKg(sinkerG: number, form: CastForm): number {
  const lb = (sinkerG / 28.35) * 10 + CAST_FORMS[form].leaderExtraLb;
  return lb * 0.4536;
}

export interface CastTriggerInput {
  spec: CastStyleSpec;
  form: CastForm;
  /** 371(2) 누른 순간 − 놓기 좋은 순간(ms · 음수 = 일찍) — null = 끝까지 누르지 않았다(휘두름 끝에서 놓친다) */
  releaseDtMs: number | null;
  power: number;
  reel: 'spin' | 'bait' | 'drum' | 'drum_l' | 'none';
  naturalBait: boolean;
  windup: number;
  obstacleBehind: boolean;
  /** 쓰리쿼터 숙련(0 ~ 1) */
  skill: number;
  /** 봉돌 무게(g) · 원줄이 버티는 세기(kg · 모르면 null) — 끊김(크랙오프) 판정 */
  sinkerG: number;
  lineKg: number | null;
  rand: () => number;
  /** 371(5) 이번 창 반폭(ms — 던질수록 좁아짐 `castWindowMs`) · 없으면 자세 기본값 */
  windowMs?: number;
}

export interface CastTriggerResult extends CastReleaseResult {
  /** 놓는 때 어긋남(창 반폭 단위 · + = 일찍 · − = 늦게) — 371(2) 시간 창 기준 */
  err: number;
  /** 날아가는 높이 배율(일찍 = 높게 · 늦게 = 낮게) */
  loftMult: number;
  /** 비거리 배율(쓰리쿼터 숙련 — 수평 속도에 곱한다 · `powerMult`와 따로) */
  distMult: number;
}

/**
 * 방아쇠 → 결과. 창 안(|err| ≤ 1)이면 정투(산포 절반) · 벗어나면 높이 · 거리 · 방향이 흐트러진다.
 *  - 늦게 놓음(대가 앞으로 넘어간 뒤): 낮게 깔려 날아가 짧다 · 아주 늦으면 앞 바닥(수면)에 처박힌다(`short`).
 *  - 일찍 놓음: 높게 떠 짧다.
 *  - 쓰리쿼터: 비스듬한 면이라 어긋난 만큼 좌우로도 샌다 · 숙련만큼 멀리 · 힘줄이 약하면 봉돌이 끊겨 날아간다(`crackoff`).
 */
export function evaluateCastTrigger(inp: CastTriggerInput): CastTriggerResult {
  const f = CAST_FORMS[inp.form], r = inp.rand;
  const err = inp.releaseDtMs === null ? -3 : -inp.releaseDtMs / (inp.windowMs ?? f.windowMs);
  const miss = Math.max(0, Math.abs(err) - 1);
  const onTarget = miss === 0;
  const dist = 1 + (f.distMax - 1) * inp.skill * (onTarget ? 1 : Math.max(0, 1 - miss));
  const res: CastTriggerResult = {
    onTarget, miss, over: err < 0, flaw: 'none', driftDeg: 0, err, distMult: dist,
    powerMult: Math.max(0.35, 1 - 0.18 * miss * miss),
    scatterMult: onTarget ? 0.5 : 1 + miss * 0.8,
    loftMult: Math.max(0.45, Math.min(1.8, 1 + 0.22 * err)),
  };
  if (inp.obstacleBehind && inp.windup > 0.35 && r() < 0.35 * inp.windup) { res.flaw = 'snag'; res.powerMult = 0; return res; }
  // 힘줄(원줄) 하중 — 세게 휘두른 무거운 봉돌은 끊겨 날아간다(크랙오프 · 쓰리쿼터가 더 잦다)
  if (inp.lineKg !== null && inp.sinkerG >= 20) {
    const need = leaderNeedKg(inp.sinkerG, inp.form), short = need > 0 ? 1 - inp.lineKg / need : 0;
    if (short > 0 && r() < Math.min(0.6, short * (inp.form === 'threequarter' ? 0.9 : 0.4)) * (0.4 + 0.6 * inp.power)) { res.flaw = 'crackoff'; res.powerMult = 0; return res; }
  }
  if (!onTarget) res.driftDeg = (r() < 0.5 ? -1 : 1) * Math.min(22, miss * 10 * f.driftK + (inp.form === 'threequarter' ? 2 : 0));
  else if (inp.form === 'threequarter' && inp.skill < 1) res.driftDeg = (r() < 0.5 ? -1 : 1) * (1 - inp.skill) * 4 * r();
  if (inp.releaseDtMs === null || err < -2.2) { res.flaw = 'short'; res.powerMult = Math.min(res.powerMult, 0.3); res.loftMult = 0.45; return res; }
  if (inp.reel === 'bait' && inp.power > 0.85 && miss > 0.8 && r() < Math.min(0.4, (miss - 0.8) * 0.8)) { res.flaw = 'backlash'; res.powerMult = 0.22; return res; }
  if (miss > 1.2 && r() < Math.min(0.2, (miss - 1.2) * 0.25)) { res.flaw = 'tangle'; res.powerMult = 0.25; return res; }
  if (inp.naturalBait && inp.power > 0.85 && miss > 0.6 && r() < 0.08) res.flaw = 'bait_off';
  return res;
}

/**
 * 371(5) 황동 창 반폭(ms) — 처음엔 넓고(오버헤드 120 · 쓰리쿼터 105) 던질수록 자세 기본값(70 · 55)까지 좁아진다(200번이면 다 익는다).
 * 좁아진 만큼 창 안 결과는 가장 좋은 순간에 더 가깝다(보정 몫은 같고 어긋남 자체가 작다).
 */
export function castWindowMs(form: CastForm, throws: number): number {
  const f = CAST_FORMS[form], k = Math.max(0, Math.min(1, throws / 200));
  return f.windowMs + 50 * (1 - k);
}
