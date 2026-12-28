/**
 * @file LiveTank.test.ts
 * @description 412 — 고기 꼬리표 왕복 · 보관 수조의 하루(같은 날 두 번 · 한 달 꺼 둔 저장 · 전기료 밀림과 회복 · 옛 저장) · 넣기 판정 · 몫
 */
import { describe, expect, it } from 'vitest';
import { catchFishOf, catchTagsOf, type CatchFish } from '../types/CatchFish.js';
import type { AquariumState } from '../types/HomeBase.js';
import { TUNING } from '../config/tuning.js';
import { listUpkeep, upkeepPenalty, POWER_UPKEEP_KEY } from '../rules/Upkeep.js';
import { offlineCountsAsSleep } from './SleepRules.js';
import { buildLedgerCards, newLedgerPage } from './DayLedger.js';
import { addLiveBody, createLiveWell } from './LiveWell.js';
import {
  addToTank, advanceTank, createTank, firstNightRisk, moveTankSide, pickTankSide, putDividerIn, readTank, takeDividerOut, takeFromTank, tankBlock, tankFleshLoss, tankLotOf,
} from './LiveTank.js';

const fish = (speciesId: string, lengthCm = 35, weightG = 700, more: Partial<CatchFish> = {}): CatchFish =>
  ({ speciesId, nameKo: speciesId, lengthCm, weightG, sex: 'F', ...more });
const FULL: Required<CatchFish> = {
  speciesId: 'black_rockfish', nameKo: '조피볼락', lengthCm: 31, weightG: 520, sex: 'M', iconTexture: 'fish_black_rockfish', forage: true,
  catchMethod: 'rod', originRegion: 'gangwon_sokcho', gaffMark: 'body', pers: 'stubborn', hookPos: 'throat', scuff: 38, toxin: true, traded: true,
};
const never = (): number => 1, always = (): number => 0;
const put = (T: AquariumState, f: CatchFish, vigor = 80): void => {
  const p = pickTankSide(T, { fish: f, vigor, powered: true });
  if ('why' in p) throw new Error(p.why);
  addToTank(T, p.side, { fish: f, vigor, lot: 'mine' });
};

describe('꼬리표 왕복', () => {
  it('통이 덧붙인 것은 두고 고기 정보는 하나도 잃지 않는다', () => {
    const inCooler = { ...FULL, condition: 'live', stateElapsedMs: 1234 };
    expect(catchFishOf(inCooler)).toEqual(FULL);
    const inTank = { ...catchFishOf(inCooler), addedMs: 99 };
    expect(catchFishOf(inTank)).toEqual(FULL);
  });

  it('가방 아이템처럼 다른 꼴에서도 꼬리표만 그대로 뽑는다 · 없는 것은 싣지 않는다', () => {
    const { speciesId: _s, nameKo: _n, lengthCm: _l, weightG: _w, sex: _x, iconTexture: _i, forage: _f, ...tags } = FULL;
    expect(catchTagsOf({ ...tags, basePrice: 5 } as never)).toEqual(tags);
    expect(catchTagsOf({ catchMethod: 'rod', toxin: false })).toEqual({ catchMethod: 'rod' });
    expect(catchTagsOf({ scuff: 0 })).toEqual({ scuff: 0 });
  });

  it('보관 수조에 넣었다 바로 꺼내도 같다', () => {
    const T = createTank(0);
    addToTank(T, 0, { fish: FULL, vigor: 80, lot: 'mine' });
    expect(takeFromTank(T, 't1')).toEqual({ fish: FULL, condition: 'live', vigor: 80 });
    expect(T.bodies).toHaveLength(0);
  });
});

