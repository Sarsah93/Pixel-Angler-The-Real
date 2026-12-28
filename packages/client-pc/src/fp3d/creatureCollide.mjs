/**
 * @file creatureCollide.mjs
 * @description 409 복셀 생물의 충돌 점 — 뼈대(관절 사슬)에서 저절로 찾고, 통발 안쪽 빈 공간(`trapSpace.mjs`) 안으로 밀어 넣는다.
 *
 *  - 사슬 = 몸통 아래로 이어진 관절 줄(게 다리 · 집게 · 문어 팔 · 새우 다리 · 더듬이 · 물고기 몸 마디). 셋 이상 이어진 것만.
 *    점 = 관절마다 · 반지름 = 그 마디 블록의 굵기.
 *  - 몸통 점 = 사슬이 아닌 블록(등딱지 · 외투막 · 껍데기 · 몸통)을 감싸는 상자의 긴 축 셋 + 둘째 축 둘(반지름 = 가장 얇은 쪽 절반).
 *  - 다리 풀기: 밑동부터 끝으로 — 벽 밖으로 나간 점이 있으면 그 앞 관절을 돌려 벽면 위로 옮긴다(벽에 발을 대 기댐).
 *    자리가 없으면 마디가 접혀 들린다. 그물 벽이면 발끝 한 점만 그물코 깊이만큼 빠질 수 있다(걸린 발 — 떼기 어렵다).
 *  - 다른 생물의 몸통 점도 막이다(밟거나 덮되 뚫지 않는다).
 * 렌더 쪽 장치다 — 붙어 버티는 힘의 숫자는 core가 정한다(닿은 발 수만 넘긴다).
 */

