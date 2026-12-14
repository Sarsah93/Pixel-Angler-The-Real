/**
 * @file RigDrift.ts
 * @description 383 — 채비 흘림 물리: 대 끝에서 나간 원줄 · 찌 · 목줄 · 봉돌 · 미끼를 마디 몸(위치 기반 물리)으로 흘린다.
 *
 * 사용자 리포트(383): 「채비가 밑걸림처럼 땅에 박혀있지 않은데, 왜 로드를 우측이나 좌측으로 끝까지 각도를 벌리면 텐션이 걸리고, 초릿대 요동치는 지」 ·
 * 「입질 걸지 않은 상태로 감으면 … 너무 많은 텐션 … 릴링을 멈추면 텐션도 그대로 … 다시 처음 착수 때 처럼 서서히 텐션이 풀려야」 ·
 * 「속조류 반영에 따른 채비 유동성 물리 엔진이 들어있지 않은 것 같음」.
 *
 * - 줄은 늘지 않지만 줄어들 수 있다(한쪽 길이 구속) — 느슨하면 휘어 처지고, 팽팽해야 힘이 전해진다.
 *   대 끝에서 각 마디까지의 「줄 따라 길이」도 넘지 않게 묶는다(긴 거리 묶음 — 가벼운 줄 마디가 무거운 봉돌을 끌지 못해 늘어지는 것을 막는다).
 * - 장력은 「몸 전체 운동량 변화 − 바깥 충격(무게 · 부력 · 물 저항 · 바닥 · 수면 · 박힘)」 = 대 끝이 몸에 준 충격으로 셈한다.
 *   채비가 물과 함께 떠 흐르면 거의 0, 옆으로 끌거나 감아 들이면 물을 가르는 저항만큼(수십 ~ 수백 g).
 * - 물 저항은 마디마다 상대 속도의 제곱(½ρC_dA|v|v) — 줄은 옆으로 미는 저항이 길이 방향보다 훨씬 크다(원통 · 길이 방향 2%).
 *   반쯤 암시적으로 풀어(속도 완화) 아주 가벼운 줄 마디도 터지지 않는다.
 * - 감으면 원줄 길이가 줄고, 베일이 열리면 팽팽해지는 만큼 풀린다. 멈추면 봉돌이 다시 가라앉으며 장력이 풀린다.
 *
 * 좌표: 월드 x · y(위) · z, m. 순수 TS — 렌더링 · 브라우저 API 없음.
 */

export interface DriftVec3 {
  x: number;
  y: number;
  z: number;
}

/** 채비 갈래 — 찌 채비(찌 아래 봉돌이 매달림) · 봉돌 채비(원투 — 봉돌이 바닥에) */
export type RigDriftKind = 'float' | 'sinker';

/** 마디 종류 — 대 끝 · 원줄 · 찌 · 목줄 · 봉돌 · 미끼 */
export type RigDriftPartKind = 'tip' | 'line' | 'float' | 'leader' | 'sinker' | 'bait';

export interface RigDriftSpec {
  kind: RigDriftKind;
  /** 원줄 지름(mm) */
  lineDiaMm: number;
  /** 찌 채비 = 찌 아래 수심(찌 → 봉돌, m) · 봉돌 채비 = 봉돌 → 바늘 목줄(m) */
  leaderM: number;
  /** 찌 부력(g — 찌 호수가 지는 무게) · 찌 몸 무게(g) */
  floatBuoyG?: number;
  floatMassG?: number;
  /** 봉돌(g) · 미끼 · 바늘(g) */
  sinkerG: number;
  baitG: number;
  /** 원줄 마디 수(기본 20) */
  linePoints?: number;
  /**
   * 찌 채비 — 유동찌(기본 true): 원줄이 찌 고리를 지나 미끄러진다. 봉돌이 가라앉으며 그 무게로 줄을 끌어 내려
   * 수면에 처진 줄이 펴지고, 찌멈춤(`leaderM`)에서 멈춘다. 감으면 줄이 찌를 거슬러 올라 봉돌이 찌 밑으로 온다.
   * false = 고정찌(찌 아래 길이가 늘 `leaderM` — 줄을 끌지 않는다).
   */
  sliding?: boolean;
}

