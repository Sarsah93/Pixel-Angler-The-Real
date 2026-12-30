/**
 * @file flatBody.mjs
 * @description 납작 생선의 몸 — 머리(내장이 붙은 채) · 중골(등뼈 판 + 지느러미) · 살 네 장(눈 있는 면 등 · 배 / 눈 없는 면 등 · 배). 살 한 장은 다시 등살(뱃살)과 지느러미살(엔가와) 둘이다.
 *
 * 둥근 생선(fishBody)은 셰이더에서 가르지만, 납작 생선은 칼길이 정해져 있어(등뼈 · 지느러미 뿌리 · 머리 S자) 처음부터 그 선에서 나뉜 덩이로 만든다.
 * 붙어 있을 때는 이음매가 보이지 않고, 휘고 눕는 식은 JS 한 곳(`peel` · `toBoard` · `laid`)에만 있다 — 손 · 칼도 같은 식을 부른다.
 */
import { createAnatomy, profTexture, flatGlsl, clamp, lerp, smooth, RIM } from './flatAnatomy.mjs';
import { flatSkin } from './flatSkin.mjs';

const E = 0.02, /** 이웃한 덩이 밑으로 겹쳐 두는 폭 — 붙어 있을 때 이음매가 비치지 않게 */ LAP = 0.07;
const BUMP = /* glsl */`
varying vec4 vQ; varying vec3 vF; float gH = 0.; float gRough = 1.;
vec3 bumpN(vec3 sp, vec3 N, float h, float face){ vec2 dH = vec2(dFdx(h), dFdy(h)); vec3 sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, N), R2 = cross(N, sx); float det = dot(sx, R1) * face; return normalize(abs(det) * N - sign(det) * (dH.x * R1 + dH.y * R2)); }
`;

/** 덩이 하나 — 격자 여러 장을 이어 붙인다. 점마다 옆 점 둘을 함께 들고 있어, 어떻게 휘어도 법선을 바로 셈한다 */
class Block {
  constructor(THREE, mat, flip) { this.T = THREE; this.q = []; this.a = []; this.b = []; this.s = []; this.k = []; this.f = []; this.i = []; this.flip = flip; this.mat = mat; }
  /** f(u, v) = 쉬는 자리 · kind 0 살 단면 · 1 껍질 · 2 뼈 판 · 3 머리 단면. sgn = 바깥이 du × dv 쪽인가 */
  grid(nu, nv, f, kind, sgn, fuv) {
    const o = this.q.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, e = 0.002, ea = u > 0.5 ? -e : e, eb = v > 0.5 ? -e : e, q = f(u, v), A = f(u + ea, v), B = f(u, v + eb), un = (P, w) => { const d = P.map((c, k) => (c - q[k]) * w), l = Math.hypot(...d) || 1; return d.map((c, k) => q[k] + c / l * E); };
      this.q.push(...q); this.a.push(...un(A, Math.sign(ea))); this.b.push(...un(B, Math.sign(eb))); this.s.push(sgn * this.flip); this.k.push(kind); this.f.push(...(fuv ? fuv(u, v) : [0, 0, 0]));
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = o + i * (nv + 1) + j, r = p + nv + 1; if (sgn * this.flip > 0) this.i.push(p, r, p + 1, p + 1, r, r + 1); else this.i.push(p, p + 1, r, p + 1, r + 1, r); }
    return this;
  }
  mesh() {
    const T = this.T, g = new T.BufferGeometry(), n = this.k.length, q4 = new Float32Array(n * 4); for (let i = 0; i < n; i++) { q4[i * 4] = this.q[i * 3]; q4[i * 4 + 1] = this.q[i * 3 + 1]; q4[i * 4 + 2] = this.q[i * 3 + 2]; q4[i * 4 + 3] = this.k[i]; }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('q', new T.BufferAttribute(q4, 4)); g.setAttribute('fuv', new T.Float32BufferAttribute(this.f, 3)); g.setIndex(this.i);
    const m = new T.Mesh(g, this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.m = m; return m;
  }
  /** 모든 점을 D(쉬는 자리 → 도마 자리)로 옮긴다 */
  put(D) {
    const P = this.m.geometry.attributes.position, N = this.m.geometry.attributes.normal, p = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], { q, s } = this;
    for (let i = 0, o = 0; i < s.length; i++, o += 3) {
      D(q[o], q[o + 1], q[o + 2], p); D(this.a[o], this.a[o + 1], this.a[o + 2], a); D(this.b[o], this.b[o + 1], this.b[o + 2], b);
      const ax = a[0] - p[0], ay = a[1] - p[1], az = a[2] - p[2], bx = b[0] - p[0], by = b[1] - p[1], bz = b[2] - p[2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = s[i] / (Math.hypot(nx, ny, nz) || 1);
      P.array[o] = p[0]; P.array[o + 1] = p[1]; P.array[o + 2] = p[2]; N.array[o] = nx * l; N.array[o + 1] = ny * l; N.array[o + 2] = nz * l;
    }
    P.needsUpdate = N.needsUpdate = true;
  }
}

