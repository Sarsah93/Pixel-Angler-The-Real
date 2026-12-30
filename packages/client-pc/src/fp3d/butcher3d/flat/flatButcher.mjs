/**
 * @file flatButcher.mjs
 * @description 납작 생선 손질 3D 엔진 — 광어 · 도다리 한 마리를 다섯 장으로 뜬다(살 네 장 + 중골). 껍질 · 엔가와 · 회 · 접시는 flatPieces가 맡는다.
 *
 * 몸과 힘으로 정한 것:
 *   머리 = 곧은 칼 두 번(아가미 뒤 → 내장 주머니 뒤에서 꺾어 나간다). 내장은 머리에 붙어 빠진다.
 *   살 = 언제나 사람 쪽 절반을 뜬다. 한 장을 뜨면 생선을 반 바퀴 돌린다 — 먼 쪽을 뜨려면 팔이 생선을 넘어가 손목이 꺾인다.
 *   칼 = 지느러미 안쪽 경계에서 들어가 뼈 위에 누워 등뼈 쪽으로 민다. 왼손은 뜬 살 끝을 집어 뒤로 젖힌다.
 * 단추 · 글은 밖(onState)이 그린다. 겉으로 드러난 함수는 둥근 생선 엔진(createButcher3d)과 이름이 같다.
 * 자리: 몸 자리 = flatAnatomy · 세상 = 도마 위 cm(x 오른쪽 · y 위 · z 손질하는 사람 쪽).
 */
import { clamp, lerp, smooth } from './flatAnatomy.mjs';
import { FLAT } from './flatSpec.mjs';
import { createFlatBody, QUARTERS, quarterOf, NC } from './flatBody.mjs';
import { createFlatCollider } from './flatCollider.mjs';
import { createFlatHands } from './flatHands.mjs';
import { createFlatPieces, PIECE_STAGES, IDEAL } from './flatPieces.mjs';
import { createKnife, BLADE } from '../knifeModel.mjs';
import { createHand } from '../handRig.mjs';
import { createStage } from '../scene.mjs';
import { createCutSound } from '../cutSound.mjs';

/** kin = 하는 일 · s = 면(−1 눈 없는 흰 면 · 1 눈 있는 면) · n = 그 면의 몇째 장(0 · 1) · auto = 저절로 도는 장면 */
const face = (s, ch) => { const k = s < 0 ? 'B' : 'E', w = s < 0 ? '흰 면' : '눈 있는 면'; return [
  { id: 'tail' + k, kin: 'tail', s, ch, name: '꼬리 칼집', cue: '꼬리 앞을 뼈까지' }, { id: 'mid' + k, kin: 'mid', s, ch, name: `${w} 가운데`, cue: '등뼈를 따라 길게' },
  ...[0, 1].flatMap((n) => [{ id: `rim${k}${n + 1}`, kin: 'rim', s, n, ch, name: '지느러미 안쪽', cue: '지느러미 안쪽 선을 따라' }, { id: `open${k}${n + 1}`, kin: 'open', s, n, ch, name: '살 뜨기', cue: '뼈를 타고 등뼈까지' }, { id: `take${k}${n + 1}`, kin: 'take', auto: 1, s, n, ch, name: '들어내기', cue: '' }])]; };
export const STAGES = [
  { id: 'headA', kin: 'head', part: 0, ch: 0, name: '머리 첫 칼', cue: '아가미 뒤로 비스듬히' }, { id: 'headB', kin: 'head', part: 1, ch: 0, name: '머리 둘째 칼', cue: '내장 뒤로 돌아 나가기' }, { id: 'pull', kin: 'pull', auto: 1, ch: 0, name: '머리 떼기', cue: '' },
  ...face(-1, 1), { id: 'askE', kin: 'ask', ch: 2, name: '나머지 두 장', cue: '' }, ...face(1, 2), { id: 'clear', kin: 'clear', auto: 1, ch: 2, name: '중골 치우기', cue: '' }, ...PIECE_STAGES, { id: 'done', kin: 'done', ch: 7, name: '다 떴다', cue: '' }];
const PI = Math.PI, LIE = 24 * PI / 180, YAW = 36 * PI / 180, PASS_D = 1.9, IDEAL_TILT = 9, BARE = new Set(['soy', 'wasabi']), /** 편 손을 얹는 자리와 칼길 사이(cm) — 손바닥 반 폭에 틈을 더한 값이라 생선이 작아도 줄지 않는다 */ HAND_OFF = 6.6;
export { FLAT };
export const FLAT_ORDER = Object.keys(FLAT);

