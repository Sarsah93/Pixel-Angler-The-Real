/**
 * @file smoothTube.mjs
 * @description 409(6) 매끈한 긴 몸(장어 몸통 · 문어 팔) — 마디 뼈대는 그대로 두고 칸만 뼈대를 지나는 곡선 위로 옮긴다.
 *
 * 사용자 물음 「장어류 콜라이더 경계면 보이지 않도록 하는 건 어려워? 참고 영상에서도 콜라이더를 구체가 아닌, 점으로 표현했었잖아」.
 * 옛 그림은 마디마다 따로 빚은 덩어리를 통째로 돌려서 ① 굽은 바깥쪽은 벌어지고 안쪽은 겹쳤고 ② 마디 끝이 막힌 면이라 빛 방향이 끝마다 꺾여 고리로 보였다(②는 빚는 쪽 `sculptTube`가 고친다).
 *
 *  - 가운데 줄 = 관절 점을 지나는 캣멀롬 곡선(점을 정확히 지난다 — 충돌 점과 그림이 어긋나지 않는다).
 *  - 틀 = 이웃 두 마디 회전을 반씩 섞고(slerp) x축을 곡선 방향에 맞춘다(등무늬 · 지느러미 · 빨판이 몸을 따라 휜다).
 *  - 칸 = 몸과 함께 돈다(사용자 결정). 굽은 바깥쪽 칸은 벌어진 만큼 길게, 안쪽 칸은 짧게 놓아 틈 · 겹침이 없다.
 *  - 칸은 제 마디의 자식으로 남는다 — 칸을 읽는 판정(벽 지킴 · 바닥 · 고르기 광선)이 그대로 돈다.
 */

/**
 * @param {any} THREE
 * @param {{ root: any, frames: any[], end: any, segL: number, vs: number, meshes: any[] }} o
 *   root = 생물 뿌리 · frames = 마디 틀(마디 k의 x축이 k+1을 본다) · end = 마지막 마디 끝 · segL = 마디 길이 · vs = 칸 크기 · meshes = 마디마다 칸 묶음(`userData.tube` = { cols 열마다 몸 처음부터 cm · fitY · fitZ 열마다 굵기 맞춤 · low 열마다 배 쪽 반폭 · col · y · z })
 */
