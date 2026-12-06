/**
 * @file PetCare365.test.ts
 * @description 365차 — 먹이 판정 · 한 끼 g · 훈련 · 화장실 · 도움 효과 · 길고양이 사흘
 */
import { describe, expect, it } from 'vitest';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { getFireRecipe } from '../db-schema/FireRecipeDatabase.js';
import { createPet } from './PetSim.js';
import {
  petFoodVerdict, petMealGrams, trainPet, petTrainGainsLeft, newToilet, toiletAfterMeal, toiletLevel, cleanToilet,
  toiletAccidentChance, sendOffBiteBonus, petRestRecoveryMult, petShelfDecayMult, newStrayCat, feedStrayCat, groomPet,
  PET_TRAIN_DAILY_GAINS,
} from './PetCare.js';

const T0 = Date.UTC(2026, 11, 6, 3, 0, 0);
const DAY = 86_400_000;

describe('365 먹이 판정', () => {
  it('고양이는 신선한 중골 살 · 혈합육을 날로 먹는다 · 강아지는 말린다', () => {
    expect(petFoodVerdict({ id: 'inv_nakaochi_madai_3', condition: 'fresh' }, 'cat')).toMatchObject({ ok: true, raw: true });
    expect(petFoodVerdict({ id: 'inv_byp_chiai_madai_3', condition: 'good' }, 'cat').ok).toBe(true);
    expect(petFoodVerdict({ id: 'inv_nakaochi_madai_3', condition: 'fresh' }, 'dog').ok).toBe(false);
    expect(petFoodVerdict({ id: 'inv_nakaochi_madai_3', condition: 'stale' }, 'cat').ok).toBe(false);
  });
  it('뼈 · 내장 · 두족류는 말리고 머리 · 껍질은 익혀야', () => {
    for (const it_ of [{ id: 'inv_byp_spine_x', byproductKind: 'spine' }, { id: 'inv_byp_guts' }, { id: 'inv_ceph_body_1' }, { id: 'inv_byp_pin', byproductKind: 'pin' }]) {
      expect(petFoodVerdict(it_, 'cat').ok).toBe(false);
    }
    expect(petFoodVerdict({ id: 'inv_byp_head_madai_1', byproductKind: 'head' }, 'cat').whyKo).toContain('익혀');
  });
  it('사료는 제 종 것만', () => {
    expect(petFoodVerdict({ id: 'pet_kibble_cat', petFood: 'kibble', petSpecies: 'cat' }, 'cat').ok).toBe(true);
    expect(petFoodVerdict({ id: 'pet_kibble_cat', petFood: 'kibble', petSpecies: 'cat' }, 'dog').ok).toBe(false);
    expect(petFoodVerdict({ id: 'pet_fishmeal_1', petFood: 'fishmeal' }, 'dog').ok).toBe(true);
  });
  it('한 끼 g — 고양이 약 60 · 골든 약 350', () => {
    expect(petMealGrams(PET_BREEDS.cat_cheese, 4.5)).toBeGreaterThanOrEqual(55);
    expect(petMealGrams(PET_BREEDS.cat_cheese, 4.5)).toBeLessThanOrEqual(65);
    const g = petMealGrams(PET_BREEDS.dog_golden, 30);
    expect(g).toBeGreaterThan(320);
    expect(g).toBeLessThan(380);
  });
  it('생선밥 레시피가 있다(간 없음)', () => {
    const r = getFireRecipe('pet_fishmeal');
    expect(r?.required.some((q) => q.ing === 'salt')).toBe(false);
  });
});

describe('365 훈련 · 털 손질', () => {
  it('숙련은 하루 5번까지 · 열 번 넘게 시키면 기분이 준다', () => {
    const p = createPet({ breedId: 'dog_jindo_white', name: 'a', ageMonths: 12, route: 'shelter', nowMs: T0, rnd: () => 0.5 });
    let gains = 0;
    for (let i = 0; i < 12; i++) { const r = trainPet(p, 'sit', T0 + i * 1000, () => 0); if (r.gain > 0) gains++; }
    expect(gains).toBe(PET_TRAIN_DAILY_GAINS);
    expect(petTrainGainsLeft(p, T0)).toBe(0);
    const m = p.stats.mood;
    trainPet(p, 'sit', T0 + 20_000, () => 0);
    expect(p.stats.mood).toBeLessThan(m);
    expect(petTrainGainsLeft(p, T0 + DAY)).toBe(PET_TRAIN_DAILY_GAINS);
  });
  it('고양이는 목욕을 싫어한다 · 발톱을 깊이 깎으면 정이 준다', () => {
    const c = createPet({ breedId: 'cat_cheese', name: 'c', ageMonths: 24, route: 'story', nowMs: T0, affection: 50 });
    const m = c.stats.mood;
    groomPet(c, 'bath', 0.2, T0);
    expect(c.stats.mood).toBeLessThan(m);
    const a = c.stats.affection;
    groomPet(c, 'nails', 1, T0, 2);
    expect(c.stats.affection).toBeLessThan(a);
  });
});

describe('365 화장실', () => {
  it('먹은 만큼 더러워지고 모래가 있어야 치운다 · 넘친 지 8시간이면 실수', () => {
    const t = newToilet();
    for (let i = 0; i < 4; i++) toiletAfterMeal(t, 1, T0);
    expect(toiletLevel(t)).toBe(3);
    expect(toiletAccidentChance(t, 3_600_000, T0 + 3_600_000)).toBe(0);
    expect(toiletAccidentChance(t, 3_600_000, T0 + 9 * 3_600_000)).toBeGreaterThan(0);
    expect(cleanToilet(t)).toBe(false);
    t.supplyLeft = 1;
    expect(cleanToilet(t)).toBe(true);
    expect(toiletLevel(t)).toBe(0);
  });
});

describe('365 도움 효과 · 길고양이', () => {
  it('정에 비례 · 작게', () => {
    expect(sendOffBiteBonus(40)).toBe(0);
    expect(sendOffBiteBonus(100)).toBeCloseTo(0.04);
    expect(petRestRecoveryMult(100)).toBeCloseTo(1.25);
    expect(petShelfDecayMult(null)).toBe(1);
    expect(petShelfDecayMult(100)).toBeCloseTo(0.9);
  });
  it('서로 다른 사흘에 밥을 주면 들어온다 · 하루 두 번은 하나로', () => {
    const s = newStrayCat();
    s.appeared = true;
    expect(feedStrayCat(s, T0).dayCount).toBe(1);
    expect(feedStrayCat(s, T0 + 3_600_000).already).toBe(true);
    expect(feedStrayCat(s, T0 + DAY).adopt).toBe(false);
    expect(feedStrayCat(s, T0 + 2 * DAY).adopt).toBe(true);
  });
});
