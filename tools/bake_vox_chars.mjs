/**
 * @file bake_vox_chars.mjs
 * @description 358차 — 인물 · 행인 복셀 그림 미리 굽기(`.agents/CHARACTER_VOX_SPEC.md` §3의 3단계).
 *
 * 사용자 결정(351): 이야기 인물은 한 명씩 그림 파일, 가게 주인 · 행인은 나이 · 성별 · 차림 원형의 묶음(core `CAST_BANK`)에서 골라 입힌다.
 * 359 — 날씨 차림 여섯 벌 + 실내 니트까지 굽고, 마을 사람이 쓰는 칸만 남긴다(주인공은 게임 안에서 온 시트).
 * 게임은 시트 키(`VoxSheets.voxSheetKey` — 그림 판 + 모양 해시)가 목록에 있으면 `public/chars/<키>.png`를 필요할 때 싣는다.
 * 주인공은 여기서 굽지 않는다(게임 안에서 굽고 브라우저에 저장 — 351).
 *
 * 실행: node tools/bake_vox_chars.mjs [--jobs 4] [--only <인물 id,...>] [--force] [--list]
 *   → packages/client-pc/public/chars/<키>.png · packages/client-pc/src/data/VoxCharManifest.ts(자동 생성 — 손으로 고치지 않는다)
 *   그림 판(`VOX_VER`)을 올리면 다시 돌린다 — 옛 판 파일은 지운다.
 * 구현: esbuild로 vox 그리기 모듈(순수 JS)을 번들해 Node에서 돌린다(`dump_wiki_map_data.mjs`와 같은 길). 한 장 약 7초 · 여러 프로세스로 나눈다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'packages/client-pc');
const OUT_DIR = path.join(CLIENT, 'public/chars');
const MANIFEST = path.join(CLIENT, 'src/data/VoxCharManifest.ts');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const JOBS = Math.max(1, Number(opt('--jobs', String(Math.min(4, os.cpus().length)))));
const ONLY = opt('--only', '');
const FORCE = args.includes('--force');
const LIST = args.includes('--list');
const FORCE_UMB = args.includes('--force-umbrella');   // 359(2) 우산 모형을 고친 뒤 — 우산 든 시트만 다시 굽는다(판은 그대로)

const ESB = ['@esbuild+linux-x64', '@esbuild+darwin-arm64', '@esbuild+darwin-x64', '@esbuild+win32-x64']
  .flatMap((d) => fs.existsSync(path.join(ROOT, 'node_modules/.pnpm'))
    ? fs.readdirSync(path.join(ROOT, 'node_modules/.pnpm')).filter((n) => n.startsWith(d))
      .map((n) => path.join(ROOT, 'node_modules/.pnpm', n, 'node_modules', n.split('@').slice(0, 2).join('@').replace('+', '/'), 'bin', process.platform === 'win32' ? 'esbuild.exe' : 'esbuild'))
    : [])
  .find((p) => fs.existsSync(p));
if (!ESB) { console.error('esbuild 바이너리를 찾지 못했습니다 — pnpm install 후 재시도'); process.exit(1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voxbake-'));
const entry = path.join(CLIENT, 'src/__vox_bake_entry.ts');
fs.writeFileSync(entry, `import fs from 'node:fs';
import zlib from 'node:zlib';
import { CAST_TRAITS, STORY_QUESTS, UMBRELLA_COLORS, WEATHER_WEARS, castBankConfigs, castWearWho, characterOf, dressForWeather, isAnonymousCastId } from '@tra/core';
import { STORY_NPC_PLACEMENTS, STORY_FIELD_TRIGGERS } from './data/StoryNpcs.js';
import { renderVoxSheet, VOX_CELL, VOX_SEQ } from './vox/VoxChar.js';

/** 359 — 마을 사람은 4방향(0 · 2 · 4 · 6행) 서기 · 걷기 · 앉기 · 낚시 칸만 쓴다(\`CharacterSprite\` 가벼운 텍스처). 나머지 칸은 비운다(파일 68KB → 26KB) */
const LITE_ROWS = [0, 2, 4, 6];
const LITE_COLS = new Set<number>([
  ...Array.from({ length: VOX_SEQ.idle[1] }, (_, i) => VOX_SEQ.idle[0] + i),
  ...Array.from({ length: VOX_SEQ.walk[1] }, (_, i) => VOX_SEQ.walk[0] + i),
  VOX_SEQ.sit[0],
  ...Array.from({ length: VOX_SEQ.fish[1] }, (_, i) => VOX_SEQ.fish[0] + i),
]);
function liteOnly(w: number, h: number, data: Uint8ClampedArray): void {
  const CH = h / 8;   // 359(2) 우산 든 사람은 칸이 64 × 80
  for (let y = 0; y < h; y++) {
    const keepRow = LITE_ROWS.includes(Math.floor(y / CH));
    for (let x = 0; x < w; x++) if (!keepRow || !LITE_COLS.has(Math.floor(x / VOX_CELL))) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 4);
  }
}
import { VOX_VER, voxSheetKey } from './vox/VoxSheets.js';

