import { describe, it, expect } from 'vitest';
import { windowLitFraction, windowIsLit } from './WindowLights.js';

describe('밤 창 불', () => {
  it('낮에는 다 꺼지고 저녁에 가장 많다', () => {
    expect(windowLitFraction(12)).toBe(0);
    expect(windowLitFraction(19)).toBeGreaterThan(0.6);
    expect(windowLitFraction(3)).toBeLessThan(0.1);
  });
  it('밤이 깊을수록 켜진 창이 줄기만 한다(19시 → 4시)', () => {
    let prev = 1;
    for (let h = 19; h <= 28; h += 0.25) { const f = windowLitFraction(h); expect(f).toBeLessThanOrEqual(prev + 1e-9); prev = f; }
  });
  it('켜진 창은 몫이 줄 때 다시 켜지지 않는다(창마다 문턱)', () => {
    for (let i = 0; i < 200; i++) if (windowIsLit(7, i, 23)) expect(windowIsLit(7, i, 21)).toBe(true);
  });
  it('몫만큼 켜진다', () => {
    let n = 0; for (let i = 0; i < 4000; i++) if (windowIsLit(i * 31, i, 19)) n++;
    expect(n / 4000).toBeGreaterThan(0.6); expect(n / 4000).toBeLessThan(0.78);
  });
});
