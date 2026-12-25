/**
 * @file trapPeek3d.mjs
 * @description 409 걷어 올린 통발 — 문을 열고 선별 바구니에 쏟아 하나씩 고른다(three r128 — 1인칭 엔진과 같은 판).
 *
 * 408(2)에서는 사진 판 그림 두 장(등 · 배)을 눕혀 돌렸다 — 사용자 리포트
 * 「2D 그림을 돌리는 것 같다 … 실제 살아 있는 생물처럼」으로 복셀 생물(`voxCreatures.mjs`)로 바꿨다.
 *  1. 닫힌 통발 — 안의 것들이 그물 안에서 움직인다(게는 옆으로 · 문어는 그물에 붙는다)
 *  2. 쏟기 — 통발을 들어 기울이면 미끄러운 것부터 쏟아진다(장어 · 물고기 · 새우)
 *  3. 흔들기 — 붙어 버티는 것(게 다리 · 문어 빨판 · 고둥 발)은 흔든 몫이 쌓여야 떨어진다(core `trapClingHold`)
 *  4. 바구니 — 게는 손 쪽으로 돌아 집게를 쳐든다(손이 등 뒤로 가면 안 물린다) · 문어는 가장자리로 기어 넘어간다 ·
 *     새우는 튀고 · 물고기는 옆으로 누워 퍼덕이고 · 장어는 미끄러지듯 기고 · 고둥은 손이 오면 움츠린다
 *  5. 집어 든 것은 눈앞에 띄워 돌려 본다(뒤집으면 배딱지 · 알)
 *
 * 렌더만 한다 — 판정(물림 · 빠져나가는 시간 · 붙어 버팀 · 흔든 몫)은 core `TrapHandling`이 한다.
 * 그린 캔버스는 게임(`ui/TrapPeekPanel`)이 매 프레임 Phaser 텍스처로 옮긴다(1px — 늘리지 않는다).
 * 복셀 설계도가 없는 생물(또는 그림이 없을 때)은 옛 판 그림으로 선다.
 */
import { createCreatureFactory } from './voxCreatures.mjs';

/**
 * @param {object} env
 * @param {any} env.THREE
 * @param {number} env.w
 * @param {number} env.h
 * @param {'crab'|'drum'|'spring'|'shrimp'|'eel'|'fish'|'pot'|'pvc'|'cuttle'} env.trap
 * @param {any[]} env.items
 * @param {(key: string) => ({ w: number, h: number, d: Uint8ClampedArray } | null)} [env.artOf]
 * @param {() => number} [env.rng]
 * @param {boolean} [env.bare]
 */
