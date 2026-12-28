/**
 * @file TrapSystem.ts
 * @description 통발 시스템 시뮬레이션 엔진
 *
 * 통발 설치/수거 로직, 시간 경과에 따른 포획 계산,
 * 분실/손상 확률, 미끼 소모 연산.
 */

import type { DeployedTrap, TrapHarvestResult, TrapCatchItem, TrapBycatch } from '../types/Activities.js';
import { getTrapById } from '../db-schema/TrapDatabase.js';
import { SHORE_CREATURE_DATABASE } from '../db-schema/ShoreCreatureDatabase.js';
import type { ShoreCreature } from '../db-schema/ShoreCreatureDatabase.js';
import { FISH_DATABASE } from '../db-schema/FishDatabase.js';
import type { FishSpecies } from '../db-schema/FishDatabase.js';
import type { SpotType } from '../types/Environment.js';
import type { TideInfo } from '../types/Environment.js';
import { TUNING } from '../config/tuning.js';
import { trapDriftRisk, trapNeedsSinker } from '../rules/TrapSinker.js';
import { closedFor, resolveLegal } from '../rules/ClosedSeason.js';
import type { BottomKind } from '../rules/BottomSubstrate.js';
import { seaOf, speciesPresence } from '../rules/SpeciesPresence.js';
import { isEastSeaRegion, rollForageHarvest } from './ForagingEngine.js';

// ─────────────────────────────────────────────
// 통발 설치 컨텍스트
// ─────────────────────────────────────────────

export interface TrapDeploymentContext {
  spotType: SpotType;
  depthM: number;
  tide: TideInfo;
  /** 현재 월 */
  month: number;
  /** 227차 — 오늘 날짜 · 지역(금어기 날짜 단위) */
  day?: number;
  regionId?: string;
  /** 해류 강도 (0.0~1.0) */
  currentStrength: number;
  /** 222차 「미끼 절약」 — 미끼 지속 시간 배수(1 = 그대로) */
  baitDurationMult?: number;
  /** 222차 「통발 운」 — 포획 시도 추가 횟수 */
  extraAttempts?: number;
}

// ─────────────────────────────────────────────
// 통발 수거 계산
// ─────────────────────────────────────────────

/**
 * 통발 수거 시 포획물 계산
 * @param trap 배치된 통발 상태
 * @param context 현재 환경 컨텍스트
 * @returns 수거 결과
 */
export function harvestTrap(
  trap: DeployedTrap,
  context: TrapDeploymentContext
): TrapHarvestResult {
  const spec = getTrapById(trap.trapSpecId);
  if (!spec) {
    return {
      trapInstanceId: trap.instanceId,
      soakTimeHours: 0,
      items: [],
      totalValueEstimate: 0,
      baitConsumed: false,
      durabilityLost: 0,
    };
  }

  const now = new Date();
  const soakTimeMs = now.getTime() - trap.deployedAt.getTime();
  const soakTimeHours = soakTimeMs / (1000 * 60 * 60);

  // 미끼 소모 계산
  const baitConsumed = soakTimeHours >= spec.baitDurationHours * (context.baitDurationMult ?? 1);

  // 포획물 계산
  const items = calculateTrapCatch(trap, context, soakTimeHours);

  // 내구도 손실 (시간 + 해류에 비례)
  const durabilityLost = Math.round(
    (soakTimeHours / 24) * 5 + context.currentStrength * 10
  );

  // 총 가치 (어종은 횟값 기준 추정 — 실판매가는 쿨러→인벤 판매 경로에서 산정)
  const totalValueEstimate = items.reduce((sum, item) => {
    if (item.isFishSpecies) {
      const fish = FISH_DATABASE.find((f) => f.id === item.creatureId);
      if (!fish) return sum;
      return sum + (item.countOrWeightG / 1000) * fish.sashimiValuePerKg;
    }
    const creature = SHORE_CREATURE_DATABASE.find((c) => c.id === item.creatureId);
    if (!creature) return sum;
    return sum + (item.countOrWeightG / 1000) * creature.marketValuePerKg;
  }, 0);

  return {
    trapInstanceId: trap.instanceId,
    soakTimeHours: Math.round(soakTimeHours * 10) / 10,
    items,
    totalValueEstimate: Math.round(totalValueEstimate),
    baitConsumed,
    durabilityLost,
  };
}

