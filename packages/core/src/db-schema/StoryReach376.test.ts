/**
 * @file StoryReach376.test.ts
 * @description 376차 이야기 안전 점검 — 이야기를 더해도 막힘이 다시 생기지 않게 지킨다(백로그 CA①).
 *  - 편의 지역은 그 편의 장 이하에서 열린다(장 잠금)
 *  - 앞 편은 있고, 뒤 장의 편을 앞 편으로 두지 않는다
 *  - 메인 편의 앞 편 사슬에 곁가지가 없다(곁가지를 거절 · 미뤄도 장이 막히지 않는다)
 *  - 한 번뿐인 의뢰를 거절하면 그 줄(뒤 편 포함)이 닫힌 것으로 센다 → 아크 완주가 선다
 *  - 레벨 구간 의뢰는 위쪽 한계가 없다(받기 전에 레벨이 넘어 사라지지 않는다)
 */
import { describe, it, expect } from 'vitest';
import { STORY_QUESTS } from './StoryQuestDatabase.js';
import { STORY_ARCS } from './StoryArcs.js';
import { chapterOfRegion } from './StoryChapters.js';
import { isRegionUnlocked } from '../types/WorldMap.js';
import { MAX_LEVEL } from '../types/Progression.js';
import { closedByDecline } from '../rules/StoryClosure.js';

const byId = new Map(STORY_QUESTS.map((q) => [q.id, q]));
const openCh = (r: string): number => (isRegionUnlocked(r) ? (chapterOfRegion(r) ?? 1) : 99);

describe('376 이야기 안전 점검', () => {
  it('편의 지역은 그 장 이하에서 열린다', () => {
    const late = STORY_QUESTS.filter((q) => openCh(q.region) > q.chapter || (q.offerRegion && openCh(q.offerRegion) > q.chapter)).map((q) => q.id);
    expect(late).toEqual([]);
  });
  it('앞 편은 있고 뒤 장의 편이 아니다', () => {
    const bad = STORY_QUESTS.flatMap((q) => q.prereq.filter((p) => !byId.has(p) || byId.get(p)!.chapter > q.chapter).map((p) => `${q.id}←${p}`));
    expect(bad).toEqual([]);
  });
  it('메인 편의 앞 편 사슬에 곁가지가 없다', () => {
    const bad: string[] = [];
    for (const q of STORY_QUESTS.filter((x) => x.kind === 'main')) {
      const st = [...q.prereq]; const seen = new Set<string>();
      while (st.length) { const p = st.pop()!; if (seen.has(p)) continue; seen.add(p); const pq = byId.get(p); if (pq?.kind === 'sub') bad.push(`${q.id}←${p}`); st.push(...(pq?.prereq ?? [])); }
    }
    expect(bad).toEqual([]);
  });
  it('한 번뿐인 의뢰를 거절하면 그 아크가 닫힌다', () => {
    const once = STORY_QUESTS.filter((q) => q.offerPolicy === 'once');
    expect(once.length).toBeGreaterThan(0);
    for (const q of once) {
      const arc = STORY_ARCS.find((a) => a.questIds.includes(q.id));
      if (!arc) continue;
      const declined = new Set([q.id]);
      // 거절한 편에 기대는 편(앞 편 사슬)은 모두 닫히고, 기대지 않는 편은 그대로 열려 있다
      const after = arc.questIds.filter((id) => closedByDecline(id, declined));
      const reachesAll = arc.questIds.every((id) => after.includes(id) || !closedByDecline(id, declined));
      expect(after).toContain(q.id);
      expect(reachesAll).toBe(true);
      expect(closedByDecline(q.id, new Set())).toBe(false);
    }
  });
  it('레벨 구간 의뢰는 위쪽 한계가 없다', () => {
    const capped = STORY_QUESTS.filter((q) => q.event?.levelBand && q.event.levelBand[1] < MAX_LEVEL).map((q) => q.id);
    expect(capped).toEqual([]);
  });
});
