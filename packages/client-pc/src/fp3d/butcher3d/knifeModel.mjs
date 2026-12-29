/**
 * @file knifeModel.mjs
 * @description 415 손질 3D — 칼 한 자루. 자리: 원점 = 칼끝 날 · −x = 손잡이 쪽 · +y = 칼등 · z = 칼 옆면. 단위 cm(날 길이 16).
 * 외날에 가까운 얇은 날 — 칼등 3mm에서 날까지 곧게 얇아지고, 날 위 8mm에 갈아 낸 면이 밝게 빛난다.
 */
export const BLADE = 16, HEEL_H = 4.4;
/** 칼등 높이 · 날의 휨(칼끝 쪽으로 살짝 들린다) */
export const spineAt = (u) => (u < 0.72 ? HEEL_H - u * 0.7 : (HEEL_H - 0.504) * (1 - ((u - 0.72) / 0.28) ** 1.7) + 0.02 * ((u - 0.72) / 0.28));
export const edgeAt = (u) => 1.5 * Math.max(0, u - 0.55) ** 2;

/** 팔각 자루 — 가운데 높이 · 반높이 · 반두께 · 모서리 깎임 · 앞뒤 끝. 그림과 손 경계가 함께 쓴다 */
export const HANDLE = { y: 3.05, hy: 1.32, hz: 1.05, x0: -30.4, x1: -16.9, ch: 0.52 };
export const handleTaper = (x) => 1 - 0.09 * Math.min(1, Math.max(0, (x + 30) / 13));
/** 팔각 기둥 한 토막(x0 ~ x1) — 면마다 각이 서고 양 끝은 막힌다 */
function octagon(THREE, x0, x1, grow = 0) {
  const { y, hy, hz, ch } = HANDLE, ring = (x) => { const k = handleTaper(x), a = hy * k + grow, b = hz * k + grow, c = ch; return [[a, b - c], [a - c, b], [c - a, b], [-a, b - c], [-a, c - b], [c - a, -b], [a - c, -b], [a, c - b]].map(([p, q]) => [x, y + p, q]); };
  const A = ring(x0), B = ring(x1), pos = [], uv = [], tri = (...p) => p.forEach((q) => { pos.push(...q); uv.push(q[0] * 0.075, (q[1] + q[2] * 1.7) * 0.16); });
  for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; tri(A[i], B[i], B[j]); tri(A[i], B[j], A[j]); tri([x0, y, 0], A[i], A[j]); tri([x1, y, 0], B[j], B[i]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

export function createKnife(THREE, { ghost = false } = {}) {
  const g = new THREE.Group(), N = 90, V = [0, 0.012, 0.19, 0.55, 1], pos = [], uv = [], idx = [];
  // 옆면 두 장 — 날(0) · 간 면 끝(0.19) · 칼등(1)
  for (const s of [1, -1]) for (let i = 0; i <= N; i++) {
    const u = i / N, e = edgeAt(u), t = Math.max(e + 0.004, spineAt(u)), th = 0.15 * (1 - u * 0.55);
    for (const v of V) { pos.push(-BLADE * (1 - u), e + (t - e) * v, s * th * (v < 0.19 ? v / 0.19 * 0.62 : 0.62 + (v - 0.19) * 0.47)); uv.push(u, v); }
  }
  const K = V.length, off = (N + 1) * K;
  for (let i = 0; i < N; i++) for (let j = 0; j < K - 1; j++) { const a = i * K + j, b = a + K; idx.push(a, b, a + 1, a + 1, b, b + 1, off + a, off + a + 1, off + b, off + a + 1, off + b + 1, off + b); }
  for (let i = 0; i < N; i++) { const a = i * K + K - 1, b = a + K; idx.push(a, b, off + a, off + a, b, off + b); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(idx);
  const flat = bg.toNonIndexed(); flat.computeVertexNormals();
  if (ghost) {
    const m = new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }); g.add(new THREE.Mesh(flat, m));
    const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(-BLADE * (1 - i / 39), edgeAt(i / 39), 0))), new THREE.LineBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.95, depthTest: false })); edge.renderOrder = 9; g.add(edge);
    g.traverse((o) => { o.frustumCulled = false; }); return { group: g, mats: [m, edge.material] };
  }
  // 쇠 — 길이 쪽 결 · 간 면 · 묻은 물기와 핏기
  const steel = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0xd2d6d9).convertSRGBToLinear(), metalness: 1, roughness: 0.27, envMapIntensity: 0.85, clearcoat: 0.25, clearcoatRoughness: 0.1 }), wet = { value: 0 };
  steel.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = wet; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vK; uniform float uWet;
      float hk(vec2 p){ p = fract(p * vec2(123.3, 456.2)); p += dot(p, p + 45.3); return fract(p.x * p.y); } float nk(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hk(i), hk(i + vec2(1, 0)), f.x), mix(hk(i + vec2(0, 1)), hk(i + 1.), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `float br = nk(vec2(vK.x * 5., vK.y * 46.)) * .6 + nk(vec2(vK.x * 14., vK.y * 90.)) * .4; float bev = smoothstep(.20, .17, vK.y); float roughnessFactor = mix(.22 + br * .10, .32 + br * .08, bev);
        diffuseColor.rgb *= mix(.86 + br * .10, 1.08, bev); float film = smoothstep(.54, .70, nk(vK * vec2(9., 5.)) * .6 + nk(vK * vec2(26., 11.)) * .4 + (.35 - vK.y) * .5) * uWet; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .07, .06), film * .34); roughnessFactor = mix(roughnessFactor, .12, film);`)
      .replace('#include <tonemapping_fragment>', '{ float hi = max(max(gl_FragColor.r, gl_FragColor.g), max(gl_FragColor.b, 1e-4)); gl_FragColor.rgb *= .62 * (1. - exp(-hi / .62)) / hi; } // 등불을 통째로 비춰도 하얀 판이 되지 않게\n#include <tonemapping_fragment>');
  };
  const blade = new THREE.Mesh(flat, steel); blade.castShadow = blade.receiveShadow = true; g.add(blade);
  // 칼목 · 팔각 자루 — 짙은 나무에 테 둘(뿔 · 은)
  const neck = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.1, 0.26), steel.clone()); neck.position.set(-16.45, 3.25, 0); g.add(neck);
  const wood = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#4a3527'; x.fillRect(0, 0, 512, 128); for (let i = 0; i < 300; i++) { x.strokeStyle = Math.random() > 0.45 ? `rgba(20,12,8,${0.08 + Math.random() * 0.2})` : `rgba(142,104,72,${0.05 + Math.random() * 0.12})`; x.lineWidth = 0.5 + Math.random() * 1.6; const y = Math.random() * 128; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(170, y + Math.random() * 6 - 3, 340, y + Math.random() * 6 - 3, 512, y + Math.random() * 4 - 2); x.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; return t; })();
  const phys = (hex, o) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex).convertSRGBToLinear(), ...o }), horn = phys(0x1c1917, { roughness: 0.28, clearcoat: 0.7 }), silver = phys(0xc9ced2, { metalness: 1, roughness: 0.3 }), { x0, x1 } = HANDLE;
  for (const [a, b, m, w] of [[x0, x0 + 0.45, horn, 0], [x0 + 0.45, x0 + 0.62, silver, 0.012], [x0 + 0.62, x1 - 2.3, new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 }), 0], [x1 - 2.3, x1 - 2.13, silver, 0.012], [x1 - 2.13, x1, horn, 0]]) { const p = new THREE.Mesh(octagon(THREE, a, b, w), m); p.castShadow = p.receiveShadow = true; g.add(p); }
  g.traverse((o) => { o.frustumCulled = false; });
  return { group: g, wet, blade };
}
