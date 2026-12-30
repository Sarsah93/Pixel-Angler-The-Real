/**
 * @file flat_look.cjs
 * @description 납작 생선 손질 3D를 눈으로 보는 도구 — 단계의 시범을 돌리며 고른 시각마다 찍어 한 장으로 모은다(위 = 게임 화면 · 아래 = 옆에서).
 *   node tools/flat_look.cjs <저장할 폴더> <단계,단계 …> [장수 6]     단계 = flatButcher의 STAGES id. 뒤에 #2를 붙이면 둘째 살
 *   생선은 FISH=dodari로 바꾼다(없으면 광어). MODE=on이면 그 단계 끝에서 다음으로 이어지는 4초
 */
const fs = require('fs'), path = require('path'), os = require('os'), { ROOT, THREE_JS, launch, esbuild } = require('./lib_browser.cjs');
const [out, list, count] = process.argv.slice(2), FISH = process.env.FISH ?? 'gwangeo', ON = process.env.MODE === 'on', N = +(count ?? 6), js = path.join(os.tmpdir(), `flat_${process.pid}.js`); fs.mkdirSync(out, { recursive: true });
async function run(ids) {
  const b = await launch(), p = await b.newPage({ viewport: { width: 640, height: 380 } }); p.on('pageerror', (e) => console.log('오류', String(e).slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error') console.log('콘솔', m.text().slice(0, 900)); });
  await p.setContent('<body style="margin:0"><canvas id=c style="width:640px;height:380px"></canvas>'); await p.addScriptTag({ path: THREE_JS }); await p.addScriptTag({ path: js });
  await p.evaluate((fish) => { window.E = FLATB.createFlatButcher({ THREE, canvas: document.getElementById('c'), pixelRatio: 1, fish }); E.ghost(false); window.D = E.dev; window.start = (id) => { const [a, n] = id.split('#'); E.jump(a, n ? n - 1 : 0); for (let i = 0; i < 20; i++) D.step(1 / 60); window.n0 = D.X.i; D.X.demo = { t: 0, all: true, run: true, stage: n0 }; };
    window.side = () => { const c = D.cam, s = [c.position.clone(), c.quaternion.clone(), c.fov]; c.position.set(-30, 26, 50); c.lookAt(1, 3, 2); c.fov = 40; c.updateProjectionMatrix(); D.render(); c.position.copy(s[0]); c.quaternion.copy(s[1]); c.fov = s[2]; c.updateProjectionMatrix(); }; }, FISH);
  for (const id of ids) {
    const T = await p.evaluate((id) => { start(id); let f = 0; for (; f < 2400 && D.X.i === n0; f++) D.step(1 / 60); return f; }, id), a = [], c = []; if (T >= 2400) console.log(id, '안 끝남'); await p.evaluate(([id, n]) => { start(id); for (let i = 0; i < n; i++) D.step(1 / 60); }, [id, ON ? T - 6 : 0]); let at = 0;
    for (let k = 0; k < N; k++) { const w = Math.floor((ON ? 246 : T - 3) * (k + 0.6) / N); await p.evaluate((n) => { for (let i = 0; i < n; i++) D.step(1 / 60); D.render(); }, w - at); at = w; a.push(await p.screenshot()); if (!ON) { await p.evaluate(() => side()); c.push(await p.screenshot()); } }
    const s = await b.newPage({ viewport: { width: N * 424, height: 300 } }); await s.setContent(`<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(${ON ? 4 : N},420px);gap:4px">${[...a, ...c].map((q) => `<img style="width:420px" src="data:image/png;base64,${q.toString('base64')}">`).join('')}</body>`); await s.screenshot({ path: path.join(out, `${id.replace('#', '_')}${ON ? '_on' : ''}.png`), fullPage: true }); await s.close(); console.log('→', id, (T / 60).toFixed(1) + '초');
  } await b.close();
}
(async () => { await esbuild().build({ entryPoints: [path.join(ROOT, 'packages/client-pc/src/fp3d/butcher3d/flat/flatButcher.mjs')], bundle: true, format: 'iife', globalName: 'FLATB', outfile: js, target: 'es2020', logLevel: 'warning' }); const ids = list.split(','); await Promise.all([0, 1, 2, 3].map((k) => ids.filter((_, i) => i % 4 === k)).filter((l) => l.length).map(run)); fs.unlinkSync(js); })();
