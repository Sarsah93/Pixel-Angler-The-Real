/**
 * @file ChumMixArt.ts
 * @description 407 — 밑밥 품질 탭 그림을 1px로(통 · 재료 더미 · 물 · 반죽 · 바가지 · 주걱 · 손 · 쥐어 보기 · 그림 칸 · 재료 그림).
 *
 * 옛 탭은 벡터 도형(타원 · 1.5px 선 · 회전한 봉투 · 64px 그림을 36px로 줄인 재료 칸)이라 화면 한 칸이 그림 한 칸이 아니었다(사용자 지적).
 * 여기서는 해루질 놀이판(379 `ForageBoardArt`)과 같은 1px 버퍼(`Pix`)에 직접 칠해 화면에 1배로 깐다.
 *  - 통 안 그림은 상태(재료 · 물 · 섞인 정도 · 치댄 횟수 · 크릴 으깸)가 바뀔 때만 다시 칠한다(캔버스 한 장을 덮어쓴다).
 *  - 반죽 겉모습이 점도를 말한다 — 되면 부슬부슬 틈 · 알맞으면 찰진 덩이 · 질면 번들거리며 퍼짐(글자 대신 그림 — R15).
 */
import Phaser from 'phaser';
import { Pix, mix, bright, makeNoise, fbm } from './ForageBoardArt.js';

// ─────────────────────────────────────────────
// 공통
// ─────────────────────────────────────────────

/** 버퍼를 캔버스 텍스처로(있으면 덮어쓴다) */
function bake(scene: Phaser.Scene, key: string, p: Pix): string {
  let tex = scene.textures.exists(key) ? (scene.textures.get(key) as Phaser.Textures.CanvasTexture) : null;
  if (tex && (tex.width !== p.w || tex.height !== p.h)) { scene.textures.remove(key); tex = null; }
  if (!tex) tex = scene.textures.createCanvas(key, p.w, p.h);
  if (!tex) return key;
  const ctx = tex.getContext();
  const img = ctx.createImageData(p.w, p.h);
  img.data.set(p.d);
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** 결정적 난수(시드 · 순번) */
function hash01(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** 1px 바깥 테(투명 옆 칸) */
function outline(p: Pix, col: number): void {
  const d = p.d, w = p.w, h = p.h;
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3]! > 0;
  const marks: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (solid(x, y)) continue;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) marks.push(x, y);
  }
  for (let i = 0; i < marks.length; i += 2) p.put(marks[i]!, marks[i + 1]!, col);
}

const INK = 0x2c2a36;

// ─────────────────────────────────────────────
// 통 — 바깥 그림(크기 = 패널의 통 자리)
// ─────────────────────────────────────────────

/** 재료 종류별 색(가루 · 크릴 · 낟알) — 아이템 id로 더 갈린다 */
export type ChumArtKind = 'powder' | 'krill' | 'grain';

/** 재료 하나의 그림 갈래(아이템 id로) */
export function chumArtStyle(itemId: string | undefined, kind: ChumArtKind): 'powder' | 'heavy' | 'bread' | 'mix' | 'krill' | 'apmac' | 'corn' | 'grain' {
  const id = (itemId ?? '').split('#')[0]!.split('@')[0]!;
  if (id === 'inv_chum_powder_heavy') return 'heavy';
  if (id === 'inv_chum_bread') return 'bread';
  if (id === 'inv_chum') return 'mix';
  if (id === 'inv_chum_corn' || id.includes('corn')) return 'corn';
  if (id === 'inv_chum_apmac') return 'apmac';
  if (kind === 'krill') return 'krill';
  if (kind === 'grain') return 'grain';
  return 'powder';
}

const STYLE_COL: Record<ReturnType<typeof chumArtStyle>, number> = {
  powder: 0xa8583a, heavy: 0x5a4a44, bread: 0xd8c49a, mix: 0xb86a5a,
  krill: 0xe8a094, apmac: 0xc8a46a, corn: 0xe0b838, grain: 0xc0a070,
};

/** 통 안 상태 */
export interface ChumTubArtState {
  ingredients: { kind: ChumArtKind; itemId?: string }[];
  /** 물 양 0 ~ 5 */
  water: number;
  mixed: boolean;
  /** 섞는 중 0 ~ 1(섞기 전 원 그리기) */
  stir: number;
  /** 치댄 정도 0 ~ 1 */
  knead: number;
  /** 크릴 으깸 0 ~ 1 */
  crush: number;
  /** 치대며 누른 자국(통 안 좌표 · 0 ~ 1 깊이) */
  dents: { x: number; y: number; k: number }[];
}

