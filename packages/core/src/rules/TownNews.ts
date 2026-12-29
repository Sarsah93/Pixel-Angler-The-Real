/**
 * @file TownNews.ts
 * @description 413 — 주민 반응 1단계: 낚은 일이 「소식」 한 장이 되어 항구에 퍼지고, 식고, 저마다 한 번씩 꺼낸다.
 *
 * 날은 잠으로 센다(이야기 날짜). 낚은 날에는 그때 항구에 나와 있던 사람만 알고, 한 잠 뒤에는 그 지역 사람이 다 안다.
 * 다섯 잠이 지나면 식는다. 오래 비운 지역에는 가장 센 한 장이 남아 돌아온 날 다시 이야깃거리가 된다.
 * 셈은 지역에 들어설 때 한 번(`enterTown`) — 같은 날 두 번 불러도 결과가 같다.
 *
 * 413(2) — 소식은 두 갈래다: 고기 소식(처음 · 큰 고기 · 기록 · 놓아줌)과 고기 없는 소식(공동작업 · 꽝 친 날 · 오랜만).
 * 꽝 친 날과 오랜만은 그날의 인사라 두 잠이면 식고, 지나가는 사람은 말하지 않는다.
 */

import { TUNING } from '../config/tuning.js';
import { ORACLE_FISH_DB } from '../simulation/FishSpawningOracle.js';
import { getFishById } from '../db-schema/FishDatabase.js';
import {
  STREET_NEWS_LINES, TOWN_NEWS_VOICES, type DeedNewsKind, type FishNewsKind, type NewsKind, type NewsLine, type StreetNewsKind,
} from '../db-schema/TownNewsLines.js';
import type { StorySpotKind } from '../types/Story.js';
import { sizeWordKo, type CatchMark } from './CatchRank.js';
import { hasBatchim } from './KoreanPhrase.js';

interface NewsBase {
  /** 셀수록 먼저 · 오래 — 꽝 0 · 내 기록 · 공동작업 1 · 처음 2 · 상위 5% 3 · 상위 0.5% 4 · 오랜만 5 */
  power: number;
  /** 있었던 이야기 날짜 */
  day: number;
  /** 오래 비웠다 돌아온 날 — 그날부터 다시 식는다 */
  keptOn?: number;
  /** 그때 항구에 나와 있던 사람 */
  out: string[];
  /** 이미 이 소식을 꺼낸 사람 */
  told: string[];
  /** 지나가는 말로 나온 횟수 */
  street: number;
}
export interface FishNews extends NewsBase {
  kind: FishNewsKind;
  speciesId: string;
  lengthCm: number;
  from?: number;
  spot: StorySpotKind;
  /** 큰 고기이면서 처음 잡은 어종이기도 하다 */
  first?: true;
  /** 이 소식으로 부탁을 한 번 꺼냈다(`TownAsk`) */
  asked?: true;
}
export interface DeedNews extends NewsBase { kind: DeedNewsKind }
export type TownNews = FishNews | DeedNews;

const DEEDS: readonly NewsKind[] = ['handwork', 'blank', 'longtime'] satisfies readonly DeedNewsKind[];
export const isFishNews = (n: TownNews): n is FishNews => !DEEDS.includes(n.kind);

/** 한 지역 — 마지막으로 들어선 날 · 소식 · 오늘 던진 횟수와 낚은 수 · 마지막 꽝 */
interface Town {
  seen: number;
  news: TownNews[];
  tally?: { day: number; casts: number; landed: number };
  blankOn?: number;
}

export interface TownNewsBook {
  towns: Record<string, Town>;
  /** 대사 틀을 쓴 횟수(「사람:종류」) — 다른 틀을 다 쓴 뒤에야 다시 쓴다 */
  used: Record<string, number>;
}

export const newTownNewsBook = (): TownNewsBook => ({ towns: {}, used: {} });

