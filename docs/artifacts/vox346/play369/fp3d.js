/* 373 — tools/bundle_fp3d.mjs가 packages/client-pc/src/fp3d/fp3dEngine.mjs에서 묶음 · 손으로 고치지 않는다 */
(() => {
'use strict';
/**
 * @file fp3dEngine.mjs
 * @description 373 3D 1인칭 낚시 엔진(three r128) — 저해상도로 그려 계단 없이 늘린다.
 *  하나의 원본을 두 곳이 쓴다:
 *   · 시험장(`docs/artifacts/vox346/play369/fp3d.js` — `node tools/bundle_fp3d.mjs`가 묶는다 · dom: true)
 *   · 게임(`scenes/FirstPersonFishingScene` 3D 배경 — `scenes/fp3d/Fp3dLayer.ts` · dom: false)
 *  무대 = core `buildFp3dStage`(지역 설계 격자) · 싸움 = 게임 core(FightingPhase · FishFatigueModel · 드랙 노브)
 *  시험장 조작 = 마우스 자리 → 대의 좌우 방향 · 세운 높이 / 좌클릭 = 감기 / 휠 = 드랙 / R = 베일 / Space = 입질 걸기
 *  게임 조작 = 게임이 `IN`(마우스) · `F.bail` · `F.notch` · `EXT`(찌 잠김 · 대 끝 힘 · 채비 자리)를 매 프레임 넣고 `step(now)`를 부른다.
 */
function createFp3d(env) {
const S = env.S, C4 = env.C4, THREE = env.THREE;
/** 시험장(DOM 조작 줄 · 겹침 그림 · 브라우저 기억)인가 · 게임(떼어 둔 캔버스 · 게임이 부르는 step)인가 */
const DOM = env.dom !== false;
/** 게임이 모는 값 — 찌 잠김(m) · 대 끝 더하는 힘(kg) · 채비 자리(거리 m · 옆 m · 가라앉음 0~1) */
const EXT = env.ext ?? { floatSink: 0, tipKg: 0, rig: null };
const host = DOM ? document.getElementById('fp3dStage') : document.createElement('div');
if (!S || !THREE || !host || !C4) return null;
const ELS = {};
const $ = DOM ? (id) => document.getElementById(id) : (id) => (id === 'fp3dFishView' ? null : (ELS[id] ??= document.createElement(id === 'fp3dC' || id === 'fp3dO' ? 'canvas' : 'div')));
const TIMERS = [];
const TM = S.tileM, W = S.W, H = S.H, R = S.rows;
const GW = 1280, GH = 720;
const D2R = Math.PI / 180;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap180 = (a) => ((a + 540) % 360) - 180;

// ── 고를 것(브라우저에만 기억) ──
const O = { spot: 0, turn: 0, hour: 16.6, weather: 'clear', wave: 0.6, px: 2, fish: 'porgy', cue: 'tremble', dist: 35, shadowX: 2.5, reelSpd: 1.2, tide: 0, tutor: true, realSun: true, armK: 10, shoe: 'sneaker', ctrl: false, pers: '', month: new Date().getMonth() + 1, tideK: 'mid', knot: 'auto', net: '54', gripTool: false, netMesh: 'rubber', gaff: '30', glove: 'none', floor: 'sand', sea: 'east', flow: 'flood', rigK: 'float', flowViz: true, windRel: 'auto' };
if (DOM) try { Object.assign(O, JSON.parse(localStorage.getItem('fp3d') || '{}')); } catch (e) { /* 기억 못 함 */ }
Object.assign(O, env.opts ?? {});
const save = () => { if (!DOM) return; try { localStorage.setItem('fp3d', JSON.stringify(O)); } catch (e) { /* 기억 못 함 */ } };

/** 고기 고르기 — 싸움은 오라클 싸움 프로필(basePower · 패턴 가중) · 어종군 순간가속(TUNING.fightPhys.burst) · 체형
 *  rodKg = 그 대 끝을 수직으로 당겨 끝이 75° 꺾이는 힘(kgf · 대의 「허리」) · action = 휨이 끝으로 몰리는 정도(클수록 끝만 휨)
 *  pulse = 고기가 대 끝에 주는 맥박(머리 흔들기 · 꼬리 치기 · 먹물 분사) — hz · 세기 amp · 날카로움 sharp · 가끔 터지는 흔들기 kick */
const FISH = {
  porgy: { ko: '감성돔 1kg', id: 'black_porgy', kg: 1.0, lenM: 0.36, power: 0.85, pw: { jump: 0.1, dive: 0.7, lateral: 0.2 }, iv: 0.9, mf: 0.1, burst: 4.0, form: 'deepBody', line: 3, reel: 5, rodLen: 5.3, rodKg: 0.55, action: 2.0, shape: 'deep', pulse: { hz: 2.3, amp: 0.38, sharp: 4, kick: 0.25 } },
  flatfish: { ko: '광어 2kg', id: 'flatfish', kg: 2, lenM: 0.55, power: 0.7, pw: { jump: 0.1, dive: 0.5, lateral: 0.4 }, iv: 1.0, mf: 0.1, burst: 2.0, form: 'flat', line: 6, reel: 10, rodLen: 2.7, rodKg: 1.1, action: 2.6, shape: 'flat', pulse: { hz: 0.45, amp: 0.12, sharp: 2, kick: 0.45 } },
  yellowtail: { ko: '방어 6kg', id: 'yellowtail', kg: 6, lenM: 0.75, power: 0.95, pw: { jump: 0.2, dive: 0.25, lateral: 0.55 }, iv: 0.75, mf: 0.05, burst: 5.5, form: 'fusiform', line: 12, reel: 12, rodLen: 3.0, rodKg: 2.6, action: 1.8, shape: 'fusi', pulse: { hz: 3.1, amp: 0.13, sharp: 2, kick: 0.15 } },
  tuna: { ko: '참다랑어 40kg', id: 'bluefin_tuna', kg: 40, lenM: 1.4, power: 1.5, pw: { jump: 0.1, dive: 0.6, lateral: 0.3 }, iv: 0.55, mf: 0.05, burst: 5.0, form: 'fusiform', line: 40, reel: 25, rodLen: 2.4, rodKg: 9, action: 1.5, shape: 'tuna', pulse: { hz: 1.4, amp: 0.16, sharp: 2, kick: 0.1 } },
  squid: { ko: '무늬오징어 1kg', id: 'squid', kg: 1.0, lenM: 0.42, power: 0.4, pw: { jump: 0.1, dive: 0.3, lateral: 0.6 }, iv: 1.1, mf: 0.4, burst: 1.5, form: 'cephalopod', line: 4.5, reel: 5, rodLen: 2.6, rodKg: 0.6, action: 2.8, shape: 'squid', ceph: true, pulse: { hz: 0.8, amp: 0.42, sharp: 3, kick: 0 } },
  cuttle: { ko: '갑오징어 0.8kg', id: 'cuttlefish', kg: 0.8, lenM: 0.3, power: 0.3, pw: { jump: 0, dive: 0.6, lateral: 0.4 }, iv: 1.2, mf: 0.3, burst: 1.5, form: 'cephalopod', line: 4.5, reel: 5, rodLen: 2.6, rodKg: 0.6, action: 2.8, shape: 'cuttle', ceph: true, pulse: { hz: 0.6, amp: 0.3, sharp: 3, kick: 0 } },
  octopus: { ko: '돌문어 2kg', id: 'octopus', kg: 2, lenM: 0.7, power: 0.55, pw: { jump: 0, dive: 0.8, lateral: 0.2 }, iv: 1.0, mf: 0.2, burst: 1.5, form: 'cephalopod', line: 12, reel: 10, rodLen: 2.0, rodKg: 2.4, action: 1.6, shape: 'octo', ceph: true, pulse: { hz: 0.25, amp: 0.06, sharp: 1, kick: 0 } },
};
if (!FISH[O.fish]) O.fish = 'porgy';
/** 372(4) 채비 · 생태 — 원줄 · 목줄(재질 · 세기 kg) · 원줄과 목줄 잇기(도래 / 직결) · 바늘 매듭 · 산란 달 · 알맞은 수온 · 바늘 걸리는 자리 비율 · 이빨(목구멍 바늘일 때 목줄 닳음) */
const RIGX = {
  porgy: { run: 2.2, main: ['nylon', 3.0], leader: ['fluoro', 2.4], conn: 'swivel', hook: 'snell', spawn: [4, 5, 6], temp: [13, 22], hp: { lip: 0.35, corner: 0.45, throat: 0.2 }, teeth: 1.0, rig: '찌 · 찌멈춤 · 구슬 · 봉돌 · 도래' },
  flatfish: { run: 1.6, main: ['pe', 6], leader: ['fluoro', 5], conn: 'direct', hook: 'snell', spawn: [3, 4, 5], temp: [11, 20], hp: { lip: 0.3, corner: 0.45, throat: 0.25 }, teeth: 2.2, rig: '다운샷 봉돌' },
  yellowtail: { run: 4.5, main: ['pe', 12], leader: ['fluoro', 10], conn: 'direct', hook: 'clinch', spawn: [3, 4, 5], temp: [12, 22], hp: { lip: 0.45, corner: 0.5, throat: 0.05 }, teeth: 0.6, rig: '메탈 지그' },
  tuna: { run: 7, main: ['pe', 40], leader: ['nylon', 36], conn: 'direct', hook: 'clinch', spawn: [5, 6, 7], temp: [15, 25], hp: { lip: 0.4, corner: 0.55, throat: 0.05 }, teeth: 0.8, rig: '펜슬 베이트' },
  squid: { run: 1.8, main: ['pe', 4.5], leader: ['fluoro', 3.6], conn: 'direct', hook: 'clinch', spawn: [5, 6, 7], temp: [15, 25], hp: { tentacle: 0.35, arms: 0.65 }, teeth: 0, rig: '에기' },
  cuttle: { run: 1.2, main: ['pe', 4.5], leader: ['fluoro', 3.6], conn: 'direct', hook: 'clinch', spawn: [3, 4, 5, 6], temp: [13, 23], hp: { tentacle: 0.3, arms: 0.7 }, teeth: 0, rig: '에기' },
  octopus: { run: 0.6, main: ['pe', 12], leader: ['fluoro', 10], conn: 'direct', hook: 'clinch', spawn: [6, 7, 8], temp: [12, 23], hp: { arm1: 0.45, arms: 0.55 }, teeth: 0, rig: '문어 에기 · 봉돌' },
};
const rigx = () => RIGX[O.fish] ?? RIGX.porgy;
/** 바늘 걸린 자리 — mf = 바늘 빠짐 배수 · wear = 목줄이 이빨 · 아가미에 닳는 정도 · at = 줄이 매이는 자리(고기 몸 길이 1 기준 · 입 = 원점 · +X 머리 · +Z 옆) · glint = 바늘이 밖에서 보임 */
const HPOS = {
  lip: { ko: '입술', say: '입술 끝에 살짝 걸려 있었다', mf: 2.0, wear: 0, at: [0, 0, 0], glint: true },
  corner: { ko: '입가', say: '입가에 단단히 박혀 있었다', mf: 0.6, wear: 0, at: [-0.05, -0.012, 0.035], glint: true },
  throat: { ko: '목구멍', say: '목구멍 깊이 삼켜 있었다', mf: 0.25, wear: 1, at: [0, 0, 0], glint: false },
  tentacle: { ko: '촉완', say: '긴 촉완 끝에만 걸려 있었다', mf: 2.2, wear: 0, at: [0, 0, 0], glint: true },
  arms: { ko: '다리 여럿', say: '다리 여럿이 바늘에 단단히 감겨 있었다', mf: 0.5, wear: 0, at: [0, 0, 0], glint: true },
  arm1: { ko: '다리 하나', say: '다리 하나에만 걸려 있었다', mf: 1.6, wear: 0, at: [0, 0, 0], glint: true },
};
/** 매듭 — 줄 재질별 세기 효율. 업체 · 낚시 매체의 소규모 시험값 가운데쯤(표준 시험은 없다 — 2026-12 조사):
 *  팔로마 카본 90 ~ 98% · 개량 클린치 나일론 약 88% / 카본 80 ~ 93% / 합사 약 70%(빠질 수 있음) · FG 흔히 80% 안팎(64 ~ 88%) ·
 *  외걸이(바늘) 카본 3호 96% · 유니는 믿을 만한 수치가 없어 클린치와 FG 사이로 둔다 */
const KNOT = {
  clinch: { ko: '개량 클린치', nylon: 0.88, fluoro: 0.86, pe: 0.7 },
  palomar: { ko: '팔로마', nylon: 0.93, fluoro: 0.93, pe: 0.85 },
  uni: { ko: '유니', nylon: 0.86, fluoro: 0.84, pe: 0.75 },
  fg: { ko: 'FG(합사 · 목줄 직결)', nylon: 0.82, fluoro: 0.82, pe: 0.82 },
  snell: { ko: '외걸이 바늘 묶음', nylon: 0.93, fluoro: 0.94, pe: 0.75 },
};
const MAT = { nylon: '나일론', fluoro: '카본', pe: '합사' };
/** 앞바다 표층 수온 — 무대 지역(기본 속초)의(달마다 어림 · °C) */
const SST = S.sst ?? [0, 11, 9.5, 9.5, 11, 14, 17, 20, 23, 22, 19, 16, 13];
/** 해 자리 셈의 위도 · 경도 — 무대 지역(기본 속초) */
const GEO = S.geo ?? { lat: 38.2, lon: 128.6 };
/** 지금 조건 — 수온 · 산란(전 · 중 · 뒤) · 해 질 녘/새벽 · 물때 · 기운(알맞은 수온에서 멀수록 둔함) */
function cond() {
  const r = rigx(), m = O.month, wt = SST[m] ?? 15;
  const sp = r.spawn, first = sp[0], last = sp[sp.length - 1];
  const prev = (first + 10) % 12 + 1, next = last % 12 + 1;
  const spawn = sp.includes(m) ? 'spawn' : m === prev ? 'pre' : m === next ? 'post' : '';
  const el = sunAt(O.hour).el, dawn = el > -6 && el < 10;
  const off = wt < r.temp[0] ? r.temp[0] - wt : wt > r.temp[1] ? wt - r.temp[1] : 0;
  const vigor = 1 - cl(off / 8, 0, 0.55);
  return { wt, spawn, dawn, tide: O.tideK, vigor };
}

// ── 렌더러 · 저해상도 그리기 ──
const cvs = $('fp3dC'), ovl = $('fp3dO'), ox = ovl.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
let IW = 0, IH = 0, rt = null;
const scene = new THREE.Scene();
const CAM_FOV = 62, NET_ZOOM_FOV = 42;   // 384 담근 뜰채를 볼 때 화각 · 385 기본 화각 56 → 62(눈을 뒤로 뺀 만큼 넓게)
// 385 — 눈(몸의 기준점 EYE)과 그리는 카메라를 가른다. 카메라는 머리 뒤 · 위에서 본다(사용자 「좀 더 먼 거리에서 1인칭 구도」).
//   팔 · 대 · 뜰채 같은 몸의 자리는 모두 EYE에서 재고, 화면 투영(toScreen · 물속 투영)만 실제 카메라를 쓴다.
const CAM_BACK = 0.45, CAM_LIFT = 0.12, CAM_TILT = 3;
const EYE = new THREE.Vector3();
const camera = new THREE.PerspectiveCamera(CAM_FOV, GW / GH, 0.1, 40000);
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
  const r = DOM ? host.getBoundingClientRect() : { width: GW };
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
/** 테트라포드 발판(위로 선 다리 끝 — 설 수 있는 자리) · 줄이 닿는 몸(테트라포드 · 사석 — 구) · 격자 */
const TET_TOPS = [], COLL = [], CGRID = new Map();
const ckey = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
function addColl(x, y, z, r) { const c = { x, y, z, r }; COLL.push(c); const k = ckey(x, z); (CGRID.get(k) ?? CGRID.set(k, []).get(k)).push(c); }
function buildRocks() {
  const rnd = mulberry(91);
  const tet = [], rock = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = R[y][x];
    if (c === 'k') for (let i = 0; i < 5; i++) tet.push([wx(x + rnd()), 0.0 + (i % 3) * 0.95 + rnd() * 0.5, wz(y + rnd())]);   // 쌓은 더미 꼭대기는 상판(4m)을 넘지 않는다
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
    addColl(p[0], p[1], p[2], 1.15);
    let best = null; legs.forEach((d) => { const w = d.clone().applyQuaternion(q); if (!best || w.y > best.y) best = w; });
    if (best.y > 0.8) TET_TOPS.push(new THREE.Vector3(p[0] + best.x * 1.85, p[1] + best.y * 1.85, p[2] + best.z * 1.85));
  });
  meshes.forEach((x) => scene.add(x));
  const rg = new THREE.DodecahedronGeometry(1.1, 0);
  const rm = new THREE.InstancedMesh(rg, new THREE.MeshLambertMaterial({ color: 0x7a8088 }), rock.length);
  rock.forEach((p, i) => { e.set(rnd() * 6, rnd() * 6, rnd() * 6); q.setFromEuler(e); const s = 0.8 + rnd() * 0.6; m.compose(new THREE.Vector3(...p), q, new THREE.Vector3(s, s * 0.7, s)); rm.setMatrixAt(i, m); addColl(p[0], p[1], p[2], 0.9 * s); });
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
  const MT = S.mountains ?? 'seorak';
  if (MT === 'none') return;
  const ring = (R0, a0, a1, hf, colr, seed, mask = null) => {
    const rnd = mulberry(seed), N = 220, pos = [];
    const ph = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i <= N; i++) {
      const az = lerp(a0, a1, i / N), r = az * D2R;
      const y = hf(az) * (0.75 + 0.25 * Math.sin(az * 0.21 + ph[0])) + 40 * Math.sin(az * 1.7 + ph[1]) * Math.sin(az * 0.9 + ph[2]) + 18 * Math.sin(az * 4.3 + ph[3]);
      const X = Math.sin(r) * R0, Z = -Math.cos(r) * R0;
      const mk = mask ? mask(az) : 1;
      pos.push([X, mk < 0.04 ? -90 : Math.max(5, y * mk), Z]);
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
  if (MT === 'land') {
    // 373 — 잘라 낸 격자에서 땅이 있는 쪽에만 뒷산(방위마다 1.5km 안 땅 칸 비율) · 바다 쪽 수평선은 비운다
    const LK = [];
    for (let a = 0; a <= 360; a += 5) {
      const r = a * D2R; let n = 0, k = 0;
      for (let d = 60; d < 1500; d += 60) { const c = ch(Math.floor(SP0.x + Math.sin(r) * d / TM), Math.floor(SP0.y - Math.cos(r) * d / TM)); k++; if (c !== '~' && c !== 'k') n++; }
      LK.push(n / k);
    }
    const lk = (az) => { const t = (((az % 360) + 360) % 360) / 5, i = Math.floor(t); return lerp(LK[i], LK[Math.min(LK.length - 1, i + 1)], t - i); };
    ring(4200, 0, 360, (az) => 60 + 200 * lk(az), 0x3c5446, 11, lk);
    ring(12000, 0, 360, (az) => 120 + 520 * lk(az), 0x55667c, 3, (az) => lk(az) ** 1.5);
    return;
  }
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
/** 바닥 걸림 지도(칸마다 0 ~ 2) — 테트라포드 · 사석 · 바위 둘레 2칸 = 2(바위 틈) · 땅에서 6칸 안 = 1(돌 섞인 바닥) · 그 밖 = 0(모래 · 펄) */
const SNAG = (() => {
  const a = new Uint8Array(W * H);
  const mark = (cx, cy, r, v) => { for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (x >= 0 && y >= 0 && x < W && y < H && a[y * W + x] < v) a[y * W + x] = v; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = R[y][x]; if (c === 'k' || c === 'b') mark(x, y, 2, 2); else if (c !== '~') mark(x, y, 6, 1); }
  for (const [k, x, y] of S.props) { const id = S.propIds[k]; if (id === 'searock' || id === 'boulder') mark(Math.floor(x), Math.floor(y), 2, 2); }
  return a;
})();
const snagAt = (X, Z) => { const x = Math.floor(X / TM + SP0.x), y = Math.floor(Z / TM + SP0.y); return x < 0 || y < 0 || x >= W || y >= H ? 0 : SNAG[y * W + x]; };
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
// 409(9) 먼바다는 가운데가 빈 고리 — 80km짜리 세모 둘이 카메라 발밑을 지나면 깊이가 틀어져 화면 절반을 청록 면이 덮었다(가까운 바다는 seaNear · seaMid)
const seaFar = new THREE.Mesh(new THREE.RingGeometry(2600, 56000, 48, 1), waterMat(false));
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
/** 해 자리 — O.realSun이면 오늘 날짜 · 속초 위도 38.2° · 경도 128.6°(한국 표준시 135°)로 셈(적위 · 균시차) */
function sunAt(h) {
  if (O.realSun) {
    const now = new Date(), N = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
    const decl = -23.44 * Math.cos(2 * Math.PI * (N + 10) / 365) * D2R;
    const B = 2 * Math.PI * (N - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const Hr = ((h * 60 + 4 * (GEO.lon - 135) + eot) / 4 - 180) * D2R, lat = GEO.lat * D2R;
    const el = Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(Hr));
    const A = Math.atan2(Math.sin(Hr), Math.cos(Hr) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat));
    return { el: el / D2R, az: (A / D2R + 180 + 360) % 360 };
  }
  const r0 = 7.4, s0 = 17.25;
  let el;
  if (h >= r0 && h <= s0) el = 31 * Math.sin(Math.PI * (h - r0) / (s0 - r0));
  else { const nh = h > s0 ? h - s0 : h + 24 - s0; el = -40 * Math.sin(Math.PI * nh / (24 - (s0 - r0))); }
  return { el, az: 118 + (h - r0) / (s0 - r0) * 124 };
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
  if (typeof fishMat !== 'undefined') { fishMat.uniforms.uSun.value.copy(waterU.uSun.value); fishMat.uniforms.uSunCol.value.copy(waterU.uSunCol.value); fishMat.uniforms.uAmb.value = ai * 0.9 + 0.15; fishMat.uniforms.uWater.value.copy(waterU.uDeep.value); }
}

// ── 내 몸(카메라에 붙음) — 손 · 소매 · 대 · 릴 · 줄 ──
// ── 372(7) 복셀 손 — 1인칭 전용(게임 캐릭터 모형의 손은 몸에 맞춘 작은 타원이라 코앞에선 덩어리로 보인다) ──
//   한 칸 1.1cm 복셀 블록을 마디마다 쌓고 관절을 굽혀 자세를 바꾼다(복셀 인형 방식 — 블록은 늘이지 않는다).
//   손목 = 원점 · 손가락은 −Z · 손등 = +Y(손바닥 −Y) · 엄지 = +X — 이 모양은 왼손이다(손등 위 · 손가락 앞이면 엄지는 오른쪽).
//   오른손은 X 거울(372(8) — 처음엔 거울을 왼손에 걸어 오른손이 해부학상 왼손이었다 · 대를 쥐면 손바닥이 보였다).
//   색은 게임 캐릭터 살색(`model.mjs` skin 0xf0c8a0) · 손바닥은 밝게 · 마디 주름 · 손톱 · 소매는 남색 시보리
const VOX = 0.011;
const HCOL = { skin: 0xf0c8a0, palm: 0xf6d6b4, crease: 0xd9a97f, nail: 0xfae6d8, sleeve: 0x2b3a55, cuff: 0x22304a };
const HCOL_BARE = { ...HCOL };
// 372(8) 장갑 — 게임 착용 색(`data/EquipOutfit.ts` 기모 0x4a4550 · 목장갑 0xe8e2d4) · 해루질 고무장갑은 아이템 그림의 주황(게임 착용 표에는 아직 없음)
//   edge = 손목 끝 띠(목장갑 시접) · long = 팔목을 덮는 긴 장갑(소매 시보리 자리도 장갑 색)
const GLOVES = {
  none: null,
  fleece: { ko: '기모 장갑', col: 0x4a4550, palm: 0x3e3a44, crease: 0x34303a },
  work: { ko: '목장갑', col: 0xe8e2d4, palm: 0xd9d2c2, crease: 0xc4bca8, edge: 0xd8b23a },
  rubber: { ko: '해루질 고무장갑', col: 0xd8461e, palm: 0xc23c18, crease: 0xa83214, long: true },
};
const shade = (c, k) => { const C = new THREE.Color(c); C.multiplyScalar(k); return C.getHex(); };
/** 장갑 고른 대로 손 색을 정한다(만들기 전에) — 손톱은 장갑에 덮인다 */
function setHandPalette() {
  const g = GLOVES[O.glove];
  Object.assign(HCOL, HCOL_BARE, g ? { skin: g.col, palm: g.palm ?? shade(g.col, 0.93), crease: g.crease ?? shade(g.col, 0.82), nail: g.col, wristEdge: g.edge ?? null } : { wristEdge: null });
}
const _voxGeo = new THREE.BoxGeometry(VOX, VOX, VOX);
const _voxMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x1c130c });   // 역광에서도 살색이 읽히게 아주 조금 스스로 밝다
/** 복셀 블록 하나 — w × h × d 칸(가운데 정렬 x · y, z는 0에서 −d로) · col(i, j, k) → 색(null이면 그 칸은 비운다) */
function voxBlock(w, h, d, col) {
  const cells = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) { const c = col(i, j, k, w, h, d); if (c != null) cells.push([i, j, k, c]); }
  const m = new THREE.InstancedMesh(_voxGeo, _voxMat, cells.length);
  const M = new THREE.Matrix4(), C = new THREE.Color(); let q = 0;
  for (const [i, j, k, c] of cells) {
    M.makeTranslation((i - (w - 1) / 2) * VOX, (j - (h - 1) / 2) * VOX, -(k + 0.5) * VOX); m.setMatrixAt(q, M);
    // 모서리 칸은 조금 어둡게 — 마디 · 손가락 사이 경계가 평평한 살색 덩어리로 뭉개지지 않게(복셀 인형의 테)
    const ed = (i === 0 || i === w - 1 ? 1 : 0) + (j === 0 || j === h - 1 ? 1 : 0) + (k === 0 || k === d - 1 ? 1 : 0);
    C.setHex(c); if (ed >= 2 && w * h * d > 2) C.multiplyScalar(ed >= 3 ? 0.84 : 0.92);
    m.setColorAt(q, C); q++;
  }
  m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return m;
}
/** 복셀 채우기(372(8) 릴) — 칸 크기 cell로 상자 [x0, x1, y0, y1, z0, z1]를 훑어 fn(x, y, z)가 색을 주는 칸만 쌓는다(null이면 비움) */
const _cellGeo = new Map(), _reelMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
function voxFill(cell, [x0, x1, y0, y1, z0, z1], fn) {
  const cells = [];
  for (let x = x0 + cell / 2; x < x1; x += cell) for (let y = y0 + cell / 2; y < y1; y += cell) for (let z = z0 + cell / 2; z < z1; z += cell) { const c = fn(x, y, z); if (c != null) cells.push([x, y, z, c]); }
  if (!_cellGeo.has(cell)) _cellGeo.set(cell, new THREE.BoxGeometry(cell, cell, cell));
  const m = new THREE.InstancedMesh(_cellGeo.get(cell), _reelMat, Math.max(1, cells.length)), M = new THREE.Matrix4(), C = new THREE.Color();
  cells.forEach(([x, y, z, c], q) => { M.makeTranslation(x, y, z); m.setMatrixAt(q, M); m.setColorAt(q, C.setHex(c)); });
  m.count = cells.length; m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return m;
}
/** 손가락 마디 색 — 손등 쪽은 살색 · 손바닥 쪽은 밝게 · 마디 끝 줄은 주름 · 끝마디 손등 끝은 손톱 */
const fingerCol = (tip) => (i, j, k, w, h, d) => (tip && j === h - 1 && k >= d - 1 ? HCOL.nail : j === 0 ? HCOL.palm : k === 0 ? HCOL.crease : HCOL.skin);
const FINGERS = [   // 엄지 쪽부터 — x 자리(칸) · 마디 길이(칸)
  { x: 3, len: [4, 3, 2] }, { x: 1, len: [4, 3, 3] }, { x: -1, len: [4, 3, 2] }, { x: -3, len: [3, 2, 2] },
];
const TH_BASE = new THREE.Vector3(4.0 * VOX, -1.3 * VOX, -3.0 * VOX), TH_LEN = [4, 3, 2];   // 엄지 뿌리(손목 가까운 엄지 두덩) · 마디 길이(칸) — 손바닥 길이 9칸의 1.0배
function makeVoxHand(left) {
  const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner);
  if (!left) inner.scale.x = -1;
  // 손바닥 8 × 3 × 9 칸(k = 0 손목 쪽 · i = 7 엄지 쪽) — 손목 쪽은 좁고(6칸) 손등 가장자리는 둥글게 깎는다
  inner.add(voxBlock(8, 3, 9, (i, j, k) => {
    const edge = i === 0 || i === 7;
    if (edge && k <= 1) return null;
    if (edge && j === 2 && k <= 5) return null;
    return j === 0 ? HCOL.palm : HCOL.skin;
  }));
  // 손등 마디뼈 돌기 — 손가락 뿌리마다 한 칸 솟음(주먹을 뒤에서 볼 때 손으로 읽히게 · 그림 4)
  FINGERS.forEach((f) => { const kb = voxBlock(2, 1, 1, () => HCOL.crease); kb.position.set(f.x * VOX, 2 * VOX, -8 * VOX); inner.add(kb); });
  // 엄지 두덩 — 손바닥 쪽 엄지 뿌리 살(손바닥에서 한 칸 볼록)
  const th = voxBlock(3, 1, 4, () => HCOL.palm); th.position.set(2.5 * VOX, -2 * VOX, -1 * VOX); inner.add(th);
  //   손목(살) 짧은 토막 — 소매 시보리는 팔 쪽(armTo)에 붙는다: 손목이 팔꿈치 쪽으로 꺾여도 소매가 손등을 가리지 않게(372(8))
  const wr = voxBlock(6, 3, 2, (i, j, k) => (HCOL.wristEdge && k === 0 ? HCOL.wristEdge : j === 0 ? HCOL.palm : HCOL.skin)); wr.position.z = 2 * VOX; inner.add(wr);
  const fingers = FINGERS.map((f, fi) => {
    const segs = []; let parent = inner, z = -9 * VOX;
    f.len.forEach((L, si) => {
      const g = new THREE.Group(); g.position.set(si === 0 ? f.x * VOX : 0, si === 0 ? 0.5 * VOX : 0, z); parent.add(g);
      g.add(voxBlock(2, 2, L, fingerCol(si === 2)));
      segs.push(g); parent = g; z = -L * VOX;
    });
    const tip = new THREE.Object3D(); tip.position.set(0, -VOX, z); parent.add(tip);
    return { segs, tip };
  });
  // 엄지 — 손바닥 옆(손목 가까이)에서 바깥 · 앞으로 · 마디 셋
  const tb = new THREE.Group(); tb.position.copy(TH_BASE); inner.add(tb);
  const tsegs = []; let tp = tb, tz = 0;
  TH_LEN.forEach((L, si) => { const g = new THREE.Group(); g.position.z = tz; tp.add(g); g.add(voxBlock(2, 2, L, HCOL.thumbDbg ? () => HCOL.thumbDbg : fingerCol(si === 2))); tsegs.push(g); tp = g; tz = -L * VOX; });
  const ttip = new THREE.Object3D(); ttip.position.set(0, -VOX, tz); tp.add(ttip);
  scene.add(root);
  return { root, inner, left, fingers, thumb: { base: tb, segs: tsegs, tip: ttip }, cur: null };
}
/** 자세(도) — f = 손가락 넷 [뿌리 · 가운데 · 끝마디 굽힘] · s = 벌림 · t = 엄지 { yaw(앞으로) · opp(손바닥 쪽 돌림) · fl[마디 굽힘 셋] } */
const HPOSE = {
  grip: { f: [[72, 98, 55], [74, 100, 58], [76, 100, 58], [80, 100, 55]], s: [2, 0, -2, -5], t: { yaw: 52, opp: 62, fl: [10, 22, 20] } },
  pinch: { f: [[42, 58, 38], [70, 92, 60], [80, 96, 60], [86, 98, 58]], s: [4, 0, -3, -6], t: { yaw: 40, opp: 72, fl: [12, 18, 20] } },
  open: { f: [[14, 14, 8], [12, 12, 8], [14, 16, 8], [18, 18, 10]], s: [8, 2, -5, -12], t: { yaw: 62, opp: 22, fl: [0, 6, 6] } },
  palm: { f: [[6, 8, 4], [5, 7, 4], [6, 8, 4], [8, 10, 6]], s: [4, 1, -3, -7], t: { yaw: 70, opp: 8, fl: [0, 4, 4] } },
  jaw: { f: [[44, 62, 32], [56, 72, 40], [66, 78, 44], [72, 82, 46]], s: [3, 0, -3, -6], t: { yaw: 30, opp: 78, fl: [20, 32, 28] } },
  reach: { f: [[28, 30, 14], [30, 32, 16], [34, 34, 16], [38, 38, 18]], s: [7, 2, -4, -10], t: { yaw: 58, opp: 40, fl: [6, 14, 12] } },
};
/** 감아쥐기 각도(372(8)) — 손가락마다 자루 단면에 맞춰 세 마디를 굽힌다(마디가 자루 겉을 따라 돌아 손끝이 손바닥 쪽으로 온다)
 *  자루는 손 안(거울 전 모양 좌표)에서 검지~새끼 가운데 줄(x = 0)의 (cy, cz)를 지나고, phi만큼 비스듬하다 —
 *  검지 쪽은 손끝 쪽에서 · 새끼 쪽은 손바닥 아래에서 자루를 만나 새끼일수록 더 굽는다(낚싯대 · 뜰채 자루 쥐기의 실제 모양) */
const FMAX = [92, 112, 84];
//   thumb = 'rod'(엄지를 대 위에 눕혀 끝 쪽으로 — 낚싯대) · 'wrap'(엄지 끝이 검지 가운데 마디 옆에 닿게 — 뜰채 · 갸프 자루)
function wrapPose(base, r, cy, cz, phi, thumb = 'wrap', topIn = null) {
  const T = JSON.parse(JSON.stringify(HPOSE[base] ?? HPOSE.grip)), tp = Math.tan(phi * D2R), Rf = (r + VOX) * (1 + 0.35 * (1 / Math.cos(phi * D2R) - 1));
  let idx = null;
  FINGERS.forEach((fg, fi) => {
    const Cz = cz - fg.x * VOX * tp, Cy = cy;
    let Pz = -9 * VOX, Py = 0.5 * VOX, prev = 0; const J = [[Py, Pz]];
    T.f[fi] = fg.len.map((Lv, j) => {
      const L = Lv * VOX, Qz = Pz - Cz, Qy = Py - Cy, q = Math.hypot(Qz, Qy), c = -(Rf * Rf - q * q - L * L) / (2 * L) / q;
      let beta = Math.atan2(Qy, Qz); while (beta < prev - Math.PI / 2) beta += Math.PI * 2;
      let th = c >= 1 ? beta : c <= -1 ? prev : beta - Math.acos(c);
      th = prev + cl(th - prev, 0, FMAX[j] * D2R);
      Pz += -Math.cos(th) * L; Py += -Math.sin(th) * L; J.push([Py, Pz]);
      const a = (th - prev) / D2R; prev = th; return a;
    });
    if (fi === 0) idx = J;
  });
  // 엄지 — 마디 셋의 방향(손 안 좌표) · 손톱이 보는 쪽
  const V3 = THREE.Vector3, A = new V3(Math.cos(phi * D2R), 0, -Math.sin(phi * D2R)), C0 = new V3(0, cy, cz);
  if (thumb === 'rod') {
    // 대 겉(엄지 뿌리 쪽 면)에 엄지 둘째 · 끝마디를 눕힌다 — 첫 마디는 손바닥 옆에서 그 자리로
    //   대 위 = 손 안에서 엄지 쪽이면서 손목 쪽으로 기운 방향(sinφ, 0, cosφ) — 세계에선 위(손등이 오른쪽 위를 볼 때)
    //   topIn = 세계의 「대 위」를 손 안 좌표로 옮긴 것(gripAround가 준다) — 없으면 손 기준 근사
    const n = (topIn ? topIn.clone() : new V3(Math.sin(phi * D2R), 0, Math.cos(phi * D2R))); n.addScaledVector(A, -n.dot(A)).normalize();
    //   엄지 뿌리에서 「대 위 선」(대 겉을 따라 끝 쪽으로 가는 선)에 첫 마디를 내리고, 둘째 · 끝마디를 그 선을 따라 끝 쪽으로 눕힌다
    const L0 = C0.clone().addScaledVector(n, r + VOX), w = TH_BASE.clone().sub(L0), s0 = w.dot(A), dPerp = w.addScaledVector(A, -s0).length() / VOX;
    const J1 = L0.clone().addScaledVector(A, (s0 / VOX + Math.sqrt(Math.max(0, TH_LEN[0] * TH_LEN[0] - dPerp * dPerp))) * VOX);
    const tip = J1.clone().addScaledVector(A, (TH_LEN[1] + TH_LEN[2]) * VOX), best = { e: Math.max(0, dPerp - TH_LEN[0]) * VOX, tip, J1 };
    const u = thumbChain(best.tip, [best.J1.clone().sub(TH_BASE), A, A]);
    T.t.aim = { u, nail: [new V3(0, 1, 0), n, n] };
    const e2 = TH_BASE.clone().addScaledVector(u[0], TH_LEN[0] * VOX).addScaledVector(u[1], TH_LEN[1] * VOX).addScaledVector(u[2], TH_LEN[2] * VOX).distanceTo(best.tip);
    T.t.dbg = { e: +(best.e / VOX).toFixed(2), tipErr: +(e2 / VOX).toFixed(2), n: [n.x, n.y, n.z].map((v) => +v.toFixed(2)) };
  } else {
    // 엄지 끝 → 검지 가운데 마디의 엄지 쪽 옆(그림 6 — 자루를 감싼 손가락 위로 엄지가 덮는다)
    const [y1, z1] = idx[1], [y2, z2] = idx[2], tip = new V3((FINGERS[0].x + 2) * VOX, (y1 + y2) / 2 - 0.4 * VOX, (z1 + z2) / 2);
    const u = thumbChain(tip, [new V3(0.1, -0.35, -1), new V3(-0.2, -0.6, -0.8), new V3(-0.3, -0.8, -0.4)]);
    T.t.aim = { u, nail: [new V3(0.3, 1, 0), new V3(1, 0.2, 0), new V3(1, -0.2, 0.3)] };
  }
  return T;
}
/** 엄지 끝을 target에 — 마디 셋 사슬(FABRIK · 뿌리 고정) · init = 처음 모양(마디 방향 셋) → 마디 방향 셋 */
function thumbChain(target, init) {
  const L = TH_LEN.map((v) => v * VOX), p = [TH_BASE.clone()];
  init.forEach((u, j) => p.push(p[j].clone().addScaledVector(u.clone().normalize(), L[j])));
  for (let it = 0; it < 8; it++) {
    p[3].copy(target);
    for (let j = 2; j >= 1; j--) { const d = p[j].clone().sub(p[j + 1]).normalize(); p[j].copy(p[j + 1]).addScaledVector(d, L[j]); }
    for (let j = 0; j < 3; j++) { const d = p[j + 1].clone().sub(p[j]).normalize(); p[j + 1].copy(p[j]).addScaledVector(d, L[j]); }
  }
  return [0, 1, 2].map((j) => p[j + 1].clone().sub(p[j]).normalize());
}
/** 마디 자세 — dir(마디가 뻗는 쪽) · nail(손톱 · 손등 쪽) → 사원수(부모 = 손 안) */
function aimQ(dir, nail) {
  const Z = dir.clone().normalize().negate(), Y = nail.clone().addScaledVector(Z, -nail.dot(Z)).normalize(), X = Y.clone().cross(Z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}
const _qy = new THREE.Quaternion(), _qz = new THREE.Quaternion(), _ex = new THREE.Vector3(1, 0, 0);
/** 엄지 목표 사원수 넷(뿌리 · 마디 셋) — 각도 자세(yaw · opp · fl) 또는 aim(마디 방향) */
function thumbTargetQs(t) {
  if (t.aim) {
    const Q = t.aim.u.map((u, j) => aimQ(u, t.aim.nail[j]));
    return [Q[0], new THREE.Quaternion(), Q[0].clone().invert().multiply(Q[1]), Q[1].clone().invert().multiply(Q[2])];
  }
  const b = _qy.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw * D2R).clone().multiply(_qz.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -t.opp * D2R));
  return [b, ...t.fl.map((v) => new THREE.Quaternion().setFromAxisAngle(_ex, -v * D2R))];
}
/** 자세 섞기 — 지금 각도에서 목표 자세로 부드럽게(쥐었다 놓을 때 손가락이 펴지는 것까지) · name = 자세 이름 또는 자세 값 */
function setHandPose(h, name, dt) {
  const T = typeof name === 'object' ? name : HPOSE[name] ?? HPOSE.grip, k = h.cur ? 1 - Math.exp(-dt * 14) : 1;
  if (!h.cur) h.cur = JSON.parse(JSON.stringify(T));
  const C = h.cur;
  for (let fi = 0; fi < 4; fi++) { for (let j = 0; j < 3; j++) C.f[fi][j] += (T.f[fi][j] - C.f[fi][j]) * k; C.s[fi] += (T.s[fi] - C.s[fi]) * k; }
  C.t.yaw += (T.t.yaw - C.t.yaw) * k; C.t.opp += (T.t.opp - C.t.opp) * k; for (let j = 0; j < 3; j++) C.t.fl[j] += (T.t.fl[j] - C.t.fl[j]) * k;
  h.fingers.forEach((f, fi) => f.segs.forEach((g, j) => { g.rotation.set(-C.f[fi][j] * D2R, j === 0 ? C.s[fi] * D2R : 0, 0); }));
  // 엄지 — 각도 자세든 마디 조준이든 사원수로 섞는다(대 위에 눕힌 엄지 ↔ 쥔 엄지가 부드럽게 바뀐다)
  const th = h.thumb, tq = thumbTargetQs(T.t);
  if (!h.tq) h.tq = tq.map((q) => q.clone());
  h.tq.forEach((q, j) => q.slerp(tq[j], k));
  th.base.quaternion.copy(h.tq[0]); th.segs.forEach((g, j) => g.quaternion.copy(h.tq[j + 1]));
}
/** 손 안의 한 점(손 원점 기준) — 쥔 자루가 지나는 자리 · 엄지와 검지 끝 사이(집는 자리) */
const _hv = new THREE.Vector3();
function handLocal(h, what) {
  h.root.updateMatrixWorld(true);
  if (what === 'pinch') { const a = h.fingers[0].tip.getWorldPosition(new THREE.Vector3()), b = h.thumb.tip.getWorldPosition(_hv); return h.root.worldToLocal(a.add(b).multiplyScalar(0.5)); }
  if (what === 'grip') return (h.gripC ?? new THREE.Vector3(0, -3.2 * VOX, -8.6 * VOX)).clone();
  if (what === 'palm') return new THREE.Vector3(0, -2 * VOX, -6 * VOX);
  return new THREE.Vector3();
}
/** 손가락 한 줄의 마디 자리(손 안 좌표) — 벌림은 무시 · 끝은 손가락 끝 */
function fingerPts(fi, ang) {
  const fg = FINGERS[fi], V3 = THREE.Vector3; let y = 0.5 * VOX, z = -9 * VOX, th = 0; const P = [new V3(fg.x * VOX, y, z)];
  fg.len.forEach((Lv, j) => { th += ang[j] * D2R; y -= Math.sin(th) * Lv * VOX; z -= Math.cos(th) * Lv * VOX; P.push(new V3(fg.x * VOX, y, z)); });
  return P;
}
/** 엄지가 검지 끝과 마주 집는 자세(372(8)) — 집기 · 턱: 엄지 끝을 검지 끝의 엄지 쪽 옆(gap칸 띄움)에 둔다 · 사이에 손잡이 · 아래턱이 든다 */
function oppPose(name, gap) {
  const T = JSON.parse(JSON.stringify(HPOSE[name])), P = fingerPts(0, T.f[0]), V3 = THREE.Vector3;
  const tip = P[3].clone().add(new V3((1.2 + gap) * VOX, -0.6 * VOX, 0.4 * VOX));
  const u = thumbChain(tip, [new V3(0.2, -0.45, -1), new V3(-0.1, -0.5, -0.9), new V3(-0.4, -0.4, -0.8)]);
  T.t.aim = { u, nail: [new V3(0.4, 1, 0), new V3(1, 0.4, 0), new V3(1, 0.3, 0.2)] };
  return T;
}
const OPP = { pinch: 1.3, jaw: 1.6 };
/** 손 놓기 — 손 안의 점(what)이 세계 점 P에 오게 · fingers = 손가락이 뻗는 쪽 · back = 손등이 보는 쪽(둘은 대충이어도 직교로 맞춘다) */
function placeHand(h, pose, what, P, fingers, back, dt) {
  setHandPose(h, typeof pose === 'string' && OPP[pose] != null ? (h['opp_' + pose] ??= oppPose(pose, OPP[pose])) : pose, dt);
  const Z = fingers.clone().normalize().negate(), Y = back.clone().addScaledVector(Z, -back.dot(Z)).normalize(), X = Y.clone().cross(Z).normalize();
  h.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  h.root.position.set(0, 0, 0);
  const a = handLocal(h, what).applyQuaternion(h.root.quaternion);
  h.root.position.copy(P).sub(a);
  h.root.visible = true;
}
/** 자루 · 대를 감아쥐기 — axis = 엄지 · 검지 쪽이 향하는 자루 방향 · back = 손등이 보는 쪽
 *  phi(도) = 자루가 손바닥을 비스듬히 지나는 각 — 0이면 손가락 마디 줄과 나란(망치 쥐기),
 *  클수록 검지 뿌리 → 손바닥 아래 새끼 쪽으로 기운다(낚싯대 쥐기 — 대 뒤끝이 팔뚝 밑으로 간다) */
//   r = 자루 반지름(m) · 자루는 손바닥에 거의 닿고(손바닥 겉 −1.5칸) 손가락 뿌리 마디 바로 아래(cz)를 지난다
//   top = 엄지를 눕힐 대의 면(세계 — 보통 위) · thumb 'rod'에서만 쓴다
//   back 대신 { wrist: 방향 }을 주면 손목이 그쪽(팔꿈치 쪽)을 보도록 손등을 정한다 — 엄지 쪽은 손의 좌우가 알아서 정한다(372(8))
function gripAround(h, P, axis, back, dt, pose = 'grip', phi = 10, r = 0.016, cz = -8.4, thumb = 'wrap', top = null) {
  const A = axis.clone().normalize();
  if (back.wrist) { const Pp = back.wrist.clone().addScaledVector(A, -back.wrist.dot(A)).normalize(); back = h.left ? Pp.cross(A) : A.clone().cross(Pp); }
  const B = back.clone().addScaledVector(A, -back.dot(A)).normalize();
  const Pp = h.left ? A.clone().cross(B) : B.clone().cross(A), sp = Math.sin(phi * D2R), cp = Math.cos(phi * D2R);
  const Fd = A.clone().multiplyScalar(sp).addScaledVector(Pp, -cp), Z = Fd.clone().negate(), X = B.clone().cross(Z);
  const cy = -1.5 * VOX - r - 0.0015;
  h.gripC = new THREE.Vector3(0, cy, cz * VOX);
  // 세계 「대 위」 → 손 안(거울 전 모양) 좌표 — 오른손은 x가 뒤집혀 있다
  const topIn = top ? new THREE.Vector3((h.left ? 1 : -1) * top.dot(X), top.dot(B), top.dot(Z)) : null;
  placeHand(h, wrapPose(pose, r, cy, cz * VOX, phi, thumb, topIn), 'grip', P, Fd, B, dt);
}
/** 손목 자리(세계) — 팔뚝은 여기서 팔꿈치로 */
//   ⚠ 손을 막 옮긴 뒤라 matrixWorld를 먼저 갱신한다(372(8) — 옛 행렬로 재서 팔뚝이 세계 원점까지 16m로 늘어나 화면 밖에 있었다)
const wristW = (h) => { h.root.updateMatrixWorld(true); return h.root.localToWorld(new THREE.Vector3(0, 0, 1.5 * VOX)); };
/** 팔뚝 — 손목에서 팔꿈치로 소매 · 손목 끝엔 시보리 띠(팔 방향으로 — 손이 꺾여도 소매는 팔을 따른다) */
//   372(8) 팔꿈치는 어깨에서 두 마디(위팔 0.30 · 아래팔 0.27m)로 푼다 — 손이 반대쪽 앞으로 가도 아래팔이 화면을 가로지르지 않는다
//   hint = 팔꿈치가 굽는 쪽(아래 바깥) · BODY = 몸의 앞 · 오른쪽 · 위(카메라 고개와 무관)
const BODY = { up: new THREE.Vector3(0, 1, 0), right: new THREE.Vector3(1, 0, 0), fwd: new THREE.Vector3(0, 0, -1) };
/** 어깨 자리(세계) — 눈 아래 0.24 · 옆 0.19 · 뒤 0.04 */
function shoulderW(L) { const { up, right, fwd } = BODY; return EYE.clone().addScaledVector(up, -0.24).addScaledVector(right, L ? -0.19 : 0.19).addScaledVector(fwd, -0.04); }
/**
 * 두 마디 팔(위팔 0.30 · 아래팔 0.27m) — 팔꿈치는 어깨 · 손목 사이 원 위의 한 점이다.
 *   want(바라는 팔꿈치)가 있으면 그 원 위에서 want에 가장 가까운 점, 없으면 아래 바깥으로 굽는 점.
 *   385 — 대 쥔 손(372(8) 「손 축을 따라 아래팔」)도 이 원 위로 끌어와 위팔 길이가 늘 같다.
 */
function elbowIK(h, want) {
  const L = h.left, w = wristW(h), { up, right } = BODY, S = shoulderW(L);
  const a = 0.30, b = 0.27;
  // 409(9) 팔이 모자라면 어깨가 나간다(어깨뼈 · 윗몸을 그쪽으로 — 최대 SHOULDER_OUT) — 옛 풀이는 아래팔이 27 → 33cm로 늘어났다
  const far = w.distanceTo(S) - (a + b) * 0.94; if (far > 0) S.addScaledVector(w.clone().sub(S).normalize(), Math.min(SHOULDER_OUT, far));
  const D = w.clone().sub(S), d = Math.min(D.length(), a + b - 0.002), n = D.clone().normalize();
  const x = (a * a - b * b + d * d) / (2 * d), r = Math.sqrt(Math.max(0, a * a - x * x)), C = S.clone().addScaledVector(n, x);
  let hint = want ? want.clone().sub(C) : up.clone().multiplyScalar(-1).addScaledVector(right, L ? -0.55 : 0.55);
  hint.addScaledVector(n, -hint.dot(n));
  if (hint.lengthSq() < 1e-8) hint = up.clone().multiplyScalar(-1).addScaledVector(n, up.dot(n));
  hint.normalize();
  // 406 경첩 — 팔꿈치는 위팔뼈를 돌려도 늘 아래(· 바깥)로 굽는다. 하늘로 꺾이는 자리는 막는다
  //   팔이 굽는 원 위에서 「위」 성분이 −ELBOW_DOWN보다 크면 아래로 돌려 놓는다(팔이 거의 곧추설 때만 예외)
  const upP = up.clone().addScaledVector(n, -up.dot(n));
  if (upP.lengthSq() > 1e-4) {
    upP.normalize();
    const k = hint.dot(upP);
    if (k > -ELBOW_DOWN) {
      const side = hint.clone().addScaledVector(upP, -k);
      if (side.lengthSq() < 1e-6) side.copy(right).multiplyScalar(L ? -1 : 1).addScaledVector(n, -(L ? -1 : 1) * right.dot(n));
      side.normalize();
      hint = upP.multiplyScalar(-ELBOW_DOWN).addScaledVector(side, Math.sqrt(1 - ELBOW_DOWN * ELBOW_DOWN));
    }
  }
  return C.addScaledVector(hint, r);
}
/** 409(9) 손을 뻗을 때 어깨가 따라 나가는 한계(m) */
const SHOULDER_OUT = 0.14;
/** 406 팔꿈치가 굽는 쪽의 「아래」 몫 하한(0.6 ≈ 수평에서 37° 아래) */
const ELBOW_DOWN = 0.6;
/**
 * 406 화면용 위팔 — 위팔은 팔꿈치에서 카메라 아래(화면 밖)로 빠진다.
 *   카메라가 머리 뒤에 있어 실제 어깨 자리가 화면에 들어오면 팔이 허공에서 시작한다 — 1인칭 게임의 팔처럼 몸은 그리지 않고
 *   위팔이 늘 화면 아래 테두리 너머로 이어지게 한다(팔꿈치 자리 계산은 실제 어깨에서 그대로).
 */
function upperArmAnchor(L) {
  return camera.position.clone().addScaledVector(BODY.up, -0.62).addScaledVector(BODY.right, L ? -0.24 : 0.24).addScaledVector(BODY.fwd, -0.05);
}
//   follow = 아래팔이 손 축을 따르려 한다(손 축 그대로 · 손목만 아래로 살짝 꺾임) — 대 쥔 손(372(8) 사용자 지시 「일자로 앞으로 주먹을 쥔 상태에서 손목만 살짝 밑으로 꺾는 형태 … 팔을 좌우 · 앞뒤로 당기는 자세」)
//   406 — 대를 세우면 손 축이 뒤 위를 가리켜 팔꿈치가 하늘로 올라갔다(측정 +3 ~ +12cm). 아래팔은 손 축을 따르되 늘 팔꿈치 쪽이 아래(손목이 꺾여 받는다)
//   385 — 소매는 두 마디(아래팔은 손목 쪽이 가늘고 · 위팔은 이두가 부푼다) + 팔꿈치 공 · 팔꿈치 끝 뼈(자뼈 팔꿈치머리)
function armTo(h, _elbowOld, t, follow = false) {
  // 409(9) 팔꿈치는 원 위에서 손목이 가장 덜 꺾이는 자리로(손 축을 뒤로 이은 곳 · 아래 바깥으로 조금)
  let want = wristW(h).add(new THREE.Vector3(0, 0, 1).applyQuaternion(h.root.quaternion).addScaledVector(BODY.up, -0.45).addScaledVector(BODY.right, h.left ? -0.25 : 0.25).normalize().multiplyScalar(0.27));
  if (follow) {
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(h.root.quaternion);
    z.y = Math.min(z.y - 0.16, -0.55);
    z.addScaledVector(BODY.right, h.left ? -0.15 : 0.15);
    want = wristW(h).addScaledVector(z.normalize(), 0.27);
  }
  const elbow = elbowIK(h, want);
  const K = h.left ? 'L' : 'R', arm = rig['arm' + K], upper = rig['upper' + K], joint = rig['elbow' + K], cuff = rig['cuff' + K], ole = rig['ole' + K];
  const w = wristW(h), d = elbow.clone().sub(w).normalize(), a = w.clone().addScaledVector(d, 0.012);
  const A = upperArmAnchor(h.left), su = A.clone().sub(elbow).normalize();
  stretch(arm, a, elbow, t * 0.85);
  stretch(upper, elbow, A, t * 1.0);
  joint.position.copy(elbow); joint.scale.setScalar(t * 0.9);
  // 팔꿈치 끝 뼈 — 굽은 각의 바깥(아래팔 · 위팔 방향의 반대 합)으로 살짝 튀어나온다
  const out = d.clone().add(su).negate();
  if (out.lengthSq() > 1e-6) { out.normalize(); ole.position.copy(elbow).addScaledVector(out, t * 0.42); ole.scale.setScalar(t * 0.62); ole.visible = h.root.visible; } else ole.visible = false;
  stretch(cuff, a, a.clone().addScaledVector(d, 0.03), t + 0.008);
  arm.visible = upper.visible = joint.visible = cuff.visible = h.root.visible;
}
const rig = {};
/** 긴 고무장갑은 소매 시보리 자리까지 장갑 색 */
function applyGloveCuff() { const g = GLOVES[O.glove], c = g?.long ? g.col : HCOL_BARE.cuff; rig.cuffR?.material.color.setHex(c); rig.cuffL?.material.color.setHex(c); }
/** 장갑을 바꾸면 두 손을 새 색으로 다시 쌓는다(자세 · 자리는 다음 프레임에 다시 잡힌다) */
function rebuildHands() {
  for (const k of ['vhR', 'vhL']) { const h = rig[k]; if (!h) continue; scene.remove(h.root); h.root.traverse((o) => { if (o.isInstancedMesh) o.dispose?.(); }); }
  setHandPalette();
  rig.vhR = makeVoxHand(false); rig.vhL = makeVoxHand(true); rig.handR = rig.vhR.root; rig.handL = rig.vhL.root;
  applyGloveCuff();
}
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
  // 372(8) 복셀 릴 — 손과 같은 복셀 인형 방식(칸 4mm · 릴 배율 1.45면 5.8mm) · 도는 것(로터 쪽 핸들 · 베일 · 드랙 노브)은 그대로 돈다
  //   로컬: +y = 대 쪽 · −z = 대 끝 쪽 · −x = 핸들 쪽 · 스풀 가운데 (0, −0.064) 축 = z
  const RC = { gm: 0x4a5058, gm2: 0x3c4249, dk: 0x262a30, dk2: 0x1b1e22, gold: 0xc9a24a, gold2: 0xa9862f, line: 0xdfe6ea, line2: 0xc6d0d6, knob: 0xe0c070, mark: 0x2a2010, wire: 0xd8dce0 };
  const SY = -0.064, cyl = (x, y, r) => Math.hypot(x, y - SY) <= r;
  rig.reel.add(voxFill(0.004, [-0.006, 0.006, -0.010, 0.002, -0.030, 0.030], (x, y, z) => (Math.abs(z) > 0.024 && y < -0.006 ? null : RC.gm)));   // 다리(릴 시트에 물리는 발)
  rig.reel.add(voxFill(0.004, [-0.006, 0.006, -0.048, -0.008, -0.004, 0.012], () => RC.gm2));   // 다리 기둥
  rig.reel.add(voxFill(0.004, [-0.016, 0.016, -0.084, -0.044, -0.012, 0.036], (x, y, z) => {   // 몸통 — 모서리를 깎은 둥근 상자 · 위 띠는 금색
    const ex = Math.abs(x) / 0.016, ey = Math.abs(y + 0.064) / 0.02, ez = Math.abs(z - 0.012) / 0.024;
    if (ex * ex + ey * ey > 1.55 || ey * ey + ez * ez > 1.6) return null;
    return y > -0.05 ? RC.gold : y < -0.078 ? RC.gm2 : RC.gm;
  }));
  rig.reel.add(voxFill(0.004, [-0.024, 0.024, SY - 0.024, SY + 0.024, -0.038, -0.010], (x, y, z) => {   // 로터 — 앞으로 갈수록 넓은 컵 · 창 넷
    const r = 0.02 + 0.004 * (-0.010 - z) / 0.028; if (!cyl(x, y, r)) return null;
    const a = Math.atan2(y - SY, x), win = Math.cos(a * 2) > 0.75 && z < -0.016 && z > -0.032 && Math.hypot(x, y - SY) > r - 0.005;
    return win ? RC.dk2 : RC.dk;
  }));
  rig.reel.add(voxFill(0.004, [-0.028, 0.028, SY - 0.028, SY + 0.028, -0.044, -0.038], (x, y) => (cyl(x, y, 0.027) ? RC.gold : null)));   // 로터 테 금색
  // 스풀 — 금속 심 + 감긴 줄 띠 셋(373 B — 줄이 나간 만큼 바깥 띠부터 사라져 스풀이 얇아진다 · 바닥이 보이면 금속 심)
  rig.reel.add(voxFill(0.004, [-0.010, 0.010, SY - 0.010, SY + 0.010, -0.064, -0.044], (x, y) => (cyl(x, y, 0.0095) ? RC.gm : null)));
  rig.spoolBands = [[0.0095, 0.0135], [0.0135, 0.0175], [0.0175, 0.021]].map(([r0, r1]) => {
    const m = voxFill(0.004, [-0.022, 0.022, SY - 0.022, SY + 0.022, -0.064, -0.044], (x, y, z) => { const r = Math.hypot(x, y - SY); return r > r0 && r <= r1 ? (Math.round(z / 0.004) % 2 ? RC.line : RC.line2) : null; });
    rig.reel.add(m); return m;
  });
  rig.reel.add(voxFill(0.004, [-0.026, 0.026, SY - 0.026, SY + 0.026, -0.068, -0.064], (x, y) => (cyl(x, y, 0.026) ? RC.gold2 : null)));   // 스풀 앞턱
  rig.knob = new THREE.Group(); rig.knob.position.set(0, SY, -0.068); rig.reel.add(rig.knob);   // 드랙 노브 — 축(z)으로 돈다 · 눈금 한 줄이 돌아가는 게 보인다
  rig.knob.add(voxFill(0.004, [-0.012, 0.012, -0.012, 0.012, -0.014, 0], (x, y, z) => (Math.hypot(x, y) > 0.0115 ? null : z < -0.010 && Math.abs(x) < 0.003 && y > 0 ? RC.mark : RC.knob)));
  rig.bail = new THREE.Group(); rig.bail.position.set(0, SY, -0.05); rig.reel.add(rig.bail);   // 베일 — 반원 철사(xy 평면 위쪽 반)
  rig.bail.add(voxFill(0.003, [-0.033, 0.033, -0.003, 0.033, -0.0015, 0.0015], (x, y) => { const d = Math.hypot(x, y); return y >= -0.0015 && Math.abs(d - 0.03) < 0.0022 ? RC.wire : null; }));
  rig.handle = new THREE.Group(); rig.handle.position.set(-0.02, SY, 0.016);
  rig.handle.add(voxFill(0.004, [-0.010, -0.002, 0, 0.048, -0.004, 0.004], (x, y) => (y > 0.04 && x > -0.004 ? null : RC.gm)));   // 핸들 팔
  rig.handleKnob = new THREE.Group(); rig.handleKnob.position.set(-0.018, 0.05, 0); rig.handle.add(rig.handleKnob);
  rig.handleKnob.add(voxFill(0.004, [-0.012, 0.012, -0.008, 0.008, -0.008, 0.008], (x, y, z) => (Math.abs(y) > 0.006 && Math.abs(z) > 0.006 ? null : Math.abs(x) > 0.009 ? RC.dk2 : RC.dk)));   // 손잡이(통통한 T)
  rig.reel.add(rig.handle);
  rig.reel.scale.setScalar(1.45);
  scene.add(rig.reel);
  // 손 · 소매 — 372(7) 복셀 손(makeVoxHand) · 팔뚝은 남색 소매(손목 시보리에서 팔꿈치로)
  setHandPalette();
  rig.vhR = makeVoxHand(false); rig.vhL = makeVoxHand(true);
  rig.handR = rig.vhR.root; rig.handL = rig.vhL.root;
  // 385 소매 원통 — 길이 축을 z로(stretch가 z를 늘린다) · 반지름 1을 두께 t로. 아래팔 = 손목(−z) 가늘게 · 위팔 = 어깨(+z) 굵게
  //   406 — 소매 옆선(단면 반지름을 길이 따라): 아래팔은 손목 0.7 → 팔꿈치 아래 살(완요골근) 1.08 · 위팔은 팔꿈치 0.95 → 이두 1.15 → 어깨 쪽 1.05
  const sleeveGeo = (prof) => { const g = new THREE.LatheGeometry(prof.map(([z, r]) => new THREE.Vector2(r, z - 0.5)), 9); g.rotateX(Math.PI / 2); return g; };
  const sleeveFlat = new THREE.MeshLambertMaterial({ color: HCOL.sleeve, flatShading: true });
  const FORE = [[0, 0.7], [0.3, 0.8], [0.62, 1.0], [0.85, 1.08], [1, 1.0]], UPPER = [[0, 0.95], [0.25, 1.1], [0.5, 1.15], [1, 1.05]];
  rig.armR = new THREE.Mesh(sleeveGeo(FORE), sleeveFlat); scene.add(rig.armR);
  rig.armL = new THREE.Mesh(sleeveGeo(FORE), sleeveFlat); scene.add(rig.armL);
  rig.upperR = new THREE.Mesh(sleeveGeo(UPPER), sleeveFlat); scene.add(rig.upperR);
  rig.upperL = new THREE.Mesh(sleeveGeo(UPPER), sleeveFlat); scene.add(rig.upperL);
  rig.oleR = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), sleeveFlat); scene.add(rig.oleR);
  rig.oleL = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), sleeveFlat); scene.add(rig.oleL);
  rig.elbowR = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), sleeveFlat); scene.add(rig.elbowR);
  rig.elbowL = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), sleeveFlat); scene.add(rig.elbowL);
  rig.cuffR = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lam(HCOL.cuff)); scene.add(rig.cuffR);
  rig.cuffL = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lam(HCOL.cuff)); scene.add(rig.cuffL);
  applyGloveCuff();
  rig.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 33 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xe8eef2 }));
  rig.line.frustumCulled = false; scene.add(rig.line);
  // 가이드 속 줄(스풀 → 가이드 여섯 → 대 끝) · 물속 줄(물에 든 자리 → 입 — 흐리게, 물 위로 비쳐 보이는 자리)
  rig.lineIn = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 8 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xe8eef2 }));
  rig.lineIn.frustumCulled = false; scene.add(rig.lineIn);
  rig.lineUW = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 9 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0x6f8c9a }));
  rig.lineUW.frustumCulled = false; scene.add(rig.lineUW);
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

// ── 물 높이(물때) · 수면 ──
const surfAt = (x, z) => waveAtJS(x, z, simT) + O.tide;

// ── 대 — 관절 사슬(휨) · 팔(끌려감) ─────────────────────────────────────────────
//  대 = 마디 RN개. 마디 i의 관절은 그 앞(대 끝 쪽) 모든 힘이 만드는 굽힘 모멘트(줄 장력 + 대 무게)를 그 관절의 강성으로 나눈 만큼 꺾이려 한다.
//  모멘트 = 지렛대 × 힘의 「대에 수직인 몫」 — 대를 고기 쪽으로 겨누면(줄과 나란히) 모멘트가 줄어 펴지고, 세우면(줄과 직각) 가장 휜다.
//  꺾임은 스프링 · 댐퍼로 따라간다(대의 고유 진동 · 맥박에 출렁 · 줄이 끊기면 튕겨 오르며 떤다).
//  손잡이 방향(팔)도 같은 힘의 모멘트를 받는다 — 마우스(겨눈 자리)로 돌아가려는 팔 스프링과 겨룬다 = 고기가 힘을 쓰면 대가 통째로 빨려 든다.
const RN = 18;
const ROD = { L: 5, seg: 0.3, K: 1, hz: 3, key: '', k: new Float64Array(RN), m: new Float64Array(RN), r: new Float64Array(RN * 3), w: new Float64Array(RN * 3), p: new Float64Array((RN + 1) * 3), d: new Float64Array(RN * 3), SM: new Float64Array(RN + 1), SX: new Float64Array(RN + 1), SZ: new Float64Array(RN + 1), b: new THREE.Vector3(0, 0.55, -1).normalize(), Om: new THREE.Vector3(), pull: 0 };
const ARM_K = () => (O.armK ?? 10) * (typeof P === 'undefined' ? 1 : injArm());   // 팔이 대를 붙드는 강성(kgf·m / rad) — 기본 10(372(8) 사용자 조율 「10 정도가 딱 적당」 · 14면 1kgf가 4m 끝에서 직각으로 당길 때 약 16° 끌려간다)
function rotv(vx, vy, vz, rx, ry, rz, out, o) {
  const th = Math.hypot(rx, ry, rz);
  if (th < 1e-9) { out[o] = vx; out[o + 1] = vy; out[o + 2] = vz; return; }
  const kx = rx / th, ky = ry / th, kz = rz / th, c = Math.cos(th), s = Math.sin(th), kd = (kx * vx + ky * vy + kz * vz) * (1 - c);
  out[o] = vx * c + (ky * vz - kz * vy) * s + kx * kd;
  out[o + 1] = vy * c + (kz * vx - kx * vz) * s + ky * kd;
  out[o + 2] = vz * c + (kx * vy - ky * vx) * s + kz * kd;
}
/** 대 허리 맞추기 — 손잡이를 수평으로 들고 끝을 수직으로 rodKg만큼 당기면 끝이 75° 꺾이는 강성 K(2D 정적 풀이 · 이분 탐색) */
function calibRod(L, ratedKg, action) {
  const sg = L / RN;
  const solve = (K) => {
    const th = new Float64Array(RN), X = new Float64Array(RN + 1);
    for (let it = 0; it < 240; it++) {
      let ang = 0, x = 0; X[0] = 0;
      for (let i = 0; i < RN; i++) { if (i > 0) ang += th[i]; x += Math.cos(ang) * sg; X[i + 1] = x; }
      for (let i = 1; i < RN; i++) { const tgt = cl(-(X[RN] - X[i]) * ratedKg / (K * (0.04 + Math.pow(1 - i / RN, action))), -0.55, 0.55); th[i] += 0.2 * (tgt - th[i]); }
    }
    let a = 0; for (let i = 1; i < RN; i++) a += th[i]; return -a;
  };
  // 무른 쪽에서는 대가 말려 꺾임이 오히려 줄어드는 구간이 있다 — 단단한 쪽에서 내려오며 처음 75°를 넘는 자리를 잡고 그 사이만 가른다
  let hiK = 20000, loK = hiK;
  while (loK > 1e-3 && solve(loK) < 75 * D2R) { hiK = loK; loK *= 0.7; }
  let lo = Math.log(loK), hi = Math.log(hiK);
  for (let n = 0; n < 24; n++) { const mid = (lo + hi) / 2; if (solve(Math.exp(mid)) > 75 * D2R) lo = mid; else hi = mid; }
  return Math.exp((lo + hi) / 2);
}
function rodSetup(s) {
  const key = `${s.rodLen}/${s.rodKg}/${s.action}`;
  if (ROD.key === key) return;
  ROD.key = key; ROD.L = s.rodLen; ROD.seg = s.rodLen / RN; ROD.K = calibRod(s.rodLen, s.rodKg, s.action);
  const mass = 0.1 + 0.035 * s.rodLen; let sum = 0;
  for (let i = 0; i < RN; i++) { ROD.k[i] = ROD.K * (0.04 + Math.pow(1 - i / RN, s.action)); ROD.m[i] = 1 - 0.6 * i / RN; sum += ROD.m[i]; }
  for (let i = 0; i < RN; i++) ROD.m[i] *= mass / sum;
  ROD.r.fill(0); ROD.w.fill(0); ROD.Om.set(0, 0, 0);
  ROD.hz = 2.2 + 6 / s.rodLen;   // 대 고유 진동(긴 대일수록 느리게 출렁)
}
function rodGeom(B) {
  const P = ROD.p, Dd = ROD.d, r = ROD.r, sg = ROD.seg;
  P[0] = B.x; P[1] = B.y; P[2] = B.z; Dd[0] = ROD.b.x; Dd[1] = ROD.b.y; Dd[2] = ROD.b.z;
  for (let i = 0; i < RN; i++) {
    if (i > 0) rotv(Dd[i * 3 - 3], Dd[i * 3 - 2], Dd[i * 3 - 1], r[i * 3], r[i * 3 + 1], r[i * 3 + 2], Dd, i * 3);
    P[i * 3 + 3] = P[i * 3] + Dd[i * 3] * sg; P[i * 3 + 4] = P[i * 3 + 1] + Dd[i * 3 + 1] * sg; P[i * 3 + 5] = P[i * 3 + 2] + Dd[i * 3 + 2] * sg;
  }
}
const _ax = new THREE.Vector3(), _tq = new THREE.Vector3(), _tmp = new THREE.Vector3();
/** 한 걸음(h초) — B = 손잡이 끝 · Fv = 대 끝에 걸린 줄 힘(kgf 벡터) · aim = 마우스로 겨눈 방향 */
function rodStep(h, B, Fv, aim) {
  rodGeom(B);
  const P = ROD.p, Dd = ROD.d, r = ROD.r, w = ROD.w, m = ROD.m, SM = ROD.SM, SX = ROD.SX, SZ = ROD.SZ;
  // 대 무게 — 마디 가운데에 걸린 무게의 뒤쪽 누적(관절마다 모멘트를 한 번에 낸다)
  SM[RN] = 0; SX[RN] = 0; SZ[RN] = 0;
  for (let j = RN - 1; j >= 0; j--) { const mx = (P[j * 3] + P[j * 3 + 3]) / 2, mz = (P[j * 3 + 2] + P[j * 3 + 5]) / 2; SM[j] = SM[j + 1] + m[j]; SX[j] = SX[j + 1] + m[j] * mx; SZ[j] = SZ[j + 1] + m[j] * mz; }
  const om = 2 * Math.PI * ROD.hz, om2 = om * om, zz = 2 * 0.26 * om;
  const tx = P[RN * 3], ty = P[RN * 3 + 1], tz = P[RN * 3 + 2];
  for (let i = 1; i < RN; i++) {
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], ax = tx - px, ay = ty - py, az = tz - pz;
    let Mx = ay * Fv.z - az * Fv.y + (SZ[i] - pz * SM[i]);
    let My = az * Fv.x - ax * Fv.z;
    let Mz = ax * Fv.y - ay * Fv.x - (SX[i] - px * SM[i]);
    const dx = Dd[i * 3 - 3], dy = Dd[i * 3 - 2], dz = Dd[i * 3 - 1], dm = Mx * dx + My * dy + Mz * dz;
    Mx -= dx * dm; My -= dy * dm; Mz -= dz * dm;
    const k = ROD.k[i], o = i * 3;
    w[o] += ((Mx / k - r[o]) * om2 - w[o] * zz) * h; w[o + 1] += ((My / k - r[o + 1]) * om2 - w[o + 1] * zz) * h; w[o + 2] += ((Mz / k - r[o + 2]) * om2 - w[o + 2] * zz) * h;
    r[o] += w[o] * h; r[o + 1] += w[o + 1] * h; r[o + 2] += w[o + 2] * h;
    const t = Math.hypot(r[o], r[o + 1], r[o + 2]); if (t > 0.55) { const f = 0.55 / t; r[o] *= f; r[o + 1] *= f; r[o + 2] *= f; }
  }
  // 팔 — 손(릴 시트) 둘레 모멘트 vs 겨눈 방향으로 돌아가려는 팔 스프링
  const hx = B.x + ROD.b.x * 0.3, hy = B.y + ROD.b.y * 0.3, hz = B.z + ROD.b.z * 0.3;
  _tq.set((ty - hy) * Fv.z - (tz - hz) * Fv.y + (SZ[0] - hz * SM[0]), (tz - hz) * Fv.x - (tx - hx) * Fv.z, (tx - hx) * Fv.y - (ty - hy) * Fv.x - (SX[0] - hx * SM[0]));
  _ax.crossVectors(ROD.b, aim); const sA = _ax.length(), A = Math.atan2(sA, ROD.b.dot(aim));
  if (sA > 1e-6) _tq.addScaledVector(_ax, ARM_K() * A / sA);
  const I = ARM_K() / 49;
  ROD.Om.addScaledVector(_tq, h / I).multiplyScalar(1 - Math.min(0.9, 2 * 0.8 * 7 * h));
  const th = ROD.Om.length() * h;
  if (th > 1e-9) { _tmp.copy(ROD.Om).normalize(); ROD.b.applyAxisAngle(_tmp, th).normalize(); }
  if (ROD.b.y < -0.6) { ROD.b.y = -0.6; ROD.b.normalize(); }
  ROD.pull = Math.acos(cl(ROD.b.dot(aim), -1, 1));
}
const rodPt = (i, out = new THREE.Vector3()) => out.set(ROD.p[i * 3], ROD.p[i * 3 + 1], ROD.p[i * 3 + 2]);
const rodDir = (i, out = new THREE.Vector3()) => out.set(ROD.d[i * 3], ROD.d[i * 3 + 1], ROD.d[i * 3 + 2]);

// ── 고기 — 어종 체형 3D(로컬 +X = 입 · 대가리 쪽 · +Y = 등 · +Z = 오른쪽 옆구리 · 길이 1 · 입이 원점) ──
const FISHCOL = {
  deep: { back: 0x30353a, side: 0x7a8288, belly: 0xc9cdd1 },
  fusi: { back: 0x27506c, side: 0xaab8c0, belly: 0xe6eaec, stripe: 0xd8b832 },
  tuna: { back: 0x15223c, side: 0x8a9cac, belly: 0xdde2e6 },
  flat: { back: 0x5c4a33, side: 0x6a5840, belly: 0xece8de },
  squid: { back: 0xb89478, side: 0xc8aa92, belly: 0xe0d0c0 },
  cuttle: { back: 0x6e5038, side: 0x8a6a4c, belly: 0xd8ccbc },
  octo: { back: 0x8a4e3c, side: 0xa0624c, belly: 0xc89480 },
};
function fishGeo(shape) {
  const P = [], C = [], pal = FISHCOL[shape];
  const cv = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const cBack = cv(pal.back), cSide = cv(pal.side), cBelly = cv(pal.belly), cStripe = pal.stripe ? cv(pal.stripe) : null;
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return s - Math.floor(s); };
  /** 세모 하나 — hint(안쪽 한 점)가 있으면 바깥을 향하게 뒤집는다 */
  const tri = (a, b, c, ca, cb, cc, hint) => {
    if (hint) {
      const n = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a)));
      const ctr = new THREE.Vector3((a[0] + b[0] + c[0]) / 3 - hint[0], (a[1] + b[1] + c[1]) / 3 - hint[1], (a[2] + b[2] + c[2]) / 3 - hint[2]);
      if (n.dot(ctr) < 0) { [b, c] = [c, b]; [cb, cc] = [cc, cb]; }
    }
    P.push(...a, ...b, ...c); C.push(...ca, ...cb, ...cc);
  };
  const colAt = (sy, x, z) => {
    if (shape === 'flat') return sy > 0 ? (hash(Math.round(x * 30), Math.round(z * 30)) > 0.7 ? cv(0x3e3020) : cBack) : cBelly;
    if (shape === 'cuttle' && sy > 0.3 && ((x * 22) % 1 + 1) % 1 < 0.45) return cv(0x4a3424);
    if ((shape === 'squid' || shape === 'octo') && sy > 0 && hash(Math.round(x * 40), Math.round(z * 40)) > 0.82) return cv(0x6a4030);
    if (cStripe && sy > -0.05 && sy < 0.18) return cStripe;
    return sy > 0.38 ? cBack : sy < -0.4 ? cBelly : cSide;
  };
  const lerpK = (ks, vs, s) => { for (let i = 0; i < ks.length - 1; i++) if (s <= ks[i + 1]) return lerp(vs[i], vs[i + 1], (s - ks[i]) / (ks[i + 1] - ks[i])); return vs[vs.length - 1]; };
  /** 몸통 고리 잇기 — st = [{x, yc, h, w}] 앞에서 뒤로 */
  const loft = (st, ring = 10, capFront = true, capBack = true) => {
    const ringPt = (q, a) => [q.x, q.yc + q.h * Math.sin(a), q.w * Math.cos(a)];
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < ring; j++) {
      const a0 = j / ring * Math.PI * 2, a1 = (j + 1) / ring * Math.PI * 2, A = st[i], B = st[i + 1];
      const p00 = ringPt(A, a0), p10 = ringPt(B, a0), p11 = ringPt(B, a1), p01 = ringPt(A, a1);
      const hint = [(A.x + B.x) / 2, (A.yc + B.yc) / 2, 0];
      const c0 = colAt(Math.sin(a0), A.x, p00[2]), c1 = colAt(Math.sin(a1), A.x, p01[2]);
      tri(p00, p10, p11, c0, c0, c1, hint); tri(p00, p11, p01, c0, c1, c1, hint);
    }
    void capFront; void capBack;
  };
  const prof = (ks, vs, x0, x1, H, W, n = 12, yc = () => 0) => Array.from({ length: n }, (_, i) => { const s = i / (n - 1), f = lerpK(ks, vs, s); return { x: lerp(x0, x1, s), yc: yc(s), h: Math.max(0.002, H * f), w: Math.max(0.002, W * f) }; });
  const fin = (pts, col) => { for (let i = 1; i < pts.length - 1; i++) tri(pts[0], pts[i], pts[i + 1], col, col, col, null); };
  const K8 = [0, 0.06, 0.18, 0.35, 0.55, 0.75, 0.9, 1];
  if (shape === 'deep' || shape === 'fusi' || shape === 'tuna') {
    const H = { deep: 0.2, fusi: 0.115, tuna: 0.14 }[shape], W = { deep: 0.07, fusi: 0.085, tuna: 0.115 }[shape];
    const F8 = shape === 'tuna' ? [0, 0.5, 0.86, 1, 0.92, 0.6, 0.25, 0.12] : [0, 0.55, 0.88, 1, 0.9, 0.58, 0.3, 0.22];
    const xt = shape === 'deep' ? -0.8 : -0.84;
    const st = prof(K8, F8, 0, xt, H, W, 13, (s) => (shape === 'deep' ? 0.03 * Math.sin(Math.PI * s) : 0));
    loft(st, 10);
    const tb = st[st.length - 1], fc = cBack;
    const span = { deep: 0.17, fusi: 0.16, tuna: 0.26 }[shape], tl = { deep: 0.2, fusi: 0.22, tuna: 0.2 }[shape], notch = { deep: 0.11, fusi: 0.06, tuna: 0.04 }[shape];
    fin([[tb.x, tb.h, 0], [tb.x - tl, span, 0], [tb.x - tl + notch, 0, 0], [tb.x, -tb.h, 0]], fc);
    fin([[tb.x - tl + notch, 0, 0], [tb.x - tl, -span, 0], [tb.x, -tb.h, 0]], fc);
    const top = (x) => { const q = st[Math.round(cl(-x / -xt, 0, 1) * (st.length - 1))]; return q.yc + q.h; };
    const bot = (x) => { const q = st[Math.round(cl(-x / -xt, 0, 1) * (st.length - 1))]; return q.yc - q.h; };
    const dh = shape === 'deep' ? 0.08 : 0.05;
    fin([[-0.22, top(-0.22) - 0.005, 0], [-0.56, top(-0.56) - 0.005, 0], [-0.5, top(-0.5) + dh * 0.6, 0], [-0.26, top(-0.26) + dh, 0]], cBack);
    fin([[-0.5, bot(-0.5) + 0.005, 0], [-0.66, bot(-0.66) + 0.005, 0], [-0.6, bot(-0.6) - 0.045, 0]], cSide);
    for (const zs of [1, -1]) fin([[-0.22, -0.01, zs * W * 0.8], [-0.3, -0.03, zs * (W + 0.06)], [-0.34, -0.005, zs * W * 0.7]], cSide);
  } else if (shape === 'flat') {
    const st = prof(K8, [0, 0.5, 0.85, 1, 0.95, 0.7, 0.35, 0.22], 0, -0.82, 0.035, 0.22, 13);
    loft(st, 10);
    const sk = (x, zs) => { const q = st[Math.round(cl(-x / 0.82, 0, 1) * (st.length - 1))]; return [x, 0, zs * (q.w + 0.035)]; };
    for (const zs of [1, -1]) for (let i = 0; i < 8; i++) {
      const x0 = -0.1 - i * 0.08, x1 = x0 - 0.08, q0 = st[Math.round((-x0 / 0.82) * 12)], q1 = st[Math.round((-x1 / 0.82) * 12)];
      fin([[x0, 0, zs * q0.w * 0.95], sk(x0, zs), sk(x1, zs), [x1, 0, zs * q1.w * 0.95]], cv(0x4e3e2a));
    }
    const tb = st[st.length - 1];
    fin([[tb.x, 0, tb.w], [tb.x - 0.16, 0, 0.1], [tb.x - 0.16, 0, -0.1], [tb.x, 0, -tb.w]], cv(0x4e3e2a));
  } else if (shape === 'squid' || shape === 'cuttle') {
    const isS = shape === 'squid';
    const H = isS ? 0.07 : 0.055, W = isS ? 0.075 : 0.13;
    const arms = prof([0, 1], [0.12, 1], 0, isS ? -0.38 : -0.32, 0.045, 0.045, 6);
    loft(arms, 8);
    const head = prof([0, 0.5, 1], [0.7, 1, 0.85], isS ? -0.38 : -0.32, isS ? -0.47 : -0.4, 0.06, isS ? 0.06 : 0.08, 4);
    loft(head, 8);
    const mantle = prof([0, 0.15, 0.6, 0.9, 1], [0.9, 1, 0.9, 0.45, 0.02], isS ? -0.47 : -0.4, -1, H / 0.9 * 0.9, W, 11);
    loft(mantle, 10);
    const fc = isS ? cv(0xd0b8a6) : cv(0x8a6a50), fw = isS ? 0.085 : 0.028;
    for (const zs of [1, -1]) for (let i = 0; i < mantle.length - 1; i++) {
      const a = mantle[i], b = mantle[i + 1], wa = a.w + fw * Math.sin(Math.PI * cl((i) / (mantle.length - 1) * 1.05, 0, 1)), wb = b.w + fw * Math.sin(Math.PI * cl((i + 1) / (mantle.length - 1) * 1.05, 0, 1));
      fin([[a.x, 0, zs * a.w * 0.9], [a.x, 0, zs * wa], [b.x, 0, zs * wb], [b.x, 0, zs * b.w * 0.9]], fc);
    }
  } else if (shape === 'octo') {
    const sac = prof([0, 0.3, 0.7, 1], [0.55, 1, 0.8, 0.05], -0.32, -0.72, 0.17, 0.15, 9, () => 0.06);
    loft(sac, 10);
    const head = prof([0, 1], [0.6, 0.9], -0.24, -0.33, 0.09, 0.1, 3, () => 0.02);
    loft(head, 8);
    for (let k = 0; k < 8; k++) {
      const ak = k / 8 * Math.PI * 2, sy = Math.sin(ak) * 0.34, sz = Math.cos(ak) * 0.34;
      const pts = Array.from({ length: 6 }, (_, i) => { const s = i / 5; return { x: lerp(-0.24, 0, s), yc: sy * s * 0.5 + 0.03 * Math.sin(s * 6 + k), h: lerp(0.032, 0.005, s), w: lerp(0.032, 0.005, s), z: sz * s * 0.5 }; });
      // 팔은 z로도 벌어진다 — 고리를 z만큼 민다
      for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 5; j++) {
        const a0 = j / 5 * Math.PI * 2, a1 = (j + 1) / 5 * Math.PI * 2, A = pts[i], B2 = pts[i + 1];
        const rp = (q, a) => [q.x, q.yc + q.h * Math.sin(a), q.z + q.w * Math.cos(a)];
        const hint = [(A.x + B2.x) / 2, (A.yc + B2.yc) / 2, (A.z + B2.z) / 2], c0 = colAt(Math.sin(a0), A.x, A.z), c1 = colAt(Math.sin(a1), A.x, A.z);
        tri(rp(A, a0), rp(B2, a0), rp(B2, a1), c0, c0, c1, hint); tri(rp(A, a0), rp(B2, a1), rp(A, a1), c0, c1, c1, hint);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('fcol', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  return geo;
}
const b4GLSL = 'float b4(vec2 p){ vec2 q=mod(floor(p),2.); return (q.x*2.+q.y*3.-q.x*q.y*4.)/4.+0.125; }';
/** 물속에 있는 꼭짓점은 굴절(겉보기 깊이 ×0.75)한 자리를 눈에서 수면으로 쏘아 그 수면 자리에 그린다 — 물 위로 비쳐 보이는 모습 그대로(X · Y · Z 자세 · 체형) */
const fishMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uSurf: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: 0.6 }, uWater: { value: new THREE.Color(0x1e4f86) }, uClar: { value: 1 } },
  vertexShader: `
    attribute vec3 fcol; uniform float uSurf;
    varying vec3 vCol; varying vec3 vN; varying float vDepth; varying vec3 vW;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      vN=normalize(mat3(modelMatrix)*normal); vCol=fcol; vW=w.xyz;
      float d=uSurf-w.y; vDepth=max(d,0.);
      vec3 p=w.xyz;
      if(d>0.){ vec3 A=vec3(p.x,uSurf-d*0.75,p.z); vec3 Cm=cameraPosition; float t=(uSurf+0.07-Cm.y)/(A.y-Cm.y); p=Cm+(A-Cm)*t; }
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
  fragmentShader: `
    uniform vec3 uSun, uSunCol, uWater; uniform float uAmb, uClar;
    varying vec3 vCol; varying vec3 vN; varying float vDepth; varying vec3 vW;
    ${b4GLSL}
    void main(){
      vec3 n=normalize(vN); vec3 v=normalize(cameraPosition-vW);
      if(vDepth>0. && dot(n,v)<-0.05) discard;
      if(dot(n,v)<0.) n=-n;
      vec3 c=vCol*(uAmb+max(dot(n,uSun),0.)*0.7);
      float flash=pow(max(dot(reflect(-uSun,n),v),0.),5.)*(1.-abs(n.y));
      c+=uSunCol*flash*0.55;
      if(vDepth>0.){
        float k=clamp(vDepth/3.5,0.,1.);
        c=mix(c*0.6,uWater*0.5,0.3+0.55*k);
        if(exp(-vDepth/2.6)*uClar<b4(gl_FragCoord.xy)) discard;
      }
      gl_FragColor=vec4(c,1.);
    }`,
});
const fishMesh = new THREE.Mesh(new THREE.BufferGeometry(), fishMat);
/** 373 C 갸프 상처 — 고기 몸을 가로지르는 검붉은 토막(몸 길이 1 기준 · 몸 양옆으로 조금 비어져 나온다) */
const gaffWound = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.2), new THREE.MeshBasicMaterial({ color: 0x4a1410 }));
gaffWound.visible = false; fishMesh.add(gaffWound);
function showGaffWound(s01) { gaffWound.position.set(-cl(s01, 0.12, 0.85), 0.01, 0); gaffWound.visible = true; }
/** 373 B 무리 걸림 — 같이 올라온 고기 몸(필요할 때 만든다) */
const extraFish = [];
function extraMesh(i, shape) {
  let m = extraFish[i];
  if (!m) { m = new THREE.Mesh(new THREE.BufferGeometry(), fishMat); m.frustumCulled = false; scene.add(m); extraFish[i] = m; }
  if (m.userData.shape !== shape) { m.geometry = fishGeoOf(shape); m.userData.shape = shape; }
  return m;
}
/** 373 B 펴진 바늘 — 은빛 철사 세 토막(바늘 끝이 벌어진 J) */
const bentHook = (() => {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xd8dde2 });
  [[0, 0, 0, 0.035, 0], [0, -0.035, 0.01, 0.012, 0.9], [0.012, -0.05, 0.022, 0.012, 1.9]].forEach(([x, y, w, h, rz]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.004, h || 0.035, 0.004), mat); b.position.set(x, y, 0); b.rotation.z = rz; g.add(b);
  });
  g.visible = false; scene.add(g); return g;
})();
fishMesh.visible = false; fishMesh.frustumCulled = false; scene.add(fishMesh);
/** 372(4) 바늘 — 입술 · 입가에 걸리면 물 밖에서 은빛 굽은 바늘이 보인다(목구멍은 안 보임 — 줄만 입속으로 든다) */
const hookGlint = new THREE.Mesh(new THREE.TorusGeometry(1, 0.28, 3, 8, Math.PI * 1.25), new THREE.MeshBasicMaterial({ color: 0xf2f6f8 }));
hookGlint.visible = false; hookGlint.frustumCulled = false; scene.add(hookGlint);
const geoCache = {};
const fishGeoOf = (shape) => (geoCache[shape] ??= fishGeo(shape));

/**
 * 409 D — 복셀 고기(사용자 결정 「통발 창의 복셀 고기로」). 게임이 생물 모듈(`env.voxFish` — voxCreatures)을 넘기면
 * 어종 도감 그림으로 빚은 몸 · 헤엄 방식별 마디(돔 3 · 우럭 4 · 참치 꼬리자루) · C자 튕김을 쓴다.
 * 자리 · 자세는 옛 몸(fishMesh)의 행렬을 그대로 받는다(싸움 · 뜰채 · 들어 보이기 · 돌려 보기 코드는 그대로) — 그릴 때만 바꿔 낀다.
 * 모듈이 없거나(시험장) 그 어종 그림이 없으면 매끈한 일곱 체형 그대로.
 */
const VOXF = env.voxFish ?? null;
const fishVoxG = new THREE.Group(); fishVoxG.matrixAutoUpdate = false; fishVoxG.visible = false; scene.add(fishVoxG);
/** 고기 모형 좌표(옛 몸과 같다 — 입 = 원점 · 몸은 −x · 길이 1 · 등 +y) */
const fishVoxModel = new THREE.Group(); fishVoxG.add(fishVoxModel);
let VF = null;
const voxU = { uSurf: fishMat.uniforms.uSurf, uWater: fishMat.uniforms.uWater, uClar: fishMat.uniforms.uClar };
/** 복셀 블록 재질에 물속 비침(굴절 자리 · 물빛 · 깊이 디더)을 넣는다 — 옛 고기 셰이더와 같은 식 */
function voxUnderwater(mat) {
  if (mat.userData.uw) return; mat.userData.uw = true;
  const prev = mat.onBeforeCompile;   // 409(2) 복셀 재질의 매끈한 법선 단계를 살린다
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, voxU);
    sh.vertexShader = 'uniform float uSurf; varying float vDepthU;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
        wP = instanceMatrix * wP;
        #endif
        wP = modelMatrix * wP; float dU = uSurf - wP.y; vDepthU = max(dU, 0.);
        if (dU > 0.) { vec3 A = vec3(wP.x, uSurf - dU * 0.75, wP.z); vec3 Cm = cameraPosition; float tt = (uSurf + 0.07 - Cm.y) / (A.y - Cm.y); vec3 pp = Cm + (A - Cm) * tt; gl_Position = projectionMatrix * viewMatrix * vec4(pp, 1.); } }`);
    sh.fragmentShader = 'uniform vec3 uWater; uniform float uClar; varying float vDepthU;\n' + b4GLSL + '\n' + sh.fragmentShader.replace(/}\s*$/, `  if (vDepthU > 0.) { float kU = clamp(vDepthU / 3.5, 0., 1.); gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.6, uWater * 0.5, 0.3 + 0.55 * kU); if (exp(-vDepthU / 2.6) * uClar < b4(gl_FragCoord.xy)) discard; }\n}`);
  };
  mat.needsUpdate = true;
}
/** 이 어종의 복셀 몸으로 바꾼다(없으면 옛 몸) */
function useVoxFish(id, stain = 0) {
  if (VF) { fishVoxModel.remove(VF.ad); VF.ad.traverse((o) => { if (o.material) o.material.dispose(); }); }
  VF = null; fishMesh.add(gaffWound); fishVoxG.visible = false;
  if (!VOXF || !id) return;
  let c = null;
  try { c = VOXF.build({ id, isFish: true, sizeCm: 30, stain, stepHz: 0 }); } catch (e) { c = null; }
  if (!c || !c.fish) return;
  c.anim(0, { walk: 0, swim: 0, startle: 0, water: 1, held: false, dist: 0, heading: 0 }, 0.016);
  // 몸 상자 — 블록 가운데를 훑는다(InstancedMesh는 Box3가 칸을 보지 않는다)
  c.root.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(); let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
  c.root.traverse((o) => { if (!o.isInstancedMesh) return; o.frustumCulled = false; voxUnderwater(o.material); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); p.setFromMatrixPosition(m); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } });
  const Lm = Math.max(1e-3, z1 - z0), cy = (y0 + y1) / 2;
  // 뿌리 앞(+z) → 모형 +x(입 쪽) · 입을 원점에 · 길이 1
  const ad = new THREE.Group(); ad.add(c.root);
  ad.rotation.y = Math.PI / 2; ad.scale.setScalar(1 / Lm); ad.position.set(-z1 / Lm, -cy / Lm, 0);
  fishVoxModel.add(ad); fishVoxModel.add(gaffWound);
  VF = { c, ad, t: 0, dist: 0, prev: null, pat: 'none' };
}
/** 한 틀 — 헤엄 세기 · 놀람 · 방향(몸이 지나온 길을 따라 휜다)을 몸에 넣는다 */
function stepVoxFish(dt) {
  if (!VF) return;
  const e = fishMesh.matrix.elements, len = Math.hypot(e[0], e[1], e[2]) || 1;
  const pos = V(e[12], e[13], e[14]);
  const sp = VF.prev ? pos.distanceTo(VF.prev) / Math.max(1e-3, dt) : 0; VF.prev = pos;
  VF.t += dt; VF.dist += Math.min(sp * dt, len) / len * 30;
  const pat = F.st?.pattern ?? 'none';
  if (pat !== VF.pat) { if (pat === 'dive' || pat === 'lateral') VF.c.cStart?.(Math.random() < 0.5 ? -1 : 1); VF.pat = pat; }
  const hold = LAND.mode === 'hold';
  const startle = hold ? (LAND.flapE ?? 0) : F.kickT > 0 ? 1 : 0;
  const swim = hold ? 0 : cl(sp / (len * 2.5), 0, 1);
  VF.c.anim(VF.t, { walk: 0, swim, startle, water: 1, held: hold, gasp: hold ? 1 : startle * 0.5, breath: hold ? 0.8 : 1.4, dist: VF.dist, heading: Math.atan2(e[0], e[2]) }, dt);
}

// ── 물보라 · 먹물 · 물결 고리 ──
const splash = (() => {
  const N = 160, g = new THREE.BufferGeometry(), P = new Float32Array(N * 3);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xf2f6f8, size: 2, sizeAttenuation: false }));
  pts.frustumCulled = false; scene.add(pts);
  return { pts, P, g, list: [], N };
})();
const ink = (() => {
  const N = 60, g = new THREE.BufferGeometry(), P = new Float32Array(N * 3);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x14100e, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.85 }));
  pts.frustumCulled = false; scene.add(pts);
  return { P, g, list: [], N };
})();
const rings = Array.from({ length: 10 }, () => {
  const pts = Array.from({ length: 25 }, (_, i) => new THREE.Vector3(Math.cos(i / 24 * Math.PI * 2), 0, Math.sin(i / 24 * Math.PI * 2)));
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0 }));
  l.visible = false; l.frustumCulled = false; scene.add(l);
  return { l, t: 1, x: 0, z: 0, r0: 0.2, grow: 1.5 };
});
// ── 405 밑밥 — 빈 손 주걱 던지기 · 나는 덩이 · 물속 구름 · 잡어 떼 · 찌 둘레 빛 · 조준 고리 ──
//  게임은 `EXT.chum = { parcels: [{ id, x, d, z, spread, alpha, type, contacted }], zako: { x, d, strength, radiusM }, glow }`(게임 좌표 —
//  바라보는 쪽 거리 d · 오른쪽 옆 x · 깊이 z m)와 `EXT.chumAim = { d, x, ok }`를 매 프레임 넣고, 던질 때 `chumThrow`를 부른다.
//  시험장(EXT.chum 없음)은 엔진이 core 밑밥 물리(C4.createChumParcel · stepChum · stepZakoSwarm)를 직접 돌린다.
const CHUM_HAND_S = 0.9, CHUM_RELEASE_S = 0.5;
const CHUM_COL = { powder: [0.92, 0.58, 0.46], grain: [0.96, 0.86, 0.52], ball: [0.78, 0.46, 0.36] };   // 크릴 섞은 집어제는 분홍빛 · 압맥은 연노랑 · 고비중은 짙은 갈색
const CH = (() => {
  const N = 1600, g = new THREE.BufferGeometry(), P = new Float32Array(N * 3), Cc = new Float32Array(N * 3);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  const cloud = new THREE.Points(g, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95 }));
  cloud.frustumCulled = false; scene.add(cloud);
  const NZ = 70, zg = new THREE.BufferGeometry(), ZP = new Float32Array(NZ * 3);
  zg.setAttribute('position', new THREE.BufferAttribute(ZP, 3));
  const zako = new THREE.Points(zg, new THREE.PointsMaterial({ color: 0x1e2c2e, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.75 }));
  zako.frustumCulled = false; scene.add(zako);
  const NB = 36, bg = new THREE.BufferGeometry(), BP = new Float32Array(3 * NB);   // 406 — 흩날림 · 공중 분해는 점이 여럿
  bg.setAttribute('position', new THREE.BufferAttribute(BP, 3));
  const ball = new THREE.Points(bg, new THREE.PointsMaterial({ color: 0xb88a68, size: 3, sizeAttenuation: false }));
  ball.frustumCulled = false; ball.visible = false; scene.add(ball);
  const loop = (col) => {
    const pts = Array.from({ length: 33 }, (_, i) => new THREE.Vector3(Math.cos(i / 32 * Math.PI * 2), 0, Math.sin(i / 32 * Math.PI * 2)));
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9 }));
    l.visible = false; l.frustumCulled = false; scene.add(l); return l;
  };
  const aim = loop(0xd8b46a), glow = loop(0xe8c878);
  // 주걱 — 자루(검은 카본) + 컵(바랜 주황 플라스틱)
  const ladle = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 1, 6).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x24282c }));
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xd8823a, side: THREE.DoubleSide }));
  ladle.add(stick, cup); ladle.visible = false; scene.add(ladle);
  return { N, g, P, Cc, cloud, NZ, zg, ZP, zako, NB, bg, BP, ball, aim, glow, ladle, stick, cup, th: null, local: [], zk: null, nextId: 1, aiming: false, charge: false, chargeT: 0 };
})();
/** 게임 좌표(거리 d · 오른쪽 옆 lat) → 무대 [X, Z] — 383 `flowLocal`과 같은 축 */
function g2w(d, lat) {
  const o = ORG.set ? ORG : cam0(), b = (RD?.yaw0 ?? camYaw()) * D2R;
  return [o.x + Math.sin(b) * d + Math.cos(b) * lat, o.z - Math.cos(b) * d + Math.sin(b) * lat];
}
/** 무대 [X, Z] → 게임 좌표 { d, x } */
function w2g(X, Z) {
  const o = ORG.set ? ORG : cam0(), b = (RD?.yaw0 ?? camYaw()) * D2R, ex = X - o.x, ez = Z - o.z;
  return { d: ex * Math.sin(b) - ez * Math.cos(b), x: ex * Math.cos(b) + ez * Math.sin(b) };
}
/** 화면 점(−1 ~ 1 · 아래 +) → 물 위 자리(게임 좌표) — 수평선 위면 null */
function waterPick(mx, my) {
  const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(mx, -my), camera);
  const r = rc.ray; if (r.direction.y > -1e-3) return null;
  const t = (O.tide - r.origin.y) / r.direction.y; if (t > 400) return null;
  return w2g(r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t);
}
const hash01 = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
/** 시험장 — 엔진이 직접 밑밥 물리를 돌린다(게임은 자기 것을 넘긴다) */
function chumLocalStep(dt) {
  if (EXT.chum || !C4.stepChum) return;
  for (const p of CH.local) {
    const f = flowLocal(p.d, p.x, p.z);
    C4.stepChum(p, dt, { x: f.x, d: f.d }, 30, () => 30);
  }
  CH.local = CH.local.filter((p) => !C4.isChumExpired(p));
  CH.zk ??= C4.newZakoSwarm();
  C4.stepZakoSwarm(CH.zk, CH.local, dt, C4.zakoPresence(SST[O.month]));
}
function chumList() {
  if (EXT.chum) return EXT.chum.parcels ?? [];
  return CH.local.map((p) => ({ id: p.id, x: p.x, d: p.d, z: p.z, spread: p.spreadM, alpha: C4.chumAlpha01(p), type: p.type, contacted: p.contacted }));
}
/** 물속 구름 · 잡어 · 찌 둘레 빛 · 조준 고리 · 나는 덩이 */
function chumDraw(dt) {
  chumLocalStep(dt);
  // 물빛(밤이면 어두운) 쪽으로 섞는다 — 점은 빛을 받지 않으니 밤에는 밝기를 함께 낮춘다
  const wcol = waterU.uShallow.value, lit = 0.45 + 0.55 * (1 - nightK), list = chumList(), K = 40, wc = [wcol.r, wcol.g, wcol.b];
  let n = 0;
  for (let i = list.length - 1; i >= 0 && n < CH.N; i--) {
    const p = list[i], base = CHUM_COL[p.type] ?? CHUM_COL.powder, sp = Math.max(0.3, p.spread ?? 0.5);
    for (let k = 0; k < K && n < CH.N; k++) {
      const a = hash01(p.id, k) * 6.283 + simT * 0.15 * (hash01(k, p.id) - 0.5), r = Math.sqrt(hash01(p.id + 9, k)) * sp;
      const dz = (hash01(k + 3, p.id) - 0.5) * sp * 0.8;
      const [X, Z] = g2w(p.d + Math.sin(a) * r, p.x + Math.cos(a) * r), sY = surfAt(X, Z), z = Math.max(0.02, p.z + dz);
      const q = projectUW(V(X, sY - z, Z), sY);
      CH.P[n * 3] = q.x; CH.P[n * 3 + 1] = q.y; CH.P[n * 3 + 2] = q.z;
      const vis = cl((p.alpha ?? 0.8) * (0.3 + 0.7 * Math.exp(-z / 5)), 0, 1);   // 깊을수록 물빛에 묻힌다
      for (let c = 0; c < 3; c++) CH.Cc[n * 3 + c] = wc[c] + (base[c] * lit - wc[c]) * vis;
      n++;
    }
  }
  for (let k = n; k < CH.N; k++) CH.P[k * 3 + 1] = -999;
  CH.g.attributes.position.needsUpdate = true; CH.g.attributes.color.needsUpdate = true;
  // 잡어 — 떼 반경 안을 맴도는 작은 어두운 점(수면 0.3 ~ 1.5m) · 떼가 크면 수면을 톡톡 친다
  const zk = EXT.chum?.zako ?? CH.zk, nz = zk ? Math.round(CH.NZ * cl(zk.strength, 0, 1)) : 0;
  for (let k = 0; k < CH.NZ; k++) {
    if (k >= nz) { CH.ZP[k * 3 + 1] = -999; continue; }
    const a = hash01(k, 7) * 6.283 + simT * (0.6 + hash01(k, 8)) * (k % 2 ? 1 : -1), r = (0.3 + 0.7 * hash01(k, 9)) * zk.radiusM;
    const [X, Z] = g2w(zk.d + Math.sin(a) * r, zk.x + Math.cos(a) * r), sY = surfAt(X, Z);
    const q = projectUW(V(X, sY - (0.3 + 1.2 * hash01(k, 10)), Z), sY);
    CH.ZP[k * 3] = q.x; CH.ZP[k * 3 + 1] = q.y; CH.ZP[k * 3 + 2] = q.z;
  }
  CH.zg.attributes.position.needsUpdate = true;
  if (zk && zk.strength > 0.45 && Math.random() < dt * zk.strength * 1.5) {
    const a = Math.random() * 6.283, r = Math.random() * zk.radiusM, [X, Z] = g2w(zk.d + Math.sin(a) * r, zk.x + Math.cos(a) * r);
    ring(X, Z, 0.04, 0.35);
  }
  // 찌 둘레 빛 — 미끼가 밑밥 구름 안(게임 판정 · 시험장은 core 동조율)
  let glow = EXT.chum ? !!EXT.chum.glow : false;
  if (!EXT.chum && RIG.set && CH.local.length && C4.maxChumSync) {
    const o = rdOut(); if (o) glow = C4.maxChumSync(CH.local, { x: o.baitLat, d: o.dist, z: o.baitDepth }) >= (C4.CHUM_SYNC_GLOW ?? 0.35);
  }
  CH.glow.visible = glow && RIG.set && !F.on;
  if (CH.glow.visible) {
    const s = 0.42 + 0.05 * Math.sin(simT * 3);
    CH.glow.position.set(RIG.x, surfAt(RIG.x, RIG.z) + 0.02, RIG.z); CH.glow.scale.set(s, 1, s);
    CH.glow.material.opacity = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(simT * 3));
  }
  // 조준 고리 — 닿는 곳이면 황동, 비거리 밖이면 바랜 색(그 끝에 떨어진다)
  const am = EXT.chumAim;
  CH.aim.visible = !!am;
  if (am) {
    const [X, Z] = g2w(am.d, am.x); CH.aim.position.set(X, surfAt(X, Z) + 0.03, Z);
    const s = 1.0 + 0.08 * Math.sin(simT * 5) + (am.over ?? 0) * 0.9 * Math.abs(Math.sin(simT * 17)); CH.aim.scale.set(s, 1, s);   // 406 헛힘이면 고리가 떨린다
    CH.aim.material.color.setHex(am.ok ? 0xd8b46a : 0x9c948a);
  }
  ringOnTop(CH.aim);
  // 나는 덩이 — 놓은 자리에서 떨어질 자리까지 포물선(꼭대기 = 거리 × 0.22) · 닿으면 물보라
  //   406 형태: 덩이째 = 한 덩이 · 공중 분해 = 날다가 breakSec에 셋으로 갈라져 각 자리로 · 흩날림 = 처음부터 점이 퍼져 날아간다
  const th = CH.th;
  if (th) {
    th.t = EXT.chumHoldT ?? th.t + dt;   // 검수 — 동작 한 순간에 멈춰 본다
    if (th.t >= CHUM_RELEASE_S && th.R) {
      const ft = th.t - CHUM_RELEASE_S, arc = (A, B, u, apex) => V(lerp(A.x, B.x, u), lerp(A.y, B.y, u) + 4 * u * (1 - u) * apex, lerp(A.z, B.z, u));
      let n = 0;
      const put = (P, jit) => { if (n >= CH.NB) return; const k = n; CH.BP[k * 3] = P.x + (hash01(k, 1) - 0.5) * jit; CH.BP[k * 3 + 1] = P.y + (hash01(k, 2) - 0.5) * jit; CH.BP[k * 3 + 2] = P.z + (hash01(k, 3) - 0.5) * jit; n++; };
      const bs = th.breakSec;
      if (bs == null || ft < bs) {
        // 한 덩이(덩이째 · 풀리기 전)
        const C = arc(th.R, th.L, cl(ft / th.flight, 0, 1), th.apex);
        for (let k = 0; k < 5; k++) put(C, 0.08);
      }
      if (bs != null && ft >= bs) {
        // 풀린 뒤 — 조각마다 갈라진 자리(B0)에서 제 자리로 · 흩날림은 조각마다 점 여럿 · 넓게
        const B0 = arc(th.R, th.L, cl(bs / th.flight, 0, 1), th.apex), spray = bs <= 0.001;
        for (const pc of th.pieces) {
          if (pc.done) continue;
          const u = cl((ft - bs) / Math.max(0.2, pc.atSec - bs), 0, 1), P = arc(B0, pc.L, u, th.apex * (spray ? 0.8 : 0.35));
          const per = spray ? 6 : 4, jit = (spray ? 0.2 : 0.08) + u * (spray ? 0.9 : 0.25);
          for (let k = 0; k < per; k++) put(P, jit);
        }
      }
      for (let k = n; k < CH.NB; k++) CH.BP[k * 3 + 1] = -999;
      CH.bg.attributes.position.needsUpdate = true; CH.ball.visible = n > 0;
      // 물에 닿음 — 조각마다
      for (const pc of th.pieces) {
        if (pc.done || ft < pc.atSec) continue;
        pc.done = true;
        burst(pc.L.x, pc.L.z, th.form === 'spray' ? 3 : 7, th.form === 'spray' ? 0.3 : 0.55, 0.45);
        sfx('splashIn', th.form === 'spray' ? 0.08 : 0.18, cl(w2g(pc.L.x, pc.L.z).x / 15, -1, 1), Math.hypot(pc.L.x - camera.position.x, pc.L.z - camera.position.z));
        if (!EXT.chum && C4.createChumParcel) {
          const g = w2g(pc.L.x, pc.L.z), type = th.type ?? 'powder';
          const pcl = C4.chumParcelFromPiece ? C4.chumParcelFromPiece({ ...pc.src, x: g.x, d: g.d }, type) : C4.createChumParcel(g.x, g.d, type);
          pcl.id = CH.nextId++; CH.local.push(pcl);
        }
      }
      th.splashed = th.pieces.every((pc) => pc.done);
    }
    if (th.t > CHUM_HAND_S && th.splashed) { CH.th = null; CH.ball.visible = false; }
  }
}
/**
 * 405 주걱 던지기 시작 — 겨눈 자리(게임 좌표) · 나는 시간 · 밑밥 종류. 물에 닿기까지 걸리는 초(첫 조각)를 돌려준다.
 *   406 — `form` · `breakSec` · `pieces`([{ x, d, atSec, … }] — core `chumThrowPlan`)가 있으면 형태대로 날고 조각마다 떨어진다.
 *   C를 누른 채(`chumCharge(true)`) 이미 떠 둔 손이면 휘두르기부터 한다.
 */
function chumThrow({ d, x, flightSec, type, form, breakSec, pieces }) {
  if (CH.th) return 0;
  const [X, Z] = g2w(d, x);
  const flight = Math.max(0.4, flightSec ?? 1.2);
  const ps = (pieces?.length ? pieces : [{ x, d, atSec: flight }]).map((pc) => { const [px, pz] = g2w(pc.d, pc.x); return { L: V(px, surfAt(px, pz), pz), atSec: pc.atSec ?? flight, done: false, src: pc }; });
  const t0 = CH.charge ? 0.3 * CHUM_HAND_S : 0;
  CH.charge = false;
  CH.th = { t: t0, L: V(X, surfAt(X, Z), Z), flight, type, R: null, splashed: false, form: form ?? 'lump', breakSec: form && form !== 'lump' ? (breakSec ?? 0) : null, pieces: ps };
  sfx('chum', 1);
  return CHUM_RELEASE_S - t0 + Math.min(...ps.map((p) => p.atSec));
}
/** 405 바람(게임 좌표 — 오른쪽 x · 앞 d m/s) */
function windLocal() {
  const w = waterU.uWind.value, ms = windMs(), b = (RD?.yaw0 ?? camYaw()) * D2R;
  const wx = w.x * ms, wz = w.y * ms;
  return { x: wx * Math.cos(b) + wz * Math.sin(b), d: wx * Math.sin(b) - wz * Math.cos(b) };
}
/** 406 C를 누르는 동안 — 빈 손이 밑밥통에서 한 주걱 떠 들고 기다린다(놓으면 휘두른다) */
function chumCharge(on) { if (CH.th) return; CH.charge = !!on; if (on) CH.chargeT = 0; }
/** 빈 손(감는 손)이 밑밥통에서 떠서 내미는 동작 — 0 ~ 0.3 뜨기(발치 · 화면 밖) · 0.3 ~ 0.55 휘둘러 놓기 · 0.55 ~ 1 손잡이로 돌아옴 */
function chumHand(dt, o) {
  const th = CH.th, { up, right, fwdH, knobW } = o;
  if (!th) CH.chargeT += dt;
  const u = th ? cl(th.t / CHUM_HAND_S, 0, 1) : 0.3 * cl(CH.chargeT / 0.35, 0, 1);   // 누르는 동안은 떠서 들고 멈춘다
  const low = EYE.clone().addScaledVector(up, -1.05).addScaledVector(right, -0.42).addScaledVector(fwdH, 0.05);
  const rel = EYE.clone().addScaledVector(up, -0.3).addScaledVector(right, -0.28).addScaledVector(fwdH, 0.55);
  const ease = (t) => t * t * (3 - 2 * t);
  let pos, dirUp;
  if (u < 0.3) { const t = ease(u / 0.3); pos = knobW.clone().lerp(low, t); dirUp = -0.9; }
  else if (u < 0.55) { const t = ease((u - 0.3) / 0.25); pos = low.clone().lerp(rel, t); dirUp = lerp(-0.9, 0.55, t); }
  else { const t = ease((u - 0.55) / 0.45); pos = rel.clone().lerp(knobW, t); dirUp = lerp(0.55, -0.4, t); }
  const am = EXT.chumAim, aimW = am ? (() => { const [ax, az] = g2w(am.d, am.x); return V(ax, 0, az); })() : null;
  const tgt = th ? th.L : aimW ?? pos.clone().addScaledVector(fwdH, 10);
  const toL = tgt.clone().sub(pos); toL.y = 0; toL.normalize();
  const axis = toL.clone().multiplyScalar(Math.sqrt(1 - dirUp * dirUp)).addScaledVector(up, dirUp).normalize();
  gripAround(rig.vhL, pos, axis, right.clone().negate(), dt, 'grip', 20);
  armTo(rig.vhL, EYE.clone().addScaledVector(up, -0.7).addScaledVector(right, -0.36).addScaledVector(fwdH, 0.08), 0.05);
  // 주걱 — 손에서 자루 0.6m 앞에 컵
  const end = pos.clone().addScaledVector(axis, 0.6);
  stretch(CH.stick, pos, end, 1);
  CH.cup.position.copy(CH.ladle.worldToLocal(end.clone()));
  CH.ladle.visible = u < 0.97;
  if (th && !th.R && u >= 0.55) {
    th.R = end.clone();
    th.apex = Math.max(0.8, Math.hypot(th.L.x - end.x, th.L.z - end.z) * 0.22);
  }
}
// ── 398 운항하는 배 — 필드의 배 그대로(게임이 `EXT.traffic`으로 매 프레임 넘긴다 · 무대 칸 좌표). 억지로 세우지 않는다 ──
const TRAFFIC_N = 6, WAKE_PER = 14;
const traffic = (() => {
  const hullG = new THREE.BoxGeometry(1, 1, 1); hullG.translate(0, 0.25, 0);   // 폭 · 높이 · 길이는 배마다 늘린다(뱃머리 = −z)
  const cabinG = new THREE.BoxGeometry(1, 1, 1); cabinG.translate(0, 0.5, 0);
  const pool = Array.from({ length: TRAFFIC_N }, () => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(hullG, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const cabin = new THREE.Mesh(cabinG, new THREE.MeshLambertMaterial({ color: 0xe8e6e0 }));
    g.add(hull, cabin); g.visible = false; scene.add(g);
    return { g, hull, cabin, hex: -1, emit: 0, wake: [] };
  });
  const N = TRAFFIC_N * WAKE_PER * 2, P = new Float32Array(N * 3), wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const pts = new THREE.Points(wg, new THREE.PointsMaterial({ color: 0xeef6f8, size: 2, sizeAttenuation: false }));
  pts.frustumCulled = false; scene.add(pts);
  return { pool, P, wg, N };
})();
/** 398 한 프레임 — 배 자리 · 방향 · 파도 위 들썩임 · 고물 뒤 V자 물보라(점은 뒤로 갈수록 옆으로 퍼지다 사라진다) */
function stepTraffic(dt) {
  const list = EXT.traffic ?? [];
  let n = 0;
  for (let i = 0; i < TRAFFIC_N; i++) {
    const T = traffic.pool[i], b = list[i];
    if (!b) { T.g.visible = false; T.wake.length = 0; continue; }
    const x = wx(b.tx), z = wz(b.ty), fx = Math.sin(b.heading), fz = -Math.cos(b.heading);
    if (T.hex !== b.hull) { T.hull.material.color.setHex(b.hull); T.hex = b.hull; }
    T.hull.scale.set(b.beamM, 1.2, b.lenM);
    T.cabin.scale.set(b.beamM * 0.72, 1.5, b.lenM * 0.3); T.cabin.position.set(0, 0.85, b.lenM * 0.12);
    T.g.position.set(x, surfAt(x, z), z);
    T.g.rotation.set(Math.sin(simT * 1.3 + i) * 0.03 * O.wave, -b.heading, Math.sin(simT * 0.9 + i * 2) * 0.04 * O.wave, 'YXZ');
    T.g.visible = true;
    T.emit -= dt;
    if (T.emit <= 0) {
      T.emit = 0.12;
      T.wake.push({ x: x - fx * b.lenM * 0.5, z: z - fz * b.lenM * 0.5, nx: -fz, nz: fx, age: 0 });
      if (T.wake.length > WAKE_PER) T.wake.shift();
    }
    for (const w of T.wake) {
      w.age += dt;
      const sp = 0.5 + w.age * 1.4;
      for (let sg = -1; sg <= 1; sg += 2) {
        if (n >= traffic.N) break;
        const px = w.x + w.nx * sp * sg, pz = w.z + w.nz * sp * sg;
        traffic.P[n * 3] = px; traffic.P[n * 3 + 1] = surfAt(px, pz) + 0.05; traffic.P[n * 3 + 2] = pz; n++;
      }
    }
    while (T.wake.length && T.wake[0].age > WAKE_PER * 0.12) T.wake.shift();
  }
  for (let k = n; k < traffic.N; k++) traffic.P[k * 3 + 1] = -999;
  traffic.wg.attributes.position.needsUpdate = true;
}
function ring(x, z, r0, grow) { const g = rings.find((q) => q.t >= 1) ?? rings[0]; Object.assign(g, { t: 0, x, z, r0, grow }); g.l.visible = true; }
function burst(x, z, n, power, size) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * power; splash.list.push({ x, y: surfAt(x, z) + 0.1, z, vx: Math.cos(a) * s, vy: 1.2 + Math.random() * power * 1.6, vz: Math.sin(a) * s, life: 1.1 }); }
  if (splash.list.length > splash.N) splash.list.splice(0, splash.list.length - splash.N);
  ring(x, z, 0.15 * size, 1.2 + size);
}

// ── 소리(WebAudio — 「소리 켜기」를 누른 뒤에만) ─────────────────────────────────
//  드랙 = 스풀이 거꾸로 돌 때 클리커가 「딸깍」을 빠르게 이어 낸다(줄 나가는 빠르기 ∝ 딸깍 수 → 빠르면 「지이익」)
//  감기 = 기어 · 로터가 부드럽게 「윙」 · 줄 감기는 소리 / 베일 「탁」 / 노브 칸 「딸깍」
//  고기 쪽 소리는 그 방향(좌우) · 거리만큼 작게 · 늦게 / 파도는 앞 테트라포드에 너울 마루가 닿을 때 「철썩」 · 바람 · 비 · 낮의 갈매기
let AC = null, SN = null;
function audioOn() {
  if (AC) { if (AC.state === 'running') { AC.suspend(); return false; } AC.resume(); return true; }
  AC = new (window.AudioContext || window.webkitAudioContext)();
  const master = AC.createGain(); master.gain.value = 0.9;
  const comp = AC.createDynamicsCompressor(); master.connect(comp); comp.connect(AC.destination);
  const nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const loopN = (type, f, q) => { const s = AC.createBufferSource(); s.buffer = nb; s.loop = true; const b = AC.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(master); s.start(0, Math.random() * 1.5); return { b, g }; };
  const osc = (type, f, lp) => { const o = AC.createOscillator(); o.type = type; o.frequency.value = f; const b = AC.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = lp; const g = AC.createGain(); g.gain.value = 0; o.connect(b); b.connect(g); g.connect(master); o.start(); return { o, b, g }; };
  SN = { master, nb, wind: loopN('bandpass', 520, 0.7), surf: loopN('lowpass', 380, 0.6), rain: loopN('highpass', 3400, 0.4), whir: loopN('bandpass', 1500, 1.6), hiss: loopN('highpass', 5200, 0.6), gear: osc('sawtooth', 40, 280), strain: osc('sine', 1100, 4000), nextClick: 0, nextGull: AC.currentTime + 6 + Math.random() * 12, swellPrev: 0, swellUp: false, nextDrop: 0 };
  return true;
}
const live = () => AC && AC.state === 'running';
function out(pan, delay = 0) { const p = AC.createStereoPanner(); p.pan.value = cl(pan, -1, 1); p.connect(SN.master); return { node: p, t: AC.currentTime + delay }; }
function nBurst(o, { dur, type = 'bandpass', f = 1000, fEnd, q = 1, gain = 0.1, atk = 0.004 }) {
  const s = AC.createBufferSource(); s.buffer = SN.nb; const b = AC.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, o.t); if (fEnd) b.frequency.exponentialRampToValueAtTime(fEnd, o.t + dur); b.Q.value = q;
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, o.t); g.gain.exponentialRampToValueAtTime(gain, o.t + atk); g.gain.exponentialRampToValueAtTime(0.0001, o.t + dur);
  s.connect(b); b.connect(g); g.connect(o.node); s.start(o.t, Math.random() * 1.5); s.stop(o.t + dur + 0.02);
}
function tone(o, { dur, type = 'sine', f = 440, fEnd, gain = 0.1, atk = 0.003 }) {
  const k = AC.createOscillator(); k.type = type; k.frequency.setValueAtTime(f, o.t); if (fEnd) k.frequency.exponentialRampToValueAtTime(fEnd, o.t + dur);
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, o.t); g.gain.exponentialRampToValueAtTime(gain, o.t + atk); g.gain.exponentialRampToValueAtTime(0.0001, o.t + dur);
  k.connect(g); g.connect(o.node); k.start(o.t); k.stop(o.t + dur + 0.02);
}
/** 한 번 나는 소리 — pan(−1 왼쪽 ~ 1 오른쪽) · dist(m — 작아지고 소리 빠르기만큼 늦게) */
function sfx(kind, v = 1, pan = 0, dist = 0) {
  if (!live()) return;
  const att = 1 / (1 + dist / 14), o = out(pan, dist / 343);
  switch (kind) {
    case 'detent': nBurst(o, { dur: 0.018, f: 2600 + v * 1400, q: 6, gain: 0.09 }); break;
    case 'bail': nBurst(o, { dur: 0.03, f: 1300, q: 4, gain: 0.16 }); tone(o, { dur: 0.05, f: 170, fEnd: 120, gain: 0.08 }); break;
    case 'hookset': nBurst(o, { dur: 0.22, f: 350, fEnd: 1900, q: 1.2, gain: 0.12, atk: 0.03 }); tone(o, { dur: 0.12, type: 'triangle', f: 180, fEnd: 95, gain: 0.07 }); break;
    case 'break': tone(o, { dur: 0.28, type: 'triangle', f: 2100, fEnd: 650, gain: 0.16 }); nBurst(o, { dur: 0.05, type: 'highpass', f: 3000, gain: 0.14 }); nBurst(out(pan, 0.06), { dur: 0.35, f: 900, fEnd: 300, q: 0.8, gain: 0.06, atk: 0.02 }); break;
    case 'pull': nBurst(o, { dur: 0.3, f: 1200, fEnd: 400, q: 0.9, gain: 0.07, atk: 0.02 }); break;
    case 'splashOut': nBurst(o, { dur: 0.28, type: 'highpass', f: 2200, gain: 0.12 * v * att, atk: 0.01 }); nBurst(o, { dur: 0.2, type: 'lowpass', f: 900, gain: 0.08 * v * att }); break;
    case 'splashIn': tone(o, { dur: 0.13, f: 260 / Math.sqrt(v), fEnd: 85, gain: 0.14 * v * att }); nBurst(o, { dur: 0.4, type: 'lowpass', f: 1100, gain: 0.12 * v * att, atk: 0.006 }); nBurst(out(pan, dist / 343 + 0.05), { dur: 0.3, type: 'highpass', f: 2600, gain: 0.06 * v * att }); break;
    case 'chum': nBurst(o, { dur: 0.22, f: 700, q: 2.2, gain: 0.07 * v, atk: 0.01 }); nBurst(out(pan, 0.42), { dur: 0.28, type: 'highpass', f: 1800, fEnd: 900, gain: 0.05 * v, atk: 0.06 }); break;   // 405 떠서 「철퍽」 · 휘둘러 「휙」
    case 'swell': nBurst(o, { dur: 1.1, type: 'lowpass', f: 650, gain: 0.13 * v, atk: 0.09 }); nBurst(out(pan, 0.08), { dur: 0.6, type: 'highpass', f: 2400, gain: 0.05 * v, atk: 0.05 }); nBurst(out(pan, 0.35), { dur: 0.9, f: 420, q: 1.5, gain: 0.04 * v, atk: 0.1 }); break;
    case 'creak': nBurst(o, { dur: 0.07, f: 380 + Math.random() * 160, q: 9, gain: 0.06 }); break;
    case 'gull': for (let i = 0; i < v; i++) { const oo = out(pan, i * 0.42); tone(oo, { dur: 0.34, type: 'sawtooth', f: 1550, fEnd: 980, gain: 0.025 }); tone(oo, { dur: 0.3, type: 'sine', f: 2900, fEnd: 2100, gain: 0.01 }); } break;
    case 'thud': tone(o, { dur: 0.16, type: 'triangle', f: 120, fEnd: 62, gain: 0.2 * v }); nBurst(o, { dur: 0.06, f: 420, q: 1.4, gain: 0.12 * v }); break;   // 373 C 갸프가 살에 박히는 둔탁한 소리
    case 'drop': nBurst(o, { dur: 0.012, f: 4000 + Math.random() * 2000, q: 3, gain: 0.03 }); break;
    case 'fall': tone(o, { dur: 0.16, f: 120, fEnd: 60, gain: 0.2 }); nBurst(o, { dur: 0.35, type: 'lowpass', f: 900, gain: 0.12, atk: 0.01 }); nBurst(out(pan, 0.12), { dur: 0.25, f: 2200, q: 1, gain: 0.05 }); break;
    case 'rumble': tone(o, { dur: 2.6, f: 55, fEnd: 40, gain: 0.09, atk: 0.8 }); nBurst(o, { dur: 2.8, type: 'lowpass', f: 260, gain: 0.08, atk: 1.2 }); break;
    case 'whistle': tone(o, { dur: 0.35, type: 'square', f: 2900, gain: 0.035 }); tone(out(pan, 0.42), { dur: 0.6, type: 'square', f: 2600, gain: 0.035 }); break;
    default: break;
  }
}
/** 매 프레임 — 이어지는 소리(드랙 딸깍 줄 · 기어 · 줄 우는 소리 · 줄이 물 가르는 소리 · 바람 · 비 · 물결) · 철썩 · 갈매기 */
function soundTick(dt, S2) {
  if (!live()) return;
  const t = AC.currentTime;
  // 드랙 클리커 — 스풀(반지름 2.2cm) 한 바퀴에 16번 · 줄이 1m/s로 나가면 약 115번/초
  if (S2.bail && S2.outV > 0.05) {
    // 베일 열림 — 드랙 딸깍이 없다. 스풀에서 벗겨진 줄이 가이드를 스치는 사르륵 소리
    if (SN.nextClick < t) SN.nextClick = t;
    while (SN.nextClick < t + 0.08) {
      nBurst({ node: SN.master, t: SN.nextClick }, { dur: 0.025, f: 1700 + Math.random() * 500, q: 1.2, gain: Math.min(0.05, 0.015 + S2.outV * 0.008) });
      SN.nextClick += 1 / (S2.outV * 28) * (0.7 + Math.random() * 0.6);
    }
  } else if (S2.outV > 0.02) {
    const rate = S2.outV * 115;
    if (SN.nextClick < t) SN.nextClick = t;
    while (SN.nextClick < t + 0.08) {
      const o = { node: SN.master, t: SN.nextClick };
      nBurst(o, { dur: 0.007, f: 3300 + Math.random() * 600, q: 5, gain: Math.min(0.12, 0.04 + S2.outV * 0.05), atk: 0.0008 });
      // 373 B 꼬인 줄 — 딸깍이 고르지 않고 가끔 낮게 버걱거린다
      if ((S2.twist ?? 0) > 0.2 && Math.random() < S2.twist * 0.12) nBurst(o, { dur: 0.03, f: 520 + Math.random() * 200, q: 2, gain: 0.05 * S2.twist });
      SN.nextClick += (1 / rate) * (0.92 - 0.3 * (S2.twist ?? 0) + Math.random() * (0.16 + 0.6 * (S2.twist ?? 0)));
    }
  }
  // 감기 — 기어(핸들 바퀴 × 톱니) · 로터 · 줄 감기는 소리 · 힘 받으면 낮고 무겁게
  const crank = S2.reeling ? S2.crankRev : 0;
  SN.gear.o.frequency.setTargetAtTime(Math.max(20, crank * 26 * (1 - 0.25 * S2.load)), t, 0.05);
  SN.gear.g.gain.setTargetAtTime(crank ? 0.035 + 0.03 * S2.load : 0, t, 0.04);
  SN.whir.g.gain.setTargetAtTime(crank ? 0.012 : 0, t, 0.05);
  SN.whir.b.frequency.setTargetAtTime(900 + crank * 500, t, 0.1);
  // 줄 우는 소리(한계 가까이 · 장력 알림 고른 때만) · 대 삐걱
  const st = O.cue === 'bend' ? 0 : cl((S2.tension - 0.82) / 0.18, 0, 1);
  SN.strain.g.gain.setTargetAtTime(st * 0.035, t, 0.04);
  SN.strain.o.frequency.setTargetAtTime(1050 + st * 520 + Math.sin(t * 37) * 25, t, 0.02);
  if (S2.bend > 0.55 && Math.random() < dt * (S2.bend - 0.55) * 6) sfx('creak');
  // 줄이 물을 가르는 소리 — 옆으로 빠르게 끌릴 때
  SN.hiss.g.gain.setTargetAtTime(cl(S2.sideV * S2.tension * 0.02, 0, 0.03), t, 0.08);
  // 바람(돌풍 흔들림) · 비 · 잔물결
  const wind = 2 + O.wave * 5 + (O.weather === 'rain' ? 3 : 0), gust = 0.7 + 0.3 * Math.sin(t * 0.31) * Math.sin(t * 0.73 + 1);
  const hush = EXT.hush ?? 1;   // 413 큰 고기를 들어 보이는 동안 둘레 소리를 낮춘다
  SN.wind.g.gain.setTargetAtTime(0.004 * wind * gust * hush, t, 0.4); SN.wind.b.frequency.setTargetAtTime(380 + wind * 30 * gust, t, 0.5);
  SN.rain.g.gain.setTargetAtTime(O.weather === 'rain' ? 0.05 * hush : 0, t, 0.5);
  if (O.weather === 'rain' && t > SN.nextDrop) { sfx('drop', 1, Math.random() * 2 - 1); SN.nextDrop = t + 0.02 + Math.random() * 0.12; }
  SN.surf.g.gain.setTargetAtTime((0.018 + O.wave * 0.02) * hush, t, 0.5);
  // 철썩 — 앞 테트라포드 자리의 너울이 마루를 지날 때
  const sw = S2.swellH, rising = sw > SN.swellPrev;
  if (SN.swellUp && !rising && O.wave > 0.15) sfx('swell', cl(O.wave / 1.2, 0.25, 1.4), (Math.random() - 0.5) * 0.6);
  SN.swellUp = rising; SN.swellPrev = sw;
  // 갈매기 — 낮 · 비 아닐 때 가끔
  if (t > SN.nextGull) { if (nightK < 0.5 && O.weather !== 'rain') sfx('gull', 1 + Math.floor(Math.random() * 3), Math.random() * 1.6 - 0.8); SN.nextGull = t + 15 + Math.random() * 35; }
}

// ── 싸움(게임 core) ──
const F = { on: false, fight: null, fat: null, last: null, st: null, bear: 0, dist: 30, d0: 30, depth: 1.2, fwd: new THREE.Vector3(0, 0, -1), roll: 0, rollV: 0, jump: null, rise: 0, prevPattern: 'none', msgT: 0, bail: false, notch: 5, floatDist: 25, ph: 0, kickT: 0, jolt: 0, endT: 0, endE: null, t: 0, inkT: 0, outV: 0 };
const spec = () => FISH[O.fish] ?? FISH.porgy;
F.notch = C4.defaultDragNotch(spec().reel, spec().line);
const dragKg = () => C4.dragKgAtNotch(spec().reel, F.notch);
/** 개체 성격 — 같은 어종 · 같은 크기라도 힘 쓰는 결이 다르다(싸움 core 입력: 패턴 가중 · 간격 · 추진 게이트 · 지구력)
 *  env(p) = 거리 진행도 p(0 ~ 1)에 따른 힘 곡선 · pw = 패턴 가중 배수 · iv = 패턴 간격 배수 · run = 지구력 · dig = 처박기 성향 */
const PERS = {
  easy: { ko: '순순히 끌려옴', line: '순하게 따라온 녀석이었다', w: 1.0, env: (p) => 0.62, pw: { jump: 0.6, dive: 0.6, lateral: 0.7 }, iv: 1.6, run: 0.7, dig: 0.4 },
  stubborn: { ko: '끝까지 버팀', line: '처음부터 끝까지 버틴 녀석이었다', w: 1.0, env: (p) => 1.08, pw: { jump: 1, dive: 1.2, lateral: 1.1 }, iv: 0.85, run: 1.35, dig: 1 },
  late: { ko: '다 와서 몸부림', line: '다 와서 힘을 쓴 녀석이었다', w: 1.0, env: (p) => (p < 0.65 ? 0.78 : 1.45), pw: { jump: 1.4, dive: 1.5, lateral: 1 }, iv: 1.0, run: 1.1, dig: 1.2 },
  early: { ko: '초반에 폭주', line: '걸리자마자 내달린 녀석이었다', w: 1.0, env: (p) => (p < 0.25 ? 1.45 : 0.72), pw: { jump: 1, dive: 1, lateral: 1.6 }, iv: 0.8, run: 0.9, dig: 0.8 },
  digger: { ko: '바닥에 처박기', line: '바닥으로만 파고든 녀석이었다', w: 1.0, env: (p) => 1.0, pw: { jump: 0.4, dive: 2.4, lateral: 0.7 }, iv: 0.9, run: 1.1, dig: 2.2 },
  jumper: { ko: '바늘털이 잦음', line: '자꾸 물 위로 솟구친 녀석이었다', w: 1.0, env: (p) => 0.95, pw: { jump: 3.2, dive: 0.6, lateral: 1 }, iv: 0.9, run: 1, dig: 0.6 },
  runner: { ko: '멀리 달림', line: '멀리멀리 달아난 녀석이었다', w: 1.0, env: (p) => 1.05, pw: { jump: 0.8, dive: 0.7, lateral: 2.2 }, iv: 0.85, run: 1.25, dig: 0.7 },
};
/** 성격 가중 — 어종 패턴 성향 · 개체 크기(평균보다 클수록 버티는 쪽) · 지금 조건(372(4) — 수온 · 산란 · 해 질 녘/새벽 · 물때) */
function persWeights(s, sizeK, C = cond()) {
  const big = cl((sizeK - 1) * 2, -0.6, 0.9);
  const wt = { easy: 1.2 - big, stubborn: 0.7 + big, late: 0.8 + big * 0.5, early: 0.8, digger: 0.3 + s.pw.dive * 1.2, jumper: s.pw.jump > 0.05 ? 0.2 + s.pw.jump * 2.5 : 0, runner: 0.2 + s.pw.lateral * 1.2 };
  // 수온 — 알맞은 수온에서 멀수록(찬물 · 너무 더운 물) 둔해져 순순히 끌려온다
  const dull = 1 - C.vigor;   // 0 ~ 0.55
  wt.easy *= 1 + dull * 3; wt.early *= 1 - dull; wt.runner *= 1 - dull; wt.stubborn *= 1 - dull * 0.6;
  // 산란 — 앞두고는 먹이를 몰아 먹어 힘이 넘치고, 마친 뒤에는 기운이 빠진다(산란 중은 둔하게 버팀)
  if (C.spawn === 'pre') { wt.stubborn *= 1.4; wt.early *= 1.4; wt.runner *= 1.2; wt.easy *= 0.6; }
  if (C.spawn === 'spawn') { wt.easy *= 1.3; wt.digger *= 1.2; wt.early *= 0.7; }
  if (C.spawn === 'post') { wt.easy *= 2.2; wt.stubborn *= 0.5; wt.early *= 0.6; wt.runner *= 0.6; }
  // 해 질 녘 · 새벽 — 먹이 활동이 사나워진다
  if (C.dawn) { wt.early *= 1.5; wt.jumper *= 1.3; wt.runner *= 1.3; wt.easy *= 0.7; }
  // 물때 — 사리(센 물살)에는 물살을 타고 멀리 달리고, 조금에는 느긋하다
  if (C.tide === 'spring') { wt.runner *= 1.5; wt.early *= 1.2; wt.easy *= 0.8; }
  if (C.tide === 'neap') { wt.easy *= 1.3; wt.runner *= 0.75; }
  return wt;
}
function pickPers(s, sizeK) {
  const wt = persWeights(s, sizeK);
  let sum = 0; for (const k in wt) sum += Math.max(0, wt[k]);
  let r = Math.random() * sum; for (const k in wt) { r -= Math.max(0, wt[k]); if (r <= 0) return k; }
  return 'easy';
}
/** 지금 조건에서 평균 크기 개체의 성격 비율(시험장 표시용) */
function persOdds() { const wt = persWeights(spec(), 1); let sum = 0; for (const k in wt) sum += Math.max(0, wt[k]); const o = {}; for (const k in wt) o[k] = Math.max(0, wt[k]) / sum; return o; }
/** 나 — 서는 자리(상판 / 테트라포드 발판) · 이동 · 미끄러짐 · 체력 · 대 내구도 · 젖음 */
const P = { foot: null, move: null, hp: 100, rodDur: 100, lock: 0, fallT: 0, wet: 0, fines: 0, patrolT: 0, inj: { bruise: 0, scrape: false, wrist: false, ankle: false, fracture: false }, bleedT: 0 };
const ORG = { x: 0, y: 0, z: 0, set: false };
/** 큰 너울(덮침) — 예고 3.2초(경고 표시 깜박 · 흰 마루가 다가옴 · 낮은 울림) → 테트라포드에 부딪힘 */
const SW = { next: 20 + Math.random() * 20, inc: -1, x: 0, z: 0 };
const SHOE = { sneaker: { ko: '운동화', k: 1.0 }, felt: { ko: '갯바위화(펠트)', k: 0.45 }, spike: { ko: '스파이크', k: 0.32 }, rubber: { ko: '갯바위 단화(논슬립 고무)', k: 0.45 }, boots: { ko: '장화', k: 0.8 } };   // 373 D 사용자 결정
const radial = (bear) => new THREE.Vector3(Math.sin(bear * D2R), 0, -Math.cos(bear * D2R));
const worldAt = (bear, dist) => { const o = ORG.set ? ORG : cam0(); return [Math.sin(bear * D2R) * dist + o.x, Math.cos(bear * D2R) * -dist + o.z]; };
/** 373 게임 고기 · 장비 — 몸 모양(7)으로 시험장 어종 틀을 빌리고, 게임 값(이름 · 무게 · 길이 · 줄 · 드랙 · 대)을 덮는다 */
const SHAPE_T = { deep: 'porgy', flat: 'flatfish', fusi: 'yellowtail', tuna: 'tuna', squid: 'squid', cuttle: 'cuttle', octo: 'octopus' };
function setGameFish(g) {
  const tk = SHAPE_T[g.shape] ?? 'porgy';
  FISH.game = { ...FISH[tk], ...(g.fish ?? {}), shape: FISH[tk].shape };
  RIGX.game = { ...RIGX[tk], ...(g.rig ?? {}) };
  O.fish = 'game';
}
/** 입질을 건다 — 시험장은 어종 표에서 크기 · 성격을 굴리고, 게임(given)은 게임 core가 정한 고기(싸움 생성 값 · 무게)를 받는다 */
function hookUp(given = null) {
  if (given) setGameFish(given);
  const s = spec();
  if (F.on || F.rigSnag || P.lock > 0) return;
  gaffWound.visible = false; LAND.poleSnapT = 0;   // 373 C 지난 고기의 갸프 상처 · 자루 꺾임 예약
  // 개체 — 크기 편차(무게 ±) · 성격 · 기운(수온) · 줄 각 부분의 편차(줄 ±4% · 매듭 ±12%)
  const sizeK = given ? 1 : Math.exp((Math.random() + Math.random() + Math.random() - 1.5) * 0.3);
  F.kg = s.kg * sizeK; F.lenK = Math.cbrt(sizeK);
  F.cond = cond();
  F.pers = O.pers && PERS[O.pers] ? O.pers : pickPers(s, sizeK); const pe = PERS[F.pers];
  const pw = { jump: s.pw.jump * pe.pw.jump, dive: s.pw.dive * pe.pw.dive, lateral: s.pw.lateral * pe.pw.lateral };
  const go = given?.fightOpts;
  F.fight = go
    ? new C4.FightingPhase({ ...go, patternWeights: { jump: go.patternWeights.jump * pe.pw.jump, dive: go.patternWeights.dive * pe.pw.dive, lateral: go.patternWeights.lateral * pe.pw.lateral }, intervalMult: (go.intervalMult ?? 1) * pe.iv })
    : new C4.FightingPhase({ powerFactor: s.power, tackleA: 0.7, patternWeights: pw, intervalMult: s.iv * pe.iv, mouthFragility: s.mf, weightKg: F.kg, burstMult: s.burst, bodyForm: s.form, lineCapacityKg: s.line, reelDragKg: s.reel, baseEscapePerSec: 0 });
  // 산란을 막 마친 고기는 지구력이 덜하다 · 수온이 안 맞으면 둔하다
  const run = pe.run * (0.75 + 0.25 * F.cond.vigor) * (F.cond.spawn === 'post' ? 0.8 : F.cond.spawn === 'pre' ? 1.1 : 1);
  F.fat = new C4.FishFatigueModel(s.id, F.kg, run * (given?.runPower ?? 1));
  F.var = lineVar();
  F.air = 0; F.wedge = null; F.wear = 0; F.rub = false; F.rubAt = null; F.rigSnag = null; F.broke = null;
  Object.assign(F, { last: null, t: 0, on: true, jump: null, rise: 0, prevPattern: 'none', jolt: 0, kickT: 0, endT: 0, inkT: 0, roll: 0, rollV: 0 });
  F.bear = camYaw() + IN.rodYaw * 0.5 + (Math.random() - 0.5) * 12; F.dist = F.d0 = O.dist; F.depth = 1.0;
  if (RIG.set) { const o = ORG.set ? ORG : cam0(), dx = RIG.x - o.x, dz = RIG.z - o.z; F.bear = Math.atan2(dx, -dz) / D2R; F.dist = F.d0 = Math.max(6, Math.hypot(dx, dz)); }   // 찌가 있던 자리에서 문다
  // 381 B 구멍 — 고기는 틈 속 채비 깊이에서 문다 · 2초 안에 틈에서 띄우지 못하면 파고든다
  if (HOLE.ready) { F.bear = HOLE.bear; F.dist = F.d0 = HOLE.horiz; F.depth = F.holeD0 = Math.max(0.6, HOLE.hd); F.holeT = 0; F.holeOut = false; }
  F.fwd.copy(radial(F.bear));
  fishMesh.geometry = fishGeoOf(s.shape); fishMesh.visible = true;
  useVoxFish(s.id, given?.stain);   // 409 D — 그 어종의 복셀 몸(없으면 옛 몸)
  const [x, z] = worldAt(F.bear, F.dist); burst(x, z, 10, 0.8, s.lenM);
  sfx('splashOut', s.lenM, 0, F.dist);
  // 베일이 열린 채 입질 — 고기가 미끼를 물고 줄을 끌고 간다(아직 바늘은 안 박힘). 베일을 닫는 순간이 챔질
  F.hpos = null;
  if (F.bail) { F.free = { t: 0, spit: 6 + Math.random() * 5 }; say('물고 달린다 — 줄이 풀려 나간다'); }
  else { F.free = null; setHook(0); }
}
/** 줄 각 부분의 편차 — 줄은 제품 편차(±4%)만, 매듭은 묶을 때마다 크게 다르다(±12% — 조인 정도 · 침 바르기 · 꼬임 수) */
const lineVar = () => ({ main: 0.96 + Math.random() * 0.08, leader: 0.96 + Math.random() * 0.08, conn: 0.88 + Math.random() * 0.24, sw: 0.88 + Math.random() * 0.24, hook: 0.88 + Math.random() * 0.24 });
/** 챔질 — 바늘이 박힌다. 걸린 자리는 물고 있던 시간이 길수록 깊어진다(삼킴) */
function setHook(freeT) {
  const r = rigx(), hp = { ...r.hp };
  if (hp.throat !== undefined) { const deep = cl(freeT / 6, 0, 1) * 0.5; hp.throat += deep; hp.lip *= 1 - deep * 0.6; }
  let sum = 0; for (const k in hp) sum += hp[k];
  let q = Math.random() * sum; F.hpos = Object.keys(hp)[0];
  for (const k in hp) { q -= hp[k]; if (q <= 0) { F.hpos = k; break; } }
  F.fight.fragility *= HPOS[F.hpos].mf; F.hside = Math.random() < 0.5 ? -1 : 1;
  VF?.c.cStart?.(F.hside);   // 409 D — 바늘이 박히는 순간 몸을 C자로 접었다 튕긴다
  F.free = null; F.jolt = 0.22; sfx('hookset');
}
/** 줄의 각 부분 세기(kg) — 원줄 · 원줄 쪽 매듭 · (도래면) 도래 · 목줄 매듭 · 목줄 · 바늘 매듭 × 마모 × 편차. 가장 약한 곳이 끊어진다.
 *  쓸림 마모는 원줄 가운데(테트라포드에 닿은 자리)와 입 둘레 목줄에 쌓인다 — 원줄과 목줄을 잇는 매듭은 닳지 않는다 */
function weakParts() {
  const r = rigx(), v = F.var ?? {};
  const wM = 1 - 0.8 * cl(F.wearMain ?? 0, 0, 1), wL = 1 - 0.8 * cl(F.wearLeader ?? 0, 0, 1);
  const [mMat, mKg] = r.main, [lMat, lKg] = r.leader;
  const connK = O.knot !== 'auto' ? O.knot : r.conn === 'swivel' ? 'clinch' : mMat === 'pe' ? 'fg' : 'uni';
  const parts = [{ k: 'main', ko: '원줄', kg: mKg * wM * (v.main ?? 1), lost: `원줄 아래 채비 전부(${r.rig} · 목줄 · 바늘)` }];
  if (r.conn === 'swivel') {
    parts.push({ k: 'conn', ko: `원줄과 도래를 맨 매듭(${KNOT[connK].ko})`, kg: mKg * KNOT[connK][mMat] * (v.conn ?? 1), lost: `${r.rig} · 목줄 · 바늘(찌가 줄 끝으로 빠져나감)` });
    parts.push({ k: 'sw', ko: '도래와 목줄을 맨 매듭(개량 클린치)', kg: lKg * KNOT.clinch[lMat] * wL * (v.sw ?? 1), lost: '목줄 · 바늘' });
  } else {
    const kk = connK === 'fg' && mMat !== 'pe' ? 'uni' : connK;
    parts.push({ k: 'conn', ko: `원줄 · 목줄 직결 매듭(${KNOT[kk].ko})`, kg: Math.min(mKg, lKg) * KNOT[kk][mMat] * (v.conn ?? 1), lost: `목줄 · ${r.rig} · 바늘` });
  }
  parts.push({ k: 'leader', ko: '목줄', kg: lKg * wL * (v.leader ?? 1), lost: '목줄 일부 · 바늘' });
  parts.push({ k: 'hook', ko: `${r.rig.includes('에기') ? '에기 스냅' : '바늘'} 매듭(${KNOT[r.hook].ko})`, kg: lKg * KNOT[r.hook][lMat] * wL * (v.hook ?? 1), lost: r.rig.includes('에기') ? '에기' : '바늘' });
  let weak = parts[0]; for (const p of parts) if (p.kg < weak.kg) weak = p;
  return { parts, weak };
}
/** 381 A 밑걸림을 끊는다 — 드랙만으로는 안 끊긴다(줄을 손에 감아 당긴 셈) · 가장 약한 곳(세기 × 마모 × 매듭 × 제품 편차)이 끊어진다 */
function snagCut(E) {
  if (!F.rigSnag) return null;
  F.var = lineVar();
  const W = weakParts().weak, good = W.k === 'hook' || W.k === 'leader' || W.k === 'sw';
  F.rigSnag = null; sfx('break');
  if (E) { F.endE = E.clone(); F.endT = 1.6; }
  if (W.k === 'main' || W.k === 'conn') F.wearMain = 0; F.wearLeader = 0;
  say(`줄을 감아 당겨 끊었다 — 끊어진 곳: ${W.ko}`, good ? 'ok' : 'bad');
  logRow(`밑걸림 끊김 — 끊어진 곳 ${W.ko} → 잃은 것: ${W.lost}`);
  env.on?.('snag', { res: 'break', weak: W.k, weakKo: W.ko });
  return W.k;
}
const ENDT = { boat: '배가 줄을 걸고 지나갔다', spool_out: '스풀이 바닥나 줄이 끊어졌다', hook_bent: '바늘이 펴졌다', rod_snap: '초릿대가 부러졌다', lift_break: '들어 올리다 줄이 터졌다', lift_off: '들어 올리다 바늘이 빠졌다', injury: '다쳐서 낚시를 멈췄다', landed: '끌어올렸다', line_break: '줄이 터졌다', hook_off: '바늘이 빠졌다', escaped: '놓쳤다', spit: '미끼만 먹고 뱉었다', rub_break: '줄이 쓸려 터졌다', wedge_break: '바위 틈에서 줄이 쓸려 터졌다', rod_drop: '미끄러지며 대를 놓쳤다', patrol: '단속에 걸려 낚시를 멈췄다' };
function endFight(ev) {
  const t = ENDT[ev] ?? '';
  const breaks = ev === 'line_break' || ev === 'rub_break' || ev === 'wedge_break' || ev === 'lift_break';
  const W = breaks ? weakParts().weak : null;
  if (ev === 'landed') showCatch(); else say(W ? `${t} — 끊어진 곳: ${W.ko}` : t, 'bad');
  if (breaks || ev === 'rod_drop' || ev === 'spool_out' || ev === 'rod_snap') sfx('break'); else if (ev === 'hook_off' || ev === 'escaped' || ev === 'spit' || ev === 'lift_off' || ev === 'boat') sfx('pull');
  if (ev !== 'landed' && LAND.mode) { LAND.mode = null; LAND.fishIn = false; hideNet(); hideGaff(); }
  F.endE = F.entry ? F.entry.clone() : null; F.endT = ev === 'landed' ? 0 : ev === 'hook_bent' ? 2.4 : 1.6; F.endEv = ev;
  F.on = false; F.st = null; F.jump = null; F.free = null; fishMesh.visible = false; hookGlint.visible = false; extraFish.forEach((m) => { m.visible = false; });
  if (W) { if (W.k === 'main' || W.k === 'conn') F.wearMain = 0; F.wearLeader = 0; }   // 새로 묶은 셈
  const lost = W ? ` · 끊어진 곳 ${W.ko} → 잃은 것: ${W.lost}` : ev === 'rod_drop' ? ` · 대 내구도 ${Math.round(P.rodDur)}%` : '';
  const C = F.cond ?? cond();
  const cs = `${O.month}월 수온 ${C.wt}°C${C.spawn ? ' · ' + { pre: '산란 앞', spawn: '산란 중', post: '산란 뒤' }[C.spawn] : ''}${C.dawn ? ' · 해 질 녘/새벽' : ''} · ${{ spring: '사리', mid: '중물', neap: '조금' }[C.tide]}`;
  env.on?.('end', { ev, weak: W?.k ?? null, weakKo: W?.ko ?? null, kg: F.kg ?? 0, t: F.t ?? 0, pers: F.pers ?? null, persLine: PERS[F.pers]?.line ?? '', hpos: F.hpos ?? null, hposSay: F.hpos ? HPOS[F.hpos].say : '', gaffMark: F.gaffMark ?? null });
  logRow(`${spec().ko.replace(/ [\d.]+kg$/, '')} ${F.kg ? F.kg.toFixed(2) + 'kg' : ''} — ${t} · ${(F.t || 0).toFixed(1)}초 · 성격: ${PERS[F.pers]?.ko ?? '-'}${F.hpos ? ` · 바늘: ${HPOS[F.hpos].ko}` : ''}${F.air > 1 ? ` · 공기 먹임 ${F.air.toFixed(0)}초` : ''}${lost} · (${cs})`);
}
/** 잡은 직후 카드 — 무게 · 길이 · 성격 한 줄 · 바늘 걸린 자리 · 몸 상태(산란 뒤) · 걸린 시간 */
function showCatch() {
  const s = spec(), pe = PERS[F.pers], C = F.cond ?? cond();
  const lenCm = Math.round(s.lenM * (F.lenK ?? 1) * 100);
  const gm = F.gaffMark ? { head: '아가미 뒤에 갸프 자국', body: '몸통에 갸프 자국 — 살이 상했다', tail: '꼬리 쪽에 갸프 자국' }[F.gaffMark] : '';
  const extra = gm ? gm : C.spawn === 'post' ? '산란을 막 마쳐 몸이 홀쭉했다' : C.spawn === 'pre' ? '알을 품어 배가 묵직했다' : C.vigor < 0.7 ? '찬물에 몸이 굳어 있었다' : '';
  $('fp3dCatchT').textContent = s.ko.replace(/ [\d.]+kg$/, '');
  $('fp3dCatchL').textContent = `${lenCm}cm`; $('fp3dCatchW').textContent = `${F.kg.toFixed(2)}kg`;
  $('fp3dCatchP').textContent = pe?.line ?? '';
  $('fp3dCatchH').textContent = F.hpos ? HPOS[F.hpos].say : '';
  $('fp3dCatchE').textContent = extra;
  $('fp3dCatchE').hidden = !extra;
  $('fp3dCatchS').textContent = `${Math.round(F.t || 0)}초 만에`;
  const el = $('fp3dCatch'); el.hidden = false; F.catchT = 6;
  sfx('splashIn', 0.4, 0, 2);
}

// ── 입력 ──
const IN = { mx: 0, my: 0.1, down: false, rodYaw: 0, rodEl: 35, hold: false, aim: false };
host.addEventListener('pointermove', (e) => { const r = host.getBoundingClientRect(); IN.mx = cl(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1); IN.my = cl(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1); });
host.addEventListener('pointerdown', (e) => { if (e.button === 0) { IN.down = true; host.setPointerCapture?.(e.pointerId); host.focus(); } });
host.addEventListener('pointerup', () => { IN.down = false; });
host.addEventListener('keyup', (e) => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) NK.delete(e.code[3].toLowerCase()); if (e.code === 'KeyH') IN.hold = false; });
host.addEventListener('blur', () => { NK.clear(); IN.hold = false; });
host.addEventListener('pointercancel', () => { IN.down = false; });
host.addEventListener('wheel', (e) => { e.preventDefault(); const n = cl(F.notch + (e.deltaY < 0 ? 1 : -1), 0, C4.DRAG_NOTCHES); if (n !== F.notch) { F.notch = n; F.knobT = 1.6; sfx('detent', n / 12); } }, { passive: false });
host.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (LAND.mode === 'gaff' && LAND.phase === 'out') { if (!LAND.dipOn) LAND.dipOn = true; else if (LAND.dip > 0.7) gaffStrike(); } else if (LAND.mode === 'net' && LAND.phase === 'out') { if (!LAND.dipOn) LAND.dipOn = true; else if (LAND.dip > 0.7 && LAND.C && LAND.mouthNow) tryScoop(LAND.C, LAND.mouthNow); } else if (!F.on && !LAND.mode) hookUp(); }
  if (e.code === 'KeyN') netToggle();
  if (e.code === 'KeyK') gaffToggle();
  if (e.code === 'KeyG') tryGrip();
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) { NK.add(e.code[3].toLowerCase()); if (LAND.mode === 'net' || LAND.mode === 'gaff') e.preventDefault(); }
  if (e.code === 'KeyR') { F.bail = !F.bail; sfx('bail'); }
  if (e.code === 'KeyH') IN.hold = true;   // 383 뒷줄 견제 — 베일을 연 채 줄을 손가락으로 잡는다
  if (e.code === 'KeyF') stepToggle();
  if (e.code === 'KeyC' && DOM && !e.repeat && RIG.set && !F.on && !LAND.mode && !CH.th) { IN.aim = true; IN.chumHold = 0; chumCharge(true); }   // 405 시험장 — C 누르는 동안 힘이 찬다(406)
});
host.addEventListener('keyup', (e) => {
  if (e.code !== 'KeyC' || !DOM || !IN.aim) return;
  IN.aim = false; EXT.chumAim = null;
  const g = waterPick(IN.mx, IN.my); if (!g || CH.th) { chumCharge(false); return; }
  sandChumThrow(g, IN.chumHold ?? 0);
});
/** 시험장 던지기 — core 던지기 계획(시험장 주걱 · 점도는 고른 값) */
function sandChumThrow(dir, hold) {
  if (!C4.chumThrowPlan) { chumCharge(false); return; }
  const { power01, over01 } = C4.chumChargeOf(hold), w = windLocal();
  const scoop = C4.chumScoopSpec(O.chumScoop ?? 'chum_scoop_basic');
  const plan = C4.chumThrowPlan({ dir: { x: dir.x, d: dir.d }, power01, over01, scoop, strength: 12, dexterity: 10, skill01: 0.4,
    mix: { water: O.chumWater ?? 3, knead01: 0.6, binder01: 0.5 }, wind: { x: w.x, d: w.d }, rand: Math.random });
  CH.lastPlan = plan;
  const out = DOM && document.getElementById('fp3dChumOut');
  if (out) out.textContent = `${{ lump: '덩이째', break: '날다 깨짐', spray: '처음부터 흩뿌림' }[plan.form]} · ${plan.aimM.toFixed(1)}m · 조각 ${plan.pieces.length} · 주걱 ${plan.ladles} · 여유 ${plan.margin.toFixed(2)}`;
  chumThrow({ d: plan.aim.d, x: plan.aim.x, flightSec: plan.flightSec, type: O.chumType ?? 'powder', form: plan.form, breakSec: plan.breakSec, pieces: plan.pieces });
}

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
    c = { x: X0 + Math.sin(b) * d, z: Z0 - Math.cos(b) * d, y: g0 + 1.62, fx: X0 + Math.sin(b) * (k + 6), fz: Z0 - Math.cos(b) * (k + 6) };
    edgeCache.set(key, c);
  }
  return c;
};
const camYaw = () => spot().facing + O.turn;
let follow = 0;

// ── 겹침 그림(낮은 해상도 캔버스) — 드랙 칸 · 장력 호(접근성) · 튜토리얼 화살표 ──
function toScreen(v) { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * IW, (-p.y * 0.5 + 0.5) * IH, p.z]; }
function arrow(x, y, dir, u) {
  const L = 16 * u, W = 7 * u;
  const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir]; if (!d) return;
  const [dx, dy] = d, px = -dy, py = dx;
  const pts = [[x, y], [x + dx * L * 0.55 + px * W, y + dy * L * 0.55 + py * W], [x + dx * L * 0.55 + px * W * 0.45, y + dy * L * 0.55 + py * W * 0.45], [x + dx * L + px * W * 0.45, y + dy * L + py * W * 0.45], [x + dx * L - px * W * 0.45, y + dy * L - py * W * 0.45], [x + dx * L * 0.55 - px * W * 0.45, y + dy * L * 0.55 - py * W * 0.45], [x + dx * L * 0.55 - px * W, y + dy * L * 0.55 - py * W]];
  // 화살촉이 가리키는 쪽 = dir — 꼬리에서 머리로 그린다
  ox.beginPath(); pts.forEach(([a, b], i) => { const X = x * 2 - a + dx * L, Y = y * 2 - b + dy * L; i ? ox.lineTo(Math.round(X), Math.round(Y)) : ox.moveTo(Math.round(X), Math.round(Y)); }); ox.closePath();
  ox.fillStyle = '#f0c040'; ox.fill(); ox.lineWidth = Math.max(1, u); ox.strokeStyle = '#111'; ox.stroke();
}
function drawOverlay(reelPos, tipPos, tensionFrac, tut) {
  ox.clearRect(0, 0, IW, IH);
  const u = Math.max(1, Math.round(IW / 320));
  const [sx, sy, sz] = toScreen(reelPos);
  if (sz <= 1 && F.knobT > 0) {
    const n = C4.DRAG_NOTCHES, band = C4.dragBandOf(dragKg(), spec().line);
    for (let i = 1; i <= n; i++) {
      const a = Math.PI * (1.1 + 0.8 * (i - 1) / (n - 1)), r = 14 * u;
      const x = Math.round(sx + Math.cos(a) * r), y = Math.round(sy - 10 * u + Math.sin(a) * r);
      ox.fillStyle = i <= F.notch ? (band === 'over' ? '#ff5a4a' : '#4af2a1') : '#20262e';
      ox.fillRect(x - u, y - u, 2 * u + 1, 2 * u + 1);
      ox.strokeStyle = '#000'; ox.lineWidth = 1; ox.strokeRect(x - u - 0.5, y - u - 0.5, 2 * u + 2, 2 * u + 2);
    }
  }
  if (sz <= 1 && O.cue === 'arc' && F.on && !EXT.gameRing) {   // 374 게임은 릴 옆 반고리(시안 E2)를 따로 그린다
    const r = 22 * u, a0 = Math.PI * 1.15, a1 = Math.PI * 1.85;
    ox.lineWidth = 3 * u; ox.strokeStyle = '#000'; ox.beginPath(); ox.arc(sx, sy, r, a0, a1); ox.stroke();
    ox.lineWidth = 2 * u; ox.strokeStyle = tensionFrac > 0.85 ? '#ff5a4a' : tensionFrac > 0.6 ? '#f0c830' : '#e8eef2';
    ox.beginPath(); ox.arc(sx, sy, r, a0, a0 + (a1 - a0) * cl(tensionFrac, 0, 1)); ox.stroke();
  }
  // 374(2) 릴 둘레 숨 쉬는 고리(373 D)는 없앴다 — 사용자 지시 「이 노란 링 불필요하지 않을지」 · 조작은 화면 어디서나(좌클릭 · R)라 릴을 가리킬 일이 없고, 키 칩이 같은 말을 한다
  if (tut?.arrow) {
    let [tx, ty] = toScreen(tipPos); tx = cl(tx, 30 * u, IW - 30 * u); ty = cl(ty, 30 * u, IH - 60 * u);
    if (tut.arrow === 'wheel') {
      // 휠 아래로 — 바퀴 그림 + 아래 화살표(릴 옆)
      const x = cl(sx + 26 * u, 20 * u, IW - 20 * u), y = cl(sy - 30 * u, 20 * u, IH - 30 * u);
      ox.fillStyle = '#e8eef2'; ox.strokeStyle = '#111'; ox.lineWidth = u; ox.fillRect(x - 4 * u, y - 7 * u, 8 * u, 14 * u); ox.strokeRect(x - 4 * u, y - 7 * u, 8 * u, 14 * u);
      ox.fillStyle = '#111'; for (let i = -2; i <= 2; i++) ox.fillRect(x - 3 * u, y + i * 3 * u, 6 * u, u);
      arrow(x, y + 9 * u, 'down', u);
    } else arrow(tx, ty + (tut.arrow === 'down' ? 6 * u : tut.arrow === 'up' ? -6 * u : 0), tut.arrow, u);
  }
}

// ── 튜토리얼 안내(켜고 끄기) — 지금 고기가 하는 일 · 할 일 · 그걸 무엇으로 알아보는지 ──
function tutorState(tension, slip, free) {   // free = 발 높이 − 물높이(frame의 같은 값)
  if (!O.tutor) return null;
  if (P.fallT > 0) return { say: '미끄러져 넘어졌습니다 — 잠깐 움직일 수 없습니다', why: '젖은 발판 · 밤 · 미끄러운 신발일수록 잘 미끄러집니다' };
  if (SW.inc >= 0 && (P.foot || free < O.wave * 2.6 + 1)) return { say: P.foot ? '큰 너울이 옵니다 — [F]로 상판에 올라서세요' : '큰 너울이 옵니다 — 물보라를 조심하세요', why: '먼바다 쪽에 흰 마루가 다가오고 낮게 울립니다 · 오른쪽 위 노란 세모가 깜박입니다', arrow: P.foot ? 'up' : null };
  if (HOLE.ready && !F.on && !F.rigSnag) {   // 381 B 시험장 구멍치기 — 게임 혼잣말(tutWord)과 같은 차례
    const w = tutWord(tension, slip); if (w) return { say: w.w, why: w.keys?.length ? `[${w.keys.join('] [')}]` : '' };
  }
  if (F.rigSnag) return { say: '채비가 바닥에 걸렸습니다 — 대를 위아래로 크게 흔들어 보세요', why: '감아도 대가 묵직하게 휠 뿐 맥박이 없습니다 · 줄을 늦추고 기다려도 되고, 계속 당기면 끊어집니다', arrow: 'up' };
  if (!F.on) return F.endT > 0 || LAND.mode ? null : { say: '[Space]로 입질을 걸어 봅니다', why: '마우스를 움직이면 대가 따라 들립니다 — 위로 올리면 세우고, 좌우로 돌리면 눕힙니다' };
  const st = F.st; if (!st) return null;
  if (F.wedge) return { say: '고기가 바위 틈에 처박혔습니다 — 줄을 늦추고 기다리거나 [F]로 자리를 옮겨 각도를 바꾸세요', why: '대는 묵직한데 맥박이 없습니다 · 세게 당기면 목줄이 바위에 쓸려 끊어집니다' };
  if (F.rub) return { say: '줄이 테트라포드에 쓸립니다 — 대를 세워 줄을 띄우세요', why: P.foot ? '줄이 꺾여 지나는 자리를 보세요 · 오래 쓸리면 끊어집니다' : '줄이 꺾여 지나는 자리를 보세요 · [F]로 발판에 내려서면 줄 각도가 섭니다', arrow: 'up' };
  if (F.t < 2.2 && !F.free) return { say: '걸었다! 좌클릭을 누르고 있으면 감깁니다', why: '대가 휘청 끌려 들어간 것 = 고기가 바늘을 물고 달아나려는 힘' };
  if (LAND.mode === 'net') {
    if (!LAND.reachOK) return { say: '뜰채가 닿지 않습니다', why: P.foot ? '고기를 더 끌어오거나 더 긴 뜰채' : '[F]로 발판에 내려서면 물이 가까워집니다', arrow: 'down' };
    if (LAND.phase === 'lift') return { say: (F.kg + 0.4) * LAND.ext > netMoment() ? '무거워 자루가 휩니다 — 물 위로 끌어당기는 중' : '떴다!', why: '' };
    if (LAND.phase === 'retrieve') return { say: '대를 겨드랑이에 끼우고 자루를 거둬들입니다', why: '' };
    if (!LAND.dipOn) return { say: '[W A S D]로 테를 고기 앞에', why: '[Space]로 테를 물에 담급니다', arrow: 'down' };
    if (LAND.scoop?.state === 'ok') return { say: '고리가 초록 — [Space]로 뜹니다', why: '머리부터 들어오게 · 물이 내려앉는 순간에' };
    return { say: '대를 세워 고기를 테 위로 끌어옵니다', why: '테는 그 자리에 두고 고기를 끌어들입니다 · 수면 고리가 초록이 되면 뜹니다', arrow: 'up' };
  }
  if (LAND.mode === 'gaff') {
    if (!LAND.reachOK) return { say: '갸프가 닿지 않습니다', why: '고기를 더 끌어오거나 더 긴 갸프', arrow: 'down' };
    if (LAND.phase === 'lift' || LAND.phase === 'retrieve') return { say: (F.kg + 0.3) * LAND.ext > gaffMoment() ? '무거워 자루가 휩니다 — 끌어당기는 중' : '찍었다!', why: '' };
    if ((F.outV ?? 0) > 0.3) return { say: '고기가 달립니다 — [K]로 갸프를 거두고 감으세요', why: '갸프를 든 동안은 감지 못합니다', arrow: 'down' };
    if (!LAND.dipOn) return { say: '[W A S D]로 갈고리를 고기 앞에', why: '[Space]로 갈고리를 고기 밑 물에 담급니다', arrow: 'down' };
    if (LAND.gaffSt?.state === 'ok') return { say: '고리가 초록 — [Space]로 찍어 올립니다', why: '아가미 뒤 · 살이 멀쩡합니다' };
    if (LAND.gaffSt?.state === 'edge') return { say: '노랑은 몸통 — 대로 머리를 갈고리 위로', why: '몸통을 찍으면 살이 상하고 · 꼬리는 빠지기 쉽습니다', arrow: 'up' };
    return { say: '대를 세워 고기 머리를 갈고리 위로 끌어옵니다', why: '갈고리는 그 자리에 두고 고기를 끌어들입니다 · 수면 고리가 초록이 되면 찍습니다', arrow: 'up' };
  }
  if (LAND.mode === 'grip') return { say: '아래턱을 잡습니다', why: '퍼덕이는 순간엔 빠집니다' };
  if (LAND.mode === 'hold') return null;
  if (F.on && F.st && !F.free && F.dist < 9 && (F.st.subdue ?? 0) > 45) return F.kg > 6 && !spec().ceph ? { say: '[K] 갸프로 찍어 올립니다', why: '너무 커서 뜰채 · 들어 올리기는 안 됩니다', arrow: 'down' } : { say: '[N] 뜰채로 뜨거나 그대로 감아 들어 올립니다', why: P.foot ? '물이 가까우면 [G]로 아래턱을 잡을 수도 있습니다' : '무거운 고기를 감아 들면 줄이 터질 수 있습니다', arrow: 'down' };
  if (F.free) return { say: '물고 달립니다 — 지금 베일을 닫으면 챔질', why: '좌클릭이나 R · 오래 두면 깊이 삼키거나 뱉어 버립니다', arrow: 'up' };
  if (F.bail) return { say: '베일이 열려 줄이 그냥 풀립니다 — 좌클릭하면 닫힙니다', why: '줄을 일부러 내줄 때만 엽니다(R)' };
  if (F.rise > 0 || F.jump || st.pattern === 'jump') return spec().ceph
    ? { say: '수면 가까이 솟구쳐 먹물을 쏩니다 — 대를 낮추고 감기를 멈추세요', why: '대 끝이 크게 튕기면 오징어가 물을 뿜으며 달아나는 것 — 세게 당기면 다리가 찢겨 빠집니다', arrow: 'down' }
    : { say: '바늘털이! 대를 낮추고 감기를 멈추세요', why: '고기가 솟구쳐 머리를 흔듭니다 — 줄이 팽팽하면 바늘이 튕겨 나갑니다', arrow: 'down' };
  if (st.pattern === 'dive') return { say: '바닥으로 파고듭니다! 대를 세워 버티세요', why: '대가 물 쪽으로 쭉 빨려 들고 그림자가 깊어져 흐려집니다 — 바닥 바위에 줄이 쓸리기 전에 띄워야 합니다', arrow: 'up' };
  if (st.pattern === 'lateral') return F.latBlock || !(tension > 0.7 || slip > 0.05)
    ? { say: `옆으로 달립니다! 대를 ${st.lateralDir > 0 ? '왼쪽' : '오른쪽'}으로 눕혀 머리를 돌리세요`, why: F.latBlock ? '그쪽으로 가면 줄이 테트라포드 · 바위에 쓸립니다 — 반대로 눕히면(사이드 프레셔) 고기 머리가 돌아섭니다' : '반대로 눕히면(사이드 프레셔) 고기 머리가 돌아서 빨리 지칩니다 — 하중은 드랙이 받습니다', arrow: st.lateralDir > 0 ? 'left' : 'right' }
    : { say: `세게 달립니다 — 대를 ${st.lateralDir > 0 ? '오른쪽' : '왼쪽'}으로 따라 눕혀 힘을 빼세요`, why: '따라 눕히면 줄에 걸리는 힘이 줄어듭니다 — 대신 고기는 계속 달려 줄이 나갑니다', arrow: st.lateralDir > 0 ? 'right' : 'left' };
  if ((F.cushion ?? 1) < 0.2 && tension > 0.35) return { say: '대 끝이 고기를 곧게 겨눕니다 — 세워서 휘게 하세요', why: '대가 휘지 않으면 몸부림이 줄에 그대로 가서 터집니다', arrow: 'up' };
  if (slip > 0.05) return { say: '드랙이 줄을 내줍니다 — 감지 말고 대를 세워 버티세요', why: '「지이익」 = 고기 힘이 드랙보다 셉니다. 이때 감으면 들어오지 않고 줄만 꼬입니다' };
  if (tension > 0.85) return { say: '줄이 한계! 휠을 아래로 돌려 드랙을 푸세요', why: '대가 끝까지 휘어 떨리고 줄이 웁니다', arrow: 'wheel' };
  if (st.slackRisk > 0.4) return { say: '줄이 느슨합니다 — 감으세요', why: '대가 펴지고 줄이 처지면 바늘이 빠집니다' };
  if (st.subdue > 75) return { say: '지쳤습니다 — 계속 감아 끌어오세요', why: '그림자가 옆으로 눕고 대 끝의 맥박이 약해집니다' };
  if (!P.foot && F.dist < 15) return { say: '가까워졌습니다 — [F]로 테트라포드 발판에 내려서면 물이 보입니다', why: '상판에서는 발밑 물이 테트라포드에 가려집니다' };
  if (F.depth < 0.9 && F.air < 6 && st.subdue < 75) return { say: '머리가 수면 가까이 — 대를 세운 채 감아 공기를 먹이세요', why: '고기 머리를 일찍 수면으로 띄우면 빨리 지칩니다' };
  return { say: '고기가 멈춘 틈에 감으세요', why: '대 끝이 「쿡쿡」 = 고기가 머리를 흔드는 것, 쭉 끌려가면 달리는 것' };
}

/** 373 D 게임 싸움 안내 — 사용자 지시 「AI 같지 않으면서, 너무 단답형 명령조가 아니면서, 너무 많은 글이 아니면서, 필요하면 화살표 · 하이라이트」.
 *  시험장 안내(tutorState)에서 따오되 게임에 맞게 — 주인공의 혼잣말 한 줄(보이는 것 + 하려는 것) · 가리킬 자리(at) · 쓸 키(keys) · 화살표 · 릴 둘레 고리(ring).
 *  [Space]로 입질 걸기처럼 시험장에만 있는 조작 · 「왜」 설명 줄은 쓰지 않는다 */
function tutWord(tension, slip) {
  const st = F.st;
  if (LAND.mode === 'net') {
    if (!LAND.reachOK) return { w: '뜰채가 닿지 않는다. 발판으로 내려가 볼까', at: 'low', keys: P.foot ? [] : ['F'], arrow: 'down' };
    if (LAND.phase === 'lift' || LAND.phase === 'retrieve') return null;
    if (!LAND.dipOn) return { w: '테를 고기 앞에 대고 담그자', at: 'low', keys: ['WASD', 'Space'], arrow: 'down' };
    if (LAND.scoop?.state === 'ok') return { w: '지금이다', at: 'low', keys: ['Space'], arrow: null };
    return { w: '대로 고기를 테 위로 끌어오자', at: 'tip', keys: [], arrow: 'up' };
  }
  if (LAND.mode === 'gaff') {
    if (!LAND.reachOK) return { w: '갸프가 아직 닿지 않는다', at: 'low', arrow: 'down' };
    if (LAND.phase === 'lift' || LAND.phase === 'retrieve') return null;
    if ((F.outV ?? 0) > 0.3) return { w: '달린다. 갸프를 거두고 감자', at: 'reel', keys: ['K'], arrow: null };
    if (!LAND.dipOn) return { w: '갈고리를 고기 앞 물에 담그자', at: 'low', keys: ['WASD', 'Space'], arrow: 'down' };
    if (LAND.gaffSt?.state === 'ok') return { w: '지금이다', at: 'low', keys: ['Space'], arrow: null };
    return { w: '대로 머리를 갈고리 위로 끌어오자', at: 'tip', keys: [], arrow: 'up' };
  }
  if (LAND.mode) return null;
  if (HOLE.ready && !F.on && !F.rigSnag) {
    if (!HOLE.touched && !F.bail && HOLE.L < 0.1) return { w: '베일을 열어 틈으로 내리자', at: 'reel', keys: ['R'], arrow: null };
    if (F.bail && HOLE.onBottom) return { w: '바닥에 닿았다. 베일을 닫자', at: 'reel', keys: ['R'], arrow: null };
    if (!F.bail && HOLE.touched && HOLE.taps < 3) return { w: '대를 들었다 놓아 바닥을 톡톡', at: 'tip', arrow: (performance.now() / 450 | 0) % 2 ? 'up' : 'down' };
    return null;
  }
  if (HOLE.ready && F.on && !F.free && !F.wedge && !F.holeOut) return { w: '틈에서 띄우자. 대를 세워 감자', at: 'tip', keys: ['LMB'], arrow: 'up' };
  if (HOLE.ready && F.on && (F.st?.subdue ?? 0) > 45 && F.depth < 1.2) return { w: '다 올라왔다. 감아서 들어 올리자', at: 'reel', keys: ['LMB'], arrow: null };
  if (F.rigSnag) return (F.rigSnag.pull ?? 0) > 0.5 && IN.down
    ? { w: '이대로 당기면 끊어진다', at: 'reel', keys: ['LMB'], arrow: null }
    : { w: '바닥에 걸렸다. 대를 크게 흔들어 보자', at: 'tip', arrow: (performance.now() / 450 | 0) % 2 ? 'up' : 'down' };
  if (!F.on || !st) return null;
  if (F.free) return { w: '물고 달린다. 베일을 닫아 걸자', at: 'reel', keys: ['R'], arrow: null };
  if (F.wedge) return { w: '바위 틈에 박혔다. 잠깐 늦춰 주자', at: 'tip', arrow: null };
  if (F.rub) return { w: '줄이 바위에 쓸린다. 대를 세워 띄우자', at: 'tip', arrow: 'up' };
  if ((F.cushion ?? 1) < 0.2 && tension > 0.35) return { w: '대가 줄과 일자다. 세워서 휘게 하자', at: 'tip', arrow: 'up' };   // 374(2) 곧게 겨눔
  if (F.t < 2.2) return { w: '걸렸다! 천천히 감아 들이자', at: 'reel', keys: ['LMB'], arrow: null };
  if (F.rise > 0 || F.jump || st.pattern === 'jump') return { w: spec().ceph ? '솟구쳐 먹물을 쏜다. 감기를 멈추자' : '솟구친다. 대를 낮춰 받아 주자', at: 'tip', arrow: 'down' };
  if (st.pattern === 'dive') return { w: '바닥으로 파고든다. 대를 세워 버티자', at: 'tip', arrow: 'up' };
  // 374(2) 옆 달림은 두 수 다 맞다 — 쓸릴 쪽이면 반대로(머리 돌리기) · 버거우면 따라(힘 빼기) · 아니면 반대로(빨리 제압)
  if (st.pattern === 'lateral') {
    const opp = st.lateralDir > 0 ? 'left' : 'right', same = st.lateralDir > 0 ? 'right' : 'left';
    if (F.latBlock) return { w: '쓸릴 쪽으로 달린다. 반대로 눕혀 머리를 돌리자', at: 'tip', arrow: opp };
    if (tension > 0.7 || slip > 0.05) return { w: '옆으로 세게 달린다. 따라 눕혀 힘을 빼자', at: 'tip', arrow: same };
    return { w: '옆으로 달린다. 반대로 눕혀 머리를 돌리자', at: 'tip', arrow: opp };
  }
  if (slip > 0.05) return { w: '드랙이 운다. 지금은 감지 말고 버티자', at: 'reel', arrow: null };
  if (tension > 0.85) return { w: '줄이 버거워한다. 드랙을 조금 풀어 주자', at: 'reel', keys: ['Wheel'], arrow: 'wheel' };
  if (st.slackRisk > 0.4) return { w: '줄이 늘어졌다. 감아서 팽팽하게', at: 'reel', keys: ['LMB'], arrow: null };
  if (F.dist < 9 && (st.subdue ?? 0) > 45) return F.kg > 6 && !spec().ceph
    ? { w: '다 왔다. 갸프로 찍어 올리자', at: 'low', keys: ['K'], arrow: 'down' }
    : { w: '다 왔다. 뜰채로 뜰까, 턱을 잡을까', at: 'low', keys: ['N', 'G'], arrow: 'down' };
  if (!P.foot && F.dist < 15) return { w: '발판으로 내려가면 물이 보이겠다', at: 'low', keys: ['F'], arrow: null };
  if (st.subdue > 75) return { w: '힘이 빠졌다. 이제 끌어오자', at: 'reel', keys: ['LMB'], arrow: null };
  return null;
}

// ── 서는 자리 · 미끄러짐 · 너울 · 단속 · 줄 닿음 ──────────────────────────────────
/** 서는 자리를 옮긴다 — 걸린 고기는 그 자리 그대로(거리 · 방향을 새 자리에서 다시 잰다) */
function setOrg(x, y, z) {
  if (F.on && !F.jump && ORG.set) { const [fx, fz] = worldAt(F.bear, F.dist); ORG.x = x; ORG.z = z; F.bear = Math.atan2(fx - x, -(fz - z)) / D2R; F.dist = Math.hypot(fx - x, fz - z); }
  else { ORG.x = x; ORG.z = z; }
  ORG.y = y; ORG.set = true;
}
/** 발판 고르기 — 상판 자리에서 3 ~ 14m · 고기(없으면 바라보는 쪽) ±60° · 물 위로 0.6m 넘게 드러난 다리 끝 · 7m · 물 위 2m 언저리 */
function pickFoot() {
  const c = cam0();
  let ref = camYaw();
  if (F.on) { const [fx, fz] = worldAt(F.bear, F.dist); ref = Math.atan2(fx - c.x, -(fz - c.z)) / D2R; }
  let best = null, bs = 1e9;
  for (const t of TET_TOPS) {
    const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz);
    if (d < 3 || d > 14 || t.y - O.tide < 0.6 || t.y > c.y - 1.62 + 0.3) continue;
    const da = Math.abs(wrap180(Math.atan2(dx, -dz) / D2R - ref)); if (da > 60) continue;
    // 둘레 1.6m 안에 발판보다 높은 땅(상판 벽)이 있으면 몸 · 대가 벽에 묻힌다 — 뺀다
    let blocked = false;
    for (let ax = -1.6; ax <= 1.6 && !blocked; ax += 0.8) for (let az = -1.6; az <= 1.6; az += 0.8) if (groundAt(t.x + ax, t.z + az) > t.y - 0.3 && R[Math.floor((t.z + az) / TM + SP0.y)]?.[Math.floor((t.x + ax) / TM + SP0.x)] !== 'k') { blocked = true; break; }
    // 눈높이(발판 위 0.3 ~ 2m)에 다른 테트라포드 몸이 있으면 뺀다
    for (const c of CGRID.get(ckey(t.x, t.z)) ?? []) { if (blocked) break; for (const hh of [0.5, 1.1, 1.7]) if (Math.hypot(c.x - t.x, c.y - (t.y + hh), c.z - t.z) < c.r + 0.35) { blocked = true; break; } }
    if (blocked) continue;
    const sc = da + Math.abs(d - 7) * 2 + Math.abs(t.y - O.tide - 2.0) * 8; if (sc < bs) { bs = sc; best = t; }   // 물 위 2m 언저리 — 물에 가깝되 잠기지 않는 발판
  }
  return best ? { x: best.x, y: best.y + 1.62, z: best.z, top: best } : null;
}
function stepToggle() {
  if (P.move || P.lock > 0) return;
  if (HOLE.ready) return;   // 381 B 구멍치기는 발판에서 시작해 발판에서 끝낸다
  if (P.foot) { const c = cam0(); P.move = { t: 0, dur: 1.2, from: { x: ORG.x, y: ORG.y, z: ORG.z }, to: { x: c.x, y: c.y, z: c.z }, foot: null }; return; }
  if (P.inj.ankle || P.inj.fracture) { say('발목이 아파 테트라포드로 내려설 수 없다', 'bad'); return; }
  const f = pickFoot(); if (!f) { say('내려설 발판이 없다(물에 잠겼거나 멀다)'); return; }
  P.move = { t: 0, dur: 1.4, from: { x: ORG.x, y: ORG.y, z: ORG.z }, to: f, foot: f };
}
/** 미끄러짐 — 젖음(비 · 물보라 · 물때에 잠겼던 이끼층) × 밤 × 신발 × 상황(옮겨 디딤 · 고기가 확 당김 · 너울).
 *  넘어지면: 끄는 힘이 셀수록(장력) 대를 놓칠 확률이 커진다(대가 손에서 빠져 줄이 터짐 · 대 내구도) · 아니면 넘어져 잠깐 못 움직임 · 체력 */
function slipCheck(kind, tensionFrac = 0) {
  const base = { step: 0.05, surge: 0.03, swell: 0.5 }[kind];
  const pr = base * (0.25 + 1.5 * P.wet) * (1 + 0.6 * nightK) * SHOE[O.shoe ?? 'sneaker'].k * (P.foot ? 1 : 0.2) * (P.hp < 40 ? 1.3 : 1) * (P.inj.ankle ? 1.5 : 1);   // 지치거나 발목을 다치면 더 잘 미끄러진다
  if (Math.random() >= pr) return false;
  const pDrop = F.on ? 0.1 + 0.55 * tensionFrac : 0.05;
  sfx('fall');
  if (Math.random() < pDrop) {
    P.rodDur = Math.max(0, P.rodDur - (15 + Math.random() * 25));
    if (F.on) endFight('rod_drop'); else { say('미끄러지며 대를 떨어뜨렸다', 'bad'); logRow(`대를 떨어뜨림 · 대 내구도 ${Math.round(P.rodDur)}%`); env.on?.('gear', { k: 'rod_drop' }); }   // 373 E 게임이 초릿대 고장(30%)을 굴린다
  } else {
    const dmg = Math.round((5 + Math.random() * 10) * (P.foot ? 1 : 0.5));
    P.hp = Math.max(0, P.hp - dmg); P.lock = 1.8; P.fallT = 1.8; P.fallKind = kind; P.fallSide = Math.random() < 0.5 ? -1 : 1;
    const inj = injure(kind);
    env.on?.('injury', { k: inj, hp: P.hp });   // 373 E 다친 몸 → 게임 몸 상태(출혈 · 염좌 · 골절)
    say(`미끄러져 넘어졌다 — ${INJ[inj].ko}`, 'bad'); logRow(`넘어짐(${{ step: '옮겨 디디다', surge: '고기가 확 당겨', swell: '너울에 맞아' }[kind]}) · ${INJ[inj].ko} → 게임 몸 상태: ${INJ[inj].game} · 체력 ${P.hp}`);
    if (inj === 'fracture' && F.on) endFight('injury');
  }
  return true;
}
/** 372(4) 넘어진 몸 — 게임 몸 상태(StatusEffects)와 잇는 시안. 높은 발판 · 너울 · 이미 다친 몸일수록 무겁게 다친다.
 *  타박 = 팔 힘이 잠깐 준다 · 찰과(출혈) = 체력이 조금씩 샌다(붕대) · 손목 삐끗 = 감기 · 팔 힘이 준다 · 발목 삐끗 = 발판으로 못 내려선다 · 골절 = 그 자리에서 낚시를 멈춘다(부목 · 병원) */
const INJ = {
  bruise: { ko: '타박 — 팔 힘이 잠깐 빠진다', game: '새 「타박상」(쉬면 낫는다)' },
  scrape: { ko: '찰과 — 피가 난다', game: '「출혈」(붕대)' },
  wrist: { ko: '손목을 삐끗했다 — 감기 · 버티기가 약해진다', game: '새 「염좌(손목)」(붕대 · 쉬기)' },
  ankle: { ko: '발목을 삐끗했다 — 발판으로 내려설 수 없다', game: '새 「염좌(발목)」(붕대 · 쉬기)' },
  fracture: { ko: '뼈를 다쳤다 — 낚시를 멈추고 구조를 청해야 한다', game: '「골절」(부목 · 병원)' },
};
function injure(kind) {
  const I = P.inj, h = P.foot ? cl(P.foot.top.y - O.tide, 0, 4) : 0.5;
  const hurt = (I.bruise > 0 ? 1 : 0) + (I.wrist ? 1 : 0) + (I.ankle ? 1 : 0) + (P.hp < 40 ? 1 : 0);
  const heavy = (kind === 'swell' ? 1.6 : 1) * (1 + h * 0.25) * (1 + hurt * 0.35);
  const w = { bruise: 0.6, scrape: 0.25 * heavy, wrist: 0.07 * heavy, ankle: 0.07 * heavy, fracture: P.foot ? 0.006 * heavy * heavy : 0 };
  let sum = 0; for (const k in w) sum += w[k];
  let q = Math.random() * sum, got = 'bruise'; for (const k in w) { q -= w[k]; if (q <= 0) { got = k; break; } }
  if (got === 'bruise') I.bruise = 45; else if (got === 'scrape') I.scrape = true; else I[got] = true;
  if (kind === 'swell') P.wet = 1;
  return got;
}
const injArm = () => (P.inj.bruise > 0 ? 0.85 : 1) * (P.inj.wrist ? 0.7 : 1);
const injReel = () => (P.inj.wrist ? 0.7 : 1);
/** 줄이 닿는 몸 찾기 — 선분 A→B가 테트라포드 · 사석 구를 지나면 가장 깊이 파고든 것 */
const _cq = new THREE.Vector3(), _cc = new THREE.Vector3();
const _cv = new THREE.Vector3();   // 374(2) 대 완충 계산용
function contactOnSeg(A, B) {
  const minx = Math.min(A.x, B.x), maxx = Math.max(A.x, B.x), minz = Math.min(A.z, B.z), maxz = Math.max(A.z, B.z);
  const AB = B.clone().sub(A), L2 = AB.lengthSq(); if (L2 < 1e-6) return null;
  let best = null;
  for (let gx = Math.floor((minx - 2) / 6); gx <= Math.floor((maxx + 2) / 6); gx++) for (let gz = Math.floor((minz - 2) / 6); gz <= Math.floor((maxz + 2) / 6); gz++) {
    const list = CGRID.get(`${gx},${gz}`); if (!list) continue;
    for (const c of list) {
      _cc.set(c.x, c.y, c.z);
      const t = cl(_cc.clone().sub(A).dot(AB) / L2, 0, 1); if (t < 0.03 || t > 0.97) continue;
      _cq.copy(A).addScaledVector(AB, t); const d = _cq.distanceTo(_cc);
      if (d < c.r && (!best || c.r - d > best.pen)) { const n = d < 1e-3 ? new THREE.Vector3(0, 1, 0) : _cq.clone().sub(_cc).normalize(); best = { p: _cc.clone().addScaledVector(n, c.r), pen: c.r - d, t }; }
    }
  }
  return best;
}
/** 경고 표시(오른쪽 위) — 노란 세모 + 그림(너울 · 미끄러움 · 단속 · 줄 쓸림 · 처박힘) · 곧 닥치면 깜박 */
function drawHazards(list, u) {
  let x = IW - 14 * u;
  for (const h of list) {
    if (h.blink && Math.floor(simT * 6) % 2) { x -= 26 * u; continue; }
    const cx = x, cy = 16 * u, r = 11 * u;
    ox.beginPath(); ox.moveTo(cx, cy - r); ox.lineTo(cx + r, cy + r * 0.85); ox.lineTo(cx - r, cy + r * 0.85); ox.closePath();
    ox.fillStyle = '#f0c030'; ox.fill(); ox.lineWidth = Math.max(1, u); ox.strokeStyle = '#111'; ox.stroke();
    ox.fillStyle = '#111';
    const g = (a, b, w, hh) => ox.fillRect(Math.round(cx + a * u), Math.round(cy + b * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(hh * u)));
    if (h.k === 'wave') { for (let i = -5; i <= 4; i++) g(i, 3 + Math.round(Math.sin(i * 0.9) * 1.5), 1, 2); g(-1, -4, 2, 4); }
    else if (h.k === 'slip') { g(-4, 2, 7, 2); g(2, 0, 2, 2); g(-1, -5, 2, 5); g(-4, 5, 9, 1); }
    else if (h.k === 'patrol') { g(-2, -5, 4, 3); g(-3, -2, 6, 5); g(-4, 4, 8, 1); }
    else if (h.k === 'rub') { for (let i = -5; i <= 5; i++) g(i, -4 + Math.abs(i) * 0.9, 1, 1); g(-2, 2, 4, 3); }
    else if (h.k === 'wedge') { g(-5, 1, 10, 4); g(-1, -5, 2, 6); }
    else { g(-1, -5, 2, 6); g(-1, 3, 2, 2); }
    x -= 26 * u;
  }
}

// ── 한 프레임 ──
// ── 381 B 구멍치기 — 테트라포드 발판 위에서 발밑 틈으로 수직 채비 ─────────────────────────
// 게임(또는 시험장)이 EXT.hole = { depth, ampM, periodS, lampLm }을 주면: 발판을 골라 서고 · 발밑 틈(구멍)을 정하고 ·
// 베일을 열면 봉돌이 틈으로 스르르(줄 길이 L) → 바닥 「톡」 → 베일을 닫고 대를 들었다 놓으면 고패질(들린 높이만큼 채비가 뜬다).
// 구멍 안 물높이는 실측 파고로 출렁인다(줄이 팽팽 · 느슨 · 물보라에 발판이 젖는다) · 밤에는 헤드랜턴 빛만 틈을 비춘다.
const HOLE = { ready: false, x: 0, z: 0, bear: 0, horiz: 1.4, L: 0, hd: 0, lift: 0, el0: 90, touched: false, onBottom: false, taps: 0, tokT: 0, surge: 0, surgeV: 0, upK: 0 };
let holeWell = null, holeDisc = null, headLamp = null;
const holeY = () => O.tide + HOLE.surge;
function nearColl(x, z) { const out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of CGRID.get(ckey(x + i * 6, z + j * 6)) ?? []) out.push(c); return out; }
/** 발 앞 틈 — 블록 몸에 닿지 않는 물 자리(발에서 2.5 ~ 4m · 바라보는 쪽 ±50°) */
function holeGap(fx, fz, yaw0) {
  const y = O.tide; let best = null, bs = 1e9;
  for (let a = -50; a <= 50; a += 10) for (let d = 2.4; d <= 4.2; d += 0.3) {
    const b = (yaw0 + a) * D2R, x = fx + Math.sin(b) * d, z = fz - Math.cos(b) * d, near = nearColl(x, z);
    if (near.some((c) => Math.hypot(c.x - x, (c.y - y) * 0.6, c.z - z) < c.r + 0.25)) continue;
    const walls = near.filter((c) => Math.hypot(c.x - x, c.z - z) < 2.6 && c.y + c.r > y + 0.3).length;   // 둘레에 물 위로 솟은 블록이 있어야 「틈」이다
    if (walls < 2) continue;
    const sc = Math.abs(a) * 0.03 + Math.abs(d - 3) + (walls > 5 ? 0 : 0.5); if (sc < bs) { bs = sc; best = { x, z, d, sc }; }
  }
  return best;
}
/** 발판(테트라포드 다리 끝 — 물 위 2m 언저리)에 바로 서고, 발 앞 틈을 구멍으로 고른다 */
function holeSetup() {
  const c0 = cam0(), ref = camYaw();
  let pick = null, bs = 1e9;
  for (const t of TET_TOPS) {
    const dx = t.x - c0.x, dz = t.z - c0.z, d = Math.hypot(dx, dz), h = t.y - O.tide;
    if (d < 2 || d > 16 || h < 0.8 || h > 3.4) continue;
    const da = Math.abs(wrap180(Math.atan2(dx, -dz) / D2R - ref)); if (da > 70) continue;
    if ((CGRID.get(ckey(t.x, t.z)) ?? []).some((c) => [0.5, 1.1, 1.7].some((hh) => Math.hypot(c.x - t.x, c.y - (t.y + hh), c.z - t.z) < c.r + 0.35))) continue;   // 눈높이에 다른 블록
    const pre = da * 0.02 + Math.abs(h - 2) * 1.5 + Math.abs(d - 6) * 0.2; if (pre > bs) continue;
    const g = holeGap(t.x, t.z, ref); if (!g) continue;
    const sc = pre + g.sc; if (sc < bs) { bs = sc; pick = { t, g }; }
  }
  let f, g;
  if (pick) { f = { x: pick.t.x, y: pick.t.y + 1.62, z: pick.t.z, top: pick.t }; g = pick.g; }
  else {
    // 사석 · 블록이 드문 곳 — 상판 끝에 서서 발 앞 물을 구멍으로
    f = { x: c0.x, y: c0.y, z: c0.z, top: null };
    const b = ref * D2R; g = holeGap(c0.x, c0.z, ref) ?? { x: c0.x + Math.sin(b) * 3, z: c0.z - Math.cos(b) * 3, d: 3 };
  }
  P.move = null; P.foot = f.top ? f : null; setOrg(f.x, f.y, f.z);
  Object.assign(HOLE, { ready: true, x: g.x, z: g.z, horiz: g.d, bear: Math.atan2(g.x - f.x, -(g.z - f.z)) / D2R, L: 0, hd: 0, lift: 0, el0: 90, touched: false, onBottom: false, taps: 0, tokT: 0, surge: 0, surgeV: 0 });
  O.turn = wrap180(HOLE.bear + 24 - (camYaw() - (O.turn ?? 0)));   // 틈 쪽을 바라본다 — 틈이 대 · 손에 가리지 않게 화면 왼쪽 아래에 둔다
  RIG.set = true; RIG.x = RIG.sx = g.x; RIG.z = RIG.sz = g.z; RIG.vx = RIG.vz = 0; RIG.settle = 1; RIG.Tn = 0;
  if (!holeWell) {
    // 틈 — 블록 사이로 내려다보이는 검푸른 물 · 그 아래로 깊어지는 어둠(안쪽 면만 보이는 원통)
    holeWell = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 6, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x07141a, side: THREE.BackSide }));
    holeDisc = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14), new THREE.MeshLambertMaterial({ color: 0x15343d, transparent: true, opacity: 0.8 }));
    holeDisc.rotation.x = -Math.PI / 2;
    headLamp = new THREE.SpotLight(0xfff1d6, 0, 9, 0.42, 0.55, 1);
    scene.add(holeWell, holeDisc, headLamp, headLamp.target);
  }
  holeWell.visible = holeDisc.visible = true;
  return true;
}
function holeTeardown() {
  HOLE.ready = false; P.foot = null; ORG.set = false; RIG.set = false;
  if (holeWell) holeWell.visible = holeDisc.visible = false;
  if (headLamp) headLamp.intensity = 0;
}
/** 구멍 채비 한 프레임 — 줄 길이(베일 · 감기) · 고패질(대 세운 만큼) · 바닥 톡 · 출렁임 → 대 끝 힘 */
function holeRig(dt) {
  const H = EXT.hole, depth = H.depth, amp = H.ampM ?? 0, per = Math.max(3, H.periodS ?? 8);
  const s0 = HOLE.surge;
  HOLE.surge = amp * (0.75 * Math.sin(simT * 2 * Math.PI / per) + 0.25 * Math.sin(simT * 2 * Math.PI / (per * 0.43) + 1.3));
  HOLE.surgeV = (HOLE.surge - s0) / Math.max(dt, 1e-3);
  // 물이 차오르다 꺾이는 순간 — 블록 틈으로 물보라가 튀어 발판이 젖는다(파고가 클 때)
  if (amp > 0.3 && s0 > amp * 0.7 && HOLE.surgeV < 0 && HOLE.upK > 0) { P.wet = Math.min(1, P.wet + 0.05 * amp); sfx('splashOut', 0.25 * amp, 0, 2); }
  HOLE.upK = HOLE.surgeV;
  const reel = IN.down && !F.bail && P.lock <= 0;
  if (F.bail) HOLE.L = Math.min(depth + 1.5, HOLE.L + 1.0 * dt);   // 봉돌이 줄을 끌고 틈으로 스르르
  else if (reel) HOLE.L = Math.max(0, HOLE.L - O.reelSpd * 0.6 * dt);
  // 고패질 — 베일을 닫은 뒤 대를 세운 만큼 채비가 뜬다(내리면 다시 바닥)
  if (F.bail) HOLE.el0 = IN.rodEl; else HOLE.el0 = Math.min(HOLE.el0, IN.rodEl);
  const liftT = F.bail ? 0 : cl((IN.rodEl - HOLE.el0) / 40, 0, 1) * 1.1;
  HOLE.lift = lerp(HOLE.lift, liftT, 1 - Math.exp(-dt * 10));
  const reach = HOLE.L - HOLE.lift;
  const was = HOLE.onBottom;
  HOLE.hd = cl(reach, 0, depth);
  HOLE.onBottom = reach >= depth - 0.02 && HOLE.L > 0.3;
  if (HOLE.onBottom && !was) { HOLE.tokT = 0.16; sfx('detent', 0.25); if (HOLE.touched && !F.bail) HOLE.taps++; HOLE.touched = true; }
  if (HOLE.L <= 0.05 && HOLE.touched && !F.bail) { HOLE.touched = false; HOLE.taps = 0; }   // 다 감아 들였다 — 다시 내릴 수 있다
  const slack = Math.max(0, reach - depth);
  if (HOLE.tokT > 0) HOLE.tokT -= dt;
  // 대 끝 힘 — 매달린 봉돌 무게(바닥에 닿으면 빠짐) + 출렁임에 당겨지는 줄 + 톡
  const hang = HOLE.L > 0.1 && !HOLE.onBottom && !F.bail ? 0.05 : 0.012;
  const surgePull = slack < 0.05 && !F.bail ? Math.max(0, -HOLE.surgeV) * 0.12 : 0;
  RIG.slack = slack; RIG.L = HOLE.L; RIG.sd = HOLE.hd; RIG.Tn = 0;
  return hang + surgePull + (HOLE.tokT > 0 ? 0.25 : 0);
}

let tPrev = performance.now(), simT = 0, crank = 0;
/** 373 게임이 읽는 화면 자리(0~1) · 장력 */
const SCR = { reel: null, tip: null, float: null, tension: 0, slip: 0, reelSlip: 0, tipKg: 0, word: null, say: null };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FV = new THREE.Vector3(), AIM = new THREE.Vector3();
/** 383 물고기가 없을 때의 채비 — core 채비 흘림 물리(`createRigDrift` · `stepRigDrift`)의 마디 몸이다.
 *  · 원줄 · 찌 · 목줄 · 봉돌 · 미끼가 물 흐름(core `currentAt` — 해안선 · 구역 · 깊이별)과 바람에 흘러간다.
 *  · 장력 = 대 끝이 끌어서 물을 가르게 한 만큼 — 그냥 떠 흐르면 거의 0, 옆으로 쓸거나 감으면 수십 g, 멈추면 다시 가라앉으며 풀린다.
 *  · 베일이 열려 있으면 팽팽해지는 만큼 줄이 풀려 흘러가고(H = 뒷줄 견제로 멈춤), 감으면(좌클릭) 줄이 줄어 끌려온다. */
const RIG = { set: false, x: 0, z: 0, vx: 0, vz: 0, sd: 0, L: 25, slack: 0, Tn: 0, ux: 0, uz: 1, settle: 0, sx: 0, sz: 0 };
const RIG_DEPTH = 3.5;
/** 383 채비 — 유동찌(찌멈춤 3.5m — 봉돌이 줄을 끌어 편다) · 고정찌(찌 아래 3.5m 그대로) · 원투 봉돌(30g · 목줄 1m) */
const RIGK = {
  float: { kind: 'float', lineDiaMm: 0.235, leaderM: RIG_DEPTH, floatBuoyG: 3, floatMassG: 6, sinkerG: 2.8, baitG: 1, sliding: true },
  fixfloat: { kind: 'float', lineDiaMm: 0.235, leaderM: RIG_DEPTH, floatBuoyG: 3, floatMassG: 6, sinkerG: 2.8, baitG: 1, sliding: false },
  sinker: { kind: 'sinker', lineDiaMm: 0.33, leaderM: 1, sinkerG: 30, baitG: 3 },
};
/** 383 바다 고르기 → core 지역 조류 어림 */
const SEAS = { east: 'gangwon_sokcho', south: 'busan_gamcheon', west: 'taean_anheung', jeju: 'jeju_city' };
let RD = null;
/** 383 땅까지 거리(칸) — 바다 칸마다 가장 가까운 땅 · 구조물까지(40칸까지) */
const SHORE_D = (() => {
  const d = new Uint8Array(W * H).fill(255), qx = new Int32Array(W * H), qy = new Int32Array(W * H);
  let qh = 0, qt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (R[y][x] !== '~') { d[y * W + x] = 0; qx[qt] = x; qy[qt++] = y; }
  while (qh < qt) {
    const x = qx[qh], y = qy[qh++], v = d[y * W + x];
    if (v >= 40) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H || d[Y * W + X] <= v + 1) continue;
      d[Y * W + X] = v + 1; qx[qt] = X; qy[qt++] = Y;
    }
  }
  return d;
})();
const shoreD = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 255 : SHORE_D[y * W + x]);
/** 383 그 자리의 해안 — 땅까지(m) · 땅 쪽 방위(거리 기울기의 반대) */
function shoreAt(X, Z) {
  const x = Math.floor(X / TM + SP0.x), y = Math.floor(Z / TM + SP0.y), v = shoreD(x, y);
  if (v >= 40) return null;
  const gx = Math.min(60, shoreD(x + 1, y)) - Math.min(60, shoreD(x - 1, y)), gy = Math.min(60, shoreD(x, y + 1)) - Math.min(60, shoreD(x, y - 1));
  return { distM: Math.max(0, v - 0.5) * TM, toLandDeg: Math.atan2(-gx, gy) / D2R };
}
/** 383 시험장 바닥 깊이(m) — 구조물 앞은 금방 깊어지고 멀수록 천천히(게임은 그 자리 수심) */
const bedDepth = (X, Z) => { const GD = EXT.drift; if (GD?.bedAtDist) { const o = ORG.set ? ORG : cam0(); return Math.max(0.5, GD.bedAtDist(Math.hypot(X - o.x, Z - o.z))); } const s = shoreAt(X, Z), dm = s ? s.distM : 200; return Math.min(15, 2 + 8 * (1 - Math.exp(-dm / 12)) + dm * 0.03); };
/** 383 흐름 장 설정 — 게임은 예보 기울기 · 지역(EXT.flow), 시험장은 바다 · 물때 · 밀물/썰물 고르기 */
const FS = { flow01: 0.6, flooding: true, regionMaxMps: 0.15, floodBearingDeg: 0, windMps: 0, windToDeg: 0, shoreAt, bottomDepthAt: bedDepth };
function flowRefresh() {
  const g = EXT.drift?.flow ?? EXT.flow, wd = waterU.uWind.value;
  if (g) Object.assign(FS, g);
  else {
    const r = C4.regionTideFlowOf(SEAS[O.sea] ?? SEAS.east);
    FS.regionMaxMps = r.maxMps; FS.floodBearingDeg = r.floodBearingDeg;
    FS.flooding = O.flow !== 'ebb';
    FS.flow01 = O.flow === 'slack' ? 0.05 : ({ spring: 1, mid: 0.6, neap: 0.3 }[O.tideK] ?? 0.6);
  }
  // 시안판 바람 방향 — 보는 쪽 기준(뒷바람 · 앞바람 · 왼쪽 · 오른쪽에서 불어옴)
  if (DOM && O.windRel && O.windRel !== 'auto') {
    const from = camYaw() + ({ tail: 180, head: 0, left: -90, right: 90 }[O.windRel] ?? 0), bt = (from + 180) * D2R;
    wd.set(Math.sin(bt), -Math.cos(bt));
  }
  FS.windMps = windMs(); FS.windToDeg = Math.atan2(wd.x, -wd.y) / D2R;
}
const flowAt = (x, y, z) => C4.currentAt(FS, x, z, Math.max(0, surfAt(x, z) - y), simT);
const RDENV = {
  surfaceY: (x, z) => surfAt(x, z),
  bottomY: (x, z) => O.tide - bedDepth(x, z),
  current: flowAt,
  wind: { x: 0, y: 0, z: 0 },
};
const windMs = () => (typeof O.windMs === 'number' ? O.windMs : 2 + O.wave * 5 + (O.weather === 'rain' ? 3 : 0));
/** 채비 표 키 — 게임은 찌 · 봉돌만 넘기고(유동 · 고정은 spec.sliding) 시안판은 셋 중 하나 */
const rigKey = () => { const k = EXT.drift?.kind ?? EXT.rigKind ?? O.rigK; return k in RIGK ? k : 'float'; };
const rigKind = () => RIGK[rigKey()].kind;
function rigReset(tip) {
  const GD = EXT.drift, o = ORG.set ? ORG : cam0(), b = camYaw() + (GD ? 0 : IN.rodYaw * 0.3), dist = GD ? Math.max(2, GD.dist) : F.floatDist;
  RIG.x = o.x + Math.sin(b * D2R) * dist; RIG.z = o.z - Math.cos(b * D2R) * dist;
  RIG.vx = RIG.vz = 0; RIG.sd = 0; RIG.sx = RIG.x; RIG.sz = RIG.z; RIG.home = false;
  flowRefresh();
  RD = C4.createRigDrift({ ...RIGK[rigKey()], ...(GD?.spec ?? {}) }, tip, { x: RIG.x, y: surfAt(RIG.x, RIG.z), z: RIG.z }, RDENV, GD?.slackM ?? 2.5);   // 던진 뒤 줄은 물 위에 배가 져 2 ~ 3m 여유가 있다
  RD.kindKey = rigKey() + (GD?.spec?.sliding === false ? ':fix' : ''); RD.castId = GD?.castId; RD.yaw0 = camYaw();   // 게임 좌표(거리 · 옆)는 던진 쪽 기준 — 시선이 대를 따라 돌아도 그대로
  RIG.L = RD.lineOut;
  RIG.set = true;
}
/** 382 처박히는 순간의 장력 — 그때 줄에 걸려 있던 힘을 그대로 이어 간다 */
const wedgeT0 = () => Math.min(dragKg(), (F.st?.tension ?? 0) / 100 * spec().line);
/**
 * 382 박힌 줄의 장력 — 베일을 닫고 가만히 들고 있으면 늘어난 줄과 휜 대가 힘을 그대로 붙든다.
 * 감으면 오르고(드랙까지 — 넘치면 드랙이 줄을 조금 내준다) · 대를 세우면 오르고 숙이면 내린다(1°에 0.06kg) · 베일을 열면 풀린다.
 */
function holdT(o, reelIn, cap, dt) {
  const dEl = IN.rodEl - (o.elT ?? IN.rodEl); o.elT = IN.rodEl;
  if (F.bail) return 0.04;
  const t = (o.T ?? 0) + (reelIn ? dt * 2.2 : 0) + dEl * 0.06;
  return Math.min(cap, Math.max(0.12, t));
}
/** 시험장 여 바닥 — 게임 `TUNING.snag.dragHazardPerM` · `dragMinMps`와 같은 값 */
const SNAG_PER_M = 0.08, SNAG_MIN_MPS = 0.03;
function rigStep(dt, tip, reelIn) {
  // 처음 · 채비 종류가 바뀜 · 대 끝이 한 번에 5m 넘게 옮겨 감(자리 옮김) → 그 자리에서 다시 던진 셈
  const GD = EXT.drift;
  const need = !RIG.set || !RD || RD.kindKey !== rigKey() + (GD?.spec?.sliding === false ? ':fix' : '') || (GD ? RD.castId !== GD.castId : Math.hypot(RD.parts[0].x - tip.x, RD.parts[0].y - tip.y, RD.parts[0].z - tip.z) > 5);
  if (need) {
    // 대가 아직 서는 중(첫 프레임은 원점 · 그 뒤 잠깐 출렁임)이면 기다린다 — 그때 잰 줄 길이는 엉뚱하다
    const v = RIG.tipSeen ? Math.hypot(tip.x - RIG.tipSeen.x, tip.y - RIG.tipSeen.y, tip.z - RIG.tipSeen.z) / Math.max(dt, 1e-3) : Infinity;
    RIG.tipSeen = tip.clone();
    if (tip.lengthSq() < 1e-6 || v > 1.5) { RIG.set = false; return 0.012; }
    rigReset(tip);
  }
  RIG.tipSeen = null;
  flowRefresh();
  // 바람 — 돌풍(core `windGust`)으로 세기 · 방향이 몇 초마다 흔들린다 · 물 위에 뜬 줄이 흩날린다
  const wd = waterU.uWind.value, gust = C4.windGust(simT), Wm = windMs() * gust.k, tr = gust.turnDeg * D2R;
  RDENV.wind.x = (wd.x * Math.cos(tr) - wd.y * Math.sin(tr)) * Wm; RDENV.wind.z = (wd.x * Math.sin(tr) + wd.y * Math.cos(tr)) * Wm;
  RIG.windNow = Wm;
  const sk0 = RD.parts[RD.iSinker], px0 = sk0.x, pz0 = sk0.z;
  C4.stepRigDrift(RD, RDENV, dt, { tip, reelMps: reelIn ? O.reelSpd : 0, bailOpen: F.bail, holdLine: !!IN.hold });
  const P = RD.parts, sk = P[RD.iSinker], fl = RD.iFloat >= 0 ? P[RD.iFloat] : null;
  // 줄이 물에 드는 자리 — 찌 채비는 찌, 봉돌 채비는 원줄이 수면을 지나는 곳
  let ex = sk.x, ez = sk.z;
  if (fl) { ex = fl.x; ez = fl.z; }
  else for (let i = 1; i <= RD.nMain; i++) { const p = P[i], q = P[i - 1], s1 = surfAt(p.x, p.z); if (p.y < s1) { const s0 = surfAt(q.x, q.z), k = cl((q.y - s0) / Math.max(1e-4, (q.y - s0) - (p.y - s1)), 0, 1); ex = q.x + (p.x - q.x) * k; ez = q.z + (p.z - q.z) * k; break; } }
  RIG.vx = (ex - RIG.x) / Math.max(dt, 1e-3); RIG.vz = (ez - RIG.z) / Math.max(dt, 1e-3);
  RIG.x = ex; RIG.z = ez; RIG.sx = sk.x; RIG.sz = sk.z;
  const surf = surfAt(ex, ez);
  RIG.sd = Math.max(0, surf - sk.y);
  RIG.settle = fl ? cl((fl.y - sk.y) / RD.spec.leaderM, 0, 1) : (RD.settled ? 1 : cl(RIG.sd / Math.max(1, surf - RDENV.bottomY(sk.x, sk.z)), 0, 1));
  RIG.Tn = RD.tensionKg; RIG.slack = C4.rigSlackM(RD); RIG.L = RD.lineOut;
  const dx = tip.x - RIG.x, dz = tip.z - RIG.z, dh = Math.max(1e-3, Math.hypot(dx, dz));
  RIG.ux = dx / dh; RIG.uz = dz / dh;
  if (Math.hypot(tip.x - RIG.x, tip.z - RIG.z) < 4 || RD.lineOut < 4) { if (GD) RIG.home = true; else RIG.set = false; }   // 다 감았다 — 시험장은 다시 던진 셈 · 게임은 회수(게임이 정한다)
  // 시험장 「바닥: 여」 — 가라앉은 채비를 끌면 끌린 거리만큼 걸린다(게임 core snagDragChance와 같은 셈 · 1m당 0.08)
  if (O.floor === 'reef' && RIG.set && RIG.settle > 0.9 && !F.on && !F.rigSnag) {
    const dM = Math.hypot(sk.x - px0, sk.z - pz0);
    if (dM / Math.max(dt, 1e-3) >= SNAG_MIN_MPS && Math.random() < 1 - Math.exp(-SNAG_PER_M * dM)) {
      F.rigSnag = { x: RIG.x, z: RIG.z, T: 0 }; say('채비가 바닥에 걸렸다'); if (DOM) logRow('밑걸림 — 여 위를 끌다 걸림');
    }
  }
  if (F.snagReq && RIG.set && !F.on) { F.snagReq = false; F.rigSnag = { x: RIG.x, z: RIG.z, T: 0 }; say('채비가 바닥에 걸렸다'); if (DOM) logRow('밑걸림 — 시험 단추로 걸음'); }
  // 대 끝 — 줄 장력(바람이 줄 배를 당기는 몫 포함) + 대 몸통에 부는 바람(돌풍 · 1.3Hz 잔떨림 — 입질보다 작다)
  const rodWind = C4.windRodKg(Wm, ROD.L) * (0.75 + 0.25 * Math.sin(simT * 8.3) * Math.sin(simT * 2.9 + 1.1));
  return 0.012 + RD.tensionKg + rodWind;
}

/** 383 흐름 보이기 — 시험장은 화살표(채비 둘레 7 × 7 · 6m), 게임은 흐름 따라 흘러가는 옅은 물결 줄 · 둘 다 조목 위 흰 거품 줄 */
let flowViz = null, seamViz = null, flowOutT = 0;
function vizLines(color, opacity, n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  m.frustumCulled = false; scene.add(m);
  return m;
}
function drawFlowViz() {
  const game = !DOM && !!EXT.flowVis;
  const on = ((DOM && O.flowViz) || game) && !HOLE.ready && RIG.set;
  if (flowViz) flowViz.visible = on;
  if (seamViz) seamViz.visible = on;
  if (DOM && simT > flowOutT) {
    flowOutT = simT + 0.25;
    const el = $('fp3dFlowOut');
    if (el && RIG.set && RD) {
      const sk = RD.parts[RD.iSinker], top = flowAt(RIG.x, surfAt(RIG.x, RIG.z) - 0.2, RIG.z), bot = flowAt(sk.x, sk.y, sk.z);
      el.textContent = `물 흐름 ${Math.hypot(top.x, top.z).toFixed(2)} m/s (봉돌 자리 ${Math.hypot(bot.x, bot.z).toFixed(2)}) · 바람 ${(RIG.windNow ?? 0).toFixed(1)} m/s · 장력 ${Math.round(RIG.Tn * 1000)} g · 줄 ${RIG.L.toFixed(1)} m · 처짐 ${Math.max(0, RIG.slack).toFixed(2)} m${RD.spec.kind === 'float' ? ` · 찌 밑 ${RD.slideLen.toFixed(1)} m` : ''}${IN.hold && F.bail ? ' · 뒷줄 잡음' : ''}`;
    }
  }
  if (!on) return;
  const N = game ? 11 : 7, SP = game ? 4 : 6, half = (N - 1) / 2;
  if (!flowViz) { flowViz = game ? vizLines(0xe6f4f8, 0.22, N * N * 2) : vizLines(0xcdf3ff, 0.75, N * N * 6); seamViz = vizLines(0xffffff, 0.8, N * N * 2); }
  const a = flowViz.geometry.attributes.position.array, sa = seamViz.geometry.attributes.position.array;
  const cx = Math.round(RIG.x / SP) * SP, cz = Math.round(RIG.z / SP) * SP;
  let k = 0, q = 0;
  const put = (x, y, z) => { a[k++] = x; a[k++] = y; a[k++] = z; };
  const sput = (x, y, z) => { sa[q++] = x; sa[q++] = y; sa[q++] = z; };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x0 = cx + (i - half) * SP, z0 = cz + (j - half) * SP;
    const wet = ch(Math.floor(x0 / TM + SP0.x), Math.floor(z0 / TM + SP0.y)) === '~';
    const c = wet ? flowAt(x0, surfAt(x0, z0) - 0.36, z0) : { x: 0, z: 0 }, sp = Math.hypot(c.x, c.z);
    const ux = sp > 1e-4 ? c.x / sp : 0, uz = sp > 1e-4 ? c.z / sp : 0;
    // 게임 — 물결 줄은 흐름 빠르기로 흘러간다(칸 안에서 돌아 나옴 · 칸마다 다른 출발)
    const cell = (((Math.round(x0 / SP) * 73856093) ^ (Math.round(z0 / SP) * 19349663)) >>> 0) % 997 / 997;   // 칸마다 다른 출발(칸 번호 — 둘레가 옮겨 가도 같은 칸은 같은 값)
    const ph = game ? (((simT * sp) + cell * SP) % SP) - SP / 2 : 0;
    const x = x0 + ux * ph, z = z0 + uz * ph, y = surfAt(x, z) + 0.05;
    const seam = wet ? C4.seamAt(FS, x0, z0) : 0;
    if (seam > 0.3 && sp > 0.02) { const L = 0.8 + seam * 1.4; sput(x - ux * L / 2, y + 0.01, z - uz * L / 2); sput(x + ux * L / 2, y + 0.01, z + uz * L / 2); }
    else { sput(x, y, z); sput(x, y, z); }
    if (game) {
      const L = Math.min(2.2, sp * 6);
      if (!wet || L < 0.15) { put(x, y, z); put(x, y, z); continue; }
      put(x - ux * L / 2, y, z - uz * L / 2); put(x + ux * L / 2, y, z + uz * L / 2);
      continue;
    }
    const len = Math.min(4, sp * 14);
    if (!wet || len < 0.08) { for (let r = 0; r < 6; r++) put(x, y, z); continue; }
    const hx = x + ux * len / 2, hz = z + uz * len / 2, hl = Math.min(0.6, len * 0.35);
    put(x - ux * len / 2, y, z - uz * len / 2); put(hx, y, hz);
    put(hx, y, hz); put(hx - (ux - uz * 0.6) * hl, y, hz - (uz + ux * 0.6) * hl);
    put(hx, y, hz); put(hx - (ux + uz * 0.6) * hl, y, hz - (uz - ux * 0.6) * hl);
  }
  flowViz.geometry.attributes.position.needsUpdate = true;
  seamViz.geometry.attributes.position.needsUpdate = true;
}
/** 383 게임이 읽는 채비 — 바라보는 쪽 거리 · 오른쪽 옆(m) · 미끼 깊이 · 장력 · 미끼가 물보다 빨리 움직이는 정도 · 조목 · 땅까지 */
function rdOut() {
  if (!RD || !RIG.set) return null;
  const o = ORG.set ? ORG : cam0(), b = (RD.yaw0 ?? camYaw()) * D2R, fx = Math.sin(b), fz = -Math.cos(b), rx = Math.cos(b), rz = Math.sin(b);
  const P = RD.parts, bt = P[RD.iBait], ex = RIG.x - o.x, ez = RIG.z - o.z, bx = bt.x - o.x, bz = bt.z - o.z;
  const c = flowAt(bt.x, bt.y, bt.z), sh = shoreAt(RIG.x, RIG.z);
  return {
    dist: ex * fx + ez * fz, lat: ex * rx + ez * rz, baitLat: bx * rx + bz * rz,
    baitDepth: Math.max(0, surfAt(bt.x, bt.z) - bt.y), settled: !!RD.settled, tensionKg: RD.tensionKg, slipMps: RD.baitSlipMps,
    lineOut: RD.lineOut, home: !!RIG.home, seam: C4.seamAt(FS, RIG.x, RIG.z), shoreM: sh ? sh.distM : 999, speedMps: Math.hypot(c.x, c.z),
  };
}
/** 383 게임 좌표(바라보는 쪽 거리 · 오른쪽 옆 · 깊이)의 물 흐름 → 옆(x) · 앞(d) m/s — 밑밥 · 미끼 동조 */
function flowLocal(dist, lat, depth) {
  const o = ORG.set ? ORG : cam0(), b = (RD?.yaw0 ?? camYaw()) * D2R, fx = Math.sin(b), fz = -Math.cos(b), rx = Math.cos(b), rz = Math.sin(b);
  const X = o.x + fx * dist + rx * lat, Z = o.z + fz * dist + rz * lat;
  const c = C4.currentAt(FS, X, Z, Math.max(0, depth), simT);
  return { x: c.x * rx + c.z * rz, d: c.x * fx + c.z * fz };
}
/** 383 흘림 물리 채비를 그대로 그리는가(시험장 · 게임이 채비를 넘기지 않을 때) */
const rdFree = () => !!(RD && RIG.set && !EXT.rig && !F.on && !F.rigSnag && !HOLE.ready && !(F.endT > 0) && LAND.mode !== 'hold');
/** 383 물 위 원줄 — 대 끝(이 프레임) → 마디들 → 물에 든 자리(33점으로 고르게) */
function rdMainPts(tip, E, out) {
  const P = RD.parts, pts = [tip];
  for (let i = 1; i <= RD.nMain; i++) {
    const p = P[i], s1 = surfAt(p.x, p.z);
    if (RD.iFloat < 0 && p.y < s1) break;   // 봉돌 채비 — 물에 든 뒤는 물속 줄로
    if (i === RD.nMain && RD.iFloat >= 0) break;
    pts.push(V(p.x, Math.max(p.y, s1 + 0.015), p.z));
  }
  pts.push(E);
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = acc[acc.length - 1] || 1;
  for (let k = 0, j = 1; k <= 32; k++) {
    const d = L * k / 32;
    while (j < pts.length - 1 && acc[j] < d) j++;
    const t = cl((d - acc[j - 1]) / Math.max(1e-6, acc[j] - acc[j - 1]), 0, 1);
    out.push(pts[j - 1].clone().lerp(pts[j], t));
  }
}
/** 383 물속 줄 — 물에 든 자리부터 미끼까지(비쳐 보이게 수면으로 투영) */
function rdUnderPts(E, sY) {
  const P = RD.parts, out = [projectUW(E.clone().add(V(0, -0.02, 0)), sY)];
  let i0 = RD.iFloat >= 0 ? RD.iFloat + 1 : 1;
  if (RD.iFloat < 0) while (i0 <= RD.nMain && P[i0].y >= surfAt(P[i0].x, P[i0].z)) i0++;
  for (let i = i0; i < P.length; i++) out.push(projectUW(V(P[i].x, Math.min(P[i].y, sY - 0.02), P[i].z), sY));
  return out;
}
/** 373 게임이 채비 자리를 쥔다 — 바라보는 쪽으로 거리 · 오른쪽으로 옆 m(게임 1인칭의 distM · floatX) */
function rigFromGame(tip) {
  const g = EXT.rig, o = ORG.set ? ORG : cam0(), b = camYaw() * D2R;
  const fx = Math.sin(b), fz = -Math.cos(b), rx = Math.cos(b), rz = Math.sin(b);
  RIG.x = o.x + fx * g.dist + rx * (g.lat ?? 0); RIG.z = o.z + fz * g.dist + rz * (g.lat ?? 0);
  RIG.set = true; RIG.vx = RIG.vz = 0; RIG.settle = g.settle ?? 1; RIG.Tn = g.Tn ?? 0;
  RIG.sx = RIG.x; RIG.sz = RIG.z;
  const dx = tip.x - RIG.x, dz = tip.z - RIG.z, dh = Math.max(1e-3, Math.hypot(dx, dz));
  RIG.ux = dx / dh; RIG.uz = dz / dh; RIG.L = dh + 2; RIG.slack = 1;
  return 0.025 + RIG.Tn;
}

// ── 372(5) 랜딩 — 뜰채 · 턱 잡기 · 들어뽑기 · 잡은 고기 들어 보이기 ──
/** 뜰채 — 자루 길이 · 마디 수 · 테 반지름. 손잡이 마디(0.9m)는 늘 나와 있고, 나머지는 가는 끝 마디부터 필요한 길이만큼만 뽑는다(마지막 마디는 덜 뽑힐 수 있다) */
const NETS = { '45': { ko: '4.5m', L: 4.5, n: 5, R: 0.25 }, '54': { ko: '5.4m', L: 5.4, n: 6, R: 0.275 }, '60': { ko: '6.0m', L: 6.0, n: 7, R: 0.3 }, '70': { ko: '7.0m', L: 7.0, n: 8, R: 0.3 }, '80': { ko: '8.0m', L: 8.0, n: 9, R: 0.3 } };
const NET_BASE = 0.9;
/** 384 담근 테 — 자리 잡은 테는 물속에서 천천히 조금만 옮긴다(고기는 대로 끌어들인다) · 담근 깊이(평균 수면 아래 m — 수면에 뜬 고기 밑) */
const NET_DIPPED_MOVE = 0.3, NET_DIP_DEPTH = 0.6;
/** 373 C 들 수 있는 무게 × 펴진 길이(kg·m) — 게임이 넣은 뜰채 등급(보급 16 · 중급 22 · 고급 30) */
const netMoment = () => EXT.netSpec?.moment ?? 22;   // 들 수 있는 무게 × 펴진 길이(kg·m) — 넘으면 자루가 휘어 못 든다 → 물 위로 끌어당겨 짧게 한 뒤 든다
const netSpec = () => EXT.netSpec ?? NETS[O.net] ?? NETS['54'];   // 373 C 게임 아이템 제원(자루 · 마디 · 테 반지름)
const netMeshK = () => EXT.netSpec?.mesh ?? O.netMesh;
const LAND = { mode: null, phase: '', ext: NET_BASE, tx: 0, tz: 0, dip: 0, dipOn: false, u: new THREE.Vector3(1, 0, 0), fishIn: false, fishMouth: new THREE.Vector3(), hand: 'L', t: 0, kind: '', tuck: 0, camY: 0, camP: 0, camF: 0, reachOK: true, prevC: null, vel: new THREE.Vector3(), clicks: 0, bagD: 0.45, poleSnapT: 0 };
const NK = new Set();   // 뜰채 테를 옮기는 키(WASD — 인형 뽑기처럼)
const net = {};
/** 384(2) 수면 고리는 하나뿐인 안내 — 물속 고기 그림(수면 바로 위 판에 그려진다)에 가리지 않게 맨 앞에 그린다 */
function ringOnTop(l) { l.material.depthTest = false; l.renderOrder = 20; }
function buildNet() {
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  net.secs = [];
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), lam(i === 0 ? 0x24272b : i % 2 ? 0x59606a : 0x4c535c)); m.visible = false; m.frustumCulled = false; scene.add(m); net.secs.push(m); }
  const seg = (c) => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: c })); l.frustumCulled = false; l.visible = false; scene.add(l); return l; };
  net.hoopA = seg(0xd2d6da); net.hoopU = seg(0xffffff);   // 테 — 물 위 · 물속(384 — 깊이만큼 물빛에 섞는 꼭짓점 색)
  net.meshA = seg(0x2a3034); net.meshU = seg(0xffffff);   // 그물 — 물 위 · 물속
  net.hoopU.material.vertexColors = true; net.meshU.material.vertexColors = true;
  net.handle = seg(0x202326);   // 자루 줄 — 가는 끝 마디가 1px보다 가늘어져도 보이게
  net.ring = seg(0xc8d0d6);   // 384 수면 위 테 고리 — 뜰 수 있으면 초록 · 가장자리 노랑 · 아니면 회색
  ringOnTop(net.ring);
  net.foam = seg(0xe8f4f6);   // 384 수면 자국 — 자루 · 테가 수면을 뚫는 자리
}
buildNet();
/** 372(6) 갸프 — 손 갸프 1.5m · 3m · 5m(늘이는 자루) · 들 수 있는 무게 × 길이 60kg·m · 갈고리 반지름 6cm */
const GAFFS = { '15': { ko: '1.5m', L: 1.5, n: 2 }, '30': { ko: '3m', L: 3.0, n: 3 }, '50': { ko: '5m', L: 5.0, n: 4 } };
const GAFF_BASE = 0.75;
const gaffMoment = () => EXT.gaffSpec?.moment ?? 60;
const gaffSpec = () => EXT.gaffSpec ?? GAFFS[O.gaff] ?? GAFFS['30'];
const gaff = {};
(function buildGaff() {
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  gaff.secs = [];
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), lam(i === 0 ? 0x2a2017 : 0x6b6f75)); m.visible = false; m.frustumCulled = false; scene.add(m); gaff.secs.push(m); }
  gaff.hookA = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xe4e8ea })); gaff.hookA.frustumCulled = false; gaff.hookA.visible = false; scene.add(gaff.hookA);
  gaff.hookU = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true })); gaff.hookU.frustumCulled = false; gaff.hookU.visible = false; scene.add(gaff.hookU);   // 384(2) 물속 — 깊이만큼 물빛
  const seg = (c, vc) => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: c, vertexColors: !!vc })); l.frustumCulled = false; l.visible = false; scene.add(l); return l; };
  gaff.poleU = seg(0xffffff, true);   // 384(2) 물에 든 자루 끝 — 비쳐 보이는 자리 · 깊이 색
  gaff.ring = seg(0xc8d0d6);   // 384(2) 갈고리 바로 위 수면 고리 — 아가미 뒤면 초록 · 몸통 · 꼬리면 노랑 · 아니면 회색
  ringOnTop(gaff.ring);
  gaff.foam = seg(0xe8f4f6);   // 384(2) 자루가 수면을 뚫는 자리의 물결
})();
function hideGaff() { gaff.secs.forEach((m) => { m.visible = false; }); [gaff.hookA, gaff.hookU, gaff.poleU, gaff.ring, gaff.foam].forEach((l) => { l.visible = false; }); }
/** 384(2) 담근 갸프 — 갈고리를 물에 담가 고기 밑에 두고(평균 수면 아래 m) · 물속에선 천천히 조금만 옮긴다 */
const GAFF_DIP_DEPTH = 0.35;
/** 384(2) 갸프 보정(사용자 지시 「찍는 게 잘 맞지 않아」) — 가는 자루라 물속에서도 뜰채보다 빨리 옮긴다(0.7배) · 찍기는 밑에서 손 쪽으로 쓸어 당기는 길(m) · 꺼낼 수 있는 지침 */
const GAFF_DIPPED_MOVE = 0.7, GAFF_SWEEP = 0.2, GAFF_MIN_SUBDUE = 75;
/** 그물 재질 — 고무: 바늘이 잘 안 엉키지만 무거워 물에서 느림 · 나일론: 가볍고 빠르지만 바늘(특히 세발 · 에기)이 엉켜 빼는 데 시간이 든다 */
const MESHES = { rubber: { ko: '고무 그물', move: 1.4, tangle: 0.08, col: 0x161a1c, colU: 0x0d1a1e }, nylon: { ko: '나일론 그물', move: 1.9, tangle: 1, col: 0x3a4236, colU: 0x1b2b26 } };
/** 바늘 모양별 엉킴 — 외바늘 · 세발(지그 · 펜슬) · 에기(가시 우산) */
const TANGLE = { porgy: 0.25, flatfish: 0.3, yellowtail: 0.6, tuna: 0.6, squid: 0.75, cuttle: 0.75, octopus: 0.7 };
const fishLen = () => spec().lenM * (F.lenK ?? 1);
/** 선분 하나를 물 위 / 물속(비쳐 보이는 자리)으로 나눠 담는다 */
function pushSeg(a, b, A, U) {
  const sa = surfAt(a.x, a.z), sb = surfAt(b.x, b.z), under = (a.y + b.y) / 2 < (sa + sb) / 2;
  const pa = a.y < sa ? projectUW(a, sa) : a, pb = b.y < sb ? projectUW(b, sb) : b;
  (under ? U : A).push(pa, pb);
  if (under) (U.dep ??= []).push(Math.max(0, sa - a.y), Math.max(0, sb - b.y));   // 384 물속 깊이(꼭짓점 색)
}
/** 384 물속 선 꼭짓점 색 — 수면 가까이는 제 색, 깊을수록 물빛에 섞인다(고기 몸 그림과 같은 물빛) */
const UW_FADE_M = 0.9;
function uwColors(l, pts, baseHex) {
  const b = new THREE.Color(baseHex), w = fishMat.uniforms.uWater.value, dep = pts.dep ?? [], col = new Float32Array(pts.length * 3);
  for (let i = 0; i < pts.length; i++) {
    const k = cl((dep[i] ?? 0) / UW_FADE_M, 0, 1), m = 0.15 + 0.7 * k;
    col[i * 3] = b.r * (1 - m) + w.r * 0.55 * m; col[i * 3 + 1] = b.g * (1 - m) + w.g * 0.55 * m; col[i * 3 + 2] = b.b * (1 - m) + w.b * 0.55 * m;
  }
  l.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
}
/** 뜰채 그리기 — H(손잡이 끝) · 펴진 길이 · 테 가운데 C · 그물 깊이 · 그물 끌림 */
function drawNet(H, C, ext, u, tilt, bagD, trail) {
  const N = netSpec(), up = new THREE.Vector3(0, 1, 0), w = up.clone().cross(u).normalize();
  const tip = C.clone().addScaledVector(u, -N.R * Math.cos(tilt)).addScaledVector(up, N.R * Math.sin(tilt));
  const d = tip.clone().sub(H), L = Math.max(0.01, d.length()); d.normalize();
  const droop = Math.min(0.35, 0.012 * ext * ext * (1 + (LAND.fishIn ? F.kg * 0.25 : 0)));
  const along = (t) => H.clone().addScaledVector(d, L * t).add(new THREE.Vector3(0, -droop * t * (1 - t) * 4, 0));
  // 마디 — 손잡이 마디 + 가는 끝부터 뽑힌 만큼
  const segL = (N.L - NET_BASE) / (N.n - 1), lens = [Math.min(ext, NET_BASE)]; let e = Math.max(0, ext - NET_BASE);
  const outs = new Array(N.n - 1).fill(0);
  for (let m = N.n - 2; m >= 0; m--) { const a = Math.min(e, segL); outs[m] = a; e -= a; }
  lens.push(...outs);
  const tot = lens.reduce((a, b) => a + b, 0) || 1; let acc = 0;
  const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  net.secs.forEach((m, i) => {
    if (i >= lens.length || lens[i] < 0.005) { m.visible = false; return; }
    const a = along(acc / tot), b = along((acc + lens[i]) / tot); acc += lens[i];
    const dd = b.clone().sub(a), r = lerp(0.016, 0.0065, i / Math.max(1, N.n - 1));
    m.visible = true; m.position.copy(a).addScaledVector(dd, 0.5); m.quaternion.copy(q.setFromUnitVectors(Y, dd.clone().normalize())); m.scale.set(r, dd.length(), r);
  });
  // 테 — 기울기(물 밖에선 손잡이 쪽이 들림 · 담그면 수평) · 두 겹으로 굵게
  const ring = (rr, dy) => Array.from({ length: 33 }, (_, k) => { const th = (k / 32) * Math.PI * 2; return C.clone().addScaledVector(u, Math.cos(th) * rr * Math.cos(tilt)).addScaledVector(up, -Math.cos(th) * rr * Math.sin(tilt) + dy).addScaledVector(w, Math.sin(th) * rr); });
  const HA = [], HU = [], MA = [], MU = [];
  for (const r0 of [ring(N.R, 0), ring(N.R * 0.985, 0.008)]) for (let k = 0; k < 32; k++) pushSeg(r0[k], r0[k + 1], HA, HU);
  pushSeg(tip, ring(N.R, 0)[16], HA, HU);   // 테 이음쇠
  // 그물 — 테에서 아래로 처진 주머니(물속에선 움직임 반대로 끌리고, 고기가 들면 깊어짐)
  const rim = ring(N.R * 0.99, -0.004), rings = [];
  for (let i = 1; i <= 4; i++) { const f = i / 4, cc = C.clone().addScaledVector(up, -bagD * f).addScaledVector(trail, f * f), rr = N.R * (1 - 0.72 * f); rings.push(Array.from({ length: 13 }, (_, k) => { const th = (k / 12) * Math.PI * 2; return cc.clone().addScaledVector(u, Math.cos(th) * rr).addScaledVector(w, Math.sin(th) * rr); })); }
  const bottom = C.clone().addScaledVector(up, -bagD * 1.06).addScaledVector(trail, 1);
  for (let k = 0; k < 12; k++) { const r0 = rim[Math.round(k * 32 / 12)]; let prev = r0; for (const rg of rings) { pushSeg(prev, rg[k], MA, MU); prev = rg[k]; } pushSeg(prev, bottom, MA, MU); }
  for (const rg of rings) for (let k = 0; k < 12; k++) pushSeg(rg[k], rg[k + 1], MA, MU);
  const set = (l, pts) => { l.visible = pts.length > 0; if (pts.length) l.geometry.setFromPoints(pts); };
  const M = MESHES[netMeshK()] ?? MESHES.rubber; net.meshA.material.color.setHex(M.col);
  { const hp = []; for (let k = 0; k < 12; k++) hp.push(along(k / 12), along((k + 1) / 12)); set(net.handle, hp); }
  set(net.hoopA, HA); set(net.hoopU, HU); set(net.meshA, MA); set(net.meshU, MU);
  if (HU.length) uwColors(net.hoopU, HU, 0xd8eef2);
  if (MU.length) uwColors(net.meshU, MU, M.colU === MESHES.rubber.colU ? 0x2e4a52 : 0x3c5a4c);
  // 384 수면 자국 — 자루가 물에 드는 자리의 물결 고리 · 테가 수면을 가르는 자리의 흰 토막
  const FO = [];
  let prevA = along(0);
  for (let k = 1; k <= 24; k++) {
    const a = along(k / 24), sa = surfAt(prevA.x, prevA.z), sb = surfAt(a.x, a.z);
    if (prevA.y >= sa && a.y < sb) { entryRipple(FO, prevA.clone().lerp(a, (prevA.y - sa) / Math.max(1e-6, (prevA.y - sa) - (a.y - sb)))); break; }
    prevA = a;
  }
  { const r0 = ring(N.R, 0); for (let k = 0; k < 32; k++) { const a = r0[k], b = r0[k + 1], sa = surfAt(a.x, a.z), sb = surfAt(b.x, b.z); if ((a.y - sa) * (b.y - sb) < 0) { const f = (a.y - sa) / ((a.y - sa) - (b.y - sb)), q = a.clone().lerp(b, f), y = surfAt(q.x, q.z) + 0.012; FO.push(V(q.x - w.x * 0.05 - u.x * 0.02, y, q.z - w.z * 0.05 - u.z * 0.02), V(q.x + w.x * 0.05 + u.x * 0.02, y, q.z + w.z * 0.05 + u.z * 0.02)); } } }
  set(net.foam, FO);
  return tip;
}
/** 384 자루가 물에 드는 자리의 물결 고리 둘(번갈아 퍼짐) — 뜰채 · 갸프 공용 */
function entryRipple(FO, q) {
  for (const ph of [0, 0.5]) {
    const rr = 0.05 + 0.09 * ((simT * 0.9 + ph) % 1);
    for (let j = 0; j < 10; j++) { const t0 = (j / 10) * Math.PI * 2, t1 = ((j + 1) / 10) * Math.PI * 2; FO.push(V(q.x + Math.cos(t0) * rr, surfAt(q.x, q.z) + 0.012, q.z + Math.sin(t0) * rr), V(q.x + Math.cos(t1) * rr, surfAt(q.x, q.z) + 0.012, q.z + Math.sin(t1) * rr)); }
  }
}
/** 384 수면 위 테 고리 — 테 바로 위 수면(실제 자리 · 너울 따라 오르내림) · 색 = 지금 뜨면 되는가 */
const SCOOP_COL = { ok: 0x4af2a1, edge: 0xf0c830, none: 0xc8d0d6 };
function drawScoopRing(C, R, state, line = net.ring) {
  const pts = [];
  for (const rr of [R, R * 0.95]) for (let k = 0; k < 40; k++) {
    const t0 = (k / 40) * Math.PI * 2, t1 = ((k + 1) / 40) * Math.PI * 2;
    const x0 = C.x + Math.cos(t0) * rr, z0 = C.z + Math.sin(t0) * rr, x1 = C.x + Math.cos(t1) * rr, z1 = C.z + Math.sin(t1) * rr;
    pts.push(V(x0, surfAt(x0, z0) + 0.015, z0), V(x1, surfAt(x1, z1) + 0.015, z1));
  }
  line.material.color.setHex(SCOOP_COL[state] ?? SCOOP_COL.none);
  line.geometry.setFromPoints(pts); line.visible = true;
}
function hideNet() { net.secs.forEach((m) => { m.visible = false; }); [net.hoopA, net.hoopU, net.meshA, net.meshU, net.handle, net.ring, net.foam].forEach((l) => { l.visible = false; }); }
/** [N] 뜰채 — 꺼내면 대는 한 손(감기 못 함) · 다시 누르면 접어 넣는다 */
function netToggle() {
  if (HOLE.ready && !LAND.mode) { say('틈에는 뜰채가 들어가지 않는다'); return; }
  if (LAND.mode === 'net' && LAND.phase === 'out') { LAND.phase = 'stow'; return; }
  if (!F.on || LAND.mode) return;
  if (F.kg > (EXT.netSpec?.ratedKg ?? 3.2) * 2.5 && !spec().ceph) { say('이 고기는 뜰채에 안 들어간다 — [K] 갸프로', 'bad'); return; }
  const m = F.entry ?? EYE;
  Object.assign(LAND, { mode: 'net', phase: 'out', ext: NET_BASE, tx: m.x, tz: m.z, dip: 0, dipOn: false, fishIn: false, t: 0, prevC: null, clicks: 0, bagD: 0.45, untangled: false, poleSnapT: 0 });
  sfx('detent', 0.3);
}
/** 고기 가운데(입에서 몸 길이 반만큼 뒤) */
function fishCenter(mouth) { return mouth.clone().addScaledVector(F.fwd, -fishLen() * 0.5); }
/** 384 지금 뜨면 되는가 — 고기 앞 절반(입에서 몸길이 1/4 뒤)이 테 위 · 고기가 테보다 위(밑에서 받쳐 올림) · 머리가 테 안쪽
 *  ok = 뜨면 된다 · edge = 가장자리(한 뼘 더 끌어들이면) · none = 테 위에 없다. 수면 고리 · [Space]가 같은 값을 쓴다 */
function scoopState(C, mouth) {
  const N = netSpec(), L = fishLen(), front = mouth.clone().addScaledVector(F.fwd, -L * 0.25), fc = fishCenter(mouth);
  const dF = Math.hypot(front.x - C.x, front.z - C.z), above = fc.y - C.y;
  const headFirst = F.fwd.dot(new THREE.Vector3(C.x - mouth.x, 0, C.z - mouth.z).normalize()) < 0.2;   // 머리가 테 안쪽(손 쪽)을 향함
  const state = dF < N.R * 0.9 && above > -0.05 ? 'ok' : dF < N.R * 1.7 && above > -0.4 ? 'edge' : 'none';
  return { state, dF, above, headFirst, fc };
}
/** [Space] 담근 테로 뜨기 — 고기 앞 절반이 테 위에 오고 머리부터 들어오면 성공 · 퍼덕이면 테에 부딪혀 달아난다 */
function tryScoop(C, mouth) {
  const N = netSpec();
  if (fishLen() > N.R * 2 * 2.1) { say('테보다 너무 크다 — 들어가지 않는다', 'bad'); return; }
  // 너울 박자 — 테는 손에 든 높이에 있고 물(과 고기)은 오르내린다. 물이 내려앉는 순간엔 고기가 테로 내려온다
  const sc = scoopState(C, mouth), fc = sc.fc;
  const s0 = surfAt(fc.x, fc.z), s1 = waveAtJS(fc.x, fc.z, simT + 0.12) + O.tide, falling = s1 < s0 - 0.004, rising = s1 > s0 + 0.004;
  if (sc.state !== 'ok') { say(sc.state === 'edge' ? '테 가장자리에 걸쳤다 — 조금 더 끌어들이자' : '고기가 테 위에 없다'); if (sc.state === 'edge') { F.kickT = 0.3; } return; }
  const headFirst = sc.headFirst;
  const thrash = (F.st?.pattern ?? 'none') !== 'none' || F.kickT > 0;
  const p = (headFirst ? 0.95 : 0.65) * (thrash ? 0.45 : 1) * (falling ? 1.1 : rising ? 0.85 : 1);
  if (Math.random() < p) {
    // 373 C 찢어진 그물 — 떠도 구멍으로 빠져나간다
    if (EXT.netSpec?.torn && Math.random() < (EXT.netSpec.slipP ?? 0.35)) { F.kickT = 0.35; sfx('splashOut', 0.5, 0, 3); say('구멍으로 빠졌다 — 찢어진 그물', 'bad'); return; }
    LAND.fishIn = true; LAND.phase = 'lift'; LAND.t = 0; sfx('splashOut', 0.6, 0, 3);
    // 373 C 이빨 고기가 그물을 찢는다(이번 고기는 담긴다) · 테 한계를 넘는 무게면 들어 올리다 자루 마디가 부러진다
    if (EXT.netSpec && !EXT.netSpec.torn && Math.random() < (EXT.netSpec.tearP ?? 0)) { EXT.netSpec.torn = true; env.on?.('gear', { k: 'net_torn' }); say('그물이 찢어졌다', 'bad'); }
    if (EXT.netSpec && Math.random() < (EXT.netSpec.breakP ?? 0)) LAND.poleSnapT = 0.35 + Math.random() * 0.4;
  }
  else { F.kickT = 0.35; sfx('splashOut', 0.5, 0, 3); say('테에 부딪혀 놀라 달아났다', 'bad'); if (Math.random() < 0.12 * (HPOS[F.hpos]?.mf ?? 1)) endFight('hook_off'); }
}
/** 들어뽑기 — 뜰채 · 손 없이 감아 들어 올림. 물 밖 무게 + 퍼덕임이 가장 약한 곳을 넘으면 끊어지고, 입술 바늘이면 빠지기 쉽다 */
function liftOut() {
  const s = spec();
  if (F.kg > 6 && !s.ceph) { say('너무 커서 들 수 없다 — [K] 갸프로 찍자', 'bad'); return; }
  const need = F.kg * 1.6 + 0.2;
  if (need > weakParts().weak.kg) { endFight('lift_break'); return; }
  if ((F.hpos === 'lip' || F.hpos === 'tentacle' || F.hpos === 'arm1') && F.kg > 0.4 && Math.random() < 0.35) { endFight('lift_off'); return; }
  startHold(null);
}
/** [G] 턱 잡기 — 발판이 물에 가까울 때만(쪼그려 손이 닿는 1m 안) · 고기 쪽 손으로 아래턱을 잡는다 */
function tryGrip() {
  if (!F.on || LAND.mode) return;
  const s = spec();
  if (s.ceph) { say('두족류는 턱이 없다 — 뜰채로 뜨자'); return; }
  if (F.kg > 6) { say('한 손으로 잡기엔 너무 크다'); return; }
  const footY = P.foot ? P.foot.top.y : ORG.y - 1.62, m = LAND.mouthNow ?? F.entry ?? EYE, surf = surfAt(m.x, m.z);   // 고기 입 자리로 잰다
  if (footY - surf > 1.0) { say('손이 물까지 닿지 않는다 — 뜰채를 쓰자', 'bad'); return; }
  if (Math.hypot(m.x - ORG.x, m.z - ORG.z) > 1.8) { say('아직 멀다 — 발 앞까지 끌어오자'); return; }
  if ((F.st?.subdue ?? 0) < 45) { say('아직 힘이 남았다 — 더 지치게 하자'); return; }
  const v = m.clone().project(camera);
  Object.assign(LAND, { mode: 'grip', phase: 'reach', t: 0, hand: v.x < 0 ? 'L' : 'R' });
}
/** [K] 갸프 — 큰 고기용. 대는 한 손, 다른 손으로 자루를 뻗어 W A S D로 갈고리를 고기 위에 두고 [Space]로 찍는다.
 *  아가미 · 머리 쪽(입에서 몸 길이 28% 안)을 찍어야 살이 안 상한다 · 몸통은 살이 상해 값이 깎이고 · 꼬리 쪽은 갈고리가 빠지기 쉽다 · 빗나가면 고기가 놀라 달린다 */
function gaffToggle() {
  if (LAND.mode === 'gaff' && LAND.phase === 'out') { LAND.phase = 'stow'; return; }
  if (!F.on || LAND.mode) return;
  if ((F.st?.subdue ?? 0) < GAFF_MIN_SUBDUE) { say('아직 힘이 남았다 — 더 지치게 하자'); return; }   // 384(2) 담근 동안은 감지 못한다 — 힘이 남은 고기는 줄을 끌고 달아난다
  const m = LAND.mouthNow ?? F.entry ?? EYE;
  Object.assign(LAND, { mode: 'gaff', phase: 'out', ext: GAFF_BASE, tx: m.x, tz: m.z, t: 0, strikeT: 0, fishIn: false, gaffS: 0, clicks: 0, dip: 0, dipOn: false, gaffAim: null });
  sfx('detent', 0.3);
}
function gaffStrike() {
  if (LAND.mode !== 'gaff' || LAND.phase !== 'out' || !LAND.mouthNow || !LAND.G) return;
  LAND.phase = 'strike'; LAND.strikeT = 0; LAND.judged = false;
}
/** 384(2) 지금 찍으면 어디에 걸리나 — 담근 갈고리(굽은 바닥)가 고기 몸 축의 어디(s — 입에서 몸 길이 비율) 밑에 있나 · 옆으로 얼마나 비켰나 · 고기가 갈고리보다 위인가.
 *  ok = 아가미 뒤(머리 쪽 28% 안 — 살 멀쩡) · edge = 몸통 · 꼬리(걸리지만 살이 상하거나 빠지기 쉽다) · none = 빗나감. 수면 고리 · 찍기가 같은 값을 쓴다 */
function gaffState(G, mouth) {
  const len = fishLen(), back = V(-F.fwd.x, 0, -F.fwd.z).normalize(), rel = V(G.x - mouth.x, 0, G.z - mouth.z);
  const s = rel.dot(back) / len, lat = rel.clone().addScaledVector(back, -rel.dot(back)).length(), halfH = len * 0.16;
  const surf = surfAt(G.x, G.z), above = mouth.y - (G.y - 0.06), near = mouth.y > surf - 0.55;
  // 384(2) 머리 쪽은 몸통 높이만큼 옆으로 비켜도 걸린다(갈고리가 밑에서 몸을 감싸 올라온다)
  const hit = s > -0.08 && s < 1.05 && lat < halfH * 2.4 && above > -0.05 && near;
  const state = !hit ? 'none' : s < 0.28 && lat < halfH * 2 ? 'ok' : 'edge';
  return { state, s, lat, halfH, above, zone: s < 0.28 ? 'head' : s < 0.7 ? 'body' : 'tail' };
}
/** 384(2) 찍는 길 전체 — 갈고리는 밑에서 손 쪽(w)으로 GAFF_SWEEP만큼 쓸며 올라온다. 그 길 어디서든 아가미 뒤를 지나면 머리에 걸린다
 *  (먼저 초록 · 없으면 처음 닿는 노랑 · 없으면 회색). 수면 고리와 찍기가 같은 값을 쓴다 */
function gaffSweep(G, mouth, w) {
  let first = null, edge = null;
  for (let k = 0; k <= 4; k++) {
    const g = gaffState(V(G.x + w.x * GAFF_SWEEP * k / 4, G.y, G.z + w.z * GAFF_SWEEP * k / 4), mouth);
    if (g.state === 'ok') return g;
    first ??= g; if (g.state === 'edge' && !edge) edge = g;
  }
  return edge ?? first;
}
function gaffJudge() {
  // 찍기 직전 갈고리 자리(담가 둔 높이)로 판정 — 갈고리는 고기 밑에서 위로 당겨 올라간다
  const m = LAND.mouthNow, G = LAND.gaffAim ?? LAND.G, surf = surfAt(G.x, G.z), g = gaffSweep(G, m, LAND.gaffW ?? V(0, 0, 0));
  LAND.dbg = { s: +g.s.toFixed(2), lat: +g.lat.toFixed(2), halfH: +g.halfH.toFixed(2), my: +(m.y - surf).toFixed(2), gy: +(G.y - surf).toFixed(2), state: g.state };
  if (!LAND.reachOK || g.state === 'none') { say('빗나갔다 — 고기가 놀라 달린다', 'bad'); F.kickT = 0.4; sfx('splashOut', 0.6, 0, 3); if (Math.random() < 0.1 * (HPOS[F.hpos]?.mf ?? 1)) endFight('hook_off'); LAND.phase = 'out'; return; }
  const s = g.s, zone = g.zone;
  if (zone === 'tail' && Math.random() < 0.45) { say('꼬리 쪽에 걸렸다 빠졌다', 'bad'); F.kickT = 0.4; LAND.phase = 'out'; return; }
  gaffHit(zone, s);
  logRow(`갸프 — ${{ head: '아가미 뒤를 찍었다(살 멀쩡)', body: '몸통을 찍었다 → 살이 상해 값 −20%', tail: '꼬리 쪽에 걸렸다 → 살이 조금 상함 · 값 −8%' }[zone]}`);
}
/** 373 C 갸프가 들어갔다 — 짧은 말 「찍었다」 · 둔탁한 소리 · 고기 몸에 상처(시험 하네스도 이것을 부른다) */
function gaffHit(zone, s) {
  if (!F.on) return;
  if (LAND.mode !== 'gaff') { const m = LAND.mouthNow ?? F.entry ?? EYE; Object.assign(LAND, { mode: 'gaff', ext: GAFF_BASE, tx: m.x, tz: m.z, t: 0, strikeT: 0, clicks: 0 }); }
  LAND.gaffZone = zone; LAND.gaffS = cl(s, 0, 1); LAND.fishIn = true; LAND.phase = 'lift'; LAND.t = 0;
  sfx('splashOut', 0.9, 0, 3); sfx('thud', 1); say('찍었다', 'good'); showGaffWound(LAND.gaffS);
}
/** 그 자리의 받침 높이 — 상판 · 바위 땅은 지형 높이, 테트라포드 칸은 테트라포드 몸(구) 윗면만(틈은 물) */
function supportAt(x, z) {
  const c0 = ch(Math.floor(x / TM + SP0.x), Math.floor(z / TM + SP0.y));
  let h = c0 === '~' || c0 === 'k' ? -9 : groundAt(x, z);
  const gx = Math.floor(x / 6), gz = Math.floor(z / 6);
  for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) for (const c of CGRID.get(`${ix},${iz}`) ?? []) { const d = Math.hypot(c.x - x, c.z - z); if (d < c.r * 0.92) h = Math.max(h, c.y + Math.sqrt(c.r * c.r - d * d)); }
  return h;
}
/** 큰 고기를 눕힐 자리 찾기 — 발 둘레에서 몸 길이만큼 받침이 고르게 이어지는 곳(틈 · 물 위 · 상판 끝 너머가 아닌 곳). 없으면 발판 위 발치에 걸쳐 눕힌다 */
function groundSpot(len, fwdH, right) {
  const standY = P.foot ? P.foot.top.y : ORG.y - 1.62, o = V(ORG.x, standY, ORG.z);
  let best = null;
  for (const ang of [0, 25, -25, 50, -50, 80, -80, 120, -120, 180]) for (const dd of [0.7, 0.95, 1.2, 1.5]) {
    const a = ang * D2R, dir = fwdH.clone().multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a)), mid = o.clone().addScaledVector(dir, dd);
    const along = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwdH, -Math.sin(a));   // 몸은 보는 쪽에 가로로
    const hs = [-0.5, -0.25, 0, 0.25, 0.5].map((k) => supportAt(mid.x + along.x * len * k, mid.z + along.z * len * k));
    const mn = Math.min(...hs), mx = Math.max(...hs);
    if (mn < standY - 0.6 || mx > standY + 0.35 || mx - mn > 0.22) continue;   // 틈 · 물 · 벽 · 울퉁불퉁
    const sc = Math.abs(ang) * 0.02 + dd * 0.5 + (mx - mn) * 4;
    if (!best || sc < best.sc) best = { sc, mid: V(mid.x, mx, mid.z), along, tilt: 0 };
  }
  if (best) return best;
  // 발판 위 — 몸 길이가 발판보다 길면 발치에 걸치고 양끝은 받침을 따라 처진다
  const mid = o.clone().addScaledVector(fwdH, 0.3), along = right.clone();
  const hc = Math.max(supportAt(mid.x, mid.z), standY - 0.1), hh = supportAt(mid.x + along.x * len * 0.45, mid.z + along.z * len * 0.45), ht = supportAt(mid.x - along.x * len * 0.45, mid.z - along.z * len * 0.45);
  const tilt = cl(((Math.max(ht, hc - 0.3)) - (Math.max(hh, hc - 0.3))) / Math.max(0.3, len * 0.9), -0.5, 0.5);
  return { mid: V(mid.x, hc, mid.z), along, tilt };
}
/** 잡은 고기 들어 보이기 — 가벼우면 한 손으로 아래턱 · 무거우면 두 손바닥 위 · 아주 크면 발밑에 눕힘 */
function startHold(kind) {
  const len = fishLen(), s = spec();
  const k = kind ?? (F.kg <= 2.5 && len <= 0.6 && s.shape !== 'octo' ? 'hand' : F.kg <= 10 ? 'palms' : 'ground');
  const hand = LAND.mode === 'grip' ? LAND.hand : 'L';
  F.gaffMark = LAND.mode === 'gaff' ? LAND.gaffZone : null;
  endFight('landed');
  Object.assign(LAND, { mode: 'hold', kind: k, hand, t: 0, fishIn: false, phase: '' });
  if (k === 'ground') { const yaw = camYaw() * D2R, fw = V(Math.sin(yaw), 0, -Math.cos(yaw)), rt = V(Math.cos(yaw), 0, Math.sin(yaw)); LAND.gs = groundSpot(len, fw, rt); }
  fishMesh.visible = true; hookGlint.visible = false; hideNet(); hideGaff();
}
/** 372(5) 랜딩 한 걸음 — 뜰채(펴기 · 테 옮기기 · 담그기 · 뜨기 · 끌어당기기 · 거둬들이기 · 접기) · 턱 잡기 · 들어 보이기, 손 · 팔 자리까지 */
const approach = (v, t, step) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));
function landStep(dt, c) {
  const { up, right, fwdH, mouth } = c, cam = EYE;
  if (mouth) LAND.mouthNow = mouth.clone();
  /** 랜딩의 손 — pose(쥐기 · 집기 · 펴기 · 받치기 · 턱 · 뻗기) · 자루를 쥘 땐 axis(엄지 쪽) · 아니면 fingers · back 방향 */
  const placeArm = (hand, pos, pose = 'grip', o = {}) => {
    const L = hand === 'L', vh = L ? rig.vhL : rig.vhR;
    // 자루 쥐기 — 손목은 팔꿈치 쪽(옆구리 아래)을 보게 · 엄지 끝은 검지 가운데 마디에(그림 6)
    if (pose === 'grip' && o.axis) gripAround(vh, pos, o.axis, o.back ?? { wrist: cam.clone().addScaledVector(up, -0.72).addScaledVector(right, L ? -0.3 : 0.3).sub(pos) }, dt, 'grip', o.phi ?? 25);
    else placeHand(vh, pose, o.what ?? (pose === 'palm' ? 'palm' : pose === 'pinch' || pose === 'jaw' ? 'pinch' : 'palm'), pos, o.fingers ?? fwdH, o.back ?? up, dt);
    pos = wristW(vh);
    // 팔뚝만 — 팔꿈치는 옆구리 앞 아래(카메라 앞을 가로지르지 않게 · 손이 멀면 팔꿈치도 따라 나간다)
    const reach = Math.max(0, pos.clone().sub(cam).dot(fwdH) - 0.35);
    const elbow = cam.clone().addScaledVector(up, -0.62).addScaledVector(right, L ? -0.27 : 0.3).addScaledVector(fwdH, 0.1 + reach * 0.6);
    armTo(vh, elbow, L ? 0.05 : 0.054);
  };
  if (LAND.mode === 'net') {
    const N = netSpec(); LAND.t += dt;
    if (LAND.poleSnapT > 0 && LAND.fishIn && (LAND.poleSnapT -= dt) <= 0) {   // 373 C 자루 마디가 꺾여 고기가 떨어진다
      LAND.poleSnapT = 0; LAND.fishIn = false; LAND.mode = null; hideNet(); F.kickT = 0.5;
      sfx('break', 0.8); sfx('splashOut', 0.9, 0, 3); say('자루 마디가 부러졌다', 'bad');
      env.on?.('gear', { k: 'net_pole' });
      if (Math.random() < 0.2 * (HPOS[F.hpos]?.mf ?? 1)) endFight('hook_off');
      return;
    }
    const H = cam.clone().addScaledVector(up, -0.42).addScaledVector(right, -0.2).addScaledVector(fwdH, 0.32);   // 손잡이 끝(왼손)
    if (LAND.phase === 'out') {
      const inW = LAND.dip > 0.4, mv = (inW ? (MESHES[netMeshK()] ?? MESHES.rubber).move * NET_DIPPED_MOVE : 1.9) * dt, f = (NK.has('w') ? 1 : 0) - (NK.has('s') ? 1 : 0), r = (NK.has('d') ? 1 : 0) - (NK.has('a') ? 1 : 0);   // 물속에선 그물 재질만큼 무겁다
      LAND.tx += (fwdH.x * f + right.x * r) * mv; LAND.tz += (fwdH.z * f + right.z * r) * mv;
    }
    // 끌어당기기 — 고기 무게 × 펴진 길이가 자루 한계를 넘으면 테를 물 위로 끌어당겨 짧게 한 뒤 든다
    const heavy = LAND.fishIn && (F.kg + 0.4) * LAND.ext > netMoment();
    if (LAND.phase === 'lift' && heavy) { const dx = H.x - LAND.tx, dz = H.z - LAND.tz, dd = Math.hypot(dx, dz) || 1; LAND.tx += dx / dd * dt * 0.9; LAND.tz += dz / dd * dt * 0.9; }
    if (LAND.phase === 'retrieve') {
      // 거둬들이기 — 대는 겨드랑이에 끼우고 두 손으로 자루를 당겨 마디를 접는다 · 테는 손 앞으로
      const goal = cam.clone().addScaledVector(fwdH, 0.6).addScaledVector(up, -0.5);
      const dx = goal.x - LAND.tx, dz = goal.z - LAND.tz, dd = Math.hypot(dx, dz);
      if (dd > 0.02) { const st = Math.min(dd, dt * 1.3); LAND.tx += dx / dd * st; LAND.tz += dz / dd * st; }
      LAND.cy = approach(LAND.cy ?? goal.y, goal.y, dt * 1.0);
      if (dd < 0.05 && Math.abs(LAND.cy - goal.y) < 0.05) {
        // 나일론 그물 — 바늘이 그물코에 엉키면 빼는 데 시간이 든다(세발 · 에기일수록)
        const M = MESHES[netMeshK()] ?? MESHES.rubber;
        if (!LAND.untangled && Math.random() < M.tangle * (TANGLE[O.fish] ?? 0.3)) { LAND.phase = 'untangle'; LAND.ut = 2 + Math.random() * 3; LAND.untangled = true; say('바늘이 그물에 엉켰다'); logRow(`${M.ko} — 바늘이 그물코에 엉켜 ${LAND.ut.toFixed(1)}초 동안 풀었다`); }
        else { startHold(null); return; }
      }
    }
    if (LAND.phase === 'untangle') {
      LAND.ut -= dt;
      if (LAND.ut <= 0) { startHold(null); return; }
    }
    const tsurf = surfAt(LAND.tx, LAND.tz);
    const dipT = LAND.phase === 'lift' ? (heavy ? 0.15 : -1) : LAND.phase === 'retrieve' || LAND.phase === 'untangle' ? -1 : LAND.phase === 'stow' ? 0 : LAND.dipOn ? 1 : 0;
    LAND.dip = lerp(LAND.dip, dipT, 1 - Math.exp(-dt * (dipT < 0 ? 2.2 : 3)));
    // 테는 손에 든 높이 — 너울을 따라 오르내리지 않는다(물이 테를 덮었다가 빠진다 · 물이 내려앉는 순간 고기가 테로 떨어진다)
    const still = O.tide, cyIn = still + lerp(0.45, -NET_DIP_DEPTH, Math.max(0, LAND.dip));
    let cy = LAND.dip >= 0 ? (LAND.fishIn ? Math.min(cyIn, tsurf - 0.05) : cyIn) : lerp(Math.max(cyIn, tsurf - 0.1), tsurf + 1.0, -LAND.dip);
    if (LAND.phase === 'retrieve' || LAND.phase === 'untangle') cy = LAND.cy; else LAND.cy = cy;
    if (LAND.phase === 'lift' && !heavy && LAND.dip < -0.85) { LAND.phase = 'retrieve'; LAND.cy = cy; }
    const tilt = LAND.dip > 0 ? lerp(0.45, 0.05, LAND.dip) : LAND.fishIn ? 0.2 : 0.45;
    let C = V(LAND.tx, cy, LAND.tz);
    const u = V(C.x - H.x, 0, C.z - H.z); if (u.lengthSq() < 1e-6) u.copy(fwdH); u.normalize(); LAND.u.copy(u);
    // 닿는 거리 — 자루가 다 펴져도 모자라면 테는 닿는 데까지만
    const tipOf = (cc) => cc.clone().addScaledVector(u, -N.R * Math.cos(tilt)).addScaledVector(up, N.R * Math.sin(tilt));
    let need = tipOf(C).distanceTo(H); LAND.reachOK = need <= N.L + 0.01;
    // 펴기 · 접기 — 가는 끝 마디부터 필요한 만큼(거둘 땐 두 손으로 한 마디씩)
    const want = LAND.phase === 'stow' ? NET_BASE : cl(need, NET_BASE, N.L);
    LAND.ext = approach(LAND.ext, want, dt * (LAND.phase === 'retrieve' ? 1.4 : 3.2));
    const segL = (N.L - NET_BASE) / (N.n - 1), clicks = Math.floor((LAND.ext - NET_BASE + 1e-3) / segL);
    if (clicks !== LAND.clicks) { sfx('detent', 0.25 + clicks * 0.05); LAND.clicks = clicks; }
    // 실제 테 자리 = 펴진 만큼의 자루 끝 + 테 반지름
    const tipD = tipOf(C).sub(H); const tipA = H.clone().addScaledVector(tipD.normalize(), LAND.ext);
    C = tipA.clone().addScaledVector(u, N.R * Math.cos(tilt)).addScaledVector(up, -N.R * Math.sin(tilt));
    if (LAND.phase === 'stow' && LAND.ext <= NET_BASE + 0.01) { LAND.mode = null; hideNet(); return; }
    // 그물 끌림 — 물속에서 움직이면 반대로 끌리고, 물 밖에선 살짝 흔들림
    const vel = LAND.prevC ? C.clone().sub(LAND.prevC).divideScalar(Math.max(dt, 1e-3)) : V(0, 0, 0); LAND.prevC = C.clone();
    LAND.vel.lerp(vel, 1 - Math.exp(-dt * 4));
    const inWater = C.y < tsurf + 0.05, trail = inWater ? V(-LAND.vel.x, 0, -LAND.vel.z).multiplyScalar(0.3) : V(Math.sin(simT * 2.3) * 0.03, 0, Math.cos(simT * 1.9) * 0.03);
    if (trail.length() > 0.3) trail.setLength(0.3);
    const bagD = LAND.fishIn ? Math.max(0.38, fishLen() * 0.6) : inWater ? 0.5 : 0.42;
    LAND.C = C.clone();
    drawNet(H, C, LAND.ext, u, tilt, bagD, trail);
    // 384 수면 고리 · 판정 — 테를 꺼내 둔 동안만(뜨는 중 · 거두는 중은 감춤)
    LAND.scoop = LAND.phase === 'out' && LAND.mouthNow && !LAND.fishIn ? scoopState(C, LAND.mouthNow) : null;
    if (LAND.phase === 'out' && LAND.dip > 0.5) drawScoopRing(C, N.R, LAND.dipOn ? LAND.scoop?.state ?? 'none' : 'none'); else net.ring.visible = false;
    if (LAND.fishIn) LAND.fishMouth.copy(C).addScaledVector(up, -bagD * 0.5).addScaledVector(u, -fishLen() * 0.5);
    // 손 — 왼손은 손잡이 끝 · 거둬들일 땐 오른손도 자루를 번갈아 당긴다
    const hd = tipA.clone().sub(H).normalize();
    // 372(8) 왼손 — 자루 끝을 옆에서 감아쥔다(손등은 바깥 왼쪽 위 · 엄지는 테 쪽 · 엄지 끝이 검지 가운데 마디에 닿는다 — 그림 6)
    placeArm('L', H, 'grip', { axis: hd });
    if (LAND.phase === 'retrieve' || LAND.phase === 'lift') { const k = 0.25 + 0.3 * Math.abs(Math.sin(LAND.t * 3.2)); placeArm('R', H.clone().addScaledVector(hd, Math.min(LAND.ext, 1.4) * k), 'grip', { axis: hd }); }   // 오른손 — 위에서 덮어 쥐고 번갈아 당김
    if (LAND.phase === 'untangle') { placeArm('R', C.clone().add(V(Math.sin(LAND.t * 9) * 0.04, 0.05 + Math.abs(Math.sin(LAND.t * 6)) * 0.03, Math.cos(LAND.t * 7) * 0.04)), 'pinch', { fingers: fwdH.clone().addScaledVector(up, -0.8), back: up }); }   // 그물코에서 바늘을 빼는 손
    return;
  }
  if (LAND.mode === 'gaff') {
    const Gs = gaffSpec(); LAND.t += dt;
    const H = cam.clone().addScaledVector(up, -0.42).addScaledVector(right, -0.2).addScaledVector(fwdH, 0.32);
    if (LAND.phase === 'out' || LAND.phase === 'strike') LAND.dip = approach(LAND.dip, LAND.dipOn ? 1 : 0, dt * 2.5);
    if (LAND.phase === 'out') {
      // 384(2) 담근 갈고리는 물이 무거워 천천히 조금만 — 고기는 대로 갈고리 위로 끌어들인다
      const mv = 1.7 * (LAND.dip > 0.4 ? GAFF_DIPPED_MOVE : 1) * dt, f = (NK.has('w') ? 1 : 0) - (NK.has('s') ? 1 : 0), r = (NK.has('d') ? 1 : 0) - (NK.has('a') ? 1 : 0);
      LAND.tx += (fwdH.x * f + right.x * r) * mv; LAND.tz += (fwdH.z * f + right.z * r) * mv;
    }
    if (LAND.phase === 'lift' || LAND.phase === 'retrieve') {
      // 들 수 있는지 — 무게 × 펴진 길이가 넘치면 물 위로 끌어당겨 짧게
      const heavy = (F.kg + 0.3) * LAND.ext > gaffMoment(), goal = cam.clone().addScaledVector(fwdH, 0.9).addScaledVector(up, -0.6);
      const dx = (heavy ? H.x : goal.x) - LAND.tx, dz = (heavy ? H.z : goal.z) - LAND.tz, dd = Math.hypot(dx, dz);
      if (dd > 0.03) { const st = Math.min(dd, dt * (heavy ? 0.8 : 1.4)); LAND.tx += dx / dd * st; LAND.tz += dz / dd * st; }
      if (!heavy) LAND.phase = 'retrieve';
      if (LAND.phase === 'retrieve' && dd < 0.06) { startHold('ground'); return; }
    }
    const tsurf = surfAt(LAND.tx, LAND.tz);
    // 갈고리 높이 — 겨눌 땐 수면 위 0.25m · 찍을 땐 순간 0.3m 아래로 꽂았다 당김 · 걸면 고기와 함께 올라온다
    // 384(2) 담그면 갈고리 굽은 데가 고기 밑(평균 수면 아래 GAFF_DIP_DEPTH) · 찍기 = 밑에서 위로 · 손 쪽으로 홱 당겨 올림
    if (LAND.phase === 'strike') { if (LAND.strikeT === 0) LAND.gaffAim = LAND.G?.clone() ?? null; LAND.strikeT += dt; if (LAND.strikeT > 0.11 && !LAND.judged) { LAND.judged = true; gaffJudge(); } if (LAND.strikeT > 0.22 && LAND.phase === 'strike') LAND.phase = 'out'; }
    const yank = LAND.phase === 'strike' ? Math.sin(Math.min(1, LAND.strikeT / 0.22) * Math.PI) * 0.45 : 0;
    // 384(2) 담근 갈고리는 손이 물결을 따라 오르내려 그 자리 수면 아래 같은 깊이에 둔다(고기도 너울을 탄다)
    const rest = lerp(tsurf + 0.25, tsurf - GAFF_DIP_DEPTH, LAND.dip);
    LAND.gy = LAND.phase === 'retrieve' ? approach(LAND.gy ?? tsurf, cam.y - 0.6, dt * 1.2) : LAND.phase === 'lift' ? tsurf + 0.1 : rest + yank;
    // 찍기 — 밑에서 손 쪽으로 쓸어 당긴다(GAFF_SWEEP)
    { const wx = H.x - LAND.tx, wz = H.z - LAND.tz, wl = Math.hypot(wx, wz) || 1; LAND.gaffW = V(wx / wl, 0, wz / wl); }
    const sweep = LAND.phase === 'strike' ? GAFF_SWEEP * Math.min(1, LAND.strikeT / 0.22) : 0;
    let G = V(LAND.tx + LAND.gaffW.x * sweep, LAND.gy, LAND.tz + LAND.gaffW.z * sweep);
    const need = G.distanceTo(H); LAND.reachOK = need <= Gs.L + 0.01;
    LAND.ext = approach(LAND.ext, LAND.phase === 'stow' ? GAFF_BASE : cl(need, GAFF_BASE, Gs.L), dt * 3);
    const clicks = Math.floor((LAND.ext - GAFF_BASE + 1e-3) / ((Gs.L - GAFF_BASE) / Math.max(1, Gs.n - 1)));
    if (clicks !== LAND.clicks) { sfx('detent', 0.3); LAND.clicks = clicks; }
    const d = G.clone().sub(H).normalize(); G = H.clone().addScaledVector(d, LAND.ext); LAND.G = G.clone(); LAND.gd = V(d.x, 0, d.z).normalize();
    if (LAND.phase === 'stow' && LAND.ext <= GAFF_BASE + 0.01) { LAND.mode = null; hideGaff(); return; }
    // 자루 마디 — 굵은 손잡이 + 가는 끝부터 뽑힌 만큼
    const segL = (Gs.L - GAFF_BASE) / Math.max(1, Gs.n - 1), lens = [Math.min(LAND.ext, GAFF_BASE)]; let e = Math.max(0, LAND.ext - GAFF_BASE);
    const outs = new Array(Gs.n - 1).fill(0); for (let k = Gs.n - 2; k >= 0; k--) { const a = Math.min(e, segL); outs[k] = a; e -= a; } lens.push(...outs);
    const Y = V(0, 1, 0), q = new THREE.Quaternion(); let acc = 0;
    gaff.secs.forEach((m, i) => {
      if (i >= lens.length || lens[i] < 0.005) { m.visible = false; return; }
      const a = H.clone().addScaledVector(d, acc), b = H.clone().addScaledVector(d, acc + lens[i]); acc += lens[i];
      const dd2 = b.clone().sub(a), r = lerp(0.018, 0.009, i / Math.max(1, Gs.n - 1));
      m.visible = true; m.position.copy(a).addScaledVector(dd2, 0.5); m.quaternion.copy(q.setFromUnitVectors(Y, dd2.clone().normalize())); m.scale.set(r, dd2.length(), r);
    });
    // 갈고리 — 자루 끝에서 아래로 굽은 강철(반지름 6cm) · 물에 든 부분은 비쳐 보임
    const side = up.clone().cross(d).normalize(), hookPts = [];
    for (let k = 0; k <= 10; k++) { const th = (k / 10) * Math.PI * 1.1; hookPts.push(G.clone().addScaledVector(d, Math.sin(th) * 0.06).addScaledVector(up, -0.06 + Math.cos(th) * 0.06).addScaledVector(side, 0)); }
    const HA = [], HU = []; for (let k = 0; k < 10; k++) pushSeg(hookPts[k], hookPts[k + 1], HA, HU); pushSeg(G, hookPts[0], HA, HU);
    gaff.hookA.visible = HA.length > 0; if (HA.length) gaff.hookA.geometry.setFromPoints(HA);
    gaff.hookU.visible = HU.length > 0; if (HU.length) { gaff.hookU.geometry.setFromPoints(HU); uwColors(gaff.hookU, HU, 0xe4eef0); }
    // 384(2) 물에 든 자루 끝(비쳐 보이는 자리 · 깊이 색) · 자루가 수면을 뚫는 자리의 물결
    { const PA = [], PU = [], FO = []; let prev = H;
      for (let k = 1; k <= 16; k++) {
        const a = H.clone().addScaledVector(d, LAND.ext * k / 16), sa = surfAt(prev.x, prev.z), sb = surfAt(a.x, a.z);
        pushSeg(prev, a, PA, PU);
        if (prev.y >= sa && a.y < sb && !FO.length) entryRipple(FO, prev.clone().lerp(a, (prev.y - sa) / Math.max(1e-6, (prev.y - sa) - (a.y - sb))));
        prev = a;
      }
      gaff.poleU.visible = PU.length > 0; if (PU.length) { gaff.poleU.geometry.setFromPoints(PU); uwColors(gaff.poleU, PU, 0x8a9098); }
      gaff.foam.visible = FO.length > 0; if (FO.length) gaff.foam.geometry.setFromPoints(FO); }
    // 384(2) 수면 고리 — 갈고리 굽은 데 바로 위 · 색 = 지금 찍으면 어디에 걸리나
    LAND.gaffSt = LAND.phase === 'out' && LAND.mouthNow && !LAND.fishIn ? gaffSweep(G, LAND.mouthNow, LAND.gaffW) : null;
    if (LAND.phase === 'out' && LAND.dip > 0.5) { drawScoopRing(V(G.x, 0, G.z), Math.max(0.12, fishLen() * 0.32), LAND.dipOn ? LAND.gaffSt?.state ?? 'none' : 'none', gaff.ring); } else gaff.ring.visible = false;
    // 찍힌 고기 — 갈고리에 걸린 자리(입에서 s만큼 뒤)가 갈고리 끝 · 머리는 나를 향해 축 늘어짐
    if (LAND.fishIn) { LAND.u.copy(V(d.x, 0, d.z).normalize()); LAND.fishMouth.copy(hookPts[10]).addScaledVector(LAND.u, -fishLen() * LAND.gaffS); }
    placeArm('L', H, 'grip', { axis: d });
    if (LAND.phase === 'retrieve' || LAND.phase === 'lift') placeArm('R', H.clone().addScaledVector(d, Math.min(LAND.ext, 1.2) * (0.3 + 0.25 * Math.abs(Math.sin(LAND.t * 3)))), 'grip', { axis: d });
    return;
  }
  if (LAND.mode === 'grip') {
    LAND.t += dt;
    const L = LAND.hand === 'L', from = cam.clone().addScaledVector(fwdH, 0.3).addScaledVector(up, -0.4).addScaledVector(right, L ? -0.2 : 0.2);
    const to = (LAND.mouthNow ?? from).clone().addScaledVector(up, 0.02);
    const k = Math.min(1, LAND.t / 0.55), e = k * k * (3 - 2 * k);
    placeArm(LAND.hand, from.clone().lerp(to, e), e < 0.85 ? 'reach' : 'jaw', { fingers: to.clone().sub(from).normalize(), back: up, what: e < 0.85 ? 'palm' : 'pinch' });   // 손을 펴고 뻗었다가 아래턱을 집는다
    if (k >= 1 && LAND.phase === 'reach') {
      LAND.phase = 'grab';
      const calm = F.kickT <= 0 && (F.st?.pattern ?? 'none') === 'none';
      if (O.fish === 'flatfish' && !O.gripTool) { P.inj.scrape = true; logRow('맨손 턱 잡기 — 광어 이빨에 손을 베였다 → 게임 몸 상태: 「출혈」'); env.on?.('injury', { k: 'scrape', hp: P.hp }); }
      if (Math.random() < (calm ? 0.88 : 0.35) + (O.gripTool ? 0.08 : 0)) { sfx('splashOut', 0.3, 0, 1.5); startHold(null); }
      else { say(O.fish === 'flatfish' && !O.gripTool ? '이빨에 베이고 퍼덕여 놓쳤다' : '퍼덕여 손에서 빠졌다', 'bad'); F.kickT = 0.35; LAND.mode = null; if (Math.random() < 0.25 * (HPOS[F.hpos]?.mf ?? 1)) endFight('hook_off'); }
    }
    return;
  }
  if (LAND.mode === 'hold' && EXT.inspect) {
    // 373 D 손 보이지 않기 — 고기만 눈앞 가운데에 띄워 마우스로 돌려 본다(옆면이 나를 보는 자세에서 시작 · 머리 오른쪽)
    // 카메라가 지금 보는 쪽 한가운데 · 몸 길이가 화면 폭의 절반쯤 되는 거리
    const len = fishLen(), R = EXT.inspectRot ?? { x: 0, y: 0, z: 0 };
    const cf = camera.getWorldDirection(V(0, 0, 0)), cr = cf.clone().cross(V(0, 1, 0)).normalize(), cu = cr.clone().cross(cf).normalize();
    const C = cam.clone().addScaledVector(cf, 0.12 + len * 1.55);
    const q = new THREE.Quaternion().setFromAxisAngle(cu, R.y).multiply(new THREE.Quaternion().setFromAxisAngle(cr, R.x)).multiply(new THREE.Quaternion().setFromAxisAngle(cf, R.z));
    const X = cr.clone().applyQuaternion(q), Zs0 = cf.clone().negate().applyQuaternion(q);
    const Yv = Zs0.clone().cross(X).normalize(), Zs = X.clone().cross(Yv).normalize();
    const pos = C.clone().addScaledVector(X, len * 0.5);
    fishMesh.matrixAutoUpdate = false; fishMesh.matrix.makeBasis(X, Yv, Zs).scale(V(len, len, len)).setPosition(pos); fishMesh.matrixWorldNeedsUpdate = true;
    LAND.holdMouth = pos.clone(); fishMat.uniforms.uSurf.value = -999;
    return;
  }
  if (LAND.mode === 'hold') {
    LAND.t += dt;
    const len = fishLen(), L = LAND.hand === 'L', t = LAND.t;
    // 퍼덕임 — 1.2 ~ 2.6초마다 짧게 몰아치고 잦아든다
    LAND.flapT = (LAND.flapT ?? 0) - dt; if (LAND.flapT <= 0) { LAND.flapT = 1.2 + Math.random() * 1.4; LAND.flapE = 1; }
    LAND.flapE = Math.max(0, (LAND.flapE ?? 0) - dt * 1.6); const env = LAND.flapE;
    let X, Zs, pos;
    if (LAND.kind === 'hand') {
      // 한 손으로 아래턱 — 머리가 위, 꼬리가 아래로 늘어지고 옆면이 나를 본다
      // 팔을 뻗어 눈높이보다 조금 아래 · 몸길이만큼 떨어뜨려 고기 전체가 화면에 든다
      pos = cam.clone().addScaledVector(fwdH, 0.55 + len * 0.6).addScaledVector(up, -0.09).addScaledVector(right, L ? -0.1 : 0.1);
      X = up.clone(); Zs = fwdH.clone().negate();
      X.applyAxisAngle(Zs, Math.sin(t * 15) * 0.28 * env); const twist = Math.sin(t * 15 + 1) * 0.45 * env + Math.sin(t * 1.3) * 0.08; Zs.applyAxisAngle(X, twist);
      //   372(8) 손가락은 앞 아래로(손목이 몸 쪽 아래 — 아래팔이 손을 가리지 않게) · 손등은 위 바깥 · 엄지는 안쪽에서 입안으로
      placeArm(LAND.hand, pos.clone().addScaledVector(up, 0.01), 'jaw', { fingers: fwdH.clone().multiplyScalar(0.8).addScaledVector(up, -0.6), back: up.clone().multiplyScalar(0.75).addScaledVector(right, L ? -0.55 : 0.55) });
    } else if (LAND.kind === 'palms') {
      // 두 손바닥 위 — 옆으로 눕혀 머리는 잡은 쪽 손 · 가끔 머리 · 꼬리를 들썩
      const mid = cam.clone().addScaledVector(fwdH, 0.5 + len * 0.3).addScaledVector(up, -0.33);
      X = right.clone().multiplyScalar(L ? -1 : 1); Zs = up.clone();
      X.applyAxisAngle(fwdH, Math.sin(t * 12) * 0.22 * env); 
      pos = mid.clone().addScaledVector(X, len * 0.5);
      placeArm('L', mid.clone().addScaledVector(right, -Math.min(0.2, len * 0.3)).addScaledVector(up, -0.035), 'palm', { fingers: right.clone().multiplyScalar(0.6).addScaledVector(fwdH, 0.8), back: up.clone().negate() });   // 손바닥을 위로 받친다
      placeArm('R', mid.clone().addScaledVector(right, Math.min(0.2, len * 0.3)).addScaledVector(up, -0.035), 'palm', { fingers: right.clone().multiplyScalar(-0.6).addScaledVector(fwdH, 0.8), back: up.clone().negate() });
    } else {
      // 발밑에 눕힘 — 너무 커서 들 수 없다
      // 받침 위에 옆으로 눕힘 — 몸 두께의 반만큼 띄워 배가 바닥에 닿게 · 가끔 꼬리로 바닥을 친다
      const G = LAND.gs ?? groundSpot(len, fwdH, right), mid = G.mid.clone().add(V(0, len * 0.09, 0));
      X = G.along.clone().applyAxisAngle(G.along.clone().cross(up).normalize(), G.tilt ?? 0).normalize(); Zs = up.clone();
      X.applyAxisAngle(Zs, Math.sin(t * 9) * 0.1 * env);
      pos = mid.clone().addScaledVector(X, len * 0.5);
    }
    const Yv = Zs.clone().cross(X).normalize(); Zs = X.clone().cross(Yv).normalize();
    fishMesh.matrixAutoUpdate = false; fishMesh.matrix.makeBasis(X, Yv, Zs).scale(V(len, len, len)).setPosition(pos); fishMesh.matrixWorldNeedsUpdate = true;
    LAND.holdMouth = pos.clone();
    fishMat.uniforms.uSurf.value = -999;   // 물 밖 — 비침 없음
    if ((F.catchT ?? 0) <= 0) { LAND.mode = null; LAND.holdMouth = null; fishMesh.visible = false; RIG.set = false; }   // 다시 던진 셈
  }
}
function projectUW(p, surf) {
  const d = surf - p.y; if (d <= 0) return p.clone();
  const A = V(p.x, surf - d * 0.75, p.z), C = camera.position, t = (surf + 0.07 - C.y) / (A.y - C.y);
  return C.clone().addScaledVector(A.clone().sub(C), t);
}
function frame(now) {
  if (DOM) { requestAnimationFrame(frame); if (host.closest('[role=tabpanel]')?.hidden || window.__FP3D?.paused) return; }
  resize();
  const dt = Math.min(EXT.dtMax ?? 0.05, (now - tPrev) / 1000);   // 405 검수 하네스는 EXT.dtMax로 느린 헤드리스를 따라잡는다
  tPrev = now; simT += dt;
  waterU.uTime.value = simT;
  const s = spec(), c0 = cam0();
  rodSetup(s);
  seaNear.position.set(Math.round(c0.x / 2.5) * 2.5, O.tide, Math.round(c0.z / 2.5) * 2.5); seaMid.position.set(Math.round(c0.x / 25) * 25, -0.25 + O.tide, Math.round(c0.z / 25) * 25); seaFar.position.y = -0.4 + O.tide;

  // 381 B 구멍치기 — 켜지면 발판에 바로 서고 틈을 고른다 · 꺼지면(시험장) 상판으로
  if (EXT.hole && !HOLE.ready && TET_TOPS.length + COLL.length > 0 && !F.on) holeSetup();
  else if (!EXT.hole && HOLE.ready) holeTeardown();
  if (HOLE.ready) {
    holeDisc.position.set(HOLE.x, Math.max(holeY(), surfAt(HOLE.x, HOLE.z)) + 0.03, HOLE.z); holeWell.position.set(HOLE.x, holeY() - 3, HOLE.z);
    const lm = EXT.hole.lampLm ?? 0, on = nightK > 0.35 && lm > 0;
    headLamp.intensity = on ? nightK * Math.min(2.4, 0.6 + lm / 500) : 0;
    headLamp.distance = 5 + lm / 120;
  }
  // 서는 자리 — 상판 / 발판 · 옮겨 디디는 중이면 그 사이(작게 뛰어오름)
  if (!ORG.set) setOrg(c0.x, c0.y, c0.z);
  if (P.move) {
    const M = P.move; M.t += dt; const k = Math.min(1, M.t / M.dur), e = k * k * (3 - 2 * k);
    setOrg(lerp(M.from.x, M.to.x, e), lerp(M.from.y, M.to.y, e) + Math.sin(Math.PI * k) * 0.35, lerp(M.from.z, M.to.z, e));
    if (k >= 1) { P.move = null; P.foot = M.foot; slipCheck('step'); }
  }
  // 젖음 — 비 · 물때(잠겼던 이끼층) · 물보라(파고가 발판까지)
  const footY = P.foot ? P.foot.top.y : c0.y - 1.62, free = footY - O.tide;
  let wetT = O.weather === 'rain' ? 0.85 : O.weather === 'cloudy' ? 0.15 : 0.05;
  if (P.foot) { if (free < 1.2) wetT = Math.max(wetT, 0.75); if (O.wave * 1.4 > free - 0.4) wetT = Math.max(wetT, 0.6 + 0.3 * cl(O.wave, 0, 1)); }
  P.wet = lerp(P.wet, wetT, 1 - Math.exp(-dt * 0.3));
  if (P.lock > 0) P.lock -= dt; if (P.fallT > 0) P.fallT -= dt;
  // 큰 너울 — 파고가 클수록 자주 · 3.2초 예고 뒤 테트라포드에 부딪힘 · 서 있는 높이가 낮으면 덮친다
  SW.next -= dt;
  if (SW.next <= 0 && SW.inc < 0) { if (O.wave > 0.45) { SW.inc = 3.2; sfx('rumble'); } SW.next = 10 + Math.random() * 30 / Math.max(0.3, O.wave); }
  if (SW.inc >= 0) {
    SW.inc -= dt; const k = 1 - SW.inc / 3.2, yw = camYaw() * D2R, d = lerp(34, 6, k);
    if (Math.random() < dt * 8) { const off = (Math.random() - 0.5) * 22; ring(c0.x + Math.sin(yw) * d + Math.cos(yw) * off, c0.z - Math.cos(yw) * d + Math.sin(yw) * off, 0.6, 1.5); }
    if (SW.inc < 0) {
      burst(c0.fx, c0.fz, 50, 3.2, 2.5); sfx('swell', 1.8);
      if (free < O.wave * 1.7 + 0.5) { P.wet = 1; say('너울이 덮쳤다!', 'bad'); if (!slipCheck('swell', F.on ? F.st?.tension / 100 || 0 : 0)) logRow('너울을 맞았지만 버텼다'); }
      else if (free < O.wave * 2.6 + 1) { P.wet = Math.max(P.wet, 0.7); say('물보라를 뒤집어썼다'); }
    }
  }
  // 단속 — 출입 통제 방파제의 테트라포드 위(낮에 더 자주)
  if (O.ctrl && P.foot && !P.move) {
    P.patrolT += dt;
    if (P.patrolT > 12) { P.patrolT = 0; if (Math.random() < (EXT.patrolP ?? 0.2) * (1 - 0.5 * nightK)) { P.fines += 1; sfx('whistle'); say('해경 단속 — 출입 통제 구역 · 과태료', 'bad'); logRow(`단속 ${P.fines}번째 · 과태료 · 상판으로 올라섬`); env.on?.('gear', { k: 'patrol' }); stepToggle(); } }   // 373 D 게임은 확률(EXT.patrolP)을 주고 과태료(어촌·어항법 100만 원 이하)는 게임이 매긴다
  } else P.patrolT = Math.max(0, P.patrolT - dt);

  // 겨눔 — 마우스 자리(좌우 = 방향 ±42° · 위아래 = 세운 높이 5 ~ 73°). 실제 대는 이 방향으로 팔이 끌어당길 뿐, 줄 힘에 빨려 간다
  //   405 밑밥을 겨누는 동안(C를 누르고 있음)은 마우스가 조준 고리를 옮기고 대는 그대로 둔다
  const tYaw = IN.aim ? IN.rodYaw : IN.mx * 42, tEl = IN.aim ? IN.rodEl : 5 + (1 - (IN.my + 1) / 2) * 68;
  IN.rodYaw = lerp(IN.rodYaw, tYaw, 1 - Math.exp(-dt * 12)); IN.rodEl = lerp(IN.rodEl, tEl, 1 - Math.exp(-dt * 12));

  // 카메라 — 눈높이 고정 · 고기 쪽으로 살짝 따라감(±14°) · 대가 빨려 들면 몸이 앞으로 쏠림
  // 372(5) 랜딩 중 시점 — 뜰채는 발밑 물을 내려다보고 · 턱 잡기는 쪼그려 앉고 · 들어 보이기는 손을 본다
  { const m = LAND.mode, k = LAND.kind;
    const aimPt = m === 'gaff' ? LAND.G : LAND.C;
    const hoopP = (m === 'net' || m === 'gaff') && aimPt ? cl(Math.atan2(camera.position.y - aimPt.y, Math.max(0.5, Math.hypot(aimPt.x - camera.position.x, aimPt.z - camera.position.z))) / D2R - 13 - 6, 0, 45) : 0;
    const gripP = m === 'grip' && LAND.mouthNow ? cl(Math.atan2(camera.position.y - LAND.mouthNow.y, Math.max(0.5, Math.hypot(LAND.mouthNow.x - camera.position.x, LAND.mouthNow.z - camera.position.z))) / D2R - 13 - 4, 0, 40) : 0;
    const gs = m === 'hold' && k === 'ground' && LAND.gs ? LAND.gs.mid : null;
    const groundP = gs ? cl(Math.atan2(camera.position.y - gs.y, Math.max(0.4, Math.hypot(gs.x - camera.position.x, gs.z - camera.position.z))) / D2R - 13, 10, 60) : 40;
    const tP = m === 'net' || m === 'gaff' ? hoopP : m === 'grip' ? gripP : m === 'hold' ? (k === 'ground' ? groundP : k === 'palms' ? 24 : 6) : 0;
    const tY = m === 'grip' ? 0.38 : m === 'hold' && k === 'ground' ? 0.2 : 0;
    LAND.camP = lerp(LAND.camP, tP * D2R, 1 - Math.exp(-dt * 3)); LAND.camY = lerp(LAND.camY, tY, 1 - Math.exp(-dt * 3)); }
  const tFollow = LAND.mode === 'hold' && LAND.kind === 'ground' && LAND.gs ? cl(wrap180(Math.atan2(LAND.gs.mid.x - ORG.x, -(LAND.gs.mid.z - ORG.z)) / D2R - camYaw()), -60, 60) : LAND.mode === 'net' || LAND.mode === 'gaff' ? follow : F.on ? cl(wrap180(F.bear - camYaw()) * 0.4, -14, 14) : 0;
  follow = lerp(follow, tFollow, 1 - Math.exp(-dt * 1.5));
  const yaw = (camYaw() + follow) * D2R;
  const fwdH = V(Math.sin(yaw), 0, -Math.cos(yaw)), right = V(Math.cos(yaw), 0, Math.sin(yaw)), up = V(0, 1, 0);
  BODY.fwd.copy(fwdH); BODY.right.copy(right); BODY.up.copy(up);
  const lean = Math.min(0.12, ROD.pull * 0.09), shake = F.kickT > 0 && !EXT.calm ? (Math.random() - 0.5) * 0.01 : 0;
  const fall = P.fallT > 0 ? Math.sin(Math.min(1, (1.8 - P.fallT) / 0.3) * Math.PI / 2) * Math.min(1, P.fallT / 0.6) : 0;
  // 넘어지는 시점 — 원인마다: 옮겨 디디다 = 털썩 주저앉으며 옆으로 · 고기가 확 당겨 = 물 쪽으로 고꾸라짐 · 너울 = 뒤로 넘어가며 하늘이 보임
  const FK = { step: [0.7, 0.5, 0.35], surge: [0.45, 0.85, 0.12], swell: [0.8, -0.4, 0.55] }[P.fallKind] ?? [0.7, 0.5, 0.35];
  EYE.set(ORG.x, ORG.y + Math.sin(simT * 1.3) * 0.004 - lean * 0.3 - fall * FK[0] - LAND.camY, ORG.z).addScaledVector(fwdH, lean + (LAND.mode === 'grip' ? 0.4 : 0)).addScaledVector(right, shake);
  { const sw = surfAt(EYE.x, EYE.z) + 0.3; if (EYE.y < sw) EYE.y = sw; }   // 넘어져도 눈은 수면 위
  camera.position.copy(EYE).addScaledVector(fwdH, -CAM_BACK).addScaledVector(up, CAM_LIFT);   // 385 머리 뒤 · 위에서 본다
  { const sw = surfAt(camera.position.x, camera.position.z) + 0.3; if (camera.position.y < sw) camera.position.y = sw; }
  camera.rotation.set(0, 0, 0); camera.rotation.order = 'YXZ'; camera.rotation.y = -yaw; camera.rotation.x = (CAM_TILT - 13) * D2R - (HOLE.ready ? 20 * D2R : 0) - lean * 0.4 - fall * FK[1] - LAND.camP + (EXT.lookUp ?? 0) * D2R;   // 375 기다림 창(원투) — 초릿대 끝이 화면 안에 들게 고개를 든다 camera.rotation.z = fall * FK[2] * (P.fallSide ?? 1);
  // 384 랜딩 시선 — 테 · 갈고리를 담그면 그쪽으로 가까이(화각을 좁힌다)
  { const fz = (LAND.mode === 'net' || LAND.mode === 'gaff') && (LAND.phase === 'out' || LAND.phase === 'strike') && LAND.dipOn ? NET_ZOOM_FOV : CAM_FOV; if (Math.abs(camera.fov - fz) > 0.05) { camera.fov = lerp(camera.fov, fz, 1 - Math.exp(-dt * 3)); camera.updateProjectionMatrix(); } }
  camera.updateMatrixWorld();
  if (HOLE.ready && headLamp.intensity > 0) { headLamp.position.copy(EYE); headLamp.target.position.set(HOLE.x, holeY(), HOLE.z); headLamp.target.updateMatrixWorld(); }

  // 실제 대의 방향(팔이 끌려간 뒤) — 싸움 판정은 이것으로
  const bYaw = wrap180(Math.atan2(ROD.b.x, -ROD.b.z) / D2R - camYaw()), bEl = Math.asin(cl(ROD.b.y, -1, 1)) / D2R;

  // 싸움
  let tension = 0, slip = 0, reeling = false, outV = 0, inV = 0, sideV = 0, crankV = 0, reelSlip = 0;
  if (F.pendingEnd) { const e = F.pendingEnd; F.pendingEnd = null; if (F.on) endFight(e); }
  if (F.on && !LAND.fishIn) {
    const st0 = F.last;
    reeling = IN.down && !F.bail && P.lock <= 0 && !LAND.mode;   // 뜰채 · 턱 잡기 중엔 감는 손이 비어 있지 않다
    if (IN.down && F.bail && P.lock <= 0) { F.bail = false; sfx('bail'); }
    if (F.free && !F.bail) setHook(F.free.t);   // 베일을 닫는 순간이 챔질
    const fishRel = wrap180(F.bear - camYaw());
    const off = bYaw - fishRel;
    const holding = IN.rodEl > 52 && bEl > 30 && !reeling;
    const steerDir = Math.abs(off) < 12 ? 0 : off > 0 ? 1 : -1;
    const landProgress = HOLE.ready ? cl((1 - F.depth / Math.max(0.5, F.holeD0)) * 100, 0, 99) : cl((1 - (F.dist - 2) / Math.max(1, F.d0 - 2)) * 100, 0, 99);   // 끝내기(들어 올림 · 뜰채 · 턱 잡기)는 이쪽이 정한다 — core가 「다 끌어왔다」로 먼저 끝내지 않게
    // 개체 성격 곡선 × 공기 먹임(머리를 일찍 수면으로 띄워 감으면 빨리 지친다)
    if (!F.wedge && F.depth < 0.9 && bEl > 45 && reeling && (F.reelGain ?? 0) > 0) F.air += dt;
    F.env = PERS[F.pers].env(landProgress / 100) * (1 - 0.45 * Math.min(1, F.air / 6));
    let st;
    // 가장 약한 곳 — 그 세기가 곧 줄이 버티는 한계(core 줄 세기)
    F.weakNow = weakParts(); F.fight.lineCapKg = Math.max(0.2, F.weakNow.weak.kg);
    if (F.free) {
      // 아직 바늘이 안 박힘 — 미끼를 물고 달아남 · 줄은 열린 스풀에서 그냥 풀림 · 오래 두면 뱉는다
      F.free.t += dt;
      st = { pattern: F.free.t < 2.5 ? 'lateral' : 'dive', lateralDir: F.free.dir ??= (Math.random() < 0.5 ? -1 : 1), dragSlipKg: 0, event: F.free.t > F.free.spit ? 'spit' : 'none', tension: 1, demandKg: 0.04, subdue: 0, thrustGate: 1 };
    } else if (F.wedge) {
      // 바위 틈에 처박힘 — 고기는 쉬며 버티고(지구력 회복) · 줄은 죽은 무게 · 늦춰 기다리거나 각도를 바꾸면 빠져나온다
      const W2 = F.wedge; W2.t += dt; F.fat.recover(0.012 * dt);
      const slackNow = !reeling && (F.bail || (W2.T ?? 0) < 0.35);
      const turned = Math.abs(wrap180(F.bear - W2.bear0)) > 20;
      // 382 꾸준히 버티면(드랙의 절반 넘게) 드물게 끌려 나온다 — 그동안 목줄은 바위에 쓸린다(아래 쓸림 셈)
      const pressed = !slackNow && (W2.T ?? 0) > dragKg() * 0.5;
      if ((slackNow && Math.random() < dt * 0.07) || (turned && Math.random() < dt * 0.4) || (pressed && Math.random() < dt * 0.03)) { F.wedge = null; F.depth = HOLE.ready ? Math.max(0.5, EXT.hole.depth - 0.5) : 5; say(turned ? '각도를 바꾸자 빠져나왔다' : pressed ? '버티자 끌려 나왔다' : '줄을 늦추자 스스로 빠져나왔다', 'ok'); }
      st = { ...(F.st ?? {}), pattern: 'none', dragSlipKg: 0, event: 'none', tension: Math.round((W2.T ?? 0) / s.line * 100) };
    } else {
      st = F.fight.update({ dtSec: dt, holding, reeling, steerDir, thrustGate: (st0?.thrustGate ?? 1) * F.env, fatigueRatio: st0?.ratio ?? 1, landProgress, spoolOpen: F.bail, dragKg: dragKg(), rodCushion: F.cushion ?? 1 });
    }
    F.last = F.wedge || F.free ? F.last : F.fat.update({ dtSec: dt, reeling, holding, tensionRatio: st.tension / 100, randomUnit: Math.random() });
    if (P.foot && (st.pattern === 'dive' || st.pattern === 'lateral') && F.prevPattern !== st.pattern) slipCheck('surge', st.tension / 100);
    F.st = st; F.t += dt;
    if (F.hpos && HPOS[F.hpos].wear) F.wearLeader = (F.wearLeader ?? 0) + dt * 0.0035 * rigx().teeth * (0.4 + st.tension / 100);   // 목구멍 바늘 — 목줄이 이빨 · 아가미에 닳는다
    tension = st.tension / 100;
    // 382 줄을 끌고 나가는 것은 고기 힘이 드랙을 넘친 몫뿐이다 — 내가 감는 하중으로 넘친 몫은 스풀이 헛돌 뿐(아래 reelSlip)
    const Dk = dragKg(), fishPull = F.wedge || F.free ? 0 : (st.fishPullKg ?? st.demandKg ?? 0);
    slip = F.wedge || F.free ? 0 : reeling ? Math.max(0, fishPull - Dk) : st.dragSlipKg;
    // 거리 — 미끄러지면 줄이 나가고(감아도 0) · 안 미끄러질 때만 감긴다(힘 받으면 느려짐)
    // 베일이 열리면 고기가 헤엄치는 빠르기 그대로 줄이 풀려 나간다(스풀 저항 거의 없음) — 달리면 빠르게, 쉬면 천천히
    const rx = rigx(), go = cl((F.last?.thrustGate ?? 1) * (F.env ?? 1), 0.3, 1.4);
    const bailOut = F.free ? rx.run * 0.8 : rx.run * (st.pattern !== 'none' ? 1 : 0.3) * go;
    outV = F.bail ? bailOut : Math.min(2.5, slip * 0.35);
    // 382 감는 빠르기(핸들 · 로터)와 감기는 양을 가른다 — 핸들은 스풀이 버티는 힘(드랙까지)만큼 무겁고 고기가 돌진하면 멈칫한다.
    //   스풀이 버틸 때만 감긴다: 고기를 끌어오는 힘(고기 힘 + 끌려오는 물 저항)이 드랙을 넘는 몫은 스풀이 헛돈다(꼬임)
    const load = !reeling ? 0 : F.wedge ? (F.wedge.T ?? 0) : Math.min(Dk, fishPull + 0.25);
    const heavy = cl(load / (3 + (EXT.rodPowerKg ?? 3)), 0, 1);
    let hk = 1 - 0.55 * heavy;
    if (slip > 0 || F.kickT > 0 || F.wedge) hk *= 1 - 0.75 * heavy * (0.5 + 0.5 * Math.sin(simT * 13));   // 차고 나가는 순간 · 처박힌 채 감기 = 핸들이 버벅인다
    crankV = reeling ? O.reelSpd * injReel() * hk : 0;
    const vMax = slip > 0 ? 0 : Math.max(0, Dk - fishPull) / (0.3 + 0.06 * (F.kg ?? 1));
    inV = reeling ? Math.min(crankV, vMax) : 0;
    reelSlip = Math.max(0, crankV - inV);
    const netHeld = (LAND.mode === 'net' || LAND.mode === 'gaff') && LAND.dipOn && LAND.phase === 'out';   // 384 담근 뜰채 · 384(2) 담근 갸프 — 지친 고기는 수면에 뜬다(아래 깊이)
    const drift = !reeling && !F.bail ? 0.15 * (F.last?.thrustGate ?? 1) : 0;   // 고기가 버티는 몫 — 줄이 팽팽하게 남는다(없애면 늘어진 줄에 바늘이 빠진다)
    if (F.wedge) { outV = 0; inV = 0; }
    const capM = EXT.spoolCapM ?? 400;
    if (HOLE.ready) {
      // 381 B 구멍 — 고기는 틈 속에서 위아래로만 오간다(줄이 나가면 깊이, 감으면 얕게) · 바닥보다 깊이 갈 수 없다
      if (!F.jump && !F.wedge) F.depth = cl(F.depth + (outV + drift - inV) * dt * 0.8, 0.15, EXT.hole.depth);
      F.dist = HOLE.horiz; F.bear = HOLE.bear;
      if (!F.free && !F.wedge && !F.holeOut) {
        F.holeT += dt;
        if (F.depth < F.holeD0 - 1.0 || F.depth < 0.8) { F.holeOut = true; say('틈에서 띄웠다', 'ok'); }
        else if (F.holeT > 2) { F.holeOut = true; F.wedge = { t: 0, bear0: F.bear, T: wedgeT0() }; F.depth = EXT.hole.depth; say('틈으로 파고들었다', 'bad'); }
      }
    } else if (!F.jump && !F.wedge) F.dist = cl(F.dist + (outV + drift - inV) * dt, 1.5, capM);
    // 373 B 스풀 바닥(324) — 감아 둔 줄을 다 끌고 나가면 0.8초 뒤 끊긴다
    if (!HOLE.ready && outV > 0.05 && F.dist >= capM - 0.05) { F.spoolOutT = (F.spoolOutT ?? 0) + dt; if (F.spoolOutT > 0.8) F.pendingEnd = 'spool_out'; } else F.spoolOutT = 0;
    // 뜰채 · 턱 잡기 중 — 감지 못하니 대를 세워 고기를 끌어들이고, 대 방향으로 고개를 돌린다(지친 고기만 따라온다)
    if (LAND.mode === 'net' || LAND.mode === 'grip' || LAND.mode === 'gaff') {
      const tired = cl(st.subdue / 100, 0.2, 1), calm = st.pattern === 'none' ? 1 : 0;
      if (LAND.mode === 'net' || LAND.mode === 'gaff') {
        // 고기는 내민 테(갈고리) 쪽으로만 끌려온다 — 테보다 가까이 오지 않는다(테를 고기 앞에 두고 대로 머리를 테 위로 끌어들인다)
        const tgt = LAND.mode === 'gaff' ? LAND.G : LAND.C, hd = tgt ? Math.hypot(tgt.x - ORG.x, tgt.z - ORG.z) : 3;
        // 384 담근 뜰채 — 고기 앞 절반이 테 한가운데 위에 올 때까지 들어온다(그 자리에서 머문다 = 뜰 때)
        // 384(2) 담근 갸프 — 아가미 뒤(입에서 몸 길이 15%)가 갈고리 위에 올 때까지
        const dipped = LAND.dipOn && LAND.phase === 'out';
        // 384(2) 고기가 바깥을 보면(꼬리가 나 쪽) 몸이 입보다 가까이 있다 — 몸 축이 나를 향한 몫(kb)만큼 멈춤 자리를 옮긴다
        const mN = LAND.mouthNow, rx0 = mN ? mN.x - ORG.x : 0, rz0 = mN ? mN.z - ORG.z : 1, rl = Math.hypot(rx0, rz0) || 1, fl = Math.hypot(F.fwd.x, F.fwd.z) || 1;
        const kb = cl(-(F.fwd.x * rx0 + F.fwd.z * rz0) / (rl * fl), -1, 1);   // 1 = 머리가 나를 봄 · −1 = 꼬리가 나 쪽
        const stop = dipped ? hd - fishLen() * (LAND.mode === 'net' ? 0.25 : 0.15) * kb - (LAND.mode === 'net' ? 0.03 : 0) : hd - 0.35;
        F.dist = Math.max(Math.max(1.2, stop), F.dist - dt * 0.45 * tired * calm * (bEl > 40 ? 1 : dipped ? 0.6 : 0.35));   // 384 담근 테 · 갈고리 쪽으로는 대를 덜 세워도 버티는 몫(0.15m/s)보다 빨리 온다
        F.bear += wrap180(camYaw() + bYaw - F.bear) * (1 - Math.exp(-dt * 0.6 * tired * calm));   // 대가 가리키는 쪽으로 고개를 돌린다
      }
      F.depth = Math.min(F.depth, (LAND.mode === 'net' || LAND.mode === 'gaff') && LAND.dipOn ? 0.12 + (1 - tired) * 0.5 : 0.35 + (1 - tired) * 0.8);   // 384 담근 테 · 갈고리 위로는 지친 고기가 수면에 뜬다
    }
    F.outV = outV; F.reelGain = inV;
    // 방향 — 옆으로 달림 · 맞받아 눕히면 고개가 돈다
    const bear0 = F.bear;
    if (HOLE.ready) { /* 틈 속에서는 옆으로 달릴 데가 없다 */ }
    else if (st.pattern === 'lateral') F.bear += st.lateralDir * 7 / Math.max(1, F.dist / 18) * dt * (steerDir === -st.lateralDir ? 0.4 : 1);
    else F.bear = lerp(F.bear, F.bear - wrap180(F.bear - camYaw()) * 0.3, dt * 0.2);
    sideV = Math.abs(F.bear - bear0) * D2R * F.dist / Math.max(dt, 1e-3);
    // 수심(입) — 파고들면 깊이 · 바늘털이 전에 떠오름(예비 몸짓) · 지치면 떠서 눕는다
    let tD = F.rise > 0 ? 0.15 : st.pattern === 'dive' ? (s.shape === 'octo' ? 9 : 7) : st.pattern === 'jump' ? 0.3 : 0.6 + (1 - st.subdue / 100) * 1.6;
    if (netHeld && st.pattern === 'none') tD = Math.min(tD, 0.12 + (1 - cl(st.subdue / 100, 0.2, 1)) * 0.5);   // 384 담근 테 위로는 지친 고기가 수면에 뜬다
    if (!HOLE.ready && !F.wedge) F.depth = lerp(F.depth, tD, 1 - Math.exp(-dt * (st.pattern === 'dive' ? 1.2 : F.rise > 0 ? 6 : 0.8)));   // 382 처박힌 고기는 바닥 틈에 그대로
    if (!HOLE.ready && st.pattern === 'jump' && F.prevPattern !== 'jump' && !F.jump) F.rise = s.ceph ? 0.01 : 0.4;
    if (F.rise > 0) {
      F.rise -= dt;
      if (F.rise <= 0) {
        F.rise = 0;
        const [x, z] = worldAt(F.bear, F.dist), sy = surfAt(x, z);
        if (s.ceph) { F.inkT = 1.2; burst(x, z, 8, 0.5, s.lenM * 0.6); sfx('splashOut', 0.5, Math.sin((F.bear - camYaw()) * D2R), F.dist); }
        else {
          const hmax = Math.min(1.3, 0.35 + 0.6 * s.lenM), v0 = Math.sqrt(2 * 9.8 * hmax);
          F.jump = { pos: V(x, sy, z), vel: radial(F.bear).multiplyScalar(0.3 + Math.random() * 0.6).add(V(0, v0, 0)).add(V(Math.cos(F.bear * D2R), 0, Math.sin(F.bear * D2R)).multiplyScalar((Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.0))), t: 0 };   // 옆으로 비스듬히 솟아 호를 그린다
          VF?.c.cStart?.(Math.random() < 0.5 ? -1 : 1);   // 409 D — 뛰어오르는 순간 몸을 접었다 튕긴다
          burst(x, z, 26, 1.4, s.lenM); sfx('splashOut', s.lenM * 1.6, Math.sin((F.bear - camYaw()) * D2R), F.dist);
        }
      }
    }
    // 처박힘 — 파고드는 고기가 바위 틈 바닥(걸림 지도) 위에서 깊이 들어가면
    if (HOLE.ready) { if (!F.wedge && st.pattern === 'dive' && F.depth > EXT.hole.depth - 0.4 && Math.random() < dt * 0.15 * PERS[F.pers].dig) { F.wedge = { t: 0, bear0: F.bear, T: wedgeT0() }; say('틈으로 파고들었다', 'bad'); } }
    else if (!F.wedge && !F.jump && st.pattern === 'dive' && F.depth > 3.5) { const [x, z] = worldAt(F.bear, F.dist), sg = snagAt(x, z); if (sg && Math.random() < dt * 0.1 * sg * PERS[F.pers].dig) { F.wedge = { t: 0, bear0: F.bear, T: wedgeT0() }; F.depth = 7; } }
    F.prevPattern = st.pattern;
    if (st.event === 'landed') { if (!LAND.mode) liftOut(); }   // 다 끌어왔다 = 그대로 감아 들어 올림(뜰채 · 턱 잡기 중이면 그쪽이 끝낸다)
    else if (st.event !== 'none') endFight(st.event);
    else if (!LAND.mode && reeling && (HOLE.ready ? F.depth <= 0.45 : F.dist <= 2.0 || (P.foot && Math.hypot(...worldAt(F.bear, F.dist).map((v, i) => v - (i ? ORG.z : ORG.x))) <= 2.2))) liftOut();   // 발 앞에서 계속 감으면 그대로 들어 올림(감지 않으면 기다린다 — 뜰채 · 턱 잡기를 고를 틈)
  } else if (IN.down && F.bail) { F.bail = false; sfx('bail'); }

  // 손잡이 끝 · 겨눈 방향
  const butt = EYE.clone().addScaledVector(up, -0.4).addScaledVector(right, 0.15).addScaledVector(fwdH, 0.3);
  const aYaw = yaw + IN.rodYaw * D2R, aEl = IN.rodEl * D2R;
  AIM.set(Math.sin(aYaw) * Math.cos(aEl), Math.sin(aEl), -Math.cos(aYaw) * Math.cos(aEl));
  // 대를 겨드랑이에 끼움 — 뜰채를 두 손으로 거둬들일 때 · 들어 보일 때(손잡이 끝을 오른 겨드랑이에 · 대는 비스듬히 위로)
  LAND.tuck = lerp(LAND.tuck, ((LAND.mode === 'net' || LAND.mode === 'gaff') && (LAND.phase === 'retrieve' || LAND.phase === 'lift' || LAND.phase === 'untangle')) || LAND.mode === 'hold' || LAND.mode === 'grip' ? 1 : 0, 1 - Math.exp(-dt * 4));
  if (LAND.tuck > 0.01) {
    const tb = EYE.clone().addScaledVector(up, -0.5).addScaledVector(right, 0.22).addScaledVector(fwdH, -0.02);   // 오른 겨드랑이(눈보다 0.5m 아래)
    const ty = yaw + 40 * D2R, te = 36 * D2R, ta = V(Math.sin(ty) * Math.cos(te), Math.sin(te), -Math.cos(ty) * Math.cos(te));
    butt.lerp(tb, LAND.tuck); AIM.lerp(ta, LAND.tuck).normalize();
  }

  // 입(줄 끝) — 뛰는 중이면 공중의 그 자리, 아니면 거리 · 방향 · 수심
  let mouth = null, surf = 0;
  if (F.on && LAND.fishIn) { mouth = LAND.fishMouth.clone(); surf = surfAt(mouth.x, mouth.z); }
  else if (F.on) {
    if (F.jump) {
      const J = F.jump; if (!F.hold) { J.t += dt; J.vel.y -= 9.8 * dt; J.pos.addScaledVector(J.vel, dt); }   // F.hold = 검수용 멈춤
      const sy = surfAt(J.pos.x, J.pos.z);
      if (J.pos.y < sy && J.vel.y < 0 && J.t > 0.15) {
        burst(J.pos.x, J.pos.z, 34, 1.7, s.lenM); sfx('splashIn', s.lenM * 1.6, Math.sin((F.bear - camYaw()) * D2R), F.dist);
        const dx = J.pos.x - c0.x, dz = J.pos.z - c0.z; F.bear = Math.atan2(dx, -dz) / D2R; F.dist = Math.hypot(dx, dz); F.depth = 0.6; F.jump = null;
      }
    }
    if (F.jump) { mouth = F.jump.pos.clone(); surf = surfAt(mouth.x, mouth.z); }
    else { const [x, z] = worldAt(F.bear, F.dist); surf = surfAt(x, z); mouth = V(x, surf - F.depth, z); }
  }

  // 줄이 대 끝에 거는 힘 — 장력(core 요구 장력 · 드랙이 넘지 못하게 막음) × 맥박(머리 흔들기 · 꼬리 · 분사) · 챔질 순간 충격
  const tipPrev = rodPt(RN);
  let T = 0, E = null;
  if (F.on && LAND.fishIn) { T = 0.05; E = mouth.clone(); }
  else if (F.on) {
    const p = s.pulse, vig = cl(F.last?.thrustGate ?? 1, 0.2, 1.5);
    F.ph += dt * p.hz * (0.8 + 0.4 * vig) * Math.PI * 2;
    let pul = p.amp * vig * Math.pow(Math.max(0, Math.sin(F.ph)), p.sharp);
    if (p.kick && Math.random() < dt * p.kick * vig) F.kickT = 0.28;
    if (F.kickT > 0) { F.kickT -= dt; pul += 0.55 * vig * Math.abs(Math.sin(F.kickT * 45)); }
    if (F.jump) pul += 0.5 * Math.abs(Math.sin(F.jump.t * 38));
    const cap = F.bail ? 0.04 : dragKg();
    pul *= F.env ?? 1;
    T = Math.min((F.st?.demandKg ?? 0.3) * (1 + pul), cap);
    if (F.wedge) { F.wedge.T = holdT(F.wedge, reeling, cap, dt); T = F.wedge.T; if (reeling && T >= cap - 1e-3) outV = 0.15; }
    if (F.jolt > 0) { F.jolt -= dt; T = Math.max(T, cap * 1.3); }
    // 줄이 물에 드는 자리 — 대 끝에서 입으로 곧게 그은 줄이 수면을 지나는 곳
    if (mouth.y >= surf) E = mouth.clone();
    else { const k = (tipPrev.y - surf) / Math.max(0.01, tipPrev.y - mouth.y); E = tipPrev.clone().lerp(mouth, cl(k, 0, 1)); }
  } else {
    const RS = F.rigSnag;
    let rigT = 0;
    const holding = LAND.mode === 'hold' && LAND.holdMouth;
    if (!RS && !(F.endT > 0 && F.endE) && !holding) rigT = HOLE.ready ? holeRig(dt) : EXT.rig ? rigFromGame(tipPrev) : rigStep(dt, tipPrev, IN.down && !F.bail && P.lock <= 0);
    // 381 A 게임이 「걸렸다」를 정한다(여 위를 끌린 거리 · 바닥 · 구멍) — 엔진은 그 자리에 채비를 박고 풀림 · 끊김을 손동작으로 낸다
    if (EXT.snag && !RS && !F.on && !(F.endT > 0) && RIG.set) F.rigSnag = { x: RIG.x, z: RIG.z, T: 0 };
    else if (RS && EXT.snag === false) F.rigSnag = null;
    const [x, z] = RS ? [RS.x, RS.z] : [RIG.x, RIG.z];
    E = holding ? LAND.holdMouth.clone() : HOLE.ready ? V(x, holeY() + 0.01, z) : V(x, surfAt(x, z) + 0.02 - Math.min(0.06, RIG.Tn * 0.04) - (EXT.floatSink ?? 0), z);   // 들어 보이는 동안 줄은 고기 입의 바늘로
    if (RS) {
      // 채비 밑걸림 — 봉돌이 바닥에 걸려 찌가 끌려 들어감 · 감으면 죽은 무게(맥박 없음) · 대를 위아래로 흔들거나 늦춰 기다림 · 계속 당기면 끊김
      const rl = IN.down && !F.bail && P.lock <= 0; reeling = rl;
      RS.T = holdT(RS, rl, dragKg(), dt); T = RS.T; crankV = rl ? O.reelSpd * (T >= dragKg() - 1e-3 ? 1 : 0.1) : 0;
      E.y -= 0.25 + 0.3 * cl(T, 0, 1);
      const dEl = Math.abs(IN.rodEl - (RS.lastEl ?? IN.rodEl)); RS.lastEl = IN.rodEl; RS.shake = (RS.shake ?? 0) * Math.exp(-dt * 3) + dEl;
      if (RS.shake > 40 && !rl) { RS.shake = 0; if (Math.random() < 0.22) { F.rigSnag = null; say('흔들자 채비가 빠졌다', 'ok'); sfx('detent', 0.2); if (DOM) logRow('밑걸림 풀림 — 대를 흔들어 뺌'); env.on?.('snag', { res: 'free', how: 'shake' }); } }
      if (F.rigSnag && !rl && (F.bail || T < 0.2) && Math.random() < dt * 0.03) { F.rigSnag = null; say('늦추고 기다리자 채비가 빠졌다', 'ok'); if (DOM) logRow('밑걸림 풀림 — 늦추고 기다려 빠짐'); env.on?.('snag', { res: 'free', how: 'wait' }); }
      if (F.rigSnag && rl && T >= dragKg() - 1e-3) { RS.pull = (RS.pull ?? 0) + dt; outV = 0.12; if (RS.pull > 4) {
        // 드랙만으로는 안 끊긴다 — 줄을 손에 감아 당긴 셈. 가장 약한 곳(세기 × 마모 × 매듭 × 제품 편차)이 끊어진다
        snagCut(E);
      } }
    }
    else if (F.endT > 0 && F.endE) {
      F.endT -= dt;
      if (F.endEv === 'hook_bent') F.endE = EYE.clone().addScaledVector(fwdH, 0.55).addScaledVector(up, -0.16).addScaledVector(right, -0.08);   // 감아 들인 채비 끝을 눈앞에서 본다
      E = F.endE; T = F.endEv === 'hook_bent' ? 0.02 : 0; if (F.endT <= 0) RIG.set = false;
    }
    else if (holding) T = 0.03;
    else { T = rigT + 0.008 * Math.sin(simT * 1.1) + (EXT.tipKg ?? 0); reeling = IN.down && !F.bail && P.lock <= 0; crankV = reeling ? O.reelSpd : 0; inV = reeling && !HOLE.ready ? O.reelSpd : 0; }   // 찌 · 채비 무게 + 줄 장력 + 너울
  }
  F.entry = E;
  // 줄이 테트라포드 · 사석에 닿음 — 물 위 줄(대 끝 → 물에 든 자리) · 물속 줄(→ 입)
  const cTop = contactOnSeg(tipPrev, E), cUW = F.on && mouth && mouth.y < surf ? contactOnSeg(E, mouth) : null;
  F.rub = !!(F.on && !HOLE.ready && (cTop || cUW)); F.rubTop = HOLE.ready ? null : cTop; F.rubUW = HOLE.ready ? null : cUW;
  const pullTo = cTop && !HOLE.ready ? cTop.p : E;
  FV.subVectors(pullTo, tipPrev).normalize();
  // 374(2) 대의 완충 — 대(ROD.b)와 대 끝에서 나가는 줄(FV)의 각. 곧게 겨누면(12° 아래) 0 · 50° 넘게 휘면 1 → core 몸부림 몫(곧게 겨눔 = 줄이 터지는 대표 실수)
  //   줄 방향은 고기 입 쪽(팽팽해지면 힘이 그쪽으로 간다 · 늘어진 줄이 물에 드는 자리는 대 발밑이라 쓰지 않는다) — 테트라포드에 걸쳤으면 걸친 자리
  if (F.on) { const to = cTop ? cTop.p : mouth ?? pullTo; _cv.subVectors(to, tipPrev).normalize(); F.cushion = cl((Math.acos(cl(ROD.b.dot(_cv), -1, 1)) / D2R - 12) / 38, 0, 1); } else F.cushion = 1;
  // 374(2) 옆 달림 — 달리는 쪽(25° 앞)으로 가면 줄이 테트라포드 · 사석에 닿는가(0.5초마다) → 안내 한마디가 「반대로」 · 「따라」를 고른다
  if (F.on && F.st?.pattern === 'lateral') {
    F.latT = (F.latT ?? 0) - dt;
    if (F.latT <= 0) {
      F.latT = 0.5;
      const [lx, lz] = worldAt(F.bear + F.st.lateralDir * 25, F.dist), ls = surfAt(lx, lz);
      F.latBlock = !!(contactOnSeg(tipPrev, V(lx, ls, lz)) || (E && contactOnSeg(E, V(lx, ls - Math.max(0.5, F.depth), lz))));
    }
  } else { F.latBlock = false; F.latT = 0; }
  if (F.rub) {
    // 쓸림 — 장력 × 줄이 움직일 때(미끄러짐 · 감기 · 옆 달림) · 입에서 3m 안이면 목줄, 밖이면 원줄
    const moving = slip > 0 || inV > 0 || sideV > 0.5 || F.wedge ? 1 : 0.35;
    const nearMouth = cUW && mouth && cUW.p.distanceTo(mouth) < 3;
    const add = dt * (0.012 + 0.11 * cl(T / s.line, 0, 1.2)) * moving;
    if (nearMouth) F.wearLeader = (F.wearLeader ?? 0) + add * 1.4; else F.wearMain = (F.wearMain ?? 0) + add;
    T *= 0.85;   // 마찰 — 대 끝까지 오는 힘이 준다
    if ((F.wearLeader ?? 0) >= 1) { F.wearLeader = 0; endFight('wedge_break'); }
    else if ((F.wearMain ?? 0) >= 1) { F.wearMain = 0; endFight('rub_break'); }
  }
  if (F.wedge && (F.wedge.T ?? 0) > dragKg() * 0.45) { F.wearLeader = (F.wearLeader ?? 0) + dt * (0.05 + 0.1 * cl(F.wedge.T / s.line, 0, 1)); if (F.wearLeader >= 1) { F.wearLeader = 0; endFight('wedge_break'); } }
  if (F.on && (EXT.rodPowerKg ?? 0) > 0) {
    const over = T / EXT.rodPowerKg;
    if (over > 1 && Math.random() < dt * (over - 1) * 8) sfx('creak');
    F.rodOver = over > 1.4 ? (F.rodOver ?? 0) + dt : Math.max(0, (F.rodOver ?? 0) - dt);
    if (F.rodOver > 2 && Math.random() < dt * 0.08) F.pendingEnd = 'rod_snap';   // 사용자 「실제로 초릿대가 나가는 일은 잘 없음」 — 1.4배를 2초 넘게 버틸 때 초당 8%
  }
  const slack = 1 - cl(T / 0.25, 0, 1);
  FV.y -= slack * 0.6; FV.normalize().multiplyScalar(T);
  // 대 · 팔 — 4걸음으로 나눠 푼다
  const H = Math.min(dt, 0.05) / 4;
  for (let i = 0; i < 4; i++) rodStep(H, butt, FV, AIM);
  rodGeom(butt);

  // 대 그리기
  const pts = Array.from({ length: RN + 1 }, (_, i) => rodPt(i));
  const tremble = O.cue !== 'bend' && tension > 0.85 ? (tension - 0.85) * 0.05 : 0;
  if (tremble) for (let i = Math.floor(RN * 0.6); i <= RN; i++) pts[i].add(V((Math.random() - 0.5) * tremble, (Math.random() - 0.5) * tremble, (Math.random() - 0.5) * tremble).multiplyScalar(i / RN));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = V(0, 1, 0);
  for (let i = 0; i < RN; i++) {
    const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), len = d.length();
    const r = lerp(0.011, 0.0022, i / RN);
    q.setFromUnitVectors(Y, d.clone().normalize());
    m4.compose(a.clone().addScaledVector(d, 0.5), q, V(r, len, r)); rig.rod.setMatrixAt(i, m4);
  }
  rig.rod.instanceMatrix.needsUpdate = true;
  rig.rodLine.geometry.setFromPoints(pts);
  const d0 = ROD.b.clone(), tip = pts[RN];
  rig.grip.position.copy(pts[0]).addScaledVector(d0, 0.21); rig.grip.quaternion.setFromUnitVectors(Y, d0);
  // 릴 — 손잡이 위 0.3m · 대 아래로 매달림 · 앞이 대 끝 쪽
  const seat = pts[0].clone().addScaledVector(d0, 0.3);
  const rRight = d0.clone().cross(up).normalize(), rDown = rRight.clone().cross(d0).normalize().negate();
  rig.reel.position.copy(seat);
  rig.reel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rRight, rDown.clone().negate(), d0.clone().negate()));
  const crankRev = crankV / 0.8;   // 한 바퀴 0.8m(2500번 · 기어비 5.2) · 382 핸들은 감는 빠르기대로 돈다(스풀이 헛돌아도)
  crank += dt * crankRev * Math.PI * 2;
  rig.handle.rotation.x = -crank;   // 374 감는 쪽 — 손잡이가 위에서 대 끝 쪽(앞)으로 넘어가 아래로 내려오고 몸 쪽으로 돌아온다(사용자 「몸쪽에서 앞으로 · 위에서 아래로」 — 전에는 위에서 몸 쪽으로 거꾸로 돌았다)
  rig.bail.rotation.set(F.bail ? -1.25 : 0, 0, Math.PI / 2);
  rig.knob.rotation.z = F.notch * 0.5;
  // 가이드 — 대 밑(릴 쪽)으로 매달린 고리 · 줄은 고리 사이를 곧게 지난다
  const GI = [4, 7, 9, 12, 14, 16], gpts = [];
  GI.forEach((gi, k) => {
    const a = pts[gi], sd = pts[gi + 1].clone().sub(a).normalize(), dn = rDown.clone().addScaledVector(sd, -rDown.dot(sd)).normalize();
    const hgt = lerp(0.055, 0.012, k / 5), c = a.clone().addScaledVector(dn, hgt);
    q.setFromUnitVectors(V(0, 0, 1), sd); const rr = lerp(0.022, 0.006, k / 5); m4.compose(c, q, V(rr, rr, rr)); rig.guides.setMatrixAt(k, m4);
    gpts.push(c);
  });
  rig.guides.instanceMatrix.needsUpdate = true;
  rig.reel.updateMatrixWorld();
  const spoolW = V(0, -0.064, -0.067).applyMatrix4(rig.reel.matrixWorld);
  // 베일이 열려 줄이 풀려 나갈 때 — 스풀 테두리에서 고리째 벗겨진 줄이 첫 가이드까지 나선으로 흔들리며 빨려 나간다(약하게)
  // 373 B 스풀에 남은 줄 — 나간 줄(싸움 거리 · 흘린 줄)만큼 바깥 띠부터 사라진다
  { const capM = EXT.spoolCapM ?? 300, used = F.on ? F.dist : RIG.set ? RIG.L : 0, fr = cl(1 - used / capM, 0, 1);
    rig.spoolBands.forEach((m, i) => { m.visible = fr > [0.02, 0.36, 0.7][i]; }); }
  const twist = EXT.twist ?? 0;
  if ((F.bail && outV > 0.25) || (twist > 0.05 && outV > 0.05)) {
    F.coil = (F.coil ?? 0) + dt * Math.min(outV * 5, 8);
    const g0 = gpts[0], ax = g0.clone().sub(spoolW), L0 = ax.length(); ax.normalize();
    const u = ax.clone().cross(rRight).normalize(), w = ax.clone().cross(u).normalize();
    const amp = F.bail ? Math.min(1, outV / 3) : Math.min(1, 0.3 + twist), coil = [];   // 꼬인 줄은 드랙이 줄을 내줄 때도 고리를 짓는다
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, rr = (0.024 * Math.pow(1 - t, 1.3) + 0.003 * Math.sin(Math.PI * t)) * (0.55 + 0.45 * amp), ph = F.coil + t * Math.PI * 2 * 2.5;
      coil.push(spoolW.clone().addScaledVector(ax, L0 * t).addScaledVector(u, Math.cos(ph) * rr).addScaledVector(w, Math.sin(ph) * rr));
    }
    const mid = gpts[0].clone().lerp(gpts[1], 0.5).addScaledVector(u, Math.cos(F.coil * 1.3) * 0.005 * amp).addScaledVector(w, Math.sin(F.coil * 1.3) * 0.005 * amp);
    rig.lineIn.geometry.setFromPoints([...coil, mid, ...gpts.slice(1), tip]);
  } else rig.lineIn.geometry.setFromPoints([spoolW, ...gpts, tip]);
  // 손 · 소매
  const gripPt = pts[0].clone().addScaledVector(d0, 0.3);
  // 대 쥔 오른손 — 릴 다리를 가운데 · 약지 사이에 끼고 대를 감아쥔다(손은 대 아래 · 손등은 아래 바깥 · 엄지는 대 끝 쪽)
  //   대를 겨드랑이에 끼운 동안은 대 앞쪽(손잡이 끝에서 0.6m)을 가볍게 쥔다 — 릴 자리를 쥐면 손이 눈앞으로 올라와 화면을 덮는다
  const gripAt = pts[0].clone().addScaledVector(d0, lerp(0.3, 0.6, LAND.tuck));
  //   372(8) 낚시 쥐기 — 손바닥은 대 오른쪽에 붙고 손등은 바깥(오른쪽 조금 위) · 엄지는 대 위에 눕혀 끝 쪽 · 대는 손바닥을 비스듬히(검지 뿌리 → 손바닥 아래)
  //   372(8) 둘째 판 — 주먹은 대를 따라 앞으로(엄지 위 · 손등은 대의 오른쪽 수평) · 아래팔이 손을 따라 함께 돈다
  //   (첫 판은 손등을 늘 눈 쪽으로 돌리고 팔꿈치를 옆구리에 묶어, 대를 오른쪽으로 돌리면 손목이 옆으로 90° 가까이 꺾였다)
  //   φ 55° = 대가 손바닥을 비스듬히 지나 대 뒤끝이 아래팔 밑으로 — 대를 45° 세우면 아래팔이 거의 수평
  const rodBack = d0.clone().cross(up); if (rodBack.lengthSq() < 1e-4) rodBack.copy(rRight); rodBack.normalize();
  gripAround(rig.vhR, gripAt, d0, rodBack, dt, 'grip', 55, 0.017, -8.4, 'rod', rDown.clone().negate());
  // 팔꿈치 — 옆구리 앞 아래(팔뚝이 카메라 코앞을 가로지르지 않게)
  const elbowR = EYE.clone().addScaledVector(up, -0.66).addScaledVector(right, 0.32).addScaledVector(fwdH, 0.14);
  armTo(rig.vhR, elbowR, 0.054, true);
  // 감는 왼손 — 핸들 손잡이를 엄지 · 검지로 집고 나머지는 가볍게 말아 쥔다(손등은 바깥 왼쪽 · 손가락은 아래 앞으로)
  rig.handleKnob.updateMatrixWorld();
  const knobW = new THREE.Vector3().setFromMatrixPosition(rig.handleKnob.matrixWorld);
  const elbowL = EYE.clone().addScaledVector(up, -0.66).addScaledVector(right, -0.24).addScaledVector(fwdH, 0.16);
  if (((CH.th && CH.th.t < CHUM_HAND_S) || CH.charge) && !LAND.mode) chumHand(dt, { up, right, fwdH, knobW });   // 405 빈 손이 주걱을 든다
  else {
    CH.ladle.visible = false;
    // 409(9) 손잡이는 축 둘레로 돌아도 쥔 모양이 같다 — 손가락은 팔꿈치 쪽에서 손잡이로 뻗는다(옛 손은 늘 대 아래를 봐 손목이 114°까지 꺾였다)
    const from = shoulderW(true).addScaledVector(BODY.up, -0.24).addScaledVector(BODY.right, -0.07).addScaledVector(BODY.fwd, 0.08);
    placeHand(rig.vhL, 'pinch', 'pinch', knobW, knobW.clone().sub(from).normalize().addScaledVector(rDown, 0.35), rRight.clone().negate(), dt);
    armTo(rig.vhL, elbowL, 0.05);
  }
  landStep(dt, { up, right, fwdH, yaw, mouth, surf, elbowL, elbowR, rRight });

  // 줄 — 대 끝 → 물에 든 자리(느슨할수록 처지고 바람에 배가 진다) → 물속(흐리게 비쳐 보임) → 입
  const lp = [], len = tip.distanceTo(E);
  const rigSlack = cl(RIG.slack, 0, 4);
  const sag = F.on ? len * (0.05 * slack + 0.004) + 0.04 : F.endT > 0 ? len * 0.12 + 0.04 : len * 0.004 + rigSlack * 0.35 + 0.04;
  const wind = waterU.uWind.value, windSide = V(wind.y, 0, -wind.x).multiplyScalar(F.on ? len * 0.025 * slack : len * 0.004 * windMs() * cl(rigSlack / 1.5, 0.1, 1));
  if (F.rubTop) { for (let i = 0; i <= 32; i++) { const t = i / 32, a = t < 0.5 ? tip.clone().lerp(F.rubTop.p, t * 2) : F.rubTop.p.clone().lerp(E, t * 2 - 1); lp.push(a); } }
  else if (rdFree()) rdMainPts(tip, E, lp);
  else for (let i = 0; i <= 32; i++) { const t = i / 32, k = 4 * t * (1 - t); lp.push(tip.clone().lerp(E, t).add(V(0, -sag * k, 0)).addScaledVector(windSide, k)); }
  rig.line.geometry.setFromPoints(lp);
  drawFlowViz();
  if (DOM && IN.aim) {   // 406 — 고리는 마우스 쪽으로, 누른 만큼 발치에서 나간다
    IN.chumHold = (IN.chumHold ?? 0) + dt;
    const g = waterPick(IN.mx, IN.my);
    if (g && C4.chumChargeOf) {
      const { power01, over01 } = C4.chumChargeOf(IN.chumHold), m = C4.chumThrowDistance(power01, over01, C4.chumScoopSpec(O.chumScoop ?? 'chum_scoop_basic'), 12), l = Math.hypot(g.x, g.d) || 1;
      EXT.chumAim = { d: g.d / l * m, x: g.x / l * m, ok: over01 < 0.05, over: over01, power: power01 };
    } else EXT.chumAim = null;
  }
  chumDraw(dt);   // 405 밑밥
  rig.line.material.color.setHex(O.cue !== 'bend' && tension > 0.92 && (simT * 20) % 2 < 1 ? 0xffffff : 0xd8e0e6);
  rig.lineUW.visible = !!(F.on && mouth && mouth.y < surf);
  if (!F.on && !LAND.mode && !F.rigSnag && !(F.endT > 0)) {
    // 찌 → 봉돌(물속) — 비쳐 보이게. 가라앉는 동안은 짧고, 다 내려가면 속조류에 밀려 비스듬히
    const sY = HOLE.ready ? holeY() : surfAt(RIG.x, RIG.z), S0 = V(RIG.sx, sY - RIG.sd, RIG.sz);
    rig.lineUW.visible = RIG.sd > 0.2;
    if (rig.lineUW.visible && rdFree()) rig.lineUW.geometry.setFromPoints(rdUnderPts(E, sY));   // 383 물속 — 찌 · 목줄 · 봉돌 · 미끼(봉돌 채비는 물에 든 원줄부터)
    else if (rig.lineUW.visible) rig.lineUW.geometry.setFromPoints(Array.from({ length: 9 }, (_, i) => projectUW(E.clone().lerp(S0, i / 8).add(V(0, -0.02, 0)), sY)));
  }
  else if (rig.lineUW.visible) rig.lineUW.geometry.setFromPoints(Array.from({ length: 9 }, (_, i) => { const t = i / 8, q2 = F.rubUW ? (t < 0.5 ? E.clone().lerp(F.rubUW.p, t * 2) : F.rubUW.p.clone().lerp(mouth, t * 2 - 1)) : E.clone().lerp(mouth, t); return projectUW(q2, surf); }));

  // 펴진 바늘(373 B)
  bentHook.visible = F.endEv === 'hook_bent' && F.endT > 0 && !!E;
  if (bentHook.visible) { bentHook.position.copy(E); bentHook.rotation.set(0, simT * 0.8, 0.2 * Math.sin(simT * 2)); bentHook.scale.setScalar(1.6); }
  // 찌
  rig.float.visible = !HOLE.ready && rigKind() !== 'sinker' && !F.on && !(F.endT > 0 && !F.rigSnag) && LAND.mode !== 'hold';   // 381 B 구멍 채비는 봉돌 · 바늘뿐
  if (rig.float.visible) {
    // 봉돌이 가라앉기 전엔 찌가 누워 있다가 서고 · 줄에 끌리면 대 쪽으로 기울며 잠긴다
    rig.float.position.copy(E);
    const lie = F.rigSnag ? 0.3 : 1.35 * (1 - cl((RIG.settle - 0.25) / 0.6, 0, 1)), pull = Math.min(0.7, RIG.Tn * 0.45);
    const ax = V(RIG.uz, 0, -RIG.ux); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0);
    rig.float.quaternion.setFromAxisAngle(ax.normalize(), -(lie + pull) + Math.sin(simT * 1.7) * 0.12);
  }

  // 고기 몸 — 입이 줄 끝 · 앞(대가리)은 헤엄치는 쪽, 끌려올 때는 낚시꾼 쪽 · 파고들면 머리를 숙이고 · 옆으로 달리면 기울고 · 지치면 눕는다
  if (F.on && mouth) {
    const st = F.st, rad = radial(F.bear);
    let fT, rollT = 0;
    if (LAND.fishIn) { fT = LAND.u.clone().negate(); rollT = 1.4 + Math.sin(simT * 7) * 0.15; }   // 그물 속 — 옆으로 누워 퍼덕임
    else if (F.jump) { fT = F.jump.vel.clone().normalize(); rollT = Math.sin(F.jump.t * 38) * 0.8; }
    else if (s.ceph) { fT = rad.clone().negate().add(V(0, 0.15, 0)).normalize(); rollT = 0; }   // 두족류 = 다리(에기)가 줄 쪽 · 몸은 뒤로 물을 뿜으며 끌려감
    else if (F.wedge) fT = rad.clone().multiplyScalar(0.5).add(V(0, -0.86, 0)).normalize();
    else if (st?.pattern === 'dive') fT = rad.clone().multiplyScalar(0.82).add(V(0, -0.57, 0)).normalize();
    else if (st?.pattern === 'lateral') { fT = V(Math.cos(F.bear * D2R), 0, Math.sin(F.bear * D2R)).multiplyScalar(st.lateralDir).addScaledVector(rad, 0.35).normalize(); rollT = 0.35 * st.lateralDir; }
    else if (slip > 0 || F.bail || F.rise > 0) fT = rad.clone().add(V(0, F.rise > 0 ? 0.8 : -0.1, 0)).normalize();
    else { fT = rad.clone().negate().add(V(0, 0.2, 0)).normalize(); if ((st?.subdue ?? 0) > 70 && F.depth < 1.3 && s.shape !== 'flat') rollT = 1.25; }
    F.fwd.lerp(fT, 1 - Math.exp(-dt * (F.jump ? 12 : 3.5))).normalize();
    F.roll = lerp(F.roll, rollT, 1 - Math.exp(-dt * (F.jump ? 14 : 3)));
    const X = F.fwd.clone(), Zs = X.clone().cross(up); if (Zs.lengthSq() < 1e-4) Zs.set(1, 0, 0); Zs.normalize();
    const Yv = Zs.clone().cross(X).normalize();
    Yv.applyAxisAngle(X, F.roll); Zs.applyAxisAngle(X, F.roll);
    // 크기 과장은 멀 때만 — 가까이 오면(랜딩 거리) 실제 크기로 줄어 뜰채 · 손과 맞는다
    const near = LAND.fishIn ? 0 : cl((F.dist - 3) / 9, 0, 1) * cl((3.5 - F.depth) / 2, 0, 1),   // 382 깊이 든 고기(파고듦 · 처박힘)는 과장 없이 — 꼬리가 수면 위로 솟지 않게
      above = F.jump ? 0.9 : 1, scl = fishLen() * lerp(1, O.shadowX ?? 2.5, near) * above;
    // 줄이 매이는 자리 = 바늘 걸린 자리 — 입가면 몸을 그만큼 비켜 놓아 줄이 턱 옆으로 든다
    const hp = F.hpos ? HPOS[F.hpos] : HPOS.lip, side = F.hside ?? 1;
    const att = X.clone().multiplyScalar(hp.at[0] * scl).addScaledVector(Yv, hp.at[1] * scl).addScaledVector(Zs, hp.at[2] * scl * side);
    fishMesh.matrixAutoUpdate = false;
    fishMesh.matrix.makeBasis(X, Yv, Zs).scale(V(scl, scl, scl)).setPosition(mouth.clone().sub(att));
    hookGlint.visible = !!(F.hpos && hp.glint && mouth.y > surf - 0.02);
    if (hookGlint.visible) { hookGlint.position.copy(mouth).addScaledVector(X, 0.012 * scl); hookGlint.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Zs, Yv)); hookGlint.scale.setScalar(0.014 * scl); }
    fishMesh.matrixWorldNeedsUpdate = true;
    fishMat.uniforms.uSurf.value = surf;
    // 373 B 무리 걸림 — 카드 채비 윗바늘마다 한 마리씩, 줄을 따라 대 쪽으로 줄줄이 매달려 퍼덕인다
    const ex = EXT.extras ?? [];
    const dirL = tipPrev.clone().sub(mouth).normalize();
    for (let i = 0; i < ex.length; i++) {
      const m = extraMesh(i, ex[i].shape);
      m.visible = !LAND.fishIn;
      const k = ex[i].lenM / Math.max(0.05, fishLen()), sc = scl * k;
      const wig = Math.sin(simT * (6 + i) + i * 1.7);
      const Xe = X.clone().applyAxisAngle(up, wig * 0.45).normalize(), Ze = Xe.clone().cross(up); if (Ze.lengthSq() < 1e-4) Ze.set(1, 0, 0); Ze.normalize();
      const Ye = Ze.clone().cross(Xe).normalize();
      const pE = mouth.clone().addScaledVector(dirL, (0.32 + 0.3 * i) * Math.max(1, scl / 0.4)).addScaledVector(Ze, 0.06 * wig);
      m.matrixAutoUpdate = false; m.matrix.makeBasis(Xe, Ye, Ze).scale(V(sc, sc, sc)).setPosition(pE); m.matrixWorldNeedsUpdate = true;
    }
    for (let i = ex.length; i < extraFish.length; i++) extraFish[i].visible = false;
    fishMat.uniforms.uClar.value = (O.weather === 'rain' ? 0.6 : 1) * (0.55 + 0.45 * (1 - nightK));
    // V자 물결 · 끓어오름(얕게 빨리 · 방향을 틀 때)
    if (!F.jump && F.depth < 1 && (slip > 0.2 || st?.pattern === 'lateral') && Math.random() < dt * 14) splash.list.push({ x: mouth.x + (Math.random() - 0.5) * 0.4, y: surf + 0.05, z: mouth.z + (Math.random() - 0.5) * 0.4, vx: 0, vy: 0.4, vz: 0, life: 0.6 });
    if (!F.jump && F.depth < 0.9 && Math.random() < dt * 0.9) ring(mouth.x, mouth.z, 0.2 * s.lenM * 2, 1.2);
    // 먹물
    if (F.inkT > 0) { F.inkT -= dt; if (Math.random() < dt * 40) ink.list.push({ x: mouth.x + (Math.random() - 0.5) * 0.3, z: mouth.z + (Math.random() - 0.5) * 0.3, r: 0, a: Math.random() * 6.28, life: 3 }); }
  }
  // 물보라 · 먹물 · 고리
  const sl = splash.list;
  for (let i = sl.length - 1; i >= 0; i--) { const a = sl[i]; a.vy -= 9.8 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; a.life -= dt; if (a.life <= 0 || a.y < surfAt(a.x, a.z) - 0.2) sl.splice(i, 1); }
  for (let i = 0; i < splash.N; i++) { const a = sl[i]; splash.P[i * 3] = a ? a.x : 0; splash.P[i * 3 + 1] = a ? a.y : -999; splash.P[i * 3 + 2] = a ? a.z : 0; }
  splash.g.attributes.position.needsUpdate = true;
  const il = ink.list;
  for (let i = il.length - 1; i >= 0; i--) { const a = il[i]; a.r += dt * 0.5; a.life -= dt; if (a.life <= 0) il.splice(i, 1); }
  for (let i = 0; i < ink.N; i++) { const a = il[i]; ink.P[i * 3] = a ? a.x + Math.cos(a.a) * a.r : 0; ink.P[i * 3 + 1] = a ? surfAt(a.x, a.z) + 0.06 : -999; ink.P[i * 3 + 2] = a ? a.z + Math.sin(a.a) * a.r : 0; }
  ink.g.attributes.position.needsUpdate = true;
  rings.forEach((g) => { if (g.t >= 1) { g.l.visible = false; return; } g.t += dt / 1.4; const r = g.r0 + g.grow * g.t; g.l.position.set(g.x, surfAt(g.x, g.z) + 0.04, g.z); g.l.scale.set(r, 1, r); g.l.material.opacity = 0.8 * (1 - g.t); });

  // 배 · 부표 오르내림
  for (const b of boats) {
    const h = surfAt(b.x, b.z);
    m4.compose(V(b.x, h + (b.kind === 'buoy' ? 0.15 : 0), b.z), q.setFromEuler(new THREE.Euler(Math.sin(simT + b.x) * 0.04 * O.wave, b.yaw, 0)), V(1, 1, 1));
    for (const m of b.mesh) { if (m) { m.setMatrixAt(b.i, m4); m.instanceMatrix.needsUpdate = true; } }
  }
  stepTraffic(dt);   // 398 운항하는 배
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
  const bendLoad = cl(T / s.rodKg, 0, 1.5);
  soundTick(dt, { twist: EXT.twist ?? 0, bail: F.bail, outV, reeling, crankRev, load: cl(T / Math.max(0.1, dragKg()), 0, 1), tension, bend: bendLoad, sideV, swellH: surfAt(c0.fx, c0.fz) });
  const hideRig = (LAND.mode === 'hold' && EXT.inspect) || EXT.bare ? [rig.rod, rig.rodLine, rig.guides, rig.grip, rig.reel, rig.vhR?.root, rig.vhL?.root, rig.armR, rig.armL, rig.upperR, rig.upperL, rig.elbowR, rig.elbowL, rig.oleR, rig.oleL, rig.cuffR, rig.cuffL, rig.line, rig.lineIn, rig.lineUW, rig.float].filter((o) => o && o.visible) : [];
  hideRig.forEach((o) => { o.visible = false; });
  // 409 D — 복셀 고기: 옛 몸의 자리 · 자세를 받아 그 자리에 그리고, 그리는 동안만 옛 몸을 감춘다
  const fishShown = fishMesh.visible;
  if (VF) { stepVoxFish(dt); fishVoxG.matrix.copy(fishMesh.matrix); fishVoxG.matrixWorldNeedsUpdate = true; fishVoxG.visible = fishShown; fishMesh.visible = false; }
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  if (VF) fishMesh.visible = fishShown;
  hideRig.forEach((o) => { o.visible = true; });
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  { const n = (v) => { const [x, y, z] = toScreen(v); return z < 1 ? [x / IW, y / IH] : null; }; SCR.reel = n(seat); SCR.tip = n(tip); SCR.float = rig.float.visible ? n(rig.float.position) : null; SCR.tension = tension; SCR.slip = slip; SCR.reelSlip = reelSlip; SCR.tipKg = T; SCR.lineM = F.on ? (HOLE.ready ? F.depth : F.dist) : RIG.set ? RIG.L : 0; SCR.hole = HOLE.ready ? { depth: HOLE.hd, L: HOLE.L, onBottom: HOLE.onBottom, touched: HOLE.touched, taps: HOLE.taps } : null; SCR.hold = LAND.mode === 'hold' && LAND.holdMouth ? n(LAND.holdMouth) : null; }
  if (!DOM) { O.tutor = !!EXT.tutor; O.cue = EXT.assist ? 'arc' : 'tremble'; SCR.word = EXT.tutor ? tutWord(tension, slip) : null; }
  const tut = DOM ? tutorState(tension, slip, free) : SCR.word;
  if (DOM || EXT.assist || EXT.tutor) drawOverlay(seat, tip, tension, tut);
  const hz = [];
  if (SW.inc >= 0) hz.push({ k: 'wave', blink: true }); else if (free < O.wave * 1.7 + 0.5) hz.push({ k: 'wave' });
  if (P.foot && (P.wet > 0.45 || (nightK > 0.5 && (O.shoe ?? 'sneaker') === 'sneaker'))) hz.push({ k: 'slip' });
  if (O.ctrl && P.foot) hz.push({ k: 'patrol' });
  if (F.rub) hz.push({ k: 'rub', blink: Math.max(F.wearMain ?? 0, F.wearLeader ?? 0) > 0.6 });
  if (F.wedge || F.rigSnag) hz.push({ k: 'wedge' });
  drawHazards(hz, Math.max(1, Math.round(IW / 320)));
  // 너울에 맞아 넘어짐 — 물보라가 화면을 하얗게 덮었다 걷힌다
  if (P.fallT > 0 && P.fallKind === 'swell') { const a = 0.82 * cl((P.fallT - 0.3) / 1.5, 0, 1); ox.fillStyle = `rgba(232,240,244,${a.toFixed(3)})`; ox.fillRect(0, 0, IW, IH); }
  tutorEl.hidden = !tut; if (tut) { tutorSay.textContent = tut.say; tutorWhy.textContent = tut.why; }
  if (F.msgT > 0) { F.msgT -= dt; if (F.msgT <= 0) say(''); }
  if (F.catchT > 0 && !EXT.holdKeep) { F.catchT -= dt; if (F.catchT <= 0) $('fp3dCatch').hidden = true; }   // 373 D 게임이 기록지를 다 볼 때까지 들고 있는다
  if (P.inj.bruise > 0) P.inj.bruise -= dt;
  if (P.inj.scrape && !EXT.gameBody && (P.bleedT += dt) > 10) { P.bleedT = 0; P.hp = Math.max(0, P.hp - 1); }   // 출혈 — 붕대 전까지 조금씩(373 E 게임에서는 몸 상태 「출혈」이 게임 체력을 깎는다 — EXT.gameBody)
  stat(tension, slip, T, bEl, bYaw);
  pv?.draw(simT);
}

// ── 글(시험장 — 게임 화면 글이 아님) ──
const msgEl = $('fp3dMsg'), tutorEl = $('fp3dTutor'), tutorSay = $('fp3dTutorSay'), tutorWhy = $('fp3dTutorWhy');
function say(t, cls = '') { msgEl.textContent = t; msgEl.className = 'fp3dmsg ' + cls; F.msgT = t ? 3 : 0; SCR.say = t ? { t, cls, n: (SCR.say?.n ?? 0) + 1 } : null; }   // 373 C 게임은 앞부분만 짧은 말풍선으로
function logRow(t) { const li = document.createElement('li'); li.textContent = t; $('fp3dLog').prepend(li); }
let statT = 0;
function stat(tension, slip, T, bEl, bYaw) {
  if (!DOM || (statT += 1) % 6) return;
  const s = spec();
  const parts = [`자리 ${spot().name}`, `바라보는 쪽 ${Math.round((camYaw() + 360) % 360)}°`, `겨눔 ${Math.round(IN.rodYaw)}° · ${Math.round(IN.rodEl)}° → 실제 대 ${Math.round(bYaw)}° · ${Math.round(bEl)}°(끌려감 ${Math.round(ROD.pull / D2R)}°)`, `대 끝 힘 ${T.toFixed(2)}kgf`, `드랙 ${F.notch}칸 = ${dragKg().toFixed(2)}kg(줄 ${s.line}kg)`, F.bail ? '베일 열림' : '베일 닫힘'];
  if (F.on && F.st) parts.push(`거리 ${F.dist.toFixed(1)}m · 입 수심 ${F.depth.toFixed(1)}m · 장력 ${Math.round(tension * 100)}% · ${{ none: '-', jump: '바늘털이', dive: '파고들기', lateral: '옆으로 달림' }[F.st.pattern]}${slip > 0 ? ' · 줄 나감' : ''}`);
  else parts.push('[Space] 입질 걸기');
  { const W = (F.on && F.weakNow) || weakParts(); parts.push(`가장 약한 곳 ${W.weak.ko} ${W.weak.kg.toFixed(2)}kg — ${W.parts.map((q) => `${q.ko.replace(/\(.*\)/, '')} ${q.kg.toFixed(2)}`).join(' / ')}`); }
  { const C = cond(), I = P.inj, hurt = [I.bruise > 0 && '타박', I.scrape && '찰과(출혈)', I.wrist && '손목 삐끗', I.ankle && '발목 삐끗', I.fracture && '골절'].filter(Boolean);
    parts.push(`${O.month}월 수온 ${C.wt}°C(알맞음 ${rigx().temp[0]} ~ ${rigx().temp[1]}°C · 기운 ${Math.round(C.vigor * 100)}%)${C.spawn ? ' · ' + { pre: '산란 앞', spawn: '산란 중', post: '산란 뒤' }[C.spawn] : ''}${C.dawn ? ' · 해 질 녘/새벽' : ''}${F.on && F.hpos ? ` · 바늘 ${HPOS[F.hpos].ko}` : ''}${F.free ? ' · 물고 달리는 중(챔질 전)' : ''} · 몸 ${hurt.length ? hurt.join(', ') : '멀쩡'}`); }
  parts.push(`서는 자리 ${P.move ? '옮기는 중' : P.foot ? `발판(물 위 ${(P.foot.top.y - O.tide).toFixed(1)}m)` : '상판'} · 젖음 ${Math.round(P.wet * 100)}% · 체력 ${P.hp} · 대 내구도 ${Math.round(P.rodDur)}% · 쓸림 원줄 ${Math.round((F.wearMain ?? 0) * 100)}% · 목줄 ${Math.round((F.wearLeader ?? 0) * 100)}%${F.wedge ? ' · 처박힘' : ''}${F.rigSnag ? ' · 밑걸림' : ''}`);
  $('fp3dStat').textContent = parts.join('  |  ');
}

// ── 조작 줄 ──
function seg(id, key, conv = (v) => v, after) {
  const el = $(id); if (!el) return;
  const sync = () => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(String(O[key] ?? 'auto') === b.dataset.v)));
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; O[key] = conv(b.dataset.v); save(); sync(); after?.(); });
  sync();
}
function range(id, key, fmt, after) {
  const el = $(id), outEl = $(id + 'Out'); if (!el) return;
  el.value = O[key]; outEl.textContent = fmt(+O[key]);
  el.addEventListener('input', () => { O[key] = +el.value; outEl.textContent = fmt(O[key]); save(); after?.(); });
}
seg('fp3dSpot', 'spot', Number, () => { ORG.set = false; P.foot = null; P.move = null; HOLE.ready = false; O.turn = 0; $('fp3dTurn').value = 0; $('fp3dTurnOut').textContent = '0°'; follow = 0; });
seg('fp3dWeather', 'weather', String, applySky);
seg('fp3dWave', 'wave', Number, applySky);
seg('fp3dPx', 'px', Number, () => { IW = 0; resize(); });
seg('fp3dFish', 'fish', String, () => { if (F.on) endFight('escaped'); F.notch = C4.defaultDragNotch(spec().reel, spec().line); F.wearMain = 0; F.wearLeader = 0; drawOdds(); });
seg('fp3dCue', 'cue', String);
seg('fp3dShoe', 'shoe', String);
seg('fp3dCtrl', 'ctrl', (v) => v === 'true');
seg('fp3dPers', 'pers', (v) => v);
seg('fp3dTideK', 'tideK', String, drawOdds);
seg('fp3dKnot', 'knot', String);
seg('fp3dNetLen', 'net', String);
seg('fp3dGripTool', 'gripTool', (v) => v === 'true');
seg('fp3dNetMesh', 'netMesh', String);
seg('fp3dGaffLen', 'gaff', String);
seg('fp3dGlove', 'glove', String, rebuildHands);
$('fp3dGaff').addEventListener('click', () => { gaffToggle(); host.focus(); });
$('fp3dNet').addEventListener('click', () => { netToggle(); host.focus(); });
$('fp3dGrip').addEventListener('click', () => { tryGrip(); host.focus(); });
range('fp3dMonth', 'month', (v) => `${v}월 · 수온 ${SST[v]}°C`, drawOdds);
/** 성격 확률 막대 — 지금 조건(어종 · 달 · 시각 · 물때)에서 평균 크기 개체가 받을 성격 비율 */
function drawOdds() {
  const el = $('fp3dOdds'); if (!el) return;
  const o = persOdds(), C = cond();
  el.innerHTML = Object.keys(PERS).map((k) => `<div class="oddrow"><span>${PERS[k].ko}</span><i style="width:${Math.round(o[k] * 100 * 2.2)}%"></i><b>${Math.round(o[k] * 100)}%</b></div>`).join('')
    + `<p class="oddcond">${spec().ko.replace(/ [\d.]+kg$/, '')} · ${O.month}월 수온 ${C.wt}°C(기운 ${Math.round(C.vigor * 100)}%)${C.spawn ? ' · ' + { pre: '산란 앞 — 힘이 넘침', spawn: '산란 중 — 둔하게 버팀', post: '산란 뒤 — 기운이 빠짐' }[C.spawn] : ''}${C.dawn ? ' · 해 질 녘/새벽 — 사나움' : ''} · ${{ spring: '사리 — 멀리 달림', mid: '중물', neap: '조금 — 느긋함' }[O.tideK]}</p>`;
}
if (DOM) TIMERS.push(setInterval(drawOdds, 1000)); drawOdds();
$('fp3dRetie').addEventListener('click', () => { F.wearMain = 0; F.wearLeader = 0; say('줄 끝을 잘라 다시 맸다', 'ok'); logRow('다시 매기 — 원줄 · 목줄 마모 없앰'); host.focus(); });
$('fp3dHeal').addEventListener('click', () => { P.inj = { bruise: 0, scrape: false, wrist: false, ankle: false, fracture: false }; P.hp = 100; say('치료했다(시험장)', 'ok'); host.focus(); });
$('fp3dCatch').addEventListener('click', () => { $('fp3dCatch').hidden = true; F.catchT = 0; });
range('fp3dArm', 'armK', (v) => `${v.toFixed(0)}${v < 10 ? ' — 약함(쉽게 끌려감)' : v > 20 ? ' — 셈(덜 끌려감)' : ' — 보통'}`);
$('fp3dStep').addEventListener('click', () => { stepToggle(); host.focus(); });
// 381 B 시험장 「구멍치기」 — 이 자리 블록 위 발판에 서서 발밑 틈으로(구멍 5m · 파고대로 출렁임 · 헤드랜턴 800lm)
$('fp3dHole')?.addEventListener('click', () => {
  if (F.on) return;
  EXT.hole = EXT.hole ? null : { depth: 5, ampM: Math.min(0.6, O.wave * 0.3), periodS: 5 + O.wave * 2.5, lampLm: 800 };
  F.bail = false; $('fp3dHole').textContent = EXT.hole ? '구멍치기 끝' : '구멍치기'; host.focus();
});
// 밑걸림 시험 — 채비가 물에 있으면 곧바로, 다 감아 들였으면 다시 내려앉는 대로 건다(전에는 조용히 아무 일도 없었다)
$('fp3dRigSnag').addEventListener('click', () => { if (F.on || F.rigSnag || HOLE.ready) return; F.snagReq = true; host.focus(); });
seg('fp3dFloor', 'floor');
seg('fp3dSea', 'sea');
seg('fp3dFlow', 'flow');
seg('fp3dRigK', 'rigK', String, () => { RIG.set = false; });
seg('fp3dFlowViz', 'flowViz', (v) => v === 'true');
seg('fp3dChumScoop', 'chumScoop', String);   // 406 시험장 주걱 · 물 양
seg('fp3dChumWater', 'chumWater', Number);
seg('fp3dWindMs', 'windMs', (v) => (v === 'auto' ? undefined : Number(v)));
seg('fp3dWindRel', 'windRel', String);
seg('fp3dSun', 'realSun', (v) => v === 'true', applySky);
const hh = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;
range('fp3dHour', 'hour', hh, applySky);
range('fp3dTurn', 'turn', (v) => `${v > 0 ? '+' : ''}${v}°`, () => { if (!P.foot) ORG.set = false; });
range('fp3dShadowX', 'shadowX', (v) => `×${v.toFixed(1)}`);
range('fp3dDist', 'dist', (v) => `${v}m`);
range('fp3dReelSpd', 'reelSpd', (v) => `${v.toFixed(1)}m/s · 핸들 ${(v / 0.8).toFixed(1)}바퀴/초`);
range('fp3dTide', 'tide', (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}m`);
const today = new Date(); if (DOM) $('fp3dSunToday').textContent = `오늘(${today.getMonth() + 1}월 ${today.getDate()}일)`;
$('fp3dHook').addEventListener('click', () => { hookUp(); host.focus(); });
$('fp3dBail').addEventListener('click', () => { F.bail = !F.bail; sfx('bail'); host.focus(); });
$('fp3dSound').addEventListener('click', (e) => { const on = audioOn(); e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? '소리 끄기' : '소리 켜기'; });   // 시안판 칩 — 짧은 이름
const tutBtn = $('fp3dTutorBtn');
const syncTut = () => { tutBtn.setAttribute('aria-pressed', String(O.tutor)); tutBtn.textContent = O.tutor ? '안내 끄기' : '안내 켜기'; };
tutBtn.addEventListener('click', () => { O.tutor = !O.tutor; save(); syncTut(); host.focus(); }); syncTut();

// ── 고기 모습 돌려 보기(물 밖 · 실제 크기 비율 · 입 = 줄 매듭 자리 빨간 점) ──
const pv = (() => {
  const cv = $('fp3dFishView'); if (!cv) return null;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: false }); r.setPixelRatio(1); r.setSize(320, 180, false);
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x1b2733);
  const cam = new THREE.PerspectiveCamera(30, 320 / 180, 0.01, 20); cam.position.set(0, 0.25, 2.3); cam.lookAt(0, 0, 0);
  sc.add(new THREE.HemisphereLight(0xffffff, 0x334455, 0.8)); const dl = new THREE.DirectionalLight(0xffffff, 0.7); dl.position.set(1, 2, 1.5); sc.add(dl);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const holder = new THREE.Group(); sc.add(holder);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); holder.add(mesh);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff3020 })); holder.add(dot);
  let shape = '';
  return { draw(t) {
    const s = spec();
    if (shape !== s.shape) { shape = s.shape; const g = fishGeoOf(shape).clone(); g.setAttribute('color', g.getAttribute('fcol')); mesh.geometry = g; mesh.position.set(0.5, 0, 0); }
    holder.rotation.set(0.35 * Math.sin(t * 0.5), t * 0.6, 0);
    r.render(sc, cam);
  } };
})();

// ── 짓기 ──
const t0 = performance.now();
const nRects = buildGround(); const nTet = buildRocks(); buildBuildings(); buildLights(); buildProps(); buildMountains(); buildRig();
// 인스턴스 묶음은 한 개의 경계 구(원점)로 화면 밖 판정을 해서, 원점을 등지면 통째로 사라진다 — 끈다
scene.traverse((o) => { if (o.isInstancedMesh) o.frustumCulled = false; });
// 바람 — 게임은 실측 풍향(O.windFrom — 불어오는 쪽 · 북 0°)을 넘긴다. 물결 무늬는 불어 가는 쪽으로 · 시험장은 40°
if (typeof O.windFrom === 'number') { const bt = (O.windFrom + 180) * D2R; waterU.uWind.value.set(Math.sin(bt), -Math.cos(bt)); }
else { const wd = 40 * D2R; waterU.uWind.value.set(Math.cos(wd), Math.sin(wd)); }
applySky(); resize(); rodSetup(spec());
const API = { HOLE, rd: () => RD, rdOut, flowLocal, crankAng: () => crank, FS, flowAt, shoreAt, nearColl, setPx: (n) => { O.px = Math.max(1, n | 0); IW = 0; resize(); }, gaffHit, rebuildHands, GLOVES, wrapPose, thumbChain, TH_BASE, HCOL, scene, makeVoxHand, setHandPose, placeHand, gripAround, handLocal, HPOSE, VOX, rig, net, gaff, gaffToggle, gaffStrike, groundSpot, supportAt, O, F, IN, ROD, P, SW, RIG, LAND, CH, NK, netToggle, tryGrip, tryScoop, startHold, liftOut, endFight, lineVar, weakParts, persOdds, cond, setHook, injure, HPOS, hookGlint, TET_TOPS, COLL, stepToggle, pickFoot, applySky, hookUp, renderer, camera, THREE, fishMesh, calibRod, fishGeoOf, info: { rects: nRects, tetrapods: nTet, buildings: S.buildings.length, ms: Math.round(performance.now() - t0) } };
/** 게임 — 한 프레임(now = performance.now() 같은 ms) · 그린 캔버스 · 크기 · 치우기 */
Object.assign(API, {
  EXT, step: frame, canvas: cvs, size: () => [IW, IH], host, LAND, screen: () => SCR,
  /** 게임 장비(대 · 릴 · 줄) — 싸움 전에도 대 길이 · 휨이 장비대로 */
  setGear: (g) => setGameFish(g),
  overlay: ovl,
  /** 검수용 — 무리 걸림 고기 자리 · 보임 */
  extrasInfo: () => extraFish.map((m) => ({ v: m.visible, p: [m.matrix.elements[12], m.matrix.elements[13], m.matrix.elements[14]].map((x) => +x.toFixed(2)) })),
  /** 373 B 소리 — 켜면 3D 소리(드랙 클리커 · 기어 · 대 삐걱 · 물보라 · 파도 · 바람)를 낸다 · vol = 게임 효과음 음량 */
  sound(on, vol = 0.9) {
    if (on && !AC) audioOn();
    if (!AC) return;
    if (on && AC.state !== 'running') AC.resume();
    if (!on && AC.state === 'running') AC.suspend();
    if (SN?.master) SN.master.gain.value = vol;
  },
  sfx: (k, v, pan, dist) => sfx(k, v, pan, dist),
  /** 373 B 되살아남(324) — 회복 · 대응 몫 덜기 · 곧바로 패턴 */
  revive(plan) {
    if (!F.on || !F.fight || !F.fat) return;
    F.fat.recover(plan.recoverFrac ?? 0);
    F.last = F.fat.update({ dtSec: 0, reeling: false, holding: false, tensionRatio: 0, randomUnit: Math.random() });
    F.fight.revive(plan.bonusDrop, plan.patternSec);
    F.jolt = 0.35; F.kickT = 0.28; sfx('pull');
  },
  /** 되살아나기 직전 낌새 — 대 끝이 툭 처박힌다 */
  jolt(sec = 0.25) { F.jolt = Math.max(F.jolt ?? 0, sec); F.kickT = 0.28; },
  /** 다음 프레임에 싸움을 끝낸다(게임이 판정한 것 — 바늘 펴짐 · 398 지나가는 배 'boat') */
  end(ev) { if (F.on) F.pendingEnd = ev; },
  /** 398 물에 든 줄 끝(무대 칸 좌표 [x, y]) — 싸우는 동안은 고기 · 흘리는 동안은 채비. 구멍치기 · 아직 없으면 null */
  lineEnd() {
    if (HOLE.ready) return null;
    if (F.on) { const [x, z] = worldAt(F.bear, F.dist); return [x / TM + SP0.x, z / TM + SP0.y]; }
    return RIG.set ? [RIG.x / TM + SP0.x, RIG.z / TM + SP0.y] : null;
  },
  /** 405 밑밥 — 주걱 던지기(물에 닿기까지 초) · 화면 점 → 물 위 자리(게임 좌표) · 던지는 중인가 */
  chumThrow: (o) => chumThrow(o),
  waterPick: (mx, my) => waterPick(mx, my),
  chumBusy: () => !!CH.th,
  chumCharge,
  /** 405 무대 칸 좌표 ↔ 게임 좌표(바라보는 쪽 거리 d · 오른쪽 옆 x) — 탑다운 기다림 창이 필드 자리로 던지고 구름을 그린다 */
  tileToGame: (tx, ty) => w2g((tx - SP0.x) * TM, (ty - SP0.y) * TM),
  gameToTile: (d, x) => { const [X, Z] = g2w(d, x); return [X / TM + SP0.x, Z / TM + SP0.y]; },
  /** 405 바람(게임 좌표 — 오른쪽 x · 앞 d m/s) — 나는 밑밥 덩이를 민다 */
  windLocal,
  CH,
  /** 검수용 — 시험장 밑밥 덩이 수 · 잡어 떼 · 빛 */
  CHinfo: () => ({ th: CH.th && { t: +CH.th.t.toFixed(2), fl: +CH.th.flight.toFixed(2), R: !!CH.th.R, sp: CH.th.splashed }, n: CH.local.length, zk: CH.zk && { s: +CH.zk.strength.toFixed(2), r: +CH.zk.radiusM.toFixed(1), d: +CH.zk.d.toFixed(1), x: +CH.zk.x.toFixed(1) }, glow: CH.glow.visible, z: CH.local.map((p) => +p.z.toFixed(1)) }),
  /** 381 A 걸린 채비를 끊는다(떠날 때) — 끊어진 곳 */
  snagCut() { return snagCut(null); },
  /** 373 D 들어 보이기를 끝낸다(게임이 기록지를 닫았다) — 다시 던진 셈 */
  holdEnd() { EXT.holdKeep = false; EXT.inspect = false; F.catchT = 0; },
  /** 게임 키를 엔진 조작으로(뜰채 N · 갸프 K · 턱 G · Space · W/A/S/D · F) */
  key: (code, down = true) => host.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: false })),
  dispose() {
    TIMERS.forEach((t) => clearInterval(t));
    try { AC?.close(); } catch (e) { /* 소리 없음 */ }
    scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach((q) => { q.map?.dispose?.(); q.dispose?.(); }); });
    rt?.dispose(); renderer.dispose(); renderer.forceContextLoss();
  },
});
if (DOM) { window.__FP3D = API; requestAnimationFrame(frame); }
return API;
}

createFp3d({ S: window.FP3D_STAGE, C4: window.CASTSIM, THREE: window.THREE, dom: true });
})();