/** 재료 더미 자리(통 안 좌표 — 크릴 누르기 판정과 같은 값) */
export function chumPileSpot(idx: number, w: number, h: number): { x: number; y: number } {
  return { x: 70 + hash01(idx, 1) * (w - 140), y: 58 + hash01(idx, 2) * (h - 116) };
}

/** 크릴 덩이 크기(으깬 만큼 줄어든다) */
export function krillBlockSize(crush: number): { w: number; h: number } {
  const k = 1 - 0.55 * Math.max(0, Math.min(1, crush));
  return { w: Math.round(60 * k), h: Math.round(42 * k) };
}

/** 둥근 모서리 사각형 안인가 */
function inRound(x: number, y: number, w: number, h: number, r: number): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const cx = x < r ? r : x > w - 1 - r ? w - 1 - r : x;
  const cy = y < r ? r : y > h - 1 - r ? h - 1 - r : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** 빈 통(위에서 비스듬히 본 사각 플라스틱 밑밥통 — 테 · 안쪽 벽 · 바닥 금형 줄) */
function paintTubShell(p: Pix): void {
  const w = p.w, h = p.h, n = makeNoise(77);
  const RIM = 0x8fb3c8, RIM_HI = 0xc6dce8, RIM_LO = 0x5f8299, WALL = 0x7a9cb2, FLOOR = 0xc8d4d8;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inRound(x, y, w, h, 18)) continue;
    const inner = inRound(x - 12, y - 12, w - 24, h - 24, 12);
    if (!inner) {
      // 테 — 위 · 왼쪽 빛, 아래 · 오른쪽 그늘
      const t = (x / w) * 0.4 + (y / h) * 0.6;
      let c = mix(RIM_HI, RIM_LO, t);
      if (!inRound(x - 1, y - 1, w - 2, h - 2, 17)) c = RIM_LO;
      if (inRound(x - 11, y - 11, w - 22, h - 22, 13) && !inner) c = bright(RIM, 0.82);
      p.put(x, y, c);
      continue;
    }
    // 안쪽 벽(위 · 왼쪽 벽이 보인다 — 아래로 갈수록 바닥)
    const wallTop = y < 22, wallLeft = x < 20, wallRight = x > w - 21, wallBot = y > h - 19;
    if (wallTop || wallLeft || wallRight || wallBot) {
      const k = wallTop ? 0.8 + (y - 12) / 10 * 0.12 : wallLeft ? 0.9 : wallRight ? 0.74 : 0.7;
      p.put(x, y, bright(WALL, k + (n(x * 0.3, y * 0.3) - 0.5) * 0.04));
      continue;
    }
    // 바닥 — 아주 옅은 얼룩 · 금형 가로줄
    let c = bright(FLOOR, 0.96 + (fbm(n, x * 0.05, y * 0.05, 3) - 0.5) * 0.08);
    if ((y - 22) % 48 === 0) c = bright(c, 0.95);
    p.put(x, y, c);
  }
  // 손잡이 홈(양 옆 테에 어두운 구멍)
  for (const sx of [3, w - 9]) for (let y = (h >> 1) - 14; y < (h >> 1) + 14; y++) for (let x = sx; x < sx + 6; x++) p.put(x, y, 0x3a5466);
  outline(p, INK);
}

/** 가루 더미(높이장 · 위 왼쪽 빛 · 알갱이 결) */
function powderHeap(p: Pix, cx: number, cy: number, rx: number, ry: number, col: number, seed: number, wet: number): void {
  const n = makeNoise(seed);
  for (let y = Math.floor(cy - ry - 4); y <= cy + ry + 4; y++) for (let x = Math.floor(cx - rx - 4); x <= cx + rx + 4; x++) {
    const wob = (n(x * 0.15, y * 0.15) - 0.5) * 0.35;
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 - wob;
    if (d > 1) continue;
    const hgt = 1 - d;
    const lx = (x - cx) / rx, ly = (y - cy) / ry;
    const light = 0.82 + 0.3 * hgt - 0.18 * (lx + ly) * hgt;
    const g = hash01(x * 7 + seed, y * 13);
    let c = bright(col, light + (g < 0.12 ? -0.14 : g > 0.9 ? 0.12 : 0));
    if (wet > 0) c = bright(mix(c, 0x6a5040, wet * 0.25), 1 - wet * 0.15);
    p.put(x, y, c);
  }
}

