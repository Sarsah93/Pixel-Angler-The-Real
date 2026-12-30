/**
 * @file garnishAct.mjs
 * @description 415(12) 손질 3D 마무리 — 회를 다 담은 접시 곁에 종지를 놓고 간장을 따르고, 접시 빈 가장자리에 와사비를 짠다.
 * 종지 · 회간장 · 와사비가 모두 있을 때만 열린다(엔진의 kit). 잘하고 못하고는 없다 — 누르는 동안 따라지고 짜인다.
 * 왼손이 종지를 놓고, 오른손이 병과 튜브를 화면 밖에서 차례로 들고 온다. 도구는 엄지가 위로 오게 쥔다:
 *   병은 아래팔을 안으로 돌려 기울이고(부리는 종지 위에 머문다), 튜브는 짤주머니처럼 새끼손가락 쪽 아래로 짠다.
 * 도구 자리: 원점 = 쥔 가운데 · +y = 엄지 쪽(위) · −z = 손가락 쪽(아래팔이 뻗은 쪽) · −x = 손바닥이 보는 쪽.
 */
import { clamp, lerp, smooth } from './fishAnatomy.mjs';

export const GARNISH_STAGES = [{ id: 'soy', garnish: 1, ch: 10, name: '간장 따르기', cue: '누르고 있는 동안 따르기' }, { id: 'wasabi', garnish: 1, ch: 10, name: '와사비 짜기', cue: '누르고 있는 동안 짜기' }];
/** 접시 바깥 고리에서 와사비가 앉을 자리로 비워 두는 각(rad) */
export const ROOM = 0.62;
const BOWL_R = 3.3, BOWL_H = 2.15, /** 병 부리 · 튜브 꼭지의 자리(도구 자리의 y) */ SPOUT = 9.4, NOZZLE = -8.1, /** 아래팔이 뻗은 쪽 */ YAW = 0.585, G_ = 981;
/** 이만큼은 담겨야 끝난다 · 넘치지 않게 저절로 멎는 자리 */
const ENOUGH = { soy: 0.45, wasabi: 0.4 }, HOVER = { soy: 0.5, wasabi: -0.42 };

