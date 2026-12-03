/**
 * @file PoissonDisk.ts
 * @description 푸아송 디스크 배치 — 브리드슨(Bridson 2007) 방식 · 자리마다 다른 최소 간격 (350차 · 사용자 지시 「나무 배치할 필드에 푸아송 디스크+브리드슨 방식으로」)
 *
 * 어떤 두 점도 서로의 최소 간격 r보다 가까이 서지 않으면서 빈자리 없이 고르게 채운다 — 격자 · 해시 산포처럼 줄이 서거나 뭉치지 않는다.
 *  1. 배경 격자(칸 = rMin / √2 — 칸마다 점 하나)로 이웃을 찾는다.
 *  2. 활성 목록에서 점 하나를 뽑아 둘레 고리 [r, 2r]에 후보 k개를 던진다 — 둘레의 어떤 점과도 max(r(후보), r(이웃)) 이상 떨어지면 받는다.
 *  3. 후보를 하나도 못 받으면 그 점은 활성 목록에서 뺀다. 목록이 비면 다음 씨앗(떨어진 숲 · 풀밭)에서 다시 시작한다.
 * 간격 r(x, y)는 자리마다 다를 수 있다(산 높이 · 숲 밀도). 결정적이다 — 같은 씨앗이면 같은 점(청크를 다시 실어도 같은 자리).
 * 순수 함수(브라우저 · Phaser 없음) — 게임(`SeamlessChunks` 산의 나무)과 계획기(`tools/town_plan/plan.mjs` 풀밭 나무)가 함께 쓴다.
 */

export interface PoissonDiskOptions {
  /** 범위(오른쪽 · 아래 끝은 제외) */
  x0: number; y0: number; x1: number; y1: number;
  /** 가장 작은 · 가장 큰 간격 — 격자 칸 · 이웃 찾는 범위 */
  rMin: number; rMax: number;
  /** 그 자리 최소 간격. 0 이하면 그 자리에는 놓지 않는다 */
  radius: (x: number, y: number) => number;
  /** 그 자리에 놓아도 되는가(길 · 건물 · 물 비키기) */
  valid?: (x: number, y: number) => boolean;
  /** 씨앗 후보(떨어진 땅마다 시작점) — 없으면 rMax 간격 격자 */
  seeds?: Iterable<readonly [number, number]>;
  seed: number;
  /** 점마다 던지는 후보 수(브리드슨 k — 기본 30) */
  k?: number;
}

function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 점 목록 [x, y, …](평평한 배열) */
export function poissonDisk(o: PoissonDiskOptions): number[] {
  const { x0, y0, x1, y1 } = o;
  const k = o.k ?? 30;
  const cell = o.rMin / Math.SQRT2;
  const gw = Math.max(1, Math.ceil((x1 - x0) / cell)), gh = Math.max(1, Math.ceil((y1 - y0) / cell));
  const grid = new Int32Array(gw * gh).fill(-1);
  const pts: number[] = [], rad: number[] = [];
  const rnd = mulberry32(o.seed >>> 0);
  const reach = Math.ceil(o.rMax / cell);
  const fits = (x: number, y: number, r: number): boolean => {
    if (x < x0 || y < y0 || x >= x1 || y >= y1 || r <= 0) return false;
    if (o.valid && !o.valid(x, y)) return false;
    const gx = Math.floor((x - x0) / cell), gy = Math.floor((y - y0) / cell);
    for (let yy = Math.max(0, gy - reach); yy <= Math.min(gh - 1, gy + reach); yy++) {
      for (let xx = Math.max(0, gx - reach); xx <= Math.min(gw - 1, gx + reach); xx++) {
        const j = grid[yy * gw + xx]!;
        if (j < 0) continue;
        const dx = pts[j * 2]! - x, dy = pts[j * 2 + 1]! - y, m = Math.max(r, rad[j]!);
        if (dx * dx + dy * dy < m * m) return false;
      }
    }
    return true;
  };
  const add = (x: number, y: number, r: number): number => {
    const i = rad.length;
    pts.push(x, y); rad.push(r);
    grid[Math.floor((y - y0) / cell) * gw + Math.floor((x - x0) / cell)] = i;
    return i;
  };
  const grow = (start: number): void => {
    const active = [start];
    while (active.length) {
      const ai = Math.floor(rnd() * active.length), i = active[ai]!;
      const px = pts[i * 2]!, py = pts[i * 2 + 1]!, pr = rad[i]!;
      let placed = false;
      for (let t = 0; t < k; t++) {
        const a = rnd() * Math.PI * 2, d = pr * (1 + rnd());
        const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
        const r = x >= x0 && y >= y0 && x < x1 && y < y1 ? o.radius(x, y) : 0;
        if (fits(x, y, r)) { active.push(add(x, y, r)); placed = true; break; }
      }
      if (!placed) { active[ai] = active[active.length - 1]!; active.pop(); }
    }
  };
  const trySeed = (x: number, y: number): void => {
    const r = o.radius(x, y);
    if (fits(x, y, r)) grow(add(x, y, r));
  };
  if (o.seeds) for (const [x, y] of o.seeds) trySeed(x, y);
  else for (let y = y0 + o.rMax / 2; y < y1; y += o.rMax) for (let x = x0 + o.rMax / 2; x < x1; x += o.rMax) trySeed(x, y);
  return pts;
}
