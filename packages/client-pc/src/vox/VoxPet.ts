/**
 * @file VoxPet.ts
 * @description 364차 — 반려동물 복셀 인형 → 8방향 × 23자세 시트 (순수 함수 — DOM 없음 · 웹 워커가 부른다)
 *
 * 사용자 결정(`.agents/PET_SPEC.md` §1 — 2026-12-06): 「복셀 굽기 8방향」 — 주인공과 같은 1px · 같은 각도(20° 내려다봄) · 왼쪽 위 빛.
 * 품종 몸틀(`PetBody`) · 무늬(`PetCoat`)를 숫자로 받아 부위(타원체 · 원뿔 · 캡슐)를 놓고, 0.5칸 점 구름을 화면에 찍는다(깊이 버퍼).
 *  - 성장 단계마다 따로 굽는다 — 새끼는 몸을 줄이고 머리는 덜 줄인다(SD · 큰 머리) · 노령은 주둥이 둘레 털빛이 바랜다.
 *  - 모형은 머리가 +Y(보는 사람 쪽)를 본다 — 방향 0(아래)이면 얼굴이 보인다. 돌리기는 사람 복셀(`render.mjs` raycast)과 같은 식.
 *  - 명암 = 색 하나에서 네 단(`ramp` — 테두리 · 그늘 · 기본 · 밝음) · 바깥 테 = 그 색의 가장 짙은 단 · 겹치는 부위 경계(다리 앞뒤) = 한 단 짙게.
 *  - 눈 · 코는 점 도장(2 × 2 눈 · 1 × 1 코) — 깊이 시험으로 보이는 쪽만.
 */
import type { PetBreed, PetBreedId, PetGrowth, PetWalkGear } from '@tra/core';
import { PET_BREEDS, PET_GROWTH_SCALE } from '@tra/core';
import { ramp } from './render.mjs';
import { DEPTH_COT, DEPTH_EMPTY, DEPTH_Q } from './depth.js';
export { DEPTH_COT, DEPTH_EMPTY, DEPTH_Q } from './depth.js';

export const PET_CELL = 64;
/** 발 줄(칸 안 y) */
export const PET_FOOT_Y = 58;
const GX = 32;
const PITCH = (20 * Math.PI) / 180, CP = Math.cos(PITCH), SP = Math.sin(PITCH);
const LIGHT = (() => { const l = [-0.62, 0.5, 0.62]; const n = Math.hypot(...l); return l.map((x) => x / n) as [number, number, number]; })();

export type PetAnim = 'idle' | 'walk' | 'trot' | 'run' | 'sit' | 'lie' | 'sleep' | 'eat' | 'stretch' | 'beg' | 'sniff';
/** 열 차례 — 대기 2 · 걷기 8 · 달리기 6 · 앉기 · 엎드리기 · 잠 · 먹기 2 · 기지개 · 조르기 · 냄새 2 · 409(9) 빠른걸음 8(끝에 붙인다) */
export const PET_SEQ: Readonly<Record<PetAnim, readonly [number, number]>> = {
  idle: [0, 2], walk: [2, 8], run: [10, 6], sit: [16, 1], lie: [17, 1], sleep: [18, 1], eat: [19, 2], stretch: [21, 1], beg: [22, 1], sniff: [23, 2], trot: [25, 8],
};
export const PET_COLS = 33;
/** 8방향(행 차례) — 사람 복셀과 같다 */
export const PET_DIRS = ['down', 'downright', 'right', 'upright', 'up', 'upleft', 'left', 'downleft'] as const;
export type PetDir = typeof PET_DIRS[number];
const DIR_DEG = [0, 45, 90, 135, 180, 225, 270, 315];

/** 그림 판 — 모형 · 자세를 바꾸면 올린다(브라우저 저장의 옛 시트를 버린다) */
export const PET_VOX_VER = 'pv409a';   // 409(9) 다리 관절(앞 두 마디 · 뒤 세 마디) · 네 발 차례 걷기 · 빠른걸음 · 달리기   // 370(2) 깊이 지도를 함께 굽는다(목줄 입체 가림)
// 옛 판 —   // 368(3) 숙인 자세 해부 — 앞몸 낮춤 · 앞다리 굽힘 · 두 마디 목   // 368(2) 고개 숙임(먹기 · 냄새 맡기 — 코가 아래) · 냄새 맡기 자세
/** 368(2) 하네스를 채운 시트는 따로(목걸이 = 옛 키 그대로) */
export function petSheetKey(breedId: PetBreedId, growth: PetGrowth, gear: PetWalkGear = 'collar'): string {
  return `${PET_VOX_VER}_${breedId}_${growth}${gear === 'collar' ? '' : `_${gear}`}`;
}

type V3 = [number, number, number];
type Part = 'body' | 'head' | 'muzzle' | 'ear' | 'legFL' | 'legFR' | 'legBL' | 'legBR' | 'tail' | 'mane' | 'beard';
interface Prim { part: Part; kind: 'ell' | 'cone'; c?: V3; r?: V3; a?: V3; b?: V3; r0?: number; r1?: number; bb: [V3, V3] }

const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const deg = (d: number): number => (d * Math.PI) / 180;

function ell(part: Part, c: V3, r: V3): Prim {
  const m = Math.max(...r) + 0.6;
  return { part, kind: 'ell', c, r, bb: [sub3(c, [m, m, m]), add3(c, [m, m, m])] };
}
function cone(part: Part, a: V3, b: V3, r0: number, r1: number): Prim {
  const m = Math.max(r0, r1) + 0.6;
  return { part, kind: 'cone', a, b, r0, r1, bb: [[Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m], [Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m]] };
}
function sdf(p: Prim, x: number, y: number, z: number): number {
  if (p.kind === 'ell') {
    const c = p.c!, r = p.r!;
    const dx = (x - c[0]) / r[0], dy = (y - c[1]) / r[1], dz = (z - c[2]) / r[2];
    return (Math.sqrt(dx * dx + dy * dy + dz * dz) - 1) * Math.min(r[0], r[1], r[2]);
  }
  const a = p.a!, b = p.b!;
  const ab = sub3(b, a), ap: V3 = [x - a[0], y - a[1], z - a[2]];
  const L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
  const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2));
  const qx = ap[0] - ab[0] * t, qy = ap[1] - ab[1] * t, qz = ap[2] - ab[2] * t;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (p.r0! + (p.r1! - p.r0!) * t);
}

