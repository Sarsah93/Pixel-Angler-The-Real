/**
 * @file FoodBuffs.ts
 * @description 404차 — 음식 효과가 몸에 듣는 규칙(사용자 결정 넷 · 확장 스펙 §0.5 Stage 9).
 *
 * - 피로 계열(맑은 속 · 개운함 · 원기회복 …)은 「덜 쌓임」 하나 — 움직이고 일할 때 쌓이는 피로를 줄인다. 앉아 쉬는 회복은 그대로다.
 * - 활력 = 달리기 · 자전거 피로 · 포만감 = 허기 줄어드는 속도 · 뜨끈한 속 = 오한 막음 + 추위 허기 없앰 · 섬의 밥상 = 입질.
 * - 종류마다 하나 — 같은 종류를 또 먹으면 더 센 크기 · 더 긴 시간이 남는다(곱해 쌓여 0으로 가지 않는다). 다른 종류는 함께 듣는다.
 * - 시간은 활동 시간으로 준다(호출 측이 활동 시간만 넘긴다).
 *
 * 순수 TS — 브라우저 API 없음.
 */

import type { FoodBuff, FoodBuffMods, FoodEffectDef, FoodEffectKind } from '../types/Cooking.js';

/** 한 효과의 크기 상한(배율이 0이나 음수로 가지 않게) */
const MAG_CAP = 0.6;

/** 효과 하나를 건다 — 같은 종류는 더 센 크기 · 더 긴 시간 · 센 쪽 이름. 새 배열을 돌려준다 */
export function addFoodBuff(list: readonly FoodBuff[], eff: FoodEffectDef): FoodBuff[] {
  const ms = Math.max(0, Math.round(eff.durationMin * 60_000));
  if (!(ms > 0)) return [...list];
  const mag = Math.max(0, Math.min(MAG_CAP, eff.magnitude));
  const cur = list.find((b) => b.kind === eff.kind);
  if (!cur) return [...list, { kind: eff.kind, id: eff.id, nameKo: eff.nameKo, nameEn: eff.nameEn, magnitude: mag, leftMs: ms, totalMs: ms }];
  const newer = mag >= cur.magnitude;
  const merged: FoodBuff = {
    kind: cur.kind,
    id: newer ? eff.id : cur.id, nameKo: newer ? eff.nameKo : cur.nameKo, nameEn: newer ? eff.nameEn : cur.nameEn,
    magnitude: Math.max(cur.magnitude, mag),
    leftMs: Math.max(cur.leftMs, ms),
    totalMs: ms > cur.leftMs ? ms : cur.totalMs,
  };
  return list.map((b) => (b === cur ? merged : b));
}

/** 활동 시간만큼 줄이고 다 된 것은 뺀다. 새 배열을 돌려준다 */
export function tickFoodBuffs(list: readonly FoodBuff[], dtMs: number): FoodBuff[] {
  if (!(dtMs > 0)) return [...list];
  return list.map((b) => ({ ...b, leftMs: b.leftMs - dtMs })).filter((b) => b.leftMs > 0);
}

/** 그 종류의 지금 크기(없으면 0) */
export function foodBuffMagnitude(list: readonly FoodBuff[], kind: FoodEffectKind): number {
  return list.find((b) => b.kind === kind && b.leftMs > 0)?.magnitude ?? 0;
}

/** 걸린 효과들이 몸에 주는 배율 */
export function foodBuffMods(list: readonly FoodBuff[]): FoodBuffMods {
  const m = (k: FoodEffectKind): number => foodBuffMagnitude(list, k);
  return {
    hungerDrainMult: 1 - m('satiety'),
    fatigueGainMult: 1 - m('fatigue_recovery'),
    moveFatigueMult: 1 - m('movement_endurance'),
    biteMult: 1 + m('fishing_focus'),
    coldShield: list.some((b) => b.kind === 'cold_resistance' && b.leftMs > 0),
  };
}

/** 세이브에서 읽은 값 다듬기(모르는 모양은 버린다) */
export function sanitizeFoodBuffs(raw: unknown): FoodBuff[] {
  if (!Array.isArray(raw)) return [];
  const out: FoodBuff[] = [];
  for (const r of raw as Partial<FoodBuff>[]) {
    if (!r || typeof r.kind !== 'string' || !(Number(r.leftMs) > 0)) continue;
    if (out.some((b) => b.kind === r.kind)) continue;
    const left = Number(r.leftMs);
    out.push({
      kind: r.kind as FoodEffectKind, id: String(r.id ?? r.kind), nameKo: String(r.nameKo ?? ''), nameEn: String(r.nameEn ?? ''),
      magnitude: Math.max(0, Math.min(MAG_CAP, Number(r.magnitude) || 0)), leftMs: left, totalMs: Math.max(left, Number(r.totalMs) || left),
    });
  }
  return out;
}
