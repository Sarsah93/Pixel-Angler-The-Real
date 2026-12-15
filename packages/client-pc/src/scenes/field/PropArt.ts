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
 * 348차 — 나무 · 풀(넓은잎 · 침엽수 · 소나무 · 관목 · 덤불 · 꽃)은 3D로 구운 그림이 먼저다(`prerenderPick` —
 *   `tools/prerender/bake_game_trees.py` → `public/prerender/trees/` · 표 `data/PrerenderTreeArt.ts`). 아래 코드 그림은 그 그림이 없을 때의 대체다.
 * ⚠ 스톡 · 타일셋 그림을 본떠 넣지 않는다 — 여기 그림은 전부 이 코드가 만든다(출처 표기 · 이용 조건이 붙지 않는다).
 */

import { PRERENDER_FURNITURE } from '../../data/PrerenderFurnitureArt.js';
import { PRERENDER_FIXTURES } from '../../data/PrerenderFixtureArt.js';
import Phaser from 'phaser';
import { mix } from './ColorMix.js';
import { PRERENDER_TREES, type PrerenderArt } from '../../data/PrerenderTreeArt.js';
import { PRERENDER_FLORA } from '../../data/PrerenderFloraArt.js';
import { PRERENDER_ANIM, PRERENDER_FACING, PRERENDER_PROPS } from '../../data/PrerenderPropArt.js';

export type Cell = number | null;

export { mix };   // 385 — 몸은 ColorMix.ts(바닥 그림 일꾼이 Phaser 없이 쓰게)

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

/** 길 표지 — 기둥 + 머리판(정지 = 빨간 팔각 · 경고 = 노란 세모 · 안내 = 파란 네모) */
export interface RoadSignOpts { head: 'stop' | 'warn' | 'blue'; poleH: number }

function roadSign(o: RoadSignOpts): Grid {
  const W = 15, H = o.poleH + 14;
  const g = new Grid(W, H);
  const [mh, , ml] = ramp(0x6a7080);
  const cx = 7;
  for (let y = 12; y < H - 3; y++) { g.put(cx, y, mh); g.put(cx + 1, y, ml); }                          // 기둥
  g.rect(cx - 1, H - 3, 4, 2, 0x5a5f6a);                                                              // 받침
  if (o.head === 'stop') {
    const [h, m, l] = ramp(0xc8362e);
    for (let y = 0; y < 11; y++) {
      const cut = y < 3 ? 3 - y : y > 7 ? y - 7 : 0;
      for (let x = cut; x < 11 - cut; x++) g.put(2 + x, 1 + y, y < 2 ? h : x > 8 - cut ? l : m);
    }
    g.rect(4, 6, 7, 2, 0xf4f1e8);                                                                     // 흰 가로 띠
  } else if (o.head === 'warn') {
    const [h, m, l] = ramp(0xe8b23a);
    for (let y = 0; y < 11; y++) {
      const half = Math.floor(y / 2) + (y > 0 ? 1 : 0);
      for (let x = -half; x <= half; x++) g.put(cx + x, 1 + y, x < -half + 1 && y < 6 ? h : x >= half - 1 ? l : m);
    }
    g.rect(cx, 5, 1, 4, 0x2a2420); g.put(cx, 10, 0x2a2420);                                           // 느낌표
  } else {
    const [h, m, l] = ramp(0x2f66b0);
    g.rect(2, 1, 11, 11, m); g.rect(2, 1, 11, 1, h); g.rect(12, 2, 1, 10, l); g.rect(2, 11, 11, 1, l);
    for (let k = 0; k < 4; k++) g.rect(cx - k, 3 + k, 1 + k * 2, 1, 0xf4f1e8);                        // 화살촉
    g.rect(cx - 1, 7, 3, 3, 0xf4f1e8);                                                                // 화살대
  }
  g.outline();
  return g;
}

/** 작은 길가 물건 — 쓰레기통 · 철망 휴지통 · 소화전 */
function bin(color: number, mesh = false): Grid {
  const g = new Grid(13, 16);
  const [h, m, l] = ramp(color);
  g.rect(2, 4, 9, 10, m); g.rect(2, 4, 2, 10, h); g.rect(9, 4, 2, 10, l);                              // 몸통
  g.rect(1, 2, 11, 2, mix(color, 0x1a1420, 0.3)); g.rect(1, 2, 11, 1, h);                              // 뚜껑
  if (mesh) { for (let y = 5; y < 14; y += 2) for (let x = 3; x < 10; x += 2) g.put(x, y, l); }
  else g.rect(4, 6, 5, 1, 0x1f2228);                                                                   // 투입구
  g.outline();
  return g;
}

function hydrant(): Grid {
  const g = new Grid(11, 15);
  const [h, m, l] = ramp(0xc8362e);
  g.rect(3, 3, 5, 10, m); g.rect(3, 3, 1, 10, h); g.rect(7, 3, 1, 10, l);
  g.rect(2, 1, 7, 2, m); g.rect(2, 1, 7, 1, h);                                                        // 머리
  g.rect(1, 6, 2, 3, m); g.rect(8, 6, 2, 3, l);                                                        // 옆 방수구
  g.rect(2, 12, 7, 2, l);                                                                              // 받침
  g.put(5, 7, 0xf2c14e);
  g.outline();
  return g;
}

/** 가게 간판 — 기둥 하나에 얹은 판(가운데 16px 아이콘 자리). 판 색이 가게 종류다 */
function signboard(color: number): Grid {
  const W = 24, H = 34;
  const g = new Grid(W, H);
  const [h, m, l] = ramp(color);
  const frame = mix(color, 0x1a1420, 0.55);
  g.rect(1, 1, 22, 20, frame);                                                                         // 판 테
  g.rect(2, 2, 20, 18, m); g.rect(2, 2, 20, 1, h); g.rect(2, 19, 20, 1, l); g.rect(21, 3, 1, 16, l);   // 판 — 윗빛 · 아랫그늘(아이콘 32px이 들어갈 40 × 36px)
  const [ph, , pl] = ramp(0x6b4a2e);
  for (let y = 21; y < H - 3; y++) { g.put(11, y, ph); g.put(12, y, pl); }                              // 기둥
  g.rect(9, H - 3, 6, 2, 0x4a3320); g.rect(9, H - 3, 6, 1, ph);                                        // 받침
  g.outline();
  return g;
}

/** 등대 — 받침 · 위로 좁아지는 탑 · 회랑 · 등롱 · 돔. `band` = 탑에 두르는 띠 색(없으면 한 색) */
export interface LighthouseOpts { w: number; h: number; body: number; cap: number; band?: number }

