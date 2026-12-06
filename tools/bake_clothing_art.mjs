/**
 * @file bake_clothing_art.mjs
 * @description 359(2) — 겉옷 · 우산 그림(상세보기 카드 · 가방 칸 아이콘)을 복셀 인형에서 옷만 구워 낸다.
 *
 * 359(3) 우산 갓은 복셀이 아니라 따로 그린 그림(`vox/UmbrellaCanopy.ts`)을 대 꼭대기에 얹는다.
 * 사용자 결정(359(2)): 「아이템 상세보기 Gemini 이미지 생성해야하면 우선은 클로드로 만들어보고, 그림 정합성이 맞지않은경우는 나중에 교체」
 *  → 필드에서 입는 옷 그림과 같은 모형(`vox/model.mjs`)을 오른쪽 아래(45°)에서 굽고, 옷 재질 점만 남긴다(`renderVoxGarment`).
 *
 * 출력
 *  - 카드 `packages/client-pc/public/items/clothing/<id>.png` — 228 × 90 안 · 정수 배 확대(NEAREST — 도트 그대로)
 *  - 아이콘 `packages/client-pc/public/items/clothing/icon/<id>.png` — 긴 변 64px 안 · 정수 배
 *  - 표 `packages/client-pc/src/data/ClothingArt.ts`(자동 생성 — 손으로 고치지 않는다) — 텍스처 키 `art_<id>` → 파일
 *
 * 사용:  node tools/bake_clothing_art.mjs            (모두 · 약 10초)
 *        node tools/bake_clothing_art.mjs --sheet <png>   검수 시트(카드를 어두운 칸 위에 늘어놓기)
 * 구현: `bake_vox_chars.mjs`와 같은 길 — esbuild로 vox 그리기 모듈을 번들해 Node에서 돌린다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'packages/client-pc');
const OUT_DIR = path.join(CLIENT, 'public/items/clothing');
const MANIFEST = path.join(CLIENT, 'src/data/ClothingArt.ts');
const args = process.argv.slice(2);
const SHEET = (() => { const i = args.indexOf('--sheet'); return i >= 0 ? args[i + 1] : ''; })();

const ESB = ['@esbuild+linux-x64', '@esbuild+darwin-arm64', '@esbuild+darwin-x64', '@esbuild+win32-x64']
  .flatMap((d) => fs.existsSync(path.join(ROOT, 'node_modules/.pnpm'))
    ? fs.readdirSync(path.join(ROOT, 'node_modules/.pnpm')).filter((n) => n.startsWith(d))
      .map((n) => path.join(ROOT, 'node_modules/.pnpm', n, 'node_modules', n.split('@').slice(0, 2).join('@').replace('+', '/'), 'bin', process.platform === 'win32' ? 'esbuild.exe' : 'esbuild'))
    : [])
  .find((p) => fs.existsSync(p));
if (!ESB) { console.error('esbuild 바이너리를 찾지 못했습니다 — pnpm install 후 재시도'); process.exit(1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clothbake-'));
const entry = path.join(CLIENT, 'src/__cloth_bake_entry.ts');
fs.writeFileSync(entry, `import fs from 'node:fs';
import zlib from 'node:zlib';
import { CLOTHING_SPECS, defaultAppearance, starterOutfit, type CharConfig } from '@tra/core';
import { renderVoxGarment } from './vox/VoxChar.js';
import { addUmbrellaCanopies, umbrellaOf } from './vox/UmbrellaCanopy.js';

const CARD_W = 228, CARD_H = 90, ICON = 64;
function crc32(b: Uint8Array): number { let c = ~0; for (let i = 0; i < b.length; i++) { c ^= b[i]!; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; }
function chunk(t: string, d: Uint8Array): Buffer { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), Buffer.from(d)]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
function png(w: number, h: number, rgba: Uint8ClampedArray): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', new Uint8Array())]);
}
/** 불투명 점의 테두리 상자로 잘라 k배(NEAREST) */
function cropScale(w: number, h: number, d: Uint8ClampedArray, k: number): { w: number; h: number; d: Uint8ClampedArray } {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]! > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const ow = cw * k, oh = ch * k, o = new Uint8ClampedArray(ow * oh * 4);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const s = ((y0 + Math.floor(y / k)) * w + x0 + Math.floor(x / k)) * 4;
    o.set(d.subarray(s, s + 4), (y * ow + x) * 4);
  }
  return { w: ow, h: oh, d: o };
}
function bbox(w: number, h: number, d: Uint8ClampedArray): [number, number] {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]! > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x1 - x0 + 1, y1 - y0 + 1];
}
const out = process.argv[2]!;
const rows: { id: string; card: [number, number]; icon: [number, number] }[] = [];
for (const s of CLOTHING_SPECS) {
  const base: CharConfig = { look: defaultAppearance('m'), outfit: { ...starterOutfit('m'), hat: 'none', pack: false, held: 'none' } };
  const o = base.outfit;
  if (s.kind === 'umbrella') { o.held = 'umbrella'; o.umbColor = s.color; }
  else {
    o.outer = s.kind === 'padding' ? 'padding' : s.kind === 'raincoat' ? 'raincoat' : 'vest';
    o.outerColor = s.color;
    if (s.trim !== undefined) o.outerTrim = s.trim;
    if (s.reflect) o.outerReflect = true;
  }
  let g = s.kind === 'umbrella' ? renderVoxGarment(base, 0, 'umbrella') : renderVoxGarment(base, 0, 'outer');   // 앞에서(359(4) 우산도 — 대가 뒤로 기울어 비스듬히 보면 막대처럼 누웠다)
  const umb = umbrellaOf(base);   // 359(3) 갓은 따로 그린 그림 — 게임과 같은 함수로 대 꼭대기에 얹는다
  if (umb) {
    const PAD = 24, d = new Uint8ClampedArray(g.w * (g.h + PAD) * 4);   // 갓이 칸 위로 잘리지 않게 위를 늘린다
    d.set(g.data, g.w * PAD * 4);
    g = { w: g.w, h: g.h + PAD, data: d };
    addUmbrellaCanopies(g.data, g.w, g.h, g.w, g.h, umb.color, umb.clear, true);
  }
  const [bw, bh] = bbox(g.w, g.h, g.data);
  const kc = Math.max(1, Math.floor(Math.min(CARD_W / bw, CARD_H / bh)));
  const ki = Math.max(1, Math.floor(ICON / Math.max(bw, bh)));
  const c = cropScale(g.w, g.h, g.data, kc), i = cropScale(g.w, g.h, g.data, ki);
  fs.writeFileSync(out + '/' + s.id + '.png', png(c.w, c.h, c.d));
  fs.writeFileSync(out + '/icon/' + s.id + '.png', png(i.w, i.h, i.d));
  rows.push({ id: s.id, card: [c.w, c.h], icon: [i.w, i.h] });
}
console.log(JSON.stringify(rows));
`);
const bundle = path.join(tmp, 'bundle.mjs');
try {
  execFileSync(ESB, [entry, '--bundle', '--platform=node', '--format=esm', `--outfile=${bundle}`, '--loader:.json=json',
    '--define:import.meta.env=globalThis.__VENV', '--banner:js=globalThis.__VENV={DEV:false,PROD:true};',
    '--log-level=error'], { stdio: 'inherit' });
} finally { fs.rmSync(entry, { force: true }); }

fs.mkdirSync(path.join(OUT_DIR, 'icon'), { recursive: true });
const rows = JSON.parse(execFileSync(process.execPath, [bundle, OUT_DIR], { encoding: 'utf8', maxBuffer: 16 << 20 }));
fs.rmSync(tmp, { recursive: true, force: true });

const lines = rows.map((r) => `  art_${r.id}: '${r.id}.png',`).join('\n');
fs.writeFileSync(MANIFEST, `/**
 * @file ClothingArt.ts
 * @description 359(2) 겉옷 · 우산 그림 표 (자동 생성 — \`node tools/bake_clothing_art.mjs\` · 수동 편집 금지)
 *
 * 복셀 인형에서 옷만 구워 낸 그림(사용자 결정 — 어색하면 나중에 바꾼다). 카드 \`items/clothing/<파일>\` · 아이콘 \`items/clothing/icon/<파일>\`.
 * 텍스처 키 = 아이템의 \`iconTexture\`(\`art_<아이템 id>\` — \`data/ShopCatalog.ts\` \`clothingShopEntry\`).
 */

/** 텍스처 키 → 파일 */
export const CLOTHING_ART_FILES: Record<string, string> = {
${lines}
};
`);
console.log(`옷 그림 ${rows.length}장 → ${path.relative(ROOT, OUT_DIR)} · 표 ${path.relative(ROOT, MANIFEST)}`);
for (const r of rows) console.log(`  ${r.id}  카드 ${r.card[0]}×${r.card[1]}  아이콘 ${r.icon[0]}×${r.icon[1]}`);

if (SHEET) {
  // 검수 시트 — ImageMagick이 있으면 카드를 어두운 칸 위에 늘어놓는다
  const files = rows.map((r) => path.join(OUT_DIR, r.id + '.png'));
  execFileSync('montage', [...files, '-background', '#2a2f3a', '-tile', '4x', '-geometry', '236x98+4+4', SHEET]);
  console.log('시트', SHEET);
}
