/**
 * @file InteriorArt.ts
 * @description 건물 실내 그림 (215차) — 바닥 · 벽 · 집기를 절차 픽셀로 굽는다.
 *
 * 집 실내(`HomeInteriorScene.drawRoom`)와 같은 **2px 그레인** 문법. 텍스처는 배치 키별로 한 번만 굽고
 * (`interior_bg_<key>` · `interior_fx_<key>_<id>`) 다음 입장부터는 캐시를 쓴다.
 * 글자는 그리지 않는다 — 무엇인지는 그림이, 무엇을 할 수 있는지는 머리 위 [F]가 말한다(R11).
 */

import Phaser from 'phaser';
import type { FixtureArt, FixtureDef, InteriorLayout } from '../data/InteriorLayouts.js';
import { FLOOR_TOP } from '../data/InteriorLayouts.js';

/** 방 액자 두께(px) — 배경 텍스처는 이만큼 바깥까지 그린다 */
export const FRAME = 20;
/** 현관 밖 돌계단 높이(px) */
const STEP_H = 20;

type Dot = (x: number, y: number, col: number, a?: number) => void;

function hash(x: number, y: number, s = 0x9e37): number {
  let n = (s ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function mk(g: Phaser.GameObjects.Graphics): { dot: Dot; rect: (x: number, y: number, w: number, h: number, col: number, a?: number) => void } {
  return {
    dot: (x, y, col, a = 1) => { g.fillStyle(col, a); g.fillRect(x, y, 2, 2); },
    rect: (x, y, w, h, col, a = 1) => { g.fillStyle(col, a); g.fillRect(x, y, w, h); },
  };
}

/** 색을 어둡게/밝게 (k < 1 어둡게) */
function tone(col: number, k: number): number {
  const r = Math.min(255, Math.round(((col >> 16) & 0xff) * k));
  const gg = Math.min(255, Math.round(((col >> 8) & 0xff) * k));
  const b = Math.min(255, Math.round((col & 0xff) * k));
  return (r << 16) | (gg << 8) | b;
}

// ── 배경(바닥 · 벽 · 현관) ─────────────────────────────

const FLOOR: Record<InteriorLayout['floor'], (x: number, y: number, it: number) => number> = {
  vinyl: (x, y, it) => {
    const c = Math.floor(x / (it / 2)) + Math.floor(y / (it / 2));
    const base = c % 2 === 0 ? 0xe4e2da : 0xd6d4cc;
    return hash(x, y) > 0.94 ? tone(base, 0.95) : base;
  },
  wood: (x, y, it) => woodPlank(x, y, it, [0xa8743e, 0x9e6c3a, 0x8a5a2c, 0xb6824a, 0x6e4622]),
  dark_wood: (x, y, it) => woodPlank(x, y, it, [0x5a3a24, 0x54361f, 0x42281a, 0x6a4630, 0x2e1c10]),
  tackle_tile: (x, y, it) => {
    const edge = x % it < 1 || y % it < 1;
    if (edge) return 0x8a9aa6;
    return hash(x, y) > 0.9 ? 0xb4c2cc : 0xa8b6c0;
  },
  clinic: (x, y, it) => {
    const edge = x % (it / 2) < 1 || y % (it / 2) < 1;
    if (edge) return 0xc6d6cc;
    return hash(x, y) > 0.93 ? 0xe2eee6 : 0xdae8e0;
  },
  concrete: (x, y) => {
    const h = hash(x, y);
    return h < 0.08 ? 0x7c8890 : h > 0.93 ? 0xa6b0b6 : 0x929ea6;
  },
  // 216차 — 장판(콩댄 노란 비닐 장판) — 큰 네모 이음 + 은은한 결
  ondol: (x, y, it) => {
    const s = it * 2;
    if (x % s < 1 || y % s < 1) return 0xb88a44;
    const g = hash(Math.floor(x / 8), y + 31);
    return g < 0.05 ? 0xc89a50 : g > 0.96 ? 0xe8bc70 : ((Math.floor(x / s) + Math.floor(y / s)) % 2 ? 0xdcae60 : 0xd8a85c);
  },
};

/**
 * 널마루 — 가로 널(반 칸 폭) · 널마다 엇갈린 이음매 · 결은 **가로로 긴 짧은 획**(점이 아니라 줄).
 * 2px마다 독립 난수를 쓰면 소금·후추처럼 지글거린다(215차 1차 실측).
 */
function woodPlank(x: number, y: number, it: number, pal: [number, number, number, number, number]): number {
  const ph = Math.round(it * 0.5);
  const plank = Math.floor(y / ph);
  const off = (plank * 37) % 72;
  if ((x + off) % 72 < 1) return pal[4];           // 널 끝 이음매
  if (y % ph < 1) return pal[2];                   // 널 사이 홈
  const base = plank % 2 === 0 ? pal[0] : pal[1];
  const g = hash(Math.floor((x + off) / 9), y + plank * 53);
  return g < 0.06 ? pal[2] : g > 0.95 ? pal[3] : base;
}

const WALL: Record<InteriorLayout['wall'], { upper: number; upper2: number; lower: number; trim: number }> = {
  shop: { upper: 0xeeece4, upper2: 0xe2e0d8, lower: 0xb8b4a8, trim: 0x6a6a64 },
  warm: { upper: 0xe0c8a0, upper2: 0xd6bc94, lower: 0x7a5232, trim: 0x4a3018 },
  pub: { upper: 0x6a4a3a, upper2: 0x604232, lower: 0x3a2618, trim: 0x24160c },
  tackle: { upper: 0xc8d4dc, upper2: 0xbcc8d0, lower: 0x6a5238, trim: 0x3a2a1a },
  clinic: { upper: 0xf2f4f0, upper2: 0xe8ece6, lower: 0x8ac4a8, trim: 0x3a8a6a },
  hall: { upper: 0x8a969e, upper2: 0x7e8a92, lower: 0x5a646c, trim: 0x2e363c },
  home: { upper: 0xf0e6d2, upper2: 0xe4d8c0, lower: 0xb89a70, trim: 0x7a5a3a },
};

/** 1px 캔버스 붓 — 배경은 점 수십만 개라 Graphics가 아니라 ImageData에 칠한다(363) */
interface Px {
  put: (x: number, y: number, col: number, a?: number) => void;
  rect: (x: number, y: number, w: number, h: number, col: number, a?: number) => void;
  disc: (cx: number, cy: number, r: number, col: number) => void;
  oval: (cx: number, cy: number, rx: number, ry: number, col: number) => void;
}

function pxBrush(D: Uint8ClampedArray, CW: number, CH: number): Px {
  const put = (x: number, y: number, col: number, a = 1): void => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= CW || y >= CH) return;
    const i = (y * CW + x) * 4;
    const r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255;
    if (a >= 1) { D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = 255; return; }
    D[i] = Math.round(D[i]! * (1 - a) + r * a); D[i + 1] = Math.round(D[i + 1]! * (1 - a) + g * a); D[i + 2] = Math.round(D[i + 2]! * (1 - a) + b * a);
    D[i + 3] = Math.max(D[i + 3]!, Math.round(a * 255));
  };
  const rect = (x: number, y: number, w: number, h: number, col: number, a = 1): void => {
    for (let yy = 0; yy < Math.round(h); yy++) for (let xx = 0; xx < Math.round(w); xx++) put(x + xx, y + yy, col, a);
  };
  const oval = (cx: number, cy: number, rx: number, ry: number, col: number): void => {
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) put(cx + x, cy + y, col);
    }
  };
  return { put, rect, oval, disc: (cx, cy, r, col) => oval(cx, cy, r, r, col) };
}

