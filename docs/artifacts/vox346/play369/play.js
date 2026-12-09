/* 371(2)까지 시험장 — 게임이 구운 주인공(대를 세워 든 8방향 · 오른손 · 왼손 거울 두 벌) · 하네스 찬 개 그림 · 두 그림의 깊이 지도를 싣고,
   369 판정(바닥 속도 변화 · 확률 · 바람 · 3D 진자) · 370(2) 목줄 입체 가림 · 362 던지기(곧은 대 휘두름)를 옮겨 돌린다.
   규칙 원본: core simulation/RodCarry.ts · CastRelease.ts · CastingPhysicsEngine.ts · config/tuning.ts rodCarry ·
   client scenes/field/RodDangle.ts · RodCastView.ts · Leash3D.ts · WalkDogField.ts(목줄 따라오기 · 손 자리) */
(() => {
  const D = window.PLAY369_DATA;
  const cv = document.getElementById('pc');
  if (!D || !cv) return;
  const ctx = cv.getContext('2d');
  const $ = (id) => document.getElementById(id);
  let VW = cv.width, VH = cv.height;
  const WW = 1280, WH = 720;
  // 좁은 화면(휴대폰)은 보는 판을 줄여 사람이 크게 보이게
  function fit() { const w = cv.parentElement.clientWidth || 640, [nw, nh] = w < 600 ? [320, 250] : [640, 336]; if (cv.width !== nw) { cv.width = nw; cv.height = nh; } VW = cv.width; VH = cv.height; }
  fit(); window.addEventListener('resize', fit);
  const zoomC = document.createElement('canvas'); zoomC.width = 28; zoomC.height = 28;

  // ── 369 규칙(게임 값 그대로) ──
  const R = { joltMinRel: 1.25, tangleBase: 0.008, tangleWindRefMs: 8, heavyHitBase: 0.012, reeledHeavyMult: 0.5, wallHit: 0.006, branchHit: 0.004, doorHit: 0.02,
    doorRunGraceMs: 700, tipShareTelescopic: 0.15, tipSharePlugIn: 0.5, wrappedCastSnap: 0.35, untangleMs: 1200, keeperMs: 600, windAccelPerMs2: 4, windGust: 0.35 };
  const WALK = 294, RUN_MULT = 1.55;
  const nextRigStow = (cur, canKeeper) => cur === 'hang' ? (canKeeper ? 'keeper' : 'reeled') : cur === 'keeper' ? 'reeled' : 'hang';
  const isJolt = (p, c, walk, wasFast) => wasFast && Math.hypot(c.x - p.x, c.y - p.y) / walk >= R.joltMinRel;
  const tangleChance = (stow, wind, q) => stow !== 'hang' ? 0 : Math.min(0.5, R.tangleBase * (1 + Math.max(0, wind) / R.tangleWindRefMs) * q);
  const heavyChance = (stow, load, q) => stow === 'keeper' || load !== 'over' ? 0 : Math.min(0.5, R.heavyHitBase * (stow === 'reeled' ? R.reeledHeavyMult : 1) * q);
  const impactChance = (kind, q) => Math.min(0.5, (kind === 'wall' ? R.wallHit : kind === 'branch' ? R.branchHit : R.doorHit) * q);
  const impactFault = (tele, rnd) => rnd < (tele ? R.tipShareTelescopic : R.tipSharePlugIn) ? 'rod_tip' : 'rod_guide';
  const snapChance = (q) => Math.min(0.9, R.wrappedCastSnap * Math.max(0.5, q));
  function windAccel(ms, fromDeg, t) {
    if (ms <= 0) return { x: 0, d: 0 };
    const to = ((fromDeg + 180) * Math.PI) / 180;
    const gust = 1 + R.windGust * (0.6 * Math.sin(t * 1.7) + 0.4 * Math.sin(t * 4.3 + 1.1));
    const a = R.windAccelPerMs2 * ms * ms * gust;
    return { x: Math.sin(to) * a, d: -Math.cos(to) * a };
  }

  // ── 매단 것(RodDangle 그림 그대로) ──
  const LINE = 5, GRAV = 2000, DRAG = 3.5, REL_MAX = 70, DEPTH_K = 0.5;
  const WIND_K = { ball: 1, stick: 0.9, sub: 0.6, hook: 0.7, lure: 0.35, sinker: 0.3, none: 0 };
  const SHAPES = {
    ball: { rows: ['.k.', '#ab#', '#bc#', '.##.', '.k.'], ox: 1 }, stick: { rows: ['rr', 'rr', 'yy', 'ww', 'ws', 'ws', 'ws', 'kk'], ox: 1 },
    lure: { rows: ['k', 'mM', 'mM', 'mM', 'm', 'k'], ox: 0 }, sinker: { rows: ['k', 'n', 'nN', 'nN', 'N'], ox: 0 },
  };
  const PAL = { '#': '#96341a', a: '#ff963c', b: '#e4601c', c: '#c84e14', k: '#2a2c30', r: '#cc1e1e', y: '#fadc28', w: '#f0f0eb', s: '#c8c8c3', m: '#c9d2dc', M: '#5a6e86', n: '#6b6f75', N: '#45484d' };
  function drawShape(kind, x, y, flip = false, vis = null) {
    const sh = SHAPES[kind]; if (!sh) return;
    sh.rows.forEach((row, j) => [...row].forEach((ch, i) => { const c = PAL[ch]; if (!c) return; const px = x + (flip ? sh.ox - i : i - sh.ox), py = y + 1 + j; if (vis && !vis(px, py)) return; ctx.fillStyle = c; ctx.fillRect(px, py, 1, 1); }));
  }
  const RIG_NAME = { ball: '구멍찌 채비', stick: '막대찌 채비', sinker: '무거운 봉돌 채비', lure: '루어', none: '빈 대' };

  // ── 그림 ──
  // 371(2) 쥔 손 = 장비창 손 칸 — 왼손이면 거울로 구운 시트(playerL)
  const pImgR = new Image(); pImgR.src = 'play369/player.png';
  const pImgL = new Image(); pImgL.src = 'play369/playerL.png';
  const pImgOf = () => (O.hand === 'L' ? pImgL : pImgR);
  const pDepthSrc = () => `play369/player${O.hand === 'L' ? 'L' : ''}_d.png`;
  const handTab = () => (O.hand === 'L' ? D.handsL : D.hands) ?? D.hands;
  const tipTab = () => (O.hand === 'L' ? D.tipsL : D.tips) ?? D.tips;
  const handSign = () => (O.hand === 'L' ? -1 : 1);
  const petCache = {};
  const petImg = (b, g) => petCache[b + g] ??= Object.assign(new Image(), { src: `play369/pet_${b}_${g}.png` });
  // 370(2) 깊이 지도 — PNG(R = 높은 바이트 · G = 낮은 바이트 · 값 + 32768) → Int16(× 8 · 빈 칸 −32768)
  //   값 = 칸 윗줄을 땅 y 0에 둔 깊이(클수록 앞) · 월드 깊이 = 값 + 칸 윗줄 y × cot20 (vox/depth.ts)
  const depthCache = {};
  function depthMap(src) {
    if (depthCache[src]) return depthCache[src].arr ? depthCache[src] : null;
    const e = depthCache[src] = { arr: null, w: 0 };
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data, a = new Int16Array(c.width * c.height);
      for (let i = 0; i < a.length; i++) a[i] = ((px[i * 4] << 8) | px[i * 4 + 1]) - 32768;
      e.arr = a; e.w = c.width;
    };
    im.src = src;
    return null;
  }
  const depthAt = (m, x, y) => { if (!m || x < 0 || y < 0 || x >= m.w) return null; const q = m.arr[y * m.w + x]; return q === undefined || q === -32768 ? null : q / 8; };
  const DIRS8 = ['down', 'downright', 'right', 'upright', 'up', 'upleft', 'left', 'downleft'];
  // 8방향 행 — 아래 0 · 오른쪽 아래 1 · 오른쪽 2 … (atan2(x, y): 아래 0° · 오른쪽 90°)
  const dirOf = (vx, vy) => ((Math.round(Math.atan2(vx, vy) / (Math.PI / 4)) % 8) + 8) % 8;

  // ── 무대 — 집(문) · 나무 셋 · 풀밭 · 길 ──
  const HOUSE = { x: 560, y: 70, w: 300, h: 170, door: { x: 692, w: 36 } };
  const TREES = [{ x: 300, y: 430, r: 46 }, { x: 980, y: 470, r: 50 }, { x: 640, y: 600, r: 40 }];
  const SOLIDS = [{ x: HOUSE.x, y: HOUSE.y, w: HOUSE.w, h: HOUSE.h }, ...TREES.map((t) => ({ x: t.x - 6, y: t.y - 6, w: 12, h: 8 }))];
  const MAT = { x: HOUSE.door.x, y: HOUSE.y + HOUSE.h, w: HOUSE.door.w, h: 10 };
  const hit = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
  const FOOT = { w: 14, h: 6 };
  function blockedAt(x, y) {
    if (x < 12 || x > WW - 12 || y < 70 || y > WH - 4) return 'edge';
    for (const s of SOLIDS) if (x + FOOT.w / 2 > s.x && x - FOOT.w / 2 < s.x + s.w && y > s.y && y - FOOT.h < s.y + s.h) return 'wall';
    return null;
  }
  const bgCanvas = document.createElement('canvas'); bgCanvas.width = WW; bgCanvas.height = WH;
  (() => {
    const g = bgCanvas.getContext('2d');
    g.fillStyle = '#5b9a3c'; g.fillRect(0, 0, WW, WH);
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? '#4f8a33' : '#69a947'; g.fillRect(Math.floor(rnd() * WW), Math.floor(rnd() * WH), 2, 1); }
    g.fillStyle = '#c9b98f'; g.fillRect(0, 300, WW, 46); g.fillRect(HOUSE.door.x - 10, HOUSE.y + HOUSE.h, HOUSE.door.w + 20, 300 - HOUSE.y - HOUSE.h);
    g.fillStyle = '#b7a77c'; for (let x = 0; x < WW; x += 24) g.fillRect(x, 322, 12, 1);
    g.fillStyle = '#e2d3a6'; g.fillRect(0, 300, WW, 2);
  })();
  function drawHouse(cx, cy) {
    const x = HOUSE.x - cx, y = HOUSE.y - cy, w = HOUSE.w, h = HOUSE.h;
    ctx.fillStyle = '#7d4a36'; ctx.fillRect(x - 8, y - 46, w + 16, h - 60 + 46);   // 지붕
    ctx.fillStyle = '#93583f'; for (let k = 0; k < 7; k++) ctx.fillRect(x - 8, y - 46 + k * 16, w + 16, 3);
    ctx.fillStyle = '#e7dcc6'; ctx.fillRect(x, y + h - 60, w, 60);   // 벽
    ctx.fillStyle = '#c9bca3'; ctx.fillRect(x, y + h - 60, w, 3);
    ctx.fillStyle = '#5c7d96'; for (const wx of [30, 90, 210, 250]) ctx.fillRect(x + wx, y + h - 46, 22, 18);
    ctx.fillStyle = '#5a3a26'; ctx.fillRect(HOUSE.door.x - cx, y + h - 44, HOUSE.door.w, 44);   // 문
    ctx.fillStyle = '#d8b04a'; ctx.fillRect(HOUSE.door.x - cx + HOUSE.door.w - 8, y + h - 24, 3, 3);
    ctx.fillStyle = '#8b6b4a'; ctx.fillRect(MAT.x - cx - 4, MAT.y - cy, MAT.w + 8, MAT.h);   // 문 매트
  }
  function drawTree(t, cx, cy, canopy) {
    const x = t.x - cx, y = t.y - cy;
    if (!canopy) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(x, y - 2, t.r * 0.8, t.r * 0.32, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#6b4a2c'; ctx.fillRect(x - 5, y - 40, 10, 40); return; }
    ctx.fillStyle = '#2f6b2a'; ctx.beginPath(); ctx.arc(x, y - 62, t.r, 0, 7); ctx.fill();
    ctx.fillStyle = '#3f8a34'; ctx.beginPath(); ctx.arc(x - 10, y - 70, t.r * 0.72, 0, 7); ctx.fill();
    ctx.fillStyle = '#58a646'; ctx.beginPath(); ctx.arc(x - 16, y - 78, t.r * 0.36, 0, 7); ctx.fill();
  }
  // 수관 밑(바닥에 비친 그늘) — 대 끝이 가지에 닿는 자리
  const underCanopy = (t, x, y) => Math.hypot((x - t.x) / (t.r * 0.95), (y - (t.y - 10)) / (t.r * 0.55)) < 1;

  // ── 상태 ──
  const O = { pre: true, castN: 0, flightX: 2, reelX: 6, reelSkillX: 1, lineKg: 3, reelMaxKg: 5, fishKg: 3, dragNotch: 0, settleX: 2, chargeX: 1.6, swingX: 1.4, fastChargeX: 1.8, rec: true, castSpeed: 'learn', rig: 'ball', tele: true, q: 1, wind: 0, windFrom: 270, mult: 1, dog: 'dog_jindo_yellow', gear: 'y', runLock: false, rodLen: 3.6, slow: 1, reel: 'spin', form: 'overhead', skill: 0, hand: 'R', bottom: 'sand', wave: 0.5 };
  const P = { x: 420, y: 470, dir: 0, moving: false, running: false, phase: 0, stepT: 0, idleI: 0, idleT: 0,
    stow: 'hang', wrapped: false, guide: false, tip: false, busy: 0, busyDone: null, busyWhat: '', cast: 0, cs: null,
    prevV: { x: 0, y: 0 }, wasFast: false, pushing: false, lastRunAt: -1e9, under: new Set(), jolts: 0 };
  const DG = { x: 380, y: 450, dir: 0, anim: 'idle', t: 0, trail: [], still: 0 };
  const dangle = { x: 0, d: 0, z: LINE, vx: 0, vd: 0, vz: 0, tx: 0, ty: 0, init: false };
  let now = 0;

  const logEl = $('pLog'), logs = [];
  function log(msg, tone) {
    const m = Math.floor(now / 60000), s = Math.floor((now / 1000) % 60);
    logs.unshift({ t: `${m}:${String(s).padStart(2, '0')}`, msg, tone });
    logs.length = Math.min(logs.length, 14);
    logEl.innerHTML = logs.map((l) => `<li class="${l.tone || ''}"><span>${l.t}</span>${l.msg}</li>`).join('');
  }
  let toast = { msg: '', until: 0 };
  const say = (msg, tone) => { toast = { msg, until: now + 1600 }; log(msg, tone); };

  const hasRig = () => O.rig !== 'none' && !P.tip;
  const effStow = () => P.stow === 'keeper' && O.rig === 'none' ? 'hang' : P.stow;
  const q = () => O.q * O.mult;

  function damage(fault, why) {
    if (fault === 'rod_tip') { P.tip = true; P.wrapped = false; say(`딱 — 초릿대가 부러졌다 (${why})`, 'bad'); }
    else { P.guide = true; say(`툭 — 끝 가이드가 깨졌다 (${why})`, 'warn'); }
    refresh();
  }
  function impact(kind) {
    if (P.tip) return;
    const p = impactChance(kind, q());
    if (Math.random() < p) damage(impactFault(O.tele, Math.random()), kind === 'door' ? '뛰어 들어가다 문틀에 닿았다' : kind === 'branch' ? '뛰다 나뭇가지에 걸렸다' : '뛰다 대 끝이 부딪혔다');
    else log(`${kind === 'door' ? '문틀' : kind === 'branch' ? '나뭇가지' : '벽'} — 닿을 뻔했다 (확률 ${(p * 100).toFixed(1)}%)`, 'mute');
  }
  function jolt() {
    P.jolts++; refresh();
    if (P.wrapped || !hasRig()) { log(P.wrapped ? '흔들림 — 이미 감겨 있다' : '흔들림 — 매단 것이 없다', 'mute'); return; }
    const stow = effStow(), tc = tangleChance(stow, O.wind, q());
    if (Math.random() < tc) { P.wrapped = true; say('줄이 대 끝에 감겼다 — [H]로 풀기', 'warn'); refresh(); return; }
    const hc = O.rig === 'sinker' ? heavyChance(stow, 'over', q()) : 0;
    if (hc > 0 && Math.random() < hc) { damage('rod_guide', '무거운 채비가 흔들려 대 끝을 때렸다'); return; }
    log(`흔들림 — 감김 ${(tc * 100).toFixed(1)}%${O.rig === 'sinker' ? ` · 가이드 ${(hc * 100).toFixed(1)}%` : ''} · 무사`, 'mute');
  }
  // ── 371(6) 드랙 노브 · 베일 ──
  let knobHudUntil = 0;
  /** 지금 칸 · 드랙 kg · 권하는 칸(게임 store/ReelDrag와 같은 식 — core 노브 함수) */
  function dragView() {
    const notch = O.dragNotch >= 1 ? O.dragNotch : C4.defaultDragNotch(O.reelMaxKg, O.lineKg);
    return { notch, notches: C4.DRAG_NOTCHES, kg: C4.dragKgAtNotch(O.reelMaxKg, notch), reelMaxKg: O.reelMaxKg, lineKg: O.lineKg,
      lo: C4.dragNotchForLineFrac(O.reelMaxKg, O.lineKg, C4.DRAG_ADVISED_LINE_FRAC[0]), hi: C4.dragNotchForLineFrac(O.reelMaxKg, O.lineKg, C4.DRAG_ADVISED_LINE_FRAC[1]),
      band: C4.dragBandOf(C4.dragKgAtNotch(O.reelMaxKg, notch), O.lineKg) };
  }
  function knobClick(t01, up) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = 'square'; o.frequency.setValueAtTime((up ? 1500 : 1200) + t01 * 900, t); o.frequency.exponentialRampToValueAtTime(700 + t01 * 400, t + 0.022);
      g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.04);
    } catch { /* 소리 없이 */ }
  }
  function bailClick() { knobClick(0.2, false); }
  function turnKnob(delta) {
    const v = dragView(), n = Math.max(1, Math.min(v.notches, v.notch + delta));
    knobHudUntil = now + 1400;
    if (n === v.notch) return;
    O.dragNotch = n; knobClick(n / v.notches, delta > 0); drawDragGauge();
  }
  function toggleBail() {
    const c = P.cs; if (!c || !c.landed || c.phase !== 'settle') { log('베일 — 채비가 물에 있을 때(착수 뒤)', 'mute'); return; }
    c.bail = !c.bail; bailClick(); log(c.bail ? '베일 열림 — 원줄이 나간다' : '베일 닫힘', 'mute');
  }
  function drawDragGauge() {
    const g = $('dragGauge'); if (!g) return;
    const x = g.getContext('2d'), v = dragView(), W = g.width, H = g.height, cw = (W - 12) / v.notches - 3;
    x.clearRect(0, 0, W, H);
    for (let i = 1; i <= v.notches; i++) {
      const px = 6 + (i - 1) * (cw + 3), kg = C4.dragKgAtNotch(v.reelMaxKg, i), over = kg >= v.lineKg;
      x.fillStyle = i <= v.notch ? (over ? '#ff5a4a' : '#4af2a1') : '#2a3340'; x.fillRect(px, 10, cw, 22);
      if (over) { x.strokeStyle = 'rgba(16,20,24,.6)'; x.lineWidth = 1; for (let d = -22; d < cw; d += 5) { x.beginPath(); x.moveTo(px + d, 32); x.lineTo(px + d + 22, 10); x.stroke(); } x.clearRect(px + cw, 8, 3, 26); }
      if (i >= v.lo && i <= v.hi) { x.strokeStyle = '#c9a24a'; x.lineWidth = 2; x.strokeRect(px - 1, 9, cw + 2, 24); }
    }
    $('dragNow').textContent = `${v.notch}칸 · 드랙 ${v.kg.toFixed(2)}kg = 줄 세기의 ${Math.round(v.kg / v.lineKg * 100)}% · ${{ loose: '느슨함', advised: '알맞음', firm: '셈', over: '줄보다 셈(터진다)' }[v.band]}`;
  }
  /** 371(6) 드랙 싸움 시험 — 게임 싸움 식(core FightingPhase · 노브 드랙)을 40초 · 늘 감기로 돌린다 */
  function runDragTest() {
    const v = dragView(), f = new C4.FightingPhase({ powerFactor: 0.75, tackleA: 0.7, patternWeights: { jump: 0.2, dive: 0.5, lateral: 0.3 }, intervalMult: 1, mouthFragility: 0,
      weightKg: O.fishKg, burstMult: 4, bodyForm: 'roundish', lineCapacityKg: O.lineKg, reelDragKg: O.reelMaxKg, baseEscapePerSec: 0 });
    // 게임과 같게 고기가 지친다(core FishFatigueModel — 감성돔 기준) · 패턴 대응 없이 늘 감는다(가장 거친 조작)
    const fat = new C4.FishFatigueModel('black_porgy', O.fishKg, 1);
    const tr = [], dt = 0.05; let out = 0, slip = 0, ev = 'none', t = 0, last = null;
    for (; t < 40 && ev === 'none'; t += dt) {
      const st = f.update({ dtSec: dt, holding: false, reeling: true, thrustGate: last?.thrustGate ?? 1, fatigueRatio: last?.ratio ?? 1, landProgress: 0, dragKg: v.kg });
      last = fat.update({ dtSec: dt, reeling: true, holding: false, tensionRatio: st.tension / 100, randomUnit: Math.random() });
      if (st.dragSlipKg > 0) { slip += dt; out += Math.min(1.6, st.dragSlipKg * 0.35) * dt; }
      ev = st.event; tr.push({ t, T: st.tension, out });
    }
    const g = $('dragPlot'), x = g.getContext('2d'), W = g.width, H = g.height, py = (pct) => H - 8 - (H - 16) * Math.min(1.2, pct / 100) / 1.2, px = (tt) => 6 + (W - 12) * tt / 40;
    x.clearRect(0, 0, W, H); x.fillStyle = '#101820'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#ff5a4a'; x.lineWidth = 1; x.beginPath(); x.moveTo(6, py(100)); x.lineTo(W - 6, py(100)); x.stroke();
    x.setLineDash([4, 3]); x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(6, py(v.kg / O.lineKg * 100)); x.lineTo(W - 6, py(v.kg / O.lineKg * 100)); x.stroke(); x.setLineDash([]);
    x.fillStyle = 'rgba(201,162,74,.35)'; x.fillRect(6, py(100 / 3), W - 12, py(25) - py(100 / 3));
    const om = Math.max(5, out);
    x.strokeStyle = '#66b8ff'; x.beginPath(); tr.forEach((r, i) => { const yy = H - 8 - (H - 16) * r.out / om; i ? x.lineTo(px(r.t), yy) : x.moveTo(px(r.t), yy); }); x.stroke();
    x.strokeStyle = '#4af2a1'; x.lineWidth = 1.5; x.beginPath(); tr.forEach((r, i) => (i ? x.lineTo(px(r.t), py(r.T)) : x.moveTo(px(r.t), py(r.T)))); x.stroke();
    const end = ev === 'line_break' ? `줄이 터졌다(${t.toFixed(1)}초)` : ev === 'hook_off' ? `바늘이 빠졌다(${t.toFixed(1)}초)` : ev === 'escaped' ? '놓쳤다' : '40초 버팀';
    $('dragOut').textContent = `${end} · 미끄러진 시간 ${slip.toFixed(1)}초 · 나간 줄 ${out.toFixed(1)}m(그동안 감아도 거리 0 · 줄 꼬임)`;
    log(`드랙 싸움 시험 — 고기 ${O.fishKg}kg · 줄 ${O.lineKg}kg · 드랙 ${v.kg.toFixed(2)}kg → ${end}`, ev === 'line_break' ? 'warn' : 'mute');
  }

  function pressH() {
    if (P.busy > 0 || P.cs) return;
    if (P.tip) { say('대가 손에 없다 — 「새 대로」', 'mute'); return; }
    if (O.rig === 'none') { say('매단 채비가 없다', 'mute'); return; }
    if (P.wrapped) { busy(R.untangleMs, '줄 푸는 중', () => { P.wrapped = false; say('줄을 풀었다'); }); return; }
    const next = nextRigStow(P.stow, O.rig !== 'none');
    const done = () => { P.stow = next; say(next === 'keeper' ? '훅 키퍼에 걸었다' : next === 'reeled' ? '끝까지 감아올렸다' : '풀어 내렸다'); refresh(); };
    if (next === 'keeper') busy(R.keeperMs, '훅 키퍼에 거는 중', done); else done();
  }
  function busy(ms, what, done) { P.busy = ms; P.busyWhat = what; P.busyDone = done; refresh(); }
  // ── 362 던지기 — 곧은 대 휘두름(RodCastView · CastRelease · CastingPhysicsEngine 그대로 · 한 칸 = 1px) ──
  // 371(4) 던지기 물리 — 게임 core(`CastRelease` · `CastFlightSim`)를 그대로 묶은 `castsim.js`(window.CASTSIM)
  const C4 = window.CASTSIM;
  const CAST_STYLES = C4.CAST_STYLES, CAST_FORMS = C4.CAST_FORMS, castSpecFor = C4.castSpecFor, chargePowerAt = (ms) => C4.chargePowerAt(ms);
  const STYLE_KO = { float: '찌 — 부드럽게 높이', surf: '원투 — 크게 넘겨 낮고 길게', lure: '루어 — 짧고 빠르게 · 옆으로 비스듬히' };
  const cl01 = (v) => Math.max(0, Math.min(1, v));
  const castTheta = (sp, p) => C4.castTheta(sp, p, 0);
  const swingTotalMs = C4.swingTotalMs, swingReleaseAtMs = C4.swingReleaseAtMs, swingThetaAt = C4.swingThetaAt;
  /** 시험장 땅 한 칸 32px = 5m */
  const SIM_PPM = 32 / 5;
  /** sim 점(m) → 화면 — 게임 `simToScreen`과 같은 식(대 끝 가까운 점은 그림의 대 끝에 붙는다) */
  function simToScreen(c, p, tip) {
    // 371(5) 자리는 발 기준 지도 자(세 고리 · 예상 자리와 같은 자 — 물리 착수 그 자리에 그린다).
    //   옛 식은 놓는 순간 그림의 대 끝(사람 크기 자 — 지도 자의 약 3배)을 닻으로 잡아, 대 기울기만큼 착수가 2 ~ 4m 어긋났다(뒷모습에서 일찍 놓으면 6m 뒤).
    //   그림의 대 끝과의 차이(E)는 휘두르는 동안 모든 점에 더하고(채비가 대 끝에 매달려 보이게) 놓은 뒤 `liftW`로 0까지 줄인다.
    const rel = c.sim.phase !== 'swing' && c.anchor, a = rel ? c.anchor : tip, o = rel ? c.anchorSim : c.sim.tip;
    const map = (q) => { const g = P.y + q[1] * SIM_PPM; return { x: P.x + q[0] * SIM_PPM, y: g - q[2] * SIM_PPM, g }; };
    const m = map(p), mo = map(o), k = liftW(c);
    return { x: m.x + (a.x - mo.x) * k, y: m.y + (a.y - mo.y) * k, g: m.g + (a.g - mo.g) * k };
  }
  /** 371(5) 그림 대 끝 높이를 얼마나 따라갈까 — 휘두름 1 · 날아가는 동안 놓은 뒤 시간(0.35초)과 채비 높이로 0까지 · 내려앉으면 0 */
  function liftW(c) {
    const ph = c.sim.phase;
    if (ph === 'swing') return 1;
    if (ph !== 'flight' || !c.relAtMs) return 0;
    const tz = Math.max(0.5, (c.anchorSim ?? c.sim.tip)[2]);
    return Math.exp(-(now - c.relAtMs) / 350) * Math.min(1, Math.max(0, c.sim.A.p[2] / tz));
  }
  /** 시험장 채비 → 물리 준비(찌 3g 봉돌 + 8호 찌 · 원투 40g · 루어 15g · 대 길이 단추 → 대 강성) */
  function simSetup(c) {
    const kind = O.rig === 'sinker' ? 'sinker' : O.rig === 'lure' ? 'lure' : 'float';
    const b = C4.castBodyOf(kind, kind === 'sinker' ? 40 : kind === 'lure' ? 15 : 3, kind === 'float' ? 8 : 0);
    const to = ((O.windFrom + 180) * Math.PI) / 180, w = O.wind > 0 ? { x: Math.sin(to) * O.wind, y: -Math.cos(to) * O.wind } : { x: 0, y: 0 };
    return { hand: [0, 0, 1.3], aim: aimVec(), sideDeg: c.style.sideDeg * handSign(), rodLenM: O.rodLen, dropM: b.dropM, main: b.main, ...(b.lead ? { lead: b.lead } : {}),
      lineDiaMm: C4.lineDiaMmOf(kind === 'sinker' ? 4 : 2), reel: O.reel === 'bait' ? 'bait' : 'spinning', windMps: w, rodLoadMaxG: O.rodLen <= 2.5 ? 7 : O.rodLen <= 4 ? 113 : 15, brake: 14 };
  }
  const FORM_KO = { overhead: '오버헤드', threequarter: '쓰리쿼터' };
  // ── 371(5) 던지기 돕기 — 미리 센 표(힘마다 가장 멀리 가는 순간 · 일찍 · 맞게 · 늦게 착수) · 창 폭 · 새 기록 ──
  const PV_POW = [0.05, 0.2, 0.4, 0.6, 0.8, 1];
  const PV = { key: '', tab: [], idx: 0, run: null, ready: false, startedAt: 0, doneMs: 0 };
  const winMs = () => C4.castWindowMs(O.form, O.castN);
  const pvKey = () => [O.rig, O.rodLen, O.reel, O.form, O.hand, O.wind, O.windFrom, O.wind > 0 ? P.dir : 0, winMs()].join('|');
  function pvTick(budget) {
    const k = pvKey();
    if (k !== PV.key) { PV.key = k; PV.tab = []; PV.idx = 0; PV.run = null; PV.ready = false; PV.startedAt = now; PV.doneMs = 0; }
    if (PV.ready || O.rig === 'none') return;
    const t0 = performance.now();
    while (performance.now() - t0 < budget) {
      if (!PV.run) {
        if (PV.idx >= PV_POW.length) { PV.ready = true; PV.doneMs = now - PV.startedAt; log(`미리 계산 끝 — ${(PV.doneMs / 1000).toFixed(1)}초`, 'mute'); return; }
        const p0 = PV_POW[PV.idx], style = castSpecFor(CAST_STYLES[styleKey()], O.form);
        PV.run = C4.castTimingSteps(simSetup({ style }), style, castTheta(style, p0), C4.castDriveMs(CAST_FORMS[O.form].driveMs, p0), winMs());
      }
      const r = PV.run.next();
      if (r.done) { PV.tab.push(r.value); PV.idx++; PV.run = null; }
    }
  }
  /** 힘 → 가장 좋은 순간(ms) · 맞게 · 일찍 · 늦게 착수(m · 발 기준) — 두 힘 사이를 섞는다 · 아직 못 셌으면 null */
  function pvAt(p) {
    const n = PV.tab.length; if (n < 1 || PV.key !== pvKey()) return null;   // 장비 · 자세가 바뀌었으면 옛 표는 쓰지 않는다
    if (p <= PV_POW[0]) return pvPack(PV.tab[0], PV.tab[0], 0);
    let i = 0; while (i < PV_POW.length - 2 && p > PV_POW[i + 1]) i++;
    if (i + 1 >= n) return null;
    return pvPack(PV.tab[i], PV.tab[i + 1], cl01((p - PV_POW[i]) / (PV_POW[i + 1] - PV_POW[i])));
  }
  function pvPack(a, b, k) {
    const mix = (u, v) => (u && v ? [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k] : u || v);
    return { bestOff: a.bestOffMs + (b.bestOffMs - a.bestOffMs) * k, best: mix(a.best.land, b.best.land), early: mix(a.early.land, b.early.land), late: mix(a.late.land, b.late.land) };
  }
  /** 소리 — 맞게 놓으면 맑은 소리 · 어긋나면 탁한 소리 */
  let AC = null;
  function tone(ok) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = ok ? 'triangle' : 'square'; o.frequency.setValueAtTime(ok ? 1320 : 180, t); if (ok) o.frequency.exponentialRampToValueAtTime(1760, t + 0.08);
      g.gain.setValueAtTime(ok ? 0.08 : 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (ok ? 0.18 : 0.12));
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.2);
    } catch { /* 소리 없이 */ }
  }
  function evaluateTrigger(sp, form, releaseDtMs, skill, win) {
    const f = CAST_FORMS[form], err = releaseDtMs === null ? -3 : -releaseDtMs / (win ?? f.windowMs), miss = Math.max(0, Math.abs(err) - 1), on = miss === 0;
    const r = { err, on, flaw: 'none', drift: 0, powerMult: Math.max(0.35, 1 - 0.18 * miss * miss), dist: 1 + (f.distMax - 1) * skill * (on ? 1 : Math.max(0, 1 - miss)), loft: Math.max(0.45, Math.min(1.8, 1 + 0.22 * err)) };
    if (!on) r.drift = (Math.random() < 0.5 ? -1 : 1) * Math.min(22, miss * 10 * f.driftK + (form === 'threequarter' ? 2 : 0));
    else if (form === 'threequarter' && skill < 1) r.drift = (Math.random() < 0.5 ? -1 : 1) * (1 - skill) * 4 * Math.random();
    if (releaseDtMs === null || err < -2.2) { r.flaw = 'short'; r.powerMult = Math.min(r.powerMult, 0.3); r.loft = 0.45; }
    return r;
  }
  /** 371(2) 던지기 자세 칸(오버헤드 34 ~ 39 · 쓰리쿼터 40 ~ 45 — 여섯 장씩) — 대 기울기에 가장 가까운 칸(게임 CAST_POSE_THETA) */
  const POSE_TH = { overhead: [165, 140, 105, 75, 55, 40], threequarter: [200, 165, 130, 90, 60, 45] };
  function castCol(form, theta) {
    const th = POSE_TH[form]; let b = 0;
    for (let i = 1; i < th.length; i++) if (Math.abs(th[i] - theta) < Math.abs(th[b] - theta)) b = i;
    return 34 + (form === 'threequarter' ? 6 : 0) + b;
  }
  /** 371(2) 감기 넉 장(46 ~ 49) — 대를 쥔 손은 그대로 · 반대 손이 핸들을 돌린다(100ms) */
  const crankIdx = () => Math.floor(now / 100) % 4;
  const styleKey = () => (O.rig === 'lure' ? 'lure' : O.rig === 'sinker' ? 'surf' : 'float');
  const PITCH = (20 * Math.PI) / 180, SP = Math.sin(PITCH), CP = Math.cos(PITCH), COT = CP / SP;
  const ROD_CPM = 33, ROD_MAX = 123, ROD_BUTT = 0.08, HANG_CELLS = 9, CAST_GRAV = 420;
  const lengthCells = (m) => Math.min(ROD_MAX, Math.max(40, m * ROD_CPM));
  const aimVec = () => { const a = (P.dir * Math.PI) / 4; return { x: Math.sin(a), y: Math.cos(a) }; };
  /** 대 3D 방향(지도 틀 — X 오른쪽 · Y 카메라 쪽 · Z 위) */
  function rodDir(aim, thetaDeg, sideDeg) {
    const th = (thetaDeg * Math.PI) / 180, sd = (sideDeg * Math.PI) / 180, rx = -aim.y, ry = aim.x, c = Math.cos(th), s2 = Math.sin(th);
    let X = c * aim.x, Y = c * aim.y, Z = s2;
    X = X * Math.cos(sd) + rx * Math.sin(sd); Y = Y * Math.cos(sd) + ry * Math.sin(sd); Z *= Math.cos(sd);
    const l = Math.hypot(X, Y, Z) || 1;
    return [X / l, Y / l, Z / l];
  }
  const proj3 = (v) => [v[0], v[1] * SP - v[2] * CP];
  /** 쥔 손(굽기가 칸마다 남긴 자리) — 없으면 몸 오른쪽 가슴께 */
  function handOf(name) {
    const h = handTab()?.[name], left = Math.round(P.x) - 32, top = Math.round(P.y) - 80;
    return h ? { x: left + h[0], y: top + h[1], front: h[2] === 1 } : { x: P.x + 5, y: P.y - 24, front: true };
  }
  function rodPoint(H, Lc, d, f, t) {
    const [px, py] = proj3(d);
    let x = H.x + px * Lc * t, y = H.y + py * Lc * t;
    if (t > 0) {
      // 휨 — 끝으로 갈수록(t²) · 휘두름에 뒤로 · 무게로 아래
      const th = (f.theta * Math.PI) / 180, [ex, ey] = proj3([-Math.sin(th) * f.aim.x, -Math.sin(th) * f.aim.y, Math.cos(th)]), k = Lc * t * t;
      x += ex * k * 0.24 * f.lagBend;
      y += ey * k * 0.24 * f.lagBend + CP * k * 0.13 * f.droop;
      if (f.pullVec) { const q = Math.pow(t, f.pullVec.p); x += f.pullVec.x * q; y += f.pullVec.y * q; }   // 371(3) 회수 처짐
    }
    return [x, y];
  }
  // ── 371(3) 회수 장력 · 초릿대 처짐(core RetrieveTension 그대로 — 시험장 땅은 물로 본다) ──
  const RT_MU = { sand: 0.45, gravel: 0.6, rock: 0.7 }, RT_SUB = 1 - 1.025 / 11.3;
  const dragG = (cda, v) => ((0.5 * 1025 * cda * v * v) / 9.81) * 1000;
  const hash01 = (n) => { let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b; x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x ^= x >>> 13; return ((x >>> 0) % 100000) / 100000; };
  /** 시험장 채비 → 장력 입력(찌 3g + 8g 찌 · 무거운 봉돌 40g · 루어 15g 미노우) */
  function rigTension(medium, t, v) {
    const kind = O.rig === 'sinker' ? 'sinker' : O.rig === 'lure' ? 'lure' : O.rig === 'none' ? 'bare' : 'float';
    const W = kind === 'sinker' ? 40 : kind === 'lure' ? 15 : kind === 'float' ? 3 : 1, Ws = W * RT_SUB, fb = kind === 'float' ? 8 : 0;
    let steady = 0, osc = 0;
    if (medium === 'air') steady = W + fb * 0.35;
    else if (kind === 'sinker' || kind === 'bare') {
      const bottom = O.bottom, mu = RT_MU[bottom]; steady = mu * Ws + dragG(1e-4, v);
      if (bottom !== 'sand') { const slot = Math.floor(t / 0.3), into = t - slot * 0.3, p = bottom === 'rock' ? 0.45 : 0.25; if (hash01(slot) < p) osc += mu * Ws * (0.8 + 0.7 * hash01(slot + 7919)) * Math.exp(-into / 0.12); }
    } else if (kind === 'lure') { const drag = dragG(2.2e-4, v); steady = drag + Ws * 0.2; osc += drag * 0.28 * Math.sin(2 * Math.PI * 8 * t); }
    else { const d = 0.014 * Math.cbrt(fb), cda = 0.5 * Math.PI * d * d / 4; steady = dragG(cda, v) + dragG(0.6e-4, v) + Ws * 0.25; osc += Math.min(steady * 0.8, 18 * O.wave) * Math.sin((2 * Math.PI * t) / (3 + O.wave)); }
    if (medium !== 'air') osc += steady * 0.12 * Math.sin(2 * Math.PI * 2.5 * t);
    return Math.max(0, steady + osc);
  }
  /** 대 길이 단추 → 대 쓰임(적합 채비 무게 상한 · 휨새) — 2.1m 루어대 · 3.6m 원투대 · 5.3m 갯바위 찌낚시대 */
  const rodBend = () => O.rodLen <= 2.5 ? { F: 7 * 2.5, p: 3.0 } : O.rodLen <= 4 ? { F: 113 * 2.0, p: 2.6 } : { F: 15 * 2.2, p: 2.0 };
  const PS = { x: 0, v: 0, p: 2.4, T: 0 };
  const castWind = () => { if (O.wind <= 0) return { x: 0, y: 0 }; const to = ((O.windFrom + 180) * Math.PI) / 180, a = O.wind * 5; return { x: Math.sin(to) * a, y: -Math.cos(to) * a }; };

  function startCharge() {
    if (P.busy > 0 || P.cs) return;
    if (P.tip) { say('대가 손에 없다 — 「새 대로」', 'mute'); return; }
    if (O.rig === 'none') { say('매단 채비가 없다', 'mute'); return; }
    if (P.wrapped) {
      if (Math.random() < snapChance(q())) { damage('rod_tip', '감긴 채 던졌다'); return; }
      say('줄이 감겨 채비가 나가지 않는다', 'warn'); return;
    }
    P.stow = 'hang';
    const sk = styleKey();
    P.cs = { phase: 'charge', sk, form: O.form, style: castSpecFor(CAST_STYLES[sk], O.form), kind: O.rig, clock: 0, power: 0, target: 0.45 + Math.random() * 0.4, hang: null, trail: null };
    refresh();
  }
  function releaseCharge() {
    const c = P.cs; if (!c || c.phase !== 'charge') return;
    c.from = castTheta(c.style, c.power); c.ms = 0; c.released = false; c.relTheta = null; c.phase = 'swing';
    // 371(4) 힘이 약할수록 느리게 휘두른다 · 채비는 대 끝에 줄로 매달려 끌려온다(물리)
    c.drive = C4.castDriveMs(CAST_FORMS[c.form].driveMs, c.power);
    c.sim = new C4.CastFlightSim(simSetup(c), c.from); c.anchor = null;
    // 371(5) 이 힘에서 가장 멀리 가는 순간(미리 센 표 — 없으면 정중앙) · 황동 창 반폭(던질수록 좁아짐)
    const pv = pvAt(c.power); c.bestOff = pv ? pv.bestOff : 0; c.win = winMs(); c.pv = pv;
    log(`휘두름 — ${FORM_KO[c.form]} · ${STYLE_KO[c.sk]} · 힘 ${Math.round(c.power * 100)}%`, 'mute');
  }
  /** 371 방아쇠 — 휘두르는 도중 C를 한 번 더(그 순간의 대 기울기가 탄도각) */
  function trigger() {
    const c = P.cs; if (!c || c.phase !== 'swing') return false;
    if (!c.released) {
      const dr = c.drive;
      c.relTheta = swingThetaAt(c.style, c.from, c.ms, dr);
      // 371(5) 판정 · 막대는 가장 좋은 순간 기준 · 창 안이면 그 순간 쪽으로 당겨 놓는다(창 안 보정)
      c.pressOff = c.ms - swingReleaseAtMs(dr); c.releaseDt = c.pressOff - c.bestOff;
      c.effOff = C4.assistedReleaseOff(c.pressOff, c.bestOff, c.win);
      c.hitStop = 45;   // 371(2) 놓는 순간 잠깐 멈칫(히트스톱)
      releaseLine();
    }
    return true;
  }
  function releaseLine() {
    const c = P.cs; if (!c || c.released) return;
    c.released = true;
    const res = evaluateTrigger(c.style, c.form, c.relTheta === null ? null : c.releaseDt, O.skill, c.win);
    c.res = res;
    if (c.relTheta === null) {
      // 371(4) 끝까지 놓지 않았다 — 원줄이 손가락에 걸려 채비가 대 끝을 감아 돌고 매달린다(날아가지 않는다)
      log('줄을 놓지 않았다 — 채비가 대 끝을 감아 돈다', 'warn');
      c.held = 1000;
      return;
    }
    // 371(4) 놓는 순간 — 채비는 대 끝 뒤 제자리 · 제 속도로 난다(대 끝에서 발사되지 않는다) · 옆으로 샌 만큼 수평 속도를 돌린다
    // 371(5) 놓는 때 — 창 안이면 가장 좋은 순간 쪽으로 당긴 때(창 밖은 누른 때 그대로)까지 같은 휘두름을 다시 돌린 물리로 놓는다
    //   (대 · 채비 자리와 속도가 모두 그 때의 것 — 예상 자리와 실제 착수가 같다)
    const relAt = swingReleaseAtMs(c.drive) + c.effOff;
    c.sim = C4.castSwungTo(simSetup(c), c.style, c.from, c.drive, relAt);
    const a = (res.drift * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), sim = c.sim;
    sim.release();
    P.casts = (P.casts ?? 0) + 1;
    c.fb = { off: c.pressOff - c.bestOff, win: c.win, at: now, ok: Math.abs(c.pressOff - c.bestOff) <= c.win };   // 371(5) 소리 · 표시는 황동 안이면 맞음
    tone(c.fb.ok);
    // 놓는 순간 예상 자리 — 같은 물리로 끝까지 세어 본다(옆으로 샘은 빼고)
    { const g = C4.castLandingSteps(simSetup(c), c.style, c.from, c.drive, relAt); let r = g.next(); while (!r.done) r = g.next();
      const L = r.value.land; c.pred = L ? [L[0] * ca - L[1] * sa, L[0] * sa + L[1] * ca] : null; }
    for (const b of [sim.A, sim.B]) if (b) b.v = [b.v[0] * ca - b.v[1] * sa, b.v[0] * sa + b.v[1] * ca, b.v[2]];
    c.anchor = c.lastTip ? { x: c.lastTip.x, y: c.lastTip.y, g: c.lastTip.g } : { x: P.x, y: P.y - 60, g: P.y };
    c.anchorSim = [...sim.tip]; c.relAtMs = now; c.simMs = relAt;   // 371(5) 물리 시계(휘두름 ms — 놓은 때부터)
    const R = simToScreen(c, sim.A.p, c.anchor);
    c.proj = { x: R.x, y: R.g, z: Math.max(0, R.g - R.y), vx: 0, vy: 0, vz: 0 };
    const th = c.relTheta;
    const why = res.flaw === 'short' ? (c.relTheta === null ? '놓치지 않아 앞에 처박힘' : '늦게 놓아 낮게 처박힘') : res.on ? '정투' : res.err > 0 ? '일찍 놓아 높이 뜸' : '늦게 놓아 낮게';
    log(`놓음 — 대 ${Math.round(th)}° · ${c.relTheta === null ? '' : `${c.releaseDt > 0 ? '+' : ''}${Math.round(c.releaseDt)}ms · `}${why}${res.drift ? ` · 옆으로 ${Math.abs(res.drift).toFixed(1)}°` : ''}`, res.on ? '' : 'warn');
  }
  /** 371(5) 젖히는(힘 모으는) 시계 배율 — 막대 × 「배운 뒤 빠르게」(게임 TUNING castAssist.chargeX · fastChargeX) */
  /** 371(5) 감기 배율 — 막대 + 숙련 몫(던진 횟수 200번에 +1 · 백래시 · 엉킴 난 판은 빼고 — 게임 castAssist.reelSkillX) */
  const reelRate = (c) => O.reelX + O.reelSkillX * (c?.sim && (c.sim.backlash || c.sim.tangled) ? 0 : Math.min(1, (P.casts ?? 0) / 200));
  const chargeRate = () => O.chargeX * (O.castSpeed === 'fast' ? O.fastChargeX : 1);
  function stepCast(dtMs) {
    const c = P.cs; if (!c) return;
    const dms = Math.min(50, dtMs) * O.slow, dt = dms / 1000;
    c.clock += dms;
    // 371 한 번 차오른다(왕복 없음) · 371(5) 젖히는 빠르기 막대 × 「배운 뒤 빠르게」면 젖힘도 빠르게(사용자 리포트 — 던지는 것만 빨라졌다)
    if (c.phase === 'charge') { c.chargeMs = (c.chargeMs ?? 0) + dms * chargeRate(); c.power = chargePowerAt(c.chargeMs); return; }
    if (c.phase === 'swing') {
      if (c.hitStop > 0) { c.hitStop -= dms; return; }   // 371(2) 히트스톱 — 휘두름 · 비행이 45ms 멈춘다
      // 371(5) 황동 근처에서 휘두름이 느려진다 — 「첫 캐스팅」 퀘스트를 끝내기 전(배우는 중)에는 늘 · 배운 뒤에는 「느리게」를 고르면(사용자 결정 · 기본 느리게)
      const near = !c.released && O.castSpeed !== 'fast' && Math.abs(c.ms - (swingReleaseAtMs(c.drive) + c.bestOff)) < c.win * 2;
      const sms = (near ? dms * 0.35 : dms) * O.swingX, sdt = sms / 1000;   // 371(5) 뻗는 빠르기 막대(물리는 휘두름 시계로 돌아 결과는 그대로)
      c.ms += sms;
      const tot = swingTotalMs(c.drive);
      if (c.sim.phase === 'swing') c.sim.stepSwing(swingThetaAt(c.style, c.from, Math.min(c.ms, tot), c.drive), sdt);   // 371(4) 놓기 전 — 물리 대 · 매단 채비
      if (!c.released && c.ms >= tot) releaseLine();   // 끝까지 누르지 않음 — 채비가 대 끝을 감아 돈다
      if (c.ms >= tot) c.phase = c.held ? 'held' : 'flight';
    }
    if (c.phase === 'held') {
      c.sim.stepSwing(c.style.thetaFollow, dt); c.held -= dms;
      if (c.held <= 0) { P.cs = null; restDangle(); refresh(); }
      return;
    }
    if (c.released && c.flightAt == null) c.flightAt = c.clock;   // 371(2) 줄 고리 · 잔상은 놓은 순간부터
    if ((c.phase === 'flight' || (c.phase === 'swing' && c.released)) && c.proj && !c.landed) {
      // 371 — 놓은 순간부터 난다(대는 끝 자리까지 휘두름을 마저 한다)
      // 371(4) 물리 한 걸음 — 대 끝은 휘두름 마무리로 · 채비는 줄을 끌며 난다 · C를 누르고 있으면 페더링
      const pr = c.proj, sim = c.sim, wasBl = sim.backlash;
      sim.feather = keys.has('c');
      // 371(5) 날아가는 동안만 시계를 빨리(캐릭터 크기 기준 2.6배 — 궤적 · 거리는 그대로) · 1/240초씩 잘게 돌려 예상 자리와 같은 궤적
      //   371(5) 대 마무리 각도 같은 시계로 센다(실제 시간으로 세면 일찍 놓은 짧은 비행에서 줄 당김이 달라져 예상 고리와 갈렸다)
      { const tot = dt * O.flightX, n = Math.max(1, Math.ceil(tot * 240)), h = tot / n;
        for (let i = 0; i < n && sim.phase === 'flight'; i++) { c.simMs += h * 1000; sim.stepFlight(swingThetaAt(c.style, c.from, c.simMs, c.drive), h); } }
      if (c.phase === 'flight') c.ms += dms;
      if (sim.backlash && !wasBl) log('백래시 — 스풀이 줄보다 빨리 돌았다', 'warn');
      const R = simToScreen(c, sim.A.p, c.lastTip ? { x: c.lastTip.x, y: c.lastTip.y, g: c.lastTip.g } : c.anchor);
      pr.vx = (R.x - pr.x) / dt; pr.vy = (R.g - pr.y) / dt; pr.vz = (Math.max(0, R.g - R.y) - pr.z) / dt;
      pr.x = R.x; pr.y = R.g; pr.z = Math.max(0, R.g - R.y);
      if (sim.phase === 'landed') {
        pr.z = 0; c.landed = true; c.phase = 'settle'; c.since = 0; c.bail = true; c.land = { x: pr.x, y: pr.y }; splash(pr.x, pr.y);   // 371(6) 던질 때 연 베일은 열린 채(c.bail)
        c.landTip = c.lastTip ? { x: c.lastTip.x, y: c.lastTip.y, g: c.lastTip.g } : c.anchor;
        const dM = Math.hypot(sim.landAt[0], sim.landAt[1]), rk = `${O.rig}|${O.rodLen}|${O.reel}|${O.form}`;
        P.rec = P.rec || {};
        const prev = P.rec[rk];
        if (prev === undefined || dM > prev) P.rec[rk] = dM;
        // 371(5) 이번 비거리 · 새 기록(켜 두었으면 · 처음 던진 것은 기록만)
        // 371(5) 거리는 떨어진 자리 위에(사용자 결정 — 눈이 이미 그곳을 본다)
        const isRec = O.rec && prev !== undefined && dM > prev + 0.05;
        c.distTag = { x: pr.x, y: pr.y, msg: isRec ? `새 기록 ${dM.toFixed(1)}m` : `${dM.toFixed(1)}m`, at: now };
        log(isRec ? `새 기록 ${dM.toFixed(1)}m` : `${dM.toFixed(1)}m`, 'mute');
        log(`착수 — ${dM.toFixed(1)}m${sim.tangled ? ' · 줄 엉킴' : ''}${sim.feather ? ' · 페더링' : ''}`, sim.tangled ? 'warn' : 'mute');
      }
    } else if (c.sim && c.sim.phase === 'landed' && c.phase === 'settle') c.sim.stepFlight(c.style.thetaFollow, dt * O.settleX);   // 줄이 채비보다 늦게 내려앉는다 · 371(5) 자리 잡는 시계(기본 2.1배 — 사용자 조율 · 막대)
    if (c.phase === 'flight') return;
    if (c.phase === 'settle') {
      c.since = (c.since ?? 0) + dms;
      if (c.since > 1400) {
        // 371 — 끌려오는 회수(사용자 「자석처럼 … 아니라 … 질질 끌려오듯이」): 감는 속도(약 2m/s · 32px = 1m)로 땅을 튀며 · 6초 넘지 않게
        const d0 = Math.hypot(c.land.x - P.x, c.land.y - P.y);
        c.phase = 'back'; c.back = { v: Math.max(2 * 32, d0 / 6), lift: 0, trav: 0, vx: 0, vy: 0 };
        if (c.bail) { c.bail = false; bailClick(); log('베일 닫힘 — 핸들 첫 바퀴', 'mute'); }   // 371(6) 감기 시작 = 닫힘
      }
      return;
    }
    if (c.phase === 'back' && c.sim && c.sim.phase === 'landed') {
      // 371(5) 감는 만큼 줄이 대 끝으로 들어간다 — 늘어진 줄이 먼저 펴지고, 팽팽해지면 그때 찌가 끌려온다(찌는 떨어진 자리에서 그대로 출발)
      const r = c.sim.reelIn(52, dt, 1.8 * reelRate(c), true, O.settleX), A = c.sim.A.p, T = c.sim.tip;
      const R = simToScreen(c, A, c.landTip);
      c.back.vx = (R.x - c.proj.x) / Math.max(dt, 1e-3); c.back.vy = (R.g - c.proj.y) / Math.max(dt, 1e-3);
      c.proj.x = R.x; c.proj.y = R.g; c.proj.z = 0; c.back.taut = r.taut;
      if (Math.hypot(A[0] - T[0], A[1] - T[1]) < 1.2) { P.cs = null; restDangle(); refresh(); }
      return;
    }
    if (c.phase === 'back' && c.proj) {
      const bk = c.back, aim = aimVec(), tx = P.x + aim.x * 18, ty = P.y + aim.y * 18;
      if (bk.lift > 0) {
        bk.lift = Math.min(1, bk.lift + dt / 0.35);
        c.proj.z = bk.lift * 26;
        if (bk.lift >= 1) { P.cs = null; restDangle(); refresh(); }
        return;
      }
      const dx = tx - c.proj.x, dy = ty - c.proj.y, d = Math.hypot(dx, dy), step = Math.min(d, bk.v * dt);
      bk.vx = d ? (dx / d) * bk.v : 0; bk.vy = d ? (dy / d) * bk.v : 0;
      c.proj.x += d ? (dx / d) * step : 0; c.proj.y += d ? (dy / d) * step : 0; bk.trav += step;
      c.proj.z = Math.abs(Math.sin(bk.trav * 0.12)) * 3;   // 땅 위 — 돌 · 풀에 걸려 튄다
      if (d < 6) bk.lift = 0.0001;
    }
  }
  /** 이번 프레임의 대 그림(게임 rodCastFrame과 같은 값) · 371(2) 휨은 스프링 값 */
  function castFrame() {
    const f = castFrame0(); if (!f) return f;
    f.lagBend = BS.bend;
    // 371(3) 회수 처짐 — 3D에서 대 끝 → 채비 방향의 「대 축에 수직인 몫」(게임 RodCastView와 같은 식)
    const c = P.cs;
    if (Math.abs(PS.x) > 2e-4 && c && c.proj) {
      const H = handOf(`v${P.dir}_${frameCol()}`), d0 = rodDir(f.aim, f.theta, f.sideDeg), L = lengthCells(O.rodLen), gR = c.proj.y;
      const zH = Math.max(0, (P.y - H.y) / CP), rig3 = [c.proj.x - H.x, (gR - P.y) / SP, c.proj.z - zH];
      const u = [rig3[0] - d0[0] * L, rig3[1] - d0[1] * L, rig3[2] - d0[2] * L], ud = u[0] * d0[0] + u[1] * d0[1] + u[2] * d0[2];
      let w = [u[0] - ud * d0[0], u[1] - ud * d0[1], u[2] - ud * d0[2]]; const wl = Math.hypot(...w) || 1; w = w.map((q) => q / wl);
      const [px, py] = proj3(w), a = PS.x * L;
      f.pullVec = { x: px * a, y: py * a, p: PS.p };
    }
    return f;
  }
  /** 방아쇠 창 = 371(5) 가장 멀리 가는 순간 ± 창 반폭 동안 대가 지나는 기울기 · 누른 뒤 1초는 남겨 누른 자리를 찍는다(일찍 = 뒤쪽 · 늦게 = 앞쪽) */
  function trigOf(c) {
    if (c.drive == null || (c.released && !(c.fb && now - c.fb.at < 1000))) return null;
    const at = swingReleaseAtMs(c.drive) + (c.bestOff ?? 0), w = c.win ?? CAST_FORMS[c.form].windowMs;
    const lo = swingThetaAt(c.style, c.from, at + w, c.drive), hi = swingThetaAt(c.style, c.from, at - w, c.drive);
    const mark = c.released && c.fb ? { theta: swingThetaAt(c.style, c.from, swingReleaseAtMs(c.drive) + c.pressOff, c.drive), inside: Math.abs(c.fb.off) <= c.fb.win, a: 1 - Math.max(0, (now - c.fb.at - 700) / 300) } : null;
    return { theta: c.style.thetaRelease, lo, hi, mark };
  }
  function castFrame0() {
    const c = P.cs; if (!c) return null;
    const base = { aim: aimVec(), sideDeg: c.style.sideDeg * handSign(), kind: c.kind, wind: castWind() };
    if (c.phase === 'charge') return { ...base, phase: 'charge', theta: castTheta(c.style, c.power), lagBend: 0, droop: 0.15 };
    if (c.phase === 'swing') return { ...base, phase: 'swing', theta: swingThetaAt(c.style, c.from, c.ms, c.drive), lagBend: 0, droop: 0.1, trigger: trigOf(c) };
    if (c.phase === 'held') return { ...base, phase: 'swing', theta: c.style.thetaFollow, lagBend: 0, droop: 0.1 };
    const rig = c.proj ? { x: c.proj.x, y: c.proj.y - c.proj.z, vx: c.proj.vx, vy: c.proj.vy - c.proj.vz } : null;
    if (c.phase === 'flight' && rig) return { ...base, phase: 'flight', theta: c.style.thetaFollow + 10, lagBend: -0.3, droop: 0.25, rig, trigger: trigOf(c) };
    if (c.phase === 'back' && rig) return { ...base, phase: 'reel', theta: 52, lagBend: 0, droop: 0.12, crank: crankIdx(), rig: { ...rig, vx: c.back?.vx ?? 0, vy: c.back?.vy ?? 0 } };
    if (c.phase === 'settle' && rig) return { ...base, phase: 'settle', theta: 42, lagBend: 0, droop: 0.35, rig, since: c.since ?? 0 };
    return { ...base, phase: 'settle', theta: 42, lagBend: 0, droop: 0.35 };
  }
  const splashes = [];
  function splash(x, y) { for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 14 + Math.random() * 18; splashes.push({ x, y, dx: Math.cos(a) * v, dy: Math.sin(a) * v, t: 0 }); } }

  // ── 371(2) 낚시 그림 점 모으기 — 사람 그림 깊이보다 뒤면 버리고(입체 가림) · 땅 y를 붙여 집 · 나무와 같은 y 차례에 끼운다 ──
  //   (게임 RodCastView — 옛 시험장은 대를 손이 앞이면 통째로 몸 앞 · 줄과 찌는 맨 마지막에 그려 뒷모습일 때 늘 몸 앞이었다)
  let rodPx = [], topPx = [];
  const OCC_EPS = 1.5;
  /**
   * 371(5) 쥔 손이 몸의 어느 쪽인가(기하 — 깊이 숫자가 아니라 방향으로 가른다 · 사용자 리포트 「손이 몸 뒤쪽이면 어떠한 일이 있더라도 몸 앞으로 나오면 안 됨」).
   * 대는 쥔 손을 지나는 세로 면 안에서만 움직인다 — 손이 카메라 반대쪽이면 그 면이 몸 가운데보다 뒤라 대는 몸 · 머리에 늘 가려진다(far).
   * 손이 카메라 쪽인 뒷모습 대각선은 젖힌 대가 뒤통수 가장자리를 스친다 — 머리(손보다 위 칸)에는 가려진다(사용자 결정).
   * 앞모습 쪽(아래를 봄)은 젖힌 대가 카메라 반대쪽으로 넘어가 큰 머리 뒤에 있다 — 머리에 가려진다(둘레 — R1 · L7에서 대가 얼굴 위를 지나던 것).
   * 뒷모습 정면도 머리가 가린다(왼손일 때만 뒤통수 위에 보이던 좌우 어긋남 — 세워 든 대와 같은 규칙).
   */
  let ROCC = null;
  function rodOcclusion(aim, hand, handY) {
    const side = hand === 'L' ? { x: aim.y, y: -aim.x } : { x: -aim.y, y: aim.x };   // 쥔 손 쪽(지도 틀 — y 남쪽 = 카메라 쪽)
    return { far: side.y < -0.3, head: Math.abs(aim.y) > 0.3, hy: handY };   // 옆모습(오른쪽 · 왼쪽 정면)만 실제 깊이 — 손이 카메라 쪽이면 대가 뺨 앞을 지난다
  }
  function pdot(x, y, col, a, w, g) {
    const ix = Math.round(x), iy = Math.round(y);
    if (w !== null) {
      const md = manDepth(ix + 0.5, iy + 0.5);
      if (md !== null && (md > w + OCC_EPS || (ROCC && (ROCC.far || (ROCC.head && iy < ROCC.hy - 1))))) return;
    }
    rodPx.push([ix, iy, g, col, a]);
  }
  const tdot = (x, y, col, a = 1) => topPx.push([Math.round(x), Math.round(y), 0, col, a]);
  function shapePx(kind, x, y, flip, w, g) {
    const sh = SHAPES[kind]; if (!sh) return;
    sh.rows.forEach((row, j) => [...row].forEach((ch, i) => { const c = PAL[ch]; if (c) pdot(x + (flip ? sh.ox - i : i - sh.ox), y + 1 + j, c, 1, w, g); }));
  }
  /** 손 깊이 — 손 픽셀(없으면 둘레 2칸에서 가장 가까운 칠한 칸) · 그것도 없으면 땅 위 높이로 어림(게임 handPoint) */
  function handDepth(H, ground) {
    let best = null, bd = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = manDepth(H.x + dx + 0.5, H.y + dy + 0.5); if (d !== null && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = d; } }
    return best !== null ? best + 0.5 : ptAboveGround(H.x, H.y, ground).w;
  }
  // 371(2) 대 휨 스프링(RodCastView.stepBend) — 대 기울기의 각가속도가 끝을 반대로 민다 · 3.2Hz · 감쇠 0.18
  const BS = { bend: 0, v: 0, pth: null, pom: 0, last: null };
  function stepBend(theta, dt, phase) {
    if (dt <= 0) return;
    if (BS.pth === null || BS.last === null || (phase === 'charge' && BS.last !== 'charge')) { Object.assign(BS, { pth: theta, pom: 0, bend: 0, v: 0, last: phase }); return; }
    const om = (theta - BS.pth) / dt, al = (om - BS.pom) / dt;
    BS.pth = theta; BS.pom = om; BS.last = phase;
    const K = 404, C = 7.2, G = 0.14, n = 6, h = dt / n;
    for (let i = 0; i < n; i++) { BS.v += (-K * BS.bend - C * BS.v - G * Math.max(-6000, Math.min(6000, al))) * h; BS.bend += BS.v * h; }
    BS.bend = Math.max(-1.3, Math.min(1.5, BS.bend));
  }

  /** 손 쪽 그림 — 표적 호 · 대 끝 잔상 · 대 · 가이드 · 릴(핸들은 반대 손 쪽) · 매단 채비 */
  function drawRodNear(f, H, dtMs) {
    const c = P.cs, Lc = lengthCells(O.rodLen), d = rodDir(f.aim, f.theta, f.sideDeg);
    const hw = handDepth(H, P.y), dw = (d[1] * CP + d[2] * SP) * Lc, gAt = (t) => P.y + d[1] * Lc * t;
    const brass = (ix, iy) => { tdot(ix + 1, iy + 2, '#1a1d24', 0.7); tdot(ix + 2, iy + 1, '#1a1d24', 0.7); tdot(ix, iy, '#e0b04c'); tdot(ix + 1, iy, '#e0b04c'); tdot(ix, iy + 1, '#8a6a2c'); tdot(ix + 1, iy + 1, '#8a6a2c'); };
    // 표적 호(힘을 모으는 동안) — 대 끝이 힘 0 ~ 1에 그리는 길 · 표적은 황동
    if (f.phase === 'charge') {
      let prev = null;
      for (let i = 0; i <= 40; i++) {
        const p = i / 40, [px, py] = proj3(rodDir(f.aim, castTheta(c.style, p), f.sideDeg)), ix = Math.round(H.x + px * Lc), iy = Math.round(H.y + py * Lc);
        if (prev && prev[0] === ix && prev[1] === iy) continue;
        prev = [ix, iy];
        if (Math.abs(p - c.target) <= c.style.targetHalf) brass(ix, iy);
        else if (i % 2 === 0) { tdot(ix + 1, iy + 1, '#1a1d24', 0.55); tdot(ix, iy, '#f4f1e8', 0.9); }
      }
    }
    // 371(2) 방아쇠 창 — 놓기 좋은 순간 ± windowMs 동안 대 끝이 지나는 길이 황동
    if (f.trigger) {
      const tg = f.trigger, span = Math.max(4, tg.hi - tg.lo), lo = Math.min(tg.lo - span, tg.mark ? tg.mark.theta - 2 : Infinity), hi = Math.max(tg.hi + span, tg.mark ? tg.mark.theta + 2 : -Infinity);
      let prev = null;
      for (let i = 0; i <= 36; i++) {
        const th = lo + ((hi - lo) * i) / 36, [px, py] = proj3(rodDir(f.aim, th, f.sideDeg)), ix = Math.round(H.x + px * Lc), iy = Math.round(H.y + py * Lc);
        if (prev && prev[0] === ix && prev[1] === iy) continue;
        prev = [ix, iy];
        if (th >= tg.lo && th <= tg.hi) brass(ix, iy);
        else if (i % 2 === 0) { tdot(ix + 1, iy + 1, '#1a1d24', 0.55); tdot(ix, iy, '#f4f1e8', 0.9); }
      }
      // 371(5) 누른 자리 — 황동 안 초록 · 밖 빨강(호의 뒤쪽 = 일찍 · 앞쪽 = 늦게) · 1초 뒤 사라짐
      if (tg.mark && tg.mark.a > 0) {
        const [px, py] = proj3(rodDir(f.aim, tg.mark.theta, f.sideDeg)), ix = Math.round(H.x + px * Lc), iy = Math.round(H.y + py * Lc), col = tg.mark.inside ? '#4af2a1' : '#ff6a5a';
        for (let dy2 = -3; dy2 <= 3; dy2++) for (let dx2 = -3; dx2 <= 3; dx2++) { const m2 = Math.abs(dx2) + Math.abs(dy2); if (m2 <= 3) tdot(ix + dx2, iy + dy2, m2 === 3 ? '#1a1d24' : m2 === 0 ? '#ffffff' : col, tg.mark.a); }
      }
    }
    const [tipX, tipY] = rodPoint(H, Lc, d, f, 1), wTip = hw + dw;
    c.lastTip = { x: tipX, y: tipY, w: wTip, g: gAt(1) };
    // 371(2) 대 끝 잔상 — 휘두르는 동안 · 놓은 직후(채찍 끝이 그은 자리 · 110ms)
    if (f.phase === 'swing' || (f.phase === 'flight' && c.flightAt != null && c.clock - c.flightAt < 130)) (c.tt ??= []).push({ x: tipX, y: tipY, t: c.clock });
    c.tt = (c.tt ?? []).filter((p) => c.clock - p.t < 110);
    for (let i = 1; i < c.tt.length; i++) {
      const a = c.tt[i - 1], b = c.tt[i], k = 1 - (c.clock - b.t) / 110, m = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
      for (let j = 0; j <= m; j += 2) pdot(a.x + ((b.x - a.x) * j) / m, a.y + ((b.y - a.y) * j) / m, '#f4f1e8', 0.45 * k, null, P.y);
    }
    // 대 — 손잡이(굵게) · 블랭크 · 가이드 — 점마다 깊이(손 → 끝)
    let lx = NaN, ly = NaN;
    const n = Math.ceil(Lc * (1 + ROD_BUTT)) * 2;
    for (let i = 0; i <= n; i++) {
      const t = -ROD_BUTT + ((1 + ROD_BUTT) * i) / n, [wx, wy] = rodPoint(H, Lc, d, f, t), ix = Math.round(wx), iy = Math.round(wy);
      if (ix === lx && iy === ly) continue;
      lx = ix; ly = iy;
      const w = hw + dw * t, g = gAt(t);
      if (t < 0.06) { pdot(ix, iy, '#17191d', 1, w, g); pdot(ix, iy + 1, '#17191d', 1, w, g); } else pdot(ix, iy, '#2c313a', 1, w, g);
    }
    for (const t of [0.34, 0.54, 0.71, 0.85]) { const [wx, wy] = rodPoint(H, Lc, d, f, t); pdot(wx, wy + 1, '#a9b2bc', 1, hw + dw * t, gAt(t)); }
    if (P.guide) { const [wx, wy] = rodPoint(H, Lc, d, f, 0.985); tdot(wx - 1, wy, '#e8702a'); tdot(wx, wy - 1, '#e8702a'); }
    // 릴 — 손 조금 앞 · 대 아래 · 371(2) 핸들은 대를 쥔 손의 반대쪽(감는 동안 넉 자리로 돈다)
    {
      const [wx, wy] = rodPoint(H, Lc, d, f, 0.05), ix = Math.round(wx), iy = Math.round(wy), w = hw + dw * 0.05, g = gAt(0.05);
      const rows = { spin: ['.k.', 'kmk', 'kMk', '.k.'], bait: ['kkk', 'mMm'], drum: ['.kk.', 'kmMk', 'kMmk', '.kk.'] }[O.reel], oy = O.reel === 'bait' ? -2 : 1, ox = -Math.floor(rows[0].length / 2);
      rows.forEach((row, j) => [...row].forEach((ch, k) => { if (ch !== '.') pdot(ix + ox + k, iy + oy + j, ch === 'k' ? '#1c1e22' : ch === 'm' ? '#9aa3ad' : '#5f6874', 1, w, g); }));
      const sgn = O.hand === 'L' ? 1 : -1, side = [sgn * -f.aim.y, sgn * f.aim.x, 0], [sx, sy] = proj3(side), sl = Math.hypot(sx, sy) || 1, hx = sx / sl, hy = sy / sl;
      const ph = ((f.crank ?? 1) % 4) * (Math.PI / 2), cr = Math.cos(ph), sr = Math.sin(ph), sw = w + side[1] * CP * 3;
      pdot(ix + hx * 1.5, iy + oy + 1 + hy * 1.5, '#1c1e22', 1, sw, g);
      // 374 손잡이는 핸들 축에 수직인 면에서 돈다(0 위 · 1 앞 · 2 아래 · 3 뒤 — 몸 그림 넉 장과 같은 원 · 게임 RodCastView와 같은 식)
      const al = Math.hypot(f.aim.x, f.aim.y) || 1, ax = f.aim.x / al, ay = f.aim.y / al, c52 = Math.cos(52 * Math.PI / 180), s52 = Math.sin(52 * Math.PI / 180), KR = 2.2;
      const [kdx, kdy] = proj3([KR * (-ax * s52 * cr + ax * c52 * sr), KR * (-ay * s52 * cr + ay * c52 * sr), KR * (c52 * cr + s52 * sr)]);
      pdot(ix + hx * 2.5 + kdx, iy + oy + 1 + hy * 2.5 + kdy, '#d8dde3', 1, sw, g);
    }
    // 371(4) 휘두르는 동안 — 물리의 채비 자리(대 끝에 끌려오는 진자 · 놓는 순간에도 대 끝 뒤)
    if (f.phase === 'swing' && c.sim && c.sim.phase === 'swing') {
      const tip = { x: tipX, y: tipY, g: gAt(1) }, R2 = simToScreen(c, c.sim.A.p, tip);
      const m = Math.max(1, Math.round(Math.hypot(R2.x - tipX, R2.y - tipY)));
      for (let k = 1; k <= m; k++) pdot(tipX + ((R2.x - tipX) * k) / m, tipY + ((R2.y - tipY) * k) / m, '#e9edf1', 0.7, wTip, gAt(1));
      if (c.sim.B) { const L2 = simToScreen(c, c.sim.B.p, tip); shapePx('sinker', Math.round(L2.x), Math.round(L2.y) - 1, false, wTip, gAt(1)); }
      shapePx(f.kind, Math.round(R2.x), Math.round(R2.y), false, wTip, gAt(1));
      c.hang = null;
      return;
    }
    // 대 끝에 매단 채비(던지기 전) — 진자 · 깊이는 대 끝
    if (f.phase === 'charge' || f.phase === 'swing') {
      const L = f.kind === 'lure' ? 6 : HANG_CELLS, dt = (Math.min(50, dtMs) * O.slow) / 1000;
      let h = c.hang;
      if (!h || Math.hypot(tipX - h.tx, tipY - h.ty) > 60) h = c.hang = { x: tipX, y: tipY + L, vx: 0, vy: 0, tx: tipX, ty: tipY };
      const steps = 8, hs = dt / steps, ptx = h.tx, pty = h.ty, tvx = dt > 0 ? (tipX - ptx) / dt : 0, tvy = dt > 0 ? (tipY - pty) / dt : 0;
      for (let k = 1; k <= steps && hs > 0; k++) {
        const kx = ptx + ((tipX - ptx) * k) / steps, ky = pty + ((tipY - pty) * k) / steps;
        h.vy += 1500 * hs; const damp = Math.exp(-3.2 * hs); h.vx *= damp; h.vy *= damp;
        const rx = h.vx - tvx, ry = h.vy - tvy, rs = Math.hypot(rx, ry);
        if (rs > 80) { h.vx = tvx + (rx / rs) * 80; h.vy = tvy + (ry / rs) * 80; }
        let nx = h.x + h.vx * hs, ny = h.y + h.vy * hs;
        const ddx = nx - kx, ddy = ny - ky, l = Math.hypot(ddx, ddy) || 1;
        nx = kx + (ddx / l) * L; ny = ky + (ddy / l) * L;
        h.vx = (nx - h.x) / hs; h.vy = (ny - h.y) / hs; h.x = nx; h.y = ny;
      }
      h.tx = tipX; h.ty = tipY;
      const x0 = Math.round(tipX), y0 = Math.round(tipY), x1 = Math.round(h.x), y1 = Math.round(h.y), m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1), g = gAt(1);
      for (let k = 1; k <= m; k++) pdot(x0 + ((x1 - x0) * k) / m, y0 + ((y1 - y0) * k) / m, '#e9edf1', 0.7, wTip, g);
      shapePx(f.kind, x1, y1, false, wTip, g);
    }
  }
  /** 371(5) 조준 띠 · 세 고리(일찍 · 맞게 · 늦게) · 놓는 순간 예상 자리 · 놓은 뒤 막대 — 글 대신 가리킴 */
  function drawCastGuide() {
    const c = P.cs;
    const toS = (m) => [P.x + m[0] * SIM_PPM, P.y + m[1] * SIM_PPM];
    const ring = (m, r, col, a, dashed) => {
      const [x, y] = toS(m), n = Math.max(14, Math.round(r * 6));
      for (let i = 0; i < n; i++) { if (dashed && i % 2) continue; const t = (i / n) * Math.PI * 2; tdot(x + Math.cos(t) * r, y + Math.sin(t) * r * 0.55, col, a); }
    };
    if (c && (c.phase === 'charge' || (c.phase === 'swing' && !c.released))) {
      const aim = aimVec(), far = PV.tab.reduce((m, t) => Math.max(m, t.best.land ? Math.hypot(t.best.land[0], t.best.land[1]) : 0), 0) || 30;
      for (let d = 1.5; d <= far + 4; d += 0.9) { const [x, y] = toS([aim.x * d, aim.y * d]); tdot(x, y, '#f4f1e8', 0.35); }   // 조준 띠 — 실제로 날아갈 줄기
      const pv = c.phase === 'charge' ? pvAt(c.power) : c.pv;
      if (pv) { ring(pv.early, 4, '#9fd0e4', 0.85, true); ring(pv.late, 4, '#e8a07a', 0.85, true); ring(pv.best, 6, '#e0b04c', 1, false); ring(pv.best, 5, '#8a6a2c', 0.9, false); }
      else { const [x, y] = toS([aim.x * 2.5, aim.y * 2.5]); for (let i = 0; i < 3; i++) { const t = now / 200 + i * 2.1; tdot(x + Math.cos(t) * 3, y + Math.sin(t) * 2, '#f4f1e8', 0.8); } }   // 세는 중
    }
    if (c && c.pred && !c.landed) { ring(c.pred, 6, '#ffffff', 0.95, false); ring(c.pred, 2, '#ffffff', 0.95, false); }   // 놓는 순간 예상 자리
  }
  /** 날아가는 · 내려앉은 · 끌려오는 채비 — 대 끝에서 줄(점마다 깊이 · 땅 y) */
  function drawRodFar(f, dtMs) {
    const c = P.cs; if (!f.rig || !c.lastTip || !c.proj) return;
    const tipX = c.lastTip.x, tipY = c.lastTip.y, wTip = c.lastTip.w, gTip = c.lastTip.g, R2 = { x: f.rig.x, y: f.rig.y }, since = f.since ?? 0;
    if (c.sim && c.sim.phase !== 'swing') {
      // 371(4) 물리 줄 마디 그대로 — 공기에 밀려 배가 지고 · 채비보다 늦게 내려앉는다 · 찌 채비는 봉돌이 따로 난다
      const tip = { x: tipX, y: tipY, g: gTip }, pts = c.sim.nodes.map((q) => simToScreen(c, q, tip));
      const RR = simToScreen(c, c.sim.A.p, tip); pts[pts.length - 1] = RR;
      // 그림의 대 끝 ↔ 물리 대 끝 차이를 대 끝 1 → 채비 0으로 줄 따라 고르게 나눠 더한다(채비 자리는 그대로)
      { const st = simToScreen(c, c.sim.tip, tip), ex = tip.x - st.x, ey = tip.y - st.y, eg = tip.g - st.g, N = pts.length - 1;
        for (let i = 0; i < N; i++) { const w = 1 - i / N; pts[i] = { x: pts[i].x + ex * w, y: pts[i].y + ey * w, g: pts[i].g + eg * w }; } }
      const wR2 = ptAboveGround(RR.x, RR.y, RR.g).w, tot = pts.length - 1;
      let lx2 = NaN, ly2 = NaN;
      for (let i = 0; i < tot; i++) {
        const a = pts[i], b = pts[i + 1], m = Math.max(1, Math.min(600, Math.round(Math.hypot(b.x - a.x, b.y - a.y))));
        for (let j = 0; j <= m; j++) {
          const t = j / m, x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
          if (x === lx2 && y === ly2) continue;
          lx2 = x; ly2 = y;
          pdot(x, y, '#e9edf1', 0.8, wTip + (wR2 - wTip) * ((i + t) / tot), a.g + (b.g - a.g) * t);
        }
      }
      if (c.sim.B) {
        const L2 = simToScreen(c, c.sim.B.p, tip), m = Math.max(1, Math.round(Math.hypot(L2.x - RR.x, L2.y - RR.y)));
        for (let j = 1; j <= m; j++) pdot(RR.x + ((L2.x - RR.x) * j) / m, RR.y + ((L2.y - RR.y) * j) / m, '#e9edf1', 0.55, wR2, RR.g);
        shapePx('sinker', Math.round(L2.x), Math.round(L2.y) - 1, false, wR2, L2.g);
      }
      let ry = RR.y;
      if (f.phase === 'settle') ry += Math.sin(since * 0.024) * 2.2 * Math.exp(-since / 320) + 1;
      const spin = (f.kind === 'lure' || f.kind === 'sinker') && f.phase === 'flight' && Math.floor(now / 70) % 2 === 1;
      shapePx(f.kind, Math.round(RR.x), Math.round(ry) - 1, spin, wR2, RR.g);
      return;
    }
    if (f.phase === 'settle') R2.y += Math.sin(since * 0.024) * 2.2 * Math.exp(-since / 320) + 1;
    const gR = c.proj.y, wR = ptAboveGround(R2.x, R2.y, gR).w;
    const wl = Math.hypot(f.wind.x, f.wind.y), wk = wl > 0 ? Math.min(46, wl * 0.11) / wl : 0;
    // 371(2) 놓은 직후 줄이 고리로 펴져 나간다(처짐이 크게 시작해 0.12초에 잦아든다)
    const loop = f.phase === 'flight' && c.flightAt != null ? 0.28 * Math.exp(-(c.clock - c.flightAt) / 120) : 0;
    const slack = (f.phase === 'flight' ? 0.06 : f.phase === 'reel' ? 0.03 : 0.16) + loop, span = Math.hypot(R2.x - tipX, R2.y - tipY);
    const C = { x: (tipX + R2.x) / 2 + f.wind.x * wk, y: (tipY + R2.y) / 2 + f.wind.y * wk + span * slack };
    const segs = Math.max(8, Math.min(400, Math.round(span)));
    let lx = NaN, ly = NaN;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, cc = t * t;
      const x = Math.round(a * tipX + b * C.x + cc * R2.x), y = Math.round(a * tipY + b * C.y + cc * R2.y);
      if (x === lx && y === ly) continue;
      lx = x; ly = y;
      pdot(x, y, '#e9edf1', 0.8, wTip + (wR - wTip) * t, gTip + (gR - gTip) * t);
    }
    const gx = Math.round(R2.x), gy = Math.round(R2.y);
    // 찌 채비 — 찌 아래 봉돌 · 바늘이 뒤따라 흔들린다
    if (f.phase === 'flight' && (f.kind === 'ball' || f.kind === 'stick')) {
      const sp = Math.hypot(f.rig.vx, f.rig.vy) || 1, want = { x: R2.x - (f.rig.vx / sp) * 9, y: R2.y - (f.rig.vy / sp) * 9 + 5 };
      const tr = c.trail ?? (c.trail = { ...want }), k = 1 - Math.exp(-((Math.min(50, dtMs) * O.slow) / 1000) * 9);
      tr.x += (want.x - tr.x) * k; tr.y += (want.y - tr.y) * k;
      const m = Math.max(1, Math.round(Math.hypot(tr.x - gx, tr.y - gy)));
      for (let j = 1; j <= m; j++) pdot(gx + ((tr.x - gx) * j) / m, gy + ((tr.y - gy) * j) / m, '#e9edf1', 0.55, wR, gR);
      shapePx('sinker', Math.round(tr.x), Math.round(tr.y) - 1, false, wR, gR);
    } else c.trail = null;
    const spin = (f.kind === 'lure' || f.kind === 'sinker') && f.phase === 'flight' && Math.floor(now / 70) % 2 === 1;
    shapePx(f.kind, gx, gy - 1, spin, wR, gR);
  }

  // ── 입력 — 화살표 · WASD · Shift 뛰기 · H · 화면 누르고 있기 ──
  const keys = new Set();
  const playVisible = () => !$('tab-play').hidden;
  window.addEventListener('keydown', (e) => {
    if (!playVisible() || e.target.closest('input,select,textarea')) return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'shift'].includes(k)) { keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
    if (k === 'h' && !e.repeat) pressH();
    if (k === 'r' && !e.repeat) toggleBail();   // 371(6) 베일 열기 / 닫기
    if (k === 'c' && !e.repeat) { if (!trigger()) startCharge(); }   // 371 휘두르는 도중이면 방아쇠
  });
  window.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'c') releaseCharge(); });
  window.addEventListener('blur', () => keys.clear());
  let ptr = null;
  const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * VW + cam.x, y: ((e.clientY - r.top) / r.height) * VH + cam.y }; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptr = toWorld(e); cv.focus({ preventScroll: true }); });
  // 371(6) 휠 = 드랙 노브(위로 조임 · 아래로 풂) — 대를 든 채(게임 필드와 같은 규칙) · 페이지는 굴리지 않는다
  cv.addEventListener('wheel', (e) => { if (P.tip) return; e.preventDefault(); turnKnob(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  cv.addEventListener('pointermove', (e) => { if (ptr) ptr = toWorld(e); });
  const ptrEnd = () => { ptr = null; };
  cv.addEventListener('pointerup', ptrEnd); cv.addEventListener('pointercancel', ptrEnd);

  const cam = { x: 0, y: 0 };

  // ── 갱신 ──
  function update(dtMs) {
    const dt = Math.min(dtMs, 50) / 1000;
    now += dtMs;
    if (P.busy > 0) { P.busy -= dtMs; if (P.busy <= 0) { P.busy = 0; const f = P.busyDone; P.busyDone = null; f?.(); refresh(); } }
    stepCast(dtMs);
    // 371(5) 미리 계산 — 켜 두면 서 있을 때부터 센다 · 끄면 힘을 모으기 시작할 때부터
    if (O.pre || (P.cs && (P.cs.phase === 'charge' || P.cs.phase === 'swing'))) pvTick(6);
    { const cf = castFrame0(); if (cf) stepBend(cf.theta, (Math.min(50, dtMs) * O.slow) / 1000, cf.phase); else BS.pth = null; }
    // 371(3) 회수 처짐 — 장력 목표를 스프링으로(감는 동안만 · 들어 올리면 공중 무게)
    { const c = P.cs, dt = (Math.min(50, dtMs) * O.slow) / 1000; let want = 0;
      if (c && c.phase === 'back' && c.back) { const rb = rodBend(); PS.T = rigTension(c.back.lift > 0 ? 'air' : 'water', (c.clock ?? 0) / 1000, 1.8 * reelRate(c)); want = 0.12 * (1 - Math.exp(-PS.T / rb.F)); PS.p = rb.p; } else PS.T = 0;   // 감는 속도 3.6m/s = 2500번 릴 5.2:1 · 초당 2.5바퀴 × 2(371(5) 사용자 결정 2배)
      for (let i = 0; i < 6 && dt > 0; i++) { PS.v += (404 * (want - PS.x) - 7.2 * PS.v) * (dt / 6); PS.x += PS.v * (dt / 6); }
      PS.x = Math.max(-0.05, Math.min(0.2, PS.x)); }
    let ix = 0, iy = 0;
    if (keys.has('arrowleft') || keys.has('a')) ix -= 1;
    if (keys.has('arrowright') || keys.has('d')) ix += 1;
    if (keys.has('arrowup') || keys.has('w')) iy -= 1;
    if (keys.has('arrowdown') || keys.has('s')) iy += 1;
    if (ptr && !ix && !iy) { const dx = ptr.x - P.x, dy = ptr.y - (P.y - 20); if (Math.hypot(dx, dy) > 10) { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); ix = Math.round(Math.cos(a)); iy = Math.round(Math.sin(a)); } }
    if (P.busy > 0 || P.cs) { ix = 0; iy = 0; }
    const want = ix || iy;
    P.running = !!want && (keys.has('shift') || O.runLock);
    const sp = WALK * (P.running ? RUN_MULT : 1), n = Math.hypot(ix, iy) || 1;
    const v = want ? { x: (ix / n) * sp, y: (iy / n) * sp } : { x: 0, y: 0 };
    let blocked = null;
    if (want) {
      const nx = P.x + v.x * dt, ny = P.y + v.y * dt;
      const bx = blockedAt(nx, P.y); if (!bx) P.x = nx; else blocked = blocked || bx;
      const by = blockedAt(P.x, ny); if (!by) P.y = ny; else blocked = blocked || by;
      P.dir = dirOf(ix, iy);
    }
    P.moving = !!want;
    // 369 판정 — 대를 든 채(채비 상관없이 부딪힘 · 흔들림은 매단 채만)
    if (!P.tip) {
      if (isJolt(P.prevV, v, WALK, P.wasFast)) jolt();
      const pushing = blocked === 'wall';
      if (pushing && !P.pushing && P.wasFast) impact('wall');
      P.pushing = pushing;
      for (const t of TREES) { const u = underCanopy(t, P.x, P.y); if (u && !P.under.has(t) && P.running) impact('branch'); if (u) P.under.add(t); else P.under.delete(t); }
    }
    if (P.running) P.lastRunAt = now;
    P.prevV = v; P.wasFast = P.running;
    // 문 — 매트를 밟고 위로 들어가면 들어갔다 나온다
    if (hit(MAT, P.x, P.y - 1) && iy < 0) {
      const ran = now - P.lastRunAt < R.doorRunGraceMs;
      log(ran ? '뛰어 와서 곧장 문으로 들어갔다' : '걸어서 문으로 들어갔다', 'mute');
      if (ran) impact('door');
      P.y = MAT.y + MAT.h + 34; P.prevV = { x: 0, y: 0 }; P.wasFast = false; restDangle();
    }
    // 걸음 그림 — 12장 · 걷기 50ms(150 × 4 / 12) · 달리기 1.55배 빠르게
    if (P.moving) {
      const step = 50 / (P.running ? RUN_MULT : 1);
      P.stepT += dtMs; while (P.stepT >= step) { P.stepT -= step; P.phase = (P.phase + 1) % 12; }
    } else { P.idleT += dtMs; if (P.idleT >= 300) { P.idleT = 0; P.idleI = (P.idleI + 1) % 4; } }
    updateDog(dtMs);
    // 날아가는 채비가 화면 밖이면 카메라가 좇는다(게임 updateCastCamera)
    const fol = P.cs?.proj && P.cs.phase !== 'swing' ? { x: P.cs.proj.x, y: P.cs.proj.y - P.cs.proj.z } : null;
    const want2 = fol && (Math.abs(fol.x - P.x) > VW / 2 - 60 || Math.abs(fol.y - P.y) > VH / 2 - 60) ? { x: (fol.x + P.x) / 2, y: (fol.y + P.y) / 2 } : { x: P.x, y: P.y - 40 };
    const tx2 = Math.max(0, Math.min(WW - VW, want2.x - VW / 2)), ty2 = Math.max(0, Math.min(WH - VH, want2.y - VH / 2));
    cam.x += (tx2 - cam.x) * Math.min(1, dtMs / 120); cam.y += (ty2 - cam.y) * Math.min(1, dtMs / 120);
  }
  function frameCol() {
    // 362 낚시 자세 — 힘 모으기 · 놓기 전 = 젖힘(30) · 놓은 뒤 · 날아감 = 놓음(31) · 내려앉음 = 쥐고 기다림(29)
    const c = P.cs;
    // 371 던지기 — 대 기울기에 맞춘 자세 칸(오버헤드 · 쓰리쿼터 넉 장씩)
    if (c && (c.phase === 'charge' || c.phase === 'swing' || c.phase === 'flight' || c.phase === 'held')) return castCol(c.form, c.phase === 'charge' ? castTheta(c.style, c.power) : c.phase === 'swing' ? swingThetaAt(c.style, c.from, c.ms, c.drive) : c.style.thetaFollow);
    if (c) return c.phase === 'settle' ? 29 : c.phase === 'back' ? 46 + crankIdx() : 31;   // 371(2) 감기 넉 장 — 반대 손이 핸들을 돌린다
    if (P.moving) return (P.running ? 16 : 4) + P.phase;
    return P.idleI;
  }

  // ── 진자(3D · RodDangle과 같은 식, 한 칸 = 1px) ──
  function restDangle() { dangle.init = false; }
  function stepDangle(tx, ty, dt) {
    const S = dangle;
    if (!S.init || Math.hypot(tx - S.tx, ty - S.ty) > 30) { Object.assign(S, { x: tx, d: ty, z: LINE, vx: 0, vd: 0, vz: 0, tx, ty, init: true }); return; }
    const steps = 8, h = dt / steps, ptx = S.tx, pty = S.ty;
    const tvx = dt > 0 ? (tx - ptx) / dt : 0, tvd = dt > 0 ? (ty - pty) / dt : 0;
    const w = windAccel(O.wind, O.windFrom, now / 1000), wk = WIND_K[O.rig] ?? 0;
    for (let k = 1; k <= steps && h > 0; k++) {
      const kx = ptx + ((tx - ptx) * k) / steps, kd = pty + ((ty - pty) * k) / steps;
      S.vz += GRAV * h; S.vx += w.x * wk * h; S.vd += w.d * wk * h;
      const damp = Math.exp(-DRAG * h); S.vx *= damp; S.vd *= damp; S.vz *= damp;
      const rx = S.vx - tvx, rd = S.vd - tvd, rz = S.vz, rs = Math.hypot(rx, rd, rz);
      if (rs > REL_MAX) { S.vx = tvx + (rx / rs) * REL_MAX; S.vd = tvd + (rd / rs) * REL_MAX; S.vz = (rz / rs) * REL_MAX; }
      let nx = S.x + S.vx * h, nd = S.d + S.vd * h, nz = S.z + S.vz * h;
      const dx = nx - kx, dd = nd - kd, l = Math.hypot(dx, dd, nz) || 1;
      nx = kx + (dx / l) * LINE; nd = kd + (dd / l) * LINE; nz = (nz / l) * LINE;
      S.vx = (nx - S.x) / h; S.vd = (nd - S.d) / h; S.vz = (nz - S.z) / h; S.x = nx; S.d = nd; S.z = nz;
    }
    S.tx = tx; S.ty = ty;
  }
  function drawDangle(cx, cy) {
    if (!hasRig() || P.cs) return;
    const S = dangle, stow = effStow();
    if (stow === 'keeper' && !P.wrapped) return;
    const x0 = Math.round(S.tx - cx), y0 = Math.round(S.ty - cy);
    // 371(2) 입체 가림 — 대 끝(사람 그림 위 한 점)의 깊이보다 사람이 앞인 칸은 찍지 않는다(뒷모습 · 옆모습)
    const wT = manDepth(S.tx, S.ty), vis = (x, y) => { if (wT === null) return true; const md = manDepth(x + cx + 0.5, y + cy + 0.5); return md === null || md <= wT + OCC_EPS; };
    const fr1 = (x, y) => { if (vis(x, y)) ctx.fillRect(x, y, 1, 1); };
    if (P.wrapped) {
      ctx.fillStyle = 'rgba(40,44,52,.9)';
      for (const [dx, dy] of [[-1, 0], [1, 1], [-1, 2], [1, 3], [-1, 4]]) fr1(x0 + dx, y0 + dy);
      drawShape(O.rig, x0 + 2, y0 + 2, false, vis); return;
    }
    if (stow === 'reeled') { drawShape(O.rig, x0, y0, false, vis); return; }
    const sy = S.ty + S.z + (S.d - S.ty) * DEPTH_K;
    const x1 = Math.round(S.x - cx), y1 = Math.round(sy - cy), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    ctx.fillStyle = 'rgba(40,44,52,.75)';
    for (let k = 1; k <= n; k++) fr1(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n));
    drawShape(O.rig, x1, y1, false, vis);
  }

  // ── 개 — 목줄 2m(64px) · 지나온 자리를 따라온다 · 손에서 줄 ──
  const LEASH = 64, PET_FOOT = 58, SEQ = D.pets.seq;
  function updateDog(dtMs) {
    if (O.dog === 'none') return;
    const p = { x: P.x, y: P.y }, x0 = DG.x, y0 = DG.y;
    const last = DG.trail[DG.trail.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 2) { DG.trail.push(p); if (DG.trail.length > 90) DG.trail.shift(); }
    const follow = LEASH * 0.6;
    let tgt = DG.trail[0] ?? p;
    for (let k = DG.trail.length - 1; k >= 0; k--) { const q2 = DG.trail[k]; if (Math.hypot(q2.x - p.x, q2.y - p.y) >= follow) { tgt = q2; break; } }
    let tx = tgt.x, ty = tgt.y + 2;
    // 371(5) 돌아서 반대로 가면 지나온 자리 목표가 개가 선 자리 — 주인 쪽 줄 0.6만큼 뒤를 노린다(게임 WalkDogField와 같은 식)
    { const dogD = Math.hypot(DG.x - p.x, DG.y - p.y); if (P.moving && dogD > follow && Math.hypot(tx - p.x, ty - p.y) >= dogD - 2) { tx = p.x + ((DG.x - p.x) / dogD) * follow; ty = p.y + ((DG.y - p.y) / dogD) * follow; } }
    const dx = tx - DG.x, dy = ty - DG.y, d = Math.hypot(dx, dy);
    // 주인이 뛰면 개도 뛴다(게임은 0.09 · 0.11px/ms — 주인이 빠르면 목줄이 끌어 준다)
    let speed = d > LEASH * 0.4 ? (P.moving ? (P.running ? 0.3 : 0.2) : 0.06) : 0;
    DG.t += dtMs;
    if (!P.moving && d < LEASH * 0.5) { speed = 0; DG.still += dtMs; DG.anim = DG.still > 6000 ? 'sit' : DG.still > 2500 ? 'sniff' : 'idle'; }
    else DG.still = 0;
    if (speed > 0 && d > 1.5) {
      const st = Math.min(d, speed * dtMs), nx = DG.x + (dx / d) * st, ny = DG.y + (dy / d) * st;
      if (!blockedAt(nx, ny)) { DG.x = nx; DG.y = ny; } else if (!blockedAt(nx, DG.y)) DG.x = nx; else if (!blockedAt(DG.x, ny)) DG.y = ny;
      DG.anim = speed >= 0.25 ? 'run' : 'walk'; DG.dir = dirOf(dx, dy);
    }
    const ld = Math.hypot(DG.x - p.x, DG.y - p.y);
    if (ld > LEASH + 0.5) {   // 372(4) 줄 끝에 딱 붙어 선 개가 소수점 오차로 매 프레임 「끌려옴」이 되어 제자리 걸음하던 것 — 반 픽셀 여유
      const k = LEASH / ld, nx = p.x + (DG.x - p.x) * k, ny = p.y + (DG.y - p.y) * k;
      // 371(5) 끌려올 때는 주인 쪽을 보고 걷거나 뛴다(앉은 자세 · 옛 방향 그대로 미끄러지지 않게)
      if (!blockedAt(nx, ny)) { DG.x = nx; DG.y = ny; DG.anim = P.running ? 'run' : 'walk'; DG.dir = dirOf(p.x - DG.x, p.y - DG.y); DG.still = 0; }
      else if (ld > LEASH * 2) { DG.x = p.x - 20; DG.y = p.y + 6; }
    }
    // 372(4) 걷기 · 뛰기 그림은 실제로 움직였을 때만 — 막혀 못 가거나 줄 끝에서 멈추면 서 있는 그림(제자리 걸음 금지)
    const moved = Math.hypot(DG.x - x0, DG.y - y0);
    if ((DG.anim === 'walk' || DG.anim === 'run') && moved < 0.004 * dtMs) { DG.stuck = (DG.stuck ?? 0) + dtMs; if (DG.stuck > 120) DG.anim = 'idle'; }
    else DG.stuck = 0;
  }
  /** 지금 개 그림 칸(자세 · 몇째 장 · 열) */
  function dogFrame() {
    const anim = SEQ[DG.anim] ? DG.anim : 'idle', [c0, n] = SEQ[anim];
    const ms = anim === 'walk' ? 95 : anim === 'run' ? 70 : anim === 'sniff' ? 220 : 900;
    const idx = n > 1 ? ((Math.floor(DG.t / ms) % n) + n) % n : 0;
    return { anim, idx, col: c0 + idx };
  }
  function drawDog(cx, cy) {
    const im = petImg(O.dog, O.gear); if (!im.complete || !im.naturalWidth) return;
    const { col } = dogFrame();
    const x = Math.round(DG.x) - 32 - cx, y = Math.round(DG.y) - PET_FOOT - cy;
    ctx.drawImage(im, col * 64, DG.dir * 64, 64, 64, x, y, 64, 64);
  }
  // 손 자리(WalkDogField.leashHandPx — 오른손은 대 · 줄은 왼손)
  function handPx() {
    const f = DIRS8[P.dir];
    const off = f.startsWith('down') && f !== 'down' ? [-6, 6] : f === 'down' ? [-10, 9] : f.startsWith('up') && f !== 'up' ? [6, -6] : f === 'up' ? [9, -10] : f === 'right' ? [2, -1] : [1, -2];
    return { x: P.x + (O.hand === 'L' ? off[0] : off[1]), y: P.y - 20 };   // 371(2) 대를 쥔 손의 반대 손
  }
  // ── 370(2) 목줄 입체 가림(Leash3D 그대로) — 손 · 고리 두 점을 3D로 잇고, 토막마다 개 · 사람 그림 깊이와 견줘 가려지면 건너뛴다 ──
  const LEASH_EPS = 1.5;
  const ptAboveGround = (x, s2, ground) => { const z = Math.max(0, (ground - s2) / CP); return { x, s: s2, w: s2 * COT + z / SP }; };
  const heightOf = (p) => (p.w - p.s * COT) * SP;
  /** 사람 그림 깊이(월드) — 지금 칸 */
  function manDepth(wx, wy) {
    const m = depthMap(pDepthSrc()), name = `v${P.dir}_${frameCol()}`, fr = D.frames[name];
    if (!m || !fr) return null;
    const left = Math.round(P.x) - 32, top = Math.round(P.y) - 80, u = Math.floor(wx - left), v = Math.floor(wy - top);
    if (u < 0 || v < 0 || u >= 64 || v >= 80) return null;
    const d = depthAt(m, fr[0] + u, fr[1] + v);
    return d === null ? null : d + top * COT;
  }
  function dogDepth(wx, wy) {
    const m = depthMap(`play369/pet_${O.dog}_${O.gear}_d.png`); if (!m) return null;
    const left = Math.round(DG.x) - 32, top = Math.round(DG.y) - PET_FOOT, u = Math.floor(wx - left), v = Math.floor(wy - top);
    if (u < 0 || v < 0 || u >= 64 || v >= 64) return null;
    const d = depthAt(m, dogFrame().col * 64 + u, DG.dir * 64 + v);
    return d === null ? null : d + top * COT;
  }
  const leashStat = { shown: 0, hidden: 0 };
  // 371 — 줄을 땅 y 띠(4px)마다 나눠 집 · 나무 · 사람 · 개와 같은 y 차례에 끼운다(옛: 맨 마지막에 그려 늘 가장 앞이었다)
  function leashPixels() {
    const tab = D.pets.dogs[O.dog].att[O.gear === 'collar' ? 'neck' : 'back'], { anim, idx } = dogFrame();
    const at = (tab[anim] ?? tab.idle)[Math.min(idx, (tab[anim] ?? tab.idle).length - 1)][DG.dir];
    const fx = Math.round(DG.x), fy = Math.round(DG.y);
    const b = { x: fx + at[0], s: fy + at[1], w: at[2] + fy * COT };
    // 손 — 손 픽셀(없으면 둘레 2칸에서 가장 가까운 칠한 칸)의 깊이 · 그것도 없으면 몸 가운데 어림
    const h = handPx();
    let a = null, bd = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = manDepth(h.x + dx + 0.5, h.y + dy + 0.5); if (d !== null && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; a = { x: h.x, s: h.y, w: d + 0.5 }; } }
    if (!a) a = ptAboveGround(h.x, h.y, P.y);
    const dist = Math.hypot(b.x - a.x, b.s - a.s), sag = Math.max(0, 1 - dist / LEASH) * 14;
    const za = heightOf(a), zb = heightOf(b), sagZ = sag / CP, n = Math.max(2, Math.ceil((dist + sag * 2) * 2));
    let lx = NaN, ly = NaN; leashStat.shown = 0; leashStat.hidden = 0;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      let x = a.x + (b.x - a.x) * t, s2 = a.s + (b.s - a.s) * t, w = a.w + (b.w - a.w) * t;
      const sg = Math.min(4 * t * (1 - t) * sagZ, Math.max(0, za + (zb - za) * t - 0.5));
      s2 += sg * CP; w -= sg * SP;
      const px = Math.floor(x), py = Math.floor(s2);
      if (px === lx && py === ly) continue;
      lx = px; ly = py;
      const dd = dogDepth(px + 0.5, py + 0.5), md = manDepth(px + 0.5, py + 0.5);
      if ((dd !== null && dd > w + LEASH_EPS) || (md !== null && md > w + LEASH_EPS)) { leashStat.hidden++; continue; }
      out.push([px, py, P.y + (DG.y - P.y) * t]); leashStat.shown++;
    }
    return out;
  }
  const LEASH_BAND = 4;

  // ── 그리기 ──
  function draw(dtMs) {
    ctx.imageSmoothingEnabled = false;
    const cx = Math.round(cam.x), cy = Math.round(cam.y);
    ctx.drawImage(bgCanvas, cx, cy, VW, VH, 0, 0, VW, VH);
    for (const t of TREES) { const x = t.x - cx, y = t.y - 10 - cy; ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.ellipse(x, y, t.r * 0.95, t.r * 0.55, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    // 차례 — 발 y가 작은 것부터
    const col = frameCol(), name = `v${P.dir}_${col}`, fr = D.frames[name];
    // 371(2) 대 · 줄 · 찌 점을 먼저 모은다(사람 깊이와 견줘 가린 점은 버림)
    rodPx = []; topPx = [];
    { const cf = castFrame(); if (cf) { const Hn = handOf(name); ROCC = rodOcclusion(cf.aim, O.hand, Hn.y); drawRodNear(cf, Hn, dtMs); ROCC = null; drawRodFar(cf, dtMs); } }
    drawCastGuide();
    const items = [{ y: HOUSE.y + HOUSE.h, f: () => drawHouse(cx, cy) }];
    for (const t of TREES) items.push({ y: t.y, f: () => { drawTree(t, cx, cy, false); drawTree(t, cx, cy, true); } });
    if (O.dog !== 'none') items.push({ y: DG.y, f: () => drawDog(cx, cy) });
    items.push({ y: P.y, f: () => {
      const left = Math.round(P.x) - 32, top = Math.round(P.y) - 80;
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(P.x - cx, P.y - cy - 1, 11, 4, 0, 0, 7); ctx.fill();
      const pim = pImgOf();
      if (fr && pim.complete) ctx.drawImage(pim, fr[0], fr[1], 64, 80, left - cx, top - cy, 64, 80);
      // 371(2) 사람 발 y 둘레의 대 · 줄 점은 사람 그림 바로 위(입체 가림은 이미 골라 냈다)
      for (const p of rodPx) if (Math.abs(p[2] - P.y) <= 12) { ctx.globalAlpha = p[4]; ctx.fillStyle = p[3]; ctx.fillRect(p[0] - cx, p[1] - cy, 1, 1); }
      ctx.globalAlpha = 1;
      const tip = tipTab()[name];
      if (tip) stepDangle(left + tip[0], top + tip[1], dtMs / 1000); else restDangle();
      if (tip) drawDangle(cx, cy);
      if (P.guide && tip && !P.tip) { ctx.fillStyle = '#e8702a'; ctx.fillRect(Math.round(left + tip[0] - cx) - 2, Math.round(top + tip[1] - cy) - 2, 2, 2); }
    } });
    if (O.dog !== 'none') {
      const bands = new Map();
      for (const p of leashPixels()) { const k = Math.floor(p[2] / LEASH_BAND); if (!bands.has(k)) bands.set(k, []); bands.get(k).push(p); }
      // 같은 y면 줄이 앞(개 · 사람 그림 위 — 입체 가림은 이미 골라 냈다)
      for (const [k, pts] of bands) items.push({ y: (k + 0.5) * LEASH_BAND + 0.01, f: () => { ctx.fillStyle = '#c83a3a'; for (const p of pts) ctx.fillRect(p[0] - cx, p[1] - cy, 1, 1); } });
    }
    // 371(2) 대 · 줄 · 찌 — 발 y에서 먼 점은 땅 y 띠(4px)마다 집 · 나무 · 개와 같은 차례로
    { const RB = new Map();
      for (const p of rodPx) { if (Math.abs(p[2] - P.y) <= 12) continue; const k = Math.floor(p[2] / 4); if (!RB.has(k)) RB.set(k, []); RB.get(k).push(p); }
      for (const [k, pts] of RB) items.push({ y: (k + 0.5) * 4 + 0.02, f: () => { for (const p of pts) { ctx.globalAlpha = p[4]; ctx.fillStyle = p[3]; ctx.fillRect(p[0] - cx, p[1] - cy, 1, 1); } ctx.globalAlpha = 1; } }); }
    items.sort((a, b) => a.y - b.y).forEach((it) => it.f());
    // 표적 · 방아쇠 창(안내 — 맨 위) · 물보라
    for (const p of topPx) { ctx.globalAlpha = p[4]; ctx.fillStyle = p[3]; ctx.fillRect(p[0] - cx, p[1] - cy, 1, 1); }
    ctx.globalAlpha = 1;
    for (let i = splashes.length - 1; i >= 0; i--) {
      const sp = splashes[i]; sp.t += (dtMs * O.slow) / 420;
      if (sp.t >= 1) { splashes.splice(i, 1); continue; }
      const up = sp.t < 0.5 ? sp.t * 2 : 2 - sp.t * 2;
      ctx.fillStyle = i % 3 === 0 ? '#ffffff' : '#cfe8f6'; ctx.fillRect(Math.round(sp.x + sp.dx * sp.t) - cx, Math.round(sp.y + sp.dy * (1 - (1 - up) * (1 - up))) - cy, 2, 2);
    }
    // 대 끝 돋보기(4배 · 왼쪽 아래)
    const tip2 = tipTab()[name];
    if (tip2) {
      const zx = Math.round(P.x - 32 + tip2[0] - cx) - 14, zy = Math.round(P.y - 80 + tip2[1] - cy) - 8;
      const zc = zoomC.getContext('2d'); zc.clearRect(0, 0, 28, 28); zc.drawImage(cv, zx, zy, 28, 28, 0, 0, 28, 28);
      const Z = VW < 600 ? 2 : 4, bx = 6, by = VH - 28 * Z - 6;
      ctx.fillStyle = 'rgba(21,26,33,.55)'; ctx.fillRect(bx - 2, by - 2, 28 * Z + 4, 28 * Z + 4);
      ctx.drawImage(zoomC, 0, 0, 28, 28, bx, by, 28 * Z, 28 * Z);
    }
    // 바람 화살(오른쪽 위)
    if (O.wind > 0) {
      const to = ((O.windFrom + 180) * Math.PI) / 180, ax = VW - 34, ay = 30, L2 = 10 + O.wind * 1.2;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ax - Math.sin(to) * L2 / 2, ay + Math.cos(to) * L2 / 2); ctx.lineTo(ax + Math.sin(to) * L2 / 2, ay - Math.cos(to) * L2 / 2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ax + Math.sin(to) * L2 / 2, ay - Math.cos(to) * L2 / 2, 3, 0, 7); ctx.fill();
    }
    // 371(5) 착수 거리 — 떨어진 자리 위(흰 테 검은 글자 — R14 · 2초)
    const dtg = P.cs?.distTag;
    if (dtg && now - dtg.at < 2000) {
      ctx.font = '600 13px "IBM Plex Sans KR", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      ctx.globalAlpha = 1 - Math.max(0, (now - dtg.at - 1500) / 500);
      const tx = Math.round(dtg.x - cx), ty = Math.round(dtg.y - cy - 14 - Math.min(6, (now - dtg.at) / 80));
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeText(dtg.msg, tx, ty); ctx.fillStyle = '#151a21'; ctx.fillText(dtg.msg, tx, ty);
      ctx.globalAlpha = 1;
    }
    // 371(6) 머리 위 드랙 칸 게이지(휠을 굴린 뒤 1.4초)
    if (now < knobHudUntil) {
      const v = dragView(), cw = 4, ch = 7, w = v.notches * (cw + 1) - 1, x0 = Math.round(P.x - cx - w / 2), y0 = Math.round(P.y - cy - 78);
      ctx.fillStyle = 'rgba(16,24,32,.85)'; ctx.fillRect(x0 - 3, y0 - 3, w + 6, ch + 6);
      for (let i = 1; i <= v.notches; i++) {
        const x = x0 + (i - 1) * (cw + 1), over = C4.dragKgAtNotch(v.reelMaxKg, i) >= v.lineKg;
        ctx.fillStyle = i <= v.notch ? (over ? '#ff5a4a' : '#4af2a1') : '#2a3340'; ctx.fillRect(x, y0, cw, ch);
        if (i >= v.lo && i <= v.hi) { ctx.strokeStyle = '#c9a24a'; ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y0 - 0.5, cw + 1, ch + 1); }
      }
    }
    // 머리 위 말(흰 테 검은 글자 — R14)
    const msg = P.busy > 0 ? P.busyWhat : now < toast.until ? toast.msg : '';
    if (msg) {
      ctx.font = '600 13px "IBM Plex Sans KR", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      const tx = Math.round(P.x - cx), ty = Math.round(P.y - cy - 92);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeText(msg, tx, ty); ctx.fillStyle = '#151a21'; ctx.fillText(msg, tx, ty);
      if (P.busy > 0) { const w = 40, f = 1 - P.busy / (P.busyWhat === '줄 푸는 중' ? R.untangleMs : R.keeperMs); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(tx - w / 2, ty + 5, w, 4); ctx.fillStyle = '#e8702a'; ctx.fillRect(tx - w / 2, ty + 5, w * f, 4); }
    }
  }

  // ── 상태 칸 · 단추 ──
  const STOW_KO = { hang: '매달기', keeper: '훅 키퍼', reeled: '감아올림' };
  function refresh() {
    const st = effStow();
    $('psStow').textContent = P.tip ? '대 없음' : O.rig === 'none' ? '매단 것 없음' : STOW_KO[st];
    $('psLine').textContent = P.wrapped ? '대 끝에 감김' : '풀려 있음'; $('psLine').className = P.wrapped ? 'warn' : '';
    $('psGuide').textContent = P.guide ? '깨짐(비거리 ×0.95 · 줄 마모 ×3)' : '멀쩡함'; $('psGuide').className = P.guide ? 'warn' : '';
    $('psTip').textContent = P.tip ? '부러짐 — 손에서 내림' : '멀쩡함'; $('psTip').className = P.tip ? 'bad' : '';
    $('psJolt').textContent = String(P.jolts);
    const tc = tangleChance(st, O.wind, q()), hc = O.rig === 'sinker' ? heavyChance(st, 'over', q()) : 0;
    $('psOdds').textContent = `감김 ${(tc * 100).toFixed(1)}% · 가이드 ${(hc * 100).toFixed(1)}% · 벽 ${(impactChance('wall', q()) * 100).toFixed(1)}% · 가지 ${(impactChance('branch', q()) * 100).toFixed(1)}% · 문틀 ${(impactChance('door', q()) * 100).toFixed(1)}%`;
    $('pH').textContent = P.wrapped ? '[H] 풀기' : `[H] 거두기 — 다음: ${STOW_KO[nextRigStow(P.stow, O.rig !== 'none')]}`;
    $('pRunLock').setAttribute('aria-pressed', String(O.runLock));
    const gearSeg = $('pGear');
    gearSeg.querySelectorAll('button').forEach((b) => { b.disabled = O.dog === 'none' || !D.pets.dogs[O.dog]?.gears.includes(b.dataset.v); b.setAttribute('aria-pressed', String(b.dataset.v === O.gear)); });
  }
  function seg(id, key, after) {
    const el = $(id);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const v = b.dataset.v; O[key] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v;
      el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      after?.(); refresh();
    });
  }
  seg('pRig', 'rig', () => { if (O.rig === 'none') P.wrapped = false; restDangle(); log(`채비 — ${RIG_NAME[O.rig]}`, 'mute'); });
  seg('pTele', 'tele'); seg('pQ', 'q'); seg('pMult', 'mult'); seg('pWindFrom', 'windFrom');
  seg('pDog', 'dog', () => { if (O.dog !== 'none' && !D.pets.dogs[O.dog].gears.includes(O.gear)) O.gear = 'collar'; DG.x = P.x - 30; DG.y = P.y + 4; DG.trail = []; });
  seg('pGear', 'gear');
  $('pWind').addEventListener('input', (e) => { O.wind = Number(e.target.value); $('pWindOut').textContent = `${O.wind} m/s`; refresh(); });
  $('pH').addEventListener('click', pressH);
  // 던지기 단추 — 누르고 있으면 힘을 모으고(대가 젖혀진다) 떼면 휘두른다(게임과 같다)
  $('pCast').addEventListener('pointerdown', (e) => { e.preventDefault(); if (!trigger()) startCharge(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('pCast').addEventListener(ev, releaseCharge);
  seg('pPre', 'pre'); seg('pCastN', 'castN', () => { P.casts = O.castN; showSpeed?.(); });
  // 날아가고 감기는 빠르기 막대 — 게임 TUNING castAssist(flightTimeX · reelX · lineSettleX)와 같은 값
  const SPEED = [['pChargeX', 'chargeX'], ['pSwingX', 'swingX'], ['pFlightX', 'flightX'], ['pReelX', 'reelX'], ['pSettleX', 'settleX']];
  const showSpeed = () => {
    for (const [id, k] of SPEED) { $(id).value = String(O[k]); $(id + 'Out').textContent = `×${O[k].toFixed(1)}`; }
    // 「배운 뒤 빠르게」면 젖힘에 빠르게 몫이 곱해진다 — 실제 배율을 함께 보인다
    $('pReelXOut').textContent = `×${O.reelX.toFixed(1)} (지금 ×${reelRate(P.cs).toFixed(1)})`;
    if (O.castSpeed === 'fast') $('pChargeXOut').textContent = `×${O.chargeX.toFixed(1)} (빠르게 → ×${chargeRate().toFixed(1)})`;
  };
  for (const [id, k] of SPEED) $(id).addEventListener('input', (e) => { O[k] = Number(e.target.value); showSpeed(); refresh(); });
  $('pSpeedReset').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
    Object.assign(O, b.dataset.v === 'real' ? { chargeX: 1, swingX: 1, flightX: 1, reelX: 1, settleX: 1 } : { chargeX: 1.6, swingX: 1.4, flightX: 2, reelX: 6, settleX: 2 }); showSpeed(); refresh(); });
  seg('pLine', 'lineKg', () => { O.dragNotch = 0; drawDragGauge(); }); seg('pReelMax', 'reelMaxKg', () => { O.dragNotch = 0; drawDragGauge(); }); seg('pFishKg', 'fishKg');
  $('dragTest').addEventListener('click', runDragTest); drawDragGauge();
  seg('pRec', 'rec'); seg('pCastSpeed', 'castSpeed', showSpeed);
  seg('pRodLen', 'rodLen'); seg('pSlow', 'slow'); seg('pReel', 'reel'); seg('pForm', 'form'); seg('pSkill', 'skill'); seg('pBottom', 'bottom'); seg('pWave', 'wave'); seg('pHand', 'hand', () => { restDangle(); log(`대를 쥔 손 — ${O.hand === 'L' ? '왼손(거울로 구운 그림 · 릴 핸들은 오른쪽)' : '오른손(릴 핸들은 왼쪽)'}`, 'mute'); });
  $('pRunLock').addEventListener('click', () => { O.runLock = !O.runLock; refresh(); });
  $('pNew').addEventListener('click', () => { Object.assign(P, { stow: 'hang', wrapped: false, guide: false, tip: false, busy: 0, busyDone: null, jolts: 0 }); restDangle(); log('새 대로 바꿨다'); refresh(); });

  // ── 돌리기 ──
  let last = performance.now();
  function frame(t) {
    const dt = Math.max(0, Math.min(100, t - last)); last = t;   // 첫 rAF 시각이 시작 시각보다 앞설 수 있다(음수 → 개 그림 칸 −1)
    if (playVisible()) { update(dt); draw(dt); }
    requestAnimationFrame(frame);
  }
  refresh();
  log('화살표 · WASD로 걷기 · Shift로 뛰기 · H 거두기 · C를 누르고 있다 떼면 휘두르고, 휘두르는 도중 대 끝이 황동을 지날 때 C를 한 번 더 (화면을 누르고 있으면 그쪽으로 걷는다)', 'mute');
  // 깊이 지도 미리 싣기
  depthMap('play369/player_d.png'); depthMap('play369/playerL_d.png');
  for (const [b, info] of Object.entries(D.pets.dogs)) for (const g of info.gears) depthMap(`play369/pet_${b}_${g}_d.png`);
  window.__PLAY370 = { P, DG, O, cam, leashStat, castFrame, startCharge, releaseCharge, trigger, BS, PS, PV, pvAt, rodStat: () => ({ px: rodPx.length, top: topPx.length }) };
  requestAnimationFrame(frame);
})();