function lighthouse(o: LighthouseOpts): Grid {
  const W = o.w + 2, H = o.h + 2;
  const g = new Grid(W, H);
  const cx = W >> 1;
  const body = ramp(o.body), band = o.band !== undefined ? ramp(o.band) : body, cap = ramp(o.cap), stone = ramp(0x8f949c);
  for (let y = H - 8; y < H - 1; y++) {                                                                // 콘크리트 받침
    for (let x = 1; x < W - 1; x++) g.put(x, y, y === H - 8 ? stone[0] : x >= W - 3 || y === H - 2 ? stone[2] : stone[1]);
  }
  const topY = Math.round(o.h * 0.26) + 1, botY = H - 9;
  const wBot = (o.w - 6) / 2, wTop = wBot * 0.66;
  for (let y = topY; y <= botY; y++) {                                                                 // 탑
    const t = (y - topY) / (botY - topY), hw = Math.round(wTop + (wBot - wTop) * t);
    const tone = o.band !== undefined && Math.floor(t * 5) % 2 === 1 ? band : body;
    for (let x = cx - hw; x < cx + hw; x++) {
      const rel = (x - (cx - hw)) / (hw * 2);
      g.put(x, y, rel < 0.22 ? tone[0] : rel > 0.7 ? tone[2] : tone[1]);
    }
  }
  g.rect(cx - 2, botY - 7, 4, 8, 0x3a3f46); g.rect(cx - 2, botY - 7, 4, 1, 0x5a606a);                  // 문
  for (const t of [0.3, 0.58]) g.rect(cx - 1, Math.round(topY + (botY - topY) * t), 2, 3, 0x2b3a4a);   // 창
  const hw = Math.round(wTop);
  g.rect(cx - hw - 2, topY - 2, hw * 2 + 4, 2, 0x3a3f46); g.rect(cx - hw - 2, topY - 2, hw * 2 + 4, 1, 0x5a606a);   // 회랑
  for (let x = cx - hw - 2; x < cx + hw + 2; x += 2) g.put(x, topY - 3, 0x3a3f46);                     // 난간
  g.rect(cx - hw + 1, topY - 9, hw * 2 - 2, 7, 0xdfe9f0);                                             // 등롱 유리
  g.rect(cx - 1, topY - 8, 2, 5, 0xfff0b0); g.rect(cx - hw + 1, topY - 9, 1, 7, 0x8fb3c8); g.rect(cx + hw - 2, topY - 9, 1, 7, 0x8fb3c8);
  g.rect(cx - hw, topY - 12, hw * 2, 3, cap[1]); g.rect(cx - hw, topY - 12, hw * 2, 1, cap[0]); g.rect(cx + hw - 2, topY - 11, 2, 2, cap[2]);   // 돔
  g.rect(cx - hw + 2, topY - 14, hw * 2 - 4, 2, cap[1]); g.rect(cx - hw + 2, topY - 14, 2, 1, cap[0]);
  g.rect(cx - 1, topY - 17, 2, 3, 0x2c3137);                                                           // 피뢰침
  g.outline();
  return g;
}

/** 등주 — 기둥 위 원통 두표 */
function beacon(color: number): Grid {
  const g = new Grid(14, 42);
  const [h, m, l] = ramp(color), stone = ramp(0x8f949c);
  g.rect(3, 36, 8, 4, stone[1]); g.rect(3, 36, 8, 1, stone[0]); g.rect(9, 37, 2, 3, stone[2]);
  for (let y = 12; y < 36; y++) { g.put(6, y, 0x5a606a); g.put(7, y, 0x2c3137); }
  g.rect(4, 2, 6, 10, m); g.rect(4, 2, 2, 10, h); g.rect(8, 2, 2, 10, l); g.rect(5, 0, 4, 2, l);
  g.outline();
  return g;
}

/** 어선(옆에서 본 연안 채낚기 배) — 흰 뱃전 · 푸른 선체 · 붉은 바닥 · 조타실 · 돛대와 집어등 줄 · 갑판의 그물 · 부표 */
export interface BoatOpts { len: number; hull: number; trim?: number; lamps?: boolean }

function boat(o: BoatOpts): Grid {
  const W = o.len + 2, H = 54;
  const g = new Grid(W, H);
  const hull = ramp(o.hull), white = ramp(0xe8eef2), keel = ramp(o.trim ?? 0x8a3a30), wood = ramp(0xc9a878);
  const deckY = 28, botY = 46, L = o.len;
  for (let y = deckY; y <= botY; y++) {                                                                // 선체 — 고물(왼쪽)은 곧고 이물(오른쪽)은 치켜 올라간다
    const t = (y - deckY) / (botY - deckY);
    const x0 = 2 + Math.round(t * 7), x1 = L - 1 - Math.round(t * t * 16) - (y < deckY + 2 ? 0 : 1);
    for (let x = x0; x <= x1; x++) {
      const tone = y < deckY + 3 ? white : y > botY - 4 ? keel : hull;
      g.put(x, y, y === deckY ? tone[0] : x > x1 - 3 ? tone[2] : tone[1]);
    }
  }
  for (let k = 0; k < 5; k++) g.rect(L - 4 + k, deckY - 1 - k, 2, 2, white[1]);                        // 이물 끝
  g.rect(3, deckY - 3, L - 8, 3, wood[1]); g.rect(3, deckY - 3, L - 8, 1, wood[0]);                    // 갑판
  const cx0 = Math.round(L * 0.56), cw = Math.round(L * 0.24);
  g.rect(cx0, deckY - 17, cw, 14, white[1]); g.rect(cx0, deckY - 17, 2, 14, white[0]); g.rect(cx0 + cw - 2, deckY - 17, 2, 14, white[2]);   // 조타실
  g.rect(cx0 - 1, deckY - 19, cw + 2, 2, 0x6a7080); g.rect(cx0 - 1, deckY - 19, cw + 2, 1, 0x9aa0ac);                                         // 지붕
  for (let k = 0; k < 3; k++) { const wx = cx0 + 3 + k * Math.floor((cw - 6) / 3 + 1); g.rect(wx, deckY - 14, 4, 5, 0x27333f); g.put(wx, deckY - 14, 0x6f8da6); }   // 창
  const mx = Math.round(L * 0.36);
  for (let y = 3; y < deckY - 3; y++) { g.put(mx, y, 0x8a6a48); g.put(mx + 1, y, 0x5b4630); }          // 돛대
  if (o.lamps !== false) {                                                                             // 집어등 줄 — 돛대 꼭대기에서 이물 · 고물로
    for (const [ex, ey] of [[L - 8, deckY - 6], [5, deckY - 6]] as const) {
      const n = Math.max(3, Math.round(Math.abs(ex - mx) / 6));
      for (let k = 1; k <= n; k++) {
        const t = k / (n + 1), x = Math.round(mx + (ex - mx) * t), y = Math.round(4 + (ey - 4) * t + Math.sin(t * Math.PI) * 3);
        g.put(x, y - 1, 0x3a3f46); g.rect(x, y, 2, 2, 0xfff0b0); g.put(x + 1, y + 1, 0xe8b23a);
      }
    }
  }
  const [nh, nm, nl] = ramp(0x3f7a58);                                                                 // 그물 더미
  for (let y = 0; y < 5; y++) for (let x = 0; x < 13 - y; x++) g.put(10 + x + (y >> 1), deckY - 4 - y, (x + y) % 3 === 0 ? nh : x > 9 - y ? nl : nm);
  for (const bx of [5, 26]) { g.rect(bx, deckY - 6, 3, 3, 0xe86a3a); g.put(bx, deckY - 6, 0xf6a47a); }  // 부표
  g.outline();
  return g;
}

/** 소품 id → 그리는 법. 값만 바꾸면 그림이 바뀐다 */
// ── 339차 — 재설계 지도의 소품(가게 앞 · 항만 · 마당 · 풀밭). 모두 같은 도트 방식 ────────────────────────────────

/** 가게 앞 수조 — 받침 위의 유리 수조(물 · 물고기 둘) */
/**
 * 수조 — `f` = 움직임 프레임(0 ~ 7 · 341차). 물고기 두 마리가 서로 엇갈려 오가고(네 칸 갔다가 돌아선다), 물풀이 한 칸씩 흔들린다.
 * 프레임 0이 서 있는 그림이다.
 */
