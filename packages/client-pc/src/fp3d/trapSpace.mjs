/**
 * @file trapSpace.mjs
 * @description 409 통발 안쪽 빈 공간 — 통발 좌표(m)의 점이 벽 · 바닥 · 깔때기에서 얼마나 떨어져 있나(빈 공간 쪽이 +).
 *
 * 사용자 지시(2026-12-26) 「통발 내부 구조를 3D 공간으로 적용 … 생물체가 통발 내부 구조에 맞게 다리나 집게 등이
 * 벽 쪽에서는 들리던지, 벽 쪽으로 기대지던지」. 생물의 충돌 점(`creatureCollide.mjs`)이 이 값으로 벽 안에 머문다.
 *  - box   상자(대형 게 통발) — 여섯 면
 *  - tube  누운 관(장어 · 새우 · 어류 통발) — 관 벽 + 양 끝 깔때기(깔때기 바깥 고리 자리는 빈 곳, 깔때기 속은 막힘)
 *  - vcyl  세로 원통(원통 접이식 · 기본 게 통발) — 옆벽 · 바닥 · 천장 + (있으면) 위에서 늘어진 깔때기
 *  - cone  원뿔대(갑오징어 통발) — 위가 좁은 옆벽 + 윗면 깔때기
 *  - pot   누운 단지(문어 단지 · PVC) — 몸통 모양을 따라 · 입(+x)은 열려 있다
 * open = 쏟는 중 — 문 쪽(+x) 벽을 연다(그쪽으로만 빠져나온다).
 */

/** @param {{ type: string } & Record<string, any>} S */
export function makeTrapSpace(S) {
  const cosOf = (len, rad) => len / Math.hypot(len, rad);

  function sdf(x, y, z, open = false) {
    // 쏟는 중 — 문 너머(통발 밖)는 빈 곳이다(문틀 밖 벽이 「통발 밖 전부가 막힘」으로 읽혀 몸을 안으로 되던지지 않게)
    if (open && x > 0) {
      if ((S.type === 'box' || S.type === 'tube') && x > S.hx) return 9;
      if (S.type === 'pot' && x > S.L / 2 - 0.03) return 9;
      if ((S.type === 'vcyl' || S.type === 'cone') && Math.hypot(x, z) > (S.type === 'cone' ? Math.max(S.Rb, S.Rt) : S.R)) return 9;
    }
    let d;
    if (S.type === 'box') {
      d = Math.min(S.hz - Math.abs(z), y - S.y0, S.y1 - y, S.hx + x);
      if (!(open && Math.abs(z) < S.hz * 0.9 && y < S.y1 * 0.95)) d = Math.min(d, S.hx - x);
    } else if (S.type === 'tube') {
      const r = Math.hypot(y - S.cy, z);
      d = Math.min(S.R - r, S.hx + x);
      if (!open) d = Math.min(d, S.hx - x);
      const ax = Math.abs(x);
      if (ax > S.tipX && !(open && x > 0)) {
        const cr = S.coneR * (ax - S.tipX) / S.coneLen;
        d = Math.min(d, (r - cr) * cosOf(S.coneLen, S.coneR) - 0.004);
      }
    } else if (S.type === 'vcyl' || S.type === 'cone') {
      const r = Math.hypot(x, z);
      const R = S.type === 'cone' ? S.Rb + (S.Rt - S.Rb) * Math.max(0, Math.min(1, (y - S.y0) / (S.y1 - S.y0))) : S.R;
      const side = (R - r) * (S.type === 'cone' ? cosOf(S.y1 - S.y0, S.Rb - S.Rt) : 1);
      // 문 = +x 옆벽(지퍼 문)
      const door = open && x > 0 && Math.abs(z) < R * 0.75 && y < S.y1 * 0.85;
      d = Math.min(y - S.y0, S.y1 - y, door ? 9 : side);
      if (S.funnel && y > S.funnel.yTip) {
        const f = S.funnel, fr = f.rTip + (f.rTop - f.rTip) * (y - f.yTip) / (f.yTop - f.yTip);
        d = Math.min(d, (r - fr) * cosOf(f.yTop - f.yTip, f.rTop - f.rTip) - 0.004);
      }
    } else if (S.type === 'pot') {
      const r = Math.hypot(y - S.cy, z), u = (x + S.L / 2) / S.L;
      const R = S.profile(Math.max(0, Math.min(1, u)));
      // 비탈진 벽(단지 밑동)은 반지름 차보다 가깝다 — 비탈만큼 줄인다(팔이 밑구멍 둘레로 비쳤다)
      const u0 = Math.max(0, u - 0.01), u1 = Math.min(1, u + 0.01), sl = u1 > u0 ? (S.profile(u1) - S.profile(u0)) / ((u1 - u0) * S.L) : 0;
      d = Math.min((R - r) / Math.hypot(1, Math.max(-4, Math.min(4, sl))), x + S.L / 2);
      if (!open) d = Math.min(d, S.L / 2 - 0.03 - x);
    } else d = 9;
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
  /** 통발 밖으로 나갔나(쏟을 때 — 문을 지나 떨어지는 순간) */
  function exited(x, y, z) {
    if (S.type === 'box' || S.type === 'tube') return x > S.hx + 0.01;
    if (S.type === 'pot') return x > S.L / 2 + 0.01;
    return Math.hypot(x, z) > (S.R ?? S.Rb) + 0.02;
  }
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
  return { sdf, normal, exited, box, meshy, spec: S };
}
