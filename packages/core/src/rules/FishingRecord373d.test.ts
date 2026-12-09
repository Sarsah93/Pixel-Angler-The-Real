import { describe, expect, it } from 'vitest';
import { fp3dShoeOf, SHOE_SLIP, hookReleaseSurvival, fishPersonaOf, soakDurationMs, gaffUndersizePatrolChance } from './FishingRecord373d.js';
import { chillRatePerHour } from '../types/StatusEffects.js';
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
