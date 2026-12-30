/**
 * @file handSolve.mjs
 * @description 415(2) 손질 3D — 손이 물건을 뚫지 않게 하는 셈. 부딪히는 경계(생선 단면 · 칼 · 도마)와 손가락 마디 풀이.
 *
 * 경계는 모두 「그 점에서 가장 가까운 겉면까지 거리」(안이면 음수)로 답한다. 생선은 길이마다의 단면 다각형이다 —
 * 들려서 휜 살도 그 모양 그대로 경계가 된다. 손가락은 마디마다 구슬 셋으로 재고, 닿을 때까지 굽히되 파고들지 않는다.
 */
import { surfZ, boneZ, cavZ, yTop, yBot, clamp, lerp, F, RX } from './fishAnatomy.mjs';
import { FISH, REF } from './fishSpec.mjs';
import { HEAD_LINE, layZ } from './fishBody.mjs';
import { RIG, SCALE } from './handRig.mjs';
import { BLADE, HANDLE, handleTaper, spineAt, edgeAt } from './knifeModel.mjs';

/** 닫힌 다각형까지 거리(안 = 음수) — P = [y0, z0, y1, z1 …] */
export function polyDist(P, y, z) {
  if (P.box) { const [a, b, c, e] = P.box, u = Math.max(a - y, y - b, 0), w = Math.max(c - z, z - e, 0), o = Math.hypot(u, w); if (o > 2.6) return o; } // 멀면 둘레 상자로 어림
  let d = 1e9, inside = false; const n = P.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ay = P[j], az = P[j + 1], by = P[i], bz = P[i + 1], ey = by - ay, ez = bz - az, wy = y - ay, wz = z - az, t = clamp((wy * ey + wz * ez) / (ey * ey + ez * ez || 1e-9)), qy = wy - ey * t, qz = wz - ez * t; d = Math.min(d, qy * qy + qz * qz);
    if ((az > z) !== (bz > z) && y < (by - ay) * (z - az) / (bz - az) + ay) inside = !inside;
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
}
const STEP = 0.5, J = 16;
/** 생선 경계 — 틀마다 begin()으로 비우고, 물어본 길이의 단면만 그때 만든다. 몸 길이는 만들 때의 생선 것이다(생선을 바꾸면 엔진과 함께 다시 만든다) */
export function createFishCollider(THREE, body) {
  let memo = new Map(); const v = new THREE.Vector3(), mU = new THREE.Matrix4(), mL = new THREE.Matrix4(), mH = new THREE.Matrix4(); let headOn = true;
  /** 단면을 만드는 마지막 길이(꼬리 끝 가는 데는 뺀다) · 경계가 끝나는 길이 · 머리 칼면을 찾는 y 범위 */
  const XE = RX(29.2), XO = RX(30.5), { y0: GY0, y1: GY1 } = F.grid ?? FISH[REF].grid;
  const { S, NX, NV } = body, H = (x, y) => { const i = body.ix(x), b = yBot(x), t = yTop(x); return S.H[Math.round(clamp((y - b) / (t - b)) * (NV - 1)) * NX + i]; };
  /** 머리 칼면이 이 길이를 지나는 y — 이보다 위(등 쪽)가 몸, 아래가 머리 */
  const cutY = (x) => { if (x <= HEAD_LINE(GY1)) return 99; if (x >= HEAD_LINE(GY0)) return -99; let a = GY1, b = GY0; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (HEAD_LINE(m) < x) a = m; else b = m; } return (a + b) / 2; };
  function slice(k) {
    let s = memo.get(k); if (s) return s; const x = clamp(k * STEP, 0.05, XE), c = cutY(x), T = yTop(x), B = yBot(x), U = [], L = [], G = []; const ys = (a, b) => Array.from({ length: J + 1 }, (_, j) => lerp(a, b, 0.5 - 0.5 * Math.cos(Math.PI * j / J)));
    if (c < T) { const Y = ys(Math.max(B, c), T), up = [], dn = []; const lay = body.U.uLay.value * layZ(x);
      for (const y of Y) { const sz = surfZ(x, y), cv = cavZ(x, y), h = Math.min(H(x, y), Math.max(0, sz - 0.05)), p = body.bend(x, y, sz), q = body.bend(x, y, Math.max(h, cv)); up.push(p.y, p.z - lay); dn.unshift(q.y, q.z - lay); L.push(y, (cv > 0 ? -cv : h) - lay); }
      U.push(...up); for (let i = 0; i < dn.length; i += 2) U.push(dn[i], dn[i + 1]); const bt = []; for (const y of Y) bt.unshift(y, -(body.U.uThin.value ? Math.min(surfZ(x, y), boneZ(x, y)) : surfZ(x, y)) - lay); // unshift는 (y, z) 짝을 지킨다
      L.push(...bt); }
    if (c > B) { const Y = ys(B, Math.min(T, c)), dn = []; for (const y of Y) { G.push(y, surfZ(x, y)); dn.unshift(y, -surfZ(x, y)); } G.push(...dn); }
    const box = (P) => { if (!P.length) return null; let a = 99, b = -99, c = 99, d = -99; for (let i = 0; i < P.length; i += 2) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); c = Math.min(c, P[i + 1]); d = Math.max(d, P[i + 1]); } P.box = [a, b, c, d]; return P; };
    s = { U: box(U), L: box(L), G: box(G) }; memo.set(k, s); return s;
  }
  const one = (key, m, p) => { v.copy(p).applyMatrix4(m); if (key === 'U') body.unfold(v); const x = v.x; if (x < -1.5 || x > XO) return 9; const u = clamp(x, 0, XE) / STEP, k = Math.floor(u), t = u - k, a = slice(k)[key], b = slice(k + 1)[key]; const over = Math.max(0, -x, x - XE); if (!a && !b) return 9; const da = a ? polyDist(a, v.y, v.z) : null, db = b ? polyDist(b, v.y, v.z) : null; const d = da === null ? Math.hypot(Math.max(0, db), (1 - t) * STEP) : db === null ? Math.hypot(Math.max(0, da), t * STEP) : lerp(da, db, t); return over > 0 ? Math.hypot(Math.max(0, d), over) : d; };
  return {
    begin() { memo = new Map(); mU.copy(body.upper.matrixWorld).invert(); mL.copy(body.carcass.matrixWorld).invert(); mH.copy(body.head.matrixWorld).invert(); headOn = body.head.visible; },
    /** 위 살 · 아래 몸 · 머리 가운데 가장 가까운 거리 */
    dist(p) { return Math.min(one('U', mU, p), one('L', mL, p), headOn ? one('G', mH, p) : 9); },
    upper: (p) => one('U', mU, p), lower: (p) => Math.min(one('L', mL, p), one('G', mH, p)),
  };
}
/** 칼 경계(칼 자리에서) — 날은 칼등 · 날의 윤곽을 그대로 쓰는 얇은 판, 자루는 팔각 기둥 */
export function bladeDist(x, y, z, fat = 0) {
  const u = clamp((x + BLADE) / BLADE), e = edgeAt(u), t = Math.max(e + 0.01, spineAt(u)), dx = Math.max(-BLADE - 1.2 - x, x), dy = Math.abs(y - (e + t) / 2) - (t - e) / 2, dz = Math.abs(z) - 0.15 * (1 - u * 0.55) - fat;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0);
}
export function handleDist(x, y, z) {
  const { hy, hz, ch } = HANDLE, k = handleTaper(x), a = Math.abs(y - HANDLE.y), b = Math.abs(z), q = Math.max(a - hy * k, b - hz * k), c = (a - hy * k + b - hz * k + ch) * Math.SQRT1_2, r = Math.max(q, c), dx = Math.max(HANDLE.x0 - x, x - HANDLE.x1);
  return r <= 0 && dx <= 0 ? Math.max(r, dx) : Math.hypot(Math.max(0, r), Math.max(0, dx));
}
export const knifeDist = (x, y, z) => Math.min(bladeDist(x, y, z), handleDist(x, y, z));

