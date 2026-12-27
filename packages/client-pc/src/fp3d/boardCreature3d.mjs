/**
 * @file boardCreature3d.mjs
 * @description 409 D — 해루질 놀이판의 생물을 복셀 3D로 그린다(통발 창과 같은 생물 모듈 `voxCreatures`).
 *
 * 사용자 결정(2026-12-27): 「실시간 3D 복셀」 · 「조금 비스듬히(약 20°)」 · 「8종 모두 새로 빚기」.
 *  - 판이 정한 자리 · 크기(긴 변 px)를 그대로 받는다 — 판정 · 손 도구 · 그림자 자리는 옛 그림과 같다.
 *  - 생물은 3D 세상에서 실제로 걷는다(판에서 움직인 px → cm) — 게 발끝이 바닥에 박혀 있다 옮겨지고, 문어 팔이 바닥에 붙는다.
 *  - 보는 각: 위(덮치기 · 줍기 · 당기기 — 수직에서 20° 기울임) · 옆(떼기 — 바위 위 껍데기를 옆에서 20° 위) · 단면(파기 — 땅속을 옆에서).
 *  - 1px — 캔버스 한 칸 = 판 한 칸(늘리지 않는다). 바탕은 투명.
 *
 * 단위: 생물 몸은 cm로 빚어 뿌리를 0.01배(m) — 세상은 m.
 */
import { createCreatureFactory } from './voxCreatures.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 보는 각(바닥에서 올려다본 높이각) */
const ELEV = { top: (70 * Math.PI) / 180, side: (20 * Math.PI) / 180, section: 0 };

/**
 * @param {{ THREE: any, artOf: (key: string) => any, spec: { id: string, isFish?: boolean, sizeCm?: number, sex?: 'M'|'F', berried?: boolean, artKey?: string }, view: 'top'|'side'|'section', upright?: boolean }} env
 */