/** 한 장면의 자세 값 */
interface PoseP {
  /** 발 자리(앞왼 · 앞오 · 뒤왼 · 뒤오) — [어깨 · 엉덩이 아래에서 앞으로, 땅에서 든 높이] · 다리 길이의 배. 없으면 바로 아래에 디딘다 */
  step?: readonly (readonly [number, number])[];
  /** 몸 들썩(칸) */
  bob: number;
  /** 몸 기울기(도 — + = 앞이 들림) */
  pitch: number;
  /** 머리 내림(칸) · 앞으로(칸) · 옆으로 돌림(도) */
  headDrop: number; headFwd: number; headTurn: number;
  /** 꼬리 들어 올림(도) · 옆으로 흔듦(도) */
  tailUp: number; tailSway: number;
  /** 앉기(뒤를 내림) · 엎드리기(다리를 접음) · 기지개(앞을 내림) */
  sit?: boolean; lie?: boolean; bow?: boolean;
  /** 한 앞발 들기(조르기) */
  pawUp?: boolean;
  eyesClosed?: boolean;
  /** 머리를 바닥까지(먹기) — 바닥에서 코끝까지 띄울 칸 */
  headFloor?: number;
  /** 368(2) 고개 숙임(도 — + = 코가 아래 · 귀가 앞으로). 없으면 머리를 세운 채(옛 먹기 자세는 목이 뒤집혀 보였다) */
  headPitch?: number;
  /** 368(3) 앞다리 굽힘(도) — 팔꿈치가 뒤로 빠지며 앞몸이 낮아진다(바닥에 코를 댈 때) */
  frontBend?: number;
  /** 숨쉬기(몸 굵기 배) */
  breathe: number;
}

/**
 * 409(9) 걸음새 — 발마다 디딤이 시작되는 때(한 바퀴의 몫 · 앞왼 · 앞오 · 뒤왼 · 뒤오) · 땅에 있는 몫(duty) · 디딘 동안 뒤로 가는 거리(span) · 드는 높이(다리 길이의 배)
 * · 다리가 낼 수 있는 가장 빠른 박자(초당 바퀴 — 다리 16칸 기준 · 짧은 다리는 √만큼 더 빠르다).
 */
const GAITS = {
  walk: { at: [0.25, 0.75, 0, 0.5], duty: 0.62, span: 0.86, lift: 0.17, hz: 2.2 },
  trot: { at: [0, 0.5, 0.5, 0], duty: 0.48, span: 0.92, lift: 0.24, hz: 3 },
  run: { at: [0.55, 0.45, 0, 0.1], duty: 0.3, span: 1.05, lift: 0.34, hz: 3.6 },
} as const;
export type PetGaitName = keyof typeof GAITS;
/** 이 때(u = 0 ~ 1)의 네 발 — 디딘 발은 몸이 가는 만큼 곧게 뒤로(미끄러지지 않는다) · 드는 발은 반 보폭 앞으로 넘긴다 */
function steps(g: PetGaitName, u: number): [number, number][] {
  const { at, duty, span, lift } = GAITS[g];
  return at.map((o) => {
    const p = (((u - o) % 1) + 1) % 1;
    if (p < duty) return [span * (0.5 - p / duty), 0];
    const q = (p - duty) / (1 - duty);
    return [span * (-Math.cos(q * Math.PI) * 0.5), lift * Math.sin(q * Math.PI)];
  });
}
/** 409(9) 이 몸이 그 걸음새로 한 바퀴에 가는 거리(px) · 가장 빠른 박자(초당 바퀴) */
export function petGaitOf(breedId: PetBreedId, growth: PetGrowth, g: PetGaitName): { px: number; hz: number } {
  const B = PET_BREEDS[breedId].body, sc = scales(growth), len = B.leg * sc.leg + B.girth * sc.body * 0.27 - 0.9;
  return { px: (GAITS[g].span * len) / GAITS[g].duty, hz: GAITS[g].hz * Math.sqrt(16 / len) };
}

function poseOf(anim: PetAnim, i: number, cat: boolean): PoseP {
  const base: PoseP = { bob: 0, pitch: 0, headDrop: 0, headFwd: 0, headTurn: 0, tailUp: cat ? 35 : 20, tailSway: 0, breathe: 1 };
  switch (anim) {
    case 'idle': return { ...base, breathe: i ? 1.03 : 1, tailSway: i ? 8 : -8 };
    case 'walk': {
      // 네 발 차례 걷기 — 뒤왼 · 앞왼 · 뒤오 · 앞오. 고개는 앞발을 디딜 때마다 조금 숙는다
      const u = i / 8, ph = u * Math.PI * 2;
      return { ...base, step: steps('walk', u), bob: -0.35 - Math.cos(ph * 2) * 0.25, headDrop: 0.35 + Math.sin(ph * 2) * 0.35, tailSway: Math.sin(ph) * 10, tailUp: cat ? 55 : 30 };
    }
    case 'trot': {
      // 빠른걸음 — 대각선 두 발이 함께(앞왼 + 뒤오 · 앞오 + 뒤왼) · 디딤이 바뀔 때 가장 낮다
      const u = i / 8;
      return { ...base, step: steps('trot', u), bob: Math.abs(Math.sin(u * Math.PI * 2)) * 0.9 - 0.5, tailSway: Math.sin(u * Math.PI * 2) * 8, tailUp: cat ? 40 : 25 };
    }
    case 'run': {
      // 달리기 — 뒷발 둘이 이어 차고 앞발 둘이 이어 받는다. 뒷발이 찰 때 앞이 들리고 앞발이 받을 때 뒤가 들린다
      const u = i / 6, ph = (u - 0.15) * Math.PI * 2;
      return { ...base, step: steps('run', u), bob: Math.max(0, -Math.cos(ph * 2)) * 1.2 - 0.3, pitch: Math.cos(ph) * 6, tailUp: cat ? 25 : 10, tailSway: 0 };
    }
    case 'sit': return { ...base, sit: true, tailUp: -70 };
    case 'beg': return { ...base, sit: true, pawUp: true, tailUp: -70, headDrop: -0.5 };
    case 'lie': return { ...base, lie: true, tailUp: -40 };
    case 'sleep': return { ...base, lie: true, headDrop: 2.2, headFwd: 0.8, headTurn: 28, eyesClosed: true, tailUp: -60, tailSway: 60 };
    // 368(3) 먹기 — 앞몸을 낮추고(몸 −14°) 앞다리를 굽힌 채 목을 앞으로 길게 뻗어 코를 바닥에 · 등 → 목 → 정수리가 한 곡선
    case 'eat': return { ...base, headFloor: i ? 0.9 : 0.5, headFwd: 4.2, headPitch: 58, pitch: -14, frontBend: 26, tailUp: cat ? 40 : 25 };
    // 368(2) 냄새 맡기(인사 · 냄새 따라가기) — 고개를 반쯤 숙이고 코를 앞으로 · 꼬리 흔듦
    case 'sniff': return { ...base, headDrop: i ? 2.4 : 1.9, headFwd: 2.2, headPitch: 36, pitch: -6, frontBend: 10, tailUp: cat ? 45 : 35, tailSway: i ? 14 : -14 };
    case 'stretch': return { ...base, bow: true, pitch: -14, tailUp: cat ? 70 : 45, headDrop: 1.5 };
  }
}

