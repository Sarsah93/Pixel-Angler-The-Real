/**
 * @file PetLateBreeds367.test.ts
 * @description 367차 — 늦은 품종 이야기: 열림(7일 · 정 60) · 3일 간격 · 만날 수 없는 사람 건너뛰기 · 열두 편 · 브리더 · 허가 다섯 단계 · 이득
 */
import { describe, expect, it } from 'vitest';
import {
  LATE_STORIES, newLateBreedState, lateStoriesUnlocked, rollLateStoryArrival, openLateStories, lateStoryOfNpc, boardLateNotices,
  createLateStoryPet, breederRoster, BREEDER_PRICES, PERMIT_STEPS, canDoPermitStep, completePermitStep, permitRemaining,
  vetCostMult, trainGainMult, waryNeighborLine, WARY_NEIGHBOR_COUNT, petGuardStrength, breederOpen,
} from './PetLateBreeds.js';
import { createPet, PET_OWNER_MULTS, setPetOwnerMults } from './PetSim.js';
import { examPet, VET_PRICES, PET_CARRIERS } from './PetClinic.js';
import { trainPet } from './PetCare.js';
import { PET_BREEDS, breedsOf } from '../db-schema/PetDatabase.js';
import { TITLE_DATABASE } from '../db-schema/TitleDatabase.js';
import { petWeightKg } from './PetSim.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 7, 3);

function firstCat(affection: number, daysAgo: number) {
  return createPet({ breedId: 'cat_cheese', name: '치즈', ageMonths: 24, route: 'story', nowMs: T0 - daysAgo * DAY, affection });
}

