/**
 * @file butcher_look.cjs
 * @description 415(12) 손질 3D를 눈으로 보는 도구 — 단계를 돌리며 고른 시각마다 찍어 한 장으로 모은다. 숫자 점검(butcher_hand_audit)이 못 잡는 모양을 본다.
 *   node tools/butcher_look.cjs <저장할 폴더> stage side,slice#2 [장수 8]   시범을 돌려 처음부터 끝까지(위 = 게임 화면 · 아래 = 옆에서 보는 눈)
 *   node tools/butcher_look.cjs <저장할 폴더> on head1,side [장수 12]        그 단계 끝에서 다음 단계로 이어지는 4초
 *   node tools/butcher_look.cjs <저장할 폴더> page                            시안 페이지를 진짜 마우스로(넓은 화면 · 휴대폰)
 * 단계 이름 뒤의 #2 = 둘째 장. 먼저 node tools/bundle_butcher3d.mjs로 묶는다.
 */
const fs = require('fs'), path = require('path'), { ROOT, THREE_JS, launch, url } = require('./lib_browser.cjs');
const [out, mode, list = '', count] = process.argv.slice(2); if (!out || !mode) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(1); } fs.mkdirSync(out, { recursive: true });
const BUNDLE = path.join(ROOT, 'docs/mockups/butchery3d/butcher3d.js'), PAGE = path.join(ROOT, 'docs/mockups/butchery3d_preview.html');
async function sheet(b, shots, cols, file) { const p = await b.newPage({ viewport: { width: cols * 424, height: 300 } }); await p.setContent(`<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(${cols},420px);gap:4px">${shots.map((s) => `<img style="width:420px" src="data:image/png;base64,${s.toString('base64')}">`).join('')}</body>`); await p.screenshot({ path: path.join(out, file), fullPage: true }); await p.close(); console.log('→', path.join(out, file)); }
async function engine(ids) {
  const b = await launch(), p = await b.newPage({ viewport: { width: 640, height: 380 } }); p.on('pageerror', (e) => console.log('오류', String(e)));
  await p.setContent('<body style="margin:0"><canvas id=c style="width:640px;height:380px"></canvas>'); await p.addScriptTag({ path: THREE_JS }); await p.addScriptTag({ path: BUNDLE });
  await p.evaluate(() => { window.E = BUTCHER3D.createButcher3d({ THREE, canvas: document.getElementById('c'), pixelRatio: 1 }); E.ghost(false); window.D = E.dev;
    window.start = (id) => { E.jump(id.replace('#2', ''), id.endsWith('#2')); for (let i = 0; i < 20; i++) D.step(1 / 60); window.n0 = D.X.i; D.X.demo = { t: 0, all: true, run: true, stage: n0 }; };
    window.side = () => { const c = D.cam, s = [c.position.clone(), c.quaternion.clone(), c.fov]; c.position.set(-34, 40, 58); c.lookAt(0, 5, 4); c.fov = 44; c.updateProjectionMatrix(); D.render(); c.position.copy(s[0]); c.quaternion.copy(s[1]); c.fov = s[2]; c.updateProjectionMatrix(); }; });
  const N = +(count ?? (mode === 'on' ? 12 : 8)); for (const id of ids) {
    const F = await p.evaluate((id) => { start(id); let f = 0; for (; f < 1500 && D.X.i === n0; f++) D.step(1 / 60); return f; }, id), a = [], c = []; await p.evaluate(([id, n]) => { start(id); for (let i = 0; i < n; i++) D.step(1 / 60); }, [id, mode === 'on' ? F - 6 : 0]); let at = 0;
    for (let k = 0; k < N; k++) { const w = Math.floor((mode === 'on' ? 246 : F - 3) * (k + 0.6) / N); await p.evaluate((n) => { for (let i = 0; i < n; i++) D.step(1 / 60); D.render(); }, w - at); at = w; a.push(await p.screenshot()); if (mode !== 'on') { await p.evaluate(() => side()); c.push(await p.screenshot()); } }
    await sheet(b, mode === 'on' ? a : [...a, ...c], mode === 'on' ? 4 : N, `${mode}_${id.replace('#', '_')}.png`); }
  await b.close();
}
/** 시안 페이지 — 단추 · 마우스 · 카드가 실제로 도는가 */
async function page(name, vp) {
  const b = await launch(), p = await b.newPage({ viewport: vp }), er = []; p.on('pageerror', (e) => er.push(String(e))); const js = (f) => (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }); await p.route('**/three.min.js', js(THREE_JS)); await p.route('**/play/butcher3d.js', js(BUNDLE)); await p.route('**/fonts.googleapis.com/**', (r) => r.abort());
  await p.goto(url(PAGE), { waitUntil: 'commit' }); await p.waitForFunction(() => window.E, null, { timeout: 60000 }); await p.evaluate(() => { E.ratio(0.5); E.mute(true); window.requestAnimationFrame = () => 0; }); /* 그림 카드가 없는 곳에서는 한 장이 0.3초라 시계를 손으로 돌린다 */ const run = (sec) => p.evaluate((n) => { for (let i = 0; i < n; i++) E.dev.step(1 / 60); E.dev.cam.updateMatrixWorld(); }, Math.round(sec * 60)); const M = p.mouse, W = vp.width, H = vp.height, st = () => p.evaluate(() => ({ id: E.dev.stage().id, 진행: +E.dev.progress().toFixed(2), 점: E.dev.act2.A.n })), say = async (...a) => console.log(name, ...a, JSON.stringify(await st())), shot = async (n) => { await p.evaluate(() => E.dev.render()); await p.screenshot({ path: path.join(out, `page_${name}_${n}.png`) }); };
  /** 위에서 아래로 한 번 긋는다 — 마우스가 가는 동안 시계도 간다 */ const top = W < 600 ? 0.42 : 0.25 /* 휴대폰은 단추 줄이 위를 덮는다 */, stroke = async (x, sec) => { await M.move(W * x, H * top, { steps: 6 }); await run(0.35); await M.down(); for (let i = 1; i <= 7; i++) { await M.move(W * x, H * (top + i * (0.74 - top) / 7)); await run(sec / 7); } await run(0.2); await M.up(); await run(1); };
  await M.move(W * 0.35, H * 0.3); let n = 0; do await stroke(0.35, 0.6); while ((await st()).id === 'head1' && ++n < 20); await say('머리', n + 1 + '번');
  await p.evaluate(() => E.jump('slice', true)); await run(0.5); await p.locator('#thkR').fill('9'); n = 0; do await stroke(0.5, 0.7); while ((await st()).id === 'slice' && ++n < 30); await say('회', n + 1 + '칼'); await shot('soy0');
  for (const id of ['soy', 'wasabi']) { n = 0; await M.move(W * 0.5, H * 0.55); while ((await st()).id === id && ++n < 12) { await M.down(); await run(2.6); await shot(id); await M.up(); await run(1.2); } await say(id, n + '번 눌러 끝'); }
  await run(1.5); await shot('done'); console.log(name, '카드', (await p.locator('#card').innerText()).replace(/\n+/g, ' / '));
  await p.locator('#bag button').nth(2).click(); await p.evaluate(() => E.jump('done', false)); await run(0.4); await p.locator('#skip2').click(); await run(0.9); await say('와사비 없이'); console.log(name, '카드', (await p.locator('#rK').innerText())); await shot('nokit'); console.log(name, '오류', er.length, er[0] ?? ''); await b.close();
}
(async () => { if (mode === 'page') return Promise.all([page('넓은화면', { width: 1458, height: 865 }), page('휴대폰', { width: 390, height: 780 })]); const ids = list.split(','); await Promise.all([0, 1, 2, 3].map((k) => ids.filter((_, i) => i % 4 === k)).filter((l) => l.length).map(engine)); })();
