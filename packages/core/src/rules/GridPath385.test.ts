import { describe, it, expect } from 'vitest';
import { GridPathfinder, simplifyGridPath } from './GridPath.js';

/** 지도 글자 — '#' = 막힘 */
const grid = (rows: string[]) => ({ cols: rows[0].length, rows: rows.length, pass: (c: number, r: number) => rows[r]?.[c] !== '#' && rows[r]?.[c] !== undefined });

describe('385 GridPathfinder', () => {
  it('막힌 벽은 돌아간다(일직선이 아니라)', () => {
    const g = grid([
      '..........',
      '.#######..',
      '.......#..',
      '.......#..',
      '..........',
    ]);
    const pf = new GridPathfinder(g.cols, g.rows, g.pass);
    const res = pf.find(0, 2, 9, 2)!;
    expect(res).not.toBeNull();
    expect(res.cells[0]).toEqual([0, 2]);
    expect(res.cells[res.cells.length - 1]).toEqual([9, 2]);
    expect(res.cells.every(([c, r]) => g.pass(c, r))).toBe(true);
    const corners = simplifyGridPath(res.cells, g.pass);
    expect(corners.length).toBeGreaterThan(2);   // 벽 끝에서 꺾는다
  });
  it('닿을 수 없으면 null', () => {
    const g = grid(['..#..', '..#..', '..#..']);
    const pf = new GridPathfinder(g.cols, g.rows, g.pass);
    expect(pf.find(0, 0, 4, 0)).toBeNull();
  });
  it('막힌 목표는 가까운 걸을 칸으로 붙인다', () => {
    const g = grid(['.....', '..#..', '.....']);
    const pf = new GridPathfinder(g.cols, g.rows, g.pass);
    const res = pf.find(0, 0, 2, 1)!;
    expect(res).not.toBeNull();
    expect(g.pass(...res.cells[res.cells.length - 1])).toBe(true);
  });
  it('트인 곳은 모퉁이 없이 두 점', () => {
    const g = grid(['......', '......', '......']);
    const pf = new GridPathfinder(g.cols, g.rows, g.pass);
    const res = pf.find(0, 0, 5, 2)!;
    expect(simplifyGridPath(res.cells, g.pass).length).toBe(2);
  });
});
