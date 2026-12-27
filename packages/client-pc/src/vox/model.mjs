// 346 시안 — 관절 복셀 인형(부품 = 부호 거리 함수 SDF → 자세마다 1칸 = 1px 복셀로 쪼갠다)
// 좌표: x = 오른쪽 · y = 앞(얼굴 쪽) · z = 위. 바닥 가운데가 원점. 1칸 = 화면 1px.

export const MAT = { skin: 1, hair: 2, shirt: 3, pants: 4, shoe: 5, sole: 6, eye: 7, white: 8, hat: 9, hatband: 10, earIn: 11,
  // 351 ② 옷 · 장비 — 겉옷 · 장갑 · 배낭 · 손에 든 것(낚싯대 짙은 탄소 · 알루미늄 · 뜰채 그물 · 통 파랑)
  outer: 12, glove: 13, pack: 14, held: 15, held2: 16, held3: 17, held4: 18,
  // 359 수염 · 두건 줄무늬
  beard: 19, stripe: 20,
  // 359(2) 투명 비닐 우산 갓(반투명 — 그리는 쪽이 뒤를 비쳐 섞는다) · 우산 살(짙은 쇠)
  glass: 21, rib: 22,
  // 359(2) 주인공 브랜드 옷 — 어깨 배색(요크) · 가슴 반사띠
  trim: 23, reflect: 24, umb: 25,
  // 409(9) 자전거 — 칠한 뼈대 · 타이어(쇠붙이는 held2 · 안장은 held)
  bike: 26, tire: 27 };

// ── 작은 행렬 ──
const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a, b) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; };
const ap = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const tr = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const rad = (d) => (d * Math.PI) / 180;
export const Rx = (d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const Ry = (d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const Rz = (d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** 틀(frame) = 회전 R + 원점 o. 자식 좌표 p → 부모 = R·p + o */
const frame = (R, o) => ({ R, o });
const child = (f, Rl, ol) => ({ R: mul(f.R, Rl), o: add(f.o, ap(f.R, ol)) });
const at = (f, p) => add(f.o, ap(f.R, p));

// ── 부품(SDF) ──
// ellipsoid: 틀 안 중심 c · 반지름 r
function ellipsoid(f, c, r, mat, part, prio = 1, mask, n = 2) {
  const Ri = tr(f.R);
  return { part, mat, prio, mask, f, bbox: null,
    // n = 2 타원 · n > 2 둥근 네모(초타원 superellipsoid)
    d(p) { const q = sub(ap(Ri, sub(p, f.o)), c); const k0 = n === 2 ? len([q[0] / r[0], q[1] / r[1], q[2] / r[2]]) : (Math.abs(q[0] / r[0]) ** n + Math.abs(q[1] / r[1]) ** n + Math.abs(q[2] / r[2]) ** n) ** (1 / n); return (k0 - 1) * Math.min(r[0], r[1], r[2]); },
    local(p) { return sub(ap(Ri, sub(p, f.o)), c); } };
}
// 가늘어지는 캡슐: 점 a → b, 반지름 ra → rb
function capsule(a, b, ra, rb, mat, part, prio = 1, matAt) {
  const ab = sub(b, a), L2 = dot(ab, ab);
  return { part, mat, prio, matAt,
    d(p) { const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)); const q = add(a, scl(ab, t)); return len(sub(p, q)) - (ra + (rb - ra) * t); },
    t(p) { return Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)); } };
}
// 둥근 상자: 틀 안 중심 c · 반폭 h · 모서리 r
function roundBox(f, c, h, r, mat, part, prio = 1, matAt) {
  const Ri = tr(f.R);
  return { part, mat, prio, matAt,
    local(p) { return sub(ap(Ri, sub(p, f.o)), c); },
    d(p) { const q = sub(ap(Ri, sub(p, f.o)), c); const k = [Math.abs(q[0]) - h[0] + r, Math.abs(q[1]) - h[1] + r, Math.abs(q[2]) - h[2] + r]; return len([Math.max(k[0], 0), Math.max(k[1], 0), Math.max(k[2], 0)]) + Math.min(Math.max(k[0], Math.max(k[1], k[2])), 0) - r; } };
}

// ── 머리카락 — 두피보다 한 겹 크게 덮고, 덮을 자리는 머리 틀 좌표로 정한다(민머리처럼 비치지 않게) ──
const tri = (x) => { const f = x - Math.floor(x); return Math.abs(f - 0.5) * 2; };   // 0 ~ 1 삼각파
/** 부드러운 합(smooth union) — 두 덩어리를 이음매 없이 붙인다(k = 이음 너비) */
const smin = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b * (1 - h) + a * h - k * h * (1 - h); };
function hairMask(style, sex, earCarve = true, lift = 0) {
  // q = 머리 틀 안(머리 중심 기준) 좌표 · 머리 반지름 (rx, ry, rz)
  return (q, R) => {
    const [x, y, z] = q;
    const front = y > R[1] * 0.25;
    // 앞머리 아래 끝(이마 위) — 뭉치마다 들쭉날쭉
    const fringe = (base) => base + lift - 1.3 * tri(x / 2.6 + 0.25);   // 359 lift — 앞머리 끝을 올려 눈썹이 보이게
    // 귀 둘레는 비운다 — 옆모습에서 귀가 보이게(346 옆모습)
    if (earCarve && (style === 'short' || style === 'buzz') && Math.abs(x) > R[0] * 0.72 && Math.abs(y - 0.4) < 2.0 && Math.abs(z + 1.0) < 2.4) return false;
    if (style === 'short') {
      if (front) return z > fringe(R[2] * (R[2] < 9 ? 0.56 : 0.42));
      if (Math.abs(x) > R[0] * 0.6 && y > -R[1] * 0.3) return y > R[1] * 0.05 ? z > R[2] * 0.3 : z > -R[2] * 0.05;   // 귀 위 옆머리 · 관자놀이(얼굴 앞쪽은 비운다)
      return z > -R[2] * 0.55;                                                                       // 뒤통수 · 목덜미
    }
    if (style === 'bob') {
      if (front && Math.abs(x) < R[0] * 0.62) return z > fringe(R[2] * 0.36);
      // 옆 · 뒤 — 눈높이 아래로는 귀 뒤(얼굴 옆선 뒤)로만 내려온다: 옆모습에서 얼굴이 가리지 않게
      if (z < R[2] * 0.2 && y > R[1] * 0.05) return false;
      if (z < -R[2] * 0.45) return (Math.abs(x) > R[0] * 0.55 || y < -R[1] * 0.15) && z > -R[2] * 1.22;   // 턱 아래로는 옆 · 뒤만(목 앞은 비운다)
      return z > -R[2] * 1.22;
    }
    if (style === 'long') {
      if (front && Math.abs(x) < R[0] * 0.6) return z > fringe(R[2] * 0.36);
      if (z < -R[2] * 0.45) return (Math.abs(x) > R[0] * 0.55 || y < -R[1] * 0.1);
      return true;
    }
    if (style === 'buzz') return front ? z > R[2] * 0.5 : z > -R[2] * 0.45;
    return z > 0;
  };
}

/** 인형 설정 */
export function makeLook(sex = 'm', over = {}) {
  return {
    sex,
    skin: 0xf0c8a0,
    hair: sex === 'f' ? 0x5a3a28 : 0x2e2833,
    hairStyle: sex === 'f' ? 'bob' : 'short',
    shirt: sex === 'f' ? 0xd1a72f : 0xe8e2d4,
    pants: 0x3d5a80,
    shoe: 0x4a4550, sole: 0x36323a,   // 346(11) 밑창 — 크림색이면 걸을 때 들린 발끝이 피부처럼 보였다 · 신발보다 한 단 짙게
    eye: sex === 'f' ? 0x5a3b26 : 0x3a2a22,
    hat: null, hatColor: 0xc4553f,
    // 351 ② 옷 · 장비 종류(core CharOutfit과 같은 이름) — 비면 346 시안 옷(긴 소매 · 긴 바지 · 운동화)
    shirtKind: undefined, pantsKind: undefined, shoeKind: undefined, outer: 'none', gloves: false, pack: false, held: 'none',
    outerColor: 0x4f6b4a, gloveColor: 0xd8d2c0, packColor: 0x6a4b33,
    build: 'normal',   // 'thin' | 'normal' | 'stocky'
    tall: 0,           // 키 차이(칸)
    glasses: false,
    ...over,
  };
}

/**
 * 자세 — 각도는 도(°)
 *  bob(몸 오르내림) · lean(앞으로 숙임) · twist(몸통 비틀기) · nod(고개 끄덕) · headYaw
 *  armL/armR = { swing(앞+), abduct(바깥+), elbow(굽힘+), twist, rot(위팔 안쪽 돌림+ — 359(5)) }
 *  legL/legR = { swing(앞+), knee(굽힘+), foot(발끝 들기+) }
 */
/**
 * 359(5) 우산을 든 모습 — 사용자 결정(빨간 선 그림): 곧은 우산 한 몸 · 배 앞에서 쥔 손 → 턱 아래 → 뒤통수 뒤 → 머리 위 갓.
 *  pose = 쥔 팔(오른손 기준 — 왼손은 거울) · dir = 대 방향(몸 기준 [안쪽, 뒤, 위] — 왼손은 x 거울) · rimZ = 갓 가장자리 가운데 높이(머리 가운데에서)
 *  손 → 갓까지 한 직선이고 갓은 대와 직각이다. 그리기는 `umbrella.mjs`(복셀이 아니라 수식 — 방향마다 20° 카메라로 쏜다)
 */
export const UMB_HOLD = { pose: { swing: 10, abduct: 0, elbow: 60, rot: 30 }, dir: [-0.06, -0.13, 1], rimZ: 16.5, handle: 3.4 };
/** 360 낚싯대 들고 걷기 — 사용자 결정 「가」: 접은 대를 우산처럼 배 앞에서 쥐고 세워 든다(쥔 손 아래 손잡이 · 위로 블랭크). 던지기 · 감기(낚시 자세)는 앞으로 뻗는다 */
export const ROD_CARRY = { butt: 6, len: 46 };   // 머리 위로 대 끝이 보이게(큰 머리가 대 아래쪽을 가린다)

export const STAND = { bob: 0, hipY: 0, lean: 0, twist: 0, nod: 0, headYaw: 0, breath: 0,
  armL: { swing: 0, abduct: 7, elbow: 8 }, armR: { swing: 0, abduct: 7, elbow: 8 },
  legL: { swing: 0, knee: 0, foot: 0 }, legR: { swing: 0, knee: 0, foot: 0 } };

/**
 * 358 — 나이 체형(아이 · 청소년 · 노인). 머리(SD 머리 · 머리카락 · 모자 · 귀 · 목)는 그대로 두고 **목 아래 몸만** 줄인다.
 * 몸 부품의 거리 함수를 목 높이(`BODY_PIVOT_Z`)를 축으로 늘인 공간에서 읽는다 — 관절 · 옷 · 든 것이 한 번에 같이 준다.
 * 줄인 만큼 발이 바닥에서 뜨므로(`bodyLift`) 굽는 쪽이 그만큼 칸을 내린다(`VoxChar.renderVoxSheet`).
 * look.body = [가로, 앞뒤, 세로] 배율(없으면 1)
 */
