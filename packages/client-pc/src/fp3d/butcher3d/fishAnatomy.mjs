/**
 * @file fishAnatomy.mjs
 * @description 415 손질 3D — 생선의 속 구조. 몸 안 어느 점이든 「여기가 무엇인가」를 답하는 함수 한 벌.
 *
 * 칸(복셀)을 쌓지 않는다. 겉면 · 뼈 · 뱃속을 길이(x)마다의 치수로 적고, 색은 셰이더가 그 점의 자리로 셈한다 —
 * 어디를 어떤 기울기로 잘라도 단면이 이어지고, 아무리 다가가도 칸이 보이지 않는다.
 * 자리: x = 주둥이(0) → 꼬리 · y = 등(+) 배(−) · z = 위로 누운 옆면(+). 단위 cm.
 * 치수는 fishSpec의 생선 표에서 읽는다 — useFish(id)로 생선을 고르면 이 파일의 값이 그 생선 것으로 바뀐다.
 */
import { FISH, REF } from './fishSpec.mjs';

export const NX = 256;
/** 지금 손질하는 생선의 값 — useFish가 바꾼다(가져다 쓰는 쪽은 부를 때마다 새 값을 읽는다) */
export let XMAX, X_TAIL, X_VENT, RIB_GAP, /** 생선 표의 한 줄 */ F, /** 기준 생선에 견준 몸높이 · 두께의 비 */ KD = 1, KW = 1, GLSL_SHAPE, GLSL_FLESH;
const R0 = FISH[REF];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 표에서 매끈하게 읽기(캣멀 — 꺾인 윤곽이 빛에 드러나지 않게) */
function table(T, x, k) {
  let i = 0; while (i < T.length - 2 && T[i + 1][0] <= x) i++;
  const p1 = T[i], p2 = T[i + 1], p0 = T[i - 1] ?? p1, p3 = T[i + 2] ?? p2, h = p2[0] - p1[0], t = clamp((x - p1[0]) / h);
  const m1 = p1 === p0 ? (p2[k] - p1[k]) / h : (p2[k] - p0[k]) / (p2[0] - p0[0]), m2 = p3 === p2 ? (p2[k] - p1[k]) / h : (p3[k] - p1[k]) / (p3[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * h * m2;
}
const P = { yT: [], yB: [], w: [], ym: [], ys: [], rs: [], cC: [], cH: [], cW: [], /** 뼈만 남았을 때의 배 쪽 끝 */ be: [] };
/** 기준 생선의 등선 · 배선(RY가 몫을 재는 자) */
const REF_T = [], REF_B = [], REF_S = [], REF_W = [];
for (let i = 0; i < NX; i++) { const x = i / (NX - 1) * R0.xmax; REF_T.push(table(R0.body, x, 1)); REF_B.push(table(R0.body, x, 2)); REF_S.push(table(R0.spine, x, 1)); REF_W.push(Math.max(0.03, table(R0.body, x, 3))); }
const refAt = (A, x) => { const u = clamp(x / R0.xmax) * (NX - 1), i = Math.min(NX - 2, u | 0); return lerp(A[i], A[i + 1], u - i); };
/** 기준 생선의 등뼈 가운데 · 배선 · 반두께 — 기준 생선 자리(x)로 묻는다. 기준 생선이면 spineY · yBot · at('w')와 같은 값이다 */
export const refSpineY = (x) => refAt(REF_S, x), refBot = (x) => refAt(REF_B, x), refW = (x) => refAt(REF_W, x);
const marks = (S) => [0, S.head.x0, S.head.x1, S.vent, S.tail, S.xmax];
/**
 * 기준 생선(감성돔)의 길이 자리 → 이 생선의 길이 자리. 주둥이 · 머리 칼선(등 끝 · 배 끝) · 항문 · 꼬리자루 · 몸 끝을 맞춰 그 사이를 고르게 늘인다.
 * 손 · 칼 · 카메라가 쓰는 자리는 모두 기준 생선의 cm로 적고 이 함수로 옮긴다 — 긴 생선에서도 같은 부위에 앉는다.
 */
export function RX(x) {
  if (F === R0) return x; const A = marks(R0), B = marks(F); if (x <= 0) return x; if (x >= A[5]) return x - A[5] + B[5];
  let i = 0; while (x > A[i + 1]) i++; return B[i] + (x - A[i]) / (A[i + 1] - A[i]) * (B[i + 1] - B[i]);
}
/** 기준 생선의 (x, y) → 이 생선의 y. 등과 배 사이의 몫을 지킨다(몸 밖은 같은 비로 이어 간다) */
export function RY(x, y) {
  if (F === R0) return y; const T = refAt(REF_T, x), B = refAt(REF_B, x), X = RX(x), b = at('yB', X); return b + (y - B) / (T - B) * (at('yT', X) - b);
}
/** 생선 표에서 한 값을 읽는다 — 그 생선 줄에 없으면 기준 생선 것을 길이 자리로 옮겨 쓴다(axis 'x') · 그대로 쓴다(axis 없음) */
export const mark = (group, key, axis) => { const v = F[group]?.[key]; if (v !== undefined) return v; const r = R0[group][key], m = (q) => (axis === 'x' ? RX(q) : q); return Array.isArray(r) ? r.map(m) : m(r); };
/** 셰이더 글에 넣는 수 */
export const fl = (v) => { const s = String(+(+v).toFixed(4)); return s.includes('.') ? s : s + '.'; }, v3 = (a) => `vec3(${a.map(fl).join(', ')})`;
let wallX = 0;
/**
 * 내장 자리 — 둥근 달걀 모양 공간 하나다. 위는 등뼈 밑에 붙고, 뒤는 둥글게 닫혀 뒷지느러미 바로 앞에서 끝난다.
 * 뼈에서는 이 자리가 텅 비고(등뼈 아래 앞쪽), 필렛에서는 같은 자리가 갈빗대가 붙은 얇은 뱃살이 된다 — 두 모양이 서로 맞물린다.
 * wall = 천장이 등뼈 밑에서 내려온 깊이(cm). 뱃속이 끝난 뒤로는 뒷지느러미를 받치는 뼈의 앞 모서리로 이어진다.
 */
function build() {
  for (const k in P) P[k] = []; const xs = Array.from({ length: NX }, (_, i) => i / (NX - 1) * XMAX), ref = F === R0;
  for (const x of xs) { P.yT.push(table(F.body, x, 1)); P.yB.push(table(F.body, x, 2)); P.w.push(Math.max(0.03, table(F.body, x, 3))); P.ym.push(table(F.body, x, 4)); }
  KD = ref ? 1 : Math.max(...P.yT.map((t, i) => t - P.yB[i])) / Math.max(...REF_T.map((t, i) => t - REF_B[i])); KW = ref ? 1 : Math.max(...P.w) / Math.max(...R0.body.map((r) => r[3]));
  // 등뼈 · 뱃속 천장 — 그 생선 줄에 없으면 기준 생선 것을 제 몸에 맞춰 옮긴다
  const SPINE = F.spine ?? R0.spine.map(([x, y, r]) => [RX(x), RY(x, y), r * KW]), WALL = F.wall ?? R0.wall.map(([x, d]) => [RX(x), d * KD]); wallX = WALL[WALL.length - 1][0]; const wallDrop = (x) => table(WALL, Math.min(x, wallX), 1);
  for (const x of xs) { P.ys.push(table(SPINE, x, 1)); P.rs.push(table(SPINE, x, 2)); }
  xs.forEach((x, i) => {
    // 뱃속 — 등뼈 밑에서 배 벽 안까지. 뒤쪽 벽은 등뼈 밑에서 비스듬히 내려와 항문 쪽 배에서 끝난다(뒷지느러미를 받치는 뼈가 그 벽이다) — 꼬리 쪽으로 갈수록 배에 붙어 낮아진다
    const f = smooth(RX(5.2), RX(8), x), bot = P.yB[i] + 0.3 + 0.9 * smooth(RX(15.6), X_VENT, x) ** 1.5, top = Math.max(bot, P.ys[i] - P.rs[i] - wallDrop(x)), hh = Math.max(0.001, (top - bot) / 2 * f);
    P.be.push(x > wallX ? P.yB[i] - 0.3 : Math.max(P.yB[i] - 0.3, P.ys[i] - P.rs[i] - wallDrop(x))); P.cC.push(top - hh); P.cH.push(hh); P.cW.push(Math.max(0, P.w[i] - 0.62) * smooth(0, 1.7, hh) * (1 - 0.55 * smooth(RX(13.5), RX(17.8), x)));
  });
}
const fishFns = []; let fishId = null;
/** 생선이 바뀔 때마다 다시 셈할 것을 건다 — 걸자마자 한 번 돈다 */
export const onFish = (fn) => { fishFns.push(fn); fn(); };
/** 손질할 생선을 고른다(엔진을 만들기 전에). 한 번에 한 마리 — 엔진 둘을 다른 생선으로 함께 돌리지 않는다 */
export function useFish(id = REF) {
  if (id === fishId) return; if (!FISH[id]) throw new Error(`생선 표에 없다: ${id}`); fishId = id; F = FISH[id]; XMAX = F.xmax; X_TAIL = F.tail; X_VENT = F.vent; RIB_GAP = F.ribGap;
  build(); GLSL_SHAPE = glslShape(); GLSL_FLESH = glslFlesh(); for (const fn of fishFns) fn();
}
export const fishKey = () => fishId;
const at = (k, x) => { const u = clamp(x / XMAX) * (NX - 1), i = Math.min(NX - 2, u | 0); return lerp(P[k][i], P[k][i + 1], u - i); };
export const yTop = (x) => at('yT', x), yBot = (x) => at('yB', x), spineY = (x) => at('ys', x), spineR = (x) => at('rs', x);
const RND = () => F.round ?? R0.round;
/** 겉면까지 반두께 */
export function surfZ(x, y) {
  const ym = at('ym', x), up = y > ym, t = clamp(up ? (y - ym) / (at('yT', x) - ym) : (ym - y) / (ym - at('yB', x)));
  return at('w', x) * Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), up ? RND()[0] : RND()[1]);
}
/** 뱃속까지 반두께(뱃속이 아니면 0) */
export function cavZ(x, y) {
  const h = at('cH', x); if (h < 0.01) return 0;
  const t = (y - at('cC', x)) / h; return Math.abs(t) >= 1 ? 0 : Math.min(at('cW', x) * (1 - t * t) ** 0.8, surfZ(x, y) - 0.4);
}
/** 뱃속 천장 · 바닥의 y */
export const cavTop = (x) => at('cC', x) + at('cH', x), cavBot = (x) => at('cC', x) - at('cH', x);
/** 가운데 뼈 판의 높이 — 등뼈 마디는 불룩하고 위아래 가시는 얇다. 칼은 이보다 내려가지 못한다 */
export function boneZ(x, y) {
  const d = y - spineY(x), r = spineR(x) * vertebra(x);
  return Math.max(0.09, Math.abs(d) < r ? Math.sqrt(r * r - d * d) : 0);
}
/** 마디의 잘록함 — 가운데가 가늘고 이음매가 굵다 */
const vertebra = (x) => 0.86 + 0.14 * Math.abs(Math.cos(Math.PI * x / RIB_GAP));
/** 가장 가까운 등뼈 이음매까지 거리(cm) */
export const jointDist = (x) => { const u = x / RIB_GAP, d = Math.abs(u - Math.round(u)); return d * RIB_GAP; };
export { at, clamp, lerp, smooth, P };

