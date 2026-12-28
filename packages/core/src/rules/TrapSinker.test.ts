import { describe, it, expect } from 'vitest';
import { TRAP_DATABASE, getTrapById } from '../db-schema/TrapDatabase.js';
import { calculateTrapLossRisk } from '../simulation/TrapSystem.js';
import { itemUnitWeightG } from './CarryWeight.js';
import { TrapHaul, trapMassKg, trapThrowPlan } from './TrapHandling.js';
import { TRAP_SINKERS, trapDriftShare, trapHoldSpeed, trapNeedsSinker, waveBottomSpeed, type TrapSinkerId } from './TrapSinker.js';
import type { DeployedTrap } from '../types/Activities.js';

const crab = getTrapById('trap_crab_basic')!;
const hold = (s: TrapSinkerId | null): number => trapHoldSpeed(crab, trapMassKg(crab), s, 'sand');
// 2026-12-24 사리 무렵 · 2026-12-17 조금 무렵 — 하루(두 물때)를 담근다
const drift = (s: TrapSinkerId | null, o: { waveM?: number; flowK?: number; depthM?: number; day?: string } = {}): number => {
  const fromMs = Date.parse(`${o.day ?? '2026-12-24'}T00:00:00+09:00`);
  return trapDriftShare({ spec: crab, trapMassKg: trapMassKg(crab), sinker: s, bottom: 'sand', depthM: o.depthM ?? 5, waveM: o.waveM ?? 0.2, flowK: o.flowK ?? 1, fromMs, toMs: fromMs + 24 * 3_600_000 });
};
const risk = (id: string, d: number): number => calculateTrapLossRisk({ trapSpecId: id } as DeployedTrap, 0.5, 8, d);

describe('통발 추(409(13))', () => {
  it('가벼운 그물 통발만 추가 필요하다 — 철망 대형 · 갑오징어 · 문어 단지는 제 무게로', () => {
    const none = TRAP_DATABASE.filter((t) => !trapNeedsSinker(t)).map((t) => t.id).sort();
    expect(none).toEqual(['trap_crab_pro', 'trap_cuttle', 'trap_octopus_earthen', 'trap_octopus_pvc']);
  });
  it('버티는 물살 — 안 단 것 < 돌 < 벽돌 < 납추', () => {
    expect(hold(null)).toBeLessThan(hold('stone'));
    expect(hold('stone')).toBeLessThan(hold('brick'));
    expect(hold('brick')).toBeLessThan(hold('lead'));
  });
  it('서해 · 남해 사리에는 추 없는 통발이 쓸리고, 납추면 거의 버틴다', () => {
    expect(drift(null)).toBeGreaterThan(0.25);
    expect(drift('stone')).toBeLessThan(drift(null) * 0.6);
    expect(drift('lead')).toBeLessThan(0.08);
  });
  it('동해는 조류로는 안 쓸리고 파도 높은 날 쓸린다', () => {
    expect(drift(null, { flowK: 0.4, waveM: 0.3 })).toBeLessThan(0.02);
    expect(drift(null, { flowK: 0.4, waveM: 1.5, depthM: 4 })).toBeGreaterThan(0.5);
    expect(drift('lead', { flowK: 0.4, waveM: 1.5, depthM: 4 })).toBeLessThan(0.4);
  });
  it('파도 물살은 깊을수록 약하다', () => {
    expect(waveBottomSpeed(1, 3)).toBeGreaterThan(waveBottomSpeed(1, 10));
    expect(waveBottomSpeed(0, 5)).toBe(0);
  });
  it('쓸린 몫만큼 잃기 쉽다 · 제 무게로 앉는 통발은 옛 위험 그대로', () => {
    expect(risk('trap_crab_basic', 0.6)).toBeGreaterThan(risk('trap_crab_basic', 0) + 0.2);
    expect(risk('trap_octopus_earthen', 0)).toBeCloseTo(8 / 100 + 0.5 * 0.1, 6);
  });
  it('무거우면 덜 날아가고, 끌어 올릴 때 손이 더 간다', () => {
    const m = trapMassKg(crab), far = (kg: number): number => trapThrowPlan(1.1, 12, kg).distM;
    const strokes = (kg: number): number => { const h = new TrapHaul({ distM: 9, depthM: 4, massKg: kg, catchKg: 0.5, bottom: 'sand', lively: 0, strength: 12, rng: () => 0.9 }); let n = 0; while (h.phase !== 'done' && n < 300) h.stroke(n++ % 2 ? 'R' : 'L'); return n; };
    for (const s of TRAP_SINKERS) { expect(far(m + s.massKg)).toBeLessThan(far(m)); expect(strokes(m + s.massKg)).toBeGreaterThan(strokes(m)); }
    expect(far(m + 2)).toBeLessThan(far(m + 1.2));
  });
  it('가방 무게는 던지는 무게와 같다', () => {
    for (const s of TRAP_SINKERS) expect(itemUnitWeightG({ id: s.itemId, name: s.nameKo, category: 'etc', subCategory: '통발 추', qty: 1 })).toBe(s.massKg * 1000);
  });
});
