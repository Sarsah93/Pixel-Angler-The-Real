/**
 * @file eelChain.mjs
 * @description 409(4) 긴 몸(장어 · 갯장어 · 먹장어)의 공 사슬 — 사용자 결정 「관절들을 점으로 많이 만들고, 유동적으로 배치되게」(참고 영상 · 콜라이더).
 *
 *  - 점 = 몸 마디 끝마다(머리 끝 · 마디 18 끝) · 반지름 = 그 자리 몸 굵기.
 *  - 위치 기반 물리(PBD): 속도 감쇠 → 중력 → 머리 끌기 → 제약 되풀이(마디 길이 · 접힘 막기 · 벽 · 바닥 · 자기 몸끼리 · 다른 몸).
 *  - 벽은 부르는 쪽이 넘기는 거리 함수(`sdf(p) → { d, n }` — d = 빈 곳 쪽으로 양수 · n = 빈 곳 쪽 법선 · 세상 좌표).
 *    점마다 다른 함수를 쓸 수 있다(통발 안에 남은 점 · 문을 지나 바구니로 나간 점).
 *  - 410(2) 붙잡힌 점(`pins`)은 어떤 제약에도 움직이지 않는다 — 손에 잡혀 매달린 몸 · 근육이 미는 힘은 `push`로 점마다 넣는다.
 *  - 자기 몸끼리 = 칸 나눔(공간 해시) — 세 마디 넘게 떨어진 점끼리 반지름 합보다 가까우면 밀어 낸다(몸이 겹쳐 꼬여도 뚫지 않는다).
 * 순수 계산 · three 없이 돈다(배열만). 그리는 쪽은 `points()`로 받아 마디를 겨눈다.
 */

/**
 * @param {{ n: number, seg: number, radii: number[], stiffBend?: number }} o
 *   n = 점 수 · seg = 마디 길이(m) · radii = 점마다 반지름(m) · stiffBend = 접힘 한계(이웃 두 마디 사이 최소 거리 비, 0 ~ 1)
 */
