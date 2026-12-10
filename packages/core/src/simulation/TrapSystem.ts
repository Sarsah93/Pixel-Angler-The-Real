/**
 * @file TrapSystem.ts
 * @description 통발 시스템 시뮬레이션 엔진
 *
 * 통발 설치/수거 로직, 시간 경과에 따른 포획 계산,
 * 분실/손상 확률, 미끼 소모 연산.
 */

import type { DeployedTrap, TrapHarvestResult, TrapCatchItem } from '../types/Activities.js';
import { getTrapById } from '../db-schema/TrapDatabase.js';
import { SHORE_CREATURE_DATABASE } from '../db-schema/ShoreCreatureDatabase.js';
import type { ShoreCreature } from '../db-schema/ShoreCreatureDatabase.js';
import { FISH_DATABASE } from '../db-schema/FishDatabase.js';
import type { FishSpecies } from '../db-schema/FishDatabase.js';
import type { SpotType } from '../types/Environment.js';
import type { TideInfo } from '../types/Environment.js';
import { TUNING } from '../config/tuning.js';
import { closedFor } from '../rules/ClosedSeason.js';
import { seaOf, speciesPresence } from '../rules/SpeciesPresence.js';
import { isEastSeaRegion } from './ForagingEngine.js';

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
  | { kind: 'creature'; creature: ShoreCreature }
  | { kind: 'fish'; fish: FishSpecies };

/**
 * 침지 시간과 환경에 따라 포획물 계산
 */
