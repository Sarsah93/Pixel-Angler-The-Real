#!/usr/bin/env node
/**
 * 바구니 · 단지 안 자세 점검(409(11)) — 사용자 리포트 「게 집게발, 게 다리 꼬임 및 버벅임 · 장어 꼬리가 이동하는 방향 · PVC 문어가 불편하게」를 숫자로 지킨다. 약 40초.
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/trap_tray_audit.cjs [씨,씨]
 *
 *  - 게: 집게 관절이 선 자세에서 돈 각(75° 아래 — 위협 자세 49° + 보정 한계 26°) · 집게가 몸 뒤로 · 가운데를 몸 폭 8% 넘게 넘어 · 같은 쪽 다리끼리 겹침(각각 박자의 5% 아래) · 디딘 발 끌림(한 박자 3.5cm 아래)
 *  - 장어: 몸이 꼬리 쪽으로 간 거리(머리 쪽의 15% 아래 — 놀라 한 번 빼는 몫) · 16초 동안 8cm도 못 갔나(제 고리 안에서 맴돎)
 *  - 숨은 문어: 팔이 몸 꼭대기보다 높지 않은가 · 벽 밖 칸(0.2% 아래) · 놓아 둔 자세가 가만히 있는가
 *  - 닫힌 통발: 벽 · 입구 뿔대 · 미끼통에 파고든 칸(0.5% 아래)
 * 난수가 있으니 고치기 전 코드와 같은 씨로 견준다 — `FP3D_SRC=<옛 폴더>`(옛 폴더에도 `probe`가 있어야 한다).
 */
const { runJobs } = require('./lib_trap_page.cjs');
const TRAY = [['crab', 'crabF,crabM,dol,octo'], ['crab', 'crabM,crabM,crabF,dol'], ['eel', 'conger,pike,hag'], ['eel', 'conger,pike,crabM']];
// 닫힌 통발 — 입구 뿔대 · 미끼통까지 막힌 곳이다
const CLOSED = [['crab', 'crabM,crabM,crabM,crabF,crabF,dol,dol'], ['crab', 'crabF,crabM,dol,octo,turbo,conger,woo,nor'], ['drum', 'crabM,dol,jjol,nakji,ssom'], ['spring', 'dol,shrimp,shrimp,nakji,goby,puffer'], ['eel', 'conger,hag,pike,dol']];
const HIDE = [['pot', 'octo'], ['pvc', 'nakji']];

/** 페이지 안에서 — 통발을 띄우는 함수를 심는다 */
function boot() {
  window.__open = (trap, list, seed) => {
    const { C, artOf, THREE, createTrapPeek, blank } = window.__K, clock = { sim: 0 };
    let s = seed * 7919; const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const items = list.split(',').map((k, i) => { const r = C[k]; return { id: k + i, kind: r[5], top: blank(), under: blank(), lenM: r[3] / 100, hold: r[6], escapeSec: 0, knot: null, vox: { id: r[1], isFish: !!r[2], sizeCm: r[3], artKey: r[4], sex: r[8], berried: !!r[9] } }; });
    const real = performance.now; performance.now = () => clock.sim * 1000;   // 흔들림은 시계를 본다 — 게임 시간으로
    const api = createTrapPeek({ THREE, w: 160, h: 96, trap, items, artOf, rng });
    return { api, clock, T: THREE, end: () => { performance.now = real; api.dispose(); } };
  };
}

