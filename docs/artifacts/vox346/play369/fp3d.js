/* 372 시범 — 3D 1인칭 낚시 무대(three r128) · 저해상도로 그려 계단 없이 늘린다
 *  무대 = 게임 지역 설계 격자(window.FP3D_STAGE — tools/fp3d_stage_data.mjs) · 싸움 = 게임 core(window.CASTSIM.FightingPhase · FishFatigueModel · 드랙 노브)
 *  조작 = 마우스 자리 → 대의 좌우 방향 · 세운 높이 / 좌클릭 = 감기 / 휠 = 드랙 / R = 베일 / Space = 입질 걸기 */
(() => {
'use strict';
const S = window.FP3D_STAGE, C4 = window.CASTSIM, THREE = window.THREE;
const host = document.getElementById('fp3dStage');
if (!S || !THREE || !host || !C4) return;
const $ = (id) => document.getElementById(id);
const TM = S.tileM, W = S.W, H = S.H, R = S.rows;
const GW = 1280, GH = 720;
const D2R = Math.PI / 180;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap180 = (a) => ((a + 540) % 360) - 180;

// ── 고를 것(브라우저에만 기억) ──
const O = { spot: 0, turn: 0, hour: 16.6, weather: 'clear', wave: 0.6, px: 2, fish: 'porgy', cue: 'tremble', dist: 35, shadowX: 2.5 };
try { Object.assign(O, JSON.parse(localStorage.getItem('fp3d') || '{}')); } catch (e) { /* 기억 못 함 */ }
const save = () => { try { localStorage.setItem('fp3d', JSON.stringify(O)); } catch (e) { /* 기억 못 함 */ } };

/** 고기 고르기 — 오라클 싸움 프로필(basePower · 패턴 가중) · 어종군 순간가속(TUNING.fightPhys.burst) · 체형 */
const FISH = {
  porgy: { ko: '감성돔 1kg', id: 'black_porgy', kg: 1.0, lenM: 0.36, power: 0.85, pw: { jump: 0.1, dive: 0.7, lateral: 0.2 }, iv: 0.9, mf: 0.1, burst: 4.0, form: 'deepBody', line: 3, reel: 5, rodLen: 5.3, rodKg: 1.6, shape: 'deep', col: 0x2c3036 },
  yellowtail: { ko: '방어 6kg', id: 'yellowtail', kg: 6, lenM: 0.75, power: 0.95, pw: { jump: 0.2, dive: 0.25, lateral: 0.55 }, iv: 0.75, mf: 0.05, burst: 5.5, form: 'fusiform', line: 12, reel: 12, rodLen: 3.0, rodKg: 6, shape: 'torpedo', col: 0x3a4a52 },
  flatfish: { ko: '광어 2kg', id: 'flatfish', kg: 2, lenM: 0.55, power: 0.7, pw: { jump: 0.1, dive: 0.5, lateral: 0.4 }, iv: 1.0, mf: 0.1, burst: 2.0, form: 'flat', line: 6, reel: 12, rodLen: 3.6, rodKg: 3, shape: 'flat', col: 0x4a4434 },
  tuna: { ko: '참다랑어 40kg', id: 'bluefin_tuna', kg: 40, lenM: 1.4, power: 1.5, pw: { jump: 0.1, dive: 0.6, lateral: 0.3 }, iv: 0.55, mf: 0.05, burst: 5.0, form: 'fusiform', line: 40, reel: 25, rodLen: 2.4, rodKg: 20, shape: 'tuna', col: 0x1f2a3a },
};

// ── 렌더러 · 저해상도 그리기 ──
const cvs = $('fp3dC'), ovl = $('fp3dO'), ox = ovl.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
let IW = 0, IH = 0, rt = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, GW / GH, 0.1, 40000);
scene.add(camera);
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const post = new THREE.ShaderMaterial({
  uniforms: { tC: { value: null }, tD: { value: null }, res: { value: new THREE.Vector2(1, 1) }, nearF: { value: 0.1 }, farF: { value: 40000 }, levels: { value: 24 }, outline: { value: 0.55 }, dith: { value: 0.9 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `
    uniform sampler2D tC; uniform sampler2D tD; uniform vec2 res; uniform float nearF, farF, levels, outline, dith; varying vec2 vUv;
    float lin(float d){ float z=d*2.-1.; return (2.*nearF*farF)/(farF+nearF-z*(farF-nearF)); }
    float bayer(vec2 p){ vec2 q=mod(floor(p),4.); int i=int(q.x+q.y*4.);
      float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
      float r=0.; for(int k=0;k<16;k++){ if(k==i) r=m[k]; } return r/16.; }
    void main(){
      vec3 c=texture2D(tC,vUv).rgb;
      float d0=lin(texture2D(tD,vUv).r);
      vec2 px=1./res;
      float n=max(max(lin(texture2D(tD,vUv+vec2(px.x,0.)).r),lin(texture2D(tD,vUv-vec2(px.x,0.)).r)),max(lin(texture2D(tD,vUv+vec2(0.,px.y)).r),lin(texture2D(tD,vUv-vec2(0.,px.y)).r)));
      float e=(n-d0)/d0;
      if(e>0.12 && d0<2500.) c*=outline;
      float b=(bayer(gl_FragCoord.xy)-0.47)*dith;
      c=floor(c*levels+0.5+b)/levels;
      gl_FragColor=vec4(c,1.);
    }`,
  depthTest: false, depthWrite: false,
});
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));

function resize() {
  const r = host.getBoundingClientRect();
  if (r.width < 10) return;
  const px = Math.max(1, O.px | 0);
  const iw = Math.round(GW / px), ih = Math.round(GH / px);
  if (iw === IW && ih === IH) return;
  IW = iw; IH = ih;
  renderer.setSize(IW, IH, false);
  ovl.width = IW; ovl.height = IH;
  rt?.dispose();
  rt = new THREE.WebGLRenderTarget(IW, IH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rt.depthTexture = new THREE.DepthTexture(IW, IH);
  rt.depthTexture.type = THREE.UnsignedIntType;
  post.uniforms.tC.value = rt.texture; post.uniforms.tD.value = rt.depthTexture; post.uniforms.res.value.set(IW, IH);
}

// ── 무대 좌표: 1단위 = 1m · 원점 = 첫 낚시 자리 · +x = 동 · +z = 남 ──
const SP0 = S.spots[0];
const wx = (tx) => (tx - SP0.x) * TM, wz = (ty) => (ty - SP0.y) * TM;
const ch = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '~' : R[y][x]);
/** 방파제 상판 = 테트라포드('k')에서 5칸 안의 바닥 */
const nearK = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (R[y][x] === 'k') {
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) nearK[Y * W + X] = 1; }
}
const isDeck = (c, x, y) => nearK[y * W + x] && '.dDpK'.includes(c);
function tileH(x, y) {
  const c = ch(x, y);
  if (c === '~') return 0;
  if (c === 'k') return 1.2;
  if (c === 'b') return 1.8;
  if (c === 's') return 0.7;
  return isDeck(c, x, y) ? 4.0 : 2.2;
}
const groundAt = (X, Z) => tileH(Math.floor(X / TM + SP0.x), Math.floor(Z / TM + SP0.y));
const COL = { '.': 0xb3ae9f, D: 0xb3ae9f, K: 0xa9a59a, r: 0x55585e, w: 0xb2b6bc, p: 0xa39f96, d: 0x8e7a5c, c: 0x8fa85a, ',': 0x6a9a4c, f: 0x3f6a3c, t: 0x6c7668, '#': 0x6a6a70, s: 0xd8c597, b: 0x7d858c, k: 0x8a8c88 };
const DECK = 0xc4c0b2;