/**
 * 378차(F30) — 통발에 드는 갯것의 바다 배율. 해루질(`rollForageSpots`)과 같은 표를 쓴다:
 * 동해(`isEastSeaRegion` — 해루질과 같은 판정)면 `eastSeaWeight`(0 = 없다), 남해 · 서해 · 제주는 1. 지역을 모르면 1.
 */
export function creatureSeaWeight(creature: ShoreCreature, regionId: string | undefined): number {
  if (!regionId) return 1;
  return isEastSeaRegion(regionId) ? (creature.eastSeaWeight ?? 1) : 1;
}

/** 통발 포획 후보 — 해루질 생물 또는 어종(FishDatabase) */
type TrapCandidate =
  | { kind: 'creature'; creature: ShoreCreature; w: number; small?: boolean }
  | { kind: 'fish'; fish: FishSpecies; w: number; small?: boolean };

/**
 * 408차 — 통발 안의 한 마리. 크기 · 무게 · 암수 · 알배기 · 금지체장 · 금어기를 한 마리마다 굴린다
 * (해루질과 같은 `rollForageHarvest`). 고르기 판에서 하나씩 집어 재고 돌려보낸다.
 */
export interface TrapIndividual {
  creatureId: string;
  nameKo: string;
  isFishSpecies?: boolean;
  sizeCm: number;
  weightG: number;
  sex?: 'M' | 'F';
  /** 알을 밴 암컷(외포란) — 돌려보내야 한다 */
  berried?: boolean;
  /** 금지체장 이하 — 돌려보내야 한다 */
  undersized: boolean;
  /** 금어기(그 지역 · 그 날짜) — 돌려보내야 한다 */
  closed: boolean;
  /** 0~1 — 살아서 버둥대는 힘(당길 때 줄이 움찔한다 · 문어 · 장어 · 게가 크다) */
  lively: number;
}

/** 408차 — 바닥이 드는 것을 가른다(바위 = 문어 · 장어 · 소라 / 모래 · 펄 = 게) */
function bottomMult(kind: 'creature' | 'fish', cat: string | undefined, bottom: BottomKind | undefined): number {
  if (!bottom) return 1;
  if (kind === 'fish') return bottom === 'reef' ? 1.3 : bottom === 'mud' ? 1.15 : 0.85;
  if (cat === 'cephalopod') return bottom === 'reef' ? 1.4 : bottom === 'mud' ? 0.95 : 0.75;
  if (cat === 'crustacean') return bottom === 'reef' ? 0.8 : bottom === 'sand' ? 1.25 : 1.15;
  if (cat === 'gastropod') return bottom === 'reef' ? 1.25 : 0.8;
  return 1;
}

/**
 * 408차 — 통발에 든 것을 한 마리씩 굴린다.
 * 옛 판정(진입 확률 · 용량 · 존재 가중)을 그대로 따르되, 금어기 생물도 조금(진입 0.5배) 들어온다 — 고르기 판에서 돌려보낸다.
 * @param bottom 던진 자리 바닥(없으면 배율 없음)
 */
