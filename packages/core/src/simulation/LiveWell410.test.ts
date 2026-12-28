/** 410 살림통 · 살림망 — 산소 · 수온 · 서로 · 제 발로 드는 것 */
import { describe, expect, it } from 'vitest';
import {
  addLiveBody, createLiveWell, emptyLiveWell, fillLiveWell, liveAirMinutes, liveKindOf, liveLandCondition, liveTraitsOf, liveWellBlock,
  hungDepthShare, scuffSellMult, stepLiveWell, sunShare, vigorOnCatch, type LiveWellEnv, type LiveTie, type LiveWellKind, type LiveWellState,
} from './LiveWell.js';
import { hideoutVisitors, rollHideoutVisitors, type TrapDeploymentContext } from './TrapSystem.js';
import { FISH_DATABASE } from '../db-schema/FishDatabase.js';
import type { DeployedTrap } from '../types/Activities.js';

const ENV: LiveWellEnv = { seaC: 18, airC: 21, sun: 0, waveM: 0.3 };
const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const well = (kind: LiveWellKind, list: [string, number, number][], env = ENV): LiveWellState => {
  const S = createLiveWell(kind, env, true);
  for (const [id, cm, g] of list) addLiveBody(S, { id, cm, g, vigor: 88 });
  return S;
};
const GAM: [string, number, number] = ['black_seabream', 30, 420], WOO: [string, number, number] = ['black_rockfish', 25, 300];
const alive = (S: LiveWellState): number => S.bodies.filter((b) => !b.dead).length;

describe('410 살림 바칸', () => {
  it('기포기 없이 1kg 넘게 두면 한 시간 안팎에 숨이 가빠지고, 그대로 두면 죽는다', () => {
    const S = well('bakkan', [GAM, WOO, WOO]);
    const m = liveAirMinutes(S);
    expect(m).toBeGreaterThan(10); expect(m).toBeLessThan(60);
    const ev = stepLiveWell(S, ENV, 180, seeded(1));
    expect(ev.filter((e) => e.type === 'dead').every((e) => e.why === 'air')).toBe(true);
    expect(alive(S)).toBeLessThan(3);
  });
  it('기포기를 켜면 여덟 시간도 산다', () => {
    const S = well('bakkan', [GAM, WOO]); S.bubbler = true;
    stepLiveWell(S, ENV, 480, seeded(2));
    expect(alive(S)).toBe(2);
    expect(S.bodies.every((b) => b.vigor > 60)).toBe(true);
  });
  it('물을 갈면 산소 · 먹물이 돌아온다. 물 온도 차가 크면 놀란다', () => {
    const S = well('bakkan', [GAM, WOO, WOO]);
    stepLiveWell(S, ENV, 40, seeded(3)); S.ink = 1; const low = S.o2;
    fillLiveWell(S, 18); expect(S.o2).toBeGreaterThan(low); expect(S.ink).toBe(0);
    const v = S.bodies[0]!.vigor; S.tempC = 28; fillLiveWell(S, 18); expect(S.bodies[0]!.vigor).toBeCloseTo(v - 18, 5);
  });
  it('볕 아래서는 데워지고 뚜껑이 막는다', () => {
    const hot = { ...ENV, sun: 1 }, a = well('bakkan', [WOO]), b = well('bakkan', [WOO]); b.lid = true;
    stepLiveWell(a, hot, 60, seeded(4)); stepLiveWell(b, hot, 60, seeded(4));
    expect(a.tempC - 18).toBeGreaterThan(3); expect(b.tempC - 18).toBeLessThan(2);
  });
  it('마른 통 · 꽉 찬 통 · 긴 고기 · 무거운 고기는 못 넣는다', () => {
    const S = createLiveWell('bakkan', ENV); const g = { id: 'black_seabream', cm: 30, g: 420 };
    expect(liveWellBlock(S, g)).toBe('dry');
    fillLiveWell(S, 18); expect(liveWellBlock(S, g)).toBeNull();
    expect(liveWellBlock(S, { ...g, cm: 60 })).toBe('long'); expect(liveWellBlock(S, { ...g, g: 4500 })).toBe('heavy');
    expect(liveWellBlock(S, { id: 'conger_eel', cm: 80, g: 600 })).toBeNull();
    for (let i = 0; i < 9; i++) addLiveBody(S, { ...g, g: 50, vigor: 80 });
    expect(liveWellBlock(S, g)).toBe('full'); expect(emptyLiveWell(S)).toBe(false);
  });
  it('뚜껑을 안 덮으면 문어가 기어 나온다. 덮거나 보고 있으면 안 나온다', () => {
    const run = (lid: boolean, watched: boolean): number => {
      let out = 0; for (let s = 1; s <= 30; s++) { const S = well('bakkan', [['octopus_vulgaris', 9, 480]]); S.bubbler = true; S.lid = lid; out += stepLiveWell(S, { ...ENV, watched }, 60, seeded(s)).filter((e) => e.type === 'escaped').length; }
      return out;
    };
    expect(run(false, false)).toBeGreaterThan(18); expect(run(true, false)).toBe(0); expect(run(false, true)).toBe(0);
  });
  it('문어는 게를 먹고 껍데기만 남긴다', () => {
    const S = well('bakkan', [['octopus_vulgaris', 9, 480], ['charybdis_japonica', 8, 110]]); S.bubbler = true; S.lid = true;
    const ev = stepLiveWell(S, ENV, 90, seeded(5));
    expect(ev.some((e) => e.type === 'eaten')).toBe(true); expect(S.bodies.length).toBe(1);
  });
});

