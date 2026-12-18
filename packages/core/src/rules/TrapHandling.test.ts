/**
 * 408차 — 통발 손맛: 던지기 · 바닥 · 끌어 올리기 · 고르기.
 */
import { describe, it, expect } from 'vitest';
import { trapThrowPlan, trapMassKg, trapBottomAt, TrapHaul, trapReleaseReason, trapSortMistakes, TRAP_ROPE_M, trapCatchKind, crabPinchChance, octopusEscapeSec, potShakeGain, trapWeightHint } from './TrapHandling.js';
import { rollTrapIndividuals, type TrapDeploymentContext } from '../simulation/TrapSystem.js';
import { getTrapById } from '../db-schema/TrapDatabase.js';
import type { DeployedTrap } from '../types/Activities.js';

function seq(vals: number[]): () => number { let i = 0; return () => vals[i++ % vals.length]; }

describe('408 던지기', () => {
  it('누른 만큼 멀리 · 무거우면 덜 · 줄 끝에서 멈춤', () => {
    const light = trapMassKg({ id: 'trap_crab_basic', type: 'crab_pot' });
    const heavy = trapMassKg({ id: 'trap_octopus_earthen', type: 'octopus_trap' });
    const short = trapThrowPlan(0.2, 12, light).distM;
    const full = trapThrowPlan(1.1, 12, light).distM;
    expect(short).toBeLessThan(full);
    expect(full).toBeGreaterThan(9);
    expect(trapThrowPlan(1.1, 12, heavy).distM).toBeLessThan(full);
    expect(trapThrowPlan(3, 12, light).over01).toBeGreaterThan(0);
    expect(trapThrowPlan(1.1, 30, 0.4, 6).ropeStopped).toBe(true);
    expect(trapThrowPlan(1.1, 30, 0.4).distM).toBeLessThanOrEqual(TRAP_ROPE_M);
  });
  it('같은 칸은 같은 바닥 · 바위 몫 0이면 바위 없음', () => {
    expect(trapBottomAt(10, 20, 'k', 0.35)).toBe(trapBottomAt(11, 20, 'k', 0.35));
    for (let x = 0; x < 60; x += 3) expect(trapBottomAt(x, 5, 'k', 0)).not.toBe('reef');
    let reef = 0;
    for (let x = 0; x < 300; x += 3) if (trapBottomAt(x, 7, 'k', 1) === 'reef') reef++;
    expect(reef).toBe(100);
  });
});

describe('408 끌어 올리기', () => {
  const base = { distM: 10, depthM: 4, massKg: 1.2, catchKg: 1, bottom: 'sand' as const, lively: 0, strength: 12 };
  it('번갈아 당기면 바닥 → 물속 → 공중 → 끝', () => {
    const h = new TrapHaul({ ...base, rng: () => 0.9 });
    const seen = new Set<string>();
    for (let i = 0; i < 200 && h.phase !== 'done'; i++) { h.stroke(i % 2 ? 'R' : 'L'); seen.add(h.phase); }
    expect(h.phase).toBe('done');
    expect([...seen]).toEqual(expect.arrayContaining(['water', 'air', 'done']));
  });
  it('같은 손 두 번이면 미끄러진다', () => {
    const h = new TrapHaul({ ...base, rng: () => 0.9 });
    h.stroke('L'); h.stroke('R'); const before = h.inM;
    expect(h.stroke('R').slipped).toBe(true);
    expect(h.inM).toBeLessThan(before);
  });
  it('물에서 나오면 무겁다', () => {
    const h = new TrapHaul({ ...base, rng: () => 0.9 });
    const phase = (): string => h.phase;
    let i = 0;
    while (phase() !== 'water' && i++ < 200) h.stroke(i % 2 ? 'L' : 'R');
    const tw = h.tension();
    while (phase() !== 'air' && i++ < 400) h.stroke(i % 2 ? 'L' : 'R');
    expect(h.tension()).toBeGreaterThan(tw);
  });
  it('바위에 걸리면 당겨도 안 오고 쓸린다 · 흔들면 빠진다', () => {
    const h = new TrapHaul({ ...base, bottom: 'reef', rng: seq([0.0, 0.1]) });
    h.stroke('L');
    expect(h.snagged).toBe(true);
    const c0 = h.chafe01;
    h.stroke('R');
    expect(h.chafe01).toBeGreaterThan(c0);
    let freed = false;
    for (let i = 0; i < 30 && !freed; i++) freed = h.shake(i % 2 ? 40 : -40);
    expect(freed).toBe(true);
  });
  it('걸린 채 계속 당기면 끊어진다', () => {
    const h = new TrapHaul({ ...base, bottom: 'reef', rng: () => 0 });
    h.stroke('L');
    for (let i = 0; i < 40 && h.phase !== 'snapped'; i++) h.stroke(i % 2 ? 'L' : 'R');
    expect(h.phase).toBe('snapped');
  });
  it('너무 무거우면 못 당긴다', () => {
    const h = new TrapHaul({ ...base, catchKg: 40, rng: () => 0.9 });
    h.stroke('L');
    expect(h.stroke('R').tooHeavy).toBe(true);
  });
  it('산 것이 들면 줄이 움찔한다', () => {
    const h = new TrapHaul({ ...base, lively: 1, rng: () => 0.1 });
    let max = 0;
    for (let i = 0; i < 60; i++) { h.tick(0.1); max = Math.max(max, h.jerk01); }
    expect(max).toBeGreaterThan(0.5);
  });
});

