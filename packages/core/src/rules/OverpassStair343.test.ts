/**
 * @file OverpassStair343.test.ts
 * @description 343차 — 고가 · 대교의 옆 계단 판정(`overpassStairAt`).
 * 사용자 결정(설악금강대교 — 「두 끝 + 마을 쪽 계단」): 끝단 말고 마을 가운데에서도 상판에 오르내린다.
 */
import { describe, it, expect } from 'vitest';
import {
  type RegionOverpass, projectOnOverpass, overpassStairAt,
  OVERPASS_STAIR_HALF, OVERPASS_STAIR_RUN, OVERPASS_STAIR_UP_T, OVERPASS_STAIR_DOWN_T,
} from './Overpass.js';

/** 북 → 남으로 곧게 놓인 상판(가운데 줄 x = 448) — 진행 방향 왼쪽(+) = 동쪽 */
const deck: RegionOverpass = {
  id: 't', pts: [[448, 240], [448, 336]], halfW: 2.4, level: 3, rampTiles: 16,
  stairs: [{ s: 70, side: 1 }],
};
const at = (x: number, y: number) => overpassStairAt(deck, projectOnOverpass(deck, x, y));

describe('옆 계단 판정', () => {
  it('계단이 없는 상판은 어디서도 계단이 아니다', () => {
    const plain: RegionOverpass = { ...deck, stairs: undefined };
    expect(overpassStairAt(plain, projectOnOverpass(plain, 451, 310))).toBeNull();
  });

  it('동쪽 가장자리 바깥 한 칸이 계단이다 — t는 가장자리 0 · 발치 1', () => {
    const edge = at(448 + 2.4, 310), foot = at(448 + 2.4 + OVERPASS_STAIR_RUN, 310);
    expect(edge?.t).toBeCloseTo(0, 5);
    expect(foot?.t).toBeCloseTo(1, 5);
  });

  it('반대쪽(서쪽) 가장자리는 계단이 아니다', () => {
    expect(at(448 - 2.4 - 0.5, 310)).toBeNull();
  });

  it('상판을 따라 계단 폭(반폭의 두 배) 밖이면 계단이 아니다', () => {
    expect(at(451, 310 + OVERPASS_STAIR_HALF - 0.05)).not.toBeNull();
    expect(at(451, 310 + OVERPASS_STAIR_HALF + 0.05)).toBeNull();
    expect(at(451, 310 - OVERPASS_STAIR_HALF - 0.05)).toBeNull();
  });

  it('발치를 넘어서면 계단이 아니다 · 상판 한가운데도 아니다', () => {
    expect(at(448 + 2.4 + OVERPASS_STAIR_RUN + 0.1, 310)).toBeNull();
    expect(at(448.5, 310)).toBeNull();
  });

  it('여유(pad)를 주면 상판을 따라 넓게 · 좁게 본다', () => {
    const p = projectOnOverpass(deck, 451, 310 + OVERPASS_STAIR_HALF + 0.4);
    expect(overpassStairAt(deck, p)).toBeNull();
    expect(overpassStairAt(deck, p, 0.6)).not.toBeNull();
    const q = projectOnOverpass(deck, 451, 310 + OVERPASS_STAIR_HALF - 0.2);
    expect(overpassStairAt(deck, q, -0.3)).toBeNull();
  });

  it('오르는 문턱이 내려서는 문턱보다 안쪽이다(사이에서는 층이 바뀌지 않는다)', () => {
    expect(OVERPASS_STAIR_UP_T).toBeLessThan(OVERPASS_STAIR_DOWN_T);
    expect(OVERPASS_STAIR_UP_T).toBeGreaterThan(0);
    expect(OVERPASS_STAIR_DOWN_T).toBeLessThan(1);
  });
});