/** 벽 높이(px) — 내 집(`HomeInteriorScene.WALL_H`)과 같은 56 · 그 아래 8px는 걸레받이 띠 */
const WALL_PX = 56;
/** 징두리 판벽 높이(px) */
const WAINSCOT = 14;

/**
 * 배경 한 장 — (FRAME, FRAME)이 방 왼쪽 위. 크기 = 방 + 액자 양쪽 + 아래 돌계단.
 * 363차 — 1px 캔버스(바깥 · 내 집과 같은 입자). 바닥 · 벽(회벽 · 징두리 · 몰딩 · 간판 색 띠) · 벽 장식 · 현관.
 * @returns 텍스처 키
 */
export function bakeInteriorBg(scene: Phaser.Scene, L: InteriorLayout): string {
  const key = `interior_bg_${L.key}_1px`;
  if (scene.textures.exists(key)) return key;
  const W = L.cols * L.it, H = L.rows * L.it;
  const CW = W + FRAME * 2, CH = H + FRAME * 2 + STEP_H;
  const tex = scene.textures.createCanvas(key, CW, CH);
  if (!tex) return key;
  const ctx = tex.getContext();
  const img = ctx.createImageData(CW, CH);
  const b = pxBrush(img.data, CW, CH);
  const ox = FRAME, oy = FRAME;
  // 액자(외벽)
  b.rect(0, 0, CW, H + FRAME * 2, 0x2a2420);
  b.rect(5, 5, CW - 10, H + FRAME * 2 - 10, 0x3e342c);
  // 바닥
  const paint = FLOOR[L.floor];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b.put(ox + x, oy + y, paint(x, y, L.it));
  if (L.floor === 'concrete') {
    // 배수 홈 두 줄 + 젖은 자국
    for (const gy of [Math.round(H * 0.47), Math.round(H * 0.8)]) {
      for (let x = 6; x < W - 6; x++) { b.put(ox + x, oy + gy, 0x5a646a); if (x % 6 < 3) b.put(ox + x, oy + gy + 1, 0x48525a); }
    }
    for (let i = 0; i < 16; i++) {
      const cx = Math.round(hash(i, 3) * W), cy = Math.round(L.it * FLOOR_TOP + hash(i, 9) * (H - L.it * FLOOR_TOP));
      const r = 7 + Math.round(hash(i, 5) * 12);
      for (let y = -r; y < r; y++) for (let x = -r * 1.6; x < r * 1.6; x++) {
        if ((x * x) / 2.56 + y * y < r * r && cx + x > 0 && cx + x < W && cy + y > 0 && cy + y < H) b.put(ox + Math.round(cx + x), oy + cy + y, 0x6e7a84, 0.3);
      }
    }
  }
  // 벽 — 윗벽 + 징두리 + 몰딩
  const wallH = WALL_PX;
  const wc = WALL[L.wall];
  for (let y = 0; y < wallH; y++) for (let x = 0; x < W; x++) {
    const wain = y >= wallH - WAINSCOT;
    let col = wain ? (x % 6 === 0 ? tone(wc.lower, 0.78) : x % 6 === 1 ? tone(wc.lower, 1.12) : wc.lower) : (hash(x, y + 999) > 0.95 ? wc.upper2 : wc.upper);
    if (L.wall === 'hall' && !wain) col = x % 4 < 1 ? tone(wc.upper, 0.86) : x % 4 < 2 ? wc.upper2 : wc.upper;   // 골함석
    if (L.wall === 'home' && !wain) col = (x % 12 === 4 && y % 12 === 4) || (x % 12 === 10 && y % 12 === 10) ? wc.upper2 : wc.upper;   // 벽지 잔무늬
    b.put(ox + x, oy + y, col);
  }
  for (let x = 0; x < W; x++) { b.put(ox + x, oy + wallH - WAINSCOT - 1, tone(wc.trim, 1.2)); b.put(ox + x, oy + wallH - WAINSCOT, wc.trim); }
  // 간판 색 띠(벽 꼭대기)
  for (let y = 0; y < 5; y++) for (let x = 0; x < W; x++) b.put(ox + x, oy + y, y < 1 ? tone(L.accent, 1.25) : y > 3 ? tone(L.accent, 0.75) : L.accent);
  // 벽과 바닥 사이 — 걸레받이 띠(바닥 결 그대로 조금 어둡게) · 그늘
  const floorY = L.it * FLOOR_TOP;
  for (let y = wallH; y < floorY; y++) for (let x = 0; x < W; x++) b.put(ox + x, oy + y, tone(paint(x, y, L.it), 0.9));
  for (let x = 0; x < W; x++) { b.put(ox + x, oy + wallH, 0x000000, 0.35); b.put(ox + x, oy + wallH + 1, 0x000000, 0.18); }
  drawWallDecor(b, L, ox, oy, W, wallH);
  // 현관 — 아래 벽을 트고 돌계단 · 매트
  const mx = ox + L.mat.tx * L.it, mw = L.mat.fw * L.it;
  for (let y = 0; y < STEP_H + FRAME; y++) for (let x = 0; x < mw; x++) {
    b.put(mx + x, oy + H + y, y < 3 ? 0x1a140e : y === 9 || y === 15 ? 0x9a927c : (hash(x, y + 400) > 0.85 ? 0xc9c2b0 : 0xb5ad98));
  }
  for (let y = -4; y < STEP_H + FRAME; y++) { b.put(mx - 1, oy + H + y, 0x1a140e); b.put(mx + mw, oy + H + y, 0x1a140e); }
  for (let y = 0; y < Math.round(L.it * 1.2); y++) for (let x = 0; x < mw; x++) b.put(mx + x, oy + H - 1 - y, 0xfff3c4, 0.06);   // 열린 문으로 드는 빛
  const my = oy + H - L.it;
  for (let y = 4; y < L.it - 3; y++) for (let x = 4; x < mw - 4; x++) {
    const edge = x < 7 || x > mw - 8 || y < 7 || y > L.it - 6;
    b.put(mx + x, my + y, edge ? 0x2a3a4a : ((x >> 1) + (y >> 1)) % 3 === 0 ? 0x4a6a8a : 0x3e5a76);
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}

/** 벽 장식 — 배경에 구워진다(가구가 아니라 벽 그림 · 363차 1px · 벽 높이 56 기준) */
function drawWallDecor(b: Px, L: InteriorLayout, ox: number, oy: number, W: number, wallH: number): void {
  const { put, rect, disc, oval } = b;
  const top = oy + 9;
  const room = wallH - WAINSCOT - 12;   // 장식이 쓰는 세로(띠 아래 ~ 징두리 위)
  for (const d of L.wallDecor) {
    switch (d) {
      case 'clock': {
        const cx = ox + W - 34, cy = top + 11;
        disc(cx, cy, 10, 0x2a2420); disc(cx, cy, 8, 0xf2ead2);
        for (let a = 0; a < 12; a++) put(cx + Math.round(Math.cos(a * Math.PI / 6) * 6.5), cy + Math.round(Math.sin(a * Math.PI / 6) * 6.5), 0x5a5048);
        rect(cx, cy - 5, 1, 5, 0x2a2420); rect(cx, cy, 4, 1, 0x2a2420); put(cx, cy, 0xb03a2a);
        break;
      }
      case 'poster': {
        const px = ox + Math.round(W * 0.42), pw = 24, ph = room;
        rect(px, top, pw, ph, 0xf4f0e4);
        rect(px + 3, top + 3, pw - 6, Math.round(ph * 0.5), tone(L.accent, 1.15));
        for (let y = top + Math.round(ph * 0.62); y < top + ph - 3; y += 3) rect(px + 3, y, pw - 6 - (y % 3) * 3, 1, 0x8a8a84);
        put(px + pw / 2, top - 1, 0x3a3a34);
        break;
      }
      case 'menu': {
        // 메뉴판 — 나무 테 칠판 + 분필 줄(창과 주방 벽 사이)
        const mx = ox + Math.round(W * 0.34), mw = Math.round(W * 0.17), mh = room;
        rect(mx - 2, top - 2, mw + 4, mh + 4, 0x5a3a20);
        rect(mx, top, mw, mh, 0x24302a);
        for (let y = top + 4; y < top + mh - 3; y += 5) {
          const len = mw - 16 - Math.round(hash(y, mx) * 12);
          for (let x = 0; x < len; x++) put(mx + 4 + x, y, 0xd8dccc, 0.8);
          for (let x = mw - 10; x < mw - 4; x++) put(mx + x, y, 0xf0d070, 0.9);
        }
        break;
      }
      case 'kitchen': {
        // 주방 벽 — 타일 + 후드 + 걸린 냄비
        const kx = ox + Math.round(W * 0.56), kw = Math.round(W * 0.42);
        for (let y = top + 3; y < oy + wallH - WAINSCOT; y++) for (let x = 0; x < kw; x++) {
          put(kx + x, y, (x % 8 === 0 || (y - top) % 8 === 0) ? 0xc8c4b8 : 0xe8e4d8);
        }
        rect(kx + kw * 0.36, top - 3, kw * 0.28, 9, 0x9aa4ac); rect(kx + kw * 0.32, top + 6, kw * 0.36, 3, 0x6a747c);
        for (let i = 0; i < 3; i++) {
          const px = kx + 8 + i * 15;
          rect(px + 4, top + 10, 1, 5, 0x3a3a3c); disc(px + 4, top + 19, 5, 0x4a4a4e); oval(px + 4, top + 17, 4, 1, 0x6a6a70);
        }
        break;
      }
      case 'espresso': {
        const kx = ox + Math.round(W * 0.58);
        for (let i = 0; i < 4; i++) rect(kx + i * 18, top + 6, 13, 2, 0x6a4a2a);
        for (let i = 0; i < 8; i++) {
          const cx = kx + 3 + (i % 4) * 18 + (i > 3 ? 4 : 0), cy = top + (i > 3 ? 18 : 1);
          rect(cx, cy, 6, 5, i % 2 ? 0xf0ece0 : 0xc8a070);
        }
        rect(kx + 78, top + 4, 28, 22, 0xb8bcc0); rect(kx + 81, top + 7, 22, 6, 0x3a3a3e);
        break;
      }
      case 'bottles': {
        const kx = ox + Math.round(W * 0.56), kw = Math.round(W * 0.42);
        for (const sy of [top + 4, top + 19]) {
          rect(kx, sy + 10, kw, 2, 0x3a2414);
          for (let x = 3; x < kw - 4; x += 6) {
            const col = [0x3a8a4a, 0x8a5a2a, 0xe8e0c8, 0x5a7ab0, 0xb03a3a][Math.floor(hash(x, sy) * 5)]!;
            rect(kx + x, sy, 4, 10, col); rect(kx + x + 1, sy - 3, 2, 3, tone(col, 0.7)); put(kx + x, sy + 1, tone(col, 1.3));
          }
        }
        break;
      }
      case 'window': {
        const wx = ox + 50, ww = 54, wh = room;
        rect(wx - 2, top - 2, ww + 4, wh + 4, 0x4a3a2a);
        for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) put(wx + x, top + y, hash(x, y) > 0.86 ? 0xcfe8f5 : y < wh * 0.4 ? 0xb8dcef : 0xaed4ea);
        rect(wx + ww / 2, top, 1, wh, 0x4a3a2a);
        rect(wx - 2, top + wh + 2, ww + 4, 1, 0x7a5a3a);
        break;
      }
      case 'shutter': {
        // 위판장 — 걷어 올린 셔터 두 짝(벽 위쪽 롤)
        for (const sx of [ox + 30, ox + W - 170]) {
          rect(sx, top - 4, 120, 11, 0x6a747c);
          for (let x = 0; x < 120; x++) { put(sx + x, top + 2, 0x4a545c); put(sx + x, top - 4, 0x8a949c); }
        }
        break;
      }
      case 'calendar': {
        const cx = ox + Math.round(W * 0.66), cw = 20, ch = 25;
        rect(cx, top, cw, ch, 0xf4f0e4); rect(cx, top, cw, 5, 0xc83a3a);
        for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) rect(cx + 2 + c * 3.4, top + 8 + r * 4, 2, 2, r === 2 && c === 3 ? 0xc83a3a : 0x8a8a84);
        put(cx + cw / 2, top - 1, 0x3a3a34);
        break;
      }
      case 'photo': {
        // 액자 사진 — 사람 둘(가족)
        const px = ox + Math.round(W * 0.5), pw = 24, ph = 18;
        rect(px - 2, top + 2, pw + 4, ph + 4, 0x6a4428);
        rect(px, top + 4, pw, ph, 0xa8c8d8);
        rect(px, top + 4 + ph - 5, pw, 5, 0x7aa86a);
        for (const fx of [px + 6, px + 14]) { rect(fx, top + 8, 4, 4, 0xe0b890); rect(fx - 1, top + 12, 6, 6, fx < px + 10 ? 0x5a6aa0 : 0xb05a5a); }
        break;
      }
      case 'fish_print': {
        // 어탁 — 한지에 먹으로 찍은 큰 고기
        const fx = ox + Math.round(W * 0.56), fw = 46, fh = 24;
        rect(fx - 2, top - 2, fw + 4, fh + 4, 0x6a4428);
        rect(fx, top, fw, fh, 0xf2ecdc);
        oval(fx + 21, top + 12, 14, 5.5, 0x2a2a2e);
        for (let k = 0; k < 7; k++) rect(fx + 34 + k, top + 12 - k, 1, k * 2 + 1, 0x2a2a2e);
        for (let x = 11; x < 32; x += 3) put(fx + x, top + 11 + ((x / 3) % 2), 0x5a5a60);
        put(fx + 10, top + 11, 0xf2ecdc);
        rect(fx + 4, top + fh - 4, 6, 2, 0xc83a3a);   // 낙관
        break;
      }
      case 'notice': {
        // 경매 시간 칠판 — 숫자 대신 칸만
        const nx = ox + Math.round(W * 0.36), nw = 64, nh = room;
        rect(nx - 2, top - 2, nw + 4, nh + 4, 0xd8dce0);
        rect(nx, top, nw, nh, 0x2a4a3a);
        for (let r = 0; r < 4; r++) {
          rect(nx + 4, top + 4 + r * 6, 15, 1, 0xe8ecd8);
          rect(nx + 24, top + 4 + r * 6, 32, 1, r % 2 ? 0xf0d070 : 0xe8ecd8);
        }
        break;
      }
    }
  }
}