/** 성장 단계 몸 크기 → 부위 축척 */
function scales(g: PetGrowth): { body: number; head: number; leg: number } {
  const s = PET_GROWTH_SCALE[g];
  return { body: s, head: Math.pow(s, 0.5), leg: Math.pow(s, 1.05) };
}

/** 자세 → 부위 목록(모형 좌표 — 머리 +Y · 위 +Z · 발바닥 z = 0) · 눈 · 코 자리 */
function buildPet(breed: PetBreed, growth: PetGrowth, pp: PoseP): { prims: Prim[]; eyes: V3[]; nose: V3 | null; headC: V3; headR: number; frame: BodyFrame } {
  const B = breed.body, cat = breed.species === 'cat';
  const sc = scales(growth);
  const fur = B.fur;
  const fluff = 1 + fur * 0.22;
  const L = B.length * sc.body, G = B.girth * sc.body * pp.breathe * fluff, legH = B.leg * sc.leg, H = B.head * sc.head * (1 + fur * 0.12);
  const prims: Prim[] = [];
  const hipZ = (pp.lie ? Math.max(1.2, G * 0.32) : legH + G * 0.42) + pp.bob;
  const bodyC: V3 = [0, 0, hipZ];
  // 몸 기울기: 앞(+Y) 점을 z로 들어 올린다
  const pitch = deg(pp.sit ? 32 : pp.pitch);
  const tilt = (p: V3): V3 => {
    const dy = p[1] - bodyC[1], dz = p[2] - bodyC[2];
    return [p[0], bodyC[1] + dy * Math.cos(pitch) - dz * Math.sin(pitch), bodyC[2] + dy * Math.sin(pitch) + dz * Math.cos(pitch)];
  };
  // 앉으면 엉덩이를 바닥으로 — 몸 중심을 뒤로 · 아래로
  const sitDrop = pp.sit ? (hipZ - G * 0.5) * 0.9 : 0;
  const lift = (p: V3): V3 => [p[0], p[1], p[2] - sitDrop * (0.5 - Math.min(0.5, Math.max(-0.5, p[1] / Math.max(1, L)))) ];
  const T = (p: V3): V3 => lift(tilt(p));
  // 몸통 — 가슴이 조금 굵다(핏불은 더)
  const chestK = B.stocky ? 1.22 : 1.06;
  prims.push(ell('body', T([0, -L * 0.14, hipZ]), [G * 0.46, L * 0.36, G * 0.44]));
  prims.push(ell('body', T([0, L * 0.18, hipZ + G * 0.04]), [G * 0.5 * chestK, L * 0.3, G * 0.5 * chestK]));
  if (fur > 0.75) prims.push(ell('mane', T([0, L * 0.3, hipZ + G * 0.25]), [G * 0.62, G * 0.45, G * 0.55]));
  const legR = Math.max(1.1, (cat ? 0.11 : B.stocky ? 0.17 : 0.13) * G + 0.4) * (1 + fur * 0.25);
  // 409(9) 관절 — 앞다리 두 마디(팔꿈치는 뒤로) · 뒷다리 세 마디(무릎은 앞 · 발뒤꿈치는 뒤). 뼈 길이는 서 있을 때보다 6% 길어 늘 조금 굽어 있다
  const legLen = legH + G * 0.27 - 0.9;
  const legs: [Part, number, number][] = [['legFL', -1, 1], ['legFR', 1, 1], ['legBL', -1, -1], ['legBR', 1, -1]];
  /** a → c 사이에서 bend 쪽(+1 앞 · −1 뒤)으로 굽는 관절 자리(두 뼈 l1 · l2) */
  const joint = (a: V3, c: V3, l1: number, l2: number, bend: number): V3 => {
    const dy = c[1] - a[1], dz = c[2] - a[2], d = Math.max(0.01, Math.min(l1 + l2 - 0.01, Math.hypot(dy, dz))), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * bend, ny = dy / d, nz = dz / d;
    return [a[0] + (c[0] - a[0]) * (k / d), a[1] + ny * k - nz * h, a[2] + nz * k + ny * h];
  };
  legs.forEach(([part, sx, sy], li) => {
    const front = sy > 0;
    const top = T([sx * G * 0.26, sy * L * 0.33, hipZ - G * 0.15]);
    let foot: V3, jointed = false;
    if (pp.lie) {
      // 접은 다리 — 앞발은 앞으로 내밀고 뒷다리는 몸 옆에 접는다
      foot = front ? [sx * G * 0.22, top[1] + L * 0.28, 0.9] : [sx * G * 0.42, top[1] + L * 0.05, 0.9];
      if (pp.headTurn && front) foot = [sx * G * 0.18, top[1] + L * 0.22, 0.9];
    } else if (pp.sit && !front) {
      foot = [sx * G * 0.34, top[1] + L * 0.18, 0.9];   // 뒷다리 접고 앉음
    } else if (pp.bow && front) {
      foot = [sx * G * 0.22, top[1] + legH * 0.9, 0.9];
    } else if (pp.pawUp && front && sx < 0) {
      foot = [sx * G * 0.22, top[1] + legH * 0.45, top[2] * 0.55];
    } else {
      const [fy, fz] = pp.step?.[li] ?? [0, 0];
      foot = [sx * G * 0.24, top[1] + fy * legLen, 0.9 + fz * legLen];
      jointed = !(front && (pp.frontBend || pp.sit));
    }
    if (front && pp.frontBend && !pp.lie && !pp.sit && !pp.bow) {
      // 368(3) 굽힌 앞다리 — 어깨 → 팔꿈치(뒤로 빠짐) → 발. 다리 길이는 그대로라 앞몸이 낮아진 만큼 꺾인다
      const b = deg(pp.frontBend), seg = (legH * 0.98) / 2;
      const midZ = (top[2] + foot[2]) / 2;
      const elbow: V3 = [(top[0] + foot[0]) / 2, (top[1] + foot[1]) / 2 - Math.sin(b) * seg * 0.9, midZ + Math.sin(b) * seg * 0.15];
      prims.push(cone(part, top, elbow, legR * 1.08, legR * 0.98));
      prims.push(cone(part, elbow, foot, legR * 0.98, legR * 0.9));
    } else if (jointed && front) {
      const elbow = joint(top, foot, legLen * 0.54, legLen * 0.52, -1);
      prims.push(cone(part, top, elbow, legR * 1.12, legR * 0.98), cone(part, elbow, foot, legR * 0.98, legR * 0.86));
    } else if (jointed) {
      const fy = (foot[1] - top[1]) / legLen, tilt = deg(16) + Math.atan(fy) * 0.8, m = legLen * 0.32;
      const hock: V3 = [foot[0], foot[1] - Math.sin(tilt) * m, foot[2] + Math.cos(tilt) * m], knee = joint(top, hock, legLen * 0.38, legLen * 0.38, 1);
      prims.push(cone(part, top, knee, legR * 1.4, legR * 1.12), cone(part, knee, hock, legR * 1.08, legR * 0.82), cone(part, hock, foot, legR * 0.82, legR * 0.84));
    } else prims.push(cone(part, top, foot, legR * 1.05, legR * 0.9));
    prims.push(ell(part, [foot[0], foot[1] + legR * 0.35, foot[2]], [legR * 1.05, legR * 1.35, legR * 0.85]));
  });
  // 목 · 머리
  const neckBase = T([0, L * 0.36, hipZ + G * 0.28]);
  const lieHead = pp.lie ? -G * 0.2 : 0;
  const headC: V3 = [
    Math.sin(deg(pp.headTurn)) * H * 0.35,
    neckBase[1] + H * 0.22 + pp.headFwd,
    neckBase[2] + H * 0.42 - pp.headDrop + lieHead + (pp.sit ? 1 : 0),
  ];
  // 회전한 머리 기준 앞쪽(+Y를 headTurn만큼 옆으로 · headPitch만큼 아래로) · 위쪽 — 368(2) 고개 숙임
  const ht = deg(pp.headTurn), hpt = deg(pp.headPitch ?? 0);
  const fwd: V3 = [Math.sin(ht) * Math.cos(hpt), Math.cos(ht) * Math.cos(hpt), -Math.sin(hpt)];
  const side: V3 = [Math.cos(ht), -Math.sin(ht), 0];
  const up: V3 = [Math.sin(ht) * Math.sin(hpt), Math.cos(ht) * Math.sin(hpt), Math.cos(hpt)];
  const hp = (s: number, f: number, u: number): V3 => add3(add3(add3(headC, mul3(side, s)), mul3(fwd, f)), mul3(up, u));
  if (pp.headFloor !== undefined) {
    // 코끝(주둥이 아래 앞)이 바닥에서 headFloor 칸 — 숙인 머리째 올리고 내린다
    const mz0 = B.muzzle * sc.head;
    const tip = hp(0, H * 0.36 + mz0 * 1.05, -H * 0.18);
    headC[2] += pp.headFloor + 0.3 - tip[2];
  }
  if (pp.headPitch) {
    // 368(3) 숙인 목 — 어깨 앞(등선 안쪽)에서 나와 위로 살짝 굽은 두 마디로 뒤통수에 붙는다.
    //   옛 한 마디 목은 등선 위 어깨에서 솟아(낙타 혹) 머리 밑에 붙었다(목과 머리가 끊겨 보였다)
    const base = T([0, L * 0.38, hipZ + G * 0.1]);
    const nape = hp(0, -H * 0.3, H * 0.04);
    const mid: V3 = [(base[0] + nape[0]) / 2, (base[1] + nape[1]) / 2, (base[2] + nape[2]) / 2 + H * 0.14];
    prims.push(cone('body', base, mid, G * 0.36, G * 0.31));
    prims.push(cone('body', mid, nape, G * 0.31, H * 0.36));
  } else {
    // 목은 머리 뒤 아래(머리 틀 기준)로
    prims.push(cone('body', neckBase, hp(0, -H * 0.12, -H * 0.15), G * 0.34, H * 0.3));
  }
  const hr: V3 = [H * 0.5, H * 0.46, H * 0.46];
  prims.push(ell('head', headC, hr));
  const mz = B.muzzle * sc.head;
  const muzzleC = hp(0, H * 0.36 + mz * 0.45, -H * 0.12);
  prims.push(ell('muzzle', muzzleC, [H * (cat ? 0.22 : 0.2) + 0.3, Math.max(1, mz * 0.6 + 0.6), H * (cat ? 0.16 : 0.18) + 0.2]));
  if (B.beard) prims.push(ell('beard', hp(0, H * 0.36 + mz * 0.55, -H * 0.3), [H * 0.22, mz * 0.5 + 0.5, H * 0.16]));
  // 귀
  for (const s of [-1, 1]) {
    const base = hp(s * H * 0.3, -H * 0.02, H * 0.3);
    const er = H * 0.15;
    switch (B.ear) {
      case 'upright': prims.push(cone('ear', base, hp(s * H * 0.34, H * 0.02, H * 0.62 + (cat ? 0 : 0.6)), er, 0.35)); break;
      case 'big': prims.push(cone('ear', base, hp(s * H * 0.48, -H * 0.02, H * 0.78), er * 1.25, 0.4)); break;
      case 'small': prims.push(cone('ear', base, hp(s * H * 0.3, H * 0.02, H * 0.5), er * 0.8, 0.3)); break;
      case 'fold': prims.push(cone('ear', base, hp(s * H * 0.26, H * 0.22, H * 0.4), er * 0.9, 0.5)); break;
      case 'tipped': {
        const mid = hp(s * H * 0.34, 0, H * 0.58);
        prims.push(cone('ear', base, mid, er, er * 0.6));
        prims.push(cone('ear', mid, hp(s * H * 0.36, H * 0.16, H * 0.5), er * 0.6, 0.35));
        break;
      }
      case 'drop': prims.push(ell('ear', hp(s * H * 0.48, -H * 0.04, -H * 0.06), [H * 0.13 + fur, H * 0.18, H * 0.32 + fur * 0.8])); break;
    }
  }
  // 꼬리 — 엉덩이에서 마디 셋
  const tailRoot = T([0, -L * 0.46, hipZ + G * 0.18]);
  const tl = B.tail;
  if (tl === 'stub') prims.push(ell('tail', tailRoot, [G * 0.16 + fur, G * 0.16 + fur, G * 0.14 + fur]));
  else {
    const seg = tl === 'curl' ? 3 : 4;
    const tlen = (tl === 'thin' || tl === 'long' ? L * 0.62 : tl === 'whip' ? L * 0.42 : L * 0.5) / seg;
    const rr = (tl === 'plume' ? G * 0.2 + fur * 1.6 : tl === 'curl' ? G * 0.15 + fur : tl === 'thin' ? 0.8 : G * 0.11 + 0.3);
    let p = tailRoot, up = deg(tl === 'curl' ? 70 : pp.tailUp), sway = deg(pp.tailSway);
    for (let k = 0; k < seg; k++) {
      const dir: V3 = [Math.sin(sway) * Math.cos(up), -Math.cos(sway) * Math.cos(up), Math.sin(up)];
      const q = add3(p, mul3(dir, tlen));
      q[2] = Math.max(0.8, q[2]);
      const r0 = rr * (1 - k * 0.12), r1 = rr * (1 - (k + 1) * 0.12) + (k === seg - 1 && tl !== 'plume' ? -0.1 : 0);
      prims.push(cone('tail', p, q, Math.max(0.6, r0), Math.max(0.5, r1)));
      p = q;
      // 휘어짐 — 고양이 긴 꼬리는 끝이 위로 말리고, 진돗개는 등 위로 감긴다
      if (tl === 'curl') { up += deg(62); }
      else if (pp.sit || pp.lie) { sway += deg(pp.tailSway ? 34 : 28); up = deg(-5); }
      else up += deg(cat ? 18 : tl === 'plume' ? 14 : 4);
    }
  }
  const eyes: V3[] = [-1, 1].map((s) => hp(s * H * 0.2, H * 0.44, H * 0.06));
  const nose = hp(0, H * 0.36 + mz * 1.05 + 0.6, -H * 0.04 + (cat ? 0 : 0.2));
  return { prims, eyes, nose, headC, headR: H * 0.5, frame: { pitch, sitDrop, hipZ, L, G } };
}

