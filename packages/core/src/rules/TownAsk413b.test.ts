import { describe, expect, it } from 'vitest';
import { TUNING } from '../config/tuning.js';
import { NPC_IDLE } from '../db-schema/NpcIdleLines.js';
import { getStoryNpc, STORY_ARCS, STORY_MAIN_NPCS } from '../db-schema/StoryArcs.js';
import { FISH_TIP_LINES, TOWN_ASKERS } from '../db-schema/TownAskLines.js';
import { ORACLE_FISH_DB } from '../simulation/FishSpawningOracle.js';
import { catchMark, catchRankRow } from './CatchRank.js';
import { playerAddressIssues } from './PlayerAddress.js';
import { answerAsk, askEndLine, askOfferLines, askRemindLines, askSleepsLeft, askState, closeAsk, newTownAskBook, nextFishTip, noteAskCatch, offerAsk, readTownAskBook, type TownAsk, type TownAskBook } from './TownAsk.js';
import { addDeed, addNews, enterTown, newTownNewsBook, newsOf, newsToTell, noteCast, noteLanded, readTownNewsBook, streetNews, tellNews, type TownNewsBook } from './TownNews.js';

const R = 'gangwon_sokcho', ALL = ['okseon', 'hyeonsu', 'oh_sechan'];
const put = (b: TownNewsBook, id: string, cm: number, day: number, prev?: number, freed = false) =>
  addNews(b, R, newsOf(catchMark(id, cm, R, prev, prev === undefined ? 0 : 5)!, 'breakwater', day, ALL, freed));
const offer = (n: TownNewsBook, a: TownAskBook, npcId: string, today: number, month = 11) => offerAsk(n, a, { regionId: R, npcId, today, month });
const catchIt = (a: TownAskBook, id: string, cm: number, today: number, freed = false) => noteAskCatch(a, { regionId: R, speciesId: id, lengthCm: cm, freed }, today);
/** 소식 하나 → 내기를 받고 → 이기거나 진다 */
function round(a: TownAskBook, day: number, win: boolean): TownAsk {
  const n = newTownNewsBook();
  put(n, 'flatfish', 75, day, 60);
  const o = offer(n, a, 'hyeonsu', day)!;
  answerAsk(a, o, true);
  if (win) catchIt(a, 'flatfish', o.ask.goal, day);
  closeAsk(a, R, win ? day : day + TUNING.townNews.betSleeps);
  return o.ask;
}

describe('413(2) 도현수의 내기', () => {
  it('이기면 어려워지고 지면 쉬워진다', () => {
    const a = newTownAskBook(), row = catchRankRow('flatfish', R)!;
    const goals = [true, true, true, false, false, false].map((win, i) => round(a, 10 + i * 10, win).goal);
    expect(goals).toEqual([row[1], row[2], row[3], row[3], row[2], row[1]].map(Math.ceil));
    expect(a.level).toBe(0);
  });
  it('세 잠이 지나면 끝난다 — 마지막 날까지는 된다. 이미 넘겼으면 늦게 말해도 이긴다', () => {
    const n = newTownNewsBook(), a = newTownAskBook();
    put(n, 'flatfish', 75, 10, 60);
    answerAsk(a, offer(n, a, 'hyeonsu', 10)!, true);
    const ask = a.open[R];
    expect([10, 11, 12, 13].map((d) => askState(ask, d))).toEqual(['open', 'open', 'open', 'over']);
    expect(askSleepsLeft(ask, 12)).toBe(1);
    expect(catchIt(a, 'flatfish', ask.goal - 1, 11)).not.toBeNull();
    expect(catchIt(a, 'flatfish', ask.goal - 3, 11)).toBeNull();   // 더 작은 것은 새 소식이 아니다
    expect(catchIt(a, 'chub_mackerel', 90, 11)).toBeNull();
    expect(catchIt(a, 'flatfish', ask.goal, 12)!.got).toBe(ask.goal);
    expect(askState(ask, 20)).toBe('done');
    expect(closeAsk(a, R, 20)!.won).toBe(true);
  });
  it('기한이 지난 뒤에 낚은 것은 세지 않는다', () => {
    const n = newTownNewsBook(), a = newTownAskBook();
    put(n, 'flatfish', 75, 10, 60);
    answerAsk(a, offer(n, a, 'hyeonsu', 10)!, true);
    expect(catchIt(a, 'flatfish', 90, 13)).toBeNull();
    expect(closeAsk(a, R, 13)!.won).toBe(false);
  });
  it('지난 결과를 기억해 말한다', () => {
    const a = newTownAskBook(), says = (d: number): string => { const n = newTownNewsBook(); put(n, 'flatfish', 75, d, 60); return askOfferLines(a, offer(n, a, 'hyeonsu', d)!.ask)[0].ko; };
    expect(says(1)).toContain('요즘');
    round(a, 5, true); expect(says(20)).toContain('내가 졌잖아');
    round(a, 30, false); expect(says(50)).toContain('봐줄게');
  });
  it('이길 때마다 아는 것을 하나씩 — 이미 아는 물때는 건너뛰고, 다 말하면 더 없다', () => {
    const a = newTownAskBook(), ask: TownAsk = { kind: 'bet', npcId: 'hyeonsu', regionId: R, speciesId: 'flatfish', day: 1, goal: 60, got: 61 };
    expect([1, 2, 3, 4].map(() => nextFishTip(a, ask, false).kind)).toEqual(['tide', 'ground', 'bait', null]);
    expect(nextFishTip(newTownAskBook(), ask, true).kind).toBe('ground');
  });
});

