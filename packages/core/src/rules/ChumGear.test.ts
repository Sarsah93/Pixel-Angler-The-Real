/**
 * @file ChumGear.test.ts
 * @description 405 — 주걱 비거리 · 흩어짐 · 한 통의 양 · 잡어 떼 · 실제에 가까운 밑밥 구름.
 */
import { describe, it, expect } from 'vitest';
import {
  chumScoopSpec, pickChumScoop, chumTubLadles, chumThrowLanding, CHUM_SCOOP_BASIC_ID,
  newZakoSwarm, stepZakoSwarm, zakoStealHazard, zakoPresence, ZAKO_DEPTH_M,
} from './ChumGear.js';
import { createChumParcel, stepChum, isChumExpired, maxChumSync } from '../simulation/ChumPhysics.js';

const still = { x: 0, d: 0 };

describe('405 주걱', () => {
  it('비거리 밖을 가리키면 같은 방향 비거리 끝에 떨어진다', () => {
    const basic = chumScoopSpec(CHUM_SCOOP_BASIC_ID);
    const r = chumThrowLanding({ x: 0, d: 40 }, basic, still, 1, () => 0.5);
    expect(r.clamped).toBe(true);
    // 흩어짐이 있어도 0.5 난수(u1=0.5) 몫은 작다 — 비거리 언저리
    expect(r.d).toBeGreaterThan(13);
    expect(r.d).toBeLessThan(17);
  });
  it('숙련이 오르면 덜 흩어진다 · 가까운 곳은 덜 흩어진다', () => {
    const s = chumScoopSpec('inv_chum_scoop_cup');
    const seq = (): (() => number) => { const v = [0.05, 0.25]; let i = 0; return () => v[i++ % 2]; };
    const far0 = chumThrowLanding({ x: 0, d: 30 }, s, still, 0, seq());
    const far1 = chumThrowLanding({ x: 0, d: 30 }, s, still, 1, seq());
    const near0 = chumThrowLanding({ x: 0, d: 8 }, s, still, 0, seq());
    const off = (r: { x: number; d: number }, d: number): number => Math.hypot(r.x, r.d - d);
    expect(off(far1, 30)).toBeLessThan(off(far0, 30));
    expect(off(near0, 8)).toBeLessThan(off(far0, 30));
  });
  it('바람은 나는 동안 덩이를 민다', () => {
    const b = chumScoopSpec(CHUM_SCOOP_BASIC_ID);
    const calm = chumThrowLanding({ x: 0, d: 12 }, b, still, 1, () => 0.999);
    const windy = chumThrowLanding({ x: 0, d: 12 }, b, { x: 8, d: 0 }, 1, () => 0.999);
    expect(windy.x - calm.x).toBeGreaterThan(1.5);
  });
  it('가진 주걱 가운데 닿는 것 중 가장 덜 흩어지는 것을 쓴다', () => {
    expect(pickChumScoop([], 30).id).toBe(CHUM_SCOOP_BASIC_ID);
    expect(pickChumScoop(['inv_chum_scoop_long', 'inv_chum_scoop_cup'], 20).id).toBe('inv_chum_scoop_long');
    expect(pickChumScoop(['inv_chum_scoop_long', 'inv_chum_scoop_cup'], 30).id).toBe('inv_chum_scoop_cup');
  });
});

describe('405 한 통의 양', () => {
  it('재료만큼 주걱 수 — 크릴 블록 둘 + 파우더 하나 = 54 · 블렌딩 배수', () => {
    const ing = [
      { itemId: 'inv_chum_krill_block_thawed', kind: 'krill' as const },
      { itemId: 'inv_chum_krill_block#3', kind: 'krill' as const },
      { itemId: 'inv_chum_powder', kind: 'powder' as const },
    ];
    expect(chumTubLadles(ing)).toBe(54);
    expect(chumTubLadles(ing, 1.2)).toBe(65);
    // 표에 없는 재료는 종류 기본값
    expect(chumTubLadles([{ kind: 'grain' }])).toBe(10);
  });
});

describe('405 밑밥 구름 — 실제에 가깝게', () => {
  it('파우더 한 주걱은 30초 넘게 남고, 5m까지 20 ~ 45초에 내려간다', () => {
    const p = createChumParcel(0, 12, 'powder');
    let t = 0, reach5 = -1;
    while (!isChumExpired(p) && t < 200) {
      stepChum(p, 0.5, still, 20);
      t += 0.5;
      if (reach5 < 0 && p.z >= 5) reach5 = t;
    }
    expect(reach5).toBeGreaterThan(20);
    expect(reach5).toBeLessThan(45);
    expect(t).toBeGreaterThan(60);
  });
  it('흐름이 있으면 하류로 흘러 그곳 미끼와 동조한다', () => {
    const p = createChumParcel(0, 12, 'grain');
    for (let i = 0; i < 40; i++) stepChum(p, 0.5, { x: 0.3, d: 0 }, 20);   // 20초 · 오른쪽 흐름
    expect(p.x).toBeGreaterThan(3);
    expect(maxChumSync([p], { x: p.x, d: p.d, z: p.z })).toBeGreaterThan(0.6);
    expect(maxChumSync([p], { x: -6, d: 12, z: p.z })).toBeLessThan(0.1);
  });
});

describe('405 잡어 떼', () => {
  it('얕은 밑밥에 몰리고, 밑밥이 없으면 흩어진다', () => {
    const s = newZakoSwarm();
    const ps = [createChumParcel(4, 10, 'powder'), createChumParcel(4.5, 10, 'powder')];
    for (let i = 0; i < 20; i++) { ps.forEach((p) => stepChum(p, 0.5, still, 20)); stepZakoSwarm(s, ps, 0.5, 1); }
    expect(s.strength).toBeGreaterThan(0.5);
    expect(Math.hypot(s.x - 4.25, s.d - 10)).toBeLessThan(1);
    const st = s.strength;
    for (let i = 0; i < 60; i++) stepZakoSwarm(s, [], 0.5, 1);
    expect(s.strength).toBeLessThan(st - 0.4);
  });
  it('떼 안 얕은 미끼는 따먹히고, 깊은 미끼 · 떼 밖 미끼는 괜찮다', () => {
    const s = { x: 0, d: 10, strength: 1, radiusM: 4 };
    expect(zakoStealHazard(s, { x: 0, d: 10, z: 2 })).toBeCloseTo(0.035, 3);
    expect(zakoStealHazard(s, { x: 0, d: 10, z: ZAKO_DEPTH_M + 2 })).toBe(0);
    expect(zakoStealHazard(s, { x: 8, d: 10, z: 2 })).toBe(0);
  });
  it('무거운 경단은 잡어 층을 빨리 지나 떼를 덜 모은다(분리 밑밥)', () => {
    const run = (type: 'powder' | 'ball'): number => {
      const s = newZakoSwarm();
      const p = createChumParcel(0, 10, type);
      for (let i = 0; i < 30; i++) { stepChum(p, 0.5, still, 20); stepZakoSwarm(s, [p], 0.5, 1); }
      return s.strength;
    };
    expect(run('ball')).toBeLessThan(run('powder'));
  });
  it('수온이 오를수록 잡어가 많다', () => {
    expect(zakoPresence(8)).toBeLessThan(zakoPresence(16));
    expect(zakoPresence(24)).toBe(1);
  });
});
