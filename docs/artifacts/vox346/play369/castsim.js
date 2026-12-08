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

  // ../../../tmp/castsim-lwC7yD/entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    CAST_FORMS: () => CAST_FORMS,
    CAST_STYLES: () => CAST_STYLES,
    CastFlightSim: () => CastFlightSim,
    castBodyOf: () => castBodyOf,
    castDriveMs: () => castDriveMs,
    castLandingSteps: () => castLandingSteps,
    castSpecFor: () => castSpecFor,
    castTheta: () => castTheta,
    chargePowerAt: () => chargePowerAt,
    evaluateCastTrigger: () => evaluateCastTrigger,
    lineDiaMmOf: () => lineDiaMmOf,
    swingReleaseAtMs: () => swingReleaseAtMs,
    swingThetaAt: () => swingThetaAt,
    swingTotalMs: () => swingTotalMs,
    threeQuarterSkill: () => threeQuarterSkill
  });

  // packages/core/src/simulation/CastRelease.ts
  var CAST_STYLES = {
    // 371(4) 놓기 좋은 순간(thetaRelease)은 던지기 물리(`CastFlightSim`)가 가장 멀리 보내는 대 각도 — 대가 줄 힘으로 휘었다 풀리며 끝이 위로 튀어 채비가 30 ~ 40°로 뜬다
    float: { thetaRest: 110, thetaBack: 140, thetaRelease: 100, thetaFollow: 30, swingMs: 320, sideDeg: 14, loft: 1.3, targetHalf: 0.1 },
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
    const err = inp.releaseDtMs === null ? -3 : -inp.releaseDtMs / f.windowMs;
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
  var SPOOL_T = { spinning: 0.03, bait: 0.05 };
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
      /** 줄 마디(대 끝 → A) — 놓은 뒤 */
      __publicField(this, "nodes", []);
      __publicField(this, "nodesPrev", []);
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
      {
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
        const taut = len(sub(this.A.p, this.tip)) >= this.lineOut - 1e-3;
        const T = taut && vOut > 0 ? this.lineTension(vOut) : 0;
        this.tipPull = scl(n, -T);
        const wv = this.wind, wn = dot(wv, n), wPerp = sub(wv, scl(n, wn)), wp = len(wPerp);
        const windPush = wp > 1e-6 ? scl(wPerp, 0.5 * RHO_AIR * 1 * (this.setup.lineDiaMm / 1e3) * this.lineOut * wp * 0.5 / this.A.m) : [0, 0, 0];
        const sliding = !!(this.B && this.setup.lead && !this.tangled);
        this.integrate(this.A, dt, sliding ? windPush : add(scl(n, T / this.A.m), windPush));
        if (this.B && this.setup.lead) {
          if (this.tangled) {
            this.B.p = [...this.A.p];
            this.B.v = [...this.A.v];
          } else {
            const tb = sub(this.tip, this.B.p), lb = len(tb) || 1;
            this.integrate(this.B, dt, scl(tb, T / (this.B.m * lb)));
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
    /** 줄 마디(위치 기반) — 무게 · 공기저항(옆으로 받는 저항이 커 배가 진다) · 바람 · 땅에 닿으면 멈춤 */
    stepLine(dt) {
      const N = this.nodes.length - 1;
      if (N < 1) return;
      const rest = this.lineOut / N, damp = Math.exp(-2.2 * dt);
      let allDown = true;
      for (let i = 1; i < N; i++) {
        const p = this.nodes[i], q = this.nodesPrev[i];
        if (p[2] <= 0 && this.phase === "landed") {
          this.nodesPrev[i] = [...p];
          continue;
        }
        allDown = false;
        const v = scl(sub(p, q), 1 / dt), rv = sub(v, this.wind);
        const acc = add([0, 0, -G], scl(rv, -1.6));
        const np = add(p, add(scl(sub(p, q), damp), scl(acc, dt * dt)));
        this.nodesPrev[i] = p;
        this.nodes[i] = np;
      }
      this.nodes[0] = [...this.tip];
      this.nodes[N] = [...this.A.p];
      for (let it = 0; it < 6; it++) for (let i = 0; i < N; i++) {
        const a = this.nodes[i], b = this.nodes[i + 1], d = sub(b, a), l = len(d);
        if (l <= rest || l < 1e-9) continue;
        const c = scl(d, (l - rest) / l * 0.5);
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
    while (ms < releaseAtMs) {
      ms += dt * 1e3;
      sim.stepSwing(swingThetaAt(spec, fromTheta, ms, driveMs), dt);
      if (++n % chunk === 0) yield;
    }
    sim.release();
    sim.nodes = [];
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
  return __toCommonJS(entry_exports);
})();
