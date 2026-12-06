// 361 시안 합성 — 릴 비교 · 찌 매달기(줄 길이 · 찌 모양) · 걷다 멈출 때 흔들림
import fs from 'node:fs';
const ROOT = '/home/user/Pixel-Angler-The-Real';
const { encode } = (await import(ROOT + '/tools/lib_png.cjs')).default;
const C = JSON.parse(fs.readFileSync('rod361_cells.json', 'utf8'));
const CELL = 64;
const BG = [118, 156, 102], LINE = [40, 44, 52];

class Img {
  constructor(w, h, bg = [255, 255, 255]) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { this.d.set(bg, i * 4); this.d[i * 4 + 3] = 255; } }
  px(x, y, c, a = 1) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const o = (y * this.w + x) * 4; for (let k = 0; k < 3; k++) this.d[o + k] = this.d[o + k] * (1 - a) + c[k] * a; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c); }
  save(p) { encode(this.w, this.h, Buffer.from(this.d.buffer), p); }
}
// 한 칸(64 × CH) 그림 — 위에 겹칠 찌(over) · 뒤에 둘 찌(under) 점 목록
function cellImg(cell, CH, under = [], over = []) {
  const im = new Img(CELL, CH, BG);
  for (const [x, y, c, a] of under) im.px(x, y, c, a ?? 1);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CELL; x++) { const i = (y * CELL + x) * 4, a = cell[i + 3] / 255; if (a > 0) im.px(x, y, [cell[i], cell[i + 1], cell[i + 2]], a); }
  for (const [x, y, c, a] of over) im.px(x, y, c, a ?? 1);
  return im;
}
function blit(dst, src, X, Y, Z) { for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) { const o = (y * src.w + x) * 4; for (let dy = 0; dy < Z; dy++) for (let dx = 0; dx < Z; dx++) dst.px(X + x * Z + dx, Y + y * Z + dy, [src.d[o], src.d[o + 1], src.d[o + 2]]); } }
function crop(src, x0, y0, w, h) { const im = new Img(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = ((y0 + y) * src.w + x0 + x) * 4; im.px(x, y, [src.d[o], src.d[o + 1], src.d[o + 2]]); } return im; }
// 줄 + 찌 점 — 대 끝(tx, ty)에서 끝점(ex, ey)까지 1px 줄 · 끝에 찌
function lineDots(tx, ty, ex, ey) {
  const pts = [], n = Math.max(Math.abs(ex - tx), Math.abs(ey - ty), 1);
  for (let k = 0; k <= n; k++) pts.push([Math.round(tx + ((ex - tx) * k) / n), Math.round(ty + ((ey - ty) * k) / n), LINE, 0.75]);
  return pts;
}
const ORANGE = [[150, 52, 20], [228, 96, 28], [255, 150, 60]], RED = [204, 30, 30], WHITE = [240, 240, 235], STEM = [30, 30, 34], YEL = [250, 220, 40];
function floatDots(kind, x, y) {   // (x, y) = 찌 꼭대기(줄이 묶인 자리)
  const p = [];
  if (kind === 'ball') {   // 구멍찌 — 지름 4 · 위쪽 밝음 · 테
    const shape = ['.##.', '#ab#', '#bc#', '.##.'];
    shape.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; p.push([x - 2 + i, y + 1 + j, ch === '#' ? ORANGE[0] : ch === 'a' ? ORANGE[2] : ORANGE[1]]); }));
    p.push([x, y, STEM]); p.push([x - 1, y + 5, STEM]);   // 위 고리 · 아래 도래 자리
  } else if (kind === 'stick') {   // 막대찌 — 폭 2 · 길이 8 · 머리 빨강 · 노랑 띠 · 몸 흰색
    for (let j = 0; j < 8; j++) for (let i = 0; i < 2; i++) p.push([x - 1 + i, y + j, j < 2 ? RED : j === 2 ? YEL : j < 7 ? (i ? [200, 200, 195] : WHITE) : STEM]);
    p.push([x - 1, y - 1, STEM]);
  }
  return p;
}
function hang(tip, len, kind, ang = 0) {   // ang = 줄 기울기(라디안 · 0 = 바로 아래)
  const [tx, ty] = [Math.round(tip[0]), Math.round(tip[1])];
  const ex = Math.round(tx + Math.sin(ang) * len), ey = Math.round(ty + Math.cos(ang) * len);
  return [...lineDots(tx, ty, ex, ey), ...floatDots(kind, ex, ey)];
}
const FRONT = { 0: false, 2: true, 4: false, 6: false };   // 대 끝에서 늘어진 줄이 몸 앞인가(정면 · 오른쪽 = 앞 · 뒤 · 왼쪽 = 몸 뒤)
const DIR_ROWS = [0, 2, 4, 6];

