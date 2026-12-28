/**
 * @file TownNews.ts
 * @description 413 — 주민 반응 1단계: 낚은 일이 「소식」 한 장이 되어 항구에 퍼지고, 식고, 저마다 한 번씩 꺼낸다.
 *
 * 날은 잠으로 센다(이야기 날짜). 낚은 날에는 그때 항구에 나와 있던 사람만 알고, 한 잠 뒤에는 그 지역 사람이 다 안다.
 * 다섯 잠이 지나면 식는다. 오래 비운 지역에는 가장 센 한 장이 남아 돌아온 날 다시 이야깃거리가 된다.
 * 셈은 지역에 들어설 때 한 번(`enterTown`) — 같은 날 두 번 불러도 결과가 같다.
 */

import { TUNING } from '../config/tuning.js';
import { ORACLE_FISH_DB } from '../simulation/FishSpawningOracle.js';
import { getFishById } from '../db-schema/FishDatabase.js';
import { STREET_NEWS_LINES, TOWN_NEWS_VOICES, type NewsKind, type NewsLine } from '../db-schema/TownNewsLines.js';
import type { StorySpotKind } from '../types/Story.js';
import { sizeWordKo, type CatchMark } from './CatchRank.js';
import { hasBatchim } from './KoreanPhrase.js';

export interface TownNews {
  kind: NewsKind;
  /** 셀수록 먼저 · 오래 — 내 기록 1 · 처음 2 · 상위 5% 3 · 상위 0.5% 4 */
  power: number;
  speciesId: string;
  lengthCm: number;
  from?: number;
  spot: StorySpotKind;
  /** 낚은 이야기 날짜 */
  day: number;
  /** 오래 비웠다 돌아온 날 — 그날부터 다시 식는다 */
  keptOn?: number;
  /** 낚은 그때 항구에 나와 있던 사람 */
  out: string[];
  /** 이미 이 소식을 꺼낸 사람 */
  told: string[];
  /** 지나가는 말로 나온 횟수 */
  street: number;
}

export interface TownNewsBook {
  /** 지역 → 마지막으로 들어선 날 · 소식 */
  towns: Record<string, { seen: number; news: TownNews[] }>;
  /** 대사 틀을 쓴 횟수(「사람:종류」) — 다른 틀을 다 쓴 뒤에야 다시 쓴다 */
  used: Record<string, number>;
}

export const newTownNewsBook = (): TownNewsBook => ({ towns: {}, used: {} });

const cooled = (n: TownNews, today: number): boolean => today - (n.keptOn ?? n.day) >= TUNING.townNews.coolSleeps;
const stronger = (a: TownNews, b: TownNews): number => b.power - a.power || b.day - a.day || b.lengthCm - a.lengthCm;

/** 그 지역에 들어섰다 — 지난 잠만큼 한 번에 식힌다 */
export function enterTown(book: TownNewsBook, regionId: string, today: number): void {
  const town = book.towns[regionId];
  if (!town) { book.towns[regionId] = { seen: today, news: [] }; return; }
  const away = today - town.seen >= TUNING.townNews.coolSleeps;
  const fresh = town.news.filter((n) => !cooled(n, today));
  const best = town.news.filter((n) => n.keptOn === undefined).sort(stronger)[0];
  if (away && !fresh.length && best) { best.keptOn = today; fresh.push(best); }
  town.news = fresh;
  town.seen = today;
}

/** 낚은 고기 → 소식 한 장(여러 가지면 센 쪽 하나) */
export function newsOf(m: CatchMark, spot: StorySpotKind, day: number, out: readonly string[]): TownNews {
  const [kind, power] = m.big ? ['big', m.big === 2 ? 4 : 3] as const : m.first ? ['first', 2] as const : ['record', 1] as const;
  return { kind, power, speciesId: m.speciesId, lengthCm: m.lengthCm, ...(m.from !== undefined ? { from: m.from } : {}), spot, day, out: [...out], told: [], street: 0 };
}

/** 소식을 올린다 — 같은 어종은 더 큰 것으로 갈아 끼우고, 넘치면 약한 것부터 지운다 */
export function addNews(book: TownNewsBook, regionId: string, n: TownNews): void {
  enterTown(book, regionId, n.day);
  const town = book.towns[regionId], i = town.news.findIndex((x) => x.speciesId === n.speciesId);
  if (i >= 0) { if (n.lengthCm <= town.news[i].lengthCm) return; town.news.splice(i, 1); }
  town.news = [...town.news, n].sort(stronger).slice(0, TUNING.townNews.maxPerRegion);
}

const freshNews = (book: TownNewsBook, regionId: string, today: number): TownNews[] =>
  (book.towns[regionId]?.news ?? []).filter((n) => !cooled(n, today));

/** 이 사람이 지금 꺼낼 소식 — 아직 말하지 않은 것 중 귀 기울이는 종류 먼저 */
export function newsToTell(book: TownNewsBook, regionId: string, npcId: string, today: number): TownNews | null {
  const voice = TOWN_NEWS_VOICES[npcId];
  if (!voice) return null;
  return freshNews(book, regionId, today)
    .filter((n) => !n.told.includes(npcId) && (today > n.day || n.out.includes(npcId)))
    .sort((a, b) => Number(b.kind === voice.ear) - Number(a.kind === voice.ear) || stronger(a, b))[0] ?? null;
}

