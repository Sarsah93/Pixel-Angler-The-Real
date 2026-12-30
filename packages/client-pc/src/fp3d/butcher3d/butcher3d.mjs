/**
 * @file butcher3d.mjs
 * @description 415 손질 3D 엔진 — 생선 한 마리를(fishSpec의 생선 표에서 고른다) 머리 따기 · 배 가르기 · 한 면 뜨기까지. 그 뒤(필렛 · 껍질 · 회)는 filletAct가 맡는다. 화면 글 · 단추는 밖(onState)이 그린다.
 *
 * 칼 자세는 삼장뜨기 그대로다 — 오른손등이 위, 칼끝은 왼쪽 안으로 비스듬히, 왼쪽 → 오른쪽으로 당겨 긋는다.
 *   생선도 비스듬히 놓아 날이 거의 몸 길이대로 눕는다 — 긴 날 전체로 긋는다(실제 손질 영상을 보고 맞춤).
 *   배쪽 먼저 = 머리 뗀 자리의 뱃살 끝에서 꼬리로 · 등쪽 = 돌려 놓고 꼬리에서 머리로 · 살 떼기 = 꼬리부터 들어 올리며 등마루와 갈빗대 뿌리를 끊는다.
 * 손 · 칼이 짚는 몸 자리는 기준 생선(감성돔)의 cm로 적고 RX · RY로 옮긴다 — 길거나 머리가 큰 생선에서도 같은 부위에 앉는다.
 * 자리: 몸(fish) 자리 = fishAnatomy · 세상 = 도마 위 cm(x 오른쪽 · y 위 · z 손질하는 사람 쪽).
 */
import { FISH, REF, FISH_ORDER } from './fishSpec.mjs';
import { X_TAIL, X_VENT, XMAX, RIB_GAP, F, KW, KD, RX, RY, useFish, fishKey, surfZ, boneZ, cavZ, cavTop, yTop, yBot, spineY, spineR, jointDist, at, clamp, lerp, smooth } from './fishAnatomy.mjs';
import { createFishBody, HEAD_LINE, headPlane, layZ } from './fishBody.mjs';
import { createKnife, BLADE, spineAt, edgeAt } from './knifeModel.mjs';
import { createHand, POSE, GRIP, PINCH, SCALE } from './handRig.mjs';
import { createFishCollider, createHandSolver, knifeDist, bladeDist, handleDist } from './handSolve.mjs';
import { createStage } from './scene.mjs';
import { createOrgans } from './organs.mjs';
import { createCutSound } from './cutSound.mjs';
import { CX, CY } from './fleshPiece.mjs';
import { GARNISH_STAGES } from './garnishAct.mjs';
import { createFilletAct, FILLET_STAGES, IDEAL } from './filletAct.mjs';

export const STAGES = [
  { id: 'head1', ch: 0, name: '머리 앞면', cue: '아가미 뒤로 당겨 긋기' }, { id: 'head2', ch: 0, name: '머리 뒷면', cue: '뒷면도 똑같이' }, { id: 'spine', ch: 0, name: '등뼈 끊기', cue: '꾹 누르기', hold: 1 },
  { id: 'belly', ch: 1, name: '배 가르기', cue: '얕게, 항문까지' }, { id: 'gut', ch: 1, name: '내장 꺼내기', cue: '안쪽에서 앞으로 살살' }, { id: 'rinse', ch: 1, name: '핏줄 씻기', cue: '등뼈 밑을 문지르기' },
  { id: 'side', ch: 2, name: '배쪽 뜨기', cue: '뱃살 끝에서 꼬리까지, 뼈를 타고' }, { id: 'back', ch: 2, name: '등쪽 뜨기', cue: '지느러미 위로, 등뼈까지' }, { id: 'free', ch: 2, name: '들어 떼기', cue: '꼬리부터 들고 머리 쪽으로' }, { id: 'lift', ch: 2, name: '당겨 떼기', cue: '' },
  /* 둘째 면 — 등쪽부터. kin = 같은 일을 하는 첫 면의 단계 */ { id: 'backB', kin: 'back', half: 1, ch: 3, name: '뒷면 등쪽', cue: '뒤집어서, 이번에는 등쪽부터' }, { id: 'sideB', kin: 'side', half: 1, ch: 3, name: '뒷면 배쪽', cue: '꼬리에서 뱃살 끝까지, 뼈를 타고' }, { id: 'freeB', kin: 'free', half: 1, ch: 3, name: '들어 떼기', cue: '꼬리부터 들고 머리 쪽으로' }, { id: 'liftB', kin: 'lift', half: 1, ch: 3, name: '당겨 떼기', cue: '' }, ...FILLET_STAGES, /* 접시를 다 채운 뒤 — 종지 · 회간장 · 와사비가 모두 있을 때만 */ ...GARNISH_STAGES, { id: 'done', ch: 11, name: '다 떴다', cue: '' }];
/** 오른손이 칼을 놓는 단계 */
const BARE = new Set(['gut', 'rinse', 'lift', 'done', 'soy', 'wasabi']);
const PASS_D = 1.35, /** 들린 살이 접히는 금의 방향 */ FOLD = 55 * Math.PI / 180, FOLD_A = 1.75, YAW = 36 * Math.PI / 180, /** 살을 뜰 때 생선을 도마에 비스듬히 놓는 각 — 날과 몸 길이의 사이가 12도로 좁아진다 */ LIE = 24 * Math.PI / 180, IDEAL_TILT = 9;
export { FISH, FISH_ORDER }; export { PLATE_SIZES, plateFor } from './filletAct.mjs';

