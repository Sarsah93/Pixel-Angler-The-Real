/**
 * @file flatfish_eye_audit.cjs
 * @description 410(5) — 넙치류의 눈 점검. 두 눈(눈동자 칸 둘)이 모두 위로 보이는 면에 있고, 바닥 쪽 면에는 눈 · 그림 색이 하나도 없는가.
 *  「좌광우도」 — 넙치 · 강도다리 · 개서대는 왼 옆면, 도다리 · 문치가자미는 오른 옆면이 위다.
 *  사용: NODE_PATH=/opt/node-tools/node_modules node tools/flatfish_eye_audit.cjs   (어긋남이 있으면 끝 코드 1)
 */
'use strict';
const { runJobs } = require('./lib_trap_page.cjs');

/** [어종 id, 카드 그림, 크기(cm), 위로 보이는 옆면, 배가 얼룩진 몫 %] */
const FISH = [['flatfish', 'halibut', 35, 'L'], ['flounder', 'flounder', 30, 'R'], ['starry_flounder', 'starry_flounder', 35, 'L'], ['frog_flounder', 'frog_flounder', 25, 'R'], ['tonguefish', 'robust_tonguefish', 30, 'L'], ['flatfish', 'halibut', 80, 'L'],
  // 양식 — 배가 얼룩진 몫(%)을 준 것
  ['flatfish', 'halibut', 45, 'L', 60], ['starry_flounder', 'starry_flounder', 30, 'L', 15]];

let bad = 0;
runJobs(FISH, async (page, job) => {
  const r = await page.evaluate(async ([id, art, cm, , stain = 0]) => {
    const { THREE: T } = window.__K, { createCreatureFactory } = await import('./play/voxCreatures.js');
    const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = `art/${art}.png`; });
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const A = { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data };
    const v = createCreatureFactory({ THREE: T, artOf: () => A }).build({ id, isFish: true, sizeCm: cm, stain: stain / 100 });
    v.anim(1, { walk: 0, swim: 0, startle: 0, water: 1, dist: 0, heading: 0, bed: 1 }, 0.1); v.root.updateMatrixWorld(true);
    const up = new Set(), out = { up: 0, down: 0, stain: 0, spot: 0, belly: 0, side: v.ups > 0 ? 'L' : 'R', low: 1e9, eyeY: 1e9 }, m = new T.Matrix4(), p = new T.Vector3();
    v.root.traverse((o) => {
      if (!o.isInstancedMesh) return;
      o.userData.cells.forEach(([i, j, k, , base], n) => {
        o.getMatrixAt(n, m); p.setFromMatrixPosition(m.premultiply(o.matrixWorld)); out.low = Math.min(out.low, p.y);
        if (base === 0x0c0a08) { if (k * v.ups > 0) { up.add(`${i},${j}`); out.eyeY = Math.min(out.eyeY, p.y); } else out.down++; }
        // 턱 · 뚜껑 · 지느러미 조각은 제 자리(z)가 따로다 — 몸통 마디의 바닥 쪽 칸만 본다
        else if (v.joints.includes(o.parent) && k * v.ups < 0) { out.belly++; if (base === 0xb4a284 || base === 0x7c664a) out.spot++; else if (base !== 0xe6e2d8 && base !== 0xcfc9ba) out.stain++; }
      });
    });
    out.up = up.size; return out;
  }, job);
  const spot = Math.round(r.spot / r.belly * 100), want = job[4] ?? 0;
  const say = [Math.abs(spot - want) > want * 0.45 && `얼룩 ${spot}%(준 몫 ${want}%)`, r.up !== 2 && `위 면 눈 ${r.up}개`, r.down && `바닥 면 눈 칸 ${r.down}`, r.stain && `바닥 면 그림 색 ${r.stain}칸`, r.side !== job[3] && `방향 ${r.side}(바른 쪽 ${job[3]})`, r.eyeY <= r.low && '눈이 몸 아래'].filter(Boolean);
  if (say.length) bad++;
  console.log(`${job[0]} ${job[2]}cm · 눈 ${r.up} · ${r.side === 'L' ? '왼쪽' : '오른쪽'} · 얼룩 ${spot}% · ${say.length ? '어긋남: ' + say.join(' · ') : '어긋남 없음'}`);
}, { pages: 3 }).then(() => { process.exitCode = bad ? 1 : 0; });
