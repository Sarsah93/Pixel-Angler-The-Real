/**
 * @file bake_umbrella_canopy.mjs
 * @description 359(3) 우산 갓 그림 — 매끈한 수학 곡면을 화면 칸마다 직접 쏘아 「명암 단계 지도」로 굽는다.
 *
 * 사용자 결정(359(3) — 시안 `docs/mockups/umbrella359/`):
 *  - 모양 = 옆에서 본 반원 돔(그리는 각 6°) · 크기 = 사람 폭의 2배(지름 44칸) · 돔 높이 = 지름의 1/3
 *  - 살 8 · 살 끝 뾰족 · 살 사이 오목 · 판 명암은 빛 방향대로(왼쪽 위 빛 · 판마다 한 색)
 *  - 갓은 따로 그린 그림 — 복셀 인형은 대 · 손잡이만 들고, 게임이 텍스처를 만들 때 대 꼭대기에 얹는다(`vox/UmbrellaCanopy.ts`).
 *
 * 왜 복셀이 아닌가(359(3) 진단): 두께 1.6칸 껍데기를 64칸 화면에 찍으면 점마다 법선이 튀어 겉면이 얼룩지고,
 *  겉면 · 안쪽 면이 같은 줄에서 번갈아 보이며, 살이 점선으로 끊기고, 물결 가장자리가 들쭉날쭉했다.
 *
 * 출력: `packages/client-pc/src/data/UmbrellaCanopyArt.ts`(자동 생성 — 손으로 고치지 않는다)
 *  글자 = 칸의 명암 단계 — `.` 비었음 · `o` 테(바깥 1칸 · 꼭지) · `1` 그늘 · `2` 기본 · `3` 밝음 · `u` 안쪽 면 ·
 *         `a` 밝은 판 위 살 · `b` 기본 판 위 살 · `c` 그늘 판 위 살. 색은 게임이 우산 색의 단계(`ramp`)로 칠한다.
 *
 * 사용: node tools/bake_umbrella_canopy.mjs [--d 44] [--pitch 6]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'packages/client-pc/src/data/UmbrellaCanopyArt.ts');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? Number(process.argv[i + 1]) : d; };
const D = arg('--d', 44), PITCH = arg('--pitch', 6);

const R = D / 2, Hd = D / 3, p = (PITCH * Math.PI) / 180, cp = Math.cos(p), sp = Math.sin(p);
const NOTCH = 0.10, LIFT = 0.07 * R, SEG = Math.PI / 4;
/** 가장 가까운 살까지의 각(0 ~ π/8) */
const ribA = (th) => { const a = ((th % SEG) + SEG) % SEG; return Math.min(a, SEG - a); };
/** 가장자리 반지름 — 살 끝 R(뾰족) · 살 사이 (1 − NOTCH)R(오목한 호) */
const rimR = (phi) => R * (1 - NOTCH * Math.sin(phi * 4));
/** 곡면 — rho = 가장자리까지 비율 · z = 돔 높이(살 사이 가장자리는 조금 들린다) */
const surf = (x, y) => {
  const r = Math.hypot(x, y), phi = ribA(Math.atan2(y, x)), rho = r / rimR(phi);
  return { rho, z: Hd * (1 - rho * rho) + LIFT * Math.sin(phi * 4) * rho * rho * rho };
};
/** 화면(x, 아래로 y) — 원점 = 갓 가장자리 가운데(대가 꽂히는 자리) · y = 보는 사람 쪽 */
const proj = (x, y, z) => [x, y * sp - z * cp];

