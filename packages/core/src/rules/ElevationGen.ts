/**
 * @file ElevationGen.ts
 * @description 고도 층 자동 생성 — 338차 (브랜치 `claude/map-scale-337`)
 *
 * ## 사용자 규칙 (2026-12-01)
 *
 * 「고도 표현은 평지(0, Floor), 계단(위 +1/ 아래 -1 칸), 방파제에 물이 걸쳐진 부분은 -1칸 floor,
 *  바다는 기본적으로 접근 불가, 산으로 된 지형 부분(녹색 등)에서는 +1칸씩 고도가 높은 봉우리 쪽으로 갈 수록
 *  칸 수를 점점 올려서 하되, 올라가는 길 또한 계단이 아니어도 다른 방법으로 오르고 내릴 수 있도록」
 *
 * ## 모델
 *
 * - **평지 = 0층.** 손으로 지정한 층(`RegionPatch.levels` · 계단)은 그대로 우선한다 — 부르는 쪽이 이 결과 위에 덮는다.
 * - **산(녹지) = 가장자리에서 안으로 들어갈수록 +1층.** 실측 고도(DEM)가 저장소에 없어, 녹지 안쪽 거리
 *   (챔퍼 5 · 7)로 단을 올린다 — 가장자리 `first`칸은 0층, 그 안쪽은 `step`칸마다 한 층. 가장 깊은 곳이 봉우리다.
 * - **방파제 물가 = −1층.** 부르는 쪽이 준 띠(`shelf` — 사석 · 테트라포드 피복)를 한 층 낮춘다.
 * - **오르내리는 길 = 비탈(`ramp`).** 계단이 아니어도 한 층 차이를 걸어 넘는 칸이다(core `canStep`).
 *   ① 봉우리마다 가장 가파른 내리막을 따라 산 밖까지 **오솔길**을 낸다(`trail` — 그림 · 나무 비우기용)
 *   ② 등고선을 따라 `rampEvery`칸 구역마다 하나씩 비탈을 더 낸다 ③ 방파제 띠는 `shelfRampEvery`칸마다 디딤단
 *   ④ 그래도 닿지 않는 단이 남으면 닿는 이웃 쪽으로 비탈을 하나 뚫는다(모든 단이 0층과 이어진다).
 *
 * 순수 계산 — 같은 입력 · 씨앗이면 같은 결과다(여럿이 하기에서 두 사람의 지형이 같다).
 */

export interface AutoLevelInput {
  cols: number;
  rows: number;
  /** 산(녹지) 칸 = 1. 손 지정 층 둘레 · 섬 사진 타일은 부르는 쪽이 0으로 뺀다 */
  green: Uint8Array;
  /** 방파제 물가 띠(−1층) = 1 */
  shelf: Uint8Array;
  /** 걸을 수 있는 칸 = 1(물 · 건물 = 0) — 비탈 · 닿는지 판정 */
  walkable: Uint8Array;
  seed: number;
  /** 가장자리에서 첫 단까지(칸) — 기본 3 */
  first?: number;
  /** 한 단의 폭(칸) — 기본 4 */
  step?: number;
  /** 가장 높은 단 — 기본 6 */
  maxLevel?: number;
  /** 등고선 비탈 간격(칸) — 기본 18 */
  rampEvery?: number;
  /** 방파제 디딤단 간격(칸) — 기본 9 */
  shelfRampEvery?: number;
}

export interface AutoLevels {
  /** 칸마다 층(−1 ~ maxLevel) */
  level: Int8Array;
  /** 비탈 칸 = 1 */
  ramp: Uint8Array;
  /** 오솔길 칸 = 1(봉우리에서 산 밖까지 — 비탈을 포함한다) */
  trail: Uint8Array;
  /** 봉우리 수(오솔길 수) */
  peaks: number;
  /** 층이 0이 아닌 칸 수 */
  cells: number;
  /** 닿지 않아 뚫은 비탈 수 */
  repaired: number;
}

