/**
 * @file ParkedRod375b.test.ts
 * @description 375(2) — 거치대 밑걸림을 잠시 끈다(`noSnag` · 1인칭 밑걸림이 3D로 옮겨지기 전까지 — 사용자 결정).
 */
import { describe, it, expect } from 'vitest';
import { stepParkedRod } from './ParkedRodSim.js';
import type { ParkedRodState } from '../types/SnagDrag.js';

function rod(): ParkedRodState {
  return {
    id: 'r', regionId: 'gangwon_sokcho', mapKey: 'k', x: 0, y: 0, landX: 0, landY: 100, parkedAtMs: 0,
    launch: { zMaxM: 8, castDistanceM: 30, reefSeed: 1, shoreKind: 'gravel' } as unknown as ParkedRodState['launch'],
    rig: { distM: 30, floatX: 0, baitX: 0, baitZ: 8, settled: true, lineOutM: 30 },
    biteProbPerSec: 0, onReef: true, snagRisk: 50, sinkerG: 5, phase: 'waiting', phaseAtMs: 0,
  };
}

describe('375(2) 거치대 밑걸림 끔', () => {
  const env = { dtSec: 0.25, flow01: 1, waveM: 3, baitless: true, selfHookChance: 0, tanglePerSec: 0, nowMs: 0, rng: () => 0 };
  it('굴러도 밑걸림을 굴리지 않으면 걸리지 않는다', () => {
    const r = rod();
    for (let i = 0; i < 200; i++) expect(stepParkedRod(r, { ...env, noSnag: true })).not.toBe('snagged');
    expect(r.phase).toBe('waiting');
  });
  it('끄지 않으면 같은 조건에서 걸린다(대조)', () => {
    const r = rod();
    let got = false;
    for (let i = 0; i < 200 && !got; i++) got = stepParkedRod(r, env) === 'snagged';
    expect(got).toBe(true);
  });
});
