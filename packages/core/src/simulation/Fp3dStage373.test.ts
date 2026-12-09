/**
 * @file Fp3dStage373.test.ts
 * @description 373 3D 1인칭 무대 — 선 자리 둘레 자르기 · 같은 자리는 같은 무대 · 지역 해 자리 · 수온 · 산
 */
import { describe, expect, it } from 'vitest';
import { buildFp3dStage, fp3dBearing, FP3D_REGION_GEO } from './Fp3dStage.js';

const terrain = Array.from({ length: 50 }, (_, y) => (y < 25 ? '.'.repeat(60) : '~'.repeat(60)));
const design = {
  terrain, tileMeters: 5,
  buildings: [{ x: 10, y: 10, w: 3, d: 2, floors: 2, kind: 'cafe', seed: 12345 }, { x: 0, y: 0, w: 2, d: 2, floors: 1, kind: 'unknown', seed: 7 }],
  propIds: ['lamp', 'sign', 'boat'],
  propList: [0, 1500, 1500, 1, 1600, 1600, 2, 3000, 3000],
};

describe('373 buildFp3dStage', () => {
  it('선 자리를 원점(spots[0])으로 둘레만 자른다', () => {
    const s = buildFp3dStage({ region: 'sokcho_v2', design, lights: [{ tx: 30, ty: 30, colour: 'red', kind: 'major' }, { tx: 59, ty: 49 }], standX: 30.5, standY: 24.5, facing: 180, radius: 20 });
    expect([s.x0, s.y0, s.W, s.H]).toEqual([10, 4, 40, 40]);
    expect(s.rows.length).toBe(40);
    expect(s.rows[0]!.length).toBe(40);
    expect(s.spots[0]).toMatchObject({ id: 'stand', x: 20.5, y: 20.5, facing: 180 });
    expect(s.lights).toHaveLength(1);
    expect(s.lights[0]).toMatchObject({ x: 20, y: 26, colour: 'red' });
    // 표에 없는 소품(sign)은 뺀다 · 칸 좌표는 자른 기준
    expect(s.props).toEqual([[0, 5, 11], [7, 20, 26]]);
    expect(s.buildings[0]).toEqual([0, 6, 3, 2, 2, 4, 12345 % 9973, 0]);
    expect(s.tileM).toBe(5);
  });

  it('같은 자리는 같은 무대 — 난수 없음', () => {
    const a = buildFp3dStage({ region: 'busan_gamcheon', design, standX: 22, standY: 24, facing: 170 });
    const b = buildFp3dStage({ region: 'busan_gamcheon', design, standX: 22, standY: 24, facing: 170 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('지역마다 위도 · 경도 · 수온 · 먼 산', () => {
    const sk = buildFp3dStage({ region: 'sokcho_v2', design, standX: 5, standY: 5, facing: 90 });
    expect(sk.geo.lat).toBeCloseTo(38.2, 1);
    expect(sk.mountains).toBe('seorak');
    expect(sk.sst).toHaveLength(13);
    expect(sk.sst[8]).toBe(23);
    const jj = buildFp3dStage({ region: 'jeju_city', design, standX: 5, standY: 5, facing: -90 });
    expect(jj.sst[1]!).toBeGreaterThan(sk.sst[1]!);
    expect(jj.spots[0]!.facing).toBe(270);
    expect(buildFp3dStage({ region: 'dokdo', design, standX: 5, standY: 5, facing: 0 }).mountains).toBe('none');
    expect(Object.keys(FP3D_REGION_GEO)).toHaveLength(16);
  });

  it('방위 — 북 0° · 동 90° · 남 180°(칸 y는 남쪽으로)', () => {
    expect(fp3dBearing(0, 0, 0, -1)).toBeCloseTo(0);
    expect(fp3dBearing(0, 0, 1, 0)).toBeCloseTo(90);
    expect(fp3dBearing(0, 0, 0, 1)).toBeCloseTo(180);
  });
});
