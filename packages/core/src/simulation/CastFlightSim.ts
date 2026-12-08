/**
 * @file CastFlightSim.ts
 * @description 371(4) 던지기 물리 — 대 · 줄 · 채비가 서로 당기며 난다(채비는 대 끝에서 「발사」되지 않는다)
 *
 * 사용자 요청(371(4)): 「로드를 위로(혹은 뒤로) 젖혔다가 후려치듯 던지면, 초릿대 끝에서 발사되지 않고, 라인이 공기 저항을 받으면서
 * 반박자 혹은 한박자 뒤늦게 날아가지 않아? … 채비 부분이 라인보다 무겁고 로드가 라인보다 무거워서 서로 장력, 공기저항, 무게 중심 이동,
 * 뻗어서 후려칠 때 스풀의 라인이 나가는 것을 고려하면」 · 「파워게이지랑 각도를 아주 짧게 C 누르면 반동튀듯이 제법 멀리」.
 * 결정: 전부 물리로 · 비거리는 완전히 물리대로 · 찌 채비는 봉돌이 앞(엉킴도 물리) · 페더링 · 줄이 늦게 내려앉음 · 바람이 줄 배를 민다 · 베이트 백래시.
 *
 * 좌표 = m · 지도 틀(x 동 = 화면 오른쪽 · y 남 = 화면 아래 = 카메라 쪽 · z 높이). 시간 = 초.
 *  1. 휘두름 — 대 기울기 θ(t)(`swingThetaAt`)에 대 휨 스프링(각가속도가 끝을 뒤로 민다 — 놓은 뒤 앞으로 튕김)을 더한 끝 자리.
 *     채비는 늘어뜨린 줄 끝의 3D 진자 — 대 끝보다 뒤처졌다가 원호로 돌아 나온다(무게 · 공기저항 · 줄은 늘어나지 않음).
 *  2. 놓음 — 채비는 그 순간 **자기 자리 · 자기 속도**로 난다(옛 계산은 대 끝에서 정해진 속도로 새로 출발했다).
 *  3. 비행 — 줄이 스풀에서 풀려 나간다. 줄 장력 = 스풀 풀림 저항(+ 페더링) + 공중 줄의 공기저항(길이 · 속도² — 절반이 채비에) → 채비를 대 끝 쪽으로 당긴다.
 *     옆바람은 줄 배를 밀어 채비도 바람 아래로 끌린다. 베이트 릴은 스풀이 관성으로 줄보다 빨리 돌면 남는 줄이 쌓여 백래시.
 *  4. 찌 채비 = 두 몸 — 줄에 묶인 찌 + 그 아래 봉돌 · 미끼. 무게 대비 저항이 작은 쪽이 앞선다(가벼운 찌 + 무거운 봉돌 = 봉돌 앞 · 무거운 구멍찌 = 찌 앞).
 *     뒤따르던 몸이 느슨한 채 앞 몸을 따라잡으면 고리가 생겨 엉킨다.
 *  5. 줄 그림 = 밧줄(마디 · 위치 기반) — 무게 · 공기저항 · 바람으로 배가 지고, 채비가 떨어진 뒤에도 조금 늦게 내려앉는다.
 */
import { CAST_HOLD_MS, swingThetaAt } from './CastRelease.js';
import type { CastStyleSpec } from './CastRelease.js';

export type V3 = [number, number, number];

export interface CastBody {
  massKg: number;
  /** 항력 계수 × 정면적(m²) */
  cdaM2: number;
}

export interface CastSimSetup {
  /** 손(대 뿌리) 자리(m) */
  hand: V3;
  /** 조준(지도 평면 단위 벡터) */
  aim: { x: number; y: number };
  /** 쥔 손 쪽으로 눕힘(도 — 왼손이면 음수) */
  sideDeg: number;
  rodLenM: number;
  /** 대 끝 ~ 줄에 묶인 몸(늘어뜨림 · m) */
  dropM: number;
  /** 줄에 묶인 몸 — 찌 채비면 찌, 아니면 봉돌 · 루어 */
  main: CastBody;
  /** 찌 채비 — 찌 아래 봉돌 · 미끼(날 때 사이 길이 m) */
  lead?: CastBody & { lenM: number };
  /** 원줄 지름(mm) */
  lineDiaMm: number;
  reel: 'spinning' | 'bait';
  /** 바람(m/s — 지도 틀) */
  windMps: { x: number; y: number };
  /** 베이트 스풀 제동(m/s²) — 기본 22 */
  brake?: number;
  /** 대의 적합 채비 무게 상한(g) — 대 강성(이 무게를 힘껏 던질 때 끝까지 휜다) */
  rodLoadMaxG: number;
}

const G = 9.81, RHO_AIR = 1.2, CD_LINE = 0.3, LINE_NODES = 18;
/** 팔 길이(어깨 → 손 · m) */
export const CAST_ARM_M = 0.35;
/**
 * 371(4) 대 = 가이드 마디 사슬(사용자 힌트 「가이드마다 물리가 다르게 … 지렛대의 원리처럼」).
 *  손잡이 · 릴시트 마디(대 길이 30% + 팔)는 손에 붙어 대 각도대로 움직이고, 위 다섯 마디는 끝으로 갈수록 가볍고(질량 몫) 무르다(굽힘 강성 — 지름이 가늘어지는 테이퍼).
 *  채비가 줄로 당기면 무른 초릿대부터 휘고, 휘두름이 멈추면 아랫마디 → 윗마디 차례로 풀리며 끝이 채찍처럼 빨라진다.
 *  대 강성은 그 대의 적합 채비 무게 상한(`rodLoadMaxG`)에서 — 무거운 채비용 대일수록 단단하다.
 */