describe('413(2) 재고 놓아주기', () => {
  it('처음 잡은 어종에만, 놓아준 세 마리로 끝난다', () => {
    const n = newTownNewsBook(), a = newTownAskBook();
    put(n, 'flatfish', 75, 10, 60);
    expect(offer(n, a, 'oh_sechan', 10)).toBeNull();
    put(n, 'chub_mackerel', 34, 10);
    answerAsk(a, offer(n, a, 'oh_sechan', 10)!, true);
    expect(catchIt(a, 'chub_mackerel', 30, 10)).toBeNull();   // 가져간 것은 세지 않는다
    for (let i = 1; i <= 3; i++) expect(catchIt(a, 'chub_mackerel', 25 + i, 11, true)!.got).toBe(i);
    expect(askState(a.open[R], 11)).toBe('done');
    expect(catchIt(a, 'chub_mackerel', 30, 11, true)).toBeNull();
  });
  it('큰 고기로 알려졌어도 처음 잡은 어종이면 부탁한다', () => {
    const n = newTownNewsBook(), a = newTownAskBook();
    put(n, 'flatfish', 80, 10);
    expect(n.towns[R].news[0].kind).toBe('big');
    expect(offer(n, a, 'oh_sechan', 10)?.ask.speciesId).toBe('flatfish');
  });
});

describe('413(2) 부탁 규칙', () => {
  it('한 지역에 하나만 열리고, 끝난 뒤 세 잠은 쉰다', () => {
    const n = newTownNewsBook(), a = newTownAskBook();
    put(n, 'flatfish', 75, 10, 60); put(n, 'chub_mackerel', 34, 10);
    answerAsk(a, offer(n, a, 'hyeonsu', 10)!, true);
    expect(offer(n, a, 'oh_sechan', 10)).toBeNull();
    closeAsk(a, R, 10);
    expect([11, 12, 13].map((d) => !!offer(n, a, 'oh_sechan', d))).toEqual([false, false, true]);
  });
  it('다음에 하겠다고 하면 같은 소식으로 다시 묻지 않는다 — 저장하고 불러와도', () => {
    let n = newTownNewsBook(); const a = newTownAskBook();
    put(n, 'flatfish', 75, 10, 60);
    answerAsk(a, offer(n, a, 'hyeonsu', 10)!, false);
    n = readTownNewsBook(JSON.parse(JSON.stringify(n)) as TownNewsBook);
    expect(offer(n, a, 'hyeonsu', 11)).toBeNull();
    expect(a.open[R]).toBeUndefined();
  });
  it('너무 드문 고기 · 금어기 고기로는 부탁하지 않는다', () => {
    const a = newTownAskBook();
    for (const [id, cm] of [['swordfish', 300], ['longtooth_grouper', 110]] as const) {
      const n = newTownNewsBook(); put(n, id, cm, 10, 80); if (n.towns[R].news.length) expect(offer(n, a, 'hyeonsu', 10), id).toBeNull();
    }
    const f = ORACLE_FISH_DB.find((x) => x.closedMonths?.length && x.speciesId === 'black_seabream')!;
    const n = newTownNewsBook(); put(n, f.speciesId, 55, 10, 40);
    expect(offer(n, a, 'hyeonsu', 10, f.closedMonths![0])).toBeNull();
    expect(offer(n, a, 'hyeonsu', 10, 11)).not.toBeNull();
  });
  it('옛 저장 · 사라진 어종은 빈 수첩으로', () => {
    expect(readTownAskBook(undefined)).toEqual(newTownAskBook());
    expect(readTownAskBook({ open: { [R]: { kind: 'bet', npcId: 'hyeonsu', regionId: R, speciesId: 'gone', day: 1, goal: 1, got: 0 } } }).open).toEqual({});
  });
  it('어떤 어종 · 어떤 차례에도 빈칸이 남지 않는다', () => {
    for (const f of ORACLE_FISH_DB) for (const [npcId, asker] of Object.entries(TOWN_ASKERS)) for (const got of [0, 2]) for (const day of [10, 11, 12, 13]) {
      const ask: TownAsk = { kind: asker.kind, npcId, regionId: R, speciesId: f.speciesId, day: 10, goal: asker.kind === 'bet' ? 63 : 3, got };
      const out = [true, false].flatMap((lastWon) => askOfferLines({ ...newTownAskBook(), lastWon }, ask)).concat(askRemindLines(ask, day))
        .concat([0, 1].flatMap((ended) => [true, false].map((won) => askEndLine({ ...newTownAskBook(), ended }, { ask, won }, day)))).concat([1, 2, 3, 4].map(() => nextFishTip(newTownAskBook(), ask, false).line));
      for (const x of out) { expect(x.ko + x.en, x.ko).not.toMatch(/[{}()]|undefined| · /); expect(playerAddressIssues(x.ko)).toEqual([]); }
    }
    expect(Object.keys(FISH_TIP_LINES)).toEqual(['bet', 'survey']);
  });
});

