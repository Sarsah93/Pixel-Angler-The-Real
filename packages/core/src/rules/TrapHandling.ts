/**
 * @file TrapHandling.ts
 * @description 408차 — 통발 손맛. 던지기(누른 만큼 멀리) · 던진 자리 바닥 · 줄로 끌어 올리기(손 번갈아 · 장력 · 움찔 · 걸림 · 쓸림) · 고르기 판정.
 *
 * 실제 통발은 미끼통을 채우고, 줄을 물가(계선주 · 난간)에 묶어 아래로 휘둘러 던진다.
 * 걷을 때는 줄을 손으로 번갈아 끌어 올린다 — 바닥에서 끌리는 동안 바위에 걸리기도 하고,
 * 물에서 나오는 순간 무게가 훅 늘며, 안에 산 것이 있으면 줄이 움찔한다.
 * 올린 뒤에는 하나씩 재어 작은 것 · 알밴 암컷 · 금어기 생물을 돌려보낸다.
 *
 * 렌더 없음(순수 계산) — 그림은 client `TrapFieldSystem` · `ui/TrapHaulBoard`가 그린다.
 */

import { chumChargeOf, chumStrengthMult } from './ChumGear.js';
import { softBottomKindAt, type BottomKind } from './BottomSubstrate.js';
import type { TrapSpec } from '../types/Activities.js';
import type { TrapIndividual } from '../simulation/TrapSystem.js';

// ─────────────────────────────────────────────
// 통발 무게 · 줄
// ─────────────────────────────────────────────

/** 통발에 딸린 줄 길이(m) — 이보다 멀리는 닿지 않는다 */
export const TRAP_ROPE_M = 20;

/** 통발 한 틀의 무게(kg) — 철망 · 추 · 토기. 무거울수록 멀리 못 던지고, 끌어 올릴 때 무겁다 */
const TRAP_MASS_KG: Readonly<Record<string, number>> = Object.freeze({
  trap_crab_basic: 1.2,
  trap_crab_pro: 2.4,
  trap_shrimp_basic: 0.6,
  trap_eel_basic: 0.9,
  trap_eel_pro: 2.0,
  trap_octopus_earthen: 3.0,
  trap_octopus_pvc: 1.4,
  trap_fish_net: 1.8,
  trap_cuttle: 2.6,
  trap_spring: 1.4,
});

export function trapMassKg(spec: Pick<TrapSpec, 'id' | 'type'>): number {
  return TRAP_MASS_KG[spec.id] ?? (spec.type === 'octopus_trap' ? 2 : spec.type === 'shrimp_trap' ? 0.6 : 1.2);
}

// ─────────────────────────────────────────────
// 던지기 — 밑밥처럼 누른 만큼 멀리(406과 같은 누름 판정)
// ─────────────────────────────────────────────

export interface TrapThrowPlan {
  /** 묶은 자리에서 떨어지는 거리(m) */
  distM: number;
  /** 0~1 누른 힘 */
  power01: number;
  /** 0~1 헛힘(너무 오래 쥐었다) */
  over01: number;
  /** 줄이 모자라 끝에서 끌려 멈췄다(던진 힘이 줄 길이를 넘었다) */
  ropeStopped: boolean;
}

/**
 * 통발 던지기 — 아래로 휘둘러 던진다. 1kg 통발 · 근력 12 · 끝까지 누르면 약 12m.
 * 무거우면 덜 간다(3kg 토기 단지 약 8m). 헛힘이면 최대 15% 덜. 줄 길이(20m)를 넘으면 줄 끝에서 멈춘다.
 */
export function trapThrowPlan(holdSec: number, strength: number, massKg: number, ropeM = TRAP_ROPE_M): TrapThrowPlan {
  const { power01, over01 } = chumChargeOf(holdSec);
  const maxM = 12 * chumStrengthMult(strength) * Math.pow(1 / Math.max(0.4, massKg), 0.35);
  const raw = (1.5 + (maxM - 1.5) * power01) * (1 - 0.15 * over01);
  const distM = Math.min(ropeM - 0.5, raw);
  return { distM: Math.round(distM * 10) / 10, power01, over01, ropeStopped: raw > ropeM - 0.5 };
}

