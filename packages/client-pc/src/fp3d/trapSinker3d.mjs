/**
 * @file trapSinker3d.mjs
 * @description 409(13) 통발에 묶은 추(돌 · 벽돌 · 납추)의 3D 모양 — 통발 창(`trapPeek3d.mjs`)과 아이템 그림 도구(`tools/trap_art_from3d.cjs`)가 함께 쓴다.
 *
 * 크기는 무게에서 나온다(core `TRAP_SINKERS`): 돌 1.2kg · 비중 2.65 → 453cm³ · 벽돌 2kg = 190 × 90 × 57mm · 납 1.5kg → 132cm³(작다).
 * 원점 = 밑면 가운데 · 긴 쪽이 x · 줄로 십자로 묶었다.
 */

/** 종류마다 반 크기(m) — x 길이 · y 높이 · z 폭 */
const HALF = { stone: [0.066, 0.036, 0.046], brick: [0.095, 0.0285, 0.045], lead: [0.046, 0.016, 0.0225] };

/** 추 하나 — { group, half } */
export function buildTrapSinker(THREE, kind) {
  const half = HALF[kind], [hx, hy, hz] = half, G = new THREE.Group();
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const box = (x, y, z, sx, sy, sz, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); G.add(b); return b; };
  if (kind === 'stone') {
    // 물에 닳은 몽돌 — 둥글되 고르지 않다(꼭짓점마다 정한 만큼 눌림)
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 - 0.09 * (Math.sin(x * 3.1 + 1.3) * Math.cos(z * 2.7) + 0.6 * Math.sin(y * 4.3 + x * 2));
      p.setXYZ(i, x * hx * k, Math.max(-hy * 0.92, y * hy * k), z * hz * k);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, lam(0x858a8c)); m.position.y = hy * 0.92; G.add(m);
  } else if (kind === 'brick') {
    box(0, hy, 0, hx * 2, hy * 2, hz * 2, lam(0xa8492e));
    // 닳은 모서리 · 구멍 셋(구멍 벽돌)
    for (const s of [-1, 1]) box(0, hy * 2 - 0.002, s * (hz - 0.003), hx * 2 + 0.001, 0.005, 0.007, lam(0xc46a48));
    for (const x of [-0.055, 0, 0.055]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.002, 8), lam(0x4a1e14)); h.position.set(x, hy * 2 + 0.0006, 0); G.add(h); }
  } else {
    // 납 덩이 — 위가 좁은 사다리꼴 · 어두운 청회색 · 한쪽 끝 고리
    const g = new THREE.CylinderGeometry(0.72, 1, 1, 4, 1); g.rotateY(Math.PI / 4); g.scale(hx * Math.SQRT2, hy * 2, hz * Math.SQRT2);
    const m = new THREE.Mesh(g, lam(0x5f6670)); m.position.y = hy; G.add(m);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0025, 4, 10), lam(0x9aa2aa)); eye.position.set(hx + 0.006, hy, 0); G.add(eye);
  }
  // 묶은 줄 — 가로 두 줄 · 세로 한 줄
  const cord = lam(0xe2d6b6), t = 0.005, top = hy * 2 + t * 0.4, loop = (x) => { box(x, top, 0, t, t, hz * 2 + t, cord); for (const s of [-1, 1]) box(x, hy, s * (hz + t * 0.4), t, hy * 2, t, cord); };
  if (kind === 'stone') {
    // 둥근 돌에는 줄이 살에 붙어 감긴다
    for (const x of [-hx * 0.45, hx * 0.45]) { const k = Math.sqrt(1 - 0.45 ** 2), P = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return new THREE.Vector3(x, hy * 0.92 + Math.max(-hy * 0.88, Math.sin(a) * hy * k), Math.cos(a) * hz * k); }); G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, true), 24, t * 0.55, 4, true), cord)); }
    box(0, hy * 1.88, 0, hx * 0.95, t, t, cord);
  } else { loop(-hx * 0.45); loop(hx * 0.45); box(0, top, 0, hx * 1.0, t, t, cord); }
  return { group: G, half };
}

/**
 * 통발 아래 테 바깥에 묶을 자리(통발 좌표) — 쏟는 입구 반대쪽(-x · 옆 입구 사이) · 누운 통은 옆면.
 * R = 통발 반지름 · lying = 누운 통. 돌려주는 at는 추 밑면 가운데, yaw는 긴 쪽 방향, tie는 줄을 맬 통발 쪽 점 둘.
 */
export function sinkerSpot(half, R, lying) {
  if (lying) {
    // 둥근 통 옆구리 밑으로 바짝 — 추 꼭대기 높이에서 통에 닿는다
    const h = Math.min(R, half[1] * 2), w = Math.sqrt(R * R - (R - h) ** 2), up = Math.min(R, h + 0.03), wu = Math.sqrt(R * R - (R - up) ** 2);
    return { at: [0, 0, w + half[2] + 0.003], yaw: 0, tie: [[-half[0] * 0.6, up, wu], [half[0] * 0.6, up, wu]] };
  }
  const out = R + half[2] + 0.004, a = Math.PI, c = Math.cos(a), s = Math.sin(a), side = (u) => [c * R - s * u, 0.02, s * R + c * u];
  return { at: [c * out, 0, s * out], yaw: Math.atan2(-c, -s) + Math.PI, tie: [side(-half[0] * 0.6), side(half[0] * 0.6)] };
}