export const BODY_PIVOT_Z = 30.2;
const HEAD_GROUP = new Set(['head', 'hair', 'beard', 'hat', 'ear', 'neck']);
export function bodyLift(look) { const k = look.body?.[2] ?? 1; return BODY_PIVOT_Z * (1 - k); }
function bodyScale(parts, look) {
  const b = look.body;
  if (!b || (b[0] === 1 && b[1] === 1 && b[2] === 1)) return;
  const [kx, ky, kz] = b, km = Math.min(kx, ky, kz), Z = BODY_PIVOT_Z;
  const W = (p) => [p[0] / kx, p[1] / ky, Z + (p[2] - Z) / kz];
  for (let i = 0; i < parts.length; i++) {
    const o = parts[i];
    if (HEAD_GROUP.has(o.part)) continue;
    const w = Object.create(o);
    w.d = (p) => o.d(W(p)) * km;
    if (o.matAt) w.matAt = (p) => o.matAt(W(p), o);
    parts[i] = w;
  }
}

/**
 * 409(9) 자전거(칸 · 땅 z 0) — 바퀴 반지름 r · 뒷축 · 앞축 y · 크랭크 축(BB) · 페달 팔 길이 · 안장 · 손잡이.
 * 사람과 한 덩이로 굽는다 — 가까운 다리는 뼈대 앞 · 먼 다리는 뒤가 저절로 맞는다. 자세는 `anim.mjs` `ride`(발이 페달을 따라 도는 역기구학).
 */
export const BIKE = { r: 5.6, rearY: -9, frontY: 9.5, bbY: -0.8, bbZ: 5.8, crank: 2.9, pedalX: 2.9, seatY: -5, seatZ: 16.4, barY: 6.4, barZ: 20.5, gripX: 4.6 };
function bikeParts(parts, { crank, wheel }) {
  const B = BIKE, tube = (a, b, r, m = MAT.bike) => parts.push(capsule(a, b, r, r, m, 'bike', 2));
  const ring = (y) => {
    // 타이어(고리) · 살 셋(굴러간 각도만큼 돈다) · 축
    parts.push({ part: 'bike', mat: MAT.tire, prio: 2, d: (p) => Math.hypot(Math.hypot(p[1] - y, p[2] - B.r) - (B.r - 0.75), p[0]) - 0.75 });
    for (let k = 0; k < 3; k++) { const a = rad(wheel + k * 60), c = Math.cos(a) * (B.r - 1), q = Math.sin(a) * (B.r - 1); tube([0, y - c, B.r - q], [0, y + c, B.r + q], 0.42, MAT.held2); }
    parts.push(ellipsoid(frame(I3(), [0, y, B.r]), [0, 0, 0], [1.3, 0.9, 0.9], MAT.held2, 'bike', 2));
  };
  ring(B.rearY); ring(B.frontY);
  const bb = [0, B.bbY, B.bbZ], seat = [0, B.seatY + 0.6, B.seatZ - 1.2], headT = [0, B.barY - 0.2, B.barZ - 3.6], headB = [0, B.barY + 0.7, B.barZ - 7];
  tube(bb, seat, 0.7); tube(bb, headB, 0.8); tube([0, B.seatY + 0.9, B.seatZ - 3.4], headT, 0.7);
  for (const sx of [-1, 1]) { tube([sx * 0.9, B.rearY, B.r], bb, 0.45); tube([sx * 0.9, B.rearY, B.r], [0, B.seatY + 0.9, B.seatZ - 3.4], 0.42); tube([sx * 0.9, B.frontY, B.r], headB, 0.5, MAT.held2); }
  tube(headB, [0, B.barY - 0.6, B.barZ], 0.6, MAT.held2);
  tube([-B.gripX, B.barY - 1.0, B.barZ], [B.gripX, B.barY - 1.0, B.barZ], 0.6, MAT.held2);
  parts.push(roundBox(frame(I3(), [0, B.seatY, B.seatZ - 0.4]), [0, 0, 0], [1.6, 2.8, 0.8], 0.6, MAT.held, 'bike', 2));
  for (const sx of [-1, 1]) {
    const q = pedalAt(crank, sx);
    tube([sx * 1.3, B.bbY, B.bbZ], [sx * 1.3, q[1], q[2]], 0.45, MAT.held2);
    parts.push(roundBox(frame(I3(), [sx * B.pedalX, q[1], q[2]]), [0, 0, 0], [1.3, 1.3, 0.45], 0.3, MAT.held, 'bike', 2));
  }
}
/** 페달 자리 — crank = 돈 각도(도 · 0 = 왼쪽 페달(−x)이 맨 위 · 앞으로 굴러가는 쪽) */
export function pedalAt(crank, sx) {
  const a = rad(crank + (sx > 0 ? 180 : 0));
  return [sx * BIKE.pedalX, BIKE.bbY + Math.sin(a) * BIKE.crank, BIKE.bbZ + Math.cos(a) * BIKE.crank];
}

