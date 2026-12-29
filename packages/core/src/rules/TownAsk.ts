/**
 * @file TownAsk.ts
 * @description 413(2) — 주민 반응 2단계: 소식을 들은 사람이 부탁을 꺼낸다(도현수의 내기 · 오세찬의 재고 놓아주기).
 *
 * 한 지역에 하나만 열리고 끝난 뒤 세 잠은 쉰다. 날은 이야기 날짜(잠)로 센다. 져도 잃는 것은 없다.
 * 내기는 스스로 어려워진다 — 상위 20% 크기에서 시작해 이기면 10% · 5%, 지면 한 단계 쉬워진다.
 * 결과는 이 사람과의 다음 내기에만 남는다. 다른 인물의 능력이나 서열은 건드리지 않는다.
 */

import { TUNING } from '../config/tuning.js';
import { getFishById } from '../db-schema/FishDatabase.js';
import { tidePhasePrefGroupOf, TIDE_PREF_PHASE_ORDER } from '../db-schema/TidePhasePreference.js';
import { FISH_TIP_LINES, TOWN_ASKERS, type BetAsker, type FishTipKind, type SurveyAsker, type TownAskKind, type TownLine } from '../db-schema/TownAskLines.js';
import { isClosedSeasonExempt, ORACLE_FISH_DB, type BaitKey, type HabitatTerrain, type SwimLayer } from '../simulation/FishSpawningOracle.js';
import { TIDE_FLOW_LABEL_EN, TIDE_FLOW_LABEL_KO } from '../simulation/TideFlowPhase.js';
import { catchRankRow } from './CatchRank.js';
import { fillTownLine, freshNews, isFishNews, knowsNews, spokenFish, strongerNews, type FishNews, type TownNewsBook } from './TownNews.js';

export interface TownAsk {
  kind: TownAskKind;
  npcId: string;
  regionId: string;
  speciesId: string;
  /** 맡은 이야기 날짜 */
  day: number;
  /** 내기 = 넘어야 하는 크기(cm) · 조사 = 마릿수 */
  goal: number;
  /** 내기 = 지금까지 가장 큰 것(cm) · 조사 = 재고 놓아준 마릿수 */
  got: number;
}

export interface TownAskBook {
  /** 지역마다 맡은 부탁 하나 */
  open: Record<string, TownAsk>;
  /** 지역마다 마지막 부탁이 끝난 이야기 날짜 */
  endedOn: Record<string, number>;
  /** 다음 내기의 어려움(0 = 상위 20% · 1 = 10% · 2 = 5%) */
  level: number;
  /** 지난 내기에서 내가 이겼는가 */
  lastWon?: boolean;
  /** 어종마다 도현수가 알려 준 것 */
  tips: Record<string, FishTipKind[]>;
  /** 고맙다는 말을 번갈아 쓴다 */
  ended: number;
}

export const newTownAskBook = (): TownAskBook => ({ open: {}, endedOn: {}, level: 0, tips: {}, ended: 0 });

const BET_LEVELS = 3;
const limitOf = (kind: TownAskKind): number => (kind === 'bet' ? TUNING.townNews.betSleeps : TUNING.townNews.surveySleeps);
export const askSleepsLeft = (a: TownAsk, today: number): number => limitOf(a.kind) - (today - a.day);

export type TownAskState = 'open' | 'done' | 'over';
/** 다 채웠으면 기한이 지나도 다 한 것이다(말하러 가는 날은 재지 않는다) */
export const askState = (a: TownAsk, today: number): TownAskState => (a.got >= a.goal ? 'done' : askSleepsLeft(a, today) <= 0 ? 'over' : 'open');

/** 며칠 안에 잡아 올 수 있는 어종인가 — 너무 드문 것 · 지금 금어기인 것에는 부탁하지 않는다 */
function fairSpecies(kind: TownAskKind, speciesId: string, regionId: string, month: number): boolean {
  const spec = ORACLE_FISH_DB.find((f) => f.speciesId === speciesId), rarity = getFishById(speciesId)?.rarity;
  if (!spec || !rarity || rarity === 'epic' || rarity === 'legendary' || (kind === 'survey' && rarity === 'rare')) return false;
  return !spec.closedMonths?.includes(month) || isClosedSeasonExempt(spec, regionId);
}

/** 이 사람이 지금 꺼낼 부탁(없으면 null) — 아는 소식 하나에 한 번 */
export function offerAsk(news: TownNewsBook, asks: TownAskBook, o: { regionId: string; npcId: string; today: number; month: number }): { ask: TownAsk; news: FishNews } | null {
  const asker = TOWN_ASKERS[o.npcId];
  if (!asker || asks.open[o.regionId] || o.today - (asks.endedOn[o.regionId] ?? -Infinity) < TUNING.townNews.askRestSleeps) return null;
  const heard = freshNews(news, o.regionId, o.today).filter(isFishNews).sort(strongerNews).find((n) =>
    !n.asked && knowsNews(n, o.npcId, o.today) && (asker.ears.includes(n.kind) || (!!n.first && asker.ears.includes('first')))
    && fairSpecies(asker.kind, n.speciesId, o.regionId, o.month) && !!catchRankRow(n.speciesId, o.regionId));
  if (!heard) return null;
  const goal = asker.kind === 'survey' ? TUNING.townNews.surveyCount : Math.ceil(catchRankRow(heard.speciesId, o.regionId)![1 + asks.level]);
  return { ask: { kind: asker.kind, npcId: o.npcId, regionId: o.regionId, speciesId: heard.speciesId, day: o.today, goal, got: 0 }, news: heard };
}

