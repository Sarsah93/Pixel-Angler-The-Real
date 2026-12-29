/**
 * @file bundle_butcher3d.mjs
 * @description 415 손질 3D 엔진(`packages/client-pc/src/fp3d/butcher3d/`)을 시안 페이지가 읽는 한 파일로 묶는다.
 * 출력: docs/mockups/butchery3d/butcher3d.js (window.BUTCHER3D) — 손으로 고치지 않는다. 페이지는 docs/mockups/butchery3d_preview.html.
 *   node tools/bundle_butcher3d.mjs
 */
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), req = createRequire(join(root, 'packages/client-pc/package.json')), esbuild = createRequire(req.resolve('vite'))('esbuild');
const out = join(root, 'docs/mockups/butchery3d/butcher3d.js');
await esbuild.build({ entryPoints: [join(root, 'packages/client-pc/src/fp3d/butcher3d/butcher3d.mjs')], bundle: true, format: 'iife', globalName: 'BUTCHER3D', minify: true, target: 'es2020', outfile: out, banner: { js: '/* tools/bundle_butcher3d.mjs가 묶음 — 원본 packages/client-pc/src/fp3d/butcher3d/ */' } });
console.log('→', out);
