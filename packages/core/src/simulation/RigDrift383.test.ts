/**
 * 383 — 물 흐름 장 · 채비 흘림 물리 시험.
 * 사용자 리포트: 대를 옆으로 끝까지 벌려도(밑걸림 아님) 장력이 걸리고 초릿대가 요동 · 빈 채비를 감으면 장력이 너무 크고 멈춰도 그대로 · 속조류 흘림이 없음.
 */
import { describe, expect, it } from 'vitest';
import { currentAt, seamAt, tideFlowFromLevels, regionTideFlowOf, driftBiteMult, windGust, windRodKg, type CurrentFieldSpec } from './CurrentField.js';
import { createRigDrift, stepRigDrift, rigSlackM, type DriftVec3, type RigDriftEnv, type RigDriftSpec, type RigDriftState } from './RigDrift.js';

/** 고정찌 — 찌 아래 길이가 늘 3m(줄을 끌지 않는다) · 유동찌는 아래 「유동찌」 묶음 */
const FLOAT: RigDriftSpec = { kind: 'float', lineDiaMm: 0.235, leaderM: 3, floatBuoyG: 3, floatMassG: 6, sinkerG: 2.8, baitG: 1, sliding: false };
const SLIDE: RigDriftSpec = { ...FLOAT, sliding: true };
const SINKER: RigDriftSpec = { kind: 'sinker', lineDiaMm: 0.33, leaderM: 1, sinkerG: 30, baitG: 3 };
const TIP = { x: 0, y: 3, z: 0 };

/** 바닥 8m · 동쪽(+x)으로 흐르는 물(1/7 거듭제곱) */
function env(cur: number, bed = -8): RigDriftEnv {
  return {
    surfaceY: () => 0, bottomY: () => bed,
    current: (_x, y) => ({ x: cur * Math.pow(Math.max(0.02, (y - bed) / -bed), 1 / 7), y: 0, z: 0 }),
    wind: { x: 0, y: 0, z: 0 },
  };
}

interface RunOpts { reel?: number; bail?: boolean; hold?: boolean }
/** sec초 돌리고 그동안 가장 큰 장력(kg) */
function run(s: RigDriftState, e: RigDriftEnv, sec: number, tip: DriftVec3 | ((t: number) => DriftVec3), o: RunOpts = {}): number {
  const dt = 1 / 60;
  let mx = 0;
  for (let t = 0; t < sec; t += dt) {
    stepRigDrift(s, e, dt, { tip: typeof tip === 'function' ? tip(t) : tip, reelMps: o.reel ?? 0, bailOpen: !!o.bail, holdLine: o.hold });
    mx = Math.max(mx, s.tensionKg);
  }
  return mx;
}
const end = (s: RigDriftState) => s.parts[s.iFloat >= 0 ? s.iFloat : s.iSinker]!;
const distXZ = (a: DriftVec3, b: DriftVec3) => Math.hypot(a.x - b.x, a.z - b.z);

