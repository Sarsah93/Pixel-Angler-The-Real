/**
 * @file TownArt.ts
 * @description 339차 — 지도 재설계 시범 렌더러. 계획기(`tools/town_plan/plan.mjs`)가 낸 설계 격자를 도트 타일 지도로 그린다.
 *
 * 사용자 지시(2026-12-01) — 「지금은 너무 지도를 코드로 그대로 찍어놓은 느낌 … 잘 만들어진 탑다운 뷰 게임 지형들처럼 …
 * 캐릭터와 게임 컨셉에 맞는 탑다운 타일과 맵 디자인(스타듀 같은 탑다운 맵)으로」.
 *
 * 그리는 법(계획서 `.agents/MAP_REDESIGN_SPEC.md` §4):
  *  - 타일 한 칸 = 아트 64칸 = 화면 64px(PIXEL_GRID 2026-12-04 — 아트 한 칸 = 화면 1px · 옛 32칸 × 2px). 이 파일은 아트 해상도로 그린다
 *  - 땅은 종류마다 손으로 정한 서너 색의 무늬(풀포기 · 블록 줄눈 · 물결)다 — 그라디언트 · 반투명을 쓰지 않는다
 *  - 풀 · 흙 · 모래 · 갯바위 · 얕은 물은 낮은 땅 위로 들쭉날쭉 넘어간다(칸 경계가 직선으로 드러나지 않는다)
 *  - 물가는 3/4 시점이다 — 땅의 남쪽 물에는 안벽 · 흙 벽의 옆면과 물띠 · 물거품이 보인다
 *  - 건물은 남향 정면(문 · 간판 · 창)과 지붕(맞배 · 옥상)이다. 가게 한 칸마다 문 하나 · 간판 하나
 *
 * ⚠ 아직 게임에 물리지 않았다(시범 그림 전용 — dev 하네스가 부른다). 게임의 청크 굽기(`SeamlessChunks`)로 옮기는 것은 다음 단계다.
 * ⚠ Phaser를 쓰지 않는다(캔버스 2D만) — 굽기 도구 · 위키 지도 · 게임이 같은 함수를 쓰게 하려는 것이다.
 */

import { mix } from './ColorMix.js';
import { PRERENDER_BUILDINGS } from '../../data/PrerenderBuildingArt.js';

export interface TownUnit { dx: number; w: number; kind: string; door: number; poi?: number; name?: string | null }
export interface TownBuilding {
  x: number; y: number; w: number; d: number; floors: number; kind: string;
  units: TownUnit[]; seed: number; landmark?: boolean; name?: string | null;
  /** PIXEL_GRID 6 — 3D 껍데기 스타일:변형(`tools/town_plan/assign_styles.py`). 없으면 옛 그림 */
  st?: string;
}
export interface TownProp { id: string; x: number; y: number; water?: boolean; look?: number; dir?: string }
export interface TownActor { kind: 'car' | 'person'; x: number; y: number; dir: string; look?: number; who?: number }
export interface TownLane { ax: number; ay: number; bx: number; by: number; tier: number; line?: number }
export interface TownDecal { kind: 'cross' | 'parking'; x: number; y: number; dir?: 'h' | 'v'; w?: number; h?: number }
export interface TownDesign {
  cols: number; rows: number; c0: number; r0: number;
  /** 땅 종류 — 줄마다 한 글자: `~` 깊은 물 · `-` 얕은 물 · `s` 모래 · `k` 갯바위 · `q` 항만 바닥 · `b` 방파제 상판 · `t` 테트라포드 ·
   *  `a` 차도 · `P` 주차장 · `y` 골목 · `v` 보도 · `z` 가게 앞 띠 · `d` 흙 마당 · `g` 풀 */
  ground: string[];
  lanes: TownLane[]; decals: TownDecal[]; buildings: TownBuilding[]; props: TownProp[]; actors: TownActor[];
  /** 게임용 — 옛 형식 지형 글자(걷기 · 충돌) · 가게(POI 번호) → 문 앞 칸 · 촘촘히 적은 소품([id 번호, x × 100, y × 100] …) */
  terrain?: string[];
  poiDoor?: Record<string, [number, number]>;
  propIds?: string[];
  propList?: number[];
  /** 게임용 — 곧게 편 고가 · 대교 상판(칸 좌표 · 격자 줄 위). 반폭 · 높이 · 경사 길이는 손 패치 것을 그대로 쓴다 */
  /** 곧게 편 상판. `stairs` = 옆 계단(343 — 호길이 · 쪽) */
  overpasses?: { id: string; pts: [number, number][]; stairs?: { s: number; side: 1 | -1 }[] }[];
  /** 게임용 — 고가 · 대교를 건너는 찻길(편 길 마디 → 이음 → 상판 → 이음 → 마디 · 칸 좌표) */
  deckRoads?: { tier: number; pts: [number, number][] }[];
  /** 손으로 칠한 고도 층(줄마다 숫자 — 0 평지) · 계단 */
  levels?: string[];
  stairs?: { x: number; y: number; dir: string }[];
}
/** 소품 · 차 · 사람 그림을 대 주는 쪽(게임 텍스처) — 화면 px 그림(아트 한 칸 = 2px)을 준다 */
export type Sprite = CanvasImageSource & { width: number; height: number };
export interface TownSprites {
  prop(id: string): Sprite | null;
  car(look: number, dir: string): Sprite | null;
  /** 사람 — 그림과 그 안의 프레임 자리 */
  person(who: number, dir: string): { img: Sprite; sx: number; sy: number; sw: number; sh: number; foot: number } | null;
}

/** 타일 한 칸의 아트 칸 수 */
export const TOWN_CELL = 64;
const T = TOWN_CELL;
/**
 * PIXEL_GRID(2026-12-04) — 아트 한 칸 = 화면 1px(옛 32칸 = 2px). 무늬의 크기(풀 얼룩 · 바윗덩이 · 줄눈 간격 · 물결)는
 * 옛 크기 그대로 두고(`S`배), 선 · 결(풀잎 · 줄눈 · 테두리 · 물거품)만 1px로 찍는다 — 사용자 결정 「같은 무늬 · 더 촘촘한 결」.
 */
const S = T / 32;

