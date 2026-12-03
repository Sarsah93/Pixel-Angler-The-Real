// 347 시안 — 배경 소품 · 건물 복셀 굽기(캐릭터와 같은 1px · 왼쪽 위 빛 · 3단 명암 · 색 테두리)
//
// 좌표: x 왼쪽 → 오른쪽 · y 뒤(북) → 앞(남, 보는 쪽) · z 아래 → 위. 1칸 = 화면 1px.
// 투영(빗각): 화면 u = x · 화면 v = y × KG − z × KH
//   KG = 1    — 바닥 · 지붕 같은 윗면은 지도 타일과 같은 깊이로 보인다(탑다운 지도에 얹히도록)
//   KH = 0.94 — 벽 같은 앞면은 캐릭터(20° 내려다봄)와 같은 높이 배율
import { ramp, mix } from './render.mjs';

export const KG = 1, KH = Math.cos((20 * Math.PI) / 180);
const L0 = [-0.62, 0.5, 0.62], LN = Math.hypot(...L0), LIGHT = L0.map((v) => v / LN);

/** 복셀 칸 — 칸마다 재질 번호(0 = 빈칸) */
export class VGrid {
  constructor(w, d, h) { this.w = w; this.d = d; this.h = h; this.m = new Uint8Array(w * d * h); }
  i(x, y, z) { return (z * this.d + y) * this.w + x; }
  get(x, y, z) { return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.d || z >= this.h ? 0 : this.m[this.i(x, y, z)]; }
  set(x, y, z, v) { if (x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h) this.m[this.i(x, y, z)] = v; }
  /** [x0, x1) × [y0, y1) × [z0, z1) — mat이 함수면 (x, y, z) → 재질 */
  box(x0, y0, z0, x1, y1, z1, mat) {
    for (let z = Math.max(0, Math.floor(z0)); z < Math.min(this.h, Math.ceil(z1)); z++) for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.d, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x1)); x++) {
      const v = typeof mat === 'function' ? mat(x, y, z) : mat; if (v !== undefined) this.set(x, y, z, v);
    }
  }
  /** 모양 함수(안이면 true)로 채운다 — 범위 안만 돈다 */
  fill(x0, y0, z0, x1, y1, z1, inside, mat) {
    this.box(x0, y0, z0, x1, y1, z1, (x, y, z) => (inside(x + 0.5, y + 0.5, z + 0.5) ? (typeof mat === 'function' ? mat(x, y, z) : mat) : undefined));
  }
  ellipsoid(cx, cy, cz, rx, ry, rz, mat) {
    this.fill(cx - rx - 1, cy - ry - 1, cz - rz - 1, cx + rx + 1, cy + ry + 1, cz + rz + 1, (x, y, z) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1, mat);
  }
  cylZ(cx, cy, r, z0, z1, mat) { this.fill(cx - r - 1, cy - r - 1, z0, cx + r + 1, cy + r + 1, z1, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r, mat); }
}

/** 작은 해시 — 칸 무늬(벽돌 · 기와 · 잎 덩어리)용 */
export const hash = (x, y, z = 0) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** 법선 — 둘레 3 × 3 × 3 칸의 빈칸 쪽으로(둥근 것은 둥글게, 평평한 면은 그 면 방향) */
function normalAt(g, x, y, z) {
  let nx = 0, ny = 0, nz = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy && !dz) continue;
    if (!g.get(x + dx, y + dy, z + dz)) { const k = 1 / Math.hypot(dx, dy, dz); nx += dx * k; ny += dy * k; nz += dz * k; }
  }
  const n = Math.hypot(nx, ny, nz); return n ? [nx / n, ny / n, nz / n] : [0, 1, 0];
}

/**
 * 굽기 — 한 소품의 그림(색 배열)과 화면 원점.
 * pal: 재질 번호 → 기본색(숫자) 또는 { c, soft } (soft = 피부처럼 그늘을 아낀다)
 * 돌려주는 것: { w, h, px(Int32Array, -1 = 투명), ox, oy } — 화면에 놓을 때 (바닥 앞 가운데 = 소품 칸 (w/2, d, 0))가 (ox, oy)
 */
