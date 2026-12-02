/**
 * @file grid_roads.mjs
 * @description 343차 — 길 다시 놓기의 순수 함수들(계획서 `.agents/MAP_REDESIGN_SPEC.md` §9-1).
 *
 * 사용자 결정: 「큰길만 살리고 골목은 새로」 · 「큰 모퉁이 서너 번」 · 「12 × 8칸 어긋난 격자」.
 *  - `straighten`  실제 큰길의 굽은 줄 → 긴 가로세로 토막 몇 개
 *  - `staggeredGrid` 구역 안에 어긋난 격자(가로 줄은 곧게 · 세로 골목은 줄마다 반 칸 어긋나게)
 *  - `planarize`   가로세로 토막들을 겹침 없이 합치고 만나는 자리마다 가른다(마디가 생겨야 차가 돈다)
 *
 * 토막 = { ax, ay, bx, by, tier, line } — 전역 칸 좌표. tier 1 큰길(4칸) · 2 동네 길(2칸) · 3 골목(1칸).
 */

/** 더글러스 · 포이커 — 꺾이는 곳만 남긴다 */
export function simplifyDP(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let far = -1, fd = eps;
    const [ax, ay] = pts[a], [bx, by] = pts[b]; const L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * (by - ay) - (pts[i][1] - ay) * (bx - ax)) / L; if (d > fd) { fd = d; far = i; } }
    if (far > 0) { keep[far] = 1; st.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** 점에서 꺾은선까지의 거리 */
export function distToPolyline(px, py, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; const vx = bx - ax, vy = by - ay; const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
    best = Math.min(best, Math.hypot(px - (ax + vx * t), py - (ay + vy * t)));
  }
  return best;
}

/**
 * 굽은 줄 → 가로세로 꺾은선(큰 모퉁이 몇 번).
 * @param pts  원래 줄 [[x, y], …]
 * @param o.eps     굵게 줄이는 정도(칸) — 클수록 토막이 길고 모퉁이가 적다
 * @param o.snap    (x, y) → [x, y] 꼭짓점을 붙일 자리
 * @param o.minLeg  이보다 짧은 꺾임은 펴 버린다(칸)
 * @param o.stepLen 비스듬한 구간을 나누는 한 단의 길이(칸) — 없으면 구간마다 ㄱ자 한 번
 * @param o.legOk   (ax, ay, bx, by) → 그 곧은 토막을 놓을 수 있는가(넓은 물 · 산을 지나면 false)
 * @param o.fixed   (x, y) → 옮기면 안 되는 점인가(둥근 교차로 가운데 …) — 그 점에 닿을 때는 앞 토막을 밀어 맞춘다
 * @returns 꼭짓점 목록 — 이웃한 두 점은 x나 y가 같다
 */
