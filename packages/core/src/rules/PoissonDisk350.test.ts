/** 350차 — 푸아송 디스크(브리드슨): 최소 간격 · 범위 · 결정성 · 고른 채움 · 자리마다 다른 간격 */
import { describe, expect, it } from 'vitest';
import { poissonDisk } from './PoissonDisk.js';

const pairs = (p: number[]): number => {
  let m = Infinity;
  for (let i = 0; i < p.length; i += 2) for (let j = i + 2; j < p.length; j += 2) m = Math.min(m, Math.hypot(p[i]! - p[j]!, p[i + 1]! - p[j + 1]!));
  return m;
};

describe('poissonDisk', () => {
  const base = { x0: 0, y0: 0, x1: 640, y1: 640, rMin: 40, rMax: 40, radius: () => 40, seed: 7 };
  it('어떤 두 점도 최소 간격보다 가깝지 않고 범위 안이다', () => {
    const p = poissonDisk(base);
    expect(pairs(p)).toBeGreaterThanOrEqual(40);
    for (let i = 0; i < p.length; i += 2) { expect(p[i]).toBeGreaterThanOrEqual(0); expect(p[i]).toBeLessThan(640); }
  });
  it('빈틈 없이 채운다 — 밀도 0.4 ~ 0.75 / r²', () => {
    const n = poissonDisk(base).length / 2, dens = n / (640 * 640) * 40 * 40;
    expect(dens).toBeGreaterThan(0.4); expect(dens).toBeLessThan(0.75);
  });
  it('같은 씨앗이면 같은 점', () => { expect(poissonDisk(base)).toEqual(poissonDisk(base)); });
  it('놓지 못하는 자리는 비운다', () => {
    const p = poissonDisk({ ...base, valid: (x) => x < 320 });
    for (let i = 0; i < p.length; i += 2) expect(p[i]).toBeLessThan(320);
  });
  it('자리마다 다른 간격 — 왼쪽(촘촘)이 오른쪽(성김)보다 많다', () => {
    const p = poissonDisk({ ...base, rMin: 30, rMax: 80, radius: (x) => (x < 320 ? 30 : 80) });
    let l = 0, r = 0; for (let i = 0; i < p.length; i += 2) (p[i]! < 320 ? l++ : r++);
    expect(l).toBeGreaterThan(r * 3);
  });
});
