// 361 시안 — 세워 든 낚싯대: 릴 모양(지금 · 스피닝) · 대 끝에 매단 찌(줄 길이 · 찌 모양) · 걷다 멈출 때 흔들림
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const ROOT = '/home/user/Pixel-Angler-The-Real', SRC = ROOT + '/packages/client-pc/src';
const ESB = fs.readdirSync(ROOT + '/node_modules/.pnpm').filter((n) => n.startsWith('@esbuild+linux-x64')).map((n) => `${ROOT}/node_modules/.pnpm/${n}/node_modules/@esbuild/linux-x64/bin/esbuild`)[0];
const { encode } = (await import(ROOT + '/tools/lib_png.cjs')).default;
const MOCK = SRC + '/__vox361';
fs.rmSync(MOCK, { recursive: true, force: true }); fs.cpSync(SRC + '/vox', MOCK, { recursive: true });
let u = fs.readFileSync(MOCK + '/umbrella.mjs', 'utf8');
// 릴 — globalThis.__reel: 'now' | 'spin'
u = u.replace(`    const reel = add(add(g, scl(U, -1.2)), scl(e1, 1.2));
    caps.push({ a: reel, b: add(reel, scl(e1, 1.2)), r: 1.0, mat: MAT.held2 });`,
`    if (globalThis.__reel === 'spin') {
      // 스피닝 릴 — 대 앞쪽으로 다리(발) · 몸통 · 스풀(대와 나란히) · 옆으로 핸들 · 손잡이 노브
      const foot0 = add(g, scl(U, -2.4)), foot1 = add(foot0, scl(e1, 1.5));
      caps.push({ a: foot0, b: foot1, r: 0.5, mat: MAT.held2 });
      const body = add(foot1, scl(e1, 1.3));
      caps.push({ a: add(body, scl(U, -2.0)), b: add(body, scl(U, 0.0)), r: 1.45, mat: MAT.held });   // 몸통(기어 상자)
      caps.push({ a: add(body, scl(U, 0.5)), b: add(body, scl(U, 2.4)), r: 1.75, mat: MAT.held2 });  // 스풀(줄 감긴 통)
      const hub = add(body, scl(U, -1.0)), arm = add(hub, scl(e2, 2.6));
      caps.push({ a: hub, b: arm, r: 0.45, mat: MAT.held2 });                                      // 핸들 팔
      caps.push({ a: arm, b: add(arm, scl(e1, 1.0)), r: 0.7, mat: MAT.held });                     // 노브
    } else {
      const reel = add(add(g, scl(U, -1.2)), scl(e1, 1.2));
      caps.push({ a: reel, b: add(reel, scl(e1, 1.2)), r: 1.0, mat: MAT.held2 });
    }`);
// 대 끝 칸 자리 기록
u = u.replace(`  const drew = new Uint8Array(N);`, `  const drew = new Uint8Array(N);
  if (u.kind === 'rod') { const tq = projOf(add(u.grip, scl(fr.U, ROD_CARRY.len)), cam); globalThis.__tip = [colOf(tq.sx), rowOf(tq.sy), tq.t]; }`);
fs.writeFileSync(MOCK + '/umbrella.mjs', u);
let vc = fs.readFileSync(MOCK + '/VoxChar.ts', 'utf8');
vc += `
export function __cells(cfg: CharConfig, frames: [string, number][], rows: number[]) {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg), CH = voxCellH(cfg);
  const dy = CHAR_FOOT_Y - GY + Math.round(bodyLift(look) * Math.cos((20 * Math.PI) / 180));
  const out: { cell: Uint8ClampedArray; tip: number[] }[][] = [];
  for (const [anim, i] of frames) {
    const built = buildParts(look, (ANIMS as any)[anim].pose(i)); const vg = voxelize(built);
    out.push(rows.map((row) => { (globalThis as any).__tip = null; const c = voxRecolor(cellOf(vg, built, look, DIRS[row]![1], face, dy, CH), cfg); return { cell: c, tip: (globalThis as any).__tip }; }));
  }
  return { h: CH, out };
}`;
fs.writeFileSync(MOCK + '/VoxChar.ts', vc);
const entry = SRC + '/__rod361.ts';
fs.writeFileSync(entry, `import { defaultAppearance, starterOutfit } from '@tra/core';
import { __cells } from './__vox361/VoxChar.js';
export function cells(reel: string, frames: [string, number][], rows: number[]) { (globalThis as any).__reel = reel;
  const cfg: any = { look: defaultAppearance('m'), outfit: { ...starterOutfit('m'), held: 'rod' } }; return __cells(cfg, frames, rows); }`);
const out = path.resolve('rod361_b.mjs');
try { execFileSync(ESB, [entry, '--bundle', '--platform=node', '--format=esm', '--outfile=' + out, '--loader:.json=json', '--define:import.meta.env=globalThis.__VENV', '--banner:js=globalThis.__VENV={DEV:false,PROD:true};', '--log-level=error'], { stdio: 'inherit' }); }
finally { fs.rmSync(entry, { force: true }); fs.rmSync(MOCK, { recursive: true, force: true }); }
const { cells } = await import(out + '?' + Date.now());
fs.writeFileSync('rod361_cells.json', JSON.stringify({
  idleNow: cells('now', [['idle', 0]], [0, 2, 4, 6]),
  idleSpin: cells('spin', [['idle', 0]], [0, 2, 4, 6]),
  walkSpin: cells('spin', Array.from({ length: 12 }, (_, i) => ['walk12', i]), [2, 0]),
  idleSpinR: cells('spin', [['idle', 0], ['idle', 1], ['idle', 2], ['idle', 3]], [2, 0]),
}, (k, v) => (v instanceof Uint8ClampedArray ? Array.from(v) : v)));
console.log('ok');
