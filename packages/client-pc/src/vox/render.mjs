// 346 시안 — 복셀 인형 굽기 세 방식
//  A = 복셀 + 굽기 + 다듬기(3D 법선 명암 · 부위 색 테두리 · 걸치는 곳 선 · 눈 도장)
//  B = 차 · 배와 같은 층 쌓기(위에서 본 단면을 층마다 올려 찍기 · 면 색 · 한 색 테두리 · 눈은 칸에 칠함)
//  C = 복셀은 자세 · 각도 밑그림만 → 부위 덩어리마다 2D 도트 규칙(왼쪽 위 밝은 테 · 오른쪽 아래 그늘 테)으로 다시 칠함
import { MAT, GRID } from './model.mjs';

export const CELL = 64, GX = 32, GY = 59;
const PITCH = (20 * Math.PI) / 180, CP = Math.cos(PITCH), SP = Math.sin(PITCH);

// ── 색 · 색상 이동(hue shifting) 명암 단계 ──
function rgb2hsl(c) {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
}
const towards = (h, target, deg) => { let d = ((target - h + 540) % 360) - 180; return h + Math.sign(d) * Math.min(Math.abs(d), deg); };
/** [테두리, 그늘, 기본, 밝음] */
export function ramp(base, shift = true) {
  const [h, s, l] = rgb2hsl(base);
  const lo = (dl, ds, dh) => hsl2rgb(shift ? towards(h, 255, dh) : h, s + (shift ? ds : 0), l + dl);
  const lightH = shift ? towards(h, 48, 10) : h;
  return [lo(-Math.min(0.5, l * 0.7), 0.12, 24), lo(-0.15, 0.08, 14), base, hsl2rgb(lightH, s - 0.02, Math.min(0.95, l + 0.12))];
}
export function looksRamps(look, shift = true) {
  const r = {};
  r[MAT.skin] = ramp(look.skin, shift);
  r[MAT.earIn] = ramp(mix(look.skin, 0x8a4a48, 0.28), shift);
  r[MAT.hair] = ramp(look.hair, shift);
  r[MAT.shirt] = ramp(look.shirt, shift);
  r[MAT.pants] = ramp(look.pants, shift);
  r[MAT.shoe] = ramp(look.shoe, shift);
  r[MAT.sole] = ramp(look.sole, shift);
  r[MAT.eye] = ramp(0x231a22, shift);
  r[MAT.hat] = ramp(look.hatColor, shift);
  r[MAT.hatband] = ramp(look.tieColor ?? 0xb5332a, shift);   // 349 — 머리끈
  // 351 ② 옷 · 장비
  r[MAT.outer] = ramp(look.outerColor ?? 0x4f6b4a, shift);
  r[MAT.glove] = ramp(look.gloveColor ?? 0xd8d2c0, shift);
  r[MAT.pack] = ramp(look.packColor ?? 0x6a4b33, shift);
  r[MAT.held] = ramp(0x2f3440, shift);
  r[MAT.held2] = ramp(0xaeb4bd, shift);
  r[MAT.held3] = ramp(0x55623f, shift);
  r[MAT.held4] = ramp(0x3f6fb0, shift);
  r[MAT.beard] = ramp(look.beardColor ?? look.hair, shift);   // 359
  r[MAT.stripe] = ramp(look.hatStripe ?? 0xb5332a, shift);
  r[MAT.glass] = ramp(0xd6e4ea, shift);   // 359(2) 투명 비닐 우산 — 뒤를 비쳐 섞는다(renderA)
  r[MAT.rib] = ramp(0x5f656e, shift);   // 359(5) 우산 대 — 짙은 쇠(흰 옷 위에서도 읽히게)
  r[MAT.trim] = ramp(look.outerTrim ?? 0xd8c08a, shift);   // 359(2) 어깨 배색
  r[MAT.reflect] = ramp(0xd9dee4, shift);
  r[MAT.bike] = ramp(0xc8413a, shift); r[MAT.tire] = ramp(0x2a2c33, shift);   // 409(9) 자전거
  r[MAT.umb] = ramp(look.umbColor ?? 0x2a2b2e, shift);   // 359(2) 주인공 우산 갓                  // 반사띠     // 우산 살 · 대
  return r;
}

// ── 방향(8) — 아래 0 · 오른쪽 90 · 위 180 · 왼쪽 270 ──
export const DIRS = [['down', 0], ['downright', 45], ['right', 90], ['upright', 135], ['up', 180], ['upleft', 225], ['left', 270], ['downleft', 315]];

/** 광선 쏘기 — 화면 칸마다 처음 닿는 복셀 */
export function raycast(vg, yawDeg, headOver = true, gy = GY) {   // 359(2) gy — 위로 늘린 칸(우산)은 발 줄을 내려 위쪽 줄을 쏜다
  const part = vg.part;
  const a = (yawDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const N = CELL * CELL;
  const hit = new Int32Array(N).fill(-1), depth = new Float32Array(N).fill(1e9), hit2 = new Int32Array(N).fill(-1);
  const { x0, y0, z0, w, d, h, mat } = vg;
  for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
    const sx = u + 0.5 - GX, sy = v + 0.5 - gy;
    const dmin = -40;
    let Y = sy * SP - dmin * CP, Z = -sy * CP - dmin * SP;
    for (let t = 0; t < 90; t += 0.2) {
      const Yv = Y - t * CP, Zv = Z - t * SP;
      if (Zv < -0.5) break;
      // 화면 X · 깊이 Y → 모형(돌린 각도 되돌리기): X = x cos + y sin · Y = -x sin + y cos
      const mx = sx * ca - Yv * sa, my = sx * sa + Yv * ca;
      const ix = Math.floor(mx - x0), iy = Math.floor(my - y0), iz = Math.floor(Zv - z0);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= w || iy >= d || iz >= h) continue;
      const i = (iz * d + iy) * w + ix;
      if (mat[i] === MAT.glass && hit[v * CELL + u] < 0) {
        // 359(2) 투명 비닐 — 처음 닿은 비닐 칸을 적고 그 뒤의 첫 칸(머리 · 몸)을 더 찾는다(renderA가 섞는다)
        hit[v * CELL + u] = i; depth[v * CELL + u] = t;
        continue;
      }
      if (mat[i] === MAT.glass) continue;
      if (mat[i] && hit[v * CELL + u] >= 0 && mat[hit[v * CELL + u]] === MAT.glass) { hit2[v * CELL + u] = i; break; }
      if (mat[i]) {
        hit[v * CELL + u] = i; depth[v * CELL + u] = t;
        // 346(13) 머리가 몸 위 — 처음 닿은 칸이 몸통(목 · 가슴)이면 2.6칸 더 들어가 보고, 그 안에 머리(얼굴 살)가 있으면 머리를 보인다.
        //   걸을 때 몸이 3° 숙으면 가슴이 턱 끝을 가려 턱이 뭉툭하게 잘리고 목과 이어져 늘어나 보였다(서 있을 때는 턱 끝이 겨우 보인다)
        if (part && part[i] === 'torso' && headOver) {
          for (let t2 = t + 0.2; t2 < t + 2.6; t2 += 0.2) {
            const Y2 = Y - t2 * CP, Z2 = Z - t2 * SP, mx2 = sx * ca - Y2 * sa, my2 = sx * sa + Y2 * ca;
            const jx = Math.floor(mx2 - x0), jy = Math.floor(my2 - y0), jz = Math.floor(Z2 - z0);
            if (jx < 0 || jy < 0 || jz < 0 || jx >= w || jy >= d || jz >= h) continue;
            const j = (jz * d + jy) * w + jx;
            if (mat[j] && part[j] === 'head') { hit[v * CELL + u] = j; depth[v * CELL + u] = t2; break; }
          }
        }
        break;
      }
    }
  }
  return { hit, depth, ca, sa, hit2 };
}