export function bake(g, pal, { outline = true, selout = true, flat = new Set(), anchor = null } = {}) {
  const ramps = {}, soft = {};
  for (const k of Object.keys(pal)) { const p = pal[k]; const c = typeof p === 'object' ? p.c : p; ramps[k] = ramp(c); soft[k] = typeof p === 'object' && p.soft; }
  const top = -Math.ceil(g.h * KH) - 1, W = g.w + 2, H = Math.ceil(g.d * KG) - top + 2;
  const px = new Int32Array(W * H).fill(-1), dep = new Float32Array(W * H).fill(1e9), matOf = new Uint8Array(W * H);
  const stepZ = 0.25, stepY = (stepZ * KH) / KG;
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const x = u - 1; if (x < 0 || x >= g.w) continue;
    const vv = v + top;   // 화면 v = y × KG − z × KH
    // 광선: 가장 높고 앞쪽에서 시작해 z를 내리며 y를 뒤로
    let z = g.h, y = (vv + z * KH) / KG;
    for (let t = 0; z > -0.5; t++, z -= stepZ, y -= stepY) {
      if (y < 0) break;
      const iz = Math.floor(z), iy = Math.floor(y);
      if (iz < 0 || iy >= g.d || iz >= g.h) continue;
      const m = g.get(x, iy, iz); if (!m) continue;
      const i = v * W + u, n = flat.has(m) ? faceN(g, x, iy, iz) : normalAt(g, x, iy, iz);
      let lv = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
      if (n[2] < -0.55) lv -= 0.35;
      const tt = soft[m] ? (lv > 0.5 ? 3 : lv > -0.32 ? 2 : 1) : lv > 0.52 ? 3 : lv > -0.02 ? 2 : 1;
      px[i] = ramps[m][tt]; dep[i] = t * stepZ; matOf[i] = m;
      break;
    }
  }
  if (selout) {
    const add = [];
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const i = v * W + u; if (px[i] < 0) continue;
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const uu = u + du, vv = v + dv; if (uu < 0 || vv < 0 || uu >= W || vv >= H) continue;
        const j = vv * W + uu; if (px[j] < 0) continue;
        if (dep[j] < dep[i] - 3.2 && matOf[j] !== matOf[i]) { add.push([i, ramps[matOf[i]][1]]); break; }
      }
    }
    for (const [i, c] of add) px[i] = c;
  }
  if (outline) {
    const add = [];
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const i = v * W + u; if (px[i] >= 0) continue;
      let best = -1, bd = 1e9;
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const uu = u + du, vv = v + dv; if (uu < 0 || vv < 0 || uu >= W || vv >= H) continue;
        const j = vv * W + uu; if (px[j] >= 0 && dep[j] < bd) { bd = dep[j]; best = j; }
      }
      if (best >= 0) add.push([i, ramps[matOf[best]][0]]);
    }
    for (const [i, c] of add) px[i] = c;
  }
  // 놓는 점 = 소품 칸 바닥 앞 가운데(x = w/2, y = d, z = 0)
  const [ax, ay] = anchor ?? [Math.floor(g.w / 2), g.d];
  return { w: W, h: H, px, ox: 1 + ax, oy: Math.round(ay * KG) - top };
}
/** 평평한 것(벽 · 상자)은 닿은 면 방향 그대로 — 모서리가 둥글게 번지지 않게 */
function faceN(g, x, y, z) {
  if (!g.get(x, y, z + 1)) return [0, 0, 1];
  if (!g.get(x, y + 1, z)) return [0, 1, 0];
  if (!g.get(x - 1, y, z)) return [-1, 0, 0];
  if (!g.get(x + 1, y, z)) return [1, 0, 0];
  return normalAt(g, x, y, z);
}

/** 그림을 화면 버퍼에 놓는다 — (sx, sy) = 놓는 점 */
export function blit(dst, DW, DH, spr, sx, sy) {
  const x0 = sx - spr.ox, y0 = sy - spr.oy;
  for (let v = 0; v < spr.h; v++) for (let u = 0; u < spr.w; u++) {
    const c = spr.px[v * spr.w + u]; if (c < 0) continue;
    const X = x0 + u, Y = y0 + v; if (X < 0 || Y < 0 || X >= DW || Y >= DH) continue;
    dst[Y * DW + X] = c;
  }
}
export { mix };
