/**
 * @file WaveField.ts
 * @description MOTION_FX 1단계(2026-12-04) — 물 위를 퍼져 나가는 파도 띠 모형(순수 TS · 렌더 없음).
 *
 * 사용자 지시 — 「작은배/큰배가 지나가면서 파도를 만들고 그 파도가 좌/우로 끝까지 가면서 해당 파형이 지나가는 자리에 있던
 * 오브젝트(갯바위 · 양식장 부표 · 부잔교 · 다른 정지한 배 등)들이 영향을 받는 것」 ·
 * 「물에 떨어지는 건 물결이 어선만큼 크지 않아야 해 … 물때도 정도가 다 달라. 몇 물이냐와 물돌이 등」.
 *
 * 모형:
 *  - 파원(배 고물 · 떨어진 것 · 던진 채비 · 뛴 고기)이 고리 하나를 낸다. 고리는 일정한 빠르기로 커지며
 *    2차원 퍼짐(√반지름)과 나이(수명 끝으로 갈수록)만큼 낮아진다.
 *  - 배는 움직이며 0.4초마다 고리를 낸다 — 지난 자리들의 고리가 겹친 바깥 둘레가 V자 항적(켈빈 파)이 된다.
 *    배 고리는 뱃머리 방향을 기억해 그림이 V자 두 갈래만 그릴 수 있다(`arcHalf`).
 *  - 바탕 너울은 실측 파고 · 바람 방향으로(사인 두 개 — 바람 쪽 긴 너울 + 엇갈린 잔물결).
 *  - 물 흐름(떠 있는 것이 흘러가는 빠르기)은 물때(1 ~ 15물 → 조류 세기)와 흐름 단계(물돌이 0.25배 · 중들물/중날물 1.3배)로.
 * 판정(입질 · 미끄러짐 등)에는 쓰지 않는다 — 연출 전용. 게임 시간이 아니라 화면 시간(초)으로 돈다.
 */

/** 파원 종류 — 크기 · 빠르기 · 수명이 다르다(떨어진 것은 어선보다 훨씬 작다) */
export type WaveSourceKind = 'boat_large' | 'boat_small' | 'drop' | 'cast' | 'fish' | 'wade';

export interface WaveKindSpec {
  /** 처음 높이(배 큰 것 = 1) */
  amp: number;
  /** 고리가 커지는 빠르기(px/초 — 세상 좌표) */
  speed: number;
  /** 수명(초) */
  life: number;
  /** 띠 폭(px) — 이 폭 안에 있으면 띠가 지나가는 중이다 */
  width: number;
}

/** 종류별 기본값 — 배 큰 것을 1로 둔다. 떨어진 것 · 던진 채비는 0.1 안팎(사용자 「어선만큼 크지 않아야」) */
export const WAVE_KINDS: Readonly<Record<WaveSourceKind, WaveKindSpec>> = {
  boat_large: { amp: 1.0, speed: 72, life: 11, width: 20 },
  boat_small: { amp: 0.6, speed: 64, life: 8.5, width: 15 },
  fish: { amp: 0.22, speed: 46, life: 2.6, width: 8 },
  wade: { amp: 0.14, speed: 40, life: 2.2, width: 6 },
  drop: { amp: 0.12, speed: 42, life: 2.0, width: 6 },
  cast: { amp: 0.09, speed: 40, life: 1.8, width: 5 },
};

export interface WaveRing {
  x: number;
  y: number;
  kind: WaveSourceKind;
  /** 처음 높이(종류 기본 × 크기) */
  amp: number;
  speed: number;
  life: number;
  width: number;
  /** 나이(초) */
  age: number;
  /** 배 고리: 뱃머리 방향(라디안 · 0 = 위 · 시계 방향). 없으면 둥근 고리 */
  heading?: number;
}

/** 바탕 너울 · 물 흐름 조건 */
export interface WaveEnv {
  /** 실측 파고(m) */
  waveM: number;
  /** 바람 세기(m/s) */
  windMs: number;
  /** 바람이 불어오는 쪽(북 0 · 동 90 · 도) */
  windFromDeg: number;
  /** 물때 조류 세기(0 ~ 1 — 조금 0 · 사리 1) */
  currentStrength: number;
  /** 흐름 단계 배율(물돌이 0.25 · 초 0.8 · 중 1.3 · 끝 0.65~0.7) */
  flowMult: number;
}

