/**
 * @file flatBody.mjs
 * @description 납작 생선의 몸 — 머리(내장이 붙은 채) · 중골(등뼈 판 + 지느러미) · 살 네 장(눈 있는 면 등 · 배 / 눈 없는 면 등 · 배). 살 한 장은 다시 등살(뱃살)과 지느러미살(엔가와) 둘이다.
 *
 * 둥근 생선(fishBody)은 셰이더에서 가르지만, 납작 생선은 칼길이 정해져 있어(등뼈 · 지느러미 뿌리 · 머리의 두 칼) 처음부터 그 선에서 나뉜 덩이로 만든다.
 * 붙어 있을 때는 이음매가 보이지 않는다. 들린 살의 휨은 `peel` 한 곳에 있고, 도마에 처지는 몫만 셰이더(`sagZ`)와 JS(`sag`)에 나란히 둔다 — 손 · 칼도 같은 식을 부른다.
 * 자리: 몸 자리(x 머리 → 꼬리 · y 등지느러미 쪽 · z 눈 있는 면). 묶음(group)의 변환이 도마 위 자세다. 오른쪽 눈 생선(도다리)은 묶음의 y를 뒤집는다.
 */
import { createAnatomy, profTexture, flatGlsl, clamp, lerp, smooth, RIM } from './flatAnatomy.mjs';
import { flatSkin } from './flatSkin.mjs';

const E = 0.02, /** 이웃한 덩이 밑으로 겹쳐 두는 폭 — 붙어 있을 때 이음매가 비치지 않게 */ LAP = 0.07;
/** 들린 살이 휘는 길이(cm) · 칼자국 표의 칸 수 · 껍질 두께 */
const BL = 1.7; export const NC = 96, HIDE = 0.085;
const BUMP = /* glsl */`
varying vec4 vQ; varying vec3 vF; float gH = 0.; float gRough = 1.; uniform vec4 uGuide; // 안내선 — 갈래(1 머리 위 · 2 머리 아래 · 3 꼬리 · 4 등뼈 · 5 등 쪽 지느러미 · 6 배 쪽) · 짙기 · 흐름 · 면
vec3 bumpN(vec3 sp, vec3 N, float h, float face){ vec2 dH = vec2(dFdx(h), dFdy(h)); vec3 sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, N), R2 = cross(N, sx); float det = dot(sx, R1) * face; return normalize(abs(det) * N - sign(det) * (dH.x * R1 + dH.y * R2)); }
`;

