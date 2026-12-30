/**
 * @file fishBody.mjs
 * @description 415 손질 3D — 자를 수 있는 생선 몸(치수는 fishSpec의 생선 표). 칼이 지나간 면을 표로 적고(머리 = 비스듬한 칼면 · 필렛 = 뼈 위 높이 지도),
 * 셰이더가 그 면에서 몸을 갈라 위 살(U) · 아래 몸(L) · 머리(H)로 그린다. 들린 살은 베인 끝을 축으로 둥글게 휜다.
 *
 * 꼬리부터 떼어 들 때는 그 위에 접기 하나가 더해진다 — 비스듬한 접는 금(`fold`)을 넘은 쪽이 둥글게 말려 선다.
 * 화면과 손 · 칼이 같은 자리를 써야 하므로 휨 식은 셰이더(`bendU` · `foldU`)와 JS(`deform` · `unfold`)에 똑같이 둔다 — 한쪽을 고치면 다른 쪽도 고친다.
 */
import { FISH, REF } from './fishSpec.mjs';
import { NX, XMAX, X_TAIL, X_VENT, KW, refW, GLSL_SHAPE, GLSL_FLESH, P, F, RX, at, fl, onFish, profileTexture, surfZ, cavZ, boneZ, yTop, yBot, spineY, spineR, clamp, lerp, smooth } from './fishAnatomy.mjs';
import { GLSL_SKIN, FINS, bodyFins, finGeometry, foldRays, skinTextures } from './fishSkin.mjs';

const NV = 128, NY = 64, BEND = 1.6, LAY = 0.0105, R0 = FISH[REF];
/** 생선마다 다른 값 — 칼자국 표의 y 범위 · 머리 칼선 · 꼬리가 처지기 시작하는 자리 · 그 값이 박힌 셰이더 글 */
let Y0, Y1, HL, LAY_X, /** 꼬리가 처지는 세기 */ LAYK, GLSL_CUT, KEEP, FRAG;
const ix = (x) => clamp(Math.round(x / XMAX * (NX - 1)), 0, NX - 1), xOf = (i) => i / (NX - 1) * XMAX, yOf = (j) => lerp(Y0, Y1, j / (NY - 1));
/** 머리 절단선 — 곧은 선이다. 칼이 평평하므로 휘면 칼과 갈라진 자리가 어긋난다 */
export const HEAD_LINE = (y) => lerp(HL.x0, HL.x1, clamp((HL.y0 - y) / HL.span));
/** 머리 칼면 한 장 — 칼도 살의 갈라진 면도 이 식 하나로 놓는다. off = 절단선에서 벗어난 몫 · tan = 머리 쪽으로 누운 기울기 */
export const headPlane = (y, z, off, tan) => HEAD_LINE(y) + off - (HL.z /* 칼면이 절단선을 지나는 높이 — 칼을 눕히면 이 높이를 축으로 기운다 */ - z) * tan;
export const layZ = (x) => LAYK * Math.max(0, x - LAY_X) ** 2;

