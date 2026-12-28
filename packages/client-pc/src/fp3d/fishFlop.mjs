/**
 * @file fishFlop.mjs
 * @description 409(2) 물 밖 물고기 퍼덕임 — 등뼈를 공 사슬(PBD)로 둔다(사용자 리포트 「꼬리를 휘둘러 바닥을 친 반동으로 튀어오르는 게 아니라, 일방적으로 수직 점프」).
 *
 * 옆으로 누운 물고기의 몸 휨(좌우 근육)은 세상에서는 위아래 휨이다 — 머리와 꼬리가 들리면(C자) 가운데가 바닥을 누르고,
 * 반대로 탁 펴지며 꼬리 · 머리가 바닥을 치면 바닥이 그만큼 밀어 올려 몸이 뜬다. 뛰는 힘은 이 접촉에서만 나온다(수직 점프를 따로 넣지 않는다).
 * 공중에서 몸통이 돌면(구르기) 반대쪽으로 뒤집혀 내려앉는다 · 바닥에 닿은 공은 미끄럼이 줄어든다(마찰) · 지칠수록 약해진다.
 *
 * 단위 m · 초. 공은 머리 끝부터 꼬리까지 마디 경계마다 하나(마디 수 + 1). 공 사슬은 몸이 놓인 세로면(머리 방향 · 위)에서 움직이고,
 * 면 전체가 옆으로 조금씩 밀린다(뛸 때마다).
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * @param {{ segs: number, segLm: number, radius: number, depth?: number, rng?: () => number }} o
 */