// ─────────────────────────────────────────────
// 바닥 — 칸마다 바위 · 모래 · 펄(늘 같은 자리면 같은 바닥)
// ─────────────────────────────────────────────

function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h >>> 0) / 0x100000000;
}

/** 낚시터 밑걸림 위험 → 바위 몫(낚시 `SeabedProfile` rockRatio와 같은 값) */
export function trapRockShare(snagRisk: 'low' | 'mid' | 'high' | undefined): number {
  return snagRisk === 'high' ? 0.55 : snagRisk === 'low' ? 0.2 : 0.35;
}

/**
 * 던진 칸의 바닥 — 3칸 덩어리마다 바위인지 굴리고, 아니면 모래 · 펄(구역 진흙 몫 — 378 `softBottomKindAt`).
 * @param key 지역 키(같은 지역 · 같은 칸이면 늘 같은 바닥)
 */
export function trapBottomAt(tx: number, ty: number, key: string, rockShare: number, areaId?: string | null, regionId?: string | null): BottomKind {
  const P = 3;
  const bx = Math.floor(tx / P), by = Math.floor(ty / P);
  if (hash01(`${key}#trap#${bx},${by}`) < rockShare) return 'reef';
  return softBottomKindAt(areaId, regionId, (bx * 7 + by * 13) * 4);
}

// ─────────────────────────────────────────────
// 끌어 올리기 — 손 번갈아 당기기
// ─────────────────────────────────────────────

export type TrapHaulPhase = 'bottom' | 'water' | 'air' | 'done' | 'snapped';

export interface TrapHaulInit {
  /** 묶은 자리에서 통발까지 거리(m) */
  distM: number;
  /** 그 자리 수심(m) */
  depthM: number;
  /** 물가 높이(m) — 안벽 · 방파제 상판에서 수면까지 */
  quayM?: number;
  massKg: number;
  /** 안에 든 것 무게(kg) */
  catchKg: number;
  bottom: BottomKind;
  /** 0~1 — 안에 든 것 가운데 가장 버둥대는 힘 */
  lively: number;
  strength: number;
  /** 줄이 이미 닳은 정도(0~1) */
  wear01?: number;
  rng?: () => number;
}

/** 한 번 당김의 결과 */
export interface TrapStroke {
  /** 끌어 올린 길이(m · 미끄러지면 음수) */
  pulledM: number;
  /** 같은 손으로 두 번 — 줄이 손에서 미끄러졌다 */
  slipped: boolean;
  /** 너무 무거워 못 당겼다 */
  tooHeavy: boolean;
  /** 이 당김에 바위에 걸렸다 */
  snagged: boolean;
}

/**
 * 끌어 올리는 동안의 상태 — 줄은 바닥 → 물속 → 공중 세 구간을 지난다.
 * - 바닥: 통발이 바닥을 끌려 온다. 바위면 걸릴 수 있다(좌우로 흔들어 뺀다). 펄이면 처음 몇 번 빨아당긴다.
 * - 물속: 물에 뜨는 힘이 있어 가볍다(물속 무게 0.7배).
 * - 공중: 물을 벗어나는 순간 제 무게 + 쏟아지는 물로 무겁다.
 * 장력이 손힘을 넘는데 계속 당기거나 걸린 채 당기면 줄이 쓸린다 — 다 쓸리면 끊어져 통발을 잃는다.
 */
export class TrapHaul {
  readonly bottomM: number;
  readonly waterM: number;
  readonly airM: number;
  readonly totalM: number;
  readonly maxPullKg: number;
  /** 끌어 올린 줄(m) */
  inM = 0;
  phase: TrapHaulPhase = 'bottom';
  snagged = false;
  /** 걸림을 빼려고 흔든 양(0~1 → 1이면 빠진다) */
  shake01 = 0;
  /** 줄 쓸림(0~1 → 1이면 끊어짐) */
  chafe01: number;
  /** 지금 당김 장력(kg) — 마지막 계산값 */
  tensionKg = 0;
  /** 움찔(산 것이 버둥) 남은 세기 0~1 — 그림이 줄을 떤다 */
  jerk01 = 0;
  private lastSide: 'L' | 'R' | null = null;
  private suction: number;
  private readonly rng: () => number;
  private readonly init: TrapHaulInit;
  private jerkT = 0;
  private sinceStroke = 9;