describe('수조의 하루', () => {
  it('같은 날 두 번 불러도 한 번만 흐른다', () => {
    const T = createTank(10); put(T, fish('flatfish'), 50);
    advanceTank(T, 11, true, never);
    const once = JSON.stringify(T);
    expect(advanceTank(T, 11, true, always)).toEqual({ died: [], revived: [] });
    expect(JSON.stringify(T)).toBe(once);
    expect(T.bodies[0]).toMatchObject({ vigor: 80, nights: 1 });
  });

  it('한 달 꺼 둔 저장도 이야기 날짜는 하루만 가므로 하룻밤만 흐른다', () => {
    const T = createTank(40); put(T, fish('flatfish'), 60);
    const saved = JSON.parse(JSON.stringify(T)) as AquariumState;
    const month = 30 * 24 * 3_600_000;
    const slept = offlineCountsAsSleep(month, { fatigue: 80, maxFatigue: 100, awakeMs: 3 * 3_600_000 }) ? 1 : 0;
    const R = readTank(saved, 40);
    advanceTank(R, 40 + slept, true, never);
    expect(R.bodies[0]!.nights).toBe(1);
    expect(R.bodies[0]!.dead).toBe(false);
  });

  it('첫 밤 위험은 기력 40 아래에서만 · 넘기면 하루 30씩 돌아온다', () => {
    expect(firstNightRisk(25)).toBeCloseTo(0.3);
    expect(firstNightRisk(40)).toBe(0);
    const T = createTank(0); put(T, fish('flatfish'), 25); put(T, fish('flatfish'), 40);
    expect(advanceTank(T, 1, true, () => 0.29)).toEqual({ died: ['flatfish'], revived: [] });
    expect(T.bodies.map((b) => b.vigor)).toEqual([0, 70]);
    const U = createTank(0); put(U, fish('flatfish'), 25);
    expect(advanceTank(U, 1, true, () => 0.31).revived).toEqual(['flatfish']);
    advanceTank(U, 2, true, always);
    expect(U.bodies[0]).toMatchObject({ vigor: 85, dead: false });
  });

  it('살은 사흘은 그대로 · 그 뒤 하루 0.3% · 많아야 12%', () => {
    expect(tankFleshLoss(3)).toBe(0);
    expect(tankFleshLoss(10)).toBeCloseTo(0.021);
    expect(tankFleshLoss(400)).toBeCloseTo(0.12);
    const T = createTank(0); put(T, fish('flatfish', 40, 1000));
    advanceTank(T, 10, true, never);
    expect(takeFromTank(T, 't1')).toMatchObject({ condition: 'live', fish: { weightG: 979, lengthCm: 40 } });
  });

  it('죽어도 사라지지 않고 「신선」으로 나온다', () => {
    const T = createTank(0); put(T, fish('flatfish'), 25);
    advanceTank(T, 5, true, always);
    expect(T.bodies).toHaveLength(1);
    expect(takeFromTank(T, 't1')!.condition).toBe('fresh');
  });
});

describe('전기료', () => {
  const base = { heldLicenses: [], licenseDef: () => undefined, hydroRacks: 1, liveTanks: 2, ledger: { [POWER_UPKEEP_KEY]: 0 } };

  it('재배기와 수조를 한 고지서로 묶는다', () => {
    const items = listUpkeep({ ...base, day: 10 });
    expect(items).toHaveLength(1);
    expect(items[0]!.costKrw).toBe(TUNING.upkeep.hydroPowerKrw + 48_000);
    expect(listUpkeep({ ...base, hydroRacks: 0, liveTanks: 1, day: 10 })[0]).toMatchObject({ costKrw: 24_000, intervalDays: 30 });
  });

  it('밀리면 하루 25씩 빠지고 새로 못 넣는다 · 내면 그 밤부터 돌아온다', () => {
    const lit = (day: number, paid: number): boolean => !upkeepPenalty(listUpkeep({ ...base, day, ledger: { [POWER_UPKEEP_KEY]: paid } })).powerCut;
    const T = createTank(29); put(T, fish('flatfish'), 100);
    for (let d = 30; d <= 33; d++) advanceTank(T, d, lit(d, 0), never);
    expect(T.bodies[0]!.vigor).toBe(25);   // 30일째 밤까지는 켜져 있다 → 31 · 32 · 33일 셋이 어둡다
    expect(tankBlock(T, 0, { fish: fish('flatfish'), vigor: 90, powered: lit(33, 0) })).toBe('dark');
    expect(tankBlock(T, 0, { fish: fish('flatfish'), vigor: 90, powered: lit(33, 33) })).toBeNull();
    advanceTank(T, 34, lit(34, 33), never);
    expect(T.bodies[0]!.vigor).toBe(55);
  });

  it('오래 밀리면 죽는다', () => {
    const T = createTank(0); put(T, fish('flatfish'), 100);
    expect(advanceTank(T, 4, false, never).died).toEqual(['flatfish']);
  });
});

