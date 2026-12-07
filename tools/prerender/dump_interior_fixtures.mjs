// 363 — 실내 배치(SAMPLE_LAYOUTS)에서 굽을 붙박이 목록을 JSON으로 뽑는다(esbuild로 TS를 묶어 실행 — 게임과 같은 `fixtureArtKey`).
// 실행: node tools/prerender/dump_interior_fixtures.mjs <출력.json>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pnpm = path.join(ROOT, 'node_modules', '.pnpm');
const esb = fs.readdirSync(pnpm).filter((d) => d.startsWith('esbuild@')).sort().pop();
const { build } = await import(pathToFileURL(path.join(pnpm, esb, 'node_modules', 'esbuild', 'lib', 'main.js')).href);
const r = await build({ entryPoints: [path.join(ROOT, 'packages/client-pc/src/data/InteriorLayouts.ts')], bundle: true, format: 'esm', write: false, platform: 'node', external: ['phaser'], alias: { '@tra/core': path.join(ROOT, 'packages/core/src/index.ts') }, logLevel: 'error' });   // 370 — 배치가 core 값(식당 갈래)을 쓴다
const m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
const seen = new Map();
for (const L of m.SAMPLE_LAYOUTS()) for (const f of L.fixtures) {
  const key = m.fixtureArtKey(L, f);
  if (!seen.has(key)) seen.set(key, { key, art: f.art, fw: f.fw, fh: f.fh, face: m.fixtureFace(f), goods: L.goods, accent: L.accent, najeon: key.endsWith('_najeon') });
}
fs.writeFileSync(process.argv[2], JSON.stringify([...seen.values()]));
console.log(seen.size, '장');