/** 지형 — 같은 칸 줄을 가로로 · 같은 폭 줄을 세로로 합쳐 상자 하나씩(인스턴스) */
function buildGround() {
  const rects = [];
  let open = new Map();
  for (let y = 0; y <= H; y++) {
    const runs = new Map();
    if (y < H) {
      let x = 0;
      while (x < W) {
        const c = R[y][x];
        if (c === '~' || c === 'k') { x++; continue; }
        const key = c + (isDeck(c, x, y) ? '*' : '');
        let e = x + 1;
        while (e < W && R[y][e] !== '~' && R[y][e] !== 'k' && (R[y][e] + (isDeck(R[y][e], e, y) ? '*' : '')) === key) e++;
        runs.set(`${x},${e},${key}`, { x0: x, x1: e, key, y0: y });
        x = e;
      }
    }
    const next = new Map();
    for (const [k, r] of runs) { const o = open.get(k); if (o) { next.set(k, o); open.delete(k); } else next.set(k, r); }
    for (const r of open.values()) rects.push({ ...r, y1: y });
    open = next;
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, rects.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  rects.forEach((r, i) => {
    const deck = r.key.endsWith('*'), c = r.key[0];
    const h = deck ? 4.0 : tileH(r.x0, r.y0);
    const w = (r.x1 - r.x0) * TM, d = (r.y1 - r.y0) * TM;
    m.makeScale(w, h + 6, d).setPosition(wx(r.x0) + w / 2, (h - 6) / 2, wz(r.y0) + d / 2);
    mesh.setMatrixAt(i, m);
    col.setHex(deck ? DECK : COL[c] ?? 0xa0a0a0);
    const j = 0.96 + ((r.x0 * 7 + r.y0 * 13) % 9) / 100;
    col.multiplyScalar(j);
    mesh.setColorAt(i, col);
  });
  scene.add(mesh);
  return rects.length;
}

/** 테트라포드(다리 넷 — 짧은 원뿔대) · 사석(돌덩이) */
function buildRocks() {
  const rnd = mulberry(91);
  const tet = [], rock = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = R[y][x];
    if (c === 'k') for (let i = 0; i < 5; i++) tet.push([wx(x + rnd()), 0.2 + (i % 3) * 1.25 + rnd() * 0.7, wz(y + rnd())]);
    else if (c === 'b') for (let i = 0; i < 2; i++) rock.push([wx(x + rnd()), 1.4 + rnd() * 0.8, wz(y + rnd())]);
  }
  const legs = [new THREE.Vector3(0, 1, 0)];
  for (let i = 0; i < 3; i++) { const a = i * 2 * Math.PI / 3; legs.push(new THREE.Vector3(Math.sqrt(8 / 9) * Math.cos(a), -1 / 3, Math.sqrt(8 / 9) * Math.sin(a))); }
  const leg = new THREE.CylinderGeometry(0.36, 0.7, 1.85, 6); leg.translate(0, 0.92, 0);
  const tmat = new THREE.MeshLambertMaterial({ color: 0xa8a69c });
  const meshes = legs.map(() => new THREE.InstancedMesh(leg, tmat, tet.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), L = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  tet.forEach((p, i) => {
    e.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28); q.setFromEuler(e);
    m.compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1));
    legs.forEach((d, k) => { L.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d)); meshes[k].setMatrixAt(i, m.clone().multiply(L)); });
  });
  meshes.forEach((x) => scene.add(x));
  const rg = new THREE.DodecahedronGeometry(1.1, 0);
  const rm = new THREE.InstancedMesh(rg, new THREE.MeshLambertMaterial({ color: 0x7a8088 }), rock.length);
  rock.forEach((p, i) => { e.set(rnd() * 6, rnd() * 6, rnd() * 6); q.setFromEuler(e); const s = 0.8 + rnd() * 0.6; m.compose(new THREE.Vector3(...p), q, new THREE.Vector3(s, s * 0.7, s)); rm.setMatrixAt(i, m); });
  scene.add(rm);
  return tet.length;
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 건물 — 벽 네 면 · 지붕(한 덩어리) · 창 그림은 3m × 3.3m 칸 되풀이(낮 = 어두운 유리 · 밤 = 켜진 창 일부) */
const winTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const e = document.createElement('canvas'); e.width = e.height = 128; const h = e.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); h.fillStyle = '#000'; h.fillRect(0, 0, 128, 128);
  const rnd = mulberry(7);
  for (let cy = 0; cy < 8; cy++) for (let cx = 0; cx < 8; cx++) {
    if (cx === 0 && cy === 0) continue;
    const X = cx * 16, Y = cy * 16;
    g.fillStyle = '#4c5866'; g.fillRect(X + 4, Y + 5, 9, 7);
    g.fillStyle = '#7d8a98'; g.fillRect(X + 4, Y + 5, 9, 1);
    if (rnd() < 0.34) { h.fillStyle = rnd() < 0.7 ? '#ffd890' : '#cfe4ff'; h.fillRect(X + 4, Y + 5, 9, 7); }
  }
  const mk = (cv) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; return t; };
  return { map: mk(c), emi: mk(e) };
})();
let bldMat = null;
function buildBuildings() {
  const P = [], N = [], U = [], Cc = [];
  const WALL = [[0xd8cfc0, 0xc9b8a0, 0xe2dbcf, 0xbfae94, 0xcdd4da, 0xd9d2c4], [0xe6e2da, 0xd0c8bc], [0xe0c8a8, 0xd8d0c0, 0xc8d8d0], [0xd0d0cc, 0xe0dad0]];
  const ROOF = [0x5f7f6a, 0x6a7f9a, 0x9a5a48, 0x8a8a86, 0x4f6f8a, 0x7a7266];
  const col = new THREE.Color();
  const quad = (a, b, c, d, n, uvs, hex) => {
    for (const [p, uv] of [[a, uvs[0]], [b, uvs[1]], [c, uvs[2]], [a, uvs[0]], [c, uvs[2]], [d, uvs[3]]]) { P.push(...p); N.push(...n); U.push(...uv); col.setHex(hex); Cc.push(col.r, col.g, col.b); }
  };
  for (const [bx, by, bw, bd, fl, kind, seed, lm] of S.buildings) {
    const g = tileH(bx, by + bd - 1) > 3 ? 4 : 2.2;
    const x0 = wx(bx) + 0.4, x1 = wx(bx + bw) - 0.4, z0 = wz(by) + 0.4, z1 = wz(by + bd) - 0.4;
    const top = g + fl * 3.3 + (lm ? 1.5 : 0.4);
    const pal = kind <= 1 ? WALL[kind] : kind <= 5 ? WALL[2] : WALL[3];
    const wc = pal[seed % pal.length], rc = ROOF[(seed >> 2) % ROOF.length];
    const ou = (seed % 8) / 8, ov = ((seed >> 3) % 8) / 8;
    const v0 = ov, v1 = ov + (top - g) / 3.3;
    let u = ou;
    const wall = (a, b, n) => { const len = Math.hypot(b[0] - a[0], b[2] - a[2]) / 3; quad([a[0], g, a[2]], [b[0], g, b[2]], [b[0], top, b[2]], [a[0], top, a[2]], n, [[u, v0], [u + len, v0], [u + len, v1], [u, v1]], wc); u += len; };
    wall([x0, 0, z1], [x1, 0, z1], [0, 0, 1]);
    wall([x1, 0, z1], [x1, 0, z0], [1, 0, 0]);
    wall([x1, 0, z0], [x0, 0, z0], [0, 0, -1]);
    wall([x0, 0, z0], [x0, 0, z1], [-1, 0, 0]);
    const ru = [[0.02, 0.02], [0.05, 0.02], [0.05, 0.05], [0.02, 0.05]];
    quad([x0, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0], [0, 1, 0], ru, rc);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  bldMat = new THREE.MeshLambertMaterial({ map: winTex.map, emissiveMap: winTex.emi, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
  scene.add(new THREE.Mesh(geo, bldMat));
}

/** 등대 — 빨강 · 초록 · 하양(속초등대) · 등명기는 밤에 깜박 */
const beacons = [];
function buildLights() {
  for (const l of S.lights) {
    const col = { red: 0xc8372d, green: 0x3a8a4a, white: 0xe8e6e0 }[l.colour] ?? 0xe8e6e0;
    const g = tileH(Math.floor(l.x), Math.floor(l.y));
    const hgt = l.kind === 'beacon' ? 5 : l.name === '속초등대' ? 14 : 11;
    const base = l.name === '속초등대' ? g + 18 : g;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.7, hgt, 10), new THREE.MeshLambertMaterial({ color: col }));
    tower.position.set(wx(l.x + 0.5), base + hgt / 2, wz(l.y + 0.5));
    scene.add(tower);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.4, 10), new THREE.MeshLambertMaterial({ color: 0x2a2e34 }));
    cap.position.set(tower.position.x, base + hgt + 0.2, tower.position.z); scene.add(cap);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 8), new THREE.MeshBasicMaterial({ color: 0x33373c }));
    lamp.position.set(tower.position.x, base + hgt + 1.1, tower.position.z); scene.add(lamp);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.9, 8), new THREE.MeshLambertMaterial({ color: col }));
    roof.position.set(tower.position.x, base + hgt + 2.2, tower.position.z); scene.add(roof);
    beacons.push({ lamp, on: new THREE.Color({ red: 0xff4a3a, green: 0x5aff7a, white: 0xfff4c0 }[l.colour] ?? 0xfff4c0), period: l.colour === 'white' ? 10 : 4, phase: (l.x % 7) * 0.3 });
  }
  // 속초등대는 바위 언덕 위(영금정) — 언덕 하나
  const sk = S.lights.find((l) => l.name === '속초등대');
  if (sk) { const hill = new THREE.Mesh(new THREE.ConeGeometry(55, 22, 9), new THREE.MeshLambertMaterial({ color: 0x5a6a50 })); hill.position.set(wx(sk.x + 0.5), 2.2 + 9, wz(sk.y + 0.5)); scene.add(hill); }
}

