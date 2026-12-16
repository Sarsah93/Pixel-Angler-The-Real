/**
 * 389차 — 공동작업 놀이 판정: 박자 맞춘 양망 · 잡아채면 그물코 터짐 · 미역 상자 규칙 · 등급.
 */
import { describe, expect, it } from 'vitest';
import {
  COOP_GAME, createCoopStage, stepCoopStage, coopStageScore, coopGrade, coopWageMult, seaweedCrate, type CoopInput,
} from './CoopWorkGame.js';
import { mulberry32 } from './ForagingEngine.js';

const idle: CoopInput = { press: false, hold: false, aimX: 0.5, aimY: 0.5 };

describe('양망 보조', () => {
  it('박자마다 누르면 잘함 · 다 놓치면 0점', () => {
    const st = createCoopStage('haul', mulberry32(7));
    const beats = st.haul!.beats;
    let bi = 0;
    while (st.status === 'play') {
      const press = bi < beats.length && st.t + 16 >= beats[bi]!;
      if (press) bi++;
      stepCoopStage(st, { ...idle, press }, 16);
    }
    expect(st.haul!.hits).toBe(beats.length);
    expect(coopStageScore(st)).toBeGreaterThan(0.95);

    const st2 = createCoopStage('haul', mulberry32(7));
    while (st2.status === 'play') stepCoopStage(st2, idle, 16);
    expect(st2.haul!.misses).toBe(beats.length);
    expect(coopStageScore(st2)).toBe(0);
  });

  it('박자 밖에서 마구 당기면 그물코가 터진다', () => {
    const st = createCoopStage('haul', mulberry32(3));
    // 첫 박자 전(숨 고르기)에 연달아 누른다
    for (let i = 0; i < 6; i++) stepCoopStage(st, { ...idle, press: true }, 100);
    expect(st.haul!.tears).toBeGreaterThanOrEqual(1);
  });

  it('너울 박자는 앞 간격이 길다', () => {
    const st = createCoopStage('haul', mulberry32(11));
    const h = st.haul!;
    const i = h.swell.findIndex(Boolean);
    expect(i).toBeGreaterThan(0);
    expect(h.beats[i]! - h.beats[i - 1]!).toBeGreaterThan(COOP_GAME.haul.periodMs[1] + COOP_GAME.haul.swellExtraMs - 100);
  });
});

describe('걸린 것 떼기', () => {
  it('가만히 누르고 있으면 상하지 않고 빠진다 · 잡아채면 터진다', () => {
    const st = createCoopStage('pick', mulberry32(5));
    const p = st.pick!;
    for (const it of p.items) {
      for (let k = 0; k < 200 && !it.out; k++) stepCoopStage(st, { press: false, hold: true, aimX: it.x, aimY: it.y }, 16);
    }
    expect(p.items.every((it) => it.out && !it.yanked)).toBe(true);
    expect(coopStageScore(st)).toBe(1);

    const st2 = createCoopStage('pick', mulberry32(5));
    const it = st2.pick!.items[0]!;
    stepCoopStage(st2, { press: true, hold: true, aimX: it.x, aimY: it.y }, 16);
    for (let k = 0; k < 8; k++) stepCoopStage(st2, { press: false, hold: true, aimX: it.x, aimY: it.y }, 16);
    // 누른 채 홱 — 같은 프레임에 손이 크게 움직였다(아직 반경 안)
    stepCoopStage(st2, { press: false, hold: true, aimX: it.x + 0.05, aimY: it.y }, 16);
    expect(it.out && it.yanked).toBe(true);
    expect(st2.pick!.tears).toBe(1);
  });
});

describe('미역 고르기', () => {
  it('상자 규칙 — 상품 · 하품 · 버림', () => {
    expect(seaweedCrate({ lenCm: 70, tone: 'dark', holes: 0, junk: null })).toBe(0);
    expect(seaweedCrate({ lenCm: 40, tone: 'dark', holes: 0, junk: null })).toBe(1);
    expect(seaweedCrate({ lenCm: 70, tone: 'dark', holes: 2, junk: null })).toBe(1);
    expect(seaweedCrate({ lenCm: 70, tone: 'olive', holes: 0, junk: null })).toBe(1);
    expect(seaweedCrate({ lenCm: 70, tone: 'pale', holes: 0, junk: null })).toBe(2);
    expect(seaweedCrate({ lenCm: 70, tone: 'dark', holes: 0, junk: 'stone' })).toBe(2);
  });

  it('첫 셋은 상품 · 하품 · 버림 하나씩 · 다 맞히면 1점', () => {
    const st = createCoopStage('sort', mulberry32(9));
    const s = st.sort!;
    expect(s.pieces.slice(0, 3).map((p) => p.crate)).toEqual([0, 1, 2]);
    expect(s.pieces.length).toBe(12);
    while (st.status === 'play') stepCoopStage(st, { ...idle, drop: s.pieces[s.idx]!.crate }, 500);
    expect(coopStageScore(st)).toBe(1);
  });
});

describe('등급', () => {
  it('평균으로 잘함 · 보통 · 서툶', () => {
    expect(coopGrade([0.9, 0.8, 0.7])).toBe('good');
    expect(coopGrade([0.5, 0.5, 0.5])).toBe('ok');
    expect(coopGrade([0.2, 0.3, 0.1])).toBe('poor');
    expect(coopWageMult('good')).toBeGreaterThan(coopWageMult('poor'));
  });
});
