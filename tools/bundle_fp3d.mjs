/**
 * @file bundle_fp3d.mjs
 * @description 373 3D 1인칭 엔진 — 게임 원본(`packages/client-pc/src/fp3d/fp3dEngine.mjs`)을 시험장 한 파일로 묶는다.
 * 출력: docs/artifacts/vox346/play369/fp3d.js(시험장 — window.FP3D_STAGE · window.CASTSIM · window.THREE를 받아 dom 조작 줄로 돈다).
 * ⚠ 시험장 fp3d.js는 이 도구가 만든다 — 엔진은 원본(.mjs)에서 고치고 다시 돌린다.
 *   node tools/bundle_fp3d.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const src = readFileSync(join(root, 'packages/client-pc/src/fp3d/fp3dEngine.mjs'), 'utf8');
if (!src.includes('export function createFp3d(')) throw new Error('엔진 원본에 createFp3d가 없다');
// 모듈 → 시험장 즉시 실행 묶음(export만 떼고 window 값으로 부른다 — 다른 import 없음)
const body = src.replace('export function createFp3d(', 'function createFp3d(');
if (/^\s*(import|export)\s/m.test(body)) throw new Error('엔진 원본에 다른 import/export가 생겼다 — 이 묶음 도구를 고친다');
const out = join(root, 'docs/artifacts/vox346/play369/fp3d.js');
writeFileSync(out, `/* 373 — tools/bundle_fp3d.mjs가 packages/client-pc/src/fp3d/fp3dEngine.mjs에서 묶음 · 손으로 고치지 않는다 */
(() => {
'use strict';
${body}
createFp3d({ S: window.FP3D_STAGE, C4: window.CASTSIM, THREE: window.THREE, dom: true });
})();
`);
console.log('→', out);