/** 소품 — 나무 · 가로등 · 배 · 부표 · 바위 · 차 · 깃발(무리마다 인스턴스) */
const lampHeads = [];
let lampMat = null;
const boats = [];
function buildProps() {
  const ids = S.propIds;
  const groups = {};
  for (const [k, x, y] of S.props) (groups[ids[k]] ??= []).push([x, y]);
  const rnd = mulberry(5);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  const inst = (geo, mat, pts, place, colorOf) => {
    if (!pts?.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
    pts.forEach((p, i) => { place(p, m); mesh.setMatrixAt(i, m); if (colorOf) { col.setHex(colorOf(i)); mesh.setColorAt(i, col); } });
    scene.add(mesh); return mesh;
  };
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const at = (p, y, s = 1, yaw = 0, sy = s) => { e.set(0, yaw, 0); q.setFromEuler(e); m.compose(new THREE.Vector3(wx(p[0]), y, wz(p[1])), q, new THREE.Vector3(s, sy, s)); };
  const g0 = (p) => tileH(Math.floor(p[0]), Math.floor(p[1]));
  const trees = [...(groups.streettree || []), ...(groups.tree || []), ...(groups.tree2 || []), ...(groups.tree_m1 || [])];
  const trunk = new THREE.CylinderGeometry(0.14, 0.2, 2.2, 5); trunk.translate(0, 1.1, 0);
  inst(trunk, lam(0x5a4030), trees, (p) => at(p, g0(p)));
  const crown = new THREE.IcosahedronGeometry(1.6, 0); crown.translate(0, 3.2, 0);
  const greens = [0x4f7a3a, 0x5c8a40, 0x456c34, 0x6a8a44];
  inst(crown, lam(0xffffff), trees, (p) => at(p, g0(p), 0.8 + rnd() * 0.5, rnd() * 6), () => greens[(rnd() * 4) | 0]);
  const pine = new THREE.ConeGeometry(1.3, 4.5, 6); pine.translate(0, 3.0, 0);
  inst(pine, lam(0x2f5a34), groups.pine, (p) => at(p, g0(p), 0.8 + rnd() * 0.6, rnd() * 6));
  const bush = new THREE.IcosahedronGeometry(0.8, 0); bush.translate(0, 0.5, 0);
  inst(bush, lam(0x55803e), groups.bush, (p) => at(p, g0(p), 0.8 + rnd() * 0.5, rnd() * 6, 0.7));
  const pole = new THREE.BoxGeometry(0.14, 6, 0.14); pole.translate(0, 3, 0);
  inst(pole, lam(0x5d6266), groups.lamp, (p) => at(p, g0(p)));
  lampMat = new THREE.MeshBasicMaterial({ color: 0x8a8e90 });
  const head = new THREE.BoxGeometry(0.5, 0.18, 0.3); head.translate(0, 6, 0);
  inst(head, lampMat, groups.lamp, (p) => at(p, g0(p)));
  const rockG = new THREE.DodecahedronGeometry(1.2, 0);
  inst(rockG, lam(0x6e7276), [...(groups.searock || []), ...(groups.boulder || [])], (p) => at(p, Math.max(0.3, g0(p)), 0.7 + rnd() * 0.8, rnd() * 6, 0.6));
  const car = new THREE.BoxGeometry(1.8, 1.4, 4.3); car.translate(0, 0.7, 0);
  const cars = [0xe8e8e8, 0x303438, 0x8a9096, 0x9a2a2a, 0x2a4a7a, 0xd8d0b8];
  inst(car, lam(0xffffff), groups.car, (p) => at(p, g0(p), 1, ((rnd() * 2) | 0) * Math.PI / 2), () => cars[(rnd() * cars.length) | 0]);
  const small = new THREE.BoxGeometry(1, 1, 1); small.translate(0, 0.5, 0);
  inst(small, lam(0x8a6a4a), [...(groups.crate || []), ...(groups.netpile || []), ...(groups.bench || [])], (p) => at(p, g0(p), 1.1, rnd() * 6, 0.7));
  const flagG = new THREE.BoxGeometry(0.06, 4, 0.06); flagG.translate(0, 2, 0);
  inst(flagG, lam(0xdadada), [...(groups.flag || []), ...(groups.flag_b || []), ...(groups.flag_y || [])], (p) => at(p, g0(p)));
  // 배 · 부표 — 물 위(파도대로 오르내림)
  const hull = new THREE.BoxGeometry(2.2, 1.2, 7); hull.translate(0, 0.3, 0);
  const cabin = new THREE.BoxGeometry(1.6, 1.5, 2.2); cabin.translate(0, 1.6, 0.8);
  const bl = groups.boat || [];
  const hm = inst(hull, lam(0xffffff), bl, () => {}, (i) => [0xf0f0ec, 0x2a5a9a, 0xe8e4d8, 0x3a7a5a][i % 4]);
  const cm = inst(cabin, lam(0xe8e6e0), bl, () => {});
  bl.forEach((p, i) => boats.push({ mesh: [hm, cm], i, x: wx(p[0]), z: wz(p[1]), yaw: rnd() * 6.28, kind: 'boat' }));
  const buoyG = new THREE.SphereGeometry(0.45, 6, 4);
  const bu = [...(groups.buoys || []), ...(groups.buoy || []), ...(groups.buoy_y || [])];
  const bm = inst(buoyG, lam(0xffffff), bu, () => {}, (i) => (i % 3 ? 0xe8702a : 0xf0c830));
  bu.forEach((p, i) => boats.push({ mesh: [bm], i, x: wx(p[0]), z: wz(p[1]), yaw: 0, kind: 'buoy' }));
}

/** 먼 산 — 서쪽 설악(먼 띠) · 시가지 뒤 낮은 산(가까운 띠) */
const hillMats = [];
function buildMountains() {
  const ring = (R0, a0, a1, hf, colr, seed) => {
    const rnd = mulberry(seed), N = 220, pos = [];
    const ph = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i <= N; i++) {
      const az = lerp(a0, a1, i / N), r = az * D2R;
      const y = hf(az) * (0.75 + 0.25 * Math.sin(az * 0.21 + ph[0])) + 40 * Math.sin(az * 1.7 + ph[1]) * Math.sin(az * 0.9 + ph[2]) + 18 * Math.sin(az * 4.3 + ph[3]);
      const X = Math.sin(r) * R0, Z = -Math.cos(r) * R0;
      pos.push([X, Math.max(5, y), Z]);
    }
    const P = [];
    for (let i = 0; i < N; i++) {
      const a = pos[i], b = pos[i + 1];
      P.push(a[0], -80, a[2], b[0], -80, b[2], b[0], b[1], b[2], a[0], -80, a[2], b[0], b[1], b[2], a[0], a[1], a[2]);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const mat = new THREE.MeshBasicMaterial({ color: colr, side: THREE.DoubleSide, fog: true });
    hillMats.push({ mat, base: new THREE.Color(colr) });
    scene.add(new THREE.Mesh(geo, mat));
  };
  // 설악 — 대청봉 1,708m 서남서 약 17km · 울산바위 서쪽 약 9km
  ring(16000, 175, 360, (az) => 300 + 1250 * Math.exp(-(((az - 248) / 38) ** 2)) + 520 * Math.exp(-(((az - 290) / 14) ** 2)), 0x55667c, 3);
  ring(4200, 190, 365, (az) => 90 + 160 * Math.exp(-(((az - 300) / 40) ** 2)) + 90 * Math.exp(-(((az - 220) / 25) ** 2)), 0x3c5446, 11);
}

// ── 하늘 ──
const sky = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, night: { value: 0 }, cloud: { value: 0 } },
  vertexShader: 'varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
  fragmentShader: `
    uniform vec3 zen, hor, sunDir, sunCol; uniform float night, cloud; varying vec3 vW;
    float hash(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
    void main(){
      vec3 d=normalize(vW-cameraPosition);
      float t=pow(max(d.y,0.),0.55);
      vec3 c=mix(hor,zen,t);
      if(d.y<0.) c=hor*0.92;
      float s=max(dot(d,sunDir),0.);
      c+=sunCol*(pow(s,600.)*3.*(1.-cloud)+pow(s,12.)*0.35*(1.-cloud*0.6));
      float band=sin(d.x*9.+d.z*5.)*sin(d.y*40.+d.x*3.);
      c=mix(c,mix(hor,vec3(0.6),0.5)*0.95,cloud*smoothstep(0.,0.9,band*0.5+0.5)*smoothstep(0.,0.15,d.y)*0.6);
      if(night>0.5 && d.y>0.05 && hash(floor(d*480.))>0.9975) c+=vec3(0.7)*(night-0.5)*2.*(1.-cloud);
      gl_FragColor=vec4(c,1.);
    }`,
}));
scene.add(sky);

// ── 바다 — 파도(사인 넷 · 바람 · 너울) · 물가 거품(땅까지 거리) · 하늘 반사 · 해 반짝임 ──
const foamTex = (() => {
  const dist = new Uint8Array(W * H).fill(255), qx = new Int32Array(W * H), qy = new Int32Array(W * H);
  let qh = 0, qt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (R[y][x] !== '~') { dist[y * W + x] = R[y][x] === 'k' ? 1 : 0; qx[qt] = x; qy[qt++] = y; }
  while (qh < qt) {
    const x = qx[qh], y = qy[qh++], d = dist[y * W + x];
    if (d >= 24) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H || dist[Y * W + X] <= d + 1) continue;
      dist[Y * W + X] = d + 1; qx[qt] = X; qy[qt++] = Y;
    }
  }
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const v = Math.min(255, dist[i] * 10); data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
})();
const WAVES = [[0.96, 0.28, 0.09, 0.42], [0.7, 0.71, 0.21, 0.22], [0.2, 0.98, 0.37, 0.12], [-0.5, 0.86, 0.71, 0.06]];
const waterU = {
  uTime: { value: 0 }, uAmp: { value: 0.6 }, uWind: { value: new THREE.Vector2(1, 0) },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uZen: { value: new THREE.Color() },
  uDeep: { value: new THREE.Color(0x1e4f86) }, uShallow: { value: new THREE.Color(0x2f8a96) }, uAmb: { value: 0.6 },
  uFoam: { value: foamTex }, uOrigin: { value: new THREE.Vector2(wx(0), wz(0)) }, uSize: { value: new THREE.Vector2(W * TM, H * TM) },
  fogColor: { value: new THREE.Color() }, fogNear: { value: 600 }, fogFar: { value: 26000 }, uRain: { value: 0 },
};
const waveGLSL = `
  uniform float uTime, uAmp; uniform vec2 uWind;
  vec3 waveAt(vec2 p){
    float h=0.; vec2 g=vec2(0.);
    vec4 W[4]; ${WAVES.map((w, i) => `W[${i}]=vec4(${w.map((v) => v.toFixed(3)).join(',')});`).join(' ')}
    for(int i=0;i<4;i++){
      vec2 d=normalize(vec2(W[i].x*uWind.x-W[i].y*uWind.y, W[i].x*uWind.y+W[i].y*uWind.x));
      float k=W[i].z, a=W[i].w*uAmp, w=sqrt(9.8*k);
      float ph=dot(d,p)*k-w*uTime+float(i)*1.7;
      h+=a*sin(ph); g+=a*k*cos(ph)*d;
    }
    return vec3(h,g);
  }`;