const PLACE: Readonly<Record<StorySpotKind, readonly [ko: string, en: string]>> = {
  breakwater: ['방파제', 'the breakwater'], hole: ['방파제', 'the breakwater'], shore: ['갯가', 'the shore'], boat: ['앞바다', 'the open water'],
};

/** 빈칸을 채운다 — 조사는 `{fish:을/를}` */
export function fillNewsLine(line: NewsLine, n: TownNews, today: number): { ko: string; en: string } {
  const fish = getFishById(n.speciesId);
  const ago = today - n.day, w = ago <= 0 ? 0 : ago === 1 ? 1 : ago < TUNING.townNews.coolSleeps ? 2 : 3;
  // 반올림해서 같아지는 기록(72.1 → 72.4)은 소수 한 자리로 말한다
  const fine = line.ko.includes('{from}') && n.from !== undefined && Math.round(n.from) === Math.round(n.lengthCm);
  const cm = (v: number): string => (fine ? v.toFixed(1) : String(Math.round(v)));
  const num = cm(n.lengthCm);
  const ko: Record<string, string> = {
    fish: (fish?.nameKo ?? '고기').replace(/\(.*\)$/, ''), size: sizeWordKo(n.speciesId, n.lengthCm),
    cm: `${num}cm`, from: n.from !== undefined ? `${cm(n.from)}cm` : '', place: PLACE[n.spot][0], when: ['오늘', '어제', '며칠 전에', '지난번에'][w],
  };
  const en: Record<string, string> = {
    fish: (fish?.nameEn ?? 'fish').replace(/^(?!Japanese|Korean|Pacific|Owston)./, (c) => c.toLowerCase()).replace(/ [A-Z]/g, (c) => c.toLowerCase()),
    size: `${num} cm`, cm: `${num} cm`, from: n.from !== undefined ? `${cm(n.from)} cm` : '', place: PLACE[n.spot][1], when: ['today', 'yesterday', 'the other day', 'a while back'][w],
  };
  const fill = (s: string, v: Record<string, string>): string => s.replace(/\{(\w+)(?::([^/}]+)\/([^}]+))?\}/g, (_m, k: string, yes?: string, no?: string) =>
    v[k] + (yes !== undefined && no !== undefined ? (hasBatchim(v[k]) ? yes : no) : ''));
  const e = fill(line.en, en).replace(/\b([Aa]) (?=[aeio]|(?:8\d?|11|18)(?:\.\d)? cm)/g, '$1n ');
  return { ko: fill(line.ko, ko), en: e.charAt(0).toUpperCase() + e.slice(1) };
}

/** 다음 틀 — 이 고기에 쓸 수 있는 줄을 차례로 돈다 */
function nextLine(book: TownNewsBook, key: string, lines: readonly NewsLine[], n: TownNews): NewsLine {
  const toxic = n.speciesId.endsWith('puffer');
  const ok = lines.filter((x) => n.lengthCm >= (x.minCm ?? 0) && !(x.food && toxic)), k = book.used[key] ?? 0;
  book.used[key] = k + 1;
  return ok[k % ok.length];
}

/** 인사말의 첫마디 — 꺼냈다고 적는다. 할 말이 없으면 null */
export function tellNews(book: TownNewsBook, o: { regionId: string; npcId: string; today: number; veiled: boolean; warm: boolean }): { ko: string; en: string } | null {
  const n = newsToTell(book, o.regionId, o.npcId, o.today);
  if (!n) return null;
  const v = TOWN_NEWS_VOICES[o.npcId], set = o.veiled ? v.veiled ?? v.lines : v.lines;
  const says = fillNewsLine(nextLine(book, `${o.npcId}:${n.kind}`, set[n.kind], n), n, o.today);
  n.told.push(o.npcId);
  if (!o.warm) return says;
  // 덧붙임은 한 구절뿐이라 한 번 걸러 붙인다
  const k = book.used[`${o.npcId}:warm`] ?? 0;
  book.used[`${o.npcId}:warm`] = k + 1;
  return k % 2 ? says : { ko: `${says.ko} ${v.warm.ko}`, en: `${says.en} ${v.warm.en}` };
}

/** 지나가는 사람의 한마디 — 덜 나온 소식부터 */
export function streetNews(book: TownNewsBook, regionId: string, today: number): { ko: string; en: string } | null {
  const n = freshNews(book, regionId, today).sort((a, b) => a.street - b.street || stronger(a, b))[0];
  if (!n) return null;
  n.street++;
  return fillNewsLine(nextLine(book, `street:${n.kind}`, STREET_NEWS_LINES[n.kind], n), n, today);
}

/** 저장에서 되살린다 — 없는 것 · 깨진 것은 빈 장부(옛 저장) · 사라진 어종은 버린다 */
export function readTownNewsBook(s: Partial<TownNewsBook> | null | undefined): TownNewsBook {
  const book = newTownNewsBook();
  for (const [id, t] of Object.entries(s?.towns ?? {})) {
    book.towns[id] = {
      seen: t.seen ?? 0,
      news: (t.news ?? []).filter((n) => ORACLE_FISH_DB.some((f) => f.speciesId === n.speciesId))
        .map((n) => ({ ...n, out: [...(n.out ?? [])], told: [...(n.told ?? [])], street: n.street ?? 0 })),
    };
  }
  book.used = { ...(s?.used ?? {}) };
  return book;
}
