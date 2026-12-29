/**
 * @file TownNewsStore.ts
 * @description 413 — 주민 반응 저장소. 내 저장에만 있고 내 화면에서만 나온다. 규칙과 대사는 core `rules/TownNews` · `rules/TownAsk`.
 *
 * 홈타운에는 소식을 들을 사람이 없어 만들지 않는다(남의 홈타운도 같다).
 */

import {
  addDeed, addNews, affinityTier, answerAsk, askSleepsLeft, askState, closeAsk, enterTown, kstParts, newTownAskBook, newTownNewsBook, newsOf, nextFishTip,
  noteAskCatch, noteCast, noteLanded, npcWhereabouts, offerAsk, readTownAskBook, readTownNewsBook, routineOfNpc, streetNews, talksNear, tellNews,
  askEndLine, askOfferLines, askRemindLines, TOWN_NEWS_VOICES, TUNING,
  type CatchMark, type StorySpotKind, type TownAsk, type TownAskBook, type TownAskState, type TownLine, type TownNewsBook,
} from '@tra/core';
import { StoryStore } from './StoryStore.js';
import { TideLoreStore } from './TideLoreStore.js';

const HOME = 'hometown';
export type TownNewsSave = TownNewsBook & { asks?: TownAskBook };
type AskOffer = NonNullable<ReturnType<typeof offerAsk>>;

/** 지금 항구에 나와 있는 사람 — 그날 소식은 이 사람들이 먼저 안다 */
function peopleOut(): string[] {
  const k = kstParts(), min = Number(k.hh) * 60 + Number(k.mi), wd = ['일', '월', '화', '수', '목', '금', '토'].indexOf(k.dow);
  return Object.keys(TOWN_NEWS_VOICES).filter((id) => npcWhereabouts(routineOfNpc(id), min, wd).where === 'post');
}

class TownNewsStoreImpl {
  private book: TownNewsBook = newTownNewsBook();
  private asks: TownAskBook = newTownAskBook();

  /** 지역에 들어섰다 — 지난 잠만큼 식힌다 */
  enter(regionId: string): void { if (regionId !== HOME) enterTown(this.book, regionId, StoryStore.storyDay); }

  /** 가져가기로 했거나 스스로 놓아준 고기를 소식으로 올린다 */
  add(m: CatchMark | null | undefined, spot: StorySpotKind, freed = false): void {
    if (!m || m.regionId === HOME || (freed && !m.big)) return;
    addNews(this.book, m.regionId, newsOf(m, spot, StoryStore.storyDay, peopleOut(), freed));
  }

  /** 공동작업에서 가장 좋은 등급을 받았다 */
  addHandwork(regionId: string): void { addDeed(this.book, regionId, 'handwork', StoryStore.storyDay, peopleOut()); }
  cast(regionId: string): void { if (regionId !== HOME) noteCast(this.book, regionId, StoryStore.storyDay, peopleOut()); }
  landed(regionId: string): void { if (regionId !== HOME) noteLanded(this.book, regionId, StoryStore.storyDay); }

  private aloof(npcId: string): boolean { const t = affinityTier(StoryStore.affinityOf(npcId)); return t === 'hostile' || t === 'cold'; }

  /** 말을 건 사람의 첫마디 — 사이가 냉담하면 모른 척한다 */
  greet(npcId: string, regionId: string): TownLine | null {
    if (this.aloof(npcId)) return null;
    const v = StoryStore.affinityOf(npcId);
    return tellNews(this.book, { regionId, npcId, today: StoryStore.storyDay, veiled: StoryStore.isVeiled(npcId), warm: talksNear(v), acquainted: v !== 0 });
  }

  /** 지나가는 사람의 한마디 */
  street(regionId: string): TownLine | null { return streetNews(this.book, regionId, StoryStore.storyDay); }

