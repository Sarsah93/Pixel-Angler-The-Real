// 346(12) 머리카락 범위(사용자 코드 셋) · 부위 나누기 시작 도안(지금의 짐작) · 부딪힘 검사 · 시트
import { createRequire } from 'module';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { makeLook, buildParts, voxelize, STAND } from './model.mjs';
import { renderA, raycast, eyeAnchor, stampParts, stampPartsCheck, CELL } from './render.mjs';
import { ANIMS } from './anim.mjs';
const require = createRequire(import.meta.url);
const png = require('../lib_png.cjs');
const OUT = '../../docs/artifacts/vox346/faces12/'; mkdirSync(OUT, { recursive: true });
const X0 = 15, Y0 = 2;
const CODES = [...readFileSync('eye8.mjs', 'utf8').match(/const CODES = \[([\s\S]*?)\n\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const HAIR = readFileSync('hair12.txt', 'utf8').trim().split('\n');
const PARTS = readFileSync('part12.txt', 'utf8').trim().split('\n');
const YAW = { front: 0, quarter: 45, side: 90, quarterL: 315 };
const lookOf = (o) => makeLook(o.sex ?? 'm', { headShape: 'oval2', headForm: 'sd', eyeGap: 3.5, chinMode: 'inside', ...o });
const b0 = buildParts(lookOf({ hairStyle: 'short' }), STAND);
const rel = (code) => { const [, view, , px] = code.split('|'); const [ax, ay] = eyeAnchor(b0, YAW[view]); return [view, px.split(';').map((t) => { const [x, y, c] = t.split(','); return [+x + X0 - ax, +y + Y0 - ay, c]; })]; };
const stamp = {}, hairMask = {};
for (const c of CODES) { const [v, px] = rel(c); stamp[v] = px; }
for (const c of HAIR) { const [v, px] = rel(c); hairMask[v] = px; }
const partMask = {}; for (const c of PARTS) { const [v, px] = rel(c); partMask[v] = px; }
// 부위 나누기 시작 도안 = 사용자가 칠해 보낸 코드(편집기 칸 좌표 그대로)
const partSeed = Object.fromEntries(PARTS.map((l) => { const [, v, , px] = l.split('|'); return [v, px.split(';').map((t) => { const [x, y, c] = t.split(','); return [+x, +y, c]; })]; }));
writeFileSync(OUT + 'stamp12.json', JSON.stringify({ stamp, hairMask, partMask, partSeed }));
const USER = { eyeZ: -1.0, noseZ: -4.2, mouthZ: -7.0, mouthY: -0.5, chinLen: 0.25, neckLen: 0.5, earY: -2.4, earZ: -1.6, femBody: 2 };
for (const [n, o] of [['def', {}], ['user', USER], ['user mouthZ -6.4', { ...USER, mouthZ: -6.4 }], ['user mouthZ -6.0', { ...USER, mouthZ: -6.0 }]]) {
  const r = stampPartsCheck(buildParts(lookOf({ hairStyle: 'short', ...o }), STAND), { stamp, partMask });
  console.log(n, r.ok, JSON.stringify(r.hits.slice(0, 4)), r.hits.length);
}
console.log('stamp', Object.fromEntries(Object.entries(stamp).map(([k, v]) => [k, v.length])), 'mask', Object.fromEntries(Object.entries(hairMask).map(([k, v]) => [k, v.length])), 'seed', Object.fromEntries(Object.entries(partSeed).map(([k, v]) => [k, v.length])));
// ── 막대 막기(시뮬레이터와 같은 절차) — 부딪히면 바꾼 막대를 기본 쪽으로 한 칸씩 되돌린다
export const SHIFT_BARS = [['mouthZ', 0.2, -5.4], ['noseZ', 0.2, -3.6], ['chinLen', 0.25, 0.5], ['mouthY', 0.25, 0], ['eyeZ', 0.2, -1.3], ['foreD', 0.2, 7.2], ['headSize', 0.05, 1], ['eyeGap', 0.25, 3.5]];
const okOf = (o, face) => stampPartsCheck(buildParts(lookOf({ hairStyle: 'short', ...o }), STAND), face).ok;
export function clampBars(o, face) {
  const r = { ...o };
  for (const [k, st, d] of SHIFT_BARS) { let n = 0; while (!okOf(r, face) && r[k] !== undefined && Math.abs(r[k] - d) > 1e-6 && n++ < 40) r[k] = +(r[k] + Math.sign(d - r[k]) * st).toFixed(3); if (okOf(r, face)) break; }
  return r;
}
const UC = clampBars(USER, { stamp, partMask });
console.log('clamped', JSON.stringify(UC));
const FACE = { eye: 'basic', ew: 3, eh: 4, hl: 'screen', mouth: 'lip', brow: 'none', sideInset: 2, stamp, hairMask, partMask };
let DIRS8 = [0, 45, 90, 135, 180, 225, 270, 315];
async function sheet(name, rows, { CW = 34, RH = 30, y0 = 2, x0 = 15, Z = 1, R = null } = {}) {
  const rr = R ?? { renderA, raycast };
  const W = DIRS8.length * CW * Z, H = rows.length * RH * Z, img = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) img.set([156, 191, 120, 255], i * 4);
  rows.forEach((o, ri) => {
    const look = lookOf(o), b = buildParts(look, o.f === undefined ? STAND : ANIMS.walk6.pose(o.f)), vg = voxelize(b);
    DIRS8.forEach((yaw, ci) => {
      const R2 = o.old ? o.old : rr;
      const c = R2.renderA(vg, b, look, yaw, { face: { ...FACE, ...(o.face ?? {}) }, rc: R2.raycast(vg, yaw) });
      for (let y = 0; y < RH; y++) for (let x = 0; x < CW; x++) { const s = ((y + y0) * CELL + x + x0) * 4; if (!c[s + 3]) continue;
        for (let dy = 0; dy < Z; dy++) for (let dx = 0; dx < Z; dx++) img.set(c.subarray(s, s + 4), (((ri * RH + y) * Z + dy) * W + (ci * CW + x) * Z + dx) * 4); }
    });
  });
  png.encode(W, H, Buffer.from(img.buffer), OUT + name);
}
const old = await import('./render_v11.mjs');
const stamp8 = JSON.parse(readFileSync('../../docs/artifacts/vox346/faces8/stamp8.json', 'utf8'));
const HEADS = [{ hairStyle: 'short' }, { hairStyle: 'none', outfit: 'skin' }, { sex: 'f', hairStyle: 'bob' }];
await sheet('drawn12.png', HEADS);
// 사용자 캡처 값: 11차(옛) / 12차(막대 막기 + 머리카락 범위 + 거울 기준점 + 윤곽 정리) — 여 단발 걷기 0 · 2 · 4
const F = { sex: 'f', hairStyle: 'bob', outfit: 'skin', hair: 0x2a2228, femBody: 2 };
await sheet('user12.png', [0, 2, 4].flatMap((f) => [{ ...F, ...USER, f, old, face: { stamp: stamp8, hairMask: undefined } }, { ...F, ...UC, f }]), { CW: 30, RH: 26, x0: 17, y0: 6 });
console.log('sheets ok');
if (process.argv[2] === 'zoom') {
  DIRS8 = [0, 45, 90, 270, 315];
  await sheet('z_cmp12.png', [0, 2].flatMap((f) => [{ ...F, ...USER, f, old, face: { stamp: stamp8, hairMask: undefined } }, { ...F, ...UC, f }]), { CW: 24, RH: 20, x0: 20, y0: 15, Z: 6 });
}