/** 물 · 바람 · 바닥 — 호출부(엔진 · 게임)가 지도와 흐름 장에서 넘긴다 */
export interface RigDriftEnv {
  /** 그 자리 수면 높이(월드 y) */
  surfaceY(x: number, z: number): number;
  /** 그 자리 바닥 높이(월드 y) */
  bottomY(x: number, z: number): number;
  /** 그 점의 물 흐름(m/s — y는 보통 0) */
  current(x: number, y: number, z: number): DriftVec3;
  /** 바람(공기 속도, m/s) */
  wind: DriftVec3;
}

export interface RigDriftInput {
  /** 대 끝 자리(월드) */
  tip: DriftVec3;
  /** 감는 빠르기(m/s) — 0이면 안 감음 */
  reelMps: number;
  /** 베일이 열려 있으면 팽팽해지는 만큼 줄이 풀린다 */
  bailOpen: boolean;
  /** 바늘이 걸려 그 자리에 박혔다(밑걸림) — 없으면 null */
  pinHook?: DriftVec3 | null;
  /** 뒷줄 견제 — 베일을 연 채 줄을 손가락으로 잡아 더 나가지 않게(찌가 멈추고 미끼가 앞선다) */
  holdLine?: boolean;
}

export interface RigDriftPart {
  kind: RigDriftPartKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** 질량(kg) — 0 = 고정(대 끝) */
  m: number;
  /** 물속 순무게(N, 아래 +) — 찌는 부력을 따로 셈 */
  wN: number;
  /** 옆으로 미는 저항 면적 C_d·A(m²) */
  cda: number;
}

export interface RigDriftState {
  spec: RigDriftSpec;
  parts: RigDriftPart[];
  /** 원줄 마디 수(대 끝 ~ 찌/봉돌 사이 선분 수) */
  nMain: number;
  /** 원줄 길이(m — 대 끝 ~ 찌 · 봉돌) */
  lineOut: number;
  /** 목줄 선분 길이(m) · 봉돌 → 미끼(m) */
  leaderSeg: number;
  /** 찌 → 봉돌 줄 길이(m) — 유동찌는 미끄러져 바뀌고(찌멈춤 `leaderM`까지), 고정찌 · 봉돌 채비는 `leaderM` */
  slideLen: number;
  baitSeg: number;
  /** 대 끝이 받는 힘(kg · 걸러 낸 값) · 방향(대 끝 → 채비 쪽 단위 벡터) */
  tensionKg: number;
  tensionDir: DriftVec3;
  /** 다 감아 대 끝에 닿았다 */
  home: boolean;
  /** 찌 · 봉돌 · 미끼 자리의 번호(찌 없으면 −1) */
  iFloat: number;
  iSinker: number;
  iBait: number;
  /** 미끼가 물보다 얼마나 빨리 옆으로 움직이나(m/s · 0.5초로 고른 값 — 자연스러운 흘림 = 0에 가까움 · 가라앉음은 빼고) */
  baitSlipMps: number;
  /** 봉돌이 자리를 잡았다(찌 채비 = 목줄이 다 펴짐 · 봉돌 채비 = 바닥) */
  settled: boolean;
}

