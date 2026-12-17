/**
 * @file BoatLane398.test.ts
 * @description 398 배와 낚시 줄 — 배 기준 좌표 · 선체 거리 · 찌 비키기 · 낚시꾼 줄 자리 칸
 */
import { describe, expect, it } from 'vitest';
import { BOAT_LANE, boatLocal, fishingLaneCells, floatAvoidTurn, hullGap } from './BoatLane.js';

describe('398 boatLocal', () => {
  it('북쪽을 보는 배 — 위가 앞 · 오른쪽(동)이 우현', () => {
    const b = { x: 100, y: 100, heading: 0 };
    expect(boatLocal(b, 100, 40)).toEqual({ ahead: 60, side: 0 });
    const r = boatLocal(b, 130, 100);
    expect(r.ahead).toBeCloseTo(0);
    expect(r.side).toBeCloseTo(30);
  });
  it('동쪽을 보는 배(π/2) — 동이 앞 · 남이 우현', () => {
    const b = { x: 0, y: 0, heading: Math.PI / 2 };
    const a = boatLocal(b, 50, 0);
    expect(a.ahead).toBeCloseTo(50);
    expect(a.side).toBeCloseTo(0);
    const s = boatLocal(b, 0, 20);
    expect(s.ahead).toBeCloseTo(0);
    expect(s.side).toBeCloseTo(20);
  });
});

describe('398 hullGap', () => {
  const b = { x: 0, y: 0, heading: 0 };
  it('선체 안이면 0 · 옆으로 떨어진 만큼', () => {
    expect(hullGap(b, 78, 24, 10, -70)).toBe(0);
    expect(hullGap(b, 78, 24, 34, 0)).toBeCloseTo(10);
    expect(hullGap(b, 78, 24, 0, 88)).toBeCloseTo(10);
  });
  it('모서리 바깥은 두 축의 빗변', () => {
    expect(hullGap(b, 78, 24, 27, -82)).toBeCloseTo(5);
  });
  it('돌린 배 — 동쪽을 보면 길이가 가로', () => {
    const e = { x: 0, y: 0, heading: Math.PI / 2 };
    expect(hullGap(e, 78, 24, 70, 0)).toBeCloseTo(0);
    expect(hullGap(e, 78, 24, 0, 70)).toBeCloseTo(46);
  });
});

describe('398 floatAvoidTurn', () => {
  const look = BOAT_LANE.lookTiles * 64, lane = BOAT_LANE.laneTiles * 64;
  it('뒤 · 멀리 · 뱃길 밖은 비키지 않는다', () => {
    expect(floatAvoidTurn(-10, 0, look, lane)).toBe(0);
    expect(floatAvoidTurn(look + 1, 0, look, lane)).toBe(0);
    expect(floatAvoidTurn(100, lane, look, lane)).toBe(0);
  });
  it('오른쪽 찌는 왼쪽으로 · 왼쪽 찌는 오른쪽으로 · 가까울수록 세게', () => {
    expect(floatAvoidTurn(100, 20, look, lane)).toBeLessThan(0);
    expect(floatAvoidTurn(100, -20, look, lane)).toBeGreaterThan(0);
    expect(Math.abs(floatAvoidTurn(50, 20, look, lane))).toBeGreaterThan(Math.abs(floatAvoidTurn(500, 20, look, lane)));
    expect(Math.abs(floatAvoidTurn(1, 0, look, lane))).toBeLessThanOrEqual(1);
  });
});

describe('398 fishingLaneCells', () => {
  it('아래로 던지는 자리 — 앞 칸마다 좌우 한 칸씩', () => {
    const cells = fishingLaneCells(5, 5, 0, 1, 0, 2, 20, 20);
    expect(cells.sort((a, b) => a - b)).toEqual([6 * 20 + 4, 6 * 20 + 5, 6 * 20 + 6, 7 * 20 + 4, 7 * 20 + 5, 7 * 20 + 6]);
  });
  it('피복 띠를 넘겨 던지면 그 칸도 든다 · 지도 밖은 뺀다', () => {
    const cells = fishingLaneCells(18, 0, 1, 0, 1, 3, 20, 20);
    // 오른쪽으로 19(띠) · 20 · 21 · 22(지도 밖) — 19열만 남는다 · 위(-1행)도 지도 밖
    expect(cells.sort((a, b) => a - b)).toEqual([19, 20 + 19]);
  });
});