  // ── 413(2) 부탁 ──────────────────────────────────
  /** 이 사람에게 맡은 부탁 */
  askOf(npcId: string, regionId: string): { ask: TownAsk; state: TownAskState } | null {
    const ask = this.asks.open[regionId];
    return ask?.npcId === npcId ? { ask, state: askState(ask, StoryStore.storyDay) } : null;
  }
  /** 맡은 부탁 모두(일지 「앞으로」) */
  openAsks(): { ask: TownAsk; state: TownAskState; left: number }[] {
    const today = StoryStore.storyDay;
    return Object.values(this.asks.open).map((ask) => ({ ask, state: askState(ask, today), left: askSleepsLeft(ask, today) }));
  }
  /** 이 사람이 꺼낼 부탁 */
  offer(npcId: string, regionId: string): { offer: AskOffer; lines: TownLine[] } | null {
    if (this.aloof(npcId)) return null;
    const offer = offerAsk(this.book, this.asks, { regionId, npcId, today: StoryStore.storyDay, month: Number(kstParts().mo) });
    return offer && { offer, lines: askOfferLines(this.asks, offer.ask) };
  }
  answer(offer: AskOffer, yes: boolean): void { answerAsk(this.asks, offer, yes); }
  remind(ask: TownAsk): TownLine[] { return askRemindLines(ask, StoryStore.storyDay); }

  /** 부탁을 마쳤다 — 그 사람의 말과, 다 했으면 알려 주는 것 하나. 조사는 바다 평판이 오른다 */
  close(regionId: string): { won: boolean; lines: TownLine[]; tip?: { line: TownLine; tideNoteKo?: string } } | null {
    const today = StoryStore.storyDay, end = closeAsk(this.asks, regionId, today);
    if (!end) return null;
    const lines = [askEndLine(this.asks, end, today)];
    if (!end.won) return { won: false, lines };
    if (end.ask.kind === 'survey') StoryStore.addSeaRep(TUNING.townNews.surveySeaRep);
    const tip = nextFishTip(this.asks, end.ask, TideLoreStore.knows(end.ask.speciesId));
    const learned = tip.kind === 'tide' ? TideLoreStore.learn(end.ask.speciesId) : null;
    return { won: true, lines: [...lines, tip.line], ...(tip.kind ? { tip: { line: tip.line, ...(learned ? { tideNoteKo: learned.noteKo } : {}) } } : {}) };
  }

  /** 정당하게 낚은 고기 — 낚은 때 한 번(내기), 살려서 놓아준 때 한 번(조사) */
  noteCatch(regionId: string, speciesId: string, lengthCm: number, freed: boolean): { ask: TownAsk; state: TownAskState } | null {
    const ask = noteAskCatch(this.asks, { regionId, speciesId, lengthCm, freed }, StoryStore.storyDay);
    return ask && { ask, state: askState(ask, StoryStore.storyDay) };
  }
  /** 이 고기와 상관있는 부탁(기록지 한 줄) */
  askFor(regionId: string, speciesId: string): { ask: TownAsk; state: TownAskState } | null {
    const ask = this.asks.open[regionId];
    return ask?.speciesId === speciesId ? { ask, state: askState(ask, StoryStore.storyDay) } : null;
  }

  /** dev — 맡은 부탁을 채운다 · 쉬는 날을 지운다 */
  devFillAsk(regionId: string): boolean { const a = this.asks.open[regionId]; if (a) a.got = a.goal; return !!a; }
  devSkipRest(): void { this.asks.endedOn = {}; }

  serialize(): TownNewsSave { return JSON.parse(JSON.stringify({ ...this.book, asks: this.asks })) as TownNewsSave; }
  deserialize(s: TownNewsSave | undefined): void { this.book = readTownNewsBook(s); this.asks = readTownAskBook(s?.asks); }
  resetAll(): void { this.book = newTownNewsBook(); this.asks = newTownAskBook(); }
}

export const TownNewsStore = new TownNewsStoreImpl();
if (import.meta.env.DEV) (globalThis as unknown as { __TOWN: TownNewsStoreImpl }).__TOWN = TownNewsStore;
