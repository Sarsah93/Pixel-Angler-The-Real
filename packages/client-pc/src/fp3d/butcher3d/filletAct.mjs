/**
 * @file filletAct.mjs
 * @description 415(6) 손질 3D 뒷막 — 떠낸 한 면을 등살 · 지아이 줄 · 뱃살로 가르고, 등살의 껍질을 벗겨 회를 떠 접시에 담는다.
 * 손 자리는 힘으로 정한다 — 칼이 밀고 누르는 힘을 왼손이 어디서 어떻게 버티나(순서는 실제 손질을 따른다):
 *   등살 가르기(살은 도마에 둔 채, 남는 살을 편 손으로 눌러 버티고 꼬리부터 두세 번 긋는다) → 돌려 놓고 지아이 줄을 떼어 낸다
 *   → 꼬리 끝에 칼집을 내 손잡이를 만든다 → 칼을 껍질에 눕혀 밀고, 왼손은 칼등 뒤로 나온 껍질을 엄지와 검지로 집어 낮게 당긴다 → 뒤집어 눕히고 비스듬히 저며 접시 테두리부터 돌려 담는다.
 * 엔진(butcher3d)은 이 막의 단계에서 칼길 · 칼 자세 · 왼손 · 부딪힘 · 카메라를 여기에 묻는다.
 */
import { yTop, yBot, spineY, surfZ, cavZ, cavTop, cavBot, clamp, lerp, smooth, F, RX, RY, X_TAIL, X_VENT, onFish, refSpineY, refBot } from './fishAnatomy.mjs';
import { FISH, REF } from './fishSpec.mjs';
import { HEAD_LINE } from './fishBody.mjs';
import { BLADE, spineAt } from './knifeModel.mjs';
import { createGarnishAct, ROOM } from './garnishAct.mjs';
import { createFleshMaterial, createPiece, curl, thick, wall, CX, CY, HIDE } from './fleshPiece.mjs';

export const FILLET_STAGES = [
  { id: 'rib', ch: 4, name: '갈빗대 떼기', cue: '갈빗대 밑으로 칼을 눕혀 저미기' }, { id: 'film', ch: 4, name: '막 걷기', cue: '배 쪽에 남은 막을 얇게' },
  { id: 'loin', ch: 5, name: '등살 가르기', cue: '꼬리부터 두세 번 길게 긋기' }, { id: 'pin', ch: 5, name: '지아이 떼기', cue: '남은 지아이 줄을 가늘게' },
  { id: 'grip', ch: 6, name: '꼬리 손잡이', cue: '꼬리 끝을 껍질까지만' }, { id: 'skin', ch: 6, name: '껍질 벗기기', cue: '껍질은 왼쪽으로, 칼은 지그재그로' }, { id: 'slice', ch: 7, name: '회 뜨기', cue: '비스듬히 눕혀 길게 당기기' },
  /* 뱃살 — 등살과 같은 일을 한 번 더 한다. kin = 같은 일을 하는 등살의 단계 · part 1 = 뱃살 */ { id: 'gripV', kin: 'grip', part: 1, ch: 8, name: '뱃살 손잡이', cue: '꼬리 끝을 껍질까지만' }, { id: 'skinV', kin: 'skin', part: 1, ch: 8, name: '뱃살 껍질 벗기기', cue: '껍질은 왼쪽으로, 칼은 지그재그로' }, { id: 'sliceV', kin: 'slice', part: 1, ch: 9, name: '뱃살 회 뜨기', cue: '비스듬히 눕혀 길게 당기기' }];
/**
 * 기준 생선의 뒷막 치수(생선 자리 cm) — fishSpec에 fillet 묶음이 들어오면 그것을 쓴다.
 * x0 = 등살 줄의 머리 쪽 끝 · grip = 꼬리 손잡이 칼집 · rib = 갈빗대가 끝나는 자리 · pin = 지아이 줄의 반폭(등뼈에서 위아래)
 * sEnd = 회 뜨기가 끝나는 생선 x(첫 장은 꼬리 쪽으로 · 둘째 장은 돌려 놓아 머리 쪽으로 저며 간다) — 남는 끝은 쓰지 않는다
 * front = 눕힌 날의 앞선 — 갈빗대 뿌리 줄(x 두 점에서의 y)과 뱃살 끝의 y
 */
const REF_FILLET = FISH[REF].fillet;
/** 지금 생선의 값 — 생선 줄에 없으면 기준 생선 것을 제 몸으로 옮긴다 */
let X1, XG, PIN, X0, S_END, X_RIB, FX0, FX1, FY0, FY1, FEND, /** 자주 부르는 몸 자리(칼 · 휨 · 부딪힘) */ XA, XB, XF, XP, XD, XS, LV0, SQ0, SQ1;
onFish(() => {
  const f = F.fillet ?? {}, r = REF_FILLET, fr = f.front;
  X1 = X_TAIL; X0 = f.x0 ?? RX(r.x0); XG = f.grip ?? RX(r.grip); X_RIB = f.rib ?? RX(r.rib); PIN = f.pin ?? r.pin; S_END = f.sEnd ?? r.sEnd.map(RX);
  [FX0, FX1] = fr?.x ?? r.front.x.map(RX); [FY0, FY1] = fr?.y ?? r.front.y.map((y, i) => RY(r.front.x[i], y)); FEND = fr?.end ?? RY((r.front.x[0] + r.front.x[1]) / 2, r.front.end);
  XA = RX(11.5); XB = RX(15.5); XF = RX(9.6); XP = RX(11); XD = RX(10); XS = RX(23); LV0 = RX(17); SQ0 = RX(17.4); SQ1 = RX(19.4);
});
const HAND_W = 4, /** 손 가장자리와 지아이 줄(yB) 사이의 가장 좁은 틈 — 기준 생선의 등살 가르기 */ EDGE_MIN = 1.2, /** 손이 짚은 자리에서 손끝까지(몸 길이로) */ REACH = 8, NC = 96, /** 칼을 도마 위에서 비스듬히 튼 각 — 눕히기와 겹쳐 자른 면이 마름모꼴이 된다 */ YAW = 0.62, SY = Math.sin(YAW), CYAW = Math.cos(YAW);
const yA = (x) => spineY(x) + PIN, yB = (x) => spineY(x) - PIN,
  /**
   * 편 손이 짚는 y — 기준 생선에서 지아이 줄 아래(yB)로 n cm. 손바닥 반폭(HAND_W)은 사람 손이라 늘이지 않고,
   * 손 가장자리에서 칼길까지 · 뱃살에 얹힌 폭만 뱃살 띠(yB ~ 배 끝)의 몫으로 옮긴다 — 몸이 낮은 생선에서 손이 칼길을 덮지 않는다.
   * 다만 손 가장자리와 칼길 사이는 EDGE_MIN보다 좁히지 않는다 — 칼도 손도 사람 크기라, 띠가 좁아도 그 틈은 줄지 않는다.
   * 손의 방향은 팔이 정한다(생선 따라 돌지 않는다). 기준 생선은 칼길이 머리 쪽으로 올라가 손끝(REACH 앞)에서 멀어지는데, 칼길이 누운 생선은 그만큼 멀어지지 않는다 — 그 모자란 오름만큼 손을 내린다
   */
  palmY = (xr, n, reach = REACH) => { const x = RX(xr), b = yB(x), f = (b - yBot(x) - 0.05) / (refSpineY(xr) - REF_FILLET.pin - refBot(xr) - 0.05), a = RX(xr - 4), c = RX(xr + 4), flat = Math.max(0, (refSpineY(xr - 4) - refSpineY(xr + 4)) / 8 - (spineY(a) - spineY(c)) / (c - a)); return b - Math.max((n - HAND_W) * f, Math.min(n - HAND_W, EDGE_MIN)) - HAND_W - flat * reach; }, neckX = (y) => HEAD_LINE(y) + 0.25, colX = (i) => lerp(X0, X1, i / (NC - 1)), col = (x) => clamp((x - X0) / (X1 - X0)) * (NC - 1);
/** 저미는 각 — 휠을 굴려 눕힐수록 도마와 나란하다 */
const sliceAng = (tilt) => clamp(62 - tilt * 1.7, 20, 66) * Math.PI / 180;
export const IDEAL = { rib: 10, film: 10, skin: 5, slice: 15 };
// ── 갈빗대 자리 ── 뱃속이던 데(cC ± cH)를 갈빗대와 막이 덮고 있다. 날은 곧으므로 앞선도 곧은 줄이다 — s 0 = 등뼈 쪽 갈빗대 뿌리 · 1 = 뱃살 끝
const FILM0 = 0.4, FILM_T = 0.045, NS = 48, front = (x, s) => { const u = (x - FX0) / (FX1 - FX0); return lerp(lerp(FY0, FY1, u), FEND, s); }, sAt = (x, y) => { const t = front(x, 0); return (t - y) / (t - FEND); };

/** 사시미 접시의 반지름(cm) — 게임의 접시 아이템 소 · 중 · 대(`inv_plate_s` · `_m` · `_l`)와 짝이다 */
export const PLATE_SIZES = { s: 10.5, m: 12.4, l: 14.5 };
/** 회의 무게(g)로 고른 접시 — 게임의 한 접시 기준 무게(소 350 · 중 550)를 따른다 */
export const plateFor = (g) => (g <= 350 ? 's' : g <= 550 ? 'm' : 'l');