/** 크릴 한 마리(옆으로 굽은 몸 · 검은 눈) */
function krillOne(p: Pix, x: number, y: number, dir: number, len: number, col: number): void {
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const bx = Math.round(x + Math.cos(dir) * i + Math.sin(t * Math.PI) * Math.cos(dir + Math.PI / 2) * 1.6);
    const by = Math.round(y + Math.sin(dir) * i + Math.sin(t * Math.PI) * Math.sin(dir + Math.PI / 2) * 1.6);
    p.put(bx, by, i === 0 ? 0x1c1418 : bright(col, 1.08 - t * 0.25));
    if (i > 0 && i < len - 2) p.put(bx, by + 1, bright(col, 0.82));
  }
}

/** 얼린 크릴 덩이(성에 · 크릴 결) */
function krillBlock(p: Pix, cx: number, cy: number, bw: number, bh: number, seed: number, wet: number): void {
  const x0 = Math.round(cx - bw / 2), y0 = Math.round(cy - bh / 2);
  for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) {
    const edge = x === x0 || y === y0 || x === x0 + bw - 1 || y === y0 + bh - 1;
    const g = hash01(x + seed, y * 3);
    let c = edge ? 0xb8706a : mix(0xf0b4a8, 0xfae4de, g * 0.5);
    if (wet > 0) c = bright(c, 1 - wet * 0.12);
    p.put(x, y, c);
  }
  for (let i = 0; i < (bw * bh) / 40; i++) {
    const kx = x0 + 3 + hash01(seed, i) * (bw - 10), ky = y0 + 3 + hash01(i, seed) * (bh - 6);
    krillOne(p, kx, ky, hash01(i * 3, seed) * Math.PI * 2, 5 + Math.floor(hash01(i, 9) * 3), 0xe0806c);
  }
  // 성에(마른 덩이만)
  if (wet < 0.3) for (let i = 0; i < bw; i += 3) p.put(x0 + 1 + i, y0 + 1 + (i % 2), 0xffffff);
}

/** 흩어진 크릴(으깬 만큼 반 마리 · 살 조각 · 분홍 반죽) */
function krillLoose(p: Pix, cx: number, cy: number, crush: number, seed: number): void {
  const nWhole = Math.round(18 * crush * (1 - crush * 0.6)), nPaste = Math.round(40 * crush * crush);
  for (let i = 0; i < nWhole; i++) {
    const a = hash01(seed, i) * Math.PI * 2, r = 30 + hash01(i, seed) * 28;
    krillOne(p, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6, a, 4 + (i % 3), 0xe4846e);
  }
  for (let i = 0; i < nPaste; i++) {
    const a = hash01(seed * 2, i) * Math.PI * 2, r = 10 + hash01(i, seed * 2) * 36;
    p.disc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6, 1 + (i % 2), 0xd88878);
  }
}

/** 낟알(압맥 · 보리 — 가운데 골 / 옥수수 — 둥근 알) 한 무더기 */
function grainPile(p: Pix, cx: number, cy: number, style: 'apmac' | 'corn' | 'grain', seed: number, wet: number): void {
  const cnt = style === 'corn' ? 46 : 80;
  for (let i = 0; i < cnt; i++) {
    const a = hash01(seed, i) * Math.PI * 2, r = Math.sqrt(hash01(i, seed)) * 42;
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r * 0.62);
    if (style === 'corn') {
      const c = wet > 0 ? 0xd8a828 : 0xe8bc3c;
      p.rect(x, y, 3, 3, c); p.put(x, y, 0xfbe07a); p.put(x + 2, y + 2, 0xa8801c);
    } else {
      const c = style === 'apmac' ? 0xd2ae74 : 0xc4a06c;
      p.rect(x, y, 3, 2, bright(c, wet > 0 ? 0.88 : 1)); p.put(x + 1, y, bright(c, 0.72));
    }
  }
}