describe('410 망태기 · 통발', () => {
  it('잔잔하면 하루도 살고, 파도가 치면 비늘이 벗겨진다', () => {
    const calm = well('net', [GAM, WOO]), rough = well('net', [GAM, WOO]);
    stepLiveWell(calm, ENV, 60 * 12, seeded(6)); stepLiveWell(rough, { ...ENV, waveM: 1.8 }, 60 * 3, seeded(6));
    expect(alive(calm)).toBe(2);
    expect(rough.bodies[0]!.skin).toBeLessThan(calm.bodies[0]!.skin - 20);
  });
  it('물이 빠지면 잠긴 몫이 준다', () => {
    expect(hungDepthShare('net', 'raft', 2, 0.5)).toBe(1); expect(hungDepthShare('net', 'raft', 1, 0.6)).toBeCloseTo(0.476, 2); expect(hungDepthShare('net', 'quay', 0.8, 3)).toBe(0.12);
  });
  it('안벽에 묶은 망태기는 물이 빠진 만큼 드러나고, 뜸 달린 망 · 뗏목 · 통발은 그대로 잠긴다', () => {
    expect(hungDepthShare('net', 'quay', 6, 0.2)).toBe(1); expect(hungDepthShare('net', 'quay', 6, 0.9)).toBeLessThan(0.35);
    for (const [k, tie] of [['net', 'raft'], ['float', 'quay'], ['trap', 'quay'], ['trap', 'rock']] as const) expect(hungDepthShare(k, tie, 6, 2.5), `${k} ${tie}`).toBe(1);
    expect(hungDepthShare('trap', 'quay', 1, 0.8)).toBeLessThan(0.4);
  });
  it('묶은 자리 — 뗏목이 가장 덜 쓸리고, 바위 · 안벽이 더 쓸린다 · 뜸 달린 망은 파도를 탄다', () => {
    const skin = (kind: LiveWellKind, tie?: LiveTie): number => { const S = well(kind, [GAM, WOO]); if (tie) S.tie = tie; stepLiveWell(S, { ...ENV, waveM: 1 }, 60 * 2, seeded(9)); return S.bodies[0]!.skin; };
    const [raft, quay, rock] = (['raft', 'quay', 'rock'] as const).map((t) => skin('net', t));
    expect(raft!).toBeGreaterThan(quay! + 5); expect(quay!).toBeGreaterThan(rock!);
    expect(skin('float')).toBeLessThan(raft!); expect(skin('float', 'raft')).toBeCloseTo(skin('float', 'rock'), 6);
    expect(skin('trap', 'raft')).toBeGreaterThan(skin('trap', 'quay'));
  });
  it('미끼 없는 통발 — 짧으면 드물고 하루면 절반 넘게 든다 · 죽은 것이 있으면 더 온다', () => {
    const p = (h: number, c = false): number => 1 - Math.exp(-hideoutVisitors(h, c));
    expect(p(1)).toBeLessThan(0.05); expect(p(6)).toBeLessThan(0.25); expect(p(24)).toBeGreaterThan(0.55); expect(p(6, true)).toBeGreaterThan(p(6) * 1.8);
    const trap = { instanceId: 't', trapSpecId: 'trap_fish_net', spotId: 's', tileX: 0, tileY: 0, deployedAt: new Date(), nextCheckAt: new Date(), baitItemId: '', baitRemainingRatio: 0, catchInside: [], isLostOrDamaged: false } as DeployedTrap;
    const ctx = { spotType: 'breakwater', depthM: 5, tide: {} as TrapDeploymentContext['tide'], month: 10, currentStrength: 0.4, regionId: 'gangwon_sokcho' } as TrapDeploymentContext;
    let n = 0; for (let s = 1; s <= 200; s++) { const v = rollHideoutVisitors(trap, ctx, 24, seeded(s * 77)); n += v.length ? 1 : 0; expect(v.length).toBeLessThanOrEqual(3); for (const q of v) expect(q.atHour).toBeLessThanOrEqual(24); }
    expect(n).toBeGreaterThan(80); expect(n).toBeLessThan(160);
  });
});

describe('410 성질 · 들고 날 때', () => {
  it('모든 어종이 견디는 수온 폭을 갖는다', () => {
    for (const f of FISH_DATABASE) { const T = liveTraitsOf(f.id); expect(T.hot - T.cold, f.id).toBeGreaterThan(8); expect(T.o2, f.id).toBeGreaterThan(0.5); }
    expect(liveKindOf('swordtip_squid')).toBe('cuttle'); expect(liveKindOf('octopus')).toBe('octopus'); expect(liveKindOf('conger_eel')).toBe('eel'); expect(liveKindOf('turbo_cornutus')).toBe('snail');
  });
  it('기력 · 신선도 · 값', () => {
    expect(vigorOnCatch({})).toBe(88); expect(vigorOnCatch({ swallowed: true, gaffed: true })).toBeLessThan(20); expect(vigorOnCatch({ airMin: 9 })).toBeLessThan(40);
    expect(liveLandCondition({ dead: false, deadMin: 0, vigor: 50 })).toBe('live'); expect(liveLandCondition({ dead: false, deadMin: 0, vigor: 20 })).toBe('fresh');
    expect(liveLandCondition({ dead: true, deadMin: 400, vigor: 0 })).toBe('bad'); expect(scuffSellMult(undefined)).toBe(1); expect(scuffSellMult(10)).toBe(0.8);
    expect(sunShare(12.5, 'clear')).toBeCloseTo(1, 2); expect(sunShare(22, 'clear')).toBeCloseTo(0, 5);
  });
});
