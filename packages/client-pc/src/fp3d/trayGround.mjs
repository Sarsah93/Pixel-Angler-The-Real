/**
 * @file trayGround.mjs
 * @description 409(14) 바구니 둘레의 땅 모양 — 바구니 바닥 · 낮은 테두리 벽 · 바깥 땅. 순수 계산(three 없음).
 *
 * 바구니를 빠져나가는 몸(문어 · 게 · 장어 · 소라 · 새우 · 물고기)이 같은 땅을 읽는다(사용자 — 「점프가 아니라, 벽과 경계면, 넘어갈 수 있음을 느끼고 올라타서 넘어가듯」).
 * 단위 m. 벽은 안쪽 면 x · z 에서 바깥으로 두께 tw.
 */

/** 꺾은선(`profile`)에서 처음부터 길이 s인 자리 [수평 거리, 높이] */
export function along(line, s) {
  let left = Math.max(0, s);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l >= left || i === line.length - 1) { const k = l > 1e-9 ? left / l : 0; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
    left -= l;
  }
  return line[0];
}

/** @param {{ x: number, z: number, rim: number, floor: number }} T @param {number} tw 벽 두께 */
export function createTrayGround(T, tw) {
  const inside = (x, z, m = 0) => Math.abs(x) < T.x - m && Math.abs(z) < T.z - m;
  const outside = (x, z, m = 0) => Math.abs(x) > T.x + tw + m || Math.abs(z) > T.z + tw + m;
  /** 그 자리에서 밟는 면의 높이 */
  const at = (x, z) => (inside(x, z) ? T.floor : outside(x, z) ? 0 : T.rim);
  /** 반지름 m인 몸이 걸치는 가장 높은 면(얇은 벽을 건너뛰지 않는다) */
  const top = (x, z, m) => (inside(x, z, m) ? T.floor : outside(x, z, m) ? 0 : T.rim);
  /** 둘레 r 안 면 높이의 평균(가파른 벽이 비탈로 읽힌다 — 몸 기울기 셈용) */
  const smooth = (x, z, dx, dz, r) => { let s = 0; for (let i = -4; i <= 4; i++) s += at(x + dx * r * i / 4, z + dz * r * i / 4); return s / 9; };
  /** 가장 가까운 벽 쪽(바깥 방향)과 안쪽 면까지 거리(밖이면 음수) */
  function outward(x, z) {
    const dx = T.x - Math.abs(x), dz = T.z - Math.abs(z);
    return dx < dz ? { x: Math.sign(x) || 1, z: 0, d: dx } : { x: 0, z: Math.sign(z) || 1, d: dz };
  }
  /** (x, z)에서 (dx, dz) 쪽 수평 거리 len까지 — 면을 따라가는 꺾은선 [수평 거리, 높이]. lift = 면에서 띄우는 몫(몸 굵기) */
  function profile(x, z, dx, dz, len, lift) {
    const cut = [];
    for (const [p, d, a] of [[x, dx, T.x], [z, dz, T.z]]) if (Math.abs(d) > 1e-6) for (const w of [-a - tw, -a, a, a + tw]) { const r = (w - p) / d; if (r > 1e-5 && r < len) cut.push(r); }
    cut.sort((a, b) => a - b);
    const out = [], h = (r) => at(x + dx * r, z + dz * r) + lift; let r0 = 0, prev = null;
    for (const r of [...cut, len]) {
      const y = h((r0 + r) / 2);
      if (prev === null) out.push([0, y]);
      else if (y > prev) { const q = Math.max(out[out.length - 1][0], r0 - lift); out.push([q, prev], [q, y]); }   // 오르는 벽 — 몸 굵기만큼 앞에서 곧장 위로
      else if (y < prev) out.push([r0 + lift, prev], [r0 + lift, y]);
      prev = y; r0 = r;
    }
    out.push([Math.max(len, out[out.length - 1][0]), prev]);
    return out;
  }
  const BOX = [
    [-T.x - tw, T.x + tw, -1, T.floor, -T.z - tw, T.z + tw],
    [-T.x - tw, T.x + tw, -1, T.rim, -T.z - tw, -T.z], [-T.x - tw, T.x + tw, -1, T.rim, T.z, T.z + tw],
    [-T.x - tw, -T.x, -1, T.rim, -T.z, T.z], [T.x, T.x + tw, -1, T.rim, -T.z, T.z],
    [-9, 9, -2, 0, -9, 9],
  ];
  /** 단단한 것까지 거리와 빠지는 쪽. fat = 벽을 옆으로 부풀리는 몫(점 사이 몸이 모서리를 자르지 않게) */
  function solid(x, y, z, fat = 0) {
    let best = null;
    for (let i = 0; i < BOX.length; i++) {
      const b = BOX[i], f = i && i < 5 ? fat : 0;
      const ex = Math.max(b[0] - f - x, x - b[1] - f), ey = Math.max(b[2] - y, y - b[3]), ez = Math.max(b[4] - f - z, z - b[5] - f);
      let d, nx = 0, ny = 0, nz = 0;
      if (ex <= 0 && ey <= 0 && ez <= 0) {   // 속에 박혔다 — 가장 가까운 면으로(아래로는 빼지 않는다)
        if (i === 0 || i === 5 || (ey >= ex && ey >= ez)) { d = y - b[3]; ny = 1; }
        else if (ex > ez) { d = ex; nx = x > (b[0] + b[1]) / 2 ? 1 : -1; } else { d = ez; nz = z > (b[4] + b[5]) / 2 ? 1 : -1; }
      } else {
        const px = Math.max(0, ex), py = Math.max(0, ey), pz = Math.max(0, ez); d = Math.hypot(px, py, pz);
        nx = px / d * (x > b[1] ? 1 : -1); ny = py / d * (y > b[3] ? 1 : -1); nz = pz / d * (z > b[5] ? 1 : -1);
      }
      if (!best || d < best.d) best = { d, nx, ny, nz };
    }
    return best;
  }
  return { at, top, smooth, inside, outside, outward, profile, solid };
}