/** 섞인 반죽(점도 · 치댐 · 크릴 · 낟알 결이 보인다) */
function paintMass(p: Pix, st: ChumTubArtState, x0: number, y0: number, w: number, h: number, alphaAt?: (x: number, y: number) => number): void {
  const n = makeNoise(4041);
  const styles = st.ingredients.map((i) => chumArtStyle(i.itemId, i.kind));
  const base = styles.length
    ? styles.reduce((acc, s, i) => mix(acc, STYLE_COL[s], 1 / (i + 1)), STYLE_COL[styles[0]!])
    : 0x8a5a3c;
  const col = mix(base, 0x6a4430, 0.35);
  const water = st.water || 3, dry = Math.max(0, 2.6 - water) / 1.6, wet = Math.max(0, water - 3.4) / 1.6;
  const rough = 0.32 * (1 - st.knead * 0.7);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const a = alphaAt ? alphaAt(x, y) : 1;
    // 섞이는 가장자리는 반투명 대신 체크무늬 한 줄(1px 결을 지킨다)
    if (a <= 0 || (a < 1 && ((x + y) & 1))) continue;
    const v = fbm(n, x * 0.06, y * 0.06, 4);
    // 되면 틈(바닥이 보임) — 덩이 사이가 벌어진다
    if (dry > 0 && v < 0.3 + dry * 0.18) continue;
    let c = bright(col, 0.78 + (v - 0.5) * rough * 2.2);
    // 덩이 테두리 빛(위 왼쪽) — 찰질수록 둥근 덩이
    const vUp = fbm(n, (x - 1) * 0.06, (y - 1) * 0.06, 4);
    if (v - vUp > 0.012) c = bright(c, 1.14);
    if (dry > 0 && hash01(x, y * 5) < 0.05 * dry) c = mix(c, 0xe8d8b8, 0.7);   // 마른 가루 점
    if (wet > 0) {
      // 질면 — 결이 풀려 매끈하고 어두워지며, 볕을 받은 곳만 짧게 번들거린다
      c = bright(mix(col, 0x4a3024, wet * 0.3), 0.8 + (v - 0.5) * 0.12);
      const vR = fbm(n, (x + 2) * 0.06, y * 0.06, 4);
      if (vR - v > 0.045 && hash01(x >> 3, y >> 1) < 0.25 * wet) c = mix(c, 0xf4e8e0, 0.5);
      // 벽 둘레에 고인 물
      const edge = Math.min(x - x0, y - y0, x0 + w - 1 - x, y0 + h - 1 - y);
      if (edge < 3 + wet * 4) c = mix(c, 0x6a7a80, 0.45);
    }
    p.put(x, y, c);
  }
  // 낟알 · 크릴 결
  const grainN = styles.filter((s) => s === 'apmac' || s === 'grain' || s === 'corn').length;
  const krillN = styles.filter((s) => s === 'krill').length;
  for (let i = 0; i < grainN * 60; i++) {
    const gx = x0 + 2 + hash01(i, 71) * (w - 6), gy = y0 + 2 + hash01(71, i) * (h - 6);
    if (alphaAt && alphaAt(gx, gy) < 0.5) continue;
    const corn = styles.includes('corn') && i % 3 === 0;
    p.rect(Math.round(gx), Math.round(gy), corn ? 2 : 3, 2, corn ? 0xe0b030 : 0xd0a870);
  }
  for (let i = 0; i < krillN * 30 * (1 - st.crush * 0.8); i++) {
    const kx = x0 + 4 + hash01(i, 83) * (w - 12), ky = y0 + 4 + hash01(83, i) * (h - 10);
    if (alphaAt && alphaAt(kx, ky) < 0.5) continue;
    krillOne(p, kx, ky, hash01(i, 5) * Math.PI * 2, 5, 0xd87a68);
  }
  // 치대며 누른 자국(손바닥 모양 오목)
  for (const d of st.dents) for (let yy = -9; yy <= 9; yy++) for (let xx = -12; xx <= 12; xx++) {
    const q = (xx / 12) ** 2 + (yy / 9) ** 2;
    if (q > 1) continue;
    const px = Math.round(x0 + d.x * w + xx), py = Math.round(y0 + d.y * h + yy);
    p.shade(px, py, q > 0.75 && yy < 0 ? 0.8 : q > 0.75 ? 1.12 : 0.92 - d.k * 0.05);
  }
}

/** 통 안을 칠한다(키 하나를 덮어쓴다) — 그림 크기 = 통 자리 */
export function paintChumTub(scene: Phaser.Scene, key: string, w: number, h: number, st: ChumTubArtState): string {
  const p = new Pix(w, h);
  paintTubShell(p);
  const ix = 22, iy = 24, iw = w - 44, ih = h - 44;
  const wet01 = Math.min(1, st.water / 5);
  if (st.mixed) {
    paintMass(p, st, ix, iy, iw, ih);
  } else {
    // 재료 더미(넣은 순서대로 겹친다)
    st.ingredients.forEach((ing, i) => {
      const s = chumArtStyle(ing.itemId, ing.kind), spot = chumPileSpot(i, w, h);
      const wetHere = st.water > 0 ? Math.min(1, wet01 * 1.4) : 0;
      if (s === 'krill') {
        const b = krillBlockSize(st.crush);
        krillLoose(p, spot.x, spot.y, st.crush, 300 + i);
        krillBlock(p, spot.x, spot.y, b.w, b.h, 300 + i, wetHere);
      } else if (s === 'apmac' || s === 'corn' || s === 'grain') grainPile(p, spot.x, spot.y, s, 500 + i, wetHere);
      else powderHeap(p, spot.x, spot.y, 46, 28, STYLE_COL[s], 700 + i, wetHere);
    });
    // 고인 물(아래쪽부터 · 물결 빛 줄)
    if (st.water > 0) {
      const top = iy + ih - Math.round(ih * Math.min(1, st.water / 4.2));
      for (let y = top; y < iy + ih; y++) for (let x = ix; x < ix + iw; x++) {
        p.put(x, y, 0x5a8aa8, 0.32);
        if ((y - top) % 9 === 0 && hash01(x >> 3, y) < 0.35) p.put(x, y, 0xd8eef8, 0.7);
      }
    }
    // 섞는 중 — 가운데부터 번지는 반죽
    if (st.stir > 0) {
      const n = makeNoise(9);
      const cx = ix + iw / 2, cy = iy + ih / 2;
      paintMass(p, st, ix, iy, iw, ih, (x, y) => {
        const r = Math.hypot((x - cx) / (iw / 2), (y - cy) / (ih / 2));
        return (st.stir * 1.5 - r - (fbm(n, x * 0.04, y * 0.04, 3) - 0.5) * 0.6) * 6;
      });
    }
  }
  return bake(scene, key, p);
}

