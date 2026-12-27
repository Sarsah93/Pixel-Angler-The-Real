/**
 * @file bodyPile.mjs
 * @description 409(10) 쏟아지는 몸들의 강체 물리 — 걸림(핀) · 엉킴(고리) · 서로 부딪힘 · 벽에 쓸림
 *
 * 사용자 지시(2026-12-27) — 「게의 마지막 뒷다리 두 개가 통발 망에 걸려있는 경우, 통발 거꾸로 들어도 대롱대롱 매달려있는 것 …
 * 게 끼리 다리가 겹쳐져서 엉켜있는 경우, 통발 뒤집으면 게 덩어리가 같이 툭하고 떨어지는 것 … 나오는 과정에서 부대껴서 stucking되는 느낌」.
 *
 *  - 몸 = 강체 하나(자리 · 회전 · 빠르기 · 도는 빠르기) + 부딪히는 공 몇 개(등딱지 가운데 · 네 귀 — `creatureCollide`의 몸통 점).
 *  - 핀 = 그물코에 걸린 발끝. 다리 뿌리가 발끝에서 다리 길이보다 멀어지지 못한다(줄처럼 — 당기기만 한다). 뿌리는 몸 가운데가 아니라
 *    그 다리가 난 자리라, 뒷다리 둘이 걸리면 몸이 저절로 돌아 머리를 아래로 매달린다.
 *  - 고리 = 두 몸을 잇는 엉킨 다리 · 문 집게. 역시 당기기만 한다 — 한쪽이 걸려 있으면 다른 쪽도 매달리고, 풀리면 한 덩어리로 떨어진다.
 *  - 문에서 끼임은 따로 만들지 않는다 — 몸끼리 · 벽과의 마찰에서 저절로 생긴다.
 * 자리 기반 풀이(PBD — `eelChain.mjs`와 같은 방식) · 길이 m · 시간 s · 세상 좌표. 그림 · 판정은 부르는 쪽이 한다.
 */

/**
 * @param {any} THREE
 * @param {{
 *   collide: (body: any, p: any, r: number, out: { n: any, d: number, move: any }) => boolean,
 *   gravity?: number,
 * }} env collide — 공(p · r)이 막힌 곳에 박혔으면 true와 빼낼 쪽 n · 깊이 d · 그 벽이 이번 잔걸음에 움직인 만큼 move
 */
