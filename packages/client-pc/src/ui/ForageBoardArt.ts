/**
 * @file ForageBoardArt.ts
 * @description 229차 — 채집 놀이 판 그림(바닥 4종 · 가이드 그림 5종).
 *
 * 224차 판은 단색 사각형 + 자갈 원뿐이라 「단순 도형」이라는 지적을 받았다(사용자 229차).
 * 여기서는 **절차 픽셀 그래픽**(2px 셀 노이즈 · 균열 · 이끼 · 따개비 · 빛무늬 · 지층)으로 바닥을 한 번 구워 두고,
 * 손 · 장갑 · 집게 · 갈퀴 · 갈고리는 손그림 24x24 도트(`PixelIconArt` fg_*)를 쓴다.
 * 가이드 말풍선에 들어가는 그림(`makeForageDemo`)도 여기서 만든다 — 글자만으로 설명하지 않는다(R11 · 229차 지시).
 *
 * 379 — 바닥은 판 크기(880×360) 그대로 **1px**로 굽는다(캔버스 ImageData에 직접 칠한다 — 값 노이즈 겹 · 금 · 고인 물 · 이끼 ·
 * 따개비 무리 · 물결무늬 · 지층 · 굴 자국). 옛 2px 셀 + 2배(흰 네모 따개비가 판 위 잡티로 읽혔다)를 걷어냈다.
 */

import { cv, drawHatch } from './ColorAssist.js';
import Phaser from 'phaser';
import { mulberry32, type ForageGameKind } from '@tra/core';
import { ensurePixelIcon } from './PixelIcon.js';

export type ForageBedKind = 'rock' | 'water' | 'cut' | 'crevice' | 'shore' | 'meadow';   // 299차 — meadow = 산자락 풀밭(산나물)

/** 바닥 텍스처 크기 = 판 크기(379 — 1px로 굽는다 · 판에 1배로 깐다) */
export const BED_W = 880;
export const BED_H = 360;

/** 놀이 갈래 · 물속 여부 → 바닥 종류. 293차 — 떼기는 옆에서 본 물가 바위(하늘 · 바다 · 바위) — 붙어 사는 녀석은 땅속이 아니라 바위 위다(사용자) */
export function bedKindFor(kind: ForageGameKind, underwater: boolean, meadow = false): ForageBedKind {
  if (meadow && kind !== 'dig') return 'meadow';   // 299차 — 산나물 뜯기 · 꺾기는 풀밭 위(캐기는 흙 단면 그대로)
  if (kind === 'dig') return 'cut';
  if (kind === 'pull') return 'crevice';
  if (kind === 'pry') return 'shore';
  return underwater ? 'water' : 'rock';
}

// ─────────────────────────────────────────────
// 379 — 1px 픽셀 버퍼 화가(캔버스 ImageData에 직접 칠한다 — 그래픽 명령 수십만 개 대신)
// ─────────────────────────────────────────────

/** 1px 픽셀 버퍼 */
export class Pix {
  readonly d: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) { this.d = new Uint8ClampedArray(w * h * 4); }
  /** 색을 얹는다(알파 섞기) */
  put(x: number, y: number, c: number, a = 1): void {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = (y * this.w + x) * 4, d = this.d;
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    if (a >= 1 || d[i + 3] === 0) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; return; }
    d[i] = d[i]! + (r - d[i]!) * a; d[i + 1] = d[i + 1]! + (g - d[i + 1]!) * a; d[i + 2] = d[i + 2]! + (b - d[i + 2]!) * a;
  }
  /** 밝기를 곱한다(그늘 · 빛) */
  shade(x: number, y: number, k: number): void {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, d = this.d;
    d[i] = d[i]! * k; d[i + 1] = d[i + 1]! * k; d[i + 2] = d[i + 2]! * k;
  }
  rect(x: number, y: number, w: number, h: number, c: number, a = 1): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.put(xx, yy, c, a);
  }
  disc(cx: number, cy: number, r: number, c: number, a = 1): void {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.put(x, y, c, a);
    }
  }
}

