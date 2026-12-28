/**
 * @file TrapSinker.ts
 * @description 409(13)차 — 통발 추(돌 · 벽돌 · 납추).
 *
 * 가벼운 그물 통발은 제 무게만으로는 바닥에 붙어 있지 못한다. 실제로 돌이나 벽돌, 납추를 아래 테에 묶어 가라앉힌다.
 * 철망 틀로 된 대형 통발 · 갑오징어 통발, 문어 단지는 제 무게로 가라앉아 추가 필요 없다.
 *
 * 붙잡는 힘 = 물속 무게 × 바닥 마찰 / 쓸어 가는 힘 = ½ρ·C_d·A·v² (v = 조류 + 파도가 바닥에 만드는 물살).
 * 둘이 같아지는 빠르기(`trapHoldSpeed`)를 넘은 시간의 몫(`trapDriftShare`)이 잃을 위험이 된다.
 * 동해는 조류가 약해 파도가, 서해 · 남해는 조류가 통발을 옮긴다 — 같은 식 하나로 둘 다 나온다.
 *
 * 렌더 없음(순수 계산).
 */

import type { TrapSpec } from '../types/Activities.js';
import type { BottomKind } from './BottomSubstrate.js';
import { calculateTideInfo } from '../simulation/TideCalculator.js';
import { tideFlowStateAt } from '../simulation/TideFlowPhase.js';
import { tideFlow01 } from '../simulation/TidePhaseStrategy.js';
import { TUNING } from '../config/tuning.js';

const SEA_RHO = 1025, G = 9.8;

export type TrapSinkerId = 'stone' | 'brick' | 'lead';

export interface TrapSinkerSpec {
  id: TrapSinkerId;
  itemId: string;
  nameKo: string;
  nameEn: string;
  /** 공기 중 무게(kg) — 던지고 끌어 올릴 때 */
  massKg: number;
  /** 밀도(kg/m³) — 물속에서 남는 무게를 가른다 */
  density: number;
}

/** 돌은 거저지만 가볍고, 벽돌은 싸지만 무거운 만큼 물에 뜨는 몫도 크고, 납추는 작아도 물속에서 그대로 무겁다 */
export const TRAP_SINKERS: readonly TrapSinkerSpec[] = Object.freeze([
  { id: 'stone', itemId: 'inv_trap_sinker_stone', nameKo: '묶음 돌', nameEn: 'Tie-on Stone', massKg: 1.2, density: 2650 },
  { id: 'brick', itemId: 'inv_trap_sinker_brick', nameKo: '벽돌', nameEn: 'Brick', massKg: 2.0, density: 1950 },
  { id: 'lead', itemId: 'inv_trap_sinker_lead', nameKo: '통발 납추', nameEn: 'Lead Trap Weight', massKg: 1.5, density: 11340 },
] as const);

export const trapSinkerOf = (id: TrapSinkerId): TrapSinkerSpec => TRAP_SINKERS.find((s) => s.id === id)!;
export const trapSinkerByItem = (itemId: string): TrapSinkerSpec | undefined => TRAP_SINKERS.find((s) => s.itemId === itemId);

/** 물의 흐름을 막는 넓이(C_d × 앞넓이 m²) — 가벼운 그물 통발만. 여기 없는 통발은 제 무게로 가라앉는다 */
const DRAG_AREA: Readonly<Record<string, number>> = Object.freeze({
  trap_crab_basic: 0.057,
  trap_spring: 0.08,
  trap_shrimp_basic: 0.055,
  trap_eel_basic: 0.065,
  trap_eel_pro: 0.09,
  trap_fish_net: 0.1,
});

/** 추를 달아야 하는 통발인가 */
export const trapNeedsSinker = (spec: Pick<TrapSpec, 'id'>): boolean => spec.id in DRAG_AREA;

/** 바닥 마찰 — 바위는 틈에 걸리고, 펄은 빨아당기고, 모래는 미끄럽다 */
const FRICTION: Readonly<Record<BottomKind, number>> = { reef: 0.8, mud: 0.7, sand: 0.5 };

/** 물속 무게(kg) — 뜨는 몫을 뺀 것 */
const sunkKg = (massKg: number, density: number): number => massKg * (1 - SEA_RHO / density);

/**
 * 버티는 물살(m/s) — 이보다 빠르면 통발이 바닥을 쓸려 간다. 추가 필요 없는 통발은 Infinity.
 * @param trapMassKg 통발 무게(철사 틀 + 그물 — 물속에서 0.6배가 남는다)
 */
export function trapHoldSpeed(spec: Pick<TrapSpec, 'id'>, trapMassKg: number, sinker: TrapSinkerId | null, bottom: BottomKind): number {
  const area = DRAG_AREA[spec.id];
  if (!area) return Infinity;
  const s = sinker ? trapSinkerOf(sinker) : null;
  const holdN = (trapMassKg * 0.6 + (s ? sunkKg(s.massKg, s.density) : 0)) * G * FRICTION[bottom];
  return Math.sqrt(holdN / (0.5 * SEA_RHO * area));
}

/** 파도가 바닥에 만드는 물살(m/s · 가장 셀 때) — 얕을수록 · 높을수록 세다(선형파 이론) */
export function waveBottomSpeed(waveM: number, depthM: number): number {
  if (waveM <= 0) return 0;
  const T = 4 + 3 * Math.sqrt(waveM), d = Math.max(0.8, depthM);
  const k0 = (4 * Math.PI ** 2) / (G * T * T), k = k0 / Math.sqrt(Math.tanh(k0 * d));   // 파수(Eckart 근사)
  return (Math.PI * Math.min(waveM, d * 0.6)) / (T * Math.sinh(k * d));
}

/** 바닥에서 느끼는 물살(m/s) — 조류 1.0을 0.6m/s로, 왔다 갔다 하는 파도는 절반만 민다 */
export const bottomSpeed = (flow01: number, waveMs: number): number => Math.hypot(flow01 * 0.6, waveMs * 0.5);

export interface TrapDriftInput {
  spec: Pick<TrapSpec, 'id'>;
  trapMassKg: number;
  sinker: TrapSinkerId | null;
  bottom: BottomKind;
  depthM: number;
  waveM: number;
  /** 담근 동안 */
  fromMs: number;
  toMs: number;
  /** 그 바다의 조류 세기(`tideRegionFlowK`) */
  flowK: number;
}

/** 담근 동안 쓸려 간 몫(0~1) — 버티는 물살의 0.9배부터 들썩이고 1.4배면 내내 쓸린다. 30분마다 표본(최대 48) */
export function trapDriftShare(o: TrapDriftInput): number {
  const hold = trapHoldSpeed(o.spec, o.trapMassKg, o.sinker, o.bottom);
  if (!Number.isFinite(hold)) return 0;
  const wave = waveBottomSpeed(o.waveM, o.depthM), span = Math.max(0, o.toMs - o.fromMs);
  const n = Math.max(1, Math.min(48, Math.round(span / 1_800_000)));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const at = new Date(o.fromMs + (span * (i + 0.5)) / n);
    const q = bottomSpeed(tideFlow01(tideFlowStateAt(at), calculateTideInfo(at).currentStrength, o.flowK), wave) / hold;
    sum += Math.max(0, Math.min(1, (q - 0.9) / 0.5));
  }
  return sum / n;
}

/** 쓸려 간 몫 → 잃을 위험 */
export const trapDriftRisk = (drift01: number): number => Math.max(0, Math.min(1, drift01)) * TUNING.trap.driftLossMax;
