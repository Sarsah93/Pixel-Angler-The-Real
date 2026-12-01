/**
 * @file PropArt.ts
 * @description 길가 소품(가로수 · 가로등 · 벤치)을 코드로 찍는다 — 캐릭터와 같은 도트 방식 (336차 · 브랜치 `claude/map-scale-336`)
 *
 * 사용자 지시(2026-12-01) — 「가로수, 가로등, 휴식 의자 등이 캐릭터 픽셀이나 집 픽셀이나 정합성이 맞지 않아.
 * 통일성(다 같은 느낌안에서 작업되도록)을 맞춰야」 · 「코드화해서 variable/editable하게 에셋으로」.
 *
 * 방식은 필드 캐릭터(core `CharacterArt`)와 같다:
 *  - 아트 한 칸 = 화면 2px(캐릭터 `CHAR_SCALE` 2와 같은 입자)
 *  - 색은 바탕색 하나에서 세 단(밝음 · 바탕 · 그늘)을 뽑는다 — 밝은 쪽은 노랑, 어두운 쪽은 보라로 살짝 튼다
 *  - 빛은 왼쪽 위 · 무리 바깥 한 칸은 닿은 색을 먹색 쪽으로 짙게 한 테두리
 * 값(크기 · 색 · 씨앗)을 바꾸면 그림이 바뀐다 — 그림 파일이 없다.
 *
 * 타일이 64px(지도 2배)일 때만 쓴다(`propArtTexture`). 32px 지도는 옛 타일셋 그림 그대로다.
 * ⚠ 스톡 · 타일셋 그림을 본떠 넣지 않는다 — 여기 그림은 전부 이 코드가 만든다(출처 표기 · 이용 조건이 붙지 않는다).
 */

import Phaser from 'phaser';

export type Cell = number | null;

export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

/** 바탕색 → [밝음, 바탕, 그늘] */
export function ramp(base: number): [number, number, number] {
  return [mix(base, 0xfff2c8, 0.30), base, mix(base, 0x3a2a4a, 0.34)];
}

/** 씨앗으로 굴리는 난수(같은 씨앗 = 같은 그림) */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export class Grid {
  readonly c: Cell[][];
  constructor(readonly w: number, readonly h: number) {
    this.c = Array.from({ length: h }, () => new Array<Cell>(w).fill(null));
  }
  put(x: number, y: number, col: number): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y][x] = col;
  }
  rect(x: number, y: number, w: number, h: number, col: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, col);
  }
  /** 무리 바깥 한 칸 테두리 — 닿은 칸 색을 먹색 쪽으로 */
  outline(): void {
    const add: [number, number, number][] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.c[y][x] !== null) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        const n = nx >= 0 && ny >= 0 && nx < this.w && ny < this.h ? this.c[ny][nx] : null;
        if (n !== null) { add.push([x, y, mix(n, 0x1a1420, 0.62)]); break; }
      }
    }
    for (const [x, y, col] of add) this.c[y][x] = col;
  }
}

/** 잎 뭉치 나무 — `shape` 둥근 나무 / 원뿔(측백) */
export interface TreeOpts { canopyR: number; trunkH: number; leaf: number; bark?: number; seed?: number; shape?: 'round' | 'cone' }

