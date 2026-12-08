/**
 * @file RodFit.ts
 * @description 낚싯대 · 릴 제원 → 게임 판정 (209차).
 *
 *  - 비거리 배율 = 용도 기본 × 길이 보정 × **채비 무게 적합** × 릴(롱캐스트 스풀 · 베이트 엄지 제어).
 *    대가 받는 무게보다 가벼우면 대가 휘지 않아 덜 나가고(under), 무거우면 대가 못 버텨 덜 나간다(over).
 *  - 적합 상한의 `dangerRatio`배를 넘는 채비를 세게(파워 ≥ `tipSnapPowerMin`) 던지면 **초릿대가 부러질 수 있다**
 *    (수리 가능한 `rod_tip` — 아버지 대를 영영 잃게 하지는 않는다).
 *  - 하중 = 대의 `powerKg`(구: 가격 공식). 줄이 대보다 훨씬 강하면 파이팅 중 대가 먼저 부러진다(136차 판정 재사용).
 *  - 릴 종류(스피닝/베이트)가 대와 다르면 캐스팅할 수 없다.
 *  - 거치해 둔 대의 자동 걸림(지켜보지 않는 입질에 고기가 스스로 걸리는 확률) — 원투대 + 무거운 봉돌이 높다.
 * 순수 TS — 렌더 없음.
 */

import { TUNING } from '../config/tuning.js';
import type { ReelItemSpec, RodItemSpec, RodLoadState, RodUse } from '../types/RodItem.js';

/** 용도 이름 — UI 표기 */
export const ROD_USE_LABEL: Record<RodUse, { ko: string; en: string }> = {
  float_iso: { ko: '갯바위 · 방파제 찌낚시', en: 'Float fishing (rocks · breakwater)' },
  surf: { ko: '원투', en: 'Surf casting' },
  shore_jigging: { ko: '쇼어지깅', en: 'Shore jigging' },
  shore_light: { ko: '라이트게임', en: 'Light game' },
  eging: { ko: '에깅', en: 'Eging' },
  boat_bait: { ko: '선상 타이라바 · 슬로우지깅', en: 'Boat tai-rubber · slow jigging' },
  hole: { ko: '구멍치기', en: 'Hole fishing' },
  budget: { ko: '다용도(입문)', en: 'All-round (entry)' },
  ishidai: { ko: '돌돔 원투(석조)', en: 'Knifejaw bottom casting' },
  offshore_jig: { ko: '지깅(방어 · 부시리 · 잿방어)', en: 'Offshore jigging' },
  offshore_cast: { ko: '캐스팅 · 포핑(부시리 · 참다랑어)', en: 'Offshore casting · popping' },
  big_game: { ko: '스탠드업 · 트롤링(참다랑어 · 새치)', en: 'Stand-up · trolling' },
};

/**
 * 용도별 비거리 기본 배율 · 그 용도의 표준 길이(m).
 * 원투 · 쇼어지깅은 멀리 던지려고 만든 대, 선상 베이트 · 구멍치기는 던지려고 만든 대가 아니다.
 */
export const ROD_USE_CAST: Record<RodUse, { base: number; typLenM: number }> = {
  float_iso: { base: 0.95, typLenM: 5.3 },
  surf: { base: 1.2, typLenM: 4.05 },
  shore_jigging: { base: 1.15, typLenM: 2.9 },
  shore_light: { base: 0.85, typLenM: 2.3 },
  eging: { base: 1.0, typLenM: 2.5 },
  boat_bait: { base: 0.7, typLenM: 2.0 },
  hole: { base: 0.7, typLenM: 2.1 },
  budget: { base: 0.85, typLenM: 2.4 },
  // 324차 — 돌돔대는 무거운 봉돌을 가까이 던지고, 지깅대 · 스탠드업대는 던지려고 만든 대가 아니다
  ishidai: { base: 0.9, typLenM: 5.25 },
  offshore_jig: { base: 0.6, typLenM: 1.9 },
  offshore_cast: { base: 1.1, typLenM: 2.5 },
  big_game: { base: 0.5, typLenM: 1.7 },
};