function fishtank(f = 0): Grid {
  const g = new Grid(24, 16);
  const [sh, sm, sl] = ramp(0x8a94a0);
  g.rect(2, 12, 20, 2, sm); g.rect(3, 14, 2, 1, sl); g.rect(19, 14, 2, 1, sl);                          // 받침
  g.rect(1, 2, 22, 10, 0x4e9cc6); g.rect(1, 2, 22, 2, 0x9bd6ee); g.rect(2, 4, 2, 6, 0x7fc4e2);          // 물 · 수면 · 유리 빛
  g.rect(1, 1, 22, 1, sh); g.rect(1, 11, 22, 1, sl);
  const path = [0, 1, 2, 3, 4, 3, 2, 1];
  // 물고기 — 몸 4 × 2 · 꼬리 한 칸(가는 쪽 반대) · 머리 쪽 한 점
  const fish = (x: number, y: number, right: boolean, body: number, head: number): void => {
    g.rect(x, y, 4, 2, body);
    g.put(right ? x - 1 : x + 4, y + 1, body);
    g.put(right ? x + 3 : x, y, head);
  };
  const a = ((f % 8) + 8) % 8, b = (a + 3) % 8;
  fish(6 + path[a], 6, a < 4, 0xe8a04a, 0xf6c070);
  fish(16 - path[b], 8, b >= 4, 0xcfd6dc, 0x2a2a38);
  const lean = a === 2 || a === 3 || a === 4 ? 1 : 0;                                                    // 물풀 끝이 물결에 한 칸
  g.put(5, 9, 0x3f8a5a); g.put(5 + lean, 8, 0x3f8a5a); g.put(20, 9, 0x3f8a5a); g.put(20 - lean, 8, 0x3f8a5a);
  if (a % 4 === 1) g.put(12, 4, 0xd6f0fa);                                                               // 공기 방울
  g.outline();
  return g;
}

/** 화분 — 토분 + 잎 뭉치(꽃 색은 `bloom`) */
function pot(bloom?: number): Grid {
  const g = new Grid(12, 15);
  const [lh, lm, ll] = ramp(0x4f9a4a);
  for (const [x, y, w] of [[3, 1, 5], [1, 3, 9], [1, 5, 10], [2, 7, 8]] as const) g.rect(x, y, w, 2, lm);
  g.rect(3, 1, 3, 1, lh); g.rect(2, 3, 3, 1, lh); g.rect(7, 7, 3, 2, ll); g.rect(8, 5, 3, 2, ll);
  if (bloom !== undefined) { g.put(4, 2, bloom); g.put(8, 4, bloom); g.put(2, 6, bloom); g.put(7, 7, mix(bloom, 0xffffff, 0.4)); }
  const [ph, pm, pl] = ramp(0xb5683f);
  g.rect(2, 9, 8, 2, ph); g.rect(3, 11, 6, 3, pm); g.rect(7, 11, 2, 3, pl);
  g.outline();
  return g;
}

/** 세움 간판(A자 메뉴판) */
function aboard(): Grid {
  const g = new Grid(12, 16);
  const [wh, wm, wl] = ramp(0x8a5a34);
  g.rect(1, 1, 10, 11, wm); g.rect(1, 1, 10, 1, wh); g.rect(10, 2, 1, 10, wl);
  g.rect(2, 2, 8, 9, 0x2f4a3a);
  g.rect(3, 4, 5, 1, 0xe9ecdf); g.rect(3, 6, 6, 1, 0xe9ecdf); g.rect(3, 8, 4, 1, 0xe6c14b);
  g.rect(1, 12, 2, 3, wl); g.rect(9, 12, 2, 3, wl);
  g.outline();
  return g;
}

/** 어상자 더미 — 흰 스티로폼 상자 둘 + 노란 플라스틱 상자 */
function crate(): Grid {
  const g = new Grid(18, 15);
  g.rect(1, 8, 10, 6, 0xe6ebef); g.rect(1, 8, 10, 1, 0xfbfdff); g.rect(1, 11, 10, 1, 0x3f7ac0); g.rect(9, 9, 2, 5, 0xbfc7cf);
  g.rect(3, 2, 10, 6, 0xe6ebef); g.rect(3, 2, 10, 1, 0xfbfdff); g.rect(3, 5, 10, 1, 0x3f7ac0); g.rect(11, 3, 2, 5, 0xbfc7cf);
  const [yh, ym, yl] = ramp(0xe0a92e);
  g.rect(11, 9, 6, 5, ym); g.rect(11, 9, 6, 1, yh); g.rect(15, 10, 2, 4, yl); g.put(12, 11, yl); g.put(14, 11, yl);
  g.outline();
  return g;
}

/** 자판기 */
function vending(color: number): Grid {
  const g = new Grid(14, 24);
  const [h, m, l] = ramp(color);
  g.rect(1, 1, 12, 21, m); g.rect(1, 1, 12, 1, h); g.rect(11, 2, 2, 20, l);
  g.rect(2, 3, 8, 9, 0x2a3442);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) g.rect(3 + i * 3, 4 + j * 3, 2, 2, [0xe0553f, 0x5fb0e0, 0xe6c14b, 0x6fc07a][(i + j * 2) % 4]);
  g.rect(2, 13, 8, 1, 0xf3f1ea); g.rect(3, 15, 6, 4, 0x1f2630); g.rect(10, 14, 1, 2, 0xe6c14b);
  g.rect(1, 22, 12, 1, 0x3a3a48);
  g.outline();
  return g;
}

/** 파라솔 탁자 — 줄무늬 파라솔 · 둥근 탁자 · 의자 둘 */
function parasol(color: number, f = 0): Grid {
  const g = new Grid(28, 27);
  const [h, m, l] = ramp(color);
  // 탁자 · 의자
  const [wh, wm, wl] = ramp(0xb98a5a);
  g.rect(9, 19, 10, 3, wm); g.rect(9, 19, 10, 1, wh); g.rect(13, 22, 2, 3, wl);
  g.rect(4, 20, 4, 2, 0xe9ecef); g.rect(5, 22, 2, 3, 0xb9c0c8); g.rect(20, 20, 4, 2, 0xe9ecef); g.rect(21, 22, 2, 3, 0xb9c0c8);
  // 기둥 · 지붕
  g.rect(13, 12, 2, 8, 0x8a8f98);
  for (let y = 0; y < 11; y++) {
    const half = [5, 8, 10, 12, 13, 13, 13, 12, 10, 8, 4][y];
    for (let x = 14 - half; x < 14 + half; x++) {
      const stripe = Math.floor((x + 100) / 4) % 2 === 0;
      g.put(x, 1 + y, stripe ? (y < 3 ? h : y > 7 ? l : m) : (y > 7 ? 0xd4d0c6 : 0xf6f2e8));
    }
  }
  // 342차 — 펄럭임(f 1 ~ 3): 자락 끝이 여섯 칸 물결로 한 칸씩 처지고, 물결이 그림마다 두 칸 옮겨 간다
  if (f > 0) {
    for (let x = 1; x < 27; x++) {
      if (Math.floor((x + f * 2) / 3) % 2 === 0) continue;
      let bottom = -1;
      for (let y = 11; y >= 1; y--) if (g.c[y][x] !== null && !(x >= 13 && x <= 14 && y >= 12)) { bottom = y; break; }
      if (bottom < 6) continue;
      const stripe = Math.floor((x + 100) / 4) % 2 === 0;
      g.put(x, bottom + 1, stripe ? l : 0xd4d0c6);
    }
  }
  g.rect(13, 0, 2, 1, 0x8a8f98);
  g.outline();
  return g;
}

