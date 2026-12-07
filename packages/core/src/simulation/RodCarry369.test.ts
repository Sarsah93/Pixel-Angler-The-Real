/**
 * @file RodCarry369.test.ts
 * @description 369 대를 들고 뛰다 생기는 사고 — 거두기 순서 · 흔들림 판정 · 확률 · 결과 · 목표 빈도.
 */
import { describe, expect, it } from 'vitest';
import {
  nextRigStow, isCarryJolt, carryTangleChance, carryHeavyHitChance, carryImpactChance, carryImpactFault,
  wrappedCastSnapChance, carryWindAccel,
} from './RodCarry.js';
import { GEAR_FAULTS, gearCastDistMult, gearCastLineWearMult, gearUsable } from '../db-schema/GearDurability.js';
import { TUNING } from '../config/tuning.js';

describe('369 거두기 순서', () => {
  it('매달기 → 훅 키퍼 → 감아올리기 → 매달기 · 바늘이 없으면 키퍼를 건너뛴다', () => {
    expect(nextRigStow('hang', true)).toBe('keeper');
    expect(nextRigStow('keeper', true)).toBe('reeled');
    expect(nextRigStow('reeled', true)).toBe('hang');
    expect(nextRigStow('hang', false)).toBe('reeled');
  });
});

describe('369 흔들림 판정 — 바닥 위 속도 변화(방향 무관)', () => {
  const walk = 294, run = 456;
  it('달리다 멈춤 · 뒤돌기 · 직각 꺾기는 흔들림 — 방향과 상관없다', () => {
    expect(isCarryJolt({ x: run, y: 0 }, { x: 0, y: 0 }, walk, true)).toBe(true);
    expect(isCarryJolt({ x: 0, y: run }, { x: 0, y: 0 }, walk, true)).toBe(true);   // 위아래로 뛰다 멈춤도 같다
    expect(isCarryJolt({ x: 0, y: -run }, { x: 0, y: run }, walk, true)).toBe(true);
    expect(isCarryJolt({ x: run, y: 0 }, { x: 0, y: run }, walk, true)).toBe(true);
  });
  it('걷기에서는 없다 · 대각선 살짝 틀기는 아니다', () => {
    expect(isCarryJolt({ x: walk, y: 0 }, { x: 0, y: 0 }, walk, false)).toBe(false);
    expect(isCarryJolt({ x: run, y: 0 }, { x: run * 0.707, y: run * 0.707 }, walk, true)).toBe(false);
  });
});

describe('369 확률', () => {
  it('감김은 매단 채일 때만 · 바람이 셀수록 · 좋은 대일수록 적다', () => {
    expect(carryTangleChance('keeper', 10)).toBe(0);
    expect(carryTangleChance('reeled', 10)).toBe(0);
    const calm = carryTangleChance('hang', 0), windy = carryTangleChance('hang', 8);
    expect(windy).toBeCloseTo(calm * 2, 6);
    expect(carryTangleChance('hang', 0, 0.38)).toBeLessThan(calm);
  });
  it('무거운 채비는 받는 무게를 넘을 때만 · 키퍼면 없음 · 감아올리면 반', () => {
    expect(carryHeavyHitChance('hang', 'ok')).toBe(0);
    expect(carryHeavyHitChance('keeper', 'danger')).toBe(0);
    const over = carryHeavyHitChance('hang', 'over');
    expect(carryHeavyHitChance('hang', 'danger')).toBeCloseTo(over * 2, 6);
    expect(carryHeavyHitChance('reeled', 'over')).toBeCloseTo(over * TUNING.rodCarry.reeledHeavyMult, 6);
  });
  it('부딪힘 — 뽑기식은 대개 끝 가이드 · 꽂기식은 반반', () => {
    expect(carryImpactChance('door')).toBeGreaterThan(carryImpactChance('wall'));
    expect(carryImpactFault(true, 0.1)).toBe('rod_tip');
    expect(carryImpactFault(true, 0.2)).toBe('rod_guide');
    expect(carryImpactFault(false, 0.4)).toBe('rod_tip');
    expect(carryImpactFault(false, 0.6)).toBe('rod_guide');
    expect(wrappedCastSnapChance()).toBeCloseTo(TUNING.rodCarry.wrappedCastSnap, 6);
  });
  it('목표 빈도 — 싼 대로 거두지 않고 뛰면 감김 10~25분에 한 번(분당 흔들림 6 · 바람 4m/s)', () => {
    const perMin = 6 * carryTangleChance('hang', 4);
    expect(1 / perMin).toBeGreaterThan(10);
    expect(1 / perMin).toBeLessThan(25);
  });
});

describe('369 끝 가이드 깨짐', () => {
  it('쓸 수 있다 · 줄 마모 3배 · 비거리 0.95 · 수리점', () => {
    expect(gearUsable('rod_guide')).toBe(true);
    expect(gearCastLineWearMult('rod_guide')).toBe(3);
    expect(gearCastDistMult('rod_guide')).toBe(0.95);
    expect(GEAR_FAULTS.rod_guide.repair).toBe('shop');
    expect(gearCastLineWearMult(undefined)).toBe(1);
  });
});

describe('369 바람 가속', () => {
  it('북풍(북에서 불어옴)은 남쪽(d +)으로 민다 · 서풍은 동쪽(x +)', () => {
    const n = carryWindAccel(6, 0, 0), w = carryWindAccel(6, 270, 0);
    expect(n.d).toBeGreaterThan(0); expect(Math.abs(n.x)).toBeLessThan(1e-6);
    expect(w.x).toBeGreaterThan(0);
    expect(carryWindAccel(0, 0, 0)).toEqual({ x: 0, d: 0 });
  });
});
