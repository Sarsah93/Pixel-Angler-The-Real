// 362 시안 합성 — 던지기 네 장면(쥐기 · 젖힘 · 던짐 · 던진 뒤) × 다섯 방향 · 대 길이 두 안
import fs from 'node:fs';
const { encode } = (await import('/home/user/Pixel-Angler-The-Real/tools/lib_png.cjs')).default;
const F = JSON.parse(fs.readFileSync('cast_frames.json', 'utf8'));
const BG = [118, 156, 102], WATER = [70, 120, 160];
const ROD = [[34, 36, 42], [70, 74, 84], [120, 126, 138]], LINE = [235, 238, 240], FL = [[150, 52, 20], [228, 96, 28], [255, 150, 60]];
class Img { constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }
  px(x, y, c, a = 1) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const o = (y * this.w + x) * 4; for (let k = 0; k < 3; k++) this.d[o + k] = this.d[o + k] * (1 - a) + c[k] * a; this.d[o + 3] = 255; }
  get(x, y) { const o = (y * this.w + x) * 4; return this.d.slice(o, o + 4); } }
const DIRS = [0, 1, 2, 4, 6], PH = [0, 1, 2, 3], CW = 240, CHH = 240, FX = 120, FY = 196;
function frame(f, rodLen, ph) {
  const im = new Img(CW, CHH);
  for (let y = 0; y < CHH; y++) for (let x = 0; x < CW; x++) im.px(x, y, y < 70 ? WATER : BG);
  const ox = FX - 32, oy = FY - f.h + 4;   // 칸 왼쪽 위
  const charMask = new Uint8Array(CW * CHH);
  const drawChar = () => { for (let y = 0; y < f.h; y++) for (let x = 0; x < 64; x++) { const i = (y * 64 + x) * 4, a = f.cell[i + 3] / 255; if (a > 0) { im.px(ox + x, oy + y, [f.cell[i], f.cell[i + 1], f.cell[i + 2]], a); charMask[(oy + y) * CW + ox + x] = 1; } } };
  const hx = ox + f.hand.c, hy = oy + f.hand.r;
  const vx = f.dirEnd.c - f.hand.c, vy = f.dirEnd.r - f.hand.r;   // 10칸당 화면 벡터
  const front = f.dirEnd.t < f.hand.t;   // 대 끝이 카메라 쪽이면 몸 앞
  // 대 — 손 아래 손잡이 6칸 · 위로 rodLen칸 · 휨(젖힘 = 끝이 뒤로 처짐 · 던짐 = 끝이 뒤에 남음)
  const bend = ph === 1 ? 0.10 : ph === 2 ? -0.16 : ph === 0 ? 0.05 : 0.03;
  const sc = rodLen / 10, ex = hx + vx * sc, ey = hy + vy * sc, len = Math.hypot(ex - hx, ey - hy) || 1;
  const nx = -(ey - hy) / len, ny = (ex - hx) / len;   // 화면 법선
  const g = ph === 1 ? 1 : 1;   // 중력 쪽으로 처지게: 법선 중 아래(ny>0)를 고른다
  const sgn = ny >= 0 ? 1 : -1;
  const pts = [];
  const N = Math.max(8, Math.round(len));
  for (let k = -Math.round(N * 6 / rodLen); k <= N; k++) {
    const t = k / N, bow = t > 0 ? bend * len * t * t * sgn * g : 0;
    pts.push([hx + (ex - hx) * t + nx * bow, hy + (ey - hy) * t + ny * bow, t]);
  }
  const tip = pts[pts.length - 1];
  const drawRod = (only) => { for (const [x, y, t] of pts) { const thick = t < 0 ? 2 : t < 0.5 ? 2 : 1;
    for (let a = 0; a < thick; a++) for (let b = 0; b < thick; b++) { const X = Math.round(x) + a, Y = Math.round(y) + b; if (only && charMask[Y * CW + X]) continue; im.px(X, Y, t < 0 ? ROD[2] : ROD[a === 0 && b === 0 ? 0 : 1]); } } };
  const line = (x0, y0, x1, y1, sag = 0) => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0))); for (let k = 0; k <= n; k++) { const t = k / n; im.px(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + sag * 4 * t * (1 - t), LINE, 0.8); } };
  const float = (x, y) => { [[0, -2], [-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [0, 1]].forEach(([a, b], i) => im.px(x + a, y + b, i < 1 ? FL[2] : i < 4 ? FL[1] : FL[0])); im.px(x, y + 4, [60, 60, 66]); };
  if (!front) drawRod(true);
  drawChar();
  if (front) drawRod(false);
  // 채비
  if (ph === 0) { line(tip[0], tip[1], tip[0], tip[1] + 22); float(tip[0], tip[1] + 24); }
  else if (ph === 1) { const bx = tip[0] - vx * 1.6, by = tip[1] + 18; line(tip[0], tip[1], bx, by, 3); float(bx, by + 2); }
  else if (ph === 2) { const fx = tip[0] + vx * 2.2, fy = tip[1] + vy * 2.2 - 14; line(tip[0], tip[1], fx, fy, -2); float(fx, fy); }
  else { const tx = FX + (vx || 0.01) * 30, ty = 20; line(tip[0], tip[1], Math.max(4, Math.min(CW - 4, tx)), ty, 6); float(Math.max(4, Math.min(CW - 4, tx)), ty); for (let a = -4; a <= 4; a++) im.px(Math.max(4, Math.min(CW - 4, tx)) + a, ty + 3, [220, 235, 245], 0.6); }
  return im;
}
for (const [name, L] of [['A_real', 160], ['B_short', 90]]) {
  const Z = 2, W = PH.length * CW * Z, H = DIRS.length * CHH * Z, out = new Img(W, H);
  DIRS.forEach((d, ri) => PH.forEach((ph, ci) => { const f = F[ph][d]; const im = frame(f, L, ph);
    for (let y = 0; y < CHH; y++) for (let x = 0; x < CW; x++) { const c = im.get(x, y); for (let a = 0; a < Z; a++) for (let b = 0; b < Z; b++) out.px((ci * CW + x) * Z + a, (ri * CHH + y) * Z + b, c); }
    for (let y = 0; y < CHH * Z; y++) out.px(ci * CW * Z, ri * CHH * Z + y, [40, 40, 40]); for (let x = 0; x < CW * Z; x++) out.px(ci * CW * Z + x, ri * CHH * Z, [40, 40, 40]); }));
  encode(W, H, Buffer.from(out.d.buffer), `cast_${name}.png`);
}
console.log('done', F[0][0].hand, F[0][0].dirEnd);