// ── 잡음 ────────────────────────────────────────────────────────────────────────────────────────────────
function h2(x: number, y: number, s: number): number {
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(s, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** 부드러운 얼룩(쌍선형 값 잡음) */
//   385 — 같은 씨앗(s)으로 부르는 곳은 한 곳이고 픽셀을 줄줄이 훑으므로, 바로 앞 격자 칸의 네 모서리 값을 씨앗마다 기억해 둔다
//   (그림은 바이트까지 같다 · 바닥 그리기 시간의 큰 몫이 이 해시였다)
const VN_GX = new Float64Array(128).fill(NaN), VN_S = new Float64Array(128), VN_GY = new Float64Array(128), VN_CELL = new Float64Array(128), VN_V = new Float64Array(128 * 4);
function vn(x: number, y: number, cell: number, s: number): number {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
  const fx = x / cell - gx, fy = y / cell - gy;
  const k = s & 127, k4 = k * 4;
  if (VN_GX[k] !== gx || VN_GY[k] !== gy || VN_CELL[k] !== cell || VN_S[k] !== s) {
    VN_S[k] = s; VN_GX[k] = gx; VN_GY[k] = gy; VN_CELL[k] = cell;
    VN_V[k4] = h2(gx, gy, s); VN_V[k4 + 1] = h2(gx + 1, gy, s); VN_V[k4 + 2] = h2(gx, gy + 1, s); VN_V[k4 + 3] = h2(gx + 1, gy + 1, s);
  }
  const a = VN_V[k4], b = VN_V[k4 + 1], c = VN_V[k4 + 2], d = VN_V[k4 + 3];
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ── 땅 무늬 — (전역 아트 좌표) → 색. 종류마다 서너 색만 쓴다 ─────────────────────────────────────────────────
type Tex = (x: number, y: number) => number;
const TEX: Record<string, Tex> = {
  g: (x, y) => {
    // 큰 얼룩(옛 크기) + 작은 얼룩(반 크기) — 멀리서도 결이 읽히게(사용자 「풀밭에 얼룩을 조금 더」)
    const m = vn(x, y, 22 * S, 1) * 0.75 + vn(x, y, 9 * S, 41) * 0.25;
    let c = m < 0.36 ? 0x63a64e : m > 0.64 ? 0x7cbe60 : 0x6fb257;
    const h = h2(x, y, 2);
    if (h < 0.04) c = 0x589a47; else if (h > 0.972) c = 0x90cd6f;
    // 풀포기 — 1px 풀잎 세 가닥(가운데가 길다 · 끝이 밝다). 칸 16 안에 하나 꼴(옛 8칸 = 같은 크기)
    const bx = x >> 4, by = y >> 4;
    if (h2(bx, by, 3) < 0.46) {
      const lx = (x & 15) - 3 - ((h2(bx, by, 4) * 8) | 0), ly = (y & 15) - 3 - ((h2(bx, by, 5) * 7) | 0);
      const blade = (lx === 0 && ly >= 1 && ly <= 3) || (lx === -2 && ly >= 2 && ly <= 3) || (lx === 2 && ly >= 2 && ly <= 3)
        || (lx === -1 && ly === 1) || (lx === 1 && ly === 1);
      if (blade) c = ly <= 1 ? 0x5f9f4b : 0x4c8c40;
      else if (lx === 0 && ly === 0) c = 0x86c46a;
    }
    return c;
  },
  d: (x, y) => {
    const h = h2(x, y, 6);
    if (h < 0.08) return 0xb08b57;
    if (h > 0.94) return 0xd8b780;
    return vn(x, y, 18 * S, 7) < 0.4 ? 0xbd9862 : 0xc6a26c;
  },
  s: (x, y) => {
    const h = h2(x, y, 8);
    if (h < 0.03) return 0xcfbf8a;
    if (h > 0.975) return 0xf6ebc2;
    return (y + ((Math.sin(x * 0.21 / S + ((y >> 5) & 3)) * 2.2 * S) | 0)) % (7 * S) === 0 ? 0xdecd97 : 0xe9d9a5;   // 모래 물결 1px 줄
  },
  k: (x, y) => {                                                   // 갯바위 — 24칸 보로노이 바윗덩이(옛 12칸 × 2 · 금은 1px)
    const G = 12 * S;
    const cx = Math.floor(x / G), cy = Math.floor(y / G);
    let d1 = 1e9, d2 = 1e9, sx = 0, sy = 0, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const px = (cx + i) * G + 2 * S + h2(cx + i, cy + j, 9) * 8 * S, py = (cy + j) * G + 2 * S + h2(cx + i, cy + j, 10) * 8 * S;
      const dd = Math.max(Math.abs(px - x), Math.abs(py - y) * 1.25);
      if (dd < d1) { d2 = d1; d1 = dd; sx = px; sy = py; id = h2(cx + i, cy + j, 11); } else if (dd < d2) d2 = dd;
    }
    if (d2 - d1 < 1.2) return 0x514d49;
    const lit = (x - sx) + (y - sy);
    const base = id < 0.3 ? 0x8a8378 : id > 0.75 ? 0x9a9488 : 0x928c80;
    const c = lit < -3 * S ? mix(base, 0xd8d2c2, 0.42) : lit > 4 * S ? mix(base, 0x3a3440, 0.3) : base;
    const hh = h2(x, y, 19);
    return hh < 0.05 ? mix(c, 0x3a3440, 0.18) : hh > 0.97 ? mix(c, 0xffffff, 0.2) : c;   // 1px 결
  },
  q: (x, y) => {
    if ((x & 63) === 0 || (y & 63) === 0) return 0xa19f95;
    const h = h2(x, y, 12);
    if (h < 0.04) return 0xa9a79d;
    if (h > 0.97) return 0xc6c4ba;
    return vn(x, y, 36 * S, 13) > 0.78 ? 0xb2b0a6 : 0xb8b6ac;
  },
  b: (x, y) => {
    if ((x & 63) === 0 || (y & 63) === 31) return 0x8e9299;
    const h = h2(x, y, 14);
    return h < 0.05 ? 0x9a9ea5 : h > 0.96 ? 0xb8bcc2 : 0xa8acb2;
  },
  t: (x, y) => {                                                   // 테트라포드 칸의 바닥 — 블록 사이 틈(어두운 물 · 그늘). 블록은 PIXEL_GRID 5부터 3D로 구워 위에 찍는다(SeamlessChunks `stampTetrapods`)
    const h = h2(x, y, 18);
    return h < 0.12 ? 0x2f3740 : h > 0.97 ? 0x4a5560 : 0x394149;
  },
  a: (x, y) => { const h = h2(x, y, 19); return h < 0.06 ? 0x626675 : h > 0.95 ? 0x494d58 : 0x555965; },
  P: (x, y) => { const h = h2(x, y, 20); return h < 0.06 ? 0x686c7a : h > 0.95 ? 0x51555f : 0x5c606c; },
  y: (x, y) => {
    const B = 6 * S, row = Math.floor(y / B), xo = row & 1 ? 3 * S : 0;
    if ((x + xo) % B === 0 || y % B === 0) return 0xa89c83;
    const id = h2(Math.floor((x + xo) / B), row, 21);
    return id < 0.22 ? 0xb9ad93 : id > 0.82 ? 0xd0c5ac : 0xc4b89e;
  },
  v: (x, y) => {
    const row = y >> 4, xo = row & 1 ? 8 : 0;
    if (((x + xo) & 15) === 0 || (y & 15) === 0) return 0xb9af99;
    const id = h2((x + xo) >> 4, row, 22);
    return id < 0.2 ? 0xc9c0ab : id > 0.86 ? 0xdcd5c3 : 0xd3cbb8;
  },
  z: (x, y) => {
    const row = y >> 3, xo = row & 1 ? 8 : 0;
    if (((x + xo) & 15) === 0 || (y & 7) === 0) return 0xa86f54;
    const id = h2((x + xo) >> 4, row, 23);
    return id < 0.22 ? 0xbb7d5c : id > 0.84 ? 0xd49876 : 0xc88a68;
  },
  '-': (x, y) => {
    const bx = x >> 5, by = y >> 4, t = h2(bx, by, 24);
    if (t < 0.4) { const ox = (h2(bx, by, 25) * 16) | 0, oy = (h2(bx, by, 26) * 12) | 0, len = 6 + ((h2(bx, by, 27) * 10) | 0); if ((y & 15) === oy && (x & 31) >= ox && (x & 31) < ox + len) return t < 0.26 ? 0x7dc0e6 : 0x4390c6; }
    return 0x4f9dd2;
  },
  '~': (x, y) => {
    const bx = x >> 5, by = y >> 4, t = h2(bx, by, 28);
    if (t < 0.42) { const ox = (h2(bx, by, 29) * 16) | 0, oy = (h2(bx, by, 30) * 12) | 0, len = 8 + ((h2(bx, by, 31) * 12) | 0); if ((y & 15) === oy && (x & 31) >= ox && (x & 31) < ox + len) return t < 0.2 ? 0x4c8ccb : 0x2860a0; }
    return 0x2f6eb1;
  },
};
/**
 * 385 — 옛 칸 지도(홈타운 마당)도 같은 땅 무늬로 칠한다(사용자 「홈타운 마당 맵이 옛날 px를 쓰고 있는 것 같은데」 · 결정 「지금 칸 위에 새 그림으로」).
 * `kind` = 위 땅 글자(`g` 풀 · `d` 흙 · `s` 모래 · `-` 얕은 물 · `~` 깊은 물 …), (x, y) = 전역 아트 좌표(1px).
 */
export function townGroundColor(kind: string, x: number, y: number): number { return (TEX[kind] ?? TEX.g)(x, y); }
/** 385 — 같은 부드러운 얼룩 잡음(0~1) — 옛 칸 지도의 가장자리를 들쭉날쭉하게 흔든다 */
export function townNoise(x: number, y: number, cell: number, seed: number): number { return vn(x, y, cell, seed); }
/** 높이 순서 — 높은 종류가 낮은 종류 위로 넘어간다 */
const PRIO: Record<string, number> = { '~': 0, '-': 1, s: 2, t: 3, k: 4, b: 5, q: 6, a: 7, P: 8, y: 9, v: 10, z: 11, d: 12, g: 13 };
/** 들쭉날쭉 넘어가는 종류와 넘어가는 폭(아트 칸) [최소, 더해지는 폭] */
const ORGANIC: Record<string, [number, number]> = { g: [2 * S, 3 * S], d: [1 * S, 3 * S], s: [2 * S, 4 * S], k: [2 * S, 5 * S], '-': [3 * S, 6 * S] };
const KEYS = Object.keys(PRIO);
const CODE: Record<string, number> = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const isWaterCode = (c: number): boolean => c === CODE['~'] || c === CODE['-'];
/** 종류 번호 → 무늬 함수(칸마다 이름으로 찾지 않게) */
const TEXA: Tex[] = KEYS.map((k) => TEX[k]);
/** 종류 번호 → 높이 순서 */
const PRIOA: number[] = KEYS.map((k) => PRIO[k]);

const rgba = (c: number): number => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;

/**
 * 설계 격자를 아트 해상도 캔버스로 그린다(타일 한 칸 = 64px = 화면 그대로 — PIXEL_GRID).
 * `view` = 그릴 범위(칸). 없으면 전체.
 */
export function renderTown(d: TownDesign, sp: TownSprites | null, view?: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const vx = view?.x ?? 0, vy = view?.y ?? 0, vw = view?.w ?? d.cols, vh = view?.h ?? d.rows;
  const W = vw * T, H = vh * T;
  const gAt = (tx: number, ty: number): string => {
    const cx = Math.max(0, Math.min(d.cols - 1, tx)), cy = Math.max(0, Math.min(d.rows - 1, ty));
    return d.ground[cy][cx] ?? '~';
  };
  const GX = d.c0 * T, GY = d.r0 * T;                 // 전역 아트 좌표(무늬가 창 · 청크를 넘어 이어진다)
  // ── 1. 칸마다의 종류 → 아트 칸마다의 종류(넘어가는 가장자리 · 둥근 모서리)
  const cls = new Uint8Array(W * H);
  const plain = new Uint8Array(vw * vh);            // 둘레 여덟 칸이 모두 같은 종류인 칸 — 가장자리 손질이 없다(무늬만 찍는다 · 굽는 시간의 대부분을 던다)
  const wob = (k: string, u: number, e: number): number => { const o = ORGANIC[k]; return o[0] + Math.floor(vn(u, e * 37.7, 5 * S, 40) * (o[1] + 0.999)); };
  for (let ty = 0; ty < vh; ty++) for (let tx = 0; tx < vw; tx++) {
    const ax = vx + tx, ay = vy + ty;
    const A = gAt(ax, ay), pa = PRIO[A] ?? 0;
    const nb = [gAt(ax, ay - 1), gAt(ax + 1, ay), gAt(ax, ay + 1), gAt(ax - 1, ay)];
    const dg = [gAt(ax - 1, ay - 1), gAt(ax + 1, ay - 1), gAt(ax + 1, ay + 1), gAt(ax - 1, ay + 1)];
    const same = nb.every((k) => k === A) && dg.every((k) => k === A);
    if (same) plain[ty * vw + tx] = 1;
    // 넘어올 이웃(더 높은 들쭉날쭉 종류)이 없고 제 모서리를 둥글릴 일도 없는 칸(차도 · 보도 · 가게 앞 띠끼리 맞닿은 칸)은 통째로 제 종류다
    const organicA = !!ORGANIC[A];
    const nbP = [PRIO[nb[0]] ?? 0, PRIO[nb[1]] ?? 0, PRIO[nb[2]] ?? 0, PRIO[nb[3]] ?? 0];
    const dgP = [PRIO[dg[0]] ?? 0, PRIO[dg[1]] ?? 0, PRIO[dg[2]] ?? 0, PRIO[dg[3]] ?? 0];
    let over = false;
    for (let i = 0; i < 4 && !over; i++) over = (nb[i] !== A && !!ORGANIC[nb[i]] && nbP[i] > pa) || (dg[i] !== A && !!ORGANIC[dg[i]] && dgP[i] > pa);
    const whole = same || (!over && !organicA);
    for (let ly = 0; ly < T; ly++) {
      const row = (ty * T + ly) * W + tx * T;
      if (whole) { cls.fill(CODE[A], row, row + T); continue; }
      const wy = GY + (ay * T + ly);
      for (let lx = 0; lx < T; lx++) {
        const wx = GX + (ax * T + lx);
        let k = A, pk = pa;
        // 이웃이 넘어온다 — 위 · 오른쪽 · 아래 · 왼쪽
        for (let i = 0; i < 4; i++) {
          const B = nb[i];
          if (B === A || !ORGANIC[B] || nbP[i] <= pk) continue;
          const dist = i === 0 ? ly : i === 1 ? T - 1 - lx : i === 2 ? T - 1 - ly : lx;
          const edge = i === 0 ? wy - ly : i === 1 ? wx - lx + T : i === 2 ? wy - ly + T : wx - lx;
          if (dist < wob(B, i & 1 ? wy : wx, edge)) { k = B; pk = nbP[i]; }
        }
        // 대각 이웃 — 모서리로 조금 들어온다(양옆이 그 종류가 아닐 때)
        for (let i = 0; i < 4; i++) {
          const B = dg[i];
          if (B === A || !ORGANIC[B] || dgP[i] <= pk) continue;
          const dxp = i === 0 || i === 3 ? lx : T - 1 - lx, dyp = i < 2 ? ly : T - 1 - ly;
          const edge = i === 0 ? wy - ly : i === 1 ? wx - lx + T : i === 2 ? wy - ly + T : wx - lx;
          const r = wob(B, wx + wy, edge) - 1;
          if (dxp * dxp + dyp * dyp < r * r) { k = B; pk = dgP[i]; }
        }
        // 제 모서리는 둥글린다 — 맞닿은 두 이웃이 모두 낮은 종류이면 모서리를 내준다
        if (k === A && organicA) {
          for (let q = 0; q < 4; q++) {
            const v = q < 2 ? 0 : 2, hz = q === 0 || q === 3 ? 3 : 1;
            if (nbP[v] >= pa || nbP[hz] >= pa) continue;
            const dxp = q === 0 || q === 3 ? lx : T - 1 - lx, dyp = q < 2 ? ly : T - 1 - ly;
            const cr = 3 * S;
            if (dxp < cr && dyp < cr && (cr - dxp) * (cr - dxp) + (cr - dyp) * (cr - dyp) > 12 * S * S) k = nbP[v] >= nbP[hz] ? nb[v] : nb[hz];
          }
        }
        cls[row + lx] = CODE[k];
      }
    }
  }
  // ── 2. 색 — 무늬 + 가장자리(풀 턱 · 연석 · 안벽 옆면 · 물띠 · 물거품)
  // 385 — 일꾼(`townWorker`)에서도 그린다: 문서가 없으면 OffscreenCanvas(땅만 그리는 길 — 아래 `if (!sp) return`)
  const cv = (typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : new OffscreenCanvas(W, H)) as HTMLCanvasElement;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const img = ctx.createImageData(W, H);
  const px = new Uint32Array(img.data.buffer);
  const at = (x: number, y: number): number => cls[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
  const cG = CODE.g, cD = CODE.d, cS = CODE.s, cK = CODE.k, cA = CODE.a, cT = CODE.t, cDeep = CODE['~'], cSh = CODE['-'], cP = CODE.P;
  const hard = (c: number): boolean => c === CODE.q || c === CODE.b || c === cA || c === cP || c === CODE.y || c === CODE.v || c === CODE.z;
  const wallOf = (land: number): number => (hard(land) ? 9 : land === cG || land === cD ? 6 : land === cK ? 4 : 0) * S;
  // 357(3) — 옆면(안벽 · 흙 벽)이 칠해진 물 픽셀. 옆면은 물 칸 위에 그려지므로 그 옆 물은 「뭍 옆」으로 보지 않아 물거품이 끊겼다(사용자 지적 — 옆면 끝 모서리).
  // 위쪽 땅 찾기와 같은 규칙을 열마다 한 번 훑어 미리 표시한다(아래 물 가장자리 판정이 옆면을 벽으로 본다).
  const face = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) {
    let ly = -1, lc = -1;
    for (let y = 0; y < H; y++) {
      const c = cls[y * W + x];
      if (!isWaterCode(c)) { ly = y; lc = c; continue; }
      if (ly >= 0 && y - ly <= wallOf(lc)) face[y * W + x] = 1;
    }
  }
  const solid = (x: number, y: number): boolean => {
    if (x < 0 || x >= W) x = Math.max(0, Math.min(W - 1, x));
    if (y < 0 || y >= H) y = Math.max(0, Math.min(H - 1, y));
    return !isWaterCode(cls[y * W + x]) || face[y * W + x] === 1;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = cls[y * W + x];
    const wx = GX + vx * T + x, wy = GY + vy * T + y;
    let col = TEXA[c](wx, wy);
    if (plain[((y / T) | 0) * vw + ((x / T) | 0)]) { px[y * W + x] = rgba(col); continue; }
    if (isWaterCode(c)) {
      // 위쪽 땅 찾기 — 3/4 시점의 옆면
      let k = 0, land = -1;
      for (k = 1; k <= 11 * S; k++) { const u = at(x, y - k); if (!isWaterCode(u)) { land = u; break; } }
      if (land >= 0) {
        const wallH = wallOf(land);
        const kk = k - wallH;
        if (wallH && k <= wallH) {
          // 안벽 옆면 — 돌 줄눈 1px(가로 12칸마다 · 세로 32칸마다) · 맨 위 밝은 1px · 아래 그늘 2px
          if (hard(land)) col = k > wallH - 2 ? 0x4c584b : k === 1 ? 0x9a988e : k === 2 ? 0x77756c : (wx & 31) === 0 || k % 12 === 0 ? 0x7c7a71 : 0x8f8d84;
          else if (land === cK) col = k > wallH - 2 ? 0x3d3a38 : h2(wx, wy, 55) < 0.12 ? 0x57524d : 0x66615b;
          else col = k > wallH - 2 ? 0x5a4630 : h2(wx, wy, 50) < 0.2 ? 0x9a8468 : 0x86683f;
        } else if (kk === 1) col = wallH ? 0x23508a : 0xeaf5fb;
        else if (kk === 2 && wallH) col = 0x2e62a0;
        else if (kk <= 4) col = h2(wx, wy, 51) < 0.55 ? 0xe6f3fa : c === cDeep ? 0x4c8ccb : 0x8fcaea;   // 물거품 1px 결
        else if (kk <= 6 && h2(wx, wy, 52) < 0.18) col = 0xcfe8f6;
        // 옆면 옆의 물(옆면 끝 모서리 — 제 열의 땅이 더 위에 있다) — 뭍 옆과 같은 물띠
        if (kk > 6 && !face[y * W + x]) {
          if (face[y * W + Math.max(0, x - 1)] || face[y * W + Math.min(W - 1, x + 1)]) col = h2(wx, wy >> 1, 53) < 0.4 ? 0xe2f1f9 : 0x2a5d99;
          else if ((face[y * W + Math.max(0, x - 3)] || face[y * W + Math.min(W - 1, x + 3)]) && h2(wx, wy, 54) < 0.25) col = 0xcfe8f6;
        }
      } else {
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y + 1)) col = h2(wx, wy >> 1, 53) < 0.4 ? 0xe2f1f9 : 0x2a5d99;
        else if (c === cDeep && (at(x - 1, y) === cSh || at(x + 1, y) === cSh || at(x, y - 1) === cSh || at(x, y + 1) === cSh)) { if ((wx + wy) & 1) col = 0x4f9dd2; }
        else if (solid(x - 3, y) || solid(x + 3, y) || solid(x, y + 3)) { if (h2(wx, wy, 54) < 0.25) col = 0xcfe8f6; }
      }
    } else if (c === cG || c === cD || c === cS || c === cK) {
      const below = at(x, y + 1);
      const pc = PRIOA[c];
      if (below !== c && PRIOA[below] < pc && !isWaterCode(below)) col = c === cG ? 0x458339 : c === cD ? 0x9a7748 : c === cS ? 0xc9b985 : 0x4a4643;
      else {
        const o0 = at(x - 1, y), o1 = at(x + 1, y), o2 = at(x, y - 1);
        if ((o0 !== c && PRIOA[o0] < pc) || (o1 !== c && PRIOA[o1] < pc) || (o2 !== c && PRIOA[o2] < pc)) col = c === cG ? 0x56963f : c === cD ? 0xae8a55 : c === cS ? 0xd8c892 : 0x5d5853;
      }
      if (c === cS && (isWaterCode(at(x, y + 2)) || isWaterCode(at(x, y + 4)))) col = 0xcdbf8d;   // 젖은 모래
    } else if (c === cT) {
      // PIXEL_GRID 5 — 블록 사이 틈(블록은 위에 3D로 찍힌다): 물이 가까울수록 물빛 · 거품 · 상판 바로 밑은 마른 그늘
      // PIXEL_GRID 5(5)(사용자 답 「바닷물이 블록 틈으로」) — 틈의 물은 맞닿은 바다의 그 물빛에서 시작해 안쪽으로 갈수록 어두워진다.
      //   단계 사이는 점 섞기(해시)로 흐린다 — 칸 경계에 띠가 서지 않게. 거품은 바다와 맞닿은 3px만 성기게
      let dw = 99, wc = cDeep;
      for (let k = 1; k <= 56 && dw === 99; k += 2) {
        const q = [at(x, y + k), at(x - k, y), at(x + k, y), at(x, y - k)].find(isWaterCode);
        if (q !== undefined) { dw = k; wc = q; }
      }
      const STEPS = wc === cSh ? [0x4f9dd2, 0x3f86bd, 0x2f6eb1, 0x295d96, 0x24496f, 0x22384f] : [0x2f6eb1, 0x2a62a2, 0x275590, 0x24496f, 0x22405e, 0x22384f];
      if (dw <= 56) {
        const f = Math.min(STEPS.length - 1, (dw / 56) * (STEPS.length - 1) + (h2(wx, wy, 58) - 0.5) * 1.6);
        col = STEPS[Math.max(0, Math.round(f))]!;
        if (dw <= 3 && h2(wx, wy, 56) < 0.3) col = 0xd6ecf5;
        else if (dw <= 12 && h2(wx >> 1, wy, 57) < 0.06) col = 0x8fcaea;
      } else { let hd = false; for (let k = 1; k <= 16 && !hd; k += 3) hd = hard(at(x, y - k)); col = hd ? 0x2a3038 : 0x22384f; }
    } else {
      // 단단한 바닥 — 풀 턱의 그림자 · 차도 연석
      const up = at(x, y - 1);
      if ((up === cG || up === cD) && up !== c) col = mix(col, 0x2a2a3a, 0.24);
      if (c === cA) {
        const n0 = at(x - 1, y), n1 = at(x + 1, y), n2 = at(x, y - 1), n3 = at(x, y + 1);
        const curb = (q: number): boolean => q !== cA && q !== cP && !isWaterCode(q);
        if (curb(n0) || curb(n1) || curb(n2) || curb(n3)) col = 0x3f434d;
      } else if (c !== cP) {
        const n0 = at(x - 1, y), n1 = at(x + 1, y), n2 = at(x, y - 1), n3 = at(x, y + 1);
        if (n0 === cA || n0 === cP || n1 === cA || n1 === cP || n2 === cA || n2 === cP || n3 === cA || n3 === cP) col = c === CODE.q || c === CODE.b ? 0xd0cec4 : 0xece6d6;
        else if (c === CODE.z && (n0 === CODE.v || n1 === CODE.v || n2 === CODE.v || n3 === CODE.v)) col = 0x9c654b;
      }
    }
    px[y * W + x] = rgba(col);
  }
  // ── 3. 길 표시 — 가운데 줄 · 건널목 · 주차 칸
  const paint = (x: number, y: number, col: number, only = cA): void => { if (x >= 0 && y >= 0 && x < W && y < H && cls[y * W + x] === only) px[y * W + x] = rgba(col); };
  const isA = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && cls[y * W + x] === cA;
  // 가운데 줄은 격자 줄(칸 경계) 위다 — 큰길 = 노란 겹줄 + 차로 점선(±1칸) · 가운데 줄이 있는 동네 길 = 노란 점선
  for (const s of d.lanes) {
    if (s.tier > 2 || (s.tier === 2 && !s.line)) continue;
    const horiz = s.ay === s.by;
    const a0 = (Math.min(horiz ? s.ax : s.ay, horiz ? s.bx : s.by) - (horiz ? vx : vy)) * T;
    const a1 = (Math.max(horiz ? s.ax : s.ay, horiz ? s.bx : s.by) - (horiz ? vx : vy)) * T;
    const c0 = ((horiz ? s.ay : s.ax) - (horiz ? vy : vx)) * T;
    const half = (s.tier === 1 ? 2 : 1) * T + 6 * S;
    // 385 — 그리는 조각 밖의 줄은 건너뛴다(지역 전체 차선을 조각마다 훑던 것 — 버벅임의 큰 몫)
    if (a1 <= 0 || a0 >= (horiz ? W : H) || c0 + T < 0 || c0 - T >= (horiz ? H : W)) continue;
    const put = (a: number, off: number, col: number): void => {
      const x = horiz ? a : c0 + off, y = horiz ? c0 + off : a;
      // 갈림목 안에서는 긋지 않는다(옆으로 차도가 이어지면 갈림목이다)
      if (horiz ? (isA(x, c0 - half) || isA(x, c0 + half)) : (isA(c0 - half, y) || isA(c0 + half, y))) return;
      paint(x, y, col);
    };
    for (let a = Math.max(0, a0); a < Math.min(horiz ? W : H, a1); a++) {
      // 줄 두께는 2px(1px 입자 두 줄) — 차선은 멀리서도 읽혀야 한다
      if (s.tier === 1) {
        put(a, -4, 0xe6c14b); put(a, -3, 0xe6c14b); put(a, 2, 0xe6c14b); put(a, 3, 0xe6c14b);
        if ((a >> 3) % 6 < 3) { put(a, -T, 0xd5d9df); put(a, -T + 1, 0xd5d9df); put(a, T - 2, 0xd5d9df); put(a, T - 1, 0xd5d9df); }
      } else if ((a >> 3) % 6 < 4) { put(a, -2, 0xe6c14b); put(a, -1, 0xe6c14b); put(a, 0, 0xe6c14b); put(a, 1, 0xe6c14b); }
    }
  }
  for (const k of d.decals) {
    // 385 — 조각 밖 건널목 · 주차 칸은 건너뛴다(지역 전체 9천여 개를 조각마다 4,096점씩 훑던 것)
    if (k.x - vx >= vw || k.y - vy >= vh || k.x - vx + (k.w ?? 1) < 0 || k.y - vy + (k.h ?? 2) < 0) continue;
    if (k.kind === 'cross') {
      const ox = (k.x - vx) * T, oy = (k.y - vy) * T;
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
        const u = k.dir === 'v' ? j : i, v = k.dir === 'v' ? i : j;
        if (u % 16 >= 4 && u % 16 < 12 && v >= 5 * S && v < 27 * S) paint(ox + i, oy + j, 0xe8ebef);
      }
    } else if (k.kind === 'parking' && k.w && k.h) {
      const ox = (k.x - vx) * T, oy = (k.y - vy) * T;
      for (let b = 0; b <= k.w; b++) for (let j = 3 * S; j < T * 2 - 4 * S; j++) { const x0 = ox + b * T - (b === k.w ? 2 : 0); paint(x0, oy + j, 0xdfe3e8, cP); paint(x0 + 1, oy + j, 0xdfe3e8, cP); }
      for (let i = 0; i < k.w * T; i++) { paint(ox + i, oy + 2 * S, 0xdfe3e8, cP); paint(ox + i, oy + 2 * S + 1, 0xdfe3e8, cP); }
    }
  }
  ctx.putImageData(img, 0, 0);
  if (!sp) return cv;                           // 땅만(게임 청크 — 층 · 건물 · 소품은 엔진이 따로 얹는다)

  // ── 4. 서 있는 것 — 발밑 줄(y) 순서로: 건물 · 소품 · 차 · 사람
  const R = (x: number, y: number, w: number, h: number, col: number): void => { ctx.fillStyle = `#${col.toString(16).padStart(6, '0')}`; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  const shade = (x: number, y: number, w: number, h: number, a = 0.24): void => { ctx.fillStyle = `rgba(22,22,40,${a})`; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  // 고도 층 — 남쪽이 낮으면 아랫칸 윗부분에 벼랑 옆면(층마다 9칸), 다른 쪽은 가장자리 테
  if (d.levels) {
    const lv = (tx: number, ty: number): number => (tx < 0 || ty < 0 || tx >= d.cols || ty >= d.rows ? 0 : Number(d.levels![ty][tx]) || 0);
    for (let ty = vy - 1; ty < vy + vh; ty++) for (let tx = vx; tx < vx + vw; tx++) {
      const L = lv(tx, ty); if (!L) continue;
      const X = (tx - vx) * T, Y = (ty - vy) * T;
      const rock = gAt(tx, ty) === 'k';
      const rim = rock ? 0x55504b : 0x3f7a35;
      if (lv(tx, ty - 1) < L) R(X, Y, T, 2, rim);
      if (lv(tx - 1, ty) < L) R(X, Y, 2, T, rim);
      if (lv(tx + 1, ty) < L) R(X + T - 2, Y, 2, T, rim);
      const Ls = lv(tx, ty + 1);
      if (Ls < L) {
        const fh = (L - Ls) * 9 * S;
        R(X, Y + T - 2, T, 2, rock ? 0x6f6a63 : 0x4f9140);                       // 턱
        R(X, Y + T, T, fh, 0x8b8479);
        for (let i = 0; i < T; i += 1) { const hh = h2(tx * T + i, ty, 70); if (hh < 0.2) R(X + i, Y + T + 1, 1, fh - 2, 0x756f65); else if (hh > 0.9) R(X + i, Y + T + 1, 1, Math.max(1, fh - 4), 0x9f988c); }
        for (let j = 9 * S; j < fh; j += 9 * S) R(X, Y + T + j, T, 1, 0x6a645b);
        R(X, Y + T, T, 1, 0x5a554e); R(X, Y + T + fh - 1, T, 1, 0x4a4641);
        shade(X, Y + T + fh, T, 2, 0.2);
      }
    }
    for (const st of d.stairs ?? []) {
      const X = (st.x - vx) * T, Y = (st.y - vy) * T;
      R(X + 5 * S, Y - 2 * S, 22 * S, T + 4 * S, 0x6a645b);
      for (let j = 0; j < T + 2 * S; j += 4 * S) { R(X + 6 * S, Y - S + j, 20 * S, 3 * S, 0xcfc8ba); R(X + 6 * S, Y + j, 20 * S, 1, 0xe2dccf); R(X + 6 * S, Y + 3 * S + j - 1, 20 * S, 1, 0x9d968a); }
      R(X + 5 * S, Y - 2 * S, 1, T + 4 * S, 0x4a4641); R(X + 27 * S - 1, Y - 2 * S, 1, T + 4 * S, 0x4a4641);
    }
  }
  type Item = { y: number; draw: () => void };
  const items: Item[] = [];
  const R2: RectFn = (x, y, w, h, col) => R(x * S, y * S, w * S, h * S, col);
  const shade2: ShadeFn = (x, y, w, h, a) => shade(x * S, y * S, w * S, h * S, a);
  for (const b of d.buildings) items.push({ y: (b.y + b.d - vy) * T, draw: () => drawBuilding(R2, shade2, b, (b.x - vx) * BT, (b.y - vy) * BT) });
  for (const p of d.props) {
    if (p.id === 'car') {
      const im = sp.car(p.look ?? 0, p.dir ?? 'up'); if (!im) continue;
      const w = im.width * S / 2, h = im.height * S / 2;
      items.push({ y: (p.y - vy) * T, draw: () => ctx.drawImage(im, Math.round((p.x - vx) * T - w / 2), Math.round((p.y - vy) * T - h), w, h) });
      continue;
    }
    const im = sp.prop(p.id); if (!im) continue;
    const w = im.width * S / 2, h = im.height * S / 2;
    const X = Math.round((p.x - vx) * T - w / 2), Y = Math.round((p.y - vy) * T - h);
    items.push({
      y: (p.y - vy) * T - (p.water ? 200 : 0),      // 물 위의 것(배 · 물속 바위)은 먼저 그린다
      draw: () => {
        if (!p.water && w >= 6 * S) { const sw = Math.max(4 * S, Math.round(w * 0.62)); shade(X + (w - sw) / 2 + S, Y + h - 2 * S, sw, 2 * S, 0.2); shade(X + (w - sw) / 2 + 3 * S, Y + h, sw - 4 * S, S, 0.2); }
        ctx.drawImage(im, X, Y, w, h);
      },
    });
  }
  for (const a of d.actors) {
    if (a.kind === 'car') {
      const im = sp.car(a.look ?? 0, a.dir); if (!im) continue;
      const w = im.width * S / 2, h = im.height * S / 2;
      items.push({ y: (a.y - vy) * T, draw: () => ctx.drawImage(im, Math.round((a.x - vx) * T - w / 2), Math.round((a.y - vy) * T - h), w, h) });
    } else {
      const f = sp.person(a.who ?? 0, a.dir); if (!f) continue;
      const w = f.sw * S / 2, h = f.sh * S / 2;
      const X = Math.round((a.x - vx) * T - w / 2), Y = Math.round((a.y - vy) * T - f.foot * S / 2);
      items.push({ y: (a.y - vy) * T, draw: () => { shade(X + w / 2 - 5 * S, Y + f.foot * S / 2 - S, 10 * S, 2 * S, 0.22); ctx.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, X, Y, w, h); } });
    }
  }
  items.sort((p, q) => p.y - q.y);
  for (const it of items) it.draw();
  return cv;
}