// ─────────────────────────────────────────────
// 도구 · 손(1px — 화면에 1배)
// ─────────────────────────────────────────────

export type ChumToolKind = 'dipper' | 'dipperPour' | 'paddle' | 'palm' | 'fist' | 'palmOpen';

const SKIN = 0xe8b890, SKIN_LO = 0xc08868, SKIN_HI = 0xf6d4b4;

/** 손바닥(위에서 본 펼친 손 — 손가락 넷 · 엄지) */
function paintPalm(p: Pix, ox: number, oy: number, press: boolean): void {
  // 손바닥
  for (let y = 0; y < 22; y++) for (let x = 0; x < 24; x++) {
    if (((x - 12) / 12) ** 2 + ((y - 12) / 11) ** 2 > 1) continue;
    p.put(ox + x, oy + 12 + y, press ? mix(SKIN, SKIN_LO, 0.2) : bright(SKIN, 1 - y * 0.008));
  }
  // 손가락(누를 때는 짧게 — 힘이 들어감)
  const len = press ? 10 : 14;
  for (let f = 0; f < 4; f++) {
    const fx = ox + 2 + f * 6;
    for (let y = 0; y < len; y++) for (let x = 0; x < 4; x++) p.put(fx + x, oy + 14 - y + (f === 0 || f === 3 ? 3 : 0), x === 0 ? SKIN_LO : x === 3 ? SKIN_LO : y > len - 3 ? SKIN_HI : SKIN);
  }
  // 엄지
  for (let i = 0; i < 9; i++) p.rect(ox + 22 + Math.round(i * 0.7), oy + 24 - i, 4, 3, i > 6 ? SKIN_HI : SKIN);
}

/** 도구 그림 */
export function ensureChumTool(scene: Phaser.Scene, kind: ChumToolKind): string {
  const key = `chum407_${kind}`;
  if (scene.textures.exists(key)) return key;
  let p: Pix;
  if (kind === 'dipper' || kind === 'dipperPour') {
    // 바가지 — 파란 플라스틱 둥근 그릇 + 손잡이(붓기는 앞으로 기울인 모양)
    p = new Pix(60, 44);
    const tilt = kind === 'dipperPour';
    const cx = 22, cy = tilt ? 22 : 24, rx = 18, ry = tilt ? 12 : 14;
    for (let y = 0; y < 44; y++) for (let x = 0; x < 60; x++) {
      const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (q <= 1) {
        const inner = ((x - cx) / (rx - 3)) ** 2 + ((y - cy + (tilt ? 4 : 2)) / (ry - 4)) ** 2 <= 1;
        p.put(x, y, inner ? (tilt ? 0x8ac8e8 : 0x6aaed6) : q > 0.8 && y < cy ? 0x9cd0f0 : 0x2f78b8);
      }
    }
    // 손잡이
    for (let i = 0; i < 22; i++) p.rect(cx + rx - 2 + i, cy - 2 - Math.round(i * (tilt ? 0.55 : 0.15)), 2, 5, i % 7 === 0 ? 0x1f5a90 : 0x2f78b8);
    // 물 빛
    p.put(cx - 6, cy - 3, 0xffffff); p.put(cx - 5, cy - 3, 0xffffff);
    outline(p, INK);
  } else if (kind === 'paddle') {
    // 주걱 — 나무 자루 + 넓적한 날(아래)
    p = new Pix(22, 64);
    for (let y = 0; y < 40; y++) p.rect(9, y, 4, 1, y % 9 === 0 ? 0x8a6038 : 0xb8864c);
    for (let y = 40; y < 62; y++) for (let x = 2; x < 20; x++) {
      if (((x - 11) / 9) ** 2 + ((y - 50) / 12) ** 2 > 1) continue;
      p.put(x, y, x < 7 ? 0xd8a868 : x > 15 ? 0x9a7040 : 0xc49058);
    }
    outline(p, INK);
  } else if (kind === 'palm') {
    p = new Pix(36, 38); paintPalm(p, 2, 2, false); outline(p, INK);
  } else if (kind === 'fist') {
    // 쥔 주먹(손가락 마디 넷 · 밑으로 반죽이 비어져 나옴)
    p = new Pix(44, 40);
    for (let y = 6; y < 34; y++) for (let x = 6; x < 38; x++) {
      if (((x - 22) / 16) ** 2 + ((y - 20) / 14) ** 2 > 1) continue;
      p.put(x, y, bright(SKIN, 1.05 - (y - 6) * 0.012));
    }
    for (let f = 0; f < 4; f++) for (let y = 0; y < 3; y++) p.rect(10 + f * 7, 10 + y * 7, 1, 4, SKIN_LO);
    p.rect(8, 30, 28, 3, 0x7a4c34);
    outline(p, INK);
  } else {
    p = new Pix(36, 38); paintPalm(p, 2, 2, true); outline(p, INK);
  }
  return bake(scene, key, p);
}

