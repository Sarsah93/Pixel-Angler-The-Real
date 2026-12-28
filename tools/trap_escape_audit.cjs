#!/usr/bin/env node
/**
 * 바구니에서 자세 고치기 · 빠져나가기 점검(409(14)) — 사용자 지시 「몸과 다리를 알아서 틀도록 · 스스로 정돈하는 느낌」 ·
 * 「점프해서 담을 넘는 것 같은 동작 … 그러지 말고 … 올라타서 넘어가듯 … 생선은 꼬리로 바닥을 내리치면서 얻어진 무작위성 튀어오름」. 약 60초.
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/trap_escape_audit.cjs [씨,씨]
 *
 *  - 문어 정돈: 쏟아져 닿은 뒤 4초 안에 몸이 서고(위 0.95) · 빨판이 하늘을 보는 마디 15% 아래 · 팔끝이 한 틀(1/30초)에 15cm 넘게 튀지 않음
 *  - 기어 넘는 몸(문어 · 게 · 장어 · 소라): 끝내 나감 · 넘는 동안 가장 낮은 칸이 디딘 면에서 3cm 넘게 뜨지 않음(점프 아님) · 벽 · 바닥에 5mm 넘게 파고든 칸 8% 아래
 *  - 튀는 몸(물고기 · 새우): 테두리보다 낮은 채 벽을 지나간 적 없음 · 60초에 넘어간 마리 수(참고)
 */
const { runJobs } = require('./lib_trap_page.cjs');
const CLIMB = [['octo', 'pot', 12], ['nakji', 'pvc', 9], ['octo', 'crab', 12], ['crabM', 'crab', 8], ['dol', 'crab', 8], ['jjol', 'crab', 3], ['conger', 'eel', 8], ['hag', 'eel', 8], ['turbo', 'crab', 4]];
const HOP = [['woo', 'crab'], ['goby', 'crab'], ['shrimp', 'shrimp']];

function run([k, trap, sec, seed]) {
  const { C, artOf, THREE, createTrapPeek, blank } = window.__K, dt = 1 / 30, r = C[k], T = { x: 0.46, z: 0.32, rim: 0.06, floor: 0.018 }, W = 0.014, tol = 0.005;
  let s = seed * 7919 + 13; const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; for (let i = 0; i < 5; i++) rng();
  const api = createTrapPeek({ THREE, w: 24, h: 16, trap, items: [{ id: k, kind: r[5], top: blank(), under: blank(), lenM: r[3] / 100, hold: 0, escapeSec: sec, knot: null, vox: { id: r[1], isFish: !!r[2], sizeCm: r[3], artKey: r[4], sex: r[8] } }], artOf, rng });
  const c = api.probe().crit.get(k), M = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), real = performance.now; let sim = 0; performance.now = () => sim * 1000;
  const inn = (m) => Math.abs(v.x) < T.x + m && Math.abs(v.z) < T.z + m, h = () => (inn(0) ? T.floor : inn(W) ? T.rim : 0);
  /** 그려진 칸 — 파고든 몫 · 디딘 면에서 뜬 높이 */
  const look = () => {
    let bad = 0, n = 0, gap = 9; c.node.updateMatrixWorld(true);
    c.node.traverse((o) => { if (!o.isInstancedMesh) return; for (let i = 0; i < o.count; i += 3) { o.getMatrixAt(i, M); v.setFromMatrixPosition(M.premultiply(o.matrixWorld)); n++; gap = Math.min(gap, v.y - h()); const wall = !inn(tol) !== !inn(W - tol) && v.y < T.rim - tol; if (wall || v.y < (inn(W / 2) ? T.floor : 0) - tol) bad++; } });
    return [bad / n, gap];
  };
  const tips = () => (c.vox.armPoints ? c.vox.armRoots.map((_, a) => c.vox.armPoints(a)[14]) : null);
  const R = { land: null, right: null, jump: 0, bad: 0, badAt: 0, air: 0, out: null, ev: null, low: 0 };
  let was = null, wasY = 0, prev = null, i = 0;
  const lim = sec ? sec * 2 + 75 : 62;
  for (; sim < lim && R.ev === null; i++) {
    sim += dt; if (i === 9) api.pour(); if (i > 45 && !c.onTray && !c.free && i % 12 === 0 && api.clingersLeft()) api.shake(0.18, i % 24 ? 'lateral' : 'tap');
    for (const e of api.render(dt)) if (e.type === 'escape') R.ev = sim - R.land;
    if (!c.onTray || R.ev !== null) continue;
    R.land ??= sim; const t = sim - R.land;
    if (tips()) {
      const P = tips(); if (prev) P.forEach((p, a) => { R.jump = Math.max(R.jump, p.distanceTo(prev[a]) * 100); }); prev = P;
      if (R.right === null && i % 3 === 0) { let up = 0, n = 0; for (const root of c.vox.armRoots) for (let g = root; g; g = g.children.find((x) => x.isGroup)) { n++; if (v.set(0, 1, 0).applyQuaternion(g.getWorldQuaternion(q)).y < 0.3) up++; } if (up / n < 0.15 && v.set(0, 1, 0).applyQuaternion(c.vox.body.getWorldQuaternion(q)).y > 0.95) R.right = t; }
    }
    if (c.out) R.out ??= t;
    if (sec && c.out && i % 3 === 0) { const [b, g] = look(); if (b > R.bad) { R.bad = b; R.badAt = t; } R.air = Math.max(R.air, g); }
    if (!sec) { const mid = c.flop ? c.flop.points()[c.flop.points().length >> 1] : c.node.position, now = Math.abs(mid.x) < T.x && Math.abs(mid.z) < T.z; if (was !== null && was !== now && Math.max(mid.y, wasY) < T.rim - 0.005) R.low++; was = now; wasY = mid.y; }
  }
  performance.now = real; api.dispose(); return R;
}