/** 이야기 인물 id — 표 · 배치 · 의뢰인 · 현장 인물이 부르는 사람 · 장면 인물 */
function storyIds(): string[] {
  const s = new Set<string>(Object.keys(CAST_TRAITS));
  for (const p of STORY_NPC_PLACEMENTS) s.add(p.npcId);
  for (const q of STORY_QUESTS as { giver?: string }[]) if (q.giver) s.add(q.giver);
  for (const t of STORY_FIELD_TRIGGERS as { viaNpc?: string }[]) if (t.viaNpc) s.add(t.viaNpc);
  s.add('tak_mansu');
  return [...s].filter((id) => id && !isAnonymousCastId(id)).sort();
}
function jobs(): { key: string; label: string; cfg: ReturnType<typeof characterOf> }[] {
  const out = new Map<string, { key: string; label: string; cfg: ReturnType<typeof characterOf> }>();
  const add = (label: string, cfg: ReturnType<typeof characterOf>) => { const key = voxSheetKey(cfg); if (!out.has(key)) out.set(key, { key, label, cfg }); };
  // 359 — 날씨 차림 여섯 벌(평소 · 추움 · 쌀쌀 · 더움 · 비 · 눈) + 실내(추우면 니트). 그림 묶음은 일하는 사람 · 아닌 사람 둘 다
  // 359(2) 우산은 투명 비닐 · 색 우산이 따로 구워진다(비닐은 반투명이라 모양 키에 든다) — 그림 묶음은 사람마다 갈리므로 둘 다 · 바람 센 날(우비)도
  const addUmb = (label: string, c: ReturnType<typeof characterOf>) => {
    add(label, c);
    if (c.outfit.held !== 'umbrella') return;
    for (const pc of [UMBRELLA_COLORS[0], UMBRELLA_COLORS[1]]) add(label + (pc === UMBRELLA_COLORS[0] ? '~clear' : '~color'), { ...c, outfit: { ...c.outfit, packColor: pc } });
  };
  for (const id of storyIds()) {
    const base = characterOf(id), who = castWearWho(id);
    add(id, base);
    for (const w of WEATHER_WEARS) for (const indoor of [false, true]) for (const windy of [false, true]) {
      if (windy && (indoor || (w !== 'rain' && w !== 'snow'))) continue;
      addUmb(id + '@' + w + (indoor ? '/in' : '') + (windy ? '!wind' : ''), dressForWeather(base, w, who, indoor, windy));
    }
  }
  castBankConfigs().forEach((cfg, i) => {
    add('bank#' + i, cfg);
    for (const w of WEATHER_WEARS) for (const worker of [false, true]) for (const indoor of [false, true]) for (const windy of [false, true]) {
      if (windy && (indoor || (w !== 'rain' && w !== 'snow'))) continue;
      addUmb('bank#' + i + '@' + w + (worker ? '+w' : '') + (indoor ? '/in' : '') + (windy ? '!wind' : ''), dressForWeather(cfg, w, { story: false, worker, seed: i }, indoor, windy));
    }
  });
  return [...out.values()];
}
function png(w: number, h: number, data: Uint8ClampedArray): Buffer {
  const T = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const [mode, a1, a2, outDir] = process.argv.slice(2);
if (mode === 'list') console.log(JSON.stringify({ ver: VOX_VER, jobs: jobs().map((j) => ({ key: j.key, label: j.label, umb: j.cfg.outfit.held === 'umbrella' })) }));
else if (mode === 'bake') {
  const keys = new Set((a1 ?? '').split(','));
  for (const j of jobs()) {
    if (!keys.has(j.key)) continue;
    const t = Date.now();
    const s = renderVoxSheet(j.cfg);
    liteOnly(s.w, s.h, s.data);
    fs.writeFileSync(outDir + '/' + j.key + '.png', png(s.w, s.h, s.data));
    console.log('[' + a2 + '] ' + j.label + ' ' + j.key + ' ' + (Date.now() - t) + 'ms');
  }
}
`);
const bundle = path.join(tmp, 'bundle.mjs');
try {
  execFileSync(ESB, [entry, '--bundle', '--platform=node', '--format=esm', `--outfile=${bundle}`, '--loader:.json=json',
    '--define:import.meta.env=globalThis.__VENV', '--banner:js=globalThis.__VENV={DEV:false,PROD:true};',
    '--log-level=error'], { stdio: 'inherit' });
} finally { fs.rmSync(entry, { force: true }); }

const { ver, jobs } = JSON.parse(execFileSync(process.execPath, [bundle, 'list'], { encoding: 'utf8', maxBuffer: 16 << 20 }));
const story = jobs.filter((j) => !j.label.startsWith('bank#')).length;   // 날씨 차림 벌 포함
console.log(`그림 판 ${ver} · 이야기 인물 ${story} · 묶음 ${jobs.length - story} · 모두 ${jobs.length}`);
if (LIST) { for (const j of jobs) console.log(j.key, j.label); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }

fs.mkdirSync(OUT_DIR, { recursive: true });
const want = new Set(jobs.map((j) => j.key));
// 옛 판 · 목록에 없는 파일 지우기
let removed = 0;
for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.png') && !want.has(f.slice(0, -4))) { fs.rmSync(path.join(OUT_DIR, f)); removed++; }
const only = ONLY ? new Set(ONLY.split(',')) : null;
const todo = jobs.filter((j) => (only ? only.has(j.label.split('@')[0]) : true) && (FORCE || (FORCE_UMB && j.umb) || !fs.existsSync(path.join(OUT_DIR, `${j.key}.png`))));
console.log(`굽기 ${todo.length}장 · 이미 있음 ${jobs.length - todo.length} · 지운 옛 파일 ${removed} · 프로세스 ${JOBS}`);
const t0 = Date.now();
const lanes = Array.from({ length: JOBS }, (_, i) => todo.filter((_, k) => k % JOBS === i).map((j) => j.key)).filter((l) => l.length);
await Promise.all(lanes.map((keys, i) => new Promise((res, rej) => {
  const p = spawn(process.execPath, [bundle, 'bake', keys.join(','), String(i), OUT_DIR], { stdio: ['ignore', 'inherit', 'inherit'] });
  p.on('exit', (c) => (c === 0 ? res() : rej(new Error(`굽기 프로세스 ${i} 실패(${c})`))));
})));
fs.rmSync(tmp, { recursive: true, force: true });

const keys = jobs.map((j) => j.key).filter((k) => fs.existsSync(path.join(OUT_DIR, `${k}.png`))).sort();
fs.writeFileSync(MANIFEST, `/**
 * @file VoxCharManifest.ts
 * @description 358차 — 미리 구운 인물 · 행인 복셀 시트 목록. **자동 생성 — 손으로 고치지 않는다**(\`node tools/bake_vox_chars.mjs\`).
 * 키 = \`VoxSheets.voxSheetKey\`(그림 판 + 모양 해시) · 파일 = \`public/chars/<키>.png\`.
 */
export const VOX_CHAR_VER = '${ver}';
export const VOX_CHAR_FILES: ReadonlySet<string> = new Set([
${keys.map((k) => `  '${k}',`).join('\n')}
]);
`);
const bytes = keys.reduce((a, k) => a + fs.statSync(path.join(OUT_DIR, `${k}.png`)).size, 0);
console.log(`끝 — ${keys.length}장 · ${(bytes / 1e6).toFixed(1)}MB · ${((Date.now() - t0) / 1000).toFixed(0)}초 · 목록 ${path.relative(ROOT, MANIFEST)}`);
