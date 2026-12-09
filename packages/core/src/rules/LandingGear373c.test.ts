/** 373 C 뜰채 · 갸프 — 제원 · 테 한계 · 찢김 · 갸프 값 */
import { describe, expect, it } from 'vitest';
import {
  LANDING_NETS, GAFFS, landingNetSpecOf, gaffSpecOf, hoopRatedKg, netPoleBreakChance, netTearChance, gaffSellMult, gaffReleaseSurvival,
} from './LandingGear.js';
import { itemUnitWeightG } from './CarryWeight.js';

describe('373 C 뜰채 · 갸프', () => {
  it('자루 3 ~ 6m · 테 45 · 50 · 60cm · 무게 1 ~ 1.5kg · 세 등급', () => {
    for (const n of LANDING_NETS) {
      expect(n.poleM).toBeGreaterThanOrEqual(3); expect(n.poleM).toBeLessThanOrEqual(6);
      expect([45, 50, 60]).toContain(n.hoopCm);
      expect(n.weightG).toBeGreaterThanOrEqual(1000); expect(n.weightG).toBeLessThanOrEqual(1500);
    }
    expect(new Set(LANDING_NETS.map((n) => n.grade)).size).toBe(3);
    expect(new Set(GAFFS.map((g) => g.grade)).size).toBe(3);
  });
  it('옛 id(시작 지급 5m) · 개체 번호를 떼고 찾는다', () => {
    expect(landingNetSpecOf('inv_net')?.hoopCm).toBe(50);
    expect(landingNetSpecOf('net_m6_60#3')?.poleM).toBe(6);
    expect(gaffSpecOf('gaff_h50#1')?.poleM).toBe(5);
  });
  it('짐 무게는 제원 표', () => {
    expect(itemUnitWeightG({ id: 'net_h6_60#2', name: '뜰채 6m', tool: 'net' } as never)).toBe(1200);
    expect(itemUnitWeightG({ id: 'gaff_b15', name: '갸프 1.5m' } as never)).toBe(400);
  });
  it('테 한계 × 1.25 아래면 자루가 부러지지 않고, 넘을수록 잦다 · 고급이 덜하다', () => {
    expect(hoopRatedKg(45)).toBe(3);
    expect(netPoleBreakChance(3.7, 45, 'basic')).toBe(0);
    const over = netPoleBreakChance(6, 45, 'basic');
    expect(over).toBeGreaterThan(0.3);
    expect(netPoleBreakChance(6, 45, 'high')).toBeLessThan(over);
    expect(netPoleBreakChance(50, 45, 'basic')).toBeLessThanOrEqual(0.85);
  });
  it('이빨 고기만 그물을 찢는다 · 나일론이 더', () => {
    expect(netTearChance('black_seabream', 'nylon')).toBe(0);
    expect(netTearChance('hairtail', 'nylon')).toBeGreaterThan(netTearChance('hairtail', 'rubber'));
  });
  it('갸프 자국 — 값 평균 약 −15% · 놓아줘도 살기 어렵다', () => {
    const avg = (gaffSellMult('head') + gaffSellMult('body') + gaffSellMult('tail')) / 3;
    expect(avg).toBeCloseTo(0.85, 2);
    expect(gaffSellMult(null)).toBe(1);
    expect(gaffReleaseSurvival('body')).toBeLessThan(0.5);
  });
});