const SENT_MATS = new Set([MAT.shirt, MAT.pants, MAT.shoe, MAT.hat, MAT.outer, MAT.glove, MAT.pack]);
const LIGHT = (() => { const l = [-0.62, 0.5, 0.62]; const n = Math.hypot(...l); return l.map((x) => x / n); })();
const viewN = (vg, i, ca, sa) => { const nx = vg.nrm[i * 3], ny = vg.nrm[i * 3 + 1], nz = vg.nrm[i * 3 + 2]; return [nx * ca + ny * sa, -nx * sa + ny * ca, nz]; };
const limbOf = (p) => (p === 'armL' || p === 'armR' || p === 'legL' || p === 'legR' || p === 'footL' || p === 'footR' ? p.replace('foot', 'leg') : p);
const sameGroup = (a, b) => {
  if (a === b) return true;
  const la = limbOf(a), lb = limbOf(b);
  if (la === lb) return true;
  const hh = (x) => x === 'head' || x === 'hair' || x === 'beard' || x === 'hat' || x === 'ear';
  return hh(a) && hh(b);
};

/** 바깥 테두리 — 빈 칸 중 채워진 이웃이 있으면 그 이웃 재질의 가장 어두운 색(가장 가까운 이웃) */
function outline(out, matOf, depth, ramps, single) {
  const N = CELL;
  const add = [];
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const i = v * N + u;
    if (out[i] >= 0) continue;
    let best = -1, bd = 1e9;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = u + du, y = v + dv;
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const j = y * N + x;
      if (out[j] >= 0 && matOf[j] && depth[j] < bd) { bd = depth[j]; best = j; }
    }
    if (best >= 0) add.push([i, single !== undefined ? single : ramps[matOf[best]][0]]);
  }
  for (const [i, c] of add) out[i] = c;
}