/** 원줄 호수 PE → 나일론 환산(같은 인장 강도) — PE 1호 ≈ 나일론 4호 */
export const PE_TO_NYLON_NO = 4;

/** 채비 무게가 대의 적합 범위 어디에 있나 */
export function rodLoadState(spec: RodItemSpec, rigG: number): RodLoadState {
  const [lo, hi] = spec.loadG;
  if (rigG > hi * TUNING.rodSpec.dangerRatio) return 'danger';
  if (rigG > hi) return 'over';
  if (rigG < lo) return 'under';
  return 'ok';
}

/** 채비 무게 적합 배율(0.55~1) */
export function rodLoadCastK(spec: RodItemSpec, rigG: number): number {
  const [lo, hi] = spec.loadG;
  const R = TUNING.rodSpec;
  if (rigG < lo) return R.underLoadFloor + (1 - R.underLoadFloor) * Math.max(0, rigG) / lo;
  if (rigG > hi) return Math.max(R.overLoadFloor, 1 - R.overLoadSlope * (rigG - hi) / hi);
  return 1;
}

/** 비거리 배율 = 용도 기본 × 길이 보정 × 무게 적합 × 릴 */
export function rodCastDistanceMult(spec: RodItemSpec, rigG: number, reel?: ReelItemSpec): number {
  const u = ROD_USE_CAST[spec.use];
  const lenK = Math.max(0.9, Math.min(1.1, 1 + TUNING.rodSpec.lengthCastK * (spec.lengthM - u.typLenM)));
  const reelK = reel?.castMult ?? 1;
  return Math.max(0.4, Math.min(1.45, u.base * lenK * rodLoadCastK(spec, rigG) * reelK));
}

/**
 * 과부하 캐스팅에 초릿대가 부러질 확률 — 적합 상한 × `dangerRatio`를 넘는 채비를 파워 `tipSnapPowerMin` 이상으로 던질 때만.
 * (상한 대비 배수 − dangerRatio) × `tipSnapScale`, `tipSnapMax`에서 막는다.
 */
export function rodTipSnapChance(spec: RodItemSpec, rigG: number, power: number): number {
  const R = TUNING.rodSpec;
  if (power < R.tipSnapPowerMin) return 0;
  const ratio = rigG / spec.loadG[1];
  if (ratio <= R.dangerRatio) return 0;
  return Math.min(R.tipSnapMax, (ratio - R.dangerRatio) * R.tipSnapScale);
}

/** 원줄이 대에 맞나 — 나일론 환산 호수로 적합 범위와 비교 */
export function rodLineFit(spec: RodItemSpec, lineNo: number, isPe: boolean): 'thin' | 'ok' | 'thick' {
  const toNylon = (n: number, pe: boolean): number => (pe ? n * PE_TO_NYLON_NO : n);
  const n = toNylon(lineNo, isPe);
  const lo = toNylon(spec.lineNo[0], spec.lineBasis === 'pe');
  const hi = toNylon(spec.lineNo[1], spec.lineBasis === 'pe');
  if (n < lo * 0.75) return 'thin';
  if (n > hi * 1.35) return 'thick';
  return 'ok';
}

/** 릴이 대에 달리나(스피닝대에 베이트릴 · 그 반대는 안 된다) */
export function reelFitsRod(spec: RodItemSpec, reel: ReelItemSpec | undefined): boolean {
  return !reel || reel.kind === spec.reel;
}

// ═══════════════════════════════════════════════════════════════
// 324차 — 줄 · 릴 · 대 궁합(큰 고기용 장비가 생기면서 「아무 줄이나 아무 릴에」가 통하지 않는다)
// ═══════════════════════════════════════════════════════════════