function waveAtJS(x, z, t) {
  let h = 0; const wd = waterU.uWind.value;
  WAVES.forEach((W4, i) => {
    let dx = W4[0] * wd.x - W4[1] * wd.y, dz = W4[0] * wd.y + W4[1] * wd.x; const n = Math.hypot(dx, dz); dx /= n; dz /= n;
    const k = W4[2], a = W4[3] * waterU.uAmp.value, w = Math.sqrt(9.8 * k);
    h += a * Math.sin((dx * x + dz * z) * k - w * t + i * 1.7);
  });
  return h;
}
const waterMat = (amp) => new THREE.ShaderMaterial({
  uniforms: amp ? waterU : { ...waterU, uAmp: { value: 0 } },
  vertexShader: waveGLSL + `
    varying vec3 vW;
    void main(){ vec4 w=modelMatrix*vec4(position,1.); vec3 h=waveAt(w.xz); w.y+=h.x; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: waveGLSL + `
    uniform vec3 uSun, uSunCol, uHor, uZen, uDeep, uShallow, fogColor; uniform float uAmb, fogNear, fogFar, uRain;
    uniform sampler2D uFoam; uniform vec2 uOrigin, uSize; varying vec3 vW;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
    void main(){
      vec3 hw=waveAt(vW.xz);
      float fd=length(cameraPosition-vW);
      float nf=1.-smoothstep(120.,900.,fd)*0.85;
      vec3 n=normalize(vec3(-hw.y*nf,1.,-hw.z*nf));
      vec3 v=normalize(cameraPosition-vW);
      vec2 uv=(vW.xz-uOrigin)/uSize;
      float dist=(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)?24.:texture2D(uFoam,uv).r*25.5;
      vec3 base=mix(uShallow,uDeep,smoothstep(0.,10.,dist));
      float lit=uAmb+max(dot(n,uSun),0.)*0.5;
      vec3 c=base*lit;
      float fr=0.04+0.75*pow(1.-max(dot(n,v),0.),4.);
      vec3 refl=mix(uHor,uZen,clamp(reflect(-v,n).y*1.5,0.,1.));
      c=mix(c,refl,fr);
      vec3 nS=normalize(vec3(-hw.y,1.,-hw.z));
      float sp=pow(max(dot(reflect(-v,nS),uSun),0.),2500.);
      float gl=pow(max(dot(reflect(-v,nS),uSun),0.),300.)*step(0.82,hash(floor(vW.xz*2.)+floor(uTime*6.)));
      c+=uSunCol*(smoothstep(0.2,0.45,sp)*1.3+gl*1.2);
      float f=0.;
      if(dist<3.5){ float r=sin(dist*5.2-uTime*1.6+hash(floor(vW.xz*0.5))*0.6); f=step(0.6,r)*smoothstep(3.5,0.8,dist)*0.8; f=max(f,smoothstep(0.7,0.2,dist)*step(0.45,hash(floor(vW.xz*1.5)+floor(uTime*3.))))*1.; }
      if(uAmp>1.2 && hw.x>uAmp*0.62 && hash(floor(vW.xz*0.6)+floor(uTime*0.7))>0.8) f=max(f,0.7*smoothstep(400.,60.,fd));
      c=mix(c,vec3(0.92,0.95,0.96)*(uAmb+0.35),clamp(f,0.,1.)*0.85);
      if(uRain>0.){ float rr=hash(floor(vW.xz*3.)+floor(uTime*8.)); c+=step(0.985,rr)*0.25*uRain; }
      c=mix(c,fogColor,smoothstep(fogNear,fogFar,fd));
      gl_FragColor=vec4(c,1.);
    }`,
});
const seaNear = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000, 400, 400), waterMat(true));
seaNear.rotation.x = -Math.PI / 2; seaNear.position.y = 0.0; scene.add(seaNear);
const seaMid = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 240, 240), waterMat(true));
seaMid.rotation.x = -Math.PI / 2; seaMid.position.y = -0.25; scene.add(seaMid);
const seaFar = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000, 1, 1), waterMat(false));
seaFar.rotation.x = -Math.PI / 2; seaFar.position.y = -0.4; scene.add(seaFar);

// ── 빛 ──
const amb = new THREE.HemisphereLight(0xffffff, 0x445566, 0.6);
const sun = new THREE.DirectionalLight(0xffffff, 0.8);
scene.add(amb, sun);
scene.fog = new THREE.Fog(0xb4d2ea, 600, 26000);

// ── 비 ──
const rain = (() => {
  const N = 900, P = new Float32Array(N * 6);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8d2dc, transparent: true, opacity: 0.55, fog: false }));
  m.frustumCulled = false; m.visible = false; scene.add(m);
  const drops = Array.from({ length: N }, () => ({ x: (Math.random() - 0.5) * 60, y: Math.random() * 30, z: (Math.random() - 0.5) * 60 }));
  return { m, P, g, drops };
})();

// ── 시각 · 날씨 → 해 · 하늘 · 빛 ──
const KEY = [
  { el: 25, zen: 0x3f7fd0, hor: 0xb4d2ea, sun: 0xfff4e0, ai: 0.55, si: 0.75 },
  { el: 8, zen: 0x4a74b8, hor: 0xe8c9a0, sun: 0xffd8a0, ai: 0.55, si: 0.75 },
  { el: 1, zen: 0x5a5e9a, hor: 0xf09a5a, sun: 0xff9a50, ai: 0.45, si: 0.5 },
  { el: -5, zen: 0x2a2f5a, hor: 0x9a5068, sun: 0xc06040, ai: 0.3, si: 0.0 },
  { el: -14, zen: 0x060a18, hor: 0x141c30, sun: 0x000000, ai: 0.16, si: 0.0 },
];
function sunAt(h) {
  const r0 = 7.4, s0 = 17.25;
  let el;
  if (h >= r0 && h <= s0) el = 31 * Math.sin(Math.PI * (h - r0) / (s0 - r0));
  else { const nh = h > s0 ? h - s0 : h + 24 - s0; el = -40 * Math.sin(Math.PI * nh / (24 - (s0 - r0))); }
  const az = 118 + (h - r0) / (s0 - r0) * 124;
  return { el, az };
}
let nightK = 0;
function applySky() {
  const { el, az } = sunAt(O.hour);
  let a = KEY[KEY.length - 1], b = a, t = 0;
  for (let i = 0; i < KEY.length - 1; i++) if (el <= KEY[i].el && el >= KEY[i + 1].el) { a = KEY[i]; b = KEY[i + 1]; t = (KEY[i].el - el) / (KEY[i].el - KEY[i + 1].el); break; }
  if (el > KEY[0].el) { a = b = KEY[0]; t = 0; }
  const mix = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), t);
  const zen = mix(a.zen, b.zen), hor = mix(a.hor, b.hor), sc = mix(a.sun, b.sun);
  let ai = lerp(a.ai, b.ai, t), si = lerp(a.si, b.si, t);
  const cloud = O.weather === 'clear' ? 0 : O.weather === 'cloudy' ? 0.75 : 1;
  const grey = new THREE.Color(0x9aa2aa).multiplyScalar(0.25 + 0.75 * cl((el + 10) / 30, 0, 1));
  zen.lerp(grey, cloud * 0.7); hor.lerp(grey, cloud * 0.6);
  si *= 1 - cloud * 0.8; ai = ai * (1 - cloud * 0.15) + cloud * 0.08;
  nightK = cl((2 - el) / 8, 0, 1);
  const sd = new THREE.Vector3(Math.sin(az * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), -Math.cos(az * D2R) * Math.cos(el * D2R));
  sky.material.uniforms.zen.value.copy(zen); sky.material.uniforms.hor.value.copy(hor); sky.material.uniforms.sunDir.value.copy(sd);
  sky.material.uniforms.sunCol.value.copy(sc).multiplyScalar(el > -3 ? 1 : 0); sky.material.uniforms.night.value = nightK; sky.material.uniforms.cloud.value = cloud;
  sun.position.copy(el > 0 ? sd : new THREE.Vector3(0.3, 0.8, 0.2)).multiplyScalar(100);
  sun.color.copy(el > 0 ? sc : new THREE.Color(0x8aa0d0)); sun.intensity = el > 0 ? si : 0.12 * (1 - cloud);
  amb.color.copy(zen).lerp(new THREE.Color(0xffffff), 0.45); amb.groundColor.copy(hor).multiplyScalar(0.5); amb.intensity = ai + 0.05;
  scene.fog.color.copy(hor);
  const rainy = O.weather === 'rain';
  scene.fog.near = rainy ? 60 : cloud ? 300 : 600; scene.fog.far = rainy ? 2600 : cloud ? 12000 : 26000;
  waterU.fogColor.value.copy(hor); waterU.fogNear.value = scene.fog.near; waterU.fogFar.value = scene.fog.far;
  waterU.uSun.value.copy(el > 0 ? sd : new THREE.Vector3(0.3, 0.8, 0.2).normalize()); waterU.uSunCol.value.copy(sc).multiplyScalar(el > 0 ? 1 - cloud * 0.9 : 0.05);
  waterU.uHor.value.copy(hor); waterU.uZen.value.copy(zen); waterU.uAmb.value = ai * 0.9 + 0.1; waterU.uRain.value = rainy ? 1 : 0;
  waterU.uDeep.value.setHex(0x1e4f86).multiplyScalar(0.35 + 0.65 * (1 - nightK)).lerp(new THREE.Color(0x4a5660), cloud * 0.4);
  waterU.uShallow.value.setHex(0x2f8a96).multiplyScalar(0.35 + 0.65 * (1 - nightK)).lerp(new THREE.Color(0x5a6a6a), cloud * 0.4);
  if (bldMat) bldMat.emissiveIntensity = nightK * 0.9;
  if (lampMat) lampMat.color.setHex(nightK > 0.4 ? 0xffe0a0 : 0x8a8e90);
  hillMats.forEach((h) => h.mat.color.copy(h.base).multiplyScalar(0.3 + 0.7 * (1 - nightK)).lerp(hor, 0.15));
  rain.m.visible = rainy;
  waterU.uAmp.value = O.wave * (rainy ? 1.2 : 1);
}

// ── 내 몸(카메라에 붙음) — 손 · 소매 · 대 · 릴 · 줄 ──
const rig = {};
function buildRig() {
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  rig.segs = 18;
  rig.rod = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), lam(0x26292e), rig.segs);
  rig.rod.frustumCulled = false; scene.add(rig.rod);
  rig.rodLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: rig.segs + 1 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0x1c1f24 }));
  rig.rodLine.frustumCulled = false; scene.add(rig.rodLine);
  rig.guides = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.25, 4, 8), lam(0x9aa0a6), 6);
  rig.guides.frustumCulled = false; scene.add(rig.guides);
  rig.grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.017, 0.42, 8), lam(0x1e1e20)); scene.add(rig.grip);
  // 스피닝 릴(로컬: +y = 대 쪽 · -z = 대 끝 쪽 · -x = 핸들 쪽) — 다리 · 몸통 · 로터 · 스풀(감긴 줄) · 베일 · 핸들 · 드랙 노브
  rig.reel = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; rig.reel.add(m); return m; };
  const gm = lam(0x4a5058), dk = lam(0x262a30), gold = lam(0xc9a24a), lineC = lam(0xdfe6ea);
  add(new THREE.BoxGeometry(0.012, 0.012, 0.06), gm, 0, -0.004, 0);
  add(new THREE.BoxGeometry(0.01, 0.045, 0.016), gm, 0, -0.028, 0.004);
  add(new THREE.BoxGeometry(0.032, 0.04, 0.046), gm, 0, -0.064, 0.012);
  add(new THREE.BoxGeometry(0.036, 0.008, 0.05), gold, 0, -0.044, 0.012);
  add(new THREE.CylinderGeometry(0.024, 0.02, 0.026, 10), dk, 0, -0.064, -0.024, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.027, 0.027, 0.006, 12), gold, 0, -0.064, -0.04, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.021, 0.021, 0.022, 12), lineC, 0, -0.064, -0.054, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.026, 0.026, 0.005, 12), gold, 0, -0.064, -0.067, Math.PI / 2);
  rig.knob = add(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8), lam(0xe0c070), 0, -0.064, -0.076, Math.PI / 2);
  rig.bail = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0025, 4, 12, Math.PI), lam(0xd8dce0));
  rig.bail.position.set(0, -0.064, -0.05); rig.reel.add(rig.bail);
  rig.handle = new THREE.Group(); rig.handle.position.set(-0.02, -0.064, 0.016);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.008), gm); arm.position.set(-0.006, 0.025, 0); rig.handle.add(arm);
  const kn = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.014), dk); kn.position.set(-0.018, 0.05, 0); rig.handle.add(kn);
  rig.handleKnob = kn; rig.reel.add(rig.handle);
  rig.reel.scale.setScalar(1.45);
  scene.add(rig.reel);
  // 손 · 소매 — 복셀 손(손가락 넷이 대를 감싸고 엄지는 대 위) · 남색 소매
  const skin = lam(0xd9a47a), skinD = lam(0xb98460), sleeve = lam(0x2b3a55);
  rig.handR = new THREE.Group();
  const hb = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); rig.handR.add(m); };
  for (let i = 0; i < 4; i++) hb(new THREE.BoxGeometry(0.03, 0.02, 0.019), i % 2 ? skinD : skin, -0.004, -0.014, -0.03 + i * 0.02);
  hb(new THREE.BoxGeometry(0.02, 0.05, 0.08), skin, 0.024, 0.002, 0.0);
  hb(new THREE.BoxGeometry(0.016, 0.014, 0.05), skin, 0.004, 0.018, -0.03);
  hb(new THREE.BoxGeometry(0.06, 0.06, 0.04), sleeve, 0.02, -0.005, 0.07);
  scene.add(rig.handR);
  rig.armR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1), sleeve); scene.add(rig.armR);
  rig.handL = new THREE.Group();
  const lb = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); rig.handL.add(m); };
  lb(new THREE.BoxGeometry(0.04, 0.045, 0.04), skin, -0.012, 0, 0);
  for (let i = 0; i < 3; i++) lb(new THREE.BoxGeometry(0.012, 0.016, 0.03), i % 2 ? skinD : skin, 0.012, 0.016 - i * 0.016, 0.004);
  scene.add(rig.handL);
  rig.armL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1), sleeve); scene.add(rig.armL);
  rig.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 33 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xe8eef2 }));
  rig.line.frustumCulled = false; scene.add(rig.line);
  // 찌(기다리는 동안)
  rig.float = new THREE.Group();
  const ft = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), lam(0xe8402a)); ft.position.y = 0.04; rig.float.add(ft);
  const fb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), lam(0xf0f0e8)); fb.position.y = -0.02; rig.float.add(fb);
  const fs = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 4), lam(0xf0c830)); fs.position.y = 0.17; rig.float.add(fs);
  scene.add(rig.float);
}
/** 한 상자를 a → b로 뻗친다(굵기 t) */
function stretch(mesh, a, b, t) {
  const d = b.clone().sub(a), len = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  mesh.scale.set(t, t, len);
}

// ── 고기 그림자 · 뛰는 고기 · 물보라 ──
function silhouette(shape, side) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath();
  if (!side) {
    if (shape === 'flat') { g.ellipse(30, 16, 22, 12, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(50, 16); g.lineTo(62, 9); g.lineTo(62, 23); g.fill(); }
    else { const w = shape === 'deep' ? 6 : shape === 'tuna' ? 8 : 5; g.ellipse(28, 16, 22, w, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(48, 16); g.lineTo(60, 9); g.lineTo(57, 16); g.lineTo(60, 23); g.fill(); g.fillRect(20, 16 - w - 3, 6, w * 2 + 6); }
  } else {
    const hgt = shape === 'deep' ? 11 : shape === 'flat' ? 9 : shape === 'tuna' ? 9 : 7;
    g.ellipse(28, 16, 22, hgt, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(48, 16); g.lineTo(62, 5); g.lineTo(58, 16); g.lineTo(62, 27); g.fill();
    g.beginPath(); g.moveTo(22, 16 - hgt + 1); g.lineTo(34, 16 - hgt - 6); g.lineTo(38, 16 - hgt + 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; return t;
}
const shadowMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { map: { value: null }, alpha: { value: 0.5 }, col: { value: new THREE.Color(0x050c14) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D map; uniform float alpha; uniform vec3 col; varying vec2 vUv;
    float b4(vec2 p){ vec2 q=mod(floor(p),2.); return (q.x*2.+q.y*3.-q.x*q.y*4.)/4.+0.125; }
    void main(){ float m=texture2D(map,vUv).a; if(m<0.5 || alpha<b4(gl_FragCoord.xy)) discard; gl_FragColor=vec4(col,1.); }`,
});
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), shadowMat);
const massTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 16, 15, 9, 0, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; return t; })();
const massMat = shadowMat.clone(); massMat.uniforms.map.value = massTex; massMat.uniforms.col.value = new THREE.Color(0x123048);
const mass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), massMat); mass.matrixAutoUpdate = false; mass.visible = false; mass.renderOrder = 1; shadow.renderOrder = 2;
scene.add(mass);
shadow.rotation.x = -Math.PI / 2; shadow.visible = false; scene.add(shadow);
const jumper = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.5, color: 0x9aa4ac, side: THREE.DoubleSide }));
jumper.visible = false; scene.add(jumper);
const splash = (() => {
  const N = 120, g = new THREE.BufferGeometry(), P = new Float32Array(N * 3);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xf2f6f8, size: 2, sizeAttenuation: false }));
  pts.frustumCulled = false; scene.add(pts);
  return { pts, P, g, list: [] };
})();
function burst(x, z, n, power) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * power; splash.list.push({ x, y: 0.1, z, vx: Math.cos(a) * s, vy: 1.5 + Math.random() * power * 1.5, vz: Math.sin(a) * s, life: 1 }); }
  if (splash.list.length > 120) splash.list.splice(0, splash.list.length - 120);
  sfx('splash', power);
}

