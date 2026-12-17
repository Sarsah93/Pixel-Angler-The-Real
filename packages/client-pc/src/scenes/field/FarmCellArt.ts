/**
 * @file FarmCellArt.ts
 * @description 401차 — 텃밭 칸 그림을 1px 도트로 굽는다(사용자 「텃밭들과 작물들이 탑다운 필드에 표시될 때, 너무 그래픽 퀄리티가 별로야」).
 *
 * 247차 칸 그림은 한 칸을 20단위로 그려 2배로 키웠다 — 둘레 지도(356(2) 1px 통일 · 구운 나무 · 들꽃)보다 입자가 두 배 굵고,
 * 줄기는 1칸 선 · 잎은 한 색 타원이라 막대 그림처럼 보였다. 여기서는 칸 하나(40px)를 **제 크기 그대로** 픽셀 버퍼에 그리고
 *   ① 모양 원시(잎 · 줄기 · 열매 · 덩이)에 세 단 음영(밝은 쪽 · 바탕 · 그늘)
 *   ② 윗면 밝힘 · 아랫면 그늘(빛은 왼쪽 위)
 *   ③ 이웃 색을 어둡게 한 테두리(셀아웃 — 구운 나무와 같은 짙은 테)
 * 를 거쳐 캔버스 텍스처로 굽는다. 같은 상태는 같은 열쇠 — 한 번 구운 그림을 칸마다 다시 쓴다.
 *
 * 좌표: 흙 버퍼 = 칸 왼쪽 위(0,0) · 40×40. 포기 · 해 둔 일 버퍼 = 밑 가운데가 칸 밑 가운데(원점 0.5, 1).
 * 칸 안 두둑 두 줄(뒤 y≈11 · 앞 y≈27)에 포기를 앉힌다 — 흙 그림과 같은 자를 쓴다(`ROW_BACK` · `ROW_FRONT`).
 */

import Phaser from 'phaser';
import type { Shape } from '../../data/CropShapes.js';

/** 칸 그림 한 변(px) — 247차 칸(2×2 타일 · 40px)과 같다. 칸이 다르면 컨테이너 배율로 맞춘다 */
export const CELL_ART = 40;
/** 포기 · 해 둔 일 버퍼 크기(칸보다 넓고 높다 — 옥수수는 칸 위로 솟는다) */
export const PLANT_W = 60;
export const PLANT_H = 100;
/** 두둑 윗면 y(칸 위에서) — 뒤 · 앞 */
const ROW_BACK = 12, ROW_FRONT = 28;

// ── 색 ─────────────────────────────────────────

type RGB = number;
const r8 = (c: RGB): number => (c >> 16) & 255, g8 = (c: RGB): number => (c >> 8) & 255, b8 = (c: RGB): number => c & 255;
const rgb = (r: number, g: number, b: number): RGB =>
  (Math.max(0, Math.min(255, Math.round(r))) << 16) | (Math.max(0, Math.min(255, Math.round(g))) << 8) | Math.max(0, Math.min(255, Math.round(b)));
export function mix(a: RGB, b: RGB, t: number): RGB { return rgb(r8(a) + (r8(b) - r8(a)) * t, g8(a) + (g8(b) - g8(a)) * t, b8(a) + (b8(b) - b8(a)) * t); }
export const lighten = (c: RGB, t: number): RGB => mix(c, 0xfff6d8, t);
export const darken = (c: RGB, t: number): RGB => mix(c, 0x10140c, t);

// ── 픽셀 버퍼 ──────────────────────────────────

/** RGBA 버퍼 + 칠하기 원시 · 마무리(음영 · 테두리) */
export class PixBuf {
  readonly px: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint8ClampedArray(w * h * 4); }
  alpha(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.px[(y * this.w + x) * 4 + 3];
  }
  get(x: number, y: number): RGB {
    const i = (y * this.w + x) * 4;
    return (this.px[i] << 16) | (this.px[i + 1] << 8) | this.px[i + 2];
  }
  set(x: number, y: number, c: RGB, a = 255): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (a < 255 && this.px[i + 3] > 0) {
      // 반투명 겹침 — 아래 색과 섞는다(망 · 부직포)
      const t = a / 255, below = this.get(x, y), m = mix(below, c, t);
      this.px[i] = r8(m); this.px[i + 1] = g8(m); this.px[i + 2] = b8(m); this.px[i + 3] = Math.max(this.px[i + 3], a);
      return;
    }
    this.px[i] = r8(c); this.px[i + 1] = g8(c); this.px[i + 2] = b8(c); this.px[i + 3] = a;
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 255): void {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) this.set(x + xx, y + yy, c, a);
  }
  /** 채운 타원 — 세 단 음영(왼쪽 위 밝게 · 오른쪽 아래 그늘) */
  ball(cx: number, cy: number, rx: number, ry: number, base: RGB, shade = true): void {
    const x0 = Math.floor(cx - rx - 1), x1 = Math.ceil(cx + rx + 1), y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = (x + 0.5 - cx) / Math.max(0.6, rx), v = (y + 0.5 - cy) / Math.max(0.6, ry);
      const d = u * u + v * v;
      if (d > 1) continue;
      let c = base;
      if (shade) {
        const l = -0.6 * u - 0.8 * v;   // 왼쪽 위에서 오는 빛
        c = l > 0.45 ? lighten(base, 0.28) : l < -0.35 ? darken(base, 0.28) : base;
      }
      this.set(x, y, c);
    }
  }
  /**
   * 잎 하나 — (x0, y0)에서 각도 `ang`(라디안 · 0 = 오른쪽 · −π/2 = 위)로 길이 `len`, 가장 넓은 반폭 `wid`.
   * 위쪽 반은 밝게 · 아래쪽 반은 그늘 · 길면 가운데 잎맥.
   */
  leaf(x0: number, y0: number, ang: number, len: number, wid: number, base: RGB, rib = true): void {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const r = len + wid + 1;
    for (let y = Math.floor(y0 - r); y <= Math.ceil(y0 + r); y++) for (let x = Math.floor(x0 - r); x <= Math.ceil(x0 + r); x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0;
      const u = px * dx + py * dy, v = -px * dy + py * dx;
      if (u < 0 || u > len) continue;
      const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, u / len) * 0.92 + 0.08), 0.85);
      if (Math.abs(v) > w + 0.15) continue;
      // 잎의 위쪽 반(화면 위)은 밝게 · 아래쪽 반은 그늘 — 왼쪽을 향한 잎은 v 부호가 뒤집힌다
      const sv = v * (dx >= 0 ? 1 : -1);
      let c = base;
      if (rib && len >= 6 && Math.abs(v) < 0.5 && u > 1 && u < len - 1) c = darken(base, 0.18);
      else if (sv < -w * 0.35) c = lighten(base, 0.22);
      else if (sv > w * 0.45) c = darken(base, 0.22);
      this.set(x, y, c);
    }
  }
  /** 굵기 있는 선(줄기 · 대) */
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, th = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      for (let t = 0; t < th; t++) this.set(Math.floor(x) + t, Math.floor(y), c);
    }
  }
  /** 다른 버퍼를 위에 얹는다(투명은 건너뜀) */
  over(src: PixBuf, ox = 0, oy = 0): void {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const a = src.alpha(x, y);
      if (a) this.set(x + ox, y + oy, src.get(x, y), a);
    }
  }
  /** 윗면 밝힘 · 아랫면 그늘(빛 = 왼쪽 위) — 불투명 칸만 */
  rim(light = 0.16, dark = 0.2): void {
    const out = new Uint8ClampedArray(this.px);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.alpha(x, y) < 200) continue;
      const i = (y * this.w + x) * 4;
      let c = this.get(x, y);
      if (!this.alpha(x, y - 1) || !this.alpha(x - 1, y)) c = lighten(c, light);
      else if (!this.alpha(x, y + 1) || !this.alpha(x + 1, y)) c = darken(c, dark);
      out[i] = r8(c); out[i + 1] = g8(c); out[i + 2] = b8(c);
    }
    this.px.set(out);
  }
  /** 테두리 — 불투명 칸 둘레의 빈 칸을 이웃 색을 짙게 한 색으로(구운 나무와 같은 짙은 테) */
  outline(strength = 0.62, alpha = 255): void {
    const add: [number, number, RGB][] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.alpha(x, y)) continue;
      const nb: [number, number][] = [[x, y + 1], [x, y - 1], [x - 1, y], [x + 1, y]];
      for (const [nx, ny] of nb) {
        if (this.alpha(nx, ny) >= 200) { add.push([x, y, darken(this.get(nx, ny), strength)]); break; }
      }
    }
    for (const [x, y, c] of add) this.set(x, y, c, alpha);
  }
  /** 402 — 한 칸을 비운다(잎 구멍 · 쪼인 자국 — 밑의 흙이 비친다) */
  clear(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[(y * this.w + x) * 4 + 3] = 0;
  }
  /** 402 — 불투명 칸의 경계 상자(없으면 null) */
  bbox(): { x0: number; y0: number; x1: number; y1: number } | null {
    let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.alpha(x, y) < 200) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  }
  /** 402 — 처짐(목마름) — 밑동(by) 위 칸이 위로 갈수록 더 아래로 처진다(꼭대기 `amt`px) */
  droop(by: number, top: number, amt: number): void {
    const h = Math.max(1, by - top);
    const src = new Uint8ClampedArray(this.px);
    this.px.fill(0);
    for (let y = 0; y < this.h; y++) {
      const off = y >= by ? 0 : Math.round(Math.pow(Math.min(1, (by - y) / h), 1.6) * amt);
      const dy = Math.min(by, y + off);
      for (let x = 0; x < this.w; x++) {
        const si = (y * this.w + x) * 4;
        if (!src[si + 3]) continue;
        const di = (dy * this.w + x) * 4;
        for (let c = 0; c < 4; c++) this.px[di + c] = src[si + c];
      }
    }
  }
  /** 가로로 기울임(쓰러짐) — 밑동(by) 기준, 위로 갈수록 `k`만큼 비킨다 */
  shear(by: number, k: number): void {
    if (!k) return;
    const src = new Uint8ClampedArray(this.px);
    this.px.fill(0);
    for (let y = 0; y < this.h; y++) {
      const off = Math.round(Math.max(0, by - y) * k);
      for (let x = 0; x < this.w; x++) {
        const sx = x - off;
        if (sx < 0 || sx >= this.w) continue;
        const si = (y * this.w + sx) * 4, di = (y * this.w + x) * 4;
        for (let c = 0; c < 4; c++) this.px[di + c] = src[si + c];
      }
    }
  }
}

