/**
 * @file StoryObjectiveMatch398.test.ts
 * @description 398차 — 어획 목표의 지역 조건(제주 대회 예선 · 결선) · 옛 목표는 어디서든.
 */
import { describe, expect, it } from 'vitest';
import type { StoryObjective } from '../types/Story.js';
import { catchObjectiveMatches, catchObjectiveMiss, objectiveRegionOk, type CatchFacts } from './StoryObjectiveMatch.js';
import { getStoryQuest } from '../db-schema/StoryQuestDatabase.js';

const yellowtail = (over: Partial<CatchFacts> = {}): CatchFacts => ({
  speciesId: 'yellowtail', lengthCm: 84, month: 1, method: 'rod', selfCaught: true, regionId: 'jeju', ...over,
});

describe('398 — 어획 목표 지역 조건', () => {
  it('지역이 없는 목표는 어디서 잡아도 센다(옛 목표 · 옛 세이브)', () => {
    const o: StoryObjective = { kind: 'catch', speciesId: 'yellowtail', labelKo: '방어', labelEn: 'Yellowtail' };
    expect(catchObjectiveMatches(o, yellowtail({ regionId: 'gangwon_sokcho' }))).toBe(true);
    expect(catchObjectiveMatches(o, yellowtail({ regionId: undefined }))).toBe(true);
  });

  it('지역이 있는 목표는 그 지역에서 잡은 것만 센다', () => {
    const o: StoryObjective = { kind: 'catch', speciesId: 'yellowtail', regionId: 'jeju', labelKo: '방어', labelEn: 'Yellowtail' };
    expect(catchObjectiveMatches(o, yellowtail())).toBe(true);
    expect(catchObjectiveMiss(o, yellowtail({ regionId: 'ulsan' }))).toBe('region');
    expect(catchObjectiveMiss(o, yellowtail({ regionId: undefined }))).toBe('region');
  });

  it('어긋난 첫 조건을 알려 준다 — 크기 · 철이 먼저, 지역 · 장소는 뒤', () => {
    const o: StoryObjective = { kind: 'catch', speciesId: 'yellowtail', minCm: 80, season: ['winter'], regionId: 'jeju', labelKo: '방어', labelEn: 'Yellowtail' };
    expect(catchObjectiveMiss(o, yellowtail({ lengthCm: 70, regionId: 'ulsan' }))).toBe('size');
    expect(catchObjectiveMiss(o, yellowtail({ month: 7 }))).toBe('season');
    expect(catchObjectiveMiss(o, yellowtail({ speciesId: 'red_seabream' }))).toBe('species');
    expect(catchObjectiveMiss({ ...o, spotKind: 'breakwater' }, yellowtail({ regionId: 'ulsan' }))).toBe('region');
    expect(catchObjectiveMiss({ kind: 'release', labelKo: '', labelEn: '' }, yellowtail())).toBe('kind');
  });

  it('지역 도우미 — 채집 목표와 같은 규칙', () => {
    expect(objectiveRegionOk({}, 'ulsan')).toBe(true);
    expect(objectiveRegionOk({ regionId: 'jeju' }, 'jeju')).toBe(true);
    expect(objectiveRegionOk({ regionId: 'jeju' }, 'ulsan')).toBe(false);
  });

  it('제주 장 — 예선 · 결선 · 채집 목표가 제주로 묶였다', () => {
    const regionOf = (qid: string, i: number): string | undefined => getStoryQuest(qid)?.objectives[i]?.regionId;
    expect(regionOf('M5-02', 0)).toBe('jeju');
    expect(regionOf('M5-05', 0)).toBe('jeju');
    expect(regionOf('M5-06', 0)).toBe('jeju');
    expect(regionOf('M5-08', 0)).toBe('jeju');
    expect(getStoryQuest('M5-06')?.objectives[0]?.minCm).toBeGreaterThan(0);
  });
});
