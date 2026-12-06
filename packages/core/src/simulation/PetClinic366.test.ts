/**
 * @file PetClinic366.test.ts
 * @description 366차 — 병 · 진료 · 약 · 보호소 주간 목록 · 구조 공고 · 이동장
 */
import { describe, expect, it } from 'vitest';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { createPet, tickPet } from './PetSim.js';
import {
  examPet, givePetMed, canGiveMed, rollSkinSick, skinSickChancePerHour, shelterRoster, kstWeekIndex,
  newRescueDog, startRescueNotice, rescueNoticeDaysLeft, fitsCarrier, carriedPetWeightKg, VET_PRICES, PET_MED_DAYS,
} from './PetClinic.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 7, 3, 0, 0);   // 월요일 12시 KST

describe('366 병 · 진료 · 약', () => {
  it('잘 돌보면 피부병 확률 0 · 털이 나쁘면 오른다', () => {
    const p = createPet({ breedId: 'cat_cheese', name: 'a', ageMonths: 24, route: 'story', nowMs: T0 });
    p.lastBathMs = T0;
    expect(skinSickChancePerHour(p, 0, T0)).toBe(0);
    p.stats.coat = 10;
    expect(skinSickChancePerHour(p, 3, T0 + 20 * DAY)).toBeGreaterThan(0.01);
    expect(rollSkinSick(p, 3, 10 * 3_600_000, T0, () => 0)).toBe(true);
    expect(p.sick?.kind).toBe('skin');
  });
  it('진료 → 약 하루 한 번 → 다 먹으면 낫는다 · 접종 · 등록', () => {
    const p = createPet({ breedId: 'dog_jindo_yellow', name: 'b', ageMonths: 3, route: 'rescue', nowMs: T0 });
    p.sick = { kind: 'skin', sinceMs: T0 };
    const r = examPet(p, T0);
    expect(r.sick).toBe('skin');
    expect(r.cost).toBe(VET_PRICES.exam + VET_PRICES.medPerDay * PET_MED_DAYS.skin + VET_PRICES.vaccine);
    expect(p.vaccinated && p.registered).toBe(true);
    expect(canGiveMed(p, T0)).toBe(false);                 // 오늘은 병원에서 먹였다
    for (let d = 1; d < PET_MED_DAYS.skin - 1; d++) expect(givePetMed(p, T0 + d * DAY)).toBe(false);
    expect(givePetMed(p, T0 + (PET_MED_DAYS.skin - 1) * DAY)).toBe(true);
    expect(p.sick).toBeNull();
  });
  it('약 없이도 결국 낫는다(배탈 사흘)', () => {
    const p = createPet({ breedId: 'cat_cheese', name: 'c', ageMonths: 24, route: 'story', nowMs: T0 });
    p.sick = { kind: 'tummy', sinceMs: T0 };
    tickPet(p, 3_600_000, 'rest', T0 + 2 * DAY);
    expect(p.sick).not.toBeNull();
    tickPet(p, 3_600_000, 'rest', T0 + 3 * DAY + 1);
    expect(p.sick).toBeNull();
  });
});

describe('366 보호소 · 구조 · 이동장', () => {
  it('같은 주 · 같은 고장은 같은 목록 · 다음 주는 바뀐다 · 늦은 품종 없음', () => {
    const a = shelterRoster('sokcho_v2', T0);
    const b = shelterRoster('sokcho_v2', T0 + 3 * DAY);
    expect(kstWeekIndex(T0)).toBe(kstWeekIndex(T0 + 3 * DAY));
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(2);
    for (const x of a) expect(PET_BREEDS[x.breedId].late).toBe(false);
    const c = shelterRoster('sokcho_v2', T0 + 7 * DAY);
    expect(c.map((x) => x.id)).not.toEqual(a.map((x) => x.id));
    expect(shelterRoster('sokcho_v2', T0, [a[0]!.id]).length).toBe(a.length - 1);
  });
  it('구조 공고 10일', () => {
    const st = newRescueDog();
    st.stage = 'found';
    startRescueNotice(st, T0);
    expect(rescueNoticeDaysLeft(st, T0)).toBe(10);
    expect(rescueNoticeDaysLeft(st, T0 + 10 * DAY)).toBe(0);
  });
  it('이동장 — 작은 이동장 9kg · 켄넬 32kg', () => {
    expect(fitsCarrier(5, 'small')).toBe(true);
    expect(fitsCarrier(20, 'small')).toBe(false);
    expect(fitsCarrier(20, 'kennel')).toBe(true);
    expect(carriedPetWeightKg(5, 'small')).toBe(6.2);
  });
});