/**
 * 342차 — 깃발(장대 가운데 · 천은 오른쪽으로 날린다 — 왼쪽 바람은 그림을 뒤집는다). f 0 = 늘어진 천 · 1 ~ 6 = 펄럭임.
 * 삼색 띠(색 · 흰 · 색)의 항구 깃발 — 특정 나라 · 단체의 기가 아니다.
 */
function flag(color: number, f = 0): Grid {
  const W = 36, H = 46, px = 17;
  const g = new Grid(W, H);
  g.rect(px - 2, H - 3, 6, 2, 0x6a6f78); g.rect(px - 2, H - 3, 6, 1, 0x9aa0aa);
  g.rect(px, 3, 2, H - 6, 0xc9ced6); g.rect(px + 1, 3, 1, H - 6, 0x8e949e);
  g.rect(px, 2, 2, 1, 0xe6c14b);
  const [h, m, l] = ramp(color);
  if (f === 0) {
    for (let y = 0; y < 15; y++) {
      const w = y < 11 ? 4 : y < 13 ? 3 : 2;
      for (let x = 0; x < w; x++) g.put(px + 2 + x, 4 + y, x === 1 && y < 12 ? 0xf6f2e8 : x === 0 ? h : x >= w - 1 ? l : m);
    }
  } else {
    const ph = ((f - 1) / FLAG_WAVE) * Math.PI * 2;
    for (let i = 0; i < 14; i++) {
      const a = i / 13, t = i * 0.75 - ph;
      const off = Math.round(Math.sin(t) * a * 2);
      const slope = Math.cos(t) * a;                       // 내려가는 면은 그늘 · 올라가는 면은 밝다
      const hgt = i > 11 ? 8 : 9;
      for (let y = 0; y < hgt; y++) {
        const white = y >= 3 && y <= 5;
        g.put(px + 2 + i, 4 + off + y, white ? (slope > 0.4 ? 0xd4d0c6 : 0xf6f2e8) : slope > 0.4 ? l : slope < -0.4 ? h : m);
      }
    }
  }
  g.outline();
  return g;
}
const FLAG_WAVE = 6;

/** 342차 — 물에 뜬 부표(반쯤 잠긴 공 · 흰 띠 · 짧은 기둥과 꼭대기 표지). 밑줄은 물결 */
function buoy(color: number, top: number): Grid {
  const g = new Grid(12, 17);
  const [h, m, l] = ramp(color);
  g.rect(3, 8, 6, 6, m); g.rect(2, 9, 8, 4, m); g.rect(3, 8, 3, 2, h); g.rect(7, 11, 2, 2, l); g.rect(2, 12, 8, 1, l);
  g.rect(2, 10, 8, 1, 0xf3f1ea);
  g.rect(5, 3, 2, 5, 0x8a8f98); g.rect(4, 1, 4, 3, top); g.put(4, 1, mix(top, 0xffffff, 0.4));
  g.outline();
  // 물결 — 테두리 뒤에 얹는다(물빛보다 밝은 잔물결 두 토막)
  g.rect(0, 15, 3, 1, 0xd6ecf5); g.rect(9, 15, 3, 1, 0xd6ecf5); g.rect(4, 16, 4, 1, 0xbfe0ee);
  return g;
}

/** 계선주(배 묶는 말뚝) */
function bollard(): Grid {
  const g = new Grid(8, 9);
  g.rect(2, 3, 4, 4, 0x2f333c); g.rect(1, 1, 6, 2, 0xe0a92e); g.rect(1, 1, 6, 1, 0xf6d05a); g.rect(2, 3, 1, 4, 0x4a4f5a); g.rect(1, 7, 6, 1, 0x1f2229);
  g.outline();
  return g;
}

/** 그물 더미 — 초록 그물 + 부표 */
function netpile(): Grid {
  const g = new Grid(18, 11);
  const [h, m, l] = ramp(0x3f8a6a);
  for (const [x, y, w] of [[4, 1, 9], [2, 3, 14], [1, 5, 16], [1, 7, 16]] as const) g.rect(x, y, w, 2, m);
  for (let y = 2; y < 9; y += 2) for (let x = 2 + (y % 4); x < 16; x += 4) g.put(x, y, l);
  g.rect(5, 1, 4, 1, h); g.rect(3, 3, 4, 1, h);
  g.rect(12, 2, 3, 3, 0xe0703a); g.put(12, 2, 0xf6a070); g.rect(3, 6, 3, 3, 0xf3f1ea);
  g.outline();
  return g;
}

/** 부표 무더기 — 주황 · 흰 공 */
function buoys(): Grid {
  const g = new Grid(16, 13);
  const ball = (cx: number, cy: number, col: number): void => {
    const [h, m, l] = ramp(col);
    g.rect(cx - 2, cy - 3, 4, 6, m); g.rect(cx - 3, cy - 2, 6, 4, m); g.rect(cx - 2, cy - 2, 2, 2, h); g.rect(cx + 1, cy, 2, 2, l);
  };
  ball(4, 8, 0xe0703a); ball(11, 8, 0xf0ede4); ball(8, 4, 0xe0703a);
  g.outline();
  return g;
}

/** 나무 울타리 한 칸(가로 32칸 — 타일 한 칸을 채운다) */
function fence(): Grid {
  const g = new Grid(32, 11);
  const [h, m, l] = ramp(0xb98a5a);
  g.rect(0, 4, 32, 1, m); g.rect(0, 7, 32, 1, l);
  for (let x = 1; x < 32; x += 6) { g.rect(x, 1, 3, 9, m); g.rect(x, 1, 1, 9, h); g.put(x + 1, 0, m); g.rect(x + 2, 2, 1, 8, l); }
  g.outline();
  return g;
}

/** 꽃 무더기 */
function flowers(seed: number): Grid {
  const g = new Grid(14, 9);
  const r = rng(seed);
  const [, lm, ll] = ramp(0x4f9a4a);
  for (let i = 0; i < 16; i++) { const x = 1 + Math.floor(r() * 12), y = 3 + Math.floor(r() * 5); g.put(x, y, r() < 0.5 ? lm : ll); }
  for (let i = 0; i < 7; i++) { const x = 1 + Math.floor(r() * 11), y = 1 + Math.floor(r() * 5); const c = [0xf2a0b8, 0xf6d868, 0xfdfaf0, 0xe0705a][Math.floor(r() * 4)]; g.put(x, y, c); g.put(x + 1, y, c); g.put(x, y + 1, mix(c, 0x3a2a4a, 0.25)); }
  return g;
}

/** 덤불 */
function shrub(): Grid {
  const g = new Grid(14, 11);
  const [h, m, l] = ramp(0x4a944a);
  for (const [x, y, w] of [[4, 1, 6], [2, 2, 10], [1, 4, 12], [1, 6, 12], [2, 8, 10]] as const) g.rect(x, y, w, 2, m);
  g.rect(4, 2, 3, 1, h); g.rect(2, 4, 3, 1, h); g.rect(8, 3, 2, 1, h); g.rect(8, 7, 4, 2, l); g.rect(4, 8, 3, 1, l); g.put(6, 5, l);
  g.outline();
  return g;
}