/** 릴에 감겨 있어야 하는 줄의 최소 길이(m) — 이보다 적게 감기는 굵은 줄은 그 릴에 못 쓴다 */
export const REEL_MIN_LINE_M = 100;

/**
 * 이 릴에 이 호수의 줄이 몇 m 감기나.
 * 릴의 권사량(`lineCapM`)은 3호 기준이고, 줄의 단면적은 호수에 비례한다(나일론 · 합사 모두 같은 호수면 굵기가 거의 같다).
 */
export function reelLineCapacityM(reel: ReelItemSpec, lineNo: number): number {
  return Math.round(reel.lineCapM * 3 / Math.max(0.1, lineNo));
}

/** 이 릴이 이 줄을 최소 길이만큼 감을 수 있나 */
export function reelHoldsLine(reel: ReelItemSpec | undefined, lineNo: number): boolean {
  return !reel || reelLineCapacityM(reel, lineNo) >= REEL_MIN_LINE_M;
}

/**
 * 대가 이 채비의 드랙을 버티나 — 실제로 대에 걸리는 힘은 줄 강도와 릴 드랙 중 약한 쪽이다.
 *  ok = 대가 받아 준다 · strained = 대 하중의 1.5배를 넘는다(파이팅 중 대가 먼저 부러질 수 있다 — 136차 판정과 같은 기준)
 */
export function rodDragFit(spec: RodItemSpec, lineCapKg: number, reel: ReelItemSpec | undefined): 'ok' | 'strained' {
  const pull = Math.min(lineCapKg, reel?.maxDragKg ?? Infinity);
  return pull > spec.powerKg * 1.5 ? 'strained' : 'ok';
}

/** 구멍치기에 쓸 만한 길이인가(테트라포드 틈에서 휘두를 수 있나) */
export function rodFitsHole(spec: RodItemSpec): boolean {
  return spec.lengthM <= TUNING.rodSpec.holeMaxLenM;
}

/**
 * 거치해 둔 대 — 지켜보지 않은 입질에 고기가 스스로 걸릴 확률.
 * 원투대는 뻣뻣한 초릿대와 무거운 봉돌이 바늘을 박아 준다(볼트 리그). 봉돌이 가벼우면 덜 박힌다.
 */
export function rodSelfHookChance(spec: RodItemSpec | undefined, sinkerG: number): number {
  const H = TUNING.rodHolder;
  const base = spec?.use === 'surf' ? H.selfHookSurf : H.selfHookOther;
  return Math.max(0, Math.min(0.9, base * Math.max(0.5, Math.min(1.2, sinkerG / 60))));
}

// ═══════════════════════════════════════════════════════════════
// 210차 — 릴 드랙 · 기어비 → 파이팅
// ═══════════════════════════════════════════════════════════════

/**
 * 스풀 지름(cm) 근사 — 스피닝은 번수가 두 배가 될 때마다 0.8cm 굵어진다(1000번 3.9cm · 4000번 5.5cm).
 * 베이트는 스풀이 작다(150 · 200번 3.4cm 남짓). 원투 전용 롱캐스트 스풀(비거리 배율 ≥ 1.05)은 지름이 1.6cm 더 크다.
 */
export function reelSpoolDiamCm(reel: ReelItemSpec): number {
  // 324차 — 지깅 · 돌돔 · 레버 드랙 양축릴(size 350 이상)은 스풀이 훨씬 크다(지깅 2000번급 5cm · 50W 7.6cm · 80W 8.8cm)
  if (reel.kind === 'bait' && reel.size >= 350) return 4.9 + 1.9 * Math.log2(reel.size / 350);
  if (reel.kind === 'bait') return 3.0 + 0.4 * Math.log2(Math.max(50, reel.size) / 100);
  const longCast = reel.castMult >= 1.05 ? 1.6 : 0;
  return 3.9 + 0.8 * Math.log2(Math.max(500, reel.size) / 1000) + longCast;
}

