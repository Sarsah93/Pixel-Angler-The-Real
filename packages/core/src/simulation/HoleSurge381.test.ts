/**
 * @file HoleSurge381.test.ts
 * @description 381 B — 구멍 안 출렁임(실측 파고 → 물높이 진폭 · 주기) 지킴 시험.
 */
import { describe, expect, it } from 'vitest';
import { holeSurge } from './HoleFishing.js';
import { TUNING } from '../config/tuning.js';

describe('381 B 구멍 안 출렁임', () => {
  it('잔잔하면 출렁이지 않는다', () => {
    expect(holeSurge(0).ampM).toBe(0);
    expect(holeSurge(-1).ampM).toBe(0);
  });

  it('파고가 클수록 진폭 · 주기가 커지고, 진폭은 상한에서 멈춘다', () => {
    const a = holeSurge(0.5), b = holeSurge(1.5), c = holeSurge(5);
    expect(b.ampM).toBeGreaterThan(a.ampM);
    expect(b.periodS).toBeGreaterThan(a.periodS);
    expect(c.ampM).toBe(TUNING.hole.surgeMaxM);
  });
});
