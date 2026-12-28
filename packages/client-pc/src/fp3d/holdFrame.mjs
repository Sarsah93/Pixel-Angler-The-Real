/**
 * @file holdFrame.mjs
 * @description 410(3) 집어 든 생물을 보는 거리 — 칸이 실제로 차지하는 크기로 잰다(통발 창 · 살림 창이 함께 쓴다).
 *
 * 종류마다 어림한 비율로 재던 때는 뿔소라가 화면 밖까지 커졌다(사용자 리포트).
 * 화면에서 차지하는 몫은 몸 크기를 따라 천천히 커진다 — 8cm 소라는 작게, 60cm 장어는 크게 보여 큰 것과 작은 것이 구별된다.
 */

/**
 * @param {any} THREE
 * @param {any} node 생물(든 자리에 놓인 뒤)
 * @param {{ fov: number, aspect: number, spread?: number }} cam 세로 화각(도) · 화면 가로세로 비 · 더 펼칠 몫(문어 팔은 든 뒤에 벌어진다)
 * @returns {{ x: number, y: number, z: number, d: number }} 바라볼 가운데(세상 자리)와 거리(m)
 */
export function holdFrame(THREE, node, cam) {
  const box = new THREE.Box3(), m = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Vector3();
  node.updateMatrixWorld(true);
  node.traverse((o) => { if (o.isInstancedMesh && o.visible) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); box.expandByPoint(v.setFromMatrixPosition(m.premultiply(o.matrixWorld))); } });
  if (box.isEmpty()) return { x: 0, y: 0, z: 0, d: 0.5 };
  box.getCenter(c); box.getSize(v);
  // 가로로 돌려 보므로 가로 반폭은 바닥 면의 대각선
  const hy = v.y / 2, hx = Math.hypot(v.x, v.z) / 2, tan = Math.tan(cam.fov * Math.PI / 360), cm = Math.max(hx, hy) * 200;
  const share = Math.min(0.82, Math.max(0.34, 0.34 * (cm / 8) ** 0.42));
  return { x: c.x, y: c.y, z: c.z, d: Math.max(hy / tan, hx / (tan * cam.aspect)) / share * (cam.spread ?? 1) };
}