/** 핸들 한 바퀴에 감기는 줄 길이(cm) = 기어비 × 스풀 둘레 */
export function reelCmPerTurn(reel: ReelItemSpec): number {
  return reel.gearRatio * Math.PI * reelSpoolDiamCm(reel);
}

/** 기어 배율 — 기준 릴(2500번 5.1:1) 대비 한 바퀴 회수 길이. 릴이 없으면 1 */
export function reelGearK(reel: ReelItemSpec | undefined): number {
  if (!reel) return 1;
  return reelCmPerTurn(reel) / TUNING.reelFight.refCmPerTurn;
}

/**
 * 감기 부하 배율 — 무거운 고기를 감을 때 얼마나 힘든가.
 * 한 바퀴에 많이 감을수록(하이기어 · 큰 스풀) 손에 걸리는 힘이 크고, 큰 릴은 몸체가 튼튼해 덜 힘들다.
 * 베이트릴은 직결 구동이라 같은 조건에서 덜 힘들다.
 */
export function reelWindLoad(reel: ReelItemSpec | undefined): number {
  if (!reel) return 1;
  const F = TUNING.reelFight;
  const sizeEq = reel.kind === 'bait' ? reel.size * 20 : reel.size;   // 베이트 150 ≈ 스피닝 3000
  const sizeK = Math.pow(2500 / Math.max(500, sizeEq), F.sizePowerExp);
  return reelGearK(reel) * sizeK * (reel.kind === 'bait' ? F.baitWindMult : 1);
}

/**
 * 파이팅 회수 속도(m/s) — 기준 속도 × 기어 배율 ÷ (1 + 체중 × 무게 감쇠 × 감기 부하).
 * 가벼운 고기는 하이기어가 빨리 감고, 무거운 고기는 감기 부하가 이득을 깎아 기어비 차이가 줄어든다.
 */
export function reelRetrieveMps(baseMps: number, minMps: number, fishKg: number, weightK: number, reel: ReelItemSpec | undefined): number {
  const g = reelGearK(reel);
  return Math.max(minMps * Math.min(1, g) * reelFloorK(reel), baseMps * g / (1 + fishKg * weightK * reelWindLoad(reel)));
}

/**
 * 324차 — 회수 속도 바닥값의 릴 크기 배수. 무거운 고기는 어느 릴이든 바닥값으로 감긴다(25kg부터 전부 바닥) —
 * 큰 릴(스풀 · 몸체 · 핸들이 크다)은 그 바닥이 높다: √(번수 ÷ 4000). 4000번까지는 1(옛 값 그대로).
 * 양축릴은 번수 × 20으로 환산한다(지깅 2000번급 = 8000 · 50W = 20000 · 80W = 30000).
 */
export function reelFloorK(reel: ReelItemSpec | undefined): number {
  if (!reel) return 1;
  const sizeEq = reel.kind === 'bait' ? reel.size * 20 : reel.size;
  return Math.sqrt(Math.max(1, sizeEq / TUNING.reelFight.bigReelFloorRef));
}

/**
 * 유효 드랙(kg) — 줄 강도 × 드랙 상한과 릴 최대 드랙 중 **약한 쪽**.
 * 릴 드랙이 약하면 줄이 터지기 전에 릴이 먼저 미끄러진다(줄은 지키지만 고기가 줄을 끌고 나간다).
 */
export function effectiveDragKg(lineCapKg: number, lineFrac: number, reel: ReelItemSpec | undefined): number {
  const byLine = lineCapKg * lineFrac;
  return reel ? Math.min(byLine, reel.maxDragKg) : byLine;
}