/** 손 자리 풀이 — 마디 구슬의 세상 자리와 굽힘 고르기 */
export function createHandSolver(THREE, hand) {
  const s = hand.s, pos = hand.group.position, quat = hand.group.quaternion, e = new THREE.Euler(0, 0, 0, 'ZXY'), R = new THREE.Quaternion(), q = new THREE.Quaternion(), p = new THREE.Vector3(), w = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), o = new THREE.Vector3();
  const off = RIG.fingers.map((f) => ({ base: f.base, seg: f.seg, r: f.r }));
  const T = [0.35, 0.7, 1];
  /** 손가락 i를 각 A로 둘 때 구슬마다 부른다 — fn(세상 자리, 반지름, 마디, 몫) */
  function walk(i, A, fn) {
    const f = off[i]; p.set(f.base[0] * s, f.base[1], f.base[2]); R.identity();
    for (let k = 0; k < 3; k++) {
      if (i < 4) e.set(-A[k], 0, k === 0 ? A[3] * s : 0); else if (k === 0) e.set(-A[0], A[1] * s, A[2] * s); else { const v = A[2 + k]; e.set(-v * 0.55, 0, v * 0.85 * s); }
      R.multiply(q.setFromEuler(e)); o.set(f.seg[k][0] * s, f.seg[k][1], f.seg[k][2]).applyQuaternion(R); a.copy(p); p.add(o);
      for (const t of T) { b.lerpVectors(a, p, t); w.copy(b).multiplyScalar(SCALE).applyQuaternion(quat).add(pos); const g = (k + t) / 3; if (fn(w, (f.r[0] + (f.r[1] - f.r[0]) * g) * SCALE * 1.04, k, t) === false) return; }
    }
  }
  /** 손바닥 아랫면 — 가운데 · 엄지 두덩 · 새끼 두덩 · 손가락 뿌리 */
  const PALM = [[0, 5, -0.1, 1.3], [2.7, 3.2, -0.95, 1.45], [2.4, 5.2, -0.5, 1.55], [-2.2, 3.2, -0.45, 1.25], [-2.6, 5.6, -0.3, 1.3], [2.4, 7.4, -0.1, 1.3], [-2.4, 7.6, -0.05, 1.3], [0, 8.4, 0, 1.3], [0, 1.4, -0.3, 1.9], [1.8, 1.4, -0.5, 1.75], [-1.6, 1.2, -0.3, 1.7]];
  const palm = (fn) => { for (const c of PALM) { w.set(c[0] * s, c[1], c[2]).multiplyScalar(SCALE).applyQuaternion(quat).add(pos); fn(w, c[3] * SCALE); } };
  const LO = [[-0.35, 0, 0, -0.42], [-0.35, 0, 0, -0.16], [-0.35, 0, 0, -0.16], [-0.35, 0, 0, -0.2], [-0.6, -1.3, -0.9, 0, 0]], HI = [[1.55, 1.85, 1.15, 0.12], [1.55, 1.85, 1.15, 0.16], [1.55, 1.85, 1.15, 0.2], [1.55, 1.85, 1.15, 0.3], [1.3, 1.3, 1.1, 1.0, 1.2]];
  /**
   * 손가락 하나의 굽힘을 고른다. D = 거리 함수 · g = { rest 바라는 각, touch 닿으려는 세기, tip 끝이 갈 자리, hold 바라는 각에 붙드는 세기, gap 띄울 틈 }
   * 파고듦에는 큰 벌을 매긴다 — 닿으면 멈춘다.
   */
  function finger(i, A, D, g, sweeps) {
    const lo = LO[i], hi = HI[i], n = A.length, last = new THREE.Vector3();
    const cost = () => { let c = 0; walk(i, A, (pt, r, k, t) => { const d = D(pt, i, k) - r - (g.gap ?? 0.02); if (d < 0) c += 90 * d * d + 4 * -d; else if (g.touch) c += g.touch * (k === 2 ? 1.4 : k === 1 ? 1 : 0.4) * Math.min(d, 3) ** 2; if (k === 2 && t === 1) last.copy(pt); }); if (g.tip) c += (g.pull ?? 3) * last.distanceToSquared(g.tip); for (let k = 0; k < n; k++) c += (g.hold ?? 0.25) * (A[k] - g.rest[k]) ** 2; if (i < 4) c += 0.5 * (A[2] - A[1] * 0.62) ** 2; return c; };
    let best = cost(); for (const st of sweeps) for (let k = 0; k < n; k++) { const v0 = A[k]; let v = v0; for (const d of [st, -st]) { A[k] = clamp(v0 + d, lo[k], hi[k]); const c = cost(); if (c < best - 1e-6) { best = c; v = A[k]; } } A[k] = v; }
    return best;
  }
  /** 손끝 목표에 닿는 굽힘을 처음부터 찾는다 — 뿌리 · 가운데 굽힘과 벌림을 성기게 훑고 가장 나은 셋을 다듬는다 */
  function reach(i, D, g) {
    const best = []; for (let a = -0.3; a < 1.5; a += 0.22) for (let b = 0.05; b < 1.8; b += 0.29) for (const c of [-0.12, 0.12]) { const A = [a, b, b * 0.62, c], v = finger(i, A, D, g, []); best.push([v, A]); }
    best.sort((x, y) => x[0] - y[0]); for (const o of best.slice(0, 3)) o[0] = finger(i, o[1], D, g, [0.11, 0.06, 0.03]); return best.slice(0, 3).sort((x, y) => x[0] - y[0])[0][1];
  }
  /** 파고든 채 갇힌 손가락 — 편 자세 · 접은 자세에서 다시 풀어 가장 얕은 쪽으로(fold = 접은 손가락은 접은 채로만) */
  function free(i, A, D, g) {
    let best = [...A], m = depth(i, A, D); for (const st of g.fold ? [[...g.rest], [1.1, 1.3, 0.8, A[3]], [1.5, 1.8, 1.1, A[3]]] : i < 4 ? [[...g.rest], [-0.3, 0.05, 0.03, A[3]], [0.5, 0.3, 0.2, A[3]], [1.1, 1.3, 0.8, A[3]]] : [[...g.rest], [-0.5, 0, 0, 0.05, 0.05], [0.2, 0, 0.6, 0.1, 0.1], [0.9, 0.2, 0.4, 0.2, 0.2], [0.3, 0.5, -0.4, 0.3, 0.2]]) { st.forEach((v, k) => { A[k] = v; }); finger(i, A, D, { ...g, hold: 0.05 }, [0.25, 0.1, 0.04]); const d = depth(i, A, D); if (d < m - 0.02) { m = d; best = [...A]; } if (m < 0.05) break; } best.forEach((v, k) => { A[k] = v; }); return m;
  }
  /** 손가락 i가 가장 깊이 파고든 길이(cm) */
  const depth = (i, A, D) => { let m = 0; walk(i, A, (pt, r, k) => { m = Math.max(m, r - D(pt, i, k)); }); return m; };
  /** 손바닥이 파고든 만큼 dir로 민다 — touch면 떠 있을 때는 내려앉힌다 · curl(지금 굽힘 다섯)을 주면 손가락까지 함께 비킨다 */
  function seat(D, dir, { touch = false, maxDrop = 6, curl = null } = {}) {
    for (let it = 0; it < 8; it++) { let m = 9; palm((pt, r) => { m = Math.min(m, D(pt, -1, 0) - r); }); if (curl) for (let i = 0; i < 5; i++) walk(i, curl(i), (pt, r, k) => { m = Math.min(m, D(pt, i, k) - r); }); const mv = m < 0.18 ? 0.2 - m : touch && m > 0.3 ? -Math.min(m - 0.2, maxDrop) : 0; if (!mv) break; pos.addScaledVector(dir, mv); }
  }
  return { walk, palm, finger, reach, free, depth, seat };
}
