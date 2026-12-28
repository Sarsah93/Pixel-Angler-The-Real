/**
 * @file liveWell3d.mjs
 * @description 410 — 3D 살림 창(바칸 · 망태기 · 통발) · 412 칸막이 있는 보관 수조. 생물 몸은 통발 창과 같은 복셀(voxCreatures) · 그릇 안쪽 모양도 같은 방식(거리 장)이다.
 *
 * 움직임(스킬 creature-motion — 자리와 자세를 같은 12박자에):
 *  - 물고기 · 넙치 · 갑오징어는 `swimBodies.mjs`가 헤엄친다
 *  - 게 · 문어는 바닥을 걷고(발 박기 legGait · 빨판), 벽에 닿은 마디는 접힌다. 장어는 머리가 낸 길을 몸이 밟는다
 */
import { createCreatureFactory } from './voxCreatures.mjs';
import { holdFrame } from './holdFrame.mjs';
import { makeColliderRig } from './creatureCollide.mjs';
import { SEA_LIGHT, createSeaKit } from './seaKit.mjs';
import { createSwimBodies } from './swimBodies.mjs';
import { makeTrapSpace } from './trapSpace.mjs';

const HZ = 12, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

/** 세워 매단 통발의 키(m) */
const TRAP_H = 0.6;
/** 뜸 달린 살림망의 키 — 맨 윗테가 물낯에 뜬다 */
const FLOAT_H = 0.52;
/** 보관 수조 — 안쪽 반폭 · 반깊이 · 물 깊이 · 유리 높이 · 칸막이 반두께(m) */
const TANK = { hx: 0.95, hz: 0.4, water: 0.6, top: 0.7, wall: 0.012 };
/** 안벽에 붙은 통발의 뒤 벽 자리(m) — 줄이 발판 끝에서 곧게 떨어져 제 무게로 벽에 닿는다 */
const WALL_Z = -0.212;
/**
 * 그릇 안쪽 — sdf(안쪽이 +) · 법선 · 물낯 높이. 단위 m · 바닥 y = 0
 * form — 그릇의 갈래: 망태기 'float'(뜸 달린 살림망) · 통발 'hang'(계선주 — 안벽에 붙는다) · 'rock'(큰 돌 — 바위에 기댄다) · 'raft'(뗏목 · 부잔교 — 밑이 비어 혼자 매달린다) · 'stand'(얕아서 바닥에 선다) · 없으면 통발은 눕는다
 */
function vesselSpace(kind, form, half = 0) {
  let sdf, box, full, midX = 0;
  const tub = (cx, hx, hz, rc) => (x, y, z) => { const qx = Math.abs(x - cx) - (hx - rc), qz = Math.abs(z) - (hz - rc); return Math.min(y, rc - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0)); };
  if (kind === 'bakkan') {
    box = [0.215, 0.14]; full = 0.17; sdf = tub(0, ...box, 0.04);   // 43 × 28cm · 모서리 둥글게
  } else if (kind === 'tank') {   // half — 칸막이 왼쪽(-1) · 오른쪽(1) · 0 = 수조 통째
    const hx = half ? (TANK.hx - TANK.wall) / 2 : TANK.hx; midX = half * (TANK.hx + TANK.wall) / 2;
    box = [hx, TANK.hz]; full = TANK.water; sdf = tub(midX, ...box, 0.02);
  } else if (kind === 'net') {
    const R = 0.2; sdf = (x, y, z) => Math.min(y, R - Math.hypot(x, z)); box = [R, R]; full = form === 'float' ? FLOAT_H - 0.01 : 0.84;
  } else if (form) {
    const R = 0.194; sdf = (x, y, z) => Math.min(y, TRAP_H - y, R - Math.hypot(x, z)); box = [R, R]; full = 9;
  } else {
    const L = 0.6, R = 0.2, S = makeTrapSpace({ type: 'tube', hx: L / 2 - 0.008, R: R - 0.006, cy: R, tipX: L / 2 - L * 0.22, coneLen: L * 0.22, coneR: R * 0.94, coneTip: 0.065, mesh: true });
    sdf = (x, y, z) => S.sdf(x, y, z); box = [L / 2, R]; full = 9;
  }
  const E = 0.0015;
  return {
    sdf, box, midX, full, meshy: false, waterY: full,
    normal(x, y, z, open, o = { x: 0, y: 0, z: 0 }) {
      const a = sdf(x + E, y, z) - sdf(x - E, y, z), b = sdf(x, y + E, z) - sdf(x, y - E, z), c = sdf(x, y, z + E) - sdf(x, y, z - E), l = Math.hypot(a, b, c) || 1;
      o.x = a / l; o.y = b / l; o.z = c / l; return o;
    },
  };
}

/**
 * @param o.traitsOf 어종 id → 성질(core `liveTraitsOf`) — 숨 가쁜 선 · 부레 · 껍데기를 몸짓이 본다
 * @param o.divided 보관 수조 — 칸막이가 있나
 * @param o.bare 아이템 그림 찍기 — 그릇만 투명 바탕에
 */
