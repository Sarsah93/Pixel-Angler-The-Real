/**
 * @file butcher_hand_audit.cjs
 * @description 손질 3D의 두 손 점검(415(2)) — 시범을 도는 동안 0.1초마다 손 겉면의 그물 점이 살 · 칼날 · 자루 · 도마에 파고든 깊이(mm)를 잰다.
 * 칼날은 3mm로 얇아 깊이로는 관통이 안 잡힌다 → 손가락 뼈대가 날 면을 가로지르는지를 「가름」으로 따로 잰다.
 * NODE_PATH=/opt/node-tools/node_modules node tools/butcher_hand_audit.cjs [단계 …]   (전부 약 1분 — 셋으로 나눠 나란히 돈다)
 */
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const R = path.resolve(__dirname, '..'), E = R + '/packages/client-pc/src/fp3d/butcher3d', dir = fs.mkdtempSync(os.tmpdir() + '/butcher-'), LIMIT = 6; // 장갑 · 살이 눌리는 몫까지는 봐준다(mm)
const SEC = { head1: 4, head2: 4, spine: 3, belly: 3, gut: 6, rinse: 4, back: 8, side: 8, lift: 3, done: 1 }, want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SEC);
fs.writeFileSync(dir + '/a.mjs', `
import { createButcher3d } from '${E}/butcher3d.mjs'; import { spineAt } from '${E}/knifeModel.mjs'; import { bladeDist, handleDist } from '${E}/handSolve.mjs';
const T = window.THREE, c = document.createElement('canvas'); c.style.cssText = 'width:320px;height:180px'; document.body.appendChild(c); const E = createButcher3d({ THREE: T, canvas: c, pixelRatio: 1 }), D = E.dev, v = new T.Vector3(), k = new T.Vector3(), BONE = ['손바닥', '검지1', '검지2', '검지3', '중지1', '중지2', '중지3', '약지1', '약지2', '약지3', '소지1', '소지2', '소지3', '엄지1', '엄지2', '엄지3'];
function measure(top, t) { D.scene.updateMatrixWorld(true); const inv = D.knife.group.matrixWorld.clone().invert(); D.fish.begin();
  for (const [n, h] of [['왼손', D.lh], ['오른손', D.rh]]) { const g = h.mesh.geometry.attributes, P = g.position, put = (key, mm, b) => { key = n + ' ' + key; if (mm > (top[key]?.mm ?? 0.5)) top[key] = { mm, at: BONE[b] + ' ' + t.toFixed(1) + '초' }; };
    for (let i = 0; i < P.count; i += 5) { let w = 0, b = 0; for (let q = 0; q < 4; q++) if (g.skinWeight.array[i * 4 + q] > w) { w = g.skinWeight.array[i * 4 + q]; b = g.skinIndex.array[i * 4 + q]; } if (b === 16) continue; v.fromBufferAttribute(P, i); h.mesh.boneTransform(i, v); h.mesh.localToWorld(v); k.copy(v).applyMatrix4(inv); put('살', -10 * D.fish.dist(v), b); put('칼날', -10 * bladeDist(k.x, k.y, k.z), b); put('자루', -10 * handleDist(k.x, k.y, k.z), b); if (Math.abs(v.x) < 33 && Math.abs(v.z) < 18) put('도마', -10 * v.y, b); }
    const pt = (i) => k.setFromMatrixPosition(h.bones[i].matrixWorld).applyMatrix4(inv).toArray(), seg = []; for (let i = 0; i < 5; i++) { const b = 1 + i * 3, a = pt(b + 1), e = pt(b + 2); seg.push([pt(b), a, b], [a, e, b + 1], [e, e.map((q, j) => q + (q - a[j]) * 0.8), b + 2]); if (i < 4) seg.push([pt(16), pt(b), 0]); }
    for (const [a, e, b] of seg) if (a[2] * e[2] < 0) { const s = a[2] / (a[2] - e[2]), x = a[0] + (e[0] - a[0]) * s, y = a[1] + (e[1] - a[1]) * s; if (x > -16.5 && x < 0) put('가름', 10 * (y > 2 ? spineAt((x + 16) / 16) + 0.7 - y : y + 0.7), b); } } }
window.sweep = (id, sec) => { E.jump(id); D.X.demo = { t: 0, all: false, run: true, stage: D.X.i }; const n0 = D.X.i, top = {}; for (let f = 0; f < sec * 30 && D.X.i === n0; f++) { D.step(1 / 30); if (f % 3 === 0) measure(top, f / 30); } return top; }; window.READY = 1;`);
execFileSync(R + '/node_modules/.pnpm/esbuild@0.25.12/node_modules/esbuild/bin/esbuild', [dir + '/a.mjs', '--bundle', '--format=iife', '--outfile=' + dir + '/a.js', '--log-level=warning'], { stdio: 'inherit' });
fs.writeFileSync(dir + '/a.html', `<!doctype html><meta charset=utf-8><body><script src="file://${R}/packages/client-pc/node_modules/three/build/three.min.js"></script><script src="a.js"></script>`);
(async () => {
  const run = async (list) => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), p = await b.newPage(), out = []; p.on('pageerror', (e) => out.push(['오류', { [String(e).slice(0, 200)]: { mm: 99, at: '' } }])); await p.goto('file://' + dir + '/a.html'); await p.waitForFunction('window.READY', null, { timeout: 30000 }); for (const id of list) out.push([id, await p.evaluate(([a, s]) => window.sweep(a, s), [id, SEC[id]])]); await b.close(); return out; };
  const res = (await Promise.all([0, 1, 2].map((k) => want.filter((_, i) => i % 3 === k)).filter((l) => l.length).map(run))).flat(); let bad = 0;
  for (const id of [...want, '오류']) for (const [n, top] of res) if (n === id) console.log(n.padEnd(6), Object.entries(top).map(([key, o]) => { const x = o.mm > LIMIT; bad += x; return `${x ? '!! ' : ''}${key} ${o.mm.toFixed(1)}mm(${o.at})`; }).join(' · ') || '없음');
  console.log(bad ? `어긋남 ${bad}` : `어긋남 없음(${LIMIT}mm 넘는 관통 0)`); fs.rmSync(dir, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
})();