// ── 건물 ────────────────────────────────────────────────────────────────────────────────────────────────
type RectFn = (x: number, y: number, w: number, h: number, col: number) => void;
type ShadeFn = (x: number, y: number, w: number, h: number, a?: number) => void;

/** 1층 높이 · 위층 높이(아트 칸) — 문 22 + 간판 띠 */
const FLOOR1 = 34, FLOORN = 22;
const wallH32 = (b: TownBuilding): number => (b.kind === 'stalls' ? 18 : FLOOR1 + (b.floors - 1) * FLOORN);
/** 벽 높이(아트 칸 — `TOWN_CELL` 기준) */
export const townWallHeight = (b: TownBuilding): number => wallH32(b) * S;

const SIGN: Record<string, number[]> = {
  restaurant: [0xc8402a, 0x2a6aa8, 0xd9772a, 0x2f8a6a, 0xb83a5a], cafe: [0x6a4a2a, 0x3f6a55], shop: [0x2f8a57, 0x3a6ad0, 0xd9602a],
  pharmacy: [0x2a8a7a], bank: [0x2a3f7a], lodging: [0x7a4ab0, 0xb04a6a, 0x3f6ab0], fuel: [0xd9602a], public: [0x2f5fb0], terminal: [0x2f5fb0],
  market: [0x1f7fb0], villa: [0x8a8f98], hall: [0x6a7078], house: [0x8a6a4a],
};
const WALLS = [0xf0e6cf, 0xe9e4da, 0xe8d2b4, 0xdfe6ea, 0xf2ead8, 0xd9bfa0];
const GABLE = [0xd9793f, 0x4f7fc0, 0x4f9a7a, 0x5d6472, 0xb5563a, 0x3f6f9f];
const FLAT = [0x5f9a6b, 0x8f959c, 0x6f8fa8, 0x659f72];
/** 간판 그림(흰 도트) — 글자를 흉내 내지 않는다 */
const GLYPH: Record<string, string[]> = {
  restaurant: ['..##...#', '.####.##', '######.#', '.####.##', '..##...#'],
  cafe: ['.####..', '.####.#', '.####.#', '.####..', '..##...', '######.'],
  shop: ['.#..#.', '######', '#....#', '#....#', '######'],
  pharmacy: ['..#..', '..#..', '#####', '..#..', '..#..'],
  bank: ['.###.', '#.#.#', '#.###', '#.#.#', '.###.'],
  lodging: ['#......', '#.##...', '#######', '#.....#'],
  fuel: ['###..', '#.#.#', '###.#', '###.#', '###..'],
  public: ['..#..', '.###.', '#####', '.#.#.', '.#.#.'],
  terminal: ['..#..', '.###.', '..#..', '#.#.#', '.###.'],
  market: ['..##...#', '.####.##', '######.#', '.####.##', '..##...#'],
};