/** 쏟아 놓고 16초 — 손은 4초마다 바구니 위를 돈다 */
function tray([, trap, list, seed]) {
  const { api, clock, T, end } = window.__open(trap, list, seed), dt = 1 / 30, { crit, hand } = api.probe(), V = () => new T.Vector3();
  const crabs = [], eels = []; let beat = -1;
  const chainOf = (q) => { const ch = [q.j]; let g = q.j; while (ch.length < 4 && (g = g.children.find((x) => x.isGroup))) ch.push(g); return ch; };
  // 선 자세는 혼자 있는 같은 생물에서 — 여기 것은 처음부터 다른 게와 집게를 문 자세일 수 있다
  const rest = {}; for (const k of new Set(list.split(','))) { const one = window.__open(trap, k, 1); rest[k] = ([...one.api.probe().crit.values()][0].vox?.parts?.claws ?? []).map((q) => chainOf(q).map((x) => (x.userData.qa ?? x.quaternion).clone())); one.end(); }
  performance.now = () => clock.sim * 1000;
  for (const c of crit.values()) {
    if (c.kind === 'crab') crabs.push({ id: c.it.id, c, claws: (c.vox.parts?.claws ?? []).map((q, qi) => {
      const ch = chainOf(q), last = ch[ch.length - 1], tip = last.children.find((x) => x.isGroup)?.children.find((x) => x.isGroup) ?? last;
      return { sd: q.sd, ch, tip, q0: rest[c.it.id.replace(/\d+$/, '')][qi] };
    }), feet: {}, beats: 0, twist: 0, behind: 0, cross: 0, legX: 0, slip: 0 });
    if (c.chain || c.vox?.chainSpec) eels.push({ id: c.it.id, c, fwd: 0, back: 0 });
  }
  const segDist = (a, b, c, d) => { let m = 9; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) m = Math.min(m, a.clone().lerp(b, i / 6).distanceTo(c.clone().lerp(d, j / 6))); return m; };
  const run = (sec, on) => { for (let t = 0; t < sec; t += dt) {
    clock.sim += dt;
    if (on) { const a = clock.sim * 0.5; hand.pt = Math.floor(clock.sim / 4) % 2 ? null : new T.Vector3(Math.sin(a) * 0.25, 0.02, Math.cos(a * 1.3) * 0.15); }
    api.render(dt);
    const bt = Math.floor(clock.sim * 12); if (!on || bt === beat) continue; beat = bt;
    for (const S of crabs) {
      const c = S.c; if (!c.onTray || c.pb || c.flipped || c.gone) { S.feet = {}; continue; }
      S.beats++;
      const B = c.vox.body, sz = c.vox.rad; B.updateMatrixWorld(true);
      for (const q of S.claws) { const p = B.worldToLocal(q.tip.getWorldPosition(V())); q.ch.forEach((g, i) => { S.twist = Math.max(S.twist, g.quaternion.angleTo(q.q0[i]) * 57.3); }); if (p.z < 0) S.behind++; if (p.x * q.sd < -0.08 * sz) S.cross++; }
      for (const f of c.vox.gait.feet()) { const j = f.L.joints, tp = j[j.length - 1].getWorldPosition(V()), k = f.L.sd + '/' + f.L.i, w = S.feet[k]; if (f.on && w && w.at.distanceTo(f.at) < 1e-6) S.slip = Math.max(S.slip, Math.hypot(tp.x - w.tp.x, tp.z - w.tp.z) * 100); S.feet[k] = f.on ? { at: f.at.clone(), tp } : null; }
      const L = c.vox.legs, P = L.map((l) => l.joints.map((g) => B.worldToLocal(g.getWorldPosition(V()))));
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i].sd === L[j].sd) { let hit = false; for (let a = 1; a < P[i].length - 1 && !hit; a++) for (let b = 1; b < P[j].length - 1 && !hit; b++) hit = segDist(P[i][a], P[i][a + 1], P[j][b], P[j][b + 1]) < 0.012 * sz; if (hit) S.legX++; }
    }
    for (const E of eels) {
      const ch = E.c.chain; if (!ch || !E.c.onTray || E.c.slide) { E.was = null; continue; }
      const m = ch.point(ch.n >> 1, V()), m2 = ch.point((ch.n >> 1) + 1, V());
      if (E.was) { const v = m.clone().sub(E.was).dot(m.clone().sub(m2).normalize()) * 100; if (v < -0.15) E.back -= v; else if (v > 0.15) E.fwd += v; }
      E.was = m;
    }
  } };
  run(0.3); api.pour(); run(1.6); for (let n = 0; api.clingersLeft() && n < 40; n++) { api.shake(0.18, n % 3 ? 'lateral' : 'tap'); run(0.35); }
  run(2.5); run(16, true); end();
  return { crabs: crabs.map(({ id, beats, twist, behind, cross, legX, slip }) => ({ id, beats, twist, behind, cross, legX, slip })), eels: eels.map(({ id, fwd, back }) => ({ id, fwd, back })) };
}

/** 닫힌 통발 10초 — 손이 4초마다 다가온다 · 벽 · 입구 · 미끼통에 파고든 칸이 가장 많던 때 */
function closed([, trap, list, seed]) {
  const { api, clock, T, end } = window.__open(trap, list, seed), { hand } = api.probe(); let worst = 0, total = 0;
  for (let i = 0; i < 300; i++) { clock.sim += 1 / 30; hand.pt3 = Math.floor(clock.sim / 4) % 2 ? new T.Vector3(Math.sin(clock.sim) * 0.2, 0.1, 0.1) : null; api.render(1 / 30); if (i % 10 === 9) { const o = api.outsideStats(); worst = Math.max(worst, o.out); total = o.total; } }
  end(); return { worst, total };
}

