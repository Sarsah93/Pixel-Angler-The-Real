/**
 * @file handRig.mjs
 * @description 415 손질 3D — 장갑 낀 손 하나. 매끈한 덩이(캡슐 섞기)를 한 번 떠서 뼈대에 입힌다 — 자세는 관절 각으로만 바꾼다.
 * 손 자리: 원점 = 손목 · +y = 손가락 쪽 · −z = 손바닥이 보는 쪽 · +x = 엄지 쪽(왼손). 오른손은 x를 뒤집는다.
 */
const F = [ // 손가락 — [뿌리 x, y, 마디 셋, 반지름 뿌리/끝, 벌림]
  { x: 2.95, y: 9.1, l: [4.5, 2.6, 2.2], r: [0.98, 0.78], s: -0.10 }, { x: 0.98, y: 9.45, l: [4.9, 3.0, 2.3], r: [1.0, 0.80], s: -0.03 },
  { x: -1.0, y: 9.15, l: [4.5, 2.8, 2.3], r: [0.95, 0.76], s: 0.05 }, { x: -2.85, y: 8.45, l: [3.6, 2.1, 2.0], r: [0.85, 0.67], s: 0.14 }];
const TH = { p: [2.5, 2.4, -0.7], l: [3.9, 3.0, 2.5], r: [1.35, 0.95] };

/** 겉면 뜨기 — 부호 거리장 하나에서 매끈한 그물(surface nets) */
function skinNet(sdf, lo, hi, h) {
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h) + 1), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) D[o] = sdf(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const ox = 1, oy = nx, oz = nx * ny, C = [0, ox, oy, ox + oy, oz, ox + oz, oy + oz, ox + oy + oz], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + j * oy + k * oz; let m = 0; for (let c = 0; c < 8; c++) if (D[o + C[c]] < 0) m |= 1 << c; if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, q = 0; for (const [a, b] of E) { if (((m >> a) & 1) === ((m >> b) & 1)) continue; const t = D[o + C[a]] / (D[o + C[a]] - D[o + C[b]]); x += (a & 1) + t * ((b & 1) - (a & 1)); y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2)); q++; }
    id[o] = pos.length / 3; pos.push(lo[0] + (i + x / q) * h, lo[1] + (j + y / q) * h, lo[2] + (k + z / q) * h);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + j * oy + k * oz, s = D[o] < 0;
    if (s !== D[o + ox] < 0) quad(id[o - oy - oz], id[o - oz], id[o], id[o - oy], s);
    if (s !== D[o + oy] < 0) quad(id[o - ox - oz], id[o - ox], id[o], id[o - oz], s);
    if (s !== D[o + oz] < 0) quad(id[o - ox - oy], id[o - oy], id[o], id[o - ox], s);
  }
  return { pos, idx };
}
const WRIST = 16, ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** 위팔 · 아래팔 길이(cm) */
const UPPER = 30, FORE = 26;
/** 손 크기 */
export const SCALE = 0.87;
const TD = [0.70, 0.70, -0.14];
/** 마디 치수(왼손 기준) — 풀이가 그림과 같은 뼈대를 쓴다 */
export const RIG = { fingers: [...F.map((f) => ({ base: [f.x, f.y, 0.1], seg: f.l.map((l) => [-Math.sin(f.s) * l, Math.cos(f.s) * l, 0]), r: f.r })), { base: TH.p, seg: TH.l.map((l) => TD.map((v) => v * l)), r: TH.r }] };