/** 덩이 하나 — 격자 여러 장을 이어 붙인다. 점마다 옆 점 둘을 함께 들고 있어, 어떻게 휘어도 법선을 바로 셈한다 */
export class Block {
  constructor(THREE, mat) { this.T = THREE; this.mat = mat; this.q = []; this.a = []; this.b = []; this.s = []; this.k = []; this.f = []; this.i = []; this.c = []; }
  /** f(u, v) = 쉬는 자리 · kind 0 살 단면 · 1 껍질 · 2 뼈 판 · 3 머리 단면 · 5 껍질 안쪽. sgn = 바깥이 du × dv 쪽인가 */
  grid(nu, nv, f, kind, sgn, fuv) {
    const o = this.q.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, e = 0.002, ea = u > 0.5 ? -e : e, eb = v > 0.5 ? -e : e, q = f(u, v), A = f(u + ea, v), B = f(u, v + eb), un = (P, w) => { const d = P.map((c, k) => (c - q[k]) * w), l = Math.hypot(...d) || 1; return d.map((c, k) => q[k] + c / l * E); };
      this.q.push(...q); this.a.push(...un(A, Math.sign(ea))); this.b.push(...un(B, Math.sign(eb))); this.s.push(sgn); this.k.push(kind); this.f.push(...(fuv ? fuv(u, v) : [0, 0, 0]));
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = o + i * (nv + 1) + j, r = p + nv + 1; if (sgn > 0) this.i.push(p, r, p + 1, p + 1, r, r + 1); else this.i.push(p, p + 1, r, p + 1, r + 1, r); }
    return this;
  }
  /** 여섯 면을 가진 토막 — P(u, v, w): w 0 = 안(뼈) 쪽 면 · 1 = 바깥 면. hand = (u, v, w)가 오른손 자리인가. kinds = [안, 바깥, 옆] */
  box(P, [nu, nv, nw], hand, [k0, k1, ks]) {
    this.grid(nu, nv, (u, v) => P(u, v, 1), k1, hand); this.grid(nu, nv, (u, v) => P(u, v, 0), k0, -hand);
    this.grid(nu, nw, (u, w) => P(u, 0, w), ks, hand); this.grid(nu, nw, (u, w) => P(u, 1, w), ks, -hand); this.grid(nv, nw, (v, w) => P(0, v, w), ks, -hand); this.grid(nv, nw, (v, w) => P(1, v, w), ks, hand); return this;
  }
  mesh() {
    const T = this.T, g = new T.BufferGeometry(), n = this.k.length, q4 = new Float32Array(n * 4); for (let i = 0; i < n; i++) { q4[i * 4] = this.q[i * 3]; q4[i * 4 + 1] = this.q[i * 3 + 1]; q4[i * 4 + 2] = this.q[i * 3 + 2]; q4[i * 4 + 3] = this.k[i]; }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('q', new T.BufferAttribute(q4, 4)); g.setAttribute('fuv', new T.Float32BufferAttribute(this.f, 3)); g.setIndex(this.i);
    const m = new T.Mesh(g, this.mat.m); m.customDepthMaterial = this.mat.d; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.block = this; this.m = m; return m;
  }
  /** 모든 점을 D(쉬는 자리 → 휜 자리)로 옮긴다. D(x, y, z, out) */
  put(D) {
    const P = this.m.geometry.attributes.position, N = this.m.geometry.attributes.normal, p = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], { q, s } = this; this.ver = (this.ver ?? 0) + 1;
    for (let i = 0, o = 0; i < s.length; i++, o += 3) {
      D(q[o], q[o + 1], q[o + 2], p); D(this.a[o], this.a[o + 1], this.a[o + 2], a); D(this.b[o], this.b[o + 1], this.b[o + 2], b);
      const ax = a[0] - p[0], ay = a[1] - p[1], az = a[2] - p[2], bx = b[0] - p[0], by = b[1] - p[1], bz = b[2] - p[2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = s[i] / (Math.hypot(nx, ny, nz) || 1);
      P.array[o] = p[0]; P.array[o + 1] = p[1]; P.array[o + 2] = p[2]; N.array[o] = nx * l; N.array[o + 1] = ny * l; N.array[o + 2] = nz * l;
    }
    P.needsUpdate = N.needsUpdate = true; return this;
  }
}
const SELF = (x, y, z, o) => { o[0] = x; o[1] = y; o[2] = z; return o; };

/** 살 네 장의 이름 — 앞 글자 E 눈 있는 면 · B 눈 없는 면, 뒤 글자 D 등 쪽 · V 배 쪽. 값 = [면, 쪽] */
export const QUARTERS = { ED: [1, 1], EV: [1, -1], BD: [-1, 1], BV: [-1, -1] };
export const quarterOf = (s, h) => (s > 0 ? 'E' : 'B') + (h > 0 ? 'D' : 'V');

