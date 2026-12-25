/**
 * @file trap_art_from3d.cjs
 * @description 409 — 통발 아이템 그림을 3D 통발 창 모양(`fp3d/trapPeek3d.mjs`)에서 찍는다(Gemini 그림이 없을 때의 임시 그림).
 *
 *  통발만(바닥 · 바구니 없이 투명 바탕) 비스듬히 위에서 찍어 `food assets/tackle/<파일>`로 둔다 →
 *  `node tools/tackle_cards.cjs --only <파일>`이 카드 · 아이콘으로 굽는다. 나중에 그린 그림이 오면 같은 파일 이름으로 덮는다.
 *
 *  사용: node tools/trap_art_from3d.cjs spring:trap_spring.png cuttle:trap_cuttle.png
 *  (모양 = trapPeek3d의 trap 값 — crab · drum · spring · shrimp · eel · fish · pot · pvc · cuttle)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const CLIENT = path.join(ROOT, 'packages', 'client-pc');
const OUT = path.join(ROOT, 'food assets', 'tackle');

function resolvePlaywright() {
  try { return require('playwright'); } catch { /* 아래 */ }
  for (const p of ['/opt/node-tools/node_modules/playwright']) if (fs.existsSync(p)) return require(p);
  throw new Error('playwright를 찾을 수 없다');
}

const PAGE = `<!doctype html><meta charset=utf-8><body style="margin:0;background:transparent"><script type=module>
import * as THREE from '/node_modules/three/build/three.module.js';
import { createTrapPeek } from '/src/fp3d/trapPeek3d.mjs';
window.__shot = (trap) => {
  const api = createTrapPeek({ THREE, w: 480, h: 360, trap, items: [], bare: true });
  api.rotate(-20, -12);
  api.render(0.016);
  return api.canvas.toDataURL('image/png');
};
window.__ready = true;
</script>`;

(async () => {
  const jobs = process.argv.slice(2).map((a) => a.split(':'));
  if (!jobs.length) { console.error('모양:파일 을 하나 이상 주세요'); process.exit(1); }
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/shot.html') { res.setHeader('Content-Type', 'text/html'); res.end(PAGE); return; }
    const f = path.join(CLIENT, u);
    if (!f.startsWith(CLIENT) || !fs.existsSync(f)) { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type', /\.m?js$/.test(f) ? 'text/javascript' : 'application/octet-stream');
    res.end(fs.readFileSync(f));
  }).listen(0);
  const port = server.address().port;
  const { chromium } = resolvePlaywright();
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  p.on('pageerror', (e) => console.error('pageerror', String(e)));
  await p.goto(`http://localhost:${port}/shot.html`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  for (const [trap, file] of jobs) {
    const url = await p.evaluate((t) => window.__shot(t), trap);
    const out = path.join(OUT, file);
    fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`${trap} → ${path.relative(ROOT, out)}`);
  }
  await b.close();
  server.close();
})();