const glslCut = () => /* glsl */`
uniform sampler2D uCut, uHm, uHead, uKid; uniform float uLay, uThin;
float headX(float y, float z){ float v = (clamp((y - (${fl(Y0)})) / ${fl(Y1 - Y0)}, 0., 1.) * ${NY - 1}. + .5) / ${NY}.; vec4 a = texture2D(uHead, vec2(v, .25)), b = texture2D(uHead, vec2(v, .75));
  return mix(b.x - (b.z + z) * b.y, a.x - (a.z - z) * a.y, smoothstep(-.35, .35, z)); }
float hMap(float x, float y){ vec4 p = prof(x, 0.); float v = clamp((y - p.y) / (p.x - p.y), 0., 1.); return texture2D(uHm, vec2((clamp(x / ${fl(XMAX)}, 0., 1.) * ${NX - 1}. + .5) / ${NX}., (v * ${NV - 1}. + .5) / ${NV}.)).r; }
float hU(float x, float y){ return max(min(hMap(x, y), max(0., surfZ(x, y) - .05)), cavZ(x, y)); }
// 두 면을 다 뜬 뼈의 배 쪽 끝 — 뱃살은 필렛에 붙어 나가고, 등뼈 밑은 비어 있다. 항문 쪽 모서리에서 등뼈로 오목하게 올라간다
float boneEnd(float x){ return prof(x, 2.).y; }
float hL(float x, float y){ float c = uThin > .5 ? 0. : cavZ(x, y); return c > 0. ? -c : min(hMap(x, y), max(0., surfZ(x, y) - .05)); }
vec4 cutAt(float x){ return texture2D(uCut, vec2((clamp(x / ${fl(XMAX)}, 0., 1.) * ${NX - 1}. + .5) / ${NX}., .5)); }
vec3 bendU(vec3 q, inout vec3 n){
  vec4 c = cutAt(q.x); float up = q.y > c.x ? 1. : q.y < c.z ? -1. : 0.; if (up == 0.) return q;
  float hy = up > 0. ? c.x : c.z, A = up > 0. ? c.y : c.w; if (A < .002) return q;
  vec4 pr = prof(q.x, 0.); float B = clamp(.85 * abs((up > 0. ? pr.x : pr.y) - hy), .35, ${BEND}), s = abs(q.y - hy), k = A / B, a = k * min(s, B), hz = boneZ(q.x, hy), t = q.z - hz, ca = cos(a), sa = sin(a);
  vec2 o = vec2(sa / k, (1. - ca) / k) + max(0., s - B) * vec2(ca, sa) + t * vec2(-sa, ca);
  n = vec3(n.x, n.y * ca - up * n.z * sa, up * n.y * sa + n.z * ca); return vec3(q.x, hy + up * o.x, hz + o.y);
}
uniform vec4 uFold, uFoldA;
vec3 foldU(vec3 q, inout vec3 n){
  float A = uFoldA.x, B = uFoldA.y, s = dot(q.xy - uFold.xy, uFold.zw); if (A < .002 || s <= 0.) return q;
  float k = A / B, a = k * min(s, B), t = q.z - uFoldA.z, ca = cos(a), sa = sin(a), e = max(0., s - B), m = dot(n.xy, uFold.zw);
  n = vec3(n.xy + uFold.zw * (m * ca - n.z * sa - m), m * sa + n.z * ca);
  return vec3(q.xy + uFold.zw * (sa / k + e * ca - t * sa - s), uFoldA.z + (1. - ca) / k + e * sa + t * ca);
}
vec3 lay(vec3 q){ float d = max(0., q.x - ${fl(LAY_X)}); q.z -= uLay * ${fl(LAYK)} * d * d; return q; }
`;
const GLSL_BUMP = /* glsl */`
uniform vec3 uGuide; float guideD(vec3 q){ return uGuide.z < .5 ? q.x - headX(q.y, q.z) : 9.; }
float gH = 0.; float gRough = 1.; float gAo = 1.; varying vec3 vQ; varying vec3 vF;
vec3 bumpN(vec3 sp, vec3 N, float h, float face){ vec2 dH = vec2(dFdx(h), dFdy(h)); vec3 sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, N), R2 = cross(N, sx); float det = dot(sx, R1) * face;
  return normalize(abs(det) * N - sign(det) * (dH.x * R1 + dH.y * R2)); }
`;
/** 조각마다 버릴 곳 */
const keep = () => ({
  H: 'if (vQ.x > headX(vQ.y, vQ.z) + .03) discard;',
  U: `if (vQ.x < headX(vQ.y, vQ.z) || vQ.x > ${X_TAIL}) discard;`,
  L: 'if (vQ.x < headX(vQ.y, vQ.z)) discard;',
  T: `if (vQ.x < ${X_TAIL} - .04) discard;`,
});
const VERT = {
  skin: 'vec3 q = position; vec3 n0 = normal;',
  inner: (u) => `vec3 q = position; float e_ = .06; q.z = ${u}(q.x, q.y); vec3 n0 = normalize(vec3(${u}(q.x - e_, q.y) - ${u}(q.x + e_, q.y), ${u}(q.x, q.y - e_) - ${u}(q.x, q.y + e_), 2. * e_));`,
  head: (s) => `vec3 q = position; q.x = headX(q.y, q.z); float e_ = .08; vec3 n0 = ${s} * normalize(vec3(-1., (headX(q.y + e_, q.z) - headX(q.y - e_, q.z)) / (2. * e_), (headX(q.y, q.z + e_) - headX(q.y, q.z - e_)) / (2. * e_)));`,
  tail: (s) => `vec3 q = position; q.x = ${X_TAIL}; vec3 n0 = vec3(${s}, 0., 0.);`,
};
const frag = () => ({
  skin: `vec4 c = skinCol(vQ, gH); gRough = .34 + .2 * gH;
    float dp = texture2D(uHead, vec2((clamp((vQ.y - (${fl(Y0)})) / ${fl(Y1 - Y0)}, 0., 1.) * ${NY - 1}. + .5) / ${NY}., vQ.z > 0. ? .25 : .75)).a;
    { float dx = abs(vQ.x - headX(vQ.y, vQ.z)), wd = .03 + .05 * min(1., dp); float k = (1. - smoothstep(wd, wd + .05, dx)) * smoothstep(.02, .25, dp); c.rgb = mix(c.rgb, vec3(.16, .012, .012), k * .9); gH -= k * .06; }
    { float g = uGuide.x * (1. - smoothstep(.02, .15, dp)) /* 이미 벤 자리에는 안내선을 긋지 않는다 */ * (1. - smoothstep(.05, .09, abs(guideD(vQ)))) * step(.5, fract((vQ.x + vQ.y) * .9 - uGuide.y)); c.rgb = mix(c.rgb, vec3(.55, .95, 1.), g * .75); }`,
  // 필렛 안쪽 — 살. 뱃속 자리는 막과 갈빗대
  innerU: `if (surfZ(vQ.x, vQ.y) < .2) discard; float cv = cavZ(vQ.x, vQ.y); vec4 c; if (cv > .02) { float h3; vec4 f_ = flesh(vQ, h3); c = lining(vQ.xy, 0., gH); c = mix(f_, c, smoothstep(.02, .3, cv)); } else { vec4 sp = prof(vQ.x, 1.); float dy = vQ.y - sp.x, rr = sp.y * 1.12; c = flesh(vec3(vQ.xy, min(surfZ(vQ.x, vQ.y) - .09, max(max(vQ.z, .2), sqrt(max(0., rr * rr - dy * dy))))), gH); float h2; vec4 b = boneSheet(vQ.xy, h2); gH -= h2 * .5; }
    vec4 k_ = cutAt(vQ.x); gAo = mix(.42, 1., smoothstep(0., 1.0, max((vQ.y - k_.x) * min(1., k_.y * 2.5), (k_.z - vQ.y) * min(1., k_.w * 2.5)) + uFree * 3. + uFoldA.x * 2.));`,
  // 뼈 위 — 남은 살 두께만큼 뼈가 비친다
  innerL: `if (surfZ(vQ.x, vQ.y) < .2) discard; float cv = uThin > .5 ? 0. : cavZ(vQ.x, vQ.y); vec4 c; if (cv > .02) { c = lining(vQ.xy, texture2D(uKid, vec2(vQ.x / ${fl(XMAX)}, .5)).r, gH); }
    else { float h2; float rs = hMap(vQ.x, vQ.y) - boneZ(vQ.x, vQ.y); vec4 b = boneSheet(vQ.xy, h2); c = flesh(vec3(vQ.xy, min(surfZ(vQ.x, vQ.y) - .09, max(vQ.z, .10))), gH); float see = exp(-max(0., rs - .012) / .045); c = mix(c, b, see); gH = mix(gH, h2, see); }
    vec4 k_ = cutAt(vQ.x); gAo = mix(.42, 1., smoothstep(0., 1.0, max((vQ.y - k_.x) * min(1., k_.y * 2.5), (k_.z - vQ.y) * min(1., k_.w * 2.5)) + uFree * 3. + uFoldA.x * 2.));`,
  cross: (p) => `float Z = surfZ(vQ.x, vQ.y); if (abs(vQ.z) > Z || Z < .03) discard; float cv = cavZ(vQ.x, vQ.y);
    ${p === 'U' ? 'if (vQ.z < hU(vQ.x, vQ.y)) discard;' : p === 'L' ? 'if (uThin > .5 && (vQ.z < -boneZ(vQ.x, vQ.y) - .02 || vQ.y < boneEnd(vQ.x) || vQ.z > hL(vQ.x, vQ.y))) discard; if (vQ.z > hL(vQ.x, vQ.y) && cv > 0. || cv <= 0. && uFree + uThin > .5 && vQ.z > hL(vQ.x, vQ.y)) discard;' : p === 'T' ? 'if (vQ.z < hU(vQ.x, vQ.y)) discard;' : ''}
    vec4 c = flesh(vQ, gH); ${p === 'H' ? 'if (abs(vQ.z) < cv) { float n = fbm(vQ * 3.); c.rgb = mix(vec3(.30, .05, .05), vec3(.55, .16, .14), n); gH = n * .2; }' : ''}`,
  // 가시 줄기는 막보다 솟고, 여린 줄기는 끝이 가지런하다. 멀어져 줄기가 한 점보다 가늘어지면 결을 지운다(자글거리지 않게)
  fin: `float fw = fwidth(vF.x), ray = abs(fract(vF.x + .5) - .5), fine = 1. - smoothstep(.16, .5, fw);
    float tip = mix(.78 + .2 * smoothstep(.5, .0, ray), .985 - .03 * smoothstep(.2, .5, ray) * fine - .02 * fbm(vec3(vF.x * 1.7, 0., 3.)), vF.z), ew = max(.02, fwidth(vF.y)); diffuseColor.a = 1. - smoothstep(tip - ew, tip, vF.y); if (diffuseColor.a < .04) discard;
    float bone = 1. - smoothstep(.05, .13 + fw, ray), split = (1. - smoothstep(.02, .07 + fw, abs(ray - .16 * vF.y))) * vF.z; bone = max(bone * (1. - vF.y * .4 * vF.z), split * vF.y * .5) * fine;
    vec4 c = vec4(mix(mix(vec3(.030, .035, .044), vec3(.085, .094, .108), fbm(vec3(vF.xy * vec2(1.3, 5.), 1.))), vec3(.12, .125, .13), bone * .6 + (1. - fine) * .2), 1.); gH = bone * .02; gRough = .62;`,
});
onFish(() => { const g = F.grid ?? R0.grid; Y0 = g.y0; Y1 = g.y1; HL = F.head; LAY_X = F.layX ?? RX(R0.layX);
  // 누운 꼬리의 처짐 — 꼬리자루 밑면이 도마에서 뜬 높이를 기준 생선과 같게 둔다. 기준 생선의 세기를 cm 그대로 쓰면 긴 생선의 꼬리가 도마 밑으로 꺼진다(농어 꼬리자루 −0.8mm)
  // (누운 높이는 butcher3d의 REST_H와 같은 식 — 생선 줄에 rest가 없으면 기준 생선 높이를 두께 몫으로)
  const gapRef = R0.rest.h - refW(R0.tail) - LAY * (R0.tail - R0.layX) ** 2;
  LAYK = F === R0 ? LAY : ((F.rest ? F.rest.h : R0.rest.h * KW) - at('w', X_TAIL) - gapRef) / (X_TAIL - LAY_X) ** 2; GLSL_CUT = glslCut(); KEEP = keep(); FRAG = frag(); });

