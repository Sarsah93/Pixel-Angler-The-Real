/**
 * @file filletAct.mjs
 * @description 415(6) 손질 3D 뒷막 — 떠낸 한 면을 등살 · 지아이 줄 · 뱃살로 가르고, 등살의 껍질을 벗겨 회를 떠 접시에 담는다.
 * 순서와 손 자리는 실제 손질 영상을 보고 맞췄다(영상은 저장소에 없다):
 *   등살 가르기(왼손은 등살 위 · 지아이 줄 바로 위를 긋는다) → 등살을 머리 쪽부터 들고 꼬리까지 가른다 → 돌려 놓고 지아이 줄을 떼어 낸다
 *   → 꼬리 끝에 칼집을 내 손잡이를 만든다 → 칼을 껍질에 눕혀 밀고 왼손은 껍질을 당긴다 → 뒤집어 눕히고 비스듬히 저며 접시 테두리부터 돌려 담는다.
 * 엔진(butcher3d)은 이 막의 단계에서 칼길 · 칼 자세 · 왼손 · 부딪힘 · 카메라를 여기에 묻는다.
 */
import { yTop, yBot, spineY, surfZ, cavZ, cavTop, cavBot, clamp, lerp, smooth } from './fishAnatomy.mjs';
import { HEAD_LINE } from './fishBody.mjs';
import { createFleshMaterial, createPiece, curl, thick, wall, CX, CY, HIDE } from './fleshPiece.mjs';

export const FILLET_STAGES = [
  { id: 'rib', ch: 4, name: '갈빗대 떼기', cue: '갈빗대 밑으로 칼을 눕혀 저미기' }, { id: 'film', ch: 4, name: '막 걷기', cue: '배 쪽에 남은 막을 얇게' },
  { id: 'loin', ch: 5, name: '등살 가르기', cue: '지아이 줄 위를 따라 긋기' }, { id: 'tear', ch: 5, name: '등살 떼기', cue: '등살을 들고 꼬리까지' }, { id: 'pin', ch: 5, name: '지아이 떼기', cue: '남은 지아이 줄을 가늘게' },
  { id: 'grip', ch: 6, name: '꼬리 손잡이', cue: '꼬리 끝을 껍질까지만' }, { id: 'skin', ch: 6, name: '껍질 벗기기', cue: '칼을 눕혀 밀고, 껍질은 당기고' }, { id: 'slice', ch: 7, name: '회 뜨기', cue: '비스듬히 눕혀 길게 당기기' }];
const X1 = 28.1, /** 등살을 들기 시작하는 자리 */ X_TEAR = 22.5, /** 꼬리 손잡이 칼집 */ XG = 25.2, PIN = 0.55, NC = 96, X0 = 9, SLICES = 17, S0 = 10.9, THIN = 0.36;
const yA = (x) => spineY(x) + PIN, yB = (x) => spineY(x) - PIN, neckX = (y) => HEAD_LINE(y) + 0.25, colX = (i) => lerp(X0, X1, i / (NC - 1)), col = (x) => clamp((x - X0) / (X1 - X0)) * (NC - 1);
/** 저미는 각 — 휠을 굴려 눕힐수록 도마와 나란하다 */
const sliceAng = (tilt) => clamp(62 - tilt * 1.7, 20, 66) * Math.PI / 180;
export const IDEAL = { rib: 10, film: 10, skin: 5, slice: 15 };
// ── 갈빗대 자리 ── 뱃속이던 데(cC ± cH)를 갈빗대와 막이 덮고 있다. 날은 곧으므로 앞선도 곧은 줄이다 — s 0 = 등뼈 쪽 갈빗대 뿌리 · 1 = 뱃살 끝
const X_RIB = 17.45, FILM0 = 0.4, FILM_T = 0.045, NS = 48, front = (x, s) => { const u = (x - 10) / 8.7; return lerp(lerp(2.35, -3.05, u), -4.68, s); }, sAt = (x, y) => { const t = front(x, 0); return (t - y) / (t + 4.68); };

