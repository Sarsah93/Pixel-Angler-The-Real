#!/usr/bin/env node
/**
 * 바닷속 통발 점검(410(4)) — 통발 열 가지를 바다 밑에 놓고 30초 돌린다. 세 쪽을 나란히 열어 약 1분.
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/trap_sea_audit.cjs [통발 모양|-] [난수 씨] [그림 폴더]
 *
 *  - 뚫기: 헤엄치는 몸의 칸이 통발 벽 · 입구 그물 · 바닥 밖으로 나간 깊이. 2cm 넘거나, 1cm 넘게 나간 때가 1초를 넘으면 어긋남
 *  - 겹침: 물고기 등뼈가 게 · 문어 · 장어 몸통 공에 든 깊이 — 공은 몸보다 조금 커서 스치는 것은 봐준다(2.5cm 넘게 1초)
 *  - 넙치: 바닥에 눕는 때와 5cm 넘게 떠서 헤엄치는 때가 둘 다 있다 · 꼬리가 위아래로 몸길이의 10% 넘게 물결친다
 *  - 걷어 올리기: 3초 안에 물 밖으로 나온다
 * 그림 폴더를 주면 통발마다 네 장을 찍는다.
 */
const fs = require('fs'), path = require('path');
const { runJobs } = require('./lib_trap_page.cjs');

function measure([i, seed, shots]) {
  const { C, artOf, THREE: T, createTrapPeek, blank, TRAPS, BENTHIC } = window.__K, [name, shape, list] = TRAPS[i], dt = 1 / 12;
  let s = 7919 * seed; const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const items = list.map((k, q) => { const r = C[k]; return { id: k + q, kind: r[5], top: blank(), under: blank(), lenM: r[3] / 100, hold: 1, benthic: BENTHIC.has(k), flat: r[1] === 'flatfish', vox: { id: r[1], isFish: !!r[2], sizeCm: r[3], sex: r[8], berried: !!r[9], artKey: r[4] } }; });
  const api = createTrapPeek({ THREE: T, w: 300, h: 176, trap: shape, sinker: ['crab', 'cuttle', 'pot', 'pvc'].includes(shape) ? null : 'stone', items, artOf, rng, sea: true });
  const { crit, space } = api.probe(), M = new T.Matrix4(), v = new T.Vector3(), pics = [], ms = [];
  const swims = [...crit.values()].filter((c) => c.swims), out = swims.map((c) => ({ k: c.it.id, deep: 0, long: 0, inBody: 0, hi: 0, bed: 0, aloft: 0, wag: 0, flat: !!c.it.flat }));
  for (let n = 0; n < 360; n++) {
    if (n % 90 === 89) swims.forEach((c) => { c.startle = 0.8; });
    const t0 = performance.now(); api.render(dt); ms.push(performance.now() - t0);
    if (shots && n % 60 === 30 && pics.length < 4) pics.push(api.canvas.toDataURL());
    if (n % 2) continue;
    const others = [...crit.values()].filter((c) => !c.swims && c.rig).flatMap((c) => c.rig.bodyWorld([]));
    swims.forEach((c, q) => {
      const r = out[q]; let now = 0, at = null; c.node.updateMatrixWorld(true);
      c.node.traverse((m) => { if (m.isInstancedMesh) for (let k = 0; k < m.count; k += 3) { m.getMatrixAt(k, M); v.setFromMatrixPosition(M.premultiply(m.matrixWorld)); const d = -space.sdf(v.x, v.y, v.z, false) * 100; if (d > now) { now = d; at = v.toArray(); } } });
      if (now > r.deep) { r.deep = now; r.at = at.map((x) => x.toFixed(2)).join(',') + ' ' + (n / 12).toFixed(1) + '초'; } if (now > 1) r.long++;
      let b = 0; for (const p of c.pts ?? []) for (const o of others) b = Math.max(b, (o.r - p.distanceTo(o.p)) * 100); if (b > 2.5) r.inBody++; r.bump = Math.max(r.bump ?? 0, b);
      if (c.it.flat) { if (c.low) r.bed++; if (c.node.position.y > 0.05) r.aloft++; const Y = c.pts.map((p) => p.y), a = Y[0], z = Y[Y.length - 1], mid = Y[Y.length >> 1]; r.wag = Math.max(r.wag, Math.abs(mid - (a + z) / 2) / c.len); }
    });
  }
  api.haul(); let up = 0; for (let n = 0; n < 60 && !up; n++) if (api.render(dt).some((e) => e.type === 'hauled')) up = (n + 1) / 12;
  ms.sort((a, b) => a - b); api.dispose(); return { name, shape, out, pics, up, p50: ms[180], p95: ms[342] };
}

(async () => {
  const [only = '-', seed = '1', dir] = process.argv.slice(2), shapes = ['crab', 'crab', 'drum', 'spring', 'shrimp', 'eel', 'fish', 'pot', 'pvc', 'cuttle'];
  const jobs = shapes.map((_, i) => i).filter((i) => only === '-' || shapes[i] === only).map((i) => [i]); let bad = 0;
  await runJobs(jobs, async (p, [i]) => {
    const r = await p.evaluate(measure, [i, +seed, !!dir]);
    if (dir) { fs.mkdirSync(dir, { recursive: true }); r.pics.forEach((d, q) => fs.writeFileSync(path.join(dir, `${i}_${r.shape}_${q}.png`), Buffer.from(d.split(',')[1], 'base64'))); }
    const rows = r.out.map((o) => {
      const why = []; if (o.deep > 2 || o.long > 6) why.push('통발을 뚫음'); if (o.inBody > 6) why.push('다른 몸과 겹침');
      if (o.flat && !(o.bed > 10 && o.aloft > 10)) why.push('눕기와 헤엄이 둘 다 있어야 함'); if (o.flat && o.wag < 0.05) why.push('물결이 약함');
      if (why.length) bad++;
      return `  ${why.length ? '어긋남' : 'ok'} ${o.k} 밖으로 ${o.deep.toFixed(1)}cm(1cm 넘은 때 ${(o.long / 6).toFixed(1)}초 · ${o.at ?? ''}) · 다른 몸에 ${(o.bump ?? 0).toFixed(1)}cm(2.5cm 넘은 때 ${(o.inBody / 6).toFixed(1)}초)${o.flat ? ` · 누움 ${(o.bed / 6).toFixed(0)}초 · 뜸 ${(o.aloft / 6).toFixed(0)}초 · 휨 ${(o.wag * 100).toFixed(0)}%` : ''}${why.length ? ' ← ' + why.join(' · ') : ''}`;
    });
    if (!r.up) bad++;
    console.log([`${r.name} — 걷어 올리기 ${r.up ? r.up.toFixed(1) + '초' : '끝나지 않음 ← 어긋남'} · 한 틀 ${r.p50.toFixed(0)} / ${r.p95.toFixed(0)}ms`, ...rows].join('\n'));
  }, { onError: () => bad++ });
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음'); process.exit(bad ? 1 : 0);
})();