export function createFishBody(THREE) {
  const half = THREE.DataUtils.toHalfFloat, tex = skinTextures(THREE);
  const dt = (d, w, h, f) => { const t = new THREE.DataTexture(d, w, h, f, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const cutD = new Uint16Array(NX * 4), hD = new Uint16Array(NX * NV), headD = new Uint16Array(NY * 2 * 4), kidD = new Uint16Array(NX);
  const U = { uProf: { value: profileTexture(THREE) }, uCut: { value: dt(cutD, NX, 1, THREE.RGBAFormat) }, uHm: { value: dt(hD, NX, NV, THREE.RedFormat) }, uHead: { value: dt(headD, NY, 2, THREE.RGBAFormat) }, uKid: { value: dt(kidD, NX, 1, THREE.RedFormat) },
    uLay: { value: 1 }, uSkin: { value: tex.col }, uSkinH: { value: tex.hgt }, uBlood: { value: 1 }, uGuide: { value: new THREE.Vector3(0, 0, 0) }, uFree: { value: 0 }, uOff: { value: 0 }, /** 1 = 아래 살을 이미 떠낸 몸(둘째 면) — 뼈 밑에는 아무것도 없다 */ uThin: { value: 0 }, uFold: { value: new THREE.Vector4(99, 0, 1, 0) }, uFoldA: { value: new THREE.Vector4(0, 6, 0.5, 0) } };

  /** 재질 — 물리 재질에 몸속 색과 가르기를 끼운다(그림자 깊이도 같은 가르기) */
  const hook = (part, vert, frag, bend, extra = '', depth = false) => (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_SHAPE}${GLSL_CUT}varying vec3 vQ; varying vec3 vF; attribute vec3 fuv;`)
      .replace('#include <beginnormal_vertex>', depth ? '' : `${vert} vQ = q; vF = fuv; ${bend ? 'q = foldU(bendU(q, n0), n0);' : ''} ${part === 'H' ? '' : 'q = lay(q);'} vec3 objectNormal = n0;`)
      .replace('#include <begin_vertex>', !depth ? 'vec3 transformed = q;' : `${vert} vQ = q; vF = fuv; ${bend ? 'q = foldU(bendU(q, n0), n0);' : ''} ${part === 'H' ? '' : 'q = lay(q);'} vec3 transformed = q;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uFree, uOff;\n${GLSL_SHAPE}${GLSL_CUT}${GLSL_FLESH}${GLSL_SKIN}${GLSL_BUMP}`)
      .replace('#include <map_fragment>', `${KEEP[part] ?? ''} ${extra} ${frag} diffuseColor.rgb = c.rgb * gAo;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, gH, gl_FrontFacing ? 1. : -1.);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uGlow;').replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= gAo; reflectedLight.directSpecular *= gAo;')
      .replace('uniform float uFree', 'uniform float uGlow; uniform float uFree');
  };
  // 비슷한 셰이더끼리 섞이지 않게 열쇠를 따로 준다(three는 onBeforeCompile 글이 같으면 프로그램을 함께 쓴다)
  let key = 0;
  const make = (part, vert, frag, o = {}) => {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, side: o.side ?? THREE.DoubleSide, clearcoat: o.coat ?? 0.6, clearcoatRoughness: o.cr ?? 0.22, envMapIntensity: o.env ?? 0.9, reflectivity: 0.4 });
    const id = `b3d${key++}`, h = hook(part, vert, frag, o.bend, o.extra), hd = hook(part, vert, o.cut ? frag : 'vec4 c = vec4(1.);', o.bend, o.extra, true);
    m.alphaToCoverage = !!o.a2c; m.onBeforeCompile = (sh) => { sh.uniforms.uGlow = { value: o.glow ?? 0 }; h(sh); }; m.customProgramCacheKey = () => id;
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    d.onBeforeCompile = (sh) => { sh.uniforms.uGlow = { value: 0 }; hd(sh); }; d.customProgramCacheKey = () => `${id}d`;
    return { m, d };
  };
  const mesh = (geo, mat, parent) => { if (!geo.attributes.fuv) geo.setAttribute('fuv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2)); const o = new THREE.Mesh(geo, mat.m); o.customDepthMaterial = mat.d; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; };

  // 격자 — 옆면 두 장 · 갈라진 면
  const XS = 280, TS = 84, pos = [], nor = [], idx = [];
  for (let i = 0; i <= XS; i++) for (let j = 0; j <= TS; j++) {
    const u = i / XS, x = RX(29.25) * (u < 0.12 ? u * u / 0.12 * 0.62 + u * 0.38 : u), f = (j / TS - 0.5) * Math.PI, ym = at('ym', x), y = ym + Math.sin(f) * (f > 0 ? yTop(x) - ym : ym - yBot(x)), z = surfZ(x, y), e = 0.03;
    const gx = (surfZ(x + e, y) - surfZ(Math.max(0, x - e), y)) / (2 * e), k = Math.max(0.0001, Math.cos(f)), gy = k < 0.05 ? -Math.sign(f) * 9 : (surfZ(x, y + e * k) - surfZ(x, y - e * k)) / (2 * e * k), l = Math.hypot(gx, gy, 1);
    pos.push(x, y, z); nor.push(-gx / l, -gy / l, 1 / l);
  }
  for (let i = 0; i < XS; i++) for (let j = 0; j < TS; j++) { const p = i * (TS + 1) + j, q = p + TS + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  const side = (s) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v, i) => i % 3 === 2 ? v * s : v), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor.map((v, i) => i % 3 === 2 ? v * s : v), 3)); g.setIndex(s > 0 ? idx : idx.map((_, i) => idx[i - i % 3 + (2 - i % 3)])); return g; };
  const top = side(1), bot = side(-1), inner = side(1);
  const sheet = (() => { const g = new THREE.PlaneGeometry(Y1 - Y0, 6, 180, 60), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, 0, p.getX(i) + (Y0 + Y1) / 2, p.getY(i)); return g; })();

  const group = new THREE.Group(), head = new THREE.Group(), upper = new THREE.Group(), carcass = new THREE.Group(); group.add(head, upper, carcass);
  const M = {
    skinU: make('U', VERT.skin, FRAG.skin, { bend: 1, coat: 0.8, cr: 0.2 }), skinL: make('L', VERT.skin, FRAG.skin, { coat: 0.8, cr: 0.2, extra: `if (uThin > .5 && vQ.x < ${X_TAIL}) discard;` }), skinT: make('T', VERT.skin, FRAG.skin, { coat: 0.8, cr: 0.2 }), skinH: make('H', VERT.skin, FRAG.skin, { coat: 0.8, cr: 0.2 }),
    inU: make('U', VERT.inner('hU'), FRAG.innerU, { bend: 1, glow: 0.05 }), inL: make('L', VERT.inner('hL'), FRAG.innerL, { glow: 0.05, extra: `if (vQ.x > ${X_TAIL} || uThin > .5 && vQ.y < boneEnd(vQ.x)) discard;` }),
    crU: make('X', VERT.head('1.'), FRAG.cross('U'), { cut: 1, bend: 1, glow: 0.05 }), crL: make('X', VERT.head('1.'), FRAG.cross('L'), { cut: 1, glow: 0.05 }), crH: make('X', VERT.head('-1.'), FRAG.cross('H'), { cut: 1, glow: 0.05 }),
    taU: make('X', VERT.tail('1.'), FRAG.cross('T'), { cut: 1, bend: 1, glow: 0.05 }), taL: make('X', VERT.tail('-1.'), FRAG.cross('T'), { cut: 1, glow: 0.05 }),
    finL: make('L', VERT.skin, FRAG.fin, { cut: 1, coat: 0.12, a2c: 1 }), finH: make('X', VERT.skin, FRAG.fin, { cut: 1, coat: 0.12, a2c: 1 }),
  };
  mesh(top, M.skinU, upper); mesh(inner, M.inU, upper); mesh(sheet, M.crU, upper); mesh(sheet, M.taU, upper);
  mesh(bot, M.skinL, carcass); mesh(top, M.skinT, carcass); mesh(inner, M.inL, carcass); mesh(sheet, M.crL, carcass); const stub = mesh(sheet, M.taL, carcass); stub.visible = false;
  mesh(top, M.skinH, head); mesh(bot, M.skinH, head); mesh(sheet, M.crH, head);
  for (const k of bodyFins()) mesh(finGeometry(THREE, FINS[k], (x, y, s, u) => [x, y, (k === 'caudal' ? Math.sin(u * 0.9) : Math.sin(u * 1.7)) * 0.05 * s]), M.finL, carcass);
  // 가슴 · 배지느러미 — 머리 쪽에 붙는다. 처음부터 주둥이 쪽으로 젖혀 껍질을 타고 눕혀 둔다(왼손이 누르는 쪽 · 칼은 그 뒤로 지난다)
  for (const s of [1, -1]) {
    mesh(finGeometry(THREE, foldRays(FINS.pectoral, Math.PI + 0.12, 0.24), (x, y, t) => [x, y, s * (surfZ(Math.max(0.4, x), y) + 0.04 + 0.1 * Math.sin(t * 2.6))]), M.finH, head);
    mesh(finGeometry(THREE, foldRays(FINS.pelvic, Math.PI - 0.1, 0.12), (x, y, t) => [x, Math.min(y, yBot(x) + 0.12), s * (0.45 + t * 0.25)]), M.finH, head);
  }
  // 눈
  const EYE = F.eye ?? R0.eye, eyeM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#15161a'; g.fillRect(0, 0, 256, 256); const r = g.createRadialGradient(128, 128, 40, 128, 128, 104); r.addColorStop(0, EYE.iris[0]); r.addColorStop(0.35, EYE.iris[1]); r.addColorStop(0.8, EYE.iris[2]); r.addColorStop(1, '#22201c'); g.fillStyle = r; g.beginPath(); g.arc(128, 128, 106, 0, 7); g.fill(); g.fillStyle = '#050608'; g.beginPath(); g.ellipse(124, 128, 52, 50, 0, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; })() });
  for (const s of [1, -1]) { const g = new THREE.SphereGeometry(EYE.r, 40, 20, 0, 7, 0, 1.25), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (EYE.r * 2), 0.5 + p.getZ(i) / (EYE.r * 2)); const e = new THREE.Mesh(g, eyeM); e.rotation.x = s * Math.PI / 2; e.scale.y = 0.42; e.position.set(EYE.x, EYE.y, s * (surfZ(EYE.x, EYE.y) - 0.16)); const tilt = new THREE.Group(); tilt.add(e); head.add(tilt); e.castShadow = false; e.receiveShadow = true; }

  // ── 칼자국 표 ──
  const S = { H: new Float32Array(NX * NV), cD: new Float32Array(NX), cV: new Float32Array(NX), /** free = 접힌 금이 지나는 길이 — 그 뒤(꼬리 쪽)는 접기가 맡는다 */ lift: { x: RX(14), d: 0, v: 0, w: 7, free: 99, /** 뱃벽이 제자리로 내려와 덮인 몫 — 뜰 때는 아무도 배를 들지 않는다 */ shut: 0 }, kid: new Float32Array(NX),
    head: [0, 1].map(() => ({ x: new Float32Array(NY), tan: new Float32Array(NY), deep: new Float32Array(NY) })) };
  const hingeD = new Float32Array(NX), angD = new Float32Array(NX), hingeV = new Float32Array(NX), angV = new Float32Array(NX), wedgeD = new Float32Array(NX), wedgeV = new Float32Array(NX);
  const yv = (i, j) => lerp(P.yB[i], P.yT[i], j / (NV - 1));
  function reset() {
    for (let i = 0; i < NX; i++) { const x = xOf(i); S.cD[i] = P.yT[i]; S.cV[i] = P.yB[i]; S.kid[i] = 1; for (let j = 0; j < NV; j++) S.H[j * NX + i] = boneZ(x, yv(i, j)) + 0.02; }
    if (group.scale.z < 0) S.head.reverse(); group.scale.z = 1; U.uThin.value = 0; for (const h of S.head) h.cut = null;
    for (const h of S.head) for (let j = 0; j < NY; j++) { h.x[j] = HEAD_LINE(yOf(j)); h.tan[j] = 0; h.deep[j] = 0; }
    S.lift.d = S.lift.v = S.lift.shut = 0; wedgeD.fill(0); wedgeV.fill(0); S.lift.free = 99; U.uFoldA.value.x = 0; U.uFree.value = U.uOff.value = 0; stub.visible = false; dirtyH = dirtyHead = dirtyKid = true;
  }
  /** 뒤집어 둘째 면을 뜬다 — 몸은 좌우가 같으므로 거울로 비춘 새 면이 위 살이 된다. 먼저 뜬 쪽은 뼈만 남았다 */
  function turnOver() {
    group.scale.z = -1; S.head.reverse(); U.uThin.value = 1; for (let i = 0; i < NX; i++) { S.cD[i] = P.yT[i]; S.cV[i] = P.yB[i] + 0.35 * smooth(0, 0.35, P.cH[i]); for (let j = 0; j < NV; j++) S.H[j * NX + i] = boneZ(xOf(i), yv(i, j)) + 0.02; }
    S.lift.d = S.lift.v = 0; S.lift.shut = 1; S.lift.free = 99; wedgeD.fill(0); wedgeV.fill(0); U.uFoldA.value.x = 0; U.uFree.value = 0; stub.visible = false; dirtyH = dirtyHead = true;
  }
  let dirtyH = true, dirtyHead = true, dirtyKid = true;
  const blur = (src, out, r) => { let s = 0; const n = src.length; for (let k = -r; k <= r; k++) s += src[clamp(k, 0, n - 1)]; for (let i = 0; i < n; i++) { out[i] = s / (2 * r + 1); s += src[Math.min(n - 1, i + r + 1)] - src[Math.max(0, i - r)]; } };
  const t1 = new Float32Array(NX), t2 = new Float32Array(NX);
  /**
   * 살은 길이 쪽으로 뻣뻣하다 — 날과 손이 든 자리 사이가 혼자 처지지 않고 한 줄로 이어진다(든 자리들을 위로 두른 팽팽한 선).
   * 자리마다 따로 들면 살 끝이 물결친다.
   */
  const ST = 4, STIFF = 20, knot = new Float32Array(Math.ceil(NX / ST));
  function stiffen(a) {
    const n = knot.length; for (let k = 0; k < n; k++) knot[k] = a[Math.min(NX - 1, k * ST)];
    for (let k = 0; k < n; k++) { let top = knot[k]; for (let l = Math.max(0, k - STIFF); l < k; l++) for (let r = Math.min(n - 1, k + STIFF); r > k; r--) top = Math.max(top, (knot[l] * (r - k) + knot[r] * (k - l)) / (r - l)); for (let i = k * ST; i < Math.min(NX, k * ST + ST); i++) a[i] = top; }
  }
  /** 베인 앞선 → 휘는 축과 각(길이 쪽으로 고르게) */
  function sync() {
    const { x: lx, d, v, w } = S.lift;
    blur(S.cD, t1, 7); blur(t1, hingeD, 5); blur(S.cV, t1, 7); blur(t1, hingeV, 5);
    for (let i = 0; i < NX; i++) {
      const x = xOf(i), g = 0.35 + 0.65 * Math.exp(-(((x - lx) / w) ** 2)), oD = clamp((P.yT[i] - S.cD[i]) / 2.4) * smooth(S.lift.free - 1.5, S.lift.free - 6, x), oV = clamp((S.cV[i] - P.yB[i]) / 2.4);
      t1[i] = Math.max(oD * d * g, wedgeD[i] * smooth(S.lift.free + 0.5, S.lift.free - 2, x)); t2[i] = Math.max(oV * v * g * (1 - S.lift.shut * smooth(X_VENT + 3, X_VENT - 0.5, x)), wedgeV[i] * smooth(S.lift.free + 0.5, S.lift.free - 2, x));
    }
    if (S.lift.free < 90) { stiffen(t1); stiffen(t2); }
    blur(t1, angD, 9); blur(angD, t1, 7); angD.set(t1); blur(t2, angV, 9); blur(angV, t2, 7); angV.set(t2);
    for (let i = 0; i < NX; i++) { cutD[i * 4] = half(hingeD[i]); cutD[i * 4 + 1] = half(angD[i]); cutD[i * 4 + 2] = half(hingeV[i]); cutD[i * 4 + 3] = half(angV[i]); }
    U.uCut.value.needsUpdate = true;
    if (dirtyH) { for (let k = 0; k < hD.length; k++) hD[k] = half(S.H[k]); U.uHm.value.needsUpdate = true; dirtyH = false; }
    if (dirtyKid) { for (let i = 0; i < NX; i++) kidD[i] = half(S.kid[i]); U.uKid.value.needsUpdate = true; dirtyKid = false; }
    if (dirtyHead) { S.head.forEach((h, r) => { for (let j = 0; j < NY; j++) { const o = (r * NY + j) * 4; headD[o] = half(h.x[j]); headD[o + 1] = half(h.tan[j]); headD[o + 2] = half(surfZ(h.x[j], yOf(j))); headD[o + 3] = half(h.deep[j]); } }); U.uHead.value.needsUpdate = true; dirtyHead = false; }
  }
  /** 살이 휘는 길이 — 얕게 벤 자락은 짧게 접힌다 */
  const bendLen = (x, hy, up) => clamp(0.85 * Math.abs((up > 0 ? yTop(x) : yBot(x)) - hy), 0.35, BEND);
  /** 날이 밀어 올리는 몫 — top(x, y) = 그 자리에서 날 윗면의 높이(날이 없으면 -99). 자락 안쪽 면이 날 위로 올라올 때까지 연다 */
  function wedge(top, ups, dt) {
    const st = 4, sag = Math.exp(-dt * (ups.length ? 0.06 : 1.6)); for (let i = 0; i < NX; i++) { wedgeD[i] *= sag; wedgeV[i] *= sag; } /* 한 번 벌어진 살은 그대로 버틴다 — 칼을 뗐다 다시 대는 동안에도. 그 일이 끝나야(ups가 비면) 내려앉는다. 지나간 자리마다 바로 덮으면 살이 물처럼 출렁인다 */ if (!top) return;
    for (const up of ups) for (let i = 0, R = up > 0 || ups.length > 1 ? 3 : 1, W = up > 0 ? wedgeD : wedgeV, F = up > 0 ? S.cD : S.cV; i < NX; i += st) {
      const x = xOf(i), hy = F[i], len = Math.abs((up > 0 ? P.yT[i] : P.yB[i]) - hy); if (len < 0.08 || x > X_TAIL) continue;
      const B = bendLen(x, hy, up), hz = boneZ(x, hy), lay = drop(x); let A = 0;
      for (; A < 1.5; A += 0.02) { const k = Math.max(A, 1e-3) / B; let ok = true; for (const f of up > 0 ? [0.3, 0.6, 1] : [0.62, 1]) { /* 배쪽 자락은 칼등에 얹혀 덮인다 — 축 가까이까지 띄우면 통째로 솟는다 */ const s = len * f, a = k * Math.min(s, B), e = Math.max(0, s - B), sa = Math.sin(a), ca = Math.cos(a), t = Math.max(0, cavZ(x, hy + up * s) - hz); /* 뱃속 자리는 안벽이 이미 그만큼 위에 있다 */ if (hz + (1 - ca) / k + e * sa + t * ca - lay < top(x, hy + up * (sa / k + e * ca - t * sa)) + 0.04) { ok = false; break; } } if (ok) break; }
      if (A > 0.9) A = 0.9; if (A > 0) for (let j = Math.max(0, i - R * st); j <= Math.min(NX - 1, i + R * st); j++) W[j] = Math.max(W[j], A);
    }
  }
  const rd = (A, x) => { const u = clamp(x / XMAX) * (NX - 1), i = Math.min(NX - 2, u | 0); return lerp(A[i], A[i + 1], u - i); };
  /** 쉬는 자리 → 벌어진 자리(위 살, 접기와 누운 처짐은 뺀다) — bendU와 같은 식 */
  function bend(x, y, z) {
    const cD = rd(hingeD, x), cV = rd(hingeV, x), up = y > cD ? 1 : y < cV ? -1 : 0, A = up > 0 ? rd(angD, x) : up < 0 ? rd(angV, x) : 0;
    if (!up || A <= 0.002) return { x, y, z };
    const hy = up > 0 ? cD : cV, B = bendLen(x, hy, up), s = Math.abs(y - hy), k = A / B, hz = boneZ(x, hy), t = z - hz, a = k * Math.min(s, B), ca = Math.cos(a), sa = Math.sin(a), e = Math.max(0, s - B);
    return { x, y: hy + up * (sa / k + e * ca - t * sa), z: hz + (1 - ca) / k + e * sa + t * ca };
  }
  const drop = (x) => U.uLay.value * layZ(x);
  /** 쉬는 자리 → 화면에 보이는 자리(위 살) */
  function deform(x, y, z) {
    const p = bend(x, y, z), { x: fx, y: fy, z: nx, w: ny } = U.uFold.value, { x: A, y: B, z: hz } = U.uFoldA.value, s = (p.x - fx) * nx + (p.y - fy) * ny;
    if (A > 0.002 && s > 0) { const k = A / B, a = k * Math.min(s, B), t = p.z - hz, ca = Math.cos(a), sa = Math.sin(a), e = Math.max(0, s - B), d = sa / k + e * ca - t * sa - s; p.x += nx * d; p.y += ny * d; p.z = hz + (1 - ca) / k + e * sa + t * ca; }
    p.z -= drop(p.x); return p;
  }
  /** 보이는 자리의 점 하나를 접기 전 자리로 되돌린다(v를 바꾼다) — 손 경계는 접기 전 단면으로 잰다 */
  function unfold(v) {
    const { x: fx, y: fy, z: nx, w: ny } = U.uFold.value, { x: A, y: B, z: hz } = U.uFoldA.value; if (A <= 0.002) return;
    const w = (v.x - fx) * nx + (v.y - fy) * ny, h = v.z + drop(v.x) - hz, r = B / A; let a = Math.atan2(w, r - h), s, t; if (a < 0 && h > r) a += 2 * Math.PI;
    if (a <= 0) return; if (a < A) { s = a * r; t = r - Math.hypot(w, r - h); } else { const ca = Math.cos(A), sa = Math.sin(A), q = w - r * sa, u = h - r * (1 - ca); s = B + q * ca + u * sa; t = u * ca - q * sa; if (s < 0) return; }
    v.x += nx * (s - w); v.y += ny * (s - w); v.z = hz + t - drop(v.x);
  }
  reset(); sync();
  return {
    group, head, upper, carcass, stub, U, S, sync, wedge, bend, deform, unfold, reset, turnOver, drop, ix, xOf, yOf, yv, NX, NV, NY,
    mark: (k) => { if (k === 'H') dirtyH = true; else if (k === 'head') dirtyHead = true; else dirtyKid = true; },
    yIndex: (y) => clamp((y - Y0) / (Y1 - Y0) * (NY - 1), 0, NY - 1),
  };
}
export { X_TAIL, X_VENT };