export function createFishFlop(o) {
  const N = o.segs + 1, L = o.segLm, R = o.radius, rng = o.rng ?? Math.random;
  const u = new Float64Array(N), y = new Float64Array(N), pu = new Float64Array(N), py = new Float64Array(N), vu = new Float64Array(N), vy = new Float64Array(N);
  /** 면 자리(세상) · 머리 방향(수평 각) · 옆 밀림 속도 · 구르기 */
  const S = { x: 0, z: 0, heading: 0, side: 1, roll: Math.PI / 2, rollV: 0, latV: 0, fwdV: 0, yawV: 0, tire: 0, phase: 'rest', pt: 0, next: 0.6, amp: 0, air: false, big: false, away: 0 };   // big = 온 힘을 실은 튀기(409(14)) · away = 바구니 밖에서 달아나는 옆쪽(±1 · 0 = 안)
  /** 바닥에서 등뼈까지 — 옆으로 누우면 몸 두께 절반 · 구르는 중 똑바로 서면 몸 높이 절반(o.depth) */
  const rr = () => (o.depth ? R * Math.abs(Math.sin(S.roll)) + o.depth * Math.abs(Math.cos(S.roll)) : R);
  function place(x, z, heading, floor) {
    S.x = x; S.z = z; S.heading = heading; S.floor = floor;
    for (let k = 0; k < N; k++) { u[k] = -k * L; y[k] = floor + R; pu[k] = u[k]; py[k] = y[k]; vu[k] = 0; vy[k] = 0; }
    S.phase = 'rest'; S.next = 0.3 + rng() * 0.8; S.air = false;
  }
  /** 세 공의 굽음 각(+ = 끝이 위로 들림) */
  const bendAt = (k) => { const ax = u[k] - u[k - 1], ay = y[k] - y[k - 1], bx = u[k + 1] - u[k], by = y[k + 1] - y[k]; return Math.atan2(ax * by - ay * bx, ax * bx + ay * by); };
  /**
   * 근육 = 목표 모양 맞추기(shape matching) — 마디마다 θ씩 굽은 호를 지금 공들의 무게중심 · 방향에 맞춰 놓고 그쪽으로 당긴다.
   * 무게중심과 회전은 그대로라 근육만으로는 몸이 뜨지 않는다 — 바닥이 공을 밀어 올린 몫만 뛰는 힘이 된다.
   * (세 공씩 가운데 점을 축으로 돌리는 방식은 축이 서로 달라 무게중심이 매 단계 밀려 몸이 계속 떠올랐다)
   */
  const tu = new Float64Array(N), ty = new Float64Array(N);
  let tSign = 0;
  function shapeTo(theta, w) {
    // 목표 호(머리 → 꼬리 · 첫 마디는 -u 쪽) — theta = 마디마다 같은 굽음 또는 관절 번호 → 굽음(꼬리만 굽히기)
    let du = -1, dy = 0; tu[0] = 0; ty[0] = 0;
    for (let k = 1; k < N; k++) { tu[k] = tu[k - 1] + du * L; ty[k] = ty[k - 1] + dy * L; const th = typeof theta === 'function' ? theta(k) : theta, c = Math.cos(th), sn = Math.sin(th), nu = du * c - dy * sn, ny = du * sn + dy * c; du = nu; dy = ny; }
    let cu = 0, cy = 0, pu0 = 0, py0 = 0;
    for (let k = 0; k < N; k++) { cu += tu[k]; cy += ty[k]; pu0 += u[k]; py0 += y[k]; }
    cu /= N; cy /= N; pu0 /= N; py0 /= N;
    let num = 0, den = 0;
    for (let k = 0; k < N; k++) { const ax = tu[k] - cu, ay = ty[k] - cy, bx = u[k] - pu0, by = y[k] - py0; num += ax * by - ay * bx; den += ax * bx + ay * by; }
    const ang = Math.atan2(num, den), c = Math.cos(ang), sn = Math.sin(ang);
    for (let k = 0; k < N; k++) { const ax = tu[k] - cu, ay = ty[k] - cy, gx = pu0 + ax * c - ay * sn, gy = py0 + ax * sn + ay * c; u[k] += (gx - u[k]) * w; y[k] += (gy - y[k]) * w; }
  }
  /**
   * 409(5) 꼬리만 굽히기 — 관절 k에서 뒤쪽 공들을 그 관절을 축으로 돌려 굽음을 목표로 당긴다(머리 · 몸통 공은 그대로).
   * 전체 모양 맞추기(shapeTo)는 무게중심 · 회전을 맞추느라 꼬리를 들면 머리도 1.5cm 함께 들렸다
   */
  function bendTail(theta, w) {
    for (let k = 1; k < N - 1; k++) {
      const t = theta(k); if (!t && !bendAt(k)) continue;
      const d = (t - bendAt(k)) * w; if (Math.abs(d) < 1e-5) continue;
      const c = Math.cos(d), sn = Math.sin(d), ou = u[k], oy = y[k];
      for (let j = k + 1; j < N; j++) { const du = u[j] - ou, dy = y[j] - oy; u[j] = ou + du * c - dy * sn; y[j] = oy + du * sn + dy * c; }
    }
  }
  /** 끝이 위로 드는 굽음의 부호(호를 한 번 그려 보고 정한다) */
  function liftSign() {
    if (tSign) return tSign;
    let du = -1, dy = 0, x = 0, yy = 0; const ys = [0];
    for (let k = 1; k < N; k++) { x += du * L; yy += dy * L; ys.push(yy); const c = Math.cos(0.3), sn = Math.sin(0.3), nu = du * c - dy * sn, ny = du * sn + dy * c; du = nu; dy = ny; }
    const mid = ys[Math.floor(N / 2)], ends = (ys[0] + ys[N - 1]) / 2;
    return (tSign = ends > mid ? 1 : -1);
  }
  /**
   * 한 틀
   * @param {number} dt @param {number} excite 0~1 — 손이 다가오면 · 막 떨어졌으면 자주 · 세게
   */
  function step(dt, excite = 0) {
    // 409(5) 동작 셋(사용자 「점프하는 것처럼 튀어 오르는데 … 꼬리만 바닥을 때리거나, 꼬리 반동으로 바닥을 내려치면서 부들대는 동작과
    // 바닥을 내려치면서 반동으로 튀어오르는 동작」):
    //  ① 꼬리 치기 — 꼬리만 들었다 바닥을 탁(한두 번) · 몸은 바닥에 ② 부들대기 — 꼬리로 바닥을 잘게 빠르게 두드린다(초당 11번 · 점점 약하게)
    //  ③ 튀기 — 온몸을 C자로 말았다 탁 펴며 꼬리 · 머리가 바닥을 쳐 그 반동으로 조금 뜬다(2 ~ 3cm · 가끔 뒤집힌다). 뜨는 힘은 언제나 바닥을 친 반동뿐이다.
    S.pt += dt;
    const per = S.amp / Math.max(1, N - 2) * liftSign();
    const tailW = (k) => { const x = (k - (N - 1) * 0.35) / ((N - 1) * 0.65); return x <= 0 ? 0 : Math.pow(Math.min(1, x), 1.3); };
    if (S.phase === 'rest') {
      S.next -= dt * (1 + excite * 2.5);
      if (S.next <= 0 && !S.air) {
        S.pt = 0; S.amp = (0.55 + rng() * 0.35) * (1 - S.tire * 0.6);
        const r = rng(), hopP = S.away ? 0.6 : (0.34 + excite * 0.12) * (1 - S.tire * 0.7);
        if (r < hopP) { S.phase = 'curl'; S.big = rng() < (0.6 + excite * 0.15) * (1 - S.tire); if (S.big) S.amp = 1; }
        else if (r < hopP + 0.42) { S.phase = 'shiver'; S.dur = 0.5 + rng() * 0.7; }
        else { S.phase = 'lift'; S.slaps = 1 + Math.floor(rng() * 2); }
      }
    }
    else if (S.phase === 'lift' && S.pt > 0.13) { S.phase = 'slap'; S.pt = 0; }
    else if (S.phase === 'slap' && S.pt > 0.06) { S.pt = 0; S.slaps -= 1; S.tire = Math.min(1, S.tire + 0.02); S.phase = S.slaps > 0 ? 'lift' : 'relax'; }
    else if (S.phase === 'shiver' && S.pt > S.dur) { S.phase = 'relax'; S.pt = 0; S.tire = Math.min(1, S.tire + 0.03); }
    else if (S.phase === 'curl' && S.pt > 0.16) { S.phase = 'snap'; S.pt = 0; }
    else if (S.phase === 'snap' && S.pt > 0.07) { S.phase = 'relax'; S.pt = 0; S.tire = Math.min(1, S.tire + 0.06); if (rng() < 0.25 + excite * 0.15) { S.rollV = (rng() < 0.5 ? -1 : 1) * Math.PI / 0.24; } const a = rng() * Math.PI * 2, v = S.big ? 0.6 + rng() * 0.7 : 0; S.latV = S.away ? S.away * (0.3 + rng() * 0.4) : S.big ? Math.sin(a) * v : (rng() - 0.5) * 0.25; S.fwdV = Math.cos(a) * v; S.yawV = S.big ? (rng() - 0.5) * 8 : 0; }   // 온 힘을 실은 튀기는 어디로 갈지 모른다 — 앞 · 뒤 · 옆으로 날며 돈다
    else if (S.phase === 'relax' && S.pt > 0.3) { S.phase = 'rest'; S.next = (0.6 + rng() * 1.6) * (1 + S.tire); }
    const tailAmp = S.amp * 0.55 * liftSign();
    const target = S.phase === 'curl' ? per * 1.2 : S.phase === 'snap' ? -per * 1.5
      : S.phase === 'lift' ? (k) => tailAmp * 1.1 * tailW(k) : S.phase === 'slap' ? (k) => -tailAmp * 1.25 * tailW(k)
      : S.phase === 'shiver' ? (k) => tailAmp * 0.55 * tailW(k) * Math.sin(S.pt * Math.PI * 2 * 11) * (1 - S.pt / (S.dur * 1.4)) : 0;
    const stiff = S.phase === 'snap' && S.big ? 0.85 : S.phase === 'snap' || S.phase === 'slap' ? 0.55 : S.phase === 'shiver' ? 0.5 : S.phase === 'curl' || S.phase === 'lift' ? 0.25 : 0.05;
    const hop = S.phase === 'snap' || (S.phase === 'relax' && S.air);
    // 속도를 따로 둔 PBD — 예측 자리 → 제약(굽음 · 길이 · 바닥) → 속도 = 옮긴 몫 / h → 한계 · 마찰
    const SUB = 6, h = dt / SUB, g = 9.8, VMAX_UP = hop ? (S.big ? 2.6 : 0.75) : 0.22, VMAX = S.big ? 3 : 2.2;   // 튀기만 조금 뜬다(0.75 m/s ≈ 3cm · 온 힘이 실리면 바닥을 친 반동 그대로 — 몸 아래가 5 ~ 10cm — 낮은 테두리를 우연히 넘는다) · 꼬리 치기 · 부들대기는 바닥에 붙은 채
    for (let s = 0; s < SUB; s++) {
      for (let k = 0; k < N; k++) { vy[k] -= g * h; pu[k] = u[k]; py[k] = y[k]; u[k] += vu[k] * h; y[k] += vy[k] * h; }
      for (let it = 0; it < 3; it++) {
        if (typeof target === 'function') bendTail(target, stiff); else shapeTo(target, stiff);   // 꼬리 동작은 꼬리만 · 튀기는 온몸
        for (let k = 0; k < N - 1; k++) { const du = u[k + 1] - u[k], dy = y[k + 1] - y[k], d = Math.hypot(du, dy) || 1e-6, e = (d - L) / d * 0.5; u[k] += du * e; y[k] += dy * e; u[k + 1] -= du * e; y[k + 1] -= dy * e; }
        for (let k = 0; k < N; k++) if (y[k] < S.floor + rr()) y[k] = S.floor + rr();   // 바닥이 밀어 올린 몫이 뛰는 힘이다
      }
      for (let k = 0; k < N; k++) {
        vu[k] = (u[k] - pu[k]) / h * 0.998; vy[k] = (y[k] - py[k]) / h * 0.998;
        if (vy[k] > VMAX_UP) vy[k] = VMAX_UP;
        const sp = Math.hypot(vu[k], vy[k]); if (sp > VMAX) { vu[k] *= VMAX / sp; vy[k] *= VMAX / sp; }
        if (y[k] <= S.floor + rr() + 1e-4) { vu[k] *= 0.7; if (vy[k] < 0) vy[k] = 0; }   // 바닥 마찰 · 박혀 들지 않게
      }
    }
    S.air = Math.min(...y) > S.floor + rr() + 0.003;
    if (S.air) { S.roll += S.rollV * dt; S.x += Math.sin(S.heading + Math.PI / 2) * S.latV * dt; S.z += Math.cos(S.heading + Math.PI / 2) * S.latV * dt;
      S.x += Math.sin(S.heading) * S.fwdV * dt; S.z += Math.cos(S.heading) * S.fwdV * dt; S.heading += S.yawV * dt; }
    else {
      // 내려앉으면 가까운 옆면으로(± 90°) · 옆 밀림은 멈춘다
      const side = Math.cos(S.roll - Math.PI / 2) >= 0 ? Math.PI / 2 : -Math.PI / 2, d = Math.atan2(Math.sin(side - S.roll), Math.cos(side - S.roll));
      S.roll += clamp(d, -dt * 14, dt * 14); S.rollV = 0; S.latV *= 0.5; if (S.phase !== 'snap') S.fwdV = S.yawV = 0;
    }
    // 사슬 전체가 면 안에서 밀려난 몫을 면 자리로 옮긴다(머리 공이 늘 u = 0 근처에)
    const shift = u[0];
    if (Math.abs(shift) > 1e-6) { for (let k = 0; k < N; k++) { u[k] -= shift; pu[k] -= shift; } S.x += Math.sin(S.heading) * shift; S.z += Math.cos(S.heading) * shift; }
  }
  /** 마디 굽음 각(관절 i = 마디 i와 i+1 사이 · + = 끝이 위) */
  function bends() { const out = []; for (let k = 1; k < N - 1; k++) out.push(bendAt(k)); return out; }
  /** 머리 끝(세상) · 첫 마디 기울기(+ = 머리가 위) */
  function headPose() { return { x: S.x, y: y[0], z: S.z, pitch: Math.atan2(y[0] - y[1], u[0] - u[1]) }; }
  /** 공 자리(세상 — 검수 그림) */
  function points() { const out = []; for (let k = 0; k < N; k++) out.push({ x: S.x + Math.sin(S.heading) * u[k], y: y[k], z: S.z + Math.cos(S.heading) * u[k] }); return out; }
  return { place, step, bends, headPose, points, state: S };
}
