/**
 * @file knifeModel.mjs
 * @description 415 손질 3D — 칼 한 자루. 자리: 원점 = 칼끝 날 · −x = 손잡이 쪽 · +y = 칼등 · z = 칼 옆면. 단위 cm(날 길이 16).
 * 외날에 가까운 얇은 날 — 칼등 3mm에서 날까지 곧게 얇아지고, 날 위 8mm에 갈아 낸 면이 밝게 빛난다.
 */
export const BLADE = 16, HEEL_H = 4.4;
/** 칼등 높이 · 날의 휨(칼끝 쪽으로 살짝 들린다) */
export const spineAt = (u) => (u < 0.72 ? HEEL_H - u * 0.7 : (HEEL_H - 0.504) * (1 - ((u - 0.72) / 0.28) ** 1.7) + 0.02 * ((u - 0.72) / 0.28));
export const edgeAt = (u) => 1.5 * Math.max(0, u - 0.55) ** 2;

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
  const steel = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0xd2d6d9).convertSRGBToLinear(), metalness: 1, roughness: 0.27, envMapIntensity: 1.25, clearcoat: 0.25, clearcoatRoughness: 0.1 }), wet = { value: 0 };
  steel.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = wet; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vK; uniform float uWet;
      float hk(vec2 p){ p = fract(p * vec2(123.3, 456.2)); p += dot(p, p + 45.3); return fract(p.x * p.y); } float nk(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hk(i), hk(i + vec2(1, 0)), f.x), mix(hk(i + vec2(0, 1)), hk(i + 1.), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `float br = nk(vec2(vK.x * 5., vK.y * 46.)) * .6 + nk(vec2(vK.x * 14., vK.y * 90.)) * .4; float bev = smoothstep(.20, .17, vK.y); float roughnessFactor = mix(.22 + br * .10, .32 + br * .08, bev);
        diffuseColor.rgb *= mix(.86 + br * .10, 1.08, bev); float film = smoothstep(.54, .70, nk(vK * vec2(9., 5.)) * .6 + nk(vK * vec2(26., 11.)) * .4 + (.35 - vK.y) * .5) * uWet; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .07, .06), film * .34); roughnessFactor = mix(roughnessFactor, .12, film);`);
  };
  const blade = new THREE.Mesh(flat, steel); blade.castShadow = blade.receiveShadow = true; g.add(blade);
  // 슴베 테(검은 물소뿔) · 나무 자루(팔각)
  const bol = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.05, 2.2, 8), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x1b1816).convertSRGBToLinear(), roughness: 0.32, clearcoat: 0.6 })); bol.rotation.set(0, 0, Math.PI / 2); bol.scale.z = 0.86; bol.position.set(-17.1, 2.5, 0);
  const wood = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#c9a77a'; x.fillRect(0, 0, 512, 128); for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(${90 + Math.random() * 60},${60 + Math.random() * 40},30,${0.05 + Math.random() * 0.12})`; x.lineWidth = 0.5 + Math.random() * 1.6; const y = Math.random() * 128; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(170, y + Math.random() * 6 - 3, 340, y + Math.random() * 6 - 3, 512, y + Math.random() * 4 - 2); x.stroke(); } const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.rotation = Math.PI / 2; t.center.set(0.5, 0.5); return t; })();
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.12, 11.5, 8), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.62 })); grip.rotation.z = Math.PI / 2; grip.scale.z = 0.86; grip.position.set(-23.9, 2.5, 0);
  for (const m of [bol, grip]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  g.traverse((o) => { o.frustumCulled = false; });
  return { group: g, wet, blade };
}