export function createBoardCreature(env) {
  const THREE = env.THREE;
  const factory = createCreatureFactory({ THREE, artOf: env.artOf });
  if (!factory.has(env.spec.id, !!env.spec.isFish)) return null;
  const c = factory.build(env.spec);
  if (!c) return null;

  const canvas = document.createElement('canvas');
  let CW = 128, CH = 128;
  canvas.width = CW; canvas.height = CH;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(CW, CH, false);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x3a3428, 0.85));
  const sun = new THREE.DirectionalLight(0xfff2dc, 0.75);
  sun.position.set(-0.6, 1.5, 0.9);   // 판 그림의 빛(왼쪽 위)과 같은 쪽
  scene.add(sun);

  // 자세 틀(wrap) — 단면(파기)에서는 몸을 세운다(머리 · 수관이 위)
  const wrap = new THREE.Group();
  const yawG = new THREE.Group();
  scene.add(wrap); wrap.add(yawG); yawG.add(c.root);
  if (env.upright) wrap.rotation.x = -Math.PI / 2;

  // 몸 크기(쉬는 자세) — 긴 변 · 가운데
  // Box3.setFromObject는 InstancedMesh의 칸 자리를 보지 않는다(r128 — 기본 상자 하나만) → 칸 가운데를 직접 훑는다
  const box = new THREE.Box3();
  const measure = () => {
    c.root.updateMatrixWorld(true); box.makeEmpty();
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    c.root.traverse((o) => { if (!o.isInstancedMesh || !o.visible) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); box.expandByPoint(p.setFromMatrixPosition(m)); } });
    return box;
  };
  c.anim(0, { walk: 0, swim: 0, startle: 0, water: 0, held: false, dist: 0, heading: 0, floorY: 0 }, 0.016);
  measure();
  const size0 = box.getSize(new THREE.Vector3()), ctr0 = box.getCenter(new THREE.Vector3());
  const view = env.view;
  // 화면에 보이는 긴 변(m) — 위에서는 바닥 두 축, 옆 · 단면에서는 가로 · 세로
  const longM = view === 'top' ? Math.max(size0.x, size0.z) : Math.max(size0.x, size0.z, size0.y);
  const ctrLocal = wrap.worldToLocal(ctr0.clone());

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  let pxPerM = 100;
  let t = 0, dist = 0, heading = 0, headingTo = 0;
  const pos = new THREE.Vector3();

  /** 캔버스 크기 맞추기(긴 변의 1.7배 · 짝수) */
  function fit(longPx) {
    const want = clamp(Math.ceil(longPx * 1.7 / 2) * 2, 48, 640);
    if (Math.abs(want - CW) > 8) { CW = CH = want; canvas.width = CW; canvas.height = CH; renderer.setSize(CW, CH, false); }
  }

  /**
   * 한 틀 — 판이 정한 긴 변(px) · 움직인 px · 동작
   * @param {number} dt
   * @param {{ longPx: number, dxPx?: number, dyPx?: number, face?: number, walk?: number, startle?: number, held?: boolean, open?: number, threat?: number }} m
   */
  function step(dt, m) {
    t += dt;
    fit(m.longPx);
    pxPerM = m.longPx / Math.max(1e-4, longM);
    // 판에서 움직인 만큼 세상에서도 걷는다(발끝 · 빨판 · 길 따라가기가 땅을 딛는다)
    const dx = (m.dxPx ?? 0) / pxPerM, dz = (m.dyPx ?? 0) / pxPerM;
    if (view === 'top') { pos.x += dx; pos.z += dz; }
    else pos.x += dx;
    dist += Math.hypot(dx, dz) * 100;
    if (m.face !== undefined) headingTo = m.face;
    let d = headingTo - heading; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    heading += d * Math.min(1, dt * 8);
    yawG.position.copy(pos);
    yawG.rotation.y = heading;
    c.anim(t, { walk: m.walk ?? 0, swim: 0, startle: m.startle ?? 0, water: 0, held: !!m.held, dist, heading: 0, floorY: 0, open: m.open ?? 1, threat: m.threat ?? 0 }, dt);
    // 409(2) 12fps — 그림은 1초에 12번만 새로 찍는다(캔버스 크기가 바뀌면 바로). 찍었으면 true(판이 텍스처를 그때만 옮긴다)
    const tk = Math.floor(t * 12);
    if (tk === drawnTk && CW === drawnCW) return false;
    drawnTk = tk; drawnCW = CW;
    placeCam();
    renderer.render(scene, camera);
    return true;
  }
  let drawnTk = -1, drawnCW = -1;

  function placeCam() {
    const target = yawG.localToWorld(new THREE.Vector3(0, 0, 0));
    // 몸 가운데 높이(뿌리 기준) — 자세 틀을 지난 값
    const cy = wrap.localToWorld(ctrLocal.clone()).y;
    target.y = cy;
    const e = ELEV[view], R = 3;
    camera.position.set(target.x, target.y + Math.sin(e) * R, target.z + Math.cos(e) * R);
    camera.up.set(0, 1, 0);
    if (e > 1.5) camera.up.set(0, 0, -1);
    camera.lookAt(target);
    const hw = CW / 2 / pxPerM, hh = CH / 2 / pxPerM;
    camera.left = -hw; camera.right = hw; camera.top = hh; camera.bottom = -hh;
    camera.updateProjectionMatrix();
  }

  /** 지금 화면에 보이는 몸의 크기(px) — 판정 자리 · 그림자 */
  /** 쉬는 자세의 몸 상자(자세 틀 안) — 판정 크기는 이것을 지금 방향으로 비춘 크기(움직임은 따지지 않는다) */
  const restLocal = [];
  for (let i = 0; i < 8; i++) restLocal.push(wrap.worldToLocal(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)));
  function extent() {
    camera.updateMatrixWorld(); wrap.updateMatrixWorld(true);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const p = new THREE.Vector3();
    const yawM = new THREE.Matrix4().makeRotationY(heading);
    for (let i = 0; i < 8; i++) {
      p.copy(restLocal[i]).applyMatrix4(yawM); p.add(pos); wrap.localToWorld(p); p.project(camera);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    return { w: (x1 - x0) / 2 * CW, h: (y1 - y0) / 2 * CH };
  }

  function dispose() {
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch { /* 이미 잃었다 */ }
    scene.traverse((o) => { if (o.material) o.material.dispose(); });
  }

  return { canvas, step, extent, dispose, get size() { return CW; }, creature: c, cStart: (dir) => c.cStart?.(dir) };
}