export function makeColliderRig(THREE, vox, opts = {}) {
  const root = vox.root, body = vox.body;
  root.updateMatrixWorld(true);
  const leaves = [];
  root.traverse((o) => { if (o.isGroup && o !== root && o !== body && !o.children.some((ch) => ch.isGroup)) leaves.push(o); });
  const chains = [];
  const inChain = new Set();
  // 갈래가 셋 이상인 관절(등딱지 · 몸통 · 머리)은 사슬이 아니라 몸이다 — 그 아래 줄부터 사슬
  const kids = (g) => g.children.filter((q) => q.isGroup).length;
  // 409(11) 집게 — 손가락 둘이 손바닥에서 갈라져 한 집게가 사슬 둘로 세어졌다(서로 다른 쪽으로 돌려 떨고 · 손가락 관절까지 꺾였다). 만든 쪽이 정한 줄 하나로
  for (const ch of vox.clawChains ?? []) { chains.push(ch); ch[0].traverse((q) => inChain.add(q)); }
  for (const leaf of leaves) {
    if (inChain.has(leaf)) continue;
    const ch = [];
    let g = leaf, ok = false;
    while (g && g !== root) {
      ch.unshift(g);
      const p = g.parent;
      if (!p || p === root) break;
      if (p === body || kids(p) >= 3) { ok = true; break; }
      g = p;
    }
    if (!ok || ch.length < 3) continue;
    // 메시가 하나도 없는 줄(빈 관절만)은 건너뛴다
    if (!ch.some((q) => q.children.some((m) => m.isInstancedMesh))) continue;
    chains.push(ch);
    ch.forEach((q) => inChain.add(q));
  }
  const vsOf = (m) => { const e = m.instanceMatrix.array; return Math.hypot(e[0], e[1], e[2]) || 0.3; };
  /** 그 관절에 붙은 마디의 굵기(cm — 관절 좌표 x가 마디 방향) */
  function thick(g) {
    let best = 0;
    for (const m of g.children) {
      if (!m.isInstancedMesh || !m.userData.cells) continue;
      const vs = vsOf(m), rs = m.userData.cells.map(([, j, k]) => Math.hypot(j * vs, k * vs)).sort((a, b) => a - b);
      best = Math.max(best, rs[Math.floor(rs.length * 0.8)] + vs * 0.5);
    }
    return best || 0.3;
  }
  /** 겹치지 않는 관절 목록 */
  const uniq = [...new Set(chains.flat())];
  const rig = chains.map((ch) => ({ joints: ch, r: ch.map((g, i) => (i === 0 ? thick(g) : thick(ch[i - 1]))) }));

  // 몸통 상자(몸통 좌표 cm)
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  let bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  root.traverse((m) => {
    if (!m.isInstancedMesh || !m.userData.cells) return;
    let p = m.parent, skip = false;
    while (p && p !== body) { if (inChain.has(p)) { skip = true; break; } p = p.parent; }
    if (skip || p !== body) return;
    const vs = vsOf(m);
    M.multiplyMatrices(inv, m.matrixWorld);
    for (const [i, j, k] of m.userData.cells) {
      v.set(i * vs, j * vs, k * vs).applyMatrix4(M);
      bb = [Math.min(bb[0], v.x), Math.min(bb[1], v.y), Math.min(bb[2], v.z), Math.max(bb[3], v.x), Math.max(bb[4], v.y), Math.max(bb[5], v.z)];
    }
  });
  if (bb[0] > bb[3]) {
    // 몸통 블록이 따로 없다(물고기 — 몸이 곧 마디 줄) → 블록 전부로
    root.traverse((m) => {
      if (!m.isInstancedMesh || !m.userData.cells) return;
      const vs = vsOf(m);
      M.multiplyMatrices(inv, m.matrixWorld);
      for (const [i, j, k] of m.userData.cells) { v.set(i * vs, j * vs, k * vs).applyMatrix4(M); bb = [Math.min(bb[0], v.x), Math.min(bb[1], v.y), Math.min(bb[2], v.z), Math.max(bb[3], v.x), Math.max(bb[4], v.y), Math.max(bb[5], v.z)]; }
    });
  }
  if (bb[0] > bb[3]) bb = [-1, -1, -1, 1, 1, 1];
  // 몸통 cm → 몸통 좌표 단위(몸통이 뿌리 배율 아래에 있으니 cm 그대로)
  const ext = [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]], ctr = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];
  const order = [0, 1, 2].sort((a, b) => ext[b] - ext[a]);
  const rBody = Math.max(0.4, ext[order[2]] / 2);
  const bodyPts = [];
  for (const f of [-0.5, 0, 0.5]) { const p = ctr.slice(); p[order[0]] += f * Math.max(0, ext[order[0]] - rBody * 2); bodyPts.push(p); }
  for (const f of [-0.5, 0.5]) { const p = ctr.slice(); p[order[1]] += f * Math.max(0, ext[order[1]] - rBody * 2); bodyPts.push(p); }

  const wsc = () => root.getWorldScale(v).x;   // cm → m(뿌리 배율 0.01 × 노드)
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), qW = new THREE.Quaternion(), qP = new THREE.Quaternion(), qPi = new THREE.Quaternion();
  const Lp = new THREE.Vector3(), N = { x: 0, y: 0, z: 0 };

  /** 몸통 점(세상 좌표) — 다른 생물의 막으로도 쓴다 */
  function bodyWorld(out = []) {
    body.updateMatrixWorld(true);
    const s = wsc();
    out.length = 0;
    for (const p of bodyPts) out.push({ p: new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(body.matrixWorld), r: rBody * s });
    return out;
  }

  /** 관절 하나를 세상 회전 q만큼 더 돌린다 */
  function rotateWorld(g, q) {
    g.parent.getWorldQuaternion(qP); qPi.copy(qP).invert();
    const m = qPi.multiply(q).multiply(qP);
    g.quaternion.premultiply(m);
    g.updateMatrixWorld(true);
  }

  /**
   * 다리 · 팔 · 마디를 빈 공간 안으로. frame = 통발 몸(공간 좌표계) · obstacles = 다른 생물 몸통 점(세상).
   * 409(11) 자세 = 움직임(걸음 · 몸짓)이 정한 자세 + 피한 몫. 피한 몫만 smooth(0~1)로 부드럽게 옮기고 한계(`userData.lim`)를 둔다.
   * 예전에는 자세를 통째로 늦춰 디딘 발이 7cm씩 뒤처졌고, 되돌리는 코드가 없는 집게 관절은 비틀림이 180°까지 쌓였다.
   * 문어(opts.stateful)는 팔이 제 자세를 이어 가니 지난 틀 자세에서 그만큼만 옮긴다.
   * @returns {{ contacts: number, hooked: number, tips: number }}
   */
  function solveLimbs(space, frame, open, obstacles, iters = 2, smooth = 0) {
    root.updateMatrixWorld(true);
    const s = wsc(), tipOut = space.meshy ? 0.007 : 0;
    let contacts = 0, hooked = 0;
    if (!opts.stateful) { undo(); uniq.forEach(keep); root.updateMatrixWorld(true); }
    for (let it = 0; it < iters; it++) {
      for (const R of rig) {
        const J = R.joints, n = J.length;
        for (let k = 1; k < n; k++) {
          J[k].getWorldPosition(tmpA);
          Lp.copy(tmpA); frame.worldToLocal(Lp);
          const r = R.r[k] * s, isTip = k === n - 1;
          let d = space.sdf(Lp.x, Lp.y, Lp.z, open) - r + (isTip ? tipOut : 0);
          let tx = null;
          if (d < 0) {
            space.normal(Lp.x, Lp.y, Lp.z, open, N);
            tmpB.set(Lp.x + N.x * -d, Lp.y + N.y * -d, Lp.z + N.z * -d); frame.localToWorld(tmpB);
            tx = tmpB;
          } else if (obstacles) {
            for (const o of obstacles) {
              const dd = tmpA.distanceTo(o.p), m = o.r + r * 0.6;
              if (dd < m && dd > 1e-5) { tmpB.subVectors(tmpA, o.p).multiplyScalar(m / dd).add(o.p); tx = tmpB; break; }
            }
          }
          if (!tx) continue;
          J[k - 1].getWorldPosition(tmpC);
          const a = tmpA.sub(tmpC), b = tmpB.sub(tmpC);
          if (a.lengthSq() < 1e-10 || b.lengthSq() < 1e-10) continue;
          qW.setFromUnitVectors(a.normalize(), b.normalize());
          rotateWorld(J[k - 1], qW);
        }
      }
    }
    if (!opts.stateful) {
      for (const g of uniq) {
        const u = g.userData;
        qPi.copy(u.qa).invert().multiply(g.quaternion);
        if (u.corr) u.corr.slerp(qPi, smooth > 0 ? smooth : 1); else u.corr = qPi.clone();
        const a = 2 * Math.acos(Math.min(1, Math.abs(u.corr.w))), lim = u.lim ?? 1;
        if (a > lim) u.corr.slerp(qPi.identity(), 1 - lim / a);
        g.quaternion.copy(u.qa).multiply(u.corr);
        (u.qo ??= new THREE.Quaternion()).copy(g.quaternion);
      }
      root.updateMatrixWorld(true);
    } else if (smooth > 0) {
      for (const R of rig) for (const g of R.joints) {
        const pq = g.userData.pq;
        if (pq) { pq.slerp(g.quaternion, smooth); g.quaternion.copy(pq); } else g.userData.pq = g.quaternion.clone();
      }
      root.updateMatrixWorld(true);
    }
    // 닿은 발끝 · 걸린 발끝
    for (const R of rig) {
      const J = R.joints, k = J.length - 1;
      J[k].getWorldPosition(tmpA); Lp.copy(tmpA); frame.worldToLocal(Lp);
      const d = space.sdf(Lp.x, Lp.y, Lp.z, open) - R.r[k] * s;
      if (d < -0.0015) hooked++;
      if (d < 0.006) contacts++;
    }
    return { contacts, hooked, tips: rig.length };
  }

  /** 몸통이 벽 밖으로 나간 만큼 밀어낼 양(공간 좌표) */
  function bodyPush(space, frame, open, out) {
    const s = wsc();
    body.updateMatrixWorld(true);
    let px = 0, py = 0, pz = 0, any = false;
    for (const p of bodyPts) {
      Lp.set(p[0], p[1], p[2]).applyMatrix4(body.matrixWorld); frame.worldToLocal(Lp);
      const d = space.sdf(Lp.x, Lp.y, Lp.z, open) - rBody * s;
      if (d < 0) {
        space.normal(Lp.x, Lp.y, Lp.z, open, N);
        // 축마다 가장 깊은 쪽으로(여러 벽에 닿아도 겹쳐 밀지 않게)
        const qx = N.x * -d, qy = N.y * -d, qz = N.z * -d;
        if (Math.abs(qx) > Math.abs(px)) px = qx; if (Math.abs(qy) > Math.abs(py)) py = qy; if (Math.abs(qz) > Math.abs(pz)) pz = qz;
        any = true;
      }
    }
    out.x = px; out.y = py; out.z = pz;
    return any;
  }

  /** 몸통 아래 바닥 법선(공간 좌표) — 누운 관처럼 휜 바닥에서 몸을 기울인다 */
  function floorNormal(space, frame, open, out) {
    const s = wsc();
    body.updateMatrixWorld(true);
    Lp.set(ctr[0], bb[1] - rBody, ctr[2]).applyMatrix4(body.matrixWorld); frame.worldToLocal(Lp);
    Lp.y -= rBody * s;
    space.normal(Lp.x, Lp.y, Lp.z, open, out);
    return out;
  }

  const voxPush = makeVoxGuard(THREE, root);

  /** 몸통 높이 절반(m) — 벽에 매달릴 때 벽에서 띄울 만큼 */
  const halfHeight = () => (ext[1] / 2) * wsc();

  /** 검수 — 사슬 점(세상) */
  function points(out = []) {
    out.length = 0;
    for (const R of rig) for (const g of R.joints) out.push(g.getWorldPosition(new THREE.Vector3()));
    return out;
  }

  /** 피한 몫을 걷어 움직임이 정한 자세로 — 움직임을 돌리기 전에 부른다(한 축만 고치는 몸짓에 피한 몫이 섞여 쌓이지 않게) */
  // 오일러 각도 그대로 되돌린다 — 쿼터니언에서 다시 푼 각도는 90°를 넘는 관절(왼 집게)에서 x · z가 180°로 갈려, 한 축만 고치는 몸짓이 집게를 뒤집었다
  function undo() { if (!opts.stateful) for (const g of uniq) { const u = g.userData; if (u.qo && g.quaternion.equals(u.qo)) g.rotation.copy(u.ea); u.qo = null; } }
  /** 움직임이 정한 자세를 적어 둔다 */
  function keep(g) { const u = g.userData; (u.qa ??= new THREE.Quaternion()).copy(g.quaternion); (u.ea ??= new THREE.Euler()).copy(g.rotation); }

  /** 다른 자세(쏟기 · 숨기)로 넘어갈 때 — 지난 틀 자세 기억을 지운다 */
  function forgetPose() { undo(); for (const g of uniq) g.userData.pq = g.userData.corr = null; }

  /** 409(10) 다리 R의 끝을 세상 점 target에 — 끝 쪽 관절부터 겨눠 돌린다(그물코에 걸린 발 · 엉킨 다리). 팽팽하면 곧게 펴진다 */
  function reachTip(R, target, iters = 5) {
    const J = R.joints, n = J.length;
    if (!opts.stateful) for (const g of J) { const u = g.userData; if (!(u.qo && g.quaternion.equals(u.qo))) keep(g); }
    root.updateMatrixWorld(true);
    for (let it = 0; it < iters; it++) {
      for (let k = n - 2; k >= 0; k--) {
        J[k].getWorldPosition(tmpC); J[n - 1].getWorldPosition(tmpA).sub(tmpC); tmpB.copy(target).sub(tmpC);
        if (tmpA.lengthSq() < 1e-10 || tmpB.lengthSq() < 1e-10) continue;
        qW.setFromUnitVectors(tmpA.normalize(), tmpB.normalize());
        rotateWorld(J[k], qW);
      }
      if (J[n - 1].getWorldPosition(tmpA).distanceTo(target) < 0.001) break;
    }
    if (!opts.stateful) for (const g of J) (g.userData.qo ??= new THREE.Quaternion()).copy(g.quaternion);
  }
  /** 다리 R의 뿌리(세상) · 길이(m) */
  function limbSpan(R, hip) {
    root.updateMatrixWorld(true);
    let L = 0; R.joints[0].getWorldPosition(hip); tmpA.copy(hip);
    for (let k = 1; k < R.joints.length; k++) { R.joints[k].getWorldPosition(tmpB); L += tmpA.distanceTo(tmpB); tmpA.copy(tmpB); }
    return L;
  }
  return { chains: rig.length, limbs: rig, reachTip, limbSpan, undo, forgetPose, solveLimbs, bodyPush, voxPush, bodyWorld, floorNormal, halfHeight, points, rBodyCm: rBody, bodyBoxCm: bb, opts };
}