// ── 소리(WebAudio — 「소리 켜기」를 누른 뒤에만) ──
let AC = null, nodes = null;
function audioOn() {
  if (AC) { AC.state === 'suspended' ? AC.resume() : AC.suspend(); return AC.state !== 'running'; }
  AC = new (window.AudioContext || window.webkitAudioContext)();
  const noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const noise = (f, q, type = 'bandpass') => { const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const b = AC.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(AC.destination); s.start(); return { b, g }; };
  const drag = noise(3200, 6);
  const sea = noise(500, 0.7, 'lowpass');
  const strain = (() => { const o = AC.createOscillator(); o.type = 'sine'; o.frequency.value = 900; const g = AC.createGain(); g.gain.value = 0; o.connect(g); g.connect(AC.destination); o.start(); return { o, g }; })();
  nodes = { drag, sea, strain, noiseBuf };
  return true;
}
function sfx(kind, v = 1) {
  if (!AC || AC.state !== 'running') return;
  const t = AC.currentTime;
  if (kind === 'click') { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = 1800 + v * 600; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.025); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + 0.03); }
  if (kind === 'splash') { const s = AC.createBufferSource(); s.buffer = nodes.noiseBuf; const b = AC.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 1400; const g = AC.createGain(); g.gain.setValueAtTime(0.25 * Math.min(1, v), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); s.connect(b); b.connect(g); g.connect(AC.destination); s.start(t, Math.random()); s.stop(t + 0.5); }
}
function sfxTick(slipKg, tensionFrac, reeling) {
  if (!AC || AC.state !== 'running') return;
  const t = AC.currentTime;
  nodes.drag.g.gain.setTargetAtTime(slipKg > 0 ? Math.min(0.22, 0.05 + slipKg * 0.04) : 0, t, 0.03);
  nodes.drag.b.frequency.setTargetAtTime(2200 + Math.min(3, slipKg) * 900, t, 0.05);
  nodes.sea.g.gain.setTargetAtTime(0.03 + O.wave * 0.03 + (O.weather === 'rain' ? 0.05 : 0), t, 0.3);
  const st = O.cue === 'bend' ? 0 : cl((tensionFrac - 0.8) / 0.2, 0, 1);
  nodes.strain.g.gain.setTargetAtTime(st * 0.05, t, 0.05);
  nodes.strain.o.frequency.setTargetAtTime(700 + st * 600 + Math.sin(t * 40) * 30, t, 0.02);
  if (reeling) { rig.clickAcc = (rig.clickAcc || 0) + 1; if (rig.clickAcc % 4 === 0) sfx('click', 0.3); }
}