/** 두 색 섞기 */
export function mix(c1: number, c2: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const r = ((c1 >> 16) & 255) + ((((c2 >> 16) & 255) - ((c1 >> 16) & 255)) * k);
  const g = ((c1 >> 8) & 255) + ((((c2 >> 8) & 255) - ((c1 >> 8) & 255)) * k);
  const b = (c1 & 255) + (((c2 & 255) - (c1 & 255)) * k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}
/** 밝기 배율 */
export function bright(c: number, k: number): number {
  const f = (v: number): number => Math.max(0, Math.min(255, Math.round(v * k)));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}

/** 값 노이즈(격자 해시 · 부드러운 보간) — 0~1 */
export function makeNoise(seed: number): (x: number, y: number) => number {
  const h = (x: number, y: number): number => {
    let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const sm = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}
/** 여러 겹 노이즈(fbm) — 0~1 */
export function fbm(n: (x: number, y: number) => number, x: number, y: number, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, tot = 0;
  for (let i = 0; i < oct; i++) { s += n(x * f, y * f) * amp; tot += amp; amp *= 0.5; f *= 2.03; }
  return s / tot;
}

/** 따개비 한 무리 — 작은 원뿔(밝은 테 · 가운데 어두운 구멍 · 오른쪽 아래 그림자). 흰 네모가 아니라 바위에 박힌 알갱이로 읽히게 */
function barnacleCluster(p: Pix, rng: () => number, cx: number, cy: number, n: number, spread: number, dim = 1): void {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * spread;
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r * 0.7);
    const R = 1.6 + rng() * 1.8;
    p.disc(x + 1, y + 1, R, 0x1e1b18, 0.45);                                  // 그림자
    p.disc(x, y, R, bright(0xb8b0a0, dim * (0.82 + rng() * 0.12)));          // 몸
    p.put(x - 1, y - 1, bright(0xd8d2c4, dim));                               // 윗빛
    p.put(x, y, 0x2e2a26); if (R > 2.6) p.put(x + 1, y, 0x3a3530);           // 구멍
  }
}

/** 꺾인 균열 — 어두운 금 + 위쪽 1px 빛(바위 결이 두께로 읽힌다) */
function crackLine(p: Pix, rng: () => number, x0: number, y0: number, len: number, dark: number, lite: number): void {
  let x = x0, y = y0, ang = rng() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    p.put(x, y, dark); if (rng() < 0.4) p.put(x + 1, y, dark, 0.6);
    p.put(x, y - 1, lite, 0.35);
    ang += (rng() - 0.5) * 0.7;
    x += Math.cos(ang); y += Math.sin(ang) * 0.6;
    if (rng() < 0.03 && len - i > 20) crackLine(p, rng, x, y, Math.floor((len - i) * 0.5), dark, lite);   // 가지
  }
}

/** 해초 가닥 — 아래로 늘어진다 */
function weed(p: Pix, rng: () => number, x0: number, y0: number, len: number, c1: number, c2: number, sway = 1): void {
  let x = x0;
  for (let k = 0; k < len; k++) {
    const y = y0 + k;
    x += Math.sin(k * 0.21 + x0) * 0.35 * sway + (rng() - 0.5) * 0.3;
    p.put(x, y, k % 5 === 0 ? c2 : c1); p.put(x + 1, y, c2, 0.5);
  }
}

type Painter = (p: Pix, rng: () => number) => void;
const W0 = BED_W, H0 = BED_H;

