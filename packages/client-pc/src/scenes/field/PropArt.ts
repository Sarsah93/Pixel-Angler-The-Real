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
};

/**
 * 339차 — 가게 간판 판(판 색 = 가게 종류). 그림 48 × 68px · 기둥 밑 = 위에서 66px(`originY`) ·
 * 판 가운데 = 기둥 밑에서 44px 위(`iconUp`) · 아이콘은 2배(`iconPx` 32 — 지도 도트 입자 2px에 맞춘다)
 */
export const SIGNBOARD = { originY: 66 / 68, iconUp: 44, iconPx: 32 } as const;
export function signboardTexture(scene: Phaser.Scene, color: number): string | null {
  return bakeGrid(scene, `pa_signboard_${color.toString(16)}`, () => signboard(color));
}

/** 소품 id의 그림 격자(그림법이 없으면 null) — 텍스처 없이 칸만 필요할 때(예시 그림 · 시험) */
export function propArtGrid(id: string): Grid | null {
  return RECIPES[id]?.() ?? null;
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