describe('408 한 마리씩 · 고르기', () => {
  const trap = (id: string): DeployedTrap => ({
    instanceId: 't', trapSpecId: id, spotId: 's', tileX: 0, tileY: 0, deployedAt: new Date(), nextCheckAt: new Date(),
    baitItemId: 'b', baitRemainingRatio: 1, catchInside: [], isLostOrDamaged: false,
  });
  const ctx: TrapDeploymentContext = { spotType: 'breakwater', depthM: 6, tide: {} as TrapDeploymentContext['tide'], month: 6, day: 10, regionId: 'busan_gamcheon', currentStrength: 0.5 };
  it('한 마리마다 크기 · 무게 · 용량 안', () => {
    const spec = getTrapById('trap_crab_basic');
    expect(spec).toBeTruthy();
    let n = 0;
    for (let k = 0; k < 40; k++) {
      const out = rollTrapIndividuals(trap('trap_crab_basic'), ctx, 8);
      n += out.length;
      expect(out.reduce((s, i) => s + i.weightG, 0)).toBeLessThanOrEqual(spec!.maxCapacityG);
      for (const i of out) { expect(i.sizeCm).toBeGreaterThan(0); expect(i.weightG).toBeGreaterThan(0); }
    }
    expect(n).toBeGreaterThan(0);
  });
  it('돌려보낼 까닭 · 잘못 담은 수', () => {
    expect(trapReleaseReason({ undersized: false, closed: false })).toBeNull();
    expect(trapReleaseReason({ undersized: true, closed: false })).toBe('undersized');
    expect(trapReleaseReason({ undersized: false, closed: false, berried: true })).toBe('berried');
    expect(trapSortMistakes([{ undersized: true, closed: false }, { undersized: false, closed: false }])).toBe(1);
  });
});

describe('408(2) 작은 3D 창 판정', () => {
  it('갈래 — 게 · 새우 · 문어 · 고둥 · 장어 · 물고기', () => {
    expect(trapCatchKind({ creatureId: 'portunus_trituberculatus' })).toBe('crab');
    expect(trapCatchKind({ creatureId: 'charybdis_japonica' })).toBe('crab');
    expect(trapCatchKind({ creatureId: 'pandalus_hypsinotus' })).toBe('shrimp');
    expect(trapCatchKind({ creatureId: 'octopus_vulgaris' })).toBe('octopus');
    expect(trapCatchKind({ creatureId: 'turbo_cornutus' })).toBe('snail');
    expect(trapCatchKind({ creatureId: 'conger_eel', isFishSpecies: true })).toBe('eel');
    expect(trapCatchKind({ creatureId: 'sandfish', isFishSpecies: true })).toBe('fish');
  });
  it('게는 뒤에서 잡으면 거의 안 물리고 정면이 가장 위험', () => {
    const c = { creatureId: 'portunus_trituberculatus', sizeCm: 14 };
    const back = crabPinchChance(0, c), side = crabPinchChance(90, c), front = crabPinchChance(180, c);
    expect(back).toBeLessThan(0.06);
    expect(side).toBeGreaterThan(back);
    expect(front).toBeGreaterThan(side);
    expect(front).toBeLessThanOrEqual(0.85);
    // 작은 게는 덜 아프다
    expect(crabPinchChance(180, { creatureId: 'hemigrapsus_sanguineus', sizeCm: 3 })).toBeLessThan(front * 0.3);
  });
  it('문어는 몇 초 안에 빠져나간다 — 낙지가 빠르다', () => {
    const big = octopusEscapeSec({ creatureId: 'octopus_vulgaris', sizeCm: 60 }, () => 0.5);
    const nakji = octopusEscapeSec({ creatureId: 'octopus_minor', sizeCm: 40 }, () => 0.5);
    expect(nakji).toBeLessThan(big);
    expect(nakji).toBeGreaterThan(5);
    expect(big).toBeLessThan(30);
  });
  it('단지 흔들기 몫 · 무게 짐작', () => {
    expect(potShakeGain(0)).toBe(0);
    expect(potShakeGain(1000)).toBeCloseTo(0.18);
    expect(trapWeightHint(2.0, 1.2)).toBe('heavy');
    expect(trapWeightHint(0.4, 1.2)).toBe('some');
    expect(trapWeightHint(0.05, 1.2)).toBe('light');
  });
});
