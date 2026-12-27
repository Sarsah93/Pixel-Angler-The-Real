/**
 * @file voxCreatures.mjs
 * @description 409 — 통발 · 갯것 생물의 복셀 몸(three r128 — 1인칭 엔진 · 통발 창과 같은 판).
 *
 * 시안 4판(docs/mockups/creature3d_voxel.html)의 설계도를 옮겼다 — 생물마다 모양 함수 안쪽을 블록으로 쌓고,
 * 도감 그림을 비추거나(등딱지 · 옆모습) 그림에서 뽑은 팔레트 하나로 모든 블록을 칠한다(등딱지 · 다리 결 맞춤).
 *
 * 409 절차 애니메이션(사용자가 가져온 영상 「프로시저럴 애니메이션 Ⅱ」에서 고른 넷):
 *  - 길 따라가기 — 장어 · 물고기 마디는 머리가 지나간 방향을 거리마다 적어 두고 그대로 따른다 · 물결은 시간이 아니라 간 거리로.
 *  - 발 박기 — 게 다리 끝은 바닥에 박혀 있다가 몸이 멀어지면 한 다리씩 들어 새 자리로 옮긴다(두 마디 IK).
 *  - 빨판 붙기 — 문어 팔끝은 바닥 · 그물에 붙어 있는 동안 몸이 그쪽으로 끌려가고, 늘어나면 떼어 앞에 다시 붙는다.
 *  - 마디 수 — 물고기는 헤엄 방식대로(돔 3 · 우럭 4 · 장어 18) · 놀라면 몸을 C자로 접었다 튕긴다(C-start).
 *
 * 단위: 설계도는 cm로 빚고 뿌리(root)를 0.01배 해 m 무대에 놓는다. 앞 = +z.
 * 생물 크기(sizeCm)대로 키우되 블록 수는 같게(블록 크기도 같은 비율 — 「생물마다 맞춤」).
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function shade(hex, k) { const r = Math.min(255, ((hex >> 16) & 255) * k), g = Math.min(255, ((hex >> 8) & 255) * k), b = Math.min(255, (hex & 255) * k); return (r << 16) | (g << 8) | b; }

/**
 * @param {{ THREE: any, artOf: (key: string) => { w: number, h: number, d: Uint8ClampedArray } | null }} env
 */
