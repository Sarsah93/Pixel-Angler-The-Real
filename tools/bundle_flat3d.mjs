/**
 * @file bundle_flat3d.mjs
 * @description 납작 생선 손질 3D 엔진(`fp3d/butcher3d/flat/`)을 시안 페이지가 읽는 한 파일로 묶는다. 둥근 생선 묶음(bundle_butcher3d)과 합치기 전까지 따로 둔다.
 * 출력: docs/mockups/butchery3d/flat3d.js (window.FLAT3D) — 손으로 고치지 않는다. 페이지는 docs/mockups/flat3d_preview.html.
 *   node tools/bundle_flat3d.mjs
 */
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), req = createRequire(join(root, 'packages/client-pc/package.json')), esbuild = createRequire(req.resolve('vite'))('esbuild');
const out = join(root, 'docs/mockups/butchery3d/flat3d.js');
await esbuild.build({ entryPoints: [join(root, 'packages/client-pc/src/fp3d/butcher3d/flat/flatButcher.mjs')], bundle: true, format: 'iife', globalName: 'FLAT3D', minify: true, target: 'es2020', outfile: out, banner: { js: '/* tools/bundle_flat3d.mjs가 묶음 — 원본 packages/client-pc/src/fp3d/butcher3d/flat/ */' } });
console.log('→', out);