let CACHE = null;
/** 편 손의 그물 · 뼈마다의 무게(두 손이 함께 쓴다) */
function build() {
  if (CACHE) return CACHE;
  // 뼈대(편 자세) — 0 손바닥 · 손가락 넷 × 3 · 엄지 3
  const bones = [{ p: [0, 0, 0], q: null, parent: -1 }], caps = [];
  F.forEach((f, i) => { let par = 0, base = [f.x, f.y, 0.1]; const d = [-Math.sin(f.s), Math.cos(f.s), 0]; f.l.forEach((l, k) => { const id = bones.length; bones.push({ p: base, parent: par, z: k === 0 ? f.s : 0 }); const e = [base[0] + d[0] * l, base[1] + d[1] * l, base[2]], ra = f.r[0] + (f.r[1] - f.r[0]) * k / 3, rb = f.r[0] + (f.r[1] - f.r[0]) * (k + 1) / 3; caps.push({ a: base, b: e, ra, rb, bone: id, f: i }); base = e; par = id; }); });
  const td = TD; { let par = 0, base = TH.p; TH.l.forEach((l, k) => { const id = bones.length; bones.push({ p: base, parent: par }); const e = base.map((v, q) => v + td[q] * l); caps.push({ a: base, b: e, ra: TH.r[0] + (TH.r[1] - TH.r[0]) * k / 3, rb: TH.r[0] + (TH.r[1] - TH.r[0]) * (k + 1) / 3, bone: id, f: 4 }); base = e; par = id; }); }
  bones.push({ p: [0, 0.4, 0], parent: 0 }); // 16 = 손목(팔 쪽으로 꺾인다)
  const cap = (x, y, z, c) => { const bx = c.b[0] - c.a[0], by = c.b[1] - c.a[1], bz = c.b[2] - c.a[2], px = x - c.a[0], py = y - c.a[1], pz = z - c.a[2], t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return [Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (c.ra + (c.rb - c.ra) * t), t]; };
  const palm = (x, y, z) => { // 손바닥 — 둥근 상자 + 엄지 두덩 + 손목
    const w = 3.05 + 0.10 * y, qx = Math.abs(x - 0.05) - (w - 1.15), qy = Math.abs(y - 5.2) - 3.7, qz = Math.abs(z) - 0.12, d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0) * 1.05) + Math.min(Math.max(qx, qy, qz), 0) - 1.22;
    const m = Math.hypot((x - 2.2) / 1.5, (y - 3.5) / 2.5, (z + 0.75) / 1.2) - 1, m2 = Math.hypot((x + 2.1) / 1.4, (y - 3.6) / 2.8, (z + 0.6) / 1.0) - 1, wr = Math.hypot(x / 1.18, z) - 2.05 + Math.max(0, y - 1.5) * 0.9;
    return smin(smin(smin(d, m * 1.1, 1.0), m2 * 0.9, 0.9), Math.max(wr, -y - 4.5), 1.6);
  };
  const sdf = (x, y, z) => { let pd = palm(x, y, z), fd = 9; for (let i = 0; i < 5; i++) { let d = 9; for (const c of caps) if (c.f === i) d = smin(d, cap(x, y, z, c)[0], 0.25); const root = i < 4 ? 0.9 : 1.5; fd = Math.min(fd, smin(pd, d, y < 11 || i === 4 ? root : 0.2)); } return Math.min(pd, fd); };
  const lo = [-6, -4.2, -3.6], hi = [10.8, 21.5, 2.8], h = 0.24, { pos, idx } = skinNet(sdf, lo, hi, h), n = pos.length / 3, nor = new Float32Array(pos.length), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), e = 0.08;
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; const g = [sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)], l = Math.hypot(...g) || 1; g.forEach((q, k) => { nor[v * 3 + k] = q / l; });
    const W = [[0, Math.exp(-Math.max(0, palm(x, y, z)) * 3.2) * (1 - ss(8.4, 10.8, y)) * ss(-0.6, 1.6, y)], [WRIST, 1 - ss(-0.6, 1.6, y)]]; for (const c of caps) { const [d, t] = cap(x, y, z, c), near = Math.exp(-Math.max(0, d) * (c.f === 4 ? 2.4 : 6)) * (t <= 0 ? 0.5 : 1); W.push([c.bone, near * (c.f === 4 ? (c.bone === 13 ? 0.04 + 0.96 * ss(0, 0.75, t) : 1) : ss(7.6, 10.2, y)) * ss(-0.6, 1.6, y)]); }
    W.sort((a, b) => b[1] - a[1]); const s = W.slice(0, 4).reduce((a, b) => a + b[1], 0) || 1; for (let k = 0; k < 4; k++) { si[v * 4 + k] = W[k][0]; sw[v * 4 + k] = W[k][1] / s; }
  }
  return (CACHE = { pos, idx, nor, si, sw, bones });
}

