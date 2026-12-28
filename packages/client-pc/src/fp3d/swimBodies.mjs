/**
 * @file swimBodies.mjs
 * @description 그릇(살림 바칸 · 그물 · 통발) 속을 헤엄치는 몸 — 물고기 · 넙치류 · 갑오징어. 살림 창과 바닷속 통발이 함께 쓴다.
 *
 *  - 물고기: 머리 앞 거리만큼만 나아가고, 제자리에서 돌면 돈 만큼 간 거리로 쳐 몸이 머리를 따라 휜다. 등뼈 점마다 벽 · 물낯 · 다른 고기에서 밀려난다
 *  - 기력: 넉넉하면 천천히 돌고, 지치면 바닥에 가만히, 위태하면 중심을 잃고 기운다. 산소가 모자라면 물낯에 입을 대고 헐떡인다
 *  - 넙치류: 바닥에 누워 쉬다가 몸을 위아래로 물결치며 떠올라 높낮이를 바꿔 헤엄치고, 물결을 줄여 미끄러지듯 내려앉는다
 *    (사용자 「바닥에 있는 경우도 있지만 … 펄럭이듯이 높고/낮게 수영도 해」)
 *  - 죽으면 배를 뒤집고 뜬다 — 부레 없는 고기는 가라앉아 옆으로 눕는다
 */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
/** 숨 빠르기(1초에 몇 번) — 물이 10도 더우면 두 배 · 산소가 모자라면 더 빠르게 */
const breathHz = (tempC, gasp) => clamp(0.9 * 2 ** (((tempC ?? 18) - 18) / 10) + (gasp ? 0.9 : 0), 0.4, 2.6);
/** 몸끼리 · 벽에 닿는 굵기 — 주둥이와 꼬리는 가늘다 */
const wide = (i, n) => (i === 0 ? 0.35 : i === n - 1 ? 0.25 : 1);

/**
 * 몸 하나 = { f: { cm, vigor, dead, eaten }, T: { o2, bladder }, vox, root, node, kind: 'fish' | 'cuttle', len, t, h, dist, bottom, … } — 단위 m · 노드의 부모 좌표가 그릇 좌표다.
 * @param {object} env
 * @param {any} env.SP 그릇 안쪽 — sdf(안쪽이 +) · normal · box [반폭 x, 반폭 z] · midX(가운데 x — 칸막이 수조의 한쪽) · waterY(물낯 · 5 이상이면 물속 깊은 곳)
 * @param {Map<string, any>} env.bodies 헤엄치는 것(다른 갈래가 섞여 있어도 된다)
 * @param {(c: any) => Iterable<{ x: number, z: number, r: number }>} env.ground 바닥을 차지한 것(넙치가 내려앉을 때 비킨다)
 * @param {(x: number, z: number) => number} env.floorAt 바닥 높이
 * @param {boolean} env.trough 바닥이 골처럼 휘었나(눕힌 통발)
 * @param {() => number} env.ceil 헤엄칠 수 있는 가장 높은 자리
 * @param {number} [env.roof] 평평한 지붕 높이(있으면 등지느러미 끝까지 그 아래)
 * @param {(c: any) => void} [env.onDie]
 */