export function createFlatButcher({ THREE, canvas, fish: fishId = FLAT_ORDER[0], plate = fishId === 'gwangeo' ? 'l' : 'm', onState = () => {}, pixelRatio = Math.min(2, window.devicePixelRatio || 1) }) {
  const F = FLAT[fishId], M = F.mirror, R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); if (!R.capabilities.isWebGL2) throw new Error('WebGL2가 없다'); R.setPixelRatio(pixelRatio); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.95; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const st = createStage(THREE, R), { scene } = st, cam = new THREE.PerspectiveCamera(30, 1, 0.5, 300), body = createFlatBody(THREE, F), knife = createKnife(THREE), ghost = createKnife(THREE, { ghost: true }), snd = createCutSound(), rh = createHand(THREE, true), lh = createHand(THREE, false), { A, S, colX, rd, group: fishG } = body, k44 = body.kH;
  scene.add(fishG, knife.group, ghost.group, rh.group, lh.group);
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), m4 = new THREE.Matrix4(), a1 = V3(), a2 = V3(), a3 = V3(), tmp = V3(), tmp2 = V3(), e1 = V3(), e2 = V3(), e3 = V3(), e4 = V3(), qT = new THREE.Quaternion(), pT = V3();
  const X = { i: 0, t: 0, tilt: 0, view: 'work', down: false, pt: null, idle: 0, demo: null, ghostOn: true, kit: true, busy: null, press: 0, passes: 0, cost: [], turning: 0, auto: 0, /** 뼈에 남긴 살(g) */ left: 0, meat: 0 };
  const K = { x: 14, e: 0, u: 0, on: 0, cut: 0, shake: 0, depth: 0, bone: 0, pos: V3(20, 9, 16), quat: new THREE.Quaternion(), far: 9 };
  const stage = () => STAGES[X.i], kin = () => STAGES[X.i].kin;

  // ── 도마 위 자세 ── yaw = 도마에서 돌린 각 · turn 0 = 눈 있는 면이 위 · 1 = 흰 면이 위 · cx = 자리를 잡는 길이 · at = 그 자리가 놓이는 도마 위
  const P = { yaw: 0, turn: 0, cx: 13, x: -2, z: 1, h: 0, lift: 0 }, W = { yaw: 0, turn: 0, cx: 13, x: -2, z: 1 }, qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), AX = V3(1), AY = V3(0, 1, 0), here = { ED: 1, EV: 1, BD: 1, BV: 1 };
  /** 아래로 간 면에 살이 남아 있나 — 없으면 가시 판이 도마에 붙는다 */
  const under = (turn) => (turn < 0.5 ? here.BD + here.BV : here.ED + here.EV) > 0;
  function seat() {
    const c = Math.cos(P.turn * PI), rise = 6.5 * Math.sin(P.turn * PI) + P.lift, hu = [0, 1].map((t) => (under(t) ? (t ? A.W.U : A.W.D) : 0.46 * k44)); P.h = lerp(hu[0], hu[1], P.turn) + rise; body.uSag.value = c * (under(P.turn) ? 1 : 0) * 1; for (const k in here) if (here[k]) body.qSag[k].value = body.uSag.value;
    fishG.quaternion.copy(qy.setFromAxisAngle(AY, P.yaw)).multiply(qx.setFromAxisAngle(AX, P.turn * PI - PI / 2)); fishG.scale.set(1, M, 1); fishG.position.set(P.x, P.h, P.z).sub(tmp.set(P.cx, 0, 0).applyQuaternion(fishG.quaternion)); body.seatHead(); fishG.updateMatrixWorld(true);
  }
  /** 몸 자리 → 세상(처짐 포함) */
  const F2W = (x, y, z, o = V3()) => fishG.localToWorld(o.set(x, y, z - body.sagOf(x, y))), W2F = (v) => fishG.worldToLocal(v);
  /** 지금 위로 온 면 · 사람 쪽 절반(면 s · 몇째 장 n) */
  const nearHalf = (s, n) => (s < 0 ? M : -M) * (n ? -1 : 1), way = () => (stage().n ? -1 : 1), H = () => nearHalf(stage().s, stage().n), QN = () => quarterOf(stage().s, H());
  /** 몸 자리의 두 점을 잇는 줄이 사람에게서 왼쪽으로 18도 비켜 멀어지게 하는 각 — 오른손이 칼을 곧게 당기는 방향이다 */
  const comfy = (a, b, turn = 0) => { const zs = turn ? M : -M, p = [a, b].map(([x, y]) => [x, zs * y]).sort((u, v) => v[1] - u[1]), al = Math.atan2(p[1][0] - p[0][0], p[0][1] - p[1][1]); return al + 18 * PI / 180; };
  const HEAD = F.head, lineOf = (part) => { const [a, b] = part ? [HEAD.corner, HEAD.bot] : [HEAD.top, HEAD.corner], zs = -M; /* 먼 쪽 → 가까운 쪽 */ return zs * a[1] < zs * b[1] ? [a, b] : [b, a]; };
  const poseOf = (g) => { const w = { yaw: -LIE, turn: g.s < 0 ? 1 : 0, cx: 21 * k44, x: 1.2, z: 0.4 };
    if (g.kin === 'head') return { yaw: comfy(...lineOf(g.part)), turn: 0, cx: HEAD.corner[0], x: g.part ? -4 : -3, z: g.part ? 6 : 3 };
    if (g.kin === 'pull') return { ...poseOf(STAGES[1]) }; if (g.kin === 'tail') return { yaw: 18 * PI / 180, turn: w.turn, cx: F.tail, x: 7, z: 0.5 };
    if (g.n) w.yaw = PI - LIE; if (g.kin === 'ask') return poseOf(STAGES[X.i - 1]); if (g.kin === 'clear') return poseOf(STAGES[X.i - 1]); return w; };

  // ── 칼 자세 ──
  const basis = (q, x, y) => { a1.copy(x).normalize(); a2.copy(y).addScaledVector(a1, -y.dot(a1)).normalize(); a3.crossVectors(a1, a2); return q.setFromRotationMatrix(m4.makeBasis(a1, a2, a3)); };
  /** 뼈 위에 눕힌 칼 — tilt = 날이 뼈로 숙은 각 · yaw = 도마에서 칼끝이 돌아간 각 */
  const sidePose = (tip, tilt, q, p, yaw, rise) => { const t = tilt * PI / 180; basis(q, tmp.set(-Math.cos(yaw), -0.015 - rise, -Math.sin(yaw)), e4.set(Math.sin(yaw), -Math.sin(t) * 0.9, -Math.cos(yaw)).multiplyScalar(-1)); return p.copy(tip); };
  /** 도마에 세운 칼 — dir = 칼끝이 가리키는 쪽 · u = 날의 어디가 닿나(0 자루 쪽 ~ 1 끝) · dip = 칼끝을 숙인 몫 */
  const chopPose = (pt, u, q, p, dir, dip = -0.10) => { basis(q, tmp.set(dir.x, dip, dir.z), UP); return p.copy(pt).addScaledVector(a1.set(1, 0, 0).applyQuaternion(q), BLADE * (1 - u)); };
  const relYaw = (x) => { const d = way(), x1 = clamp(x + d * 6, 11 * k44, F.tail - 1), n = Math.max(1, Math.abs(x1 - x)), h = H(); return clamp(Math.atan((body.halfW(x1, h) - body.halfW(x, h)) / n) + 0.24, 0.21, 0.62); };

  // ── 진행 ──
  const NH = 48, deep = [new Float32Array(NH), new Float32Array(NH)], crack = [0, 0], onLine = (part, u) => { const [a, b] = lineOf(part); return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]; }, thickAt = (x, y) => A.surf(x, y, 1) + A.surf(x, y, -1);
  const LEN = [0, 1].map((k) => { const [a, b] = lineOf(k); return Math.hypot(a[0] - b[0], a[1] - b[1]); });
  const cols = (x0, x1) => { const r = []; for (let i = 0; i < NC; i++) if (colX(i) >= x0 && colX(i) <= x1) r.push(i); return r; }, neck = (x) => A.spineY(x), /** 그 절반에서 살이 시작하는 길이 */ openX = (h) => Math.min(A.headX(h > 0 ? HEAD.top[1] : HEAD.bot[1]), HEAD.corner[0]) + 0.4;
  /** 앞선이 닿을 수 있는 가장 안쪽(등뼈에서의 폭) — 머리 칼선 앞은 살이 없다 */
  const limE = (x) => A.at('rs', x) * 0.3, inFlesh = (x, h) => { for (let e = 0; e < 1; e += 0.1) { const y = A.spineY(x) + h * body.halfW(x, h) * e; if (A.headX(y) < x) return e * body.halfW(x, h); } return 99; };
  function progress() {
    const g = stage(), k = g.kin; if (pieces.on()) return pieces.progress();
    if (k === 'head') { let v = 0, n = 0; for (let i = 0; i < NH; i++) { const T = thickAt(...onLine(g.part, i / (NH - 1))); if (T < 0.25) continue; v += clamp(deep[g.part][i] / T); n++; } return v / n; }
    if (k === 'tail') return S.tail[g.s]; if (k === 'mid') { const C = cols(HEAD.corner[0], F.tail); return C.reduce((v, i) => v + S.mid[g.s][i], 0) / C.length; }
    if (k === 'rim') { const C = cols(openX(H()), F.tail); return C.reduce((v, i) => v + S.q[QN()].rim[i], 0) / C.length; }
    if (k === 'open') { const h = H(), q = S.q[QN()]; let v = 0, n = 0; for (const i of cols(openX(h), F.tail)) { const x = colX(i), w = body.halfW(x, h), l = Math.max(limE(x), inFlesh(x, h)); if (l > w - 0.2) continue; v += clamp((w - q.f[i]) / (w - l)); n++; } return v / n; }
    return g.auto ? X.auto : 1;
  }
  const pieces = createFlatPieces(THREE, scene, body, X, K, snd, plate);

  // ── 단계 드나들기 ──
  const headOff = { t: 0, p: V3(), q: new THREE.Quaternion() }, takeS = { p: V3(), q: new THREE.Quaternion() }, HOME = body.group;
  function enter(i, instant) {
    X.i = i; const g = stage(); X.t = 0; X.auto = 0; X.press = 0; X.idle = 0.4; X.down = false; X.held = 0; K.on = K.cut = 0; K.first = true; X.tilt = 0;
    if (g.kin === 'ask' && X.skipAsk) { /* 시범을 이어 돌리는 중 */ }
    pieces.enter(g, instant); if (!pieces.on()) { Object.assign(W, poseOf(g)); if (instant) { Object.assign(P, W); P.lift = 0; seat(); } } fishG.visible = !pieces.on() && g.kin !== 'done'; aim(); emit();
  }
  /** 그 단계를 이미 마친 모습으로(건너뛰기) */
  function fill(g) {
    const { kin: k, s } = g, h = k && s ? nearHalf(s, g.n) : 0, name = h ? quarterOf(s, h) : '';
    if (k === 'head') { deep[g.part].fill(9); crack[g.part] = 1; S.fold = 1; body.putFins(); } if (k === 'pull') { body.head.visible = false; headOff.t = 1; } if (k === 'tail') S.tail[s] = 1; if (k === 'mid') S.mid[s].fill(1);
    if (k === 'rim') S.q[name].rim.fill(1); if (k === 'open') { S.q[name].f.fill(0.05); S.q[name].lift = 1.05; loss(); } if (k === 'take') { here[name] = 0; body.Q[name].visible = false; }
    if (PIECE_STAGES.includes(g)) pieces.fill(g);
  }
  function reset() { body.reset(); deep.forEach((a) => a.fill(0)); crack.fill(0); X.left = X.meat = 0; X.busy = null; headOff.t = 0; if (body.head.parent !== HOME) HOME.add(body.head); body.head.visible = true; body.head.position.set(0, 0, 0); body.head.quaternion.identity(); body.head.scale.set(1, 1, 1); for (const k in here) { here[k] = 1; const q = body.Q[k]; if (q.parent !== HOME) HOME.add(q); q.visible = true; q.position.set(0, 0, 0); q.quaternion.identity(); q.scale.set(1, 1, 1); } body.frame.visible = true; body.frame.position.set(0, 0, 0); pieces.reset(); st.clear(); knife.wet.value = 0; }
  const redraw = () => { body.putFins(); for (const k in here) if (here[k]) body.putQuarter(k); };
  /** 그 단계 첫 모습으로 — again = 몇째 살의 그 단계(껍질부터) */
  function jump(id, again = 0) { X.demo = null; reset(); const n = STAGES.findIndex((g) => g.id === id), p0 = STAGES.indexOf(PIECE_STAGES[0]); for (let i = 0; i < Math.min(n, p0); i++) fill(STAGES[i]); if (n >= p0) pieces.jump(+again || 0, STAGES[n]); redraw(); enter(n, true); settle(); }
  const next = (delay = 0.5, fn) => { if (X.busy) return; X.busy = { t: delay, fn }; X.down = false; snd.slice(0, 0, 0, 0); };
  const settle = () => { X.still = true; for (let i = 0; i < 40; i++) step(0.05, true); X.still = false; };
  /** 다음 단계 번호 — 살을 다루는 막은 장마다 되돌아온다 */
  const after = (i) => { const r = pieces.after(STAGES[i]); if (r) return STAGES.findIndex((g) => g.id === r); return i + 1; };
  /** 고르기 — 나머지를 직접 할지(false) · 넘길지(true) */
  function choose(quick) {
    const g = stage(); if (g.kin !== 'ask') return; if (g.id === 'askE') { if (!quick) return enter(X.i + 1, false); const n = STAGES.findIndex((q) => q.id === 'clear'); for (let i = X.i + 1; i < n; i++) fill(STAGES[i]); snd.lift(); return enter(n, false); }
    const to = pieces.choose(quick); snd.lift(); enter(STAGES.findIndex((q) => q.id === to), false);
  }

  // ── 손가락(마우스)이 가리키는 몸 자리 ──
  const ray = new THREE.Raycaster(), o1 = V3(), d1 = V3();
  function pick(nx, ny) {
    ray.setFromCamera({ x: nx, y: ny }, cam); if (pieces.on()) return pieces.pick(ray.ray.origin, ray.ray.direction); o1.copy(ray.ray.origin); d1.copy(ray.ray.direction).add(ray.ray.origin); W2F(o1); W2F(d1); d1.sub(o1); const s = W.turn > 0.5 ? -1 : 1, flat = kin() === 'open'; let x = 14, y = 0;
    for (let k = 0; k < 4; k++) { const X_ = clamp(x, 0, F.xmax), z = flat ? s * 0.2 - body.sagOf(X_, y) : s * Math.max(0.3, A.surf(X_, y, s)) - body.sagOf(X_, y), t = (z - o1.z) / d1.z; x = o1.x + d1.x * t; y = o1.y + d1.y * t; } return { x, y };
  }
  // 마우스 — 칼은 마우스가 「움직인 만큼」 가되, 창 안쪽(COMFY)에서 언제나 길 끝까지 닿는다(둥근 생선과 같은 셈)
  const PT = { n: null, reach: 33 }, COMFY = [0.7, 0.55], BOOST = 5, SPAN = 0.3, box = { x: [0, 1], y: [0, 1] };
  function aim() { const g = path(0); if (!g) return; X.pt = { x: g.x, y: g.y }; let x0 = g.x, x1 = g.x, y0 = g.y, y1 = g.y; for (let t = 0; t < 14; t += 0.04) { const q = path(t); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } box.x = [x0 - 0.5, x1 + 0.5]; box.y = [y0 - 0.7, y1 + 0.7]; }
  const slide = (nx, ny) => {
    const o = PT.n; PT.n = [nx, ny]; if (!o || !X.pt) return; const e = 0.02, c = pick(0, 0), u = pick(e, 0), v = pick(0, e), k0 = PT.reach / Math.max(1, Math.hypot(u.x - c.x, u.y - c.y) / e), to = {}, m = [nx - o[0], ny - o[1]], far = Math.hypot(...m); if (!far) return;
    const more = Math.max(0, Math.min(...m.map((q, i) => (Math.abs(q) < far * 0.35 ? 99 : (COMFY[i] - o[i] * Math.sign(q)) / Math.abs(q))))), D = { x: (m[0] * (u.x - c.x) + m[1] * (v.x - c.x)) / e, y: (m[0] * (u.y - c.y) + m[1] * (v.y - c.y)) / e }, big = Math.max(Math.abs(D.x), Math.abs(D.y)), went = Math.hypot(m[0] * cam.aspect, m[1]) / 2, span = SPAN * 33 / PT.reach;
    for (const a of ['x', 'y']) { const d = D[a], [lo, hi] = box[a], left = d > 0 ? hi - X.pt[a] : X.pt[a] - lo, full = Math.abs(d) > big * 0.5 ? (hi - lo) * went / (span * Math.abs(d)) : 0; to[a] = clamp(X.pt[a] + d * Math.max(full, clamp(left / Math.max(Math.abs(d) * more, 1e-3), k0, k0 * BOOST)), lo, hi); } X.pt = to;
  };

  // ── 칼질 ──
  const base = new Float32Array(NC);
  const begin = () => { snd.start(); X.idle = 0; const g = stage(); if (X.busy || g.auto || ['ask', 'done'].includes(g.kin)) return; X.down = true; if (X.demo && !X.demo.run) X.demo = null; K.first = true; K.made = 0; K.wait = 1e-3; if (g.kin === 'open') base.set(S.q[QN()].f); if (pieces.on()) pieces.begin(); };
  const end = () => { if (X.down && K.made > 3) X.passes++; X.down = false; K.made = 0; };
  const bleed = (v, r = 1, a = 0.05) => st.blood(v.x + (Math.random() - 0.5) * 1.6, v.z + (Math.random() - 0.5) * 1.6, r * (0.5 + Math.random()), a * (0.5 + Math.random()));
  /** 칼이 살에 닿은 뒤에야 긋기 시작한다 */
  const landed = (dt, near = 0.4) => { if (!K.wait) return true; K.wait += dt; if (K.far > near && K.wait < 0.6) return false; K.wait = 0; snd.poke(); return true; };
  function cutHead(dt, g) {
    const [a, b] = lineOf(g.part), L = LEN[g.part], d = deep[g.part], p = X.pt, u0 = clamp(((p.x - a[0]) * (b[0] - a[0]) + (p.y - a[1]) * (b[1] - a[1])) / (L * L)); if (K.first) { K.u = u0; K.first = false; } if (!landed(dt)) return;
    const j = Math.round(K.u * (NH - 1)), [x, y] = onLine(g.part, K.u), T = thickAt(x, y), bone = Math.abs(y - A.spineY(x)) < 0.8 && d[j] > A.surf(x, y, 1) - A.at('rs', x) && d[j] < A.surf(x, y, 1) + A.at('rs', x), fwd = u0 > K.u, vmax = (fwd ? (bone ? 7 : 16) : 26) / L, mv = clamp(u0 - K.u, -vmax * dt, vmax * dt); K.u += mv; const go = Math.abs(mv) * L, v = go / Math.max(dt, 1e-4); K.made += go;
    if (fwd) for (let i = 0; i < NH; i++) { const q = i / (NH - 1), w = Math.exp(-(((q - K.u) * L / 0.95) ** 2)); if (w < 0.02) continue; const [xi, yi] = onLine(g.part, q); d[i] = Math.min(thickAt(xi, yi) + 0.05, d[i] + w * go * (bone ? 0.75 : 1.15) * (d[i] < 0.12 ? 0.6 : 1)); }
    K.depth = d[j]; K.bone = +bone; K.cut = fwd && v > 0.5 ? 1 : 0; snd.slice(v, fwd && d[j] < 0.3 ? 0.9 : 0.12, fwd ? (d[j] >= T ? 0.2 : 1) : 0.15, bone ? 1 : 0); if (K.cut && bone && Math.random() < 0.3) snd.creak(0.6);
    if (!g.part && !crack[0]) { let c = 9; for (let i = 0; i < NH; i++) { const [xi, yi] = onLine(0, i / (NH - 1)); if (Math.abs(yi - A.spineY(xi)) < 0.5) c = Math.min(c, d[i] - A.surf(xi, yi, 1) - A.at('rs', xi) * 0.6); } if (c > 0) { crack[0] = 1; snd.crack(); K.shake = 0.5; for (let i = 0; i < 5; i++) bleed(F2W(x, y, 0), 1.4, 0.1); } }
    if (K.cut && Math.random() < 0.3) bleed(F2W(x, y, 0)); if (progress() > 0.965) { d.fill(9); snd.slap(); next(0.45); }
  }
  /** 줄 하나를 따라 긋기 — 꼬리 칼집(y로) · 등뼈 · 지느러미 경계(x로). arr = 칸마다 깊이 몫 */
  function cutLine(dt, g) {
    const p = X.pt; if (g.kin === 'tail') { const h = A.at('yT', F.tail), far = nearHalf(g.s, 0) < 0 ? h : A.at('yB', F.tail), near = far === h ? A.at('yB', F.tail) : h, t = clamp((p.y - far) / (near - far)); if (K.first) { K.u = t; K.first = false; } if (!landed(dt)) return; const mv = clamp(t - K.u, -7 * dt, 5 * dt); K.u += mv; S.tail[g.s] = Math.min(1, S.tail[g.s] + Math.max(0, mv) * 0.85); K.made += Math.abs(mv) * 3; K.cut = mv > 0 ? 1 : 0; snd.slice(Math.abs(mv) * 3.6 / dt, 0.7, K.cut, S.tail[g.s] > 0.8 ? 0.8 : 0); body.putQuarter(quarterOf(g.s, 1)); body.putQuarter(quarterOf(g.s, -1)); if (S.tail[g.s] >= 0.97) { S.tail[g.s] = 1; next(0.35); } return; }
    const rim = g.kin === 'rim', h = rim ? H() : 0, x0 = rim ? openX(h) : HEAD.corner[0] - 0.4, x1 = F.tail, dir = way(), arr = rim ? S.q[QN()].rim : S.mid[g.s], tx = clamp(p.x, x0, x1); if (K.first) { K.x = tx; K.first = false; } if (!landed(dt)) return;
    const from = K.x, vmax = (tx - K.x) * dir > 0 ? 25 : 38, mv = clamp(tx - K.x, -vmax * dt, vmax * dt); K.x += mv; const on = mv * dir > 0, v = Math.abs(mv) / Math.max(dt, 1e-4); K.made += Math.abs(mv);
    if (on) for (let i = 0; i < NC; i++) { const x = colX(i); if (x < Math.min(from, K.x) - 0.3 || x > Math.max(from, K.x) + 0.3) continue; const yy = rim ? A.edgeY(x, h) : A.spineY(x), T = Math.max(0.2, A.surf(x, yy, g.s) - A.boneCut(x, yy)); arr[i] = Math.min(1, arr[i] + (0.35 + Math.min(1.5, 0.5 * K.made)) / T * (rim ? 1 : 0.62)); }
    K.depth = rd(arr, K.x); K.cut = on && v > 0.5 ? 1 : 0; const bone = rd(arr, K.x) > 0.95 ? 1 : 0; snd.slice(v, K.made < 6 ? 0.5 : 0.15, on ? 1 : 0.15, on ? bone * 0.6 : 0); if (K.cut && bone && Math.random() < dt * 16) snd.spineTick(0.4); if (rim) body.putQuarter(QN()); else for (const q of [1, -1]) if (here[quarterOf(g.s, q)]) body.putQuarter(quarterOf(g.s, q));
    if (progress() > 0.97) { arr.fill(1); next(0.35); }
  }
  /** 살 뜨기 — 칼끝이 (K.x, 등뼈에서 K.e)에 있고, 앞쪽(자루 쪽) 날은 비스듬히 누워 살 밖으로 빠져 있다 */
  function cutOpen(dt) {
    const p = X.pt, h = H(), q = S.q[QN()], dir = way(), xa = openX(h), xb = F.tail, x0 = dir > 0 ? xa : xb, x1 = dir > 0 ? xb : xa, tx = clamp(p.x, xa - 0.4, xb + 0.1), W_ = (x) => body.halfW(x, h), e0 = (p.y - A.spineY(tx)) * h;
    /** 이미 갈린 앞선 — 바로 앞 2cm에서 가장 얕은 곳 */ const front = (x) => { let f = 0; for (let k = 0; k <= 2.1; k += 0.7) f = Math.max(f, rd(base, clamp(x + dir * k, xa, xb))); return Math.min(f, W_(x)); };
    if (K.first) { K.x = tx; K.e = front(tx) + 0.05; K.first = false; } if (!landed(dt, 0.45)) return; void x0; void x1;
    const f0 = front(K.x), openEnd = Math.abs(K.x - (dir > 0 ? HEAD.corner[0] : xb)) < 1.2 && dir > 0, te = clamp(Math.max(e0, f0 - Math.min(PASS_D, (openEnd ? PASS_D : 0.25) + 0.55 * K.made)), limE(K.x), W_(K.x) + 0.9), dx = tx - K.x, fwd = dx * dir > 0.02, fresh = K.e < rd(q.f, K.x) - 0.02, dig = X.tilt > 17 ? 0.55 : 1, slip = X.tilt < 2 ? 0.7 : 1, v0 = !fwd ? 40 : (fresh ? 20 : 30) * dig * (Math.abs(te - K.e) > 0.35 ? 0.25 : 1), mx = clamp(dx, -v0 * dt, v0 * dt), ox = K.x;
    K.e += clamp(te - K.e, -7 * dt, 7 * dt); K.x += mx; const v = Math.abs(mx) / Math.max(dt, 1e-4); K.made += Math.abs(mx); let cut = 0; const slope = Math.tan(relYaw(K.x));
    if (fwd) for (let c = 0; c < NC; c++) { const x = colX(c), ahead = (x - K.x) * dir, behind = (x - ox) * dir; if (behind < -0.25 || ahead > BLADE || x < xa - 0.6) continue; const e = Math.max(K.e + Math.max(0, ahead) * slope, limE(x)); if (e < q.f[c] - 0.003) { if (e < W_(x)) cut = 1; q.f[c] = e; } }
    K.depth = W_(K.x) - K.e; K.bone = 1; K.cut = cut; const u = Math.floor((K.x - K.e * 0.5) / F.ribGap); if (u !== K.rib) { K.rib = u; if (cut) { snd.spineTick(0.55); K.shake = 0.04; } } snd.slice(v, 0.05, cut ? 0.75 * slip : 0.18, fwd ? 0.45 : 0); if (cut && Math.random() < 0.15) bleed(F2W(K.x, A.edgeY(K.x, h), 0), 0.8, 0.03); knife.wet.value = Math.min(0.22, knife.wet.value + cut * dt * 0.1); X.waste = (X.waste ?? 0) + cut * dt * Math.max(0, 5 - X.tilt);
    if (progress() > 0.955) { q.f.fill(0.05); loss(); next(0.4); }
  }
  /** 이 장의 무게와 뼈에 남긴 살(g) — 칼을 덜 숙일수록 뼈에 두껍게 남는다 */
  function loss() { const g = stage(), s = g.s ?? -1, h = g.n === undefined ? 1 : H(); let v = 0, a = 0; for (let x = openX(h); x < F.tail; x += 0.4) for (let e = 0.2; e < body.halfW(x, h); e += 0.4) { const y = A.spineY(x) + h * e; if (A.headX(y) > x) continue; v += (A.surf(x, y, s) - A.boneCut(x, y)) * 0.16; a += 0.16; } const l = a * clamp(0.03 + (X.waste ?? 0) * 0.012, 0.03, 0.22) * 1.05; X.left += l; X.meat += v * 1.05 - l; X.waste = 0; }

  // ── 시범 — 알맞은 길 ──
  function path(t) {
    const g = stage(), k = g.kin, seg = (n, use) => ({ m: Math.floor(t / n), u: clamp((t % n) / (n * use)), n }); if (pieces.on()) return pieces.path(t);
    if (k === 'head') { const { u, n } = seg(g.part ? 0.95 : 1.35, 0.8), [x, y] = onLine(g.part, smooth(0, 1, u)); return { x, y, down: u < 1, tilt: 0, len: n }; }
    if (k === 'tail') { const { u, n } = seg(1.1, 0.8), T = A.at('yT', F.tail), B_ = A.at('yB', F.tail), farT = nearHalf(g.s, 0) < 0; return { x: F.tail, y: lerp(farT ? T : B_, farT ? B_ : T, u), down: u < 1, tilt: 0, len: n }; }
    if (k === 'mid') { const { u, n } = seg(2.1, 0.82), x = lerp(HEAD.corner[0] - 0.3, F.tail, u); return { x, y: A.spineY(x), down: u < 1, tilt: 0, len: n }; }
    if (k === 'rim') { const h = H(), { u, n } = seg(2.1, 0.82), a = openX(h), x = way() > 0 ? lerp(a, F.tail, u) : lerp(F.tail, a, u); return { x, y: A.edgeY(x, h), down: u < 1, tilt: 0, len: n }; }
    if (k === 'open') { const h = H(), { m, u, n } = seg(2.3, 0.85), a = openX(h), x = way() > 0 ? lerp(a, F.tail, u) : lerp(F.tail, a, u); return { x, y: A.spineY(x) + h * Math.max(-0.4, body.halfW(x, h) * (1 - (m + 1) / 4)), down: u < 1, tilt: IDEAL_TILT, len: n }; }
    return null;
  }
  const demo = (all) => { snd.start(); X.demo = X.demo ? null : { t: 0, all: !!all, run: true, stage: X.i }; X.down = false; emit(); }, turnTilt = (v) => { X.tilt = clamp(v, -4, 26); };
  function runDemo(dt) {
    const d = X.demo, g = stage(); if (!d?.run || X.busy) return; if (d.stage !== X.i) { if (!d.all || g.kin === 'done') { X.demo = null; X.down = false; emit(); return; } d.stage = X.i; d.t = -0.35; d.cut = 0; X.down = false; } if (g.auto) { d.t = -0.35; return; }
    d.t += dt; if (X.turning || !X.down && d.t > 0 && d.t < 0.1 && K.far > 2.5) d.t = -0.01; /* 생선이 다 돌고 칼이 자리에 온 뒤에 누른다 */ if (g.kin === 'ask') { if (d.t > 0.8) choose(g.id === 'askC'); return; } const p = path(Math.max(0, d.t)); if (!p) return; turnTilt(X.tilt + (p.tilt - X.tilt) * Math.min(1, dt * 9)); if (d.t < 0) return; X.pt = p; if (!p.down) { d.cut = 0; if (X.down) end(); } else if (X.down) d.cut = 0.7; else if ((d.cut = (d.cut ?? 0) - dt) <= 0) begin(); /* 한 점을 다 그어 엔진이 칼을 떼면 다음 칼길까지 기다린다 — 바로 다시 대면 틀마다 떼었다 댄다 */
  }

  // ── 두 손 ──
  const lifted = (o) => o.parent === body.Q[X.name] && S.q[X.name].lift > 0.12, solid = createFlatCollider(THREE, scene, body.sagOf, (o) => lifted(o) || pieces.held(o) || (headOff.t > 0 && o.parent === body.head));
  /** 들린 살의 경계 — 얇은 판이 비스듬히 서면 높이 칸으로는 두꺼워 보인다. 길이 1cm마다 판의 가운데 줄과 두께를 적어 두고 그 줄까지의 거리로 잰다 */
  const FN = 14, flap = { on: false, x0: HEAD.bot[0], n: 0, sv: 0, m: new Float32Array(48 * FN * 3) }, pB = [0, 0, 0], inv = new THREE.Matrix4();
  function layFlap() {
    const nm = X.name; flap.on = !!nm && !pieces.on() && body.Q[nm].visible && S.q[nm].lift > 0.12 && !X.carrying; if (!flap.on) return; const [s, h] = QUARTERS[nm], q = S.q[nm]; inv.copy(body.Q[nm].matrixWorld).invert(); flap.n = Math.min(48, Math.ceil(F.tail - flap.x0) + 1); flap.sv = body.qSag[nm].value;
    for (let c = 0; c < flap.n; c++) { const x = Math.min(F.tail, flap.x0 + c), W_ = body.halfW(x, h), f = Math.max(rd(q.fs, x), inFlesh(x, h)); for (let k = 0; k < FN; k++) { const y = A.spineY(x) + h * lerp(Math.min(f, W_), W_, k / (FN - 1)), [, ay, az] = body.bend(nm, x, y, s * A.surf(x, y, s), pB), [, by, bz] = body.bend(nm, x, y, s * A.boneCut(x, y), pB), o = (c * FN + k) * 3; flap.m[o] = (ay + by) / 2; flap.m[o + 1] = (az + bz) / 2; flap.m[o + 2] = f > W_ ? -9 : Math.hypot(ay - by, az - bz) / 2; } }
  }
  function flapDist(p) { if (!flap.on) return 9; const v = tmp2.copy(p).applyMatrix4(inv), c = Math.round(v.x - flap.x0); if (c < 0 || c >= flap.n) return 9; const y = v.y, z = v.z + body.sagOf(v.x, v.y, flap.sv), m = flap.m; let d = 9; for (let k = 0, o = c * FN * 3; k < FN - 1; k++, o += 3) { if (m[o + 2] < -1) return 9; const ey = m[o + 3] - m[o], ez = m[o + 4] - m[o + 1], t = clamp(((y - m[o]) * ey + (z - m[o + 1]) * ez) / Math.max(1e-6, ey * ey + ez * ez)), q = Math.hypot(y - m[o] - ey * t, z - m[o + 1] - ez * t) - lerp(m[o + 2], m[o + 5], t); if (q < d) d = q; } return d; }
  const extra = { dist: (p) => Math.min(solid.dist(p), flapDist(p), pieces.dist(p)), begin: () => { solid.begin(); layFlap(); } }, HD = createFlatHands(THREE, { rh, lh, knife, X, K, solid: extra }), { L, Rr, LAY_P } = HD;
  /** 살 한 장의 한 점(휜 자리) → 세상 */
  const qW = (name, x, y, z, o = V3()) => { const b = body.bend(name, x, y, z, [0, 0, 0]); return body.Q[name].localToWorld(o.set(b[0], b[1], b[2] - body.sagOf(b[0], b[1], body.qSag[name].value))); };
  const edgeOf = { o: V3(), inw: V3(), n: V3(), half: 0.5 };
  /** 뜬 살의 지느러미 쪽 끝을 집는다 — 네 손가락은 껍질 위, 엄지는 살 밑 */
  function pinchEdge(name, x) { const [s, h] = QUARTERS[name], y = A.edgeY(x, h), y1 = y - h * 2.2, zo = s * A.surf(x, y, s), zi = s * A.boneCut(x, y), a = qW(name, x, y, zo, e1), b = qW(name, x, y, zi, e2); edgeOf.o.copy(a).add(b).multiplyScalar(0.5); const c = qW(name, x, y1, s * A.surf(x, y1, s), e1), d = qW(name, x, y1, s * A.boneCut(x, y1), e2); edgeOf.half = c.distanceTo(d) / 2; edgeOf.n.copy(c).sub(d).normalize(); edgeOf.inw.copy(c).add(d).multiplyScalar(0.5).sub(edgeOf.o).normalize(); edgeOf.deep = smooth(0.35, 0.95, S.q[name].lift); return { mode: 'pinch', edge: edgeOf, carry: X.carrying }; }
  const REST = { mode: 'rest', p: V3(-25, 5, 17), y: V3(0.3, -0.12, -0.94), z: UP };
  /** 몸 가운데서 왼손에 가까운 자리를 위에서 덮어 쥔다 — 돌리고 뒤집는 동안 생선이 혼자 움직이지 않는다 */
  function gripBody() { let best = 99, at = 0; for (let x = HEAD.corner[0] + 1; x <= F.tail - 1; x += 0.8) { F2W(x, 0, 0, tmp); const c = Math.abs(tmp.x + 9) + 1.6 * Math.max(0, 1 - tmp.z) /* 먼 쪽을 쥐면 팔이 화면을 가로지른다 */ + (X.turning === 2 && X.gripX != null ? 0.7 * Math.abs(x - X.gripX) : 0) /* 도는 동안은 쥔 자리를 놓지 않는다 */; if (c < best) { best = c; e4.copy(tmp); at = x; } } X.gripX = at; const y = V3(clamp(-e4.x / 14, -0.3, 0.75), -0.4, -0.62).normalize(); return { mode: 'cup', p: V3(e4.x - y.x * 8.2, e4.y + 5.2 + body.halfW(at, 1) * Math.sin(clamp(P.turn, 0, 1) * PI) /* 모로 선 만큼 높다 */, e4.z - y.z * 8.2), y, z: V3(0.1, 1, 0.3) }; }
  /** 위로 온 면의 (x, y)에 손을 납작하게 얹는다 */
  function flatHand(x, y, yv, wall = 0, back = 8.6) { const s = stage().s ?? 1, w = F2W(x, y, s * A.surf(x, y, s)); return { mode: 'hold', p: V3(w.x - yv.x * back, w.y + 1.6, w.z - yv.z * back), y: yv, z: UP, wall }; }
  function leftGoal() {
    const g = stage(), k = g.kin; if (pieces.on()) return pieces.hand(); if (['done', 'ask'].includes(k)) return REST; if (X.turning) return gripBody();
    if (k === 'head' || k === 'pull') { // 머리를 덮어 잡는다 — 떼면 그대로 들고 간다
      const x = 5.2 * k44, y = 0.4 * k44, w = body.head.localToWorld(V3(x, y, A.surf(x, y, 1) - body.sagOf(x, y))), yv = V3(0.1, -0.14, -0.98); if (g.part && !X.busy && M > 0) yv.set(0.5, -0.14, -0.86).normalize(); return { mode: 'cup', p: V3(w.x - yv.x * 7.8 - 1.2 - 5 * (1 - k44), w.y + 1.9, w.z - yv.z * 7.8), y: yv, z: V3(-0.1, 1, 0.1), wall: k === 'head' && Rr.g > 0.9 && !X.busy ? 1 : 0 }; }
    if (k === 'tail') return flatHand(F.tail - 11.8, 0, V3(0.93, -0.06, -0.36).normalize(), 1);
    if (k === 'mid') { const h = -nearHalf(g.s, 0), x = 15 * k44; return flatHand(x, A.spineY(x) + h * HAND_OFF, V3(0.99, -0.05, -0.08).normalize(), -1); }
    if (k === 'rim') { const h = H(), x = 13 * k44; if (way() < 0) return { ...flatHand(F.tail + 1.6, 0, V3(0.93, -0.06, -0.36).normalize(), 0, 17), wall: 0 }; /* 꼬리를 눌러 잡고 그 앞에서부터 그어 나간다 */  return flatHand(x, A.edgeY(x, h) - h * Math.max(HAND_OFF, body.halfW(x, h) + 0.5), V3(0.99, -0.05, -0.08).normalize(), -1); }
    if (k === 'open' || k === 'take') { const q = S.q[QN()], x = (way() > 0 ? 17.5 : 22.5) * k44, d = body.halfW(x, H()) - rd(q.fs, x); if (X.held || d > Math.max(3.8 * k44, 3.2) && (!X.down || (K.x - x) * way() > 4) || k === 'take') { X.held = 1; return pinchEdge(QN(), x); } const y = A.spineY(x) + H() * 0.8 * k44, h = flatHand(x, y, V3(0.98, -0.05, -0.05).normalize(), 0); h.p.z -= 1.5; return h; }
    if (k === 'clear') { const w = F2W(17 * k44, 0, 0, e1), y = V3(0.3, -0.35, -0.85).normalize(); return { mode: 'cup', p: V3(w.x - y.x * 8, w.y + 3.4, w.z - y.z * 8), y, z: UP }; }
    return REST;
  }

  // ── 칼 자리 ──
  const AWAY_P = V3(21, 9, 14), AWAY_D = V3(-0.62, -0.12, -0.78);
  function knifeAt(g, pt, act, q, p, tilt = X.tilt) {
    const k = g.kin; if (pieces.on()) return pieces.knife(pt, act, q, p, tilt);
    if (k === 'head') { const [a, b] = lineOf(g.part), L = LEN[g.part], u = act ? K.u : clamp(((pt.x - a[0]) * (b[0] - a[0]) + (pt.y - a[1]) * (b[1] - a[1])) / (L * L)), [x, y] = onLine(g.part, u), far = F2W(a[0], a[1], 0, e1), near = F2W(b[0], b[1], 0, e2), dir = far.sub(near).setY(0).normalize(), top = F2W(x, y, A.surf(x, y, 1), e3); let sink = -1.6; if (act) { const d = deep[g.part]; let m = 9; for (let i = 0; i < NH; i++) { const [xi, yi] = onLine(g.part, i / (NH - 1)); if (thickAt(xi, yi) > 0.5) m = Math.min(m, d[i]); } sink = Math.min(top.y - 0.03, m + 0.55 * (d[Math.round(u * (NH - 1))] - m)); } top.y -= sink; /* 날은 자른 면의 몸통 쪽에 붙어 선다 */ return chopPose(top, lerp(0.92, 0.42, u), q, p, dir, lerp(-0.17, -0.06, u)); }
    if (k === 'tail') { const T = A.at('yT', F.tail), B_ = A.at('yB', F.tail), farT = nearHalf(g.s, 0) < 0, a = farT ? T : B_, b = farT ? B_ : T, u = act ? K.u : clamp((pt.y - a) / (b - a)), y = lerp(a, b, u) * 0.92, far = F2W(F.tail, a, 0, e1), near = F2W(F.tail, b, 0, e2), s = g.s; far.sub(near).setY(0).normalize(); const th = A.surf(F.tail, 0, s) - A.boneCut(F.tail, 0.6), w = F2W(F.tail, y, s * A.surf(F.tail, 0, s), e3); w.y -= act ? th * S.tail[s] : -1.4; return chopPose(w, lerp(0.86, 0.66, u), q, p, far, -0.04); }
    if (k === 'mid' || k === 'rim') { // 칼끝을 숙여 줄을 따라 당긴다 — 자루가 앞서 간다
      const s = g.s, h = k === 'rim' ? H() : 0, dir = way(), x = act ? K.x : clamp(pt.x, HEAD.bot[0], F.tail), yy = (v) => (h ? A.edgeY(v, h) : A.spineY(v)), arr = h ? S.q[QN()].rim : S.mid[s], y = yy(x) + (h ? h * 0.05 : 0), T = Math.max(0.15, A.surf(x, y, s) - A.boneCut(x, y)), w = F2W(x, y, s * A.surf(x, y, s), e3), xm = clamp(x, HEAD.bot[0] + 2.5, F.tail - 2.5), back = F2W(xm - dir * 2.5, yy(xm - dir * 2.5), 0, e1).sub(F2W(xm + dir * 2.5, yy(xm + dir * 2.5), 0, e2)).setY(0).normalize(); w.y -= act ? T * rd(arr, x) - 0.02 : -1.6; basis(q, back.setY(-0.46), UP); return p.copy(w); }
    if (k === 'open') { const h = H(), s = g.s, dir = way(), x = act ? K.x : clamp(pt.x, openX(h), F.tail), e = act ? K.e : body.halfW(x, h) + 2.6, y = A.spineY(x) + h * e, z = s * (e > body.halfW(x, h) ? 0.05 : A.boneCut(x, y) + 0.05), w = F2W(clamp(x, 0, F.tail), y, z, e3); void dir; if (!act) w.y += 1.5; return sidePose(w, tilt, q, p, LIE + relYaw(x), (under(P.turn) ? 0.05 : 0.1) + 0.14 * (1 - k44) + (g.n ? 0.03 : 0)); }
    return null;
  }
  function moveKnife(dt, hard) {
    const g = stage(), k = g.kin, act = X.down && !X.busy; K.on += ((act ? 1 : 0) - K.on) * (hard ? 1 : 1 - Math.exp(-dt * (act ? 22 : 7))); K.shake *= Math.exp(-dt * 16); const wob = (Math.random() - 0.5) * K.shake * 0.5, q = qT.clone(), p = pT; let on = null; const bare = BARE.has(k);
    if (!bare && !g.auto && !X.turning && !['ask', 'done'].includes(k)) on = knifeAt(g, X.pt ?? path(0), act || (X.busy && X.keep), q, p); if (bare || Rr.g < 0.9 && !hard && !on) { basis(q, tmp.set(-0.35, 0, -0.94), e4.set(-0.94, 0.04, 0.35)); p.copy(LAY_P); on = 1; } if (!on || X.busy && !pieces.on()) { basis(q, tmp.copy(AWAY_D), e4.set(-0.2, 1, 0.1)); p.copy(AWAY_P); if ((X.busy || g.auto || X.turning) && K.pos.y < 8.5 && K.pos.distanceTo(AWAY_P) > 9) { p.set(K.pos.x + 2.4, K.pos.y + 5, K.pos.z + 3); q.copy(K.quat); } }
    K.far = K.pos.distanceTo(p); if (!act && !hard) p.y += clamp(Math.hypot(K.pos.x - p.x, K.pos.z - p.z) - 0.8, 0, 9) * 0.85; /* 멀리 옮길 때는 살 위로 들어 지난다 */ const kk = hard ? 1 : 1 - Math.exp(-dt * (act ? (K.wait ? 16 : 46) : 8)); K.v ??= V3(); if (hard || act) { K.v.set(0, 0, 0); K.pos.lerp(p, kk); } else { /* 옮길 때는 서서히 빨라지고 서서히 돌아선다 — 멈춘 칼이 한 틀에 5cm를 가거나 제자리에서 튕기지 않게 */ K.v.add(tmp.copy(p).sub(K.pos).multiplyScalar(8).clampLength(0, 170).sub(K.v).clampLength(0, (pieces.on() ? 9000 : 1800) * dt)); K.pos.addScaledVector(K.v, dt); } K.quat.slerp(q, kk); knife.group.position.copy(K.pos); knife.group.position.y += wob; knife.group.quaternion.copy(K.quat); knife.blade.material.envMapIntensity = 1.25 - 0.95 * smooth(0.5, 0.95, Math.abs(e4.set(0, 0, 1).applyQuaternion(K.quat).y));
    const show = X.ghostOn && !X.turning && !X.down && !X.demo && !X.busy && X.idle > 0.9 && !bare && !g.auto && !['ask', 'done'].includes(k) && !pieces.moving(); ghost.group.visible = show; if (show) { const t = X.idle - 0.9, n = path(0).len, m = k === 'open' ? Math.min(2, Math.floor(progress() * 3.4)) : 0, a = path(m * n + (t % n)), f = smooth(0, 0.12, (t % n) / n) * smooth(1, 0.82, (t % n) / n) * (a.down ? 1 : 0), keep = { x: K.x, u: K.u, e: K.e }; Object.assign(K, ghostAt(g, a)); knifeAt(g, a, true, ghost.group.quaternion, ghost.group.position, a.tilt); Object.assign(K, keep); ghost.mats[0].opacity = 0.34 * f; ghost.mats[1].opacity = 0.95 * f; }
  }
  /** 유령 칼이 보일 자리 — 길 위의 한 점을 칼 상태로 바꾼다 */
  function ghostAt(g, a) { if (g.kin === 'head') { const [p, q] = lineOf(g.part); return { u: clamp(((a.x - p[0]) * (q[0] - p[0]) + (a.y - p[1]) * (q[1] - p[1])) / LEN[g.part] ** 2) }; } if (g.kin === 'tail') { const T = A.at('yT', F.tail), B_ = A.at('yB', F.tail), f = nearHalf(g.s, 0) < 0; return { u: clamp((a.y - (f ? T : B_)) / (f ? B_ - T : T - B_)) }; } return { x: a.x, e: g.kin === 'open' ? (a.y - A.spineY(a.x)) * H() : K.e }; }

  // ── 카메라 ──
  const C = { pos: V3(0, 46, 24), look: V3(0, 1, 0), fov: 32, yaw: 0, pit: 0, dist: 1, fpos: V3(0, 20, 30), flook: V3(0, 2, 0) }, cT = V3(), lT = V3();
  function camera(dt, hard) {
    const g = stage(), k = g.kin; let fov = 33; if (X.view === 'free') { cT.copy(C.fpos); lT.copy(C.flook); } else {
      const tip = X.view === 'tip', f = K.pos, fx = clamp(f.x, -10, 12); if (pieces.on() && X.view !== 'top') fov = pieces.view(cT, lT, tip); else if (X.view === 'top') { cT.set(1.5, 54, 3); lT.set(1.5, 0, 1.4); } else if (tip) { cT.set(fx + 1.5, 14, clamp(f.z, -8, 10) + 15); lT.set(fx + 0.4, 1.2, clamp(f.z, -8, 10)); }
      else if (X.turning) { cT.set(0, 42, 32); lT.set(-0.5, 1, 0.8); fov = 35; } else if (k === 'head' || k === 'pull') { cT.set(4, 38, 27); lT.set(0.6, 1, 1.8); } else if (k === 'tail') { cT.set(8, 32, 27); lT.set(4.6, 1, 0.6); } else if (['take', 'ask', 'clear'].includes(k)) { cT.set(-1, 46, 29); lT.set(-2, 0.6, 0); fov = 36; } else { cT.set(1.5, 33, 32); lT.set(2, 0.8, 1.6); fov = 35; }
      const o = cT.clone().sub(lT), r = o.length() * C.dist, yaw = Math.atan2(o.x, o.z) + C.yaw, pit = clamp(Math.asin(o.y / o.length()) + C.pit, 0.05, 1.5); cT.set(lT.x + Math.sin(yaw) * Math.cos(pit) * r, lT.y + Math.sin(pit) * r, lT.z + Math.cos(yaw) * Math.cos(pit) * r); if (X.turning) fov += 6; }
    const e = hard ? 1 : 1 - Math.exp(-dt * (X.view === 'free' ? 14 : X.view === 'tip' ? 5 : 3.2)); C.pos.lerp(cT, e); C.look.lerp(lT, e); C.fov += (fov - C.fov) * e; const narrow = cam.aspect < 1.3 ? 1.3 / cam.aspect : 1; cam.fov = 2 * Math.atan(Math.tan(C.fov * PI / 360) * narrow) * 180 / PI; cam.position.copy(C.pos); if (K.shake > 0.002 && X.shakeOn !== false) cam.position.y += (Math.random() - 0.5) * K.shake * 0.25; cam.lookAt(C.look); cam.updateProjectionMatrix(); if (X.view !== 'free') { C.fpos.copy(C.pos); C.flook.copy(C.look); }
  }
  const orbit = (dx, dy, pan) => { if (X.view !== 'free') { C.yaw = clamp(C.yaw - dx * 0.006, -1.5, 1.5); C.pit = clamp(C.pit + dy * 0.005, -1.1, 1.1); return; } const o = C.fpos.clone().sub(C.flook), r = o.length(); if (pan) { const m = V3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(-dx * r * 0.0013).addScaledVector(V3().setFromMatrixColumn(cam.matrixWorld, 1), dy * r * 0.0013); C.fpos.add(m); C.flook.add(m); return; } const yaw = Math.atan2(o.x, o.z) - dx * 0.006, pit = clamp(Math.asin(o.y / r) + dy * 0.006, -0.05, 1.52); C.fpos.set(C.flook.x + Math.sin(yaw) * Math.cos(pit) * r, Math.max(0.6, C.flook.y + Math.sin(pit) * r), C.flook.z + Math.cos(yaw) * Math.cos(pit) * r); };
  const zoom = (k) => { if (X.view !== 'free') { C.dist = clamp(C.dist * k, 0.35, 1.7); return; } C.fpos.sub(C.flook).multiplyScalar(clamp(k, 0.5, 2)).clampLength(3, 90).add(C.flook); };
  const emit = () => { const g = stage(); onState({ flat: true, stage: g, index: X.i, /** 몇째 살을 다루나(0 ~ 3) */ fillet: pieces.at(), tilt: X.tilt, thick: pieces.A.thick, ideal: IDEAL[g.kin] ?? IDEAL_TILT, needTilt: ['open', 'skin', 'slice'].includes(g.kin), progress: progress(), press: X.press, bone: K.bone, depth: K.depth, cutting: K.cut, nick: 0, view: X.view, demo: !!X.demo, result: g.kin === 'done' ? { left: X.left, meat: X.meat, ...pieces.result() } : null }); };

  // ── 한 틀 ──
  function autoStage(dt, g) { // 저절로 도는 장면 — 손이 가서 잡은 뒤에 움직인다
    if (X.auto === 0 && dt < 1 && (L.far > 2 || X.turning)) { if ((X.waitAuto = (X.waitAuto ?? 0) + dt) < 1.6) return; } X.waitAuto = 0; const was = X.auto, dur = { pull: 1.5, take: 1.9, clear: 1.3 }[g.kin]; X.auto = Math.min(1, X.auto + dt / dur); const t = X.auto;
    if (g.kin === 'pull') { if (was === 0) { snd.lift(); scene.attach(body.head); headOff.p.copy(body.head.position); headOff.q.copy(body.head.quaternion); for (let i = 0; i < 7; i++) bleed(F2W(HEAD.corner[0], (Math.random() - 0.7) * 8 * k44, 0), 1.5, 0.12); } headOff.t = t; const m = smooth(0, 1, t); body.head.position.copy(headOff.p).add(tmp.set(-46 * m * m - 2 * smooth(0, 0.3, t), 2.6 * Math.sin(Math.min(1, m * 1.4) * PI * 0.6), 7 * smooth(0, 0.5, t))); if (t >= 1) body.head.visible = false; }
    if (g.kin === 'take') { const n = QN(), G = body.Q[n], q = S.q[n]; if (was === 0) { snd.lift(); here[n] = 0; scene.attach(G); takeS.p.copy(G.position); takeS.q.copy(G.quaternion); takeS.s = body.qSag[n].value; X.carrying = true; } const m = smooth(0.22, 1, t); q.lift = lerp(1.05, 0.5, smooth(0.1, 0.6, t)); q.flat = 0.85 * smooth(0.12, 0.75, t); body.qSag[n].value = takeS.s * (1 - smooth(0, 0.4, t)); body.putQuarter(n);
      G.position.copy(takeS.p).add(tmp.set(-50 * m * m, 7.5 * smooth(0, 0.4, t), 3 * m)); if (t >= 1) { G.visible = false; X.carrying = false; } }
    if (g.kin === 'clear') { const m = smooth(0, 1, t); if (was === 0) { snd.lift(); X.fx = P.x; } P.x = X.fx - 58 * m * m; P.lift = 2.5 * Math.sin(m * PI); seat(); if (t >= 1) { fishG.visible = false; P.lift = 0; } }
    if (t >= 1) { snd.done(); enter(after(X.i), false); }
  }
  /** 도마 위 자세가 바라는 자세에서 떨어진 몫 */ const toTurn = () => Math.abs(W.yaw - P.yaw) + Math.abs(W.turn - P.turn) * PI + Math.hypot(W.x - P.x, W.z - P.z) * 0.02;
  function step(dt, hard = false) {
    X.t += dt; X.idle += dt; runDemo(dt); const g = stage(), k = g.kin, e = hard ? 1 : 1 - Math.exp(-dt * 5);
    if (!pieces.on() && k !== 'clear') { // 도마 위 자세 — 칼이 비키고 손이 잡은 뒤에 돌린다
      const left = toTurn(); if (hard) X.turning = 0; else if (left > 0.35 && !X.busy && !X.turning) X.turning = 1; const wait = X.turning === 1 && (L.far > 2.5 || K.pos.distanceTo(AWAY_P) > 7) && (X.hold = (X.hold ?? 0) + dt) < 1.4; if (X.turning && !wait) { X.turning = 2; X.hold = 0; } if (!wait) { /* 한 틀에 남은 각의 몫(e)만큼만 — 다가갈수록 느려져 지나치지 않는다 */ const to = (k, max) => { const d = (W[k] - P[k]) * e; P[k] += hard ? d : clamp(d, -max * dt, max * dt); }; to('yaw', 3.4); to('turn', 1.15); for (const q of ['cx', 'x', 'z']) P[q] += (W[q] - P[q]) * e; } if (left < 0.1 && X.turning) { X.turning = 0; snd.slap(); K.shake = 0.1; } seat(); }
    // 머리 — 벨수록 벌어진다. 첫 칼은 꺾이는 점을 축으로 젖혀지고, 둘째 칼까지 들어가면 통째로 벌어진다
    if (headOff.t === 0) { const pr = [0, 1].map((i) => (k === 'head' && g.part === i ? smooth(0.02, 0.6, progress()) : deep[i][10] > 5 ? 1 : 0)), a = (0.022 * pr[0] - 0.006 * pr[1]) * 1, c = HEAD.corner; body.head.rotation.z = -a; body.head.position.set(c[0] - c[0] * Math.cos(a) - c[1] * Math.sin(a) - 0.16 * pr[1], c[1] + c[0] * Math.sin(a) - c[1] * Math.cos(a), 0); const f = k === 'head' ? 1 : S.fold; if (Math.abs(f - S.fold) > 0.002) { S.fold += (f - S.fold) * e; body.putFins(); } }
    if (X.busy) { X.busy.t -= dt; X.busy.fn?.(dt); if (X.busy.t <= 0) { X.busy = null; enter(after(X.i), false); /* 돌릴 일이 있으면 이 틀부터 — 한 틀 늦으면 칼이 다음 자리로 갔다가 되돌아온다 */ if (!pieces.on() && stage().kin !== 'clear' && toTurn() > 0.35) X.turning = 1; } }
    else if (g.auto) { if (!X.still) autoStage(dt, g); }
    else if (!X.turning || hard) { if (X.down) { if (pieces.on()) { const r = pieces.cut(dt); if (r) { X.busy = r; X.down = false; snd.slice(0, 0, 0, 0); } } else if (k === 'head') cutHead(dt, g); else if (k === 'open') cutOpen(dt); else cutLine(dt, g); } else { if (pieces.on()) { const r = pieces.rest(); if (r) X.busy = r; } snd.slice(0, 0, 0, 0); K.cut = 0; } }
    if (k === 'open') { const q = S.q[QN()], x = (way() > 0 ? 17.5 : 22.5) * k44, d = body.halfW(x, H()) - rd(q.f, x), want = X.busy ? 1.05 : clamp(lerp(X.down ? 0.24 : 0.1, 1.08, smooth(1.2 * k44, 5 * k44, d)) * (X.held && L.far < 3 || hard ? 1 : 0.6), X.down ? 0.24 : 0, 1.1); q.lift += (want - q.lift) * (hard ? 1 : Math.min(1, dt * 4)); X.name = QN(); body.putQuarter(QN()); } else if (k === 'take') X.name = QN();
    const gd = { head: g.part ? 2 : 1, tail: 3, mid: 4, rim: H() > 0 ? 5 : 6 }[k], G_ = body.U.uGuide.value; G_.set(gd ?? 0, gd && !X.busy && !X.turning ? 1 - smooth(0, 0.12, progress()) : 0, X.t * 0.8, W.turn > 0.5 ? -1 : 1);
    pieces.tick(dt, hard); scene.updateMatrixWorld(true); moveKnife(dt, hard); HD.begin(); HD.right(dt, hard, BARE.has(k), pieces.G?.right?.() ?? null, k === 'skin'); { const g_ = leftGoal(); g_.near = pieces.on(); /* 껍질 · 회는 칼과 손이 늘 가까이 있어 칼을 계속 비킨다 */ g_.side = X.busy || X.turning ? 0 : g_.wall ?? 0; if (X.busy || !pieces.on() && (!X.down || K.wait)) g_.wall = 0; /* 날의 면은 긋는 동안만 벽이다 — 칼이 돌아오는 길에서는 실제 날만 비킨다 */ HD.left(dt, hard, g_); } camera(dt, hard && X.view !== 'free');
  }

  // ── 돌리기 ──
  let raf = 0, last = 0, alive = true, eT = 0; const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; }, render = () => R.render(scene, cam);
  function loop(t) { if (!alive) return; raf = requestAnimationFrame(loop); const ms = t - last; last = t; if (ms > 0 && ms < 1000) { X.cost.push(ms); if (X.cost.length > 120) X.cost.shift(); } const c0 = performance.now(); step(Math.min(0.05, Math.max(0.001, ms / 1000))); X.cpu = lerp(X.cpu ?? 3, performance.now() - c0, 0.05); render(); eT += ms; if (eT > 60) { eT = 0; emit(); } }
  const ro = new ResizeObserver(size); ro.observe(canvas); size(); reset(); enter(0, true); settle();
  return {
    start: () => { last = performance.now(); raf = requestAnimationFrame(loop); }, stop: () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); R.dispose(); R.forceContextLoss(); },
    down(nx, ny, abs) { if (X.demo) { X.demo = null; end(); } if (abs) { PT.n = [nx, ny]; X.pt = pick(nx, ny); } else slide(nx, ny); begin(); }, move(nx, ny) { if (X.demo) PT.n = [nx, ny]; else slide(nx, ny); X.idle = Math.min(X.idle, 0.9 + (X.idle > 0.9 ? X.idle - 0.9 : 0)); }, up: end, reach: (v) => { PT.reach = v; }, leave: () => { PT.n = null; },
    tilt: (d) => { turnTilt(X.tilt + d); X.idle = 0; emit(); }, setTilt: (v) => { turnTilt(v); emit(); }, thick: (v) => { pieces.A.thick = clamp(v, 0.15, 0.8); X.idle = 0; emit(); }, view: (v) => { X.view = v; C.yaw = C.pit = 0; C.dist = 1; emit(); }, orbit, zoom, demo, jump, choose, reset: () => jump('headA'), ghost: (v) => { X.ghostOn = v; }, kit: (v) => { X.kit = v; }, mute: snd.mute, shake: (v) => { X.shakeOn = v; },
    ratio: (r) => { R.setPixelRatio(r); size(); }, meter: () => { const s = [...X.cost].sort((a, b) => a - b); return { ms: s[s.length >> 1] ?? 0, p95: s[Math.floor(s.length * 0.95)] ?? 0, gpu: null, cpu: X.cpu ?? 0, w: canvas.width, h: canvas.height, tri: R.info.render.triangles }; },
    fish: fishId, dev: { STAGES, enter, X, K, S, P, W, body, step, render, stage, progress, settle, begin, end, path, cam, C, scene, lh, rh, knife, solid: extra, L, Rr, HD, THREE, fill, pieces, F2W, setTarget: (p) => { X.pt = p; } },
  };
}