describe('옛 저장', () => {
  it('수조 기록이 없거나 옛 꼴이면 빈 수조로 시작한다', () => {
    for (const raw of [undefined, null, {}, { specId: 'aq_live_std', fish: [{ speciesId: 'flatfish' }] }, { bodies: [{ uid: 't1' }] }]) {
      expect(readTank(raw as never, 77)).toMatchObject({ specId: 'aq_live_std', place: 'home', lastDay: 77, bodies: [] });
    }
  });

  it('저장했다 읽으면 그대로다', () => {
    const T = createTank(5); put(T, FULL); put(T, fish('flatfish'));
    expect(readTank(JSON.parse(JSON.stringify(T)) as AquariumState, 5)).toEqual(T);
  });
});

describe('넣기', () => {
  it('기력 · 길이 · 무게 · 자리를 본다', () => {
    const T = createTank(0), at = (f: CatchFish, vigor = 80): ReturnType<typeof tankBlock> => tankBlock(T, 0, { fish: f, vigor, powered: true });
    expect(at(fish('flatfish'), 24)).toBe('weak');
    expect(at(fish('flatfish', 61))).toBe('long');
    expect(at(fish('flatfish', 60))).toBeNull();
    expect(at(fish('flatfish', 50, 20_001))).toBe('heavy');
    for (let i = 0; i < 12; i++) put(T, fish('flatfish'));
    expect(T.bodies.filter((b) => b.side === 0)).toHaveLength(6);
    expect(pickTankSide(T, { fish: fish('flatfish'), vigor: 80, powered: true })).toEqual({ why: 'full' });
  });

  it('잡아먹거나 쪼는 사이는 칸막이로 갈라야 한다', () => {
    const T = createTank(0);
    put(T, fish('octopus', 60, 1500));
    put(T, fish('portunus_trituberculatus', 12, 300));
    expect(T.bodies.map((b) => b.side)).toEqual([0, 1]);
    expect(moveTankSide(T, 't2')).toBe('clash');
    expect(tankBlock(T, 1, { fish: fish('flatfish'), vigor: 80, powered: true })).toBe('clash');   // 게는 고기를 집는다
    expect(pickTankSide(T, { fish: fish('flatfish'), vigor: 80, powered: true })).toEqual({ side: 0 });
  });

  it('죽은 것은 합사를 막지 않는다', () => {
    const T = createTank(0); put(T, fish('octopus', 60, 1500)); T.bodies[0]!.dead = true;
    expect(tankBlock(T, 0, { fish: fish('portunus_trituberculatus', 12, 300), vigor: 80, powered: true })).toBeNull();
  });

  it('몫은 잡은 방법으로 정해진다', () => {
    expect(tankLotOf({ catchMethod: 'rod' }, true)).toBe('mine');
    expect(tankLotOf({ catchMethod: 'trap' }, false)).toBe('mine');
    expect(tankLotOf({ catchMethod: 'trap' }, true)).toBe('trade');
    expect(tankLotOf({ catchMethod: 'trap', traded: true }, true)).toBe('mine');
    expect(tankLotOf({ catchMethod: 'bought' }, false)).toBe('trade');
    expect(tankLotOf({ catchMethod: 'gift' }, true)).toBe('mine');
    expect(tankLotOf({}, true)).toBe('mine');
  });
});

