/**
 * @file liveWell3d.mjs
 * @description 410 — 3D 살림 창(바칸 · 망태기 · 통발). 생물 몸은 통발 창과 같은 복셀(voxCreatures) · 그릇 안쪽 모양도 같은 방식(거리 장)이다.
 *
 * 움직임(스킬 creature-motion — 자리와 자세를 같은 12박자에):
 *  - 물고기: 머리 앞 거리만큼만 나아가고, 제자리에서 돌면 돈 만큼 간 거리로 쳐 몸이 머리를 따라 휜다. 등뼈 점마다 벽 · 물낯 · 다른 고기에서 밀려난다
 *  - 기력: 넉넉하면 천천히 돌고, 지치면 바닥에 가만히, 위태하면 중심을 잃고 기운다. 산소가 모자라면 물낯에 입을 대고 헐떡인다
 *  - 죽으면 배를 뒤집고 뜬다 — 부레 없는 고기(넙치 · 쥐노래미)는 가라앉아 옆으로 눕는다
 *  - 게 · 문어는 바닥을 걷고(발 박기 legGait · 빨판), 벽에 닿은 마디는 접힌다. 장어는 머리가 낸 길을 몸이 밟는다
 */
import { createCreatureFactory } from './voxCreatures.mjs';
import { holdFrame } from './holdFrame.mjs';
import { makeColliderRig } from './creatureCollide.mjs';
import { makeTrapSpace } from './trapSpace.mjs';

const HZ = 12, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

/** 세워 매단 통발의 키(m) */
const TRAP_H = 0.6;
/** 뜸 달린 살림망의 키 — 맨 윗테가 물낯에 뜬다 */
const FLOAT_H = 0.52;
/** 안벽에 붙은 통발의 뒤 벽 자리(m) — 줄이 발판 끝에서 곧게 떨어져 제 무게로 벽에 닿는다 */
const WALL_Z = -0.212;
/**
 * 그릇 안쪽 — sdf(안쪽이 +) · 법선 · 물낯 높이. 단위 m · 바닥 y = 0
 * form — 그릇의 갈래: 망태기 'float'(뜸 달린 살림망) · 통발 'hang'(계선주 — 안벽에 붙는다) · 'rock'(큰 돌 — 바위에 기댄다) · 'raft'(뗏목 · 부잔교 — 밑이 비어 혼자 매달린다) · 'stand'(얕아서 바닥에 선다) · 없으면 통발은 눕는다
 */
function vesselSpace(kind, form) {
  let sdf, box, full;
  if (kind === 'bakkan') {
    const hx = 0.215, hz = 0.14, rc = 0.04;   // 43 × 28cm · 모서리 둥글게
    sdf = (x, y, z) => { const qx = Math.abs(x) - (hx - rc), qz = Math.abs(z) - (hz - rc); return Math.min(y, rc - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0)); };
    box = [hx, hz]; full = 0.17;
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
    sdf, box, full, meshy: false, waterY: full,
    normal(x, y, z, open, o = { x: 0, y: 0, z: 0 }) {
      const a = sdf(x + E, y, z) - sdf(x - E, y, z), b = sdf(x, y + E, z) - sdf(x, y - E, z), c = sdf(x, y, z + E) - sdf(x, y, z - E), l = Math.hypot(a, b, c) || 1;
      o.x = a / l; o.y = b / l; o.z = c / l; return o;
    },
  };
}

/**
 * @param o.traitsOf 어종 id → 성질(core `liveTraitsOf`) — 숨 가쁜 선 · 부레 · 껍데기를 몸짓이 본다
 * @param o.bare 아이템 그림 찍기 — 그릇만 투명 바탕에
 */