(async () => {
  const seeds = (process.argv[2] ?? '1').split(',').map(Number); let bad = 0; const hops = {};
  const jobs = seeds.flatMap((s) => [...CLIMB.map((j) => [...j, s]), ...HOP.flatMap(([k, t]) => [0, 1, 2].map((n) => [k, t, 0, s * 10 + n]))]).sort((a, b) => (b[0] === 'turbo') - (a[0] === 'turbo'));
  await runJobs(jobs, async (p, j) => {
    const r = await p.evaluate(run, j), why = [];
    if (!j[2]) { const H = (hops[j[0]] ??= [0, 0]); H[1]++; if (r.out !== null) H[0]++; if (r.low) { bad++; console.log(`어긋남 ${j[0]} 씨${j[3]} 테두리보다 낮은 채 벽을 지남 ${r.low}번`); } return; }
    if (r.right !== null || /octo|nakji/.test(j[0])) { if (!(r.right <= 4)) why.push('4초 안에 바로 앉지 못함'); if (r.jump > 15) why.push('팔끝이 튐'); }
    if (r.ev === null) why.push('못 나감'); if (r.air > 0.03) why.push('공중에 뜸(점프)'); if (r.bad > 0.08) why.push('벽 · 바닥을 뚫음');
    if (why.length) bad++;
    console.log(`${why.length ? '어긋남' : 'ok'} ${j[0]}(${j[1]}) 씨${j[3]}${r.right !== null ? ` 바로 앉음 ${r.right.toFixed(1)}초 · 팔끝 ${r.jump.toFixed(1)}cm` : ''} · 넘기 시작 ${r.out?.toFixed(1)}초 · 나감 ${r.ev?.toFixed(1)}초 · 뜬 높이 ${(r.air * 100).toFixed(1)}cm · 파고듦 ${(r.bad * 100).toFixed(1)}%(${r.badAt.toFixed(1)}초)${why.length ? ' ← ' + why.join(' · ') : ''}`);
  }, { pages: 4, onError: () => bad++ });
  for (const [k, [a, b]] of Object.entries(hops)) console.log(`참고 ${k} — 60초에 ${b}마리 가운데 ${a}마리가 튀어 넘음`);
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