describe('413(2) 새 소식 넷', () => {
  it('놓아준 큰 고기 — 보통 크기를 놓아준 것은 소식이 아니다(부르는 쪽이 거른다)', () => {
    const n = newTownNewsBook();
    put(n, 'flatfish', 75, 10, 60, true);
    expect(n.towns[R].news[0].kind).toBe('released');
    expect(tellNews(n, { regionId: R, npcId: 'baram', today: 11, veiled: false, warm: false })!.ko).toContain('도로 보내 줬다고');
  });
  it('다섯 번 던지고 못 낚으면 꽝 — 한 마리라도 올리면 없던 일이 되고, 며칠에 한 번만', () => {
    const n = newTownNewsBook(), cast = (d: number, k: number): void => { for (let i = 0; i < k; i++) noteCast(n, R, d, ALL); };
    const kinds = (): string[] => n.towns[R].news.map((x) => x.kind);
    cast(10, 4); expect(kinds()).toEqual([]);
    cast(10, 1); expect(kinds()).toEqual(['blank']);
    noteLanded(n, R, 10); expect(kinds()).toEqual([]);
    cast(10, 9); expect(kinds()).toEqual([]);
    cast(11, 5); expect(kinds()).toEqual(['blank']);
    expect(tellNews(n, { regionId: R, npcId: 'okseon', today: 12, veiled: false, warm: false })!.ko).toContain('어제');
    expect(streetNews(n, R, 11)).toBeNull();
    const both = JSON.parse(JSON.stringify(n)) as TownNewsBook;
    put(both, 'flatfish', 75, 11, 60);
    expect(newsToTell(both, R, 'hyeonsu', 12)!.kind).toBe('blank');   // 어제 일이라 큰 고기보다 먼저
    enterTown(n, R, 13); cast(13, 6); expect(kinds()).toEqual([]);
  });
  it('열 잠 만에 돌아오면 아는 사람이 맨 먼저 반긴다', () => {
    const n = newTownNewsBook();
    put(n, 'flatfish', 75, 10, 60);
    enterTown(n, R, 19); expect(n.towns[R].news.map((x) => x.kind)).toEqual(['big']);
    const m = newTownNewsBook();
    put(m, 'flatfish', 75, 10, 60); enterTown(m, R, 20); enterTown(m, R, 20);
    expect(m.towns[R].news.map((x) => x.kind)).toEqual(['longtime', 'big']);
    expect(newsToTell(m, R, 'okseon', 20)!.kind).toBe('longtime');
    expect(newsToTell(m, R, 'okseon', 20, false)!.kind).toBe('big');
    enterTown(m, R, 22); expect(m.towns[R].news.map((x) => x.kind)).toEqual(['big']);
  });
  it('손으로 한 일은 고기 석 장과 자리를 다투지 않는다', () => {
    const n = newTownNewsBook();
    addDeed(n, R, 'handwork', 10, ALL);
    put(n, 'flatfish', 75, 10, 60); put(n, 'chub_mackerel', 34, 10); put(n, 'black_seabream', 55, 10, 40); put(n, 'flounder', 47, 10, 40);
    expect(n.towns[R].news).toHaveLength(4);
    expect(readTownNewsBook(JSON.parse(JSON.stringify(n)) as TownNewsBook)).toEqual(n);
  });
});

describe('413(2) 평소 인사말', () => {
  const people = [...new Set([...STORY_MAIN_NPCS, ...STORY_ARCS.flatMap((x) => x.npcs)].map((x) => x.id))].filter((id) => id !== 'player');
  it('「…」만 하는 인물이 없다', () => {
    for (const id of people) {
      const [ko, en] = NPC_IDLE[id] ?? ['', ''];
      expect(ko.replace(/[…. ]/g, '').length, id).toBeGreaterThan(3);
      expect(en.length, id).toBeGreaterThan(3);
      expect(playerAddressIssues(ko).filter((x) => x.word !== '할아버지'), ko).toEqual([]);
      expect(ko).not.toMatch(/ · /);
    }
    expect(new Set(people.map((id) => NPC_IDLE[id][0])).size).toBe(people.length);
    for (const id of Object.keys(NPC_IDLE)) expect(getStoryNpc(id), id).toBeTruthy();
  });
});
