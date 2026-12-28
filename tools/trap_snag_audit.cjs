#!/usr/bin/env node
/**
 * 통발 쏟기 점검(409(10)) — 걸림 · 엉킴 · 문에서 끼임을 거쳐도 끝내 모두 빠져나오는지 숫자로 잰다. 약 50초(씨 하나).
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/trap_snag_audit.cjs [통발,통발|all] [씨,씨]
 *
 * 통발 갈래마다 쏟고 흔들어 아래를 본다. 생물 목록은 `docs/mockups/trap_voxel_preview.html`의 표 `C` 이름이다.
 *  - 다 나왔나 · 몇 번 흔들었나(20번 아래) · 바구니에서 멈췄나
 *  - 고리로 이어진 짝(엉킨 다리 · 문 집게)이 잇달아 나왔나(1.2초 안 — 앞의 것이 문에 매달린 채 뒤의 것이 끼어 있는 몫까지 · 그 사이 서로 놓았으면 놓은 때까지만 센다)
 *  - 바구니 벽 밖으로 나간 칸(1% 아래)
 * 어긋난 것이 있으면 끝날 때 종료 코드 1. 쏟기는 난수가 있으니 고치기 전 · 뒤를 같은 씨로 견준다.
 */
const { runJobs } = require('./lib_trap_page.cjs');
const CASES = {
  crab: 'crabM,crabM,crabF,dol,dol,octo', drum: 'crabM,crabF,crabM,dol,octo,turbo', spring: 'dol,crabM,shrimp,nakji,goby', shrimp: 'shrimp,shrimp,shrimp,slater',
  fish: 'woo,nor,ssom,gam', cuttle: 'cuttle,cuttle,dol', eel: 'conger,hag,pike,dol', pot: 'octo', pvc: 'nakji',
};
/** 페이지 안에서 — 통발 하나를 쏟는다 */
function pour([trap, list, seed]) {
  const { C, artOf, THREE, createTrapPeek, blank } = window.__K, dt = 1 / 30;
  let s = seed * 7919; const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const items = list.split(',').map((k, i) => { const r = C[k]; return { id: k + i, kind: r[5], top: blank(), under: blank(), lenM: r[3] / 100, hold: r[6], escapeSec: 0, knot: null, vox: { id: r[1], isFish: !!r[2], sizeCm: r[3], artKey: r[4], sex: r[8], berried: !!r[9] } }; });
  const api = createTrapPeek({ THREE, w: 160, h: 100, trap, items, artOf, rng }), left = {}, held = {}, key = (t) => t.kind + t.a + t.b; let sim = 0, hung = 0, tied = [];
  const real = performance.now; performance.now = () => sim * 1000;   // 흔들림은 시계를 본다 — 게임 시간으로
  const run = (sec) => { for (let t = 0; t < sec; t += dt) { sim += dt; api.render(dt); const q = api.snags(); hung = Math.max(hung, q.pins.filter((p) => p.pins && p.hung).length); for (const t of q.ties) held[key(t)] = sim; for (const id of q.out) left[id] ??= sim; } };
  run(0.3); tied = api.snags().ties; api.pour(); run(1.6);
  let n = 0; while (api.clingersLeft() && n < 40) { api.shake(0.18, n % 3 ? 'lateral' : 'tap'); run(0.35); n++; }
  run(3);
  const o = api.outsideStats(), res = { n, phase: api.phase, out: api.snags().out.length, all: items.length, hung, ties: tied.map((t) => { const a = left[t.a] ?? 99, b = left[t.b] ?? 99; return [t.kind, +Math.max(0, Math.min(Math.max(a, b), held[key(t)] ?? 0) - Math.min(a, b)).toFixed(2)]; }), cells: o.out, total: o.total };
  performance.now = real; api.dispose(); return res;
}

(async () => {
  const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : null, seeds = (process.argv[3] ?? '1').split(',').map(Number);
  let bad = 0;
  const jobs = Object.entries(CASES).filter(([k]) => !only || only.includes(k)).flatMap(([k, list]) => seeds.map((seed) => [k, list, seed]));
  await runJobs(jobs, async (p, j) => {
    const r = await p.evaluate(pour, j), why = [];
    if (r.out < r.all) why.push(`${r.all - r.out}마리가 안 나옴`);
    if (r.n > 20) why.push(`흔든 수 ${r.n}`);
    if (r.phase !== 'tray') why.push('쏟기가 안 끝남');
    if (r.cells > r.total * 0.01) why.push(`벽 밖 칸 ${r.cells}/${r.total}`);
    for (const [k, d] of r.ties) if (d > 1.2) why.push(`${k === 'claw' ? '집게' : '다리'} 짝이 ${d}초 따로 떨어짐`);
    if (why.length) bad++;
    console.log(`${why.length ? '어긋남' : 'ok'} ${j[0]} 씨${j[2]} 흔듦 ${r.n} · 걸린 것 ${r.hung} · 짝 ${r.ties.map(([k, d]) => `${k}(${d}초)`).join(' ') || '없음'} · 벽 밖 ${r.cells}${why.length ? ' ← ' + why.join(' · ') : ''}`);
  }, { onError: () => bad++ });
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