  constructor(init: TrapHaulInit) {
    this.init = init;
    this.rng = init.rng ?? Math.random;
    const quay = init.quayM ?? 2;
    this.bottomM = Math.max(0, init.distM - init.depthM * 0.5);
    this.waterM = Math.max(0.5, init.depthM);
    this.airM = Math.max(0.5, quay);
    this.totalM = this.bottomM + this.waterM + this.airM;
    this.maxPullKg = 14 + Math.max(0, init.strength - 12) * 0.6;
    this.chafe01 = Math.max(0, Math.min(0.9, init.wear01 ?? 0));
    this.suction = init.bottom === 'mud' ? 1 : init.bottom === 'sand' ? 0.3 : 0;
    this.updatePhase();
  }

  private updatePhase(): void {
    if (this.phase === 'snapped' || this.phase === 'done') return;
    if (this.inM >= this.totalM) this.phase = 'done';
    else if (this.inM >= this.bottomM + this.waterM) this.phase = 'air';
    else if (this.inM >= this.bottomM) this.phase = 'water';
    else this.phase = 'bottom';
  }

  /** 0~1 — 끌어 올린 몫 */
  get progress01(): number { return Math.max(0, Math.min(1, this.inM / this.totalM)); }

  /** 지금 장력(kg) — 통발 + 든 것의 무게 · 구간 · 펄 빨아당김 · 움찔 */
  tension(): number {
    const w = this.init.massKg + this.init.catchKg;
    const k = this.phase === 'air' || this.phase === 'done' ? 1.0 : 0.7;
    const drag = this.phase === 'bottom' ? (this.init.bottom === 'reef' ? 0.45 : 0.3) * w : 0;
    return w * k + drag + this.suction * 3.5 + this.jerk01 * (2 + 4 * this.init.lively);
  }

  /** 한 손으로 한 번 당긴다(L · R 번갈아) */
  stroke(side: 'L' | 'R'): TrapStroke {
    const res: TrapStroke = { pulledM: 0, slipped: false, tooHeavy: false, snagged: false };
    if (this.phase === 'done' || this.phase === 'snapped') return res;
    this.sinceStroke = 0;
    if (this.lastSide === side) {
      // 같은 손 두 번 — 잡은 줄이 미끄러져 조금 도로 나간다
      res.slipped = true;
      this.inM = Math.max(0, this.inM - 0.2);
      this.lastSide = null;
      this.updatePhase();
      return res;
    }
    this.lastSide = side;
    const t = this.tension();
    this.tensionKg = t;
    if (this.snagged) {
      // 걸린 채 당기면 줄만 쓸린다
      this.chafe01 += 0.1;
      res.snagged = true;
      this.checkSnap();
      return res;
    }
    if (t > this.maxPullKg * 1.3) {
      res.tooHeavy = true;
      this.chafe01 += this.init.bottom === 'reef' ? 0.06 : 0.03;
      this.checkSnap();
      return res;
    }
    // 무거울수록 한 손에 올라오는 줄이 짧다(손힘의 끝이면 절반) — 추를 단 통발이 더 고되다
    const load = t / this.maxPullKg, step = 0.6 * (1 - 0.5 * Math.min(1, load)) * Math.min(1, 1 / Math.max(1e-6, load));
    // 바닥 구간 — 바위에 걸릴 수 있다(1m당 18%)
    if (this.phase === 'bottom' && this.init.bottom === 'reef' && this.rng() < 0.18 * step) {
      this.snagged = true;
      this.shake01 = 0;
      res.snagged = true;
      return res;
    }
    // 무거운데 세게 당기면 줄이 쓸린다
    if (t > this.maxPullKg * 0.85) this.chafe01 += 0.02;
    this.inM = Math.min(this.totalM, this.inM + step);
    this.suction = Math.max(0, this.suction - 0.34);
    res.pulledM = step;
    this.updatePhase();
    this.checkSnap();
    return res;
  }

  /** 걸렸을 때 좌우로 흔든다(마우스가 옆으로 움직인 양 — 화면 px) */
  shake(dxPx: number): boolean {
    if (!this.snagged) return false;
    this.shake01 += Math.min(0.12, Math.abs(dxPx) / 260);
    if (this.shake01 >= 1) {
      this.shake01 = 0;
      // 흔들어도 영 안 빠질 때가 있다(바위 틈 깊이 박힘)
      if (this.rng() < 0.75) { this.snagged = false; return true; }
      this.chafe01 += 0.05;
      this.checkSnap();
    }
    return false;
  }

