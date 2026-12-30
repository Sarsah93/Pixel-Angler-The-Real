/**
 * @file flatAnatomy.mjs
 * @description 납작 생선의 속 구조 — 겉면 · 등뼈 · 가시 판 · 지느러미살 경계 · 머리 칼선을 답하는 함수 한 벌과, 같은 치수를 읽는 셰이더 글.
 * 살은 등뼈 판을 사이에 두고 위(눈 있는 면) · 아래(눈 없는 면) 두 겹이고, 겹마다 등뼈를 가운데로 등 쪽 · 배 쪽 두 장이다 — 그래서 네 장이 나온다.
 */
export const NX = 256;
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 표에서 매끈하게 읽기(캣멀 — 첫 칸이 자리, k번째 칸이 값) */
export function table(T, x, k) {
  const up = T[1][0] > T[0][0]; let i = 0; while (i < T.length - 2 && (up ? T[i + 1][0] <= x : T[i + 1][0] >= x)) i++;
  const p1 = T[i], p2 = T[i + 1], p0 = T[i - 1] ?? p1, p3 = T[i + 2] ?? p2, h = p2[0] - p1[0], t = clamp((x - p1[0]) / h);
  const m1 = p1 === p0 ? (p2[k] - p1[k]) / h : (p2[k] - p0[k]) / (p2[0] - p0[0]), m2 = p3 === p2 ? (p2[k] - p1[k]) / h : (p3[k] - p1[k]) / (p3[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * h * m2;
}
const fl = (v) => { const s = String(+(+v).toFixed(4)); return /[.e]/.test(s) ? s : s + '.'; };
/** 지느러미 뿌리에 남는 껍질 띠의 폭 — 칼길은 이 안쪽으로 낸다 */
export const RIM = 0.32;

export function createAnatomy(F) {
  const SNOUT = F.total * 0.012; // 주둥이 끝은 둥글게 닫힌다
  const P = {}, cols = { yT: [F.body, 1], yB: [F.body, 2], wU: [F.body, 3], wD: [F.body, 4], ys: [F.spine, 1], rs: [F.spine, 2], eT: [F.engawa, 1], eB: [F.engawa, 2] };
  for (const k in cols) P[k] = Float32Array.from({ length: NX }, (_, i) => table(cols[k][0], i / (NX - 1) * F.xmax, cols[k][1]));
  const at = (k, x) => { const u = clamp(x / F.xmax) * (NX - 1), i = Math.min(NX - 2, u | 0), A = P[k]; return A[i] + (A[i + 1] - A[i]) * (u - i); };
  const spineY = (x) => at('ys', x);
  /** 등뼈에서 살 끝까지의 몫(0 = 등뼈 · 1 = 지느러미 뿌리) */
  const edgeT = (x, y) => { const s = spineY(x); return y > s ? (y - s) / Math.max(0.05, at('yT', x) - s) : (s - y) / Math.max(0.05, s - at('yB', x)); };
  /** 겉면까지 두께. s = +1 눈 있는 면 · −1 눈 없는 면 */
  function surf(x, y, s) {
    const t = clamp(edgeT(x, y)); let z = at(s > 0 ? 'wU' : 'wD', x) * Math.pow(Math.max(0, 1 - Math.pow(t, 2.7)), 0.6) * Math.sqrt(clamp(x / SNOUT, 0.0004, 1));
    if (s > 0) for (const e of F.eyes) { const d = ((x - e.x) ** 2 + (y - e.y) ** 2) / (e.r * e.r * 1.9); if (d < 6) z += 0.30 * e.r * Math.exp(-d * d) * smooth(1, 0.9, t); }
    return z;
  }
  const boneZ = (x, y) => { const d = y - spineY(x), r = at('rs', x) * (0.86 + 0.14 * Math.abs(Math.cos(Math.PI * x / F.ribGap))); return Math.max(0.055, Math.abs(d) < r ? Math.sqrt(r * r - d * d) : 0); };
  /** 살의 뼈 쪽 면 — 마디의 잘록함까지 따라가지 않고 고르게 지난다(칼이 지나간 자리) */
  const boneCut = (x, y) => { const d = y - spineY(x), r = at('rs', x); return Math.max(0.06, Math.abs(d) < r ? Math.sqrt(r * r - d * d) : 0); };
  const { top: hT, corner: hC, bot: hB } = F.head, lineA = (y) => hC[0] + (y - hC[1]) * (hT[0] - hC[0]) / (hT[1] - hC[1]), lineB = (y) => hC[0] + (y - hC[1]) * (hB[0] - hC[0]) / (hB[1] - hC[1]);
  /** 머리 칼선 — 곧은 두 줄 가운데 머리 쪽에 있는 것 */
  const headX = (y) => { const a = lineA(y), b = lineB(y), h = Math.max(0.3 - Math.abs(a - b), 0) / 0.3; return Math.min(a, b) - h * h * 0.075; };
  /** 칼길이 지나는 살의 끝(h = +1 등 쪽 · −1 배 쪽) */
  const edgeY = (x, h) => (h > 0 ? at('yT', x) - RIM : at('yB', x) + RIM);
  /** 지느러미살과 등살(뱃살)의 경계 */
  const engawaY = (x, h) => edgeY(x, h) - h * at(h > 0 ? 'eT' : 'eB', x);
  /** 몸은 얇고 물러 도마의 생김새대로 처진다 — 아래로 간 면이 도마에 앉는 만큼. down = +1 눈 없는 면이 아래 · −1 눈 있는 면이 아래 */
  const W = { U: Math.max(...P.wU), D: Math.max(...P.wD) }, sag = (x, y, down) => { const w = down > 0 ? W.D : W.U, t = Math.min(1.25, edgeT(clamp(x, 0, F.xmax), y)); return 0.9 * (w - at(down > 0 ? 'wD' : 'wU', x) * (1 - 0.66 * Math.pow(Math.max(0, t), 2.5))); };
  return { F, P, W, sag, at, surf, boneZ, boneCut, headX, edgeY, engawaY, spineY, edgeT };
}

export function profTexture(THREE, A) {
  const H = THREE.DataUtils?.toHalfFloat, d = H ? new Uint16Array(NX * 2 * 4) : new Float32Array(NX * 2 * 4), P = A.P;
  for (let i = 0; i < NX; i++) [[P.yT[i], P.yB[i], P.wU[i], P.wD[i]], [P.ys[i], P.rs[i], P.eT[i], P.eB[i]]].forEach((v, r) => v.forEach((n, k) => { d[(r * NX + i) * 4 + k] = H ? H(n) : n; }));
  const t = new THREE.DataTexture(d, NX, 2, THREE.RGBAFormat, H ? THREE.HalfFloatType : THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** 셰이더 글 — 살(지느러미살 · 등살 · 근절막) · 뼈 판. 살빛은 게임의 광어 필렛 그림에서 읽었다(맑은 회백색 살 · 흰 지느러미살 · 그 사이 붉은 줄) */
export const flatGlsl = (F) => /* glsl */`
uniform sampler2D uProf; uniform float uBlood; uniform vec2 uW;
vec4 prof(float x, float row){ return texture2D(uProf, vec2((clamp(x / ${fl(F.xmax)}, 0., 1.) * ${NX - 1}. + .5) / ${NX}., (row + .5) / 2.)); }
// 처짐 — 부호가 있는 세기(1 = 눈 없는 면이 아래)
uniform float uSag; float sagZ(vec2 q){ if (abs(uSag) < .001) return 0.; float x = clamp(q.x, 0., ${fl(F.xmax)}); vec4 p = prof(x, 0.), s = prof(x, 1.); float t = min(1.25, q.y > s.x ? (q.y - s.x) / max(.05, p.x - s.x) : (s.x - q.y) / max(.05, s.x - p.y)), w = uSag > 0. ? p.w : p.z, m = uSag > 0. ? uW.y : uW.x; return uSag * .9 * (m - w * (1. - .66 * pow(max(0., t), 2.5))); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return ns(p) * .55 + ns(p * 2.03 + 7.1) * .3 + ns(p * 4.1 + 3.7) * .15; }
float surfZ(vec3 q){ vec4 p = prof(q.x, 0.), s = prof(q.x, 1.); float t = clamp(q.y > s.x ? (q.y - s.x) / max(.05, p.x - s.x) : (s.x - q.y) / max(.05, s.x - p.y), 0., 1.); return (q.z > 0. ? p.z : p.w) * pow(max(0., 1. - pow(t, 2.7)), .6); }
// 여기부터 조각
float ln(float d, float w){ float a = fwidth(d) * .75; return 1. - smoothstep(w - a, w + a, abs(d)); }
vec4 flesh(vec3 q, out float hgt){
  vec4 p = prof(q.x, 0.), s = prof(q.x, 1.); float up = step(s.x, q.y), Z = surfZ(q), az = abs(q.z), sk = Z - az, dy = q.y - s.x, a = abs(dy), k = az / max(.05, Z);
  float lim = mix(s.x - p.y, p.x - s.x, up), eb = lim - ${fl(RIM)} - mix(s.w, s.z, up), n = fbm(q * vec3(1.5, 1.5, 2.)), fine = ns(q * vec3(26., 9., 14.));
  // 등살 · 뱃살 — 물기 어린 회백색. 뼈 쪽이 조금 더 맑고 푸르다
  vec3 c = mix(vec3(.80, .78, .71), vec3(.89, .85, .78), smoothstep(.1, .9, k) * .6 + n * .4); c *= .95 + .07 * fine;
  // 근절막 — 등뼈에서 지느러미 쪽으로 W자로 꺾이는 흰 줄
  float e = a / max(.3, eb), tri = e < .45 ? e / .45 : 1. - (e - .45) / .55 * 1.1, ph = (q.x - tri * 1.25 * min(1., eb / 5.) + az * .5 + .08 * sin(q.y * 2.3 + q.z)) / ${fl(F.ribGap)}, fr = abs(fract(ph) - .5), mem = 1. - smoothstep(.0, .06 + fwidth(ph) * .8, .5 - fr);
  c = mix(c, vec3(.97, .96, .93), mem * .42); hgt = (.5 - pow(max(0., fr * 2.), 5.) * .5) * .03 + fine * .004;
  // 뼈에 닿던 면에 남은 가시 자국
  float rb = ln((fract((q.x - a * .5) / ${fl(F.ribGap)}) - .5) * ${fl(F.ribGap)}, .045) * smoothstep(.34, .12, az) * smoothstep(eb, eb * .9, a); c = mix(c, vec3(.88, .74, .69), rb * .35); hgt -= rb * .02;
  // 껍질 밑 붉은 살은 옆줄을 따라 얇다
  c = mix(c, vec3(.70, .40, .35), exp(-pow(dy / .32, 2.)) * smoothstep(.72, .95, k) * .6);
  // 지느러미살 — 줄기마다 한 다발씩 나란한 힘살. 희고 기름지다
  float en = smoothstep(eb - .05, eb + .05, a), rp = (q.x - (a - eb) * .32 + .05 * sin(q.y * 5.)) / ${fl(F.ribGap * 0.52)}, rr = abs(fract(rp) - .5) * 2.; vec3 ec = mix(vec3(.93, .92, .89), vec3(.97, .95, .92), n); ec = mix(ec, vec3(.86, .72, .68), smoothstep(.70, 1., rr) * .75); ec = mix(ec, vec3(.90, .78, .74), smoothstep(.55, .9, fbm(q * vec3(1.1, 1.1, 1.) + 4.)) * .4);
  c = mix(c, ec, en); hgt = mix(hgt, (1. - rr * rr) * .10, en);
  // 두 살 사이 — 흰 막 한 겹과 핏빛 줄
  float gr = a - eb; c = mix(c, vec3(.74, .33, .30), ln(gr + .15, .05) * (.35 + .4 * n)); c = mix(c, vec3(.97, .95, .93), ln(gr - .05, .04) * .8); hgt -= ln(gr, .07) * .05;
  // 등뼈 곁 핏줄 — 뼈 가까운 가운데 줄
  c = mix(c, vec3(.66, .22, .20), smoothstep(.30, .05, a - s.y) * smoothstep(1., .35, az) * (.35 + .35 * n));
  // 껍질 밑 — 기름 한 겹, 은빛 한 겹, 껍질
  vec3 sc = q.z > 0. ? vec3(.14, .12, .09) : vec3(.86, .84, .80); c = mix(c, vec3(.95, .93, .89), smoothstep(.16, .08, sk) * .7); c = mix(c, vec3(.72, .73, .71), smoothstep(.075, .055, sk)); c = mix(c, sc, smoothstep(.045, .03, sk));
  // 등뼈 단면
  float r = length(vec2(dy, q.z)), rs = s.y * .93, bone = smoothstep(rs + .015, rs - .015, r); vec3 bc = mix(vec3(.93, .89, .79), vec3(.80, .66, .55), smoothstep(.5, .0, abs(r / rs - .5))); c = mix(c, bc, bone);
  c = mix(c, vec3(.62, .13, .12), uBlood * smoothstep(.6, .95, fbm(q * vec3(.9, 1.4, 1.) + 11.) + .2 * exp(-r * r)) * .4);
  return vec4(pow(c, vec3(2.2)), 1.);
}
/** 중골 — 등뼈 · 비스듬히 뒤로 누운 가시 · 그 끝에 맞물린 지느러미 받침뼈 · 사이 막 */
vec4 boneSheet(vec2 q, out float hgt){
  vec4 p = prof(q.x, 0.), s = prof(q.x, 1.); float up = step(s.x, q.y), dy = q.y - s.x, a = abs(dy), rs = s.y, lim = mix(s.x - p.y, p.x - s.x, up), n = fbm(vec3(q * 2.1, 3.));
  vec3 film = mix(vec3(.66, .50, .45), vec3(.77, .67, .61), n); float u = (q.x - a * .5) / ${fl(F.ribGap)}, w = mix(.075, .028, clamp(a / lim, 0., 1.));
  float sp = ln((fract(u) - .5) * ${fl(F.ribGap)}, w) * smoothstep(lim * .84, lim * .72, a), u2 = (q.x + (lim - a) * .30) / ${fl(F.ribGap * 0.52)}, pt = ln((fract(u2) - .5) * ${fl(F.ribGap * 0.52)}, .042) * smoothstep(lim * .66, lim * .74, a);
  float b = max(sp, pt * .9); vec3 iv = mix(vec3(.93, .89, .78), vec3(.98, .96, .91), n), c = mix(film, iv, b * .92); hgt = b * .06;
  c = mix(c, vec3(.86, .82, .77), .35 * smoothstep(lim * .72, lim * .8, a)); // 가장자리에 얇게 남은 흰 살
  float j = abs(fract(q.x / ${fl(F.ribGap)}) - .5) * 2., in_ = smoothstep(rs, rs - .03, a); vec3 vb = mix(vec3(.95, .91, .82), vec3(.85, .74, .64), smoothstep(.35, .9, a / rs)); vb = mix(vb, vec3(.70, .32, .27), smoothstep(.93, .99, 1. - abs(j - 1.) * .9) * .6); c = mix(c, vb, in_); hgt = mix(hgt, .05 * j, in_);
  c = mix(c, vec3(.55, .10, .10), ln(a - rs - .07, .05) * .55); c = mix(c, vec3(.60, .12, .11), uBlood * smoothstep(.55, .9, fbm(vec3(q * 1.1, 9.))) * .3);
  return vec4(pow(c, vec3(2.2)), 1.);
}
`;

/** 부위마다의 부피(cm³) — 치수가 실제 수율과 맞는지 재는 자. 살 1cm³ ≈ 1.05g */
export function volumes(A, step = 0.1) {
  const { F, surf, boneCut, headX, edgeY, engawaY, spineY, at } = A, V = { 머리: 0, 중골: 0, 등살위: 0, 뱃살위: 0, 등살아래: 0, 뱃살아래: 0, 엔가와: 0 };
  for (let x = step / 2; x < F.xmax; x += step) for (let y = at('yB', x); y < at('yT', x); y += step) {
    const u = surf(x, y, 1), d = surf(x, y, -1), h = y > spineY(x) ? 1 : -1, a = step * step; if (x < headX(y)) { V.머리 += (u + d) * a; continue; }
    if (x > F.tail || (y - edgeY(x, h)) * h > 0) { V.중골 += (u + d) * a; continue; }
    const b = boneCut(x, y), U = Math.max(0, u - b), D = Math.max(0, d - b); V.중골 += Math.min(b, u) * a + Math.min(b, d) * a;
    if ((y - engawaY(x, h)) * h > 0) V.엔가와 += (U + D) * a; else { V[h > 0 ? '등살위' : '뱃살위'] += U * a; V[h > 0 ? '등살아래' : '뱃살아래'] += D * a; }
  }
  return V;
}