const coolSleeps = (n: TownNews): number => (n.kind === 'blank' || n.kind === 'longtime' ? TUNING.townNews.softCoolSleeps : TUNING.townNews.coolSleeps);
const cooled = (n: TownNews, today: number): boolean => today - (n.keptOn ?? n.day) >= coolSleeps(n);
const lengthOf = (n: TownNews): number => (isFishNews(n) ? n.lengthCm : 0);
export const strongerNews = (a: TownNews, b: TownNews): number => b.power - a.power || b.day - a.day || lengthOf(b) - lengthOf(a);

/** 그 지역에 들어섰다 — 지난 잠만큼 한 번에 식힌다 */
export function enterTown(book: TownNewsBook, regionId: string, today: number): void {
  const town = book.towns[regionId];
  if (!town) { book.towns[regionId] = { seen: today, news: [] }; return; }
  const away = today - town.seen;
  const fresh = town.news.filter((n) => !cooled(n, today));
  const best = town.news.filter((n) => isFishNews(n) && n.keptOn === undefined).sort(strongerNews)[0];
  if (away >= TUNING.townNews.coolSleeps && !fresh.length && best) { best.keptOn = today; fresh.push(best); }
  town.news = fresh;
  town.seen = today;
  if (away >= TUNING.townNews.longAwaySleeps) addDeed(book, regionId, 'longtime', today, []);
}

/** 낚은 고기 → 소식 한 장(여러 가지면 센 쪽 하나). 놓아준 것은 큰 고기만 소식이 된다 */
export function newsOf(m: CatchMark, spot: StorySpotKind, day: number, out: readonly string[], released = false): FishNews {
  const [kind, power] = m.big ? [released ? 'released' : 'big', m.big === 2 ? 4 : 3] as const : m.first ? ['first', 2] as const : ['record', 1] as const;
  return {
    kind, power, speciesId: m.speciesId, lengthCm: m.lengthCm, ...(m.from !== undefined ? { from: m.from } : {}), ...(m.first ? { first: true } : {}),
    spot, day, out: [...out], told: [], street: 0,
  };
}

/** 소식을 올린다 — 같은 어종은 더 큰 것으로 갈아 끼우고, 고기 소식이 넘치면 약한 것부터 지운다 */
export function addNews(book: TownNewsBook, regionId: string, n: FishNews): void {
  enterTown(book, regionId, n.day);
  const town = book.towns[regionId], same = town.news.find((x) => isFishNews(x) && x.speciesId === n.speciesId);
  if (same && n.lengthCm <= lengthOf(same)) return;
  const rest = town.news.filter((x) => x !== same);
  const fish = [...rest.filter(isFishNews), n].sort(strongerNews).slice(0, TUNING.townNews.maxPerRegion);
  town.news = [...fish, ...rest.filter((x) => !isFishNews(x))].sort(strongerNews);
}

const DEED_POWER: Readonly<Record<DeedNewsKind, number>> = { blank: 0, handwork: 1, longtime: 5 };

/** 고기 없는 소식 — 종류마다 한 장, 새 것으로 바꾼다 */
export function addDeed(book: TownNewsBook, regionId: string, kind: DeedNewsKind, day: number, out: readonly string[]): void {
  const town = (book.towns[regionId] ??= { seen: day, news: [] });
  town.news = [...town.news.filter((n) => n.kind !== kind), { kind, power: DEED_POWER[kind], day, out: [...out], told: [], street: 0 }].sort(strongerNews);
}

function tallyOf(town: Town, day: number): { day: number; casts: number; landed: number } {
  if (town.tally?.day !== day) town.tally = { day, casts: 0, landed: 0 };
  return town.tally!;
}

