/**
 * @file flatHands.mjs
 * @description 두 손의 구동 — 왼손의 목표(누르기 · 얹기 · 집기 · 손끝)를 받아 손목을 옮기고, 살 · 칼 · 도마를 뚫지 않게 손가락을 맞춘다.
 * 규칙은 둥근 생선(butcher3d)의 손과 같다. 그쪽 엔진을 지금 고치고 있어 따로 적었다 — 합칠 때 한 벌로 모은다.
 */
import { clamp, lerp, smooth } from './flatAnatomy.mjs';
import { POSE, GRIP, PINCH, SCALE } from '../handRig.mjs';
import { createHandSolver, knifeDist, bladeDist, handleDist } from '../handSolve.mjs';

export function createFlatHands(THREE, { rh, lh, knife, X, K, /** 살까지의 거리(세상) */ solid }) {
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), m4 = new THREE.Matrix4(), a1 = V3(), a2 = V3(), a3 = V3(), e1 = V3(), e2 = V3(), tmp = V3(), tmp2 = V3(), kp = V3(), easeC = V3(), qT = new THREE.Quaternion(), hq = new THREE.Quaternion(), eInv = new THREE.Quaternion(), kInv = new THREE.Matrix4();
  const sL = createHandSolver(THREE, lh), sR = createHandSolver(THREE, rh), MIX = JSON.parse(JSON.stringify(GRIP));
  const L = { pos: V3(-14, 6, 14), quat: new THREE.Quaternion(), far: 9, /** 날 면을 비켜 옆으로 앉은 몫(cm · + = 날의 왼쪽) */ side: 0 }, Rr = { g: 0, pos: V3(24, 5, 20), quat: new THREE.Quaternion() }; X.hand = L;
  /** 어깨 — 도마 앞에 서서 조금 숙인 몸 */ const SHOULDER = { l: [V3(-17, 38, 38), V3(-22, 31, 26), V3(-20, 40, 54), V3(-33, 30, 24)], r: [V3(18, 38, 38), V3(22, 32, 28), V3(12, 40, 56), V3(0, 40, 56), V3(-10, 40, 56)] };
  const TAILWARD = V3(-0.75, 0.66, 0.05).normalize(), HAND_ACC = 1500, HAND_MAX = 170, /** 칼을 내려놓는 자리 */ LAY_P = V3(25.5, 0.22, 2.5);
  const basisOf = (y, z, q) => { a2.copy(y).normalize(); a3.copy(z).addScaledVector(a2, -z.dot(a2)).normalize(); a1.crossVectors(a2, a3); return q.setFromRotationMatrix(m4.makeBasis(a1, a2, a3)); };
  /** 손을 목표로 옮긴다 — 왼손은 서서히 빨라지고 서서히 돌아선다 */
  const toward = (h, s, pos, q, dt, k) => { const e = 1 - Math.exp(-dt * k), far = s.far = Math.hypot(pos.x - s.pos.x, pos.z - s.pos.z), v = s.vel ??= V3(), go = V3().copy(pos).sub(s.pos).multiplyScalar(e); if (h === lh && dt < 1 && far > 1.2) { /* 가던 빠르기에서 이어 돌아선다 — 자리가 바뀌는 틀에 손이 되튀지 않게 */ v.add(tmp.copy(go).divideScalar(dt).clampLength(0, HAND_MAX).sub(v).clampLength(0, (s.near ? 6000 : HAND_ACC) * dt)); go.copy(v).multiplyScalar(dt); if (far > 4 && !(s.was > 1.2) && !s.tips) s.hop = 0.12; if (s.hop > 0) { /* 먼 자리로 갈 때는 먼저 떼어 든다 — 누르던 손이 살을 훑고 지나지 않게 */ s.hop -= dt; v.x *= 0.1; v.z *= 0.1; go.set(v.x * dt, Math.max(go.y, 0) + 26 * dt, v.z * dt); } } else if (dt < 1) v.copy(go).divideScalar(dt).clampLength(0, HAND_MAX); else v.set(0, 0, 0); s.was = far; s.pos.add(go); s.pos.y += Math.min(1, dt * 12) * clamp(far - 2.5, 0, 8) * 0.5 * (dt < 1 ? 1 : 0); s.quat.slerp(q, s.hop > 0 ? e * 0.15 : e); h.group.position.copy(s.pos); h.group.quaternion.copy(s.quat); };
  const board = (p, near = 0) => { const dx = Math.abs(p.x) - 33 - near * 2, dz = Math.max(-p.z - 18, p.z - 18 - near); return dx > 0 || dz > 0 ? Math.hypot(Math.max(0, dx), Math.max(0, p.y), Math.max(0, dz)) : p.y; };
  /** 칼날까지 — wall = 날 면을 칼등 위로 이어 비운다(1 = 왼손이 날의 왼쪽 · −1 = 오른쪽) */
  const blade = (p, wall) => { kp.copy(p).applyMatrix4(kInv); return wall && kp.x > -20 ? (kp.y > -0.3 ? (kp.x > 1 ? Math.hypot(kp.x, Math.max(0, -kp.z * wall)) : Math.min(-kp.z * wall, 9)) : Math.hypot(kp.y + 0.3, Math.max(0, -kp.z * wall))) : knifeDist(kp.x, kp.y, kp.z); };
  const ROLL_P = V3(-2.5, 4.2, -1.5).multiplyScalar(SCALE); let rollNow = 0;
  const rollHand = (a, e) => { rollNow += (a - rollNow) * e; if (Math.abs(rollNow) < 1e-3) return; const g = lh.group; g.position.add(tmp.copy(ROLL_P).applyQuaternion(g.quaternion)); g.quaternion.multiply(eInv.setFromAxisAngle(tmp.set(0, 1, 0), -rollNow)); g.position.sub(tmp.copy(ROLL_P).applyQuaternion(g.quaternion)); };
  /** 손 자리를 비켜 앉힌다 — 비킨 몫을 부드럽게 따라간다 */
  const seatSoft = (h, sv, s, D, dir, o, hard, dt) => { const p0 = tmp.copy(h.group.position); s.off ??= V3(); sv.seat(D, dir, o); e1.copy(h.group.position).sub(p0); if (hard) s.off.copy(e1); else s.off.add(e1.sub(s.off).multiplyScalar(1 - Math.exp(-dt * 16)).clampLength(0, 60 * dt)); s.off.clampLength(0, 14); h.group.position.copy(p0).add(s.off); if (hard) return; let m = 0; sv.palm((q, r) => { m = Math.max(m, r - D(q, -1, 0)); }); for (let i = 0; i < (o.touch ? 0 : 5); i++) sv.walk(i, i < 4 ? h.cur.f[i] : h.cur.t, (q, r, j) => { if (j && !o.curl) return false; m = Math.max(m, r - D(q, i, j)); }); m = Math.min(m, 3); if (m > 0.2) { h.group.position.addScaledVector(dir, m - 0.2); s.off.copy(h.group.position).sub(p0); } };
  function reachTo(sv, la, i, A, D, G, hard) { la.n = (la.n ?? i) + 1; if (hard || la.n % 6 === 0) la.B = sv.reach(i, D, G); if (!la.B) return; if (hard) la.B.forEach((v, k) => { A[k] = v; }); const B = [...la.B]; if (hard || sv.finger(i, B, D, G, []) < sv.finger(i, A, D, G, []) - 0.3) A.forEach((v, k) => { A[k] = v + (B[k] - v) * (hard ? 1 : 0.3); }); }
  /** 손가락 다섯을 물건에 맞춘다 — 풀이(raw)와 보이는 손가락(cur)을 나눠, 보이는 손은 관절마다 임계 감쇠 용수철로 뒤따른다 */
  function fit(h, sv, D, g, hard, dt) {
    h.raw ??= JSON.parse(JSON.stringify(h.cur)); h.latch ??= Array.from({ length: 5 }, () => ({ t: 0, A: null })); const sw = hard ? [0.4, 0.2, 0.1, 0.05, 0.02] : [0.12, 0.05, 0.02];
    for (let i = 0; i < 5; i++) {
      const la = h.latch[i], A = i < 4 ? h.raw.f[i] : h.raw.t; la.t = hard ? 0 : la.t - dt; const rest = la.t > 0 ? la.A : i < 4 ? g.pose.f[i] : g.pose.t; if (hard) rest.forEach((v, k) => { A[k] = v; }); sv.finger(i, A, D, { rest, touch: i === 4 ? (g.thumb ?? 0) : g.touch ?? 0, hold: g.hold ?? 0.4, tip: g.tips?.[i], pull: (g.pull ?? 1) * (i === 4 ? g.grab ?? 1 : 1), gap: 0.03 }, sw); const far = g.reach && i < 4 && !!g.tips?.[i];
      if (far) reachTo(sv, la, i, A, D, { rest, hold: g.hold, tip: g.tips[i], pull: g.pull, gap: 0.03, touch: g.touch }, hard); else if (!hard && g.tips?.[i]) { const G = { rest, hold: g.hold, tip: g.tips[i], pull: g.pull * (i === 4 ? g.grab ?? 1 : 1), gap: 0.03, touch: i === 4 ? g.thumb : g.touch }, B = [...rest], now = sv.finger(i, A, D, G, []), then = sv.finger(i, B, D, G, [0.12, 0.05]); if (then < now - (i === 4 ? 0.1 : 0.4)) A.forEach((v, n) => { A[n] = v + (B[n] - v) * 0.3; }); }
      if (!g.moving && !far && !(i === 4 && g.pose === PINCH) && sv.depth(i, A, D) > 0.1) { sv.free(i, A, D, { rest, tip: g.tips?.[i], pull: 0.2, gap: 0.03 }); la.t = 0.35; la.A = [...A]; }
      const C = i < 4 ? h.cur.f[i] : h.cur.t, V = la.v ??= A.map(() => 0), m = Math.max(1, Math.ceil(dt * 60 - 0.01)), dq = dt / m, C0 = [...C]; if (hard) A.forEach((v, n) => { C[n] = v; V[n] = 0; }); else for (let q = 0; q < m; q++) A.forEach((v, n) => { V[n] = clamp(V[n] + ((v - C[n]) * 324 - V[n] * 36) * dq, -11, 11); C[n] += V[n] * dq; });
      if (!hard) for (let q = 0; q < 4 && sv.depth(i, C, D) > 0.2; q++) A.forEach((v, n) => { C[n] += clamp((v - C[n]) * 0.5, -0.2, 0.2); });
      if (!hard && i < 4) { const up = (Q) => { let e = sv.depth(i, Q, D); for (let q = 0; q < 8 && Q[0] > -0.5 && e > 0.35; q++) { Q[0] -= clamp(e * 0.09, 0.04, 0.12); e = sv.depth(i, Q, D); } return e; }, a0 = C[0], e_ = up(C); if (C[0] !== a0) V[0] = 0; if (e_ > 0.35) { const B = [...C0]; if (up(B) < e_ - 0.05) B.forEach((v, n) => { C[n] = v; V[n] = 0; }); } }
    } h.apply();
  }
  /** 집을 끝의 자리표 — inw = 살 안쪽 · n = 네 손가락이 닿는 쪽. 손끝 자리도 여기서 정한다 */
  const edge = { o: V3(), q: new THREE.Quaternion(), tips: Array.from({ length: 5 }, () => V3()), half: 0.6, /** 엄지가 살 밑으로 든 몫 — 덜 벌어졌을 때는 끝만 건다 */ deep: 1 };
  const edgeTips = () => PINCH.tip.forEach(([u, v], i) => { const r = i === 4 ? -0.88 : 0.72, h = edge.half * Math.min(1, 0.3 + v / 3); edge.tips[i].set(u, i === 4 ? lerp(0.4, v, edge.deep) : v, Math.sign(r) * h + r).applyQuaternion(edge.q).add(edge.o); });
  const syncRaw = () => { if (rh.raw) for (let i = 0; i < 5; i++) (i < 4 ? rh.cur.f[i] : rh.cur.t).forEach((v, n) => { (i < 4 ? rh.raw.f[i] : rh.raw.t)[n] = v; }); };
  const onKnife = () => { rh.group.quaternion.fromArray(GRIP.q).premultiply(knife.group.quaternion); rh.group.position.fromArray(GRIP.p).applyQuaternion(knife.group.quaternion).add(knife.group.position); };
  const handTo = (h, s, pos, y, z, dt, k) => toward(h, s, pos, basisOf(y, z, qT), dt, k), dist = (p) => solid.dist(p);

  /** 넓은 살 밑으로 날을 눕혀 밀 때는 검지도 자루를 감는다 — 칼등에 뻗으면 살에 닿는다 */ const FIST = [0.2, 1.7, 1.1, -0.42], G1 = JSON.parse(JSON.stringify(GRIP)); let fistK = 0;
  /** 오른손 — 칼을 쥔다. bare = 칼을 내려놓고 다른 것을 쥔다(tl = 간장병 · 튜브) */
  function right(dt, hard, bare, tl, fist = false) {
    fistK += ((fist ? 1 : 0) - fistK) * (hard ? 1 : 1 - Math.exp(-dt * 9)); G1.f[0] = GRIP.f[0].map((v, i) => lerp(v, FIST[i], fistK));
    const DR = (q) => Math.min(dist(q), board(q), blade(q, 0)); Rr.g = hard ? +!bare : bare ? (Rr.g >= 1 && K.pos.distanceTo(LAY_P) > 0.7 ? 1 : Math.max(0, Rr.g - dt / 0.3)) : Math.min(1, Rr.g + dt / (X.down ? 0.2 : 0.55));
    if (Rr.g >= 1) { onKnife(); rh.pose(G1, 1); syncRaw(); Rr.pos.copy(rh.group.position); Rr.quat.copy(rh.group.quaternion); }
    else if (!bare || Rr.g > 0) { onKnife(); const c = smooth(0.35, 1, Rr.g); easeC.copy(rh.group.position).addScaledVector(tmp.set(0, 0, 1).applyQuaternion(rh.group.quaternion), 5.5 * (1 - smooth(0, 0.6, Rr.g))); toward(rh, Rr, easeC, hq.copy(rh.group.quaternion), hard ? 1 : dt, Rr.g > 0.6 ? 60 : 14); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) MIX.f[i][j] = lerp(POSE.open.f[i][j], GRIP.f[i][j], c); for (let j = 0; j < 5; j++) MIX.t[j] = lerp(POSE.open.t[j], GRIP.t[j], c); fit(rh, sR, DR, { pose: MIX, hold: 3 }, hard, dt); }
    else if (tl) { const g = tl.S; if (hard || g.held) { rh.group.position.copy(tl.p); rh.group.quaternion.copy(tl.q); Rr.pos.copy(tl.p); Rr.quat.copy(tl.q); } else { toward(rh, Rr, tl.p, tl.q, dt, 7); if (Rr.pos.distanceTo(tl.p) < 1.5) g.held = true; } rh.pose(tl.pose, hard || g.held ? 1 : Math.min(1, dt * 8)); syncRaw(); }
    else { handTo(rh, Rr, V3(29.5, 4.5, 27), V3(-0.42, -0.2, -0.88), V3(-0.1, 1, 0.25), hard ? 1 : dt, 9); seatSoft(rh, sR, Rr, DR, UP, {}, hard, dt); fit(rh, sR, DR, { pose: POSE.rest, moving: Rr.far > 2.2 }, hard, dt); }
    rh.reach(SHOULDER.r, dist, hard ? 1 : 1 - Math.exp(-dt * 7));
  }
  const ease = { n: 0, want: 0, now: 0 };
  /**
   * 왼손 — g = { mode, p, y, z, … }: hold 납작하게 얹기 · cup 덮어 쥐기 · press 누르기 · tips 손끝 자리 · rest 쉬기 · pinch 살 끝 집기(edge = { o, inw, n, half })
   * wall = 날의 어느 쪽에 있나 · firm = 쥔 물건과 한 몸 · carry = 든 살에 붙어 간다 · roll = 손날을 축으로 기울인 각
   */
  function left(dt, hard, g) {
    L.near = g.near; L.tips = g.mode === 'tips'; const k = hard ? 99 : 9, { mode } = g, wall = g.wall ?? 0, carry = !!g.carry && !hard, yv = V3(), zv = V3(); rh.group.updateMatrixWorld(true); const beads = []; for (let i = 0; i < 5; i++) sR.walk(i, i < 4 ? rh.cur.f[i] : rh.cur.t, (p, r) => { beads.push([p.x, p.y, p.z, r]); });
    if (mode === 'pinch') {
      edge.o.copy(g.edge.o); edge.half = g.edge.half; edge.deep = g.edge.deep ?? 1; basisOf(g.edge.inw, g.edge.n, edge.q); hq.fromArray(PINCH.q).premultiply(edge.q); const n = V3(0, 0, 1).applyQuaternion(edge.q);
      if (hard || ease.n++ % 5 === 0) ease.want = clamp(lh.ease(edge.o, V3().fromArray(PINCH.p).applyQuaternion(edge.q).add(edge.o), V3(0, 1, 0).applyQuaternion(hq), V3(0, 0, 1).applyQuaternion(hq), SHOULDER.l, hard ? 0 : ease.now, n), -1.05, 1.05); ease.now += (ease.want - ease.now) * (hard ? 1 : 1 - Math.exp(-dt * 4)); edge.q.premultiply(hq.setFromAxisAngle(n, ease.now)); edgeTips();
      hq.fromArray(PINCH.q).premultiply(edge.q); tmp2.fromArray(PINCH.p).applyQuaternion(edge.q).add(edge.o); if (!hard && !carry) tmp2.addScaledVector(tmp.set(0, -1, 0).applyQuaternion(edge.q), clamp(0.55 * tmp2.distanceTo(L.pos) - 0.5, 0, 3.2)); /* 살 끝 밖으로 돌아 들어간다 — 엄지가 살을 뚫고 내려가지 않게 */ toward(lh, L, tmp2, hq, hard ? 1 : dt, carry ? 60 : L.far > 3 ? k * 0.8 : k * 1.6); const o = clamp(tmp2.distanceTo(L.pos) - 1, 0, 6) * 0.3; edge.tips.forEach((t, i) => t.addScaledVector(tmp.set(0, 0, i === 4 ? -o : o).applyQuaternion(edge.q), 1));
    } else {
      yv.copy(g.y); zv.copy(g.z); const at = V3().copy(g.p); let n = 0; easeC.set(0, 0, 0); if (mode === 'tips') for (const t of g.tips) if (t) { easeC.add(t); n++; } if (n) easeC.divideScalar(n); else easeC.copy(at).addScaledVector(e2.copy(yv).normalize(), 8);
      if (hard || ease.n++ % 5 === 0) ease.want = lh.ease(easeC, at, yv, zv, SHOULDER.l, hard ? 0 : ease.now, null, wall ? (p) => -kp.copy(p).applyMatrix4(kInv).z * wall : null); ease.now = g.firm ? 0 : ease.now + (ease.want - ease.now) * (hard ? 1 : 1 - Math.exp(-dt * 4)); const q = hq.setFromAxisAngle(e1.copy(zv).addScaledVector(e2.copy(yv).normalize(), -zv.dot(e2)).normalize(), ease.now); at.sub(easeC).applyQuaternion(q).add(easeC); yv.applyQuaternion(q);
      // 날 면은 위로 끝이 없다 — 손바닥이 걸리면 올라가지 않고 면과 나란히 옆으로 비켜 앉는다
      let want = 0; if (g.side && (hard || K.far < 2)) { lh.group.position.copy(at); basisOf(yv, zv, lh.group.quaternion); sL.palm((p, r) => { kp.copy(p).applyMatrix4(kInv); if (kp.x > -20 && kp.x < 4) want = Math.max(want, r + 0.95 + kp.z * g.side); }); want = g.side * Math.min(want, 4); }
      L.side += (want - L.side) * (hard ? 1 : 1 - Math.exp(-dt * 8)); at.addScaledVector(tmp.set(0, 0, 1).applyQuaternion(knife.group.quaternion).setY(0).normalize(), -L.side);
      handTo(lh, L, tmp2.set(at.x, Math.max(1.6, at.y), at.z), yv, zv, hard ? 1 : dt, g.firm && L.far < 3 ? 60 : k); rollHand(g.roll ?? 0, hard ? 1 : 1 - Math.exp(-dt * 8));
    }
    /** 칼이 다음 자리로 옮겨 가는 중 — 칼은 손 위로 들어 지난다. 손이 비키면 위로 튀어 오른다 */ const pass = !hard && !g.near && K.far > 1.2 && (!X.down || !!K.wait);
    eInv.copy(edge.q).invert(); // 집을 때 — 엄지는 한쪽에만, 네 손가락은 반대쪽에만
    const D = (p, i, j, wl = wall) => { let d = 9; if (mode === 'pinch' && i >= 0) { e1.copy(p).sub(edge.o).applyQuaternion(eInv); if (e1.y > -0.6) d = i === 4 ? -e1.z : e1.z; } d = Math.min(d, carry ? 9 : dist(p), board(p, 12), pass ? 9 : blade(p, wl) - (mode === 'tips' ? 0.15 : i === 4 ? 0.5 : 0.7)); if (!pass) for (const b of beads) d = Math.min(d, Math.hypot(p.x - b[0], p.y - b[1], p.z - b[2]) - b[3] - 0.2); return d; }, out = V3(0, 0, 1).applyQuaternion(lh.group.quaternion);
    const away = !hard && Math.hypot(tmp2.x - L.pos.x, tmp2.z - L.pos.z) > 2.2, curl = (i) => (i < 4 ? lh.cur.f[i] : lh.cur.t);
    if (carry || g.firm && !away) L.off?.multiplyScalar(0.8); else if (away || mode === 'pinch' || mode === 'rest' || mode === 'tips') seatSoft(lh, sL, L, (p) => D(p, -1, 0, mode === 'pinch' || mode === 'tips' ? wall : 0), away && g.slip ? TAILWARD : UP, { curl: away || mode === 'rest' ? curl : null }, hard, dt); else seatSoft(lh, sL, L, (p, i) => D(p, i, 0, 0), out, { touch: true, maxDrop: 3 }, hard, dt);
    fit(lh, sL, D, away ? { pose: L.hop > 0 ? POSE.hold : mode === 'pinch' ? PINCH : POSE[mode === 'tips' ? g.pose ?? 'tips' : mode], hold: 2, touch: 0, moving: 1 } : mode === 'pinch' ? { pose: PINCH, tips: edge.tips, touch: 0.25, thumb: 0.25, hold: 0.12, pull: 1.4, grab: 3 } : mode === 'tips' ? { reach: true, pose: POSE[g.pose ?? 'tips'], tips: g.tips, touch: 0.02, thumb: 0, hold: 0.3, pull: 1.6 } : { pose: POSE[mode], touch: mode === 'rest' ? 0.02 : 0.3, thumb: g.thumb ?? 0.03 }, hard, dt);
    lh.reach(SHOULDER.l, (p) => Math.min(dist(p), rh.toArm(p) - 4.2), hard ? 1 : 1 - Math.exp(-dt * 7)); X.handFar = L.far;
  }
  return { L, Rr, LAY_P, edge, sL, sR, blade, begin() { knife.group.updateMatrixWorld(true); kInv.copy(knife.group.matrixWorld).invert(); solid.begin(); }, right, left, bladeDist, handleDist };
}
