/**
 * @file voxCreatures.mjs
 * @description 409 — 통발 · 갯것 생물의 복셀 몸(three r128 — 1인칭 엔진 · 통발 창과 같은 판).
 *
 * 시안 4판(docs/mockups/creature3d_voxel.html)의 설계도를 옮겼다 — 생물마다 모양 함수 안쪽을 블록으로 쌓고,
 * 도감 그림을 비추거나(등딱지 · 옆모습) 그림에서 뽑은 팔레트 하나로 모든 블록을 칠한다(등딱지 · 다리 결 맞춤).
 *
 * 409 절차 애니메이션(사용자가 가져온 영상 「프로시저럴 애니메이션 Ⅱ」에서 고른 넷):
 *  - 길 따라가기 — 장어 · 물고기 마디는 머리가 지나간 방향을 거리마다 적어 두고 그대로 따른다 · 물결은 시간이 아니라 간 거리로.
 *  - 발 박기 — 게 · 작은 게 · 갯강구 · 새우의 발끝은 땅에 박혀 있고, 몸이 간 거리만큼 차례로 들어 앞에 놓는다(legGait.mjs — 걸음 장치 하나).
 *  - 빨판 붙기 — 문어 팔끝은 바닥 · 그물에 붙어 있는 동안 몸이 그쪽으로 끌려가고, 늘어나면 떼어 앞에 다시 붙는다.
 *  - 마디 수 — 물고기는 헤엄 방식대로(돔 3 · 우럭 4 · 장어 18) · 놀라면 몸을 C자로 접었다 튕긴다(C-start).
 *
 * 단위: 설계도는 cm로 빚고 뿌리(root)를 0.01배 해 m 무대에 놓는다. 앞 = +z.
 * 생물 크기(sizeCm)대로 키우되 블록 수는 같게(블록 크기도 같은 비율 — 「생물마다 맞춤」).
 */

import { along } from './trayGround.mjs';
import { createSmoothTube, attachSmoothTubes } from './smoothTube.mjs';
import { createEelChain } from './eelChain.mjs';
import { createLegGait, createLegIK } from './legGait.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
/**
 * 409(7) 흔들림 박자 — 빠르기가 바뀌어도 이어지는 위상. `sin(t * (느린 + 놀람 * 빠른))`은 빠르기가 바뀌는 순간 위상이 t배로 튄다
 * (1분 뒤에는 놀람 0.05만 바뀌어도 반 바퀴 넘게) — 위상은 곱하지 말고 쌓는다.
 */
const osc = () => { let p = 0, last = null; return (t, rate) => { p = last === null ? t * rate : p + clamp(t - last, 0, 0.5) * rate; last = t; return p; }; };
/** 각도 차이는 늘 −180° ~ 180°로 감는다 — 감지 않으면 방향이 한 바퀴를 넘는 틀에 몸이 확 꺾인다 */
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function shade(hex, k) { const r = Math.min(255, ((hex >> 16) & 255) * k), g = Math.min(255, ((hex >> 8) & 255) * k), b = Math.min(255, (hex & 255) * k); return (r << 16) | (g << 8) | b; }

/**
 * 410(5) 넙치류의 두 눈 — 그림에서 읽은 자리(투명 테두리를 잘라 낸 그림의 0 ~ 1 · 머리 왼쪽). 눈은 둘 다 위로 보이는 면에만 있다.
 * 「좌광우도」 — 배를 내 쪽에 두고 보면 넙치는 눈(머리)이 왼쪽, 도다리 · 문치가자미는 오른쪽(right)이다.
 * 강도다리는 도다리 무리인데도 우리 바다에서는 왼쪽이고, 개서대도 왼쪽이다. right인 어종의 카드 그림은 머리가 오른쪽이다(`tools/fish_cards.cjs`)
 */
export const FLAT_EYES = {
  flatfish: { at: [[0.059, 0.418], [0.059, 0.53]] },
  flounder: { at: [[0.057, 0.473], [0.074, 0.547]], right: true },
  starry_flounder: { at: [[0.072, 0.474], [0.068, 0.536]] },
  frog_flounder: { at: [[0.059, 0.526], [0.076, 0.6]], right: true },
  tonguefish: { at: [[0.059, 0.389], [0.059, 0.488]] },
};
/** 넙치류의 눈 없는 면(바닥 쪽) 살빛 · 그 면 지느러미 줄기 · 양식 개체의 얼룩(가장자리 · 속) */
const BLIND = 0xe6e2d8, BLIND_RAY = 0xcfc9ba, STAIN_EDGE = 0xb4a284, STAIN = 0x7c664a;

/**
 * @param {{ THREE: any, artOf: (key: string) => { w: number, h: number, d: Uint8ClampedArray } | null }} env
 */