export function createButcher3d({ THREE, canvas, /** 생선 표의 이름 */ fish: fishId = REF, /** 접시 크기(s · m · l) */ plate = 'm', onState = () => {}, pixelRatio = Math.min(2, window.devicePixelRatio || 1) }) {
  useFish(fishId); const H0 = FISH[REF].rest, HK = F.rest ? 1 : KW, HR = F.rest ?? H0, /** 도마 위에 누운 높이 — 몸 두께를 따른다 */ REST_H = HR.h * HK;
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); if (!R.capabilities.isWebGL2) throw new Error('WebGL2가 없다'); R.setPixelRatio(pixelRatio); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.95; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const st = createStage(THREE, R), { scene } = st, cam = new THREE.PerspectiveCamera(30, 1, 0.5, 300), body = createFishBody(THREE), knife = createKnife(THREE), ghost = createKnife(THREE, { ghost: true }), organs = createOrgans(THREE), snd = createCutSound();
  const rh = createHand(THREE, true), lh = createHand(THREE, false), turn = new THREE.Group(), pivot = new THREE.Group();
  turn.add(pivot); pivot.add(body.group); body.group.add(organs.group); scene.add(turn, knife.group, ghost.group, rh.group, lh.group);
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), S = body.S, Q0 = new THREE.Quaternion().setFromAxisAngle(V3(1), -Math.PI / 2);
  const QL = new THREE.Quaternion().setFromAxisAngle(V3(0, 1), -LIE), TURN = { base: Q0.clone(), flip: new THREE.Quaternion().setFromAxisAngle(V3(1), Math.PI).multiply(Q0), fil: QL.clone().multiply(Q0), back: new THREE.Quaternion().setFromAxisAngle(V3(0, 1), Math.PI - LIE).multiply(Q0),
    /** 배가 보이게 기울여 든 자세 — 가를 때 조금, 속을 볼 때 더 */ tip: new THREE.Quaternion().setFromAxisAngle(V3(1), -0.32).multiply(Q0), open: new THREE.Quaternion().setFromAxisAngle(V3(1), -0.72).multiply(Q0) }, TURN_H = { tip: HR.tip * HK, open: HR.open * HK, filB: 0.56, backB: 0.56 }, TURN_LAY = { flip: -1, filB: 0, backB: 0 };
  /* 둘째 면 — 뒤집어 놓은 자세(머리 왼쪽 · 오른쪽). 떠낸 쪽은 뼈만 남아 도마에 납작하게 눕는다 */ TURN.filB = QL.clone().multiply(TURN.flip); TURN.backB = new THREE.Quaternion().setFromAxisAngle(V3(0, 1), Math.PI - LIE).multiply(TURN.flip);
  /* 뒤집으면 머리 칼선이 왼쪽으로 눕는다 — 그대로 그으면 오른팔이 왼팔을 넘어간다. 생선을 돌려 칼선이 몸 앞으로 오게 놓는다 */ TURN.flip.premultiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 1), 0.62));

  // ── 물줄기 · 물방울 ──
  const jetT = { value: 0 }, jet = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1, 20, 24, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: jetT },
    vertexShader: 'varying vec2 u; varying float f; uniform float t; void main(){ u = uv; vec3 p = position; float w = 1. + .16 * sin(uv.y * 26. + t * 40.) * (1. - uv.y); p.xz *= w; vec3 n = normalize(normalMatrix * normal); vec4 e = modelViewMatrix * vec4(p, 1.); f = abs(dot(n, normalize(-e.xyz))); gl_Position = projectionMatrix * e; }',
    fragmentShader: 'varying vec2 u; varying float f; uniform float t; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), g = fract(p); g = g * g * (3. - 2. * g); return mix(mix(h(i), h(i + vec2(1, 0)), g.x), mix(h(i + vec2(0, 1)), h(i + 1.), g.x), g.y); } void main(){ float s = n(vec2(u.x * 14., u.y * 5. + t * 9.)) * .6 + n(vec2(u.x * 30., u.y * 9. + t * 14.)) * .4; float rim = 1. - f; vec3 c = mix(vec3(.55, .68, .74), vec3(1.), smoothstep(.45, .75, s) * .8 + rim * .4); gl_FragColor = vec4(c, clamp(.16 + rim * .5 + smoothstep(.55, .8, s) * .5, 0., .9)); }' })); jet.visible = false; scene.add(jet);
  const DN = 90, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshPhysicalMaterial({ color: 0xdff0f5, roughness: 0.03, transparent: true, opacity: 0.6, clearcoat: 1 }), DN), dp = Array.from({ length: DN }, () => ({ p: V3(0, -50), v: V3(), t: 0 })); drops.frustumCulled = false; scene.add(drops); let dn = 0; const mtx = new THREE.Matrix4();
  const splash = (p, n, s = 9) => { for (let i = 0; i < n; i++) { const d = dp[dn++ % DN]; d.p.copy(p); d.v.set((Math.random() - 0.5) * s, Math.random() * s * 0.8 + 2, (Math.random() - 0.5) * s); d.t = 0.5; } };

  // ── 상태 ──
  const X = { i: 0, t: 0, tilt: 0, view: 'work', down: false, pt: null, idle: 0, demo: null, ghostOn: true, /** 가방에 종지 · 회간장 · 와사비가 모두 있나 */ kit: true, passes: 0, nick: 0, press: 0, busy: null, started: performance.now(), lastV: 0, cost: [] };
  const K = { x: RX(12), y: 0, z: 0, vx: 0, on: 0, depth: 0, bone: 0, cut: 0, shake: 0, pos: V3(20, 9, 16), quat: new THREE.Quaternion(), draw: 0 };
  const L = { mode: 'rest', x: RX(14), pos: V3(-14, 6, 14), quat: new THREE.Quaternion(), k: 9 }, Rr = { g: 0, pos: V3(24, 5, 20), quat: new THREE.Quaternion() };
  X.hand = L; const HEAD_Q = new THREE.Quaternion().setFromAxisAngle(V3(0, 1), -0.5).multiply(TURN.flip), /** 떼어 낸 머리를 치우는 곳 — 화면 밖. 도마에 남기면 왼팔과 겹친다 */ HEAD_P = V3(-54, 5, -13), GUTS_P = V3(46, 13, 30), headGo = { slit: 0, off: 0, /** 머리가 등뼈를 축으로 젖혀진 각(− 앞면 쪽 · + 뒷면 쪽) */ open: 0, p: V3(), q: new THREE.Quaternion() }, guts = { pull: V3(), att: new Array(12).fill(1), ly: null, rub: 0, out: 0, /** 손가락이 내장 뒤로 내려가 건 몫 · 걸고 당긴 길이 · 꺼내기 시작한 자리 */ hook: 0, drag: 0, from: V3(), tip: V3() }, lift = { t: 0 }, /** 들어 떼기 — x = 등마루를 끊어 온 자리(꼬리 → 머리) · a = 접힌 각 */ fr = { x: X_TAIL + 0.6, a: 0 }, base = new Float32Array(body.NX), spineTicks = { u: 0 };
  let /** 둘째 면을 뜨는 중이면 1 */ half = 0; const stage = () => STAGES[X.i], kin = (s = STAGES[X.i]) => s.kin ?? s.id, /** 긋는 쪽(+1 = 머리에서 꼬리로). 둘째 면은 머리와 꼬리가 바뀌어 놓인다 */ way = (D) => (D ? -1 : 1) * (half ? -1 : 1), from = (D) => (way(D) > 0 ? (D ? RX(9.3) : X_BELLY) : X_TAIL), F2W = (x, y, z, o = V3()) => body.group.localToWorld(o.set(x, y, z)), W2F = (v) => body.group.worldToLocal(v);
  const emit = () => onState({ second: act2.mirrored(), stage: stage(), index: X.i, tilt: X.tilt, thick: act2.A.thick, ideal: IDEAL[kin()] ?? IDEAL_TILT, needTilt: ['back', 'side', 'free', 'head1', 'head2', 'rib', 'film', 'skin', 'slice'].includes(kin()), progress: progress(), press: X.press, bone: K.bone, depth: K.depth, cutting: K.cut, nick: X.nick, view: X.view, demo: !!X.demo, result: stage().id === 'done' ? result() : null });

  const act2 = createFilletAct(THREE, scene, body.U, X, K, snd, plate);

  // ── 자리 잡기 ──
  let turnQ = 'base', centerX = RX(15.5), turnH = REST_H;
  const placeTurn = (k, instant) => { turnQ = k; if (instant) { turn.quaternion.copy(TURN[k]); turnH = TURN_H[k] ?? REST_H; body.U.uLay.value = TURN_LAY[k] ?? 1; } };
  const setCenter = (x) => { centerX = x; };

  // ── 칼 자세 — 몸 자리에서 끝점 · 날 방향 · 베는 방향 ──
  const m4 = new THREE.Matrix4(), a1 = V3(), a2 = V3(), a3 = V3(), qT = new THREE.Quaternion(), pT = V3();
  const basis = (q, x, y) => { a1.copy(x).normalize(); a2.copy(y).addScaledVector(a1, -y.dot(a1)).normalize(); a3.crossVectors(a1, a2); return q.setFromRotationMatrix(m4.makeBasis(a1, a2, a3)); };
  /** 옆으로 뜨는 칼(세상 자리) — tilt = 날이 뼈로 숙은 각. 길이 쪽으로는 거의 숙이지 않는다(숙이면 자루 쪽 날이 뼈에서 떠 살 속을 지난다) */
  /** 날과 몸 길이의 사이각 — 칼은 윤곽을 따라 돈다. 앞쪽 날은 살 밖으로 빠져 있고 칼끝 쪽만 파고든다 */
  const relYaw = (x, D) => { const x1 = way(D) < 0 ? Math.max(RX(10.5), x - 6) : Math.min(RX(28.5), x + 6), n = Math.max(1, Math.abs(x1 - x)); return clamp(Math.atan((D ? yTop(x1) - yTop(x) : yBot(x) - yBot(x1)) / n) + 0.24, 0.21, 0.62); };
  function sidePose(tip, tiltDeg, q, p, wob = 0, yaw = YAW) {
    const t = tiltDeg * Math.PI / 180, d = V3(-Math.cos(yaw), -0.015, -Math.sin(yaw)), e = V3(Math.sin(yaw), -Math.sin(t) * 0.9, -Math.cos(yaw)); d.y -= half ? 0.088 : 0.03; /* 둘째 면은 뼈가 도마에 붙어 낮다 — 자루를 조금 든다 */
    basis(q, d, e.multiplyScalar(-1)); p.copy(tip); p.y += wob; return q;
  }
  /** 들어 떼기에서 날과 몸 길이의 사이각 — 꼬리에서는 몸을 거의 가로지르고 머리 쪽으로 오며 눕는다. */
  const freeYaw = (x) => lerp(0.66, 1.35 - LIE, smooth(RX(17), RX(26), x));
  /** 등마루를 가로지르는 칼(들어 떼기) — x에서 등뼈를 지난다. 꼬리에서는 몸을 거의 직각으로 끊고 들어가, 머리 쪽으로 오며 눕는다 */
  function freePose(x, tiltDeg, q, p, up = 0, back = 0, wob = 0) {
    const n = smooth(RX(17), RX(26), x); sidePose(F2W(x, spineY(x), spineR(x) + 0.1 - body.drop(x) + up), tiltDeg, q, p, wob, LIE + freeYaw(x)); p.addScaledVector(tmp.set(1, 0, 0).applyQuaternion(q), lerp(5, 2.6, n) + back); return q;
  }
  /** 날 두께의 절반 — 칼은 갈라진 면의 머리 쪽에 붙어 선다 */
  const EDGE_T = 0.13;
  /** 내려 긋는 칼(머리) — s = 날의 어디가 닿았나(0 자루 쪽 ~ 1 끝) */
  function chopPose(pt, tiltDeg, u, q, p, dir) {
    const t = tiltDeg * Math.PI / 180, side = V3(-1, 0, 0), e = V3(0, -1, 0).multiplyScalar(Math.cos(t)).addScaledVector(side, Math.sin(t)), d = V3(dir.x, 0, dir.z).addScaledVector(e, 0.10 - dir.y).normalize(); /* 칼끝을 숙여도 칼면 안에서 숙인다 */ basis(q, d, e.multiplyScalar(-1)); p.copy(pt).addScaledVector(d, BLADE * (1 - u)); return q;
  }

  // ── 진행 · 결과 ──
  const headIdx = (side) => { const r = []; for (let j = 0; j < body.NY; j++) { const y = body.yOf(j), x = S.head[side].x[j]; if (y < yTop(x) - 0.35 && y > yBot(x) + 0.35) r.push(j); } return r; };
  /** 머리 칼면을 정한다 — 칼이 처음 닿을 때 한 번. 줄마다 살 겉에서의 자리를 풀어 두 면이 같은 평면이 되게 한다 */
  const setHeadCut = (side, off, tan) => { const h = S.head[side]; h.cut = { off, tan }; for (let j = 0; j < body.NY; j++) { const y = body.yOf(j); let x = HEAD_LINE(y) + off; for (let k = 0; k < 4; k++) x = headPlane(y, surfZ(x, y), off, tan); h.x[j] = x; h.tan[j] = tan; } body.mark('head'); };
  const headSide = () => ({ head1: 0, head2: 1 })[stage().id] ?? -1, headOff = (p) => clamp((p.x - HEAD_LINE(p.y)) * 0.25, -0.25, 0.25) /* 칼은 절단선에 붙는다 — 손이 흔들려도 조금만 벗어난다 */;
  /** 칼 눕히기 — 머리에 이미 든 칼은 골에 물려 기울지 않는다 */
  const turnTilt = (v) => { const c = S.head[headSide()]?.cut; X.tilt = c ? Math.atan(c.tan) * 180 / Math.PI : clamp(v, -4, 26); };
  const headNeed = (side, j) => { const y = body.yOf(j), x = S.head[side].x[j], d = Math.abs(y - spineY(x)), r = spineR(x); return Math.max(0.25, surfZ(x, y) - (d < r ? Math.sqrt(r * r - d * d) : 0)); };
  const cols = (x0, x1) => { const r = []; for (let i = body.ix(x0); i <= body.ix(x1); i++) r.push(i); return r; };
  const neck = (y) => HEAD_LINE(y) + 0.25;
  function progress() {
    const id = kin(); if (act2.on()) return act2.progress();
    if (id === 'head1' || id === 'head2') { const s = id === 'head1' ? 0 : 1, J = headIdx(s); let k = 0; for (const j of J) k += clamp(S.head[s].deep[j] / headNeed(s, j)); return k / J.length; }
    if (id === 'spine') return X.press;
    if (id === 'belly') { let k = 0, n = 0; for (const i of cols(RX(12), X_VENT)) { k += clamp((S.cV[i] - body.yv(i, 0)) / 0.55); n++; } return k / n; }
    if (id === 'gut') return Math.max(guts.out > 0 ? 1 : 0, Math.min(1, gutLoose() / 0.93));
    if (id === 'rinse') { let k = 0, n = 0; for (const i of cols(RX(11), X_VENT - 1)) { k += 1 - S.kid[i]; n++; } return k / n; }
    if (id === 'back') { let k = 0, n = 0; for (const i of cols(RX(9.6), X_TAIL)) { const x = body.xOf(i), T = body.yv(i, body.NV - 1), g = backLimit(x); k += clamp((T - S.cD[i]) / (T - g)); n++; } return k / n; }
    if (id === 'side') { let k = 0, n = 0; for (const i of cols(X_BELLY + 0.6, X_TAIL)) { const s0 = sideStart(i), w = sideLimit(body.xOf(i)) - s0; if (w < 0.1) continue; k += clamp((S.cV[i] - s0) / w); n++; } return k / n; }
    if (id === 'free') return clamp((X_TAIL - fr.x) / (X_TAIL - FREE_END));
    return 1;
  }
  const FREE_END = RX(9.8), backLimit = (x) => spineY(x) + spineR(x) * 0.3, /** 뱃속 자리는 갈빗대가 남는다 — 맨 끝에 살을 들고 끊는다 */ sideLimit = (x) => (at('cH', x) > 0.35 ? spineY(x) - spineR(x) - 0.06 : spineY(x) - spineR(x) * 0.7), /** 배쪽은 머리를 뗀 자리의 뱃살 끝에서 시작한다 — 뱃속 자리는 이미 갈린 배 끝부터 */ X_BELLY = RX(9.6), sideStart = (i) => body.yv(i, 0) + 0.35 * smooth(0, 0.35, at('cH', body.xOf(i)));
  /** 이 면의 뼈에 남은 살 · 떠낸 살(g) */
  function cutLoss() {
    let left = 0, meat = 0; const dx = XMAX / (body.NX - 1); for (const i of cols(RX(9.6), X_TAIL)) { const x = body.xOf(i), dy = (body.yv(i, body.NV - 1) - body.yv(i, 0)) / (body.NV - 1); for (let j = 0; j < body.NV; j++) { const y = body.yv(i, j), H = S.H[j * body.NX + i], b = boneZ(x, y) + 0.02, s = surfZ(x, y), c = cavZ(x, y); if (c > 0) { meat += Math.max(0, s - c) * dx * dy; continue; } left += Math.max(0, Math.min(H, s) - b) * dx * dy; meat += Math.max(0, s - Math.max(H, b)) * dx * dy; } }
    return { left: left * 1.05, meat: meat * 1.05 };
  }
  function result() {
    const b = cutLoss(), a = X.first ?? { left: 0, meat: 0 }, u = X.sum ?? { rib: 0, skin: 0, torn: 0, slices: 0 };
    return { left: a.left + b.left, meat: a.meat + b.meat, second: act2.mirrored(), rib: u.rib + act2.ribLoss(), nick: X.nick, passes: X.passes, skin: u.skin + act2.skinLeft(), torn: u.torn + act2.A.torn, slices: u.slices + act2.A.n, waiting: act2.waiting(), garnish: act2.G.made() };
  }

  // ── 단계 드나들기 ──
  function enter(i, instant) {
    const was2 = act2.on(); X.i = i; if (stage().half && !half) turnOver(instant); X.t = 0; X.held = false; guts.ly = null; X.press = 0; X.idle = 0.4; K.on = 0; X.down = false; K.cut = 0; const id = kin(); body.U.uGuide.value.x = id.startsWith('head') ? 1 : 0;
    turn.position.x = 0; /* 뼈를 치우다 건너뛰면 밀려난 자리가 남는다 */ X.bone = id === 'rib' && !instant && !act2.mirrored() ? 0.001 : 0; act2.enter(id, instant, X.bone ? landed() : null, stage().part); aim(); body.upper.visible = !act2.on(); turn.visible = !act2.on() || X.bone > 0; if (act2.on()) { X.tilt = id === 'slice' ? IDEAL.slice : instant || !was2 ? 0 : X.tilt; emit(); return; }
    if (id === 'head1' || id === 'spine') placeTurn(id === 'spine' ? 'flip' : 'base', instant); if (id === 'head2') placeTurn('flip', instant); if (id === 'side') placeTurn(half ? 'backB' : 'fil', instant); if (id === 'belly') placeTurn('tip', instant); if (id === 'gut' || id === 'rinse') placeTurn('open', instant); if (id === 'back') placeTurn(half ? 'filB' : 'back', instant); if (['free', 'lift', 'done'].includes(id)) placeTurn(half ? 'backB' : 'back', instant);
    setCenter(RX(id.startsWith('head') || id === 'spine' ? 12 : id === 'belly' || id === 'gut' || id === 'rinse' ? 16.5 : 18.5));
    K.x = id === 'free' ? X_TAIL : id === 'back' || id === 'side' ? from(id === 'back') : RX(12); K.y = 0; base.set(id === 'side' ? S.cV : S.cD); K.dirty = true;
    X.tilt = ['back', 'side'].includes(id) ? 0 : id.startsWith('head') ? 0 : 0; if (id === 'side' && instant) shutBelly(1); if (id === 'gut' || id === 'rinse') openWall(); base.set(id === 'side' ? S.cV : S.cD); emit();
  }
  /** 떠낸 한 장을 치우고 몸을 뒤집는다 */
  /** 떠낸 장이 내려앉은 자리 — 살 조각(필렛)이 그 자리에서 이어받는다 */
  const landed = () => { scene.updateMatrixWorld(true); const u = body.upper, o = u.localToWorld(V3(CX, CY, surfZ(CX, CY))), ex = u.localToWorld(V3(CX + 1, CY, surfZ(CX, CY))).sub(o).normalize(), ey = u.localToWorld(V3(CX, CY + 1, surfZ(CX, CY))).sub(o).multiplyScalar(half ? -1 : 1).normalize(); o.y = 0; return { p: o, q: new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(ex, ey, a3.crossVectors(ex, ey))) }; };
  const turnOver = (instant) => { X.first = cutLoss(); const land = instant ? null : landed(); half = 1; body.turnOver(); lift.t = 0; fr.x = X_TAIL + 0.6; fr.a = 0; act2.park(0, land); };
  /** 들었던 뱃벽을 내려 덮는다 — 배쪽 뜨기는 뱃살 끝에서 다시 시작한다 */
  const shutBelly = (e) => { for (const i of cols(RX(9.4), X_TAIL)) S.cV[i] += (sideStart(i) - S.cV[i]) * e; };
  /** 갈라진 배 벽 — 뱃속 위쪽까지 통째로 들린다 */
  const openWall = () => { for (const i of cols(RX(9.4), X_VENT)) { const x = body.xOf(i), h = at('cH', x); if (h > 0.3) S.cV[i] = Math.max(S.cV[i], lerp(body.yv(i, 0) + 0.7, at('cC', x) + h * 0.45, smooth(0.3, 1.2, h))); } };
  /** 그 단계를 이미 마친 모습으로(건너뛰기) */
  function fill(id, part) {
    if ([...FILLET_STAGES, ...GARNISH_STAGES].some((s) => s.id === id)) { act2.fill(id, part); return; }
    if (id === 'head1' || id === 'head2') { const s = id === 'head1' ? 0 : 1; setHeadCut(s, 0, 0.3); for (const j of headIdx(s)) { S.head[s].deep[j] = headNeed(s, j) + 0.05; } headGo.slit = s ? 0.42 : 0.14; }
    if (id === 'spine') { headGo.slit = 1; headGo.off = 1; }
    if (id === 'belly') { for (const i of cols(RX(9.4), X_VENT)) S.cV[i] = Math.max(S.cV[i], body.yv(i, 0) + 0.7); }
    if (id === 'gut') guts.out = 1; if (id === 'rinse') { S.kid.fill(0.03); body.mark('kid'); body.U.uBlood.value = 0.35; }
    if (id === 'back') { for (const i of cols(RX(9.2), X_TAIL + 0.2)) S.cD[i] = Math.min(S.cD[i], backLimit(body.xOf(i))); }
    if (id === 'side') { openWall(); for (const i of cols(RX(9.2), X_TAIL + 0.2)) S.cV[i] = Math.max(S.cV[i], sideLimit(body.xOf(i))); }
    if (id === 'free') { fr.x = FREE_END; fr.a = 1; body.stub.visible = true; }
    if (id === 'lift') { lift.t = 1; body.U.uFree.value = 1; }
  }
  function reset() { half = 0; act2.reset(); body.group.add(body.head); body.reset(); headGo.slit = headGo.off = headGo.open = 0; guts.out = 0; guts.pull.set(0, 0, 0); guts.att.fill(1); guts.ly = null; guts.hook = guts.drag = 0; lift.t = 0; fr.x = X_TAIL + 0.6; fr.a = 0; body.U.uBlood.value = 1; X.nick = 0; X.passes = 0; X.first = X.sum = null; X.busy = null; st.clear(); knife.wet.value = 0; }
  /** 그 단계 첫 모습으로. again = 둘째 장의 그 단계로(첫 장은 다 손질한 셈) */
  function jump(id, again) {
    X.demo = null; reset(); const n = STAGES.findIndex((s) => s.id === id), run = (a, b) => { for (let i = a; i < b; i++) { if (STAGES[i].garnish && !act2.mirrored()) continue; if (STAGES[i].half && !half) turnOver(true); fill(kin(STAGES[i]), STAGES[i].part); } };
    if (again) { run(0, STAGES.length - 1); keepFirst(); run(STAGES.findIndex((s) => s.id === 'rib'), n); } else run(0, n); enter(n, true); settle();
  }
  /** 준비물이 없거나 접시가 덜 찼으면 마무리를 건너뛴다 */
  const after = (i) => (STAGES[i].garnish && !(X.kit && act2.mirrored()) ? after(i + 1) : i);
  /** 첫 장의 결과를 적어 두고 둘째 장으로 */
  const keepFirst = () => { X.sum = { rib: act2.ribLoss(), skin: act2.skinLeft(), torn: act2.A.torn, slices: act2.A.n }; act2.second(); };
  /** 둘째 장 — 직접 손질하거나(quick 아님), 알맞게 손질한 셈 치고 접시에 담는다 */
  function second(quick) {
    if (stage().id !== 'done' || act2.mirrored()) return; keepFirst(); const n = STAGES.findIndex((s) => s.id === 'rib');
    if (quick) { const m = n + FILLET_STAGES.length; for (let i = n; i < m; i++) fill(kin(STAGES[i]), STAGES[i].part); enter(after(m), false); snd.lift(); } else enter(n, false);
  }
  const next = (delay = 0.55) => { if (X.busy) return; X.busy = { t: delay }; X.down = false; };
  /** 자세 셈을 바로 끝까지(건너뛴 직후 · 검사) */
  const settle = () => { for (let i = 0; i < 50; i++) step(0.05, true); };

  // ── 손가락(마우스)이 가리키는 몸 자리 ──
  const ray = new THREE.Raycaster(), o1 = V3(), d1 = V3();
  function pick(nx, ny) {
    ray.setFromCamera({ x: nx, y: ny }, cam); if (act2.on()) return act2.pick(ray.ray.origin, ray.ray.direction); const id = kin(), chop = id.startsWith('head') || id === 'spine', sg = turnQ === 'flip' ? -1 : 1; o1.copy(ray.ray.origin); d1.copy(ray.ray.direction).add(ray.ray.origin); W2F(o1); W2F(d1); d1.sub(o1);
    let x = RX(14), y = 0; for (let k = 0; k < 5; k++) { const z = chop ? sg * Math.max(0.6, surfZ(clamp(x, 0, XMAX - 1), y)) : 0.2 - body.drop(clamp(x, 0, XMAX)) * body.U.uLay.value, t = (z - o1.z) / d1.z; x = o1.x + d1.x * t; y = o1.y + d1.y * t; } return { x, y };
  }

  // ── 마우스 ── 칼은 마우스가 「움직인 만큼」 가되, 창 안쪽(COMFY)에서 언제나 길 끝까지 닿는다 — 남은 칼길이 남은 마우스 길보다 멀면 그만큼 더 간다
  const PT = { n: null, /** 가로로 화면 절반을 움직이면 가는 거리(cm) */ reach: 33 }, COMFY = [0.7, 0.55], BOOST = 5, /** 칼길 하나를 끝까지 긋는 데 드는 마우스 길(창 높이를 1로 · 「보통」 빠르기) — 넓은 화면에서 창 끝까지 끌지 않게 한다 */ SPAN = 0.3, reachBox = { x: [RX(8), XMAX], y: [-7, 8] };
  /** 이 단계에서 칼이 갈 수 있는 곳 — 알맞은 길의 둘레. 그 밖까지 가면 돌아올 때 마우스가 헛돈다 */
  const SPARE = { skin: [0.4, 3], gut: [3, 1], belly: [0.4, 1.5] }, aim = () => {
    const id = kin(), g = path(id, 0); if (!g) return; X.pt = { x: g.x, y: g.y }; /* 칼은 시작 자리에 미리 가 있다 */ const [mx, my] = SPARE[id] ?? [0.4, 0.6]; let x0 = g.x, x1 = g.x, y0 = g.y, y1 = g.y;
    for (let t = 0; t < 14; t += 0.04) { const q = path(id, t); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } reachBox.x = [x0 - mx, x1 + mx]; reachBox.y = [y0 - my, y1 + my];
  };
  const slide = (nx, ny) => {
    const o = PT.n; PT.n = [nx, ny]; if (!o || !X.pt) return; const e = 0.02, c = pick(0, 0), u = pick(e, 0), v = pick(0, e), k0 = PT.reach / Math.max(1, Math.hypot(u.x - c.x, u.y - c.y) / e), to = {};
    const m = [nx - o[0], ny - o[1]], far = Math.hypot(...m); if (!far) return; /** 이대로 움직이면 창 안쪽 끝까지 몇 번 더 갈 수 있나 */ const more = Math.max(0, Math.min(...m.map((q, i) => (Math.abs(q) < far * 0.35 ? 99 : (COMFY[i] - o[i] * Math.sign(q)) / Math.abs(q)))));
    const D = { x: (m[0] * (u.x - c.x) + m[1] * (v.x - c.x)) / e, y: (m[0] * (u.y - c.y) + m[1] * (v.y - c.y)) / e }, big = Math.max(Math.abs(D.x), Math.abs(D.y)), /** 창 높이로 잰 마우스 길 — 가로로 넓은 창에서도 손이 간 거리는 같다 */ went = Math.hypot(m[0] * cam.aspect, m[1]) / 2, span = SPAN * 33 / PT.reach;
    for (const a of ['x', 'y']) {
      const d = D[a], [lo, hi] = reachBox[a], left = d > 0 ? hi - X.pt[a] : X.pt[a] - lo, /** 이 방향이 긋는 쪽이면 칼길 전체가 span 안에 들어오는 배율 */ full = Math.abs(d) > big * 0.5 ? (hi - lo) * went / (span * Math.abs(d)) : 0;
      to[a] = clamp(X.pt[a] + d * Math.max(full, clamp(left / Math.max(Math.abs(d) * more, 1e-3), k0, k0 * BOOST)), lo, hi);
    }
    X.pt = to;
  };
  // ── 칼길 ──
  const setTarget = (p) => { X.pt = p; };
  const begin = () => { snd.start(); X.idle = 0; if (X.busy || stage().id === 'done') return; X.down = true; X.demo && !X.demo.run && (X.demo = null); const id = kin(); K.fresh = true; base.set(id === 'side' || id === 'belly' ? S.cV : S.cD); K.first = true; if (act2.on()) act2.begin(); };
  const end = () => { if (X.down && K.made > 3) X.passes++; X.down = false; K.made = 0; guts.ly = null; };
  function cutHead(dt) {
    const s = stage().id === 'head1' ? 0 : 1, h = S.head[s], p = X.pt, sg = s ? -1 : 1; if (!p) return;
    if (!h.cut) setHeadCut(s, headOff(p), Math.tan(X.tilt * Math.PI / 180)); const { off } = h.cut, T = yTop(HEAD_LINE(p.y) + off), B = yBot(HEAD_LINE(p.y) + off), ty = clamp(p.y, B - 0.4, T + 0.4);
    if (K.first) { K.y = clamp(ty, B, T); K.first = false; snd.poke(); }
    const toward = s ? 1 : -1; let dy = ty - K.y; const fwd = Math.sign(dy) === toward, j0 = Math.round(body.yIndex(K.y)), deep = h.deep[j0], need = headNeed(s, j0), stop = deep >= need - 0.02;
    const vmax = (fwd ? 17 : 26) * (stop ? 1.1 : deep < 0.12 ? 0.75 : 1), mv = clamp(dy, -vmax * dt, vmax * dt); K.y += mv; K.x = HEAD_LINE(K.y) + off; const v = Math.abs(mv) / Math.max(dt, 1e-4); K.made = (K.made || 0) + Math.abs(mv);
    let bone = 0; if (v > 0.5) for (let j = 0; j < body.NY; j++) { const y = body.yOf(j), g = Math.exp(-(((y - K.y) / 0.95) ** 2)); if (g < 0.02) continue; const n = headNeed(s, j); if (fwd) h.deep[j] = Math.min(n, h.deep[j] + g * Math.abs(mv) * 0.92 * (h.deep[j] < 0.1 ? 0.7 : 1)); if (j === j0 && h.deep[j] >= n - 0.02 && Math.abs(y - spineY(h.x[j])) < 0.7) bone = 1; }
    body.mark('head'); K.depth = h.deep[j0]; K.bone = bone; K.cut = v > 0.5 && fwd ? 1 : 0; const sk = deep < 0.25 ? 1 : 0.15; snd.slice(v, fwd ? sk : 0.05, fwd ? (stop ? 0.25 : 1) : 0.2, bone); if (K.cut && Math.random() < 0.35) bleed(K.x, K.y);
    if (progress() > 0.9) { snd.slice(0, 0, 0, 0); next(0.35); }
  }
  const bleed = (x, y, r = 1.1, a = 0.05) => { const w = F2W(x, y, 0); st.blood(w.x + (Math.random() - 0.5) * 1.6, w.z + 0.6 + Math.random() * 1.4, r * (0.5 + Math.random()), a * (0.5 + Math.random())); };
  /** 옆으로 뜨기 — kind D(등) · V(배) · B(배 가르기) */
  function cutSide(dt, kind) {
    const p = X.pt; if (!p) return; const D = kind === 'D', A = D ? S.cD : S.cV, inw = D ? -1 : 1, dir = way(D), x0 = kind === 'B' ? RX(9.6) : dir < 0 ? X_TAIL + 0.1 : D ? RX(9.2) : X_BELLY, x1 = kind === 'B' ? X_VENT + 0.1 : dir > 0 ? X_TAIL + 0.1 : D ? RX(9.0) : RX(9.4);
    const tx = clamp(p.x, Math.min(x0, x1), Math.max(x0, x1)), edge = (x) => (D ? yTop(x) : yBot(x));
    /** 이미 갈린 앞선 — 바로 앞 2cm에서 가장 얕은 곳. 뱃속처럼 깊이 열린 데서 시작해도 앞쪽 날이 안 갈린 살에 박히지 않는다 */
    const frontAt = (x) => { let f = inw * 99; for (let q = 0; q <= 2.1; q += 0.7) f = inw * Math.min(inw * f, inw * base[body.ix(clamp(x + dir * q, RX(9), X_TAIL))]); return f; };
    if (K.first) { const f = frontAt(tx); K.x = tx; K.y = f - inw * (Math.abs(f - edge(tx)) < 0.1 ? 0.3 : 0.05); if (kind === 'V' && at('cH', tx) > 0.35) K.y = Math.max(K.y, Math.min(f + PASS_D, p.y, cavTop(tx) - 0.1)); /* 뱃속은 비어 있다 — 칼끝이 뱃벽 밑으로 들어간 자리에서 시작한다 */ K.z = Math.min(0.32, S.H[idx(K.x, K.y)]); K.first = false; K.wait = 1e-3; K.far = 9; }
    if (K.wait) { K.wait += dt; if ((K.far > 0.35 || (kind === 'V' && S.lift.v < 0.5)) && K.wait < 0.6) return; K.wait = 0; snd.poke(); } // 칼이 살에 닿은 뒤에야 긋기 시작한다
    const i = body.ix(K.x), front = frontAt(K.x), lim = D ? backLimit(K.x) : kind === 'B' ? yBot(K.x) + 1.9 : sideLimit(K.x), /** 머리를 뗀 자리는 트여 있다 — 날이 제 깊이까지 들어간 뒤에 나아간다 */ openEnd = D && dir > 0 && K.x < RX(10);
    let ty = inw * Math.min(inw * p.y, inw * (front + inw * Math.min(kind === 'B' ? 1.2 : PASS_D, (kind === 'V' && at('cH', K.x) > 0.35 || openEnd ? PASS_D : 0.2) + 0.6 * (K.made || 0))), inw * lim); ty = inw * Math.max(inw * ty, inw * (edge(K.x) - inw * 0.8)); // 껍질에서 얕게 들어가 그으면서 깊어진다 — 한 번에 들어가는 깊이는 정해져 있다
    const dx = tx - K.x, fwd = Math.sign(dx) === dir && Math.abs(dx) > 0.02, H0 = S.H[idx(K.x, K.y)], fresh = inw * (K.y - A[i]) > 0.02, tan = Math.tan(X.tilt * Math.PI / 180), dig = X.tilt > 17 && K.bone ? 0.55 : 1;
    const v0 = !fwd ? 40 : (fresh ? (inw * (A[i] - edge(K.x)) < 0.15 ? 15 : 21) : 30) * dig * (fwd && openEnd && Math.abs(ty - K.y) > 0.08 ? 0.02 : fwd && Math.abs(ty - K.y) > 0.35 ? 0.22 : 1), mx = clamp(dx, -v0 * dt, v0 * dt), ox = K.x, oy = K.y; K.y += clamp(ty - K.y, -7 * dt, 7 * dt); K.x += mx; const v = Math.abs(mx) / Math.max(dt, 1e-4); K.made = (K.made || 0) + Math.abs(mx);
    let bone = 0, cut = 0; K.depth = Math.max(0, inw * (K.y - edge(K.x)));
    if (fwd && K.depth > 0.05) {
      // 칼끝에서 앞쪽 날까지 — 날은 비스듬히 누워 앞쪽일수록 얕다
      const a = body.ix(ox), slope = Math.tan(kind === 'B' ? YAW : relYaw(K.x, D)), n = body.NX; for (let c = 0; c < n; c++) {
        const x = body.xOf(c), ahead = (x - K.x) * dir, behind = (x - ox) * dir; if (behind < -0.13 || ahead > BLADE || x > X_TAIL + 0.2 || (kind === 'B' && x > X_VENT)) continue; const f0 = A[c], e = edge(x), y = K.y - inw * Math.max(0, ahead) * slope; if (inw * (y - f0) <= 0.003) continue;
        const lm = D ? backLimit(x) : kind === 'B' ? yBot(x) + 1.9 : sideLimit(x), y1 = inw * Math.min(inw * y, inw * lm); if (kind !== 'B') carve(c, f0, y1, inw, tan, e); A[c] = y1; cut = 1;
      }
      const z = S.H[idx(K.x, K.y - inw * 0.06)], b = boneZ(K.x, K.y); bone = kind === 'B' ? 0 : clamp(1 - (z - b - 0.02) / 0.06); K.z = z;
      if (a !== body.ix(K.x)) body.mark('H');
      // 가시를 하나씩 넘는 결 · 갈빗대 뿌리
      const u = Math.floor((K.x - Math.abs(K.y - spineY(K.x)) * 0.62) / RIB_GAP); if (u !== spineTicks.u) { spineTicks.u = u; if (bone > 0.3) { snd.spineTick(0.5 + 0.5 * bone); K.shake = 0.05 * bone; } }
      if (kind === 'B') { const over = K.depth - 1.35; if (over > 0 && !K.nicked) { K.nicked = 1; X.nick++; snd.squish(); organs.gallMat.color.set(0x6d7a1e); for (let q = 0; q < 6; q++) bleed(K.x, K.y - 1, 1, 0.12); } }
    } else K.z = Math.max(boneZ(K.x, K.y) + 0.02, Math.min(0.32, S.H[idx(K.x, K.y)]));
    if (!K.cut && !cut) K.nicked = 0;
    K.bone = bone; K.cut = cut; void oy; void H0; snd.slice(v, cut ? (K.depth < 0.9 ? 0.9 : 0.12) : 0.04, cut ? 1 - bone * 0.35 : 0.18, fwd ? bone : 0); if (cut && Math.random() < 0.2) bleed(K.x, edge(K.x), 0.9, 0.035); knife.wet.value = Math.min(1, knife.wet.value + cut * dt * 0.4);
    const done = progress(); if (kind === 'B' ? done > 0.97 : done > 0.94) { fill(kin()); snd.slice(0, 0, 0, 0); next(0.5); }
  }
  /** 들어 떼기 — 날은 등마루를 가로질러 누워 있고, 꼬리에서 머리로 당겨 오며 남은 살과 갈빗대 뿌리를 끊는다. K.x = 날이 등뼈를 지나는 자리 */
  function cutFree(dt) {
    const p = X.pt; if (!p) return; const tx = clamp(p.x, FREE_END - 0.3, X_TAIL + 0.6); if (K.first) { K.x = Math.max(tx, fr.x + 0.4); K.first = false; K.wait = 1e-3; K.far = 9; } if (K.wait) { K.wait += dt; if (K.far > 0.35 && K.wait < 0.6) return; K.wait = 0; }
    const dx = tx - K.x, fwd = dx < 0, rib = at('cH', K.x) > 0.35, on = fwd && K.x <= fr.x + 0.05, vmax = !fwd ? 38 : !on ? 28 : rib ? 7.5 : 11.5, ox = K.x; K.x += clamp(dx, -vmax * dt, vmax * dt); const v = Math.abs(K.x - ox) / Math.max(dt, 1e-4), cut = K.x < fr.x ? 1 : 0; K.made = (K.made || 0) + Math.abs(K.x - ox); if (cut) fr.x = K.x;
    const u = Math.floor(K.x / RIB_GAP); if (cut && u !== spineTicks.u) { if (rib) { snd.ribTick(1); K.shake = 0.14; } else { snd.spineTick(0.8); K.shake = 0.05; } } spineTicks.u = u;
    K.y = spineY(K.x); K.bone = cut ? 0.6 : 0; K.cut = cut; K.depth = 0; snd.slice(v, cut ? 0.1 : 0.04, cut ? 0.75 : 0.18, cut ? 0.5 : 0); if (cut && Math.random() < 0.2) bleed(K.x, K.y - 1.5, 0.9, 0.04); knife.wet.value = Math.min(1, knife.wet.value + cut * dt * 0.4);
    if (progress() > 0.985) { fill('free'); snd.slice(0, 0, 0, 0); next(0.35); }
  }
  const idx = (x, y) => { const i = body.ix(x), b = body.yv(i, 0), t = body.yv(i, body.NV - 1); return Math.round(clamp((y - b) / (t - b)) * (body.NV - 1)) * body.NX + i; };
  /** 한 세로줄을 앞선 f0에서 y1까지 벤다 — 칼 기울기만큼 뼈로 내려가고, 뼈에 닿으면 뼈를 탄다 */
  const runD = new Float32Array(body.NX).fill(0.1), runV = new Float32Array(body.NX).fill(0.1); // 칸마다 지금 칼날의 높이
  function carve(c, f0, y1, inw, tan, e) {
    const x = body.xOf(c), n = body.NV, b = body.yv(c, 0), t = body.yv(c, n - 1), dy = (t - b) / (n - 1), sm = Math.max(0, inw * (f0 - e)); let j = Math.round((f0 - b) / dy), run = inw < 0 ? runD : runV, h = sm < 0.06 ? 0.34 : run[c]; const j1 = Math.round((y1 - b) / dy);
    for (; inw > 0 ? j <= j1 : j >= j1; j += inw) { if (j < 0 || j >= n) continue; const bz = boneZ(x, b + j * dy) + 0.02; h = Math.max(bz, h - dy * tan); S.H[j * body.NX + c] = Math.min(h, Math.max(bz, surfZ(x, b + j * dy) - 0.15)); }
    run[c] = h;
  }

  // ── 시범 — 알맞은 길 ──
  function path(id, t) {
    if (act2.on()) return act2.path(id, t);
    if (id === 'head1' || id === 'head2') { const s = id === 'head2', n = 1.25, u = clamp((t % n) / (n * 0.8)), k = smooth(0, 1, u), x0 = HEAD_LINE(RY(10.5, 0)), T = yTop(x0) - 0.05, B = yBot(RX(11.6)) + 0.05, y = s ? lerp(B, T, k) : lerp(T, B, k); return { x: HEAD_LINE(y), y, down: u < 1, tilt: 18, len: n }; }
    if (id === 'spine') return { x: HEAD_LINE(spineY(RX(10))), y: spineY(RX(10)), down: true, tilt: 0, len: 9 };
    if (id === 'belly') { const n = 2.6, u = clamp((t % n) / (n * 0.86)); const x = lerp(RX(10.6), X_VENT + 0.2, u); return { x, y: yBot(x) + 0.85, down: u < 1, tilt: 0, len: n }; }
    if (id === 'gut') { const n = 1.5, m = Math.floor(t / n), u = (t % n) / n, x = RX([13, 14.2, 13.6][m % 3]), a = cavTop(x) - 0.75, b = yBot(x) - 0.2; return { x, y: u < 0.34 ? lerp(b, a, smooth(0, 0.3, u)) : lerp(a, b, smooth(0.44, 0.92, u)), down: u > 0.34 && u < 0.94, tilt: 0, len: n }; } // 위로 넘어 들어가고 · 걸고 · 당긴다
    if (id === 'rinse') { const n = 2.4, u = clamp((t % n) / n), x = lerp(RX(10.6), X_VENT - 0.6, u); return { x, y: cavTop(x) - 0.4, down: true, tilt: 0, len: n }; }
    if (id === 'back') { const n = 2.7, m = Math.floor(t / n), u = clamp((t % n) / (n * 0.86)), x = half ? lerp(RX(9.3), X_TAIL, u) : lerp(X_TAIL, RX(9.0), u); return { x, y: lerp(yTop(x), backLimit(x), clamp((m + 1) / 4)) - (m > 3 ? 0.4 : 0), down: u < 1, tilt: IDEAL_TILT, len: n }; }
    if (id === 'side') { const n = 2.7, m = Math.floor(t / n), u = clamp((t % n) / (n * 0.84)), x = half ? lerp(X_TAIL, X_BELLY - 0.2, u) : lerp(X_BELLY, X_TAIL, u); return { x, y: lerp(yBot(x), spineY(x) + 0.4, clamp((m + 1) / 4)), down: u < 1, tilt: IDEAL_TILT, len: n }; }
    if (id === 'free') { const n = 1.5, m = Math.floor(t / n), u = clamp((t % n) / (n * 0.8)), a = lerp(X_TAIL + 0.6, FREE_END, clamp(m / 5)), b = lerp(X_TAIL + 0.6, FREE_END - 0.2, clamp((m + 1) / 5)); return { x: lerp(Math.min(X_TAIL + 0.6, a + 1.6), b, u), y: 0, down: u < 1, tilt: 4, len: n }; }
    return null;
  }
  const demo = (all) => { snd.start(); X.demo = X.demo ? null : { t: 0, all: !!all, run: true, stage: X.i }; X.down = false; emit(); };
  function runDemo(dt) {
    const d = X.demo; if (!d?.run || X.busy) return; if (d.stage !== X.i) { if (!d.all || stage().id === 'done') { X.demo = null; X.down = false; emit(); return; } d.stage = X.i; d.t = -0.35; X.down = false; }
    d.t += dt; const p = path(kin(), Math.max(0, d.t)); if (!p) return; if (!act2.on() || d.t >= 0) turnTilt(X.tilt + (p.tilt - X.tilt) * Math.min(1, dt * 9)); if (d.t < 0) return; /* 닿기 전에 기울기부터 잡는다 */ setTarget(p); if (p.down && !X.down) { begin(); } else if (!p.down && X.down) end();
  }

  // ── 카메라 ──
  const C = { pos: V3(0, 46, 24), look: V3(0, 1, 0), fov: 32, yaw: 0, pit: 0, dist: 1, fpos: V3(0, 20, 30), flook: V3(0, 2, 0) }, cT = V3(), lT = V3();
  function camera(dt, hard) {
    const id = kin(), tip = K.pos; let fov = 32;
    if (X.view === 'free') { cT.copy(C.fpos); lT.copy(C.flook); }
    else {
      const follow = clamp(tip.x, -9, 11);
      if (act2.on() && X.view !== 'top') fov = act2.view(cT, lT, X.view === 'tip'); else
      if (X.view === 'top') { cT.set(1.5, 52, 3); lT.set(1.5, 0, 2.2); }
      else if (X.view === 'tip') { const f = F2W(K.x, K.y, 0); if (id.startsWith('head') || id === 'spine') { cT.set(f.x - 6.5, 19, f.z - 0.5); lT.set(f.x + 0.5, 2.6, f.z - 0.4); } else if (id === 'done' || id === 'lift') { cT.set(-3, 19, 24); lT.set(0, 1.5, -3); } else if (id === 'free') { cT.set(f.x - 9, f.y + 8, f.z + 12); lT.set(f.x, f.y + 1.6, f.z); } else { cT.set(f.x + 1.5, f.y + 9.5, f.z + 14); lT.set(f.x + 0.6, f.y + 0.2, f.z - 0.4); } fov = 34; }
      else if (id.startsWith('head') || id === 'spine') { cT.set(5, 36, 27); lT.set(1.4, 1.6, 3.2); }
      else if (id === 'gut' || id === 'rinse') { cT.set(-1.5, 36, 19); lT.set(-1.6, 4.5, 1.2); fov = 27; } // 두 팔 사이 위에서 뱃속을 들여다본다
      else if (id === 'belly') { cT.set(-1 + follow * 0.12, 26, 31); lT.set(3.2 + follow * 0.15, 2.6, 3.4); fov = 35; }
      else if (id === 'lift' || id === 'done') { cT.set(0.5, 58, 27); lT.set(-0.6, 0.6, -4.6); }
      else if (id === 'free') { cT.set(-13, 27, 31); lT.set(0.5, 5, 0.5); fov = 38; }
      else { cT.set(1 + follow * 0.2, 25, 35); lT.set(3.6 + follow * 0.2, 1.9, 3.4); fov = 35; }
      // 둘러보기(오른쪽 단추) — 보는 자리를 축으로
      const o = cT.clone().sub(lT), r = o.length() * C.dist, yaw = Math.atan2(o.x, o.z) + C.yaw, pit = clamp(Math.asin(o.y / o.length()) + C.pit, 0.05, 1.5); cT.set(lT.x + Math.sin(yaw) * Math.cos(pit) * r, lT.y + Math.sin(pit) * r, lT.z + Math.cos(yaw) * Math.cos(pit) * r);
    }
    if (X.turning && half && X.view !== 'free') fov += 10; /* 몸이 서서 넘어가는 동안 조금 물러난다 */
    const k = hard ? 1 : 1 - Math.exp(-dt * (X.view === 'free' ? 14 : X.view === 'tip' || id === 'lift' ? 5 : 3.2)); C.pos.lerp(cT, k); C.look.lerp(lT, k); C.fov += (fov - C.fov) * k; const narrow = cam.aspect < 1.3 ? 1.3 / cam.aspect : 1; cam.fov = 2 * Math.atan(Math.tan(C.fov * Math.PI / 360) * narrow) * 180 / Math.PI; cam.position.copy(C.pos); if (K.shake > 0.002 && X.shakeOn !== false) cam.position.y += (Math.random() - 0.5) * K.shake * 0.25; cam.lookAt(C.look); cam.updateProjectionMatrix();
    C.fposSync = X.view !== 'free'; if (C.fposSync) { C.fpos.copy(C.pos); C.flook.copy(C.look); }
  }
  const orbit = (dx, dy, pan) => { if (X.view !== 'free') { C.yaw = clamp(C.yaw - dx * 0.006, -1.5, 1.5); C.pit = clamp(C.pit + dy * 0.005, -1.1, 1.1); return; } const o = C.fpos.clone().sub(C.flook), r = o.length(); if (pan) { const rt = V3().setFromMatrixColumn(cam.matrixWorld, 0), up = V3().setFromMatrixColumn(cam.matrixWorld, 1), m = rt.multiplyScalar(-dx * r * 0.0013).addScaledVector(up, dy * r * 0.0013); C.fpos.add(m); C.flook.add(m); return; } const yaw = Math.atan2(o.x, o.z) - dx * 0.006, pit = clamp(Math.asin(o.y / r) + dy * 0.006, -0.05, 1.52); C.fpos.set(C.flook.x + Math.sin(yaw) * Math.cos(pit) * r, Math.max(0.6, C.flook.y + Math.sin(pit) * r), C.flook.z + Math.cos(yaw) * Math.cos(pit) * r); };
  const zoom = (k) => { if (X.view !== 'free') { C.dist = clamp(C.dist * k, 0.35, 1.7); return; } C.fpos.sub(C.flook).multiplyScalar(clamp(k, 0.5, 2)).clampLength(3, 90).add(C.flook); };

  // ── 두 손 ──
  const hq = new THREE.Quaternion(), hp = V3(), /** 어깨 — 도마 앞에 서서 조금 숙인 몸 */ SHOULDER = { l: [V3(-17, 38, 38), V3(-22, 31, 26), V3(-20, 40, 54), V3(-33, 30, 24)], r: [V3(18, 38, 38), V3(22, 32, 28), V3(12, 40, 56), V3(0, 40, 56), V3(-10, 40, 56)] }, armGap = (p) => fish.dist(p), tmp = V3(), tmp2 = V3(), I = new THREE.Quaternion();
  /** 칼 쥔 손 — 자루에 붙는다 */
  function rightOnKnife() { rh.group.quaternion.fromArray(GRIP.q).premultiply(knife.group.quaternion); rh.group.position.fromArray(GRIP.p).applyQuaternion(knife.group.quaternion).add(knife.group.position); }
  /** 꼬리 끝을 잡으러 갈 때는 들린 살 위로 넘지 않고 꼬리 뒤로 비켜 든다 */
  const TAILWARD = V3(-0.75, 0.66, 0.05).normalize();
  const HAND_ACC = 2400, HAND_MAX = 170; // cm/s² · cm/s
  const handTo = (h, st_, pos, y, z, dt, k = 11) => { a2.copy(y).normalize(); a3.copy(z).addScaledVector(a2, -z.dot(a2)).normalize(); a1.crossVectors(a2, a3); toward(h, st_, pos, qT.setFromRotationMatrix(m4.makeBasis(a1, a2, a3)), dt, k); };
  /** 손을 목표로 옮긴다 — 멈춰 있던 왼손은 서서히 빨라진다(한 틀에 툭 뛰지 않는다) */
  const toward = (h, st_, pos, q, dt, k) => { let e = 1 - Math.exp(-dt * k); const far = st_.far = Math.hypot(pos.x - st_.pos.x, pos.z - st_.pos.z), d = pos.distanceTo(st_.pos) * e, lim = Math.min(HAND_MAX, (st_.v ?? 0) + HAND_ACC * dt) * dt; if (h === lh && dt < 1 && far > 1.2) { if (d > lim) e *= lim / d; st_.v = Math.min(d, lim) / dt; } else st_.v = 0; st_.pos.lerp(pos, e); st_.pos.y += Math.min(1, dt * 12) * clamp(far - 2.5, 0, 8) * 0.5 * (dt < 1 ? 1 : 0); st_.quat.slerp(q, e); h.group.position.copy(st_.pos); h.group.quaternion.copy(st_.quat); };
  // ── 손이 부딪히는 것 — 생선 · 도마 · 칼. 손은 이 셋을 뚫지 않는다 ──
  const fishBody = createFishCollider(THREE, body), /** 손이 뚫지 않을 살 — 뒷막에서는 갈라 놓은 조각들 */ fish = { begin: () => (act2.on() ? act2.beginDist() : fishBody.begin()), dist: (p) => (act2.on() ? act2.dist(p) : fishBody.dist(p)), upper: (p) => fishBody.upper(p), lower: (p) => fishBody.lower(p) }, sL = createHandSolver(THREE, lh), sR = createHandSolver(THREE, rh), kInv = new THREE.Matrix4(), kp = V3(), UP = V3(0, 1, 0), rBeads = [], MIX = JSON.parse(JSON.stringify(GRIP));
  /** 손목에서 검지 끝까지(문지르는 자세 · 손 자리) */
  const POINT_TIP = V3(); rh.group.position.set(0, 0, 0); rh.group.quaternion.identity(); sR.walk(0, POSE.point.f[0], (p) => { POINT_TIP.copy(p); });
  /** near = 앞 모서리 밖까지 도마로 본다 — 왼손이 모서리 아래로 처졌다가 도마를 뚫고 올라오지 않게 */ const board = (p, near = 0) => { const dx = Math.abs(p.x) - 33 - near * 2, dz = Math.max(-p.z - 18, p.z - 18 - near); return dx > 0 || dz > 0 ? Math.hypot(Math.max(0, dx), Math.max(0, p.y), Math.max(0, dz)) : p.y; };
  /** 칼날까지 — wall = 날 면을 칼등 위로 이어 비운다(1 = 왼손이 날의 왼쪽 · −1 = 오른쪽) — 날 아래로는 잇지 않는다(닿지 않는 손가락이 피한다) · fat = 얇은 날을 이만큼 두껍게 본다(위에서 누르는 손가락이 날 옆으로 흘러내리지 않게) */
  const blade = (p, wall, fat = 0) => { kp.copy(p).applyMatrix4(kInv); if (wall && act2.on() && kp.x > 0) return Math.hypot(kp.x, Math.max(0, -kp.z * wall)); /* 칼끝 너머는 막지 않는다 */ return wall && kp.x > -20 ? (kp.y > (act2.on() ? -6 : -0.3) ? Math.min(-kp.z * wall, 9) : Math.hypot(kp.y + 0.3, Math.max(0, -kp.z * wall))) : fat ? Math.min(bladeDist(kp.x, kp.y, kp.z, fat), handleDist(kp.x, kp.y, kp.z)) : knifeDist(kp.x, kp.y, kp.z); };
  /** 왼손 기울이기 — 새끼손가락 아래 손바닥(ROLL_P)은 누른 채 그 모서리를 축으로 엄지 쪽 손바닥만 든다 */
  const ROLL_P = V3(-2.5, 4.2, -1.5).multiplyScalar(SCALE); let rollNow = 0;
  const rollHand = (a, e) => { rollNow += (a - rollNow) * e; if (Math.abs(rollNow) < 1e-3) return; const g = lh.group; g.position.add(tmp.copy(ROLL_P).applyQuaternion(g.quaternion)); g.quaternion.multiply(eInv.setFromAxisAngle(tmp.set(0, 1, 0), -rollNow)); g.position.sub(tmp.copy(ROLL_P).applyQuaternion(g.quaternion)); };
  /** 손 자리를 비켜 앉힌다 — 비킨 몫을 부드럽게 따라가 손목이 툭툭 튀지 않는다 */
  const seatSoft = (h, sv, st_, D, dir, o, hard, dt) => { const p0 = tmp.copy(h.group.position); st_.off ??= V3(); sv.seat(D, dir, o); e1.copy(h.group.position).sub(p0); if (hard) st_.off.copy(e1); else st_.off.add(e1.sub(st_.off).multiplyScalar(1 - Math.exp(-dt * 16)).clampLength(0, 60 * dt)); st_.off.clampLength(0, 14); h.group.position.copy(p0).add(st_.off); if (hard) return; let m = 0; sv.palm((q, r) => { m = Math.max(m, r - D(q, -1, 0)); }); for (let i = 0; i < (o.touch ? 0 : 5); i++) sv.walk(i, i < 4 ? h.cur.f[i] : h.cur.t, (q, r, j) => { if (j && !o.curl) return false; m = Math.max(m, r - D(q, i, j)); }); m = Math.min(m, 3); if (m > 0.2) { h.group.position.addScaledVector(dir, m - 0.2); st_.off.copy(h.group.position).sub(p0); } };
  /** 손끝 목표가 있는 손가락 — 지금 굽힘 둘레만 뒤지면 말린 채 갇힌다. 0.1초마다 굽힘을 넓게 훑어 더 나은 자세가 있으면 그쪽으로 편다 */
  function reachTo(sv, la, i, A, D, G, hard) { la.n = (la.n ?? i) + 1; if (hard || la.n % 6 === 0) la.B = sv.reach(i, D, G); if (!la.B) return; if (hard) la.B.forEach((v, k) => { A[k] = v; }); const B = [...la.B]; if (hard || sv.finger(i, B, D, G, []) < sv.finger(i, A, D, G, []) - 0.3) A.forEach((v, k) => { A[k] = v + (B[k] - v) * (hard ? 1 : 0.3); }); }
  /** 손가락 다섯을 물건에 맞춘다 — g = { pose, touch, hold, tips } */
  function fit(h, sv, D, g, hard, dt = 1 / 60) { // 풀이(raw)와 보이는 손가락(cur)을 나눈다 — 풀이는 닿음에 따라 툭툭 바뀌므로 보이는 손은 부드럽게 뒤따른다
    h.raw ??= JSON.parse(JSON.stringify(h.cur)); h.latch ??= Array.from({ length: 5 }, () => ({ t: 0, A: null }));
    const sw = hard ? [0.4, 0.2, 0.1, 0.05, 0.02] : [0.12, 0.05, 0.02]; for (let i = 0; i < 5; i++) { const la = h.latch[i], A = i < 4 ? h.raw.f[i] : h.raw.t; la.t = hard ? 0 : la.t - dt; const rest = la.t > 0 ? la.A : i < 4 ? g.pose.f[i] : g.pose.t; if (hard) rest.forEach((v, k) => { A[k] = v; }); sv.finger(i, A, D, { rest, touch: i === 4 ? (g.thumb ?? 0) : g.touch ?? 0, hold: g.hold ?? 0.4, tip: g.tips?.[i], pull: (g.pull ?? 1) * (i === 4 ? g.grab ?? 1 : 1), gap: 0.03 }, sw); const far = g.reach && i < 4 && !!g.tips?.[i]; if (far) reachTo(sv, la, i, A, D, { rest, hold: g.hold, tip: g.tips[i], pull: g.pull, gap: 0.03, touch: g.touch }, hard); else if (!hard && g.tips?.[i]) { const G = { rest, hold: g.hold, tip: g.tips[i], pull: g.pull * (i === 4 ? g.grab ?? 1 : 1), gap: 0.03, touch: i === 4 ? g.thumb : g.touch }, B = [...rest], now = sv.finger(i, A, D, G, []), then = sv.finger(i, B, D, G, [0.12, 0.05]); if (then < now - (i === 4 ? 0.1 : 0.4)) A.forEach((v, n) => { A[n] = v + (B[n] - v) * 0.3; }); } // 엉뚱한 굽힘에 갇혔으면 바라는 자세 쪽으로 돌아온다
      if (!g.moving && !far && !(i === 4 && g.pose === PINCH) && sv.depth(i, A, D) > 0.1) { sv.free(i, A, D, { rest, tip: g.tips?.[i], pull: 0.2, gap: 0.03, fold: g.pose === POSE.hook && (i === 2 || i === 3) }); la.t = 0.35; la.A = [...A]; } // 빠져나온 자세를 잠깐 지킨다 — 틀마다 오가지 않게
      const C = i < 4 ? h.cur.f[i] : h.cur.t, V = la.v ??= A.map(() => 0), m = Math.max(1, Math.ceil(dt * 60 - 0.01)), dq = dt / m, C0 = [...C]; if (hard) A.forEach((v, n) => { C[n] = v; V[n] = 0; }); else for (let q = 0; q < m; q++) A.forEach((v, n) => { V[n] = clamp(V[n] + ((v - C[n]) * 324 - V[n] * 36) * dq, -11, 11); C[n] += V[n] * dq; }); /* 관절마다 임계 감쇠 용수철 — 힘줄이 당기듯 붙고, 방향을 갑자기 되돌리지 않는다 */ if (!hard) for (let q = 0; q < 4 && sv.depth(i, C, D) > 0.2; q++) A.forEach((v, n) => { C[n] += clamp((v - C[n]) * 0.5, -(g.quick ?? 0.2), g.quick ?? 0.2); }); /* 박히려 할 때만 곧바로 비킨다 */ if (!hard && i < 4) { const up = (Q) => { let e = sv.depth(i, Q, D); for (let q = 0; q < 8 && Q[0] > -0.5 && e > 0.35; q++) { Q[0] -= clamp(e * 0.09, 0.04, 0.12); e = sv.depth(i, Q, D); } return e; }, a0 = C[0], e1_ = up(C); if (C[0] !== a0) V[0] = 0; if (e1_ > 0.35) { const B = [...C0]; if (up(B) < e1_ - 0.05) { B.forEach((v, n) => { C[n] = v; V[n] = 0; }); } } } /* 굽힘을 펴며 지나는 길에 도마 · 살이 있으면 손가락을 들어 넘기고, 그래도 막히면 있던 자세로 기다린다 */ } h.apply();
  }
  const a4 = V3(), grab = { q: new THREE.Quaternion(), tips: Array.from({ length: 5 }, () => V3()) }, /** 생선을 돌리는 동안 칼이 비켜 있는 자리 */ AWAY_P = V3(20, 9, 13), AWAY_D = V3(-0.62, -0.12, -0.78), LAY_P = V3(25.5, 0.22, 2.5), layDown = (q, p) => { basis(q, V3(-0.35, 0, -0.94), V3(-0.94, 0.04, 0.35)); p.copy(LAY_P); };
  const eInv = new THREE.Quaternion(), edge = { o: V3(), q: new THREE.Quaternion(), tips: Array.from({ length: 5 }, () => V3()), half: 0.6 }, e1 = V3(), e2 = V3(), e3 = V3(), e4 = V3();
  /** 내장 위로 넣는 손끝 높이 — 들어갈 때는 뱃벽 바로 밑을 타고, 걸면(hook) 내장 뒤로 내려간다. 나올 때는 아래 뱃살 끝을 넘는다 */
  const gutZ = (x, y) => { const hy = S.cV[body.ix(x)], b = yBot(x), over = lerp(Math.max(0.1, cavZ(x, Math.min(y, hy + 0.6)) - 0.95), 1.45, smooth(0, 2.4, hy - y)), y1 = y > hy + 0.6 ? Math.max(0, cavZ(x, y) - 0.95) : over; return lerp(y1, lerp(-0.25, 1.1, smooth(b + 1.8, b, y)), guts.hook); };
  const at3 = (x, y, z, o) => { const d = body.deform(x, y, z); return body.upper.localToWorld(o.set(d.x, d.y, d.z)); };
  /** 위 살 껍질 한 자리의 세상 자리와 바깥 방향(n에 적는다) — 살이 휘면 함께 옮겨 간다 */
  const skinFrame = (x, y, n) => { const o = at3(x, y, surfZ(x, y), V3()); at3(x + 0.5, y, surfZ(x + 0.5, y), e1).sub(o); at3(x, y + 0.5, surfZ(x, y + 0.5), e2).sub(o); n.crossVectors(e1, e2).normalize().multiplyScalar(half ? -1 : 1); return o; };
  /** 등 쪽 칼이 들어간 깊이(cm) */
  const cutDepth = (x) => yTop(x) - S.cD[body.ix(x)];
  /** 살 끝 한 점의 자리 — 안쪽(ix, iy)으로 2.2cm 들어간 데의 위아래 면에서 기울기와 두께를 잰다 */
  function edgeFrame(x, y, ix, iy) {
    const X1 = x + ix * 2.2, Y1 = y + iy * 2.2, hz = (a, b) => clamp(Math.max(S.H[idx(a, b)], cavZ(a, b)), -9, surfZ(a, b)), z0 = surfZ(x, y); at3(x, y, (z0 + hz(x, y)) / 2, edge.o); at3(X1, Y1, surfZ(X1, Y1), e1); at3(X1, Y1, hz(X1, Y1), e2); edge.half = e1.distanceTo(e2) / 2; e3.copy(e1).sub(e2).normalize();
    setEdge(e4.copy(e1).add(e2).multiplyScalar(0.5).sub(edge.o).normalize(), e3);
  }
  /** 집을 끝의 자리표 — inw = 살 안쪽 · n = 껍질 쪽. 손끝 자리도 여기서 정한다 */
  function setEdge(inw, n) {
    a2.copy(inw); a3.copy(n).addScaledVector(a2, -n.dot(a2)).normalize(); a1.crossVectors(a2, a3); edge.q.setFromRotationMatrix(m4.makeBasis(a1, a2, a3));
    edgeTips();
  }
  const edgeTips = () => PINCH.tip.forEach(([u, v], i) => { const r = i === 4 ? -0.88 : 0.72, h = edge.half * Math.min(1, 0.3 + v / 3); edge.tips[i].set(u, v, Math.sign(r) * h + r).applyQuaternion(edge.q).add(edge.o); });

  /** 왼손을 돌려 놓은 각 */
  const ease = { n: 0, want: 0, now: 0 }, easeC = V3();
  function hands(dt, hard) {
    const id = kin(), k = hard ? 99 : 9; fish.begin(); knife.group.updateMatrixWorld(true); kInv.copy(knife.group.matrixWorld).invert(); const chop = id === 'head1' || id === 'head2' || id === 'spine', /** 왼손은 날의 왼쪽에만 — 생선을 돌리는 동안에는 칼이 비켜 있어 벽을 세우지 않는다(벽 건너편에 선 손이 끝없이 밀려난다) */ wallUp = chop && !X.turning && !(X.wasLeft > 0.3) && headGo.off <= 0;
    // 오른손 — 칼을 쥐거나, 빈손으로 내장을 잡는다
    const bare = BARE.has(id), tl = act2.on() ? act2.G.right() : null;
    const DR = (q) => Math.min(fish.dist(q), board(q, id === 'gut' ? 12 : 0), blade(q, false)); Rr.g = hard ? +!bare : bare ? (Rr.g >= 1 && K.pos.distanceTo(LAY_P) > 0.7 ? 1 : Math.max(0, Rr.g - dt / 0.3)) : Math.min(1, Rr.g + dt / (X.down ? 0.2 : 0.55));
    if (Rr.g >= 1) { rightOnKnife(); rh.pose(GRIP, 1); if (rh.raw) for (let i = 0; i < 5; i++) (i < 4 ? rh.cur.f[i] : rh.cur.t).forEach((v, n) => { (i < 4 ? rh.raw.f[i] : rh.raw.t)[n] = v; }); Rr.pos.copy(rh.group.position); Rr.quat.copy(rh.group.quaternion); }
    else if (!bare || Rr.g > 0) { // 칼을 집거나 놓는다 — 편 손이 자루 위로 와서 감고, 놓을 때는 펴고 나서 뜬다
      rightOnKnife(); const c = smooth(0.35, 1, Rr.g); hp.copy(rh.group.position).addScaledVector(tmp.set(0, 0, 1).applyQuaternion(rh.group.quaternion), 5.5 * (1 - smooth(0, 0.6, Rr.g))); toward(rh, Rr, hp, hq.copy(rh.group.quaternion), hard ? 1 : dt, Rr.g > 0.6 ? 60 : 14);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) MIX.f[i][j] = lerp(POSE.open.f[i][j], GRIP.f[i][j], c); for (let j = 0; j < 5; j++) MIX.t[j] = lerp(POSE.open.t[j], GRIP.t[j], c); fit(rh, sR, DR, { pose: MIX, hold: 3 }, hard, dt); }
    else if (tl) { // 병 · 튜브 — 화면 밖에서 쥐고 온다. 쥔 뒤에는 손과 도구가 한 몸이다
      const g = tl.S; if (hard || g.held) { rh.group.position.copy(tl.p); rh.group.quaternion.copy(tl.q); Rr.pos.copy(tl.p); Rr.quat.copy(tl.q); } else { toward(rh, Rr, tl.p, tl.q, dt, 7); if (Rr.pos.distanceTo(tl.p) < 1.5) g.held = true; }
      rh.pose(tl.pose, hard || g.held ? 1 : Math.min(1, dt * 8));
      if (rh.raw) for (let i = 0; i < 5; i++) (i < 4 ? rh.cur.f[i] : rh.cur.t).forEach((v, n) => { (i < 4 ? rh.raw.f[i] : rh.raw.t)[n] = v; }); }
    else {
      const p = X.pt ?? { x: RX(14.5), y: RY(14.5, -5) }; let pose = POSE.rest, tips, touch = 0;
      const wrist = (tip, o, yaw, tilt, kk) => { const y = a4.set(yaw, 1, tilt).normalize().applyQuaternion(o), z = V3(0, -0.1, 1).applyQuaternion(o); a2.copy(y); a3.copy(z).addScaledVector(a2, -z.dot(a2)).normalize(); a1.crossVectors(a2, a3); hq.setFromRotationMatrix(m4.makeBasis(a1, a2, a3)); toward(rh, Rr, hp.copy(POINT_TIP).applyQuaternion(hq).negate().add(tip), hq, hard ? 1 : dt, kk); return y; };
      if (id === 'rinse') { // 벌어진 배 쪽에서 두 벽 사이로 검지 · 중지를 넣어 등뼈 밑을 문지른다
        const deep = (q) => cavTop(q) - 0.7, x = clamp(p.x + 1.5, RX(12.6), RX(14.2)), o = body.group.getWorldQuaternion(qT), back = X.down ? 0 : -5, y = wrist(F2W(x, deep(x) + back, 0.35, tmp2), o, -0.32, 0.12, k);
        for (const n of [0, 1]) { const q = x + n * 1.7; F2W(q, deep(q), 0.35, grab.tips[n]).addScaledVector(y, back); } tips = [grab.tips[0], grab.tips[1]]; pose = POSE.point; touch = 0.03;
      } else if (id === 'gut' && guts.out < 0.9) { // 왼손이 든 뱃살과 내장 사이로 두 손가락을 넣어, 내장 위를 넘어 등뼈 쪽에서 걸고 앞으로 끌어낸다
        const tp = gutTip(p), x = clamp(tp.x, RX(12.8), RX(14)), o = body.group.getWorldQuaternion(qT), out = guts.out > 0, at_ = (q, v) => F2W(q, tp.y, gutZ(q, tp.y), v);
        if (out) { a4.copy(organs.group.position).sub(guts.from); F2W(guts.tip.x + a4.x, guts.tip.y + a4.y, guts.tip.z + a4.z, tmp2); } else at_(x, tmp2);
        for (const n of [0, 1]) { if (out) grab.tips[n].copy(tmp2).add(e1.set(n * 1.7, 0, 0).applyQuaternion(o)); else at_(x + n * 1.5, grab.tips[n]); } tips = [grab.tips[0], grab.tips[1]];
        if (out) tips[4] = grab.tips[4].copy(tmp2).add(e1.set(1.2, -2.2, -0.5).applyQuaternion(o)); // 꺼낼 때는 엄지로 받쳐 쥔다
        wrist(out ? tmp2 : F2W(x, lerp(cavTop(x) - 0.75, tp.y, 0.8), gutZ(x, tp.y) + 0.5, tmp2), o, -0.24, 0.16 - 0.2 * guts.hook, out ? 40 : 13); pose = POSE.hook;
      } else if (id === 'lift' && lift.t < 0.2) { const w = F2W(RX(24.4), RY(24.4, half ? -1.7 : 1.8), 0.4); handTo(rh, Rr, V3(w.x + 5.4, w.y + 1.6, w.z + 6.4), V3(-0.66, -0.08, -0.74), UP, hard ? 1 : dt, k * 0.8); pose = POSE.press; touch = 0.3; // 뼈를 눌러 잡고 왼손이 살을 당긴다
      } else if (id === 'lift' && lift.t < 0.36) handTo(rh, Rr, V3(9, 5.5, 26), V3(-0.62, -0.1, -0.78), UP, hard ? 1 : dt, k); // 뼈에서 손을 뗄 때는 몸 쪽으로 먼저 빼고 나서 오른쪽으로 — 선 살을 스치지 않는다
      else handTo(rh, Rr, V3(29.5, 4.5, 27), V3(-0.42, -0.2, -0.88), V3(-0.1, 1, 0.25), hard ? 1 : dt, k);
      seatSoft(rh, sR, Rr, DR, UP, {}, hard, dt); fit(rh, sR, DR, { pose, tips, touch, pull: 1.6, hold: tips ? 0.15 : 0.4, quick: 0.28, moving: !tips && Rr.far > 2.2 }, hard, dt);
    }
