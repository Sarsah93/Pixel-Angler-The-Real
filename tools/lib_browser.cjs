/**
 * @file lib_browser.cjs
 * @description 점검 도구가 함께 쓰는 브라우저 열기 — 윈도우 · 맥 · 리눅스에서 같은 코드로 돈다.
 * playwright는 프로젝트에 깔지 않는다: 전역/NODE_PATH → 원격 컨테이너에 깔린 것 → npx 캐시 순으로 찾는다.
 * 없으면 한 번만 `npx -y playwright@1.62.1 --version`을 돌리면 npx 캐시에 받아진다.
 */
const fs = require('fs'), os = require('os'), path = require('path'), { createRequire } = require('module'), { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '..'), CLIENT = createRequire(path.join(ROOT, 'packages/client-pc/package.json'));

function playwright() {
  for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) try { return require(id); } catch { /* 다음 자리 */ }
  for (const base of [path.join(process.env.LOCALAPPDATA ?? '', 'npm-cache', '_npx'), path.join(os.homedir(), '.npm', '_npx')])
    for (const d of fs.existsSync(base) ? fs.readdirSync(base) : []) { const p = path.join(base, d, 'node_modules', 'playwright'); if (fs.existsSync(p)) return require(p); }
  throw new Error('playwright를 찾지 못했습니다 — npx -y playwright@1.62.1 --version 을 한 번 돌린 뒤 다시 실행하세요');
}
/** 그래픽 카드가 없는 곳에서도 도는 크롬. 받아 둔 크로뮴이 없으면 깔린 크롬을 쓴다 */
async function launch() {
  const { chromium } = playwright(), args = ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--allow-file-access-from-files'];
  try { return await chromium.launch({ args }); } catch (e) { if (!/Executable doesn't exist/.test(String(e))) throw e; return chromium.launch({ args, channel: 'chrome' }); }
}
const THREE_JS = path.join(path.dirname(CLIENT.resolve('three')), 'three.min.js');
/** vite가 들고 있는 esbuild — 따로 깔지 않는다 */
const esbuild = () => createRequire(CLIENT.resolve('vite'))('esbuild');
module.exports = { ROOT, THREE_JS, launch, esbuild, url: (p) => pathToFileURL(p).href, slash: (p) => p.split(path.sep).join('/') };
