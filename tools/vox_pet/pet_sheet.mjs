// 364 — 반려동물 복셀 그림 검수 시트(게임과 같은 `vox/VoxPet.ts`를 esbuild로 묶어 실행)
// 실행: node tools/vox_pet/pet_sheet.mjs <출력.png> [품종,품종] [자세: idle,walk3,sit,...] [배율]
//   기본 = 22품종 × 성장 단계 넷 · 대기 · 걷기 · 앉기 · 잠 × 방향 넷(아래 · 오른쪽 아래 · 오른쪽 · 위)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { encode } = require(path.join(ROOT, 'tools/lib_png.cjs'));
const pnpm = path.join(ROOT, 'node_modules', '.pnpm');
const esb = fs.readdirSync(pnpm).filter((d) => d.startsWith('esbuild@')).sort().pop();
const { build } = await import(pathToFileURL(path.join(pnpm, esb, 'node_modules', 'esbuild', 'lib', 'main.js')).href);
const r = await build({
  entryPoints: [path.join(ROOT, 'packages/client-pc/src/vox/VoxPet.ts')], bundle: true, format: 'esm', write: false, platform: 'node',
  alias: { '@tra/core': path.join(ROOT, 'packages/core/src/index.ts') }, logLevel: 'error',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
const core = await import('data:text/javascript;base64,' + Buffer.from((await build({ entryPoints: [path.join(ROOT, 'packages/core/src/db-schema/PetDatabase.ts')], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'error' })).outputFiles[0].text).toString('base64'));
const out = process.argv[2] ?? 'pet_sheet.png';
const breeds = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : core.PET_BREED_IDS;
const poses = (process.argv[4] ?? 'idle0,walk2,sit0,sleep0').split(',').map((s) => { const mm = s.match(/^([a-z]+)(\d*)$/); return [mm[1], Number(mm[2] || 0)]; });
const S = Number(process.argv[5] ?? 2);
const growths = (process.env.GROWTHS ?? 'baby,young,adult,senior').split(',');
const dirs = [0, 1, 2, 4];
const C = m.PET_CELL;
const colsPer = poses.length * dirs.length;
const W = C * colsPer * S, H = C * breeds.length * growths.length * S;
const img = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i * 4] = 0xc9; img[i * 4 + 1] = 0xbf; img[i * 4 + 2] = 0xa8; img[i * 4 + 3] = 255; }
let row = 0;
const t0 = Date.now();
for (const b of breeds) for (const g of growths) {
  const sh = m.renderPetSheet(b, g);
  let col = 0;
  for (const [anim, idx] of poses) for (const d of dirs) {
    const sc = m.PET_SEQ[anim][0] + idx;
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const si = ((d * C + y) * sh.w + sc * C + x) * 4;
      if (!sh.data[si + 3]) continue;
      for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
        const di = (((row * C + y) * S + yy) * W + (col * C + x) * S + xx) * 4;
        img[di] = sh.data[si]; img[di + 1] = sh.data[si + 1]; img[di + 2] = sh.data[si + 2]; img[di + 3] = 255;
      }
    }
    col++;
  }
  row++;
}
encode(W, H, Buffer.from(img.buffer), out);
console.log(`${breeds.length * growths.length}장 시트 · ${((Date.now() - t0) / (breeds.length * growths.length)).toFixed(0)}ms/시트 →`, out);
