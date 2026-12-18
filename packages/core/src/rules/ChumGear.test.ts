/**
 * @file ChumGear.test.ts
 * @description 405 — 한 통의 양 · 잡어 떼 · 실제에 가까운 밑밥 구름 · 406 던지기(힘 · 근력 · 민첩 · 주걱 · 점도 · 투척 형태).
 */
import { describe, it, expect } from 'vitest';
import {
  chumScoopSpec, pickChumScoop, chumTubLadles, CHUM_SCOOP_BASIC_ID,
  chumChargeOf, chumThrowDistance, chumThrowPlan, chumParcelFromPiece, chumMixCohesion, chumDriedWater, anglerDexterity,
  type ChumThrowInput,
  newZakoSwarm, stepZakoSwarm, zakoStealHazard, zakoPresence, ZAKO_DEPTH_M,
} from './ChumGear.js';
import { createChumParcel, stepChum, isChumExpired, maxChumSync } from '../simulation/ChumPhysics.js';

const still = { x: 0, d: 0 };

const IDEAL = { water: 3, knead01: 0.6, binder01: 0.5 };
/** 고정 난수 — 늘 0.5(정규 몫 0 언저리) */
const mid = (): number => 0.5;
const base = (o: Partial<ChumThrowInput> = {}): ChumThrowInput => ({
  dir: { x: 0, d: 1 }, power01: 0.6, over01: 0, scoop: chumScoopSpec(CHUM_SCOOP_BASIC_ID), strength: 12, dexterity: 10,
  skill01: 0.4, mix: IDEAL, wind: still, rand: mid, ...o,
});

describe('406 힘 · 거리', () => {
  it('누를수록 멀리 · 가득 뒤 더 누르면 헛힘', () => {
    expect(chumChargeOf(0.55).power01).toBeCloseTo(0.5, 2);
    expect(chumChargeOf(1.1).over01).toBe(0);
    expect(chumChargeOf(3).over01).toBe(1);
    const b = chumScoopSpec(CHUM_SCOOP_BASIC_ID);
    expect(chumThrowDistance(1, 0, b, 12)).toBeCloseTo(22, 5);
    expect(chumThrowDistance(0.5, 0, b, 12)).toBeLessThan(chumThrowDistance(1, 0, b, 12));
    expect(chumThrowDistance(1, 1, b, 12)).toBeLessThan(22);
  });
  it('긴 주걱은 +10% · 근력은 ±8% 안', () => {
    const b = chumScoopSpec(CHUM_SCOOP_BASIC_ID), l = chumScoopSpec('inv_chum_scoop_long');
    expect(chumThrowDistance(1, 0, l, 12) / chumThrowDistance(1, 0, b, 12)).toBeCloseTo(1.1, 5);
    expect(chumThrowDistance(1, 0, b, 40) / chumThrowDistance(1, 0, b, 12)).toBeCloseTo(1.08, 5);
    expect(chumThrowDistance(1, 0, b, 0) / chumThrowDistance(1, 0, b, 12)).toBeCloseTo(0.92, 5);
  });
  it('민첩은 레벨을 따라 조금씩(최대 +10)', () => {
    expect(anglerDexterity(1)).toBe(10);
    expect(anglerDexterity(20)).toBe(15);
    expect(anglerDexterity(99)).toBe(20);
  });
});