const ROD_SEGS = 5, ROD_MASS_SHARE = [0.32, 0.25, 0.19, 0.14, 0.1], ROD_TAPER = 0.7, SUB_DT = 1 / 480;
/** 스풀 풀림 저항(N) · 페더링 더함 */
const SPOOL_T = { spinning: 0.008, bait: 0.05 } as const;   // 371(5) 스피닝은 줄이 스풀 턱을 미끄러져 나가 저항이 아주 작다(≈ 0.8gf) — 옛 0.03N은 1g 채비를 줄에 매달아 두었다
const FEATHER_T = 0.35;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** 대 방향(지도 틀 단위 벡터) — `RodCastView.rodDir`와 같은 식(그 사람의 오른쪽 = (−aim.y, aim.x)) */
export function castRodDir(aim: { x: number; y: number }, thetaDeg: number, sideDeg: number): V3 {
  const th = (thetaDeg * Math.PI) / 180, sd = (sideDeg * Math.PI) / 180, rx = -aim.y, ry = aim.x;
  const c = Math.cos(th), s = Math.sin(th);
  let X = c * aim.x, Y = c * aim.y, Z = s;
  X = X * Math.cos(sd) + rx * Math.sin(sd); Y = Y * Math.cos(sd) + ry * Math.sin(sd); Z *= Math.cos(sd);
  const l = Math.hypot(X, Y, Z) || 1;
  return [X / l, Y / l, Z / l];
}

interface Body { p: V3; v: V3; m: number; cda: number }

/** 항력 가속도(m/s²) — 상대 속도² */
function dragAcc(b: Body, wind: V3): V3 {
  const rv = sub(b.v, wind), s = len(rv);
  if (s < 1e-6) return [0, 0, 0];
  return scl(rv, (-0.5 * RHO_AIR * b.cda * s) / b.m);
}

/** 거리 제약(늘어나지 않는 줄) — b를 a 둘레 r 안으로 · 바깥 속도 성분 제거. aFixed면 a는 움직이지 않는다 */
function rope(a: Body | { p: V3; v: V3 }, b: Body, r: number, aFixed: boolean, mA = 1, taut = false): number {
  const d = sub(b.p, a.p), l = len(d);
  if (l < 1e-9 || (l <= r && !taut)) return 0;
  // 371(4) 휘두르는 동안은 원심력이 줄을 팽팽히 — 채비는 대 끝 둘레 같은 거리(줄이 느슨해지는 위상에 따라 결과가 들쭉날쭉하지 않게)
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
    const vr = dot(sub(b.v, a.v), n);
    if (vr > 0) b.v = sub(b.v, scl(n, vr));
    return Math.max(0, vr);   // 줄이 빼앗은 바깥 속도(m/s) — 줄 힘 = 질량 × 이것 ÷ dt
  }
  const wa = 1 / mA, wb = 1 / b.m, ws = wa + wb;
  (a as Body).p = add(a.p, scl(n, (over * wa) / ws));
  b.p = sub(b.p, scl(n, (over * wb) / ws));
  const vr = dot(sub(b.v, a.v), n);
  if (vr > 0 || taut) { (a as Body).v = add(a.v, scl(n, (vr * wa) / ws)); b.v = sub(b.v, scl(n, (vr * wb) / ws)); }
  return 0;
}

export type CastSimPhase = 'swing' | 'flight' | 'landed';

/**
 * 던지기 한 번 — 휘두름(`stepSwing`) → 놓음(`release`) → 비행(`stepFlight`). 게임 · 시험장 · 예상 착수가 같은 식을 쓴다.
 */
export class CastFlightSim {
  readonly setup: CastSimSetup;
  phase: CastSimPhase = 'swing';
  /** 대 끝(m) · 속도 */
  tip: V3;
  tipV: V3 = [0, 0, 0];
  /** 대 휨(도 — 손잡이 마디와 초릿대 마디 사이 · +는 휘두름의 뒤) */
  bendDeg = 0;
  /** 대 마디 자리(손 → 끝) — 그림이 그대로 쓸 수 있다 */
  rodNodes: V3[] = [];
  private rodPrev: V3[] = [];
  private readonly segLen: number[];
  private readonly segMass: number[];
  private readonly segStiff: number[];
  private theta = 0;
  /** 날 때 줄이 대 끝을 당기는 힘(N 벡터) */
  private tipPull: V3 = [0, 0, 0];
  /** 휘두를 때 채비가 대 끝을 당기는 힘(N 벡터) */
  private swingPull: V3 = [0, 0, 0];
  /** 줄에 묶인 몸(찌 · 봉돌 · 루어) · 찌 아래 봉돌(찌 채비) */
  A: Body;
  B: Body | null;
  /** 풀려 나간 줄(m) */
  lineOut = 0;
  /** 371(5) 줄 마디가 마지막으로 깔린 길이(이보다 늘면 대 끝에서 새 줄이 나온다) */
  private lineLaid = 0;
  /** 줄 마디(대 끝 → A) — 놓은 뒤 */
  nodes: V3[] = [];
  private nodesPrev: V3[] = [];
  /** 371(5) 미리보기 계산 — 놓은 뒤 대 마디를 돌리지 않는다 */
  lite = false;
  /** 페더링 중(손가락으로 스풀을 누름) */
  feather = false;
  /** 베이트 — 스풀이 내는 줄 속도 · 남은 줄 · 백래시 */
  private spoolV = 0;
  overrunM = 0;
  backlash = false;
  /** 찌 채비 엉킴(봉돌이 찌 뒤에 처져 느슨한 시간) */
  tangleSec = 0;
  tangled = false;
  /** 비행 시간 · 착수 자리 · 줄이 다 내려앉은 시각 */
  flightSec = 0;
  landAt: V3 | null = null;
  lineSettledSec: number | null = null;
  private readonly wind: V3;