/** 바라는 자세 — 손가락마다 [뿌리 · 가운데 · 끝 굽힘(rad), 벌림] · 엄지 [손바닥 쪽으로 숙임, 비틂, 검지 쪽으로 모음, 마디 굽힘 둘]. 실제 각은 handSolve가 닿는 데까지로 고친다 */
export const POSE = {
  press: { f: [[0.10, 0.22, 0.14, -0.06], [0.06, 0.2, 0.12, 0], [0.08, 0.22, 0.14, 0.05], [0.14, 0.26, 0.16, 0.1]], t: [0.1, 0, 0.05, 0.1, 0.1] },
  /** 살 위에 납작하게 얹은 손 — 엄지도 검지 옆에 붙여 껍질 위에 둔다 */
  hold: { f: [[0.10, 0.22, 0.14, 0], [0.06, 0.2, 0.12, 0], [0.08, 0.22, 0.14, 0.02], [0.14, 0.26, 0.16, 0.05]], t: [0.12, 0, 0.42, 0.12, 0.1] },
  /** 머리를 덮어 누른 손 — 손가락은 머리 등을 넘어 둥글게 굽는다 */
  cup: { f: [[0.3, 0.5, 0.3, 0], [0.28, 0.5, 0.3, 0], [0.32, 0.52, 0.32, 0.02], [0.38, 0.55, 0.34, 0.06]], t: [0.12, 0, 0.12, 0.15, 0.12] },
  /** 검지 · 중지로 문지르고 나머지는 접는다 */
  point: { f: [[0.12, 0.3, 0.2, 0.03], [0.12, 0.3, 0.2, 0], [0.5, 0.9, 0.5, 0], [0.7, 1.1, 0.6, 0.02]], t: [0.35, 0.1, 0.45, 0.3, 0.3] },
  /** 검지 · 중지로 걸어 당기고 나머지는 손바닥에 꼭 접는다 */
  hook: { f: [[0.12, 0.35, 0.25, 0.03], [0.12, 0.35, 0.25, 0], [1.25, 1.6, 0.9, 0], [1.35, 1.7, 1.0, 0.02]], t: [0.3, 0.1, 0.3, 0.25, 0.25] },
  /** 손끝만 가볍게 얹은 손 — 검지 · 중지 · 약지 끝으로 누른다 */
  tips: { f: [[0.25, 0.6, 0.4, -0.05], [0.25, 0.65, 0.42, 0], [0.4, 0.85, 0.5, 0.05], [0.8, 1.2, 0.7, 0.05]], t: [0.1, 0, 0.3, 0.2, 0.2] },
  /** 엄지와 검지 옆으로 좁은 끝을 꼭 쥐고 나머지는 말아 쥔 손 */
  key: { f: [[0.75, 1.1, 0.6, 0], [1.2, 1.45, 0.85, 0], [1.3, 1.55, 0.9, 0], [1.35, 1.6, 0.95, 0.02]], t: [0.35, 0.1, 0.5, 0.25, 0.25] },
  /** 자루를 감기 전 · 놓은 뒤 — 활짝 편 손 */
  open: { f: [[-0.1, 0.1, 0.06, -0.3], [0.1, 0.35, 0.2, 0.05], [0.12, 0.35, 0.2, 0.05], [0.15, 0.35, 0.2, 0.02]], t: [-0.45, 0.2, -0.1, 0.05, 0.05] },
  rest: { f: [[0.35, 0.45, 0.25, -0.05], [0.38, 0.5, 0.28, 0], [0.42, 0.52, 0.3, 0.04], [0.46, 0.55, 0.3, 0.1]], t: [0.2, 0, 0.15, 0.25, 0.2] },
};
/** 칼 쥔 손(칼 자리에서) — 검지는 칼등을 따라 뻗고, 셋은 자루를 비스듬히 감고, 엄지는 반대쪽에서 받친다. 자루 · 칼날 경계에 맞춰 푼 값이다 */
export const GRIP = { p: [-28.015, 7.617, -0.567], q: [0.1981, 0.3242, 0.8133, -0.4407], f: [[0.1, 0.02, 0, -0.42], [0.54, 1.56, 0.96, 0.16], [1.22, 1.5, 0.39, 0.15], [1.55, 1.52, 1.03, 0]], t: [-0.1, 0.5, 0.42, 0.07, 0.05] };
/** 살 끝을 집은 왼손(끝선 자리에서 — +y = 살 안쪽 · +z = 껍질 쪽) — 네 손가락은 껍질 위, 엄지는 살 밑. tip = 손끝이 닿을 자리 [끝선 따라, 안으로] */
export const PINCH = { p: [-2.657, -7.95, -2.095], q: [0.3599, 0.1019, -0.0846, 0.9235], f: [[0.05, 1.31, 0.87, 0.12], [0.09, 1.5, 0.84, 0.13], [0.2, 1.37, 0.91, -0.16], [0.45, 1.03, 0.75, -0.2]], t: [0.86, -0.08, 0.92, 0.15, 0], tip: [[1.7, 2.5], [0, 2.8], [-1.7, 2.5], [-3.2, 1.9], [1.3, 1.9]] };
export function createHand(THREE, right) {
  const B = build(), s = right ? -1 : 1, g = new THREE.BufferGeometry(), flip = (a) => (!right ? a : a.map((v, i) => (i % 3 === 0 ? -v : v)));
  g.setAttribute('position', new THREE.Float32BufferAttribute(flip(B.pos), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(flip([...B.nor]), 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(B.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(B.sw, 4));
  g.setIndex(!right ? B.idx : B.idx.map((_, i) => B.idx[i - i % 3 + (2 - i % 3)]));
  // 니트릴 장갑 — 얇고 젖은 파랑. 손가락 끝은 오돌토돌하다
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x3f83b8).convertSRGBToLinear(), roughness: 0.56, clearcoat: 0.16, clearcoatRoughness: 0.35, skinning: true, envMapIntensity: 0.8 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vR; float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float nh(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <normal_fragment_maps>', `{ vec3 vd = normalize(vViewPosition), gn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, gn * sign(dot(gn, vd)), smoothstep(.02, -.2, dot(normal, vd)))); } // 꺾여 접힌 살의 뒤집힌 법선
 float wr = nh(vR * vec3(1.6, .8, 1.6)) * .07 + nh(vR * vec3(3.2, 7., 3.2)) * .012 + smoothstep(15.5, 17., vR.y) * smoothstep(.0, -.4, vR.z) * nh(vR * 9.) * .03; { vec2 dH = vec2(dFdx(wr), dFdy(wr)); vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * (gl_FrontFacing ? 1. : -1.); normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2)); }`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= .86 + .28 * nh(vR * 1.3);');
  };
  const bones = B.bones.map(() => new THREE.Bone()); B.bones.forEach((b, i) => { const p = b.parent < 0 ? [0, 0, 0] : B.bones[b.parent].p; bones[i].position.set((b.p[0] - p[0]) * s, b.p[1] - p[1], b.p[2] - p[2]); if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  const mesh = new THREE.SkinnedMesh(g, mat); mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, skinning: true });
  const group = new THREE.Group(); group.add(mesh);
  // 팔 — 방수 토시. 손목에서 팔꿈치 쪽으로 뻗는다(아래 aim이 향을 잡는다)
  const arm = new THREE.Group(), sl = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 4.7, 46, 28, 1, true), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x2b3a46).convertSRGBToLinear(), roughness: 0.55, clearcoat: 0.3, side: THREE.DoubleSide })), cuff = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.26, 10, 32), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x1a262f).convertSRGBToLinear(), roughness: 0.6 }));
  sl.position.y = -26.2; cuff.rotation.x = Math.PI / 2; cuff.position.y = -3.2; for (const m of [sl, cuff]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; arm.add(m); } group.add(arm);
  const cur = JSON.parse(JSON.stringify(POSE.rest)), e = new THREE.Euler(0, 0, 0, 'ZXY');
  const apply = () => { for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) { e.set(-cur.f[i][k], 0, k === 0 ? cur.f[i][3] * s : 0); bones[1 + i * 3 + k].quaternion.setFromEuler(e); }
    for (let k = 0; k < 3; k++) { if (k === 0) e.set(-cur.t[0], cur.t[1] * s, cur.t[2] * s); else { const v = cur.t[2 + k]; e.set(-v * 0.55, 0, v * 0.85 * s); } bones[13 + k].quaternion.setFromEuler(e); } };
  apply();
  const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), ID = new THREE.Quaternion();
  group.scale.setScalar(SCALE);
  const sh = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3(), dir = new THREE.Vector3(), pick = new THREE.Vector3(), iq = new THREE.Quaternion(), bv = new THREE.Vector3(); let elb = null;
  const ex = new THREE.Vector3(), ey = new THREE.Vector3(), ez = new THREE.Vector3(), ew = new THREE.Vector3(), e4 = new THREE.Vector3(), eq = new THREE.Quaternion(), er = new THREE.Quaternion(), em = new THREE.Matrix4();
  /** 두 마디 팔 — 어깨 · 손목이 정해지면 팔꿈치는 원 위의 한 점이다. 그 가운데 손목이 가장 덜 꺾이는 곳을 고른다(어깨는 똑바로 선 것 · 숙여 벌린 것 · 한 걸음 물러서거나 옆으로 옮긴 것). 고른 향은 pick에 */
  function solve(w, quat, shoulders, clear, prev) {
    let best = 1e9; shoulders.forEach((S, n) => {
      sh.copy(S).sub(w); const far = sh.length(), d = Math.min(UPPER + FORE - 2, Math.max(16, far)), ca = (FORE * FORE + d * d - UPPER * UPPER) / (2 * FORE * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca)); sh.divideScalar(far); // 닿지 않으면 몸이 따라 숙는다
      e1.set(0, -1, 0).addScaledVector(sh, sh.y).normalize(); e2.crossVectors(sh, e1);
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2; dir.copy(sh).multiplyScalar(ca).addScaledVector(e1, sa * Math.cos(a)).addScaledVector(e2, sa * Math.sin(a)); const [dev, flex] = bendOf(dir, quat), y = w.y + dir.y * FORE, cross = (w.x + dir.x * FORE - S.x) * s; // cross = 팔꿈치가 몸 가운데로 넘어온 몫
        let c = (dev / (dev > 0 ? 24 : 15)) ** 2 + (flex / 38) ** 2 + (Math.max(0, (w.z + dir.z * FORE > 20 ? -4 : 5) - y) / 2) ** 2 + (Math.max(0, cross - 16) / 8) ** 2 + (Math.max(0, 8 - dir.z * FORE) / 9) ** 2 + (Math.max(0, dir.y * FORE - 17) / 5) ** 2 + Math.min(1, n) * 0.3 + (prev ? 1.5 * (1 - dir.dot(prev)) : 0);
        if (clear && c < best) for (const r of [9, 17]) c += Math.max(0, 3.4 - clear(e3.copy(w).addScaledVector(dir, r))) ** 2 * 0.5; if (c < best) { best = c; pick.copy(dir); }
      }
    }); return best;
  }
  /** 손목 → 팔꿈치 향(세상)일 때 손목이 꺾인 각 */
  const bendOf = (d, quat = group.quaternion) => { bv.copy(d).multiplyScalar(-1).applyQuaternion(iq.copy(quat).invert()); return [Math.atan2(bv.x * s, bv.y) * 180 / Math.PI, Math.atan2(bv.z, bv.y) * 180 / Math.PI]; };
  return { group, mesh, arm, bones, cur, s, apply,
    /** 자세로 다가간다(k = 이번 틀에 다가갈 몫) */
    pose(p, k = 1) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) cur.f[i][j] += (p.f[i][j] - cur.f[i][j]) * k; for (let j = 0; j < 5; j++) cur.t[j] += (p.t[j] - cur.t[j]) * k; apply(); },
    /** 팔을 놓는다 — 팔꿈치 자리는 solve가 고른다. clear(점) = 막는 것까지 거리 · k = 이번 틀에 다가갈 몫 */
    reach(shoulders, clear, k = 1) {
      solve(group.position, group.quaternion, shoulders, clear, elb); if (!elb) elb = new THREE.Vector3().copy(pick); else elb.lerp(pick, k).normalize();
      v.copy(elb).multiplyScalar(-1).applyQuaternion(iq.copy(group.quaternion).invert()); q.setFromUnitVectors(up, v); const a = q.angleTo(ID); if (a > 1.1) q.slerp(ID, 1 - 1.1 / a); arm.quaternion.copy(q); bones[WRIST].quaternion.copy(q);
    },
    /** 손목이 편해지게 손을 돌릴 각(rad) — 닿은 자리(pivot)를 축으로 손등 쪽 축(axis를 주면 그 축) 둘레로만 돌린다. now = 지금 돌려 놓은 각(자주 바꾸지 않는다) · gap(점) = 칼날까지 거리 — 손등 줄이 날을 넘지 않게. y · z = 손가락 · 손등 쪽 */
    ease(pivot, p, y, z, shoulders, now = 0, axis = null, gap = null) {
      ey.copy(y).normalize(); ez.copy(z).addScaledVector(ey, -z.dot(ey)).normalize(); ew.copy(p).sub(pivot); let best = 1e9, at = 0;
      for (let i = -9; i <= 9; i++) { const a = i * 0.13; eq.setFromAxisAngle(axis ?? ez, a); ex.crossVectors(ey, ez); er.setFromRotationMatrix(em.makeBasis(ex, ey, ez)).premultiply(eq); let c = solve(e4.copy(ew).applyQuaternion(eq).add(pivot), er, shoulders, null, null) + (a / 0.75) ** 2 + ((a - now) / 0.45) ** 2 * 0.5; if (gap) for (const r of [0, 4, 8]) c += Math.max(0, 4.2 - gap(e3.set(0, r, 0).applyQuaternion(er).add(e4))) ** 2 * 0.6; if (c < best) { best = c; at = a; } }
      return at;
    },
    /** 지금 손목 각(도) — [옆 꺾임(+ 새끼 쪽 · − 엄지 쪽), 숙임(+ 손바닥 쪽 · − 손등 쪽)] */
    wrist: () => (elb ? bendOf(elb) : [0, 0]), /** 손목 → 팔꿈치 향 */ elbow: () => elb,
    /** 아래팔 뼈대까지 거리 — 다른 팔이 비켜 간다 */ toArm: (p) => { if (!elb) return 9; const t = Math.min(FORE, Math.max(0, bv.copy(p).sub(group.position).dot(elb))); return bv.copy(elb).multiplyScalar(t).add(group.position).distanceTo(p); } };
}