/** 자세 → 부품 목록 + 눈 자리 · 머리 틀 */
export function buildParts(look0, pose) {
  const look = pose.ride ? { ...look0, held: 'none' } : look0;   // 409(9) 자전거를 타면 든 것(대 · 우산)은 손에서 뺀다 — 두 손이 손잡이에
  const P = { ...STAND, ...pose };
  // 359 우산 — 오른팔은 걸을 때도 흔들지 않고 가슴 앞에서 손잡이를 쥔다(우산이 머리 위에 머문다)
  // 359(5) 우산 — 쥔 손(오른손 · 왼손)은 걸을 때도 흔들지 않고 배 앞에서 손잡이를 쥔다(우산은 몸에 붙어 곧게 선다 · `UMB_HOLD`)
  //   굽기 카메라는 거울상이다(모형 +x가 정면 그림의 오른쪽 = 그 사람의 왼손 자리) — 고른 손이 그 사람의 손으로 보이게 뒤집는다
  const umbSide = look.held === 'umbrella' ? (look.umbHand === 'L' ? 1 : -1) : 0;
  if (umbSide) P[umbSide < 0 ? 'armL' : 'armR'] = UMB_HOLD.pose;
  // 360 든 것(낚싯대 · 뜰채 · 상자 · 통)은 그 사람의 오른손(모형 −x — 굽기 카메라 거울상)에 든다.
  //   낚시 자세는 던지는 팔이 오른손이 되게 두 팔 자세를 바꾸고 몸 비틀기를 뒤집는다 · 걷기 · 서기의 낚싯대는 세워 든다(`ROD_CARRY`)
  const HK0 = look.held ?? 'none', holdsTool = HK0 !== 'none' && HK0 !== 'umbrella';
  // 371(2) 쥔 손(장비창 손 칸 — 사용자 결정) · 왼손이면 모든 자세가 오른손 자세의 거울이다(릴 핸들은 반대 손).
  //   낚시 자세는 「그 사람 기준」으로 쓴다(armR = 대를 쥔 손 · legL = 왼발). 굽기 카메라가 거울상이라(모형 −x = 그 사람의 오른쪽)
  //   오른손잡이는 팔 · 다리를 바꾸고 비틀기 · 고개 돌림을 뒤집어 모형에 얹는다. 왼손잡이는 그 거울이므로 그대로 얹는다.
  //   (371 전에는 다리를 바꾸지 않아 「왼발 앞」이 오른발 앞으로 구워졌다)
  const lefty = holdsTool && look.heldHand === 'L';
  if (holdsTool && P.fishing && !lefty) {
    const a = P.armL; P.armL = P.armR; P.armR = a;
    const l = P.legL; P.legL = P.legR; P.legR = l;
    P.twist = -(P.twist ?? 0); P.headYaw = -(P.headYaw ?? 0);
  }
  const rodCarry = HK0 === 'rod' && !P.fishing;
  if (rodCarry) P[lefty ? 'armR' : 'armL'] = UMB_HOLD.pose;
  const f = look.sex === 'f';
  const bw = look.build === 'thin' ? 0.86 : look.build === 'stocky' ? 1.16 : 1;
  const parts = [];
  const pelvisZ = 15.6 + look.tall * 0.5 + P.bob;
  const root = frame(Rz(P.twist * 0.4), [0, P.hipY, pelvisZ]);
  // 358 — 노인 숙임(도) · 자세의 숙임에 더한다(머리는 몸통의 자식이라 같이 앞으로 나간다)
  const torso = child(root, mul(Rz(P.twist * 0.6), Rx(-(P.lean + (look.stoop ?? 0)))), [0, 0, 0]);
  // 몸통 — 가슴(타원) + 허리 · 골반(둥근 상자). 셔츠는 허리선 위, 바지는 아래
  const waistZ = 4.2;
  // 옷(346 바닐라) — clothes 옷 · skin 살색 마네킹 · under 흰 속옷(러닝 · 반바지) · gray 회색 조형 인형(색은 look.skin)
  const outfit = look.outfit ?? 'clothes', bare = outfit === 'skin' || outfit === 'gray';
  const SK = look.shirtKind, PK = look.pantsKind, FK = look.shoeKind, OK = look.outer ?? 'none';
  const torsoMat = (p, part) => {
    if (bare) return MAT.skin;
    const q = part.local(p), z = q[2] + part.cz;
    if (PK === 'waders' && (z < 10.4 || (z < 14.2 && Math.abs(Math.abs(q[0]) - 2.6) < 0.75))) return MAT.pants;   // 가슴 장화 — 가슴 아래 · 멜빵
    if (z > waistZ) return SK === 'none' ? MAT.skin : MAT.shirt;
    return MAT.pants;
  };
  // 몸통 옆선(346) — base 지금 · sd 가슴 · 배를 앞으로 둥글게(등은 곧게) · chest 가슴만 · mf 남 · 여 다르게
  const tf = look.torsoForm ?? 'base';
  const chestY = tf === 'sd' ? 0.7 : tf === 'chest' ? 0.6 : tf === 'mf' ? (f ? 0.6 : 0.2) : 0;
  const chestD = tf === 'mf' && !f ? 4.5 : tf === 'chest' ? 4.2 : 4.0;
  // 346(9) 남녀 체형 — femBody(여자 차이 정도 0 ~ 3: 가슴 앞 · 잘록한 허리 · 넓은 골반 · 엉덩이 뒤) · maleWide(남자 어깨 넓게 · 허리 일자)
  const fb = f ? (look.femBody ?? 0) : 0, mw = !f && look.maleWide;
  const chest = ellipsoid(torso, [0, chestY, 9.4 + P.breath * 0.5], [(f ? 5.3 - 0.35 * fb : mw ? 6.4 : 5.9) * bw, chestD * bw, 6.0], MAT.shirt, 'torso');
  chest.cz = 9.4; chest.matAt = torsoMat;
  const pelvisD = tf === 'mf' && f ? 3.2 : 3.5;
  const pelvis = fb > 0
    ? ellipsoid(torso, [0, tf === 'sd' ? -0.3 : 0, 3.2], [(5.4 + 0.45 * fb) * bw, pelvisD * bw, 3.7], MAT.pants, 'torso')   // 여자 — 둥근 골반(허리에서 좁고 엉덩이에서 넓다)
    : roundBox(torso, [0, tf === 'sd' ? -0.3 : 0, 3.0], [(f ? 5.4 : 5.0) * bw, pelvisD * bw, 3.4], 2.2, MAT.pants, 'torso');
  pelvis.cz = 3.0; pelvis.matAt = torsoMat;
  parts.push(chest, pelvis);
  if (fb > 0) {
    // 가슴 — 앞으로 둥근 두 덩어리(아래를 보는 면은 굽기에서 저절로 그늘 한 단)
    // 346(10) 가슴 높이 8.3 — 사용자 지시로 두 칸 아래(옛 10.4)
    for (const sx of [-1, 1]) { const b = ellipsoid(torso, [sx * 1.7 * bw, chestY + chestD * bw * 0.72, 8.3 + P.breath * 0.5], [1.9 * bw, 0.9 + 0.8 * fb, 1.5 + 0.2 * fb], MAT.shirt, 'torso'); b.cz = 8.3; b.matAt = torsoMat; parts.push(b); }
    // 엉덩이 — 골반 뒤로 둥글게
    const hip = ellipsoid(torso, [0, -(2.2 + 0.2 * fb), 2.6], [(4.0 + 0.35 * fb) * bw, 1.0 + 0.65 * fb, 2.5], MAT.pants, 'torso'); hip.cz = 2.6; hip.matAt = torsoMat; parts.push(hip);
  }
  if (tf === 'sd' || (tf === 'mf' && f)) {
    // 배 — 앞으로 살짝 나온 둥근 덩어리(SD 아이 체형) · 여자는 작게
    const belly = ellipsoid(torso, [0, tf === 'sd' ? 1.1 : 0.7, 5.4], [(tf === 'sd' ? 4.6 : 4.0) * bw, (tf === 'sd' ? 3.6 : 3.2) * bw, 3.4], MAT.shirt, 'torso');
    belly.cz = 5.4; belly.matAt = torsoMat; parts.push(belly);
  }
  // 351 ② 상의 꾸밈 — 후드(목 뒤 모자) · 니트(목을 감싼 접은 깃) · 셔츠(깃 두 장)
  if (!bare && SK === 'hoodie') parts.push(ellipsoid(torso, [0, -3.0 * bw, 14.0], [4.0 * bw, 2.2, 2.1], MAT.shirt, 'torso', 2));
  if (!bare && SK === 'knit') parts.push(ellipsoid(torso, [0, 0.1, 14.3], [3.3, 3.1, 1.1], MAT.shirt, 'torso', 2));
  if (!bare && SK === 'shirt') for (const sx of [-1, 1]) parts.push(ellipsoid(torso, [sx * 1.5, chestD * bw * 0.62, 14.0], [1.3, 0.7, 0.8], MAT.shirt, 'torso', 2));
  // 겉옷 — 조끼 · 점퍼는 가슴을 한 겹 덮는다(조끼는 앞이 트여 속옷이 보인다) · 앞치마는 가슴부터 무릎까지 앞판
  // 359 패딩(두툼 · 가로 누빔 골) · 우비(얇게 · 무릎까지 · 모자)도 같은 덮개에서
  const LONG_SLEEVE_OUTER = OK === 'jacket' || OK === 'padding' || OK === 'raincoat';
  if (!bare && (OK === 'vest' || LONG_SLEEVE_OUTER)) {
    const upper = parts.filter((q) => q.part === 'torso' && q.cz !== undefined && q.cz > 4);
    const ups = upper.map((q) => q.d.bind(q));
    const T = OK === 'padding' ? 1.55 : OK === 'raincoat' ? 0.9 : OK === 'jacket' ? 0.8 : 0.65;
    const lo = OK === 'vest' ? 1.2 : OK === 'padding' ? 2.8 : 2.2, hi = OK === 'vest' ? 13.0 : OK === 'padding' ? 14.3 : 13.8;
    parts.push({ part: 'torso', mat: MAT.outer, prio: 2,
      d(p) {
        const q = chest.local(p), z = q[2] + 9.4;
        let d = Math.min(...ups.map((fn) => fn(p))) - T;
        if (OK === 'padding') d -= 0.3 * Math.max(0, Math.sin(z * 1.55));   // 누빔 — 가로 골이 명암 줄을 세운다
        d = Math.max(d, (waistZ - lo) - z, z - hi);
        if (OK === 'vest' && q[1] > 0 && Math.abs(q[0]) < 0.9) d = Math.max(d, 0.6);
        return d;
      },
      // 359(2) 브랜드 옷 — 어깨 배색(요크 · 위 2.4칸) · 가슴 반사띠(가로 한 줄). 싼 옷(사이소)은 한 색
      matAt(p) {
        const z = chest.local(p)[2] + 9.4;
        if (look.outerReflect && Math.abs(z - (hi - 5.6)) < 0.5) return MAT.reflect;
        if (look.outerTrim != null && z > hi - 2.4) return MAT.trim;
        return MAT.outer;
      } });
    if (OK === 'padding') parts.push(ellipsoid(torso, [0, 0, 14.4], [3.9, 3.6, 1.3], MAT.outer, 'torso', 2));   // 세운 깃
    if (OK === 'raincoat') {
      // 우비 자락 — 허리에서 무릎 위까지 살짝 퍼지는 통(치마와 같은 꼴 · 다리가 움직여도 몸통을 따른다) · 등 뒤로 넘긴 모자
      parts.push({ part: 'torso', mat: MAT.outer, prio: 2,
        d(p) { const q = pelvis.local(p), z = q[2] + 3.0, r = (5.6 + Math.max(0, waistZ - z) * 0.3) * bw, ry = r * 0.86 * (pelvisD / 3.5);
          return Math.max(Math.hypot(q[0] / r, q[1] / ry) * Math.min(r, ry) - Math.min(r, ry), z - (waistZ + 0.6), -6.4 - z); } });
      parts.push(ellipsoid(torso, [0, -3.2 * bw, 14.2], [4.2 * bw, 2.4, 2.2], MAT.outer, 'torso', 2));
    }
  }
  if (!bare && OK === 'apron') {
    const fy = chestY + chestD * bw - 0.2;
    parts.push(roundBox(torso, [0, fy + 0.4, 2.0], [4.3 * bw, 0.55, 8.6], 0.4, MAT.outer, 'torso', 2));
    for (const sx of [-1, 1]) parts.push(capsule(at(torso, [sx * 3.2 * bw, fy + 0.4, 10.3]), at(torso, [sx * 1.9, 1.2, 14.6]), 0.45, 0.45, MAT.outer, 'torso', 2));
  }
  // 치마 — 허리에서 무릎 위까지 퍼지는 통
  if (!bare && PK === 'skirt') {
    parts.push({ part: 'torso', mat: MAT.pants, prio: 2,
      d(p) { const q = pelvis.local(p), z = q[2] + 3.0, r = (5.2 + Math.max(0, waistZ - z) * 0.38) * bw, ry = r * 0.82 * (pelvisD / 3.5);
        return Math.max(Math.hypot(q[0] / r, q[1] / ry) * Math.min(r, ry) - Math.min(r, ry), z - (waistZ + 0.4), -5.2 - z); } });
  }

  // 머리 — 목 없이 몸통 위에 얹는다(턱 아래 그늘 한 줄은 굽기에서)
  // 머리 자리 — headFwd칸 앞으로(목이 뒤통수 아래에 붙는 SD 옆모습)
  const SD = look.headForm === 'sd';
  const head = child(torso, mul(Rz(P.headYaw), Rx(-P.nod)), [0, 0.3 + (look.headFwd ?? 0), 14.6 + P.breath * 0.5 + (SD ? (look.neckLen ?? 1) : 0)]);
  let sdOut = null, hs, HR, HC;
  if (SD) sdOut = buildSdHead(head, torso, look, parts, P);
  else {
  // 머리 모양 — oval(첫 시안 · 세로로 김) · round(가로 = 세로) · squircle(모서리가 둥근 네모)
  hs = look.headShape ?? 'oval';
  // oval2(3차) — 1차 타원을 조금 깎고(초타원 2.3) 크기만 줄인다 · 턱 자리(HC.z − HR.z = −0.1)는 1차와 같게 두어 몸은 그대로
  HR = hs === 'oval' ? [8.3, 7.8, 9.5] : hs === 'oval2' ? [7.9, look.headDepth ?? 7.4, 8.7] : [8.6, 8.0, 8.7];
  HC = hs === 'oval' ? [0, 0.4, 9.4] : hs === 'oval2' ? [0, 0.4, 8.6] : [0, 0.4, 8.6];
  const HN = hs === 'squircle' ? 3.0 : hs === 'oval2' ? 2.3 : 2;
  // 머리 형태(346) — ellipse 한 덩어리 · cranium 뒤통수(크고 둥글게) + 얼굴 앞(작고 아래로) 두 덩어리를 부드럽게 잇는다
  //   얼굴 옆선 — faceNose 코 끝 · faceCheek 볼 · 턱 아래로 통통 · faceBrow 이마 앞으로
  const headParts = [];
  if ((look.headForm ?? 'ellipse') === 'cranium') {
    headParts.push(ellipsoid(head, [0, HC[1] - 0.7, HC[2] + 0.7], [HR[0], HR[1], HR[2] * 0.97], MAT.skin, 'head', 1, undefined, HN));
    headParts.push(ellipsoid(head, [0, HC[1] + HR[1] * 0.26, HC[2] - 1.4], [HR[0] * 0.86, HR[1] * 0.7, HR[2] * 0.66], MAT.skin, 'head'));
  } else headParts.push(ellipsoid(head, HC, HR, MAT.skin, 'head', 1, undefined, HN));
  if (look.faceBrow) headParts.push(ellipsoid(head, [0, HC[1] + HR[1] * 0.42, HC[2] + 1.6], [HR[0] * 0.72, HR[1] * 0.62, HR[2] * 0.48], MAT.skin, 'head'));
  if (look.faceCheek) headParts.push(ellipsoid(head, [0, HC[1] + HR[1] * 0.22, HC[2] - 3.0], [HR[0] * 0.84, HR[1] * 0.62, HR[2] * 0.42], MAT.skin, 'head'));
  if (look.faceNose) headParts.push(ellipsoid(head, [0, HC[1] + HR[1] * (look.headForm === 'cranium' ? 0.98 : 0.98) + 0.1, HC[2] - 2.2], [0.75, 1.0, 0.8], MAT.skin, 'head'));
  const skull = headParts[0];
  if (headParts.length > 1) { const ds = headParts.map((pp) => pp.d.bind(pp)); skull.d = (pp) => ds.slice(1).reduce((a, fn) => smin(a, fn(pp), 1.6), ds[0](pp)); }
  parts.push(skull);
  // 귀
  for (const s of [-1, 1]) parts.push(ellipsoid(head, [s * (HR[0] - 0.3), 0.4, HC[2] - 0.8], [1.1, 1.4, 1.9], MAT.skin, 'head'));
  // 머리카락 — 두피 + 1.3칸(정수리 + 2) 큰 타원을 덮을 자리만
  const hm = hairMask(look.hairStyle, look.sex);
  // 정수리 머리숱 — 첫 시안은 +2칸(세로로 길어 보였다) · 새 모양은 +1칸
  const topV = hs === 'oval' ? 2.0 : hs === 'oval2' ? 1.5 : 1.1, topO = hs === 'oval' ? 1.2 : hs === 'oval2' ? 0.8 : 0.5;
  const HRh = [HR[0] + 1.2, HR[1] + 1.3, HR[2] + topV];
  const hair = ellipsoid(head, [0, -0.2, HC[2] + topO], HRh, MAT.hair, 'hair', 3, undefined, HN);
  const hairD = hair.d;
  const cranium = (look.headForm ?? 'ellipse') === 'cranium';
  const skullD = skull.d.bind(skull);
  const flare = look.hairStyle === 'bob' || look.hairStyle === 'long';
  hair.d = (p) => {
    const q = hair.local(p);
    // 단발 · 긴 머리는 아래로 갈수록 바깥으로 살짝 퍼진다
    // 뒤통수 + 얼굴 머리(346)는 머리카락이 두피 모양을 따라 한 겹 덮는다 — 큰 공 하나로 덮으면 옆모습이 바둑알처럼 둥글어진다
    let d = cranium ? skullD(p) - (1.0 + 0.55 * Math.max(0, q[2]) / HRh[2] + (q[1] < 0 ? 0.25 : 0)) : hairD(p);
    // 머리 뭉치 — 정수리에서 내려오는 결(경도 방향 골)이 법선을 흔들어 명암 줄이 선다
    const az = Math.atan2(q[0], q[1]);
    d -= 0.32 * Math.max(0, Math.cos(az * 7 + (q[2] > 0 ? 0 : 0.6)));
    if (flare && q[2] < -2) d -= Math.min(1.6, (-2 - q[2]) * 0.22);
    if (look.hairStyle === 'long' && q[2] < -HR[2] * 0.9) {
      // 어깨 아래로 내려오는 뒷머리 자락
      const dz = -HR[2] * 0.9 - q[2];
      d = Math.max(Math.abs(q[0]) - 6.4, Math.abs(q[1] + 3.2) - 3.4, dz - 9);
    }
    if (!hm([q[0], q[1] - 0.2, q[2] + topO], HR)) return Math.max(d, 0.6);
    return d;
  };
  hair.local0 = hair.local;
  parts.push(hair);
  if (look.hat === 'cap') {
    const cap = ellipsoid(head, [0, 0.1, HC[2] + 1.6], [HR[0] + 1.6, HR[1] + 1.6, HR[2] + 0.4], MAT.hat, 'hat', 4);
    const capD = cap.d;
    cap.d = (p) => { const q = cap.local(p); return q[2] < 1.2 ? Math.max(capD(p), 1.2 - q[2]) : capD(p); };
    parts.push(cap);
    parts.push(roundBox(head, [0, HR[1] + 1.6, HC[2] + 2.6], [6.4, 3.2, 0.8], 0.6, MAT.hat, 'hat', 4));   // 챙
  }

  }
  // 팔 — 어깨 → 팔꿈치 → 손(엄지 따로)
  const shX = (f ? 6.0 : look.maleWide ? 7.1 : 6.7) * bw;
  /** 팔 관절 자리(어깨 · 팔꿈치 틀 · 손) — 그리기와 371(3) 역운동학이 같이 쓴다 */
  const armJoints = (s, A) => {
    const sh = child(torso, mul(Ry(-s * A.abduct), Rx(A.swing)), [s * shX, 0, 12.6 + P.breath * 0.5]);
    const elbow = child(sh, A.rot ? mul(Rz(s * A.rot), Rx(A.elbow)) : Rx(A.elbow), [0, 0, -5.4]);   // 359(5) rot = 위팔 안쪽 돌림(아래팔이 배 앞으로 — 우산 쥔 손)
    return { sh, elbow, hand: at(elbow, [0, 0.2, -5.9]) };
  };
  /** 손을 목표 자리에 붙이고 팔꿈치는 tuck 가까이 두는 팔 각도(두 마디 + 위팔 돌림 — 성긴 격자에서 찾고 다듬는다) */
  const reachArm = (cs, tgt, tuck) => {
    const cost = (A) => { const j = armJoints(cs, A), e = sub(j.hand, tgt), q = sub(at(j.elbow, [0, 0, 0]), tuck); return dot(e, e) + 0.12 * dot(q, q); };
    let best = { swing: 30, abduct: -10, elbow: 80, rot: 20 }, bc = cost(best);
    for (let sw = -20; sw <= 100; sw += 10) for (let ab = -60; ab <= 30; ab += 10) for (let el = 10; el <= 150; el += 10) for (let ro = -10; ro <= 80; ro += 15) {
      const A = { swing: sw, abduct: ab, elbow: el, rot: ro }, c = cost(A);
      if (c < bc) { bc = c; best = A; }
    }
    for (const st of [5, 2, 1, 0.5]) for (let it = 0; it < 6; it++) for (const k of ['swing', 'abduct', 'elbow', 'rot']) for (const d of [-st, st]) {
      const A = { ...best, [k]: best[k] + d }, c = cost(A);
      if (c < bc) { bc = c; best = A; }
    }
    return best;
  };
  // 409(9) 자전거 — 두 손은 손잡이에
  if (P.ride) for (const cs of [-1, 1]) P[cs < 0 ? 'armL' : 'armR'] = reachArm(cs, [cs * BIKE.gripX, BIKE.barY - 0.6, BIKE.barZ + 0.8], [cs * (shX + 2.2), 1.5, BIKE.barZ - 1]);
  // 371(3) 감기 — 감는 손을 릴 핸들 손잡이 자리에 붙인다(사용자 「릴링하는 팔의 위치가 너무 앞으로만 뻗어있네 … 릴 쪽으로 붙여야」).
  //   대 쥔 손 → 대 방향(조준 앞 52° 위 · 쥔 손 쪽으로 조금) → 릴 몸(손 바로 앞 · 대 아래) → 핸들 축(감는 손 쪽 옆) → 손잡이가 넉 자리(위 · 앞 · 아래 · 뒤)를 돈다.
  //   감는 팔 각도는 손이 손잡이에 닿고 팔꿈치가 옆구리 가까이 오도록 찾는다(두 마디 + 위팔 돌림).
  if (HK0 === 'rod' && P.fishing && P.crankPhase != null) {
    const rs = lefty ? 1 : -1, cs = -rs, ck = cs < 0 ? 'armL' : 'armR';
    const RH = armJoints(rs, P[rs < 0 ? 'armL' : 'armR']).hand;
    const tw = (v) => { const w = ap(torso.R, v), l = len(w) || 1; return [w[0] / l, w[1] / l, w[2] / l]; };
    const th = (52 * Math.PI) / 180, rd = tw([rs * 0.12, Math.cos(th), Math.sin(th)]);
    const dn0 = [0, 0, -1], dp = sub(dn0, scl(rd, dot(dn0, rd))), dl = len(dp) || 1, dn = scl(dp, 1 / dl);
    const side = tw([cs, 0, 0]);
    const reel = add(add(RH, scl(rd, 1.2)), scl(dn, 2.6));
    const axis = add(reel, scl(side, 2.8)), ph = ((P.crankPhase % 4) * Math.PI) / 2;
    const knob = add(axis, add(scl(scl(dn, -1), 2.0 * Math.cos(ph)), scl(rd, 2.0 * Math.sin(ph))));   // 0 = 위(12시) · 1 = 앞 · 2 = 아래 · 3 = 뒤
    const tgt = add(knob, scl(side, 0.9));   // 손 가운데는 손잡이 바깥쪽
    const tuck = at(torso, [cs * shX * 0.92, 1.6, 7.4]);   // 옆구리 앞 — 팔꿈치가 머물 자리
    P[ck] = reachArm(cs, tgt, tuck);
  }
  const arm = (s, A) => {
    const { sh, elbow } = armJoints(s, A);
    const wrist = at(elbow, [0, 0, -4.8]);
    const S = at(sh, [0, 0, 0]), E = at(elbow, [0, 0, 0]);
    // 351 ② 소매 — 반팔(티) · 긴팔(셔츠는 걷어 팔뚝 위까지 · 후드 · 니트는 손목까지) · 점퍼는 겉옷 색으로 손목까지
    const upperT = SK === undefined ? 0.85 : SK === 'tee' ? 0.55 : SK === 'none' ? -1 : 1.01;
    const foreT = SK === 'hoodie' || SK === 'knit' ? 0.9 : SK === 'shirt' ? 0.22 : -1;
    const sleeve = (p, part) => (outfit !== 'clothes' ? MAT.skin : LONG_SLEEVE_OUTER ? MAT.outer : part.t(p) < upperT ? MAT.shirt : MAT.skin);
    const fore = (p, part) => (outfit !== 'clothes' ? MAT.skin : LONG_SLEEVE_OUTER && part.t(p) < 0.9 ? MAT.outer : part.t(p) < foreT ? MAT.shirt : MAT.skin);
    const puff = !bare && OK === 'padding' ? 0.45 : 0;   // 359 패딩 소매는 두툼하게
    parts.push(capsule(S, E, 2.1 * bw + puff, 1.8 * bw + puff, MAT.shirt, s < 0 ? 'armL' : 'armR', 1, sleeve));
    parts.push(capsule(E, wrist, 1.6 + puff, 1.45 + puff * 0.6, MAT.skin, s < 0 ? 'armL' : 'armR', 1, fore));
    const hand = at(elbow, [0, 0.2, -5.9]);
    const handMat = look.gloves && outfit === 'clothes' ? MAT.glove : MAT.skin;
    parts.push(ellipsoid(frame(elbow.R, hand), [0, 0, 0], [1.75, 1.75, 1.9], handMat, s < 0 ? 'armL' : 'armR'));
    // 엄지 — 손 앞쪽 · 몸 쪽으로 한 칸 튀어나온다
    parts.push(ellipsoid(frame(elbow.R, hand), [-s * 0.9, 1.6, 0.5], [0.8, 0.9, 0.9], handMat, s < 0 ? 'armL' : 'armR'));
    return { hand, elbow };
  };
  const armL = arm(-1, P.armL), armR = arm(1, P.armR);
  const hands = { L: armL.hand, R: armR.hand };
  // 351 ② 배낭 — 등판 + 어깨끈 둘
  if (look.pack && outfit === 'clothes') {
    parts.push(roundBox(torso, [0, chestY - chestD * bw - 1.7, 8.4], [3.9 * bw, 1.9, 4.6], 1.2, MAT.pack, 'pack', 2));
    for (const sx of [-1, 1]) {
      const a = at(torso, [sx * 2.5 * bw, chestY - chestD * bw * 0.6, 13.6]), b = at(torso, [sx * 2.7 * bw, chestY + chestD * bw * 0.5, 13.4]), c = at(torso, [sx * 2.9 * bw, chestY + chestD * bw + 0.2, 6.6]);
      parts.push(capsule(a, b, 0.6, 0.6, MAT.pack, 'pack', 2), capsule(b, c, 0.6, 0.55, MAT.pack, 'pack', 2));
    }
  }
  // 359(5) 우산 · 360 세워 든 낚싯대 — 쥔 손 · 대 방향(몸 기준 · 쥔 손 쪽으로 거울) · 머리 가운데(갓 높이 · 가림 기준)
  const carrySide = umbSide || (rodCarry ? (lefty ? 1 : -1) : 0);
  const umbrella = carrySide ? (() => {
    const g = hands[carrySide < 0 ? 'L' : 'R'], d = UMB_HOLD.dir, n = Math.hypot(d[0], d[1], d[2]);
    return { kind: umbSide ? 'umbrella' : 'rod', reel: look.reel ?? 'spin', side: carrySide, grip: [...g], dir: [d[0] * carrySide / n, d[1] / n, d[2] / n], headC: [...head.o] };
  })() : null;
  // 351 ② 오른손에 든 것 — 팔뚝 틀 기준(손바닥 앞 · 팔뚝 반대쪽으로 세운다)
  const HK = rodCarry ? 'none' : HK0;   // 세워 든 낚싯대는 `umbrella.mjs`가 그린다
  let rodHand = null;   // 362 낚시 자세 — 낚싯대를 쥔 손(그 사람의 오른손)
  if (HK !== 'none') {
    // 360 그 사람의 오른손 = 모형 왼팔(−x) — 손바닥 앞 방향의 가로 성분도 거울
    const H = lefty ? hands.R : hands.L, eR = (lefty ? armR : armL).elbow.R, mx = lefty ? 1 : -1;   // 371(2) 왼손이면 모형 오른팔(+x)
    const dirL = (v) => { const w = ap(eR, [mx * v[0], v[1], v[2]]), l = len(w) || 1; return [w[0] / l, w[1] / l, w[2] / l]; };
    const fwd = dirL([0.25, 1.6, 0.75]), down = dirL([0, 0, -1]);
    const pt = (k) => add(H, scl(fwd, k));
    if (HK === 'rod') {
      // 362 낚시 자세의 낚싯대는 복셀로 짓지 않는다 — 쥔 손 자리만 남기고, 실제 길이의 대 · 릴 · 줄 · 채비는
      //   게임이 조준 방향 · 힘대로 그린다(`scenes/field/RodCastView.ts` · 손 자리 = 굽기가 남긴 칸 알파 `UMB_A_ROD_HAND`)
      rodHand = [...H];
    } else if (HK === 'net' || HK === 'gaff') {
      const L0 = HK === 'net' ? 10 : 12;
      parts.push(capsule(pt(-2.4), pt(L0), 0.85, 0.8, MAT.held2, 'held', 3));
      if (HK === 'net') {
        const C = pt(L0 + 2.6), up = dirL([0, 0, 1]);
        parts.push({ part: 'held', mat: MAT.held2, prio: 3, d(p) { const v = sub(p, C), a = dot(v, up), rr = Math.hypot(len(v) ** 2 - a * a > 0 ? Math.sqrt(len(v) ** 2 - a * a) : 0); return Math.hypot(rr - 2.5, a) - 0.8; } });
        parts.push(ellipsoid(frame(eR, add(C, [0, 0, -2.0])), [0, 0, 0], [2.2, 2.2, 2.0], MAT.held3, 'held', 3));
      } else parts.push(capsule(pt(L0), add(pt(L0 + 0.8), scl(down, 2.2)), 0.85, 0.8, MAT.held, 'held', 3));   // 갈고리
    } else if (HK === 'crate') {
      parts.push(roundBox(frame(root.R, add(H, [0, 0, -2.6])), [0, 0, 0], [3.6, 2.6, 2.8], 0.7, MAT.held4, 'held', 3));
    } else if (HK === 'umbrella') {
      // 359(5) 우산은 복셀로 짓지 않는다 — 쥔 손 자리 · 대 방향만 넘기고 `umbrella.mjs`가 대 · 손잡이 · 갓을 방향마다 수식으로 그린다
      //   (대가 머리 뒤를 지나 머리 위로 나오는 모습은 복셀 가림으로는 안 된다 — 큰 머리가 어깨까지 덮어 곧은 대가 머리를 꿰뚫는다)
    } else if (HK === 'can') {
      parts.push(roundBox(frame(root.R, add(H, [0, 0, -2.7])), [0, 0, 0], [1.9, 1.9, 2.2], 1.4, MAT.held4, 'held', 3));
    }
  }

  // 373 C(2) 허리에 찬 뜰채 · 갸프 — 골반 옆 홀더에서 아래 · 뒤로 비스듬히(그 사람의 왼쪽 = 모형 +x)
  //   뜰채 = 접은 테(옆으로 세운 고리 + 그물) 아래로 줄인 자루 · 갸프 = 줄인 자루 위 갈고리
  if (outfit === 'clothes') for (const [kind, s] of [[look.waistL, 1], [look.waistR, -1]]) {
    if (kind !== 'net' && kind !== 'gaff') continue;
    const x = s * 6.5 * bw, T = (v) => at(torso, v);
    parts.push(roundBox(torso, [s * 5.6 * bw, -0.9, 4.3], [1.0, 1.5, 1.2], 0.4, MAT.held, 'torso', 3));   // 홀더 고리
    if (kind === 'net') {
      parts.push(capsule(T([x, -1.2, 3.4]), T([x + s * 0.5, -2.8, -6.4]), 0.9, 0.85, MAT.held2, 'torso', 3));
      const C = T([x + s * 0.2, -1.9, 7.4]), nrm = ap(torso.R, [1, 0, 0]);
      parts.push({ part: 'torso', mat: MAT.held2, prio: 3, d(p) { const v = sub(p, C), a = dot(v, nrm), rr = Math.sqrt(Math.max(0, dot(v, v) - a * a)); return Math.hypot(rr - 3.3, a) - 0.8; } });
      parts.push(ellipsoid(frame(torso.R, C), [0, 0, 0], [0.8, 2.9, 2.9], MAT.held3, 'torso', 2));
    } else {
      const top = T([x, -0.4, 6.6]);
      parts.push(capsule(T([x + s * 0.45, -2.2, -5.0]), top, 0.9, 0.85, MAT.held, 'torso', 3));
      const bend = T([x, 1.4, 7.8]), tip = T([x, 2.3, 5.8]);
      parts.push(capsule(top, bend, 0.8, 0.75, MAT.held2, 'torso', 3), capsule(bend, tip, 0.75, 0.55, MAT.held2, 'torso', 3));
    }
  }

  // 다리 — 골반(숙임 없음) 엉덩이 → 무릎 → 발목 → 신발(발바닥은 늘 수평에 가깝게)
  const leg = (s, Lg) => {
    const hip = child(root, Rx(Lg.swing), [s * 2.9 * bw, 0, 1.4]);
    const knee = child(hip, Rx(-Lg.knee), [0, 0, -7.2]);
    const ankle = at(knee, [0, 0, -6.9]);
    const H = at(hip, [0, 0, 0]), K = at(knee, [0, 0, 0]);
    // 351 ② 바지 · 신발 종류 — 반바지(허벅지 위 0.62) · 치마 · 가슴 장화(다리 · 발까지 한 벌) · 장화(정강이 0.3부터) · 부츠(0.62부터)
    const legClothes = outfit === 'clothes';
    const thighMat = bare ? () => MAT.skin : outfit === 'under' ? (p, part) => (part.t(p) < 0.32 ? MAT.pants : MAT.skin)
      : PK === 'shorts' ? (p, part) => (part.t(p) < 0.62 ? MAT.pants : MAT.skin) : PK === 'none' ? () => MAT.skin : undefined;
    const bootFrom = PK === 'waders' ? -1 : FK === 'rubber' ? 0.3 : FK === 'boots' ? 0.62 : 2;
    const shinCloth = legClothes && PK !== 'shorts' && PK !== 'skirt' && PK !== 'none';
    const shinMat = (p, part) => (!legClothes ? MAT.skin : PK === 'waders' ? MAT.pants : part.t(p) > bootFrom ? MAT.shoe : shinCloth ? MAT.pants : MAT.skin);
    parts.push(capsule(H, K, 2.7 * bw, 2.3 * bw, legClothes ? MAT.pants : MAT.skin, s < 0 ? 'legL' : 'legR', 1, thighMat));
    const shin = capsule(K, ankle, 2.25 * bw, 2.0, legClothes ? MAT.pants : MAT.skin, s < 0 ? 'legL' : 'legR', 1, shinMat);
    parts.push(shin);
    if (legClothes && (FK === 'rubber' || PK === 'waders') ) {
      // 장화 목 — 정강이를 한 겹 넉넉히 감싼다
      const from = PK === 'waders' ? 0.45 : 0.3;
      parts.push({ part: s < 0 ? 'legL' : 'legR', mat: PK === 'waders' ? MAT.pants : MAT.shoe, prio: 2, d: (p) => Math.max(shin.d(p) - 0.45, from - shin.t(p)) });
    }
    const footF = frame(mul(root.R, Rx(Lg.foot)), ankle);
    const footMat = !legClothes || FK === 'none' ? MAT.skin : PK === 'waders' ? MAT.pants : MAT.shoe;
    const shoe = roundBox(footF, [0, 1.1, -1.7], [2.0, 3.1, 1.5], 1.1, MAT.shoe, s < 0 ? 'footL' : 'footR', 2,
      (p, part) => (footMat === MAT.skin ? MAT.skin : part.local(p)[2] < -0.75 ? MAT.sole : footMat));
    parts.push(shoe);
  };
  leg(-1, P.legL); leg(1, P.legR);
  if (P.ride) bikeParts(parts, P.ride);
  bodyScale(parts, look);
  // 358 나이 체형 — 줄인 몸 안의 쥔 손 자리도 같은 공간으로(머리는 그대로)
  if (umbrella && look.body) { const [kx, ky, kz] = look.body, g = umbrella.grip; umbrella.grip = [g[0] * kx, g[1] * ky, BODY_PIVOT_Z + (g[2] - BODY_PIVOT_Z) * kz]; }
  if (rodHand && look.body) { const [kx, ky, kz] = look.body, g = rodHand; rodHand = [g[0] * kx, g[1] * ky, BODY_PIVOT_Z + (g[2] - BODY_PIVOT_Z) * kz]; }
  const rodGrip = rodHand ? { hand: rodHand, headC: [...head.o] } : null;

  if (sdOut) return { parts, ...sdOut, head, hands, umbrella, rodGrip };
  // 눈 자리(머리 틀) — 굽기에서 그리는 눈 · 홍조의 기준점
  const eyeZ = hs === 'oval' ? -0.6 : -1.3;
  // 눈 간격 — 얼굴 가운데에서 눈 중심까지(칸). 1 · 2차 = 2.9
  const gap = look.eyeGap ?? 2.9, ey = Math.sqrt(Math.max(0.2, 1 - (gap / HR[0]) ** 2));
  const fy = (look.headForm ?? 'ellipse') === 'cranium' ? 1.0 : 1;   // 얼굴 앞면 깊이(두 덩어리 머리는 얼굴이 앞으로 나온다)
  const eyes = [-1, 1].map((s) => ({ s, p: at(head, [s * gap, HC[1] + HR[1] * ey * fy, HC[2] + eyeZ]), n: ap(head.R, [s * gap / HR[0], ey, 0]) }));
  // 입 자리 — 눈 아래 · 얼굴 가운데
  const mouth = { p: at(head, [0, HC[1] + HR[1] * 0.86 * fy + (look.faceCheek ? 0.5 : 0), HC[2] - 4.6]), n: ap(head.R, [0, 0.95, -0.3]) };
  return { parts, eyes, mouth, head, hands, umbrella, rodGrip };
}

