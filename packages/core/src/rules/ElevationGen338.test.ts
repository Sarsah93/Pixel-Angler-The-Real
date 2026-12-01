/**
 * @file ElevationGen338.test.ts
 * @description 338차 — 고도 층 자동 생성(산 단계 · 방파제 물가 −1 · 비탈길)과 비탈 걸음 규칙
 */
import { describe, expect, it } from 'vitest';
import { canStep, levelSeam, type LevelCell } from './Elevation.js';
import { computeAutoLevels } from './ElevationGen.js';

/** 문자 지도 → 입력. `,` 녹지 · `b` 방파제 물가 띠 · `~` 물 · `#` 건물 · `.` 평지 */
function fromMap(rowsIn: string[], seed = 7) {
  const rows = rowsIn.length, cols = rowsIn[0]!.length, n = cols * rows;
  const green = new Uint8Array(n), shelf = new Uint8Array(n), walkable = new Uint8Array(n);
  rowsIn.forEach((line, r) => [...line].forEach((ch, c) => {
    const i = r * cols + c;
    green[i] = ch === ',' ? 1 : 0;
    shelf[i] = ch === 'b' ? 1 : 0;
    walkable[i] = ch === '~' || ch === '#' ? 0 : 1;
  }));
  return { cols, rows, green, shelf, walkable, seed };
}

/** 가운데가 녹지인 정사각 지도(둘레 평지 `pad`칸) */
function hill(size: number, pad = 2): string[] {
  return Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) =>
    r < pad || c < pad || r >= size - pad || c >= size - pad ? '.' : ',').join(''));
}

