/**
 * @file organs.mjs
 * @description 415 손질 3D — 뱃속 내장 한 벌(간 · 위 · 창자 · 유문수 · 쓸개 · 지라 · 부레). 몸 자리(x · y · z) 그대로 놓인다.
 */
export function createOrgans(THREE) {
  const g = new THREE.Group(), V = (a) => new THREE.Vector3(...a), mats = {};
  const mat = (c, rough = 0.34, o = {}) => (mats[c] ??= (() => { const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c).convertSRGBToLinear(), roughness: rough, clearcoat: 0.9, clearcoatRoughness: 0.12, ...o }); m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float nh(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', 'float vn = 1. - smoothstep(.0, .07, abs(nh(vO * 2.3) - .5)); diffuseColor.rgb *= .78 + .4 * nh(vO * 1.4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.35, .03, .03), vn * .35);'); }; return m; })());
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; g.add(o); return o; };
  const tube = (pts, r, m, taper = 0) => { const c = new THREE.CatmullRomCurve3(pts.map(V)), geo = new THREE.TubeGeometry(c, pts.length * 12, r, 14, false), p = geo.attributes.position, q = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 15) / (pts.length * 12); c.getPoint(t, q); w.fromBufferAttribute(p, i).sub(q).multiplyScalar((1 + 0.10 * Math.sin(t * 60) + 0.06 * Math.sin(t * 143)) * (1 - taper * t) * Math.min(1, 0.25 + Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 6)); p.setXYZ(i, q.x + w.x, q.y + w.y, q.z + w.z); } geo.computeVertexNormals(); return add(geo, m); };
  const lump = (c, s, m, rz = 0) => { const geo = new THREE.SphereGeometry(1, 40, 28), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.09 * Math.sin(x * 4 + y * 3) + 0.06 * Math.sin(y * 7 + z * 5); p.setXYZ(i, x * k * s[0], y * k * s[1], z * k * s[2]); } geo.computeVertexNormals(); const o = add(geo, m); o.position.set(...c); o.rotation.z = rz; return o; };
  const liver = mat(0x642a1b, 0.26), gut = mat(0xc99a82), stomach = mat(0xcfa48e), caeca = mat(0xd8a98c), gall = mat(0x3f6b2a, 0.15), spleen = mat(0x3f0d10, 0.22), bladder = mat(0xd9dadd, 0.16, { transparent: true, opacity: 0.86 });
  lump([15.2, -0.05, 0], [3.3, 0.72, 0.95], bladder, -0.13);
  lump([12.9, -1.9, 0.35], [1.7, 1.25, 1.15], liver, 0.25); lump([13.9, -2.7, -0.4], [1.5, 0.85, 0.9], liver, -0.2);
  tube([[11.9, -0.9, 0.1], [13.3, -1.2, 0.5], [15, -1.5, 0.7], [16.6, -1.9, 0.4], [16.9, -2.5, 0], [15.8, -2.6, -0.2]], 0.62, stomach, 0.35);
  tube([[14.4, -2.2, 0.9], [15.6, -3.0, 1.0], [17.0, -3.1, 0.6], [17.6, -2.6, 0], [16.6, -3.4, -0.4], [15.0, -3.7, 0.1], [14.4, -3.6, 0.7], [15.8, -3.9, 0.7], [17.3, -3.6, 0.2], [18.3, -3.7, 0]], 0.36, gut, 0.25);
  for (let i = 0; i < 5; i++) tube([[14.6 + i * 0.16, -1.9, 0.8], [14.7 + i * 0.28, -2.4 - i * 0.05, 1.25 - i * 0.12], [14.8 + i * 0.36, -2.95 - (i % 2) * 0.3, 1.0 - i * 0.2]], 0.19, caeca);
  lump([13.6, -1.5, 1.15], [0.62, 0.28, 0.28], gall, -0.4); lump([16.2, -1.4, 0.8], [0.7, 0.38, 0.3], spleen, 0.3);
  return { group: g, gallMat: gall };
}
