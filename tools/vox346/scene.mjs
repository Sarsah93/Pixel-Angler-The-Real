// 347 시안 — 속초 집 앞 한 블록을 1px로 다시(땅 무늬는 2D · 집 · 나무 · 가로등 · 벤치 · 차는 복셀 굽기) + 새 캐릭터
// 배치는 지금 게임 화면(docs/artifacts/vox346/bg_town.png)과 같게 — 나란히 견주려고
import { createRequire } from 'module';
import { readFileSync, mkdirSync, writeFileSync } from 'fs';
import { VGrid, bake, blit, hash, KH } from './prop.mjs';
import { makeLook, buildParts, voxelize, STAND } from './model.mjs';
import { renderA, raycast, CELL, GX, GY } from './render.mjs';
import { ANIMS } from './anim.mjs';
const require = createRequire(import.meta.url);
const png = require('../lib_png.cjs');
const OUT = '../../docs/artifacts/vox346/scene347/'; mkdirSync(OUT, { recursive: true });
const W = 640, H = 360, buf = new Int32Array(W * H).fill(0x000000);
const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = c; };
const get = (x, y) => buf[y * W + x];
const shade = (c, k) => (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);

// ── 땅(2D · 1px) ──
const ROAD_Y1 = 20, WALK_Y1 = 74, PATH_X0 = 36, PATH_X1 = 90;
const G = { base: 0x6eae4c, dark: 0x5a9640, deep: 0x487d34, light: 0x88c45e, tip: 0xa2d474 };
let TUFTS = true; const tuftSet = new Set();
function grass(x, y) {
  const n = hash(x >> 1, y >> 1, 7), m = hash(x, y, 3);
  let c = n < 0.18 ? G.dark : n > 0.86 ? G.light : G.base;
  if (m < 0.03) c = G.deep;
  // 풀포기 — 7 × 6 칸마다 하나, 자리는 흔들린다
  const cx = Math.floor(x / 7), cy = Math.floor(y / 6), r = hash(cx, cy, 11);
  if (r < 0.55) {
    const tx = cx * 7 + Math.floor(hash(cx, cy, 12) * 5) + 1, ty = cy * 6 + Math.floor(hash(cx, cy, 13) * 3) + 2;
    if (!TUFTS) return c;
    const dx = x - tx, dy = y - ty;
    if (dx === 0 && dy === 0) tuftSet.add(tx + ',' + ty);
    if (dy === 0 && Math.abs(dx) <= 1) c = G.deep;                       // 뿌리 그늘
    else if (dy === -1 && Math.abs(dx) === 1) c = G.light;               // 양쪽 잎
    else if (dy === -2 && dx === 0) c = G.tip;                           // 가운데 잎 끝
  }
  return c;
}
const S = { mortar: 0xb4a994, a: 0xddd2bd, b: 0xd5c9b2, c: 0xe4dac7, hi: 0xece4d4, sh: 0xc4b8a1 };
function sidewalk(x, y) {
  const by = Math.floor((y - ROAD_Y1) / 9), off = by % 2 ? 8 : 0, bx = Math.floor((x + off) / 16);
  const lx = (x + off) % 16, ly = (y - ROAD_Y1) % 9;
  if (lx === 0 || ly === 0) return S.mortar;
  const t = hash(bx, by, 21), base = t < 0.33 ? S.a : t < 0.66 ? S.b : S.c;
  if (ly === 1) return S.hi;
  if (lx === 15 || ly === 8) return S.sh;
  return hash(x, y, 22) < 0.04 ? S.sh : base;
}
function road(x, y) {
  if (y >= ROAD_Y1 - 3) return y === ROAD_Y1 - 1 ? 0x6d6f76 : 0x9a9ca3;   // 연석
  const n = hash(x, y, 31); let c = n < 0.1 ? 0x3e4149 : n > 0.9 ? 0x5a5d66 : 0x4b4e57;
  if (y >= 7 && y <= 8 && x % 40 < 22) c = 0xe8e6dc;                      // 차선
  return c;
}
// 디딤돌 길 — 셀(12 × 11) 마다 둥근 돌 하나, 돌 사이는 흙
function pathStone(x, y) {
  const cx = Math.floor((x - PATH_X0) / 13), cy = Math.floor(y / 11);
  let best = 1e9, second = 1e9, id = 0;
  for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
    const px = PATH_X0 + i * 13 + 2 + hash(i, j, 41) * 9, py = j * 11 + 2 + hash(i, j, 42) * 7;
    const d = Math.hypot(x - px, (y - py) * 1.15);
    if (d < best) { second = best; best = d; id = i * 97 + j; } else if (d < second) second = d;
  }
  if (second - best < 1.6) return 0x8a7d68;                                // 돌 틈
  const t = hash(id, 0, 43), base = t < 0.33 ? 0xcfc5b0 : t < 0.66 ? 0xc6bba5 : 0xd8cfbc;
  if (second - best < 2.6) return y % 2 ? 0xb3a890 : base;
  return hash(x, y, 44) < 0.05 ? 0xb9ae98 : base;
}
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let c;
  if (y < ROAD_Y1) c = road(x, y);
  else if (y < WALK_Y1 + Math.floor(hash(x >> 2, 0, 51) * 3)) c = sidewalk(x, y);
  else if (x >= PATH_X0 + Math.floor(hash(0, y >> 2, 52) * 3) && x < PATH_X1 - Math.floor(hash(1, y >> 2, 53) * 3)) c = pathStone(x, y);
  else c = grass(x, y);
  put(x, y, c);
}
// 347(2) — 살아 있는 것을 2D로 그리는 시안용 맨땅(풀포기 · 꽃 없이 — 시안판이 흔들리는 풀포기 · 꽃을 그 위에 그린다)
const LIVE = { flowers0: null, pond: { cx: 176, cy: 320, rx: 42, ry: 17 }, flowers: [], tufts: [] };
const inPond = (x, y, m = 0) => ((x - LIVE.pond.cx) / (LIVE.pond.rx + m)) ** 2 + ((y - LIVE.pond.cy) / (LIVE.pond.ry + m)) ** 2 <= 1;
const bare = new Int32Array(W * H);
{ TUFTS = false; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) bare[y * W + x] = buf[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = buf[y * W + x]; if (c === G.deep || c === G.light || c === G.tip) { const isGrass = y >= WALK_Y1 + 3 && !(x >= PATH_X0 - 1 && x < PATH_X1 + 1); if (isGrass) bare[y * W + x] = grass(x, y); } }
  TUFTS = true;
  for (const k of tuftSet) { const [tx, ty] = k.split(',').map(Number); if (ty < WALK_Y1 + 4 || (tx >= PATH_X0 - 2 && tx < PATH_X1 + 2) || inPond(tx, ty, 4) || (tx > 343 && tx < 614 && ty > 214 && ty < 346)) continue; LIVE.tufts.push([tx, ty]); }
}
// 꽃 몇 송이
for (const [fx, fy, col] of LIVE.flowers0 = [[248, 314, 0xe8574a], [256, 318, 0xf2c34a], [262, 313, 0xffffff], [120, 290, 0xf2c34a], [128, 294, 0xe8574a]]) {
  put(fx, fy, col); put(fx + 1, fy, col); put(fx, fy - 1, shade(col, 1.08 > 1 ? 1 : 1)); put(fx, fy + 1, G.deep);
}