describe('383 물 흐름 장', () => {
  it('예보 기울기 → 세기 0 ~ 1 · 밀물/썰물', () => {
    // 조차 2m · 가장 빠른 기울기 = π × 2 / 12.42 ≈ 0.506 m/h
    const max = tideFlowFromLevels(0, 0.506, 1, 2);
    expect(max.flow01).toBeGreaterThan(0.98);
    expect(max.flooding).toBe(true);
    const slackWater = tideFlowFromLevels(1.0, 1.0, 1, 2);
    expect(slackWater.flow01).toBe(0);
    const ebb = tideFlowFromLevels(1.0, 0.8, 1, 2);
    expect(ebb.flooding).toBe(false);
    expect(ebb.flow01).toBeGreaterThan(0.35);
    expect(ebb.flow01).toBeLessThan(0.45);
  });

  const field: CurrentFieldSpec = { flow01: 1, flooding: true, regionMaxMps: 0.6, floodBearingDeg: 90, windMps: 0, windToDeg: 0 };

  it('바닥으로 갈수록 약하다(1/7 — 바닥 위 10%에서 약 72%)', () => {
    const top = currentAt(field, 500, 500, 0, 0);
    const deep = currentAt(field, 500, 500, 9, 0);
    const r = Math.hypot(deep.x, deep.z) / Math.hypot(top.x, top.z);
    expect(r).toBeGreaterThan(0.69);
    expect(r).toBeLessThan(0.75);
  });

  it('같은 자리 · 같은 시각이면 같은 값 · 썰물은 거꾸로', () => {
    const a = currentAt(field, 12, 34, 2, 100), b = currentAt(field, 12, 34, 2, 100);
    expect(a).toEqual(b);
    const ebb = currentAt({ ...field, flooding: false }, 12, 34, 2, 100);
    expect(a.x * ebb.x + a.z * ebb.z).toBeLessThan(0);
  });

  it('해안 바로 앞은 해안선을 따라 흐르고 발 앞은 되돌이', () => {
    // 땅이 북쪽(방위 0) · 바깥 물은 북동쪽으로 → 해안 가까이는 동쪽으로 꺾임
    const f: CurrentFieldSpec = { ...field, floodBearingDeg: 45, shoreAt: (_x, z) => ({ distM: z, toLandDeg: 0 }) };
    const near = currentAt(f, 0, 8, 0, 0);
    const far = currentAt(f, 0, 300, 0, 0);
    // 땅 쪽(−z) 몫: 바깥은 크고 해안 가까이는 거의 없다
    expect(-far.z / Math.hypot(far.x, far.z)).toBeGreaterThan(0.5);
    expect(Math.abs(near.z) / Math.hypot(near.x, near.z)).toBeLessThan(0.45);
    expect(Math.hypot(near.x, near.z)).toBeLessThan(Math.hypot(far.x, far.z));
    const foot = currentAt(f, 0, 1, 0, 0);
    expect(foot.x).toBeLessThan(near.x);
    expect(seamAt(f, 0, 24)).toBeGreaterThan(0.5);
    expect(seamAt(f, 0, 80)).toBe(0);
  });

  it('흘림 입질 배율 — 조목 ×1.6 · 먼 본류 ×0.35 · 찌가 물과 같이 흐르면 ×1.2 · 끌리면 ×0.8', () => {
    const base = { seam: 0, shoreM: 30, speedMps: 0.2, slipMps: 0.1, floatRig: false };
    expect(driftBiteMult(base)).toBeCloseTo(1, 5);
    expect(driftBiteMult({ ...base, seam: 1 })).toBeCloseTo(1.6, 5);
    expect(driftBiteMult({ ...base, shoreM: 100, speedMps: 0.9 })).toBeCloseTo(0.35, 5);
    expect(driftBiteMult({ ...base, floatRig: true, slipMps: 0.02 })).toBeCloseTo(1.2, 5);
    expect(driftBiteMult({ ...base, floatRig: true, slipMps: 0.5 })).toBeCloseTo(0.8, 5);
  });

  it('돌풍 — 평균 1 언저리 · 최대 1.3 ~ 1.5 · 방향 ±18° 안 · 대에 거는 힘은 입질보다 작다', () => {
    let sum = 0, mx = 0, mn = 9, tmax = 0;
    for (let t = 0; t < 600; t += 0.1) { const g = windGust(t); sum += g.k; mx = Math.max(mx, g.k); mn = Math.min(mn, g.k); tmax = Math.max(tmax, Math.abs(g.turnDeg)); }
    expect(sum / 6000).toBeGreaterThan(0.95);
    expect(sum / 6000).toBeLessThan(1.05);
    expect(mx).toBeGreaterThan(1.3);
    expect(mx).toBeLessThanOrEqual(1.5);
    expect(mn).toBeGreaterThanOrEqual(0.45);
    expect(tmax).toBeLessThanOrEqual(18);
    expect(windRodKg(10)).toBeLessThan(0.12);
    expect(windRodKg(6)).toBeGreaterThan(0.02);
  });

  it('지역 어림 — 서해가 동해보다 세다', () => {
    expect(regionTideFlowOf('taean_anheung').maxMps).toBeGreaterThan(regionTideFlowOf('gangwon_sokcho').maxMps);
  });
});

