import { describe, expect, it } from 'vitest';
import { WAVE_KINDS, WaveField, inBoatArc, ringAmp, swellHeight, tideDriftSpeed } from './WaveField.js';

describe('WaveField', () => {
  it('떨어진 것의 물결은 어선 물결보다 훨씬 작다', () => {
    expect(WAVE_KINDS.drop.amp).toBeLessThan(WAVE_KINDS.boat_small.amp * 0.3);
    expect(WAVE_KINDS.cast.amp).toBeLessThan(WAVE_KINDS.drop.amp);
  });

  it('고리는 커지며 낮아지고 수명이 끝나면 사라진다', () => {
    const f = new WaveField();
    const r = f.emit('boat_large', 0, 0);
    f.step(0.2);
    const a1 = ringAmp(r);
    for (let i = 0; i < 20; i++) f.step(0.25);
    expect(ringAmp(r)).toBeLessThan(a1);
    for (let i = 0; i < 60; i++) f.step(0.25);
    expect(f.rings.length).toBe(0);
  });

  it('띠 마루가 지나간 자리를 crossing이 잡는다 — 띠가 아직 안 온 곳은 0', () => {
    const f = new WaveField();
    f.emit('drop', 0, 0);
    for (let i = 0; i < 4; i++) f.step(0.25);   // 반지름 42px(한 걸음은 0.25초까지)
    expect(f.crossing(40, 0, 0.1)).toBeGreaterThan(0);
    expect(f.crossing(200, 0, 0.1)).toBe(0);
  });

  it('배 고리는 V자 두 갈래(뱃머리 옆)로만 퍼진다 — 앞쪽에는 없다', () => {
    // 뱃머리 위(0) → 오른쪽 · 왼쪽 옆은 안 · 바로 앞은 밖
    expect(inBoatArc(0, 100, 10)).toBe(true);
    expect(inBoatArc(0, -100, 10)).toBe(true);
    expect(inBoatArc(0, 0, -100)).toBe(false);
  });

  it('바탕 너울은 파고가 클수록 크다', () => {
    const env = { waveM: 0.3, windMs: 2, windFromDeg: 270, currentStrength: 0.5, flowMult: 1 };
    let lo = 0, hi = 0;
    for (let i = 0; i < 200; i++) {
      lo = Math.max(lo, Math.abs(swellHeight(i * 7, i * 3, i * 0.1, env)));
      hi = Math.max(hi, Math.abs(swellHeight(i * 7, i * 3, i * 0.1, { ...env, waveM: 2.5 })));
    }
    expect(hi).toBeGreaterThan(lo * 2);
  });

  it('물 흐름은 사리 · 중물이 조금 · 물돌이보다 훨씬 빠르다', () => {
    const fast = tideDriftSpeed({ currentStrength: 1, flowMult: 1.3 });
    const slack = tideDriftSpeed({ currentStrength: 0.05, flowMult: 0.25 });
    expect(fast).toBeGreaterThan(slack * 10);
  });
});
