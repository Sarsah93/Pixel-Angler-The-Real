/**
 * 362 던지기 — 놓는 때 표적 · 실수 · 채비별 휘두름 · 비행 높이(loft) 시험
 */
import { describe, expect, it } from 'vitest';
import { CAST_STYLES, castStyleOf, castTheta, evaluateCastRelease, swingReleaseT, swingTheta } from './CastRelease.js';
import { simulateCastTrajectory } from './CastingPhysicsEngine.js';

const base = { half: 0.1, reel: 'spin' as const, naturalBait: false, windup: 0, obstacleBehind: false };
const always = (v: number) => () => v;

describe('362 놓는 때 표적', () => {
  it('표적 안이면 실수 없이 정투(산포 절반)', () => {
    const r = evaluateCastRelease({ ...base, power: 0.55, target: 0.6, rand: always(0) });
    expect(r.onTarget).toBe(true);
    expect(r.flaw).toBe('none');
    expect(r.driftDeg).toBe(0);
    expect(r.scatterMult).toBe(0.5);
  });
  it('조금 벗어나면 옆으로 조금 샐 뿐(적당한 정도)', () => {
    const r = evaluateCastRelease({ ...base, power: 0.75, target: 0.6, rand: always(0.99) });
    expect(r.onTarget).toBe(false);
    expect(r.flaw).toBe('none');
    expect(Math.abs(r.driftDeg)).toBeGreaterThan(0);
    expect(Math.abs(r.driftDeg)).toBeLessThanOrEqual(18);
  });
  it('베이트릴을 세게 놓으면 백래시가 날 수 있다 · 스피닝은 백래시가 없다', () => {
    const bait = evaluateCastRelease({ ...base, reel: 'bait', power: 1, target: 0.4, rand: always(0.01) });
    expect(bait.flaw).toBe('backlash');
    const spin = evaluateCastRelease({ ...base, power: 1, target: 0.4, rand: always(0.01) });
    expect(spin.flaw).not.toBe('backlash');
  });
  it('약하게 놓으면 짧게 떨어질 수 있다', () => {
    const r = evaluateCastRelease({ ...base, power: 0.1, target: 0.8, rand: always(0.3) });
    expect(r.flaw).toBe('short');
    expect(r.powerMult).toBeLessThan(1);
  });
  it('크게 젖혔는데 뒤에 벽이 있으면 걸릴 수 있다 · 젖히지 않으면 안 걸린다', () => {
    expect(evaluateCastRelease({ ...base, windup: 1, obstacleBehind: true, power: 0.6, target: 0.6, rand: always(0.1) }).flaw).toBe('snag');
    expect(evaluateCastRelease({ ...base, windup: 0, obstacleBehind: true, power: 0.6, target: 0.6, rand: always(0.1) }).flaw).toBe('none');
  });
  it('닿지 못하는 곳(표적 null)은 가장 센 쪽이 표적', () => {
    expect(evaluateCastRelease({ ...base, power: 0.95, target: null, rand: always(0.5) }).onTarget).toBe(true);
  });
});

describe('362 채비별 휘두름', () => {
  it('종류 고르기', () => {
    expect(castStyleOf({ lure: true, egi: true, hasFloat: false, heavySinker: false })).toBe('egi');
    expect(castStyleOf({ lure: true, egi: false, hasFloat: false, heavySinker: false })).toBe('lure');
    expect(castStyleOf({ lure: false, egi: false, hasFloat: false, heavySinker: true })).toBe('surf');
    expect(castStyleOf({ lure: false, egi: false, hasFloat: true, heavySinker: true })).toBe('float');
  });
  it('힘이 셀수록 더 젖힌다 · 젖힘이 더 싣는다', () => {
    const s = CAST_STYLES.surf;
    expect(castTheta(s, 1)).toBeGreaterThan(castTheta(s, 0));
    expect(castTheta(s, 0.5, 1)).toBeGreaterThan(castTheta(s, 0.5, 0));
  });
  it('휘두름은 젖힌 자리에서 끝 자리로 · 놓는 순간은 그 사이', () => {
    for (const s of Object.values(CAST_STYLES)) {
      const from = castTheta(s, 0.7);
      expect(swingTheta(s, from, 0)).toBeCloseTo(from);
      expect(swingTheta(s, from, 1)).toBeCloseTo(s.thetaFollow);
      const rt = swingReleaseT(s, from);
      expect(rt).toBeGreaterThan(0);
      expect(rt).toBeLessThan(1);
      expect(swingTheta(s, from, rt)).toBeCloseTo(s.thetaRelease, 0);
    }
  });
  it('비행 높이(loft)는 비거리를 크게 바꾸지 않고 높이만 바꾼다', () => {
    const p = { originX: 0, originY: 0, dirX: 1, dirY: 0, power: 0.7, strength: 12, wind: { x: 0, y: 0 }, airDragCd: 0.4 };
    const lo = simulateCastTrajectory({ ...p, loft: 0.8 }), hi = simulateCastTrajectory({ ...p, loft: 1.3 });
    const dist = (t: { x: number }[]) => t[t.length - 1]!.x;
    const top = (t: { z: number }[]) => Math.max(...t.map((q) => q.z));
    expect(top(hi)).toBeGreaterThan(top(lo) * 1.8);
    expect(Math.abs(dist(hi) - dist(lo)) / dist(lo)).toBeLessThan(0.35);
  });
});