// ── 싸움(게임 core) ──
const F = { on: false, fight: null, fat: null, last: null, st: null, bear: 0, dist: 30, d0: 30, depth: 1.2, heading: 0, jumpT: -1, prevPattern: 'none', msg: '', msgT: 0, bail: false, notch: 5, wait: true, floatBear: 0, floatDist: 25, bite: 0 };
const spec = () => FISH[O.fish] ?? FISH.porgy;
F.notch = C4.defaultDragNotch(spec().reel, spec().line);
const dragKg = () => C4.dragKgAtNotch(spec().reel, F.notch);
function hookUp() {
  const s = spec();
  if (F.on) return;
  F.fight = new C4.FightingPhase({ powerFactor: s.power, tackleA: 0.7, patternWeights: s.pw, intervalMult: s.iv, mouthFragility: s.mf, weightKg: s.kg, burstMult: s.burst, bodyForm: s.form, lineCapacityKg: s.line, reelDragKg: s.reel, baseEscapePerSec: 0 });
  F.fat = new C4.FishFatigueModel(s.id, s.kg, 1);
  F.last = null; F.t = 0; F.on = true; F.wait = false; F.bail = false;
  F.bear = camYaw() + (Math.random() - 0.5) * 16; F.dist = F.d0 = O.dist; F.depth = 1.2; F.heading = F.bear; F.jumpT = -1; F.prevPattern = 'none';
  shadowMat.uniforms.map.value = silhouette(s.shape, false);
  jumper.material.map = silhouette(s.shape, true); jumper.material.needsUpdate = true;
  jumper.material.color.setHex(s.shape === 'tuna' ? 0x3a4a6a : s.shape === 'flat' ? 0x6a5a40 : s.shape === 'torpedo' ? 0x7a9098 : 0x6a7078);
  burst(...worldAt(F.bear, F.dist), 10, 0.8);
  say('');
}
function endFight(ev) {
  const t = { landed: '끌어올렸다', line_break: '줄이 터졌다', hook_off: '바늘이 빠졌다', escaped: '놓쳤다' }[ev] ?? '';
  say(t, ev === 'landed' ? 'ok' : 'bad');
  F.on = false; F.wait = true; F.st = null; shadow.visible = false; mass.visible = false; jumper.visible = false;
  logRow(`${spec().ko} — ${t} · ${(F.t || 0).toFixed(1)}초`);
}
const worldAt = (bear, dist) => [Math.sin(bear * D2R) * dist + cam0().x, Math.cos(bear * D2R) * -dist + cam0().z];

// ── 입력 ──
const IN = { mx: 0, my: 0.1, down: false, rodYaw: 0, rodEl: 35 };
host.addEventListener('pointermove', (e) => { const r = host.getBoundingClientRect(); IN.mx = cl(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1); IN.my = cl(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1); });
host.addEventListener('pointerdown', (e) => { if (e.button === 0) { IN.down = true; host.setPointerCapture?.(e.pointerId); host.focus(); } });
host.addEventListener('pointerup', () => { IN.down = false; });
host.addEventListener('pointercancel', () => { IN.down = false; });
host.addEventListener('wheel', (e) => { e.preventDefault(); const n = cl(F.notch + (e.deltaY < 0 ? 1 : -1), 0, C4.DRAG_NOTCHES); if (n !== F.notch) { F.notch = n; F.knobT = 1.6; sfx('click', n / 12); } }, { passive: false });
host.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (!F.on) hookUp(); }
  if (e.code === 'KeyR') { F.bail = !F.bail; sfx('click', F.bail ? 0.2 : 0.8); }
});

// ── 카메라 ──
const spot = () => S.spots[O.spot] ?? S.spots[0];
/** 서는 자리 = 낚시 자리에서 바라보는 쪽으로 상판 끝까지 걸어 나가 1m 물러선 곳(테트라포드 너머 물을 본다) */
const edgeCache = new Map();
const cam0 = () => {
  const s = spot(), key = O.spot + ':' + O.turn;
  let c = edgeCache.get(key);
  if (!c) {
    const X0 = wx(s.x), Z0 = wz(s.y), g0 = groundAt(X0, Z0), b = camYaw() * D2R;
    let k = 0;
    for (let d = 0.5; d < 120; d += 0.5) { if (Math.abs(groundAt(X0 + Math.sin(b) * d, Z0 - Math.cos(b) * d) - g0) > 0.1) break; k = d; }
    const d = Math.max(0, k - 1.0);
    c = { x: X0 + Math.sin(b) * d, z: Z0 - Math.cos(b) * d, y: g0 + 1.62 };
    edgeCache.set(key, c);
  }
  return c;
};
const camYaw = () => spot().facing + O.turn;
let follow = 0;

// ── 겹침 그림(낮은 해상도 캔버스) — 드랙 칸 · 장력 호(접근성 고를 때만) ──
function toScreen(v) { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * IW, (-p.y * 0.5 + 0.5) * IH, p.z]; }
function drawOverlay(reelPos, tensionFrac) {
  ox.clearRect(0, 0, IW, IH);
  const [sx, sy, sz] = toScreen(reelPos);
  if (sz > 1) return;
  const u = Math.max(1, Math.round(IW / 320));
  if (F.knobT > 0) {
    const n = C4.DRAG_NOTCHES, band = C4.dragBandOf(dragKg(), spec().line);
    for (let i = 1; i <= n; i++) {
      const a = Math.PI * (1.1 + 0.8 * (i - 1) / (n - 1)), r = 14 * u;
      const x = Math.round(sx + Math.cos(a) * r), y = Math.round(sy - 10 * u + Math.sin(a) * r);
      ox.fillStyle = i <= F.notch ? (band === 'over' ? '#ff5a4a' : '#4af2a1') : '#20262e';
      ox.fillRect(x - u, y - u, 2 * u + 1, 2 * u + 1);
      ox.strokeStyle = '#000'; ox.lineWidth = 1; ox.strokeRect(x - u - 0.5, y - u - 0.5, 2 * u + 2, 2 * u + 2);
    }
  }
  if (O.cue === 'arc' && F.on) {
    const r = 22 * u, a0 = Math.PI * 1.15, a1 = Math.PI * 1.85;
    ox.lineWidth = 3 * u; ox.strokeStyle = '#000'; ox.beginPath(); ox.arc(sx, sy, r, a0, a1); ox.stroke();
    ox.lineWidth = 2 * u; ox.strokeStyle = tensionFrac > 0.85 ? '#ff5a4a' : tensionFrac > 0.6 ? '#f0c830' : '#e8eef2';
    ox.beginPath(); ox.arc(sx, sy, r, a0, a0 + (a1 - a0) * cl(tensionFrac, 0, 1)); ox.stroke();
  }
}