export function straighten(pts, o) {
  /** 원래 줄의 점 번호 [a, b] 구간에서 남길 점 번호(더글러스 · 포이커) */
  const keyIdx = (a, b, eps) => {
    const keep = new Set([a, b]); const st = [[a, b]];
    while (st.length) {
      const [p, q] = st.pop(); let far = -1, fd = eps;
      const [ax, ay] = pts[p], [bx, by] = pts[q]; const L = Math.hypot(bx - ax, by - ay) || 1;
      for (let i = p + 1; i < q; i++) { const d = Math.abs((pts[i][0] - ax) * (by - ay) - (pts[i][1] - ay) * (bx - ax)) / L; if (d > fd) { fd = d; far = i; } }
      if (far > 0) { keep.add(far); st.push([p, far], [far, q]); }
    }
    return [...keep].sort((x, y) => x - y);
  };
  const out = [o.snap(pts[0][0], pts[0][1])];
  /**
   * 고정점(둥근 교차로 …)에 닿을 때 — 조금 어긋났으면 고정점을 옮기지 않고 앞 토막을 민다.
   * 앞 토막이 가로면 그 끝을, 세로면 토막째(그 앞 토막이 가로일 때) 고정점의 줄로 옮긴다. 못 밀면 그대로 둔다(짧은 ㄱ자가 남는다).
   */
  const alignTo = (b) => {
    const n = out.length, a = out[n - 1], p = out[n - 2], pp = out[n - 3];
    if (o.fixed?.(a[0], a[1])) return;
    const free = (q) => q && !o.fixed?.(q[0], q[1]);
    for (const k of [0, 1]) {                            // k = 맞출 좌표(0 = x · 1 = y), j = 다른 좌표
      const j = 1 - k, off = Math.abs(a[k] - b[k]);
      if (off === 0 || off >= o.minLeg || off > Math.abs(a[j] - b[j])) continue;
      if (!p || p[j] === a[j]) { a[k] = b[k]; return; }                                  // 앞 토막이 이 좌표 쪽으로 누워 있다 — 끝만 민다
      if (free(p) && (!pp || pp[j] === p[j])) { p[k] = b[k]; a[k] = b[k]; return; }       // 앞 토막이 서 있다 — 토막째 민다
    }
  };
  /** 꼭짓점 하나를 잇는다 — 곧게 · 조금 어긋났으면 펴서 · 아니면 ㄱ자. 놓을 수 없으면 false(더 잘게 나눠 다시) */
  const link = (bRaw, force) => {
    const a = out[out.length - 1]; let b = bRaw;
    if (a[0] === b[0] && a[1] === b[1]) return true;
    if (a[0] !== b[0] && a[1] !== b[1]) {
      if (o.fixed?.(b[0], b[1])) alignTo(b);
      else {
        // 조금 어긋났으면 편다 — 편 토막을 놓을 수 없으면(다리 상판 밑 · 넓은 물) 펴지 않고 꺾는다
        let f = null;
        if (Math.abs(b[1] - a[1]) < o.minLeg && Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1])) f = [b[0], a[1]];
        else if (Math.abs(b[0] - a[0]) < o.minLeg) f = [a[0], b[1]];
        if (f && (force || o.legOk(a[0], a[1], f[0], f[1]))) b = f;
      }
    }
    if (a[0] === b[0] || a[1] === b[1]) { const good = o.legOk(a[0], a[1], b[0], b[1]); o.debug?.(`link ${a} → ${bRaw} straight ${b} ${good} force=${force}`); if (!force && !good) return false; out.push(b); return true; }
    // 후보 — ㄱ자 둘(모퉁이 하나) + 가운데에서 한 번 건너가는 ㄹ자(모퉁이 둘). 놓을 수 있는 것 가운데 원래 줄에 가장 가까운 것.
    //   점수 = 모퉁이가 원래 줄에서 벗어난 거리의 평균(칸) · ㄹ자는 모퉁이 하나 값(`zCost` 25칸)을 더 낸다 · 짧은 토막이 끼면 크게 깎는다
    const opts = [];
    const prev = out[out.length - 2];
    /** 방금 놓은 토막 위로 되돌아가는가(같은 줄 · 반대쪽) — 그런 후보는 버린다 */
    const back = (c) => !!prev && ((prev[0] === a[0] && c[0] === a[0] && Math.sign(c[1] - a[1]) === Math.sign(prev[1] - a[1])) || (prev[1] === a[1] && c[1] === a[1] && Math.sign(c[0] - a[0]) === Math.sign(prev[0] - a[0])));
    for (const c of [[b[0], a[1]], [a[0], b[1]]]) {
      if (!back(c) && o.legOk(a[0], a[1], c[0], c[1]) && o.legOk(c[0], c[1], b[0], b[1])) opts.push({ via: [c], d: distToPolyline(c[0], c[1], pts) });
    }
    const seen = new Set();
    for (const k of [0, 1]) {                            // k = 가운데 줄이 놓이는 좌표(1 = 가로 줄의 y · 0 = 세로 줄의 x)
      const lo = Math.min(a[k], b[k]), hi = Math.max(a[k], b[k]);
      for (let m = lo + 4; m < hi; m += 4) {
        const v = k ? o.snap(a[0], m)[1] : o.snap(m, a[1])[0];
        if (v <= lo || v >= hi || seen.has(`${k}:${v}`)) continue; seen.add(`${k}:${v}`);
        const c1 = k ? [a[0], v] : [v, a[1]], c2 = k ? [b[0], v] : [v, b[1]];
        if (back(c1) || !o.legOk(a[0], a[1], c1[0], c1[1]) || !o.legOk(c1[0], c1[1], c2[0], c2[1]) || !o.legOk(c2[0], c2[1], b[0], b[1])) continue;
        const short = Math.min(Math.abs(v - a[k]), Math.abs(b[k] - v));
        opts.push({ via: [c1, c2], d: (distToPolyline(c1[0], c1[1], pts) + distToPolyline(c2[0], c2[1], pts)) / 2 + (o.zCost ?? 25) + (short < o.minLeg / 2 ? 40 : 0) });
      }
    }
    opts.sort((p, q) => p.d - q.d);
    o.debug?.(`link ${a} → ${b}: ${opts.slice(0, 4).map((q) => `${q.via.map((c) => c.join(',')).join('/')}=${q.d.toFixed(0)}`).join('  ')}`);
    if (opts.length) { out.push(...opts[0].via, b); return true; }
    if (!force) return false;
    const c = [[b[0], a[1]], [a[0], b[1]]].sort((p, q) => distToPolyline(p[0], p[1], pts) - distToPolyline(q[0], q[1], pts))[0];
    out.push(c, b); return true;
  };
  const build = (a, b, eps) => {
    const idx = keyIdx(a, b, eps);
    for (let k = 1; k < idx.length; k++) {
      const p = idx[k - 1], q = idx[k];
      // 길게 비스듬한 구간은 몇 단으로 — 한 단이 `stepLen`칸쯤(큰 ㄱ자 하나보다 원래 줄에 가깝다)
      const A = pts[p], B = pts[q];
      const n = o.stepLen ? Math.max(1, Math.round(Math.min(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1])) / o.stepLen)) : 1;
      for (let t = 1; t <= n; t++) {
        const tgt = t === n ? o.snap(B[0], B[1]) : o.snap(A[0] + ((B[0] - A[0]) * t) / n, A[1] + ((B[1] - A[1]) * t) / n);
        if (link(tgt, false)) continue;
        // 놓을 수 없다(넓은 물 · 산) — 그 구간을 더 잘게 따라간다. 더 못 나누면 그대로 놓는다
        if (n === 1 && q - p > 1 && eps > 2) { build(p, q, eps / 2); break; }
        link(tgt, true);
      }
    }
  };
  build(0, pts.length - 1, o.eps);
  // 한 줄에 놓인 가운데 점은 던다
  for (let i = out.length - 2; i >= 1; i--) {
    const p = out[i - 1], c = out[i], n = out[i + 1];
    if ((p[0] === c[0] && c[0] === n[0]) || (p[1] === c[1] && c[1] === n[1])) out.splice(i, 1);
  }
  return out;
}

