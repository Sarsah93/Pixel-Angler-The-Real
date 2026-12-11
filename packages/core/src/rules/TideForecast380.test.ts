/**
 * @file TideForecast380.test.ts
 * @description 380차 — 조석 예보 풀기 · 극치 사이 물높이 · 드러나는 칸 수 지킴 시험.
 */
import { describe, it, expect } from 'vitest';
import {
  parseTideHighLowJson, parseKstStamp, tideLevelAt, intertidalSteps, tideExposureSteps, kstDateKey, KHOA_TIDE_STATIONS, fallbackTideLevel,
} from './TideForecast.js';
import { SEAMLESS_REGIONS, SEAMLESS_AREA_REGIONS } from '../types/RegionMap.js';

const SAMPLE = {
  response: {
    header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' },
    body: {
      items: {
        item: [
          { obsvtrNm: '인천', predcDt: '2026-12-10 03:00', predcTdlvVl: 820, extrSe: 1 },
          { obsvtrNm: '인천', predcDt: '2026-12-10 09:10', predcTdlvVl: 60, extrSe: 2 },
          { obsvtrNm: '인천', predcDt: '2026-12-10 15:20', predcTdlvVl: 790, extrSe: 3 },
          { obsvtrNm: '인천', predcDt: '2026-12-10 21:30', predcTdlvVl: 90, extrSe: 4 },
        ],
      },
      numOfRows: 10, pageNo: 1, totalCount: 4, type: 'json',
    },
  },
};

describe('380 — 조석 예보', () => {
  it('한국 시각 예측일시를 읽는다', () => {
    expect(new Date(parseKstStamp('2026-12-10 09:10')).toISOString()).toBe('2026-12-10T00:10:00.000Z');
    expect(Number.isNaN(parseKstStamp('엉뚱'))).toBe(true);
    expect(kstDateKey(Date.UTC(2026, 11, 9, 16, 0))).toBe('20261210');   // 한국은 이미 10일
  });
  it('응답을 극치로 푼다 — 고조 · 저조 · 정렬 · 오류 코드는 빈 배열', () => {
    const ex = parseTideHighLowJson(SAMPLE);
    expect(ex.length).toBe(4);
    expect(ex.map((e) => e.high)).toEqual([true, false, true, false]);
    expect(parseTideHighLowJson({ response: { header: { resultCode: '30' } } })).toEqual([]);
    const one = parseTideHighLowJson({ response: { header: { resultCode: '00' }, body: { items: { item: SAMPLE.response.body.items.item[0] } } } });
    expect(one.length).toBe(1);
  });
  it('극치 사이 물높이 — 저조에 0 · 고조에 1 · 가운데 0.5 언저리 · 들물/날물', () => {
    const ex = parseTideHighLowJson(SAMPLE);
    const low = tideLevelAt(ex, parseKstStamp('2026-12-10 09:10') + 1)!;
    expect(low.level01).toBeLessThan(0.01);
    expect(low.rising).toBe(true);
    const mid = tideLevelAt(ex, (parseKstStamp('2026-12-10 09:10') + parseKstStamp('2026-12-10 15:20')) / 2)!;
    expect(mid.level01).toBeGreaterThan(0.45); expect(mid.level01).toBeLessThan(0.55);
    expect(mid.rangeCm).toBe(730);
    expect(tideLevelAt(ex, parseKstStamp('2026-12-11 03:00'))).toBeNull();   // 목록 밖
  });
  it('드러나는 칸 수 — 100cm당 한 칸 · 바다마다 상한 · 최소 1', () => {
    expect(intertidalSteps(730, 'incheon_yeonan')).toBe(7);
    expect(intertidalSteps(1200, 'incheon_yeonan')).toBe(8);
    expect(intertidalSteps(300, 'yeosu_city')).toBe(3);
    expect(intertidalSteps(120, 'busan_gamcheon')).toBe(1);
    expect(intertidalSteps(30, 'sokcho_v2')).toBe(1);
    expect(intertidalSteps(500, 'sokcho_v2')).toBe(1);   // 동해 상한
    expect(tideExposureSteps(0, 7)).toBe(7);
    expect(tideExposureSteps(1, 7)).toBe(0);
    expect(tideExposureSteps(0.3, 1)).toBe(1);
    expect(tideExposureSteps(0.7, 1)).toBe(0);
  });
  it('예보가 없을 때 — 조금이면 조차가 준다', () => {
    expect(fallbackTideLevel('incheon_yeonan', 0.5, 1, true, 0).rangeCm).toBe(800);
    expect(fallbackTideLevel('incheon_yeonan', 0.5, 0, true, 0).rangeCm).toBe(400);
  });
  it('바닷가 데이터 지역마다 예보지점이 있다', () => {
    const data = new Set([...Object.values(SEAMLESS_REGIONS), ...Object.values(SEAMLESS_AREA_REGIONS)].map((d) => d.dataRegion));
    expect(data.size).toBeGreaterThan(10);
    for (const id of data) expect(KHOA_TIDE_STATIONS[id], id).toBeTruthy();
  });
});