/** 지금 그 자리의 물 상태 */
export interface WaveSample {
  /** 파도 높이(대략 −1.5 ~ 1.5 — 바탕 너울 + 고리) */
  h: number;
  /** 고리만의 높이(바탕 너울 빼고 — 「배가 지나간 파도가 왔다」 판정용) */
  wake: number;
}

/** 고리 상한 — 넘치면 가장 오래된 것부터 버린다 */
export const WAVE_RING_CAP = 360;
/** 배가 고리를 내는 간격(초) */
export const BOAT_RING_EVERY = 0.4;
/** 배 고리의 V자 반폭(라디안) — 뱃머리 수직선 앞뒤로 이만큼만 그린다(켈빈 각 19.5°의 바깥 둘레 쪽) */
export const BOAT_ARC_HALF = 0.62;

/** 고리의 지금 반지름(px) */
export function ringRadius(r: WaveRing): number {
  return r.age * r.speed;
}

/** 고리의 지금 높이 — 수명 끝으로 갈수록 · 넓게 퍼질수록 낮아진다 */
export function ringAmp(r: WaveRing): number {
  const t = r.age / r.life;
  if (t >= 1) return 0;
  const fade = Math.pow(1 - t, 1.4);
  const spread = 1 / Math.sqrt(1 + ringRadius(r) / 60);
  // 막 생긴 고리는 0.15초 동안 차오른다(점이 툭 튀지 않게)
  const rise = Math.min(1, r.age / 0.15);
  return r.amp * fade * spread * rise;
}

/**
 * 바탕 너울 높이 — 바람 가는 쪽으로 흐르는 긴 너울 + 엇갈린 잔물결.
 * 파고 0.5m에서 높이 약 0.25, 2m에서 약 0.8(배 큰 것 고리 처음 높이가 1).
 */
export function swellHeight(x: number, y: number, t: number, env: WaveEnv): number {
  const a = Math.min(1.1, 0.12 + Math.max(0, env.waveM) * 0.34);
  const to = ((env.windFromDeg + 180) % 360) * (Math.PI / 180);
  const dx = Math.sin(to), dy = -Math.cos(to);
  // 파장 220px · 주기 약 6초(긴 너울) / 파장 70px · 엇갈린 30° · 바람 세기만큼 빠른 잔물결
  const along = x * dx + y * dy;
  const cross = x * (dx * 0.87 - dy * 0.5) + y * (dy * 0.87 + dx * 0.5);
  const w1 = Math.sin((along / 220) * Math.PI * 2 - t * 1.05);
  const chop = Math.min(0.4, 0.05 + Math.max(0, env.windMs) * 0.03);
  const w2 = Math.sin((cross / 70) * Math.PI * 2 - t * (1.6 + env.windMs * 0.08));
  return a * w1 + chop * a * w2;
}

/**
 * 떠 있는 것이 흘러가는 빠르기(px/초) — 물때가 셀수록(사리) · 흐름 단계가 셀수록(중들물 · 중날물) 빠르고,
 * 물돌이에는 거의 멈춘다. 사리 중들물 약 9px/초 · 조금 물돌이 약 0.3px/초.
 */
export function tideDriftSpeed(env: Pick<WaveEnv, 'currentStrength' | 'flowMult'>): number {
  const cs = Math.max(0, Math.min(1, env.currentStrength));
  return (1.2 + cs * 5.8) * Math.max(0, env.flowMult);
}

/** 물 위 파도 띠 모형 — 씬 하나에 하나 */
export class WaveField {
  readonly rings: WaveRing[] = [];
  /** 화면 시간(초) — 바탕 너울 위상 */
  time = 0;
  env: WaveEnv = { waveM: 0.5, windMs: 2, windFromDeg: 270, currentStrength: 0.5, flowMult: 1 };