describe('383 채비 흘림 물리', () => {
  it('찌 채비 — 가라앉고 나면 장력은 거의 0', () => {
    const e = env(0.05);
    const s = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -30 }, e, 2);
    run(s, e, 10, TIP);
    expect(s.settled).toBe(true);
    expect(s.tensionKg).toBeLessThan(0.01);
    expect(s.parts[s.iSinker]!.y).toBeLessThan(-2.5);
  });

  it('빈 채비 감기는 가볍고(수십 g), 멈추면 장력이 풀리며 봉돌이 다시 가라앉는다', () => {
    const e = env(0.05);
    const s = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -30 }, e, 2);
    run(s, e, 10, TIP);
    const reelMax = run(s, e, 4, TIP, { reel: 0.8 });
    expect(reelMax).toBeGreaterThan(0.01);
    expect(reelMax).toBeLessThan(0.2);
    const sinkY = s.parts[s.iSinker]!.y;
    run(s, e, 3, TIP);
    expect(s.tensionKg).toBeLessThan(reelMax * 0.3);
    expect(s.parts[s.iSinker]!.y).toBeLessThan(sinkY);
  });

  it('대를 옆으로 끝까지 벌려도 장력은 잠깐 · 가볍고, 채비는 대 끝 쪽으로 조금 끌려온다', () => {
    const e = env(0.05);
    const s = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -30 }, e, 2);
    run(s, e, 10, TIP);
    const left = (t: number) => ({ x: -3.2 * Math.min(1, t), y: 3, z: 1.2 * Math.min(1, t) });
    const before = distXZ(end(s), left(1));
    const swingMax = run(s, e, 1, left);
    expect(swingMax).toBeLessThan(0.15);
    run(s, e, 4, left(1));
    expect(s.tensionKg).toBeLessThan(0.01);
    const after = distXZ(end(s), left(1));
    expect(after).toBeLessThan(before);
    expect(before - after).toBeLessThan(3);   // 「아주 미미하게」 — 대 끝이 옮긴 만큼 다 끌려오지 않는다
  });

  it('원투 봉돌 — 바닥에서 감으면 바닥 마찰만큼, 멈추면 풀린다', () => {
    const e = env(0.15);
    const s = createRigDrift(SINKER, TIP, { x: 0, y: 0, z: -50 }, e, 3);
    run(s, e, 15, TIP);
    expect(s.settled).toBe(true);
    const reelMax = run(s, e, 4, TIP, { reel: 0.8 });
    expect(reelMax).toBeGreaterThan(0.01);
    expect(reelMax).toBeLessThan(0.2);
    run(s, e, 4, TIP);
    expect(s.tensionKg).toBeLessThan(reelMax * 0.3);
  });

  it('베일을 열면 물살 따라 흘러가고(줄이 풀림), 닫거나 뒷줄을 잡으면 찌가 멈추고 미끼가 앞선다', () => {
    const e = env(0.3);
    const open = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -20 }, e, 1);
    run(open, e, 8, TIP);
    const x0 = end(open).x, out0 = open.lineOut;
    run(open, e, 10, TIP, { bail: true });
    expect(end(open).x - x0).toBeGreaterThan(1.5);
    expect(open.lineOut).toBeGreaterThan(out0 + 0.5);
    expect(open.tensionKg).toBeLessThan(0.03);
    const slipOpen = open.baitSlipMps;
    expect(slipOpen).toBeLessThan(0.08);   // 베일을 열면 미끼가 물과 함께 흐른다(자연스러운 흘림)

    const held = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -20 }, e, 1);
    run(held, e, 8, TIP);
    const out1 = held.lineOut;
    run(held, e, 10, TIP, { bail: true, hold: true });
    expect(held.lineOut).toBeCloseTo(out1, 5);
    expect(held.baitSlipMps).toBeGreaterThan(slipOpen);
  });

  it('팽팽한 줄로 감으면 채비가 퍽-퍽 튀지 않고 고르게 끌려온다(프레임 빠르기와 상관없이)', () => {
    for (const dt of [1 / 60, 1 / 30, 1 / 20]) {
      const e = env(0.05, -10);
      const tip = { x: 0, y: 7, z: 0 };
      const s = createRigDrift(FLOAT, tip, { x: 0, y: 0, z: -25 }, e, 2);
      for (let t = 0; t < 10; t += dt) stepRigDrift(s, e, dt, { tip, reelMps: 0, bailOpen: false });
      const sp: number[] = [];
      let prev = end(s).z;
      for (let t = 0; t < 6; t += dt) {
        stepRigDrift(s, e, dt, { tip, reelMps: 1.2, bailOpen: false });
        if (t > 4) sp.push((end(s).z - prev) / dt);
        prev = end(s).z;
      }
      const m = sp.reduce((a, b) => a + b, 0) / sp.length;
      const sd = Math.sqrt(sp.reduce((a, b) => a + (b - m) ** 2, 0) / sp.length);
      expect(m).toBeGreaterThan(1.0);
      expect(sd / m).toBeLessThan(0.2);
      expect(Math.min(...sp)).toBeGreaterThan(0.5);
    }
  });

  it('줄은 늘어나지 않는다(감는 중에도 여유가 크게 음수가 되지 않음)', () => {
    const e = env(0.1);
    const s = createRigDrift(SINKER, TIP, { x: 0, y: 0, z: -40 }, e, 2);
    run(s, e, 10, TIP);
    for (let i = 0; i < 60 * 3; i++) {
      stepRigDrift(s, e, 1 / 60, { tip: TIP, reelMps: 1.2, bailOpen: false });
      expect(rigSlackM(s)).toBeGreaterThan(-0.25);
    }
  });
});

