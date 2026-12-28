#!/usr/bin/env node
/**
 * @file crawl_audit.cjs
 * @description 410(5) — 살림 창 바닥을 걷는 것(게 · 문어 · 소라)이 제자리에서 도는가. 사용자 리포트 「게는 왜 제자리에서 빙글빙글 돌기만 하는 지?」
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/crawl_audit.cjs [난수 씨]     (약 15초)
 *
 *  60초 동안 간 거리 · 몸이 돈 각 · 서 있으면서 돈 각 · 돈 자리의 넓이를 잰다. 빙글빙글 = 서서 도는 각이 60° 넘거나, 게가 간 거리 10cm마다 반 바퀴 넘게 돈다.
 *  고치기 전 코드와 견주려면 `FP3D_SRC=<옛 폴더>`.
 */
'use strict';
const { runJobs } = require('./lib_trap_page.cjs');

function live([kind, form, list, seed]) {
  const { C, artOf, THREE: T, createLiveWell3d, createLiveWell, TRAITS, spec } = window.__K, dt = 1 / 12;
  let s = 7919 * seed; const real = Math.random; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const sim = createLiveWell(kind, { seaC: 18, airC: 21, sun: 0, waveM: 0.3 }); sim.S.bubbler = true; sim.S.depth = 1;
  const eng = createLiveWell3d({ THREE: T, w: 320, h: 220, kind, form, artOf, traitsOf: (id) => TRAITS[id] });
  const ks = list.split(','), fs = ks.map((k) => sim.add(C[k].id, { kind: C[k].kind, cm: C[k].cm, g: C[k].g, vigor: 90 }));
  fs.forEach((f, i) => eng.add(f, spec(ks[i])));
  const out = fs.map((f, i) => ({ k: ks[i], way: 0, turn: 0, still: 0, x: [9, -9], z: [9, -9], steep: 0 })), was = {};
  for (let t = 0; t < 60; t += dt) {
    eng.tick(dt, sim.S);
    fs.forEach((f, i) => {
      const c = eng.crit.get(f.uid), r = out[i], p = c.node.position, o = was[f.uid];
      if (o) {
        const w = Math.hypot(p.x - o.x, p.z - o.z) * 100, a = Math.abs(Math.atan2(Math.sin(c.h - o.h), Math.cos(c.h - o.h)));
        r.way += w; r.turn += a; if (w < 0.004) r.still += a; r.steep = Math.max(r.steep, a / dt);
      }
      was[f.uid] = { x: p.x, z: p.z, h: c.h }; r.x = [Math.min(r.x[0], p.x), Math.max(r.x[1], p.x)]; r.z = [Math.min(r.z[0], p.z), Math.max(r.z[1], p.z)];
    });
  }
  Math.random = real; eng.dispose(); return out;
}

(async () => {
  let bad = 0; const seed = +(process.argv[2] || 1), D = 57.3;
  await runJobs([['bakkan', undefined, 'crab'], ['bakkan', undefined, 'crab,turbo'], ['bakkan', undefined, 'flat,crab,turbo'], ['bakkan', undefined, 'octo'], ['net', undefined, 'crab,crab'], ['trap', 'hang', 'crab'], ['trap', undefined, 'crab']], async (page, j) => {
    for (const r of await page.evaluate(live, [...Object.assign(Array(3), j), seed])) {
      if (r.k === 'flat') continue;
      const spin = r.still * D > 60 || (r.k === 'crab' && r.turn * D > 180 * Math.max(1, r.way / 10));
      if (spin) bad++;
      console.log(`${spin ? '어긋남' : 'ok'} ${j[0]}${j[1] ? `(${j[1]})` : ''} ${j[2]} — ${r.k} 간 거리 ${r.way.toFixed(0)}cm · 돈 각 ${(r.turn * D).toFixed(0)}° · 서서 돈 각 ${(r.still * D).toFixed(0)}° · 다닌 넓이 ${((r.x[1] - r.x[0]) * 100).toFixed(0)}×${((r.z[1] - r.z[0]) * 100).toFixed(0)}cm`);
    }
  }, { page: 'live', pages: 3, onError: () => bad++ });
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
