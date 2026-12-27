/**
 * @file legGait.mjs
 * @description 409(7) — 다리로 걷는 생물(게 · 작은 게 · 갯강구 · 새우)의 걸음 장치 하나. three r128.
 *
 * 옛 걸음은 둘로 갈라져 있었고 둘 다 틀렸다(사용자 영상 「게 다리 쪽 버그」):
 *  - 꽃게 · 민꽃게 — 발끝 자리는 세상(m)인데 드는 높이 · 보폭은 설계도 단위(cm)를 그대로 더했다 → 발을 60cm 들어 다리가 하늘로 서고, 보폭 1.8m라 제때 딛지 않았다.
 *  - 쫄장게 · 갯강구 · 새우 — 다리가 몸이 간 거리와 상관없이 시계로 흔들려 발이 바닥에서 걷는 빠르기만큼 미끄러졌다.
 *
 * 걸음의 규칙(운동학 · 동역학):
 *  ① 박자는 간 거리로 간다 — 빨리 걸으면 빨리 딛고, 서면 멈춘다(그래서 디딘 발이 미끄러질 수 없다).
 *  ② 디딘 발은 땅에 박혀 있고 몸이 그 위를 지나간다(디딤 몫 duty). 드는 발은 반 보폭 앞에 내려놓는다 — 쉬는 자리가 디딤의 한가운데.
 *  ③ 이웃 다리는 서로 어긋나게 든다(offset) — 디딘 발들의 다각형 안에 몸 가운데가 늘 있다(duty × 다리 수 ≥ 3).
 *  ④ 보폭은 다리가 실제로 닿는 범위에서 구한다(가는 방향으로 쉬는 자리 앞뒤) — 다리를 다 펴거나 꺾어 버티지 않고, 뒷발이 앞발을 넘지 않는다.
 *  ⑤ 길이는 모두 뿌리(root) 단위 cm로 받고, 세상 단위로 바꾸는 곳은 여기 한 곳(ws)뿐이다.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** 마디가 벽 · 바닥에 밀려 쉬는 자세에서 벗어날 수 있는 몫 — 넘으면 무릎이 앞뒤로 꺾여 보인다(409(5)) */
const ROLL_LIM = 0.8;
/** 엉덩이가 쉬는 방향에서 앞뒤로 도는 몫 ±66° — 목표가 몸 반대편이면 다리가 몸 밑을 지났다(409(5)) */
const YAW_LIM = 1.15;

/**
 * 두 마디 IK — 엉덩이(앞뒤 · 위아래)와 무릎만 돌린다. 무릎은 늘 위로 꺾인다(절지동물 다리).
 * @param {any[]} joints limb()의 관절들 — [엉덩이, …, 발끝]
 */