export function createSmoothTube(THREE, o) {
  const { root, frames, end, segL, vs, meshes } = o, N = frames.length;
  const inv = new THREE.Matrix4(), fm = frames.map(() => new THREE.Matrix4()), fi = frames.map(() => new THREE.Matrix4()), last = new Float64Array(N * 16 + 4).fill(NaN);
  const P = Array.from({ length: N + 3 }, () => new THREE.Vector3());   // P[k + 1] = 점 k(양 끝에 하나씩 덧점)
  const Q = frames.map(() => new THREE.Quaternion()), S = new THREE.Vector3(), T = new THREE.Vector3(), X = new THREE.Vector3(), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), e4 = new THREE.Matrix4();
  /** cross = 굵기 배율 · floorY = 단단한 바닥(세상 m · 없으면 null) — 관절 사이에서도 몸이 그 밑으로 내려가지 않는다 */
  const s = { cross: 1, floorY: null };

  /** 곡선 위 u(마디 단위)의 자리와 미분(마디당 cm) — 양 끝 밖은 곧게 잇는다 */
  function curve(u, p, d) {
    const k = Math.max(0, Math.min(N - 1, Math.floor(u))), f = Math.max(0, Math.min(1, u - k)), a = P[k], b = P[k + 1], c = P[k + 2], e = P[k + 3], f2 = f * f, f3 = f2 * f, over = u - k - f;
    for (const x of ['x', 'y', 'z']) {
      const m = (c[x] - a[x]) / 2, n = (e[x] - b[x]) / 2;
      d[x] = (6 * f2 - 6 * f) * (b[x] - c[x]) + (3 * f2 - 4 * f + 1) * m + (3 * f2 - 2 * f) * n;
      p[x] = (2 * f3 - 3 * f2 + 1) * b[x] + (f3 - 2 * f2 + f) * m + (3 * f2 - 2 * f3) * c[x] + (f3 - f2) * n + d[x] * over;
    }
  }
  const up = new THREE.Vector3();
  /** 두 관절 사이에서 곡선이 둘 가운데 낮은 쪽보다 처지지 않게 — 문에서 내려와 바닥에 눕는 꺾임에서 곡선이 넘쳐 바구니 바닥을 뚫었다(점은 바닥 위인데 그 사이가 처짐) */
  function noSag(u, p) {
    const k = Math.max(0, Math.min(N - 1, Math.floor(u))); if (u < 0 || u > N) return;
    const low = Math.min(up.dot(P[k + 1]), up.dot(P[k + 2])) - up.dot(p);
    if (low > 0) p.addScaledVector(up, low);
  }
  const p0 = new THREE.Vector3(), d0 = new THREE.Vector3(), d1 = new THREE.Vector3(), K = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();

  /** 뼈대가 바뀌었으면 칸을 다시 놓는다(root.matrixWorld가 새것이어야 한다). 바뀌지 않았으면 아무 일도 하지 않는다 */
  function update() {
    inv.copy(root.matrixWorld).invert();
    let same = s.floorY === null && Math.abs(last[N * 16] - s.cross) < 1e-6;
    for (let k = 0; k < N; k++) {
      fm[k].multiplyMatrices(inv, frames[k].matrixWorld);
      const a = fm[k].elements; for (let i = 0; i < 16; i++) if (!(Math.abs(last[k * 16 + i] - a[i]) < 1e-5)) { same = false; break; }
    }
    e4.multiplyMatrices(inv, end.matrixWorld);
    for (let i = 0; i < 3; i++) if (!(Math.abs(last[N * 16 + 1 + i] - e4.elements[12 + i]) < 1e-5)) same = false;
    if (same) return false;
    for (let k = 0; k < N; k++) { last.set(fm[k].elements, k * 16); fm[k].decompose(P[k + 1], Q[k], S); fi[k].copy(fm[k]).invert(); }
    last[N * 16] = s.cross; for (let i = 0; i < 3; i++) last[N * 16 + 1 + i] = e4.elements[12 + i];
    P[N + 1].setFromMatrixPosition(e4);
    P[0].copy(P[1]).multiplyScalar(2).sub(P[2]); P[N + 2].copy(P[N + 1]).multiplyScalar(2).sub(P[N]);
    up.set(0, 1, 0).transformDirection(inv);
    const g = s.cross, h = 0.12, W = root.matrixWorld.elements, ws = Math.hypot(W[0], W[1], W[2]);
    const onFloor = (p, r) => { if (s.floorY === null) return; const need = s.floorY + r * ws - (W[1] * p.x + W[5] * p.y + W[9] * p.z + W[13]); if (need > 0) p.addScaledVector(up, need / ws); };
    meshes.forEach((mesh, k) => {
      if (!mesh) return;
      const { cols, col, y, z, fitY, fitZ, low } = mesh.userData.tube, out = mesh.instanceMatrix.array, L = fi[k].elements;
      const B = new Float64Array(cols.length * 15);
      cols.forEach((sc, c) => {
        const u = sc / segL;
        curve(u - h, p0, d0); curve(u + h, p0, d1);
        K.copy(d1).normalize().sub(T.copy(d0).normalize());   // 방향이 휜 몫(마디 2h만큼)
        curve(u, p0, T); noSag(u, p0); onFloor(p0, low[c] * g);
        const sp = T.length() || 1e-6; T.multiplyScalar(1 / sp); K.multiplyScalar(1 / (2 * h * sp));
        const w = Math.max(0, Math.min(N - 1, u - 0.5)), a = Math.floor(w), b = Math.min(N - 1, a + 1), t = w - a;
        q.copy(Q[a]).slerp(Q[b], t * t * (3 - 2 * t));
        X.set(1, 0, 0).applyQuaternion(q); q.premultiply(qa.setFromUnitVectors(X, T));
        Y.set(0, 1, 0).applyQuaternion(q); Z.set(0, 0, 1).applyQuaternion(q);
        // 마디 좌표로(칸 묶음은 마디의 자식)
        const at = c * 15, put = (v, i) => { B[at + i] = L[0] * v.x + L[4] * v.y + L[8] * v.z; B[at + i + 1] = L[1] * v.x + L[5] * v.y + L[9] * v.z; B[at + i + 2] = L[2] * v.x + L[6] * v.y + L[10] * v.z; };
        put(p0, 0); B[at] += L[12]; B[at + 1] += L[13]; B[at + 2] += L[14];
        put(T, 3); put(Y, 6); put(Z, 9);
        B[at + 12] = sp / segL; B[at + 13] = K.dot(Y); B[at + 14] = K.dot(Z);
      });
      for (let n = 0; n < col.length; n++) {
        const at = col[n] * 15, cy = g * fitY[col[n]], cz = g * fitZ[col[n]], yy = y[n] * cy, zz = z[n] * cz, i = n * 16;
        const st = vs * 1.04 * Math.max(0.5, Math.min(2.4, B[at + 12] * (1 - B[at + 13] * yy - B[at + 14] * zz)));
        for (let a = 0; a < 3; a++) {
          out[i + a] = B[at + 3 + a] * st; out[i + 4 + a] = B[at + 6 + a] * vs * cy * 1.03; out[i + 8 + a] = B[at + 9 + a] * vs * cz * 1.03;   // 이웃 칸과 살짝 겹쳐 실금이 비치지 않게
          out[i + 12 + a] = B[at + a] + B[at + 6 + a] * yy + B[at + 9 + a] * zz;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    return true;
  }
  return { update, state: s };
}

/** 뿌리의 세상 행렬이 새로 셈해질 때마다(그리기 전 · 칸을 읽는 판정 앞) 칸을 곡선 위로 — 부르는 쪽이 따로 챙기지 않아도 낡은 칸을 읽지 않는다 */
export function attachSmoothTubes(root, tubes) {
  const base = root.updateMatrixWorld;
  root.updateMatrixWorld = function (force) { base.call(this, force); for (const t of tubes) t.update(); };
}
