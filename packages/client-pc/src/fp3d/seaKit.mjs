/**
 * @file seaKit.mjs
 * @description 3D 바닷속 무대 — 둘레 배경 · 물낯 · 모래 바닥 · 떠다니는 티와 도트 그림 도우미. 살림 창과 바닷속 통발이 함께 쓴다.
 */
const TAU = Math.PI * 2;
/** 물속 빛 — 반구광 위 · 아래 · 세기, 안개 */
export const SEA_LIGHT = { sky: 0xbfe4ea, ground: 0x24424a, power: 0.95, clear: 0xaed3d4, fog: 0x2c6470 };

export function createSeaKit(THREE, world) {
  const near = (t) => { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const cv = (cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const solid = (c) => new THREE.MeshLambertMaterial({ color: c });
  const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const add = (m, x = 0, y = 0, z = 0, p = world) => { m.position.set(x, y, z); p.add(m); return m; };
  const rod = (a, b, r, mat, p = world) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 5), mat); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); p.add(m); return m; };
  const grid = (col, step, size = 32) => { const c = cv(size, size), x = c.getContext('2d'); x.fillStyle = col; for (let i = 0; i < size; i += step) { x.fillRect(i, 0, 1, size); x.fillRect(0, i, size, 1); } const t = near(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  /** 물결 무늬 — 밝은 선이 얽히며 흐른다(물낯 · 바닥 빛) */
  function waves(size, px) {
    const c = cv(size, size), x = c.getContext('2d'), t = near(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return { tex: t, draw(time, base, line, a, amp = 1) {
      x.clearRect(0, 0, size, size); if (base) { x.fillStyle = base; x.fillRect(0, 0, size, size); }
      x.fillStyle = line; const k = TAU / size;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const u = i * k * px, v = j * k * px;
        const f = Math.sin(u + Math.sin(v * 2 + time * 0.9) * 1.1 + time * 0.5) + Math.sin(v * 1 - Math.sin(u * 1 - time * 0.7) * 1.3 - time * 0.4);
        if (Math.abs(f) < a * amp) x.fillRect(i, j, 1, 1);
      }
      t.needsUpdate = true;
    } };
  }

  /** 물속 배경 */
  function backdrop() {
    // 둘레 통(위는 밝고 아래로 어둡다 · 뒤쪽은 테트라포드 그늘)
    const bw = 256, bh = 128, c = cv(bw, bh), x = c.getContext('2d'), ramp = ['#9fd0cf', '#7cbabf', '#5aa0aa', '#438894', '#34727f', '#2a5f6c', '#224f5b', '#1c424d'];
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const f = j / bh * (ramp.length - 1), k = Math.floor(f), d = f - k > ((i + j) % 2 ? 0.75 : 0.35) ? 1 : 0; x.fillStyle = ramp[Math.min(ramp.length - 1, k + d)]; x.fillRect(i, j, 1, 1); }
    // 테트라포드 — 뿔 넷 덩이
    const blob = (cx, cy, r, col) => { x.fillStyle = col; for (let a = 0; a < 4; a++) { const an = a * TAU / 4 + noise(cx, cy) * 3; for (let q = 0; q < r; q++) { const ww = Math.round(r * 0.42 * (1 - q / r * 0.35)); x.fillRect(Math.round(cx + Math.cos(an) * q - ww / 2), Math.round(cy + Math.sin(an) * q - ww / 2), ww, ww); } } };
    for (let q = 0; q < 34; q++) blob(noise(q, 1) * bw, 26 + noise(q, 2) * 96 + 6, 12 + noise(q, 3) * 8, q % 3 ? '#2f6570' : '#28596a');
    for (let q = 0; q < 16; q++) blob(noise(q, 7) * bw, 78 + noise(q, 8) * 48, 14 + noise(q, 9) * 9, q % 2 ? '#1d4650' : '#214e58');
    const t = near(new THREE.CanvasTexture(c)); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1);
    const bg = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 2.4, 40, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false })); world.add(bg);
    const deep = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshBasicMaterial({ color: 0x1c424d, fog: false })); deep.rotation.x = -Math.PI / 2; deep.position.y = -1.2; bg.add(deep);
    return bg;
  }
  /** 위에 보이는 물낯과 하늘 */
  function seaTop(surfW) {
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), new THREE.MeshBasicMaterial({ map: surfW.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); surfW.tex.repeat.set(6, 6); sm.rotation.x = -Math.PI / 2; world.add(sm); sm.renderOrder = 5;
    const sky = add(new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 1.6, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0xbfd6da, side: THREE.BackSide, fog: false }))); 
    return { surface: sm, sky };
  }
  /** 모래 바닥과 돌 */
  function seabed(floorW) {
    const c2 = cv(64, 64), y = c2.getContext('2d');
    for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const n = noise(i, j), b = noise(i >> 2, j >> 2), rip = Math.sin((j + Math.sin(i * 0.2) * 2) * 0.8) > 0.55; const v = (rip ? 14 : 0) + (n > 0.9 ? 16 : n < 0.08 ? -18 : 0) + (b > 0.8 ? -8 : 0); y.fillStyle = `rgb(${132 + v},${138 + v},${112 + v})`; y.fillRect(i, j, 1, 1); }
    const st = near(new THREE.CanvasTexture(c2)); st.wrapS = st.wrapT = THREE.RepeatWrapping; st.repeat.set(9, 9);
    add(new THREE.Mesh(new THREE.CircleGeometry(2.58, 40), new THREE.MeshLambertMaterial({ map: st })), 0, -0.012, 0).rotation.x = -Math.PI / 2;
    const caustic = add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: floorW.tex, transparent: true, depthWrite: false, opacity: 0.35 })), 0, -0.01, 0); caustic.rotation.x = -Math.PI / 2; floorW.tex.repeat.set(9, 9); caustic.renderOrder = 1;
    for (let q = 0; q < 26; q++) { const a = noise(q, 20) * TAU, r = 0.5 + noise(q, 21) * 1.6, s = 0.03 + noise(q, 22) * 0.12; const m = add(new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), solid([0x5c6a62, 0x6b7568, 0x4c5b58][q % 3])), Math.cos(a) * r, s * 0.25, Math.sin(a) * r); m.rotation.set(q, q * 2, 0); }
    return caustic;
  }
  /** 물속에 떠다니는 티 — move(시각, dt, 빠르기, 높이) */
  function motes(n, rng) {
    const g = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.004, 0.004), new THREE.MeshBasicMaterial({ color: 0xd8ece8, transparent: true, opacity: 0.55, fog: false }), n), M = new THREE.Matrix4();
    const at = Array.from({ length: n }, () => [(rng() - 0.5) * 1.6, rng(), (rng() - 0.5) * 1.2, rng() * TAU]); world.add(g);
    return (clock, dt, speed, height) => { at.forEach((q, i) => { q[0] += speed * dt; if (q[0] > 0.8) q[0] = -0.8; g.setMatrixAt(i, M.makeTranslation(q[0], q[1] * height, q[2] + Math.sin(clock * 0.6 + q[3]) * 0.02)); }); g.instanceMatrix.needsUpdate = true; };
  }
  return { near, cv, solid, noise, add, rod, grid, waves, backdrop, seaTop, seabed, motes };
}