  constructor(setup: CastSimSetup, theta0: number) {
    this.setup = setup;
    this.wind = [setup.windMps.x, setup.windMps.y, 0];
    const L = setup.rodLenM, rodKg = 0.06 * L;   // 대 무게 어림(4.2m ≈ 250g)
    this.segLen = [0.3 * L + CAST_ARM_M, ...Array.from({ length: ROD_SEGS }, () => (0.7 * L) / ROD_SEGS)];
    this.segMass = [0, ...ROD_MASS_SHARE.map((k) => k * rodKg)];
    const s0 = Math.max(0.2, Math.min(0.85, 0.5 * Math.pow(Math.max(1, setup.rodLoadMaxG) / 40, 0.3)));
    this.segStiff = Array.from({ length: ROD_SEGS }, (_, j) => s0 * Math.pow(ROD_TAPER, j));
    this.theta = theta0;
    const d0 = castRodDir(setup.aim, theta0, setup.sideDeg);
    let p: V3 = [...setup.hand];
    this.rodNodes = [p];
    for (const l of this.segLen) { p = add(p, scl(d0, l)); this.rodNodes.push(p); }
    this.rodPrev = this.rodNodes.map((q) => [...q] as V3);
    this.tip = [...this.rodNodes[this.rodNodes.length - 1]!];
    this.A = { p: add(this.tip, [0, 0, -setup.dropM]), v: [0, 0, 0], m: setup.main.massKg, cda: setup.main.cdaM2 };
    this.B = setup.lead ? { p: add(this.A.p, [0, 0, -setup.lead.lenM]), v: [0, 0, 0], m: setup.lead.massKg, cda: setup.lead.cdaM2 } : null;
    // 휘두르기 전 — 대는 채비 무게로 이미 조금 휘어 가만히 있다(곧은 대에 채비를 막 매단 출렁임이 휘두름에 더해지지 않게)
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 36; k++) this.stepSwing(theta0, 1 / 240);
      this.A.v = [0, 0, 0]; if (this.B) this.B.v = [0, 0, 0];
      this.rodPrev = this.rodNodes.map((q) => [...q] as V3);
    }
    this.tipV = [0, 0, 0];
  }

  /** 대 사슬 한 걸음 — 손잡이 마디는 대 각도대로(손이 움직인다) · 위 마디는 무게 · 관성 · 굽힘 강성 · 줄 힘 */
  private stepRod(theta: number, dt: number, pull: V3 | null): void {
    const N = this.rodNodes.length - 1, damp = Math.exp(-1.5 * dt);
    const d0 = castRodDir(this.setup.aim, theta, this.setup.sideDeg);
    this.rodNodes[1] = add(this.rodNodes[0]!, scl(d0, this.segLen[0]!));
    this.rodPrev[1] = [...this.rodNodes[1]!];
    for (let i = 2; i <= N; i++) {
      const p = this.rodNodes[i]!, q = this.rodPrev[i]!;
      let acc: V3 = [0, 0, -G];
      if (i === N && pull) acc = add(acc, scl(pull, 1 / this.segMass[N - 1]!));
      this.rodPrev[i] = p;
      this.rodNodes[i] = add(p, add(scl(sub(p, q), damp), scl(acc, dt * dt)));
    }
    this.solveRod();
    this.theta = theta;
  }
  /** 마디 길이 · 굽힘(앞 마디 방향으로 곧게 — 아랫마디일수록 강하게) */
  private solveRod(): void {
    const N = this.rodNodes.length - 1;
    for (let it = 0; it < 8; it++) {
      for (let j = 1; j < N; j++) {
        const a = this.rodNodes[j - 1]!, b = this.rodNodes[j]!, c = this.rodNodes[j + 1]!;
        const dir = sub(b, a), dl = len(dir) || 1, want = add(b, scl(dir, this.segLen[j]! / dl));
        this.rodNodes[j + 1] = add(c, scl(sub(want, c), this.segStiff[j - 1]!));
      }
      for (let j = 1; j < N; j++) {
        const a = this.rodNodes[j]!, b = this.rodNodes[j + 1]!, d = sub(b, a), l = len(d) || 1;
        const fix = scl(d, (l - this.segLen[j]!) / l);   // 마디 j(마디 자리 j → j + 1) 길이
        if (j === 1) this.rodNodes[j + 1] = sub(b, fix);
        else { this.rodNodes[j] = add(a, scl(fix, 0.5)); this.rodNodes[j + 1] = sub(b, scl(fix, 0.5)); }
      }
    }
  }
  private syncTip(dt: number): void {
    const N = this.rodNodes.length - 1, t = this.rodNodes[N]!;
    const v = scl(sub(t, this.tip), 1 / dt), k = Math.min(1, dt * 120);   // 고르게(마디 떨림 걸러 내기)
    this.tipV = add(this.tipV, scl(sub(v, this.tipV), k));
    this.tip = [...t];
    // 휨 = 손잡이 마디와 초릿대 마디 사이 각 · + = 휘두르는 쪽의 뒤(대 기울기가 큰 쪽)
    const b = sub(this.rodNodes[1]!, this.rodNodes[0]!), e = sub(t, this.rodNodes[N - 1]!);
    const cosA = dot(b, e) / ((len(b) || 1) * (len(e) || 1)), ang = (Math.acos(Math.max(-1, Math.min(1, cosA))) * 180) / Math.PI;
    const back = sub(castRodDir(this.setup.aim, this.theta + 5, this.setup.sideDeg), castRodDir(this.setup.aim, this.theta, this.setup.sideDeg));
    this.bendDeg = dot(sub(scl(e, 1 / (len(e) || 1)), scl(b, 1 / (len(b) || 1))), back) >= 0 ? ang : -ang;
  }

  private integrate(b: Body, dt: number, extra: V3 = [0, 0, 0]): void {
    const a = add(add(dragAcc(b, this.wind), [0, 0, -G]), extra);
    b.v = add(b.v, scl(a, dt));
    b.p = add(b.p, scl(b.v, dt));
  }

  /** 휘두름 한 걸음 — θ(도)는 씬이 `swingThetaAt`으로 준다(안에서 1/480초로 나눠 돈다) */
  stepSwing(theta: number, dt: number): void {
    if (dt <= 0) return;
    const n = Math.max(1, Math.ceil(dt / SUB_DT)), h = dt / n, th0 = this.theta;
    for (let k = 1; k <= n; k++) {
      // 줄이 당기는 힘은 대 끝마디에 「힘」으로 — 대가 그 힘으로 휜다(위치로 묶으면 가벼운 끝마디가 무거운 채비에 끌려 떨었다)
      this.stepRod(th0 + ((theta - th0) * k) / n, h, this.swingPull);
      this.integrate(this.A, h);
      if (this.B) this.integrate(this.B, h);
      const N = this.rodNodes.length - 1, tipNow: { p: V3; v: V3 } = { p: this.rodNodes[N]!, v: this.tipV };   // 걸러 낸 대 끝 속도(마디 떨림이 채비로 새지 않게)
      let taken = 0;
      for (let it = 0; it < 3; it++) {
        taken += rope(tipNow, this.A, this.setup.dropM, true, 1, true);
        if (this.B && this.setup.lead) rope(this.A, this.B, this.setup.lead.lenM, false, this.A.m);
      }
      const toA = sub(this.A.p, tipNow.p), la = len(toA) || 1, mR = this.A.m + (this.B ? this.B.m : 0);
      const F = Math.min(400, (mR * taken) / h + mR * G * 0.2);
      this.swingPull = scl(toA, F / la);
      this.syncTip(h);
      for (const b of [this.A, this.B]) if (b && b.p[2] < 0.02) { b.p[2] = 0.02; if (b.v[2] < 0) b.v[2] = 0; }   // 땅에 끌림
    }
  }

  /** 놓음 — 채비는 지금 자리 · 지금 속도 그대로 난다. 줄 마디를 대 끝 → 채비에 깐다 */
  release(): void {
    if (this.phase !== 'swing') return;
    this.phase = 'flight';
    this.lineOut = Math.max(this.setup.dropM, len(sub(this.A.p, this.tip)));
    this.spoolV = 0;
    this.nodes = []; this.nodesPrev = [];
    this.lineLaid = this.lineOut;
    for (let i = 0; i <= LINE_NODES; i++) {
      const p = add(this.tip, scl(sub(this.A.p, this.tip), i / LINE_NODES));
      this.nodes.push(p); this.nodesPrev.push(p);
    }
  }

  /** 줄 장력(N) — 스풀(+ 페더링) + 공중 줄 공기저항의 절반 */
  private lineTension(vOut: number): number {
    const d = this.setup.lineDiaMm / 1000, v = len(sub(this.A.v, this.wind));
    let t = (this.setup.reel === 'bait' ? SPOOL_T.bait : SPOOL_T.spinning) + (this.feather ? FEATHER_T : 0);
    t += (0.5 * RHO_AIR * CD_LINE * d * this.lineOut * v * v) / 3;
    if (this.setup.reel === 'bait' && vOut > this.spoolV) t += 0.02 * (vOut - this.spoolV);   // 멈춘 스풀을 돌리는 힘
    return t;
  }

  /**
   * 비행 한 걸음 — 놓은 뒤 대 끝은 씬이 주는 θ(마무리 자리)로 간다. 채비가 떨어진 뒤에도 줄은 조금 더 내려앉는다.
   * 반환: 이번 걸음에 채비가 막 떨어졌으면 true
   */
  stepFlight(theta: number, dt: number): boolean {
    if (dt <= 0 || this.phase === 'swing') return false;
    // 대 — 놓은 뒤에도 마디가 차례로 풀리며 튕기고, 풀려 나가는 줄이 끝을 채비 쪽으로 조금 당긴다
    //   371(5) 미리보기(`lite`)는 놓은 뒤 대를 돌리지 않는다(대 끝은 놓은 자리 — 착수 차이 1% 안팎 · 계산은 수십 배 가볍다)
    if (this.lite) this.tipV = [0, 0, 0];
    else { const n = Math.max(1, Math.ceil(dt / SUB_DT)), h = dt / n, th0 = this.theta;
      for (let k = 1; k <= n; k++) { this.stepRod(th0 + ((theta - th0) * k) / n, h, this.phase === 'flight' ? this.tipPull : null); this.syncTip(h); } }
    let justLanded = false;
    if (this.phase === 'flight') {
      this.flightSec += dt;
      const toTip = sub(this.tip, this.A.p), dist = len(toTip), n = dist > 1e-6 ? scl(toTip, 1 / dist) : ([0, 0, 0] as V3);
      const vOut = -dot(sub(this.A.v, this.tipV), n);   // 대 끝에서 멀어지는 속도(줄이 풀리는 속도)
      // 베이트 — 스풀은 끌리면 따라 돌고, 덜 끌리면 관성으로 돌며 제동으로 준다. 줄보다 빨리 돌면 남는 줄이 쌓인다(백래시)
      if (this.setup.reel === 'bait' && !this.backlash) {
        if (vOut >= this.spoolV) this.spoolV = vOut;
        else {
          this.spoolV = Math.max(0, this.spoolV - (this.setup.brake ?? 22) * dt);
          if (this.feather) this.spoolV = Math.min(this.spoolV, vOut);
          if (this.spoolV > vOut) this.overrunM += (this.spoolV - vOut) * dt;
        }
        if (this.overrunM > 0.6) this.backlash = true;
      }
      // 줄 장력은 채비를 대 끝 쪽으로 당긴다 · 옆바람은 줄 배를 밀어 채비를 바람 아래로 끈다
      // 줄이 풀려 나갈 때만 장력이 걸린다(채비가 대 끝 쪽으로 오면 스풀은 서고 줄은 느슨 — 스풀 마찰이 채비를 공중에 붙들지 않게).
      //   371(5) 배가 진 줄도 풀려 나가는 동안은 스풀 마찰 · 줄 공기저항을 채비에 전한다(직선 거리로 팽팽함을 가르면 배가 진 줄이 장력을 잃어 두 배를 날았다)
      const T = vOut > 0 ? this.lineTension(vOut) : 0;
      this.tipPull = scl(n, -T);   // 줄은 대 끝을 채비 쪽으로 당긴다(n = 채비 → 대 끝)
      const wv = this.wind, wn = dot(wv, n), wPerp = sub(wv, scl(n, wn)), wp = len(wPerp);
      const windPush = wp > 1e-6 ? scl(wPerp, (0.5 * RHO_AIR * 1.0 * (this.setup.lineDiaMm / 1000) * this.lineOut * wp * 0.5) / this.A.m) : ([0, 0, 0] as V3);
      // 찌 채비(유동찌)는 원줄이 찌 구멍을 지나 봉돌 · 바늘 쪽에 묶여 있다 — 줄 장력은 봉돌이 받고 찌는 줄 위를 미끄러져 제 무게대로 난다
      //   (그래서 무거운 구멍찌가 앞서고 미끼가 따라온다 · 가벼운 찌에 무거운 봉돌이면 봉돌이 앞)
      const sliding = !!(this.B && this.setup.lead && !this.tangled);
      // 371(5) 스풀 마찰 · 줄 저항은 풀려 나가는 줄을 멈출 뿐 채비를 대 끝 쪽으로 되돌리지 않는다(가벼운 채비가 줄에 끌려 공중에 뜨던 것)
      const stopAt = (body: Body, dir: V3): void => {
        const w = dot(sub(body.v, this.tipV), dir);
        if (w > 0) body.v = sub(body.v, scl(dir, w));
      };
      this.integrate(this.A, dt, sliding ? windPush : add(scl(n, T / this.A.m), windPush));
      if (!sliding && T > 0) stopAt(this.A, n);
      if (this.B && this.setup.lead) {
        if (this.tangled) { this.B.p = [...this.A.p]; this.B.v = [...this.A.v]; }
        else {
          const tb = sub(this.tip, this.B.p), lb = len(tb) || 1, nb = scl(tb, 1 / lb);
          this.integrate(this.B, dt, scl(nb, T / this.B.m));
          if (T > 0) stopAt(this.B, nb);
        }
      }
      // 줄 길이 — 끌려 나가는 만큼 풀린다(백래시면 그 자리에서 잠긴다)
      const dNow = len(sub(this.A.p, this.tip));
      if (this.backlash) rope({ p: this.tip, v: this.tipV }, this.A, this.lineOut, true);
      else if (dNow > this.lineOut) this.lineOut = dNow;
      if (this.B && this.setup.lead && !this.tangled) {
        for (let k = 0; k < 2; k++) rope(this.A, this.B, this.setup.lead.lenM, false, this.A.m);
        // 엉킴 — 뒤따르던 몸(무게 대비 저항이 큰 쪽)이 느슨한 채 앞 몸을 따라잡으면 고리가 생겨 감긴다.
        //   팽팽히 뒤따르는 것은 정상(무거운 구멍찌는 찌가 앞 · 가벼운 찌에 무거운 봉돌이면 봉돌이 앞)
        const ab = sub(this.B.p, this.A.p), lab = len(ab) || 1, closing = -dot(sub(this.B.v, this.A.v), scl(ab, 1 / lab));
        const slack = lab < this.setup.lead.lenM * 0.6, catching = closing > 1.5 && this.flightSec > 0.15;
        this.tangleSec = slack && catching ? this.tangleSec + dt : Math.max(0, this.tangleSec - dt * 0.5);
        if (this.tangleSec > 0.3) this.tangled = true;
      }
      // 371(5) 줄에 매달려 오래 떠 있는 아주 가벼운 채비는(8초) 그 아래 수면에 내려앉은 것으로 본다(대 끝에 매달린 채 끝나지 않게)
      if (this.flightSec > 8 && this.A.p[2] > 0) this.A.p[2] = 0;
      if (this.A.p[2] <= 0) {
        this.A.p[2] = 0; this.landAt = [...this.A.p]; this.phase = 'landed'; justLanded = true;
        if (this.B) { this.B.p[2] = Math.max(0, this.B.p[2]); }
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
  reelIn(theta: number, dt: number, reelMps: number, rigMoves = true, lineClock = 1): { taut: boolean; distM: number } {
    if (dt <= 0 || this.phase !== 'landed') return { taut: false, distM: len(sub(this.A.p, this.tip)) };
    { const n = Math.max(1, Math.ceil(dt / SUB_DT)), h = dt / n, th0 = this.theta;
      for (let k = 1; k <= n; k++) { this.stepRod(th0 + ((theta - th0) * k) / n, h, null); this.syncTip(h); } }
    const chord = len(sub(this.A.p, this.tip));
    this.lineOut = Math.max(0.3, this.lineOut - reelMps * dt);
    const taut = this.lineOut <= chord + 1e-3;
    if (taut && rigMoves) {
      // 채비는 물 위(z 0)로 대 끝 아래 땅 자리 쪽으로 끌려온다 — 줄 길이만큼 남게
      const g: V3 = [this.tip[0], this.tip[1], 0], d = sub(this.A.p, g), dl = len(d) || 1;
      const want = Math.sqrt(Math.max(0, this.lineOut * this.lineOut - this.tip[2] * this.tip[2]));
      // 대를 세우며 대 끝이 움직여도 채비가 한 번에 튀지 않게 — 감는 빠르기의 1.5배까지만 끌려온다
      if (dl > want) this.A.p = add(g, scl(d, Math.max(want, dl - reelMps * 1.5 * dt) / dl));
      if (this.B && this.setup.lead) rope(this.A, this.B, this.setup.lead.lenM, true);
    }
    this.payoutLine(); this.lineLaid = this.lineOut;
    this.stepLine(dt * lineClock);   // 371(5) 줄이 자리 잡는 시계(사용자 결정 1.4배 — 줄의 물리는 그대로 · 빠르기만)
    return { taut, distM: len(sub(this.A.p, this.tip)) };
  }

  /**
   * 371(5) 줄은 대 끝 가이드에서 풀려 나온다 — 이미 나간 줄(재질)은 채비 쪽에 그대로 있고, 늘어난 몫만큼 새 줄이 대 끝에 생긴다.
   * 마디 수는 그대로라 채비 끝에서부터 같은 간격으로 옛 줄을 따라 다시 짚는다(대 끝 쪽 마디가 핀에 꽂힌 듯 남지 않게 — 사용자 리포트).
   * 옛 줄 길이를 넘는 마디는 새로 나온 줄이라 대 끝에서 시작한다. 이전 자리(속도)도 같은 자리에서 짚어 운동량을 잇는다.
   */
  private payoutLine(): void {
    const N = this.nodes.length - 1;
    if (N < 1) return;
    const rest = this.lineOut / N, arc: number[] = [0];
    for (let i = N; i > 0; i--) arc.push(arc[arc.length - 1]! + len(sub(this.nodes[i - 1]!, this.nodes[i]!)));
    const total = arc[arc.length - 1]!, P: V3[] = [], Q: V3[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (N - i) * rest;
      if (a >= total) { P.push([...this.nodes[0]!]); Q.push([...this.nodes[0]!]); continue; }
      let k = 1;
      while (k < arc.length - 1 && arc[k]! < a) k++;
      const j0 = N - (k - 1), j1 = N - k, seg = arc[k]! - arc[k - 1]!, t = seg > 1e-9 ? (a - arc[k - 1]!) / seg : 0;
      P.push(add(this.nodes[j0]!, scl(sub(this.nodes[j1]!, this.nodes[j0]!), t)));
      Q.push(add(this.nodesPrev[j0]!, scl(sub(this.nodesPrev[j1]!, this.nodesPrev[j0]!), t)));
    }
    this.nodes = P; this.nodesPrev = Q;
  }

  /** 줄 마디(위치 기반) — 무게 · 공기저항(옆으로 받는 저항이 커 배가 진다 · 줄 따라 미끄러지는 저항은 작다) · 바람 · 땅에 닿으면 멈춤 */
  private stepLine(dt: number): void {
    const N = this.nodes.length - 1;
    if (N < 1) return;
    if (this.phase === 'flight' && this.lineOut > this.lineLaid + 1e-4) { this.payoutLine(); this.lineLaid = this.lineOut; }
    const damp = Math.exp(-2.2 * dt);
    let allDown = true;
    for (let i = 1; i < N; i++) {
      const p = this.nodes[i]!, q = this.nodesPrev[i]!;
      if (p[2] <= 0 && this.phase === 'landed') { this.nodesPrev[i] = [...p]; continue; }
      allDown = false;
      const v = scl(sub(p, q), 1 / dt), rv = sub(v, this.wind);
      const tg = sub(this.nodes[i + 1]!, this.nodes[i - 1]!), tl = len(tg), t1 = tl > 1e-9 ? scl(tg, 1 / tl) : ([0, 0, 0] as V3);
      const along = scl(t1, dot(rv, t1)), across = sub(rv, along);
      const acc: V3 = add([0, 0, -G], add(scl(across, -5), scl(along, -0.15)));   // 옆으로 떨어지는 줄의 끝속도 ≈ 2m/s(0.3mm 나일론)
      const np = add(p, add(scl(sub(p, q), damp), scl(acc, dt * dt)));
      this.nodesPrev[i] = p; this.nodes[i] = np;
    }
    this.nodes[0] = [...this.tip];
    this.nodes[N] = [...this.A.p];
    // 371(5) 공기에 밀려 배가 진 만큼 줄이 더 풀려 나간다(줄 길이 = 대 끝 ~ 채비 직선이 아니라 휜 줄의 길이 — 당겨 펴지 않는다) — 떨어진 뒤 늘어진 줄이 남는다
    if (this.phase === 'flight' && !this.backlash) {
      let arc = 0;
      for (let i = 0; i < N; i++) arc += len(sub(this.nodes[i + 1]!, this.nodes[i]!));
      if (arc > this.lineOut) { this.lineOut = arc; this.lineLaid = arc; }
    }
    const rest2 = this.lineOut / N;
    for (let it = 0; it < 6; it++) for (let i = 0; i < N; i++) {
      const a = this.nodes[i]!, b = this.nodes[i + 1]!, d = sub(b, a), l = len(d);
      if (l <= rest2 || l < 1e-9) continue;
      const c = scl(d, ((l - rest2) / l) * 0.5);
      if (i > 0) this.nodes[i] = add(a, c);
      if (i + 1 < N) this.nodes[i + 1] = sub(b, c);
    }
    for (let i = 1; i < N; i++) if (this.nodes[i]![2] < 0) this.nodes[i]![2] = 0;
    if (this.phase === 'landed' && allDown && this.lineSettledSec === null) this.lineSettledSec = this.flightSec;
    if (this.phase === 'landed') this.flightSec += dt;
  }
}

/** 채비 몸 어림 — 봉돌 · 루어 · 찌(부력 g → 지름) */
export function castBodyOf(kind: 'float' | 'sinker' | 'lure' | 'bare', rigWeightG: number, floatBuoyG: number): { main: CastBody; lead?: CastBody & { lenM: number }; dropM: number } {
  const W = Math.max(0.5, rigWeightG) / 1000;
  const sphere = (massKg: number, densKgM3: number, cd: number): number => { const r = Math.cbrt((3 * massKg) / (4 * Math.PI * densKgM3)); return cd * Math.PI * r * r; };
  if (kind === 'float') {
    const d = 0.014 * Math.cbrt(Math.max(1, floatBuoyG)), floatM = Math.max(0.004, (floatBuoyG * 1.2) / 1000);   // 구멍찌는 자체 무게가 부력쯤(1호 ≈ 12g)
    return { main: { massKg: floatM, cdaM2: 0.47 * Math.PI * d * d / 4 }, lead: { massKg: W, cdaM2: sphere(W, 9000, 0.6) + 0.8e-4, lenM: 1.0 }, dropM: 1.0 };
  }
  if (kind === 'lure') return { main: { massKg: W, cdaM2: sphere(W, 2500, 0.35) }, dropM: 0.3 };   // 머리부터 난다
  return { main: { massKg: W, cdaM2: sphere(W, 11300, 0.45) + (kind === 'bare' ? 0.6e-4 : 0.3e-4) }, dropM: 0.8 };
}

/** 원줄 호수 → 지름(mm) — 나일론 1호 ≈ 0.165mm · 지름은 호수의 제곱근 */
export function lineDiaMmOf(ho: number): number { return 0.165 * Math.sqrt(Math.max(0.2, ho)); }

/**
 * 예상 착수(조준 미리보기 · 시험) — 이상적인 때(놓기 좋은 순간)에 놓았다고 보고 끝까지 돌린다(줄 마디 없이 빠르게).
 */
export function simulateCastLanding(setup: CastSimSetup, spec: CastStyleSpec, fromTheta: number, driveMs: number, releaseAtMs = CAST_HOLD_MS + driveMs, dt = 1 / 240): { land: V3 | null; flightSec: number; tangled: boolean; backlash: boolean } {
  const sim = new CastFlightSim(setup, fromTheta);
  let ms = 0;
  while (ms < releaseAtMs) { ms += dt * 1000; sim.stepSwing(swingThetaAt(spec, fromTheta, ms, driveMs), dt); }
  sim.release();
  // 371(5) 줄 마디도 돌린다 — 배가 진 줄 길이만큼 줄 공기저항이 달라져 실제 착수와 어긋나지 않게
  for (let i = 0; i < 20 / dt && sim.phase === 'flight'; i++) { ms += dt * 1000; sim.stepFlight(swingThetaAt(spec, fromTheta, ms, driveMs), dt); }
  return { land: sim.landAt, flightSec: sim.flightSec, tangled: sim.tangled, backlash: sim.backlash };
}

/** 예상 착수 자취 — 채비 자리(m · 손 기준 틀)를 0.04초마다 */
export interface CastLandingTrace { land: V3 | null; flightSec: number; tangled: boolean; backlash: boolean; path: V3[] }

/**
 * 371(4) 예상 착수를 여러 프레임에 나눠 돈다(조준 미리보기 — 씬이 한 프레임 예산 안에서 `next()`를 부른다).
 * `chunk` 걸음마다 한 번 쉰다. 다 돌면 결과(자취 포함)를 돌려준다.
 */
export function* castLandingSteps(setup: CastSimSetup, spec: CastStyleSpec, fromTheta: number, driveMs: number, releaseAtMs = CAST_HOLD_MS + driveMs, dt = 1 / 240, chunk = 12): Generator<void, CastLandingTrace, void> {
  const sim = new CastFlightSim(setup, fromTheta);
  let ms = 0, n = 0;
  while (ms + dt * 1000 <= releaseAtMs) { ms += dt * 1000; sim.stepSwing(swingThetaAt(spec, fromTheta, ms, driveMs), dt); if (++n % chunk === 0) yield; }
  { const rest = (releaseAtMs - ms) / 1000; if (rest > 1e-6) { sim.stepSwing(swingThetaAt(spec, fromTheta, releaseAtMs, driveMs), rest); ms = releaseAtMs; } }
  sim.release();
  // 371(5) 줄 마디도 돌린다(실제와 같은 줄 길이 · 공기저항)
  const path: V3[] = [[...sim.A.p]];
  let acc = 0;
  for (let i = 0; i < 20 / dt && sim.phase === 'flight'; i++) {
    ms += dt * 1000; sim.stepFlight(swingThetaAt(spec, fromTheta, ms, driveMs), dt);
    acc += dt;
    if (acc >= 0.04) { acc = 0; path.push([...sim.A.p]); }
    if (++n % chunk === 0) yield;
  }
  if (sim.landAt) path.push([...sim.landAt]);
  return { land: sim.landAt, flightSec: sim.flightSec, tangled: sim.tangled, backlash: sim.backlash, path };
}

/** 371(5) 놓는 때 표 — 이 힘에서 가장 멀리 가는 순간(정중앙 기준 ms)과 황동 창 양 끝(보정 뒤)의 착수 */
export interface CastTimingTrace { bestOffMs: number; best: CastLandingTrace; early: CastLandingTrace; late: CastLandingTrace }

/** 창 안 보정 — 창 안에서 놓으면 어긋남의 이만큼만 남는다(나머지는 가장 좋은 순간 쪽으로 당김) */
export const CAST_WINDOW_ASSIST = 0.3;

/**
 * 371(5) 놓는 때 찾기 — 정중앙 −30 · 0 · +30 · +60ms의 착수를 재고 포물선으로 가장 먼 순간을 찾는다(채비 · 힘마다 다르다 — 원투는 정중앙, 찌는 조금 늦게).
 * 그 순간 ± `windowMs` × 보정 몫(창 양 끝에서 놓았을 때 실제로 놓이는 때)의 착수도 함께 잰다(일찍 · 맞게 · 늦게 세 고리).
 */
export function* castTimingSteps(setup: CastSimSetup, spec: CastStyleSpec, fromTheta: number, driveMs: number, windowMs: number): Generator<void, CastTimingTrace, void> {
  const at = CAST_HOLD_MS + driveMs, probe = [-30, 0, 30, 60], d: number[] = [];
  const traces = new Map<number, CastLandingTrace>();
  for (const o of probe) {
    const t = yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + o);
    traces.set(o, t); d.push(t.land ? Math.hypot(t.land[0], t.land[1]) : 0);
  }
  let k = 0;
  for (let i = 1; i < d.length; i++) if (d[i]! > d[k]!) k = i;
  let best = probe[k]!;
  if (k > 0 && k < probe.length - 1) {
    const a = d[k - 1]!, b = d[k]!, c = d[k + 1]!, den = a - 2 * b + c;
    if (den < -1e-6) best = probe[k]! + Math.max(-15, Math.min(15, (30 * (a - c)) / (2 * den)));
  }
  best = Math.round(best);
  const bestT = traces.get(best) ?? (yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + best));
  const half = windowMs * CAST_WINDOW_ASSIST;
  const early = yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + best - half);
  const late = yield* castLandingSteps(setup, spec, fromTheta, driveMs, at + best + half);
  return { bestOffMs: best, best: bestT, early, late };
}