function hash2(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 녹지 안쪽 거리(챔퍼 5 · 7 — 단위 1/5칸). 맵 밖은 녹지로 본다(지도 끝에서 산이 꺼지지 않게) */
function insideDistance(green: Uint8Array, cols: number, rows: number): Int32Array {
  const INF = 0x3fffffff;
  const d = new Int32Array(cols * rows);
  for (let i = 0; i < d.length; i++) d[i] = green[i] ? INF : 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let v = d[i]!;
      if (v === 0) continue;
      if (c > 0) v = Math.min(v, d[i - 1]! + 5);
      if (r > 0) {
        v = Math.min(v, d[i - cols]! + 5);
        if (c > 0) v = Math.min(v, d[i - cols - 1]! + 7);
        if (c + 1 < cols) v = Math.min(v, d[i - cols + 1]! + 7);
      }
      d[i] = v;
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      let v = d[i]!;
      if (v === 0) continue;
      if (c + 1 < cols) v = Math.min(v, d[i + 1]! + 5);
      if (r + 1 < rows) {
        v = Math.min(v, d[i + cols]! + 5);
        if (c + 1 < cols) v = Math.min(v, d[i + cols + 1]! + 7);
        if (c > 0) v = Math.min(v, d[i + cols - 1]! + 7);
      }
      d[i] = v;
    }
  }
  return d;
}

