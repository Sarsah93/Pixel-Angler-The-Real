/**
 * @file fp3d_stage_data.mjs
 * @description 372 3D 1인칭 시범 — 게임 지역 설계 격자(`public/data/<지역>/design.json`)에서 낚시 자리 둘레를 잘라
 * 시험장(`docs/artifacts/vox346/play369/fp3d_stage.js` · window.FP3D_STAGE)으로 내보낸다.
 * 지형 칸(5m) · 건물 발자국(층수) · 등대 · 소품 일부(배 · 부표 · 가로등 · 나무 · 바위 · 차)만 싣는다.
 * 373 — 해 자리(위도 · 경도) · 달마다 수온 · 먼 산은 core `buildFp3dStage`와 같은 값(게임 무대와 한 벌). core를 먼저 빌드한다.
 *   node tools/fp3d_stage_data.mjs [지역=sokcho_v2]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildFp3dStage } from '../packages/core/dist/index.js';

const root = resolve(import.meta.dirname, '..');
const region = process.argv[2] || 'sokcho_v2';
const dir = join(root, 'packages/client-pc/public/data', region);
const D = JSON.parse(readFileSync(join(dir, 'design.json'), 'utf8'));
const lights = JSON.parse(readFileSync(join(dir, 'lights.json'), 'utf8'));

/** 자르는 범위(칸) — 속초 = 동명항 · 속초항 두 방파제 · 조도 · 남쪽 시가지까지(3km × 3.1km) */
const CROP = { sokcho_v2: { x0: 330, y0: 0, x1: 930, y1: 620 } }[region];
if (!CROP) throw new Error('자르는 범위가 없는 지역: ' + region);
const { x0, y0, x1, y1 } = CROP;
const inC = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;

const rows = D.terrain.slice(y0, y1).map((r) => r.slice(x0, x1));
const KIND = ['house', 'villa', 'restaurant', 'shop', 'cafe', 'lodging', 'hall', 'stalls', 'bank', 'market', 'fuel', 'terminal', 'pharmacy', 'public'];
const buildings = D.buildings.filter((b) => inC(b.x, b.y)).map((b) => [b.x - x0, b.y - y0, b.w, b.d, b.floors, Math.max(0, KIND.indexOf(b.kind)), b.seed % 9973, b.landmark ? 1 : 0]);
const KEEP = ['lamp', 'streettree', 'tree', 'tree2', 'tree_m1', 'pine', 'bush', 'boat', 'buoys', 'buoy', 'buoy_y', 'searock', 'boulder', 'car', 'flag', 'flag_b', 'flag_y', 'parasol', 'netpile', 'crate', 'bench'];
const props = [];
for (let i = 0; i < D.propList.length; i += 3) {
  const id = D.propIds[D.propList[i]], x = D.propList[i + 1] / 100, y = D.propList[i + 2] / 100;
  if (!KEEP.includes(id) || !inC(x, y)) continue;
  props.push([KEEP.indexOf(id), +(x - x0).toFixed(2), +(y - y0).toFixed(2)]);
}
const L = lights.filter((l) => inC(l.tx, l.ty)).map((l) => ({ x: l.tx - x0, y: l.ty - y0, colour: l.colour, kind: l.kind, name: l.name ?? null }));

/** 낚시 자리 — 등대 둘레에서 테트라포드('k') 2칸 안의 상판('.') 중 등대에 가장 가까운 칸 · 바라보는 쪽(북 0° · 시계 방향) */
const T = (x, y) => rows[y]?.[x] ?? '~';
function standNear(lx, ly, need = 'k') {
  let best = null;
  for (let y = ly - 14; y <= ly + 14; y++) for (let x = lx - 14; x <= lx + 14; x++) {
    if (T(x, y) !== '.') continue;
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (T(x + dx, y + dy) === need) { near = true; break; }
    if (!near) continue;
    const d = Math.hypot(x - lx, y - ly);
    if (d > 2.5 && (!best || d < best.d)) best = { x, y, d };
  }
  return best;
}
const red = L.find((l) => l.colour === 'red');
const green = L.find((l) => l.colour === 'green');
const jodo = L.find((l) => l.name === '조도등대');
const bearing = (ax, ay, bx, by) => (Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI + 360) % 360;
const spots = [];
if (red) {
  const s = standNear(red.x, red.y);
  if (s) {
    spots.push({ id: 'red_sw', name: '빨간 등대 방파제 끝 — 항구 입구 쪽', x: s.x + 0.5, y: s.y + 0.5, facing: Math.round(bearing(s.x, s.y, green.x, green.y)) });
    if (jodo) spots.push({ id: 'red_se', name: '빨간 등대 방파제 끝 — 조도 쪽', x: s.x + 0.5, y: s.y + 0.5, facing: Math.round(bearing(s.x, s.y, jodo.x, jodo.y)) });
    spots.push({ id: 'red_e', name: '빨간 등대 방파제 끝 — 먼바다', x: s.x + 0.5, y: s.y + 0.5, facing: 95 });
  }
}
if (green) {
  const s = standNear(green.x, green.y);
  if (s && red) spots.push({ id: 'green_n', name: '초록 등대 방파제 — 빨간 등대 쪽', x: s.x + 0.5, y: s.y + 0.5, facing: Math.round(bearing(s.x, s.y, red.x, red.y)) });
}

const G = buildFp3dStage({ region, design: { terrain: ['.'] }, standX: 0, standY: 0, facing: 0 });   // 지역 값만 빌린다
const out = { region, tileM: D.tileMeters, x0, y0, W: x1 - x0, H: y1 - y0, rows, buildings, kinds: KIND, props, propIds: KEEP, lights: L, spots , geo: G.geo, sst: G.sst, mountains: G.mountains };
const file = join(root, 'docs/artifacts/vox346/play369/fp3d_stage.js');
writeFileSync(file, `/* 372 — tools/fp3d_stage_data.mjs가 ${region} 설계 격자에서 자동 생성 · 손으로 고치지 않는다 */\nwindow.FP3D_STAGE=${JSON.stringify(out)};\n`);
console.log('→', file, `${(out.W)}×${out.H}칸 · 건물 ${buildings.length} · 소품 ${props.length} · 등대 ${L.length}`, spots);
