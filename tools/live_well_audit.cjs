#!/usr/bin/env node
/**
 * 살림 창 점검(410(3)) — 사용자 리포트 「넙치가 바닥을 뚫고 · 입 뻐끔뻐끔 안 하는데 · 뿔소라 눌렀을 때 너무 크게」를 숫자로 지킨다. 약 40초.
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/live_well_audit.cjs [생물|-] [난수 씨]
 *
 *  - 뚫기: 30초 동안(5초마다 놀래킨다) 몸 칸이 통 바닥 · 벽 밖으로 나간 깊이(2cm 아래이고, 1cm 넘게 나간 때가 30초에 1초 아래 — 놀라 벽을 치는 순간만. 눕힌 그물 통발은 그물이 처지니 깊이만 · 놀란 문어의 무른 팔은 2.5cm)
 *    보관 수조(412)는 「왼쪽|오른쪽」 — 칸막이 너머도 밖이다
 *  - 숨: 아래턱이 벌어졌다 닫히는가(10초에 4번 넘게) · 가슴지느러미가 젓는 각(25° 넘게)
 *  - 집어 든 크기: 화면에서 차지하는 몫(가로 · 세로 가운데 큰 쪽 25 ~ 95%)
 * 고치기 전 코드와 견주려면 `FP3D_SRC=<옛 폴더>`.
 */
const { runJobs } = require('./lib_trap_page.cjs');

function live([kind, form, list, seed]) {
  const { C, artOf, THREE: T, createLiveWell3d, createLiveWell, TRAITS, spec } = window.__K, dt = 1 / 12;
  let s = 7919 * seed; const real = Math.random; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const sim = createLiveWell(kind === 'tank' ? 'net' : kind, { seaC: 18, airC: 21, sun: 0, waveM: 0.3 }); sim.S.bubbler = true; sim.S.depth = 1;
  const eng = createLiveWell3d({ THREE: T, w: 320, h: 220, kind, form, artOf, traitsOf: (id) => TRAITS[id] });
  const pens = list.split('|').map((l) => l.split(',')), ks = pens.flat(), fs = ks.map((k) => sim.add(C[k].id, { kind: C[k].kind, cm: C[k].cm, g: C[k].g, vigor: 90 }));
  fs.forEach((f, i) => { f.side = i < pens[0].length ? 0 : 1; eng.add(f, spec(ks[i])); });
  const M = new T.Matrix4(), v = new T.Vector3(), out = fs.map((f, i) => ({ k: ks[i], deep: 0, long: 0, gulps: 0, fin: [9, -9] })), jaw = [];
  const cells = (c, fn) => { c.node.updateMatrixWorld(true); c.node.traverse((m) => { if (m.isInstancedMesh) for (let i = 0; i < m.count; i += 3) { m.getMatrixAt(i, M); fn(v.setFromMatrixPosition(M.premultiply(m.matrixWorld))); } }); };
  for (let t = 0; t < 30; t += dt) {
    if (Math.floor(t / 5) !== Math.floor((t - dt) / 5)) for (const c of eng.crit.values()) { c.startle = 0.8; c.vox.cStart?.(1); }
    eng.render(dt, sim.S);
    fs.forEach((f, i) => {
      const c = eng.crit.get(f.uid), r = out[i]; if (!c) return;
      if (t > 1 && Math.round(t * 12) % 3 === 0) { let now = 0; cells(c, (p) => { const d = -Math.min((c.pen?.SP ?? eng.SP).sdf(p.x, Math.max(p.y, 0.003), p.z), p.y) * 100; now = Math.max(now, d); (r.by ??= {})[Math.floor(t / 5)] = Math.max(r.by[Math.floor(t / 5)] ?? 0, +d.toFixed(1)); if (d > r.deep) { r.deep = d; r.at = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${t.toFixed(1)}초`; } }); if (now > 1) r.long++; }
      const b = c.vox.breathing?.(); if (b) { if (b.jaw > 0.12 && !(jaw[i] > 0.12)) r.gulps++; jaw[i] = b.jaw; if (t % 5 > 2.5) { r.fin[0] = Math.min(r.fin[0], b.fin); r.fin[1] = Math.max(r.fin[1], b.fin); } }
    });
  }
  fs.forEach((f, i) => { const c = eng.crit.get(f.uid); if (!c) return; eng.hold(f.uid); eng.render(dt, sim.S); eng.render(dt, sim.S); let x = 0, y = 0; cells(c, (p) => { p.project(eng.holdCam); x = Math.max(x, Math.abs(p.x)); y = Math.max(y, Math.abs(p.y)); }); out[i].share = Math.max(x, y); eng.putBack(); });
  Math.random = real; eng.dispose(); return out;
}

(async () => {
  const only = process.argv[2] === '-' ? '' : process.argv[2], seed = +(process.argv[3] || 1), jobs = [['bakkan', undefined, 'flat,crab,turbo'], ['bakkan', undefined, 'gam,woo,file'], ['bakkan', undefined, 'aji,nor,octo'], ['net', undefined, 'flat,gam,cut'], ['net', 'float', 'woo,file,aji'], ['trap', undefined, 'flat,nor,eel'], ['trap', 'hang', 'gam,flat,turbo'], ['tank', undefined, 'gam,woo,flat|crab,octo,turbo'], ['tank', undefined, 'eel,nor|flat,file,aji']].filter((j) => !only || j[2].includes(only)); let bad = 0;
  await runJobs(jobs, async (p, j) => {
    for (const r of await p.evaluate(live, [...Object.assign(Array(3), j), seed])) {
      const why = [], fish = ['gam', 'woo', 'file', 'aji', 'nor', 'flat'].includes(r.k);
      if (r.deep > (r.k === 'octo' ? 2.5 : 2) || (r.long > 4 && r.k !== 'octo' && !(j[0] === 'trap' && !j[1]))) why.push('통을 뚫음'); if (fish && r.gulps < 12) why.push('입을 뻐끔거리지 않음'); if (fish && r.k !== 'flat' && !((r.fin[1] - r.fin[0]) * 57.3 > 25)) why.push('가슴지느러미가 젓지 않음');
      if (!(r.share > 0.25 && r.share < 0.95)) why.push('집어 든 크기');
      if (why.length) bad++;
      console.log(`${why.length ? '어긋남' : 'ok'} ${j[0]}${j[1] ? '(' + j[1] + ')' : ''} ${r.k} 밖으로 ${r.deep.toFixed(1)}cm(${r.at ?? ''} ${JSON.stringify(Object.values(r.by ?? {}))}) · 숨 ${r.gulps}번 · 지느러미 ${fish ? ((r.fin[1] - r.fin[0]) * 57.3).toFixed(0) : '-'}° · 든 크기 ${(r.share * 100).toFixed(0)}%${why.length ? ' ← ' + why.join(' · ') : ''}`);
    }
  }, { page: 'live', onError: () => bad++ });
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