/** 첫 걷는 칸에서 층 규칙(같은 층 · 비탈)으로 닿는 칸 */
function reachable(inp: ReturnType<typeof fromMap>, out: ReturnType<typeof computeAutoLevels>): Uint8Array {
  const { cols, rows, walkable } = inp;
  const seen = new Uint8Array(cols * rows);
  const cell = (i: number): LevelCell => ({ walkable: walkable[i] === 1, level: out.level[i]!, ramp: out.ramp[i] === 1 });
  const q: number[] = [];
  const first = walkable.indexOf(1);   // 걷는 칸은 층 없이 한 덩어리다 — 한 칸에서 번져 전부 닿아야 한다
  if (first >= 0) { seen[first] = 1; q.push(first); }
  while (q.length) {
    const i = q.pop()!;
    const c = i % cols, r = (i - c) / cols;
    for (const [dc, dr, e] of [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']] as const) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const j = nr * cols + nc;
      if (!seen[j] && canStep(cell(i), cell(j), e)) { seen[j] = 1; q.push(j); }
    }
  }
  return seen;
}

describe('338 비탈 걸음 규칙', () => {
  const flat = (level: number, ramp = false): LevelCell => ({ walkable: true, level, ramp });
  it('한 층 차이는 어느 한쪽이 비탈이면 넘는다', () => {
    expect(canStep(flat(0), flat(1), 'n')).toBe(false);
    expect(canStep(flat(0, true), flat(1), 'n')).toBe(true);
    expect(canStep(flat(0), flat(1, true), 'n')).toBe(true);
    expect(canStep(flat(-1, true), flat(0), 'e')).toBe(true);
  });
  it('두 층 차이는 비탈로도 못 넘는다', () => {
    expect(canStep(flat(0, true), flat(2, true), 'n')).toBe(false);
  });
  it('계단 칸에는 비탈이 통하지 않는다 — 옆벽은 막히고 높은 · 낮은 변만 열린다', () => {
    const stair: LevelCell = { walkable: true, level: 0, ramp: true, stair: { tx: 0, ty: 0, dir: 'n', from: 0, to: 1 } };
    // 북쪽으로 오르는 계단: 북쪽 변 = 1층 · 남쪽 변 = 0층 · 동 · 서 = 옆벽
    expect(canStep(stair, flat(1), 'n')).toBe(true);
    expect(canStep(stair, flat(0), 's')).toBe(true);
    expect(canStep(stair, flat(0, true), 'e')).toBe(false);       // 옆 칸이 비탈이어도 옆벽은 못 넘는다
    expect(canStep(stair, flat(0, true), 'n')).toBe(false);       // 높은 변(1층)에서 0층 비탈로도 못 간다
  });
  it('비탈이 잇는 변은 절벽이 아니라 비탈로 읽힌다', () => {
    expect(levelSeam(flat(0, true), flat(1), 'n')).toBe('ramp');
    expect(levelSeam(flat(0), flat(1), 'n')).toBe('cliff');
    expect(levelSeam(flat(1), flat(1), 'n')).toBe('none');
  });
});

describe('338 고도 층 자동 생성', () => {
  it('산은 가장자리 0층에서 안쪽으로 한 층씩 오른다', () => {
    const inp = fromMap(hill(44));
    const out = computeAutoLevels(inp);
    const at = (c: number, r: number): number => out.level[r * inp.cols + c]!;
    expect(at(0, 0)).toBe(0);            // 평지
    expect(at(3, 22)).toBe(0);           // 녹지 가장자리(첫 3칸)
    expect(at(5, 22)).toBe(1);           // 안쪽 첫 단
    expect(at(9, 22)).toBe(2);
    expect(at(22, 22)).toBeGreaterThanOrEqual(4);   // 봉우리
    // 이웃한 칸의 층 차이는 한 층을 넘지 않는다
    for (let r = 0; r < inp.rows; r++) for (let c = 0; c + 1 < inp.cols; c++) {
      expect(Math.abs(at(c, r) - at(c + 1, r))).toBeLessThanOrEqual(1);
    }
    expect(out.peaks).toBeGreaterThanOrEqual(1);
  });

  it('가장 높은 단은 상한에서 멈춘다', () => {
    const out = computeAutoLevels({ ...fromMap(hill(90)), maxLevel: 3 });
    expect(Math.max(...out.level)).toBe(3);
  });

  it('좁은 녹지(폭 6칸)는 평지로 남는다', () => {
    const rows = Array.from({ length: 12 }, (_, r) => (r >= 3 && r < 9 ? '....,,,,,,,,,,,,,,,,....' : '........................'));
    const out = computeAutoLevels(fromMap(rows));
    expect(out.cells).toBe(0);
  });

  it('방파제 물가 띠는 −1층이고 디딤단으로 0층과 이어진다', () => {
    const rows = [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~bbbbbbbbbbbbbbbbbbbbbbbbbbbb~',
      '~............................~',
      '~bbbbbbbbbbbbbbbbbbbbbbbbbbbb~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ];
    const inp = fromMap(rows);
    const out = computeAutoLevels(inp);
    expect(out.level[1 * inp.cols + 5]).toBe(-1);
    expect(out.level[2 * inp.cols + 5]).toBe(0);
    const seen = reachable(inp, out);
    for (let i = 0; i < seen.length; i++) if (inp.walkable[i]) expect(seen[i]).toBe(1);
    // 띠 전체가 비탈은 아니다 — 디딤단은 드문드문
    const ramps = out.ramp.reduce((a, v) => a + v, 0);
    expect(ramps).toBeGreaterThanOrEqual(2);
    expect(ramps).toBeLessThan(20);
  });

  it('물가 띠 사이에 낀 좁은 상판(대각으로만 이어진 칸)도 걸어서 닿는다', () => {
    const rows = [
      '~~~~~~~~~~~~',
      '~.bbbbbbbb~~',
      '~bb.bbbbbb~~',
      '~bbbb.bbbb~~',
      '~bbbbbb.bb~~',
      '~bbbbbbbb.~~',
      '~~~~~~~~~~~~',
    ];
    const inp = fromMap(rows);
    const out = computeAutoLevels(inp);
    const seen = reachable(inp, out);
    // 층 규칙 없이 한 덩어리였으니 한 칸에서 전부 닿아야 한다 — 0층 칸 다섯이 서로 이어지는지 본다
    const zero: number[] = [];
    out.level.forEach((l, i) => { if (l === 0 && inp.walkable[i]) zero.push(i); });
    expect(zero.length).toBe(5);
    for (const i of zero) expect(seen[i]).toBe(1);
    for (let i = 0; i < seen.length; i++) if (inp.walkable[i]) expect(seen[i]).toBe(1);
    expect(out.repaired).toBeGreaterThanOrEqual(1);   // 구역 비탈만으로는 다섯 칸이 다 이어지지 않는다 — 보정이 뚫는다
  });

  it('무작위 지형 40판 — 층 없이 이어지던 걷는 칸은 층 규칙으로도 전부 이어진다', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = seed * 2654435761 >>> 0;
      const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
      const size = 36 + Math.floor(rnd() * 20);
      // 덩어리 몇 개(녹지 · 물 · 건물 · 물가 띠)를 겹쳐 찍는다
      const g: string[][] = Array.from({ length: size }, () => new Array<string>(size).fill('.'));
      const blob = (ch: string, count: number, rMin: number, rMax: number): void => {
        for (let k = 0; k < count; k++) {
          const cx = rnd() * size, cy = rnd() * size, rr = rMin + rnd() * (rMax - rMin);
          for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (Math.hypot(c - cx, r - cy) < rr) g[r]![c] = ch;
        }
      };
      blob(',', 4, 6, 16); blob('~', 2, 3, 7); blob('#', 5, 1, 3); blob('b', 3, 1, 4); blob(',', 2, 3, 8);
      const inp = fromMap(g.map((row) => row.join('')), seed);
      const out = computeAutoLevels(inp);
      // 층 없이 이어진 덩어리마다 — 층 규칙으로 번져도 같은 칸 수가 닿아야 한다
      const { cols, rows, walkable } = inp;
      const flood = (start: number, rule: boolean, seen: Uint8Array): number => {
        const cell = (i: number): LevelCell => ({ walkable: walkable[i] === 1, level: out.level[i]!, ramp: out.ramp[i] === 1 });
        const q = [start]; seen[start] = 1; let count = 1;
        while (q.length) {
          const i = q.pop()!; const c = i % cols, r = (i - c) / cols;
          for (const [dc, dr, e] of [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']] as const) {
            const nc = c + dc, nr = r + dr;
            if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
            const j = nr * cols + nc;
            if (seen[j] || !walkable[j]) continue;
            if (rule && !canStep(cell(i), cell(j), e)) continue;
            seen[j] = 1; q.push(j); count++;
          }
        }
        return count;
      };
      const plain = new Uint8Array(cols * rows);
      for (let i = 0; i < plain.length; i++) {
        if (plain[i] || !walkable[i]) continue;
        const want = flood(i, false, plain);
        const got = flood(i, true, new Uint8Array(cols * rows));
        expect(got, `씨앗 ${seed} · 시작 칸 ${i}`).toBe(want);
      }
    }
  });

  it('지도 끝에 닿은 녹지 · 통짜 녹지 — 터지지 않고, 가장자리가 없는 통짜 녹지는 평지다', () => {
    const edge = computeAutoLevels(fromMap(Array.from({ length: 30 }, (_, r) => (r < 15 ? ',' : '.').repeat(30))));
    expect(edge.level[0]).toBeGreaterThanOrEqual(1);              // 지도 밖은 녹지로 본다 — 끝에서 산이 꺼지지 않는다
    expect(edge.level[29 * 30]).toBe(0);
    const all = computeAutoLevels(fromMap(Array.from({ length: 20 }, () => ','.repeat(20))));
    expect(all.cells).toBe(0);
  });

  it('물가 띠 칸이 녹지와 겹쳐도 닿지 않는 칸이 생기지 않는다', () => {
    const inp = fromMap(hill(40));
    inp.shelf[20 * 40 + 20] = 1;                                   // 산 한가운데 띠 한 칸
    const out = computeAutoLevels(inp);
    const seen = reachable(inp, out);
    for (let i = 0; i < seen.length; i++) if (inp.walkable[i]) expect(seen[i]).toBe(1);
  });

  it('층 칸 수는 0층이 아닌 칸만 센다', () => {
    const out = computeAutoLevels(fromMap(hill(44)));
    expect(out.cells).toBe(out.level.reduce((a, v) => a + (v !== 0 ? 1 : 0), 0));
  });

  it('모든 단은 0층에서 걸어서 닿는다(봉우리 둘 · 건물이 낀 산)', () => {
    const rows = hill(60).map((line, r) => [...line].map((ch, c) =>
      (c === 30 && r > 6 && r < 54 && r !== 30) ? '#' : (r === 31 && c > 20 && c < 40 ? '.' : ch)).join(''));
    const inp = fromMap(rows, 99);
    const out = computeAutoLevels(inp);
    expect(out.cells).toBeGreaterThan(200);
    const seen = reachable(inp, out);
    let lost = 0;
    for (let i = 0; i < seen.length; i++) if (inp.walkable[i] && !seen[i]) lost++;
    expect(lost).toBe(0);
  });

  it('오솔길은 봉우리에서 산 밖까지 이어지고 층을 한 칸씩 내려간다', () => {
    const inp = fromMap(hill(44));
    const out = computeAutoLevels(inp);
    const cells: number[] = [];
    out.trail.forEach((v, i) => { if (v) cells.push(i); });
    expect(cells.length).toBeGreaterThan(10);
    const levels = new Set(cells.map((i) => out.level[i]!));
    for (let l = 0; l <= Math.max(...levels); l++) expect(levels.has(l)).toBe(true);
    expect(cells.some((i) => inp.green[i] === 0)).toBe(true);   // 산 밖에 닿는다
  });

  it('같은 입력 · 씨앗이면 같은 결과다', () => {
    const a = computeAutoLevels(fromMap(hill(50), 3)), b = computeAutoLevels(fromMap(hill(50), 3));
    expect([...a.ramp]).toEqual([...b.ramp]);
    expect([...a.level]).toEqual([...b.level]);
  });
});
