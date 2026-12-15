/**
 * @file GridPath.ts
 * @description 385 — 걷기 칸 격자의 길 찾기(A*). 할 일 · 핀 안내가 「다음에 꺾는 곳」을 가리키고 발밑 길을 그리게 한다.
 *   사용자 리포트 「가리키는 방향에 장애물 혹은 바다가 있을 경우에도 그대로 방향을 지시 … 우회해서 돌아가야 한다는 사실을 인지하기 어려움」.
 *
 * - 8방향 · 모서리 넘기 금지(두 옆 칸이 모두 걸을 수 있어야 대각선) · 거리 = 옥타일.
 * - 큰 지역(100만 칸 넘음)도 다루도록 배열을 한 번 만들어 다시 쓴다(세대 표시로 지우지 않는다).
 * - `maxExpand`를 넘기면 멈추고 null — 부르는 쪽이 일직선 안내로 돌아간다(닿을 수 없는 섬 · 아주 먼 곳).
 */

export interface GridPathOptions {
  /** 펼칠 칸 수 상한(기본 60,000) */
  maxExpand?: number;
}

export interface GridPathResult {
  /** 지나는 칸(시작 → 끝, [c, r]) */
  cells: [number, number][];
  /** 길이(칸 — 대각선은 √2) */
  length: number;
  /** 펼친 칸 수(측정용) */
  expanded: number;
}

const SQ2 = Math.SQRT2;
const DIRS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];

/** 격자 하나에 붙어 배열을 다시 쓰는 길 찾기 */
export class GridPathfinder {
  private g = new Float32Array(0);
  private parent = new Int32Array(0);
  private seen = new Uint32Array(0);
  private closed = new Uint32Array(0);
  private gen = 0;
  private heap: number[] = [];
  private fOf = new Float32Array(0);

  constructor(private readonly cols: number, private readonly rows: number, private readonly passable: (c: number, r: number) => boolean) {
    const n = cols * rows;
    this.g = new Float32Array(n); this.parent = new Int32Array(n); this.seen = new Uint32Array(n); this.closed = new Uint32Array(n); this.fOf = new Float32Array(n);
  }

  /** 시작 칸 → 끝 칸. 끝이 막힌 칸이면 둘레 `snap`칸 안의 가장 가까운 걸을 수 있는 칸으로 */
  find(sc: number, sr: number, gc: number, gr: number, opts: GridPathOptions = {}): GridPathResult | null {
    const { cols, rows, passable } = this;
    if (!this.inside(sc, sr) || !this.inside(gc, gr)) return null;
    const goal = this.snap(gc, gr, 4);
    if (!goal) return null;
    [gc, gr] = goal;
    const maxExpand = opts.maxExpand ?? 60000;
    this.gen = (this.gen + 1) >>> 0;
    if (this.gen === 0) { this.seen.fill(0); this.closed.fill(0); this.gen = 1; }
    const gen = this.gen, heap = this.heap;
    heap.length = 0;
    const h = (c: number, r: number): number => { const dx = Math.abs(c - gc), dy = Math.abs(r - gr); return Math.max(dx, dy) + (SQ2 - 1) * Math.min(dx, dy); };
    const start = sr * cols + sc, goalI = gr * cols + gc;
    this.g[start] = 0; this.parent[start] = -1; this.seen[start] = gen; this.fOf[start] = h(sc, sr);
    this.push(start);
    let expanded = 0;
    while (heap.length) {
      const cur = this.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (cur === goalI) return { cells: this.trace(goalI), length: this.g[goalI], expanded };
      if (++expanded > maxExpand) return null;
      const c = cur % cols, r = (cur - c) / cols;
      for (const [dx, dy, cost] of DIRS) {
        const nc = c + dx, nr = r + dy;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || !passable(nc, nr)) continue;
        if (dx && dy && (!passable(c + dx, r) || !passable(c, r + dy))) continue;   // 모서리 넘기 금지
        const ni = nr * cols + nc;
        if (this.closed[ni] === gen) continue;
        const ng = this.g[cur] + cost;
        if (this.seen[ni] === gen && ng >= this.g[ni]) continue;
        this.seen[ni] = gen; this.g[ni] = ng; this.parent[ni] = cur; this.fOf[ni] = ng + h(nc, nr);
        this.push(ni);
      }
    }
    return null;
  }

  private inside(c: number, r: number): boolean { return c >= 0 && r >= 0 && c < this.cols && r < this.rows; }

  /** 막힌 칸이면 둘레 `rad`칸 안의 가장 가까운 걸을 수 있는 칸 */
  private snap(c: number, r: number, rad: number): [number, number] | null {
    if (this.passable(c, r)) return [c, r];
    let best: [number, number] | null = null, bd = Infinity;
    for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
      const nc = c + dc, nr = r + dr;
      if (!this.inside(nc, nr) || !this.passable(nc, nr)) continue;
      const d = dc * dc + dr * dr;
      if (d < bd) { bd = d; best = [nc, nr]; }
    }
    return best;
  }

  private trace(i: number): [number, number][] {
    const out: [number, number][] = [];
    for (let k = i; k >= 0; k = this.parent[k]) out.push([k % this.cols, Math.floor(k / this.cols)]);
    return out.reverse();
  }

  // ── 이진 힙(f 작은 것부터) ──
  private push(i: number): void {
    const a = this.heap, f = this.fOf;
    a.push(i);
    let k = a.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (f[a[p]] <= f[i]) break; a[k] = a[p]; k = p; }
    a[k] = i;
  }
  private pop(): number {
    const a = this.heap, f = this.fOf, top = a[0], last = a.pop()!;
    if (a.length) {
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, rr = l + 1;
        let m = l;
        if (l >= a.length) break;
        if (rr < a.length && f[a[rr]] < f[a[l]]) m = rr;
        if (f[a[m]] >= f[last]) break;
        a[k] = a[m]; k = m;
      }
      a[k] = last;
    }
    return top;
  }
}

/**
 * 길을 모퉁이 점으로 줄인다 — 앞 점에서 곧게 보이는(그 사이 칸이 모두 걸을 수 있는) 가장 먼 점까지 건너뛴다.
 * 안내 화살표는 이 점들 가운데 「다음 모퉁이」를 가리킨다.
 */
export function simplifyGridPath(cells: readonly [number, number][], passable: (c: number, r: number) => boolean): [number, number][] {
  if (cells.length <= 2) return cells.slice();
  const out: [number, number][] = [cells[0]];
  let i = 0;
  while (i < cells.length - 1) {
    let j = cells.length - 1;
    while (j > i + 1 && !lineClear(cells[i], cells[j], passable)) j--;
    out.push(cells[j]);
    i = j;
  }
  return out;
}

/** 두 칸 사이 직선이 걸을 수 있는 칸만 지나는가(슈퍼커버 — 모서리 스침도 본다) */
function lineClear(a: readonly [number, number], b: readonly [number, number], passable: (c: number, r: number) => boolean): boolean {
  const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
  if (n === 0) return true;
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = a[0] + dx * t + 0.5, y = a[1] + dy * t + 0.5;
    if (!passable(Math.floor(x), Math.floor(y))) return false;
    // 칸 경계를 비스듬히 지날 때 양옆 칸도 본다
    if (!passable(Math.floor(x + 0.25), Math.floor(y + 0.25)) || !passable(Math.floor(x - 0.25), Math.floor(y - 0.25))) return false;
  }
  return true;
}
