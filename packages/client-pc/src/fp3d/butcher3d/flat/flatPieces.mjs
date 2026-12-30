/**
 * @file flatPieces.mjs
 * @description 납작 생선 뒷막 — 떼어 낸 살 네 장을 한 장씩 도마로 가져와 껍질을 벗기고, 지느러미살을 떼고, 회로 저며 접시에 담는다.
 *
 * 순서와 놓는 자리:
 *   껍질 먼저 — 껍질이 붙어 있어야 얇고 무른 살이 버틴다. 꼬리를 왼쪽에 두고 왼손이 껍질을 당긴다.
 *   그다음 지느러미살 — 지느러미 쪽을 언제나 사람 앞에 둔다(먼 쪽이면 살을 눌러 돌린다). 근막 줄을 따라 칼끝으로 가른다.
 *   회 — 살이 물러 뒤집지 않는다. 껍질 있던 면을 도마에 둔 채 왼쪽 끝부터 칼을 눕혀 저민다.
 * 조각 자리(q 오른쪽 · d 먼 쪽 · t 위): 껍질 바닥이 t 0 · 지느러미 쪽이 앞(d −). 몸 자리(x, y, z)에서 `frame`으로 옮긴다.
 */
import { clamp, lerp, smooth } from './flatAnatomy.mjs';
import { Block, QUARTERS, HIDE, NC } from './flatBody.mjs';
import { BLADE, spineAt } from '../knifeModel.mjs';
import { createGarnishAct, ROOM } from '../garnishAct.mjs';

export const PIECE_STAGES = [
  { id: 'grip', kin: 'grip', ch: 3, name: '꼬리 손잡이', cue: '꼬리 끝을 껍질까지만' }, { id: 'skin', kin: 'skin', ch: 3, name: '껍질 벗기기', cue: '껍질은 왼쪽으로, 칼은 지그재그로' },
  { id: 'engawa', kin: 'engawa', ch: 4, name: '지느러미살 떼기', cue: '살과 살 사이 흰 줄을 따라' }, { id: 'slice', kin: 'slice', ch: 5, name: '회 뜨기', cue: '비스듬히 눕혀 길게 당기기' }, { id: 'sliceE', kin: 'sliceE', ch: 5, name: '지느러미살 썰기', cue: '한입 길이로 곧게' },
  { id: 'askC', kin: 'ask', ch: 5, name: '남은 살', cue: '' }, { id: 'soy', kin: 'soy', garnish: 1, ch: 6, name: '간장 따르기', cue: '누르고 있는 동안 따르기' }, { id: 'wasabi', kin: 'wasabi', garnish: 1, ch: 6, name: '와사비 짜기', cue: '누르고 있는 동안 짜기' }];
export const IDEAL = { skin: 5, slice: 15 }, PLATES = { s: 10.5, m: 12.4, l: 14.5 };
const PI = Math.PI, YAW = 0.62, SY = Math.sin(YAW), CYAW = Math.cos(YAW), TY = Math.tan(YAW), /** 지느러미살 한 점의 길이 */ BITE = 4.6, GRIP_H = 1.95, SKIN_R = 1.1, PULL = 4.5, KNIFE_BELLY = 0.3, DROP = 0.115;
/** 저미는 각 — 휠을 굴려 눕힐수록 도마와 나란하다 */ const sliceAng = (tilt) => clamp(62 - tilt * 1.7, 20, 66) * PI / 180;