// ── 집기 ─────────────────────────────────────────────

/** 집기 그림이 발자리(footprint) 위로 솟는 높이(px) */
const RISE: Record<FixtureArt, number> = {
  wall_shelf: 40, cooler: 46, gondola: 22, counter: 22, back_shelf: 34, stock_boxes: 22,
  table: 10, chair: 16, fish_tank: 30, plant: 32, barrel: 14, book_shelf: 40,
  rod_rack: 54, lure_wall: 40, bait_fridge: 36, display_table: 10, ice_chest: 8,
  reception: 20, partition: 40, bench: 10, exam_bed: 44, med_cabinet: 44, scale: 6, water_cooler: 32,
  crate_row: 6, podium: 26, ice_pile: 10, hand_cart: 14,
  wardrobe: 50, tv: 30, sink: 26, fridge: 50, low_table: 6, cushion: 2, futon: 12, futon_open: 2,
  bed: 14, desk: 28, sofa: 18, rug: 0, suitcase: 22, bamboo: 56, tool_wall: 42, workbench: 14,
  oil_press: 30,   // 284차 — 방앗간 압착기
  drying_rack: 30,   // 295차 — 가공장 덕장
  pen: 10,   // 366차 — 보호 칸(낮은 울타리)
  grill_table: 14, drum_table: 16, stool: 12, plastic_table: 12, plastic_stool: 12, rotary_table: 12,   // 370차 식당(구운 그림이 없을 때의 옛 그림)
};

