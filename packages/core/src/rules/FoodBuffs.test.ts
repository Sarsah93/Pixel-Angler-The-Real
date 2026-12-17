/**
 * @file FoodBuffs.test.ts
 * @description 404차 — 음식 효과 지킴 시험(종류마다 하나 · 배율 · 시간 · 세이브 다듬기 · 고정 레시피 효과 · 추위 허기).
 */
import { describe, it, expect } from 'vitest';
import { addFoodBuff, tickFoodBuffs, foodBuffMods, sanitizeFoodBuffs } from './FoodBuffs.js';
import { RECIPE_EFFECTS } from '../db-schema/FoodEffects.js';
import { fixedDishEffects } from '../simulation/DishFactory.js';
import { getFireRecipe } from '../db-schema/FireRecipeDatabase.js';
import { tickVitals } from '../types/Vitals.js';
import type { DishData } from '../types/Cooking.js';
import type { VitalsState } from '../types/Vitals.js';

describe('음식 효과 — 종류마다 하나', () => {
  it('같은 종류는 더 센 크기 · 더 긴 시간이 남고 다른 종류는 함께', () => {
    let b = addFoodBuff([], RECIPE_EFFECTS.stew_clear);           // 피로 −8% · 30분
    b = addFoodBuff(b, RECIPE_EFFECTS.grill_eel);                   // 피로 −12% · 60분
    b = addFoodBuff(b, RECIPE_EFFECTS.stirfry_namul);               // 피로 −6% · 30분(약함 — 덮지 않는다)
    b = addFoodBuff(b, RECIPE_EFFECTS.stirfry_squid);               // 활력
    expect(b).toHaveLength(2);
    const f = b.find((x) => x.kind === 'fatigue_recovery')!;
    expect(f.magnitude).toBeCloseTo(0.12);
    expect(f.leftMs).toBe(60 * 60_000);
    expect(f.nameKo).toBe('원기회복');
    const m = foodBuffMods(b);
    expect(m.fatigueGainMult).toBeCloseTo(0.88);
    expect(m.moveFatigueMult).toBeCloseTo(0.92);
    expect(m.hungerDrainMult).toBe(1);
    expect(m.biteMult).toBe(1);
    expect(m.coldShield).toBe(false);
  });

  it('시간이 다 되면 빠진다', () => {
    let b = addFoodBuff([], RECIPE_EFFECTS.grill_tilefish_jeju);
    expect(foodBuffMods(b).biteMult).toBeCloseTo(1.08);
    b = tickFoodBuffs(b, 29 * 60_000);
    expect(b).toHaveLength(1);
    b = tickFoodBuffs(b, 2 * 60_000);
    expect(b).toHaveLength(0);
    expect(foodBuffMods(b).biteMult).toBe(1);
  });

  it('뜨끈한 속 · 포만감', () => {
    const b = addFoodBuff(addFoodBuff([], RECIPE_EFFECTS.stew_cod_geoje), RECIPE_EFFECTS.braise_fish);
    const m = foodBuffMods(b);
    expect(m.coldShield).toBe(true);
    expect(m.hungerDrainMult).toBeCloseTo(0.9);
  });

  it('세이브 다듬기 — 모르는 모양 · 끝난 것 · 같은 종류 둘을 버린다', () => {
    const out = sanitizeFoodBuffs([
      { kind: 'satiety', id: 'x', nameKo: 'a', nameEn: 'a', magnitude: 0.1, leftMs: 5000, totalMs: 6000 },
      { kind: 'satiety', id: 'y', leftMs: 9000 },
      { kind: 'fishing_focus', leftMs: 0 },
      null, 'junk',
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('x');
    expect(sanitizeFoodBuffs(undefined)).toEqual([]);
  });
});

describe('고정 레시피 효과', () => {
  const dish = (recipeId: string, base: number, burnt = false): DishData => ({
    recipeId, servings: 1, tempAtDoneC: getFireRecipe(recipeId)!.servingC, cookwareId: 'pot', skillRank: 0, missingRequired: 0, contents: [], burnt, cookedAtMs: 0, stoveKind: 'home',
    base: { season: base, temp: base, texture: base, fresh: base, finish: base },
    saltLabel: 'good', sugarLabel: 'none',
  } as unknown as DishData);
  it('잘 만든 대구탕에는 뜨끈한 속이 붙고 탄 것 · 못 만든 것에는 없다', () => {
    const r = getFireRecipe('stew_cod_geoje')!;
    expect(fixedDishEffects(r, dish(r.id, 0.95)).map((e) => e.kind)).toEqual(['cold_resistance']);
    expect(fixedDishEffects(r, dish(r.id, 0.95, true))).toEqual([]);
    expect(fixedDishEffects(r, dish(r.id, 0.1))).toEqual([]);
  });
});

describe('추위 허기', () => {
  const v = (): VitalsState => ({ hunger: 80, maxHunger: 100, hydration: 80, maxHydration: 100, hp: 100, maxHp: 100, fatigue: 0, maxFatigue: 100 } as VitalsState);
  it('뜨끈한 속이면 추워도 허기가 더 빨리 줄지 않는다', () => {
    const a = v(), b = v(), c = v();
    tickVitals(a, 3_600_000, 'walk', { feelsLikeC: -5 });
    tickVitals(b, 3_600_000, 'walk', { feelsLikeC: -5, coldShield: true });
    tickVitals(c, 3_600_000, 'walk', { feelsLikeC: 15 });
    expect(a.hunger).toBeLessThan(b.hunger);
    expect(b.hunger).toBeCloseTo(c.hunger);
  });
});
