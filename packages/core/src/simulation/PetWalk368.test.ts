/**
 * @file PetWalk368.test.ts
 * @description 368차 — 산책 동행: 목줄 · 풀어 주기 · 하루 산책(몸이 바뀐다) · 배변 · 냄새(바람) · 인사 · 텃밭 지키기 · 냄새 일감
 */
import { describe, expect, it } from 'vitest';
import {
  leashLengthM, LEASH_M, needsMuzzle, canStartWalk, canUnleash, recallChance, walkNeedM, touchWalkDay, addWalkDistance,
  walkMoodAdj, petFatMult, rollPoop, scentReachM, bearingDeg, greetDog, raidChance, rollGardenRaid, applyGardenRaid,
  birdScareMult, raidNightsToRoll, offerableScentJob, SCENT_JOBS, lostFindsOfDay, GARDEN_RAIDERS,
  harnessSizeFor, harnessFits, harnessItemId, parseHarnessItem,
} from './PetWalk.js';
import { createPet } from './PetSim.js';
import { petGuardStrength } from './PetLateBreeds.js';
import { newFarmPlot, kstDayIndex } from './FarmSim.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 7, 3);   // KST 12시

const dog = (breedId: Parameters<typeof createPet>[0]['breedId'], o: { aff?: number; daysAgo?: number } = {}) =>
  createPet({ breedId, name: '바둑', ageMonths: 24, route: 'shelter', nowMs: T0 - (o.daysAgo ?? 10) * DAY, affection: o.aff ?? 60 });