function calculateTrapCatch(
  trap: DeployedTrap,
  context: TrapDeploymentContext,
  soakTimeHours: number
): TrapCatchItem[] {
  const spec = getTrapById(trap.trapSpecId);
  if (!spec) return [];

  const items: TrapCatchItem[] = [];
  let totalWeightG = 0;

  // 목표 생물 중 해당 스팟/계절에 맞는 것 필터
  const eligibleCreatures = SHORE_CREATURE_DATABASE.filter((creature) => {
    if (!spec.targetCategories.includes(creature.category)) return false;
    if (!creature.habitatSpotTypes.includes(context.spotType)) return false;
    if (closedFor(creature, context.month, context.day, context.regionId)) return false;
    // 295차 — 통발 전용 생물(독도새우)은 정해진 통발 · 바다에서만
    if (creature.trapTypes && !creature.trapTypes.includes(spec.type)) return false;
    if (creature.trapSeas && !creature.trapSeas.includes(seaOf(context.regionId))) return false;
    // 378차(F30) — 해루질과 같은 거르기: 생태상 안 보이는 달 · 그 바다에 없는 종
    if (creature.absentMonths?.includes(context.month)) return false;
    if (creatureSeaWeight(creature, context.regionId) <= 0) return false;
    return true;
  });

  // 목표 어종(targetFishSpecies) — 장어·어류 통발이 실제 물고기를 잡는 경로
  const eligibleFish = (spec.targetFishSpecies ?? [])
    .map((id) => FISH_DATABASE.find((f) => f.id === id))
    .filter((f): f is FishSpecies => !!f && f.habitatSpotTypes.includes(context.spotType));

  const candidates: TrapCandidate[] = [
    ...eligibleCreatures.map((creature) => ({ kind: 'creature' as const, creature })),
    ...eligibleFish.map((fish) => ({ kind: 'fish' as const, fish })),
  ];

  if (candidates.length === 0) return [];

  // 침지 시간에 따른 포획 시도 횟수
  // 최적 침지 시간 = 8~12시간, 그 이후는 효율 감소
  const optimalHours = spec.baitDurationHours * (context.baitDurationMult ?? 1);
  const efficiencyRatio = soakTimeHours <= optimalHours
    ? soakTimeHours / optimalHours
    : 1.0 - (soakTimeHours - optimalHours) / (optimalHours * 2);
  const adjustedEfficiency = Math.max(0.1, Math.min(1.0, efficiencyRatio));

  const maxAttempts = Math.round(10 * adjustedEfficiency) + Math.max(0, Math.round(context.extraAttempts ?? 0));

  for (let i = 0; i < maxAttempts; i++) {
    const cand = candidates[Math.floor(Math.random() * candidates.length)];
    if (!cand) continue;

    let id: string;
    let nameKo: string;
    let weightG: number;
    let isFishSpecies = false;

    if (cand.kind === 'creature') {
      const creature = cand.creature;
      // 기본 진입 확률
      let entryChance = 50;
      // 조류 강도 - 게/새우는 조류 따라 이동하므로 강할수록 유리
      if (creature.category === 'crustacean') {
        entryChance += context.currentStrength * 20;
      }
      // 두족류는 조류 약할 때 유리
      if (creature.category === 'cephalopod') {
        entryChance += (1 - context.currentStrength) * 15;
      }
      // 378차(F30) — 동해에 드문 생물(꽃게 · 민꽃게 …)은 그 배율만큼 덜 든다
      entryChance *= creatureSeaWeight(creature, context.regionId);
      if (Math.random() * 100 > entryChance) continue;

      // 크기/무게 계산
      const minSize = creature.minLegalSizeCm || 5;
      const sizeDescCm = minSize + Math.random() * minSize * 1.5;
      id = creature.id;
      nameKo = creature.nameKo;
      weightG = Math.round(sizeDescCm * 15 + Math.random() * sizeDescCm * 20);
    } else {
      const fish = cand.fish;
      // 어종 진입 확률 — 미끼 냄새 유인 기반. 제철이면 활발.
      let entryChance = 40;
      if (fish.peakSeasonMonths.includes(context.month)) entryChance += 15;
      // 378차(F30) — 낚시와 같은 존재 가중(바다 · 철 · 평년 수온). 지역을 모르면 걸지 않는다
      if (context.regionId) entryChance *= speciesPresence(fish.id, { region: context.regionId, month: context.month, day: context.day });
      if (Math.random() * 100 > entryChance) continue;

      // 무게 = 평균 밴드 내 균등 랜덤 (금지체장 미달 개체는 통발 틈으로 빠져나간 것으로 간주)
      const [wMin, wMax] = fish.avgWeightRangeG;
      id = fish.id;
      nameKo = fish.nameKo;
      weightG = Math.round(wMin + Math.random() * (wMax - wMin));
      isFishSpecies = true;
    }

    // 용량 초과 체크
    if (totalWeightG + weightG > spec.maxCapacityG) break;
    totalWeightG += weightG;

    // 기존 항목과 합산
    const existing = items.find((i) => i.creatureId === id);
    if (existing) {
      existing.countOrWeightG += weightG;
    } else {
      items.push({
        creatureId: id,
        nameKo,
        countOrWeightG: weightG,
        enteredAt: new Date(Date.now() - Math.random() * soakTimeHours * 3600000),
        ...(isFishSpecies ? { isFishSpecies: true } : {}),
      });
    }
  }

  return items;
}

/**
 * 통발 분실/손상 확률 계산
 * - 조류 강도, 설치 시간, 장비 내구도를 고려
 */
export function calculateTrapLossRisk(
  trap: DeployedTrap,
  currentStrength: number,
  soakTimeHours: number
): number {
  const spec = getTrapById(trap.trapSpecId);
  if (!spec) return 0;

  let risk = 0;

  // 오래 침지할수록 분실 위험 증가
  risk += soakTimeHours / 100;

  // 강한 조류
  risk += currentStrength * 0.1;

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
export function rollTrapLoss(trap: DeployedTrap, currentStrength: number, soakTimeHours: number, rng: () => number = Math.random, riskMult = 1): boolean {
  if (trap.lossRolled || trap.isLostOrDamaged) return false;
  return rng() < calculateTrapLossRisk(trap, currentStrength, soakTimeHours) * Math.max(0, riskMult);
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