  /** 시간 흐름 — 산 것이 움찔한다 · 손을 놓으면 걸림 흔들기가 조금 식는다 */
  tick(dt: number): void {
    if (this.phase === 'done' || this.phase === 'snapped') { this.jerk01 = 0; return; }
    this.sinceStroke += dt;
    this.jerk01 = Math.max(0, this.jerk01 - dt * 2.5);
    this.jerkT -= dt;
    if (this.init.lively > 0.05 && this.jerkT <= 0) {
      this.jerkT = 0.6 + this.rng() * 1.6;
      if (this.rng() < this.init.lively) this.jerk01 = 0.6 + this.rng() * 0.4;
    }
    if (this.snagged && this.sinceStroke > 1.2) this.shake01 = Math.max(0, this.shake01 - dt * 0.15);
    this.tensionKg = this.tension();
  }

  private checkSnap(): void {
    if (this.chafe01 >= 1) { this.chafe01 = 1; this.phase = 'snapped'; this.snagged = false; }
  }
}

// ─────────────────────────────────────────────
// 고르기 — 돌려보낼 것
// ─────────────────────────────────────────────

export type TrapReleaseReason = 'undersized' | 'berried' | 'closed';

/** 돌려보내야 하는 까닭(없으면 null — 담아도 된다) */
export function trapReleaseReason(ind: Pick<TrapIndividual, 'undersized' | 'berried' | 'closed'>): TrapReleaseReason | null {
  if (ind.berried) return 'berried';
  if (ind.closed) return 'closed';
  if (ind.undersized) return 'undersized';
  return null;
}

/** 고른 결과 — 잘못 담은 것(돌려보내야 할 것을 담음)의 수 */
export function trapSortMistakes(kept: readonly Pick<TrapIndividual, 'undersized' | 'berried' | 'closed'>[]): number {
  return kept.filter((k) => trapReleaseReason(k) !== null).length;
}

// ─────────────────────────────────────────────
// 408(2) — 작은 3D 통발 창: 무엇이 들었나 · 게는 뒤에서 · 문어는 빨리 · 무게로 짐작
// ─────────────────────────────────────────────

/** 통발에서 꺼내는 것의 갈래 — 3D 창이 모양 · 움직임 · 잡는 법을 가른다 */
export type TrapCatchKind = 'crab' | 'shrimp' | 'octopus' | 'cuttle' | 'snail' | 'eel' | 'fish' | 'other';

const EEL_IDS = new Set(['conger_eel', 'hagfish', 'pike_conger']);

/** 개체 → 갈래(종 id로 — 데이터 표를 끌어오지 않는다) */
export function trapCatchKind(ind: Pick<TrapIndividual, 'creatureId' | 'isFishSpecies'>): TrapCatchKind {
  const id = ind.creatureId;
  if (ind.isFishSpecies) return EEL_IDS.has(id) ? 'eel' : id === 'giant_octopus' ? 'octopus' : id === 'cuttlefish' ? 'cuttle' : 'fish';
  if (/^(portunus|charybdis|hemigrapsus)_/.test(id) || id.includes('crab')) return 'crab';
  if (/^pandalus_/.test(id) || id.includes('shrimp')) return 'shrimp';
  if (id.startsWith('octopus_')) return 'octopus';
  if (/^(turbo|haliotis|omphalius|cellana|aplysia)_/.test(id)) return 'snail';
  return 'other';
}

/**
 * 게를 집을 때 물릴 몫(0~1). `fromBehindDeg` = 손이 다가간 쪽과 게 등 쪽의 어긋남(0 = 바로 뒤 · 180 = 집게 정면).
 * 실제로 게는 등딱지 뒤쪽(뒷다리 사이)을 잡는다 — 앞에서 손을 넣으면 집게가 먼저 닿는다.
 * 꽃게는 사납고(집게가 길다) 민꽃게(돌게)는 힘이 세다 · 작은 게는 거의 아프지 않다.
 */