/**
 * 짧은 꺾임 정리 — 가로세로 꺾은선에서 `minJog`칸에 못 미치는 토막을 없앤다.
 *  ① 양 끝이 모퉁이인 짧은 토막은 한쪽 이웃 토막을 밀어 한 줄로 편다(놓을 수 있을 때 · 원래 줄에서 덜 벗어나는 쪽)
 *  ② 줄의 첫 · 끝 토막이 짧으면 떼어 낸다
 *  ③ 고정점(둥근 교차로)에 붙은 짧은 토막은 없앨 수 없다 — 앞 토막을 밀어 `minJog`칸으로 늘린다
 * @param pts 꼭짓점 목록(바뀐다) · o.minJog · o.fixed(x, y) · o.legOk(ax, ay, bx, by) · o.ref 원래 줄(벗어난 거리 셈) · o.snapK(k, v) 밀어 놓을 자리 맞춤
 */
export function tidyLegs(pts, o) {
  const fixed = (q) => !!q && !!o.fixed?.(q[0], q[1]);
  const ok = (p, q) => !p || !q || (p[0] === q[0] && p[1] === q[1]) || o.legOk(p[0], p[1], q[0], q[1]);
  const dev = (q) => (o.ref ? distToPolyline(q[0], q[1], o.ref) : 0);
  const clean = () => {
    for (let i = pts.length - 1; i >= 1; i--) if (pts[i][0] === pts[i - 1][0] && pts[i][1] === pts[i - 1][1]) pts.splice(i, 1);
    for (let i = pts.length - 2; i >= 1; i--) {
      const p = pts[i - 1], c = pts[i], n = pts[i + 1];
      if (!fixed(c) && ((p[0] === c[0] && c[0] === n[0]) || (p[1] === c[1] && c[1] === n[1]))) pts.splice(i, 1);
    }
  };
  clean();
  for (let guard = 0; guard < 40; guard++) {
    let done = false;
    for (let i = 0; i + 1 < pts.length && !done; i++) {
      const A = pts[i], B = pts[i + 1];
      const k = A[0] === B[0] ? 1 : 0, len = Math.abs(A[k] - B[k]);
      if (len >= o.minJog) continue;
      const Z = pts[i - 1], Y = pts[i - 2], C = pts[i + 2], D = pts[i + 3];
      // ② 첫 · 끝 토막
      if (!Z && !fixed(A)) { pts.shift(); done = true; break; }
      if (!C && !fixed(B)) { pts.pop(); done = true; break; }
      const cand = [];
      // ① B 쪽 토막(B→C)을 A의 줄로 / A 쪽 토막(Z→A)을 B의 줄로
      if (C && !fixed(B) && !fixed(C)) { const C2 = C.slice(); C2[k] = A[k]; if (ok(A, C2) && ok(C2, D)) cand.push({ d: dev(C2), run: () => { C[k] = A[k]; B[k] = A[k]; } }); }
      if (Z && !fixed(A) && !fixed(Z)) { const Z2 = Z.slice(); Z2[k] = B[k]; if (ok(Z2, B) && ok(Y, Z2)) cand.push({ d: dev(Z2), run: () => { Z[k] = B[k]; A[k] = B[k]; } }); }
      if (cand.length) { cand.sort((p, q) => p.d - q.d)[0].run(); done = true; break; }
      // ③ 고정점에 붙은 짧은 토막 — 건너편 토막을 밀어 늘린다
      const grow = (F, M, N, O) => {                     // F 고정점 · M 그 이웃 · N 다음 · O 그다음
        if (!fixed(F) || fixed(M) || !N || fixed(N)) return false;
        const sg = Math.sign(M[k] - F[k]) || 1;
        for (const L of [o.minJog, o.minJog + 4, o.minJog - 4, o.minJog + 8, o.minJog + 12]) {
          const v = o.snapK ? o.snapK(k, F[k] + sg * L, M) : F[k] + sg * L;
          if (Math.abs(v - F[k]) < o.minJog - 4) continue;
          const M2 = M.slice(), N2 = N.slice(); M2[k] = v; N2[k] = v;
          o.debug?.(`grow ${F} ${M}→${M2} ${N}→${N2} ${O}: ${ok(F, M2)} ${ok(M2, N2)} ${ok(N2, O)}`);
          if (ok(F, M2) && ok(M2, N2) && ok(N2, O)) { M[k] = v; N[k] = v; return true; }
        }
        return false;
      };
      if (grow(B, A, Z, Y) || grow(A, B, C, D)) { done = true; break; }
    }
    if (!done) break;
    clean();
  }
  return pts;
}