  /** 파원 하나 — 크기(scale)는 종류 기본값에 곱한다(큰 고기 · 무거운 봉돌 등) */
  emit(kind: WaveSourceKind, x: number, y: number, scale = 1, heading?: number): WaveRing {
    const k = WAVE_KINDS[kind];
    const s = Math.max(0.1, Math.min(3, scale));
    const r: WaveRing = { x, y, kind, amp: k.amp * s, speed: k.speed, life: k.life * Math.min(1.6, 0.7 + s * 0.3), width: k.width, age: 0, heading };
    this.rings.push(r);
    if (this.rings.length > WAVE_RING_CAP) this.rings.splice(0, this.rings.length - WAVE_RING_CAP);
    return r;
  }

  /** 시간을 흘린다(초) — 다 된 고리를 버린다 */
  step(dt: number): void {
    const d = Math.max(0, Math.min(0.25, dt));
    this.time += d;
    let w = 0;
    for (const r of this.rings) {
      r.age += d;
      if (r.age < r.life) this.rings[w++] = r;
    }
    this.rings.length = w;
  }

  /**
   * 그 자리에서 고리 하나가 주는 높이 — 띠 단면은 마루(+) 하나 · 바로 안쪽 골(−)(코사인 한 주기).
   * 배 고리는 V자 두 갈래 각도 밖이면 0.
   */
  ringAt(r: WaveRing, x: number, y: number): number {
    const dx = x - r.x, dy = y - r.y;
    const d = Math.hypot(dx, dy);
    const off = d - ringRadius(r);
    if (off > r.width * 0.5 || off < -r.width * 1.5) return 0;
    if (r.heading !== undefined && !inBoatArc(r.heading, dx, dy)) return 0;
    // s: +0.5(띠 바깥 끝) → 0(마루) → −0.5(골) → −1(작은 둘째 마루) → −1.5(안쪽 끝) — 이어진 모양
    const s = off / r.width;
    let shape: number;
    if (s >= 0) shape = Math.cos(Math.PI * s);
    else {
      const c = Math.cos(Math.PI * 2 * s);
      shape = c * (1 + s / 1.5) * (c < 0 ? 0.5 : 1);
    }
    return ringAmp(r) * shape;
  }

  /** 그 자리의 물 상태(바탕 너울 + 고리 전부) */
  sample(x: number, y: number): WaveSample {
    let wake = 0;
    for (const r of this.rings) wake += this.ringAt(r, x, y);
    return { h: swellHeight(x, y, this.time, this.env) + wake, wake };
  }

  /**
   * 이번 걸음(dt초)에 띠 마루가 그 자리를 지나간 고리 중 가장 높은 것의 높이 — 갯바위 물보라 · 정박한 배 출렁임의 방아쇠.
   * 지나간 것이 없으면 0.
   */
  crossing(x: number, y: number, dt: number): number {
    let best = 0;
    for (const r of this.rings) {
      const dx = x - r.x, dy = y - r.y;
      const d = Math.hypot(dx, dy);
      const now = ringRadius(r), before = now - r.speed * dt;
      if (!(d <= now && d > before)) continue;
      if (r.heading !== undefined && !inBoatArc(r.heading, dx, dy)) continue;
      const a = ringAmp(r);
      if (a > best) best = a;
    }
    return best;
  }

  /** 다 지운다(씬을 다시 열 때) */
  clear(): void {
    this.rings.length = 0;
    this.time = 0;
  }
}

/** 배 고리: 파원에서 그 자리 방향이 뱃머리에 수직인 두 갈래(±BOAT_ARC_HALF) 안인가 — 고물 쪽으로 약간 기운다 */
export function inBoatArc(heading: number, dx: number, dy: number): boolean {
  // 화면 각(0 = 위 · 시계 방향)으로 바꾼다
  const ang = Math.atan2(dx, -dy);
  const right = heading + Math.PI / 2 + 0.25, left = heading - Math.PI / 2 - 0.25;
  return Math.abs(wrapPi(ang - right)) <= BOAT_ARC_HALF || Math.abs(wrapPi(ang - left)) <= BOAT_ARC_HALF;
}

function wrapPi(a: number): number {
  let x = (a + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
}
