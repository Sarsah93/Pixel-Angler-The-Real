/**
 * @file FightLateral374b.test.ts
 * @description 374(2) — 옆 달림은 두 수 다 맞다(따라 눕히기 = 힘 빼기 · 맞받아 눕히기 = 머리 돌리기, 하중 조금 더)
 *   · 대를 곧게 겨누면(완충 0) 몸부림이 줄에 더 간다.
 */
import { describe, it, expect } from 'vitest';
import { FightingPhase } from './FightingPhase.js';
import { TUNING } from '../config/tuning.js';

const mk = (): FightingPhase => new FightingPhase({
  powerFactor: 0.7, tackleA: 0.7, patternWeights: { jump: 0, dive: 0, lateral: 1 }, intervalMult: 1, mouthFragility: 0,
  weightKg: 2, burstMult: 2.2, bodyForm: 'roundish', lineCapacityKg: 12, reelDragKg: 7, baseEscapePerSec: 0,
});
/** 옆 달림을 바로 일으키고(오른쪽) 0.5초 버틴 뒤의 요구 장력 */
const demandAfter = (steer: -1 | 0 | 1, cushion?: number): number => {
  const f = mk();
  f.revive(0, 5, () => 0.9);   // d = 0 → 횡이동 · rnd 0.9 → 오른쪽(+1)
  let st = f.update({ dtSec: 0.05, holding: false, reeling: false, steerDir: steer, dragKg: 11, rodCushion: cushion });
  for (let i = 0; i < 9; i++) st = f.update({ dtSec: 0.05, holding: false, reeling: false, steerDir: steer, dragKg: 11, rodCushion: cushion });
  return st.demandKg;
};

describe('374(2) 옆 달림 · 곧게 겨눔', () => {
  it('따라 눕히기 < 가만히 < 맞받아 눕히기(사이드 프레셔)', () => {
    const follow = demandAfter(1), idle = demandAfter(0), counter = demandAfter(-1);
    expect(follow).toBeLessThan(idle);
    expect(counter).toBeGreaterThan(idle);
    expect(counter / idle).toBeLessThan(TUNING.fightPhys.counterSteerMult + 0.01);
  });
  it('대를 곧게 겨누면(완충 0) 몸부림 몫이 커진다 · 완충을 주지 않은 옛 호출부는 그대로', () => {
    const bent = demandAfter(0, 1), straight = demandAfter(0, 0), legacy = demandAfter(0);
    expect(straight).toBeGreaterThan(bent * 1.2);
    expect(legacy).toBeCloseTo(bent, 6);
  });
});