/** 줄 배(m) — 원줄 쉬는 길이 − 대 끝 ~ 찌 곧은 거리 */
const bellyM = (s: RigDriftState) => { const t = s.parts[0]!, f = s.parts[s.iFloat]!; return s.lineOut - Math.hypot(f.x - t.x, f.y - t.y, f.z - t.z); };

describe('383 유동찌 — 봉돌 무게가 줄을 끌어 편다', () => {
  it('베일을 연 채(착수 뒤 기본)면 10초 안에 찌멈춤 깊이까지 내려간다(줄은 스풀에서 — 찌는 그 자리 · 줄 배는 남는다)', () => {
    const e = env(0.05);
    const s = createRigDrift(SLIDE, TIP, { x: 0, y: 0, z: -30 }, e, 2);
    expect(s.slideLen).toBeLessThan(0.3);
    run(s, e, 10, TIP, { bail: true });
    expect(s.slideLen).toBeCloseTo(3, 3);
    expect(s.settled).toBe(true);
    expect(s.tensionKg).toBeLessThan(0.01);
    expect(Math.abs(end(s).z + 30)).toBeLessThan(0.3);
  });

  it('베일을 닫거나 뒷줄을 잡으면 봉돌이 수면의 줄 배부터 끌어 편다(고정찌보다 줄 배가 작다)', () => {
    const e = env(0.05);
    const fix = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -30 }, e, 2.5);
    run(fix, e, 30, TIP);
    for (const o of [{}, { bail: true, hold: true }] as RunOpts[]) {
      const s = createRigDrift(SLIDE, TIP, { x: 0, y: 0, z: -30 }, e, 2.5);
      const mx = run(s, e, 30, TIP, o);
      expect(s.slideLen).toBeCloseTo(3, 3);
      expect(bellyM(s)).toBeLessThan(bellyM(fix) * 0.6);
      expect(end(s).z + 30).toBeLessThan(3);   // 찌는 대 쪽으로 조금 끌려온다
      expect(mx).toBeLessThan(0.01);   // 봉돌 순무게(2.5g) 언저리
    }
  });

  it('감으면 줄 배를 먼저 감고, 줄이 펴지면 줄이 찌를 거슬러 올라 봉돌이 찌 밑으로 온다 · 멈춰 베일을 열면 다시 내려간다', () => {
    const e = env(0.05);
    const s = createRigDrift(SLIDE, TIP, { x: 0, y: 0, z: -30 }, e, 2);
    run(s, e, 10, TIP, { bail: true });
    const b0 = bellyM(s), z0 = end(s).z;
    run(s, e, 1, TIP, { reel: 0.8 });
    expect(s.slideLen).toBeCloseTo(3, 3);   // 아직 줄 배를 감는 중
    expect(bellyM(s)).toBeLessThan(b0);
    const reelMax = run(s, e, 7, TIP, { reel: 0.8 });
    expect(s.slideLen).toBeLessThan(0.5);
    expect(end(s).z - z0).toBeLessThan(2);   // 찌보다 봉돌이 먼저 올라온다
    expect(reelMax).toBeLessThan(0.2);
    run(s, e, 10, TIP, { bail: true });
    expect(s.slideLen).toBeCloseTo(3, 3);
  });

  it('고정찌는 줄을 끌지 않는다(찌 아래 길이 그대로 · 베일을 닫으면 원줄 길이도 그대로)', () => {
    const e = env(0.05);
    const s = createRigDrift(FLOAT, TIP, { x: 0, y: 0, z: -30 }, e, 2);
    const out0 = s.lineOut;
    run(s, e, 10, TIP);
    expect(s.slideLen).toBe(3);
    expect(s.lineOut).toBeCloseTo(out0, 6);
  });
});
