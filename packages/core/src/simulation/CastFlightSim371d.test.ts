/**
 * @file CastFlightSim371d.test.ts
 * @description 371(4) 던지기 물리 — 힘 · 때에 따라 고르게, 채비는 대 끝에서 발사되지 않는다, 찌 채비는 봉돌이 앞, 페더링 · 백래시 · 바람
 */
import { describe, expect, it } from 'vitest';
import { CAST_FORMS, CAST_STYLES, castDriveMs, castSpecFor, castTheta, swingReleaseAtMs, swingThetaAt, swingTotalMs } from './CastRelease.js';
import { CastFlightSim, castBodyOf, lineDiaMmOf, simulateCastLanding, type CastSimSetup } from './CastFlightSim.js';

const spec = castSpecFor(CAST_STYLES.surf, 'overhead');
function surfSetup(extra: Partial<CastSimSetup> = {}): CastSimSetup {
  const b = castBodyOf('sinker', 94, 0);
  return { hand: [0, 0, 1.3], aim: { x: 0, y: -1 }, sideDeg: spec.sideDeg, rodLenM: 4.2, dropM: b.dropM, main: b.main, lineDiaMm: lineDiaMmOf(4), reel: 'spinning', windMps: { x: 0, y: 0 }, rodLoadMaxG: 113, ...extra };
}
const dist = (r: { land: number[] | null }): number => (r.land ? Math.hypot(r.land[0]!, r.land[1]!) : 0);
function cast(setup: CastSimSetup, P: number, off = 0, s = spec): ReturnType<typeof simulateCastLanding> {
  const drive = castDriveMs(CAST_FORMS.overhead.driveMs, P), from = castTheta(s, P, 0);
  return simulateCastLanding(setup, s, from, drive, swingReleaseAtMs(drive) + off);
}