export function rollTrapIndividuals(
  trap: DeployedTrap,
  context: TrapDeploymentContext,
  soakTimeHours: number,
  rng: () => number = Math.random,
  bottom?: BottomKind,
): TrapIndividual[] {
  const spec = getTrapById(trap.trapSpecId);
  if (!spec) return [];
  const month = context.month;

  const eligibleCreatures = SHORE_CREATURE_DATABASE.filter((creature) => {
    if (!spec.targetCategories.includes(creature.category)) return false;
    if (!creature.habitatSpotTypes.includes(context.spotType)) return false;
    // 295차 — 통발 전용 생물(독도새우)은 정해진 통발 · 바다에서만
    if (creature.trapTypes && !creature.trapTypes.includes(spec.type)) return false;
    if (creature.trapSeas && !creature.trapSeas.includes(seaOf(context.regionId))) return false;
    // 378차(F30) — 해루질과 같은 거르기: 생태상 안 보이는 달 · 그 바다에 없는 종
    if (creature.absentMonths?.includes(month)) return false;
    if (creatureSeaWeight(creature, context.regionId) <= 0) return false;
    return true;
  });

  // 목표 어종(targetFishSpecies) + 409 혼획(bycatch) — 종마다 드는 정도(w)로 고른다
  const sea = seaOf(context.regionId);
  const fishCand = (id: string, w: number, b?: TrapBycatch): TrapCandidate | null => {
    const fish = FISH_DATABASE.find((f) => f.id === id);
    if (!fish || !fish.habitatSpotTypes.includes(context.spotType)) return null;
    let ww = w;
    if (b?.reef && bottom) ww *= bottom === 'reef' ? 1.5 : 0.6;
    return { kind: 'fish', fish, w: ww, ...(b?.small ? { small: true } : {}) };
  };
  const monthsHere = spec.targetSeaMonths?.[sea];
  const targetW = spec.targetSeaMonths ? (monthsHere?.includes(month) ? 1 : 0.08) : 1;
  const candidates: TrapCandidate[] = [
    ...eligibleCreatures.map((creature) => ({ kind: 'creature' as const, creature, w: spec.categoryWeight?.[creature.category] ?? 1 })),
    ...(spec.targetFishSpecies ?? []).map((id) => fishCand(id, targetW)),
    ...(spec.bycatch ?? []).map((b) => fishCand(b.id, b.w, b)),
  ].filter((c): c is TrapCandidate => !!c && c.w > 0);
  if (candidates.length === 0) return [];
  const totalW = candidates.reduce((s, c) => s + c.w, 0);
  const pick = (): TrapCandidate => { let r = rng() * totalW; for (const c of candidates) { r -= c.w; if (r <= 0) return c; } return candidates[candidates.length - 1]!; };

  // 침지 시간에 따른 포획 시도 횟수 — 최적 침지까지 늘고, 넘으면 미끼가 다해 줄어든다(빠져나감)
  const optimalHours = spec.baitDurationHours * (context.baitDurationMult ?? 1);
  const efficiencyRatio = soakTimeHours <= optimalHours
    ? soakTimeHours / optimalHours
    : 1.0 - (soakTimeHours - optimalHours) / (optimalHours * 2);
  const adjustedEfficiency = Math.max(0.1, Math.min(1.0, efficiencyRatio));
  const maxAttempts = Math.round(10 * adjustedEfficiency) + Math.max(0, Math.round(context.extraAttempts ?? 0));

  const out: TrapIndividual[] = [];
  let totalWeightG = 0;
  for (let i = 0; i < maxAttempts; i++) {
    const cand = pick();
    let ind: TrapIndividual;
    if (cand.kind === 'creature') {
      const creature = cand.creature;
      let entryChance = 50;
      // 조류 강도 - 게/새우는 조류 따라 이동하므로 강할수록 유리 · 두족류는 약할 때
      if (creature.category === 'crustacean') entryChance += context.currentStrength * 20;
      if (creature.category === 'cephalopod') entryChance += (1 - context.currentStrength) * 15;
      entryChance *= creatureSeaWeight(creature, context.regionId);
      entryChance *= bottomMult('creature', creature.category, bottom);
      const closed = closedFor(creature, month, context.day, context.regionId);
      if (closed) entryChance *= 0.5;
      if (rng() * 100 > entryChance) continue;
      const h = rollForageHarvest(creature, rng, context.regionId, month);
      ind = {
        creatureId: creature.id, nameKo: creature.nameKo, sizeCm: h.sizeCm, weightG: h.weightG,
        undersized: h.undersized, closed,
        lively: creature.category === 'cephalopod' ? 0.9 : creature.category === 'crustacean' ? 0.5 : 0.15,
        ...(h.sex ? { sex: h.sex } : {}), ...(h.berried ? { berried: true } : {}),
      };
    } else {
      const fish = cand.fish;
      let entryChance = 40;
      if (fish.peakSeasonMonths.includes(month)) entryChance += 15;
      if (context.regionId) entryChance *= speciesPresence(fish.id, { region: context.regionId, month, day: context.day });
      entryChance *= bottomMult('fish', undefined, bottom);
      const closed = closedFor(fish, month, context.day, context.regionId);
      if (closed) entryChance *= 0.5;
      if (rng() * 100 > entryChance) continue;
      // 크기 · 무게는 같은 몫(u)으로 — 큰 놈이 무겁다
      const [sMin, sMax] = fish.avgSizeRangeCm;
      const [wMin, wMax] = fish.avgWeightRangeG;
      const legal = resolveLegal(fish, context.regionId).minLegalSizeCm;
      // 409 — 작은 개체만 드는 혼획(복섬 · 쥐치류) — 금지체장 언저리 · 밑
      const lo = cand.small ? sMin * 0.6 : sMin * 0.85;
      const hi = cand.small ? Math.min(sMax, legal > 0 ? legal * 1.12 : sMin * 1.3) : sMax;
      const u = cand.small ? rng() * 0.999 : rng();
      const sizeCm = Math.round((lo + (hi - lo) * u) * 10) / 10;
      const wu = Math.max(0, Math.min(1, (sizeCm - sMin * 0.85) / Math.max(1e-6, sMax - sMin * 0.85)));
      ind = {
        creatureId: fish.id, nameKo: fish.nameKo, isFishSpecies: true, sizeCm,
        weightG: Math.round(Math.max(wMin * 0.3, wMin * 0.7 + (wMax - wMin * 0.7) * wu)),
        undersized: legal > 0 && sizeCm <= legal, closed, lively: 0.75,
      };
    }
    // 용량 초과 — 더는 들지 못한다
    if (totalWeightG + ind.weightG > spec.maxCapacityG) break;
    totalWeightG += ind.weightG;
    out.push(ind);
  }
  return out;
}