export function createSwimBodies({ THREE, SP, rng, bodies, ground, floorAt, trough, ceil, roof = 9, onDie }) {
  const nrm = { x: 0, y: 0, z: 0 };
  const turnTo = (c, want, rate, dt) => { const d = wrap(want - c.h), s = clamp(d, -rate * dt, rate * dt); c.h += s; return Math.abs(s); };
  const midX = SP.midX ?? 0;
  function freeSpot(r, y) { for (let q = 0; q < 60; q++) { const x = midX + (rng() * 2 - 1) * SP.box[0], z = (rng() * 2 - 1) * SP.box[1]; if (SP.sdf(x, y, z) > r) return [x, z]; } return [midX, 0]; }
  /** 손에 들린 몸 — 통발 창의 hold는 「붙어 버티는 힘」(숫자)이라 참일 때만 친다 */
  const inHand = (c) => c.hold === true;
  /** 지난 박자에 막아선 것들 */
  let blocks = [];
  /** 옆으로 누운 몫(0 바로 섬 ~ 1 누움) · 세로 반폭 · 가로 반폭 */
  const lieK = (c) => (c.bottom ? 1 : Math.abs(Math.sin(c.roll)));
  const halfV = (c) => lerp(c.hd, c.ht, lieK(c)), halfH = (c) => lerp(c.ht, c.hd, lieK(c));

  /** 몸을 헤엄칠 채비로 — 몸 두께 · 높이를 재고 상태를 건다. flat = 바닥에 붙어 사는 넙적한 고기 */
  function init(c, flat) {
    Object.assign(c, { v: 0, vy: 0, timer: 0, wp: null, startle: 0, roll: 0, pitch: 0, rollSeed: rng() < 0.5 ? -1 : 1, pts: [], low: false });
    if (c.kind === 'cuttle') { c.hd = c.f.cm * 0.0018; c.ht = c.f.cm * 0.0032; return; }
    c.bottom = !!(c.vox.halfDepth && c.vox.lie && flat); c.hd = c.vox.halfDepth * 0.01; c.ht = c.vox.halfThick * 0.01; c.keel = c.bottom ? c.ht : Math.max(c.hd, c.vox.keel * 0.01); c.crest = c.bottom ? c.ht : Math.max(c.hd, c.vox.crest * 0.01);
    if (c.bottom) { c.low = true; c.flap = 0; c.fly = 0; c.r = c.len * 0.3; }
  }

  // ── 물고기 ──
  /** 그 자리에서 가장 가까운 다른 고기 몸까지(같은 높이만) — 앞에 누가 있으면 멈추고 돈다 */
  function othersAt(c, x, y, z) {
    let d = 9; for (const o of bodies.values()) { if (o === c || o.low || inHand(o) || !o.hd) continue; for (const q of o.pts) if (Math.abs(q.y - y) < (halfV(o) + halfV(c)) * 0.8) d = Math.min(d, Math.hypot(q.x - x, q.z - z) - halfH(o) - halfH(c) * 0.6); }
    return d;
  }
  /** 바닥에 놓인 것까지 남은 틈 */
  const groundGap = (c, x, z) => { let d = 9; for (const o of ground(c)) d = Math.min(d, Math.hypot(o.x - x, o.z - z) - o.r); return d; };
  /**
   * 넙치류의 높이 — 쉬다가 떠올라 몇 초 헤엄치고 빈 바닥에 내려앉는다. 갈 높이를 돌려준다.
   * 놀라면 바닥을 박차고 오른다 · 지치면 뜨지 않는다.
   */
  function flatDepth(c, dt, rest, tired) {
    const room = ceil() - rest - c.ht * 2.4;
    if (c.startle > 0.3) c.fly = Math.max(c.fly, 2.5);
    if (c.fly > 0) {
      c.fly -= dt;
      if (c.fly <= 0 && groundGap(c, c.node.position.x, c.node.position.z) < c.len * 0.3) c.fly = 0.4;   // 밑에 누가 있으면 조금 더 난다
    } else if (c.timer <= 0 && c.low && room > 0.03 && rng() < 0.6 * (1 - tired)) c.fly = 4 + rng() * 6;
    if (c.fly <= 0) return rest;
    if (c.timer <= 0 || !(c.alt > 0)) c.alt = c.alt > 0.55 ? 0.2 + rng() * 0.25 : 0.65 + rng() * 0.35;   // 높게 · 낮게 번갈아
    return rest + room * c.alt;
  }
  function fishStep(c, dt, S) {
    const f = c.f, T = c.T, p = c.node.position, L = c.len, top = SP.waterY;
    if (f.dead) return deadFish(c, dt);
    const vig = f.vigor, gasp = S.o2 != null && S.o2 < T.o2 * 1.3 && top < 5, weak = clamp((28 - vig) / 28, 0, 1), tired = clamp((55 - vig) / 40, 0, 1);
    c.startle = Math.max(0, c.startle - dt * 1.6);
    c.timer -= dt;
    const rest = c.bottom ? restY(c) : 0, flatY = c.bottom ? flatDepth(c, dt, rest, tired) : 0, aloft = c.bottom && c.fly > 0;
    if (c.timer <= 0 || !c.wp) {
      c.timer = (aloft ? 1.4 + rng() * 1.8 : 1.5 + rng() * 4) * (1 + tired);
      // 갈 자리 — 막아선 것(게 · 문어)이 있으면 몇 군데를 견줘 가장 트인 곳으로
      let open = -9;
      for (let q = 0; q < (blocks.length ? 8 : 1); q++) {
        const deep = c.bottom ? 0 : clamp(c.hd * 1.05 + (T.bladder ? rng() ** 1.4 : rng() ** (q > 3 ? 1 : 3) * 0.5) * Math.max(0, ceil() - c.hd * 2.2) * (1 - tired * 0.8), c.keel, Math.max(c.keel, top - c.hd));
        const y = Math.max(0.04, c.bottom ? flatY + c.ht : deep), [x, z] = freeSpot(c.bottom ? c.hd : c.ht + 0.02, y);
        let gap = 0.12; for (const o of blocks) gap = Math.min(gap, Math.hypot(o.p.x - x, o.p.y - y, o.p.z - z) - o.r);
        if (gap > open) { open = gap; c.wp = { x, y: deep, z }; }
      }
      c.glide = aloft ? 1 : rng() < 0.45 + tired * 0.4 ? 0 : 0.5 + rng() * 0.5;   // 0 = 제자리에 떠 있기
      c.lookA = rng() * TAU;
    }
    let yT = c.bottom ? flatY : c.wp.y, pitchT = 0;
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
    const turned = turnTo(c, want, (0.55 + (aloft ? 0.35 : 0) + c.startle * 6) * (1 - weak * 0.6), dt);
    let vT = (c.glide * (aloft ? 0.5 : 0.32) * (1 - tired * 0.6) + c.startle * 2.4) * L * clamp((ahead + 0.02) * 12, 0, 1);
    if (c.low) for (const o of ground(c)) { const n = Math.hypot(o.x - p.x - Math.sin(c.h) * 0.03, o.z - p.z - Math.cos(c.h) * 0.03); if (n < c.r + o.r && n < Math.hypot(o.x - p.x, o.z - p.z)) vT = 0; }
    c.v += (vT - c.v) * (1 - Math.exp(-dt * (c.startle > 0.1 ? 9 : 2.2)));
    p.x += Math.sin(c.h) * c.v * dt; p.z += Math.cos(c.h) * c.v * dt;
    if (c.bottom) flatRise(c, dt, yT, rest); else p.y += clamp(yT - p.y, -0.05 * dt * (1 + c.startle * 4), 0.05 * dt * (1 + c.startle * 4));
    if (weak > 0 && !c.bottom) p.y += Math.sin(c.t * 0.9) * 0.0006 * weak;
    c.dist += (c.v * dt + turned * L * 0.28) * 100;   // 제자리에서 돈 몫도 간 거리로 — 몸이 머리를 따라 휜다
    // 중심 — 위태하면 옆으로 기울었다 바로 섰다 한다 · 뜬 넙치는 도는 쪽으로 기운다
    const lean = clamp(wrap(want - c.h), -1, 1);
    const rollT = c.bottom ? (1 - c.bed) * -0.3 * lean : c.rollSeed * weak * (0.75 + 0.55 * Math.sin(c.t * 0.7)) + tired * 0.12 * Math.sin(c.t * 1.1) - lean * 0.1;
    c.roll += (rollT - c.roll) * (1 - Math.exp(-dt * 2)); c.pitch += ((c.bottom ? c.nosing : pitchT + tired * 0.1) - c.pitch) * (1 - Math.exp(-dt * (c.bottom ? 4 : 1.6)));
    pose(c, dt, { swim: Math.max(clamp(c.v / (L * 0.7), 0, 1), c.bottom ? c.flap : 0), startle: clamp(c.startle * 0.7 + (gasp ? 0.18 : 0), 0, 1), gasp: gasp ? 1 : c.startle * 0.4, breath: breathHz(S.tempC, gasp) });
  }
  /** 넙치가 오르내린다 — 오를 때 세게 물결치고, 내려갈 때는 물결을 줄이고 미끄러진다 */
  function flatRise(c, dt, yT, rest) {
    const p = c.node.position, L = c.len;
    c.vy += (clamp((yT - p.y) * 2.5, -0.22 * L * (1 + c.startle), 0.3 * L * (1 + c.startle * 3)) - c.vy) * (1 - Math.exp(-dt * 3.5));
    p.y = Math.max(rest, p.y + c.vy * dt); if (p.y === rest) c.vy = Math.max(0, c.vy);
    const high = p.y - rest;
    c.bed = clamp(1 - high / 0.03, 0, 1); c.low = c.fly <= 0 && c.bed > 0.6; c.r = c.low ? L * 0.3 : 0;
    const flapT = c.fly > 0 || high > 0.004 ? clamp(0.6 + c.vy / (0.3 * L) * 0.6, 0.2, 1) : 0;
    c.flap += (flapT - c.flap) * (1 - Math.exp(-dt * 4));
    c.nosing = -clamp(Math.atan2(c.vy, Math.max(c.v, L * 0.3)) * 0.8, -0.4, 0.55) * (1 - c.bed) * clamp((ceil() - rest) / 0.3, 0.4, 1);   // 얕은 통에서는 몸을 덜 세운다
  }
  /** 바닥 고기가 눕는 높이 — 눕힌 통발은 바닥이 둥글어 몸 가장자리가 걸치는 높이에 뜬다 */
  const restY = (c) => (trough ? floorAt(0, Math.min(0.17, Math.abs(c.node.position.z) + c.len * 0.42 * Math.abs(Math.cos(c.h)) + c.hd * Math.abs(Math.sin(c.h)))) : floorAt(c.node.position.x, c.node.position.z));
  function pose(c, dt, m) {
    // 가슴지느러미가 벽을 뚫지 않게 — 양옆 벽까지 남은 틈(cm)
    const vox = c.vox, p = c.node.position, gx = Math.sin(c.h) * c.len * 0.2, gz = Math.cos(c.h) * c.len * 0.2, y = Math.max(0.03, p.y), gap = (sd) => Math.max(0, SP.sdf(p.x + gx + sd * Math.cos(c.h) * c.ht, y, p.z + gz - sd * Math.sin(c.h) * c.ht)) * 100;
    vox.anim(c.t, { walk: 0, swim: 0, startle: 0, water: 1, dist: c.dist, heading: c.h, bed: c.bottom ? c.bed ?? 1 : 0, room: c.bottom ? null : [gap(1), gap(-1)], ...m }, dt);
    c.root.position.y = c.bottom ? 0 : -(vox.lie?.position.y ?? 0) * 0.01;
    c.node.rotation.set(c.pitch, c.h, c.roll);
  }
  function deadFish(c, dt) {
    const p = c.node.position, float = c.T.bladder && !c.bottom && SP.waterY < 5;
    if (!c.deadT) { c.deadT = 0; onDie?.(c); }
    c.deadT += dt;
    if (c.bottom) { p.y += clamp(restY(c) - p.y, -0.04 * dt, 0.04 * dt); c.low = true; c.bed = 1; c.pitch *= Math.exp(-dt); c.roll *= Math.exp(-dt); pose(c, dt, { dead: true }); return; }
    const rT = float ? c.rollSeed * (Math.PI - 0.25) : c.rollSeed * Math.PI / 2;
    c.roll += clamp(rT - c.roll, -0.9 * dt, 0.9 * dt); c.pitch += (0 - c.pitch) * dt;
    const yT = float ? SP.waterY - c.hd * 0.55 + Math.sin(c.t * 1.2) * 0.002 : lerp(c.hd, c.ht, Math.abs(c.roll) / (Math.PI / 2)) + (trough ? 0.03 : 0);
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
  /** 등뼈 점들이 벽 · 입구 그물에 박힌 깊이의 합(m) — 몸을 (x, y, z)만큼 옮겼다고 치고 */
  function buried(c, x, y, z) {
    const n = c.pts.length, hv = halfV(c), hh = halfH(c); let sum = 0;
    c.pts.forEach((q, i) => { const w = wide(i, n), px = q.x + x, py = q.y + y, pz = q.z + z, d = SP.sdf(px, py, pz); if (d > Math.max(hv, hh)) return; SP.normal(px, py, pz, false, nrm); sum += Math.max(0, Math.abs(nrm.y) * hv * w + Math.sqrt(Math.max(0, 1 - nrm.y * nrm.y)) * hh * w - d); });
    return sum;
  }
  /**
   * 깔때기 입구에 걸쳐진 몸을 빼낸다 — 머리와 꼬리가 입구 양쪽에 있으면 벽이 서로 반대로 밀어 지워진다.
   * 옆 · 위 · 아래 · 앞뒤로 옮겨 보고 가장 덜 박히는 쪽으로 조금씩 비킨다.
   */
  function slipOff(c) {
    const now = buried(c, 0, 0, 0); if (now < 0.006) return;
    const sn = Math.sin(c.h), cs = Math.cos(c.h); let best = now - 0.002, to = null;
    for (const r of [0.02, 0.05, 0.1]) for (const [x, y, z] of [[cs, 0, -sn], [-cs, 0, sn], [0, 1, 0], [0, -1, 0], [sn, 0, cs], [-sn, 0, -cs]]) { const b = buried(c, x * r, y * r, z * r) + r * 0.1; if (b < best) { best = b; to = [x, y, z, r]; } }
    if (to) { const k = Math.min(to[3], 0.012); shift(c, to[0] * k, to[1] * k, to[2] * k); if (c.wp) c.wp.y = clamp(c.wp.y + to[1] * k, c.keel ?? c.hd, 9); c.timer = Math.min(c.timer, 0.5); }
  }
  /** 몸이 통째로 들어가는 빈자리를 골라 놓는다 — 자리와 방향을 함께 고른다 */
  function settle(c, y0, y1) {
    const p = c.node.position; let best = 9;
    for (let q = 0; q < 80 && best > 0.001; q++) {
      const x = midX + (rng() * 2 - 1) * SP.box[0], z = (rng() * 2 - 1) * SP.box[1], y = y0 + rng() * (y1 - y0), h = rng() * TAU;
      c.pts = [-0.42, -0.2, 0, 0.22, 0.45].map((k) => new THREE.Vector3(x + Math.sin(h) * c.len * k, y, z + Math.cos(h) * c.len * k));
      let b = buried(c, 0, 0, 0); for (const o of bodies.values()) if (o !== c && o.placed) for (const a of c.pts) for (const e of o.placed) b += Math.max(0, Math.max(c.ht, c.hd) + Math.max(o.ht, o.hd) - a.distanceTo(e)) * 0.5;
      if (b < best) { best = b; p.set(x, y, z); c.h = h; c.placed = c.pts; }
    }
  }
  const shift = (c, x, y, z) => { const q = c.node.position; q.x += x; q.y += y; q.z += z; for (const s of c.pts) { s.x += x; s.y += y; s.z += z; } };
  /** 벽 · 바닥 · 물낯 · 서로 · 막아선 것(balls — 게 · 문어 몸통 { p, r })에게서 밀려난다 */
  function separate(list, balls = null) {
    blocks = balls ?? [];
    for (const c of list) { c.spun = 0; spine(c); }
    for (let it = 0; it < 5; it++) {
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
        const A = list[a], B = list[b]; if (A.low || B.low) continue;
        const ra = lieK(A), rb = lieK(B), PA = A.pts, PB = B.pts; let n = 0, bx = 0, by = 0, bz = 0, deep = 0;
        PA.forEach((q, i) => PB.forEach((s, j) => {
          const wa = wide(i, PA.length), wb = wide(j, PB.length), hh = lerp(A.ht, A.hd, ra) * wa + lerp(B.ht, B.hd, rb) * wb + 0.006, hv = (lerp(A.hd, A.ht, ra) * wa + lerp(B.hd, B.ht, rb) * wb) * 0.85;
          const dx = q.x - s.x, dy = q.y - s.y, dz = q.z - s.z, dh = Math.hypot(dx, dz); if (dh >= hh || Math.abs(dy) >= hv) return;
          const oh = hh - dh, ov = hv - Math.abs(dy), m = Math.min(oh, ov); n++; deep = Math.max(deep, m);
          if (oh < ov) { const x = dx / (dh || 1) * oh, z = dz / (dh || 1) * oh; bx += x; bz += z; } else by += (dy >= 0 ? 1 : -1) * ov;
        }));
        if (!n) continue;
        const k = 0.5 / n; shift(A, bx * k, by * k, bz * k); shift(B, -bx * k, -by * k, -bz * k);
        // 엇갈려 포개진 몸은 나란히 돌며 벌어진다(통에 찬 고기가 한 방향으로 눕는 모양)
        if (it === 0 && deep > 0.004) { let d = wrap(B.h - A.h); if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI); const t = clamp(d, -0.05, 0.05); if (!A.f.dead) { A.h += t; A.spun += t; } if (!B.f.dead) { B.h -= t; B.spun -= t; } const up = A.node.position.y >= B.node.position.y ? 1 : -1; if (A.wp && B.wp) { A.wp.y = clamp(A.wp.y + up * 0.004, A.hd, Math.max(A.hd, Math.min(SP.waterY, 0.34) - A.hd)); B.wp.y = clamp(B.wp.y - up * 0.004, B.hd, Math.max(B.hd, Math.min(SP.waterY, 0.34) - B.hd)); } }
      }
      if (balls) for (const c of list) {
        const hv = halfV(c), hh = halfH(c); let bx = 0, by = 0, bz = 0, n = 0;
        c.pts.forEach((q, i) => { const w = wide(i, c.pts.length); for (const o of balls) { const dx = q.x - o.p.x, dy = q.y - o.p.y, dz = q.z - o.p.z, dh = Math.hypot(dx, dz) || 1e-6, oh = hh * w + o.r - dh, ov = hv * w + o.r - Math.abs(dy); if (oh <= 0 || ov <= 0) continue; n++; if (oh < ov) { bx += dx / dh * oh; bz += dz / dh * oh; } else by += Math.sign(dy || 1) * ov; } });
        if (n) shift(c, bx / n, by / n, bz / n);
      }
      for (const c of list) {
        if (inHand(c)) continue;
        const P = spine(c), rl = lieK(c); let px = 0, py = 0, pz = 0, tw = 0;
        P.forEach((q, i) => {
          const w = wide(i, P.length), hv = lerp(c.hd, c.ht, rl) * w, hh = lerp(c.ht, c.hd, rl) * w; if (c.low) q.y = trough ? 0.2 : 0.1; else if (q.y < 0.001) q.y = 0.001;   // 바닥에 누운 고기는 벽만 본다(누운 높이는 restY)
          SP.normal(q.x, q.y, q.z, false, nrm); const r = Math.abs(nrm.y) * hv + Math.sqrt(Math.max(0, 1 - nrm.y * nrm.y)) * hh, d = r - SP.sdf(q.x, q.y, q.z);
          if (d > 0) { const kx = nrm.x * d, ky = nrm.y * d, kz = nrm.z * d; if (Math.abs(kx) > Math.abs(px)) px = kx; if (Math.abs(ky) > Math.abs(py)) py = ky; if (Math.abs(kz) > Math.abs(pz)) pz = kz; const ax = q.x - c.node.position.x, az = q.z - c.node.position.z; tw += (az * kx - ax * kz) / (c.len * c.len * 0.4); }
          if (c.low) return;
          const fy = lerp(c.keel * (i ? 1 : 0.5), c.ht * w, rl) + (trough ? floorAt(q.x, q.z) : 0) - q.y; if (fy > py) py = fy;   // 지느러미 끝까지 바닥 위
          const high = q.y + lerp((c.crest ?? c.hd) * (i ? 1 : 0.5), c.ht * w, rl) - roof; if (high > 0 && py <= 0) py = Math.min(py, -high);   // 등지느러미 끝까지 지붕 아래
          if (SP.waterY < 5) { const over = q.y + hv * 0.5 - SP.waterY; if (over > 0 && py <= 0) py = Math.min(py, -over); }
        });
        if (c.low) py = 0; c.node.position.x += px; c.node.position.y += py; c.node.position.z += pz; const dh = clamp(tw, -0.1 - c.spun, 0.1 - c.spun); c.spun += dh; c.h += dh; c.node.rotation.y = c.h;
      }
    }
    for (const c of list) if (!inHand(c) && !c.low) { spine(c); slipOff(c); }
  }

  // ── 갑오징어 — 떠서 지느러미로 천천히, 놀라면 뒤로 ──
  function cuttleStep(c, dt) {
    const p = c.node.position; if (c.f.dead) { if (!c.deadT) { c.deadT = 1; onDie?.(c); } p.y += clamp(SP.waterY < 5 ? SP.waterY - 0.02 - p.y : 0.03 - p.y, -0.02 * dt, 0.02 * dt); c.roll += (2.7 - c.roll) * dt * 0.5; c.node.rotation.set(0, c.h, c.roll); return; }
    c.startle = Math.max(0, c.startle - dt * 0.8); c.timer -= dt; if (c.timer <= 0) { c.timer = 2 + rng() * 3; const [x, z] = freeSpot(0.09, 0.08); c.wp = { x, z, y: 0.07 + rng() * 0.05 }; }
    c.wp ??= { x: 0, y: 0.09, z: 0 }; const back = c.startle > 0.1, want = Math.atan2(c.wp.x - p.x, c.wp.z - p.z); turnTo(c, want, 0.8, dt);
    const dir = back ? -1 : 1, nose = c.len * 0.75, room = SP.sdf(p.x + Math.sin(c.h) * nose * dir, 0.08, p.z + Math.cos(c.h) * nose * dir), v = clamp(room * 6, 0, 1) * (back ? 0.3 : 0.035); c.v += (v * dir - c.v) * (1 - Math.exp(-dt * 4));
    p.x += Math.sin(c.h) * c.v * dt; p.z += Math.cos(c.h) * c.v * dt; p.y += clamp(Math.min(c.wp.y, SP.waterY - 0.05) - p.y, -0.03 * dt, 0.03 * dt);
    c.vox.anim(c.t, { walk: 0, swim: 0.35 + c.startle * 0.6, startle: c.startle, water: 1 }, dt); c.root.position.y = -0.024 * (c.f.cm / 16); c.node.rotation.set(0, c.h, 0);
  }

  return { init, settle, freeSpot, spine, separate, step: (c, dt, S) => (c.kind === 'fish' ? fishStep(c, dt, S) : cuttleStep(c, dt)) };
}