const PAINTERS: Record<ForageBedKind, Painter> = {
  // 갯바위(위에서) — 큰 바위 결 · 금 · 고인 물 · 이끼 · 따개비 무리 · 잔돌
  rock: (p, rng) => {
    const n1 = makeNoise(11), n2 = makeNoise(29), n3 = makeNoise(47), n4 = makeNoise(83);
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const v = fbm(n1, x / 70, y / 70);
      let c = mix(0x403b35, 0x76705f, v * 1.2 - 0.1);
      const fine = n2(x / 3, y / 3);
      c = bright(c, 0.9 + fine * 0.2);
      const moss = fbm(n3, x / 55, y / 55, 3);
      if (moss > 0.62) c = mix(c, mix(0x45612f, 0x6c8a46, n4(x / 4, y / 4)), Math.min(1, (moss - 0.62) * 7));
      p.put(x, y, c);
    }
    // 고인 물(조수 웅덩이) — 짙은 물 · 밝은 가장자리 · 하늘 반사 점
    //   379 — 작은 웅덩이 몇 개(큰 호수처럼 보이지 않게 — 무늬를 잘게 · 문턱을 높게) · 가운데로 갈수록 깊다
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const w = fbm(n4, x / 34 + 7, y / 26 + 3, 3);
      if (w > 0.75) {
        p.put(x, y, mix(0x2f5b68, 0x163240, Math.min(1, (w - 0.75) * 9)), 0.88);
        if (n2(x / 2.5, y / 2.5) > 0.86) p.put(x, y, 0xa8c8d4, 0.5);   // 하늘 반사
      } else if (w > 0.735) p.put(x, y, 0x9aa69c, 0.55);                // 젖은 가장자리
    }
    for (let i = 0; i < 9; i++) crackLine(p, rng, rng() * W0, rng() * H0, 60 + rng() * 120, 0x221e1a, 0xa49c8a);
    for (let i = 0; i < 6; i++) barnacleCluster(p, rng, 40 + rng() * (W0 - 80), 30 + rng() * (H0 - 60), 6 + Math.floor(rng() * 10), 10 + rng() * 14, 0.92);
    for (let i = 0; i < 60; i++) { const x = rng() * W0, y = rng() * H0, r = 1 + rng() * 2.4; p.disc(x + 1, y + 1, r, 0x1a1714, 0.4); p.disc(x, y, r, mix(0x6a655c, 0x9a9486, rng())); }
    // 젖은 윤기 — 위쪽에 얕은 빛 얼룩
    for (let i = 0; i < 260; i++) p.put(rng() * W0, rng() * H0 * 0.35, 0xb4b0a4, 0.25);
    // 판 가장자리 그늘
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const e = Math.min(x, y, W0 - 1 - x, H0 - 1 - y);
      if (e < 24) p.shade(x, y, 0.7 + 0.3 * (e / 24));
    }
  },
  // 얕은 물(위에서) — 모래 물결무늬 · 조개 · 잔돌 · 해초 · 물빛(깊이) · 빛무늬
  water: (p, rng) => {
    const n1 = makeNoise(5), n2 = makeNoise(17), n3 = makeNoise(61);
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const warp = fbm(n1, x / 80, y / 80, 3) * 18;
      const rip = Math.sin((y + warp) * 0.34 + Math.sin(x * 0.02) * 2);
      let c = mix(0xb39a6c, 0xd6be8e, 0.5 + rip * 0.32);
      c = bright(c, 0.94 + n2(x / 2, y / 2) * 0.12);
      p.put(x, y, c);
    }
    for (let i = 0; i < 70; i++) {   // 조개 · 잔돌
      const x = rng() * W0, y = rng() * H0;
      if (rng() < 0.5) { p.disc(x + 1, y + 1, 2, 0x5d4c34, 0.5); p.disc(x, y, 2 + rng(), mix(0xe8dcc8, 0xc8b89a, rng())); p.put(x - 1, y - 1, 0xfffaf0); }
      else { p.disc(x, y, 1 + rng() * 1.6, mix(0x6f6a60, 0x8a8478, rng())); }
    }
    for (let i = 0; i < 10; i++) weed(p, rng, rng() * W0, rng() * H0 * 0.6, 20 + rng() * 40, 0x3f6b3a, 0x5a8a4a, 2);
    // 물 — 깊을수록(아래) 짙은 푸름
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const d = 0.38 + (y / H0) * 0.25 + fbm(n3, x / 120, y / 120, 2) * 0.12;
      p.put(x, y, mix(0x3f8fb0, 0x16476a, y / H0), d);
    }
    // 바닥 빛무늬(구운 것 — 움직이는 빛무늬는 판이 그린다)
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const v = Math.abs(Math.sin(fbm(n1, x / 26, y / 26, 2) * 14));
      if (v > 0.93) p.put(x, y, 0xc8f0fa, (v - 0.93) * 6);
    }
  },
  // 파기 단면(옆에서) — 위 물 · 젖은 모래 둔덕 · 지층 · 알갱이 · 굴 자국 · 조개 조각
  cut: (p, rng) => {
    const n1 = makeNoise(3), n2 = makeNoise(37);
    const surf: number[] = [];
    for (let x = 0; x < W0; x++) surf.push(14 + Math.round(Math.sin(x * 0.05) * 4 + Math.sin(x * 0.013) * 5 + n1(x / 9, 0) * 3));
    const layers = [0xa8946c, 0x96825e, 0x857352, 0x766648, 0x67593e, 0x5a4e36];
    for (let x = 0; x < W0; x++) {
      for (let y = 0; y < H0; y++) {
        if (y < surf[x]!) { p.put(x, y, mix(0x1d4a68, 0x0e2638, 1 - y / surf[x]!)); continue; }
        const dy = y - surf[x]!;
        const lf = (dy + Math.sin(x * 0.04 + dy * 0.02) * 6 + fbm(n1, x / 40, y / 40, 3) * 14) / (H0 / layers.length);
        const li = Math.max(0, Math.min(layers.length - 1, Math.floor(lf)));
        let c = layers[li]!;
        if (lf - Math.floor(lf) < 0.05) c = bright(c, 0.78);                 // 층 경계
        c = bright(c, 0.9 + n2(x / 1.6, y / 1.6) * 0.2);                     // 알갱이
        if (dy < 3) c = mix(c, 0xcbb894, 0.6);                               // 젖은 표면 빛
        p.put(x, y, c);
      }
      if (rng() < 0.25) p.put(x, surf[x]! - 1, 0xe2d6b6, 0.8);               // 물기 반짝임
    }
    // 굴 자국 — 위에서 내려간 가는 관(갯지렁이 · 조개가 판 길)
    for (let i = 0; i < 9; i++) {
      let x = 40 + rng() * (W0 - 80), y = surf[Math.floor(x)]! + 2;
      const len = 40 + rng() * 120;
      for (let k = 0; k < len; k++) {
        p.put(x, y, 0x3b3122, 0.75); p.put(x + 1, y, 0x4a3e2c, 0.5);
        y += 1; x += Math.sin(k * 0.12 + i) * 0.6;
      }
      p.disc(x, y, 2.2, 0x2e261a, 0.7);
    }
    for (let i = 0; i < 70; i++) {   // 자갈 · 조개 조각
      const x = rng() * W0, y = 30 + rng() * (H0 - 40);
      if (rng() < 0.6) { p.disc(x + 1, y + 1, 1.8, 0x3a3226, 0.5); p.disc(x, y, 1.4 + rng() * 1.6, mix(0x6f6a62, 0x9c968a, rng())); }
      else { const w = 3 + Math.floor(rng() * 4); for (let k = 0; k < w; k++) p.put(x + k, y + Math.abs(k - w / 2) * 0.4, mix(0xf0e8da, 0xcfc2a8, k / w)); }
    }
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {   // 좌우 흙벽 그늘
      const e = Math.min(x, W0 - 1 - x);
      if (e < 40) p.shade(x, y, 0.62 + 0.38 * (e / 40));
    }
  },
  // 바위 틈(위에서) — 어두운 암반 · 가운데 깊은 틈(가장자리 젖은 빛) · 늘어진 해초 · 따개비 · 물방울
  crevice: (p, rng) => {
    const n1 = makeNoise(13), n2 = makeNoise(71);
    const cx = W0 / 2;
    const halfAt = (y: number): number => Math.max(2, 86 * (1 - y / (H0 - 30)) + Math.sin(y * 0.09) * 6);
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const v = fbm(n1, x / 60, y / 60);
      let c = mix(0x2e2a26, 0x5a554e, v * 1.2 - 0.1);
      c = bright(c, 0.9 + n2(x / 3, y / 3) * 0.2);
      const half = halfAt(y) + (n1(y / 7, 3) - 0.5) * 10;
      const dx = Math.abs(x - cx - Math.sin(y * 0.03) * 8);
      if (dx < half) c = mix(0x050c14, 0x13212e, Math.pow(dx / half, 2));   // 틈 — 가운데가 가장 깊다
      else if (dx < half + 3) c = mix(0x9aa6b0, c, (dx - half) / 3);          // 젖은 가장자리 빛
      else if (dx < half + 14) c = bright(c, 0.75 + 0.25 * ((dx - half - 3) / 11));   // 가장자리로 기우는 그늘
      p.put(x, y, c);
    }
    for (let i = 0; i < 7; i++) crackLine(p, rng, rng() * W0, rng() * H0, 50 + rng() * 90, 0x18140f, 0x7a746a);
    for (let i = 0; i < 12; i++) {   // 해초 — 틈 가장자리에서 늘어진다
      const side = i % 2 ? -1 : 1, y0 = 4 + rng() * 60;
      weed(p, rng, cx + side * (halfAt(y0) + 4 + rng() * 10) + Math.sin(y0 * 0.03) * 8, y0, 30 + rng() * 60, 0x3f6b3a, 0x5d9049, 1.5);
    }
    for (let i = 0; i < 5; i++) barnacleCluster(p, rng, rng() < 0.5 ? 60 + rng() * 220 : W0 - 60 - rng() * 220, 30 + rng() * (H0 - 60), 6 + Math.floor(rng() * 8), 12, 0.8);
    for (let i = 0; i < 40; i++) { const x = cx + (rng() - 0.5) * 220, y = rng() * H0; p.put(x, y, 0xcfe4ee, 0.6); p.put(x, y + 1, 0x8fb0c0, 0.4); }   // 물방울 반짝임
    for (let y = H0 - 30; y < H0; y++) for (let x = 0; x < W0; x++) p.shade(x, y, 0.6 + 0.4 * ((H0 - y) / 30));
  },
  // 293차 — 물가 바위(옆에서) — 위 하늘 · 가운데 바다(수평선 · 물결 · 물보라) · 아래 갯바위
  shore: (p, rng) => {
    const n1 = makeNoise(23), n2 = makeNoise(41), n3 = makeNoise(97);
    const SKY = 104, SEA = 72, rockTop = SKY + SEA;
    for (let y = 0; y < SKY; y++) for (let x = 0; x < W0; x++) {
      let c = mix(0x5ea6dc, 0xb6dcf2, y / SKY);
      const cl = fbm(n1, x / 120, y / 26, 4);
      if (cl > 0.58) c = mix(c, 0xf2f8fc, Math.min(1, (cl - 0.58) * 4));
      p.put(x, y, c);
    }
    for (let y = SKY; y < rockTop; y++) for (let x = 0; x < W0; x++) {
      const k = (y - SKY) / SEA;
      let c = mix(0x1b4a74, 0x3f8db4, k);
      const wv = Math.sin(x * (0.05 + k * 0.05) + y * 0.9 + n2(x / 30, y / 6) * 6);
      if (wv > 0.86) c = mix(c, 0xb8e4f4, (wv - 0.86) * 4 * (0.4 + k));
      p.put(x, y, c);
    }
    for (let x = 0; x < W0; x++) p.put(x, SKY, 0x123657);   // 수평선
    const edge: number[] = [];
    for (let x = 0; x < W0; x++) edge.push(rockTop - 8 + Math.round(Math.sin(x * 0.045) * 7 + Math.sin(x * 0.12 + 1.3) * 4 + (n3(x / 6, 1) - 0.5) * 6));
    for (let x = 0; x < W0; x++) {
      for (let y = edge[x]!; y < H0; y++) {
        const k = (y - edge[x]!) / (H0 - edge[x]!);
        const v = fbm(n2, x / 50, y / 40);
        let c = mix(0x6e695f, 0x3a352f, k * 0.8 + (0.5 - v) * 0.6);
        c = bright(c, 0.9 + n3(x / 2.5, y / 2.5) * 0.2);
        if (y - edge[x]! < 4) c = mix(c, 0xb8b2a2, 0.5);                    // 젖은 윗면 빛
        else if (y - edge[x]! < 16) c = bright(c, 0.78);                   // 젖은 띠
        p.put(x, y, c);
      }
      for (let k = 1; k <= 3; k++) if (rng() < 0.6 / k) p.put(x, edge[x]! - k, 0xeef8fc, 0.85 / k);   // 물보라
    }
    for (let i = 0; i < 7; i++) crackLine(p, rng, rng() * W0, rockTop + 20 + rng() * (H0 - rockTop - 30), 50 + rng() * 80, 0x221e1a, 0xa49c8a);
    for (let i = 0; i < 6; i++) barnacleCluster(p, rng, 30 + rng() * (W0 - 60), rockTop + 16 + rng() * (H0 - rockTop - 40), 7 + Math.floor(rng() * 10), 12 + rng() * 10, 0.9);
    for (let i = 0; i < 6; i++) weed(p, rng, rng() * W0, rockTop + 2 + rng() * 10, 10 + rng() * 18, 0x3f6b3a, 0x5d9049);
  },
  // 299차 — 산자락 풀밭(위에서) — 흙 · 풀잎 결 · 마른 잎 · 작은 꽃 · 돌
  meadow: (p, rng) => {
    const n1 = makeNoise(7), n2 = makeNoise(53);
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const v = fbm(n1, x / 70, y / 70);
      let c = mix(0x3e6a2e, 0x6a9a48, v);
      if (fbm(n2, x / 50, y / 50, 3) > 0.66) c = mix(c, 0x6b5a3a, 0.75);    // 흙 드러난 곳
      p.put(x, y, bright(c, 0.9 + n2(x / 2, y / 2) * 0.2));
    }
    for (let i = 0; i < 2600; i++) {   // 풀잎 — 짧은 세로 획
      const x = rng() * W0, y = rng() * H0, len = 3 + rng() * 6, lean = (rng() - 0.5) * 0.6;
      const c = mix(0x5a8a3a, 0x9ccc6a, rng());
      for (let k = 0; k < len; k++) p.put(x + lean * k, y - k, c, 0.9);
    }
    for (let i = 0; i < 70; i++) { const x = rng() * W0, y = rng() * H0; p.disc(x, y, 1.5 + rng() * 1.5, mix(0x9a6c34, 0xc08a44, rng()), 0.9); }   // 마른 잎
    for (let i = 0; i < 26; i++) { const x = rng() * W0, y = rng() * H0, c = [0xf4e46a, 0xf2f2ea, 0xc8a0e6][Math.floor(rng() * 3)]!; p.put(x, y, c); p.put(x + 1, y, c); p.put(x, y + 1, c); p.put(x + 1, y + 1, 0xd8b030); }
    for (let i = 0; i < 24; i++) { const x = rng() * W0, y = rng() * H0, r = 2 + rng() * 3; p.disc(x + 1, y + 1, r, 0x1c2414, 0.4); p.disc(x, y, r, mix(0x8a8578, 0xaaa598, rng())); }
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) { const e = Math.min(x, y, W0 - 1 - x, H0 - 1 - y); if (e < 20) p.shade(x, y, 0.72 + 0.28 * (e / 20)); }
  },
};