/** 바윗돌 — `wet`이면 물속 바위(짙은 색 · 둘레에 물거품) */
function boulder(wet = false): Grid {
  const g = new Grid(18, 13);
  const [h, m, l] = ramp(wet ? 0x5f625f : 0x928c80);
  for (const [x, y, w] of [[6, 2, 6], [4, 3, 10], [3, 5, 12], [3, 7, 12], [4, 9, 10]] as const) g.rect(x, y, w, 2, m);
  g.rect(6, 2, 4, 1, h); g.rect(4, 3, 4, 2, h); g.rect(10, 7, 5, 2, l); g.rect(8, 9, 6, 2, l); g.put(8, 5, l); g.put(9, 6, l);
  g.outline();
  if (wet) for (let x = 2; x < 16; x++) if ((x * 7) % 3 !== 0) { g.put(x, 11, 0xe6f3fa); if (x % 4 === 0) g.put(x, 12, 0xcfe8f6); }
  return g;
}

/** 텃밭 채소 한 줄(가로 32칸 — 타일 한 칸) — 두둑 위의 잎 뭉치 여섯 */
function vegrow(seed: number): Grid {
  const g = new Grid(32, 8);
  const r = rng(seed);
  g.rect(1, 5, 30, 2, 0x9a7748); g.rect(1, 5, 30, 1, 0xb08b57);
  for (let i = 0; i < 6; i++) {
    const x = 2 + i * 5, kind = r();
    const [h, m, l] = ramp(kind < 0.5 ? 0x5aa552 : kind < 0.8 ? 0x7cbd5f : 0x3f8a52);
    g.rect(x, 2, 4, 3, m); g.rect(x + 1, 1, 2, 1, m); g.put(x, 2, h); g.put(x + 1, 1, h); g.put(x + 3, 4, l);
    if (kind > 0.9) g.put(x + 2, 2, 0xd9553f);
  }
  return g;
}

/** 정자(전망대) — 돌 기단 · 붉은 기둥 넷 · 기와 지붕(처마 끝이 살짝 들린다) */
function pavilion(): Grid {
  const g = new Grid(46, 46);
  const [sh, sm, sl] = ramp(0xa9a498);
  g.rect(6, 38, 34, 5, sm); g.rect(6, 38, 34, 1, sh); g.rect(6, 42, 34, 1, sl); for (let x = 10; x < 40; x += 8) g.rect(x, 39, 1, 3, sl);   // 기단
  const [ph, pm, pl] = ramp(0xa83a2e);
  for (const x of [9, 19, 25, 35]) { g.rect(x, 20, 2, 18, pm); g.put(x, 20, ph); g.rect(x + 1, 22, 1, 16, pl); }                            // 기둥
  g.rect(9, 30, 28, 1, pm); g.rect(9, 33, 28, 1, pl);                                                                                   // 난간
  const [th, tm, tl] = ramp(0x4f5764);
  for (let y = 0; y < 16; y++) {                                                                                                         // 지붕
    const half = 4 + Math.round(y * 1.15);
    for (let x = 23 - half; x < 23 + half; x++) g.put(x, 5 + y, x < 23 - half + 3 ? th : x > 23 + half - 4 ? tl : (y % 3 === 2 ? tl : tm));
  }
  g.rect(1, 20, 4, 1, tm); g.rect(41, 20, 4, 1, tl); g.put(0, 19, th); g.put(45, 19, tl);                                                 // 들린 처마 끝
  g.rect(2, 21, 42, 1, tl);
  g.rect(22, 2, 2, 3, 0xd9b24a); g.put(22, 1, 0xf6d868);                                                                                // 절병통
  g.outline();
  return g;
}

/**
 * 343차 — 시장 통로의 아케이드 지붕 한 장(가로 3칸 — `tiles` 2면 두 칸 · 세로 2칸 남짓). 골이 진 밝은 판 · 강철 살 · 남쪽 처마 · 두 끝 기둥 발.
 * 그림은 불투명하게 굽고, 씬이 소품 정의의 알파(`PropDef.alpha`)로 비치게 세운다 — 그 밑에 선 사람은 더 비쳐 보인다(R10).
 */
function arcade(tiles = 3): Grid {
  const W = tiles * 32, H = 72;
  const g = new Grid(W, H);
  const pan = 0xbfe3f0, panHi = 0xe6f6fb, panLo = 0x9ccbdd, steel = 0x59616b, steelHi = 0x8a939d;
  for (let y = 3; y < 61; y++) for (let x = 0; x < W; x++) g.put(x, y, y % 6 === 3 ? panHi : y % 6 === 0 ? panLo : pan);
  for (let x = 0; x < W; x += 16) g.rect(x, 3, 2, 58, steel);
  g.rect(W - 2, 3, 2, 58, steel);
  g.rect(0, 31, W, 2, steelHi);                                                   // 가운데 도리
  g.rect(0, 0, W, 3, steel); g.rect(0, 0, W, 1, steelHi);                         // 북쪽 도리
  g.rect(0, 61, W, 4, steel); g.rect(0, 61, W, 1, steelHi); g.rect(0, 65, W, 1, 0x3a4048);   // 남쪽 처마
  g.rect(0, 66, 3, 6, steel); g.rect(W - 3, 66, 3, 6, steel);                     // 기둥 발
  return g;
}

/** 343차 — 포장마차: 주황 줄무늬 천막 · 트인 앞(나무 판매대 · 김 나는 솥 · 알전구) · 둥근 의자 둘. 다리 밑 좌판 줄에 선다 */
function pojang(): Grid {
  const g = new Grid(48, 36);
  const [th, tm, tl] = ramp(0xe07a2a);
  // 천막 지붕 — 줄무늬 · 아래 물결 단
  for (let x = 1; x < 47; x++) { const stripe = Math.floor((x - 1) / 6) % 2 === 0; for (let y = 2; y < 13; y++) g.put(x, y, stripe ? (y < 4 ? th : y > 10 ? tl : tm) : (y > 10 ? 0xd9d2c2 : 0xf4efe2)); }
  for (let x = 1; x < 47; x += 6) { g.rect(x + 1, 13, 4, 1, Math.floor((x - 1) / 6) % 2 === 0 ? tl : 0xd9d2c2); }
  // 기둥 · 안쪽 그늘
  g.rect(2, 13, 2, 17, 0x5a6370); g.rect(44, 13, 2, 17, 0x5a6370);
  g.rect(4, 14, 40, 9, 0x3a2f2a);
  // 알전구 · 솥과 김
  g.rect(12, 14, 1, 2, 0x8a8f98); g.rect(11, 16, 3, 3, 0xf6d868); g.put(12, 17, 0xfff6c0);
  g.rect(33, 14, 1, 2, 0x8a8f98); g.rect(32, 16, 3, 3, 0xf6d868); g.put(33, 17, 0xfff6c0);
  g.rect(20, 18, 9, 5, 0x9aa0a8); g.rect(20, 18, 9, 1, 0xd5d9df); g.rect(27, 19, 2, 4, 0x6c727a);
  g.put(22, 16, 0xf3f1ea); g.put(24, 15, 0xf3f1ea); g.put(26, 16, 0xf3f1ea); g.put(23, 14, 0xe6ebef);
  // 판매대
  const [wh, wm, wl] = ramp(0x8a5a34);
  g.rect(3, 23, 42, 6, wm); g.rect(3, 23, 42, 1, wh); g.rect(3, 28, 42, 1, wl);
  for (let x = 7; x < 42; x += 9) g.rect(x, 21, 4, 2, [0xd9553f, 0xf4efe2, 0x6fc07a, 0xe6c14b][((x - 7) / 9) % 4]);   // 접시 · 그릇
  // 다리 · 둥근 의자
  g.rect(5, 29, 2, 5, wl); g.rect(41, 29, 2, 5, wl);
  for (const sx of [14, 28]) { g.rect(sx, 30, 7, 2, 0xc8402a); g.rect(sx, 30, 7, 1, 0xe0553f); g.rect(sx + 1, 32, 1, 3, 0x3a3a48); g.rect(sx + 5, 32, 1, 3, 0x3a3a48); }
  g.outline();
  return g;
}

