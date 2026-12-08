/**
 * @file ReelDrag371f.test.ts
 * @description 371(6) — 릴 드랙 노브(마우스 휠): 칸 → kg · 기본 칸(줄 세기 30%) · 싸움은 노브 드랙 하나 ·
 *   줄은 드랙을 줄보다 세게 잠갔을 때와 순간 충격에만 터진다 · 너무 풀면 챔질이 덜 박힌다.
 */
import { describe, it, expect } from 'vitest';
import { FightingPhase } from './FightingPhase.js';
import {
  DRAG_NOTCHES, dragKgAtNotch, defaultDragNotch, dragNotchForLineFrac, dragBandOf, hooksetDragMult,
} from './RodFit.js';

const mk = (lineCapacityKg: number, weightKg: number): FightingPhase => new FightingPhase({
  powerFactor: 0.7, tackleA: 0.7, patternWeights: { jump: 0.2, dive: 0.5, lateral: 0.3 }, intervalMult: 1, mouthFragility: 0,
  weightKg, burstMult: 2.2, bodyForm: 'roundish', lineCapacityKg, reelDragKg: 7, baseEscapePerSec: 0,
});
/** 늘 감는다(패턴 대응 없이) — 최대 장력(처음 3초 뒤) · 미끄러진 시간 · 결과 */
const reelHard = (f: FightingPhase, dragKg: number, secs: number): { maxT: number; slipSec: number; event: string } => {
  let maxT = 0, slipSec = 0, event = 'none';
  for (let i = 0; i < secs * 20 && event === 'none'; i++) {
    const st = f.update({ dtSec: 0.05, holding: false, reeling: true, thrustGate: 1, fatigueRatio: 1, landProgress: 0, dragKg });
    if (i >= 60) maxT = Math.max(maxT, st.tension);   // 챔질 직후 장력(처음 3초)은 빼고 본다
    if (st.dragSlipKg > 0) slipSec += 0.05; event = st.event;
  }
  return { maxT, slipSec, event };
};

describe('371(6) 드랙 노브', () => {
  it('칸 → kg — 1 ~ 12칸 제곱 눈금 · 12칸 = 릴 최대 · 늘 늘어난다', () => {
    expect(DRAG_NOTCHES).toBe(12);
    expect(dragKgAtNotch(7, 12)).toBeCloseTo(7, 6);
    expect(dragKgAtNotch(7, 6)).toBeCloseTo(1.75, 6);
    expect(dragKgAtNotch(25, 1)).toBeLessThan(0.2);
    for (let n = 2; n <= 12; n++) expect(dragKgAtNotch(5, n)).toBeGreaterThan(dragKgAtNotch(5, n - 1));
    expect(dragKgAtNotch(5, 0)).toBe(dragKgAtNotch(5, 1));   // 0칸은 없다
  });

  it('기본 칸 — 줄 세기의 30%에 가장 가까운 칸(권하는 범위 1/4 ~ 1/3 안)', () => {
    for (const [reel, line] of [[3, 3], [5, 4.5], [7, 6], [12, 9], [25, 30]] as const) {
      const n = defaultDragNotch(reel, line), kg = dragKgAtNotch(reel, n);
      const f = kg / line;
      expect(f).toBeGreaterThan(0.18); expect(f).toBeLessThan(0.42);
      expect(dragBandOf(kg, line)).not.toBe('over');
    }
    expect(dragNotchForLineFrac(7, 6, 1 / 3)).toBeGreaterThanOrEqual(dragNotchForLineFrac(7, 6, 0.25));
  });

  it('줄 세기 30% 드랙 — 1분 동안 감기만 해도 줄이 터지지 않고 · 장력은 드랙에서 멈추며 · 미끄러진다', () => {
    const line = 4.5, drag = line * 0.3;
    const r = reelHard(mk(line, 2.2), drag, 60);
    expect(r.event).not.toBe('line_break');
    expect(r.maxT).toBeLessThan(drag / line * 100 + 1.5);
    expect(r.slipSec).toBeGreaterThan(1);
  });

  it('드랙을 줄보다 세게 잠그면 — 같은 고기 · 같은 감기에서 줄이 터진다', () => {
    const line = 4.5;
    let broke = 0;
    for (let k = 0; k < 20; k++) if (reelHard(mk(line, 2.2), line * 1.4, 60).event === 'line_break') broke++;
    expect(broke).toBeGreaterThan(10);
  });

  it('옛 호출(dragKg 없음)은 옛 규칙 그대로 — 드랙 = 줄 세기 × 0.85 이하', () => {
    const f = mk(4.5, 2.2);
    let dmax = 0;
    for (let i = 0; i < 200; i++) { const st = f.update({ dtSec: 0.05, holding: false, reeling: false, thrustGate: 1, fatigueRatio: 1, landProgress: 0 }); dmax = Math.max(dmax, st.dragKg); if (st.event !== 'none') break; }
    expect(dmax).toBeLessThanOrEqual(4.5 * 0.97 + 1e-6);
    expect(dmax).toBeGreaterThan(4.5 * 0.5);
  });

  it('너무 풀면 챔질이 덜 박힌다 — 줄 세기의 15% 위는 그대로 · 5%면 0.6배 · 하한 0.4', () => {
    expect(hooksetDragMult(1.5, 4.5)).toBe(1);
    expect(hooksetDragMult(0.225, 4.5)).toBeCloseTo(0.6, 6);
    expect(hooksetDragMult(0, 4.5)).toBe(0.4);
  });
});