/** 던졌다 — 그날 여러 번 던지고도 한 마리도 못 낚았으면 꽝 친 날이 된다(며칠에 한 번만) */
export function noteCast(book: TownNewsBook, regionId: string, day: number, out: readonly string[]): void {
  const town = (book.towns[regionId] ??= { seen: day, news: [] }), t = tallyOf(town, day);
  t.casts++;
  if (t.landed || t.casts !== TUNING.townNews.blankCasts || day - (town.blankOn ?? -Infinity) < TUNING.townNews.coolSleeps) return;
  town.blankOn = day;
  addDeed(book, regionId, 'blank', day, out);
}

/** 한 마리라도 올렸다(놓아줘야 하는 고기도) — 오늘의 꽝은 없던 일이 된다 */
export function noteLanded(book: TownNewsBook, regionId: string, day: number): void {
  const town = (book.towns[regionId] ??= { seen: day, news: [] });
  tallyOf(town, day).landed++;
  if (town.blankOn !== day) return;
  delete town.blankOn;
  town.news = town.news.filter((n) => n.kind !== 'blank' || n.day !== day);
}

export const freshNews = (book: TownNewsBook, regionId: string, today: number): TownNews[] =>
  (book.towns[regionId]?.news ?? []).filter((n) => !cooled(n, today));

/** 이 사람이 이 소식을 아는가 — 그날은 나와 있던 사람만, 한 잠 뒤에는 모두(돌아온 얼굴은 보면 안다) */
export const knowsNews = (n: TownNews, npcId: string, today: number): boolean => n.kind === 'longtime' || today > n.day || n.out.includes(npcId);

/** 이 사람이 지금 꺼낼 소식 — 아직 말하지 않은 것 중 귀 기울이는 종류 먼저. 금방 식는 그날의 인사(오랜만 · 꽝)가 앞선다. 오랜만이라는 말은 아는 사이에만 */
export function newsToTell(book: TownNewsBook, regionId: string, npcId: string, today: number, acquainted = true): TownNews | null {
  const voice = TOWN_NEWS_VOICES[npcId];
  if (!voice) return null;
  const rank = (n: TownNews): number => (n.kind === 'longtime' ? 3 : n.kind === 'blank' ? 2 : Number(voice.ear.includes(n.kind)));
  return freshNews(book, regionId, today)
    .filter((n) => !n.told.includes(npcId) && knowsNews(n, npcId, today) && (acquainted || n.kind !== 'longtime'))
    .sort((a, b) => rank(b) - rank(a) || strongerNews(a, b))[0] ?? null;
}

const PLACE: Readonly<Record<StorySpotKind, readonly [ko: string, en: string]>> = {
  breakwater: ['방파제', 'the breakwater'], hole: ['방파제', 'the breakwater'], shore: ['갯가', 'the shore'], boat: ['앞바다', 'the open water'],
};

/** 말 속의 어종 이름 — 괄호는 떼고, 영어는 소문자로 */
export function spokenFish(speciesId: string): { ko: string; en: string } {
  const f = getFishById(speciesId);
  return {
    ko: (f?.nameKo ?? '고기').replace(/\(.*\)$/, ''),
    en: (f?.nameEn ?? 'fish').replace(/^(?!Japanese|Korean|Pacific|Owston)./, (c) => c.toLowerCase()).replace(/ [A-Z]/g, (c) => c.toLowerCase()),
  };
}

/** 빈칸을 채운다 — 조사는 `{fish:을/를}` · 영어의 a/an과 첫 글자를 다듬는다 */
export function fillTownLine(line: Pick<NewsLine, 'ko' | 'en'>, ko: Readonly<Record<string, string>>, en: Readonly<Record<string, string>>): { ko: string; en: string } {
  const fill = (s: string, v: Readonly<Record<string, string>>): string => s.replace(/\{(\w+)(?::([^/}]+)\/([^}]+))?\}/g, (_m, k: string, yes?: string, no?: string) =>
    v[k] + (yes !== undefined && no !== undefined ? (hasBatchim(v[k]) ? yes : no) : ''));
  const e = fill(line.en, en).replace(/\b([Aa]) (?=[aeio]|(?:8\d?|11|18)(?:\.\d)? cm)/g, '$1n ');
  return { ko: fill(line.ko, ko), en: e.charAt(0).toUpperCase() + e.slice(1) };
}