const G = 9.81;
const RHO_W = 1025;
const RHO_AIR = 1.2;
const RHO_NYLON = 1140;
const RHO_LEAD = 11300;
const FLOAT_LEN_M = 0.12;
const LEADER_PTS = 4;
const BAIT_SEG_M = 0.4;
const BOTTOM_MU = 0.6;
/** 유동찌 — 착수 때 찌 밑 줄 · 감아 올린 봉돌이 찌 밑에 닿는 길이(m) */
const SLIDE_START_M = 0.25;
const SLIDE_MIN_M = 0.15;
/** 감지 않을 때 봉돌 순무게의 몇 배 장력이면 줄이 찌를 거슬러 올라가나(고리 마찰) */
const SLIDE_LIFT_K = 1.3;
/** 줄이 길이 방향으로 물을 가를 때 저항 / 옆으로 밀 때 저항 */
const LINE_AXIAL_DRAG = 0.02;
/** 찌 채비 원줄은 수면에 반쯤 잠겨 눕는다 — 물 저항 몫 */
const SURFACE_LINE_WET = 0.5;
const SUB_DT = 1 / 240;
const ITERS = 8;
/** 장력을 거르는 시간 상수(초) */
const TENSION_TAU = 0.18;

function vlen(x: number, y: number, z: number): number {
  return Math.hypot(x, y, z);
}

function mkPart(kind: RigDriftPartKind, p: DriftVec3, m: number, wN: number, cda: number): RigDriftPart {
  return { kind, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, m, wN, cda };
}

/** 납 봉돌 — 무게(kg)로 공 반지름을 셈해 옆 저항 면적(C_d 0.5) */
function leadPart(p: DriftVec3, massKg: number): RigDriftPart {
  const r = Math.cbrt((3 * massKg) / (4 * Math.PI * RHO_LEAD));
  return mkPart('sinker', p, massKg, massKg * G * (1 - RHO_W / RHO_LEAD), 0.5 * Math.PI * r * r);
}

/**
 * 던져 떨어진 채비 — 원줄은 대 끝에서 떨어진 자리까지 곧게(물에 닿은 부분은 수면에) 놓이고, 찌 아래 · 봉돌은 떨어진 자리에서 가라앉기 시작한다.
 * @param slackM 착수 뒤 남는 여유 줄(m — 수면 위 배부름)
 */
export function createRigDrift(spec: RigDriftSpec, tip: DriftVec3, land: DriftVec3, env: RigDriftEnv, slackM = 2): RigDriftState {
  const nMain = Math.max(6, spec.linePoints ?? 20);
  const chord = vlen(land.x - tip.x, land.y - tip.y, land.z - tip.z);
  const lineOut = chord + Math.max(0, slackM);
  const segM = lineOut / nMain;
  const dia = Math.max(0.08, spec.lineDiaMm) / 1000;
  const lineSegMass = RHO_NYLON * Math.PI * (dia / 2) ** 2 * segM;
  const lineW = lineSegMass * G * (1 - RHO_W / RHO_NYLON);   // 물속 순무게(나일론은 물보다 조금 무겁다)
  const lineCda = 1.2 * dia * segM * (spec.kind === 'float' ? SURFACE_LINE_WET : 1);
  const parts: RigDriftPart[] = [mkPart('tip', tip, 0, 0, 0)];
  for (let i = 1; i < nMain; i++) {
    const t = i / nMain;
    const x = tip.x + (land.x - tip.x) * t, z = tip.z + (land.z - tip.z) * t;
    const y = Math.max(env.surfaceY(x, z) - 0.02, tip.y + (land.y - tip.y) * t);
    parts.push(mkPart('line', { x, y, z }, lineSegMass, lineW, lineCda));
  }
  const surf = env.surfaceY(land.x, land.z);
  const sliding = spec.kind === 'float' && spec.sliding !== false;
  const slideLen = sliding ? Math.min(SLIDE_START_M, Math.max(0.2, spec.leaderM)) : Math.max(0.2, spec.leaderM);
  const leaderSeg = slideLen / LEADER_PTS;
  const leaderMass = 2e-5;
  let iFloat = -1;
  let iSinker: number;
  if (spec.kind === 'float') {
    const fm = Math.max(1, spec.floatMassG ?? 6) / 1000;
    iFloat = parts.length;
    parts.push(mkPart('float', { x: land.x, y: surf, z: land.z }, fm, fm * G, 0.8 * 0.02 * 0.05));
    for (let i = 1; i < LEADER_PTS; i++) {
      parts.push(mkPart('leader', { x: land.x, y: surf - 0.05 * i, z: land.z }, leaderMass, leaderMass * G * 0.1, 1.2 * 0.00018 * leaderSeg));
    }
    iSinker = parts.length;
    parts.push(leadPart({ x: land.x, y: surf - 0.2, z: land.z }, Math.max(0.3, spec.sinkerG) / 1000));
  } else {
    iSinker = parts.length;
    parts.push(leadPart({ x: land.x, y: surf - 0.05, z: land.z }, Math.max(1, spec.sinkerG) / 1000));
    for (let i = 1; i < LEADER_PTS; i++) {
      parts.push(mkPart('leader', { x: land.x, y: surf - 0.05, z: land.z }, leaderMass, leaderMass * G * 0.1, 1.2 * 0.00025 * leaderSeg));
    }
  }
  const iBait = parts.length;
  const bm = Math.max(0.3, spec.baitG) / 1000;
  parts.push(mkPart('bait', { x: land.x, y: surf - 0.25, z: land.z }, bm, bm * G * 0.15, 0.9 * 0.008 * 0.02));
  return {
    spec, parts, nMain, lineOut, leaderSeg, slideLen, baitSeg: spec.kind === 'float' ? BAIT_SEG_M : leaderSeg,
    tensionKg: 0, tensionDir: { x: 0, y: 0, z: 0 }, home: false, iFloat, iSinker, iBait, baitSlipMps: 0, settled: false,
  };
}

