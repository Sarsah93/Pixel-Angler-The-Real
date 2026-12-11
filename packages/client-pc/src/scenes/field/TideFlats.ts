/**
 * @file TideFlats.ts
 * @description 380차 — 물때에 드러난 물가 띠를 그리는 층(지도는 다시 굽지 않는다).
 *
 * - 청크(1,024px)마다 띠 칸이 있는 자리만 캔버스 한 장에 1px로 칠해 땅 그림(깊이 0) 바로 위에 얹는다.
 * - 드러난 칸: 모래(젖을수록 짙음 · 물결 자국 · 조개 조각) · 갯벌(서해 — 윤기 · 구멍 · 고인 물) · 갯바위(따개비 · 해초) ·
 *   물 쪽 가장자리에 거품 띠. 물가에 가까운(나중에 드러난) 칸일수록 젖어 있다.
 * - 얕은 물 칸(드러난 칸 바로 바깥 · 장화로 들어가는 곳): 바닥이 비치는 옅은 물.
 * - 드러난 칸 수가 바뀌면 보이는 청크만 다시 칠한다(물때는 한 칸 바뀌는 데 수십 분 — 비용은 드물다).
 */

import Phaser from 'phaser';

export interface TideFlatsSource {
  cols: number;
  rows: number;
  tr: number;
  chunkTiles: number;
  bandAt(c: number, r: number): number;
  kindAt(c: number, r: number): number;
  /** 물 칸인가(띠 밖의 물 — 가장자리 거품 판정) */
  isSea(c: number, r: number): boolean;
  /** 이 지역 무른 바닥이 갯벌(서해 — 진흙)인가 */
  mud: boolean;
}

interface ChunkImg { e: number; img: Phaser.GameObjects.Image; key: string }