export function crabPinchChance(fromBehindDeg: number, ind: Pick<TrapIndividual, 'creatureId' | 'sizeCm'>): number {
  const d = Math.max(0, Math.min(180, Math.abs(fromBehindDeg)));
  // 뒤 ±50° 안은 거의 안전 · 옆은 반 · 정면이 가장 위험
  const base = d <= 50 ? 0.03 : d <= 110 ? 0.03 + (d - 50) / 60 * 0.27 : 0.3 + (d - 110) / 70 * 0.35;
  const temper = ind.creatureId.startsWith('portunus_') ? 1.15 : ind.creatureId.startsWith('charybdis_') ? 1.05 : 0.5;
  const size = Math.max(0.4, Math.min(1.2, ind.sizeCm / 12));
  return Math.max(0, Math.min(0.85, base * temper * size));
}

/**
 * 문어가 열린 통발에서 빠져나가기까지 걸리는 시간(초). 실제로 문어는 통발을 올려 두면 몇 초 만에 입구로 몸을 밀어 낸다.
 * 클수록 느리고(입구가 좁다) · 낙지는 빠르다. `rng`로 사람마다 조금씩 다르다.
 */
export function octopusEscapeSec(ind: Pick<TrapIndividual, 'creatureId' | 'sizeCm'>, rng: () => number = Math.random): number {
  const small = ind.creatureId === 'octopus_minor';
  const base = small ? 9 : 13 + Math.min(8, Math.max(0, ind.sizeCm - 30) / 6);
  return base * (0.85 + rng() * 0.3);
}

/**
 * 409(14) 바구니에 쏟아 둔 것이 제 힘으로 테두리를 넘기까지 걸리는 시간(초). 0 = 시간으로 정하지 않는다.
 * 문어는 곧장 나가고, 장어는 머리를 얹고 미끄러져 넘고, 게는 옆걸음으로 다리를 걸어 넘는다(꽃게는 헤엄다리라 기어오르기가 서툴다). 소라 · 군소는 몇 분 걸린다.
 * 물고기 · 새우는 튀다가 우연히 넘으니 시간이 없고(3D 창이 뛰는 몸으로 정한다), 전복 · 삿갓조개는 달라붙어 있고, 갑오징어는 땅에서 기지 못한다.
 */
export function trapEscapeSec(ind: Pick<TrapIndividual, 'creatureId' | 'isFishSpecies' | 'sizeCm'>, rng: () => number = Math.random): number {
  const id = ind.creatureId, vary = 0.85 + rng() * 0.3;
  switch (trapCatchKind(ind)) {
    case 'octopus': return octopusEscapeSec(ind, rng);
    case 'eel': return 45 * vary;
    case 'crab': return (id.startsWith('hemigrapsus_') ? 40 : id.startsWith('portunus_') ? 100 : 65) * vary;
    case 'snail': return /^(haliotis|cellana)_/.test(id) ? 0 : 150 * vary;
    default: return 0;
  }
}

/**
 * 409(6) 먹장어가 손에서 매듭으로 빠져나가는 시간 — 잡힌 뒤 버티는 시간 · 매듭이 꼬리에서 머리까지 밀려가는 시간(초).
 * 실제 먹장어는 꼬리에 옭매듭을 지어 머리 쪽으로 밀며 잡은 것을 밀어 내고 빠져나온다. 장갑을 끼면 더 오래 쥔다. 다른 생물은 null.
 */
export function hagfishKnot(ind: Pick<TrapIndividual, 'creatureId'>, gloves = false, rng: () => number = Math.random): { delaySec: number; runSec: number } | null {
  if (ind.creatureId !== 'hagfish') return null;
  return { delaySec: (gloves ? 6 : 3.5) * (0.85 + rng() * 0.3), runSec: 4.2 };
}

/** 단지형 통발(속이 안 보임) — 흔들어 빼낼 때 한 번 흔든 양(px)으로 쌓이는 몫. 1이 되면 문어가 미끄러져 나온다 */
export function potShakeGain(dxPx: number, dyPx = 0, trap: PotShakeTrap = 'net'): number {
  const mode = potShakeMode(dxPx, dyPx);
  if (mode === 'tap') return Math.min(0.22, Math.abs(dyPx) / 180) * POT_SHAKE_FACTOR[trap].tap;
  return Math.min(0.18, Math.abs(dxPx) / 220) * POT_SHAKE_FACTOR[trap].lateral;
}