// ── 그림자(왼쪽 위 빛 → 오른쪽 아래로) ──
function shadowEllipse(cx, cy, rx, ry, k = 0.78) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1 || x < 0 || y < 0 || x >= W || y >= H) continue;
    buf[y * W + x] = shade(get(x, y), k);
  }
}
function shadowRect(x0, y0, x1, y1, k = 0.8) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = shade(get(x, y), k); }

function bareWithShadows() { const keep = Int32Array.from(buf); buf.set(bare); for (const f of SHADOWS) f(); const out = Int32Array.from(buf); buf.set(keep); return out; }
const SHADOWS = [];
// ── 소품 모형 ──
const sprites = [];   // { spr, x, y(놓는 점 = 바닥 앞 가운데), sort }
// block = 발(놓는 점)이 들어갈 수 없는 칸 [x0, y0, x1, y1](화면 좌표) — 시안판에서 캐릭터 충돌로 쓴다
const props = [];
function place(spr, x, y, block, name) { sprites.push({ draw: () => blit(buf, W, H, spr, x, y), sort: y }); if (name) props.push({ name, spr, x, y, block }); }

// 집 — 벽 270 × 깊이 120 × 높이 64, 맞배지붕(용마루는 x 방향) · 처마 4칸
function house(hand = false) {
  const WX = 262, WD = 118, WH = 62, R = 34, E = 5, g = new VGrid(WX + E * 2, WD + E * 2, WH + R + 6);
  const x0 = E, x1 = E + WX, y0 = E, y1 = E + WD, yMid = (y0 + y1) / 2;
  // 벽 · 기초 · 줄눈(가로 비늘판)
  g.box(x0, y0, 0, x1, y1, WH, (x, y, z) => {
    if (!hand) return z < 5 ? 2 : z % 7 === 0 ? 31 : 1;
    // 손맛 — 기초는 돌 쌓기, 비늘판 줄은 판마다 이음이 다르고, 처마 밑은 그늘 띠, 창 아래로 빗물 자국
    if (z < 5) return (x + (z > 2 ? 5 : 0)) % 11 === 0 || z === 2 ? 37 : hash(x >> 2, z, 81) < 0.2 ? 38 : 2;
    if (z >= WH - 14 && z < WH - 5 && y === y1 - 1) return z >= WH - 10 ? 35 : 39;   // 처마 그늘
    if (z % 7 === 0) return hash(x >> 3, z, 82) < 0.1 ? 1 : 31;
    if (y === y1 - 1 && [x0 + 98, x0 + 113, x0 + 205, x0 + 222].some((sx) => Math.abs(x - sx) < 1) && z > 6 && z < 18 && hash(x, z >> 1, 84) < 0.7) return 36;
    return 1;
  });
  // 박공(옆 삼각벽)
  g.fill(x0, y0, WH, x1, y1, WH + R, (x, y, z) => z - WH <= R * (1 - Math.abs(y - yMid) / (WD / 2)) - 1, 1);
  // 지붕 — 두께 4, 기와 줄(5칸마다 짙은 줄 · 어긋난 이음)
  const roofZ = (y) => WH + R * (1 - Math.abs(y - yMid) / (WD / 2 + E)) ;
  g.fill(x0 - E, y0 - E, WH - 2, x1 + E, y1 + E, WH + R + 4, (x, y, z) => { const rz = roofZ(y); return z <= rz + 2 && z >= rz - 2; }, (x, y) => {
    const d = Math.abs(y - yMid); if (d < 1.5) return 5;                            // 용마루
    if (!hand) { const row = Math.floor(d / 5), lx = (x + (row % 2) * 6) % 12; return (d % 5) < 1 ? 4 : lx === 0 ? 4 : hash(x >> 2, row, 61) < 0.12 ? 32 : 3; }
    // 손맛 기와 — 줄 높이 5 고정 · 장마다 폭 8 ~ 12 · 장 윗줄 밝게 · 아랫단 그늘이 장 양끝에서 둥글게 말림 · 장마다 세 톤 · 이끼는 처마 쪽 아랫귀에 2칸
    const row = Math.floor((d - 1.5) / 5), ld = Math.floor(d - 1.5) - row * 5, off = Math.floor(hash(row, 1, 63) * 10);
    let tx = 0, tw = 8 + Math.floor(hash(row, 0, 64) * 5), t0 = -off; while (t0 + tw <= x) { t0 += tw; tx++; tw = 8 + Math.floor(hash(row, tx, 64) * 5); }
    const lx = x - t0, r = hash(row, tx, 66);
    if (ld === 4) return 4;                                                         // 아랫단 그늘
    if (ld === 3 && (lx === 0 || lx === tw - 1)) return 4;                          // 둥글게 말린 끝
    if (lx === tw - 1 && ld >= 1) return 4;                                         // 이음
    if (r < 0.07 && row > 3 && ld === 3 && lx >= 1 && lx <= 2) return 34;           // 이끼
    if (ld === 0) return r > 0.8 ? 32 : 41;                                         // 윗줄 빛
    return r > 0.82 ? 32 : r < 0.16 ? 40 : 3;
  });
  // 굴뚝
  g.box(x1 - 50, yMid + 6, WH, x1 - 40, yMid + 15, WH + R + 6, 10);
  // 문(쌍 여닫이 · 한 칸 들어감) · 창 둘 · 앞 디딤
  const dx0 = x0 + 150, dx1 = dx0 + 34;
  g.box(dx0 - 2, y1 - 1, 0, dx1 + 2, y1, 48, 7);
  g.box(dx0, y1 - 1, 5, dx1, y1, 46, (x, y, z) => (x === dx0 + 16 || x === dx0 + 17 ? 7 : z % 9 === 0 ? 33 : 6));
  g.box(dx0, y1 - 2, 5, dx1, y1 - 1, 46, 6);
  g.set(dx0 + 13, y1 - 1, 24, 16); g.set(dx0 + 20, y1 - 1, 24, 16);                // 손잡이
  for (const wx of [x0 + 95, x0 + 195]) {
    g.box(wx - 2, y1 - 1, 18, wx + 40, y1, 46, 9);
    g.box(wx, y1 - 2, 20, wx + 38, y1, 44, (x, y, z) => (x === wx + 19 ? 9 : y === y1 - 1 ? 0 : 8));
    for (let x = wx; x < wx + 38; x++) for (let z = 20; z < 44; z++) if (x !== wx + 19) g.set(x, y1 - 1, z, 0);
    g.box(wx - 3, y1, 16, wx + 41, y1 + 3, 18, 9);                                  // 창턱
  }
  return bake(g, { 34: 0x667a55, 41: 0x4a6aa2, 35: 0xb9ad95, 36: 0xdcd2ba, 37: 0x7a7168, 38: 0xa8a097, 39: 0xd2c7ae, 40: 0x395888, 1: 0xeee5cf, 31: 0xd9ceb4, 2: 0x9c938a, 3: 0x3f6198, 4: 0x34507f, 32: 0x4a6ca4, 5: 0x2b3f63, 6: 0x7b4a2a, 33: 0x6a3f24, 7: 0x553320, 8: 0xa6d3ec, 9: 0xf3f0e7, 10: 0x9c6a52, 16: 0xd7b04a }, { flat: new Set([1, 31, 2, 6, 33, 7, 8, 9, 10, 35, 36, 37, 38, 39]) });
}
function tree(r = 24, h = 40) {
  const g = new VGrid(r * 2 + 8, r * 2 + 8, h + r * 2 + 4), c = r + 4;
  g.cylZ(c, c, 3.2, 0, h - 4, (x, y, z) => (hash(x, z >> 1, 71) < 0.2 ? 41 : 11));
  g.cylZ(c, c, 4.5, 0, 3, 41);
  const blobs = [[0, 0, h + r * 0.75, r, r * 0.9, r * 0.82], [-r * 0.45, r * 0.15, h + r * 0.5, r * 0.62, r * 0.6, r * 0.55], [r * 0.48, r * 0.1, h + r * 0.55, r * 0.62, r * 0.6, r * 0.55], [0, r * 0.3, h + r * 1.2, r * 0.6, r * 0.55, r * 0.5]];
  for (const [bx, by, bz, rx, ry, rz] of blobs) g.ellipsoid(c + bx, c + by, bz, rx, ry, rz, (x, y, z) => { const n = hash(x >> 2, y >> 2, z >> 2); return n < 0.25 ? 13 : n > 0.85 ? 14 : 12; });
  // 잎 덩어리 가장자리를 들쭉날쭉하게
  for (let z = 0; z < g.h; z++) for (let y = 0; y < g.d; y++) for (let x = 0; x < g.w; x++) { const m = g.get(x, y, z); if ((m === 12 || m === 13 || m === 14) && hash(x, y, z) < 0.18 && [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1]].some(([a, b, cc]) => !g.get(x + a, y + b, z + cc))) g.set(x, y, z, 0); }
  return bake(g, { 11: 0x6b4a30, 41: 0x58391f, 12: 0x4f9a3c, 13: 0x3e7f31, 14: 0x6cb24a }, { flat: new Set([11, 41]), anchor: [c, c + 3] });
}
function conifer() {
  const g = new VGrid(30, 30, 78), c = 15;
  g.cylZ(c, c, 2.6, 0, 14, 11);
  for (let z = 10; z < 76; z++) { const t = (z - 10) / 66, rr = 13 * (1 - t) + 1.2 * Math.sin(t * Math.PI * 7) * (1 - t); g.cylZ(c, c, Math.max(1, rr), z, z + 1, (x, y) => (hash(x, y, z >> 1) < 0.3 ? 24 : 23)); }
  return bake(g, { 11: 0x6b4a30, 23: 0x3f8a52, 24: 0x2f6e42 }, { flat: new Set([11]), anchor: [c, c + 3] });
}
function lamp() {
  const g = new VGrid(16, 12, 96), c = 6;
  g.cylZ(c, c, 2.2, 0, 90, 15); g.cylZ(c, c, 3.6, 0, 4, 15);
  g.box(c - 1, c - 1, 86, c + 9, c + 1, 89, 15);
  g.box(c + 5, c - 2, 80, c + 10, c + 3, 86, 16); g.box(c + 4, c - 3, 86, c + 11, c + 4, 88, 15);
  return bake(g, { 15: 0x3a3d45, 16: 0xf3e7b0 }, { flat: new Set([15, 16]), anchor: [c, c + 3] });
}
function bench() {
  const g = new VGrid(46, 16, 24);
  for (const lx of [3, 40]) { g.box(lx, 3, 0, lx + 3, 14, 10, 18); g.box(lx, 2, 10, lx + 3, 4, 22, 18); }
  for (let i = 0; i < 3; i++) g.box(1, 5 + i * 3, 10, 45, 7 + i * 3, 12, 17);
  for (let i = 0; i < 2; i++) g.box(1, 2, 14 + i * 4, 45, 4, 17 + i * 4, 17);
  return bake(g, { 17: 0xa8763f, 18: 0x2f3136 }, { flat: new Set([17, 18]) });
}
function car() {
  const g = new VGrid(84, 40, 34);
  g.fill(2, 4, 6, 82, 38, 20, (x, y, z) => { const ex = Math.max(0, Math.abs(x - 42) - 34), ez = Math.max(0, z - 15); return ex * ex + ez * ez < 30; }, 19);
  g.fill(18, 6, 18, 64, 36, 32, (x, y, z) => { const t = (z - 18) / 14; return x > 18 + t * 9 && x < 64 - t * 7 && y > 6 + t * 2 && y < 36 - t * 2; }, (x, y, z) => (z > 29 ? 19 : 20));
  for (const wx of [18, 64]) for (const wy of [3, 35]) g.fill(wx - 8, wy - 2, 0, wx + 8, wy + 3, 14, (x, y, z) => (x - wx) ** 2 + (z - 7) ** 2 < 49, 21);
  g.box(2, 34, 10, 7, 38, 14, 22); g.box(77, 34, 10, 82, 38, 14, 22);
  return bake(g, { 19: 0x3f72c9, 20: 0x9cc2d6, 21: 0x2a2a2e, 22: 0xf6f0d0 }, {});
}