/** 343차 — 시장 입구 문: 두 기둥 + 파란 현판(흰 물고기 그림 · 노란 테) + 현판 밑 세모 깃발 줄. 통로(3칸)를 걸친다 */
function mkgate(): Grid {
  const W = 104, H = 52;
  const g = new Grid(W, H);
  const post = 0x5a6370, postHi = 0x8a939d, board = 0x2f66b0, boardHi = 0x4f86cf, trim = 0xe6c14b;
  g.rect(2, 16, 5, 33, post); g.rect(2, 16, 2, 33, postHi); g.rect(W - 7, 16, 5, 33, post); g.rect(W - 7, 16, 2, 33, postHi);
  g.rect(0, 48, 9, 3, 0x3a4048); g.rect(W - 9, 48, 9, 3, 0x3a4048);               // 주춧돌
  g.rect(0, 2, W, 15, board); g.rect(1, 3, W - 2, 2, boardHi); g.rect(1, 14, W - 2, 2, mix(board, 0x1a1420, 0.35));
  g.rect(0, 1, W, 1, trim); g.rect(0, 17, W, 1, trim); g.rect(0, 1, 1, 17, trim); g.rect(W - 1, 1, 1, 17, trim);
  const fish = ['....####.....#', '..########..##', '.##.#######.##', '##############', '.##########.##', '..########..##', '....####.....#'];
  for (const fx of [W / 2 - 24, W / 2 - 7, W / 2 + 10]) fish.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') g.put(fx + i, 6 + j, 0xfdfaf0); }));
  const pennant = [0xe6c14b, 0xd9553f, 0xfdfaf0, 0x3f9a6a];
  for (let x = 10, n = 0; x < W - 14; x += 8, n++) { const c = pennant[n % 4]; g.rect(x, 18, 5, 1, c); g.rect(x + 1, 19, 3, 1, c); g.put(x + 2, 20, c); }
  g.outline();
  return g;
}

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
  // 339차 — 남은 길가 물건 · 등대 · 배
  sign_stop: () => roadSign({ head: 'stop', poleH: 26 }),
  sign_warn: () => roadSign({ head: 'warn', poleH: 26 }),
  sign_blue: () => roadSign({ head: 'blue', poleH: 26 }),
  trash: () => bin(0x3f7a58),
  trash2: () => bin(0x7a808c, true),
  hydrant: () => hydrant(),
  lighthouse_red: () => lighthouse({ w: 24, h: 64, body: 0xd8402c, cap: 0xb5332a }),
  lighthouse_green: () => lighthouse({ w: 24, h: 64, body: 0xf0f0ec, cap: 0x3a9a5a }),
  lighthouse_white: () => lighthouse({ w: 24, h: 64, body: 0xf0f0ec, cap: 0x6a6f76 }),
  lighthouse_major: () => lighthouse({ w: 34, h: 96, body: 0xf0f0ec, cap: 0x6a6f76, band: 0xd8402c }),
  beacon_green: () => beacon(0x3a9a5a),
  boat: () => boat({ len: 86, hull: 0x2f66b0 }),
  // 339차 — 재설계 지도의 소품
  fishtank: () => fishtank(),
  pot: () => pot(0xf2a0b8),
  aboard: () => aboard(),
  crate: () => crate(),
  vending: () => vending(0xc8402a),
  parasol: () => parasol(0xd9553f),
  bollard: () => bollard(),
  netpile: () => netpile(),
  buoys: () => buoys(),
  // 342차 — 깃발 셋(빨강 · 파랑 · 노랑) · 물에 뜬 부표 둘
  flag: () => flag(0xd9553f),
  flag_b: () => flag(0x3f77c8),
  flag_y: () => flag(0xe6b83a),
  buoy: () => buoy(0xe0703a, 0xd8402c),
  buoy_y: () => buoy(0xe6c14b, 0x3a9a5a),
  fence: () => fence(),
  flowers: () => flowers(17),
  shrub: () => shrub(),
  boulder: () => boulder(),
  searock: () => boulder(true),
  streettree: () => tree({ canopyR: 11, trunkH: 11, leaf: 0x58a552, seed: 41 }),
  pavilion: () => pavilion(),
  // 343차 — 시장: 통로 위 아케이드 지붕 · 입구 문
  arcade: () => arcade(),
  arcade2: () => arcade(2),                                                                     // 두 칸짜리(줄 끝 맞춤)
  pojang: () => pojang(),
  mkgate: () => mkgate(),
  vegrow: () => vegrow(23),
};

/**
 * 339차 — 가게 간판 판(판 색 = 가게 종류). 그림 48 × 68px · 기둥 밑 = 위에서 66px(`originY`) ·
 * 판 가운데 = 기둥 밑에서 44px 위(`iconUp`) · 아이콘은 2배(`iconPx` 32 — 지도 도트 입자 2px에 맞춘다)
 */
export const SIGNBOARD = { originY: 66 / 68, iconUp: 44, iconPx: 32 } as const;
export function signboardTexture(scene: Phaser.Scene, color: number): string | null {
  return bakeGrid(scene, `pa_signboard_${color.toString(16)}`, () => signboard(color));
}

// ── 341차 — 움직이는 소품 ────────────────────────────────────────────────────────────────────────────────
// 사용자 지시 — 「조경 화단, 가로수 등 바람에 흔들리는 작은 무브먼트 … (바람이 강할 때 등)」 · 「수조안에서 움직이는 연출」.
// 도트 그림은 돌리거나 늘리면 뭉개진다 → 움직임마다 그림을 따로 굽고 번갈아 보인다(프레임 애니메이션).

/** 움직임 종류 — 흔들림(잎) · 수조(물고기) · 출렁임(물에 뜬 배) · 342차: 펄럭임(파라솔 자락) · 깃발 · 뜬 부표(출렁임 + 기울기) */
export type PropMotion = 'sway' | 'tank' | 'bob' | 'flap' | 'flag' | 'float';
const FLAG_COLOR: Record<string, number> = { flag: 0xd9553f, flag_b: 0x3f77c8, flag_y: 0xe6b83a };
const BUOY_LOOK: Record<string, [number, number]> = { buoy: [0xe0703a, 0xd8402c], buoy_y: [0xe6c14b, 0x3a9a5a] };
/** 바람에 흔들리는 소품 — [밑에서 그대로 두는 줄 수(줄기 밑동 · 화분), 가장 크게 미는 칸 수] */
const SWAY: Record<string, [number, number]> = {
  tree: [6, 2], bush: [6, 2], tree_m1: [6, 2], tree_m2: [7, 2], streettree: [6, 2],
  pine: [5, 2], pine2: [5, 2], pine_m: [6, 2], tree2: [4, 1],
  shrub: [2, 1], flowers: [2, 1], vegrow: [1, 1], pot: [7, 1],
};
export const SWAY_FRAMES = 5;      // −2 … +2칸(가운데 = 서 있는 그림)
export const TANK_FRAMES = 8;