function tree(o: TreeOpts): Grid {
  const rnd = rng(o.seed ?? 7);
  const R = o.canopyR, cone = o.shape === 'cone';
  const canopyH = cone ? Math.round(R * 3.1) : R * 2;
  const W = R * 2 + 8, H = canopyH + o.trunkH + 6;
  const g = new Grid(W, H);
  const cx = W >> 1, top = 3;
  const [hi, mid, lo] = ramp(o.leaf);
  const [bHi, bMid, bLo] = ramp(o.bark ?? 0x7a5a3c);
  // 줄기 — 왼쪽 밝게 · 오른쪽 그늘, 밑동은 한 칸 넓게
  const ty = top + canopyH - 4;
  for (let j = 0; j < o.trunkH + 4; j++) {
    const w = j < o.trunkH + 1 ? 4 : 6, x0 = cx - (w >> 1);
    for (let i = 0; i < w; i++) g.put(x0 + i, ty + j, i === 0 ? bHi : i >= w - 1 ? bLo : bMid);
  }
  // 잎 — 뭉치(원)들의 합. 뭉치마다 왼쪽 위는 밝게 · 오른쪽 아래는 그늘
  const blobs: [number, number, number][] = [];
  if (cone) {
    // 원뿔 = 위로 갈수록 작아지는 뭉치를 세로로 쌓는다
    const n = 6;
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      blobs.push([(rnd() - 0.5) * 1.5, top + R * 0.55 + t * (canopyH - R * 1.5), R * (0.34 + 0.62 * t)]);
    }
  } else {
    const cy = top + R;
    blobs.push([0, cy, R * 0.72]);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
      blobs.push([Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.46, R * (0.42 + rnd() * 0.14)]);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let best: [number, number, number] | null = null;
    for (const [bx, by, br] of blobs) {
      const dx = x - (cx + bx), dy = y - by, d = Math.hypot(dx, dy) / br;
      if (d <= 1 && (!best || d < best[0])) best = [d, dx / br, dy / br];
    }
    if (!best) continue;
    const light = -(best[1] + best[2]) * 0.5 + ((x + y) % 2 === 0 ? 0.12 : -0.12);   // 왼쪽 위 빛 + 한 칸 디더
    g.put(x, y, light > 0.30 ? hi : light < -0.22 ? lo : mid);
  }
  // 뭉치 사이 어두운 틈 몇 점
  const deep = mix(lo, 0x1a1420, 0.35);
  for (let k = 0; k < 10; k++) {
    const x = cx + Math.round((rnd() - 0.5) * (R * 2 - 8)), y = top + 4 + Math.round(rnd() * (canopyH - 9));
    const cur = g.c[y]?.[x];
    if (cur === mid || cur === lo) g.put(x, y, deep);
  }
  g.outline();
  return g;
}

/** 팔 달린 가로등 */
export interface LampOpts { poleH: number; arm: number; metal?: number; glass?: number }

function lamp(o: LampOpts): Grid {
  const W = o.arm + 12, H = o.poleH + 8;
  const g = new Grid(W, H);
  const [hi, mid, lo] = ramp(o.metal ?? 0x4a5262);
  const [gh, gm, gl] = ramp(o.glass ?? 0xffd98a);
  const px = 4;
  g.rect(px - 2, H - 4, 6, 3, mid); g.rect(px - 2, H - 4, 6, 1, hi); g.put(px + 3, H - 2, lo);          // 받침
  for (let y = 6; y < H - 4; y++) { g.put(px, y, hi); g.put(px + 1, y, lo); }                           // 기둥
  for (let i = 0; i < o.arm; i++) { const up = i > 1 ? 1 : 0; g.put(px + 1 + i, 5 - up, mid); g.put(px + 1 + i, 6 - up, lo); }   // 팔
  const hx = px + o.arm - 2;
  g.rect(hx, 5, 7, 2, mid); g.rect(hx, 5, 7, 1, hi);                                                   // 등갓
  g.rect(hx + 1, 7, 5, 2, gm); g.rect(hx + 1, 7, 2, 1, gh); g.put(hx + 5, 8, gl);                      // 등
  g.outline();
  return g;
}

/** 등받이 벤치 */
export interface BenchOpts { width: number; wood?: number; metal?: number }

function bench(o: BenchOpts): Grid {
  const W = o.width + 4, H = 17;
  const g = new Grid(W, H);
  const [hi, mid, lo] = ramp(o.wood ?? 0xa9713f);
  const [mh, mm, ml] = ramp(o.metal ?? 0x3a3f4a);
  const x0 = 2;
  for (const y of [1, 4]) { g.rect(x0, y, o.width, 2, mid); g.rect(x0, y, o.width, 1, hi); }           // 등받이 널 둘
  for (const y of [8, 10]) { g.rect(x0 - 1, y, o.width + 2, 2, mid); g.rect(x0 - 1, y, o.width + 2, 1, hi); }   // 앉는 널 둘
  g.rect(x0 - 1, 12, o.width + 2, 1, lo);                                                              // 앞 턱 그늘
  for (const x of [x0 + 1, x0 + o.width - 3]) {                                                         // 다리 · 등받이 기둥
    g.rect(x, 1, 2, 7, mm); g.put(x, 1, mh);
    g.rect(x, 13, 2, 3, mm); g.put(x + 1, 15, ml);
  }
  g.outline();
  return g;
}