// ─────────────────────────────────────────────
// 쥐어 보기(편 손바닥 위 결과)
// ─────────────────────────────────────────────

/** 펼친 손(위에서) — 손바닥(둥근 사각 · 손목 쪽 좁음) · 손가락 넷(둥근 끝 · 마디 줄 · 사이 틈) · 엄지(왼쪽 아래에서 비스듬히) */
function openHand(p: Pix, ox: number, oy: number): void {
  // 엄지 먼저(손바닥이 뿌리를 덮는다) — 둥근 끝 원을 이어 찍는다
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, x = ox + 14 - t * 13, y = oy + 70 - t * 22;
    p.disc(x, y, 5, t > 0.85 ? SKIN_HI : SKIN);
  }
  p.rect(ox + 1, oy + 47, 5, 3, 0xf8dcc8);   // 엄지 손톱
  // 손바닥
  const L = ox + 8, R = ox + 58, T = oy + 32, B = oy + 84;
  for (let y = T; y < B; y++) {
    const k = y > B - 14 ? (y - (B - 14)) / 14 : 0;   // 손목 쪽으로 좁아짐
    const l = L + Math.round(k * k * 8), r = R - Math.round(k * k * 8);
    for (let x = l; x < r; x++) {
      const cr = y < T + 4 && (x < L + 3 || x > R - 4);
      if (cr) continue;
      p.put(x, y, bright(SKIN, 1.04 - (y - T) * 0.004 - Math.abs(x - (L + R) / 2) * 0.003));
    }
  }
  // 손가락 넷 — 길이 : 검지 20 · 중지 24 · 약지 22 · 새끼 17
  const fing = [[8, 20], [20, 24], [32, 22], [44, 17]] as const;
  for (const [fx, len] of fing) {
    const top = T + 3 - len;
    for (let y = 0; y < len + 2; y++) for (let x = 0; x < 11; x++) {
      if (y < 5 && ((x - 5) / 5.5) ** 2 + ((y - 5) / 5) ** 2 > 1) continue;
      p.put(ox + fx + x, top + y, x === 0 || x === 10 ? SKIN_LO : y < 3 ? SKIN_HI : SKIN);
    }
    p.rect(ox + fx + 3, top + Math.round(len * 0.42), 5, 1, SKIN_LO);
    p.rect(ox + fx + 3, top + Math.round(len * 0.78), 5, 1, SKIN_LO);
    p.rect(ox + fx + 3, top + 1, 5, 3, 0xf8dcc8);
  }
}

