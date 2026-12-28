/**
 * @file trapPeek3d.mjs
 * @description 409 걷어 올린 통발 — 들어온 입구로 선별 바구니에 쏟아 하나씩 고른다(three r128 — 1인칭 엔진과 같은 판).
 *
 * 408(2)에서는 사진 판 그림 두 장(등 · 배)을 눕혀 돌렸다 — 사용자 리포트
 * 「2D 그림을 돌리는 것 같다 … 실제 살아 있는 생물처럼」으로 복셀 생물(`voxCreatures.mjs`)로 바꿨다.
 *  1. 닫힌 통발 — 안의 것들이 그물 안에서 움직인다(게는 옆으로 · 문어는 그물에 붙는다)
 *  2. 쏟기 — 통발을 들어 기울이면 미끄러운 것부터 쏟아진다(장어 · 물고기 · 새우)
 *  3. 흔들기 — 붙어 버티는 것(게 다리 · 문어 빨판 · 고둥 발)은 흔든 몫이 쌓여야 떨어진다(core `trapClingHold`)
 *     409(10) 그물 통발에서는 그물코에 걸린 발끝에 **매달린다** — 흔들 때마다 발이 하나씩 빠지고, 엉키거나 집게로 문 게는 한 덩어리로 떨어진다(`bodyPile.mjs`)
 *  4. 바구니 — 게는 손 쪽으로 돌아 집게를 쳐든다(손이 등 뒤로 가면 안 물린다) · 문어는 가장자리로 기어 넘어간다 ·
 *     새우는 튀고 · 물고기는 옆으로 누워 퍼덕이고 · 장어는 미끄러지듯 기고 · 고둥은 손이 오면 움츠린다
 *  5. 집어 든 것은 눈앞에 띄워 돌려 본다(뒤집으면 배딱지 · 알)
 *
 * 렌더만 한다 — 판정(물림 · 빠져나가는 시간 · 붙어 버팀 · 흔든 몫)은 core `TrapHandling`이 한다.
 * 그린 캔버스는 게임(`ui/TrapPeekPanel`)이 매 프레임 Phaser 텍스처로 옮긴다(1px — 늘리지 않는다).
 * 복셀 설계도가 없는 생물(또는 그림이 없을 때)은 옛 판 그림으로 선다.
 */