export function createLegIK(THREE, joints, kneeIdx) {
  const hip = joints[0], knee = joints[kneeIdx], tip = joints[joints.length - 1], fr = hip.parent;
  fr.updateMatrixWorld(true);
  const at = (o) => fr.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  const pHip = at(hip), pKnee = at(knee), pTip = at(tip);
  const L1 = pHip.distanceTo(pKnee), L2 = pKnee.distanceTo(pTip);
  const kt = knee.worldToLocal(new THREE.Vector3().setFromMatrixPosition(tip.matrixWorld)), beta0 = Math.atan2(kt.y, kt.x);
  const rest = joints.map((j) => j.rotation.clone()), hy = rest[0].y;
  const relax = (f) => {
    for (let k = 1; k < joints.length; k++) {
      const r = joints[k].rotation, q = rest[k];
      r.x += (q.x - r.x) * f; r.y += (q.y - r.y) * f; if (k !== kneeIdx || f === 1) r.z += (q.z - r.z) * f;
      r.x = q.x + clamp(r.x - q.x, -ROLL_LIM, ROLL_LIM); r.y = q.y + clamp(r.y - q.y, -ROLL_LIM, ROLL_LIM);
    }
  };
  return {
    fr, rest: pTip, reach: L1 + L2,
    /** 몸 틀 목표로 — 벽을 피해 둔 몫은 박자마다 35%씩만 되돌린다(한 번에 지우면 다리가 통발 벽을 뚫는다) */
    solve(T) {
      relax(0.35);
      const dx = T.x - pHip.x, dz = T.z - pHip.z, dy = T.y - pHip.y, raw = Math.atan2(-dz, dx), yaw = hy + clamp(wrapPi(raw - hy), -YAW_LIM, YAW_LIM);
      const d = Math.hypot(dx, dz) * Math.max(0.2, Math.cos(yaw - raw)), D = clamp(Math.hypot(d, dy), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
      const up = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), bend = Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
      hip.rotation.set(0, yaw, Math.atan2(dy, d) + up);
      knee.rotation.z = -(Math.PI - bend) - beta0;
    },
    /** 다 펴지도 다 접지도 않고 닿나 · 몸 반대편이 아닌가 */
    reachable(T) {
      const dx = T.x - pHip.x, dz = T.z - pHip.z, D = Math.hypot(dx, dz, T.y - pHip.y);
      return D < (L1 + L2) * 0.96 && D > Math.abs(L1 - L2) * 1.05 && Math.abs(wrapPi(Math.atan2(-dz, dx) - hy)) < YAW_LIM;
    },
    /** 쉬는 자세 그대로(헤엄 · 집힌 때) */
    reset() { relax(1); hip.rotation.copy(rest[0]); },
    /** 충돌 풀이 뒤 — 비틀림 한계만 */
    clampTwist() { relax(0); for (let k = 1; k < joints.length; k++) joints[k].userData.pq?.copy(joints[k].quaternion); },
  };
}

/**
 * 걸음 — 다리마다 발끝을 땅에 박고, 몸이 간 거리만큼 박자를 돌려 차례로 옮긴다.
 * @param {any} root 뿌리(이 틀의 y = 0이 바닥)
 * @param {{ ik: any, sd: number, i: number }[]} legs i = 앞에서 몇째 · sd = −1 / +1
 * @param {{ sideways: boolean, duty: number, lift: number, sole: number, offset: (L: any) => number }} o 길이는 cm
 *   sideways = 옆걸음(게) · duty = 디디고 있는 몫 · lift = 발 드는 높이 · sole = 발끝 가운데의 바닥 위 높이 · offset = 드는 차례(0 ~ 1)
 */