/** 눈 · 볼 홍조 도장 */
function stampEyes(out, built, rc, vg, look, ramps, eyeStyle) {
  const { ca, sa, depth, hit } = rc;
  const pts = [];
  for (const e of built.eyes) {
    const X = e.p[0] * ca + e.p[1] * sa, Y = -e.p[0] * sa + e.p[1] * ca, Z = e.p[2];
    const nY = -e.n[0] * sa + e.n[1] * ca, nX = e.n[0] * ca + e.n[1] * sa;
    if (nY < 0.05) continue;
    let u = Math.floor(X + GX), v = Math.floor(-Z * CP + Y * SP + GY);
    if (u < 2 || v < 2 || u >= CELL - 3 || v >= CELL - 3) continue;
    // 옆모습에서는 눈이 얼굴 가장자리에 걸린다 — 한 칸 안쪽(뒤통수 쪽)의 피부 칸으로 당긴다
    const isHead = (uu, vv) => { const h = hit[vv * CELL + uu]; return h >= 0 && vg.part[h] === 'head'; };
    if (!isHead(u, v)) {
      const back = nX > 0 ? -1 : 1;
      if (Math.abs(nX) > 0.5 && isHead(u + back, v)) u += back;
      else if (Math.abs(nX) > 0.5 && isHead(u + 2 * back, v)) u += 2 * back;
      else continue;
    }
    pts.push({ u, v, s: e.s, nX, nY, prof: Math.abs(nX) > 0.62 });
  }
  const skin = ramps[MAT.skin];
  const dark = 0x2a1d26, hl = 0xf4f0e6, lash = 0x2a1d26;
  const iris = look.eye, irisD = ramp(look.eye)[0];
  const blush = mix(skin[2], 0xe0606a, 0.42);
  const put = (u, v, c) => { if (u >= 0 && v >= 0 && u < CELL && v < CELL && out[v * CELL + u] >= 0) out[v * CELL + u] = c; };
  const prof = pts.length === 1 && pts[0].prof;
  for (const p of pts) {
    // 화면에서 바깥쪽(왼눈은 왼쪽)
    const outSide = pts.length === 2 ? (p.u === Math.min(pts[0].u, pts[1].u) ? -1 : 1) : (p.nX < 0 ? -1 : 1);
    const fwd = p.nX < 0 ? -1 : 1;   // 옆모습에서 얼굴 앞쪽(화면)
    if (prof) {
      // 얼굴 앞 가장자리에서 한 칸 들인다(가장자리에 붙으면 테두리와 붙어 눈이 사라진다)
      let k = 0;
      while (k < 3 && p.u + fwd * (k + 1) < CELL && out[p.v * CELL + p.u + fwd * (k + 1)] >= 0 && rc.hit[p.v * CELL + p.u + fwd * (k + 1)] >= 0) k++;
      if (k < 1) p.u -= fwd * (1 - k);
    }
    if (eyeStyle === 'dot') {
      if (prof) { put(p.u, p.v - 1, dark); put(p.u, p.v, dark); }
      else { put(p.u, p.v - 1, hl); put(p.u + 1, p.v - 1, dark); put(p.u, p.v, dark); put(p.u + 1, p.v, dark); if (outSide < 0) { put(p.u, p.v - 1, dark); put(p.u + 1, p.v - 1, hl); } }
    } else {
      // 흰자 + 색 눈동자 · 윗눈꺼풀 선
      if (prof) {
        const x = p.u;
        put(x, p.v - 2, lash); put(x - fwd, p.v - 2, lash);
        put(x, p.v - 1, iris); put(x, p.v, irisD); put(x - fwd, p.v - 1, hl); put(x - fwd, p.v, hl);
      } else {
        const x0 = outSide < 0 ? p.u - 1 : p.u;   // 3칸: 바깥 흰자 · 눈동자 둘
        const cols = outSide < 0 ? [x0, x0 + 1, x0 + 2] : [x0 + 1, x0, x0 - 1];   // [흰자, 눈동자 밝음쪽, 눈동자 안쪽]
        for (const x of [x0 - (outSide < 0 ? 0 : 2), x0 - (outSide < 0 ? 0 : 2) + 1, x0 - (outSide < 0 ? 0 : 2) + 2]) put(x, p.v - 2, lash);
        put(cols[0], p.v - 1, hl); put(cols[0], p.v, hl);
        put(cols[1], p.v - 1, iris); put(cols[1], p.v, irisD);
        put(cols[2], p.v - 1, dark); put(cols[2], p.v, irisD);
      }
    }
    if (look.glasses) {
      const fr = 0x3a3440;
      if (!prof) {
        const a0 = eyeStyle === 'dot' ? p.u - 1 : (outSide < 0 ? p.u - 2 : p.u - 2), a1 = a0 + (eyeStyle === 'dot' ? 3 : 4);
        for (let x = a0; x <= a1; x++) { put(x, p.v - (eyeStyle === 'dot' ? 2 : 3), fr); put(x, p.v + 1, fr); }
        for (let y = p.v - 2; y <= p.v; y++) { put(a0, y, fr); put(a1, y, fr); }
      } else { for (let x = p.u - 1; x <= p.u + 1; x++) { put(x, p.v - 2, fr); put(x, p.v + 1, fr); } put(p.u - fwd * 2, p.v - 1, fr); put(p.u - fwd * 3, p.v - 1, fr); }
    }
    if (!prof) put(p.u + outSide * (eyeStyle === 'dot' ? 1 : 1) + (outSide > 0 ? 1 : 0), p.v + 2, blush);
    else put(p.u - fwd, p.v + 2, blush);
  }
}
export function mix(a, b, t) {
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t, g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t, bl = (a & 255) * (1 - t) + (b & 255) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

/** 346(5) 머리 영역 색(model REGIONS 순서) */
export const REGION_COLORS = [0, 0xf2c230, 0x3d7fd9, 0x3cb46e, 0xe0453a, 0xe86fb0, 0x8a5cd6, 0x1fb5b0, 0x1c1c24, 0x8a8f99];
/** A — 복셀 + 3D 법선 명암 + 다듬기 */
export function renderA(vg, built, look, yaw, opt = {}) {
  const ramps = looksRamps(look, opt.shift !== false);
  const rc = opt.rc ?? raycast(vg, yaw);   // 시뮬레이터는 광선 결과를 재사용한다(얼굴만 바뀌면 다시 쏘지 않는다)
  const N = CELL * CELL, out = new Int32Array(N).fill(-1), matOf = new Uint8Array(N), tone = new Int8Array(N), semi = [];
  for (let i = 0; i < N; i++) {
    const h = rc.hit[i];
    if (h < 0) continue;
    const m = vg.mat[h];
    const n = viewN(vg, h, rc.ca, rc.sa);
    let lv = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
    // 아래를 보는 면(턱 밑 · 소매 밑)은 한 단 더 그늘
    if (n[2] < -0.55) lv -= 0.35;
    // 피부는 그늘을 아껴 쓴다 — 얼굴 대부분이 기본색이어야 눈 · 입이 읽힌다
    const t = m === MAT.skin ? (lv > 0.5 ? 3 : lv > -0.32 ? 2 : 1) : lv > 0.52 ? 3 : lv > -0.02 ? 2 : 1;
    tone[i] = t; matOf[i] = m;
    out[i] = ramps[m][t];
    // 359(2) 투명 비닐 — 뒤에 보이는 칸(머리카락 · 얼굴 · 몸)의 색을 비닐 색과 섞는다(반투명 · 가장자리는 테가 따로 선다)
    const h2 = rc.hit2 ? rc.hit2[i] : -1;
    // 옷 색 자리(나중에 팔레트로 바꾸는 표시 색)는 섞으면 바꿀 수 없어 비닐 색만 둔다
    if (m === MAT.glass && h2 < 0) semi.push(i);   // 뒤가 빈 비닐 = 땅이 비쳐 보이게(반투명 픽셀)
    if (m === MAT.glass && h2 >= 0 && !SENT_MATS.has(vg.mat[h2])) {
      const m2 = vg.mat[h2], n2 = viewN(vg, h2, rc.ca, rc.sa);
      const l2 = n2[0] * LIGHT[0] + n2[1] * LIGHT[1] + n2[2] * LIGHT[2];
      const t2 = l2 > 0.52 ? 3 : l2 > -0.02 ? 2 : 1;
      out[i] = mix(ramps[m2][t2], ramps[m][t], 0.5);
    }
  }
  // 턱 아래 그늘 한 줄 — 머리(피부) 바로 아래가 몸통이면 몸통 칸을 그늘로
  for (let v = 1; v < CELL; v++) for (let u = 0; u < CELL; u++) {
    const i = v * CELL + u, up = i - CELL;
    if (rc.hit[i] >= 0 && rc.hit[up] >= 0 && vg.part[rc.hit[up]] === 'head' && (vg.part[rc.hit[i]] === 'torso' || vg.part[rc.hit[i]] === 'neck')) out[i] = ramps[matOf[i]][1];
  }
  // 걸치는 곳만 선(selout) — 다른 부위가 2칸 넘게 앞에 있으면 뒤쪽 칸을 그 색의 짙은 색으로
  const selout = [];
  for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
    const i = v * CELL + u, h = rc.hit[i];
    if (h < 0) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = u + du, y = v + dv;
      if (x < 0 || y < 0 || x >= CELL || y >= CELL) continue;
      const j = y * CELL + x, h2 = rc.hit[j];
      if (h2 < 0) continue;
      if (sameGroup(vg.part[h], vg.part[h2])) continue;
      // 346(13) 턱 밑선 — 머리 바로 아래가 몸(목 · 몸통 · 팔)이면 깊이 차와 상관없이 선을 긋는다.
      //   걸을 때 몸이 내려앉는 장면(걷기 0 · 3)에서는 턱 밑에 보이는 칸이 가슴이 아니라 목 앞면이 되어 깊이 차가 0.4칸뿐이라 선이 빠지고, 턱이 목으로 늘어나 보였다
      const chinLine = dv === -1 && vg.part[h2] === 'head' && vg.part[h] !== 'hair' && vg.part[h] !== 'beard' && vg.part[h] !== 'ear' && vg.part[h] !== 'hat';
      if (chinLine || rc.depth[j] < rc.depth[i] - 2.2) {
        // 346(5) hairEdge = shade — 머리카락이 이마 · 귀 위에 걸치는 곳은 짙은 테두리 대신 피부 그늘 한 단
        const hp = vg.part[h], hq = vg.part[h2];
        const soft = opt.hairEdge === 'shade' && ((hp === 'head' && hq === 'hair') || (hp === 'hair' && hq === 'head'));
        selout.push([i, soft ? 1 : 0]); break;
      }
    }
  }
  for (const [i, t] of selout) out[i] = ramps[matOf[i]][t];
  for (let v = 1; v < CELL - 1; v++) for (let u = 1; u < CELL - 1; u++) {
    const i = v * CELL + u, h = rc.hit[i];
    if (h < 0 || vg.part[h] !== 'ear' || vg.mat[h] !== MAT.skin) continue;
    // 귀 둘레 — 귀가 아닌 이웃(머리 · 머리카락 · 빈칸)과 맞닿은 귀 칸은 한 단 짙게: 귓바퀴 테 + 가운데 짙은 귓구멍 둘레로 「C」가 읽힌다
    if ([i - 1, i + 1, i - CELL, i + CELL].some((j) => rc.hit[j] < 0 || vg.part[rc.hit[j]] !== 'ear')) out[i] = ramps[MAT.skin][1];
  }
  // 얼굴 도장 — face가 있으면 새 도장만, 없으면 1차 눈 도장(옛 시안). ⚠ 5차에 이 사슬이 끊겨 두 도장이 겹쳐 찍혔다(7차에 고침)
  if (opt.face) stampFace(out, built, rc, vg, look, ramps, opt.face);
  else if (opt.eyes !== false) stampEyes(out, built, rc, vg, look, ramps, opt.eyeStyle ?? 'dot');
  if (opt.regions && vg.reg) {
    // 346(5) 머리 영역 색 — 이마 · 뒤통수 · 눈 · 코 · 입 · 턱 · 목 · 귀 · 중심선 · 머리카락
    for (let i = 0; i < N; i++) { const h = rc.hit[i]; if (h < 0 || out[i] < 0) continue; const r = vg.reg[h]; if (r) out[i] = r === 8 ? 0x1c1c24 : mix(out[i], REGION_COLORS[r], 0.62); }
  }
  const filled0 = opt.face && opt.face.stamp ? Uint8Array.from(out, (c) => (c >= 0 ? 1 : 0)) : null;
  outline(out, matOf, rc.depth, ramps);
  if (filled0) {
    // 346(11) 도장 뒤 테두리 잇기 — 걸을 때 몸이 기울어 실루엣이 1칸 움직이면 깎기 · 살 칸이 테두리 없이 바탕과 닿았다
    const isLine = Uint8Array.from(out, (c, i) => (c >= 0 && !filled0[i] ? 1 : 0));
    const sr = applyStamp(out, built, rc, look, ramps, { ...opt.face, __vg: vg }, isLine);
    // 346(12) 윤곽선이 둘이면 찍은 테두리를 따른다 — 모양이 만든 테두리 칸이 찍은 살 테두리(O) 8방 이웃이면:
    //   살(테두리 아닌 칸)과 닿지 않으면 지우고, 살과 닿되 바탕과 닿지 않으면 살로 메운다. 바탕과 살 사이 실루엣 칸은 둔다
    if (sr && sr.stampedO.size && !opt.noClean) {
      const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], N4 = N8.slice(0, 4);
      const ok = (x, y) => x >= 0 && y >= 0 && x < CELL && y < CELL;
      const fix = [];
      for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
        const i = v * CELL + u; if (!isLine[i] || sr.stamped.has(i) || out[i] < 0) continue;
        if (!N8.some(([du, dv]) => ok(u + du, v + dv) && sr.stampedO.has((v + dv) * CELL + u + du))) continue;
        let skin = -1, empty = false;
        for (const [du, dv] of N4) { const x = u + du, y = v + dv; if (!ok(x, y)) { empty = true; continue; } const j = y * CELL + x; if (out[j] < 0) empty = true; else if (!isLine[j]) skin = out[j]; }
        if (skin < 0) fix.push([i, -1]); else if (!empty) fix.push([i, skin]);
      }
      for (const [i, c] of fix) { out[i] = c; isLine[i] = 0; }
    }
    if (!opt.noCover) coverEdges(out, rc, vg, ramps, sr, look);
    const add = [];
    if (!opt.noRepair) for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
      const i = v * CELL + u; if (out[i] >= 0) continue;
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = u + du, y = v + dv; if (x < 0 || y < 0 || x >= CELL || y >= CELL) continue;
        const j = y * CELL + x; if (out[j] < 0 || isLine[j]) continue;
        add.push([i, ramps[matOf[j] || MAT.skin][0]]); break;
      }
    }
    for (const [i, c] of add) out[i] = c;
  }
  return finish(out, opt.palette, semi.length ? (() => { const g = ramps[MAT.glass]; const set = new Set(g); return semi.filter((i) => set.has(out[i])); })() : null);
}

