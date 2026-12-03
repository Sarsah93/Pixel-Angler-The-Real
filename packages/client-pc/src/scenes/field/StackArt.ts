/**
 * @file StackArt.ts
 * @description 스프라이트 쌓기(sprite stacking) — 위에서 본 단면을 층층이 쌓아 돌려도 입체로 읽히는 도트 그림 (345차 시범)
 *
 * 사용자 지시(2026-12-02) — 「sprite-stacking … 탑다운 필드에서도 고려해보자」 · 「움직이는 차에도 적용해보고 싶고 …
 * 운항 중인 배들도 보여지게 하고 싶어」 · 「움직이는 차와 운항하는 배를 먼저 쌓아서 보여줘」.
 *
 * 방식:
 *  - 물체 = 복셀 모형(`VoxelModel` — 층 z마다 위에서 본 칸 그림). 앞(이물 · 차 앞)은 모형의 y = 0 쪽이다.
 *  - 한 각도의 그림 = 층을 아래에서 위로 그리되, 층마다 그 각도로 돌린 단면을 화면 위로 `lift`칸씩 올려 찍는다.
 *    아래층은 위층에 덮이고 가장자리만 남아 벽이 된다 — 그래서 돌려도 지붕 · 벽 · 유리가 제자리에 선다.
 *  - 칸 하나 = 화면 2px(캐릭터 · 소품 · 차와 같은 입자 — `PropArt.CELL`). 돌릴 때는 가장 가까운 칸을 고른다(번지지 않는다).
 *  - 빛은 늘 화면 왼쪽 위 — 각도마다 벽의 방향을 화면에서 다시 재서 밝은 벽 · 그늘 벽을 가른다(평면 그림을 돌리면 빛도 같이 돌았다).
 *  - 무리 바깥 한 칸 테두리 · 오른쪽 아래 그림자는 소품과 같은 규칙.
 *
 * 이 파일은 그림만 만든다(캔버스 2D) — Phaser 텍스처로 굽는 것은 `stackTexture`.
 * 값(차종 · 칠 색 · 배 크기 · 선체 색)을 바꾸면 그림이 바뀐다 — 그림 파일이 없다.
 */

import Phaser from 'phaser';
import { CELL, mix } from './PropArt.js';
import type { CarLook } from './VehicleArt.js';

/** 복셀 모형 — `layers[z][y][x]` = 색 또는 빈칸 */
export class VoxelModel {
  readonly layers: (number | null)[][][];
  constructor(readonly w: number, readonly d: number, readonly h: number) {
    this.layers = Array.from({ length: h }, () => Array.from({ length: d }, () => new Array<number | null>(w).fill(null)));
  }
  get(x: number, y: number, z: number): number | null {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.d || z >= this.h) return null;
    return this.layers[z][y][x];
  }
  set(x: number, y: number, z: number, c: number | null): void {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.d || z >= this.h) return;
    this.layers[z][y][x] = c;
  }
  box(x0: number, y0: number, z0: number, w: number, d: number, h: number, c: number | null): void {
    for (let z = z0; z < z0 + h; z++) for (let y = y0; y < y0 + d; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, z, c);
  }
}

export interface StackOpts {
  /** 층 하나가 화면 위로 오르는 칸 수(기본 1) */
  lift?: number;
  /** 이 층 아래는 그리지 않는다(물에 잠긴 선체 — 기본 0) */
  zMin?: number;
  /** 바닥 그림자(기본 true) */
  shadow?: boolean;
}

/** 한 각도 그림의 칸 크기와 바닥 중심(돌리는 축 — 땅에 닿는 점) */
export function stackFrameSize(m: VoxelModel, o: StackOpts = {}): { w: number; h: number; cx: number; cy: number } {
  const lift = o.lift ?? 1;
  const R = Math.ceil(Math.hypot(m.w, m.d)) + 6;
  const top = (m.h - (o.zMin ?? 0)) * lift;
  return { w: R, h: R + top, cx: R / 2, cy: top + R / 2 };
}

const LIGHT_X = -0.8, LIGHT_Y = -0.6;
const INK = 0x1a1420, SHADE = 0x3a2a4a, SUN = 0xfff2c8;

/**
 * 한 각도의 그림(칸 단위 색 배열 + 그림자 칸). `angle` = 라디안 · 0 = 앞이 화면 위 · 시계 방향으로 는다.
 */