/** 결정적 난수(같은 열쇠는 같은 그림) */
export function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return (s % 100000) / 100000; };
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 버퍼 → 텍스처(같은 열쇠가 있으면 그대로) */
export function bakeTexture(scene: Phaser.Scene, key: string, draw: () => PixBuf): string {
  if (scene.textures.exists(key)) return key;
  const buf = draw();
  const tex = scene.textures.createCanvas(key, buf.w, buf.h);
  if (!tex) return '__MISSING';
  const ctx = tex.getContext();
  const img = ctx.createImageData(buf.w, buf.h);
  img.data.set(buf.px);
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}

// ── 흙 ─────────────────────────────────────────

const SOIL = {
  grass: 0x5d9e3e, grassDk: 0x4a8434, grassLt: 0x7cb850,
  bed: 0x7a5434, bedLt: 0x946a42, bedDk: 0x5c3d24, furrow: 0x4a3020, clod: 0xa07a50, pebble: 0x9a9488,
  film: 0x1c1d22, filmLt: 0x4a4c56, straw: 0xd8b860, strawDk: 0xa88a40, compost: 0x2e1e12,
};

export interface SoilSpec {
  tilled: boolean; wet: 0 | 1 | 2; compost: boolean; film: boolean; straw: boolean; holes: number[]; seed: number;
  /** 402 — 흙이 말하는 할 일(목마름 갈라짐 · 고랑 물 고임 · 서리 · 들뜬 흙) */
  signs?: SoilSign[];
}

/** 402 — 흙에 보이는 징후 */
export type SoilSign = 'dry' | 'puddle' | 'frost' | 'heave';

/** 흙 칸 — 일구지 않은 풀밭 · 두둑 두 줄(윗면 · 앞면 · 고랑) · 흙덩이 · 젖음 · 퇴비 · 검은 비닐 · 짚 */
export function drawSoil(s: SoilSpec): PixBuf {
  const T = CELL_ART, b = new PixBuf(T, T), R = rng(s.seed + 11);
  if (!s.tilled) {
    // 밟혀 다져진 풀밭 — 둘레 풀색보다 조금 짙게, 풀 포기 몇
    for (let y = 1; y < T - 1; y++) for (let x = 1; x < T - 1; x++) {
      const n = R();
      b.set(x, y, n < 0.12 ? SOIL.grassDk : n > 0.93 ? SOIL.grassLt : SOIL.grass);
    }
    for (let k = 0; k < 7; k++) {
      const x = 3 + Math.floor(R() * (T - 6)), y = 5 + Math.floor(R() * (T - 8));
      b.set(x, y, SOIL.grassLt); b.set(x - 1, y + 1, SOIL.grassLt); b.set(x + 1, y + 1, SOIL.grassDk); b.set(x, y + 1, SOIL.grassDk);
    }
    // 칸 가장자리 — 옅은 그늘 한 줄(칸이 읽히게)
    for (let i = 1; i < T - 1; i++) { b.set(i, T - 2, darken(SOIL.grass, 0.18)); b.set(T - 2, i, darken(SOIL.grass, 0.12)); }
    return b;
  }
  const wetK = s.wet === 2 ? 0.34 : s.wet === 1 ? 0.16 : 0;
  const tone = (c: RGB): RGB => (wetK ? mix(c, 0x2a1a12, wetK) : c);
  // 고랑(바닥)
  for (let y = 1; y < T - 1; y++) for (let x = 1; x < T - 1; x++) b.set(x, y, tone(R() < 0.1 ? darken(SOIL.furrow, 0.15) : SOIL.furrow));
  // 두둑 두 줄 — 윗면(밝음) · 앞면(그늘) · 윗모서리 빛 한 줄
  for (const top of [ROW_BACK - 4, ROW_FRONT - 4]) {
    const h = 9;
    for (let y = top; y < top + h; y++) for (let x = 2; x < T - 2; x++) {
      const edge = x === 2 || x === T - 3;
      const face = y >= top + h - 3;
      let c = face ? SOIL.bedDk : SOIL.bed;
      if (y === top) c = SOIL.bedLt;
      if (edge && !face) c = darken(c, 0.12);
      const n = R();
      if (!face && n < 0.08) c = SOIL.clod;
      else if (!face && n > 0.975) c = SOIL.pebble;
      else if (n < 0.16) c = darken(c, 0.1);
      b.set(x, y, tone(c));
    }
    // 두둑 그림자(고랑으로 한 줄)
    for (let x = 3; x < T - 2; x++) b.set(x, top + h, tone(darken(SOIL.furrow, 0.3)));
  }
  if (s.wet === 2) {
    // 고랑에 고인 물 반짝임
    for (let k = 0; k < 5; k++) { const x = 4 + Math.floor(R() * (T - 8)); b.set(x, ROW_FRONT - 6, 0x8ab0c0); b.set(x + 1, ROW_FRONT - 6, 0x6a90a4); }
  }
  if (s.compost) {
    for (let k = 0; k < 16; k++) {
      const x = 4 + Math.floor(R() * (T - 8)), y = (k % 2 ? ROW_FRONT : ROW_BACK) - 3 + Math.floor(R() * 4);
      b.set(x, y, SOIL.compost); if (R() < 0.5) b.set(x + 1, y, darken(SOIL.compost, 0.2));
    }
  }
  if (s.film) {
    // 검은 비닐 — 두둑 윗면을 덮고 심는 구멍만 흙
    for (const top of [ROW_BACK - 4, ROW_FRONT - 4]) {
      for (let y = top; y < top + 7; y++) for (let x = 2; x < T - 2; x++) b.set(x, y, y === top ? SOIL.filmLt : y === top + 1 && x % 7 < 3 ? 0x34363e : SOIL.film);
    }
    for (const hx of s.holes) for (const ry of [ROW_BACK, ROW_FRONT]) {
      const cx = T / 2 + hx;
      for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 1; dy++) if (Math.abs(dx) + Math.abs(dy) < 3) b.set(cx + dx, ry - 2 + dy, tone(SOIL.bedDk));
    }
  }
  if (s.straw) {
    for (let k = 0; k < 26; k++) {
      const x = 2 + Math.floor(R() * (T - 6)), y = 3 + Math.floor(R() * (T - 6)), d = R() < 0.5 ? 1 : -1;
      for (let i = 0; i < 4; i++) b.set(x + i, y + (i >> 1) * d, i % 2 ? SOIL.strawDk : SOIL.straw);
    }
  }
  if (s.signs?.length) soilSigns(b, s.signs, R);
  // 칸 테두리 — 아래 · 오른쪽 그늘 · 위 · 왼쪽 빛(칸 하나가 한 덩이로 읽힌다)
  for (let i = 1; i < T - 1; i++) {
    b.set(i, 1, tone(lighten(SOIL.furrow, 0.1))); b.set(1, i, tone(lighten(SOIL.furrow, 0.08)));
    b.set(i, T - 2, tone(darken(SOIL.furrow, 0.35))); b.set(T - 2, i, tone(darken(SOIL.furrow, 0.3)));
  }
  return b;
}