// ── 한 프레임 ──
let tPrev = performance.now(), simT = 0, crank = 0;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function frame(now) {
  requestAnimationFrame(frame);
  if (host.closest('[role=tabpanel]')?.hidden) return;
  resize();
  const dt = Math.min(0.05, (now - tPrev) / 1000); tPrev = now; simT += dt;
  waterU.uTime.value = simT;
  const s = spec(), c0 = cam0();
  seaNear.position.set(Math.round(c0.x / 2.5) * 2.5, 0, Math.round(c0.z / 2.5) * 2.5); seaMid.position.set(Math.round(c0.x / 25) * 25, -0.25, Math.round(c0.z / 25) * 25);

  // 대 — 마우스 자리(좌우 = 방향 ±42° · 위아래 = 세운 높이 8 ~ 80°) · 대의 무게로 늦게 따라온다
  const tYaw = IN.mx * 42, tEl = 5 + (1 - (IN.my + 1) / 2) * 68;
  IN.rodYaw = lerp(IN.rodYaw, tYaw, 1 - Math.exp(-dt * 9)); IN.rodEl = lerp(IN.rodEl, tEl, 1 - Math.exp(-dt * 9));

  // 싸움
  let tension = 0, slip = 0, reeling = false;
  if (F.on) {
    const st0 = F.last;
    reeling = IN.down && !F.bail;
    if (IN.down && F.bail) { F.bail = false; sfx('click', 0.8); }
    const fishRel = wrap180(F.bear - camYaw());
    const off = IN.rodYaw - fishRel;
    const holding = IN.rodEl > 55 && !reeling;
    const steerDir = Math.abs(off) < 12 ? 0 : off > 0 ? 1 : -1;
    const landProgress = cl((1 - (F.dist - 2) / Math.max(1, F.d0 - 2)) * 100, 0, 100);
    const st = F.fight.update({ dtSec: dt, holding, reeling, steerDir, thrustGate: st0?.thrustGate ?? 1, fatigueRatio: st0?.ratio ?? 1, landProgress, spoolOpen: F.bail, dragKg: dragKg() });
    F.last = F.fat.update({ dtSec: dt, reeling, holding, tensionRatio: st.tension / 100, randomUnit: Math.random() });
    F.st = st; F.t = (F.t || 0) + dt;
    tension = st.tension / 100; slip = st.dragSlipKg;
    // 거리 — 미끄러지면 줄이 나가고(감아도 0) · 안 미끄러질 때만 감긴다
    const outV = F.bail ? 1.4 : Math.min(2.5, slip * 0.35);
    const inV = reeling && slip <= 0 ? 0.9 : 0;
    const drift = !reeling && !F.bail ? 0.15 * (F.last?.thrustGate ?? 1) : 0;
    F.dist = cl(F.dist + (outV + drift - inV) * dt, 1.5, 400);
    // 방향 — 옆으로 달림 · 맞받아 눕히면 고개가 돈다
    if (st.pattern === 'lateral') F.bear += st.lateralDir * 7 / Math.max(1, F.dist / 18) * dt * (steerDir === -st.lateralDir ? 0.4 : 1);
    else F.bear = lerp(F.bear, F.bear - wrap180(F.bear - camYaw()) * 0.3, dt * 0.2);
    // 수심 — 파고들면 깊이(그림자가 흐려짐) · 지치면 떠오름
    const tD = st.pattern === 'dive' ? 7 : st.pattern === 'jump' ? 0.2 : 0.6 + (1 - st.subdue / 100) * 1.6;
    F.depth = lerp(F.depth, tD, 1 - Math.exp(-dt * (st.pattern === 'dive' ? 1.2 : 0.8)));
    if (st.pattern === 'jump' && F.prevPattern !== 'jump') { F.jumpT = 0; const [x, z] = worldAt(F.bear, F.dist); burst(x, z, 24, 1.4); }
    F.prevPattern = st.pattern;
    if (st.event !== 'none') endFight(st.event);
    else if (F.dist <= 2.0) endFight('landed');
  } else if (IN.down && F.bail) { F.bail = false; }

  // 카메라 — 눈높이 고정 · 고기 쪽으로 살짝 따라감(±14°)
  const tFollow = F.on ? cl(wrap180(F.bear - camYaw()) * 0.4, -14, 14) : 0;
  follow = lerp(follow, tFollow, 1 - Math.exp(-dt * 1.5));
  const yaw = (camYaw() + follow) * D2R;
  camera.position.set(c0.x, c0.y + Math.sin(simT * 1.3) * 0.004, c0.z);
  camera.rotation.set(0, 0, 0); camera.rotation.order = 'YXZ'; camera.rotation.y = -yaw; camera.rotation.x = -13 * D2R;
  camera.updateMatrixWorld();
  const fwdH = V(Math.sin(yaw), 0, -Math.cos(yaw)), right = V(Math.cos(yaw), 0, Math.sin(yaw)), up = V(0, 1, 0);

  // 대 자세 — 손잡이 끝은 허리 오른쪽 · 방향 = 대 좌우 · 높이
  const rYaw = yaw + IN.rodYaw * D2R, rEl = IN.rodEl * D2R;
  const d0 = V(Math.sin(rYaw) * Math.cos(rEl), Math.sin(rEl), -Math.cos(rYaw) * Math.cos(rEl));
  const butt = camera.position.clone().addScaledVector(up, -0.4).addScaledVector(right, 0.15).addScaledVector(fwdH, 0.3);
  const L = s.rodLen;
  // 줄 끝(물에 든 자리) — 싸움 중엔 고기 · 기다릴 땐 찌
  let E;
  if (F.on) { const [x, z] = worldAt(F.bear, F.dist); E = V(x, waveAtJS(x, z, simT), z); }
  else { F.floatBear = camYaw() + IN.rodYaw * 0.3; const [x, z] = worldAt(F.floatBear, F.floatDist); E = V(x, waveAtJS(x, z, simT) + 0.02, z); }
  const tip0 = butt.clone().addScaledVector(d0, L);
  const u = E.clone().sub(tip0).normalize();
  const ang = d0.angleTo(u);
  const loadKg = F.on ? (F.st?.demandKg ? Math.min(F.st.demandKg, dragKg() + 0.01) : tension * s.line) : 0.03;
  let theta = Math.min(ang, cl(loadKg / s.rodKg, 0, 1.25) * 1.45);
  const pts = [butt.clone()];
  let p = butt.clone();
  const tremble = O.cue !== 'bend' && tension > 0.85 ? (tension - 0.85) * 0.25 : 0;
  for (let i = 1; i <= rig.segs; i++) {
    const sN = i / rig.segs, f = ang > 1e-4 ? (theta / ang) * sN * sN : 0;
    const dir = d0.clone().lerp(u, f).normalize();
    if (tremble && i > rig.segs * 0.6) dir.add(V((Math.random() - 0.5) * tremble, (Math.random() - 0.5) * tremble, 0)).normalize();
    p = p.clone().addScaledVector(dir, L / rig.segs); pts.push(p);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = V(0, 1, 0);
  for (let i = 0; i < rig.segs; i++) {
    const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), len = d.length();
    const r = lerp(0.011, 0.0022, i / rig.segs);
    q.setFromUnitVectors(Y, d.clone().normalize());
    m4.compose(a.clone().addScaledVector(d, 0.5), q, V(r, len, r)); rig.rod.setMatrixAt(i, m4);
  }
  rig.rod.instanceMatrix.needsUpdate = true;
  rig.rodLine.geometry.setFromPoints(pts);
  [0.22, 0.38, 0.52, 0.65, 0.77, 0.88].forEach((g, k) => {
    const i = Math.round(g * rig.segs), a = pts[i], b = pts[Math.min(rig.segs, i + 1)];
    q.setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize());
    const r = lerp(0.02, 0.005, g); m4.compose(a, q, V(r, r, r)); rig.guides.setMatrixAt(k, m4);
  });
  rig.guides.instanceMatrix.needsUpdate = true;
  const tip = pts[rig.segs];
  rig.grip.position.copy(pts[0]).addScaledVector(d0, 0.21); rig.grip.quaternion.setFromUnitVectors(Y, d0);
  // 릴 — 손잡이 위 0.3m · 대 아래로 매달림 · 앞이 대 끝 쪽
  const seat = pts[0].clone().addScaledVector(d0, 0.3);
  const rRight = d0.clone().cross(up).normalize(), rDown = rRight.clone().cross(d0).normalize().negate();
  rig.reel.position.copy(seat);
  rig.reel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rRight, rDown.clone().negate(), d0.clone().negate()));
  if (reeling) crank += dt * 6.5;
  rig.handle.rotation.x = crank;
  rig.bail.rotation.set(F.bail ? -1.25 : 0, 0, Math.PI / 2);
  rig.knob.rotation.y = F.notch * 0.5;
  // 손 · 소매
  const gripPt = pts[0].clone().addScaledVector(d0, 0.3);
  rig.handR.position.copy(gripPt); rig.handR.quaternion.copy(rig.reel.quaternion); rig.handR.scale.setScalar(1.25);
  const wristR = gripPt.clone().addScaledVector(d0, -0.09).addScaledVector(rRight, 0.02);
  const elbowR = camera.position.clone().addScaledVector(up, -0.85).addScaledVector(right, 0.42).addScaledVector(fwdH, -0.05);
  stretch(rig.armR, wristR, elbowR, 0.13);
  rig.handleKnob.updateMatrixWorld();
  const knobW = new THREE.Vector3().setFromMatrixPosition(rig.handleKnob.matrixWorld);
  rig.handL.position.copy(knobW).addScaledVector(rRight, -0.018);
  rig.handL.quaternion.copy(rig.reel.quaternion); rig.handL.scale.setScalar(1.25);
  const elbowL = camera.position.clone().addScaledVector(up, -0.85).addScaledVector(right, -0.3).addScaledVector(fwdH, -0.05);
  stretch(rig.armL, rig.handL.position.clone().addScaledVector(rRight, -0.02), elbowL, 0.12);

  // 줄 — 대 끝 → 물. 느슨할수록 처지고 바람에 배가 진다
  const lp = [];
  const len = tip.distanceTo(E), sag = len * (F.on ? 0.05 * (1 - cl(tension * 2.2, 0, 1)) : 0.06) + 0.05;
  const wind = waterU.uWind.value, windSide = V(wind.y, 0, -wind.x).multiplyScalar(len * 0.025 * (1 - cl(tension * 2, 0, 1)));
  for (let i = 0; i <= 32; i++) { const t = i / 32, k = 4 * t * (1 - t); lp.push(tip.clone().lerp(E, t).add(V(0, -sag * k, 0)).addScaledVector(windSide, k)); }
  rig.line.geometry.setFromPoints(lp);
  rig.line.material.color.setHex(O.cue !== 'bend' && tension > 0.92 && (simT * 20) % 2 < 1 ? 0xffffff : 0xd8e0e6);

  // 찌 · 고기
  rig.float.visible = !F.on;
  if (!F.on) { rig.float.position.copy(E); rig.float.rotation.z = Math.sin(simT * 1.7) * 0.15; }
  if (F.on) {
    const [x, z] = worldAt(F.bear, F.dist);
    const hd = F.st?.pattern === 'lateral' ? F.bear + F.st.lateralDir * 85 : slip > 0 || F.bail || F.st?.pattern === 'dive' ? F.bear : F.bear + 180;
    F.heading += wrap180(hd - F.heading) * Math.min(1, dt * 3);
    shadow.visible = F.jumpT < 0;
    // 그림자 — 물 위에 납작하게 눕히되, 낮은 각도에서도 읽히게 보는 쪽(수평)으로만 늘린다(O.shadowX — 1 = 실제 크기)
    const gy = waveAtJS(x, z, simT) + 0.12, toCam = V(c0.x - x, 0, c0.z - z), hd2 = toCam.length();
    const elev = Math.atan2(c0.y - gy, hd2), kView = lerp(1, 1 / Math.max(0.08, Math.sin(elev)), 0.6) * (O.shadowX ?? 2.5) / 2.5;
    const vdir = toCam.normalize(), size = s.lenM * 1.15 * (O.shadowX ?? 2.5);
    const Sv = new THREE.Matrix4().set(
      1 + (kView - 1) * vdir.x * vdir.x, 0, (kView - 1) * vdir.x * vdir.z, 0,
      0, 1, 0, 0,
      (kView - 1) * vdir.z * vdir.x, 0, 1 + (kView - 1) * vdir.z * vdir.z, 0,
      0, 0, 0, 1);
    const Rf = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, 0, -(F.heading + 90) * D2R));
    const Sz = new THREE.Matrix4().makeScale(size, size * (s.shape === 'flat' ? 1.1 : 1), 1);
    shadow.matrixAutoUpdate = false;
    shadow.matrix.makeTranslation(x, gy, z).multiply(Sv).multiply(Rf).multiply(Sz);
    shadow.matrixWorldNeedsUpdate = true;
    const Sm = new THREE.Matrix4().makeScale(s.lenM * 1.6 * (O.shadowX ?? 2.5), s.lenM * 0.9 * (O.shadowX ?? 2.5), 1);
    mass.matrix.makeTranslation(x, gy - 0.02, z).multiply(Sv).multiply(Rf).multiply(Sm); mass.matrixWorldNeedsUpdate = true;
    mass.visible = shadow.visible;
    massMat.uniforms.alpha.value = cl(0.8 * Math.exp(-F.depth / 5) * (0.5 + 0.5 * (1 - nightK)), 0, 0.75);
    shadowMat.uniforms.alpha.value = cl(1.0 * Math.exp(-F.depth / 3) * (O.weather === 'rain' ? 0.6 : 1) * (0.55 + 0.45 * (1 - nightK)), 0, 0.95);
    if (F.jumpT >= 0) {
      F.jumpT += dt;
      const jt = F.jumpT / 0.85;
      if (jt >= 1) { F.jumpT = -1; jumper.visible = false; burst(x, z, 30, 1.6); }
      else {
        jumper.visible = true;
        const hgt = Math.sin(jt * Math.PI) * (0.6 + s.lenM * 0.8);
        jumper.position.set(x, hgt + 0.1, z);
        jumper.scale.set(s.lenM * 1.2, s.lenM * 1.2, 1);
        jumper.quaternion.copy(camera.quaternion);
        jumper.rotateZ((0.6 - jt * 1.2) * (F.st?.lateralDir ?? 1));
      }
    }
    // V자 물결 — 얕게 빨리 달릴 때
    if (F.depth < 1 && (slip > 0.2 || F.st?.pattern === 'lateral') && Math.random() < dt * 14) splash.list.push({ x: x + (Math.random() - 0.5) * 0.4, y: 0.05, z: z + (Math.random() - 0.5) * 0.4, vx: 0, vy: 0.4, vz: 0, life: 0.6 });
  }
  // 물보라 알갱이
  const sl = splash.list;
  for (let i = sl.length - 1; i >= 0; i--) { const a = sl[i]; a.vy -= 9.8 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; a.life -= dt; if (a.life <= 0 || a.y < -0.2) sl.splice(i, 1); }
  for (let i = 0; i < 120; i++) { const a = sl[i]; splash.P[i * 3] = a ? a.x : 0; splash.P[i * 3 + 1] = a ? a.y : -999; splash.P[i * 3 + 2] = a ? a.z : 0; }
  splash.g.attributes.position.needsUpdate = true;

  // 배 · 부표 오르내림
  for (const b of boats) {
    const h = waveAtJS(b.x, b.z, simT);
    m4.compose(V(b.x, h + (b.kind === 'buoy' ? 0.15 : 0), b.z), q.setFromEuler(new THREE.Euler(Math.sin(simT + b.x) * 0.04 * O.wave, b.yaw, 0)), V(1, 1, 1));
    for (const m of b.mesh) { if (m) { m.setMatrixAt(b.i, m4); m.instanceMatrix.needsUpdate = true; } }
  }
  // 비
  if (rain.m.visible) {
    rain.drops.forEach((d, i) => {
      d.y -= dt * 14; if (d.y < 0) { d.y = 26 + Math.random() * 4; d.x = (Math.random() - 0.5) * 60; d.z = (Math.random() - 0.5) * 60; }
      const X = c0.x + d.x, Z = c0.z + d.z;
      rain.P.set([X, d.y + c0.y - 10, Z, X + wind.x * 0.25, d.y + c0.y - 10 + 0.9, Z + wind.y * 0.25], i * 6);
    });
    rain.g.attributes.position.needsUpdate = true;
  }
  // 등대 깜박임
  beacons.forEach((b) => { const on = nightK > 0.2 && ((simT + b.phase) % b.period) < 0.7; b.lamp.material.color.copy(on ? b.on : new THREE.Color(0x33373c)); });

  if (F.knobT > 0) F.knobT -= dt;
  sfxTick(slip, tension, reeling);
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  drawOverlay(seat, tension);
  if (F.msgT > 0) { F.msgT -= dt; if (F.msgT <= 0) say(''); }
  stat(tension, slip);
}