export function stackFrame(m: VoxelModel, angle: number, o: StackOpts = {}): { w: number; h: number; c: (number | null)[]; shadow: Uint8Array } {
  const lift = o.lift ?? 1, zMin = o.zMin ?? 0;
  const { w: W, h: H, cx, cy } = stackFrameSize(m, o);
  const out: (number | null)[] = new Array(W * H).fill(null);
  const shadow = new Uint8Array(W * H);
  // 346 — 90° · 180° · 270°에서 cos · sin이 0이 아니라 ±6e-17 같은 찌꺼기로 나온다.
  //   폭이 홀수인 모형은 표본점이 칸 경계에 딱 걸려, 그 찌꺼기의 부호(줄마다 다르다)로 내림이 갈려 그림이 비스듬히 틀어졌다 → 0으로 붙인다
  const snap = (x: number): number => (Math.abs(x) < 1e-9 ? 0 : Math.abs(Math.abs(x) - 1) < 1e-9 ? Math.sign(x) : x);
  const cos = snap(Math.cos(angle)), sin = snap(Math.sin(angle));
  const hw = m.w / 2, hd = m.d / 2;
  const R = W;
  // 화면 칸 (u, v)(바닥 기준) → 모형 칸
  const src = new Int32Array(R * R).fill(-1);
  for (let v = 0; v < R; v++) for (let u = 0; u < R; u++) {
    const sx = u + 0.5 - cx, sy = v + 0.5 - R / 2;
    const mx = sx * cos + sy * sin + hw, my = -sx * sin + sy * cos + hd;
    const ix = Math.floor(mx), iy = Math.floor(my);
    if (ix >= 0 && iy >= 0 && ix < m.w && iy < m.d) src[v * R + u] = iy * m.w + ix;
  }
  const baseY = cy - R / 2;   // 바닥 층이 찍히는 화면 칸 위쪽
  for (let z = zMin; z < m.h; z++) {
    const L = m.layers[z];
    const oy = Math.round(baseY - (z - zMin) * lift);
    for (let v = 0; v < R; v++) {
      const row = oy + v;
      if (row < 0 || row >= H) continue;
      for (let u = 0; u < R; u++) {
        const s = src[v * R + u];
        if (s < 0) continue;
        const x = s % m.w, y = (s / m.w) | 0;
        const c = L[y][x];
        if (c === null) continue;
        if (o.shadow !== false) {
          const sr = Math.round(baseY) + v + 2, sc = u + 2;
          if (sr < H && sc < W) shadow[sr * W + sc] = 1;
        }
        out[row * W + u] = shadeVoxel(m, x, y, z, c, cos, sin);
      }
    }
  }
  // 무리 바깥 한 칸 테두리
  const add: [number, number][] = [];
  for (let i = 0; i < W * H; i++) {
    if (out[i] !== null) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = out[ny * W + nx];
      if (n !== null) { add.push([i, mix(n, INK, 0.62)]); break; }
    }
  }
  for (const [i, c] of add) out[i] = c;
  return { w: W, h: H, c: out, shadow };
}

/** 칸 하나의 색 — 윗면은 제 색(빛 받는 가장자리는 조금 밝게) · 벽은 화면에서 본 방향대로 그늘 */
function shadeVoxel(m: VoxelModel, x: number, y: number, z: number, c: number, cos: number, sin: number): number {
  let nx = 0, ny = 0;
  if (m.get(x - 1, y, z) === null) nx -= 1;
  if (m.get(x + 1, y, z) === null) nx += 1;
  if (m.get(x, y - 1, z) === null) ny -= 1;
  if (m.get(x, y + 1, z) === null) ny += 1;
  const sx = nx * cos - ny * sin, sy = nx * sin + ny * cos;
  const len = Math.hypot(sx, sy);
  const dot = len > 0 ? (sx * LIGHT_X + sy * LIGHT_Y) / len : 0;
  if (m.get(x, y, z + 1) === null) {
    return len > 0 && dot > 0.45 ? mix(c, SUN, 0.16) : c;            // 윗면
  }
  const ao = (1 - z / Math.max(1, m.h)) * 0.08;
  return mix(c, SHADE, Math.max(0.06, 0.30 - 0.20 * dot + ao));      // 벽
}