/**
 * 371(5) 창 안 보정 — 실제로 누른 때(`pressOffMs`)를 가장 좋은 순간 쪽으로 당긴 때(창 안에서만)를 돌려준다. 창 밖은 그대로.
 */
export function assistedReleaseOff(pressOffMs: number, bestOffMs: number, windowMs: number): number {
  const d = pressOffMs - bestOffMs;
  if (Math.abs(d) > windowMs) return pressOffMs;
  return bestOffMs + d * CAST_WINDOW_ASSIST;
}

/**
 * 371(5) 그 때까지 휘두른 물리(놓기 전) — 같은 휘두름을 처음부터 다시 돌린다. 창 안 보정은 당겨진 때의 이 물리로 바꿔 놓는다
 * (대 · 채비 자리와 속도가 모두 그 때의 것 — 예상 자리와 실제 착수가 같다 · 채비가 옮겨지는 몫은 수십 ms 동안의 움직임뿐).
 */
export function castSwungTo(setup: CastSimSetup, spec: CastStyleSpec, fromTheta: number, driveMs: number, releaseAtMs: number, dt = 1 / 240): CastFlightSim {
  const sim = new CastFlightSim(setup, fromTheta);
  let ms = 0;
  while (ms + dt * 1000 <= releaseAtMs) { ms += dt * 1000; sim.stepSwing(swingThetaAt(spec, fromTheta, ms, driveMs), dt); }
  const rest = (releaseAtMs - ms) / 1000;
  if (rest > 1e-6) sim.stepSwing(swingThetaAt(spec, fromTheta, releaseAtMs, driveMs), rest);
  return sim;
}

/** 371(5) 그 때 놓았을 때의 채비 속도(찌 채비는 봉돌도) */
export function castReleaseVelocity(setup: CastSimSetup, spec: CastStyleSpec, fromTheta: number, driveMs: number, releaseAtMs: number, dt = 1 / 240): { a: V3; b: V3 | null } {
  const sim = castSwungTo(setup, spec, fromTheta, driveMs, releaseAtMs, dt);
  return { a: [...sim.A.v], b: sim.B ? [...sim.B.v] : null };
}