// ── 글(시험장 — 게임 화면 글이 아님) ──
const msgEl = $('fp3dMsg');
function say(t, cls = '') { msgEl.textContent = t; msgEl.className = 'fp3dmsg ' + cls; F.msgT = t ? 3 : 0; }
function logRow(t) { const li = document.createElement('li'); li.textContent = t; $('fp3dLog').prepend(li); }
let statT = 0;
function stat(tension, slip) {
  if ((statT += 1) % 6) return;
  const s = spec();
  const parts = [`자리 ${spot().name}`, `바라보는 쪽 ${Math.round((camYaw() + 360) % 360)}°`, `대 ${Math.round(IN.rodYaw)}° · 세움 ${Math.round(IN.rodEl)}°`, `드랙 ${F.notch}칸 = ${dragKg().toFixed(2)}kg(줄 ${s.line}kg)`, F.bail ? '베일 열림' : '베일 닫힘'];
  if (F.on && F.st) parts.push(`거리 ${F.dist.toFixed(1)}m · 수심 ${F.depth.toFixed(1)}m · 장력 ${Math.round(tension * 100)}% · ${{ none: '-', jump: '바늘털이', dive: '파고들기', lateral: '옆으로 달림' }[F.st.pattern]}${slip > 0 ? ' · 줄 나감' : ''}`);
  else parts.push('[Space] 입질 걸기');
  $('fp3dStat').textContent = parts.join('  |  ');
}

// ── 조작 줄 ──
function seg(id, key, conv = (v) => v, after) {
  const el = $(id); if (!el) return;
  const sync = () => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(String(O[key]) === b.dataset.v)));
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; O[key] = conv(b.dataset.v); save(); sync(); after?.(); });
  sync();
}
seg('fp3dSpot', 'spot', Number, () => { O.turn = 0; $('fp3dTurn').value = 0; follow = 0; applyFacingOut(); });
seg('fp3dWeather', 'weather', String, applySky);
seg('fp3dWave', 'wave', Number, applySky);
seg('fp3dPx', 'px', Number, () => { IW = 0; resize(); });
seg('fp3dFish', 'fish', String, () => { if (F.on) endFight('escaped'); F.notch = C4.defaultDragNotch(spec().reel, spec().line); });
seg('fp3dCue', 'cue', String);
const hourEl = $('fp3dHour'), turnEl = $('fp3dTurn'), distEl = $('fp3dDist');
const hh = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;
hourEl.value = O.hour; $('fp3dHourOut').textContent = hh(O.hour);
hourEl.addEventListener('input', () => { O.hour = +hourEl.value; $('fp3dHourOut').textContent = hh(O.hour); save(); applySky(); });
turnEl.value = O.turn; const applyFacingOut = () => { $('fp3dTurnOut').textContent = `${O.turn > 0 ? '+' : ''}${O.turn}°`; };
applyFacingOut();
turnEl.addEventListener('input', () => { O.turn = +turnEl.value; applyFacingOut(); save(); });
const shEl = $('fp3dShadowX'); shEl.value = O.shadowX; $('fp3dShadowXOut').textContent = `×${(+O.shadowX).toFixed(1)}`;
shEl.addEventListener('input', () => { O.shadowX = +shEl.value; $('fp3dShadowXOut').textContent = `×${O.shadowX.toFixed(1)}`; save(); });
distEl.value = O.dist; $('fp3dDistOut').textContent = `${O.dist}m`;
distEl.addEventListener('input', () => { O.dist = +distEl.value; $('fp3dDistOut').textContent = `${O.dist}m`; save(); });
$('fp3dHook').addEventListener('click', () => { hookUp(); host.focus(); });
$('fp3dBail').addEventListener('click', () => { F.bail = !F.bail; host.focus(); });
$('fp3dSound').addEventListener('click', (e) => { const off = audioOn(); e.currentTarget.setAttribute('aria-pressed', String(!off)); e.currentTarget.textContent = off ? '소리 켜기' : '소리 끄기'; });

// ── 짓기 ──
const t0 = performance.now();
const nRects = buildGround(); const nTet = buildRocks(); buildBuildings(); buildLights(); buildProps(); buildMountains(); buildRig();
const wd = 40 * D2R; waterU.uWind.value.set(Math.cos(wd), Math.sin(wd));
applySky(); resize();
window.__FP3D = { O, F, IN, applySky, hookUp, renderer, shadow, jumper, camera, THREE, info: { rects: nRects, tetrapods: nTet, buildings: S.buildings.length, ms: Math.round(performance.now() - t0) } };
requestAnimationFrame(frame);
})();