// ── 놓기(지금 화면과 같은 자리) ──
const H_ = house();
shadowRect(345 + 8, 340, 620, 346, 0.82); shadowRect(612, 150, 620, 342, 0.86); SHADOWS.push(() => { shadowRect(345 + 8, 340, 620, 346, 0.82); shadowRect(612, 150, 620, 342, 0.86); });
place(H_, 478, 343, [347, 220, 610, 341], 'house');
props.push({ name: 'houseB', spr: house(true), x: 478, y: 343, block: [347, 220, 610, 341] });
for (const [tx, ty, r, hh] of [[193, 196, 26, 38], [320, 66, 18, 30]]) { shadowEllipse(tx + 6, ty, r * 0.9, 5); SHADOWS.push(() => shadowEllipse(tx + 6, ty, r * 0.9, 5)); place(tree(r, hh), tx, ty, [tx - 6, ty - 4, tx + 7, ty + 3], 'tree'); }
shadowEllipse(262, 262, 12, 4); SHADOWS.push(() => shadowEllipse(262, 262, 12, 4)); place(conifer(), 258, 262, [252, 258, 265, 265], 'conifer');
for (const lx of [54, 566]) { shadowEllipse(lx + 4, 62, 6, 2); SHADOWS.push(() => shadowEllipse(lx + 4, 62, 6, 2)); place(lamp(), lx, 62, [lx - 4, 58, lx + 5, 65], 'lamp'); }
shadowRect(140, 70, 186, 73, 0.82); SHADOWS.push(() => shadowRect(140, 70, 186, 73, 0.82)); place(bench(), 162, 68, [139, 55, 186, 70], 'bench');
shadowEllipse(452, 18, 44, 5, 0.75); SHADOWS.push(() => shadowEllipse(452, 18, 44, 5, 0.75)); place(car(), 448, 16, [404, 0, 492, 19], 'car');