/** 캔버스에 한 각도 그림을 찍는다 — (ox, oy) = 바닥 중심의 화면 좌표(px) */
export function paintStack(ctx: CanvasRenderingContext2D, m: VoxelModel, angle: number, ox: number, oy: number, o: StackOpts = {}, cell = CELL): void {
  const f = stackFrame(m, angle, o);
  const { cx, cy } = stackFrameSize(m, o);
  const x0 = Math.round(ox - cx * cell), y0 = Math.round(oy - cy * cell);
  ctx.fillStyle = 'rgba(12, 14, 22, 0.26)';
  for (let i = 0; i < f.w * f.h; i++) if (f.shadow[i] && f.c[i] === null) ctx.fillRect(x0 + (i % f.w) * cell, y0 + ((i / f.w) | 0) * cell, cell, cell);
  for (let i = 0; i < f.w * f.h; i++) {
    const c = f.c[i];
    if (c === null) continue;
    ctx.fillStyle = `#${c.toString(16).padStart(6, '0')}`;
    ctx.fillRect(x0 + (i % f.w) * cell, y0 + ((i / f.w) | 0) * cell, cell, cell);
  }
}

/** 각도 수 — 11.25도마다 한 장(돌 때 끊겨 보이지 않는 가장 적은 수) */
export const STACK_ANGLES = 32;

/** 각도(라디안 · 0 = 위 · 시계 방향) → 가장 가까운 그림 번호 */
export function stackAngleIndex(angle: number, n = STACK_ANGLES): number {
  const t = angle / (Math.PI * 2);
  return ((Math.round(t * n) % n) + n) % n;
}

/**
 * Phaser 텍스처 키(없으면 굽는다). 각도 그림 한 장씩 따로 굽는다(처음 그 각도를 볼 때) — 불러올 때 한꺼번에 굽지 않는다.
 * 원점 = `stackOrigin`(바닥 중심).
 */
export function stackTexture(scene: Phaser.Scene, id: string, model: () => VoxelModel, idx: number, o: StackOpts = {}): string | null {
  const key = `stk_${id}_${idx}`;
  if (scene.textures.exists(key)) return key;
  const m = cachedModel(id, model);
  const { w, h, cx, cy } = stackFrameSize(m, o);
  const cv = scene.textures.createCanvas(key, w * CELL, h * CELL);
  if (!cv) return null;
  paintStack(cv.getContext(), m, (idx / STACK_ANGLES) * Math.PI * 2, cx * CELL, cy * CELL, o);
  cv.refresh();
  return key;
}

/** 그림의 원점(0 ~ 1) — 바닥 중심이 스프라이트 위치에 오게 */
export function stackOrigin(m: VoxelModel, o: StackOpts = {}): [number, number] {
  const { w, h, cx, cy } = stackFrameSize(m, o);
  return [cx / w, cy / h];
}

const MODELS = new Map<string, VoxelModel>();
export function cachedModel(id: string, make: () => VoxelModel): VoxelModel {
  let m = MODELS.get(id);
  if (!m) { m = make(); MODELS.set(id, m); }
  return m;
}

// ────────────────────────────────────────────────────────────────────────────────────────────────
// 차 — `VehicleArt`의 차종 치수 그대로(위에서 본 길이 · 폭이 같다) · 높이를 더한다
// ────────────────────────────────────────────────────────────────────────────────────────────────

interface CarSpec { w: number; hood: number; glassF: number; roof: number; glassR: number; trunk: number; bed?: number; cabinH: number }
const CAR_SPECS: Record<CarLook['kind'], CarSpec> = {
  sedan: { w: 18, hood: 9, glassF: 5, roof: 10, glassR: 4, trunk: 6, cabinH: 4 },
  compact: { w: 16, hood: 6, glassF: 4, roof: 9, glassR: 3, trunk: 4, cabinH: 4 },
  van: { w: 18, hood: 5, glassF: 5, roof: 21, glassR: 3, trunk: 2, cabinH: 6 },
  truck: { w: 18, hood: 2, glassF: 4, roof: 7, glassR: 0, trunk: 0, bed: 24, cabinH: 5 },
};
const GLASS = 0x27333f, GLASS_HI = 0x5f7d96;
const TRIM = 0x2a2d34, TIRE = 0x1c1e24, HUB = 0x8a9098;
const LAMP = 0xfff0b0, TAIL = 0xc8322e;