export function createEelChain(o) {
  const n = o.n, seg = o.seg, R = Float32Array.from(o.radii), bendMin = seg * 2 * (o.stiffBend ?? 0.55);
  const P = new Float32Array(n * 3), Q = new Float32Array(n * 3);   // 지금 · 앞 틀
  const head = { tx: 0, ty: 0, tz: 0, pull: 0, calm: false }, tail = { tx: 0, ty: 0, tz: 0, pull: 0 };
  /** 끝 점 하나를 겨눈 곳으로 한 걸음 */
  function tug(a, g, h, calm) {
    const dx = g.tx - P[a], dy = g.ty - P[a + 1], dz = g.tz - P[a + 2], d = Math.hypot(dx, dy, dz);
    if (d < 1e-5) return;
    const m = Math.min(d, g.pull * h) / d;
    for (const A of calm ? [P, Q] : [P]) { A[a] += dx * m; A[a + 1] += dy * m; A[a + 2] += dz * m; }
  }
  /** 409(13) 몸을 펴는 힘(0 ~ 1) — 제 몸에 말려 막힌 장어가 튕기듯 몸을 편다. 1이면 두 마디 · 여섯 마디 건너 점끼리 거의 곧은 거리까지 벌어진다 */
  let straight = 0;
  const straighten = (k) => { straight = k; };
  const floorAt = new Uint8Array(n), held = new Uint8Array(n), F = [0, 0, 0];
  let cell = seg * 1.2;
  const hash = new Map();

  /** 점 자리를 한꺼번에 놓는다(앞 틀도 같게 — 속도 0) */
  function place(pts) {
    for (let i = 0; i < n; i++) { const p = pts[Math.min(i, pts.length - 1)]; P[i * 3] = Q[i * 3] = p.x; P[i * 3 + 1] = Q[i * 3 + 1] = p.y; P[i * 3 + 2] = Q[i * 3 + 2] = p.z; }
  }
  /**
   * 머리를 끌 곳(세상 m)과 힘(0 = 놓음). calm = 관성을 싣지 않는다 — pull이 그대로 초속 m(바구니 위 기기).
   * 409(6) 관성을 실으면 감쇠 0.86에서 정한 빠르기의 약 7배로 달린다(초속 6cm로 둔 장어가 42cm로 기었다) — 문으로 몸을 끌어내는 쏟기만 그 힘을 쓴다
   */
  function steer(x, y, z, pull, calm = false) { head.tx = x; head.ty = y; head.tz = z; head.pull = pull; head.calm = calm; tail.pull = 0; }
  /** 409(6) 꼬리를 끌 곳 — 붕장어 · 갯장어는 놀라면 꼬리부터 뒷걸음질한다(머리는 끌려온다) */
  function steerTail(x, y, z, pull) { tail.tx = x; tail.ty = y; tail.tz = z; tail.pull = pull; head.pull = 0; }

  function distance(i, j, L, wi = 0.5) {
    const a = i * 3, b = j * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.hypot(dx, dy, dz) || 1e-9, k = (d - L) / d;
    P[a] += dx * k * wi; P[a + 1] += dy * k * wi; P[a + 2] += dz * k * wi;
    P[b] -= dx * k * (1 - wi); P[b + 1] -= dy * k * (1 - wi); P[b + 2] -= dz * k * (1 - wi);
  }
  function apart(i, j, L) {
    const a = i * 3, b = j * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= L * L || d2 < 1e-14) return;
    const d = Math.sqrt(d2), k = (d - L) / d * 0.5;
    P[a] += dx * k; P[a + 1] += dy * k; P[a + 2] += dz * k;
    P[b] -= dx * k; P[b + 1] -= dy * k; P[b + 2] -= dz * k;
  }
  /** 칸 나눔 — 자기 몸끼리(세 마디 넘게 떨어진 점) */
  function selfCollide() {
    hash.clear();
    for (let i = 0; i < n; i++) {
      const k = `${Math.floor(P[i * 3] / cell)},${Math.floor(P[i * 3 + 1] / cell)},${Math.floor(P[i * 3 + 2] / cell)}`;
      let b = hash.get(k); if (!b) hash.set(k, (b = [])); b.push(i);
    }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(P[i * 3] / cell), cy = Math.floor(P[i * 3 + 1] / cell), cz = Math.floor(P[i * 3 + 2] / cell);
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
        const b = hash.get(`${cx + x},${cy + y},${cz + z}`); if (!b) continue;
        for (const j of b) if (j > i + 3) apart(i, j, (R[i] + R[j]) * 0.95);
      }
    }
  }
  /**
   * 한 틀 — sub번 나눠 돈다.
   * @param {number} dt
   * @param {{ g?: number[], sdfOf: (i: number, x: number, y: number, z: number) => ({ d: number, nx: number, ny: number, nz: number } | null), others?: { x: number, y: number, z: number, r: number }[], damp?: number, wiggle?: number, t?: number, pins?: { i: number, x: number, y: number, z: number }[], push?: (i: number, out: number[]) => void }} env
   *   pins = 손이 붙든 점 · push = 근육이 점마다 미는 가속도(지금 점 자리는 point로 읽는다)
   */
  function step(dt, env) {
    const sub = Math.max(2, Math.min(12, Math.ceil(dt * 120))), h = dt / sub, g = env.g ?? [0, -9.8, 0], damp = env.damp ?? 0.9, others = env.others ?? [], pins = env.pins ?? [];
    held.fill(0); for (const p of pins) held[p.i] = 1;
    const nail = () => { for (const p of pins) { const a = p.i * 3; P[a] = Q[a] = p.x; P[a + 1] = Q[a + 1] = p.y; P[a + 2] = Q[a + 2] = p.z; } };
    cell = Math.max(seg, R[0] * 2.2);
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < n; i++) {
        const a = i * 3;
        const vx = (P[a] - Q[a]) * damp, vy = (P[a + 1] - Q[a + 1]) * damp, vz = (P[a + 2] - Q[a + 2]) * damp;
        Q[a] = P[a]; Q[a + 1] = P[a + 1]; Q[a + 2] = P[a + 2];
        const w = i < (env.light ?? 0) ? 0 : 1;   // light = 스스로 쳐든 목(머리부터 몇 점) — 근육이 무게를 받친다
        P[a] += vx + g[0] * h * h * w; P[a + 1] += vy + g[1] * h * h * w; P[a + 2] += vz + g[2] * h * h * w;
      }
      if (env.push) for (let i = 0; i < n; i++) { F[0] = F[1] = F[2] = 0; env.push(i, F); const a = i * 3; P[a] += F[0] * h * h; P[a + 1] += F[1] * h * h; P[a + 2] += F[2] * h * h; }
      nail();
      // 머리 끌기 — 몸을 끌고 간다(꼬리는 마디 길이로 따라온다)
      // 몸이 늘어나 있으면(뒤 마디가 벽에 걸림) 머리는 기다린다 — 끄는 머리가 혼자 달아나면 사슬이 늘어난다
      const lead = Math.hypot(P[3] - P[0], P[4] - P[1], P[5] - P[2]) < seg * 1.12;
      if (head.pull > 0 && lead) tug(0, head, h, head.calm);
      const e = (n - 1) * 3, lag = Math.hypot(P[e] - P[e - 3], P[e + 1] - P[e - 2], P[e + 2] - P[e - 1]) < seg * 1.12, tailOn = tail.pull > 0 && lag;
      if (tailOn) tug(e, tail, h, true);
      // 몸 물결 — 마디마다 옆으로 조금(살아 있는 몸)
      if (env.wiggle) for (let i = 2; i < n; i++) {
        const a = i * 3, b = (i - 1) * 3, tx = P[a] - P[b], tz = P[a + 2] - P[b + 2], tl = Math.hypot(tx, tz) || 1;
        const w = Math.sin((env.t ?? 0) * 3 - i * 0.7) * env.wiggle * h * (i / n);
        P[a] += -tz / tl * w; P[a + 2] += tx / tl * w;
      }
      if (env.grip) floorAt.fill(0);
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < n - 1; i++) distance(i, i + 1, seg, i === 0 && head.pull > 0 && lead && !held[0] ? 0 : (i === n - 2 && tailOn) || held[i + 1] ? 1 : held[i] ? 0 : 0.5);   // 끄는 머리(꼬리)는 무게가 없다 — 몸이 따라온다
        for (let i = 0; i < n - 2; i++) apart(i, i + 2, bendMin + (seg * 1.9 - bendMin) * straight);
        if (straight) for (let i = 0; i < n - 6; i++) apart(i, i + 6, seg * 5 * straight);
        if (it === 3) selfCollide();
        nail();
        for (const ob of others) for (let i = 0; i < n; i++) {
          const a = i * 3, dx = P[a] - ob.x, dy = P[a + 1] - ob.y, dz = P[a + 2] - ob.z, d = Math.hypot(dx, dy, dz), m = ob.r + R[i];
          if (d < m && d > 1e-6) { const k = (m - d) / d; P[a] += dx * k; P[a + 1] += dy * k; P[a + 2] += dz * k; }
        }
        // 벽 · 바닥 — 마지막에(제약이 밀어 낸 점도 다시 안으로)
        for (let i = 0; i < n; i++) {
          const a = i * 3, w = env.sdfOf(i, P[a], P[a + 1], P[a + 2]);
          if (!w) continue;
          const gap = R[i] - w.d;
          if (env.grip && w.ny > 0.7 && gap > -R[i] * 0.4) floorAt[i] = 1;
          if (gap > 0) {
            P[a] += w.nx * gap; P[a + 1] += w.ny * gap; P[a + 2] += w.nz * gap;
            // 벽에 닿은 점은 미끄러지되 조금 붙잡힌다(마찰 — 미끈한 몸이라 약하게) — 앞 틀 자리를 끌어와 속도를 줄인다
            if (it === 3) { Q[a] += (P[a] - Q[a]) * 0.06; Q[a + 1] += (P[a + 1] - Q[a + 1]) * 0.06; Q[a + 2] += (P[a + 2] - Q[a + 2]) * 0.06; }
          }
        }
      }
      // 409(7) 배 마찰은 방향이 있다 — 몸 길이 쪽으로는 미끄럽고 옆으로는 버틴다. 긴 몸이 땅에서 나아가는 힘이 이 차이에서 나온다
      // (옆으로도 미끄러지면 끌려가는 끈이 된다 — 옆 몫 = 머리 빠르기의 0.42 ~ 0.63배였다). 앞 몸이 지나간 길을 뒤 몸이 밟는다
      if (env.grip) for (let i = 1; i < n - 1; i++) {
        if (!floorAt[i]) continue;
        const a = i * 3, tx = P[a - 3] - P[a + 3], tz = P[a - 1] - P[a + 5], tl = Math.hypot(tx, tz); if (tl < 1e-6) continue;
        const nx = -tz / tl, nz = tx / tl, side = ((P[a] - Q[a]) * nx + (P[a + 2] - Q[a + 2]) * nz) * env.grip;
        P[a] -= nx * side; P[a + 2] -= nz * side;
      }
    }
  }
  /** 점 자리(세상 m) */
  function point(i, out) { out.x = P[i * 3]; out.y = P[i * 3 + 1]; out.z = P[i * 3 + 2]; return out; }
  /** 이번 틀에 움직인 거리 중 가장 큰 것(잠들기 판정) */
  function maxSpeed() { let m = 0; for (let i = 0; i < n * 3; i += 3) m = Math.max(m, Math.hypot(P[i] - Q[i], P[i + 1] - Q[i + 1], P[i + 2] - Q[i + 2])); return m; }
  /**
   * 409(5) 점 하나를 4×4 행렬(열 우선 16칸)로 옮긴다 — 지금 · 앞 틀 둘 다(속도는 그대로 따라간다).
   * 통발을 들어 기울이는 동안 안에 든 몸을 통발과 함께 옮긴다(옮기지 않으면 틀마다 5 ~ 8cm 움직이는 통발 벽이 몸을 쓸고 지나갔다)
   */
  function carry(i, e) {
    for (const A of [P, Q]) { const x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2];
      A[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; A[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; A[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
  }
  return { n, seg, R, place, steer, steerTail, straighten, step, point, maxSpeed, carry };
}