/**
 * 402 — 흙의 징후(아이콘 대신 — 사용자 「그 작은 픽셀 차이라도 유저가 보고 직접 조치를 해야 하도록」).
 * 목마름 = 두둑 윗면이 바래고 실금이 간다 · 물 고임 = 고랑에 흐린 물 · 서리 = 흰 알갱이 · 들뜬 흙 = 솟은 흙덩이와 그늘.
 */
function soilSigns(b: PixBuf, signs: SoilSign[], R: () => number): void {
  const T = CELL_ART;
  const beds = [ROW_BACK - 4, ROW_FRONT - 4];
  if (signs.includes('dry')) {
    for (const top of beds) for (let y = top; y < top + 6; y++) for (let x = 2; x < T - 2; x++) {
      if (b.alpha(x, y) && R() < 0.8) b.set(x, y, mix(b.get(x, y), 0xc8a87c, 0.5));
    }
    // 실금 — 두둑마다 지그재그 두 줄
    for (const top of beds) for (let k = 0; k < 2; k++) {
      let x = 4 + Math.floor(R() * (T - 18)), y = top + 1 + Math.floor(R() * 3);
      for (let i = 0; i < 10; i++) { b.set(x, y, 0x3a2414); b.set(x, y + 1, 0x8a6a48); x += 1; if (R() < 0.45) y += R() < 0.5 ? -1 : 1; y = Math.max(top, Math.min(top + 5, y)); }
    }
  }
  if (signs.includes('puddle')) {
    for (const y0 of [ROW_BACK + 6, T - 6]) for (let y = y0; y < y0 + 3; y++) for (let x = 3; x < T - 3; x++) {
      if (R() < 0.85) b.set(x, y, y === y0 ? 0x8aa6b8 : 0x5a7890);
    }
    for (let k = 0; k < 4; k++) b.set(4 + Math.floor(R() * (T - 8)), ROW_BACK + 6, 0xd8e8f0);
  }
  if (signs.includes('frost')) {
    for (let k = 0; k < 46; k++) {
      const x = 2 + Math.floor(R() * (T - 4)), y = 2 + Math.floor(R() * (T - 4));
      b.set(x, y, R() < 0.3 ? 0xffffff : 0xdce8f2);
    }
  }
  if (signs.includes('heave')) {
    for (const top of beds) for (let k = 0; k < 4; k++) {
      const x = 4 + Math.floor(R() * (T - 10)), y = top + Math.floor(R() * 3);
      b.rect(x, y - 1, 3, 2, 0xb08a5a); b.set(x, y - 2, 0xc8a070); b.rect(x, y + 1, 3, 1, 0x3a2414);
    }
  }
}

// ── 포기 ──────────────────────────────────────

/** 포기 자리(칸 밑 가운데 기준 dx · by) — 뒤 두둑 먼저 */
export function plantSlots(n: number): [number, number][] {
  const back = ROW_BACK - CELL_ART, front = ROW_FRONT - CELL_ART;
  switch (n) {
    case 1: return [[0, Math.round((back + front) / 2) + 4]];
    case 2: return [[-8, back], [8, front]];
    case 3: return [[-10, back], [10, back], [0, front]];
    default: return [[-10, back], [10, back], [-10, front], [10, front]];
  }
}

export interface PlantSpec {
  shape: Shape;
  cropId: string;
  category: string;
  /** 0..1 자람(0.18 ~ 1로 줄인 값) */
  k: number;
  ready: boolean;
  leaf: RGB;
  fruit: RGB;
  /** 칸의 포기 수(1 ~ 4 — `plantSlots`) */
  n: number;
  /** 쓰러짐(0 · 0.6) */
  lean: number;
  seed: number;
  trellis: boolean;
  weed: boolean;
  frost: boolean;
  /** 병해충(종류 · 심함) */
  marks: { col: RGB; n: number }[];
  /** 씨만 뿌린 칸 */
  seeded: boolean;
  resting: boolean;
  drying?: { bulb: boolean; dry: boolean; bulbCol: RGB };
  /** 402 — 할 일을 그림이 말한다(`CropSign`) */
  signs?: CropSign[];
}

/**
 * 402 — 작물 그림의 징후(아이콘 대신). 한 칸에 여럿이 겹칠 수 있다.
 * - `wilt` 목마름: 잎이 처지고 색이 바랜다
 * - `flop` 지주 · 유인 · 유인망: 포기가 한쪽으로 기운다
 * - `pale` 웃거름 · 아랫잎: 아랫잎이 누렇다 · `chlor` 산도: 잎살이 노랗고 잎맥만 초록
 * - `tuber` 북주기: 덩이가 흙 위로 드러난다 · `bugs` 벌레: 흰나비 · 잎 구멍 · `birds` 새: 참새 · 쪼인 자국
 * - `crowd` 솎기: 촘촘한 싹 · `sucker` 곁순: 밑동 곁가지 · `tip` 순지르기: 웃자란 순 · `bolt` 꽃대: 솟은 꽃대
 * - `bud` 첫 꽃: 갈림목의 흰 꽃 · `flower` 인공수분: 열매 없는 노란 꽃 · `fruitset` 열매 솎기: 다닥다닥 어린 열매
 * - `leggy` 가지치기: 엇갈려 뻗은 가지 · `runner` 런너: 기는 줄기 끝 새끼 포기 · `open` 배추 묶기: 벌어진 겉잎
 * - `spots` 방제 철: 옅은 반점
 */
