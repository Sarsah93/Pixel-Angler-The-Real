import { describe, expect, it } from 'vitest';
import { CAST_FORMS, CAST_STYLES, castSpecFor, chargePowerAt, evaluateCastTrigger, leaderNeedKg, swingReleaseAtMs, swingThetaAt, swingTotalMs, threeQuarterSkill, type CastTriggerInput } from './CastRelease.js';

const base = (o: Partial<CastTriggerInput> = {}): CastTriggerInput => ({
  spec: castSpecFor(CAST_STYLES.surf, 'overhead'), form: 'overhead', releaseDtMs: 0, power: 0.7,
  reel: 'spin', naturalBait: false, windup: 0, obstacleBehind: false, skill: 0, sinkerG: 11, lineKg: 10, rand: () => 0.99, ...o,
});

describe('371 던지기 — 자세 · 방아쇠', () => {
  it('힘은 한 번 차오르고 넘치지 않는다(왕복 없음)', () => {
    expect(chargePowerAt(0)).toBe(0);
    expect(chargePowerAt(550)).toBeGreaterThan(0.6);
    expect(chargePowerAt(1100)).toBe(1);
    expect(chargePowerAt(5000)).toBe(1);
  });
  it('창 안에서 놓으면 정투 · 산포 절반', () => {
    const r = evaluateCastTrigger(base());
    expect(r.onTarget).toBe(true);
    expect(r.scatterMult).toBe(0.5);
    expect(r.flaw).toBe('none');
  });
  it('일찍 놓으면 높게 · 짧게, 늦게 놓으면 낮게 · 짧게', () => {
    const early = evaluateCastTrigger(base({ releaseDtMs: -150 }));
    const late = evaluateCastTrigger(base({ releaseDtMs: 120 }));
    expect(early.loftMult).toBeGreaterThan(1);
    expect(late.loftMult).toBeLessThan(1);
    expect(early.powerMult).toBeLessThan(1);
    expect(late.powerMult).toBeLessThan(1);
  });
  it('끝까지 놓지 않으면 앞에 처박힌다', () => {
    const r = evaluateCastTrigger(base({ releaseDtMs: null }));
    expect(r.flaw).toBe('short');
  });
  it('쓰리쿼터 — 숙련만큼 멀리 · 공간 · 힘줄 규칙', () => {
    const spec = castSpecFor(CAST_STYLES.surf, 'threequarter');
    expect(spec.sideDeg).toBeGreaterThanOrEqual(CAST_FORMS.threequarter.sideDeg);
    const novice = evaluateCastTrigger(base({ form: 'threequarter', spec, skill: 0 }));
    const pro = evaluateCastTrigger(base({ form: 'threequarter', spec, skill: threeQuarterSkill(400) }));
    expect(pro.distMult).toBeCloseTo(1.3, 5);
    expect(novice.distMult).toBeCloseTo(1, 5);
    expect(CAST_FORMS.threequarter.spaceM).toBeGreaterThan(0);
    expect(leaderNeedKg(113, 'threequarter')).toBeGreaterThan(leaderNeedKg(113, 'overhead'));
  });
  it('약한 원줄 + 무거운 봉돌 — 쓰리쿼터에서 끊김(크랙오프)', () => {
    const spec = castSpecFor(CAST_STYLES.surf, 'threequarter');
    const r = evaluateCastTrigger(base({ form: 'threequarter', spec, sinkerG: 113, lineKg: 6, power: 1, rand: () => 0.01 }));
    expect(r.flaw).toBe('crackoff');
  });
  it('371(2) 채찍 곡선 — 멈칫 · 놓는 순간 가장 빠름 · 끝에서 탁 멈춤 · 판정은 시간', () => {
    const spec = castSpecFor(CAST_STYLES.surf, 'overhead'), D = CAST_FORMS.overhead.driveMs, from = 160;
    const rel = swingReleaseAtMs(D);
    expect(swingThetaAt(spec, from, rel, D)).toBeCloseTo(spec.thetaRelease, 5);
    expect(swingThetaAt(spec, from, swingTotalMs(D), D)).toBeCloseTo(spec.thetaFollow, 5);
    expect(swingThetaAt(spec, from, 60, D)).toBeGreaterThan(from);   // 멈칫하며 조금 더 젖혀짐
    const early = Math.abs(swingThetaAt(spec, from, rel - 200, D) - swingThetaAt(spec, from, rel - 190, D));
    const late = Math.abs(swingThetaAt(spec, from, rel - 10, D) - swingThetaAt(spec, from, rel, D));
    expect(late).toBeGreaterThan(early * 3);
    expect(evaluateCastTrigger(base({ releaseDtMs: 60 })).onTarget).toBe(true);
    expect(evaluateCastTrigger(base({ releaseDtMs: 90 })).onTarget).toBe(false);
  });
});