export function createFlatBody(THREE, F) {
  const A = createAnatomy(F), { surf, boneZ, boneCut, headX, edgeY, engawaY, spineY, at } = A, skin = flatSkin(THREE, A), group = new THREE.Group(), kH = F.total / 44;
  const U = { uProf: { value: profTexture(THREE, A) }, uSkinE: { value: skin.eyed }, uSkinB: { value: skin.blind }, uBlood: { value: 1 }, uW: { value: new THREE.Vector2(A.W.U, A.W.D) }, uGuide: { value: new THREE.Vector4(0, 0, 0, 1) } }, /** 도마에 앉은 몸이 처지는 세기(눈 없는 면이 아래면 +) · 살 네 장은 떼어 내는 동안 저마다 펴진다 */ uSag = { value: 1 }, qSag = { ED: { value: 1 }, EV: { value: 1 }, BD: { value: 1 }, BV: { value: 1 } };
  const GLSL = flatGlsl(F);
  /** 재질 한 벌(그림 · 그림자). sag = 처짐을 따르는가 · fin = 지느러미처럼 끝이 더 처지는가 */
  const material = (frag, o = {}) => {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, clearcoat: o.coat ?? 0.7, clearcoatRoughness: 0.22, envMapIntensity: 0.9, reflectivity: 0.4 }), S = o.sag ?? uSag; m.alphaToCoverage = !!o.a2c;
    const vert = (sh, n) => { Object.assign(sh.uniforms, U, { uSag: S }); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec4 vQ; varying vec3 vF; attribute vec4 q; attribute vec3 fuv;\n${GLSL.split('// 여기부터 조각')[0]}`)
      .replace('#include <beginnormal_vertex>', n ? 'vec3 objectNormal = normal; { float e_ = .05, a_ = (sagZ(position.xy + vec2(e_, 0.)) - sagZ(position.xy - vec2(e_, 0.))) / (2. * e_), b_ = (sagZ(position.xy + vec2(0., e_)) - sagZ(position.xy - vec2(0., e_))) / (2. * e_); objectNormal = normalize(vec3(normal.x + a_ * normal.z, normal.y + b_ * normal.z, normal.z)); }' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `vec3 transformed = position; transformed.z -= sagZ(position.xy); vQ = q; vF = fuv;${o.fin ? ` { vec4 p_ = prof(position.x, 0.); float v_ = max(0., position.y > 0. ? position.y - p_.x : p_.y - position.y), x_ = max(0., position.x - ${F.xmax.toFixed(2)}); transformed.z -= uSag * (.085 * v_ * v_ + .16 * smoothstep(0., 5., x_)); }` : ''}`); };
    m.onBeforeCompile = (sh) => { vert(sh, true);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}${skin.glsl}${BUMP}`).replace('#include <map_fragment>', `${frag} diffuseColor.rgb = c.rgb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gRough;').replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, gH, gl_FrontFacing ? 1. : -1.);').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${(o.glow ?? 0.03).toFixed(2)};`);
    }; m.customProgramCacheKey = () => `flat_${F.name}_${o.key}`;
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = (sh) => vert(sh, false); d.customProgramCacheKey = () => `flat_${F.name}_${o.key}_d`;
    return { m, d, sag: S };
  };
  const v3 = (a) => `vec3(${a.map((v) => ((v / 255) ** 2.2).toFixed(4)).join(', ')})`, { top: hT, corner: hC, bot: hB } = F.head, n2 = (v) => v.toFixed(3);
  const FLESH = `vec4 c; if (vQ.w > .9 && vQ.w < 1.1) { c = skinCol(vQ.xyz, gH); gRough = .42 + .3 * gH;
      if (uGuide.y > .01 && vQ.z * uGuide.w > 0.) { vec4 p = prof(vQ.x, 0.), s = prof(vQ.x, 1.); float g = uGuide.x, d = 9., r = vQ.x; vec2 a = vec2(${n2(hT[0])}, ${n2(hT[1])}), k = vec2(${n2(hC[0])}, ${n2(hC[1])}), b = vec2(${n2(hB[0])}, ${n2(hB[1])}), e = normalize(g < 1.5 ? k - a : b - k), w = vQ.xy - (g < 1.5 ? a : k);
        if (g < 2.5) { d = g < 1.5 ? (vQ.y < k.y ? 9. : abs(w.x * e.y - w.y * e.x)) : (vQ.y > k.y ? 9. : abs(w.x * e.y - w.y * e.x)); r = vQ.y; } else if (g < 3.5) { d = abs(vQ.x - ${n2(F.tail)}); r = vQ.y; } else if (vQ.x < ${n2(F.tail)} && vQ.x > ${n2(hB[0])}) d = g < 4.5 ? abs(vQ.y - s.x) : g < 5.5 ? abs(vQ.y - p.x + ${n2(RIM)}) : abs(vQ.y - p.y - ${n2(RIM)});
        c.rgb = mix(c.rgb, vQ.z > 0. ? vec3(.55, .95, 1.) : vec3(.04, .34, .44), uGuide.y * .8 * (1. - smoothstep(.05, .10, d)) * step(.5, fract(r * .9 - uGuide.z))); } }
    else if (vQ.w > 1.9 && vQ.w < 2.1) { c = boneSheet(vQ.xy, gH); gRough = .5; }
    else if (vQ.w > 4.5) { float n = fbm(vQ.xyz * 3.); c = vec4(vQ.z > 0. ? mix(vec3(.20, .19, .17), vec3(.36, .35, .31), n) : mix(vec3(.62, .60, .56), vec3(.76, .74, .70), n), 1.); gH = n * .02; gRough = .35; }
    else { c = flesh(vQ.xyz, gH); gRough = .42; if (vQ.w > 2.5) { // 머리 단면 — 배 쪽에는 내장 주머니가 비친다
      vec4 p = prof(vQ.x, 0.), s = prof(vQ.x, 1.); float top = s.x - s.y - .25, bot = p.y + .9, e = (vQ.y - (top + bot) / 2.) / max(.1, (top - bot) / 2.), z = vQ.z / (surfZ(vQ.xyz) - .28), d = e * e + z * z; vec3 g = mix(vec3(.16, .02, .02), vec3(.34, .10, .08), fbm(vQ.xyz * 2.)); c.rgb = mix(c.rgb, vec3(.62, .60, .58), smoothstep(1.25, 1.05, d)); c.rgb = mix(c.rgb, g, smoothstep(1., .85, d)); } }`;
  const M = { flesh: material(FLESH, { key: 'body', glow: 0.1 }), Q: Object.fromEntries(Object.keys(QUARTERS).map((k) => [k, material(FLESH, { key: 'body', glow: 0.1, sag: qSag[k] })])),
    fin: material(`float fw = fwidth(vF.x), ray = abs(fract(vF.x) - .5) * 2., fine = 1. - smoothstep(.2, .7, fw), tip = .93 + .05 * (1. - ray) - .03 * fbm(vec3(vF.x * .4, 0., 3.)), ew = max(.02, fwidth(vF.y)); diffuseColor.a = 1. - smoothstep(tip - ew, tip, vF.y); if (diffuseColor.a < .04) discard;
    float n = fbm(vec3(vQ.xy * .9, 2.)), bone = smoothstep(.55, .85, ray) * fine; vec3 e = mix(${v3(F.skin.finDark)}, ${v3(F.skin.fin)}, smoothstep(.35, .62, n)); e = mix(e, ${v3(F.skin.light)}, bone * .45); e *= 1. - .25 * smoothstep(.75, 1., vF.y);
    vec3 b = mix(vec3(.55, .48, .42), vec3(.72, .66, .60), n); b = mix(b, vec3(.80, .76, .70), bone * .6); vec4 c = vec4(gl_FrontFacing ? e : b, 1.); gH = bone * .025; gRough = .6;`, { key: 'fin', a2c: true, coat: 0.25, fin: true }) };

  // ── 덩이 ── 머리 · 중골 · 살 네 장이 저마다 묶음 하나다(따로 움직인다)
  const B = {}, frame = new THREE.Group(), head = new THREE.Group(), Q = {}; group.add(frame, head); for (const k in QUARTERS) { Q[k] = new THREE.Group(); group.add(Q[k]); }
  const make = (name, parent, mat, fill) => { const b = new Block(THREE, mat); fill(b); parent.add(b.mesh()); B[name] = b; return b; };
  /** 머리 칼선 ~ x1 사이의 (u, v) → (x, y). lo · hi = 그 x에서의 y 두 끝 */
  const span = (lo, hi, x1 = F.tail) => (u, v) => { let x = lerp(10 * kH, x1, u), y = 0; for (let k = 0; k < 12; k++) { y = lerp(lo(x), hi(x), v); x += (lerp(headX(y), x1, u) - x) * 0.7; } return [x, y]; };
  const wall = (b, n, m, xy, z0, z1, kind, sgn) => b.grid(n, m, (u, w) => { const [x, y] = xy(u); return [x, y, lerp(z0(x, y), z1(x, y), w)]; }, kind, sgn);
  const bandOf = (h, part) => (part === 'loin' ? [spineY, (x) => engawaY(x, h)] : part === 'engawa' ? [(x) => engawaY(x, h), (x) => edgeY(x, h)] : [spineY, (x) => edgeY(x, h)]);
  for (const [name, [s, h]] of Object.entries(QUARTERS)) for (const part of ['loin', 'engawa']) make(name + part, Q[name], M.Q[name], (b) => { const xy = span(...bandOf(h, part)); b.box((u, v, w) => { const [x, y] = xy(u, v), T = surf(x, y, s); return [x, y, s * lerp(Math.min(boneCut(x, y) + 0.012, T - 0.02), T, w)]; }, [110, part === 'loin' ? 28 : 11, 5], s * h, [0, 1, 0]); });
  const low = (f) => (x, y) => { const z = f(x, y); return z - Math.sign(z) * 0.02; }, up = (x, y) => surf(x, y, 1), dn = (x, y) => -surf(x, y, -1), c01 = (v) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(v, -0.01, 1.01));
  make('frame', frame, M.flesh, (b) => {
    const all = span((x) => edgeY(x, -1), (x) => edgeY(x, 1)); for (const s of [1, -1]) b.grid(190, 84, (u, v) => { const [x, y] = all(u, v); return [x, y, s * boneZ(x, y)]; }, 2, s); wall(b, 90, 3, (v) => all(0, v), (x, y) => -boneZ(x, y), boneZ, 2, -1);
    for (const h of [1, -1]) { const xy = span((x) => edgeY(x, h), (x) => at(h > 0 ? 'yT' : 'yB', x)); for (const s of [1, -1]) b.grid(110, 6, (u, v) => { const [x, y] = xy(u, Math.sin(clamp(v, -0.01, 1) * Math.PI / 2)); return [x, y, s * surf(x, y, s)]; }, 1, s * h); wall(b, 110, 5, (u) => xy(u, 0), dn, up, 0, h); wall(b, 6, 5, (v) => xy(0, v), dn, up, 0, -h); }
    const tail = (u, v) => { const x = u < 1 / 12 ? F.tail - LAP * (1 - u * 12) : lerp(F.tail, F.xmax, (u * 12 - 1) / 11); return [x, lerp(at('yB', x), at('yT', x), c01(v))]; }; for (const s of [1, -1]) b.grid(12, 24, (u, v) => { const [x, y] = tail(u, v); return [x, y, s * (surf(x, y, s) - 0.015 * clamp(1 - u * 12))]; }, 1, s); wall(b, 24, 6, (v) => tail(0, v), low(dn), low(up), 0, -1);
  });
  make('head', head, M.flesh, (b) => {
    const HU = 99 / 100; // 마지막 한 칸만 칼선을 넘어 이웃 밑으로 들어간다
    const xy = (u, v) => { let x = 5 * u, y = 0; for (let k = 0; k < 14; k++) { y = lerp(at('yB', x), at('yT', x), c01(v)); x += ((u <= HU ? headX(y) * u / HU : headX(y) + LAP * (u - HU) / (1 - HU)) - x) * 0.75; } return [x, y]; };
    for (const s of [1, -1]) b.grid(100, 84, (u, v) => { const [x, y] = xy(u, v); return [x, y, s * (surf(x, y, s) - 0.015 * clamp((u - HU) / (1 - HU)))]; }, 1, s); wall(b, 84, 12, (v) => xy(1, v), low(dn), low(up), 3, 1); wall(b, 30, 4, (v) => xy(0, v), dn, up, 1, -1);
  });
  // 지느러미 — 줄기를 잇는 띠. 뿌리는 살 끝, 끝은 도마로 처진다
  const strip = (b, n, ray, sgn, nz = 3) => b.grid(n * nz, 7, (u, v) => { const r = ray(u), k = v; return [r[0] + r[2] * k, r[1] + r[3] * k, 0.05 * Math.sin(u * n * 1.3) * k]; }, 4, sgn, (u, v) => [u * n, v, 0]);
  /** 등 · 뒷지느러미 — a0 ~ b0 = 전체 가운데 이 덩이가 맡은 몫(등지느러미 앞쪽은 머리에 붙어 간다) */
  const edgeFin = ([x0, x1, len, n], h, a0 = 0, b0 = 1) => (b) => strip(b, Math.round(n * (b0 - a0)), (w) => { const u = lerp(a0, b0, w), x = lerp(x0, x1, u), l = len * Math.min(1, 0.25 + 1.9 * smooth(0, 0.42, u)) * (1 - 0.62 * smooth(0.62, 1, u)), a = 0.62 + 0.45 * u; return [x, at(h > 0 ? 'yT' : 'yB', x) - h * 0.12, Math.sin(a) * l, h * Math.cos(a) * l]; }, h);
  const neck = (headX(at('yT', headX(9 * kH))) - F.dorsal[0]) / (F.dorsal[1] - F.dorsal[0]); make('dorsalH', head, M.fin, edgeFin(F.dorsal, 1, 0, neck)); make('dorsal', frame, M.fin, edgeFin(F.dorsal, 1, neck, 1)); make('anal', frame, M.fin, edgeFin(F.anal, -1));
  make('caudal', frame, M.fin, (b) => { const c = F.caudal; strip(b, c.n, (u) => { const t = u * 2 - 1, x = F.xmax - 0.35, y = lerp(at('yB', x), at('yT', x), u) * 0.96, a = t * 0.42; return [x, y, Math.cos(a) * c.len * (1 - c.round * t * t), t * (c.spread - at('yT', x))]; }, -1, 4); });
  for (const s of [1, -1]) { const p = F.pectoral, v = F.pelvic, k = s > 0 ? 1 : 0.62, n = s > 0 ? 'E' : 'B';
    make('pec' + n, head, M.fin, (b) => b.grid(p.n * 3, 7, (u, w) => { const a = lerp(0.42, -0.62, u), l = p.len * k * (1 - 0.35 * u); return [p.x + Math.cos(a) * l * w, p.y + (0.5 - u) * 0.9 * k + Math.sin(a) * l * w, s * 0.001]; }, 4, 1, (u, w) => [u * p.n, w, 0]));
    make('pel' + n, head, M.fin, (b) => b.grid(v.n * 3, 7, (u, w) => { const x = v.x + u * 1.3 * kH, a = lerp(-0.75, -0.3, u); return [x + Math.cos(a) * v.len * w, at('yB', x) + 0.1 + Math.sin(a) * v.len * w, s * 0.15]; }, 4, -1, (u, w) => [u * v.n, w, 0])); }
  // 눈 — 두 알 모두 눈 있는 면에 솟아 있다
  const iris = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = F.iris[0]; g.fillRect(0, 0, 128, 128); const r = g.createRadialGradient(64, 64, 20, 64, 64, 56); r.addColorStop(0, F.iris[2]); r.addColorStop(0.45, F.iris[1]); r.addColorStop(1, F.iris[0]); g.fillStyle = r; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill(); g.fillStyle = '#050608'; g.beginPath(); g.ellipse(64, 64, 25, 19, 0, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; })();
  const eyeM = new THREE.MeshPhysicalMaterial({ roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, map: iris }), eyes = F.eyes.map((e) => { const g = new THREE.SphereGeometry(e.r * 0.94, 32, 18, 0, 7, 0, 1.35), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (e.r * 1.9), 0.5 + p.getZ(i) / (e.r * 1.9)); const m = new THREE.Mesh(g, eyeM), q = (d, x, y) => surf(e.x + x, e.y + y, 1); m.scale.y = 0.62; m.castShadow = true; m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-(q(0, 1, 0) - q(0, -1, 0)) / 4, -(q(0, 0, 1) - q(0, 0, -1)) / 4, 1).normalize()); head.add(m); return { m, e }; });
  // 내장 — 머리에 붙은 채 딸려 나온다. 칼면 밖으로 조금 비어져 나온 간과 창자
  const lump = (x, y, z, sx, sy, sz, col, rough = 0.25) => { const g = new THREE.SphereGeometry(1, 36, 24), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + 0.10 * Math.sin(a * 5 + b * 3) + 0.07 * Math.sin(b * 8 + c * 5); p.setXYZ(i, a * k * sx * kH, b * k * sy * kH, c * k * sz * kH); } g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: new THREE.Color(col).convertSRGBToLinear(), roughness: rough, clearcoat: 0.9, clearcoatRoughness: 0.12 })), Y = y * kH; m.castShadow = m.receiveShadow = true; head.add(m); return { m, at: [headX(Y) + x * kH, Y, z * kH] }; };
  const guts = [lump(-1.0, -2.6, 0.1, 1.5, 1.1, 0.95, 0x6b2f1e), lump(-0.75, -4.3, 0.15, 1.2, 1.0, 0.85, 0xc79c86, 0.32), lump(-0.75, -3.5, -0.35, 1.1, 0.75, 0.6, 0xd2ab92, 0.32), lump(-0.9, -5.4, 0, 1.0, 0.65, 0.62, 0xc08f78, 0.32), lump(-0.25, -3.1, 0.55, 0.42, 0.32, 0.3, 0x41672c, 0.15)];

  // ── 칼자국과 휨 ──
  const X0 = Math.min(hT[0], hB[0]), colX = (i) => lerp(X0, F.tail, i / (NC - 1)), col = (x) => clamp((x - X0) / (F.tail - X0)) * (NC - 1), rd = (a, x) => { const u = col(x), i = Math.min(NC - 2, u | 0); return a[i] + (a[i + 1] - a[i]) * (u - i); };
  /** 살마다 — f 앞선까지 뼈에 붙어 남은 폭(cm, 등뼈에서) · rim 지느러미 쪽 칼집 깊이 · lift 들린 각 · flat 떼어 눕힌 몫 · 눕혔을 때 껍질이 평평하다 */
  const S = { fold: 0, /** 꼬리 칼집 깊이(면마다) */ tail: { 1: 0, [-1]: 0 }, mid: { 1: new Float32Array(NC), [-1]: new Float32Array(NC) }, q: {} };
  const halfW = (x, h) => Math.abs(edgeY(x, h) - spineY(x)); // 등뼈 ~ 지느러미 뿌리
  function reset() { S.fold = 0; for (const s of [1, -1]) { S.mid[s].fill(0); S.tail[s] = 0; } for (const k in QUARTERS) { const h = QUARTERS[k][1]; S.q[k] = { f: Float32Array.from({ length: NC }, (_, i) => halfW(colX(i), h) + 0.2), fs: new Float32Array(NC), rim: new Float32Array(NC), lift: 0, flat: 0 }; soften(S.q[k]); } }
  /** 앞선을 길이 쪽으로 고르게 — 살은 뻣뻣해 칸마다 따로 휘지 않는다 */
  function soften(q) { const n = NC, t = q.t ??= new Float32Array(NC); for (let pass = 0, a = q.f, b = t; pass < 2; pass++, a = t, b = q.fs) for (let i = 0; i < n; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += a[clamp(i + k, 0, n - 1)]; b[i] = s / 7; } }
  /** 살 한 장의 쉬는 자리 → 휜 자리(처짐은 뺀 몸 자리) */
  function bend(name, x, y, z, o) {
    const [s, h] = QUARTERS[name], q = S.q[name], e = (y - spineY(x)) * h, f = rd(q.fs, x), W = halfW(x, h), rim = rd(q.rim, x), mid = rd(S.mid[s], x); let Y = y, Z = z;
    if (rim > 0.01) Y -= h * 0.13 * rim * smooth(0.9, 0, W - e); if (mid > 0.01) Y += h * 0.09 * mid * smooth(0.7, 0, e);
    const d = e - f; if (d > 0 && q.lift > 0.002) { const len = Math.max(0.05, W - f), b = clamp(0.85 * len, 0.35, BL), A1 = q.lift * smooth(0, 2.2, len), k = Math.max(A1, 1e-3) / b, a = k * Math.min(d, b), hy = spineY(x) + h * f, hz = boneCut(x, hy), t = z * s - hz, ca = Math.cos(a), sa = Math.sin(a), g = Math.max(0, d - b); Y = hy + h * (sa / k + g * ca - t * sa) + (Y - y) * ca; Z = s * (hz + (1 - ca) / k + g * sa + t * ca); }
    if (q.flat > 0) { const L = -s * (surf(x, y, s) - Math.abs(z)); Y = lerp(Y, y, q.flat); Z = lerp(Z, L, q.flat); }
    o[0] = x - 0.1 * S.tail[s] * smooth(F.tail - 1.2, F.tail, x) * (1 - q.flat); o[1] = Y; o[2] = Z; return o;
  }
  const putQuarter = (name) => { soften(S.q[name]); const D = (x, y, z, o) => bend(name, x, y, z, o); B[name + 'loin'].put(D); B[name + 'engawa'].put(D); };
  /** 가슴지느러미를 주둥이 쪽으로 젖힌다(칼이 그 뒤로 지난다) */
  const putFins = () => { const p = F.pectoral, a = S.fold * 2.75, c = Math.cos(a), i = Math.sin(a); for (const s of [1, -1]) B[s > 0 ? 'pecE' : 'pecB'].put((x, y, z, o) => { const dx = x - p.x, dy = y - p.y, X = p.x + dx * c - dy * i, Y = p.y + dx * i + dy * c; return SELF(X, Y, s * (surf(clamp(X, 0.3, F.xmax), Y, s) + 0.05 + 0.06 * Math.hypot(dx, dy) * (1 - S.fold)), o); }); };
  /** 처짐까지 넣은 몸 자리 */
  const sagOf = (x, y, v = uSag.value) => (Math.abs(v) < 0.001 ? 0 : v * A.sag(x, y, v));
  /** 눈과 내장은 처짐을 셰이더로 받지 않는다 — 자리를 옮긴다 */
  const seatHead = () => { for (const { m, e } of eyes) m.position.set(e.x, e.y, surf(e.x, e.y, 1) - e.r * 0.28 - sagOf(e.x, e.y)); for (const g of guts) g.m.position.set(g.at[0], g.at[1], g.at[2] - sagOf(g.at[0], g.at[1])); };
  reset(); for (const k of ['frame', 'head', 'dorsal', 'dorsalH', 'anal', 'caudal', 'pelE', 'pelB']) B[k].put(SELF); putFins(); for (const k in QUARTERS) putQuarter(k); seatHead();
  return { group, frame, head, Q, S, A, B, F, U, M, uSag, qSag, material, FLESH, span, bandOf, bend, putQuarter, putFins, reset, sagOf, seatHead, colX, col, rd, X0, halfW, RIM, kH, guts, eyes };
}