export type CropSign =
  | 'wilt' | 'flop' | 'pale' | 'chlor' | 'tuber' | 'bugs' | 'birds' | 'crowd' | 'sucker' | 'tip'
  | 'bolt' | 'bud' | 'flower' | 'fruitset' | 'leggy' | 'runner' | 'open' | 'spots';

const STEM = 0x4a7a2c, STEM_WOOD = 0x6a4a2c;

/** 칸의 포기 전부 — 원점 = 버퍼 밑 가운데(= 칸 밑 가운데) */
export function drawPlants(p: PlantSpec): PixBuf {
  const b = new PixBuf(PLANT_W, PLANT_H);
  const ox = PLANT_W / 2, oy = PLANT_H - 1;
  const R = rng(p.seed);
  if (p.weed) for (const [dx, dy] of [[-15, -3], [14, -17]]) weedTuft(b, ox + dx, oy + dy, R);
  if (p.drying) { drawDrying(b, ox, oy, p.drying); b.rim(); b.outline(); return b; }
  if (p.resting) {
    for (const [dx, by] of plantSlots(3)) { b.rect(ox + dx - 1, oy + by - 3, 3, 3, 0x8a6a44); b.set(ox + dx, oy + by - 3, 0xc8a878); }
    b.outline(0.5); return b;
  }
  if (p.seeded) {
    // 이랑에 박힌 씨 — 작은 구멍 + 씨 한 알
    for (const [dx, by] of plantSlots(4)) { b.set(ox + dx, oy + by - 1, 0x3a2414); b.set(ox + dx + 1, oy + by - 1, 0x3a2414); b.set(ox + dx, oy + by - 2, 0xe0d098); }
    return b;
  }
  if (p.trellis) drawTrellis(b, ox, oy);
  const sg = new Set<CropSign>(p.signs ?? []);
  const slots = plantSlots(p.n);
  for (const [dx, by] of slots) {
    const one = new PixBuf(PLANT_W, PLANT_H);
    const R1 = rng(p.seed * 7 + dx * 13 + by);
    drawOne(one, p, ox + dx, oy + by, R1);
    if (sg.size) plantSigns(one, p, sg, ox + dx, oy + by, R1);
    const lean = p.lean || (sg.has('flop') ? 0.45 : 0);
    if (lean) one.shear(oy + by, lean * 0.7);
    // 땅에 닿는 그림자(포기 밑 납작한 짙은 점)
    groundShadow(b, ox + dx, oy + by, 3 + Math.round(p.k * 5));
    one.rim();
    one.outline();
    b.over(one);
  }
  // 병 반점 · 벌레 — 잎 픽셀 위에 흩뿌림
  for (const m of p.marks) {
    let left = m.n;
    for (let tries = 0; tries < 400 && left > 0; tries++) {
      const x = Math.floor(R() * PLANT_W), y = Math.floor(R() * PLANT_H);
      if (b.alpha(x, y) < 200 || !b.alpha(x, y - 1) || !b.alpha(x + 1, y)) continue;
      b.set(x, y, m.col); if (R() < 0.5) b.set(x + 1, y, darken(m.col, 0.25));
      left--;
    }
  }
  if (p.frost) {
    for (let y = 0; y < PLANT_H; y++) for (let x = 0; x < PLANT_W; x++) {
      if (b.alpha(x, y) >= 200 && !b.alpha(x, y - 1) && R() < 0.55) b.set(x, y, 0xe8f4ff);
    }
  }
  if (sg.size) cellSigns(b, p, sg, ox, oy, R);
  return b;
}

const lum = (c: RGB): number => (r8(c) * 3 + g8(c) * 6 + b8(c)) / 10;
const greenish = (c: RGB): boolean => g8(c) > r8(c) + 6 && g8(c) >= b8(c);

/** 잎 칸 하나를 고른다(위쪽 반 · 안쪽 — 둘레가 다 잎인 칸) */
function leafPixel(b: PixBuf, R: () => number, x0: number, y0: number, x1: number, y1: number): [number, number] | null {
  for (let t = 0; t < 120; t++) {
    const x = x0 + Math.floor(R() * (x1 - x0 + 1)), y = y0 + Math.floor(R() * (y1 - y0 + 1));
    if (b.alpha(x, y) >= 200 && b.alpha(x - 1, y) >= 200 && b.alpha(x + 1, y) >= 200 && b.alpha(x, y - 1) >= 200 && greenish(b.get(x, y))) return [x, y];
  }
  return null;
}

/** 402 — 포기 하나의 징후(테두리 · 음영 전에 — 더한 것도 같은 테를 두른다) */
function plantSigns(b: PixBuf, p: PlantSpec, sg: Set<CropSign>, x: number, by: number, R: () => number): void {
  const bb = b.bbox();
  if (!bb) return;
  const top = bb.y0, h = Math.max(4, by - top);
  const leafLt = lighten(p.leaf, 0.22);
  if (sg.has('pale') || sg.has('chlor')) {
    const rib = lum(darken(p.leaf, 0.12));
    for (let y = top; y <= by; y++) for (let xx = bb.x0; xx <= bb.x1; xx++) {
      if (b.alpha(xx, y) < 200) continue;
      const c = b.get(xx, y);
      if (!greenish(c)) continue;
      if (sg.has('pale') && y > top + h * 0.55) b.set(xx, y, mix(c, 0xd8c048, 0.62));
      else if (sg.has('chlor') && lum(c) > rib) b.set(xx, y, mix(c, 0xdcd450, 0.5));
    }
  }
  if (sg.has('sucker')) {
    for (const s of [-1, 1]) {
      b.line(x, by - 2, x + s * 3, by - 4, STEM);
      b.leaf(x + s * 3, by - 4, s > 0 ? -0.5 : -Math.PI + 0.5, 4.5, 1.6, lighten(p.leaf, 0.32), false);
    }
  }
  if (sg.has('tip')) {
    b.line(x, top + 1, x + 1, top - 6, STEM);
    for (const s of [-1, 1]) b.leaf(x + 1, top - 5, s > 0 ? -0.9 : -Math.PI + 0.9, 2.5, 1, leafLt, false);
  }
  if (sg.has('bolt')) {
    b.line(x + 1, by - Math.round(h * 0.4), x + 2, top - 7, 0x7aa848);
    for (const [fx, fy, c] of [[1, -8, 0xfafae8], [3, -8, 0xfafae8], [2, -9, 0xffffff], [2, -8, 0xe8c840]] as const) b.set(x + fx, top + fy, c);
  }
  if (sg.has('bud')) {
    const fy = by - Math.round(h * 0.5);
    b.rect(x + 1, fy - 1, 2, 2, 0xfafaf0); b.set(x + 2, fy - 1, 0xe8d050);
  }
  if (sg.has('flower')) {
    for (let k = 0; k < 3; k++) {
      const at = leafPixel(b, R, bb.x0, top, bb.x1, by - 1);
      if (!at) break;
      const [fx, fy] = at;
      for (const [ax, ay] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) b.set(fx + ax, fy + ay, 0xf4d040);
      b.set(fx, fy, 0xd87a20);
    }
  }
  if (sg.has('fruitset')) {
    const cy = p.shape === 'vine' || p.shape === 'strawberry' ? by - 3 : by - Math.round(h * 0.45);
    for (let k = 0; k < 5; k++) { const fx = x - 5 + k * 2.4, fy = cy + (k % 2 ? -2 : 1); b.ball(fx, fy, 1.5, 1.3, 0xd8e888); b.set(fx, fy, 0x6a9a3a); }
  }
  if (sg.has('leggy')) {
    const mid = by - Math.round(h * 0.6);
    b.line(x, mid, bb.x0 - 3, top - 4, STEM_WOOD);
    b.line(x + 1, mid, bb.x1 + 3, top - 2, STEM_WOOD);
    b.leaf(bb.x0 - 3, top - 4, -Math.PI + 0.6, 2.5, 1, p.leaf, false);
    b.leaf(bb.x1 + 3, top - 2, -0.6, 2.5, 1, p.leaf, false);
  }
  if (sg.has('runner')) {
    for (const s of [-1, 1]) {
      const ex = x + s * 15, ey = by + 2;
      b.line(x, by - 1, ex, ey, 0x9a5a3a);
      for (const da of [-0.7, 0, 0.7]) b.leaf(ex, ey, -Math.PI / 2 + da, 2, 1, p.leaf, false);
    }
  }
  if (sg.has('open')) {
    for (const a of [-0.08, Math.PI + 0.08]) b.leaf(x, by - 2, a, 10, 3, darken(p.leaf, 0.2));
  }
  if (sg.has('tuber')) {
    for (const s of [-1, 1]) { b.ball(x + s * 4, by, 2.2, 1.6, 0xc8b070); b.set(x + s * 4, by - 1, 0x9ab060); b.set(x + s * 4 - 1, by - 1, 0xa8b868); }
  }
  if (sg.has('wilt')) {
    for (let y = top; y <= by; y++) for (let xx = bb.x0; xx <= bb.x1; xx++) {
      if (b.alpha(xx, y) >= 200 && greenish(b.get(xx, y))) b.set(xx, y, mix(b.get(xx, y), 0xa8a870, 0.32));
    }
    b.droop(by, top, Math.max(2, Math.round(h * 0.18)));
  }
}