import { buildTrapSinker, sinkerSpot } from './trapSinker3d.mjs';
import { createCreatureFactory } from './voxCreatures.mjs';
import { holdFrame } from './holdFrame.mjs';
import { makeTrapSpace } from './trapSpace.mjs';
import { along, createTrayGround } from './trayGround.mjs';
import { makeColliderRig, makeVoxGuard, outsideVoxels } from './creatureCollide.mjs';
import { createFishFlop } from './fishFlop.mjs';
import { createEelChain } from './eelChain.mjs';
import { createBodyPile } from './bodyPile.mjs';
import { SEA_LIGHT } from './seaKit.mjs';
import { createTrapSea, swimsInTrap } from './trapSea3d.mjs';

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
 * @param {boolean} [env.sea] 바닷속에 놓인 통발로 연다 — `haul()`로 걷어 올리면 'hauled'를 알린다(그 뒤는 sea 없이 새로 연다)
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
  scene.add(env.sea ? new THREE.HemisphereLight(SEA_LIGHT.sky, SEA_LIGHT.ground, SEA_LIGHT.power) : new THREE.HemisphereLight(0xdfe8ee, 0x3a3428, 0.85));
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

  // ── 통발 — 쏟는 입구는 +x(세로 원통은 위) ──
  const trapG = new THREE.Group();
  const trapBody = new THREE.Group();   // 통발 모양(기울이면 같이 돈다 · 든 것은 이 안에 있다)
  trapG.add(trapBody);
  scene.add(trapG);
  /** 안쪽 걸음 경계 · 바닥 높이(통발 좌표) */
  let bounds = { x: 0.2, z: 0.1 }, floorY = 0.012, isPot = false, trapH = 0.24;
  /** 안쪽 빈 곳(통발 좌표) — 긴 몸이 벽을 따라 누울 길 · 문어 팔끝이 붙을 자리를 이것으로 가둔다 */
  let inner = null;
  /** 안쪽 빈 공간(3D — 벽 · 바닥 · 깔때기) · 생물의 충돌 점이 이 안에 머문다 */
  let space = null;
  const bar = (x, y, z, sx, sy, sz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); trapBody.add(m); return m; };
  // ── 입구 — 넓은 쪽은 벽, 좁은 쪽은 안을 본다(들어오긴 쉽고 나가긴 어렵다). 그림 · 충돌(trapSpace)이 같은 표를 쓴다 ──
  /** 입구 그물 — 어두운 통발 그물 속에서도 모양이 읽히게 한 단 밝다 */
  const gateNet = (col, step) => { const m = netMat(col, step, 1, 1); m.userData.gate = true; return m; };
  const layRod = (m, a, b) => { const len = a.distanceTo(b); m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.y = Math.max(1e-4, len); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), len > 1e-5 ? b.clone().sub(a).normalize() : new THREE.Vector3(0, 1, 0)); return m; };
  const rod = (a, b, r, mat, parent) => { const m = layRod(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 5), mat), a, b); parent.add(m); return m; };
  const gateRim = solid(0xc0ccac);
  const rims = new Set();   // 입구 테 — 쏟는 동안 그물과 함께 옅어진다
  /**
   * 409(13) 쏟는 입구를 뒤집는 함수(k 0 = 안으로 들어와 있다 · 1 = 바깥으로 뒤집혔다) — 사용자 「들어갔던 구멍으로 나오게 해야지」.
   * 입구는 무른 그물 자루라 안으로 든 좁은 쪽을 바깥으로 빼면 벽의 넓은 구멍이 그대로 나오는 길이 된다. 벽 · 지붕은 움직이지 않는다.
   */
  let turnOut = null;
  /** 바깥으로 뒤집힌 자루 길이(m) — 다 빼면 바구니에 닿아 짧게 접힌 채 늘어진다 */
  const skirtOf = (L) => Math.min(0.04, L * 0.35);
  /** 사각뿔대 입구 하나 — 네 면 그물 + 안팎 입 테 + 네 모서리 줄 */
  const addGate = (g, net, rim) => {
    rims.add(rim);
    const G = new THREE.Group(), side = new THREE.Vector3(-g.dir[1], 0, g.dir[0]), inw = new THREE.Vector3(g.dir[0], 0, g.dir[1]), M = 0.1;   // 그물눈 한 무늬 = 10cm
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]], geo = new THREE.BufferGeometry(), rods = cs.map(() => [rod(V0, V1, 0.0045, rim, G), rod(V0, V1, 0.002, rim, G), rod(V0, V1, 0.003, rim, G)]);
    const lay = (k) => {
      const len = g.L - (g.L + skirtOf(g.L)) * k, a1 = g.a1 + (g.a0 * 0.92 - g.a1) * k, b1 = g.b1 + (g.b0 * 0.92 - g.b1) * k, pos = [], uv = [];
      const P = (s, su, sv) => new THREE.Vector3(g.at[0], g.cy, g.at[1]).addScaledVector(inw, s ? len : 0).addScaledVector(side, su * (s ? a1 : g.a0)).add(new THREE.Vector3(0, sv * (s ? b1 : g.b0), 0));
      for (let i = 0; i < 4; i++) {
        const [u0, v0] = cs[i], [u1, v1] = cs[(i + 1) % 4], A = P(0, u0, v0), B = P(0, u1, v1), C = P(1, u1, v1), D = P(1, u0, v0), w0 = A.distanceTo(B) / 2 / M, w1 = C.distanceTo(D) / 2 / M, h = Math.abs(len) / M;
        for (const [q, x, y] of [[A, -w0, 0], [B, w0, 0], [C, w1, h], [A, -w0, 0], [C, w1, h], [D, -w1, h]]) { pos.push(q.x, q.y, q.z); uv.push(x, y); }
        layRod(rods[i][0], D, C); layRod(rods[i][1], A, D); layRod(rods[i][2], A, B);
      }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals(); geo.computeBoundingSphere();
    };
    lay(0);
    G.add(new THREE.Mesh(geo, net)); trapBody.add(G);
    if (g.out) turnOut = lay;
  };
  const V0 = new THREE.Vector3(), V1 = new THREE.Vector3(0, 1, 0);
  /** 원뿔대 입구 — rBase(벽) → rTip(안쪽) · 안쪽 입에 테. out = 쏟을 때 뒤집히는 입구 */
  const coneGate = (rBase, rTip, len, net, rim, out = false) => {
    if (rim !== ropeMat) rims.add(rim);
    const G = new THREE.Group(), ring = new THREE.Mesh(new THREE.BufferGeometry(), rim), cone = new THREE.Mesh(new THREE.BufferGeometry(), net);
    net.map.repeat.set(Math.max(3, Math.round(rBase * Math.PI * 2 / 0.1)), Math.max(1, len / 0.1));
    ring.rotation.x = Math.PI / 2; G.add(cone, ring);
    const lay = (k) => {
      const l = len - (len + skirtOf(len)) * k, rt = rTip + (rBase * 0.92 - rTip) * k;
      cone.geometry.dispose(); ring.geometry.dispose();
      cone.geometry = new THREE.CylinderGeometry(rBase, rt, 1, 18, 1, true); ring.geometry = new THREE.TorusGeometry(rt, 0.004, 4, 16);
      cone.scale.y = Math.abs(l) < 1e-4 ? 1e-4 : l; cone.position.y = len / 2 - l / 2; ring.position.y = len / 2 - l;
    };
    lay(0);
    if (out) turnOut = lay;
    return G;   // 넓은 쪽이 +y
  };
  /** 미끼통 — 지붕에 줄로 매단 작은 그물통(가만히 있다 · 생물이 비켜 눕는다) */
  const addBait = (top, r = 0.028, h = 0.026) => {
    const y = top - 0.02 - h, amber = solid(0xd8a040);
    rod(new THREE.Vector3(0, top, 0), new THREE.Vector3(0, y + h, 0), 0.0025, solid(0xd8c8a0), trapBody);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h * 2, 10, 1, true), netMat('#e8b850', 4, 4, 1)); can.position.y = y; trapBody.add(can);
    for (const s of [-1, 1]) { const lid = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.006, 10), amber); lid.position.y = y + s * h; trapBody.add(lid); }
    const fill = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.75, h * 1.5, 7), solid(0x9a4a3a)); fill.position.y = y - h * 0.2; trapBody.add(fill);
    return { r: r + 0.002, y, h: h + 0.003 };
  };
  const tr = env.trap;
  if (tr === 'crab') {
    const Wd = 0.62, D = 0.44, Ht = 0.24, frame = solid(0x6c7a64), t = 0.012;
    for (const y of [t / 2, Ht]) { bar(0, y, -D / 2, Wd, t, t, frame); bar(0, y, D / 2, Wd, t, t, frame); bar(-Wd / 2, y, 0, t, t, D, frame); bar(Wd / 2, y, 0, t, t, D, frame); }
    for (const x of [-Wd / 2, Wd / 2]) for (const z of [-D / 2, D / 2]) bar(x, Ht / 2, z, t, Ht, t, frame);
    const nm = netMat('#3f8a54', 4, 4, 2);
    const side = (w, h2, x, y, z, ry, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), nm); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); trapBody.add(m); };
    side(Wd, Ht, 0, Ht / 2, -D / 2, 0); side(Wd, Ht, 0, Ht / 2, D / 2, 0);
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(Wd, D), netMat('#4c9a60', 7, 3, 2)); m.position.set(0, Ht, 0); m.rotation.x = -Math.PI / 2; trapBody.add(m); }
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(Wd, D), nm); m.position.set(0, 0.004, 0); m.rotation.x = -Math.PI / 2; trapBody.add(m); }
    // 양 끝(±x)에서 가운데로 들어온 사각뿔대 둘
    const gates = [1, -1].map((s) => ({ at: [s * Wd / 2, 0], dir: [-s, 0], cy: Ht * 0.5, L: 0.17, a0: D / 2 - 0.03, b0: Ht / 2 - 0.02, a1: 0.065, b1: 0.032, out: s > 0 }));
    for (const g of gates) {
      addGate(g, gateNet('#7cc48c', 4), gateRim);
      // 입구가 난 끝벽 — 입구 자리는 뚫려 있다(그물로 막혀 있으면 들어올 수도 나갈 수도 없다)
      const sh = new THREE.Shape([[-D / 2, 0], [D / 2, 0], [D / 2, Ht], [-D / 2, Ht]].map(([x, y]) => new THREE.Vector2(x, y))), y0 = g.cy - g.b0, y1 = g.cy + g.b0;
      sh.holes.push(new THREE.Path([[-g.a0, y0], [-g.a0, y1], [g.a0, y1], [g.a0, y0]].map(([x, y]) => new THREE.Vector2(x, y))));
      const geo = new THREE.ShapeGeometry(sh), p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / D + 0.5, p.getY(i) / Ht);
      const m = new THREE.Mesh(geo, nm); m.position.x = g.at[0]; m.rotation.y = Math.PI / 2; trapBody.add(m);
    }
    const bait = addBait(Ht);
    bounds = { x: Wd / 2 - 0.07, z: D / 2 - 0.08 }; trapH = Ht; inner = { type: 'box', hx: Wd / 2 - 0.02, hz: D / 2 - 0.02, h: Ht };
    space = makeTrapSpace({ type: 'box', hx: Wd / 2 - 0.012, hz: D / 2 - 0.012, y0: 0.01, y1: Ht - 0.008, gates, bait, mesh: true });
  } else if (tr === 'pot' || tr === 'pvc') {
    isPot = true;
    const L = tr === 'pot' ? 0.34 : 0.4, R = tr === 'pot' ? 0.14 : 0.09;
    let geo;
    const potR = (u) => (tr !== 'pot' ? R : u < 0.08 ? 0.02 + u * 1.2 : u > 0.86 ? 0.075 + (1 - u) * 0.1 : R * Math.sin(Math.PI * (0.2 + u * 0.75)));
    if (tr === 'pot') {
      const prof = [];
      for (let i = 0; i <= 40; i++) {
        const u = i / 40, r = potR(u);
        prof.push(new THREE.Vector2(Math.max(0.02, r), u * L - L / 2));
      }
      geo = new THREE.LatheGeometry(prof, 32);   // 14각은 면이 안벽보다 0.7cm 안쪽이라 벽에 붙인 팔이 비쳤다
    } else {
      geo = new THREE.CylinderGeometry(R, R, L, 32, 1, true);
    }
    const body = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: tr === 'pot' ? 0xa65a34 : 0x8c9296, side: THREE.DoubleSide }));
    body.rotation.z = -Math.PI / 2;   // 입이 +x
    body.position.y = R;
    trapBody.add(body);
    if (tr === 'pvc') {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(R, 32), solid(0x6c7276));
      cap.rotation.y = Math.PI / 2; cap.position.set(-L / 2, R, 0);
      trapBody.add(cap);
    }
    // 막힌 바닥 쪽 안쪽 그늘(입으로 들여다보면 어둡다 — 문어는 그 앞에 웅크린다)
    const shade = new THREE.Mesh(new THREE.CircleGeometry(R * 0.7, 12), new THREE.MeshBasicMaterial({ color: 0x0c0806 }));
    shade.rotation.y = Math.PI / 2; shade.position.set(-L / 2 + 0.015, R, 0);
    trapBody.add(shade);
    floorY = 0.03; bounds = { x: L / 2 - 0.06, z: 0.02 }; trapH = R * 2; inner = { type: 'tube', hx: L / 2 - 0.03, R: R * 0.85, cy: R };
    space = makeTrapSpace({ type: 'pot', L, cy: R, Rmax: R, profile: (u) => Math.max(0.012, potR(u) - 0.008), mesh: false });
  } else if (tr === 'drum') {
    // 기본 게 통발 — 납작한 북 모양 접이식(검정 테 둘 · 녹색 그물 · 위 줄 고리) · 옆면 둘레를 셋으로 나눠 사각뿔대 입구(사용자 사진)
    const R = 0.28, Ht = 0.17;
    // 옆벽 그물은 입구 셋 사이에만 — 입구 자리(±GA)는 뚫려 있다
    const GA = 0.46, seg = Math.PI * 2 / 3 - GA * 2;
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, Ht, 6, 1, true, Math.PI / 2 + GA + k * Math.PI * 2 / 3, seg), netMat('#3f8a54', 4, 10 * seg / (Math.PI * 2), 2)); m.position.y = Ht / 2; trapBody.add(m); }
    for (const y of [0.006, Ht]) { const r = new THREE.Mesh(new THREE.TorusGeometry(R, 0.009, 4, 22), solid(0x1e2022)); r.rotation.x = Math.PI / 2; r.position.y = y; trapBody.add(r); }
    for (const y of [0.004, Ht]) { const m = new THREE.Mesh(new THREE.CircleGeometry(R, 20), netMat('#3f8a54', 5, 6, 6)); m.rotation.x = -Math.PI / 2; m.position.y = y; trapBody.add(m); }
    const gates = [0, 1, 2].map((k) => { const a = k * Math.PI * 2 / 3, rw = R * Math.cos(GA); return { at: [Math.cos(a) * rw, Math.sin(a) * rw], dir: [-Math.cos(a), -Math.sin(a)], cy: Ht * 0.5, L: 0.13, a0: R * Math.sin(GA), b0: Ht / 2 - 0.012, a1: 0.05, b1: 0.024, out: k === 0 }; });
    for (const g of gates) addGate(g, gateNet('#7cc48c', 4), gateRim);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 4, 10), solid(0xd8c8a0)); loop.position.set(0, Ht + 0.03, 0); trapBody.add(loop);
    const bait = addBait(Ht, 0.026, 0.022);
    bounds = { x: R * 0.62, z: R * 0.62 }; floorY = 0.01; trapH = Ht; inner = { type: 'round', R: R - 0.02, h: Ht };
    space = makeTrapSpace({ type: 'vcyl', R: R - 0.01, y0: 0.01, y1: Ht - 0.008, gates, bait, mesh: true });
  } else if (tr === 'spring') {
    // 원통 접이식 통발(사용자 사진) — 세로로 선 검정 그물 원통 · 스프링 고리 대여섯 · 위 · 아래 테에 파란 밧줄 ·
    //   위 · 아래 테에서 가운데로 들어온 원뿔대 입구 둘 · 아래 테의 빨간 고리 · 옆을 따라 내려가는 초록 끈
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
    { const m = new THREE.Mesh(new THREE.RingGeometry(0.13, R, 20), netMat('#1e2022', 4, 7, 7, 0.22)); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; trapBody.add(m); }
    // 아래 입구는 바닥 테에서 조금 안쪽 — 둘레에 생물이 앉을 바닥을 남긴다
    const funnels = [{ yBase: Ht, yTip: Ht - 0.17, rBase: R * 0.95, rTip: 0.05, out: true }, { yBase: 0.004, yTip: 0.154, rBase: 0.13, rTip: 0.05 }];
    for (const f of funnels) { const up = f.yBase > f.yTip, g = coneGate(f.rBase, f.rTip, Math.abs(f.yBase - f.yTip), gateNet('#6a727c', 4), solid(0x5a6ad0), f.out); g.position.y = (f.yBase + f.yTip) / 2; if (!up) g.rotation.x = Math.PI; trapBody.add(g); }
    const clip = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 4, 10), solid(0xd02a22)); clip.position.set(R + 0.004, 0.012, 0); clip.rotation.y = Math.PI / 2; trapBody.add(clip);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, Ht, 3), solid(0x3aa078)); cord.position.set(-R * 0.7, Ht / 2, R * 0.71); trapBody.add(cord);
    bounds = { x: R * 0.6, z: R * 0.6 }; floorY = 0.012; trapH = Ht; inner = { type: 'round', R: R - 0.025, h: Ht };
    space = makeTrapSpace({ type: 'vcyl', R: R - 0.016, y0: 0.012, y1: Ht - 0.008, funnels, mesh: true });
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
    const funnel = coneGate(0.09, 0.04, 0.14, gateNet('#6a6e70', 4), ropeMat, true); funnel.position.y = Ht - 0.07; trapBody.add(funnel);
    { const m = new THREE.Mesh(new THREE.CircleGeometry(Rb, 18), netMat('#26282a', 4, 6, 6, 0.35)); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; trapBody.add(m); }
    bounds = { x: Rb * 0.62, z: Rb * 0.62 }; floorY = 0.012; trapH = Ht; inner = { type: 'round', R: Rt - 0.02, h: Ht };
    space = makeTrapSpace({ type: 'cone', Rb: Rb - 0.012, Rt: Rt - 0.012, y0: 0.012, y1: Ht - 0.008, funnels: [{ yBase: Ht, yTip: Ht - 0.14, rBase: 0.09, rTip: 0.04, out: true }], mesh: true });
  } else {
    const L = tr === 'eel' ? 0.75 : tr === 'fish' ? 0.6 : 0.42, R = tr === 'eel' ? 0.075 : tr === 'fish' ? 0.2 : 0.14;
    const coneTip = tr === 'eel' ? 0.026 : tr === 'fish' ? 0.065 : 0.036;   // 안쪽 끝도 뚫려 있다(원뿔대 — 사용자 「뾰족하게 할 게 아니라」)
    const col = tr === 'eel' ? '#202326' : tr === 'fish' ? '#3c6a58' : '#3a5a8a';
    const mat = tr === 'eel' ? netMat('#3a3e42', 3, 8, 2, 0.38) : netMat(col, 4, 6, 2);   // 장어 통 — 안에 누운 것이 비쳐 보이게(물구멍 사이로)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 16, 1, true), mat);
    tube.rotation.z = Math.PI / 2; tube.position.y = R;
    trapBody.add(tube);
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.008, 4, 16), solid(tr === 'eel' ? 0x2a2d30 : 0xa8c0b0));
      ring.rotation.y = Math.PI / 2; ring.position.set(s * L / 2, R, 0);
      trapBody.add(ring);
      const cone = coneGate(R * 0.94, coneTip, L * 0.22, gateNet(tr === 'eel' ? '#7a828a' : tr === 'fish' ? '#7cb8a0' : '#7a9cd0', tr === 'eel' ? 3 : 4), solid(tr === 'eel' ? 0x9aa2a8 : 0xc8d8d0), s > 0);
      cone.rotation.z = -s * Math.PI / 2; cone.position.set(s * (L / 2 - L * 0.11), R, 0);
      trapBody.add(cone);
    }
    floorY = 0.02; bounds = { x: L / 2 - L * 0.24, z: R * 0.45 }; trapH = R * 2; inner = { type: 'tube', hx: L / 2 - 0.03, R: R - 0.006, cy: R };
    space = makeTrapSpace({ type: 'tube', hx: L / 2 - 0.008, R: R - 0.006, cy: R, tipX: L / 2 - L * 0.22, coneLen: L * 0.22, coneR: R * 0.94, coneTip, mesh: tr !== 'eel' });
  }

  // ── 추 — 아래 테 바깥에 묶은 돌 · 벽돌 · 납추(409(13)). 안쪽 공간을 차지하지 않는다
  if (env.sinker) {
    const { group, half } = buildTrapSinker(THREE, env.sinker), S = space.spec, sp = sinkerSpot(half, S.R + 0.01, S.type === 'tube'), cord = solid(0xe2d6b6);
    group.position.set(...sp.at); group.rotation.y = sp.yaw; trapBody.add(group); group.updateMatrix();
    sp.tie.forEach((t, i) => rod(new THREE.Vector3(...t), new THREE.Vector3((i ? 1 : -1) * half[0] * 0.45, half[1] * 2, -half[2] * 0.6 * (S.type === 'tube' ? 1 : -1)).applyMatrix4(group.matrix), 0.0025, cord, trapBody));
  }

  /** 나오는 구멍(통발 좌표) · 바깥 방향 */
  const exitAt = new THREE.Vector3(...space.exit.at), exitDir = new THREE.Vector3(...space.exit.dir);

  // ── 든 것 ──
  const factory = env.artOf ? createCreatureFactory({ THREE, artOf: env.artOf }) : null;
  /** @type {Map<string, any>} */
  const crit = new Map();
  for (const it of env.items) {
    const node = new THREE.Group();
    let vox = null;
    if (factory && it.vox) { try { vox = factory.build(it.vox); } catch { vox = null; } }
    let alpha = null, top = null, under = null, rad;
    let rig = null;
    if (vox) {
      node.add(vox.root);
      rad = vox.rad * 0.01;
      if (space && !vox.track) { try { rig = makeColliderRig(THREE, vox, { stateful: vox.armRoots != null }); } catch { rig = null; } }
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
    trapBody.add(node);   // 단지 속도 입으로 들여다보면 보인다(사용자 결정)
    crit.set(it.id, {
      it, kind: it.kind, vox, node, top, under, alpha, rad: Math.max(0.02, Math.min(rad, 0.5)),
      t: rng() * 3, hold: Math.max(0, it.hold ?? 0), inTrap: true, free: false, onTray: false, gone: false, swims: !!env.sea && !!vox && swimsInTrap(it.kind),
      vel: new THREE.Vector3(), spin: new THREE.Vector3(), dist: 0, heading: node.rotation.y,
      timer: rng() * 1.5, walk: 0, startle: 0, flick: 0, flipped: false, flipT: 0, esc: 0, escSec: it.escapeSec ?? 0,
      out: false, wanderDir: rng() < 0.5 ? -1 : 1, turn: 0,
      rig, guard: vox && !vox.track ? makeVoxGuard(THREE, vox.root) : null, wall: null, slide: false, vl: new THREE.Vector3(), slideT: 0, cont: { contacts: 0, hooked: 0, tips: 0 },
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
      const dy = [0, -1, 1, -0.5][k % 4] * Math.max(0, Math.min(r * 2.1, inner.R * 0.45, inner.R - r * 1.9));   // 지느러미까지 관 벽 안
      const half = Math.sqrt(Math.max(0, inner.R ** 2 - dy ** 2)) - r;
      b = Math.max(r * 1.2, Math.min(half, inner.R * 0.6)); a = Math.max(0, Math.min(inner.hx, space?.spec.tipX ?? inner.hx) - b - r * 1.5);
      y = inner.cy + dy - r * 1.05;
    } else if (inner.type === 'box') {
      b = Math.min(inner.hz - r, 0.12); a = Math.max(0, inner.hx - b - r); y = floorY + k * r * 2.2;
    } else {
      b = inner.R - r * 1.2; a = 0; y = floorY + k * r * 2.2;
    }
    // 안쪽 공간으로 확인 — 길 위 등뼈가 벽에서 몸 굵기(지느러미 포함)만큼 떨어질 때까지 반원을 좁힌다
    if (space) {
      const need = r * 1.75, y0 = y;   // 몸 굵기 + 등 · 배지느러미
      const fits = (aa, bb) => { const sy = y + r * 1.05; const L = { a: aa, b: bb, z0, per: 4 * aa + 2 * Math.PI * bb }; for (let q = 0; q < 48; q++) { const P = lanePose(L, (q / 48) * L.per); if (space.sdf(P.x, sy, P.z, false) < need) return false; } return true; };
      // 옆벽 입구가 있는 상자는 가운데 칸(입구 사이)을 도는 둥근 길부터 — 길쭉한 길은 양 끝 입구에 걸린다
      if (inner.type === 'box') { b = Math.min(inner.hz - r * 1.9, a + b); a = 0; }
      const b0 = b, a0 = a; let ok = fits(a, b);
      // 바닥에 자리가 없으면(아래 입구 · 낮은 통) 조금씩 높은 데서 다시 찾는다
      for (let up = 0; !ok && up < 6; up++) {
        b = b0; a = a0; y = y0 + up * 0.025;
        for (let it = 0; it < 30 && !(ok = fits(a, b)); it++) { if (b > r * 1.1) b *= 0.93; else a *= 0.9; }
        if (b < r * 1.5 && inner.type !== 'tube') ok = false;
      }
    }
    const per = 4 * a + 2 * Math.PI * b;
    c.lane = { a, b, y, z0, per, s: (k / 3) * per + len, headZ: tk.headZ * 0.01, len };
    // 몸길이만큼 미리 밟아 둔다(처음부터 길 위에 누워 있게)
    for (let q = c.lane.s - len - 0.02; q <= c.lane.s; q += 0.006) placeOnLane(c, q);
    // 409(4) 공 사슬 — 길은 처음 자리만 정한다(점마다 길 위 머리 뒤 마디 자리). 그 뒤는 사슬 물리가 벽 · 바닥 · 자기 몸 · 다른 몸 사이에 유동적으로 눕힌다
    if (c.vox.chainSpec) {
      const L = c.lane, cs = c.vox.chainSpec, segM = cs.segL * 0.01, hy = L.y + tk.r * 1.05 * 0.01, pts = [];
      for (let i = 0; i < cs.n; i++) { const P = lanePose(L, L.s - i * segM); pts.push(trapBody.localToWorld(new THREE.Vector3(P.x, hy, P.z))); }
      c.chainInitPts = pts;   // 사슬은 모든 정의가 끝난 뒤(initialSettle)에 만든다
      c.lane = null;
    }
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
  function placeOnLane(c, s, L = c.lane) {
    const P = lanePose(L, s);
    c.node.position.set(P.x - Math.sin(P.h) * L.headZ, L.y, P.z - Math.cos(P.h) * L.headZ);
    c.node.rotation.set(0, P.h, 0);
    c.heading = P.h; c.dist = s * 100;
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0, track: true, dist: c.dist, heading: P.h }, 0.016);
  }
  // ── 409(4) 긴 몸 = 공 사슬(eelChain.mjs) ──
  // 통발 안(닫힘 · 쏟기) · 바구니 위가 한 물리다. 점마다 「아직 통발 안」 꼬리표 — 입구를 지난 점부터 바구니 벽 · 바닥을 쓴다(반쯤 나온 몸도 그대로).
  function initChain(c, pts) {
    const cs = c.vox.chainSpec, k = c.node.getWorldScale(new THREE.Vector3()).x * 0.01;
    c.chain = createEelChain({ n: cs.n, seg: cs.segL * k, radii: cs.radii.map((r) => r * k) });
    c.chain.place(pts);
    c.chainIn = new Uint8Array(cs.n).fill(c.inTrap || c.slide ? 1 : 0);
    c.chainT = 0; c.timer = 0;
    poseFromChain(c);
  }
  /** 지금 몸 자세의 점 자리(세상) — 손에서 내려놓을 때 사슬을 다시 놓는다 */
  function chainPointsNow(c) {
    const F = c.vox.chainSpec.frames, out = [];
    c.node.updateMatrixWorld(true);
    for (const f of F) out.push(f.getWorldPosition(new THREE.Vector3()));
    out.push(F[F.length - 1].localToWorld(new THREE.Vector3(c.vox.chainSpec.segL, 0, 0)));
    return out;
  }
  const cX = new THREE.Vector3(), cY = new THREE.Vector3(), cZ = new THREE.Vector3(), cM = new THREE.Matrix4(), cQ = new THREE.Quaternion(), cP = new THREE.Quaternion(), cA = new THREE.Vector3(), cB = new THREE.Vector3();
  /** 사슬 점을 몸 마디가 겨눈다(머리 → 꼬리 · 등은 위) · 머리 자리가 점 0에 오게 몸을 옮긴다 */
  function poseFromChain(c) {
    const ch = c.chain, F = c.vox.chainSpec.frames, g = c.node;
    ch.point(0, cA); ch.point(1, cB);
    c.heading = Math.atan2(cA.x - cB.x, cA.z - cB.z);
    if (g.parent === scene) g.rotation.set(0, c.heading, 0);
    g.updateMatrixWorld(true);
    for (let i = 0; i < F.length; i++) {
      ch.point(i, cA); ch.point(i + 1, cB);
      cX.subVectors(cB, cA); if (cX.lengthSq() < 1e-14) continue; cX.normalize();
      cY.copy(UP).addScaledVector(cX, -UP.dot(cX)); if (cY.lengthSq() < 1e-6) cY.set(0, 0, 1).addScaledVector(cX, -cX.z); cY.normalize();
      cZ.crossVectors(cX, cY);
      cM.makeBasis(cX, cY, cZ); cQ.setFromRotationMatrix(cM);
      F[i].parent.getWorldQuaternion(cP);
      F[i].quaternion.copy(cP.invert().multiply(cQ));
      F[i].updateMatrixWorld(true);
    }
    F[0].getWorldPosition(cB); ch.point(0, cA);
    const par = g.parent, a = par.worldToLocal(cA.clone()), b = par.worldToLocal(cB.clone());
    g.position.add(a.sub(b));
    g.updateMatrixWorld(true);
  }
  /** 머리 쪽 몸이 한쪽으로 말린 각(rad · 앞 열두 마디 — 머리가 도는 쪽이 부호) */
  function curlOf(ch) {
    let sum = 0, was = null;
    for (let i = 0; i < Math.min(12, ch.n - 1); i++) { ch.point(i, cX); ch.point(i + 1, cY); const h = Math.atan2(cX.x - cY.x, cX.z - cY.z); if (was !== null) sum += angDiff(was, h); was = h; }
    return sum;
  }
  /** 한 틀 — 통발 안(닫힘: 가끔 천천히 기어 자리를 바꿈 · 쏟기: 머리가 입구로) · 바구니(손을 피해 기어 다님) */
  function chainTick(c, dt, hp) {
    const ch = c.chain, n = ch.n, open = phase !== 'closed';
    trapBody.updateMatrixWorld(true); trapBody.getWorldQuaternion(qC);
    // 409(5) 통발 안 점은 통발이 움직인 만큼 함께 옮긴다(앞 틀 통발 자리 → 지금 자리)
    if (c.trapM) { mC.copy(trapBody.matrixWorld).multiply(mD.copy(c.trapM).invert()); for (let i = 0; i < n; i++) if (c.chainIn[i]) ch.carry(i, mC.elements); }
    (c.trapM ??= new THREE.Matrix4()).copy(trapBody.matrixWorld);
    if (c.slide) {
      // 나가는 데 걸린 시간은 여기서 센다(상자 통발은 slideStep을 거치지 않아 slideT가 늘지 않았다 — 구멍 윗턱에 꼬리가 걸린 채 끝나지 않았다)
      c.chainSlideT = (c.chainSlideT ?? 0) + dt;
      for (let i = 0; i < n; i++) if (c.chainIn[i]) { ch.point(i, cA); trapBody.worldToLocal(cA); if (space.beyond(cA.x, cA.y, cA.z) > ch.R[i] || c.chainSlideT > 6) c.chainIn[i] = 0; }
    }
    const sdfOf = (i, x, y, z) => {
      if (c.out) return ground.solid(x, y, z, 0.012);   // 409(14) 테두리를 넘는 몸 — 벽도 디딜 면이다
      if (c.chainIn[i]) {
        cA.set(x, y, z); trapBody.worldToLocal(cA);
        const d = space.sdf(cA.x, cA.y, cA.z, open); space.normal(cA.x, cA.y, cA.z, open, N2);
        cB.set(N2.x, N2.y, N2.z).applyQuaternion(qC);
        // 쏟는 동안은 바구니 바닥도 막이다(입구가 바닥 가까이 내려와 나오던 몸이 바닥 밑으로 끼였다)
        if (open) { const d2 = traySpace.sdf(x, y, z, false); if (d2 < d) { traySpace.normal(x, y, z, false, N2); return { d: d2, nx: N2.x, ny: N2.y, nz: N2.z }; } }
        return { d, nx: cB.x, ny: cB.y, nz: cB.z };
      }
      const d = traySpace.sdf(x, y, z, false); traySpace.normal(x, y, z, false, N2);
      return { d, nx: N2.x, ny: N2.y, nz: N2.z };
    };
    // 다른 몸 — 같은 곳(통발 안 · 바구니)의 사슬 점 · 몸통 점
    const others = [], here = c.onTray;
    for (const o of crit.values()) {
      if (o === c || o.gone || hold.id === o.it.id || !!o.onTray !== !!here) continue;
      if (o.chain) for (let i = 0; i < o.chain.n; i += 1) { o.chain.point(i, cA); others.push({ x: cA.x, y: cA.y, z: cA.z, r: o.chain.R[i] }); }
      else if (o.rig && here) for (const b of o.rig.bodyWorld([])) others.push({ x: b.p.x, y: b.p.y, z: b.p.z, r: b.r });
    }
    // 머리 끌기
    ch.point(0, cA);
    let pull = 0, scared = false, back = false;
    c.timer -= dt;
    if (c.slide) {
      // 입구 밖 바구니 바닥 위 — 통발 축을 수평으로 눕힌 쪽으로(입구가 바닥 가까이 기울어 있어 축 그대로면 바닥 밑을 끈다)
      // 머리는 입구 한가운데(축)를 지나 나간다 — 입구 아래 테두리는 바구니 바닥에 닿아 있어 그 틈으로 끌면 끼인다
      trapBody.localToWorld(cB.copy(exitAt).addScaledVector(exitDir, -0.02));
      trapBody.localToWorld(vB.copy(exitAt).addScaledVector(exitDir, 0.2));
      ch.point(0, vA); trapBody.worldToLocal(vA);
      if (space.beyond(vA.x, vA.y, vA.z) > -0.03) cB.copy(vB);
      if (!c.chainIn[0]) {
        // 머리가 나왔으면 바구니 가운데 쪽으로 기어가며 몸을 끌어낸다(입구 밑 한 점에 멈추면 몸통이 입구에 걸린 채 남는다)
        ch.point(0, vA); const ax = -trapG.position.x, az = -trapG.position.z, al = Math.hypot(ax, az) || 1;
        cB.set(vA.x + ax / al * 0.15, 0, vA.z + az / al * 0.15);
      }
      cB.y = Math.max(cB.y, TRAY.floor + ch.R[0] * 1.1);
      ch.steer(cB.x, cB.y, cB.z, c.chainIn[0] ? 0.3 : 0.14); pull = 1;
    } else if (c.inTrap) {
      if (c.timer <= 0) {
        c.timer = 1.5 + rng() * 3;
        c.walk = rng() < 0.4 ? 1 : 0;
        if (c.walk) {
          // 안쪽 빈 곳 아무 데나(머리 굵기 두 배 넘게 벽에서 떨어진 곳)
          const S = space.spec;
          for (let q = 0; q < 20; q++) {
            const hx = S.hx ?? S.R ?? 0.2, x = (rng() * 2 - 1) * hx * 0.8, z = (rng() * 2 - 1) * (S.hz ?? S.R ?? 0.1) * 0.8, y = (S.cy ?? floorY + 0.03) + (rng() - 0.5) * 0.02;
            if (space.sdf(x, y, z, false) > ch.R[0] * 2) { (c.chainGoal ??= new THREE.Vector3()).set(x, y, z); break; }   // 409(5) 통발 좌표로 — 세상 좌표로 두면 통발을 들어 올린 뒤 옛 자리(통발 밖)로 머리를 끌었다
          }
        }
      }
      // 409(11) 닫힌 통발 — 손이 가까우면 손에서 먼 구석으로 머리부터 달아난다
      if (c.vox.backs && !open && hand.pt3 && hand.pt3.distanceTo(cA) < 0.2 && !(c.walk && c.timer > 0)) {
        const S = space.spec, hx = (S.hx ?? S.R ?? 0.2) * 0.8; trapBody.worldToLocal(cB.copy(hand.pt3));
        (c.chainGoal ??= new THREE.Vector3()).set(cB.x > 0 ? -hx : hx, S.cy ?? floorY + 0.03, 0); c.walk = 1; c.timer = 2.2;
      }
      if (c.walk && c.chainGoal && !open) { trapBody.localToWorld(cB.copy(c.chainGoal)); ch.steer(cB.x, cB.y, cB.z, 0.04); pull = 1; } else ch.steer(0, 0, 0, 0);   // 들어 올리는 동안은 기지 않는다
    } else {
      // 409(6) 손과 몸 사이는 몸 어디든 가장 가까운 점으로 — 가운데(뿌리)만 재면 60cm 몸의 머리 · 꼬리에 손을 대도 몰랐다
      let near = 9; if (hp) for (let i = 0; i < n; i++) { ch.point(i, cB); near = Math.min(near, Math.hypot(cB.x - hp.x, cB.z - hp.z)); }
      scared = near < 0.1;
      if (c.escSec > 0 && !scared) c.esc += dt / c.escSec;
      if (c.out || (c.escSec > 0 && c.esc >= 0.6 && ground.outward(cA.x, cA.z).d < 0.12)) {
        // 409(14) 머리를 테두리에 얹고 넘어가면 몸이 그 길을 따라 미끄러진다
        c.out = true; const e = (c.way ??= ground.outward(cA.x, cA.z)), w = e.x ? TRAY.x - cA.x * e.x : TRAY.z - cA.z * e.z, R0 = ch.R[0], over = TRAY.rim + R0 * 1.6;
        const wall = w > -TW - R0 && w < R0 * 3.4, climb = wall && cA.y < TRAY.rim + R0;
        c.heading = Math.atan2(e.x, e.z);
        ch.steer(cA.x + e.x * (climb ? -0.002 : 0.05), climb ? over + 0.03 : wall ? over : ground.at(cA.x, cA.z) + R0, cA.z + e.z * (climb ? -0.002 : 0.05), 0.15, true); pull = 1;
      } else {
      // 409(11) 나아가는 쪽은 언제나 머리다(사용자 「장어류 머리가 아닌 꼬리가 이동하는 방향이 되어 있음」 — 손만 가까우면 3.5초씩 꼬리부터 기었다).
      // 머리 바로 앞에 손이 오면 움찔 한 번 뺐다가(0.3초 · 4cm 안팎) 머리를 돌려 달아난다
      c.flinchCd = Math.max(0, (c.flinchCd ?? 0) - dt);
      if (c.vox.backs && hp && Math.hypot(cA.x - hp.x, cA.z - hp.z) < 0.08 && c.flinchCd <= 0) { c.revT = 0.3; c.flinchCd = 4; }
      if ((c.revT = Math.max(0, (c.revT ?? 0) - dt)) > 0) {
        ch.point(n - 1, cB); ch.point(n - 2, vA); vA.subVectors(cB, vA).setY(0).normalize();
        ch.steerTail(cB.x + vA.x * 0.05, TRAY.floor + ch.R[n - 1], cB.z + vA.z * 0.05, 0.1); pull = 1; back = true;
      } else {
      c.stuckT = c.walk && c.headWas && cA.distanceTo(c.headWas) < 0.02 * dt ? (c.stuckT ?? 0) + dt : 0;
      (c.headWas ??= new THREE.Vector3()).copy(cA);
      // 머리가 막혔다(다른 몸 · 구석) — 먼저 고개를 돌려 비켜 간다. 그래도 1초 넘게 못 가면 잠깐만 물러난다
      // 제 몸이 둘러싼 자리(머리를 말아 넣음)면 돌아도 못 나온다 — 0.6초 넘게 말려 있으면 1초 동안 몸을 편다(머리를 들어 타 넘기는 목이 도르래처럼 걸려 제자리였다)
      const curl = curlOf(ch);
      c.curlT = Math.abs(curl) > 2.4 ? (c.curlT ?? 0) + dt : 0;
      if (c.curlT > 0.6 && !(c.unrollT > 0)) { c.unrollT = 1; c.curlT = c.stuckT = 0; }
      c.unrollT = Math.max(0, (c.unrollT ?? 0) - dt);
      if (c.stuckT > 0.3 && !c.dodged) { c.dodged = true; c.aimH = c.heading + (rng() < 0.5 ? -0.9 : 0.9); }
      if (!c.stuckT) c.dodged = false;
      if (c.stuckT > 1.2) { c.stuckT = 0; c.revT = 0.4; c.aimH = c.heading + (rng() < 0.5 ? -0.9 : 0.9); }
      if (c.timer <= 0) { c.timer = 0.6 + rng(); c.turn = (rng() - 0.5) * 2.0; c.walk = rng() < 0.8 ? 1 : 0; }
      // 409(6) 갈 방향은 따로 이어 간다(지금 머리 방향에서 ±0.9 rad까지) — 틀마다 머리 방향에서 다시 셈하니 초당 0.2 rad도 못 돌아 테두리에 머리를 댄 채 멈췄다
      let h = c.heading + clamp(angDiff(c.aimH ?? c.heading, c.heading), -0.9, 0.9) + (c.turn ?? 0) * dt;
      const m = ch.R[0] * 3, lx = cA.x + Math.sin(h) * 0.12, lz = cA.z + Math.cos(h) * 0.12;
      if (Math.abs(lx) > TRAY.x - m || Math.abs(lz) > TRAY.z - m) h += clamp(angDiff(Math.atan2(-cA.x, -cA.z), h) * 4, -2.6, 2.6) * dt;
      if (scared) h += clamp(angDiff(Math.atan2(cA.x - hp.x, cA.z - hp.z), h) * 2, -1.5, 1.5) * dt;
      // 한쪽으로 너무 말렸으면(140° 넘게) 반대로 푼다
      if (Math.abs(curl) > 2.4) h -= Math.sign(curl) * 2.2 * dt;
      c.aimH = h;
      const v = scared ? 0.26 : 0.1;
      // 409(7) 머리가 좌우로 물결치며 나아가고 몸은 그 길을 밟는다 — 전에는 머리는 곧게 가고 몸만 시계로 옆으로 흔들어 바닥을 쓸었다
      c.crawlD = (c.crawlD ?? 0) + (c.walk || scared ? v * dt : 0);
      const hs = h + Math.sin(c.crawlD / (ch.seg * (n - 1) * 0.5) * Math.PI * 2) * 0.55;
      if (c.walk || scared) { ch.steer(cA.x + Math.sin(hs) * 0.05, TRAY.floor + ch.R[0], cA.z + Math.cos(hs) * 0.05, v, true); pull = 1; } else ch.steer(0, 0, 0, 0);
      }
      }
    }
    ch.straighten(c.onTray && !c.slide ? Math.min(1, (c.unrollT ?? 0) * 3) : 0);
    ch.step(Math.min(dt, 0.1), { sdfOf, others, light: c.out ? 4 : 0, damp: 0.86, grip: c.onTray && !c.slide ? (c.unrollT > 0 ? 0.1 : 0.6) : 0, wiggle: pull && !(c.onTray && !c.slide) ? 0.02 : 0, t: back ? -c.t * 1.8 : c.t });   // 물러날 때는 몸 물결도 거꾸로
    c.vox.anim(c.t, { walk: pull, swim: 0, startle: scared ? 0.8 : 0, water: 0, chain: true }, dt);
    c.vox.solidFloor?.(c.out ? 0 : open ? TRAY.floor : null);   // 409(6) 입구에서 바닥으로 꺾이는 자리 — 점은 바닥 위인데 그 사이 몸이 바닥을 1 ~ 1.7cm 스쳤다
    poseFromChain(c);
    if (c.slide && !c.chainIn.some(Boolean)) { scene.attach(c.node); c.slide = false; c.free = false; c.onTray = true; }
  }

  /** 문어 팔끝이 붙을 자리 — 통발 안쪽 바닥 · 벽 안으로 가둔다 */
  function clampInside(w) {
    if (space) {
      const l = trapBody.worldToLocal(w.clone()), d = space.sdf(l.x, l.y, l.z, false) - 0.012;   // 팔끝 굵기만큼 안쪽
      if (d < 0) { space.normal(l.x, l.y, l.z, false, N2); l.x -= N2.x * d; l.y -= N2.y * d; l.z -= N2.z * d; }
      return trapBody.localToWorld(l);
    }
    if (!inner) return w;
    const l = trapBody.worldToLocal(w.clone());
    if (inner.type === 'box') { l.x = clamp(l.x, -inner.hx, inner.hx); l.z = clamp(l.z, -inner.hz, inner.hz); l.y = floorY; }
    else if (inner.type === 'round') { const d = Math.hypot(l.x, l.z); if (d > inner.R) { l.x *= inner.R / d; l.z *= inner.R / d; } l.y = floorY; }
    else { l.x = clamp(l.x, -inner.hx, inner.hx); const dz = clamp(l.z, -inner.R * 0.8, inner.R * 0.8); l.z = dz; l.y = inner.cy - Math.sqrt(Math.max(0, inner.R ** 2 - dz ** 2)); }
    return trapBody.localToWorld(l);
  }

  // ── 3D 안쪽 공간 안의 몸 — 바닥에 내려앉고 · 휜 바닥에 기울고 · 서로 밀어내 쌓이고 · 다리는 벽에 기댄다 ──
  const UP = new THREE.Vector3(0, 1, 0), N2 = { x: 0, y: 0, z: 0 }, P3 = { x: 0, y: 0, z: 0 };
  const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), vA = new THREE.Vector3(), vB = new THREE.Vector3();
  const mC = new THREE.Matrix4(), mD = new THREE.Matrix4();
  const clingFactor = env.clingFactor ?? ((frac, hooked) => 0.35 + 0.9 * frac + 0.15 * Math.min(4, hooked));
  /** 게 일부는 그물 벽 · 천장에 매달린다(사용자 결정 「실제처럼 벽 · 천장까지」) */
  if (space?.meshy && (space.spec.type === 'box' || space.spec.type === 'vcyl' || space.spec.type === 'cone')) {
    for (const c of crit.values()) {
      if (!c.rig || c.kind !== 'crab' || rng() > 0.45) continue;
      const S = space.spec;
      let p, n;
      // 옆벽에 서려면 몸 폭이 통 높이 안에 들어가야 한다 — 낮은 통(납작한 원형 통발)은 천장 그물에 매달린다
      const tall = (S.y1 - S.y0) > c.rad * 1.7;
      if (!tall) { const a = rng() * Math.PI * 2, rr = (S.R ?? Math.min(S.hx ?? 1, S.hz ?? 1)) * 0.45 * rng(); p = new THREE.Vector3(Math.cos(a) * rr, S.y1, Math.sin(a) * rr); n = new THREE.Vector3(0, -1, 0); }
      else if (S.type === 'box') {
        const w = Math.floor(rng() * 5);
        if (w === 4) { p = new THREE.Vector3((rng() - 0.5) * S.hx, S.y1, (rng() - 0.5) * S.hz); n = new THREE.Vector3(0, -1, 0); }
        else { const sx = w < 2 ? (w ? 1 : -1) : 0, sz = w >= 2 ? (w === 3 ? 1 : -1) : 0; p = new THREE.Vector3(sx ? sx * S.hx : (rng() - 0.5) * S.hx, S.y0 + (S.y1 - S.y0) * (0.45 + rng() * 0.3), sz ? sz * S.hz : (rng() - 0.5) * S.hz); n = new THREE.Vector3(-sx, 0, -sz); }
      } else {
        const a = rng() * Math.PI * 2, y = S.y0 + (S.y1 - S.y0) * (0.35 + rng() * 0.3);
        const R = S.type === 'cone' ? S.Rb + (S.Rt - S.Rb) * (y - S.y0) / (S.y1 - S.y0) : S.R;
        p = new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R); n = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
      }
      // 입구 · 미끼통이 있는 자리에는 매달리지 않는다
      if (space.sdf(p.x + n.x * c.rad * 0.5, p.y + n.y * c.rad * 0.5, p.z + n.z * c.rad * 0.5) < c.rad * 0.35) continue;
      c.wall = { p, n };
      qA.setFromUnitVectors(UP, n); qB.setFromAxisAngle(UP, rng() * Math.PI * 2);
      c.node.quaternion.multiplyQuaternions(qA, qB);
      c.node.position.copy(p).addScaledVector(n, c.rig.halfHeight() + 0.006);
    }
  }
  /** 통발 안 몸 하나 — 매달린 것은 제자리 · 나머지는 바닥으로 가라앉아 바닥 법선대로 기운다 */
  // 한 틀에 몸을 미는 양 상한(m) — 가장 깊이 박힌 블록이 바뀌는 순간 몸이 통째로 튀지 않게(처음 자리 잡기에서는 풀어 둔다)
  const CAP_IN = 0.006, CAP_TRAY = 0.02;   // 통 안(느리게 쌓임) · 바구니(튀는 새우 · 걷는 게가 테두리에 부딪힘)
  let pushCap = CAP_IN;
  const capPush = (v) => { const l = Math.hypot(v.x, v.y, v.z); if (l > pushCap) { const k = pushCap / l; v.x *= k; v.y *= k; v.z *= k; } return v; };
  function settleBody(c, dt, open) {
    const g = c.node;
    if (c.wall) {
      // 매달린 자리는 처음 자리 잡을 때만 당겨 붙인다(그 뒤로 당기면 밀어내는 벽과 서로 당기고 밀며 떤다)
      if (!c.wall.set) { vA.copy(c.wall.p).addScaledVector(c.wall.n, c.rig.halfHeight() + 0.006); g.position.lerp(vA, 0.2); }
    } else {
      // 물속이라 천천히 가라앉는다(속도) — 바닥에 닿으면 속도를 지운다(매 틀 13mm 꺼졌다 밀려 올라오는 떨림 고침)
      // 받쳐졌던 몸(바닥 · 다른 몸 · 다리)은 몇 틀 동안 가라앉히지 않는다 — 가라앉힘과 밀어 올림이 번갈아 떨지 않게
      if ((c.ground ?? 0) > 0) { c.ground--; c.vy = 0; }
      else { c.vy = Math.min(0.12, (c.vy ?? 0) + 0.6 * dt); g.position.y -= c.vy * dt; }
      c.rig.floorNormal(space, trapBody, open, N2);
      if (N2.y > 0.25) {
        vA.set(N2.x, N2.y, N2.z);
        qA.setFromUnitVectors(UP, vA); qB.setFromAxisAngle(UP, c.heading); qC.multiplyQuaternions(qA, qB);
        g.quaternion.slerp(qC, 0.25);
      }
    }
    for (let i = 0; i < 3; i++) if (c.rig.bodyPush(space, trapBody, open, P3)) { if (P3.y > 0) { c.vy = 0; c.ground = 8; } capPush(P3); g.position.x += P3.x; g.position.y += P3.y; g.position.z += P3.z; } else break;
  }
  /** 몸끼리 — 겹치면 서로 밀어낸다(위로도 — 올라타 쌓인다) */
  function separateBodies(list) {
    const pts = list.map((c) => c.rig.bodyWorld([]));
    trapBody.getWorldQuaternion(qA); qB.copy(qA).invert();
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      for (const a of pts[i]) for (const b of pts[j]) {
        const d = a.p.distanceTo(b.p), m = a.r + b.r;
        if (d >= m || d < 1e-6) continue;
        vA.subVectors(a.p, b.p).multiplyScalar((m - d) / d * 0.5);
        // 아래 것은 바닥에 눌려 있으니 위로 올라타는 쪽으로 조금 더
        if (vA.y > 0 || Math.abs(vA.y) < 1e-4) vA.y += (m - d) * 0.25;
        vB.copy(vA).applyQuaternion(qB);
        const A = list[i], B = list[j], fa = !A.wall && !A.hidden, fb = !B.wall && !B.hidden;
        if (A.sleep && B.sleep) continue;
        // 깬 몸이 자는 몸을 세게 밀면(2mm 넘게) 자는 몸도 깬다 · 아니면 자는 몸은 벽처럼 버틴다
        if ((m - d) > 0.002) { if (A.sleep) wake(A, 0.3); if (B.sleep) wake(B, 0.3); }
        capPush(vB);
        // 아래 몸에 받쳐지면 떨어지던 속도를 지운다(받쳐진 채로 매 틀 꺼졌다 밀려 오르는 떨림 막기)
        // 몸끼리는 아래로 밀지 않는다(아래 몸을 바닥에 박아 넣으면 바닥이 다시 밀어 올려 위아래로 떤다) — 위 몸이 올라탄다
        const up = Math.abs(vB.y) * 2;
        if (fa && !A.sleep) { A.node.position.x += vB.x; A.node.position.z += vB.z; if (vB.y > 0) { A.node.position.y += up; A.vy = 0; A.ground = 8; } }
        if (fb && !B.sleep) { B.node.position.x -= vB.x; B.node.position.z -= vB.z; if (vB.y < 0) { B.node.position.y += up; B.vy = 0; B.ground = 8; } }
      }
    }
    return pts;
  }
  /** 마지막 지킴 — 블록이 벽 밖이면 몸째 민다. frame이 노드 부모와 다르면(바구니) 세상 좌표 그대로 */
  const guardTol = (sp) => (sp.meshy ? 0.006 : 0);
  function voxGuard(c, sp, frame, open) {
    let deep = 0;
    for (let i = 0; i < 3; i++) {
      deep = c.guard(sp, frame, open, guardTol(sp), P3, i === 0 ? 3 : 1);   // 둘째부터는 블록 하나하나
      if (!deep) break;
      vA.set(P3.x, P3.y, P3.z);
      capPush(vA);
      if (frame !== c.node.parent) { frame.getWorldQuaternion(qA); vA.applyQuaternion(qA); }
      c.node.position.add(vA);
      if (vA.y > 0) { c.vy = 0; c.ground = 8; }
      if (c.vl) { const l = vA.length(); if (l > 1e-6) { vB.copy(vA).divideScalar(l); const vn = c.vl.dot(vB); if (vn < 0) c.vl.addScaledVector(vB, -vn); } }
    }
    return deep;
  }
  /** 바구니 위 몸통을 바닥 · 테두리 안으로(뒤집힌 등딱지 · 옆으로 누운 고기 · 새우 꼬리) — 다리 풀기 전이면 몸통만 */
  function trayPush(c, bodyOnly = false) {
    for (let i = 0; i < 2; i++) if (c.rig.bodyPush(traySpace, scene, false, P3)) c.node.position.add(capPush(vA.set(P3.x, P3.y, P3.z))); else break;
    if (!bodyOnly && c.guard) voxGuard(c, traySpace, scene, false);
  }
  /** 다리 · 팔 — 벽 안으로(다른 몸통은 막) */
  function solveAllLimbs(list, pts, sp, frame, open, smooth = 0.25) {
    list.forEach((c, i) => {
      if (c.sleep || c.hidden) return;   // 자는 몸 · 숨은 문어는 그 자세 그대로(다른 몸의 막으로만 쓴다)
      const obs = [];
      pts.forEach((pp, j) => { if (j !== i) obs.push(...pp); });
      c.cont = c.rig.solveLimbs(sp, frame, open, obs, 2, smooth);
      voxGuard(c, sp, frame, open);
    });
  }

  // ── 자리를 잡으면 멈춘다(사용자 결정 「멈추고 일이 있을 때만 깨움」) ──
  // 몸이 0.3mm 안에서 10틀 머무르면 잔다 — 물리도 애니메이션도 돌지 않아 자세가 그대로 선다.
  // 깨우는 것 = 쏟기 · 흔들기 · 걷기 시작 · 다른 몸에 밀림.
  function wake(c, sec = 0.6) { c.sleep = false; c.awakeT = Math.max(c.awakeT ?? 0, sec); c.still = 0; }
  function sleepCheck(c, dt) {
    if (c.hidden) return;
    const p = c.node.position, lp = c.lastP ?? (c.lastP = p.clone());
    const moved = p.distanceTo(lp); lp.copy(p);
    c.awakeT = Math.max(0, (c.awakeT ?? 0) - dt);
    if (c.walk || c.awakeT > 0 || moved > 0.0003) { c.still = 0; return; }
    if (++c.still >= 10) c.sleep = true;
  }

  // ── 문어 숨은 자세(사용자 결정 「벽을 따라 둘러 감기」) ──
  // 몸통은 통 안쪽 깊은 곳(단지면 막힌 쪽)에 등을 대고 입구 · 가운데를 본다. 팔은 팔뿌리에서 바깥으로 뻗다가
  // 벽에 닿으면 벽면을 따라 둘레로 감아 돈다 — 반지름이 아니라 길이로 펼치니 통보다 커도 들어간다(빨판이 바깥).
  // 몸통이 그래도 박히면 0.8배까지만 눌린다(물렁한 외투막).
  const axisOf = () => (space.spec.type === 'pot' || space.spec.type === 'tube' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  function placeHider(c) {
    const S = space.spec, g = c.node;
    if (S.type === 'pot') {
      // 단지 배가 가장 부른 곳 — 뒤 끝(바닥이 좁게 오므라든 곳)에 두면 벽이 몸을 입구 목으로 밀어내 목에 끼였다
      let uw = 0.5, rw = 0; for (let u = 0.15; u <= 0.85; u += 0.01) { const r = S.profile(u); if (r > rw) { rw = r; uw = u; } }
      g.position.set(-S.L / 2 + uw * S.L, g.position.y, 0); c.heading = Math.PI / 2;
      // 몸(외투막까지)의 가운데를 그 자리에 — 머리를 거기 두면 외투막이 좁은 뒤 끝에 걸려 몸 전체가 입구 쪽으로 밀렸다
      if (c.vox?.armRoots) { g.quaternion.setFromAxisAngle(UP, c.heading); const P = bodyVoxelsLocal(c, 5); if (P.length) { const cx = P.reduce((a, p) => a + p.x, 0) / P.length; g.position.x += (-S.L / 2 + uw * S.L) - cx; } }
    }
    else {
      // 옆벽에 등을 대고 가운데를 본다 — 가운데서 한 방향으로 물러나다 몸통이 벽에 닿기 직전에 선다
      const a = Math.atan2(g.position.z, g.position.x) || rng() * Math.PI * 2;
      c.heading = Math.atan2(-Math.cos(a), -Math.sin(a));   // 앞(+z)이 가운데 쪽
      g.quaternion.setFromAxisAngle(UP, c.heading);
      let rr = 0;
      for (let i = 0; i < 60; i++) {
        g.position.set(Math.cos(a) * (rr + 0.005), g.position.y, Math.sin(a) * (rr + 0.005));
        if (c.rig.bodyPush(space, trapBody, false, P3) && Math.abs(P3.y) < Math.hypot(P3.x, P3.z)) break;
        rr += 0.005;
      }
      g.position.set(Math.cos(a) * rr, g.position.y, Math.sin(a) * rr);
    }
    g.quaternion.setFromAxisAngle(UP, c.heading);
  }
  /** 409(4) 몸통을 바닥에 내려놓는다 — 몸통 점 밑(반지름만큼 아래)이 아직 빈 곳이면 내린다(단지 · 관 안에서 몸이 떠 있었다 — 사용자 리포트) */
  function lowerToFloor(c) {
    const g = c.node;
    if (!c.vox?.armRoots) {
      const l = new THREE.Vector3();
      for (let it = 0; it < 80; it++) {
        g.updateMatrixWorld(true);
        let room = 1e9;
        for (const b of c.rig.bodyWorld([])) { l.copy(b.p); trapBody.worldToLocal(l); room = Math.min(room, space.sdf(l.x, l.y - b.r, l.z, false)); }
        if (room <= 0.003) break;
        g.position.y -= Math.min(0.004, room - 0.002);
      }
      g.updateMatrixWorld(true);
      return;
    }
    fitHider(c, 3);
  }
  /**
   * 문어 몸을 통 안에 맞춘다 — 그려진 몸 칸(외투막 · 머리 · 막)이 모두 벽 안에 드는 가장 낮은 자리. 자리가 없으면 무른 몸을 오므린다(0.5배까지 · 나오면 다시 편다).
   * 409(13) 전에는 「박혔으면 올린다」만 되풀이해 관보다 큰 문어가 관 밖 58cm 위에 떠 있었고, 흔들 때는 좁은 목에 드는지 보지 않아 벽을 뚫고 나왔다.
   */
  function fitHider(c, stride, open = false) {
    const g = c.node, at = g.position.clone(), s0 = g.scale.x, rel = bodyVoxelsLocal(c, stride).map((p) => p.sub(at)), b = space.box(), GAP = 0.005;   // 칸 가운데로 재니 칸 반 개(약 4mm)를 더
    const slides = isPot && !open ? [0, -0.01, 0.01, -0.02, 0.02, -0.035] : [0];
    let best = null;
    for (let s = s0; s >= 0.5 - 1e-6; s *= 0.94) {
      const k = s / s0, low = rel.reduce((m, p) => Math.min(m, p.y), 0) * k;
      for (const dx of slides) for (let y = b[1] - low; y < b[4]; y += 0.004) {
        let room = 1e9;
        for (const p of rel) { room = Math.min(room, space.sdf(at.x + dx + p.x * k, y + p.y * k, at.z + p.z * k, open)); if (best && room < GAP && room <= best.room) break; }
        if (!best || room > best.room) best = { room, x: at.x + dx, y, s };
        if (room >= GAP) { g.position.set(best.x, y, at.z); g.scale.setScalar(s); g.updateMatrixWorld(true); return; }
      }
    }
    if (best) { g.position.set(best.x, best.y, at.z); g.scale.setScalar(best.s); }
    g.updateMatrixWorld(true);
  }
  /** 문어 몸 칸(팔 밖)의 통발 좌표 — stride칸마다 */
  function bodyVoxelsLocal(c, stride) {
    const roots = new Set(c.vox.armRoots), out = [];
    c.node.updateMatrixWorld(true); trapBody.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(trapBody.matrixWorld).invert();
    c.node.traverse((o) => {
      if (!o.isInstancedMesh) return;
      for (let q = o; q; q = q.parent) if (roots.has(q)) return;
      for (let i = 0; i < o.count; i += stride) { o.getMatrixAt(i, mI); mW.multiplyMatrices(o.matrixWorld, mI).premultiply(inv); out.push(new THREE.Vector3().setFromMatrixPosition(mW)); }
    });
    return out;
  }
  /**
   * 숨은 자세 — 409(4) 다시 짬(사용자 — 「다리가 어느 정도는 늘어나거나 줄어들 수 있기 때문에 … 길이를 절대적으로 지키는 선에서 공간에 최적의 배치를 하기보다는,
   * 다리끼리도 겹칠 수도 있고, 일부 다리는 좀 줄이는 대신 몸통부 연결부를 조금 불리기도」 · 「머리부와 몸통부가 바닥에 붙어있어도 되는데, 들려있잖아」).
   *  ① 몸통을 바닥에 내린다 ② 팔은 먼저 바닥으로 내려가 바닥 · 아래 벽을 따라 눕는다 — 몸 높이 위로는 올라가지 않는다(관 둘레를 고리로 감던 것)
   *  ③ 그 높이에 막히면 관 길이 방향으로 돌아 눕고, 그래도 자리가 없으면 팔을 줄인다(0.55배까지 · 줄면 굵어지고 팔 사이 막이 부푼다)
   *  ④ 다른 팔과는 반쯤 겹쳐도 된다 ⑤ 팔끝은 말린다.
   * @param {number[]} [only] 벽을 감을 팔(나머지는 몸 가까이 말아 둔다 — 흔들어 하나씩 놓을 때)
   */
  function hidePose(c, only, open = false) {
    const v = c.vox;
    if (!v.aimArm) return;
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 1, water: 0, coil: 0.6, hide: true }, 1 / 30);   // 팔을 몸 가까이 모은 데서 출발 · 외투막은 뒤로 눕힌다
    trapBody.updateMatrixWorld(true);
    if (!only && !open) lowerToFloor(c);
    const ax = axisOf(), toL = (w) => trapBody.worldToLocal(w.clone()), toW = (l) => trapBody.localToWorld(l.clone());
    const body = c.rig.bodyWorld([]).map((b) => ({ p: toL(b.p), r: b.r }));
    const ctr = body.reduce((a, b) => a.add(b.p), new THREE.Vector3()).divideScalar(body.length);
    const hMax = ctr.y + Math.max(...body.map((b) => b.r)) * 0.35;   // 팔이 올라갈 수 있는 높이 — 몸통 가운데보다 조금 위까지
    const placed = [];
    const nrm = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Vector3();
    for (let k = 0; k < 8; k++) {
      if (only && !only.includes(k)) continue;
      const sgn = k % 2 ? 1 : -1, along = (k % 4 < 2 ? 1 : -1);
      let f = 1, pts = null, mine = [];
      for (let tr = 0; tr < 4; tr++) {
        v.armScale?.(k, f);
        const P0 = v.armPoints(k).map(toL), seg = P0[0].distanceTo(P0[1]), RR = v.armRadii?.(k);
        let p = P0[0].clone();
        d.subVectors(p, ctr); d.addScaledVector(ax, -d.dot(ax)); if (d.lengthSq() < 1e-8) d.set(1, 0, 0); d.normalize();
        if (Math.abs(ax.y) < 0.5) { d.y = Math.min(d.y, 0) - 0.7; d.normalize(); }   // 먼저 바닥으로
        pts = [p.clone()]; mine = [];
        let touched = false, capped = 0;
        for (let i = 0; i < 14; i++) {
          const r = RR ? RR[i + 1] : 0.006, gap = r + 0.006;   // 실제 팔 굵기(칸이 벽에 묻히지 않게)
          if (touched) {
            space.normal(p.x, p.y, p.z, open, N2); nrm.set(N2.x, N2.y, N2.z);
            d.addScaledVector(nrm, -d.dot(nrm)); if (d.lengthSq() < 1e-8) d.copy(ax).multiplyScalar(along); d.normalize();
            // 409(11) 벽면 안에서 몸 쪽으로 감아 돈다 — 끝으로 갈수록 세게(달팽이꼴). 곧게 뻗은 팔은 거미처럼 보였다(사용자 「문어가 너무 불편하게 배치되어 있어」)
            d.applyAxisAngle(nrm, sgn * (0.16 + 0.5 * (i / 13) ** 1.4));
          }
          if (open) d.addScaledVector(ax, space.beyond(p.x, p.y, p.z) > -0.03 ? 0.5 : 0.25).normalize();   // 흘러나오는 팔은 입구 쪽으로 늘어진다
          q.copy(p).addScaledVector(d, seg);
          for (let it = 0; it < 3; it++) {
            // 몸 높이 위로는 올라가지 않는다 — 막히면 길이 방향으로 돌아 눕는다
            if (q.y > hMax) { q.y = hMax; capped++; d.y = 0; d.addScaledVector(ax, along * 0.8).normalize(); }
            for (const o of body) { const dd = q.distanceTo(o.p), m = o.r + r; if (dd < m && dd > 1e-6) q.sub(o.p).multiplyScalar(m / dd).add(o.p); }
            for (const o of placed) { const dd = q.distanceTo(o.p), m = (o.r + r) * 0.45; if (dd < m && dd > 1e-6) q.sub(o.p).multiplyScalar(m / dd).add(o.p); }   // 다른 팔과 반쯤 겹쳐도 된다
            q.sub(p).setLength(seg).add(p);
            // 벽은 맨 마지막에(앞 단계가 밀어 낸 점도 다시 안으로)
            const sd = space.sdf(q.x, q.y, q.z, open);
            space.normal(q.x, q.y, q.z, open, N2);
            if (sd < gap) { q.x += N2.x * (gap - sd); q.y += N2.y * (gap - sd); q.z += N2.z * (gap - sd); touched = true; }
            else if (touched && it < 2) { const pull = Math.min(sd - gap, seg * 0.5); q.x -= N2.x * pull; q.y -= N2.y * pull; q.z -= N2.z * pull; }
          }
          // 막힌 끝 모서리는 한 번 밀어서는 덜 들어온다 — 다 들어올 때까지(넷까지)
          for (let it = 0; it < 4; it++) { const sd = space.sdf(q.x, q.y, q.z, open); if (sd >= gap - 0.001) break; space.normal(q.x, q.y, q.z, open, N2); q.x += N2.x * (gap - sd); q.y += N2.y * (gap - sd); q.z += N2.z * (gap - sd); }
          d.subVectors(q, p).normalize();
          p = q.clone(); pts.push(p.clone()); mine.push({ p: p.clone(), r });
        }
        if (capped <= 3 || f <= 0.6) break;
        f = Math.max(0.55, f * 0.8);   // 자리가 없으면 팔을 줄여 다시
      }
      placed.push(...mine);
      v.aimArm(k, pts.map(toW));
    }
    c.hidden = !open;
  }
  /** 숨는 자리 잡기 — 자리 · 팔 · (그래도 박히면) 몸통 0.8배까지 눌림 */
  function settleHider(c) {
    placeHider(c);
    pushCap = 1;
    for (let k = 0; k < 12; k++) {
      c.hidden = false;
      for (let i = 0; i < 4; i++) settleBody(c, 1 / 30, false);
      hidePose(c);
      const deep = voxGuard(c, space, trapBody, false);
      if (deep <= 0.004) break;
      c.node.scale.setScalar(Math.max(0.8, c.node.scale.x - 0.04));
    }
    // 마지막은 언제나 바닥에 내려놓고 팔을 다시 둔다(몸 밀어내기가 몸통을 들어 올린 채 끝나던 것 — 사용자 「머리부와 몸통부가 … 들려있잖아」)
    // 409(11) 단지 · 관은 가운데 자리부터 다시 — 밀어내기가 몸을 입구 목 쪽 비탈로 옮겨, 바닥에 못 내려앉고 떠 있었다
    c.hidden = false; if (isPot) placeHider(c); hidePose(c);
    pushCap = CAP_IN;
  }
  const traySpace = makeTrapSpace({ type: 'box', hx: TRAY.x - 0.004, hz: TRAY.z - 0.004, y0: TRAY.floor, y1: 5, mesh: false });
  const TW = 0.014, ground = createTrayGround(TRAY, TW);   // 409(14) 바구니 벽 두께 · 둘레 땅
  const openSpace = { sdf: (x, y, z) => ground.solid(x, y, z).d };   // 테두리를 넘나드는 몸 — 벽도 땅도 겉면만 단단하다(검수 셈)
  // 처음 자리 — 1.5초 미리 가라앉혀 둔다(쌓인 채로 열린다) · 모든 정의가 끝난 뒤(맨 끝)에서 부른다
  function initialSettle() {
    for (const c of crit.values()) if (c.chainInitPts) { initChain(c, c.chainInitPts); c.chainInitPts = null; }
    const list = [...crit.values()].filter((c) => c.rig && !c.swims);
    pushCap = 1;
    for (const c of list) if (c.kind === 'octopus') settleHider(c);
    pushCap = 1;
    for (let k = 0; k < 45; k++) {
      for (const c of list) { if (c.hidden) continue; c.t += 1 / 30; animate(c, { walk: 0, startle: 0, floorY: worldFloorOfTrap(), surface: clampInside }, 1 / 30); settleBody(c, 1 / 30, false); }
      const pts = separateBodies(list);
      if (k % 5 === 4 || k === 44) solveAllLimbs(list, pts, space, trapBody, false, 0);
    }
    // 잠들기 전 마지막 손질 — 다리를 여러 번 풀고 블록 지킴(잠든 자세가 그대로 굳으니 여기서 벽 밖을 남기지 않는다)
    for (let r = 0; r < 4; r++) {
      const pts = list.map((c) => c.rig.bodyWorld([]));
      list.forEach((c, i) => {
        if (c.hidden) return;
        const obs = []; pts.forEach((pp, j) => { if (j !== i) obs.push(...pp); });
        c.cont = c.rig.solveLimbs(space, trapBody, false, obs, 4, 0);
        voxGuard(c, space, trapBody, false);
      });
    }
    pushCap = CAP_IN;
    if (space?.meshy) tangleUp();
    for (const c of list) { c.still = 10; c.sleep = !c.hidden; c.lastP = c.node.position.clone(); if (c.wall) c.wall.set = true; }
  }

  function imgAlpha(cv) {
    const c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height).data, a = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    return { w: cv.width, h: cv.height, a };
  }

  if (bare || env.sea) deck.visible = trayG.visible = false;

  // ── 판 · 보기 ──
  /** 'closed' 닫힌 통발 · 'pouring' 들어 기울임(흔들어 떼기) · 'tray' 바구니에서 고르기 */
  let phase = 'closed', pourT = 0, flipK = 0, wob = 0, awayT = 0;
  /** 기울기 — 입구가 비스듬히 아래를 보게(입구가 위에 난 통발은 거의 거꾸로 든다) */
  const TILT = exitDir.y > 0.5 ? -2.76 : -1.95, LIFT = 0.3;
  let pourLift = LIFT;
  /** 기울였을 때 입구 테두리가 바구니 바닥 위에 오게 들어 올리는 높이 — 긴 장어 통은 입구가 바닥 밑으로 꽂혀 몸이 빠져나올 틈이 없었다 */
  /** 기울기 tilt에서 통발 안쪽 모서리 가운데 가장 낮은 곳(통발 원점 기준 높이) */
  function lowestCorner(tilt) {
    const S = space?.spec; if (!S) return 0;
    const x = S.type === 'box' || S.type === 'tube' ? S.hx : S.type === 'pot' ? S.L / 2 : (S.R ?? S.Rb), sn = Math.sin(tilt), cs = Math.cos(tilt);
    const ys = S.type === 'tube' ? [S.cy - S.R, S.cy + S.R] : S.type === 'pot' ? [S.cy - S.profile(1), S.cy + S.profile(1)] : [S.y0, S.y1];
    let lo = 0; for (const xx of [x, -x]) for (const y of ys) lo = Math.min(lo, xx * sn + y * cs);
    return lo;
  }
  function liftForTilt() {
    if (!space?.spec) return LIFT;
    return Math.max(LIFT, 0.035 + (turnOut ? skirtOf(space.exit.L) : 0) - lowestCorner(TILT));
  }
  // 통발은 처음에 바구니 한가운데에 놓여 있다
  trapG.position.set(0, env.sea ? 0 : TRAY.floor, 0);
  let wobMode = 'lateral';
  // 409(7) 검수 카메라(시안 · dev 전용 — 사용자 「카메라 자유도를 조금 더」) — 게임 창은 free가 꺼져 있어 예전 그대로다
  const sideSinker = !!env.sinker && space?.spec.type !== 'tube', YAW0 = sideSinker ? -1.05 : env.sea && isPot ? 1.2 : 0.6, PITCH0 = env.sea ? (isPot ? 0.2 : 0.3) : 0.95;   // 바닷속 단지는 입으로 들여다본다   // 추를 묶은 쪽(-x)이 앞에 보이게
  const view = { yaw: YAW0, pitch: PITCH0, zoom: 1, free: false, focus: null };
  const panOff = new THREE.Vector3();
  const hold = { id: null, rx: 0, ry: 0, at: null };   // at = 든 것의 가운데(몸 좌표)와 보는 거리
  const hand = { pt: null, pt3: null };
  const target = new THREE.Vector3(0, 0.08, 0);

  /** 409(10) 다 기울었을 때 통발 꼭대기와 바구니가 함께 들어오는 가운데 · 거리 */
  let pourFit = null;
  function pourFrame() {
    if (pourFit) return pourFit;
    const b = space ? space.box() : [-0.2, 0, -0.2, 0.2, trapH, 0.2], sn = Math.sin(TILT), cs = Math.cos(TILT);
    let top = 0, x0 = -0.2, x1 = 0.2;
    for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) { top = Math.max(top, TRAY.floor + liftForTilt() + x * sn + y * cs); const wx = -0.12 + x * cs - y * sn; x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); }
    const h = top + (env.sinker && space?.spec.type !== 'tube' ? 0.17 : 0.06), w = x1 - x0;
    return (pourFit = { x: (x0 + x1) / 2, y: h * 0.5, d: Math.max(1.05, h / (2 * Math.tan(17 * Math.PI / 180)) * 1.02 + 0.2, w * 1.2) });
  }
  /** 409(10) 카메라 쪽 그물은 옅게 — 그물코 사이로 매달린 것이 보이게(쏟는 동안만). 판 = 카메라 쪽 면만 · 통째로 한 장인 원통 · 깔때기는 반쯤 */
  const nets = [];
  trapBody.traverse((o) => { if (o.isMesh && o.material?.map && o.material.transparent) { o.material = o.material.clone(); if (o.material.alphaTest > 0) o.material.alphaTest = 0.1; /* 문턱값은 셰이더를 만들 때 굳는다 — 0.4면 옅어진 그물(0.28 ~ 0.39)이 통째로 사라졌다 */ nets.push({ o, a: o.material.alphaTest, plane: o.geometry.type === 'PlaneGeometry' || o.geometry.type === 'CircleGeometry' || o.geometry.type === 'ShapeGeometry' }); } });
  function fadeNets() {
    const on = sea ? 0.8 : phase === 'pouring' ? pourT : 0;   // 바닷속에서도 앞쪽 그물은 옅게
    trapBody.localToWorld(vA.set(0, trapH / 2, 0)); const mid = vA.distanceTo(camera.position);
    for (const n of nets) {
      if (sea && n.o.material.userData.gate) continue;   // 입구 뿔대는 또렷하게
      const near = n.plane ? (n.o.getWorldPosition(vB).distanceTo(camera.position) < mid - 0.02 ? 1 : 0) : 0.85;
      const k = 1 - on * near * 0.72;
      n.o.material.opacity = k; n.o.material.depthWrite = k > 0.99 && n.a > 0;
    }
    if (!sea) for (const m of rims) { m.transparent = on > 0; m.opacity = 1 - on * 0.7; }
  }

  function placeCam() {
    if (hold.id) {
      const c = crit.get(hold.id);
      // 매달린 긴 몸은 머리부터 꼬리까지 다 들어오게 · 나머지는 실제로 차지하는 크기로
      const d = hold.at ? hold.at.d : c.rad * 4.5 + 0.08, m = hold.at ? c.node.localToWorld(vB.set(hold.at.x, hold.at.y, hold.at.z)) : vB.set(0, 0.6, 0);
      camera.position.set(m.x, m.y + d * 0.15, m.z + d);
      camera.lookAt(m);
      return;
    }
    const fit = camK > 0 ? pourFrame() : null;
    const d = (phase === 'closed' ? Math.max(sea ? 1.1 : 0.95, trapH * (sea ? 3 : 3.4)) + (sideSinker ? 0.12 : 0) : fit ? 1.35 + (fit.d - 1.35) * camK : 1.35) * view.zoom;
    target.set(fit ? fit.x * camK : 0, sea ? trapH * 0.5 + 0.05 : fit ? 0.06 + (fit.y - 0.06) * camK : 0.06, 0);
    if (view.free) {
      const fc = view.focus ? crit.get(view.focus) : null;
      if (fc && !fc.gone) fc.node.getWorldPosition(target); else view.focus = null;
      target.add(panOff);
    }
    camera.position.set(target.x + Math.sin(view.yaw) * Math.cos(view.pitch) * d, target.y + Math.sin(view.pitch) * d, target.z + Math.cos(view.yaw) * Math.cos(view.pitch) * d);
    camera.lookAt(target);
  }

  /** 409(10) 쏟기 시작하면 눈높이로 내려가 통발 옆면을 본다 — 위에서 내려다보면 매달린 것이 그물 지붕에 가린다. 직접 돌리면 그만둔다 */
  let viewEase = 0, camK = 0;
  const POUR_VIEW = { yaw: 0.35, pitch: 0.42 }, TRAY_VIEW = { yaw: 0.6, pitch: 0.95 };   // 다 쏟으면 다시 위에서 — 고르기 좋게
  function rotate(dx, dy) {
    viewEase = 0;
    if (hold.id) { hold.ry += dx * 0.018; hold.rx += dy * 0.018; return; }
    view.yaw -= dx * 0.012;
    view.pitch = clamp(view.pitch + dy * 0.009, view.free || sea ? 0.02 : 0.35, view.free ? 1.55 : 1.42);
  }
  /** 검수 카메라 — 켜면 확대 · 옮기기 · 따라보기 · 낮은 각도가 풀린다 */
  function freeCam(on) { view.free = !!on; if (!on) resetView(); }
  /** 휠 확대(f < 1 = 가까이) */
  function zoom(f) { if (view.free) view.zoom = clamp(view.zoom * f, 0.12, 3); }
  /** 화면 끌기만큼 바라보는 점을 옮긴다(화면 오른쪽 · 위 기준) */
  function pan(dx, dy) {
    if (!view.free) return;
    camera.updateMatrixWorld();
    const k = 0.0016 * view.zoom * Math.max(0.95, trapH * 3.4);
    const r = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), u = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    panOff.addScaledVector(r, -dx * k).addScaledVector(u, dy * k);
  }
  /** 그 생물을 따라본다(null이면 통발 가운데로) */
  function focus(id) { if (!view.free) return; view.focus = id && crit.has(id) ? id : null; panOff.set(0, 0, 0); if (view.focus) view.zoom = Math.min(view.zoom, 0.35); }
  function resetView() { view.yaw = YAW0; view.pitch = PITCH0; view.zoom = 1; view.focus = null; panOff.set(0, 0, 0); }

  const ray = new THREE.Raycaster();
  const ndc = (sx, sy) => new THREE.Vector2((sx / W) * 2 - 1, -(sy / H) * 2 + 1);
  const trayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TRAY.floor);

  /** 손(마우스) 자리 — 바구니 바닥 위 점(밖이면 없음) */
  function hover(sx, sy) {
    hand.pt3 = null;
    if (!hold.id && phase !== 'tray' && sx >= 0 && sy >= 0 && sx <= W && sy <= H) {
      // 통발 위 손 — 통발 바닥 높이 평면 위 점(숨은 문어가 눈으로 따라보고 · 가까우면 움찔)
      placeCam(); camera.updateMatrixWorld(); ray.setFromCamera(ndc(sx, sy), camera);
      const fy = trapBody.localToWorld(new THREE.Vector3(0, floorY + 0.04, 0)).y, p3 = new THREE.Vector3();
      if (ray.ray.intersectPlane(new THREE.Plane(UP, -fy), p3) && p3.distanceTo(trapG.position) < 0.8) hand.pt3 = p3;
    }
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
    hold.id = id; hold.rx = id && crit.get(id)?.vox?.layQ ? 0.1 : 0.5; hold.ry = 0;   // 매달린 긴 몸은 눈높이에서
    trapG.visible = !id && phase !== 'tray';
    deck.visible = trayG.visible = !id;
    for (const c of crit.values()) if (!c.gone) c.node.visible = id ? c.it.id === id : !(c.inTrap && isPot);
    if (id) {
      const c = crit.get(id);
      pileDrop(c);   // 엉킨 짝이 있었으면 그쪽은 놓고 떨어진다
      c.vox?.releaseAll?.();
      scene.attach(c.node);
      c.node.position.set(0, 0.6, 0);
      c.node.rotation.set(0, 0, 0);
      c.free = false; c.onTray = false; c.flipped = false; stayIn(c); c.head = null; c.heldT = 0; c.revT = 0; c.vox?.solidFloor?.(null);
      animate(c, { held: true, startle: 0.3 }, 1 / 12);
      hold.at = c.vox?.layQ || !c.vox ? null : holdFrame(THREE, c.node, { fov: camera.fov, aspect: W / H, spread: c.kind === 'octopus' ? 1.35 : 1 });
      if (hold.at) c.node.worldToLocal(vB.set(hold.at.x, hold.at.y, hold.at.z)), Object.assign(hold.at, { x: vB.x, y: vB.y, z: vB.z });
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
    if (c.vox?.layQ) { c.node.position.x *= 0.4; c.node.position.z *= 0.4; c.node.quaternion.setFromAxisAngle(UP, (rng() < 0.5 ? 1 : -1) * Math.PI / 2 + (rng() - 0.5) * 0.8).multiply(c.vox.layQ); }   // 410(2) 매달린 긴 몸은 그 모양 그대로 바구니 길이 쪽으로 눕힌다
    c.free = true; c.onTray = false; c.vel.set(0, 0, 0); c.spin.set((rng() - 0.5) * 4, 0, (rng() - 0.5) * 4);
  }

  /** 든 것을 치운다(담기 · 놓아주기 뒤) */
  function remove(id) {
    const c = crit.get(id);
    if (!c) return;
    pileDrop(c);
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

  /** 들어 기울인다 — 들어온 입구가 아래를 본다 */
  function pour() {
    if (phase !== 'closed' || sea) return false;
    phase = 'pouring'; pourT = 0; pourLift = liftForTilt(); viewEase = 1;
    for (const c of crit.values()) {
      c.vox?.releaseAll?.();
      wake(c, 99);   // 쏟는 동안은 모두 깨어 있다(숨은 문어는 벽을 감은 팔 그대로 버틴다)
      // 벽에 닿은 발끝이 많을수록 · 그물코에 걸친 발끝이 있을수록 오래 버틴다(사용자 결정 「닿은 발 수로」)
      if (c.rig && c.hold > 0 && c.cont) c.hold = c.it.hold * clingFactor(c.cont.contacts / Math.max(1, c.cont.tips), c.cont.hooked);
      c.hold0 = c.hold; c.armsHeld = 8; c.slipped = 0;
    }
    return true;
  }

  /**
   * 흔든다 — 흔든 몫(0~1)을 게임이 core로 셈해 넘긴다(`potShakeGain` — 흔드는 방향 · 통발 모양). 붙어 있던 것이 떨어지면 true.
   * 409(2) 흔들 때마다 그 몫만큼 미끄러진다(사용자 리포트 「흔들면 붙어 있다가 미끄러지듯 못 버티고 내려와야」):
   * 숨은 문어는 버틴 몫이 줄 때마다 벽을 감은 팔을 하나씩 놓고 몸이 입구 쪽으로 주르륵 밀려 나와 남은 팔로 다시 붙는다 · 마지막 팔이 떨어지면 툭 떨어진다.
   * @param {number} gain01 @param {'lateral'|'tap'} [mode] 좌우 흔들기 · 거꾸로 위아래 탁탁 털기
   */
  function shake(gain01, mode = 'lateral') {
    if (phase !== 'pouring' || pourT < 0.7) return false;
    wob = Math.min(0.35, wob + gain01 * 1.4); wobMode = mode;
    let out = false;
    for (const c of crit.values()) {
      if (!c.inTrap || c.gone) continue;
      c.hold -= gain01;
      c.startle = 1; wake(c, 1);
      if (c.pb) { const n = c.pins.length; if (!n) continue; snagLoose(c); if (!c.pins.length) out = true; continue; }   // 걸린 발이 하나씩 빠진다
      if (c.hold <= 0) { release(c); out = true; continue; }
      if (c.hidden && c.vox?.restArm && c.hold0 > 0) slipHider(c, gain01, mode);
    }
    return out;
  }
  /** 숨은 문어가 흔들려 미끄러진다 — 놓은 팔 수 · 입구 쪽으로 밀려난 몫 */
  function slipHider(c, gain01, mode) {
    const frac = Math.max(0, c.hold / c.hold0), keep = Math.max(1, Math.ceil(frac * 8));
    const S = space.spec, ax = axisOf();
    const room = S.type === 'pot' ? S.L * 0.32 : 0.04;
    const slide = gain01 / Math.max(0.05, c.hold0) * room * (mode === 'tap' ? 1.3 : 0.8);
    if (keep < c.armsHeld || slide > 1e-4) {
      // 몸을 입구(+축) 쪽으로 · 털기는 아래로도 조금
      const g = c.node, lp = trapBody.worldToLocal(g.getWorldPosition(new THREE.Vector3()));
      lp.addScaledVector(ax, Math.min(slide, room - c.slipped)); c.slipped = Math.min(room, c.slipped + slide);
      g.position.copy(trapBody.localToWorld(lp)); if (g.parent && g.parent !== scene) g.parent.worldToLocal(g.position);
      fitHider(c, 6);   // 좁은 목에서는 몸을 오므린다
      c.armsHeld = keep;
      // 남은 팔만 벽에 다시 감는다(앞쪽 팔부터 놓는다 — 입구 쪽 팔이 먼저 미끄러진다)
      const order = [0, 7, 1, 6, 2, 5, 3, 4];
      hidePose(c, isPot ? null : order.slice(8 - keep));   // 단지 속 팔은 모두 벽을 따라(놓은 팔을 옛 자세로 두면 벽 밖으로 나갔다)
    }
  }
  // ── 409(10) 걸림 — 쏟아지는 몸들은 강체 더미로 푼다(bodyPile.mjs) ──
  // 핀 = 그물코에 걸린 발끝(통발 좌표) · 고리 = 엉킨 다리 · 문 집게. 입구에서 끼임은 몸끼리 부딪히고 쓸려 저절로 생긴다.
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3(), pD = new THREE.Vector3(), pQ = new THREE.Quaternion(), pN = { x: 0, y: 0, z: 0 }, pM = new THREE.Matrix4(), pM0 = new THREE.Matrix4();
  let pileN = 1, pileReady = false;
  /** 더미 밖 몸통 점 — 바구니에 이미 앉은 것 · 통발 안에 아직 붙어 있는 문어(떨어지는 몸이 그 위에 얹혔다 미끄러진다) */
  let trayObs = [], trapObs = [];
  const pile = createBodyPile(THREE, {
    begin: (n) => { pileN = n; },
    anchor: (P) => trapBody.localToWorld(pD.copy(P.at)),
    collide: (B, w, r, out) => {
      const c = B.key;
      let d = w.y - TRAY.floor - r; out.n.set(0, 1, 0);
      if (c.inTrap) {
        trapBody.worldToLocal(pA.copy(w));
        const dt = space.sdf(pA.x, pA.y, pA.z, true) - r;
        if (dt < d) {
          d = dt; space.normal(pA.x, pA.y, pA.z, true, pN);
          out.n.set(pN.x, pN.y, pN.z).applyQuaternion(trapBody.getWorldQuaternion(pQ));
          out.move.copy(w).applyMatrix4(pM).sub(w).multiplyScalar(-1 / pileN);   // 통발 벽이 이번 잔걸음에 간 만큼(뒤로 셈한 것의 반대)
        }
      } else {
        const ds = traySpace.sdf(w.x, w.y, w.z, false) - r;
        if (ds < d) { d = ds; traySpace.normal(w.x, w.y, w.z, false, pN); out.n.set(pN.x, pN.y, pN.z); }
      }
      for (const o of c.inTrap ? trapObs : trayObs) { const L = pA.subVectors(w, o.p).length(), q = L - r - o.r; if (q < d && L > 1e-5) { d = q; out.n.copy(pA).divideScalar(L); out.move.set(0, 0, 0); } }
      if (d >= 0) return false;
      out.d = -d; return true;
    },
  });
  /** 몸 하나를 더미에 — 그림(node)은 세상 좌표로 옮기고 몸통 점의 가운데를 무게 가운데로 */
  function pileUp(c) {
    const g = c.node;
    const soft = c.kind === 'octopus' ? 0.72 : 1;   // 무른 몸은 눌려 좁은 데를 빠진다
    c.vox?.releaseAll?.(); c.rig.forgetPose();
    scene.attach(g); g.updateMatrixWorld(true);
    const P = c.rig.bodyWorld([]), x = P.reduce((a, p) => a.add(p.p), new THREE.Vector3()).divideScalar(P.length), q = g.quaternion.clone(), qi = q.clone().invert();
    c.pb = pile.add({ key: c, x, q, m: Math.max(0.02, (c.rad * 10) ** 3), size: Math.max(0.02, c.rad), pts: P.map((p) => ({ l: p.p.sub(x).applyQuaternion(qi), r: p.r * soft })) });
    if (c.kind === 'octopus') c.pb.mu = 0.25;
    c.pbOff = pile.local(c.pb, g.position); c.pins = []; c.outT = c.looseT = 0; c.sleep = false; c.wall = null; c.lane = null; c.walk = 0;
    if (c.vl) c.vl.set(0, 0, 0);
  }
  function pileDrop(c) {
    if (!c.pb) return;
    pile.remove(c.pb); c.pb = null; c.pins = [];
    for (let i = ties.length - 1; i >= 0; i--) if (ties[i].a === c || ties[i].b === c) { const o = ties[i].a === c ? ties[i].b : ties[i].a; o.startle = 1; ties.splice(i, 1); }
  }
  const pileSync = (c) => { pile.at(c.pb, c.pbOff, c.node.position); c.node.quaternion.copy(c.pb.q); c.node.updateMatrixWorld(true); };
  /** 게의 걷는 다리(집게 둘 = 가장 굵은 사슬은 뺀다) · 집게 */
  function limbsOf(c, claws = false) {
    const L = [...c.rig.limbs].sort((a, b) => b.r[0] - a.r[0]);
    return claws ? L.slice(0, 2) : L.slice(2);
  }
  /**
   * 그물코에 걸기 — 벽에 닿아 있거나 가까운 발끝을 그물코 밖으로 조금 내밀어 박는다. 뒷다리부터(통발 안에서 물러나다 걸리는 것이 뒷다리다).
   * 발이 없는 것(고둥) · 닿는 발이 없는 게는 몸 밑이 벽에 붙는다(빨판 · 가시).
   */
  function snag(c) {
    const cand = [];
    if (c.kind === 'crab') for (const R of limbsOf(c)) {
      const hip = new THREE.Vector3(), len = c.rig.limbSpan(R, hip), tip = R.joints[R.joints.length - 1].getWorldPosition(new THREE.Vector3());
      const l = trapBody.worldToLocal(tip.clone()), d = space.sdf(l.x, l.y, l.z, false);
      if (d > len * 0.35) continue;
      space.normal(l.x, l.y, l.z, false, pN);
      const at = new THREE.Vector3(l.x - pN.x * (d + 0.006), l.y - pN.y * (d + 0.006), l.z - pN.z * (d + 0.006));
      const lh = pile.local(c.pb, hip), back = c.pb.pts.reduce((a, p) => a + p.l.z, 0) - lh.z;
      if (trapBody.localToWorld(pA.copy(at)).distanceTo(hip) > len * 1.02) continue;
      cand.push({ R, l: lh, len: len * 0.97, at, back, hooked: d < 0.004 });
    }
    cand.sort((a, b) => (b.hooked - a.hooked) * 0.02 + (b.back - a.back));
    const n = c.hold > 1.4 ? 3 : 2;
    for (const k of cand.slice(0, n)) c.pins.push(pile.pin(c.pb, k.l, k.len, { at: k.at, R: k.R }));
    if (!c.pins.length) {
      let best = null, bd = 9;
      for (const p of c.pb.pts) { const w = trapBody.worldToLocal(pile.at(c.pb, p.l, new THREE.Vector3())), d = space.sdf(w.x, w.y, w.z, false); if (d < bd) { bd = d; best = { p, w }; } }
      space.normal(best.w.x, best.w.y, best.w.z, false, pN);
      c.pins.push(pile.pin(c.pb, best.p.l, best.p.r + 0.004, { at: best.w.clone().add(pB.set(pN.x, pN.y, pN.z).multiplyScalar(-bd)), R: null }));
    }
    c.pins0 = c.pins.length;
  }
  /** 버틴 몫이 줄어든 만큼 발을 하나씩 놓는다(가장 많이 당겨진 발부터) */
  function snagLoose(c) {
    const keep = c.hold > 0 ? Math.max(1, Math.ceil(c.hold / Math.max(1e-6, c.hold0) * c.pins0)) : 0;
    while (c.pins.length > keep) { const P = c.pins.pop(); pile.unpin(P); P.R?.joints.forEach((g) => { g.userData.corr = null; }); }
  }

  /** 엉킨 짝 — kind 'leg' 다리끼리 얽힘 · 'claw' 집게로 서로 물고 놓지 않음. ra · rb = 얽힌 다리 */
  const ties = [];
  const tiesOf = (c) => ties.filter((t) => t.a === c || t.b === c);
  /** 가라앉은 뒤 — 맞닿은 게끼리 얽힌다(마주 보면 집게로 · 아니면 다리로). 한 마리에 둘까지 */
  function tangleUp() {
    const L = [...crit.values()].filter((c) => c.rig && c.kind === 'crab' && c.inTrap && !c.hidden);
    const dir = (c) => new THREE.Vector3(0, 0, 1).applyQuaternion(c.node.getWorldQuaternion(new THREE.Quaternion()));
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (tiesOf(a).length > 1 || tiesOf(b).length > 1) continue;
      const pa = a.node.getWorldPosition(new THREE.Vector3()), pb = b.node.getWorldPosition(new THREE.Vector3()), ab = pb.clone().sub(pa), d = ab.length();
      if (d > (a.rad + b.rad) * 0.95 || d < 1e-4) continue;
      ab.divideScalar(d);
      const claw = dir(a).dot(ab) > 0.25 && dir(b).dot(ab) < -0.25;
      if (rng() > (claw ? 0.75 : 0.5)) continue;
      // 끝이 가장 가까운 다리 둘 — 이을 수 있는 거리일 때만
      let best = null, bd = 9;
      for (const ra of limbsOf(a, claw)) for (const rb of limbsOf(b, claw)) {
        const q = ra.joints[ra.joints.length - 1].getWorldPosition(pA).distanceTo(rb.joints[rb.joints.length - 1].getWorldPosition(pB));
        if (q < bd) { bd = q; best = [ra, rb]; }
      }
      if (!best) continue;
      const la = a.rig.limbSpan(best[0], pA), lb = b.rig.limbSpan(best[1], pB);
      if (pA.distanceTo(pB) > (la + lb) * 0.92) continue;
      ties.push({ a, b, kind: claw ? 'claw' : 'leg', ra: best[0], rb: best[1], la, lb, t: 0, dur: claw ? 3 + rng() * 3 : 0.9 + rng() * 1.1, link: null });
    }
    for (const t of ties) tiePose(t);
  }
  /** 얽힌 두 다리를 만나는 자리로 — 다리끼리는 끝이 서로 지나쳐 걸리고, 집게는 같은 자리를 문다 */
  function tiePose(t) {
    t.a.rig.limbSpan(t.ra, pA); t.b.rig.limbSpan(t.rb, pB);
    pC.copy(pB).sub(pA); const d = pC.length() || 1; pC.divideScalar(d);
    const m = pA.clone().addScaledVector(pC, d * t.la / (t.la + t.lb)), cross = t.kind === 'leg' ? 0.01 : 0.002, side = pD.crossVectors(pC, UP).setLength(0.003);
    t.a.rig.reachTip(t.ra, m.clone().addScaledVector(pC, cross).add(side)); t.b.rig.reachTip(t.rb, m.addScaledVector(pC, -cross).sub(side));
  }
  /** 쏟기 첫 틀 — 그물 통발의 몸을 모두 더미에 넣고 걸린 발 · 엉킨 짝을 잇는다 */
  function pileStart() {
    pileReady = true;
    if (!space?.meshy) return;
    for (const c of crit.values()) {
      if (!c.rig || c.gone || !c.inTrap || c.hidden || c.kind === 'octopus' || c.chain) continue;
      pileUp(c);
      if (c.hold > 0) snag(c);
    }
    for (const t of ties) if (t.a.pb && t.b.pb) tieLink(t);
  }
  function tieLink(t) {
    t.a.rig.limbSpan(t.ra, pA); t.b.rig.limbSpan(t.rb, pB);
    t.link = pile.link(t.a.pb, pile.local(t.a.pb, pA), t.b.pb, pile.local(t.b.pb, pB), (t.la + t.lb) * 0.94, {});
  }
  const pileForce = (B, out) => {
    const c = B.key;
    if (!c.inTrap) {
      // 바구니에 닿은 납작한 몸은 등이나 배로 눕는다
      if (B.touch && c.kind !== 'fish') { pA.set(0, 1, 0).applyQuaternion(B.q); pB.crossVectors(pA, UP).multiplyScalar(pA.y >= 0 || c.kind === 'octopus' ? 1 : -1); B.w.addScaledVector(pB, 0.35); }
      return;
    }
    if (wob > 0) { const s = Math.sin(performance.now() / 45) * wob; if (wobMode === 'tap') out.y += s * 26; else out.z += s * 26; }   // 흔드는 통발 안에서 느끼는 힘
    if (!pile.hung(B)) { if (c.looseT > 4) B.mu = Math.min(B.mu, 0.3); pA.copy(exitDir).applyQuaternion(trapBody.getWorldQuaternion(pQ)); out.addScaledVector(pA, c.looseT > 5 ? 4 : 0.6); }   // 구멍 쪽으로 — 오래 끼어 있으면 꿈틀대며 빠져나온다
  };
  function pileStep(dt, ev) {
    if (!pile.bodies.length) return;
    trapBody.updateMatrixWorld(true);
    // 지금 자리 → 앞 틀 자리(벽이 움직인 만큼의 반대)
    pM.copy(pM0).multiply(mD.copy(trapBody.matrixWorld).invert()); pM0.copy(trapBody.matrixWorld);
    trayObs = []; trapObs = [];
    for (const o of crit.values()) if (!o.gone && !o.pb && o.rig && !o.chain && hold.id !== o.it.id) (o.onTray ? trayObs : o.inTrap ? trapObs : []).push(...o.rig.bodyWorld([]));
    pile.step(Math.min(dt, 0.05), pileForce);
    const list = [...crit.values()].filter((c) => c.pb), bw = list.map((c) => { pileSync(c); return c.rig.bodyWorld([]); });
    list.forEach((c, i) => {
      const B = c.pb;
      c.t += dt; c.startle = Math.max(c.startle - dt * 1.6, 0);
      if (c.inTrap) { trapBody.worldToLocal(pA.copy(B.x)); if (space.exited(pA.x, pA.y, pA.z)) { for (const P of c.pins) pile.unpin(P); c.pins = []; c.inTrap = false; c.free = true; } }
      else c.outT += dt;
      // 걸린 발이 없는데도 끼어 있으면 — 몸을 오므려 끝내 빠져나온다(영영 막혀 창이 안 끝나는 일이 없게)
      c.looseT = c.inTrap && !pile.hung(B) ? c.looseT + dt : 0;
      if (c.looseT > 4) for (const p of B.pts) p.r *= 1 - 0.35 * dt;
      const low = !c.inTrap && B.x.y < TRAY.floor + c.rad + 0.08;
      const hang = c.inTrap && c.pins.length > 0;
      animate(c, { startle: Math.max(c.startle, hang ? 0.45 : 0.9), walk: 0, floorY: low ? TRAY.floor : -9 }, dt);
      const obs = []; bw.forEach((p, j) => { if (j !== i) obs.push(...p); });
      if (c.inTrap) c.rig.solveLimbs(space, trapBody, true, obs, 2, 0.25); else if (low) c.rig.solveLimbs(traySpace, scene, false, obs, 2, 0.25);
      for (const P of c.pins) if (P.R) c.rig.reachTip(P.R, trapBody.localToWorld(pD.copy(P.at)));
    });
    for (const t of ties) if (t.a.pb && t.b.pb) tiePose(t);
    for (const c of list) {
      if (c.inTrap) continue;
      const B = c.pb;
      // 그려진 몸(다리 · 집게)이 바구니 바닥 · 테두리에 박히면 몸째 비킨다
      // 문어는 몸이 아니라 팔이 비킨다(늘어뜨린 팔 길이만큼 몸이 공중으로 튀어 올랐다)
      if (c.kind === 'octopus') for (let k = 0; k < 3 && c.vox.solidGuard(traySolidPush); k++);
      else { pA.copy(c.node.position); liftAboveTray(c); pA.subVectors(c.node.position, pA).clampLength(0, 0.012); B.x.add(pA); }   // 한 틀에 1.2cm까지만 — 거꾸로 선 새우의 더듬이가 바닥에 닿았다고 몸이 한 번에 5cm 튀어 올랐다
      const slow = B.v.length() < 0.16 && B.touch, mine = tiesOf(c);
      if (slow || c.outT > 1.2) c.free = false, c.onTray = true;
      if (mine.length) continue;
      if ((slow && c.outT > 0.25) || c.outT > 2.5) pileLand(c, ev);
    }
    // 바구니에 함께 떨어진 엉킨 짝 — 한동안 버둥대다 풀린다(집게는 더 오래 물고 있다)
    for (let i = ties.length - 1; i >= 0; i--) {
      const t = ties[i];
      if (!t.link || (t.a.inTrap && t.b.inTrap)) continue;
      // 하나만 입구 밖에 매달렸다 — 1초 넘으면 무게를 못 이겨 놓는다(2.6초나 입구에 대롱대롱 매달려 있었다)
      if (t.a.inTrap || t.b.inTrap) { t.hang = (t.hang ?? 0) + dt; if (t.hang < 1) continue; }
      else if ((t.t += dt) < t.dur) { if (t.kind === 'claw') for (const c of [t.a, t.b]) c.startle = Math.max(c.startle, 0.7); continue; }
      pile.unlink(t.link); ties.splice(i, 1); t.a.startle = t.b.startle = 0.8;
    }
  }
  /** 더미에서 바구니로 — 누운 쪽(등 · 배)대로 넘긴다 */
  function pileLand(c, ev) {
    const g = c.node, up = pA.set(0, 1, 0).applyQuaternion(g.quaternion).y, f = pB.set(0, 0, 1).applyQuaternion(g.quaternion);
    c.flipped = up < -0.15 && (c.kind === 'crab' || c.kind === 'shrimp' || c.kind === 'snail');
    const h = c.flipped ? Math.atan2(f.x, -f.z) : Math.atan2(f.x, f.z);
    pileDrop(c);
    if (c.vox?.layArms) { touchTray(c, ev); return; }   // 문어는 누운 자세 그대로 닿아 스스로 바로 앉는다
    g.rotation.set(c.flipped ? Math.PI : 0, h, 0); g.position.y = TRAY.floor;
    touchTray(c, ev);
    liftAboveTray(c);
  }
  /** 바구니에 막 앉은 몸 — 뒤집힘 · 닫힘 시간 · 자리 잡기 */
  function touchTray(c, ev) {
    const g = c.node;
    c.free = false; c.onTray = true; c.vel.set(0, 0, 0);
    if (c.vox?.layArms) { rightStart(c); ev.push({ type: 'out', id: c.it.id }); return; }
    c.heading = g.rotation.y;
    g.rotation.set(c.flipped ? Math.PI : 0, c.heading, 0);
    if (c.flipped) c.flipT = c.kind === 'snail' ? 5 + rng() * 5 : 1 + rng() * 0.7;   // 소라는 한참 닫힌 채 있다 바로 선다
    if (c.kind === 'snail') c.shutT = 6 + rng() * 8;   // 409(5) 쏟으면 뚜껑을 닫고 한동안 그대로(사용자 「통발에서 쏟으면 저렇게 숨음」)
    if (c.vox?.track) slitherInit(c, 1 / 30);   // 내려앉는 그 틀에 몸을 바구니 안 호로
    else if (c.rig) { c.rig.forgetPose(); c.trayLift = 0; const pc = pushCap; pushCap = 1; const y0 = g.position.y; trayPush(c); c.trayLift = Math.min(Math.max(0, g.position.y - y0), 0.05); pushCap = pc; }   // 뒤집혀 떨어진 등딱지가 바닥 밑에 묻히지 않게
    ev.push({ type: 'out', id: c.it.id });
  }
  /**
   * 409(14) 쏟아진 문어가 스스로 바로 앉는다(사용자 — 「몸과 다리를 알아서 틀도록 · idle 상태가 되도록 스스로 정돈하는 느낌」).
   * 떨어진 자세 그대로 잠깐 늘어졌다가 → 바닥에 가까운 팔부터 차례로 펴서 딛고 → 그 팔로 몸을 두 번에 나눠 굴려 세우고 → 숨을 고른 뒤 긴다.
   * (옛 것은 닿는 틀에 몸만 똑바로 순간이동하고 팔은 단지 벽을 감던 채 하늘로 서 있었다)
   */
  function rightStart(c) {
    const g = c.node, q0 = g.quaternion.clone(), up = vA.set(0, 1, 0).applyQuaternion(q0), q1 = new THREE.Quaternion().setFromUnitVectors(up, UP).multiply(q0), ang = q0.angleTo(q1), f = vB.set(0, 0, 1).applyQuaternion(q1);
    c.heading = Math.atan2(f.x, f.z); c.flipped = false; c.trayLift = 0; c.vox.releaseAll(); c.vox.gripReset(); c.rig?.forgetPose();
    g.updateMatrixWorld(true);
    const order = c.vox.armRoots.map((r, k) => [r.getWorldPosition(new THREE.Vector3()).y, k]).sort((a, b) => a[0] - b[0]), wait = [];
    order.forEach(([, k], i) => { wait[k] = 0.2 + i * 0.11; });
    c.right = { t: 0, q0, q1, dur: Math.max(0.5, ang / 1.8), wait };
  }
  function rightStep(c, dt) {
    const g = c.node, R = c.right; R.t += dt;
    const x = clamp((R.t - 0.45) / R.dur, 0, 1), s = x * x * (3 - 2 * x), k = s - Math.sin(s * Math.PI * 4) * 0.05;   // 두 번에 나눠 끌어 세운다
    g.quaternion.copy(R.q0).slerp(R.q1, k);
    animate(c, { startle: c.startle, walk: 0, floorY: TRAY.floor, limp: true }, dt);
    const left = c.vox.layArms(R.q1, R.wait.map((w) => R.t - w), dt);
    // 몸통은 바닥에 얹힌 채 구른다 — 팔은 받치지 않는다
    const y = g.position.y + TRAY.floor - lowestVoxelY(g, 4, c.vox.armRoots);
    g.position.y = Math.max(y, g.position.y - 0.9 * dt); c.trayLift = 0;
    if (x >= 1 && (left < 0.15 || R.t > R.dur + 2.2)) { c.right = null; c.restT = c.escSec > 0 ? Math.min(1.6, c.escSec * 0.1) : 2.5; }
  }
  const clingersLeft = () => [...crit.values()].some((c) => (c.inTrap || c.slide) && !c.gone);

  /** 통발에서 놓아준다 — 지금 세상 자리 그대로 떨어진다 */
  function release(c) {
    if (c.pb) { snagLoose(c); return; }   // 409(10) 더미 안의 몸 — 마지막 발이 빠지면 저절로 떨어진다
    c.hidden = false; c.sleep = false; c.rig?.forgetPose();
    if (isPot && c.vox?.armRoots) { c.inTrap = false; c.slide = true; c.slideT = 0; c.flow = 0.05; return; }   // 단지 · 관의 문어는 목을 따라 흘러나온다
    c.vox?.resetPose?.();   // 409(2) 벽을 감던 팔을 놓고 떨어진다
    c.inTrap = false; c.node.visible = true; c.lane = null; c.wall = null;
    if (space && c.node.parent === trapBody) {
      if (c.rig && !c.chain && (c.kind !== 'octopus' || space.meshy)) { c.inTrap = true; c.flipped = false; pileUp(c); return; }   // 409(10) 단지 · 관에서 나오는 것도 같은 더미로(서로 부대낀다)
      // 입구를 지날 때까지는 통발 안 — 벽에 부딪히며 미끄러진다(사용자 결정 「벽에 부딪히며 문으로」)
      c.slide = true; c.slideT = 0; c.vl.copy(exitDir).multiplyScalar(0.05); c.vl.z += (rng() - 0.5) * 0.04;
      c.flipped = (c.kind === 'crab' || c.kind === 'shrimp') ? rng() < 0.35 : c.kind === 'snail' && rng() < 0.45;   // 409(5) 쏟은 소라는 자주 뒤집혀 뚜껑이 위로
      return;
    }
    c.free = true;
    scene.attach(c.node);
    c.vel.set(0.35 + rng() * 0.4, -0.2, (rng() - 0.5) * 0.5);
    c.spin.set((rng() - 0.5) * 7, (rng() - 0.5) * 3, (rng() - 0.5) * 7);
    c.flipped = (c.kind === 'crab' || c.kind === 'shrimp') ? rng() < 0.35 : c.kind === 'snail' && rng() < 0.45;   // 409(5) 쏟은 소라는 자주 뒤집혀 뚜껑이 위로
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

  /** 409(11) 몸 돌리기 — 돌 방향(turnTo)만 정해 두고 빠르기 한계로 돈다(한 틀에 40°씩 돌아 디딘 발이 순간 이동했다) */
  function turnSoft(c, dt, rate = 1.1) { if (c.turnTo == null) return; const d = angDiff(c.turnTo, c.heading); c.heading += clamp(d, -rate * dt, rate * dt); if (Math.abs(d) < 0.02) c.turnTo = null; }
  /** 게가 다리 · 집게까지 바구니 안에 남는 자리인가 — 넘은 몫(안쪽으로 가야 할 만큼, x · z). 옆 = 다리 폭 · 앞 = 집게 */
  function crabOver(c, x, z, out) {
    const sn = Math.abs(Math.sin(c.heading)), cs = Math.abs(Math.cos(c.heading)), side = c.rad * 0.95, front = c.rad * 0.7;
    const mx = Math.max(0, TRAY.x - side * cs - front * sn), mz = Math.max(0, TRAY.z - side * sn - front * cs);
    out.x = x - clamp(x, -mx, mx); out.z = z - clamp(z, -mz, mz);
    return Math.hypot(out.x, out.z);
  }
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

  /** @returns {{type:'escape'|'out'|'poured'|'slip'|'hauled', id:string}[]} */
  function step(dt) {
    const ev = [];
    if (sea?.step(dt)) ev.push({ type: 'hauled', id: '' });
    // 통발 기울이기 · 치우기
    if (phase === 'pouring') {
      pourT = Math.min(1, pourT + dt / 0.9);
      const e = 1 - (1 - pourT) ** 3;
      // 409(5) 기울기는 사인 곡선이라 처음 0.2초에 들어 올림(곧은 비례)보다 빨리 기운다 — 입구 쪽 모서리가 바구니 바닥 밑으로 2 ~ 3cm 꽂혀
      //  그 구석에 숨은 문어 팔이 바닥을 뚫었다. 틀마다 지금 기울기의 가장 낮은 모서리가 바닥 위(+ 테 두께)에 오게 더 들어 올린다
      trapG.position.y = TRAY.floor + Math.max(pourLift * e, 0.025 * Math.min(1, e * 4) - lowestCorner(TILT * e)); trapG.position.x = -0.12 * e;
      trapBody.rotation.z = TILT * e;
      if (turnOut && flipK < 1) { flipK = clamp((pourT - 0.15) / 0.4, 0, 1); turnOut(flipK * flipK * (3 - 2 * flipK)); }   // 입구 그물이 바깥으로 뒤집혀 나온다 — 그 구멍으로 떨어진다
      if (pourT >= 0.55) for (const c of crit.values()) if (c.inTrap && !c.gone && !c.pb && c.hold <= 0) release(c);
      if (pourT >= 1 && !clingersLeft() && [...crit.values()].every((c) => c.gone || !c.free)) { phase = 'tray'; awayT = 0; ev.push({ type: 'poured', id: '' }); }
    } else if (phase === 'tray' && trapG.visible) {
      awayT = Math.min(1, awayT + dt / 0.6);
      trapG.position.x = -0.12 - awayT * 1.6; trapG.position.y = TRAY.floor + pourLift + awayT * 0.2;
      if (awayT >= 1) trapG.visible = false;
    }
    if (wob > 0) { wob = Math.max(0, wob - dt * 0.8); const ph = Math.sin(performance.now() / 45) * wob; if (wobMode === 'tap') { trapG.rotation.x = 0; trapG.position.y += ph * 0.05; } else trapG.rotation.x = ph * 0.35; } else trapG.rotation.x = 0;
    if (phase === 'pouring' && !pileReady) { trapG.updateMatrixWorld(true); pM0.copy(trapBody.matrixWorld); pileStart(); }
    pileStep(dt, ev);

    const trayList = [...crit.values()].filter((c) => !c.gone && c.onTray);
    const inList = [];
    for (const c of crit.values()) {
      if (c.gone || c.pb || c.swims) continue;   // 더미 안의 몸은 pileStep이 · 헤엄치는 몸은 바닷속 무대가
      c.t += dt;
      const g = c.node;
      c.startle = Math.max(0, c.startle - dt * 1.6);
      if (hold.id === c.it.id) {
        if (c.flop) { c.flop = null; c.vox.flex = null; }   // 집으면 물리를 놓고 손 자세로(내려놓으면 그 자리에서 다시)
        g.rotation.set(hold.rx, hold.ry + (c.vox?.layQ ? 0 : Math.sin(c.t * 7) * 0.04), 0);
        // 409(6) 먹장어 — 잡고 있으면 꼬리에 매듭을 지어 머리 쪽으로 밀며 손에서 빠져나간다(core `hagfishKnot`)
        const kn = c.vox?.knots && c.it.knot;
        c.heldT = (c.heldT ?? 0) + dt;
        const knot = kn ? clamp((c.heldT - kn.delaySec) / kn.runSec, 0, 1) : 0;
        animate(c, { held: true, startle: 0.3, knot }, dt);
        if (knot >= 1) { putBack(); ev.push({ type: 'slip', id: c.it.id }); }
        continue;
      }
      if (c.slide) { slideInTrap(c, dt); continue; }
      if (c.chain && c.inTrap) { chainTick(c, dt); continue; }
      if (c.inTrap) {
        // 그물 안 — 조금씩 움직인다
        if (c.rig) {
          inList.push(c);
          if (c.hidden) {
            // 숨은 문어 — 팔은 벽에 둘러 둔 그대로 · 숨쉬기 · 눈은 손(없으면 입구 · 가운데)을 본다 · 손이 오면 움찔
            const hp = hand.pt3;
            if (hp && hp.distanceTo(c.node.getWorldPosition(tmp)) < 0.25) c.startle = Math.max(c.startle, 0.8);
            const look = hp ?? trapBody.localToWorld(tmp.set(isPot ? 0.5 : 0, floorY + 0.05, 0));
            c.vox.anim(c.t, { walk: 0, swim: 0, startle: c.startle * 0.6, water: 0, hide: true, look }, dt);
            // 409(11) 놓아 둔 자세를 벽 지킴으로 틀마다 다시 밀지 않는다 — 벽에서 1.2cm를 벌리느라 눕힌 팔이 5.6 → 12.3cm로 들려 허공에 섰다
            continue;
          }
          if (phase === 'closed' && !c.wall && !isPot && (c.kind === 'crab' || (sea && c.kind === 'shrimp'))) wanderRig(c, dt);   // 통 안에서 걷는 것은 게뿐(새우 · 물고기는 가만히) — 물속에서는 새우도 걷는다
          if (c.walk) wake(c);
          if (c.sleep) continue;   // 자는 몸 — 자세 그대로(애니메이션도 돌리지 않는다)
          c.p0 = (c.p0 ?? new THREE.Vector3()).copy(c.node.position);
          const curl = c.kind === 'octopus' ? 0.45 : 0;
          animate(c, { walk: phase === 'closed' ? c.walk : 0, grip: false, floorY: worldFloorOfTrap(), startle: Math.max(c.startle, curl), surface: clampInside }, dt);
          settleBody(c, dt, false);
          continue;
        }
        if (phase === 'closed' && !isPot) wanderInTrap(c, dt);
        if (c.guard && space) voxGuard(c, space, trapBody, false);
        if (c.lane) continue;   // 길 위 몸은 placeOnLane이 그렸다(쏟기 동안은 그 자세 그대로 기운다)
        animate(c, { walk: phase === 'closed' ? c.walk : 0, grip: c.kind === 'octopus' && phase === 'closed', floorY: worldFloorOfTrap(), startle: Math.max(c.startle, c.kind === 'octopus' ? 0.45 : 0), surface: clampInside }, dt);   // 좁은 통 안 문어는 팔을 더 말아 웅크린다
        continue;
      }
      if (!c.inTrap && !c.slide && g.scale.x < 1) { c.squeeze = Math.min(1, g.scale.x + dt * 1.2); g.scale.setScalar(c.squeeze); }   // 나오면 오므렸던 몸을 편다
      if (c.free && c.chain) {
        // 409(4) 사슬 몸은 날지 않는다 — 내려놓은(손에서) 자세에서 사슬을 다시 놓고 바구니 물리로
        c.free = false; c.onTray = true; c.chainIn.fill(0); c.chain.place(chainPointsNow(c).map((v, i) => { const r = c.chain.R[i]; return v.set(clamp(v.x, r - TRAY.x, TRAY.x - r), Math.max(v.y, TRAY.floor + r), clamp(v.z, r - TRAY.z, TRAY.z - r)); }));
        ev.push({ type: 'out', id: c.it.id });
      }
      if (c.free) {
        // 떨어진다 — 중력 · 구름 · 바구니 테두리
        c.vel.y -= 9.8 * dt;
        g.position.addScaledVector(c.vel, dt);
        g.rotation.x += c.spin.x * dt; g.rotation.z += c.spin.z * dt; g.rotation.y += c.spin.y * dt;
        keepInTray(c);
        // 409(5) 닿음은 그려진 몸으로 — 몸 가운데(원점)가 바닥에 닿을 때까지 기다리면 돌며 떨어지는 몸이 바닥을 12cm 뚫었다
        const low = c.vox ? lowestVoxelY(g, 4, c.vox.armRoots) : g.position.y;
        if (low < TRAY.floor || g.position.y <= TRAY.floor) {
          g.position.y += Math.max(0, TRAY.floor - low);
          if (g.position.y < TRAY.floor && !c.vox) g.position.y = TRAY.floor;
          if (c.vel.y < -0.6) { c.vel.y *= -0.22; c.vel.x *= 0.55; c.vel.z *= 0.55; c.spin.multiplyScalar(0.4); }
          else {
            touchTray(c, ev);
          }
        }
        if (!c.head) animate(c, { startle: 1, walk: 0, floorY: TRAY.floor, limp: true }, dt);   // 막 내려앉은 긴 몸은 호 자세 그대로
        // 409(5) 내려앉으며 자세를 바로 세운(rotation.set) 틀 · 애니메이션이 몸을 바꾼 틀에도 바닥 밑으로 들어가지 않게
        liftAboveTray(c);
        continue;
      }
      if (c.onTray) {
        const r = behave(c, dt);
        if (r === 'escape') { c.gone = true; g.parent?.remove(g); ev.push({ type: 'escape', id: c.it.id }); continue; }
        // 행동은 바닥 높이를 다시 정한다 — 다리 · 몸통 때문에 밀려 오른 몫은 틀마다 이어 간다(바닥으로 되돌렸다 밀어 올리기를 번갈아 떠는 것 막기)
        if (c.rig && !c.flop && !c.out) g.position.y += c.trayLift ?? 0;
        // 서로 겹치지 않게
        for (const o of trayList) {
          if (o === c || o.gone || o.pb || c.head || o.head || c.chain || o.chain) continue;   // 긴 몸은 머리로 비켜 간다(뿌리를 밀면 몸이 통째로 밀린다)
          tmp.subVectors(g.position, o.node.position); tmp.y = 0;
          const d = tmp.length(), min = (c.rad + o.rad) * 0.55;
          if (d > 1e-4 && d < min) { tmp.multiplyScalar(Math.min((min - d) * 0.5, 0.2 * dt) / d); g.position.add(tmp); o.node.position.sub(tmp); }
        }
        // 409(11) 장어 위에 올라앉지 않는다 — 장어만 비키고 게는 그대로라 장어가 게 밑에 깔려 못 움직였다
        if (c.rig && !c.chain && !c.flop && c.kind !== 'octopus') for (const o of trayList) {
          if (!o.chain || o.gone) continue;
          vA.set(0, 0, 0); let hits = 0;
          for (let i = 0; i < o.chain.n; i++) { o.chain.point(i, tmp); tmp.sub(g.position).negate().setY(0); const d = tmp.length(), min = c.rad * 0.5 + o.chain.R[i]; if (d > 1e-4 && d < min) { vA.addScaledVector(tmp, (min - d) / d); hits++; } }
          if (hits) g.position.addScaledVector(vA, Math.min(1, 4 * dt) / hits);
        }
        if (!c.out && !c.fly && !c.head && !c.chain && !(c.kind === 'octopus' && c.vox?.gripArms)) keepInTray(c);
      }
    }
    // 통발 안 — 서로 밀어 쌓이고 · 다리는 벽 · 다른 몸에 기댄다
    if (inList.length) {
      const pts = separateBodies(inList);
      solveAllLimbs(inList, pts, space, trapBody, false);
      for (const t of ties) if (!(t.a.sleep && t.b.sleep) && !t.a.pb) tiePose(t);
      // 한 틀에 몸이 바로잡히는 양 합계 상한 — 여러 밀기가 겹쳐 한 번에 튀지 않게
      for (const c of inList) {
        if (c.sleep || c.hidden || !c.p0) continue;
        vA.subVectors(c.node.position, c.p0);
        const l = vA.length();
        if (l > pushCap * 1.5) c.node.position.copy(c.p0).addScaledVector(vA, pushCap * 1.5 / l);
        sleepCheck(c, dt);
      }
    }
    // 바구니 위 — 다리 없는 몸(장어)도 테두리 · 바닥 안으로
    pushCap = CAP_TRAY;
    for (const c of trayList) if (!c.rig && !c.pb && !c.out && !c.fly && c.guard && !c.gone && hold.id !== c.it.id) voxGuard(c, traySpace, scene, false);
    // 바구니 위 — 다리가 바닥 · 테두리 안으로
    const trayRig = trayList.filter((c) => c.rig && !c.pb && !c.flop && !c.gone && !c.out && !c.fly && c.kind !== 'octopus' && hold.id !== c.it.id);
    if (trayRig.length) {
      // 몸통은 바닥 위로(뒤집힌 등딱지 · 옆으로 누운 고기 · 새우 꼬리)
      // 409(11) 게는 벽 지킴도 걷는 빠르기 언저리로만 민다(다리 · 집게는 벽을 피해 접히니 몸을 확 밀 까닭이 없다)
      for (const c of trayRig) { c.y0 = c.node.position.y; pushCap = c.kind === 'crab' ? 0.15 * dt : CAP_TRAY; trayPush(c, true); }
      const pts = trayRig.map((c) => c.rig.bodyWorld([]));
      trayRig.forEach((c, i) => {
        const obs = [];
        pts.forEach((pp, j) => { if (j !== i) obs.push(...pp); });
        c.cont = c.rig.solveLimbs(traySpace, scene, false, obs, 2, 0.2);
        pushCap = c.kind === 'crab' ? 0.15 * dt : CAP_TRAY;
        voxGuard(c, traySpace, scene, false);
        // 밀려 오른 몫 — 밀렸으면 쌓고, 안 밀렸으면 천천히(1초에 2cm) 내려놓는다
        const dy = c.node.position.y - c.y0;
        c.trayLift = Math.min(0.08, Math.max(0, dy > 1e-5 ? (c.trayLift ?? 0) + dy : (c.trayLift ?? 0) - 0.12 * dt));   // 409(2) 밀려 오른 몫 상한 · 빨리 내려놓기(문어가 바구니 위에 떠 있었다)
      });
    }
    // 409(5) 마지막 지킴 — 바구니 바닥 · 테두리 벽은 통발 벽과 따로 단단하다(쏟는 동안 입구 밖으로 나온 팔 · 바구니 가장자리에 걸친 팔)
    if (phase !== 'closed') for (const c of crit.values()) {
      if (c.gone || c.pb || hold.id === c.it.id || c.hidden) continue;
      if (c.flop) liftAboveTray(c);   // 409(6) 서로 비켜 밀린 물고기가 다시 테두리 벽에 박혔다(0.5cm) — 밀기가 끝난 뒤 한 번 더
      if (c.vox?.solidGuard && (c.right || !c.onTray) && (c.onTray || c.free || c.inTrap || c.slide)) for (let k = 0; k < 3 && c.vox.solidGuard(traySolidPush); k++);
    }
    pushCap = CAP_IN;
    if (debugOn) { dbgT -= dt; if (dbgT <= 0) { dbgT = 0.25; drawDebug(); } }
    return ev;
  }

  /** 통발 안 몸 — 가끔 방향을 틀고 조금 걷는다(높이 · 기울기는 settleBody가) */
  function wanderRig(c, dt) {
    // 409(10) 걸린 발이 둘 넘게 있거나 다른 게와 엉켰으면 못 간다 — 가끔 움찔 당겨 볼 뿐
    if ((c.cont?.hooked ?? 0) > 1 || tiesOf(c).length) {
      c.walk = 0; c.timer -= dt;
      if (c.timer <= 0) { c.timer = 1.5 + rng() * 3; c.startle = 0.5; wake(c, 0.5); }
      return;
    }
    c.timer -= dt;
    if (c.timer <= 0) { c.timer = c.walk ? 2 + rng() * 4 : 0.8 + rng() * 1.2; c.walk = !c.walk && rng() < 0.3 ? 1 : 0; c.wanderDir = rng() < 0.5 ? -1 : 1; if (rng() < 0.3) c.turnTo = c.heading + (rng() - 0.5) * 1.2; }
    if (c.turnTo != null) { turnSoft(c, dt); wake(c); }
    const v = c.kind === 'crab' ? 0.03 : c.kind === 'snail' ? 0.006 : 0.018;
    if (c.walk) moveAlong(c, v * c.wanderDir, dt, c.kind === 'crab' ? Math.PI / 2 : 0);
  }

  /** 쏟는 동안 통발 안 — 중력(통발 좌표) · 벽에 부딪히고 미끄러져 입구로 나간다 */
  /** 쏟는 동안 — 빠르게 미끄러지니 한 틀 밀기 상한을 넓힌다(4mm로는 벽을 따라잡지 못한다) */
  function slideInTrap(c, dt) {
    const pc = pushCap; pushCap = 0.03;
    try { slideStep(c, dt); } finally { pushCap = pc; }
  }
  /** 409(13) 단지 · 관에서 흘러나오는 문어 — 무른 몸이 목 굵기에 맞게 오므라들며 입구로 나온다(딱딱한 공처럼 튀며 벽을 뚫던 것) */
  function flowOut(c, dt) {
    const g = c.node;
    c.flow = Math.min(0.7, c.flow + 1.6 * dt);
    g.position.addScaledVector(exitDir, c.flow * dt);
    g.scale.setScalar(Math.min(1, g.scale.x * (1 + 1.5 * dt)));
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 1, water: 0, hide: true }, dt);
    fitHider(c, 8, true);
    hidePose(c, null, true);   // 팔은 틀마다 벽을 다시 따라간다(12fps로 끊으면 그 사이 몸에 딸려 벽을 뚫었다)
    let back = 9; for (const p of bodyVoxelsLocal(c, 12)) back = Math.min(back, space.beyond(p.x, p.y, p.z));
    if (back > -0.02 || c.slideT > 3) {
      trapBody.getWorldQuaternion(qA); scene.attach(g);
      c.vel.copy(exitDir).multiplyScalar(c.flow).applyQuaternion(qA); c.spin.set(0, 0, 0);
      c.flow = 0; c.slide = false; c.free = true;
    }
  }
  function slideStep(c, dt) {
    const g = c.node;
    c.slideT += dt;
    if (c.chain) { chainTick(c, dt); return; }
    if (c.flow) { flowOut(c, dt); return; }
    trapBody.getWorldQuaternion(qA); qB.copy(qA).invert();
    vA.set(0, -9.8, 0).applyQuaternion(qB);
    c.vl.addScaledVector(vA, dt);
    g.position.addScaledVector(c.vl, dt);
    let hit = false;
    for (let i = 0; i < 3; i++) {
      let px, py, pz;
      if (c.rig) { if (!c.rig.bodyPush(space, trapBody, true, P3)) break; px = P3.x; py = P3.y; pz = P3.z; }
      else {
        const r = c.rad * 0.3, d = space.sdf(g.position.x, g.position.y + r, g.position.z, true) - r;
        if (d >= 0) break;
        space.normal(g.position.x, g.position.y + r, g.position.z, true, N2); px = -N2.x * d; py = -N2.y * d; pz = -N2.z * d;
      }
      g.position.x += px; g.position.y += py; g.position.z += pz;
      const l = Math.hypot(px, py, pz) || 1;
      vB.set(px / l, py / l, pz / l);
      const vn = c.vl.dot(vB);
      if (vn < 0) c.vl.addScaledVector(vB, -vn * 1.15);
      hit = true;
    }
    if (hit) c.vl.multiplyScalar(Math.max(0, 1 - 2.5 * dt));   // 바닥 · 벽에 쓸린다
    // 벽 · 천장에서 떨어진 몸은 구르며 바로 선다
    if (c.rig) { qA.setFromAxisAngle(UP, c.heading); g.quaternion.slerp(qA, Math.min(1, dt * 3)); }
    if (c.rig) { animate(c, { startle: 1, walk: 0, floorY: -9 }, dt); c.cont = c.rig.solveLimbs(space, trapBody, true, []); voxGuard(c, space, trapBody, true); }
    else { animate(c, { startle: 1, walk: 0, floorY: -9 }, dt); if (c.guard) voxGuard(c, space, trapBody, true); }
    if (space.exited(g.position.x, g.position.y, g.position.z) || c.slideT > 3) {
      scene.attach(g);
      c.vel.copy(c.vl).applyQuaternion(qA);
      c.spin.set((rng() - 0.5) * 4, (rng() - 0.5) * 2, (rng() - 0.5) * 4);
      c.slide = false; c.free = true;
    }
    liftAboveTray(c);   // 409(5) 입구 밖으로 나온 몸 · 나오는 그 틀 — 바구니 바닥은 통발 벽과 따로 단단하다
  }

  /**
   * 409(5) 바구니의 단단한 것(바닥 판 · 테두리 벽 넷 · 바깥 땅) — 공(자리 w · 반지름 r)이 박혔으면 가장 짧게 빠지는 몫을 out에.
   * 벽에서는 아래로 빼지 않는다(바닥 밑으로 내려가지 않게) — 위로 넘기거나 안 · 밖으로 비킨다
   */
  const TRAY_SOLIDS = [
    [-TRAY.x - TW, TRAY.x + TW, -1, TRAY.floor, -TRAY.z - TW, TRAY.z + TW, true],
    [-TRAY.x - TW, TRAY.x + TW, 0, TRAY.rim, -TRAY.z - TW, -TRAY.z, false],
    [-TRAY.x - TW, TRAY.x + TW, 0, TRAY.rim, TRAY.z, TRAY.z + TW, false],
    [-TRAY.x - TW, -TRAY.x, 0, TRAY.rim, -TRAY.z, TRAY.z, false],
    [TRAY.x, TRAY.x + TW, 0, TRAY.rim, -TRAY.z, TRAY.z, false],
    [-9, 9, -1, 0, -9, 9, true],
  ];
  function traySolidPush(w, r, out) {
    out.set(0, 0, 0);
    let hit = false;
    for (let it = 0; it < 2; it++) {
      let any = false;
      for (const [x0, x1, y0, y1, z0, z1, slab] of TRAY_SOLIDS) {
        const px = w.x + out.x, py = w.y + out.y, pz = w.z + out.z;
        if (px <= x0 - r || px >= x1 + r || py <= y0 - r || py >= y1 + r || pz <= z0 - r || pz >= z1 + r) continue;
        if (slab) { out.y += y1 + r - py; any = true; continue; }   // 바닥 판 · 땅 — 위로만
        const opts = [[x0 - r - px, 0, 0], [x1 + r - px, 0, 0], [0, y1 + r - py, 0], [0, 0, z0 - r - pz], [0, 0, z1 + r - pz]];
        let best = opts[0], bl = 9;
        for (const o of opts) { const l = Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]); if (l < bl) { bl = l; best = o; } }
        out.x += best[0]; out.y += best[1]; out.z += best[2]; any = true;
      }
      if (!any) break;
      hit = true;
    }
    return hit;
  }

  /** 409(5) 통발 벽 — 관절(세상 자리 w · 굵기 r)이 안쪽 면에서 r보다 가까우면 안쪽으로 미는 몫 */
  const tsL = new THREE.Vector3(), tsN = { x: 0, y: 0, z: 0 };
  function trapSolidPush(w, r, out) {
    if (!space) return false;
    tsL.copy(w); trapBody.worldToLocal(tsL);
    const open = phase !== 'closed', d = space.sdf(tsL.x, tsL.y, tsL.z, open);
    if (d >= r) return false;
    space.normal(tsL.x, tsL.y, tsL.z, open, tsN);
    trapBody.getWorldQuaternion(qB);
    out.set(tsN.x, tsN.y, tsN.z).applyQuaternion(qB).multiplyScalar(r - d);
    return true;
  }

  // ── 409(14) 빠져나가기 ──
  // 사용자 — 「점프해서 담을 넘는 것 같은 동작 … 그러지 말고, 문어 같은 경우는 점프가 아니라, 벽과 경계면, 넘어갈 수 있음을 느끼고 올라타서 넘어가듯 …
  // 생선은 꼬리로 바닥을 내리치면서 얻어진 무작위성 튀어오름 … 다른 생물들 같은 경우도, 각각의 동작 습관이나 형태에 맞게」
  /** 바깥으로 이만큼(m) 나가면 놓친 것이다 — 그 전에는 쫓아가 집을 수 있다 */
  const AWAY = 0.42;
  /** 기어 넘는 몸 — 빠르기(m/s · 넘는 동안 / 바깥) · 옆걸음인가 */
  const CLIMBS = { crab: { v: 0.06, run: 0.14, side: true }, snail: { v: 0.011, run: 0.011, side: false } };
  /** 빠져나가던 몸을 바구니 안의 몸으로 되돌린다(집어 듦 · 도로 놓음) */
  function stayIn(c) { c.right = null; c.way = null; c.hug = null; c.out = false; c.fly = null; c.tilt = 0; c.feel = 0; c.restT = 0; c.rideY = null; c.vox?.gripReset?.(); c.vox?.gait?.setGround(null); }
  /** 기울기 · 높이 — 몸 앞뒤(dir 쪽 half m)의 면 높이로 기울고, 그려진 몸이 테두리에 닿지 않을 만큼 얹힌다 */
  const rideN = new THREE.Vector3(), rideQ = new THREE.Quaternion();
  function ride(c, dir, half, dt) {
    const g = c.node, p = g.position, r = half * 0.7, yf = ground.smooth(p.x + dir.x * r, p.z + dir.z * r, dir.x, dir.z, r), yb = ground.smooth(p.x - dir.x * r, p.z - dir.z * r, dir.x, dir.z, r);
    c.tilt = (c.tilt ?? 0) + clamp(Math.atan2(yf - yb, r * 2) - (c.tilt ?? 0), -1.6 * dt, 1.6 * dt);
    g.quaternion.setFromAxisAngle(rideN.set(-dir.z, 0, dir.x), c.tilt).multiply(rideQ.setFromAxisAngle(UP, c.heading));
    const base = (yf + yb) / 2, y0 = p.y; p.y = base; g.updateMatrixWorld(true);
    let up = 0;
    const limbs = c.limbRoots ??= c.vox.armRoots ?? [...(c.vox.legs ?? []).map((L) => L.joints[0]), ...(c.vox.parts?.claws ?? []).map((q) => q.j), ...(c.vox.parts?.swim ?? []).map((q) => q.hip)];   // 다리 · 팔은 몸을 받치는 쪽이다
    g.traverse((o) => { if (!o.isInstancedMesh || !o.visible || underArm(o, limbs)) return; for (let i = 0; i < o.count; i += 5) { o.getMatrixAt(i, mI); vI.setFromMatrixPosition(mW.multiplyMatrices(o.matrixWorld, mI)); up = Math.max(up, ground.at(vI.x, vI.z) - vI.y); } });
    p.y = y0 + clamp(base + up - y0, -(c.kind === 'octopus' ? 0.07 : 0.2) * dt, 0.3 * dt); c.trayLift = 0;
  }
  /** 벽보다 작은 몸(쫄장게 · 갯강구) — 면에 붙어 벽을 곧게 오르고 내린다. ds = 이번에 간 거리(면을 따라) */
  function hugWall(c, ds) {
    const g = c.node, H = c.hug ??= (c.vox?.gait?.setGround(null), { x: g.position.x, z: g.position.z, s: 0, line: ground.profile(g.position.x, g.position.z, c.way.x, c.way.z, 1.5, 0) }), h = c.rad * 0.5;
    H.s += ds;
    const a = along(H.line, H.s - h), b = along(H.line, H.s + h), q = along(H.line, H.s), r = b[0] - a[0], y = b[1] - a[1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const [u, w] = (mx - q[0]) * -y + (my - q[1]) * r > 0 ? [mx, my] : q;   // 오목한 구석은 질러가고 볼록한 모서리는 돌아간다
    g.position.set(H.x + c.way.x * u, w, H.z + c.way.z * u);
    if (H.s > h) c.tilt = Math.atan2(y, r);
    g.quaternion.setFromAxisAngle(rideN.set(-c.way.z, 0, c.way.x), c.tilt ?? 0).multiply(rideQ.setFromAxisAngle(UP, c.heading)); c.trayLift = 0;
  }
  /** 게 · 갯강구(옆걸음으로 다리를 걸고) · 소라 · 군소(발로 붙어 아주 천천히) */
  function climbStep(c, dt) {
    const M = CLIMBS[c.kind], g = c.node, p = g.position, side = M.side && c.vox?.sideways;
    if (!c.way) { c.way = ground.outward(p.x, p.z); c.out = true; c.rig?.forgetPose(); c.vox?.gait?.setGround(ground.at); const a = Math.atan2(c.way.x, c.way.z); c.wayS = Math.cos(angDiff(a, c.heading + Math.PI / 2)) >= 0 ? 1 : -1; }
    const want = Math.atan2(c.way.x, c.way.z) - (side ? c.wayS * Math.PI / 2 : 0), d = angDiff(want, c.heading), gone = -ground.outward(p.x, p.z).d;
    c.heading += clamp(d, -1.3 * dt, 1.3 * dt);
    const v = Math.abs(d) > 0.4 ? 0 : gone > c.rad ? M.run : Math.min(M.v, c.rad * 0.9);   // 작은 게일수록 벽이 높다 — 천천히 기어오른다
    c.dist += v * dt * 100;
    if (c.kind === 'crab' && c.rad < 0.05) hugWall(c, v * dt);
    else { p.x += c.way.x * v * dt; p.z += c.way.z * v * dt; ride(c, c.way, c.rad * (side ? 0.8 : 0.5), dt); }
    animate(c, { walk: v ? 1 : 0, startle: c.startle }, dt);
    return gone > AWAY ? 'escape' : null;
  }
  /** 새우 — 배를 튕겨 뒤로 난다(던져진 몸 · 중력). 테두리보다 낮게 닿으면 벽에 맞고 떨어지고, 높으면 그대로 넘어간다 */
  function shrimpFlick(c, dt, scared) {
    const p = c.node.position;
    if (!c.fly) {
      if (!scared && (c.timer -= dt) > 0) return;
      const big = rng() < (scared ? 0.35 : 0.13), v = big ? 0.75 + rng() * 0.35 : 0.5, e = ground.outward(p.x, p.z);
      c.timer = c.out ? 0.5 + rng() * 0.6 : 1.2 + rng() * 2.4;
      // 뒤로 나니 달아나는 쪽에 등을 돌린다
      c.heading = c.out ? Math.atan2(-e.x, -e.z) + (rng() - 0.5) * 0.8 : e.d < 0.2 && rng() < 0.4 ? Math.atan2(-e.x, -e.z) + (rng() - 0.5) * 0.6 : c.heading + (rng() - 0.5) * 1.6;
      c.fly = { x: -Math.sin(c.heading) * v, y: big ? 1.15 + rng() * 0.25 : 0.75, z: -Math.cos(c.heading) * v };
    }
    const F = c.fly; F.y -= 9.8 * dt;
    const nx = p.x + F.x * dt, nz = p.z + F.z * dt, m = c.rad * 0.3;
    // 테두리 벽 — 몸이 걸치는 자리의 면이 발보다 높으면 부딪혀 되튄다
    const wall = ground.top(nx, nz, m);
    if (wall > p.y + 0.004 && wall > ground.top(p.x, p.z, m) + 0.004) { F.x *= -0.3; F.z *= -0.3; } else { p.x = nx; p.z = nz; }
    p.y += F.y * dt;
    const top = ground.top(p.x, p.z, m);
    c.out = !ground.inside(p.x, p.z);
    if (F.y < 0 && p.y <= top) {
      p.y = top;
      if (top === TRAY.rim) { const e = ground.outward(p.x, p.z), k = c.out ? 0.35 : -0.35; F.x = e.x * k; F.z = e.z * k; F.y = 0; }   // 테두리에 걸치면 그쪽으로 미끄러져 떨어진다
      else c.fly = null;
    }
  }
  /** 문어 — 바닥을 기어 벽 앞에 서고, 앞팔로 벽 · 턱을 더듬어 본 뒤, 팔을 걸고 몸을 끌어 올려 바깥으로 흘러내린다 */
  function octoStep(c, dt, near) {
    const g = c.node, p = g.position, web = c.rad * 0.17;
    if (c.escSec > 0) c.esc += dt / c.escSec;
    const e = c.way ?? ground.outward(p.x, p.z), gone = -ground.outward(p.x, p.z).d;
    let v = 0, reach = 1;
    if (c.restT > 0 && !near) c.restT -= dt;
    else {
      const want = c.escSec > 0 ? Math.atan2(e.x, e.z) : c.aimH ?? c.heading;
      c.heading += clamp(angDiff(want, c.heading), -1.1 * dt, 1.1 * dt);
      if (c.out) v = gone > web * 2 ? 0.09 : 0.05;
      else if (e.d > web + 0.03) v = c.escSec > 0 ? clamp((e.d - web) / Math.max(0.5, (0.45 - c.esc) * c.escSec), 0.02, 0.07) : 0.03;
      else { c.feel = (c.feel ?? 0) + dt / 2; reach = clamp(c.feel, 0, 0.99); if (c.escSec > 0 && c.feel >= 1 && c.esc >= 0.4) { c.way = e; c.out = true; } }
      // 빠져나갈 마음이 없는 문어(시간 0)는 조금 기다가 쉰다
      if (c.escSec <= 0 && ((c.timer -= dt) <= 0 || e.d <= web + 0.03)) { c.timer = 2 + rng() * 3; c.restT = 2 + rng() * 3; c.feel = 0; c.aimH = Math.atan2(-p.x, -p.z) + (rng() - 0.5) * 1.6; }
    }
    p.x += Math.sin(c.heading) * v * dt; p.z += Math.cos(c.heading) * v * dt; c.dist += v * dt * 100;
    ride(c, { x: Math.sin(c.heading), z: Math.cos(c.heading) }, web * 1.3, dt);
    animate(c, { startle: near ? Math.max(c.startle, 0.7) : c.startle, walk: v ? 1 : 0, limp: true }, dt);
    c.vox.gripArms(c.t, dt, ground, c.heading, reach, v ? 1 : 0);
    c.vox.solidGuard(softPush);   // 팔 사이 마디가 모서리를 스치면 조금만 비킨다(길은 gripArms가 정한다 — 세게 밀면 팔이 하늘로 튕겼다)
    return gone > AWAY ? 'escape' : null;
  }
  const softPush = (w, r, out) => traySolidPush(w, r * 0.8, out) && (out.clampLength(0, 0.004), true);
  /** 바구니 위 한 마리 — 종류마다 · 손이 오면 */
  function behave(c, dt) {
    const g = c.node, p = g.position;
    const hp = hand.pt, hd = hp ? Math.hypot(hp.x - p.x, hp.z - p.z) : 9;
    const toHand = hp ? Math.atan2(hp.x - p.x, hp.z - p.z) : 0;
    let walk = 0, startle = c.startle, face = 0, shut = false;
    if (c.right) { c.esc += c.escSec > 0 ? dt / c.escSec : 0; rightStep(c, dt); return null; }
    // 뒤집혀 떨어진 게 · 새우 — 다리를 버둥대다 몸을 뒤집는다
    if (c.flipped) {
      c.flipT -= dt;
      if (c.kind === 'snail') {
        // 409(5) 뒤집힌 소라 — 뚜껑을 위로 한 채 닫혀 있다, 때가 되면 발을 내밀어 천천히(1.2초) 몸을 굴려 바로 선다
        const k = c.flipT > 0 ? 0 : Math.min(1, -c.flipT / 1.2), e = k * k * (3 - 2 * k);
        g.rotation.set(Math.PI * (1 - e), c.heading, 0); p.y = TRAY.floor;
        animate(c, { walk: 0, startle: 0, shut: k === 0, floorY: TRAY.floor }, dt);
        liftAboveTray(c);
        if (k >= 1) { c.flipped = false; c.shutT = 0; }
        return null;
      }
      if (c.flipT <= 0) { c.flipped = false; p.y = TRAY.floor; c.startle = 0.6; }
      else { g.rotation.set(Math.PI, c.heading, 0); p.y = TRAY.floor + c.rad * 0.25; animate(c, { held: true, floorY: TRAY.floor }, dt); return null; }
    }
    // 409(14) 빠져나가기 — 시간이 차면 저마다의 몸짓으로 테두리를 넘는다(손이 가까우면 엄두를 못 낸다)
    if (c.escSec > 0 && CLIMBS[c.kind]) {
      if (!(hp && hd < 0.2) && !(c.shutT > 0)) c.esc += dt / c.escSec;
      if (c.out || c.esc >= 0.7) return climbStep(c, dt);
    }
    p.y = c.out ? p.y : TRAY.floor;
    switch (c.kind) {
      case 'crab': {
        if (hp && hd < 0.32) {
          // 손 쪽으로 몸을 돌린다(큰 게일수록 느리다) — 마주 보면 집게를 쳐든다
          c.turnTo = null; const turn = (c.rad > 0.1 ? 1.3 : 1.9) * dt, d = angDiff(toHand, c.heading);
          c.heading += clamp(d, -turn, turn);
          const align = Math.cos(angDiff(toHand, c.heading));
          startle = Math.max(startle, clamp((0.3 - hd) / 0.18, 0, 1) * Math.max(0, align));
          face = clamp(d, -1, 1);
          if (hd < 0.14) { moveAlong(c, -0.05, dt); walk = 0.6; }   // 물러선다
        } else {
          c.timer -= dt;
          if (c.timer <= 0) { c.timer = 0.8 + rng() * 1.6; c.walk = rng() < 0.6 ? 1 : 0; c.wanderDir = rng() < 0.5 ? -1 : 1; if (rng() < 0.35) c.turnTo = c.heading + (rng() - 0.5) * 1.4; }
          turnSoft(c, dt);
          // 벽 앞에서는 되돌아 걷는다(벽에 대고 걸으면 벽 지킴이 몸을 한 틀에 6cm까지 밀어냈다 — 버벅임)
          const a = c.heading + Math.PI / 2, over = crabOver(c, p.x, p.z, P3);
          if (c.walk && crabOver(c, p.x + Math.sin(a) * 0.01 * c.wanderDir, p.z + Math.cos(a) * 0.01 * c.wanderDir, P3) > over + 1e-4) c.wanderDir *= -1;
          if (c.walk) { moveAlong(c, 0.07 * c.wanderDir, dt, Math.PI / 2); walk = 1; }
        }
        // 가장자리에 너무 붙어 있으면 걸어서 안으로
        const out = crabOver(c, p.x, p.z, P3);
        if (out > 0.002) { const k = Math.min(0.09 * dt, out) / out; p.x -= P3.x * k; p.z -= P3.z * k; c.dist += k * out * 100; walk = 1; }
        break;
      }
      case 'shrimp': {
        shrimpFlick(c, dt, hp && hd < 0.12);
        if (c.fly) startle = 1;
        if (c.out && ground.outward(p.x, p.z).d < -AWAY) return 'escape';
        break;
      }
      case 'octopus': if (c.vox?.gripArms) return octoStep(c, dt, hp && hd < 0.15); break;
      case 'snail': {
        // 409(5) 손이 오면 뚜껑을 닫고, 손이 떠나도 몇 초는 닫힌 채 · 다 나온 뒤에야 긴다(나오는 동안은 제자리)
        if (hp && hd < 0.12) c.shutT = Math.max(c.shutT ?? 0, 3 + rng() * 2);
        c.shutT = Math.max(0, (c.shutT ?? 0) - dt);
        if (c.shutT > 0) { shut = true; break; }
        if ((c.vox?.outness?.() ?? 1) < 0.9) break;
        c.timer -= dt; if (c.timer <= 0) { c.timer = 2 + rng() * 2; c.heading += (rng() - 0.5) * 0.9; } moveAlong(c, 0.008, dt); walk = 1;
        break;
      }
      case 'eel': {
        if (c.chain) { chainTick(c, dt, hp); if (!c.out) return null; let near = 9; for (let i = 0; i < c.chain.n; i++) { c.chain.point(i, cA); near = Math.min(near, -ground.outward(cA.x, cA.z).d); } return near > AWAY * 0.3 ? 'escape' : null; }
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
        // 409(2) 복셀 물고기 — 등뼈 공 사슬이 휘었다 펴지며 바닥을 친 반동으로 뛴다(fishFlop)
        if (c.vox?.fish) { fishTray(c, dt, hp && hd < 0.15 ? 1 : Math.min(1, c.startle)); liftAboveTray(c); if (c.out && (c.outT2 = (c.outT2 ?? 0) + dt) && (ground.outward(p.x, p.z).d < -AWAY || c.outT2 > 12)) return 'escape'; return null; }
        // 물고기 — 옆으로 누워 퍼덕인다 · 손이 오면 더
        c.timer -= dt;
        if (c.timer <= 0 || (hp && hd < 0.12 && c.flick <= 0)) { c.timer = 1.2 + rng() * 2.2; c.flick = 0.35; c.vel.set((rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3); }
        if (c.flick > 0) { c.flick -= dt; p.x += c.vel.x * dt; p.z += c.vel.z * dt; p.y = TRAY.floor + Math.sin((1 - c.flick / 0.35) * Math.PI) * 0.03; startle = 1; c.heading += (rng() - 0.5) * 2 * dt; }
      }
    }
    g.rotation.set(0, c.heading, 0);
    animate(c, { walk, startle, face, shut, floorY: TRAY.floor }, dt);
    return null;
  }

  /**
   * 바구니 위 장어 — 머리만 바구니 안쪽(테두리에서 몸 굵기만큼)에 가두고 몸은 머리가 지나온 길을 밟는다.
   * 테두리가 가까우면 머리가 안쪽으로 굽어 돈다(돌 수 있는 만큼만 — 몸이 접히지 않게) → 몸 전체가 바구니 안에 남는다.
   */
  /** 바구니에 내려앉은 긴 몸 — 몸을 바구니 안 둥근 호로 눕혀 둔다(머리가 지나온 길 = 호 · 몸 전체가 테두리 안) */
  function slitherInit(c, dt) {
    const tk = c.vox.track, hz = tk.headZ * 0.01, r = tk.r * 0.01, g = c.node;
    const len = tk.len * 0.01, mg = r * 2.5 + r;
    const Rc = clamp(len / (1.2 * Math.PI), r * 3, Math.min(TRAY.x, TRAY.z) - mg);
    const cx = clamp(g.position.x, -TRAY.x + mg + Rc, TRAY.x - mg - Rc), cz = clamp(g.position.z, -TRAY.z + mg + Rc, TRAY.z - mg - Rc);
    let th = rng() * Math.PI * 2;
    const dir = rng() < 0.5 ? 1 : -1;
    for (let q = 0; q <= len; q += 0.006) {
      th += dir * 0.006 / Rc;
      c.heading = Math.atan2(Math.cos(th) * dir, -Math.sin(th) * dir);
      c.dist += 0.6;
      c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0, track: true, dist: c.dist, heading: c.heading }, dt);
    }
    c.head = { x: cx + Rc * Math.sin(th), z: cz + Rc * Math.cos(th) };
    g.position.set(c.head.x - Math.sin(c.heading) * hz, TRAY.floor + r * 0.35, c.head.z - Math.cos(c.heading) * hz);
    g.rotation.set(0, c.heading, 0);
  }
  function slither(c, dt, hp, hd) {
    const tk = c.vox.track, hz = tk.headZ * 0.01, r = tk.r * 0.01, g = c.node;
    if (!c.head) slitherInit(c, dt);
    const H = c.head, m = r * 2.5, scared = hp && hd < 0.2;
    c.timer -= dt;
    if (c.timer <= 0) { c.timer = 0.6 + rng(); c.turn = (rng() - 0.5) * 2.0; }
    let turn = c.turn;
    // 앞을 내다보고 테두리에 닿을 것 같으면 안쪽으로 꺾는다
    const look = 0.14, ax = H.x + Math.sin(c.heading) * look, az = H.z + Math.cos(c.heading) * look;
    if (Math.abs(ax) > TRAY.x - m || Math.abs(az) > TRAY.z - m) turn = clamp(angDiff(Math.atan2(-H.x, -H.z), c.heading) * 4, -2.6, 2.6);
    if (scared) turn += clamp(angDiff(Math.atan2(H.x - hp.x, H.z - hp.z), c.heading) * 2, -1.5, 1.5);   // 손에서 멀어지는 쪽으로
    // 다른 것에 머리가 닿을 것 같으면 비켜 간다(몸끼리 뚫고 지나가지 않게)
    for (const o of crit.values()) {
      if (o === c || o.gone || !o.onTray) continue;
      const op = o.head ?? o.node.position, dx = op.x - ax, dz = op.z - az, d = Math.hypot(dx, dz);
      if (d < 0.09 + (o.head ? 0 : o.rad * 0.4)) turn += clamp(angDiff(Math.atan2(-dx, -dz), c.heading) * 3, -2, 2);
    }
    const v = scared ? 0.13 : 0.06;
    const h0 = c.heading, hTry = h0 + clamp(turn, -v / 0.05, v / 0.05) * dt;   // 도는 반지름 ≥ 5cm(몸이 접히지 않게)
    let nx = clamp(H.x + Math.sin(hTry) * v * dt, -TRAY.x + m, TRAY.x - m), nz = clamp(H.z + Math.cos(hTry) * v * dt, -TRAY.z + m, TRAY.z - m);
    let mx = nx - H.x, mz = nz - H.z, md = Math.hypot(mx, mz);
    // 머리 방향은 실제로 간 쪽 — 제자리에서 돌면 지나온 길과 어긋나 몸 전체가 머리를 축으로 휘둘린다
    if (md < v * dt * 0.98) {
      if (md < v * dt * 0.2) {
        // 모서리에 끼었다 — 안쪽으로 한 걸음(길이 꺾여도 몸은 그 꺾인 길을 밟는다)
        const a = Math.atan2(-H.x, -H.z);
        nx = H.x + Math.sin(a) * v * dt; nz = H.z + Math.cos(a) * v * dt; mx = nx - H.x; mz = nz - H.z; md = Math.hypot(mx, mz);
      }
      c.heading = Math.atan2(mx, mz);
    } else c.heading = hTry;
    H.x = nx; H.z = nz;
    c.dist += md * 100;
    g.position.set(H.x - Math.sin(c.heading) * hz, TRAY.floor + r * 0.35, H.z - Math.cos(c.heading) * hz);   // 배지느러미가 바닥에 묻히지 않게
    g.rotation.set(0, c.heading, 0);
    c.vox.anim(c.t, { walk: 1, swim: 0, startle: scared ? 0.8 : 0, water: 0, track: true, dist: c.dist, heading: c.heading }, dt);
  }

  /** 409(2) 바구니 위 물고기 — 공 사슬 퍼덕임을 몸에 옮긴다(머리 끝 · 첫 마디 기울기 · 구르기 · 마디 굽음) */
  const vH = new THREE.Vector3();
  /** 409(14) 물고기와 테두리 — 낮게 닿은 몸은 벽에 막히고, 튀어 올라 테두리보다 높은 몸은 그대로 넘어간다. 걸친 몸은 무게가 실린 쪽으로 미끄러진다 */
  function trayRim(c, F, dt) {
    const S = F.state, v = c.vox, thick = v.halfThick * 0.01, deep = (v.halfDepth ?? v.halfThick) * 0.01 * Math.abs(Math.sin(S.roll)), sx = Math.cos(S.heading), sz = -Math.sin(S.heading), pts = F.points();
    let px = 0, pz = 0, rides = false;
    for (const q of pts) for (const k of [-0.8, 0, 0.8]) {
      const x = q.x + sx * deep * k, z = q.z + sz * deep * k, high = q.y - thick > TRAY.rim - 0.004;
      if (c.out) { if (ground.outside(x, z)) continue; if (high) { rides = true; continue; } const e = ground.outward(x, z), w = e.d + TW; if (Math.abs(w * e.x) > Math.abs(px)) px = w * e.x; if (Math.abs(w * e.z) > Math.abs(pz)) pz = w * e.z; }
      else { if (ground.inside(x, z)) continue; if (high) { rides = true; continue; } const ox = x - clamp(x, -TRAY.x, TRAY.x), oz = z - clamp(z, -TRAY.z, TRAY.z); if (Math.abs(ox) > Math.abs(px)) px = -ox; if (Math.abs(oz) > Math.abs(pz)) pz = -oz; }
    }
    if (px || pz) { const l = Math.hypot(px, pz), k = Math.min(1, 0.6 * dt / l + 0.25); S.x += px * k; S.z += pz * k; S.latV *= -0.3; }
    const mid = pts[pts.length >> 1]; if (rides) c.out = !ground.inside(mid.x, mid.z);
    if (rides && !S.air) { const e = ground.outward(mid.x, mid.z), w = (c.out ? 0.45 : -0.45) * dt; S.x += e.x * w; S.z += e.z * w; }
    S.floor = rides ? TRAY.rim : c.out ? 0 : TRAY.floor;
    if (c.out && !rides) { const e = ground.outward(mid.x, mid.z); S.away = sx * e.x + sz * e.z >= 0 ? 1 : -1; } else S.away = 0;
    c.rides = rides;
  }
  function fishTray(c, dt, excite) {
    const v = c.vox, g = c.node, len = v.segL * v.joints.length, headZ = len * 0.45 * 0.01;
    if (!c.flop) {
      c.flop = createFishFlop({ segs: v.joints.length, segLm: v.segL * 0.01, radius: v.halfThick * 0.01, depth: (v.halfDepth ?? v.halfThick) * 0.01, rng });   // 409(5) 토막 수 = 그림 토막 수(관절은 토막 끝마다 · 마지막 관절은 꼬리 끝). 409(4)에 하나 더 붙였더니 사슬 꼬리 6.5cm가 그림 밖에 있어 그 보이지 않는 꼬리가 바닥을 차면 그림 몸이 통째로 「점프」했다
      c.flop.place(g.position.x + Math.sin(c.heading) * headZ, g.position.z + Math.cos(c.heading) * headZ, c.heading, TRAY.floor);
      c.flop.state.roll *= v.ups;   // 도다리는 오른 옆면이 위다(좌광우도) — 튀다가 뒤집힐 수는 있다
    }
    const F = c.flop, S = F.state;
    F.step(dt, c.out ? 1 : excite);
    trayRim(c, F, dt);
    const P = F.headPose();
    // 누운 쪽(구르기)에 따라 몸 좌우 휨이 세상의 위 · 아래가 된다 — 끝이 위로 드는 굽음을 그 쪽 관절 각으로
    const sgn = Math.sin(S.roll) >= 0 ? 1 : -1;
    v.flex = F.bends().map((b) => b * sgn);   // 관절 i = 공 i+1의 굽음(마지막 관절은 꼬리 끝 — 0)
    v.flex.push(0);
    v.lie.position.set(0, 0, 0);
    v.lie.rotation.set(-P.pitch, 0, S.roll);
    c.heading = S.heading;
    g.rotation.set(0, S.heading, 0);
    vH.set(0, 0, headZ / 0.01).applyEuler(v.lie.rotation).multiplyScalar(0.01).applyAxisAngle(UP, S.heading);
    g.position.set(P.x - vH.x, P.y - vH.y, P.z - vH.z);
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0 }, dt);
    // 마디 굽음은 틀마다 바로 — 그림 박자(12fps)로 늦게 따라오면 새 기울기에 옛 굽음이 얹혀 꼬리가 바닥으로 꺾였다(탁 펴기 0.07초 < 한 박자)
    v.joints.forEach((jt, i) => { jt.rotation.y = v.flex[i] ?? 0; });
    // 마지막 막은 부르는 쪽의 liftAboveTray — 그려진 몸(지느러미 · 굵은 머리까지)이 바닥 밑 · 테두리 벽 속이면 비킨다(공 사슬은 등뼈 굵기 하나만 본다)
  }
  const mI = new THREE.Matrix4(), mW = new THREE.Matrix4(), vI = new THREE.Vector3();
  /** 그려진 칸 가운데 가장 낮은 것(세상 y) — stride칸마다 하나 */
  function lowestVoxelY(node, stride, skip = null) {
    node.updateMatrixWorld(true);
    let lo = Infinity;
    node.traverse((o) => {
      if (!o.isInstancedMesh || !o.visible || (skip && underArm(o, skip))) return;
      for (let i = 0; i < o.count; i += stride) { o.getMatrixAt(i, mI); mW.multiplyMatrices(o.matrixWorld, mI); vI.setFromMatrixPosition(mW); if (vI.y < lo) lo = vI.y; }
    });
    return lo;
  }
  /** 이 칸 묶음이 문어 팔인가(무른 팔은 몸을 받치거나 밀어 올리지 않는다) */
  const underArm = (o, roots) => { for (let q = o; q; q = q.parent) if (roots.includes(q)) return true; return false; };
  /**
   * 409(5) 바구니 바닥 밑으로 들어간 몸을 세상 위쪽으로 들어 올린다(부모가 통발이어도 세상 기준 — 쏟을 때 입구 밖으로 나온 몸).
   * 통발 안에서 미끄러지다 입구 밖으로 나온 그 틀 · 내려앉으며 자세를 바로 세운 틀에 몸이 바닥을 6 ~ 10cm 뚫었다
   */
  function liftAboveTray(c, stride = 3) {
    if (!c.vox || c.vox.track || c.chain) return 0;
    const g = c.node, arms = c.vox.armRoots ?? null;   // 409(14) 늘어뜨린 문어 팔이 몸을 94cm까지 밀어 올렸다 — 팔은 solidGuard가 비킨다
    // 테두리 벽 높이보다 낮은 칸이 벽 속으로 들어가면 안으로 비킨다(쏟아진 물고기가 벽에 기대 누우면 몸이 벽을 0.6cm 파고들었다)
    g.updateMatrixWorld(true);
    let lo = Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    g.traverse((o) => {
      if (!o.isInstancedMesh || !o.visible || (arms && underArm(o, arms))) return;
      for (let i = 0; i < o.count; i += stride) {
        o.getMatrixAt(i, mI); mW.multiplyMatrices(o.matrixWorld, mI); vI.setFromMatrixPosition(mW);
        if (vI.y < lo) lo = vI.y;
        if (vI.y < TRAY.rim) { if (vI.x < x0) x0 = vI.x; if (vI.x > x1) x1 = vI.x; if (vI.z < z0) z0 = vI.z; if (vI.z > z1) z1 = vI.z; }
      }
    });
    const fy = c.out ? 0 : TRAY.floor, d = lo < fy ? fy - lo : 0;
    g.getWorldPosition(vA);
    let dx = 0, dz = 0;
    if (!c.rides && Math.abs(vA.x) < TRAY.x && Math.abs(vA.z) < TRAY.z && x1 > x0) {
      const bx = TRAY.x - 0.003, bz = TRAY.z - 0.003;   // 칸 가운데로 재니 칸 반 개만큼 안쪽
      if (x0 < -bx) dx = -bx - x0; else if (x1 > bx) dx = bx - x1;
      if (z0 < -bz) dz = -bz - z0; else if (z1 > bz) dz = bz - z1;
    }
    if (!d && !dx && !dz) return 0;
    vA.x += dx; vA.y += d; vA.z += dz;
    if (g.parent && g.parent !== scene) g.parent.worldToLocal(vA);
    g.position.copy(vA);
    return d;
  }

  /** 복셀 생물 애니메이션(없으면 판 그림은 살짝 숨 쉬듯) */
  function animate(c, m, dt) {
    if (c.vox) {
      c.rig?.undo();
      c.vox.anim(c.t, { walk: m.walk ?? 0, swim: 0, startle: m.startle ?? 0, water: 0, held: !!m.held, shut: !!m.shut, knot: m.knot ?? 0, dist: c.dist, heading: 0, face: m.face ?? 0, grip: !!m.grip, floorY: m.floorY, surface: m.surface, coil: m.coil ?? 0, limp: !!m.limp }, dt);
      return;
    }
    const s = 1 + Math.sin(c.t * (m.held ? 8 : 3)) * (m.held || m.startle ? 0.05 : 0.02);
    c.node.scale.set(s, 1, 2 - s);
  }

  // 409(2) 12fps 끊어 움직임(사용자 결정) — 몸은 틀마다 움직이되 그림은 1초에 12번만 새로 찍는다(픽셀 아트 애니 박자).
  // 칸이 화면 1px 안팎이라 매 틀 1px도 안 되게 움직이면 고르는 칸이 바뀌어 반짝였다. 돌려 보기 · 집은 것 돌리기는 바로 다시 찍는다(손맛)
  const PIX_HZ = 12;
  let pixClock = 0, pixTick = -1, pixSig = '';
  function render(dt) {
    const ev = step(dt);
    camK = phase === 'pouring' ? pourT : Math.max(0, camK - dt / 0.8);
    if (ev.some((e) => e.type === 'poured')) viewEase = 1;
    if (viewEase > 0) { const k = Math.min(1, dt * 4), v = phase === 'tray' ? TRAY_VIEW : POUR_VIEW; view.yaw += (v.yaw - view.yaw) * k; view.pitch += (v.pitch - view.pitch) * k; viewEase = Math.max(0, viewEase - dt * 0.6); }
    pixClock += dt;
    const tk = Math.floor(pixClock * PIX_HZ), sig = `${view.yaw.toFixed(4)},${view.pitch.toFixed(4)},${view.zoom.toFixed(3)},${panOff.x.toFixed(3)},${panOff.y.toFixed(3)},${panOff.z.toFixed(3)},${hold.id},${hold.rx.toFixed(3)},${hold.ry.toFixed(3)},${phase}`;
    if (tk !== pixTick || sig !== pixSig || ev.length) {
      pixTick = tk; pixSig = sig;
      placeCam();
      if (nets.length) fadeNets();
      renderer.render(scene, camera);
    }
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

  // ── 검수 — 안쪽 모양(파랑) · 충돌 점(초록) · 벽 밖 블록(빨강) (사용자 결정 「넣기」) ──
  let debugOn = false, dbgT = 0, dbgG = null;
  const dbgPts = (arr, color, size) => {
    const geo = new THREE.BufferGeometry().setFromPoints(arr);
    return new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false, transparent: true, opacity: 0.85 }));
  };
  let shapePts = null;
  function shapeCloud() {
    if (shapePts || !space) return shapePts;
    const [x0, y0, z0, x1, y1, z1] = space.box(), st = 0.012, arr = [];
    for (let x = x0 - st; x <= x1 + st; x += st) for (let y = y0 - st; y <= y1 + st; y += st) for (let z = z0 - st; z <= z1 + st; z += st) {
      if (Math.abs(space.sdf(x, y, z, false)) < 0.006) arr.push(new THREE.Vector3(x, y, z));
    }
    shapePts = dbgPts(arr, 0x4aa8ff, 1.5);
    return shapePts;
  }
  function drawDebug() {
    if (dbgG) { scene.remove(dbgG); dbgG.traverse((o) => { if (o.isPoints && o !== shapePts) { o.geometry.dispose(); o.material.dispose(); } }); }
    dbgG = new THREE.Group(); dbgG.renderOrder = 999;
    const sc = shapeCloud();
    if (sc && trapG.visible) { trapBody.add(sc); }
    const col = [], bad = [];
    for (const c of crit.values()) {
      if (c.gone || !c.vox) continue;
      if (c.rig) { col.push(...c.rig.points([])); for (const b of c.rig.bodyWorld([])) col.push(b.p); }
      const inT = c.inTrap || c.slide;
      const sp = inT ? space : c.onTray ? (c.out || c.kind === 'octopus' ? openSpace : traySpace) : null, fr = inT ? trapBody : scene;
      if (sp) bad.push(...outsideVoxels(THREE, c.node, sp, fr, !!c.slide || !!c.pb, sp.meshy ? 0.007 : 0.001).out);
    }
    if (col.length) dbgG.add(dbgPts(col, 0x5cff7a, 3));
    if (bad.length) dbgG.add(dbgPts(bad, 0xff3030, 4));
    scene.add(dbgG);
  }
  function setDebug(on) {
    debugOn = !!on;
    if (!debugOn) { if (dbgG) scene.remove(dbgG); if (shapePts) shapePts.parent?.remove(shapePts); dbgG = null; }
    else { dbgT = 0; drawDebug(); }
  }
  /** 검수 — 통발 안 · 바구니 위 생물 블록 중 벽 밖으로 나간 수 */
  function outsideStats() {
    const per = [];
    let out = 0, total = 0;
    for (const c of crit.values()) {
      if (c.gone || !c.vox) continue;
      const inT = c.inTrap || c.slide;
      const sp = inT ? space : c.onTray ? (c.out || c.kind === 'octopus' ? openSpace : traySpace) : null;
      if (!sp) continue;
      const r = outsideVoxels(THREE, c.node, sp, inT ? trapBody : scene, !!c.slide || !!c.pb, sp.meshy ? 0.007 : 0.001);
      out += r.out.length; total += r.total;
      per.push({ id: c.it.id, kind: c.kind, out: r.out.length, total: r.total, wall: !!c.wall, inTrap: inT });
    }
    return { out, total, per };
  }

  const sea = env.sea ? createTrapSea({ THREE, scene, trapBody, space, trap: tr, crit, rng }) : null;
  initialSettle();
  sea?.start();

  return {
    /** 409(10) 검수 — 걸린 발 수 · 엉킨 짝 · 더미 안 몸의 자리 */
    /** 점검 도구(tools/trap_tray_audit.cjs)용 — 생물 표 · 손 자리 */
    probe: () => ({ crit, hand, space, trapBody }),
    snags: () => ({ pins: [...crit.values()].filter((c) => c.pb && c.inTrap).map((c) => ({ id: c.it.id, pins: c.pins.length, hold: +c.hold.toFixed(2), x: c.pb.x.toArray().map((v) => +v.toFixed(3)), w: +c.pb.w.length().toFixed(2), hung: pile.hung(c.pb) })), ties: ties.map((t) => ({ kind: t.kind, a: t.a.it.id, b: t.b.it.id, t: +t.t.toFixed(2) })), out: [...crit.values()].filter((c) => !c.inTrap && !c.gone).map((c) => c.it.id) }),
    canvas, render, rotate, freeCam, zoom, pan, focus, resetView, hover, pick, holdItem, putBack, remove, showingUnder, behindDeg, pour, shake, clingersLeft, screenOf, dispose, setDebug, outsideStats,
    /** 복셀로 선 것의 수(검증) */
    voxCount: () => [...crit.values()].filter((c) => c.vox).length,
    get isPot() { return isPot; },
    /** 바닷속 통발을 걷어 올린다 */
    haul: () => sea?.haul(),
    get phase() { return sea ? 'sea' : phase; },
    get holding() { return hold.id; },
  };
}