/** 하겠다고 했다 / 다음에 하겠다고 했다 — 어느 쪽이든 이 소식으로는 다시 꺼내지 않는다 */
export function answerAsk(asks: TownAskBook, offer: { ask: TownAsk; news: FishNews }, yes: boolean): void {
  offer.news.asked = true;
  if (yes) asks.open[offer.ask.regionId] = { ...offer.ask };
}

/** 정당하게 낚은 고기 한 마리 — 그 지역에서 맡은 부탁에 보탬이 되면 그 부탁을 돌려준다 */
export function noteAskCatch(asks: TownAskBook, c: { regionId: string; speciesId: string; lengthCm: number; freed: boolean }, today: number): TownAsk | null {
  const a = asks.open[c.regionId];
  if (!a || a.speciesId !== c.speciesId || askState(a, today) !== 'open') return null;
  if (a.kind === 'survey') { if (!c.freed) return null; a.got++; return a; }
  if (c.lengthCm <= a.got) return null;
  a.got = c.lengthCm;
  return a;
}

/** 이야기를 마쳤다(다 했거나 · 기한이 지났거나 · 그만두었거나) */
export function closeAsk(asks: TownAskBook, regionId: string, today: number): { ask: TownAsk; won: boolean } | null {
  const ask = asks.open[regionId];
  if (!ask) return null;
  const won = askState(ask, today) === 'done';
  delete asks.open[regionId];
  asks.endedOn[regionId] = today;
  asks.ended++;
  if (ask.kind === 'bet') {
    asks.level = Math.min(BET_LEVELS - 1, Math.max(0, asks.level + (won ? 1 : -1)));
    asks.lastWon = won;
  }
  return { ask, won };
}

// ── 말 ─────────────────────────────────────────────

const DAYS_KO = ['', '오늘', '이틀', '사흘', '나흘', '닷새'], DAYS_EN = ['', 'the day', 'two days', 'three days', 'four days', 'five days'];
const COUNT_KO = ['', '한 마리', '두 마리', '세 마리'], COUNT_EN = ['none', 'one', 'two', 'three'];

/** 부탁 속 숫자를 채운다 */
export function fillAskLine(line: TownLine, a: TownAsk, today: number): TownLine {
  const fish = spokenFish(a.speciesId), left = Math.max(1, askSleepsLeft(a, today));
  const cm = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  return fillTownLine(line,
    { fish: fish.ko, goal: `${cm(a.goal)}cm`, best: `${cm(a.got)}cm`, left: DAYS_KO[left] ?? `${left}일`, n: COUNT_KO[a.got] ?? `${a.got}마리` },
    { fish: fish.en, goal: `${cm(a.goal)} cm`, best: `${cm(a.got)} cm`, left: DAYS_EN[left] ?? `${left} days`, n: COUNT_EN[a.got] ?? String(a.got) });
}

/** 말을 꺼낸다 — 도현수는 지난 내기를 기억한다 */
export function askOfferLines(asks: TownAskBook, a: TownAsk): TownLine[] {
  const asker = TOWN_ASKERS[a.npcId];
  const lines = asker.kind === 'survey' ? asker.offer
    : [asks.lastWon === undefined ? asker.offer.fresh : asks.lastWon ? asker.offer.afterLoss : asker.offer.afterWin, asker.stake];
  return lines.map((x) => fillAskLine(x, a, a.day));
}

/** 맡은 부탁이 뭐였는지 다시 묻는다 */
export function askRemindLines(a: TownAsk, today: number): TownLine[] {
  const asker: BetAsker | SurveyAsker = TOWN_ASKERS[a.npcId];
  const lines = asker.kind === 'survey' ? [a.got ? asker.remind : asker.remindNone] : a.got ? [asker.remind, asker.short] : [asker.remind];
  return lines.map((x) => fillAskLine(x, a, today));
}

/** 끝났을 때 — 이겼으면 고맙다(졌다)는 말, 아니면 다음에 */
export function askEndLine(asks: TownAskBook, end: { ask: TownAsk; won: boolean }, today: number): TownLine {
  const asker = TOWN_ASKERS[end.ask.npcId];
  const line = end.won ? asker.thanks[asks.ended % asker.thanks.length] : asker.kind === 'bet' && end.ask.got > 0 ? asker.overClose : asker.over;
  return fillAskLine(line, end.ask, today);
}