export function propMotion(id: string): PropMotion | null {
  return SWAY[id] ? 'sway' : id === 'fishtank' ? 'tank' : id === 'boat' ? 'bob'
    : id === 'parasol' ? 'flap' : FLAG_COLOR[id] !== undefined ? 'flag' : BUOY_LOOK[id] ? 'float' : null;
}

/** 줄마다 옆으로 민 그림 — 밑동(`fixed`줄)은 그대로, 위로 갈수록 `k`칸까지(끝이 더 휜다) */
function shearGrid(g: Grid, k: number, fixed: number): Grid {
  const out = new Grid(g.w, g.h);
  const span = Math.max(1, g.h - 1 - fixed);
  for (let y = 0; y < g.h; y++) {
    const t = Math.max(0, (g.h - 1 - fixed - y) / span);
    const dx = Math.round(k * Math.pow(t, 1.4));
    for (let x = 0; x < g.w; x++) { const c = g.c[y][x]; if (c !== null) out.put(x + dx, y, c); }
  }
  return out;
}

// ── 348차 — 3D로 구운 나무 · 풀 그림 ──────────────────────────────────────────────────────────────────────────

/** 349차 — 나무 · 풀(348)과 길가 · 물가 소품(349)을 한 표로 */
const PRERENDER_ALL: Readonly<Record<string, readonly PrerenderArt[]>> = { ...PRERENDER_TREES, ...PRERENDER_PROPS };
const PR_BY_KEY = new Map<string, PrerenderArt>();
for (const [id, arts] of Object.entries(PRERENDER_ALL)) arts.forEach((a, v) => PR_BY_KEY.set(`pr_${id}_${v}`, a));

/** 구운 그림 파일 목록(부트가 싣는다) — [텍스처 키, 상대 경로] */
export function prerenderFiles(): [string, string][] {
  const out: [string, string][] = [];
  for (const [id, arts] of Object.entries(PRERENDER_TREES)) arts.forEach((_, v) => out.push([`pr_${id}_${v}`, `prerender/trees/${id}_${v}.png`]));
  for (const [id, arts] of Object.entries(PRERENDER_PROPS)) arts.forEach((_, v) => out.push([`pr_${id}_${v}`, `prerender/props/${id}_${v}.png`]));
  for (const [key, a] of Object.entries(PRERENDER_FLORA)) out.push([key, a.file]);   // 356차 — 들꽃 포기
  for (const key of Object.keys(PRERENDER_FURNITURE)) out.push([`pf_${key}`, `prerender/furniture/${key}.png`]);   // 363차 — 집 가구
  for (const key of Object.keys(PRERENDER_FIXTURES)) out.push([`pfx_${key}`, `prerender/fixtures/${key}.png`]);   // 363차 — 가게 · 인물 집 붙박이
  return out;
}

/** 그 id에 구운 그림이 있는가(실렸는지는 보지 않는다) */
export function hasPrerender(id: string): boolean { return (PRERENDER_ALL[id]?.length ?? 0) > 0; }

/** 바라보는 쪽이 있는 소품인가(벤치 · 가로등 · 신호등 · 표지 · 자판기 · 세움 간판 · 포장마차) — 그림 v = 0 남 · 1 동 · 2 북 · 3 서 */
export function prerenderFacing(id: string): boolean { return PRERENDER_FACING.has(id); }

/**
 * 구운 그림 하나 고르기 — 같은 나무를 세로축으로 돌린 각도가 여럿이다(348 사용자 제안 — 「좌로 얼만큼 돌리느냐에서 같은 나무라도 다르게」).
 * `h`(0 ~ 1 — 자리 해시)로 고른다. 못 실었으면 null — 부르는 쪽이 코드 그림으로 돌아간다.
 */
export function prerenderPick(scene: Phaser.Scene, id: string, h = 0, face?: number): { tex: string; art: PrerenderArt } | null {
  const list = PRERENDER_ALL[id];
  if (!list?.length) return null;
  const v = PRERENDER_ANIM[id] !== undefined ? PRERENDER_ANIM[id]!                 // PIXEL_GRID 4 — 움직이는 소품은 서 있는 칸
    : face !== undefined && PRERENDER_FACING.has(id) ? ((face % list.length) + list.length) % list.length
    : Math.min(list.length - 1, Math.floor(Math.max(0, h) * list.length));
  const tex = `pr_${id}_${v}`;
  return scene.textures.exists(tex) ? { tex, art: list[v]! } : null;
}

/** 텍스처 키가 구운 나무 그림이면 그 표 값 */
export function prerenderArtOf(tex: string): PrerenderArt | null { return PR_BY_KEY.get(tex) ?? null; }

/**
 * 구운 그림의 흔들림 다섯 장 — 불투명한 칸은 줄마다 옆으로 밀고(꼭대기가 `sway`px · 밑 `fixed`줄은 그대로),
 * 반투명한 그림자는 땅에 붙어 있으니 제자리에 둔다.
 */
function prerenderSwayTextures(scene: Phaser.Scene, base: string, a: PrerenderArt): string[] | null {
  let src: ImageData | null = null;
  const out: string[] = [];
  const span = Math.max(1, a.h - 1 - a.fixed);
  for (let k = -2; k <= 2; k++) {
    if (k === 0) { out.push(base); continue; }
    const key = `${base}_sw${k + 2}`;
    if (!scene.textures.exists(key)) {
      if (!src) {
        const c = document.createElement('canvas'); c.width = a.w; c.height = a.h;
        const cx = c.getContext('2d');
        if (!cx) return null;
        cx.drawImage(scene.textures.get(base).getSourceImage() as CanvasImageSource, 0, 0);
        src = cx.getImageData(0, 0, a.w, a.h);
      }
      const cv = scene.textures.createCanvas(key, a.w, a.h);
      if (!cv) return null;
      const ctx = cv.getContext(), dst = ctx.createImageData(a.w, a.h), s = src.data, d = dst.data;
      const amt = Math.sign(k) * Math.max(1, Math.round((a.sway * Math.abs(k)) / 2));
      for (let pass = 0; pass < 2; pass++) {                       // 0 = 그림자(제자리) · 1 = 불투명(민다)
        for (let y = 0; y < a.h; y++) {
          const t = Math.max(0, (a.h - 1 - a.fixed - y) / span), dx = pass ? Math.round(amt * Math.pow(t, 1.4)) : 0;
          for (let x = 0; x < a.w; x++) {
            const i = (y * a.w + x) * 4, al = s[i + 3]!;
            if (al === 0 || (pass === 0) !== (al < 255)) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= a.w) continue;
            const j = (y * a.w + nx) * 4;
            d[j] = s[i]!; d[j + 1] = s[i + 1]!; d[j + 2] = s[i + 2]!; d[j + 3] = al;
          }
        }
      }
      ctx.putImageData(dst, 0, 0);
      cv.refresh();
    }
    out.push(key);
  }
  return out;
}

/**
 * PIXEL_GRID 4 — 3D로 구운 움직임 칸(코드 그림과 같은 차례 · 모두 같은 크기 · 기준점). 하나라도 못 실었으면 null → 코드 그림.
 */
function prerenderAnimTextures(scene: Phaser.Scene, id: string): string[] | null {
  const list = PRERENDER_ANIM[id] !== undefined ? PRERENDER_PROPS[id] : undefined;
  if (!list?.length) return null;
  const keys = list.map((_, v) => `pr_${id}_${v}`);
  return keys.every((k) => scene.textures.exists(k)) ? keys : null;
}

