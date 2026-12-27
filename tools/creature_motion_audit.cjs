#!/usr/bin/env node
/**
 * 생물 움직임 점검(409(7)) — 복셀 생물이 운동학 · 동역학 규칙을 지키는지 숫자로 잰다. 약 30초.
 *
 *   NODE_PATH=/opt/node-tools/node_modules node tools/creature_motion_audit.cjs [생물,생물]
 *
 * 생물마다 원을 그리며 걷고 · 헤엄치고 · 놀라게 하고(12fps 그림 박자 · 켠 지 100초 뒤 — 위상 튐은 오래 켜야 드러난다) 아래를 잰다.
 *  걷는 다리: 디딘 발 미끄러짐 · 발이 목표에 못 미친 몫(IK) · 발 드는 높이 · 디딘 발 수 · 무게 가운데가 디딘 발 다각형 안인가 · 무릎 각
 *  긴 몸: 기는 동안 몸이 옆으로 쓸리는 몫(머리 빠르기 = 1)
 *  물고기: 꼬리 폭(몸길이 = 1) · 스트로우할 수(꼬리 폭 × 박자 ÷ 빠르기 — 실제 0.2 ~ 0.4)
 *  모두: 바닥 뚫기 · 한 박자에 몸 칸이 튄 거리(몸 크기 = 1)
 * 어긋난 것이 있으면 끝날 때 종료 코드 1.
 */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'packages/client-pc/src/fp3d'), PAGE = path.join(ROOT, 'docs/mockups/trap_voxel_preview.html');