describe('결산 한 줄', () => {
  const line = (tank: { alive: number; revived: string[]; died: string[]; dark?: boolean }): string[] =>
    buildLedgerCards({ ...newLedgerPage(1, '20270101', 0, 0), tank }, { region: (s) => s, npc: (s) => s })[0]!.lines;
  it('가장 알아야 할 것 하나만', () => {
    expect(line({ alive: 3, revived: [], died: [] })).toEqual(['수조의 3마리가 잘 지냈다']);
    expect(line({ alive: 3, revived: ['넙치'], died: [] })).toEqual(['수조의 넙치가 기운을 차렸다']);
    expect(line({ alive: 3, revived: ['넙치'], died: ['숭어', '농어'], dark: true })).toEqual(['수조의 숭어 외 1마리가 죽었다']);
  });
});

it('살림통에 넣는 몸은 예전 그대로다(문어 길이 자)', () => {
  const S = createLiveWell('net', { seaC: 15, airC: 15, sun: 0, waveM: 0 });
  expect(addLiveBody(S, { id: 'octopus', cm: 60, g: 1500, vigor: 80 })).toMatchObject({ kind: 'octopus', cm: 19.8 });
});

describe('414 — 칸막이 빼고 끼우기', () => {
  it('빼면 큰 고기 한 마리가 들어가고, 그 고기가 있는 동안은 다시 못 끼운다', () => {
    const T = createTank(0), big = fish('yellowtail', 80, 6500), o = { fish: big, vigor: 80, powered: true };
    expect(tankBlock(T, 0, o)).toBe('long');
    expect(takeDividerOut(T)).toBeNull();
    put(T, big);
    expect(tankBlock(T, 0, { ...o, fish: fish('yellowtail', 95, 6500) })).toBe('long');
    expect(putDividerIn(T)).toBe('long');
    takeFromTank(T, 't1');
    expect(putDividerIn(T)).toBeNull();
    expect(tankBlock(T, 0, o)).toBe('long');
  });

  it('빼면 어느 쪽에 넣어도 열두 마리까지 한 물이다', () => {
    const T = createTank(0); takeDividerOut(T);
    for (let i = 0; i < 12; i++) addToTank(T, 0, { fish: fish('flatfish', 30, 300), vigor: 80, lot: 'mine' });
    expect(tankBlock(T, 1, { fish: fish('flatfish', 30, 300), vigor: 80, powered: true })).toBe('full');
  });

  it('양쪽에 서로 다치는 사이가 있으면 못 뺀다 · 뺀 뒤에는 반대쪽 고기와도 다툰다', () => {
    const T = createTank(0);
    addToTank(T, 0, { fish: fish('octopus', 60, 1500), vigor: 80, lot: 'mine' });
    addToTank(T, 1, { fish: fish('charybdis_japonica', 9, 180), vigor: 80, lot: 'mine' });
    expect(takeDividerOut(T)).toBe('clash');
    takeFromTank(T, 't2');
    expect(takeDividerOut(T)).toBeNull();
    expect(tankBlock(T, 1, { fish: fish('charybdis_japonica', 9, 180), vigor: 80, powered: true })).toBe('clash');
  });

  it('끼우면 헤엄치던 쪽에 남고, 넘치는 쪽은 가운데에 가까운 것부터 건너간다', () => {
    const T = createTank(0); takeDividerOut(T);
    for (let i = 0; i < 8; i++) addToTank(T, 0, { fish: fish('flatfish', 30, 300), vigor: 80, lot: 'mine' });
    const at: Record<string, number> = { t1: -0.8, t2: -0.7, t3: -0.6, t4: -0.5, t5: -0.4, t6: -0.3, t7: -0.02, t8: 0.5 };
    expect(putDividerIn(T, (uid) => at[uid])).toBeNull();
    expect(T.bodies.filter((b) => b.side === 1).map((b) => b.uid)).toEqual(['t7', 't8']);
  });

  it('뺀 채로 저장해도 그대로 · 옛 저장은 칸막이가 있다', () => {
    const T = createTank(3); takeDividerOut(T);
    expect(readTank(JSON.parse(JSON.stringify(T)) as AquariumState, 3).open).toBe(true);
    expect(readTank({ specId: 'aq_live_std', bodies: [] }, 3).open).toBeUndefined();
  });
});