/** 402 — 칸 전체의 징후(테두리를 두른 뒤 — 벌레 · 새 · 촘촘한 싹 · 반점) */
function cellSigns(b: PixBuf, p: PlantSpec, sg: Set<CropSign>, ox: number, oy: number, R: () => number): void {
  const bb = b.bbox();
  if (!bb) return;
  if (sg.has('bugs')) {
    for (let k = 0; k < 5; k++) {
      const at = leafPixel(b, R, bb.x0, bb.y0, bb.x1, bb.y1);
      if (at) { b.clear(at[0], at[1]); if (R() < 0.5) b.clear(at[0] + 1, at[1]); }
    }
    for (let k = 0; k < 2; k++) {
      const fx = bb.x0 + 2 + Math.floor(R() * Math.max(1, bb.x1 - bb.x0 - 4)), fy = Math.max(2, bb.y0 - 2 - Math.floor(R() * 4));
      b.set(fx - 1, fy - 1, 0xffffff); b.set(fx + 1, fy - 1, 0xffffff);
      b.set(fx - 1, fy, 0xe8e8e0); b.set(fx + 1, fy, 0xe8e8e0); b.set(fx, fy, 0x2a2a2a);
    }
  }
  if (sg.has('birds')) {
    for (let k = 0; k < 4; k++) { const at = leafPixel(b, R, bb.x0, bb.y0, bb.x1, bb.y1); if (at) b.clear(at[0], at[1]); }
    // 참새 한 마리 — 포기 위 오른쪽(머리 왼쪽)
    const sx = Math.min(PLANT_W - 6, bb.x1 - 2), sy = Math.max(4, bb.y0 - 1);
    const sp: [number, number, RGB][] = [
      [0, -3, 0x6a4a30], [1, -3, 0x6a4a30], [-1, -2, 0x2a2a2a], [0, -2, 0xf0e8d8], [1, -2, 0x6a4a30],
      [0, -1, 0x9a7a54], [1, -1, 0x8a6a4a], [2, -1, 0x8a6a4a], [3, -1, 0x5a3a22], [1, 0, 0xd8c8a8], [2, 0, 0x8a6a4a], [4, -2, 0x5a3a22],
    ];
    for (const [ax, ay, c] of sp) b.set(sx + ax, sy + ay, c);
  }
  if (sg.has('crowd')) {
    const t = new PixBuf(PLANT_W, PLANT_H);
    for (let k = 0; k < 9; k++) {
      const sx = ox - 16 + Math.floor(R() * 32), sy = oy + (k % 2 ? ROW_BACK : ROW_FRONT) - CELL_ART - 1;
      t.set(sx, sy, STEM); t.set(sx - 1, sy - 1, lighten(p.leaf, 0.15)); t.set(sx + 1, sy - 1, p.leaf); t.set(sx, sy - 2, lighten(p.leaf, 0.25));
    }
    t.outline(0.5);
    b.over(t);
  }
  if (sg.has('spots')) {
    for (let k = 0; k < 9; k++) {
      const at = leafPixel(b, R, bb.x0, bb.y0, bb.x1, bb.y1);
      if (!at) break;
      b.set(at[0], at[1], 0x7a5a30); b.set(at[0] + 1, at[1], 0x9a7040); b.set(at[0], at[1] - 1, 0xc8c060);
    }
  }
}

function groundShadow(b: PixBuf, cx: number, by: number, w: number): void {
  for (let x = -w; x <= w; x++) {
    const t = 1 - Math.abs(x) / (w + 1);
    if (t > 0.2) b.set(cx + x, by + 1, 0x1a1208, Math.round(255 * (0.25 + 0.3 * t)));
  }
}

function weedTuft(b: PixBuf, x: number, y: number, R: () => number): void {
  const t = new PixBuf(b.w, b.h);
  for (const a of [-2.1, -1.57, -1.0]) t.leaf(x, y, a + (R() - 0.5) * 0.3, 4 + Math.floor(R() * 2), 0.9, 0x3c7a2a, false);
  t.outline(0.55);
  b.over(t);
}

function drawTrellis(b: PixBuf, ox: number, oy: number): void {
  const top = oy - 46, l = ox - 16, r = ox + 15;
  for (let y = top + 4; y < oy - 4; y += 5) for (let x = l; x <= r; x++) b.set(x, y, 0xd8e8d0, 150);
  for (let x = l; x <= r; x += 5) for (let y = top; y < oy - 4; y++) b.set(x, y, 0xd8e8d0, 150);
  for (const x of [l - 1, r + 1]) { b.rect(x, top - 2, 2, oy - top - 2, 0x8a6038); b.rect(x + 1, top - 2, 1, oy - top - 2, 0x5a3a22); }
}

function drawDrying(b: PixBuf, ox: number, oy: number, d: NonNullable<PlantSpec['drying']>): void {
  for (const by of [ROW_BACK - CELL_ART, ROW_FRONT - CELL_ART]) {
    if (d.bulb) {
      b.rect(ox - 15, oy + by - 2, 12, 2, d.dry ? 0xc8b070 : 0x7a8a40);
      for (const dx of [-2, 4, 10]) b.ball(ox + dx, oy + by - 2, 2.6, 2.2, d.bulbCol);
    } else {
      const col = d.dry ? 0xd8b860 : 0x8a9a4a;
      for (let i = -1; i <= 1; i++) b.line(ox - 14, oy + by + i, ox + 14, oy + by + i - 4, i ? darken(col, 0.15) : col);
      for (let i = 0; i < 6; i++) b.set(ox + 12 + (i % 2), oy + by - 5 - (i >> 1), d.dry ? 0xe8c870 : 0x9aaa5a);
      b.rect(ox - 2, oy + by - 4, 2, 4, 0xf0e0b0);
    }
  }
}