/**
 * 마지막 지킴 — 블록 하나라도 벽 밖이면 몸 전체를 그만큼 밀 양(공간 좌표 · stride개마다 하나 표본).
 * 돌려주는 값 = 가장 깊이 나간 깊이(m · 0이면 모두 안).
 * 다리가 없는 몸(장어 · 길 따라가는 몸)도 이것 하나로 벽 안에 둔다.
 */
export function makeVoxGuard(THREE, root) {
  const Minv = new THREE.Matrix4(), Mc = new THREE.Matrix4(), N = { x: 0, y: 0, z: 0 };
  const meshes = [];
  root.traverse((m) => { if (m.isInstancedMesh) meshes.push(m); });
  return function voxPush(space, frame, open, tol, out, stride = 3) {
    root.updateMatrixWorld(true);
    Minv.copy(frame.matrixWorld).invert();
    // 축마다 + 쪽 가장 깊은 것과 − 쪽 가장 깊은 것을 더한다(양쪽 벽에 끼면 서로 지워져 한쪽으로 쏠리지 않는다)
    let xp = 0, xn = 0, yp = 0, yn = 0, zp = 0, zn = 0, deep = 0;
    for (const m of meshes) {
      if (!m.visible) continue;
      Mc.multiplyMatrices(Minv, m.matrixWorld);
      const e = Mc.elements, a = m.instanceMatrix.array, cs = Math.hypot(e[0], e[1], e[2]);
      for (let i = 0; i < m.count; i += stride) {
        const o = i * 16, x = a[o + 12], y = a[o + 13], z = a[o + 14];
        const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], lz = e[2] * x + e[6] * y + e[10] * z + e[14];
        const d = space.sdf(lx, ly, lz, open) + Math.hypot(a[o], a[o + 1], a[o + 2]) * cs * 0.5 + tol;
        if (d < 0) {
          space.normal(lx, ly, lz, open, N);
          const qx = N.x * -d, qy = N.y * -d, qz = N.z * -d;
          if (qx > xp) xp = qx; else if (qx < xn) xn = qx;
          if (qy > yp) yp = qy; else if (qy < yn) yn = qy;
          if (qz > zp) zp = qz; else if (qz < zn) zn = qz;
          if (-d > deep) deep = -d;
        }
      }
    }
    out.x = xp + xn; out.y = yp + yn; out.z = zp + zn;
    return deep;
  };
}

/** 검수 — 생물 블록 중 빈 공간 밖으로 나간 것(블록 중심이 벽에서 블록 반 넘게 밖) · 세상 좌표 목록 */
export function outsideVoxels(THREE, root, space, frame, open, tol = 0) {
  root.updateMatrixWorld(true);
  const out = [], M = new THREE.Matrix4(), v = new THREE.Vector3(), s = root.getWorldScale(new THREE.Vector3()).x;
  let total = 0;
  root.traverse((m) => {
    if (!m.isInstancedMesh) return;
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M); M.premultiply(m.matrixWorld);
      v.setFromMatrixPosition(M);
      const w = v.clone(); frame.worldToLocal(v);
      const vs = Math.hypot(M.elements[0], M.elements[1], M.elements[2]);
      total++;
      if (space.sdf(v.x, v.y, v.z, open) < -(vs * 0.5 + tol)) out.push(w);
    }
  });
  void s;
  return { out, total };
}