/** 복셀 격자 — 칸마다 재질 · 부품 · 법선(SDF 기울기) */
export const GRID = { x0: -24, y0: -24, z0: 0, w: 48, d: 48, h: 80 };   // 359(2) 우산 갓이 머리 위로 올라가게 64 → 80(빈 덩이는 건너뛴다)   // 351 ② 손에 든 낚싯대 · 뜰채가 들어가게 ±16 → ±24
export function voxelize(built, { eyeVoxels = false } = {}) {
  const { parts } = built;
  const { x0, y0, z0, w, d, h } = GRID;
  const mat = new Uint8Array(w * d * h), part = new Array(w * d * h).fill(null), nrm = new Float32Array(w * d * h * 3);
  const reg = built.regionAt ? new Uint8Array(w * d * h) : null;   // 346(5) 머리 영역 번호(REGIONS)
  const partIds = {};
  // 351 ② 빈 덩이 건너뛰기 — 4칸 덩이 가운데에서 모든 부품까지 거리가 덩이 반 대각선(3.46)보다 넉넉히 멀면 덩이째 비운다.
  //   격자를 넓힌(손에 든 낚싯대 · 뜰채) 뒤에도 굽는 시간이 늘지 않게. 거리 함수가 늘어난 곳(다발 y × 1.35)을 생각해 1.7배 여유
  const B = 4, skip = new Uint8Array(Math.ceil(w / B) * Math.ceil(d / B) * Math.ceil(h / B));
  const bw0 = Math.ceil(w / B), bd0 = Math.ceil(d / B);
  for (let bz = 0; bz < Math.ceil(h / B); bz++) for (let by = 0; by < bd0; by++) for (let bx = 0; bx < bw0; bx++) {
    const c = [x0 + bx * B + B / 2, y0 + by * B + B / 2, z0 + bz * B + B / 2];
    let m = 1e9; for (const pt of parts) { const dd = pt.d(c); if (dd < m) m = dd; if (m < 5.9) break; }
    if (m >= 5.9) skip[(bz * bd0 + by) * bw0 + bx] = 1;
  }
  for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    if (skip[(((z / B) | 0) * bd0 + ((y / B) | 0)) * bw0 + ((x / B) | 0)]) continue;
    const p = [x0 + x + 0.5, y0 + y + 0.5, z0 + z + 0.5];
    let best = null, bd = 0, bp = -1;
    for (const pt of parts) {
      const dd = pt.d(p);
      if (dd > 0) continue;
      if (pt.prio > bp || (pt.prio === bp && dd < bd)) { best = pt; bd = dd; bp = pt.prio; }
    }
    if (!best) continue;
    const i = (z * d + y) * w + x;
    mat[i] = best.matAt ? best.matAt(p, best) : best.mat;
    part[i] = best.part;
    partIds[best.part] = 1;
    if (reg && (best.part === 'head' || best.part === 'neck' || best.part === 'hair' || best.part === 'ear')) reg[i] = best.part === 'hair' ? 9 : built.regionAt(p);
    const e = 0.5;
    const g = [best.d([p[0] + e, p[1], p[2]]) - best.d([p[0] - e, p[1], p[2]]), best.d([p[0], p[1] + e, p[2]]) - best.d([p[0], p[1] - e, p[2]]), best.d([p[0], p[1], p[2] + e]) - best.d([p[0], p[1], p[2] - e])];
    const gl = len(g) || 1;
    nrm[i * 3] = g[0] / gl; nrm[i * 3 + 1] = g[1] / gl; nrm[i * 3 + 2] = g[2] / gl;
  }
  if (eyeVoxels) {
    // 층 쌓기 시안용 — 머리 앞면 칸에 눈을 칠한다
    for (const e of built.eyes) for (const dz of [0, -1]) {
      for (let k = 0; k < 4; k++) {
        const q = add(e.p, scl(e.n, -k * 0.6));
        const x = Math.floor(q[0] - x0), y = Math.floor(q[1] - y0), z = Math.floor(q[2] + dz - z0);
        const i = (z * d + y) * w + x;
        if (mat[i] === MAT.skin) { mat[i] = MAT.eye; break; }
      }
    }
  }
  return { mat, part, nrm, reg, ...GRID };
}


