// 346(8) 사용자가 편집기로 찍은 눈(코드 넷) → 방향별 눈 도장(기준점 상대) · 8방향 시트
import { createRequire } from 'module';
import { mkdirSync, writeFileSync } from 'fs';
import { makeLook, buildParts, voxelize, STAND } from './model.mjs';
import { renderA, raycast, eyeAnchor, CELL } from './render.mjs';
import { ANIMS } from './anim.mjs';
const require = createRequire(import.meta.url);
const png = require('../lib_png.cjs');
const OUT = '../../docs/artifacts/vox346/faces8/'; mkdirSync(OUT, { recursive: true });
const X0 = 15, Y0 = 2;
const CODES = [
  '눈7|front|short|7,21,O;7,22,O;9,18,s;9,19,d;9,20,d;9,21,s;9,22,s;10,17,s;10,18,s;10,19,s;10,20,s;10,21,s;10,22,s;10,23,s;10,24,s;11,19,s;11,20,s;11,21,s;11,22,L;11,24,s;12,18,s;12,19,s;12,20,s;12,21,L;12,22,W;12,23,W;12,24,W;13,19,s;13,20,s;13,21,L;13,22,P;13,23,P;13,24,p;13,27,d;14,18,s;14,19,s;14,20,s;14,21,L;14,22,P;14,23,P;14,24,p;14,27,d;15,18,s;15,19,s;15,20,s;15,21,s;15,22,s;15,23,s;15,28,d;16,19,s;16,20,s;16,21,s;16,22,s;16,23,s;16,25,d;16,28,d;17,18,s;17,19,s;17,20,s;17,21,s;17,22,s;17,23,s;17,24,s;17,25,d;17,28,d;18,18,s;18,19,s;18,21,s;18,22,s;18,28,d;19,18,s;19,21,L;19,22,P;19,23,P;19,24,p;19,27,d;20,21,L;20,22,P;20,23,P;20,24,p;20,26,s;20,27,d;21,21,L;21,22,W;21,23,W;21,24,W;21,25,s;21,26,s;22,22,L;22,24,s;22,25,s;23,23,s;23,24,s;24,18,s;24,19,d;24,20,d;24,21,s;24,22,s;24,23,d;26,21,O;26,22,O',
  '눈7|side|short|13,27,d;14,28,d;14,29,d;15,28,d;15,29,d;16,26,d;16,28,d;16,29,d;17,26,d;17,27,d;17,28,d;17,29,d;18,26,d;18,27,d;18,28,d;18,29,d;19,22,L;19,24,K;19,26,s;19,27,d;19,28,O;19,29,d;20,21,L;20,22,W;20,23,L;20,24,K;20,26,s;20,27,d;20,29,O;21,20,L;21,21,W;21,22,W;21,23,W;21,25,s;21,26,s;21,27,d;22,20,L;22,21,P;22,22,P;22,23,p;22,24,s;22,25,s;22,27,O;22,28,X;23,22,s;23,23,s;23,24,s;23,27,X;24,22,s',
  '눈7|quarterL|short|9,20,L;9,21,L;10,19,L;10,20,W;10,21,W;10,22,W;11,19,L;11,20,P;11,21,P;11,22,p;15,20,L;15,21,P;15,22,P;15,23,p;16,20,L;16,21,P;16,22,P;16,23,p;17,20,L;17,21,W;17,22,W;17,23,W;18,21,L;18,22,W;18,23,L;19,22,L;19,24,K;20,24,K',
  '눈7|quarter|short|9,22,s;9,23,s;9,24,s;10,22,s;10,23,s;10,24,d;11,22,s;11,23,s;11,24,s;11,25,s;12,20,s;12,21,s;12,22,s;12,23,s;12,24,s;12,28,X;13,18,s;13,19,s;13,20,s;13,21,s;13,22,s;13,23,s;13,24,s;13,25,K;13,28,O;14,18,s;14,19,s;14,20,s;14,21,s;14,22,s;14,23,L;14,24,s;14,25,K;14,28,O;15,18,s;15,19,s;15,20,s;15,21,s;15,22,L;15,23,W;15,24,L;15,28,O;16,19,s;16,20,s;16,21,L;16,22,W;16,23,W;16,24,W;16,27,d;17,19,s;17,20,s;17,21,L;17,22,P;17,23,P;17,24,p;17,26,s;17,27,s;18,21,L;18,22,P;18,23,P;18,24,p;20,23,s;20,25,s;20,26,s;21,24,s;21,26,s;22,20,L;22,21,P;22,22,P;22,23,p;22,24,s;22,26,d;22,27,O;23,17,d;23,20,L;23,21,W;23,22,W;23,23,W;23,24,s;23,25,d;23,27,X;24,17,d;24,18,d;24,19,s;24,21,L;24,22,L;24,25,O',
];
const YAW = { front: 0, quarter: 45, side: 90, quarterL: 315 };
const lookOf = (o) => makeLook(o.sex ?? 'm', { headShape: 'oval2', headForm: 'sd', eyeGap: 3.5, chinMode: 'inside', ...o });
const stamp = {};
for (const code of CODES) {
  const [, view, , px] = code.split('|');
  const b = buildParts(lookOf({ hairStyle: 'short' }), STAND);
  const [ax, ay] = eyeAnchor(b, YAW[view]);
  stamp[view] = px.split(';').map((t) => { const [x, y, c] = t.split(','); return [+x + X0 - ax, +y + Y0 - ay, c]; });
}
writeFileSync(OUT + 'stamp8.json', JSON.stringify(stamp));
const FACE = { eye: 'basic', ew: 3, eh: 4, hl: 'screen', mouth: 'lip', brow: 'none', sideInset: 2, stamp };
const DIRS8 = [0, 45, 90, 135, 180, 225, 270, 315];
function sheet(name, rows, { CW = 34, RH = 30, y0 = 2, x0 = 15, pose = () => STAND } = {}) {
  const W = DIRS8.length * CW, H = rows.length * RH, img = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) img.set([156, 191, 120, 255], i * 4);
  rows.forEach((o, ri) => {
    const look = lookOf(o), b = buildParts(look, pose(o)), vg = voxelize(b);
    DIRS8.forEach((yaw, ci) => {
      const c = renderA(vg, b, look, yaw, { face: { ...FACE, ...(o.face ?? {}) }, rc: raycast(vg, yaw) });
      for (let y = 0; y < RH; y++) for (let x = 0; x < CW; x++) { const s = ((y + y0) * CELL + x + x0) * 4; if (!c[s + 3]) continue; img.set(c.subarray(s, s + 4), ((ri * RH + y) * W + ci * CW + x) * 4); }
    });
  });
  png.encode(W, H, Buffer.from(img.buffer), OUT + name);
}
const HEADS = [{ hairStyle: 'short' }, { hairStyle: 'none', outfit: 'skin' }, { sex: 'f', hairStyle: 'bob' }];
sheet('drawn8.png', HEADS);
sheet('drawn8_side5.png', HEADS.map((h) => ({ ...h, face: { sideAuto: true } })));
sheet('drawn8_noblush.png', HEADS.map((h) => ({ ...h, face: { blush: false } })));
// 걷기 한 바퀴 중 머리가 가장 낮은 · 높은 프레임에서도 눈이 따라가는지
sheet('drawn8_walk.png', [0, 1, 2].map((f) => ({ hairStyle: 'short', f })), { pose: (o) => ANIMS.walk6.pose(o.f) });
console.log('ok', Object.fromEntries(Object.entries(stamp).map(([k, v]) => [k, v.length])));