export function createFilletAct(THREE, scene, bodyU, X, K, snd) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), mat = createFleshMaterial(THREE, bodyU), m4 = new THREE.Matrix4(), t1 = V(), t2 = V(), t3 = V(), inv = new THREE.Matrix4();
  const bandRest = (lo, hi, x1, T) => (u, v, w) => { const y0 = lerp(lo(11.5), hi(11.5), v), x = lerp(neckX(y0), x1, u), y = lerp(lo(x), hi(x), v); return [x, y, w * T(x, y)]; }, top = (x) => yTop(x) - 0.05, bot = (x) => yBot(x) + 0.05, bare = (x, y) => Math.max(0.01, thick(x, y) - HIDE);
  let plane = { s: S0, cot: 1.38 };
  const P = {
    loin: createPiece(THREE, mat, { nu: 70, rest: bandRest(yA, top, X1, thick), tag: (f) => (f === 'bot' ? 1 : 0) }),
    strip: createPiece(THREE, mat, { nu: 60, nv: 6, rest: bandRest(yB, yA, X1, thick), tag: (f) => (f === 'bot' ? 1 : 0) }),
    // 등살을 껍질과 살로 나눈 것 — 살 · 손잡이에 남는 꼬리 끝 살 · 껍질
    meat: createPiece(THREE, mat, { nu: 70, lo: HIDE, rest: bandRest(yA, top, XG, bare) }),
    stub: createPiece(THREE, mat, { nu: 8, nv: 6, lo: HIDE, rest: (u, v, w) => { const x = lerp(XG, X1, u), y = lerp(yA(x), top(x), v); return [x, y, w * bare(x, y)]; } }),
    hide: createPiece(THREE, mat, { nu: 90, nv: 8, rest: bandRest(yA, top, X1, () => HIDE), tag: (f, x) => (f === 'bot' ? 1 : f === 'top' ? 2 + 0.99 * left[Math.round(col(x))] : 0) }),
    block: createPiece(THREE, mat, { nu: 60, up: 1, lo: HIDE, rest: (u, v, w) => slab(plane, null, u, v, w) }),
  };
  /** 날이 서서 살을 파고든 깊이(앞선 자리마다) — 그만큼 뱃살이 갈빗대에 붙어 나간다 */
  const dug = new Float32Array(NS), dig = (x, y) => { const u = clamp(sAt(x, y)) * (NS - 1), i = Math.min(NS - 2, u | 0); return cavZ(x, y) > 0 ? lerp(dug[i], dug[i + 1], u - i) : 0; }, bed = (x, y) => thick(x, y) - dig(x, y), filmT = (x, y) => (cavZ(x, y) > 0 ? FILM_T * smooth(FILM0 - 0.04, FILM0 + 0.06, sAt(x, y)) : 0);
  const ribRest = (lo, hi) => (u, v, w) => { const y0 = lerp(cavBot(11.5), cavTop(11.5), v), x = lerp(neckX(y0), X_RIB, u), y = lerp(cavBot(x) + 0.03, cavTop(x) - 0.03, v); return [x, y, lerp(lo(x, y), hi(x, y), w)]; };
  P.belly = createPiece(THREE, mat, { nu: 100, nv: 44, rest: bandRest(bot, yB, X1, bed), tag: (f) => (f === 'bot' ? 1 : 0) });
  P.film = createPiece(THREE, mat, { nu: 40, nv: 30, rest: ribRest(bed, (x, y) => bed(x, y) + filmT(x, y)), tag: () => 5 });
  P.rib = createPiece(THREE, mat, { nu: 44, nv: 34, rest: ribRest((x, y) => bed(x, y) + filmT(x, y), (x, y) => wall(x, y) + 0.004), tag: (f) => (f === 'top' ? 4 : 0) });
  /** 둘째 장은 거울로 비춘 모양이다(−1) — 앞뒤(등 · 배)가 바뀌어 놓인다. flip = 앞에서 잰 자리를 그 장의 y로(한 번 더 하면 제자리) */
  let M = 1; const flip = (x, y) => (M > 0 ? y : yA(x) + top(x) - y);
  const kept = [], slices = [], left = new Float32Array(NC), dep = { A: new Float32Array(NC), B: new Float32Array(NC) }, base = new Float32Array(NC);
  const group = new THREE.Group(); scene.add(group); for (const k in P) group.add(P[k].group);
  // 떠낸 필렛 두 장 — 갈빗대까지 붙은 채 기다린다. 둘째 장은 거울로 비춘 모양이다
  const W = [0, 1].map((k) => { const o = createPiece(THREE, mat, { nu: 90, nv: 56, rest: bandRest(bot, top, X1, wall), tag: (f) => (f === 'top' ? 4 : f === 'bot' ? 1 : 0) }); o.shape(); if (k) o.group.scale.y = -1; o.group.visible = false; group.add(o.group); return o; });
  // 접시 — 검은 도자기에 금테
  const plate = new THREE.Group(), dish = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.28], [8.4, 0.3], [9.3, 0.5], [9.6, 0.56], [9.62, 0.44], [9.0, 0.16], [6, 0.02], [0, 0.02]].map(([x, y]) => new THREE.Vector2(x, y)), 96), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x26282b).convertSRGBToLinear(), roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide })), rim = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.05, 8, 120), new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.4 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.52; dish.castShadow = dish.receiveShadow = true; plate.add(dish, rim); group.add(plate); const PLATE = V(-10.5, 0, -7.6); plate.position.copy(PLATE);

  // ── 상태 ──
  const A = { on: false, id: '', gap: 0, lift: 0, xf: X_TEAR, xs: XG, ang: 0, grip: 0, tear: 0, torn: 0, n: 0, w: 0, /** 갈빗대를 저며 온 앞선(0 ~ 1) · 들어 올린 몫 · 칼에 눌린 몫 */ s: 0, fold: 0, press: 0, y0: null, carry: null, tw: [], cos: 1 };
  /** 놓는 자리 — flesh = 살이 위(꼬리 왼쪽 'L' · 오른쪽 'R') · skin = 껍질 쪽이 위(꼬리 오른쪽) */
  const pose = (x, y, z, face, slant = 0.4) => { const c = Math.cos(slant), s = Math.sin(slant), ex = face === 'L' ? V(-c, 0, -s) : V(c, 0, s), ez = face === 'S' ? V(0, 1, 0) : V(0, -1, 0), ey = V().crossVectors(ez, ex); return { p: V(x, y, z), q: new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(ex, ey, ez)) }; };
  const AT = { start: pose(0.5, 0, 2, 'L'), /** 꼬리는 왼쪽 멀리 · 배는 왼쪽 앞 — 자루가 도마 앞으로 빠져 손이 들어갈 데가 난다 */ rib: pose(-2.6, 0, 7.6, 'L', 1.2), pin: pose(0.5, 0, 2.6, 'R'), loinPark: pose(-7, 0, -9.4, 'L', 0.06), bellyPark: pose(11, 0, -9.5, 'R', -0.06), peel: pose(1, 0, 10.4, 'L', 0.12), slice: pose(3.5, 0, 9.2, 'S', 0.2), ribM: pose(0.5, 0, 3.2, 'L', 0.2), pinM: pose(0.5, 0, 2.6, 'L'), /** 뒤집힌 살 — 껍질 쪽이 위로 온다 */ flip: pose(3.5, 2.1, 9.2, 'S', 0.2), off: pose(-40, 8, 24, 'L', 0.1), offNear: pose(-34, 7, 26, 'R', 0.2), offNearM: pose(-36, 7, 24, 'L', 0.1), offRib: pose(-36, 8, 24, 'L', 1.1) };
  const put = (o, a) => { o.group.position.copy(a.p); o.group.quaternion.copy(a.q); }, spot = (k) => (M < 0 && AT[k + 'M']) || AT[k];
  /** 조각을 옮긴다(호를 그리며) */
  const move = (list, to, dur, arc = 3, delay = 0) => { for (const o of list) A.tw.push({ o, from: null, to, t: -delay, dur, arc }); };

  // ── 휨 ──
  const at = (a, x) => { const u = col(x), i = Math.min(NC - 2, u | 0); return lerp(a[i], a[i + 1], u - i); };
  /** 칼집이 벌어진 폭 — 깊을수록 · 왼손이 당길수록 */
  const open = (d, x, pull) => (0.06 + 0.16 * pull) * smooth(0.05, 1, at(d, x) / Math.max(0.3, thick(x, d === dep.A ? yA(x) + 0.05 : yB(x) - 0.05)));
  const lean = (h) => 0.35 + 0.65 * Math.min(1, h / 1.8);
  // ── 갈빗대 밑으로 든 날 ── 눕힌 날의 줄(front) · 높이 · 숙은 각을 한 군데서 정하고, 칼 · 눌린 살 · 들린 갈빗대가 함께 쓴다
  const bl = { s: 0, h: [0, 0], b: 0.3 }, hEdge = (x) => lerp(bl.h[0], bl.h[1], (x - 11.5) / 4);
  function layBlade(s, tilt = X.tilt) { bl.s = s; const H = (x) => bed(x, clamp(front(x, s), cavBot(x) + 0.02, cavTop(x))) + 0.02; bl.h[0] = H(11.5); bl.h[1] = Math.min(H(15.5), bl.h[0] + 0.05); let m = 0.1; for (let d = 0.4; d < 4.3; d += 0.3) m = Math.max(m, (thick(13.5, front(13.5, s) + d) - hEdge(13.5)) / d); /* 등살 어깨를 넘을 만큼 세운다 */ bl.b = clamp(Math.atan(m) * 0.66, 0.17, 0.62) + clamp(tilt - IDEAL.rib, -9, 14) * 0.012; return bl; }
  /** 뱃살은 우묵하고 날은 곧다 — 날이 지나는 자리의 살은 날 높이로 펴진다. 앞선에서 멀어질수록 제 높이로 돌아간다 */
  const level = (x, y) => { const f = front(x, bl.s), t = cavTop(x), y0 = clamp(f, cavBot(x), t), d = y0 - y; return d > 1.8 ? 0 : (hEdge(x) - 0.01 - bed(x, y0)) * smooth(1.8, 0, d) * smooth(0.5, 0, f - t) * smooth(18.4, 17, x) * A.press; };
  /** 칼등 밑에 깔린 살은 눌린다 */
  const squash = (p) => { if (A.press < 0.01) return; const d = p[1] - front(p[0], bl.s); if (d < 0) { p[2] *= 1 + level(p[0], p[1]) / Math.max(0.2, bed(p[0], p[1])); return; } if (d > 6) return; const T = thick(p[0], p[1]), lim = hEdge(p[0]) + Math.min(d, 4.5) * Math.tan(bl.b) - 0.07; if (T > lim) p[2] *= 1 - (1 - lim / T) * A.press * smooth(6, 4.5, d) * smooth(19.4, 17.4, p[0]); };
  /** 저며진 갈빗대 — 날 위에 얹혔다가 왼손이 배 쪽으로 넘긴다. 줄(x)마다 앞선에서 뿌리까지 굽은 길을 셈해 둔다 */
  const NF = 24, MF = 40, fY = new Float32Array(NF * MF), fH = new Float32Array(NF * MF), fA = new Float32Array(NF * MF), fx = (i) => lerp(9.6, X_RIB, i / (NF - 1));
  function layFlap(s) { const thin = A.id === 'film' && A.press > 0.3;
    for (let i = 0; i < NF; i++) { const x = fx(i), y0 = clamp(front(x, s), cavBot(x), cavTop(x)), y1 = cavTop(x), dy = Math.max(1e-4, (y1 - y0) / (MF - 1)); let Y = y0, H = bed(x, y0) + level(x, y0), d = 0;
      for (let j = 0; j < MF; j++) { const y = y0 + dy * j, phi = Math.atan2(bed(x, Math.min(y1, y + 0.06)) - bed(x, Math.max(y0, y - 0.06)), 0.12), k = smooth(0, 1.1, d), a = Math.max(d > 0.1 ? bl.b + 0.05 : 0, /* 얇은 막은 날의 어깨까지 타고 오른다 */ thin && d < 0.9 ? bl.b + 0.24 : 0, lerp(phi, bl.b + 0.06 + A.fold * smooth(0, 1.9, d), k * Math.max(A.press, Math.min(1, A.fold * 2)))), o = i * MF + j; fY[o] = Y; fH[o] = H; fA[o] = a; const ds = dy / Math.max(0.25, Math.cos(phi)); d += ds; Y += Math.cos(a) * ds; H += Math.sin(a) * ds; } }
  }
  const flap = (p) => { const [x, y, h] = p, y0 = clamp(front(x, A.s), cavBot(x), cavTop(x)); if (y <= y0 || A.s <= 0) { p[2] += level(x, y); return; } const u = clamp((x - 9.6) / (X_RIB - 9.6)) * (NF - 1), i = Math.min(NF - 2, u | 0), v = clamp((y - y0) / Math.max(1e-4, cavTop(x) - y0)) * (MF - 1), j = Math.min(MF - 2, v | 0), R = (F) => lerp(lerp(F[i * MF + j], F[i * MF + j + 1], v - j), lerp(F[i * MF + MF + j], F[i * MF + MF + j + 1], v - j), u - i), a = R(fA), off = h - bed(x, y); p[1] = R(fY) - Math.sin(a) * off; p[2] = R(fH) + Math.cos(a) * off; };
  const paring = () => A.id === 'rib' || A.id === 'film';
  P.rib.bend = (p) => { if (A.id === 'rib') flap(p); }; P.film.bend = (p) => { if (A.id === 'film') flap(p); };
  P.loin.bend = (p) => { if (paring()) return squash(p); if (A.id === 'loin' || A.id === 'tear') p[1] += open(dep.A, p[0], A.gap) * lean(p[2]); curl(p, A.xf, -1, A.lift, 3.6); };
  P.strip.bend = (p) => { if (paring()) return squash(p); if (A.id === 'pin') p[1] += open(dep.B, p[0], A.gap) * lean(p[2]) * 1.4; curl(p, 23, -1, A.off ?? 0, 5); };
  P.belly.bend = (p) => { if (paring()) return squash(p); if (A.id === 'pin') p[1] -= open(dep.B, p[0], A.gap) * lean(p[2]); };
  /** 벗겨진 살 — 날 위에 얹혀 타고 넘고, 힘이 빠진 만큼 조금 오그라든다 */
  const shrink = (x) => A.xs + (x - A.xs) * (1 - 0.14 * smooth(0, 7, x - A.xs) * A.cos), over = (d) => (d <= 0 ? 0 : d < 4.4 ? Math.min(d * 2, 0.17) + d * Math.sin(A.ang) : (0.17 + 4.4 * Math.sin(A.ang)) * Math.exp(-(d - 4.4) / 1.1));
  P.meat.bend = (p) => { const d = p[0] - A.xs; p[2] += HIDE; if (A.id === 'grip') { p[0] -= 0.12 * A.grip * smooth(XG - 1, XG, p[0]) * lean(p[2]); return; } if (d > 0) { p[0] = shrink(p[0]); p[2] += over(d) * A.blade; } };
  /** 껍질 — 날 밑을 지나 살 끝에서 들려 왼손까지 팽팽하다 */
  const pull = (p) => { const e = shrink(XG) + 0.1, len = X1 - e; curl(p, e, 1, Math.asin(Math.min(0.8, 3 / len)) * A.taut, 1.3); };
  P.hide.bend = (p) => { if (A.id === 'skin') pull(p); }; P.stub.bend = (p) => { p[2] += HIDE; if (A.id === 'skin') pull(p); };
  A.blade = 1; A.taut = 0;
  // ── 회 — 비스듬한 두 면 사이의 살 ──
  /** 면 = 도마에서 s, 높이마다 cot만큼 꼬리 쪽으로 눕는다 */
  const onPlane = (pl, y, w) => { let x = Math.max(pl.s, neckX(y)); for (let k = 0; k < 4; k++) x = clamp(pl.s + w * bare(x, y) * pl.cot, neckX(y), XG); return x; };
  function slab(a, b, u, v, w) { const g = (x) => lerp(yA(x), top(x), v); let y = g(a.s + 1.6), xa = onPlane(a, y, w); y = g(xa); xa = onPlane(a, y, w); let xb = XG; if (b) { xb = onPlane(b, g(b.s + 1.6), w); xb = onPlane(b, g(xb), w); } const x = lerp(xa, xb, u); y = g(x); return [x, y, w * bare(x, y)]; }
  /** 접시 위 자리 — 테두리부터 조금씩 겹쳐 돌려 담는다 */
  function onDish(i, a, c) {
    const f = 1.05 - i / SLICES * Math.PI * 2, rad = V(Math.cos(f), 0, Math.sin(f)), tan = V().crossVectors(rad, UP), n = UP.clone(), lay = new THREE.Quaternion().setFromAxisAngle(rad, 0.13), L = new THREE.Matrix4().makeBasis(V(Math.cos(a), 0, Math.sin(a)), V(0, 1, 0), V(-Math.sin(a), 0, Math.cos(a))).transpose();
    const q = new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(tan, rad, n).multiply(L)).premultiply(lay); return { q, p: PLATE.clone().addScaledVector(rad, M < 0 ? 3.5 : 6.7).add(V(0, M < 0 ? 0.95 : 0.68, 0)).sub(c.clone().applyQuaternion(q)) };
  }
  function newSlice(a, b, ang) {
    const o = createPiece(THREE, mat, { nu: 2, nv: 12, up: 1, lo: HIDE, rest: (u, v, w) => slab(a, b, u, v, w) }); o.shape(); o.ang = ang; o.a = a; o.b = b; put(o, AT.slice); group.add(o.group);
    const m = slab(a, b, 0.5, 0.5, 0.5); o.c = V(m[0] - CX, M * (m[1] - CY), m[2]); o.group.scale.y = M; slices.push(o); return o;
  }

  // ── 드나들기 ──
  function clear() { A.prep = false; for (const o of slices) { group.remove(o.group); o.mesh.geometry.dispose(); } slices.length = 0; A.tw.length = 0; A.carry = null; A.n = 0; A.w = 0; plane = { s: S0, cot: 1.38 }; plate.visible = false; }
  /** 떠낸 장을 도마 한쪽으로 치운다 */
  const PARK = [pose(-17.5, 0, -12, 'R', -0.05), pose(25.5, 0, -11.2, 'R', 0.12)], parking = () => A.tw.some((w) => w.o === W[0] || w.o === W[1]);
  function park(k, land) { group.visible = true; for (const n in P) P[n].group.visible = false; plate.visible = false; W[k].group.visible = true; put(W[k], land ?? PARK[k]); if (land) move([W[k]], PARK[k], 0.8, 2.2, 0.45); group.updateMatrixWorld(true); }
  /** 둘째 장으로 — 첫 장의 회는 접시에 남긴다 */
  function second() { M = -1; kept.push(...slices.splice(0)); for (const o of kept) o.group.visible = false; for (const k in P) P[k].group.scale.y = -1; }
  function reset() { M = 1; for (const o of kept.splice(0)) { group.remove(o.group); o.mesh.geometry.dispose(); } for (const k in P) P[k].group.scale.y = 1; W.forEach((o) => { o.group.visible = false; }); clear(); A.on = false; A.id = ''; group.visible = false; left.fill(0); A.torn = 0; }
  /** 단계마다 도마에 놓인 조각과 자리 */
  const cutBoard = { loin: 'start', strip: 'start', belly: 'start' }, peelBoard = { meat: 'peel', stub: 'peel', hide: 'peel', belly: 'bellyPark' };
  const ribBoard = { ...cutBoard, film: 'start', rib: 'start' }, filmBoard = { loin: 'rib', strip: 'rib', belly: 'rib', film: 'rib' }, LAY = { rib: ribBoard, film: filmBoard, loin: cutBoard, tear: cutBoard, pin: { loin: 'loinPark', strip: 'pin', belly: 'pin' }, grip: peelBoard, skin: peelBoard, slice: { block: 'slice', belly: 'bellyPark' }, done: { block: 'slice', belly: 'bellyPark' } };
  /** 단계 첫 모습 — 앞 단계의 끝 모습과 같다 */
  function enter(id, instant, land) {
    A.prep = false; A.on = !!LAY[id] && (id !== 'done' || A.n > 0); A.id = id; group.visible = A.on || W[0].group.visible; if (!A.on) return; A.gap = 0; A.y0 = null; A.w = 0; K.wait = false; K.y = 3;
    if (id === 'rib') { clear(); dug.fill(0); A.torn = 0; } if (id === 'rib' || id === 'film') { A.s = id === 'film' ? FILM0 : 0; A.fold = A.press = A.pin = 0; K.y = 0; layBlade(A.s); layFlap(A.s); }
    if (id === 'loin') { clear(); dep.A.fill(0); dep.B.fill(0); left.fill(0); A.torn = 0; }
    if (id === 'loin' || id === 'tear' || id === 'pin') { A.lift = 0; A.off = 0; A.xf = X_TEAR; K.x = id === 'pin' ? (M > 0 ? 10 : X1) : X_TEAR; }
    if (id === 'tear') dep.A.forEach((_, i) => { if (colX(i) < X_TEAR) dep.A[i] = 9; });
    if (id === 'pin') dep.B.fill(0);
    if (id === 'grip' || id === 'skin') { A.xs = K.x = XG; A.taut = 0; A.tear = 0; A.ang = 0; A.cos = 1; A.grip = id === 'skin' ? 1 : 0; A.blade = A.grip; left.fill(0); }
    if (id === 'slice') clear();
    plate.visible = !!LAY[id].block; const L = LAY[id]; for (const k in P) { P[k].group.visible = k in L; if (k in L) { put(P[k], spot(L[k])); P[k].shape(); } }
    W[0].group.visible = false; W[1].group.visible = M > 0; for (const o of kept) o.group.visible = !!LAY[id].block; if (instant) A.tw.length = 0; if (instant || id !== 'rib') put(W[1], PARK[1]);
    if (id === 'rib') { for (const k in ribBoard) put(P[k], spot('rib')); A.prep = !instant; if (A.prep && M < 0) { W[1].group.visible = true; put(W[1], PARK[1]); for (const k in ribBoard) P[k].group.visible = false; move([W[1]], spot('rib'), 0.95, 2, 0.35); } else if (A.prep) { // 세 장이 놓여 있다 — 둘째 장을 치우고 첫 장을 당겨 온다
      W[0].group.visible = true; put(W[0], PARK[0]); put(W[1], land); for (const k in ribBoard) P[k].group.visible = false; move([W[1]], PARK[1], 0.75, 1.6, 0.3); move([W[0]], AT.rib, 0.85, 1.8, 1.35); } }
  }
  /** 건너뛰기 — 그 단계를 마친 모습. 다음 단계의 enter가 자리를 다시 놓는다 */
  function fill(id) { if (id === 'slice') { enter('slice', true); while (A.n < SLICES) { const o = cutOne(sliceAng(IDEAL.slice)), d = onDish(A.n - 1, o.ang, o.c); o.group.position.copy(d.p); o.group.quaternion.copy(d.q); } P.block.shape(); } }
  function cutOne(ang) { const b = { s: plane.s + THIN / Math.sin(ang), cot: 1 / Math.tan(ang) }, o = newSlice(plane, b, ang); plane = b; A.n++; return o; }

  function progress() {
    const id = A.id, full = (d, y, x0, x1) => { let k = 0, n = 0; for (let i = 0; i < NC; i++) { const x = colX(i); if (x < x0 || x > x1) continue; k += clamp(d[i] / thick(x, y(x))); n++; } return k / n; };
    return id === 'rib' ? A.s : id === 'film' ? (A.s - FILM0) / (1 - FILM0) : id === 'loin' ? full(dep.A, yA, 11.4, X_TEAR) : id === 'tear' ? clamp((A.xf - X_TEAR) / (X1 - 0.2 - X_TEAR)) : id === 'pin' ? full(dep.B, yB, 11.6, X1 - 0.3) : id === 'grip' ? A.grip : id === 'skin' ? clamp((XG - A.xs) / (XG - 10.4)) : id === 'slice' ? (A.n + A.w * 0.9) / SLICES : 1;
  }
  const skinLeft = () => { let s = 0; for (let i = 0; i < NC; i++) { const x = colX(i); s += left[i] * 0.22 * (yTop(x) - yA(x)) * (X1 - X0) / NC; } return s * 1.05; };

  // ── 칼길 ──
  /** 단계마다 지금 다루는 살의 자리(포인터가 닿는 판) */
  const main = () => (paring() ? P.belly : A.id === 'loin' || A.id === 'tear' ? P.strip : A.id === 'pin' ? P.belly : A.id === 'slice' || A.id === 'done' ? P.block : P.meat);
  function pick(o, d) { const g = main().group, h = main().up * 1.1; g.updateMatrixWorld(true); inv.copy(g.matrixWorld).invert(); t1.copy(o).applyMatrix4(inv); t2.copy(d).add(o).applyMatrix4(inv).sub(t1); const t = (h - t1.z) / t2.z; const x = t1.x + t2.x * t + CX, y = t1.y + t2.y * t + CY; return { x, y: LAY[A.id].meat || LAY[A.id].block ? flip(clamp(x, 10, X1), y) : y }; }
  const rate = (v, max, dt) => clamp(v, -max * dt, max * dt), hush = () => snd.slice(0, 0, 0, 0);
  function begin() { base.set(A.id === 'pin' ? dep.B : dep.A); A.made = 0; K.wait = true; A.y0 = X.pt?.y ?? 4; A.s0 = A.s; }
  /** 줄을 따라 긋기 — dir = 당기는 쪽(+1 꼬리로). 그은 만큼 깊어지고 한 번에 1cm 남짓 들어간다 */
  function lineCut(dt, d, y, dir, x0, x1, all) {
    const tx = clamp(X.pt.x, x0, x1); if (K.wait) { K.x = tx; if (K.far > 0.8) return hush(); K.wait = false; snd.poke(); }
    const from = K.x, mv = rate(tx - K.x, (tx - K.x) * dir > 0 ? 24 : 34, dt); K.x += mv; const v = Math.abs(mv) / dt, on = mv * dir > 0; A.made += Math.abs(mv);
    if (on) for (let i = 0; i < NC; i++) { const x = colX(i); if (x < Math.min(from, K.x) - 0.3 || x > Math.max(from, K.x) + 0.3) continue; const T = thick(x, y(x)); d[i] = Math.max(d[i], all ? T : Math.min(T, base[i] + Math.min(1.05, 0.25 + 0.5 * A.made))); }
    K.depth = at(d, K.x); K.cut = on && v > 0.5 ? 1 : 0; snd.slice(v, base[Math.round(col(K.x))] < 0.1 ? 0.2 : 0, on ? 1 : 0.15, 0); if (K.cut && Math.random() < dt * 5) snd.spineTick(0.18);
  }
  /** 막 안 단계의 칼질. 끝나면 { t, fn } — 엔진이 그만큼 기다렸다 다음 단계로 간다 */
  function cut(dt) {
    const id = A.id, p = X.pt; if (!p) return null;
    if (id === 'rib' || id === 'film') return pare(dt, p);
    if (id === 'loin') { lineCut(dt, dep.A, yA, -1, 9.4, X_TEAR + 0.4); if (progress() > 0.985) { hush(); return { t: 0.45 }; } }
    else if (id === 'tear') {
      const tx = clamp(p.x, X_TEAR, X1 + 0.2); if (K.wait) { K.x = A.xf; if (K.far > 0.8) return hush(), null; K.wait = false; } const mv = clamp(tx - K.x, 0, 7 * dt); K.x += mv; A.xf = Math.max(A.xf, K.x); for (let i = 0; i < NC; i++) if (colX(i) < K.x + 0.1) dep.A[i] = 9; snd.slice(mv / dt * 2, 0, 1, 0); K.cut = mv > 0 ? 1 : 0;
      if (progress() > 0.985) { hush(); snd.lift(); move([P.loin], AT.loinPark, 0.9, 3, 0.2); move([P.belly, P.strip], spot('pin'), 0.75, 0.25, 1.45); let t = 0; return { t: 2.25, fn: (d) => { t += d; A.lift *= t > 0.5 ? 0.93 : 1; } }; }
    } else if (id === 'pin') { lineCut(dt, dep.B, yB, M, 9.4, X1); if (progress() > 0.985) { hush(); snd.lift(); move([P.strip], spot('offNear'), 0.8, 3, 0.3); move([P.belly], AT.bellyPark, 0.65, 0.25, 1.35); move([P.loin], AT.peel, 0.7, 0.25, 2.3); let t = 0; return { t: 3.05, fn: (d) => { t += d; A.off = 0.5 * smooth(0, 0.35, t); } }; } }
    else if (id === 'grip') {
      if (K.wait) { K.y = clamp(p.y, -2, 6); if (K.far > 0.8) return hush(), null; K.wait = false; snd.poke(); } const mv = rate(clamp(p.y, -2.5, 6) - K.y, 20, dt); K.y += mv; if (mv < 0) A.grip = Math.min(1, A.grip - mv * 0.13); snd.slice(Math.abs(mv) / dt, 0.1, mv < 0 ? 0.8 : 0.1, 0); K.cut = mv < 0 ? 1 : 0; if (A.grip >= 1) { hush(); return { t: 0.35 }; }
    } else if (id === 'skin') return peel(dt, p);
    else if (id === 'slice') return slice(dt, p);
    return null;
  }
  /** 갈빗대 저미기 — 등뼈 쪽 뿌리에서 뱃살 끝으로. 한 번에 다 가지 않고 서너 번에 나눠 민다. 너무 눕히면 갈빗대 위로 미끄러지고, 세우면 뱃살을 파고든다 */
  function pare(dt, p) {
    if (A.tw.length || A.prep) return hush(), null; if (K.wait) { A.y0 = p.y; if (K.far > 0.7) return hush(), null; K.wait = false; snd.poke(); }
    const want = Math.min(1, A.s0 + Math.min(0.36, Math.max(0, A.y0 - p.y) / 5.2)), t = X.tilt, slip = clamp((t - 2) / 3), steep = clamp((t - 15) / 8), mv = clamp(want - A.s, 0, 0.42 * dt) * slip, was = A.s; A.s += mv; A.saw = (A.saw ?? 0) + mv * 9 + (want > A.s ? (1 - slip) * dt * 4 : 0);
    if (steep > 0 && mv > 0) { for (let i = 0; i < NS; i++) { const u = i / (NS - 1); if (u >= was - 0.03 && u <= A.s + 0.03) dug[i] = Math.max(dug[i], steep * 0.24); } P.belly.shape(); P.film.shape(); P.rib.shape(); }
    snd.slice(mv / dt * 26, 0.12, 0.7, slip < 1 ? 0.6 : 0); K.cut = mv > 0 ? 1 : 0; if (slip < 0.6 && want > A.s && Math.random() < dt * 14) snd.ribTick(0.4); else if (K.cut && A.id === 'rib' && Math.random() < dt * 7) snd.ribTick(0.22);
    if (A.s < 0.995) return null; A.s = 1; hush(); snd.lift(); const o = A.id === 'rib' ? P.rib : P.film, last = A.id === 'film'; move([o], AT.offRib, 0.85, 4, 0.45); if (last) move([P.loin, P.strip, P.belly], AT.start, 0.7, 0.2, 1.75); let q = 0; return { t: last ? 2.6 : 1.5, fn: (d) => { q += d; A.press = Math.min(A.press, 1 - smooth(0, 0.3, q)); } };
  }
  /** 뱃살에서 갈빗대에 붙어 나간 살(g) */
  const ribLoss = () => { let s = 0; for (let x = 10; x < X_RIB; x += 0.3) for (let y = cavBot(x); y < cavTop(x); y += 0.2) s += dig(x, y) * 0.06; return s * 1.05; };
  /** 껍질 벗기기 — 너무 눕히면 살이 껍질에 남고, 세우면 껍질을 파고들어 끊긴다 */
  function peel(dt, p) {
    if (K.wait) { K.x = A.xs; if (K.far > 0.6) return hush(), null; K.wait = false; } const mv = clamp(K.x - clamp(p.x, 9.6, XG), 0, 7.5 * dt), t = Math.max(0, X.tilt); K.x -= mv; A.xs = Math.min(A.xs, K.x); A.saw = (A.saw ?? 0) + mv;
    const thin = clamp((2.5 - t) / 4), steep = clamp((t - 9) / 8); for (let i = 0; i < NC; i++) { const x = colX(i); if (x >= A.xs - 0.05 && x < A.xs + mv + 0.15) left[i] = Math.max(thin, 0.06); } if (mv > 0) P.hide.shape(); A.tear += steep * mv * 0.5;
    snd.slice(mv / dt * 2.4, 0.45, 0.5, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.tear >= 1) { A.tear = 0; A.torn++; snd.squish(); K.shake = 0.2; A.slip = 0.7; X.down = false; }
    if (A.xs <= 10.4) { hush(); snd.lift(); A.xs = 9; move([P.hide, P.stub], AT.off, 0.8, 3, 0.1); move([P.meat], AT.flip, 1.0, 6, 1.3); return { t: 2.4, fn: () => { A.blade = 0; } }; }
    return null;
  }
  /** 한 점 저미기 — 위에서 아래로 한 번에 길게 당긴다 */
  function slice(dt, p) {
    if (A.carry) return null; if (K.wait) { A.y0 = p.y; if (K.far > 0.9) return hush(), null; K.wait = false; snd.poke(); }
    if (!A.cur) { A.ang = sliceAng(X.tilt); const b = { s: plane.s + THIN / Math.sin(A.ang), cot: 1 / Math.tan(A.ang) }; A.cur = newSlice(plane, b, A.ang); plane = b; P.block.shape(); }
    const w = clamp((A.y0 - p.y) / 5.2), mv = clamp(w - A.w, 0, 2.6 * dt); A.w += mv; snd.slice(mv / dt * 10, 0, 0.9, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.w >= 0.985) { hush(); snd.portion(); A.w = 1; A.n++; const o = A.cur, d = onDish(A.n - 1, o.ang, o.c); A.carry = { o, t: 0, p0: o.group.position.clone(), q0: o.group.quaternion.clone(), c0: o.c.clone().applyQuaternion(o.group.quaternion).add(o.group.position), now: V(), ...d }; A.carry.now.copy(A.carry.c0); X.down = false; if (A.n >= SLICES) return { t: 1.5 }; }
    return null;
  }
  function slideAll(dt, hard) { if (X.bone > 0 && X.bone < 1 && !hard) return; /* 뼈부터 치운다 */ for (const w of A.tw) { w.t += dt; if (hard) w.t = w.dur; if (w.t < 0) continue; w.from ??= { p: w.o.group.position.clone(), q: w.o.group.quaternion.clone() }; const k = smooth(0, 1, w.t / w.dur); w.o.group.position.lerpVectors(w.from.p, w.to.p, k); w.o.group.position.y += Math.sin(k * Math.PI) * w.arc; w.o.group.quaternion.copy(w.from.q).slerp(w.to.q, k); if (w.t >= w.dur && !w.end) { w.end = 1; if (w.arc > 2 && Math.abs(w.to.p.x) < 25) snd.slap(); } } A.tw = A.tw.filter((w) => !w.end); }
  /** 매 틀 — 옮기고 휘고 다시 그린다 */
  function tick(dt, hard) {
    if (!A.on) { slideAll(dt, hard); group.updateMatrixWorld(true); return; } const e = hard ? 1 : Math.min(1, dt * 6), act = X.down && !X.busy;
    slideAll(dt, hard);
    if (A.prep) { if (A.tw.length) { group.updateMatrixWorld(true); return; } A.prep = false; W[M > 0 ? 0 : 1].group.visible = false; for (const k in ribBoard) P[k].group.visible = true; }
    if (paring()) { if (A.id === 'rib' && A.s > 0.6 && (!act || hard)) A.pin = 1; /* 손은 칼을 뺀 사이에 바꿔 잡는다 */ const pin = ribHeld(); A.fold += ((pin ? (M > 0 ? lerp(1.6, 2.3, clamp((A.s - 0.45) / 0.4)) : 1.3) : 0.12) - A.fold) * (hard ? 1 : Math.min(1, dt * 7)); /* 손끝으로 들춰 넘기고 나서 끝을 집는다 */ if (!X.busy) A.press += ((act && !K.wait || (A.s > 0 && K.near) ? 1 : 0) - A.press) * e; layBlade(A.s); layFlap(A.s); }
    if (A.id === 'loin' || A.id === 'pin') { A.gap += ((act ? 1 : 0.55) - A.gap) * e; }
    if (A.id === 'tear' && !X.busy) { A.gap += (1 - A.gap) * e; A.lift += (0.95 + 0.3 * smooth(X_TEAR, X1, A.xf) - A.lift) * (hard ? 1 : Math.min(1, dt * 3)); }
    if (A.id === 'skin') { A.slip = Math.max(0, (A.slip ?? 0) - dt); A.ang += (Math.max(0, X.tilt) * Math.PI / 180 - A.ang) * e; A.taut += ((A.slip > 0 ? 0.35 : 1) - A.taut) * e; }
    if (A.cur && !A.carry) { t3.set(0, 1, 0).applyQuaternion(AT.slice.q); const o = A.cur, lean_ = new THREE.Quaternion().setFromAxisAngle(t3, 0.16 * A.w ** 2), foot = V(o.a.s - CX, 0, 0).applyQuaternion(AT.slice.q); o.group.quaternion.copy(AT.slice.q).premultiply(lean_); o.group.position.copy(AT.slice.p).add(foot).sub(foot.clone().applyQuaternion(lean_)); }
    if (A.carry) { const c = A.carry; c.t = hard ? 1 : Math.min(1, c.t + dt / 0.85); const k = smooth(0.16, 0.9, c.t); c.o.group.position.lerpVectors(c.p0, c.p, k); c.o.group.quaternion.copy(c.q0).slerp(c.q, k);
      // 가운데를 축으로 — 멀리 있는 원점 때문에 크게 휘돌지 않게
      t1.copy(c.o.c).applyQuaternion(c.q0).add(c.p0); t2.copy(c.o.c).applyQuaternion(c.q).add(c.p); t1.lerp(t2, k); t1.y += Math.sin(k * Math.PI) * 4.2; c.now.copy(t1); c.o.group.position.copy(t1).sub(t2.copy(c.o.c).applyQuaternion(c.o.group.quaternion)); if (c.t >= 1) { A.carry = null; A.cur = null; A.w = 0; snd.slap(); } }
    for (const k in P) if (P[k].group.visible && k !== 'block') { if (hard || live(k)) P[k].place(); } group.updateMatrixWorld(true);
  }
  /** 이 틀에 모양이 바뀌는 조각인가 — 가만히 있는 살은 다시 셈하지 않는다 */
  const live = (k) => { const id = A.id; return paring() ? true : id === 'loin' ? true : id === 'tear' ? k === 'loin' : id === 'pin' ? k !== 'loin' || X.busy : id === 'grip' ? k === 'meat' && (X.down || X.busy) : id === 'skin' && k !== 'belly'; };

  // ── 칼 자세 ── at = { x, y, w } 칼길의 한 점 · act = 살에 닿았나
  const dirX = V(), dirY = V(), E = V(), Bx = V(), By = V(), Bz = V();
  const basis = (q, x, y) => { Bx.copy(x).normalize(); By.copy(y).addScaledVector(Bx, -y.dot(Bx)).normalize(); Bz.crossVectors(Bx, By); return q.setFromRotationMatrix(m4.makeBasis(Bx, By, Bz)); };
  function knife(pt, act, q, p, tilt = X.tilt) {
    if (X.busy && A.kp) { q.copy(A.kp.q); return p.copy(A.kp.p); } if (!X.busy) A.kp = null; // 끝난 칼은 비켜 난 자리에 멈춰 있다
    const r_ = aim(pt, act, q, p, tilt); if (X.busy) A.kp = { p: p.clone(), q: q.clone() }; return r_;
  }
  function aim(pt, act, q, p, tilt) {
    const id = A.id, g = main(), up = X.busy ? 1 : 0; dirX.set(1, 0, 0).applyQuaternion(g.group.quaternion); dirY.set(0, 1, 0).applyQuaternion(g.group.quaternion); /* dirY = 사람에게서 먼 쪽 · dirD = 등 쪽 */ const dirD = Bz.copy(dirY).multiplyScalar(M).clone();
    if (paring()) { // 날을 눕혀 갈빗대 밑으로 — 칼등은 등살 쪽, 자루는 머리 쪽 앞으로. 쉴 때는 자루 쪽으로 빼 둔다
      const s = pt.s ?? A.s; layBlade(s, tilt); const x = 17.5 - 0.9 * (0.5 + 0.5 * Math.sin((A.saw ?? 0) * 2.2)) * (act ? 1 : 0), out = act ? 0 : 7, a = P.belly.world(11.5, front(11.5, s), bl.h[0], t1, false).clone(), b = P.belly.world(15.5, front(15.5, s), bl.h[1], t2, false); E.copy(b).sub(a).normalize(); if (M < 0) { E.y -= 0.16 + 0.12 * s; E.normalize(); } /* 손등이 위로 오는 칼 — 자루 밑 손가락이 도마에 닿지 않게 든다 */ p.copy(a).addScaledVector(E, (x - 11.5)); p.addScaledVector(E, -out - 9 * up); p.y += act ? 0 : 1.2 + 2 * up; Bz.copy(dirD).multiplyScalar(Math.cos(bl.b)); Bz.y += Math.sin(bl.b); basis(q, E, t3.copy(Bz)); layBlade(A.s); return p;
    }
    if (id === 'loin' || id === 'tear' || id === 'pin') { // 칼끝을 숙여 줄을 따라 세운다
      const B = id === 'pin', y = B ? yB : yA, d = B ? dep.B : dep.A, s = B && M > 0 ? -1 : 1, x = id === 'tear' && A.lift < 0.7 && !X.busy ? 8.5 : clamp(pt.x, id === 'tear' ? A.xf : 9.2, X1 + 0.3) /* 왼손이 등살을 들어 올린 뒤에 밑으로 든다 */, slope = (y(x) - y(x - s * 7)) / (s * 7), T = thick(x, y(x)); g.world(x, y(x) + (B ? 0.03 : -0.03), act ? Math.max(0.02, T - Math.min(T, id === 'tear' ? T : at(d, x))) : T + (id === 'tear' ? 0.3 : 1.6), p, false); if (id !== 'loin') { p.x += 18 * up; p.y += 1.5 * up; } /* 오른쪽으로 뺀다 — 들면 살을 옮기는 왼손에 닿는다 */
      E.copy(dirX).addScaledVector(dirD, slope).multiplyScalar(s).normalize(); E.y = id === 'tear' ? -0.3 : -0.36; basis(q, E, UP); return p;
    }
    if (id === 'grip') { const y = act ? pt.y : clamp(pt.y, 0, 6), T = bare(XG, 1.4); g.world(XG + 0.02, flip(XG, y), act ? HIDE + T * (1 - A.grip) : T + 1.8, p, false); E.copy(dirY); E.y = -0.12; basis(q, E, UP); p.addScaledVector(Bx, 4.5); return p; }
    if (id === 'skin') { // 날을 껍질에 눕힌다 — 날은 머리 쪽, 칼등은 지나온 쪽
      const t = Math.max(0, tilt) * Math.PI / 180, x = act ? pt.x : Math.min(XG + 0.3, A.xs + 0.4); g.world(x, flip(clamp(x, 11, XG), yTop(clamp(x, 11, XG)) + 2.6 + (act ? 0.5 * Math.sin((A.saw ?? 0) * 3.2) : 0)), HIDE + 0.03 + (act ? 0 : 0.0), p, false); p.x += 13 * up; p.y += 6 * up; E.copy(dirX).multiplyScalar(Math.cos(t)); E.y = Math.sin(t); return basis(q, dirY, E), p; }
    // 저미기 — 날의 면이 자른 면과 같다. 자루 쪽 날에서 시작해 칼끝까지 길게 당긴다
    const a = sliceAng(tilt), w = pt.w ?? A.w, b = A.cur && !A.carry && act ? A.cur.b : { s: plane.s + THIN / Math.sin(a), cot: 1 / Math.tan(a) }, h = act ? 2.45 * (1 - w) + 0.03 : 3.1, yy = act ? lerp(17, 7.4, w) : 17.5; g.world(b.s + h * b.cot, flip(clamp(b.s, 11, XG), yy), h, p, false); E.copy(dirX).multiplyScalar(Math.cos(a)); E.y = Math.sin(a); p.y += 4 * up; dirY.y = -0.08; /* 자루를 조금 들어 손이 도마에 닿지 않게 */ return basis(q, dirY, E), p;
  }
  /** 시범과 유령 칼이 따라가는 길 */
  function path(id, t) {
    const seg = (n, use) => ({ m: Math.floor(t / n), u: clamp((t % n) / (n * use)), n });
    if (id === 'rib' || id === 'film') { const { m, u, n } = seg(1.7, 0.74), s0 = id === 'film' ? FILM0 : 0, k = id === 'film' ? 0.33 : 0.35, s = Math.min(1, s0 + k * (m % 3 + smooth(0, 1, u))); return { x: 14, y: 2 - 5.6 * smooth(0, 1, u) * k, s: X.demo ? undefined : s, down: u < 1, tilt: IDEAL.rib, len: X.demo ? n : n * (id === 'film' ? 2 : 3) }; }
    if (id === 'loin') { const { u, n } = seg(1.7, 0.78); return { x: lerp(X_TEAR + 0.3, 9.4, u), y: 2, down: u < 1, tilt: 0, len: n }; }
    if (id === 'tear') { const { u, n } = seg(2.4, 0.95); return { x: lerp(X_TEAR, X1 + 0.3, u), y: 1, down: u < 1, tilt: 0, len: n }; }
    if (id === 'pin') { const { u, n } = seg(1.7, 0.78); return { x: M > 0 ? lerp(9.6, X1, u) : lerp(X1, 9.6, u), y: 1, down: u < 1, tilt: 0, len: n }; }
    if (id === 'grip') { const { u, n } = seg(0.95, 0.75); return { x: XG, y: lerp(4.5, -0.5, u), down: u < 1, tilt: 0, len: n }; }
    if (id === 'skin') { const { u, n } = seg(5, 0.97); return { x: lerp(XG, 9.6, u), y: 3, down: u < 1, tilt: IDEAL.skin, len: n }; }
    if (id === 'slice') { const { u, n } = seg(1.75, 0.5); return { x: 14, y: lerp(5, -0.6, u), w: u, down: u < 1, tilt: IDEAL.slice, len: n }; }
    return null;
  }

  // ── 왼손 ── 돌려주는 것: mode(hold · pinch · tips · rest) · p · y · z(손목 자리 · 손가락 방향 · 손등) · wall(날의 어느 쪽에 있나) · tips
  const tips = [V(), V(), V()], key = [V(), undefined, undefined, undefined, V()], edgeOf = { o: V(), inw: V(), n: V(), half: 0.4 };
  /** 가까운 옆끝(혈합육 쪽)을 집는다 — 네 손가락은 밑(껍질 쪽), 엄지는 위. reach = 손가락이 뻗는 쪽(조각 자리) */
  function pinchSide(w3, reach) { w3(0, 0, edgeOf.o); w3(...reach, edgeOf.inw).sub(edgeOf.o).normalize(); w3(0, 0, t1, 1); w3(0, 0, t2, -1); edgeOf.n.copy(t2).sub(t1); edgeOf.half = edgeOf.n.length() / 2; edgeOf.n.normalize(); return { mode: 'pinch', edge: edgeOf }; }
  /** 들린 등살의 앞쪽(사람 쪽) 끝을 엄지와 검지로만 집는다 — 손바닥을 돌려 엄지는 살 쪽, 검지는 껍질 쪽. 칼 쥔 손 위로 넘어가지 않는다 */
  function pinchLoin() { const x = 12.6, y = flip(x, yA(x) + (M > 0 ? 0.7 : 1)), a = P.loin.world(x, y, 0, t1), b = P.loin.world(x, y, thick(x, y), t2); t3.copy(b).sub(a).normalize(); key[1] = undefined; key[0].copy(a).addScaledVector(t3, -0.7); key[4].copy(b).addScaledVector(t3, 0.78); return pointPinch(a, b, t3, V(0.5, -0.3, -0.8)); }
  /** 엄지와 검지가 저절로 맞닿는 자리에 살 끝이 오도록 손목을 놓는다. n = 검지에서 엄지 쪽 · dir = 손가락이 뻗는 쪽 */
  function pointPinch(a, b, n, dir) { const z = n.clone(), d = dir.addScaledVector(z, -dir.dot(z)).normalize(), side = V().crossVectors(d, z); return { mode: 'tips', pose: 'key', tips: key, p: V().copy(a).add(b).multiplyScalar(0.5).addScaledVector(side, -3.45).addScaledVector(d, -8.7).addScaledVector(z, 5.4), y: d, z, wall: 0 }; }
  /** 좁은 끝은 엄지와 검지로 위아래를 쥐고 나머지는 말아 쥔다 — 꼬리 손잡이 · 지아이 줄 */
  function keyGrip(o, x, T) { key[1] = undefined; const y = o === P.strip ? spineY(x) : (yA(x) + top(x)) / 2, a = o.world(x, y, 0, t1, true), b = o.world(x, y, T, t2, true); t3.copy(b).sub(a).normalize(); key[4].copy(a).addScaledVector(t3, -0.8); key[0].copy(b).addScaledVector(t3, 0.68); const d = V(0.84, -0.34, -0.42); return { mode: 'tips', pose: 'key', tips: key, p: V(a.x - d.x * 14 - 0.6, a.y + 4.6, a.z - d.z * 14 - 1.6), y: d, z: V(0.3, 0.93, -0.2), wall: 0 }; }
  const keyHide = () => keyGrip(P.hide, X1 - 0.7, HIDE + bare(X1 - 0.7, yA(X1 - 0.7) + 0.6));
  /** 갈빗대 뿌리 끝을 집어 배 쪽으로 넘긴다 */
  const ribHeld = () => A.pin || X.busy, turned = () => ribHeld() && A.fold > (M > 0 ? 1.2 : 1);
  function pinchRib() {
    if (M < 0) { const o = A.id === 'film' ? P.film : P.rib, x = 13.2, y = (A.id === 'film' ? front(x, FILM0) : cavTop(x)) - 0.5, a = o.world(x, y, bed(x, y), t1), b = o.world(x, y, A.id === 'film' ? bed(x, y) + filmT(x, y) : wall(x, y), t2); t3.copy(b).sub(a).normalize(); key[1] = undefined; key[0].copy(a).addScaledVector(t3, -0.7); key[4].copy(b).addScaledVector(t3, 0.78); return pointPinch(a, b, t3, A.id === 'film' ? V(0.9, -0.3, -0.15) : V(0.72, -0.6, -0.1)); } // 둘째 장은 먼 쪽으로 넘어간다 — 왼쪽에서 엄지와 검지로
    const o = A.id === 'film' ? P.film : P.rib, x = 13.4, y1 = (A.id === 'film' ? front(x, FILM0) : cavTop(x)) - 0.1; return { ...pinchSide((dx, dy, v, f = 0) => { const y = y1 + dy; return o.world(x + dx, y, (bed(x + dx, y) + (A.id === 'film' ? bed(x + dx, y) + filmT(x + dx, y) : wall(x + dx, y))) / 2 + f * 0.09, v); }, [0, -1.3]), wall: M }; }
  /** 조각을 옮기는 손 — 손끝 셋으로 살 위를 눌러 도마 위를 민다 */
  function dragHand(o) { const [lo, hi] = W.includes(o) ? [bot, top] : BAND[o === P.belly ? 'belly' : o === P.meat ? 'meat' : 'loin'], x = 17, y = lerp(lo(x), hi(x), 0.5), T = thick(x, y); o.world(x, y, T / 2, t1); tips.forEach((t, i) => t.set(t1.x + (i - 1) * 0.3, t1.y + T / 2 + 0.72, t1.z + (1 - i) * 1.3)); const d = V(0.66, -0.36, -0.58); return { mode: 'tips', tips, p: V(t1.x - d.x * 17.6, tips[1].y + 7.8, t1.z - d.z * 17.6 - 1.2), y: d, z: V(0.35, 0.93, 0.05), wall: 0 }; }
  /** 머리 쪽 끝을 양옆에서 쥔 손 — 엄지는 가까운 옆, 검지 · 중지는 먼 옆. 살을 뒤집어도 손은 그대로다 */
  function spanGrip(o, x) { const T = bare(x, yA(x) + 1) / 2 + HIDE, a = o.world(x, flip(x, yA(x)), T, t1), b = o.world(x, flip(x, top(x)), T, t2); t3.copy(b).sub(a).normalize(); key[4].copy(a).addScaledVector(t3, -0.8); key[0].copy(b).addScaledVector(t3, 0.72); key[1] = tips[2].copy(key[0]).add(V(1.5, 0.2, 0)); const d = V(0.62, -0.42, -0.66); return { mode: 'tips', tips: key, p: V((a.x + b.x) / 2 - d.x * 15.6 - 0.8, a.y + 7.2, (a.z + b.z) / 2 - d.z * 15.6), y: d, z: V(0.3, 0.94, 0), wall: 0 }; }
  /** 갈빗대를 저미는 왼손 — 손끝으로 갈빗대를 가볍게 누르다가, 들춰 넘기고 나면 끝을 집는다 */
  function pareHand() { if (turned()) return pinchRib(); const x = 14.6, y = lerp(front(x, A.s), cavBot(x), 0.75), h = M > 0 ? holdOn(P.belly, x, y, V(0.8, -0.05, -0.6), 14.4, 1) : holdOn(P.belly, 14.5, cavBot(14.5) + 0.5, V(0.96, -0.14, 0.12), 16.5, -1); h.p.y += ribHeld() ? 3.5 : 0.4; return h; }
  /** 단계 사이 — 지금(또는 곧) 옮길 조각에 손이 가 있다. 살이 혼자 움직이지 않는다 */
  function moveHand() { const w = A.tw.find((k) => k.t > -0.35); if (!w) return paring() && A.s >= 1 && (A.id === 'film' ? P.film : P.rib).group.position.x > -20 ? pareHand() : rest; return w.o === P.rib || w.o === P.film ? pinchRib() : w.o === P.strip ? (M > 0 ? keyGrip(P.strip, 11.4, thick(11.4, spineY(11.4))) : keyGrip(P.strip, 27, thick(27, spineY(27)))) : w.o === P.hide ? (P.hide.group.position.x > -30 ? keyHide() : rest) : w.o === P.loin && A.id === 'tear' ? pinchLoin() : w.o === P.meat ? spanGrip(P.meat, 13) : dragHand(w.o); }
  const rest = { mode: 'rest', p: V(-24, 6, 17), y: V(0.35, -0.12, -0.92), z: UP };
  function holdOn(o, x, y, yv, back = 8.6, wall = 1) { o.world(x, y, thick(x, y), t1); return { mode: 'hold', p: V(t1.x - yv.x * back, t1.y + 1.5, t1.z - yv.z * back), y: yv, z: UP, wall }; }
  function hand() {
    const id = A.id;
    if (X.busy && id !== 'loin' && id !== 'grip' && id !== 'slice') return moveHand();
    if (paring()) return A.tw.length ? moveHand() : pareHand();
    if (M < 0 && (id === 'loin' || id === 'pin')) { const [hx, hy, a, b] = (id === 'pin' ? [18, 6.4, 0.6, 0.8] : [22.5, 4.2, 0.97, 0.2]); return holdOn(P.belly, hx, yB(hx) - hy, V(a, -0.05, b), 8.6, -1); }
    if (id === 'loin') return holdOn(P.loin, 18.5, yA(18.5) + 5, V(0.92, -0.05, 0.39), 8.6, -1);
    if (id === 'tear') return pinchLoin();
    if (id === 'pin') { const [hx, hy, a, b] = [18, 4, 0.8, 0.6]; return holdOn(P.belly, hx, yB(hx) - hy, V(a, -0.05, b), 8.6, -1); }
    if (id === 'grip') { [0, 1].forEach((i) => { P.stub.world(27.3, flip(27.3, yA(27.3) + 0.2 + i * 1.2), bare(27, 1), tips[i], true); tips[i].y += 0.75; }); const y = V(0.78, -0.52, -0.2); return { mode: 'tips', tips: tips.slice(0, 2), p: V(tips[1].x - y.x * 17.4, tips[1].y + 7.4, tips[1].z - y.z * 17.4 - 1), y, z: V(0.45, 0.9, 0.05), wall: 1 }; }
    if (id === 'skin') return keyHide();
    if (id === 'slice') {
      const c = A.carry; if (X.busy && !(c && c.t < 0.86)) return rest;
      const go = c && c.t < 0.86, pl = go ? c.o.a : A.cur && !c ? A.cur.a : plane, a = Math.atan(1 / pl.cot), h = 1.8, k = go ? smooth(0.1, 0.7, c.t) : 0;
      // 저민 살은 가볍게 얹은 손끝에 붙어 온다 — 손끝은 얹혀 있던 자리 그대로 살 가운데를 따라간다
      tips.forEach((t, i) => { const y = flip(clamp(pl.s, 11, XG), 2.5 + i * 1.3); P.block.world(pl.s + h * pl.cot, y, h, t, false); t2.set(-Math.sin(a), 0, Math.cos(a)).applyQuaternion(AT.slice.q); t.addScaledVector(t2, 1.05); if (go) { t.sub(c.c0); t.y = lerp(t.y, 0.95, k); t.x *= 1 - 0.3 * k; t.add(c.now); } });
      const y = V(lerp(0.76, 0.62, k), -0.36, lerp(-0.3, -0.62, k)); return { mode: 'tips', tips, p: V(tips[1].x - y.x * 17.6, tips[1].y + 7.8, tips[1].z - y.z * 17.6 - 1.5), y, z: V(0.35, 0.93, 0.05), wall: !go || c.t < 0.4 ? 1 : 0 };
    }
    return rest;
  }
  // ── 부딪힘 ── 손이 뚫지 않을 것: 놓인 살 · 접시(집은 살은 집은 손이 맞춘다)
  const BAND = { loin: [yA, top, X1], strip: [yB, yA, X1], belly: [bot, yB, X1], film: null, rib: null, meat: [yA, top, XG], block: [yA, top, XG] };
  function begin_() { A.solid = Object.keys(BAND).filter((k) => P[k].group.visible && !(k === 'loin' && A.id === 'tear') && !(k === 'meat' && X.busy) && !A.tw.some((w) => w.o === P[k])); A.solid = A.solid.filter((k) => BAND[k]); for (const k of A.solid) { P[k].inv = (P[k].inv ?? new THREE.Matrix4()).copy(P[k].group.matrixWorld).invert(); } }
  function dist(p) {
    let d = 9; for (const k of A.solid) { const o = P[k], [lo, hi, x1] = BAND[k]; t3.copy(p).applyMatrix4(o.inv); const x = t3.x + CX, y = t3.y + CY, h = o.up * t3.z, xc = clamp(x, 10, x1), a = lo(xc), b = hi(xc), yc = clamp(y, a, b), T = k === 'meat' ? bare(xc, yc) + HIDE + (A.id === 'skin' ? over(xc - A.xs) * A.blade : 0) : k === 'belly' && P.rib.group.visible && yc < front(xc, A.s) ? wall(xc, yc) : thick(xc, yc), face = k === 'block' ? (plane.s + h * plane.cot - x) / Math.hypot(1, plane.cot) : neckX(yc) - x;
      const dx = Math.max(face, x - x1), dy = Math.max(a - y, y - b), dh = h - T; d = Math.min(d, dx <= 0 && dy <= 0 ? Math.max(dh, dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dh, 0))); }
    if (plate.visible) { const r = Math.hypot(p.x - PLATE.x, p.z - PLATE.z) - 9.6, h = p.y - 0.55; d = Math.min(d, r > 0 || h > 0 ? Math.hypot(Math.max(r, 0), Math.max(h, 0)) : Math.max(r, h)); }
    return d;
  }
  /** 보는 자리 */
  function view(cT, lT, tip) {
    const id = A.id; if (id === 'slice') { cT.set(-1, tip ? 27 : 38, tip ? 26 : 27); lT.set(tip ? 1 : -1.5, 0.5, tip ? 5 : -0.2); return tip ? 30 : 33; } if (id === 'done') { cT.set(PLATE.x - 1, 30, 14); lT.set(PLATE.x, 0, PLATE.z + 0.6); return 32; }
    if (paring() && (A.prep || parking())) { cT.set(1.5, 47, 24); lT.set(1.5, 0.6, -2); return 36; } // 장을 치우고 당겨 오는 동안은 물러서서 도마 전체를 본다
    if (paring() && M < 0) { cT.set(tip ? 5 : 4, tip ? 21 : 33, tip ? 15 : 21); lT.set(tip ? 2 : 1.6, 0.6, 0.6); return tip ? 30 : 32; }
    if (paring()) { cT.set(tip ? 1 : 2, tip ? 20 : 30, tip ? 24.5 : 29.5); lT.set(tip ? 0.5 : 0.8, 0.6, tip ? 8.5 : 7.5); return tip ? 30 : 32; }
    if (id === 'grip' || id === 'skin') { const x = main().world(id === 'grip' ? XG : A.xs, 3, 0, t1, false).x; cT.set(lerp(-3, x, 0.35) + 1, tip ? 17 : 27, tip ? 25 : 33); lT.set(lerp(-1.5, x, tip ? 0.8 : 0.3), 1, 6); return tip ? 32 : 33; }
    cT.set(2, tip ? 20 : 29, tip ? 22 : 31); lT.set(tip ? K.pos.x : 0.8, id === 'tear' ? 2.6 : 1, 0.8); return 34;
  }
  reset(); return { A, P, on: () => A.on, enter, fill, reset, progress, pick, begin, cut, tick, knife, path, hand, dist, beginDist: begin_, view, skinLeft, ribLoss, park, parking, moveHand, second, mirrored: () => M < 0, W };
}
