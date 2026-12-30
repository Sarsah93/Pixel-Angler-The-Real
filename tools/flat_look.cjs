/**
 * @file flat_look.cjs
 * @description 납작 생선 손질 3D 모형을 찍어 본다(손 · 칼 없이 몸만). 장면 이름마다 한 장.
 *   node tools/flat_look.cjs <저장할 폴더> [장면,장면 …]      장면 = 아래 SHOTS의 이름. 없으면 전부
 */
const fs = require('fs'), path = require('path'), os = require('os'), { ROOT, THREE_JS, launch, esbuild } = require('./lib_browser.cjs');
const SHOTS = {
  eyed: ['gwangeo', () => {}, [0, 46, 26], [0, 0, 0]],
  blind: ['gwangeo', (b) => { b.S.turn = 1; }, [0, 46, 26], [0, 0, 0]],
  low: ['gwangeo', () => {}, [-34, 13, 26], [-4, 0, 0]],
  face: ['gwangeo', () => {}, [-22, 17, 17], [-14, 1, -1]],
  dodari: ['dodari', () => {}, [0, 32, 18], [0, 0, 0]],
  dodariFace: ['dodari', () => {}, [-15, 11, 11], [-9, 1, 0]],
  seam: ['gwangeo', () => {}, [-8, 14, 8], [-9, 1, -2], 30],
  head: ['gwangeo', (b) => { Object.assign(b.S.head, { x: -7 }); b.S.fold = 1; }, [16, 26, 30], [-7, 0, 1]],
  peel: ['gwangeo', (b) => { b.show(/^head|^pe|H$/, false); b.S.turn = 1; const q = b.S.q.BV; q.front = (u) => 0.42 + 0.35 * u; q.lift = 1.15; }, [4, 30, 34], [2, 1, 0]],
  peel2: ['gwangeo', (b) => { b.show(/^head|^pe|H$/, false); const q = b.S.q.EV; q.front = (u) => 0.12 + 0.12 * u; q.lift = 1.35; b.show(/^ED/, false); }, [6, 30, 34], [2, 1, 0]],
  frame: ['gwangeo', (b) => { b.show(/^head|^pe|H$|^[EB][DV]/, false); }, [0, 46, 26], [0, 0, 0]],
  pieces: ['gwangeo', (b) => { b.show(/^head|^pe|H$|^frame|^dorsal|^anal|^caudal/, false); const P = { ED: [-15, -8.5], EV: [15, -8.5], BD: [-15, 8.5], BV: [15, 8.5] }; for (const k in P) { b.S.q[k].free = { x: P[k][0], z: P[k][1] }; b.S.q[k].split = k[0] === 'E' ? 1.6 : 0; } }, [0, 58, 30], [0, 0, 0]],
  flesh: ['gwangeo', (b) => { b.show(/^head|^pe|H$|^frame|^dorsal|^anal|^caudal|^E|^BV/, false); b.S.q.BD.free = { x: 0, z: 0 }; }, [-8, 17, 15], [-3, 0, 0]],
};
(async () => {
  const [out, list] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true }); const js = path.join(os.tmpdir(), `flat_${process.pid}.js`);
  await esbuild().build({ entryPoints: [path.join(ROOT, 'packages/client-pc/src/fp3d/butcher3d/flat/flatView.mjs')], bundle: true, format: 'iife', globalName: 'FLATVIEW', outfile: js, target: 'es2020', logLevel: 'warning' });
  const names = list ? list.split(',') : Object.keys(SHOTS), b = await launch();
  await Promise.all([0, 1, 2, 3].map(async (n) => { for (const name of names.filter((_, i) => i % 4 === n)) {
    const [fish, set, p, t, fov] = SHOTS[name], pg = await b.newPage({ viewport: { width: 1100, height: 680 } }); pg.on('pageerror', (e) => console.log('오류', name, String(e))); pg.on('console', (m) => { if (m.type() === 'error') console.log('콘솔', name, m.text().slice(0, 900)); });
    await pg.setContent('<body style="margin:0"><canvas id=c style="width:1100px;height:680px"></canvas>'); await pg.addScriptTag({ path: THREE_JS }); await pg.addScriptTag({ path: js });
    await pg.evaluate(([fish, set, p, t, fov]) => { const V = FLATVIEW.createFlatView({ THREE, canvas: document.getElementById('c'), fish }); (0, eval)(`(${set})`)(V.body); V.body.sync(); V.look(p, t, fov); V.render(); }, [fish, String(set), p, t, fov]);
    await pg.screenshot({ path: path.join(out, `${name}.png`) }); console.log('→', name); await pg.close();
  } })); await b.close(); fs.unlinkSync(js);
})();