export function createLiveWell3d({ THREE, w: W, h: H, kind, form = null, divided = true, artOf, traitsOf, rng = Math.random, bare = false }) {
  const renderer = new THREE.WebGLRenderer({ antialias: bare, alpha: bare, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.autoClear = false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, 0.02, 12);
  const tank = kind === 'tank', sea = kind !== 'bakkan' && !tank;
  const world = new THREE.Group(); scene.add(world);
  const hemi = new THREE.HemisphereLight(sea ? SEA_LIGHT.sky : 0xe6eef2, sea ? SEA_LIGHT.ground : 0x5a5a50, sea ? SEA_LIGHT.power : 0.76); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 0.62); sun.position.set(0.5, 1.5, 0.7); scene.add(sun);
  if (sea) scene.background = new THREE.Color(SEA_LIGHT.clear); else if (tank) scene.background = new THREE.Color(0x3a4448);
  if (sea) scene.fog = new THREE.Fog(SEA_LIGHT.fog, 1.6, 4.2);
  /** 누운 통발인가(바닥이 휘어 있다) · 세운 통발인가 */
  const lying = kind === 'trap' && !form, upright = kind === 'trap' && !!form;
  const SP = vesselSpace(kind, form);
  /** 물낯이 보이는 높이 */
  const skyline = () => (kind === 'net' ? SP.waterY : upright ? 0.95 : 1.15);
  const makePen = (half) => {
    const S = half ? vesselSpace(kind, form, half) : SP; if (half) Object.defineProperty(S, 'waterY', { get: () => SP.waterY });
    return { SP: S, crit: new Map(), swim: null };
  };
  /** 서로 닿지 않는 물 — 보관 수조는 칸막이 양쪽(칸막이를 빼면 통째 하나), 나머지는 하나 */
  const whole = makePen(0), halves = tank ? [makePen(-1), makePen(1)] : null;
  let pens = halves && divided ? halves : [whole];
  const penOf = (f) => pens[f.side ?? 0] ?? pens[0];
  const factory = createCreatureFactory({ THREE, artOf });

  // ── 그림 도우미 ──
  const kit = createSeaKit(THREE, world), { near, cv, solid, noise, add, rod, grid, waves } = kit;
  const floorW = waves(64, 2), surfW = waves(64, 2);

  // ── 그릇 그림 ──
  let surface = null, inkBox = null, rimFade = [], frontWall = null, netFront = null;
  const bubbles = []; let bubbleG = null;
  const roundRect = (hx, hz, rc, n = 6) => { const P = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]]) for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI / 2; P.push([sx * (hx - rc) + Math.cos(a) * rc, sz * (hz - rc) + Math.sin(a) * rc]); } return P; };
  /** 둘레 띠(벽) — out = 바깥을 보는 면 */
  function wallStrip(P, y0, y1, out, mat) {
    const v = [], n = P.length;
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], q = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], o = out ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const k of o) v.push(...q[k]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); world.add(m); return m;
  }
  const flat = (P, y, mat, up = true) => { const s = new THREE.Shape(); P.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); const g = new THREE.ShapeGeometry(s); const uv = g.attributes.uv, po = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, po.getX(i) / 0.3, po.getY(i) / 0.3); const m = new THREE.Mesh(g, mat); m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; m.position.y = y; world.add(m); return m; };
  let caustic = null;
  /** 횟집 활어 수조 — 스테인리스 틀 · 앞뒤 유리 · 구멍 뚫린 칸막이 · 물 위 조명 · 뒤쪽 배관 둘 */
  function glassTank() {
    const { hx, hz, water, top } = TANK, steel = solid(0xaeb8bc), dark = solid(0x6a7478), P = roundRect(hx, hz, 0.02, 2);
    const bar = (x, y, z, w, h, d, m = steel) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z);
    // 뒤판 — 푸른 타일(물때가 얇게 낀다)
    const c = cv(128, 48), q = c.getContext('2d');
    for (let i = 0; i < 128; i++) for (let j = 0; j < 48; j++) { const n = noise(i, j), line = i % 16 === 0 || j % 16 === 0, v = (n > 0.88 ? 8 : n < 0.1 ? -8 : 0) - (line ? 20 : 0) - Math.round(j * 0.5), moss = j > 34 && noise(i >> 1, j >> 1) > 0.86; q.fillStyle = moss ? `rgb(${76 + v},${132 + v},${120 + v})` : `rgb(${74 + v},${138 + v},${168 + v})`; q.fillRect(i, j, 1, 1); }
    add(new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, top), new THREE.MeshLambertMaterial({ map: near(new THREE.CanvasTexture(c)) })), 0, top / 2, -hz);
    flat(P, 0, solid(0x7f979d));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(hz * 2, top), solid(0x5f8a98)); m.rotation.y = -s * Math.PI / 2; add(m, s * hx, top / 2, 0); }
    // 틀
    for (const z of [-hz - 0.012, hz + 0.012]) { bar(0, -0.03, z, hx * 2 + 0.07, 0.06, 0.03); bar(0, top, z, hx * 2 + 0.07, 0.03, 0.03); for (const s of [-1, 1]) bar(s * (hx + 0.018), top / 2, z, 0.034, top, 0.03); }
    for (const s of [-1, 1]) { bar(s * (hx + 0.018), top, 0, 0.034, 0.03, hz * 2); bar(s * (hx + 0.018), -0.03, 0, 0.034, 0.06, hz * 2); }
    bar(0, -0.16, 0, hx * 2 + 0.05, 0.2, hz * 2 + 0.04, dark); bar(hx * 0.62, -0.16, hz + 0.024, 0.34, 0.12, 0.004, solid(0x4a5458));   // 받침 속 냉각기 · 통풍구
    for (let k = 0; k < 5; k++) bar(hx * 0.62, -0.2 + k * 0.02, hz + 0.028, 0.3, 0.006, 0.004, solid(0x2c3438));
    // 칸막이
    const holes = grid('#dcebed', 4); holes.repeat.set(4, 3);
    const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(hz * 2, water + 0.05), new THREE.MeshLambertMaterial({ map: holes, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })), 0, (water + 0.05) / 2, 0); wall.rotation.y = Math.PI / 2;
    divider = { g: new THREE.Group(), up: divided ? 0 : 1 }; world.add(divider.g);
    divider.g.add(wall, bar(0, water + 0.05, 0, 0.02, 0.016, hz * 2), bar(0, (water + 0.05) / 2, hz - 0.006, 0.02, water + 0.05, 0.012));
    // 뒤쪽 배관 · 공기돌
    air = [[-hx * 0.5, -hz + 0.07], [hx * 0.5, -hz + 0.07]]; airR = 0.03;
    for (const [x, z] of air) { rod([x + 0.2, 0.03, z - 0.03], [x + 0.2, top + 0.03, z - 0.03], 0.014, solid(0xe4e9ea)); add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.03), solid(0x8a989c)), x, 0.011, z); }
    // 물 위 조명
    glow = bar(0, top + 0.05, 0, hx * 1.7, 0.026, 0.05, new THREE.MeshBasicMaterial({ color: 0xf6fcff })); bar(0, top + 0.068, 0, hx * 1.74, 0.012, 0.07, dark);
    surface = flat(P, water, new THREE.MeshBasicMaterial({ map: surfW.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })); surface.renderOrder = 5;
    caustic = flat(P, 0.0012, new THREE.MeshBasicMaterial({ map: floorW.tex, transparent: true, depthWrite: false, opacity: 0.5 })); caustic.renderOrder = 1;
    inkBox = wallStrip(P, 0.001, 1, true, new THREE.MeshBasicMaterial({ color: 0x5f98a6, transparent: true, opacity: 0.12, depthWrite: false })); inkBox.renderOrder = 4;
  }

  /** 공기가 올라오는 자리 [x, z] · 물방울이 퍼지는 폭 */
  let air = [[-0.165, -0.1]], airR = 0.012, glow = null, /** 보관 수조 칸막이 그림 · 들린 몫(0 끼움 ~ 1 뺌) */ divider = null;
  if (tank) glassTank();
  else if (kind === 'bakkan') {
    // 방파제 상판
    const c = cv(64, 64), x = c.getContext('2d');
    for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const n = noise(i, j), b = noise(i >> 3, j >> 3); const v = 150 + (n > 0.82 ? 14 : n < 0.14 ? -16 : 0) + (b > 0.6 ? 6 : 0); x.fillStyle = `rgb(${v},${v - 1},${v - 8})`; x.fillRect(i, j, 1, 1); }
    const t = near(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 8);
    add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshLambertMaterial({ map: t })), 0, -0.016, 0).rotation.x = -Math.PI / 2;
    const P = roundRect(0.215, 0.14, 0.04), Po = roundRect(0.223, 0.148, 0.046), Pr = roundRect(0.232, 0.157, 0.05), top = 0.28;
    // 그늘
    const sh = flat(Pr.map(([a, b]) => [a * 1.05 - 0.02, b * 1.08 - 0.03]), -0.0155, new THREE.MeshBasicMaterial({ color: 0x20241f, transparent: true, opacity: 0.34 })); sh.renderOrder = 1;
    flat(P, 0, solid(0x93a6aa));
    wallStrip(P, 0, top, false, solid(0xb4c2c5));
    frontWall = wallStrip(Po, -0.012, top, true, new THREE.MeshLambertMaterial({ color: 0xf2f5f5, transparent: true, opacity: 0.16, depthWrite: false })); frontWall.renderOrder = 6;
    wallStrip(Po, -0.012, 0.02, true, solid(0x24272a));   // 바닥 테
    // 윗테(검은 지퍼 테) — 토막마다 따로 두어, 보는 쪽 앞 테만 비치게 한다(속을 가리지 않게)
    const rim = solid(0x25282b), ghost = new THREE.MeshLambertMaterial({ color: 0x25282b, transparent: true, opacity: 0.22, depthWrite: false });
    const y0 = top - 0.012, y1 = top + 0.006;
    P.forEach((a, i) => {
      const n = (i + 1) % P.length, b = P[n], A = Pr[i], B = Pr[n], v = [], quad = (...q) => { for (const k of [0, 1, 2, 0, 2, 3]) v.push(...q[k]); };
      quad([a[0], y1, a[1]], [A[0], y1, A[1]], [B[0], y1, B[1]], [b[0], y1, b[1]]); quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]); quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); const mat = rim.clone(); mat.side = THREE.DoubleSide; const gm = ghost.clone(); gm.side = THREE.DoubleSide;
      const m = new THREE.Mesh(g, mat); m.userData = { solid: mat, ghost: gm, x: (A[0] + B[0]) / 2, z: (A[1] + B[1]) / 2 }; m.renderOrder = 7; world.add(m); rimFade.push(m);
    });
    // 뒤로 젖힌 뚜껑
    const lid = new THREE.Group(); lid.position.set(0, top + 0.006, -0.155); world.add(lid);
    const lm = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.014, 0.3), solid(0xaab4b6)); lm.position.set(0, 0, -0.15); lid.add(lm);
    const le = new THREE.Mesh(new THREE.BoxGeometry(0.456, 0.009, 0.312), rim); le.position.set(0, 0, -0.152); lid.add(le);
    lid.userData.open = -0.5; lid.rotation.x = lid.userData.open; world.userData.lid = lid;
    // 기포기 — 테에 건 상자 · 호스 · 돌
    const ag = new THREE.Group(); world.add(ag); world.userData.air = ag;
    const bx = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.032), solid(0x2f6fa6)); add(bx, -0.12, top - 0.02, -0.165, ag);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.006), solid(0xe8c040)), -0.12, top, -0.147, ag);
    const hose = solid(0xdfe8ea); rod([-0.12, top + 0.012, -0.15], [-0.15, top + 0.01, -0.118], 0.003, hose, ag); rod([-0.15, top + 0.01, -0.118], [-0.165, 0.016, -0.105], 0.003, hose, ag);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.016, 0.016), solid(0x7a8a90)), -0.165, 0.008, -0.1, ag);
    // 물
    surface = flat(P, SP.waterY, new THREE.MeshBasicMaterial({ map: surfW.tex, transparent: true, depthWrite: false })); surface.renderOrder = 5;
    caustic = flat(P, 0.0012, new THREE.MeshBasicMaterial({ map: floorW.tex, transparent: true, depthWrite: false, opacity: 0.5 })); caustic.renderOrder = 1;
    inkBox = wallStrip(P, 0.001, 1, true, new THREE.MeshBasicMaterial({ color: 0x5f98a6, transparent: true, opacity: 0.12, depthWrite: false })); inkBox.renderOrder = 4;
  } else {
    const backdrop = kit.backdrop(); world.userData.bg = backdrop;
    /** 위에 보이는 물낯과 하늘 */
    const seaTop = () => { const t = kit.seaTop(surfW); surface = t.surface; world.userData.sky = t.sky; };
    /** 모래 바닥과 돌 */
    const seabed = () => { caustic = kit.seabed(floorW); };
    /** 방파제 옆벽 — 뒤에 선 콘크리트. 물낯 둘레는 따개비 · 아래는 해조(뒤에서 보면 비친다) */
    const quay = () => {
      const qw = 128, qh = 96, c2 = cv(qw, qh), y = c2.getContext('2d');
      for (let i = 0; i < qw; i++) for (let j = 0; j < qh; j++) { const n = noise(i, j), b = noise(i >> 3, j >> 3), joint = i % 64 < 1 || j % 48 < 1; let r = 120, g = 134, bl = 130; const v = (n > 0.85 ? 12 : n < 0.15 ? -12 : 0) + (b > 0.6 ? 6 : 0) - (joint ? 34 : 0) - j * 0.35; if (j > 16 && noise(i >> 1, (j >> 1) + 9) > 0.8 - j * 0.002) { r = 62; g = 96; bl = 72; } else if (j < 22 && noise(i >> 1, (j >> 1) + 77) > 0.82) { r = 176; g = 182; bl = 168; } y.fillStyle = `rgb(${r + v},${g + v},${bl + v})`; y.fillRect(i, j, 1, 1); }
      const t2 = near(new THREE.CanvasTexture(c2)); t2.wrapS = THREE.RepeatWrapping; t2.repeat.set(2, 1);
      world.userData.wall = add(new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.9), new THREE.MeshLambertMaterial({ map: t2 })), 0, 0.22, WALL_Z);
    };
    /** 갯바위 비탈 — 통발 등에 닿게 쌓인 바위 */
    const rocks = () => {
      const g = new THREE.Group(); world.add(g); world.userData.wall = g;
      for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) {
        const q = i * 7 + j, r = 0.21 + noise(q, 31) * 0.12, y = -0.5 + j * 0.27 + noise(q, 33) * 0.1, m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), solid([0x5a6660, 0x68726a, 0x4a5854, 0x55705c][Math.floor(noise(q, 34) * 4)]));
        m.position.set(-1.65 + i * 0.3 + noise(q, 32) * 0.12, y, WALL_Z - r * 0.85 - Math.max(0, y) * 0.12); m.rotation.set(q, q * 2, q * 3); g.add(m);
      }
      g.position.z = 0; g.userData.z0 = 0;
    };
    /** 뗏목 · 부잔교 — 물낯에 뜬 상판과 뜸통. 밑은 비어 있다 */
    const raft = () => {
      const g = new THREE.Group(); world.add(g); world.userData.raft = g;
      const wood = [0x6e5a40, 0x7c6648, 0x665338];
      for (let q = 0; q < 9; q++) add(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.07, 1.5), solid(wood[q % 3])), -1.24 + q * 0.31, 0.16, -0.79, g);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.09, 0.09), solid(0x4c3d2a)), 0, 0.09, -0.09, g);
      for (let q = 0; q < 5; q++) { const m = add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.46, 12), solid(0x2c6aa0)), -1.12 + q * 0.56, 0, -0.62, g); m.rotation.z = Math.PI / 2; const e = add(new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.01, 4, 14), solid(0x1d4a72)), -1.12 + q * 0.56, 0, -0.62, g); e.rotation.y = Math.PI / 2; }
    };
    if (kind === 'net' && form === 'float') {
      // 뜸 달린 살림망 — 파란 테 셋 · 청록 그물 · 맨 윗테에 노란 뜸 · 위는 졸라맨 고깔(사용자 사진)
      const R = 0.2, H0 = FLOAT_H, ring = solid(0x2a4fae), net = grid('#1f9c86', 4), netB = grid('#3fc4aa', 4); net.repeat.set(6, 3); netB.repeat.set(6, 3);
      add(new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.06, H0, 20, 1, true), new THREE.MeshLambertMaterial({ map: netB, transparent: true, alphaTest: 0.4, side: THREE.BackSide })), 0, H0 / 2, 0);
      netFront = add(new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.06, H0, 20, 1, true), new THREE.MeshLambertMaterial({ map: net, transparent: true, opacity: 0.45, side: THREE.FrontSide, depthWrite: false })), 0, H0 / 2, 0); netFront.renderOrder = 6;
      const base = add(new THREE.Mesh(new THREE.CircleGeometry(R * 1.06, 20), new THREE.MeshLambertMaterial({ map: grid('#2fae97', 3), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })), 0, 0.002, 0); base.rotation.x = -Math.PI / 2; base.material.map.repeat.set(3, 3);
      for (const [y, k] of [[0.004, 1.06], [H0 * 0.52, 1.03], [H0, 1]]) { const r = add(new THREE.Mesh(new THREE.TorusGeometry(R * k + 0.002, 0.0055, 4, 26), ring), 0, y, 0); r.rotation.x = Math.PI / 2; }
      const buoy = solid(0xf2c21a), bead = (x, y, z, ry, k = 1) => { const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.026 * k, 8, 6), buoy), x, y, z); m.scale.set(1.75, 1, 1); m.rotation.y = ry; return m; };
      for (let q = 0; q < 12; q++) { const a = q / 12 * TAU; bead(Math.cos(a) * (R + 0.012), H0 + 0.012, Math.sin(a) * (R + 0.012), Math.PI / 2 - a); }
      const cm = grid('#2fae97', 4); cm.repeat.set(6, 2); const cone = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, R, 0.2, 18, 1, true), new THREE.MeshLambertMaterial({ map: cm, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })), 0, H0 + 0.1, 0); cone.renderOrder = 6;
      const top = bead(0, H0 + 0.225, 0, 0, 0.9); top.rotation.z = Math.PI / 2;
      const cord = solid(0xeef2f0), rope = solid(0xf09a24); rod([0, H0 + 0.24, 0], [-0.1, H0 + 0.34, -0.06], 0.004, cord); rod([-0.1, H0 + 0.34, -0.06], [-0.3, H0 + 0.7, -0.5], 0.005, rope);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.028, 0.06), solid(0x6a7074)), 0, -0.018, 0);
      seaTop();
    } else if (upright) {
      // 세워 매단 통발 — 두 입구를 끈으로 졸라매고, 윗테 세 곳에 줄을 걸어 위로 묶는다
      const R = 0.2, rm = solid(0xa8c0b0), net = grid('#3c6a58', 4), netB = grid('#5c9480', 4); net.repeat.set(6, 3); netB.repeat.set(6, 3);
      add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, TRAP_H, 18, 1, true), new THREE.MeshLambertMaterial({ map: netB, transparent: true, alphaTest: 0.4, side: THREE.BackSide })), 0, TRAP_H / 2, 0);
      netFront = add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, TRAP_H, 18, 1, true), new THREE.MeshLambertMaterial({ map: net, transparent: true, opacity: 0.4, side: THREE.FrontSide, depthWrite: false })), 0, TRAP_H / 2, 0); netFront.renderOrder = 6;
      const knot = solid(0xe6dcc0);
      for (const y of [0.002, TRAP_H]) {
        const em = grid('#8cc8b0', 4); em.repeat.set(3, 3); const e = add(new THREE.Mesh(new THREE.CircleGeometry(R, 18), new THREE.MeshLambertMaterial({ map: em, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })), 0, y, 0); e.rotation.x = -Math.PI / 2;
        for (let q = 0; q < 8; q++) { const a = q / 8 * TAU; rod([Math.cos(a) * R * 0.45, y, Math.sin(a) * R * 0.45], [0, y + 0.004, 0], 0.0022, rm); }   // 졸라맨 주름
        add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.03), knot), 0, y + 0.004, 0);
      }
      for (const y of [0, TRAP_H / 2, TRAP_H]) { const r = add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.007, 4, 20), rm), 0, y, 0); r.rotation.x = Math.PI / 2; }
      for (let q = 0; q < 3; q++) { const a = q * TAU / 3 + 0.5; rod([Math.cos(a) * R, 0, Math.sin(a) * R], [Math.cos(a) * R, TRAP_H, Math.sin(a) * R], 0.005, rm); }
      const rope = solid(0xd8b448); for (let q = 0; q < 3; q++) { const a = q * TAU / 3 + 0.5; rod([Math.cos(a) * R, TRAP_H, Math.sin(a) * R], [0, TRAP_H + 0.2, 0], 0.004, rope); } rod([0, TRAP_H + 0.2, 0], form === 'raft' ? [0, 1.08, -0.02] : [0, 2, WALL_Z + 0.02], 0.005, rope);
      for (const a of [0.6, 0.6 + Math.PI]) add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.035), solid(0x8a8f92)), Math.cos(a) * 0.15, -0.018, Math.sin(a) * 0.15);
      if (form === 'stand') seabed();
      if (form === 'rock') rocks(); else if (form === 'raft') raft(); else quay();
      seaTop();
    } else if (kind === 'net') {
      const R = 0.2, top = 0.95, rings = [0.012, 0.25, 0.48, 0.71, top], rm = solid(0x2c3338);
      const net = grid('#30484a', 4), netB = grid('#4b6f70', 4); net.repeat.set(6, 4.5); netB.repeat.set(6, 4.5);
      add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, top, 20, 1, true), new THREE.MeshLambertMaterial({ map: netB, transparent: true, alphaTest: 0.4, side: THREE.BackSide })), 0, top / 2, 0);
      netFront = add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, top, 20, 1, true), new THREE.MeshLambertMaterial({ map: net, transparent: true, opacity: 0.3, side: THREE.FrontSide, depthWrite: false })), 0, top / 2, 0); netFront.renderOrder = 6;
      const base = add(new THREE.Mesh(new THREE.CircleGeometry(R, 20), new THREE.MeshLambertMaterial({ map: grid('#3a5a5c', 3), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })), 0, 0.002, 0); base.rotation.x = -Math.PI / 2; base.material.map.repeat.set(3, 3);
      for (const y of rings) { const r = add(new THREE.Mesh(new THREE.TorusGeometry(R + 0.002, 0.005, 4, 24), rm), 0, y, 0); r.rotation.x = Math.PI / 2; }
      add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.05), solid(0x8a8f92)), 0, -0.02, 0);   // 밑추
      const rope = solid(0xd8b448); for (let q = 0; q < 3; q++) { const a = q * TAU / 3 + 0.4; rod([Math.cos(a) * R, top, Math.sin(a) * R], [0, top + 0.2, 0], 0.0035, rope); } rod([0, top + 0.2, 0], [-0.25, top + 0.75, -0.3], 0.005, rope);
      seaTop();
    } else {
      const L = 0.6, R = 0.2; seabed();
      const net = grid('#3c6a58', 4), netB = grid('#5c9480', 4); net.repeat.set(6, 3); netB.repeat.set(6, 3);
      const tube = (map, side, o) => { const m = add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 18, 1, true), new THREE.MeshLambertMaterial({ map, transparent: true, side, ...o })), 0, R, 0); m.rotation.z = Math.PI / 2; return m; };
      tube(netB, THREE.BackSide, { alphaTest: 0.4 }); netFront = tube(net, THREE.FrontSide, { opacity: 0.4, depthWrite: false }); netFront.renderOrder = 6;
      const rm = solid(0xa8c0b0), cm = grid('#8cc8b0', 4); cm.repeat.set(4, 1);
      for (const s of [-1, 1]) {
        for (const xx of s < 0 ? [-L / 2, 0] : [L / 2]) { const r = add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.007, 4, 20), rm), xx, R, 0); r.rotation.y = Math.PI / 2; }
        const cone = add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.94, 0.065, L * 0.22, 16, 1, true), new THREE.MeshLambertMaterial({ map: cm, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })), s * (L / 2 - L * 0.11), R, 0); cone.rotation.z = -s * Math.PI / 2;
        const r2 = add(new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.0045, 4, 14), rm), s * (L / 2 - L * 0.22), R, 0); r2.rotation.y = Math.PI / 2;
      }
      for (const a of [-0.7, 0.7]) rod([-L / 2, R + Math.cos(a) * R, Math.sin(a) * R], [L / 2, R + Math.cos(a) * R, Math.sin(a) * R], 0.005, rm);
      const rope = solid(0xd8b448); rod([-L / 2, 2 * R, 0], [-0.1, 0.62, 0], 0.004, rope); rod([L / 2, 2 * R, 0], [-0.1, 0.62, 0], 0.004, rope); rod([-0.1, 0.62, 0], [-0.4, 1.6, -0.3], 0.005, rope);
      for (const z of [-0.12, 0.12]) add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.035), solid(0x8a8f92)), 0, 0.006, z * 1.5);
    }
  }
  // 410(5) 물살에 기우는 것(혼자 매달리거나 떠 있는 그릇)만 world로 기울이고, 바다 배경 · 물낯 · 뗏목은 그대로 둔다
  const sways = !bare && (form === 'raft' || form === 'float');
  if (sways) { const still = new THREE.Group(); scene.add(still); for (const o of [world.userData.bg, world.userData.sky, world.userData.raft, surface, caustic]) if (o) still.add(o); }
  if (bare) { scene.background = scene.fog = null; renderer.setClearColor(0, 0); for (const m of world.children) if (m.geometry?.parameters?.width >= 2 || m === world.userData.bg || m === world.userData.sky) m.visible = false; }
  // 떠다니는 티(물속) · 먹물 알갱이
  const motes = sea && !bare ? kit.motes(46, rng) : null;
  const NB = tank ? 60 : 26; bubbleG = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.85 }), NB); bubbleG.renderOrder = 4; world.add(bubbleG);
  for (let i = 0; i < NB; i++) bubbles.push({ y: rng(), p: rng() * TAU, s: 0.0035 + rng() * 0.0045, v: 0.13 + rng() * 0.09 });
  const inkN = 150, inkG = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: 0x141012, transparent: true, opacity: 0.85 }), inkN); inkG.renderOrder = 4; inkG.count = 0; world.add(inkG);
  const inkP = []; const Mx = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), nrm = { x: 0, y: 0, z: 0 };

  // ── 생물 ──
  /** @type {Map<string, any>} */
  const crit = new Map();
  const dieBody = (c) => { c.root.traverse((m) => { if (m.isInstancedMesh) m.material.color.setRGB(0.78, 0.8, 0.8); }); };
  /** 쓸린 자리 — 비늘이 벗겨진 칸을 붉은 살빛으로(많이 쓸릴수록 넓게) */
  const RAW = [0xd8907c, 0xc86a5a, 0xe8c0b0].map((h) => new THREE.Color(h));
  function scrape(c, skin) {
    const lv = Math.floor(clamp((92 - skin) / 92, 0, 1) * 8); if (lv === c.scrapeLv) return; c.scrapeLv = lv;
    const col = new THREE.Color();
    c.root.traverse((m) => { if (!m.isInstancedMesh || !m.userData.cells) return; m.userData.cells.forEach(([i, j, k, hex], n) => { const a = noise(i >> 2, (j >> 2) + (k > 0 ? 40 : 0)) + noise(i, j + k * 0.3) * 0.12; m.setColorAt(n, a < lv * 0.045 ? RAW[(i + j) % 3 < 0 ? 0 : (i + j) % 3] : col.setHex(hex)); }); m.instanceColor.needsUpdate = true; });
  }
  for (const pen of halves ? [whole, ...halves] : [whole]) pen.swim = createSwimBodies({ THREE, SP: pen.SP, rng, bodies: pen.crit, trough: lying, roof: upright ? TRAP_H : 9, floorAt: (x, z) => floorAt(x, z), onDie: dieBody,
    ground: function* (me) { for (const o of pen.crit.values()) if (o !== me && o.r && !o.f.eaten) yield { x: o.node.position.x, z: o.node.position.z, r: o.r }; },
    ceil: () => Math.min(SP.waterY, lying ? 0.36 : upright ? TRAP_H - 0.02 : 9) });
  function addCreature(f, spec) {
    const vox = factory.build({ id: spec.id, isFish: spec.isFish, sizeCm: f.cm, sex: spec.sex, artKey: spec.art, stain: spec.stain, stepHz: 0 });
    if (!vox) return;
    const node = new THREE.Group(); node.rotation.order = 'YXZ'; node.add(vox.root); world.add(node);
    const pen = penOf(f), { freeSpot } = pen.swim;
    const c = { f, pen, T: traitsOf(f.id), vox, root: vox.root, node, kind: f.kind, t: rng() * 20, dist: 0, h: rng() * TAU, v: 0, timer: 0, startle: 0, scrapeLv: 0, len: f.cm / 100 };
    if (c.kind === 'fish' || c.kind === 'cuttle') pen.swim.init(c, spec.flat);
    if (c.kind === 'fish') { const y = c.bottom ? 0.004 : c.hd + rng() * Math.max(0.02, (lying ? 0.3 : upright ? TRAP_H : SP.waterY) - c.hd * 2); const [x, z] = c.bottom ? roomy(pen, c.r) : freeSpot(c.ht * 2, Math.max(0.03, y)); node.position.set(x, clamp(y, 0, SP.waterY - c.hd), z); }
    else if (c.kind === 'cuttle') { node.position.set(...freeSpot(0.06, 0.08).flatMap((q, i) => (i ? [0.09, q] : [q]))); }
    else if (c.kind === 'eel') initEel(c);
    else { const r = c.kind === 'crab' ? f.cm * 0.0068 : c.kind === 'octopus' ? f.cm * 0.006 : f.cm * 0.005; c.r = r; const [x, z] = roomy(pen, r); node.position.set(x, floorAt(x, z), z); try { if (c.kind !== 'snail') c.rig = makeColliderRig(THREE, vox, { stateful: vox.armRoots != null }); } catch { c.rig = null; } }
    crit.set(f.uid, c); pen.crit.set(f.uid, c); tickOne(c, 1 / HZ, {}); return c;
  }
  const floorAt = (x, z) => (lying ? Math.max(0.006, 0.2 - Math.sqrt(Math.max(0, 0.194 ** 2 - z * z))) : 0.001);

  // ── 바닥을 걷는 것 ──
  /** 빨판이 붙을 자리는 통 안쪽 면까지만(세상 자리) — 넘기지 않으면 문어가 벽 너머를 짚어 팔이 통을 뚫었다 */
  function inside(w, SP) {
    const l = world.worldToLocal(w.clone());
    for (let q = 0; q < 2; q++) { const d = SP.sdf(l.x, l.y, l.z) - 0.012; if (d >= 0) break; SP.normal(l.x, l.y, l.z, false, nrm); l.x -= nrm.x * d; l.y -= nrm.y * d; l.z -= nrm.z * d; }
    return world.localToWorld(l);
  }
  /** 몸 반지름 r이 벽에 닿지 않는지 재는 높이 — sdf는 바닥까지의 거리도 함께 보아 그 높이를 넘지 못한다. 5cm에서 재던 때는 다리폭이 그보다 넓은 게가 한 걸음도 못 갔다 */
  const wallY = (r) => Math.max(0.05, r + 0.012);
  /** 걷는 버릇 — any 몸을 돌리지 않고 아무 쪽으로나 간다(게 · 문어 — 문어도 몸통 방향과 상관없이 기어간다) · side 옆걸음(몸 앞과 가는 쪽의 각) · turn 몸 돌리는 빠르기(rad/s) · slack 돌리지 않고 가는 비스듬한 각 · rest 쉬는 초 [가장 짧게, 더] */
  const CRAWL = {
    crab: { any: true, side: Math.PI / 2, turn: 0.9, slack: 0.45, rest: [2, 5] }, octopus: { any: true, side: 0, turn: 0.7, slack: 0.9, rest: [3, 7] },
    snail: { side: 0, turn: 0.3, slack: 0, rest: [3, 9] }, other: { side: 0, turn: 0.8, slack: 0, rest: [2, 6] },
  };
  /** 쉬거나(rest) 새 갈 곳을 고른다 — 비어 있는 자리 가운데 먼 쪽으로. 갈 데가 없으면 그대로 쉰다 */
  function restOrGo(c, rest, vigor) {
    const p = c.node.position, R = (CRAWL[c.kind] ?? CRAWL.other).rest;
    c.goal = null; c.timer = R[0] + rng() * R[1];
    if ((rest && c.startle <= 0.3) || vigor <= 15) return;
    let far = Math.max(0.03, c.r * 0.5);
    for (let q = 0; q < 8; q++) {
      const [x, z] = c.pen.swim.freeSpot(c.r, wallY(c.r)), d = Math.hypot(x - p.x, z - p.z);
      if (d < far || (lying && Math.abs(z) > 0.07) || eelGap(c.pen, x, z) < c.r) continue;
      if ([...c.pen.crit.values()].some((o) => o !== c && o.r && !o.f.eaten && Math.hypot(o.node.position.x - x, o.node.position.z - z) < (c.r + o.r) * 0.9)) continue;
      far = d; c.goal = [x, z];
    }
    if (c.goal) c.timer = 14;   // 이만큼 걸어도 못 가면 그만둔다
  }
  function crawlStep(c, dt, S) {
    const { SP, crit } = c.pen, f = c.f, p = c.node.position, oct = c.kind === 'octopus', snail = c.kind === 'snail';
    if (f.dead) { if (!c.deadT) { c.deadT = 1; dieBody(c); if (f.eaten && c.rig) c.rig.limbs.forEach((R, i) => { if (i % 2 || i > 5) R.joints[0].visible = false; }); } return; }
    c.startle = Math.max(0, c.startle - dt); c.timer -= dt;
    // 410(5) 갈 곳을 정하고 걸어간다 — 몸은 걷는 동안에만, 갈 쪽으로만 돈다. 옛 걸음은 쉬는 동안에도 새 방향으로 몸을 돌리고 막힐 때마다 같은 쪽으로 돌아, 게가 제자리에서 빙글빙글 돌았다
    const prey = !oct || f.fed > 0 ? null : [...crit.values()].find((o) => o.kind === 'crab' && !o.f.eaten);
    if (prey) c.goal = [prey.node.position.x, prey.node.position.z];
    else if (c.goal ? c.timer <= 0 : c.timer <= 0 || (c.startle > 0.3 && !c.shy)) restOrGo(c, !!c.goal, f.vigor);
    c.shy = c.startle > 0.3;   // 한 번 놀라면 한 번 달아난다
    const M = CRAWL[c.kind] ?? CRAWL.other, gx = (c.goal?.[0] ?? p.x) - p.x, gz = (c.goal?.[1] ?? p.z) - p.z, left = Math.hypot(gx, gz);
    let sp = 0;
    if (c.goal && left < (prey ? 0.05 : 0.012)) { if (!prey) restOrGo(c, true, f.vigor); }
    else if (c.goal) {
      const want = c.steer ? c.tr : Math.atan2(gx, gz); c.steer = Math.max(0, (c.steer ?? 0) - dt);
      // 게는 왼쪽 · 오른쪽 어느 쪽으로도 걷는다 — 덜 돌아도 되는 쪽을 앞세우고, 조금 비스듬한 길은 몸을 돌리지 않고 간다(M.slack)
      let e = wrap(want + M.side - c.h); if (M.side && Math.abs(e) > Math.PI / 2) e = wrap(e + Math.PI);
      c.h += clamp(Math.sign(e) * Math.max(0, Math.abs(e) - M.slack), -M.turn * dt, M.turn * dt);
      c.tr = M.any ? want : c.h; sp = Math.max(0.45, Math.cos(e));   // 앞으로만 가는 것은 돌면서 호를 그린다
    }
    const vmax = (snail ? 0.004 : (c.vox.walkV || 0) * 0.01 * (oct ? 0.5 : 0.55)) * (c.startle > 0.1 ? 1.8 : 1) * clamp(f.vigor / 60, 0.3, 1);
    c.v += (sp * vmax - c.v) * (1 - Math.exp(-dt * 5));
    c.tr ??= c.h;
    const m = c.r * (oct ? 0.9 : 1), wy = wallY(m), free = (a) => {
      const nx = p.x + Math.sin(a) * c.v * dt, nz = p.z + Math.cos(a) * c.v * dt, sd = SP.sdf(nx, wy, nz);
      if (!(sd > m || sd > SP.sdf(p.x, wy, p.z)) || (lying && Math.abs(nz) > 0.09 && Math.abs(nz) > Math.abs(p.z))) return null;
      for (const o of crit.values()) if (o !== c && o.r && o !== prey && !o.f.eaten) { const q = o.node.position, dn = Math.hypot(q.x - nx, q.z - nz); if (dn < (c.r + o.r) * 0.9 && dn < Math.hypot(q.x - p.x, q.z - p.z)) return null; }
      const g1 = eelGap(c.pen, nx, nz); return g1 < c.r + 0.015 && g1 < eelGap(c.pen, p.x, p.z) ? null : [nx, nz];
    };
    if (c.v > 1e-4) {
      let to = free(c.tr);
      // 막히면 비켜 돌아간다(게는 몸을 돌리지 않고 옆으로 비킨다) · 비킬 데도 없으면 쉰다
      if (!to && M.any) for (const a of [0.7, -0.7, 1.4, -1.4]) { const q = free(c.tr + a * (c.bias ??= rng() < 0.5 ? 1 : -1)); if (q) { to = q; c.tr += a * c.bias; c.steer = 0.4; break; } }
      if (to) { c.dist += Math.hypot(to[0] - p.x, to[1] - p.z) * 100; p.x = to[0]; p.z = to[1]; c.stuck = 0; }
      else { c.v = 0; if (!prey && (c.stuck = (c.stuck ?? 0) + dt) > 0.4) { c.stuck = 0; c.bias = -(c.bias ?? 1); restOrGo(c, true, f.vigor); } }
    }
    p.y = floorAt(p.x, p.z); c.node.rotation.set(0, c.h, 0);
    c.rig?.undo();
    const walking = c.v > 0.002;
    c.vox.anim(c.t, { walk: walking ? 1 : 0, swim: 0, startle: clamp(c.startle, 0, 1), water: 1, dist: c.dist, heading: c.h, floorY: p.y, grip: oct && !walking, coil: oct ? 0.5 : 0, surface: oct ? (w) => inside(w, SP) : undefined }, dt);
    if (c.rig) c.rig.solveLimbs(SP, world, false, null, oct ? 8 : 2, oct ? 0 : 0.35);   // 문어 팔은 늦추지 않는다 — 늦춘 몫만큼 벽 밖에 남았다
    if (oct) for (let k = 0; k < 2 && c.rig?.bodyPush(SP, world, false, nrm); k++) { p.x += clamp(nrm.x, -0.01, 0.01); p.z += clamp(nrm.z, -0.01, 0.01); c.node.updateMatrixWorld(true); }   // 뒤로 길게 뻗은 몸통이 벽에 박히지 않게
  }
  function eatStep(c) {   // 먹힌 게 — 문어 몸 밑에 깔렸다가 빈 껍데기만 남는다
    const by = crit.get(c.f.by); if (by && by.f.fed > 0) { c.node.position.x += (by.node.position.x - c.node.position.x) * 0.3; c.node.position.z += (by.node.position.z - c.node.position.z) * 0.3; }
  }

  // ── 장어 — 바닥 가까이 벽을 따라 돈다. 머리가 낸 길을 몸이 밟는다 ──
  function eelPath(s, pen) { const at = eelLoop(s, pen); at[0] += pen.SP.midX; return at; }
  function eelLoop(s, pen) {
    if (kind === 'net' || upright) { const r = 0.135; return [Math.sin(s / r) * r, Math.cos(s / r) * r]; }
    const [a, b] = tank ? [pen.SP.box[0] - 0.059, 0.34] : kind === 'trap' ? [0.15, 0.055] : [0.168, 0.093], rc = Math.min(b, tank ? 0.14 : 0.075), sx = 2 * (a - rc), sz = 2 * (b - rc), arc = Math.PI / 2 * rc, per = 2 * sx + 2 * sz + 4 * arc; let q = ((s % per) + per) % per;
    const seg = [[sx, (u) => [-(a - rc) + u, b]], [arc, (u) => [a - rc + Math.sin(u / rc) * rc, b - rc + Math.cos(u / rc) * rc]], [sz, (u) => [a, b - rc - u]], [arc, (u) => [a - rc + Math.cos(u / rc) * rc, -(b - rc) - Math.sin(u / rc) * rc]], [sx, (u) => [a - rc - u, -b]], [arc, (u) => [-(a - rc) - Math.sin(u / rc) * rc, -(b - rc) - Math.cos(u / rc) * rc]], [sz, (u) => [-a, -(b - rc) + u]], [arc, (u) => [-(a - rc) - Math.cos(u / rc) * rc, b - rc + Math.sin(u / rc) * rc]]];
    for (const [l, fn] of seg) { if (q <= l) return fn(q); q -= l; } return seg[0][1](0);
  }
  function eelPut(c, dt, m) {
    const tk = c.vox.track, hz = tk.headZ * 0.01, r = tk.r * 0.01, A = eelPath(c.s, c.pen), B = eelPath(c.s + 0.004, c.pen); c.h = Math.atan2(B[0] - A[0], B[1] - A[1]);
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0, track: true, dist: c.dist, heading: c.h, ...m }, dt);
    c.node.position.set(A[0] - Math.sin(c.h) * hz, floorAt(A[0], A[1]) + r * 0.35, A[1] - Math.cos(c.h) * hz); c.node.rotation.set(0, c.h, 0);
  }
  /** 바닥에서 가장 넉넉한 자리(장어 · 넙치 · 다른 바닥 것에서 먼 곳) */
  function roomy(pen, r) { let best = [pen.SP.midX, 0], bd = -9; for (let q = 0; q < 120; q++) { const [x, z] = pen.swim.freeSpot(r + 0.01, wallY(r + 0.01)); if (lying && Math.abs(z) > 0.07) continue; let d = eelGap(pen, x, z) - r; for (const o of pen.crit.values()) if (o.r) d = Math.min(d, Math.hypot(o.node.position.x - x, o.node.position.z - z) - o.r - r); if (d > bd) { bd = d; best = [x, z]; } if (d > 0.03) break; } return best; }
  /** 장어가 누운 자리에서 떨어진 거리 */
  const eelGap = (pen, x, z) => { let d = 9; for (const e of pen.crit.values()) if (e.kind === 'eel') for (let q = 0; q <= e.len + 0.02; q += 0.02) { const [a, b] = eelPath(e.s - q, pen); d = Math.min(d, Math.hypot(a - x, b - z)); } return d; };
  function initEel(c) { eelLay(c, rng() * 3); }
  function eelLay(c, s) { c.s = s; for (let q = 0; q < c.vox.track.len; q += 0.6) { c.s += 0.006; c.dist += 0.6; eelPut(c, 1 / 60, {}); } }
  function eelStep(c, dt) {
    if (c.f.dead) { if (!c.deadT) { c.deadT = 1; dieBody(c); } return; }
    c.startle = Math.max(0, c.startle - dt); c.timer -= dt; if (c.timer <= 0) { c.timer = 2 + rng() * 5; c.go = rng() < 0.55 ? 1 : 0; }
    const v = ((c.go ? 0.05 : 0) + c.startle * 0.2) * clamp(c.f.vigor / 60, 0.25, 1) * ([...c.pen.crit.values()].some((o) => { const [x, z] = eelPath(c.s + 0.045, c.pen); return o.r && !o.f.eaten && Math.hypot(o.node.position.x - x, o.node.position.z - z) < o.r + 0.02; }) ? 0 : 1); c.v += (v - c.v) * (1 - Math.exp(-dt * 3));
    c.s += c.v * dt; c.dist += c.v * dt * 100; eelPut(c, dt, { walk: c.v > 0.004 ? 1 : 0, startle: c.startle * (lying ? 0.15 : 0.5) });
  }
  /** 칸막이를 빼거나 끼운다 — 고기는 있던 자리에서 이어 헤엄치고, 건너편으로 갈 것 · 장어 · 새 물에 몸이 걸린 것만 자리를 새로 잡는다 */
  function setDivider(on) {
    if (!halves || on === (pens === halves)) return;
    if (held) putBack();
    pens = on ? halves : [whole];
    for (const pen of [whole, ...halves]) pen.crit.clear();
    for (const c of crit.values()) {
      const pen = c.pen = penOf(c.f), p = c.node.position; pen.crit.set(c.f.uid, c); c.wp = null; c.goal = null; c.timer = 0;
      if (c.kind === 'eel') { let best = 0, bd = 9; const [x, z] = [p.x, p.z]; for (let q = 0; q < 5; q += 0.05) { const [a, b] = eelPath(q, pen), d = Math.hypot(a - x, b - z); if (d < bd) { bd = d; best = q; } } eelLay(c, best); continue; }
      if (pen.SP.sdf(p.x, Math.max(0.05, p.y), p.z) > (c.r ?? c.ht ?? 0.02)) continue;
      const swims = c.kind === 'fish' || c.kind === 'cuttle', [x, z] = swims && !c.bottom ? pen.swim.freeSpot(c.ht * 2, Math.max(0.05, p.y)) : roomy(pen, c.r);
      p.x = x; p.z = z; if (c.pts) c.pts = []; if (!swims) p.y = floorAt(x, z);
    }
  }
  function tickOne(c, dt, S) {
    c.t += dt; if (c.hold) return;
    if (c.kind === 'fish' || c.kind === 'cuttle') c.pen.swim.step(c, dt, S); else if (c.kind === 'eel') eelStep(c, dt); else { crawlStep(c, dt, S); if (c.f.eaten) eatStep(c); }
    if (c.f.skin != null && !c.T.shell && c.kind !== 'cuttle' && c.kind !== 'octopus') scrape(c, c.f.skin);
  }

  // ── 카메라 ──
  const VIEW = { tank: { yaw: 0.12, pitch: 0.2, d: 2.5, at: [0, 0.3, 0], p0: 0.02, p1: 1.1 }, bakkan: { yaw: 0.38, pitch: 0.95, d: 1.0, at: [0, 0.09, 0], p0: 0.35, p1: 1.4 }, net: { yaw: 0.5, pitch: 0.1, d: 1.85, at: [0, 0.44, 0], p0: 0.02, p1: 0.5 }, trap: { yaw: 0.35, pitch: 0.42, d: 1.32, at: [0, 0.19, 0], p0: 0.08, p1: 1.2 },
    float: { yaw: 0.45, pitch: 0.12, d: 1.62, at: [0, 0.36, 0], p0: 0.02, p1: 0.9 }, hang: { yaw: 0.62, pitch: 0.13, d: 1.95, at: [0, 0.42, 0], p0: 0.02, p1: 0.6 }, rock: { yaw: 0.55, pitch: 0.13, d: 1.95, at: [0, 0.42, 0], p0: 0.02, p1: 0.6 }, raft: { yaw: 0.5, pitch: 0.05, d: 2.1, at: [0, 0.52, 0], p0: 0.02, p1: 0.3 }, stand: { yaw: 0.3, pitch: 0.16, d: 1.7, at: [0, 0.36, 0], p0: 0.04, p1: 0.8 } }[form ?? kind];
  const view = { yaw: VIEW.yaw, pitch: VIEW.pitch, zoom: 1 };
  const at = new THREE.Vector3(...VIEW.at);
  // 자유 시점 — 둘러보고(yaw · pitch) 걸어다니는 눈. 물속으로도 들어간다
  const LENS = { orbit: 30, free: 52 };
  let free = null, fov = LENS.orbit;
  /** 눈이 갈 수 있는 데 — [왼쪽, 오른쪽, 아래, 위, 뒤, 앞] · 뒤판 · 안벽 너머로는 못 간다 */
  const ROAM = tank ? [-1.8, 1.8, -0.2, 1.8, -TANK.hz + 0.03, 3] : kind === 'bakkan' ? [-1.1, 1.1, 0.015, 1.4, -1.1, 1.3]
    : [-1.7, 1.7, upright ? -0.3 : 0.02, 1.35, world.userData.wall ? WALL_Z + 0.06 : -1.7, 1.9];
  const fwd = new THREE.Vector3(), side = new THREE.Vector3();
  const aim = () => fwd.set(Math.sin(free.yaw) * Math.cos(free.pitch), Math.sin(free.pitch), Math.cos(free.yaw) * Math.cos(free.pitch));
  function setFree(on) {
    if (on === !!free) return;
    if (!on) { free = null; view.yaw = VIEW.yaw; view.pitch = VIEW.pitch; view.zoom = 1; return; }
    placeCam(); const d = at.clone().sub(cam.position).normalize(), p = at.clone().lerp(cam.position, 1.2 * Math.tan(LENS.orbit * Math.PI / 360) / Math.tan(LENS.free * Math.PI / 360));   // 넓은 화각만큼 다가서서 비슷한 크기로 시작한다
    free = { p, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y) }; fly(0, 0, 0);
  }
  /** 눈을 옮긴다(m) — 오른쪽 · 위 · 보는 쪽 앞으로 */
  function fly(right, up, ahead) {
    if (!free) return;
    aim(); side.set(-Math.cos(free.yaw), 0, Math.sin(free.yaw)); const p = free.p;
    p.addScaledVector(fwd, ahead).addScaledVector(side, right); p.y += up;
    p.set(clamp(p.x, ROAM[0], ROAM[1]), clamp(p.y, ROAM[2], ROAM[3]), clamp(p.z, ROAM[4], ROAM[5]));
  }
  function placeCam() {
    const lens = free ? LENS.free : LENS.orbit; if (fov !== lens) { fov = lens; cam.fov = fov; cam.updateProjectionMatrix(); }
    if (free) {
      cam.position.copy(free.p); cam.lookAt(aim().add(free.p)); cam.updateMatrixWorld();
      showRim(Math.atan2(free.p.x - at.x, free.p.z - at.z)); return;
    }
    const up = kind === 'net' ? clamp((SP.full * 0.83 - SP.waterY) / (SP.full * 0.42), 0, 1) : 0, d = VIEW.d * view.zoom * (1 - up * 0.3), pit = Math.max(view.pitch, up * 0.62); at.set(...VIEW.at); at.y = lerp(at.y, 0.16, up);
    cam.position.set(at.x + Math.sin(view.yaw) * Math.cos(pit) * d, at.y + Math.sin(pit) * d, at.z + Math.cos(view.yaw) * Math.cos(pit) * d); cam.lookAt(at); cam.updateMatrixWorld();
    showRim(view.yaw);
  }
  /** 보는 쪽 앞 테만 비치게 */
  function showRim(yaw) { for (const m of rimFade) { const u = m.userData, near = (u.x * Math.sin(yaw) / 0.232 + u.z * Math.cos(yaw) / 0.157) > 0.45; m.material = near ? u.ghost : u.solid; } }
  const ray = new THREE.Raycaster();
  function toScreen(v) { v2.copy(v).project(cam); if (v2.z > 1) return { x: -1e4, y: -1e4 };   /* 눈 뒤 */ return { x: (v2.x + 1) / 2 * W, y: (1 - v2.y) / 2 * H }; }
  const centre = (c) => (c.kind === 'eel' ? v1.set(...(([x, z]) => [x, 0.03, z])(eelPath(c.s - c.len * 0.4, c.pen))) : v1.copy(c.node.position).setY(c.node.position.y + (c.r ? c.r * 0.5 : 0)));
  function pick(sx, sy) {
    placeCam(); ray.setFromCamera(new THREE.Vector2(sx / W * 2 - 1, 1 - sy / H * 2), cam); let best = null, bd = 1e9;
    for (const c of crit.values()) { if (c.hold) continue; c.node.updateMatrixWorld(true); const hit = []; c.node.traverse((m) => { if (m.isInstancedMesh) { m.boundingSphere = null; m.raycast(ray, hit); } }); for (const q of hit) if (q.distance < bd) { bd = q.distance; best = c.f.uid; } }
    if (best) return best;
    for (const c of crit.values()) { if (c.hold) continue; const s = toScreen(centre(c)), d = Math.hypot(s.x - sx, s.y - sy); if (d < 14 && d < bd) { bd = d; best = c.f.uid; } }
    return best;
  }
  /** 손이 물에 들었다 — 가까운 것이 홱 달아난다 */
  function scare(sx, sy, rad = 46) { placeCam(); for (const c of crit.values()) { if (c.f.dead || c.hold) continue; const s = toScreen(centre(c)), d = Math.hypot(s.x - sx, s.y - sy); if (d < rad) { c.startle = Math.max(c.startle, 0.35 + 0.65 * c.f.vigor / 100); c.vox.cStart?.(rng() < 0.5 ? 1 : -1); c.glide = 1; c.timer = 1.2; const [x, z] = c.pen.swim.freeSpot(0.03, 0.06); c.wp = { x, z, y: c.wp?.y ?? 0.08 }; } } }

  // ── 집어 든 것 — 어둡게 깐 위에 크게 ──
  const holdS = new THREE.Scene(), holdG = new THREE.Group(); holdS.add(holdG); holdS.add(new THREE.HemisphereLight(0xeef4f6, 0x4a463c, 0.95)); { const s2 = new THREE.DirectionalLight(0xfff2dc, 0.7); s2.position.set(0.5, 1.2, 0.9); holdS.add(s2); }
  const holdCam = new THREE.PerspectiveCamera(30, W / H, 0.01, 10); let held = null, frame = null, hyaw = 0.4, hpit = 0.2;
  const veilS = new THREE.Scene(), veilC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x0b1216, transparent: true, opacity: 0.62, depthTest: false })));
  function hold(uid) { const c = crit.get(uid); if (!c || held) return; held = c; c.hold = true; c.back = c.node.position.clone(); holdG.add(c.node); c.node.position.set(0, 0, 0); c.node.rotation.set(0, c.kind === 'eel' ? 0.3 : Math.PI / 2, 0); c.rig?.undo(); hyaw = 0.35; hpit = c.r ? 0.6 : 0.15; if (c.kind === 'fish') c.vox.flex = c.vox.joints.map(() => 0); /* 펴고 잰다 — 헤엄치다 만 채로 재면 짧게 재어 화면을 넘는다 */ heldStep(1 / HZ); frame = c.kind === 'eel' ? { x: 0, y: 0, z: 0, d: c.len / 2 / Math.tan(holdCam.fov * Math.PI / 360) / 0.8 } : holdFrame(THREE, c.node, { fov: holdCam.fov, aspect: W / H, spread: c.kind === 'octopus' ? 1.35 : 1 }); if (c.kind === 'fish') c.vox.flex = null; }   // 매달린 장어는 흔들리므로 몸길이로
  function putBack() { if (!held) return; const c = held; held = null; c.hold = false; world.add(c.node); c.node.position.copy(c.back); c.v = 0; c.startle = c.f.dead ? 0 : 0.8; if (c.kind === 'eel') eelPut(c, 1 / 60, {}); }   // 매달렸던 몸을 곧바로 눕힌다(죽은 장어는 다시 움직이지 않아 선 채로 남았다)
  function heldStep(dt) {
    const c = held; c.t += dt; const vig = c.f.vigor / 100, burst = !c.f.dead && Math.sin(c.t * 1.7) > 0.2 ? vig : 0;
    if (c.kind === 'fish') { if (!c.f.dead) c.vox.anim(c.t, { walk: 0, swim: 0, startle: burst, water: 1, dist: 0, heading: 0, gasp: 1, breath: 0.8 }, dt); c.root.position.y = -(c.vox.lie?.position.y ?? 0) * 0.01; }
    else if (!c.f.dead || c.kind === 'eel') c.vox.anim(c.t, { walk: 0, swim: 0, startle: burst * 0.6, water: 0, held: true, limp: c.f.dead, dist: c.dist, heading: 0 }, dt);   // 죽은 장어는 손에서 축 늘어진다
  }

  // ── 돌리기 ──
  let clock = 0, acc = 0, drain = 0;   // drain = 물갈이(1 → 0)
  let sig = '';
  function tick(dt, S) {
    clock += dt;
    if (divider) { const to = pens === halves ? 0 : 1, D = divider; D.up += clamp(to - D.up, -dt * 1.6, dt * 1.6); D.g.position.y = D.up * D.up * 0.85; D.g.visible = D.up < 0.99; }
    // 물낯
    const lift = S.dry ? 0 : S.open ? S.depth : 1, target = SP.full * (S.dry || kind === 'net' ? lift : 1);
    if (drain > 0) { drain = Math.max(0, drain - dt * 0.7); const k = drain > 0.5 ? (drain - 0.5) * 2 : (0.5 - drain) * 2; SP.waterY = lerp(0.045, SP.full, k); } else if (SP.waterY < 5) SP.waterY += (target - SP.waterY) * (1 - Math.exp(-dt * 1.4));
    const wav = sea ? Math.sin(clock * 1.1) * 0.012 * (0.4 + S.waveM * 1.6) : 0;
    if (surface) { surface.position.y = (upright ? skyline() : SP.waterY) + wav; surface.visible = SP.waterY > 0.004 && !bare; if (inkBox) inkBox.visible = surface.visible; if (caustic && !sea) caustic.visible = surface.visible; }
    // 벽에 매단 통은 물결이 밀었다 놓을 때마다 벽을 떠났다 다시 부딪는다 · 뗏목은 물낯을 따라 오르내린다
    if (world.userData.wall) { const g = world.userData.wall, off = Math.max(0, Math.sin(clock * 1.1) - 0.2) * 0.05 * S.waveM; g.position.z = (g.userData.z0 ?? WALL_Z) - Math.min(0.09, off); }
    if (sways) {   // 줄을 묶은 데를 축으로 — 물살만큼 누웠다가 천천히 흔들린다
      const a = clamp(S.flow ?? 0, 0, 1) * (form === 'raft' ? 0.2 : 0.1) * (1 + Math.sin(clock * 0.7) * 0.18) + Math.sin(clock * 1.1) * 0.012 * S.waveM, top = form === 'raft' ? 1.08 : SP.waterY;
      world.rotation.z = -a; world.position.set(-Math.sin(a) * top, top * (1 - Math.cos(a)), 0);
    }
    if (world.userData.raft) world.userData.raft.position.y = skyline() + wav;
    if (inkBox) { inkBox.scale.y = SP.waterY; inkBox.material.opacity = 0.12 + S.ink * 0.72; inkBox.material.color.setHex(S.ink > 0.25 ? 0x1a1618 : 0x5f98a6); }
    if (world.userData.bg) { world.userData.bg.position.y = skyline() - 1.2 + wav; if (world.userData.sky) world.userData.sky.position.y = skyline() + 0.8 + wav; }
    const ik = clamp(S.ink, 0, 1), base = !sea ? `rgba(${Math.round(lerp(120, 26, ik))},${Math.round(lerp(176, 20, ik))},${Math.round(lerp(190, 24, ik))},${(0.2 + ik * 0.72).toFixed(2)})` : `rgba(150,205,205,${SP.waterY < 0.6 ? 0.16 : 0.42})`;
    surfW.draw(clock * (S.bubbler ? 2.2 : 1), base, ik > 0.5 ? 'rgba(120,120,128,0.5)' : !sea ? 'rgba(236,250,252,0.42)' : 'rgba(236,250,252,0.62)', 0.12, S.bubbler || sea ? 1.25 : 0.8);
    if (caustic) { floorW.draw(clock * 0.8 + 9, null, `rgba(240,255,250,${((!sea ? 0.4 : 0.55) * (1 - ik)).toFixed(2)})`, 0.14); }
    sun.intensity = sea ? 0.6 + 0.2 * S.sun : 0.42 + 0.28 * S.sun; if (world.userData.lid) { const l = world.userData.lid; l.rotation.x += ((S.lid ? 0 : l.userData.open) - l.rotation.x) * (1 - Math.exp(-dt * 6)); l.rotation.x = S.lid ? l.rotation.x : l.rotation.x; }
    if (world.userData.lid) { const l = world.userData.lid, k = S.lid ? 1 : 0; l.userData.k = (l.userData.k ?? 0) + (k - (l.userData.k ?? 0)) * (1 - Math.exp(-dt * 5)); l.rotation.x = lerp(-0.5, Math.PI - 0.28, l.userData.k) ; }
    if (glow) { const lit = S.lit !== false; glow.material.color.setHex(lit ? 0xf6fcff : 0x4c565a); hemi.intensity = lit ? 0.95 : 0.36; sun.intensity = lit ? 0.62 : 0.14; if (caustic) caustic.visible = lit; }   // 전기가 끊기면 어둡다
    // 생물
    for (const c of crit.values()) tickOne(c, dt, S);
    for (const pen of pens) pen.swim.separate([...pen.crit.values()].filter((c) => (c.kind === 'fish' || c.kind === 'cuttle') && !c.hold));
    if (held) heldStep(dt);
    // 기포
    const on = S.bubbler && !sea; if (world.userData.air) world.userData.air.visible = !!S.aerator;
    bubbles.forEach((b, i) => { b.y += b.v * dt / Math.max(0.05, SP.waterY); if (b.y > 1) b.y = 0; const k = b.y; Mx.makeScale(on ? b.s * (0.7 + k * 0.6) : 0, on ? b.s * (0.7 + k * 0.6) : 0, on ? b.s * (0.7 + k * 0.6) : 0).setPosition(air[i % air.length][0] + Math.sin(b.p + clock * 5 + k * 5) * airR * (0.3 + k), 0.016 + k * (SP.waterY - 0.016), air[i % air.length][1] + Math.cos(b.p * 2 + clock * 4) * airR * (0.3 + k)); bubbleG.setMatrixAt(i, Mx); }); bubbleG.instanceMatrix.needsUpdate = true;
    motes?.(clock, dt, 0.02 + S.waveM * 0.02, kind === 'net' ? SP.waterY : upright ? 0.9 : 0.7);
    inkG.count = Math.min(inkN, inkP.length); inkP.forEach((q, i) => { q.t += dt; const k = 1 - Math.exp(-q.t * 1.2); Mx.makeScale(1 + k * 1.6, 1 + k * 1.6, 1 + k * 1.6).setPosition(clamp(q.x + q.vx * k, -SP.box[0] + 0.02, SP.box[0] - 0.02), clamp(q.y + q.vy * k, 0.01, Math.min(SP.waterY - 0.01, 0.9)), clamp(q.z + q.vz * k, -SP.box[1] + 0.02, SP.box[1] - 0.02)); inkG.setMatrixAt(i, Mx); }); inkG.instanceMatrix.needsUpdate = true; if (S.ink < 0.05) inkP.length = 0; inkG.material.opacity = 0.85 * clamp(S.ink * 1.5, 0, 1);
  }
  function render(dt, S) {
    acc = Math.min(acc + dt, 0.4); let moved = false; while (acc >= 1 / HZ) { acc -= 1 / HZ; tick(1 / HZ, S); moved = true; }
    const s = `${view.yaw.toFixed(3)} ${view.pitch.toFixed(3)} ${view.zoom.toFixed(3)} ${hyaw.toFixed(3)} ${hpit.toFixed(3)} ${!!held} ${free ? [free.p.x, free.p.y, free.p.z, free.yaw, free.pitch].map((q) => q.toFixed(3)) : ''}`; if (!moved && s === sig) return false; sig = s;
    placeCam(); renderer.clear(); renderer.render(scene, cam);
    if (held) {
      renderer.render(veilS, veilC); renderer.clearDepth(); const { x, y, z, d } = frame;
      holdCam.position.set(x + Math.sin(hyaw) * Math.cos(hpit) * d, y + Math.sin(hpit) * d, z + Math.cos(hyaw) * Math.cos(hpit) * d); holdCam.lookAt(x, y, z); renderer.render(holdS, holdCam);
    }
    return true;
  }
  return {
    canvas: renderer.domElement, holdCam, SP, crit, world, add: addCreature, render, pick, scare, hold, putBack,
    get holding() { return held?.f.uid ?? null; },
    remove(uid) { const c = crit.get(uid); if (!c) return; if (held === c) held = null; c.node.parent?.remove(c.node); crit.delete(uid); c.pen.crit.delete(uid); },
    rotate(dx, dy) { if (held) { hyaw -= dx * 0.012; hpit = clamp(hpit + dy * 0.01, -1.3, 1.3); } else if (free) { free.yaw += dx * 0.005; free.pitch = clamp(free.pitch + dy * 0.005, -1.45, 1.45); } else { view.yaw -= dx * 0.008; view.pitch = clamp(view.pitch + dy * 0.006, VIEW.p0, VIEW.p1); } },
    zoom(k) { if (free) { fly(0, 0, -Math.log(k) * 0.9); return; } view.zoom = clamp(view.zoom * k, 0.4, 1.4); }, resetView() { view.yaw = VIEW.yaw; view.pitch = VIEW.pitch; view.zoom = 1; },
    /** 자유 시점(물속까지 들어가는 눈) — 끄면 처음 자리로 */ setFree, fly, get free() { return !!free; }, setDivider,
    /** 가운데에서 떨어진 거리(칸막이를 끼울 때 어느 쪽인지) */ xOf(uid) { const c = crit.get(uid); return !c ? undefined : (c.kind === 'eel' ? centre(c).x : (c.hold ? c.back : c.node.position).x) || undefined; },
    swapWater() { drain = 1; },
    ink(uid) { const c = crit.get(uid), p = c ? c.node.position : v1.set(0, 0.08, 0); if (c) c.startle = 1; for (let i = 0; i < 90; i++) inkP.push({ x: p.x, y: p.y, z: p.z, vx: (rng() - 0.5) * 0.4, vy: (rng() - 0.4) * 0.16, vz: (rng() - 0.5) * 0.26, t: 0 }); },
    screenOf(uid) { const c = crit.get(uid); if (!c || c.hold) return null; placeCam(); return toScreen(centre(c)); },
    probe() { const o = {}; for (const c of crit.values()) if (c.kind === 'fish' || c.kind === 'cuttle') { const P = c.pen.swim.spine(c); o[c.f.uid] = { k: c.f.id, n: P.map((q) => [q.x, q.y, q.z]), hd: c.hd, ht: c.ht, roll: c.roll, bottom: !!c.bottom }; } else o[c.f.uid] = { k: c.f.id, n: [[c.node.position.x, c.node.position.y, c.node.position.z]] }; return o; },
    tick,
    /** 점검 — 벽 밖으로 나간 등뼈 점의 가장 큰 깊이(m) */
    audit() { let worst = 0; for (const c of crit.values()) { if (c.kind !== 'fish' || c.hold || c.bottom) continue; for (const q of c.pen.swim.spine(c)) worst = Math.max(worst, -c.pen.SP.sdf(q.x, Math.max(q.y, 0), q.z)); } return worst; },
    dispose() { renderer.dispose(); renderer.forceContextLoss?.(); },
  };
}
