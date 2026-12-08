/**
 * @file RetrieveTension371c.test.ts
 * @description 371(3) 회수 장력 · 초릿대 처짐 — 채비 무게 · 바닥 · 루어마다 다르게, 같은 입력이면 같게
 */
import { describe, expect, it } from 'vitest';
import { lureWobbleOf, retrieveTension, rodTipDeflection, waterDragG, type RetrieveTensionInput } from './RetrieveTension.js';

const base: RetrieveTensionInput = { kind: 'float', rigWeightG: 3, floatBuoyG: 8, medium: 'surface', bottom: 'sand', wobble: 'none', speedMps: 0.7, tSec: 0, crankHz: 2.5, waveM: 0 };
const floatRod = { use: 'float_iso' as const, loadG: [3, 15] as [number, number] };
const surfRod = { use: 'surf' as const, loadG: [56, 113] as [number, number] };

describe('371(3) 회수 장력', () => {
  it('물저항은 속도 제곱', () => {
    expect(waterDragG(1e-4, 2) / waterDragG(1e-4, 1)).toBeCloseTo(4, 5);
  });
  it('찌 채비는 가볍고, 원투 봉돌 바닥 끌기는 무겁다 · 들어 올리면 가장 무겁다', () => {
    const fl = retrieveTension(base).steadyG;
    const sk = retrieveTension({ ...base, kind: 'sinker', rigWeightG: 94, floatBuoyG: 0, medium: 'bottom' }).steadyG;
    const air = retrieveTension({ ...base, kind: 'sinker', rigWeightG: 94, floatBuoyG: 0, medium: 'air' }).steadyG;
    expect(fl).toBeGreaterThan(2); expect(fl).toBeLessThan(25);
    expect(sk).toBeGreaterThan(30); expect(sk).toBeLessThan(70);
    expect(air).toBeGreaterThan(sk);
  });
  it('바위 바닥은 덜컥(같은 시각이면 같은 값)', () => {
    const inp = { ...base, kind: 'sinker' as const, rigWeightG: 30, floatBuoyG: 0, medium: 'bottom' as const, bottom: 'rock' as const, crankHz: 0 };
    let spikes = 0;
    for (let i = 0; i < 200; i++) { const r = retrieveTension({ ...inp, tSec: i * 0.3 + 0.01 }); if (r.totalG > r.steadyG * 1.5) spikes++; }
    expect(spikes).toBeGreaterThan(40); expect(spikes).toBeLessThan(160);
    expect(retrieveTension({ ...inp, tSec: 3.21 }).totalG).toBe(retrieveTension({ ...inp, tSec: 3.21 }).totalG);
    // 모래는 덜컥 없음
    const sand = retrieveTension({ ...inp, bottom: 'sand', tSec: 3.21 });
    expect(sand.totalG).toBeCloseTo(sand.steadyG, 6);
  });
  it('루어 떨림 · 핸들 주기 · 파도가 장력을 흔든다', () => {
    const lure = { ...base, kind: 'lure' as const, rigWeightG: 15, floatBuoyG: 0, medium: 'midwater' as const, wobble: 'minnow' as const, crankHz: 0 };
    const vals = Array.from({ length: 40 }, (_, i) => retrieveTension({ ...lure, tSec: i / 80 }).totalG);
    expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(1);
    const wave = Array.from({ length: 40 }, (_, i) => retrieveTension({ ...base, crankHz: 0, waveM: 1.2, tSec: i * 0.2 }).totalG);
    expect(Math.max(...wave) - Math.min(...wave)).toBeGreaterThan(2);
  });
  it('대 처짐 — 무른 찌낚시대가 같은 장력에 더 휜다 · 상한 0.12 · 휨새', () => {
    const a = rodTipDeflection(20, floatRod), b = rodTipDeflection(20, surfRod);
    expect(a.frac).toBeGreaterThan(b.frac);
    expect(rodTipDeflection(1e6, floatRod).frac).toBeLessThanOrEqual(0.12);
    expect(rodTipDeflection(0, floatRod).frac).toBe(0);
    expect(b.p).toBeGreaterThan(a.p);
  });
  it('루어 이름 → 떨림', () => {
    expect(lureWobbleOf('싱킹 미노우 9cm')).toBe('minnow');
    expect(lureWobbleOf('메탈지그 40g')).toBe('metal');
    expect(lureWobbleOf('지그헤드 3g')).toBe('soft');
    expect(lureWobbleOf('바이브레이션 20g')).toBe('vib');
    expect(lureWobbleOf('에기 3.5호')).toBe('egi');
  });
});