export function createLegGait(THREE, root, legs, o) {
  const V = () => new THREE.Vector3(), swing = 1 - o.duty;
  root.updateMatrixWorld(true);
  const inRoot = (L) => root.worldToLocal(L.ik.fr.localToWorld(L.ik.rest.clone()));
  const toFr = (L, p) => L.ik.fr.worldToLocal(root.localToWorld(p.clone()));
  // ④ 보폭 — 쉬는 자리에서 가는 방향 앞뒤로 어디까지 닿나(가장 짧은 다리에 맞춘다)
  let half = 1e9;
  for (const L of legs) {
    const r = inRoot(L); r.y = o.sole;
    let a = 0; const step = L.ik.reach * L.ik.fr.scale.x * 0.02, ok = (d) => { const p = r.clone(); p[o.sideways ? 'x' : 'z'] += d; return L.ik.reachable(toFr(L, p)); };
    while (a < 60 && ok(a * step) && ok(-a * step)) a++;
    half = Math.min(half, a * step * 0.7, L.ik.reach * L.ik.fr.scale.x * 0.22);   // 닿아도 다리 길이의 1/5쯤까지만 — 종종걸음
  }
  // 앞뒤로 걷는 몸은 뒷발이 앞발 자리를 넘지 않는다(이웃 발 사이만큼만 딛는다 — 넘으면 다리끼리 엇갈린다)
  if (!o.sideways) for (const a of legs) for (const b of legs) if (a.sd === b.sd && b.i === a.i + 1) half = Math.min(half, Math.abs(inRoot(a).z - inRoot(b).z) * 0.55);
  const cycle = Math.max(1e-3, half * 2 / o.duty);   // 한 걸음 돌이 동안 몸이 가는 거리(cm)
  const feet = legs.map((L) => ({ L, off: o.offset(L), w: V(), from: V(), prev: V(), rest: V(), n: 0, u: 1, set: false }));
  let phase = 0, still = 0, was = false;
  const vel = V(), tmp = V(), dst = V(), up = V();
  const near = (a, b) => (a.L.sd === b.L.sd ? Math.abs(a.L.i - b.L.i) === 1 : a.L.i === b.L.i);
  return {
    /** 한 걸음 돌이 거리(cm) · 반 디딤(cm) — 점검용 */
    cycle, half,
    /** 지금 바닥을 딛고 걷는 중인가(헤엄 · 집힘 · 튕김이면 아니다) */
    standing: () => was,
    feet: () => feet.map((f) => ({ L: f.L, on: was && f.u >= 1, at: f.w })),
    /** @param {boolean} active 바닥을 딛고 있나(헤엄 · 집힘 · 공중이면 아니다) */
    update(dt, active) {
      if (!active) { was = false; return; }
      root.updateMatrixWorld(true);
      const ws = root.getWorldScale(tmp).x;   // ⑤ cm → 세상
      up.set(0, 1, 0).transformDirection(root.matrixWorld);
      vel.set(0, 0, 0); let ds = 0;
      for (const f of feet) {
        f.rest.copy(f.L.ik.rest); f.L.ik.fr.localToWorld(f.rest); root.worldToLocal(f.rest); f.rest.y = o.sole; root.localToWorld(f.rest);
        if (f.set) { tmp.subVectors(f.rest, f.prev); ds += tmp.length() / feet.length; }
      }
      // 몸이 한 번에 크게 옮겨졌으면(쏟아짐 · 집어 올림 · 내려놓음) 박아 둔 발끝을 새 자리로
      const fresh = !was || ds > cycle * ws * 0.9; was = true;
      const adv = fresh ? 0 : ds / (cycle * ws);
      phase += adv; still = adv > 0.01 ? 0 : still + dt;
      for (const f of feet) {
        if (fresh || !f.set) { f.w.copy(f.rest); f.u = 1; f.n = Math.floor(phase + f.off - o.duty); f.set = true; }
        else {
          vel.subVectors(f.rest, f.prev);
          const n = Math.floor(phase + f.off - o.duty), into = (phase + f.off - o.duty - n) / swing;
          const lost = f.u >= 1 && !f.L.ik.reachable(f.L.ik.fr.worldToLocal(tmp.copy(f.w)));
          const lone = !feet.some((g) => g.u < 1 && near(f, g));
          if (f.u >= 1 && (n > f.n || lost || (still > 0.15 && lone && tmp.copy(f.w).distanceTo(f.rest) > half * ws * 0.35))) { f.from.copy(f.w); f.u = 0; f.auto = n === f.n; f.n = n; }
          if (f.u < 1) {
            // 걷는 동안은 거리로, 서면(또는 놓친 발은) 시간으로 마저 딛는다
            f.u = Math.min(1, Math.max(f.u + (f.auto || still > 0 ? dt / 0.2 : 0), f.auto ? 0 : n > f.n ? 1 : into));
            dst.copy(f.rest); const v = vel.length(); if (v > 1e-7 && still === 0) dst.addScaledVector(vel, half * ws / v);
            const e = f.u * f.u * (3 - 2 * f.u);
            f.w.lerpVectors(f.from, dst, e).addScaledVector(up, Math.sin(f.u * Math.PI) * o.lift * ws);
          }
        }
        f.prev.copy(f.rest);
        f.L.ik.solve(f.L.ik.fr.worldToLocal(tmp.copy(f.w)));
      }
    },
  };
}