// ── 371(6) 드랙 조절 — 릴 노브 칸(마우스 휠) ──
/** 드랙 노브 칸 수(1 ~ 12 — 0은 없다 · 아주 풀어도 조금은 잡는다) */
export const DRAG_NOTCHES = 12;
/** 처음 쓰는 릴 · 옛 세이브의 기본 드랙 — 줄 세기의 이 몫(권하는 범위 1/4 ~ 1/3의 가운데 · 사용자 결정) */
export const DRAG_DEFAULT_LINE_FRAC = 0.3;
/** 권하는 드랙 범위(줄 세기의 몫) — 게이지의 황동 눈금 */
export const DRAG_ADVISED_LINE_FRAC: readonly [number, number] = [0.25, 1 / 3];

/**
 * 노브 칸 → 드랙(kg). 칸은 릴 최대 드랙을 **제곱 눈금**으로 나눈다 — 실제 드랙 와셔처럼 풀린 쪽은 촘촘하고 조인 쪽은 성글다.
 * (가는 줄에 큰 릴을 물려도 아랫칸으로 줄 세기의 1/4 언저리를 맞출 수 있다 — 25kg 릴 1칸 0.17kg · 3칸 1.6kg)
 */
export function dragKgAtNotch(reelMaxKg: number, notch: number): number {
  const n = Math.max(1, Math.min(DRAG_NOTCHES, Math.round(notch)));
  return Math.max(0, reelMaxKg) * (n / DRAG_NOTCHES) ** 2;
}

/** 줄 세기의 몫 → 가장 가까운 칸(1 ~ 12) — 기본 칸 · 황동 눈금 자리 */
export function dragNotchForLineFrac(reelMaxKg: number, lineCapKg: number, lineFrac: number): number {
  if (!(reelMaxKg > 0)) return DRAG_NOTCHES;
  const k = Math.sqrt(Math.max(0, (lineCapKg * lineFrac) / reelMaxKg));
  return Math.max(1, Math.min(DRAG_NOTCHES, Math.round(k * DRAG_NOTCHES)));
}

/** 처음 쓰는 릴의 칸 — 줄 세기의 30%에 가장 가까운 칸 */
export function defaultDragNotch(reelMaxKg: number, lineCapKg: number): number {
  return dragNotchForLineFrac(reelMaxKg, lineCapKg, DRAG_DEFAULT_LINE_FRAC);
}

/**
 * 371(6) 지금 드랙이 줄 세기에 견줘 어디인가 — 「느슨함」(1/4 아래) · 「알맞음」 · 「셈」(1/3 위) · 「줄보다 셈」(줄이 먼저 터진다).
 * 화면은 글이 아니라 게이지 색 · 눈금으로 보인다.
 */
export type DragBand = 'loose' | 'advised' | 'firm' | 'over';
export function dragBandOf(dragKg: number, lineCapKg: number): DragBand {
  if (!(lineCapKg > 0)) return 'advised';
  const f = dragKg / lineCapKg;
  if (f >= 1) return 'over';
  if (f > DRAG_ADVISED_LINE_FRAC[1] + 0.02) return 'firm';
  if (f < DRAG_ADVISED_LINE_FRAC[0] - 0.02) return 'loose';
  return 'advised';
}

/**
 * 371(6) 드랙이 너무 풀리면 챔질이 덜 박힌다 — 줄 세기의 몫이 0.15 아래면 줄어든다(0.05면 반 · 그 아래 0.4배까지).
 * 실제로 드랙이 헐거우면 챔질하는 순간 스풀이 돌아 바늘 끝까지 힘이 가지 않는다.
 */
export function hooksetDragMult(dragKg: number, lineCapKg: number): number {
  if (!(lineCapKg > 0)) return 1;
  const f = dragKg / lineCapKg;
  if (f >= 0.15) return 1;
  return Math.max(0.4, 0.4 + 0.6 * (f / 0.15));
}

/** 릴 드랙이 줄보다 먼저 미끄러지나(드랙이 줄을 지키는 채비인가) */
export function reelDragBinds(lineCapKg: number, lineFrac: number, reel: ReelItemSpec | undefined): boolean {
  return !!reel && reel.maxDragKg < lineCapKg * lineFrac;
}