/** 살 네 장의 이름 — 앞 글자 E 눈 있는 면 · B 눈 없는 면, 뒤 글자 D 등 쪽 · V 배 쪽 */
export const QUARTERS = { ED: [1, 1], EV: [1, -1], BD: [-1, 1], BV: [-1, -1] };

export function createFlatBody(THREE, F) {
  const A = createAnatomy(F), { surf, boneZ, boneCut, headX, edgeY, engawaY, spineY, at, edgeT } = A, skin = flatSkin(THREE, A), group = new THREE.Group(), M = F.mirror;
  const wMax = { U: Math.max(...A.P.wU), D: Math.max(...A.P.wD) }, cx = F.xmax / 2 + 1;
  const U = { uProf: { value: profTexture(THREE, A) }, uSkinE: { value: skin.eyed }, uSkinB: { value: skin.blind }, uBlood: { value: 1 } };
  const material = (frag, o = {}) => {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, clearcoat: o.coat ?? 0.7, clearcoatRoughness: 0.22, envMapIntensity: 0.9, reflectivity: 0.4 }); m.alphaToCoverage = !!o.a2c;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vQ; varying vec3 vF; attribute vec4 q; attribute vec3 fuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = q; vF = fuv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${flatGlsl(F)}${skin.glsl}${BUMP}`).replace('#include <map_fragment>', `${frag} diffuseColor.rgb = c.rgb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gRough;').replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, gH, gl_FrontFacing ? 1. : -1.);').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${(o.glow ?? 0.03).toFixed(2)};`);
    }; m.customProgramCacheKey = () => `flat_${F.name}_${o.key}`; return m;
  };
  const v3 = (a) => `vec3(${a.map((v) => ((v / 255) ** 2.2).toFixed(4)).join(', ')})`;
  const flesh = material(`vec4 c; if (vQ.w > .9 && vQ.w < 1.1) { c = skinCol(vQ.xyz, gH); gRough = .42 + .3 * gH; }
    else if (vQ.w > 1.9 && vQ.w < 2.1) { c = boneSheet(vQ.xy, gH); gRough = .5; }
    else { c = flesh(vQ.xyz, gH); gRough = .42; if (vQ.w > 2.5) { // 머리 단면 — 배 쪽에는 내장 주머니가 비친다
      vec4 p = prof(vQ.x, 0.), s = prof(vQ.x, 1.); float top = s.x - s.y - .25, bot = p.y + .9, e = (vQ.y - (top + bot) / 2.) / max(.1, (top - bot) / 2.), z = vQ.z / (surfZ(vQ.xyz) - .28), d = e * e + z * z; vec3 g = mix(vec3(.16, .02, .02), vec3(.34, .10, .08), fbm(vQ.xyz * 2.)); c.rgb = mix(c.rgb, vec3(.62, .60, .58), smoothstep(1.25, 1.05, d)); c.rgb = mix(c.rgb, g, smoothstep(1., .85, d)); } }`, { key: 'body', glow: 0.1 });
  const fin = material(`float fw = fwidth(vF.x), ray = abs(fract(vF.x) - .5) * 2., fine = 1. - smoothstep(.2, .7, fw), tip = .93 + .05 * (1. - ray) - .03 * fbm(vec3(vF.x * .4, 0., 3.)), ew = max(.02, fwidth(vF.y)); diffuseColor.a = 1. - smoothstep(tip - ew, tip, vF.y); if (diffuseColor.a < .04) discard;
    float n = fbm(vec3(vQ.xy * .9, 2.)), bone = smoothstep(.55, .85, ray) * fine; vec3 e = mix(${v3(F.skin.finDark)}, ${v3(F.skin.fin)}, smoothstep(.35, .62, n)); e = mix(e, ${v3(F.skin.light)}, bone * .45); e *= 1. - .25 * smoothstep(.75, 1., vF.y);
    vec3 b = mix(vec3(.55, .48, .42), vec3(.72, .66, .60), n); b = mix(b, vec3(.80, .76, .70), bone * .6); vec4 c = vec4(gl_FrontFacing ? e : b, 1.); gH = bone * .025; gRough = .6;`, { key: 'fin', a2c: true, coat: 0.25 });

  // ── 덩이 ──
  const B = {}, make = (name, mat, fill) => { const b = new Block(THREE, mat, M); fill(b); group.add(b.mesh()); B[name] = b; };
  /** 머리 칼선 ~ 꼬리 칼선 사이의 (u, v) → (x, y). lo · hi = 그 x에서의 y 두 끝 */
  const span = (lo, hi, x1 = F.tail) => (u, v) => { let x = lerp(10, x1, u), y = 0; for (let k = 0; k < 7; k++) { y = lerp(lo(x), hi(x), v); x = lerp(headX(y), x1, u); } return [x, y]; };
  const wall = (b, n, m, xy, z0, z1, kind, sgn) => b.grid(n, m, (u, w) => { const [x, y] = xy(u); return [x, y, lerp(z0(x, y), z1(x, y), w)]; }, kind, sgn);
  for (const [name, [s, h]] of Object.entries(QUARTERS)) for (const part of ['loin', 'engawa']) make(name + part, flesh, (b) => {
    const lo = part === 'loin' ? spineY : (x) => engawaY(x, h), hi = part === 'loin' ? (x) => engawaY(x, h) : (x) => edgeY(x, h), xy = span(lo, hi), top = (x, y) => s * surf(x, y, s), bot = (x, y) => s * Math.min(boneCut(x, y) + 0.012, surf(x, y, s) - 0.02), nv = part === 'loin' ? 30 : 12, g = s * h;
    b.grid(120, nv, (u, v) => { const [x, y] = xy(u, v); return [x, y, top(x, y)]; }, 1, g); b.grid(120, nv, (u, v) => { const [x, y] = xy(u, v); return [x, y, bot(x, y)]; }, 0, -g);
    wall(b, 120, 6, (u) => xy(u, 0), bot, top, 0, g); wall(b, 120, 6, (u) => xy(u, 1), bot, top, 0, -g); wall(b, nv, 6, (v) => xy(0, v), bot, top, 0, -g); wall(b, nv, 6, (v) => xy(1, v), bot, top, 0, g);
  });
  const low = (f) => (x, y) => { const z = f(x, y); return z - Math.sign(z) * 0.02; }, up = (x, y) => surf(x, y, 1), dn = (x, y) => -surf(x, y, -1), c01 = (v) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(v, -0.01, 1.01));
  make('frame', flesh, (b) => {
    for (const s of [1, -1]) { const xy = span((x) => edgeY(x, -1), (x) => edgeY(x, 1)); b.grid(200, 90, (u, v) => { const [x, y] = xy(u, v); return [x, y, s * boneZ(x, y)]; }, 2, s); }
    wall(b, 90, 3, (v) => span((x) => edgeY(x, -1), (x) => edgeY(x, 1))(0, v), (x, y) => -boneZ(x, y), boneZ, 2, -1);
    for (const h of [1, -1]) { const e = (x) => at(h > 0 ? 'yT' : 'yB', x), xy = span((x) => edgeY(x, h), e); for (const s of [1, -1]) b.grid(120, 6, (u, v) => { const [x, y] = xy(u, Math.sin(clamp(v, -0.01, 1) * Math.PI / 2)); return [x, y, s * surf(x, y, s)]; }, 1, s * h); wall(b, 120, 6, (u) => xy(u, 0), dn, up, 0, h); wall(b, 6, 6, (v) => xy(0, v), dn, up, 0, -h); }
    const tail = (u, v) => { const x = u < 1 / 12 ? F.tail - LAP * (1 - u * 12) : lerp(F.tail, F.xmax, (u * 12 - 1) / 11); return [x, lerp(at('yB', x), at('yT', x), c01(v))]; }; for (const s of [1, -1]) b.grid(12, 24, (u, v) => { const [x, y] = tail(u, v); return [x, y, s * (surf(x, y, s) - 0.015 * clamp(1 - u * 12))]; }, 1, s); wall(b, 24, 6, (v) => tail(0, v), low(dn), low(up), 0, -1);
  });
  make('head', flesh, (b) => {
    const HU = 109 / 110; // 마지막 한 칸만 칼선을 넘어 이웃 밑으로 들어간다
    const xy = (u, v) => { let x = 5 * u, y = 0; for (let k = 0; k < 9; k++) { y = lerp(at('yB', x), at('yT', x), c01(v)); x = u <= HU ? headX(y) * u / HU : headX(y) + LAP * (u - HU) / (1 - HU); } return [x, y]; };
    for (const s of [1, -1]) b.grid(110, 90, (u, v) => { const [x, y] = xy(u, v); return [x, y, s * (surf(x, y, s) - 0.015 * clamp((u - HU) / (1 - HU)))]; }, 1, s); wall(b, 90, 14, (v) => xy(1, v), low(dn), low(up), 3, 1); wall(b, 30, 4, (v) => xy(0, v), dn, up, 1, -1);
  });
  // 지느러미 — 줄기를 잇는 띠. 뿌리는 살 끝, 끝은 도마로 처진다
  const strip = (b, n, ray, sgn, nz = 3) => b.grid(n * nz, 7, (u, v) => { const r = ray(u), k = v; return [r[0] + r[2] * k, r[1] + r[3] * k, 0.05 * Math.sin(u * n * 1.3) * k + (r[4] ?? 0) * (1 - k * 0.6)]; }, 4, sgn, (u, v) => [u * n, v, 0]);
  /** 등 · 뒷지느러미 — a ~ b = 전체 가운데 이 덩이가 맡은 몫(등지느러미 앞쪽은 머리에 붙어 간다) */
  const edgeFin = ([x0, x1, len, n], h, a0 = 0, b0 = 1) => (b) => strip(b, Math.round(n * (b0 - a0)), (w) => { const u = lerp(a0, b0, w), x = lerp(x0, x1, u), l = len * Math.min(1, 0.25 + 1.9 * smooth(0, 0.42, u)) * (1 - 0.62 * smooth(0.62, 1, u)), a = 0.62 + 0.45 * u; return [x, at(h > 0 ? 'yT' : 'yB', x) - h * 0.12, Math.sin(a) * l, h * Math.cos(a) * l]; }, h);
  const neck = (headX(at('yT', headX(9))) - F.dorsal[0]) / (F.dorsal[1] - F.dorsal[0]); make('dorsalH', fin, edgeFin(F.dorsal, 1, 0, neck)); make('dorsal', fin, edgeFin(F.dorsal, 1, neck, 1)); make('anal', fin, edgeFin(F.anal, -1));
  make('caudal', fin, (b) => { const c = F.caudal; strip(b, c.n, (u) => { const t = u * 2 - 1, x = F.xmax - 0.35, y = lerp(at('yB', x), at('yT', x), u) * 0.96, a = t * 0.42; return [x, y, Math.cos(a) * c.len * (1 - c.round * t * t), t * (c.spread - at('yT', x))]; }, -1, 4); });
  // 가슴 · 배지느러미를 주둥이 쪽으로 젖힌 몫
  for (const s of [1, -1]) { const p = F.pectoral, v = F.pelvic, k = s > 0 ? 1 : 0.62;
    make(s > 0 ? 'pecE' : 'pecB', fin, (b) => b.grid(p.n * 3, 7, (u, w) => { const a = lerp(0.42, -0.62, u) , l = p.len * k * (1 - 0.35 * u); return [p.x + Math.cos(a) * l * w, p.y + (0.5 - u) * 0.9 * k + Math.sin(a) * l * w, s * 0.001]; }, 4, 1, (u, w) => [u * p.n, w, 0]));
    make(s > 0 ? 'pelE' : 'pelB', fin, (b) => b.grid(v.n * 3, 7, (u, w) => { const x = v.x + u * 1.3, a = lerp(-0.75, -0.3, u); return [x + Math.cos(a) * v.len * w, at('yB', x) + 0.1 + Math.sin(a) * v.len * w, s * 0.15]; }, 4, -1, (u, w) => [u * v.n, w, 0])); }
  // 눈 — 두 알 모두 눈 있는 면에 솟아 있다
  const iris = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = F.iris[0]; g.fillRect(0, 0, 128, 128); const r = g.createRadialGradient(64, 64, 20, 64, 64, 56); r.addColorStop(0, F.iris[2]); r.addColorStop(0.45, F.iris[1]); r.addColorStop(1, F.iris[0]); g.fillStyle = r; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill(); g.fillStyle = '#050608'; g.beginPath(); g.ellipse(64, 64, 25, 19, 0, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; })();
  const eyeM = new THREE.MeshPhysicalMaterial({ roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, map: iris }), eyes = F.eyes.map((e) => { const g = new THREE.SphereGeometry(e.r * 0.94, 32, 18, 0, 7, 0, 1.35), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (e.r * 1.9), 0.5 + p.getZ(i) / (e.r * 1.9)); const m = new THREE.Mesh(g, eyeM); m.scale.y = 0.62; m.castShadow = true; group.add(m); return { m, e }; });
  // 내장 — 머리에 붙은 채 딸려 나온다. 칼면 밖으로 조금 비어져 나온 간과 창자
  const kH = F.total / 44, gx = headX(-4 * kH), lump = (x, y, z, sx, sy, sz, col, rough = 0.25) => { const g = new THREE.SphereGeometry(1, 36, 24), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + 0.10 * Math.sin(a * 5 + b * 3) + 0.07 * Math.sin(b * 8 + c * 5); p.setXYZ(i, a * k * sx * kH, b * k * sy * kH, c * k * sz * kH); } g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: new THREE.Color(col).convertSRGBToLinear(), roughness: rough, clearcoat: 0.9, clearcoatRoughness: 0.12 })); m.castShadow = m.receiveShadow = true; group.add(m); return { m, at: [gx + x * kH, y * kH, z * kH] }; };
  const guts = [lump(-0.9, -2.7, 0.1, 1.5, 1.1, 0.95, 0x6b2f1e), lump(-0.55, -4.3, 0.15, 1.35, 1.0, 0.85, 0xc79c86, 0.32), lump(-0.35, -3.5, -0.35, 1.1, 0.75, 0.6, 0xd2ab92, 0.32), lump(-0.5, -5.3, 0, 1.2, 0.65, 0.65, 0xc08f78, 0.32), lump(-0.1, -3.2, 0.55, 0.45, 0.32, 0.3, 0x41672c, 0.15)];

  // ── 자세 ──
  /** 몸 전체 — turn 0 = 눈 있는 면이 위 · 1 = 눈 없는 면이 위. head = 머리를 뗀 몫 */
  const S = { turn: 0, head: { off: 0, x: 0, z: 0 }, fold: 0, q: {}, frame: { x: 0, z: 0, show: true } };
  for (const k in QUARTERS) S.q[k] = { /** 칼날이 지난 앞선(1 = 지느러미 뿌리 · 0 = 등뼈) — x를 넣으면 몫 */ front: () => 1, lift: 0, free: null, /** 지느러미살을 떼어 옮긴 거리 */ split: 0 };
  /** 몸은 얇고 물러 도마의 생김새대로 처진다 — 아래로 간 면이 도마에 앉는 만큼 내려앉힌다 */
  function sag(x, y, down) { const w = down > 0 ? wMax.D : wMax.U, t = Math.min(1.25, edgeT(clamp(x, 0, F.xmax), y)); return 0.9 * (w - at(down > 0 ? 'wD' : 'wU', x) * (1 - 0.66 * Math.pow(Math.max(0, t), 2.5))); }
  /** 몸 자리 → 도마 자리(위로 y). sy = 처짐을 재는 y */
  function toBoard(x, y, z, out, sy = y) {
    const a = S.turn * Math.PI, c = Math.cos(a), s = Math.sin(a), Y = y * c - z * s, Z = y * s + z * c, g = c > 0 ? sag(x, sy, 1) * c : -sag(x, sy, -1) * c, hc = lerp(wMax.D, wMax.U, S.turn) + 7 * Math.sin(a);
    out[0] = x - cx; out[1] = Math.max(0.03, hc + Z - g); out[2] = -Y * M; return out;
  }
  const BL = 1.7;
  /** 칼이 지난 데까지 들린 살 — 앞선을 축으로 둥글게 휜다 */
  function peel(q, s, h, x, y, z) {
    const f = q.front(clamp((x - headX(0)) / (F.tail - headX(0)))), hy = lerp(spineY(x), edgeY(x, h), f), d = (y - hy) * h; if (f >= 1 || d <= 0 || q.lift < 0.002) return null;
    const len = Math.abs(edgeY(x, h) - hy), Bn = clamp(0.85 * len, 0.35, BL), A1 = q.lift * smooth(0, 2.2, len), k = Math.max(A1, 1e-3) / Bn, a = k * Math.min(d, Bn), hz = boneZ(x, hy), t = z * s - hz, ca = Math.cos(a), sa = Math.sin(a), e = Math.max(0, d - Bn);
    return [x, hy + h * (sa / k + e * ca - t * sa), s * (hz + (1 - ca) / k + e * sa + t * ca), hy];
  }
  /** 떼어 낸 살 한 장 — 껍질을 밑으로 도마에 눕는다. free = { x, z, rot, skinUp } */
  const cent = {}; for (const k in QUARTERS) { const h = QUARTERS[k][1], x = lerp(headX(3 * h), F.tail, 0.42); cent[k] = [lerp(headX(0), F.tail, 0.5), (spineY(x) + edgeY(x, h)) / 2]; }
  function laid(q, name, s, h, part, x, y, z, out) {
    const f = q.free, [ox, oy] = cent[name], sf = surf(x, y, s), top = f.skinUp ? Math.abs(z) - Math.min(boneCut(x, y), sf) : sf - Math.abs(z), dy = (part === 'engawa' ? h * q.split : 0), Y = (f.skinUp ? s : -s) * (y + dy - oy) * M, X = x - ox, c = Math.cos(f.rot ?? 0), n = Math.sin(f.rot ?? 0);
    out[0] = f.x + X * c - Y * n; out[1] = 0.03 + Math.max(0, top); out[2] = f.z - (X * n + Y * c); return out;
  }
  function sync() {
    const W = (x, y, z, o) => toBoard(x, y, z, o), Fr = (x, y, z, o) => { toBoard(x, y, z, o); o[0] += S.frame.x; o[2] += S.frame.z; return o; }, H = (x, y, z, o) => { toBoard(x, y, z, o); o[0] += S.head.x; o[2] += S.head.z; return o; };
    B.frame.put(Fr); B.head.put(H); for (const k of ['dorsal', 'dorsalH', 'anal', 'caudal']) B[k].put((x, y, z, o) => { const ex = Math.max(0, x - F.xmax), lim = y > 0 ? at('yT', x) : at('yB', x), over = Math.max(0, y > 0 ? y - lim : lim - y); (k === 'dorsalH' ? H : Fr)(x, y, z, o); o[1] = Math.max(0.05 + Math.abs(z), o[1] - 0.10 * over * over - 0.05 * ex * ex); return o; });
    for (const s of [1, -1]) { const p = F.pectoral, n = s > 0 ? 'E' : 'B', a = S.fold * 2.75, c = Math.cos(a), i = Math.sin(a), px = p.x, py = p.y; B['pec' + n].put((x, y, z, o) => { const dx = x - px, dy = y - py, X = px + dx * c - dy * i, Y = py + dx * i + dy * c; return H(X, Y, s * (surf(clamp(X, 0.3, F.xmax), Y, s) + 0.05 + 0.06 * Math.hypot(dx, dy) * (1 - S.fold)), o); }); B['pel' + n].put(H); }
    for (const [name, [s, h]] of Object.entries(QUARTERS)) for (const part of ['loin', 'engawa']) { const q = S.q[name]; B[name + part].put(q.free ? (x, y, z, o) => laid(q, name, s, h, part, x, y, z, o) : (x, y, z, o) => { const p = peel(q, s, h, x, y, z); return p ? toBoard(p[0], p[1], p[2], o, p[3]) : W(x, y, z, o); }); }
    const t = [0, 0, 0], t2 = [0, 0, 0], v = new THREE.Vector3(), upv = new THREE.Vector3(0, 1, 0); for (const { m, e } of eyes) { const z = surf(e.x, e.y, 1); H(e.x, e.y, z - e.r * 0.28, t); H(e.x, e.y, z + 1, t2); m.position.set(...t); m.quaternion.setFromUnitVectors(upv, v.set(t2[0] - t[0], t2[1] - t[1], t2[2] - t[2]).normalize()); }
    for (const g of guts) { H(...g.at, t); g.m.position.set(...t); }
  }
  /** 감추고 보이기 — 이름의 앞머리로 */
  const show = (re, on) => { for (const k in B) if (re.test(k)) B[k].m.visible = on; if (re.test('head')) { for (const e of eyes) e.m.visible = on; for (const g of guts) g.m.visible = on; } };
  sync(); return { group, S, A, B, sync, show, toBoard, peel, cent, U, wMax, cx, RIM };
}