describe('367 늦은 품종 이야기', () => {
  it('늦은 품종마다 한 편 + 브리더 소개 = 열두 편', () => {
    const late = [...breedsOf('cat', { late: true }), ...breedsOf('dog', { late: true })].map((b) => b.id).sort();
    const told = LATE_STORIES.filter((s) => s.breedId).map((s) => s.breedId!).sort();
    expect(told).toEqual(late);
    expect(LATE_STORIES.length).toBe(12);
    // 품종의 들이는 길에 그 사연의 길이 있다
    for (const s of LATE_STORIES) if (s.breedId) expect(PET_BREEDS[s.breedId].routes).toContain(s.route);
  });

  it('7일 · 정 60이 넘어야 첫 사연 · 그 뒤 3일마다 · 만날 수 없는 사람은 건너뛴다', () => {
    const st = newLateBreedState();
    expect(lateStoriesUnlocked([firstCat(80, 6)], T0)).toBe(false);
    expect(lateStoriesUnlocked([firstCat(50, 9)], T0)).toBe(false);
    const cat = firstCat(65, 8);
    expect(rollLateStoryArrival(st, [cat], T0)?.id).toBe('late_russianblue');
    expect(rollLateStoryArrival(st, [cat], T0 + DAY)).toBeNull();
    // 속초 밖 사람은 못 만난다고 치면 게시판 · 속초 사람만 차례로
    const sokchoOnly = (s: { kind: string; regionKey?: string }) => s.kind !== 'npc' || s.regionKey === 'sokcho_v2';
    const got: string[] = [];
    for (let d = 3; d <= 60; d += 3) { const s = rollLateStoryArrival(st, [cat], T0 + d * DAY, sokchoOnly); if (s) got.push(s.id); }
    expect(got.slice(0, 6)).toEqual(['late_bichon', 'late_chihuahua', 'late_scottishfold', 'late_pitbull', 'late_breeder', 'late_siamese']);
    expect(got).not.toContain('late_ragdoll');
    expect(lateStoryOfNpc(st, 'okseon')?.breedId).toBe('dog_bichon');
    expect(boardLateNotices(st).map((s) => s.id)).toContain('late_pitbull');
    st.done.push('late_breeder');
    expect(breederOpen(st)).toBe(true);
    expect(openLateStories(st).some((s) => s.id === 'late_breeder')).toBe(false);
  });

  it('사연의 아이 — 품종 · 나이 · 길 · 핏불은 허가 단계가 비어 있다', () => {
    const pit = LATE_STORIES.find((s) => s.id === 'late_pitbull')!;
    const p = createLateStoryPet(pit, '단단', T0);
    expect(p.breedId).toBe('dog_pitbull');
    expect(p.route).toBe('rescue');
    expect(p.permitSteps).toEqual([]);
    expect(p.registered).toBe(false);
    expect(p.neutered).toBe(false);
    const gold = createLateStoryPet(LATE_STORIES.find((s) => s.id === 'late_golden')!, '다솜', T0);
    // 다 큰 골든 리트리버도 켄넬에 들어간다
    expect(petWeightKg(PET_BREEDS.dog_golden, 120, gold.uid)).toBeLessThanOrEqual(PET_CARRIERS.kennel.maxKg);
  });

  it('브리더 — 주마다 같은 목록 · 두 달 넘은 새끼 · 실제 시세 · 폴드는 없다', () => {
    const a = breederRoster(T0), b = breederRoster(T0 + 3600_000);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(2);
    for (const p of a) { expect(p.ageMonths).toBeGreaterThanOrEqual(2); expect(p.price).toBe(BREEDER_PRICES[p.breedId]); }
    expect(BREEDER_PRICES.cat_scottishfold).toBeUndefined();
    expect(breederRoster(T0, [a[0]!.id]).some((p) => p.id === a[0]!.id)).toBe(false);
  });

  it('맹견 허가 다섯 단계 — 데려와야 하는 단계 · 기질평가는 앞 셋 뒤 · 정 · 다 마치면 허가', () => {
    const p = createLateStoryPet(LATE_STORIES.find((s) => s.id === 'late_pitbull')!, '단단', T0);
    expect(canDoPermitStep(p, 'register', false).ok).toBe(false);
    expect(canDoPermitStep(p, 'insurance', false).ok).toBe(true);
    expect(canDoPermitStep(p, 'temperament', true).ok).toBe(false);
    completePermitStep(p, 'register'); completePermitStep(p, 'neuter'); completePermitStep(p, 'insurance');
    expect(p.registered && p.neutered).toBe(true);
    p.stats.affection = 40;
    expect(canDoPermitStep(p, 'temperament', true).ok).toBe(false);
    p.stats.affection = 60;
    expect(canDoPermitStep(p, 'temperament', true).ok).toBe(true);
    expect(completePermitStep(p, 'temperament')).toBe(false);
    expect(permitRemaining(p).map((s) => s.id)).toEqual(['education']);
    expect(completePermitStep(p, 'education')).toBe(true);
    expect(p.permit).toBe(true);
    expect(PERMIT_STEPS.length).toBe(5);
  });

  it('이득 — 진료 · 약값 반(접종은 제값) · 훈련 두 배 · 이웃의 말 · 지키기', () => {
    const pit = createPet({ breedId: 'dog_pitbull', name: '단단', ageMonths: 26, route: 'rescue', nowMs: T0, affection: 60 });
    const cat = firstCat(60, 10);
    expect(vetCostMult([cat, pit])).toBe(1);
    pit.permit = true;
    expect(vetCostMult([cat, pit])).toBe(0.5);
    cat.sick = { kind: 'skin', sinceMs: T0 };
    cat.vaccinated = false;
    const r = examPet(cat, T0, vetCostMult([cat, pit]));
    expect(r.cost).toBe(Math.round(VET_PRICES.exam * 0.5) + Math.round(VET_PRICES.medPerDay * 5 * 0.5) + VET_PRICES.vaccine);
    // 훈련 두 배
    const d1 = createPet({ breedId: 'dog_corgi', name: 'a', ageMonths: 12, route: 'shelter', nowMs: T0, affection: 80 });
    const d2 = structuredClone(d1);
    const g1 = trainPet(d1, 'sit', T0, () => 0).gain;
    setPetOwnerMults({ affection: 1.25, train: trainGainMult([pit]) });
    const g2 = trainPet(d2, 'sit', T0, () => 0).gain;
    setPetOwnerMults({ affection: 1, train: 1 });
    expect(g2).toBeCloseTo(g1 * 2, 1);
    expect(PET_OWNER_MULTS.train).toBe(1);
    // 이웃 — 허가 전엔 조심 · 뒤엔 한 번 풀림
    const st = newLateBreedState();
    pit.permit = false;
    expect(waryNeighborLine('okseon', [pit], st)?.eased).toBe(false);
    pit.permit = true;
    expect(waryNeighborLine('okseon', [pit], st)?.eased).toBe(true);
    st.waryEased = ['okseon'];
    expect(waryNeighborLine('okseon', [pit], st)).toBeNull();
    expect(waryNeighborLine('okseon', [cat], st)).toBeNull();
    // 칭호 목표 = 경계하던 이웃 수
    const t = TITLE_DATABASE.find((d) => d.id === 'beyond_prejudice')!;
    expect(t.paths[0]![0]!.goal).toBe(WARY_NEIGHBOR_COUNT);
    expect(petGuardStrength(pit)).toBe(1);
    expect(petGuardStrength(cat)).toBe(0);
  });
});