export function createFlatPieces(THREE, scene, body, X, K, snd, plateId = 'l') {
  const { A: N, F, kH } = body, M = F.mirror, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), m4 = new THREE.Matrix4(), t1 = V(), t2 = V(), t3 = V(), E = V(), Bx = V(), By = V(), Bz = V(), mat = body.material(body.FLESH, { key: 'body', glow: 0.1, sag: { value: 0 } }), root = new THREE.Group(); scene.add(root);
  const colX = body.colX, X1 = F.tail - 0.02, XG = F.tail - 3.4 * kH, /** 살 네 장을 다루는 차례 — 떼어 낸 차례 그대로 */ ORDER = (M > 0 ? ['BD', 'BV', 'EV', 'ED'] : ['BV', 'BD', 'ED', 'EV']);
  // ── 지금 다루는 살 ── s 면 · h 쪽 · e = 꼬리를 왼쪽에 놓았을 때 지느러미가 앞(+1)인가 · dir = 지느러미를 앞에 놓았을 때 x가 오른쪽(+1)인가
  const c = { k: 0, name: '', s: 1, h: 1, e: 1, dir: 1, cx: 0, cd: 0 }, SURF = (x, y) => N.surf(x, y, c.s), T0 = (x, y) => Math.max(HIDE + 0.03, SURF(x, y) - N.boneCut(x, y)), bare = (x, y) => T0(x, y) - HIDE, spine = N.spineY, eng = (x) => N.engawaY(x, c.h), edge = (x) => N.edgeY(x, c.h), dOf = (y) => -c.h * y - c.cd;
  /** 몸 자리 → 조각 자리(t = 껍질 바닥에서의 높이) */ const frame = (x, y, t, o) => { o[0] = c.dir * x - c.cx; o[1] = dOf(y); o[2] = t; return o; };
  const L = { loin: null, eng: null, hide: null }, P = {}; for (const k in L) { P[k] = new THREE.Group(); root.add(P[k]); }
  const meshes = { loin: null, engawa: null, hide: null, stub: null, block: null }, drop = (k) => { const b = meshes[k]; if (!b) return; b.m.parent?.remove(b.m); b.m.geometry.dispose(); meshes[k] = null; }, make = (k, parent, fill) => { drop(k); const b = new Block(THREE, mat); fill(b); parent.add(b.mesh()); meshes[k] = b; return b; };
  /** 두 줄(lo · hi) 사이의 살 토막 — lo가 사람 쪽. 높이 몫 w0 ~ w1은 T(x, y)로 */
  const band = (b, lo, hi, x1, [nu, nv, nw], w0, w1, kinds) => { const S = body.span(lo, hi, x1); b.box((u, v, w) => { const [x, y] = S(c.dir > 0 ? u : 1 - u, v); return [x, y, c.s * (SURF(x, y) - lerp(w0(x, y), w1(x, y), w))]; }, [nu, nv, nw], 1, kinds); };
  function build(k) {
    c.k = k; c.name = ORDER[k]; [c.s, c.h] = QUARTERS[c.name]; c.e = -c.s * M * c.h; c.dir = -c.e; const xm = (Math.min(N.headX(edge(12 * kH)), F.head.corner[0]) + X1) / 2; c.cx = c.dir * xm; c.cd = -c.h * (spine(18 * kH) + edge(18 * kH)) / 2; c.xh = Math.min(N.headX(spine(F.head.corner[0])), N.headX(edge(F.head.corner[0])), N.headX(eng(F.head.corner[0]))) + 0.35;
    const hide = () => HIDE, zero = () => 0; make('loin', P.loin, (b) => band(b, eng, spine, XG, [90, 18, 4], hide, T0, [0, 0, 0])); make('engawa', P.eng, (b) => band(b, edge, eng, XG, [90, 7, 4], hide, T0, [0, 0, 0])); make('hide', P.hide, (b) => { const S = body.span(edge, spine, X1); b.box((u, v, w) => { const [x, y] = S(c.dir > 0 ? u : 1 - u, v); return [x, y, c.s * (SURF(x, y) - (1 - w) * HIDE)]; }, [110, 20, 1], -1, [5, 1, 1]); }); make('stub', P.hide, (b) => { b.box((u, v, w) => { const x = lerp(XG, X1, c.dir > 0 ? u : 1 - u), y = lerp(edge(x), spine(x), v); return [x, y, c.s * (SURF(x, y) - lerp(HIDE, T0(x, y), w))]; }, [16, 14, 4], 1, [0, 0, 0]); }); left.fill(0);
  }
  const left = new Float32Array(NC), dep = new Float32Array(NC), base = new Float32Array(NC), col = (x) => clamp((x - body.X0) / (F.tail - body.X0)) * (NC - 1), at = (a, x) => { const u = col(x), i = Math.min(NC - 2, u | 0); return lerp(a[i], a[i + 1], u - i); };

  // ── 상태 · 놓는 자리 ──
  const A = { on: false, id: '', xs: XG, ang: 0, grip: 0, saw: 0, sv: 0, tear: 0, torn: 0, taut: 0, slip: 0, blade: 1, gap: 0, w: 0, w0: 0, cur: null, carry: null, thick: 0.35, tw: [], n: 0, ne: 0, skinLeft: 0, cut: 0, dish: 0, plane: null };
  /** turn = 꼬리를 왼쪽으로 돌려 놓았나 */ const pose = (x, y, z, slant, turn = 0) => { const a = slant + turn * PI, cc = Math.cos(a), ss = Math.sin(a), ex = V(cc, 0, ss), ey = V(ss, 0, -cc); return { p: V(x, y, z), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, V().crossVectors(ex, ey))) }; };
  const SL = 0.16, tl = () => (c.e < 0 ? 1 : 0), AT = { peel: () => pose(1.5, 0, 11.2, 0.10, tl()), work: () => pose(6.5, -HIDE, 10.6, SL), park: () => pose(10, -HIDE, -10.5, 0.04), eat: () => pose(6.5, -HIDE, 11.6, SL), in: () => pose(-52, 4, 16, 0.10, tl()), off: () => pose(-48, 6, 20, 0.1, tl()), out: () => pose(-50, 5, 14, SL) };
  const put = (o, a) => { o.position.copy(a.p); o.quaternion.copy(a.q); }, move = (list, to, dur, arc = 2, delay = 0, lead = true) => { list.forEach((o, i) => A.tw.push({ o, to, t: -delay, dur, arc, lead: lead && i === 0 })); };
  const world = (g, x, y, t, o = V()) => { const f = frame(x, y, t, [0, 0, 0]); return g.localToWorld(o.set(f[0], f[1], f[2])); };

  // ── 휨 ──
  const shrink = (x) => A.xs + (x - A.xs) * (1 - 0.14 * smooth(0, 7, x - A.xs) * A.blade), over = (d) => (d <= 0 ? 0 : d < 4.4 ? Math.min(d * 2, 0.17) + d * Math.sin(A.ang) : (0.17 + 4.4 * Math.sin(A.ang)) * Math.exp(-(d - 4.4) / 1.1)), lean = (h) => 0.35 + 0.65 * Math.min(1, h / 1.6), tOf = (x, y, z) => SURF(x, y) - c.s * z;
  const far1 = () => smooth(XG - 5 * kH, XG, A.xs), TIP = () => lerp(2.5, 1.5, far1()), SAW = () => lerp(1.6, 0.9, far1()), /** 도마에서 먼 쪽 가장자리(꼬리를 왼쪽에 놓았을 때)와 그 너머로 나가는 쪽 */ farY = (x) => (c.e > 0 ? spine(x) : edge(x)), off = () => -c.e * c.h;
  function meatD(x, y, z, o, isE) { // 살 — 벗겨지는 동안은 날 위에 얹혀 타고 넘는다
    let X_ = x, t = tOf(x, y, z), Y = y; const d = x - A.xs; if (A.id === 'grip') X_ -= 0.12 * A.grip * smooth(XG - 1, XG, x) * lean(t); else if (A.id === 'skin' && d > 0) { X_ = shrink(x); t += over(d) * A.blade; }
    if (A.id === 'engawa') { const open = A.gap * smooth(0.1, 1, at(dep, x)) * lean(t); Y += c.h * (isE ? open : -open * 0.35); } return frame(X_, Y, t, o);
  }
  /** 껍질 — 날의 밑면을 따라 칼등까지 가고, 그 뒤로는 도마에 깔린다. 검지가 밑에 들어간 끝만 손가락 굵기만큼 들린다(둥근 생선과 같은 식) */
  function hideD(x, y, z, o) {
    const h0 = tOf(x, y, z), s = x - A.xs; if (A.id !== 'skin' || s <= 0) return frame(x, y, h0, o);
    const xc = clamp(x, c.xh, XG), r = spineAt(clamp(1 - (Math.abs(farY(xc) - y) + TIP() + 0.4 * SAW()) / BLADE)) * Math.cos(A.ang) + 0.12, lap = shrink(XG) - A.xs, k = 1 - smooth(r - 1, r + 0.6, lap), len = X1 - A.xs;
    const a = 0.8 * A.ang * k * A.taut, e = Math.max(r, lap + 0.1, len - 3.2), b = Math.max(a, Math.asin(clamp((GRIP_H - e * Math.sin(a)) / Math.max(0.4, len - e), 0, 0.72)) * A.taut), turn = (b - a) * SKIN_R, q = s - e, h = s < e + 0.4 ? Math.min(h0, lerp(Math.max(HIDE + 0.03, HIDE + s * (Math.tan(A.ang) - Math.tan(a)) - 0.02), 9, smooth(-0.1, 0.4, s - r))) : h0, th = q <= 0 ? a : q < turn ? a + q / SKIN_R : b; let u, v;
    if (q <= 0) { u = s * Math.cos(a); v = s * Math.sin(a); } else { const w = Math.min(q, turn), t = a + w / SKIN_R; u = e * Math.cos(a) + SKIN_R * (Math.sin(t) - Math.sin(a)) + (q - w) * Math.cos(b); v = e * Math.sin(a) + SKIN_R * (Math.cos(a) - Math.cos(t)) + (q - w) * Math.sin(b); }
    return frame(A.xs + u - Math.sin(th) * h, y, v + Math.cos(th) * h, o);
  }
  const place = () => { meshes.loin?.put((x, y, z, o) => meatD(x, y, z, o, false)); meshes.engawa?.put((x, y, z, o) => meatD(x, y, z, o, true)); meshes.hide?.put(hideD); meshes.stub?.put(hideD); };

  // ── 회 — 비스듬한 두 면 사이의 살 ── 면 { s, a } : q = s − d·tan(YAW) + t·cot
  const planeOf = (s, a) => ({ s, a, cot: 1 / (Math.tan(a) * CYAW) }), left0 = (y) => (c.dir > 0 ? N.headX(y) + 0.02 : -XG), right0 = (y) => (c.dir > 0 ? XG : -N.headX(y) - 0.02);
  function onPlane(pl, v, w) { let q = pl.s, x = 0, y = 0; for (let k = 0; k < 7; k++) { x = clamp(c.dir * q, F.head.bot[0], XG); y = lerp(eng(x), spine(x), v); q = clamp(pl.s - dOf(y) * TY + w * bare(x, y) * pl.cot, left0(y), right0(y)); } return [c.dir * q, y, q]; }
  function slab(a, b, u, v, w) { const qa = onPlane(a, v, w)[2]; let y0 = eng(18 * kH), q = 0, x = 0, y = 0; for (let k = 0; k < 4; k++) { const qb = b ? Math.max(qa, onPlane(b, v, w)[2]) : right0(y || y0); q = lerp(qa, qb, u); x = c.dir * q; y = lerp(eng(x), spine(x), v); if (b) break; } return [x, y, c.s * (SURF(x, y) - HIDE - w * bare(x, y))]; }
  const flatD = (cx = 0, cd = 0, ct = 0) => (x, y, z, o) => { frame(x, y, tOf(x, y, z), o); o[0] -= cx; o[1] -= cd; o[2] -= ct; return o; };
  /** 자른 면이 지나는 살 — 가장 두꺼운 곳(T) · 사람 쪽과 먼 쪽 끝(d) */
  function faceOf(pl) { let T = 0, near = 99, far = -99; for (let i = 0; i <= 8; i++) { const [x, y] = onPlane(pl, i / 8, 0.5), d = dOf(y); T = Math.max(T, bare(x, y)); near = Math.min(near, d); far = Math.max(far, d); } return { T, near, far }; }
  /** 저밀 수 있는 자리 — 면이 온전히 살 안에 들고, 살이 너무 좁지 않은 데 */
  function reachOf(a) { const ok = (s) => { const pl = planeOf(s, a), f = faceOf(pl); if (f.far - f.near < c.wide * 0.42) return false; for (const v of [0, 0.5, 1]) for (const w of [0, 1]) { const [, y, q] = onPlane(pl, v, w); if (q <= left0(y) + 0.01 || q >= right0(y) - 0.01) return false; } return true; }; let s0 = 99, s1 = -99; const [lo, hi] = [c.dir * X1, c.dir * c.xh].sort((p, q) => p - q); for (let s = lo - 6; s < hi + 6; s += 0.15) if (ok(s)) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); } return [s0, s1]; }
  const nextPlane = (a) => { const b = planeOf(0, a); b.s = A.plane.s + A.thick / (Math.sin(a) * CYAW) + Math.max(0, A.plane.cot - b.cot) * faceOf(A.plane).T; return b; };
  const reblock = () => make('block', P.loin, (b) => b.box((u, v, w) => slab(A.plane, null, u, v, w), [60, 14, 3], 1, [0, 0, 0])).put(flatD());
  function newSlice(a, b) {
    const m = frame(...slab(a, b, 0.5, 0.5, 0.5).map((v, i, o) => (i < 2 ? v : tOf(o[0], o[1], v))), [0, 0, 0]), g = new THREE.Group(), k = new Block(THREE, mat); k.box((u, v, w) => slab(a, b, u, v, w), [2, 14, 3], 1, [0, 0, 0]); g.add(k.mesh()); k.put(flatD(...m)); const f = faceOf(b); root.add(g); return { g, k, c: V(...m), a, b, len: (f.far - f.near) / CYAW };
  }
  const local = (g, v) => t3.copy(v).applyQuaternion(g.quaternion).add(g.position); // 저민 점의 가운데가 있을 자리

  // ── 접시 ── 검은 도자기에 금테. 저미는 동안만 도마 왼쪽 뒤에 놓인다
  const PLATE_R = PLATES[plateId] ?? PLATES.l, PK = PLATE_R / 9.6, dish = new THREE.Group(), PLATE = V(-31.9 + PLATE_R, 0, -17.6 + PLATE_R), TIP_R = [0.875 * PLATE_R - 0.4, 0.55 * PLATE_R], served = [[], []], bites = [];
  { const o = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.28], [8.4, 0.3], [9.3, 0.5], [9.6, 0.56], [9.62, 0.44], [9.0, 0.16], [6, 0.02], [0, 0.02]].map(([x, y]) => new THREE.Vector2(x * PK, y)), 96), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x26282b).convertSRGBToLinear(), roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide })), rim = new THREE.Mesh(new THREE.TorusGeometry(PLATE_R, 0.05, 8, 120), new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.4 })); rim.rotation.x = PI / 2; rim.position.y = 0.52; o.castShadow = o.receiveShadow = true; for (const m of [o, rim]) { m.position.x += PLATE.x; m.position.z += PLATE.z; dish.add(m); } root.add(dish); }
  const G = createGarnishAct(THREE, root, PLATE, X, snd, TIP_R[0] - 1.5);
  /** 자른 면이 위로 오게 눕힌 방향 — rad = 긴 쪽 · tip = 바깥 가장자리를 든 각 */
  function lie(rad, tip, a) { const up = V(CYAW * Math.cos(a), SY * Math.cos(a), Math.sin(a)), along = V(-SY, CYAW, 0), Q = new THREE.Matrix4().makeBasis(up, along, V().crossVectors(up, along)).transpose(); return new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(V().crossVectors(rad, UP), rad, UP).multiply(Q)).premultiply(new THREE.Quaternion().setFromAxisAngle(rad, -tip)); }
  /** 고리 r의 i번째 자리(모두 n점) — 흰 면 두 장은 바깥 고리, 눈 있는 면 두 장은 안쪽 고리. 점이 많을수록 촘촘히, 더 세워 기댄다 */
  function onDish(o, r, i, n) { const R = TIP_R[r] - 2.4, N_ = Math.max(n, r ? 26 : 34), tip = Math.max(0.12, Math.asin(clamp((A.thick + 0.02) * N_ / (PI * 2 * R), 0, 0.85))), room = r || !X.kit ? 0 : ROOM * 6.4 / R, f = 1.05 - r * 0.4 - i / N_ * (PI * 2 - room), rad = V(Math.cos(f), 0, Math.sin(f)); return { q: lie(rad, tip, o.b.a), p: PLATE.clone().addScaledVector(rad, Math.max(1.7, TIP_R[r] - o.len / 2)).add(V(0, 0.62 + r * 0.5 + 0.75 * Math.sin(tip), 0)) }; }
  /** 지느러미살 — 가운데에 두 줄로 나란히, 앞 점에 기대어 눕힌다(살 두 장에서 나온 것이 한 줄) */
  function onHeart(i) { const n = 2 * (cutsE().length - 1), row = i >= n ? 1 : 0, j = i - row * n, u = V(Math.cos(0.5), 0, Math.sin(0.5)), v = V(-u.z, 0, u.x), side = row ? 1 : -1, ex = v.clone().negate().setY(0.06 * side).normalize(), ey = V().crossVectors(UP, ex).normalize(), ez = V().crossVectors(ex, ey); return { p: PLATE.clone().addScaledVector(u, (j - (n - 1) / 2) * 0.72).addScaledVector(v, side * 2.25).setY(2.15), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez)).premultiply(new THREE.Quaternion().setFromAxisAngle(v, 0.62)) }; }
  const respread = (r, n, glide, skip) => served[r].forEach((o, i) => { if (o === skip) return; const d = onDish(o, r, i, n); if (glide) move([o.g], d, 0.3, 0, 0, false); else put(o.g, d); });
  function serve(o) { const r = c.s < 0 ? 0 : 1; o.k.solid = false; served[r].push(o); A.n++; const n = served[r].length; if (n > (r ? 26 : 34)) respread(r, n, true, o); return onDish(o, r, n - 1, n); }

  // ── 지느러미살 토막 ──
  const cutsE = () => { const lo = Math.min(c.dir * XG, c.dir * c.xh), hi = Math.max(c.dir * XG, c.dir * c.xh), n = Math.max(2, Math.round((hi - lo) / BITE)); return Array.from({ length: n + 1 }, (_, i) => lerp(lo, hi, i / n)); }, bits = [];
  function splitE() { drop('engawa'); const Q = cutsE(), n = Q.length - 1; for (let i = 0; i < n; i++) { const g = new THREE.Group(), k = new Block(THREE, mat), f = (u, v, w) => { let q = 0, y = eng(18 * kH), x = 0; for (let j = 0; j < 4; j++) { const a = i ? Q[i] : left0(y), b = i < n - 1 ? Q[i + 1] : right0(y); q = lerp(a, b, u); x = c.dir * q; y = lerp(edge(x), eng(x), v); } return [x, y, c.s * (SURF(x, y) - HIDE - w * bare(x, y))]; }, m = f(0.5, 0.5, 0.5), mm = frame(m[0], m[1], tOf(m[0], m[1], m[2]), [0, 0, 0]); k.box(f, [18, 7, 4], 1, [0, 0, 0]); g.add(k.mesh()); k.put(flatD(...mm)); root.add(g); bits.push({ g, k, c: V(...mm), q: Q[i + 1], done: false }); } }
  const bitHome = (o, a = AT.eat()) => ({ p: o.c.clone().applyQuaternion(a.q).add(a.p), q: a.q }), kill = (o) => { root.remove(o.g); o.k.m.geometry.dispose(); };

  // ── 드나들기 ──
  function clearWork() { for (const k in meshes) drop(k); A.tw.length = 0; if (A.cur) kill(A.cur); A.cur = A.carry = null; for (const o of bits.splice(0)) if (!o.done) kill(o); for (const k in P) P[k].visible = false; }
  function reset() { clearWork(); for (const o of [...served[0].splice(0), ...served[1].splice(0), ...bites.splice(0)]) kill(o); Object.assign(A, { on: false, id: '', n: 0, ne: 0, torn: 0, tear: 0, skinLeft: 0, dish: 0 }); G.reset(); c.k = 0; dish.visible = false; root.visible = false; }
  const dishTo = (v) => { A.dish = v; };
  function enter(g, instant) {
    const id = g.kin; A.on = PIECE_STAGES.includes(g) || id === 'done'; root.visible = A.on; if (!A.on) return; const was = A.id; A.id = id; A.made = 0; G.enter(id === 'soy' || id === 'wasabi' ? id : '', instant); A.blade = 1; A.w = A.w0 = 0; A.gap = 0; A.kp = null;
    if (id === 'grip') { clearWork(); build(c.k); A.xs = XG; A.grip = 0; A.taut = 0; A.saw = A.sv = 0; for (const k in P) { P[k].visible = true; put(P[k], instant ? AT.peel() : AT.in()); } if (!instant) move([P.loin, P.eng, P.hide], AT.peel(), 1.15, 2.5, 0.15); dep.fill(0); place(); dishTo(0); }
    if (id === 'skin') { A.xs = XG; A.ang = 0; }
    if (id === 'engawa') { dep.fill(0); P.hide.visible = false; if (instant) for (const k of ['loin', 'eng']) put(P[k], AT.work()); place(); }
    if (id === 'slice') { if (instant) { put(P.loin, AT.work()); put(P.eng, AT.park()); } c.wide = Math.abs(eng(15 * kH) - spine(15 * kH)); drop('loin'); [A.s0, A.s1] = reachOf(sliceAng(IDEAL.slice)); A.plane = planeOf(A.s0, sliceAng(IDEAL.slice)); reblock(); dishTo(1); A.trimmed = false; }
    if (id === 'sliceE') { drop('block'); A.bit = 0; if (!bits.length) splitE(); for (const o of bits) put(o.g, bitHome(o, instant ? AT.eat() : AT.park())); if (!instant) bits.forEach((o, i) => move([o.g], bitHome(o), 0.8, 0.4, 0.25, i === (bits.length >> 1))); dishTo(1); }
    if (['ask', 'soy', 'wasabi', 'done'].includes(id)) dishTo(1); if (instant) { dish.visible = !!A.dish; dish.position.set(0, 0, 0); if (!A.dish) dish.position.set(-40, 0, 0); } void was; showDish();
  }
  const showDish = () => { const gone = dish.position.x < -39; dish.visible = !gone; for (const o of [...served[0], ...served[1], ...bites]) o.g.visible = !gone; };
  /** 이미 마친 모습 */
  function fill(g) {
    const id = g.kin; if (id === 'grip') { if (!meshes.loin) enter(g, true); A.grip = 1; } if (id === 'skin') { drop('hide'); drop('stub'); A.xs = body.X0; } if (id === 'engawa') { dep.fill(1); }
    if (id === 'slice') { enter(g, true); while (A.plane.s < A.s1) { const o = cutOne(sliceAng(IDEAL.slice)), d = serve(o); put(o.g, d); } A.cur = null; respread(c.s < 0 ? 0 : 1, served[c.s < 0 ? 0 : 1].length, false); drop('block'); }
    if (id === 'sliceE') { if (!bits.length) splitE(); for (const o of bits) if (!o.done) { o.done = true; o.k.solid = false; bites.push(o); put(o.g, onHeart(bites.length - 1)); A.ne++; } bits.length = 0; } if (id === 'soy' || id === 'wasabi') G.fill(id);
  }
  const fillFillet = (k) => { c.k = k; clearWork(); for (const g of PIECE_STAGES.slice(0, 5)) fill(g); };
  function jump(k, target) { for (let i = 0; i < k; i++) fillFillet(i); c.k = k; for (const g of PIECE_STAGES) { if (g === target) return; if (g.kin === 'ask') { for (let i = k + 1; i < 4; i++) fillFillet(i); continue; } if (g.garnish && !X.kit) continue; fill(g); } }
  /** 다음 단계의 이름 — null이면 차례대로 */
  const after = (g) => (g.id === 'sliceE' ? (c.k < 3 ? 'askC' : X.kit ? 'soy' : 'done') : null);
  const choose = (quick) => { if (quick) { for (let i = c.k + 1; i < 4; i++) fillFillet(i); return X.kit ? 'soy' : 'done'; } c.k++; return 'grip'; };
  function cutOne(ang) { const b = nextPlane(ang), o = newSlice(A.plane, b); o.end = false; A.plane = b; return o; }
  const progress = () => { const id = A.id; if (G.on()) return G.progress(); if (id === 'grip') return A.grip; if (id === 'skin') return clamp((XG - A.xs) / (XG - c.xh)); if (id === 'engawa') { let k = 0, n = 0; for (let i = 0; i < NC; i++) { const x = colX(i); if (x < c.xh + 0.3 || x > XG - 0.2) continue; k += clamp(dep[i]); n++; } return k / n; } if (id === 'slice') return clamp((A.plane.s - A.s0 - (A.cur && !A.carry ? (1 - A.w) * (A.cur.b.s - A.cur.a.s) : 0)) / Math.max(0.1, A.s1 - A.s0)); if (id === 'sliceE') return (A.bit + A.w * 0.9) / Math.max(1, bits.length); return 1; };

  // ── 칼길 ── 몸 자리 x와, 도마에서 먼 쪽을 +로 한 깊이 y(cm · 살 가운데에서)
  const main = () => (A.id === 'sliceE' ? null : P.loin), inv = new THREE.Matrix4(), far = () => (A.id === 'grip' || A.id === 'skin' ? c.e : 1);
  function pick(o, d) { const a = A.id === 'sliceE' ? AT.eat() : null; if (a) inv.compose(a.p, a.q, t3.set(1, 1, 1)); else { P.loin.updateMatrixWorld(true); inv.copy(P.loin.matrixWorld); } inv.invert(); t1.copy(o).applyMatrix4(inv); t2.copy(d).add(o).applyMatrix4(inv).sub(t1); t1.addScaledVector(t2, (0.9 - t1.z) / t2.z); return { x: c.dir * (t1.x + c.cx), y: t1.y * far() }; }
  const hush = () => snd.slice(0, 0, 0, 0);
  function begin() { base.set(dep); A.made = 0; K.wait = 1e-3; A.y0 = X.pt?.y ?? 0; A.w0 = A.w; if (G.on()) return; }
  const near = (dt, d) => { if (!K.wait) return true; K.wait += dt; if (K.far > d && K.wait < 0.6) { hush(); return false; } K.wait = 0; snd.poke(); K.x = A.id === 'skin' ? A.xs : X.pt.x; return true; };
  /** 누르고 있다 — 단계가 끝나면 기다릴 시간과 그동안 할 일을 돌려준다 */
  function cut(dt) {
    if (G.on()) return G.cut(dt); if (A.tw.length && A.id !== 'slice') return hush(), null; const id = A.id, p = X.pt; if (!p) return null;
    if (id === 'grip') { if (!near(dt, 0.4)) return null; const mv = clamp(Math.abs((A.gy ?? p.y) - p.y), 0, 14 * dt); A.gy = p.y; A.grip = Math.min(1, A.grip + mv / 5.2); snd.slice(mv / dt, 0, 0.8, 0); K.cut = mv > 0 ? 1 : 0; if (A.grip >= 0.98) { A.grip = 1; A.gy = undefined; hush(); return { t: 0.35 }; } return null; }
    if (id === 'skin') return peel(dt, p); if (id === 'slice') return slice(dt, p); if (id === 'sliceE') return chop(dt, p);
    if (id === 'engawa') { if (!near(dt, 0.4)) return null; const dir = c.dir, tx = clamp(p.x, c.xh - 0.2, XG + 0.2), from = K.x, on = (tx - from) * dir > 0, vm = on ? 24 : 38, mv = clamp(tx - from, -vm * dt, vm * dt); K.x += mv; A.made += Math.abs(mv); if (on) for (let i = 0; i < NC; i++) { const x = colX(i); if (x < Math.min(from, K.x) - 0.3 || x > Math.max(from, K.x) + 0.3) continue; dep[i] = Math.min(1, Math.max(dep[i], base[i] + Math.min(0.62, 0.25 + A.made * 0.25))); }
      snd.slice(Math.abs(mv) / dt, 0, on ? 0.85 : 0.15, 0); K.cut = on ? 1 : 0; if (progress() > 0.965) { dep.fill(1); hush(); snd.portion(); let q = 0, go = false; return { t: 1.6, fn: (d) => { q += d; if (q > 0.35 && !go) { go = true; move([P.eng], AT.park(), 0.95, 1.6); } } }; } return null; }
    return null;
  }
  function peel(dt, p) {
    if (!near(dt, 0.6)) return null; A.y0 = clamp(A.y0, p.y - 1.6, p.y + 1.6); const t = Math.max(0, X.tilt), sw = (p.y - A.y0) / 1.6, ds = clamp(sw - A.saw, -9 * dt, 9 * dt); A.saw += ds; A.sv += (Math.abs(ds) / dt * SAW() - A.sv) * Math.min(1, dt * 8); const mv = clamp(K.x - clamp(p.x, c.xh - 1, XG), 0, Math.min(8, 2 + A.sv * 0.7) * dt); K.x -= mv; A.xs = Math.min(A.xs, K.x);
    const thin = clamp((2.5 - t) / 4), steep = clamp((t - 9) / 8); for (let i = 0; i < NC; i++) { const x = colX(i); if (x >= A.xs - 0.05 && x < A.xs + mv + 0.15) left[i] = Math.max(thin, 0.06); } A.tear += steep * mv * 0.5; snd.slice(mv / dt * 1.4 + A.sv, 0.45, 0.5, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.tear >= 1) { A.tear = 0; A.torn++; snd.squish(); K.shake = 0.2; A.slip = 0.7; X.down = false; }
    if (A.xs <= c.xh) { hush(); snd.lift(); for (let i = 0; i < NC; i++) A.skinLeft += left[i] * 0.2 * body.halfW(colX(i), c.h) * (F.tail - body.X0) / NC; A.xs = body.X0 - 2; move([P.hide], AT.off(), 0.9, 3, 0.1); const turn = c.e < 0; move([P.loin, P.eng], AT.work(), turn ? 1.35 : 0.7, 0.35, 1.25); let q = 0; return { t: turn ? 2.85 : 2.2, fn: (d) => { q += d; A.blade = 1 - smooth(0, 0.35, q); } }; }
    return null;
  }
  function slice(dt, p) { // 한 점 저미기 — 자루 쪽 날로 들어가 길게 당긴다
    if (A.carry) return null; if (!near(dt, 0.35)) return null; if (!A.cur) { A.cur = cutOne(sliceAng(X.tilt)); reblock(); put(A.cur.g, sliceHome(A.cur)); } const mv = clamp(clamp(A.w0 + Math.max(0, A.y0 - p.y) / 5.2) - A.w, 0, 2.6 * dt); A.w += mv; snd.slice(mv / dt * 10, 0, 0.9, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.w >= 0.985) { hush(); snd.portion(); A.w = 1; const o = A.cur; A.carry = { o, t: 0, p0: o.g.position.clone(), q0: o.g.quaternion.clone(), now: o.g.position.clone(), ...serve(o) }; X.down = false; if (A.plane.s >= A.s1) { move([P.loin], AT.out(), 0.8, 2.5, 0.95); return { t: 1.9 }; } }
    return null;
  }
  const sliceHome = (o) => { const a = AT.work(); return { p: o.c.clone().applyQuaternion(a.q).add(a.p), q: a.q }; };
  function chop(dt, p) { // 지느러미살 — 칼을 세워 곧게 당겨 썬다
    if (A.carry || A.bit >= bits.length - 1 && A.bit > 0) return null; if (!near(dt, 0.4)) return null; const mv = clamp(clamp(A.w0 + Math.max(0, A.y0 - p.y) / 3.2) - A.w, 0, 3.2 * dt); A.w += mv; snd.slice(mv / dt * 7, 0, 0.8, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.w >= 0.985) { hush(); snd.portion(); X.down = false; A.w = 0; toHeart(bits[A.bit++]); if (A.bit >= bits.length - 1) { let q = 0, go = false; return { t: 2.0, fn: (d) => { q += d; if (q > 0.95 && !go) { go = true; toHeart(bits[A.bit++]); } } }; } } return null;
  }
  function toHeart(o) { o.done = true; o.k.solid = false; bites.push(o); A.ne++; const d = onHeart(bites.length - 1); A.carry = { o, t: 0, p0: o.g.position.clone(), q0: o.g.quaternion.clone(), now: o.g.position.clone(), ...d }; }
  const rest = () => (G.on() ? G.rest() : null);

  // ── 매 틀 ──
  function slideAll(dt, hard) { for (const w of A.tw) { w.t += dt; if (hard) w.t = w.dur; if (w.t < 0) continue; w.from ??= { p: w.o.position.clone(), q: w.o.quaternion.clone() }; const k = smooth(0, 1, w.t / w.dur); w.o.position.lerpVectors(w.from.p, w.to.p, k); w.o.position.y += Math.sin(k * PI) * w.arc; w.o.quaternion.copy(w.from.q).slerp(w.to.q, k); if (w.t >= w.dur && !w.end) { w.end = 1; if (w.lead && w.arc > 2 && Math.abs(w.to.p.x) < 25) snd.slap(); } } A.tw = A.tw.filter((w) => !w.end); }
  function tick(dt, hard) {
    if (!A.on) return; const e = hard ? 1 : Math.min(1, dt * 6), act = X.down && !X.busy; slideAll(dt, hard); G.tick(dt, hard); const dx = A.dish ? 0 : -40; if (dish.position.x !== dx) { const o = dish.position.x, n = hard ? dx : o + clamp(dx - o, -58 * dt, 58 * dt); dish.position.x = n; for (const k of [...served[0], ...served[1], ...bites]) if (k !== A.carry?.o) k.g.position.x += n - o; showDish(); }
    if (A.id === 'skin') { const d = PULL * smooth(0, 1, progress()), a = AT.peel(); if (!X.busy) for (const k in P) P[k].position.copy(a.p).add(t3.set(-Math.cos(0.1) * d, 0, -Math.sin(0.1) * d)); A.slip = Math.max(0, A.slip - dt); A.ang += (Math.max(0, X.tilt) * PI / 180 - A.ang) * e; A.taut += ((A.slip > 0 ? 0.35 : 1) - A.taut) * e; }
    if (A.id === 'engawa') A.gap += ((X.busy ? 0.35 : act ? 0.2 : 0.12) - A.gap) * e;
    if (A.cur && !A.carry && A.id === 'slice') { const a = sliceHome(A.cur), q = new THREE.Quaternion().setFromAxisAngle(t3.set(-SY, CYAW, 0).applyQuaternion(a.q), 0.16 * A.w ** 2); A.cur.g.quaternion.copy(a.q).premultiply(q); A.cur.g.position.copy(a.p); }
    if (A.carry) { const k_ = A.carry, o = k_.o; k_.t = hard ? 1 : Math.min(1, k_.t + dt / 0.85); const k = smooth(0.16, 0.9, k_.t); o.g.quaternion.copy(k_.q0).slerp(k_.q, k); o.g.position.lerpVectors(k_.p0, k_.p, k); o.g.position.y += Math.sin(k * PI) * 4.2; k_.now.copy(o.g.position); if (k_.t >= 1) { A.carry = null; if (A.id === 'slice') { A.cur = null; A.w = 0; } snd.slap(); } }
    if (['grip', 'skin', 'engawa'].includes(A.id) && meshes.loin && (hard || act || X.busy || A.id === 'skin' || A.gap > 0.01 && A.id === 'engawa')) place(); root.updateMatrixWorld(true);
  }

  // ── 칼 자세 ── act = 살에 닿았나
  const basis = (q, x, y) => { Bx.copy(x).normalize(); By.copy(y).addScaledVector(Bx, -y.dot(Bx)).normalize(); Bz.crossVectors(Bx, By); return q.setFromRotationMatrix(m4.makeBasis(Bx, By, Bz)); }, dirX = V(), dirY = V();
  function knife(pt, act, q, p, tilt = X.tilt) { if (!X.busy && (A.tw.some((w) => w.lead) || A.id === 'grip' && X.handFar > 4)) return null; /* 왼손이 살을 옮기는 동안 칼은 비켜 있다 */ if (X.busy && A.kp) { q.copy(A.kp.q); return p.copy(A.kp.p); } if (!X.busy) A.kp = null; const r = aim(pt, act, q, p, tilt); if (X.busy) A.kp = { p: p.clone(), q: q.clone() }; return r; }
  function aim(pt, act, q, p, tilt) {
    const id = A.id, up = X.busy ? 1 : 0, w = pt.w ?? A.w; if (!['grip', 'skin', 'engawa', 'slice', 'sliceE'].includes(id)) return null; { const a = id === 'grip' || id === 'skin' ? AT.peel() : AT.work(); dirX.set(1, 0, 0).applyQuaternion(a.q); dirY.set(0, 1, 0).applyQuaternion(a.q); if (far() < 0) { dirX.negate(); dirY.negate(); } } /* dirX = 도마에서 오른쪽 · dirY = 먼 쪽 */
    if (id === 'grip') { const y0 = (spine(XG) + edge(XG)) / 2, T = bare(XG, y0); world(P.hide, XG + 0.02, y0, act ? HIDE + T * (1 - A.grip) : T + 1.7, p); p.addScaledVector(dirY, act ? clamp(pt.y, -3, 3) * 0.6 : 1.5); E.copy(dirY); E.y = -0.12; basis(q, E, UP); p.addScaledVector(Bx, 4.2); p.y += 4 * up; p.x += 9 * up; return p; }
    if (id === 'skin') { const t = Math.max(0, tilt) * PI / 180, x = act ? pt.x : Math.min(XG + 0.3, A.xs + 0.4), xc = clamp(x, c.xh, XG); world(P.hide, xc, farY(xc) + off() * (TIP() + (act ? A.saw * SAW() : 0)), HIDE + 0.03, p); p.addScaledVector(dirX, xc - x + 13 * up); p.y += 6 * up; E.copy(dirX).multiplyScalar(Math.cos(t)); E.y = Math.sin(t); basis(q, dirY, E); return p; }
    if (id === 'engawa') { const x = act ? K.x : clamp(pt.x, c.xh - 0.2, XG + 0.2), xm = clamp(x, c.xh + 2.5, XG - 2.5), sl = eng(xm - c.dir * 2.5) - eng(xm + c.dir * 2.5), T = bare(clamp(x, c.xh, XG), eng(x)); world(P.loin, x, eng(clamp(x, c.xh, XG)), HIDE + (act ? T * (1 - at(dep, x)) + 0.01 : T + 1.6), p); p.x += 14 * up; p.y += 3 * up; E.copy(dirX).multiplyScalar(-5).addScaledVector(dirY, -c.h * sl).normalize(); E.y = -0.46; basis(q, E, UP); return p; }
    if (id === 'sliceE') { const b = bits[Math.min(A.bit, bits.length - 1)]; if (!b) return null; const a = AT.eat(), x = c.dir * b.q, ym = (edge(x) + eng(x)) / 2, T = bare(clamp(x, c.xh, XG), ym), f = frame(x, ym, 0, [0, 0, 0]); p.set(f[0] + 0.02, f[1], HIDE + (act ? T * (1 - w) : T + 1.6) + 0.02).applyQuaternion(a.q).add(a.p); E.copy(dirY); E.y = -0.1; basis(q, E, UP); p.addScaledVector(Bx, lerp(1.5, 5.5, act ? 1 - w : 1)); p.x += 9 * up; p.y += 4 * up; return p; }
    const a = sliceAng(tilt), b = A.cur && !A.carry && act ? A.cur.b : nextPlane(a), { T, near: n, far: f } = faceOf(b), mid = (n + f) / 2, sag = 0.03 - KNIFE_BELLY * Math.sin(a), d0 = Math.min(13, (T - sag) / DROP), d = lerp(d0, (n - mid) / CYAW + 2.6, act ? w : 0), h = Math.max(sag, (act ? T * (1 - smooth(0, 0.7, w)) : T + 1.1) - DROP * d), k = mid + d * CYAW, W = AT.work();
    p.set(b.s - k * TY + h * b.cot - c.cx, k, h + HIDE).applyQuaternion(W.q).add(W.p); E.copy(dirX).multiplyScalar(CYAW).addScaledVector(dirY, SY).multiplyScalar(Math.cos(a)); E.y = Math.sin(a); p.y += 4 * up; t3.copy(dirY).multiplyScalar(CYAW).addScaledVector(dirX, -SY).addScaledVector(E, -DROP / E.y); basis(q, t3, E); return p;
  }
  /** 시범과 유령 칼이 따라가는 길 */
  function path(t) {
    if (G.on()) return G.path(); const id = A.id, seg = (n, use) => ({ m: Math.floor(t / n), u: clamp((t % n) / (n * use)), n });
    if (id === 'grip') { const { u, n } = seg(0.95, 0.75); return { x: XG, y: lerp(2.6, -2.6, u), down: u < 1 && !A.tw.length, tilt: 0, len: n }; }
    if (id === 'skin') { const { u, n } = seg(6.4, 0.97); return { x: lerp(XG, c.xh - 1, u), y: 1.6 * Math.sin(u * 40), down: u < 1, tilt: IDEAL.skin, len: n }; }
    if (id === 'engawa') { const { u, n } = seg(1.7, 0.8), [a, b] = c.dir > 0 ? [c.xh, XG] : [XG, c.xh]; return { x: lerp(a, b, u), y: 0, down: u < 1, tilt: 0, len: n }; }
    if (id === 'slice') { const { u, n } = seg(1.6, 0.5); return { x: 20 * kH, y: lerp(4, -1.6, u), w: u, down: u < 1, tilt: IDEAL.slice, len: n }; }
    if (id === 'sliceE') { const { u, n } = seg(1.45, 0.45); return { x: 20 * kH, y: lerp(2.5, -1.2, u), w: u, down: u < 1 && !A.tw.length, tilt: 0, len: n }; }
    return null;
  }

  // ── 왼손 ──
  const tips = [V(), V(), V()], key = [V(), undefined, undefined, undefined, V()], REST = { mode: 'rest', p: V(-24, 6, 17), y: V(0.35, -0.12, -0.92), z: UP }, DONE = { ...REST, p: V(-30, 5, 31) };
  /** 손끝 셋을 한 점에 모아 누른다 */ const press = (p, y = V(0.66, -0.36, -0.58), wall = 0) => { tips.forEach((t, i) => t.set(p.x + (i - 1) * 0.3, p.y, p.z + (1 - i) * 1.25)); return { mode: 'tips', tips, p: V(p.x - y.x * 17.6, p.y + 7.8, p.z - y.z * 17.6 - 1.2), y, z: V(0.35, 0.93, 0.05), wall }; };
  /** 좁은 끝을 엄지와 검지로 꼭 집는다 — 검지는 밑, 엄지는 위 */
  function keyHide() { const x = X1 - 0.6 * Math.max(0.7, kH), y = (edge(x) + spine(x)) / 2, w = (t, o) => { const r = hideD(x, y, c.s * (SURF(x, y) - t), [0, 0, 0]); return P.hide.localToWorld(o.set(r[0], r[1], r[2])); }, a = w(0, t1), b = w(T0(x, y), t2), z = V().copy(b).sub(a).normalize(); if (z.y < 0) z.negate(); key[0].copy(a).addScaledVector(z, -0.7); key[4].copy(b).addScaledVector(z, 0.78); const dir = V(0.94, -0.12, -0.32), d = dir.addScaledVector(z, -dir.dot(z)).normalize(), side = V().crossVectors(d, z); return { mode: 'tips', pose: 'key', tips: key, p: V().copy(a).add(b).multiplyScalar(0.5).addScaledVector(side, -3.45).addScaledVector(d, -8.7).addScaledVector(z, 5.4), y: d, z, wall: 0 }; }
  const topOf = (g, x, y) => { const o = world(g, x, y, T0(x, y)); o.y += 0.72; return o; }, midE = () => [18 * kH, (edge(18 * kH) + eng(18 * kH)) / 2], midL = () => [17 * kH, (spine(17 * kH) + eng(17 * kH)) / 2];
  function hand() {
    if (G.on()) return G.left(DONE); const id = A.id; if (id === 'done' || id === 'ask') return DONE; const mv = A.tw.find((w) => w.lead && w.t > -0.45);
    if (mv) { if (mv.o === P.hide) return keyHide(); if (mv.o === P.eng) return press(topOf(P.eng, ...midE())); if (mv.o === P.loin) { if (meshes.block) { const [x, y] = onPlane(planeOf(A.plane.s + 1.5, 1.2), 0.5, 1); return press(topOf(P.loin, x, y)); } return press(topOf(P.loin, ...midL())); } const b = bits.find((o) => o.g === mv.o); if (b) { t1.copy(b.g.position); t1.y += 1.2; return press(t1.clone()); } return REST; }
    if (id === 'grip') { const x = X1 - 1.0 * kH; [0, 1].forEach((i) => { const y = lerp(edge(x), spine(x), c.e > 0 ? 0.35 + i * 0.35 : 0.65 - i * 0.35); world(P.hide, x, y, T0(x, y), tips[i]); tips[i].y += 0.75; }); if (tips[0].z < tips[1].z) { t1.copy(tips[0]); tips[0].copy(tips[1]); tips[1].copy(t1); } const y = V(0.78, -0.52, -0.2); return { mode: 'tips', tips: tips.slice(0, 2), p: V(tips[1].x - y.x * 17.4, tips[1].y + 7.4, tips[1].z - y.z * 17.4 - 1), y, z: V(0.45, 0.9, 0.05), wall: 1 }; }
    if (id === 'skin') return keyHide();
    if (id === 'engawa') { if (X.busy) return press(topOf(P.eng, ...midE())); const x = (c.dir > 0 ? 15 : 25) * kH, y = eng(x) - c.h * 5.5, w = world(P.loin, x, y, T0(x, (eng(x) + spine(x)) / 2)), yv = V(0.98, -0.05, 0.05); return { mode: 'hold', p: V(w.x - yv.x * 8.6, w.y + 1.5, w.z - yv.z * 8.6 - 1.2), y: yv, z: UP, wall: -1 }; }
    const c_ = A.carry; if (id === 'slice') { // 저민 살은 가볍게 얹은 손끝에 붙어 온다
      if (X.busy && !(c_ && c_.t < 0.86)) return REST; const go = c_ && c_.t < 0.86, pl = go ? c_.o.a : A.cur && !c_ ? A.cur.a : A.plane, a = pl.a, k = go ? smooth(0.1, 0.7, c_.t) : 0, W = AT.work(); tips.forEach((t, i) => { const [x, y] = onPlane(pl, 0.25 + 0.25 * i, 0.7), f = frame(x, y, HIDE + 0.7 * bare(x, y), [0, 0, 0]); t.set(...f).applyQuaternion(W.q).add(W.p); t2.set(-Math.sin(a) * CYAW, -Math.sin(a) * SY, Math.cos(a)).applyQuaternion(W.q); t.addScaledVector(t2, 1.05); if (go) { t.sub(c_.p0); t.y = lerp(t.y, 0.95, k); t.x *= 1 - 0.3 * k; t.add(c_.now); } });
      const y = V(lerp(0.76, 0.62, k), -0.36, lerp(-0.3, -0.62, k)); return { mode: 'tips', tips, p: V(tips[1].x - y.x * 17.6, tips[1].y + 7.8, tips[1].z - y.z * 17.6 - 1.5), y, z: V(0.35, 0.93, 0.05), wall: !go || c_.t < 0.4 ? 1 : 0 }; }
    if (id === 'sliceE') { const b = c_ && c_.t < 0.86 ? c_.o : bits[A.bit]; if (!b || b.done && !(c_ && c_.t < 0.86)) return REST; t1.copy(b.g.position); if (!b.done) t1.addScaledVector(t2.set(-1, 0, 0).applyQuaternion(b.g.quaternion), 0.7); t1.y += 1.25; return press(t1.clone(), V(0.76, -0.36, -0.36), b.done ? 0 : 1); }
    return REST;
  }
  /** 접시 · 종지 — 살은 엔진의 경계가 본다 */
  const dist = (p) => { let d = 9; if (A.on && dish.visible && dish.position.x > -0.1) { const r = Math.hypot(p.x - PLATE.x, p.z - PLATE.z) - PLATE_R, h = p.y - 0.55; d = r > 0 || h > 0 ? Math.hypot(Math.max(r, 0), Math.max(h, 0)) : Math.max(r, h); } return Math.min(d, G.dist(p)); };
  /** 왼손이 들고 있는 것은 손을 막지 않는다 */ const held = (o) => A.on && (o.parent === P.hide && (A.id === 'skin' || !!X.busy) || A.carry?.o.g === o.parent);
  function view(cT, lT, tip) {
    if (G.on()) return G.view(cT, lT, tip); const id = A.id; if (id === 'done' || id === 'ask') { const g = G.made() ? 1 : 0; cT.set(PLATE.x + 1 + 3 * g, 42 + 5 * g, 23 + 5 * g); lT.set(PLATE.x + 1.5 + 3 * g, 0, PLATE.z + 1.2 + 2 * g); return 34; }
    if (id === 'slice' || id === 'sliceE') { cT.set(tip ? 1 : -5, tip ? 27 : 45, tip ? 27 : 32); lT.set(tip ? 3 : -5, 0.5, tip ? 6 : 1.4); return tip ? 30 : 36; }
    if (id === 'engawa') { cT.set(5, tip ? 22 : 34, tip ? 27 : 33); lT.set(5.5, 0.6, tip ? 9 : 5); return tip ? 30 : 34; } const x = world(P.hide, clamp(A.xs, c.xh, XG), spine(XG), 0, t1).x; cT.set(lerp(-1, x, 0.35) + 1, tip ? 18 : 30, tip ? 27 : 35); lT.set(lerp(0, x, tip ? 0.8 : 0.3), 1, tip ? 8 : 6); return tip ? 32 : 36;
  }
  reset();
  return { on: () => A.on, enter, reset, fill, jump, after, choose, held, dist, moving: () => A.tw.length > 0 || !!A.carry, tick, at: () => c.k, A, G, c, P, served, bites, bits, result: () => ({ slices: A.n, engawa: A.ne, skin: A.skinLeft, torn: A.torn, garnish: G.made() }), progress, pick, begin, cut, rest, path, hand, knife, view };
}