/** 쥐어 본 결과 그림(손바닥 + 덩이 · 부스러기 · 흘러내림) */
export function ensureSqueezeArt(scene: Phaser.Scene, kind: 'crumble' | 'hold' | 'drip', firm: boolean, col: number): string {
  const key = `chum407_sq_${kind}_${firm ? 1 : 0}_${col.toString(16)}`;
  if (scene.textures.exists(key)) return key;
  const p = new Pix(112, 96);
  // 큰 손바닥(위에서 펼친 오른손 — 손가락 넷은 끝이 둥글고 가운데가 길다 · 엄지는 왼쪽 아래로)
  openHand(p, 20, 6);
  // 손금
  for (let i = 0; i < 26; i++) p.put(42 + i, 66 + Math.round(Math.sin(i * 0.22) * 2), SKIN_LO);
  const n = makeNoise(31);
  if (kind === 'hold') {
    const r = firm ? 15 : 13;
    for (let y = -r; y <= r; y++) for (let x = -r - 2; x <= r + 2; x++) {
      const q = (x / (r + 2)) ** 2 + (y / r) ** 2;
      if (q > 1 + (n(x * 0.3, y * 0.3) - 0.5) * 0.2) continue;
      let c = bright(col, 0.85 + (fbm(n, x * 0.2, y * 0.2, 3) - 0.5) * 0.5 - (x + y) * 0.008);
      if (firm && q > 0.85 && x < 0 && y < 0) c = bright(c, 1.25);
      p.put(53 + x, 60 + y, c);
    }
  } else if (kind === 'crumble') {
    for (let i = 0; i < 70; i++) {
      const a = hash01(i, 3) * Math.PI * 2, rr = Math.sqrt(hash01(3, i)) * 26;
      p.rect(Math.round(53 + Math.cos(a) * rr), Math.round(60 + Math.sin(a) * rr * 0.8), 1 + (i % 3 === 0 ? 1 : 0), 1 + (i % 4 === 0 ? 1 : 0), bright(col, 0.8 + hash01(i, 8) * 0.4));
    }
  } else {
    // 흘러내림 — 넓게 번진 반죽 + 손가락 사이로 흐른 줄
    for (let y = -10; y <= 12; y++) for (let x = -26; x <= 26; x++) {
      if ((x / 26) ** 2 + (y / 11) ** 2 > 1 + (n(x * 0.2, y * 0.2) - 0.5) * 0.4) continue;
      const c = bright(mix(col, 0x4a3024, 0.25), 0.9 + (n(x * 0.5, y * 0.5) - 0.5) * 0.2);
      p.put(53 + x, 62 + y, c);
    }
    // 손가락 사이로 흘러내린 방울(아래 끝은 둥근 방울)
    for (const [fx, len] of [[38, 14], [52, 20], [64, 11]] as const) {
      for (let y = 0; y < len; y++) p.rect(fx, 72 + y, 2, 1, mix(col, 0x4a3024, 0.3));
      p.disc(fx + 1, 72 + len, 2, mix(col, 0x4a3024, 0.3));
      p.put(fx, 71 + len, 0xf0e0d8);
    }
  }
  outline(p, INK);
  return bake(scene, key, p);
}

// ─────────────────────────────────────────────
// 그림 칸 셋(가라앉기 · 퍼짐 · 잡어)
// ─────────────────────────────────────────────

/** 물속 그림 칸 하나(96 × 52) */
export function ensureProfileArt(scene: Phaser.Scene, kind: 'sink' | 'spread' | 'zako', v01: number): string {
  const step = Math.round(Math.max(0, Math.min(1, v01)) * 10);
  const key = `chum407_pf_${kind}_${step}`;
  if (scene.textures.exists(key)) return key;
  const W = 96, H = 52, p = new Pix(W, H), v = step / 10;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = mix(0x5ea0c8, 0x14304a, y / H);
    if (y === 3 && hash01(x >> 2, 1) < 0.5) c = 0xbfe4f4;   // 수면
    p.put(x, y, c);
  }
  const CH = 0xb06a4c;
  if (kind === 'sink') {
    // 덩이가 떨어진 자취 — 길수록 빨리 가라앉는다
    const depth = 8 + Math.round(v * 38);
    for (let y = 6; y < depth; y += 3) p.put(30, y, 0xd8b098);
    p.disc(30, depth, 3, CH);
    for (let y = 8; y < 8 + depth * 0.8; y++) p.put(62, y, 0xf0e4d0);   // 화살 대
    const ay = Math.round(8 + depth * 0.8);
    for (let i = 0; i < 5; i++) p.rect(62 - i, ay - 5 + i, i * 2 + 1, 1, 0xf0e4d0);
  } else if (kind === 'spread') {
    const rx = 6 + Math.round(v * 38), cy = 22;
    for (let y = -10; y <= 10; y++) for (let x = -rx; x <= rx; x++) {
      const q = (x / rx) ** 2 + (y / 10) ** 2;
      if (q > 1) continue;
      if (q > 0.55 && ((x + y) & 1)) continue;   // 가장자리 디더
      p.put(48 + x, cy + y, mix(CH, 0x5ea0c8, q * 0.6), 0.9);
    }
  } else {
    // 잡어 — 많을수록 떼
    const cnt = Math.round(v * 8);
    for (let i = 0; i < cnt; i++) {
      const fx = 10 + Math.round(hash01(i, 4) * 72), fy = 8 + Math.round(hash01(4, i) * 30);
      p.rect(fx, fy, 6, 2, 0xc8d4dc); p.put(fx + 6, fy, 0x9aa8b2); p.put(fx + 6, fy + 1, 0x9aa8b2); p.put(fx + 1, fy, 0x202830);
    }
    if (cnt === 0) for (let i = 0; i < 6; i++) p.put(46 + i, 26, 0x3a6a8a);
  }
  // 바닥
  for (let x = 0; x < W; x++) p.put(x, H - 1, 0x6a5a48);
  return bake(scene, key, p);
}

