/**
 * @file trapSpace.mjs
 * @description 409 통발 안쪽 빈 공간 — 통발 좌표(m)의 점이 벽 · 바닥 · 깔때기에서 얼마나 떨어져 있나(빈 공간 쪽이 +).
 *
 * 사용자 지시(2026-12-26) 「통발 내부 구조를 3D 공간으로 적용 … 생물체가 통발 내부 구조에 맞게 다리나 집게 등이
 * 벽 쪽에서는 들리던지, 벽 쪽으로 기대지던지」. 생물의 충돌 점(`creatureCollide.mjs`)이 이 값으로 벽 안에 머문다.
 *  - box   상자(대형 게 통발) — 여섯 면
 *  - tube  누운 관(장어 · 새우 · 어류 통발) — 관 벽 + 양 끝 깔때기(깔때기 바깥 고리 자리는 빈 곳, 깔때기 속은 막힘)
 *  - vcyl  세로 원통(원통 접이식 · 기본 게 통발) — 옆벽 · 바닥 · 천장 + (있으면) 위 · 아래에서 들어온 깔때기
 *  - cone  원뿔대(갑오징어 통발) — 위가 좁은 옆벽 + 윗면 깔때기
 *  - pot   누운 단지(문어 단지 · PVC) — 몸통 모양을 따라 · 입(+x)은 열려 있다
 * 입구(410 앞 — 사용자 「사각뿔대의 좁은 면이 통발 안쪽으로」) — `gates` 옆벽에서 안으로 들어온 사각뿔대 · `funnels` 세로 원뿔대. 입구 속은 막힌 곳이다(생물이 입구 통로에 눕지 않는다).
 * bait = 지붕 가운데 매단 미끼통(반폭 r · 가운데 높이 y · 반높이 h).
 * open = 쏟는 중 — 들어온 입구 하나(`out` 표시)만 뚫린다(409(13) 사용자 「들어갔던 구멍으로 나오게 해야지」 — 벽은 그대로 막혀 있고 그 입구 그물만 바깥으로 뒤집힌다).
 */