// ─────────────────────────────────────────────────────────────
// 346(5) SD 초안 머리 — 참고 그림(캐릭터 기초 드로잉)의 영역대로: 이마 · 뒤통수 · 눈 · 코 · 입 · 턱 · 목 · 귀
//  머리 틀 좌표(C 기준): x 오른쪽 · y 앞 · z 위. y = 0 이 「옆 중심선」 — 앞(얼굴)과 뒤(뒤통수)의 두께를 따로 둔다
//  look: headSize(배율) · foreD(이마 · 얼굴 앞 두께) · backD(뒤통수 두께) · eyeZ(눈 높이) · noseZ · mouthZ · chinLen
//        neckLen(목 길이 — 머리 틀이 그만큼 올라간다) · earY(귀 앞뒤 — 음수 = 중심선 뒤) · earZ · earS(귀 크기)
//        hairFit(taper 끝으로 갈수록 얇게 | edge 두께 그대로 · 경계선만 그늘) · earShow(true 귀 보이게 | false 가리게)
// ─────────────────────────────────────────────────────────────
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const SD_DEFAULTS = { mouthY: 0, headSize: 1, foreD: 7.2, backD: 8.8, eyeZ: -1.3, noseZ: -3.6, mouthZ: -5.4, chinLen: 0.5, neckLen: 1, earY: -1.4, earZ: -2.4, earS: 1, hairFit: 'taper', earShow: true, longThick: 'width', longShape: 'straight' };
export const REGIONS = ['', '이마', '뒤통수', '눈', '코', '입 · 턱', '목', '귀', '중심선', '머리카락'];
function buildSdHead(head, torso, look, parts, P) {
  const L = { ...SD_DEFAULTS, ...Object.fromEntries(Object.entries(look).filter(([k, v]) => k in SD_DEFAULTS && v !== undefined)) };
  const s = L.headSize;
  const RX = 7.9 * s, RZt = 8.7 * s, RZb = 8.4 * s, FD = L.foreD * s, BD = L.backD * s, n = 2.3;
  const C = [0, 0, RZb - 0.1];             // 턱 끝을 머리 틀 원점(목 위)에 맞춘다 — 머리 크기를 바꿔도 몸은 그대로
  const Ri = tr(head.R);
  const loc = (p) => sub(ap(Ri, sub(p, head.o)), C);
  const toW = (q) => at(head, add(q, C));
  const dirW = (v) => ap(head.R, v);
  // 반지름 — 높이(z)마다 앞 · 뒤 · 옆이 다르다: 턱은 뒤로 들어가고 · 뒤통수 아래는 목덜미로 좁아진다
  const rFront = (z) => FD * (1 - 0.2 * sstep(-1.5 * s, -RZb * 0.98, z));
  const rBack = (z) => BD * (1 - 0.42 * sstep(-RZb * 0.12, -RZb * 0.98, z)) * (1 - 0.06 * sstep(RZt * 0.4, RZt, z));
  const rSide = (z) => RX * (1 - 0.2 * sstep(-RZb * 0.35, -RZb, z));
  const skullK = (q) => {
    const z = q[2], rz = z > 0 ? RZt : RZb, ry = q[1] >= 0 ? rFront(z) : rBack(z), rx = rSide(z);
    return [(Math.abs(q[0] / rx) ** n + Math.abs(q[1] / ry) ** n + Math.abs(z / rz) ** n) ** (1 / n), Math.min(rx, ry, rz)];
  };
  const skullD = (q) => { const [k, m] = skullK(q); return (k - 1) * m; };
  // 앞 얼굴면 y — x · z 자리에서 바깥 면까지
  const frontYF = (FDv, x, z) => { const rz = z > 0 ? RZt : RZb; const t = 1 - Math.abs(x / rSide(z)) ** n - Math.abs(z / rz) ** n; return FDv * (1 - 0.2 * sstep(-1.5 * s, -RZb * 0.98, z)) * Math.max(0, t) ** (1 / n); };
  const frontY = (x, z) => frontYF(FD, x, z);
  const ell = (c, r) => (q) => len([(q[0] - c[0]) / r[0], (q[1] - c[1]) / r[1], (q[2] - c[2]) / r[2]]) * Math.min(r[0], r[1], r[2]) - Math.min(r[0], r[1], r[2]);
  // 코 · 입(파인 자리) · 턱 끝
  const noseC = [0, frontY(0, L.noseZ) + 0.75, L.noseZ], noseD = ell(noseC, [0.85, 1.25, 0.95]);
  // 입 부분 두께(mouthY · 346(9) 사용자 지정 자리 — 코 밑 ~ 턱 위 옆 윤곽) — + 앞으로 덩어리를 더하고 · − 그만큼 깎아 들인다. 입 홈은 바뀐 앞면을 따른다
  const mzC = L.mouthZ - 0.4, mzR = [2.5, 1.2, 1.9];
  const muzzleAdd = L.mouthY > 0 ? ell([0, frontY(0, mzC) - mzR[1] + L.mouthY, mzC], mzR) : null;
  const muzzleCut = L.mouthY < 0 ? ell([0, frontY(0, mzC) + 1.6 + L.mouthY, mzC], [2.8, 1.6, 2.1]) : null;
  const mouthC = [0, frontY(0, L.mouthZ) + 0.45 + L.mouthY, L.mouthZ], mouthCut = ell(mouthC, [1.9, 1.2, 0.6]);
  // 턱 끝 — chinMode: hang(5차 — 머리 아래 선보다 처진다 → 옆에서 목젖처럼 보였다) · inside(머리 아래 선 안) · smooth(inside + 목과 부드럽게 이어 턱밑 선이 한 줄)
  const cm = look.chinMode ?? 'hang';
  const chinZ = cm === 'hang' ? -RZb * 0.84 - L.chinLen * 0.6 : -RZb * 0.74 - L.chinLen * 0.4;
  const chinC = [0, frontY(0, chinZ) - 0.2 + L.chinLen * 0.4, chinZ], chinD = ell(chinC, [2.3, 1.8, cm === 'hang' ? 1.4 + L.chinLen * 0.4 : 1.2 + L.chinLen * 0.3]);
  const faceD = (q) => {
    let d = skullD(q); d = smin(d, chinD(q), 1.2);
    if (muzzleAdd) d = smin(d, muzzleAdd(q), 1.0);
    if (muzzleCut) d = Math.max(d, -muzzleCut(q));
    d = Math.max(d, -mouthCut(q)); return Math.min(d, noseD(q));
  };
  // 귀 — 옆 중심선 뒤(earY < 0)에 붙는다
  const earC = (sx) => [sx * (rSide(L.earZ) * 0.97 + 0.15), L.earY, L.earZ], earR = [1.05 * L.earS, 1.5 * L.earS, 2.1 * L.earS];
  const earD = [ell(earC(-1), earR), ell(earC(1), earR)];
  // 목 — 중심선 뒤 · 몸통 위에서 턱 아래로
  const neckTop = toW([0, -BD * 0.28, -RZb * 0.7]), neckBot = at(torso, [0, -0.4, 13.2]);
  const neck = capsule(neckBot, neckTop, 2.35, 2.05, MAT.skin, 'neck', 1);   // 346(15) 목은 머리와 따로 — 「머리가 몸 위」 · 턱 밑선이 목에 걸려 턱이 옷깃까지 처져 보였다
  parts.push(neck);
  const headPart = { part: 'head', mat: MAT.skin, prio: 1, d: cm === 'smooth' ? (p) => smin(faceD(loc(p)), neck.d(p), 1.8) : (p) => faceD(loc(p)) };
  parts.push(headPart);
  const hairStyle = look.hairStyle ?? 'short', showEar = hairStyle === 'buzz' || hairStyle === 'none' || L.earShow;
  // 귀 — 바깥 테는 피부 · 가운데(귓구멍 둘레)는 한 단 짙은 피부
  [-1, 1].forEach((sx, k) => {
    const c = earC(sx);
    parts.push({ part: 'ear', mat: MAT.skin, prio: showEar ? 4 : 1, d: (p) => earD[k](loc(p)),
      matAt: (p) => { const q = loc(p); return Math.abs(q[1] - c[1]) < earR[1] * 0.42 && Math.abs(q[2] - c[2] + 0.2) < earR[2] * 0.4 ? MAT.earIn : MAT.skin; } });
  });
  // 머리카락 — 두피를 한 겹 덮는다(띄운 공이 아니다). 두께는 정수리가 두껍고, hairFit = taper면 머리카락 끝(앞머리 · 옆머리 · 목덜미)으로 갈수록 0에 가까워져 턱이 없다
  const regionAt0 = (q) => {
    for (const ed of earD) if (ed(q) < 0.35) return 7;
    if (noseD(q) < 0.2) return 4;
    if (Math.abs(q[1]) < 0.5) return 8;
    if (q[1] < 0) return skullD(q) > 0.6 ? 6 : 2;
    if (q[2] > L.eyeZ + 1.8 * s) return 1;
    if (q[2] > L.eyeZ - 1.4 * s) return 3;
    if (q[2] > L.noseZ - 1.0) return 4;
    return skullD(q) > 0.6 && q[2] < -RZb * 0.9 ? 6 : 5;
  };
  // 349 — 묶은 머리(포니테일 · 낮게 묶음 · 트윈테일 · 똥머리 · 상투 · 땋은 머리)는 두피를 짧은 머리처럼 덮고 부속을 붙인다 · 곱슬은 단발 바탕에 물결
  const TIED = new Set(['pony', 'ponyLow', 'twin', 'bun', 'topknot', 'braid']);
  const hs = TIED.has(hairStyle) ? 'short' : hairStyle === 'curly' ? 'bob' : hairStyle;
  if (hairStyle !== 'none') {
    const mask0 = hairMask(hs, look.sex, false, look.fringeLift ?? 0), R = [RX, FD, RZt];
    const earZone = (q) => Math.abs(q[0]) > RX * 0.55 && Math.abs(q[1] - L.earY) < 2.0 * L.earS + 0.4 && q[2] < L.earZ + 2.3 * L.earS && q[2] > L.earZ - 2.6 * L.earS;
    const earFront = (q) => Math.abs(q[0]) > RX * 0.5 && q[1] > L.earY && q[2] < L.earZ + 2.3 * L.earS && q[2] > -RZb * 1.4;
    const mask = (q) => {
      if (hs === 'buzz') return mask0(q, R) && !earZone(q);
      if (hs === 'short' && q[1] < L.earY - 1.2 * L.earS && !earZone(q)) return q[2] > -RZb * 0.74;   // 짧은 머리 뒷머리 — 목덜미까지(감투처럼 뒤통수 가운데서 끊기지 않게)
      // 귀 보이게 — 단발 · 긴 머리는 귀 앞쪽 머리카락을 귀 뒤로 넘긴다
      if (showEar) { if (earZone(q)) return false; if ((hs === 'bob' || hs === 'long') && earFront(q) && q[1] > L.earY - 0.6 * L.earS) return false; }
      else if (hs === 'short' && earZone(q)) return true;    // 짧은 머리 「귀 가림」 — 옆머리가 귀 아래까지
      return mask0(q, R);
    };
    const edge = (q) => { let k = 0; while (k < 6 && mask([q[0], q[1], q[2] - (k + 1) * 0.5])) k++; return k; };   // 아래로 몇 칸 더 머리카락인가(끝까지 거리)
    const fit = L.hairFit;
    const hang = hs === 'bob' || hs === 'long';
    // 349 — 긴 머리: 뒤통수 아래 반쯤에서 시작해 목 뒤를 덮고 어깨에서 정한 폭 · 두께로 등을 타고 내려오는 한 덩어리(붙임머리 판이 아니다).
    //   longThick = both(좌우 · 앞뒤 둘 다) | width(좌우 폭만) | depth(앞뒤 두께만) | old(346 판 — 비교용)
    //   longShape = straight(어깨 폭 그대로 일자 · 끝만 둥글게) | v(아래로 좁아짐) | a(아래로 살짝 퍼짐)
    const LZ = { top: -RZb * 0.35, sh: -RZb * 0.35 - 7.5, end: -RZb * 0.85 - 14 };   // 끝 = 엉덩이 위
    const longMass = (q) => {
      const len = LZ.top - LZ.end, t = clamp01((LZ.top - q[2]) / len), tS = (LZ.top - LZ.sh) / len;
      const wide = L.longThick !== 'depth', deep = L.longThick !== 'width';
      const W0 = rSide(LZ.top) * 0.9, W1 = (wide ? 8.8 : 6.4) * s;
      const fy = -BD * 0.28 - 1.4, D0 = Math.max(1.5, (fy + rBack(LZ.top)) / 2), D1 = deep ? 4.4 : 2.6;
      const u = clamp01((t - tS) / (1 - tS)), e = t < tS ? sstep(0, tS, t) : 1;
      let w = W0 + (W1 - W0) * e, dh = D0 + (D1 - D0) * e;
      if (L.longShape === 'v') { w *= 1 - 0.5 * u; dh *= 1 - 0.25 * u; } else if (L.longShape === 'a') w *= 1 + 0.2 * u;
      if (t > 0.86) w *= Math.sqrt(Math.max(0.06, 1 - ((t - 0.86) / 0.14) ** 2));   // 끝을 둥글게
      const cy = fy - dh;
      const k = (Math.abs(q[0] / w) ** 3 + Math.abs((q[1] - cy) / dh) ** 3) ** (1 / 3);
      let dm = (k - 1) * Math.min(w, dh);
      dm = Math.max(dm, LZ.end - q[2], q[2] - (LZ.top + 3));
      if (t > 0.08) dm -= 0.22 * Math.max(0, Math.cos(q[0] * 1.15 + 0.4)) * clamp01((dh - 1) / 2);   // 머리카락 결(세로 골)
      // 얼굴 양옆 자락 — 귀 뒤에서 어깨 위까지(정면에서 얼굴 양옆으로 내려온 머리)
      const ax = Math.abs(q[0]), sx0 = rSide(-RZb * 0.6) * 0.62;
      const lock = Math.max(sx0 - ax, ax - Math.max(W1 * 0.95, rSide(-RZb * 0.6) + 0.8), q[1] - (L.earY + 0.6), fy - 0.5 - q[1], LZ.sh + 1 - q[2], q[2] - (-RZb * 0.5));
      return Math.min(dm, lock);
    };
    // 늘어뜨린 머리 끝 모양(긴 머리 · 포니테일 · 트윈테일 공통) — t = 묶은 자리 0 … 끝 1
    const tailR = (base, t) => {
      const pinch = 0.55 + 0.45 * sstep(0, 0.14, t);                         // 묶은 자리는 잘록
      const sh = L.longShape === 'v' ? 1 - 0.6 * t : L.longShape === 'a' ? 0.8 + 0.4 * t : 1;
      const end = t > 0.84 ? Math.sqrt(Math.max(0.05, 1 - ((t - 0.84) / 0.16) ** 2)) : 1;
      return base * pinch * sh * end;
    };
    /** 꺾은선을 따라 굵기가 바뀌는 다발 — 앞뒤는 얇게(좌우 폭 쪽으로 두꺼운 머리 — 349 사용자 결정) */
    const strand = (q, pts, base, sq = 1.35) => {
      let tot = 0; const segL = [];
      for (let i = 0; i < pts.length - 1; i++) { const l = len(sub(pts[i + 1], pts[i])); segL.push(l); tot += l; }
      let best = 1e9, acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a0 = pts[i], ab = sub(pts[i + 1], a0), h = clamp01(dot(sub(q, a0), ab) / (segL[i] * segL[i]));
        const c = add(a0, [ab[0] * h, ab[1] * h, ab[2] * h]), dv = sub(q, c);
        const r = tailR(base, (acc + h * segL[i]) / tot);
        best = Math.min(best, Math.hypot(dv[0], dv[1] * sq, dv[2]) - r);
        acc += segL[i];
      }
      return best;
    };
    const ball = (q, c, r, k = [1, 1, 1]) => Math.hypot((q[0] - c[0]) / k[0], (q[1] - c[1]) / k[1], (q[2] - c[2]) / k[2]) - r;
    const TIES = [];                                                       // 머리끈 자리(색칠용)
    let attach = null;
    if (hairStyle === 'pony') {
      const T = [0, -BD * 0.86, RZt * 0.32]; TIES.push(T);
      attach = (q) => Math.min(strand(q, [T, [0, -BD * 1.18, RZt * 0.12], [0, -BD * 1.22, -RZb * 0.7], [0, -BD * 1.05, -RZb * 1.75]], 3.0 * s), ball(q, T, 1.7));
    } else if (hairStyle === 'ponyLow') {
      const T = [0, -BD * 0.82, -RZb * 0.48]; TIES.push(T);
      attach = (q) => Math.min(strand(q, [T, [0, -BD * 1.02, -RZb * 0.85], [0, -BD * 0.98, -RZb * 2.0]], 3.4 * s), ball(q, T, 1.6));
    } else if (hairStyle === 'twin') {
      const Ts = [-1, 1].map((sx) => [sx * RX * 0.9, -BD * 0.38, RZt * 0.12]); TIES.push(...Ts);
      attach = (q) => Math.min(...[-1, 1].map((sx, k) => Math.min(
        strand(q, [Ts[k], [sx * RX * 1.24, -BD * 0.5, -RZb * 0.05], [sx * RX * 1.3, -BD * 0.38, -RZb * 0.9], [sx * RX * 1.2, -BD * 0.32, -RZb * 1.6]], 2.3 * s),
        ball(q, Ts[k], 1.5))));
    } else if (hairStyle === 'bun') {
      const c = [0, -BD * 0.66, RZt * 0.92], T = [0, -BD * 0.52, RZt * 0.58]; TIES.push(T);
      attach = (q) => Math.min(ball(q, c, 5.0 * s, [1, 1, 0.92]) - 0.18 * Math.max(0, Math.cos(Math.atan2(q[0] - c[0], q[1] - c[1]) * 6 + (q[2] - c[2]) * 0.9)), ball(q, T, 1.9));
    } else if (hairStyle === 'topknot') {
      const c = [0, -0.8, RZt * 1.2], T = [0, -0.5, RZt * 0.96]; TIES.push(T);
      attach = (q) => Math.min(ball(q, c, 3.6 * s, [1, 1, 1.15]), ball(q, T, 1.5));
    } else if (hairStyle === 'braid') {
      const T = [0, -BD * 0.82, -RZb * 0.48], n = 9, z0 = -RZb * 0.62, z1 = -RZb * 1.95; TIES.push(T, [0, -BD * 0.86, z1 + 0.4]);
      attach = (q) => {
        let d = ball(q, T, 1.6);
        for (let i = 0; i < n; i++) {                                       // 엇갈린 매듭 — 땋은 결
          const z = z0 + (z1 - z0) * i / (n - 1), w = tailR(2.3 * s, i / (n - 1) * 0.8) / 2.3;
          d = Math.min(d, ball(q, [(i % 2 ? 0.55 : -0.55), -BD * 0.88, z], 1.0, [2.2 * w, 1.5, 1.45]));
        }
        return Math.min(d, ball(q, [0, -BD * 0.86, z1 - 1.2], 1.0, [1.6, 1.2, 1.6]));
      };
    }
    const hatOn = !!look.hat && look.hat !== 'none' && look.hat !== 'headband';   // 359 머리띠는 머리카락을 누르지 않는다
    const hairPart = { part: 'hair', mat: MAT.hair, prio: 3,
      matAt: TIES.length ? (p) => { const q = loc(p); return TIES.some((T) => len(sub(q, T)) < 2.05) ? MAT.hatband : MAT.hair; } : undefined,
      d(p) {
      const q = loc(p);
      const ad = attach ? attach(q) : 1e9;
      if (!mask(q)) return Math.min(Math.max(skullD(q), 0.6), ad);
      let T = 1.0 + 0.6 * clamp01(q[2] / RZt) + (q[1] < 0 ? 0.2 : 0);
      if (!showEar && earZone(q)) T = Math.max(T, 1.6 * L.earS);
      // 346(14) 늘어뜨린 머리(단발 · 긴)는 귀 뒤에서만 아래로 갈수록 두꺼워진다 — 귀 앞 옆머리까지 두꺼워지면 대각선에서 먼 쪽 옆머리가 뺨 밖으로 튀어나왔다
      const frontLock = hang && Math.abs(q[0]) > RX * 0.55 && q[1] > L.earY + 0.6 * L.earS && q[2] < L.eyeZ + 1;
      if (hang && !frontLock) T += Math.min(1.8, Math.max(0, -1.5 - q[2]) * 0.3);
      if (frontLock) T = Math.min(T, 0.7);
      if (fit === 'taper' && !(hang && q[2] < -1)) T *= Math.max(0.12, edge(q) / 6) ** 0.8;
      let d = skullD(q) - T;
      const az = Math.atan2(q[0], q[1]);
      d -= 0.25 * Math.max(0, Math.cos(az * 7 + (q[2] > 0 ? 0 : 0.6))) * clamp01(T - 0.4) * clamp01((RZt - q[2]) / 2.5);   // 정수리(극점)에서는 결을 끈다 — 뾰족 칸 방지
      if (hairStyle === 'long' && L.longThick === 'old') { if (q[2] < -RZb * 0.85) { const dz = -RZb * 0.85 - q[2]; d = Math.min(d, Math.max(Math.abs(q[0]) - 6.2 * s, Math.abs(q[1] + BD * 0.45) - 3.0, dz - 9)); } }
      else if (hairStyle === 'long') d = smin(d, longMass(q), 1.6);
      if (hairStyle === 'curly') d -= 0.9 + 0.8 * Math.max(0, Math.sin(q[0] * 1.45) * Math.sin(q[1] * 1.45 + 1.1) * Math.sin(q[2] * 1.45 + 2.3));   // 곱슬 — 부풀고 물결진 겉
      if (attach) d = smin(d, ad, 0.8);
      // 353 모자를 쓰면 앞머리는 모자 안으로 들어간다(사용자 — 「모자를 쓰면 모자 아래로 앞머리가 나오게 쓰는 경우는 잘 없지」) — 옆 · 뒷머리는 그대로
      if (hatOn && q[1] > 0 && Math.abs(q[0]) < RX * 0.62 && q[2] > L.eyeZ - 0.5 && (look.hat !== 'visor' || q[2] < L.eyeZ + 4.3 * s + 2.0)) d = Math.max(d, 0.6);   // 선캡은 정수리가 열려 있다 — 띠 위 머리는 남긴다
      // 346(14) 턱 밑으로는 목 뒤쪽에만 — 늘어뜨린 머리가 턱 밑에서 목 앞까지 들어와 옆모습에서 목을 가렸다
      //   349 — 긴 머리 옆 자락(얼굴 양옆 · 어깨 위까지)은 귀 줄까지 앞으로 나온다
      if (hang && q[2] < -RZb * 0.74 - L.chinLen * 0.4 + 0.3) {
        const side = hairStyle === 'long' && L.longThick !== 'old' && Math.abs(q[0]) > RX * 0.6 && q[2] > LZ.sh;
        d = Math.max(d, q[1] - (side ? L.earY + 0.6 : -BD * 0.28 - 1.4));
      }
      return d;
    } };
    hairPart.local = (p) => loc(p);
    parts.push(hairPart);
  }
  // 359 수염 — 얼굴 아래쪽을 한 겹 덮는다(코밑 콧수염 · 입 둘레 · 턱 · 구레나룻). 입 자리는 비워 입이 보인다.
  //   look.beardColor(없으면 수염 없음) · look.beardStyle: full(덥수룩 — 턱 밑으로 한 칸 더) · short(짧게 깎은 — 얇은 한 겹)
  if (look.beardColor != null) {
    const full = look.beardStyle !== 'short';
    const T0 = full ? 1.05 : 0.6;
    // 영역: 0 없음 · 1 콧수염(코밑 가운데 · 얇게) · 2 턱(입 아래) · 3 구레나룻(옆얼굴 · 코 높이 아래)
    const zone = (q) => {
      if (q[1] < L.earY + 0.2) return 0;                                       // 귀 뒤로는 없다
      const ax = Math.abs(q[0]), edgeX = rSide(q[2]) * 0.66;
      if (ax > edgeX) return q[2] < L.noseZ + 0.4 ? 3 : 0;
      if (q[2] > L.noseZ - 0.55) return 0;                                    // 코 위로는 없다
      if (Math.abs(q[2] - L.mouthZ) < 0.95) return ax < 2.6 ? 0 : 2;           // 입 자리는 비운다 · 입꼬리 옆은 턱수염과 잇는다
      if (q[2] > L.mouthZ) return ax < 2.4 ? 1 : 0;                            // 뺨은 비운다
      return 2;
    };
    const beardD = (q) => {
      const zn = zone(q);
      if (!zn) return 1e9;
      const below = Math.max(0, (L.mouthZ - 1) - q[2]);
      const T = zn === 1 ? 0.45 : zn === 3 ? Math.min(T0, 0.7) : T0 + (full ? Math.min(1.1, below * 0.35) : 0);
      return Math.min(skullD(q), chinD(q)) - T;
    };
    parts.push({ part: 'beard', mat: MAT.beard, prio: 3, d: (p) => beardD(loc(p)) });
  }
  // 351 ② 모자 — 두피를 한 겹 넉넉히 덮는 덮개(머리카락 위) + 종류별 챙 · 띠
  const HAT = look.hat;
  if (HAT && HAT !== 'none') {
    const zb = L.eyeZ + 4.3 * s, cy = (FD - BD) * 0.5, ry0 = (FD + BD) * 0.5;
    const sdBox = (q, c, h, r) => { const k = [Math.abs(q[0] - c[0]) - h[0] + r, Math.abs(q[1] - c[1]) - h[1] + r, Math.abs(q[2] - c[2]) - h[2] + r]; return len([Math.max(k[0], 0), Math.max(k[1], 0), Math.max(k[2], 0)]) + Math.min(Math.max(k[0], k[1], k[2]), 0) - r; };
    const off = HAT === 'beanie' ? 2.5 : HAT === 'bandana' ? 2.0 : 2.25;
    // 353 종류마다 내려 쓰는 깊이 — 비니 · 두건은 눈꺼풀 위까지 눌러 쓰고, 캡 · 선캡 · 밀짚모자는 그 위(챙이 그늘을 만든다)
    const crownLo = HAT === 'beanie' ? zb - 0.6 : HAT === 'bandana' ? zb - 0.3 : zb;
    const crown = (q) => HAT === 'headband'
      ? Math.max(skullD(q) - 2.2, (zb - 0.9) - q[2], q[2] - (zb + 1.1))   // 359 머리띠 — 이마 · 관자놀이 · 뒤통수를 두르는 띠 하나
      : Math.max(skullD(q) - off, crownLo - q[2], HAT === 'visor' ? q[2] - (zb + 1.8) : -1e9);
    const brimCap = (q) => sdBox(q, [0, FD + 1.7, zb + 0.5], [5.0 * s, 3.0, 0.55], 0.5);
    const brimSun = (q) => { const zc = zb + 0.3, e = Math.hypot(q[0] / (RX + 4.6), (q[1] - cy) / (ry0 + 4.6)); return Math.max((e - 1) * 4.6, Math.abs(q[2] - zc) - 0.55); };
    const knot = (q) => len(sub(q, [0, -BD - 1.6, zb + 1.0])) - 1.5;
    const hatD = (q) => {
      let d = crown(q);
      if (HAT === 'cap' || HAT === 'visor') d = Math.min(d, brimCap(q));
      if (HAT === 'sun') d = Math.min(d, brimSun(q));
      if (HAT === 'bandana' || HAT === 'headband') d = Math.min(d, knot(q));
      if (HAT === 'beanie' && q[2] < zb + 0.6) d -= 0.4;   // 접어 올린 단
      return d;
    };
    parts.push({ part: 'hat', mat: MAT.hat, prio: 5, d: (p) => hatD(loc(p)),
      matAt: (p) => {
        const q = loc(p);
        if (HAT === 'sun' && q[2] > zb + 0.9 && q[2] < zb + 2.0 && skullD(q) > 1.4) return MAT.held;   // 밀짚모자 띠
        if (look.hatStripe != null && HAT !== 'sun' && q[2] > zb + 1.6 && q[2] < zb + 4.0) return MAT.stripe;   // 두 줄 굵기(사용자 결정)   // 359 두건 · 비니 가로 줄(정옥선 흰 두건의 붉은 줄)
        return MAT.hat;
      } });
  }
  // 눈 · 입 · 코 자리 — 굽기의 얼굴 도장 기준
  const gap = look.eyeGap ?? 3.5;
  const eyes = [-1, 1].map((sx) => { const y = frontY(sx * gap, L.eyeZ); const ey = y / FD; return { s: sx, p: toW([sx * gap, y, L.eyeZ]), n: dirW([sx * gap / RX, Math.max(0.3, ey), 0]) }; });
  const mouth = { p: toW([0, frontY(0, L.mouthZ) + Math.max(0, L.mouthY), L.mouthZ]), n: dirW([0, 0.95, -0.3]) };
  const nose = { p: toW([0, noseC[1] + 0.9, L.noseZ]), n: dirW([0, 1, 0]) };
  const regionAt = (p) => regionAt0(loc(p));
  // 346(11) 직접 찍은 도장의 부위별 이동 — 기본값(SD_DEFAULTS) 얼굴의 부위 자리(눈 가운데 기준 · 머리 틀)와, 지금 막대 값에서 그 부위가 움직인 양(눈 이동을 뺀 것)
  const D = SD_DEFAULTS, FD0 = D.foreD * s, gap0 = 3.5;
  const chinZ0 = -RZb * 0.74 - D.chinLen * 0.4, chinZ1 = -RZb * 0.74 - L.chinLen * 0.4;
  const feat = (FDv, gapv, Lv, cz) => {
    const eye = [0, frontYF(FDv, gapv, Lv.eyeZ), Lv.eyeZ];
    return { eye, brow: [0, frontYF(FDv, 0, Lv.eyeZ + 2.2), Lv.eyeZ + 2.2], nose: [0, frontYF(FDv, 0, Lv.noseZ) + 1.6, Lv.noseZ],
      mouth: [0, frontYF(FDv, 0, Lv.mouthZ) + (Lv.mouthY ?? 0), Lv.mouthZ], chin: [0, frontYF(FDv, 0, cz) + (Lv.chinLen ?? 0) * 0.4, cz] };
  };
  const f0 = feat(FD0, gap0, D, chinZ0), f1 = feat(FD, gap, L, chinZ1);
  const rel = (f, k) => sub(f[k], f.eye);
  const stampFeat = {}, stampShift = {};
  for (const k of ['brow', 'nose', 'mouth', 'chin']) { stampFeat[k] = dirW(rel(f0, k)); stampShift[k] = dirW(sub(rel(f1, k), rel(f0, k))); }
  return { eyes, mouth, nose, regionAt, stampFeat, stampShift };
}