// ── 무늬 ─────────────────────────────────────────────────

function hash3(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(Math.floor(x) | 0, 374761393) ^ Math.imul(Math.floor(y) | 0, 668265263) ^ Math.imul(Math.floor(z) | 0, 2147483647) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** 부드러운 덩어리 잡음(0 ~ 1) — 칸 크기 k */
function blob(x: number, y: number, z: number, k: number, s: number): number {
  const fx = x / k, fy = y / k, fz = z / k;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  const tx = fx - ix, ty = fy - iy, tz = fz - iz;
  const sm = (t: number): number => t * t * (3 - 2 * t);
  let v = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
    const w = (a ? sm(tx) : 1 - sm(tx)) * (b ? sm(ty) : 1 - sm(ty)) * (c ? sm(tz) : 1 - sm(tz));
    v += w * hash3(ix + a, iy + b, iz + c, s);
  }
  return v;
}

/** 이 점의 털 색 */
function coatColor(breed: PetBreed, part: Part, p: V3, ctx: { hipZ: number; headC: V3; headR: number; L: number }, senior: boolean): number {
  const c = breed.coat;
  const low = p[2] < 2.4 && (part.startsWith('leg'));
  const belly = part === 'body' && p[2] < ctx.hipZ - 1.2;
  const chest = part === 'body' && p[1] > ctx.L * 0.22 && p[2] < ctx.hipZ + 1;
  const face = part === 'muzzle' || part === 'beard';
  let col = c.base;
  switch (c.pattern) {
    case 'solid': if (belly) col = c.second; break;
    case 'tabby': {
      const stripe = Math.sin(p[1] * 1.15 + Math.sin(p[2] * 0.7) * 1.3) > 0.45 || (part === 'tail' && Math.sin(p[1] * 1.6 + p[2] * 1.6) > 0.3);
      const top = p[2] > ctx.hipZ - 0.6 || part === 'tail' || (part === 'head' && p[2] > ctx.headC[2] + ctx.headR * 0.25) || (part.startsWith('leg') && !low && Math.sin(p[2] * 2) > 0.5);
      if (stripe && top && part !== 'muzzle') col = c.second;
      if ((belly || chest || face) && c.third !== undefined) col = c.third;
      break;
    }
    case 'tuxedo':
      if (belly || chest || low || face || (part === 'head' && p[2] < ctx.headC[2] - ctx.headR * 0.25 && p[1] > ctx.headC[1])) col = c.second;
      break;
    case 'calico': {
      const n = blob(p[0] + 7, p[1], p[2], 5.5, 11);
      if (!belly && !low && !face && (part !== 'body' || p[2] > ctx.hipZ - 0.5 || n > 0.7)) col = n > 0.58 ? c.second : n < 0.36 ? (c.third ?? c.second) : c.base;
      break;
    }
    case 'colorpoint': {
      const pt = part === 'ear' || part === 'tail' || face || (part.startsWith('leg') && p[2] < ctx.hipZ * 0.55)
        || (part === 'head' && p[1] > ctx.headC[1] + ctx.headR * 0.35 && p[2] < ctx.headC[2] + ctx.headR * 0.2);
      if (pt) col = c.second;
      else if (c.third !== undefined && (chest || belly)) col = c.third;
      break;
    }
    case 'ticked':
      if (hash3(p[0] * 2, p[1] * 2, p[2] * 2, 3) > 0.72 && !belly) col = c.second;
      if ((belly || face) && c.third !== undefined) col = c.third;
      break;
    case 'spotted': {
      const n = blob(p[0], p[1], p[2], 2.6, 5);
      if (!belly && n > 0.66) col = c.second;
      else if (!belly && n > 0.6) col = mixRGB(c.base, c.second, 0.55);
      if ((belly || face) && c.third !== undefined) col = c.third;
      break;
    }
    case 'bicolor':
      if (belly || chest || low || (face && breed.species === 'dog') || (part === 'head' && Math.abs(p[0] - ctx.headC[0]) < ctx.headR * 0.14 && p[1] > ctx.headC[1])) col = c.second;
      break;
    case 'saltpepper':
      if (hash3(p[0] * 2, p[1] * 2, p[2] * 2, 9) > 0.62) col = mixRGB(c.base, c.second, 0.6);
      if (part === 'beard' || low || (part === 'head' && p[1] > ctx.headC[1] + ctx.headR * 0.3 && p[2] > ctx.headC[2] && p[2] < ctx.headC[2] + ctx.headR * 0.35)) col = c.second;
      break;
  }
  if (senior && (face || (part === 'head' && p[1] > ctx.headC[1] + ctx.headR * 0.2))) col = mixRGB(col, 0xdcdad4, 0.35);
  return col;
}