export function createCreatureFactory(env) {
  const THREE = env.THREE;
  const GRAD = (() => { const t = new THREE.DataTexture(new Uint8Array([84, 162, 255]), 3, 1, THREE.LuminanceFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  /** 그림 픽셀(투명 테두리를 잘라 낸 것) — 키마다 한 번 */
  const PIX = {};
  /** 머리가 오른쪽인 그림 — 읽을 때 뒤집어 해부 자리는 늘 머리 왼쪽으로 잰다 */
  const HEAD_RIGHT = new Set();
  const pix = (k) => {
    if (k in PIX) return PIX[k];
    const src = env.artOf(k);
    if (!src) return (PIX[k] = null);
    let x0 = src.w, y0 = src.h, x1 = -1, y1 = -1;
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.d[(y * src.w + x) * 4 + 3] > 140) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return (PIX[k] = null);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) d.set(src.d.subarray(((y + y0) * src.w + x0) * 4, ((y + y0) * src.w + x0 + w) * 4), y * w * 4);
    if (HEAD_RIGHT.has(k)) { const q = new Uint32Array(d.buffer); for (let y = 0; y < h; y++) q.subarray(y * w, (y + 1) * w).reverse(); }
    return (PIX[k] = { w, h, d });
  };
  function artAvg(k, u, v, du, dv) {
    const P = pix(k); if (!P) return null; let r = 0, g = 0, b = 0, n = 0, m = 0;
    const x0 = Math.floor((u - du / 2) * P.w), x1 = Math.ceil((u + du / 2) * P.w), y0 = Math.floor((v - dv / 2) * P.h), y1 = Math.ceil((v + dv / 2) * P.h);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { m++; if (x < 0 || y < 0 || x >= P.w || y >= P.h) continue; const i = (y * P.w + x) * 4; if (P.d[i + 3] < 140) continue; r += P.d[i]; g += P.d[i + 1]; b += P.d[i + 2]; n++; }
    if (n < m * 0.4) return null;
    return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
  }

  // ── 팔레트 — 한 생물의 색은 도감 그림에서 뽑은 12색으로 ──
  let PAL = null;
  function makePalette(k, n = 12) {
    const P = pix(k); if (!P) return null;
    const px = [];
    for (let i = 0; i < P.w * P.h; i += 2) { const o = i * 4; if (P.d[o + 3] > 200) px.push([P.d[o], P.d[o + 1], P.d[o + 2]]); }
    if (px.length < n) return null;
    px.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
    let C = Array.from({ length: n }, (_, i) => px[Math.floor((i + 0.5) / n * px.length)].slice());
    for (let it = 0; it < 8; it++) {
      const S = C.map(() => [0, 0, 0, 0]);
      for (let q = 0; q < px.length; q += 3) { const c = px[q]; let bi = 0, bd = 1e9; C.forEach((m, j) => { const d = (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2; if (d < bd) { bd = d; bi = j; } }); const s = S[bi]; s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++; }
      C = C.map((m, j) => (S[j][3] ? [S[j][0] / S[j][3], S[j][1] / S[j][3], S[j][2] / S[j][3]] : m));
    }
    return C;
  }
  function quant(hex) {
    if (!PAL) return hex; const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255; let best = PAL[0], bd = 1e9;
    for (const m of PAL) { const d = (r - m[0]) ** 2 * 0.8 + (g - m[1]) ** 2 + (b - m[2]) ** 2 * 0.7; if (d < bd) { bd = d; best = m; } }
    return (Math.round(best[0]) << 16) | (Math.round(best[1]) << 8) | Math.round(best[2]);
  }
  // 409(2) — 칸마다 따로 던진 밝기(±10%)는 칸이 화면 1px 안팎일 때 몸이 조금만 움직여도 픽셀이 고르는 칸이 바뀌어 잔점이 번쩍였다(문어 점멸).
  // 몇 칸에 걸쳐 부드럽게 바뀌는 얼룩(값 잡음 · 삼선형)으로 — 이웃 칸이 거의 같은 색이라 고르는 칸이 바뀌어도 티가 나지 않는다
  const sm = (u) => u * u * (3 - 2 * u);
  function vnoise(x, y, z) {
    const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), fx = sm(x - x0), fy = sm(y - y0), fz = sm(z - z0);
    const c = (a, b, d) => h3(x0 + a, y0 + b, z0 + d);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy), l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
  }
  const finish = (hex, i, j, k) => quant(shade(hex, 0.93 + vnoise(i / 2.6, j / 2.6, k / 2.6) * 0.14));

  // ── 블록 쌓기 — 모양 함수 안쪽 칸 중 겉에 드러난 칸만 ──
  let VS = 0.5;
  /** opt.keep(i) = 이 열의 칸만 내놓는다(빈칸 · 법선은 이어진 몸 전체로 본다) · opt.x0 = 칸 자리에서 뺄 x */
  function sculpt(parent, bb, inside, color, opt) {
    const [x0, y0, z0, x1, y1, z1] = bb;
    const ix0 = Math.floor(Math.min(x0, x1) / VS), ix1 = Math.ceil(Math.max(x0, x1) / VS), iy0 = Math.floor(Math.min(y0, y1) / VS), iy1 = Math.ceil(Math.max(y0, y1) / VS), iz0 = Math.floor(Math.min(z0, z1) / VS), iz1 = Math.ceil(Math.max(z0, z1) / VS);
    const ny = iy1 - iy0 + 3, nz = iz1 - iz0 + 3, grid = new Uint8Array((ix1 - ix0 + 3) * ny * nz);
    const id = (i, j, k) => ((i - ix0 + 1) * ny + (j - iy0 + 1)) * nz + (k - iz0 + 1);
    for (let i = ix0 - 1; i <= ix1 + 1; i++) for (let j = iy0 - 1; j <= iy1 + 1; j++) for (let k = iz0 - 1; k <= iz1 + 1; k++) if (inside(i * VS, j * VS, k * VS)) grid[id(i, j, k)] = 1;
    const cells = [];
    for (let i = ix0; i <= ix1; i++) for (let j = iy0; j <= iy1; j++) for (let k = iz0; k <= iz1; k++) {
      if (!grid[id(i, j, k)] || (opt?.keep && !opt.keep(i))) continue;
      let ox = 0, oy = 0, oz = 0, open = false;
      if (!grid[id(i + 1, j, k)]) { open = true; ox++; } if (!grid[id(i - 1, j, k)]) { open = true; ox--; }
      if (!grid[id(i, j + 1, k)]) { open = true; oy++; } if (!grid[id(i, j - 1, k)]) { open = true; oy--; }
      if (!grid[id(i, j, k + 1)]) { open = true; oz++; } if (!grid[id(i, j, k - 1)]) { open = true; oz--; }
      if (!open) continue;
      const base = color(i * VS, j * VS, k * VS, ox, oy, oz);
      cells.push([i, j, k, finish(base, i, j, k), base]);
    }
    if (!cells.length) return null;
    // 409(2) 매끈한 법선 — 상자 면 법선으로 빛을 받으면 층마다 띠가 져 계단 줄무늬가 보였다(게 등딱지 · 물고기 옆구리).
    // 둘레 5×5×5 칸의 빈칸 쪽을 모아 그 칸의 바깥 방향으로 삼고, 셰이더가 상자 면 대신 이 법선으로 빛을 받는다
    const nx0 = ix1 - ix0 + 3;
    // hull = 나눠 빚기 전의 온전한 몸 — 떼어 낸 조각(턱 · 아가미 뚜껑)과 남은 몸이 같은 빛을 받아 이음매가 보이지 않는다
    const solid = opt?.hull ? new Uint8Array(grid.length) : grid;
    if (opt?.hull) for (let i = ix0 - 1; i <= ix1 + 1; i++) for (let j = iy0 - 1; j <= iy1 + 1; j++) for (let k = iz0 - 1; k <= iz1 + 1; k++) if (opt.hull(i * VS, j * VS, k * VS)) solid[id(i, j, k)] = 1;
    const occ = (i, j, k) => { const a = i - ix0 + 1, b = j - iy0 + 1, d = k - iz0 + 1; return a >= 0 && b >= 0 && d >= 0 && a < nx0 && b < ny && d < nz ? solid[(a * ny + b) * nz + d] : 0; };
    const sn = new Float32Array(cells.length * 3);
    cells.forEach(([i, j, k], n) => {
      let gx = 0, gy = 0, gz = 0;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let d = -2; d <= 2; d++) if (!occ(i + a, j + b, k + d)) { const w = 1 / (a * a + b * b + d * d || 1); gx += a * w; gy += b * w; gz += d * w; }
      const l = Math.hypot(gx, gy, gz) || 1; sn[n * 3] = gx / l; sn[n * 3 + 1] = l > 1e-6 ? gy / l : 1; sn[n * 3 + 2] = gz / l;
    });
    const geo = new THREE.BufferGeometry();
    geo.setIndex(BOX.index); geo.setAttribute('position', BOX.attributes.position); geo.setAttribute('normal', BOX.attributes.normal);
    geo.setAttribute('aSN', new THREE.InstancedBufferAttribute(sn, 3));
    const im = new THREE.InstancedMesh(geo, smoothMat(), cells.length), m = new THREE.Matrix4(), c = new THREE.Color();
    cells.forEach(([i, j, k, hex], n) => { m.makeScale(VS, VS, VS).setPosition(i * VS - (opt?.x0 ?? 0), j * VS, k * VS); im.setMatrixAt(n, m); im.setColorAt(n, c.setHex(hex)); });
    im.userData.cells = cells; parent.add(im); return im;
  }
  /**
   * 409(6) 긴 몸을 한 줄로 이어 빚어 마디마다 나눠 담는다 — 모양 · 색 함수의 x는 몸 처음부터 잰 길이(cm).
   * 마디마다 따로 빚으면 끝이 막힌 면이 되어 법선이 끝 쪽으로 누웠고, 그 자리가 고리 · 경계로 보였다.
   * half(x) = 그 자리 몸의 [위아래, 좌우, 배지느러미까지(있으면)] 반폭(cm).
   * @returns 마디마다 칸 묶음(칸 자리는 곡선 살 `createSmoothTube`가 옮긴다)
   */
  function sculptTube(frames, segL, s0, s1, ry, rz, inside, color, half) {
    const N = frames.length, pad = VS * 3;
    return frames.map((f, n) => {
      const a = n === 0 ? s0 : n * segL, b = n === N - 1 ? s1 : (n + 1) * segL, keep = (i) => i * VS >= a - 1e-9 && i * VS < b - 1e-9;
      const im = sculpt(f, [a - pad, -ry, -rz, b + pad, ry, rz], (x, y, z) => x >= s0 && x <= s1 && inside(x, y, z), color, { keep, x0: n * segL });
      if (!im) return null;
      const cells = im.userData.cells, i0 = cells.reduce((m, q) => Math.min(m, q[0]), 1e9), i1 = cells.reduce((m, q) => Math.max(m, q[0]), -1e9);
      im.userData.tube = { cols: Array.from({ length: i1 - i0 + 1 }, (_, i) => (i0 + i) * VS), col: Uint16Array.from(cells, (q) => q[0] - i0), y: Float32Array.from(cells, (q) => q[1] * VS), z: Float32Array.from(cells, (q) => q[2] * VS) };
      // 굵기는 칸 수(한 칸씩 계단)가 아니라 그 자리 실제 반폭으로 — 가늘어지는 몸에 띠처럼 층이 졌다
      // 위아래는 가운데 옆줄(|k| = 1)에서 잰다 — 한가운데 줄에는 등 · 배지느러미가 섞여 있다
      const wz = new Map(), wy = new Map(), up = (m, i, v) => m.set(i, Math.max(m.get(i) ?? 0, v));
      for (const q of cells) { up(wz, q[0], Math.abs(q[2])); if (Math.abs(q[2]) === 1) up(wy, q[0], Math.abs(q[1])); }
      const T = im.userData.tube, L = N * segL;
      // 머리 끝(주둥이 둥글림)은 맞추지 않는다 — 굵기가 급히 바뀌는 작은 단면을 열마다 늘리고 줄이면 옆선이 들쭉날쭉해진다
      const fitOf = (want, m, i) => { const k = clamp((i * VS / L - 0.05) / 0.06, 0, 1); return m.has(i) ? lerp(1, clamp(want / ((m.get(i) + 0.5) * VS), 0.72, 1.3), k) : 1; };
      T.low = T.cols.map((x) => { const [hy, hz, belly] = half(x); return Math.max(hy, hz, belly ?? 0) + VS * 0.5; });
      T.fitZ = T.cols.map((x, i) => fitOf(half(x)[1], wz, i0 + i));
      T.fitY = T.cols.map((x, i) => { const [hy, hz] = half(x); return hz > VS * 1.5 ? fitOf(hy * Math.sqrt(1 - (VS / hz) ** 2), wy, i0 + i) : T.fitZ[i]; });
      return im;
    });
  }
  /** 매끈한 법선(aSN)으로 빛을 받는 툰 재질 — 셰이더 앞 단계를 이어 붙일 수 있게(1인칭 물속 셰이더가 뒤에 붙인다) */
  function smoothMat() {
    const mat = new THREE.MeshToonMaterial({ gradientMap: GRAD });
    mat.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute vec3 aSN;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = aSN;'); };
    return mat;
  }
  const pivot = (parent, p = [0, 0, 0], r = [0, 0, 0]) => { const g = new THREE.Group(); g.position.set(...p); g.rotation.set(...r); parent.add(g); return g; };
  function segIn(len, ry0, rz0, ry1, rz1) {
    const mn = VS * 0.55;
    return (x, y, z) => { const t = clamp(x / len, 0, 1), dx = x - t * len; const ry = Math.max(mn, ry0 + (ry1 - ry0) * t), rz = Math.max(mn, rz0 + (rz1 - rz0) * t); return (dx * dx) / (ry * ry) + (y * y) / (ry * ry) + (z * z) / (rz * rz) <= 1; };
  }
  function limb(parent, base, rot, segs) {
    let j = pivot(parent, base, rot); const joints = [j];
    for (const [len, ry0, rz0, ry1, rz1, jr, col] of segs) {
      if (jr) j.rotation.set(j.rotation.x + jr[0], j.rotation.y + jr[1], j.rotation.z + jr[2]);
      const r = Math.max(ry0, rz0, ry1, rz1) + VS, ov = len + VS * 0.5;
      sculpt(j, [-r, -r, -r, ov + r, r, r], segIn(ov, ry0, rz0, ry1, rz1), (x, y, z, ox, oy) => col(clamp(x / len, 0, 1), y, z, oy));
      const n = pivot(j, [len, 0, 0]); joints.push(n); j = n;
    }
    return joints;
  }
  function inPoly(x, z, P) { let c = false; for (let i = 0, k = P.length - 1; i < P.length; k = i++) { const [xi, zi] = P[i], [xk, zk] = P[k]; if ((zi > z) !== (zk > z) && x < ((xk - xi) * (z - zi)) / (zk - zi) + xi) c = !c; } return c; }
  const spots = (t, y, z, base, spot, rate = 0.86) => (h3(Math.round(t * 40), Math.round(y / VS), Math.round(z / VS)) > rate ? spot : base);
  function blinkEyes(E, t, re) { const b = (t * 0.27) % 1 < 0.06 && re < 0.5; E.forEach((e) => { e.rotation.z = b ? -0.35 : 0.45 + re * 0.35 + Math.sin(t * 1.7) * 0.05; }); }
  /** 살빛 바뀜(문어 · 갑오징어) — 블록 색을 주기적으로 다시 칠한다 */
  // 409(2) — 다시 칠할 때 팔레트로 반올림하지 않는다(작은 밝기 물결에도 칸이 이웃 팔레트 색으로 튀어 0.2초마다 잔점이 번쩍였다).
  // 굽기 때 다듬은 색(cells[3])에 밝기만 곱한다 — 틀마다 조금씩, 이어서 바뀐다
  function recolor(meshes, f) {
    const c = new THREE.Color();
    for (const m of meshes) { if (!m) continue; m.userData.cells.forEach(([i, j, k, fin], n) => m.setColorAt(n, c.setHex(shade(fin, f(i, j, k))))); m.instanceColor.needsUpdate = true; }
  }
  const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();

  /* ════ 게 (꽃게 · 민꽃게) ════ */
  function crabFrom(C) {
    const EYES = [], MOUTH = [], s = C.width / 15, P0 = pix(C.art);
    const root = new THREE.Group(), body = pivot(root, [0, C.bodyY, 0]);
    const Pw = P0 ? P0.w : 100, Ph = P0 ? P0.h : 100, K = C.width / (C.spanFrac * Pw);
    const U = (u) => (u - 0.5) * Pw * K, Z = (v) => -(v - C.v0) * Ph * K;
    const poly = [...C.half.map(([u, v]) => [U(u), Z(v)]), ...C.half.slice().reverse().map(([u, v]) => [-U(u), Z(v)])];
    const hw = C.width / 2, hl = C.len / 2;
    const domeT = (x, z) => C.domeH * clamp(1 - (x / (hw * 0.85)) ** 2 - ((z + hl * 0.07) / (hl * 1.05)) ** 2, 0, 1) + C.edge;
    const domeB = (x, z) => -C.domeB * clamp(1 - (x / (hw * 0.75)) ** 2 - ((z + hl * 0.07) / (hl * 0.95)) ** 2, 0, 1) - C.edge;
    const female = C.sex === 'F';
    const apron = (x, z) => z < hl * 0.3 && z > -hl * 0.85 && Math.abs(x) < (female ? hw * 0.32 * Math.sqrt(clamp(1 - ((z + hl * 0.25) / (hl * 0.62)) ** 2, 0, 1)) : (z > -hl * 0.15 ? hw * 0.075 : hw * 0.075 + (-hl * 0.15 - z) * 0.22));
    const eggs = (x, z) => C.berried && Math.abs(x) < hw * 0.42 && z < hl * 0.25 && z > -hl * 0.8;
    sculpt(body, [-hw - 1, -C.domeB - 2 * s, -hl - 1, hw + 1, C.domeH + 1, hl + 1], (x, y, z) => inPoly(x, z, poly) && y <= domeT(x, z) && y >= domeB(x, z) - (apron(x, z) ? VS : 0) - (eggs(x, z) ? 1.2 * s * clamp(1 - (x / (hw * 0.42)) ** 2 - ((z + hl * 0.28) / (hl * 0.55)) ** 2, 0, 1) : 0),
      (x, y, z, ox, oy) => {
        if (oy < 0 || y < -0.1 * s) return eggs(x, z) && y < domeB(x, z) - VS * 0.5 ? (h3(Math.round(x / VS), 2, Math.round(z / VS)) > 0.5 ? 0xe07820 : 0xc85a14) : apron(x, z) ? C.col.apron : C.col.belly;
        return artAvg(C.art, 0.5 + x / (Pw * K), C.v0 - z / (Ph * K), VS / (Pw * K), VS / (Ph * K)) ?? C.col.shell;
      });
    for (const sd of [-1, 1]) {
      C.teeth.forEach(([u, v, a], ti) => {
        // 409(4) 마지막 이 = 옆 가시(꽃게는 등딱지 양 끝에 긴 가시가 옆으로 뻗는다 — 사용자 · 점검 「꽃게 옆 가시가 없다」)
        const last = ti === C.teeth.length - 1, L = 0.7 * s * C.toothL * (last ? (C.spineL ?? 1) : 1), r = Math.max(VS * (last && C.spineL ? 0.95 : 0.62), 0.3 * s * (last && C.spineL ? 1.5 : 1));   // 칸 한 줄은 넘게(가늘면 칸이 하나도 안 생겨 이 · 가시가 보이지 않았다)
        // U(u)는 u < 0.5에서 음수 — 예전 sd * U는 반대편 가장자리에서 안쪽을 보고 서서 이가 등딱지 속에 묻혔다
        limb(body, [-sd * U(u), C.edge * 0.6, Z(v)], [0, sd > 0 ? -a : -(Math.PI - a), 0.05], [[L, r, r, VS * 0.5, VS * 0.5, null, (t) => (last && C.spineL && t > 0.7 ? C.col.spineTip ?? C.col.shell : C.col.shell)]]);
      });
      const e = limb(body, [sd * C.eyeX * s, 0.9 * s, Z(C.half[0][1]) - 0.15 * s], [0, -Math.PI / 2 + sd * 0.25, 0.45], [[0.9 * s, 0.18 * s, 0.18 * s, 0.18 * s, 0.18 * s, null, (t) => (t > 0.7 ? 0x181818 : C.col.eyeStalk)]]);
      EYES.push(e[0]);
      const mp = pivot(body, [sd * 0.55 * s, -0.55 * s, Z(C.half[0][1]) - 0.6 * s]); MOUTH.push(mp);
      sculpt(mp, [-0.6 * s, -1.4 * s, -0.3, 0.6 * s, 0.2, 0.3], (x, y, z) => Math.abs(x) <= 0.45 * s && y <= 0 && y >= -1.2 * s && Math.abs(z) <= 0.12 * s + VS * 0.3, () => C.col.belly);
    }
    const clawChains = [], P = { legs: [], dact: [], claws: [], swim: [] }, cs = s * C.clawScale, ls = s * C.legScale;
    for (const sd of [-1, 1]) {
      const side = (a) => (sd > 0 ? -a : -(Math.PI - a));
      // 409(2) 집게 — 몸 앞에 접는다(긴마디는 앞 · 바깥 → 앞마디는 안쪽으로 꺾고 → 손바닥은 안쪽을 본다 · 두 손가락이 입 앞에서 마주한다).
      // 손바닥(장절)은 옆으로 납작하고 위아래로 높다 — 고정 손가락은 아랫모서리에서 이어지고, 움직이는 손가락은 윗모서리 관절에서 위아래로 열린다
      const ch = limb(body, [sd * 3.5 * s, 0.25 * s, 2.7 * s], [0, side(0.85), 0.22], [
        [3.4 * cs, 0.6 * cs, 0.72 * cs, 0.55 * cs, 0.68 * cs, null, (t, y, z, oy) => (oy > 0 && h3(Math.round(t * 18), 0, sd) > 0.6 ? C.col.merusSpot : C.col.merus)],
        [1.9 * cs, 0.66 * cs, 0.7 * cs, 0.72 * cs, 0.76 * cs, [0, -sd * 1.0, 0.05], (t, y, z) => spots(t, y, z, C.col.carpus, C.col.handSpot, 0.8)],   // 409(5) 덜 접는다 — 두 집게 손가락이 몸 앞에서 X자로 엇갈렸다(끝이 마주 닿는 데까지만)
        [3.9 * cs, 1.2 * cs, 0.6 * cs, 1.05 * cs, 0.55 * cs, [0, -sd * 0.55, -0.12], (t, y, z, oy) => (oy < 0 ? C.col.handUnder : spots(t, y, z, C.col.hand, C.col.handSpot, 0.8))],
      ]);
      ch[3].parent.rotation.x += sd * 0.28;   // 손바닥을 바깥으로 살짝 눕혀 움직이는 손가락이 위 · 바깥으로 열린다
      P.claws.push({ j: ch[0], by: ch[0].rotation.y, bz: ch[0].rotation.z, sd });
      const fix = limb(ch[3], [-0.25 * cs, -0.62 * cs, 0], [0, 0, -0.04], [[2.9 * cs, 0.42 * cs, 0.36 * cs, 0.1 * cs, 0.1 * cs, null, (t) => (t > 0.75 ? C.col.fingerTip : C.col.finger)]]);
      const dac = limb(ch[3], [-0.35 * cs, 0.6 * cs, 0], [0, 0, 0.2], [[3.1 * cs, 0.44 * cs, 0.38 * cs, 0.1 * cs, 0.1 * cs, null, (t) => (t > 0.75 ? C.col.fingerTip : C.col.finger)]]);
      P.dact.push(dac[0]);
      // 409(7) 두 집게 손가락 끝은 몸 가운데 줄을 넘지 않는다 — 집게가 큰 민꽃게는 끝이 X자로 엇갈려 서로를 뚫었다
      const inX = () => { root.updateMatrixWorld(true); let m = 1e9; for (const f of [fix, dac]) m = Math.min(m, sd * body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(f[1].matrixWorld)).x); return m; };
      for (let g = 0; g < 24 && inX() < 0.45 * s; g++) ch[1].rotation.y += sd * 0.04;
      // 409(11) 충돌 점 줄 = 어깨 → 팔목 → 손바닥 → 손가락 끝 하나. 벽 · 다른 몸에 밀려도 관절마다 정한 몫까지만 돈다(등 뒤로 넘어가거나 서로 꼬이지 않는다)
      const end = pivot(ch[3], [2.6 * cs, 0, 0]), chain = [ch[0], ch[1], ch[2], end];
      [0.45, 0.4, 0.35, 0].forEach((l, k) => { chain[k].userData.lim = l; }); clawChains.push(chain);
      // 409(7) 걷는 다리 셋은 부채처럼 벌린다(앞다리는 앞 · 옆, 가운데는 옆, 뒷다리는 뒤 · 옆) — 모두 옆 · 뒤로 뻗어 집게 무게가 발 밖에 있었다(앞으로 고꾸라질 자세)
      [[0.8, 1.2], [0.12, -0.4], [-0.45, -1.9]].forEach(([a, z], i) => {
        const lg = limb(body, [sd * hw * 0.61, -0.5 * s, z * s], [0, side(a), 0.3], [
          [3.4 * ls, 0.45 * ls, 0.7 * ls, 0.42 * ls, 0.62 * ls, null, (t, y, zz, oy) => (oy > 0 ? C.col.leg : C.col.legUnder)],
          [1.5 * ls, 0.42 * ls, 0.55 * ls, 0.4 * ls, 0.5 * ls, [0, 0, -0.85], () => shade(C.col.leg, 0.92)],
          [1.9 * ls, 0.38 * ls, 0.5 * ls, 0.32 * ls, 0.42 * ls, [0, 0, -0.35], (t) => (t > 0.6 ? C.col.legTip : C.col.leg)],
          [1.9 * ls, 0.3 * ls, 0.38 * ls, 0.05, 0.05, [0, 0, -0.45], (t) => (t > 0.4 ? shade(C.col.legTip, 0.8) : C.col.legTip)],
        ]);
        P.legs.push({ joints: lg, sd, i });
      });
      const sw = limb(body, [sd * 3.4 * s, -0.2 * s, -3.2 * s], [0, side(-1.0), 0.5], [
        [2.8 * ls, 0.42 * ls, 0.6 * ls, 0.4 * ls, 0.55 * ls, null, () => C.col.leg],
        [1.4 * ls, 0.4 * ls, 0.5 * ls, 0.4 * ls, 0.5 * ls, [0, 0, -0.6], () => C.col.paddle],
      ]);
      const pad = pivot(sw[2], [0, 0, 0], [0, 0, -0.3]);
      sculpt(pad, [-0.5, -0.5, -1.6 * ls, 3.2 * ls, 0.5, 1.6 * ls], (x, y, z) => ((x - 1.3 * ls) / (1.6 * ls)) ** 2 + (z / (1.25 * ls)) ** 2 <= 1 && Math.abs(y) <= Math.max(0.28 * ls, VS * 0.55), (x, y, z) => spots(x / 3, y, z, C.col.paddle, C.col.handSpot, 0.84));
      P.swim.push({ hip: sw[0], pad, sd, by: sw[0].rotation.y, bz: sw[0].rotation.z });
    }
    for (const L of P.legs) L.ik = createLegIK(THREE, L.joints, 1);
    // 옆걸음 — 이웃 다리 · 맞은편 다리가 번갈아(세 발씩). 헤엄다리(노)는 걸을 때 딛지 않는다
    const gait = createLegGait(THREE, root, P.legs, { sideways: true, duty: 0.62, lift: 0.85 * ls, sole: VS * 0.6, offset: (L) => ((L.i + (L.sd > 0 ? 0 : 1)) % 2) * 0.5 + L.i * 0.05 });
    const swimOsc = osc(); let raise = 0, faceTo = 0;
    return { root, body, rad: C.width * 0.95, walkV: C.width * 0.9, swimV: C.width * 2.2, canSwim: true, sideways: true, pinchy: true, parts: P, legs: P.legs, gait, clawChains,
      anim(t, M, dt) {
        const idle = 1 - Math.max(M.walk, M.swim);
        gait.update(dt, M.swim < 0.5 && !M.held);
        if (M.swim >= 0.5 || M.held) for (const L of P.legs) { const ph = t * 9 + L.i; L.ik.reset(); L.joints[0].rotation.z += M.swim * 0.35 + (M.held ? Math.sin(ph) * 0.3 : 0); L.joints[0].rotation.y += M.held ? Math.cos(ph) * 0.25 : 0; }
        const sp = swimOsc(t, 3 + M.swim * 14 + (M.held ? 8 : 0));
        for (const S of P.swim) { S.hip.rotation.y = S.by + Math.sin(sp + S.sd) * (0.12 + M.swim * 0.45 + (M.held ? 0.3 : 0)); S.hip.rotation.z = S.bz + M.swim * 0.5; S.pad.rotation.x = Math.sin(sp + S.sd + 1) * (M.swim + (M.held ? 0.6 : 0)) * 0.9; }
        // 집게 — 놀라면 쳐들고, 손이 오는 쪽을 마주 본다(face = 몸 좌표 방향 각)
        // 409(11) 쳐드는 데 0.2초쯤 걸린다 — 놀람 값이 그대로 자세가 되면 손이 나타나는 틀에 집게가 순간 이동했다
        const ek = Math.min(1, Math.max(0, dt ?? 0) * 9); raise += (M.startle - raise) * ek; faceTo += ((M.face ?? 0) - faceTo) * ek;
        P.claws.forEach((Cl) => { Cl.j.rotation.z = Cl.bz + raise * 0.7 + M.swim * 0.2; Cl.j.rotation.y = Cl.by + Cl.sd * raise * 0.45 + faceTo * 0.3 * raise; });   // 위협 — 쳐들고 벌린다
        P.dact.forEach((d, i) => { d.rotation.z = -0.02 + 0.16 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.7)) * idle + raise * 0.6; });
        body.position.y = C.bodyY + (C.berried ? 0.9 * s : 0) + raise * 0.6 * s - M.swim * 0.2 * s; body.rotation.x = M.swim * 0.15;   // 알 밴 암컷은 알 뭉치만큼 몸을 든다(알이 바닥에 묻혔다)
        blinkEyes(EYES, t, M.startle); MOUTH.forEach((m, i) => { m.rotation.x = Math.sin(t * 9 + i * 1.6) * 0.35; });
      } };
  }
  const CRAB_PORTUNUS = { art: 'forage_portunus_trituberculatus', width: 15, len: 8, spanFrac: 0.66, v0: 0.565, bodyY: 2.4, domeH: 1.3, domeB: 1.2, edge: 0.45, eyeX: 1.1, toothL: 1,
    half: [[0.5, 0.365], [0.43, 0.375], [0.38, 0.39], [0.33, 0.42], [0.29, 0.46], [0.26, 0.50], [0.24, 0.53], [0.16, 0.555], [0.25, 0.578], [0.30, 0.63], [0.36, 0.69], [0.41, 0.74], [0.44, 0.757], [0.5, 0.757]],
    teeth: [...Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [0.44 - t * 0.18, 0.375 + t * 0.125, 0.35 + t * 0.9]; }), [0.165, 0.553, 0.1]],   // 끝 = 등딱지 가장 넓은 곳의 옆 가시(거의 옆으로)
    clawScale: 1, legScale: 1, spineL: 2.2,   // 옆 가시 = 등딱지 폭의 1/10쯤(4는 2.8cm 막대라 다리가 하나 더 있는 것처럼 보였다)
    col: { shell: 0x634d32, belly: 0xcbc0a4, apron: 0xa8946c, eyeStalk: 0x6a5634, merus: 0x6f86c0, merusSpot: 0xe9eef6, carpus: 0xb8703e, hand: 0xa65a34, handSpot: 0xf2ece0, handUnder: 0x8aa0d4, finger: 0x7a1a24, fingerTip: 0x2a0a10, leg: 0x7c90c6, legUnder: 0xa8b6dc, legTip: 0xa8506a, paddle: 0xc8955e } };
  const CRAB_CHARYBDIS = { art: 'forage_charybdis_japonica', width: 9, len: 6.6, spanFrac: 0.42, v0: 0.52, bodyY: 1.6, domeH: 1.1, domeB: 0.9, edge: 0.3, eyeX: 0.8, toothL: 0.9,
    half: [[0.5, 0.29], [0.44, 0.295], [0.40, 0.30], [0.35, 0.33], [0.31, 0.38], [0.29, 0.45], [0.30, 0.50], [0.33, 0.60], [0.37, 0.70], [0.42, 0.76], [0.5, 0.76]],
    teeth: [[0.40, 0.30, 0.5], [0.365, 0.315, 0.7], [0.335, 0.345, 0.9], [0.31, 0.38, 1.1], [0.295, 0.42, 1.3], [0.29, 0.46, 1.5]],
    clawScale: 1.25, legScale: 0.95,
    col: { shell: 0x3e4428, belly: 0xb8b090, apron: 0x8a8660, eyeStalk: 0x3e4428, merus: 0x4a5030, merusSpot: 0x6a5a6a, carpus: 0x4a4a32, hand: 0x55485a, handSpot: 0x7a6a80, handUnder: 0x8a8a70, finger: 0x2a2020, fingerTip: 0x0e0a0a, leg: 0x484e30, legUnder: 0x6e7050, legTip: 0x3a3a24, paddle: 0x4a4e30 } };

  /* ════ 작은 게 (쫄장게 · 갯강구) — 헤엄을 못 해 바닥을 걷는다 ════ */
  function smallCrab(art, widthCm, band) {
    const EYES = [], root = new THREE.Group(), body = pivot(root, [0, 0.62 * widthCm / 2.6, 0]), s = widthCm / 2.6;
    const P0 = pix(art), Pw = P0 ? P0.w : 100, Ph = P0 ? P0.h : 100, K = 2.6 / (0.33 * Pw);
    const U = (u) => (u - 0.5) * Pw * K, Z = (v) => -(v - 0.505) * Ph * K;
    const half = [[0.5, 0.375], [0.41, 0.378], [0.36, 0.385], [0.338, 0.42], [0.34, 0.47], [0.345, 0.53], [0.37, 0.60], [0.42, 0.64], [0.5, 0.645]];
    const poly = [...half.map(([u, v]) => [U(u), Z(v)]), ...half.slice().reverse().map(([u, v]) => [-U(u), Z(v)])];
    const inner = pivot(body); inner.scale.setScalar(s);
    const vs0 = VS; VS = vs0 / s;
    sculpt(inner, [-1.5, -0.6, -1.3, 1.5, 0.6, 1.3], (x, y, z) => inPoly(x, z, poly) && y <= 0.32 * clamp(1 - (x / 1.4) ** 2 - (z / 1.3) ** 2, 0, 1) + 0.08 && y >= -0.3 * clamp(1 - (x / 1.3) ** 2 - (z / 1.2) ** 2, 0, 1) - 0.06,
      (x, y, z, ox, oy) => (oy < 0 || y < -0.02 ? 0xe2d6b2 : (artAvg(art, 0.5 + x / (Pw * K), 0.505 - z / (Ph * K), VS / (Pw * K), VS / (Ph * K)) ?? 0xbc9c58)));
    const bnd = (t, n) => (Math.floor(t * n) % 2 ? band[0] : band[1]);
    const clawChains = [], P = { legs: [], claws: [] };
    for (const sd of [-1, 1]) {
      const side = (a) => (sd > 0 ? -a : -(Math.PI - a));
      EYES.push(limb(inner, [sd * 0.22, 0.2, 1.05], [0, -Math.PI / 2 + sd * 0.3, 0.5], [[0.18, 0.06, 0.06, 0.06, 0.06, null, (t) => (t > 0.5 ? 0x101010 : 0x6a5634)]])[0]);
      const ch = limb(inner, [sd * 0.75, 0.0, 0.8], [0, side(0.9), 0.25], [[0.7, 0.12, 0.14, 0.13, 0.15, null, () => 0x8a6a4a], [0.5, 0.15, 0.18, 0.22, 0.26, [0, -sd * 1.3, 0.1], (t, y, z) => spots(t, y, z, 0xb38f68, 0x7a2a2a, 0.75)]]);
      P.claws.push({ j: ch[0], bz: ch[0].rotation.z });
      const chain = [ch[0], ch[1], pivot(ch[2], [0.38, 0, 0])]; [0.45, 0.4, 0].forEach((l, k) => { chain[k].userData.lim = l; }); clawChains.push(chain);
      limb(ch[2], [0, -0.06, 0], [0, -sd * 0.3, -0.05], [[0.38, 0.09, 0.1, 0.03, 0.03, null, () => 0xf2e2b6]]);
      limb(ch[2], [0, 0.08, 0], [0, -sd * 0.3, 0.22], [[0.38, 0.09, 0.1, 0.03, 0.03, null, () => 0xf2e2b6]]);
      [[0.15, 0.55], [-0.15, 0.15], [-0.45, -0.25], [-0.75, -0.6]].forEach(([a, z], i) => {
        const lg = limb(inner, [sd * 1.15, -0.02, z], [0, side(a), 0.5], [[1.1, 0.075, 0.12, 0.068, 0.105, null, (t) => bnd(t, 4)], [0.5, 0.068, 0.09, 0.06, 0.083, [0, 0, -1.2], (t) => bnd(t, 2)], [0.75, 0.053, 0.068, 0.022, 0.022, [0, 0, -0.5], (t) => (t > 0.7 ? 0x3a2414 : bnd(t, 3))]]);
        P.legs.push({ hip: lg[0], joints: lg, sd, i, by: lg[0].rotation.y, bz: lg[0].rotation.z });
      });
    }
    VS = vs0;
    for (const L of P.legs) L.ik = createLegIK(THREE, L.joints, 1);
    const gait = createLegGait(THREE, root, P.legs, { sideways: true, duty: 0.6, lift: 0.3 * s, sole: VS * 0.6, offset: (L) => ((L.i + (L.sd > 0 ? 0 : 1)) % 2) * 0.5 + L.i * 0.04 });
    return { root, body, gait, clawChains, rad: widthCm * 1.3, walkV: widthCm * 1.2, swimV: widthCm, canSwim: false, sideways: true, pinchy: true, legs: P.legs,
      anim(t, M, dt) {
        gait.update(dt, !M.held);
        if (M.held) for (const L of P.legs) { const ph = t * 12 + (L.i % 2 ? Math.PI : 0) + (L.sd > 0 ? 0 : Math.PI); L.ik.reset(); L.hip.rotation.y += Math.sin(ph) * 0.18; L.hip.rotation.z += Math.max(0, Math.cos(ph)) * 0.25; }   // 집힌 게는 허공을 휘젓는다
        P.claws.forEach((Cl) => { Cl.j.rotation.z = Cl.bz + M.startle * 0.8; }); blinkEyes(EYES, t + 1.3, M.startle); } };
  }

  /* ════ 409(2) 갯강구 — 해안벌레(등각류). 옛 몸은 쫄장게 설계도를 그대로 써 집게 · 게딱지가 붙어 있었다(사용자 리포트).
   * 납작한 타원 몸 = 머리 + 가슴마디 7(가장자리 판이 옆으로 뻗음) + 배마디 5(좁아짐) + 꼬리판 · 다리 7쌍(가늘고 길다) ·
   * 둘째 더듬이는 몸만큼 길다 · 꼬리 갈래(미각) 둘 · 큰 겹눈. 아주 빠르게 종종걸음 · 놀라면 멈칫했다가 내달린다 ════ */
  function isopodFrom(art, lenCm) {
    const s = lenCm / 3, root = new THREE.Group(), body = pivot(root, [0, 0.34 * s, 0]), inner = pivot(body); inner.scale.setScalar(s);
    const vs0 = VS; VS = vs0 / s;
    const P0 = pix(art), Pw = P0 ? P0.w : 100, Ph = P0 ? P0.h : 100;
    // 마디 — [앞 z, 뒤 z, 반폭] (몸길이 3 단위 · 머리가 +z)
    const segs = [[1.5, 1.22, 0.42]];
    for (let i = 0; i < 7; i++) { const z0 = 1.22 - i * 0.235; segs.push([z0, z0 - 0.235, 0.6 + Math.sin((i + 0.5) / 7 * Math.PI) * 0.12]); }
    for (let i = 0; i < 5; i++) { const z0 = 1.22 - 7 * 0.235 - i * 0.12; segs.push([z0, z0 - 0.12, 0.44 - i * 0.05]); }
    const telZ = segs[segs.length - 1][1];
    const half = (z) => { for (const [a, b, w] of segs) if (z <= a && z >= b) { const u = (a - z) / (a - b); return w * (0.92 + 0.08 * Math.sin(u * Math.PI)); } return z < telZ && z > telZ - 0.22 ? 0.2 * (1 - (telZ - z) / 0.22) + 0.06 : -1; };
    const segEdge = (z) => segs.some(([a]) => Math.abs(z - a) < VS * 0.6);
    sculpt(inner, [-0.9, -0.3, telZ - 0.3, 0.9, 0.4, 1.6], (x, y, z) => { const w = half(z); if (w < 0) return false; const u = Math.abs(x) / w; return u <= 1 && y >= -0.06 && y <= 0.16 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.02; },
      (x, y, z, ox, oy) => {
        if (oy < 0) return 0x8a8478;
        const a = P0 ? artAvg(art, 0.5 + x / 2.2, 0.5 - (z - 0.2) / 3.4, VS / 2.2, VS / 3.4) : null;
        const c = a != null ? shade(a, 0.55) : 0x4a4840;   // 갯강구는 짙은 잿빛 갈색(그림 가운데가 밝게 뽑힌다)
        return segEdge(z) ? shade(c, 0.7) : Math.abs(x) > half(z) * 0.82 ? shade(c, 0.85) : c;
      });
    const legs = [], ant = [], uro = [];
    for (const sd of [-1, 1]) {
      // 겹눈
      const e = pivot(inner, [sd * 0.33, 0.12, 1.34]); sculpt(e, [-0.15, -0.15, -0.15, 0.15, 0.15, 0.15], (x, y, z) => x * x + (y / 0.8) ** 2 + z * z <= 0.12 ** 2, () => 0x141414);
      // 더듬이 — 둘째(몸만 한 길이 · 마디 넷) · 첫째(짧음)
      ant.push(limb(inner, [sd * 0.18, 0.05, 1.5], [0, -Math.PI / 2 + sd * 0.55, 0.12], [[0.5, 0.05, 0.05, 0.045, 0.045, null, () => 0x4a4640], [0.6, 0.045, 0.045, 0.04, 0.04, [0, sd * 0.25, 0], () => 0x55504a], [0.8, 0.035, 0.035, 0.025, 0.025, [0, sd * 0.15, 0], () => 0x5e5a52], [0.7, 0.025, 0.025, 0.015, 0.015, [0, sd * 0.1, 0], () => 0x66625a]]));
      limb(inner, [sd * 0.1, 0.06, 1.52], [0, -Math.PI / 2 + sd * 0.3, 0.3], [[0.2, 0.03, 0.03, 0.02, 0.02, null, () => 0x6a665e]]);
      // 다리 7쌍 — 가슴마디마다
      for (let i = 0; i < 7; i++) {
        const z = (segs[i + 1][0] + segs[i + 1][1]) / 2, w = segs[i + 1][2], a = 0.75 - i * 0.25;
        const lg = limb(inner, [sd * w * 0.8, -0.02, z], [0, sd > 0 ? -a : -(Math.PI - a), 0.15], [[0.45, 0.035, 0.04, 0.03, 0.035, null, () => 0x6e6a60], [0.5, 0.03, 0.035, 0.025, 0.03, [0, 0, -0.9], () => 0x7a766a], [0.35, 0.025, 0.025, 0.012, 0.012, [0, 0, -0.4], () => 0x8a8678]]);
        legs.push({ j: lg[0], k: lg[1], joints: lg, i, sd, by: lg[0].rotation.y, bz: lg[0].rotation.z });
      }
      // 꼬리 갈래(미각) — 둘로 갈라진 긴 가시
      const u0 = pivot(inner, [sd * 0.12, 0.02, telZ - 0.12], [0, Math.PI / 2 - sd * 0.35, 0]);
      limb(u0, [0, 0, 0], [0, 0, 0], [[0.22, 0.05, 0.04, 0.04, 0.035, null, () => 0x5a564e]]);
      for (const f of [-1, 1]) limb(u0, [0.2, 0, 0], [0, f * 0.2, 0], [[0.35, 0.03, 0.03, 0.012, 0.012, null, () => 0x6a665c]]);
      uro.push(u0);
    }
    VS = vs0;
    for (const L of legs) L.ik = createLegIK(THREE, L.joints, 1);
    // 앞에서 뒤로 물결 지는 걸음(다리 일곱 쌍이 조금씩 늦게 · 맞은편은 반 박자)
    const gait = createLegGait(THREE, root, legs, { sideways: false, duty: 0.6, lift: 0.16 * s, sole: VS * 0.5, offset: (L) => L.i * 0.29 + (L.sd > 0 ? 0 : 0.5) });
    return { root, body, gait, rad: lenCm * 0.9, walkV: lenCm * 1.8, swimV: lenCm, canSwim: false, sideways: false, legs,
      anim(t, M, dt) {
        gait.update(dt, !M.held);
        if (M.held) legs.forEach((L) => { const ph = t * 30 + L.i * 0.9 + (L.sd > 0 ? 0 : Math.PI); L.ik.reset(); L.j.rotation.y += Math.sin(ph) * 0.35; L.j.rotation.z += Math.max(0, Math.cos(ph)) * 0.35; });
        ant.forEach((A, q) => { A[0].rotation.y = A[0].userData.by ??= A[0].rotation.y; A[0].rotation.y = A[0].userData.by + Math.sin(t * 2.2 + q * 2) * 0.18 + M.startle * (q ? 0.3 : -0.3); A[1].rotation.z = Math.sin(t * 3 + q) * 0.1; });
        uro.forEach((u, q) => { u.rotation.z = Math.sin(t * 4 + q) * 0.05; });
      } };
  }

  /* ════ 새우 (도화새우) ════ */
  function buildShrimp(len) {
    const PLEO = [], ANT = [], s = len / 13, art = 'forage_pandalus_hypsinotus';
    const root = new THREE.Group(), body = pivot(root, [0, 2.9 * s, 0]), inner = pivot(body); inner.scale.setScalar(s);
    const artC = (z, y) => artAvg(art, 0.12 + (6.5 - z) / 13 * 0.87, 0.335 - y * 0.125, VS / 13 * 0.87, VS * 0.125);
    const vs0 = VS; VS = vs0 / s;
    sculpt(inner, [-1.3, -1.2, 1.0, 1.3, 1.4, 9.8], (x, y, z) => { const zz = z - 3.4; return (x / 1.05) ** 2 + ((y - 0.1) / 1.2) ** 2 + (zz / 2.7) ** 2 <= 1 || (z > 5.5 && z < 9.6 && Math.abs(x) < 0.16 && Math.abs(y - (0.75 + (z - 5.5) * 0.18)) < Math.max(0.12, 0.3 - (z - 5.5) * 0.04)); }, (x, y, z) => artC(z, y) ?? 0xe3622a);
    const abd = []; let j = pivot(inner, [0, 0.15, 1.0], [0, Math.PI / 2, 0]);
    const segL = [1.35, 1.25, 1.2, 1.1, 1.05, 1.4], segR = [1.0, 0.95, 0.88, 0.78, 0.66, 0.5];
    segL.forEach((L, i) => {
      j.rotation.z += i === 0 ? 0.08 : -0.11; root.updateMatrixWorld(true);
      const r = segR[i], jj = j;
      sculpt(j, [-0.3, -r - 0.4, -r, L + 0.2, r + 0.2, r], (x, y, z) => x >= -0.05 && x <= L + VS * 0.4 && (y / r) ** 2 + (z / (r * 0.9)) ** 2 <= 1 && !(y < -r * 0.55 && x > L * 0.85), (x, y, z) => { const p = new THREE.Vector3(x, y, z); jj.localToWorld(p); inner.worldToLocal(p); return artC(p.z, p.y) ?? 0xd8521c; });
      if (i < 5) for (const sd of [-1, 1]) { const pl = pivot(j, [L * 0.5, -r * 0.8, sd * r * 0.35]); sculpt(pl, [-0.3, -1.1, -0.3, 0.3, 0.1, 0.3], (x, y, z) => Math.abs(x) <= 0.1 && y <= 0 && y >= -0.85 * r && Math.abs(z) <= 0.16, () => 0xd8482a); PLEO.push({ p: pl, i }); }
      abd.push(j); j = pivot(j, [L, 0, 0]);
    });
    const tail = pivot(j, [0, 0, 0], [0, 0, 0.15]);
    sculpt(tail, [-0.2, -0.3, -1.4, 2.6, 0.3, 1.4], (x, y, z) => x >= 0 && x <= 2.4 && Math.abs(y) <= 0.15 + (2.4 - x) * 0.05 && Math.abs(z) <= 0.25 + x * 0.42, (x) => (x > 1.9 ? 0x9a2a10 : 0xc93c18));
    const legs = [];
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 5; i++) { const lg = limb(inner, [sd * 0.6, -0.9, 4.6 - i * 0.65], [0, (sd > 0 ? -1 : 1) * [0.9, 0.75, 0.62, 0, -0.62][i] - (sd > 0 ? 0 : Math.PI), -0.5], [[1.3 + i * 0.15, 0.06, 0.06, 0.05, 0.05, null, () => 0xc8401c], [1.7 + i * 0.25, 0.05, 0.05, 0.03, 0.03, [0, 0, -0.75], (t) => (t > 0.5 ? 0x8a1c0c : 0xd8482a)]]); legs.push({ j: lg[0], joints: lg, i, sd, by: lg[0].rotation.y, bz: lg[0].rotation.z }); }
      ANT.push({ j: limb(inner, [sd * 0.35, 0.55, 6.0], [0, -Math.PI / 2 + sd * 0.15, 0.55], [[3.0, 0.06, 0.06, 0.05, 0.05, null, () => 0xc8401c], [9.0, 0.05, 0.05, 0.04, 0.04, [0, 0, -0.66], () => 0xb83a1c], [7.0, 0.04, 0.04, 0.04, 0.04, [0, 0, -0.26], () => 0xa8361a]]), sd, long: true });
      ANT.push({ j: limb(inner, [sd * 0.25, 0.2, 6.2], [0, -Math.PI / 2 + sd * 0.35, 0.1], [[2.2, 0.06, 0.06, 0.05, 0.05, null, () => 0xd8482a], [2.0, 0.05, 0.05, 0.04, 0.04, [0, sd * 0.3, 0.2], () => 0xd8482a]]), sd, long: false });
      const eye = pivot(inner, [sd * 0.55, 0.65, 5.3]); sculpt(eye, [-0.4, -0.4, -0.4, 0.4, 0.4, 0.4], (x, y, z) => x * x + y * y + z * z <= 0.3 * 0.3 + 0.01, () => 0x141010);
    }
    VS = vs0;
    // 새우 걷는 다리는 뒤 세 쌍이다 — 앞 두 쌍은 끝이 집게라 먹이를 더듬는다(딛지 않는다)
    const walkers = legs.filter((L) => L.i >= 2), pickers = legs.filter((L) => L.i < 2);
    for (const L of legs) L.ik = createLegIK(THREE, L.joints, 1);
    const gait = createLegGait(THREE, root, walkers, { sideways: false, duty: 0.66, lift: 0.5 * s, sole: VS * 0.5, offset: (L) => (L.i - 2) / 3 + (L.sd > 0 ? 0 : 0.5) });
    const pleoOsc = osc();
    // 409(4) 꼬리 튕기기 — 배를 몸 밑으로 말면 꼬리 끝이 바닥 아래로 내려갔다(놀람 새우 블록 16 % · 5.7cm). 말린 꼬리가 바닥을 짚어 몸이 들린다
    const P0 = new THREE.Vector3(), tips = [...abd.map((a, i) => [a, segL[i], -segR[i]]), [tail, 2.4, -0.3]];
    const lowY = () => { root.updateMatrixWorld(true); let lo = 1e9; for (const [jj, L, y] of tips) { P0.set(L, y, 0); jj.localToWorld(P0); root.worldToLocal(P0); lo = Math.min(lo, P0.y); } return lo; };
    const bodyY0 = body.position.y, low0 = lowY();
    return { root, body, rad: len * 0.85, walkV: len * 0.2, swimV: len * 0.7, canSwim: true, legs, gait, legWalks: (L) => L.i >= 2,
      anim(t, M, dt) {
        const flick = Math.max(M.startle, M.held ? 0.7 : 0) * Math.max(0, Math.sin(t * 7)) ** 2;
        // 409(7) 뒤로 튕겨 가는 몫은 뿌리를 옮기는 쪽(통발 창 · 놀이판)이 맡는다 — 여기서 몸만 뒤로 보냈다가 되돌리면 다시 앞으로 미끄러져 왔다
        abd.forEach((a, i) => { a.rotation.z = (i === 0 ? 0.08 : -0.11) - flick * 0.45 * (i > 0 ? 1 : 0) + M.swim * (i > 0 ? 0.08 : -0.05); });
        body.position.y = bodyY0; if (!M.held) { const d = low0 - lowY(); if (d > 0) body.position.y += d; }
        const onFoot = M.swim < 0.5 && !M.held && flick < 0.2 && body.position.y - bodyY0 < 0.25 * s;   // 말린 꼬리가 몸을 밀어 올린 동안은 발이 뜬다
        gait.update(dt, onFoot);
        // 헤엄 · 꼬리 튕기기 — 걷는 다리는 뒤로 접어 몸에 붙인다(물 저항). 더듬는 앞다리는 늘 조금씩 움직인다
        for (const L of onFoot ? pickers : legs) { const pick = L.i < 2; L.ik.reset(); L.j.rotation.y += (onFoot ? 0 : (L.sd > 0 ? -0.6 : 0.6)) + (pick ? Math.sin(t * 5 + L.i * 2 + L.sd) * 0.12 : 0); L.j.rotation.z += (onFoot ? 0.45 + Math.sin(t * 7 + L.i + L.sd) * 0.12 : 0.6); }
        const pp = pleoOsc(t, 5 + M.swim * 14);
        PLEO.forEach((P) => { P.p.rotation.z = Math.sin(pp + P.i * 1.1) * (0.25 + M.swim * 0.4); });
        ANT.forEach((A) => A.j.forEach((jt, n) => { if (!n) return; jt.userData.by ??= jt.rotation.y; jt.userData.bz ??= jt.rotation.z;
          jt.rotation.y = jt.userData.by + (A.long ? Math.sin(t * 1.3 - n * 0.8 + A.sd) * 0.09 * (1 - M.swim) : Math.sin(t * 7 + A.sd * 2) * 0.12);
          jt.rotation.z = jt.userData.bz + (A.long ? (M.startle * 0.35 - M.swim * 0.4) * (n === 1 ? 1 : 0.3) : 0); }));   // 409(4) 놀라면 더듬이를 쳐든다(전엔 아래로 숙여 끝이 바닥을 뚫었다)
      } };
  }

  /* ════ 문어 (돌문어 · 낙지 · 대문어) — 빨판 붙기 ════ */
  function octoFrom(O) {
    const SKIN = [], s = O.mantle / 15;
    const root = new THREE.Group(), body = pivot(root, [0, 0, 0]);
    const skin = (x, y, z) => { const n = vnoise(x / (VS * 3.2), y / (VS * 3.2), z / (VS * 3.2)), d = h3(Math.round(x / (VS * 3)), Math.round(y / (VS * 3)), Math.round(z / (VS * 3))); return d > 0.93 ? O.skin[0] : n > 0.66 ? O.skin[2] : n < 0.36 ? O.skin[0] : n < 0.5 ? O.skin[1] : O.skin[3]; };   // 409(2) 몇 칸에 걸친 얼룩(칸마다 무작위는 체크무늬로 반짝였다)
    const mantle = pivot(body, [0, 7.0 * s, -6.0 * s], [-0.45, 0, 0]);
    const mr = [6.2 * s * O.mw, 6.6 * s * O.mw, 9.2 * s];
    SKIN.push(sculpt(mantle, [-mr[0] - 1, -mr[1] - 1, -mr[2] - 1, mr[0] + 1, mr[1] + 1, mr[2] + 1], (x, y, z) => { const b = (x / mr[0]) ** 2 + (y / mr[1]) ** 2 + (z / mr[2]) ** 2; return b <= 1 || (b <= 1.06 && h3(Math.round(x / VS), Math.round(y / VS), Math.round(z / VS)) > 1 - O.papillae); }, skin));
    SKIN.push(sculpt(body, [-5 * s, 0, -1 * s, 5 * s, 6.5 * s, 5.5 * s], (x, y, z) => (x / (4.4 * s)) ** 2 + ((y - 3.4 * s) / (3 * s)) ** 2 + ((z - 2 * s) / (3.4 * s)) ** 2 <= 1, skin));
    const eyes = [];
    for (const sd of [-1, 1]) {
      const e = pivot(body, [sd * 3.2 * s, 4.8 * s, 2.6 * s]), er = 1.25 * s * O.eye;
      eyes.push(e);
      sculpt(e, [-er - 0.5, -er - 0.5, -er - 0.5, er + 0.5, er + 0.5, er + 0.5], (x, y, z) => x * x + y * y + z * z <= er * er, (x, y, z) => (Math.abs(y) < er * 0.28 && sd * x > er * 0.48 && Math.abs(z) < er * 0.72 ? 0x141210 : sd * x > er * 0.4 ? O.iris : O.skin[3]));
    }
    const webMesh = sculpt(body, [-7 * s, 0.2 * s, -5 * s, 7 * s, 2.4 * s, 9 * s], (x, y, z) => { const r = Math.hypot(x, z - 2 * s); return r < 6.5 * s * O.web && Math.abs(y - (1.2 * s + r * 0.05)) < Math.max(0.45 * s, VS * 0.6); }, skin);
    const arms = [], tubes = [];
    for (let k = 0; k < 8; k++) {
      const a = (-157.5 + k * 45) * Math.PI / 180;
      const aj = a + (h3(k, 1, 2) - 0.5) * 0.4, dir = (k % 2 ? 1 : -1) * (h3(k, 9, 4) > 0.8 ? -1 : 1), c0 = (0.16 + h3(k, 5, 1) * 0.12) * O.curl, lift = h3(k, 2, 8) > 0.62, len = 0.85 + h3(k, 7, 3) * 0.2;
      const base = pivot(body, [Math.cos(aj) * 2.6 * s, 2.9 * s, Math.sin(aj) * 2.6 * s + 2 * s], [0, -aj, -0.243]);
      let j = base; const joints = [];
      const R0 = 2.5 * s * O.armR, L = 3.0 * s * O.armL * len, rad = (x) => Math.max(R0 * (1 - clamp(x / L, 0, 14) / 15.5), VS * 0.62);
      for (let i = 0; i < 14; i++) {
        // 409(4) 쉬는 팔 — 끝 쪽만 말린다(옛 굽음은 마디마다 고르게 쌓여 팔이 고리 넷 · 꽃 모양이 됐다)
        const n = pivot(j, [L, 0, 0]); n.userData.bz = i === 0 ? 0.17 : (lift && i > 8 ? 0.2 : -0.012); n.userData.by = dir * c0 * (i / 13) ** 4 * 2.0; joints.push(n); j = n;
      }
      const frames = [base, ...joints.slice(0, -1)], tipR = rad(14 * L), rMax = R0 + VS;
      const meshes = sculptTube(frames, L, -R0, 14 * L + tipR, rMax, rMax, (x, y, z) => { const r = rad(x), dx = x < 0 ? x : Math.max(0, x - 14 * L); return (dx / r) ** 2 + (y / (r * 0.9)) ** 2 + (z / r) ** 2 <= 1; }, (x, y, z, ox, oy) => {
        const r = rad(x);
        if (oy < 0 || y < -r * 0.45) { const ring = Math.floor(x / (1.1 * s * O.armR + VS)) % 2 === 0 && Math.abs(Math.abs(z) - r * 0.4) < r * 0.35 + VS * 0.3; return ring ? O.sucker : shade(O.sucker, 0.86); }
        return skin(x + k * 50, y, z);
      }, (x) => { const r = rad(x), dx = x < 0 ? x : Math.max(0, x - 14 * L); const h = r * Math.sqrt(Math.max(0.05, 1 - (dx / r) ** 2)); return [h * 0.9, h]; });
      SKIN.push(...meshes);
      joints.forEach((n) => { n.rotation.z = n.userData.bz; n.rotation.y = n.userData.by; });
      const tube = createSmoothTube(THREE, { root, frames, end: joints[13], segL: L, vs: VS, meshes }); tubes.push(tube);
      arms.push({ base, ay: -aj, joints, tube, k, dir, front: Math.sin(aj), segL: L, f: 1, anchor: null, reach: 0, R: Array.from({ length: 14 }, (_, i) => Math.max(R0 * (1 - (i + 1) / 15.5), VS * 0.62)) });
    }
    attachSmoothTubes(root, tubes);
    const armLen = 14 * 3.0 * s * O.armL;
    let skinT = -1, hideK = 0; const armOsc = osc();   // hideK = 외투막을 뒤로 눕힌 몫(409(14) 숨은 자세에서 나오면 서서히 풀린다)
    // 409(7) 쉬는 외투막(뒤로 26° 누움)의 가장 낮은 칸 — 숨 쉬며 부풀 때 바닥으로 꺼지지 않고 위로 부푼다(대문어 1.4cm)
    const mantleY0 = mantle.position.y; mantle.rotation.x = -0.45; root.updateMatrixWorld(true);
    let mantleLow = 0; { const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), py = root.worldToLocal(mantle.getWorldPosition(new THREE.Vector3())).y; mantle.traverse((o) => { if (!o.isInstancedMesh) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); mantleLow = Math.min(mantleLow, root.worldToLocal(v3.setFromMatrixPosition(m4)).y - py); } }); }
    /** CCD — 팔끝을 닻(몸 좌표)에 붙이도록 관절을 조금씩 돌린다 */
    const ccd = (A, target, w) => {
      root.updateMatrixWorld(true);
      const tip = new THREE.Vector3(), jp = new THREE.Vector3(), q = new THREE.Quaternion();
      const tW = body.localToWorld(target.clone());
      for (let it = 0; it < 2; it++) for (let i = A.joints.length - 2; i >= 1; i--) {
        const jt = A.joints[i - 1];
        jt.updateMatrixWorld(true); A.joints[A.joints.length - 1].getWorldPosition(tip); jt.getWorldPosition(jp);
        const toTip = jt.worldToLocal(tip.clone()).normalize(), toT = jt.worldToLocal(tW.clone()).normalize();
        const dy = Math.atan2(-toT.z, toT.x) - Math.atan2(-toTip.z, toTip.x), dz = Math.asin(clamp(toT.y, -1, 1)) - Math.asin(clamp(toTip.y, -1, 1));
        jt.rotation.y += clamp(dy, -0.022, 0.022) * w; jt.rotation.z += clamp(dz, -0.02, 0.02) * w;   // 409(4) 한 틀에 조금씩 — 마디 열셋이 같이 돌아 팔끝은 그 합만큼 간다(0.25면 닻을 새로 내린 틀에 팔끝이 24cm 튀었다)
        jt.rotation.y = clamp(jt.rotation.y, (jt.userData.by ?? 0) - 0.9, (jt.userData.by ?? 0) + 0.9);
        jt.rotation.z = clamp(jt.rotation.z, (jt.userData.bz ?? 0) - 0.22, (jt.userData.bz ?? 0) + 0.45);   // 아래로 꺾이는 것을 막아 팔이 바닥을 뚫지 않게
        jt.updateMatrixWorld(true);
      }
      void q;
    };
    const fgA = new THREE.Vector3(), fgB = new THREE.Vector3();
    // 409(14) 쉬는 팔의 마디 방향(몸 기준) — 팔뿌리 · 관절 차례
    const restQ = arms.map((A) => { const e = new THREE.Euler(0, A.ay, -0.243), out = [new THREE.Quaternion().setFromEuler(e)]; for (const jt of A.joints) out.push(out[out.length - 1].clone().multiply(new THREE.Quaternion().setFromEuler(e.set(0, jt.userData.by, jt.userData.bz)))); return out; });
    const lyT = new THREE.Quaternion(), lyU = new THREE.Quaternion(), lyP = new THREE.Quaternion();
    /**
     * 409(14) 쏟아져 뒤틀린 팔을 하나씩 바닥에 펴 딛는다(사용자 — 「바닥에서 정상적으로 길 수 있도록 몸과 다리를 알아서 틀도록 · 스스로 정돈하는 느낌」).
     * 마디마다 「지금 세상 방향」에서 「바로 앉았을 때의 세상 방향」으로 돌린다 — 몸이 아직 옆으로 누워 있어도 팔은 먼저 바닥에 놓이고, 몸은 그 위로 굴러 선다.
     * 팔뿌리 쪽 마디부터 끝으로 풀리고, 몸에 가까운 세 마디는 몸 방향과 섞어 꺾이지 않게 한다. 단지 안에서 줄였던 팔 길이도 함께 되돌린다.
     * @param {any} upQ 바로 앉은 몸의 세상 방향 @param {number[]} ages 팔마다 펴기 시작한 뒤 초(음수 = 아직) @returns 남은 가장 큰 각(rad)
     */
    function layArms(upQ, ages, dt) {
      root.updateMatrixWorld(true); root.getWorldQuaternion(lyU);
      let left = 0;
      arms.forEach((A, a) => {
        A.anchor = null;
        if (ages[a] > 0 && A.f < 1) self.armScale(a, Math.min(1, A.f + 0.7 * dt));
        const segs = [A.base, ...A.joints], W = segs.map((g) => g.getWorldQuaternion(new THREE.Quaternion()));
        lyP.copy(A.base.parent.getWorldQuaternion(lyP));
        segs.forEach((g, i) => {
          const w = Math.min(1, (i + 1) / 4);
          lyT.copy(lyU).slerp(upQ, w * w * (3 - 2 * w)).multiply(restQ[a][i]);
          const ang = W[i].angleTo(lyT), k = clamp((ages[a] - i * 0.035) / 0.4, 0, 1);
          left = Math.max(left, ang);
          W[i].rotateTowards(lyT, Math.min(ang * 5, 2.6 * k) * dt);
          g.quaternion.copy(lyP).invert().multiply(W[i]);
          lyP.copy(W[i]);
        });
      });
      return left;
    }
    /** 뒤집혀 읽힌 오일러 각(축 비틀림 180°)을 같은 방향의 바른 표현으로 — 쿼터니언으로 돌린 관절을 각마다 풀 때 */
    const unflip = (r, near = 0) => { if (Math.abs(r.x) > Math.PI / 2) r.set(wrapPi(r.x - Math.PI), Math.PI - r.y, wrapPi(r.z - Math.PI)); r.y = near + wrapPi(r.y - near); };
    /**
     * 409(14) 땅에 박은 빨판으로 긴다 — 팔마다 붙은 자리(at)는 세상에 그대로 있고, 몸이 다가가면 팔이 줄고 멀어지면 는다(뼈 없는 팔은 길이를 바꿔 몸을 끈다).
     * 너무 줄거나 늘거나 옆으로 틀어진 팔만 떼어 앞쪽에 다시 붙인다(이웃 팔은 붙어 있을 때만 · 한 번에 셋까지). 팔은 면을 따라 눕는다 — 벽이 있으면 벽을 타고 테두리에 걸쳐 바깥으로 넘어간다.
     * @param {{ profile: Function }} ground 땅 모양(trayGround) @param {number} yaw 몸 앞 방향 @param {number} reach 앞팔을 뻗는 몫(0 = 벽 앞까지 더듬기 ~ 1 = 다 뻗기) @param {number} go 가는 중인가(0 · 1)
     */
    const GRIP = 10, hold = arms.map(() => ({ at: new THREE.Vector3(), from: new THREE.Vector3(), now: new THREE.Vector3(), u: 1, on: false, cool: 0 }));
    const gB = new THREE.Vector3(), gX = new THREE.Vector3(), gY = new THREE.Vector3(), gZ = new THREE.Vector3(), gM = new THREE.Matrix4(), gQ = new THREE.Quaternion(), gP = new THREE.Quaternion();
    function gripArms(t, dt, ground, yaw, reach, go) {
      root.updateMatrixWorld(true);
      const sc = root.getWorldScale(fgB).x, sy = Math.sin(yaw), cy = Math.cos(yaw), full = arms.map((A) => GRIP * A.segL * sc);
      let swinging = hold.filter((H) => H.u < 1).length;
      arms.forEach((A, k) => {
        const H = hold[k]; A.anchor = null; A.base.getWorldPosition(gB);
        // 쉬는 방향(부챗살) — 세상에서
        const lx = Math.cos(A.ay), lz = -Math.sin(A.ay), rx = lx * cy + lz * sy, rz = -lx * sy + lz * cy, front = rx * sy + rz * cy;
        if (!H.on) { A.joints[GRIP - 1].getWorldPosition(H.at); H.now.copy(H.at); H.u = 1; H.on = true; H.cool = 0.2 + h3(k, 3, 3) * 0.6; }
        let dx = H.at.x - gB.x, dz = H.at.z - gB.z, d = Math.hypot(dx, dz) || 1e-6;
        const lift = A.R[4] * sc, len = (x, z, D) => { const pl = ground.profile(gB.x, gB.z, x, z, D, lift); let L = Math.abs(gB.y - pl[0][1]) * 0.4; for (let i = 1; i < pl.length; i++) L += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]); return L; };
        H.cool -= dt;
        if (H.u >= 1) {
          const f = len(dx / d, dz / d, d) / full[k], off = Math.abs(wrapPi(Math.atan2(dx, dz) - Math.atan2(rx, rz)));
          const bad = f > 1.1 || off > 0.95 || (go && f < 0.62) || f < 0.45, mate = [hold[(k + 7) % 8], hold[(k + 1) % 8]].every((M) => M.u >= 1);
          // 더듬기(reach < 1) — 앞팔은 붙어 있어도 자꾸 떼어 여기저기 짚어 본다
          const probe = reach < 1 && front > 0.35 && H.cool <= 0;
          if ((bad || probe) && swinging < 3 && mate) {
            // 새로 붙일 자리 — 앞팔은 멀리 · 뒷팔은 가까이
            const mix = go ? 0.45 : 0.1, wob = (h3(k, Math.floor(t * 5), 7) - 0.5) * 0.5; let nx = rx + sy * mix, nz = rz + cy * mix; const c = Math.cos(wob), s1 = Math.sin(wob), q = Math.hypot(nx, nz) || 1; [nx, nz] = [(nx * c + nz * s1) / q, (nz * c - nx * s1) / q];
            const want = full[k] * lerp(0.72, 1.0, (front + 1) / 2) * (front > 0.35 ? lerp(0.55 + h3(k, Math.floor(t * 3), 2) * 0.3, 1, clamp(reach, 0, 1)) : 1);
            const e = along(ground.profile(gB.x, gB.z, nx, nz, want * 1.2, lift), Math.max(0.01, want - Math.abs(gB.y - lift) * 0.4));
            H.from.copy(H.now); H.at.set(gB.x + nx * e[0], e[1], gB.z + nz * e[0]); H.u = 0; swinging++; H.cool = 0.5 + h3(k, Math.floor(t * 7), 5) * 0.7;
          }
        }
        if (H.u < 1) { H.u = Math.min(1, H.u + dt / 0.42); const e = H.u * H.u * (3 - 2 * H.u); H.now.lerpVectors(H.from, H.at, e); } else H.now.copy(H.at);
        dx = H.now.x - gB.x; dz = H.now.z - gB.z; d = Math.hypot(dx, dz) || 1e-6; dx /= d; dz /= d;
        // 면을 따라가는 길 — 팔뿌리(공중)에서 두 마디 안에 면으로 내려앉고, 떼어 옮기는 동안은 가운데가 뜬다
        const up = Math.sin(H.u * Math.PI) * 0.05 * s, pl = ground.profile(gB.x, gB.z, dx, dz, d + full[k], lift).map((p) => [p[0], p[1]]), land = 2.2 * A.segL * sc;
        const hl = pl.reduce((a, b) => (b[0] <= land ? b : a), pl[0])[1], path = [[0, gB.y]];
        // 팔뿌리 바로 앞의 벽은 그 위로 넘는다(내려앉는 곧은 줄보다 높은 모서리만 남긴다)
        for (const p of pl) if (p[0] <= land && p[1] > gB.y + (hl - gB.y) * p[0] / land + 1e-3) path.push(p);
        if (hl <= path[path.length - 1][1]) path.push([land, hl]);
        for (const p of pl) if (p[0] > land) path.push(p);
        const L0 = (() => { let L = 0; for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; if (b[0] >= d) { L += Math.hypot(b[0] - a[0], b[1] - a[1]) * (b[0] - a[0] > 1e-9 ? (d - a[0]) / (b[0] - a[0]) : 1); break; } L += Math.hypot(b[0] - a[0], b[1] - a[1]); } return L; })();
        self.armScale(k, A.f + clamp(clamp(L0 / full[k], 0.55, 1.12) - A.f, -1.4 * dt, 1.4 * dt));
        const step = A.segL * sc * A.f, W = [A.base, ...A.joints].map((g) => g.getWorldQuaternion(new THREE.Quaternion())), segs = [A.base, ...A.joints];
        gP.copy(A.base.parent.getWorldQuaternion(gP));
        let a = along(path, 0);
        for (let i = 0; i < segs.length; i++) {
          const b = along(path, step * (i + 1)), hr = b[0] - a[0], hy = b[1] - a[1] + (up ? up * (Math.sin(Math.min(1, (i + 1) / GRIP) * Math.PI) - Math.sin(Math.min(1, i / GRIP) * Math.PI)) + (i >= GRIP ? up * 0.05 : 0) : 0), q = Math.hypot(hr, hy) || 1, R1 = hr / q, H1 = hy / q;
          gX.set(dx * R1, H1, dz * R1); gY.set(-dx * H1, R1, -dz * H1);
          // 팔끝은 말리고 온 팔이 천천히 굼실댄다(면 안에서만 도니 땅 · 벽을 떠나지 않는다)
          const tip = Math.max(0, i - GRIP + 1), bend = Math.sin(i * 0.75 + A.k * 2.1 + t * 0.7) * 0.2 * Math.min(1, i / 3) + A.dir * tip * (0.34 + 0.12 * Math.sin(t * 0.9 + A.k));
          gX.applyQuaternion(gQ.setFromAxisAngle(gY, bend)); gZ.crossVectors(gX, gY);
          gQ.setFromRotationMatrix(gM.makeBasis(gX, gY, gZ));
          const ang = W[i].angleTo(gQ); W[i].rotateTowards(gQ, Math.min(ang * 14, 7 - i * 0.25) * dt);
          segs[i].quaternion.copy(gP).invert().multiply(W[i]); gP.copy(W[i]); a = b;
        }
      });
    }
    const gripReset = () => { for (const H of hold) H.on = false; };
    function floorGuard(fy) {
      root.updateMatrixWorld(true);
      const sc = root.getWorldScale(fgB).y;
      for (const A of arms) for (let i = 0; i < A.joints.length; i++) {
        const fr = i === 0 ? A.base : A.joints[i - 1];
        A.joints[i].getWorldPosition(fgA); const need = fy + A.R[i] * sc - fgA.y;
        if (need <= 0) continue;
        fr.getWorldPosition(fgB); const L = Math.max(1e-5, fgA.distanceTo(fgB));
        fr.rotation.z += Math.min(0.3, Math.asin(clamp(need / L, 0, 1)) + 0.02);
        fr.updateMatrixWorld(true);
      }
    }
    /**
     * 409(5) 단단한 것 지킴 — push(관절 세상 자리, 굵기, 밀 몫 out)가 참이면 그 관절을 밀 몫만큼 옮기도록 앞 마디를 돌린다.
     * 바구니 바닥만 보던 팔이 테두리 벽을 뚫고 나갔다(사용자 스크린샷) — 벽 · 바닥 · 바깥 땅을 다 본다. 마디마다 한 틀 0.35rad 상한(튐 막기)
     */
    const sgW = new THREE.Vector3(), sgP = new THREE.Vector3(), sgQ = new THREE.Quaternion(), sgR = new THREE.Quaternion(), sgS = new THREE.Quaternion(), sgI = new THREE.Quaternion();
    function solidGuard(push) {
      root.updateMatrixWorld(true);
      const sc = root.getWorldScale(fgB).y;
      let n = 0;
      for (const A of arms) for (let i = 0; i < A.joints.length; i++) {
        A.joints[i].getWorldPosition(fgA);
        if (!push(fgA, A.R[i] * sc, sgP)) continue;
        const fr = i === 0 ? A.base : A.joints[i - 1];
        // 409(11) 앞 관절에서 본 방향을 세상에서 돌린다 — 오일러 각 둘에 더하면 돌아 누운 관절은 엉뚱한 쪽으로 돌아, 바닥에 눕힌 팔이 틀마다 들려 허공에 섰다
        fr.getWorldPosition(fgB); const to = sgW.copy(fgA).add(sgP).sub(fgB).normalize(), from = fgA.sub(fgB).normalize(), ang = Math.acos(clamp(from.dot(to), -1, 1));
        if (ang < 1e-5) continue;
        sgQ.setFromUnitVectors(from, to); if (ang > 0.35) sgQ.slerp(sgI, 1 - 0.35 / ang);
        fr.parent.getWorldQuaternion(sgR); fr.quaternion.premultiply(sgS.copy(sgR).invert().multiply(sgQ).multiply(sgR));
        fr.updateMatrixWorld(true);
        n++;
      }
      return n;
    }
    const self = { root, body, rad: O.mantle * 2.6, walkV: O.mantle * 0.8, swimV: O.mantle * 3, canSwim: true, jet: true, armLen: armLen, solidGuard, layArms, gripArms, gripReset,
      /** 팔끝 닻 — 붙은 팔 수(빨판으로 버티는 힘) */
      gripCount: () => arms.filter((A) => A.anchor).length,
      anchors: () => arms.map((A) => A.anchor),
      releaseAll() { arms.forEach((A) => { A.anchor = null; A.cool = 0; }); },
      /** 409(2) 팔 하나를 쉬는 자세로(숨은 자세에서 벽을 감던 팔을 놓는다 — 흔들어 하나씩 미끄러질 때) */
      restArm(k) { const A = arms[k]; A.base.rotation.set(0, A.ay, -0.243); A.joints.forEach((jt) => jt.rotation.set(0, jt.userData.by ?? 0, jt.userData.bz ?? 0)); A.anchor = null; },
      /** 409(2) 모든 팔을 쉬는 자세로 — 숨은 자세 그대로 떨어지면 감은 팔이 몸 밑으로 뻗어 바구니 위에 48cm 떠 있었다 */
      resetPose() { for (let k = 0; k < 8; k++) this.restArm(k); },
      /**
       * 409(4) 팔 줄이기 · 늘이기(사용자 — 「다리가 어느 정도는 늘어나거나 줄어들 수 있기 때문에 … 일부 다리는 좀 줄이는 대신 몸통부 연결부를 조금 불리기도」).
       * f = 마디 길이 비(0.55 ~ 1.15) — 줄면 굵어진다(부피는 그대로) · 팔이 많이 줄수록 팔 사이 막(연결부)이 부푼다.
       */
      armScale(k, f) {
        const A = arms[k]; A.f = clamp(f, 0.55, 1.15);
        const g = clamp(1 / Math.sqrt(A.f), 0.9, 1.35);
        A.tube.state.cross = g;   // 길이는 관절 자리가 정한다(곡선 살이 따라 줄어든다)
        A.joints.forEach((jt) => { jt.position.x = A.segL * A.f; });
        const short = arms.reduce((a, B) => a + Math.max(0, 1 - B.f), 0) / 8;
        webMesh.scale.set(1 + short * 0.9, 1 + short * 1.6, 1 + short * 0.9);
      },
      /** 팔뿌리 마디들 — 이 밑은 팔, 나머지는 몸(외투막 · 머리 · 막) */
      armRoots: arms.map((A) => A.base),
      /** 팔 하나의 굵기(세상 m · 팔뿌리 · 관절 14 자리마다) — 줄인 팔은 굵어진 만큼 */
      armRadii(k) { const A = arms[k], ws = root.getWorldScale(new THREE.Vector3()).x, g = clamp(1 / Math.sqrt(A.f), 0.9, 1.35); return [A.R[0] / (1 - 1 / 15.5), ...A.R].map((r) => r * g * ws); },
      /** 팔 하나의 관절 자리(세상) 목록 — 팔뿌리 · 관절 14 */
      armPoints(k) { const A = arms[k], v = []; root.updateMatrixWorld(true); v.push(A.base.getWorldPosition(new THREE.Vector3())); for (const j of A.joints) v.push(j.getWorldPosition(new THREE.Vector3())); return v; },
      /** 숨은 자세 — 팔 마디가 차례로 pts[i+1]을 보게 돌린다(pts = 세상 자리 · 팔뿌리부터) */
      aimArm(k, pts) {
        const A = arms[k], segs = [A.base, ...A.joints.slice(0, -1)], o = new THREE.Vector3(), cur = new THREE.Vector3(), want = new THREE.Vector3(), q = new THREE.Quaternion(), qp = new THREE.Quaternion();
        for (let i = 0; i < segs.length && i + 1 < pts.length; i++) {
          const g = segs[i];
          g.updateMatrixWorld(true);
          o.setFromMatrixPosition(g.matrixWorld);
          cur.set(1, 0, 0).transformDirection(g.matrixWorld);
          want.copy(pts[i + 1]).sub(o);
          if (want.lengthSq() < 1e-12) continue;
          q.setFromUnitVectors(cur, want.normalize());
          g.parent.getWorldQuaternion(qp);
          g.quaternion.premultiply(qp.clone().invert().multiply(q).multiply(qp));
          g.updateMatrixWorld(true);
        }
      },
      anim(t, M, dt) {
        const pulse = M.swim * Math.max(0, Math.sin(t * 5)), crawl = M.walk * (1 - M.swim), ap = armOsc(t, 1.4 + crawl * 2);
        root.updateMatrixWorld(true);
        // 눈 — 볼 곳(세상 자리)이 있으면 그쪽으로 눈동자를 돌린다
        if (M.look) for (const e of eyes) { const l = e.parent.worldToLocal(new THREE.Vector3(M.look.x, M.look.y, M.look.z)).sub(e.position); e.rotation.y += (clamp(Math.atan2(l.x, l.z) * 0.5, -0.6, 0.6) - e.rotation.y) * 0.08; }
        // 숨은 자세(통 안) — 팔은 aimArm으로 벽에 둘러 둔 그대로, 숨쉬기와 살갗만
        // 409(14) 늘어진 몸(M.limp — 떨어지는 동안 · 바닥에서 자세를 고치는 동안)의 팔은 부르는 쪽이 정한다(layArms)
        if (!M.hide && !M.limp) for (const A of arms) {
          const curlK = (1 + M.startle * 0.6 + (M.coil ?? 0)) * (1 - M.swim);   // coil = 좁은 곳(단지)에서 팔을 더 말아 넣는다
          unflip(A.base.rotation, A.ay); for (const jt of A.joints) unflip(jt.rotation);
          { const w = lerp(A.ay, -Math.PI / 2 + (A.k - 3.5) * 0.06, M.swim); A.base.rotation.y = M.held ? A.base.rotation.y + clamp(w - A.base.rotation.y, -0.3, 0.3) : w; }
          A.base.rotation.z += (lerp(-0.243, -0.05, M.swim) - A.base.rotation.z) * (1 - Math.exp(-(dt || 1 / 12) * 7));
          // 409(4) 쉬는 자세로 천천히 돌아간다 — 닻을 뗀 그 틀에 확 펴지면 팔끝이 한 틀에 40 ~ 86cm 튀었다
          const kb = 1 - Math.exp(-(dt || 1 / 12) * 2.4);   // 한 박자(1/12초)에 약 18%씩 — 7이면 놓는 틀에 팔끝이 24cm 튀었다
          if (!A.anchor) A.joints.forEach((jt, i) => { const w = Math.sin(ap - i * 0.55 + A.k * 1.7);
            jt.rotation.y += clamp((jt.userData.by * curlK + A.dir * w * 0.05 * (i / 6) * (1 - M.swim * 0.8) - jt.rotation.y) * kb, -0.05, 0.05);   // 409(7) 관절마다 상한 — 감겼던 팔이 놓는 틀에 마디 열넷이 한꺼번에 풀려 팔끝이 12cm 튀었다
            jt.rotation.z += (jt.userData.bz * (1 - M.swim) + Math.max(0, -w) * 0.04 * (i / 7) + M.swim * 0.012 - jt.rotation.z) * kb; });
          // 409(14) 팔을 축으로 비틀린 몫도 푼다 — 단지 벽을 감던 비틀림(156°)이 바닥에서도 그대로 남아 빨판이 하늘을 보고 팔이 선 채였다
          for (const jt of [A.base, ...A.joints]) jt.rotation.x -= clamp(jt.rotation.x * kb, -0.05, 0.05);
          // 빨판 붙기 — 기는 동안 앞쪽 팔부터 닻을 내리고, 늘어나면 떼어 앞에 다시 붙인다
          const grip = (crawl > 0.3 || M.grip) && M.swim < 0.4 && !M.held;
          if (!grip) { A.anchor = null; continue; }
          if (A.anchor) {
            const local = body.worldToLocal(A.anchor.clone());
            const dist = Math.hypot(local.x, local.z);
            if (dist > armLen * 0.95 || (crawl > 0.3 && local.z < -armLen * 0.25 && h3(A.k, Math.floor(t * 2), 1) > 0.5)) A.anchor = null;
            else {
              ccd(A, local, 0.6);
              // 바닥 밑으로 처진 마디는 아래 바닥 지킴(floorGuard)이 조금씩 들어 올린다 — 예전처럼 닻을 떼면 그 틀에 팔 전체가 쉬는 자세로 24cm 튀었다
            }
          } else if (t > (A.cool ?? 0) && h3(A.k, Math.floor(t * 3), 3) > 0.55) {
            const ang = -A.ay + (M.grip ? 0 : (A.front > 0 ? 0 : 0.6) * A.dir), r = armLen * (0.55 + h3(A.k, Math.floor(t), 5) * 0.3);
            const p = new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r + 2 * s);
            const w = body.localToWorld(p.clone()); w.y = M.floorY ?? 0;
            A.anchor = M.surface ? M.surface(w) : w;
          }
        }
        // 409(4) 바닥 지킴 — 관절이 바닥 아래(굵기만큼)로 내려가면 앞 마디를 들어 올린다(기는 동안 팔이 6 ~ 12cm 바닥을 뚫었다)
        const onFloor = M.floorY != null && !M.hide && M.swim < 0.5 && !M.held;
        if (onFloor && !M.limp) floorGuard(M.floorY);
        for (const A of arms) A.tube.state.floorY = onFloor ? M.floorY : null;   // 관절 사이 살도(굵은 대문어 팔이 바닥 밑 1.5cm로 처졌다)
        const br = 1 + Math.sin(t * 2.2) * 0.05 * (1 - M.swim) - pulse * 0.18;
        mantle.scale.set(br, br * (1 - M.startle * 0.15), br); hideK = M.hide ? 1 : hideK * Math.exp(-(dt || 1 / 12) * 3); mantle.rotation.x = lerp(-0.45 - 0.6 * hideK, -1.35, M.swim); mantle.position.y = mantleY0 + (onFloor && !M.limp ? Math.max(0, VS * 0.4 - (body.position.y + mantleY0 + mantleLow * br)) : 0);   // 409(4) 숨은 문어는 외투막을 뒤로 눕혀 바닥에 댄다
        const tick = (t * 12) | 0;
        if (tick !== skinT) { skinT = tick; recolor(SKIN, (i, j, k) => 0.9 + (Math.sin(t * 0.7 + i * 0.09 + k * 0.06 - j * 0.04) * 0.5 + 0.5) * 0.2 - M.startle * 0.22 + M.swim * 0.06); }
      } };
    return self;
  }
  const OCTO = { mantle: 15, mw: 1, armL: 1, armR: 1, curl: 1, web: 1, eye: 1, papillae: 0.07, skin: [0x6a3424, 0x8a4a34, 0xb87a5a, 0x9a5a40], sucker: 0xf2e0c8, iris: 0xe8d6a0 };
  const NAKJI = { mantle: 6, mw: 0.85, armL: 1.45, armR: 0.6, curl: 1.15, web: 0.6, eye: 1.1, papillae: 0.02, skin: [0x8a6e5c, 0xa68a76, 0xc8b0a0, 0xb49a88], sucker: 0xe8d8cc, iris: 0xd8c8a0 };
  const BIGOCTO = { mantle: 28, mw: 1.05, armL: 1.15, armR: 1.1, curl: 0.9, web: 1.1, eye: 0.9, papillae: 0.12, skin: [0x6a1e14, 0x9a3a24, 0xd8a088, 0xb85a3c], sucker: 0xf0d0c0, iris: 0xd8c070 };

  /* ════ 고둥 (소라 · 보말) — 흡착면이 바닥 · 발로 미끄러진다 ════ */
  /* 409(2) 고둥 다시 빚기(사용자 리포트 — 소라가 이상함):
   *  옛 몸은 껍데기를 바닥에서 평평하게 잘라 그 밑면(흰 판)이 걸을 때 드러났고, 발은 따로 노는 깔개, 나선 층이 안 보이고 가시가 아무 데나 꽂혀 있었다.
   *  새 몸: ① 자르지 않은 나선 관 — 입구가 아래 · 앞을 보게 자동으로 세우고 뾰족한 끝은 위 · 뒤 ② 입구는 안이 빈 둥근 구멍(안쪽 진주빛 · 깊을수록 어둡게)
   *  ③ 소라 가시 = 어깨 한 줄 + 아랫줄 한 줄(관을 따라 · 입구 쪽으로 굽음) ④ 나선 띠(관 둘레 각) · 성장선(관 길이) ⑤ 발 · 머리 · 더듬이 · 눈자루가 입구에서 나온다
   *  ⑥ 두꺼운 흰 뚜껑(소용돌이)은 기어갈 때 발 뒤 등에 · 놀라면 몸을 당겨 뚜껑으로 입구를 막는다 */
  function snailFrom(S) {
    const root = new THREE.Group(), shellG = pivot(root), soft = pivot(root);
    const k = Math.log(1 / S.shrink) / (Math.PI * 2), C = (t) => { const e = Math.exp(-k * t); return [S.R0 * e * Math.cos(t), S.HS * (1 - e), S.R0 * e * Math.sin(t)]; }, rT = (t) => S.r0 * Math.exp(-k * t);
    const tubeT = (x, y, z) => { let phi = Math.atan2(z, x); if (phi < 0) phi += Math.PI * 2; for (let n = -1; n < 7; n++) { const t = phi + n * Math.PI * 2; if (t < -1.0) continue; const [cx, cy, cz] = C(t); if (Math.hypot(x - cx, y - cy, z - cz) <= rT(t)) return t; } return null; };
    const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    const tangent = (t) => V3(C(t + 0.01)).sub(V3(C(t))).normalize();
    // 관 단면 틀 — 바깥(감김 축에서 먼 쪽) · 위(꼭지 쪽)
    const frame = (t) => { const T = tangent(t), Rr = new THREE.Vector3(Math.cos(t), 0, Math.sin(t)); Rr.addScaledVector(T, -Rr.dot(T)).normalize(); const Up = new THREE.Vector3().crossVectors(T, Rr).normalize(); if (Up.y < 0) Up.negate(); return { T, Rr, Up }; };
    // 가시 — 어깨 줄 · 아랫줄(소라만)
    const spineAt = [];
    if (S.spines) for (const [psi, rows] of [[0.95, 1], [-0.42, 0.62]]) {
      for (let t = 0.25; t < Math.PI * 2 * (rows === 1 ? 1.45 : 0.95); t += 0.6 * (1 + t / (Math.PI * 7))) {
        const { T, Rr, Up } = frame(t), dir = Rr.clone().multiplyScalar(Math.cos(psi)).addScaledVector(Up, Math.sin(psi)).normalize(), e = Math.exp(-k * t);
        const b = V3(C(t)).addScaledVector(dir, rT(t) * 0.82);
        const d = dir.clone().addScaledVector(T, -0.35).normalize();   // 입구 쪽으로 살짝 굽는다
        spineAt.push({ b: [b.x, b.y, b.z], d: [d.x, d.y, d.z], len: (2.4 * e + 0.5) * S.spines * rows, r: (0.55 * e + 0.16) * S.spines });
      }
    }
    const inSpine = (x, y, z) => { for (const sp of spineAt) { const px = x - sp.b[0], py = y - sp.b[1], pz = z - sp.b[2], t = px * sp.d[0] + py * sp.d[1] + pz * sp.d[2]; if (t < 0 || t > sp.len) continue; if (Math.hypot(px - t * sp.d[0], py - t * sp.d[1], pz - t * sp.d[2]) <= Math.max(VS * 0.55, sp.r * (1 - t / sp.len * 0.6))) return true; } return false; };
    // 입구가 아래 · 앞(+z), 꼭지가 위 · 뒤를 보게 세운다
    // 409(5) 입구는 관을 비스듬히 자른 면이다 — 관에 수직으로 자르면 입구가 옆을 보고, 그 입구를 아래로 돌리면 감김 축이 누워
    //  껍데기가 옆으로 누운 덩어리가 되고 입구 밑에 큰 틈이 생겼다(발이 기둥처럼 길어짐). 실제 소라 입구는 밑면을 비스듬히 본다.
    const apC = V3(C(0)), T0 = tangent(0), R0v = new THREE.Vector3(1, 0, 0).addScaledVector(T0, -T0.x).normalize();
    const apN = new THREE.Vector3(0, -1, 0).addScaledVector(R0v, 0.4).addScaledVector(T0, -0.45).normalize(), apex = V3(C(Math.PI * 12));
    const beyond = (p) => (p.x - apC.x) * apN.x + (p.y - apC.y) * apN.y + (p.z - apC.z) * apN.z;   // + = 입구 면 바깥(잘려 나감)
    const q1 = new THREE.Quaternion().setFromUnitVectors(apN, new THREE.Vector3(0, -0.97, 0.24).normalize());
    const a1 = apex.clone().sub(apC).applyQuaternion(q1), nDown = new THREE.Vector3(0, -0.97, 0.24).normalize();
    const ah = a1.clone().addScaledVector(nDown, -a1.dot(nDown)), want = new THREE.Vector3(0, 1, -1).addScaledVector(nDown, -new THREE.Vector3(0, 1, -1).dot(nDown));
    const roll = Math.atan2(new THREE.Vector3().crossVectors(ah, want).dot(nDown), ah.dot(want));
    const q = new THREE.Quaternion().setFromAxisAngle(nDown, roll).multiply(q1), qi = q.clone().invert();
    // 409(5) 가시는 입구 면 밑으로 내려가지 않는다 — 아랫줄 가시 끝이 입구보다 낮아 몸이 나오면 껍데기가 발 위 3cm에 기둥처럼 떠 있었다
    //  (실제 소라는 입구 둘레 밑면이 평평해 기어갈 때 입구 테가 바닥 바로 위에 온다)
    for (let i = spineAt.length - 1; i >= 0; i--) {
      const sp = spineAt[i], depth = (len) => new THREE.Vector3(sp.b[0] + sp.d[0] * len, sp.b[1] + sp.d[1] * len, sp.b[2] + sp.d[2] * len).sub(apC).applyQuaternion(q).dot(nDown) + sp.r;
      const lim = -S.r0 * 0.25;
      if (depth(0) > lim) { spineAt.splice(i, 1); continue; }
      if (depth(sp.len) > lim) { let lo = 0, hi = sp.len; for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (depth(m) > lim) hi = m; else lo = m; } sp.len = lo; if (sp.len < VS) spineAt.splice(i, 1); }
    }
    // 세운 뒤의 범위 — 가장 낮은 점을 바닥(y = 0)에
    let yMin = 1e9; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    const grow = (p, r) => { const w = p.clone().sub(apC).applyQuaternion(q); yMin = Math.min(yMin, w.y - r); bb[0] = Math.min(bb[0], w.x - r); bb[1] = Math.min(bb[1], w.y - r); bb[2] = Math.min(bb[2], w.z - r); bb[3] = Math.max(bb[3], w.x + r); bb[4] = Math.max(bb[4], w.y + r); bb[5] = Math.max(bb[5], w.z + r); };
    for (let t = -1.0; t < Math.PI * 14; t += 0.08) grow(V3(C(t)), rT(t) + VS);
    for (const sp of spineAt) grow(new THREE.Vector3(sp.b[0] + sp.d[0] * sp.len, sp.b[1] + sp.d[1] * sp.len, sp.b[2] + sp.d[2] * sp.len), sp.r + VS);
    const lift = -yMin;
    const Lp = new THREE.Vector3();
    const toLocal = (x, y, z) => Lp.set(x, y - lift, z).applyQuaternion(qi).add(apC);
    const hollowT = 1.1;   // 입구에서 안쪽으로 비운 몫(관 길이 각)
    const apW = new THREE.Vector3(0, lift, 0);   // 세운 뒤 입구 가운데(세상) = (0, lift, 0) — apC를 원점으로 옮겼다
    const ext = Math.max(-bb[0], bb[3], -bb[2], bb[5]);
    const inShell = (x, y, z) => {
      const p = toLocal(x, y, z);
      const b = beyond(p);
      if (b > 0) return false;   // 입구 면 바깥은 잘려 나간다(밑면이 그 면에 맞춰 평평하다)
      const t = tubeT(p.x, p.y, p.z);
      if (t !== null) { if (b > -S.r0 * 1.6 && t < hollowT + 0.6) { const [cx, cy, cz] = C(t); if (Math.hypot(p.x - cx, p.y - cy, p.z - cz) < rT(t) * 0.72) return false; } return true; }   // 입구 안쪽은 빈 굴
      return inSpine(p.x, p.y, p.z);
    };
    sculpt(shellG, [bb[0], bb[1] + lift, bb[2], bb[3], bb[4] + lift, bb[5]], inShell, (x, y, z) => {
      const p = toLocal(x, y, z), t = tubeT(p.x, p.y, p.z);
      if (t === null) return S.col.spine;
      const [cx, cy, cz] = C(t), r = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
      const bd = -beyond(p);
      if (bd < S.r0 * 1.7 && t < hollowT + 0.6 && r < rT(t) * 0.86) return shade(S.col.lip, 1 - clamp(bd / (S.r0 * 1.7), 0, 1) * 0.55);   // 입구 안쪽 · 입구 테 — 진주빛 · 깊을수록 어둡게
      if (bd < VS * 1.5) return shade(S.col.lip, 0.8);   // 입구 둘레 밑면(테)
      const { Rr, Up } = frame(t), off = new THREE.Vector3(p.x - cx, p.y - cy, p.z - cz), psi = Math.atan2(off.dot(Up), off.dot(Rr));
      const band = Math.floor((psi + Math.PI) / (Math.PI * 2) * S.bands) % 2 === 0, growth = Math.floor(t * S.growth) % 3 === 0;
      return S.color(vnoise(p.x / (VS * 3), p.y / (VS * 3), p.z / (VS * 3)), band, growth);
    });
    // 409(4) 실제 칸의 가장 낮은 곳을 바닥에 — 범위를 가시 끝 · 관 둘레 + 칸 하나로 넉넉히 잡아 소라가 바닥에서 5mm 떠 있었다
    let seat = 0;
    { shellG.updateMatrixWorld(true); const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(); let lo = Infinity;
      shellG.traverse((o) => { if (!o.isInstancedMesh) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); v3.setFromMatrixPosition(m4); root.worldToLocal(v3); lo = Math.min(lo, v3.y); } });
      if (isFinite(lo)) seat = Math.max(0, lo - VS / 2); }
    const apE = apW.clone(); apE.y -= seat;   // 409(5) 껍데기를 바닥에 내려놓았을 때의 입구 가운데(잘린 밑면 기준)
    // 409(5) 무른 몸 다시(사용자 사진 셋 — 「뿔소라를 잘 모르는 것 같아서」):
    //  옛 몸은 껍데기보다 긴 민달팽이 같은 발 · 긴 더듬이 · 가시 같은 옆 촉수가 껍데기 밖으로 뻗고 껍데기는 그 위에 떠 있었다.
    //  실제 소라: 기거나 바위에 붙을 때 보이는 것은 입구 밑의 짧고 넓은 발(바닥 = 주황 흡착면 · 옆 = 크림색에 갈색 줄)과 앞의 주둥이(입 — 주황 갈색 주름) ·
    //  짧은 더듬이 둘뿐이다(내장 · 생식소는 껍데기 안). 발은 입구에서 바로 나와 바닥에 퍼지고, 껍데기는 그 발 위에 얹힌다.
    //  뚜껑(두껍고 흰 석회질 · 소용돌이 · 가운데 갈색)은 발 뒤 등에 붙어 다니다, 만지거나 떼어 내거나 쏟으면 몸을 당겨 입구를 막는다.
    const ra = S.r0, fh = Math.max(ra * 0.34, VS * 2.2), fl = ra * 1.25, fw = ra * 0.86, zf = ra * 0.22;
    const apR = apE.clone().add(new THREE.Vector3(0, fh, 0));   // 몸이 나왔을 때(껍데기를 fh만큼 들어 올린) 입구 가운데
    const footG = pivot(soft, [0, 0, 0]);
    sculpt(footG, [-fw - 1, 0, zf - fl - 1, fw + 1, apR.y + ra, zf + fl + 1], (x, y, z) => {
      if (y < VS * 0.5) return false;
      // 입구 면 위로는 껍데기 안 — 조금만 들어가고 자른다(껍데기 벽을 뚫고 나오지 않게)
      if ((x - apR.x) * nDown.x + (y - apR.y) * nDown.y + (z - apR.z) * nDown.z < -VS * 1.2) return false;
      const k = clamp((y - VS * 0.5) / Math.max(VS, apR.y - VS * 0.5), 0, 1), shrink = 1 - 0.32 * k;   // 바닥에서 넓게 퍼지고 입구 쪽으로 좁아진다
      const edge = y < fh * 0.45 ? Math.sqrt(clamp(0.35 + y / (fh * 0.45) * 0.65, 0, 1)) : 1;   // 바닥 가장자리는 둥글게
      return (x / (fw * shrink * edge)) ** 2 + ((z - zf) / (fl * shrink * edge)) ** 2 <= 1;
    }, (x, y, z, ox, oy) => {
      if (oy < 0 || y < VS * 1.1) return S.col.sole;   // 흡착면
      const streak = vnoise(x / (VS * 1.5), y / (VS * 5), z / (VS * 1.5)) > 0.66;   // 세로로 긴 갈색 줄
      return streak ? S.col.footSpot : shade(S.col.foot, 0.92 + vnoise(x / VS, y / VS, z / VS) * 0.16);
    });
    // 옆 촉수(상족 촉수) — 껍데기 테 밑에서 짧게 삐죽
    const epi = [];
    for (const sd of [-1, 1]) for (let q2 = 0; q2 < 3; q2++) {
      const zz = zf + fl * (0.25 - q2 * 0.38), xx = sd * fw * 0.8 * Math.sqrt(Math.max(0.15, 1 - ((zz - zf) / fl) ** 2));
      const ep = pivot(footG, [xx, fh * 0.85, zz], [0, sd > 0 ? -0.15 : -(Math.PI - 0.15), 0.25]);
      limb(ep, [0, 0, 0], [0, 0, 0], [[ra * 0.2, ra * 0.05, ra * 0.05, ra * 0.025, ra * 0.025, null, () => S.col.tent]]);
      epi.push(ep);
    }
    // 더듬이 둘만 — 발 앞 끝 위에서 짧게(사용자 「눈으로 추정되는 검정색 점 두 개 없애고 · 주둥이처럼 길게 튀어나온 것도 제거 · 수염만 두 개 작게」)
    const headG = pivot(footG, [0, fh * 0.8, zf + fl * 0.8]);
    const tents = [];
    for (const sd of [-1, 1]) {
      const tp = pivot(headG, [sd * fw * 0.22, 0, 0], [0, -Math.PI / 2 + sd * 0.5, 0.25]);
      limb(tp, [0, 0, 0], [0, 0, 0], [[ra * 0.4, ra * 0.06, ra * 0.06, ra * 0.025, ra * 0.025, null, () => S.col.tent]]);
      tents.push(tp);
    }
    // 뚜껑 — 입구보다 조금 작은 원판 · 소라는 두껍게 볼록한 석회질(흰 바탕 · 소용돌이 홈 · 가운데 갈색) · 보말은 얇은 각질(갈색)
    const opR = ra * 0.86, opT = Math.max(VS * 0.6, ra * S.opThick), opG = pivot(root);
    sculpt(opG, [-opR - 0.5, -0.5, -opR - 0.5, opR + 0.5, opT + 0.5, opR + 0.5], (x, y, z) => { const r = Math.hypot(x, z); return r <= opR && y >= 0 && y <= Math.max(VS * 0.6, opT * Math.sqrt(Math.max(0, 1 - (r / opR) ** 2))); },
      (x, y, z, ox, oy) => {
        if (oy < 0) return S.col.opIn;   // 발에 붙는 안쪽 면
        const r = Math.hypot(x, z), f = (Math.log(r + 0.2) * S.opSpiral + Math.atan2(z, x) / (Math.PI * 2) + 10) % 1;
        if (r < opR * 0.2 && Math.hypot(x - opR * 0.08, z) < opR * 0.2) return S.col.opCore;
        return f < 0.2 ? S.col.opGroove : shade(S.col.op, 0.94 + vnoise(x / VS, 1, z / VS) * 0.12);
      });
    // 뚜껑 자리 둘 — 몸이 나왔을 때(발 뒤 등 · 뒤 위를 본다) · 움츠렸을 때(입구를 막고 바깥을 본다)
    // 409(7) 나온 뚜껑은 껍데기 · 바닥을 둘 다 피하는 자리를 찾아 놓는다 — 54° 세워 못 박아 둔 옛 자리는 아래 모서리가 바닥 밑 1.2cm로 꽂혔다
    const opNeed = (ny) => opR * Math.sqrt(Math.max(0, 1 - ny * ny)) + Math.max(0, -ny) * opT + VS * 0.5;   // 기울어진 원판이 바닥에 닿지 않는 가운데 높이
    let opBest = null;
    for (let tilt = 0.25; tilt <= 1.2; tilt += 0.08) for (let back = 0.55; back <= 1.75; back += 0.1) {
      const y = opNeed(Math.cos(tilt)), z = zf - fl * back; let hit = 0;
      for (let i = 0; i < 24; i++) for (const rr of [0.55, 1]) for (const h of [0, opT]) {
        const a = i / 24 * Math.PI * 2, u = Math.cos(a) * opR * rr, v = Math.sin(a) * opR * rr;
        if (inShell(u, y + v * Math.sin(tilt) + h * Math.cos(tilt) - fh + seat, z + v * Math.cos(tilt) - h * Math.sin(tilt))) hit++;
      }
      const cost = hit + (back - 0.55) * 14 + tilt * 3;   // 발에서 멀어지거나 곧게 설수록 손해
      if (!opBest || cost < opBest.cost) opBest = { cost, tilt, y, z, hit };
    }
    const opBack = { p: new THREE.Vector3(0, opBest.y, opBest.z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-opBest.tilt, 0, 0)) };
    const opShut = { p: apE.clone().addScaledVector(nDown, -opT * 0.35), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nDown) };
    let out = 0; const opN = new THREE.Vector3();
    const inDir = nDown.clone().negate();   // 움츠릴 때 무른 몸이 들어가는 쪽(입구 안)
    return { root, body: shellG, rad: ext * 1.1, walkV: S.R0 * 0.35, swimV: S.R0 * 0.35, canSwim: false, clings: true,
      /** 지금 몸이 나온 정도(0 = 뚜껑으로 막음 · 1 = 발 · 머리 다 나옴) */
      outness: () => out,
      anim(t, M) {
        // 나오기는 천천히(조심스레 · 약 2 ~ 3초) · 들어가기는 빠르게(건드리면 바로) — 들거나 놀라거나 막혀 있으면(M.shut) 닫는다
        const want = M.held || M.shut || M.startle > 0.3 ? 0 : 1;
        out += (want - out) * (want > out ? 0.05 : 0.4);
        const o = clamp(out, 0, 1), crawl = M.walk * o;
        soft.visible = o > 0.04;
        // 무른 몸은 입구 안쪽으로 당겨 들어가며 작아진다
        soft.scale.setScalar(Math.max(0.001, 0.25 + o * 0.75));
        soft.position.copy(apE).addScaledVector(inDir, ra * 0.5).multiplyScalar(1 - o);
        // 껍데기 — 발이 나온 만큼 위로 얹히고 · 기는 동안 앞뒤 좌우로 살짝 흔들린다(닫히면 가시 · 입구 테가 바닥에)
        shellG.position.y = fh * o - seat; shellG.position.z = 0;
        shellG.rotation.z = Math.sin(t * 1.6) * 0.04 * crawl; shellG.rotation.x = Math.sin(t * 2.6) * 0.02 * crawl;
        // 발 — 기는 동안 앞뒤로 물결(근육 파동)
        footG.scale.z = 1 + Math.sin(t * 3) * 0.04 * crawl;
        headG.rotation.y = Math.sin(t * 0.9) * 0.18 * (0.3 + crawl * 0.7);
        tents.forEach((tp, i) => { tp.rotation.z = 0.25 + Math.sin(t * 2.1 + i * 2) * 0.15; tp.rotation.y = (i ? 1 : -1) * 0.5 - Math.PI / 2 + Math.sin(t * 1.3 + i) * 0.15; });
        epi.forEach((ep, i) => { ep.rotation.z = 0.25 + Math.sin(t * 3 + i) * 0.15; });
        // 뚜껑 — 나오면 발 뒤 등, 움츠리면 입구로(껍데기와 함께 움직인다)
        const shutK = 1 - o;
        const p = opBack.p.clone().lerp(opShut.p.clone().add(shellG.position).add(new THREE.Vector3(0, seat, 0)), shutK);
        opG.quaternion.copy(opBack.q).slerp(opShut.q, shutK);
        // 여닫는 길에도 모서리가 바닥 밑으로 돌지 않는다
        if (o > 0.04) p.y = Math.max(p.y, opNeed(opN.set(0, 1, 0).applyQuaternion(opG.quaternion).y));
        opG.position.copy(p);
      } };
  }
  const TURBO = { R0: 2.5, r0: 2.8, HS: 7.6, shrink: 0.45, spines: 1, opSpiral: 2.2, opThick: 0.42, bands: 14, growth: 9,
    color: (n, band, growth) => shade(n > 0.72 ? 0x5a7040 : n < 0.3 ? 0x34301c : 0x4e4828, (band ? 1.08 : 0.92) * (growth ? 0.9 : 1)),
    // 409(5) 발 옆 = 크림색에 갈색 줄 · 바닥(흡착면) = 주황 · 입 = 주황 갈색 주름 · 뚜껑 = 흰 석회질(연녹색 홈 · 가운데 갈색)
    col: { spine: 0x6e6640, op: 0xe2e0d2, opGroove: 0xa8b690, opCore: 0x8a6232, opIn: 0x8a6a3a, lip: 0xe0e6d0, foot: 0xb8a888, footSpot: 0x5a3c26, sole: 0xc8743a, tent: 0xa89878 } };
  const BOMAL = { R0: 1.0, r0: 0.95, HS: 2.6, shrink: 0.6, spines: 0, opSpiral: 4.5, opThick: 0.12, bands: 10, growth: 12,
    color: (n, band, growth) => shade(n > 0.75 ? 0x5a5a4c : n < 0.3 ? 0x1e2020 : 0x2c2e2a, (band ? 1.15 : 0.9) * (growth ? 0.92 : 1)),
    // 보말 뚜껑은 얇은 각질(갈색 · 여러 겹 소용돌이) · 발은 검은 회색 얼룩
    col: { spine: 0x3a3a34, op: 0x6a4a2a, opGroove: 0x4a321a, opCore: 0x7a5a36, opIn: 0x5a3a20, lip: 0xc8ccc8, foot: 0x4a4a42, footSpot: 0x262622, sole: 0x9a9480, tent: 0x6a6a5e } };

  /* ════ 장어 (붕장어 · 갯장어 · 먹장어) — 길 따라가기 · 물결은 간 거리로 ════ */
  /**
   * 409(6) 먹장어 매듭 — 굵기 1.12인 줄의 옭매듭(세잎 매듭)을 실제로 조여 얻은 가운데 줄(0.25 간격 · 앞뒤는 x축 위로 곧게 이어진다).
   * 몸이 이 길을 꼬리부터 지나가면, 몸에서 보면 매듭이 꼬리에서 지어져 머리 쪽으로 밀려간다(실제 먹장어가 꽉 잡힌 머리를 빼는 순서).
   */
  const KNOT = [[0,-0.01,0.01],[0.25,-0.02,0.02],[0.5,-0.04,0.03],[0.74,-0.12,0.05],[0.96,-0.24,0.08],[1.13,-0.42,0.12],[1.27,-0.63,0.1],[1.42,-0.81,0.01],[1.59,-0.94,-0.12],[1.77,-1.02,-0.28],[1.95,-1.04,-0.44],[2.14,-1.01,-0.61],[2.31,-0.92,-0.77],[2.47,-0.78,-0.9],[2.61,-0.6,-1.01],[2.72,-0.39,-1.07],[2.8,-0.15,-1.11],[2.84,0.09,-1.1],[2.86,0.34,-1.03],[2.84,0.56,-0.92],[2.8,0.76,-0.77],[2.72,0.91,-0.59],[2.62,1.03,-0.4],[2.49,1.1,-0.19],[2.35,1.11,0.01],[2.19,1.06,0.21],[2.04,0.97,0.38],[1.88,0.83,0.51],[1.73,0.68,0.65],[1.57,0.54,0.78],[1.42,0.39,0.91],[1.27,0.24,1.04],[1.11,0.08,1.14],[0.94,-0.1,1.19],[0.77,-0.29,1.18],[0.61,-0.47,1.12],[0.48,-0.65,1],[0.37,-0.82,0.85],[0.3,-0.96,0.65],[0.26,-1.07,0.43],[0.26,-1.13,0.19],[0.29,-1.14,-0.06],[0.35,-1.11,-0.3],[0.44,-1.04,-0.53],[0.57,-0.94,-0.71],[0.72,-0.8,-0.86],[0.89,-0.65,-0.96],[1.08,-0.49,-1.01],[1.27,-0.32,-1],[1.45,-0.16,-0.93],[1.62,-0.03,-0.81],[1.79,0.07,-0.64],[1.93,0.11,-0.44],[2.09,0.05,-0.26],[2.29,-0.01,-0.11],[2.52,-0.03,-0.02],[2.77,-0.05,0.02],[3.02,-0.04,0.01]];
  const KNOT_LEN = (KNOT.length - 1) * 0.25;
  const knotAt = (u, out) => {
    const e = KNOT[KNOT.length - 1];
    if (u <= 0) return out.set(u, 0, 0);
    if (u >= KNOT_LEN) return out.set(e[0] + u - KNOT_LEN, e[1], e[2]);
    const i = Math.floor(u / 0.25), f = u / 0.25 - i, a = KNOT[i], b = KNOT[i + 1] ?? e;
    return out.set(lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f));
  };
  function eelFrom(E) {
    const root = new THREE.Group(), N = 18, segL = E.len / N;
    const head = pivot(root, [0, E.maxR * 1.05, E.len * 0.35], [0, Math.PI / 2, 0]);
    const joints = []; let j = head;
    for (let i = 0; i < N; i++) { const n = pivot(j, [segL, 0, 0]); n.userData.by = E.rest(i / N); joints.push(n); j = n; }
    const frames = [head, ...joints.slice(0, -1)], rad = (x) => Math.max(VS * 0.55, E.maxR * E.prof(clamp(x / E.len, 0, 1))), hy = E.maxR + E.finH + VS;
    const meshes = sculptTube(frames, segL, -VS * 0.3, E.len + VS * 0.6, hy, E.maxR + VS, (x, y, z) => {
      const r = rad(x), s = clamp(x / E.len, 0, 1);
      return (y / r) ** 2 + (z / (r * E.flat)) ** 2 <= 1 || (Math.abs(z) <= VS * 0.55 && ((s > E.dorsal && y > 0 && y <= r + E.finH * E.finProf(s)) || (s > E.anal && y < 0 && y >= -r - E.finH * E.finProf(s))));
    }, (x, y, z) => { const r = rad(x); return E.color(clamp(x / E.len, 0, 1), y / r, z / r, x); }, (x) => { const r = rad(x), s = clamp(x / E.len, 0, 1); return [r, r * E.flat, s > E.anal ? r + E.finH * clamp(E.finProf(s), 0, 1) : r]; });
    if (E.head) E.head(head, E.maxR * E.prof(0), E, joints, segL);
    joints.forEach((n) => { n.rotation.y = n.userData.by; });
    const tube = createSmoothTube(THREE, { root, frames, end: joints[N - 1], segL, vs: VS, meshes });
    attachSmoothTubes(root, [tube]);
    const slime = [];
    if (E.slime) for (let q = 0; q < 8; q++) { const g = pivot(joints[2 + q * 2], [0, E.maxR * (0.35 + h3(q, 1, 1) * 0.55), E.maxR * (h3(q, 2, 2) - 0.5) * 1.6]); /* 409(5) 점액은 등 · 옆에만 — 배 쪽 덩이가 바구니 바닥 밑 0.7cm로 꺼졌다 */ sculpt(g, [-1, -1, -1, 1, 1, 1].map((v) => v * E.maxR * 0.7), (x, y, z) => x * x + y * y + z * z <= (E.maxR * 0.55) ** 2, () => 0xe8eef0); g.scale.setScalar(0.001); slime.push(g); }
    // 길 따라가기 — (간 거리, 머리 방향) 기록 · 마디 i는 dist − i·segL 자리의 방향을 따른다
    const hist = []; let lastD = -1;
    const headingAt = (d) => { if (!hist.length) return 0; for (let q = hist.length - 1; q >= 0; q--) if (hist[q][0] <= d) return hist[q][1]; return hist[0][1]; };
    const record = (M) => { const dist = M.dist ?? 0; if (dist - lastD > segL * 0.25 || lastD < 0) { hist.push([dist, M.heading ?? 0]); lastD = dist; if (hist.length > 400) hist.shift(); } };
    // 머리를 들면 몸 앞 세 마디가 비스듬히 내려가 꼬리 쪽이 바닥 아래로 꺼졌다(놀람 붕장어 블록 60 % · 갯장어 74 % — 409(4)) — 머리 자리를 그 내려간 만큼 올린다
    const headY0 = head.position.y, dropOf = (lift) => segL * (Math.sin(lift) + Math.sin(lift * 2 / 3) + Math.sin(lift / 3));
    // 409(6) 매듭 자세 — p(0 ~ 1)만큼 몸이 매듭 길을 지난다. 마디 길이가 그대로이게 길 위에서 곧은 거리 segL씩 짚는다
    const headP0 = head.position.clone(), headQ0 = head.quaternion.clone(), kPts = Array.from({ length: N + 1 }, () => new THREE.Vector3()), kq = new THREE.Quaternion(), kd = new THREE.Vector3(), kc = new THREE.Vector3(), AX = new THREE.Vector3(1, 0, 0);
    const kU = E.maxR * 2 * 0.82 / 1.12;   // 매듭 길 1 = 몇 cm(살이 눌리는 몫 18%)
    const radii = Array.from({ length: N + 1 }, (_, i) => { const u = Math.min(1, i / N); return Math.max(VS * 0.6, E.maxR * E.prof(u)) + (u > Math.min(E.dorsal, E.anal) ? E.finH * clamp(E.finProf(u), 0, 1) : 0) + VS * 0.5; /* 등 · 배지느러미까지 */ });
    /**
     * 410(2) 손에 잡혀 매달린 몸 — 목(점 1 · 2)을 붙들고 나머지는 공 사슬 물리로 늘어뜨린다.
     * 옛 손 자세는 마디 각을 식으로 더해(먹장어 = 모두 한쪽) 몸이 두 바퀴 고리가 되고, 그 위에 초당 10 rad 물결이 얹혀 꼬리가 고리를 끝없이 돌았다(10초에 13바퀴 · 제 몸 관통).
     * 틀 = 뿌리 좌표(cm) · 중력은 뿌리의 아래쪽 — 돌려 보기는 손목이 아니라 보는 눈이 도는 것이다.
     */
    const hangX = new THREE.Vector3(0, -1, 0), hangY = new THREE.Vector3(0.45, 0, 0.893), hangZ = new THREE.Vector3().crossVectors(hangX, hangY);   // 머리 위 · 꼬리 아래 · 등은 보는 이 쪽으로 비스듬히
    const hangQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hangX, hangY, hangZ)), layQ = headQ0.clone().multiply(hangQ.clone().invert());
    const hang = { on: false, chain: null, last: 0, vig: 0, knot: null, wave: osc(), curl: osc() }, hQ = frames.map(() => new THREE.Quaternion()), hA = new THREE.Vector3(), hB = new THREE.Vector3(), hT = new THREE.Vector3();
    const grip = [1, 2].map((i) => ({ i, x: 0, y: E.len / 2 - i * segL, z: 0 }));
    /** 앞 마디 틀에서 가장 적게 돌려 d를 본다(제 축으로 비틀리지 않는다) */
    const aim = (from, d, out) => out.setFromUnitVectors(AX.set(1, 0, 0).applyQuaternion(from), d).multiply(from);
    function hangStart(t) {
      hang.chain ??= createEelChain({ n: N + 1, seg: segL, radii });
      // 누웠던 모양 그대로 세워서 시작한다
      root.updateMatrixWorld(true);
      const pts = [...frames.map((f) => f.getWorldPosition(new THREE.Vector3())), joints[N - 1].getWorldPosition(new THREE.Vector3())].map((v) => root.worldToLocal(v)), p0 = pts[0].clone(), up = layQ.clone().invert();
      hang.chain.place(pts.map((v) => v.sub(p0).applyQuaternion(up).add(hA.set(0, E.len / 2, 0))));
      hang.on = true; hang.last = t; hang.vig = 0; hang.knot = null;
    }
    function hangPose(t, M) {
      if (!hang.on) hangStart(t);
      const ch = hang.chain, dt = clamp(t - hang.last, 0, 0.1); hang.last = t;
      hang.vig += ((M.limp ? 0 : 0.35 + 0.65 * Math.min(1, M.startle)) - hang.vig) * (1 - Math.exp(-dt * 4));
      const v = hang.vig, ph = hang.wave(t, 1.4 + v * 2.6), cu = Math.sin(hang.curl(t, 0.5 + v * 0.8)) ** 3;
      // 근육은 몸을 옆으로 굽힌다 — 머리에서 꼬리로 내려가는 물결 + 이따금 꼬리를 한쪽으로 말아 올렸다 푼다(미는 쪽은 그 자리 몸과 직각)
      ch.step(dt, { g: [0, -980, 0], damp: 0.94, light: 3, pins: grip, sdfOf: () => null, push: (i, out) => {
        if (i < 3) return;
        ch.point(i - 1, hA); ch.point(Math.min(N, i + 1), hB); hT.subVectors(hB, hA).normalize().cross(hangY);
        const u = (i - 2) / (N - 2), a = 980 * v * (Math.sin(ph - u * 6) * (0.4 + u * 0.5) + (u > 0.45 ? cu * 1.2 * (u - 0.2) : 0));
        out[0] = hT.x * a; out[1] = hT.y * a; out[2] = hT.z * a;
      } });
      // 붙든 마디(1)의 등은 늘 그대로 — 거기서 머리 · 꼬리 쪽으로 이어 간다
      const dir = (i) => { ch.point(i, hA); ch.point(i + 1, hB); return hT.subVectors(hB, hA).normalize(); };
      aim(hangQ, dir(1), hQ[1]); aim(hQ[1], dir(0), hQ[0]);
      for (let i = 2; i < N; i++) aim(hQ[i - 1], dir(i), hQ[i]);
      frames.forEach((f, i) => { if (i) f.quaternion.copy(hQ[i - 1]).invert().multiply(hQ[i]); else f.quaternion.copy(hQ[0]); });
      ch.point(0, head.position); head.userData.aimed = true;
      slime.forEach((g, q) => g.scale.setScalar(Math.max(0.001, M.startle * (0.6 + 0.4 * h3(q, 5, 5)))));
    }
    /** 매듭 — 매달린 자세(from)에서 w만큼 섞어 든다. 머리 틀은 앞 박자에서 이어 간다(고정 틀에서 재면 머리가 거꾸로 도는 자리에서 등이 뒤집혔다) */
    function knotPose(p, w) {
      const from = (hang.knot ??= { q: frames.map((f) => f.quaternion.clone()), at: head.position.clone(), head: hQ[0].clone() });
      let u = lerp(-E.len / kU, KNOT_LEN, p);
      knotAt(u, kPts[0]);
      for (let i = 1; i <= N; i++) { const L = segL / kU; let q = u + L * 0.9; for (let it = 0; it < 80 && knotAt(q, kPts[i]).distanceTo(kPts[i - 1]) < L; it++) q += L * 0.05; u = q; }
      kc.set(0, 0, 0); for (const v of kPts) kc.add(v); kc.multiplyScalar(1 / (N + 1));
      for (const v of kPts) v.sub(kc).multiplyScalar(kU).applyQuaternion(hangQ);   // 길의 +x = 꼬리 쪽(아래)
      frames.forEach((f, i) => {
        kd.subVectors(kPts[i + 1], kPts[i]).normalize();
        aim(i ? hQ[i - 1] : from.head, kd, hQ[i]);
        if (i) kq.copy(hQ[i - 1]).invert().multiply(hQ[i]); else from.head.copy(kq.copy(hQ[0]));
        f.quaternion.copy(from.q[i]).slerp(kq, w);
      });
      head.position.lerpVectors(from.at, kPts[0], w);
      slime.forEach((g, q) => g.scale.setScalar(Math.max(0.001, w * (0.7 + 0.4 * h3(q, 5, 5)))));
    }
    const waveOsc = osc();
    return { root, body: head, solidFloor: (y) => { tube.state.floorY = y; }, knots: !!E.slime, backs: !!E.backs, rad: E.len * 0.45, walkV: E.len * 0.25, swimV: E.len * 0.6, canSwim: true, slippery: true,
      /** 409(4) 길 기록은 부를 때마다(12fps 끊음과 상관없이) — 끊으면 같은 시각으로 길을 미리 밟는 동안 기록이 한 점뿐이라 몸이 곧게 뻗어 통발 벽을 뚫었다 */
      record,
      /** 길 따라 눕기용 — 머리가 뿌리 앞 몇 cm에 있나 · 몸길이(cm) · 몸 굵기(cm) */
      track: { headZ: E.len * 0.35, len: E.len, r: E.maxR },
      /** 409(4) 공 사슬 — 점 N+1개(머리 끝 · 마디 끝) · 마디 길이 · 점 반지름(cm) · 겨눌 틀(머리 · 마디 0 ~ N−2) */
      chainSpec: { n: N + 1, segL, radii, frames },
      /** 410(2) 손에서 내려놓을 때 — 매달린 모양을 그대로 눕히는 회전 */
      layQ,
      anim(t, M) {
        const mv = Math.max(M.walk, M.swim), thrash = M.startle;
        const lift = (E.lift || 0) * (0.5 + 0.5 * Math.sin(t * 0.8)) * (1 - mv) + thrash * (E.lift || 0) * 2.5;
        const dist = M.dist ?? 0, hd = M.heading ?? 0;
        record(M);
        if (M.held) {
          if (M.knot > 0 && E.slime) { const w = clamp(M.knot / 0.14, 0, 1); knotPose(clamp((M.knot - 0.14) / 0.86, 0, 1), w * w * (3 - 2 * w)); } else hangPose(t, M);
          return;
        }
        hang.on = false;
        // 409(7) 기는 동안 물결은 간 거리로만 — 시계 몫이 섞이면 땅에 박혀 있어야 할 물마루가 뒤로 미끄러진다(몸을 옆으로 밀어 나아가는 힘이 없다)
        const ph = waveOsc(t, 2 * (1 - Math.min(1, mv)) + thrash * 8) + (dist / (E.len * 0.7)) * Math.PI * 2, amp = 0.05 + mv * 0.16 + thrash * 0.22;
        let prev = hd;
        // 409(4) 공 사슬이 마디를 겨눈다(통발 · 바구니) — 여기서는 점액만
        if (!M.chain && head.userData.aimed) { head.rotation.set(0, Math.PI / 2, 0); head.position.copy(headP0); joints.forEach((jt) => { jt.rotation.x = 0; }); head.userData.aimed = false; }   // 사슬이 겨눈 자세에서 손 · 판 자세로 돌아올 때
        if (M.chain) { head.userData.aimed = true; head.position.y = headY0; slime.forEach((g, q) => g.scale.setScalar(Math.max(0.001, M.startle * (0.6 + 0.4 * h3(q, 5, 5))))); return; }
        if (M.track) {
          // 길 따라 눕기(통발 안) — 몸은 머리가 지나온 길을 그대로 밟는다. 쉬는 굽음 · 물결 · 굽힘 상한 없이(벽을 따라 꺾이는 길도 그대로)
          // 물결은 「길에서 벗어난 방향」으로 걸고 마디는 그 차이만 꺾는다 — 마디 각에 바로 더하면 각이 쌓여 꼬리가 길 밖으로 4cm씩 쓸리며 그물을 뚫었다
          const sway = (0.015 * (1 + thrash * 3) + mv * 0.05) * N / 9, off = (i) => Math.sin(ph - (i / N) * 9) * sway * Math.min(1, i / 3);
          joints.forEach((jt, i) => { const hi = headingAt(dist - (i + 1) * segL); const d = wrapPi(hi - prev); prev = hi;
            jt.rotation.y = d + off(i + 1) - off(i); jt.rotation.z = 0; });
          head.rotation.set(0, Math.PI / 2, 0); head.position.copy(headP0);
          slime.forEach((g) => g.scale.setScalar(0.001));   // 가만히 누운 몸 — 점액 방울 없음
          return;
        }
        // 409(7) 땅에서 기기 — 머리가 좌우로 물결치는 길을 내고 뒤 몸은 그 길을 그대로 밟는다(마디마다 「내 자리의 길 방향 − 앞 마디의 길 방향」).
        // 헤엄 물결(뒤로 갈수록 커짐)을 땅에 그대로 쓰면 꼬리 쪽이 기는 빠르기의 절반으로 옆으로 쓸렸다
        const land = M.walk * (1 - M.swim) * (1 - Math.min(1, thrash)) * (1 - (M.water ?? 0)), dP = dist / 0.9385, way = (d) => 0.5 * Math.sin(d / (E.len * 0.5) * Math.PI * 2) * land;
        head.rotation.y = Math.PI / 2 + way(dP); head.position.x = headP0.x - 0.4846 * land * E.len * 0.5 / (Math.PI * 2) * Math.cos(dP / (E.len * 0.5) * Math.PI * 2);
        joints.forEach((jt, i) => { const u = i / N, hi = headingAt(dist - (i + 1) * segL), follow = mv > 0.2 ? clamp(wrapPi(hi - prev), -0.5, 0.5) * mv : 0; prev = hi;
          jt.rotation.y = jt.userData.by * (1 - Math.max(mv * 0.8, land)) * (1 + thrash * E.coilOnStartle) + Math.sin(ph - u * 9) * amp * (0.3 + u) * (1 - land) + way(dP - (i + 1) * segL) - way(dP - i * segL) + follow;
          jt.rotation.z = i < 3 ? lift / 3 : 0; });
        head.rotation.z = -lift; head.position.y = headY0 + dropOf(lift); slime.forEach((g, q) => g.scale.setScalar(Math.max(0.001, M.startle * (0.6 + 0.4 * h3(q, 5, 5)))));
      } };
  }
  /** 입 줄(주둥이에서 눈 뒤까지) · 아가미 구멍(가슴지느러미 바로 앞) */
  const eelFace = (s, yy) => (s < 0.085 && yy < -0.12 && yy > -0.38 ? 0x3a2c24 : s > 0.128 && s < 0.143 && yy < 0.25 && yy > -0.6 ? 0x3a3428 : null);
  const CONGER = { backs: true, lift: 0.12, len: 60, maxR: 2.0, flat: 0.85, finH: 0.8, dorsal: 0.2, anal: 0.42, prof: (s) => (s < 0.06 ? 0.55 + s * 7 : 1 - Math.max(0, s - 0.35) * 1.25), finProf: (s) => Math.min(1, (s - 0.2) * 3), rest: (u) => Math.sin(u * 7) * 0.16, coilOnStartle: 0.6,
    color: (s, yy, zz, x) => eelFace(s, yy) ?? (yy < -0.35 ? 0xe2ddc8 : Math.abs(yy) < 0.2 && Math.abs(Math.abs(zz) - 0.85) < 0.3 && Math.floor(x / 1.6) % 2 === 0 ? 0xf0ece0 : yy > 1.05 ? 0x3a3428 : 0x7a6a48) };
  const PIKE = { ...CONGER, len: 70, maxR: 1.9, color: (s, yy) => eelFace(s, yy) ?? (yy < -0.35 ? 0xe8e4d4 : yy > 1.0 ? 0x5a5a4a : 0x9a9a7a) };
  const HAG = { len: 45, maxR: 1.9, flat: 1, finH: 0.6, dorsal: 0.75, anal: 0.8, slime: true, prof: (s) => (s < 0.05 ? 0.75 + s * 5 : 1 - Math.max(0, s - 0.7) * 1.6), finProf: (s) => Math.min(1, (s - 0.75) * 5), rest: (u) => 0.32 + Math.sin(u * 5) * 0.08, coilOnStartle: 1.2,
    color: (s, yy, zz, x) => (yy < -0.5 ? 0xb89aa8 : Math.abs(yy + 0.1) < 0.18 && Math.abs(Math.abs(zz) - 0.95) < 0.25 && Math.floor(x / 1.2) % 3 === 0 ? 0xe8dcdc : 0x8a6a80) };
  const eelHead = (dark, barbels) => (j, r, E, joints, segL) => {
    if (barbels) { for (let b = 0; b < 6; b++) { const a = (b / 6) * Math.PI * 2; limb(j, [r * 0.1, Math.sin(a) * r * 0.5, Math.cos(a) * r * 0.5], [0, Math.PI + Math.cos(a) * 0.4, Math.sin(a) * 0.4], [[r * 0.6, 0.14, 0.14, 0.08, 0.08, null, () => 0xc8a8b8]]); } return; }
    // 409(11) 어느 쪽이 머리인지 한눈에 — 큰 눈(흰 테 + 검은 눈동자) · 뒤로 누운 가슴지느러미 한 쌍(입 · 아가미 줄은 몸 색에)
    const eR = Math.max(0.42, E.maxR * 0.3), ex = r * 1.5, rx = E.maxR * E.prof(ex / E.len);
    for (const sd of [-1, 1]) {
      const e = pivot(j, [ex, rx * 0.42, sd * rx * E.flat * 0.55]);
      sculpt(e, [-eR - 0.3, -eR - 0.3, -eR - 0.3, eR + 0.3, eR + 0.3, eR + 0.3], (x, y, z) => x * x + y * y + z * z <= eR * eR, (x, y, z) => (x * x + y * y <= (eR * 0.62) ** 2 && z * sd > 0 ? dark : 0xe8dca8));
      const fx = E.len * 0.15, fi = Math.floor(fx / segL), rf = E.maxR * E.prof(0.15), L = E.maxR * 1.25;
      const f = pivot(joints[fi - 1] ?? j, [fx - fi * segL, -rf * 0.05, sd * rf * E.flat * 0.9], [0, -sd * 0.42, 0]);
      sculpt(f, [0, -L * 0.45, -VS * 0.5, L, L * 0.45, VS * 0.5], (x, y, z) => Math.abs(z) < VS * 0.5 && Math.abs(y) <= L * 0.42 * Math.sin(Math.PI * clamp(0.12 + x / L * 0.8, 0, 1)), (x, y) => (Math.floor(y / VS) % 2 === 0 ? 0x4a4434 : 0x5e5642));
    }
  };

  /* ════ 물고기 — 409(2) 해부 함수 하나로 빚는다(회뜨기 3D와 같은 바탕 — 백로그 FZ) ════
   * 옛 방식(그림 테두리에서 거리만큼 부풀림)은 지느러미가 몸통처럼 두꺼운 덩어리가 되고 단면이 마름모였다.
   * 가슴지느러미 · 아가미 뚜껑 판은 몸 굵기와 상관없이 「최대 폭」 자리에 붙어 몸에서 떠 있었다(사용자 리포트 — 쥐노래미).
   * 새 방식: ① 열마다 몸 윗선 · 아랫선을 지느러미 혹 위로 다리 놓아(바탕선) 몸과 지느러미를 가른다 ② 꼬리 자루(가장 가는 열) 뒤는 꼬리지느러미
   * ③ 몸 단면 = 달걀꼴(가장 넓은 곳이 가운데보다 조금 위) · 몸높이 × 어종군 두께 비 ④ 지느러미 = 한 칸 얇은 막(그림 색 그대로 — 줄기가 보인다)
   * ⑤ 옆면은 그림 픽셀 1:1 · 등 · 배는 그 열의 등선 · 배선 색(그림을 늘여 입히지 않는다) ⑥ 눈(도드라짐) · 아가미 뚜껑 선 · 측선 ⑦ 가슴 · 배지느러미는 몸 겉면에 붙인다 */
  /** 그림에서 해부 자리를 읽는다(그림 px 단위 · 머리 왼쪽) — 회뜨기 3D도 이 표를 쓴다 */
  function fishAnatomy(P, flatEyes) {
    const W = P.w, H = P.h, A = (x, y) => x >= 0 && y >= 0 && x < W && y < H && P.d[(y * W + x) * 4 + 3] > 140;
    const top = new Float32Array(W).fill(-1), bot = new Float32Array(W).fill(-1);
    for (let x = 0; x < W; x++) { let best = 0, run = 0, rs = 0; for (let y = 0; y <= H; y++) { if (y < H && A(x, y)) { if (!run) rs = y; run++; } else { if (run > best) { best = run; top[x] = rs; bot[x] = rs + run - 1; } run = 0; } } }
    let x0 = 0, x1 = W - 1; while (x0 < W && top[x0] < 0) x0++; while (x1 > 0 && top[x1] < 0) x1--;
    const L = Math.max(1, x1 - x0 + 1);
    // 바탕선 — 지느러미 혹(윗선은 위로 · 아랫선은 아래로 튀어나온 곳)을 걷어 낸 몸 윤곽.
    // 이동 평균으로 다리를 놓으면 볼록한 등선까지 혹으로 깎여 몸이 납작해졌다 — 비대칭 최소제곱(휨 벌점 · 377 방식)은 등의 굽음을 그대로 둔다
    const n = L, lam = 60 * (L / 100) ** 4, pW = 0.02;
    const whittaker = (yv) => {
      const w = new Float64Array(n).fill(1), z = new Float64Array(n);
      const d0 = (i) => (i === 0 || i === n - 1 ? 1 : i === 1 || i === n - 2 ? 5 : 6), d1 = (i) => (i === 0 || i === n - 2 ? -2 : -4);
      const L0 = new Float64Array(n), L1 = new Float64Array(n), L2 = new Float64Array(n), u = new Float64Array(n);
      for (let it = 0; it < 12; it++) {
        // (W + λ DᵀD) z = W y — 띠 너비 2 촐레스키
        for (let i = 0; i < n; i++) {
          const a2 = i >= 2 ? lam : 0, a1 = i >= 1 ? lam * d1(i - 1) : 0, a0 = w[i] + lam * d0(i);
          const l2 = i >= 2 ? a2 / L0[i - 2] : 0;
          const l1 = i >= 1 ? (a1 - (i >= 2 ? l2 * L1[i - 1] : 0)) / L0[i - 1] : 0;
          L2[i] = l2; L1[i] = l1; L0[i] = Math.sqrt(Math.max(1e-9, a0 - l1 * l1 - l2 * l2));
        }
        for (let i = 0; i < n; i++) u[i] = (w[i] * yv[i] - (i >= 1 ? L1[i] * u[i - 1] : 0) - (i >= 2 ? L2[i] * u[i - 2] : 0)) / L0[i];
        for (let i = n - 1; i >= 0; i--) z[i] = (u[i] - (i + 1 < n ? L1[i + 1] * z[i + 1] : 0) - (i + 2 < n ? L2[i + 2] * z[i + 2] : 0)) / L0[i];
        for (let i = 0; i < n; i++) w[i] = yv[i] > z[i] ? pW : 1 - pW;
      }
      return z;
    };
    const base = (raw, sign) => { const yv = new Float64Array(n); for (let i = 0; i < n; i++) yv[i] = -sign * raw[x0 + i]; const z = whittaker(yv), o = new Float32Array(W); for (let i = 0; i < n; i++) o[x0 + i] = sign > 0 ? Math.max(raw[x0 + i], -z[i]) : Math.min(raw[x0 + i], z[i]); return o; };
    const bt = base(top, 1), bb = base(bot, -1);
    // 꼬리 자루 — 몸길이 58 ~ 92% 사이 가장 가는 열
    let ped = x0 + Math.round(L * 0.85), pedH = 1e9;
    for (let x = x0 + Math.round(L * 0.58); x <= x0 + Math.round(L * 0.92); x++) { const h = bb[x] - bt[x]; if (h < pedH) { pedH = h; ped = x; } }
    let cy = 0, n0 = 0; for (let x = x0; x <= ped; x++) { cy += (bt[x] + bb[x]) / 2; n0++; } cy /= Math.max(1, n0);
    // 눈 — 머리(앞 22%) 위쪽 절반에서 가장 어두운 3×3. 넙치류는 주둥이 끝 · 입이 더 어두워 잘못 짚는다 — 표(FLAT_EYES)를 쓰고 두 눈의 가운데를 기준으로 삼는다
    let ex = x0 + L * 0.08, ey = cy - 4, dk = 1e9;
    if (flatEyes) { ex = (flatEyes[0][0] + flatEyes[1][0]) / 2 * W; ey = (flatEyes[0][1] + flatEyes[1][1]) / 2 * H; }
    else for (let x = x0 + Math.round(L * 0.03); x <= x0 + Math.round(L * 0.22); x++) for (let y = Math.round(bt[x]) + 1; y < (bt[x] + bb[x]) / 2; y++) {
      let lum = 0, m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!A(x + dx, y + dy)) { lum += 999; continue; } const i = ((y + dy) * W + x + dx) * 4; lum += P.d[i] * 0.3 + P.d[i + 1] * 0.59 + P.d[i + 2] * 0.11; m++; }
      if (m === 9 && lum < dk) { dk = lum; ex = x; ey = y; }
    }
    const er = flatEyes ? L * 0.024 : Math.max(1.5, (bb[Math.round(ex)] - bt[Math.round(ex)]) * 0.13);
    const eyes = flatEyes ? flatEyes.map(([u, v]) => [u * W, v * H]) : [[ex, ey]];
    // 아가미 뚜껑 뒷선(그림 px) — 눈 뒤 몸길이 15% 언저리 · 위아래로 휜 초승달
    const gillX = (y) => { const xg = ex + L * 0.15, h = Math.max(1, (bb[Math.round(xg)] - bt[Math.round(xg)]) / 2), yc = (bb[Math.round(xg)] + bt[Math.round(xg)]) / 2; return xg - L * 0.035 * ((y - yc) / h) ** 2; };
    // 지느러미 색(등지느러미 혹 가운데 · 없으면 꼬리)
    let fr = 0, fg = 0, fb = 0, fn = 0;
    for (let x = x0; x <= x1; x++) for (let y = Math.max(0, Math.round(top[x])); y < bt[x] - 1; y++) if (A(x, y)) { const i = (y * W + x) * 4; fr += P.d[i]; fg += P.d[i + 1]; fb += P.d[i + 2]; fn++; }
    const finCol = fn > 10 ? (Math.round(fr / fn) << 16) | (Math.round(fg / fn) << 8) | Math.round(fb / fn) : 0x8a8070;
    return { W, H, A, x0, x1, L, top, bot, bt, bb, ped, cy, ex, ey, er, eyes, gillX, finCol,
      /** 척추 줄(그림 px 행) — 몸높이 윗쪽 42% */
      spineY: (x) => bt[x] + (bb[x] - bt[x]) * 0.42 };
  }
  /** 어종군 몸 두께(몸높이 대비 폭) · 측선 수 */
  const FISH_SHAPE = {
    compressed: { k: 0.36, lat: 1 }, round: { k: 0.55, lat: 1 }, rock: { k: 0.5, lat: 1 }, greenling: { k: 0.52, lat: 5 },
    puffer: { k: 0.85, lat: 0 }, file: { k: 0.3, lat: 0 }, goby: { k: 0.72, lat: 1 }, flat: { k: 0.22, lat: 1 }, eelike: { k: 0.8, lat: 1 },
  };
  const SHAPE_OF = {
    black_seabream: 'compressed', red_seabream: 'compressed', night_seabream: 'compressed', largescale_blackfish: 'compressed', longtail_blackfish: 'compressed',
    stone_beakperch: 'compressed', spotted_knifejaw: 'compressed', surfperch: 'compressed', korean_pomfret: 'compressed', silver_pomfret: 'compressed', blackthroat_seaperch: 'compressed',
    filefish: 'file', black_scraper: 'file', grass_puffer: 'puffer', tiger_puffer: 'puffer', yellowfin_puffer: 'puffer',
    black_rockfish: 'rock', scorpionfish: 'rock', rockfish: 'rock', fat_greenling: 'greenling', spotbelly_greenling: 'greenling', yellowfin_goby: 'goby',
    flatfish: 'flat', flounder: 'flat', starry_flounder: 'flat', frog_flounder: 'flat', tonguefish: 'flat',
  };
  function fishFrom(F) {
    const P = pix(F.art); if (!P) return null;
    // 눈 있는 면이 위로 오게 눕는다 — 왼쪽에 눈이 몰린 넙치는 왼 옆면(+z), 오른쪽에 몰린 도다리는 오른 옆면(−z)
    const flatEye = F.bottom ? FLAT_EYES[F.id] ?? FLAT_EYES.flatfish : null, UPS = flatEye?.right ? -1 : 1;
    const AN = fishAnatomy(P, flatEye?.at), sh = FISH_SHAPE[SHAPE_OF[F.id] ?? (F.bottom ? 'flat' : 'round')];
    const Kc = F.len / AN.L, N = F.segs, segL = F.len / N, H = AN.H * Kc;
    const pxOf = (s) => AN.x0 + s / Kc, pyOf = (y) => AN.cy - y / Kc;
    /** 몸 반폭(cm) — 그림 px 자리 */
    const bodyHalfW = (px, py) => {
      const xi = Math.round(px); if (xi < AN.x0 || xi > AN.ped + 2) return -1;
      const t = AN.bt[xi], b = AN.bb[xi]; if (py < t || py > b) return -1;
      const a = Math.max(0.5, (b - t) / 2), u = (py - (t + b) / 2) / a;
      const egg = Math.sqrt(Math.max(0, 1 - ((u + 0.12) / 1.12) ** 2));
      const snout = Math.min(1, Math.sqrt(Math.max(0, (px - AN.x0) / (AN.L * 0.05))));
      const ped = xi > AN.ped - AN.L * 0.08 ? Math.max(0.35, (AN.ped + 2 - px) / (AN.L * 0.1)) : 1;
      return a * Kc * sh.k * egg * snout * Math.min(1, ped);
    };
    const latYs = (px) => { const xi = Math.round(px), t = AN.bt[xi], b = AN.bb[xi]; if (sh.lat === 5) return [0.12, 0.3, 0.5, 0.7, 0.9].map((f) => t + (b - t) * f); return sh.lat ? [t + (b - t) * 0.3] : []; };
    const eyeD = (px, py) => { let d = 1e9; for (const [ux, uy] of AN.eyes) d = Math.min(d, Math.hypot(px - ux, py - uy)); return d; };
    /** 눈이 몸 겉에서 솟는 높이(cm) — 넙치류는 위 면에만, 둥근 혹으로 솟는다 */
    const eyeRise = (px, py, z) => { const ed = eyeD(px, py); return ed >= AN.er ? 0 : !F.bottom ? VS * 0.9 : z * UPS > 0 ? VS * 1.8 * Math.sqrt(1 - (ed / AN.er) ** 2) : 0; };
    /**
     * 배의 얼룩(양수면 얼룩 안) — 양식 넙치 · 강도다리는 배에 갈색이 부분 또는 대부분 번진다(core `blindSideStain`이 몫 0 ~ 1을 준다).
     * 몇 칸에 걸친 값 잡음을 그 몫만큼 자른다 — 잡음 값이 0.5 둘레에 종 모양으로 몰려 있어 로그 비로 문턱을 잡는다
     */
    const stainAt = F.stain > 0 ? 0.5 + 0.12 * Math.log((1 - F.stain) / F.stain) : 2, seed = F.len * 7.3 + F.stain * 91;
    const stained = (px, py) => (stainAt > 1 ? -1 : vnoise(px / AN.L * 8 + seed, py / AN.L * 8, seed) * 0.55 + vnoise(px / AN.L * 26, py / AN.L * 26 + seed, 3) * 0.45 - stainAt);
    /** 바닥 쪽 면인가 · 넙치류 몸은 눈 없는 면을 따로 칠할 수 있게 적어도 세 칸 두께다 */
    const blind = (z) => F.bottom && z * UPS < -VS * 0.5, minW = F.bottom ? VS : VS * 0.5;
    // 410(3) 숨쉬는 머리 — 아래턱 · 아가미 뚜껑을 몸에서 떼어 따로 빚는다(사용자 「옆지느러미 움직이는 것과 입 뻐끔뻐끔하는 것」).
    // 입 자리 = 몸높이가 붙기 시작하는 앞 끝(새치류의 긴 주둥이는 건너뛴다) · 입 줄은 뒤로 갈수록 조금 내려간다
    const tall = (x) => AN.bb[x] - AN.bt[x]; let hMax = 0; for (let x = AN.x0; x <= AN.ped; x++) hMax = Math.max(hMax, tall(x));
    let mx = AN.x0; while (mx < AN.ex && tall(mx) < hMax * 0.2) mx++;
    const jawP = clamp((AN.ex - mx) * 0.9, AN.L * 0.045, AN.L * (F.bottom ? 0.045 : 0.08)), my = (AN.bt[mx] + AN.bb[mx]) / 2, mouthY = (px) => my + (px - mx) * 0.18, inJaw = (px, py) => px < mx + jawP && py > mouthY(px);
    const gillW = AN.L * (sh === FISH_SHAPE.file ? 0.035 : 0.075);   // 쥐치 아가미는 작은 틈이다
    const inGill = (px, py) => { const g = AN.gillX(py), xi = Math.round(px), h = tall(xi), t = AN.bt[xi]; return px <= g && px > Math.max(g - gillW, AN.ex + AN.er) && py > t + h * 0.25 && py < t + h * 0.9; };
    const plated = (px, py, hw) => hw > VS * 2 && inGill(px, py);
    // 넙치류 눈은 칸에 맞춰 놓는다(3×3칸 · 가운데 한 칸이 눈동자) — 칸 사이에 걸치면 두 눈이 짝짝이로 보였다.
    // 붙어 있는 두 눈(강도다리)은 한 칸 사이가 뜨게 벌리고, 뾰족한 주둥이에서 잘리거나 아래턱에 걸리면 온전히 들어올 때까지 뒤로 물린다
    if (F.bottom) {
      const cell = VS / Kc, at = ([i, k]) => [AN.x0 + i * cell, AN.cy - k * cell], [a, b] = AN.eyes.map(([px, py]) => [Math.round((px - AN.x0) / cell), Math.round((AN.cy - py) / cell)]);
      while (a[1] - b[1] < 4) { a[1]++; if (a[1] - b[1] < 4) b[1]--; }
      const fits = (q) => [-1, 0, 1].every((di) => [-1, 0, 1].every((dk) => { const [px, py] = at([q[0] + di, q[1] + dk]); return bodyHalfW(px, py) > 0 && !inJaw(px, py); }));
      for (let n = 0; n < 8 && !(fits(a) && fits(b)); n++) { a[0]++; b[0]++; }
      AN.eyes = [at(a), at(b)]; AN.er = cell * 1.5; AN.ex = Math.max(AN.eyes[0][0], AN.eyes[1][0]);
    }
    // 쥐치 · 복어는 몸을 휘지 않고 등 · 뒷지느러미를 물결쳐 다닌다 — 두 지느러미를 다섯 폭으로 나눈다
    const waver = sh === FISH_SHAPE.file || sh === FISH_SHAPE.puffer, bandA = AN.x0 + AN.L * 0.5, bandW = (AN.ped - bandA) / 5;
    const bandOf = (px, py) => { if (!waver || px < bandA || px >= AN.ped) return -1; const xi = Math.round(px); return py < AN.bt[xi] ? Math.floor((px - bandA) / bandW) : py > AN.bb[xi] ? 5 + Math.floor((px - bandA) / bandW) : -1; };
    const root = new THREE.Group(), lie = pivot(root), head = pivot(lie, [0, 0, F.len * 0.45], [0, Math.PI / 2, 0]);
    const joints = [], pec = [], bands = [], covers = []; let jaw = null, j = head;
    for (let i = 0; i < N; i++) {
      const s0 = i * segL, ov = segL + VS * 0.6, maxW = AN.L * Kc * 0.2;
      /** 몸 색 — part = 'body' · 'jaw' · 'gill'. 턱과 몸이 맞닿은 면은 입 안 살빛 */
      const skin = (part) => (x, y, z, ox, oy, oz) => {
        const px = pxOf(s0 + x), py = pyOf(y), xi = Math.round(px);
        const hw = bodyHalfW(px, py), du = VS / Kc;
        const art = (qx, qy) => artAvg(F.art, (qx - 0 + 0.5) / AN.W, (qy + 0.5) / AN.H, du / AN.W, du / AN.H);
        if (blind(z)) { const k = stained(px, py); return k > 0.03 ? STAIN : k > 0 ? STAIN_EDGE : hw < 0 && Math.floor((px + py) / (du * 2)) % 2 ? BLIND_RAY : BLIND; }
        if (hw < 0) return art(px, py) ?? AN.finCol;   // 지느러미 — 그림 색 그대로(줄기가 보인다)
        const ed = eyeD(px, py);
        if (eyeRise(px, py, z) && Math.abs(z) > hw - VS * 0.2) {
          if (F.bottom) return ed < AN.er * 0.35 ? 0x0c0a08 : ed < AN.er * 0.8 ? 0xd8c070 : shade(art(px, py) ?? 0x707060, 0.6);
          return ed < AN.er * 0.5 ? 0x0c0a08 : ed < AN.er * 0.62 ? 0x262018 : 0xd8c070;
        }
        const nx = px + Math.sign(ox) * du, ny = py - Math.sign(oy) * du, rim = part === 'gill' || plated(nx, ny, bodyHalfW(nx, ny));   // 뚜껑 둘레는 옆면 색 그대로(테두리가 서지 않게)
        const side = rim || Math.abs(oz) >= Math.max(Math.abs(oy), Math.abs(ox)), lip = part !== 'gill' && inJaw(nx, ny) !== (part === 'jaw') && (ox || oy);
        if (lip && !side) return 0x7a3632;
        if (part === 'body' && plated(px, py, hw) && Math.abs(z) > hw - VS * 2.1) return 0x8e3a34;   // 뚜껑 아래 아가미
        let c = side || (!oy && !oz) ? art(px, py) : oy > 0 ? art(px, AN.bt[xi] + du * 0.8) : art(px, AN.bb[xi] - du * 0.8);
        if (c == null) c = 0x707060;
        if (!side) c = shade(c, oy > 0 ? 0.88 : 1.08);
        else {
          if (lip) c = shade(c, 0.72);   // 입 줄
          if (Math.abs(px - AN.gillX(py)) < du * 0.6 && px > AN.ex) c = shade(c, 0.72);   // 아가미 뚜껑 뒷선
          else if (px > AN.gillX(py) && px < AN.ped && latYs(px).some((ly) => Math.abs(py - ly) < du * 0.45)) c = shade(c, sh.lat === 5 ? 0.82 : 0.88);   // 측선
        }
        return c;
      };
      const whole = (x, y, z) => { const px = pxOf(s0 + x), py = pyOf(y), hw = bodyHalfW(px, py); return hw >= 0 ? Math.abs(z) <= Math.max(minW, hw) + eyeRise(px, py, z) : (Math.abs(z) <= VS * 0.5 || (blind(z) && Math.abs(z) <= VS)) && AN.A(Math.floor(px), Math.floor(py)); };
      /** 이 마디의 자식 틀 at(마디 좌표)에 조각 하나를 빚는다 — 모양 · 색은 마디 좌표로 */
      const piece = (at0, box, inside, color) => { const at = at0.map((v) => Math.round(v / VS) * VS), g = pivot(j, at); sculpt(g, box, (x, y, z) => inside(x + at[0], y + at[1], z + at[2]), (x, y, z, ox, oy, oz) => color(x + at[0], y + at[1], z + at[2], ox, oy, oz), { hull: (x, y, z) => whole(x + at[0], y + at[1], z + at[2]) }); return g; };
      const mine = (px) => clamp(Math.floor((px - AN.x0) * Kc / segL), 0, N - 1) === i, toX = (px) => (px - AN.x0) * Kc - s0, toY = (py) => (AN.cy - py) * Kc;
      sculpt(j, [-VS, -H, -maxW, ov, H, maxW], (x, y, z) => {
        if (x < -VS * 0.3 || x > ov) return false;
        const px = pxOf(s0 + x), py = pyOf(y), az = Math.abs(z);
        const hw = bodyHalfW(px, py);
        if (inJaw(px, py) || bandOf(px, py) >= 0) return false;
        if (hw >= 0) {
          if (plated(px, py, hw) && !(F.bottom && z * UPS < 0)) return az <= hw - VS;
          return az <= Math.max(minW, hw) + eyeRise(px, py, z);
        }
        return AN.A(Math.floor(px), Math.floor(py)) && (az <= VS * 0.5 || (blind(z) && az <= VS));   // 지느러미 막(한 칸 · 넙치류는 바닥 쪽에 흰 겹 하나 더)
      }, skin('body'), { hull: whole });
      if (i === 0) jaw = piece([toX(mx + jawP), toY(mouthY(mx + jawP)), 0], [-(jawP + mx - AN.x0) * Kc - VS, -H * 0.5, -maxW, VS, H * 0.2, maxW], (x, y, z) => { const px = pxOf(x), py = pyOf(y), hw = bodyHalfW(px, py); return inJaw(px, py) && hw >= 0 && Math.abs(z) <= Math.max(minW, hw); }, skin('jaw'));
      // 아가미 뚜껑 — 겉 한 칸짜리 판. 앞쪽 끝이 돌쩌귀
      { const gy = AN.ey + (AN.bb[Math.round(AN.ex)] - AN.ey) * 0.4, gx = Math.max(AN.gillX(gy) - gillW, AN.ex + AN.er), w = bodyHalfW(gx, gy);
        if (mine(gx) && w > 0) for (const sd of F.bottom ? [UPS] : [-1, 1]) covers.push({ sd, p: piece([toX(gx), toY(gy), sd * Math.floor(w / VS) * VS], [-VS * 2, -H * 0.6, -maxW, AN.L * 0.1 * Kc, H * 0.6, maxW], (x, y, z) => { const px = pxOf(s0 + x), py = pyOf(y), hw = bodyHalfW(px, py); return z * sd > 0 && hw >= 0 && plated(px, py, hw) && Math.abs(z) > hw - VS && Math.abs(z) <= hw; }, skin('gill')) }); }
      for (let q = 0; q < (waver ? 10 : 0); q++) {
        const mid = bandA + (q % 5 + 0.5) * bandW, xi = Math.round(mid); if (!mine(mid)) continue;
        bands.push({ q, p: piece([toX(mid), toY(q < 5 ? AN.bt[xi] : AN.bb[xi]), 0], [-bandW * Kc, -H, -VS, bandW * Kc, H, VS], (x, y, z) => { const px = pxOf(s0 + x), py = pyOf(y); return Math.abs(z) <= VS * 0.5 && bandOf(px, py) === q && AN.A(Math.floor(px), Math.floor(py)); }, skin('body')) });
      }
      // 가슴 · 배지느러미 — 몸 겉면 자리에서 뒤로 눕힌 부채(한 칸 막) · 줄기 무늬
      for (const sd of [-1, 1]) {
        const gx = AN.gillX((AN.bt[Math.round(AN.ex)] + AN.bb[Math.round(AN.ex)]) / 2) + AN.L * 0.02, gxi = Math.round(gx);
        const fins = [
          { row: true, py: AN.bt[gxi] + (AN.bb[gxi] - AN.bt[gxi]) * 0.62, len: F.len * (sh.k > 0.7 ? 0.09 : 0.13), spread: 0.55, down: 0.25, out: 0.35 },
          { py: AN.bb[gxi] - 1.5, len: F.len * 0.08, spread: 0.3, down: 0.5, out: 0.2, dx: AN.L * 0.05 },
        ];
        if (waver) fins.pop();   // 복어 · 쥐치는 배지느러미가 없다
        // 넙치류 위쪽 가슴지느러미는 몸빛 — 그림의 짙은 등지느러미 색이면 머리 뒤에 눈처럼 보였다
        const finHue = F.bottom ? artAvg(F.art, 0.5, 0.5, 0.2, 0.2) ?? AN.finCol : AN.finCol;
        for (const fd of fins) {
          const fpx = gx + (fd.dx ?? 0), hw = Math.max(VS * 0.5, bodyHalfW(fpx, fd.py));
          if (!mine(fpx)) continue;   // 첫 마디 밖이면 빼던 것 — 마디가 넷인 우럭 · 노래미는 가슴지느러미가 없었다
          const pf = pivot(j, [toX(fpx), (AN.cy - fd.py) * Kc, sd * (hw - VS * 0.3)], [0, -sd * (F.bottom && sd !== UPS ? 0 : fd.out), -fd.down]);
          const Lf = fd.len;
          sculpt(pf, [-VS, -Lf, -VS, Lf + VS, Lf, VS], (x, y, z) => { if (x < 0 || Math.abs(z) > VS * 0.5) return false; const r = Math.hypot(x, y), th = Math.atan2(y, x); return Math.abs(th) <= fd.spread && r <= Lf * (0.55 + 0.45 * Math.cos(th / fd.spread * 1.4)); },
            (x, y) => { const ray = Math.floor((Math.atan2(y, x) / fd.spread + 1) * 4.5) % 2; return F.bottom && sd !== UPS ? (ray ? BLIND_RAY : BLIND) : shade(finHue, ray ? 0.86 : 1.04); });
          pec.push({ p: pf, sd, row: !!fd.row, len: Lf, down: fd.down, out: F.bottom && sd !== UPS ? 0 : fd.out });   // 누운 물고기의 아래쪽 지느러미는 몸에 붙는다(바닥을 0.9cm 뚫었다)
        }
      }
      const n = pivot(j, [segL, 0, 0]); joints.push(n); j = n;
    }
    const hist = [], tailOsc = osc(), pecOsc = osc(), airOsc = osc(), bandOsc = osc(); let lastD = -1, cStart = 0, cDir = 1;
    const headingAt = (d) => { for (let q = hist.length - 1; q >= 0; q--) if (hist[q][0] <= d) return hist[q][1]; return hist.length ? hist[0][1] : 0; };
    const record = (M) => { const dist = M.dist ?? 0; if (dist - lastD > segL * 0.25 || lastD < 0) { hist.push([dist, M.heading ?? 0]); lastD = dist; if (hist.length > 200) hist.shift(); } };
    return { root, body: lie, record, rad: F.len * 0.75, walkV: 0, swimV: F.len * 1.2, canSwim: true, fish: true, anatomy: AN, ups: UPS, joints, segL, lie, halfThick: Math.max(VS, sh.k * hMax / 2 * Kc),   // 가장 두꺼운 자리 — 앞 35% 자리로 재면 누운 넙치의 배가 바닥에 묻혔다
     
      /** 몸 높이의 절반(등 ~ 배 · 구르는 동안 바닥과의 거리) */
      halfDepth: Math.max(VS, (AN.bb[Math.round(AN.x0 + AN.L * 0.35)] - AN.bt[Math.round(AN.x0 + AN.L * 0.35)]) / 2 * Kc),
      /** 몸 가운데에서 가장 낮은 지느러미 끝까지(cm) — 바로 선 몸이 바닥에 닿는 자리 */
      keel: Math.max(...pec.filter((q) => !q.row).map((q) => -q.p.position.y + Math.sin(q.down) * q.len), ...Array.from({ length: AN.ped - AN.x0 }, (_, q) => (AN.bot[AN.x0 + q] - AN.cy) * Kc)),
      /** 몸 가운데에서 등지느러미 끝까지(cm) */
      crest: Math.max(...Array.from({ length: AN.ped - AN.x0 }, (_, q) => (AN.cy - AN.top[AN.x0 + q]) * Kc)),
      /** 놀람 — 몸을 C자로 접었다 튕긴다 */
      cStart(dir) { cStart = 1; cDir = dir >= 0 ? 1 : -1; },
      /** 점검용 — 턱이 벌어진 각 · 가슴지느러미가 벌어진 각(rad) */
      breathing: () => ({ jaw: jaw.rotation.z, fin: Math.abs(pec.find((q) => q.row && q.sd === UPS)?.p.rotation.y ?? 0) }),
      /** 물 밖 퍼덕임(409(2) 물리) — 등뼈 마디 굽힘을 바깥(물리)이 정한다. null이면 헤엄 물결 */
      flex: null,
      anim(t, M, dt) {
        const water = M.water ?? 0, out = 1 - water;
        // 물속에서는 등이 위(바로 선다) · 물 밖(바구니 · 바닥)에서는 옆으로 쓰러진다 · 넙치 · 가자미는 늘 누워 있다
        const lieK = F.bottom ? 1 : out;
        if (!this.flex) { lie.rotation.z = UPS * lieK * Math.PI / 2 * 0.97; lie.position.y = F.bottom ? this.halfThick : out * this.halfThick + water * H * 0.5; }
        const dist = M.dist ?? 0, hd = M.heading ?? 0;
        record(M);
        if (cStart > 0) cStart = Math.max(0, cStart - (dt || 0.016) * 3.5);
        const c = cStart > 0.5 ? (1 - cStart) * 2 : cStart * 2;   // 접고(0 → 1) 튕긴다(1 → 0)
        // 409(7) 꼬리 폭은 순항 때 몸길이의 약 1/5(스트로우할 수 0.25 ~ 0.35 — 물을 가장 잘 미는 비) · 놀라면 더 크게. 옛 값은 0.55 ~ 0.97배라 제자리에서 몸부림치는 것처럼 보였다
        const beat = water * ((0.3 + M.swim * 0.7) * F.beat + M.startle * 0.5), ph = tailOsc(t, 3 * (1 - M.swim) + M.startle * 10) + (dist / (F.len * F.stride)) * Math.PI * 2;
        let prev = hd;
        joints.forEach((jt, i) => {
          if (this.flex) { jt.rotation.y = this.flex[i] ?? 0; return; }
          const u = (i + 1) / N, env = F.envelope(u), hi = headingAt(dist - (i + 1) * segL), follow = F.bottom ? 0 : water * clamp(wrapPi(hi - prev), -0.6, 0.6); prev = hi;   // 누운 몸은 마디가 위아래로 접힌다 — 도는 쪽으로 휘면 제자리에서 돌 때마다 배가 바닥을 뚫었다
          jt.rotation.y = Math.sin(ph - u * (F.wave ?? 3.5)) * beat * env + follow + (F.bottom ? UPS : cDir) * c * 0.9 / N * (cStart > 0.5 ? 1 : -0.6); });
        // 409(7) 누운 몸(넙치 · 가자미)의 물결은 위아래다 — 바닥에서는 내려가는 만큼 띄우고(뚫지 않게),
        // 헤엄칠 때는 휘어도 무게 가운데가 제자리에 있게 되민다(밖에서 미는 힘이 없으면 몸 가운데는 출렁이지 않는다)
        if (F.bottom && !this.flex) {
          let a = 0, y = 0, lo = 0, sum = 0;
          for (const jt of joints) { a += jt.rotation.y; y -= UPS * Math.sin(a) * segL; lo = Math.min(lo, y); sum += y; }
          lie.position.y = this.halfThick - lerp(lerp(M.floorY != null ? lo : 0, sum / joints.length, clamp(M.swim * 2, 0, 1)), lo, +(M.bed ?? 0));   // bed = 바닥에 붙은 몫(1 = 헤엄쳐도 가장 낮은 마디가 바닥 위 · 떠오르며 0으로)
        }
        // 410(3) 숨 — 입을 벌려 물을 들이고, 입을 닫으며 아가미 뚜껑으로 내보낸다(뚜껑은 반 박자 늦다). 물 밖 · 산소가 모자랄 때는 크게 벌린다
        const gasp = Math.max(out, M.gasp ?? 0), air = airOsc(t, M.dead ? 0 : Math.PI * 2 * (M.breath ?? 1.1));
        const open = M.dead ? 0.6 : Math.max(0, Math.sin(air)) ** 1.4 * lerp(0.5, 1, gasp), flare = M.dead ? 0.3 : Math.max(0, Math.sin(air - 2.2)) * lerp(0.6, 1, gasp);
        jaw.rotation.z = open * 0.62; covers.forEach((g) => { g.p.rotation.y = -g.sd * flare * 0.34; });
        // 가슴지느러미 — 떠 있을 때 좌우를 번갈아 젓고(앞뒤로 비틀며), 빨리 헤엄치면 몸에 붙인다 · 물 밖은 몸에 붙였다 벌렸다(숨 가쁨). 배지느러미는 천천히
        const hov = water * (1 - Math.min(1, M.swim * 1.3)), pp0 = pecOsc(t, M.dead ? 0 : water ? (waver ? 6 : 3.4) + M.startle * 5 : 2.2);
        pec.forEach((pp, q) => {
          if (F.bottom && pp.sd !== UPS) return;
          if (!water || !pp.row) { pp.p.rotation.y = -pp.sd * ((pp.sd !== UPS && out > 0.5 && !this.flex ? 0 : pp.out) * (0.6 + 0.4 * Math.sin(pp0 * (pp.row ? 1 : 0.4) + q))); return; }
          const a = pp0 + (pp.sd > 0 ? 0 : Math.PI), room = M.room ? M.room[pp.sd > 0 ? 1 : 0] : 9;
          pp.p.rotation.y = -pp.sd * Math.min(lerp(0.12, 0.2 + (0.5 + 0.5 * Math.sin(a)) * 0.62, hov), Math.asin(clamp(room / pp.len, 0, 1)));
          pp.p.rotation.x = pp.sd * Math.cos(a) * 0.5 * hov; pp.p.rotation.z = -pp.down + Math.cos(a) * 0.22 * hov;
        });
        if (waver) { const bp = bandOsc(t, water * (4 + M.swim * 9)); bands.forEach((b) => { b.p.rotation.x = (b.q < 5 ? 1 : -1) * Math.sin(bp - (b.q % 5) * 1.1) * 0.42 * water; }); }
      } };
  }
  /** 헤엄 방식(마디 수 · 휨 몫) — 돔 · 전갱이 = 뒤 1/3만 · 우럭 · 농어 = 뒤 절반 · 참치 · 방어 = 꼬리자루만 */
  const SWIM = {
    carangiform: { segs: 3, stride: 0.75, beat: 0.8, envelope: (u) => (u < 0.5 ? 0.08 : u < 0.8 ? 0.35 : 0.9) },
    subcarangiform: { segs: 4, stride: 0.72, beat: 0.32, envelope: (u) => 0.15 + u * u * 0.8 },
    thunniform: { segs: 3, stride: 0.8, beat: 0.6, envelope: (u) => (u < 0.7 ? 0.03 : 1.0) },
    // 넙치 · 가자미 — 물속에서도 눈 있는 쪽을 위로 누워 지낸다(바닥에 붙고, 몸을 위아래로 물결쳐 헤엄친다) · 아래 면은 희다
    // 물결 하나가 몸길이에 거의 다 들어가고(마디 여섯) 머리까지 함께 출렁인다
    flat: { segs: 6, stride: 0.5, beat: 0.42, wave: 4.6, envelope: (u) => 0.45 + u * 0.55, bottom: true },
  };
  // 헤엄 방식 — 몸높이가 높은 돔 · 쥐치류는 앞몸이 뻣뻣하고 꼬리만(3마디) · 우럭 · 노래미는 뒤 절반(4마디) ·
  // 다랑어 · 방어 · 삼치는 꼬리자루만(초승달 꼬리) · 넙치 · 가자미는 누워서. 표에 없으면 4마디
  const FISH_SWIM = {
    black_seabream: 'carangiform', red_seabream: 'carangiform', night_seabream: 'carangiform', largescale_blackfish: 'carangiform', longtail_blackfish: 'carangiform',
    stone_beakperch: 'carangiform', spotted_knifejaw: 'carangiform', surfperch: 'carangiform', korean_pomfret: 'carangiform', silver_pomfret: 'carangiform',
    pearl_spot_chromis: 'carangiform', horse_mackerel: 'carangiform', grass_puffer: 'carangiform', tiger_puffer: 'carangiform', yellowfin_puffer: 'carangiform',
    filefish: 'carangiform', black_scraper: 'carangiform', blackthroat_seaperch: 'carangiform',
    yellowtail: 'thunniform', amberjack: 'thunniform', greater_amberjack: 'thunniform', bluefin_tuna: 'thunniform', bigeye_tuna: 'thunniform',
    spanish_mackerel: 'thunniform', chub_mackerel: 'thunniform', swordfish: 'thunniform', striped_marlin: 'thunniform',
    flatfish: 'flat', flounder: 'flat', starry_flounder: 'flat', frog_flounder: 'flat', tonguefish: 'flat',
  };

  /* ════ 갑오징어 — 둘레 지느러미 물결 · 얼룩 무늬 ════ */
  function buildCuttle(len) {
    const SKIN = [], s = len / 16, root = new THREE.Group(), body = pivot(root, [0, 2.4 * s, 0]), inner = pivot(body); inner.scale.setScalar(s);
    const vs0 = VS; VS = vs0 / s;
    const ML = 16, MW = 9, MH = 4.2;
    const zebra = (x, z) => { const w = Math.sin(z * 1.9 + Math.sin(x * 0.9) * 1.4); return w > 0.35 ? 0x3a2a1a : w > -0.2 ? 0x8a6a48 : 0xd8c8a0; };
    SKIN.push(sculpt(inner, [-MW / 2 - 1, -MH, -ML / 2 - 1, MW / 2 + 1, MH, ML / 2 + 1], (x, y, z) => (x / (MW / 2)) ** 2 + (z / (ML / 2)) ** 2 + (y / (MH / 2)) ** 2 * (y < 0 ? 1.4 : 1) <= 1, (x, y, z, ox, oy) => (oy < 0 || y < -0.4 ? 0xe8e0d0 : zebra(x, z))));
    const fins = [];
    for (const sd of [-1, 1]) for (let q = 0; q < 9; q++) { const zz = -ML / 2 + 1 + q * (ML - 2) / 8, xw = (MW / 2) * Math.sqrt(Math.max(0, 1 - (zz / (ML / 2)) ** 2)); const fp = pivot(inner, [sd * (xw - 0.3), -0.3, zz]); sculpt(fp, [-1.8, -0.4, -1.2, 1.8, 0.4, 1.2], (x, y, z) => sd * x >= 0 && sd * x <= 1.4 && Math.abs(z) <= 1.0 && Math.abs(y) <= VS * 0.55, () => 0xc8b890); fins.push({ fp, sd, q }); }
    const head = pivot(inner, [0, -0.2, ML / 2 + 1.6]);
    SKIN.push(sculpt(head, [-3.4, -2.4, -2.4, 3.4, 2.4, 2.6], (x, y, z) => (x / 3.0) ** 2 + (y / 2.0) ** 2 + (z / 2.2) ** 2 <= 1, (x, y) => (y < -0.3 ? 0xe0d4c0 : 0x9a7a54)));
    for (const sd of [-1, 1]) { const e = pivot(head, [sd * 2.6, 0.6, 0.2]); sculpt(e, [-1, -1, -1, 1, 1, 1], (x, y, z) => x * x + y * y + z * z <= 0.85 ** 2, (x, y, z) => (sd * x > 0.4 && Math.abs(y + Math.abs(z) * 0.5 - 0.15) < 0.22 ? 0x101010 : sd * x > 0.35 ? 0x7ab0a0 : 0x9a7a54)); }
    const arms = [];
    for (let k = 0; k < 8; k++) { const a = (k - 3.5) * 0.18; arms.push(limb(head, [Math.sin(a) * 1.6, -0.6 + Math.cos(k) * 0.4, 1.8], [0, -Math.PI / 2 + a, -0.25], [[2.6, 0.45, 0.5, 0.3, 0.35, null, () => 0xa8885e], [2.2, 0.3, 0.35, 0.12, 0.12, [0, 0, -0.2], () => 0xb89a70]])); }
    VS = vs0;
    let cl = 0, skinT = -1; const finOsc = osc();
    return { root, body, rad: len * 1.0, walkV: len * 0.2, swimV: len * 0.75, canSwim: true,
      anim(t, M) {
        const fp = finOsc(t, 3 + M.swim * 8), amp = 0.25 + M.swim * 0.35;
        fins.forEach((F) => { F.fp.rotation.z = F.sd * Math.sin(fp - F.q * 0.9) * amp; });
        arms.forEach((A, k) => { A[0].rotation.y = -Math.PI / 2 + (k - 3.5) * 0.18 * (1 - M.swim * 0.7) + Math.sin(t * 1.5 + k) * 0.05; A[0].rotation.z = -0.25 + M.swim * 0.2; });
        cl = lerp(cl, Math.max(M.startle, M.held ? 0.6 : 0), 0.2);
        const tick = (t * 12) | 0;
        if (tick !== skinT) { skinT = tick; recolor(SKIN, (i, j, k) => 0.88 + (Math.sin(t * 1.6 - k * 0.16 + i * 0.05) * 0.5 + 0.5) * 0.2 + cl * Math.sin(t * 5 - k * 0.2) * 0.35); }
      } };
  }

  /* ════ 둥근 껍데기(전복 · 삿갓조개 · 군소) — 위에서 본 그림을 둥근 지붕으로 부풀린다 · 발이 바닥 ════ */
  /** profile: 'dome'(전복 — 낮고 넓게) · 'cone'(삿갓조개 — 가운데가 솟음) · 'soft'(군소 — 높고 무른 몸 · 더듬이) */
  function domeFrom(D) {
    const P = pix(D.art); if (!P) return null;
    const A = (x, y) => (x >= 0 && y >= 0 && x < P.w && y < P.h && P.d[(y * P.w + x) * 4 + 3] > 140);
    const dist = new Float32Array(P.w * P.h);
    for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) dist[y * P.w + x] = A(x, y) ? 1e9 : 0;
    for (let pass = 0; pass < 2; pass++) for (let y0 = 0; y0 < P.h; y0++) for (let x0 = 0; x0 < P.w; x0++) { const x = pass ? P.w - 1 - x0 : x0, y = pass ? P.h - 1 - y0 : y0, d = pass ? 1 : -1, i = y * P.w + x; if (!dist[i]) continue; const a = (x + d >= 0 && x + d < P.w) ? dist[i + d] : 0, b = (y + d >= 0 && y + d < P.h) ? dist[i + d * P.w] : 0; dist[i] = Math.min(dist[i], a + 1, b + 1); }
    let dmax = 1; for (const v of dist) if (v < 1e8 && v > dmax) dmax = v;
    const L = D.len, Wd = L * P.h / P.w, H = L * (D.profile === 'soft' ? 0.42 : D.profile === 'cone' ? 0.36 : 0.22), fh = Math.max(VS * 1.5, L * 0.05);
    const dn = (x, z) => { const px = Math.floor((0.5 + z / L) * P.w), py = Math.floor((0.5 + x / Wd) * P.h); if (!A(px, py)) return -1; return Math.min(1, dist[py * P.w + px] / dmax); };
    const top = (d) => (D.profile === 'cone' ? d : Math.sqrt(d)) * H;
    const root = new THREE.Group(), shell = pivot(root), foot = pivot(root);
    sculpt(shell, [-Wd / 2 - VS, 0, -L / 2 - VS, Wd / 2 + VS, H + fh + VS, L / 2 + VS], (x, y, z) => { if (y < fh) return false; const d = dn(x, z); return d >= 0 && y <= fh + Math.max(VS * 0.6, top(d)); },
      (x, y, z, ox, oy) => { const c = artAvg(D.art, 0.5 + z / L, 0.5 + x / Wd, VS / L, VS / Wd) ?? D.rim; return oy > 0 ? c : shade(c, 0.78); });
    sculpt(foot, [-Wd / 2, 0, -L / 2, Wd / 2, fh + VS, L / 2], (x, y, z) => { if (y < VS * 0.5 || y > fh) return false; const d = dn(x * 1.15, z * 1.12); return d >= 0.05; }, (x, y, z, ox, oy) => (oy < 0 ? shade(D.foot, 1.25) : D.foot));
    const horns = [];
    if (D.profile === 'soft') for (const sd of [-1, 1]) { const hp = pivot(shell, [sd * Wd * 0.12, fh + H * 0.7, L * 0.32], [-0.6, 0, sd * 0.5]); limb(hp, [0, 0, 0], [0, 0, Math.PI / 2], [[L * 0.14, L * 0.03, L * 0.03, L * 0.015, L * 0.015, null, () => shade(D.foot, 0.8)]]); horns.push(hp); }
    let out = 0;
    return { root, body: shell, rad: Math.max(L, Wd) * 0.6, walkV: L * 0.12, swimV: L * 0.12, canSwim: false, clings: true,
      anim(t, M) {
        out = lerp(out, M.walk * (1 - M.startle) * (M.held ? 0 : 1), 0.06); const o = Math.max(0.001, 0.35 + out * 0.65);
        foot.scale.set(1, o, 1 + out * 0.08 * Math.sin(t * 2.4));
        shell.position.y = -fh * (1 - o) * 0.9;
        if (D.profile === 'soft') { const br = 1 + Math.sin(t * 1.3) * 0.04 - M.startle * 0.12; shell.scale.set(br, 1 / br, 1 + out * 0.05 * Math.sin(t * 2)); horns.forEach((h, i) => { h.rotation.x = -0.6 + Math.sin(t * 1.7 + i) * 0.2 - M.startle * 0.5; }); }
        else shell.rotation.z = Math.sin(t * 1.4) * 0.03 * out;
      } };
  }

  /**
   * 409(4) 참군소 — 다시 빚음(점검 「껍데기 같은 둥근 언덕에 층 줄무늬」 — 위 그림 거리로 쌓은 돔이라 등고선이 드러났다).
   * 군소는 껍데기 없는 연한 몸이다: 꼬리에서 가늘다가 가운데가 불룩하고, 목이 잘록하고, 머리가 조금 부푼다(옆에서 본 높이도 같은 모양).
   * 등에는 양옆에서 올라와 등을 덮는 날개막(측족)이 있어 가운데에 틈이 난다 · 머리 위 뒤쪽에 토끼 귀 같은 말린 촉각 둘 · 입 옆에 납작한 입술 촉수 둘.
   * 몸 빛은 그림 색 위에 흰 점(참군소의 얼룩) · 바닥은 넓은 발.
   */
  function seaHareFrom(D) {
    const L = D.len, W = L * 0.36, H = L * 0.3, root = new THREE.Group(), body = pivot(root);
    // t = 0 꼬리 · 1 머리 끝 (z = (t - 0.5) * L)
    const neck = (t) => 1 - 0.32 * Math.exp(-(((t - 0.76) / 0.07) ** 2));
    const wOf = (t) => (W / 2) * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(t, 0, 1))), 0.65) * neck(t) * (t > 0.82 ? 1.08 : 1);
    const hOf = (t) => H * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(t * 0.92 + 0.04, 0, 1))), 0.8) * neck(t);
    const ell = (x, y, z) => { const t = z / L + 0.5, w = wOf(t), h = hOf(t); if (w < VS * 0.4 || h < VS * 0.4 || y < 0) return 9; return (x / (w * (y < VS ? 1.12 : 1))) ** 2 + (y / h) ** 2; };
    const flap = (x, y, z) => { const t = z / L + 0.5; if (t < 0.22 || t > 0.7) return false; const e = ell(x, y, z), h = hOf(t); return e > 1 && e <= 1.28 && y > h * 0.3 && Math.abs(x) > W * 0.05; };
    const base = (x, z) => artAvg(D.art, 0.5 + z / L, 0.5 + x / W, VS / L, VS / W) ?? D.rim;
    sculpt(body, [-W / 2 - VS * 3, 0, -L / 2 - VS, W / 2 + VS * 3, H * 1.25 + VS, L / 2 + VS], (x, y, z) => ell(x, y, z) <= 1 || flap(x, y, z),
      (x, y, z, ox, oy) => {
        if (y < VS * 0.9 && oy < 0) return shade(D.foot, 1.2);
        const ix = Math.round(x / VS), iy = Math.round(y / VS), iz = Math.round(z / VS);
        if (flap(x, y, z)) return ell(x, y, z) > 1.18 ? shade(base(x, z), 0.62) : shade(base(x, z), 0.85);   // 날개막 가장자리는 어둡게
        if (h3(ix, iy, iz) > 0.93) return 0xe8e0cc;   // 흰 점
        return shade(base(x, z), 0.86 + h3(ix >> 1, iy >> 1, iz >> 1) * 0.22);
      });
    // 촉각 둘(토끼 귀) · 입술 촉수 둘
    const horns = [], lips = [];
    for (const sd of [-1, 1]) {
      const tz = 0.83, z = (tz - 0.5) * L;
      horns.push(limb(body, [sd * W * 0.14, hOf(tz) * 0.92, z], [0, Math.PI / 2 + sd * 0.35, 1.1], [[L * 0.11, L * 0.028, L * 0.022, L * 0.014, L * 0.01, null, (q) => (q > 0.7 ? shade(D.rim, 0.7) : D.rim)]])[0]);
      const lz = (0.98 - 0.5) * L;
      lips.push(limb(body, [sd * W * 0.12, hOf(0.95) * 0.35, lz], [0, sd > 0 ? -0.93 : -2.21, -0.15], [[L * 0.09, L * 0.012, L * 0.035, L * 0.008, L * 0.025, null, () => shade(D.rim, 0.9)]])[0]);
    }
    let out = 0;
    return { root, body, rad: L * 0.6, walkV: L * 0.12, swimV: L * 0.12, canSwim: false, clings: true,
      anim(t, M) {
        out = lerp(out, M.walk * (1 - M.startle) * (M.held ? 0 : 1), 0.06);
        // 기어갈 때 몸이 앞뒤로 늘었다 줄었다(연체 물결) · 놀라면 움츠려 높아진다
        const wave = Math.sin(t * 2.2) * 0.07 * out, sq = 1 - M.startle * 0.18;
        body.scale.set(1 - wave * 0.4, (1 + M.startle * 0.15) * (1 - wave * 0.3), (1 + wave) * sq);
        horns.forEach((h, i) => { h.rotation.z = 1.1 + Math.sin(t * 1.6 + i * 1.3) * 0.18 - M.startle * 0.7; });
        lips.forEach((l, i) => { l.rotation.y = (i ? -0.93 : -2.21) + Math.sin(t * 2.4 + i) * 0.2 * (0.3 + out); });   // 앞 · 바깥(입 양옆)으로 뻗은 입술 촉수가 더듬는다
      } };
  }

  /* ════ 409 D — 갯것 8종(성게 둘 · 해삼 · 홍합 · 굴 · 바지락 · 거북손 · 갯지렁이 둘) ════ */

  /** 성게 — 납작한 껍질(위에서 본 그림 색) + 사방으로 뻗은 가시. 가시는 물결처럼 천천히 흔들리고, 놀라면 위협 쪽으로 곤두선다 */
  function urchinFrom(U) {
    const R = U.R, Hh = R * 0.55, root = new THREE.Group(), body = pivot(root, [0, Hh * 0.9, 0]);
    const testC = (x, z) => artAvg(U.art, 0.5 + x / (R * 2 + U.spL * 2) , 0.5 + z / (R * 2 + U.spL * 2), VS / (R * 2.6), VS / (R * 2.6));
    sculpt(body, [-R - VS, -Hh - VS, -R - VS, R + VS, Hh + VS, R + VS], (x, y, z) => (x * x + z * z) / (R * R) + (y * y) / (Hh * Hh) * (y < 0 ? 1.6 : 1) <= 1,
      (x, y, z, ox, oy) => (oy < 0 ? U.col.under : shade(testC(x, z) ?? U.col.test, 0.8)));
    const spines = [];
    const n = U.n, gold = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const yy = 1 - (i + 0.5) / n * 1.15;   // 위 반구 + 옆구리 조금 아래까지(바닥 쪽은 없다 — 관족)
      if (yy < -0.25) continue;
      const r = Math.sqrt(Math.max(0, 1 - yy * yy)), a = i * gold, dx = Math.cos(a) * r, dz = Math.sin(a) * r;
      const pos = [dx * R * 0.92, yy * Hh * 0.92, dz * R * 0.92];
      const yaw = Math.atan2(-dz, dx), pitch = Math.atan2(yy * 1.2, r);
      const L = U.spL * (0.75 + h3(i, 3, 7) * 0.5);
      const sp = pivot(body, pos, [0, yaw, pitch]);
      limb(sp, [0, 0, 0], [0, 0, 0], [[L, U.spR, U.spR, U.spR * 0.35, U.spR * 0.35, null, (t) => (t > 0.85 ? U.col.tip : t < 0.15 ? U.col.base : U.col.spine)]]);
      spines.push({ sp, yaw, pitch, dx, dz, i });
    }
    let bristle = 0; const swayOsc = osc();
    return { root, body, rad: R + U.spL, walkV: R * 0.08, swimV: R * 0.08, canSwim: false, clings: true,
      anim(t, M) {
        bristle = lerp(bristle, Math.max(M.startle, M.held ? 0.6 : 0), 0.12);
        const fx = Math.cos(M.threat ?? 0), fz = -Math.sin(M.threat ?? 0);
        const sway = swayOsc(t, 0.9 + M.walk * 2.2);
        for (const S of spines) {
          const wave = Math.sin(sway + S.dx * 3 + S.dz * 2) * (0.07 + M.walk * 0.12);
          const toward = (S.dx * fx + S.dz * fz) * bristle * 0.35;   // 위협 쪽 가시는 더 곤두선다
          S.sp.rotation.set(0, S.yaw + wave * 0.6, S.pitch + wave + toward + bristle * 0.12);
        }
        body.position.y = Hh * 0.9 + Math.sin(t * 1.1) * VS * 0.3 * M.walk;
      } };
  }

  /** 해삼 — 길쭉한 몸(마디 여섯) · 등 돌기 · 배 쪽 관족 바닥. 기어갈 땐 몸이 앞에서 뒤로 오므렸다 늘어나고, 놀라면 짧고 뚱뚱하게 웅크린다 */
  function cucumberFrom(Cc) {
    const L = Cc.len, Wd = L * 0.24, Hd = L * 0.17, N = 6, segL = L / N;
    const root = new THREE.Group(), body = pivot(root, [0, Hd * 0.55, -L * 0.5]);
    const segs = []; let j = body;
    for (let i = 0; i < N; i++) {
      const u0 = i / N, prof = (u) => 0.55 + 0.45 * Math.sin(Math.PI * clamp(u, 0, 1)) ** 0.6;
      const g = pivot(j, [0, 0, i ? segL : 0]);
      sculpt(g, [-Wd, -Hd, -VS, Wd, Hd + Cc.bump, segL + VS], (x, y, z) => {
        if (z < -VS * 0.3 || z > segL + VS * 0.4) return false;
        const u = u0 + z / L, k = prof(u), rw = Wd / 2 * k, rh = Hd / 2 * k;
        if ((x / rw) ** 2 + (Math.max(y, -rh * 0.6) / rh) ** 2 <= 1 && y > -rh * 0.75) return true;
        // 등 돌기 — 두 줄 · 원뿔
        const zz = (z + i * segL) / (L / 9), cz = Math.round(zz) * (L / 9) - i * segL;
        for (const sd of [-0.45, 0.45]) { const bx = sd * rw * 1.3, by = rh * 0.75, dx = x - bx, dz = z - cz, h = y - by; if (h > 0 && h < Cc.bump * k && Math.hypot(dx, dz) < (1 - h / (Cc.bump * k)) * Cc.bump * 0.45) return true; }
        return false;
      }, (x, y, z, ox, oy) => (oy < 0 || y < -Hd * 0.3 ? Cc.col.sole : artAvg(Cc.art, 0.08 + (u0 + z / L) * 0.84, 0.5 - x / (Wd * 2.2), VS / L, VS / Wd) ?? Cc.col.back));
      if (i === N - 1) { const mouth = pivot(g, [0, 0, segL]); for (let q = 0; q < 8; q++) { const a = q / 8 * Math.PI * 2; limb(mouth, [Math.cos(a) * Wd * 0.18, Math.sin(a) * Hd * 0.18, 0], [0, -Math.PI / 2 + Math.cos(a) * 0.5, Math.sin(a) * 0.5], [[L * 0.05, L * 0.012, L * 0.012, L * 0.006, L * 0.006, null, () => Cc.col.tent]]); } segs.push(g); }
      else segs.push(g);
      j = g;
    }
    let squeeze = 0;
    return { root, body, rad: L * 0.6, walkV: L * 0.06, swimV: L * 0.06, canSwim: false, clings: true,
      anim(t, M) {
        squeeze = lerp(squeeze, Math.max(M.startle, M.held ? 0.8 : 0), 0.06);
        const crawl = M.walk * (1 - squeeze);
        segs.forEach((g, i) => {
          const w = Math.sin(t * 2.2 - i * 0.9) * crawl;   // 앞에서 뒤로 오므렸다 늘어나는 물결
          const zs = 1 - squeeze * 0.35 + w * 0.12, ws = 1 + squeeze * 0.25 - w * 0.08;
          g.scale.set(ws, ws, zs);
          if (i) g.position.z = segL * segs[i - 1].scale.z;
          g.rotation.y = Math.sin(t * 0.5 + i * 0.7) * 0.05 * (1 - squeeze);
        });
        body.position.z = -L * 0.5 * (1 - squeeze * 0.35);
      } };
  }

  /**
   * 조개(홍합 · 굴 · 바지락) — 껍데기 그림(한쪽 판)을 두 판으로 부풀린다. 위 판이 경첩에서 살짝 열렸다 닫힌다 · 놀라면 꽉 닫는다.
   * 바지락은 수관 둘과 발이 있다(모래 속에서 위로 내민다).
   */
  function bivalveFrom(B) {
    const P = pix(B.art); if (!P) return null;
    const A = (x, y) => (x >= 0 && y >= 0 && x < P.w && y < P.h && P.d[(y * P.w + x) * 4 + 3] > 140);
    const dist = new Float32Array(P.w * P.h);
    for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) dist[y * P.w + x] = A(x, y) ? 1e9 : 0;
    for (let pass = 0; pass < 2; pass++) for (let y0 = 0; y0 < P.h; y0++) for (let x0 = 0; x0 < P.w; x0++) { const x = pass ? P.w - 1 - x0 : x0, y = pass ? P.h - 1 - y0 : y0, d = pass ? 1 : -1, i = y * P.w + x; if (!dist[i]) continue; const a = (x + d >= 0 && x + d < P.w) ? dist[i + d] : 0, b = (y + d >= 0 && y + d < P.h) ? dist[i + d * P.w] : 0; dist[i] = Math.min(dist[i], a + 1, b + 1); }
    let dmax = 1; for (const v of dist) if (v < 1e8 && v > dmax) dmax = v;
    const L = B.len, Wd = L * P.h / P.w, Ht = L * B.top, Hb = L * B.bot;
    const dn = (x, z) => { const px = Math.floor((0.5 + z / L) * P.w), py = Math.floor((0.5 + x / Wd) * P.h); if (!A(px, py)) return -1; return Math.min(1, dist[py * P.w + px] / dmax); };
    const rough = (x, z) => (B.rough ? (h3(Math.round(x / (VS * 2)), 5, Math.round(z / (VS * 2))) - 0.5) * B.rough * L : 0);
    // 경첩 — 'end'(홍합 · 굴: 뾰족한 앞 끝) · 'side'(바지락: 등 쪽 가운데)
    const hx = B.hinge === 'side' ? -Wd / 2 : 0, hz = B.hinge === 'side' ? 0 : -L / 2;
    const root = new THREE.Group(), base = pivot(root, [0, Hb, 0]);
    const lower = pivot(base), upperH = pivot(base, [hx, 0, hz]), upper = pivot(upperH, [-hx, 0, -hz]);
    const colOf = (x, z, k) => shade(artAvg(B.art, 0.5 + z / L, 0.5 + x / Wd, VS / L, VS / Wd) ?? B.col.shell, k);
    sculpt(upper, [-Wd / 2 - VS, -VS, -L / 2 - VS, Wd / 2 + VS, Ht + B.rough * L + VS, L / 2 + VS], (x, y, z) => { const d = dn(x, z); return d >= 0 && y >= 0 && y <= Math.max(VS * 0.6, Math.sqrt(d) * Ht + rough(x, z)); },
      (x, y, z, ox, oy) => (oy < 0 && y < VS ? B.col.inner : colOf(x, z, oy > 0 ? 1 : 0.8)));
    sculpt(lower, [-Wd / 2 - VS, -Hb - VS, -L / 2 - VS, Wd / 2 + VS, VS, L / 2 + VS], (x, y, z) => { const d = dn(x, z); return d >= 0 && y < 0 && y >= -Math.max(VS * 0.6, Math.sqrt(d) * Hb); },
      (x, y, z, ox, oy) => (oy > 0 ? B.col.inner : colOf(x, z, 0.72)));
    // 속살 — 열렸을 때 틈으로 보인다
    const meat = pivot(base);
    sculpt(meat, [-Wd / 2, -VS, -L / 2, Wd / 2, VS, L / 2], (x, y, z) => { const d = dn(x * 1.12, z * 1.08); return d >= 0.12 && Math.abs(y) <= VS * 0.55; }, (x) => (Math.abs(x) > Wd * 0.3 ? B.col.mantleEdge : B.col.meat));
    const extras = [];
    if (B.siphon) for (const sd of [-1, 1]) { const sp = pivot(base, [sd * Wd * 0.08, 0, L * 0.42], [0, -Math.PI / 2, 0.35 + sd * 0.12]); limb(sp, [0, 0, 0], [0, 0, 0], [[L * 0.32, L * 0.05, L * 0.05, L * 0.04, L * 0.04, null, (t) => (t > 0.85 ? B.col.siphonTip : B.col.siphon)]]); extras.push({ p: sp, kind: 'siphon', sd }); }
    if (B.foot) { const fp = pivot(base, [Wd * 0.4, 0, -L * 0.1], [0, 0, -0.6]); limb(fp, [0, 0, 0], [0, 0, 0], [[L * 0.3, L * 0.09, L * 0.04, L * 0.04, L * 0.02, null, () => B.col.meat]]); extras.push({ p: fp, kind: 'foot' }); }
    if (B.byssus) for (let q = 0; q < 6; q++) { const bp = pivot(base, [Wd * 0.3 + q * VS * 0.3, -Hb * 0.3, -L * 0.25 + q * L * 0.04], [0, 0.4 * (q - 2.5), -1.0 - h3(q, 1, 2) * 0.4]); limb(bp, [0, 0, 0], [0, 0, 0], [[L * 0.12, VS * 0.3, VS * 0.3, VS * 0.3, VS * 0.3, null, () => B.col.byssus]]); }
    let gape = 0;
    return { root, body: base, rad: Math.max(L, Wd) * 0.6, walkV: 0, swimV: 0, canSwim: false, clings: true, shell: true,
      anim(t, M) {
        const want = (M.held || M.startle > 0.2) ? 0 : (0.5 + 0.5 * Math.sin(t * 0.7)) * B.gape * (M.open ?? 1);
        gape = lerp(gape, want, want < gape ? 0.35 : 0.04);   // 닫을 땐 탁, 열 땐 천천히
        if (B.hinge === 'side') upperH.rotation.z = gape; else upperH.rotation.x = -gape;
        meat.scale.y = 1 + gape * 6;
        for (const E of extras) {
          const out = E.kind === 'siphon' ? Math.max(0.05, 1 - Math.max(M.startle, M.held ? 1 : 0)) : Math.max(0.05, (M.walk ?? 0) * (1 - M.startle));
          E.p.scale.setScalar(lerp(E.p.scale.x, out, 0.12));
          if (E.kind === 'siphon') E.p.rotation.y = -Math.PI / 2 + Math.sin(t * 1.4 + E.sd) * 0.08;
        }
      } };
  }

  /** 거북손 — 비늘 박힌 자루 위에 흰 판이 부채꼴로 모인 머리. 판 틈에서 깃털 다리가 나와 물을 긁고, 놀라면 쏙 들어간다 */
  function gooseFrom(G) {
    const H = G.len, sr = H * 0.17, sh = H * 0.45, root = new THREE.Group(), body = pivot(root);
    sculpt(body, [-sr - VS, 0, -sr - VS, sr + VS, sh + VS, sr + VS], (x, y, z) => y >= 0 && y <= sh && Math.hypot(x, z) <= sr * (0.82 + 0.18 * (y / sh)) + (h3(Math.round(x / VS), Math.round(y / VS), Math.round(z / VS)) > 0.55 ? VS * 0.5 : 0),
      (x, y, z) => (h3(Math.round(x / VS), Math.round(y / VS) * 3, Math.round(z / VS)) > 0.6 ? G.col.scaleLite : G.col.scale));
    // 목 테(작은 판 고리)
    sculpt(body, [-sr * 1.3, sh - VS, -sr * 1.3, sr * 1.3, sh + H * 0.08, sr * 1.3], (x, y, z) => y >= sh - VS * 0.5 && y <= sh + H * 0.07 && Math.hypot(x, z) <= sr * 1.22 && Math.hypot(x, z) >= sr * 0.6, () => G.col.collar);
    const head = pivot(body, [0, sh + H * 0.05, 0]), plates = [];
    const PL = [[0, 0, 0.55, 0.18], [-0.16, -0.08, 0.46, 0.15], [0.16, -0.08, 0.46, 0.15], [-0.3, -0.14, 0.34, 0.12], [0.3, -0.14, 0.34, 0.12], [-0.05, 0.12, 0.38, 0.12], [0.05, -0.18, 0.3, 0.1]];
    PL.forEach(([ax, az, hk, wk], i) => {
      const pp = pivot(head, [ax * sr * 1.6, 0, az * sr], [az * 0.6, 0, -ax * 1.1]);
      const ph = H * hk, pw = H * wk;
      sculpt(pp, [-pw - VS, 0, -pw * 0.5 - VS, pw + VS, ph + VS, pw * 0.5 + VS], (x, y, z) => { const t = y / ph; return t >= 0 && t <= 1 && Math.abs(x) <= pw * (1 - t * 0.85) * Math.sqrt(1 - (t - 0.1) ** 2 * 0.3) && Math.abs(z) <= Math.max(VS * 0.55, pw * 0.28 * (1 - t)); },
        (x, y) => (y > ph * 0.8 ? G.col.plateTip : h3(i, Math.round(y / VS), 2) > 0.7 ? G.col.plateLine : G.col.plate));
      plates.push({ pp, ax, az });
    });
    const cirri = [];
    for (let q = 0; q < 6; q++) { const cp = pivot(head, [(q - 2.5) * sr * 0.12, H * 0.32, 0], [0, (q - 2.5) * 0.25, 0.4]); const jj = limb(cp, [0, 0, 0], [0, -Math.PI / 2, 0], [[H * 0.12, VS * 0.4, VS * 0.4, VS * 0.35, VS * 0.35, null, () => G.col.cirri], [H * 0.12, VS * 0.35, VS * 0.35, VS * 0.3, VS * 0.3, [0.5, 0, 0], () => G.col.cirri]]); cirri.push({ cp, jj, q }); }
    let shut = 0;
    return { root, body, rad: H * 0.5, walkV: 0, swimV: 0, canSwim: false, clings: true, shell: true,
      anim(t, M) {
        shut = lerp(shut, Math.max(M.startle, M.held ? 1 : 0, M.dry ?? 0), 0.2);
        const beat = Math.max(0, Math.sin(t * 2.4)) * (1 - shut);   // 깃털 다리가 펴졌다 오므린다
        cirri.forEach((C) => { C.cp.scale.setScalar(Math.max(0.01, (1 - shut) * (0.5 + beat * 0.5))); C.jj[1].rotation.x = 0.5 + 1.2 * (1 - beat); });
        plates.forEach((P) => { P.pp.rotation.z = -P.ax * (1.1 - shut * 0.5); P.pp.rotation.x = P.az * (0.6 - shut * 0.3); });
        body.rotation.z = Math.sin(t * 0.8) * 0.03 * (1 - shut);
      } };
  }

  /** 갯지렁이 — 고리 마디 몸(길 따라가기) · 옆구리 짧은 발(빨간 아가미 술) · 앞 끝 더듬이. 꿈틀대며 놀라면 둘둘 만다 */
  function wormFrom(Wm) {
    const root = new THREE.Group(), N = 16, segL = Wm.len / N;
    const head = pivot(root, [0, Wm.r * 1.05, Wm.len * 0.35], [0, Math.PI / 2, 0]);
    const joints = []; let j = head;
    for (let i = 0; i < N; i++) {
      const s0 = i / N, r0 = Wm.r * Wm.prof(s0), r1 = Wm.r * Wm.prof((i + 1) / N), ov = segL + VS * 0.6;
      sculpt(j, [-VS * 2, -r0 - VS * 2, -r0 - VS * 3, ov + VS, r0 + VS * 2, r0 + VS * 3], (x, y, z) => {
        if (x < -VS * 0.3 || x > ov) return false;
        const tt = clamp(x / segL, 0, 1), r = Math.max(VS * 0.55, r0 + (r1 - r0) * tt);
        if ((y / r) ** 2 + (z / (r * 1.15)) ** 2 <= 1) return true;
        // 옆구리 발(마디마다 · 양쪽)
        const ring = ((x + i * segL) / Wm.ring) % 1;
        return ring < 0.35 && Math.abs(y) <= VS * 0.6 && Math.abs(z) <= r * 1.15 + Wm.r * 0.55 && Math.abs(z) > r * 0.9;
      }, (x, y, z) => { const s = s0 + clamp(x / segL, 0, 1) / N, ring = ((x + i * segL) / Wm.ring) % 1; return Math.abs(z) > Wm.r * Wm.prof(s) * 1.05 ? Wm.col.para : shade(Wm.color(s, y), ring < 0.2 ? 0.82 : 1); });
      if (i === 0) for (const sd of [-1, 1]) limb(j, [-Wm.r * 0.4, Wm.r * 0.3, sd * Wm.r * 0.4], [0, Math.PI + sd * 0.5, 0.3], [[Wm.r * 1.6, VS * 0.4, VS * 0.4, VS * 0.3, VS * 0.3, null, () => Wm.col.tent]]);
      const n = pivot(j, [segL, 0, 0]); n.userData.by = Math.sin(i * 0.9) * 0.18; n.rotation.y = n.userData.by; joints.push(n); j = n;
    }
    const hist = [], wave = osc(); let lastD = -1, coil = 0;
    const headingAt = (d) => { if (!hist.length) return 0; for (let q = hist.length - 1; q >= 0; q--) if (hist[q][0] <= d) return hist[q][1]; return hist[0][1]; };
    const record = (M) => { const dist = M.dist ?? 0; if (dist - lastD > segL * 0.25 || lastD < 0) { hist.push([dist, M.heading ?? 0]); lastD = dist; if (hist.length > 300) hist.shift(); } };
    return { root, body: head, record, rad: Wm.len * 0.4, walkV: Wm.len * 0.12, swimV: Wm.len * 0.3, canSwim: true, slippery: true,
      anim(t, M) {
        const mv = Math.max(M.walk, M.swim);
        coil = lerp(coil, Math.max(M.startle, M.held ? 0.7 : 0), 0.08);
        const dist = M.dist ?? 0, hd = M.heading ?? 0;
        record(M);
        const ph = wave(t, 2.5 + coil * 6) + (dist / (Wm.len * 0.5)) * Math.PI * 2;
        let prev = hd;
        joints.forEach((jt, i) => { const u = i / N, hi = headingAt(dist - (i + 1) * segL), follow = mv > 0.2 ? clamp(wrapPi(hi - prev), -0.5, 0.5) * mv : 0; prev = hi;
          jt.rotation.y = jt.userData.by * (1 - mv * 0.7) + Math.sin(ph - u * 8) * (0.12 + mv * 0.18) * (1 - coil * 0.5) + follow + coil * 0.55;
          jt.rotation.z = Math.sin(t * 1.7 + i) * 0.04; });
      } };
  }

  /* ════ 아이디 → 설계도 ════ */
  /** @returns {{ key: string, art: string, base: number, fit: number, make: (scale: number) => any } | null} */
  function recipe(id, isFish) {
    const S = (builder, art, base, fit) => ({ key: id, art, base, fit, make: builder });
    if (!isFish) switch (id) {
      case 'portunus_trituberculatus': return S((k, spec) => crabFrom({ ...CRAB_PORTUNUS, width: 15 * k, len: 8 * k, bodyY: 2.4 * k, domeH: 1.3 * k, domeB: 1.2 * k, edge: 0.45 * k, sex: spec.sex, berried: spec.berried }), CRAB_PORTUNUS.art, 15, 0.42);
      case 'charybdis_japonica': return S((k, spec) => crabFrom({ ...CRAB_CHARYBDIS, width: 9 * k, len: 6.6 * k, bodyY: 1.6 * k, domeH: 1.1 * k, domeB: 0.9 * k, edge: 0.3 * k, sex: spec.sex, berried: spec.berried }), CRAB_CHARYBDIS.art, 9, 0.25);
      case 'hemigrapsus_sanguineus': return S((k) => smallCrab('forage_hemigrapsus_sanguineus', 2.6 * k, [0x6e4a30, 0xe8c27a]), 'forage_hemigrapsus_sanguineus', 2.6, 0.07);
      case 'ligia_exotica': return S((k) => isopodFrom('forage_ligia_exotica', 3 * k), 'forage_ligia_exotica', 3, 0.055);
      case 'pandalus_hypsinotus': return S((k) => buildShrimp(13 * k), 'forage_pandalus_hypsinotus', 13, 0.19);
      case 'octopus_vulgaris': return S((k) => octoFrom({ ...OCTO, mantle: 15 * k }), 'forage_octopus_vulgaris', 15, 0.7);
      case 'octopus_minor': return S((k) => octoFrom({ ...NAKJI, mantle: 6 * k }), 'forage_octopus_minor', 6, 0.22);
      case 'turbo_cornutus': return S((k) => snailFrom(scaleSnail(TURBO, k)), 'forage_turbo_cornutus', 9, 0.2);
      case 'omphalius_rusticus': return S((k) => snailFrom(scaleSnail(BOMAL, k)), 'forage_omphalius_rusticus', 3, 0.065);
      case 'haliotis_discus': return S((k) => domeFrom({ art: 'forage_haliotis_discus', len: 10 * k, profile: 'dome', rim: 0x6a5a48, foot: 0x3a3428 }), 'forage_haliotis_discus', 10, 0.2);
      case 'haliotis_diversicolor': return S((k) => domeFrom({ art: 'forage_haliotis_diversicolor', len: 6 * k, profile: 'dome', rim: 0x6a5a48, foot: 0x4a4436 }), 'forage_haliotis_diversicolor', 6, 0.13);
      case 'cellana_grata': return S((k) => domeFrom({ art: 'forage_cellana_grata', len: 4 * k, profile: 'cone', rim: 0x8a7a5a, foot: 0x6a5a48 }), 'forage_cellana_grata', 4, 0.09);
      case 'aplysia_kurodai': return S((k) => seaHareFrom({ art: 'forage_aplysia_kurodai', len: 18 * k, rim: 0x5a4a3a, foot: 0x6a5a48 }), 'forage_aplysia_kurodai', 18, 0.3);
      case 'strongylocentrotus_nudus': return S((k) => urchinFrom({ art: 'forage_strongylocentrotus_nudus', R: 3 * k, spL: 3.2 * k, spR: 0.12 * k, n: 70, col: { test: 0x3a1a3a, spine: 0x4a1e52, tip: 0x8a5a9a, base: 0x2a1030, under: 0x6a5a48 } }), 'forage_strongylocentrotus_nudus', 6, 0.12);
      case 'heliocidaris_crassispina': return S((k) => urchinFrom({ art: 'forage_heliocidaris_crassispina', R: 2.75 * k, spL: 1.6 * k, spR: 0.12 * k, n: 80, col: { test: 0x3a2a30, spine: 0x5a3a40, tip: 0xc8a8a0, base: 0x2a1a20, under: 0x6a5a48 } }), 'forage_heliocidaris_crassispina', 5.5, 0.11);
      case 'stichopus_japonicus': return S((k) => cucumberFrom({ art: 'forage_stichopus_japonicus', len: 17 * k, bump: 1.0 * k, col: { sole: 0xc8a878, back: 0x6a5030, tent: 0xd8c8a0 } }), 'forage_stichopus_japonicus', 17, 0.3);
      case 'mytilus_coruscus': return S((k) => bivalveFrom({ art: 'forage_mytilus_coruscus', len: 8 * k, top: 0.16, bot: 0.16, hinge: 'end', gape: 0.12, byssus: true, rough: 0, col: { shell: 0x2a2228, inner: 0x7a8aa0, meat: 0xe8a050, mantleEdge: 0x4a3020, byssus: 0x6a5030 } }), 'forage_mytilus_coruscus', 8, 0.2);
      case 'oyster_gigas': return S((k) => bivalveFrom({ art: 'forage_oyster_gigas', len: 9 * k, top: 0.07, bot: 0.2, hinge: 'end', gape: 0.08, rough: 0.03, col: { shell: 0xa8a098, inner: 0xe8e4dc, meat: 0xd8d0b8, mantleEdge: 0x3a3a3a } }), 'forage_oyster_gigas', 7, 0.18);
      case 'clam_varicosa': return S((k) => bivalveFrom({ art: 'forage_clam_varicosa', len: 3.7 * k, top: 0.17, bot: 0.17, hinge: 'side', gape: 0.1, siphon: true, foot: true, rough: 0, col: { shell: 0xc8b898, inner: 0xf0ece0, meat: 0xe8d0b0, mantleEdge: 0xb89878, siphon: 0xe0c8a0, siphonTip: 0x5a4030 } }), 'forage_clam_varicosa', 3.7, 0.09);
      case 'capitulum_mitella': return S((k) => gooseFrom({ len: 4 * k, col: { scale: 0x5a5438, scaleLite: 0x7a7450, collar: 0xd8d0b8, plate: 0xe0dccc, plateLine: 0xa8a490, plateTip: 0xf4f0e4, cirri: 0x3a2a20 } }), 'forage_capitulum_mitella', 4, 0.1);
      case 'perinereis_aibuhitensis': return S((k) => wormFrom({ len: 13 * k, r: 0.35 * k, ring: 0.25 * k, prof: (s) => (s < 0.08 ? 0.6 + s * 5 : 1 - Math.max(0, s - 0.5) * 1.3), color: (s, y) => shade(s < 0.35 ? 0xb89a70 : 0x6aa04a, y < 0 ? 1.15 : 1), col: { para: 0xc85a4a, tent: 0xa88a60 } }), 'forage_perinereis_aibuhitensis', 13, 0.12);
      case 'marphysa_sanguinea': return S((k) => wormFrom({ len: 24 * k, r: 0.4 * k, ring: 0.28 * k, prof: (s) => (s < 0.06 ? 0.6 + s * 6 : 1 - Math.max(0, s - 0.6) * 1.2), color: (s, y) => shade(0xc84a5a, y < 0 ? 1.15 : 1), col: { para: 0xa82a3a, tent: 0xd87a7a } }), 'forage_marphysa_sanguinea', 24, 0.16);
      default: return null;
    }
    switch (id) {
      case 'conger_eel': return S((k) => eelFrom({ ...CONGER, len: 60 * k, maxR: 2.0 * k, finH: 0.8 * k, head: eelHead(0x101010, false) }), 'fish_conger_eel', 60, 0.5);
      case 'pike_conger': return S((k) => eelFrom({ ...PIKE, len: 70 * k, maxR: 1.9 * k, finH: 0.8 * k, head: eelHead(0x101010, false) }), 'fish_pike_conger', 70, 0.55);
      case 'hagfish': return S((k) => eelFrom({ ...HAG, len: 45 * k, maxR: 1.9 * k, finH: 0.6 * k, head: eelHead(0, true) }), 'fish_hagfish', 45, 0.4);
      case 'giant_octopus': return S((k) => octoFrom({ ...BIGOCTO, mantle: 28 * k }), 'fish_giant_octopus', 28, 1.3);
      case 'cuttlefish': return S((k) => buildCuttle(16 * k), 'fish_cuttlefish', 16, 0.32);
      default: {
        const sw = SWIM[FISH_SWIM[id] ?? 'subcarangiform'];
        return S((k, spec, art) => fishFrom({ id, art, len: 30 * k, stain: spec.stain ?? 0, ...sw }), 'fish_' + id, 30, 0.42);
      }
    }
  }
  function scaleSnail(S, k) { return { ...S, R0: S.R0 * k, r0: S.r0 * k, HS: S.HS * k }; }

  /**
   * 한 마리를 빚는다. sizeCm = 그 생물 크기(등딱지 폭 · 몸길이 · 몸통 — 종마다 기준이 다르다).
   * @param {{ id: string, isFish?: boolean, sizeCm?: number, sex?: 'M'|'F', berried?: boolean, artKey?: string, stepHz?: number, stain?: number }} spec  stain = 넙치류 배가 얼룩진 몫(0 ~ 1)
   */
  function build(spec) {
    const R = recipe(spec.id, !!spec.isFish);
    if (!R) return null;
    const art = spec.artKey ?? R.art;
    const k = clamp((spec.sizeCm ?? R.base) / R.base, 0.3, 3);
    if (spec.isFish && FLAT_EYES[spec.id]?.right) HEAD_RIGHT.add(art);
    PAL = makePalette(art);
    // 넙치류 — 눈 없는 면의 흰빛 · 눈빛은 도감 그림에 없다. 넣지 않으면 가장 가까운 갈색으로 붙는다
    if (PAL && spec.isFish && FLAT_EYES[spec.id]) PAL.push([180, 162, 132], [124, 102, 74], [230, 226, 216], [207, 201, 186], [12, 10, 8], [216, 192, 112]);
    VS = R.fit * k;
    let c = null;
    try { c = R.make(k, spec, art); } finally { PAL = null; }
    if (!c) return null;
    c.root.scale.setScalar(0.01);   // cm → m
    c.id = spec.id;
    // 409(2) 12fps 끊어 움직임(사용자 결정) — 자세는 1초에 stepHz번만 바꾼다(그 사이 부른 몫의 dt는 모아 넘긴다).
    // 칸이 화면 1px 안팎인 작업 창(통발 · 놀이판)에서 매 틀 조금씩 움직이면 고르는 칸이 바뀌어 반짝였다. 1인칭은 0(매 틀)
    const hz = spec.stepHz ?? 12;
    if (hz > 0) {
      const raw = c.anim.bind(c);
      let lastTk = null, acc = 0;
      c.anim = (t, M, dt) => {
        if (c.record && M) c.record(M);
        acc += dt || 0;
        const tk = Math.floor(t * hz);
        if (tk === lastTk) return;
        lastTk = tk;
        const d = Math.min(0.25, acc || 1 / hz); acc = 0;
        raw(tk / hz, M, d);
      };
    }
    return c;
  }
  return { build, has: (id, isFish) => !!recipe(id, !!isFish) };
}