export function createBodyPile(THREE, env) {
  const G = env.gravity ?? 9.8;
  /** 몸끼리 · 벽 마찰(정지에 가까운 몫) — 젖은 등딱지 */
  const MU_BODY = 0.45, MU_WALL = 0.35;
  const bodies = [], pins = [], links = [];
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  const a = V(), b = V(), c = V(), d = V(), e = V(), f = V(), q = Q(), hit = { n: V(), d: 0, move: V() };

  /** mu = 미끄러움 배율(1 = 젖은 등딱지 · 문어는 점액이라 낮다) @param {{ key: any, x: any, q: any, m: number, size: number, pts: { l: any, r: number }[] }} o pts = 몸 좌표(무게 가운데 기준) */
  function add(o) {
    const B = { key: o.key, x: o.x.clone(), q: o.q.clone(), v: V(), w: V(), im: 1 / o.m, ii: 1 / (o.m * (o.size * 0.55) ** 2), size: o.size, pts: o.pts, px: V(), pq: Q(), pw: o.pts.map(V), pp: o.pts.map(V), touch: 0, age: 0, mu: 1 };
    B.reach = Math.max(...o.pts.map((p) => p.l.length() + p.r));
    bodies.push(B);
    return B;
  }
  function remove(B) {
    const cut = (arr, test) => { for (let i = arr.length - 1; i >= 0; i--) if (test(arr[i])) arr.splice(i, 1); };
    cut(bodies, (o) => o === B); cut(pins, (o) => o.body === B); cut(links, (o) => o.A === B || o.B === B);
  }
  /** 몸 좌표 l이 세상 어디인가 */
  const at = (B, l, out) => out.copy(l).applyQuaternion(B.q).add(B.x);
  const local = (B, w) => w.clone().sub(B.x).applyQuaternion(q.copy(B.q).invert());

  /** r = 몸 가운데에서 미는 점까지 · n 쪽으로 l만큼 밀 때의 무게(점의 나누기 질량) */
  const wOf = (B, r, n) => B.im + c.crossVectors(r, n).lengthSq() * B.ii;
  function push(B, r, n, lam) {
    B.x.addScaledVector(n, lam * B.im);
    c.crossVectors(r, n).multiplyScalar(lam * B.ii);
    q.set(c.x * 0.5, c.y * 0.5, c.z * 0.5, 0).multiply(B.q);
    B.q.x += q.x; B.q.y += q.y; B.q.z += q.z; B.q.w += q.w; B.q.normalize();
  }
  /** 줄 — 두 점이 len보다 멀면 당긴다(B가 없으면 고정된 점) */
  function rope(A, la, B, lb, fixed, len) {
    at(A, la, a);
    if (B) at(B, lb, b); else b.copy(fixed);
    d.subVectors(b, a);
    const dist = d.length();
    if (dist <= len || dist < 1e-6) return;
    d.divideScalar(dist);
    const ra = e.subVectors(a, A.x), wa = wOf(A, ra, d);
    if (!B) { push(A, ra, d, (dist - len) / wa); return; }
    const rb = f.subVectors(b, B.x), wb = wOf(B, rb, d), lam = (dist - len) / (wa + wb);
    push(A, ra, d, lam); push(B, rb, d, -lam);
  }
  const refresh = (B) => { for (let i = 0; i < B.pts.length; i++) at(B, B.pts[i].l, B.pw[i]); };

  function contacts(B) {
    for (let i = 0; i < B.pts.length; i++) {
      at(B, B.pts[i].l, B.pw[i]);
      hit.move.set(0, 0, 0);
      if (!env.collide(B, B.pw[i], B.pts[i].r, hit)) continue;
      const r = e.subVectors(B.pw[i], B.x);
      push(B, r, hit.n, hit.d / wOf(B, r, hit.n));
      B.touch = 1;
      // 마찰 — 벽을 따라 미끄러진 몫을 (박힌 깊이 × 마찰)까지 되돌린다(벽이 움직였으면 벽을 따라간다)
      at(B, B.pts[i].l, a); d.subVectors(a, B.pp[i]).sub(hit.move); d.addScaledVector(hit.n, -d.dot(hit.n));
      const s = d.length(); if (s < 1e-7) continue;
      d.divideScalar(s); const r2 = e.subVectors(a, B.x);
      push(B, r2, d, -Math.min(s, B.mu * (MU_WALL * hit.d + 1e-5)) / wOf(B, r2, d));
    }
  }
  function pair(A, B) {
    if (a.subVectors(A.x, B.x).length() > A.reach + B.reach) return;
    refresh(A); refresh(B);
    for (let i = 0; i < A.pts.length; i++) for (let j = 0; j < B.pts.length; j++) {
      d.subVectors(A.pw[i], B.pw[j]);
      const m = A.pts[i].r + B.pts[j].r, L = d.length();
      if (L >= m || L < 1e-6) continue;
      d.divideScalar(L);
      const ra = e.subVectors(A.pw[i], A.x), rb = f.subVectors(B.pw[j], B.x), wa = wOf(A, ra, d), wb = wOf(B, rb, d), lam = (m - L) * 0.6 / (wa + wb);
      push(A, ra, d, lam); push(B, rb, d, -lam);
      // 서로 쓸린다 — 엇갈려 미끄러진 몫을 조금 되돌려 부대끼게
      a.subVectors(A.pw[i], A.pp[i]).sub(B.pw[j]).add(B.pp[j]); a.addScaledVector(d, -a.dot(d));
      const s = a.length(); if (s > 1e-7) { a.divideScalar(s); const k = Math.min(s, Math.min(A.mu, B.mu) * MU_BODY * (m - L)) / (wOf(A, ra, a) + wOf(B, rb, a)); b.copy(a); push(A, ra, b, -k); push(B, rb, b, k); }
      A.near = B.near = 1;
      refresh(A); refresh(B);
    }
  }

  /** @param {number} dt @param {((B: any, out: any) => void)=} force 몸마다 더할 가속(m/s²) */
  function step(dt, force) {
    if (!bodies.length || dt <= 0) return;
    const n = Math.max(1, Math.min(10, Math.ceil(dt / 0.005))), h = dt / n;
    for (const B of bodies) { B.touch = 0; B.near = 0; B.age += dt; }
    env.begin?.(n);
    for (let s = 0; s < n; s++) {
      env.sub?.(s, n);
      for (const B of bodies) {
        B.px.copy(B.x); B.pq.copy(B.q); refresh(B); B.pw.forEach((p, i) => B.pp[i].copy(p));
        a.set(0, -G, 0); if (force) { b.set(0, 0, 0); force(B, b); a.add(b); }
        B.v.addScaledVector(a, h).multiplyScalar(1 - 0.5 * h); B.w.multiplyScalar(1 - 1.6 * h);
        B.x.addScaledVector(B.v, h);
        q.set(B.w.x * h * 0.5, B.w.y * h * 0.5, B.w.z * h * 0.5, 0).multiply(B.q);
        B.q.x += q.x; B.q.y += q.y; B.q.z += q.z; B.q.w += q.w; B.q.normalize();
      }
      for (let it = 0; it < 3; it++) {
        for (const P of pins) rope(P.body, P.l, null, null, env.anchor(P), P.len);
        for (const L of links) rope(L.A, L.la, L.B, L.lb, null, L.len);
        for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) pair(bodies[i], bodies[j]);
        for (const B of bodies) contacts(B);   // 벽은 맨 마지막에(앞에서 밀린 몸도 다시 안으로)
      }
      for (const B of bodies) {
        B.v.subVectors(B.x, B.px).divideScalar(h);
        q.copy(B.pq).invert().premultiply(B.q); const k = (q.w < 0 ? -2 : 2) / h; B.w.set(q.x * k, q.y * k, q.z * k);
        const v = B.v.length(), w = B.w.length(); if (v > 2.6) B.v.multiplyScalar(2.6 / v); if (w > 12) B.w.multiplyScalar(12 / w);
        if (B.touch) B.w.multiplyScalar(1 - Math.min(0.5, 6 * h));
      }
    }
  }

  /** 걸린 발끝 — l = 다리 뿌리(몸 좌표) · len = 다리 길이 · data = 부르는 쪽 것(통발 좌표의 그물코 자리 등) */
  const pin = (body, l, len, data) => { const P = { body, l, len, ...data }; pins.push(P); return P; };
  const unpin = (P) => { const i = pins.indexOf(P); if (i >= 0) pins.splice(i, 1); };
  const link = (A, la, B, lb, len, data) => { const L = { A, la, B, lb, len, ...data }; links.push(L); return L; };
  const unlink = (L) => { const i = links.indexOf(L); if (i >= 0) links.splice(i, 1); };
  /** 이 몸이 걸려 있나 — 스스로 · 또는 고리로 이어진 몸이 */
  function hung(B, seen = new Set()) {
    if (seen.has(B)) return false; seen.add(B);
    return pins.some((P) => P.body === B) || links.some((L) => (L.A === B && hung(L.B, seen)) || (L.B === B && hung(L.A, seen)));
  }
  return { bodies, pins, links, add, remove, step, pin, unpin, link, unlink, at, local, hung };
}