/**
 * 어긋난 격자 — 구역 네모 안에 가로 줄(세로 간격 `py`)과, 줄 사이마다 세로 골목(가로 간격 `px`, 한 줄 걸러 반 칸 어긋남)을 놓는다.
 * @param rect [x0, y0, x1, y1] 구역(전역 칸)
 * @param px, py 길 가운데에서 가운데까지의 간격(칸)
 * @param ok (ax, ay, bx, by) → 그 곧은 토막(동네 길 2칸 폭)을 놓을 수 있는가
 * @param minRun 이보다 짧게 끊긴 가로 줄은 버린다(칸)
 * @returns 토막 목록(tier 2 · 가운데 줄 없음) — 끝이 막힌 세로 골목은 없다
 */
export function staggeredGrid(rect, px, py, ok, minRun = 12) {
  const [x0, y0, x1, y1] = rect;
  const step = 2;                                        // 가로 줄을 훑는 간격(칸)
  const rows = [];                                       // { y, runs: [[xa, xb], …] }
  for (let y = Math.ceil(y0 / py) * py; y <= y1; y += py) {
    const runs = []; let s = null;
    for (let x = x0; x < x1; x += step) {
      const good = ok(x, y, Math.min(x1, x + step), y);
      if (good && s === null) s = x;
      if (!good && s !== null) { if (x - s >= minRun) runs.push([s, x]); s = null; }
    }
    if (s !== null && x1 - s >= minRun) runs.push([s, x1]);
    rows.push({ y, runs });
  }
  const covers = (row, x) => row.runs.some(([a, b]) => x >= a && x <= b);
  const segs = [];
  rows.forEach((r, k) => {
    for (const [a, b] of r.runs) segs.push({ ax: a, ay: r.y, bx: b, by: r.y, tier: 2, line: 0 });
    const next = rows[k + 1];
    if (!next) return;
    const off = k % 2 ? Math.round(px / 2) : 0;
    for (let x = Math.ceil((x0 - off) / px) * px + off; x <= x1; x += px) {
      if (x < x0 || !covers(r, x) || !covers(next, x)) continue;      // 두 끝이 가로 줄에 닿는 골목만(막다른 골목 없음)
      if (ok(x, r.y, x, next.y)) segs.push({ ax: x, ay: r.y, bx: x, by: next.y, tier: 2, line: 0 });
    }
  });
  return segs;
}