/** 건물 그림의 칸 크기 — PIXEL_GRID 다음 단계(건물 1px)까지 옛 32칸 그림을 `S`배로 세운다 */
const BT = 32;

function drawBuilding(R: RectFn, shade: ShadeFn, b: TownBuilding, X: number, Y0: number): void {
  const T = BT;
  const Wd = b.w * T, Dp = b.d * T, Yb = Y0 + Dp;
  const Hh = wallH32(b);   // 옛 32칸 단위(그리는 쪽이 S배로 늘린다) — townWallHeight(1px 단위)를 쓰면 벽이 두 배가 된다
  const wallTop = Yb - Hh, roofTop = Y0 - Hh;
  const pick = <V,>(list: V[], s: number): V => list[Math.floor(h2(b.seed, s, 60) * list.length) % list.length];
  // 땅 그림자 — 동쪽 · 남쪽으로 조금
  shade(X + Wd, wallTop + 8, 5, Hh - 8 + 2, 0.22);
  shade(X + 3, Yb, Wd, 2, 0.22);

  if (b.kind === 'stalls') {
    // 좌판 줄 — 기둥 · 그늘 속 수조 · 줄무늬 천막
    R(X, wallTop, Wd, Hh, 0x353a45);
    for (let i = 0; i < Wd; i += 16) { R(X + i + 3, wallTop + 6, 10, 9, 0x4a94c0); R(X + i + 3, wallTop + 6, 10, 2, 0x8fd0ea); R(X + i + 2, wallTop + 15, 12, 2, 0x8a8f98); }
    for (let i = 0; i <= Wd; i += T) R(Math.min(X + Wd - 2, X + i), wallTop, 2, Hh, 0x9aa0a8);
    const a = pick([0x3f7ac0, 0xc8503a, 0x2f8a6a], 1);
    for (let i = -2; i < Wd + 2; i += 8) R(X + i, roofTop, 8, Dp, (Math.floor((i + 2) / 8) & 1) ? 0xf2f0ea : a);
    R(X - 2, roofTop, Wd + 4, 1, mix(a, 0x1a1420, 0.5)); R(X - 2, roofTop + Dp - 3, Wd + 4, 3, mix(a, 0x1a1420, 0.3));
    for (let i = -2; i < Wd + 2; i += 4) R(X + i, roofTop + Dp, 2, 1, mix(a, 0x1a1420, 0.3));
    R(X - 2, roofTop, 1, Dp, mix(a, 0x1a1420, 0.5)); R(X + Wd + 1, roofTop, 1, Dp, mix(a, 0x1a1420, 0.5));
    return;
  }

  // ── 벽
  const wall = b.kind === 'terminal' ? 0xdfe6ea : b.kind === 'public' ? 0xeef0f2 : b.kind === 'hall' ? 0xb9bec6 : b.kind === 'market' ? 0xe6e9ec : pick(WALLS, 2);
  const wDark = mix(wall, 0x3a2a4a, 0.3), wLine = mix(wall, 0x3a2a4a, 0.14);
  R(X, wallTop, Wd, Hh, wall);
  R(X, wallTop, 1, Hh, wDark); R(X + Wd - 1, wallTop, 1, Hh, wDark);
  R(X, Yb - 2, Wd, 2, mix(wall, 0x2a2430, 0.45));
  const glass = 0x8fc3df, glassHi = 0xd4ecf7, frame = 0x3a3a48;
  const win = (x: number, y: number, w: number, h: number): void => {
    R(x - 1, y - 1, w + 2, h + 2, frame); R(x, y, w, h, glass); R(x, y, w, 2, 0x6fa9cc);
    R(x + 1, y + 2, 2, Math.max(1, h - 4), glassHi); R(x - 1, y + h + 1, w + 2, 1, 0xf6f2e6);
  };
  // 위층 — 층마다 창 줄
  for (let f = 1; f < b.floors; f++) {
    const fy = wallTop + (f - 1) * FLOORN;
    R(X + 1, fy + FLOORN - 1, Wd - 2, 1, wLine);
    const n = Math.max(1, Math.floor((Wd - 6) / 15)), step = (Wd - 6) / n;
    for (let i = 0; i < n; i++) {
      const wx = Math.round(X + 3 + i * step + (step - 8) / 2);
      if (b.kind === 'terminal') { R(wx - 3, fy + 4, Math.round(step) - 1, 13, 0x6fa9cc); R(wx - 3, fy + 4, Math.round(step) - 1, 2, 0xa9d6ec); R(wx - 3, fy + 4, 1, 13, frame); }
      else { win(wx, fy + 6, 8, 9); if (b.kind === 'lodging' || b.kind === 'villa') R(wx - 2, fy + 17, 12, 2, mix(wall, 0x3a2a4a, 0.38)); }
    }
  }
  // 1층 — 가게 칸마다 간판 · 차양 · 문 · 창
  const g0 = Yb - FLOOR1;
  for (const u of b.units) {
    const ux = X + u.dx * T, uw = u.w * T;
    if (u.dx > 0) R(ux, g0, 1, FLOOR1, wDark);
    const sc = pick(SIGN[u.kind] ?? SIGN.house, 10 + u.dx);
    const doorX = X + (u.dx + u.door) * T + 8;
    if (b.kind === 'hall') { R(doorX - 12, Yb - 26, 40, 26, 0x6a7078); for (let j = 0; j < 26; j += 3) R(doorX - 12, Yb - 26 + j, 40, 1, 0x555a62); continue; }
    if (b.kind === 'market') {
      // 트인 앞 — 어두운 안 + 수조 줄 + 현수막
      R(ux + 2, g0 + 11, uw - 4, FLOOR1 - 11, 0x343944);
      if (u.kind === 'restaurant' || u.kind === 'market') {
        for (let i = 4; i < uw - 14; i += 14) { R(ux + i, Yb - 12, 11, 9, 0x4a94c0); R(ux + i, Yb - 12, 11, 2, 0x8fd0ea); R(ux + i - 1, Yb - 3, 13, 2, 0x8a8f98); }
      } else if (u.kind === 'cafe') {
        // 343차 — 시장 안 찻집 · 간식 가게: 나무 판매대 + 컵 · 접시
        R(ux + 4, Yb - 11, uw - 8, 9, 0x8a5a34); R(ux + 4, Yb - 11, uw - 8, 2, 0xb07a48); R(ux + 4, Yb - 2, uw - 8, 2, 0x5a3a22);
        for (let i = 8; i < uw - 10; i += 9) { R(ux + i, Yb - 15, 4, 4, 0xf4efe2); R(ux + i, Yb - 15, 4, 1, 0xd9b24a); }
      } else {
        // 343차 — 시장 안 잡화 · 약 · 은행 창구: 진열 선반 두 단(색 상자)
        const box = [0xd9553f, 0xe6c14b, 0x5fb0e0, 0x6fc07a, 0xf2a0b8];
        for (let j = 0; j < 2; j++) { R(ux + 4, Yb - 8 - j * 9, uw - 8, 2, 0x8a8f98);
          for (let i = 5, n = j; i < uw - 9; i += 6, n++) R(ux + i, Yb - 13 - j * 9, 5, 5, box[n % box.length]); }
      }
    }
    if (u.kind !== 'house') {
      R(ux + 2, g0 + 1, uw - 4, 9, mix(sc, 0x1a1420, 0.55)); R(ux + 3, g0 + 2, uw - 6, 7, sc); R(ux + 3, g0 + 2, uw - 6, 1, mix(sc, 0xffffff, 0.3));
      const gl = GLYPH[u.kind];
      if (gl) { const gx = Math.round(ux + uw / 2 - gl[0].length / 2), gy = g0 + 3 + ((6 - gl.length) >> 1); gl.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') R(gx + i, gy + j, 1, 1, 0xfdfaf0); })); }
      R(ux + 6, g0 + 5, 3, 1, mix(sc, 0xffffff, 0.45)); R(ux + uw - 9, g0 + 5, 3, 1, mix(sc, 0xffffff, 0.45));
    }
    if (u.kind === 'restaurant' || u.kind === 'cafe') {
      for (let i = 3; i < uw - 3; i += 4) R(ux + i, g0 + 10, Math.min(4, uw - 3 - i), 3, (Math.floor(i / 4) & 1) ? 0xf4efe2 : sc);
      R(ux + 3, g0 + 13, uw - 6, 1, mix(wall, 0x2a2430, 0.4));
    }
    if (b.kind === 'market') continue;
    // 문(16 × 21)
    const wood = u.kind === 'house' || u.kind === 'restaurant';
    R(doorX - 1, Yb - 22, 18, 22, frame);
    R(doorX, Yb - 21, 16, 21, wood ? 0x8a5a34 : 0x7fb6d4);
    if (wood) { R(doorX, Yb - 21, 16, 2, 0xa9713f); R(doorX + 7, Yb - 21, 1, 21, 0x6a4326); R(doorX + 12, Yb - 11, 2, 2, 0xe6c14b); }
    else { R(doorX + 7, Yb - 21, 2, 21, frame); R(doorX + 1, Yb - 19, 2, 12, glassHi); R(doorX + 10, Yb - 19, 2, 12, glassHi); R(doorX, Yb - 21, 16, 2, 0x5f9cc0); }
    // 창 — 문 양옆(자리가 되면)
    const L = doorX - 2 - (ux + 3), Rr = ux + uw - 3 - (doorX + 18);
    if (L >= 12) { const ww = Math.min(22, L - 3); win(doorX - 3 - ww, Yb - 18, ww, 11); }
    if (Rr >= 12) { const ww = Math.min(22, Rr - 3); win(doorX + 20, Yb - 18, ww, 11); }
  }

  // ── 지붕
  const flat = b.floors >= 2 || b.kind === 'terminal' || b.kind === 'public' || b.kind === 'villa' || (b.kind !== 'house' && b.kind !== 'market' && b.kind !== 'hall' && h2(b.seed, 3, 61) < 0.4);
  if (flat) {
    const inner = b.kind === 'terminal' ? 0x7f95aa : pick(FLAT, 4);
    R(X - 1, roofTop - 1, Wd + 2, Dp + 2, 0x4a4c58);
    R(X, roofTop, Wd, Dp, 0xd2d5d9);
    R(X + 3, roofTop + 3, Wd - 6, Dp - 6, inner);
    R(X + 3, roofTop + 3, Wd - 6, 2, mix(inner, 0x1a1420, 0.3)); R(X + 3, roofTop + 3, 2, Dp - 6, mix(inner, 0x1a1420, 0.3));
    R(X, roofTop + Dp - 1, Wd, 1, 0xa9adb3);
    R(X + 1, wallTop, Wd - 2, 2, mix(wall, 0x2a2430, 0.28));                       // 난간 밑 그늘
    // 옥상 물건 — 노란 물탱크 · 실외기 · 옥탑(3층부터) · 터미널 채광창
    const tx = X + 6 + Math.floor(h2(b.seed, 5, 62) * Math.max(1, Wd - 26)), ty = roofTop + 6 + Math.floor(h2(b.seed, 6, 62) * Math.max(1, Dp - 24));
    if (b.kind === 'terminal') { for (let i = 40; i < Wd - 80; i += 120) { R(X + i - 1, roofTop + 23, 62, Dp - 46, 0x3a4f66); R(X + i, roofTop + 24, 60, Dp - 48, 0x5f86a6); R(X + i, roofTop + 24, 60, 3, 0xa9d6ec); for (let j = 40; j < Dp - 30; j += 16) R(X + i, roofTop + j, 60, 1, 0x3a4f66); R(X + i + 29, roofTop + 24, 2, Dp - 48, 0x3a4f66); } }
    else {
      R(tx - 1, ty - 1, 11, 12, 0x3a3a48); R(tx, ty, 9, 10, 0xe6b93a); R(tx, ty, 9, 2, 0xf6d868); R(tx + 6, ty + 2, 3, 8, 0xc09326); R(tx, ty + 10, 9, 1, 0x1a1420);
      if (Wd > 70) { const axp = X + Wd - 16, ayp = roofTop + 7; R(axp - 1, ayp - 1, 10, 7, 0x3a3a48); R(axp, ayp, 8, 5, 0xe9eaec); R(axp + 1, ayp + 1, 4, 3, 0x7f8792); }
      if (b.floors >= 3) { const hx = X + Wd - 30, hy = roofTop + Dp - 26; R(hx - 1, hy - 1, 18, 17, 0x3a3a48); R(hx, hy, 16, 6, 0xc3c7cc); R(hx, hy + 6, 16, 9, wall); R(hx + 5, hy + 8, 6, 7, 0x6a5038); }
    }
    return;
  }
  // 맞배 — 북쪽 면(그늘) · 능선 · 남쪽 면(볕). 시장 · 창고는 골함석 줄
  const base = b.kind === 'market' ? 0x3f7fc0 : b.kind === 'hall' ? 0x8f959c : pick(GABLE, 7);
  const lit = mix(base, 0xfff2c8, 0.16), dark = mix(base, 0x3a2a4a, 0.3), line = mix(base, 0x2a2238, 0.42);
  const rx = X - 3, rw = Wd + 6, ry = roofTop - 1, rh = Dp + 4;
  const ridge = ry + Math.round(Dp * 0.42);
  R(rx - 1, ry - 1, rw + 2, rh + 2, 0x3a3440);
  R(rx, ry, rw, ridge - ry, dark);
  R(rx, ridge, rw, ry + rh - ridge, lit);
  const tin = b.kind === 'market' || b.kind === 'hall';
  if (tin) { for (let i = 3; i < rw; i += 5) { R(rx + i, ry, 1, ridge - ry, mix(dark, 0x1a1420, 0.25)); R(rx + i, ridge, 1, ry + rh - ridge, base); } }
  else {
    for (let j = 4; j < rh; j += 5) R(rx, ry + j, rw, 1, ry + j < ridge ? mix(dark, 0x1a1420, 0.25) : base);
    for (let j = 0; j < rh; j += 5) for (let i = (Math.floor(j / 5) & 1) ? 4 : 0; i < rw; i += 8) R(rx + i, ry + j + 1, 1, 3, ry + j < ridge ? mix(dark, 0x1a1420, 0.18) : mix(lit, 0x3a2a4a, 0.14));
  }
  R(rx, ridge - 1, rw, 2, mix(base, 0xffffff, 0.34)); R(rx, ridge + 1, rw, 1, line);
  R(rx, ry, 2, rh, line); R(rx + rw - 2, ry, 2, rh, line); R(rx, ry + rh - 2, rw, 2, line);
  R(X, ry + rh, Wd, 2, mix(wall, 0x2a2430, 0.3));                                  // 처마 그늘
  if (b.kind === 'house' && h2(b.seed, 8, 63) < 0.6) { const cx = X + Wd - 14, cy = ry + 4; R(cx - 1, cy - 1, 8, 9, 0x3a3440); R(cx, cy, 6, 7, 0xb9a48c); R(cx, cy, 6, 2, 0x8a7458); }
}

/** 건물 그림의 여유(아트 칸) — 처마 · 그림자가 발자국 밖으로 나오는 만큼 */
const B_PAD = { l: 6, t: 4, r: 8, b: 4 };

/** 가게 칸 종류 → 그림 키 글자(`tools/prerender/bake_game_buildings.py` `KIND`와 같다) */
const UNIT_CODE: Record<string, string> = {
  house: 'h', restaurant: 'r', cafe: 'c', shop: 's', pharmacy: 'p', bank: 'b', lodging: 'l', hall: 'a', villa: 'v', public: 'u', market: 'm', fuel: 'f', terminal: 't',
};

/** PIXEL_GRID 6 — 이 건물의 3D 그림 키(1층 가게 칸 배치까지 든 통째 그림 · 표에 없으면 null — 옛 그림) */
export function townShellKey(b: TownBuilding): string | null {
  if (!b.st) return null;
  const [st, v] = b.st.split(':');
  const sig = b.units.map((u) => `${u.dx}-${u.w}-${u.door}${UNIT_CODE[u.kind] ?? 'h'}`).join('');
  const k = `${st}_${b.w}x${b.d}_${b.floors}_${v}_${sig}`;
  return PRERENDER_BUILDINGS[k] ? k : null;
}

/**
 * 건물 그림 틀의 여유(화면 px · 발자국 사각형 바깥으로) — 옛 그림은 `B_PAD`, 3D 껍데기는 지붕 · 처마 · 기둥이 나온 만큼 더 넓다.
 * `t`는 발자국 위쪽(북쪽 줄)에서 위로 잰 거리(벽 높이 포함). 게임의 가림 판정 · 그림 자리(`SeamlessChunks.planUnits`)가 같은 값을 쓴다.
 */
export function townBuildingPad(b: TownBuilding): { l: number; t: number; r: number; b: number } {
  const old = { l: B_PAD.l * S, t: (wallH32(b) + B_PAD.t) * S, r: B_PAD.r * S, b: B_PAD.b * S };
  const k = townShellKey(b); if (!k) return old;
  const a = PRERENDER_BUILDINGS[k]!, W = b.w * T, D = b.d * T;
  return { l: Math.max(old.l, a.ax), t: Math.max(old.t, a.ay - D), r: Math.max(old.r, a.w - a.ax - W), b: Math.max(old.b, a.h - a.ay) };
}

/** 그림 가져오기(게임 = 실린 텍스처의 원본 그림) — 없으면 null */
export type TownImageFn = (key: string) => CanvasImageSource | null;
/** 실을 그림 목록 [텍스처 키, 파일] — 3D로 구운 건물(`bld_`) */
export function townBuildingFiles(): [string, string][] {
  return Object.keys(PRERENDER_BUILDINGS).map((k): [string, string] => [`bld_${k}`, `prerender/buildings/${k}.png`]);
}

/**
 * PIXEL_GRID 6 — 3D로 통째 구운 건물(벽 · 지붕 · 1층 문 · 창 · 간판 · 차양까지)을 그린다. (L, Tp) = 캔버스 안 발자국 왼쪽 위(px).
 * 그림이 안 실렸으면 false(옛 그림). 땅 그림자는 옛 그림과 같은 자리다.
 */
function drawShellBuilding(ctx: CanvasRenderingContext2D, b: TownBuilding, key: string, L: number, Tp: number, img: TownImageFn): boolean {
  const a = PRERENDER_BUILDINGS[key]!, shell = img(`bld_${key}`);
  if (!shell) return false;
  const W = b.w * T, D = b.d * T, Yb = Tp + D, Hh = wallH32(b) * S;
  ctx.fillStyle = 'rgba(22,22,40,0.22)';
  ctx.fillRect(L + W, Yb - Hh + 16, 10, Hh - 12);                     // 땅 그림자 — 동쪽 · 남쪽
  ctx.fillRect(L + 6, Yb, W, 4);
  ctx.drawImage(shell, L - a.ax, Yb - a.ay);
  return true;
}

/**
 * 건물 한 동을 제 캔버스에 그린다(아트 해상도). 게임은 이 그림을 2배로 세운다.
 * `ox, oy` = 발자국 왼쪽 위(칸 좌표 × 32)에서 캔버스 왼쪽 위까지의 거리(아트 칸 · 음수).
 */
export function renderTownBuilding(b: TownBuilding, img?: TownImageFn): { canvas: HTMLCanvasElement; ox: number; oy: number } {
  const Hh = wallH32(b);
  const key = img ? townShellKey(b) : null;
  if (key && img) {
    const p = townBuildingPad(b), cv = document.createElement('canvas');
    cv.width = b.w * T + p.l + p.r; cv.height = b.d * T + p.t + p.b;
    const ctx = cv.getContext('2d')!; ctx.imageSmoothingEnabled = false;
    if (drawShellBuilding(ctx, b, key, p.l, p.t, img)) return { canvas: cv, ox: -p.l, oy: -p.t };
    // 그림이 안 실렸으면 같은 틀 안에 옛 그림(틀이 가림 판정과 맞아야 한다)
    const R: RectFn = (x, y, w, h, col) => { ctx.fillStyle = `#${col.toString(16).padStart(6, '0')}`; ctx.fillRect(Math.round(x) * S, Math.round(y) * S, w * S, h * S); };
    const shade: ShadeFn = (x, y, w, h, a = 0.24) => { ctx.fillStyle = `rgba(22,22,40,${a})`; ctx.fillRect(Math.round(x) * S, Math.round(y) * S, w * S, h * S); };
    drawBuilding(R, shade, b, p.l / S, p.t / S);
    return { canvas: cv, ox: -p.l, oy: -p.t };
  }
  const cv = document.createElement('canvas');
  cv.width = (b.w * BT + B_PAD.l + B_PAD.r) * S;
  cv.height = (b.d * BT + Hh + B_PAD.t + B_PAD.b) * S;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const R: RectFn = (x, y, w, h, col) => { ctx.fillStyle = `#${col.toString(16).padStart(6, '0')}`; ctx.fillRect(Math.round(x) * S, Math.round(y) * S, w * S, h * S); };
  const shade: ShadeFn = (x, y, w, h, a = 0.24) => { ctx.fillStyle = `rgba(22,22,40,${a})`; ctx.fillRect(Math.round(x) * S, Math.round(y) * S, w * S, h * S); };
  drawBuilding(R, shade, b, B_PAD.l, Hh + B_PAD.t);
  return { canvas: cv, ox: -B_PAD.l * S, oy: -(Hh + B_PAD.t) * S };
}