rh.reach(SHOULDER.r, armGap, hard ? 1 : 1 - Math.exp(-dt * 7));
    rBeads.length = 0; for (let i = 0; i < 5; i++) sR.walk(i, i < 4 ? rh.cur.f[i] : rh.cur.t, (p, r) => { rBeads.push([p.x, p.y, p.z, r]); });
    organs.U.uWall.value = 1 - smooth(0.1, 0.4, guts.out); organs.U.uToBody.value.copy(body.group.matrixWorld).invert(); organs.U.uBead.value.forEach((b, i) => { const q = rBeads[i]; if (id === 'gut') { W2F(e1.set(q[0], q[1], q[2])); b.set(e1.x, e1.y, e1.z, q[3]); } else b.w = 0; }); // 검지 · 중지 밑으로 내장이 눌려 비킨다
    // 왼손 — 누르거나(press) · 살 끝을 집어 든다(pinch) · 쉰다(rest)
    let roll = 0, mode = 'press', px = -12, py = 5, pz = 6; const yv = V3(0.62, -0.1, -0.78), zv = V3(0, 1, 0), pinch = (x, y, ix_, iy) => { mode = 'pinch'; edgeFrame(x, y, ix_, iy); };
    /** 꼬리자루를 위에서 쥔다 — 몸을 돌리거나 뼈를 치울 때. 생선이 혼자 움직이지 않는다 */
    const tailHand = () => { F2W(RX(27.6), RY(27.6, 0), 0, tmp2); if (X.turning) { /* 꼬리가 오른쪽에 있으면 거기까지 건너가지 않는다 — 몸 가운데서 왼손에 가까운 쪽을 위에서 덮어 쥐고 돌린다 */ let best = 99; for (let q = RX(11); q <= RX(27.6); q += 0.8) { F2W(q, 0, 0, tmp); const c = Math.abs(tmp.x + 5); if (c < best) { best = c; e4.copy(tmp); } } tmp2.copy(e4); tmp2.y += 2.4; } yv.set(clamp(-tmp2.x / 14, -0.35, 0.75), -0.42, -0.62).normalize(); zv.set(0.1, 1, 0.3); mode = 'cup'; px = tmp2.x - yv.x * 8.2; py = tmp2.y + 4.6; pz = tmp2.z - yv.z * 8.2; };
    let on2 = null; if (X.bone > 0 && X.bone < 1) tailHand(); else if (act2.on() || act2.parking()) { on2 = act2.on() ? act2.hand() : act2.moveHand(); mode = on2.mode; if (on2.edge) { edge.o.copy(on2.edge.o); edge.half = on2.edge.half; setEdge(on2.edge.inw, on2.edge.n); } else { px = on2.p.x; py = on2.p.y; pz = on2.p.z; yv.copy(on2.y); zv.copy(on2.z); } }
    else if (X.turning) tailHand();
    else if (id === 'head1' || id === 'head2' || (id === 'spine' && headGo.off < 0.9)) { // 머리를 덮어 잡는다 — 끊고 나면 그대로 들고 간다
      const s = turnQ === 'flip' ? -1 : 1, hx_ = RX(4.2), hy_ = RY(4.2, 0.6), w = body.head.localToWorld(V3(hx_, hy_ * s, s * surfZ(hx_, hy_))), go = headGo.off > 0 ? hq.copy(headGo.q).invert().premultiply(body.head.quaternion) : hq.identity(); yv.set(0.02, -0.14, -0.99).applyQuaternion(go); zv.set(-0.12, 1, 0.1).applyQuaternion(go); px = w.x - yv.x * 7.8 - 1.5; py = w.y + (s < 0 ? 2.5 : 2); pz = w.z - yv.z * 7.8; mode = 'cup'; roll = headGo.off > 0 ? 0 : clamp(X.tilt / 26) * 0.32; px -= roll * 2.4; }
    else if (id === 'belly') { const x = clamp(K.x + 2, RX(15.5), RX(19)), y_ = RY(17, 2.2), w = F2W(x, y_, surfZ(x, y_)); F2W(x, y_, surfZ(x, y_) + 1, zv).sub(w); yv.set(0.97, -0.05, -0.25); px = w.x - 8.2; py = w.y + 1.6; pz = w.z + 0.9; mode = 'hold'; const e = hard ? 1 : Math.min(1, dt * 4); S.lift.d *= 1 - e; S.lift.v += (0.55 - S.lift.v) * e; }
    else if (id === 'gut' || id === 'rinse') { pinch(RX(12.2), yBot(RX(12.2)) + 0.12, 0, 1); S.lift.x = RX(12.2); const e = hard ? 1 : Math.min(1, dt * 5); S.lift.v += (1.12 - S.lift.v) * e; S.lift.d += (0.06 - S.lift.d) * e; }
    else if (id === 'back' || id === 'side') { // 칼 반대쪽 — 위 살 껍질에 손을 납작하게 얹고 뒤로 당겨 칼길을 벌린다. 손은 껍질의 한 자리에 붙어 살과 함께 물러난다
      const D = id === 'back', HR = way(D) < 0 /* 머리가 오른쪽 */, hx = RX(HR ? 19 : 17), hy = RY(HR ? 19 : 17, (D ? -1 : 1) * (HR ? 1.2 : 0.9)), w = skinFrame(hx, hy, zv), side_ = D ? 'd' : 'v', deep = clamp((D ? cutDepth(hx) : S.cV[body.ix(RX(20))] - yBot(RX(20))) / 2.2);
      yv.set(0.96, D ? -0.08 : -0.24, HR ? 0.1 : -0.1).normalize(); /* 배쪽은 솟은 뱃살에서 꼬리로 내려가는 비탈을 따라 눕는다 */ px = w.x - yv.x * 8.6; py = w.y + 1.6; pz = w.z - yv.z * 8.6 - (D ? 0.8 : 0.2) * S.lift[side_]; zv.lerp(UP, 0.45); if (!D) zv.z -= 0.4; mode = 'hold'; X.held = D && cutDepth(RX(19)) > 2.2;
      const on = hard || L.pos.distanceTo(tmp2.set(px, py, pz)) < 3 ? 1 : 0, want = on * (D ? lerp(0.35, 1.35, deep) : lerp(0.05, 0.2, deep)) /* 배쪽은 살이 칼을 덮고 있다 — 꼬리 쪽만 조금 벌어진다 */ /* 잡아 당긴 손은 칼을 뗄 때마다 놓지 않는다 */, e = hard ? 1 : Math.min(1, dt * 4);
      S.lift.x = D ? hx : RX(24); S.lift[side_] += (want - S.lift[side_]) * e; S.lift[D ? 'v' : 'd'] *= 1 - e; }
    else if (id === 'free' && (X.held ||= at3(RX(26.4), spineY(RX(26.4)), 0.3, tmp).y > (half ? 1.5 : 2.7)) || id === 'lift' && lift.t < 0.86) pinch(RX(26.4), spineY(RX(26.4)) + 0.2, -1, 0.05); // 떼어 낸 꼬리 끝을 잡아 세운다
    else if (id === 'free') { const w = F2W(RX(31.6), RY(30, 0.2), 0.2 - body.drop(RX(31.6))); yv.set(0.86, -0.12, -0.5).normalize(); px = w.x - yv.x * 12.6; py = w.y - yv.y * 12.6 + 1.0; pz = w.z - yv.z * 12.6; }
    else { mode = 'rest'; px = -27; py = 3.2; pz = 20; yv.set(0.25, -0.1, -1); }
    { const w = ['belly', 'gut', 'rinse'].includes(id) ? 0 : 1; S.lift.w += ((w ? 7 : 12) - S.lift.w) * (hard ? 1 : Math.min(1, dt * 5)); S.lift.shut += (w - S.lift.shut) * (hard ? 1 : Math.min(1, dt * 5)); }
    L.pin = mode === 'pinch'; X.handFar = L.far ?? 9; if (!hard && !on2 && !X.turning && X.wasLeft > 0.3) { mode = 'rest'; px = -25; py = 7; pz = 17; yv.set(0.4, -0.15, -0.9); zv.set(0, 1, 0); }
    if (!on2 && mode !== 'pinch' && mode !== 'hold') { const e = hard ? 1 : Math.min(1, dt * 4); if (id !== 'free') S.lift.d *= 1 - e; S.lift.v *= 1 - e; }
    if (id === 'free') { S.lift.x += (fr.x - 8 - S.lift.x) * (hard ? 1 : Math.min(1, dt * 5)); S.lift.d += (1.05 - S.lift.d) * (hard ? 1 : Math.min(1, dt * 4)); }
    if (mode === 'pinch' && id !== 'gut' && id !== 'rinse') { // 집은 점을 축으로 손을 돌려 손목을 편다
      hq.fromArray(PINCH.q).premultiply(edge.q); const n = V3(0, 0, 1).applyQuaternion(edge.q); if (hard || ease.n++ % 5 === 0) ease.want = clamp(lh.ease(edge.o, V3().fromArray(PINCH.p).applyQuaternion(edge.q).add(edge.o), V3(0, 1, 0).applyQuaternion(hq), V3(0, 0, 1).applyQuaternion(hq), SHOULDER.l, hard ? 0 : ease.now, n), -1.05, 1.05); ease.now += (ease.want - ease.now) * (hard ? 1 : 1 - Math.exp(-dt * 4)); edge.q.premultiply(hq.setFromAxisAngle(n, ease.now)); edgeTips(); }
    const carry = mode === 'pinch' && id === 'lift' && !hard; // 든 살에 손이 붙어 간다 — 뒤처지지도, 비켜 앉지도 않는다
    if (mode === 'pinch') { hq.fromArray(PINCH.q).premultiply(edge.q); toward(lh, L, tmp2.fromArray(PINCH.p).applyQuaternion(edge.q).add(edge.o), hq, hard ? 1 : dt, carry ? 60 : L.far > 3 ? k * 0.8 : k * 1.6); const o = clamp(tmp2.distanceTo(L.pos) - 1, 0, 6) * 0.3; edge.tips.forEach((t, i) => t.addScaledVector(tmp.set(0, 0, i === 4 ? -o : o).applyQuaternion(edge.q), 1)); } else {
      // 손목이 덜 꺾이게 — 닿은 자리(손끝 · 손바닥)는 두고 손을 돌린다
      const at = V3(px, py, pz), firm = !!on2?.firm; /* 물건을 쥔 손 — 자리를 돌리거나 비키지 않는다 */ let n = 0; easeC.set(0, 0, 0); if (mode === 'tips') for (const t of on2.tips) { if (t) { easeC.add(t); n++; } } if (n) easeC.divideScalar(n); else easeC.copy(at).addScaledVector(e2.copy(yv).normalize(), 8);
      if (hard || ease.n++ % 5 === 0) ease.want = lh.ease(easeC, at, yv, zv, SHOULDER.l, hard ? 0 : ease.now, null, on2?.wall ? (p) => -kp.copy(p).applyMatrix4(kInv).z * on2.wall /* 칼은 길이대로 오간다 — 칼끝 너머도 날이 지날 자리다 */ : wallUp ? (p) => blade(p, 1) : null); ease.now = firm ? 0 : ease.now + (ease.want - ease.now) * (hard ? 1 : 1 - Math.exp(-dt * 4)); const eq_ = hq.setFromAxisAngle(e1.copy(zv).addScaledVector(e2.copy(yv).normalize(), -zv.dot(e2)).normalize(), ease.now); at.sub(easeC).applyQuaternion(eq_).add(easeC); yv.applyQuaternion(eq_); px = at.x; py = at.y; pz = at.z;
      handTo(lh, L, tmp2.set(px, Math.max(1.6, py), pz), yv, zv, hard ? 1 : dt, firm && L.far < 3 ? 60 : k); rollHand(roll, hard ? 1 : 1 - Math.exp(-dt * 8)); }
    eInv.copy(edge.q).invert(); // 집을 때 — 엄지는 살 밑에만, 네 손가락은 껍질 위에만
    const DL = (p, i) => { let d = 9; if (mode === 'pinch' && i >= 0) { e1.copy(p).sub(edge.o).applyQuaternion(eInv); if (e1.y > -0.6) d = i === 4 ? -e1.z : e1.z; } d = Math.min(d, carry ? 9 : fish.dist(p), board(p, 12), blade(p, on2 ? on2.wall ?? 0 : +wallUp) - (mode === 'tips' ? 0.15 : i === 4 ? 0.5 : 0.7)); for (const b of rBeads) d = Math.min(d, Math.hypot(p.x - b[0], p.y - b[1], p.z - b[2]) - b[3] - 0.2); return d; }, out = hp.set(0, 0, 1).applyQuaternion(lh.group.quaternion);
    const away = !hard && Math.hypot(tmp2.x - L.pos.x, tmp2.z - L.pos.z) > 2.2, curl = (i) => (i < 4 ? lh.cur.f[i] : lh.cur.t); // 자리를 옮기는 중이면 손가락까지 들어 비킨다
    if (carry || on2?.firm && !away) L.off?.multiplyScalar(0.8); else if (away || mode === 'pinch' || mode === 'rest' || mode === 'tips') seatSoft(lh, sL, L, on2 ? (p) => DL(p, -1) : DL /* 집은 살의 위아래로 손을 밀지 않는다 — 밀수록 멀어져 튕겨 나간다 */, away && (id === 'free' || id === 'lift' || on2?.slip) ? TAILWARD : UP, { curl: away || mode === 'rest' ? curl : null }, hard, dt); else seatSoft(lh, sL, L, DL, out, { touch: true, maxDrop: 3 }, hard, dt);
    fit(lh, sL, DL, away ? { pose: mode === 'pinch' ? PINCH : POSE[mode === 'tips' ? on2.pose ?? 'tips' : mode], hold: 2, touch: 0, moving: 1 } : mode === 'pinch' ? { pose: PINCH, tips: edge.tips, touch: 0.25, thumb: 0.25, hold: 0.12, pull: 1.4, grab: 3 } : mode === 'tips' ? { reach: true, pose: POSE[on2.pose ?? 'tips'], tips: on2.tips, touch: 0.02, thumb: 0, hold: 0.3, pull: 1.6 } : { pose: POSE[mode], touch: mode === 'rest' ? 0.02 : 0.3, thumb: mode === 'hold' && id === 'back' ? 0.3 : 0.03 }, hard, dt); lh.reach(SHOULDER.l, (p) => Math.min(armGap(p), rh.toArm(p) - 4.2), hard ? 1 : 1 - Math.exp(-dt * 7));
  }

  /** 뒷면 칼자국이 등뼈에 닿은 자리 — 길이 · 높이 · 칼면이 누운 몫 */
  function spineCut() { const y = spineY(RX(10)), h = S.head[1], j = Math.round(body.yIndex(y)); let tan = 0; for (let k = -6; k <= 6; k++) tan += h.tan[j + k] / 13; return { x: h.x[j] - tan * (surfZ(h.x[j], y) - spineR(h.x[j])), y, tan }; }

  // ── 칼 자리 ──
  /** 날이 든 자리의 살을 날 위로 밀어 올린다 — 날을 몸 자리로 옮겨 그 윗면 높이를 알려 준다 */
  function wedgeFlesh(id, dt) {
    const D = id !== 'side', ups = id === 'free' ? [1, -1] : D ? [1] : [-1]; if (!['side', 'back', 'free'].includes(id)) { body.wedge(null, [], dt); return; } if (Rr.g < 0.9 || K.wait) { body.wedge(null, ups, dt); return; }
    const o = W2F(V3().copy(K.pos)), ex = W2F(V3(1, 0, 0).applyQuaternion(K.quat).add(K.pos)).sub(o), ey = W2F(V3(0, 1, 0).applyQuaternion(K.quat).add(K.pos)).sub(o), ez = W2F(V3(0, 0, 1).applyQuaternion(K.quat).add(K.pos)).sub(o), th = 0.16 / Math.abs(ez.z);
    body.wedge((x, y) => { const dx = x - o.x, dy = y - o.y, dz = -(dx * ez.x + dy * ez.y) / ez.z, kx = dx * ex.x + dy * ex.y + dz * ex.z, ky = dx * ey.x + dy * ey.y + dz * ey.z, u = (kx + BLADE) / BLADE; return u < 0 || u > 1.01 || ky < edgeAt(u) - 0.05 || ky > spineAt(u) + 0.1 ? -99 : o.z + dz + th * Math.min(1, Math.max(0, ky) / 0.8); }, ups, dt);
  }
  function moveKnife(dt, hard) {
    const id = kin(), act = X.down && !X.busy; K.on += ((act ? 1 : 0) - K.on) * (hard ? 1 : 1 - Math.exp(-dt * (act ? 22 : 7))); K.shake *= Math.exp(-dt * 16); const wob = (Math.random() - 0.5) * K.shake * 0.5; const g = path(id, 0); let q = qT.clone(), p = pT;
    if (id === 'head1' || id === 'head2') {
      const s = id === 'head2' ? 1 : 0, sg = s ? -1 : 1, h = S.head[s], j = Math.round(body.yIndex(K.y)), y = act ? K.y : X.pt && !X.demo ? clamp(X.pt.y, RY(10.5, -5), RY(10.5, 6)) : g.y, c = h.cut ?? { off: X.pt && !X.demo ? headOff(X.pt) : 0, tan: Math.tan(X.tilt * Math.PI / 180) }, z = surfZ(HEAD_LINE(y) + c.off, y) - (act ? h.deep[j] : -1.6), t = Math.atan(c.tan) * 180 / Math.PI, w = F2W(headPlane(y, z, c.off, c.tan) - EDGE_T, y, sg * z), T = yTop(RX(9)), B = yBot(RX(11.8)), u = clamp(s ? (y - B) / (T - B) : (T - y) / (T - B)), a = F2W(HEAD_LINE(T), T, 0), b = F2W(HEAD_LINE(B), B, 0), dir = s ? b.clone().sub(a) : a.clone().sub(b); dir.y = 0; dir.normalize(); chopPose(w, t, lerp(0.97, 0.80, u), q, p, dir); p.y += wob;
    } else if (id === 'spine') { // 두 면의 칼자국이 만난 골에 날을 세워 얹고 무게를 싣는다. 날은 몸통 쪽 칼면을 따라 눕는다 — 곧게 세우면 몸통 살을 뚫는다
      const c = spineCut(), sink = 0.14 * X.press + 4 * smooth(0, 0.2, headGo.off), w = F2W(c.x - 0.13, c.y, -(spineR(c.x) - 0.02)); w.x -= sink * c.tan; w.y = Math.max(0.12, w.y - sink); const dir = F2W(HEAD_LINE(RY(10.5, -5)), RY(10.5, -5), 0).sub(F2W(HEAD_LINE(RY(10.5, 6)), RY(10.5, 6), 0)); dir.y = 0; dir.normalize(); dir.y = 0.1; chopPose(w, Math.atan(c.tan) * 180 / Math.PI, 0.5, q, p, dir); p.y += wob + (X.busy ? 6 * smooth(0.55, 1, headGo.off) : 0); }
    else if (['belly', 'back', 'side'].includes(id)) {
      const D = id === 'back', e = D ? 1 : -1; let x = K.x, y = K.y, z = K.z || 0.1; if (!act) { const gp = X.pt && !X.demo ? X.pt : g; x = id === 'belly' ? clamp(gp.x, RX(9.8), X_VENT) : clamp(gp.x, D ? RX(9.2) : X_BELLY, X_TAIL); y = (D ? yTop(x) : yBot(x)) + e * (D && X.held ? 5.2 : 3.2); z = D && X.held ? 0.1 : id === 'belly' ? 1.2 : D ? 0.5 : 0.1; /* 배쪽은 날을 든 채 빼지 않는다 — 덮인 살이 딸려 올라간다 */ } else if (K.wait) y += e * 1.4 * clamp((K.far - 0.8) / 2); // 든 손을 비켜 돌아온다
      if (id === 'belly') z = act ? 0 : 1.0; const w = F2W(x, y, z - body.drop(x) * 1); if (act) K.draw = clamp(K.draw + X.lastDx * 0.0, -2, 2); sidePose(w, id === 'belly' ? 4 : X.tilt, q, p, wob, id === 'belly' ? YAW : LIE + relYaw(x, D));
    } else if (id === 'free') freePose(act ? K.x : Math.min(X_TAIL + 0.6, fr.x + 1.2), X.tilt, q, p, act ? 0 : 0.6, act ? (K.wait ? -5 * clamp((K.far - 0.8) / 2) : 0) : -8, wob); // 자루 쪽으로 빼 두었다가 등 쪽에서 밀어 넣는다
    else if (act2.on() && !BARE.has(id)) { const on = act || !!X.busy; /* 끝난 칼은 그 자리에서 든다 */ act2.knife(on ? { x: K.x, y: K.y } : X.pt && !X.demo ? X.pt : g, on && !K.wait, q, p); p.y += wob; }
    else { // 칼은 도마 오른쪽 위에 내려놓는다
      layDown(q, p); K.on = 0; }
    if (!act && !hard && Rr.g < 0.9 && !BARE.has(id)) { layDown(q, p); } // 손에 쥐기 전에는 누워 있다
    if (X.away && !hard) { basis(q, AWAY_D, V3(-0.2, 1, 0.1)); p.copy(AWAY_P); if (K.pos.y < 7 && K.pos.distanceTo(AWAY_P) > 9) { p.x = K.pos.x + 1.6; p.z = K.pos.z + 2.4; p.y = 13; } } // 먼저 위로 뽑고, 생선이 도는 길 밖으로 비킨다
    K.far = K.pos.distanceTo(p); const kk = hard ? 1 : 1 - Math.exp(-dt * (act ? (K.wait ? 16 : 46) : 8)); K.pos.lerp(p, kk); K.quat.slerp(q, kk); knife.group.position.copy(K.pos); knife.group.quaternion.copy(K.quat);
    knife.blade.material.envMapIntensity = 1.25 - 0.95 * smooth(0.5, 0.95, Math.abs(e4.set(0, 0, 1).applyQuaternion(K.quat).y)); // 눕힌 날이 천장을 그대로 비춰 하얗게 뜨지 않게
    if (act2.on()) { const show = X.ghostOn && !X.turning && !act2.parking() && !X.down && !X.demo && !X.busy && X.idle > 0.9 && !BARE.has(id), t = X.idle - 0.9; ghost.group.visible = show; if (show) { const n = path(id, 0).len, a = path(id, t % n), f = a.down ? smooth(0, 0.12, (t % n) / n) * smooth(1, 0.82, (t % n) / n) : 0; act2.knife(a, true, ghost.group.quaternion, ghost.group.position, a.tilt); ghost.mats[0].opacity = 0.34 * f; ghost.mats[1].opacity = 0.95 * f; } return; }
    wedgeFlesh(id, dt);
    // 유령 칼 — 알맞은 길을 되풀이해 보인다
    const show = X.ghostOn && !X.turning && !act2.parking() && !X.down && !X.demo && !X.busy && X.idle > 0.9 && ['head1', 'head2', 'belly', 'back', 'side', 'free'].includes(id); ghost.group.visible = show; if (show) { const t = X.idle - 0.9, n = path(id, 0).len, off = id === 'back' || id === 'side' ? Math.min(3, Math.floor(progress() * 4)) : 0, a = id === 'free' ? { x: lerp(fr.x + 1.2, Math.max(FREE_END, fr.x - 4), smooth(0, 1, (t % n) / n)) } : path(id, off * n + (t % n)), f = smooth(0, 0.12, (t % n) / n) * smooth(1, 0.82, (t % n) / n); ghost.mats[0].opacity = 0.34 * f; ghost.mats[1].opacity = 0.95 * f; if (id.startsWith('head')) { const s = id === 'head2' ? 1 : 0, sg = s ? -1 : 1, w = F2W(a.x, a.y, sg * (surfZ(a.x, a.y) - 0.5)), T = yTop(RX(9)), B = yBot(RX(11.8)), u = clamp(s ? (a.y - B) / (T - B) : (T - a.y) / (T - B)), A0 = F2W(HEAD_LINE(T), T, 0), B0 = F2W(HEAD_LINE(B), B, 0), dir = s ? B0.sub(A0) : A0.sub(B0); dir.y = 0; dir.normalize(); chopPose(w, a.tilt, lerp(0.97, 0.80, u), ghost.group.quaternion, ghost.group.position, dir); } else if (id === 'free') freePose(a.x, 4, ghost.group.quaternion, ghost.group.position); else sidePose(F2W(a.x, a.y, boneZ(a.x, a.y) - body.drop(a.x)), id === 'belly' ? 4 : IDEAL_TILT, ghost.group.quaternion, ghost.group.position, 0, id === 'belly' ? YAW : LIE + relYaw(a.x, id === 'back')); }
  }

  // ── 한 틀 ──
  function step(dt, hard = false) {
    X.t += dt; X.idle += dt; jetT.value = X.t; runDemo(dt); const id = kin();
    // 몸 돌리기 · 눕는 자리
    const e = hard ? 1 : 1 - Math.exp(-dt * 6), q = TURN[turnQ], ang = turn.quaternion.angleTo(q); if (hard) X.away = 0; else if (ang > 0.5 && Rr.g > 0.5 && !X.busy) X.away = 1; if (hard || ang < 0.12) X.turning = 0; else if (ang > 0.5 && !X.busy) X.turning = 1; const hold = !hard && (X.away && K.pos.distanceTo(AWAY_P) > 7 || act2.parking() || X.turning === 1 && (L.far ?? 9) > 2.5); if (X.turning && !hold) X.turning = 2; /* 칼이 빠져나온 뒤에 생선을 돌린다 */ if (!hold) turn.quaternion.slerp(q, hard ? 1 : Math.min(1, dt * (2.2 + 3 / Math.max(0.4, ang)))); if (ang < 0.12) X.away = 0; const left = turn.quaternion.angleTo(q); if (!hold) { body.U.uLay.value += ((TURN_LAY[turnQ] ?? 1) - body.U.uLay.value) * e; turnH += ((TURN_H[turnQ] ?? REST_H) - turnH) * e; } turn.position.y = turnH + Math.sin(clamp(left / Math.PI) * Math.PI) * 5.5; pivot.position.x += (-centerX - pivot.position.x) * e; if (left < 0.06 && X.wasLeft >= 0.06 && !act2.on()) { snd.slap(); K.shake = 0.12; } X.wasLeft = left; scene.updateMatrixWorld(true); const ready = left < 0.12;
    // 머리 — 벌어지고, 떨어져 나간다
    const cut1 = id === 'head1' ? smooth(0, 0.2, progress()) : 1, cut2 = id === 'head1' ? 0 : id === 'head2' ? smooth(0, 0.2, progress()) : 1; // 두 면이 벌어진 몫 — 벤 쪽만 벌어진다
    const wantSlit = lerp(0.14 * cut1, 0.42, cut2), wantOpen = id === 'spine' ? 0.15 + 0.06 * X.press : lerp(-0.056 * cut1, 0.02, cut2); headGo.slit += (wantSlit - headGo.slit) * e; const sgn = turnQ === 'flip' ? -1 : 1, o = headGo.off, m = smooth(0, 1, o); if (o <= 0) { body.head.visible = true; headGo.open += (wantOpen - headGo.open) * e; const a = headGo.open, px = spineCut().x; /* 등뼈를 축으로 머리가 젖혀져 날이 들어갈 골이 벌어진다 */ body.head.rotation.set(0, a, 0); body.head.position.set(px * (1 - Math.cos(a)) - headGo.slit, 0, px * Math.sin(a)); } else { if (body.head.parent !== scene) { scene.attach(body.head); headGo.p.copy(body.head.position); headGo.q.copy(body.head.quaternion); } body.head.position.lerpVectors(headGo.p, HEAD_P, m); body.head.position.y += Math.sin(m * Math.PI) * 3.5; body.head.visible = o < 0.9; /* 이쯤이면 화면 밖이다 */ body.head.quaternion.copy(headGo.q).slerp(HEAD_Q, m); }
    if (X.bone > 0) { if (X.bone >= 0.01 || (L.far ?? 9) < 2.5 || hard) X.bone = Math.min(1, X.bone + dt / 0.8); const k = smooth(0, 1, X.bone); turn.position.x = -48 * k * k; turn.position.y += Math.sin(k * Math.PI) * 3; if (X.bone >= 1) { X.bone = 0; turn.visible = false; turn.position.x = 0; } }
    body.U.uGuide.value.x = id.startsWith('head') && !X.busy ? 1 - smooth(0.0, 0.08, progress()) : 0; body.U.uGuide.value.y = X.t * 0.8;
    if (id === 'side' && !ready && !hard) shutBelly(1 - Math.exp(-dt * 8));
    if (X.busy) { X.busy.t -= dt; if (X.busy.fn) X.busy.fn(dt); if (X.busy.t <= 0) { X.busy = null; enter(after(X.i + 1)); } }
    else if (ready || hard) {
      if (X.down) {
        if (act2.on()) { const r = act2.cut(dt); if (r && !X.busy) { X.busy = r; X.down = false; } } else if (id.startsWith('head')) cutHead(dt); else if (id === 'belly') cutSide(dt, 'B'); else if (id === 'back') cutSide(dt, 'D'); else if (id === 'side') cutSide(dt, 'V'); else if (id === 'free') cutFree(dt);
        else if (id === 'spine') { const hard_ = lerp(0.55, 1.3, clamp(jointDist(HEAD_LINE(spineY(RX(10)))) / 0.42)); X.press = Math.min(1, X.press + dt / hard_); K.shake = 0.02 + X.press * 0.03; if (Math.random() < X.press * 0.35) snd.creak(X.press); if (X.press >= 1) { snd.crack(); K.shake = 0.7; for (let i = 0; i < 9; i++) bleed(RX(10.5), (Math.random() - 0.5) * 7, 1.6, 0.13); X.busy = { t: 1.6, fn: (d) => { headGo.off = Math.min(1, headGo.off + d / 1.3); } }; X.down = false; } }
        else if (id === 'gut') scrape(dt); else if (id === 'rinse') rinse(dt);
      } else { if (act2.on() && act2.G.on()) { const r = act2.G.rest(); if (r) X.busy = r; } snd.slice(0, 0, 0, 0); K.cut = 0; K.bone *= 0.8; if (id === 'spine') X.press = Math.max(0, X.press - dt * 1.5); guts.ly = null; guts.rub *= 0.85; if (!X.busy) guts.hook *= 1 - Math.min(1, dt * 7); }
      if (!X.down) guts.drag *= 1 - Math.min(1, dt * 2.5);
      if (id === 'lift' && !hard) { const was = lift.t; lift.t = Math.min(1, lift.t + dt / 3); if (was === 0) snd.lift(); if (was < 0.94 && lift.t >= 0.94) { snd.slap(); K.shake = 0.1; } if (lift.t >= 1) { snd.done(); enter(X.i + 1); } }
    }
    if (id !== 'rinse') { jet.visible = false; if (id !== 'soy') snd.pour(0); }
    // 내장 — 당기면 늘어지다가 한 덩이로 빠져나온다
    { const g = organs.group, out = guts.out, L_ = gutLoose(), hd = guts.att.slice(0, 5).reduce((a, b) => a + b, 0) / 5, tl = guts.att.slice(7).reduce((a, b) => a + b, 0) / 5; if (out > 0 && out < 1) guts.out = Math.min(1, out + dt / 1.25); if (out === 0) { const k = Math.min(1, dt * 6); guts.pull.x += ((id === 'gut' ? Math.sin(X.t * 23) * 0.05 * guts.rub : 0) - guts.pull.x) * k; guts.pull.y += (-2.0 * L_ ** 1.4 - guts.drag - guts.pull.y) * k; guts.pull.z += (0.5 * L_ - guts.pull.z) * k; g.rotation.z = lerp(g.rotation.z, (tl - hd) * 0.16, k); } const l = W2F(GUTS_P.clone()), c = RX(15.2); g.visible = !(id === 'lift' || id === 'done' || id === 'back' || id === 'side' || id === 'free') || out < 1; g.position.copy(guts.pull); if (out > 0) { const a = smooth(0, 0.42, out), k = smooth(0.34, 1, out); g.position.copy(guts.from).add(tmp.set(0, -5.2 * a, 2.0 * a)); g.position.lerp(l.sub(tmp.set(c, -2.5, 0)), k); g.position.z += Math.sin(k * Math.PI) * 3; } /* 앞으로 끌어내고 나서 옆으로 치운다 */ const s = 1 + Math.min(0.5, guts.pull.length() * 0.03); g.scale.set(1, out > 0 ? 1 : s, 1); if (out >= 1) { g.position.copy(W2F(GUTS_P.clone()).sub(V3(c, -2.5, 0))); } if (out >= 1 || (id === 'head1' && headGo.off <= 0.5)) g.visible = false; if (half || ['back'].includes(id) || turnQ === 'back') g.visible = false; if (['side', 'free', 'lift', 'done'].includes(id)) g.visible = false; }
    // 떠낸 살 — 꼬리부터 비스듬히 접혀 서고(들어 떼기), 다 떨어지면 들고 가 뒤집어 눕힌다(당겨 떼기)
    { const u = body.upper, k = lift.t, F = body.U.uFold.value, A = body.U.uFoldA.value;
      const want = id === 'free' ? smooth(0.3, 5, X_TAIL - fr.x) : id === 'lift' ? 1 - smooth(0.16, 0.56, k) : 0; fr.a = id === 'free' ? fr.a + (want - fr.a) * (hard ? 1 : Math.min(1, dt * 7)) : want;
      const x = Math.min(fr.x, X_TAIL) + 0.3; F.set(x, spineY(x), Math.cos(FOLD), Math.sin(FOLD) * (half ? -1 : 1)); A.set(fr.a * FOLD_A, 5.2, spineR(x) + 0.15, 0); S.lift.free = fr.a > 0.02 ? x : 99; if (fr.a > 0.02) body.stub.visible = true;
      if (k > 0) { body.U.uFree.value = 1; S.lift.d *= 0.9; S.lift.v *= 0.9; if (k >= 0.5) S.lift.d = S.lift.v = 0; body.stub.visible = true; } else body.U.uFree.value = 0;
      // 뗀 살 뒤집기 — 꼬리를 든 손이 아래팔을 축으로 손바닥을 돌리면 살도 길이를 축으로 돈다(살 쪽이 사람을 지나 위로). 꼬리는 내내 왼쪽이라 팔이 몸 너머로 가지 않는다. 밑에 든 손가락을 뺄 만큼 꼬리를 띄워 두었다가 놓는다
      const roll = Math.PI * smooth(0.3, 0.72, k), up = k > 0 ? 0.62 * smooth(0.02, 0.35, k) - 0.42 * smooth(0.55, 0.84, k) - 0.2 * smooth(0.87, 0.95, k) : 0, m = smooth(0.3, 0.8, k), sg = half ? -1 : 1, c = RX(11);
      u.rotation.set(sg * roll, -up, 0, 'YXZ'); u.position.set(c - c * Math.cos(up) + (half ? -6 : 6) * m, -11 * m * sg, -c * Math.sin(up) + 5.8 * Math.sin(roll) + 1.6 * smooth(0.06, 0.3, k) * (1 - smooth(0.7, 0.86, k)) + (half ? REST_H - TURN_H.backB : 0) * m + 0.05 * m); if (k > 0 && !half) body.U.uLay.value = lerp(1, 0, smooth(0.3, 0.85, k)); }
    act2.tick(dt, hard); if (!act2.on()) body.sync(); scene.updateMatrixWorld(true); moveKnife(dt, hard); hands(dt, hard); camera(dt, hard && X.view !== 'free');
    for (let i = 0; i < DN; i++) { const d = dp[i]; if (d.t > 0) { d.t -= dt; d.v.y -= 60 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y < 0.1) { d.t = 0; if (Math.random() < 0.4) st.water(d.p.x, d.p.z, 0.9, 0.08); } } const s = d.t > 0 ? 1 : 0; mtx.makeScale(s, s, s).setPosition(d.p); drops.setMatrixAt(i, mtx); } drops.instanceMatrix.needsUpdate = true;
  }
  /** 내장 긁기 — 두 손가락을 등뼈 밑까지 넣어 바깥(배 쪽)으로 긁으면 그 자리의 막이 떨어진다. 빠르면 미끄러져 덜 떨어진다 */
  const GUT_X = Array.from({ length: 12 }, (_, i) => RX(12.4 + i * 0.4)), /** 뱃속이 긴 생선은 한 번 긁어 떨어지는 폭도 그만큼 넓다 */ GUT_K = (RX(16.8) - RX(12.4)) / 4.4, gutLoose = () => 1 - guts.att.reduce((a, b) => a + b, 0) / guts.att.length, gutTip = (p) => { const x = clamp(p.x, RX(11.2), RX(15.8)); return { x, y: clamp(p.y, yBot(x) - 0.6, cavTop(x) - 0.65) }; };
  function scrape(dt) {
    const p = X.pt; if (!p) return; const { x, y } = gutTip(p), dy = y - (guts.ly ?? y), out = Math.max(0, -dy) / KD /* 몸이 낮은 생선은 한 번에 긁는 길이도 짧다 — 몸높이 몫으로 센다 */, v = out / Math.max(dt, 1e-3), slip = v > 16 ? 16 / v : 1; guts.ly = y;
    const on = dy < 1.5 * dt && (guts.hook > 0.3 || y > yBot(x) + 1.6 * KD) ? 1 : 0; guts.hook += (on - guts.hook) * Math.min(1, dt * 11); guts.rub = lerp(guts.rub, Math.min(1, v / 8) * guts.hook, Math.min(1, dt * 12)); // 안쪽으로 밀 때는 내장 위로 미끄러지고, 멈추거나 당기면 뒤로 내려가 건다
    if (out > 0 && guts.hook > 0.3) { const was = gutLoose(), w = out * slip * guts.hook; guts.drag = Math.min(1.5, guts.drag + w * 0.32); guts.att.forEach((a, i) => { guts.att[i] = Math.max(0, a - w * 0.17 * Math.exp(-((((GUT_X[i] - x) / GUT_K - 0.85) / 2) ** 2))); }); if (Math.random() < dt * 9) snd.squish(); if (Math.random() < dt * 3) bleed(x, yBot(x) + 0.4, 0.7, 0.05);
      if (was < 0.93 && gutLoose() >= 0.93) { snd.squish(); snd.lift(); guts.out = 0.001; guts.from.copy(organs.group.position); guts.tip.set(clamp(x, RX(12.8), RX(14)), y, gutZ(x, y)); for (let i = 0; i < 6; i++) bleed(RX(12 + Math.random() * 5), RY(14, -6) - Math.random() * 2, 1.3, 0.07); next(1.4); emit(); } }
  }
  function rinse(dt) {
    const p = X.pt; if (!p) return; const x = clamp(p.x, RX(9.8), X_VENT), w = F2W(x, cavTop(x) - 0.5, -0.4), jt = V3(w.x + 13, w.y + 30, w.z - 13) /* 화면 밖 수도꼭지에서 — 손 위 허공에서 물이 생겨나지 않게 */; jet.visible = true; jet.position.copy(w).add(jt).multiplyScalar(0.5); jet.quaternion.setFromUnitVectors(tmp2.set(0, 1, 0), jt.clone().sub(w).normalize()); jet.scale.set(1 + Math.random() * 0.12, jt.distanceTo(w), 1); snd.pour(1); splash(w, 2, 7); st.water(w.x + (Math.random() - 0.5) * 6, w.z + 3 + Math.random() * 5, 2.4, 0.05); if (Math.random() < 0.3) st.rinse(0.02);
    for (let i = 0; i < body.NX; i++) { const d = body.xOf(i) - x; S.kid[i] = Math.max(0.03, S.kid[i] - dt * 4.2 * Math.exp(-d * d / 0.8)); } body.mark('kid'); body.U.uBlood.value = lerp(1, 0.35, progress()); if (progress() > 0.92) { S.kid.fill(0.03); body.mark('kid'); st.rinse(0.6); knife.wet.value = 0; jet.visible = false; snd.pour(0); next(0.5); }
  }

  // ── 돌리기 ──
  let raf = 0, last = 0, alive = true, eT = 0; const gl = R.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); let q0 = null; const gpu = [];
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; };
  function render() { if (tq && !q0) { const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); R.render(scene, cam); gl.endQuery(tq.TIME_ELAPSED_EXT); q0 = q; } else R.render(scene, cam); if (q0 && gl.getQueryParameter(q0, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { gpu.push(gl.getQueryParameter(q0, gl.QUERY_RESULT) / 1e6); if (gpu.length > 60) gpu.shift(); } gl.deleteQuery(q0); q0 = null; } }
  function loop(t) { if (!alive) return; raf = requestAnimationFrame(loop); const ms = t - last; last = t; if (ms > 0 && ms < 1000) { X.cost.push(ms); if (X.cost.length > 120) X.cost.shift(); } const c0 = performance.now(); step(Math.min(0.05, Math.max(0.001, ms / 1000))); X.cpu = lerp(X.cpu ?? 3, performance.now() - c0, 0.05); render(); eT += ms; if (eT > 60) { eT = 0; emit(); } }
  const ro = new ResizeObserver(size); ro.observe(canvas); size(); enter(0, true); settle();
  return {
    start: () => { last = performance.now(); raf = requestAnimationFrame(loop); }, stop: () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); R.dispose(); R.forceContextLoss(); },
    /** abs = 손가락(터치) — 닿은 자리로 바로 간다 */ down(nx, ny, abs) { if (X.demo) { X.demo = null; end(); } if (abs) { PT.n = [nx, ny]; setTarget(pick(nx, ny)); } else slide(nx, ny); begin(); }, move(nx, ny) { if (X.demo) PT.n = [nx, ny]; else slide(nx, ny); X.idle = Math.min(X.idle, 0.9 + (X.idle > 0.9 ? X.idle - 0.9 : 0)); }, up: end, /** 마우스 빠르기 */ reach: (v) => { PT.reach = v; }, /** 포인터가 화면을 떠났다 돌아왔다 — 뛴 거리는 버린다 */ leave: () => { PT.n = null; },
    tilt: (d) => { turnTilt(X.tilt + d); X.idle = 0; emit(); }, setTilt: (v) => { turnTilt(v); emit(); }, /** 회 한 점의 두께(cm) — 다음 점부터 */ thick: (v) => { act2.A.thick = clamp(v, 0.2, 1.2); X.idle = 0; emit(); }, view: (v) => { X.view = v; C.yaw = C.pit = 0; C.dist = 1; emit(); }, orbit, zoom, demo, jump, second, reset: () => jump('head1'), ghost: (v) => { X.ghostOn = v; }, /** 준비물이 다 있나 */ kit: (v) => { if (X.kit !== v) { X.kit = v; act2.relay(); } }, mute: snd.mute, shake: (v) => { X.shakeOn = v; },
    ratio: (r) => { R.setPixelRatio(r); size(); }, meter: () => { const s = [...X.cost].sort((a, b) => a - b), g = [...gpu].sort((a, b) => a - b); return { ms: s[s.length >> 1] ?? 0, p95: s[Math.floor(s.length * 0.95)] ?? 0, gpu: g.length ? g[g.length >> 1] : null, cpu: X.cpu ?? 0, w: canvas.width, h: canvas.height, tri: R.info.render.triangles }; },
    fish: fishKey(), /** 검사용 */ dev: { STAGES, enter, X, K, S, body, step, render, stage, progress, result, settle, begin, end, setTarget, path, cam, C, scene, lh, rh, knife, fish, edge, L, sL, sR, PINCH, THREE, fill, act2 },
  };
}