function mixRGB(a: number, b: number, t: number): number {
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

// ── 하네스 (368(2)) ───────────────────────────────────────
// 끈 · 조끼는 따로 부피를 세우지 않고 몸통 겉을 그 색으로 칠한다 — 몸 기준 좌표(기울기 · 앉기 전)라 여덟 방향 · 자세마다 몸에 붙어 다닌다.

/** 몸통의 기울기 · 앉음(겉 점 → 몸 기준 좌표로 되돌릴 때) */
interface BodyFrame { pitch: number; sitDrop: number; hipZ: number; L: number; G: number }

/** 하네스 천 색 — Y자 빨강 · H자 남색 · 조끼 초록 · 고리 쇠 */
const GEAR_COL: Readonly<Record<Exclude<PetWalkGear, 'collar'>, number>> = { y: 0xa8261e, h: 0x2c4f92, vest: 0x3d8a5c };
const RING_COL = 0xd8d4c8;

/** 겉 점(모형 좌표) → 몸 기준(lx 옆 · ly 앞 · lz 엉덩이 높이 위) — buildPet의 tilt · lift를 거꾸로 */
function bodyLocal(p: V3, f: BodyFrame): V3 {
  const z = p[2] + f.sitDrop * (0.5 - Math.min(0.5, Math.max(-0.5, p[1] / Math.max(1, f.L))));
  const dy = p[1], dz = z - f.hipZ, c = Math.cos(f.pitch), s = Math.sin(f.pitch);
  return [p[0], dy * c + dz * s, -dy * s + dz * c];
}

/** 이 겉 점에 하네스가 덮였으면 그 색 · 아니면 null */
function gearColorAt(gear: PetWalkGear, p: V3, f: BodyFrame): number | null {
  if (gear === 'collar') return null;
  const [lx, ly, lz] = bodyLocal(p, f);
  const L = f.L, G = f.G, w = Math.max(1, G * (gear === 'vest' ? 0.11 : 0.13));
  const col = GEAR_COL[gear];
  // 줄을 거는 고리 — 등 위 · 앞다리 바로 뒤
  if (Math.abs(lx) < w * 1.1 && Math.abs(ly - L * 0.16) < w * 1.1 && lz > G * 0.36) return RING_COL;
  const neckLy = L * 0.4, girthLy = L * 0.1;
  const backStrap = Math.abs(lx) < w * 0.8 && lz > G * 0.22 && ly > girthLy && ly < neckLy;
  switch (gear) {
    case 'vest': {
      if (ly < L * 0.03 || ly > L * 0.45 || lz < -G * 0.3) return null;
      // 가장자리 단 — 한 단 짙게
      const edge = ly < L * 0.03 + w * 0.7 || ly > L * 0.45 - w * 0.7 || lz < -G * 0.3 + w * 0.7;
      return edge ? mixRGB(col, 0x101418, 0.35) : col;
    }
    case 'h':
      if (Math.abs(ly - neckLy) < w || Math.abs(ly - girthLy) < w || backStrap) return col;
      return null;
    case 'y': {
      const shoulder = Math.abs(ly - neckLy) < w && lz > -G * 0.05;           // 어깨 위로 넘어가는 두 갈래
      const chest = Math.abs(lx) < w * 0.9 && ly > L * 0.3 && lz < G * 0.18;   // 가슴 앞 · 앞다리 사이로 내려가는 한 줄
      const belly = Math.abs(lx) < w * 0.9 && lz < -G * 0.2 && ly > girthLy && ly < neckLy;
      if (shoulder || chest || belly || Math.abs(ly - girthLy) < w || backStrap) return col;
      return null;
    }
  }
}

/**
 * 370(2) 줄을 거는 자리 — 그 자세(기울기 · 앉음 · 엎드림)의 몸 기준 고리 점을 모형으로 옮겨 화면에 놓는다.
 * `neck` = 목걸이(목 앞 위) · `back` = 하네스 고리(등 위 · 앞다리 바로 뒤). 방향 = PET_DIRS 차례.
 * 돌려주는 것: 그림 원점(발 줄 가운데)에서의 화면 오프셋(px · 소수) · `d` = 그 점의 모형 깊이(발 원점 기준 · 클수록 앞).
 * 368(2)은 서 있는 자세만 계산하고 앉으면 3px 내렸다 — 앉으면 어깨가 들리고 뒤로 가서 줄 끝이 가슴 · 주둥이에 붙었다(370(2) 사용자 캡처).
 */
const attachCache = new Map<string, { dx: number; dy: number; d: number }>();
export function petAttachPx(breedId: PetBreedId, growth: PetGrowth, dir: number, where: 'neck' | 'back', anim: PetAnim = 'idle', idx = 0): { dx: number; dy: number; d: number } {
  const dd = ((dir % 8) + 8) % 8;
  const ck = `${breedId}|${growth}|${dd}|${where}|${anim}|${idx}`;
  const hit = attachCache.get(ck);
  if (hit) return hit;
  const breed = PET_BREEDS[breedId];
  const { prims, frame: f } = buildPet(breed, growth, poseOf(anim, idx, breed.species === 'cat'));
  // bodyLocal의 거꾸로 — 몸 기준(lx 옆 · ly 앞 · lz 엉덩이 축 위)을 기울이고(tilt) 앉음만큼 내린다(lift)
  const c = Math.cos(f.pitch), s = Math.sin(f.pitch);
  const toModel = (l: V3): V3 => {
    const y1 = l[1] * c - l[2] * s, z1 = f.hipZ + l[1] * s + l[2] * c;
    return [l[0], y1, z1 - f.sitDrop * (0.5 - Math.min(0.5, Math.max(-0.5, y1 / Math.max(1, f.L))))];
  };
  // 고리는 그 자리 등(목) 겉 위 — 몸 기준 위에서 내려오며 처음 닿는 겉(털 · 가슴 부피 포함)에서 반 칸 띄운다
  const ly = where === 'back' ? f.L * 0.16 : f.L * 0.38;
  const body = prims.filter((q) => q.part === 'body' || q.part === 'mane');
  const inside = (m: V3): boolean => body.some((q) => sdf(q, m[0], m[1], m[2]) <= 0);
  let lz = f.G * 1.4;
  while (lz > 0 && !inside(toModel([0, ly, lz]))) lz -= 0.25;
  const p: V3 = toModel([0, ly, lz + 0.75]);
  const a = deg(DIR_DEG[dd]!), ca = Math.cos(a), sa = Math.sin(a);
  const vx = p[0] * ca + p[1] * sa, vy = -p[0] * sa + p[1] * ca;
  const r = { dx: vx, dy: vy * SP - p[2] * CP, d: vy * CP + p[2] * SP };
  attachCache.set(ck, r);
  return r;
}

// ── 굽기 ─────────────────────────────────────────────────

const STEP = 0.5;
const GROUP: Record<Part, number> = { body: 0, mane: 0, tail: 1, head: 2, muzzle: 2, ear: 2, beard: 2, legFL: 3, legFR: 4, legBL: 5, legBR: 6 };

/** 한 장면(자세 · 방향) → 64 × 64 RGBA */
function renderFrame(breed: PetBreed, growth: PetGrowth, anim: PetAnim, idx: number, yawDeg: number, gear: PetWalkGear = 'collar'): { rgba: Uint8ClampedArray; depth: Int16Array } {
  const cat = breed.species === 'cat';
  const pp = poseOf(anim, idx, cat);
  const { prims, eyes, nose, headC, headR, frame } = buildPet(breed, growth, pp);
  const N = PET_CELL * PET_CELL;
  const zb = new Float32Array(N).fill(-1e9);
  const col = new Int32Array(N).fill(-1);
  const grp = new Int8Array(N).fill(-1);
  const tone = new Int8Array(N);
  const baseCol = new Int32Array(N).fill(-1);
  const a = deg(yawDeg), ca = Math.cos(a), sa = Math.sin(a);
  const sc = scales(growth);
  const ctx = { hipZ: breed.body.leg * sc.leg + breed.body.girth * sc.body * 0.42, headC, headR, L: breed.body.length * sc.body };
  const senior = growth === 'senior';
  const rampCache = new Map<number, number[]>();
  const rampOf = (c: number): number[] => { let r = rampCache.get(c); if (!r) { r = ramp(c); rampCache.set(c, r); } return r; };
  // 부위마다 경계 상자 안만 훑는다(점이 그 부위에서 가장 가까운 겉일 때만 — 합집합 겉 껍질)
  for (const pr of prims) {
    const [lo, hi] = pr.bb;
    for (let z = Math.max(0, Math.floor(lo[2] / STEP) * STEP); z <= hi[2]; z += STEP)
      for (let y = Math.floor(lo[1] / STEP) * STEP; y <= hi[1]; y += STEP)
        for (let x = Math.floor(lo[0] / STEP) * STEP; x <= hi[0]; x += STEP) {
          const d = sdf(pr, x, y, z);
          if (d > 0 || d < -1.1) continue;
          // 다른 부위 안쪽이면 감춰진 점
          let inside = false, best: Prim = pr, bd = d;
          for (const q of prims) {
            if (q === pr) continue;
            if (x < q.bb[0][0] || x > q.bb[1][0] || y < q.bb[0][1] || y > q.bb[1][1] || z < q.bb[0][2] || z > q.bb[1][2]) continue;
            const dq = sdf(q, x, y, z);
            if (dq < -0.6) { inside = true; break; }
            if (dq < bd) { bd = dq; best = q; }
          }
          if (inside) continue;
          // 화면으로 — 모형 → 보는 틀(돌리기) → 화면
          const vx = x * ca + y * sa, vy = -x * sa + y * ca;
          const u = Math.floor(GX + vx), v = Math.floor(PET_FOOT_Y + vy * SP - z * CP);
          if (u < 0 || v < 0 || u >= PET_CELL || v >= PET_CELL) continue;
          const depth = vy * CP + z * SP;
          const i = v * PET_CELL + u;
          if (depth <= zb[i]!) continue;
          // 법선 — 합집합 거리의 기울기(가장 가까운 부위)
          const e = 0.35;
          const gx = sdf(best, x + e, y, z) - sdf(best, x - e, y, z), gy = sdf(best, x, y + e, z) - sdf(best, x, y - e, z), gz = sdf(best, x, y, z + e) - sdf(best, x, y, z - e);
          const gl = Math.hypot(gx, gy, gz) || 1;
          const nx = gx / gl, ny = gy / gl, nz = gz / gl;
          const wx = nx * ca + ny * sa, wy = -nx * sa + ny * ca;
          let lv = wx * LIGHT[0] + wy * LIGHT[1] + nz * LIGHT[2];
          if (nz < -0.55) lv -= 0.35;
          let t = lv > 0.5 ? 3 : lv > -0.08 ? 2 : 1;
          // 곱슬(푸들 · 비숑) — 털 뭉치마다 한 단 오르내림
          if (breed.body.curly && best.part !== 'muzzle' && t > 1 && blob(x, y, z, 1.4, 21) < 0.38) t -= 1;
          const gc = (best.part === 'body' || best.part === 'mane') ? gearColorAt(gear, [x, y, z], frame) : null;   // 368(2) 하네스
          // 368(3) 몸통 무늬(배 · 가슴 흰 털)는 몸 기준 좌표로 — 숙이거나 앉아도 가슴은 가슴에 남는다(목 윗면에 흰 얼룩이 생겼다)
          const lp = (best.part === 'body' || best.part === 'mane') && (frame.pitch !== 0 || frame.sitDrop !== 0)
            ? (() => { const q = bodyLocal([x, y, z], frame); return [q[0], q[1], q[2] + frame.hipZ] as V3; })() : [x, y, z] as V3;
          const c0 = gc ?? coatColor(breed, best.part, lp, ctx, senior);
          zb[i] = depth; baseCol[i] = c0; tone[i] = t; grp[i] = GROUP[best.part];
        }
  }
  for (let i = 0; i < N; i++) if (baseCol[i]! >= 0) col[i] = rampOf(baseCol[i]!)[tone[i]!]!;
  // 부위 경계(다리 앞뒤 · 머리와 몸) — 깊이 차가 크면 뒤쪽 칸을 한 단 짙게
  const edge: [number, number][] = [];
  for (let v = 0; v < PET_CELL; v++) for (let u = 0; u < PET_CELL; u++) {
    const i = v * PET_CELL + u;
    if (col[i]! < 0) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = u + du, y = v + dv;
      if (x < 0 || y < 0 || x >= PET_CELL || y >= PET_CELL) continue;
      const j = y * PET_CELL + x;
      if (col[j]! < 0 || grp[j] === grp[i]) continue;
      if (zb[j]! > zb[i]! + 1.6) { edge.push([i, rampOf(baseCol[i]!)[tone[i] === 3 ? 1 : 0]!]); break; }
    }
  }
  for (const [i, c] of edge) col[i] = c;
  // 눈 · 코 도장 — 그 점이 보이는 쪽이면
  const proj = (p: V3): { u: number; v: number; d: number } => {
    const vx = p[0] * ca + p[1] * sa, vy = -p[0] * sa + p[1] * ca;
    return { u: Math.floor(GX + vx), v: Math.floor(PET_FOOT_Y + vy * SP - p[2] * CP), d: vy * CP + p[2] * SP };
  };
  const visible = (q: { u: number; v: number; d: number }): boolean => {
    if (q.u < 0 || q.v < 0 || q.u >= PET_CELL || q.v >= PET_CELL) return false;
    return zb[q.v * PET_CELL + q.u]! <= q.d + 1.4;
  };
  const dark = rampOf(0x231a1c)[1]!;
  const eyeCol = breed.coat.eye;
  for (const e of eyes) {
    const q = proj(e);
    if (!visible(q)) continue;
    const put = (du: number, dv: number, c: number): void => { const x = q.u + du, y = q.v + dv; if (x >= 0 && y >= 0 && x < PET_CELL && y < PET_CELL && col[y * PET_CELL + x]! >= 0) col[y * PET_CELL + x] = c; };
    if (pp.eyesClosed) { put(0, 0, dark); put(1, 0, dark); continue; }
    // 2 × 2 눈 — 위 칸은 눈동자 색(고양이 · 밝은 눈) · 아래는 검은자. 아주 작은 아이는 한 칸
    const big = (breed.body.head * scales(growth).head) >= 9;
    put(0, 0, cat ? eyeCol : dark);
    put(0, 1, dark);
    if (big) { put(1, 0, cat ? dark : dark); put(1, 1, dark); }
  }
  if (nose) {
    const q = proj(nose);
    if (visible(q)) { const i = q.v * PET_CELL + q.u; if (col[i]! >= 0) col[i] = breed.coat.nose; }
  }
  // 바깥 테 — 빈 칸 중 채운 이웃이 있으면 그 색의 가장 짙은 단(가까운 이웃)
  const out = new Uint8ClampedArray(N * 4);
  const line = new Int32Array(N).fill(-1);
  const dep = new Int16Array(N).fill(DEPTH_EMPTY);
  const foot = PET_FOOT_Y * DEPTH_COT;
  for (let i = 0; i < N; i++) if (col[i]! >= 0) dep[i] = Math.round((zb[i]! + foot) * DEPTH_Q);
  for (let v = 0; v < PET_CELL; v++) for (let u = 0; u < PET_CELL; u++) {
    const i = v * PET_CELL + u;
    if (col[i]! >= 0) continue;
    let best = -1, bd = -1e9;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = u + du, y = v + dv;
      if (x < 0 || y < 0 || x >= PET_CELL || y >= PET_CELL) continue;
      const j = y * PET_CELL + x;
      if (col[j]! >= 0 && zb[j]! > bd) { bd = zb[j]!; best = j; }
    }
    if (best >= 0) { line[i] = rampOf(baseCol[best]!)[0]!; dep[i] = Math.round((bd + foot) * DEPTH_Q); }   // 테 칸 깊이 = 가장 앞 이웃
  }
  for (let i = 0; i < N; i++) {
    const c = col[i]! >= 0 ? col[i]! : line[i]!;
    if (c < 0) continue;
    out[i * 4] = (c >> 16) & 255; out[i * 4 + 1] = (c >> 8) & 255; out[i * 4 + 2] = c & 255; out[i * 4 + 3] = 255;
  }
  return { rgba: out, depth: dep };
}