/** 차 한 대의 복셀 모형 — 앞 = y 0 */
export function carModel(look: CarLook): VoxelModel {
  const sp = CAR_SPECS[look.kind];
  const w = sp.w;
  const L = 1 + sp.hood + sp.glassF + sp.roof + sp.glassR + sp.trunk + (sp.bed ? 1 + sp.bed : 0) + 1;
  const bodyTop = 5;                                   // 차체 윗면(보닛 · 트렁크) 층
  const roofZ = bodyTop + sp.cabinH + 1;
  const m = new VoxelModel(w, L, roofZ + 2);
  const paint = look.paint;
  const lo = mix(paint, SHADE, 0.3);
  // 바퀴 — 앞 · 뒤 차축, 옆으로 한 칸 나온 타이어(z 0 ~ 2)
  const axleF = 2 + Math.min(3, Math.max(1, sp.hood - 2)), axleR = L - (sp.bed ? 10 : 9);
  for (const ay of [axleF, axleR]) {
    m.box(0, ay, 0, 2, 5, 3, TIRE); m.box(w - 2, ay, 0, 2, 5, 3, TIRE);
    m.set(0, ay + 2, 1, HUB); m.set(w - 1, ay + 2, 1, HUB);
  }
  m.box(2, 2, 1, w - 4, L - 4, 1, TRIM);               // 차 밑
  // 차체(z 2 ~ bodyTop) — 모서리를 한 칸 깎는다
  for (let z = 2; z <= bodyTop; z++) for (let y = 0; y < L; y++) for (let x = 1; x <= w - 2; x++) {
    const corner = (y === 0 || y === L - 1) && (x === 1 || x === w - 2);
    if (corner) continue;
    m.set(x, y, z, z === 2 ? lo : paint);
  }
  for (let x = 2; x <= w - 3; x++) { m.set(x, 0, 2, TRIM); m.set(x, L - 1, 2, TRIM); m.set(x, 0, 3, TRIM); m.set(x, L - 1, 3, TRIM); }   // 범퍼
  for (const x of [2, 3, 4, w - 5, w - 4, w - 3]) { m.set(x, 0, 4, LAMP); m.set(x, L - 1, 4, TAIL); }
  // 짐칸(트럭) — 바닥 · 벽 · 짐
  const bed0 = sp.bed ? 1 + sp.hood + sp.glassF + sp.roof + 1 : 0;
  if (sp.bed) {
    const b1 = bed0 + sp.bed - 1;
    for (let y = bed0; y <= b1; y++) for (let x = 2; x <= w - 3; x++) m.set(x, y, bodyTop, (y - bed0) % 4 === 0 ? 0x70757c : 0x8b9097);
    for (let z = bodyTop + 1; z <= bodyTop + 2; z++) for (let y = bed0 - 1; y <= b1 + 1; y++) for (let x = 1; x <= w - 2; x++) {
      if (x === 1 || x === w - 2 || y === bed0 - 1 || y === b1 + 1) m.set(x, y, z, z === bodyTop + 2 ? mix(paint, SUN, 0.1) : paint);
    }
    if (look.cargo === 'boxes') {
      const tones = [0xeef2f4, 0xeef2f4, 0x3f7fc0, 0xe0b23a];
      let k = 0;
      for (let by = bed0 + 1; by + 4 <= b1; by += 5) for (const bx of [3, w - 9]) {
        const t = tones[(k++ * 7 + (paint & 3)) % tones.length];
        const hgt = k % 3 === 0 ? 2 : 3;
        m.box(bx, by, bodyTop + 1, 6, 4, hgt, t);
      }
    } else if (look.cargo === 'net') {
      const nm = 0x3f7a58;
      const cxm = w / 2, cym = (bed0 + b1) / 2, rx = w / 2 - 3, ry = sp.bed / 2 - 2;
      for (let y = bed0; y <= b1; y++) for (let x = 2; x <= w - 3; x++) {
        const d = ((x + 0.5 - cxm) / rx) ** 2 + ((y + 0.5 - cym) / ry) ** 2;
        if (d > 1) continue;
        const hgt = Math.round((1 - d) * 4);
        for (let z = 0; z < hgt; z++) m.set(x, y, bodyTop + 1 + z, (x + y + z) % 3 === 0 ? 0x2f6046 : nm);
      }
      m.box(4, bed0 + 2, bodyTop + 1, 2, 2, 3, 0xe86a3a); m.box(w - 6, b1 - 3, bodyTop + 1, 2, 2, 2, 0xe86a3a);
    }
  }
  // 객실 — 앞 유리는 위로 갈수록 뒤로 눕는다 · 옆 · 앞뒤 둘레는 유리 띠, 기둥은 칠 색
  const c0 = 1 + sp.hood, c1 = c0 + sp.glassF + sp.roof + sp.glassR - 1;
  const span = (k: number): [number, number] => {
    const t = Math.min(1, k / Math.max(1, sp.cabinH - 1));
    return [c0 + Math.round(t * (sp.glassF - 1)), c1 - Math.round(t * Math.max(0, sp.glassR - 1))];
  };
  for (let k = 0; k < sp.cabinH; k++) {
    const z = bodyTop + 1 + k;
    const [f, r] = span(k);
    const [nf, nr] = k + 1 < sp.cabinH ? span(k + 1) : [f, r];
    for (let y = f; y <= r; y++) for (let x = 2; x <= w - 3; x++) {
      const side = x === 2 || x === w - 3;
      // 앞 · 뒤 유리 — 위층이 물러나 드러나는 줄(눕힌 유리)은 통째로 유리, 비친 빛은 왼쪽 위 두 칸
      const slope = (y <= nf || y >= nr) && !side;   // 경계 줄까지 — 층을 올려 찍으면 그 줄이 드러난다
      const pillar = side && (y === f || y === r || y === Math.round((f + r) / 2));
      const glass = (slope || side) && !pillar;
      const hiLit = glass && y < nf && (x === 4 || x === 5) && k >= 1;
      m.set(x, y, z, glass ? (hiLit ? GLASS_HI : GLASS) : paint);
    }
  }
  // 지붕
  const rf = c0 + sp.glassF - 1, rr = c1 - Math.max(0, sp.glassR - 1);
  for (let y = rf; y <= rr; y++) for (let x = 2; x <= w - 3; x++) m.set(x, y, roofZ, x <= 3 ? mix(paint, SUN, 0.14) : paint);
  if (look.kind === 'van') for (let y = rf + 2; y <= rr - 2; y++) { m.set(5, y, roofZ + 1, TRIM); m.set(w - 6, y, roofZ + 1, TRIM); }
  if (look.taxi) { const ty = Math.round((rf + rr) / 2) - 1; m.box((w >> 1) - 2, ty, roofZ + 1, 4, 2, 1, 0xf7d65a); }
  return m;
}