/** 정수 해시 → 0 ~ 1 */
function h2(x: number, y: number, s = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 값 노이즈(격자 g px · 쌍선형) */
function vnoise(x: number, y: number, g: number, s: number): number {
  const gx = x / g, gy = y / g;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = gx - x0, fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h2(x0, y0, s), b = h2(x0 + 1, y0, s), c = h2(x0, y0 + 1, s), d = h2(x0 + 1, y0 + 1, s);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
function mixc(a: number, b: number, t: number): [number, number, number] {
  const A = rgb(a), B = rgb(b), k = Math.max(0, Math.min(1, t));
  return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k];
}

export class TideFlats {
  private readonly scene: Phaser.Scene;
  private readonly src: TideFlatsSource;
  private readonly chunkPx: number;
  private readonly chunkCols: number;
  private readonly chunkRows: number;
  /** 청크 → 띠 칸이 있나(-1 모름 · 0 없음 · 1 있음) */
  private readonly hasBand: Int8Array;
  private readonly live = new Map<number, ChunkImg>();
  private seq = 0;

  constructor(scene: Phaser.Scene, src: TideFlatsSource) {
    this.scene = scene;
    this.src = src;
    this.chunkPx = src.chunkTiles * src.tr;
    this.chunkCols = Math.ceil(src.cols / src.chunkTiles);
    this.chunkRows = Math.ceil(src.rows / src.chunkTiles);
    this.hasBand = new Int8Array(this.chunkCols * this.chunkRows).fill(-1);
  }

  /** 매 프레임(가벼움) — 보이는 청크만 지금 드러난 칸 수로 칠해 둔다 */
  update(view: Phaser.Geom.Rectangle, e: number): void {
    const cx0 = Math.max(0, Math.floor((view.x - 64) / this.chunkPx)), cx1 = Math.min(this.chunkCols - 1, Math.floor((view.right + 64) / this.chunkPx));
    const cy0 = Math.max(0, Math.floor((view.y - 64) / this.chunkPx)), cy1 = Math.min(this.chunkRows - 1, Math.floor((view.bottom + 64) / this.chunkPx));
    const want = new Set<number>();
    let painted = 0;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const idx = cy * this.chunkCols + cx;
      if (!this.chunkHasBand(cx, cy)) continue;
      want.add(idx);
      const cur = this.live.get(idx);
      if (cur && cur.e === e) continue;
      if (painted >= 1) continue;   // 한 프레임에 한 장만(멈칫 막기)
      this.paintChunk(idx, cx, cy, e);
      painted++;
    }
    for (const [idx, ci] of this.live) {
      if (want.has(idx)) continue;
      this.dropChunk(idx, ci);
    }
  }

  destroy(): void {
    for (const [idx, ci] of this.live) this.dropChunk(idx, ci);
  }

  private dropChunk(idx: number, ci: ChunkImg): void {
    ci.img.destroy();
    if (this.scene.textures.exists(ci.key)) this.scene.textures.remove(ci.key);
    this.live.delete(idx);
  }

  private chunkHasBand(cx: number, cy: number): boolean {
    const idx = cy * this.chunkCols + cx;
    if (this.hasBand[idx] !== -1) return this.hasBand[idx] === 1;
    const N = this.src.chunkTiles;
    let any = 0;
    for (let r = cy * N; r < Math.min(this.src.rows, cy * N + N) && !any; r++) {
      for (let c = cx * N; c < Math.min(this.src.cols, cx * N + N); c++) if (this.src.bandAt(c, r) > 0) { any = 1; break; }
    }
    this.hasBand[idx] = any;
    return any === 1;
  }

  /**
   * 청크 한 장 — 칠할 띠 칸(e + 2까지)이 걸친 사각형만 캔버스로.
   * 물가 모양은 칸이 아니라 **등고선**이다 — 띠 번호(뭍 0 · 띠 1 … · 띠 밖 바다 큼)를 칸 가운데 사이로 쌍선형으로 잇고
   * 노이즈로 흔든 값이 e + 0.5보다 작으면 드러난 땅, e + 1.5보다 작으면 얕은 물이다(칸 계단이 보이지 않게).
   */
  private paintChunk(idx: number, cx: number, cy: number, e: number): void {
    const { tr, chunkTiles: N } = this.src;
    let c0 = Infinity, r0 = Infinity, c1 = -1, r1 = -1;
    for (let r = cy * N; r < Math.min(this.src.rows, cy * N + N); r++) {
      for (let c = cx * N; c < Math.min(this.src.cols, cx * N + N); c++) {
        const d = this.src.bandAt(c, r);
        if (d > 0 && d <= e + 2) { c0 = Math.min(c0, c); r0 = Math.min(r0, r); c1 = Math.max(c1, c); r1 = Math.max(r1, r); }
      }
    }
    const old = this.live.get(idx);
    if (old) this.dropChunk(idx, old);
    if (c1 < 0) {   // 이 물때엔 칠할 칸이 없다 — 빈 자리표만
      const img = this.scene.add.image(0, 0, '__DEFAULT').setVisible(false);
      this.live.set(idx, { e, img, key: '' });
      return;
    }
    // 띠 값 격자(한 칸 여유)
    const SEA = 40;
    const gw = c1 - c0 + 3, gh = r1 - r0 + 3;
    const field = new Float32Array(gw * gh);
    const kinds = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const c = c0 - 1 + gx, r = r0 - 1 + gy;
      const d = this.src.bandAt(c, r);
      field[gy * gw + gx] = d > 0 ? d : this.src.isSea(c, r) ? SEA : 0;
      kinds[gy * gw + gx] = d > 0 ? this.src.kindAt(c, r) || 1 : 0;
    }
    const w = (c1 - c0 + 1) * tr, h = (r1 - r0 + 1) * tr;
    const key = `tflat_${idx}_${e}_${this.seq++}`;
    const tex = this.scene.textures.createCanvas(key, w, h);
    if (!tex) return;
    const ctx = tex.getContext();
    const im = ctx.createImageData(w, h);
    const data = im.data;
    const mudRegion = this.src.mud;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const d = this.src.bandAt(c, r);
      if (d <= 0 || d > e + 2) continue;
      const kind = this.src.kindAt(c, r) || 1;
      for (let py = 0; py < tr; py++) {
        for (let px = 0; px < tr; px++) {
          const X = c * tr + px, Y = r * tr + py;
          // 칸 가운데 사이 쌍선형 — 격자 좌표(여유 한 칸)
          const fx = (X / tr - 0.5) - (c0 - 1), fy = (Y / tr - 0.5) - (r0 - 1);
          const ix = Math.max(0, Math.min(gw - 2, Math.floor(fx))), iy = Math.max(0, Math.min(gh - 2, Math.floor(fy)));
          const tx = Math.max(0, Math.min(1, fx - ix)), ty = Math.max(0, Math.min(1, fy - iy));
          const a = Math.min(field[iy * gw + ix]!, e + 4), b = Math.min(field[iy * gw + ix + 1]!, e + 4);
          const cc = Math.min(field[(iy + 1) * gw + ix]!, e + 4), dd = Math.min(field[(iy + 1) * gw + ix + 1]!, e + 4);
          const n = (vnoise(X, Y, 28, 61) - 0.5) * 0.9 + (vnoise(X, Y, 8, 62) - 0.5) * 0.35;
          const v = (a + (b - a) * tx) + ((cc + (dd - cc) * tx) - (a + (b - a) * tx)) * ty + n;
          const o = ((r - r0) * tr + py) * w * 4 + ((c - c0) * tr + px) * 4;
          if (e >= 1 && v < e + 0.5) {
            // 380(4) 바위 · 펄 경계도 칸 계단이 보이지 않게 — 잡음으로 흔든 자리의 칸 바닥을 쓴다(띠 밖이면 이 칸 바닥)
            const kx = Math.floor((X + ((vnoise(X, Y, 72, 71) - 0.5) * 1.6 + (vnoise(X, Y, 20, 73) - 0.5) * 0.4) * tr) / tr) - (c0 - 1);
            const ky = Math.floor((Y + ((vnoise(X, Y, 72, 72) - 0.5) * 1.6 + (vnoise(X, Y, 20, 74) - 0.5) * 0.4) * tr) / tr) - (r0 - 1);
            const kj = kx >= 0 && ky >= 0 && kx < gw && ky < gh ? kinds[ky * gw + kx]! : 0;
            const col = this.landColor(X, Y, kj || kind, mudRegion, e + 0.5 - v, e);
            data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2]; data[o + 3] = 255;
          } else if (v < e + 1.5) {
            // 얕은 물 — 바닥이 비치는 옅은 물 · 잔물결 · 땅 가까이 밝다
            const near = Math.max(0, Math.min(1, (e + 1.5 - v)));
            const mud = mudRegion && kind !== 2;
            const base = mixc(kind === 2 ? 0x6f8a8c : mud ? 0x7d8a80 : 0xb9c2a6, 0x9fc7d6, 0.35 + vnoise(X, Y, 18, 1) * 0.3);
            const rip = Math.sin((Y + (vnoise(X, Y, 6, 7) - 0.5) * 12) * 0.32 + vnoise(X, Y, 30, 4) * 6) > 0.88;
            const k = rip ? 1.1 : 1;
            data[o] = base[0] * k; data[o + 1] = base[1] * k; data[o + 2] = base[2] * k;
            data[o + 3] = Math.round(40 + near * 90);
            // 물이 땅에 닿는 선 — 하얀 거품
            if (e >= 1 && v < e + 0.62) { data[o] = 236; data[o + 1] = 244; data[o + 2] = 242; data[o + 3] = 230; }
          }
        }
      }
    }
    ctx.putImageData(im, 0, 0);
    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const img = this.scene.add.image(c0 * tr, r0 * tr, key).setOrigin(0, 0).setDepth(0.45);
    this.live.set(idx, { e, img, key });
  }

  /** 드러난 땅 한 점 — `inland` = 물가(등고선)에서 안쪽으로 얼마나(띠 단위) · 물가에 가까울수록 젖었다 */
  private landColor(X: number, Y: number, kind: number, mudRegion: boolean, inland: number, e: number): [number, number, number] {
    const wetK = Math.max(0, Math.min(1, 1 - inland / Math.max(1.5, e)));
    const n = vnoise(X, Y, 18, 1) * 0.6 + vnoise(X, Y, 5, 2) * 0.4;
    const grain = h2(X, Y, 3);
    const wob = (vnoise(X, Y, 6, 7) - 0.5) * 6;
    let col: [number, number, number];
    if (kind === 2) {
      col = mixc(0x6b655b, 0x3d3a35, 0.35 + n * 0.5 + wetK * 0.2);
      const weed = vnoise(X, Y, 14, 9);
      if (weed > 0.66) col = mixc((col[0] << 16) | (col[1] << 8) | col[2], 0x3f5a2c, Math.min(1, (weed - 0.66) * 5));
      if (h2(X >> 2, Y >> 2, 11) > 0.93 && grain > 0.4) col = mixc(0xd8d2c2, 0x9a9488, grain);   // 따개비
      if (Math.abs(vnoise(X, Y, 22, 13) - 0.5) < 0.012) col = [36, 33, 29];                       // 틈
    } else if (mudRegion) {
      col = mixc(0x857a63, 0x5a5142, 0.3 + wetK * 0.55 + (n - 0.5) * 0.3);
      if (grain > 0.985) col = [217, 226, 228];                                                   // 윤기
      if (h2(X >> 3, Y >> 3, 17) > 0.975 && (X & 7) < 3 && (Y & 7) < 3) col = [43, 38, 30];        // 게 구멍
    } else {
      col = mixc(0xcdb88b, 0x8f7b56, 0.15 + wetK * 0.6 + (n - 0.5) * 0.25);
      const rip = Math.sin((Y + wob * 2) * 0.28 + vnoise(X, Y, 40, 5) * 5);
      if (rip > 0.82) col = [col[0] * 1.08, col[1] * 1.08, col[2] * 1.06];
      else if (rip < -0.9) col = [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9];
      if (kind === 3 && h2(X >> 2, Y >> 2, 21) > 0.9) col = mixc(0x8a857a, 0x5f5b54, h2(X >> 2, Y >> 2, 22));   // 자갈
      if (h2(X >> 1, Y >> 1, 19) > 0.992) col = [242, 236, 224];                                 // 조개 조각
    }
    // 고인 물(젖은 쪽에 많다)
    const pud = vnoise(X, Y, 26, 31);
    const pth = kind === 2 ? 0.8 : 0.78 - wetK * 0.06;
    if (pud > pth) {
      col = mixc(0x7fa2ad, 0x4f7787, Math.min(1, (pud - 0.76) * 8));
      if (h2(X, Y >> 1, 41) > 0.97) col = [230, 242, 245];
    }
    // 물가 바로 안쪽 — 젖은 그늘
    if (inland < 0.18) col = [col[0] * 0.8, col[1] * 0.84, col[2] * 0.9];
    return col;
  }
}
