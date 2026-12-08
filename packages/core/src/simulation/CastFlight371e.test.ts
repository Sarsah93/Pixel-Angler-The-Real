/**
 * @file CastFlight371e.test.ts
 * @description 371(5) 던지기 보정 — 줄은 대 끝에서 풀려 나온다 · 배가 진 줄은 늘어진 채 떨어진다 · 감으면 줄이 먼저 펴지고 채비 ·
 *   가장 좋은 순간 찾기 · 창 안 보정 · 창 폭은 던질수록 좁아진다
 */
import { describe, expect, it } from 'vitest';
import { CAST_FORMS, CAST_STYLES, castDriveMs, castSpecFor, castTheta, castWindowMs, swingReleaseAtMs, swingThetaAt, swingTotalMs } from './CastRelease.js';
import { CastFlightSim, CAST_WINDOW_ASSIST, assistedReleaseOff, castBodyOf, castTimingSteps, lineDiaMmOf, type CastSimSetup } from './CastFlightSim.js';

const spec = castSpecFor(CAST_STYLES.surf, 'overhead');
const b = castBodyOf('sinker', 94, 0);
const setup: CastSimSetup = { hand: [0, 0, 1.3], aim: { x: 0, y: 1 }, sideDeg: spec.sideDeg, rodLenM: 4.2, dropM: b.dropM, main: b.main, lineDiaMm: lineDiaMmOf(4), reel: 'spinning', windMps: { x: 0, y: 0 }, rodLoadMaxG: 113 };
const L = (a: number[], c: number[]): number => Math.hypot(a[0]! - c[0]!, a[1]! - c[1]!, a[2]! - c[2]!);
function flyToLand(P = 1): CastFlightSim {
  const drive = castDriveMs(CAST_FORMS.overhead.driveMs, P), from = castTheta(spec, P, 0), sim = new CastFlightSim(setup, from);
  let ms = 0;
  while (ms < swingReleaseAtMs(drive)) { ms += 1000 / 240; sim.stepSwing(swingThetaAt(spec, from, ms, drive), 1 / 240); }
  sim.release();
  for (let i = 0; i < 4800 && sim.phase === 'flight'; i++) { ms += 1000 / 240; sim.stepFlight(swingThetaAt(spec, from, Math.min(ms, swingTotalMs(drive)), drive), 1 / 240); }
  return sim;
}

describe('371(5) 던지기 보정', () => {
  it('날아가는 동안 줄 마디가 고르게 펴진다 — 대 끝 근처 마디가 핀에 꽂힌 듯 남지 않는다', () => {
    const drive = castDriveMs(CAST_FORMS.overhead.driveMs, 1), from = castTheta(spec, 1, 0), sim = new CastFlightSim(setup, from);
    let ms = 0;
    while (ms < swingReleaseAtMs(drive)) { ms += 1000 / 240; sim.stepSwing(swingThetaAt(spec, from, ms, drive), 1 / 240); }
    sim.release();
    for (let i = 0; i < 240; i++) { ms += 1000 / 240; sim.stepFlight(swingThetaAt(spec, from, ms, drive), 1 / 240); }
    const n = sim.nodes, gaps = n.slice(1).map((p, k) => L(p, n[k]!));
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.2);
    expect(L(n[1]!, sim.tip)).toBeGreaterThan(sim.lineOut / (n.length - 1) * 0.8);
  });
  it('배가 진 줄은 늘어진 채 떨어지고, 감으면 줄이 먼저 펴진 뒤 채비가 끌려온다', () => {
    const sim = flyToLand(1);
    expect(sim.lineOut - L(sim.A.p, sim.tip)).toBeGreaterThan(1);   // 늘어진 줄
    const land = [...sim.A.p];
    const first = sim.reelIn(52, 1 / 60, 1.8);
    expect(first.taut).toBe(false);
    expect(L(sim.A.p, land)).toBeLessThan(1e-6);                     // 늘어진 동안 채비는 제자리
    let moved = false;
    for (let i = 0; i < 60 * 20 && !moved; i++) { sim.reelIn(52, 1 / 60, 1.8); moved = L(sim.A.p, land) > 0.5; }
    expect(moved).toBe(true);
  });
  it('가장 좋은 순간 · 세 고리 — 창 양 끝(보정 뒤)은 가장 좋은 순간보다 멀리 가지 않는다', () => {
    const drive = castDriveMs(CAST_FORMS.overhead.driveMs, 1), from = castTheta(spec, 1, 0);
    const g = castTimingSteps(setup, spec, from, drive, 120);
    let r = g.next();
    while (!r.done) r = g.next();
    const t = r.value, d = (x: { land: number[] | null }): number => (x.land ? Math.hypot(x.land[0]!, x.land[1]!) : 0);
    expect(Math.abs(t.bestOffMs)).toBeLessThanOrEqual(75);
    expect(d(t.best)).toBeGreaterThan(80);
    expect(d(t.early)).toBeLessThanOrEqual(d(t.best) + 0.5);
    expect(d(t.late)).toBeLessThanOrEqual(d(t.best) + 0.5);
  });
  it('창 안 보정은 가장 좋은 순간 쪽으로만 · 창 밖은 그대로 · 창은 던질수록 좁아진다', () => {
    expect(assistedReleaseOff(40, 10, 100)).toBeCloseTo(10 + 30 * CAST_WINDOW_ASSIST, 6);
    expect(assistedReleaseOff(150, 10, 100)).toBe(150);
    expect(castWindowMs('overhead', 0)).toBe(120);
    expect(castWindowMs('overhead', 200)).toBe(70);
    expect(castWindowMs('threequarter', 0)).toBe(105);
  });
});