/** @param {{ type: string } & Record<string, any>} S */
export function makeTrapSpace(S) {
  const cosOf = (len, rad) => len / Math.hypot(len, rad);
  const NET = 0.004;   // 그물 두께
  // 입구 사각뿔대 — at 벽 가운데(x, z) · dir 안쪽 방향(x, z) · 바깥 반폭 a0 · 반높이 b0 → 안쪽 a1 · b1 · 길이 L · out = 쏟을 때 나오는 입구(바깥으로 뒤집힌다)
  const gates = (S.gates ?? []).map((g) => ({ ...g, ka: (g.a1 - g.a0) / g.L, kb: (g.b1 - g.b0) / g.L, ca: cosOf(g.L, g.a0 - g.a1), cb: cosOf(g.L, g.b0 - g.b1) }));
  const gateDist = (g, x, y, z) => {
    const px = x - g.at[0], pz = z - g.at[1], s = px * g.dir[0] + pz * g.dir[1], u = Math.abs(pz * g.dir[0] - px * g.dir[1]), v = Math.abs(y - g.cy);
    return Math.max((u - g.a0 - g.ka * s) * g.ca, (v - g.b0 - g.kb * s) * g.cb, s - g.L) - NET;
  };

  // ── 나오는 구멍 — 들어온 입구의 넓은 쪽(벽 자리). 자리 at · 바깥 방향 dir · 구멍 가장자리까지 edge(+ = 구멍 안)
  const outGate = gates.find((g) => g.out), outTop = (S.funnels ?? []).find((f) => f.out);
  const exit = outGate ? { at: [outGate.at[0], outGate.cy, outGate.at[1]], dir: [-outGate.dir[0], 0, -outGate.dir[1]], L: outGate.L, edge: (x, y, z) => Math.min(outGate.a0 - Math.abs((z - outGate.at[1]) * outGate.dir[0] - (x - outGate.at[0]) * outGate.dir[1]), outGate.b0 - Math.abs(y - outGate.cy)) }
    : outTop ? { at: [0, S.y1, 0], dir: [0, 1, 0], L: Math.abs(outTop.yBase - outTop.yTip), edge: (x, y, z) => outTop.rBase - Math.hypot(x, z) }
      : S.type === 'pot' ? { at: [S.L / 2, S.cy, 0], dir: [1, 0, 0], L: 0, edge: null }
        : { at: [S.hx, S.cy, 0], dir: [1, 0, 0], L: S.coneLen, edge: null };   // 관 끝은 통째로 입구다
  /** 구멍 면을 지나 바깥으로 간 거리 */
  const beyond = (x, y, z) => (x - exit.at[0]) * exit.dir[0] + (y - exit.at[1]) * exit.dir[1] + (z - exit.at[2]) * exit.dir[2];

  function sdf(x, y, z, open = false) {
    // 쏟는 중 — 구멍 너머(통발 밖)는 빈 곳이다(「통발 밖 전부가 막힘」으로 읽혀 몸을 안으로 되던지지 않게)
    const past = open ? beyond(x, y, z) : -1;
    if (past > (S.type === 'pot' ? -0.03 : 0)) return 9;
    /** 구멍이 난 벽 — 구멍 안에서는 가장자리까지, 밖에서는 벽까지 */
    const hole = open && exit.edge ? exit.edge(x, y, z) : -1, holed = hole > 0 ? Math.hypot(past, hole) : 9;
    let d;
    if (S.type === 'box') {
      d = Math.min(S.hz - Math.abs(z), y - S.y0, S.y1 - y, S.hx + x, hole > 0 ? holed : S.hx - x);
    } else if (S.type === 'tube') {
      const r = Math.hypot(y - S.cy, z);
      d = Math.min(S.R - r, S.hx + x);
      if (!open) d = Math.min(d, S.hx - x);
      const ax = Math.abs(x);
      if (!(open && x > 0)) {
        d = Math.min(d, Math.max((r - S.coneTip - (S.coneR - S.coneTip) * (ax - S.tipX) / S.coneLen) * cosOf(S.coneLen, S.coneR - S.coneTip), S.tipX - ax) - NET);
      }
    } else if (S.type === 'vcyl' || S.type === 'cone') {
      const r = Math.hypot(x, z);
      const R = S.type === 'cone' ? S.Rb + (S.Rt - S.Rb) * Math.max(0, Math.min(1, (y - S.y0) / (S.y1 - S.y0))) : S.R;
      const side = (R - r) * (S.type === 'cone' ? cosOf(S.y1 - S.y0, S.Rb - S.Rt) : 1);
      const byGate = hole > 0 && outGate && x > 0;
      d = Math.min(y - S.y0, hole > 0 && outTop ? holed : S.y1 - y, byGate ? holed : side);
      for (const f of S.funnels ?? []) {
        if (open && f.out) continue;
        const len = Math.abs(f.yBase - f.yTip), s = (y - f.yTip) * Math.sign(f.yBase - f.yTip);   // 안쪽 끝에서 입구 쪽으로 간 거리
        d = Math.min(d, Math.max((r - f.rTip - (f.rBase - f.rTip) * s / len) * cosOf(len, f.rBase - f.rTip), -s) - NET);
      }
    } else if (S.type === 'pot') {
      const r = Math.hypot(y - S.cy, z), u = (x + S.L / 2) / S.L;
      const R = S.profile(Math.max(0, Math.min(1, u)));
      // 비탈진 벽(단지 밑동)은 반지름 차보다 가깝다 — 비탈만큼 줄인다(팔이 밑구멍 둘레로 비쳤다)
      const u0 = Math.max(0, u - 0.01), u1 = Math.min(1, u + 0.01), sl = u1 > u0 ? (S.profile(u1) - S.profile(u0)) / ((u1 - u0) * S.L) : 0;
      d = Math.min((R - r) / Math.hypot(1, Math.max(-4, Math.min(4, sl))), x + S.L / 2);
      if (!open) d = Math.min(d, S.L / 2 - 0.03 - x);
    } else d = 9;
    for (const g of gates) if (!(open && g.out)) d = Math.min(d, gateDist(g, x, y, z));
    // 지붕에 매단 미끼통(상자로 본다)
    if (S.bait) { const qx = Math.abs(x) - S.bait.r, qy = Math.abs(y - S.bait.y) - S.bait.h, qz = Math.abs(z) - S.bait.r; d = Math.min(d, Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0)); }
    return d;
  }
  const E = 0.0015;
  /** 빈 공간 쪽 법선(통발 좌표) */
  function normal(x, y, z, open = false, out = { x: 0, y: 0, z: 0 }) {
    const nx = sdf(x + E, y, z, open) - sdf(x - E, y, z, open), ny = sdf(x, y + E, z, open) - sdf(x, y - E, z, open), nz = sdf(x, y, z + E, open) - sdf(x, y, z - E, open);
    const l = Math.hypot(nx, ny, nz) || 1;
    out.x = nx / l; out.y = ny / l; out.z = nz / l;
    return out;
  }
  /** 통발 밖으로 나갔나(쏟을 때 — 구멍을 지나 떨어지는 순간) */
  const exited = (x, y, z) => beyond(x, y, z) > 0.01;
  /** 안쪽을 둘러싼 상자(검수 그림 · 자리 고르기) */
  function box() {
    if (S.type === 'box') return [-S.hx, S.y0, -S.hz, S.hx, S.y1, S.hz];
    if (S.type === 'tube') return [-S.hx, S.cy - S.R, -S.R, S.hx, S.cy + S.R, S.R];
    if (S.type === 'pot') return [-S.L / 2, S.cy - S.Rmax, -S.Rmax, S.L / 2, S.cy + S.Rmax, S.Rmax];
    const R = S.R ?? S.Rb;
    return [-R, S.y0, -R, R, S.y1, R];
  }
  /** 그물(구멍 사이로 발끝이 빠질 수 있는 벽)인가 — 관 · 단지는 아니다 */
  const meshy = !!S.mesh;
  return { sdf, normal, exited, beyond, exit, box, meshy, spec: S };
}