/** 346(8 · 10) 직접 찍은 도장 — 방향 고르기. 315°는 오른쪽 아래의 거울 · 270°는 오른쪽 옆의 거울 · face.sideAuto면 옆은 자동 눈 */
function stampView(face, rc) {
  if (!face.stamp) return null;
  const yawDeg = ((Math.round(Math.atan2(rc.sa, rc.ca) * 180 / Math.PI) % 360) + 360) % 360;
  const ownL = face.stamp.ownQuarterL && face.stamp.quarterL;
  const vk = { 0: 'front', 45: 'quarter', 90: 'side', 270: 'side', 315: ownL ? 'quarterL' : 'quarter' }[yawDeg];
  const st = vk && face.stamp[vk];
  if (!st || (vk === 'side' && face.sideAuto)) return null;
  const mirror = yawDeg === 270 || (yawDeg === 315 && !ownL);
  return { st, vk, mirror, yaw: yawDeg };
}
/** 도장 찍기 — 테두리까지 다 그린 그림 위에 편집기와 똑같이 덮어쓴다(편집기에서 본 그대로)
 *  글자: L 눈꺼풀 · P/p 눈동자 짙게/밝게 · W 흰자 · H 빛 · B 눈썹 · K 홍조 · S/s/d 피부 밝음/기본/그늘 · O 살 테두리 · X 깎기(투명) */
const EYE_CH = new Set(['L', 'P', 'p', 'W', 'H', 'B', 'K']);
/** 346(12) 도장 칸마다 부위와 화면 이동량 — 사용자가 칠한 부위(n 코 · m 입 · c 턱)가 있으면 그대로, 없으면 가장 가까운 줄로 짐작(11차 방식)
 *  칠하지 않은 칸 · 눈 글자는 눈과 함께(이동 0). yaw = 실제 방향(거울 방향이면 이동의 가로 부호가 저절로 뒤집힌다) */
