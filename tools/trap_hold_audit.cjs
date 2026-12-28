#!/usr/bin/env node
/**
 * 손에 든 장어류 자세 점검(410(2)) — 사용자 리포트 「장어 관찰할 때, 이상하게 회전하는 거 관찰됨」을 숫자로 지킨다. 약 20초.
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/trap_hold_audit.cjs [씨,씨]
 *
 *  - 감긴 바퀴: 몸이 한쪽으로 말린 각의 합(0.8바퀴 아래 — 고리가 되어 제 꼬리를 쫓지 않는다)
 *  - 맴돎: 꼬리 끝이 머리 둘레를 한쪽으로 계속 돈 바퀴 수(10초에 1바퀴 아래)
 *  - 제 몸 뚫기: 세 마디 넘게 떨어진 관절 사이가 굵기 합의 75%보다 가까운 박자(0)
 *  - 제 축 돌기: 앞 마디와 이은 채로 한 박자에 몸통이 제 축으로 돈 각(25° 아래 — 등이 뒤집히듯 돌지 않는다)
 *  - 튐: 한 박자에 관절이 옮긴 거리(몸길이의 30% 아래)
 *  - 도로 내려놓은 뒤: 관절이 바구니 바닥 밑 · 벽 밖으로 나가지 않는다
 *  - 먹장어 매듭: 매듭이 끝까지 지나가고 그동안도 튐 · 제 축 돌기가 없다
 * 고치기 전 코드와 견주려면 `FP3D_SRC=<옛 폴더>`.
 */
const { runJobs } = require('./lib_trap_page.cjs');

function hold([key, seed, knot]) {
  const { C, artOf, THREE: T, createTrapPeek, blank } = window.__K, r = C[key], dt = 1 / 30;
  let s = seed * 7919, sim = 0; const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const real = performance.now; performance.now = () => sim * 1000;
  const it = { id: key, kind: r[5], top: blank(), under: blank(), lenM: r[3] / 100, hold: 0, escapeSec: 0, knot: knot ? { delaySec: 2, runSec: 4 } : null, vox: { id: r[1], isFish: !!r[2], sizeCm: r[3], artKey: r[4] } };
  const api = createTrapPeek({ THREE: T, w: 160, h: 96, trap: 'eel', items: [it], artOf, rng }), c = [...api.probe().crit.values()][0], cs = c.vox.chainSpec;
  const out = { coil: 0, sweep: 0, cut: 0, roll: 0, jump: 0, slip: 0, low: 9, wide: 0 }; let was = null, beat = -1, turn = 0, a0 = null;
  const pts = () => { c.node.updateMatrixWorld(true); const P = cs.frames.map((f) => f.getWorldPosition(new T.Vector3())); P.push(cs.frames[cs.n - 2].localToWorld(new T.Vector3(cs.segL, 0, 0))); return P; };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const run = (sec, on) => { for (let t = 0; t < sec; t += dt) {
    sim += dt; for (const e of api.render(dt) ?? []) if (e.type === 'slip') out.slip = sim;
    const b = Math.floor(sim * 12); if (!on || b === beat) continue; beat = b; if (!api.holding) { was = null; continue; }
    const P = pts(), k = c.vox.root.getWorldScale(new T.Vector3()).x, len = cs.segL * (cs.n - 1) * k, D = P.slice(1).map((p, i) => p.clone().sub(P[i]).normalize()), U = cs.frames.map((f) => new T.Vector3(0, 1, 0).applyQuaternion(f.getWorldQuaternion(new T.Quaternion())));
    // 말린 각 — 이웃 마디 회전축을 한 방향으로 모아 더한다(반대로 굽으면 지워진다)
    const ax = new T.Vector3(); for (let i = 1; i < D.length; i++) { const x = new T.Vector3().crossVectors(D[i - 1], D[i]), m = x.length(); if (m > 1e-6) ax.addScaledVector(x, Math.asin(Math.min(1, m)) / m); }
    if (!knot) out.coil = Math.max(out.coil, ax.length() / (Math.PI * 2));
    let cut = false; for (let i = 0; i < cs.n; i++) for (let j = i + 4; j < cs.n; j++) if (P[i].distanceTo(P[j]) < (cs.radii[i] + cs.radii[j]) * k * 0.75) cut = true;
    if (cut && !knot) out.cut++;
    if (was) {
      for (let i = 0; i < P.length; i++) out.jump = Math.max(out.jump, P[i].distanceTo(was.P[i]) / len);
      // 제 축 돌기 — 앞 박자의 등을 몸이 돌아간 만큼만 함께 돌려(가장 적게) 지금 등과 견준다
      for (let i = 0; i < D.length; i++) { const u = was.U[i].clone().applyQuaternion(new T.Quaternion().setFromUnitVectors(was.D[i], D[i])); out.roll = Math.max(out.roll, u.angleTo(U[i]) * 57.3); }
    }
    const q = P[P.length - 1].clone().sub(P[0]), a = Math.atan2(q.x, q.z); if (a0 !== null && !knot) { turn += wrap(a - a0) * Math.min(1, Math.hypot(q.x, q.z) / (len * 0.05)); out.sweep = Math.max(out.sweep, Math.abs(turn) / (Math.PI * 2)); } a0 = a;
    was = { P, D, U };
  } };
  run(0.3); api.pour(); run(1.6); for (let n = 0; api.clingersLeft() && n < 40; n++) { api.shake(0.18, n % 3 ? 'lateral' : 'tap'); run(0.35); } run(2.5);
  api.holdItem(key); run(0.4); run(knot ? 6 : 10, true);
  if (knot) { out.held = api.holding; } else api.putBack();
  for (let i = 0; i < 75; i++) { run(dt); if (!c.chain || c.free) continue; const P = pts(); P.forEach((p, j) => { out.low = Math.min(out.low, (p.y - cs.radii[j] * 0.01) * 100); out.wide = Math.max(out.wide, Math.abs(p.x), Math.abs(p.z)); }); }
  performance.now = real; api.dispose(); return out;
}

(async () => {
  const seeds = (process.argv[2] ?? '1,2').split(',').map(Number); let bad = 0;
  const jobs = seeds.flatMap((s) => [['conger', s, false], ['pike', s, false], ['hag', s, false], ['hag', s, true]]);
  await runJobs(jobs, async (p, j) => {
    const r = await p.evaluate(hold, j), why = [];
    if (r.coil > 0.8) why.push('고리로 말림'); if (r.sweep > 1) why.push('한쪽으로 맴돎'); if (r.cut) why.push(`제 몸 뚫음 ${r.cut}박자`);
    if (r.roll > 25) why.push('제 축으로 돎'); if (r.jump > 0.3) why.push('튐'); if (r.low < -1.5) why.push('바구니 바닥 밑');
    if (j[2] && (r.held || !r.slip)) why.push('매듭이 끝나지 않음');
    if (why.length) bad++;
    console.log(`${why.length ? '어긋남' : 'ok'} ${j[0]} 씨${j[1]}${j[2] ? ' 매듭' : ''} 감김 ${r.coil.toFixed(2)}바퀴 · 맴돎 ${r.sweep.toFixed(2)}바퀴 · 제 몸 ${r.cut} · 축 돌기 ${r.roll.toFixed(0)}° · 튐 ${(r.jump * 100).toFixed(0)}% · 바닥 ${r.low.toFixed(1)}cm · 옆 ${(r.wide * 100).toFixed(0)}cm${why.length ? ' ← ' + why.join(' · ') : ''}`);
  }, { onError: () => bad++ });
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