export function createLiveWell3d({ THREE, w: W, h: H, kind, form = null, artOf, traitsOf, rng = Math.random, bare = false }) {
  const renderer = new THREE.WebGLRenderer({ antialias: bare, alpha: bare, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.autoClear = false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, 0.02, 12);
  const sea = kind !== 'bakkan';
  const world = new THREE.Group(); scene.add(world);
  const hemi = new THREE.HemisphereLight(sea ? 0xbfe4ea : 0xe6eef2, sea ? 0x24424a : 0x5a5a50, sea ? 0.95 : 0.76); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 0.62); sun.position.set(0.5, 1.5, 0.7); scene.add(sun);
  if (sea) scene.background = new THREE.Color(0xaed3d4);
  if (sea) scene.fog = new THREE.Fog(0x2c6470, 1.6, 4.2);
  /** 누운 통발인가(바닥이 휘어 있다) · 세운 통발인가 */
  const lying = kind === 'trap' && !form, upright = kind === 'trap' && !!form;
  const SP = vesselSpace(kind, form);
  /** 물낯이 보이는 높이 */
  const skyline = () => (kind === 'net' ? SP.waterY : upright ? 0.95 : 1.15);
  const factory = createCreatureFactory({ THREE, artOf });

  // ── 그림 도우미 ──
  const near = (t) => { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const cv = (cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const solid = (c) => new THREE.MeshLambertMaterial({ color: c });
  const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const add = (m, x = 0, y = 0, z = 0, p = world) => { m.position.set(x, y, z); p.add(m); return m; };
  const rod = (a, b, r, mat, p = world) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 5), mat); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); p.add(m); return m; };
  const grid = (col, step, size = 32) => { const c = cv(size, size), x = c.getContext('2d'); x.fillStyle = col; for (let i = 0; i < size; i += step) { x.fillRect(i, 0, 1, size); x.fillRect(0, i, size, 1); } const t = near(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  /** 물결 무늬 — 밝은 선이 얽히며 흐른다(물낯 · 바닥 빛) */
  function waves(size, px) {
    const c = cv(size, size), x = c.getContext('2d'), t = near(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return { tex: t, draw(time, base, line, a, amp = 1) {
      x.clearRect(0, 0, size, size); if (base) { x.fillStyle = base; x.fillRect(0, 0, size, size); }
      x.fillStyle = line; const k = TAU / size;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const u = i * k * px, v = j * k * px;
        const f = Math.sin(u + Math.sin(v * 2 + time * 0.9) * 1.1 + time * 0.5) + Math.sin(v * 1 - Math.sin(u * 1 - time * 0.7) * 1.3 - time * 0.4);
        if (Math.abs(f) < a * amp) x.fillRect(i, j, 1, 1);
      }
      t.needsUpdate = true;
    } };
  }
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

  if (kind === 'bakkan') {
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
    // 물속 배경 — 둘레 통(위는 밝고 아래로 어둡다 · 뒤쪽은 테트라포드 그늘)
    const bw = 256, bh = 128, c = cv(bw, bh), x = c.getContext('2d'), ramp = ['#9fd0cf', '#7cbabf', '#5aa0aa', '#438894', '#34727f', '#2a5f6c', '#224f5b', '#1c424d'];
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const f = j / bh * (ramp.length - 1), k = Math.floor(f), d = f - k > ((i + j) % 2 ? 0.75 : 0.35) ? 1 : 0; x.fillStyle = ramp[Math.min(ramp.length - 1, k + d)]; x.fillRect(i, j, 1, 1); }
    // 테트라포드 — 뿔 넷 덩이
    const blob = (cx, cy, r, col) => { x.fillStyle = col; for (let a = 0; a < 4; a++) { const an = a * TAU / 4 + noise(cx, cy) * 3; for (let q = 0; q < r; q++) { const ww = Math.round(r * 0.42 * (1 - q / r * 0.35)); x.fillRect(Math.round(cx + Math.cos(an) * q - ww / 2), Math.round(cy + Math.sin(an) * q - ww / 2), ww, ww); } } };
    for (let q = 0; q < 34; q++) blob(noise(q, 1) * bw, 26 + noise(q, 2) * 96 + 6, 12 + noise(q, 3) * 8, q % 3 ? '#2f6570' : '#28596a');
    for (let q = 0; q < 16; q++) blob(noise(q, 7) * bw, 78 + noise(q, 8) * 48, 14 + noise(q, 9) * 9, q % 2 ? '#1d4650' : '#214e58');
    const t = near(new THREE.CanvasTexture(c)); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1);
    const bg = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 2.4, 40, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false })); world.add(bg); world.userData.bg = bg;
    const deep = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshBasicMaterial({ color: 0x1c424d, fog: false })); deep.rotation.x = -Math.PI / 2; deep.position.y = -1.2; bg.add(deep);
    /** 위에 보이는 물낯과 하늘 */
    const seaTop = () => {
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), new THREE.MeshBasicMaterial({ map: surfW.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); surfW.tex.repeat.set(6, 6); sm.rotation.x = -Math.PI / 2; world.add(sm); surface = sm; surface.renderOrder = 5;
      const sky = add(new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 1.6, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0xbfd6da, side: THREE.BackSide, fog: false }))); world.userData.sky = sky;
    };
    /** 모래 바닥과 돌 */
    const seabed = () => {
      const c2 = cv(64, 64), y = c2.getContext('2d');
      for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const n = noise(i, j), b = noise(i >> 2, j >> 2), rip = Math.sin((j + Math.sin(i * 0.2) * 2) * 0.8) > 0.55; const v = (rip ? 14 : 0) + (n > 0.9 ? 16 : n < 0.08 ? -18 : 0) + (b > 0.8 ? -8 : 0); y.fillStyle = `rgb(${132 + v},${138 + v},${112 + v})`; y.fillRect(i, j, 1, 1); }
      const st = near(new THREE.CanvasTexture(c2)); st.wrapS = st.wrapT = THREE.RepeatWrapping; st.repeat.set(9, 9);
      add(new THREE.Mesh(new THREE.CircleGeometry(2.58, 40), new THREE.MeshLambertMaterial({ map: st })), 0, -0.012, 0).rotation.x = -Math.PI / 2;
      caustic = add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: floorW.tex, transparent: true, depthWrite: false, opacity: 0.35 })), 0, -0.01, 0); caustic.rotation.x = -Math.PI / 2; floorW.tex.repeat.set(9, 9); caustic.renderOrder = 1;
      for (let q = 0; q < 26; q++) { const a = noise(q, 20) * TAU, r = 0.5 + noise(q, 21) * 1.6, s = 0.03 + noise(q, 22) * 0.12; const m = add(new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), solid([0x5c6a62, 0x6b7568, 0x4c5b58][q % 3])), Math.cos(a) * r, s * 0.25, Math.sin(a) * r); m.rotation.set(q, q * 2, 0); }
    };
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
  if (bare) { scene.background = scene.fog = null; renderer.setClearColor(0, 0); for (const m of world.children) if (m.geometry?.parameters?.width >= 2 || m === world.userData.bg || m === world.userData.sky) m.visible = false; }
  // 떠다니는 티(물속) · 먹물 알갱이
  const speck = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.004, 0.004), new THREE.MeshBasicMaterial({ color: 0xd8ece8, transparent: true, opacity: 0.55, fog: false }), sea && !bare ? 46 : 0);
  const spk = Array.from({ length: sea && !bare ? 46 : 0 }, () => [(rng() - 0.5) * 1.6, rng() * 1.0, (rng() - 0.5) * 1.2, rng() * TAU]); world.add(speck);
  const NB = 26; bubbleG = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.85 }), NB); bubbleG.renderOrder = 4; world.add(bubbleG);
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
  function freeSpot(r, y) { for (let q = 0; q < 60; q++) { const x = (rng() * 2 - 1) * SP.box[0], z = (rng() * 2 - 1) * SP.box[1]; if (SP.sdf(x, y, z) > r) return [x, z]; } return [0, 0]; }
  function addCreature(f, spec) {
    const vox = factory.build({ id: spec.id, isFish: spec.isFish, sizeCm: f.cm, sex: spec.sex, artKey: spec.art, stepHz: 0 });
    if (!vox) return;
    const node = new THREE.Group(); node.rotation.order = 'YXZ'; node.add(vox.root); world.add(node);
    const c = { f, T: traitsOf(f.id), vox, root: vox.root, node, kind: f.kind, t: rng() * 20, dist: 0, h: rng() * TAU, v: 0, timer: 0, wp: null, startle: 0, roll: 0, pitch: 0, rollSeed: rng() < 0.5 ? -1 : 1, scrapeLv: 0, len: f.cm / 100, pts: [] };
    if (c.kind === 'fish') { c.bottom = !!(vox.halfDepth && vox.lie && spec.flat); c.hd = vox.halfDepth * 0.01; c.ht = vox.halfThick * 0.01; c.keel = c.bottom ? c.ht : Math.max(c.hd, vox.keel * 0.01); const y = c.bottom ? 0.004 : c.hd + rng() * Math.max(0.02, (lying ? 0.3 : upright ? TRAP_H : SP.waterY) - c.hd * 2); if (c.bottom) c.r = c.len * 0.3; const [x, z] = c.bottom ? roomy(c.r) : freeSpot(c.ht * 2, Math.max(0.03, y)); node.position.set(x, clamp(y, 0, SP.waterY - c.hd), z); }
    else if (c.kind === 'cuttle') { c.hd = f.cm * 0.0018; c.ht = f.cm * 0.0032; node.position.set(...freeSpot(0.06, 0.08).flatMap((q, i) => (i ? [0.09, q] : [q]))); }
    else if (c.kind === 'eel') initEel(c);
    else { const r = c.kind === 'crab' ? f.cm * 0.0068 : c.kind === 'octopus' ? f.cm * 0.006 : f.cm * 0.005; c.r = r; const [x, z] = roomy(r); node.position.set(x, floorAt(x, z), z); try { if (c.kind !== 'snail') c.rig = makeColliderRig(THREE, vox, { stateful: vox.armRoots != null }); } catch { c.rig = null; } }
    crit.set(f.uid, c); tickOne(c, 1 / HZ, {}); return c;
  }
  const floorAt = (x, z) => (lying ? Math.max(0.006, 0.2 - Math.sqrt(Math.max(0, 0.194 ** 2 - z * z))) : 0.001);
  const turnTo = (c, want, rate, dt) => { const d = wrap(want - c.h), s = clamp(d, -rate * dt, rate * dt); c.h += s; return Math.abs(s); };

  // ── 물고기 ──
  /** 그 자리에서 가장 가까운 다른 고기 몸까지(같은 높이만) — 앞에 누가 있으면 멈추고 돈다 */
  function othersAt(c, x, y, z) {
    let d = 9; for (const o of crit.values()) { if (o === c || o.bottom || o.hold || !o.hd) continue; for (const q of o.pts) if (Math.abs(q.y - y) < (o.hd + c.hd) * 0.8) d = Math.min(d, Math.hypot(q.x - x, q.z - z) - o.ht - c.ht * 0.6); }
    return d;
  }
  function fishStep(c, dt, S) {
    const f = c.f, T = c.T, p = c.node.position, L = c.len, top = SP.waterY;
    if (f.dead) return deadFish(c, dt);
    const vig = f.vigor, gasp = S.o2 != null && S.o2 < T.o2 * 1.3 && top < 5, weak = clamp((28 - vig) / 28, 0, 1), tired = clamp((55 - vig) / 40, 0, 1);
    c.startle = Math.max(0, c.startle - dt * 1.6);
    c.timer -= dt;
    if (c.timer <= 0 || !c.wp) {
      c.timer = (1.5 + rng() * 4) * (1 + tired);
      const deep = c.bottom ? 0 : clamp(c.hd * 1.05 + (T.bladder ? rng() ** 1.4 : rng() ** 3 * 0.5) * Math.max(0, Math.min(top, lying ? 0.36 : upright ? TRAP_H - 0.02 : top) - c.hd * 2.2) * (1 - tired * 0.8), c.keel, Math.max(c.keel, top - c.hd));
      const [x, z] = freeSpot(c.bottom ? c.hd : c.ht + 0.02, Math.max(0.04, deep)); c.wp = { x, y: deep, z };
      c.glide = rng() < 0.45 + tired * 0.4 ? 0 : 0.5 + rng() * 0.5;   // 0 = 제자리에 떠 있기
      c.lookA = rng() * TAU;
    }
    let yT = c.wp.y, pitchT = 0;
    if (gasp && !c.bottom) { yT = top - c.hd * 0.55; pitchT = -0.5; }   // 물낯에 입을 대고 헐떡인다
    // 앞이 막혔나 — 머리 앞을 내다본다
    const nose = L * 0.47, sx = Math.sin(c.h), sz = Math.cos(c.h), y = Math.max(0.03, p.y);
    let ahead = SP.sdf(p.x + sx * (nose + 0.03), y, p.z + sz * (nose + 0.03));
    ahead = Math.min(ahead, othersAt(c, p.x + sx * (nose + 0.02), y, p.z + sz * (nose + 0.02)));
    let want = Math.atan2(c.wp.x - p.x, c.wp.z - p.z), dw = Math.hypot(c.wp.x - p.x, c.wp.z - p.z);
    if (!c.glide && !c.startle) want = c.h + wrap(c.lookA - c.h) * 0.3 * (dw > 0 ? 1 : 0);
    if (ahead < 0.012) {   // 벽 앞 — 넓은 쪽으로 돈다
      const see = (a) => { const x = p.x + Math.sin(c.h + a) * nose, z = p.z + Math.cos(c.h + a) * nose; return Math.min(SP.sdf(x, y, z), othersAt(c, x, y, z)); }, l = see(0.9), r = see(-0.9);
      if (!c.side || Math.abs(l - r) > 0.03) c.side = l > r ? 1 : -1;
      want = c.h + c.side * 1.2;
    } else if (ahead > 0.05) c.side = 0;
    const turned = turnTo(c, want, (0.55 + c.startle * 6) * (1 - weak * 0.6), dt);
    let vT = (c.glide * 0.32 * (1 - tired * 0.6) + c.startle * 2.4) * L * clamp((ahead + 0.02) * 12, 0, 1);
    if (c.bottom) for (const o of crit.values()) if (o !== c && o.r && !o.f.eaten) { const q = o.node.position, n = Math.hypot(q.x - p.x - Math.sin(c.h) * 0.03, q.z - p.z - Math.cos(c.h) * 0.03); if (n < c.r + o.r && n < Math.hypot(q.x - p.x, q.z - p.z)) vT = 0; }
    c.v += (vT - c.v) * (1 - Math.exp(-dt * (c.startle > 0.1 ? 9 : 2.2)));
    p.x += Math.sin(c.h) * c.v * dt; p.z += Math.cos(c.h) * c.v * dt;
    if (c.bottom) yT = restY(c);
    p.y += clamp(yT - p.y, -0.05 * dt * (1 + c.startle * 4), 0.05 * dt * (1 + c.startle * 4));
    if (weak > 0 && !c.bottom) p.y += Math.sin(c.t * 0.9) * 0.0006 * weak;
    c.dist += (c.v * dt + turned * L * 0.28) * 100;   // 제자리에서 돈 몫도 간 거리로 — 몸이 머리를 따라 휜다
    // 중심 — 위태하면 옆으로 기울었다 바로 섰다 한다
    const rollT = c.bottom ? 0 : c.rollSeed * weak * (0.75 + 0.55 * Math.sin(c.t * 0.7)) + tired * 0.12 * Math.sin(c.t * 1.1) - clamp(wrap(want - c.h), -1, 1) * 0.1;
    c.roll += (rollT - c.roll) * (1 - Math.exp(-dt * 2)); c.pitch += ((c.bottom ? 0 : pitchT + tired * 0.1) - c.pitch) * (1 - Math.exp(-dt * 1.6));
    pose(c, dt, { swim: clamp(c.v / (L * 0.7), 0, 1), startle: clamp(c.startle * 0.7 + (gasp ? 0.18 : 0), 0, 1), gasp: gasp ? 1 : c.startle * 0.4, breath: breathHz(S.tempC, gasp) });
  }
  /** 숨 빠르기(1초에 몇 번) — 물이 10도 더우면 두 배 · 산소가 모자라면 더 빠르게 */
  const breathHz = (tempC, gasp) => clamp(0.9 * 2 ** (((tempC ?? 18) - 18) / 10) + (gasp ? 0.9 : 0), 0.4, 2.6);
  /** 바닥 고기가 눕는 높이 — 눕힌 통발은 바닥이 둥글어 몸 가장자리가 걸치는 높이에 뜬다 */
  const restY = (c) => (lying ? floorAt(0, Math.min(0.17, Math.abs(c.node.position.z) + c.len * 0.42 * Math.abs(Math.cos(c.h)) + c.hd * Math.abs(Math.sin(c.h)))) : 0);
  function pose(c, dt, m) {
    // 가슴지느러미가 벽을 뚫지 않게 — 양옆 벽까지 남은 틈(cm)
    const vox = c.vox, p = c.node.position, gx = Math.sin(c.h) * c.len * 0.2, gz = Math.cos(c.h) * c.len * 0.2, y = Math.max(0.03, p.y), gap = (sd) => Math.max(0, SP.sdf(p.x + gx + sd * Math.cos(c.h) * c.ht, y, p.z + gz - sd * Math.sin(c.h) * c.ht)) * 100;
    vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 1, dist: c.dist, heading: c.h, bed: c.bottom, room: c.bottom ? null : [gap(1), gap(-1)], ...m }, dt);
    c.root.position.y = c.bottom ? 0 : -(vox.lie?.position.y ?? 0) * 0.01;
    c.node.rotation.set(c.pitch, c.h, c.roll);
  }
  function deadFish(c, dt) {
    const p = c.node.position, float = c.T.bladder && !c.bottom && SP.waterY < 5;
    if (!c.deadT) { c.deadT = 0; dieBody(c); }
    c.deadT += dt;
    if (c.bottom) { pose(c, dt, { dead: true }); return; }
    const rT = float ? c.rollSeed * (Math.PI - 0.25) : c.rollSeed * Math.PI / 2;
    c.roll += clamp(rT - c.roll, -0.9 * dt, 0.9 * dt); c.pitch += (0 - c.pitch) * dt;
    const yT = float ? SP.waterY - c.hd * 0.55 + Math.sin(c.t * 1.2) * 0.002 : lerp(c.hd, c.ht, Math.abs(c.roll) / (Math.PI / 2)) + (lying ? 0.03 : 0);
    if (c.deadT > 1) p.y += clamp(yT - p.y, -0.04 * dt, 0.03 * dt);
    if (float) c.h += Math.sin(c.t * 0.13 + c.rollSeed) * 0.02 * dt;
    if (c.vox.joints) for (const j of c.vox.joints) j.rotation.y *= Math.exp(-dt * 0.8);   // 굳으며 펴진다
    c.root.position.y = -(c.vox.lie?.position.y ?? 0) * 0.01; c.node.rotation.set(c.pitch, c.h, c.roll);
  }
  /** 등뼈 점(세상 자리) — 주둥이 · 마디 */
  function spine(c) {
    c.node.updateMatrixWorld(true); const P = c.pts; let n = 0; const put = (o) => { (P[n] ??= new THREE.Vector3()).setFromMatrixPosition(o.matrixWorld); n++; };
    if (c.vox.joints && c.kind === 'fish') { put(c.vox.joints[0].parent); for (const j of c.vox.joints) put(j); } else { for (let q = 0; q < 3; q++) { const o = (q - 0.9) * c.len * 0.42; (P[n] ??= new THREE.Vector3()).set(c.node.position.x + Math.sin(c.h) * o, c.node.position.y, c.node.position.z + Math.cos(c.h) * o); n++; } }
    P.length = n; return P;
  }
  const wide = (i, n) => (i === 0 ? 0.35 : i === n - 1 ? 0.25 : 1);
  /** 벽 · 바닥 · 물낯 · 서로에게서 밀려난다 */
  function separate(list) {
    for (const c of list) { c.spun = 0; spine(c); }
    for (let it = 0; it < 5; it++) {
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
        const A = list[a], B = list[b]; if (A.bottom || B.bottom) continue;
        const ra = Math.abs(Math.sin(A.roll)), rb = Math.abs(Math.sin(B.roll)), PA = A.pts, PB = B.pts; let n = 0, bx = 0, by = 0, bz = 0, deep = 0;
        PA.forEach((q, i) => PB.forEach((s, j) => {
          const wa = wide(i, PA.length), wb = wide(j, PB.length), hh = lerp(A.ht, A.hd, ra) * wa + lerp(B.ht, B.hd, rb) * wb + 0.006, hv = (lerp(A.hd, A.ht, ra) * wa + lerp(B.hd, B.ht, rb) * wb) * 0.85;
          const dx = q.x - s.x, dy = q.y - s.y, dz = q.z - s.z, dh = Math.hypot(dx, dz); if (dh >= hh || Math.abs(dy) >= hv) return;
          const oh = hh - dh, ov = hv - Math.abs(dy), m = Math.min(oh, ov); n++; deep = Math.max(deep, m);
          if (oh < ov) { const x = dx / (dh || 1) * oh, z = dz / (dh || 1) * oh; bx += x; bz += z; } else by += (dy >= 0 ? 1 : -1) * ov;
        }));
        if (!n) continue;
        const k = 0.5 / n, mv = (c, sg) => { c.node.position.x += bx * k * sg; c.node.position.y += by * k * sg; c.node.position.z += bz * k * sg; for (const q of c.pts) { q.x += bx * k * sg; q.y += by * k * sg; q.z += bz * k * sg; } };
        mv(A, 1); mv(B, -1);
        // 엇갈려 포개진 몸은 나란히 돌며 벌어진다(통에 찬 고기가 한 방향으로 눕는 모양)
        if (it === 0 && deep > 0.004) { let d = wrap(B.h - A.h); if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI); const t = clamp(d, -0.05, 0.05); if (!A.f.dead) { A.h += t; A.spun += t; } if (!B.f.dead) { B.h -= t; B.spun -= t; } const up = A.node.position.y >= B.node.position.y ? 1 : -1; if (A.wp && B.wp) { A.wp.y = clamp(A.wp.y + up * 0.004, A.hd, Math.max(A.hd, Math.min(SP.waterY, 0.34) - A.hd)); B.wp.y = clamp(B.wp.y - up * 0.004, B.hd, Math.max(B.hd, Math.min(SP.waterY, 0.34) - B.hd)); } }
      }
      for (const c of list) {
        if (c.hold) continue;
        const P = spine(c), rl = c.bottom ? 1 : Math.abs(Math.sin(c.roll)); let px = 0, py = 0, pz = 0, tw = 0;
        P.forEach((q, i) => {
          const w = wide(i, P.length), hv = lerp(c.hd, c.ht, rl) * w, hh = lerp(c.ht, c.hd, rl) * w; if (c.bottom) q.y = lying ? 0.2 : 0.1; else if (q.y < 0.001) q.y = 0.001;   // 바닥 고기는 벽만 본다(누운 높이는 restY)
          SP.normal(q.x, q.y, q.z, false, nrm); const r = Math.abs(nrm.y) * hv + Math.sqrt(Math.max(0, 1 - nrm.y * nrm.y)) * hh, d = r - SP.sdf(q.x, q.y, q.z);
          if (d > 0) { const kx = nrm.x * d, ky = nrm.y * d, kz = nrm.z * d; if (Math.abs(kx) > Math.abs(px)) px = kx; if (Math.abs(ky) > Math.abs(py)) py = ky; if (Math.abs(kz) > Math.abs(pz)) pz = kz; const ax = q.x - c.node.position.x, az = q.z - c.node.position.z; tw += (az * kx - ax * kz) / (c.len * c.len * 0.4); }
          if (c.bottom) return;
          const fy = lerp(c.keel * (i ? 1 : 0.5), c.ht * w, rl) - q.y; if (fy > py) py = fy;   // 지느러미 끝까지 바닥 위
          if (SP.waterY < 5) { const over = q.y + hv * 0.5 - SP.waterY; if (over > 0 && py <= 0) py = Math.min(py, -over); }
        });
        if (c.bottom) py = 0; c.node.position.x += px; c.node.position.y += py; c.node.position.z += pz; const dh = clamp(tw, -0.1 - c.spun, 0.1 - c.spun); c.spun += dh; c.h += dh; c.node.rotation.y = c.h;
      }
    }
  }

  // ── 바닥을 걷는 것 ──
  /** 빨판이 붙을 자리는 통 안쪽 면까지만(세상 자리) — 넘기지 않으면 문어가 벽 너머를 짚어 팔이 통을 뚫었다 */
  function inside(w) {
    const l = world.worldToLocal(w.clone());
    for (let q = 0; q < 2; q++) { const d = SP.sdf(l.x, l.y, l.z) - 0.012; if (d >= 0) break; SP.normal(l.x, l.y, l.z, false, nrm); l.x -= nrm.x * d; l.y -= nrm.y * d; l.z -= nrm.z * d; }
    return world.localToWorld(l);
  }
  function crawlStep(c, dt, S) {
    const f = c.f, p = c.node.position, oct = c.kind === 'octopus', snail = c.kind === 'snail';
    if (f.dead) { if (!c.deadT) { c.deadT = 1; dieBody(c); if (f.eaten && c.rig) c.rig.limbs.forEach((R, i) => { if (i % 2 || i > 5) R.joints[0].visible = false; }); } return; }
    c.startle = Math.max(0, c.startle - dt); c.timer -= dt;
    let want = c.want ?? c.h, go = c.go ?? 0;
    const prey = oct && f.fed > 0 ? null : oct ? [...crit.values()].find((o) => o.kind === 'crab' && !o.f.eaten) : null;
    if (prey) { want = Math.atan2(prey.node.position.x - p.x, prey.node.position.z - p.z); go = Math.hypot(prey.node.position.x - p.x, prey.node.position.z - p.z) > 0.05 ? 1 : 0; }
    else if (c.timer <= 0) { c.timer = 1.5 + rng() * 5; c.go = go = rng() < (oct ? 0.35 : snail ? 0.5 : 0.45) && f.vigor > 15 ? 1 : 0; c.want = want = rng() * TAU; }
    if (c.startle > 0.1) go = 1;
    const vmax = (snail ? 0.004 : (c.vox.walkV || 0) * 0.01 * (oct ? 0.5 : 0.55)) * (c.startle > 0.1 ? 1.8 : 1) * clamp(f.vigor / 60, 0.3, 1);
    c.v += ((go ? vmax : 0) - c.v) * (1 - Math.exp(-dt * 5));
    // 간 쪽(travel) — 게는 옆으로 간다
    c.tr ??= c.h; const d = wrap(want - c.tr); c.tr += clamp(d, -1.4 * dt, 1.4 * dt);
    const nx = p.x + Math.sin(c.tr) * c.v * dt, nz = p.z + Math.cos(c.tr) * c.v * dt, m = c.r * (oct ? 0.9 : 1);
    let sd = SP.sdf(nx, 0.05, nz), ok = sd > m || sd > SP.sdf(p.x, 0.05, p.z);
    if (lying && Math.abs(nz) > 0.09 && Math.abs(nz) > Math.abs(p.z)) ok = false;
    for (const o of crit.values()) if (o !== c && o.r && o !== prey && !o.f.eaten) { const q = o.node.position, dn = Math.hypot(q.x - nx, q.z - nz), dc = Math.hypot(q.x - p.x, q.z - p.z); if (dn < (c.r + o.r) * 0.9 && dn < dc) ok = false; }
    { const g1 = eelGap(nx, nz); if (g1 < c.r + 0.015 && g1 < eelGap(p.x, p.z)) ok = false; }
    if (ok) { c.dist += Math.hypot(nx - p.x, nz - p.z) * 100; p.x = nx; p.z = nz; } else { c.v = 0; if (!prey) { c.want = c.tr + 2 + rng(); c.timer = 1.5; } }
    p.y = floorAt(p.x, p.z); if (lying) c.node.rotation.z = 0;
    c.h = c.tr + (c.vox.sideways ? Math.PI / 2 : 0); c.node.rotation.set(0, c.h, 0);
    c.rig?.undo();
    const walking = c.v > 0.002;
    c.vox.anim(c.t, { walk: walking ? 1 : 0, swim: 0, startle: clamp(c.startle, 0, 1), water: 1, dist: c.dist, heading: c.h, floorY: p.y, grip: oct && !walking, coil: oct ? 0.5 : 0, surface: oct ? inside : undefined }, dt);
    if (c.rig) c.rig.solveLimbs(SP, world, false, null, oct ? 8 : 2, oct ? 0 : 0.35);   // 문어 팔은 늦추지 않는다 — 늦춘 몫만큼 벽 밖에 남았다
  }
  function eatStep(c) {   // 먹힌 게 — 문어 몸 밑에 깔렸다가 빈 껍데기만 남는다
    const by = crit.get(c.f.by); if (by && by.f.fed > 0) { c.node.position.x += (by.node.position.x - c.node.position.x) * 0.3; c.node.position.z += (by.node.position.z - c.node.position.z) * 0.3; }
  }

  // ── 장어 — 바닥 가까이 벽을 따라 돈다. 머리가 낸 길을 몸이 밟는다 ──
  function eelPath(s) {
    if (kind === 'net' || upright) { const r = 0.135; return [Math.sin(s / r) * r, Math.cos(s / r) * r]; }
    const a = kind === 'trap' ? 0.15 : 0.168, b = kind === 'trap' ? 0.055 : 0.093, rc = Math.min(b, 0.075), sx = 2 * (a - rc), sz = 2 * (b - rc), arc = Math.PI / 2 * rc, per = 2 * sx + 2 * sz + 4 * arc; let q = ((s % per) + per) % per;
    const seg = [[sx, (u) => [-(a - rc) + u, b]], [arc, (u) => [a - rc + Math.sin(u / rc) * rc, b - rc + Math.cos(u / rc) * rc]], [sz, (u) => [a, b - rc - u]], [arc, (u) => [a - rc + Math.cos(u / rc) * rc, -(b - rc) - Math.sin(u / rc) * rc]], [sx, (u) => [a - rc - u, -b]], [arc, (u) => [-(a - rc) - Math.sin(u / rc) * rc, -(b - rc) - Math.cos(u / rc) * rc]], [sz, (u) => [-a, -(b - rc) + u]], [arc, (u) => [-(a - rc) - Math.cos(u / rc) * rc, b - rc + Math.sin(u / rc) * rc]]];
    for (const [l, fn] of seg) { if (q <= l) return fn(q); q -= l; } return seg[0][1](0);
  }
  function eelPut(c, dt, m) {
    const tk = c.vox.track, hz = tk.headZ * 0.01, r = tk.r * 0.01, A = eelPath(c.s), B = eelPath(c.s + 0.004); c.h = Math.atan2(B[0] - A[0], B[1] - A[1]);
    c.vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 0, track: true, dist: c.dist, heading: c.h, ...m }, dt);
    c.node.position.set(A[0] - Math.sin(c.h) * hz, floorAt(A[0], A[1]) + r * 0.35, A[1] - Math.cos(c.h) * hz); c.node.rotation.set(0, c.h, 0);
  }
  /** 바닥에서 가장 넉넉한 자리(장어 · 넙치 · 다른 바닥 것에서 먼 곳) */
  function roomy(r) { let best = [0, 0], bd = -9; for (let q = 0; q < 120; q++) { const [x, z] = freeSpot(r + 0.01, 0.04); if (lying && Math.abs(z) > 0.07) continue; let d = eelGap(x, z) - r; for (const o of crit.values()) if (o.r) d = Math.min(d, Math.hypot(o.node.position.x - x, o.node.position.z - z) - o.r - r); if (d > bd) { bd = d; best = [x, z]; } if (d > 0.03) break; } return best; }
  /** 장어가 누운 자리에서 떨어진 거리 */
  const eelGap = (x, z) => { let d = 9; for (const e of crit.values()) if (e.kind === 'eel') for (let q = 0; q <= e.len + 0.02; q += 0.02) { const [a, b] = eelPath(e.s - q); d = Math.min(d, Math.hypot(a - x, b - z)); } return d; };
  function initEel(c) { c.s = rng() * 3; for (let q = 0; q < c.vox.track.len; q += 0.6) { c.s += 0.006; c.dist += 0.6; eelPut(c, 1 / 60, {}); } }
  function eelStep(c, dt) {
    if (c.f.dead) { if (!c.deadT) { c.deadT = 1; dieBody(c); } return; }
    c.startle = Math.max(0, c.startle - dt); c.timer -= dt; if (c.timer <= 0) { c.timer = 2 + rng() * 5; c.go = rng() < 0.55 ? 1 : 0; }
    const v = ((c.go ? 0.05 : 0) + c.startle * 0.2) * clamp(c.f.vigor / 60, 0.25, 1) * ([...crit.values()].some((o) => { const [x, z] = eelPath(c.s + 0.045); return o.r && !o.f.eaten && Math.hypot(o.node.position.x - x, o.node.position.z - z) < o.r + 0.02; }) ? 0 : 1); c.v += (v - c.v) * (1 - Math.exp(-dt * 3));
    c.s += c.v * dt; c.dist += c.v * dt * 100; eelPut(c, dt, { walk: c.v > 0.004 ? 1 : 0, startle: c.startle * (lying ? 0.15 : 0.5) });
  }
  // ── 갑오징어 — 떠서 지느러미로 천천히, 놀라면 뒤로 ──
  function cuttleStep(c, dt, S) {
    const p = c.node.position; if (c.f.dead) { if (!c.deadT) { c.deadT = 1; dieBody(c); } p.y += clamp(SP.waterY < 5 ? SP.waterY - 0.02 - p.y : 0.03 - p.y, -0.02 * dt, 0.02 * dt); c.roll += (2.7 - c.roll) * dt * 0.5; c.node.rotation.set(0, c.h, c.roll); return; }
    c.startle = Math.max(0, c.startle - dt * 0.8); c.timer -= dt; if (c.timer <= 0) { c.timer = 2 + rng() * 3; const [x, z] = freeSpot(0.09, 0.08); c.wp = { x, z, y: 0.07 + rng() * 0.05 }; }
    c.wp ??= { x: 0, y: 0.09, z: 0 }; const back = c.startle > 0.1, want = Math.atan2(c.wp.x - p.x, c.wp.z - p.z); turnTo(c, want, 0.8, dt);
    const dir = back ? -1 : 1, nose = c.len * 0.75, room = SP.sdf(p.x + Math.sin(c.h) * nose * dir, 0.08, p.z + Math.cos(c.h) * nose * dir), v = clamp(room * 6, 0, 1) * (back ? 0.3 : 0.035); c.v += (v * dir - c.v) * (1 - Math.exp(-dt * 4));
    p.x += Math.sin(c.h) * c.v * dt; p.z += Math.cos(c.h) * c.v * dt; p.y += clamp(Math.min(c.wp.y, SP.waterY - 0.05) - p.y, -0.03 * dt, 0.03 * dt);
    c.vox.anim(c.t, { walk: 0, swim: 0.35 + c.startle * 0.6, startle: c.startle, water: 1 }, dt); c.root.position.y = -0.024 * (c.f.cm / 16); c.node.rotation.set(0, c.h, 0);
  }
  function tickOne(c, dt, S) {
    c.t += dt; if (c.hold) return;
    if (c.kind === 'fish') fishStep(c, dt, S); else if (c.kind === 'eel') eelStep(c, dt); else if (c.kind === 'cuttle') cuttleStep(c, dt, S); else { crawlStep(c, dt, S); if (c.f.eaten) eatStep(c); }
    if (c.f.skin != null && !c.T.shell && c.kind !== 'cuttle' && c.kind !== 'octopus') scrape(c, c.f.skin);
  }

  // ── 카메라 ──
  const VIEW = { bakkan: { yaw: 0.38, pitch: 0.95, d: 1.0, at: [0, 0.09, 0], p0: 0.35, p1: 1.4 }, net: { yaw: 0.5, pitch: 0.1, d: 1.85, at: [0, 0.44, 0], p0: 0.02, p1: 0.5 }, trap: { yaw: 0.35, pitch: 0.42, d: 1.32, at: [0, 0.19, 0], p0: 0.08, p1: 1.2 },
    float: { yaw: 0.45, pitch: 0.12, d: 1.62, at: [0, 0.36, 0], p0: 0.02, p1: 0.9 }, hang: { yaw: 0.62, pitch: 0.13, d: 1.95, at: [0, 0.42, 0], p0: 0.02, p1: 0.6 }, rock: { yaw: 0.55, pitch: 0.13, d: 1.95, at: [0, 0.42, 0], p0: 0.02, p1: 0.6 }, raft: { yaw: 0.5, pitch: 0.05, d: 2.1, at: [0, 0.52, 0], p0: 0.02, p1: 0.3 }, stand: { yaw: 0.3, pitch: 0.16, d: 1.7, at: [0, 0.36, 0], p0: 0.04, p1: 0.8 } }[form ?? kind];
  const view = { yaw: VIEW.yaw, pitch: VIEW.pitch, zoom: 1 };
  const at = new THREE.Vector3(...VIEW.at);
  function placeCam() {
    const up = kind === 'net' ? clamp((SP.full * 0.83 - SP.waterY) / (SP.full * 0.42), 0, 1) : 0, d = VIEW.d * view.zoom * (1 - up * 0.3), pit = Math.max(view.pitch, up * 0.62); at.set(...VIEW.at); at.y = lerp(at.y, 0.16, up);
    cam.position.set(at.x + Math.sin(view.yaw) * Math.cos(pit) * d, at.y + Math.sin(pit) * d, at.z + Math.cos(view.yaw) * Math.cos(pit) * d); cam.lookAt(at); cam.updateMatrixWorld();
    for (const m of rimFade) { const u = m.userData, near = (u.x * Math.sin(view.yaw) / 0.232 + u.z * Math.cos(view.yaw) / 0.157) > 0.45; m.material = near ? u.ghost : u.solid; }
  }
  const ray = new THREE.Raycaster();
  function toScreen(v) { v2.copy(v).project(cam); return { x: (v2.x + 1) / 2 * W, y: (1 - v2.y) / 2 * H }; }
  const centre = (c) => (c.kind === 'eel' ? v1.set(...(([x, z]) => [x, 0.03, z])(eelPath(c.s - c.len * 0.4))) : v1.copy(c.node.position).setY(c.node.position.y + (c.r ? c.r * 0.5 : 0)));
  function pick(sx, sy) {
    placeCam(); ray.setFromCamera(new THREE.Vector2(sx / W * 2 - 1, 1 - sy / H * 2), cam); let best = null, bd = 1e9;
    for (const c of crit.values()) { if (c.hold) continue; c.node.updateMatrixWorld(true); const hit = []; c.node.traverse((m) => { if (m.isInstancedMesh) { m.boundingSphere = null; m.raycast(ray, hit); } }); for (const q of hit) if (q.distance < bd) { bd = q.distance; best = c.f.uid; } }
    if (best) return best;
    for (const c of crit.values()) { if (c.hold) continue; const s = toScreen(centre(c)), d = Math.hypot(s.x - sx, s.y - sy); if (d < 14 && d < bd) { bd = d; best = c.f.uid; } }
    return best;
  }
  /** 손이 물에 들었다 — 가까운 것이 홱 달아난다 */
  function scare(sx, sy, rad = 46) { placeCam(); for (const c of crit.values()) { if (c.f.dead || c.hold) continue; const s = toScreen(centre(c)), d = Math.hypot(s.x - sx, s.y - sy); if (d < rad) { c.startle = Math.max(c.startle, 0.35 + 0.65 * c.f.vigor / 100); c.vox.cStart?.(rng() < 0.5 ? 1 : -1); c.glide = 1; c.timer = 1.2; const [x, z] = freeSpot(0.03, 0.06); c.wp = { x, z, y: c.wp?.y ?? 0.08 }; } } }

  // ── 집어 든 것 — 어둡게 깐 위에 크게 ──
  const holdS = new THREE.Scene(), holdG = new THREE.Group(); holdS.add(holdG); holdS.add(new THREE.HemisphereLight(0xeef4f6, 0x4a463c, 0.95)); { const s2 = new THREE.DirectionalLight(0xfff2dc, 0.7); s2.position.set(0.5, 1.2, 0.9); holdS.add(s2); }
  const holdCam = new THREE.PerspectiveCamera(30, W / H, 0.01, 10); let held = null, frame = null, hyaw = 0.4, hpit = 0.2;
  const veilS = new THREE.Scene(), veilC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x0b1216, transparent: true, opacity: 0.62, depthTest: false })));
  function hold(uid) { const c = crit.get(uid); if (!c || held) return; held = c; c.hold = true; c.back = c.node.position.clone(); holdG.add(c.node); c.node.position.set(0, 0, 0); c.node.rotation.set(0, c.kind === 'eel' ? 0.3 : Math.PI / 2, 0); c.rig?.undo(); hyaw = 0.35; hpit = c.r ? 0.6 : 0.15; heldStep(1 / HZ); frame = c.kind === 'eel' ? { x: 0, y: 0, z: 0, d: c.len / 2 / Math.tan(holdCam.fov * Math.PI / 360) / 0.84 } : holdFrame(THREE, c.node, { fov: holdCam.fov, aspect: W / H, spread: c.kind === 'octopus' ? 1.35 : 1 }); }   // 매달린 장어는 흔들리므로 몸길이로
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
    // 물낯
    const lift = S.dry ? 0 : S.open ? S.depth : 1, target = SP.full * (S.dry || kind === 'net' ? lift : 1);
    if (drain > 0) { drain = Math.max(0, drain - dt * 0.7); const k = drain > 0.5 ? (drain - 0.5) * 2 : (0.5 - drain) * 2; SP.waterY = lerp(0.045, SP.full, k); } else if (SP.waterY < 5) SP.waterY += (target - SP.waterY) * (1 - Math.exp(-dt * 1.4));
    const wav = sea ? Math.sin(clock * 1.1) * 0.012 * (0.4 + S.waveM * 1.6) : 0;
    if (surface) { surface.position.y = (upright ? skyline() : SP.waterY) + wav; surface.visible = SP.waterY > 0.004 && !bare; if (inkBox) inkBox.visible = surface.visible; if (caustic && kind === 'bakkan') caustic.visible = surface.visible; }
    // 벽에 매단 통은 물결이 밀었다 놓을 때마다 벽을 떠났다 다시 부딪는다 · 뗏목은 물낯을 따라 오르내린다
    if (world.userData.wall) { const g = world.userData.wall, off = Math.max(0, Math.sin(clock * 1.1) - 0.2) * 0.05 * S.waveM; g.position.z = (g.userData.z0 ?? WALL_Z) - Math.min(0.09, off); }
    if (world.userData.raft) world.userData.raft.position.y = skyline() + wav;
    if (inkBox) { inkBox.scale.y = SP.waterY; inkBox.material.opacity = 0.12 + S.ink * 0.72; inkBox.material.color.setHex(S.ink > 0.25 ? 0x1a1618 : 0x5f98a6); }
    if (world.userData.bg) { world.userData.bg.position.y = skyline() - 1.2 + wav; if (world.userData.sky) world.userData.sky.position.y = skyline() + 0.8 + wav; }
    const ik = clamp(S.ink, 0, 1), base = kind === 'bakkan' ? `rgba(${Math.round(lerp(120, 26, ik))},${Math.round(lerp(176, 20, ik))},${Math.round(lerp(190, 24, ik))},${(0.2 + ik * 0.72).toFixed(2)})` : `rgba(150,205,205,${SP.waterY < 0.6 ? 0.16 : 0.42})`;
    surfW.draw(clock * (S.bubbler ? 2.2 : 1), base, ik > 0.5 ? 'rgba(120,120,128,0.5)' : kind === 'bakkan' ? 'rgba(236,250,252,0.42)' : 'rgba(236,250,252,0.62)', 0.12, S.bubbler || sea ? 1.25 : 0.8);
    if (caustic) { floorW.draw(clock * 0.8 + 9, null, `rgba(240,255,250,${((kind === 'bakkan' ? 0.4 : 0.55) * (1 - ik)).toFixed(2)})`, 0.14); }
    sun.intensity = sea ? 0.6 + 0.2 * S.sun : 0.42 + 0.28 * S.sun; if (world.userData.lid) { const l = world.userData.lid; l.rotation.x += ((S.lid ? 0 : l.userData.open) - l.rotation.x) * (1 - Math.exp(-dt * 6)); l.rotation.x = S.lid ? l.rotation.x : l.rotation.x; }
    if (world.userData.lid) { const l = world.userData.lid, k = S.lid ? 1 : 0; l.userData.k = (l.userData.k ?? 0) + (k - (l.userData.k ?? 0)) * (1 - Math.exp(-dt * 5)); l.rotation.x = lerp(-0.5, Math.PI - 0.28, l.userData.k) ; }
    // 생물
    for (const c of crit.values()) tickOne(c, dt, S);
    separate([...crit.values()].filter((c) => (c.kind === 'fish' || c.kind === 'cuttle') && !c.hold));
    if (held) heldStep(dt);
    // 기포
    const on = S.bubbler && kind === 'bakkan'; if (world.userData.air) world.userData.air.visible = !!S.aerator;
    bubbles.forEach((b, i) => { b.y += b.v * dt / Math.max(0.05, SP.waterY); if (b.y > 1) b.y = 0; const k = b.y; Mx.makeScale(on ? b.s * (0.7 + k * 0.6) : 0, on ? b.s * (0.7 + k * 0.6) : 0, on ? b.s * (0.7 + k * 0.6) : 0).setPosition(-0.165 + Math.sin(b.p + clock * 5 + k * 5) * 0.012 * (0.3 + k), 0.016 + k * (SP.waterY - 0.016), -0.1 + Math.cos(b.p * 2 + clock * 4) * 0.012 * (0.3 + k)); bubbleG.setMatrixAt(i, Mx); }); bubbleG.instanceMatrix.needsUpdate = true;
    spk.forEach((q, i) => { q[0] += (0.02 + S.waveM * 0.02) * dt; if (q[0] > 0.8) q[0] = -0.8; Mx.makeTranslation(q[0], kind === 'net' ? q[1] * SP.waterY : q[1] * (upright ? 0.9 : 0.7), q[2] + Math.sin(clock * 0.6 + q[3]) * 0.02); speck.setMatrixAt(i, Mx); }); if (sea) speck.instanceMatrix.needsUpdate = true;
    inkG.count = Math.min(inkN, inkP.length); inkP.forEach((q, i) => { q.t += dt; const k = 1 - Math.exp(-q.t * 1.2); Mx.makeScale(1 + k * 1.6, 1 + k * 1.6, 1 + k * 1.6).setPosition(clamp(q.x + q.vx * k, -SP.box[0] + 0.02, SP.box[0] - 0.02), clamp(q.y + q.vy * k, 0.01, Math.min(SP.waterY - 0.01, 0.9)), clamp(q.z + q.vz * k, -SP.box[1] + 0.02, SP.box[1] - 0.02)); inkG.setMatrixAt(i, Mx); }); inkG.instanceMatrix.needsUpdate = true; if (S.ink < 0.05) inkP.length = 0; inkG.material.opacity = 0.85 * clamp(S.ink * 1.5, 0, 1);
  }
  function render(dt, S) {
    acc = Math.min(acc + dt, 0.4); let moved = false; while (acc >= 1 / HZ) { acc -= 1 / HZ; tick(1 / HZ, S); moved = true; }
    const s = `${view.yaw.toFixed(3)} ${view.pitch.toFixed(3)} ${view.zoom.toFixed(3)} ${hyaw.toFixed(3)} ${hpit.toFixed(3)} ${!!held}`; if (!moved && s === sig) return false; sig = s;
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
    remove(uid) { const c = crit.get(uid); if (!c) return; if (held === c) held = null; c.node.parent?.remove(c.node); crit.delete(uid); },
    rotate(dx, dy) { if (held) { hyaw -= dx * 0.012; hpit = clamp(hpit + dy * 0.01, -1.3, 1.3); } else { view.yaw -= dx * 0.008; view.pitch = clamp(view.pitch + dy * 0.006, VIEW.p0, VIEW.p1); } },
    zoom(k) { view.zoom = clamp(view.zoom * k, 0.4, 1.4); }, resetView() { view.yaw = VIEW.yaw; view.pitch = VIEW.pitch; view.zoom = 1; },
    swapWater() { drain = 1; },
    ink(uid) { const c = crit.get(uid), p = c ? c.node.position : v1.set(0, 0.08, 0); if (c) c.startle = 1; for (let i = 0; i < 90; i++) inkP.push({ x: p.x, y: p.y, z: p.z, vx: (rng() - 0.5) * 0.4, vy: (rng() - 0.4) * 0.16, vz: (rng() - 0.5) * 0.26, t: 0 }); },
    screenOf(uid) { const c = crit.get(uid); if (!c || c.hold) return null; placeCam(); return toScreen(centre(c)); },
    probe() { const o = {}; for (const c of crit.values()) if (c.kind === 'fish' || c.kind === 'cuttle') { const P = spine(c); o[c.f.uid] = { k: c.f.id, n: P.map((q) => [q.x, q.y, q.z]), hd: c.hd, ht: c.ht, roll: c.roll, bottom: !!c.bottom }; } else o[c.f.uid] = { k: c.f.id, n: [[c.node.position.x, c.node.position.y, c.node.position.z]] }; return o; },
    tick,
    /** 점검 — 벽 밖으로 나간 등뼈 점의 가장 큰 깊이(m) */
    audit() { let worst = 0; for (const c of crit.values()) { if (c.kind !== 'fish' || c.hold || c.bottom) continue; for (const q of spine(c)) worst = Math.max(worst, -SP.sdf(q.x, Math.max(q.y, 0), q.z)); } return worst; },
    dispose() { renderer.dispose(); renderer.forceContextLoss?.(); },
  };
}