// ────────────────────────────────────────────────────────────────────────────────────────────────
// 배 — 연안 채낚기 어선(이물 뾰족 · 고물 평평 · 조타실 · 돛대 · 집어등 줄 · 그물 더미)
// ────────────────────────────────────────────────────────────────────────────────────────────────

export interface BoatLook {
  /** 길이(칸 — 2px) · 폭 */
  len: number;
  beam: number;
  /** 선체 색(물 위 · 뱃전 밑) */
  hull: number;
  /** 바닥 칠(물에 잠기는 붉은 칠) */
  keel?: number;
  /** 조타실 위치(이물에서 길이 비율) */
  house?: number;
  /** 집어등 줄 */
  lamps?: boolean;
}

/** 물에 잠기는 층 수 — 운항 중에는 그리지 않는다(`StackOpts.zMin`) */
export const BOAT_WATERLINE = 2;

export function boatModel(b: BoatLook): VoxelModel {
  const W = b.beam, L = b.len, H = 31;
  const m = new VoxelModel(W, L, H);
  const hullZ = 7;                                            // 뱃전 꼭대기 층
  const keel = b.keel ?? 0x9a3a30, white = 0xe8eef2, wood = 0xc9a878, woodLo = 0xa98a5e;
  const half = (y: number, z: number): number => {
    const t = (y + 0.5) / L;
    const bow = Math.min(1, Math.sqrt(t / 0.34));             // 이물 — 앞으로 갈수록 좁다
    const stern = t > 0.92 ? 1 - (t - 0.92) * 2.2 : 1;        // 고물 — 조금 둥글게
    const keelIn = z < BOAT_WATERLINE ? 0.85 : 1;              // 잠긴 바닥만 조금 좁다(벽이 곧아야 선체 색이 보인다)
    return (W / 2) * bow * stern * keelIn;
  };
  for (let z = 0; z <= hullZ; z++) for (let y = 0; y < L; y++) {
    const hw = half(y, z);
    for (let x = 0; x < W; x++) {
      const dx = Math.abs(x + 0.5 - W / 2);
      if (dx > hw) continue;
      const rim = dx > hw - 1.2 || y === 0 || y === L - 1;
      if (z < BOAT_WATERLINE) m.set(x, y, z, keel);
      else if (z < hullZ - 1) m.set(x, y, z, b.hull);
      else if (z === hullZ - 1) m.set(x, y, z, rim ? white : wood);       // 갑판
      else if (rim) m.set(x, y, z, white);                                 // 뱃전(불워크)
    }
  }
  // 이물 — 뱃전이 한 층 더 오른다
  for (let y = 0; y < Math.round(L * 0.12); y++) for (let x = 0; x < W; x++) {
    const dx = Math.abs(x + 0.5 - W / 2);
    if (dx <= half(y, hullZ) && dx > half(y, hullZ) - 1.4) m.set(x, y, hullZ + 1, white);
  }
  // 갑판 널 줄
  for (let y = 2; y < L - 2; y += 4) for (let x = 0; x < W; x++) if (m.get(x, y, hullZ - 1) === wood) m.set(x, y, hullZ - 1, woodLo);
  // 조타실 — 흰 벽 · 앞과 옆의 창 띠 · 회색 지붕(한 칸 처마)
  const h0 = Math.round(L * (b.house ?? 0.4)), hl = Math.round(L * 0.2), hx = 4, hw = W - 8;
  for (let z = hullZ; z <= hullZ + 7; z++) for (let y = h0; y < h0 + hl; y++) for (let x = hx; x < hx + hw; x++) {
    const edge = x === hx || x === hx + hw - 1 || y === h0 || y === h0 + hl - 1;
    const win = edge && z >= hullZ + 4 && z <= hullZ + 5 && !((x === hx || x === hx + hw - 1) && (y === h0 || y === h0 + hl - 1)) && y !== h0 + hl - 1;
    m.set(x, y, z, win ? GLASS : white);
  }
  m.box(hx - 1, h0 - 1, hullZ + 8, hw + 2, hl + 2, 1, 0xdfe5ea);
  for (let y = h0 - 1; y <= h0 + hl; y++) for (let x = hx - 1; x <= hx + hw; x++) if (y === h0 - 1 || y === h0 + hl || x === hx - 1 || x === hx + hw) m.set(x, y, hullZ + 8, b.hull);   // 지붕 둘레 띠
  m.box(hx + 2, h0 + 2, hullZ + 9, 3, 3, 2, 0x9aa0ac);          // 레이더 받침
  // 돛대 · 가로대
  const my = Math.round(L * 0.3), mx = (W >> 1) - 1;
  for (let z = hullZ; z < H - 1; z++) { m.set(mx, my, z, 0x8a6a48); m.set(mx + 1, my, z, 0x5b4630); }
  for (let x = mx - 5; x <= mx + 6; x++) m.set(x, my, H - 4, 0x6a5038);
  // 집어등 줄 — 돛대 꼭대기에서 이물 · 고물로 늘어진다
  if (b.lamps !== false) {
    for (const [ey, ez] of [[3, hullZ + 3], [L - 4, hullZ + 4]] as const) {
      const n = Math.round(Math.abs(ey - my) / 5);
      for (let k = 1; k <= n; k++) {
        const t = k / (n + 1);
        const y = Math.round(my + (ey - my) * t), z = Math.round(H - 4 + (ez - (H - 4)) * t - Math.sin(t * Math.PI) * 2);
        m.set(mx, y, z, LAMP); m.set(mx + 1, y, z, 0xe8b23a);
      }
    }
  }
  // 고물 그물 더미 · 부표
  const n0 = Math.round(L * 0.68), n1 = Math.round(L * 0.88);
  for (let y = n0; y <= n1; y++) for (let x = 3; x < W - 3; x++) {
    const d = ((x + 0.5 - W / 2) / (W / 2 - 4)) ** 2 + ((y + 0.5 - (n0 + n1) / 2) / ((n1 - n0) / 2)) ** 2;
    if (d > 1) continue;
    const hgt = Math.round((1 - d) * 3) + 1;
    for (let z = 0; z < hgt; z++) m.set(x, y, hullZ + z, (x * 3 + y + z) % 4 === 0 ? 0x2f6046 : 0x3f7a58);
  }
  for (const [bx, by] of [[3, n0 - 3], [W - 5, n1 + 1]] as const) m.box(bx, by, hullZ, 2, 2, 2, 0xe86a3a);
  return m;
}
