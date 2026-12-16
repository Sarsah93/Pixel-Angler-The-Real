/**
 * 388차 — 운반 일감(얼음 나르기)의 거리 · 녹음 · 품삯 규칙과 자리 고르기.
 */
import { describe, expect, it } from 'vitest';
import { DAY_JOBS, deliveryMelt, deliveryTerms, deliveryWage, getDayJob, pickDeliverySpot } from './DayJobs.js';
import { STORY_QUESTS } from './StoryQuestDatabase.js';

describe('388 운반 일감', () => {
  it('얼음 나르기는 M1-02를 끝낸 뒤 · 자리 셋', () => {
    const j = getDayJob('ice_haul');
    expect(j?.requiresQuest).toBe('M1-02');
    expect(j?.delivery?.spots.length).toBe(3);
    expect(j?.delivery?.itemId).toBe('quest_ice_crate');
  });

  it('이력 조건은 있는 이야기를 가리킨다', () => {
    for (const j of DAY_JOBS) if (j.requiresQuest) expect(STORY_QUESTS.some((q) => q.id === j.requiresQuest)).toBe(true);
  });

  it('가까우면 배율 1 · 녹지 않음, 멀수록 배율이 오르고 상한이 있다', () => {
    expect(deliveryTerms(20)).toEqual({ wageMult: 1, meltSec: null });
    const mid = deliveryTerms(120), far = deliveryTerms(300), huge = deliveryTerms(5000);
    expect(mid.wageMult).toBeGreaterThan(1);
    expect(far.wageMult).toBeGreaterThan(mid.wageMult);
    expect(huge.wageMult).toBe(3);
    expect(far.meltSec ?? 0).toBeGreaterThan(mid.meltSec ?? 0);
  });

  it('버티는 시간 안이면 녹지 않고, 늦을수록 깎이되 절반 밑으로는 내려가지 않는다', () => {
    const t = deliveryTerms(300);
    const ms = t.meltSec ?? 0;
    expect(deliveryMelt(t, ms * 0.9)).toBe(0);
    expect(deliveryWage(12000, t, ms * 0.9)).toBe(Math.round(12000 * t.wageMult / 100) * 100);
    expect(deliveryMelt(t, ms * 1.5)).toBeCloseTo(0.5, 5);
    expect(deliveryWage(12000, t, ms * 10)).toBe(Math.round(12000 * t.wageMult * 0.5 / 100) * 100);
    // 가까운 자리는 아무리 늦어도 깎이지 않는다
    expect(deliveryWage(12000, deliveryTerms(10), 9999)).toBe(12000);
  });

  it('같은 날 같은 몫은 늘 같은 자리 · 여러 날이면 자리가 고루 나온다', () => {
    const spots = getDayJob('ice_haul')!.delivery!.spots;
    expect(pickDeliverySpot(spots, 41, 0)).toBe(pickDeliverySpot(spots, 41, 0));
    const seen = new Set<string>();
    for (let d = 0; d < 60; d++) for (let n = 0; n < 2; n++) seen.add(pickDeliverySpot(spots, d, n)!.id);
    expect(seen.size).toBe(3);
  });
});