/** 셰이더에 넘기는 치수 표 */
export function profileTexture(THREE) {
  const R = 3, d = new Uint16Array(NX * R * 4), H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < NX; i++) [[P.yT[i], P.yB[i], P.w[i], P.ym[i]], [P.ys[i], P.rs[i], P.cC[i], P.cH[i]], [P.cW[i], P.be[i], 0, 0]]
    .forEach((v, r) => v.forEach((n, k) => { d[(r * NX + i) * 4 + k] = H(n); }));
  const t = new THREE.DataTexture(d, NX, R, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

const FL = () => F.flesh ?? R0.flesh;
/** 셰이더 공용 — 치수 읽기 · 겉면 · 뱃속 · 무늬 잡음 */
const glslShape = () => /* glsl */`
uniform sampler2D uProf;
vec4 prof(float x, float row){ return texture2D(uProf, vec2((clamp(x / ${fl(XMAX)}, 0., 1.) * ${NX - 1}. + .5) / ${NX}., (row + .5) / 3.)); }
float surfZ(float x, float y){ vec4 p = prof(x, 0.); bool up = y > p.w; float t = clamp(up ? (y - p.w) / (p.x - p.w) : (p.w - y) / (p.w - p.y), 0., 1.);
  return p.z * pow(max(0., 1. - pow(t, 2.2)), up ? ${fl(RND()[0])} : ${fl(RND()[1])}); }
float cavZ(float x, float y){ vec4 s = prof(x, 1.); if (s.w < .01) return 0.; float t = (y - s.z) / s.w; if (abs(t) >= 1.) return 0.;
  return min(prof(x, 2.).x * pow(1. - t * t, .8), surfZ(x, y) - .4); }
float boneZ(float x, float y){ vec4 s = prof(x, 1.); float d = y - s.x, r = s.y * (.86 + .14 * abs(cos(3.14159 * x / ${RIB_GAP}))); return max(.09, abs(d) < r ? sqrt(r * r - d * d) : 0.); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return ns(p) * .55 + ns(p * 2.03 + 7.1) * .3 + ns(p * 4.1 + 3.7) * .15; }
`;

/**
 * 몸속 색 — flesh(q): 살 · 혈합육 · 껍질 단면 · 뼈 단면. boneSheet: 살을 다 걷은 뼈 판. lining: 뱃속 벽.
 * 돌려주는 것: rgb = 색 · a = 젖은 정도(반사). hgt = 잔 높낮이(빛 무늬)
 */
const glslFlesh = () => /* glsl */`
uniform float uBlood;
// 줄 하나 — 폭 w(cm)
float ln(float d, float w){ float a = fwidth(d) * .75; return 1. - smoothstep(w - a, w + a, abs(d)); }
float wPhase(vec3 q, vec4 p, vec4 s){
  float e = q.y > s.x ? (q.y - s.x) / max(.3, p.x - s.x) : (s.x - q.y) / max(.3, s.x - p.y);
  float tri = e < .42 ? e / .42 : 1. - (e - .42) / .58 * 1.15;
  return (q.x - tri * 1.35 * min(1., (p.x - s.x) / ${fl(3.4 * KD)}) + abs(q.z) * .62 + .10 * sin(q.y * 2.1 + q.z)) / ${RIB_GAP};
}
vec4 flesh(vec3 q, out float hgt){
  vec4 p = prof(q.x, 0.), s = prof(q.x, 1.); float Z = surfZ(q.x, q.y), az = abs(q.z), sk = Z - az, dy = q.y - s.x, k = az / max(.05, Z);
  float n = fbm(q * vec3(1.7, 1.7, 2.2)), fine = ns(q * vec3(26., 9., 14.));
  // 살 — 맑은 흰살에 옅은 노란빛. 뼈 가까이는 조금 더 붉다
  vec3 c = mix(${v3(FL().deep)}, ${v3(FL().pale)}, smoothstep(.15, .85, k) * .7 + n * .35);
  c *= .95 + .08 * fine;
  // 살결 — 근절막은 희고 얇다. 막과 막 사이 살은 살짝 볼록하다
  float ph = wPhase(q, p, s), fr = abs(fract(ph) - .5), mem = 1. - smoothstep(.0, .06 + fwidth(ph) * .8, .5 - fr);
  c = mix(c, vec3(.99, .95, .91), mem * .30); hgt = (.5 - pow(max(0., fr * 2.), 5.) * .5) * .035 + fine * .004;
  // 힘살 갈래를 가르는 막(등쪽 가운데 · 배쪽 가운데)
  float sep = max(ln(dy - (p.x - s.x) * .45 - az * .25, .025), ln(dy + (s.x - p.y) * .42 + az * .2, .025)); c = mix(c, vec3(.98, .94, .9), sep * .3);
  // 혈합육 — 옆줄 자리 껍질 밑에서 등뼈 쪽으로 뾰족하게
  float red = exp(-pow(dy / (.10 + ${fl(FL().redW)} * k * k), 2.)) * smoothstep(.18, .92, k); red = max(red, ln(dy, .035) * .5 * step(.1, k));
  c = mix(c, mix(${v3(FL().red[0])}, ${v3(FL().red[1])}, n), clamp(red * 1.15, 0., 1.) * ${fl(FL().redK)});
  // 지아이뼈 — 등뼈 조금 위에서 살 속으로 비스듬히 나간 잔가시(앞 몸통)
  float px = fract(q.x / ${RIB_GAP} - az * .35) - .5; float pin = smoothstep(.10, .06, length(vec2(px * ${RIB_GAP}, dy - .12 - az * .12))) * step(q.x, ${fl(RX(19))}) * smoothstep(.75, .6, k);
  c = mix(c, vec3(.98, .96, .88), pin);
  // 껍질 밑 — 흰 지방 한 겹, 은빛 한 겹, 껍질
  c = mix(c, vec3(.97, .93, .88), smoothstep(.22, .10, sk) * .7); c = mix(c, vec3(.74, .76, .76), smoothstep(.10, .07, sk)); c = mix(c, vec3(.17, .19, .21), smoothstep(.055, .035, sk));
  // 뼈 단면 — 마디 · 골수 · 등골 · 핏줄
  float r = length(vec2(dy, q.z)), rs = s.y * .93;
  float bone = smoothstep(rs + .015, rs - .015, r); vec3 bc = mix(vec3(.93, .89, .78), vec3(.80, .66, .55), smoothstep(.5, .0, abs(r / rs - .5))); bc = mix(bc, vec3(.93, .94, .92), smoothstep(.13, .09, r));
  // 등뼈가 붙어 있던 자국 — 마디마다 희고, 사이마다 핏빛이다
  float seat = smoothstep(rs + .16, rs + .08, r) * (1. - bone), jt = abs(fract(q.x / ${RIB_GAP}) - .5) * 2.; c = mix(c, mix(vec3(.45, .07, .08), vec3(.95, .90, .82), smoothstep(.45, .62, jt)), seat * .6 * smoothstep(${fl(RX(12.5))}, ${fl(RX(14.5))}, q.x) * smoothstep(${fl(RX(26.5))}, ${fl(RX(25))}, q.x) * smoothstep(.20, .11, abs(dy)));
  c = mix(c, bc, bone);
  c = mix(c, vec3(.94, .90, .82), smoothstep(.20, .17, length(vec2(dy - s.y - .17, q.z)))); c = mix(c, vec3(.70, .28, .24), smoothstep(.11, .08, length(vec2(dy - s.y - .17, q.z))));
  c = mix(c, vec3(.36, .04, .05), smoothstep(.17, .13, length(vec2(dy + s.y + .12, q.z))) * step(s.w, 1.2));
  // 배어 난 핏기 — 뼈 가까이 · 얼룩
  float bl = uBlood * smoothstep(.55, .95, fbm(q * vec3(.9, 1.4, 1.) + 11.) + .32 * exp(-r * r * .9)); c = mix(c, vec3(.62, .13, .12), bl * .55);
  return vec4(pow(c, vec3(2.2)), 1.);
}
/** 살을 걷어 낸 뼈 판 — 마디 · 위아래 가시 · 사이 막 · 담기골 */
vec4 boneSheet(vec2 q, out float hgt){
  vec4 p = prof(q.x, 0.), s = prof(q.x, 1.); float dy = q.y - s.x, a = abs(dy), rs = s.y;
  float n = fbm(vec3(q * 2.2, 3.)); vec3 film = mix(vec3(.72, .47, .43), vec3(.85, .66, .60), n);
  float u = (q.x - a * .62) / ${RIB_GAP}, lim = dy > 0. ? p.x - s.x : s.x - p.y;
  float w = mix(.062, .022, clamp(a / lim, 0., 1.)); float sp = ln((fract(u) - .5) * ${RIB_GAP}, w) * smoothstep(lim * .80, lim * .72, a);
  float u2 = (q.x + (lim - a) * .35) / (${RIB_GAP} * .72); float pt = ln((fract(u2) - .5) * ${RIB_GAP} * .72, .032) * smoothstep(lim * .58, lim * .66, a) * smoothstep(lim, lim * .97, a);
  float b = max(sp, pt * .9); vec3 ivory = mix(vec3(.93, .89, .77), vec3(.98, .96, .90), n);
  vec3 c = mix(film, ivory, b * .92); hgt = b * .05;
  // 마디 — 잘록한 몸통, 이음매의 붉은 테
  float j = abs(fract(q.x / ${RIB_GAP}) - .5) * 2., in_ = smoothstep(rs, rs - .03, a);
  vec3 vb = mix(vec3(.95, .91, .81), vec3(.84, .72, .62), smoothstep(.35, .9, a / rs)); vb = mix(vb, vec3(.70, .30, .25), smoothstep(.93, .99, 1. - abs(j - 1.) * .9) * .7);
  c = mix(c, vb, in_); hgt = mix(hgt, .04 * j, in_);
  // 등골 · 큰 핏줄
  c = mix(c, vec3(.93, .87, .78), ln(dy - rs - .12, .07) * .7); float ves = ln(dy + rs + .1, .075) * step(s.w, 1.2); c = mix(c, vec3(.42, .05, .06), ves * .85);
  c = mix(c, vec3(.60, .12, .11), uBlood * smoothstep(.5, .9, fbm(vec3(q * 1.1, 9.))) * .4);
  return vec4(pow(c, vec3(2.2)), 1.);
}
/** 뱃속 벽 — 은회색 막 아래 갈빗대가 비친다. kid = 남은 핏덩이(콩팥) */
vec4 lining(vec2 q, float kid, out float hgt){
  vec4 s = prof(q.x, 1.); float top = s.x - s.y, d = top - q.y, roof = s.z + s.w - q.y; float n = fbm(vec3(q * 2., 5.));
  float u = (q.x - d * .72) / ${RIB_GAP}, rb = ln((fract(u) - .5) * ${RIB_GAP}, .085 - .008 * d) * smoothstep(${fl(5.8 * KD)}, ${fl(4.6 * KD)}, d) * smoothstep(${(X_VENT + 0.4).toFixed(2)}, ${(X_VENT - 1).toFixed(2)}, q.x);
  vec3 c = mix(vec3(.76, .60, .57), vec3(.84, .74, .71), n); c = mix(c, vec3(.78, .76, .76), .30); c = mix(c, vec3(.93, .80, .74), smoothstep(.9, .2, min(roof, q.y - s.z + s.w)) * .6); c = mix(c, vec3(.96, .93, .87), rb * .8); hgt = rb * .06;
  c *= 1. - .08 * smoothstep(.62, .75, ns(vec3(q * 34., 1.)));
  c = mix(c, vec3(.42, .08, .09), smoothstep(.42, .08, roof + n * .16) * .7); // 갈빗대 뿌리를 따라 남은 핏줄
  c = mix(c, vec3(.30, .03, .04), smoothstep(.95, .55, d + n * .35) * kid * .95); c = mix(c, vec3(.55, .10, .10), uBlood * .35 * smoothstep(.45, .85, fbm(vec3(q * .8, 2.))));
  return vec4(pow(c, vec3(2.2)), 1.);
}
`;

useFish(REF);