/** 모양 하나 — (x, by) = 밑동 */
function drawOne(b: PixBuf, p: PlantSpec, x: number, by: number, R: () => number): void {
  const k = p.k, leaf = p.leaf;
  const leafDk = darken(leaf, 0.25);
  switch (p.shape) {
    case 'upright': {
      const h = Math.round(5 + 25 * k);
      const thick = k > 0.55 ? 2 : 1;
      b.line(x, by, x, by - h, STEM, thick);
      // 아래 잎은 크고 옆으로 · 위 잎은 작고 위로 — 3px마다 좌우 번갈아
      for (let j = 2, s = 1; j < h - 2; j += 3, s = -s) {
        const t = j / h;
        const len = (3.5 + 6 * k) * (1.1 - 0.45 * t);
        const tilt = 0.25 + 0.75 * t + (R() - 0.5) * 0.25;
        const a = s > 0 ? -tilt : -Math.PI + tilt;
        const col = t < 0.35 ? leafDk : R() < 0.3 ? lighten(leaf, 0.08) : leaf;
        b.leaf(x + (s > 0 ? thick - 1 : 0), by - j, a, len, Math.max(1.2, len * 0.42), col);
        if (k > 0.6 && t < 0.7) b.leaf(x + s * len * 0.55, by - j - 1, a - s * 0.5, len * 0.5, Math.max(1, len * 0.3), col, false);   // 곁잎
      }
      // 꼭대기 새순
      for (const da of [-0.55, 0, 0.55]) b.leaf(x, by - h + 2, -Math.PI / 2 + da, 2.5 + 3 * k, 1.2 + 0.8 * k, lighten(leaf, 0.14), false);
      if (p.category === 'fruit' && k > 0.55) {
        const id = p.cropId, ripe = p.ready;
        const col = ripe ? p.fruit : mix(p.fruit, 0x5aa040, id === 'chili' || id === 'cheongyang' ? 0 : 0.75);
        const spots: [number, number][] = [[-4, 0.45], [4, 0.6], [-3, 0.75], [5, 0.35]];
        const nF = ripe ? 4 : 2;
        for (let f = 0; f < nF; f++) {
          const [fx, fy] = spots[f];
          const cx = x + fx, cy = by - Math.round(h * fy);
          if (id === 'chili' || id === 'cheongyang') { b.line(cx, cy - 1, cx, cy + 4, darken(col, 0.05), 2); b.set(cx, cy - 2, STEM); b.set(cx, cy - 1, lighten(col, 0.3)); }
          else if (id === 'eggplant') { b.ball(cx, cy + 3, 1.8, 3.4, col); b.rect(cx - 1, cy - 1, 3, 1, 0x3a5a2a); }
          else if (id === 'okra') { b.line(cx, cy - 4, cx, cy + 1, col, 2); }
          else { b.ball(cx, cy, id === 'cherry_tomato' ? 1.6 : 2.4, id === 'cherry_tomato' ? 1.6 : 2.2, col); b.set(cx, cy - 2, 0x3a6a2a); }
        }
      }
      if (p.ready && (p.cropId === 'chamkkae' || p.cropId === 'deulkkae')) {
        for (let j = 5; j < h; j += 4) { b.rect(x + 2, by - j, 2, 3, p.fruit); b.rect(x - 3, by - j - 2, 2, 3, darken(p.fruit, 0.1)); }
      }
      return;
    }
    case 'rosette': {
      const cabbage = p.cropId === 'napa_cabbage';
      const big = cabbage ? 1.35 : 1;
      const red = /jeok|shiso/.test(p.cropId);
      const nL = 6 + Math.round(3 * k);
      const L = (3 + 8 * k) * big, W = (1.4 + 2.2 * k) * big;
      const cy = by - Math.max(1, Math.round(2 * k));
      // 바깥 잎(옆 · 아래로 눕는다) → 안쪽 잎(위로 선다)
      for (let i = 0; i < nL; i++) {
        const t = i / (nL - 1);
        const a = -Math.PI * (0.05 + 0.9 * t) + (R() - 0.5) * 0.25;
        const c = red ? mix(leafDk, 0x8a3a4a, 0.5) : leafDk;
        b.leaf(x, cy, a, L, W, c);
      }
      for (let i = 0; i < nL - 2; i++) {
        const t = i / Math.max(1, nL - 3);
        const a = -Math.PI * (0.2 + 0.6 * t) + (R() - 0.5) * 0.2;
        b.leaf(x, cy - 1, a, L * 0.72, W * 0.9, red ? mix(leaf, 0xb04a5a, 0.55) : leaf);
      }
      if (cabbage && k > 0.45) {
        // 배추 속(결구) — 연둣빛 머리
        b.ball(x, cy - 4 - 4 * k, 3 + 3 * k, 4 + 4 * k, 0xc8e490);
        b.line(x, cy - 2, x, cy - 6 - 6 * k, 0xe8f4c8);
      } else if (k > 0.5) b.ball(x, cy - L * 0.45, 1.6, 1.6, lighten(leaf, 0.25), false);
      return;
    }
    case 'root': {
      const carrot = p.cropId === 'carrot';
      const n = 5 + Math.round(2 * k), L = 4 + 11 * k;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.32 + (R() - 0.5) * 0.15;
        if (carrot) {
          // 깃털잎 — 가는 줄기 + 잔잎 점
          const ex = x + Math.cos(a) * L, ey = by + Math.sin(a) * L;
          b.line(x, by - 1, ex, ey, STEM);
          for (let s = 2; s < L; s += 2) {
            const sx = x + Math.cos(a) * s, sy = by + Math.sin(a) * s;
            b.set(sx - 1, sy, leaf); b.set(sx + 1, sy - 1, lighten(leaf, 0.15));
          }
        } else {
          b.leaf(x, by - 1, a, L * (i % 2 ? 0.85 : 1), 1.4 + 1.2 * k, i % 2 ? leafDk : leaf);
        }
      }
      if (p.ready || k > 0.8) {
        // 땅 위로 드러난 어깨
        const col = p.fruit;
        b.ball(x, by, carrot ? 2 : 3.2, carrot ? 1.6 : 2.4, col);
        if (!carrot) b.rect(x - 2, by - 2, 5, 1, mix(col, 0x8ac060, 0.6));
      }
      return;
    }
    case 'allium': {
      const bulbCrop = p.cropId === 'garlic' || p.cropId === 'onion';
      const col = bulbCrop ? 0x6a9e5a : 0x58a84a;
      const h = 5 + 19 * k, n = p.cropId === 'chive' ? 7 : 4;
      for (let i = 0; i < n; i++) {
        const lean = (i - (n - 1) / 2) * 0.16 + (R() - 0.5) * 0.08;
        const flop = p.ready && p.cropId === 'onion' && i % 2 === 0;
        const a = flop ? -Math.PI / 2 + Math.sign(lean || 1) * 1.2 : -Math.PI / 2 + lean;
        const tip = p.ready && bulbCrop ? mix(col, 0xc8b060, 0.6) : lighten(col, 0.15);
        const L = h * (0.75 + 0.25 * R());
        for (let s = 0; s <= L; s++) {
          const sx = x + Math.cos(a) * s + (i - (n - 1) / 2) * 0.6, sy = by - 1 + Math.sin(a) * s;
          b.set(sx, sy, s > L * 0.75 ? tip : s < 2 ? lighten(col, 0.3) : col);
        }
      }
      if (p.ready && bulbCrop) b.ball(x, by - 1, 3, 2.4, p.cropId === 'onion' ? 0xc89a5a : 0xeee6d4);
      return;
    }
    case 'bush': {
      const rx = 3.5 + 9 * k, ry = 2.5 + 6.5 * k, cy = by - ry * 0.85;
      const n = 10 + Math.round(16 * k);
      // 둥근 잎 더미 — 아래 · 오른쪽은 짙게(먼저), 위 · 왼쪽은 밝게(나중)
      const pts: [number, number, number][] = [];
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R());
        const lx = x + Math.cos(a) * rx * d, ly = cy + Math.sin(a) * ry * d;
        pts.push([lx, ly, (ly - cy) / ry + (lx - x) / rx * 0.4]);
      }
      pts.sort((p1, p2) => p2[2] - p1[2]);
      b.ball(x, cy, rx * 0.85, ry * 0.85, leafDk);   // 속 — 잎 사이가 비어 보이지 않게
      for (const [lx, ly, z] of pts) {
        const col = z > 0.35 ? leafDk : z < -0.4 ? lighten(leaf, 0.14) : leaf;
        const side = lx < x ? -1 : 1;
        b.leaf(lx, ly + 1, -Math.PI / 2 + side * (0.4 + R() * 0.6), 2.2 + 2.2 * k, 1.3 + 1.1 * k, col, false);
      }
      if (!p.ready && k > 0.7 && p.cropId === 'potato') for (let i = 0; i < 3; i++) { const fx = x + (R() - 0.5) * rx, fy = cy - ry * 0.7 - R() * 2; b.set(fx, fy, 0xf4f0ff); b.set(fx + 1, fy, 0xc8b8e8); b.set(fx, fy + 1, 0xe8d860); }
      if (p.ready && (p.cropId === 'soybean' || p.cropId === 'cowpea')) for (let i = 0; i < 5; i++) { const fx = x + (R() - 0.5) * rx * 1.4, fy = cy + (R() - 0.2) * ry; b.rect(fx, fy, 2, 4, p.fruit); }
      return;
    }
    case 'vine': {
      const rx = 5 + 14 * k, ry = 3 + 7 * k, cy = by - ry * 0.55;
      // 덩굴 줄기 — 밑동에서 사방으로 기는 세 갈래
      for (const a of [-2.7, -0.4, -1.6]) {
        const ex = x + Math.cos(a) * rx, ey = cy + Math.sin(a) * ry;
        b.line(x, by - 2, (x + ex) / 2, (by - 2 + ey) / 2 + 1, STEM);
        b.line((x + ex) / 2, (by - 2 + ey) / 2 + 1, ex, ey, STEM);
      }
      // 넓은 잎 — 바닥을 덮는다(뒤 · 짙음 먼저)
      const n = 6 + Math.round(14 * k);
      b.ball(x, cy, rx * 0.75, ry * 0.7, darken(leaf, 0.3));   // 잎 그늘 바닥
      const pts: [number, number][] = [];
      for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, d = 0.3 + 0.7 * Math.sqrt(R()); pts.push([x + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d]); }
      pts.sort((p1, p2) => p1[1] - p2[1]);
      for (const [lx, ly] of pts) {
        const col = ly < cy - ry * 0.3 ? leafDk : R() < 0.35 ? lighten(leaf, 0.1) : leaf;
        b.leaf(lx, ly + 2, -Math.PI / 2 + (R() - 0.5) * 1.1, 2.6 + 2.8 * k, 2.2 + 1.8 * k, col);
      }
      // 덩굴손
      if (k > 0.4) for (const s of [-1, 1]) { const tx = x + s * (rx + 1); b.set(tx, cy - 1, STEM); b.set(tx + s, cy - 2, STEM); b.set(tx, cy - 3, STEM); }
      if (p.ready) {
        const id = p.cropId;
        const spots = [[-rx * 0.45, -1], [rx * 0.4, 1]];
        for (const [fx, fy] of spots) {
          const cx = x + fx, cyv = by + fy;
          if (id === 'watermelon') { b.ball(cx, cyv - 2, 5, 4, p.fruit); for (let s = -3; s <= 3; s += 2) b.line(cx + s, cyv - 5, cx + s, cyv + 1, 0x1a4a1a); }
          else if (id === 'korean_melon') { b.ball(cx, cyv - 2, 3.4, 2.4, p.fruit); for (const s of [-2, 0, 2]) b.set(cx + s, cyv - 2, 0xfafae0); }
          else if (id === 'cucumber' || id === 'bitter_melon' || id === 'zucchini') { b.line(cx - 3, cyv - 1, cx + 3, cyv - 2, p.fruit, 1); b.line(cx - 3, cy, cx + 3, cyv - 1, darken(p.fruit, 0.15), 1); b.set(cx - 1, cyv - 2, lighten(p.fruit, 0.4)); }
          else if (id === 'gourd') b.ball(cx, cyv - 2, 3, 3.6, p.fruit);
          else if (id === 'sweet_potato' || id === 'pumpkin_sweet_potato') { /* 덩이는 땅속 */ }
          else b.ball(cx, cyv - 2, 2.6, 2.2, p.fruit);
        }
      }
      return;
    }
    case 'corn': {
      const h = Math.round(6 + 42 * k);
      b.line(x, by, x, by - h, 0x5a8a2a, 2);
      for (let j = 4, s = 1; j < h - 3; j += 5, s = -s) {
        // 길고 끝이 처지는 잎 — 두 토막
        const a0 = s > 0 ? -0.7 : -Math.PI + 0.7, L = 5 + 6 * k;
        const mx = x + Math.cos(a0) * L * 0.6, my = by - j + Math.sin(a0) * L * 0.6;
        b.leaf(x + (s > 0 ? 1 : 0), by - j, a0, L * 0.7, 1.2 + 0.6 * k, j < h * 0.35 ? darken(leaf, 0.15) : leaf, false);
        b.leaf(mx, my, s > 0 ? 0.25 : Math.PI - 0.25, L * 0.5, 0.9 + 0.4 * k, darken(leaf, 0.1), false);
      }
      if (k > 0.8) { for (let i = -2; i <= 2; i++) b.line(x, by - h, x + i * 1.5, by - h - 4, 0xd8c070); }   // 수꽃
      if (p.ready || k > 0.85) {
        const ey = by - Math.round(h * 0.45);
        b.ball(x + 3, ey, 1.6, 3.6, 0x8ac060);
        b.set(x + 3, ey - 4, p.ready ? 0xb87a3a : 0xe8d070); b.set(x + 4, ey - 5, p.ready ? 0x9a6030 : 0xe8d070);
      }
      return;
    }
    case 'grass': {
      const h = 4 + 18 * k;
      const col = p.ready ? 0xd8b860 : 0x6ab04a;
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.1 + (R() - 0.5) * 0.08;
        const L = h * (0.8 + 0.2 * R());
        const bx = x + (i - (n - 1) / 2) * 0.7;
        const ex = bx + Math.cos(a) * L, ey = by - 1 + Math.sin(a) * L;
        b.line(bx, by - 1, ex, ey, i % 2 ? darken(col, 0.12) : col);
        if (k > 0.7) {
          // 이삭(1px 굵기) + 까락
          const ear = p.ready ? 0xe8c870 : 0x8ac860, awn = p.ready ? 0xc8a050 : 0x9ad070;
          for (let e = 0; e < 5; e++) b.set(ex + Math.cos(a) * e, ey + Math.sin(a) * e - (e > 0 ? 0 : 0), e % 2 ? darken(ear, 0.12) : ear);
          for (let e = 1; e < 5; e += 2) { b.set(ex + Math.cos(a) * e - 1, ey + Math.sin(a) * e - 1, awn); b.set(ex + Math.cos(a) * e + 1, ey + Math.sin(a) * e - 1, awn); }
        }
      }
      return;
    }
    case 'shrub': {
      const h = 8 + 18 * k;
      b.line(x, by, x, by - h * 0.55, STEM_WOOD, 2);
      b.line(x, by - h * 0.3, x - 4, by - h * 0.6, STEM_WOOD);
      b.line(x + 1, by - h * 0.4, x + 5, by - h * 0.7, STEM_WOOD);
      const rx = 4 + 7 * k, ry = 3 + 6 * k, cy = by - h * 0.62;
      const n = 12 + Math.round(14 * k);
      const pts: [number, number, number][] = [];
      for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, d = Math.sqrt(R()); const lx = x + Math.cos(a) * rx * d, ly = cy + Math.sin(a) * ry * d; pts.push([lx, ly, (ly - cy) / ry + (lx - x) / rx * 0.4]); }
      pts.sort((p1, p2) => p2[2] - p1[2]);
      for (const [lx, ly, z] of pts) b.leaf(lx, ly, -Math.PI / 2 + (R() - 0.5) * 2.4, 2 + 1.8 * k, 1.1 + 0.8 * k, z > 0.35 ? leafDk : z < -0.4 ? lighten(leaf, 0.14) : leaf, false);
      if (p.ready && p.cropId === 'blueberry') for (let i = 0; i < 7; i++) {
        const bx2 = x + (R() - 0.5) * rx * 1.6, by2 = cy + (R() - 0.3) * ry;
        b.ball(bx2, by2, 1.3, 1.3, p.fruit); b.set(bx2 - 1, by2 - 1, 0x8a9ad8);
      }
      return;
    }
    case 'strawberry': {
      const n = 4 + Math.round(3 * k);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * (0.1 + 0.8 * (i / (n - 1))) + (R() - 0.5) * 0.3;
        const L = 3 + 4 * k;
        const ex = x + Math.cos(a) * L, ey = by - 1 + Math.sin(a) * L * 0.8;
        b.line(x, by - 1, ex, ey, STEM);
        // 세 쪽 잎
        for (const da of [-0.7, 0, 0.7]) b.leaf(ex, ey, a + da, 2 + 1.5 * k, 1.2 + 0.6 * k, da ? leafDk : leaf, false);
      }
      if (!p.ready && k > 0.6) for (const s of [-1, 1]) { const fx = x + s * 5, fy = by - 4; b.set(fx, fy, 0xffffff); b.set(fx + 1, fy, 0xf0f0f0); b.set(fx, fy + 1, 0xf0f0f0); b.set(fx + 1, fy + 1, 0xe8c840); }
      if (p.ready) for (const s of [-1, 1, 0]) {
        const fx = x + s * 6, fy = by - (s === 0 ? 2 : 0);
        b.ball(fx, fy, 2, 2.4, p.fruit);
        b.set(fx - 1, fy - 2, 0x3a8a2a); b.set(fx + 1, fy - 2, 0x3a8a2a);
        b.set(fx - 1, fy, 0xf0d860); b.set(fx + 1, fy + 1, 0xf0d860);
      }
      return;
    }
    default: {
      b.ball(x, by - 3 - 3 * k, 2 + 4 * k, 2 + 3 * k, leaf);
    }
  }
}