const W = Math.ceil(D) + 6, top = Math.floor(proj(0, -R, Hd)[1] - R * sp - 4), bot = Math.ceil(R * sp + 4);
const H = bot - top, ox = Math.floor(W / 2);
const tone = new Int8Array(W * H).fill(-1);   // -1 비었음 · 1 그늘 · 2 기본 · 3 밝음 · 4 안쪽
const dep = new Float32Array(W * H).fill(1e9);
const L = (() => { const v = [-0.55, 0.35, 0.76]; const n = Math.hypot(...v); return v.map((a) => a / n); })();   // 왼쪽 위 · 앞에서 오는 빛
const nrmAt = (x, y) => {
  const e = 0.05;
  const zx = (surf(x + e, y).z - surf(x - e, y).z) / (2 * e), zy = (surf(x, y + e).z - surf(x, y - e).z) / (2 * e);
  const n = [-zx, -zy, 1], l = Math.hypot(...n);
  return n.map((a) => a / l);
};
const SS = 4;   // 칸마다 4 × 4 — 절반 넘게 덮인 칸만 칠한다(매끈한 윤곽)
for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
  let cover = 0, sumL = 0, under = 0, dmin = 1e9;
  for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
    const X = px - ox + (sx + 0.5) / SS, Y = py + top + (sy + 0.5) / SS;
    let prev = null;
    for (let t = -2 * D; t < 2 * D; t += 0.15) {
      const x = X, y = Y * sp - t * cp, z = -Y * cp - t * sp;
      const s = surf(x, y);
      if (s.rho > 1) { prev = null; continue; }
      const f = z - s.z;
      if (prev !== null && Math.sign(f) !== Math.sign(prev)) {
        cover++; dmin = Math.min(dmin, t);
        if (prev > 0) {   // 위에서 닿음 = 겉면 — 살 사이 판(가운데 각)의 법선으로 판마다 평평하게
          const th = Math.atan2(y, x), k = Math.floor(th / SEG), thc = (k + 0.5) * SEG, r = Math.hypot(x, y);
          const n = nrmAt(r * Math.cos(thc), r * Math.sin(thc));
          sumL += Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
        } else under++;
        break;
      }
      prev = f;
    }
  }
  if (cover * 2 < SS * SS) continue;
  const i = py * W + px; dep[i] = dmin;
  if (under * 2 > cover) { tone[i] = 4; continue; }
  const l = sumL / (cover - under);
  tone[i] = l > 0.86 ? 3 : l > 0.62 ? 2 : 1;
}
// 살 8 — 꼭지에서 살 끝까지 곡선을 촘촘히 찍는다(보이는 겉면만)
const rib = new Uint8Array(W * H);
for (let k = 0; k < 8; k++) {
  const th = k * SEG;
  for (let r = 0.6; r <= R; r += 0.05) {
    const x = r * Math.cos(th), y = r * Math.sin(th), z = surf(x, y).z + 0.01;
    const [sx, sy] = proj(x, y, z), px = Math.floor(sx + ox), py = Math.floor(sy - top);
    if (px < 0 || py < 0 || px >= W || py >= H) continue;
    const i = py * W + px;
    if (tone[i] < 0 || tone[i] === 4) continue;
    if (-(y * cp + z * sp) <= dep[i] + 0.6) rib[i] = 1;
  }
}
const filled = (x, y) => x >= 0 && y >= 0 && x < W && y < H && tone[y * W + x] >= 0;
const rows = [];
for (let y = 0; y < H; y++) {
  let s = '';
  for (let x = 0; x < W; x++) {
    const i = y * W + x, t = tone[i];
    if (t < 0) { s += '.'; continue; }
    if (!filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1)) { s += 'o'; continue; }
    if (t === 4) { s += 'u'; continue; }
    s += rib[i] ? (t === 3 ? 'a' : t === 2 ? 'b' : 'c') : String(t);
  }
  rows.push(s.split(''));
}
// 꼭지(물미) — 꼭대기 위로 2칸
const [ax, ay] = proj(0, 0, Hd), apx = Math.round(ax + ox - 0.5), apy = Math.round(ay - top);
let pad = 0;
for (let d = 1; d <= 2; d++) { if (apy - d < 0) pad++; }
const out = [...Array.from({ length: pad }, () => '.'.repeat(W).split('')), ...rows];
for (let d = 1; d <= 2; d++) out[apy - d + pad][apx] = 'o';
// 빈 줄 · 빈 열 다듬기
const lines = out.map((r) => r.join(''));
let y0 = 0; while (y0 < lines.length && !/[^.]/.test(lines[y0])) y0++;
let y1 = lines.length - 1; while (y1 > y0 && !/[^.]/.test(lines[y1])) y1--;
let x0 = W, x1 = 0;
for (let y = y0; y <= y1; y++) { const m = lines[y].search(/[^.]/), n = lines[y].length - 1 - [...lines[y]].reverse().join('').search(/[^.]/); if (m >= 0) { x0 = Math.min(x0, m); x1 = Math.max(x1, n); } }
const art = lines.slice(y0, y1 + 1).map((l) => l.slice(x0, x1 + 1));
const OX = ox - x0, OY = -top + pad - y0;

fs.writeFileSync(OUT, `/**
 * @file UmbrellaCanopyArt.ts
 * @description 359(3) 우산 갓 명암 단계 지도 (자동 생성 — \`node tools/bake_umbrella_canopy.mjs\` · 수동 편집 금지)
 *
 * 옆에서 본 반원 돔 · 지름 ${D}칸 · 그리는 각 ${PITCH}° · 살 8(살 끝 뾰족 · 사이 오목) · 판 명암은 빛 방향대로.
 * 글자: \`.\` 비었음 · \`o\` 테 · \`1\` 그늘 · \`2\` 기본 · \`3\` 밝음 · \`u\` 안쪽 면 · \`a\` \`b\` \`c\` 밝은 · 기본 · 그늘 판 위 살.
 * (\`CANOPY_OX\`, \`CANOPY_OY\`) = 갓 가장자리 가운데(대가 꽂히는 자리)의 칸.
 */

export const CANOPY_W = ${art[0].length};
export const CANOPY_H = ${art.length};
export const CANOPY_OX = ${OX};
export const CANOPY_OY = ${OY};
export const CANOPY_ROWS: readonly string[] = [
${art.map((l) => `  '${l}',`).join('\n')}
];
`);
console.log(`갓 ${art[0].length} × ${art.length} · 꽂히는 자리 (${OX}, ${OY}) → ${path.relative(ROOT, OUT)}`);
for (const l of art) console.log('  ' + l);
