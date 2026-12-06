// 362 시안 — 던지기 장면: 손 자리(복셀 낚시 자세)에서 긴 대를 3D 방향으로 뻗어 투영 · 대 길이 두 안
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const ROOT = '/home/user/Pixel-Angler-The-Real', SRC = ROOT + '/packages/client-pc/src';
const ESB = fs.readdirSync(ROOT + '/node_modules/.pnpm').filter((n) => n.startsWith('@esbuild+linux-x64')).map((n) => `${ROOT}/node_modules/.pnpm/${n}/node_modules/@esbuild/linux-x64/bin/esbuild`)[0];
const MOCK = SRC + '/__vox362';
fs.rmSync(MOCK, { recursive: true, force: true }); fs.cpSync(SRC + '/vox', MOCK, { recursive: true });
let m = fs.readFileSync(MOCK + '/model.mjs', 'utf8');
m = m.replace("    if (HK === 'rod') {\n      parts.push(capsule(pt(-3.2), pt(18), 0.95, 0.78, MAT.held, 'held', 3));\n      parts.push(ellipsoid(",
  "    if (HK === 'rod') {\n      globalThis.__hand = [...H]; globalThis.__headC = [...head.o];\n      if (false) parts.push(ellipsoid(");
fs.writeFileSync(MOCK + '/model.mjs', m);
let u = fs.readFileSync(MOCK + '/umbrella.mjs', 'utf8');
u += `\nexport function __proj(p, yawDeg, E, dyOff) { const cam = camOf(yawDeg), q = projOf(p, cam); return { c: q.sx + GX - 0.5, r: q.sy + GY + E + dyOff - 0.5, t: q.t, Yv: q.Yv }; }\n`;
fs.writeFileSync(MOCK + '/umbrella.mjs', u);
let vc = fs.readFileSync(MOCK + '/VoxChar.ts', 'utf8');
vc = vc.replace("import { drawUmbrella", "import { __proj, drawUmbrella");
vc += `
export function __frames(cfg: CharConfig, frames: [string, number][], yaws: number[], dirs: number[][]) {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg), CH = voxCellH(cfg), E = CH - CELL;
  const dy = CHAR_FOOT_Y - GY + Math.round(bodyLift(look) * Math.cos((20 * Math.PI) / 180));
  return frames.map(([anim, i], fi) => { (globalThis as any).__hand = null;
    const built = buildParts(look, (ANIMS as any)[anim].pose(i)); const vg = voxelize(built);
    const H = (globalThis as any).__hand, hc = (globalThis as any).__headC, d = dirs[fi]!;
    return yaws.map((yaw) => ({ cell: Array.from(voxRecolor(cellOf(vg, built, look, yaw, face, dy, CH), cfg)), h: CH,
      hand: H ? __proj(H, yaw, E, dy) : null, head: hc ? __proj(hc, yaw, E, dy) : null,
      dirEnd: H ? __proj([H[0] + d[0] * 10, H[1] + d[1] * 10, H[2] + d[2] * 10], yaw, E, dy) : null })); });
}`;
fs.writeFileSync(MOCK + '/VoxChar.ts', vc);
const entry = SRC + '/__cast362.ts';
fs.writeFileSync(entry, `import { defaultAppearance, starterOutfit } from '@tra/core';
import { __frames } from './__vox362/VoxChar.js';
export function run(frames: any, yaws: number[], dirs: number[][]) { const cfg: any = { look: defaultAppearance('m'), outfit: { ...starterOutfit('m'), held: 'rod' } }; return __frames(cfg, frames, yaws, dirs); }`);
const out = path.resolve('cast_b.mjs');
try { execFileSync(ESB, [entry, '--bundle', '--platform=node', '--format=esm', '--outfile=' + out, '--loader:.json=json', '--define:import.meta.env=globalThis.__VENV', '--banner:js=globalThis.__VENV={DEV:false,PROD:true};', '--log-level=error'], { stdio: 'inherit' }); }
finally { fs.rmSync(entry, { force: true }); fs.rmSync(MOCK, { recursive: true, force: true }); }
const { run } = await import(out + '?' + Date.now());
// 낚시 자세 — 0 쥐기(기다림) · 1 젖힘 · 2 던짐 · 3 · 4 감기. 대 방향은 몸 틀(앞 = +y · 위 = +z · 그 사람의 오른쪽 = −x)
const N = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const DIRS = [N([0.1, 0.8, 0.6]), N([0.15, -0.55, 0.82]), N([0.05, 0.75, 0.66]), N([0.05, 0.95, 0.3]), N([0.05, 0.95, 0.3])];
const res = run([0, 1, 2, 3, 4].map((i) => ['fish', i]), [0, 45, 90, 135, 180, 225, 270, 315], DIRS);
fs.writeFileSync('cast_frames.json', JSON.stringify(res)); console.log('ok', res.length, res[0].length);