/** 찌 · 봉돌 아래 마디마다 원줄 끝(찌 · 봉돌)에서 줄 따라 쉬는 길이 */
function tailOf(s: RigDriftState, tail: number[]): void {
  for (let i = s.nMain + 1, acc = 0; i < s.parts.length; i++) { acc += restOf(s, i - 1); tail[i] = acc; }
}

/** 찌 → 봉돌 사이에 실제로 펼쳐진 줄 길이(m) */
function lowerLength(s: RigDriftState): number {
  let L = 0;
  for (let i = s.iFloat; i < s.iSinker; i++) {
    const A = s.parts[i]!, B = s.parts[i + 1]!;
    L += vlen(B.x - A.x, B.y - A.y, B.z - A.z);
  }
  return L;
}

/**
 * 유동찌 고리 — 한 걸음.
 * 아래(찌 → 봉돌)가 봉돌 무게로 팽팽하면 위 원줄을 찌 고리로 끌어 내린다: 베일이 열렸으면 스풀에서(줄 배는 남는다),
 * 스풀이 잠겼거나 뒷줄을 잡았으면 수면에 처진 줄 배부터(옆으로 끄는 물 저항이 빠르기를 정한다) · 줄이 곧으면 찌를 대 쪽으로 끌며.
 * 찌멈춤(`leaderM`)에 닿으면 멈춘다. 줄 배를 다 감은 뒤 더 감거나 대 끝 장력이 봉돌 순무게보다 넉넉히 크면
 * 줄이 찌를 거슬러 올라 봉돌이 찌 밑으로 온다.
 * 바꾼 것이 있으면 true(목줄 쉬는 길이 · `tail`을 다시 셈).
 */