export function createFilletAct(THREE, scene, bodyU, X, K, snd, /** 접시 크기(PLATE_SIZES의 이름) */ plateId = 'm') {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), mat = createFleshMaterial(THREE, bodyU), m4 = new THREE.Matrix4(), t1 = V(), t2 = V(), t3 = V(), inv = new THREE.Matrix4();
  const bandRest = (lo, hi, x1, T, neck = neckX) => (u, v, w) => { const y0 = lerp(lo(XA), hi(XA), v), x = lerp(neck(y0), x1, u), y = lerp(lo(x), hi(x), v); return [x, y, w * T(x, y)]; }, top = (x) => yTop(x) - 0.05, bot = (x) => yBot(x) + 0.05, bare = (x, y) => Math.max(0.01, bThick(x, y) - HIDE), /** 회 뜰 살의 바깥 끝 — 종이처럼 얇은 가장자리는 껍질과 함께 다듬어 낸다 */ hem = (x, k = 1) => bTop(x) - 0.17 * k * (bTop(x) - bA(x));
  /**
   * 지금 껍질을 벗기고 회로 뜨는 살 — 0 등살 · 1 뱃살. 뱃살은 등뼈 줄(CY)에서 거울로 비춘 등살로 다룬다(y* = 2CY − y):
   * 띠의 안쪽 줄(bA) · 바깥 끝(bTop) · 몸 끝(bYTop) · 두께(bThick)만 바꿔 읽으면 등살의 손 · 칼 · 휨이 그대로 맞는다. 거울이라 놓이는 쪽(H)은 그 장(M)과 반대다
   */
  let B = 0, M = 1;
  const real = (y) => (B ? 2 * CY - y : y), H = () => (B ? -M : M), bA = (x) => (B ? 2 * CY - yB(x) : yA(x)), bTop = (x) => (B ? 2 * CY - bot(x) : top(x)), bYTop = (x) => (B ? 2 * CY - yBot(x) : yTop(x)), bThick = (x, y) => (B ? bed(x, 2 * CY - y) : thick(x, y)), neckV = (y) => neckX(real(y));
  /** 회의 자른 면 — 도마에서 s를 지나 비스듬히(tan) 눕는다(cot). a = 도마와 이루는 각 */
  const planeOf = (s, a) => ({ s, a, cot: 1 / (Math.tan(a) * CYAW), tan: Math.tan(YAW) }), WHOLE = planeOf(0, 0.7); let plane = WHOLE;
  const P = {
    loin: createPiece(THREE, mat, { nu: 70, rest: bandRest(yA, top, X1, thick), tag: (f) => (f === 'bot' ? 1 : 0) }),
    strip: createPiece(THREE, mat, { nu: 60, nv: 6, rest: bandRest(yB, yA, X1, thick), tag: (f) => (f === 'bot' ? 1 : 0) }),
    // 등살을 껍질과 살로 나눈 것 — 살 · 손잡이에 남는 꼬리 끝 살 · 껍질
    meat: createPiece(THREE, mat, { nu: 70, nv: 30 /* 뱃살은 뱃속 자리가 우묵하다 — 폭을 촘촘히 나눠야 가장자리가 톱니지지 않는다 */, lo: HIDE, real, rest: bandRest(bA, (x) => hem(x, A.trim), XG, bare, neckV) }),
    stub: createPiece(THREE, mat, { nu: 8, nv: 6, lo: HIDE, real, rest: (u, v, w) => { const x = lerp(XG, X1, u), y = lerp(bA(x), bTop(x), v); return [x, y, w * bare(x, y)]; } }),
    hide: createPiece(THREE, mat, { nu: 90, nv: 8, real, rest: bandRest(bA, bTop, X1, () => HIDE, neckV), tag: (f, x) => (f === 'bot' ? 1 : f === 'top' ? 2 + 0.99 * left[Math.round(col(x))] : 0) }),
    block: createPiece(THREE, mat, { nu: 60, up: 1, lo: HIDE, real, rest: (u, v, w) => slab(plane, null, u, v, w) }),
  };
  /** 날이 서서 살을 파고든 깊이(앞선 자리마다) — 그만큼 뱃살이 갈빗대에 붙어 나간다 */
  const dug = new Float32Array(NS), dig = (x, y) => { const u = clamp(sAt(x, y)) * (NS - 1), i = Math.min(NS - 2, u | 0); return cavZ(x, y) > 0 ? lerp(dug[i], dug[i + 1], u - i) : 0; }, bed = (x, y) => thick(x, y) - dig(x, y), filmT = (x, y) => (cavZ(x, y) > 0 ? FILM_T * smooth(FILM0 - 0.04, FILM0 + 0.06, sAt(x, y)) : 0);
  const ribRest = (lo, hi) => (u, v, w) => { const y0 = lerp(cavBot(XA), cavTop(XA), v), x = lerp(neckX(y0), X_RIB, u), y = lerp(cavBot(x) + 0.03, cavTop(x) - 0.03, v); return [x, y, lerp(lo(x, y), hi(x, y), w)]; };
  P.belly = createPiece(THREE, mat, { nu: 100, nv: 44, rest: bandRest(bot, yB, X1, bed), tag: (f) => (f === 'bot' ? 1 : 0) });
  P.film = createPiece(THREE, mat, { nu: 40, nv: 30, rest: ribRest(bed, (x, y) => bed(x, y) + filmT(x, y)), tag: () => 5 });
  P.rib = createPiece(THREE, mat, { nu: 44, nv: 34, rest: ribRest((x, y) => bed(x, y) + filmT(x, y), (x, y) => wall(x, y) + 0.004), tag: (f) => (f === 'top' ? 4 : 0) });
  /** 둘째 장은 거울로 비춘 모양이다(−1) — 앞뒤(등 · 배)가 바뀌어 놓인다. flip = 앞에서 잰 자리를 그 장의 y로(한 번 더 하면 제자리) */
  const flip = (x, y) => (H() > 0 ? y : bA(x) + bTop(x) - y), /** 껍질을 벗기고 회로 뜨는 조각 — 놓이는 쪽이 H다 */ BANDED = ['meat', 'stub', 'hide', 'block'], mirror = () => { for (const k in P) { const s = P[k].group.scale; s.set(1, 1, 1); s[k === 'block' ? 'x' : 'y'] = BANDED.includes(k) ? H() : M; } };
  const kept = [], slices = [], left = new Float32Array(NC), dep = { A: new Float32Array(NC), B: new Float32Array(NC) }, base = new Float32Array(NC);
  const group = new THREE.Group(); scene.add(group); for (const k in P) group.add(P[k].group);
  // 떠낸 필렛 두 장 — 갈빗대까지 붙은 채 기다린다. 둘째 장은 거울로 비춘 모양이다
  const W = [0, 1].map((k) => { const o = createPiece(THREE, mat, { nu: 90, nv: 56, rest: bandRest(bot, top, X1, wall), tag: (f) => (f === 'top' ? 4 : f === 'bot' ? 1 : 0) }); o.shape(); if (k) o.group.scale.y = -1; o.group.visible = false; group.add(o.group); return o; });
  // 접시 — 검은 도자기에 금테. 등살 · 뱃살 두 장을 다 담는 큰 접시다(지름 25cm) — 바깥 고리에 등살, 안쪽 고리에 뱃살, 가운데에 꽃
  const PLATE_R = PLATE_SIZES[plateId] ?? PLATE_SIZES.m, PK = PLATE_R / 9.6, plate = new THREE.Group(), dish = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.28], [8.4, 0.3], [9.3, 0.5], [9.6, 0.56], [9.62, 0.44], [9.0, 0.16], [6, 0.02], [0, 0.02]].map(([x, y]) => new THREE.Vector2(x * PK, y)), 96), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x26282b).convertSRGBToLinear(), roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide })), rim = new THREE.Mesh(new THREE.TorusGeometry(PLATE_R, 0.05, 8, 120), new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.4 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.52; dish.castShadow = dish.receiveShadow = true; plate.add(dish, rim); group.add(plate); /* 접시는 도마 왼쪽 뒤 모서리에 붙여 놓는다 */ const PLATE = V(-31.9 + PLATE_R, 0, -17.6 + PLATE_R), /** 고리마다 점의 바깥 끝이 닿는 둘레(바깥 = 등살 · 안쪽 = 뱃살) — 끝을 한 둘레에 맞춰야 크기가 다른 점들이 가지런히 보인다. 안쪽 고리는 바깥 고리의 안쪽 끝을 덮는다 */ TIP_R = [0.875 * PLATE_R - 0.4, 0.5 * PLATE_R], /** 고리의 가운데 둘레 */ RING_R = TIP_R.map((r) => r - 2); plate.position.copy(PLATE); /** 마무리 — 종지 · 간장 · 와사비(바깥 고리의 빈 자리에 앉는다) */ const G = createGarnishAct(THREE, group, PLATE, X, snd, RING_R[0] + 0.5);

  // ── 상태 ──
  const A = { on: false, id: '', gap: 0, xs: XG, ang: 0, grip: 0, tear: 0, torn: 0, n: 0, w: 0, /** 갈빗대를 저며 온 앞선(0 ~ 1) · 들어 올린 몫 · 칼에 눌린 몫 */ s: 0, fold: 0, press: 0, y0: null, carry: null, tw: [], cos: 1 };
  /** 놓는 자리 — flesh = 살이 위(꼬리 왼쪽 'L' · 오른쪽 'R') · skin = 껍질 쪽이 위(꼬리 오른쪽) */
  const pose = (x, y, z, face, slant = 0.4) => { const c = Math.cos(slant), s = Math.sin(slant), ex = face === 'L' ? V(-c, 0, -s) : V(c, 0, s), ez = face === 'S' ? V(0, 1, 0) : V(0, -1, 0), ey = V().crossVectors(ez, ex); return { p: V(x, y, z), q: new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(ex, ey, ez)) }; };
  const AT = { start: pose(0.5, 0, 2, 'L'), /** 꼬리는 왼쪽 멀리 · 배는 왼쪽 앞 — 자루가 도마 앞으로 빠져 손이 들어갈 데가 난다 */ rib: pose(-2.6, 0, 7.6, 'L', 1.2), pin: pose(0.5, 0, 2.6, 'R'), loinPark: pose(-7, 0, -9.4, 'L', 0.06), /** 둘째 장은 등살이 앞에 있다 — 앞으로 민다 */ loinParkM: pose(-8, 0, 7.4, 'L', 0.2), bellyPark: pose(11, 0, -9.5, 'R', -0.06), peel: pose(1, 0, 11.4, 'L', 0.12), slice: pose(3.5, 0, 9.2, 'S', 0.2), ribM: pose(0.5, 0, 3.2, 'L', 0.2), pinM: pose(0.5, 0, 2.6, 'L'), /** 둘째 장은 돌려 놓는다 */ flipM: pose(3.5, 2.1, 9.2, 'S', 0.2 + Math.PI), /** 뒤집힌 살 — 껍질 쪽이 위로 온다 */ flip: pose(3.5, 2.1, 9.2, 'S', 0.2), off: pose(-40, 8, 24, 'L', 0.1), offNear: pose(-34, 7, 26, 'R', 0.2), offNearM: pose(-36, 7, 24, 'L', 0.1), offRib: pose(-36, 8, 24, 'L', 1.1) };
  const put = (o, a) => { o.group.position.copy(a.p); o.group.quaternion.copy(a.q); }, spot = (k) => ((k === 'flip' ? H() : M) < 0 && AT[k + 'M']) || AT[k];
  /** 조각을 옮긴다(호를 그리며) */
  const move = (list, to, dur, arc = 3, delay = 0) => { for (const o of list) A.tw.push({ o, from: null, to, t: -delay, dur, arc }); };

  // ── 휨 ──
  const at = (a, x) => { const u = col(x), i = Math.min(NC - 2, u | 0); return lerp(a[i], a[i + 1], u - i); };
  /** 칼집이 벌어진 폭 — 깊을수록 · 왼손이 당길수록 */
  const open = (d, x, pull) => (0.06 + 0.16 * pull) * smooth(0.05, 1, at(d, x) / Math.max(0.3, thick(x, d === dep.A ? yA(x) + 0.05 : yB(x) - 0.05)));
  const lean = (h) => 0.35 + 0.65 * Math.min(1, h / 1.8);
  // ── 갈빗대 밑으로 든 날 ── 눕힌 날의 줄(front) · 높이 · 숙은 각을 한 군데서 정하고, 칼 · 눌린 살 · 들린 갈빗대가 함께 쓴다
  const bl = { s: 0, h: [0, 0], b: 0.3 }, hEdge = (x) => lerp(bl.h[0], bl.h[1], (x - XA) / (XB - XA)), XM = RX(13.5);
  function layBlade(s, tilt = X.tilt) { bl.s = s; const H = (x) => bed(x, clamp(front(x, s), cavBot(x) + 0.02, cavTop(x))) + 0.02; bl.h[0] = H(XA); bl.h[1] = Math.min(H(XB), bl.h[0] + 0.05); let m = 0.1; for (let d = 0.4; d < 4.3; d += 0.3) m = Math.max(m, (thick(XM, front(XM, s) + d) - hEdge(XM)) / d); /* 등살 어깨를 넘을 만큼 세운다 */ bl.b = clamp(Math.atan(m) * 0.66, 0.17, 0.62) + clamp(tilt - IDEAL.rib, -9, 14) * 0.012; return bl; }
  /** 뱃살은 우묵하고 날은 곧다 — 날이 지나는 자리의 살은 날 높이로 펴진다. 앞선에서 멀어질수록 제 높이로 돌아간다 */
  const level = (x, y) => { const f = front(x, bl.s), t = cavTop(x), y0 = clamp(f, cavBot(x), t), d = y0 - y; return d > 1.8 ? 0 : (hEdge(x) - 0.01 - bed(x, y0)) * smooth(1.8, 0, d) * smooth(0.5, 0, f - t) * smooth(X_VENT, LV0, x) * A.press; };
  /** 칼등 밑에 깔린 살은 눌린다 */
  const squash = (p) => { if (A.press < 0.01) return; const d = p[1] - front(p[0], bl.s); if (d < 0) { p[2] *= 1 + level(p[0], p[1]) / Math.max(0.2, bed(p[0], p[1])); return; } if (d > 6) return; const T = thick(p[0], p[1]), lim = hEdge(p[0]) + Math.min(d, 4.5) * Math.tan(bl.b) - 0.07; if (T > lim) p[2] *= 1 - (1 - lim / T) * A.press * smooth(6, 4.5, d) * smooth(SQ1, SQ0, p[0]); };
  /** 저며진 갈빗대 — 날 위에 얹혔다가 왼손이 배 쪽으로 넘긴다. 줄(x)마다 앞선에서 뿌리까지 굽은 길을 셈해 둔다 */
  const NF = 24, MF = 40, fY = new Float32Array(NF * MF), fH = new Float32Array(NF * MF), fA = new Float32Array(NF * MF), fx = (i) => lerp(XF, X_RIB, i / (NF - 1));
  function layFlap(s) { const thin = A.id === 'film' && A.press > 0.3;
    for (let i = 0; i < NF; i++) { const x = fx(i), y0 = clamp(front(x, s), cavBot(x), cavTop(x)), y1 = cavTop(x), dy = Math.max(1e-4, (y1 - y0) / (MF - 1)); let Y = y0, H = bed(x, y0) + level(x, y0), d = 0;
      for (let j = 0; j < MF; j++) { const y = y0 + dy * j, phi = Math.atan2(bed(x, Math.min(y1, y + 0.06)) - bed(x, Math.max(y0, y - 0.06)), 0.12), k = smooth(0, 1.1, d), a = Math.max(d > 0.1 ? bl.b + 0.05 : 0, /* 얇은 막은 날의 어깨까지 타고 오른다 */ thin && d < 0.9 ? bl.b + 0.24 : 0, lerp(phi, bl.b + 0.06 + A.fold * smooth(0, 1.9, d), k * Math.max(A.press, Math.min(1, A.fold * 2)))), o = i * MF + j; fY[o] = Y; fH[o] = H; fA[o] = a; const ds = dy / Math.max(0.25, Math.cos(phi)); d += ds; Y += Math.cos(a) * ds; H += Math.sin(a) * ds; } }
  }
  const flap = (p) => { const [x, y, h] = p, y0 = clamp(front(x, A.s), cavBot(x), cavTop(x)); if (y <= y0 || A.s <= 0) { p[2] += level(x, y); return; } const u = clamp((x - XF) / (X_RIB - XF)) * (NF - 1), i = Math.min(NF - 2, u | 0), v = clamp((y - y0) / Math.max(1e-4, cavTop(x) - y0)) * (MF - 1), j = Math.min(MF - 2, v | 0), R = (F) => lerp(lerp(F[i * MF + j], F[i * MF + j + 1], v - j), lerp(F[i * MF + MF + j], F[i * MF + MF + j + 1], v - j), u - i), a = R(fA), off = h - bed(x, y); p[1] = R(fY) - Math.sin(a) * off; p[2] = R(fH) + Math.cos(a) * off; };
  const paring = () => A.id === 'rib' || A.id === 'film';
  P.rib.bend = (p) => { if (A.id === 'rib') flap(p); }; P.film.bend = (p) => { if (A.id === 'film') flap(p); };
  P.loin.bend = (p) => { if (paring()) return squash(p); if (A.id === 'loin') p[1] += open(dep.A, p[0], A.gap) * lean(p[2]); };
  P.strip.bend = (p) => { if (paring()) return squash(p); if (A.id === 'pin') p[1] += open(dep.B, p[0], A.gap) * lean(p[2]) * 1.4; curl(p, XS, -1, A.off ?? 0, 5); };
  P.belly.bend = (p) => { if (paring()) return squash(p); if (A.id === 'pin') p[1] -= open(dep.B, p[0], A.gap) * lean(p[2]); };
  /** 벗겨진 살 — 날 위에 얹혀 타고 넘고, 힘이 빠진 만큼 조금 오그라든다 */
  const shrink = (x) => A.xs + (x - A.xs) * (1 - 0.14 * smooth(0, 7, x - A.xs) * A.cos), over = (d) => (d <= 0 ? 0 : d < 4.4 ? Math.min(d * 2, 0.17) + d * Math.sin(A.ang) : (0.17 + 4.4 * Math.sin(A.ang)) * Math.exp(-(d - 4.4) / 1.1));
  P.meat.bend = (p) => { const d = p[0] - A.xs; p[2] += HIDE; if (A.id === 'grip') { p[0] -= 0.12 * A.grip * smooth(XG - 1, XG, p[0]) * lean(p[2]); return; } if (d > 0) { p[0] = shrink(p[0]); p[2] += over(d) * A.blade; } };
  /** 껍질 — 날의 밑면을 따라 칼등까지 가고, 그 뒤로는 도마에 깔린다. 검지가 밑에 들어간 끝만 손가락 굵기만큼 들린다 */
  const far1 = () => smooth(XG - 5, XG, A.xs), TIP = () => lerp(2.5, 1.5, far1()) /* 칼끝이 살 너머로 나간 길이 — 처음에는 좁은 칼끝으로 든다 */, SAW = () => lerp(1.6, 0.9, far1()) /* 날을 길이대로 밀고 당기는 폭 */, GRIP_H = 1.95, SKIN_R = 1.1, PULL = 4.5 /* 왼손이 당겨 오는 길이 */;
  const pull = (p) => {
    const s = p[0] - A.xs; if (s <= 0) return; const x = clamp(p[0], XP, XG), r = spineAt(clamp(1 - (bYTop(x) + TIP() + 0.4 * SAW() - flip(p[0], p[1])) / BLADE)) * Math.cos(A.ang) + 0.12, lap = shrink(XG) - A.xs, k = 1 - smooth(r - 1, r + 0.6, lap), len = X1 - A.xs;
    const a = 0.8 * A.ang * k * A.taut, e = Math.max(r, lap + 0.1, len - 3.2), b = Math.max(a, Math.asin(clamp((GRIP_H - e * Math.sin(a)) / Math.max(0.4, len - e), 0, 0.72)) * A.taut), turn = (b - a) * SKIN_R, q = s - e, h = s < e + 0.4 ? Math.min(p[2], lerp(Math.max(HIDE + 0.03, HIDE + s * (Math.tan(A.ang) - Math.tan(a)) - 0.02), 9, smooth(-0.1, 0.4, s - r))) : p[2];
    const th = q <= 0 ? a : q < turn ? a + q / SKIN_R : b; let u, v; if (q <= 0) { u = s * Math.cos(a); v = s * Math.sin(a); } else { const w = Math.min(q, turn), t = a + w / SKIN_R; u = e * Math.cos(a) + SKIN_R * (Math.sin(t) - Math.sin(a)) + (q - w) * Math.cos(b); v = e * Math.sin(a) + SKIN_R * (Math.cos(a) - Math.cos(t)) + (q - w) * Math.sin(b); }
    p[0] = A.xs + u - Math.sin(th) * h; p[2] = v + Math.cos(th) * h;
  };
  P.hide.bend = (p) => { if (A.id === 'skin') pull(p); }; P.stub.bend = (p) => { p[2] += HIDE; if (A.id === 'skin') pull(p); };
  A.blade = 1; A.taut = 0; A.trim = 0; /** 한 점의 두께(cm) — 칼을 뗄 때마다 바꿀 수 있다 */ A.thick = 0.3;
  // ── 회 — 비스듬한 두 면 사이의 살 ──
  /** 회 뜰 때는 두 장 모두 등쪽 얇은 끝을 멀리 둔다 — 둘째 장은 돌려 놓아 꼬리가 왼쪽이다. 도마에서 잰 자리 s → 살의 x(한 번 더 하면 제자리) */
  const turnX = (s) => (H() > 0 ? s : 2 * CX - s), left0 = (y) => (H() > 0 ? neckV(y) : turnX(XG)), right0 = (y) => (H() > 0 ? XG : turnX(neckV(y))), MID = RY(18.5, 3.7) - CY, sEnd = () => turnX(S_END[H() > 0 ? 0 : 1]);
  /** 도마에서 잰 자리 — 첫 장에서는 생선 x a, 둘째 장에서는 b(기준 생선 cm)인 곳 */
  const ends = (a, b) => turnX(RX(H() > 0 ? a : b));
  /** 면 위의 살 자리 — v = 등살 폭의 몫 · w = 높이의 몫 */
  function onPlane(pl, v, w) { let q = Math.max(pl.s, ends(12, 25)), x = 0, y = 0; for (let k = 0; k < 6; k++) { x = turnX(q); y = lerp(bA(x), hem(x), v); q = clamp(pl.s - (y - CY - MID) * pl.tan + w * bare(x, y) * pl.cot, left0(y), right0(y)); } return [turnX(q), y, q]; }
  function slab(a, b, u, v, w) { const qa = onPlane(a, v, w)[2], end = b ? Math.max(qa, onPlane(b, v, w)[2]) : 0; let x = turnX(b ? lerp(qa, end, u) : qa), y = lerp(bA(x), hem(x), v); if (!b) for (let k = 0; k < 3; k++) { x = turnX(lerp(qa, right0(y), u)); y = lerp(bA(x), hem(x), v); } return [x, y, w * bare(x, y)]; }
  /** 자른 면의 크기 — 폭 × 두께. 온전한 한 점(WIDE)의 SMALL 몫보다 작으면 꼬리 쪽 점이다 */
  const span = (pl) => { const f = faceOf(pl); return (f.far - f.near) * f.T; }, SMALL = 0.58;
  /** 다음에 자를 면. 맨 처음은 머리 쪽 끝을 다듬는다 — 비스듬한 면이 온전히 살 안에 드는 자리까지 */
  function nextPlane(a) {
    if (!A.square) { const x = H() > 0 ? RX(12.6) : XG; let s = 0; for (let i = 0; i <= 8; i++) { const y = lerp(bA(x), hem(x), i / 8); s = Math.max(s, left0(y) + (y - CY - MID) * WHOLE.tan); } return planeOf(s + 0.1, a); }
    const b = planeOf(0, a); b.s = plane.s + A.thick / (Math.sin(a) * CYAW) + Math.max(0, plane.cot - b.cot) * faceOf(plane).T; return b;
  }
  /** 접시의 고리 — 반지름 · 한 바퀴에 드는 점 수 · 높이 · 기댄 각(붉은 가장자리가 앞 점 위로 올라앉는다). 두 장의 회가 이어서 바깥 고리부터 촘촘히 겹쳐 채운다(얇게 뜰수록 많이 찬다) */
  const RINGS = [[RING_R[0], Math.round(RING_R[0] * 2.5), 0.68, 0.13], [RING_R[1], Math.round(RING_R[1] * 2.9), 1.02, 0.2]], /** 한 점이 앞 점에 기대 서는 데 드는 두께 — 고리가 촘촘할수록 더 세워야 겹치지 않는다 */ LEAN_T = 0.34, /** 가운데 꽃의 잎 수 */ PETALS = 7;
  /** 자른 면이 위로 오게 눕힌 방향 — rad = 긴 쪽 · tip = 붉은 가장자리를 든 각 */
  function lie(rad, tip, a) {
    const up = V(CYAW * Math.cos(a), SY * Math.cos(a), Math.sin(a)), along = V(-SY, CYAW, 0), L = new THREE.Matrix4().makeBasis(up, along, V().crossVectors(up, along)).transpose();
    return new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(V().crossVectors(rad, UP), rad, UP).multiply(L)).premultiply(new THREE.Quaternion().setFromAxisAngle(rad, -tip));
  }
  const setDown = (o, at_, q) => ({ q, p: at_.sub(o.c.clone().applyQuaternion(q)) });
  /** 고리 k에 놓인 점 — 놓인 차례대로. 바깥 고리(0) = 등살 · 안쪽 고리(1) = 뱃살과, 꽃잎이 되고 남은 작은 점 */
  const ring = (k) => [...kept, ...slices].filter((o) => o.rk === k).sort((a, b) => a.ri - b.ri);
  /** 고리 k의 i번째 자리 — n = 그 고리에 놓인 점 수. 점이 많아지면 같은 고리 안에서 더 촘촘히, 더 세워 놓는다 */
  /** 고리 k의 점이 f 쪽에서 바깥 끝을 댈 둘레 — 안쪽 고리는 그 자리 바깥 고리 점들의 안쪽 끝을 조금 덮는다(등살이 짧은 꼬리 쪽에서는 더 바깥으로 나간다) */
  function tipAt(k, f) {
    const out = k ? ring(0) : []; if (!out.length) return TIP_R[k]; const N = Math.max(RINGS[0][1], out.length), turn = Math.PI * 2, j = ((1.05 - f) % turn + turn) % turn / (turn - (X.kit ? ROOM * 6.4 / RINGS[0][0] : 0)) * N; let len = 0, w = 0;
    for (let d = -2; d <= 2; d++) { const q = out[Math.round(j) + d]; if (q) { len += q.len; w++; } } return w ? clamp(TIP_R[0] - len / w + 0.9, TIP_R[1] * 0.9, TIP_R[1] * 1.45) : TIP_R[1];
  }
  function onDish(o, k, i, n) {
    const [R, n_, y, tip0] = RINGS[k], N = Math.max(n_, n), tip = Math.max(tip0, Math.asin(clamp(LEAN_T * N / (Math.PI * 2 * R), 0, 0.82))), f = 1.05 - k * 0.4 - i / N * (Math.PI * 2 - (k || !X.kit ? 0 : ROOM * 6.4 / R)) /* 바깥 고리는 앞쪽을 조금 비운다 — 와사비가 앉는다(4cm 남짓) */, rad = V(Math.cos(f), 0, Math.sin(f));
    return setDown(o, PLATE.clone().addScaledVector(rad, Math.max(1.4, tipAt(k, f) - o.len / 2)).add(V(0, y + 0.75 * (Math.sin(tip) - Math.sin(tip0)), 0)), lie(rad, tip, o.b.a));
  }
  /** 고리 k를 다시 늘어놓는다 — 점이 늘어 자리가 좁아졌을 때. skip = 지금 손이 옮기는 점(그 점은 제 길로 간다) */
  function respread(k, n, skip, glide) { ring(k).forEach((o, i) => { if (o === skip) return; const d = onDish(o, k, i, n); if (glide) move([o], d, 0.3, 0); else put(o, d); }); }
  /**
   * 가운데 꽃 — 작은 점을 한 장씩 말아 세운다. 붉은 가장자리가 위로 서서 가운데에서 바깥으로 감겨 나가고, 흰 살은 치마처럼 바깥으로 눕는다.
   * l = 긴 쪽 몫(0 = 가운데) · q = 붉은 가장자리에서 내려온 몫
   */
  function petal(k, l, q, out) {
    const e = q ** 0.54 /* 붉은 띠를 넓게 편다 */, f = 0.5 - k / PETALS * Math.PI * 2 - 0.15 - 2.9 * l, r = 0.04 + 1.5 * l ** 0.85, H = lerp(2.8, 1.75, l ** 1.3) + 0.07 * Math.sin(l * 9 + k * 2), w = lerp(0.5, 1.35, smooth(0, 0.9, l)) * (0.75 * e + 0.25 * e * e), g = f + 0.5 * e;
    return out.set(PLATE.x + Math.cos(f) * r + Math.cos(g) * w, PLATE.y + lerp(H, 1.25, e * e * 0.75 + e * 0.25), PLATE.z + Math.sin(f) * r + Math.sin(g) * w);
  }
  /** 꽃잎이 된 점 — 접시에 앉는 동안 납작한 모양에서 말린 모양으로 옮겨 간다(o.furl 0 ~ 1) */
  function furl(o, k, d) {
    const inv_ = new THREE.Matrix4().compose(d.p, d.q, o.group.scale).invert(), e1 = V(), e2 = V(), e3 = V(); o.furl = 0;
    o.bend = (p, u, v, w) => { if (!o.furl) return; const q = 1 - w; petal(k, v, q, e1); petal(k, v + 0.02, q, e2).sub(e1); petal(k, v, q + 0.02, e3).sub(e1); e2.cross(e3).normalize(); e1.addScaledVector(e2, (u - 0.5) * 0.24).applyMatrix4(inv_); p[0] = lerp(p[0], e1.x + CX, o.furl); p[1] = lerp(p[1], e1.y + CY, o.furl); p[2] = lerp(p[2], e1.z, o.furl); };
    return d;
  }
  /** 준비물이 바뀌었다 — 바깥 고리를 다시 늘어놓는다 */
  const relay = () => [0, 1].forEach((k) => respread(k, ring(k).length));
  /** 두 장에서 나온 점 — 작은 점(꼬리 쪽)과 큰 점 */
  const laid = (small) => [...kept, ...slices].filter((o) => o.served && !o.end && !!o.small === small);
  /** 꼬리 쪽 작은 점은 도마 한쪽에 빼 두었다가, 큰 점으로 바깥 고리를 다 채운 뒤 안쪽에 모아 담는다 */
  const aside = (o, i) => setDown(o, V(-22.6 + i * 0.95, 0.42, 13 + i * 0.05), lie(V(0.25, 0, -0.97), 0.3, o.b.a)), /** 빼 둔 작은 점이 갈 자리 — 마지막 일곱은 가운데 꽃, 나머지는 안쪽 고리 */ inside = (o, i, n) => { if (i >= n - PETALS) return furl(o, i - (n - PETALS), onDish(o, 0, 0, 0)); if (o.rk === undefined) { o.rk = o.part; o.ri = ring(o.rk).length; } return onDish(o, o.rk, o.ri, A.fin[o.rk]); },
    /** 마무리 — 꽃잎이 되고 남은 작은 점은 제 고리(등살 바깥 · 뱃살 안쪽) 끝에 이어 놓는다. 고리마다 다 놓였을 때의 점 수를 먼저 센다 */ finish = (all) => { A.fin = [0, 1].map((k) => ring(k).length + all.filter((o, i) => i < all.length - PETALS && o.part === k).length); };
  /** 자른 면이 지나는 살 — 가장 두꺼운 곳(T)과 사람 쪽 · 먼 쪽 끝(깊이 자리) */
  function faceOf(pl) { let T = 0, near = 99, far = -99; for (let i = 0; i <= 8; i++) { const [x, y] = onPlane(pl, i / 8, 0.5), d = y - CY; T = Math.max(T, bare(x, y)); near = Math.min(near, d); far = Math.max(far, d); } return { T, near, far }; }
  /** 온전한 한 점의 크기 — 등살 · 뱃살 따로(머리 쪽을 왼쪽에 놓고 잰다) */
  const WIDE = [0, 1].map((b) => { B = b; M = b ? -1 : 1; const w = Math.max(...[12, 13, 14, 15, 16, 18, 20, 22].map((q) => span(planeOf(RX(q), 0.64)))); B = 0; M = 1; return w; });
  /** 칼을 숙인 기울기(자루가 높다) · 칼끝에서 날이 배보다 들린 높이 */
  const DROP = 0.115, KNIFE_BELLY = 0.3;
  function newSlice(a, b) {
    const o = createPiece(THREE, mat, { nu: 2, nv: 14, up: 1, lo: HIDE, real: B ? (y) => 2 * CY - y : null, rest: (u, v, w) => slab(a, b, u, v, w) }); o.shape(); o.a = a; o.b = b; o.part = B; { const f = faceOf(b); /** 긴 쪽 길이 */ o.len = (f.far - f.near) / CYAW; } put(o, AT.slice); group.add(o.group);
    const m = slab(a, b, 0.5, 0.5, 0.5); o.c = V(H() * (m[0] - CX), m[1] - CY, m[2]); o.group.scale.x = H(); slices.push(o); return o;
  }

  // ── 드나들기 ──
  function clear() { A.prep = false; G.reset(); for (const o of slices) { group.remove(o.group); o.mesh.geometry.dispose(); } slices.length = 0; A.tw.length = 0; A.carry = null; A.n = B ? A.nL : 0; A.w = 0; A.square = false; plane = WHOLE; plate.visible = false; }
  /** 떠낸 장을 도마 한쪽으로 치운다 */
  const PARK = [pose(-17.5, 0, -12, 'L', 0.05), /** 오른쪽 끝에 세로로 — 뱃살을 치워 두는 자리와 겹치지 않게 */ pose(27.6, 0, -8, 'L', 1.3)], parking = () => A.tw.some((w) => w.o === W[0] || w.o === W[1]);
  function park(k, land) { group.visible = true; for (const n in P) P[n].group.visible = false; plate.visible = false; W[k].group.visible = true; put(W[k], land ?? PARK[k]); if (land) move([W[k]], PARK[k], 0.8, 2.2, 0.45); group.updateMatrixWorld(true); }
  /** 둘째 장으로 — 첫 장의 회는 접시에 남긴다 */
  function second() { M = -1; B = 0; kept.push(...slices.splice(0)); for (const o of kept) o.group.visible = false; mirror(); }
  function reset() { M = 1; B = 0; A.nL = A.skin0 = 0; for (const o of kept.splice(0)) { group.remove(o.group); o.mesh.geometry.dispose(); } mirror(); W.forEach((o) => { o.group.visible = false; }); clear(); A.on = false; A.id = ''; group.visible = false; left.fill(0); A.torn = 0; }
  /** 단계마다 도마에 놓인 조각과 자리 */
  const cutBoard = { loin: 'start', strip: 'start', belly: 'start' }, peelBoard = { meat: 'peel', stub: 'peel', hide: 'peel', belly: 'bellyPark' };
  const ribBoard = { ...cutBoard, film: 'start', rib: 'start' }, filmBoard = { loin: 'rib', strip: 'rib', belly: 'rib', film: 'rib' }, LAY = { rib: ribBoard, film: filmBoard, loin: cutBoard, pin: { loin: 'loinPark', strip: 'pin', belly: 'pin' }, grip: peelBoard, skin: peelBoard, slice: { block: 'slice', belly: 'bellyPark' }, done: { block: 'slice', belly: 'bellyPark' } }; LAY.soy = LAY.wasabi = LAY.done;
  /** 뱃살을 다루는 동안 — 등살의 회는 접시에 있고, 도마에는 뱃살만 있다 */
  const peelV = { meat: 'peel', stub: 'peel', hide: 'peel' }, sliceV = { block: 'slice' }, /** 다 뜬 뒤 — 남은 꼬리 끝은 치운다 */ doneV = {}, LAYV = { grip: peelV, skin: peelV, slice: sliceV, done: doneV, soy: doneV, wasabi: doneV }, lay = (id) => (B && LAYV[id]) || LAY[id];
  /** 그 단계가 다루는 살 — 껍질 벗기기 · 회 뜨기는 단계가 정하고, 마무리는 앞 단계 것을 잇고, 그 앞은 한 장 그대로다 */
  const partOf = (id, part) => (['grip', 'skin', 'slice'].includes(id) ? (part ? 1 : 0) : ['done', 'soy', 'wasabi'].includes(id) ? B : 0);
  /** 단계 첫 모습 — 앞 단계의 끝 모습과 같다 */
  function enter(id, instant, land, part) {
    const b = partOf(id, part); if (b !== B) { if (b) { A.skin0 = skinLeft(); A.nL = A.n; kept.push(...slices.splice(0)); } B = b; mirror(); }
    A.prep = false; A.on = !!LAY[id] && (id !== 'done' || A.n > 0); A.id = id; group.visible = A.on || W[0].group.visible; G.enter(id, instant); if (!A.on) return; A.gap = 0; A.y0 = null; A.w = 0; K.wait = false; K.y = 3;
    if (id === 'rib') { clear(); dug.fill(0); A.torn = 0; } if (id === 'rib' || id === 'film') { A.s = id === 'film' ? FILM0 : 0; A.fold = A.press = A.pin = 0; K.y = 0; layBlade(A.s); layFlap(A.s); }
    if (id === 'loin') { clear(); dep.A.fill(0); dep.B.fill(0); left.fill(0); A.torn = 0; }
    if (id === 'loin' || id === 'pin') { A.off = 0; K.x = id === 'pin' && M > 0 ? XD : X1; }
    if (id === 'pin') dep.B.fill(0);
    if (id === 'grip' || id === 'skin') { A.xs = K.x = XG; A.taut = 0; A.trim = 0; A.tear = 0; A.ang = 0; A.cos = 1; A.saw = A.sv = 0; A.grip = id === 'skin' ? 1 : 0; A.blade = A.grip; left.fill(0); }
    if (id === 'slice') { clear(); laid(true).forEach((o, i) => put(o, aside(o, i))); }
    const L = lay(id); plate.visible = !!L.block || !!B; for (const k in P) { P[k].group.visible = k in L; if (k in L) { put(P[k], spot(L[k])); P[k].shape(); } }
    W[0].group.visible = false; W[1].group.visible = M > 0; for (const o of kept) o.group.visible = plate.visible; if (instant) A.tw.length = 0; if (instant || id !== 'rib') put(W[1], PARK[1]);
    if (id === 'rib') { for (const k in ribBoard) put(P[k], spot('rib')); A.prep = !instant; if (A.prep && M < 0) { W[1].group.visible = true; put(W[1], PARK[1]); for (const k in ribBoard) P[k].group.visible = false; move([W[1]], spot('rib'), 0.95, 2, 0.35); } else if (A.prep) { // 세 장이 놓여 있다 — 둘째 장을 치우고 첫 장을 당겨 온다
      W[0].group.visible = true; put(W[0], PARK[0]); put(W[1], land); for (const k in ribBoard) P[k].group.visible = false; move([W[1]], PARK[1], 0.75, 1.6, 0.3); move([W[0]], AT.rib, 0.85, 1.8, 1.35); } }
  }
  /** 건너뛰기 — 그 단계를 마친 모습. 다음 단계의 enter가 자리를 다시 놓는다 */
  function fill(id, part) { if (id === 'soy' || id === 'wasabi') return G.fill(id); if (id === 'slice') { enter('slice', true, null, part); while (plane.s < sEnd()) { const o = cutOne(sliceAng(IDEAL.slice)), d = served(o); put(o, d); A.cur = null; } A.tw.length = 0; P.block.shape(); if (last()) { const all = laid(true); finish(all); all.forEach((o, i) => { put(o, inside(o, i, all.length)); if (o.bend) { o.furl = 1; o.place(); } }); } relay(); } }
  /** 접시를 마무리할 차례인가 — 둘째 장의 뱃살까지 다 떴다 */
  const last = () => M < 0 && !!B;
  /** 한 칼 — 살에서 한 점을 갈라 낸다 */
  function cutOne(ang) { const b = nextPlane(ang), o = newSlice(plane, b); o.end = !A.square; A.square = true; plane = b; return o; }
  /** 다 저민 한 점이 갈 자리 — 접시. 머리 쪽 끝을 다듬은 조각은 도마 왼쪽에 둔다 */
  function served(o) {
    o.served = true; if (o.end) return setDown({ c: o.c.clone().setZ(0) }, /* 네 번 나온다 — 도마 앞 끝에 한 줄로 */ V(-30 + 3.7 * ((M < 0 ? 2 : 0) + B), 0, 16.3), AT.slice.q.clone());
    /* 꼬리 쪽 작은 점도 제 고리에 이어 놓는다. 맨 마지막 살(둘째 장의 뱃살)의 작은 점만 빼 두었다가 가운데 꽃으로 만다 */ A.n++; o.small = last() && span(o.b) < SMALL * WIDE[B]; if (o.small) return aside(o, laid(true).length - 1);
    const k = B, n = ring(k).length + 1; o.rk = k; o.ri = n - 1; if (n > RINGS[k][1]) respread(k, n, o, true); return onDish(o, k, o.ri, n);
  }

  function progress() {
    if (G.on()) return G.progress(); const id = A.id, full = (d, y, x0, x1) => { let k = 0, n = 0; for (let i = 0; i < NC; i++) { const x = colX(i); if (x < x0 || x > x1) continue; k += clamp(d[i] / thick(x, y(x))); n++; } return k / n; };
    return id === 'rib' ? A.s : id === 'film' ? (A.s - FILM0) / (1 - FILM0) : id === 'loin' ? full(dep.A, yA, RX(11.4), X1 - 0.3) : id === 'pin' ? full(dep.B, yB, RX(11.6), X1 - 0.3) : id === 'grip' ? A.grip : id === 'skin' ? clamp((XG - A.xs) / (XG - RX(10.4))) : id === 'slice' ? clamp((lerp(A.cur && !A.carry ? A.cur.a.s : plane.s, plane.s, A.w) - ends(11, 26)) / (sEnd() - ends(11, 26))) : 1;
  }
  const skinLeft = () => { let s = 0; for (let i = 0; i < NC; i++) { const x = colX(i); s += left[i] * 0.22 * (bYTop(x) - bA(x)) * (X1 - X0) / NC; } return s * 1.05 + (B ? A.skin0 : 0); };

  // ── 칼길 ──
  /** 단계마다 지금 다루는 살의 자리(포인터가 닿는 판) */
  const main = () => (paring() ? P.belly : A.id === 'loin' ? P.strip : A.id === 'pin' ? P.belly : lay(A.id).block ? P.block : P.meat);
  function pick(o, d) { const g = main().group, h = main().up * 1.1; g.updateMatrixWorld(true); inv.copy(g.matrixWorld).invert(); t1.copy(o).applyMatrix4(inv); t2.copy(d).add(o).applyMatrix4(inv).sub(t1); const t = (h - t1.z) / t2.z; const x = t1.x + t2.x * t + CX, y = t1.y + t2.y * t + CY; return { x, y: lay(A.id).meat ? flip(clamp(x, XD, X1), y) : y }; }
  const rate = (v, max, dt) => clamp(v, -max * dt, max * dt), hush = () => snd.slice(0, 0, 0, 0);
  function begin() { base.set(A.id === 'pin' ? dep.B : dep.A); A.made = 0; K.wait = true; A.y0 = X.pt?.y ?? RY(18.5, 4); A.s0 = A.s; A.w0 = A.w; }
  /** 줄을 따라 긋기 — dir = 당기는 쪽(+1 꼬리로). 그은 만큼 깊어지고 한 번에 1cm 남짓 들어간다 */
  function lineCut(dt, d, y, dir, x0, x1, all) {
    const tx = clamp(X.pt.x, x0, x1); if (K.wait) { K.x = tx; if (K.far > 0.8) return hush(); K.wait = false; snd.poke(); }
    const from = K.x, mv = rate(tx - K.x, (tx - K.x) * dir > 0 ? 24 : 34, dt); K.x += mv; const v = Math.abs(mv) / dt, on = mv * dir > 0; A.made += Math.abs(mv);
    if (on) for (let i = 0; i < NC; i++) { const x = colX(i); if (x < Math.min(from, K.x) - 0.3 || x > Math.max(from, K.x) + 0.3) continue; const T = thick(x, y(x)); d[i] = Math.max(d[i], all ? T : Math.min(T, base[i] + Math.min(1.05, 0.25 + 0.5 * A.made))); }
    K.depth = at(d, K.x); K.cut = on && v > 0.5 ? 1 : 0; snd.slice(v, base[Math.round(col(K.x))] < 0.1 ? 0.2 : 0, on ? 1 : 0.15, 0); if (K.cut && Math.random() < dt * 5) snd.spineTick(0.18);
  }
  /** 막 안 단계의 칼질. 끝나면 { t, fn } — 엔진이 그만큼 기다렸다 다음 단계로 간다 */
  function cut(dt) {
    if (G.on()) return G.cut(dt); const id = A.id, p = X.pt; if (!p) return null;
    if (id === 'rib' || id === 'film') return pare(dt, p);
    if (id === 'loin') { lineCut(dt, dep.A, yA, -1, RX(9.4), X1); // 살은 도마에 그대로 — 다 갈리면 손으로 밀어 옮긴다
      if (progress() > 0.985) { hush(); snd.lift(); move([P.loin], spot('loinPark'), 0.8, 0.25, 0.35); move([P.belly, P.strip], spot('pin'), 0.75, 0.25, 1.45); return { t: 2.25 }; }
    } else if (id === 'pin') { lineCut(dt, dep.B, yB, M, RX(9.4), X1); if (progress() > 0.985) { hush(); snd.lift(); move([P.strip], spot('offNear'), 0.8, 3, 0.3); move([P.belly], AT.bellyPark, 0.65, 0.25, 1.35); move([P.loin], AT.peel, 0.7, 0.25, 2.3); let t = 0; return { t: 3.05, fn: (d) => { t += d; A.off = 0.5 * smooth(0, 0.35, t); } }; } }
    else if (id === 'grip') {
      if (K.wait) { K.y = clamp(p.y, RY(24.4, -2), RY(24.4, 6)); if (K.far > 0.8) return hush(), null; K.wait = false; snd.poke(); } const mv = rate(clamp(p.y, RY(24.4, -2.5), RY(24.4, 6)) - K.y, 20, dt); K.y += mv; if (mv < 0) A.grip = Math.min(1, A.grip - mv * 0.13); snd.slice(Math.abs(mv) / dt, 0.1, mv < 0 ? 0.8 : 0.1, 0); K.cut = mv < 0 ? 1 : 0; if (A.grip >= 1) { hush(); return { t: 0.35 }; }
    } else if (id === 'skin') return peel(dt, p);
    else if (id === 'slice') return slice(dt, p);
    return null;
  }
  /** 갈빗대 저미기 — 등뼈 쪽 뿌리에서 뱃살 끝으로. 한 번에 다 가지 않고 서너 번에 나눠 민다. 너무 눕히면 갈빗대 위로 미끄러지고, 세우면 뱃살을 파고든다 */
  function pare(dt, p) {
    if (A.tw.length || A.prep) return hush(), null; if (K.wait) { if (K.far > 0.7) return hush(), null; K.wait = false; snd.poke(); }
    const want = Math.min(1, A.s0 + Math.min(0.36, Math.max(0, A.y0 - p.y) / 5.2)), t = X.tilt, slip = clamp((t - 2) / 3), steep = clamp((t - 15) / 8), mv = clamp(want - A.s, 0, 0.42 * dt) * slip, was = A.s; A.s += mv; A.saw = (A.saw ?? 0) + mv * 9 + (want > A.s ? (1 - slip) * dt * 4 : 0);
    if (steep > 0 && mv > 0) { for (let i = 0; i < NS; i++) { const u = i / (NS - 1); if (u >= was - 0.03 && u <= A.s + 0.03) dug[i] = Math.max(dug[i], steep * 0.24); } P.belly.shape(); P.film.shape(); P.rib.shape(); }
    snd.slice(mv / dt * 26, 0.12, 0.7, slip < 1 ? 0.6 : 0); K.cut = mv > 0 ? 1 : 0; if (slip < 0.6 && want > A.s && Math.random() < dt * 14) snd.ribTick(0.4); else if (K.cut && A.id === 'rib' && Math.random() < dt * 7) snd.ribTick(0.22);
    if (A.s < 0.995) return null; A.s = 1; hush(); snd.lift(); const o = A.id === 'rib' ? P.rib : P.film, last = A.id === 'film'; move([o], AT.offRib, 0.85, M > 0 ? 4 : 1.4, 0.45); if (last) move([P.loin, P.strip, P.belly], AT.start, 0.7, 0.2, 1.75); let q = 0; return { t: last ? 2.6 : 1.5, fn: (d) => { q += d; A.press = Math.min(A.press, 1 - smooth(0, 0.3, q)); } };
  }
  /** 뱃살에서 갈빗대에 붙어 나간 살(g) */
  const ribLoss = () => { let s = 0; for (let x = XD; x < X_RIB; x += 0.3) for (let y = cavBot(x); y < cavTop(x); y += 0.2) s += dig(x, y) * 0.06; return s * 1.05; };
  /** 껍질 벗기기 — 너무 눕히면 살이 껍질에 남고, 세우면 껍질을 파고들어 끊긴다 */
  function peel(dt, p) {
    if (K.wait) { K.x = A.xs; if (K.far > 0.6) return hush(), null; K.wait = false; } A.y0 = clamp(A.y0, p.y - 1.6, p.y + 1.6); const t = Math.max(0, X.tilt), sw = (p.y - A.y0) / 1.6, ds = clamp(sw - A.saw, -9 * dt, 9 * dt); A.saw += ds; A.sv += (Math.abs(ds) / dt * SAW() - A.sv) * Math.min(1, dt * 8); /* 날을 길이대로 밀고 당길수록 잘 나간다 — 눌러 밀기만 하면 더디다 */ const mv = clamp(K.x - clamp(p.x, XF, XG), 0, Math.min(6, 1.6 + A.sv * 0.55) * dt); K.x -= mv; A.xs = Math.min(A.xs, K.x);
    const thin = clamp((2.5 - t) / 4), steep = clamp((t - 9) / 8); for (let i = 0; i < NC; i++) { const x = colX(i); if (x >= A.xs - 0.05 && x < A.xs + mv + 0.15) left[i] = Math.max(thin, 0.06); } if (mv > 0) P.hide.shape(); A.tear += steep * mv * 0.5;
    snd.slice(mv / dt * 1.4 + A.sv, 0.45, 0.5, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.tear >= 1) { A.tear = 0; A.torn++; snd.squish(); K.shake = 0.2; A.slip = 0.7; X.down = false; }
    if (A.xs <= RX(10.4)) { hush(); snd.lift(); A.xs = X0; move([P.hide, P.stub], AT.off, 0.8, 3, 0.1); move([P.meat], spot('flip'), 1.0, 6, 1.3); if (H() < 0) { const w = A.tw[A.tw.length - 1]; w.roll = true; w.dur = 1.15; w.arc = 7; } let q = 0; return { t: 2.4, fn: (d) => { A.blade = 0; q += d; A.trim = smooth(0.2, 0.9, q); P.meat.shape(); } }; }
    return null;
  }
  /** 한 점 저미기 — 위에서 아래로 한 번에 길게 당긴다 */
  function slice(dt, p) {
    if (A.carry) return null; if (K.wait) { if (K.far > 0.35) return hush(), null; K.wait = false; snd.poke(); }
    if (!A.cur) { A.cur = cutOne(sliceAng(X.tilt)); P.block.shape(); }
    /* 칼이 닿기 전에 당긴 몫도 세고, 떼었다 다시 그으면 이어서 간다 */ const w = clamp(A.w0 + Math.max(0, A.y0 - p.y) / 5.2), mv = clamp(w - A.w, 0, 2.6 * dt); A.w += mv; snd.slice(mv / dt * 10, 0, 0.9, 0); K.cut = mv > 0 ? 1 : 0;
    if (A.w >= 0.985) { hush(); snd.portion(); A.w = 1; const o = A.cur, d = served(o); A.carry = { o, t: 0, p0: o.group.position.clone(), q0: o.group.quaternion.clone(), c0: o.c.clone().applyQuaternion(o.group.quaternion).add(o.group.position), now: V(), ...d }; A.carry.now.copy(A.carry.c0); X.down = false; if (plane.s >= sEnd()) {
        if (!B) { /* 등살을 다 떴다 — 남은 끝을 치우고, 치워 두었던 뱃살을 당겨 온다 */ move([P.block], AT.off, 0.7, 3, 0.95); move([P.belly], AT.peel, 0.8, 0.25, 1.75); return { t: 2.75 }; }
        move([P.block], AT.off, 0.7, 3, 0.95); const rest_ = last() ? laid(true) : []; let q = 0, gone = false; const nr = Math.max(0, rest_.length - PETALS), lots = Math.ceil(nr / 6); return { t: rest_.length ? 1.9 + lots * 1.05 + (rest_.length - nr) * 0.62 : 1.5, fn: (dt_) => { q += dt_; if (q > 0.95 && !gone) { gone = true; finish(rest_); if (nr) [0, 1].forEach((k) => respread(k, A.fin[k], null, true)); /* 왼손이 여섯 점씩 집어 안쪽 고리에 늘어놓고, 꽃잎은 한 장씩 말아 앉힌다 */ rest_.forEach((k, i) => { const g = i < nr; move([k], inside(k, i, rest_.length), g ? 0.6 : 0.44, 3, g ? 0.4 + Math.floor(i / 6) * 1.05 + (i % 6) * 0.03 : 0.4 + lots * 1.05 + (i - nr) * 0.62); A.tw[A.tw.length - 1].lead = !g || i % 6 === Math.min(3, nr - 1 - Math.floor(i / 6) * 6); }); } } }; } }
    return null;
  }
  const rollQ = new THREE.Quaternion();
  function slideAll(dt, hard) { if (X.bone > 0 && X.bone < 1 && !hard) return; /* 뼈부터 치운다 */ for (const w of A.tw) { w.t += dt; if (hard) w.t = w.dur; if (w.t < 0) continue; w.from ??= { p: w.o.group.position.clone(), q: w.o.group.quaternion.clone() }; const k = smooth(0, 1, w.t / w.dur); w.o.group.position.lerpVectors(w.from.p, w.to.p, k); w.o.group.position.y += Math.sin(k * Math.PI) * w.arc; if (w.o.furl !== undefined) { w.o.furl = smooth(0.35, 1, w.t / w.dur); w.o.place(); } if (w.roll) { /* 길이를 축으로 구른다 — 살을 든 손바닥이 도는 쪽으로 */ rollQ.setFromAxisAngle(t3.set(1, 0, 0), Math.PI / 2).premultiply(w.from.q); if (k < 0.5) w.o.group.quaternion.copy(w.from.q).slerp(rollQ, 2 * k); else w.o.group.quaternion.copy(rollQ).slerp(w.to.q, 2 * k - 1); } else w.o.group.quaternion.copy(w.from.q).slerp(w.to.q, k); if (w.t >= w.dur && !w.end) { w.end = 1; if (w.arc > 2 && Math.abs(w.to.p.x) < 25) snd.slap(); } } A.tw = A.tw.filter((w) => !w.end); }
  /** 매 틀 — 옮기고 휘고 다시 그린다 */
  function tick(dt, hard) {
    if (!A.on) { slideAll(dt, hard); group.updateMatrixWorld(true); return; } const e = hard ? 1 : Math.min(1, dt * 6), act = X.down && !X.busy;
    slideAll(dt, hard); G.tick(dt, hard);
    if (A.prep) { if (A.tw.length) { group.updateMatrixWorld(true); return; } A.prep = false; W[M > 0 ? 0 : 1].group.visible = false; for (const k in ribBoard) P[k].group.visible = true; }
    if (paring()) { if (M > 0 && A.id === 'rib' && A.s > 0.6 && (!act || hard)) A.pin = 1; /* 손은 칼을 뺀 사이에 바꿔 잡는다 */ const pin = M > 0 && ribHeld(); A.fold += ((pin ? lerp(1.6, 2.3, clamp((A.s - 0.45) / 0.4)) : 0.12) - A.fold) * (hard ? 1 : Math.min(1, dt * 7)); /* 손끝으로 들춰 넘기고 나서 끝을 집는다 */ if (!X.busy) A.press += ((act && !K.wait || (A.s > 0 && K.near) ? 1 : 0) - A.press) * e; layBlade(A.s); layFlap(A.s); }
    if (A.id === 'loin' || A.id === 'pin') { A.gap += ((act ? 1 : X.busy ? 0 : 0.55) - A.gap) * e; }
    if (A.id === 'skin') { const d = PULL * smooth(0, 1, progress()); /* 왼손이 껍질째 왼쪽으로 당겨 온다 */ if (!X.busy) for (const k of ['meat', 'stub', 'hide']) P[k].group.position.copy(AT.peel.p).add(t3.set(-Math.cos(0.12) * d, 0, -Math.sin(0.12) * d)); A.slip = Math.max(0, (A.slip ?? 0) - dt); A.ang += (Math.max(0, X.tilt) * Math.PI / 180 - A.ang) * e; A.taut += ((A.slip > 0 ? 0.35 : 1) - A.taut) * e; }
    if (A.cur && !A.carry) { t3.set(-SY, CYAW, 0).applyQuaternion(AT.slice.q); const o = A.cur, lean_ = new THREE.Quaternion().setFromAxisAngle(t3, 0.16 * A.w ** 2), foot = V(Math.max(o.a.s, ends(10.5, 26.5)) - CX, MID, 0).applyQuaternion(AT.slice.q); o.group.quaternion.copy(AT.slice.q).premultiply(lean_); o.group.position.copy(AT.slice.p).add(foot).sub(foot.clone().applyQuaternion(lean_)); }
    if (A.carry) { const c = A.carry; c.t = hard ? 1 : Math.min(1, c.t + dt / 0.85); const k = smooth(0.16, 0.9, c.t); c.o.group.position.lerpVectors(c.p0, c.p, k); c.o.group.quaternion.copy(c.q0).slerp(c.q, k);
      // 가운데를 축으로 — 멀리 있는 원점 때문에 크게 휘돌지 않게
      t1.copy(c.o.c).applyQuaternion(c.q0).add(c.p0); t2.copy(c.o.c).applyQuaternion(c.q).add(c.p); t1.lerp(t2, k); t1.y += Math.sin(k * Math.PI) * 4.2; c.now.copy(t1); c.o.group.position.copy(t1).sub(t2.copy(c.o.c).applyQuaternion(c.o.group.quaternion)); if (c.t >= 1) { A.carry = null; A.cur = null; A.w = 0; snd.slap(); } }
    for (const k in P) if (P[k].group.visible && k !== 'block') { if (hard || live(k)) P[k].place(); } group.updateMatrixWorld(true);
  }
  /** 이 틀에 모양이 바뀌는 조각인가 — 가만히 있는 살은 다시 셈하지 않는다 */
  const live = (k) => { const id = A.id; return paring() ? true : id === 'loin' ? true : id === 'pin' ? k !== 'loin' || X.busy : id === 'grip' ? k === 'meat' && (X.down || X.busy) : id === 'skin' && k !== 'belly'; };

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
      const s = pt.s ?? A.s; layBlade(s, tilt); const x = RX(17.5) - 0.9 * (0.5 + 0.5 * Math.sin((A.saw ?? 0) * 2.2)) * (act ? 1 : 0), out = act ? 0 : 7, a = P.belly.world(XA, front(XA, s), bl.h[0], t1, false).clone(), b = P.belly.world(XB, front(XB, s), bl.h[1], t2, false); E.copy(b).sub(a).normalize(); if (M < 0) { E.y -= 0.16 + 0.12 * s; E.normalize(); } /* 손등이 위로 오는 칼 — 자루 밑 손가락이 도마에 닿지 않게 든다 */ p.copy(a).addScaledVector(E, (x - XA)); p.addScaledVector(E, -out - 9 * up); p.y += act ? 0 : 1.2 + 2 * up; Bz.copy(dirD).multiplyScalar(Math.cos(bl.b)); Bz.y += Math.sin(bl.b); basis(q, E, t3.copy(Bz)); layBlade(A.s); return p;
    }
    if (id === 'loin' || id === 'pin') { // 칼끝을 숙여 줄을 따라 세운다
      const B = id === 'pin', y = B ? yB : yA, d = B ? dep.B : dep.A, s = B && M > 0 ? -1 : 1, x = clamp(pt.x, RX(9.2), X1 + 0.3), slope = (y(x) - y(x - s * 7)) / (s * 7), T = thick(x, y(x)); g.world(x, y(x) + (B ? 0.03 : -0.03), act ? Math.max(0.02, T - Math.min(T, at(d, x))) : T + 1.6, p, false); p.x += 18 * up; p.y += 1.5 * up; /* 오른쪽으로 뺀다 — 들면 살을 옮기는 왼손에 닿는다 */
      E.copy(dirX).addScaledVector(dirD, slope).multiplyScalar(s).normalize(); E.y = -0.36; basis(q, E, UP); return p;
    }
    if (id === 'grip') { const y = act ? pt.y : clamp(pt.y, RY(24.4, 0), RY(24.4, 6)), T = bare(XG, RY(24.4, 1.4)); g.world(XG + 0.02, flip(XG, y), act ? HIDE + T * (1 - A.grip) : T + 1.8, p, false); E.copy(dirY); E.y = -0.12; basis(q, E, UP); p.addScaledVector(Bx, 4.5); return p; }
    if (id === 'skin') { // 날을 껍질에 눕힌다 — 날은 머리 쪽, 칼등은 지나온 쪽
      const t = Math.max(0, tilt) * Math.PI / 180, x = act ? pt.x : Math.min(XG + 0.3, A.xs + 0.4); g.world(x, flip(clamp(x, XP, XG), bYTop(clamp(x, XP, XG)) + TIP() + (act ? A.saw * SAW() : 0)), HIDE + 0.03 + (act ? 0 : 0.0), p, false); p.x += 13 * up; p.y += 6 * up; E.copy(dirX).multiplyScalar(Math.cos(t)); E.y = Math.sin(t); return basis(q, dirY, E), p; }
    // 저미기 — 날의 면이 자른 면과 같다. 자루 쪽 날이 살 윗면에 닿아 들어가고, 당기는 동안 도마까지 내려가 칼끝 쪽 날로 마저 긋는다
    const a = sliceAng(tilt), w = pt.w ?? A.w, b = A.cur && !A.carry && act ? A.cur.b : nextPlane(a), { T, near, far } = faceOf(b), mid = (near + far) / 2, sag = 0.03 - KNIFE_BELLY * Math.sin(a);
    /* 남은 살이 자루 밑에 놓이는 쪽이면 자루를 더 든다 — 쥔 손이 살을 누르지 않게 */ const drop = H() < 0 ? DROP * 1.8 : DROP, d0 = Math.min(13, (T - sag) / drop), d = lerp(d0, (near - mid) / CYAW + 2.6, act ? w : 0), h = Math.max(sag, (act ? T * (1 - smooth(0, 0.7, w)) : T + 1.1) - drop * d), k = mid + d * CYAW; g.world(turnX(b.s - (k - MID) * b.tan + h * b.cot), CY + k, h, p, false);
    E.copy(dirX).multiplyScalar(CYAW).addScaledVector(dirY, SY).multiplyScalar(Math.cos(a)); E.y = Math.sin(a); p.y += 4 * up; t3.copy(dirY).multiplyScalar(CYAW).addScaledVector(dirX, -SY).addScaledVector(E, -drop / E.y); /* 자루를 조금 들어 손이 도마에 닿지 않게 — 자른 면 안에서 숙인다 */ return basis(q, t3, E), p;
  }
  /** 시범과 유령 칼이 따라가는 길 */
  function path(id, t) {
    if (G.on()) return G.path();
    const seg = (n, use) => ({ m: Math.floor(t / n), u: clamp((t % n) / (n * use)), n });
    if (id === 'rib' || id === 'film') { const { m, u, n } = seg(1.7, 0.74), s0 = id === 'film' ? FILM0 : 0, k = id === 'film' ? 0.33 : 0.35, s = Math.min(1, s0 + k * (m % 3 + smooth(0, 1, u))); return { x: RX(14), y: RY(14, 2) - 5.6 * smooth(0, 1, u) * k, s: X.demo ? undefined : s, down: u < 1, tilt: IDEAL.rib, len: X.demo ? n : n * (id === 'film' ? 2 : 3) }; }
    if (id === 'loin') { const { u, n } = seg(1.7, 0.78); return { x: lerp(X1 + 0.2, RX(9.4), u), y: RY(18.5, 2), down: u < 1, tilt: 0, len: n }; }
    if (id === 'pin') { const { u, n } = seg(1.7, 0.78); return { x: M > 0 ? lerp(XF, X1, u) : lerp(X1, XF, u), y: RY(18.5, 1), down: u < 1, tilt: 0, len: n }; }
    if (id === 'grip') { const { u, n } = seg(0.95, 0.75); return { x: XG, y: lerp(RY(24.4, 4.5), RY(24.4, -0.5), u), down: u < 1, tilt: 0, len: n }; }
    if (id === 'skin') { const { u, n } = seg(6.2, 0.97); return { x: lerp(XG, XF, u), y: RY(17, 3) + 1.6 * Math.sin(u * 38), down: u < 1, tilt: IDEAL.skin, len: n }; }
    if (id === 'slice') { const { u, n } = seg(1.75, 0.5); return { x: RX(14), y: lerp(5, -0.6, u), w: u, down: u < 1, tilt: IDEAL.slice, len: n }; }
    return null;
  }

  // ── 왼손 ── 돌려주는 것: mode(hold · pinch · tips · rest) · p · y · z(손목 자리 · 손가락 방향 · 손등) · wall(날의 어느 쪽에 있나) · tips
  const tips = [V(), V(), V()], key = [V(), undefined, undefined, undefined, V()], edgeOf = { o: V(), inw: V(), n: V(), half: 0.4 };
  /** 가까운 옆끝(혈합육 쪽)을 집는다 — 네 손가락은 밑(껍질 쪽), 엄지는 위. reach = 손가락이 뻗는 쪽(조각 자리) */
  function pinchSide(w3, reach) { w3(0, 0, edgeOf.o); w3(...reach, edgeOf.inw).sub(edgeOf.o).normalize(); w3(0, 0, t1, 1); w3(0, 0, t2, -1); edgeOf.n.copy(t2).sub(t1); edgeOf.half = edgeOf.n.length() / 2; edgeOf.n.normalize(); return { mode: 'pinch', edge: edgeOf }; }
  /** 엄지와 검지가 저절로 맞닿는 자리에 살 끝이 오도록 손목을 놓는다. n = 검지에서 엄지 쪽 · dir = 손가락이 뻗는 쪽 */
  function pointPinch(a, b, n, dir) { const z = n.clone(), d = dir.addScaledVector(z, -dir.dot(z)).normalize(), side = V().crossVectors(d, z); return { mode: 'tips', pose: 'key', tips: key, p: V().copy(a).add(b).multiplyScalar(0.5).addScaledVector(side, -3.45).addScaledVector(d, -8.7).addScaledVector(z, 5.4), y: d, z, wall: 0 }; }
  /** 좁은 끝은 엄지를 위에, 말아 쥔 검지를 밑에 대고 꼭 집는다 — 껍질 · 지아이 줄. dir = 손가락이 뻗는 쪽(팔뚝은 그 반대로 당긴다) */
  function keyGrip(o, x, T, dir = V(0.8, -0.3, -0.5)) { const y = o === P.strip ? spineY(x) : (bA(x) + bTop(x)) / 2, a = o.world(x, y, 0, t1), b = o.world(x, y, T, t2); t3.copy(b).sub(a).normalize(); if (t3.y < 0) t3.negate(); key[1] = undefined; key[0].copy(a).addScaledVector(t3, -0.7); key[4].copy(b).addScaledVector(t3, 0.78); return pointPinch(a, b, t3, dir); }
  const keyHide = () => keyGrip(P.hide, X1 - 0.6, HIDE + bare(X1 - 0.6, bA(X1 - 0.6) + 0.6), V(0.94, -0.12, -0.32));
  /** 갈빗대 뿌리 끝을 집어 배 쪽으로 넘긴다 — 첫 장만. 둘째 장은 배가 먼 쪽이라 집으러 넘어가면 팔이 꼬인다 — 얹은 손끝으로 눌러 끌어낸다(dragHand) */
  const ribHeld = () => A.pin || X.busy, turned = () => M > 0 && ribHeld() && A.fold > 1.2;
  function pinchRib() {
    const o = A.id === 'film' ? P.film : P.rib, x = RX(13.4), y1 = (A.id === 'film' ? front(x, FILM0) : cavTop(x)) - 0.1; return { ...pinchSide((dx, dy, v, f = 0) => { const y = y1 + dy; return o.world(x + dx, y, (bed(x + dx, y) + (A.id === 'film' ? bed(x + dx, y) + filmT(x + dx, y) : wall(x + dx, y))) / 2 + f * 0.09, v); }, [0, -1.3]), wall: M }; }
  /** 조각을 옮기는 손 — 손끝 셋으로 살 위를 눌러 도마 위를 민다 */
  function dragHand(o) { const rib = o === P.rib || o === P.film, [lo, hi] = rib ? [cavBot, o === P.film ? (x) => front(x, FILM0) : cavTop] : W.includes(o) ? [bot, top] : BAND[o === P.belly ? 'belly' : o === P.meat ? 'meat' : o === P.block ? 'block' : 'loin'], banded = o === P.meat || o === P.block, x = o === P.block ? /* 저미고 남은 끝 */ (H() > 0 ? (S_END[0] + XG) / 2 : (S_END[1] + RX(10.8)) / 2) : RX(rib ? 14.2 : 17), y = lerp(lo(x), hi(x), 0.5), T = rib ? 0 : (banded ? bThick : thick)(x, y); if (rib) tips.forEach((t, i) => { const q = y + (1 - i) * 1.3; o.world(x, q, (o === P.film ? bed(x, q) + filmT(x, q) : wall(x, q)) + 1.1, t); }); /* 우묵한 막 — 손끝마다 제 자리 높이 */ else { o.world(x, y, T / 2, t1); tips.forEach((t, i) => t.set(t1.x + (i - 1) * 0.3, t1.y + T / 2 + 0.72, t1.z + (1 - i) * 1.3)); } const d = V(0.66, -0.36, -0.58); return { mode: 'tips', tips, p: V(tips[1].x - d.x * 17.6, tips[1].y + 7.8, tips[1].z - d.z * 17.6 - 1.2), y: d, z: V(0.35, 0.93, 0.05), wall: 0 }; }
  /** 머리 쪽 끝을 양옆에서 쥔 손 — 엄지는 가까운 옆, 검지 · 중지는 먼 옆. 살을 뒤집어도 손은 그대로다 */
  function spanGrip(o, x) { const T = bare(x, bA(x) + 1) / 2 + HIDE, a = o.world(x, flip(x, bA(x)), T, t1), b = o.world(x, flip(x, bTop(x)), T, t2); t3.copy(b).sub(a).normalize(); key[4].copy(a).addScaledVector(t3, -0.8); key[0].copy(b).addScaledVector(t3, 0.72); key[1] = tips[2].copy(key[0]).add(V(1.5, 0.2, 0)); const d = V(0.62, -0.42, -0.66); return { mode: 'tips', tips: key, p: V((a.x + b.x) / 2 - d.x * 15.6 - 0.8, a.y + 7.2, (a.z + b.z) / 2 - d.z * 15.6), y: d, z: V(0.3, 0.94, 0), wall: 0 }; }
  /** 갈빗대를 저미는 왼손 — 손끝으로 갈빗대를 가볍게 누르다가, 들춰 넘기고 나면 끝을 집는다 */
  function pareHand() { if (turned()) return pinchRib(); const x = RX(14.6), y = lerp(front(x, A.s), cavBot(x), 0.75), x2 = RX(14.5), h = M > 0 ? holdOn(P.belly, x, y, V(0.8, -0.05, -0.6), 14.4, 1) : holdOn(P.belly, x2, cavBot(x2) + 0.5, V(0.96, -0.14, 0.12), 16.5, -1); h.p.y += ribHeld() ? 3.5 : 0.4; return h; }
  /** 단계 사이 — 지금(또는 곧) 옮길 조각에 손이 가 있다. 살이 혼자 움직이지 않는다 */
  function moveHand() { const w = A.tw.find((k) => k.t > -0.35); if (!w) return paring() && A.s >= 1 && (A.id === 'film' ? P.film : P.rib).group.position.x > -20 ? (M > 0 ? pareHand() : dragHand(A.id === 'film' ? P.film : P.rib)) : rest; return (w.o === P.rib || w.o === P.film) && M > 0 ? pinchRib() : w.o === P.strip ? (M > 0 ? keyGrip(P.strip, RX(11.4), thick(RX(11.4), spineY(RX(11.4)))) : keyGrip(P.strip, RX(27), thick(RX(27), spineY(RX(27))))) : w.o === P.hide ? (P.hide.group.position.x > -30 ? keyHide() : rest) : w.o === P.meat ? (H() > 0 ? spanGrip(P.meat, RX(13)) : w.t > w.dur * 0.86 ? { ...rest, slip: true } : pinchSide((dx, dy, v, f = 0) => { const x = XG - 0.3 + dx, T = bare(x, bA(x) + 1); return P.meat.world(x, flip(x, (bA(x) + bTop(x)) / 2 + dy), HIDE + T / 2 - f * T * 0.45 + 1.7 * (1 - smooth(0, 0.35, w.t / w.dur)), v); }, [-1.6, 0])) : dragHand(w.o); }
  const rest = { mode: 'rest', p: V(-24, 6, 17), y: V(0.35, -0.12, -0.92), z: UP }; /** 다 담은 뒤 — 접시 앞을 가리지 않게 도마 앞 끝에 둔다 */ const restDone = { ...rest, p: V(-27, 6, 25) };
  function holdOn(o, x, y, yv, back = 8.6, wall = 1) { o.world(x, y, thick(x, y), t1); return { mode: 'hold', p: V(t1.x - yv.x * back, t1.y + 1.5, t1.z - yv.z * back), y: yv, z: UP, wall }; }
  function hand() {
    if (G.on()) return G.left(restDone); const id = A.id;
    if (X.busy && id !== 'grip' && id !== 'slice') return moveHand();
    if (paring()) return A.tw.length ? moveHand() : pareHand();
    // 편 손을 얹는 자리 — 지아이 줄 아래(palmY)
    if (M < 0 && (id === 'loin' || id === 'pin')) { const [hx, hy] = id === 'pin' ? [19, 7.8] : [20, 6.8]; return holdOn(P.belly, RX(hx), palmY(hx, hy), V(1, -0.05, 0), 8.6, -1); }
    if (id === 'loin') { const x = RX(19); return holdOn(P.belly, x, palmY(19, 5.2), V(0.97, -0.05, 0.15), 8.6, 1); } // 남는 살을 편 손으로 눌러 버틴다 — 칼길 밖에서
    if (id === 'pin') { const x = RX(17), h = holdOn(P.belly, x, palmY(17, 6.4), V(0.96, -0.05, -0.28), 8.6, -1); h.p.y += 0.9; return h; }
    if (id === 'grip') { const x = RX(27.3); [0, 1].forEach((i) => { P.stub.world(x, flip(x, bA(x) + 0.2 + i * 1.2), bare(RX(27), RY(27, 1)), tips[i], true); tips[i].y += 0.75; }); const y = V(0.78, -0.52, -0.2); return { mode: 'tips', tips: tips.slice(0, 2), p: V(tips[1].x - y.x * 17.4, tips[1].y + 7.4, tips[1].z - y.z * 17.4 - 1), y, z: V(0.45, 0.9, 0.05), wall: 1 }; }
    if (id === 'skin') return keyHide();
    if (id === 'done') return restDone; if (id === 'slice') {
      const c = A.carry; if (X.busy && !(c && c.t < 0.86)) { const w = A.tw.find((k) => k.lead && k.t > -0.45), drag = A.tw.find((k) => (k.o === P.block || k.o === P.belly) && k.t > -0.4); if (drag) return dragHand(drag.o); /* 남은 끝을 치우고 뱃살을 당겨 온다 */ if (!w) return rest; const y = V(0.62, -0.36, -0.62); w.o.group.localToWorld(t1.copy(w.o.c).setX(w.o.c.x * w.o.group.scale.x)); tips.forEach((t, i) => t.set(t1.x + (i - 1) * 0.3, t1.y + 0.95, t1.z + (1 - i) * 1.1)); return { mode: 'tips', tips, p: V(tips[1].x - y.x * 17.6, tips[1].y + 7.8, tips[1].z - y.z * 17.6 - 1.5), y, z: V(0.35, 0.93, 0.05), wall: 0 }; }
      const go = c && c.t < 0.86, pl = go ? c.o.a : A.cur && !c ? A.cur.a : plane, a = pl.a, k = go ? smooth(0.1, 0.7, c.t) : 0;
      // 저민 살은 가볍게 얹은 손끝에 붙어 온다 — 손끝은 얹혀 있던 자리 그대로 살 가운데를 따라간다
      tips.forEach((t, i) => { const v = 0.25 + 0.25 * i, [x, y] = onPlane(pl, v, 0.7), h = 0.7 * bare(x, y); P.block.world(x, y, h, t, false); t2.set(-Math.sin(a) * CYAW, -Math.sin(a) * SY, Math.cos(a)).applyQuaternion(AT.slice.q); t.addScaledVector(t2, 1.05); if (go) { t.sub(c.c0); t.y = lerp(t.y, 0.95, k); t.x *= 1 - 0.3 * k; t.add(c.now); } });
      const y = V(lerp(0.76, 0.62, k), -0.36, lerp(-0.3, -0.62, k)); return { mode: 'tips', tips, p: V(tips[1].x - y.x * 17.6, tips[1].y + 7.8, tips[1].z - y.z * 17.6 - 1.5), y, z: V(0.35, 0.93, 0.05), wall: !go || c.t < 0.4 ? 1 : 0 };
    }
    return rest;
  }
  // ── 부딪힘 ── 손이 뚫지 않을 것: 놓인 살 · 접시(집은 살은 집은 손이 맞춘다)
  const BAND = { loin: [yA, top, X1], strip: [yB, yA, X1], belly: [bot, yB, X1], film: null, rib: null, meat: [bA, bTop, XG], block: [bA, hem, XG] };
  function begin_() { A.solid = Object.keys(BAND).filter((k) => P[k].group.visible  && !(k === 'meat' && X.busy) && !A.tw.some((w) => w.o === P[k])); A.solid = A.solid.filter((k) => BAND[k]); for (const k of A.solid) { P[k].inv = (P[k].inv ?? new THREE.Matrix4()).copy(P[k].group.matrixWorld).invert(); } }
  function dist(p) {
    let d = 9; for (const k of A.solid) { const o = P[k], [lo, hi, x1] = BAND[k]; t3.copy(p).applyMatrix4(o.inv); const x = t3.x + CX, y = t3.y + CY, h = o.up * t3.z, xc = clamp(x, XD, x1), a = lo(xc), b = hi(xc), yc = clamp(y, a, b), T = k === 'meat' ? bare(xc, yc) + HIDE + (A.id === 'skin' ? over(xc - A.xs) * A.blade : 0) : k === 'belly' && P.rib.group.visible && (M < 0 || yc < front(xc, A.s)) ? wall(xc, yc) : (k === 'block' ? bThick : thick)(xc, yc), face = k === 'block' ? Math.max((plane.s - (y - CY - MID) * plane.tan + h * plane.cot - turnX(x)) / Math.hypot(1, plane.cot, plane.tan), neckV(yc) - x) : (k === 'meat' ? neckV : neckX)(yc) - x;
      const dx = Math.max(face, x - x1), dy = Math.max(a - y, y - b), dh = h - T; d = Math.min(d, dx <= 0 && dy <= 0 ? Math.max(dh, dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dh, 0))); }
    if (plate.visible) { const r = Math.hypot(p.x - PLATE.x, p.z - PLATE.z) - PLATE_R, h = p.y - 0.55; d = Math.min(d, r > 0 || h > 0 ? Math.hypot(Math.max(r, 0), Math.max(h, 0)) : Math.max(r, h)); }
    return Math.min(d, G.dist(p));
  }
  /** 보는 자리 */
  function view(cT, lT, tip) {
    if (G.on()) return G.view(cT, lT, tip); const id = A.id; if (id === 'slice') { /* 큰 접시와 써는 자리를 함께 */ cT.set(tip ? -1 : -7, tip ? 27 : 44, tip ? 26 : 30); lT.set(tip ? 1 : -7.5, 0.5, tip ? 5 : 0.6); return tip ? 30 : 34; } if (id === 'done') { const g = G.made() ? 1 : 0; /* 큰 접시를 다 담고, 종지까지 한눈에 */ cT.set(PLATE.x + 1 + 3 * g, 40 + 6 * g, 21 + 6 * g); lT.set(PLATE.x + 1.5 + 3 * g, 0, PLATE.z + 1.2 + 3 * g); return 34; }
    if (paring() && (A.prep || parking())) { cT.set(1.5, 47, 24); lT.set(1.5, 0.6, -2); return 36; } // 장을 치우고 당겨 오는 동안은 물러서서 도마 전체를 본다
    if (paring() && M < 0) { cT.set(tip ? 5 : 4, tip ? 21 : 33, tip ? 15 : 21); lT.set(tip ? 2 : 1.6, 0.6, 0.6); return tip ? 30 : 32; }
    if (paring()) { cT.set(tip ? 1 : 2, tip ? 20 : 30, tip ? 24.5 : 29.5); lT.set(tip ? 0.5 : 0.8, 0.6, tip ? 8.5 : 7.5); return tip ? 30 : 32; }
    if (id === 'grip' || id === 'skin') { const x = main().world(id === 'grip' ? XG : A.xs, RY(24.4, 3), 0, t1, false).x; cT.set(lerp(-3, x, 0.35) + 1, tip ? 17 : 27, tip ? 25 : 33); lT.set(lerp(-1.5, x, tip ? 0.8 : 0.3), 1, 6); return tip ? 32 : 33; }
    cT.set(2, tip ? 20 : 29, tip ? 22 : 31); lT.set(tip ? K.pos.x : 0.8, 1, 0.8); return 34;
  }
  reset(); return { /** 도마에 빼 둔 작은 점 수 */ waiting: () => (M > 0 ? laid(true).length : 0), A, P, on: () => A.on, enter, fill, reset, progress, pick, begin, cut, tick, knife, path, hand, dist, beginDist: begin_, view, skinLeft, ribLoss, park, parking, moveHand, second, mirrored: () => M < 0, /** 지금 다루는 살(0 등살 · 1 뱃살) */ part: () => B, /** 저민 점 전부(두 장) — 검사용 */ pieces: () => [...kept, ...slices], W, G, relay };
}