/**
 * 410 — 미끼 없이 던져 둔 통발(살림망 · 숨을 곳)에 제 발로 드는 수의 기댓값. 오래 둘수록 는다:
 * 한 시간 0.03 · 여섯 시간 0.2 · 하루 1. 안에 죽은 것이 있으면 냄새를 맡고 두 배 반(사용자 결정 — 「정말 오래 던져두는 게 아니면 낮은 확률 … 더 낮은 확률로 짧은 시간 안에」).
 */
export const hideoutVisitors = (hours: number, carrion = false): number => 0.03 * Math.max(0, hours) ** 1.1 * (carrion ? 2.5 : 1);

/** 410 — 미끼 없는 통발에 든 것과 든 때(시간 · 이른 차례). 많아야 셋 */
export function rollHideoutVisitors(
  trap: DeployedTrap, context: TrapDeploymentContext, hours: number,
  rng: () => number = Math.random, bottom?: BottomKind, carrion = false,
): { ind: TrapIndividual; atHour: number }[] {
  const spec = getTrapById(trap.trapSpecId), out: { ind: TrapIndividual; atHour: number }[] = [];
  if (!spec) return out;
  // 푸아송 — 다음 하나가 올 때까지의 기댓값을 더해 간다
  for (let sum = -Math.log(1 - rng()), all = hideoutVisitors(hours, carrion); sum < all && out.length < 3; sum -= Math.log(1 - rng())) {
    const ind = rollTrapIndividuals(trap, context, spec.baitDurationHours, rng, bottom)[0];
    if (ind) out.push({ ind, atHour: hours * (sum / all) ** (1 / 1.1) });
  }
  return out;
}

/**
 * 침지 시간과 환경에 따라 포획물 계산 — 한 마리씩 굴린 것을 종마다 무게로 묶는다(옛 결과 모양)
 */
function calculateTrapCatch(
  trap: DeployedTrap,
  context: TrapDeploymentContext,
  soakTimeHours: number
): TrapCatchItem[] {
  const items: TrapCatchItem[] = [];
  for (const ind of rollTrapIndividuals(trap, context, soakTimeHours)) {
    const existing = items.find((i) => i.creatureId === ind.creatureId);
    if (existing) { existing.countOrWeightG += ind.weightG; continue; }
    items.push({
      creatureId: ind.creatureId,
      nameKo: ind.nameKo,
      countOrWeightG: ind.weightG,
      enteredAt: new Date(Date.now() - Math.random() * soakTimeHours * 3600000),
      ...(ind.isFishSpecies ? { isFishSpecies: true } : {}),
    });
  }
  return items;
}