describe('406 투척 형태', () => {
  it('알맞은 점도 · 보통 힘이면 덩이째 겨눈 자리에 떨어져 깊이 꽂힌다', () => {
    const r = chumThrowPlan(base());
    expect(r.form).toBe('lump');
    expect(r.pieces).toHaveLength(1);
    expect(Math.abs(r.pieces[0].d - r.aimM)).toBeLessThan(1.5);
    expect(r.pieces[0].z0).toBeGreaterThan(0.5);
  });
  it('너무 되게 갠 밑밥을 세게 던지면 처음부터 흩날려 짧고 넓게', () => {
    const r = chumThrowPlan(base({ power01: 1, mix: { water: 1.5, knead01: 0, binder01: 0 } }));
    expect(r.form).toBe('spray');
    expect(r.pieces.length).toBe(5);
    expect(Math.max(...r.pieces.map((p) => p.d))).toBeLessThan(r.aimM * 0.85);
    expect(r.pieces[0].sinkMul).toBeLessThan(1);
  });
  it('질게 갠 밑밥은 흩날리지 않고 날다가 풀린다(조금 짧게)', () => {
    const r = chumThrowPlan(base({ power01: 1, mix: { water: 5, knead01: 0, binder01: 0 } }));
    expect(r.form).toBe('break');
    expect(r.pieces.length).toBe(3);
    expect(r.breakSec).not.toBeNull();
    expect(Math.max(...r.pieces.map((p) => p.d))).toBeLessThan(r.aimM);
  });
  it('원투 컵은 덩이를 지켜 세게 던져도 덩이째 · 두 주걱을 뜬다', () => {
    const hard = { power01: 1, mix: { water: 3, knead01: 0.5, binder01: 0.4 } };
    expect(chumThrowPlan(base(hard)).form).not.toBe('lump');
    const cup = chumThrowPlan(base({ ...hard, scoop: chumScoopSpec('inv_chum_scoop_cup') }));
    expect(cup.form).toBe('lump');
    expect(cup.ladles).toBe(2);
    expect(cup.pieces[0].amount).toBe(2);
  });
  it('맞바람은 덩이를 깬다 · 숙련은 지킨다', () => {
    const edge = { power01: 0.85, mix: { water: 3, knead01: 0.4, binder01: 0.3 } };
    const calm = chumThrowPlan(base({ ...edge, skill01: 1 })).margin;
    const head = chumThrowPlan(base({ ...edge, skill01: 1, wind: { x: 0, d: -8 } })).margin;
    const green = chumThrowPlan(base({ ...edge, skill01: 0 })).margin;
    expect(head).toBeLessThan(calm);
    expect(green).toBeLessThan(calm);
  });
  it('긴 주걱 · 민첩은 덜 흩어진다', () => {
    const seq = (): (() => number) => { const v = [0.05, 0.1, 0.05, 0.1, 0.5]; let i = 0; return () => v[i++ % v.length]; };
    const off = (o: Partial<ChumThrowInput>): number => { const r = chumThrowPlan(base({ power01: 0.7, rand: seq(), ...o })); return Math.hypot(r.pieces[0].x - r.aim.x, r.pieces[0].d - r.aim.d); };
    const basic = off({});
    expect(off({ scoop: chumScoopSpec('inv_chum_scoop_long') })).toBeLessThan(basic * 0.75);
    expect(off({ dexterity: 20 })).toBeLessThan(basic);
  });
  it('점도 — 알맞은 물에서 가장 잘 뭉치고, 시간이 지나면 마른다', () => {
    const at = (w: number): number => chumMixCohesion({ water: w, knead01: 0.5, binder01: 0.5 });
    expect(at(3)).toBeGreaterThan(at(1.5));
    expect(at(3)).toBeGreaterThan(at(5));
    expect(chumDriedWater(3, 25)).toBeCloseTo(2, 5);
    expect(chumDriedWater(1.2, 100)).toBe(1);
  });
  it('조각은 깊이 · 양 · 가라앉음을 싣는다', () => {
    const p = chumParcelFromPiece({ x: 0, d: 10, z0: 0.8, amount: 2, sinkMul: 0.5, spreadMul: 1.5, atSec: 1 }, 'powder');
    expect(p.z).toBeCloseTo(0.8, 5);
    expect(p.amount).toBe(2);
    expect(p.sinkRateMps).toBeCloseTo(createChumParcel(0, 10, 'powder').sinkRateMps * 0.5, 5);
  });
  it('주걱 고르기 — 멀면 원투 컵, 아니면 긴 주걱 · 밑밥이 한 주걱이면 컵은 빼고', () => {
    expect(pickChumScoop([], 30).id).toBe(CHUM_SCOOP_BASIC_ID);
    expect(pickChumScoop(['inv_chum_scoop_long', 'inv_chum_scoop_cup'], 10).id).toBe('inv_chum_scoop_long');
    expect(pickChumScoop(['inv_chum_scoop_long', 'inv_chum_scoop_cup'], 20).id).toBe('inv_chum_scoop_cup');
    expect(pickChumScoop(['inv_chum_scoop_long', 'inv_chum_scoop_cup'], 20, 1).id).toBe('inv_chum_scoop_long');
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

describe('407 배합 창', () => {
  it('쥐어 보기 — 되면 부서지고 질면 흘러내리고 알맞으면 덩이', async () => {
    const { chumSqueezeResult } = await import('./ChumGear.js');
    expect(chumSqueezeResult({ water: 1.5, knead01: 0.6, binder01: 0.5 }).kind).toBe('crumble');
    expect(chumSqueezeResult({ water: 4.5, knead01: 0.6, binder01: 0.5 }).kind).toBe('drip');
    const h = chumSqueezeResult({ water: 3, knead01: 1, binder01: 0.5, crush01: 1 });
    expect(h.kind).toBe('hold');
    expect(h.firm).toBe(true);
    expect(chumSqueezeResult({ water: 3, knead01: 0, binder01: 0 }).firm).toBe(false);
  });
  it('으깬 크릴은 뭉침과 퍼짐을 조금 올린다', async () => {
    const { chumMixCohesion, chumMixProfile } = await import('./ChumGear.js');
    const a = { water: 3, knead01: 0.4, binder01: 0.5 };
    expect(chumMixCohesion({ ...a, crush01: 1 })).toBeGreaterThan(chumMixCohesion(a));
    const t = { sinkRate: 0.15, spreadGrow: 0.035 };
    expect(chumMixProfile(t, { ...a, crush01: 1 }).spread01).toBeGreaterThan(chumMixProfile(t, a).spread01);
  });
  it('그림 칸 — 경단은 빨리 가라앉고 잡어를 덜 꼬인다', async () => {
    const { chumMixProfile } = await import('./ChumGear.js');
    const mix = { water: 3, knead01: 0.4, binder01: 0.5 };
    const powder = chumMixProfile({ sinkRate: 0.15, spreadGrow: 0.05 }, mix);
    const ball = chumMixProfile({ sinkRate: 0.5, spreadGrow: 0.02 }, mix);
    expect(ball.sink01).toBeGreaterThan(powder.sink01);
    expect(ball.zako01).toBeLessThan(powder.zako01);
    expect(powder.spread01).toBeGreaterThan(ball.spread01);
  });
  it('배합 수첩 — 처음부터 한 장 · 재료는 상점 아이템', async () => {
    const { CHUM_RECIPES, CHUM_LADLES_BY_ITEM } = await import('./ChumGear.js');
    expect(CHUM_RECIPES.filter((r) => r.source === 'start').length).toBe(1);
    for (const r of CHUM_RECIPES) for (const i of r.items) expect(CHUM_LADLES_BY_ITEM[i.itemId]).toBeGreaterThan(0);
  });
});