/**
 * 평면화 — ① 같은 줄에서 겹치는 토막을 합친다(등급은 높은 쪽 = 작은 수 · 가운데 줄은 있는 쪽) ② 가로 · 세로가 만나는 자리에서 가른다.
 * 마디마다 토막 끝이 있어야 교통 그래프가 그 자리에서 이어진다.
 */
export function planarize(segs) {
  const H = new Map(), V = new Map();                    // 줄(y 또는 x) → [{ lo, hi, tier, line }]
  for (const s of segs) {
    if (s.ax === s.bx && s.ay === s.by) continue;
    const horiz = s.ay === s.by;
    const m = horiz ? H : V, key = horiz ? s.ay : s.ax;
    const lo = horiz ? Math.min(s.ax, s.bx) : Math.min(s.ay, s.by), hi = horiz ? Math.max(s.ax, s.bx) : Math.max(s.ay, s.by);
    if (!m.has(key)) m.set(key, []);
    m.get(key).push({ lo, hi, tier: s.tier, line: s.line ? 1 : 0 });
  }
  // ① 줄마다 구간을 쪼개 합친다
  const merge = (list) => {
    const cuts = [...new Set(list.flatMap((s) => [s.lo, s.hi]))].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const lo = cuts[i], hi = cuts[i + 1];
      let tier = 9, line = 0;
      for (const s of list) if (s.lo <= lo && s.hi >= hi) { tier = Math.min(tier, s.tier); line = Math.max(line, s.line); }
      if (tier === 9) continue;
      const last = out[out.length - 1];
      if (last && last.hi === lo && last.tier === tier && last.line === line) last.hi = hi; else out.push({ lo, hi, tier, line });
    }
    return out;
  };
  for (const m of [H, V]) for (const [k, list] of m) m.set(k, merge(list));
  // ② 만나는 자리
  const cutH = new Map(), cutV = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  const vx = [...V.keys()].sort((a, b) => a - b);
  for (const [y, hl] of H) for (const h of hl) {
    for (const x of vx) {
      if (x < h.lo) continue; if (x > h.hi) break;
      for (const v of V.get(x)) if (v.lo <= y && v.hi >= y) { add(cutH, `${y}:${h.lo}`, x); add(cutV, `${x}:${v.lo}`, y); }
    }
  }
  const out = [];
  const emit = (m, cuts, horiz) => {
    for (const [k, list] of m) for (const s of list) {
      const pts = [s.lo, ...[...(cuts.get(`${k}:${s.lo}`) ?? [])].filter((c) => c > s.lo && c < s.hi).sort((a, b) => a - b), s.hi];
      for (let i = 0; i + 1 < pts.length; i++) {
        out.push(horiz ? { ax: pts[i], ay: k, bx: pts[i + 1], by: k, tier: s.tier, line: s.line } : { ax: k, ay: pts[i], bx: k, by: pts[i + 1], tier: s.tier, line: s.line });
      }
    }
  };
  emit(H, cutH, true); emit(V, cutV, false);
  return out;
}