/**
 * 통발 분실/손상 확률 계산
 * - 조류 강도, 설치 시간, 장비 내구도를 고려
 * @param drift01 409(13) 담근 동안 바닥에서 쓸려 간 몫(`trapDriftShare`) — 추가 필요 없는 통발은 0
 */
export function calculateTrapLossRisk(
  trap: DeployedTrap,
  currentStrength: number,
  soakTimeHours: number,
  drift01: number,
): number {
  const spec = getTrapById(trap.trapSpecId);
  if (!spec) return 0;

  let risk = 0;

  // 오래 침지할수록 분실 위험 증가
  risk += soakTimeHours / 100;

  // 강한 조류 — 줄이 당겨지는 몫. 가벼운 통발은 통발째 쓸려 가는 것이 훨씬 크다(추로 막는다)
  risk += currentStrength * (trapNeedsSinker(spec) ? 0.04 : 0.1) + trapDriftRisk(drift01);

  // 내구도 낮을수록 위험 — 개체 내구도(121차)가 있으면 그것을, 없으면 스펙 기본값
  const dur = trap.durability ?? spec.durability;
  const durabilityRatio = trap.isLostOrDamaged ? 1 : dur / spec.maxDurability;
  risk += (1 - durabilityRatio) * 0.15;

  return Math.min(0.5, risk * TUNING.trap.lossRiskMult);
}

/**
 * 분실 판정 롤 (121차) — 수거 가능 상태로 넘어갈 때 **1회만** (lossRolled 플래그).
 * 분실이면 `isLostOrDamaged = true` (통발 아이템 소멸 · 포획물 없음). 순수 함수 — 호출자가 상태를 갱신한다.
 */
export function rollTrapLoss(trap: DeployedTrap, currentStrength: number, soakTimeHours: number, drift01: number, rng: () => number = Math.random, riskMult = 1): boolean {
  if (trap.lossRolled || trap.isLostOrDamaged) return false;
  return rng() < calculateTrapLossRisk(trap, currentStrength, soakTimeHours, drift01) * Math.max(0, riskMult);
}

/**
 * 통발 설치 가능 여부 검증
 */
export function validateTrapDeployment(
  trapSpecId: string,
  context: TrapDeploymentContext,
  existingTrapCount: number,
  hasCommercialLicense: boolean,
  hasAdvancedLicense = true,
): { valid: boolean; reason?: string } {
  const spec = getTrapById(trapSpecId);
  if (!spec) return { valid: false, reason: '유효하지 않은 통발입니다.' };

  // 면허 등급 (121차) — 장어·문어·어류 그물은 심화 면허
  if (spec.licenseTier === 'advanced' && !hasAdvancedLicense) {
    return { valid: false, reason: '이 통발은 통발 조업 심화 면허(장어·문어)가 필요합니다.' };
  }

  // 수심 체크
  if (context.depthM > spec.maxDepthM) {
    return {
      valid: false,
      reason: `이 통발의 최대 수심(${spec.maxDepthM}m)을 초과합니다.`,
    };
  }

  // 통발 개수 제한 (상업 면허 없으면 최대 3개)
  const maxTraps = hasCommercialLicense ? 30 : 3;
  if (existingTrapCount >= maxTraps) {
    return {
      valid: false,
      reason: `통발 설치 최대 개수(${maxTraps}개)에 도달했습니다.${!hasCommercialLicense ? ' 상업용 통발 면허를 취득하면 최대 30개까지 설치 가능합니다.' : ''}`,
    };
  }

  return { valid: true };
}

/**
 * 다음 수거 예상 시간 계산 (최적 침지 시간 기준)
 */
export function getNextOptimalHarvestTime(trap: DeployedTrap): Date {
  const spec = getTrapById(trap.trapSpecId);
  if (!spec) return new Date();

  const optimalMs = spec.baitDurationHours * 60 * 60 * 1000;
  return new Date(trap.deployedAt.getTime() + optimalMs);
}