// ─────────────────────────────────────────────
// 재료 그림(1px — 재료 칸 · 배합 수첩)
// ─────────────────────────────────────────────

/** 재료 그림(봉지 · 크릴 덩이 · 깡통 · 망 자루) — 크기 s(32 · 20) */
export function ensureChumGlyph(scene: Phaser.Scene, itemId: string | undefined, kind: ChumArtKind, s = 32): string {
  const style = chumArtStyle(itemId, kind);
  const key = `chum407_gl_${style}_${s}`;
  if (scene.textures.exists(key)) return key;
  const p = new Pix(s, s), k = s / 32;
  const R = (x: number, y: number, w: number, h: number, c: number): void => p.rect(Math.round(x * k), Math.round(y * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), c);
  if (style === 'krill') {
    R(3, 9, 26, 17, 0xf0b0a4); R(3, 9, 26, 3, 0xfadcd6); R(3, 24, 26, 2, 0xb8706a);
    for (let i = 0; i < 5; i++) R(6 + i * 4.6, 14 + (i % 2) * 4, 3, 2, 0xd8705c);
    R(5, 11, 2, 1, 0xffffff); R(20, 11, 3, 1, 0xffffff);
  } else if (style === 'corn') {
    R(8, 5, 16, 23, 0xd8c040); R(8, 5, 16, 3, 0xb8b8b0); R(8, 25, 16, 3, 0x9a9a94);
    R(10, 10, 12, 12, 0x3c8a3c); for (let i = 0; i < 6; i++) R(11 + (i % 3) * 4, 12 + Math.floor(i / 3) * 4, 2, 2, 0xf4d040);
    R(8, 5, 2, 23, 0xf0e070);
  } else if (style === 'apmac' || style === 'grain') {
    R(7, 7, 18, 21, 0xb89a68); R(7, 5, 18, 3, 0xd84a3a);
    for (let y = 9; y < 27; y += 3) for (let x = 8; x < 24; x += 4) R(x + ((y / 3) % 2) * 2, y, 2, 1, 0xe2c690);
    R(15, 3, 2, 3, 0x7a5a3a);
  } else {
    // 봉지(가루) — 색으로 갈린다
    const body = style === 'heavy' ? 0x34405c : style === 'bread' ? 0xe8dcc0 : style === 'mix' ? 0xc0584a : 0xb04030;
    const lab = style === 'bread' ? 0xc89a5a : 0xf0e0b0;
    R(6, 6, 20, 23, body); R(6, 4, 20, 3, bright(body, 0.7)); R(6, 6, 3, 23, bright(body, 1.25));
    R(10, 13, 12, 8, lab); R(13, 15, 6, 4, style === 'heavy' ? 0xe8c040 : bright(body, 0.85));
    R(6, 27, 20, 2, bright(body, 0.65));
  }
  outline(p, INK);
  return bake(scene, key, p);
}

/** 물 방울 하나(배합 수첩 — 물 칸 수) */
export function ensureDropArt(scene: Phaser.Scene, full: boolean): string {
  const key = `chum407_drop_${full ? 1 : 0}`;
  if (scene.textures.exists(key)) return key;
  const p = new Pix(7, 9);
  const rows = [[3, 3], [2, 4], [2, 4], [1, 5], [0, 6], [0, 6], [0, 6], [1, 5], [2, 4]];
  rows.forEach(([a, b], y) => { for (let x = a!; x <= b!; x++) p.put(x, y, full ? (x === a! + 1 && y > 3 ? 0xd8f0ff : 0x4a9ad8) : 0x2c3440); });
  return bake(scene, key, p);
}

/** 반죽 대표 색(쥐어 보기 그림용) */
export function chumMassColor(ingredients: { kind: ChumArtKind; itemId?: string }[]): number {
  const styles = ingredients.map((i) => chumArtStyle(i.itemId, i.kind));
  if (!styles.length) return 0x8a5a3c;
  const base = styles.reduce((acc, s, i) => mix(acc, STYLE_COL[s], 1 / (i + 1)), STYLE_COL[styles[0]!]);
  return mix(base, 0x6a4430, 0.35);
}
