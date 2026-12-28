/**
 * @file LiveTank.ts
 * @description 412 — 보관 수조(업소용 활어 수조)의 하루. 여과기와 냉각기가 산소와 14℃를 맞춰 주어 하루 단위로만 센다.
 *
 * 분 단위로 산소를 세는 살림통(`LiveWell`)과 달리 여기서는 **잠잔 날**만 흐른다 — `advanceTank(수조, 오늘, 전기)`는
 * 마지막으로 셈한 날과 오늘의 차이만큼만 돌므로 몇 번을 불러도 같다. 게임을 한 달 꺼 두어도 이야기 날짜는 하루만 간다.
 *
 * 첫 밤: 기력이 모자란 고기는 (40 − 기력) × 2%로 죽는다. 넘기면 하루 30씩 돌아온다.
 * 칸막이(414): 빼면 한 통이라 90cm까지 들어가고, 서로 다치는 사이는 함께 못 둔다. 끼우면 다시 양쪽 여섯 마리 · 60cm.
 * 살: 사흘은 그대로, 그 뒤 하루 0.3%씩 많아야 12%(넙치 42일 굶긴 실험에서 12%).
 */

import type { CatchFish } from '../types/CatchFish.js';
import { AQUARIUM_SPECS, type AquariumSpec, type AquariumState, type TankBody, type TankLot, type TankPlace, type TankSide } from '../types/HomeBase.js';
import { TUNING } from '../config/tuning.js';
import { bendCm, liveClash, liveKindOf, liveLandCondition, liveShapeOf } from './LiveWell.js';

/** 보관 수조 규격 id */
export const LIVE_TANK_SPEC_ID = 'aq_live_std';
/** 칸막이 양쪽 */
export const TANK_SIDES: readonly TankSide[] = [0, 1];

const specOf = (T: AquariumState): AquariumSpec => AQUARIUM_SPECS[T.specId] ?? AQUARIUM_SPECS[LIVE_TANK_SPEC_ID]!;
/** 칸막이 한쪽에 들어가는 마릿수(칸막이를 뺐으면 통째) */
export const tankSideCap = (T: AquariumState): number => (T.open ? specOf(T).capacity : Math.floor(specOf(T).capacity / TANK_SIDES.length));
/** 들어가는 가장 긴 몸(cm) */
export const tankMaxCm = (T: AquariumState): number => (T.open ? specOf(T).openMaxCm : undefined) ?? specOf(T).maxCm;
/** 같은 물에 있는가 — 칸막이를 뺐으면 모두 한 물이다 */
const sharesWater = (T: AquariumState, b: TankBody, side: TankSide): boolean => !!T.open || b.side === side;

export function createTank(day: number, place: TankPlace = 'home', specId = LIVE_TANK_SPEC_ID): AquariumState {
  return { specId, place, lastDay: day, bodies: [], nextUid: 1 };
}

// ─────────────────────────────────────────────
// 넣기
// ─────────────────────────────────────────────

export type TankBlock = 'dark' | 'weak' | 'full' | 'long' | 'heavy' | 'clash';

export const tankLoadKg = (T: AquariumState): number => T.bodies.reduce((s, b) => s + tankWeightG(b), 0) / 1000;

const shape = (f: CatchFish): ReturnType<typeof liveShapeOf> => liveShapeOf(f.speciesId, f.lengthCm);
/** 이쪽 물에서 이 고기와 함께 못 사는 것 */
export function tankClashOn(T: AquariumState, side: TankSide, fish: CatchFish, except?: string): TankBody | undefined {
  return T.bodies.find((b) => sharesWater(T, b, side) && !b.dead && b.uid !== except && liveClash(shape(b.fish), shape(fish)));
}

function sideBlock(T: AquariumState, side: TankSide, fish: CatchFish, except?: string): 'full' | 'clash' | null {
  if (T.bodies.filter((b) => sharesWater(T, b, side) && b.uid !== except).length >= tankSideCap(T)) return 'full';
  return tankClashOn(T, side, fish, except) ? 'clash' : null;
}