export function fillNewsLine(line: NewsLine, n: TownNews, today: number): { ko: string; en: string } {
  const ago = today - n.day, w = ago <= 0 ? 0 : ago === 1 ? 1 : ago < TUNING.townNews.coolSleeps ? 2 : 3;
  const when = { ko: ['오늘', '어제', '며칠 전에', '지난번에'][w], en: ['today', 'yesterday', 'the other day', 'a while back'][w] };
  if (!isFishNews(n)) return fillTownLine(line, { when: when.ko }, { when: when.en });
  const fish = spokenFish(n.speciesId);
  // 반올림해서 같아지는 기록(72.1 → 72.4)은 소수 한 자리로 말한다
  const fine = line.ko.includes('{from}') && n.from !== undefined && Math.round(n.from) === Math.round(n.lengthCm);
  const cm = (v: number): string => (fine ? v.toFixed(1) : String(Math.round(v)));
  const num = cm(n.lengthCm), from = n.from !== undefined ? cm(n.from) : '';
  return fillTownLine(line,
    { fish: fish.ko, size: sizeWordKo(n.speciesId, n.lengthCm), cm: `${num}cm`, from: `${from}cm`, place: PLACE[n.spot][0], when: when.ko },
    { fish: fish.en, size: `${num} cm`, cm: `${num} cm`, from: `${from} cm`, place: PLACE[n.spot][1], when: when.en });
}

/** 다음 틀 — 이 고기에 쓸 수 있는 줄을 차례로 돈다 */
function nextLine(book: TownNewsBook, key: string, lines: readonly NewsLine[], n: TownNews): NewsLine {
  const toxic = isFishNews(n) && n.speciesId.endsWith('puffer');
  const ok = lines.filter((x) => (!isFishNews(n) || n.lengthCm >= (x.minCm ?? 0)) && !(x.food && toxic)), k = book.used[key] ?? 0;
  book.used[key] = k + 1;
  return ok[k % ok.length];
}

/** 인사말의 첫마디 — 꺼냈다고 적는다. 할 말이 없으면 null */
export function tellNews(book: TownNewsBook, o: { regionId: string; npcId: string; today: number; veiled: boolean; warm: boolean; acquainted?: boolean }): { ko: string; en: string } | null {
  const n = newsToTell(book, o.regionId, o.npcId, o.today, o.acquainted);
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
  const n = freshNews(book, regionId, today).filter((x) => x.kind in STREET_NEWS_LINES).sort((a, b) => a.street - b.street || strongerNews(a, b))[0];
  if (!n) return null;
  n.street++;
  return fillNewsLine(nextLine(book, `street:${n.kind}`, STREET_NEWS_LINES[n.kind as StreetNewsKind], n), n, today);
}

/** 저장에서 되살린다 — 없는 것 · 깨진 것은 빈 장부(옛 저장) · 사라진 어종은 버린다 */
export function readTownNewsBook(s: Partial<TownNewsBook> | null | undefined): TownNewsBook {
  const book = newTownNewsBook();
  for (const [id, t] of Object.entries(s?.towns ?? {})) {
    book.towns[id] = {
      seen: t.seen ?? 0,
      ...(t.tally ? { tally: { ...t.tally } } : {}), ...(t.blankOn !== undefined ? { blankOn: t.blankOn } : {}),
      news: (t.news ?? []).filter((n) => !isFishNews(n) || ORACLE_FISH_DB.some((f) => f.speciesId === n.speciesId))
        .map((n) => ({ ...n, out: [...(n.out ?? [])], told: [...(n.told ?? [])], street: n.street ?? 0 })),
    };
  }
  book.used = { ...(s?.used ?? {}) };
  return book;
}