/** 흔드는 통발 모양 — 문어 단지(목이 좁고 속이 둥근 질그릇) · PVC 단지(곧은 관) · 그 밖의 그물 통발 */
export type PotShakeTrap = 'pot' | 'pvc' | 'net';
/**
 * 409(2) 흔드는 방향(사용자 결정 「흔드는 방향도」) — 좌우로 흔들기(lateral) · 거꾸로 들고 위아래로 탁탁 털기(tap).
 * 실제로 문어 단지는 둥근 속에 문어가 몸을 끼워 버티므로 옆으로 돌리는 것보다 거꾸로 들고 털어야 빠진다(중력 + 충격).
 * 곧은 PVC 관은 옆으로 흔들면 몸이 관을 따라 미끄러져 잘 나오고, 털기는 조금 덜 듣는다. 그물 통발은 옆 흔들기가 기본.
 */
export const POT_SHAKE_FACTOR: Readonly<Record<PotShakeTrap, { lateral: number; tap: number }>> = {
  pot: { lateral: 0.65, tap: 1.35 },
  pvc: { lateral: 1.15, tap: 0.9 },
  net: { lateral: 1, tap: 0.8 },
};
/** 끈 방향으로 흔드는 방식 — 세로가 가로보다 크면 털기 */
export function potShakeMode(dxPx: number, dyPx = 0): 'lateral' | 'tap' {
  return Math.abs(dyPx) > Math.abs(dxPx) * 1.2 ? 'tap' : 'lateral';
}

// ─────────────────────────────────────────────
// 409 — 문 열고 쏟아 고르기: 그물에 붙어 버티는 것 · 미끄러운 것
// ─────────────────────────────────────────────

/**
 * 통발을 기울여 쏟을 때 그물(단지 벽)에 붙어 버티는 힘 — 흔든 몫(`potShakeGain` 합)이 이만큼 쌓여야 떨어진다.
 * 0이면 기울이자마자 쏟아진다. 실제로 게는 다리 끝으로 그물눈을 움켜쥐고(클수록 세다), 문어는 빨판으로 벽에 붙고,
 * 고둥 · 전복은 발로 붙는다. 장어 · 물고기는 미끄러워 먼저 쏟아지고 새우는 거의 버티지 못한다.
 * 단지(문어 단지 · 관)에 든 문어는 속이 좁아 더 버틴다.
 */
export function trapClingHold(ind: Pick<TrapIndividual, 'creatureId' | 'isFishSpecies' | 'sizeCm'>, inPot = false): number {
  const k = trapCatchKind(ind), s = Math.max(0.5, Math.min(1.6, ind.sizeCm / 12));
  switch (k) {
    case 'crab': return 0.35 + 0.35 * s;
    case 'octopus': return (ind.creatureId === 'octopus_minor' ? 0.7 : 1.1) * (inPot ? 1.4 : 1);
    case 'snail': return ind.creatureId.startsWith('haliotis_') ? 1.5 : 0.8;
    case 'cuttle': return 0.15;
    case 'shrimp': return 0.08;
    default: return 0;
  }
}

/** 미끄러운 것(장어 · 먹장어)을 집을 때 손에서 빠질 몫(0~1) — 장갑이면 크게 준다 · 클수록 힘이 세다 */
export function slipperyGrabChance(ind: Pick<TrapIndividual, 'creatureId' | 'isFishSpecies' | 'sizeCm'>, gloves: boolean): number {
  if (trapCatchKind(ind) !== 'eel') return 0;
  const slime = ind.creatureId === 'hagfish' ? 1.3 : 1;
  const size = Math.max(0.6, Math.min(1.4, ind.sizeCm / 50));
  return Math.min(0.8, 0.32 * slime * size * (gloves ? 0.3 : 1));
}

/** 당기는 손에 오는 무게로 짐작 — 통발 무게를 빼고 든 것만(kg) */
export type TrapWeightHint = 'heavy' | 'some' | 'light';
export function trapWeightHint(catchKg: number, massKg: number): TrapWeightHint {
  if (catchKg >= Math.max(0.9, massKg * 0.6)) return 'heavy';
  if (catchKg >= 0.15) return 'some';
  return 'light';
}