export function stampParts(built, face, vk, yaw) {
  const a = (yaw * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const scr = (v) => [v[0] * ca + v[1] * sa, -v[2] * CP + (-v[0] * sa + v[1] * ca) * SP];
  const feats = built.stampFeat && !face.noShift ? Object.keys(built.stampFeat).map((k) => ({ k, row: scr(built.stampFeat[k])[1], sh: scr(built.stampShift[k]).map(Math.round) })) : [];
  const byK = Object.fromEntries(feats.map((q) => [q.k, q]));
  const labels = face.partMask && face.partMask[vk];
  const lab = labels ? new Map(labels.map(([x, y, c]) => [`${x},${y}`, { n: 'nose', m: 'mouth', c: 'chin' }[c]])) : null;
  return (dx, dy, ch) => {
    if (EYE_CH.has(ch)) return { part: ch === 'K' ? null : 'eye', sh: [0, 0] };
    if (!feats.length) return { part: null, sh: [0, 0] };
    if (lab) { const k = lab.get(`${dx},${dy}`); return k && byK[k] ? { part: k, sh: byK[k].sh } : { part: null, sh: [0, 0] }; }
    if (dy < -1) return { part: 'brow', sh: byK.brow.sh };
    let best = feats[0], bd = 1e9; for (const q of feats) { const d = Math.abs(q.row - dy); if (d < bd) { bd = d; best = q; } }
    return { part: best.k, sh: best.sh };
  };
}
/** 346(12) 막대가 부위끼리 부딪히게 하는지 — 기본 자리에서 2칸 안에 있던 다른 부위 두 칸이 겹치거나 앞뒤 · 위아래 차례가 뒤바뀌면 부딪힘.
 *  방향(정면 · 대각선 · 옆) 셋을 다 본다. 거울 방향은 같은 그림이라 따로 보지 않는다 */
export function stampPartsCheck(built, face) {
  const hits = [];
  for (const [vk, yaw] of [['front', 0], ['quarter', 45], ['side', 90]]) {
    const st = face.stamp && face.stamp[vk]; if (!st) continue;
    const of = stampParts(built, face, vk, yaw);
    const pts = [], seen = new Set();
    for (const [dx, dy, ch] of st) { const r = of(dx, dy, ch); seen.add(`${dx},${dy}`); if (r.part && ch !== 'X') pts.push({ dx, dy, part: r.part, x: dx + r.sh[0], y: dy + r.sh[1] }); }
    // 346(12) 칠한 부위 칸 가운데 찍은 칸이 아닌 곳(프로그램이 그린 코 · 입 · 턱 자리)도 그 부위와 함께 움직이는 자리로 본다 — 정면은 이것만으로 검사
    const names = { n: 'nose', m: 'mouth', c: 'chin' };
    for (const [dx, dy, c] of (face.partMask && face.partMask[vk]) || []) { if (seen.has(`${dx},${dy}`)) continue; const r = of(dx, dy, 'z'); const part = names[c]; const sh = r.part === part ? r.sh : [0, 0]; pts.push({ dx, dy, part, x: dx + sh[0], y: dy + sh[1] }); }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const p = pts[i], q = pts[j]; if (p.part === q.part) continue;
      if (Math.max(Math.abs(p.dx - q.dx), Math.abs(p.dy - q.dy)) > 2) continue;
      const bad = (p.x === q.x && p.y === q.y) || Math.sign(p.dx - q.dx) * Math.sign(p.x - q.x) < 0 || Math.sign(p.dy - q.dy) * Math.sign(p.y - q.y) < 0
        || (p.dx !== q.dx && p.x === q.x && p.dy === q.dy && p.y === q.y) || (p.dy !== q.dy && p.y === q.y && p.dx === q.dx && p.x === q.x);
      if (bad) hits.push({ vk, a: p.part, b: q.part });
    }
  }
  return { ok: hits.length === 0, hits };
}
function applyStamp(out, built, rc, look, ramps, face, isLine) {
  const sv = stampView(face, rc); if (!sv) return null;
  // 346(12) 거울 방향도 그 장면의 실제 눈 자리를 기준점으로(걷는 동안 고개가 돌면 머리가 좌우 대칭이 아니다)
  const [ax, ay] = eyeAnchor(built, sv.yaw);
  const of = stampParts(built, face, sv.vk, sv.yaw);
  const at = (dx, dy) => [sv.mirror ? ax - dx : ax + dx, ay + dy];
  // 머리카락 범위(346(11)) — h: 머리카락이 덮어도 되는 칸(그 칸의 살 도장은 머리카락 위에 찍지 않는다) · f: 얼굴 칸(머리카락이 오면 피부로)
  const mask = new Map();
  for (const [dx, dy, ch] of (face.hairMask && face.hairMask[sv.vk]) || []) { const [u, v] = at(dx, dy); if (u >= 0 && v >= 0 && u < CELL && v < CELL) mask.set(v * CELL + u, ch); }
  const isHair = (i) => { const h = rc.hit[i]; return h >= 0 && h < Infinity && face.__vg && face.__vg.part[h] === 'hair'; };
  // 359 수염 — 살 도장 · 홍조를 수염 위에 찍지 않는다(머리카락과 같다) · 얼굴 칸(f)이라고 피부로 바꾸지도 않는다
  const isBeard = (i) => { const h = rc.hit[i]; return h >= 0 && h < Infinity && face.__vg && face.__vg.part[h] === 'beard'; };
  const ir0 = ramp(look.eye), sk = ramps[MAT.skin];
  const C = { L: 0x2a1d26, P: ir0[1], p: mix(ir0[2], ir0[3], 0.6), W: 0xf4f0ea, H: 0xffffff, B: face.browColor ?? ramp(look.hair)[0], K: mix(sk[2], 0xe0606a, 0.42), S: sk[3], s: sk[2], d: sk[1], O: sk[0], X: -1 };
  const toSkin = new Set();
  for (const [i, ch] of mask) if (ch === 'f' && isHair(i) && out[i] >= 0) { out[i] = C.s; toSkin.add(i); }
  const stampedO = new Set(), stamped = new Set(), eyeCells = new Set();
  // 359 눈썹 — 도장에는 눈썹이 없다. 눈마다 윗눈꺼풀(L) 맨 윗줄에서 한 줄 띄워 그 폭만큼 긋는다(굵으면 바깥 끝 한 칸 더)
  //   머리카락(앞머리) · 모자가 덮은 칸에는 긋지 않는다
  const brows = [];
  if (face.browAuto) {
    const lids = sv.st.filter(([, , ch]) => ch === 'L').sort((a, b) => a[0] - b[0]);
    const groups = [];
    for (const c of lids) { const g = groups[groups.length - 1]; if (g && c[0] - g[g.length - 1][0] <= 2) g.push(c); else groups.push([c]); }
    for (const g of groups) {
      const t = Math.min(...g.map((c) => c[1]));
      const xs = [...new Set(g.filter((c) => c[1] === t).map((c) => c[0]))].sort((a, b) => a - b);
      if (xs.length === 1) xs.push(xs[0] + (g.some((c) => c[0] > xs[0]) ? 1 : -1));
      for (const x of xs) brows.push([x, t - 2, 'B']);
      if (face.browThick > 1) { const outer = Math.abs(xs[0]) > Math.abs(xs[xs.length - 1]) ? xs[0] : xs[xs.length - 1]; brows.push([outer, t - 1, 'B']); }
    }
  }
  for (const [dx, dy, ch] of [...sv.st, ...brows]) {
    if (ch === 'B' && brows.length) {
      const [u, v] = at(dx, dy); if (u < 0 || v < 0 || u >= CELL || v >= CELL) continue;
      const i = v * CELL + u, h = rc.hit[i];
      const bp = h >= 0 && face.__vg ? face.__vg.part[h] : null;
      if (out[i] < 0 || !(bp === 'head' || (face.browOver && bp === 'hair'))) continue;   // browOver — 앞머리 위에도(만화식)
      out[i] = C.B; stamped.add(i); if (isLine) isLine[i] = 0; continue;
    }
    if (ch === 'K' && face.blush === false) continue;
    if (!(ch in C)) continue;
    const { sh } = of(dx, dy, ch);
    const [u0, v] = at(dx, dy); const u = u0 + sh[0], vv = v + sh[1];
    if (u < 0 || vv < 0 || u >= CELL || vv >= CELL) continue;
    const i = vv * CELL + u;
    // 346(14) 살 도장은 머리카락 위에 찍지 않는다 — 얼굴 칸(f)만 예외(위에서 이미 피부로 바꿨다). 짧은 머리 위에서 찍은 뺨 칸이 긴 머리 위에 찍혀 귀처럼 보였다
    if (!EYE_CH.has(ch) && mask.get(i) !== 'f' && isHair(i)) continue;
    if ((!EYE_CH.has(ch) || ch === 'K') && isBeard(i)) continue;
    // 353 모자 위에는 살 · 눈꺼풀을 찍지 않는다(모자가 눈꺼풀을 덮어도 된다 — 사용자) · 눈동자 · 흰자만 모자 위로
    if (face.__vg && rc.hit[i] >= 0 && face.__vg.part[rc.hit[i]] === 'hat' && !(ch === 'P' || ch === 'p' || ch === 'W' || ch === 'H')) continue;
    out[i] = C[ch]; stamped.add(i); if (ch === 'O') stampedO.add(i);
    if (EYE_CH.has(ch) && ch !== 'K') eyeCells.add(i);
    if (isLine) isLine[i] = ch === 'O' ? 1 : 0;
  }
  return { stamped, stampedO, eyeCells, toSkin };
}

/** 353 덮는 것과 살의 경계 — 도장까지 찍은 뒤(사용자 「머리카락과 살의 경계 … 모자와 얼굴의 경계가 없어서 섞이고」)
 *  모자 · 머리카락 칸이 살(머리 피부 · 도장 칸)과 맞닿으면 덮는 쪽 칸을 그 색의 가장 짙은 색으로 — 살 칸은 건드리지 않는다.
 *  챙(캡 · 선캡 · 밀짚모자) 바로 아래 살 한 줄은 그늘, 그 줄이 눈이면 눈 색만 한 단 어둡게 */
function coverEdges(out, rc, vg, ramps, sr, look) {
  const part = (i) => { const h = rc.hit[i]; return h >= 0 ? vg.part[h] : null; };
  const eyes = sr ? sr.eyeCells : new Set(), stamped = sr ? sr.stamped : new Set(), toSkin = sr ? sr.toSkin : new Set();
  const cls = new Uint8Array(CELL * CELL);   // 0 없음 · 1 살 · 2 머리카락 · 3 모자
  for (let i = 0; i < cls.length; i++) {
    if (out[i] < 0) continue;
    const p = part(i), h = rc.hit[i];
    if (stamped.has(i) || toSkin.has(i)) cls[i] = 1;
    else if (p === 'hat') cls[i] = 3;
    else if (p === 'hair' && vg.mat[h] === MAT.hair) cls[i] = 2;
    else if (p === 'beard') cls[i] = 4;   // 359 수염 — 살과 맞닿은 칸은 수염의 짙은 색
    else if ((p === 'head' || p === 'ear') && vg.mat[h] === MAT.skin) cls[i] = 1;
  }
  const brim = look.hat === 'cap' || look.hat === 'visor' || look.hat === 'sun';
  const edge = [], shade = [];
  for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
    const i = v * CELL + u, c = cls[i];
    if (c === 2 || c === 3 || c === 4) {
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([du, dv]) => { const x = u + du, y = v + dv; return x >= 0 && y >= 0 && x < CELL && y < CELL && cls[y * CELL + x] === 1; });
      if (nb) edge.push([i, c === 3 ? MAT.hat : c === 4 ? MAT.beard : MAT.hair]);
    } else if (c === 1 && brim && v > 0 && cls[i - CELL] === 3) shade.push(i);
  }
  for (const i of shade) out[i] = eyes.has(i) ? mix(out[i], 0x000000, 0.22) : ramps[MAT.skin][1];
  for (const [i, m] of edge) out[i] = ramps[m][0];
}