// ── 새 캐릭터(복셀 시안 · 기본 막대) ──
function charSprite(sex, hs, yaw, pose, extra = {}) {
  const look = makeLook(sex, { headShape: 'oval2', headForm: 'sd', eyeGap: 3.5, chinMode: 'inside', hairStyle: hs, outfit: 'clothes', ...extra });
  const b = buildParts(look, pose), vg = voxelize(b);
  const stamp = JSON.parse(readFileSync('../../docs/artifacts/vox346/faces12/stamp12.json', 'utf8'));
  const c = renderA(vg, b, look, yaw, { face: { eye: 'basic', ew: 3, eh: 4, mouth: 'lip', brow: 'none', sideInset: 2, stamp: stamp.stamp, hairMask: stamp.hairMask, partMask: stamp.partMask }, rc: raycast(vg, yaw) });
  const px = new Int32Array(CELL * CELL).fill(-1);
  for (let i = 0; i < CELL * CELL; i++) if (c[i * 4 + 3]) px[i] = (c[i * 4] << 16) | (c[i * 4 + 1] << 8) | c[i * 4 + 2];
  return { w: CELL, h: CELL, px, ox: GX, oy: GY };
}
// 배경만(캐릭터 없이) — 시뮬레이터 「게임 화면」 칸이 고른 캐릭터를 그 위에 걷게 한다
const ground = Int32Array.from(buf);
sprites.sort((a, b) => a.sort - b.sort).forEach((s) => s.draw());
writePng(buf, 'scene1_bg.png');
writePng(ground, 'scene1_ground.png');
// 맨땅 위에도 나무 그림자는 그대로(나무 자리는 같다)
writePng(bareWithShadows(), 'scene1_ground2d.png');
writeFileSync(OUT + 'live1.json', JSON.stringify({ pond: LIVE.pond, tufts: LIVE.tufts, flowers: LIVE.flowers0.map(([x, y, c]) => [x, y, c]) }));
// 소품 판(가로로 이어 붙임) + 자리표 — 시안판이 캐릭터와 발 높이(y)로 함께 줄 세워 그린다(가림)
{
  let AW = 0, AH = 0; for (const p of props) { AW += p.spr.w + 2; AH = Math.max(AH, p.spr.h); }
  const at = Buffer.alloc(AW * AH * 4), man = []; let ax = 0;
  for (const p of props) {
    for (let v = 0; v < p.spr.h; v++) for (let u = 0; u < p.spr.w; u++) { const c = p.spr.px[v * p.spr.w + u]; if (c < 0) continue; const o = (v * AW + ax + u) * 4; at[o] = (c >> 16) & 255; at[o + 1] = (c >> 8) & 255; at[o + 2] = c & 255; at[o + 3] = 255; }
    man.push({ n: p.name, sx: ax, sw: p.spr.w, sh: p.spr.h, dx: p.x - p.spr.ox, dy: p.y - p.spr.oy, y: p.y, b: p.block });
    ax += p.spr.w + 2;
  }
  png.encode(AW, AH, at, OUT + 'props1.png');
  writeFileSync(OUT + 'props1.json', JSON.stringify(man));
}
buf.set(ground);
const chars = [['f', 'long', 90, ANIMS.walk6.pose(1), 230, 58, { hair: 0x2a2228 }], ['m', 'short', 0, STAND, 62, 230, {}]];
for (const [sx, hs, yaw, pose, x, y, ex] of chars) { shadowEllipse(x + 2, y, 9, 3, 0.72); place(charSprite(sx, hs, yaw, pose, ex), x, y); }
sprites.sort((a, b) => a.sort - b.sort).forEach((s) => s.draw());
function writePng(b, name) { const o = Buffer.alloc(W * H * 4); for (let i = 0; i < W * H; i++) { const c = b[i]; o[i * 4] = (c >> 16) & 255; o[i * 4 + 1] = (c >> 8) & 255; o[i * 4 + 2] = c & 255; o[i * 4 + 3] = 255; } png.encode(W, H, o, OUT + name); }
const rgba = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) { const c = buf[i]; rgba[i * 4] = (c >> 16) & 255; rgba[i * 4 + 1] = (c >> 8) & 255; rgba[i * 4 + 2] = c & 255; rgba[i * 4 + 3] = 255; }
png.encode(W, H, rgba, OUT + 'scene1.png');
// 2배 확대본(확인용)
const Z = 2, z2 = Buffer.alloc(W * Z * H * Z * 4);
for (let y = 0; y < H * Z; y++) for (let x = 0; x < W * Z; x++) rgba.copy(z2, (y * W * Z + x) * 4, ((y / Z | 0) * W + (x / Z | 0)) * 4, ((y / Z | 0) * W + (x / Z | 0)) * 4 + 4);
png.encode(W * Z, H * Z, z2, OUT + 'scene1_x2.png');
console.log('ok', sprites.length);