/** 신호등 — 기둥 + 가로 팔 + 가로로 늘어선 삼색등(우리 길의 신호등은 가로형이다) */
export interface SignalOpts { poleH: number; arm: number; metal?: number }

function signal(o: SignalOpts): Grid {
  const W = o.arm + 12, H = o.poleH + 8;
  const g = new Grid(W, H);
  const [hi, mid, lo] = ramp(o.metal ?? 0x565c68);
  const px = 4;
  g.rect(px - 2, H - 4, 6, 3, mid); g.rect(px - 2, H - 4, 6, 1, hi); g.put(px + 3, H - 2, lo);          // 받침
  for (let y = 5; y < H - 4; y++) { g.put(px, y, hi); g.put(px + 1, y, lo); }                           // 기둥
  for (let i = 0; i < o.arm; i++) { g.put(px + 2 + i, 6, mid); g.put(px + 2 + i, 7, lo); }             // 팔
  const hx = px + o.arm - 9, hy = 3;                                                                   // 등 상자
  g.rect(hx, hy, 12, 6, 0x23262d); g.rect(hx, hy, 12, 1, 0x3a3f4a);
  const lamps: [number, number][] = [[0xd94a3a, 0xf28a7a], [0xe8b23a, 0xf6d98a], [0x4fbf6a, 0x9be3a9]];
  lamps.forEach(([c, h], i) => { g.rect(hx + 1 + i * 4, hy + 2, 2, 2, c); g.put(hx + 1 + i * 4, hy + 2, h); });
  g.outline();
  return g;
}

/** 소품 id → 그리는 법. 값만 바꾸면 그림이 바뀐다 */
const RECIPES: Record<string, () => Grid> = {
  tree: () => tree({ canopyR: 17, trunkH: 14, leaf: 0x4f9a4a, seed: 7 }),                       // 활엽수
  tree2: () => tree({ canopyR: 9, trunkH: 4, leaf: 0x5aa552, seed: 11 }),                       // 관목
  bush: () => tree({ canopyR: 13, trunkH: 11, leaf: 0x58a04c, seed: 5 }),                       // 둥근 나무
  pine: () => tree({ canopyR: 9, trunkH: 9, leaf: 0x3f8a52, seed: 3, shape: 'cone' }),          // 측백(초록)
  pine2: () => tree({ canopyR: 9, trunkH: 9, leaf: 0xc98a3a, seed: 9, shape: 'cone' }),         // 측백(단풍)
  // 338차 — 산의 나무(촘촘히 심을 때 같은 그림이 되풀이되지 않게 셋 더)
  pine_m: () => tree({ canopyR: 13, trunkH: 12, leaf: 0x2f7a4a, seed: 13, shape: 'cone' }),     // 큰 소나무(짙은)
  tree_m1: () => tree({ canopyR: 15, trunkH: 12, leaf: 0x3f8a45, seed: 21 }),                   // 산 활엽수(짙은)
  tree_m2: () => tree({ canopyR: 19, trunkH: 17, leaf: 0x5aa04a, seed: 33 }),                   // 큰 활엽수
  lamp: () => lamp({ poleH: 42, arm: 8 }),
  lamp2: () => lamp({ poleH: 38, arm: 6, metal: 0x5a5148 }),
  bench: () => bench({ width: 26 }),
  traffic: () => signal({ poleH: 46, arm: 16 }),                                                // 338차 — 신호등
};

/** 아트 한 칸의 화면 px(캐릭터 입자와 같다) */
export const CELL = 2;

/**
 * 소품 id의 코드 그림 텍스처 키(없으면 굽는다). 그 id의 그림법이 없으면 null — 부르는 쪽이 옛 그림을 쓴다.
 */
export function propArtTexture(scene: Phaser.Scene, id: string): string | null {
  const make = RECIPES[id];
  if (!make) return null;
  const key = `pa_${id}`;
  if (scene.textures.exists(key)) return key;
  const g = make();
  const cv = scene.textures.createCanvas(key, g.w * CELL, g.h * CELL);
  if (!cv) return null;
  const ctx = cv.getContext();
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const c = g.c[y][x];
    if (c === null) continue;
    ctx.fillStyle = `#${c.toString(16).padStart(6, '0')}`;
    ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
  }
  cv.refresh();
  return key;
}