export function createTrapPeek(env) {
  const THREE = env.THREE, W = env.w, H = env.h, rng = env.rng ?? Math.random;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  // bare = 통발만(바닥 · 바구니 없이 투명 바탕) — 아이템 그림을 3D 모양에서 찍을 때(`tools/trap_art_from3d.cjs`)
  const bare = !!env.bare;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: bare, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x1b2328, bare ? 0 : 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, W / H, 0.02, 20);
  scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x3a3428, 0.85));
  const sun = new THREE.DirectionalLight(0xfff2dc, 0.7);
  sun.position.set(0.6, 1.4, 0.8);
  scene.add(sun);

  const nearest = (tex) => { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; return tex; };
  const canvasTex = (cv) => nearest(new THREE.CanvasTexture(cv));
  const solid = (c) => new THREE.MeshLambertMaterial({ color: c });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

  // ── 바닥(물가 콘크리트 · 물기) ──
  const deckCv = document.createElement('canvas'); deckCv.width = 64; deckCv.height = 64;
  {
    const c = deckCv.getContext('2d'), img = c.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i++) {
      const n = (Math.sin(i * 12.9898) * 43758.5453) % 1, v = 150 + Math.floor(Math.abs(n) * 18);
      const wet = ((i % 64) - 30) ** 2 + ((i >> 6) - 34) ** 2 < 500 ? -26 : 0;
      img.data[i * 4] = v + wet; img.data[i * 4 + 1] = v + 2 + wet; img.data[i * 4 + 2] = v + 6 + wet; img.data[i * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }
  const deckTex = canvasTex(deckCv); deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping; deckTex.repeat.set(4, 4);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshLambertMaterial({ map: deckTex }));
  deck.rotation.x = -Math.PI / 2;
  scene.add(deck);

  // ── 선별 바구니(푸른 플라스틱 어상자 — 얕은 테두리) ──
  const TRAY = { x: 0.46, z: 0.32, rim: 0.06, floor: 0.018 };
  const trayG = new THREE.Group();
  scene.add(trayG);
  {
    const blue = solid(0x2f6fa6), dark = solid(0x24587f), t = 0.014;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(TRAY.x * 2, TRAY.floor, TRAY.z * 2), solid(0x3a7cb4));
    floor.position.y = TRAY.floor / 2; trayG.add(floor);
    const wall = (sx, sz, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, TRAY.rim, sz), blue); m.position.set(x, TRAY.rim / 2, z); trayG.add(m); };
    wall(TRAY.x * 2 + t * 2, t, 0, -TRAY.z - t / 2); wall(TRAY.x * 2 + t * 2, t, 0, TRAY.z + t / 2);
    wall(t, TRAY.z * 2, -TRAY.x - t / 2, 0); wall(t, TRAY.z * 2, TRAY.x + t / 2, 0);
    // 바닥 물빠짐 홈
    for (let i = -3; i <= 3; i++) { const g = new THREE.Mesh(new THREE.BoxGeometry(TRAY.x * 1.8, 0.002, 0.008), dark); g.position.set(0, TRAY.floor + 0.001, i * TRAY.z * 0.26); trayG.add(g); }
  }

  // ── 그물눈 텍스처 ──
  const netTex = (col, step, holeAlpha = 0) => {
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
    const c = cv.getContext('2d');
    if (holeAlpha > 0) { c.fillStyle = `rgba(20,22,24,${holeAlpha})`; c.fillRect(0, 0, 32, 32); }
    c.fillStyle = col;
    for (let i = 0; i < 32; i += step) { c.fillRect(i, 0, 1, 32); c.fillRect(0, i, 32, 1); }
    const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const netMat = (col, step, rx, ry, holeAlpha = 0) => {
    const map = netTex(col, step, holeAlpha); map.repeat.set(rx, ry);
    return new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: holeAlpha > 0 ? 0 : 0.4, side: THREE.DoubleSide, depthWrite: holeAlpha === 0, opacity: 1 });
  };
  /** 꼬인 밧줄 — 비스듬한 줄무늬(노랑 · 파랑) */
  const ropeMatOf = (lit, dark) => {
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 4;
    const c = cv.getContext('2d');
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y * 2) % 4 < 2 ? lit : dark; c.fillRect(x, y, 1, 1); }
    const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(24, 1);
    return new THREE.MeshLambertMaterial({ map: t });
  };
  const ropeMat = ropeMatOf('#e0b830', '#a88418');

  // ── 통발 — 문(쏟는 쪽)은 +x ──
  const trapG = new THREE.Group();
  const trapBody = new THREE.Group();   // 통발 모양(기울이면 같이 돈다 · 든 것은 이 안에 있다)
  trapG.add(trapBody);
  scene.add(trapG);
  /** 안쪽 걸음 경계 · 바닥 높이(통발 좌표) */
  let bounds = { x: 0.2, z: 0.1 }, floorY = 0.012, isPot = false, baitCage = null, trapH = 0.24;
  /** 안쪽 빈 곳(통발 좌표) — 긴 몸이 벽을 따라 누울 길 · 문어 팔끝이 붙을 자리를 이것으로 가둔다 */
  let inner = null;
  const bar = (x, y, z, sx, sy, sz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); trapBody.add(m); return m; };
  const tr = env.trap;
  if (tr === 'crab') {
    const Wd = 0.62, D = 0.44, Ht = 0.24, frame = solid(0x6c7a64), t = 0.012;
    for (const y of [t / 2, Ht]) { bar(0, y, -D / 2, Wd, t, t, frame); bar(0, y, D / 2, Wd, t, t, frame); bar(-Wd / 2, y, 0, t, t, D, frame); bar(Wd / 2, y, 0, t, t, D, frame); }
    for (const x of [-Wd / 2, Wd / 2]) for (const z of [-D / 2, D / 2]) bar(x, Ht / 2, z, t, Ht, t, frame);
    const nm = netMat('#3f8a54', 4, 4, 2);
    const side = (w, h2, x, y, z, ry, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), nm); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); trapBody.add(m); };
    side(Wd, Ht, 0, Ht / 2, -D / 2, 0); side(Wd, Ht, 0, Ht / 2, D / 2, 0);
    side(D, Ht, -Wd / 2, Ht / 2, 0, Math.PI / 2); side(D, Ht, Wd / 2, Ht / 2, 0, Math.PI / 2);
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(Wd, D), netMat('#4c9a60', 7, 3, 2)); m.position.set(0, Ht, 0); m.rotation.x = -Math.PI / 2; trapBody.add(m); }
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(Wd, D), nm); m.position.set(0, 0.004, 0); m.rotation.x = -Math.PI / 2; trapBody.add(m); }
    for (const s of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.13, 10, 1, true), netMat('#2f6e42', 3, 3, 1));
      cone.rotation.x = s * Math.PI / 2; cone.position.set(0, 0.09, s * (D / 2 - 0.06));
      trapBody.add(cone);
    }
    baitCage = bar(0, Ht - 0.06, 0, 0.07, 0.07, 0.07, solid(0xd8a040));
    bounds = { x: Wd / 2 - 0.07, z: D / 2 - 0.08 }; trapH = Ht; inner = { type: 'box', hx: Wd / 2 - 0.02, hz: D / 2 - 0.02, h: Ht };
  } else if (tr === 'pot' || tr === 'pvc') {
    isPot = true;
    const L = tr === 'pot' ? 0.34 : 0.4, R = tr === 'pot' ? 0.14 : 0.09;
    let geo;
    if (tr === 'pot') {
      const prof = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12, r = u < 0.08 ? 0.02 + u * 1.2 : u > 0.86 ? 0.075 + (1 - u) * 0.1 : R * Math.sin(Math.PI * (0.2 + u * 0.75));
        prof.push(new THREE.Vector2(Math.max(0.02, r), u * L - L / 2));
      }
      geo = new THREE.LatheGeometry(prof, 14);
    } else {
      geo = new THREE.CylinderGeometry(R, R, L, 14, 1, true);
    }
    const body = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: tr === 'pot' ? 0xa65a34 : 0x8c9296, side: THREE.DoubleSide }));
    body.rotation.z = -Math.PI / 2;   // 입이 +x
    body.position.y = R;
    trapBody.add(body);
    if (tr === 'pvc') {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(R, 14), solid(0x6c7276));
      cap.rotation.y = Math.PI / 2; cap.position.set(-L / 2, R, 0);
      trapBody.add(cap);
    }
    const inner = new THREE.Mesh(new THREE.CircleGeometry(R * 0.7, 12), new THREE.MeshBasicMaterial({ color: 0x0c0806 }));
    inner.rotation.y = -Math.PI / 2; inner.position.set(-L * 0.35, R, 0);
    trapBody.add(inner);
    floorY = 0.03; bounds = { x: L / 2 - 0.06, z: 0.02 }; trapH = R * 2; inner = { type: 'tube', hx: L / 2 - 0.03, R: R * 0.85, cy: R };
  } else if (tr === 'drum') {
    // 기본 게 통발 — 납작한 북 모양 접이식(검정 테 둘 · 녹색 그물 · 옆면 깔때기 입구 둘 · 위 줄 고리)
    const R = 0.28, Ht = 0.17;
    const nm = netMat('#3f8a54', 4, 10, 2);
    const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R, Ht, 20, 1, true), nm); side.position.y = Ht / 2; trapBody.add(side);
    for (const y of [0.006, Ht]) { const r = new THREE.Mesh(new THREE.TorusGeometry(R, 0.009, 4, 22), solid(0x1e2022)); r.rotation.x = Math.PI / 2; r.position.y = y; trapBody.add(r); }
    for (const y of [0.004, Ht]) { const m = new THREE.Mesh(new THREE.CircleGeometry(R, 20), netMat('#3f8a54', 5, 6, 6)); m.rotation.x = -Math.PI / 2; m.position.y = y; trapBody.add(m); }
    for (const sd of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 10, 1, true), netMat('#2f6e42', 3, 3, 1));
      cone.rotation.x = sd * Math.PI / 2; cone.position.set(0, Ht * 0.5, sd * (R - 0.055)); trapBody.add(cone);
    }
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 4, 10), solid(0xd8c8a0)); loop.position.set(0, Ht + 0.03, 0); trapBody.add(loop);
    baitCage = bar(0, Ht - 0.05, 0, 0.06, 0.06, 0.06, solid(0xd8a040));
    bounds = { x: R * 0.62, z: R * 0.62 }; floorY = 0.01; trapH = Ht; inner = { type: 'round', R: R - 0.02, h: Ht };
  } else if (tr === 'spring') {
    // 원통 접이식 통발(사용자 사진) — 세로로 선 검정 그물 원통 · 스프링 고리 대여섯 · 위 · 아래 테에 파란 밧줄 ·
    //   위 테에서 안쪽 아래로 늘어진 깔때기 입구 · 아래 테의 빨간 고리(여기를 풀어 쏟는다) · 옆을 따라 내려가는 초록 끈
    const R = 0.19, Ht = 0.44, rings = 5;
    const net = netMat('#1e2022', 4, 9, 4, 0.22);
    // 고리 사이 그물은 살짝 안으로 처진다(스프링 고리가 바깥을 받친다)
    const prof = [];
    for (let i = 0; i <= rings * 4; i++) { const u = i / (rings * 4), sag = Math.sin((u * rings) * Math.PI) ** 2 * 0.012; prof.push(new THREE.Vector2(R - sag, u * Ht)); }
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), net); trapBody.add(body);
    const blueRope = ropeMatOf('#5a6ad0', '#2a3478');
    for (let k = 0; k <= rings; k++) {
      const y = (k / rings) * Ht, top = k === rings, bot = k === 0;
      const r = new THREE.Mesh(new THREE.TorusGeometry(R, top || bot ? 0.011 : 0.004, 5, 22), top || bot ? blueRope : solid(0x3a3c40));
      r.rotation.x = Math.PI / 2; r.position.y = y + (bot ? 0.008 : 0); trapBody.add(r);
    }
    { const m = new THREE.Mesh(new THREE.CircleGeometry(R, 20), netMat('#1e2022', 4, 7, 7, 0.22)); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; trapBody.add(m); }
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.95, 0.045, Ht * 0.55, 18, 1, true), netMat('#26282a', 3, 6, 3, 0.3));
    funnel.position.y = Ht - Ht * 0.275; trapBody.add(funnel);
    const clip = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 4, 10), solid(0xd02a22)); clip.position.set(R + 0.004, 0.012, 0); clip.rotation.y = Math.PI / 2; trapBody.add(clip);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, Ht, 3), solid(0x3aa078)); cord.position.set(-R * 0.7, Ht / 2, R * 0.71); trapBody.add(cord);
    bounds = { x: R * 0.6, z: R * 0.6 }; floorY = 0.012; trapH = Ht; inner = { type: 'round', R: R - 0.025, h: Ht };
  } else if (tr === 'cuttle') {
    // 갑오징어 통발(사용자 사진) — 위가 좁은 원뿔대 · 검정 그물 · 위 · 아래 테에 노란 밧줄 · 가운데 테 · 짙은 세로 기둥 · 윗면 가운데 깔때기 입구
    const Rb = 0.3, Rt = 0.19, Ht = 0.36;
    const net = new THREE.Mesh(new THREE.CylinderGeometry(Rt, Rb, Ht, 18, 1, true), netMat('#26282a', 4, 8, 3, 0.35));
    net.position.y = Ht / 2; trapBody.add(net);
    const ring = (r, y, mat, tube) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 5, 22), mat); m.rotation.x = Math.PI / 2; m.position.y = y; trapBody.add(m); };
    ring(Rb, 0.012, ropeMat, 0.016); ring(Rt, Ht, ropeMat, 0.014); ring((Rb + Rt) / 2, Ht / 2, solid(0x2a2c2e), 0.006);
    const postMat = solid(0x30302c);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, b = new THREE.Vector3(Math.cos(a) * Rb, 0, Math.sin(a) * Rb), tp = new THREE.Vector3(Math.cos(a) * Rt, Ht, Math.sin(a) * Rt);
      const len = b.distanceTo(tp), m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 4), postMat);
      m.position.copy(b.clone().add(tp).multiplyScalar(0.5)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tp.clone().sub(b).normalize());
      trapBody.add(m);
    }
    const top = new THREE.Mesh(new THREE.RingGeometry(0.09, Rt, 18), netMat('#26282a', 4, 4, 4, 0.35)); top.rotation.x = -Math.PI / 2; top.position.y = Ht; trapBody.add(top);
    const funnel = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 14, 1, true), netMat('#1c1e20', 3, 4, 2, 0.4)); funnel.rotation.x = Math.PI; funnel.position.y = Ht - 0.07; trapBody.add(funnel);
    { const m = new THREE.Mesh(new THREE.CircleGeometry(Rb, 18), netMat('#26282a', 4, 6, 6, 0.35)); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; trapBody.add(m); }
    bounds = { x: Rb * 0.62, z: Rb * 0.62 }; floorY = 0.012; trapH = Ht; inner = { type: 'round', R: Rt - 0.02, h: Ht };
  } else {
    const L = tr === 'eel' ? 0.75 : tr === 'fish' ? 0.6 : 0.42, R = tr === 'eel' ? 0.075 : tr === 'fish' ? 0.2 : 0.14;
    const col = tr === 'eel' ? '#202326' : tr === 'fish' ? '#3c6a58' : '#3a5a8a';
    const mat = tr === 'eel' ? netMat('#3a3e42', 3, 8, 2, 0.38) : netMat(col, 4, 6, 2);   // 장어 통 — 안에 누운 것이 비쳐 보이게(물구멍 사이로)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 16, 1, true), mat);
    tube.rotation.z = Math.PI / 2; tube.position.y = R;
    trapBody.add(tube);
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.008, 4, 16), solid(tr === 'eel' ? 0x2a2d30 : 0xa8c0b0));
      ring.rotation.y = Math.PI / 2; ring.position.set(s * L / 2, R, 0);
      trapBody.add(ring);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(R * 0.85, L * 0.22, 12, 1, true), mat);
      cone.rotation.z = s * Math.PI / 2; cone.position.set(s * (L / 2 - L * 0.11), R, 0);
      trapBody.add(cone);
    }
    floorY = 0.02; bounds = { x: L / 2 - L * 0.24, z: R * 0.45 }; trapH = R * 2; inner = { type: 'tube', hx: L / 2 - 0.03, R: R - 0.006, cy: R };
  }

  // ── 든 것 ──
  const factory = env.artOf ? createCreatureFactory({ THREE, artOf: env.artOf }) : null;
  /** @type {Map<string, any>} */
  const crit = new Map();
  for (const it of env.items) {
    const node = new THREE.Group();
    let vox = null;
    if (factory && it.vox) { try { vox = factory.build(it.vox); } catch { vox = null; } }
    let alpha = null, top = null, under = null, rad;
    if (vox) {
      node.add(vox.root);
      rad = vox.rad * 0.01;
    } else {
      // 옛 판 그림(복셀 설계도가 없거나 그림이 없을 때) — 그림 위쪽이 앞(+z로 돌려 둔다)
      const ar = it.top.height / it.top.width;
      let w = it.lenM, h2 = it.lenM * ar;
      if (ar > 1) { h2 = it.lenM; w = it.lenM / ar; }
      const flat = new THREE.Group(); flat.rotation.y = Math.PI; node.add(flat);
      const mk = (cv, up) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), new THREE.MeshBasicMaterial({ map: canvasTex(cv), transparent: true, alphaTest: 0.5, side: THREE.FrontSide }));
        m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
        if (!up) m.rotation.z = Math.PI;
        m.position.y = up ? 0.004 : 0.0;
        flat.add(m);
        return m;
      };
      top = mk(it.top, true); under = mk(it.under, false);
      alpha = imgAlpha(it.top);
      rad = Math.max(w, h2) * 0.5;
    }
    const x = (rng() * 2 - 1) * bounds.x * 0.75, z = (rng() * 2 - 1) * bounds.z * 0.75;
    node.position.set(isPot ? -0.05 : x, floorY, isPot ? 0 : z);
    node.rotation.y = rng() * Math.PI * 2;
    if (isPot) node.visible = false;   // 단지 속은 안 보인다
    trapBody.add(node);
    crit.set(it.id, {
      it, kind: it.kind, vox, node, top, under, alpha, rad: Math.max(0.02, Math.min(rad, 0.5)),
      t: rng() * 3, hold: Math.max(0, it.hold ?? 0), inTrap: true, free: false, onTray: false, gone: false,
      vel: new THREE.Vector3(), spin: new THREE.Vector3(), dist: 0, heading: node.rotation.y,
      timer: rng() * 1.5, walk: 0, startle: 0, flick: 0, flipped: false, flipT: 0, esc: 0, escSec: it.escapeSec ?? 0,
      over: 0, wanderDir: rng() < 0.5 ? -1 : 1, turn: 0,
    });
  }

  // ── 긴 몸(장어)은 통발 안 길을 따라 눕는다 ──
  // 머리가 안쪽 빈 곳에 그린 길(경기장 모양 — 곧은 두 줄 + 반원 두 끝)을 따라가고, 몸은 머리가 지나온 길을 그대로 밟는다.
  // 원통 통발 = 길이 방향으로 긴 길(곧게 눕고 끝에서만 돈다) · 둥근 통발 = 벽을 따라 도는 원 · 여럿이면 높이를 달리해 겹쳐 눕는다.
  let laneN = 0;
  for (const c of crit.values()) {
    const tk = c.vox?.track;
    if (!tk || !inner || isPot) continue;
    const r = tk.r * 0.01, k = laneN++, len = tk.len * 0.01;
    let y, z0 = 0, b, a;
    if (inner.type === 'tube') {
      const dy = [0, -1, 1, -0.5][k % 4] * Math.min(r * 2.1, inner.R * 0.45);
      const half = Math.sqrt(Math.max(0, inner.R ** 2 - dy ** 2)) - r;
      b = Math.max(r * 1.2, Math.min(half, inner.R * 0.6)); a = Math.max(0, inner.hx - b - r);
      y = inner.cy + dy - r * 1.05;
    } else if (inner.type === 'box') {
      b = Math.min(inner.hz - r, 0.12); a = Math.max(0, inner.hx - b - r); y = floorY + k * r * 2.2;
    } else {
      b = inner.R - r * 1.2; a = 0; y = floorY + k * r * 2.2;
    }
    const per = 4 * a + 2 * Math.PI * b;
    c.lane = { a, b, y, z0, per, s: (k / 3) * per + len, headZ: tk.headZ * 0.01, len };
    // 몸길이만큼 미리 밟아 둔다(처음부터 길 위에 누워 있게)
    for (let q = c.lane.s - len - 0.02; q <= c.lane.s; q += 0.006) placeOnLane(c, q);
  }
  /** 길 위 s(m) 자리 — 머리 자리 · 방향(연속) */
  function lanePose(L, s) {
    const lap = Math.floor(s / L.per), u = s - lap * L.per, { a, b } = L;
    let x, z, th;
    if (u < 2 * a) { x = -a + u; z = L.z0 - b; th = 0; }
    else if (u < 2 * a + Math.PI * b) { th = (u - 2 * a) / b; const f = -Math.PI / 2 + th; x = a + b * Math.cos(f); z = L.z0 + b * Math.sin(f); }
    else if (u < 4 * a + Math.PI * b) { x = a - (u - 2 * a - Math.PI * b); z = L.z0 + b; th = Math.PI; }
    else { th = Math.PI + (u - 4 * a - Math.PI * b) / b; const f = Math.PI / 2 + (th - Math.PI); x = -a + b * Math.cos(f); z = L.z0 + b * Math.sin(f); }
    return { x, z, h: Math.PI / 2 - lap * Math.PI * 2 - th };
  }
  function placeOnLane(c, s) {
    const L = c.lane, P = lanePose(L, s);
    c.node.position.set(P.x - Math.sin(P.h) * L.headZ, L.y, P.z - Math.cos(P.h) * L.headZ);
    c.node.rotation.set(0, P.h, 0);
    c.heading = P.h; c.dist = s * 100;
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0, track: true, dist: c.dist, heading: P.h }, 0.016);
  }
  /** 문어 팔끝이 붙을 자리 — 통발 안쪽 바닥 · 벽 안으로 가둔다 */
  function clampInside(w) {
    if (!inner) return w;
    const l = trapBody.worldToLocal(w.clone());
    if (inner.type === 'box') { l.x = clamp(l.x, -inner.hx, inner.hx); l.z = clamp(l.z, -inner.hz, inner.hz); l.y = floorY; }
    else if (inner.type === 'round') { const d = Math.hypot(l.x, l.z); if (d > inner.R) { l.x *= inner.R / d; l.z *= inner.R / d; } l.y = floorY; }
    else { l.x = clamp(l.x, -inner.hx, inner.hx); const dz = clamp(l.z, -inner.R * 0.8, inner.R * 0.8); l.z = dz; l.y = inner.cy - Math.sqrt(Math.max(0, inner.R ** 2 - dz ** 2)); }
    return trapBody.localToWorld(l);
  }

  function imgAlpha(cv) {
    const c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height).data, a = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    return { w: cv.width, h: cv.height, a };
  }

  if (bare) deck.visible = trayG.visible = false;

  // ── 판 · 보기 ──
  /** 'closed' 닫힌 통발 · 'pouring' 들어 기울임(흔들어 떼기) · 'tray' 바구니에서 고르기 */
  let phase = 'closed', pourT = 0, wob = 0, awayT = 0;
  const TILT = -1.95, LIFT = 0.3;
  // 통발은 처음에 바구니 한가운데에 놓여 있다
  trapG.position.set(0, TRAY.floor, 0);
  const view = { yaw: 0.6, pitch: 0.95 };
  const hold = { id: null, rx: 0, ry: 0 };
  const hand = { pt: null };
  const target = new THREE.Vector3(0, 0.08, 0);

  function placeCam() {
    if (hold.id) {
      const c = crit.get(hold.id);
      const d = c.rad * 3.4 + 0.08;
      camera.position.set(0, 0.6 + d * 0.15, d);
      camera.lookAt(0, 0.6, 0);
      return;
    }
    const d = phase === 'closed' ? Math.max(0.95, trapH * 3.4) : 1.35;
    target.set(phase === 'pouring' ? 0.05 : 0, phase === 'pouring' ? 0.16 : 0.06, 0);
    camera.position.set(target.x + Math.sin(view.yaw) * Math.cos(view.pitch) * d, target.y + Math.sin(view.pitch) * d, target.z + Math.cos(view.yaw) * Math.cos(view.pitch) * d);
    camera.lookAt(target);
  }

  function rotate(dx, dy) {
    if (hold.id) { hold.ry += dx * 0.018; hold.rx += dy * 0.018; return; }
    view.yaw -= dx * 0.012;
    view.pitch = clamp(view.pitch + dy * 0.009, 0.35, 1.42);
  }

  const ray = new THREE.Raycaster();
  const ndc = (sx, sy) => new THREE.Vector2((sx / W) * 2 - 1, -(sy / H) * 2 + 1);
  const trayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TRAY.floor);

  /** 손(마우스) 자리 — 바구니 바닥 위 점(밖이면 없음) */
  function hover(sx, sy) {
    if (hold.id || phase !== 'tray' || sx < 0 || sy < 0 || sx > W || sy > H) { hand.pt = null; return; }
    placeCam(); camera.updateMatrixWorld();
    ray.setFromCamera(ndc(sx, sy), camera);
    const p = new THREE.Vector3();
    hand.pt = ray.ray.intersectPlane(trayPlane, p) && Math.abs(p.x) < TRAY.x + 0.1 && Math.abs(p.z) < TRAY.z + 0.1 ? p : null;
  }

  /** 게 등 뒤에서 손이 다가간 어긋남(도) — 0 = 바로 뒤 · 180 = 집게 정면. 손 자리가 없으면 눈(카메라) 쪽 */
  function behindDeg(id) {
    const c = crit.get(id);
    if (!c) return 180;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(c.node.getWorldQuaternion(new THREE.Quaternion()));
    const wp = c.node.getWorldPosition(new THREE.Vector3());
    const from = hand.pt ?? camera.position;
    const toHand = new THREE.Vector3(from.x - wp.x, 0, from.z - wp.z).normalize();
    const back = new THREE.Vector3(-fwd.x, 0, -fwd.z).normalize();
    return Math.acos(clamp(back.dot(toHand), -1, 1)) * 180 / Math.PI;
  }

  /** 창 안 점(px)에 있는 것 — 바구니에 내려앉은 것만 */
  function pick(sx, sy) {
    if (hold.id || phase !== 'tray') return null;
    placeCam(); camera.updateMatrixWorld();
    ray.setFromCamera(ndc(sx, sy), camera);
    let best = null, bd = 1e9;
    for (const c of crit.values()) {
      if (c.gone || !c.onTray) continue;
      if (c.vox) {
        const hits = ray.intersectObject(c.node, true);
        if (hits.length && hits[0].distance < bd) { bd = hits[0].distance; best = c; }
      } else {
        const hits = ray.intersectObject(c.top, false);
        for (const h of hits) {
          if (!h.uv || h.distance >= bd) continue;
          const px = Math.min(c.alpha.w - 1, Math.floor(h.uv.x * c.alpha.w)), py = Math.min(c.alpha.h - 1, Math.floor((1 - h.uv.y) * c.alpha.h));
          if (c.alpha.a[py * c.alpha.w + px] > 60) { bd = h.distance; best = c; }
        }
      }
    }
    return best ? best.it.id : null;
  }

  /** 집어 든다 — 바구니를 감추고 그것만 눈앞에 */
  function holdItem(id) {
    hold.id = id; hold.rx = 0.5; hold.ry = 0;
    trapG.visible = !id && phase !== 'tray';
    deck.visible = trayG.visible = !id;
    for (const c of crit.values()) if (!c.gone) c.node.visible = id ? c.it.id === id : !(c.inTrap && isPot);
    if (id) {
      const c = crit.get(id);
      c.vox?.releaseAll?.();
      scene.attach(c.node);
      c.node.position.set(0, 0.6, 0);
      c.node.rotation.set(0, 0, 0);
      c.free = false; c.onTray = false; c.flipped = false; c.head = null;
    }
  }

  /** 든 것을 바구니에 도로 내려놓는다(고르지 않고) */
  function putBack() {
    if (!hold.id) return;
    const c = crit.get(hold.id);
    hold.id = null; deck.visible = trayG.visible = true;
    for (const o of crit.values()) if (!o.gone) o.node.visible = true;
    if (!c) return;
    c.node.position.set((rng() * 2 - 1) * TRAY.x * 0.5, TRAY.floor + 0.12, (rng() * 2 - 1) * TRAY.z * 0.5);
    c.node.rotation.set(0, rng() * Math.PI * 2, 0);
    c.heading = c.node.rotation.y;
    c.free = true; c.onTray = false; c.vel.set(0, 0, 0); c.spin.set((rng() - 0.5) * 4, 0, (rng() - 0.5) * 4);
  }

  /** 든 것을 치운다(담기 · 놓아주기 뒤) */
  function remove(id) {
    const c = crit.get(id);
    if (!c) return;
    c.gone = true;
    c.node.parent?.remove(c.node);
    if (hold.id === id) { hold.id = null; deck.visible = trayG.visible = true; for (const o of crit.values()) if (!o.gone) o.node.visible = true; }
  }

  /** 든 것의 배가 보이는가 */
  function showingUnder() {
    if (!hold.id) return false;
    const c = crit.get(hold.id);
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(c.node.quaternion);
    const toCam = camera.position.clone().sub(c.node.position).normalize();
    return n.dot(toCam) < -0.15;
  }

  /** 문을 열고 들어 기울인다 */
  function pour() {
    if (phase !== 'closed') return false;
    phase = 'pouring'; pourT = 0;
    for (const c of crit.values()) c.vox?.releaseAll?.();
    return true;
  }

  /** 흔든다 — 흔든 몫(0~1)을 게임이 core로 셈해 넘긴다. 붙어 있던 것이 떨어지면 true */
  function shake(gain01) {
    if (phase !== 'pouring' || pourT < 0.7) return false;
    wob = Math.min(0.35, wob + gain01 * 1.4);
    let out = false;
    for (const c of crit.values()) {
      if (!c.inTrap || c.gone) continue;
      c.hold -= gain01;
      c.startle = 1;
      if (c.hold <= 0) { release(c); out = true; }
    }
    return out;
  }
  const clingersLeft = () => [...crit.values()].some((c) => c.inTrap && !c.gone);

  /** 통발에서 놓아준다 — 지금 세상 자리 그대로 떨어진다 */
  function release(c) {
    c.inTrap = false; c.free = true; c.node.visible = true; c.lane = null;
    scene.attach(c.node);
    c.vel.set(0.35 + rng() * 0.4, -0.2, (rng() - 0.5) * 0.5);
    c.spin.set((rng() - 0.5) * 7, (rng() - 0.5) * 3, (rng() - 0.5) * 7);
    c.flipped = (c.kind === 'crab' || c.kind === 'shrimp') && rng() < 0.35;
  }

  // ── 움직임 ──
  const tmp = new THREE.Vector3();
  /** 가장 가까운 바구니 테두리 쪽 */
  function trayEdgeDir(p) {
    const dx = TRAY.x - Math.abs(p.x), dz = TRAY.z - Math.abs(p.z);
    return dx < dz ? { x: Math.sign(p.x) || 1, z: 0, d: dx } : { x: 0, z: Math.sign(p.z) || 1, d: dz };
  }
  /** 몸 앞(+z)을 heading으로 · 그 쪽으로 v(m/s)만큼 · 게는 옆걸음(sideways = π/2) */
  function moveAlong(c, v, dt, sideways = 0) {
    const a = c.heading + sideways;
    c.node.position.x += Math.sin(a) * v * dt; c.node.position.z += Math.cos(a) * v * dt;
    c.dist += Math.abs(v) * dt * 100;
  }
  const worldFloorOfTrap = () => trapBody.localToWorld(tmp.set(0, floorY, 0)).y;

  const edgeMargin = (c) => Math.min(c.rad * 0.5, 0.12);
  function keepInTray(c) {
    const p = c.node.position, m = edgeMargin(c);
    if (Math.abs(p.x) > TRAY.x - m) { p.x = Math.sign(p.x) * (TRAY.x - m); c.vel.x *= -0.3; c.wanderDir *= -1; }
    if (Math.abs(p.z) > TRAY.z - m) { p.z = Math.sign(p.z) * (TRAY.z - m); c.vel.z *= -0.3; c.wanderDir *= -1; }
  }

  function wanderInTrap(c, dt) {
    const g = c.node;
    if (c.lane) {
      // 길 따라 — 가만히 누워 있다가 가끔 천천히 미끄러져 나아간다
      c.timer -= dt;
      if (c.timer <= 0) { c.timer = 1.2 + rng() * 2.5; c.walk = rng() < 0.4 ? 1 : 0; }
      if (c.walk) c.lane.s += 0.035 * dt;
      placeOnLane(c, c.lane.s);
      return;
    }
    c.timer -= dt;
    if (c.timer <= 0) { c.timer = 1 + rng() * 2; c.walk = rng() < 0.55 ? 1 : 0; c.wanderDir = rng() < 0.5 ? -1 : 1; if (rng() < 0.3) c.heading += (rng() - 0.5) * 1.2; }
    const v = c.kind === 'crab' ? 0.035 : c.kind === 'eel' ? 0.05 : c.kind === 'snail' ? 0.006 : 0.02;
    if (c.walk) moveAlong(c, v * c.wanderDir, dt, c.kind === 'crab' ? Math.PI / 2 : 0);
    g.rotation.y = c.heading;
    g.position.x = clamp(g.position.x, -bounds.x, bounds.x); g.position.z = clamp(g.position.z, -bounds.z, bounds.z);
    // 원통(누운 관) 안 — 바닥 골 한가운데에서 · 길이 방향으로만
    if (inner?.type === 'tube') { g.position.z = 0; g.position.y = inner.cy - inner.R + 0.004; if (c.kind !== 'crab') g.rotation.y = c.heading = Math.round(c.heading / Math.PI) * Math.PI + Math.PI / 2; }
  }

  /** @returns {{type:'escape'|'out'|'poured', id:string}[]} */
  function step(dt) {
    const ev = [];
    // 통발 기울이기 · 치우기
    if (phase === 'pouring') {
      pourT = Math.min(1, pourT + dt / 0.9);
      const e = 1 - (1 - pourT) ** 3;
      trapG.position.y = TRAY.floor + LIFT * e; trapG.position.x = -0.12 * e;
      trapBody.rotation.z = TILT * e;
      if (pourT >= 0.55) for (const c of crit.values()) if (c.inTrap && !c.gone && c.hold <= 0) release(c);
      if (pourT >= 1 && !clingersLeft() && [...crit.values()].every((c) => c.gone || !c.free)) { phase = 'tray'; awayT = 0; ev.push({ type: 'poured', id: '' }); }
    } else if (phase === 'tray' && trapG.visible) {
      awayT = Math.min(1, awayT + dt / 0.6);
      trapG.position.x = -0.12 - awayT * 1.6; trapG.position.y = TRAY.floor + LIFT + awayT * 0.2;
      if (awayT >= 1) trapG.visible = false;
    }
    if (wob > 0) { wob = Math.max(0, wob - dt * 0.8); trapG.rotation.x = Math.sin(performance.now() / 45) * wob * 0.35; } else trapG.rotation.x = 0;
    if (baitCage) baitCage.rotation.y += dt * 0.6;

    const trayList = [...crit.values()].filter((c) => !c.gone && c.onTray);
    for (const c of crit.values()) {
      if (c.gone) continue;
      c.t += dt;
      const g = c.node;
      c.startle = Math.max(0, c.startle - dt * 1.6);
      if (hold.id === c.it.id) {
        g.rotation.set(hold.rx, hold.ry + Math.sin(c.t * 7) * 0.04, 0);
        animate(c, { held: true, startle: 0.3 }, dt);
        continue;
      }
      if (c.inTrap) {
        // 그물 안 — 조금씩 움직인다(단지 속은 보이지 않는다)
        if (phase === 'closed' && !isPot) wanderInTrap(c, dt);
        if (c.lane) continue;   // 길 위 몸은 placeOnLane이 그렸다(쏟기 동안은 그 자세 그대로 기운다)
        animate(c, { walk: phase === 'closed' ? c.walk : 0, grip: c.kind === 'octopus' && phase === 'closed', floorY: worldFloorOfTrap(), startle: Math.max(c.startle, c.kind === 'octopus' ? 0.45 : 0), surface: clampInside }, dt);   // 좁은 통 안 문어는 팔을 더 말아 웅크린다
        continue;
      }
      if (c.free) {
        // 떨어진다 — 중력 · 구름 · 바구니 테두리
        c.vel.y -= 9.8 * dt;
        g.position.addScaledVector(c.vel, dt);
        g.rotation.x += c.spin.x * dt; g.rotation.z += c.spin.z * dt; g.rotation.y += c.spin.y * dt;
        keepInTray(c);
        if (g.position.y <= TRAY.floor) {
          g.position.y = TRAY.floor;
          if (c.vel.y < -0.6) { c.vel.y *= -0.22; c.vel.x *= 0.55; c.vel.z *= 0.55; c.spin.multiplyScalar(0.4); }
          else {
            c.free = false; c.onTray = true; c.vel.set(0, 0, 0);
            c.heading = g.rotation.y;
            g.rotation.set(c.flipped ? Math.PI : 0, c.heading, 0);
            if (c.flipped) c.flipT = 1 + rng() * 0.7;
            ev.push({ type: 'out', id: c.it.id });
          }
        }
        animate(c, { startle: 1, walk: 0, floorY: TRAY.floor }, dt);
        continue;
      }
      if (c.onTray) {
        const r = behave(c, dt);
        if (r === 'escape') { c.gone = true; g.parent?.remove(g); ev.push({ type: 'escape', id: c.it.id }); continue; }
        // 서로 겹치지 않게
        for (const o of trayList) {
          if (o === c || o.gone) continue;
          tmp.subVectors(g.position, o.node.position); tmp.y = 0;
          const d = tmp.length(), min = (c.rad + o.rad) * 0.55;
          if (d > 1e-4 && d < min) { tmp.multiplyScalar((min - d) / d * 0.5); g.position.add(tmp); o.node.position.sub(tmp); }
        }
        if (c.over <= 0 && !c.head) keepInTray(c);
      }
    }
    return ev;
  }

  /** 바구니 위 한 마리 — 종류마다 · 손이 오면 */
  function behave(c, dt) {
    const g = c.node, p = g.position;
    const hp = hand.pt, hd = hp ? Math.hypot(hp.x - p.x, hp.z - p.z) : 9;
    const toHand = hp ? Math.atan2(hp.x - p.x, hp.z - p.z) : 0;
    let walk = 0, startle = c.startle, face = 0;
    // 뒤집혀 떨어진 게 · 새우 — 다리를 버둥대다 몸을 뒤집는다
    if (c.flipped) {
      c.flipT -= dt;
      if (c.flipT <= 0) { c.flipped = false; p.y = TRAY.floor; c.startle = 0.6; }
      else { g.rotation.set(Math.PI, c.heading, 0); p.y = TRAY.floor + c.rad * 0.25; animate(c, { held: true, floorY: TRAY.floor }, dt); return null; }
    }
    p.y = TRAY.floor;
    switch (c.kind) {
      case 'crab': {
        if (hp && hd < 0.32) {
          // 손 쪽으로 몸을 돌린다(큰 게일수록 느리다) — 마주 보면 집게를 쳐든다
          const turn = (c.rad > 0.1 ? 1.3 : 1.9) * dt, d = angDiff(toHand, c.heading);
          c.heading += clamp(d, -turn, turn);
          const align = Math.cos(angDiff(toHand, c.heading));
          startle = Math.max(startle, clamp((0.3 - hd) / 0.18, 0, 1) * Math.max(0, align));
          face = clamp(d, -1, 1);
          if (hd < 0.14) { moveAlong(c, -0.05, dt); walk = 0.6; }   // 물러선다
        } else {
          c.timer -= dt;
          if (c.timer <= 0) { c.timer = 0.8 + rng() * 1.6; c.walk = rng() < 0.6 ? 1 : 0; c.wanderDir = rng() < 0.5 ? -1 : 1; if (rng() < 0.35) c.heading += (rng() - 0.5) * 1.4; }
          if (c.walk) { moveAlong(c, 0.07 * c.wanderDir, dt, Math.PI / 2); walk = 1; }
        }
        break;
      }
      case 'shrimp': {
        if (c.flick > 0) { c.flick -= dt; moveAlong(c, -0.7, dt); p.y = TRAY.floor + Math.sin((1 - c.flick / 0.22) * Math.PI) * 0.04; startle = 1; }
        else if ((hp && hd < 0.12) || (c.timer -= dt) <= 0) { c.timer = 1.2 + rng() * 2.4; c.flick = 0.22; c.heading += (rng() - 0.5) * 1.6; }
        break;
      }
      case 'octopus': {
        // 가장 가까운 테두리로 기어가 넘어간다(core가 준 빠져나가는 시간 안에)
        c.esc += c.escSec > 0 ? dt / c.escSec : 0;
        const e = trayEdgeDir(p);
        c.heading += clamp(angDiff(Math.atan2(e.x, e.z), c.heading), -1.4 * dt, 1.4 * dt);
        const remain = Math.max(0.5, (1 - c.esc) * c.escSec);
        moveAlong(c, c.over > 0 ? 0.06 : clamp(e.d / remain, 0.012, 0.09), dt); walk = 1;
        if (hp && hd < 0.15) startle = Math.max(startle, 0.7);
        // 테두리에 닿아도 빠져나가는 시간이 거의 차야 넘는다(그 전에는 테두리를 더듬는다)
        if ((e.d <= edgeMargin(c) + 0.015 && c.esc >= 0.85) || c.over > 0) {
          // 테두리를 넘는다 — 몸이 들리며 바깥으로
          c.over += dt / 1.2;
          p.y = TRAY.floor + Math.sin(Math.min(1, c.over) * Math.PI) * TRAY.rim * 1.4;
          if (c.over >= 1 || c.esc >= 1.3) return 'escape';
        }
        break;
      }
      case 'snail': {
        if (hp && hd < 0.12) startle = 1;   // 손이 오면 움츠린다
        else { c.timer -= dt; if (c.timer <= 0) { c.timer = 2 + rng() * 2; c.heading += (rng() - 0.5) * 0.9; } moveAlong(c, 0.008, dt); walk = 1; }
        break;
      }
      case 'eel': {
        if (c.vox?.track) { slither(c, dt, hp, hd); return null; }
        // (판 그림) 미끄러지듯 긴다 — 테두리에 닿으면 돌아선다
        c.timer -= dt;
        if (c.timer <= 0) { c.timer = 0.6 + rng(); c.turn = (rng() - 0.5) * 2.4; }
        c.heading += c.turn * dt;
        const e = trayEdgeDir(p);
        if (e.d < c.rad * 0.35) c.heading += clamp(angDiff(Math.atan2(-e.x, -e.z), c.heading), -3 * dt, 3 * dt);
        moveAlong(c, hp && hd < 0.2 ? 0.16 : 0.09, dt); walk = 1;
        if (hp && hd < 0.15) startle = Math.max(startle, 0.8);
        break;
      }
      case 'cuttle': {
        if (hp && hd < 0.16) { startle = 1; if (c.flick <= 0) c.flick = 0.3; }
        if (c.flick > 0) { c.flick -= dt; moveAlong(c, -0.25, dt); }
        break;
      }
      default: {
        // 물고기 — 옆으로 누워 퍼덕인다 · 손이 오면 더
        c.timer -= dt;
        if (c.timer <= 0 || (hp && hd < 0.12 && c.flick <= 0)) { c.timer = 1.2 + rng() * 2.2; c.flick = 0.35; c.vel.set((rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3); }
        if (c.flick > 0) { c.flick -= dt; p.x += c.vel.x * dt; p.z += c.vel.z * dt; p.y = TRAY.floor + Math.sin((1 - c.flick / 0.35) * Math.PI) * 0.03; startle = 1; c.heading += (rng() - 0.5) * 2 * dt; }
      }
    }
    g.rotation.set(0, c.heading, 0);
    animate(c, { walk, startle, face, floorY: TRAY.floor }, dt);
    return null;
  }

  /**
   * 바구니 위 장어 — 머리만 바구니 안쪽(테두리에서 몸 굵기만큼)에 가두고 몸은 머리가 지나온 길을 밟는다.
   * 테두리가 가까우면 머리가 안쪽으로 굽어 돈다(돌 수 있는 만큼만 — 몸이 접히지 않게) → 몸 전체가 바구니 안에 남는다.
   */
  function slither(c, dt, hp, hd) {
    const tk = c.vox.track, hz = tk.headZ * 0.01, r = tk.r * 0.01, g = c.node;
    if (!c.head) {
      // 내려앉은 자리 — 머리 자리를 잡고 몸을 곧게 펴 둔다(길을 몸길이만큼 미리 밟는다)
      c.head = { x: clamp(g.position.x + Math.sin(c.heading) * hz, -TRAY.x + r * 3, TRAY.x - r * 3), z: clamp(g.position.z + Math.cos(c.heading) * hz, -TRAY.z + r * 3, TRAY.z - r * 3) };
      const len = tk.len * 0.01;
      // 바구니 가운데 쪽을 보게(뒤로 뻗은 몸이 테두리 밖으로 나가지 않게)
      c.heading = Math.atan2(-c.head.x, -c.head.z) + (rng() - 0.5) * 0.6;
      const back = Math.min(len, Math.hypot(c.head.x, c.head.z) + 0.25);
      c.head.x -= Math.sin(c.heading) * (len - back); c.head.z -= Math.cos(c.heading) * (len - back);
      for (let q = -len; q <= 0; q += 0.006) { c.dist += 0.6; c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0, track: true, dist: c.dist, heading: c.heading }, dt); }
    }
    const H = c.head, m = r * 2.5, scared = hp && hd < 0.2;
    c.timer -= dt;
    if (c.timer <= 0) { c.timer = 0.6 + rng(); c.turn = (rng() - 0.5) * 2.0; }
    let turn = c.turn;
    // 앞을 내다보고 테두리에 닿을 것 같으면 안쪽으로 꺾는다
    const look = 0.08, ax = H.x + Math.sin(c.heading) * look, az = H.z + Math.cos(c.heading) * look;
    if (Math.abs(ax) > TRAY.x - m || Math.abs(az) > TRAY.z - m) turn = clamp(angDiff(Math.atan2(-H.x, -H.z), c.heading) * 4, -2.6, 2.6);
    if (scared) turn += clamp(angDiff(Math.atan2(H.x - hp.x, H.z - hp.z), c.heading) * 2, -1.5, 1.5);   // 손에서 멀어지는 쪽으로
    // 다른 것에 머리가 닿을 것 같으면 비켜 간다(몸끼리 뚫고 지나가지 않게)
    for (const o of crit.values()) {
      if (o === c || o.gone || !o.onTray) continue;
      const op = o.head ?? o.node.position, dx = op.x - ax, dz = op.z - az, d = Math.hypot(dx, dz);
      if (d < 0.09 + (o.head ? 0 : o.rad * 0.4)) turn += clamp(angDiff(Math.atan2(-dx, -dz), c.heading) * 3, -2, 2);
    }
    const v = scared ? 0.13 : 0.06;
    c.heading += clamp(turn, -v / 0.05, v / 0.05) * dt;   // 도는 반지름 ≥ 5cm(몸이 접히지 않게)
    H.x = clamp(H.x + Math.sin(c.heading) * v * dt, -TRAY.x + m, TRAY.x - m);
    H.z = clamp(H.z + Math.cos(c.heading) * v * dt, -TRAY.z + m, TRAY.z - m);
    c.dist += v * dt * 100;
    g.position.set(H.x - Math.sin(c.heading) * hz, TRAY.floor, H.z - Math.cos(c.heading) * hz);
    g.rotation.set(0, c.heading, 0);
    c.vox.anim(c.t, { walk: 1, swim: 0, startle: scared ? 0.8 : 0, water: 0, track: true, dist: c.dist, heading: c.heading }, dt);
  }

  /** 복셀 생물 애니메이션(없으면 판 그림은 살짝 숨 쉬듯) */
  function animate(c, m, dt) {
    if (c.vox) {
      c.vox.anim(c.t, { walk: m.walk ?? 0, swim: 0, startle: m.startle ?? 0, water: 0, held: !!m.held, dist: c.dist, heading: 0, face: m.face ?? 0, grip: !!m.grip, floorY: m.floorY, surface: m.surface }, dt);
      return;
    }
    const s = 1 + Math.sin(c.t * (m.held ? 8 : 3)) * (m.held || m.startle ? 0.05 : 0.02);
    c.node.scale.set(s, 1, 2 - s);
  }

  function render(dt) {
    const ev = step(dt);
    placeCam();
    renderer.render(scene, camera);
    return ev;
  }

  /** 그것의 화면 자리(가이드가 가리킨다) */
  function screenOf(id) {
    const c = crit.get(id);
    if (!c || c.gone) return null;
    placeCam(); camera.updateMatrixWorld();
    const p = c.node.getWorldPosition(new THREE.Vector3()).project(camera);
    return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H };
  }

  function dispose() {
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch { /* 이미 잃었다 */ }
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
  }

  return {
    canvas, render, rotate, hover, pick, holdItem, putBack, remove, showingUnder, behindDeg, pour, shake, clingersLeft, screenOf, dispose,
    /** 복셀로 선 것의 수(검증) */
    voxCount: () => [...crit.values()].filter((c) => c.vox).length,
    get isPot() { return isPot; },
    get phase() { return phase; },
    get holding() { return hold.id; },
  };
}