describe('368 산책 동행', () => {
  it('목줄 · 입마개 · 풀어 주기 — 핏불은 짧은 줄 · 늘 매고 · 모래밭 · 풀밭에서만 푼다', () => {
    const pit = dog('dog_pitbull'), corgi = dog('dog_corgi');
    expect(leashLengthM(pit)).toBe(LEASH_M.short);
    expect(leashLengthM(corgi)).toBe(LEASH_M.normal);
    expect(needsMuzzle(pit)).toBe(true);
    expect(canStartWalk(pit, { leash: true, muzzle: false }).ok).toBe(false);
    expect(canStartWalk(pit, { leash: true, muzzle: true }).ok).toBe(true);
    expect(canStartWalk(corgi, { leash: false, muzzle: false }).ok).toBe(false);
    const cat = createPet({ breedId: 'cat_cheese', name: '치즈', ageMonths: 24, route: 'story', nowMs: T0 });
    expect(canStartWalk(cat, { leash: true, muzzle: true }).ok).toBe(false);
    expect(canUnleash(pit, 'sand').ok).toBe(false);
    expect(canUnleash(corgi, 'road').ok).toBe(false);
    expect(canUnleash(corgi, 'sand').ok).toBe(true);
    expect(canUnleash(corgi, 'grass').ok).toBe(true);
    corgi.stats.affection = 20;
    expect(canUnleash(corgi, 'grass').ok).toBe(false);
    const lo = recallChance(corgi);
    corgi.stats.affection = 95; corgi.training.wait = 80;
    expect(recallChance(corgi)).toBeGreaterThan(lo);
    expect(recallChance(corgi)).toBeLessThanOrEqual(0.97);
  });

  it('하루 걸음 — 큰 개 · 보더콜리는 더 · 채우면 기운 · 거르면 기분 내리고 살', () => {
    const malt = dog('dog_maltese'), gold = dog('dog_golden'), bc = dog('dog_bordercollie');
    malt.personality.active = 0; gold.personality.active = 0; bc.personality.active = 0;
    expect(walkNeedM(gold)).toBeGreaterThan(walkNeedM(malt));
    const corgi = dog('dog_corgi'); corgi.personality.active = 0;
    expect(walkNeedM(bc)).toBeGreaterThan(walkNeedM(corgi) * 1.2);
    // 첫날 — 걷는다 · 채운다
    const g = addWalkDistance(gold, walkNeedM(gold) + 10, T0);
    expect(g.justMet).toBe(true);
    expect(addWalkDistance(gold, 50, T0).justMet).toBe(false);
    const e0 = gold.stats.energy;
    const s1 = touchWalkDay(gold, T0 + DAY);
    expect(s1?.met).toBe(true);
    expect(gold.stats.energy).toBeGreaterThanOrEqual(e0);
    // 둘째 날 거름 → 셋째 날 매듭에 기분 · 살
    const m0 = gold.stats.mood;
    const s2 = touchWalkDay(gold, T0 + 2 * DAY);
    expect(s2?.missed).toBe(true);
    expect(gold.stats.mood).toBeLessThan(m0);
    expect(petFatMult(gold)).toBeGreaterThan(1);
    expect(walkMoodAdj(gold)).toBeLessThan(0);
    // 켜지 않은 날은 세지 않는다 — 열흘 뒤 켜도 한 번만 매듭
    touchWalkDay(gold, T0 + 12 * DAY);
    expect(gold.walk!.missedStreak).toBe(2);
    // 고양이는 걷지 않는다
    const cat = createPet({ breedId: 'cat_cheese', name: '치즈', ageMonths: 24, route: 'story', nowMs: T0 });
    expect(walkNeedM(cat)).toBe(0);
    expect(touchWalkDay(cat, T0)).toBeNull();
  });

  it('배변 — 걷기 시작하고 조금 뒤 · 작은 개 하루 한 번 · 큰 개 두 번', () => {
    const malt = dog('dog_maltese'), gold = dog('dog_golden');
    addWalkDistance(malt, 10, T0); addWalkDistance(gold, 10, T0);
    expect(rollPoop(malt, 100, () => 0)).toBe(false);
    expect(rollPoop(malt, 300, () => 0)).toBe(true);
    expect(rollPoop(malt, 3000, () => 0)).toBe(false);
    expect(rollPoop(gold, 300, () => 0)).toBe(true);
    expect(rollPoop(gold, 1000, () => 0)).toBe(false);
    expect(rollPoop(gold, 2000, () => 0)).toBe(true);
    expect(rollPoop(gold, 5000, () => 0)).toBe(false);
  });

  it('냄새 — 바람이 불어오는 쪽만 멀리 · 반대쪽은 짧게 · 바람 없으면 고르게 · 코 좋은 품종이 멀리', () => {
    // 북풍(북에서 불어온다) — 북쪽 물건은 멀리, 남쪽 물건은 가까이
    const north = scentReachM(0.85, 0, 6, bearingDeg(0, -10));
    const south = scentReachM(0.85, 0, 6, bearingDeg(0, 10));
    expect(bearingDeg(0, -10)).toBeCloseTo(0);
    expect(bearingDeg(10, 0)).toBeCloseTo(90);
    expect(north).toBeGreaterThan(south * 3);
    const calm = scentReachM(0.85, 0, 0.2, bearingDeg(0, 10));
    expect(calm).toBeGreaterThan(south);
    expect(scentReachM(0.85, null, 5, 0)).toBe(calm);
    expect(scentReachM(0.85, 90, 5, 90)).toBeGreaterThan(scentReachM(0.3, 90, 5, 90));
  });

  it('인사 — 사교성대로 · 입마개는 냄새만', () => {
    const golden = dog('dog_golden'); golden.personality.social = 1;
    expect(greetDog(golden, 0.5, () => 0.5).kind).toBe('play');
    const shy = dog('dog_corgi'); shy.personality.social = -1;
    expect(greetDog(shy, -0.5, () => 0.5).kind).toBe('hide');
    const pit = dog('dog_pitbull'); pit.personality.social = 1;
    expect(greetDog(pit, 0.5, () => 0.5).kind).toBe('sniff');
  });

  it('텃밭 — 들일수록 · 막는 것 없을수록 · 개가 쫓는다 · 허수아비 · 울타리 · 새 배율', () => {
    const open = { rural: 1, guard: 0, fence: false, scarecrow: false };
    expect(raidChance('deer', open, 7)).toBeCloseTo(GARDEN_RAIDERS.deer.nightly);
    expect(raidChance('deer', { ...open, rural: 0.5 }, 7)).toBeCloseTo(GARDEN_RAIDERS.deer.nightly * 0.5);
    expect(raidChance('deer', { ...open, fence: true }, 7)).toBeLessThan(raidChance('deer', open, 7) * 0.2);
    expect(raidChance('boar', open, 2)).toBe(0);
    expect(raidChance('deer', { ...open, rural: 0 }, 7)).toBe(0);
    // 천 밤 — 지키는 개가 있으면 쫓긴 몫이 크다(허가 핏불이 가장)
    const pit = dog('dog_pitbull'); pit.permit = true;
    const g = petGuardStrength(pit);
    let hits = 0, chased = 0, hitsNoDog = 0;
    for (let d = 0; d < 3000; d++) {
      const r = rollGardenRaid(20000 + d, 77, { ...open, guard: g }, 8);
      if (r) { if (r.chased) chased++; else hits++; }
      const r0 = rollGardenRaid(20000 + d, 77, open, 8);
      if (r0 && !r0.chased) hitsNoDog++;
    }
    expect(chased).toBeGreaterThan(hits * 3);
    expect(hitsNoDog).toBeGreaterThan(hits * 3);
    expect(birdScareMult(1, true)).toBeCloseTo(0.4 * 0.7);
    expect(birdScareMult(0, false)).toBe(1);
  });

  it('해친 칸 — 섬이 준다 · 도둑은 익은 칸만', () => {
    const p = newFarmPlot('plot', T0);
    p.cells[0]!.cropId = 'lettuce'; p.cells[0]!.growth = 0.4; p.cells[0]!.stand = 1;
    p.cells[1]!.cropId = 'tomato'; p.cells[1]!.growth = 0.9; p.cells[1]!.stand = 1;
    const hit = applyGardenRaid('thief', p.cells, 100, 5);
    expect(hit).toEqual([1]);
    expect(p.cells[1]!.stand).toBeLessThan(0.6);
    expect(p.cells[0]!.stand).toBe(1);
    const hit2 = applyGardenRaid('boar', p.cells, 101, 5);
    expect(hit2.length).toBeGreaterThanOrEqual(1);
  });

  it('굴릴 밤 — 새벽 5시 지나면 어젯밤까지 · 처음은 굴리지 않음 · 최대 7밤', () => {
    const today = kstDayIndex(T0);
    expect(raidNightsToRoll(undefined, T0)).toEqual([]);
    expect(raidNightsToRoll(today - 1, T0)).toEqual([]);
    expect(raidNightsToRoll(today - 3, T0)).toEqual([today - 2, today - 1]);
    expect(raidNightsToRoll(today - 30, T0).length).toBe(7);
  });

  it('냄새 일감 — 강아지 온 지 2일 뒤 · 하나씩 · 끝내고 4일 쉼 · 차례대로 그 사람에게', () => {
    const today = kstDayIndex(T0);
    expect(offerableScentJob('mun_pilgu', {}, null, T0)).toBeNull();
    expect(offerableScentJob('mun_pilgu', {}, today - 1, T0)).toBeNull();
    expect(offerableScentJob('mun_pilgu', {}, today - 3, T0)?.id).toBe('scent_keys');
    expect(offerableScentJob('okseon', {}, today - 3, T0)).toBeNull();
    expect(offerableScentJob('okseon', { scent_keys: { stage: 'active', day: today } }, today - 3, T0)).toBeNull();
    expect(offerableScentJob('okseon', { scent_keys: { stage: 'done', day: today - 2 } }, today - 9, T0)).toBeNull();
    expect(offerableScentJob('okseon', { scent_keys: { stage: 'done', day: today - 5 } }, today - 9, T0)?.id).toBe('scent_ring');
    expect(SCENT_JOBS.length).toBe(3);
    // 떨어진 물건 — 같은 날 같은 고장이면 같다
    expect(lostFindsOfDay('sokcho_v2', T0)).toEqual(lostFindsOfDay('sokcho_v2', T0 + 3600_000));
    expect(lostFindsOfDay('sokcho_v2', T0).picks.length).toBeGreaterThanOrEqual(2);
  });

  it('368(2) 하네스 — 몸무게대로 S · M · L · 강아지 때는 작은 것 · 아이템 id 왕복', () => {
    expect(harnessSizeFor(dog('dog_maltese'), T0)).toBe('S');
    expect(harnessSizeFor(dog('dog_golden'), T0)).toBe('L');
    const pup = createPet({ breedId: 'dog_golden', name: '아기', ageMonths: 2, route: 'shelter', nowMs: T0 });
    expect(harnessSizeFor(pup, T0)).toBe('S');
    expect(harnessFits(dog('dog_golden'), 'S', T0)).toBe(false);
    expect(parseHarnessItem(harnessItemId('vest', 'M'))).toEqual({ shape: 'vest', size: 'M' });
    expect(parseHarnessItem('pet_leash')).toBeNull();
  });
});