/** 바닥 텍스처를 굽는다(한 번) — 키 `fb_bed_<kind>` · 379 — 판 크기 1px(캔버스에 직접 칠한다) */
export function ensureForageBed(scene: Phaser.Scene, kind: ForageBedKind): string {
  const key = `fb_bed2_${kind}`;
  if (scene.textures.exists(key)) return key;
  const p = new Pix(BED_W, BED_H);
  PAINTERS[kind](p, mulberry32(0x5eed ^ kind.length * 977));
  const tex = scene.textures.createCanvas(key, BED_W, BED_H);
  if (!tex) return key;
  const ctx = tex.getContext();
  const img = ctx.createImageData(BED_W, BED_H);
  img.data.set(p.d);
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** 도구 → 손그림 스프라이트 키(`PixelIconArt`) */
export function toolSpriteKey(tool: string, gloves: boolean): string {
  switch (tool) {
    case 'tongs': return 'fg_tongs';
    case 'rake': return 'fg_rake';
    case 'gaff': return 'fg_gaff';
    default: return gloves ? 'fg_glove' : 'fg_hand';
  }
}

/** 손 스프라이트 이미지(24x24 도트를 `scale`배로 구워서) */
export function addToolSprite(scene: Phaser.Scene, key: string, scale = 2): Phaser.GameObjects.Image | null {
  const tex = ensurePixelIcon(scene, key, scale);
  return tex ? scene.add.image(0, 0, tex).setOrigin(0.5) : null;
}

/** 가이드 그림 크기(말풍선 안) */
export const DEMO_W = 272;
export const DEMO_H = 76;

/**
 * 가이드 말풍선 그림 — 갈래마다 「무엇이 보이고 무엇을 하는지」를 그림 한 장으로.
 * 바닥 조각 + 생물 그림 + 손 도구 + 화살표 · 고리 · 막대. 글자는 넣지 않는다.
 */
export function makeForageDemo(
  scene: Phaser.Scene, kind: ForageGameKind, creatureKey: string | null, tool: string, gloves: boolean, underwater: boolean,
): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const bedKey = ensureForageBed(scene, bedKindFor(kind, underwater));
  const bed = scene.add.image(0, 0, bedKey).setOrigin(0, 0).setScale(DEMO_W / BED_W, DEMO_H / BED_H);
  c.add(bed);
  const frame = scene.add.graphics();
  frame.lineStyle(2, 0x0a1628, 1); frame.strokeRect(0, 0, DEMO_W, DEMO_H);
  c.add(frame);
  const g = scene.add.graphics();
  const creature = (x: number, y: number, size: number, angle = 0): void => {
    if (creatureKey && scene.textures.exists(creatureKey)) {
      const img = scene.add.image(x, y, creatureKey).setAngle(angle);
      const f = img.frame; const k = size / Math.max(1, f.width, f.height);
      img.setScale(k >= 1 ? Math.round(k * 2) / 2 : k);
      c.add(img);
    } else {
      g.fillStyle(0xc8b898, 1); g.fillEllipse(x, y, size, size * 0.7);
    }
  };
  const toolAt = (x: number, y: number, angle = 0, scale = 2): void => {
    const s = addToolSprite(scene, toolSpriteKey(tool, gloves), scale);
    if (s) { s.setPosition(x, y).setAngle(angle); c.add(s); }
  };
  const arrow = (x: number, y: number, angle = 0, scale = 1): void => {
    const tex = ensurePixelIcon(scene, 'fg_arrow', 1);
    if (tex) c.add(scene.add.image(x, y, tex).setAngle(angle).setScale(scale));
  };
  switch (kind) {
    case 'snatch': {
      // 녀석은 오른쪽으로 튀려 하고(모래 튐 + 화살표), 손 고리가 그 앞을 덮친다
      creature(128, 44, 34);
      g.lineStyle(2, 0xe8e2c8, 0.8);
      for (let k = 0; k < 3; k++) g.lineBetween(108 - k * 5, 50 - k * 4, 100 - k * 6, 46 - k * 5);
      arrow(170, 44, 0, 1.4);
      g.lineStyle(2, 0xffffff, 0.9); g.strokeCircle(196, 44, 16);
      g.fillStyle(0x000000, 0.3); g.fillCircle(196, 44, 24);
      g.lineStyle(3, 0xffe28a, 0.9); g.strokeCircle(196, 44, 24);
      toolAt(60, 40, 0, 2);
      arrow(96, 24, 0, 1);
      break;
    }
    case 'pick': {
      // 느린 녀석 위로 손이 내려간다(아래 화살표)
      creature(136, 50, 34);
      toolAt(136, 22, 0, 2);
      arrow(176, 36, 90, 1.2);
      g.lineStyle(2, 0xffffff, 0.9); g.strokeCircle(136, 50, 20);
      break;
    }
    case 'pry': {
      // 껍데기 아래 가장자리를 따라 오가는 집게 끝 · 초록 틈에 닿을 때 누른다
      const cx = 136, cy = 22, a = 44, b = 22;
      g.fillStyle(0x000000, 0.35); g.fillEllipse(cx, cy + 6, a * 2 + 6, b * 2 + 6);
      creature(cx, cy, 60);
      const at = (v: number): [number, number] => { const th = Math.PI * (1 - v); return [cx + a * Math.cos(th), cy + 6 + b * Math.sin(th)]; };
      g.lineStyle(4, 0xe8d8b8, 0.6); g.beginPath();
      for (let k = 0; k <= 24; k++) { const [x, y] = at(k / 24); if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokePath();
      g.lineStyle(12, 0x0a0e14, 1); g.beginPath();
      for (let k = 0; k <= 8; k++) { const [x, y] = at(0.55 + 0.18 * (k / 8)); if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokePath();
      g.lineStyle(6, cv(0x4af2a1), 1); g.beginPath();
      for (let k = 0; k <= 8; k++) { const [x, y] = at(0.55 + 0.18 * (k / 8)); if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokePath();
      const [tx, ty] = at(0.64);
      toolAt(tx + 6, Math.min(DEMO_H - 14, ty + 12), -20, 1);
      arrow(70, 62, 180, 1); arrow(206, 62, 0, 1);
      g.lineStyle(2, cv(0x4af2a1), 1); g.strokeCircle(tx, ty, 10);
      break;
    }
    case 'dig': {
      // 단면 — 구멍 아래 녀석 · 위에서 갈퀴 · 오른쪽 소란 막대
      g.fillStyle(0x2a2218, 1); g.fillRect(118, 8, 36, 44);
      // 1자형 지렁이 도트(66x13)는 원래 크기로 세워서 · 다른 묻힌 생물은 40px
      creature(136, 38, creatureKey === 'honmushi_straight_px' ? 66 : 40, -90);
      toolAt(136, 14, 0, 2);
      arrow(166, 20, 90, 1);
      g.fillStyle(0x0a1628, 0.9); g.fillRect(236, 8, 14, 60);
      g.fillStyle(cv(0x4af2a1), 1); g.fillRect(236, 44, 14, 24);
      g.fillStyle(cv(0xff5a4a), 1); g.fillRect(236, 8, 14, 18);
      drawHatch(g, 236, 8, 14, 18, 0x101418, 0.85, 4);
      g.lineStyle(1.5, 0x2a5a8a, 1); g.strokeRect(236, 8, 14, 60);
      g.fillStyle(0xffffff, 1); g.fillRect(232, 42, 22, 3);
      // 흙 튐
      g.fillStyle(0xd8c8a0, 0.9);
      for (let k = 0; k < 6; k++) g.fillCircle(126 + k * 4, 30 - (k % 3) * 6, 2);
      break;
    }
    case 'pull': {
      // 틈에서 반쯤 나온 녀석 · 당기는 손(위 화살표) · 아래 긴장 막대(초록 칸)
      creature(136, 34, 36);
      toolAt(176, 20, 0, 2);
      arrow(206, 30, -90, 1);
      const bx = 40, by = 58, bw = 192, bh = 10;
      g.fillStyle(0x0a1628, 0.9); g.fillRect(bx, by, bw, bh);
      g.fillStyle(cv(0x4af2a1), 0.5); g.fillRect(bx + bw * 0.3, by, bw * 0.55, bh);
      g.fillStyle(cv(0xff5a4a), 0.5); g.fillRect(bx + bw * 0.85, by, bw * 0.15, bh);
      drawHatch(g, bx + bw * 0.85, by, bw * 0.15, bh, 0xffffff, 0.6, 5);
      g.fillStyle(0xffffff, 1); g.fillRect(bx + bw * 0.55 - 2, by - 4, 4, bh + 8);
      g.lineStyle(1.5, 0x2a5a8a, 1); g.strokeRect(bx, by, bw, bh);
      break;
    }
  }
  c.add(g);
  return c;
}