/** 못 넣는 까닭(칸막이 이쪽에 넣을 수 있으면 null) */
export function tankBlock(T: AquariumState, side: TankSide, o: { fish: CatchFish; vigor: number; powered: boolean }): TankBlock | null {
  const S = specOf(T);
  if (!o.powered) return 'dark';
  if (o.vigor < TUNING.liveTank.minVigor) return 'weak';
  if (bendCm(liveKindOf(o.fish.speciesId), o.fish.lengthCm) > tankMaxCm(T)) return 'long';
  if (T.bodies.length < S.capacity && tankLoadKg(T) + o.fish.weightG / 1000 > S.maxKg) return 'heavy';
  return sideBlock(T, side, o.fish);
}

/** 넣을 쪽을 고른다 — 같은 어종이 있는 쪽 → 왼쪽 → 오른쪽. 어느 쪽도 안 되면 까닭 */
export function pickTankSide(T: AquariumState, o: { fish: CatchFish; vigor: number; powered: boolean }): { side: TankSide } | { why: TankBlock } {
  const same = (s: TankSide): number => T.bodies.filter((b) => b.side === s && b.fish.speciesId === o.fish.speciesId).length;
  const tried = [...TANK_SIDES].sort((a, b) => same(b) - same(a)).map((side) => ({ side, why: tankBlock(T, side, o) }));
  const ok = tried.find((t) => !t.why);
  if (ok) return { side: ok.side };
  return { why: tried.find((t) => t.why === 'clash')?.why ?? tried[0]!.why! };
}

/** 장사 몫인가 내 몫인가 — 넣을 때 잡은 방법으로 정해진다. 낚싯대로 낚은 것 · 선물 · 신고 없이 통발로 잡은 것은 팔 수 없다 */
export function tankLotOf(fish: Pick<CatchFish, 'catchMethod' | 'traded'>, reportedFishery: boolean): TankLot {
  if (fish.catchMethod === 'bought' || fish.catchMethod === 'commercial') return 'trade';
  return fish.catchMethod === 'trap' && reportedFishery && !fish.traded ? 'trade' : 'mine';
}

/** 넣는다. 넣을 수 있는지는 `tankBlock` · `pickTankSide`로 먼저 본다 */
export function addToTank(T: AquariumState, side: TankSide, o: { fish: CatchFish; vigor: number; lot: TankLot }): TankBody {
  const body: TankBody = { uid: `t${T.nextUid++}`, side, fish: o.fish, vigor: Math.min(100, o.vigor), nights: 0, dead: false, lot: o.lot };
  T.bodies.push(body);
  return body;
}

/** 칸막이 건너편으로 옮긴다. 못 옮기면 까닭 */
export function moveTankSide(T: AquariumState, uid: string): 'full' | 'clash' | null {
  const b = T.bodies.find((x) => x.uid === uid);
  if (!b) return null;
  const to: TankSide = b.side ? 0 : 1, why = b.dead ? null : sideBlock(T, to, b.fish, uid);
  if (!why) b.side = to;
  return why;
}

/** 칸막이를 뺄 수 없는 까닭 — 양쪽에 서로 다치는 사이가 있다(뺄 수 있으면 null) */
export function dividerOutBlock(T: AquariumState): 'clash' | null {
  const on = (side: TankSide): TankBody[] => T.bodies.filter((b) => b.side === side && !b.dead);
  return on(0).some((a) => on(1).some((b) => liveClash(shape(a.fish), shape(b.fish)))) ? 'clash' : null;
}
/** 칸막이를 끼울 수 없는 까닭 — 한쪽보다 긴 고기가 있다 */
export function dividerInBlock(T: AquariumState): 'long' | null {
  return T.bodies.some((b) => bendCm(liveKindOf(b.fish.speciesId), b.fish.lengthCm) > specOf(T).maxCm) ? 'long' : null;
}
export function takeDividerOut(T: AquariumState): 'clash' | null {
  const why = dividerOutBlock(T);
  if (!why) T.open = true;
  return why;
}
/**
 * 칸막이를 끼운다 — 고기는 지금 헤엄치는 쪽에 남고, 한쪽이 넘치면 가운데에 가까운 것부터 건너편으로 보낸다.
 * @param atX 고기가 가운데에서 떨어진 거리(왼쪽 −, 오른쪽 +). 모르면 옛 쪽 그대로
 */