export function computeAutoLevels(input: AutoLevelInput): AutoLevels {
  const { cols, rows, green, shelf, walkable, seed } = input;
  const first = Math.max(1, input.first ?? 3), step = Math.max(1, input.step ?? 4);
  const maxLevel = Math.max(1, Math.min(100, input.maxLevel ?? 6));
  const rampEvery = Math.max(4, input.rampEvery ?? 18), shelfEvery = Math.max(3, input.shelfRampEvery ?? 9);
  const n = cols * rows;
  const level = new Int8Array(n), ramp = new Uint8Array(n), trail = new Uint8Array(n);
  // 물가 띠는 녹지로 보지 않는다 — 띠 칸이 녹지와 겹치면 −1층 옆에 2층 이상이 붙어 비탈로도 못 잇는다
  let hill = green;
  for (let i = 0; i < n; i++) {
    if (shelf[i] && green[i]) { if (hill === green) hill = green.slice(); hill[i] = 0; }
  }
  const d = insideDistance(hill, cols, rows);
  const INF = 0x3fffffff;
  let cells = 0;
  for (let i = 0; i < n; i++) {
    if (shelf[i]) { level[i] = -1; cells++; continue; }
    const v = d[i]!;
    if (v === 0 || v >= INF) continue;   // 녹지 밖 · 물에 닿지 않는 통짜 녹지(가장자리가 없다)
    if (v <= first * 5) continue;         // 가장자리 `first`칸은 평지
    // 대각으로 잰 거리(17 · 19 …)는 (first + 1) × 5에 못 미친다 — 그래도 가장자리 띠를 벗어났으니 1층이다
    level[i] = Math.min(maxLevel, 1 + Math.max(0, Math.floor((v - (first + 1) * 5) / (step * 5))));
    cells++;
  }
  const NB: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  // ① 봉우리 → 가장 가파른 내리막 오솔길. 봉우리 = 같은 층 덩어리 가운데 더 높은 이웃이 없는 것
  const seen = new Uint8Array(n);
  let peaks = 0;
  const stack: number[] = [];
  for (let s0 = 0; s0 < n; s0++) {
    if (seen[s0] || level[s0]! < 1) continue;
    const L = level[s0]!;
    let top = true, best = s0, bestD = d[s0]!;
    stack.length = 0; stack.push(s0); seen[s0] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const c = i % cols, r = (i - c) / cols;
      const di = d[i]!;
      if (di > bestD || (di === bestD && hash2(seed ^ 0x9e1, c, r) < hash2(seed ^ 0x9e1, best % cols, Math.floor(best / cols)))) { best = i; bestD = di; }
      for (const [dc, dr] of NB) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const j = nr * cols + nc;
        if (level[j]! > L) top = false;
        if (level[j] === L && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (!top) continue;
    peaks++;
    // 내리막 — 거리(d)가 가장 작은 이웃으로. 걸을 수 없는 칸은 피한다. 녹지 밖(d = 0)에 닿으면 끝
    let i = best, guard = cols + rows;
    while (guard-- > 0) {
      trail[i] = 1;
      if (d[i] === 0) break;
      const c = i % cols, r = (i - c) / cols;
      let next = -1, nd = d[i]!;
      for (const [dc, dr] of NB) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const j = nr * cols + nc;
        if (!walkable[j] || level[j]! < 0) continue;
        const dj = d[j]!;
        if (dj < nd) { next = j; nd = dj; }
      }
      if (next < 0) break;
      if (level[next]! < level[i]!) ramp[next] = 1;   // 낮은 쪽 칸이 비탈
      i = next;
    }
  }

  // ② 등고선 비탈 — 구역(rampEvery칸) · 층마다 하나 ③ 방파제 디딤단 — 구역(shelfEvery칸)마다 하나
  //    후보 = 낮은 쪽 칸(이웃에 한 층 높은 걷는 칸이 있다). 구역 안에서 해시가 가장 작은 칸이 뽑힌다
  const pick = new Map<number, { i: number; h: number }>();
  const bCols = Math.ceil(cols / 3) + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!walkable[i]) continue;
      const L = level[i]!;
      let up = false;
      for (const [dc, dr] of NB) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const j = nr * cols + nc;
        if (walkable[j] && level[j] === L + 1) { up = true; break; }
      }
      if (!up) continue;
      const every = L < 0 ? shelfEvery : rampEvery;
      const key = (Math.floor(r / every) * bCols + Math.floor(c / every)) * 128 + (L + 2);   // 층 −1 ~ 100이 겹치지 않는다
      const h = hash2(seed ^ 0x51ab, c, r);
      const cur = pick.get(key);
      if (!cur || h < cur.h) pick.set(key, { i, h });
    }
  }
  for (const { i } of pick.values()) ramp[i] = 1;

  // ④ 닿는지 확인 — 층 규칙 없이 걸어서 이어지던 칸은 층 규칙으로도 전부 이어져야 한다.
  //    한 덩어리(층 없이 이어진 걷는 칸)마다 층 규칙으로 번져 나가다가, 층 때문에 막힌 변을 모아 두고
  //    번질 곳이 떨어지면 그 변 하나에 비탈을 뚫어 다시 번진다. 좁은 방파제 상판이 물가 띠에 갇히는 경우까지 풀린다.
  let repaired = 0;
  if (cells > 0) {
    const reach = new Uint8Array(n);
    const ok = (a: number, b: number): boolean => {
      const la = level[a]!, lb = level[b]!;
      return la === lb || (Math.abs(la - lb) === 1 && (ramp[a] === 1 || ramp[b] === 1));
    };
    const queue: number[] = [];
    const blocked: number[] = [];   // (from, to) 짝을 이어 담는다
    for (let s0 = 0; s0 < n; s0++) {
      if (reach[s0] || !walkable[s0]) continue;
      reach[s0] = 1; queue.push(s0);
      let head = 0;
      for (;;) {
        while (queue.length) {
          const i = queue.pop()!;
          const c = i % cols, r = (i - c) / cols;
          for (const [dc, dr] of NB) {
            const nc = c + dc, nr = r + dr;
            if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
            const j = nr * cols + nc;
            if (reach[j] || !walkable[j]) continue;
            if (ok(i, j)) { reach[j] = 1; queue.push(j); } else blocked.push(i, j);
          }
        }
        // 막힌 변 가운데 아직 닿지 않은 칸으로 가는 것 하나를 뚫는다(한 층 차이만)
        let opened = false;
        while (head < blocked.length) {
          const i = blocked[head]!, j = blocked[head + 1]!;
          head += 2;
          if (reach[j]) continue;
          if (Math.abs(level[i]! - level[j]!) !== 1) continue;
          ramp[level[i]! < level[j]! ? i : j] = 1;   // 낮은 쪽 칸
          reach[j] = 1; queue.push(j); repaired++; opened = true;
          break;
        }
        if (!opened) break;
      }
      blocked.length = 0;
    }
  }
  return { level, ramp, trail, peaks, cells, repaired };
}