/** C — 복셀은 밑그림만 · 부위 덩어리마다 2D 규칙으로 다시 칠하기 */
export function renderC(vg, built, look, yaw, opt = {}) {
  const ramps = looksRamps(look, opt.shift !== false);
  const rc = raycast(vg, yaw);
  const N = CELL * CELL, out = new Int32Array(N).fill(-1), matOf = new Uint8Array(N);
  const key = new Int32Array(N).fill(-1);   // 덩어리 = 부위 + 재질
  const keyIds = {};
  for (let i = 0; i < N; i++) {
    const h = rc.hit[i];
    if (h < 0) continue;
    const k = `${limbOf(vg.part[h])}|${vg.mat[h]}`;
    keyIds[k] ??= Object.keys(keyIds).length;
    key[i] = keyIds[k]; matOf[i] = vg.mat[h];
  }
  const inK = (u, v, k) => u >= 0 && v >= 0 && u < CELL && v < CELL && key[v * CELL + u] === k;
  for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
    const i = v * CELL + u, k = key[i];
    if (k < 0) continue;
    const r = ramps[matOf[i]];
    // 왼쪽 위 한 칸 밖이 덩어리 밖 → 밝은 테 · 오른쪽 아래 두 칸 안에 끝 → 그늘
    const lit = !inK(u - 1, v, k) && inK(u + 1, v, k) || !inK(u, v - 1, k) && !inK(u - 1, v - 1, k);
    const shade = !inK(u + 1, v, k) || !inK(u, v + 1, k) || !inK(u + 2, v + 1, k) || !inK(u + 1, v + 2, k);
    out[i] = shade ? r[1] : lit ? r[3] : r[2];
  }
  // 외톨이 칸 정리 — 위아래 · 좌우가 모두 다른 색이면 이웃 다수 색으로
  const fix = [];
  for (let v = 1; v < CELL - 1; v++) for (let u = 1; u < CELL - 1; u++) {
    const i = v * CELL + u;
    if (out[i] < 0) continue;
    const nb = [out[i - 1], out[i + 1], out[i - CELL], out[i + CELL]];
    if (nb.every((c) => c !== out[i] && c >= 0)) {
      const cnt = {}; for (const c of nb) cnt[c] = (cnt[c] ?? 0) + 1;
      fix.push([i, +Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]]);
    }
  }
  for (const [i, c] of fix) out[i] = c;
  // 덩어리 사이 — 앞에 걸친 부위만 선(A와 같은 규칙)
  for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) {
    const i = v * CELL + u, h = rc.hit[i];
    if (h < 0) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = u + du, y = v + dv;
      if (x < 0 || y < 0 || x >= CELL || y >= CELL) continue;
      const j = y * CELL + x, h2 = rc.hit[j];
      if (h2 < 0 || sameGroup(vg.part[h], vg.part[h2])) continue;
      if (rc.depth[j] < rc.depth[i] - 2.2) { out[i] = ramps[matOf[i]][0]; break; }
    }
  }
  if (opt.eyes !== false) stampEyes(out, built, rc, vg, look, ramps, opt.eyeStyle ?? 'dot');
  outline(out, matOf, rc.depth, ramps);
  return finish(out, opt.palette);
}

/** B — 차 · 배와 같은 층 쌓기(단면을 층마다 cos(20°)칸 올려 찍는다 · 면 색 · 한 색 테두리) */
export function renderB(vg, look, yaw, opt = {}) {
  const ramps = looksRamps(look, false);
  const a = (yaw * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const { x0, y0, z0, w, d, h, mat } = vg;
  const N = CELL * CELL, out = new Int32Array(N).fill(-1), matOf = new Uint8Array(N), dep = new Float32Array(N).fill(1e9);
  const get = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= w || y >= d || z >= h ? 0 : mat[(z * d + y) * w + x]);
  for (let z = 0; z < h; z++) {
    // 이 층의 단면을 돌려 찍는다 — 화면 칸마다 가장 가까운 모형 칸(번지지 않게)
    for (let vv = -8; vv < 8; vv++) for (let u = 0; u < CELL; u++) {
      const sx = u + 0.5 - GX;
      const Yv = (vv + 0.5) / SP;   // 단면 세로를 sin(20°) 비율로 눌러 찍는다(화면 한 줄 = 깊이 약 3칸)
      const mx = sx * ca - Yv * sa, my = sx * sa + Yv * ca;
      const ix = Math.floor(mx - x0), iy = Math.floor(my - y0);
      const m = get(ix, iy, z);
      if (!m) continue;
      const row = Math.floor(GY - (z + 0.5) * CP + vv + 0.5);
      if (row < 0 || row >= CELL) continue;
      const i = row * CELL + u;
      // 면 색 — 위가 비었으면 윗면(밝음), 아니면 벽: 화면 왼쪽을 보는 벽은 기본, 오른쪽 · 앞 벽은 그늘
      let t = 2;
      if (!get(ix, iy, z + 1)) t = 3;
      else {
        const nx = !get(ix - 1, iy, z) ? -1 : !get(ix + 1, iy, z) ? 1 : 0, ny = !get(ix, iy - 1, z) ? -1 : !get(ix, iy + 1, z) ? 1 : 0;
        const vx = nx * ca + ny * sa;
        t = vx > 0.3 ? 1 : 2;
      }
      out[i] = m === MAT.eye ? 0x231a22 : ramps[m][t]; matOf[i] = m; dep[i] = -z;
    }
  }
  outline(out, matOf, dep, ramps, 0x231a22);
  return finish(out, opt.palette);
}

// ── 팔레트 맞추기(선택) ──
export const ENDESGA32 = [0xbe4a2f, 0xd77643, 0xead4aa, 0xe4a672, 0xb86f50, 0x733e39, 0x3e2731, 0xa22633, 0xe43b44, 0xf77622, 0xfeae34, 0xfee761, 0x63c74d, 0x3e8948, 0x265c42, 0x193c3e, 0x124e89, 0x0099db, 0x2ce8f5, 0xffffff, 0xc0cbdc, 0x8b9bb4, 0x5a6988, 0x3a4466, 0x262b44, 0x181425, 0xff0044, 0x68386c, 0xb55088, 0xf6757a, 0xe8b796, 0xc28569];
function nearest(c, pal) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  let best = pal[0], bd = 1e18;
  for (const p of pal) { const dr = r - ((p >> 16) & 255), dg = g - ((p >> 8) & 255), db = b - (p & 255); const rm = (r + ((p >> 16) & 255)) / 2; const dd = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db; if (dd < bd) { bd = dd; best = p; } }
  return best;
}
function finish(out, palette, semi) {
  const rgba = new Uint8ClampedArray(CELL * CELL * 4);
  for (let i = 0; i < out.length; i++) {
    if (out[i] < 0) continue;
    const c = palette ? nearest(out[i], palette) : out[i];
    rgba[i * 4] = (c >> 16) & 255; rgba[i * 4 + 1] = (c >> 8) & 255; rgba[i * 4 + 2] = c & 255; rgba[i * 4 + 3] = 255;
  }
  if (semi) for (const i of semi) rgba[i * 4 + 3] = 120;   // 359(2) 투명 비닐 우산 — 바탕이 비친다
  return rgba;
}