export function putDividerIn(T: AquariumState, atX: (uid: string) => number | undefined = () => undefined): 'long' | null {
  const why = dividerInBlock(T);
  if (why) return why;
  delete T.open;
  const at = new Map(T.bodies.map((b) => [b.uid, atX(b.uid) ?? (b.side ? 1 : -1)]));
  const x = (b: TankBody): number => at.get(b.uid)!;
  for (const b of T.bodies) b.side = x(b) < 0 ? 0 : 1;
  for (const side of TANK_SIDES) {
    const over = T.bodies.filter((b) => b.side === side).sort((a, b) => Math.abs(x(a)) - Math.abs(x(b)));
    for (const b of over.slice(0, Math.max(0, over.length - tankSideCap(T)))) b.side = side ? 0 : 1;
  }
  return null;
}

// ─────────────────────────────────────────────
// 꺼내기
// ─────────────────────────────────────────────

/** 살이 빠진 몫 0 ~ 0.12 */
export function tankFleshLoss(nights: number): number {
  const t = TUNING.liveTank;
  return Math.min(t.fleshLossMax, Math.max(0, nights - t.fleshGraceDays) * t.fleshLossPerDay);
}
export const tankWeightG = (b: TankBody): number => Math.round(b.fish.weightG * (1 - tankFleshLoss(b.nights)));

/** 꺼낸다 — 빠진 살을 덜고, 죽은 것도 「신선」이다 */
export function takeFromTank(T: AquariumState, uid: string): { fish: CatchFish; condition: 'live' | 'fresh'; vigor: number } | null {
  const b = T.bodies.find((x) => x.uid === uid);
  if (!b) return null;
  T.bodies = T.bodies.filter((x) => x !== b);
  const condition = liveLandCondition({ dead: b.dead, deadMin: 0, vigor: b.vigor });
  return { fish: { ...b.fish, weightG: tankWeightG(b) }, condition: condition === 'live' ? 'live' : 'fresh', vigor: b.vigor };
}

// ─────────────────────────────────────────────
// 하루
// ─────────────────────────────────────────────

/** 첫 밤에 죽을 확률 0 ~ 0.3 */
export function firstNightRisk(vigor: number): number {
  const t = TUNING.liveTank;
  return Math.max(0, t.safeVigor - vigor) * t.riskPerVigor;
}

/** 밤사이 일어난 일(어종 이름) */
export interface TankNight { died: string[]; revived: string[] }

function passNight(b: TankBody, powered: boolean, rng: () => number, out: TankNight): void {
  const t = TUNING.liveTank, risk = b.nights === 0 ? firstNightRisk(b.vigor) : 0;
  b.vigor = Math.min(100, b.vigor + (powered ? t.recoverPerDay : -t.darkPerDay));
  if (b.vigor <= 0 || (risk > 0 && rng() < risk)) { b.dead = true; b.vigor = 0; out.died.push(b.fish.nameKo); return; }
  b.nights++;
  if (risk > 0 && powered) out.revived.push(b.fish.nameKo);
}

/** 마지막으로 셈한 날부터 오늘까지 흘린다 — 같은 날 다시 부르면 아무 일도 없다 */
export function advanceTank(T: AquariumState, day: number, powered: boolean, rng: () => number = Math.random): TankNight {
  const out: TankNight = { died: [], revived: [] };
  for (; T.lastDay < day; T.lastDay++) for (const b of T.bodies) if (!b.dead) passNight(b, powered, rng, out);
  return out;
}

/** 저장에서 읽기 — 모르는 꼴은 버린다. 수조 기록이 없던 옛 저장은 빈 수조다 */
export function readTank(raw: Partial<AquariumState> | undefined | null, day: number): AquariumState {
  const T = createTank(day, raw?.place, raw?.specId && AQUARIUM_SPECS[raw.specId] ? raw.specId : undefined);
  if (!raw || !Array.isArray(raw.bodies)) return T;
  T.lastDay = Math.min(day, raw.lastDay ?? day);
  if (raw.open) T.open = true;
  T.bodies = raw.bodies.filter((b) => !!b?.uid && typeof b.fish?.speciesId === 'string').map((b) => ({ ...b, fish: { ...b.fish } }));
  T.nextUid = Math.max(raw.nextUid ?? 1, T.bodies.length + 1);
  return T;
}
