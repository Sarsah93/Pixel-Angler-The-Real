/**
 * @file TownNewsStore.ts
 * @description 413 — 주민 반응 저장소. 내 저장에만 있고 내 화면에서만 나온다. 규칙과 대사는 core `rules/TownNews`.
 *
 * 홈타운에는 소식을 들을 사람이 없어 만들지 않는다(남의 홈타운도 같다).
 */

import {
  addNews, enterTown, kstParts, newTownNewsBook, newsOf, npcWhereabouts, readTownNewsBook, routineOfNpc, streetNews, talksNear, tellNews, affinityTier,
  TOWN_NEWS_VOICES, type CatchMark, type StorySpotKind, type TownNewsBook,
} from '@tra/core';
import { StoryStore } from './StoryStore.js';

class TownNewsStoreImpl {
  private book: TownNewsBook = newTownNewsBook();

  /** 지역에 들어섰다 — 지난 잠만큼 식힌다 */
  enter(regionId: string): void { if (regionId !== 'hometown') enterTown(this.book, regionId, StoryStore.storyDay); }

  /** 가져가기로 한 고기를 소식으로 올린다 — 지금 항구에 나와 있는 사람이 먼저 안다 */
  add(m: CatchMark | null | undefined, spot: StorySpotKind): void {
    if (!m || m.regionId === 'hometown') return;
    const k = kstParts(), min = Number(k.hh) * 60 + Number(k.mi), wd = ['일', '월', '화', '수', '목', '금', '토'].indexOf(k.dow);
    const out = Object.keys(TOWN_NEWS_VOICES).filter((id) => npcWhereabouts(routineOfNpc(id), min, wd).where === 'post');
    addNews(this.book, m.regionId, newsOf(m, spot, StoryStore.storyDay, out));
  }

  /** 말을 건 사람의 첫마디 — 사이가 냉담하면 모른 척한다 */
  greet(npcId: string, regionId: string): { ko: string; en: string } | null {
    const v = StoryStore.affinityOf(npcId), tier = affinityTier(v);
    if (tier === 'hostile' || tier === 'cold') return null;
    return tellNews(this.book, { regionId, npcId, today: StoryStore.storyDay, veiled: StoryStore.isVeiled(npcId), warm: talksNear(v) });
  }

  /** 지나가는 사람의 한마디 */
  street(regionId: string): { ko: string; en: string } | null { return streetNews(this.book, regionId, StoryStore.storyDay); }

  serialize(): TownNewsBook { return JSON.parse(JSON.stringify(this.book)) as TownNewsBook; }
  deserialize(s: TownNewsBook | undefined): void { this.book = readTownNewsBook(s); }
  resetAll(): void { this.book = newTownNewsBook(); }
}

export const TownNewsStore = new TownNewsStoreImpl();
if (import.meta.env.DEV) (globalThis as unknown as { __TOWN: TownNewsStoreImpl }).__TOWN = TownNewsStore;