describe('371(4) 던지기 물리', () => {
  it('정투 비거리는 힘에 따라 늘고, 아주 짧게 누르면 발 앞', () => {
    const d = [0.05, 0.5, 1].map((P) => dist(cast(surfSetup(), P)));
    expect(d[0]).toBeLessThan(10);
    expect(d[1]).toBeGreaterThan(d[0]!);
    expect(d[2]).toBeGreaterThan(d[1]!);
    expect(d[2]).toBeGreaterThan(70); expect(d[2]).toBeLessThan(130);   // 25호 원투 힘껏 — 실측 80 ~ 120m
  });
  it('일찍 · 늦게 놓으면 정투보다 짧다', () => {
    const on = dist(cast(surfSetup(), 1));
    expect(dist(cast(surfSetup(), 1, -70))).toBeLessThan(on);
    expect(dist(cast(surfSetup(), 1, 70))).toBeLessThan(on);
  });
  it('채비는 대 끝에서 발사되지 않는다 — 놓는 순간 채비는 대 끝 뒤에 있다', () => {
    const drive = castDriveMs(CAST_FORMS.overhead.driveMs, 1), from = castTheta(spec, 1, 0), sim = new CastFlightSim(surfSetup(), from);
    let ms = 0;
    while (ms < swingReleaseAtMs(drive)) { ms += 1000 / 240; sim.stepSwing(swingThetaAt(spec, from, ms, drive), 1 / 240); }
    expect(Math.hypot(sim.A.p[0] - sim.tip[0], sim.A.p[1] - sim.tip[1], sim.A.p[2] - sim.tip[2])).toBeGreaterThan(0.5);
    sim.release();
    for (let i = 0; i < 30; i++) { ms += 1000 / 240; sim.stepFlight(swingThetaAt(spec, from, ms, drive), 1 / 240); }
    expect(sim.lineOut).toBeGreaterThan(1);
    expect(sim.nodes.length).toBeGreaterThan(5);
  });
  it('찌 채비 — 무게 대비 저항이 작은 쪽이 앞선다 · 정투는 엉키지 않는다', () => {
    const fs = castSpecFor(CAST_STYLES.float, 'overhead');
    const fly = (rigG: number, buoyG: number): { sim: CastFlightSim; lead: number } => {
      const b = castBodyOf('float', rigG, buoyG);
      const setup: CastSimSetup = { hand: [0, 0, 1.3], aim: { x: 0, y: -1 }, sideDeg: fs.sideDeg, rodLenM: 5.3, dropM: b.dropM, main: b.main, lead: b.lead, lineDiaMm: lineDiaMmOf(3), reel: 'spinning', windMps: { x: 0, y: 0 }, rodLoadMaxG: 15 };
      const drive = castDriveMs(CAST_FORMS.overhead.driveMs, 1), from = castTheta(fs, 1, 0), sim = new CastFlightSim(setup, from);
      let ms = 0;
      while (ms < swingReleaseAtMs(drive)) { ms += 1000 / 240; sim.stepSwing(swingThetaAt(fs, from, ms, drive), 1 / 240); }
      sim.release();
      // 처음 1초 동안 봉돌 − 찌(y) 평균 — + 이면 찌가 앞(조준 y −)
      let sum = 0, n = 0;
      for (let i = 0; i < 240 && sim.phase === 'flight'; i++) { ms += 1000 / 240; sim.stepFlight(swingThetaAt(fs, from, ms, drive), 1 / 240); sum += sim.B!.p[1] - sim.A.p[1]; n++; }
      return { sim, lead: sum / Math.max(1, n) };
    };
    const heavyFloat = fly(1.5, 8), lightFloat = fly(8, 1);
    expect(heavyFloat.sim.tangled).toBe(false);
    expect(heavyFloat.lead).toBeGreaterThan(0);   // 무거운 구멍찌(9.6g) + 가벼운 봉돌 · 미끼 — 찌가 앞
    expect(lightFloat.lead).toBeLessThan(0);      // 가벼운 찌(4g) + 봉돌 8g — 봉돌이 앞
  });
  it('페더링하면 짧아진다 · 옆바람은 채비를 바람 아래로', () => {
    const drive = castDriveMs(CAST_FORMS.overhead.driveMs, 1), from = castTheta(spec, 1, 0);
    const run = (setup: CastSimSetup, feather: boolean): CastFlightSim => {
      const sim = new CastFlightSim(setup, from); let ms = 0;
      while (ms < swingReleaseAtMs(drive)) { ms += 1000 / 240; sim.stepSwing(swingThetaAt(spec, from, ms, drive), 1 / 240); }
      sim.release(); sim.feather = feather;
      for (let i = 0; i < 2400 && sim.phase === 'flight'; i++) { ms += 1000 / 240; sim.stepFlight(swingThetaAt(spec, from, Math.min(ms, swingTotalMs(drive)), drive), 1 / 240); }
      return sim;
    };
    const free = run(surfSetup(), false), fe = run(surfSetup(), true);
    expect(dist({ land: fe.landAt })).toBeLessThan(dist({ land: free.landAt }));
    const windy = run(surfSetup({ windMps: { x: 8, y: 0 } }), false);
    expect(windy.landAt![0]).toBeGreaterThan(free.landAt![0] + 1);
  });
  it('아주 가벼운 채비도 떨어진다 — 스풀 마찰은 줄이 풀려 나갈 때만(채비를 공중에 붙들지 않는다)', () => {
    for (const g of [0.5, 1, 2]) {
      const b = castBodyOf('sinker', g, 0);
      const r = cast(surfSetup({ main: b.main, dropM: b.dropM, rodLenM: 5.3, rodLoadMaxG: 15, lineDiaMm: lineDiaMmOf(1.5) }), 1);
      expect(r.land).not.toBeNull();
      expect(r.flightSec).toBeLessThan(5);
    }
  });
  it('베이트 릴로 가벼운 찌를 세게 던지면 백래시가 날 수 있다(스풀이 줄보다 빨리 돈다)', () => {
    const fs = castSpecFor(CAST_STYLES.float, 'overhead'), b = castBodyOf('float', 3, 8);
    const setup: CastSimSetup = { hand: [0, 0, 1.3], aim: { x: 0, y: -1 }, sideDeg: fs.sideDeg, rodLenM: 5.3, dropM: b.dropM, main: b.main, lead: b.lead, lineDiaMm: lineDiaMmOf(3), reel: 'bait', windMps: { x: 0, y: 0 }, rodLoadMaxG: 15, brake: 8 };
    const r = cast(setup, 1, 0, fs);
    expect(r.backlash).toBe(true);
  });
});
