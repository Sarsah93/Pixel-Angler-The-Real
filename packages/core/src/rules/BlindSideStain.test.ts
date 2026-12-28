import { describe, expect, it } from 'vitest';
import { blindSideStain, RELEASED_FRY_SHARE } from './BlindSideStain.js';

const fish = (speciesId: string, n: number, catchMethod?: string) => Array.from({ length: n }, (_, i) => blindSideStain({ speciesId, lengthCm: 25 + (i % 300) / 10, weightG: 300 + i * 7, catchMethod }));

describe('넙치류 배의 얼룩', () => {
  it('파는 활어 광어는 부분 또는 대부분 얼룩졌다', () => {
    const s = fish('flatfish', 400, 'bought');
    expect(Math.min(...s)).toBeGreaterThanOrEqual(0.3);
    expect(Math.max(...s)).toBeLessThanOrEqual(0.85);
  });
  it('낚은 것은 거의 희고, 놓아준 치어가 자란 것만 조금 얼룩졌다', () => {
    const s = fish('starry_flounder', 2000), stained = s.filter((v) => v > 0);
    expect(stained.length / s.length).toBeGreaterThan(RELEASED_FRY_SHARE * 0.6);
    expect(stained.length / s.length).toBeLessThan(RELEASED_FRY_SHARE * 1.5);
    expect(Math.max(...s)).toBeLessThan(0.3);
  });
  it('도다리 · 개서대는 늘 흰 배 · 같은 고기는 늘 같은 무늬', () => {
    expect(fish('frog_flounder', 300).every((v) => v === 0)).toBe(true);
    expect(fish('tonguefish', 300).every((v) => v === 0)).toBe(true);
    expect(fish('flatfish', 50)).toEqual(fish('flatfish', 50));
  });
});