const GROUND: Readonly<Record<HabitatTerrain, TownLine>> = {
  reef: { ko: '바위 바닥', en: 'over rocky bottom' }, structure: { ko: '방파제 돌 틈', en: 'around the breakwater blocks' }, sand: { ko: '모래 바닥', en: 'over sand' },
  mud: { ko: '펄 바닥', en: 'over mud' }, mixed: { ko: '바위랑 모래가 섞인 바닥', en: 'where rock meets sand' }, open: { ko: '탁 트인 바다', en: 'out in open water' },
};
const LAYER: Readonly<Record<SwimLayer, TownLine>> = {
  bottom: { ko: '바닥까지 내려', en: 'dropping your bait to the bottom' }, mid: { ko: '물 중간쯤에 띄워', en: 'keeping your bait halfway down' }, surface: { ko: '물 위쪽에 띄워', en: 'keeping your bait near the surface' },
};
const BAIT: Readonly<Record<BaitKey, TownLine>> = {
  krill: { ko: '크릴', en: 'Krill' }, worm_blue: { ko: '청갯지렁이', en: 'Blue lugworm' }, worm_king: { ko: '참갯지렁이', en: 'King ragworm' }, crab: { ko: '게', en: 'Crab' },
  shellfish: { ko: '조개살', en: 'Shellfish meat' }, urchin: { ko: '성게', en: 'Sea urchin' }, corn: { ko: '옥수수', en: 'Corn' }, bread: { ko: '떡밥', en: 'Bread paste' },
  fishcut: { ko: '생선 살', en: 'Cut fish' }, livefish: { ko: '산 미끼', en: 'Live bait' }, slater: { ko: '갯강구', en: 'Sea slater' }, earthworm: { ko: '땅지렁이', en: 'Earthworm' }, lure: { ko: '루어', en: 'A lure' },
};
const top = <K extends string>(t: Partial<Record<K, number>>): K => (Object.entries(t) as [K, number][]).reduce((a, b) => (b[1] > a[1] ? b : a))[0];

/**
 * 끝나고 알려 주는 것 하나 — 물때 → 바닥과 물층 → 미끼 차례로, 이미 아는 것은 건너뛴다.
 * @param knowsTide 물때 기록이 이미 있다 @returns `kind`가 `tide`면 도감 물때 줄도 함께 연다
 */
export function nextFishTip(asks: TownAskBook, a: TownAsk, knowsTide: boolean): { kind: FishTipKind | null; line: TownLine } {
  const { tips, none } = FISH_TIP_LINES[a.kind], known = (asks.tips[a.speciesId] ??= []);
  const spec = ORACLE_FISH_DB.find((f) => f.speciesId === a.speciesId)!, tide = tidePhasePrefGroupOf(a.speciesId);
  // 조사 부탁의 물때는 이미 알아도 그대로 들려준다 — 이 사람이 줄 수 있는 것이 그것뿐이다
  const kind = (['tide', 'ground', 'bait'] as const).find((k) => tips[k] && (k !== 'tide' || !!tide) && (a.kind === 'survey' || (!known.includes(k) && !(k === 'tide' && knowsTide)))) ?? null;
  if (kind && a.kind === 'bet') known.push(kind);
  const fish = spokenFish(a.speciesId);
  const phase = tide ? TIDE_PREF_PHASE_ORDER.reduce((p, q) => ((tide.bite[q] ?? 1) > (tide.bite[p] ?? 1) ? q : p)) : 'slack_low';
  const ground = GROUND[spec.habitat[0]], layer = LAYER[spec.preferredLayers[0]], b = top(spec.baitPreference);
  const bait = b === 'lure' && spec.bodyForm === 'cephalopod' ? { ko: '에기', en: 'An egi' } : BAIT[b];
  return {
    kind,
    line: fillTownLine(kind ? tips[kind]! : none,
      { fish: fish.ko, phase: TIDE_FLOW_LABEL_KO[phase], ground: ground.ko, layer: layer.ko, bait: bait.ko },
      { fish: fish.en, phase: TIDE_FLOW_LABEL_EN[phase].toLowerCase(), ground: ground.en, layer: layer.en, bait: bait.en }),
  };
}

/** 저장에서 되살린다 — 옛 저장은 빈 수첩 · 사라진 어종이나 사람의 부탁은 버린다 */
export function readTownAskBook(s: Partial<TownAskBook> | null | undefined): TownAskBook {
  const b = newTownAskBook();
  for (const [id, a] of Object.entries(s?.open ?? {})) if (TOWN_ASKERS[a.npcId]?.kind === a.kind && ORACLE_FISH_DB.some((f) => f.speciesId === a.speciesId)) b.open[id] = { ...a };
  b.endedOn = { ...(s?.endedOn ?? {}) };
  b.level = Math.min(BET_LEVELS - 1, Math.max(0, s?.level ?? 0));
  if (s?.lastWon !== undefined) b.lastWon = s.lastWon;
  for (const [id, t] of Object.entries(s?.tips ?? {})) b.tips[id] = [...t];
  b.ended = s?.ended ?? 0;
  return b;
}