// ── 1. 릴 비교 ── 지금(통 하나) · 스피닝(다리 · 몸통 · 스풀 · 핸들)
{
  const Z = 4, rows = [C.idleNow, C.idleSpin];
  const W = 4 * CELL * Z + 2 * 36 * 8, H = 2 * C.idleNow.h * Z;
  const im = new Img(W, H);
  rows.forEach((r, ri) => r.out[0].forEach((o, ci) => {
    const cimg = cellImg(Uint8ClampedArray.from(o.cell), r.h);
    blit(im, cimg, ci * CELL * Z, ri * r.h * Z, Z);
    if (ci < 2) blit(im, crop(cimg, 14, 40, 36, 40), 4 * CELL * Z + ci * 36 * 8, ri * r.h * Z, 8);   // 손 · 릴 확대(정면 · 오른쪽)
  }));
  im.save('rod361_reel.png');
}
// ── 2. 찌 매달기 ── 가: 짧은 줄 + 구멍찌 · 나: 긴 줄 + 구멍찌 · 다: 짧은 줄 + 막대찌 · 라: 대 끝에 바짝(줄 2칸) + 구멍찌
{
  const Z = 4, VAR = [[5, 'ball'], [5, 'stick'], [30, 'ball']];
  const r = C.idleSpin, W = 4 * CELL * Z, H = VAR.length * r.h * Z;
  const im = new Img(W, H);
  VAR.forEach(([len, kind], vi) => r.out[0].forEach((o, ci) => {
    const d = DIR_ROWS[ci], dots = o.tip ? hang(o.tip, len, kind, d === 2 ? -0.08 : d === 6 ? 0.08 : 0) : [];
    const HEAD_TOP = 26, up = dots.filter((q) => q[1] < HEAD_TOP), low = dots.filter((q) => q[1] >= HEAD_TOP);
    const cimg = cellImg(Uint8ClampedArray.from(o.cell), r.h, FRONT[d] ? [] : low, FRONT[d] ? [...up, ...low] : up);
    blit(im, cimg, ci * CELL * Z, vi * r.h * Z, Z);
  }));
  im.save('rod361_float.png');
  console.log('tips', r.out[0].map((o) => o.tip && o.tip.map((v) => +v.toFixed(1))));
}
// ── 3. 흔들림 ── 오른쪽으로 걷다(12장) 멈춤(8장) — 줄 끝 진자(화면 아래가 중력 · 대 끝은 몸과 같이 움직인다)
{
  const Z = 3, L = 7, r = C.walkSpin, rI = C.idleSpinR;
  const frames = [];
  const SPEED = 95, G = 900, DAMP = 4.5;   // 걷는 속도(px/s) · 중력 · 감쇠
  let px = 0, vx = 0, wx = 0, wy = 0, vy = 0, charX = 0, init = false;
  const steps = [];
  for (let k = 0; k < 24; k++) steps.push({ walk: true, i: k % 12, dt: 0.058 });
  for (let k = 0; k < 14; k++) steps.push({ walk: false, i: Math.floor(k / 4) % 4, dt: 0.07 });
  for (const s of steps) {
    const o = s.walk ? r.out[s.i][0] : rI.out[s.i][0];
    if (!o.tip) continue;
    const tipW = [charX + o.tip[0], o.tip[1]];
    if (!init) { px = tipW[0]; wy = tipW[1] + L; init = true; }
    // 진자 — 끝점(px, wy)이 대 끝에서 L만큼 떨어지게 묶고 중력 · 감쇠로 민다(작은 단계로 쪼갠다)
    const sub = 12;
    for (let q = 0; q < sub; q++) {
      const dt = s.dt / sub;
      vy += G * dt; vx *= Math.exp(-DAMP * dt); vy *= Math.exp(-DAMP * dt);
      let nx = px + vx * dt, ny = wy + vy * dt;
      const dx = nx - tipW[0], dy = ny - tipW[1], l = Math.hypot(dx, dy) || 1;
      nx = tipW[0] + (dx / l) * L; ny = tipW[1] + (dy / l) * L;
      vx = (nx - px) / dt; vy = (ny - wy) / dt; px = nx; wy = ny;
    }
    frames.push({ o, h: s.walk ? r.h : rI.h, tip: [tipW[0] - charX, tipW[1]], end: [px - charX, wy], walk: s.walk });
    if (s.walk) charX += SPEED * s.dt;
  }
  const pick = frames.filter((_, k) => k >= 12);   // 걸음이 자리 잡은 뒤부터
  const per = 13, rowsN = Math.ceil(pick.length / per);
  const im = new Img(per * 40 * Z, rowsN * 74 * Z);
  pick.forEach((f, k) => {
    const [tx, ty] = f.tip.map(Math.round), [ex, ey] = f.end.map(Math.round);
    const dots = [...lineDots(tx, ty, ex, ey), ...floatDots('ball', ex, ey)];
    const cimg = cellImg(Uint8ClampedArray.from(f.o.cell), f.h, [], dots);
    if (!f.walk) cimg.rect(0, f.h - 3, CELL, 3, [210, 80, 60]);   // 멈춘 칸 표시(아래 빨간 띠)
    blit(im, crop(cimg, 12, 6, 40, 74), (k % per) * 40 * Z, Math.floor(k / per) * 74 * Z, Z);
  });
  im.save('rod361_swing.png');
}
console.log('done');