/** 시트 — 행 = 8방향 · 열 = 23자세 */
export function renderPetSheet(breedId: PetBreedId, growth: PetGrowth, onProgress?: (n: number, total: number) => void, gear: PetWalkGear = 'collar'): { w: number; h: number; data: Uint8ClampedArray; depth: Int16Array } {
  const breed = PET_BREEDS[breedId];
  const w = PET_CELL * PET_COLS, h = PET_CELL * PET_DIRS.length;
  const data = new Uint8ClampedArray(w * h * 4);
  const depth = new Int16Array(w * h).fill(DEPTH_EMPTY);
  const cols: [PetAnim, number][] = [];
  for (const [anim, [, n]] of Object.entries(PET_SEQ) as [PetAnim, readonly [number, number]][]) for (let i = 0; i < n; i++) cols.push([anim, i]);
  cols.sort((x, y) => PET_SEQ[x[0]][0] + x[1] - (PET_SEQ[y[0]][0] + y[1]));
  const total = cols.length * PET_DIRS.length;
  let n = 0;
  for (let r = 0; r < PET_DIRS.length; r++) {
    for (let c = 0; c < cols.length; c++) {
      const [anim, i] = cols[c]!;
      const { rgba: f, depth: fd } = renderFrame(breed, growth, anim, i, DIR_DEG[r]!, gear);
      for (let y = 0; y < PET_CELL; y++) {
        data.set(f.subarray(y * PET_CELL * 4, (y + 1) * PET_CELL * 4), ((r * PET_CELL + y) * w + c * PET_CELL) * 4);
        depth.set(fd.subarray(y * PET_CELL, (y + 1) * PET_CELL), (r * PET_CELL + y) * w + c * PET_CELL);
      }
      onProgress?.(++n, total);
    }
  }
  return { w, h, data, depth };
}
