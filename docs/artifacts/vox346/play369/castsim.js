var CASTSIM = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // ../../../tmp/castsim-cI8Kto/entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    CAST_FORMS: () => CAST_FORMS,
    CAST_STYLES: () => CAST_STYLES,
    CAST_WINDOW_ASSIST: () => CAST_WINDOW_ASSIST,
    CHUM_SYNC_GLOW: () => CHUM_SYNC_GLOW,
    CastFlightSim: () => CastFlightSim,
    DRAG_ADVISED_LINE_FRAC: () => DRAG_ADVISED_LINE_FRAC,
    DRAG_NOTCHES: () => DRAG_NOTCHES,
    FightingPhase: () => FightingPhase,
    FishFatigueModel: () => FishFatigueModel,
    assistedReleaseOff: () => assistedReleaseOff,
    castBodyOf: () => castBodyOf,
    castDriveMs: () => castDriveMs,
    castLandingSteps: () => castLandingSteps,
    castReleaseVelocity: () => castReleaseVelocity,
    castSpecFor: () => castSpecFor,
    castSwungTo: () => castSwungTo,
    castTheta: () => castTheta,
    castTimingSteps: () => castTimingSteps,
    castWindowMs: () => castWindowMs,
    chargePowerAt: () => chargePowerAt,
    chumAlpha01: () => chumAlpha01,
    chumChargeOf: () => chumChargeOf,
    chumParcelFromPiece: () => chumParcelFromPiece,
    chumScoopSpec: () => chumScoopSpec,
    chumThrowDistance: () => chumThrowDistance,
    chumThrowPlan: () => chumThrowPlan,
    createChumParcel: () => createChumParcel,
    createRigDrift: () => createRigDrift,
    currentAt: () => currentAt,
    defaultDragNotch: () => defaultDragNotch,
    dragBandOf: () => dragBandOf,
    dragKgAtNotch: () => dragKgAtNotch,
    dragNotchForLineFrac: () => dragNotchForLineFrac,
    driftBiteMult: () => driftBiteMult,
    evaluateCastTrigger: () => evaluateCastTrigger,
    hooksetDragMult: () => hooksetDragMult,
    isChumExpired: () => isChumExpired,
    lineDiaMmOf: () => lineDiaMmOf,
    mainLength: () => mainLength,
    maxChumSync: () => maxChumSync,
    newZakoSwarm: () => newZakoSwarm,
    regionTideFlowOf: () => regionTideFlowOf,
    rigSlackM: () => rigSlackM,
    seamAt: () => seamAt,
    stepChum: () => stepChum,
    stepRigDrift: () => stepRigDrift,
    stepZakoSwarm: () => stepZakoSwarm,
    swingReleaseAtMs: () => swingReleaseAtMs,
    swingThetaAt: () => swingThetaAt,
    swingTotalMs: () => swingTotalMs,
    threeQuarterSkill: () => threeQuarterSkill,
    tideFlowFromLevels: () => tideFlowFromLevels,
    windGust: () => windGust,
    windRodKg: () => windRodKg,
    zakoPresence: () => zakoPresence,
    zakoStealHazard: () => zakoStealHazard
  });

  // packages/core/src/simulation/CastRelease.ts
  var CAST_STYLES = {
    // 371(5) 찌는 낮게(꼭대기 6 ~ 12m — 옛 100°는 18m로 떠 오래 머물렀다 · 살짝 누르면 3m · 힘껏 41m)
    // 371(4) 놓기 좋은 순간(thetaRelease)은 던지기 물리(`CastFlightSim`)가 가장 멀리 보내는 대 각도 — 대가 줄 힘으로 휘었다 풀리며 끝이 위로 튀어 채비가 30 ~ 40°로 뜬다
    float: { thetaRest: 85, thetaBack: 140, thetaRelease: 78, thetaFollow: 30, swingMs: 320, sideDeg: 14, loft: 1.3, targetHalf: 0.1 },
    surf: { thetaRest: 115, thetaBack: 172, thetaRelease: 105, thetaFollow: 18, swingMs: 260, sideDeg: 8, loft: 0.82, targetHalf: 0.1 },
    lure: { thetaRest: 115, thetaBack: 150, thetaRelease: 105, thetaFollow: 12, swingMs: 170, sideDeg: 34, loft: 0.78, targetHalf: 0.06 },
    egi: { thetaRest: 110, thetaBack: 150, thetaRelease: 100, thetaFollow: 14, swingMs: 190, sideDeg: 22, loft: 0.86, targetHalf: 0.065 }
  };
  var CAST_WINDUP_DEG = 18;
  function castTheta(spec, power, windup = 0) {
    const p = Math.max(0, Math.min(1, power));
    return spec.thetaRest + (spec.thetaBack - spec.thetaRest) * p + CAST_WINDUP_DEG * Math.max(0, Math.min(1, windup));
  }
  var CAST_FORMS = {
    overhead: { sideDeg: 6, thetaBack: 165, windowDeg: 12, windowMs: 70, driveMs: 280, distMax: 1, driftK: 0.3, spaceM: 0, leaderExtraLb: 0 },
    threequarter: { sideDeg: 42, thetaBack: 200, windowDeg: 9, windowMs: 55, driveMs: 330, distMax: 1.3, driftK: 1, spaceM: 2.5, leaderExtraLb: 10 }
  };
  var CAST_TRIGGER_SWING_MS = 720;
  var CAST_FILL_MS = 1100;
  var CAST_HOLD_MS = 90;
  var CAST_FOLLOW_MS = 170;
  var HOLD_EXTRA_DEG = 5;
  function castDriveMs(driveMs, power) {
    const q = 1 - Math.max(0, Math.min(1, power));
    return driveMs * (1 + 2.2 * q * q);
  }
  function swingTotalMs(driveMs) {
    return CAST_HOLD_MS + driveMs + CAST_FOLLOW_MS + CAST_SETTLE_MS;
  }
  var CAST_SETTLE_MS = 220;
  function swingReleaseAtMs(driveMs) {
    return CAST_HOLD_MS + driveMs;
  }
  function swingThetaAt(spec, fromTheta, ms, driveMs) {
    const top = fromTheta + HOLD_EXTRA_DEG;
    if (ms <= CAST_HOLD_MS) {
      const k = Math.max(0, ms) / CAST_HOLD_MS;
      return fromTheta + HOLD_EXTRA_DEG * (1 - (1 - k) * (1 - k));
    }
    const t = ms - CAST_HOLD_MS;
    if (t <= driveMs) {
      const u = t / driveMs;
      return top + (spec.thetaRelease - top) * Math.pow(u, 2.2);
    }
    const w0 = (spec.thetaRelease - top) * 2.2 / driveMs, gap = spec.thetaFollow - spec.thetaRelease;
    const T = w0 !== 0 && gap / w0 > 0 ? Math.min(CAST_FOLLOW_MS, 2 * gap / w0) : CAST_FOLLOW_MS;
    const t2 = t - driveMs;
    if (t2 <= T) return spec.thetaRelease + w0 * (t2 - t2 * t2 / (2 * T));
    const th1 = spec.thetaRelease + w0 * T / 2;
    const v = Math.min(1, (t2 - T) / CAST_SETTLE_MS), e = v * v * (3 - 2 * v);
    return th1 + (spec.thetaFollow - th1) * e;
  }
  function castSpecFor(style, form) {
    const f = CAST_FORMS[form];
    return {
      ...style,
      sideDeg: form === "threequarter" ? Math.max(style.sideDeg, f.sideDeg) : Math.min(style.sideDeg, f.sideDeg),
      thetaBack: form === "threequarter" ? Math.max(style.thetaBack, f.thetaBack) : Math.min(style.thetaBack, f.thetaBack),
      swingMs: Math.max(CAST_TRIGGER_SWING_MS, style.swingMs)
    };
  }
  function chargePowerAt(heldMs, fillMs = CAST_FILL_MS) {
    const k = Math.max(0, Math.min(1, heldMs / fillMs));
    return 1 - (1 - k) * (1 - k);
  }
  function threeQuarterSkill(throws) {
    return Math.max(0, Math.min(1, throws / 200));
  }
  function leaderNeedKg(sinkerG, form) {
    const lb = sinkerG / 28.35 * 10 + CAST_FORMS[form].leaderExtraLb;
    return lb * 0.4536;
  }
  function evaluateCastTrigger(inp) {
    const f = CAST_FORMS[inp.form], r = inp.rand;
    const err = inp.releaseDtMs === null ? -3 : -inp.releaseDtMs / (inp.windowMs ?? f.windowMs);
    const miss = Math.max(0, Math.abs(err) - 1);
    const onTarget = miss === 0;
    const dist = 1 + (f.distMax - 1) * inp.skill * (onTarget ? 1 : Math.max(0, 1 - miss));
    const res = {
      onTarget,
      miss,
      over: err < 0,
      flaw: "none",
      driftDeg: 0,
      err,
      distMult: dist,
      powerMult: Math.max(0.35, 1 - 0.18 * miss * miss),
      scatterMult: onTarget ? 0.5 : 1 + miss * 0.8,
      loftMult: Math.max(0.45, Math.min(1.8, 1 + 0.22 * err))
    };
    if (inp.obstacleBehind && inp.windup > 0.35 && r() < 0.35 * inp.windup) {
      res.flaw = "snag";
      res.powerMult = 0;
      return res;
    }
    if (inp.lineKg !== null && inp.sinkerG >= 20) {
      const need = leaderNeedKg(inp.sinkerG, inp.form), short = need > 0 ? 1 - inp.lineKg / need : 0;
      if (short > 0 && r() < Math.min(0.6, short * (inp.form === "threequarter" ? 0.9 : 0.4)) * (0.4 + 0.6 * inp.power)) {
        res.flaw = "crackoff";
        res.powerMult = 0;
        return res;
      }
    }
    if (!onTarget) res.driftDeg = (r() < 0.5 ? -1 : 1) * Math.min(22, miss * 10 * f.driftK + (inp.form === "threequarter" ? 2 : 0));
    else if (inp.form === "threequarter" && inp.skill < 1) res.driftDeg = (r() < 0.5 ? -1 : 1) * (1 - inp.skill) * 4 * r();
    if (inp.releaseDtMs === null || err < -2.2) {
      res.flaw = "short";
      res.powerMult = Math.min(res.powerMult, 0.3);
      res.loftMult = 0.45;
      return res;
    }
    if (inp.reel === "bait" && inp.power > 0.85 && miss > 0.8 && r() < Math.min(0.4, (miss - 0.8) * 0.8)) {
      res.flaw = "backlash";
      res.powerMult = 0.22;
      return res;
    }
    if (miss > 1.2 && r() < Math.min(0.2, (miss - 1.2) * 0.25)) {
      res.flaw = "tangle";
      res.powerMult = 0.25;
      return res;
    }
    if (inp.naturalBait && inp.power > 0.85 && miss > 0.6 && r() < 0.08) res.flaw = "bait_off";
    return res;
  }
  function castWindowMs(form, throws) {
    const f = CAST_FORMS[form], k = Math.max(0, Math.min(1, throws / 200));
    return f.windowMs + 50 * (1 - k);
  }

  // packages/core/src/simulation/CastFlightSim.ts
  var G = 9.81;
  var RHO_AIR = 1.2;
  var CD_LINE = 0.3;
  var LINE_NODES = 18;
  var CAST_ARM_M = 0.35;
  var ROD_SEGS = 5;
  var ROD_MASS_SHARE = [0.32, 0.25, 0.19, 0.14, 0.1];
  var ROD_TAPER = 0.7;
  var SUB_DT = 1 / 480;
  var SPOOL_T = { spinning: 8e-3, bait: 0.05 };
  var FEATHER_T = 0.35;
  var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  var scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  var len = (a) => Math.hypot(a[0], a[1], a[2]);
  function castRodDir(aim, thetaDeg, sideDeg) {
    const th = thetaDeg * Math.PI / 180, sd = sideDeg * Math.PI / 180, rx = -aim.y, ry = aim.x;
    const c = Math.cos(th), s = Math.sin(th);
    let X = c * aim.x, Y = c * aim.y, Z = s;
    X = X * Math.cos(sd) + rx * Math.sin(sd);
    Y = Y * Math.cos(sd) + ry * Math.sin(sd);
    Z *= Math.cos(sd);
    const l = Math.hypot(X, Y, Z) || 1;
    return [X / l, Y / l, Z / l];
  }
  function dragAcc(b, wind) {
    const rv = sub(b.v, wind), s = len(rv);
    if (s < 1e-6) return [0, 0, 0];
    return scl(rv, -0.5 * RHO_AIR * b.cda * s / b.m);
  }
  function rope(a, b, r, aFixed, mA = 1, taut = false) {
    const d = sub(b.p, a.p), l = len(d);
    if (l < 1e-9 || l <= r && !taut) return 0;
    if (taut && aFixed && l < r) {
      const n0 = scl(d, 1 / l);
      b.p = add(a.p, scl(n0, r));
      const vr0 = dot(sub(b.v, a.v), n0);
      if (vr0 < 0) b.v = sub(b.v, scl(n0, vr0));
      return 0;
    }
    const n = scl(d, 1 / l), over = l - r;
    if (aFixed) {
      b.p = sub(b.p, scl(n, over));
      const vr2 = dot(sub(b.v, a.v), n);
      if (vr2 > 0) b.v = sub(b.v, scl(n, vr2));
      return Math.max(0, vr2);
    }
    const wa = 1 / mA, wb = 1 / b.m, ws = wa + wb;
    a.p = add(a.p, scl(n, over * wa / ws));
    b.p = sub(b.p, scl(n, over * wb / ws));
    const vr = dot(sub(b.v, a.v), n);
    if (vr > 0 || taut) {
      a.v = add(a.v, scl(n, vr * wa / ws));
      b.v = sub(b.v, scl(n, vr * wb / ws));
    }
    return 0;
  }
  var CastFlightSim = class {
    constructor(setup, theta0) {
      __publicField(this, "setup");
      __publicField(this, "phase", "swing");
      /** 대 끝(m) · 속도 */
      __publicField(this, "tip");
      __publicField(this, "tipV", [0, 0, 0]);
      /** 대 휨(도 — 손잡이 마디와 초릿대 마디 사이 · +는 휘두름의 뒤) */
      __publicField(this, "bendDeg", 0);
      /** 대 마디 자리(손 → 끝) — 그림이 그대로 쓸 수 있다 */
      __publicField(this, "rodNodes", []);
      __publicField(this, "rodPrev", []);
      __publicField(this, "segLen");
      __publicField(this, "segMass");
      __publicField(this, "segStiff");
      __publicField(this, "theta", 0);
      /** 날 때 줄이 대 끝을 당기는 힘(N 벡터) */
      __publicField(this, "tipPull", [0, 0, 0]);
      /** 휘두를 때 채비가 대 끝을 당기는 힘(N 벡터) */
      __publicField(this, "swingPull", [0, 0, 0]);
      /** 줄에 묶인 몸(찌 · 봉돌 · 루어) · 찌 아래 봉돌(찌 채비) */
      __publicField(this, "A");
      __publicField(this, "B");
      /** 풀려 나간 줄(m) */
      __publicField(this, "lineOut", 0);
      /** 371(5) 줄 마디가 마지막으로 깔린 길이(이보다 늘면 대 끝에서 새 줄이 나온다) */
      __publicField(this, "lineLaid", 0);
      /** 줄 마디(대 끝 → A) — 놓은 뒤 */
      __publicField(this, "nodes", []);
      __publicField(this, "nodesPrev", []);
      /** 371(5) 미리보기 계산 — 놓은 뒤 대 마디를 돌리지 않는다 */
      __publicField(this, "lite", false);
      /** 페더링 중(손가락으로 스풀을 누름) */
      __publicField(this, "feather", false);
      /** 베이트 — 스풀이 내는 줄 속도 · 남은 줄 · 백래시 */
      __publicField(this, "spoolV", 0);
      __publicField(this, "overrunM", 0);
      __publicField(this, "backlash", false);
      /** 찌 채비 엉킴(봉돌이 찌 뒤에 처져 느슨한 시간) */
      __publicField(this, "tangleSec", 0);
      __publicField(this, "tangled", false);
      /** 비행 시간 · 착수 자리 · 줄이 다 내려앉은 시각 */
      __publicField(this, "flightSec", 0);
      __publicField(this, "landAt", null);
      __publicField(this, "lineSettledSec", null);
      __publicField(this, "wind");
      this.setup = setup;
      this.wind = [setup.windMps.x, setup.windMps.y, 0];
      const L = setup.rodLenM, rodKg = 0.06 * L;
      this.segLen = [0.3 * L + CAST_ARM_M, ...Array.from({ length: ROD_SEGS }, () => 0.7 * L / ROD_SEGS)];
      this.segMass = [0, ...ROD_MASS_SHARE.map((k) => k * rodKg)];
      const s0 = Math.max(0.2, Math.min(0.85, 0.5 * Math.pow(Math.max(1, setup.rodLoadMaxG) / 40, 0.3)));
      this.segStiff = Array.from({ length: ROD_SEGS }, (_, j) => s0 * Math.pow(ROD_TAPER, j));
      this.theta = theta0;
      const d0 = castRodDir(setup.aim, theta0, setup.sideDeg);
      let p = [...setup.hand];
      this.rodNodes = [p];
      for (const l of this.segLen) {
        p = add(p, scl(d0, l));
        this.rodNodes.push(p);
      }
      this.rodPrev = this.rodNodes.map((q) => [...q]);
      this.tip = [...this.rodNodes[this.rodNodes.length - 1]];
      this.A = { p: add(this.tip, [0, 0, -setup.dropM]), v: [0, 0, 0], m: setup.main.massKg, cda: setup.main.cdaM2 };
      this.B = setup.lead ? { p: add(this.A.p, [0, 0, -setup.lead.lenM]), v: [0, 0, 0], m: setup.lead.massKg, cda: setup.lead.cdaM2 } : null;
      for (let i = 0; i < 4; i++) {
        for (let k = 0; k < 36; k++) this.stepSwing(theta0, 1 / 240);
        this.A.v = [0, 0, 0];
        if (this.B) this.B.v = [0, 0, 0];
        this.rodPrev = this.rodNodes.map((q) => [...q]);
      }
      this.tipV = [0, 0, 0];
    }
    /** 대 사슬 한 걸음 — 손잡이 마디는 대 각도대로(손이 움직인다) · 위 마디는 무게 · 관성 · 굽힘 강성 · 줄 힘 */
    stepRod(theta, dt, pull) {
      const N = this.rodNodes.length - 1, damp = Math.exp(-1.5 * dt);
      const d0 = castRodDir(this.setup.aim, theta, this.setup.sideDeg);
      this.rodNodes[1] = add(this.rodNodes[0], scl(d0, this.segLen[0]));
      this.rodPrev[1] = [...this.rodNodes[1]];
      for (let i = 2; i <= N; i++) {
        const p = this.rodNodes[i], q = this.rodPrev[i];
        let acc = [0, 0, -G];
        if (i === N && pull) acc = add(acc, scl(pull, 1 / this.segMass[N - 1]));
        this.rodPrev[i] = p;
        this.rodNodes[i] = add(p, add(scl(sub(p, q), damp), scl(acc, dt * dt)));
      }
      this.solveRod();
      this.theta = theta;
    }
    /** 마디 길이 · 굽힘(앞 마디 방향으로 곧게 — 아랫마디일수록 강하게) */
    solveRod() {
      const N = this.rodNodes.length - 1;
      for (let it = 0; it < 8; it++) {
        for (let j = 1; j < N; j++) {
          const a = this.rodNodes[j - 1], b = this.rodNodes[j], c = this.rodNodes[j + 1];
          const dir = sub(b, a), dl = len(dir) || 1, want = add(b, scl(dir, this.segLen[j] / dl));
          this.rodNodes[j + 1] = add(c, scl(sub(want, c), this.segStiff[j - 1]));
        }
        for (let j = 1; j < N; j++) {
          const a = this.rodNodes[j], b = this.rodNodes[j + 1], d = sub(b, a), l = len(d) || 1;
          const fix = scl(d, (l - this.segLen[j]) / l);
          if (j === 1) this.rodNodes[j + 1] = sub(b, fix);
          else {
            this.rodNodes[j] = add(a, scl(fix, 0.5));
            this.rodNodes[j + 1] = sub(b, scl(fix, 0.5));
          }
        }
      }
    }
    syncTip(dt) {
      const N = this.rodNodes.length - 1, t = this.rodNodes[N];
      const v = scl(sub(t, this.tip), 1 / dt), k = Math.min(1, dt * 120);
      this.tipV = add(this.tipV, scl(sub(v, this.tipV), k));
      this.tip = [...t];
      const b = sub(this.rodNodes[1], this.rodNodes[0]), e = sub(t, this.rodNodes[N - 1]);
      const cosA = dot(b, e) / ((len(b) || 1) * (len(e) || 1)), ang = Math.acos(Math.max(-1, Math.min(1, cosA))) * 180 / Math.PI;
      const back = sub(castRodDir(this.setup.aim, this.theta + 5, this.setup.sideDeg), castRodDir(this.setup.aim, this.theta, this.setup.sideDeg));
      this.bendDeg = dot(sub(scl(e, 1 / (len(e) || 1)), scl(b, 1 / (len(b) || 1))), back) >= 0 ? ang : -ang;
    }
    integrate(b, dt, extra = [0, 0, 0]) {
      const a = add(add(dragAcc(b, this.wind), [0, 0, -G]), extra);
      b.v = add(b.v, scl(a, dt));
      b.p = add(b.p, scl(b.v, dt));
    }
    /** 휘두름 한 걸음 — θ(도)는 씬이 `swingThetaAt`으로 준다(안에서 1/480초로 나눠 돈다) */
    stepSwing(theta, dt) {
      if (dt <= 0) return;
      const n = Math.max(1, Math.ceil(dt / SUB_DT)), h = dt / n, th0 = this.theta;
      for (let k = 1; k <= n; k++) {
        this.stepRod(th0 + (theta - th0) * k / n, h, this.swingPull);
        this.integrate(this.A, h);
        if (this.B) this.integrate(this.B, h);
        const N = this.rodNodes.length - 1, tipNow = { p: this.rodNodes[N], v: this.tipV };
        let taken = 0;
        for (let it = 0; it < 3; it++) {
          taken += rope(tipNow, this.A, this.setup.dropM, true, 1, true);
          if (this.B && this.setup.lead) rope(this.A, this.B, this.setup.lead.lenM, false, this.A.m);
        }
        const toA = sub(this.A.p, tipNow.p), la = len(toA) || 1, mR = this.A.m + (this.B ? this.B.m : 0);
        const F = Math.min(400, mR * taken / h + mR * G * 0.2);
        this.swingPull = scl(toA, F / la);
        this.syncTip(h);
        for (const b of [this.A, this.B]) if (b && b.p[2] < 0.02) {
          b.p[2] = 0.02;
          if (b.v[2] < 0) b.v[2] = 0;
        }
      }
    }
    /** 놓음 — 채비는 지금 자리 · 지금 속도 그대로 난다. 줄 마디를 대 끝 → 채비에 깐다 */
    release() {
      if (this.phase !== "swing") return;
      this.phase = "flight";
      this.lineOut = Math.max(this.setup.dropM, len(sub(this.A.p, this.tip)));
      this.spoolV = 0;
      this.nodes = [];
      this.nodesPrev = [];
      this.lineLaid = this.lineOut;
      for (let i = 0; i <= LINE_NODES; i++) {
        const p = add(this.tip, scl(sub(this.A.p, this.tip), i / LINE_NODES));
        this.nodes.push(p);
        this.nodesPrev.push(p);
      }
    }
    /** 줄 장력(N) — 스풀(+ 페더링) + 공중 줄 공기저항의 절반 */
    lineTension(vOut) {
      const d = this.setup.lineDiaMm / 1e3, v = len(sub(this.A.v, this.wind));
      let t = (this.setup.reel === "bait" ? SPOOL_T.bait : SPOOL_T.spinning) + (this.feather ? FEATHER_T : 0);
      t += 0.5 * RHO_AIR * CD_LINE * d * this.lineOut * v * v / 3;
      if (this.setup.reel === "bait" && vOut > this.spoolV) t += 0.02 * (vOut - this.spoolV);
      return t;
    }
    /**
     * 비행 한 걸음 — 놓은 뒤 대 끝은 씬이 주는 θ(마무리 자리)로 간다. 채비가 떨어진 뒤에도 줄은 조금 더 내려앉는다.
     * 반환: 이번 걸음에 채비가 막 떨어졌으면 true
     */
    stepFlight(theta, dt) {
      if (dt <= 0 || this.phase === "swing") return false;
      if (this.lite) this.tipV = [0, 0, 0];
      else {
        const n = Math.max(1, Math.ceil(dt / SUB_DT)), h = dt / n, th0 = this.theta;
        for (let k = 1; k <= n; k++) {
          this.stepRod(th0 + (theta - th0) * k / n, h, this.phase === "flight" ? this.tipPull : null);
          this.syncTip(h);
        }
      }
      let justLanded = false;
      if (this.phase === "flight") {
        this.flightSec += dt;
        const toTip = sub(this.tip, this.A.p), dist = len(toTip), n = dist > 1e-6 ? scl(toTip, 1 / dist) : [0, 0, 0];
        const vOut = -dot(sub(this.A.v, this.tipV), n);
        if (this.setup.reel === "bait" && !this.backlash) {
          if (vOut >= this.spoolV) this.spoolV = vOut;
          else {
            this.spoolV = Math.max(0, this.spoolV - (this.setup.brake ?? 22) * dt);
            if (this.feather) this.spoolV = Math.min(this.spoolV, vOut);
            if (this.spoolV > vOut) this.overrunM += (this.spoolV - vOut) * dt;
          }
          if (this.overrunM > 0.6) this.backlash = true;
        }
        const T = vOut > 0 ? this.lineTension(vOut) : 0;
        this.tipPull = scl(n, -T);
        const wv = this.wind, wn = dot(wv, n), wPerp = sub(wv, scl(n, wn)), wp = len(wPerp);
        const windPush = wp > 1e-6 ? scl(wPerp, 0.5 * RHO_AIR * 1 * (this.setup.lineDiaMm / 1e3) * this.lineOut * wp * 0.5 / this.A.m) : [0, 0, 0];
        const sliding = !!(this.B && this.setup.lead && !this.tangled);
        const stopAt = (body, dir) => {
          const w = dot(sub(body.v, this.tipV), dir);
          if (w > 0) body.v = sub(body.v, scl(dir, w));
        };
        this.integrate(this.A, dt, sliding ? windPush : add(scl(n, T / this.A.m), windPush));
        if (!sliding && T > 0) stopAt(this.A, n);
        if (this.B && this.setup.lead) {
          if (this.tangled) {
            this.B.p = [...this.A.p];
            this.B.v = [...this.A.v];
          } else {
            const tb = sub(this.tip, this.B.p), lb = len(tb) || 1, nb = scl(tb, 1 / lb);
            this.integrate(this.B, dt, scl(nb, T / this.B.m));
            if (T > 0) stopAt(this.B, nb);
          }
        }
        const dNow = len(sub(this.A.p, this.tip));
        if (this.backlash) rope({ p: this.tip, v: this.tipV }, this.A, this.lineOut, true);
        else if (dNow > this.lineOut) this.lineOut = dNow;
        if (this.B && this.setup.lead && !this.tangled) {
          for (let k = 0; k < 2; k++) rope(this.A, this.B, this.setup.lead.lenM, false, this.A.m);
          const ab = sub(this.B.p, this.A.p), lab = len(ab) || 1, closing = -dot(sub(this.B.v, this.A.v), scl(ab, 1 / lab));
          const slack = lab < this.setup.lead.lenM * 0.6, catching = closing > 1.5 && this.flightSec > 0.15;
          this.tangleSec = slack && catching ? this.tangleSec + dt : Math.max(0, this.tangleSec - dt * 0.5);
          if (this.tangleSec > 0.3) this.tangled = true;
        }
        if (this.flightSec > 8 && this.A.p[2] > 0) this.A.p[2] = 0;
        if (this.A.p[2] <= 0) {
          this.A.p[2] = 0;
          this.landAt = [...this.A.p];
          this.phase = "landed";
          justLanded = true;
          if (this.B) {
            this.B.p[2] = Math.max(0, this.B.p[2]);
          }
        }
      } else if (this.B && this.B.p[2] > 0) {
        this.integrate(this.B, dt);
        if (this.B.p[2] < 0) this.B.p[2] = 0;
      }
      this.stepLine(dt);
      return justLanded;
    }
    /**
     * 371(5) 감아 들이기(착수 뒤) — 감는 만큼 줄이 대 끝 가이드로 들어간다(채비 끝에서부터 같은 간격으로 다시 짚어 대 끝 쪽 재질이 사라짐).
     * 늘어진 줄(배)이 먼저 펴지고, 줄 길이가 대 끝 ~ 채비 거리보다 짧아지면(팽팽) 그때부터 채비가 끌려온다.
     * `rigMoves` = 채비를 여기서 끌지(시험장) · 씬이 지형대로 직접 옮길지(게임 — 이때는 팽팽한지만 알려 준다).
     * 반환: 팽팽한가 · 대 끝까지 남은 거리(m)
     */
    reelIn(theta, dt, reelMps, rigMoves = true, lineClock = 1) {
      if (dt <= 0 || this.phase !== "landed") return { taut: false, distM: len(sub(this.A.p, this.tip)) };
      {
        const n = Math.max(1, Math.ceil(dt / SUB_DT)), h = dt / n, th0 = this.theta;
        for (let k = 1; k <= n; k++) {
          this.stepRod(th0 + (theta - th0) * k / n, h, null);
          this.syncTip(h);
        }
      }
      const chord = len(sub(this.A.p, this.tip));
      this.lineOut = Math.max(0.3, this.lineOut - reelMps * dt);
      const taut = this.lineOut <= chord + 1e-3;
      if (taut && rigMoves) {
        const g = [this.tip[0], this.tip[1], 0], d = sub(this.A.p, g), dl = len(d) || 1;
        const want = Math.sqrt(Math.max(0, this.lineOut * this.lineOut - this.tip[2] * this.tip[2]));
        if (dl > want) this.A.p = add(g, scl(d, Math.max(want, dl - reelMps * 1.5 * dt) / dl));
        if (this.B && this.setup.lead) rope(this.A, this.B, this.setup.lead.lenM, true);
      }
      this.payoutLine();
      this.lineLaid = this.lineOut;
      this.stepLine(dt * lineClock);
      return { taut, distM: len(sub(this.A.p, this.tip)) };
    }
    /**
     * 371(5) 줄은 대 끝 가이드에서 풀려 나온다 — 이미 나간 줄(재질)은 채비 쪽에 그대로 있고, 늘어난 몫만큼 새 줄이 대 끝에 생긴다.
     * 마디 수는 그대로라 채비 끝에서부터 같은 간격으로 옛 줄을 따라 다시 짚는다(대 끝 쪽 마디가 핀에 꽂힌 듯 남지 않게 — 사용자 리포트).
     * 옛 줄 길이를 넘는 마디는 새로 나온 줄이라 대 끝에서 시작한다. 이전 자리(속도)도 같은 자리에서 짚어 운동량을 잇는다.
     */
    payoutLine() {
      const N = this.nodes.length - 1;
      if (N < 1) return;
      const rest = this.lineOut / N, arc = [0];
      for (let i = N; i > 0; i--) arc.push(arc[arc.length - 1] + len(sub(this.nodes[i - 1], this.nodes[i])));
      const total = arc[arc.length - 1], P = [], Q = [];
      for (let i = 0; i <= N; i++) {
        const a = (N - i) * rest;
        if (a >= total) {
          P.push([...this.nodes[0]]);
          Q.push([...this.nodes[0]]);
          continue;
        }
        let k = 1;
        while (k < arc.length - 1 && arc[k] < a) k++;
        const j0 = N - (k - 1), j1 = N - k, seg = arc[k] - arc[k - 1], t = seg > 1e-9 ? (a - arc[k - 1]) / seg : 0;
        P.push(add(this.nodes[j0], scl(sub(this.nodes[j1], this.nodes[j0]), t)));
        Q.push(add(this.nodesPrev[j0], scl(sub(this.nodesPrev[j1], this.nodesPrev[j0]), t)));
      }
      this.nodes = P;
      this.nodesPrev = Q;
    }
    /** 줄 마디(위치 기반) — 무게 · 공기저항(옆으로 받는 저항이 커 배가 진다 · 줄 따라 미끄러지는 저항은 작다) · 바람 · 땅에 닿으면 멈춤 */
    stepLine(dt) {
      const N = this.nodes.length - 1;
      if (N < 1) return;
      if (this.phase === "flight" && this.lineOut > this.lineLaid + 1e-4) {
        this.payoutLine();
        this.lineLaid = this.lineOut;
      }
      const damp = Math.exp(-2.2 * dt);
      let allDown = true;
      for (let i = 1; i < N; i++) {
        const p = this.nodes[i], q = this.nodesPrev[i];
        if (p[2] <= 0 && this.phase === "landed") {
          this.nodesPrev[i] = [...p];
          continue;
        }
        allDown = false;
        const v = scl(sub(p, q), 1 / dt), rv = sub(v, this.wind);
        const tg = sub(this.nodes[i + 1], this.nodes[i - 1]), tl = len(tg), t1 = tl > 1e-9 ? scl(tg, 1 / tl) : [0, 0, 0];
        const along = scl(t1, dot(rv, t1)), across = sub(rv, along);
        const acc = add([0, 0, -G], add(scl(across, -5), scl(along, -0.15)));
        const np = add(p, add(scl(sub(p, q), damp), scl(acc, dt * dt)));
        this.nodesPrev[i] = p;
        this.nodes[i] = np;
      }
      this.nodes[0] = [...this.tip];
      this.nodes[N] = [...this.A.p];
      if (this.phase === "flight" && !this.backlash) {
        let arc = 0;
        for (let i = 0; i < N; i++) arc += len(sub(this.nodes[i + 1], this.nodes[i]));
        if (arc > this.lineOut) {
          this.lineOut = arc;
          this.lineLaid = arc;
        }
      }
      const rest2 = this.lineOut / N;
      for (let it = 0; it < 6; it++) for (let i = 0; i < N; i++) {
        const a = this.nodes[i], b = this.nodes[i + 1], d = sub(b, a), l = len(d);
        if (l <= rest2 || l < 1e-9) continue;
        const c = scl(d, (l - rest2) / l * 0.5);
        if (i > 0) this.nodes[i] = add(a, c);
        if (i + 1 < N) this.nodes[i + 1] = sub(b, c);
      }
      for (let i = 1; i < N; i++) if (this.nodes[i][2] < 0) this.nodes[i][2] = 0;
      if (this.phase === "landed" && allDown && this.lineSettledSec === null) this.lineSettledSec = this.flightSec;
      if (this.phase === "landed") this.flightSec += dt;
    }
  };
  function castBodyOf(kind, rigWeightG, floatBuoyG) {
    const W = Math.max(0.5, rigWeightG) / 1e3;
    const sphere = (massKg, densKgM3, cd) => {
      const r = Math.cbrt(3 * massKg / (4 * Math.PI * densKgM3));
      return cd * Math.PI * r * r;
    };
    if (kind === "float") {
      const d = 0.014 * Math.cbrt(Math.max(1, floatBuoyG)), floatM = Math.max(4e-3, floatBuoyG * 1.2 / 1e3);
      return { main: { massKg: floatM, cdaM2: 0.47 * Math.PI * d * d / 4 }, lead: { massKg: W, cdaM2: sphere(W, 9e3, 0.6) + 8e-5, lenM: 1 }, dropM: 1 };
    }
    if (kind === "lure") return { main: { massKg: W, cdaM2: sphere(W, 2500, 0.35) }, dropM: 0.3 };
    return { main: { massKg: W, cdaM2: sphere(W, 11300, 0.45) + (kind === "bare" ? 6e-5 : 3e-5) }, dropM: 0.8 };
  }
  function lineDiaMmOf(ho) {
    return 0.165 * Math.sqrt(Math.max(0.2, ho));
  }
  function* castLandingSteps(setup, spec, fromTheta, driveMs, releaseAtMs = CAST_HOLD_MS + driveMs, dt = 1 / 240, chunk = 12) {
    const sim = new CastFlightSim(setup, fromTheta);
    let ms = 0, n = 0;
    while (ms + dt * 1e3 <= releaseAtMs) {
      ms += dt * 1e3;
      sim.stepSwing(swingThetaAt(spec, fromTheta, ms, driveMs), dt);
      if (++n % chunk === 0) yield;
    }
    {
      const rest = (releaseAtMs - ms) / 1e3;
      if (rest > 1e-6) {
        sim.stepSwing(swingThetaAt(spec, fromTheta, releaseAtMs, driveMs), rest);
        ms = releaseAtMs;
      }
    }
    sim.release();
    const path = [[...sim.A.p]];
    let acc = 0;
    for (let i = 0; i < 20 / dt && sim.phase === "flight"; i++) {
      ms += dt * 1e3;
      sim.stepFlight(swingThetaAt(spec, fromTheta, ms, driveMs), dt);
      acc += dt;
      if (acc >= 0.04) {
        acc = 0;
        path.push([...sim.A.p]);
      }
      if (++n % chunk === 0) yield;
    }
    if (sim.landAt) path.push([...sim.landAt]);
    return { land: sim.landAt, flightSec: sim.flightSec, tangled: sim.tangled, backlash: sim.backlash, path };
  }
  var CAST_WINDOW_ASSIST = 0.3;
  function* castTimingSteps(setup, spec, fromTheta, driveMs, windowMs) {
    const at = CAST_HOLD_MS + driveMs, probe = [-30, 0, 30, 60], d = [];
    const traces = /* @__PURE__ */ new Map();
    for (const o of probe) {
      const t = yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + o);
      traces.set(o, t);
      d.push(t.land ? Math.hypot(t.land[0], t.land[1]) : 0);
    }
    let k = 0;
    for (let i = 1; i < d.length; i++) if (d[i] > d[k]) k = i;
    let best = probe[k];
    if (k > 0 && k < probe.length - 1) {
      const a = d[k - 1], b = d[k], c = d[k + 1], den = a - 2 * b + c;
      if (den < -1e-6) best = probe[k] + Math.max(-15, Math.min(15, 30 * (a - c) / (2 * den)));
    }
    best = Math.round(best);
    const bestT = traces.get(best) ?? (yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + best));
    const half = windowMs * CAST_WINDOW_ASSIST;
    const early = yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + best - half);
    const late = yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + best + half);
    return { bestOffMs: best, best: bestT, early, late };
  }
  function assistedReleaseOff(pressOffMs, bestOffMs, windowMs) {
    const d = pressOffMs - bestOffMs;
    if (Math.abs(d) > windowMs) return pressOffMs;
    return bestOffMs + d * CAST_WINDOW_ASSIST;
  }
  function castSwungTo(setup, spec, fromTheta, driveMs, releaseAtMs, dt = 1 / 240) {
    const sim = new CastFlightSim(setup, fromTheta);
    let ms = 0;
    while (ms + dt * 1e3 <= releaseAtMs) {
      ms += dt * 1e3;
      sim.stepSwing(swingThetaAt(spec, fromTheta, ms, driveMs), dt);
    }
    const rest = (releaseAtMs - ms) / 1e3;
    if (rest > 1e-6) sim.stepSwing(swingThetaAt(spec, fromTheta, releaseAtMs, driveMs), rest);
    return sim;
  }
  function castReleaseVelocity(setup, spec, fromTheta, driveMs, releaseAtMs, dt = 1 / 240) {
    const sim = castSwungTo(setup, spec, fromTheta, driveMs, releaseAtMs, dt);
    return { a: [...sim.A.v], b: sim.B ? [...sim.B.v] : null };
  }

  // packages/core/src/config/tuning.ts
  var TUNING = {
    retrieve: {
      anchorYRatio: 0.7,
      growFactor: 2,
      castScaleMin: 0.72,
      durationHintMs: 1200,
      mainLineWidth: 1.4,
      mainLineAlphaFactor: 0.5,
      shadowAlphaFar: 0.15,
      shadowAlphaNear: 0.9,
      sinkCameoMs: 800,
      sinkCameoDescentPx: 14,
      forwardCurrentScaleK: 0
    },
    seabed: { rigClearanceM: 0.15, followRiseMps: 3 },
    zone: { sinkMultCap: 1.6 },
    float: { biteDipS1M: 0.06, biteDipS2M: 0.14, biteDipS3M: 0.4, biteFadeSpanPx: 26 },
    subfloat: { buoyancyDepthM: 0.8, appearFrom: 0.9 },
    // 밑밥 확산 rev2 — 8초 수명·조류 감쇠 침강·속도벡터 정렬 타원·지형 코팅.
    // 종류별 기본 침강(baseSink 역할)은 chumTypes.sinkRate가 담당 (강조류=경단 전략 유지).
    // 405 — 3D로 옮기며 실제에 가깝게(사용자 결정 「실제에 가깝게」): 한 주걱 구름이 약 90초 남아 흐름 따라 띠로 퍼지고,
    //   바닥에 닿으면 20초 깔린다. 옛 8초 · 0.5 ~ 1.5m/s는 2D 화면에 맞춘 값이었다(구름이 금방 사라졌다).
    chum: {
      lifetimeMs: 9e4,
      alphaStart: 0.9,
      alphaCurvePow: 1.4,
      minSinkMps: 0.05,
      currentSinkDamp: 0.5,
      currentRefMps: 0.5,
      rMajor0: 0.3,
      rMinor0: 0.3,
      spreadMajorMps: 0.04,
      spreadMinorMps: 0.02,
      rMinorMaxM: 1.6,
      elongK: 0.12,
      tiltMaxDeg: 72,
      coatMs: 2e4,
      coatClearanceM: 0.1,
      bottomSyncBonus: 0.2
    },
    frontSplash: { seepFadeMs: 1800, leanK: 0.4 },
    // predictGhost 기본 off — 드리프트 경로 예측선은 표시하지 않고, 수평뷰 조류 방향을
    // 보고 감으로 리드를 잡는 플레이를 유도한다 (피드백 ④. dev 튜닝 패널에서 재활성 가능)
    chumThrow: { pointCount: 13, predictGhost: false, cloudBaseR: 6 },
    chumSync: { depthSigmaM: 0.8, horizSigmaM: 1.2, currentDWeight: 0.6, syncToBiteMul: 1 },
    // 405 — 가라앉는 빠르기(추정 — 5m 수심까지 파우더 약 30초 · 압맥 약 15초 · 고비중 약 10초)
    chumTypes: {
      powder: { sinkRate: 0.15, spreadGrow: 0.05, driftAffinity: 1 },
      // 크릴/미세 집어제
      grain: { sinkRate: 0.3, spreadGrow: 0.035, driftAffinity: 0.8 },
      // 압맥·보리
      ball: { sinkRate: 0.5, spreadGrow: 0.02, driftAffinity: 0.5 }
      // 무거운 경단
    },
    fight: {
      sideLoadCoef: 0.85,
      steerRate: 2.6,
      maxLeanRad: 1.05,
      turnRate: 1.4,
      swimSpeed: 6,
      baseFatigue: 5e-3,
      dragFatigue: 0.015,
      lateralFatigue: 0.02,
      lowStaminaRoll: 0.15,
      burstProbPerSec: 4.8,
      phaseRun: 0.65,
      phaseLull: 0.35,
      phaseSurge: 0.15,
      recoverRatePerSec: 0.02
    },
    // ⚠ mockup 초기값 (116차) — 실플레이 조율 후 F8 스냅샷으로 확정. 근거: 25cm 감성돔(0.3kg)
    //   여 박기 순간 인장 0.8~1.5kg(체중 3~5배) · 1.2~1.5호 목줄(2.5~3kg)이면 여유 — 사용자 제공 문헌.
    // 133차 — 비만도. 감성돔 40cm 표준 953g 기준: 한겨울 알 밴 개체 ≈ 1.10배(1.05kg)
    lwr: {
      winterMonths: [11, 12, 1, 2],
      winterGain: 0.07,
      roeGain: 0.09,
      postSpawnLoss: 0.08,
      varianceSd: 0.05,
      minFactor: 0.82,
      maxFactor: 1.22
    },
    fightPhys: {
      staticFrac: 0.35,
      // 301(2) — 참치류 5.0(P-0029): 방어류 5.5에 체급 보정(평균 체장 잿방어 95cm : 참다랑어 110cm — 근력 ∝ L² · 체중 ∝ L³) · 25.3kg 평균 개체 요구 장력 ≈ 134kg(잿방어 62kg의 2.2배)
      // 324 — 새치류 4.5: 참치류보다 순간 가속은 조금 낮고(긴 몸 · 뛰어오르며 힘을 흩는다) 러닝은 길다
      burst: { seabream: 4, amberjack: 5.5, tuna: 5, billfish: 4.5, mackerel: 3, rockfish: 2.5, flatfish: 2, seabass: 3.5, cephalopod: 1.5, other: 2.2 },
      // 324 — 체급 보정: 참치류 110cm(25kg) · 새치류 전장 170cm(약 25kg) · 방어류 120cm가 기준 — 그보다 크면 배수가 (기준/체장)^1.5로 준다.
      //   지수 1.5 = 합사 8호(72kg)가 100kg급 참다랑어의 시작 · 10~12호가 여유(실제 참다랑어 캐스팅 채비와 같은 급).
      //   1.0이면 180cm · 111kg에 합사 10호가 빠듯하고 200cm는 12호로도 못 올린다(패턴에 다 맞게 답해도 충격 파단).
      burstRefCm: { tuna: 110, billfish: 170, amberjack: 120 },
      burstSizeExp: 1.5,
      subdueRefStamina: 17,
      // 17 = 참다랑어 110cm(25kg)급 — 301(2)에 맞춘 그 체급까지는 대응만으로 제압된다(그대로)
      escapeRefStamina: 8,
      safeDragFrac: 0.8,
      // 8 = 부시리 · 잿방어 95cm급 — 그 아래 고기는 그대로다
      // 324차 — 되살아남. 111kg 참다랑어(풀 40.5) = 두 번까지 · 한 번에 겨루기 약 12초 · 줄 20m 남짓
      secondWind: {
        minStamina: 17,
        perStamina: 12,
        maxCount: 3,
        chance: [0.9, 0.65, 0.4],
        atFracMin: 0.4,
        atFracMax: 0.8,
        minDistM: 15,
        recoverFrac: 0.07,
        bonusDrop: 30,
        decay: 0.75,
        warnSec: 0.8,
        patternSecMin: 2.4,
        patternSecMax: 3.6
      },
      // 133차 — idle(유영) 부하 0.22 → 0.10. 구 값은 **감고만 있어도** 체중의 0.9배가 걸려
      //   1.8kg 감성돔이 1.5호 목줄(2.7kg)에 124%를 띄웠다(시뮬 랜딩 0/300).
      pullIdle: 0.1,
      pullDive: 1,
      pullLateral: 0.8,
      pullJump: 0.35,
      goodResponseMult: 0.6,
      badResponseMult: 1.35,
      counterSteerMult: 1.15,
      straightShockMult: 0.6,
      // reelLoadKg = 낚시인 자체 당김. 구 0.6은 1.5호 목줄의 22%를 상수로 먹었다 —
      //   소형어 슬랙 이탈은 132차 체급 게이트가 이미 막으므로 0.25로 낮춘다(133차).
      reelLoadMult: 1.1,
      reelLoadKg: 0.25,
      holdStiffMult: 1.1,
      slackMult: 0.7,
      dragCapFrac: 0.85,
      reelDragCapFrac: 0.97,
      shockBreakFrac: 2.8,
      shockDragRelief: 0.5,
      safeFloorFrac: 0.45,
      tensionRiseRate: 3.2,
      tensionFallRate: 2.6,
      slackHookOffBelow: 6,
      slackHookOffSec: 1.5,
      slackOpenGraceMult: 0.4,
      dragInTimeScale: 0.7,
      subdueReelRate: 5,
      subdueGoodRate: 13,
      subdueBadRate: 9,
      subdueDecay: 3,
      subdueDiveLoss: 10,
      subdueFatigueWeight: 0.7,
      firstPatternSec: 1.4,
      escapeFatigueFloor: 0.35,
      // 133차 — 체형 배수. burst는 어종군이 이미 크기를 담으므로 **체형이 군의 전제와 다를 때만**
      //   1을 벗어난다(갈치·붕장어 = 'other' 2.2 × 0.62 ≈ 1.4 — 가늘어 직선으로는 못 당긴다).
      form: {
        deepBody: { burst: 1, staticMult: 1.2, resist: 1.05, thrashHz: 0, thrashAmp: 0, hookOff: 1 },
        fusiform: { burst: 1, staticMult: 0.9, resist: 1.15, thrashHz: 0, thrashAmp: 0, hookOff: 1 },
        elongated: { burst: 0.62, staticMult: 0.55, resist: 0.85, thrashHz: 1.2, thrashAmp: 0.45, hookOff: 1.45 },
        flat: { burst: 0.8, staticMult: 1.9, resist: 1.1, thrashHz: 0, thrashAmp: 0, hookOff: 0.85 },
        globular: { burst: 0.7, staticMult: 1.3, resist: 0.8, thrashHz: 0.5, thrashAmp: 0.18, hookOff: 0.95 },
        cephalopod: { burst: 0.9, staticMult: 1, resist: 0.75, thrashHz: 0.8, thrashAmp: 0.25, hookOff: 1.2 },
        roundish: { burst: 1, staticMult: 1, resist: 1, thrashHz: 0, thrashAmp: 0, hookOff: 1 }
      }
    },
    // 132차 — 거리 정합. 실효 회수 속도 ≈ 1.7m/s (실렌더 복섬 10m 10.0s / 20m 15.0s — 133차 재확인)
    fightDist: {
      landRangeM: 2.5,
      // 133차 — 2.4 → 2.05. 체급 보정 안전대(safeFloorFrac)로 소형어가 늘 '안전대 릴링'이 되어
      //   제압이 빨라진 만큼 되돌린다(실렌더 복섬 10m 10.0s / 20m 15.0s = 사용자 시나리오 목표).
      reelBaseMps: 2.05,
      reelWeightK: 0.55,
      reelMinMps: 0.35,
      subduedReelMult: 1.35,
      resistFrac: 2,
      fleePowerBase: 0.6,
      fleePowerGain: 0.6,
      fleeIdle: 1,
      fleeDive: 1.25,
      fleeLateral: 1.3,
      fleeJump: 0.5,
      patternHoldFrac: 0.92,
      reelHoldCap: 0.92,
      subdueFleeCut: 0.9,
      runSpreadDeg: 50,
      lateralAngDeg: 78,
      runRepickSec: 3.2,
      latMaxM: 6,
      latRecenterRate: 0.9,
      depthRate: 1.1,
      depthDive: 0.92,
      depthJump: 0.05,
      depthCruise: 0.55,
      depthSubdued: 0.06
    },
    rod: {
      maxBendRad: 1.15,
      sub: 6,
      tipSegments: 5,
      tipShare: [0.08, 0.14, 0.2, 0.26, 0.32],
      maxTipBendDeg: 90,
      nearGain: 0.8,
      offscreenGain: 1.6,
      tipLenRatio: 0.42,
      smoothLerp: 0.25,
      alignRefDeg: 20,
      latRampPow: 1.6,
      foldMax: 0.8,
      powerCapacityKg: { UL: 1.5, L: 2.5, ML: 4, M: 6, MH: 9, H: 13, XH: 20 },
      actionTipBias: { slow: 0.4, moderato: 0.5, regular: 0.6, moderatoFast: 0.7, fast: 0.8, extraFast: 0.9 }
    },
    visual: {
      bobberAlphaFactor: 1.15,
      shadowAlphaMin: 0.15,
      depthAlphaMin: 0.25,
      lineColorWarn: 0.6,
      lineColorCritical: 0.85
    },
    hold: { liftM: 0.02, liftRateMps: 0.2 },
    // 309차 — 옛 고정 동작(0.7초에 1m 올랐다 0.6m 내림 · 오르는 데 0.32초)을 「빠르게 오르고 무게대로 가라앉기」로
    twitch: { riseM: 1, riseSec: 0.2 },
    foam: { spreadPx: 30 },
    view: { seaBands: 14, skyBands: 12, rainSplashPerSec: 48, rainRippleMaxPx: 16 },
    castAssist: { flightTimeX: 2, learnSlow: 0.35, reelX: 6, reelSkillX: 1, lineSettleX: 2, chargeX: 1.6, swingX: 1.4, fastChargeX: 1.8 },
    // 371(5) 사용자 조율(시험장 막대) — 젖힘 1.6 · 뻗음 1.4 · 날아감 2 · 감기 6(숙련 7) · 줄 2
    castMove: {
      tinyMps: 0.15,
      slowMps: 0.35,
      normalMps: 0.6,
      lotsMps: 0.9,
      boldMps: 1.3,
      stillCur: 0.05,
      weakCur: 0.18,
      mediumCur: 0.35
    },
    fightPull: { lateralStagePerSec: 60 },
    leader: { baseDeg: 8, holdDeg: 34, curGain: 60, maxDeg: 78, defaultLenM: 1.2 },
    // 침강 rev2 — 라인각 모델 (실측: 약조류에서 10g도 바닥, 스윕 시작 10g@0.3·30g@0.6·60g@1.0 m/s).
    //   angleK 35·weightExp 0.6로 스윕 온셋 재현, 종단속도 무게 약비례(10g≈0.5·30g≈1.3·60g≈1.6).
    // 301차 — 실세계 대조(워크로그 301 §2): 납 3g 구만 떨어뜨리면 약 1.5m/s지만 줄(3호 나일론 Ø0.285mm) 10m를 끌면
    //   표면 마찰이 수중 무게(0.027N)와 맞먹어 0.6~0.8m/s — 모델 3g 봉돌 0.67 · 3호(11g) 1.13 · 20호(75g) 2.4m/s가 그 밴드 안이다.
    //   조류 0.2m/s(0.4노트)에 3g 봉돌은 줄 20m의 횡저항(≈0.14N)이 수중 무게의 5배라 쓸린다 — 단 **떠오르지 않고** 느리게 가라앉으며 하류로 끌린다.
    sink: {
      angleK: 35,
      weightExp: 0.6,
      sweptAngleDeg: 72,
      sweptHysteresisDeg: 6,
      currentRefMps: 0.45,
      dragC: { metalJig: 1, minnow: 1.2, egi: 1.5, softPlastic: 1.3, sinker: 0.75 },
      vTermRefMps: { metalJig: 1.3, minnow: 0.85, egi: 0.5, softPlastic: 0.9, sinker: 1.5 },
      vTermRefG: 30,
      vTermWeightExp: 0.4,
      vTermMin: 0.12,
      vTermMax: 2.6,
      residualSweptMps: 0.03,
      reelAngleDeg: 45,
      sweptDriftK: 1
    },
    // 홈타운·출조 — 일괄 ₩10,000 출발 1회 + 귀가 무료 · 저장 = 집 침대에서만
    travel: { baseFareKrw: 1e4, returnFareKrw: 0 },
    save: { allowedTags: ["hometown_interior"] },
    sleep: { minFatiguePct: 50, minAwakeMin: 60, fullNightSec: 15, offlineSleepHours: 4 },
    hometown: { mapW: 48, mapH: 32, seaRatio: 0.3 },
    // 회뜨기 흐름 — 자동 방향 스냅 on(먹통 방지) · 회칼 하드락 off(막칼 폴백)
    // autoOrient=false (2026-07-30 자유 손질 개편) — 자동 뒤집기 폐지, 수동 상하/좌우 뒤집기 버튼
    butchery: {
      autoOrient: false,
      flipAnimMs: 220,
      knifeHardLock: false,
      guideAnimMs: 2e3,
      actionAnimMs: 2e3,
      knifeFollowDelayMs: 100,
      knifeFollowSpeedPx: 240,
      knifeLenPx: 74,
      knifeTiltDeg: 34,
      knifeBuryFrac: 0.3
    },
    ceph: {
      nerveTolerance: 0.045,
      nerveScissorsBonus: 1.4,
      shimeInkRiskCut: 0.6,
      slitDepthBand: 0.035,
      slitDepthFailCount: 3,
      slitBandNoShime: 0.5,
      inkBurstSpeed: 0.6,
      inkPenaltyMult: 0.85,
      inkStainScrubAdd: 0.25,
      peelBreakPenalty: 0.06,
      peelTargetCoverage: 0.92,
      penPullTolerance: 0.05,
      peelStopBand: [0.82, 0.94],
      peelTowelMissMult: 3,
      boneLiftAngleMax: 22,
      boneLiftNoMembrane: 0.5,
      boneBreakPenalty: 0.1,
      boneFragScrubAdd: 0.15,
      invertProgressTarget: 0.9,
      invertSpeedMax: 0.55,
      invertTearGradeDrop: 1,
      beakPullTolerance: 0.05,
      saltAmountBand: [0.6, 1],
      saltMissScrubAdd: 0.2,
      saltOverGradeMult: 0.94,
      slimeScrubTarget: 0.85,
      slimeScrubCycles: 6,
      slimeLeftGradeDrop: 1,
      unlockSkillLv: 0
    },
    // 데이터 테이블 (대표값 — 나머지 어종 동일 형식으로 채움)
    flora: {
      clusterSpacingTiles: 56,
      plantSpreadTiles: 2.4,
      plantMinGapTiles: 0.8,
      daysPerDegree: 3,
      maxShiftDays: 10,
      anomalyWeight: 0.06,
      anomalyClampC: 4,
      budDays: 7,
      budAfterHours: 24,
      regrowHours: 48,
      stormRainMm: 8,
      stormWindMs: 12,
      stormHours: 36,
      stormDropFrac: 0.45,
      wiltHours: 72,
      reachPx: 60
    },
    tetrapod: { slipChance: 0.35, wetMult: 1.7, gripMult: 0.3, wetWaveM: 1.5, hpLoss: 6, dropChance: 0.2, rerollMs: 1500 },
    forage: {
      spotsPerHundred: 5,
      lowTideBonus: 1.6,
      respawnMinutes: 60,
      maxSpots: 220,
      hillSpotsPerHundred: 0.6,
      hillMaxSpots: 24,
      // 299차 — 산나물
      depleteMinHours: 24,
      depleteMaxHours: 48,
      baseSuccess: 0.72,
      toolMatchBonus: 0.18,
      octopusEscape: 0.35,
      handInjuryStamina: 15,
      holdMsBase: 900,
      lampRadiusPer100lm: 0.55,
      dayRadiusTiles: 3,
      maxWindMps: 12,
      maxWaveM: 1.5,
      slipWaveM: 1,
      slipChanceBase: 0.04,
      slipChanceSwell: 0.22,
      enforcementChance: 0.25,
      toxinPoisonChance: 0.6
    },
    trap: { lossRiskMult: 1, minSoakHours: 1, maxRangeTiles: 4, maxWaterDistTiles: 3 },
    cook: {
      timeScale: 6,
      lossWPerK: 9,
      boilC: 95,
      panHotC: 150,
      rateCap: 1.6,
      rateExp: 2.2,
      burnSec: 120,
      flipBurnC: 140,
      dryBurnSec: 180,
      burntThreshold: 0.6,
      finalStageAfterSec: 90,
      overcookWarnSec: 240,
      reduceRatio: 0.55,
      saltSigmaPct: 0.28,
      sugarSigmaSpoons: 1,
      starThreshold: 0.72,
      storeProduceTotalCap: 85,
      storeProduceTotalCapHalf: 92,
      finishGateMin: 0.6,
      finishCap: 0.55,
      skillPerRank: 0.05,
      windCalmMps: 3,
      windSpanMps: 9,
      placeRangeTiles: 3,
      solidVolumeFrac: 0.6,
      idleWarnMin: 3,
      xpTotalRef: 70,
      ingredientQuality: { freshnessWeight: 0.2, fatnessWeight: 0.3, brothWeight: 0.3 },
      dishEffect: {
        refWeightG: 800,
        weightExp: 0.5,
        weightMultMin: 0.7,
        weightMultMax: 1.4,
        minMultiplier: 0.35,
        maxMultiplier: 1.7,
        effectMinOverall: 60,
        effectMultMin: 0.5,
        effectMultMax: 1.5
      },
      // 255차 — 어종별 효과 보정 (mockup, 실플레이 조율 대기). s = 재료 점수 0~1 (0.5 = 레시피 기본값 그대로)
      variantEffect: {
        // 매운탕 — 156차 그대로: 기름질수록 포만감이 오래 간다(지속 0.8~1.2배), 크기는 고정
        stew_red: { weights: { fatness: 1 }, magSpan: 0, durSpan: 0.4 },
        stew_red_whole: { weights: { fatness: 1 }, magSpan: 0, durSpan: 0.4 },
        // 지리 — 비린 향이 적고 신선할수록 「맑은 속」이 세고 길다(스펙 §5 「신선도 · 비린 향 영향 매우 높음」) · 국물 기여 보조
        stew_clear: { weights: { clean: 0.45, freshness: 0.35, brothContribution: 0.2 }, magSpan: 0.8, durSpan: 0.8 },
        // 생선구이 — 지방감 · 촉촉함 → 「고소한 한 끼」. 1인분이라 중량 기준이 가볍다
        grill_fish: { weights: { fatness: 0.6, moistureRetention: 0.4 }, magSpan: 0.8, durSpan: 0.8, refWeightG: 450 },
        // 생선조림 — 탄탄한 살이 오래 졸여도 버틴다 → 「든든함」 지속 · 풍미 보조
        braise_fish: { weights: { texture: 0.7, flavorStrength: 0.3 }, magSpan: 0.4, durSpan: 0.8, refWeightG: 650 },
        // 오징어볶음 — 살 식감(두툼 · 탄탄) · 단맛 → 「활력」
        stirfry_squid: { weights: { texture: 0.6, sweetness: 0.4 }, magSpan: 0.8, durSpan: 0.8, refWeightG: 450 },
        // 조개탕 — 국물 기여 · 신선도 → 「개운함」
        soup_clam: { weights: { brothContribution: 0.7, freshness: 0.3 }, magSpan: 0.8, durSpan: 0.8, refWeightG: 550 },
        // 장어구이 — 지방감 · 풍미 → 「원기회복」
        grill_eel: { weights: { fatness: 0.7, flavorStrength: 0.3 }, magSpan: 0.6, durSpan: 0.6, refWeightG: 500 }
      },
      naming: { freshThreshold: 90, premiumThreshold: 95, fattyThreshold: 0.8 },
      pricing: { ingredientMultiplier: 0.2, qualityMultiplier: 0.9, freshnessMultiplier: 0.3 }
    },
    snag: {
      questFirstMult: 0.3,
      leaderCutM: 1.5,
      mainLineCutM: 8,
      dragHazardPerM: 0.08,
      sinkerReachM: 0.25,
      lureReachM: 0.45,
      floatReachBaseM: 0.35,
      floatReachFlowM: 0.9,
      dragMinMps: 0.03,
      waveRollMinM: 0.8,
      waveSinkerGPerM: 55,
      waveDriftMps: 0.06,
      shakeBaitLoss: 0.35,
      stuckDipM: 0.05,
      stuckBobAmpM: 0.035,
      stuckBendDeg: 11
    },
    lineWear: {
      strengthLossAtWorn: 0.5,
      fatigueK: 0.01,
      fatigueThreshold: 0.5,
      shockK: 0.06,
      landingLeaderMult: 1.5,
      landingMainMult: 0.4,
      snagPullLeader: 0.12,
      snagPullMain: 0.04,
      castK: 2e-3,
      castLeaderFrac: 1 / 3,
      dragPerM: 8e-3,
      dragMainFrac: 0.2,
      nylonWetLoss: 0.08,
      retieLeaderM: 1.5,
      retieMainM: 3,
      stageLight: 0.2,
      stageHeavy: 0.5,
      stageCritical: 0.8
    },
    rodHolder: {
      biteWindowSec: 25,
      missBaitLossChance: 0.5,
      parkedBiteMult: 0.8,
      reachTiles: 2.2,
      maxHolders: 3,
      selfHookSurf: 0.45,
      selfHookOther: 0.15,
      hookedEscapePerSec: 1 / 90,
      fightTanglePerSec: 0.02,
      fightTangleLateralM: 4
    },
    rodSpec: {
      lengthCastK: 0.05,
      underLoadFloor: 0.75,
      overLoadSlope: 0.6,
      overLoadFloor: 0.55,
      dangerRatio: 1.3,
      tipSnapPowerMin: 0.85,
      tipSnapScale: 0.2,
      tipSnapMax: 0.35,
      holeMaxLenM: 3,
      holeLongSlipMult: 1.4
    },
    rodCarry: {
      joltMinRel: 1.25,
      tangleBase: 8e-3,
      tangleWindRefMs: 8,
      heavyHitBase: 0.012,
      reeledHeavyMult: 0.5,
      wallHit: 6e-3,
      branchHit: 4e-3,
      doorHit: 0.02,
      doorRunGraceMs: 700,
      tipShareTelescopic: 0.15,
      tipSharePlugIn: 0.5,
      wrappedCastSnap: 0.35,
      untangleMs: 1200,
      keeperMs: 600,
      windAccelPerMs2: 4,
      windGust: 0.35
    },
    reelFight: {
      refCmPerTurn: 78,
      bigReelFloorRef: 4e3,
      // 4000번까지는 그대로 · 8000번 1.41배 · 20000번 2.24배 · 30000번 2.74배
      sizePowerExp: 0.3,
      baitWindMult: 0.85,
      slipMpsPerKg: 0.35,
      slipMaxMps: 1.6,
      slipReelCut: 1,
      // 371(6) 미끄러지는 동안 감으면 거리가 줄지 않고 줄이 꼬인다(사용자 결정)
      twistWearPerSec: 0.012,
      gearLoadExp: 1
    },
    tidePhase: {
      eastSeaK: 0.3,
      eastSeaFlowK: 0.4,
      speciesScale: 1,
      sizeScale: 1,
      chumBankPerThrow: 0.05,
      // 405 — 한 통이 수십 주걱이 되어 한 주걱 몫을 줄였다(옛 0.2 = 네 번에 한 통)
      chumBankMax: 1,
      chumBankSyncBonus: 0.3,
      chumBankDecayPerSec: 0.01,
      chumBandPerFlow: 0.8,
      surfRollFlow: 0.6,
      surfSinkerMinG: 94,
      surfRollBite: 0.85,
      surfRollSnag: 1.3,
      surfRollDriftMps: 0.15,
      surfEarlyBite: 1.1,
      lureFlowHigh: 0.7,
      holeLow: 0.6,
      holeHigh: 1.2,
      forageWindowBonus: 0.2,
      trapFlowSpan: 0.3
    },
    hole: {
      depthMultTetrapod: 1.15,
      depthMultRiprap: 0.85,
      depthVarianceM: 0.9,
      tideDepthM: 0.8,
      minDepthM: 1.5,
      maxDepthM: 9,
      distanceM: 1.2,
      distanceVarianceM: 0.8,
      snagMultTetrapod: 2.2,
      snagMultRiprap: 1.7,
      slipChanceTetrapod: 0.06,
      slipChanceRiprap: 0.03,
      slipWaveM: 1,
      slipWaveSlope: 0.28,
      budgetRodPriceWon: 6e4,
      tapMs: 320,
      surgePerWaveM: 0.3,
      surgeMaxM: 0.6,
      surgePeriodBaseS: 5,
      surgePeriodPerWaveS: 2.5
    },
    xp: {
      rarityCommon: 10,
      rarityUncommon: 25,
      rarityRare: 60,
      rarityEpic: 150,
      rarityLegendary: 400,
      sizeFactorMin: 0.5,
      sizeFactorMax: 3,
      firstDiscoveryMult: 5,
      butcherBase: 30,
      sashimiBase: 50,
      forageBase: 12,
      craftBase: 15,
      cookBase: 12,
      lawfulReleaseMult: 0.5
    },
    // 324차 — 사용자 지정 경계 40 · 55 · 70kg. 55kg에서 걷기 −20% · 달리기 가산 60% 깎임, 70kg 직전 걷기 −65%
    encumbrance: {
      freeKg: 40,
      heavyKg: 55,
      maxKg: 70,
      moveAtHeavy: 0.8,
      moveAtMax: 0.35,
      runBonusAtHeavy: 0.4,
      drainAtHeavy: [1.2, 1.3, 1.5],
      drainAtMax: [1.5, 1.7, 2.4],
      haulBaseWon: 15e3,
      haulPerKgWon: 300
    },
    vitals: {
      // 155차 — 하루 세 끼 기준 재보정(사용자 지시). 전형적 하루(수면 8h·대기 6h·걷기 8h·달리기 2h)의 소모가
      //  허기 ≈105 · 수분 ≈134가 되게 — 정식 한 끼(≈800 kcal)가 33%이니 세 끼 + 물 두세 병이 하루다.
      //  (구 값은 허기 163 · 수분 226 = 다섯 끼·물 일곱 병 — 먹기만 하는 게임이 됐다)
      drainIdle: [3.2, 4, 0],
      drainSit: [3.2, 4, -16],
      drainWalk: [6, 8, 12],
      drainRun: [14, 18, 44],
      drainBike: [9, 12, 20],
      drainForage: [9, 12, 32],
      costCast: [0.2, 0.3, 0.4],
      costFightWin: [1.2, 1.8, 3],
      costFightLose: [0.7, 1, 2],
      costButcher: [0.8, 0.6, 2],
      costSashimi: [1.2, 0.8, 3],
      costTravel: [5, 6, 10],
      costCraft: [0.4, 0.3, 0.8],
      costCook: [0.3, 0.4, 0.6],
      lowPct: 20,
      lowMovePenalty: 0.2,
      lowFatigueMult: 1.3,
      zeroHpPerMin: 2,
      hotC: 28,
      hotHydrationMult: 1.5,
      coldC: 5,
      coldHungerMult: 1.3,
      coldResistBufferC: 2,
      sleepFatigueTo: 0,
      sleepHpPct: 0.5,
      sleepHungerCost: 10,
      sleepHydrationCost: 10,
      runSpeedMult: 1.55,
      runFatigueGatePct: 85,
      runBlockWhenLow: true,
      bigMapWalkMult: 1.4
    },
    craft: {
      failLossChance: 0.5,
      benchOfflineCapH: 8,
      cancelFullUpTo: 0.25,
      cancelHalfUpTo: 0.5,
      qualityGood: 0.22,
      qualityGreat: 0.03,
      qualityBonusCap: 0.1,
      masterySuccessPerLv: 0.01,
      masteryTimePerLv: 0.02,
      masteryQualityPerLv: 0.01,
      masteryFailShare: 0.2,
      handFatigueAt: 0.8,
      handFatiguePenalty: 0.1,
      handInjuryPenalty: 0.15,
      handIllPenalty: 0.08,
      handDrunkPenalty: 0.1,
      levelBonusPer10: 0.03,
      levelBonusCap: 0.09,
      scrapReturn: 0.4,
      scrapLearnPerDex: 4e-3,
      scrapLearnCap: 0.8,
      medicineShortenMin: 60,
      medicRelapseMult: 1,
      workbenchPrice: 18e4,
      hospitalFee: 45e3
    },
    status: {
      progressRollMin: 30,
      progressChance: 0.35,
      selfHealMin: 90,
      relapseBleed: 0.3,
      relapseFracture: 0.25,
      recoveryMin: 30,
      exhaustClearPct: 50,
      // 188차 — 보수적: 영상 5°C에서 맨몸으로 한 시간 ≈ 8%, 비까지 오면 ≈ 13%. 옷 세 벌이면 40%로 준다.
      chillColdC: 5,
      chillRainC: 14,
      chillColdPerHour: 0.08,
      chillRainPerHour: 0.06,
      chillFreezeMult: 1.5,
      chillLayerCut: 0.2,
      warmBuffMin: 60,
      spawnChance: 0.5
    },
    bottom: { secondFit: 0.85, otherSoftFit: 0.5 },
    presence: {
      seasonAdjacent: 0.7,
      seasonOff: 0.35,
      tempSpanC: 6,
      tempFloor: 0.12,
      seaFloor: 0.015,
      minPresence: 5e-3,
      storyFloor: 0.25,
      rateExponent: 0.5,
      rateRef: 0.5,
      rateFloor: 0.4
    },
    castWeather: {
      calmMs: 3,
      distPerMs: 0.045,
      tailGain: 0.02,
      distMultMin: 0.55,
      scatterPerMs: 0.1,
      scatterMultMax: 2.5,
      driftPerMs: 0.035,
      driftMax: 0.35,
      windCompCap: 0.3,
      baseScatter: 0.1,
      rainCurrentGain: 0.45,
      rainSnagGain: 0.55,
      rainScatterGain: 0.15,
      closeWaveM: 3,
      closeWindMps: 14
    },
    collapse: {
      dimMs: 500,
      popupDelayMs: 2e3,
      faintFatiguePct: 80,
      deathCoinLossRate: 0.15,
      deathDropInventory: 0,
      deathReviveHpPct: 50,
      deathReviveVitalsPct: 50
    },
    story: {
      ch1DeadlineDays: 180,
      missCostKrw: 2e5,
      missRepPerDay: 1,
      meetingBaseYes: 0.55,
      meetingRepSlope: 4e-3,
      skipVerbose: 0
    },
    upkeep: {
      renewFeeRate: 0.25,
      renewFeeFloorKrw: 2e3,
      renewIntervalDays: 180,
      warnDays: 14,
      overdueRepPerDay: 1,
      overdueRepCap: 3,
      overdueEnforceMult: 1.6,
      coopDuesKrw: 12e3,
      coopDuesDays: 30,
      coopDuesFeeCut: 5e-3,
      vesselUpkeepKrw: 18e4,
      vesselUpkeepDays: 90,
      hygieneFeeKrw: 45e3,
      hygieneDays: 120,
      hygieneRetestKrw: 3e4,
      groundFeeMemberKrw: 1e3,
      groundFeeOutsiderKrw: 5e3,
      hydroPowerKrw: 6500,
      hydroPowerDays: 30,
      farmRentKrw: 5e3,
      farmRentDays: 30
    },
    rep: {
      harborMax: 100,
      seaMin: -10,
      seaMax: 10,
      seaReleaseUndersize: 0.5,
      seaRescue: 1,
      seaIllegalKeep: -1,
      seaRestrictedEntry: -0.5,
      seaVillageFisheryViolation: -2,
      harborCommunityWork: 3,
      harborFreeDelivery: 2,
      harborAbandonedRequest: -5,
      harborEnforcementCaught: -5
    },
    law: {
      enforceRodSell: 2,
      // 2 = 법(M1-06)을 배운 뒤부터 강제 (135차 — 구세이브·테스터 회귀 0)
      // 벌금 = min(한도, max(기본, 가진 돈 × 비율)). 229차의 「정액 1천만원」을 종류별 · 재산 비례로 바꿨다(mockup)
      fines: {
        ordinance: { baseWon: 1e6, ratio: 0.3, capWon: 1e7 },
        sizeSeason: { baseWon: 8e5, ratio: 0, capWon: 8e5 },
        unlicensed: { baseWon: 3e6, ratio: 0.3, capWon: 3e7 },
        // 373 D — 출입통제 구역(방파제 테트라포드 위) · 어촌·어항법 과태료 100만 원 이하(사용자 결정)
        restricted: { baseWon: 1e6, ratio: 0, capWon: 1e6 }
      },
      repeatMaxMult: 2
    },
    spool: {
      openFrictionKg: 0.06,
      payoutGainMpsPerKg: 2.2,
      maxPayoutMps: 3.5,
      idlePayoutMps: 0.25,
      dragSlipMpsPerKg: 1.4,
      bailLeakMps: 0.06,
      curPullK: 1.15,
      windPullK: 0.035,
      weightPullFrac: 0.55,
      maxLineM: 150,
      minLineM: 0.8,
      castSlackM: 0.6,
      maxSlackM: 4,
      tautFollowRate: 3.2,
      fightOpenLoadMult: 0.18,
      fightRunBonus: 1.35
    },
    auction: {
      feeRateBase: 0.06,
      feeRateMin: 0.03,
      feeRepSlope: 3e-4,
      callSecPerLot: 6,
      bidTickSec: 0.45,
      bidStepWon: 300,
      startFrac: 0.7,
      npcMaxLow: 0.8,
      npcMaxHigh: 1.4,
      crateBonus: 1.08,
      hammerHoldSec: 1.1
    },
    job: { wageMult: 1, costMult: 1, fatigueLimit: 88, deliveryNearTiles: 60, deliveryMultPerTile: 0.01, deliveryMaxMult: 3, walkTilesPerSec: 4.6, meltSlack: 1.5, meltWageFloor: 0.5 },
    affinity: {
      subGateMin: -0.4,
      rewardHostile: 0.7,
      rewardCold: 0.85,
      rewardWarm: 1.15,
      rewardClose: 1.3,
      mainCoinBand: 0.1,
      jobWageSlope: 0.15,
      onSubComplete: 0.08,
      onMainComplete: 0.04,
      toneBlunt: 0,
      toneHonest: 0.03,
      toneJoke: 0.01
    },
    proficiency: { xpMult: 1 },
    inventory: { devSlotsPerTab: 25, baseCols: 2, baseRows: 5 },
    fatigueStaminaBase: {
      yellowtail: 1.6,
      amberjack: 1.7,
      greater_amberjack: 1.9,
      spanish_mackerel: 1,
      pacific_cod: 1.2,
      red_seabream: 1.1,
      sea_bass: 0.95,
      flatfish: 0.7,
      squid: 0.55,
      cuttlefish: 0.55,
      blue_rockfish: 0.6
    },
    yieldBaseRate: {
      flatfish: 0.48,
      yellowtail: 0.52,
      amberjack: 0.52,
      greater_amberjack: 0.53,
      red_seabream: 0.42,
      sea_bass: 0.45,
      spanish_mackerel: 0.5,
      blue_rockfish: 0.38,
      pacific_cod: 0.32
    },
    yieldSliceGram: {
      flatfish: 9,
      yellowtail: 14,
      amberjack: 14,
      greater_amberjack: 15,
      red_seabream: 11,
      sea_bass: 11,
      spanish_mackerel: 13,
      blue_rockfish: 10,
      pacific_cod: 12
    },
    knifeToolFactor: { utility: 0.85, sashimi: 1, yanagiba: 1.1 },
    yieldSkill: { base: 0.8, perLevel: 0.03, accuracyWeight: 0.15 },
    freshnessFactor: { live: 1.05, chilled: 1, frozen: 0.9, spoiled: 0.7 }
  };

  // packages/core/src/simulation/FightingPhase.ts
  var SAFE_MIN = 30;
  var SAFE_MAX = 80;
  var PATTERN_BASE_MIN = 3.6;
  var PATTERN_BASE_SPAN = 4.6;
  var FightingPhase = class {
    constructor(fish) {
      __publicField(this, "tension", 50);
      /** 랜딩 진행도 0~100 — 132차부터 거리 진행도(호출부 주입) 미러 */
      __publicField(this, "progress", 0);
      /** 제압도 0~100 — 피로 잔여 기저 + 대응 누적 */
      __publicField(this, "subdue", 0);
      /** 대응·릴링으로 쌓인 제압 보너스 (음수 가능 — 오대응 누적) */
      __publicField(this, "subdueBonus", 0);
      __publicField(this, "pattern", "none");
      /** 횡이동 러닝 방향 — lateral 패턴 추첨 시 좌/우 결정 */
      __publicField(this, "lateralDir", 1);
      __publicField(this, "patternTimer", 0);
      __publicField(this, "nextPatternIn");
      __publicField(this, "done", false);
      __publicField(this, "slackTimer", 0);
      __publicField(this, "slackRisk", 0);
      __publicField(this, "lastDemandKg", 0);
      __publicField(this, "lastFishPullKg", 0);
      /** 210차 — 릴 드랙 미끄럼(kg) · 지금 드랙(kg) */
      __publicField(this, "lastDragSlipKg", 0);
      __publicField(this, "lastDragKg", 0);
      /** 371(6) 지난 걸음의 노브 드랙(kg · 0 = 옛 규칙) */
      __publicField(this, "knobDragKg", 0);
      __publicField(this, "lastResponse", "neutral");
      __publicField(this, "power");
      __publicField(this, "tackleA");
      __publicField(this, "baseEscape");
      __publicField(this, "weights");
      __publicField(this, "intervalMult");
      __publicField(this, "fragility");
      /** 물리 모드 파라미터 (없으면 구 상수 모드) */
      __publicField(this, "weightKg");
      __publicField(this, "burst");
      __publicField(this, "lineCapKg");
      __publicField(this, "physical");
      /** 210차 — 릴 최대 드랙(kg, 0 = 줄만) · 기어 배율 */
      __publicField(this, "reelDragKg");
      __publicField(this, "tensionResist");
      __publicField(this, "subdueBonusCap");
      __publicField(this, "gearK");
      /** 체형 배수 (정적하중·추력·요동·바늘빠짐) */
      __publicField(this, "form");
      /** 요동 위상 (장어·리본형 텐션 출렁임) */
      __publicField(this, "thrashPhase", Math.random() * Math.PI * 2);
      /** 324차 — 이번 틱의 충격 파단 임계(kg) */
      __publicField(this, "lastShockCapKg", 0);
      this.power = fish.powerFactor;
      this.tackleA = fish.tackleA ?? 0.7;
      this.baseEscape = fish.baseEscapePerSec ?? 0.05;
      this.weights = fish.patternWeights ?? { jump: 0.15, dive: 0.45, lateral: 0.4 };
      this.intervalMult = fish.intervalMult ?? 1.15;
      this.form = TUNING.fightPhys.form[fish.bodyForm ?? "roundish"] ?? TUNING.fightPhys.form.roundish;
      this.fragility = (fish.mouthFragility ?? 0.15) * this.form.hookOff;
      this.weightKg = fish.weightKg ?? 0;
      this.burst = fish.burstMult ?? 2.2;
      this.lineCapKg = fish.lineCapacityKg ?? 0;
      this.physical = this.weightKg > 0 && this.lineCapKg > 0;
      this.reelDragKg = fish.reelDragKg ?? 0;
      this.tensionResist = Math.max(1, fish.tensionResist ?? 1);
      this.subdueBonusCap = Math.max(0, Math.min(100, fish.subdueBonusCap ?? 100));
      this.gearK = fish.reelGearK ?? 1;
      this.nextPatternIn = TUNING.fightPhys.firstPatternSec * (0.6 + Math.random() * 0.8);
    }
    /** 어종 가중치 기반 패턴 추첨 */
    pickPattern() {
      const total = this.weights.jump + this.weights.dive + this.weights.lateral;
      if (total <= 0) return "dive";
      let roll = Math.random() * total;
      roll -= this.weights.jump;
      if (roll <= 0) return "jump";
      roll -= this.weights.dive;
      if (roll <= 0) return "dive";
      return "lateral";
    }
    /** 현재 패턴에 대한 대응 판정 — 텐션 감쇠/증폭과 탈출 배수가 공유 */
    judgeResponse(holding, reeling, steer, spoolOpen = false) {
      switch (this.pattern) {
        case "dive":
          return spoolOpen ? "bad" : holding ? "good" : "bad";
        case "jump":
          return spoolOpen || !reeling && !holding ? "good" : "bad";
        case "lateral":
          if (holding) return "bad";
          if (steer === this.lateralDir) return "good";
          return "neutral";
        default:
          return "neutral";
      }
    }
    /**
     * 324차 — 제압된 큰 고기가 다시 힘을 쓴다(되살아남). 대응 몫을 덜어 내고 패턴 하나를 바로 일으킨다.
     * 지친 고기는 뛰어오르지 못한다 — 여 박기 · 횡이동만(그 어종의 패턴 가중대로 뽑는다).
     * @returns 일으킨 패턴
     */
    revive(bonusDrop, patternSec, rnd = Math.random) {
      if (this.done) return "none";
      this.subdueBonus = Math.max(-40, this.subdueBonus - Math.max(0, bonusDrop));
      const d = Math.max(0, this.weights.dive), l = Math.max(0, this.weights.lateral);
      this.pattern = d + l <= 0 || rnd() * (d + l) < d ? "dive" : "lateral";
      if (this.pattern === "lateral") this.lateralDir = rnd() < 0.5 ? -1 : 1;
      this.patternTimer = Math.max(0.5, patternSec);
      this.slackTimer = 0;
      this.slackRisk = 0;
      return this.pattern;
    }
    update(input) {
      if (this.done) return this.status("none", 0);
      const { dtSec, holding, reeling } = input;
      const steer = input.steerDir ?? 0;
      if (this.pattern === "none") {
        this.nextPatternIn -= dtSec;
        if (this.nextPatternIn <= 0) {
          this.pattern = this.pickPattern();
          this.patternTimer = 1.6 + Math.random() * 1.4;
          if (this.pattern === "lateral") this.lateralDir = Math.random() < 0.5 ? -1 : 1;
        }
      } else {
        this.patternTimer -= dtSec;
        if (this.patternTimer <= 0) {
          this.pattern = "none";
          this.nextPatternIn = (PATTERN_BASE_MIN + Math.random() * PATTERN_BASE_SPAN) * this.intervalMult;
        }
      }
      const response = this.judgeResponse(holding, reeling, steer, !!input.spoolOpen);
      this.lastResponse = response;
      if (this.physical) {
        this.updateTensionPhysical(input, response);
      } else {
        this.updateTensionLegacy(input);
      }
      if (this.pattern === "lateral" && steer !== 0) {
        if (steer === this.lateralDir) this.subdueBonus += 4 * dtSec;
        else {
          this.subdueBonus += 7 * dtSec;
          if (!this.physical) this.tension += 19 * dtSec;
        }
      }
      this.tension = Math.max(0, Math.min(100, this.tension));
      const P = TUNING.fightPhys;
      if (reeling) {
        const inSafe = this.tension >= this.safeMin() && this.tension <= SAFE_MAX;
        this.subdueBonus += (inSafe ? P.subdueReelRate : P.subdueReelRate * 0.28) * dtSec * (1.25 - this.power * 0.45);
      } else if (!holding) {
        this.subdueBonus -= P.subdueDecay * dtSec;
      }
      if (response === "good") this.subdueBonus += P.subdueGoodRate * dtSec;
      else if (response === "bad") this.subdueBonus -= P.subdueBadRate * dtSec;
      if (this.pattern === "dive" && !holding) this.subdueBonus -= P.subdueDiveLoss * dtSec;
      this.subdueBonus = Math.max(-40, Math.min(this.subdueBonusCap, this.subdueBonus));
      const fatigueRatio = input.fatigueRatio ?? 1;
      this.subdue = Math.max(0, Math.min(
        100,
        (1 - fatigueRatio) * 100 * P.subdueFatigueWeight + this.subdueBonus
      ));
      this.progress = input.landProgress !== void 0 ? Math.max(0, Math.min(100, input.landProgress)) : this.subdue;
      if (this.tension >= 100) return this.finish("line_break");
      if (this.physical) {
        if (this.maxDemandPct() > P.slackHookOffBelow * 1.5) {
          if (this.tension < P.slackHookOffBelow) {
            this.slackTimer += dtSec * (input.spoolOpen ? P.slackOpenGraceMult : 1);
          } else this.slackTimer = 0;
          this.slackRisk = Math.min(1, this.slackTimer / P.slackHookOffSec);
          if (this.slackTimer >= P.slackHookOffSec) return this.finish("hook_off");
        } else {
          this.slackTimer = 0;
          this.slackRisk = 0;
        }
      } else if (this.tension <= 0) {
        return this.finish("hook_off");
      }
      if (this.progress >= 100) return this.finish("landed");
      if (this.tension > 85 && Math.random() < this.fragility * 0.45 * dtSec) {
        return this.finish("hook_off");
      }
      const safeMin = this.safeMin();
      const tensionDeviation = this.tension < safeMin ? (safeMin - this.tension) / Math.max(1, safeMin) : this.tension > SAFE_MAX ? (this.tension - SAFE_MAX) / (100 - SAFE_MAX) : 0;
      const mTension = 1 + tensionDeviation * 2.5;
      let mPattern = 1;
      if (this.pattern === "jump" && response === "bad") mPattern = 3;
      if (this.pattern === "dive" && response === "bad") mPattern = 2.2;
      if (this.pattern === "lateral" && response === "bad") mPattern = 2.4;
      const mFatigue = P.escapeFatigueFloor + (1 - P.escapeFatigueFloor) * fatigueRatio;
      const escapeProb = this.baseEscape * mTension * mPattern * mFatigue * (1 - this.tackleA);
      if (Math.random() < escapeProb * dtSec) {
        return this.finish("escaped");
      }
      return this.status("none", escapeProb);
    }
    /**
     * 물리 텐션 — 요구 장력(kgf)을 라인 강도로 나눠 게이지 목표를 만들고 부드럽게 추종한다.
     * 구조: 체중 × (정적 + 순간가속 × 패턴 × 피로 × 대응) → 입력 부하(릴링/버티기/슬랙) → 드랙 상한.
     */
    updateTensionPhysical(input, response) {
      const P = TUNING.fightPhys;
      const { dtSec, holding, reeling } = input;
      const gate = input.thrustGate ?? 1;
      const patternMult = this.pattern === "dive" ? P.pullDive : this.pattern === "lateral" ? P.pullLateral : this.pattern === "jump" ? P.pullJump : P.pullIdle;
      const counter = this.pattern === "lateral" && (input.steerDir ?? 0) === -this.lateralDir;
      const respMult = response === "good" ? P.goodResponseMult : response === "bad" ? P.badResponseMult : counter ? P.counterSteerMult : 1;
      const shockK = 1 + P.straightShockMult * (1 - Math.max(0, Math.min(1, input.rodCushion ?? 1)));
      let demand = this.weightKg * (P.staticFrac * this.form.staticMult + this.burst * this.form.burst * patternMult * gate * respMult * shockK);
      if (this.form.thrashAmp > 0) {
        this.thrashPhase += dtSec * this.form.thrashHz * Math.PI * 2;
        demand *= 1 + Math.sin(this.thrashPhase) * this.form.thrashAmp * Math.min(1, gate);
      }
      this.lastFishPullKg = demand;
      if (reeling) demand = demand * P.reelLoadMult + P.reelLoadKg * Math.pow(this.gearK, TUNING.reelFight.gearLoadExp);
      else if (!holding) demand *= P.slackMult;
      if (input.spoolOpen) demand *= TUNING.spool.fightOpenLoadMult;
      if (holding && this.pattern !== "dive") demand *= P.holdStiffMult;
      const knob = input.dragKg !== void 0 && input.dragKg > 0;
      const lineDrag = knob ? input.dragKg : this.lineCapKg * (reeling ? P.reelDragCapFrac : P.dragCapFrac);
      const dragKg = this.reelDragKg > 0 ? Math.min(lineDrag, this.reelDragKg) : lineDrag;
      this.lastDragKg = dragKg;
      this.lastDragSlipKg = 0;
      this.knobDragKg = knob ? dragKg : 0;
      const lineDragBase = this.lineCapKg * P.dragCapFrac;
      const slipAt = knob ? dragKg : this.reelDragKg;
      const shockRelief = slipAt > 0 && slipAt < lineDragBase ? Math.pow(lineDragBase / slipAt, P.shockDragRelief) : 1;
      this.lastShockCapKg = this.lineCapKg * P.shockBreakFrac * shockRelief;
      if (demand <= this.lastShockCapKg) {
        if (knob ? demand > dragKg : this.reelDragKg > 0 && this.reelDragKg < lineDrag && demand > this.reelDragKg) {
          this.lastDragSlipKg = demand - (knob ? dragKg : this.reelDragKg);
        }
        demand = Math.min(demand, dragKg);
      }
      this.lastDemandKg = demand;
      const target = Math.max(0, Math.min(140, demand / this.lineCapKg * 100));
      const rate = target > this.tension ? P.tensionRiseRate / this.tensionResist : P.tensionFallRate;
      this.tension += (target - this.tension) * Math.min(1, dtSec * rate);
    }
    /**
     * 이 체급이 이 라인에 **걸 수 있는 최대 요구 장력**(게이지 %). 체급 게이트의 단일 소스 —
     * 슬랙 바늘 빠짐(132차)과 슬랙 탈출 가중(133차)이 함께 쓴다.
     */
    maxDemandPct() {
      if (!this.physical) return 100;
      return this.weightKg * (TUNING.fightPhys.staticFrac * this.form.staticMult + this.burst * this.form.burst) / this.lineCapKg * 100;
    }
    /**
     * 체급 보정 안전대 하한 — 이 체급이 걸 수 있는 최대 장력의 safeFloorFrac (상한 SAFE_MIN).
     * 소형어가 영영 "느슨함" 판정을 받아 탈출·제압 지연을 겪던 것을 해소(133차).
     */
    safeMin() {
      if (!this.physical) return SAFE_MIN;
      let floor = Math.min(SAFE_MIN, this.maxDemandPct() * TUNING.fightPhys.safeFloorFrac);
      if (this.reelDragKg > 0) floor = Math.min(floor, this.reelDragKg / this.lineCapKg * 100 * TUNING.fightPhys.safeDragFrac);
      if (this.knobDragKg > 0) floor = Math.min(floor, this.knobDragKg / this.lineCapKg * 100 * TUNING.fightPhys.safeDragFrac);
      return floor;
    }
    /** 구 상수 모드 (레거시 호출 호환) */
    updateTensionLegacy(input) {
      const { dtSec, holding, reeling } = input;
      let fishPull = 14 + this.power * 34;
      if (this.pattern === "dive") fishPull *= 1.7;
      if (this.pattern === "lateral") fishPull *= 1.35;
      if (this.pattern === "jump") fishPull *= 0.5;
      if (reeling) this.tension += (16 + fishPull * 0.45) * dtSec;
      if (holding) this.tension += (10 + fishPull * 0.3) * dtSec;
      if (!reeling && !holding) this.tension -= (24 + this.power * 10) * dtSec;
      if (this.pattern === "jump" && (reeling || holding)) this.tension += 26 * dtSec;
      if (this.pattern === "lateral" && holding) this.tension += 22 * dtSec;
      if (this.pattern === "lateral" && (input.steerDir ?? 0) === this.lateralDir) this.tension -= 15 * dtSec;
    }
    finish(event) {
      this.done = true;
      return this.status(event, 0);
    }
    status(event, escapeProbPerSec) {
      return {
        tension: this.tension,
        progress: this.progress,
        subdue: this.subdue,
        pattern: this.pattern,
        patternTimeLeft: Math.max(0, this.patternTimer),
        event,
        escapeProbPerSec,
        lateralDir: this.lateralDir,
        demandKg: this.lastDemandKg,
        lineCapKg: this.lineCapKg,
        dragSlipKg: this.lastDragSlipKg,
        fishPullKg: this.lastFishPullKg,
        dragKg: this.lastDragKg,
        response: this.lastResponse,
        slackRisk: this.slackRisk,
        safeMinPct: this.physical ? this.safeMin() : SAFE_MIN
      };
    }
  };

  // packages/core/src/simulation/FishFatigueModel.ts
  var STAMINA_BASE = {
    yellowtail: 1.7,
    // 방어
    amberjack: 1.8,
    // 부시리
    greater_amberjack: 1.9,
    // 잿방어
    bluefin_tuna: 2.4,
    // 참다랑어 — 301(2) 참치류: 부분 온혈이라 방어류보다 오래 달린다(「한 번 달리면 줄이 수백 미터」)
    bigeye_tuna: 2.3,
    // 눈다랑어 — 324: 참다랑어에 버금간다(깊이 박는 지구전)
    swordfish: 2.6,
    // 황새치 — 324: 가장 오래 버티는 고기(밤새 싸우는 일도 있다)
    striped_marlin: 2.1,
    // 청새치 — 324: 뛰어오르며 빨리 지친다(방어류보다는 오래)
    spanish_mackerel: 1,
    // 삼치
    pacific_cod: 1.2,
    // 대구
    red_seabream: 1.1,
    // 참돔
    sea_bass: 0.95,
    // 농어
    flatfish: 0.7,
    // 광어
    squid: 0.55,
    // 무늬오징어
    cuttlefish: 0.55,
    // 갑오징어
    blue_rockfish: 0.6
    // 청볼락
  };
  var DEFAULT_STAMINA_BASE = 0.9;
  function staminaMaxFor(speciesId, weightKg) {
    const base = STAMINA_BASE[speciesId] ?? DEFAULT_STAMINA_BASE;
    return base * Math.max(0.35, Math.pow(Math.max(0.05, weightKg), 0.6));
  }
  var PHASE_GATE = {
    RUN: 1,
    LULL: 0.62,
    SURGE: 0.5,
    SPENT: 0.22
  };
  var FishFatigueModel = class {
    constructor(speciesId, weightKg, runPower = 1) {
      __publicField(this, "staminaMax");
      __publicField(this, "stamina");
      __publicField(this, "runPower");
      /** 다음 서지까지 남은 시간 (초) */
      __publicField(this, "surgeIn", 3 + Math.random() * 0);
      // 결정성: 첫 값은 update의 rng로 재설정
      /** 진행 중 서지 잔여 시간 */
      __publicField(this, "surgeLeft", 0);
      __publicField(this, "surgeSeeded", false);
      this.staminaMax = staminaMaxFor(speciesId, weightKg);
      this.stamina = this.staminaMax;
      this.runPower = runPower;
    }
    /**
     * 324차 — 되살아남: 스태미나를 풀의 `frac`만큼 되찾는다. 완전히 지친 고기(제압 페이즈 0.15 이하)도
     * 적어도 `0.15 + frac`까지는 올라와 한 번은 다시 힘을 쓴다.
     */
    recover(frac) {
      const f = Math.max(0, frac);
      const next = Math.max(this.stamina + f * this.staminaMax, (0.15 + f) * this.staminaMax);
      this.stamina = Math.min(this.staminaMax, next);
      this.surgeLeft = 0;
    }
    /** 잔여 비율 (0~1) */
    get ratio() {
      return this.staminaMax > 0 ? this.stamina / this.staminaMax : 0;
    }
    get phase() {
      const r = this.ratio;
      if (r > 0.65) return "RUN";
      if (r > 0.35) return "LULL";
      if (r > 0.15) return "SURGE";
      return "SPENT";
    }
    update(input) {
      const { dtSec, reeling, holding, tensionRatio } = input;
      const rng = input.randomUnit;
      const recovering = !reeling && !holding && tensionRatio < 0.25 && this.ratio < 0.98;
      const recoverFrac = recovering ? 0.025 : 0;
      const drainFrac = recovering ? 0 : 8e-3 + Math.max(0, tensionRatio) * 0.05 + (reeling ? 0.014 : 0) + (holding ? 8e-3 : 0);
      this.stamina = Math.max(0, Math.min(
        this.staminaMax,
        this.stamina + recoverFrac * dtSec * this.staminaMax - drainFrac * dtSec * Math.sqrt(this.staminaMax)
      ));
      const phase = this.phase;
      let surgeBurst = 0;
      if (phase !== "SPENT" && rng !== void 0) {
        if (!this.surgeSeeded) {
          this.surgeSeeded = true;
          this.surgeIn = (phase === "SURGE" ? 2 : 5) + rng * (phase === "SURGE" ? 2 : 4);
        }
        if (this.surgeLeft > 0) {
          this.surgeLeft -= dtSec;
          surgeBurst = Math.max(0.2, this.ratio) * this.runPower * 1.2;
        } else {
          this.surgeIn -= dtSec;
          if (this.surgeIn <= 0) {
            this.surgeLeft = 0.5;
            this.surgeIn = (phase === "SURGE" ? 2 : 5) + rng * (phase === "SURGE" ? 2 : 4);
          }
        }
      }
      return {
        phase,
        ratio: this.ratio,
        thrustGate: PHASE_GATE[phase] + surgeBurst,
        surgeBurst,
        recovering
      };
    }
  };

  // packages/core/src/simulation/CurrentField.ts
  var D2R = Math.PI / 180;
  var SHORE_BLEND_M = 35;
  var COUNTER_BAND_M = 5;
  var FLOW_POWER = 1 / 7;
  var WIND_DRIFT_FRAC = 0.03;
  var WIND_DRIFT_DEPTH_M = 0.8;
  function tideFlowFromLevels(prevM, nextM, dtH, rangeM) {
    const slope = (nextM - prevM) / Math.max(1e-3, dtH);
    const maxSlope = Math.PI * Math.max(0.05, rangeM) / 12.42;
    return { flow01: Math.min(1, Math.abs(slope) / maxSlope), flooding: slope >= 0 };
  }
  function dirOf(deg) {
    return [Math.sin(deg * D2R), -Math.cos(deg * D2R)];
  }
  function eddy(x, z, tSec) {
    const a = Math.sin(x / 41 + tSec / 37) + Math.sin(z / 67 - tSec / 89);
    const b = Math.cos((x + z) / 53 + tSec / 61);
    return { k: 1 + 0.18 * a * 0.5, turnDeg: 14 * b };
  }
  function shoreWeight(s) {
    return s ? Math.exp(-Math.max(0, s.distM) / SHORE_BLEND_M) : 0;
  }
  function currentAt(f, x, z, depthM, tSec) {
    const base = f.regionMaxMps * Math.max(0, Math.min(1, f.flow01));
    const outDeg = f.floodBearingDeg + (f.flooding ? 0 : 180);
    const shore = f.shoreAt ? f.shoreAt(x, z) : null;
    const w = shoreWeight(shore);
    let [ux, uz] = dirOf(outDeg);
    let speed = base;
    if (shore && w > 0.01) {
      const [nx, nz] = dirOf(shore.toLandDeg);
      const along = ux * nx + uz * nz;
      let tx = ux - along * nx, tz = uz - along * nz;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      ux = ux * (1 - w) + tx * w;
      uz = uz * (1 - w) + tz * w;
      const ul = Math.hypot(ux, uz) || 1;
      ux /= ul;
      uz /= ul;
      speed *= 1 - 0.4 * w;
      if (shore.distM < COUNTER_BAND_M) {
        const c = 1 - shore.distM / COUNTER_BAND_M;
        ux = ux * (1 - 1.6 * c) - nx * 0.5 * c;
        uz = uz * (1 - 1.6 * c) - nz * 0.5 * c;
      }
    }
    const e = eddy(x, z, tSec);
    const tr = e.turnDeg * D2R;
    const rx = ux * Math.cos(tr) - uz * Math.sin(tr), rz = ux * Math.sin(tr) + uz * Math.cos(tr);
    speed *= e.k;
    const h = Math.max(1, f.bottomDepthAt ? f.bottomDepthAt(x, z) : 10);
    const d = Math.max(0, Math.min(h, depthM));
    const above = Math.max(0.02, (h - d) / h);
    const vk = Math.pow(above, FLOW_POWER);
    const veer = 12 * (d / h) * D2R;
    let vx = (rx * Math.cos(veer) - rz * Math.sin(veer)) * speed * vk;
    let vz = (rx * Math.sin(veer) + rz * Math.cos(veer)) * speed * vk;
    if (f.windMps > 0 && d < WIND_DRIFT_DEPTH_M * 3) {
      const [wx, wz] = dirOf(f.windToDeg);
      const k = WIND_DRIFT_FRAC * f.windMps * Math.exp(-d / WIND_DRIFT_DEPTH_M);
      vx += wx * k;
      vz += wz * k;
    }
    return { x: vx, y: 0, z: vz };
  }
  function seamAt(f, x, z) {
    const s = f.shoreAt ? f.shoreAt(x, z) : null;
    if (!s) return 0;
    const mid = SHORE_BLEND_M * Math.LN2;
    const d = Math.abs(s.distM - mid);
    return d >= 5 ? 0 : (1 - d / 5) * Math.min(1, f.flow01 * 2.5);
  }
  var REGION_TIDE_FLOW = {
    east: { maxMps: 0.15, floodBearingDeg: 0 },
    // 동해 — 조차가 작아 약하다 · 밀물은 북쪽으로(어림)
    ulleung: { maxMps: 0.2, floodBearingDeg: 20 },
    south: { maxMps: 0.6, floodBearingDeg: 60 },
    // 남해 · 대한해협 — 밀물은 북동(어림)
    jeju: { maxMps: 0.7, floodBearingDeg: 90 },
    // 제주 — 밀물은 동쪽(어림)
    west: { maxMps: 1, floodBearingDeg: 20 }
    // 서해 — 조차가 커 세다 · 밀물은 북북동(어림)
  };
  function regionTideFlowOf(region) {
    const r = region.toLowerCase();
    if (r.includes("ulleung") || r.includes("dokdo")) return REGION_TIDE_FLOW.ulleung;
    if (r.includes("jeju")) return REGION_TIDE_FLOW.jeju;
    if (r.includes("taean") || r.includes("incheon") || r.includes("gunsan") || r.includes("boryeong")) return REGION_TIDE_FLOW.west;
    if (r.includes("busan") || r.includes("geoje") || r.includes("yeosu") || r.includes("tongyeong") || r.includes("namhae")) return REGION_TIDE_FLOW.south;
    return REGION_TIDE_FLOW.east;
  }
  function driftBiteMult(o) {
    let k = 1 + 0.6 * Math.max(0, Math.min(1, o.seam));
    if (o.shoreM > 60 && o.speedMps > 0.45) k *= 1 - 0.65 * Math.min(1, (o.speedMps - 0.45) / 0.35);
    if (o.floatRig) {
      const s = Math.max(0, o.slipMps);
      k *= s <= 0.06 ? 1.2 : s >= 0.3 ? 0.8 : 1.2 - 0.4 * ((s - 0.06) / 0.24);
    }
    return k;
  }
  function windGust(tSec) {
    const tau = Math.PI * 2;
    const k = 1 + 0.24 * Math.sin(tau * tSec / 7.3) + 0.16 * Math.sin(tau * tSec / 3.1 + 1.7) + 0.1 * Math.sin(tau * tSec / 1.3 + 0.4);
    const turnDeg = 12 * Math.sin(tau * tSec / 11 + 0.9) + 6 * Math.sin(tau * tSec / 4.7);
    return { k: Math.max(0.45, k), turnDeg };
  }
  function windRodKg(windMps, rodLenM = 4.5) {
    return 0.5 * 1.2 * 1 * rodLenM * 0.01 * windMps * windMps / 9.81 / 3;
  }

  // packages/core/src/simulation/RigDrift.ts
  var G2 = 9.81;
  var RHO_W = 1025;
  var RHO_AIR2 = 1.2;
  var RHO_NYLON = 1140;
  var RHO_LEAD = 11300;
  var FLOAT_LEN_M = 0.12;
  var LEADER_PTS = 4;
  var BAIT_SEG_M = 0.4;
  var BOTTOM_MU = 0.6;
  var SLIDE_START_M = 0.25;
  var SLIDE_MIN_M = 0.15;
  var SLIDE_LIFT_K = 1.3;
  var LINE_AXIAL_DRAG = 0.02;
  var SURFACE_LINE_WET = 0.5;
  var SUB_DT2 = 1 / 240;
  var ITERS = 8;
  var TENSION_TAU = 0.18;
  function vlen(x, y, z) {
    return Math.hypot(x, y, z);
  }
  function mkPart(kind, p, m, wN, cda) {
    return { kind, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, m, wN, cda };
  }
  function leadPart(p, massKg) {
    const r = Math.cbrt(3 * massKg / (4 * Math.PI * RHO_LEAD));
    return mkPart("sinker", p, massKg, massKg * G2 * (1 - RHO_W / RHO_LEAD), 0.5 * Math.PI * r * r);
  }
  function createRigDrift(spec, tip, land, env, slackM = 2) {
    const nMain = Math.max(6, spec.linePoints ?? 20);
    const chord = vlen(land.x - tip.x, land.y - tip.y, land.z - tip.z);
    const lineOut = chord + Math.max(0, slackM);
    const segM = lineOut / nMain;
    const dia = Math.max(0.08, spec.lineDiaMm) / 1e3;
    const lineSegMass = RHO_NYLON * Math.PI * (dia / 2) ** 2 * segM;
    const lineW = lineSegMass * G2 * (1 - RHO_W / RHO_NYLON);
    const lineCda = 1.2 * dia * segM * (spec.kind === "float" ? SURFACE_LINE_WET : 1);
    const parts = [mkPart("tip", tip, 0, 0, 0)];
    for (let i = 1; i < nMain; i++) {
      const t = i / nMain;
      const x = tip.x + (land.x - tip.x) * t, z = tip.z + (land.z - tip.z) * t;
      const y = Math.max(env.surfaceY(x, z) - 0.02, tip.y + (land.y - tip.y) * t);
      parts.push(mkPart("line", { x, y, z }, lineSegMass, lineW, lineCda));
    }
    const surf = env.surfaceY(land.x, land.z);
    const sliding = spec.kind === "float" && spec.sliding !== false;
    const slideLen = sliding ? Math.min(SLIDE_START_M, Math.max(0.2, spec.leaderM)) : Math.max(0.2, spec.leaderM);
    const leaderSeg = slideLen / LEADER_PTS;
    const leaderMass = 2e-5;
    let iFloat = -1;
    let iSinker;
    if (spec.kind === "float") {
      const fm = Math.max(1, spec.floatMassG ?? 6) / 1e3;
      iFloat = parts.length;
      parts.push(mkPart("float", { x: land.x, y: surf, z: land.z }, fm, fm * G2, 0.8 * 0.02 * 0.05));
      for (let i = 1; i < LEADER_PTS; i++) {
        parts.push(mkPart("leader", { x: land.x, y: surf - 0.05 * i, z: land.z }, leaderMass, leaderMass * G2 * 0.1, 1.2 * 18e-5 * leaderSeg));
      }
      iSinker = parts.length;
      parts.push(leadPart({ x: land.x, y: surf - 0.2, z: land.z }, Math.max(0.3, spec.sinkerG) / 1e3));
    } else {
      iSinker = parts.length;
      parts.push(leadPart({ x: land.x, y: surf - 0.05, z: land.z }, Math.max(1, spec.sinkerG) / 1e3));
      for (let i = 1; i < LEADER_PTS; i++) {
        parts.push(mkPart("leader", { x: land.x, y: surf - 0.05, z: land.z }, leaderMass, leaderMass * G2 * 0.1, 1.2 * 25e-5 * leaderSeg));
      }
    }
    const iBait = parts.length;
    const bm = Math.max(0.3, spec.baitG) / 1e3;
    parts.push(mkPart("bait", { x: land.x, y: surf - 0.25, z: land.z }, bm, bm * G2 * 0.15, 0.9 * 8e-3 * 0.02));
    return {
      spec,
      parts,
      nMain,
      lineOut,
      leaderSeg,
      slideLen,
      baitSeg: spec.kind === "float" ? BAIT_SEG_M : leaderSeg,
      tensionKg: 0,
      tensionDir: { x: 0, y: 0, z: 0 },
      home: false,
      iFloat,
      iSinker,
      iBait,
      baitSlipMps: 0,
      settled: false
    };
  }
  function tailOf(s, tail) {
    for (let i = s.nMain + 1, acc = 0; i < s.parts.length; i++) {
      acc += restOf(s, i - 1);
      tail[i] = acc;
    }
  }
  function lowerLength(s) {
    let L = 0;
    for (let i = s.iFloat; i < s.iSinker; i++) {
      const A = s.parts[i], B = s.parts[i + 1];
      L += vlen(B.x - A.x, B.y - A.y, B.z - A.z);
    }
    return L;
  }
  function slideStep(s, h, input, reel, tail) {
    const sk = s.parts[s.iSinker];
    const W = sk.wN;
    if (W <= 0) return false;
    const vTerm = Math.sqrt(2 * W / (RHO_W * Math.max(1e-7, sk.cda)));
    const dia = Math.max(0.08, s.spec.lineDiaMm) / 1e3;
    const wetL = Math.max(1, s.lineOut * SURFACE_LINE_WET);
    const vBelly = Math.min(vTerm, Math.sqrt(W / (0.5 * RHO_W * 1.2 * dia * wetL)));
    const vAxial = Math.min(vTerm, vBelly / Math.sqrt(LINE_AXIAL_DRAG));
    const maxLen = Math.max(0.2, s.spec.leaderM);
    const t = s.parts[0], fl = s.parts[s.iFloat];
    const belly = s.lineOut - vlen(fl.x - t.x, fl.y - t.y, fl.z - t.z);
    const free = input.bailOpen && !input.holdLine;
    let d = 0;
    const lift = reel > 0 && belly < 0.15 || !free && s.tensionKg * G2 > SLIDE_LIFT_K * W;
    if (lift && s.slideLen > SLIDE_MIN_M) {
      d = -Math.min(s.slideLen - SLIDE_MIN_M, Math.max(reel, 0.5) * h);
    } else if (!lift && s.slideLen < maxLen && s.slideLen - lowerLength(s) < 0.02) {
      const room = maxLen - s.slideLen;
      if (free) {
        d = Math.min(room, vAxial * h);
        s.lineOut += d;
      } else if (belly > 0.15) {
        d = Math.min(room, belly - 0.1, vBelly * h);
      } else {
        const vFloat = Math.min(vAxial, Math.sqrt(W / (0.5 * RHO_W * Math.max(1e-6, fl.cda))));
        d = Math.min(room, Math.max(0, rigSlackM(s) - 0.02) + vFloat * h);
      }
    }
    if (d === 0) return false;
    s.slideLen += d;
    s.lineOut -= d;
    s.leaderSeg = s.slideLen / LEADER_PTS;
    tailOf(s, tail);
    return true;
  }
  function restOf(s, a) {
    if (a < s.nMain) return s.lineOut / s.nMain;
    return a === s.iBait - 1 ? s.baitSeg : s.leaderSeg;
  }
  function floatLift(p, buoyG, surf) {
    const sub2 = Math.max(0, Math.min(1, (surf - p.y + FLOAT_LEN_M * 0.5) / FLOAT_LEN_M));
    return (buoyG / 1e3 * G2 + p.wN) * sub2;
  }
  function applyDrag(p, c, rho, h, axis, out) {
    const rx = p.vx - c.x, ry = p.vy - c.y, rz = p.vz - c.z;
    if (vlen(rx, ry, rz) < 1e-7 || p.cda <= 0) {
      out.x = 0;
      out.y = 0;
      out.z = 0;
      return;
    }
    let nx, ny, nz;
    if (axis) {
      const d = rx * axis.x + ry * axis.y + rz * axis.z;
      const tx = axis.x * d, ty = axis.y * d, tz = axis.z * d;
      const qx = rx - tx, qy = ry - ty, qz = rz - tz;
      const fn = 1 / (1 + 0.5 * rho * p.cda * vlen(qx, qy, qz) * h / p.m);
      const ft = 1 / (1 + 0.5 * rho * p.cda * LINE_AXIAL_DRAG * Math.abs(d) * h / p.m);
      nx = c.x + qx * fn + tx * ft;
      ny = c.y + qy * fn + ty * ft;
      nz = c.z + qz * fn + tz * ft;
    } else {
      const f = 1 / (1 + 0.5 * rho * p.cda * vlen(rx, ry, rz) * h / p.m);
      nx = c.x + rx * f;
      ny = c.y + ry * f;
      nz = c.z + rz * f;
    }
    out.x = p.m * (nx - p.vx);
    out.y = p.m * (ny - p.vy);
    out.z = p.m * (nz - p.vz);
    p.vx = nx;
    p.vy = ny;
    p.vz = nz;
  }
  function stepRigDrift(s, env, dt, input) {
    const P = s.parts;
    const tip = P[0];
    const dtc = Math.min(0.05, Math.max(0, dt));
    if (dtc <= 0) return;
    const reel = input.reelMps > 0 && !input.bailOpen && !(input.pinHook && rigSlackM(s) < 0.05) ? input.reelMps : 0;
    const n = Math.max(1, Math.ceil(dtc / SUB_DT2));
    const h = dtc / n;
    const tip0 = { x: tip.x, y: tip.y, z: tip.z };
    const buoyG = s.spec.floatBuoyG ?? 3;
    const sliding = s.spec.kind === "float" && s.spec.sliding !== false;
    const tail = [];
    tailOf(s, tail);
    const teth = [];
    const ox = [], oy = [], oz = [];
    const dm = { x: 0, y: 0, z: 0 };
    const axis = { x: 0, y: 0, z: 0 };
    let Jx = 0, Jy = 0, Jz = 0;
    for (let k = 0; k < n; k++) {
      const a = (k + 1) / n;
      tip.x = tip0.x + (input.tip.x - tip0.x) * a;
      tip.y = tip0.y + (input.tip.y - tip0.y) * a;
      tip.z = tip0.z + (input.tip.z - tip0.z) * a;
      if (reel > 0) s.lineOut = Math.max(0.6, s.lineOut - reel * h);
      if (sliding) slideStep(s, h, input, reel, tail);
      for (let i = 0; i < P.length; i++) teth[i] = i <= s.nMain ? s.lineOut * i / s.nMain : s.lineOut + tail[i];
      let Ex = 0, Ey = 0, Ez = 0;
      let Px0 = 0, Py0 = 0, Pz0 = 0;
      for (let i = 1; i < P.length; i++) {
        const p = P[i];
        ox[i] = p.x;
        oy[i] = p.y;
        oz[i] = p.z;
        Px0 += p.m * p.vx;
        Py0 += p.m * p.vy;
        Pz0 += p.m * p.vz;
        const surf = env.surfaceY(p.x, p.z);
        const inWater = p.y < surf;
        const fy2 = p.kind === "float" ? floatLift(p, buoyG, surf) - p.wN : inWater ? -p.wN : -p.m * G2;
        p.vy += fy2 / p.m * h;
        Ey += fy2 * h;
        let ax = null;
        if ((p.kind === "line" || p.kind === "leader") && i + 1 < P.length) {
          const A = P[i - 1], B = P[i + 1];
          const L = vlen(B.x - A.x, B.y - A.y, B.z - A.z);
          if (L > 1e-6) {
            axis.x = (B.x - A.x) / L;
            axis.y = (B.y - A.y) / L;
            axis.z = (B.z - A.z) / L;
            ax = axis;
          }
        }
        applyDrag(p, inWater ? env.current(p.x, p.y, p.z) : env.wind, inWater ? RHO_W : RHO_AIR2, h, ax, dm);
        Ex += dm.x;
        Ey += dm.y;
        Ez += dm.z;
        p.x += p.vx * h;
        p.y += p.vy * h;
        p.z += p.vz * h;
      }
      let Cx = 0, Cy = 0, Cz = 0;
      for (let it = 0; it < ITERS; it++) {
        for (let i = 0; i < P.length - 1; i++) {
          const A = P[i], B = P[i + 1];
          const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
          const d = vlen(dx, dy, dz);
          const rest = restOf(s, i);
          if (d <= rest || d < 1e-9) continue;
          const wa = A.m > 0 ? 1 / A.m : 0, wb = 1 / B.m;
          const corr = (d - rest) / (wa + wb);
          const ux = dx / d, uy = dy / d, uz = dz / d;
          if (wa > 0) {
            A.x += ux * corr * wa;
            A.y += uy * corr * wa;
            A.z += uz * corr * wa;
          }
          B.x -= ux * corr * wb;
          B.y -= uy * corr * wb;
          B.z -= uz * corr * wb;
        }
        for (let i = 1; i < P.length; i++) {
          const p = P[i];
          const dx = p.x - tip.x, dy = p.y - tip.y, dz = p.z - tip.z;
          const d = vlen(dx, dy, dz);
          if (d > teth[i] && d > 1e-9) {
            const f = teth[i] / d;
            p.x = tip.x + dx * f;
            p.y = tip.y + dy * f;
            p.z = tip.z + dz * f;
          }
        }
        for (let i = 1; i < P.length; i++) {
          const p = P[i];
          const bed = env.bottomY(p.x, p.z) + 0.01;
          if (p.y < bed) {
            Cy += p.m * (bed - p.y) / h;
            p.y = bed;
          }
          if (s.spec.kind === "float" && p.kind === "line") {
            const lo = env.surfaceY(p.x, p.z) - 0.03;
            if (p.y < lo) {
              Cy += p.m * (lo - p.y) / h;
              p.y = lo;
            }
          }
        }
        if (input.pinHook) {
          const b2 = P[s.iBait], q = input.pinHook;
          Cx += b2.m * (q.x - b2.x) / h;
          Cy += b2.m * (q.y - b2.y) / h;
          Cz += b2.m * (q.z - b2.z) / h;
          b2.x = q.x;
          b2.y = q.y;
          b2.z = q.z;
        }
      }
      let Px1 = 0, Py1 = 0, Pz1 = 0;
      for (let i = 1; i < P.length; i++) {
        const p = P[i];
        p.vx = (p.x - ox[i]) / h;
        p.vy = (p.y - oy[i]) / h;
        p.vz = (p.z - oz[i]) / h;
        if (p.kind !== "line" && p.kind !== "float" && p.y <= env.bottomY(p.x, p.z) + 0.011) {
          const vh = Math.hypot(p.vx, p.vz);
          const stop = BOTTOM_MU * Math.max(0, p.wN / p.m) * h;
          const f = vh > stop ? (vh - stop) / vh : 0;
          Cx += p.m * (p.vx * f - p.vx);
          Cz += p.m * (p.vz * f - p.vz);
          p.vx *= f;
          p.vz *= f;
          if (p.vy < 0) {
            Cy -= p.m * p.vy;
            p.vy = 0;
          }
        }
        Px1 += p.m * p.vx;
        Py1 += p.m * p.vy;
        Pz1 += p.m * p.vz;
      }
      Jx += Px1 - Px0 - Ex - Cx;
      Jy += Py1 - Py0 - Ey - Cy;
      Jz += Pz1 - Pz0 - Ez - Cz;
    }
    const fx = -Jx / dtc, fy = -Jy / dtc, fz = -Jz / dtc;
    const fN = vlen(fx, fy, fz);
    const p1 = P[1];
    const pull = fx * (p1.x - tip.x) + fy * (p1.y - tip.y) + fz * (p1.z - tip.z) >= 0 ? fN : 0;
    s.tensionKg += (pull / G2 - s.tensionKg) * (1 - Math.exp(-dtc / TENSION_TAU));
    if (fN > 1e-6) s.tensionDir = { x: fx / fN, y: fy / fN, z: fz / fN };
    if (input.bailOpen && !input.holdLine && rigSlackM(s) < 0.05) s.lineOut = mainLength(s) + 0.05;
    s.home = s.lineOut <= 0.7;
    const b = P[s.iBait];
    const cb = env.current(b.x, b.y, b.z);
    const slip = Math.hypot(b.vx - cb.x, b.vz - cb.z);
    s.baitSlipMps += (slip - s.baitSlipMps) * (1 - Math.exp(-dtc / 0.5));
    const sk = P[s.iSinker];
    const onBed = sk.y <= env.bottomY(sk.x, sk.z) + 0.05;
    s.settled = s.spec.kind === "float" ? onBed || P[s.iFloat].y - sk.y > s.spec.leaderM * 0.85 : onBed;
  }
  function mainLength(s) {
    let L = 0;
    for (let i = 0; i < s.nMain; i++) {
      const A = s.parts[i], B = s.parts[i + 1];
      L += vlen(B.x - A.x, B.y - A.y, B.z - A.z);
    }
    return L;
  }
  function rigSlackM(s) {
    return s.lineOut - mainLength(s);
  }

  // packages/core/src/simulation/ChumPhysics.ts
  var PARCEL_BASE_SPREAD_M = 0.3;
  function createChumParcel(x, d, type = "grain", ttlSec = TUNING.chum.lifetimeMs / 1e3) {
    const spec = TUNING.chumTypes[type];
    return {
      x,
      d,
      z: 0,
      ageSec: 0,
      ttlSec,
      type,
      sinkRateMps: spec.sinkRate,
      driftAffinity: spec.driftAffinity,
      spreadGrowPerSec: spec.spreadGrow,
      spreadM: PARCEL_BASE_SPREAD_M,
      vx: 0,
      vd: 0,
      vz: spec.sinkRate,
      contacted: false,
      contactAgeSec: 0
    };
  }
  function isChumExpired(p) {
    if (p.ageSec >= p.ttlSec) return true;
    if (p.contacted && p.ageSec - p.contactAgeSec >= TUNING.chum.coatMs / 1e3) return true;
    return false;
  }
  function chumEllipseRadii(p, planeSpeedMps) {
    const C = TUNING.chum;
    const rMajorM = C.rMajor0 + C.spreadMajorMps * p.ageSec + C.elongK * planeSpeedMps * p.ageSec;
    const rMinorM = Math.min(C.rMinorMaxM, C.rMinor0 + C.spreadMinorMps * p.ageSec);
    return { rMajorM, rMinorM };
  }
  function chumAlpha01(p) {
    const C = TUNING.chum;
    const t01 = Math.min(1, p.ageSec / Math.max(1e-3, p.ttlSec));
    let a = C.alphaStart * (1 - Math.pow(t01, C.alphaCurvePow));
    if (p.contacted) {
      const coatT = (p.ageSec - p.contactAgeSec) / Math.max(1e-3, C.coatMs / 1e3);
      a = Math.min(a, C.alphaStart * Math.max(0, 1 - coatT));
    }
    return Math.max(0, a);
  }
  function stepChum(p, dtSec, drift, zMaxM, bedDepthAt) {
    const C = TUNING.chum;
    p.ageSec += dtSec;
    if (p.contacted) {
      p.vx = 0;
      p.vd = 0;
      p.vz = 0;
      return;
    }
    const cur01 = Math.min(1, Math.hypot(drift.x, drift.d) / Math.max(0.01, C.currentRefMps));
    const sink = Math.max(C.minSinkMps, p.sinkRateMps * (1 - C.currentSinkDamp * cur01));
    p.vz = sink;
    p.vx = drift.x * p.driftAffinity;
    p.vd = drift.d * p.driftAffinity * TUNING.chumSync.currentDWeight;
    p.z += sink * dtSec;
    p.x += p.vx * dtSec;
    p.d += p.vd * dtSec;
    p.spreadM = PARCEL_BASE_SPREAD_M + p.spreadGrowPerSec * p.ageSec;
    const bedZ = Math.min(zMaxM, bedDepthAt ? bedDepthAt(p.d) : zMaxM);
    const { rMajorM, rMinorM } = chumEllipseRadii(p, Math.hypot(p.vx, p.vz));
    const tilt = Math.atan2(p.vz, Math.abs(p.vx) > 1e-3 ? p.vx : 1e-3);
    const zHalf = Math.abs(rMajorM * Math.sin(tilt)) + Math.abs(rMinorM * Math.cos(tilt));
    if (p.z + zHalf * 0.4 >= bedZ - C.coatClearanceM) {
      p.contacted = true;
      p.contactAgeSec = p.ageSec;
      p.z = Math.max(0.1, bedZ - C.coatClearanceM - zHalf * 0.4);
      p.vx = 0;
      p.vd = 0;
      p.vz = 0;
    }
  }
  function computeChumSync(p, bait, opts) {
    if (isChumExpired(p)) return 0;
    const dz = (p.z - bait.z) / TUNING.chumSync.depthSigmaM;
    const depthGate = Math.exp(-(dz * dz));
    const sigmaH = (TUNING.chumSync.horizSigmaM + p.spreadM * 0.3) * (opts?.horizSigmaMult ?? 1);
    const dh = Math.hypot(p.x - bait.x, p.d - bait.d) / sigmaH;
    const horizNear = Math.exp(-(dh * dh));
    const freshness = 1 - Math.min(1, p.ageSec / p.ttlSec) * 0.4;
    let sync = depthGate * horizNear * freshness * Math.min(1.5, p.amount ?? 1);
    if (opts?.baitNearBottom && p.contacted) {
      sync += TUNING.chum.bottomSyncBonus * horizNear;
    }
    return Math.min(1, sync);
  }
  function maxChumSync(parcels, bait, opts) {
    let best = 0;
    for (const p of parcels) {
      const s = computeChumSync(p, bait, opts);
      if (s > best) best = s;
    }
    return best;
  }

  // packages/core/src/rules/ChumGear.ts
  var CHUM_SCOOP_BASIC_ID = "chum_scoop_basic";
  var CHUM_SCOOPS = [
    { id: CHUM_SCOOP_BASIC_ID, nameKo: "\uAE30\uBCF8 \uC8FC\uAC71", nameEn: "Basic chum scoop", reachMul: 1, scatterM: 1.2, cohesion: 0, cupLadles: 1, priceWon: 0, weightG: 0 },
    { id: "inv_chum_scoop_long", nameKo: "\uAE34 \uBC11\uBC25 \uC8FC\uAC71 (\uCE74\uBCF8 80cm)", nameEn: "Long chum scoop (carbon 80cm)", reachMul: 1.1, scatterM: 0.75, cohesion: 0.1, cupLadles: 1, priceWon: 28e3, weightG: 110 },
    { id: "inv_chum_scoop_cup", nameKo: "\uC6D0\uD22C \uBC11\uBC25 \uCEF5", nameEn: "Long-cast chum cup", reachMul: 1, scatterM: 1, cohesion: 0.22, cupLadles: 2, priceWon: 16e3, weightG: 160 }
  ];
  function chumScoopSpec(id) {
    return CHUM_SCOOPS.find((s) => s.id === id) ?? CHUM_SCOOPS[0];
  }
  var CHUM_THROW_MAX_M = 22;
  var CHUM_CHARGE_S = 1.1;
  var CHUM_OVERHOLD_S = 0.35;
  var CHUM_OVERHOLD_FULL_S = 1.1;
  var CHUM_BASE_STRENGTH = 12;
  var CHUM_BASE_DEXTERITY = 10;
  function chumChargeOf(holdSec) {
    const h = Math.max(0, holdSec);
    const power01 = Math.min(1, h / CHUM_CHARGE_S);
    const over01 = Math.max(0, Math.min(1, (h - CHUM_CHARGE_S - CHUM_OVERHOLD_S) / (CHUM_OVERHOLD_FULL_S - CHUM_OVERHOLD_S)));
    return { power01, over01 };
  }
  function chumStrengthMult(strength) {
    return 1 + Math.max(-0.08, Math.min(0.08, (strength - CHUM_BASE_STRENGTH) * 0.015));
  }
  function chumDexterityScatterMult(dexterity) {
    return 1 - Math.max(0, Math.min(0.1, (dexterity - CHUM_BASE_DEXTERITY) * 0.01));
  }
  function chumThrowDistance(power01, over01, scoop, strength) {
    const p = Math.max(0, Math.min(1, power01));
    return CHUM_THROW_MAX_M * scoop.reachMul * chumStrengthMult(strength) * (0.12 + 0.88 * p) * (1 - 0.1 * Math.max(0, Math.min(1, over01)));
  }
  var CHUM_WATER_IDEAL = 3;
  function chumMixCohesion(mix) {
    const dry = Math.max(0, CHUM_WATER_IDEAL - mix.water) * 0.18;
    const wet = Math.max(0, mix.water - (CHUM_WATER_IDEAL + 0.5)) * 0.16;
    return Math.max(0, Math.min(1, 0.42 + 0.25 * clamp01(mix.binder01) + 0.2 * clamp01(mix.knead01) - dry - wet));
  }
  var clamp01 = (v) => Math.max(0, Math.min(1, v));
  var gauss = (rand) => Math.sqrt(-2 * Math.log(Math.max(1e-6, rand()))) * Math.cos(2 * Math.PI * rand());
  function chumThrowPlan(inp) {
    const { scoop, rand } = inp;
    const dl = Math.hypot(inp.dir.x, inp.dir.d) || 1;
    const ux = inp.dir.x / dl, ud = inp.dir.d / dl;
    const aimM = chumThrowDistance(inp.power01, inp.over01, scoop, inp.strength);
    const aim = { x: ux * aimM, d: ud * aimM };
    const over = clamp01(inp.over01), skill = clamp01(inp.skill01);
    const headwind = Math.max(0, -(inp.wind.x * ux + inp.wind.d * ud));
    const cohesion = chumMixCohesion(inp.mix) + scoop.cohesion + 0.12 * skill + Math.max(0, Math.min(0.05, (inp.dexterity - CHUM_BASE_DEXTERITY) * 5e-3));
    const stress = 0.15 + 0.6 * Math.pow(clamp01(inp.power01), 1.6) + 0.25 * over + 0.03 * headwind;
    const margin = cohesion - stress + gauss(rand) * 0.06;
    const dry = inp.mix.water < 2.2, wet = inp.mix.water > 3.8;
    const form = margin >= 0 ? "lump" : wet ? "break" : dry || margin < -0.22 ? "spray" : "break";
    const sigma = scoop.scatterM * (aimM / 18) * (1 - 0.6 * skill) * chumDexterityScatterMult(inp.dexterity) * (1 + 0.6 * over);
    const flight = (m) => Math.sqrt(2 * Math.max(0.5, m) / 9.81);
    const ladles = scoop.cupLadles;
    const pieces = [];
    let flightSec, breakSec = null;
    if (form === "lump") {
      flightSec = flight(aimM);
      const x = aim.x + gauss(rand) * sigma + inp.wind.x * flightSec * 0.15;
      const d = aim.d + gauss(rand) * sigma + inp.wind.d * flightSec * 0.15;
      pieces.push({ x, d: Math.max(1, d), z0: 0.5 + 0.5 * clamp01(inp.power01), amount: ladles, sinkMul: 1, spreadMul: 0.85, atSec: flightSec });
    } else if (form === "break") {
      flightSec = flight(aimM * 0.92);
      const at = 0.55 + 0.35 * clamp01(1 + margin / 0.22);
      breakSec = flightSec * at;
      for (let k = 0; k < 3; k++) {
        const f = at + (0.92 - at) * (0.25 + k * 0.35);
        const tk = flightSec * (0.75 + 0.1 * k);
        const lat = gauss(rand) * (sigma * 1.6 + 0.6);
        pieces.push({
          x: ux * aimM * f - ud * lat + inp.wind.x * tk * 0.3,
          d: Math.max(1, ud * aimM * f + ux * lat + inp.wind.d * tk * 0.3),
          z0: 0,
          amount: ladles * 0.4,
          sinkMul: 1,
          spreadMul: 1.2,
          atSec: tk
        });
      }
    } else {
      const m = aimM * (0.55 + 0.1 * rand());
      flightSec = flight(m) * 0.8;
      breakSec = 0;
      for (let k = 0; k < 5; k++) {
        const r = 1.2 + 1.8 * rand(), a = 2 * Math.PI * rand();
        pieces.push({
          x: ux * m + Math.cos(a) * r + inp.wind.x * flightSec * 0.6,
          d: Math.max(1, ud * m + Math.sin(a) * r + inp.wind.d * flightSec * 0.6),
          z0: 0,
          amount: ladles * 0.28,
          sinkMul: 0.5,
          spreadMul: 1.5,
          atSec: flightSec * (0.8 + 0.3 * rand())
        });
      }
    }
    return { form, aimM, aim, flightSec, breakSec, pieces, ladles, margin };
  }
  function chumParcelFromPiece(piece, type) {
    const p = createChumParcel(piece.x, piece.d, type);
    p.z = piece.z0;
    p.amount = piece.amount;
    p.sinkRateMps *= piece.sinkMul;
    p.vz = p.sinkRateMps;
    p.spreadGrowPerSec *= piece.spreadMul;
    return p;
  }
  var ZAKO_DEPTH_M = 4;
  var CHUM_SYNC_GLOW = 0.35;
  function newZakoSwarm() {
    return { x: 0, d: 10, strength: 0, radiusM: 1.5 };
  }
  function zakoPresence(waterTempC) {
    if (waterTempC == null || !Number.isFinite(waterTempC)) return 0.6;
    if (waterTempC < 10) return 0.15;
    if (waterTempC < 14) return 0.15 + (waterTempC - 10) / 4 * 0.4;
    if (waterTempC < 20) return 0.55 + (waterTempC - 14) / 6 * 0.4;
    return 1;
  }
  function stepZakoSwarm(s, parcels, dtSec, presence01) {
    let w = 0, cx = 0, cd = 0;
    for (const p of parcels) {
      if (p.z >= ZAKO_DEPTH_M) continue;
      const k = chumAlpha01(p) * (1 - p.z / ZAKO_DEPTH_M) * Math.min(2, p.amount ?? 1);
      if (k <= 0) continue;
      w += k;
      cx += p.x * k;
      cd += p.d * k;
    }
    const want = Math.min(1, w * 0.6) * Math.max(0, Math.min(1, presence01));
    if (w > 0) {
      cx /= w;
      cd /= w;
      if (s.strength < 0.02) {
        s.x = cx;
        s.d = cd;
      }
      const dx = cx - s.x, dd = cd - s.d;
      const dist = Math.hypot(dx, dd);
      const step = Math.min(dist, 0.6 * dtSec);
      if (dist > 1e-6) {
        s.x += dx / dist * step;
        s.d += dd / dist * step;
      }
    }
    if (want > s.strength) s.strength = Math.min(want, s.strength + 0.25 * dtSec);
    else s.strength = Math.max(want, s.strength - dtSec / 60);
    s.radiusM = 1.5 + 2.5 * s.strength;
  }
  function zakoStealHazard(s, bait) {
    if (s.strength <= 0.01) return 0;
    const dist = Math.hypot(bait.x - s.x, bait.d - s.d);
    if (dist >= s.radiusM) return 0;
    const depthK = bait.z <= ZAKO_DEPTH_M ? 1 : Math.max(0, 1 - (bait.z - ZAKO_DEPTH_M) / 1.5);
    return 0.035 * s.strength * (1 - dist / s.radiusM) * depthK;
  }

  // packages/core/src/simulation/RodFit.ts
  var DRAG_NOTCHES = 12;
  var DRAG_DEFAULT_LINE_FRAC = 0.3;
  var DRAG_ADVISED_LINE_FRAC = [0.25, 1 / 3];
  function dragKgAtNotch(reelMaxKg, notch) {
    const n = Math.max(1, Math.min(DRAG_NOTCHES, Math.round(notch)));
    return Math.max(0, reelMaxKg) * (n / DRAG_NOTCHES) ** 2;
  }
  function dragNotchForLineFrac(reelMaxKg, lineCapKg, lineFrac) {
    if (!(reelMaxKg > 0)) return DRAG_NOTCHES;
    const k = Math.sqrt(Math.max(0, lineCapKg * lineFrac / reelMaxKg));
    return Math.max(1, Math.min(DRAG_NOTCHES, Math.round(k * DRAG_NOTCHES)));
  }
  function defaultDragNotch(reelMaxKg, lineCapKg) {
    return dragNotchForLineFrac(reelMaxKg, lineCapKg, DRAG_DEFAULT_LINE_FRAC);
  }
  function dragBandOf(dragKg, lineCapKg) {
    if (!(lineCapKg > 0)) return "advised";
    const f = dragKg / lineCapKg;
    if (f >= 1) return "over";
    if (f > DRAG_ADVISED_LINE_FRAC[1] + 0.02) return "firm";
    if (f < DRAG_ADVISED_LINE_FRAC[0] - 0.02) return "loose";
    return "advised";
  }
  function hooksetDragMult(dragKg, lineCapKg) {
    if (!(lineCapKg > 0)) return 1;
    const f = dragKg / lineCapKg;
    if (f >= 0.15) return 1;
    return Math.max(0.4, 0.4 + 0.6 * (f / 0.15));
  }
  return __toCommonJS(entry_exports);
})();