// ─────────────────────────────────────────────────────────────
// 346(2) 얼굴 — 참고 그림 짜임: 윗눈꺼풀 선 · 흰자(코 쪽 한 열) · 두 톤 눈동자 · 빛 · 눈썹 · 입
// face = { eye: basic|lash|half|sparkle, ew, eh, brow: none|flat|slant|dot, browColor, mouth: none|dot|line|lip|smile }
// ─────────────────────────────────────────────────────────────
export function stampFace(out, built, rc, vg, look, ramps, face) {
  const { ca, sa, hit } = rc;
  const isHead = (u, v) => { if (u < 0 || v < 0 || u >= CELL || v >= CELL) return false; const h = hit[v * CELL + u]; return h >= 0 && vg.part[h] === 'head'; };
  // 화면 칸 — 가운데(x = 0)는 31 | 32 칸 사이. 왼쪽은 오른쪽의 거울 자리로 셈한다(내림만 쓰면 왼쪽 눈이 간격을 따라 움직이지 않는다)
  const sxOf = (X) => (X >= 0 ? Math.floor(GX + X) : 2 * GX - 1 - Math.floor(GX - X));
  const proj = (p) => { const X = p[0] * ca + p[1] * sa, Y = -p[0] * sa + p[1] * ca; return [sxOf(X), Math.floor(-p[2] * CP + Y * SP + GY)]; };
  const nview = (n) => [n[0] * ca + n[1] * sa, -n[0] * sa + n[1] * ca];
  const put = (u, v, c) => { if (c !== -2 && u >= 0 && v >= 0 && u < CELL && v < CELL && out[v * CELL + u] >= 0) out[v * CELL + u] = c; };
  // 346(8) 직접 찍은 눈(편집기 코드) — face.stamp = { front · quarter · side · quarterL: [[dx, dy, 글자]] } · 기준점 = 두 눈 투영의 가운데
  //   왼쪽 옆(270°)은 오른쪽 옆의 거울 · 뒤를 보는 셋(135 · 180 · 225)은 눈이 없다. face.sideAuto면 옆은 자동(5차) 눈
  // 346(8) 직접 찍은 도장이 이 방향에 있으면 자동 눈 · 눈썹 · 홍조를 건너뛴다(도장은 renderA가 테두리 뒤에 찍는다 — 346(10))
  const stamped = !!stampView(face, rc);
  const pts = [];
  for (const e of built.eyes) {
    const [nX, nY] = nview(e.n);
    if (nY < 0.05) continue;
    let [u, v] = proj(e.p);
    if (!isHead(u, v)) {
      const back = nX > 0 ? -1 : 1;
      if (Math.abs(nX) > 0.5 && isHead(u + back, v)) u += back; else if (Math.abs(nX) > 0.5 && isHead(u + 2 * back, v)) u += 2 * back; else continue;
    }
    pts.push({ u, v, nX, prof: Math.abs(nX) > 0.62 });
  }
  const prof = pts.length === 1 && pts[0].prof;
  const lid = 0x2a1d26, white = 0xf4f0ea, hl = 0xffffff;
  const ir = ramp(look.eye);            // [테두리, 그늘, 기본, 밝음]
  const irisDark = ir[1], irisLight = mix(ir[2], ir[3], 0.6);
  const skin = ramps[MAT.skin];
  const browC = face.browColor ?? ramp(look.hair)[0];
  const blush = face.blush === false ? -2 : mix(skin[2], 0xe0606a, 0.42);
  let ew = face.ew ?? 2, eh = face.eh ?? 3;
  if (prof) ew = Math.min(ew, 2);
  const top = (p) => p.v - (eh - 1);
  for (const p of (face.noEyes || stamped ? [] : pts)) {   // noEyes — 편집기 바탕 그림(346(7)): 눈 · 눈썹 · 홍조를 아예 찍지 않는다
    const outSide = pts.length === 2 ? (p.u === Math.min(pts[0].u, pts[1].u) ? -1 : 1) : (p.nX < 0 ? -1 : 1);
    const fwd = p.nX < 0 ? -1 : 1;
    if (prof) { const need = face.sideInset ?? 1; let k = 0; while (k < 3 && isHead(p.u + fwd * (k + 1), p.v)) k++; if (k < need) p.u -= fwd * (need - k); }
    // 눈 칸 — 열 0 = 코 쪽(흰자) … 바깥쪽. 정면 왼눈은 바깥이 왼쪽
    const dir = prof ? -fwd : outSide;                    // 바깥(관자놀이) 쪽 화면 방향
    const x0 = p.u - dir * Math.floor((ew - 1) / 2);   // 코 쪽 열의 화면 x — 두 눈이 좌우 거울 대칭(짝수 폭 포함)
    const col = (k) => x0 + dir * k;                     // k = 0 코 쪽 … ew-1 바깥
    const t = top(p);
    if (prof && face.sideEye !== 'grid') {
      // 346 옆모습 눈 「<I」 — 앞(코 쪽)은 세로 막대 I(윗눈꺼풀 + 두 톤 눈동자), 뒤(귀 쪽)는 눈꺼풀이 모이는 < (윗선이 뒤로 내려가는 기울기)
      const F = p.u, B1 = p.u - fwd, B2 = p.u - 2 * fwd;
      const lowLid = mix(skin[1], lid, 0.35);
      for (let r = 0; r < eh; r++) put(F, t + r, r === 0 ? lid : face.eye === 'half' && r === 1 ? lid : r === eh - 1 && eh >= 3 ? irisLight : irisDark);
      if (eh >= 4) { put(B1, t + 1, lid); put(B1, t + 2, white); put(B1, t + 3, lowLid); put(B2, t + 2, lid); }
      else if (eh === 3) { put(B1, t, lid); put(B1, t + 1, white); put(B1, t + 2, lowLid); put(B2, t + 1, lid); }
      else { put(B1, t, lid); put(B1, t + 1, white); }
      if (face.eye === 'lash' || face.eye === 'sparkle') put(B2, t + (eh >= 4 ? 1 : 0), lid);
      put(B1, p.v + 2, blush);
      // 옆모습 눈썹 — 앞 두 칸(F · 뒤 한 칸). 표정 기울기는 안쪽(앞) 끝만
      if (face.browPos) {
        const base = t - (face.browPos === 'attach' ? 1 : 2);
        const T = face.browThick ?? 1, ex = face.expr ?? 'neutral';
        const L = Math.min(2, face.browLen ?? 3);
        for (let k = 0; k < L; k++) {
          let dy = ex === 'joy' ? -1 : ex === 'surprise' ? -2 : 0;
          if (ex === 'trouble' && k === 0) dy -= 1;
          if (ex === 'angry' && k === 0) dy += 1;
          for (let r = 0; r < T; r++) {
            const uu = F - fwd * k, vv = base + dy - r;
            if (face.browPos !== 'over') { const h = rc.hit[vv * CELL + uu]; if (!(h >= 0 && vg.part[h] === 'head')) continue; }
            put(uu, vv, browC);
          }
        }
      }
      continue;
    }
    for (let r = 0; r < eh; r++) for (let k = 0; k < ew; k++) {
      let c;
      if (r === 0) c = lid;                               // 윗눈꺼풀
      else if (face.eye === 'half' && r === 1) c = lid;   // 반쯤 감은 눈 — 눈꺼풀 두 줄
      else if (k === ew - 1 && ew >= 2) c = white;        // 귀 쪽 흰자(참고 그림 — 눈동자는 코 쪽 · 두 눈이 함께 앞을 본다)
      else c = r === eh - 1 && eh >= 3 ? irisLight : irisDark;   // 두 톤 눈동자(세로 3칸 이상일 때 아랫줄이 밝다)
      put(col(k), t + r, c);
    }
    // 빛 — 눈동자 윗칸 코 쪽(첫 눈동자 열)
    const r1 = face.eye === 'half' ? 2 : 1;
    // 빛은 눈동자가 두 열 이상일 때만(두 칸 눈은 흰자 한 열 + 눈동자 한 열이라 빛을 찍으면 눈동자가 사라진다)
    // 빛 자리 — screen(두 눈 모두 화면 왼쪽 위) · ear(귀 쪽 위) · nose(코 쪽 위). 눈동자 열 = 0 … ew-2
    if (ew >= 3 && r1 < eh) {
      const ks = Array.from({ length: ew - 1 }, (_, k) => k);
      const hk = face.hl === 'ear' ? ew - 2 : face.hl === 'nose' ? 0 : ks.reduce((a, b) => (col(b) < col(a) ? b : a), 0);
      put(col(hk), t + r1, hl);
      if (face.eye === 'sparkle' && eh >= 4) put(col(hk === 0 ? ew - 2 : 0), t + eh - 2, hl);
    }
    // 속눈썹 깃 — 윗눈꺼풀이 바깥으로 한 칸
    if (face.eye === 'lash' || face.eye === 'sparkle') put(col(ew), t, lid);
    // 눈썹 — 346(4): browPos(attach 눈꺼풀 바로 위 · gap 한 칸 띄움 · over 앞머리 위에도) · browLen · browThick · expr(표정)
    const bx = (k) => col(k);
    const skinAt = (u, v) => { const h = rc.hit[v * CELL + u]; return h >= 0 && vg.part[h] === 'head'; };
    if (face.browPos) {
      const base = t - (face.browPos === 'attach' ? 1 : 2);
      const L = face.browLen ?? 3, T = face.browThick ?? 1, ex = face.expr ?? 'neutral';
      for (let k = 0; k < L; k++) {
        // k = 0 코 쪽(눈썹 안쪽 끝)
        let dy = ex === 'joy' ? -1 : ex === 'surprise' ? -2 : 0;
        if (ex === 'trouble' && k === 0) dy -= 1;
        if (ex === 'angry' && k === 0) dy += 1;
        if (ex === 'angry' && k === L - 1) dy -= 0;
        for (let r = 0; r < T; r++) {
          const uu = bx(k), vv = base + dy - r;
          if (uu < 0 || vv < 0 || uu >= CELL || vv >= CELL) continue;
          if (face.browPos !== 'over' && !skinAt(uu, vv)) continue;
          put(uu, vv, browC);
        }
      }
    } else if (face.brow === 'flat') { put(bx(0), t - 2, browC); put(bx(1), t - 2, browC); }
    else if (face.brow === 'slant') { put(bx(0), t - 1, browC); put(bx(1), t - 1, browC); put(bx(0), t - 2, browC); put(bx(1), t - 2, browC); put(bx(2), t - 1, browC); }
    else if (face.brow === 'dot') put(bx(ew - 1), t - 2, browC);
    // 볼 홍조
    if (!prof) put(col(ew - 1) + (dir > 0 ? 0 : 0), p.v + 2, blush); else put(p.u - fwd, p.v + 2, blush);
  }
  // 346(5) 옆모습 코끝 빛(강조 방식) — 튀어나온 코끝 칸을 밝게
  if (face.sideAccent && built.nose) {
    const [nX, nY] = nview(built.nose.n);
    if (Math.abs(nX) > 0.55 && nY > -0.2) {
      let [u, v] = proj(built.nose.p); const fwd = nX < 0 ? -1 : 1;
      for (let k = 0; k < 4 && !isHead(u, v); k++) u -= fwd;
      if (isHead(u, v)) put(u, v, skin[3]);
    }
  }
  // 입
  const m = built.mouth;
  if (m && face.mouth && face.mouth !== 'none') {
    const [nX, nY] = nview(m.n);
    if (nY > 0.1) {
      let [u, v] = proj(m.p);
      const fwd = nX < 0 ? -1 : 1;
      if (Math.abs(nX) > 0.55) { while (!isHead(u, v) && Math.abs(u - GX) < 30) u -= fwd; u -= fwd * (m.inset ?? 1); }   // 옆모습 입 — 윤곽에서 inset칸 안(입 앞뒤 막대)
      if (isHead(u, v)) {
        const dark = mix(skin[0], 0x5a1f2a, 0.35), lip = mix(skin[1], 0xc0505a, 0.55);
        const side = Math.abs(nX) > 0.55;
        if (side && face.sideAccent) { put(u, v, dark); put(u - fwd, v, mix(dark, lip, 0.5)); }
        else if (face.mouth === 'dot' || side) put(u, v, face.mouth === 'lip' ? lip : dark);
        // 정면 입은 가운데(31 | 32 칸 사이)를 기준으로 좌우 대칭 — u는 가운데 오른쪽 칸
        else if (face.mouth === 'line') { put(u - 1, v, dark); put(u, v, dark); }
        else if (face.mouth === 'lip') { put(u - 1, v, lip); put(u, v, lip); }
        else if (face.mouth === 'smile') { put(u - 2, v - 1, dark); put(u - 1, v, dark); put(u, v, dark); put(u + 1, v - 1, dark); }
        else if (face.mouth === 'o') { put(u - 1, v - 1, dark); put(u, v - 1, dark); put(u - 1, v, mix(dark, 0xc0505a, 0.4)); put(u, v, mix(dark, 0xc0505a, 0.4)); }
        else if (face.mouth === 'wave') { put(u - 2, v, dark); put(u - 1, v - 1, dark); put(u, v - 1, dark); put(u + 1, v, dark); }
        else if (face.mouth === 'frown') { put(u - 2, v, dark); put(u - 1, v - 1, dark); put(u, v - 1, dark); put(u + 1, v, dark); }
      }
    }
  }
}

/** 346(6) 시안 도우미 — 머리 틀 점을 화면 칸으로(stampFace와 같은 투영) */
export function projector(rc) {
  const { ca, sa } = rc;
  const sxOf = (X) => (X >= 0 ? Math.floor(GX + X) : 2 * GX - 1 - Math.floor(GX - X));
  return (p) => { const X = p[0] * ca + p[1] * sa, Y = -p[0] * sa + p[1] * ca; return [sxOf(X), Math.floor(-p[2] * CP + Y * SP + GY)]; };
}

/** 346(8) 눈 도장 기준점 — 두 눈(가려도) 투영의 가운데를 화면 칸으로. 편집기 코드와 굽기가 같은 함수를 쓴다 */
export function eyeAnchor(built, yawDeg) {
  const a = (yawDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  let X = 0, Y = 0, Z = 0;
  for (const e of built.eyes) { X += e.p[0] * ca + e.p[1] * sa; Y += -e.p[0] * sa + e.p[1] * ca; Z += e.p[2]; }
  const n = built.eyes.length; X /= n; Y /= n; Z /= n;
  return [Math.floor(GX + X + 1e-6), Math.floor(-Z * CP + Y * SP + GY)];
}