function slideStep(s: RigDriftState, h: number, input: RigDriftInput, reel: number, tail: number[]): boolean {
  const sk = s.parts[s.iSinker]!;
  const W = sk.wN;
  if (W <= 0) return false;
  const vTerm = Math.sqrt((2 * W) / (RHO_W * Math.max(1e-7, sk.cda)));
  const dia = Math.max(0.08, s.spec.lineDiaMm) / 1000;
  const wetL = Math.max(1, s.lineOut * SURFACE_LINE_WET);
  // 처진 줄을 옆으로 끌어 펴는 빠르기 — 봉돌 순무게 = 줄 옆 저항(½ρ C_d d L v²)
  const vBelly = Math.min(vTerm, Math.sqrt(W / (0.5 * RHO_W * 1.2 * dia * wetL)));
  const vAxial = Math.min(vTerm, vBelly / Math.sqrt(LINE_AXIAL_DRAG));
  const maxLen = Math.max(0.2, s.spec.leaderM);
  // 줄 배 = 원줄 길이 − 대 끝 ~ 찌 곧은 거리(남은 여유가 옆으로 휜 몫까지)
  const t = s.parts[0]!, fl = s.parts[s.iFloat]!;
  const belly = s.lineOut - vlen(fl.x - t.x, fl.y - t.y, fl.z - t.z);
  const free = input.bailOpen && !input.holdLine;   // 스풀이 열려 줄이 거저 풀린다
  let d = 0;
  // 줄 배를 다 감아 펴진 줄을 더 감으면 찌는 물 저항으로 버티고 줄이 고리를 거슬러 올라간다(봉돌이 감는 만큼 먼저 올라온다) ·
  // 감지 않을 때는 대 끝 장력이 봉돌 순무게보다 넉넉히 클 때만(당김 · 물살에 버팀)
  const lift = (reel > 0 && belly < 0.15) || (!free && s.tensionKg * G > SLIDE_LIFT_K * W);
  if (lift && s.slideLen > SLIDE_MIN_M) {
    d = -Math.min(s.slideLen - SLIDE_MIN_M, Math.max(reel, 0.5) * h);
  } else if (!lift && s.slideLen < maxLen && s.slideLen - lowerLength(s) < 0.02) {
    const room = maxLen - s.slideLen;
    if (free) {
      // 베일이 열렸다 — 가장 쉬운 길인 스풀에서 풀려 나온다(줄 배는 그대로 남는다)
      d = Math.min(room, vAxial * h); s.lineOut += d;
    } else if (belly > 0.15) {
      // 스풀이 잠겼거나 뒷줄을 잡았다 — 수면에 처진 줄 배를 끌어 편다(빠르기 = 봉돌 순무게 ÷ 줄 옆 물 저항)
      d = Math.min(room, belly - 0.1, vBelly * h);
    } else {
      // 줄이 곧다 — 봉돌이 찌를 대 끝 쪽으로 끌며 내려간다(찌 물 저항 = 봉돌 순무게)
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

/** 선분 (a, a+1)의 쉬는 길이 */
function restOf(s: RigDriftState, a: number): number {
  if (a < s.nMain) return s.lineOut / s.nMain;
  return a === s.iBait - 1 ? s.baitSeg : s.leaderSeg;
}

/** 찌 부력(N, 위 +) — 잠긴 만큼 찌 몸 무게 + 찌 호수만큼의 남는 부력 */
function floatLift(p: RigDriftPart, buoyG: number, surf: number): number {
  const sub = Math.max(0, Math.min(1, (surf - p.y + FLOAT_LEN_M * 0.5) / FLOAT_LEN_M));
  return ((buoyG / 1000) * G + p.wN) * sub;
}

/**
 * 물 · 공기 저항 — 상대 속도를 반쯤 암시적으로 줄인다. 줄 마디(`axis`)는 길이 방향 몫을 따로 약하게.
 * 운동량 변화(kg·m/s)를 `out`에 쓴다.
 */
function applyDrag(p: RigDriftPart, c: DriftVec3, rho: number, h: number, axis: DriftVec3 | null, out: DriftVec3): void {
  const rx = p.vx - c.x, ry = p.vy - c.y, rz = p.vz - c.z;
  if (vlen(rx, ry, rz) < 1e-7 || p.cda <= 0) { out.x = 0; out.y = 0; out.z = 0; return; }
  let nx: number, ny: number, nz: number;
  if (axis) {
    const d = rx * axis.x + ry * axis.y + rz * axis.z;
    const tx = axis.x * d, ty = axis.y * d, tz = axis.z * d;
    const qx = rx - tx, qy = ry - ty, qz = rz - tz;
    const fn = 1 / (1 + 0.5 * rho * p.cda * vlen(qx, qy, qz) * h / p.m);
    const ft = 1 / (1 + 0.5 * rho * p.cda * LINE_AXIAL_DRAG * Math.abs(d) * h / p.m);
    nx = c.x + qx * fn + tx * ft; ny = c.y + qy * fn + ty * ft; nz = c.z + qz * fn + tz * ft;
  } else {
    const f = 1 / (1 + 0.5 * rho * p.cda * vlen(rx, ry, rz) * h / p.m);
    nx = c.x + rx * f; ny = c.y + ry * f; nz = c.z + rz * f;
  }
  out.x = p.m * (nx - p.vx); out.y = p.m * (ny - p.vy); out.z = p.m * (nz - p.vz);
  p.vx = nx; p.vy = ny; p.vz = nz;
}

/**
 * 한 프레임 — 대 끝을 옮기고, 감거나 풀고, 물 · 바람 · 바닥에 맞춰 마디를 흘린다.
 * 상태를 고친다. `tensionKg`는 대 끝이 받는 힘.
 */
export function stepRigDrift(s: RigDriftState, env: RigDriftEnv, dt: number, input: RigDriftInput): void {
  const P = s.parts;
  const tip = P[0]!;
  const dtc = Math.min(0.05, Math.max(0, dt));
  if (dtc <= 0) return;
  // 감기 — 박혀 팽팽하면 더 감기지 않는다(그 힘은 엔진의 밑걸림이 맡는다).
  // 한 프레임에 감은 길이를 작은 걸음마다 나눠 줄인다 — 한꺼번에 줄이면 첫 걸음에 채비가 튕겨 나갔다 멈추기를 되풀이한다(퍽-퍽, 383 사용자 리포트)
  const reel = input.reelMps > 0 && !input.bailOpen && !(input.pinHook && rigSlackM(s) < 0.05) ? input.reelMps : 0;
  const n = Math.max(1, Math.ceil(dtc / SUB_DT));
  const h = dtc / n;
  const tip0 = { x: tip.x, y: tip.y, z: tip.z };
  const buoyG = s.spec.floatBuoyG ?? 3;
  const sliding = s.spec.kind === 'float' && s.spec.sliding !== false;
  // 대 끝에서 각 마디까지 줄 따라 쉬는 길이(긴 거리 묶음) — 목줄 몫은 유동찌가 미끄러질 때만, 원줄 몫은 걸음마다 감긴 길이로
  const tail: number[] = [];
  tailOf(s, tail);
  const teth: number[] = [];
  const ox: number[] = [], oy: number[] = [], oz: number[] = [];
  const dm: DriftVec3 = { x: 0, y: 0, z: 0 };
  const axis: DriftVec3 = { x: 0, y: 0, z: 0 };
  let Jx = 0, Jy = 0, Jz = 0;   // 대 끝이 몸에 준 충격(합)
  for (let k = 0; k < n; k++) {
    const a = (k + 1) / n;
    tip.x = tip0.x + (input.tip.x - tip0.x) * a; tip.y = tip0.y + (input.tip.y - tip0.y) * a; tip.z = tip0.z + (input.tip.z - tip0.z) * a;
    if (reel > 0) s.lineOut = Math.max(0.6, s.lineOut - reel * h);
    if (sliding) slideStep(s, h, input, reel, tail);
    for (let i = 0; i < P.length; i++) teth[i] = i <= s.nMain ? (s.lineOut * i) / s.nMain : s.lineOut + tail[i]!;
    // 1) 힘 → 속도(무게 · 부력 · 물 · 바람 저항) — 바깥 충격은 따로 모은다
    let Ex = 0, Ey = 0, Ez = 0;
    let Px0 = 0, Py0 = 0, Pz0 = 0;
    for (let i = 1; i < P.length; i++) {
      const p = P[i]!;
      ox[i] = p.x; oy[i] = p.y; oz[i] = p.z;
      Px0 += p.m * p.vx; Py0 += p.m * p.vy; Pz0 += p.m * p.vz;
      const surf = env.surfaceY(p.x, p.z);
      const inWater = p.y < surf;
      const fy = p.kind === 'float' ? floatLift(p, buoyG, surf) - p.wN : inWater ? -p.wN : -p.m * G;
      p.vy += (fy / p.m) * h; Ey += fy * h;
      let ax: DriftVec3 | null = null;
      if ((p.kind === 'line' || p.kind === 'leader') && i + 1 < P.length) {
        const A = P[i - 1]!, B = P[i + 1]!;
        const L = vlen(B.x - A.x, B.y - A.y, B.z - A.z);
        if (L > 1e-6) { axis.x = (B.x - A.x) / L; axis.y = (B.y - A.y) / L; axis.z = (B.z - A.z) / L; ax = axis; }
      }
      applyDrag(p, inWater ? env.current(p.x, p.y, p.z) : env.wind, inWater ? RHO_W : RHO_AIR, h, ax, dm);
      Ex += dm.x; Ey += dm.y; Ez += dm.z;
      p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
    }
    // 2) 구속 — 줄은 늘지 않는다(줄어드는 건 자유) · 대 끝 긴 거리 묶음 · 수면 · 바닥 · 박힌 바늘
    let Cx = 0, Cy = 0, Cz = 0;   // 수면 · 바닥 · 박힘이 준 충격
    for (let it = 0; it < ITERS; it++) {
      for (let i = 0; i < P.length - 1; i++) {
        const A = P[i]!, B = P[i + 1]!;
        const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
        const d = vlen(dx, dy, dz);
        const rest = restOf(s, i);
        if (d <= rest || d < 1e-9) continue;
        const wa = A.m > 0 ? 1 / A.m : 0, wb = 1 / B.m;
        const corr = (d - rest) / (wa + wb);
        const ux = dx / d, uy = dy / d, uz = dz / d;
        if (wa > 0) { A.x += ux * corr * wa; A.y += uy * corr * wa; A.z += uz * corr * wa; }
        B.x -= ux * corr * wb; B.y -= uy * corr * wb; B.z -= uz * corr * wb;
      }
      for (let i = 1; i < P.length; i++) {
        const p = P[i]!;
        const dx = p.x - tip.x, dy = p.y - tip.y, dz = p.z - tip.z;
        const d = vlen(dx, dy, dz);
        if (d > teth[i]! && d > 1e-9) { const f = teth[i]! / d; p.x = tip.x + dx * f; p.y = tip.y + dy * f; p.z = tip.z + dz * f; }
      }
      for (let i = 1; i < P.length; i++) {
        const p = P[i]!;
        const bed = env.bottomY(p.x, p.z) + 0.01;
        if (p.y < bed) { Cy += p.m * (bed - p.y) / h; p.y = bed; }
        // 찌 채비의 원줄은 물 위에 눕는다(수면 바로 아래까지만)
        if (s.spec.kind === 'float' && p.kind === 'line') {
          const lo = env.surfaceY(p.x, p.z) - 0.03;
          if (p.y < lo) { Cy += p.m * (lo - p.y) / h; p.y = lo; }
        }
      }
      if (input.pinHook) {
        const b = P[s.iBait]!, q = input.pinHook;
        Cx += b.m * (q.x - b.x) / h; Cy += b.m * (q.y - b.y) / h; Cz += b.m * (q.z - b.z) / h;
        b.x = q.x; b.y = q.y; b.z = q.z;
      }
    }
    // 3) 새 속도 · 바닥 마찰
    let Px1 = 0, Py1 = 0, Pz1 = 0;
    for (let i = 1; i < P.length; i++) {
      const p = P[i]!;
      p.vx = (p.x - ox[i]!) / h; p.vy = (p.y - oy[i]!) / h; p.vz = (p.z - oz[i]!) / h;
      if (p.kind !== 'line' && p.kind !== 'float' && p.y <= env.bottomY(p.x, p.z) + 0.011) {
        const vh = Math.hypot(p.vx, p.vz);
        const stop = BOTTOM_MU * Math.max(0, p.wN / p.m) * h;
        const f = vh > stop ? (vh - stop) / vh : 0;
        Cx += p.m * (p.vx * f - p.vx); Cz += p.m * (p.vz * f - p.vz);
        p.vx *= f; p.vz *= f;
        if (p.vy < 0) { Cy -= p.m * p.vy; p.vy = 0; }
      }
      Px1 += p.m * p.vx; Py1 += p.m * p.vy; Pz1 += p.m * p.vz;
    }
    // 운동량 변화 = 바깥 충격(무게 · 저항 · 바닥 · 수면 · 박힘) + 대 끝 충격
    Jx += (Px1 - Px0) - Ex - Cx; Jy += (Py1 - Py0) - Ey - Cy; Jz += (Pz1 - Pz0) - Ez - Cz;
  }
  // 대 끝이 받는 힘 = 몸에 준 힘의 반대(줄은 대 끝을 채비 쪽으로 당긴다)
  const fx = -Jx / dtc, fy = -Jy / dtc, fz = -Jz / dtc;
  const fN = vlen(fx, fy, fz);
  // 대 끝을 채비 쪽으로 당기는 몫만 장력 — 느슨한 줄은 밀지 못한다(셈 떨림)
  const p1 = P[1]!;
  const pull = fx * (p1.x - tip.x) + fy * (p1.y - tip.y) + fz * (p1.z - tip.z) >= 0 ? fN : 0;
  s.tensionKg += (pull / G - s.tensionKg) * (1 - Math.exp(-dtc / TENSION_TAU));
  if (fN > 1e-6) s.tensionDir = { x: fx / fN, y: fy / fN, z: fz / fN };
  // 베일이 열렸으면 팽팽해지는 만큼 줄이 풀린다 · 뒷줄 견제는 더 나가지 않게
  if (input.bailOpen && !input.holdLine && rigSlackM(s) < 0.05) s.lineOut = mainLength(s) + 0.05;
  s.home = s.lineOut <= 0.7;
  // 미끼가 물보다 빨리(옆으로) 움직이는 정도 — 가라앉는 것은 자연스러우니 수평만 · 마디 떨림을 걸러 0.5초로 고르게
  const b = P[s.iBait]!;
  const cb = env.current(b.x, b.y, b.z);
  const slip = Math.hypot(b.vx - cb.x, b.vz - cb.z);
  s.baitSlipMps += (slip - s.baitSlipMps) * (1 - Math.exp(-dtc / 0.5));
  const sk = P[s.iSinker]!;
  const onBed = sk.y <= env.bottomY(sk.x, sk.z) + 0.05;
  s.settled = s.spec.kind === 'float' ? onBed || P[s.iFloat]!.y - sk.y > s.spec.leaderM * 0.85 : onBed;
}

/** 대 끝 ~ 찌(봉돌)까지 원줄이 실제로 펼쳐진 길이(m) */
export function mainLength(s: RigDriftState): number {
  let L = 0;
  for (let i = 0; i < s.nMain; i++) {
    const A = s.parts[i]!, B = s.parts[i + 1]!;
    L += vlen(B.x - A.x, B.y - A.y, B.z - A.z);
  }
  return L;
}

/** 원줄 여유(m) — 쉬는 길이 − 펼쳐진 길이(0에 가까우면 팽팽) */
export function rigSlackM(s: RigDriftState): number {
  return s.lineOut - mainLength(s);
}