// ── 해 둔 일 ─────────────────────────────────

export interface DecoSpec {
  slots: [number, number][];
  k: number;
  hill: boolean;
  stakes: number;   // 묶은 끈 수(0 = 지주 없음)
  tieHead: boolean;
  net: boolean; bird: boolean; frostCover: boolean; dark: boolean;
}

/** 해 둔 일 — 북준 흙 · 지주와 끈 · 배추 띠 · 터널(방충망 · 새 그물 · 부직포 · 검은 천) */
export function drawDeco(d: DecoSpec): PixBuf {
  const b = new PixBuf(PLANT_W, PLANT_H);
  const ox = PLANT_W / 2, oy = PLANT_H - 1;
  if (d.hill) for (const [dx, by] of d.slots) {
    const t = new PixBuf(PLANT_W, PLANT_H);
    t.ball(ox + dx, oy + by + 1, 5, 2.2, 0x6a4a2c);
    t.outline(0.45); b.over(t);
  }
  if (d.stakes) {
    const t = new PixBuf(PLANT_W, PLANT_H);
    for (const [dx, by] of d.slots) {
      const sx = ox + dx + 3, top = oy + by - 30;
      t.rect(sx, top, 2, oy + by - top, 0x9a7044);
      t.rect(sx + 1, top, 1, oy + by - top, 0x6a4a2a);
      for (let i = 0; i < Math.min(4, d.stakes); i++) t.rect(sx - 2, oy + by - 7 - i * 6, 5, 1, 0xf0e0b0);
    }
    t.outline(0.55); b.over(t);
  }
  if (d.tieHead) for (const [dx, by] of d.slots) b.rect(ox + dx - 5, oy + by - 9, 11, 1, 0xf0e0b0);
  const tunnel = (col: RGB, a: number, mesh: RGB | null): void => {
    const h = Math.max(14, Math.round(10 + 20 * d.k)), l = ox - 18, r = ox + 18, base = oy - 3;
    for (let y = base - h; y <= base; y++) for (let x = l; x <= r; x++) {
      const u = (x - ox) / 18, top = base - h * Math.sqrt(Math.max(0, 1 - u * u * 0.85));
      if (y < top) continue;
      const edge = y < top + 1 || x === l || x === r;
      if (mesh !== null && !edge && ((x + y) % 3 === 0)) b.set(x, y, mesh, Math.min(255, a + 90));
      else b.set(x, y, edge ? darken(col, 0.15) : col, edge ? Math.min(255, a + 110) : a);
    }
    for (let x = l + 2; x < r - 1; x += 6) for (let y = base - h; y <= base; y++) {   // 활대
      const u = (x - ox) / 18, top = base - h * Math.sqrt(Math.max(0, 1 - u * u * 0.85));
      if (y >= top && y <= top + 1) b.set(x, y, 0xb8c0c8);
    }
  };
  if (d.net) tunnel(0xe8f0f4, 90, 0xffffff);
  if (d.bird) tunnel(0x202024, 50, 0x202024);
  if (d.frostCover) tunnel(0xf4f6f8, 170, null);
  if (d.dark) tunnel(0x15151a, 220, null);
  return b;
}

// ── 구획 바탕(칸 사이 틈 · 둘레 나무틀) ─────────

/** 텃밭 구획 바탕 — 칸 틈으로 보이는 흙 + 둘레 나무틀(1px) */
export function drawPlotBase(w: number, h: number): PixBuf {
  const b = new PixBuf(w, h), R = rng(w * 31 + h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(x, y, R() < 0.15 ? 0x3e2818 : 0x4a3020);
  const wood = 0x9a7044, woodLt = 0xc49a64, woodDk = 0x5a3a22;
  for (let x = 0; x < w; x++) { b.set(x, 0, woodLt); b.set(x, 1, wood); b.set(x, h - 2, wood); b.set(x, h - 1, woodDk); }
  for (let y = 0; y < h; y++) { b.set(0, y, woodLt); b.set(1, y, wood); b.set(w - 2, y, wood); b.set(w - 1, y, woodDk); }
  for (let x = 8; x < w; x += 24) for (const y of [0, 1, h - 2, h - 1]) b.set(x, y, woodDk);   // 판자 이음
  return b;
}