/** 마디마다 닿은 토막 수(끝점 기준) */
export function degreeMap(segs) {
  const deg = new Map();
  for (const s of segs) for (const k of [`${s.ax},${s.ay}`, `${s.bx},${s.by}`]) deg.set(k, (deg.get(k) ?? 0) + 1);
  return deg;
}

/**
 * 점 (x, y)에서 (dx, dy) 쪽으로 곧게 가다 처음 만나는 토막까지의 거리(칸). 없으면 −1.
 * 가로지르는 토막(수직) 또는 같은 줄에 놓인 토막의 가까운 끝을 친다.
 */
export function rayHit(x, y, dx, dy, segs, max) {
  let best = -1;
  for (const s of segs) {
    const horiz = s.ay === s.by;
    let d = -1;
    if (dx !== 0) {
      if (!horiz) { if (Math.min(s.ay, s.by) <= y && Math.max(s.ay, s.by) >= y) d = (s.ax - x) * dx; }
      else if (s.ay === y) { const lo = Math.min(s.ax, s.bx), hi = Math.max(s.ax, s.bx); d = dx > 0 ? lo - x : x - hi; if (d < 0 && x >= lo && x <= hi) d = 0; }
    } else {
      if (horiz) { if (Math.min(s.ax, s.bx) <= x && Math.max(s.ax, s.bx) >= x) d = (s.ay - y) * dy; }
      else if (s.ax === x) { const lo = Math.min(s.ay, s.by), hi = Math.max(s.ay, s.by); d = dy > 0 ? lo - y : y - hi; if (d < 0 && y >= lo && y <= hi) d = 0; }
    }
    if (d >= 0 && d <= max && (best < 0 || d < best)) best = d;
  }
  return best;
}

/** 떠 있는 조각을 던다 — 다른 길과 이어지지 않은 채 총길이가 `minLen`칸에 못 미치는 묶음(`keep(seg)`가 참인 것은 둔다) */
export function dropFloating(segs, minLen, keep) {
  const id = new Map(); const parent = [];
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const node = (k) => { if (!id.has(k)) { id.set(k, parent.length); parent.push(parent.length); } return id.get(k); };
  for (const s of segs) { const a = node(`${s.ax},${s.ay}`), b = node(`${s.bx},${s.by}`); parent[find(a)] = find(b); }
  const len = new Map(), hold = new Set();
  for (const s of segs) { const r = find(node(`${s.ax},${s.ay}`)); len.set(r, (len.get(r) ?? 0) + Math.abs(s.bx - s.ax) + Math.abs(s.by - s.ay)); if (keep(s)) hold.add(r); }
  return segs.filter((s) => { const r = find(node(`${s.ax},${s.ay}`)); return hold.has(r) || len.get(r) >= minLen; });
}