export function createGarnishAct(THREE, parent, PLATE, X, snd, /** 와사비가 앉는 자리 — 접시 가운데에서(바깥 고리의 빈 자리) */ wasabiR = 7.1) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rgb = (h) => new THREE.Color(h).convertSRGBToLinear(), group = new THREE.Group(); parent.add(group);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o), lathe = (pts, m, n = 64) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), m); o.castShadow = o.receiveShadow = true; return o; };
  const BOWL_AT = V(PLATE.x + 11.3, 0, PLATE.z + 11.4), F_W = 1.46, WASABI_AT = V(PLATE.x + Math.cos(F_W) * wasabiR, 0.3, PLATE.z + Math.sin(F_W) * wasabiR), AWAY = V(47, 13, 31), BOWL_AWAY = V(-47, 9, 24);

  // ── 종지 ── 안쪽이 흰 자기. 간장이 얕으면 바닥이 비친다
  const bowl = new THREE.Group(), inner = [[0, 0.42], [1.5, 0.5], [2.3, 0.85], [2.85, 1.4], [3.1, 2.0]], rAt = (h) => { let k = 1; while (k < inner.length - 1 && inner[k][1] < h) k++; const [a, b] = [inner[k - 1], inner[k]]; return lerp(a[0], b[0], clamp((h - a[1]) / (b[1] - a[1]))); };
  bowl.add(lathe([...inner, [3.2, 2.13], [BOWL_R, 2.1], [3.12, 1.5], [2.6, 0.75], [1.9, 0.38], [1.75, 0.02], [0, 0.02]], phys({ color: rgb(0xe9e6da), roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.2, side: THREE.DoubleSide })));
  const line = new THREE.Mesh(new THREE.TorusGeometry(3.24, 0.055, 8, 96), new THREE.MeshStandardMaterial({ color: rgb(0x33505f), roughness: 0.5 })); line.rotation.x = Math.PI / 2; line.position.y = 2.12; bowl.add(line); group.add(bowl);
  const RN = 14, TN = 56, pool = new THREE.Mesh(new THREE.BufferGeometry(), phys({ color: rgb(0x2a0d05), roughness: 0.2, reflectivity: 0.2, envMapIntensity: 0.22, transparent: true })), pp = new Float32Array((RN * TN + 1) * 3), pi = [];
  for (let j = 0; j < TN; j++) { const n = (j + 1) % TN; pi.push(0, 1 + n, 1 + j); for (let i = 0; i < RN - 1; i++) { const a = 1 + i * TN + j, b = 1 + i * TN + n, c = a + TN, d = b + TN; pi.push(a, b, c, b, d, c); } } pool.geometry.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pool.geometry.setIndex(pi); bowl.add(pool);

  // ── 회간장 병 ── 갈색이 비치는 작은 병 · 빨간 마개
  const bottle = new THREE.Group(); bottle.add(lathe([[0, -6], [2.05, -6], [2.3, -5.7], [2.3, 3.2], [2.1, 4.3], [1.25, 5.8], [1.05, 6.4], [1.05, 7.1], [0, 7.1]], phys({ color: rgb(0x241009), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 })));
  bottle.add(lathe([[2.325, -4.4], [2.34, -4.35], [2.34, 2.1], [2.325, 2.15]], phys({ color: rgb(0xe8dcc0), roughness: 0.7 }))); for (const [y, h, c] of [[-3.9, 0.35, 0xa3352a], [1.35, 0.35, 0xa3352a], [-1.2, 1.5, 0x54301c]]) bottle.add(lathe([[2.352, y], [2.352, y + h]], phys({ color: rgb(c), roughness: 0.7 })));
  bottle.add(lathe([[1.32, 6.35], [1.32, 7.7], [1.1, 7.95], [0.5, 8.1], [0.34, 8.4], [0.27, SPOUT], [0.17, SPOUT], [0.17, 8.2]], phys({ color: rgb(0xb8322a), roughness: 0.4, clearcoat: 0.3, side: THREE.DoubleSide }), 40)); group.add(bottle);

  // ── 와사비 튜브 ── 끝은 납작하게 눌러 붙이고, 꼭지 쪽으로 갈수록 둥글다
  const tube = new THREE.Group(), shape = (y) => { const k = smooth(6.6, -3.5, y); return [lerp(0.09, 1.45, k ** 0.8), lerp(2.35, 1.62, k)]; }, tg = new THREE.BufferGeometry(), TU = 40, TV = 26, tp = new Float32Array((TU + 1) * (TV + 1) * 3), tc = new Float32Array(tp.length), ti = [];
  for (let j = 0; j < TV; j++) for (let i = 0; i < TU; i++) { const a = j * (TU + 1) + i, b = a + TU + 1; ti.push(a, a + 1, b, a + 1, b + 1, b); } tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tc, 3)); tg.setIndex(ti);
  const cols = [rgb(0xf0f1e6), rgb(0x5d8f3a), rgb(0xb9cf6c)]; let dent = -1;
  /** 눌린 튜브 — 쥔 자리가 납작해지고 옆으로 퍼진다 */
  function squeeze(k) { if (Math.abs(k - dent) < 0.01) return; dent = k; for (let j = 0; j <= TV; j++) { const y = lerp(-5.2, 7, j / TV), [a, b] = shape(y), g = k * Math.exp(-((y / 3.2) ** 2)); for (let i = 0; i <= TU; i++) { const t = i / TU * Math.PI * 2, o = (j * (TU + 1) + i) * 3, c = y < -3.9 || (y > 4.4 && y < 4.95) ? cols[1] : y > -1.6 && y < 1.4 ? cols[2] : cols[0]; tp[o] = Math.cos(t) * a * (1 - 0.3 * g); tp[o + 1] = y; tp[o + 2] = Math.sin(t) * b * (1 + 0.1 * g); c.toArray(tc, o); } } tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true; tg.computeVertexNormals(); }
  squeeze(0); { const m = new THREE.Mesh(tg, phys({ vertexColors: true, roughness: 0.42, clearcoat: 0.35, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; tube.add(m, lathe([[1.5, -5.15], [1.25, -5.55], [0.62, -5.8], [0.55, -6.6], [0.34, NOZZLE], [0.24, NOZZLE], [0.24, -7]], phys({ color: rgb(0x4c7a31), roughness: 0.45, side: THREE.DoubleSide }), 36)); } group.add(tube);

  // ── 간장 줄기 ── 부리에서 떨어지는 가는 줄. 켜고 끈 때를 기억해 머리와 꼬리가 따로 떨어진다
  const SN = 22, SM = 8, sg = new THREE.BufferGeometry(), sp = new Float32Array((SN + 1) * SM * 3), si = []; for (let j = 0; j < SN; j++) for (let i = 0; i < SM; i++) { const a = j * SM + i, b = j * SM + (i + 1) % SM; si.push(a, a + SM, b, b, a + SM, b + SM); } sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setIndex(si);
  const stream = new THREE.Mesh(sg, phys({ color: rgb(0x3a1407), roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.94 })); stream.frustumCulled = false; stream.castShadow = true; group.add(stream);

  // ── 와사비 ── 별 모양 꼭지에서 나온 줄이 감기며 쌓인다
  const WN = 150, WM = 20, wg = new THREE.BufferGeometry(), wp = new Float32Array((WN + 1) * WM * 3), wi = []; for (let j = 0; j < WN; j++) for (let i = 0; i < WM; i++) { const a = j * WM + i, b = j * WM + (i + 1) % WM; wi.push(a, a + WM, b, b, a + WM, b + WM); } wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setIndex(wi);
  const paste = new THREE.Mesh(wg, phys({ color: rgb(0xa3b85a), roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.5 })); paste.castShadow = paste.receiveShadow = true; paste.frustumCulled = false; paste.position.copy(WASABI_AT); group.add(paste);
  // 갈아 넣은 알갱이 — 매끈하면 크림으로 보인다
  paste.material.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG; float hg(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); } float ng(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hg(i), hg(i + vec3(1,0,0)), f.x), mix(hg(i + vec3(0,1,0)), hg(i + vec3(1,1,0)), f.x), f.y), mix(mix(hg(i + vec3(0,0,1)), hg(i + vec3(1,0,1)), f.x), mix(hg(i + vec3(0,1,1)), hg(i + vec3(1,1,1)), f.x), f.y), f.z); }').replace('#include <map_fragment>', 'float gn_ = ng(vG * 9.) * .6 + ng(vG * 21.) * .4; diffuseColor.rgb *= .74 + .5 * gn_; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .68, .38), smoothstep(.72, .8, ng(vG * 15.)) * .5);'); };
  const TURNS = 2.6, coil = (u, o) => { const a = u * TURNS * Math.PI * 2 + 0.6, r = 1.12 * (1 - u) ** 0.72; return o.set(Math.cos(a) * r, 0.42 + 1.75 * u ** 1.05, Math.sin(a) * r); };
  const c0 = V(), c1 = V(), tT = V(), nN = V(), bB = V();
  function squirt(s) { paste.visible = s > 0.005; if (!paste.visible) return; for (let j = 0; j <= WN; j++) { const u = Math.min(s, j / WN * s), end = clamp((s - u) / 0.05), r = (0.54 - 0.16 * u) * Math.sqrt(end * (2 - end)) + 0.004; coil(u, c0); coil(Math.min(1, u + 0.004), c1); if (u > 0.995) c1.copy(c0).add(UP); tT.copy(c1).sub(c0).normalize(); nN.crossVectors(UP, tT).normalize(); bB.crossVectors(tT, nN); for (let i = 0; i < WM; i++) { const a = i / WM * Math.PI * 2, q = r * (1 + 0.13 * Math.cos(5 * a + u * 9)), o = (j * WM + i) * 3; c1.copy(c0).addScaledVector(nN, Math.cos(a) * q).addScaledVector(bB, Math.sin(a) * q); wp[o] = c1.x; wp[o + 1] = Math.max(0.01, c1.y); wp[o + 2] = c1.z; } } wg.attributes.position.needsUpdate = true; wg.computeVertexNormals(); }

  // ── 상태 ── level = 간장 · size = 와사비(0 ~ 1) · tilt = 병이 누운 각 · held = 오른손이 도구를 쥐었나
  const S = { id: '', level: 0, size: 0, tilt: HOVER.soy, held: false, out: false, laid: 0, from: null, on: -9, off: -8, t: 0, squeeze: 0, ripple: 0, ready: false, /** 종지가 가야 할 자리 */ want: BOWL_AWAY.clone() }, REST = {};
  const T = { p: AWAY.clone(), q: new THREE.Quaternion() }, want = { p: V(), q: new THREE.Quaternion() }, qz = new THREE.Quaternion(), YQ = new THREE.Quaternion().setFromAxisAngle(UP, YAW), v = V(), w = V();
  const amount = () => (S.id === 'soy' ? S.level : S.size), tipY = () => (S.id === 'soy' ? SPOUT : NOZZLE), tool = () => (S.id === 'soy' ? bottle : tube), height = () => lerp(0.42, 1.75, S.level ** 0.62), poolY = () => BOWL_AT.y + height(), tipAt = (o) => o.set(0, tipY(), 0).applyQuaternion(T.q).add(T.p);
  /** 부리에서 나가는 빠르기 — 누운 쪽으로 조금 */
  const jetV = (o) => o.set(-Math.sin(S.tilt), 0, 0).applyQuaternion(YQ).multiplyScalar(16), fall = (y0) => Math.sqrt(Math.max(0.01, 2 * (y0 - poolY()) / G_));
  /** 도구가 있을 자리 — 부리(꼭지) 자리를 먼저 정하고 몸을 거꾸로 센다. 기울이는 동안 부리는 제자리다 */
  function goal() {
    want.q.copy(YQ).multiply(qz.setFromAxisAngle(w.set(0, 0, 1), S.id === 'soy' ? S.tilt : HOVER.wasabi)); if (S.out || !S.laid || S.laid < 1) { want.p.copy(AWAY); return want; }
    if (S.id === 'soy') { const y = Math.max(6.4, 0.9 + 15.4 * Math.cos(S.tilt) + 2.3 * Math.sin(S.tilt)); /* 세워 들수록 높이 — 병 바닥이 도마에 박히지 않게 */ want.p.copy(BOWL_AT); want.p.y = y; want.p.addScaledVector(jetV(v), -fall(y)); } else { coil(Math.min(1, S.size), want.p).add(WASABI_AT); want.p.y += 0.42 + (S.press ? 0 : 1.3); }
    want.p.sub(v.set(0, tipY(), 0).applyQuaternion(want.q)); return want;
  }
  function ripple(dt) {
    pool.visible = S.level > 0.004; if (!pool.visible) return; S.ripple += ((S.flow ? 1 : 0) - S.ripple) * Math.min(1, dt * (S.flow ? 9 : 2.2)); const y = height(), R = rAt(y) + 0.02; pp[1] = y; for (let i = 0; i < RN; i++) for (let j = 0; j < TN; j++) { const r = R * (i + 1) / RN, a = j / TN * Math.PI * 2, o = (1 + i * TN + j) * 3; pp[o] = Math.cos(a) * r; pp[o + 1] = y + 0.022 * S.ripple * Math.sin(r * 7 - S.t * 26) * Math.exp(-r * 0.8); pp[o + 2] = Math.sin(a) * r; }
    pool.geometry.attributes.position.needsUpdate = true; pool.geometry.computeVertexNormals(); pool.material.opacity = lerp(0.86, 0.99, smooth(0, 0.3, S.level));
  }
  function drip() {
    const p0 = tipAt(c0).clone(), y0 = p0.y, Tf = fall(y0), head = clamp((S.t - S.on) / Tf), tail = S.off > S.on ? clamp((S.t - S.off) / Tf) : 0; stream.visible = S.id === 'soy' && head > tail && S.held; if (!stream.visible) return head >= 1 && tail < 1 && S.on > S.off - 9; jetV(v);
    for (let j = 0; j <= SN; j++) { const k = lerp(tail, head, j / SN), t = k * Tf, r = 0.15 / (1 + 1.1 * k) * (1 + 0.12 * Math.sin(k * 14 - S.t * 34)) * (j === 0 && tail > 0 || j === SN && head < 1 ? 0.3 : 1), x = p0.x + v.x * t, y = p0.y - 0.5 * G_ * t * t, z = p0.z + v.z * t; for (let i = 0; i < SM; i++) { const a = i / SM * Math.PI * 2, o = (j * SM + i) * 3; sp[o] = x + Math.cos(a) * r; sp[o + 1] = y; sp[o + 2] = z + Math.sin(a) * r; } }
    sg.attributes.position.needsUpdate = true; sg.computeVertexNormals(); return head >= 1;
  }

  // ── 드나들기 ──
  function reset() { Object.assign(S, { id: '', level: 0, size: 0, held: false, out: false, laid: 0, from: null, on: -9, off: -8, flow: false, squeeze: 0, press: false, ready: false, tilt: HOVER.soy }); group.visible = false; squirt(0); pool.visible = stream.visible = bottle.visible = tube.visible = bowl.visible = false; T.p.copy(AWAY); }
  function enter(id, hard) {
    S.id = id === 'soy' || id === 'wasabi' ? id : ''; group.visible = !!S.id || S.level > 0; if (!S.id) { bottle.visible = tube.visible = stream.visible = false; return; }
    S.out = S.ready = S.press = false; S.on = -9; S.off = -8; S.t = 0; S.tilt = HOVER.soy; T.p.copy(AWAY); S.held = false; bottle.visible = tube.visible = false;
    if (id === 'soy') { S.level = S.size = 0; S.laid = hard ? 1 : 0; squirt(0); } else S.laid = 1; bowl.visible = S.laid > 0; bowl.position.copy(S.laid ? BOWL_AT : BOWL_AWAY);
  }
  function fill(id) { if (id === 'soy') { S.level = 0.82; S.laid = 1; bowl.visible = true; bowl.position.copy(BOWL_AT); ripple(1); } else { S.size = 0.92; squirt(S.size); } group.visible = true; }
  const over = () => { S.press = S.flow = false; S.off = Math.max(S.off, S.t); let q = 0; return { t: 1.15, fn: (d) => { q += d; if (q > 0.28) S.out = true; } }; };
  /** 누르고 있다 — 다 차면 저절로 멎는다 */
  function cut(dt) {
    if (!S.ready) return null; S.press = true;
    if (S.id === 'soy') { if (S.tilt > 1.32 && S.off >= S.on) S.on = S.t; if (S.level >= 1) return over(); } else if (S.near) { S.size = Math.min(1, S.size + dt / 2.6 * smooth(0.25, 0.9, S.squeeze)); squirt(S.size); if (S.size >= 1) return over(); }
    return null;
  }
  /** 손을 뗐다 — 넉넉하면 끝낸다 */
  function rest() { S.press = false; if (S.on > S.off) S.off = S.t; return amount() >= ENOUGH[S.id] ? over() : null; }
  function tick(dt, hard) {
    if (!S.id) return; S.t += dt; const e = (k) => (hard ? 1 : 1 - Math.exp(-dt * k));
    if (S.laid < 1 && (S.laid > 0 || S.t > 0.2 && X.handFar < 1.5 || hard)) { if (!S.laid) bowl.visible = true; const was = S.laid; S.laid = hard ? 1 : Math.min(1, S.laid + dt / 1.15); const k = smooth(0, 1, S.laid); bowl.position.lerpVectors(BOWL_AWAY, BOWL_AT, k); bowl.position.y += Math.sin(k * Math.PI) * 2; S.want.copy(bowl.position); if (!hard && S.laid < 1) { /* 손에 붙어 온다 — 손이 뒤처진 만큼 종지도 늦다 */ const to = left(REST).p; bowl.position.add(v.copy(X.hand.pos).sub(to).multiplyScalar(1 - smooth(0.9, 1, S.laid))); } if (was < 1 && S.laid >= 1) snd.clink(); }
    if (hard && !S.out) S.held = true; S.tilt += ((S.id === 'soy' && S.press && S.ready ? 1.6 : HOVER.soy) - S.tilt) * e(S.press ? 4.6 : 9); const g = goal(), far = T.p.distanceTo(g.p);
    if (S.held) { const s = Math.min(1 - Math.exp(-dt * 9), 90 * dt / Math.max(far, 1e-3)); T.p.lerp(g.p, hard ? 1 : s); T.q.slerp(g.q, e(14)); } else { T.p.copy(AWAY); T.q.copy(g.q); }
    S.near = far < 0.9; S.ready ||= S.held && far < 0.8 && S.laid >= 1 && !S.out; const o = tool(); (o === tube ? bottle : tube).visible = false; o.visible = S.held; o.position.copy(T.p); o.quaternion.copy(T.q);
    S.squeeze += ((S.id === 'wasabi' && S.press && S.ready ? 1 : 0) - S.squeeze) * e(9); squeeze(S.squeeze); snd.squeeze(S.id === 'wasabi' && S.press && S.near ? S.squeeze : 0);
    S.flow = S.id === 'soy' && !!drip() && (S.off <= S.on || S.t - S.off < 0.1); if (S.flow) S.level = Math.min(1, S.level + dt / 3.1); snd.pour(S.flow ? 0.32 : 0); if (S.id === 'soy' || S.ripple > 0.01) ripple(dt);
  }

  // ── 손 ──
  /**
   * 도구를 쥔 오른손(도구 자리에서) — 봉을 쥐듯 감는다. 손바닥을 대고, 네 손가락과 엄지가 서로 반대쪽으로 돌아 앞에서 마주 문다.
   * 엄지가 손바닥 쪽에 붙으면 힘을 받을 데가 없다. 손 자리와 손가락 각을 함께 풀어 얻은 값이다(손끝은 겉면에서 2mm 안 · 엄지와 손끝은 축을 사이에 두고 맞은편).
   */
  const quat = (a) => new THREE.Quaternion().fromArray(a), GRIPS = {
    soy: { p: V(4.279, 0.87, 6.814), q: quat([0.5972, -0.4375, 0.5362, -0.4056]), pose: { f: [[0.88, 0.9, 0.77, 0.12], [0.74, 1.15, 0.7, 0.16], [0.53, 0.9, 0.76, 0.2], [0.39, 1.08, 0.63, 0.12]], t: [0.5, 0.9, -0.65, 0.6, 1.2] } },
    wasabi: { p: V(2.52, -1.862, 7.72), q: quat([0.4604, -0.5333, 0.5126, -0.4908]), pose: { f: [[0.45, 1.21, 1.13, 0.12], [0.74, 1.52, 1.01, 0], [0.65, 1.46, 0.95, -0.16], [0.45, 1.27, 0.7, -0.2]], t: [0.2, 1.3, -0.65, 1, 0.93] } } };
  const rh = { p: V(), q: new THREE.Quaternion(), pose: null, S };
  /** 오른손이 갈 자리(세상). 아직 안 쥐었으면 화면 밖의 도구로 간다 */
  const right = () => { if (!S.id) return null; const g = GRIPS[S.id]; rh.q.copy(T.q).multiply(g.q); rh.p.copy(g.p).applyQuaternion(T.q).add(T.p); rh.pose = g.pose; return rh; };
  const key = [V(), V(), undefined, undefined, V()];
  /** 왼손 — 종지를 양옆에서 쥐고 와 놓고 물러난다 */
  function left(rest_) {
    if (S.id !== 'soy' || S.laid >= 1) return { ...rest_, slip: true }; const c = v.copy(S.laid ? S.want : BOWL_AWAY), rim = (o, a, r) => o.set(c.x + Math.cos(a) * r, c.y + 1.52, c.z + Math.sin(a) * r);
    rim(key[4], 1.912, 3.98); rim(key[0], 5.078, 3.84); rim(key[1], 4.481, 3.84); // 엄지는 앞, 검지와 중지는 건너편 바깥벽 — 손목 자리는 세 손끝이 다 닿도록 맞춰 푼 값이다
    return { mode: 'tips', firm: true, pose: 'tips', tips: key, p: V(c.x - 5.814, c.y + 10.489, c.z + 5.19), y: V(0.465, -0.43, -0.974), z: V(0.163, 1, -0.094), wall: 0 };
  }
  /** 손이 뚫지 않을 것 — 놓인 종지 */
  const dist = (p) => { if (!bowl.visible || S.laid < 1) return 9; const r = Math.hypot(p.x - BOWL_AT.x, p.z - BOWL_AT.z) - BOWL_R, h = p.y - BOWL_H; return r > 0 || h > 0 ? Math.hypot(Math.max(r, 0), Math.max(h, 0)) : Math.max(r, h); };
  function view(cT, lT, tip) {
    if (S.id === 'soy') { cT.set(tip ? -7 : -8, tip ? 17 : 33, tip ? 25 : 29); lT.set(tip ? -0.5 : -4.6, tip ? 2.2 : 0.6, tip ? 5.6 : 0.4); return 33; }
    cT.set(tip ? WASABI_AT.x - 5.3 : PLATE.x - 3.5, tip ? 14 : 34, tip ? WASABI_AT.z + 15.5 : PLATE.z + 35); lT.set(tip ? WASABI_AT.x : PLATE.x + 3.5, tip ? 1.4 : 0.6, tip ? WASABI_AT.z : PLATE.z + 5.6); return 33;
  }
  reset(); return { S, on: () => !!S.id, enter, fill, reset, cut, rest, tick, right, left, dist, view, progress: () => clamp(amount() / ENOUGH[S.id]), /** 시범 — 넉넉히 담길 때까지 누른다 */ path: () => ({ x: 14, y: 0, down: amount() < 0.85, tilt: 0, len: 4 }), YQ, made: () => S.level > 0 && S.size > 0, hide: (h) => { group.visible = !h && (!!S.id || S.level > 0); } };
}