const three = [path.join(ROOT, 'node_modules/.pnpm/node_modules/three/build/three.min.js'), path.join(ROOT, 'packages/client-pc/node_modules/three/build/three.min.js')].find((f) => fs.existsSync(f));
const HOOK = "build(); pickCrit('crabF');";
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') {
    const h = fs.readFileSync(PAGE, 'utf8'); if (!h.includes(HOOK)) throw new Error('시안 페이지의 시작 줄이 바뀌었습니다: ' + HOOK);
    r.setHeader('Content-Type', 'text/html; charset=utf-8'); return r.end('<!doctype html><meta charset=utf-8>' + h.replace(HOOK, 'window.__K = { fac, C, THREE };'));   // 화면은 돌리지 않는다(재기만)
  }
  const m = /^\/play\/(\w+)\.js$/.exec(u);
  if (m && fs.existsSync(path.join(SRC, m[1] + '.mjs'))) { r.setHeader('Content-Type', 'text/javascript'); return r.end(fs.readFileSync(path.join(SRC, m[1] + '.mjs'), 'utf8').replace(/\.mjs'/g, ".js'")); }
  // 몸은 도감 그림으로 빚는다 — 게임이 싣는 그림을 그대로 준다
  const a = /^\/art\/(\w+)\.png$/.exec(u), f = a && ['forage', 'fish'].map((d) => path.join(ROOT, 'packages/client-pc/public', d, a[1] + '.png')).find((x) => fs.existsSync(x));
  if (f) { r.setHeader('Content-Type', 'image/png'); return r.end(fs.readFileSync(f)); }
  r.statusCode = 404; r.end();
});

/** 페이지 안에서 — 한 생물 · 한 동작 */
function measure([key, mode]) {
  const { fac, C, THREE: T } = window.__K, r = C[key], fish = r[5] === 'fish', size = r[3];
  const c = fac.build({ id: r[1], isFish: !!r[2], sizeCm: size, sex: r[8], berried: !!r[9], artKey: r[4] });
  if (mode === 'swim' && !c.canSwim) return null;
  new T.Scene().add(c.root);
  const moving = mode !== 'startle', v = (mode === 'swim' ? c.swimV : mode === 'walk' ? c.walkV : 0) * 0.01, R = key === 'conger' || key === 'hag' || key === 'pike' ? 4 : 0.6, dt = 1 / 12;
  const W = (o) => o.getWorldPosition(new T.Vector3()).multiplyScalar(100), M = new T.Matrix4(), p = new T.Vector3(), inv = new T.Matrix4(), meshes = [];
  c.root.traverse((m) => { if (m.isInstancedMesh && m.visible) meshes.push(m); });
  const out = { low: 0, jump: 0 }, tail = [], side = []; let ang = 0, dist = 0, cells0 = null, feet0 = null, spine0 = null, unstable = 0, frames = 0;
  const spine = () => { const q = []; let j = c.body; while (j) { q.push(W(j)); j = j.children.find((x) => x.type === 'Group' && Math.abs(x.position.x) > 0.5 && x.position.y === 0 && x.position.z === 0); } return q; };
  for (let f = 0; f < 84; f++) {
    ang += v * dt / R; dist += v * dt * 100;
    c.root.position.set(Math.cos(ang) * R, mode === 'swim' ? 1 : 0, Math.sin(ang) * R);
    const tang = Math.atan2(-Math.sin(ang), Math.cos(ang));
    c.root.rotation.y = tang + (c.sideways && mode !== 'swim' ? Math.PI / 2 : 0) + (c.jet && mode === 'swim' ? Math.PI : 0);
    c.anim(100 + (f + 0.5) / 12, { walk: mode === 'walk' ? 1 : 0, swim: mode === 'swim' ? 1 : 0, startle: mode === 'startle' ? 1 : 0, water: mode === 'swim' || (fish && mode === 'walk') ? 1 : 0, dist, heading: tang, floorY: 0 }, dt);
    c.root.updateMatrixWorld(true); inv.copy(c.root.matrixWorld).invert();
    const cells = [], com = new T.Vector3(); let lo = 1e9;
    for (const m of meshes) for (let i = 0; i < m.count; i += 5) { m.getMatrixAt(i, M); M.premultiply(m.matrixWorld); p.setFromMatrixPosition(M); com.add(p); lo = Math.min(lo, p.y); p.applyMatrix4(inv); cells.push(p.x, p.y, p.z); }
    com.multiplyScalar(300 / cells.length);
    const feet = c.gait?.standing() ? c.gait.feet().map((q) => ({ on: q.on, at: q.at.clone().multiplyScalar(100), tip: W(q.L.joints[q.L.joints.length - 1]), hip: W(q.L.joints[0]), knee: W(q.L.joints[1]) })) : null;
    const sp = r[5] === 'eel' && mode === 'walk' ? spine() : null;
    if (f >= 24) {
      frames++;
      if (mode !== 'swim') out.low = Math.min(out.low, lo * 100);
      for (let i = 0; i < cells.length; i += 3) out.jump = Math.max(out.jump, Math.hypot(cells[i] - cells0[i], cells[i + 1] - cells0[i + 1], cells[i + 2] - cells0[i + 2]) / size);
      if (feet && feet0) {
        const on = feet.filter((q) => q.on);
        out.minFeet = Math.min(out.minFeet ?? 99, on.length);
        feet.forEach((q, i) => {
          out.lift = Math.max(out.lift ?? 0, q.tip.y / size); out.miss = Math.max(out.miss ?? 0, q.tip.distanceTo(q.at));
          const o = feet0[i]; if (q.on && o.on && q.at.distanceTo(o.at) < 1e-6) out.slip = Math.max(out.slip ?? 0, Math.hypot(q.tip.x - o.tip.x, q.tip.z - o.tip.z) * 12);
          const kn = q.hip.clone().sub(q.knee).angleTo(q.tip.clone().sub(q.knee)) * 57.3; out.knee = [Math.min(out.knee?.[0] ?? 999, kn), Math.max(out.knee?.[1] ?? 0, kn)];
        });
        const a = on.map((q) => Math.atan2(q.tip.z - com.z, q.tip.x - com.x)).sort((x, y) => x - y); let gap = 0;
        a.forEach((x, i) => { gap = Math.max(gap, i ? x - a[i - 1] : x - a[a.length - 1] + Math.PI * 2); }); if (gap > Math.PI) unstable++;
      }
      if (sp) for (let i = 1; i < sp.length - 1; i++) { const t = sp[i - 1].clone().sub(sp[i + 1]).setY(0).normalize(), d = sp[i].clone().sub(spine0[i]).setY(0), al = d.dot(t); side.push(Math.sqrt(Math.max(0, d.lengthSq() - al * al)) / (v * dt * 100)); }
      if (fish && mode === 'swim') { let z = 0; for (let i = 0; i < cells.length; i += 3) if (cells[i + 2] < cells[z + 2]) z = i; tail.push(cells[z]); }
    }
    cells0 = cells; feet0 = feet; spine0 = sp;
  }
  if (out.minFeet !== undefined) out.unstable = unstable / frames;
  if (side.length) { side.sort((a, b) => a - b); out.side = side[side.length >> 1]; }
  if (tail.length && r[1] !== 'flatfish') {
    const mean = tail.reduce((a, b) => a + b, 0) / tail.length, A = Math.max(...tail) - Math.min(...tail); let cross = 0; tail.forEach((x, i) => { if (i && (x - mean) * (tail[i - 1] - mean) < 0) cross++; });
    out.tail = A / size; out.St = cross / 2 / (tail.length / 12) * A / (v * 100);
  }
  return out;
}

/** 어긋남 — [값 이름, 조건(참이면 정상), 설명] */
const RULES = [
  ['slip', (x) => x < 0.1, '디딘 발이 미끄러진다(cm/초)'], ['miss', (x) => x < 0.1, '발끝이 디딜 자리에 못 닿는다(cm)'], ['lift', (x) => x < 0.2, '발을 너무 높이 든다(몸 크기 배)'],
  ['minFeet', (x) => x >= 3, '디딘 발이 셋보다 적다'], ['unstable', (x, k) => x === 0 || k === 'shrimp', '무게 가운데가 디딘 발 밖(시간 몫)'],   // 새우는 배를 물에 띄우고 걷는다
  ['side', (x) => x < 0.2, '기는 몸이 옆으로 쓸린다(빠르기 배)'], ['tail', (x) => x < 0.3, '꼬리 폭이 너무 크다(몸길이 배)'], ['St', (x) => x > 0.15 && x < 0.45, '스트로우할 수가 물고기답지 않다'],
  ['low', (x, k, size) => x > -Math.max(0.15, size * 0.02), '바닥을 뚫는다(cm)'],
  ['jump', (x, k, s, mode) => x < (mode === 'startle' ? 0.6 : k === 'octo' || k === 'nakji' || k === 'big' ? 0.8 : 0.35), '한 박자에 튄다(몸 크기 배)'],
];

(async () => {
  await new Promise((ok) => srv.listen(0, ok));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async () => {
    const p = await b.newPage(); p.on('pageerror', (e) => console.log('페이지 오류', String(e)));
    await p.route('https://cdnjs.cloudflare.com/**', (rt) => rt.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(three) }));
    await p.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.__K, null, { timeout: 120000 }); return p;
  };
  const pages = await Promise.all([open(), open(), open()]);
  const all = await pages[0].evaluate(() => Object.fromEntries(Object.entries(window.__K.C).map(([k, r]) => [k, [r[0], r[3]]])));
  const keys = process.argv[2] ? process.argv[2].split(',') : Object.keys(all).filter((k) => k !== 'crabM');
  const jobs = keys.flatMap((k) => ['walk', 'swim', 'startle'].map((m) => [k, m])), rows = [];
  await Promise.all(pages.map(async (p) => { for (let j; (j = jobs.shift());) { const o = await p.evaluate(measure, j); if (o) rows.push([...j, o]); } }));
  let bad = 0;
  rows.sort((a, c) => keys.indexOf(a[0]) - keys.indexOf(c[0]));
  for (const [k, m, o] of rows) {
    const [name, size] = all[k], fails = RULES.filter(([f, ok]) => o[f] !== undefined && !ok(o[f], k, size, m)); bad += fails.length;
    const show = Object.entries(o).map(([f, x]) => `${f}=${Array.isArray(x) ? x.map((y) => Math.round(y)).join('~') : +x.toFixed(2)}`).join(' ');
    console.log(`${fails.length ? 'X ' : 'ok'} ${name} ${{ walk: '걷기', swim: '헤엄', startle: '놀람' }[m]}  ${show}${fails.map(([f, , d]) => `\n     ↳ ${d}: ${+(+o[f]).toFixed(2)}`).join('')}`);
  }
  console.log(bad ? `어긋남 ${bad}` : '어긋남 없음');
  await b.close(); srv.close(); process.exitCode = bad ? 1 : 0;
})();
