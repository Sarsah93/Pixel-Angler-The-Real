/**
 * 어종별 크기 기준표 → packages/core/src/rules/CatchRankTable.ts (413)
 *
 *   npx pnpm --filter @tra/core run build && node tools/gen_catch_rank.mjs
 *
 * 게임이 체장을 뽑는 함수(`rollFishLength`)로 어종마다 40,000마리를 뽑아 상위 50 · 20 · 10 · 5 · 0.5% 체장을 적는다.
 * 가정 = 낮 · 수심 15m · 루어 20g(기획안과 같은 조건) · 가져갈 수 있는 크기만. 바다마다 크기가 다른 어종은 바다별로 한 줄씩.
 * 난수 씨가 고정이라 다시 돌려도 같은 표가 나온다 — 오라클의 크기 분포를 고치면 다시 굽는다.
 */
import { writeFileSync } from 'node:fs';
import { ORACLE_FISH_DB, rollFishLength, standardWeightG } from '../packages/core/dist/index.js';

const N = 40000, TOP = [50, 20, 10, 5, 0.5];
const SEA_REGION = { east: 'gangwon_sokcho', south: 'geoje', west: 'taean', jeju: 'jeju', ulleung: 'ulleung' };

function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const legal = (spec, cm) => (spec.legalMinCm === undefined || cm > spec.legalMinCm)
  && (spec.legalMinWeightG === undefined || standardWeightG(spec, cm) > spec.legalMinWeightG);

function row(spec, region) {
  Math.random = seeded(413);
  const xs = [];
  for (let i = 0; i < N; i++) { const cm = rollFishLength(spec, { region, zMax: 15, isNight: false, lureWeightG: 20 }); if (legal(spec, cm)) xs.push(cm); }
  if (xs.length < 1000) throw new Error(`${spec.speciesId}: 가져갈 수 있는 크기가 ${xs.length}마리뿐`);
  xs.sort((a, b) => b - a);
  return TOP.map((p) => Math.round(xs[Math.floor(xs.length * p / 100)]));
}

const lines = ORACLE_FISH_DB.map((spec) => {
  const cells = { any: row(spec, 'none') };
  for (const sea of Object.keys(spec.sizeBySea ?? {})) cells[sea] = row(spec, SEA_REGION[sea]);
  return `  ${spec.speciesId}: { ${Object.entries(cells).map(([k, v]) => `${k}: [${v.join(', ')}]`).join(', ')} },   // ${spec.nameKo}`;
});
writeFileSync(new URL('../packages/core/src/rules/CatchRankTable.ts', import.meta.url), `/**
 * @file CatchRankTable.ts
 * @description 413 — 어종별 크기 기준(cm) — 상위 50 · 20 · 10 · 5 · 0.5%. 자동 생성(\`tools/gen_catch_rank.mjs\`) — 손으로 고치지 않는다.
 * \`any\` = 기본 · 바다 이름 = 그 바다에서만 다른 어종.
 */

import type { SeaKey } from './SpeciesPresence.js';

export type CatchRankRow = readonly [p50: number, p20: number, p10: number, p5: number, p05: number];

export const CATCH_RANK_TABLE: Readonly<Record<string, Readonly<{ any: CatchRankRow } & Partial<Record<SeaKey, CatchRankRow>>>>> = {
${lines.join('\n')}
};
`);
console.log(`어종 ${lines.length}`);
