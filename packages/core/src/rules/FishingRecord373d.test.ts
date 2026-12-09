import { describe, expect, it } from 'vitest';
import { fp3dShoeOf, SHOE_SLIP, hookReleaseSurvival, fishPersonaOf, soakDurationMs, gaffUndersizePatrolChance, injuryStatusOf, rodDropBreaksTip, FP_LOW_HP_LINES } from './FishingRecord373d.js';
import { chillRatePerHour, getStatusEffect } from '../types/StatusEffects.js';
import { enforcementFineWon } from '../simulation/ForagingEngine.js';

describe('373 D 기록 · 신발 · 단속 · 젖음', () => {
  it('신발 — 이름이 먼저 · 생김새 · 없으면 운동화', () => {
    expect(fp3dShoeOf('sneakers', '스파이크 갯바위화')).toBe('spike');
    expect(fp3dShoeOf('rubber', '갯바위 단화')).toBe('rubber');
    expect(fp3dShoeOf('boots', '장화')).toBe('boots');
    expect(fp3dShoeOf(undefined, null)).toBe('sneaker');
    expect(SHOE_SLIP.rubber).toBe(0.45); expect(SHOE_SLIP.spike).toBe(0.32); expect(SHOE_SLIP.boots).toBe(0.8);
  });
  it('목구멍에 삼킨 고기는 놓아줘도 살기 어렵다', () => {
    expect(hookReleaseSurvival('throat')).toBeLessThan(0.5);
    expect(hookReleaseSurvival('lip')).toBeGreaterThan(0.9);
  });
  it('성향 한 줄', () => { expect(fishPersonaOf('stubborn')?.line).toContain('버틴'); expect(fishPersonaOf('x')).toBeNull(); });
  it('단속 — 출입통제 100만 원 · 금지체장 80만 원 · 밤엔 덜', () => {
    expect(enforcementFineWon(5_000_000, 'restricted')).toBe(1_000_000);
    expect(enforcementFineWon(5_000_000, 'sizeSeason')).toBe(800_000);
    expect(gaffUndersizePatrolChance(true)).toBeLessThan(gaffUndersizePatrolChance(false));
  });
  it('젖은 옷 — 비가 그쳐도 추우면 오한이 쌓인다', () => {
    expect(soakDurationMs(1)).toBe(30 * 60_000);
    expect(soakDurationMs(0.1)).toBe(0);
    const dry = chillRatePerHour({ feelsLikeC: 10, raining: false });
    const wet = chillRatePerHour({ feelsLikeC: 10, raining: false, soaked: 1 });
    expect(dry).toBe(0); expect(wet).toBeGreaterThan(0);
  });
});

describe('373 E 다친 몸 · 대 놓침', () => {
  it('다침은 게임 몸 상태로 — 타박은 남기지 않는다', () => {
    expect(injuryStatusOf('scrape')).toBe('bleed');
    expect(injuryStatusOf('wrist')).toBe('sprain_wrist');
    expect(injuryStatusOf('ankle')).toBe('sprain_ankle');
    expect(injuryStatusOf('fracture')).toBe('fracture');
    expect(injuryStatusOf('bruise')).toBeNull();
    expect(getStatusEffect('sprain_wrist')?.cure).toBe('bandage');
    expect(getStatusEffect('sprain_ankle')?.moveMult).toBe(0.85);
  });
  it('대 놓침 — 30%면 초릿대가 부서진다', () => {
    expect(rodDropBreaksTip(0.29)).toBe(true);
    expect(rodDropBreaksTip(0.31)).toBe(false);
  });
  it('체력 혼잣말 문턱은 높은 것부터', () => {
    const b = FP_LOW_HP_LINES.map((l) => l.below);
    expect([...b].sort((x, y) => y - x)).toEqual(b);
  });
});