export function fixtureRise(art: FixtureArt): number { return RISE[art]; }

/**
 * 집기 한 개를 굽는다. 텍스처 원점(0,0) = 발자리 왼쪽 위에서 `rise`만큼 위.
 * @returns 텍스처 키
 */
export function bakeFixture(scene: Phaser.Scene, L: InteriorLayout, f: FixtureDef): string {
  const key = `interior_fx_${L.key}_${f.id}`;
  if (scene.textures.exists(key)) return key;
  const w = f.fw * L.it, h = f.fh * L.it, rise = RISE[f.art];
  const g = scene.add.graphics();
  drawFixture(g, f.art, w, h, rise, L, f);
  g.generateTexture(key, w, h + rise);
  g.destroy();
  return key;
}

function drawFixture(g: Phaser.GameObjects.Graphics, art: FixtureArt, w: number, h: number, rise: number, L: InteriorLayout, f: FixtureDef): void {
  const { dot, rect } = mk(g);
  const H = h + rise;
  const goods = L.goods;
  const pick = (i: number, j: number): number => goods[Math.floor(hash(i, j, f.id.length * 977) * goods.length)]!;
  const shadow = (x: number, y: number, ww: number): void => { g.fillStyle(0x000000, 0.18); g.fillRect(x, y, ww, 4); };
  /** 진열 칸 한 줄 — 작은 상품 블록 */
  const goodsRow = (x0: number, y0: number, ww: number, hh: number, seed: number): void => {
    for (let x = x0 + 2; x < x0 + ww - 6; x += 7) {
      const ph = hh - 2 - Math.floor(hash(x, seed) * 4) * 2;
      const col = pick(x, seed);
      rect(x, y0 + hh - ph, 5, ph, col);
      rect(x, y0 + hh - ph, 5, 2, tone(col, 1.25));
    }
  };
  switch (art) {
    case 'wall_shelf':
    case 'book_shelf':
    case 'back_shelf': {
      const frame = art === 'book_shelf' ? 0x6a4428 : art === 'back_shelf' ? 0x5a5a62 : 0x8a8a84;
      rect(0, 0, w, H - 4, frame);
      rect(3, 3, w - 6, H - 10, tone(frame, 0.55));
      const shelves = Math.max(2, Math.floor((H - 10) / 16));
      const sh = Math.floor((H - 10) / shelves);
      for (let s = 0; s < shelves; s++) {
        const y = 3 + s * sh;
        if (art === 'book_shelf') {
          for (let x = 5; x < w - 8; x += 6) { const col = [0xb04a3a, 0x3a6ea5, 0x3f9e63, 0xc2913a, 0xe8e0c8][Math.floor(hash(x, s) * 5)]!; rect(x, y + 3, 4, sh - 5, col); }
        } else {
          goodsRow(4, y + 1, w - 8, sh - 4, s * 13 + (art === 'back_shelf' ? 7 : 0));
        }
        rect(3, y + sh - 3, w - 6, 3, tone(frame, 1.15));
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'cooler':
    case 'bait_fridge': {
      const body = art === 'cooler' ? 0xd8dce0 : 0xc8d8e0;
      rect(0, 0, w, H - 4, body);
      const doors = Math.max(1, Math.round(w / 48));
      const dw = Math.floor((w - 6) / doors);
      for (let d = 0; d < doors; d++) {
        const x = 3 + d * dw;
        rect(x, 4, dw - 3, H - 14, 0x8ab0c8);
        for (let s = 0; s < 4; s++) {
          const y = 6 + s * Math.floor((H - 18) / 4);
          for (let k = x + 3; k < x + dw - 8; k += 6) {
            const col = art === 'bait_fridge' ? [0x9a7a5a, 0xc0a080, 0x5a8a6a][Math.floor(hash(k, s) * 3)]! : pick(k, s + 50);
            rect(k, y + 2, 4, 7, col);
          }
          rect(x, y + 10, dw - 3, 1, 0xc8dce8);
        }
        rect(x + dw - 7, Math.round(H / 2) - 6, 2, 12, 0x5a646c);
        g.fillStyle(0xffffff, 0.18); g.fillRect(x + 2, 6, 4, H - 20);
      }
      rect(0, H - 10, w, 6, tone(body, 0.7));
      shadow(0, H - 4, w);
      break;
    }
    case 'gondola':
    case 'display_table': {
      const top = art === 'gondola' ? 0x9a9a92 : 0x6a5038;
      rect(0, 6, w, H - 10, tone(top, 0.75));
      rect(0, 0, w, Math.round(H * 0.55), top);
      if (art === 'gondola') {
        goodsRow(3, 2, w - 6, Math.round(H * 0.55) - 4, 33);
        goodsRow(3, Math.round(H * 0.55) + 2, w - 6, H - Math.round(H * 0.55) - 10, 71);
      } else {
        // 루어 · 소품 진열 — 작은 상자들
        for (let x = 6; x < w - 10; x += 12) for (let y = 4; y < Math.round(H * 0.55) - 6; y += 10) {
          rect(x, y, 9, 7, 0xe8e4d8); rect(x + 2, y + 2, 5, 3, pick(x, y));
        }
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'counter':
    case 'reception': {
      const wood = art === 'reception' ? (L.template === 'auction' ? 0x6a747c : 0xe8ece6) : (L.template === 'food' ? 0x7a4e2c : 0x9a9a92);
      const topC = art === 'reception' ? (L.template === 'auction' ? 0x9aa6ae : 0x8ac4a8) : (L.template === 'food' ? 0xb88a5a : 0xd8d4c8);
      rect(0, 0, w, H - 4, tone(wood, 0.8));
      rect(0, 0, w, Math.min(H - 8, rise + 10), topC);
      rect(0, Math.min(H - 8, rise + 10), w, 2, tone(topC, 0.7));
      for (let x = 4; x < w - 4; x += 12) for (let y = rise + 14; y < H - 6; y += 2) dot(x, y, tone(wood, 0.65));
      if (L.template !== 'food' && art === 'counter') {
        // 계산기(포스) — 계산대 위쪽
        const cx = Math.round(w / 2) - 10, cy = 4;
        rect(cx, cy, 20, 12, 0x2a2e34); rect(cx + 2, cy + 2, 16, 5, 0x6ad0a0);
      }
      if (art === 'reception' && L.template === 'auction') {
        // 위판 창구 — 유리 칸막이 + 서류 칸
        for (let x = 0; x < w; x += 2) dot(x, 0, 0xd8e8f0);
        for (let k = 8; k < w - 8; k += 30) rect(k, 4, 18, 8, 0xf0ece0);
      }
      if (art === 'reception' && L.template === 'clinic') {
        rect(10, 4, 16, 10, 0x2a2e34); rect(12, 6, 12, 5, 0x9ad8f0);
        rect(w - 30, 5, 18, 8, 0xf4f4f0);
      }
      if (L.template === 'food' && art === 'counter' && w > L.it) {
        for (let k = 10; k < w - 10; k += 40) { g.fillStyle(0xf0ece0, 1); g.fillCircle(k + 8, 8, 6); rect(k + 4, 6, 8, 3, pick(k, 3)); }
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'stock_boxes': {
      for (let i = 0; i < Math.floor(w / 22); i++) {
        const x = 2 + i * 22, bh = 18 + Math.floor(hash(i, 4) * 3) * 6;
        rect(x, H - 4 - bh, 20, bh, 0xc09a62);
        rect(x, H - 4 - bh, 20, 3, 0xd8b47a);
        rect(x + 8, H - 4 - bh, 4, bh, 0xa8844e);
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'table': {
      const wood = L.floor === 'dark_wood' ? 0x8a5a34 : 0xc8986a;
      rect(2, 0, w - 4, h - 8, wood);
      rect(2, 0, w - 4, 3, tone(wood, 1.15));
      rect(2, h - 10, w - 4, 4, tone(wood, 0.7));
      rect(6, h - 6, 4, 6 + rise - 4, tone(wood, 0.55)); rect(w - 10, h - 6, 4, 6 + rise - 4, tone(wood, 0.55));
      // 물컵 · 수저통
      g.fillStyle(0xd8eef8, 0.9); g.fillCircle(14, 12, 4);
      rect(w - 22, 6, 8, 10, 0x8a6a4a);
      shadow(4, H - 4, w - 8);
      break;
    }
    case 'chair': {
      const wood = L.floor === 'dark_wood' ? 0x6a4428 : 0xa87a4a;
      rect(8, rise, w - 16, h - 18, wood);
      rect(8, rise, w - 16, 3, tone(wood, 1.2));
      rect(10, rise + h - 18, 4, 12, tone(wood, 0.6)); rect(w - 14, rise + h - 18, 4, 12, tone(wood, 0.6));
      // 등받이(아래쪽 — 위를 보고 앉는다)
      rect(8, rise + h - 22, w - 16, 6, tone(wood, 0.8));
      shadow(8, H - 4, w - 16);
      break;
    }
    case 'bench': {
      const seat = 0x5a8ab0;
      rect(2, 0, w - 4, 8, tone(seat, 0.75));
      rect(2, 8, w - 4, h - 14, seat);
      for (let x = 4; x < w - 4; x += Math.round(L.it)) rect(x + L.it - 6, 8, 2, h - 14, tone(seat, 0.7));
      rect(6, h - 6, 4, 6 + rise - 6, 0x6a6a70); rect(w - 10, h - 6, 4, 6 + rise - 6, 0x6a6a70);
      shadow(2, H - 4, w - 4);
      break;
    }
    case 'fish_tank': {
      rect(0, 0, w, H - 4, 0x3a4a54);
      rect(3, 3, w - 6, H - 16, 0x2a7aa8);
      for (let y = 3; y < H - 13; y += 2) for (let x = 3; x < w - 3; x += 2) if (hash(x, y) > 0.92) dot(x, y, 0x5ab0d8);
      for (let i = 0; i < Math.floor(w / 26); i++) {
        const fx = 10 + i * 26 + Math.floor(hash(i, 2) * 8), fy = 10 + Math.floor(hash(i, 6) * (H - 34));
        rect(fx, fy, 12, 4, 0xc8b490); rect(fx - 3, fy - 1, 3, 6, 0xb09a7a); dot(fx + 10, fy, 0x1a1a1a);
      }
      rect(3, H - 14, w - 6, 4, 0xd8c8a0);
      g.fillStyle(0xffffff, 0.14); g.fillRect(6, 4, 4, H - 20);
      shadow(0, H - 4, w);
      break;
    }
    case 'plant': {
      rect(w / 2 - 10, H - 20, 20, 16, 0xb0603a); rect(w / 2 - 12, H - 22, 24, 4, 0xc8784a);
      for (let i = 0; i < 26; i++) {
        const a = hash(i, 1) * Math.PI * 2, r = 4 + hash(i, 2) * 14;
        rect(Math.round(w / 2 + Math.cos(a) * r) - 2, Math.round(H - 30 - Math.abs(Math.sin(a)) * r * 1.2), 5, 4, i % 3 ? 0x3a8a4a : 0x5aa85a);
      }
      shadow(w / 2 - 12, H - 4, 24);
      break;
    }
    case 'barrel': {
      rect(6, 0, w - 12, H - 4, 0x8a5a2c);
      for (let x = 6; x < w - 6; x += 8) rect(x, 0, 2, H - 4, 0x6a4220);
      rect(4, 4, w - 8, 4, 0x4a4a4e); rect(4, H - 14, w - 8, 4, 0x4a4a4e);
      g.fillStyle(0xa8743e, 1); g.fillEllipse(w / 2, 4, w - 14, 8);
      shadow(6, H - 4, w - 12);
      break;
    }
    case 'rod_rack': {
      rect(0, H - 14, w, 10, 0x5a3a20);
      rect(0, 6, w, 4, 0x5a3a20);
      for (let x = 8; x < w - 6; x += 9) {
        const col = [0x2a2e3a, 0x8a2a2a, 0x2a5a8a, 0x3a3a3a, 0x6a6a2a][Math.floor(hash(x, 1) * 5)]!;
        rect(x, 0, 2, H - 14, col);
        rect(x - 1, H - 26, 4, 8, 0x1a1a1e);
        rect(x + 2, H - 28, 4, 5, 0x9aa4ac);   // 릴 시트
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'lure_wall': {
      rect(0, 0, w, H - 4, 0xd8c8a8);
      for (let y = 4; y < H - 8; y += 6) for (let x = 4; x < w - 4; x += 6) dot(x, y, 0xa8987a);
      for (let y = 6; y < H - 14; y += 12) for (let x = 6; x < w - 10; x += 12) {
        rect(x + 2, y, 2, 3, 0x6a6a6a);
        rect(x, y + 3, 7, 6, 0xf0f0ea); rect(x + 1, y + 4, 5, 4, pick(x, y));
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'ice_chest': {
      rect(2, rise, w - 4, h - 8, 0x3a8ad0);
      rect(2, rise, w - 4, 10, 0xe8eef2);
      rect(w / 2 - 6, rise + 3, 12, 4, 0x9aa4ac);
      shadow(2, H - 4, w - 4);
      break;
    }
    case 'partition': {
      rect(w / 2 - 6, 0, 12, H - 4, 0xc8ccc8);
      for (let y = 4; y < H - 8; y += 6) dot(w / 2 - 2, y, 0xa8aca8);
      rect(w / 2 - 8, H - 10, 16, 6, 0x8a8e8a);
      shadow(w / 2 - 8, H - 4, 16);
      break;
    }
    case 'exam_bed': {
      // 커튼 레일 + 반쯤 친 커튼 + 침대
      rect(0, 0, w, 3, 0x9aa4ac);
      for (let x = 0; x < Math.round(w * 0.35); x += 4) rect(x, 3, 3, H - 30, x % 8 ? 0xb8e0d0 : 0xa0d0be);
      rect(Math.round(w * 0.25), rise + 4, Math.round(w * 0.72), h - 14, 0xe8ecef);
      rect(Math.round(w * 0.25), rise + 4, 18, h - 14, 0xf8f8f8);
      rect(Math.round(w * 0.25), rise + h - 12, Math.round(w * 0.72), 4, 0x8a9aa4);
      shadow(Math.round(w * 0.25), H - 4, Math.round(w * 0.72));
      break;
    }
    case 'med_cabinet': {
      rect(0, 0, w, H - 4, 0xf0f2ee);
      rect(3, 3, w - 6, H - 14, 0xc8dce4);
      const shelves = 3, sh = Math.floor((H - 16) / shelves);
      for (let s = 0; s < shelves; s++) {
        for (let x = 6; x < w - 8; x += 7) {
          const col = pick(x, s + 9);
          rect(x, 5 + s * sh + 4, 5, sh - 6, col);
          rect(x + 1, 5 + s * sh + 2, 3, 2, 0xffffff);
        }
        rect(3, 3 + (s + 1) * sh, w - 6, 2, 0xa8b8c0);
      }
      // 초록 십자
      rect(w - 18, 6, 10, 2, 0x3aaa6a); rect(w - 14, 2, 2, 10, 0x3aaa6a);
      shadow(0, H - 4, w);
      break;
    }
    case 'scale': {
      rect(4, rise, w - 8, h - 10, 0x9aa4ac);
      rect(8, rise + 4, w - 16, h - 18, 0xd8dce0);
      rect(w / 2 - 6, rise + 6, 12, 6, 0x2a2e34);
      shadow(4, H - 4, w - 8);
      break;
    }
    case 'water_cooler': {
      rect(w / 2 - 10, 12, 20, H - 16, 0xe8ecef);
      g.fillStyle(0x7ac8f0, 0.85); g.fillRoundedRect(w / 2 - 9, 0, 18, 18, 4);
      rect(w / 2 - 4, 26, 8, 4, 0x3a8ad0);
      shadow(w / 2 - 10, H - 4, 20);
      break;
    }
    case 'crate_row': {
      // 고기 상자(파랑 · 빨강 바구니) + 얼음 + 고기
      const n = Math.max(1, Math.floor(w / 36));
      const cw = Math.floor(w / n);
      for (let i = 0; i < n; i++) {
        const x = i * cw + 2, col = i % 3 === 1 ? 0xc84a3a : 0x3a7ad0;
        rect(x, rise + 4, cw - 4, h - 10, col);
        rect(x + 3, rise + 6, cw - 10, h - 16, 0xdde8ee);
        for (let k = 0; k < 2; k++) {
          const fx = x + 6 + k * 12, fy = rise + 10 + k * 6;
          rect(fx, fy, 14, 5, k ? 0x8a9aa8 : 0xb8a888); dot(fx + 12, fy + 1, 0x1a1a1a);
        }
        for (let y = rise + 4; y < rise + h - 6; y += 4) dot(x, y, tone(col, 0.7));
      }
      shadow(0, H - 4, w);
      break;
    }
    case 'podium': {
      // 경매대 — 낮은 단 + 앞쪽 교탁(경매사의 다리를 가린다)
      rect(0, rise + 10, w, h - 14, 0x5a646c);
      rect(0, rise + 10, w, 4, 0x7a848c);
      for (let x = 4; x < w; x += 10) rect(x, rise + 16, 2, h - 22, 0x48525a);
      const lx = Math.round(w * 0.3), lw = Math.round(w * 0.4);
      rect(lx, Math.round(rise + h * 0.45), lw, Math.round(h * 0.55) - 4, 0x3a4a5a);
      rect(lx - 2, Math.round(rise + h * 0.45), lw + 4, 5, 0x5a6a7a);
      rect(lx + lw / 2 - 6, Math.round(rise + h * 0.45) + 10, 12, 8, tone(L.accent, 1.2));
      shadow(0, H - 4, w);
      break;
    }
    case 'ice_pile': {
      for (let i = 0; i < 40; i++) {
        const x = Math.round(hash(i, 1) * (w - 10)), y = rise - 6 + Math.round(hash(i, 2) * (h - 4));
        rect(x, y, 8, 6, hash(i, 3) > 0.5 ? 0xe8f4fa : 0xc8e2f0);
        dot(x + 2, y + 1, 0xffffff);
      }
      shadow(0, H - 4, w);
      break;
    }
    // ── 216차 — 집 · 공방 · 민박 ──
    case 'wardrobe': {
      // 할머니 집 = 자개장(검은 옻칠 + 자개 점) · 나머지 = 원목 옷장 · 이불장
      const lacquer = L.key === 'home_okseon';
      const body = lacquer ? 0x2a1a14 : 0xb08a5a;
      rect(0, 0, w, H - 4, body);
      rect(0, 0, w, 4, tone(body, 1.4));
      const doors = Math.max(2, Math.round(w / 24));
      const dw = Math.floor(w / doors);
      for (let d = 0; d < doors; d++) {
        const x = d * dw;
        rect(x + 2, 6, dw - 4, H - 16, tone(body, lacquer ? 1.25 : 1.08));
        rect(x + (d % 2 ? 4 : dw - 7), Math.round(H / 2) - 4, 3, 8, lacquer ? 0xd8b45a : 0x6a4a2a);
        if (lacquer) {
          // 자개 — 학 · 구름 대신 무지갯빛 점
          for (let k = 0; k < 9; k++) {
            const px = x + 5 + Math.floor(hash(k, d, 77) * (dw - 12)), py = 10 + Math.floor(hash(k, d, 91) * (H - 30));
            dot(px, py, [0xe8f0f8, 0xc8e0f0, 0xf0e0f0, 0xd8f0e0][k % 4]!, 0.9);
          }
        }
      }
      rect(0, H - 10, w, 6, tone(body, 0.7));
      shadow(0, H - 4, w);
      break;
    }
    case 'tv': {
      // 낮은 받침장 + 화면
      rect(2, rise + 4, w - 4, h - 10, 0x6a4a30);
      rect(2, rise + 4, w - 4, 3, 0x8a6a48);
      for (let x = 8; x < w - 8; x += Math.max(16, Math.round(w / 3))) rect(x, rise + 12, 2, h - 20, 0x4a3220);
      const sw = Math.min(w - 12, 72), sx = Math.round((w - sw) / 2);
      rect(sx, 2, sw, rise + 2, 0x1a1a1e);
      rect(sx + 3, 5, sw - 6, rise - 4, 0x2a3a4a);
      g.fillStyle(0x7ab0d8, 0.25); g.fillRect(sx + 5, 7, Math.round(sw * 0.35), 4);
      rect(Math.round(w / 2) - 6, rise + 2, 12, 3, 0x2a2a2e);
      shadow(2, H - 4, w - 4);
      break;
    }
    case 'sink': {
      // 개수대 — 상판 · 개수구 · 수전 · 아래 문짝
      rect(0, rise, w, h - 4, 0xe8e2d4);
      rect(0, rise, w, 12, 0xc8ccd0);
      rect(6, rise + 2, Math.min(w - 12, 32), 8, 0x8a949c);
      rect(10, rise - 10, 3, 12, 0x9aa4ac); rect(10, rise - 10, 10, 3, 0x9aa4ac);
      const doors = Math.max(1, Math.round(w / 48));
      for (let d = 0; d < doors; d++) {
        const dw = Math.floor(w / doors);
        rect(d * dw + 3, rise + 15, dw - 6, h - 22, 0xf4f0e6);
        rect(d * dw + dw / 2 - 1, rise + 18, 2, 6, 0x8a8a84);
      }
      // 벽 선반의 그릇
      rect(2, 0, w - 4, 3, 0x8a6a48);
      for (let x = 6; x < w - 8; x += 10) { g.fillStyle(x % 20 ? 0xf0ece0 : 0x6a9ac8, 1); g.fillEllipse(x + 3, -2 + 2, 8, 5); }
      shadow(0, H - 4, w);
      break;
    }
    case 'fridge': {
      rect(4, 0, w - 8, H - 4, 0xeef0f0);
      rect(4, Math.round(H * 0.38), w - 8, 2, 0xb8bcc0);
      rect(w - 12, 8, 3, 12, 0x9aa4ac); rect(w - 12, Math.round(H * 0.38) + 8, 3, 14, 0x9aa4ac);
      g.fillStyle(0xffffff, 0.4); g.fillRect(7, 4, 3, H - 12);
      // 자석 메모
      rect(10, 10, 8, 8, 0xf0d070); rect(12, Math.round(H * 0.5), 6, 6, 0xd06a6a);
      shadow(4, H - 4, w - 8);
      break;
    }
    case 'low_table': {
      // 밥상 · 거실 탁자 — 낮은 상 + 그릇
      const wood = L.floor === 'ondol' ? 0x8a5a2c : 0x6a4428;
      rect(2, rise, w - 4, h - 14, wood);
      rect(2, rise, w - 4, 3, tone(wood, 1.3));
      rect(2, rise + h - 16, w - 4, 3, tone(wood, 0.7));
      rect(6, rise + h - 14, 4, 8, tone(wood, 0.6)); rect(w - 10, rise + h - 14, 4, 8, tone(wood, 0.6));
      const n = Math.max(2, Math.floor(w / 26));
      for (let i = 0; i < n; i++) {
        const cx = Math.round((w / (n + 1)) * (i + 1));
        g.fillStyle(0xf4f0e4, 1); g.fillEllipse(cx, rise + 12, 14, 9);
        g.fillStyle([0xc84a3a, 0xe8d8b0, 0x6aa86a, 0xd8a050][i % 4]!, 1); g.fillEllipse(cx, rise + 11, 9, 5);
      }
      shadow(4, H - 4, w - 8);
      break;
    }
    case 'cushion': {
      // 방석 — 상 앞에 나란히
      const n = Math.max(1, f.fw);
      const cw = Math.floor(w / n);
      for (let i = 0; i < n; i++) {
        const col = [0xb04a4a, 0x4a6aa8][i % 2]!;
        g.fillStyle(tone(col, 0.7), 1); g.fillRoundedRect(i * cw + 8, rise + 8, cw - 16, h - 18, 6);
        g.fillStyle(col, 1); g.fillRoundedRect(i * cw + 8, rise + 6, cw - 16, h - 22, 6);
        dot(i * cw + cw / 2 - 1, rise + 6 + (h - 22) / 2 - 1, 0xf0d070);
      }
      break;
    }
    case 'futon': {
      // 개어 둔 이불 — 색 다른 겹
      const cols = [0xc85a6a, 0xe8d8b0, 0x5a8ac8, 0xd8a050];
      for (let i = 0; i < 4; i++) {
        const y = rise + h - 12 - i * 8;
        rect(4, y, w - 8, 8, cols[i]!);
        rect(4, y, w - 8, 2, tone(cols[i]!, 1.2));
      }
      shadow(4, H - 4, w - 8);
      break;
    }
    case 'futon_open':
    case 'bed': {
      // 펴 둔 이불(바닥) · 침대(나무 틀) — 베개는 위쪽
      const bedFrame = art === 'bed';
      if (bedFrame) { rect(0, 0, w, H - 4, 0x8a5a34); rect(0, 0, w, 10, 0x6a4428); }
      const ix = bedFrame ? 4 : 2, iy = bedFrame ? 10 : rise + 2, iw = w - ix * 2, ih = H - iy - (bedFrame ? 8 : 6);
      rect(ix, iy, iw, ih, 0xf4f0e6);
      rect(ix + 6, iy + 4, iw - 12, 14, 0xffffff);
      rect(ix + 6, iy + 16, iw - 12, 2, 0xd8d4c8);
      const quilt = L.key.includes('saebyeok') ? 0xe8a0b8 : L.key.includes('hyeonsu') ? 0x4a6a8a : 0xc85a6a;
      rect(ix, iy + Math.round(ih * 0.38), iw, Math.round(ih * 0.62), quilt);
      rect(ix, iy + Math.round(ih * 0.38), iw, 4, tone(quilt, 1.25));
      for (let y = iy + Math.round(ih * 0.38) + 10; y < iy + ih - 4; y += 10) for (let x = ix + 4; x < ix + iw - 4; x += 10) dot(x, y, tone(quilt, 0.8));
      if (bedFrame) shadow(0, H - 4, w);
      break;
    }
    case 'desk': {
      rect(0, rise, w, h - 6, 0xa8804e);
      rect(0, rise, w, 4, 0xc49a62);
      rect(w - 26, rise + 8, 22, h - 16, 0x8a6a40);
      for (let k = 0; k < 2; k++) rect(w - 18, rise + 12 + k * 12, 8, 2, 0x5a4428);
      rect(4, rise + h - 10, 4, 6, 0x6a5030);
      // 모니터 · 스탠드
      rect(10, 4, 34, rise - 2, 0x1e2226); rect(13, 7, 28, rise - 10, 0x3a5a7a);
      rect(25, rise - 2, 4, 6, 0x2a2e34);
      rect(w - 20, 6, 3, rise - 2, 0x4a4a4e); rect(w - 26, 4, 14, 6, 0xf0d070);
      shadow(0, H - 4, w);
      break;
    }
    case 'sofa': {
      // 소파 — 위(텔레비전)를 보고 앉는다. 등받이는 아래쪽
      const c = 0x7a4a3a;
      rect(0, rise, w, h - 6, tone(c, 0.8));
      rect(6, rise + 2, w - 12, h - 22, c);
      const seats = Math.max(1, f.fw);
      for (let i = 1; i < seats; i++) rect(Math.round((w / seats) * i) - 1, rise + 2, 2, h - 22, tone(c, 0.65));
      rect(0, rise + h - 22, w, 16, tone(c, 0.7));
      rect(0, rise - 4, 8, h - 6, tone(c, 0.9)); rect(w - 8, rise - 4, 8, h - 6, tone(c, 0.9));
      shadow(0, H - 4, w);
      break;
    }
    case 'rug': {
      const base = L.key.includes('saebyeok') ? 0xd8b0c0 : 0x6a8aa8;
      for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x += 2) {
        const edge = x < 10 || x > w - 12 || y < 10 || y > h - 12;
        dot(x, y, edge ? tone(base, 0.75) : ((x + y) / 2) % 8 < 2 ? tone(base, 1.12) : base, 0.95);
      }
      break;
    }
    case 'suitcase': {
      rect(10, 4, w - 20, H - 10, 0x3a8a9a);
      rect(10, 4, w - 20, 4, 0x5aaaba);
      for (let x = 14; x < w - 12; x += 6) rect(x, 10, 2, H - 20, 0x2a6a7a);
      rect(w / 2 - 6, 0, 12, 4, 0x2a2a2e);
      g.fillStyle(0x1a1a1e, 1); g.fillCircle(14, H - 6, 3); g.fillCircle(w - 14, H - 6, 3);
      rect(14, Math.round(H / 2), 8, 6, 0xf0d070);   // 여행 스티커
      break;
    }
    case 'bamboo': {
      // 벽에 기대 세운 대나무 — 마디 · 굵기 제각각
      for (let x = 4; x < w - 4; x += 7) {
        const top = Math.floor(hash(x, 3) * 14);
        const col = hash(x, 5) > 0.5 ? 0xc8b46a : 0xa8b05a;
        rect(x, top, 4, H - 6 - top, col);
        rect(x + 3, top, 1, H - 6 - top, tone(col, 0.75));
        for (let y = top + 10; y < H - 10; y += 14 + Math.floor(hash(x, y) * 6)) rect(x - 1, y, 6, 2, tone(col, 0.65));
      }
      rect(0, H - 10, w, 6, 0x6a4428);
      shadow(0, H - 4, w);
      break;
    }
    case 'tool_wall': {
      // 연장 벽 — 타공판에 톱 · 칼 · 줄 · 클램프
      rect(0, 0, w, H - 8, 0xc8a878);
      for (let y = 4; y < H - 10; y += 6) for (let x = 4; x < w - 4; x += 6) dot(x, y, 0xa08860);
      const tools = Math.floor(w / 18);
      for (let i = 0; i < tools; i++) {
        const x = 6 + i * 18, kind = i % 4;
        if (kind === 0) { rect(x, 6, 4, 10, 0x6a4428); rect(x - 2, 16, 8, 20, 0xb8c0c8); }
        else if (kind === 1) { rect(x + 2, 6, 3, 12, 0x3a2a1a); rect(x + 1, 18, 5, 18, 0xd8dce0); }
        else if (kind === 2) { rect(x, 8, 10, 4, 0x8a8a90); rect(x + 4, 12, 2, 22, 0x8a8a90); }
        else { rect(x, 8, 10, 3, 0xc84a3a); rect(x, 8, 3, 18, 0xc84a3a); rect(x, 24, 10, 3, 0xc84a3a); }
      }
      rect(0, H - 10, w, 6, 0x6a4428);
      shadow(0, H - 4, w);
      break;
    }
    case 'workbench': {
      // 작업대 — 두꺼운 상판 · 바이스 · 깎던 대 · 대팻밥
      rect(0, rise, w, h - 6, 0x7a5232);
      rect(0, 0, w, rise + 12, 0xa8784a);
      rect(0, rise + 10, w, 3, 0x6a4428);
      rect(8, 2, 14, 8, 0x5a5a62); rect(10, 0, 10, 3, 0x7a7a82);   // 바이스
      rect(20, 4, w - 40, 3, 0xc8b46a);                              // 깎던 대
      for (let i = 0; i < 16; i++) dot(24 + Math.floor(hash(i, 2) * (w - 50)), 8 + Math.floor(hash(i, 4) * 10), 0xe8d8a8);   // 대팻밥
      rect(w - 30, 6, 16, 4, 0x3a2a1a);                              // 칼
      rect(4, rise + 14, 4, h - 22, 0x5a3a20); rect(w - 8, rise + 14, 4, h - 22, 0x5a3a20);
      shadow(0, H - 4, w);
      break;
    }
    case 'drying_rack': {
      // 295차 — 지역 가공장 덕장: 나무 기둥 · 가로대에 반으로 가른 생선 여섯 · 아래 소쿠리
      rect(2, rise + 2, 4, h - 6, 0x6a4a2a); rect(w - 6, rise + 2, 4, h - 6, 0x6a4a2a);   // 기둥
      rect(2, rise + 4, w - 4, 3, 0x8a6a3a); rect(2, rise + 16, w - 4, 2, 0x8a6a3a);        // 가로대
      for (let i = 0; i < 6; i++) {
        const x = 8 + i * Math.floor((w - 16) / 6);
        rect(x, rise + 7, 6, 12, 0xd8b090); rect(x + 1, rise + 8, 4, 10, 0xc89070); dot(x + 3, rise + 9, 0x6a3a2a);   // 걸린 생선
      }
      rect(10, H - 11, w - 20, 6, 0xb89a6a); rect(12, H - 13, w - 24, 2, 0xd8c08a);        // 소쿠리
      shadow(0, H - 4, w);
      break;
    }
    case 'pen': {
      // 366차 — 동물병원 보호 칸: 깔개 · 물그릇 · 낮은 철망 울타리(앞은 낮게 — 안의 아이가 보인다)
      rect(2, rise + 2, w - 4, h - 4, 0xc8b898); rect(6, rise + 6, w - 12, h - 12, 0xd86a8a);
      rect(w - 14, H - 14, 8, 4, 0x9aa4ac);
      for (let x = 2; x < w - 2; x += 4) rect(x, rise - 6, 1, 10, 0xb4bac2);
      rect(2, rise - 7, w - 4, 2, 0x8a949c); rect(2, H - 8, w - 4, 2, 0x8a949c);
      for (let y = rise - 6; y < H - 8; y += 4) { rect(1, y, 2, 1, 0xb4bac2); rect(w - 3, y, 2, 1, 0xb4bac2); }
      shadow(0, H - 4, w);
      break;
    }
    case 'oil_press': {
      // 284차 — 방앗간 압착기: 깨 자루 · 볶는 솥 · 압착 기둥 · 기름 받는 병
      rect(2, rise + 4, 18, h - 10, 0xc8b48a); rect(4, rise + 2, 14, 4, 0xa8946a);           // 깨 자루
      for (let i = 0; i < 8; i++) dot(6 + Math.floor(hash(i, 7) * 10), rise + 6 + Math.floor(hash(i, 9) * (h - 18)), 0x8a7a5a);
      rect(24, rise + 6, 30, h - 12, 0x4a5a52); rect(26, rise + 8, 26, 6, 0x2a2e30);         // 볶음 솥(검은 솥)
      rect(28, rise + 9, 22, 3, 0xb8862a);                                                     // 볶는 깨
      rect(58, 0, w - 76, H - 8, 0x5a7a6a); rect(60, 2, w - 80, 6, 0x7a9a8a);                 // 압착기 몸통
      rect(58 + (w - 76) / 2 - 3, 8, 6, H - 22, 0x3a4a44);                                     // 압착 기둥(나사)
      for (let y = 10; y < H - 16; y += 4) rect(58 + (w - 76) / 2 - 3, y, 6, 1, 0x8aa89a);
      rect(w - 20, rise + 4, 6, 3, 0x3a4a44);                                                  // 기름 나오는 꼭지
      rect(w - 18, rise + 7, 2, 4, 0xe8b040);                                                  // 떨어지는 기름
      rect(w - 22, rise + 12, 10, h - 18, 0xd8a040); rect(w - 20, rise + 10, 6, 3, 0xc8402a); // 받는 병 · 빨간 마개
      shadow(0, H - 4, w);
      break;
    }
    case 'hand_cart': {
      rect(4, rise, w - 8, h - 14, 0x3a7ad0);
      rect(4, rise, w - 8, 3, 0x5a9ae8);
      rect(w - 8, rise - 12, 3, 14, 0x6a6a70);
      g.fillStyle(0x1a1a1e, 1); g.fillCircle(10, H - 8, 4); g.fillCircle(w - 10, H - 8, 4);
      shadow(4, H - 4, w - 8);
      break;
    }
  }
}