/**
 * 341차 — 바람에 흔들리는 소품의 지금 칸(−2 ~ 2 — `propSwayTextures` 다섯 장의 차례 − 2).
 * 1.5m/s 아래는 가끔 한 번 까딱, 5m/s까지 한 칸, 그 위는 두 칸, 9m/s부터는 바람 가는 쪽으로 누운 채 떤다.
 * 바람결이 지도를 쓸고 지나가게 위상을 바람 가는 쪽으로 흘린다(386 — 홈타운 나무도 같은 계산).
 * @param windFromDeg 바람이 불어오는 쪽(북 0 · 동 90) · `phase` 0 ~ 1 자리 해시
 */
export function swayFrame(now: number, windMs: number, windFromDeg: number, x: number, y: number, phase: number): number {
  const s = Math.max(0, windMs);
  const period = s < 1.5 ? 4200 : s < 5 ? 2600 : s < 9 ? 1700 : 1100;
  const to = ((windFromDeg + 180) % 360) * (Math.PI / 180);
  const wx = Math.sin(to), wy = -Math.cos(to);
  const lean = s >= 9 ? (wx < -0.2 ? -1 : 1) : 0;
  const w = Math.sin((now / period) * Math.PI * 2 - (x * wx + y * wy) * 0.011 + phase * 1.7);
  const k = s < 1.5 ? (w > 0.93 ? 1 : 0) : lean ? lean * Math.round(1 + w) : Math.round((s < 5 ? 1 : 2) * w);
  return Math.max(-2, Math.min(2, k));
}

/** 흔들림 그림 다섯 장의 텍스처 키(왼쪽 2 · 1 · 선 것 · 오른쪽 1 · 2). 흔들리지 않는 소품이면 null */
export function propSwayTextures(scene: Phaser.Scene, id: string, tex?: string): string[] | null {
  const pa = tex ? PR_BY_KEY.get(tex) : undefined;
  if (tex && pa && SWAY[id]) return prerenderSwayTextures(scene, tex, pa);
  const spec = SWAY[id], make = RECIPES[id];
  if (!spec || !make) return null;
  const [fixed, max] = spec;
  const out: string[] = [];
  for (let k = -2; k <= 2; k++) {
    const kk = Math.max(-max, Math.min(max, k));
    const key = kk === 0 ? bakeGrid(scene, `pa_${id}`, make) : bakeGrid(scene, `pa_${id}_sw${kk + 2}`, () => shearGrid(make(), kk, fixed));
    if (!key) return null;
    out.push(key);
  }
  return out;
}

/** 수조 그림 여덟 장(물고기가 오간다) */
export function propTankTextures(scene: Phaser.Scene): string[] | null {
  const pr = prerenderAnimTextures(scene, 'fishtank'); if (pr) return pr;
  const out: string[] = [];
  for (let f = 0; f < TANK_FRAMES; f++) {
    const key = f === 0 ? bakeGrid(scene, 'pa_fishtank', () => fishtank(0)) : bakeGrid(scene, `pa_fishtank_f${f}`, () => fishtank(f));
    if (!key) return null;
    out.push(key);
  }
  return out;
}

/** 소품 id의 그림 격자(그림법이 없으면 null) — 텍스처 없이 칸만 필요할 때(예시 그림 · 시험) */
export function propArtGrid(id: string): Grid | null {
  return RECIPES[id]?.() ?? null;
}

/**
 * PIXEL_GRID 4 — 3D로 바꾼 소품 중 충돌 몸통을 옛 코드 그림 치수로 두는 것(자리 · 충돌이 바뀌지 않게).
 * 구운 나무 · 349 소품은 줄기 몸통이지만, 수조 · 파라솔 · 깃발은 옛 그림 폭으로 막던 것이다.
 */
const OLD_BODY_IDS: ReadonlySet<string> = new Set(['fishtank', 'parasol', 'flag', 'flag_b', 'flag_y']);
const OLD_BODY = new Map<string, { width: number; height: number }>();
export function propOldBody(id: string): { width: number; height: number } | undefined {
  if (!OLD_BODY_IDS.has(id)) return undefined;
  let b = OLD_BODY.get(id);
  if (!b) { const g = RECIPES[id]?.(); if (!g) return undefined; b = { width: g.w * CELL, height: g.h * CELL }; OLD_BODY.set(id, b); }
  return b;
}

/** 아트 한 칸의 화면 px(캐릭터 입자와 같다) */
export const CELL = 2;

/**
 * 소품 id의 코드 그림 텍스처 키(없으면 굽는다). 그 id의 그림법이 없으면 null — 부르는 쪽이 옛 그림을 쓴다.
 */
export function propArtTexture(scene: Phaser.Scene, id: string): string | null {
  const make = RECIPES[id];
  return make ? bakeGrid(scene, `pa_${id}`, make) : null;
}

function bakeGrid(scene: Phaser.Scene, key: string, make: () => Grid): string | null {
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

/**
 * 342차 — 파라솔 그림 열 장: [선 것, 펄럭임 1 ~ 3, 왼쪽으로 기운 펄럭임 1 ~ 3, 오른쪽으로 기운 펄럭임 1 ~ 3].
 * 기울기는 지붕 줄만 민다(기둥 · 탁자 · 의자는 그대로 — 아래 15줄).
 */
export function propFlapTextures(scene: Phaser.Scene): string[] | null {
  const pr = prerenderAnimTextures(scene, 'parasol'); if (pr) return pr;
  const color = 0xd9553f, out: string[] = [];
  const push = (key: string | null): boolean => { if (!key) return false; out.push(key); return true; };
  if (!push(bakeGrid(scene, 'pa_parasol', () => parasol(color)))) return null;
  for (const lean of [0, -1, 1]) for (let f = 1; f <= 3; f++) {
    if (!push(bakeGrid(scene, `pa_parasol_f${f}${lean < 0 ? 'l' : lean > 0 ? 'r' : ''}`, () => (lean ? shearGrid(parasol(color, f), lean, 15) : parasol(color, f))))) return null;
  }
  return out;
}

/** 342차 — 깃발 그림 일곱 장: [늘어진 것, 펄럭임 1 ~ 6](오른쪽으로 날린다 — 왼쪽 바람은 그림을 뒤집어 쓴다) */
export function propFlagTextures(scene: Phaser.Scene, id: string): string[] | null {
  const color = FLAG_COLOR[id];
  if (color === undefined) return null;
  const pr = prerenderAnimTextures(scene, id); if (pr) return pr;
  const out: string[] = [];
  for (let f = 0; f <= FLAG_WAVE; f++) {
    const key = f === 0 ? bakeGrid(scene, `pa_${id}`, () => flag(color)) : bakeGrid(scene, `pa_${id}_f${f}`, () => flag(color, f));
    if (!key) return null;
    out.push(key);
  }
  return out;
}

/** 342차 — 뜬 부표 그림 석 장: [왼쪽으로 기운 것, 선 것, 오른쪽으로 기운 것](공은 그대로 · 기둥만 기운다) */
export function propFloatTextures(scene: Phaser.Scene, id: string): string[] | null {
  const look = BUOY_LOOK[id];
  if (!look) return null;
  const pr = prerenderAnimTextures(scene, id); if (pr) return pr;
  const out: string[] = [];
  for (const k of [-1, 0, 1]) {
    const key = k === 0 ? bakeGrid(scene, `pa_${id}`, () => buoy(look[0], look[1])) : bakeGrid(scene, `pa_${id}_t${k + 1}`, () => shearGrid(buoy(look[0], look[1]), k, 9));
    if (!key) return null;
    out.push(key);
  }
  return out;
}
