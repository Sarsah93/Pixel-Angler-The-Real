/**
 * @file bundle_play_castsim.mjs
 * @description 371(4) 복셀 캐릭터 시안(시험장)의 던지기 물리 — 게임 core(`CastRelease` · `CastFlightSim` · 371(6) `FightingPhase` · 드랙 노브 · 383 물 흐름 장 · 채비 흘림 물리 · 405 밑밥 · 잡어 떼)를 브라우저 한 파일로 묶는다.
 * 출력: docs/artifacts/vox346/play369/castsim.js(window.CASTSIM). core 던지기 식을 고치면 다시 돌린다.
 *   node tools/bundle_play_castsim.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'castsim-'));
const sim = join(root, 'packages/core/src/simulation').replace(/\\/g, '/');
const entry = join(dir, 'entry.ts');
writeFileSync(entry, `export { CastFlightSim, castBodyOf, lineDiaMmOf, castLandingSteps, castTimingSteps, assistedReleaseOff, castReleaseVelocity, castSwungTo, CAST_WINDOW_ASSIST } from '${sim}/CastFlightSim.ts';
export { CAST_STYLES, CAST_FORMS, castSpecFor, castTheta, castDriveMs, swingThetaAt, swingTotalMs, swingReleaseAtMs, chargePowerAt, evaluateCastTrigger, threeQuarterSkill, castWindowMs } from '${sim}/CastRelease.ts';
export { FightingPhase } from '${sim}/FightingPhase.ts';
export { FishFatigueModel } from '${sim}/FishFatigueModel.ts';
export { currentAt, seamAt, tideFlowFromLevels, regionTideFlowOf, driftBiteMult, windGust, windRodKg } from '${sim}/CurrentField.ts';
export { createRigDrift, stepRigDrift, mainLength, rigSlackM } from '${sim}/RigDrift.ts';
export { createChumParcel, stepChum, isChumExpired, chumAlpha01, maxChumSync } from '${sim}/ChumPhysics.ts';
export { newZakoSwarm, stepZakoSwarm, zakoPresence, zakoStealHazard, CHUM_SYNC_GLOW, chumScoopSpec, chumChargeOf, chumThrowDistance, chumThrowPlan, chumParcelFromPiece } from '${sim}/../rules/ChumGear.ts';
export { DRAG_NOTCHES, DRAG_ADVISED_LINE_FRAC, dragKgAtNotch, defaultDragNotch, dragNotchForLineFrac, dragBandOf, hooksetDragMult } from '${sim}/RodFit.ts';
`);
const out = join(root, 'docs/artifacts/vox346/play369/castsim.js');
execFileSync('npx', ['--yes', 'esbuild@0.25.12', entry, '--bundle', '--format=iife', '--global-name=CASTSIM', '--target=es2020', `--outfile=${out}`], { stdio: 'inherit', shell: process.platform === 'win32' });
console.log('→', out);