export function createCreatureFactory(env) {
  const THREE = env.THREE;
  const GRAD = (() => { const t = new THREE.DataTexture(new Uint8Array([84, 162, 255]), 3, 1, THREE.LuminanceFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  /** 그림 픽셀(투명 테두리를 잘라 낸 것) — 키마다 한 번 */
  const PIX = {};
  const pix = (k) => {
    if (k in PIX) return PIX[k];
    const src = env.artOf(k);
    if (!src) return (PIX[k] = null);
    let x0 = src.w, y0 = src.h, x1 = -1, y1 = -1;
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.d[(y * src.w + x) * 4 + 3] > 140) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return (PIX[k] = null);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) d.set(src.d.subarray(((y + y0) * src.w + x0) * 4, ((y + y0) * src.w + x0 + w) * 4), y * w * 4);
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
  const finish = (hex, i, j, k) => quant(shade(hex, 0.9 + h3(i * 1.3, j * 2.1, k * 0.7) * 0.2));

  // ── 블록 쌓기 — 모양 함수 안쪽 칸 중 겉에 드러난 칸만 ──
  let VS = 0.5;
  function sculpt(parent, bb, inside, color) {
    const [x0, y0, z0, x1, y1, z1] = bb;
    const ix0 = Math.floor(Math.min(x0, x1) / VS), ix1 = Math.ceil(Math.max(x0, x1) / VS), iy0 = Math.floor(Math.min(y0, y1) / VS), iy1 = Math.ceil(Math.max(y0, y1) / VS), iz0 = Math.floor(Math.min(z0, z1) / VS), iz1 = Math.ceil(Math.max(z0, z1) / VS);
    const ny = iy1 - iy0 + 3, nz = iz1 - iz0 + 3, grid = new Uint8Array((ix1 - ix0 + 3) * ny * nz);
    const id = (i, j, k) => ((i - ix0 + 1) * ny + (j - iy0 + 1)) * nz + (k - iz0 + 1);
    for (let i = ix0 - 1; i <= ix1 + 1; i++) for (let j = iy0 - 1; j <= iy1 + 1; j++) for (let k = iz0 - 1; k <= iz1 + 1; k++) if (inside(i * VS, j * VS, k * VS)) grid[id(i, j, k)] = 1;
    const cells = [];
    for (let i = ix0; i <= ix1; i++) for (let j = iy0; j <= iy1; j++) for (let k = iz0; k <= iz1; k++) {
      if (!grid[id(i, j, k)]) continue;
      let ox = 0, oy = 0, oz = 0, open = false;
      if (!grid[id(i + 1, j, k)]) { open = true; ox++; } if (!grid[id(i - 1, j, k)]) { open = true; ox--; }
      if (!grid[id(i, j + 1, k)]) { open = true; oy++; } if (!grid[id(i, j - 1, k)]) { open = true; oy--; }
      if (!grid[id(i, j, k + 1)]) { open = true; oz++; } if (!grid[id(i, j, k - 1)]) { open = true; oz--; }
      if (!open) continue;
      const base = color(i * VS, j * VS, k * VS, ox, oy, oz);
      cells.push([i, j, k, finish(base, i, j, k), base]);
    }
    if (!cells.length) return null;
    const im = new THREE.InstancedMesh(BOX, new THREE.MeshToonMaterial({ gradientMap: GRAD }), cells.length), m = new THREE.Matrix4(), c = new THREE.Color();
    cells.forEach(([i, j, k, hex], n) => { m.makeScale(VS, VS, VS).setPosition(i * VS, j * VS, k * VS); im.setMatrixAt(n, m); im.setColorAt(n, c.setHex(hex)); });
    im.userData.cells = cells; parent.add(im); return im;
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
  function recolor(meshes, f) {
    const c = new THREE.Color();
    for (const m of meshes) { if (!m) continue; m.userData.cells.forEach(([i, j, k, , bs], n) => m.setColorAt(n, c.setHex(finish(shade(bs, f(i, j, k)), i, j, k)))); m.instanceColor.needsUpdate = true; }
  }
  const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();

  /* ══ 두 마디 IK — 다리(마디 사슬)의 엉덩이 관절을 돌려 끝을 목표에 닿게 ══ */
  /** joints = limb()가 돌려준 관절들 · 목표는 몸(body) 좌표 · L1 = 엉덩이→무릎 · 끝 오프셋은 굽기 때 잰다 */
  function makeLegIK(body, joints, kneeIdx) {
    body.updateMatrixWorld(true);
    const hip = joints[0], knee = joints[kneeIdx];
    const tip = joints[joints.length - 1];
    const toBody = (o) => { tmpV.setFromMatrixPosition(o.matrixWorld); return body.worldToLocal(tmpV.clone()); };
    const pHip = toBody(hip), pKnee = toBody(knee), pTip = toBody(tip);
    const L1 = pHip.distanceTo(pKnee), L2 = pKnee.distanceTo(pTip);
    // 무릎 틀에서 끝까지의 각(기본 굽힘 그대로) — 무릎 회전 0일 때 끝이 무릎 x축에서 얼마나 내려가 있나
    const kneeLocalTip = knee.worldToLocal(tmpW.setFromMatrixPosition(tip.matrixWorld).clone());
    const beta0 = Math.atan2(kneeLocalTip.y, kneeLocalTip.x) + knee.rotation.z * 0; // 무릎 틀 기준
    const kneeBase = knee.rotation.z, hipBase = { y: hip.rotation.y, z: hip.rotation.z };
    return {
      rest: pTip.clone(), hipPos: pHip.clone(), L1, L2, hipBase,
      /** 몸 좌표 목표로 */
      solve(T) {
        const dx = T.x - pHip.x, dz = T.z - pHip.z, dy = T.y - pHip.y;
        const yaw = Math.atan2(-dz, dx), d = Math.hypot(dx, dz), D = clamp(Math.hypot(d, dy), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
        const alpha = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
        const a = Math.atan2(dy, d) + alpha;
        const gamma = Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
        hip.rotation.set(0, yaw, a);
        knee.rotation.z = -(Math.PI - gamma) - beta0;
      },
      reset() { hip.rotation.y = hipBase.y; hip.rotation.z = hipBase.z; knee.rotation.z = kneeBase; },
    };
  }

  /* ══ 발 박기 — 게 다리마다 땅에 박힌 발끝을 들고 옮긴다 ══ */
  function makeGait(root, body, legs, stepLen, groupOf) {
    const feet = legs.map((L) => ({ L, w: null, from: null, to: null, t: 1 }));
    const world = (p) => body.localToWorld(p.clone());
    return {
      update(dt, active, lift) {
        root.updateMatrixWorld(true);
        const anyStepping = (g) => feet.some((f) => f.t < 1 && groupOf(f.L) === g);
        for (const f of feet) {
          const want = world(f.L.ik.rest);
          if (!f.w) f.w = want.clone();
          if (!active) { f.w.copy(want); f.t = 1; }
          if (f.t >= 1 && f.w.distanceTo(want) > stepLen && !anyStepping(1 - groupOf(f.L))) { f.from = f.w.clone(); f.to = want.clone().addScaledVector(want.clone().sub(f.w).normalize(), stepLen * 0.4); f.t = 0; }
          if (f.t < 1) { f.t = Math.min(1, f.t + dt / 0.14); f.w.lerpVectors(f.from, f.to, f.t); f.w.y += Math.sin(f.t * Math.PI) * lift; }
          const local = body.worldToLocal(f.w.clone());
          f.L.ik.solve(local);
        }
      },
    };
  }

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
      for (const [u, v, a] of C.teeth) limb(body, [sd * U(u), C.edge * 0.6, Z(v)], [0, sd > 0 ? -a : -(Math.PI - a), 0.1], [[0.7 * s * C.toothL, 0.3 * s, 0.3 * s, 0.05, 0.05, null, () => C.col.shell]]);
      const e = limb(body, [sd * C.eyeX * s, 0.9 * s, Z(C.half[0][1]) - 0.15 * s], [0, -Math.PI / 2 + sd * 0.25, 0.45], [[0.9 * s, 0.18 * s, 0.18 * s, 0.18 * s, 0.18 * s, null, (t) => (t > 0.7 ? 0x181818 : C.col.eyeStalk)]]);
      EYES.push(e[0]);
      const mp = pivot(body, [sd * 0.55 * s, -0.55 * s, Z(C.half[0][1]) - 0.6 * s]); MOUTH.push(mp);
      sculpt(mp, [-0.6 * s, -1.4 * s, -0.3, 0.6 * s, 0.2, 0.3], (x, y, z) => Math.abs(x) <= 0.45 * s && y <= 0 && y >= -1.2 * s && Math.abs(z) <= 0.12 * s + VS * 0.3, () => C.col.belly);
    }
    const P = { legs: [], dact: [], claws: [], swim: [] }, cs = s * C.clawScale, ls = s * C.legScale;
    for (const sd of [-1, 1]) {
      const side = (a) => (sd > 0 ? -a : -(Math.PI - a));
      const ch = limb(body, [sd * 3.8 * s, 0, 2.4 * s], [0, side(0.3), 0.15], [
        [4.6 * cs, 0.65 * cs, 0.8 * cs, 0.6 * cs, 0.75 * cs, null, (t, y, z, oy) => (oy > 0 && h3(Math.round(t * 18), 0, sd) > 0.6 ? C.col.merusSpot : C.col.merus)],
        [2.4 * cs, 0.7 * cs, 0.8 * cs, 0.75 * cs, 0.85 * cs, [0, -sd * 1.35, -0.05], (t, y, z) => spots(t, y, z, C.col.carpus, C.col.handSpot, 0.8)],
        [5.0 * cs, 0.95 * cs, 1.25 * cs, 0.9 * cs, 1.1 * cs, [0, -sd * 0.55, 0.12], (t, y, z, oy) => (oy < 0 ? C.col.handUnder : spots(t, y, z, C.col.hand, C.col.handSpot, 0.8))],
      ]);
      P.claws.push({ j: ch[0], by: ch[0].rotation.y, bz: ch[0].rotation.z, sd });
      limb(ch[3], [0, -0.35 * cs, sd * 0.1], [0, 0, -0.05], [[3.4 * cs, 0.45 * cs, 0.5 * cs, 0.12 * cs, 0.12 * cs, null, (t) => (t > 0.75 ? C.col.fingerTip : C.col.finger)]]);
      const dac = limb(ch[3], [0, 0.45 * cs, sd * 0.1], [0, 0, 0.18], [[3.6 * cs, 0.45 * cs, 0.5 * cs, 0.12 * cs, 0.12 * cs, null, (t) => (t > 0.75 ? C.col.fingerTip : C.col.finger)]]);
      P.dact.push(dac[0]);
      [[0.05, 1.2], [-0.25, -0.4], [-0.55, -1.9]].forEach(([a, z], i) => {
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
    for (const L of P.legs) L.ik = makeLegIK(body, L.joints, 1);
    const gait = makeGait(root, body, P.legs, C.width * 0.12, (L) => (L.i + (L.sd > 0 ? 0 : 1)) % 2);
    return { root, body, rad: C.width * 0.95, walkV: C.width * 0.9, swimV: C.width * 2.2, canSwim: true, sideways: true, pinchy: true,
      anim(t, M, dt) {
        const idle = 1 - Math.max(M.walk, M.swim);
        gait.update(dt, M.swim < 0.5 && !M.held, C.width * 0.04);
        if (M.swim >= 0.5 || M.held) for (const L of P.legs) { const ph = t * 9 + L.i; L.ik.reset(); L.joints[0].rotation.z += M.swim * 0.35 + (M.held ? Math.sin(ph) * 0.3 : 0); L.joints[0].rotation.y += M.held ? Math.cos(ph) * 0.25 : 0; }
        for (const S of P.swim) { const f = 3 + M.swim * 14 + (M.held ? 8 : 0); S.hip.rotation.y = S.by + Math.sin(t * f + S.sd) * (0.12 + M.swim * 0.45 + (M.held ? 0.3 : 0)); S.hip.rotation.z = S.bz + M.swim * 0.5; S.pad.rotation.x = Math.sin(t * f + S.sd + 1) * (M.swim + (M.held ? 0.6 : 0)) * 0.9; }
        // 집게 — 놀라면 쳐들고, 손이 오는 쪽을 마주 본다(face = 몸 좌표 방향 각)
        P.claws.forEach((Cl) => { Cl.j.rotation.z = Cl.bz + M.startle * 0.75 + M.swim * 0.2; Cl.j.rotation.y = Cl.by + (M.face ?? 0) * 0.35 * M.startle; });
        P.dact.forEach((d, i) => { d.rotation.z = 0.18 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.7)) * idle + M.startle * 0.55; });
        body.position.y = C.bodyY + M.startle * 0.6 * s - M.swim * 0.2 * s; body.rotation.x = M.swim * 0.15;
        blinkEyes(EYES, t, M.startle); MOUTH.forEach((m, i) => { m.rotation.x = Math.sin(t * 9 + i * 1.6) * 0.35; });
      } };
  }
  const CRAB_PORTUNUS = { art: 'forage_portunus_trituberculatus', width: 15, len: 8, spanFrac: 0.66, v0: 0.565, bodyY: 2.4, domeH: 1.3, domeB: 1.2, edge: 0.45, eyeX: 1.1, toothL: 1,
    half: [[0.5, 0.365], [0.43, 0.375], [0.38, 0.39], [0.33, 0.42], [0.29, 0.46], [0.26, 0.50], [0.24, 0.53], [0.16, 0.555], [0.25, 0.578], [0.30, 0.63], [0.36, 0.69], [0.41, 0.74], [0.44, 0.757], [0.5, 0.757]],
    teeth: Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [0.44 - t * 0.18, 0.375 + t * 0.125, 0.35 + t * 0.9]; }),
    clawScale: 1, legScale: 1,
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
    const P = { legs: [], claws: [] };
    for (const sd of [-1, 1]) {
      const side = (a) => (sd > 0 ? -a : -(Math.PI - a));
      EYES.push(limb(inner, [sd * 0.22, 0.2, 1.05], [0, -Math.PI / 2 + sd * 0.3, 0.5], [[0.18, 0.06, 0.06, 0.06, 0.06, null, (t) => (t > 0.5 ? 0x101010 : 0x6a5634)]])[0]);
      const ch = limb(inner, [sd * 0.75, 0.0, 0.8], [0, side(0.9), 0.25], [[0.7, 0.12, 0.14, 0.13, 0.15, null, () => 0x8a6a4a], [0.5, 0.15, 0.18, 0.22, 0.26, [0, -sd * 1.3, 0.1], (t, y, z) => spots(t, y, z, 0xb38f68, 0x7a2a2a, 0.75)]]);
      P.claws.push({ j: ch[0], bz: ch[0].rotation.z });
      limb(ch[2], [0, -0.06, 0], [0, -sd * 0.3, -0.05], [[0.38, 0.09, 0.1, 0.03, 0.03, null, () => 0xf2e2b6]]);
      limb(ch[2], [0, 0.08, 0], [0, -sd * 0.3, 0.22], [[0.38, 0.09, 0.1, 0.03, 0.03, null, () => 0xf2e2b6]]);
      [[0.15, 0.55], [-0.15, 0.15], [-0.45, -0.25], [-0.75, -0.6]].forEach(([a, z], i) => {
        const lg = limb(inner, [sd * 1.15, -0.02, z], [0, side(a), 0.5], [[1.1, 0.075, 0.12, 0.068, 0.105, null, (t) => bnd(t, 4)], [0.5, 0.068, 0.09, 0.06, 0.083, [0, 0, -1.2], (t) => bnd(t, 2)], [0.75, 0.053, 0.068, 0.022, 0.022, [0, 0, -0.5], (t) => (t > 0.7 ? 0x3a2414 : bnd(t, 3))]]);
        P.legs.push({ hip: lg[0], sd, i, by: lg[0].rotation.y, bz: lg[0].rotation.z });
      });
    }
    VS = vs0;
    return { root, body, rad: widthCm * 1.3, walkV: widthCm * 1.2, swimV: widthCm, canSwim: false, sideways: true, pinchy: true,
      anim(t, M) { const w = Math.max(M.walk, M.held ? 1 : 0) * (1 - M.startle), idle = 1 - M.walk;
        for (const L of P.legs) { const ph = t * 12 + (L.i % 2 ? Math.PI : 0) + (L.sd > 0 ? 0 : Math.PI); L.hip.rotation.y = L.by + Math.sin(ph) * 0.18 * w + Math.sin(t * 0.8 + L.i) * 0.03 * idle; L.hip.rotation.z = L.bz + Math.max(0, Math.cos(ph)) * 0.25 * w; }
        P.claws.forEach((Cl) => { Cl.j.rotation.z = Cl.bz + M.startle * 0.8; }); blinkEyes(EYES, t + 1.3, M.startle); } };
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
      for (let i = 0; i < 5; i++) { const lg = limb(inner, [sd * 0.6, -0.9, 4.6 - i * 0.65], [0, sd > 0 ? -0.3 + i * 0.12 : -(Math.PI - 0.3 + i * 0.12), -0.5], [[1.3 + i * 0.15, 0.06, 0.06, 0.05, 0.05, null, () => 0xc8401c], [1.7 + i * 0.25, 0.05, 0.05, 0.03, 0.03, [0, (sd > 0 ? -1 : 1) * 0.35, -0.75], (t) => (t > 0.5 ? 0x8a1c0c : 0xd8482a)]]); legs.push({ j: lg[0], i, sd, by: lg[0].rotation.y, bz: lg[0].rotation.z }); }
      ANT.push({ j: limb(inner, [sd * 0.35, 0.55, 6.0], [0, -Math.PI / 2 + sd * 0.15, 0.55], [[3.0, 0.06, 0.06, 0.05, 0.05, null, () => 0xc8401c], [9.0, 0.05, 0.05, 0.04, 0.04, [0, 0, -0.75], () => 0xb83a1c], [7.0, 0.04, 0.04, 0.04, 0.04, [0, 0, -0.35], () => 0xa8361a]]), sd, long: true });
      ANT.push({ j: limb(inner, [sd * 0.25, 0.2, 6.2], [0, -Math.PI / 2 + sd * 0.35, 0.1], [[2.2, 0.06, 0.06, 0.05, 0.05, null, () => 0xd8482a], [2.0, 0.05, 0.05, 0.04, 0.04, [0, sd * 0.3, 0.2], () => 0xd8482a]]), sd, long: false });
      const eye = pivot(inner, [sd * 0.55, 0.65, 5.3]); sculpt(eye, [-0.4, -0.4, -0.4, 0.4, 0.4, 0.4], (x, y, z) => x * x + y * y + z * z <= 0.3 * 0.3 + 0.01, () => 0x141010);
    }
    VS = vs0;
    let dart = 0;
    return { root, body, rad: len * 0.85, walkV: len * 0.2, swimV: len * 0.7, canSwim: true,
      anim(t, M) {
        const flick = Math.max(M.startle, M.held ? 0.7 : 0) * Math.max(0, Math.sin(t * 7)) ** 2;
        dart = lerp(dart, -flick * 4 * s, 0.3); body.position.z = dart;
        abd.forEach((a, i) => { a.rotation.z = (i === 0 ? 0.08 : -0.11) - flick * 0.45 * (i > 0 ? 1 : 0) + M.swim * (i > 0 ? 0.08 : -0.05); });
        legs.forEach((L) => { const ph = t * 6 + L.i * 1.2 + (L.sd > 0 ? 0 : Math.PI); L.j.rotation.y = L.by + Math.sin(ph) * 0.2 * M.walk + M.swim * (L.sd > 0 ? -0.6 : 0.6); L.j.rotation.z = L.bz + Math.max(0, Math.cos(ph)) * 0.2 * M.walk + M.swim * 0.6; });
        PLEO.forEach((P) => { P.p.rotation.z = Math.sin(t * (5 + M.swim * 14) + P.i * 1.1) * (0.25 + M.swim * 0.4); });
        ANT.forEach((A) => A.j.forEach((jt, n) => { if (!n) return; jt.userData.by ??= jt.rotation.y; jt.userData.bz ??= jt.rotation.z;
          jt.rotation.y = jt.userData.by + (A.long ? Math.sin(t * 1.3 - n * 0.8 + A.sd) * 0.09 * (1 - M.swim) : Math.sin(t * 7 + A.sd * 2) * 0.12);
          jt.rotation.z = jt.userData.bz + (A.long ? (-M.startle * 0.35 - M.swim * 0.4) * (n === 1 ? 1 : 0.3) : 0); }));
      } };
  }

  /* ════ 문어 (돌문어 · 낙지 · 대문어) — 빨판 붙기 ════ */
  function octoFrom(O) {
    const SKIN = [], s = O.mantle / 15;
    const root = new THREE.Group(), body = pivot(root, [0, 0, 0]);
    const skin = (x, y, z) => { const n = h3(Math.round(x / (VS * 2)), Math.round(y / (VS * 2)), Math.round(z / (VS * 2))); return n > 0.8 ? O.skin[0] : n < 0.22 ? O.skin[2] : n < 0.5 ? O.skin[3] : O.skin[1]; };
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
    sculpt(body, [-7 * s, 0.2 * s, -5 * s, 7 * s, 2.4 * s, 9 * s], (x, y, z) => { const r = Math.hypot(x, z - 2 * s); return r < 6.5 * s * O.web && Math.abs(y - (1.2 * s + r * 0.05)) < Math.max(0.45 * s, VS * 0.6); }, skin);
    const arms = [];
    for (let k = 0; k < 8; k++) {
      const a = (-157.5 + k * 45) * Math.PI / 180;
      const aj = a + (h3(k, 1, 2) - 0.5) * 0.4, dir = (k % 2 ? 1 : -1) * (h3(k, 9, 4) > 0.8 ? -1 : 1), c0 = (0.16 + h3(k, 5, 1) * 0.12) * O.curl, lift = h3(k, 2, 8) > 0.62, len = 0.85 + h3(k, 7, 3) * 0.2;
      const base = pivot(body, [Math.cos(aj) * 2.6 * s, 2.9 * s, Math.sin(aj) * 2.6 * s + 2 * s], [0, -aj, -0.243]);
      let j = base; const joints = [];
      const R0 = 2.5 * s * O.armR, L = 3.0 * s * O.armL * len;
      for (let i = 0; i < 14; i++) {
        const r0 = Math.max(R0 * (1 - i / 15.5), VS * 0.62), r1 = Math.max(R0 * (1 - (i + 1) / 15.5), VS * 0.62), ov = L + VS * 0.9, ii = i;
        SKIN.push(sculpt(j, [-r0 - VS, -r0 - VS, -r0 - VS, ov + r0, r0 + VS, r0 + VS], segIn(ov, r0 * 0.9, r0, r1 * 0.9, r1), (x, y, z, ox, oy) => {
          if (oy < 0 || y < -r0 * 0.45) { const ring = Math.floor((x + ii * L) / (1.1 * s * O.armR + VS)) % 2 === 0 && Math.abs(Math.abs(z) - r0 * 0.4) < r0 * 0.35 + VS * 0.3; return ring ? O.sucker : shade(O.sucker, 0.86); }
          return skin(x + ii * L + k * 50, y, z);
        }));
        const n = pivot(j, [L, 0, 0]); n.userData.bz = i === 0 ? 0.17 : (lift && i > 8 ? 0.2 : -0.012); n.userData.by = dir * c0 * (i / 13) ** 1.4 * 2.2; n.rotation.z = n.userData.bz; n.rotation.y = n.userData.by; joints.push(n); j = n;
      }
      arms.push({ base, ay: -aj, joints, k, dir, front: Math.sin(aj), segL: L, anchor: null, reach: 0 });
    }
    const armLen = 14 * 3.0 * s * O.armL;
    let skinT = -1;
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
        jt.rotation.y += clamp(dy, -0.25, 0.25) * w; jt.rotation.z += clamp(dz, -0.2, 0.2) * w;
        jt.rotation.y = clamp(jt.rotation.y, (jt.userData.by ?? 0) - 0.9, (jt.userData.by ?? 0) + 0.9);
        jt.rotation.z = clamp(jt.rotation.z, (jt.userData.bz ?? 0) - 0.22, (jt.userData.bz ?? 0) + 0.45);   // 아래로 꺾이는 것을 막아 팔이 바닥을 뚫지 않게
        jt.updateMatrixWorld(true);
      }
      void q;
    };
    return { root, body, rad: O.mantle * 2.6, walkV: O.mantle * 0.8, swimV: O.mantle * 3, canSwim: true, jet: true, armLen: armLen,
      /** 팔끝 닻 — 붙은 팔 수(빨판으로 버티는 힘) */
      gripCount: () => arms.filter((A) => A.anchor).length,
      releaseAll() { arms.forEach((A) => { A.anchor = null; A.cool = 0; }); },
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
        const pulse = M.swim * Math.max(0, Math.sin(t * 5)), crawl = M.walk * (1 - M.swim);
        root.updateMatrixWorld(true);
        // 눈 — 볼 곳(세상 자리)이 있으면 그쪽으로 눈동자를 돌린다
        if (M.look) for (const e of eyes) { const l = e.parent.worldToLocal(new THREE.Vector3(M.look.x, M.look.y, M.look.z)).sub(e.position); e.rotation.y += (clamp(Math.atan2(l.x, l.z) * 0.5, -0.6, 0.6) - e.rotation.y) * 0.08; }
        // 숨은 자세(통 안) — 팔은 aimArm으로 벽에 둘러 둔 그대로, 숨쉬기와 살갗만
        if (!M.hide) for (const A of arms) {
          const curlK = (1 + M.startle * 0.6 + (M.coil ?? 0)) * (1 - M.swim);   // coil = 좁은 곳(단지)에서 팔을 더 말아 넣는다
          A.base.rotation.y = lerp(A.ay, -Math.PI / 2 + (A.k - 3.5) * 0.06, M.swim);
          A.base.rotation.z = lerp(-0.243, -0.05, M.swim);
          if (!A.anchor) A.joints.forEach((jt, i) => { const w = Math.sin(t * (1.4 + crawl * 2) - i * 0.55 + A.k * 1.7);
            jt.rotation.y = jt.userData.by * curlK + A.dir * w * 0.05 * (i / 6) * (1 - M.swim * 0.8);
            jt.rotation.z = jt.userData.bz * (1 - M.swim) + Math.max(0, -w) * 0.04 * (i / 7) + M.swim * 0.012; });
          // 빨판 붙기 — 기는 동안 앞쪽 팔부터 닻을 내리고, 늘어나면 떼어 앞에 다시 붙인다
          const grip = (crawl > 0.3 || M.grip) && M.swim < 0.4 && !M.held;
          if (!grip) { A.anchor = null; continue; }
          if (A.anchor) {
            const local = body.worldToLocal(A.anchor.clone());
            const dist = Math.hypot(local.x, local.z);
            if (dist > armLen * 0.95 || (crawl > 0.3 && local.z < -armLen * 0.25 && h3(A.k, Math.floor(t * 2), 1) > 0.5)) A.anchor = null;
            else {
              ccd(A, local, 0.6);
              // 관절 하나라도 바닥 밑으로 들어가면 닻을 뗀다(다음 틀에 쉬는 자세로 돌아간다)
              const fy = (M.floorY ?? 0) - 0.4 * root.scale.y, wp = new THREE.Vector3();
              if (A.joints.some((jt) => jt.getWorldPosition(wp).y < fy)) { A.anchor = null; A.cool = t + 0.8; }   // 떼고 잠시 쉰다(바로 다시 붙였다 떼는 깜빡임 막기)
            }
          } else if (t > (A.cool ?? 0) && h3(A.k, Math.floor(t * 3), 3) > 0.55) {
            const ang = -A.ay + (M.grip ? 0 : (A.front > 0 ? 0 : 0.6) * A.dir), r = armLen * (0.55 + h3(A.k, Math.floor(t), 5) * 0.3);
            const p = new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r + 2 * s);
            const w = body.localToWorld(p.clone()); w.y = M.floorY ?? 0;
            A.anchor = M.surface ? M.surface(w) : w;
          }
        }
        const br = 1 + Math.sin(t * 2.2) * 0.05 * (1 - M.swim) - pulse * 0.18;
        mantle.scale.set(br, br * (1 - M.startle * 0.15), br); mantle.rotation.x = lerp(-0.45, -1.35, M.swim);
        const tick = (t * 5) | 0;
        if (tick !== skinT) { skinT = tick; recolor(SKIN, (i, j, k) => 0.78 + (Math.sin(t * 0.9 + i * 0.35 + k * 0.22 - j * 0.15) * 0.5 + 0.5) * 0.34 - M.startle * 0.3 + M.swim * 0.08); }
        void dt;
      } };
  }
  const OCTO = { mantle: 15, mw: 1, armL: 1, armR: 1, curl: 1, web: 1, eye: 1, papillae: 0.07, skin: [0x6a3424, 0x8a4a34, 0xb87a5a, 0x9a5a40], sucker: 0xf2e0c8, iris: 0xe8d6a0 };
  const NAKJI = { mantle: 6, mw: 0.85, armL: 1.45, armR: 0.6, curl: 1.15, web: 0.6, eye: 1.1, papillae: 0.02, skin: [0x8a6e5c, 0xa68a76, 0xc8b0a0, 0xb49a88], sucker: 0xe8d8cc, iris: 0xd8c8a0 };
  const BIGOCTO = { mantle: 28, mw: 1.05, armL: 1.15, armR: 1.1, curl: 0.9, web: 1.1, eye: 0.9, papillae: 0.12, skin: [0x6a1e14, 0x9a3a24, 0xd8a088, 0xb85a3c], sucker: 0xf0d0c0, iris: 0xd8c070 };

  /* ════ 고둥 (소라 · 보말) — 흡착면이 바닥 · 발로 미끄러진다 ════ */
  function snailFrom(S) {
    const root = new THREE.Group(), shellG = pivot(root), footG = pivot(root);
    const k = Math.log(1 / S.shrink) / (Math.PI * 2), C = (t) => { const e = Math.exp(-k * t); return [S.R0 * e * Math.cos(t), S.HS * (1 - e), S.R0 * e * Math.sin(t)]; }, rT = (t) => S.r0 * Math.exp(-k * t);
    const tubeT = (x, y, z) => { let phi = Math.atan2(z, x); if (phi < 0) phi += Math.PI * 2; for (let n = 0; n < 7; n++) { const t = phi + n * Math.PI * 2, [cx, cy, cz] = C(t); if (Math.hypot(x - cx, y - cy, z - cz) <= rT(t)) return t; } return null; };
    const spineAt = [];
    if (S.spines) for (let t = 0.7; t < Math.PI * 2 * 1.25; t += 0.78) { const [cx, cy, cz] = C(t), e = Math.exp(-k * t), out = [Math.cos(t), 0.55, Math.sin(t)], L = Math.hypot(...out); spineAt.push({ b: [cx + out[0] / L * S.r0 * e * 0.85, cy + out[1] / L * S.r0 * e * 0.85, cz + out[2] / L * S.r0 * e * 0.85], d: out.map((v) => v / L), len: (2.5 * e + 0.4) * S.spines, r: (0.6 * e + 0.14) * S.spines }); }
    const inSpine = (x, y, z) => { for (const sp of spineAt) { const px = x - sp.b[0], py = y - sp.b[1], pz = z - sp.b[2], t = px * sp.d[0] + py * sp.d[1] + pz * sp.d[2]; if (t < 0 || t > sp.len) continue; if (Math.hypot(px - t * sp.d[0], py - t * sp.d[1], pz - t * sp.d[2]) <= Math.max(VS * 0.55, sp.r * (1 - t / sp.len * 0.7))) return true; } return false; };
    const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(S.tilt, 0, 0)).invert(), rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(S.tilt, 0, 0));
    // 한 칸마다 Vector3를 만들지 않는다 — 역회전 행렬 원소로 바로 계산(빚기가 칸 수백만 번 부른다)
    const ie = inv.elements, Lp = { x: 0, y: 0, z: 0 };
    const toLocal = (x, y, z) => { const yy = y - S.cut; Lp.x = ie[0] * x + ie[4] * yy + ie[8] * z; Lp.y = ie[1] * x + ie[5] * yy + ie[9] * z; Lp.z = ie[2] * x + ie[6] * yy + ie[10] * z; return Lp; };
    const ap = new THREE.Vector3(...C(0.25)).applyMatrix4(rot); ap.y += S.cut;
    // 빚을 상자 = 실제 관 · 가시가 닿는 범위(넉넉한 어림 상자는 칸이 열 배 넘게 늘었다)
    const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], grow = (q, r) => { const w = q.clone().applyMatrix4(rot); w.y += S.cut; bb[0] = Math.min(bb[0], w.x - r); bb[1] = Math.min(bb[1], w.y - r); bb[2] = Math.min(bb[2], w.z - r); bb[3] = Math.max(bb[3], w.x + r); bb[4] = Math.max(bb[4], w.y + r); bb[5] = Math.max(bb[5], w.z + r); };
    for (let t = 0; t < Math.PI * 14; t += 0.08) grow(new THREE.Vector3(...C(t)), rT(t) + VS);
    for (const sp of spineAt) grow(new THREE.Vector3(sp.b[0] + sp.d[0] * sp.len, sp.b[1] + sp.d[1] * sp.len, sp.b[2] + sp.d[2] * sp.len), sp.r + VS);
    const ext = Math.max(-bb[0], bb[3], -bb[2], bb[5]);
    sculpt(shellG, [bb[0], 0, bb[2], bb[3], bb[4], bb[5]], (x, y, z) => { if (y < VS * 0.5) return false; const p = toLocal(x, y, z); return tubeT(p.x, p.y, p.z) !== null || inSpine(p.x, p.y, p.z); }, (x, y, z, ox, oy) => {
      const p = toLocal(x, y, z), t = tubeT(p.x, p.y, p.z);
      if (oy < 0 && y < VS * 1.6) { const dx = x - ap.x, dz = z - ap.z, r = Math.hypot(dx, dz); if (r < S.r0 * 0.78) { const f = (Math.log(r + 0.2) * S.opSpiral + Math.atan2(dz, dx) / (Math.PI * 2) + 10) % 1; return r < S.r0 * 0.25 ? S.col.opCore : f < 0.22 ? S.col.opGroove : S.col.op; } return S.col.lip; }
      if (t === null) return S.col.spine;
      return S.color(t, p, h3(Math.round(x / VS), Math.round(y / VS), Math.round(z / VS)));
    });
    const fl = S.R0 * 1.9, fw = S.R0 * 1.05, fh = Math.max(S.r0 * 0.22, VS * 1.5);
    sculpt(footG, [-fw - 1, 0, -fl - 1, fw + 1, fh + 1, fl + 1], (x, y, z) => y >= VS * 0.5 && (x / fw) ** 2 + ((z - S.R0 * 0.15) / fl) ** 2 + ((y - VS) / fh) ** 2 <= 1, (x, y, z, ox, oy) => (oy < 0 ? S.col.sole : h3(Math.round(x / VS), 3, Math.round(z / VS)) > 0.7 ? S.col.footSpot : S.col.foot));
    const tents = [];
    for (const sd of [-1, 1]) { const tp = pivot(footG, [sd * fw * 0.35, fh * 0.9, S.R0 * 0.15 + fl * 0.85], [0, -Math.PI / 2 + sd * 0.4, 0.45]); limb(tp, [0, 0, 0], [0, 0, 0], [[S.R0 * 0.9, S.r0 * 0.09, S.r0 * 0.09, S.r0 * 0.03, S.r0 * 0.03, null, () => S.col.foot]]); tents.push(tp); }
    const opG = pivot(footG, [0, fh * 1.1, S.R0 * 0.15 - fl * 0.72], [0.5, 0, 0]);
    sculpt(opG, [-S.r0, -0.5, -S.r0, S.r0, 0.6, S.r0], (x, y, z) => x * x + z * z <= (S.r0 * 0.6) ** 2 && Math.abs(y) <= Math.max(S.r0 * 0.1, VS * 0.55), (x, y, z) => { const r = Math.hypot(x, z), f = (Math.log(r + 0.2) * S.opSpiral + Math.atan2(z, x) / (Math.PI * 2) + 10) % 1; return f < 0.22 ? S.col.opGroove : S.col.op; });
    let out = 0;
    return { root, body: shellG, rad: ext * 1.1, walkV: S.R0 * 0.35, swimV: S.R0 * 0.35, canSwim: false, clings: true,
      anim(t, M) {
        out = lerp(out, M.walk * (1 - M.startle) * (M.held ? 0 : 1), 0.08); const o = Math.max(0.001, out);
        footG.scale.set(o, Math.max(0.001, Math.min(1, out * 1.4)), o * (1 + Math.sin(t * 3) * 0.05));
        shellG.position.y = fh * out * 0.9; shellG.position.z = -S.R0 * 0.2 * out;
        shellG.rotation.z = Math.sin(t * 1.6) * 0.06 * out; shellG.rotation.x = -0.06 * out + Math.sin(t * 2.6) * 0.02 * out;
        tents.forEach((tp, i) => { tp.rotation.z = 0.45 + Math.sin(t * 2.1 + i * 2) * 0.25; tp.rotation.y = (i ? 1 : -1) * 0.4 - Math.PI / 2 + Math.sin(t * 1.3 + i) * 0.2; });
      } };
  }
  const TURBO = { R0: 2.5, r0: 2.8, HS: 7.6, shrink: 0.45, spines: 1, tilt: -Math.PI / 2 + 0.85, cut: 1.55, opSpiral: 2.2, h: 9,
    color: (t, p, n) => (n > 0.9 ? 0x4e6a3a : n < 0.08 ? 0x2a2616 : Math.floor(t * 9) % 4 === 0 ? 0x6b6440 : 0x4a4525),
    col: { spine: 0x7a7048, op: 0xeceadf, opGroove: 0xa8a890, opCore: 0x9aa86a, lip: 0xd8d4c0, foot: 0x4a4436, footSpot: 0x8a7a5a, sole: 0xc8b88a } };
  const BOMAL = { R0: 1.0, r0: 0.95, HS: 2.6, shrink: 0.6, spines: 0, tilt: -Math.PI / 2 + 1.05, cut: 0.55, opSpiral: 4.5, h: 3,
    color: (t, p, n) => { const band = Math.floor((p.y + 5) * 6) % 3 === 0; return n > 0.92 ? 0x6a6a58 : band ? 0x4a4a40 : n < 0.3 ? 0x1e2020 : 0x2c2e2a; },
    col: { spine: 0x3a3a34, op: 0x6a4a2a, opGroove: 0x4a321a, opCore: 0x7a5a36, lip: 0xc8ccc8, foot: 0x3a3a34, footSpot: 0x6a6a5a, sole: 0x8a8a7a } };

  /* ════ 장어 (붕장어 · 갯장어 · 먹장어) — 길 따라가기 · 물결은 간 거리로 ════ */
  function eelFrom(E) {
    const root = new THREE.Group(), N = 18, segL = E.len / N;
    const head = pivot(root, [0, E.maxR * 1.05, E.len * 0.35], [0, Math.PI / 2, 0]);
    const joints = []; let j = head;
    for (let i = 0; i < N; i++) {
      const s0 = i / N, s1 = (i + 1) / N, r0 = E.maxR * E.prof(s0), r1 = E.maxR * E.prof(s1), ov = segL + VS * 0.6;
      sculpt(j, [-VS * 2, -r0 - E.finH - VS, -r0 - VS, ov + VS, r0 + E.finH + VS, r0 + VS], (x, y, z) => {
        const tt = clamp(x / segL, 0, 1), r = Math.max(VS * 0.55, r0 + (r1 - r0) * tt), s = s0 + (s1 - s0) * tt;
        if (x < -VS * 0.3 || x > ov) return false;
        return (y / r) ** 2 + (z / (r * E.flat)) ** 2 <= 1 || (Math.abs(z) <= VS * 0.55 && ((s > E.dorsal && y > 0 && y <= r + E.finH * E.finProf(s)) || (s > E.anal && y < 0 && y >= -r - E.finH * E.finProf(s))));
      }, (x, y, z) => E.color(s0 + (s1 - s0) * clamp(x / segL, 0, 1), y / Math.max(r0, VS), z / Math.max(r0, VS), x + i * segL));
      if (i === 0 && E.head) E.head(j, r0);
      const n = pivot(j, [segL, 0, 0]); n.userData.by = E.rest(i / N); n.rotation.y = n.userData.by; joints.push(n); j = n;
    }
    const slime = [];
    if (E.slime) for (let q = 0; q < 8; q++) { const g = pivot(joints[2 + q * 2], [0, E.maxR * (h3(q, 1, 1) > 0.5 ? 1 : -1) * 0.9, E.maxR * (h3(q, 2, 2) - 0.5) * 1.6]); sculpt(g, [-1, -1, -1, 1, 1, 1].map((v) => v * E.maxR * 0.7), (x, y, z) => x * x + y * y + z * z <= (E.maxR * 0.55) ** 2, () => 0xe8eef0); g.scale.setScalar(0.001); slime.push(g); }
    // 길 따라가기 — (간 거리, 머리 방향) 기록 · 마디 i는 dist − i·segL 자리의 방향을 따른다
    const hist = []; let lastD = -1;
    const headingAt = (d) => { if (!hist.length) return 0; for (let q = hist.length - 1; q >= 0; q--) if (hist[q][0] <= d) return hist[q][1]; return hist[0][1]; };
    return { root, body: head, rad: E.len * 0.45, walkV: E.len * 0.25, swimV: E.len * 0.6, canSwim: true, slippery: true,
      /** 길 따라 눕기용 — 머리가 뿌리 앞 몇 cm에 있나 · 몸길이(cm) · 몸 굵기(cm) */
      track: { headZ: E.len * 0.35, len: E.len, r: E.maxR },
      anim(t, M) {
        const mv = Math.max(M.walk, M.swim), thrash = Math.max(M.startle, M.held ? 0.8 : 0);
        const lift = (E.lift || 0) * (0.5 + 0.5 * Math.sin(t * 0.8)) * (1 - mv) + thrash * (E.lift || 0) * 2.5;
        const dist = M.dist ?? 0, hd = M.heading ?? 0;
        if (dist - lastD > segL * 0.25 || lastD < 0) { hist.push([dist, hd]); lastD = dist; if (hist.length > 400) hist.shift(); }
        const ph = t * (2 + thrash * 8) + (dist / (E.len * 0.7)) * Math.PI * 2, amp = 0.05 + mv * 0.16 + thrash * 0.22;
        let prev = hd;
        if (M.track) {
          // 길 따라 눕기(통발 안) — 몸은 머리가 지나온 길을 그대로 밟는다. 쉬는 굽음 · 물결 · 굽힘 상한 없이(벽을 따라 꺾이는 길도 그대로)
          joints.forEach((jt, i) => { const hi = headingAt(dist - (i + 1) * segL); let d = hi - prev; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; prev = hi;
            jt.rotation.y = d + Math.sin(ph - (i / N) * 9) * (0.015 * (1 + thrash * 3) + mv * 0.05); jt.rotation.z = 0; });
          head.rotation.z = 0;
          slime.forEach((g) => g.scale.setScalar(0.001));   // 가만히 누운 몸 — 점액 방울 없음
          return;
        }
        joints.forEach((jt, i) => { const u = i / N, hi = headingAt(dist - (i + 1) * segL), follow = mv > 0.2 ? clamp(hi - prev, -0.5, 0.5) * mv : 0; prev = hi;
          jt.rotation.y = jt.userData.by * (1 - mv * 0.8) * (1 + thrash * E.coilOnStartle) + Math.sin(ph - u * 9) * amp * (0.3 + u) + follow;
          jt.rotation.z = i < 3 ? lift / 3 : 0; });
        head.rotation.z = -lift; slime.forEach((g, q) => g.scale.setScalar(Math.max(0.001, M.startle * (0.6 + 0.4 * h3(q, 5, 5)))));
      } };
  }
  const CONGER = { lift: 0.12, len: 60, maxR: 2.0, flat: 0.85, finH: 0.8, dorsal: 0.2, anal: 0.42, prof: (s) => (s < 0.06 ? 0.55 + s * 7 : 1 - Math.max(0, s - 0.35) * 1.25), finProf: (s) => Math.min(1, (s - 0.2) * 3), rest: (u) => Math.sin(u * 7) * 0.16, coilOnStartle: 0.6,
    color: (s, yy, zz, x) => (yy < -0.35 ? 0xe2ddc8 : Math.abs(yy) < 0.2 && Math.abs(Math.abs(zz) - 0.85) < 0.3 && Math.floor(x / 1.6) % 2 === 0 ? 0xf0ece0 : yy > 1.05 ? 0x3a3428 : 0x7a6a48) };
  const PIKE = { ...CONGER, len: 70, maxR: 1.9, color: (s, yy) => (yy < -0.35 ? 0xe8e4d4 : yy > 1.0 ? 0x5a5a4a : 0x9a9a7a) };
  const HAG = { len: 45, maxR: 1.9, flat: 1, finH: 0.6, dorsal: 0.75, anal: 0.8, slime: true, prof: (s) => (s < 0.05 ? 0.75 + s * 5 : 1 - Math.max(0, s - 0.7) * 1.6), finProf: (s) => Math.min(1, (s - 0.75) * 5), rest: (u) => 0.32 + Math.sin(u * 5) * 0.08, coilOnStartle: 1.2,
    color: (s, yy, zz, x) => (yy < -0.5 ? 0xb89aa8 : Math.abs(yy + 0.1) < 0.18 && Math.abs(Math.abs(zz) - 0.95) < 0.25 && Math.floor(x / 1.2) % 3 === 0 ? 0xe8dcdc : 0x8a6a80) };
  const eelHead = (dark, barbels) => (j, r) => {
    if (barbels) { for (let b = 0; b < 6; b++) { const a = (b / 6) * Math.PI * 2; limb(j, [-r * 0.6, Math.sin(a) * r * 0.5, Math.cos(a) * r * 0.5], [0, Math.PI + Math.cos(a) * 0.4, Math.sin(a) * 0.4], [[r * 0.6, 0.14, 0.14, 0.08, 0.08, null, () => 0xc8a8b8]]); } return; }
    for (const sd of [-1, 1]) { const e = pivot(j, [r * 0.8, r * 0.35, sd * r * 0.7]); sculpt(e, [-0.6, -0.6, -0.6, 0.6, 0.6, 0.6], (x, y, z) => x * x + y * y + z * z <= 0.42 ** 2, () => dark); }
  };

  /* ════ 물고기 — 옆모습 그림을 부풀려 몸을 빚는다 · 헤엄 방식대로 마디 수 ════ */
  function fishFrom(F) {
    const P = pix(F.art); if (!P) return null;
    const Kc = F.len / P.w, N = F.segs, segL = F.len / N;
    const A = (x, y) => (x >= 0 && y >= 0 && x < P.w && y < P.h && P.d[(y * P.w + x) * 4 + 3] > 140);
    const dist = new Float32Array(P.w * P.h);
    for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) dist[y * P.w + x] = A(x, y) ? 1e9 : 0;
    for (let pass = 0; pass < 2; pass++) for (let y0 = 0; y0 < P.h; y0++) for (let x0 = 0; x0 < P.w; x0++) { const x = pass ? P.w - 1 - x0 : x0, y = pass ? P.h - 1 - y0 : y0, d = pass ? 1 : -1, i = y * P.w + x; if (!dist[i]) continue; const a = (x + d >= 0 && x + d < P.w) ? dist[i + d] : 0, b = (y + d >= 0 && y + d < P.h) ? dist[i + d * P.w] : 0; dist[i] = Math.min(dist[i], a + 1, b + 1); }
    let sy = 0, n0 = 0; for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) if (A(x, y)) { sy += y; n0++; }
    const cy = sy / Math.max(1, n0), H = P.h * Kc;
    const sample = (s, y) => { const px = Math.floor(s / Kc), py = Math.floor(cy - y / Kc); if (!A(px, py)) return -1; return dist[py * P.w + px] * Kc; };
    const root = new THREE.Group(), lie = pivot(root), head = pivot(lie, [0, 0, F.len * 0.45], [0, Math.PI / 2, 0]);
    const joints = [], pec = [], gill = []; let j = head;
    for (let i = 0; i < N; i++) {
      const s0 = i * segL, ov = segL + VS * 0.6;
      sculpt(j, [-VS, -H * 0.6, -F.len * 0.12, ov, H * 0.6, F.len * 0.12], (x, y, z) => { if (x < -VS * 0.3 || x > ov) return false; const d = sample(s0 + x, y); if (d < 0) return false; return Math.abs(z) <= Math.max(VS * 0.5, Math.min(F.maxW, d * F.inflate)); },
        (x, y, z) => (F.bottom && z < -VS * 0.5 ? 0xe6e2d8 : artAvg(F.art, (s0 + x) / F.len, (cy - y / Kc) / P.h, VS / F.len, VS / H) ?? 0x606060));
      if (i === 0) for (const sd of [-1, 1]) {
        const gx = F.len * 0.22;
        const pf = pivot(j, [gx + F.len * 0.02, -F.len * 0.03, sd * F.maxW * 0.95], [0, sd * 0.4, 0]); sculpt(pf, [-0.2, -F.len * 0.06, -0.3, F.len * 0.13, F.len * 0.06, 0.3], (x, y, z) => x >= 0 && x <= F.len * 0.11 && Math.abs(y) <= F.len * 0.012 + x * 0.35 && Math.abs(z) <= VS * 0.55, (x, y) => artAvg(F.art, 0.3, (cy - (y - F.len * 0.03) / Kc) / P.h, VS / F.len, VS / H) ?? 0x505050); pec.push({ p: pf, sd });
        const gc = pivot(j, [gx - F.len * 0.03, F.len * 0.01, sd * F.maxW * 0.9]); sculpt(gc, [-0.2, -F.len * 0.07, -0.3, F.len * 0.06, F.len * 0.07, 0.3], (x, y, z) => x >= 0 && x <= F.len * 0.05 && Math.abs(y) <= F.len * 0.06 && Math.abs(z) <= VS * 0.55, (x, y) => artAvg(F.art, 0.22, (cy - y / Kc) / P.h, VS / F.len, VS / H) ?? 0x505050); gill.push({ p: gc, sd });
      }
      const n = pivot(j, [segL, 0, 0]); joints.push(n); j = n;
    }
    const hist = []; let lastD = -1, cStart = 0, cDir = 1;
    const headingAt = (d) => { for (let q = hist.length - 1; q >= 0; q--) if (hist[q][0] <= d) return hist[q][1]; return hist.length ? hist[0][1] : 0; };
    return { root, body: lie, rad: F.len * 0.75, walkV: 0, swimV: F.len * 1.2, canSwim: true, fish: true,
      /** 놀람 — 몸을 C자로 접었다 튕긴다 */
      cStart(dir) { cStart = 1; cDir = dir >= 0 ? 1 : -1; },
      anim(t, M, dt) {
        const water = M.water ?? 0, out = 1 - water;
        // 물속에서는 등이 위(바로 선다) · 물 밖(바구니 · 바닥)에서는 옆으로 쓰러진다 · 넙치 · 가자미는 늘 누워 있다
        const lieK = F.bottom ? 1 : out;
        lie.rotation.z = lieK * Math.PI / 2 * 0.97; lie.position.y = F.bottom ? F.maxW : out * F.maxW + water * H * 0.5;
        const flop = (Math.max(M.startle, M.held ? 0.6 : 0)) * out * Math.max(0, Math.sin(t * 6)) ** 3; lie.position.y += flop * F.len * 0.15;
        const dist = M.dist ?? 0, hd = M.heading ?? 0;
        if (dist - lastD > segL * 0.25 || lastD < 0) { hist.push([dist, hd]); lastD = dist; if (hist.length > 200) hist.shift(); }
        if (cStart > 0) cStart = Math.max(0, cStart - (dt || 0.016) * 3.5);
        const c = cStart > 0.5 ? (1 - cStart) * 2 : cStart * 2;   // 접고(0 → 1) 튕긴다(1 → 0)
        const beat = water * (0.25 + M.swim * 0.6 + M.startle * 0.5), ph = t * (3 + M.startle * 10) + (dist / (F.len * F.stride)) * Math.PI * 2;
        let prev = hd;
        joints.forEach((jt, i) => { const u = (i + 1) / N, env = F.envelope(u), hi = headingAt(dist - (i + 1) * segL), follow = water * clamp(hi - prev, -0.6, 0.6); prev = hi;
          jt.rotation.y = Math.sin(ph - u * 3.5) * beat * env + follow + cDir * c * 0.9 / N * (cStart > 0.5 ? 1 : -0.6) + out * (Math.sin(t * 9 + u * 2) * 0.35 * flop); });
        pec.forEach((pp) => { pp.p.rotation.y = pp.sd * (0.4 + Math.sin(t * (4 + M.swim * 6) + pp.sd) * 0.35); });
        gill.forEach((g) => { g.p.rotation.y = -g.sd * (0.05 + Math.max(0, Math.sin(t * (water ? 2.5 : 4))) * (water ? 0.18 : 0.35)); });
      } };
  }
  /** 헤엄 방식(마디 수 · 휨 몫) — 돔 · 전갱이 = 뒤 1/3만 · 우럭 · 농어 = 뒤 절반 · 참치 · 방어 = 꼬리자루만 */
  const SWIM = {
    carangiform: { segs: 3, stride: 0.9, envelope: (u) => (u < 0.5 ? 0.08 : u < 0.8 ? 0.35 : 0.9) },
    subcarangiform: { segs: 4, stride: 0.8, envelope: (u) => 0.15 + u * u * 0.8 },
    thunniform: { segs: 3, stride: 1.1, envelope: (u) => (u < 0.7 ? 0.03 : 1.0) },
    // 넙치 · 가자미 — 물속에서도 눈 있는 쪽을 위로 누워 지낸다(바닥에 붙고, 몸을 위아래로 물결쳐 헤엄친다) · 아래 면은 희다
    flat: { segs: 3, stride: 0.8, envelope: (u) => 0.2 + u * 0.5, bottom: true },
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
    let cl = 0, skinT = -1;
    return { root, body, rad: len * 1.0, walkV: len * 0.2, swimV: len * 0.75, canSwim: true,
      anim(t, M) {
        const f = 3 + M.swim * 8, amp = 0.25 + M.swim * 0.35;
        fins.forEach((F) => { F.fp.rotation.z = F.sd * Math.sin(t * f - F.q * 0.9) * amp; });
        arms.forEach((A, k) => { A[0].rotation.y = -Math.PI / 2 + (k - 3.5) * 0.18 * (1 - M.swim * 0.7) + Math.sin(t * 1.5 + k) * 0.05; A[0].rotation.z = -0.25 + M.swim * 0.2; });
        cl = lerp(cl, Math.max(M.startle, M.held ? 0.6 : 0), 0.2);
        const tick = (t * 5) | 0;
        if (tick !== skinT) { skinT = tick; recolor(SKIN, (i, j, k) => 0.82 + (Math.sin(t * 2.2 - k * 0.45 + i * 0.1) * 0.5 + 0.5) * 0.26 + cl * (Math.sin(t * 12) > 0 ? 0.55 : -0.35)); }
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
    let bristle = 0;
    return { root, body, rad: R + U.spL, walkV: R * 0.08, swimV: R * 0.08, canSwim: false, clings: true,
      anim(t, M) {
        bristle = lerp(bristle, Math.max(M.startle, M.held ? 0.6 : 0), 0.12);
        const fx = Math.cos(M.threat ?? 0), fz = -Math.sin(M.threat ?? 0);
        for (const S of spines) {
          const wave = Math.sin(t * (0.9 + M.walk * 2.2) + S.dx * 3 + S.dz * 2) * (0.07 + M.walk * 0.12);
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
    const hist = []; let lastD = -1, coil = 0;
    const headingAt = (d) => { if (!hist.length) return 0; for (let q = hist.length - 1; q >= 0; q--) if (hist[q][0] <= d) return hist[q][1]; return hist[0][1]; };
    return { root, body: head, rad: Wm.len * 0.4, walkV: Wm.len * 0.12, swimV: Wm.len * 0.3, canSwim: true, slippery: true,
      anim(t, M) {
        const mv = Math.max(M.walk, M.swim);
        coil = lerp(coil, Math.max(M.startle, M.held ? 0.7 : 0), 0.08);
        const dist = M.dist ?? 0, hd = M.heading ?? 0;
        if (dist - lastD > segL * 0.25 || lastD < 0) { hist.push([dist, hd]); lastD = dist; if (hist.length > 300) hist.shift(); }
        const ph = t * (2.5 + coil * 6) + (dist / (Wm.len * 0.5)) * Math.PI * 2;
        let prev = hd;
        joints.forEach((jt, i) => { const u = i / N, hi = headingAt(dist - (i + 1) * segL), follow = mv > 0.2 ? clamp(hi - prev, -0.5, 0.5) * mv : 0; prev = hi;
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
      case 'ligia_exotica': return S((k) => smallCrab('forage_ligia_exotica', 2.6 * k, [0x4a4a46, 0x8a8a80]), 'forage_ligia_exotica', 3, 0.08);
      case 'pandalus_hypsinotus': return S((k) => buildShrimp(13 * k), 'forage_pandalus_hypsinotus', 13, 0.19);
      case 'octopus_vulgaris': return S((k) => octoFrom({ ...OCTO, mantle: 15 * k }), 'forage_octopus_vulgaris', 15, 0.7);
      case 'octopus_minor': return S((k) => octoFrom({ ...NAKJI, mantle: 6 * k }), 'forage_octopus_minor', 6, 0.22);
      case 'turbo_cornutus': return S((k) => snailFrom(scaleSnail(TURBO, k)), 'forage_turbo_cornutus', 9, 0.2);
      case 'omphalius_rusticus': return S((k) => snailFrom(scaleSnail(BOMAL, k)), 'forage_omphalius_rusticus', 3, 0.065);
      case 'haliotis_discus': return S((k) => domeFrom({ art: 'forage_haliotis_discus', len: 10 * k, profile: 'dome', rim: 0x6a5a48, foot: 0x3a3428 }), 'forage_haliotis_discus', 10, 0.2);
      case 'haliotis_diversicolor': return S((k) => domeFrom({ art: 'forage_haliotis_diversicolor', len: 6 * k, profile: 'dome', rim: 0x6a5a48, foot: 0x4a4436 }), 'forage_haliotis_diversicolor', 6, 0.13);
      case 'cellana_grata': return S((k) => domeFrom({ art: 'forage_cellana_grata', len: 4 * k, profile: 'cone', rim: 0x8a7a5a, foot: 0x6a5a48 }), 'forage_cellana_grata', 4, 0.09);
      case 'aplysia_kurodai': return S((k) => domeFrom({ art: 'forage_aplysia_kurodai', len: 18 * k, profile: 'soft', rim: 0x5a4a3a, foot: 0x4a3a2c }), 'forage_aplysia_kurodai', 18, 0.3);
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
        return S((k, spec, art) => fishFrom({ art, len: 30 * k, maxW: 3.0 * k, inflate: 0.4, ...sw }), 'fish_' + id, 30, 0.42);
      }
    }
  }
  function scaleSnail(S, k) { return { ...S, R0: S.R0 * k, r0: S.r0 * k, HS: S.HS * k, cut: S.cut * k }; }

  /**
   * 한 마리를 빚는다. sizeCm = 그 생물 크기(등딱지 폭 · 몸길이 · 몸통 — 종마다 기준이 다르다).
   * @param {{ id: string, isFish?: boolean, sizeCm?: number, sex?: 'M'|'F', berried?: boolean, artKey?: string }} spec
   */
  function build(spec) {
    const R = recipe(spec.id, !!spec.isFish);
    if (!R) return null;
    const art = spec.artKey ?? R.art;
    const k = clamp((spec.sizeCm ?? R.base) / R.base, 0.3, 3);
    PAL = makePalette(art);
    VS = R.fit * k;
    let c = null;
    try { c = R.make(k, spec, art); } finally { PAL = null; }
    if (!c) return null;
    c.root.scale.setScalar(0.01);   // cm → m
    c.id = spec.id;
    return c;
  }
  return { build, has: (id, isFish) => !!recipe(id, !!isFish) };
}
