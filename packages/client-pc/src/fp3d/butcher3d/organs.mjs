/**
 * @file organs.mjs
 * @description 415 손질 3D — 뱃속 내장 한 벌(간 · 위 · 창자 · 유문수 · 쓸개 · 지라 · 부레). 몸 자리(x · y · z) 그대로 놓인다.
 * 자리와 크기는 기준 생선(감성돔)의 것을 적고, 다른 생선은 제 뱃속에 맞춰 옮기고 줄인다.
 * 손가락이 지나는 자리는 그 밑으로 눌려 비킨다 — 손가락이 내장을 뚫지 않는다.
 */
import { RX, RY, KD, KW, fl } from './fishAnatomy.mjs';

export const BEADS = 18;
/** 손가락 구슬(몸 자리) 밑으로 눌린다 — 구슬 아랫면보다 높은 점을 그 아랫면으로 내린다 */
const glslPress = () => /* glsl */`uniform vec4 uBead[${BEADS}]; uniform mat4 uToBody; uniform float uWall;
/** 아래 뱃벽 안쪽 — 당겨 나온 내장은 이 턱을 넘어 걸친다 */
float wallZ(float y_){ float y = y_ / ${fl(KD)}, t = (y + 1.67) / 2.95; return ${fl(KW)} * (y > -1.67 ? -1.7 : y > -4.5 ? -1.7 * sqrt(max(0., 1. - t * t)) : .12 - 1.6 * max(0., -5.5 - y)); }
vec3 pressed(vec3 p, inout vec3 n){ mat4 a = uToBody * modelMatrix; vec3 b = (a * vec4(p, 1.)).xyz, m = b; float lo = mix(-99., wallZ(b.y), uWall), z = b.z, z0 = max(z, lo);
  for (int i = 0; i < ${BEADS}; i++) { vec4 s = uBead[i]; if (s.w <= 0.) continue; vec2 d = b.xy - s.xy; float R = s.w + .06, q = R * R - dot(d, d); if (q <= 0.) continue; float low = s.z - sqrt(q); if (low < m.z) { m.z = low; n = normalize(vec3(-d, sqrt(q)) / R); } }
  m.z = max(min(m.z, z0), min(z0, max(lo, ${fl(-1.7 * KW)}))); if (abs(m.z - z) < 1e-4) return p; mat4 v = inverse(a); n = normalize(transpose(mat3(a)) * n); return (v * vec4(b.xy, m.z, 1.)).xyz; }`;
export function createOrgans(THREE) {
  const GLSL_PRESS = glslPress(), /** 기준 생선의 한 점 → 이 생선의 뱃속 */ M = ([x, y, z]) => [RX(px(x)), RY(px(x), y), z * KW];
  const U = { uBead: { value: Array.from({ length: BEADS }, () => new THREE.Vector4()) }, uToBody: { value: new THREE.Matrix4() }, uWall: { value: 1 } };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_PRESS}`).replace('#include <begin_vertex>', 'vec3 n_ = normal; vec3 transformed = pressed(position, n_);'); };
  const g = new THREE.Group(), V = (a) => new THREE.Vector3(...a), mats = {};
  const mat = (c, rough = 0.34, o = {}) => (mats[c] ??= (() => { const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c).convertSRGBToLinear(), roughness: rough, clearcoat: 0.9, clearcoatRoughness: 0.12, ...o }); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; ${GLSL_PRESS}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; vec3 q_ = pressed(position, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = q_; vO = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float nh(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', 'float vn = 1. - smoothstep(.0, .07, abs(nh(vO * 2.3) - .5)); diffuseColor.rgb *= .78 + .4 * nh(vO * 1.4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.35, .03, .03), vn * .35);'); }; return m; })());
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.customDepthMaterial = depth; g.add(o); return o; };
  /** 뱃속 길이에 맞춰 앞으로 당긴다 */ function px(x) { return 10.9 + (x - 10.9) * 0.78; }
  const tube = (pts, r, m, taper = 0) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V(M(p)))), geo = new THREE.TubeGeometry(c, pts.length * 12, r * KW, 14, false), p = geo.attributes.position, q = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 15) / (pts.length * 12); c.getPoint(t, q); w.fromBufferAttribute(p, i).sub(q).multiplyScalar((1 + 0.10 * Math.sin(t * 60) + 0.06 * Math.sin(t * 143)) * (1 - taper * t) * Math.min(1, 0.25 + Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 6)); p.setXYZ(i, q.x + w.x, q.y + w.y, q.z + w.z); } geo.computeVertexNormals(); return add(geo, m); };
  const lump = (at, s0, m, rz = 0) => { const c = M(at), s = [s0[0] * (RX(at[0] + 1) - RX(at[0])), s0[1] * KD, s0[2] * KW]; const geo = new THREE.SphereGeometry(1, 40, 28), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.09 * Math.sin(x * 4 + y * 3) + 0.06 * Math.sin(y * 7 + z * 5); p.setXYZ(i, x * k * s[0], y * k * s[1], z * k * s[2]); } geo.computeVertexNormals(); const o = add(geo, m); o.position.set(...c); o.rotation.z = rz; return o; };
  const liver = mat(0x642a1b, 0.26), gut = mat(0xc99a82), stomach = mat(0xcfa48e), caeca = mat(0xd8a98c), gall = mat(0x3f6b2a, 0.15), spleen = mat(0x3f0d10, 0.22), bladder = mat(0xd9dadd, 0.16, { transparent: true, opacity: 0.86 });
  lump([13.9, 0.0, 0], [2.4, 0.62, 0.9], bladder, -0.3);
  lump([12.9, -1.9, 0.35], [1.7, 1.25, 1.15], liver, 0.25); lump([13.9, -2.7, -0.4], [1.5, 0.85, 0.9], liver, -0.2);
  tube([[11.9, -0.9, 0.1], [13.3, -1.2, 0.5], [15, -1.5, 0.7], [16.6, -1.9, 0.4], [16.9, -2.5, 0], [15.8, -2.6, -0.2]], 0.62, stomach, 0.35);
  tube([[14.4, -2.2, 0.9], [15.6, -3.0, 1.0], [17.0, -3.1, 0.6], [17.6, -2.6, 0], [16.6, -3.4, -0.4], [15.0, -3.7, 0.1], [14.4, -3.6, 0.7], [15.8, -3.9, 0.7], [17.3, -3.6, 0.2], [18.3, -3.7, 0]], 0.36, gut, 0.25);
  for (let i = 0; i < 5; i++) tube([[14.6 + i * 0.16, -1.9, 0.8], [14.7 + i * 0.28, -2.4 - i * 0.05, 1.25 - i * 0.12], [14.8 + i * 0.36, -2.95 - (i % 2) * 0.3, 1.0 - i * 0.2]], 0.19, caeca);
  lump([13.6, -1.5, 1.15], [0.62, 0.28, 0.28], gall, -0.4); lump([16.2, -1.4, 0.8], [0.7, 0.38, 0.3], spleen, 0.3);
  return { group: g, gallMat: gall, U };
}
