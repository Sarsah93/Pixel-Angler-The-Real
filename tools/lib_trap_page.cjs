/**
 * 통발 점검 도구가 함께 쓰는 페이지 — 통발 시안(`docs/mockups/trap_voxel_preview.html`)이나 살림 시안(`page: 'live'`)을 띄워 엔진 함수(`window.__K`)만 꺼내 쓴다.
 * 환경 변수 `FP3D_SRC=<폴더>`를 주면 그 폴더의 엔진 파일로 돌린다 — 고치기 전 코드(사본)와 같은 씨로 견줄 때.
 */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), SRC = path.resolve(process.env.FP3D_SRC || path.join(ROOT, 'packages/client-pc/src/fp3d')), MOCK = path.join(ROOT, 'docs/mockups');
const three = [path.join(ROOT, 'node_modules/.pnpm/node_modules/three/build/three.min.js'), path.join(ROOT, 'packages/client-pc/node_modules/three/build/three.min.js')].find((f) => fs.existsSync(f));
/** 띄울 시안 — hook = 화면을 돌리는 시작 줄(지우고 엔진 함수를 내놓는다) */
const PAGES = {
  trap: { file: 'trap_voxel_preview.html', hook: "build(); pickCrit('crabF');", give: 'window.__K = { C, artOf, THREE, createTrapPeek, blank, TRAPS, BENTHIC };' },
  live: { file: 'live_well_preview.html', hook: "load(); $('ld').remove(); globalThis.__LW", give: 'window.__K = { C, artOf, THREE, createLiveWell3d, createLiveWell, TRAITS, spec }; // ' },
};
let show = PAGES.trap;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') {
    const h = fs.readFileSync(path.join(MOCK, show.file), 'utf8'); if (!h.includes(show.hook)) throw new Error('시안 페이지의 시작 줄이 바뀌었습니다: ' + show.hook);
    r.setHeader('Content-Type', 'text/html; charset=utf-8'); return r.end('<!doctype html><meta charset=utf-8>' + h.replace(show.hook, show.give));
  }
  const m = /^\/play\/(\w+)\.js$/.exec(u);
  if (m && m[1] === 'liveWellSim') { r.setHeader('Content-Type', 'text/javascript'); return r.end(fs.readFileSync(path.join(MOCK, 'live_well/liveWellSim.mjs'))); }
  if (m && fs.existsSync(path.join(SRC, m[1] + '.mjs'))) { r.setHeader('Content-Type', 'text/javascript'); return r.end(fs.readFileSync(path.join(SRC, m[1] + '.mjs'), 'utf8').replace(/\.mjs'/g, ".js'")); }
  const a = /^\/art\/(\w+)\.png$/.exec(u), f = a && ['forage', 'fish'].map((d) => path.join(ROOT, 'packages/client-pc/public', d, a[1] + '.png')).find((x) => fs.existsSync(x));
  if (f) { r.setHeader('Content-Type', 'image/png'); return r.end(fs.readFileSync(f)); }
  r.statusCode = 404; r.end();
});

/** 브라우저를 열어 페이지 pages장에서 jobs를 나눠 돌린다 — each(page, job) */
async function runJobs(jobs, each, { pages = 3, onError, page = 'trap' } = {}) {
  show = PAGES[page];
  await new Promise((ok) => srv.listen(0, ok));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), left = [...jobs];
  await Promise.all(Array.from({ length: Math.min(pages, left.length) }, async () => {
    const p = await b.newPage(); p.on('pageerror', (e) => { console.log('오류', String(e).slice(0, 300)); onError?.(); });
    await p.route('https://cdnjs.cloudflare.com/**', (rt) => rt.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(three) }));
    await p.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.__K, null, { timeout: 60000 });
    for (let j; (j = left.shift());) await each(p, j);
  }));
  await b.close(); srv.close();
}
module.exports = { runJobs };