/** 닫힌 단지 · 관 속 문어 — 여는 순간과 1초 뒤 */
function hide([, trap, list, seed]) {
  const { api, clock, T, end } = window.__open(trap, list, seed), c = [...api.probe().crit.values()][0], fr = c.node.parent;
  const top = () => { let m = -9; c.node.updateMatrixWorld(true); for (let k = 0; k < 8; k++) for (const p of c.vox.armPoints(k)) m = Math.max(m, fr.worldToLocal(p.clone()).y); return m * 100; };
  const a0 = top(); for (let i = 0; i < 30; i++) { clock.sim += 1 / 30; api.render(1 / 30); }
  const a1 = top(), box = new T.Box3(), M = new T.Matrix4(), v = new T.Vector3(), inv = fr.matrixWorld.clone().invert();
  c.node.traverse((o) => { if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); box.expandByPoint(v.setFromMatrixPosition(M.premultiply(o.matrixWorld)).applyMatrix4(inv)); } });
  const o = api.outsideStats(); end(); return { a0, a1, body: box.max.y * 100, low: box.min.y * 100, out: o.out, total: o.total };
}

(async () => {
  const seeds = (process.argv[2] ?? '1,2').split(',').map(Number); let bad = 0;
  const say = (why, head) => { if (why.length) bad++; console.log(`${why.length ? '어긋남' : 'ok'} ${head}${why.length ? ' ← ' + why.join(' · ') : ''}`); };
  const jobs = seeds.flatMap((s) => [...TRAY.map((j) => ['tray', ...j, s]), ...HIDE.map((j) => ['hide', ...j, s]), ...CLOSED.map((j) => ['closed', ...j, s])]);
  await runJobs(jobs, async (p, j) => {
    await p.evaluate(boot);
    if (j[0] === 'hide') {
      const r = await p.evaluate(hide, j), why = [];
      if (Math.abs(r.a1 - r.a0) > 1) why.push(`놓아 둔 팔이 ${r.a0.toFixed(1)} → ${r.a1.toFixed(1)}cm로 움직임`);
      if (r.a1 > r.body * 0.85) why.push('팔이 몸 꼭대기까지 들림');
      if (r.low > 3) why.push(`바닥에서 ${r.low.toFixed(1)}cm 뜸`);
      if (r.out > r.total * 0.002) why.push(`벽 밖 칸 ${r.out}`);
      return say(why, `${j[1]} 씨${j[3]} 숨은 문어 팔 ${r.a1.toFixed(1)}cm · 몸 ${r.body.toFixed(1)}cm · 벽 밖 ${r.out}`);
    }
    if (j[0] === 'closed') { const r = await p.evaluate(closed, j); return say(r.worst > r.total * 0.005 ? ['파고듦'] : [], `${j[1]} 씨${j[3]} 닫힌 통발(${j[2].split(',').length}마리) 벽 · 입구 · 미끼통에 파고든 칸 최대 ${r.worst}/${r.total}`); }
    const r = await p.evaluate(tray, j);
    for (const c of r.crabs) {
      const why = [];
      // 붐비는 바구니에서 다른 몸에 밀린 몇 박자는 봐준다(5%)
      const few = c.beats * 0.05;
      if (c.twist > 75) why.push('집게 비틀림'); if (c.behind > few) why.push(`집게가 몸 뒤로 ${c.behind}`); if (c.cross > few) why.push(`집게가 가운데를 넘음 ${c.cross}`);
      if (c.legX > few) why.push(`다리 겹침 ${c.legX}`); if (c.slip > 3.5) why.push('디딘 발 끌림');
      say(why, `${j[1]} 씨${j[3]} ${c.id} 집게 ${c.twist.toFixed(0)}° · 뒤로 ${c.behind} · 가운데 ${c.cross} · 다리 겹침 ${c.legX} · 발 끌림 ${c.slip.toFixed(1)}cm`);
    }
    for (const e of r.eels) say(e.back > Math.max(5, e.fwd * 0.15) ? ['꼬리 쪽으로 기어감'] : e.fwd < 8 ? ['한자리에서 맴돎'] : [], `${j[1]} 씨${j[3]} ${e.id} 머리 쪽 ${e.fwd.toFixed(0)}cm · 꼬리 쪽 ${e.back.toFixed(0)}cm`);
  }, { onError: () => bad++ });
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
