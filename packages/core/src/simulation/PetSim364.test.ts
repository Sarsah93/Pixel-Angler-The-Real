import { describe, expect, it } from 'vitest';
import { PET_BREED_IDS, PET_BREEDS, breedsOf } from '../db-schema/PetDatabase.js';
import { choosePetAction, createPet, petActivityCurve, petAgeLabelKo, petAgeMonths, petGrowth, scorePetActions, tickPet } from './PetSim.js';
import type { PetContext } from '../types/Pets.js';

const T0 = Date.UTC(2026, 11, 6, 3, 0, 0);   // KST 12시
const ctx = (o: Partial<PetContext> = {}): PetContext => ({
  hourKst: 12, weather: 'clear', ownerHere: true, ownerJustEntered: false, ownerAwayMin: 0, ownerSitting: false,
  hasSunSpot: true, hasWindow: true, hasBowlFood: false, hasToy: false, hasHide: true, hasMat: true, ...o,
});
let seed = 1;
const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('364 반려동물 품종', () => {
  it('고양이 10 · 강아지 12 · 늦은 품종 6 + 5', () => {
    expect(PET_BREED_IDS.length).toBe(22);
    expect(breedsOf('cat').length).toBe(10);
    expect(breedsOf('dog').length).toBe(12);
    expect(breedsOf('cat', { late: true }).length).toBe(6);
    expect(breedsOf('dog', { late: true }).length).toBe(5);
    for (const id of PET_BREED_IDS) {
      const b = PET_BREEDS[id];
      expect(b.adultMonths).toBeLessThan(b.seniorMonths);
      expect(b.routes.length).toBeGreaterThan(0);
      if (b.late) expect(b.routes).not.toContain('story');
    }
    expect(PET_BREEDS.dog_pitbull.dangerous).toBe(true);
  });
  it('삼색은 암컷만', () => {
    for (let i = 0; i < 20; i++) expect(createPet({ breedId: 'cat_calico', name: 'a', ageMonths: 6, route: 'story', nowMs: T0, rnd }).sex).toBe('f');
  });
});

describe('364 나이 · 성장', () => {
  it('하루 = 한 달', () => {
    const p = createPet({ breedId: 'cat_cheese', name: '치즈', ageMonths: 2, route: 'story', nowMs: T0, rnd });
    expect(petAgeMonths(p, T0)).toBe(2);
    expect(petAgeMonths(p, T0 + 10 * 86_400_000)).toBe(12);
    expect(petGrowth(PET_BREEDS.cat_cheese, 2)).toBe('baby');
    expect(petGrowth(PET_BREEDS.cat_cheese, 8)).toBe('young');
    expect(petGrowth(PET_BREEDS.cat_cheese, 30)).toBe('adult');
    expect(petGrowth(PET_BREEDS.dog_golden, 100)).toBe('senior');
    expect(petAgeLabelKo(16)).toBe('1살 4개월');
  });
});

describe('364 스탯 흐름', () => {
  it('배부름 20시간에 바닥 · 자면 기운이 찬다', () => {
    const p = createPet({ breedId: 'cat_cheese', name: '치즈', ageMonths: 12, route: 'story', nowMs: T0, rnd });
    p.stats.full = 100; p.stats.energy = 20;
    for (let i = 0; i < 20 * 12; i++) tickPet(p, 5 * 60_000, 'sleep', T0);
    expect(p.stats.full).toBeLessThanOrEqual(1);
    expect(p.stats.energy).toBe(100);
  });
});

describe('364 욕구 점수', () => {
  it('배고프고 그릇이 비면 조른다', () => {
    const p = createPet({ breedId: 'dog_corgi', name: '코기', ageMonths: 20, route: 'story', nowMs: T0, rnd });
    p.stats.full = 5; p.stats.energy = 80;
    expect(scorePetActions(p, ctx(), T0)[0]!.id).toBe('beg');
  });
  it('천둥이면 고양이는 숨고 강아지는 주인 곁', () => {
    const c = createPet({ breedId: 'cat_tuxedo', name: 'a', ageMonths: 20, route: 'story', nowMs: T0, rnd });
    c.personality.social = 0; c.stats.full = 80;
    expect(scorePetActions(c, ctx({ weather: 'thunder' }), T0)[0]!.id).toBe('hide');
    const d = createPet({ breedId: 'dog_maltese', name: 'b', ageMonths: 20, route: 'story', nowMs: T0, rnd });
    d.stats.full = 80; d.stats.affection = 60;
    expect(scorePetActions(d, ctx({ weather: 'thunder' }), T0)[0]!.id).toBe('follow');
  });
  it('비 오면 고양이 창가 · 귀가하면 강아지 마중', () => {
    const c = createPet({ breedId: 'cat_cheese', name: 'a', ageMonths: 20, route: 'story', nowMs: T0, rnd });
    c.stats.full = 80; c.stats.energy = 90;
    expect(scorePetActions(c, ctx({ weather: 'rain' }), T0)[0]!.id).toBe('window');
    const d = createPet({ breedId: 'dog_jindo_white', name: 'b', ageMonths: 20, route: 'story', nowMs: T0, rnd });
    d.stats.full = 80; d.stats.affection = 70;
    expect(scorePetActions(d, ctx({ ownerJustEntered: true, ownerAwayMin: 300 }), T0)[0]!.id).toBe('greet');
  });
  it('고양이는 새벽 · 해질녘이 낮보다 활발', () => {
    expect(petActivityCurve('cat', 6)).toBeGreaterThan(petActivityCurve('cat', 13) + 0.4);
    expect(petActivityCurve('dog', 13)).toBeGreaterThan(petActivityCurve('dog', 3) + 0.3);
  });
  it('고르기는 위 셋 안에서', () => {
    const p = createPet({ breedId: 'cat_bengal', name: 'a', ageMonths: 20, route: 'breeder', nowMs: T0, rnd });
    const sc = scorePetActions(p, ctx({ hourKst: 6 }), T0);
    const top = new Set(sc.slice(0, 3).map((s) => s.id));
    for (let i = 0; i < 50; i++) expect(top.has(choosePetAction(sc, rnd))).toBe(true);
  });
});
