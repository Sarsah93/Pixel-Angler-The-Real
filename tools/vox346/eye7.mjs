// 346(7) 눈 도트 편집기 재료 — 눈 없는 머리 그림(맨머리 · 짧은 · 단발 × 옆 · 대각선 · 정면) + 미리 찍은 도안(편집기 시작점) + 대각선 중간 도안 시트
import { createRequire } from 'module';
import { mkdirSync, writeFileSync } from 'fs';
import { makeLook, buildParts, voxelize, STAND } from './model.mjs';
import { renderA, raycast, projector, ramp, mix, eyeAnchor, CELL } from './render.mjs';
import { readFileSync } from 'fs';
const require = createRequire(import.meta.url);
const png = require('../lib_png.cjs');
const OUT = '../../docs/artifacts/vox346/faces7/'; mkdirSync(OUT, { recursive: true });
const CW = 34, RH = 30, X0 = 15, Y0 = 2;
const HEADS = { bald: { hairStyle: 'none', outfit: 'skin' }, short: { hairStyle: 'short' }, bob: { sex: 'f', hairStyle: 'bob' } };
const VIEWS = { side: 90, quarter: 45, quarterL: 315, front: 0 };
const FACE0 = { eye: 'basic', ew: 3, eh: 4, mouth: 'lip', brow: 'none', blush: false, noEyes: true };
const crop = (c) => { const o = new Uint8ClampedArray(CW * RH * 4); for (let y = 0; y < RH; y++) for (let x = 0; x < CW; x++) { const s = ((y + Y0) * CELL + x + X0) * 4; o.set(c.subarray(s, s + 4), (y * CW + x) * 4); } return o; };
const isHead = (B, u, v) => { const h = B.rc.hit[v * CELL + u]; return h >= 0 && (B.vg.part[h] === 'head' || B.vg.part[h] === 'hair'); };
const ir = ramp(0x5a3b26);
const skr = ramp(0xf0c8a0);
// 346(10) 살 칸 — 피부 밝음 S · 기본 s · 그늘 d · 살 테두리 O · 깎기 X(투명 — 편집기는 바탕색으로 보인다)
export const COLORS = { L: 0x2a1d26, P: ir[1], p: mix(ir[2], ir[3], 0.6), W: 0xf4f0ea, H: 0xffffff, B: 0x231a22, K: mix(skr[2], 0xe0606a, 0.42), S: skr[3], s: skr[2], d: skr[1], O: skr[0], X: 0x9cbf78 };
const meta = {};
for (const [hk, h] of Object.entries(HEADS)) for (const [vk, yaw] of Object.entries(VIEWS)) {
  const look = makeLook(h.sex ?? 'm', { headShape: 'oval2', headForm: 'sd', eyeGap: 3.5, chinMode: 'inside', ...h }), b = buildParts(look, STAND), vg = voxelize(b), rc = raycast(vg, yaw);
  const img = crop(renderA(vg, b, look, yaw, { face: FACE0, rc }));
  png.encode(CW, RH, Buffer.from(img.buffer), `${OUT}base_${hk}_${vk}.png`);
  const P = projector(rc), B = { rc, vg };
  const eyes = b.eyes.map((q) => P(q.p)), nose = P(b.nose.p);
  const top = Math.max(...eyes.map((e) => e[1])) - 2;
  let edge = 0; for (let u = CELL - 1; u > 0; u--) if (isHead(B, u, top + 1)) { edge = u; break; }
  meta[`${hk}_${vk}`] = { anchor: (() => { const [u, v] = eyeAnchor(b, vk === 'quarterL' ? 45 : yaw); return [u, v]; })(), top: top - Y0, edge: edge - X0, nose: nose[0] - X0, eyes: eyes.map(([u, v]) => [u - X0, v - Y0]) };
}
// 도안 — 옆모습(오른쪽을 본다 · 왼쪽 열 = 귀 쪽)
const SIDE = {
  A: ['..LL', '.LWP', 'LWPP', '..pp'], B: ['..LL', '.LWP', 'LWWP', '...p'], C: ['..LL', '.LPW', 'LPPW', '..p.'], D: ['.LLL', 'LLWP', '.WPP', '..pp'],
};
// 대각선 — [가까운 눈(화면 왼쪽 · 귀 쪽 = 왼쪽), 먼 눈(화면 오른쪽 · 귀 쪽 = 오른쪽)]
const QUARTER = {
  QA: [['LLL', 'WHP', 'WPP', 'Wpp'], ['LL', 'HP', 'PP', 'pp']],
  QB: [['LLL', 'WHP', 'WPP', 'Wpp'], ['L', 'P', 'P', 'p']],
  QC: [['LLL', 'WHP', 'WPP', 'Wpp'], ['LLL', 'HPW', 'PPW', 'ppW']],
  // 중간 도안 — 정면 눈과 옆모습 「<」의 사이
  M1: [['LLL', 'WHP', 'WPP', 'Wpp'], ['LLL', 'HP.', 'PP.', 'pp.']],          // 가까운 눈 정면 · 먼 눈 2칸 + 윗눈꺼풀이 귀 쪽으로 한 칸 더(꺾쇠 기미)
  M2: [['.LLL', 'LWHP', '.WPP', '.Wpp'], ['LLL', 'HP.', 'PP.', 'pp.']],     // 가까운 눈도 귀 쪽 눈꼬리가 한 칸 아래로(옆모습 꼭짓점의 반)
  M3: [['.LLL', 'LWHP', '.WPP', '..pp'], ['LL', 'HPL', 'PP.', 'pp.']],      // 가까운 눈 아래 흰자 줄임 · 먼 눈 눈꺼풀이 귀 쪽 아래로 꺾임(작은 「<」 반대편)
  M4: [['LLL', 'HPW', 'PPW', 'ppW'], ['LL', 'HP', 'PP', 'pp']],             // 두 눈 모두 코 쪽을 본다 — 가까운 눈 흰자가 코 반대(귀) 쪽 … 시선이 화면 오른쪽
};
const FRONT = { F: [['LLL', 'WHP', 'WPP', 'Wpp'], ['LLL', 'PHW', 'PPW', 'ppW']] };
const toPx = (pat, x, y) => pat.flatMap((row, r) => [...row].map((ch, k) => (ch in COLORS ? [x + k, y + r, ch] : null)).filter(Boolean));
const presets = {};
for (const hk of Object.keys(HEADS)) {
  const m = meta[`${hk}_side`];
  for (const [k, pat] of Object.entries(SIDE)) { const w = Math.max(...pat.map((r) => r.length)); presets[`${hk}_side_${k}`] = toPx(pat, m.edge - 2 - (w - 1), m.top); }
  const q = meta[`${hk}_quarter`];
  for (const [k, [near, far]] of Object.entries(QUARTER)) {
    const nw = near[0].length, fw = far[0].length;
    let fx = q.nose - 1 + 1 + 1;
    if (fx + fw - 1 > q.edge - 1) fx = q.edge - 1 - (fw - 1);
    const nx = Math.min(q.nose - 1 - 1 - nw + 1, fx - 2 - nw);   // 두 눈 사이(콧대) 2칸은 늘 지킨다
    presets[`${hk}_quarter_${k}`] = [...toPx(near, nx, q.top), ...toPx(far, fx, q.top)];
  }
  // 대각선 왼쪽 아래 — 오른쪽 아래의 거울(모형이 좌우 대칭 · 크롭 가운데 = 16.5)
  for (const k of Object.keys(QUARTER)) {
    const m = presets[`${hk}_quarter_${k}`].map(([x, y, c]) => [33 - x, y, c]);
    // 빛은 거울로 오른쪽 위로 가므로 화면 왼쪽 위(사용자 결정)로 되돌린다 — 왼쪽 이웃 눈동자와 맞바꾼다
    const at = new Map(m.map((q) => [`${q[0]},${q[1]}`, q]));
    for (const q of m) if (q[2] === 'H') { const l = at.get(`${q[0] - 1},${q[1]}`); if (l && l[2] === 'P') { l[2] = 'H'; q[2] = 'P'; } }
    presets[`${hk}_quarterL_${k}`] = m;
  }
  // 8차 찍은 눈(지금 적용 중) — 기준점 상대 칸을 이 머리 · 방향의 크롭 칸으로
  const ST = JSON.parse(readFileSync('../../docs/artifacts/vox346/faces8/stamp8.json', 'utf8'));
  for (const vk of ['side', 'quarter', 'quarterL', 'front']) {
    const src = ST[vk === 'quarterL' ? 'quarter' : vk]; if (!src) continue;
    const [ax, ay] = meta[`${hk}_${vk}`].anchor;
    presets[`${hk}_${vk}_U`] = src.map(([dx, dy, c]) => { const u = vk === 'quarterL' ? CELL - 1 - (ax + dx) : ax + dx; return [u - X0, ay + dy - Y0, c]; });
  }
  const f = meta[`${hk}_front`], [l, r] = [...f.eyes].sort((a, b) => a[0] - b[0]);
  presets[`${hk}_front_F`] = [...toPx(FRONT.F[0], l[0] - 1, f.top), ...toPx(FRONT.F[1], r[0] - 1, f.top)];
}
writeFileSync(OUT + 'presets.json', JSON.stringify({ CW, RH, colors: Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, '#' + v.toString(16).padStart(6, '0')])), meta, presets }));
// 대각선 중간 도안 시트(QA · M1 ~ M4) — 머리 셋. 눈 없는 머리 그림 위에 도안을 찍는다
const rows = ['QA', 'M1', 'M2', 'M3', 'M4'], heads = Object.keys(HEADS);
const W = heads.length * CW, H = rows.length * RH, sh = new Uint8ClampedArray(W * H * 4);
const hexRGB = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255, 255];
rows.forEach((rk, ri) => heads.forEach((hk, ci) => {
  const { readFileSync } = require('fs');
  const b = png.decode(`${OUT}base_${hk}_quarter.png`), d = b.data ?? b.pixels ?? b.rgba ?? b.px;
  for (let y = 0; y < RH; y++) for (let x = 0; x < CW; x++) { const s = (y * CW + x) * 4; const px = d[s + 3] ? [d[s], d[s + 1], d[s + 2], 255] : [156, 191, 120, 255]; sh.set(px, ((ri * RH + y) * W + ci * CW + x) * 4); }
  for (const [x, y, ch] of presets[`${hk}_quarter_${rk}`]) { if (x < 0 || y < 0 || x >= CW || y >= RH) continue; const s = (y * CW + x) * 4; if (!d[s + 3]) continue; sh.set(hexRGB(COLORS[ch]), ((ri * RH + y) * W + ci * CW + x) * 4); }
}));
png.encode(W, H, Buffer.from(sh.buffer), OUT + 'mid7.png');
console.log('ok', Object.keys(presets).length);
