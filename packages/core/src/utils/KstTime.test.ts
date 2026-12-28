/**
 * 시간대 지킴(하모니 F-0110 · F-0111) — 게임의 달 · 날 · 시는 기기가 어느 나라에 있든 한국 시각이다.
 * 재현 시각 2027-03-01 05:30 KST = 세계시 2월 28일 20:30 = 로스앤젤레스 2월 28일 12:30(달 · 날 · 밤낮이 모두 다르다).
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { kstHm, kstHour, kstHourFloat, kstParts, kstStartOfDay, kstTime, kstYmd } from './KstTime.js';
import { getApproxLunarDay } from './LunarCalendar.js';
import { calculateTideInfo } from '../simulation/TideCalculator.js';
import { toxinBanActive, toxinBanWindows } from '../rules/ShellfishToxin.js';
import { ultraSrtNcstBase, vilageFcstBase } from '../api-client/KmaVilageFcstApiClient.js';
import { parseNmpntDateTime } from '../api-client/MarineWeatherApiClient.js';
import { mapToDatasetDate } from '../api-client/MafraAuctionApiClient.js';

const T = new Date('2027-03-01T05:30:00+09:00');

describe('한국 시각', () => {
  it('달 · 날 · 시를 한국 시각으로 읽는다', () => {
    expect([kstParts(T).mo, kstParts(T).d, kstHour(T), kstHourFloat(T), kstHm(T), kstYmd(T)]).toEqual(['3', '1', 5, 5.5, '05:30', '20270301']);
    expect(kstStartOfDay(T).toISOString()).toBe('2027-02-28T15:00:00.000Z');
    expect(kstTime(2027, 3, 0).toISOString()).toBe('2027-02-27T15:00:00.000Z');   // 넘치는 날은 이어서 센다
  });

  it('물때는 한국 날짜의 0시에서 센다', () => {
    const day = kstStartOfDay(T).getTime(), t = calculateTideInfo(T), off = ((t.tidePhase - 8) / 15) * 6 + 3;
    expect((t.highTideTimes[0].getTime() - day) / 3600_000).toBeCloseTo(off, 5);
    // 같은 한국 날 안에서는 만조 시각이 그대로다
    expect(calculateTideInfo(new Date('2027-03-01T23:50:00+09:00')).highTideTimes[0].getTime()).toBe(t.highTideTimes[0].getTime());
    // 음력 하루는 한국 0시에 넘어간다
    expect(getApproxLunarDay(new Date('2000-01-05T23:59:00+09:00'))).not.toBe(getApproxLunarDay(new Date('2000-01-06T00:01:00+09:00')));
  });

  it('패류독소 금지는 시작하는 날 한국 0시에 걸린다', () => {
    const region = ['geoje_east', 'geoje_south', 'busan_gamcheon', 'yeosu_city', 'geoje'].find((r) => toxinBanWindows(r, 2027).length);
    expect(region).toBeTruthy();
    const [m, d] = toxinBanWindows(region!, 2027)[0].from, first = kstTime(2027, m, d).getTime();
    expect(toxinBanActive(region!, new Date(first + 60_000))).toBe(true);
    expect(toxinBanActive(region!, new Date(first - 60_000))).toBe(false);
  });

  it('공공 데이터는 한국 날짜로 묻고 한국 시각으로 읽는다', () => {
    expect(ultraSrtNcstBase(T)).toEqual({ baseDate: '20270301', baseTime: '0500' });
    expect(ultraSrtNcstBase(new Date('2027-03-01T00:05:00+09:00'))).toEqual({ baseDate: '20270228', baseTime: '2300' });
    expect(vilageFcstBase(T)).toEqual({ baseDate: '20270301', baseTime: '0500' });
    expect(vilageFcstBase(new Date('2027-03-01T02:05:00+09:00'))).toEqual({ baseDate: '20270228', baseTime: '2300' });
    expect(parseNmpntDateTime('20270301053000')!.getTime()).toBe(T.getTime());
    expect(mapToDatasetDate(T)).toBe('20230301');
  });
});

describe('지킴 — 기기 시간대를 읽는 코드', () => {
  /** 3D 엔진의 해 높이(그 해 며칠째 — 하루 어긋나도 차이가 없다)와 시험장 글자 */
  const ALLOW = new Set(['fp3d/fp3dEngine.mjs']);
  const LOCAL = /\.(get|set)(Hours|Minutes|Seconds|Date|Day|Month|FullYear)\(|getTimezoneOffset|new Date\([^()]*,|toLocale(Date|Time)String\((?![^\n]*timeZone)/;

  it('core · client 어디에도 없다(KstTime 도우미를 쓴다)', () => {
    const found: string[] = [];
    for (const root of ['src', '../client-pc/src']) {
      for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
        if (!/\.(ts|mjs)$/.test(f) || /\.(test|d)\.m?ts$/.test(f) || ALLOW.has(f)) continue;
        readFileSync(join(root, f), 'utf8').split('\n').forEach((line, i) => {
          const code = line.replace(/\/\/.*$|^\s*\*.*$/, '');
          if (LOCAL.test(code)) found.push(`${root}/${f}:${i + 1} ${code.trim().slice(0, 120)}`);
        });
      }
    }
    expect(found).toEqual([]);
  });
});
