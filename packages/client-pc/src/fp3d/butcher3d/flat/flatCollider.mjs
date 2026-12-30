/**
 * @file flatCollider.mjs
 * @description 손이 뚫지 않을 살의 경계 — 도마를 0.4cm 칸으로 나눠 칸마다 살이 차지한 높이(아래 ~ 위)를 적는다.
 * 살이 어떻게 휘고 놓이든 그물 점에서 바로 읽으므로, 조각마다 경계 식을 따로 두지 않는다. 몸에 붙은 채 들린 살은 엔진이 따로 잰다(그 밑은 비어 있다).
 */
const C = 0.4, X0 = -40, Z0 = -26, NX = 200, NZ = 130, R = 4;

export function createFlatCollider(THREE, scene, sagOf, /** 이 그물은 뺀다(손에 든 살 · 따로 재는 살) */ skip) {
  const l = { lo: new Float32Array(NX * NZ), hi: new Float32Array(NX * NZ), key: '', box: null }, m = new THREE.Matrix4();
  function fill(list) {
    const key = list.map((o) => o.uuid.slice(0, 6) + o.userData.block.ver + o.matrixWorld.elements.map((v) => v.toFixed(2)).join() + o.userData.block.mat.sag.value.toFixed(3)).join('|'); if (key === l.key) return; l.key = key; l.lo.fill(99); l.hi.fill(-99); let x0 = 99, x1 = -99, z0 = 99, z1 = -99;
    for (const o of list) { const P = o.geometry.attributes.position.array, e = m.copy(o.matrixWorld).elements, sv = o.userData.block.mat.sag.value;
      for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2] - (sv ? sagOf(x, y, sv) : 0), wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14], a = Math.floor((wx - X0) / C), b = Math.floor((wz - Z0) / C); if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const k = b * NX + a; if (wy > l.hi[k]) l.hi[k] = wy; if (wy < l.lo[k]) l.lo[k] = wy; x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz); } }
    for (let k = 0; k < l.lo.length; k++) if (l.hi[k] > -99) l.lo[k] = -9; l.box = x1 < x0 ? null : [x0, x1, z0, z1];
  }
  function dist(p) {
    const b = l.box; if (!b) return 9; const ox = Math.max(b[0] - p.x, p.x - b[1], 0), oz = Math.max(b[2] - p.z, p.z - b[3], 0), out = Math.hypot(ox, oz); if (out > 1.7) return out;
    const a = Math.floor((p.x - X0) / C), c = Math.floor((p.z - Z0) / C); let d = 9, inn = 0, top = -99;
    for (let j = Math.max(0, c - R); j <= Math.min(NZ - 1, c + R); j++) for (let i = Math.max(0, a - R); i <= Math.min(NX - 1, a + R); i++) { const k = j * NX + i, hi = l.hi[k]; if (hi < -50) continue; if (hi > top) top = hi; const dx = Math.max(Math.abs(p.x - X0 - (i + 0.5) * C) - C / 2, 0), dz = Math.max(Math.abs(p.z - Z0 - (j + 0.5) * C) - C / 2, 0), dy = Math.max(l.lo[k] - p.y, p.y - hi, 0); if (dx === 0 && dz === 0 && dy === 0) { inn = Math.max(inn, Math.min(hi - p.y, p.y - l.lo[k])); continue; } const q = dx * dx + dy * dy + dz * dz; if (q < d * d) d = Math.sqrt(q); }
    return inn > 0 ? -inn : Math.min(d, Math.max(1.6, p.y - top));
  }
  return { begin() { const list = []; scene.traverseVisible((o) => { if (o.userData.block && o.userData.block.solid !== false && !skip(o)) list.push(o); }); fill(list); }, dist };
}
