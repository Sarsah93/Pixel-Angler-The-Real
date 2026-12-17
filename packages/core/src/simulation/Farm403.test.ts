/**
 * 403차 — 지역 텃밭 2단계: 사용료 단계 · 하루 전 알림 · 고장 기후 · 그 고장 씨앗 · 특산 봉인 · 필드 밭 자리
 */
import { describe, it, expect } from 'vitest';
import {
  newPlotContract, plotRentStage, plotRentRemindDue, plotRentDryAtMs, plotRentSeizeAtMs, PLOT_RENT_PERIOD_MS, PLOT_RENT_RULES,
  REGIONAL_PLOT_OFFERS, farmClimateOf, localSeedOffers, harvestOriginOf, climateRainAt, kstDayIndex,
  cropStartOfItem, localSeedItemId, parseLocalSeedId, pickRegionalPlotSpot, frostBlockKo, getCrop, specialtyOf,
} from '../index.js';

const W = PLOT_RENT_PERIOD_MS;
const DAY = 86_400_000;

describe('403 — 사용료 단계', () => {
  const c = newPlotContract('gyeongbuk_pohang', 0);
  it('기한 전 = 냈다 · 넘기면 심기 막힘 · 2주 = 물 끊김 · 4주 = 거둬 감', () => {
    expect(plotRentStage(c, W - 1)).toBe('paid');
    expect(plotRentStage(c, W)).toBe('locked');
    expect(plotRentStage(c, W + 2 * W - 1)).toBe('locked');
    expect(plotRentStage(c, W + 2 * W)).toBe('dry');
    expect(plotRentStage(c, W + 4 * W)).toBe('seized');
    expect(plotRentDryAtMs(c)).toBe(W + PLOT_RENT_RULES.dryAfterWeeks * W);
    expect(plotRentSeizeAtMs(c)).toBe(W + PLOT_RENT_RULES.seizeAfterWeeks * W);
  });
  it('하루 전 알림은 그 기한에 한 번', () => {
    expect(plotRentRemindDue(c, W - DAY - 1)).toBe(false);
    expect(plotRentRemindDue(c, W - DAY + 1)).toBe(true);
    const r = { ...c, remindedForMs: c.paidUntilMs };
    expect(plotRentRemindDue(r, W - 10)).toBe(false);
    expect(plotRentRemindDue(c, W)).toBe(false);   // 기한이 지나면 「하루 전」이 아니다
  });
});

describe('403 — 고장 기후', () => {
  it('빌릴 수 있는 고장마다 기후가 있다 · 속초와 다른 날에 비가 온다', () => {
    for (const o of REGIONAL_PLOT_OFFERS) expect(farmClimateOf(o.regionId).rainDayFrac).toHaveLength(12);
    const t0 = Date.UTC(2026, 0, 1);
    let same = 0, diff = 0;
    for (let d = 0; d < 365; d++) for (const h of [3, 9, 15, 21]) {
      const t = t0 + d * DAY + h * 3_600_000;
      if (climateRainAt(t) === climateRainAt(t, farmClimateOf('jeju'))) same++; else diff++;
    }
    expect(diff).toBeGreaterThan(50);
    // 속초 표는 옛 값과 같다(기본 = 속초)
    for (let d = 0; d < 60; d++) expect(climateRainAt(t0 + d * DAY + 7 * 3_600_000, farmClimateOf('gangwon_sokcho'))).toBe(climateRainAt(t0 + d * DAY + 7 * 3_600_000));
    expect(kstDayIndex(t0)).toBeGreaterThan(0);
  });
  it('따뜻한 고장은 늦서리가 일찍 끝난다(옮겨 심기 막힘이 풀린다)', () => {
    const chili = getCrop('chili')!;
    const plot = { site: 'plot' as const, facilities: [] };
    const apr3 = Date.UTC(2026, 3, 3, 3);
    expect(frostBlockKo(chili, plot, apr3)).not.toBeNull();
    expect(frostBlockKo(chili, plot, apr3, undefined, farmClimateOf('jeju').frostShiftDays)).toBeNull();
  });
});

describe('403 — 그 고장 씨앗', () => {
  it('포항 종묘사는 포항초(시금치) · 부추 씨앗을 판다 · 심는 법은 그 작물 것', () => {
    const offers = localSeedOffers('gyeongbuk_pohang');
    const ids = offers.map((o) => o.itemId);
    expect(ids).toContain(localSeedItemId('seed_spinach', 'gyeongbuk_pohang'));
    expect(offers.every((o) => o.spec.regionIds.includes('gyeongbuk_pohang'))).toBe(true);
    const found = cropStartOfItem('seed_spinach__gyeongbuk_pohang');
    expect(found?.crop.id).toBe('spinach');
    expect(parseLocalSeedId('seed_spinach__gyeongbuk_pohang')).toEqual({ startItemId: 'seed_spinach', regionId: 'gyeongbuk_pohang' });
    expect(parseLocalSeedId('seed_spinach')).toBeNull();
    expect(localSeedOffers('chungnam_taean').map((o) => o.crop.id)).toEqual(['garlic']);
  });
  it('빌릴 수 있는 고장은 모두 그 고장 씨앗이 있다', () => {
    for (const o of REGIONAL_PLOT_OFFERS) expect(localSeedOffers(o.regionId).length).toBeGreaterThan(0);
  });
  it('특산 봉인 — 그 고장 씨앗을 그 고장 밭에서 거둘 때만', () => {
    expect(harvestOriginOf('gyeongbuk_pohang', 'gyeongbuk_pohang')).toBe('gyeongbuk_pohang');
    expect(harvestOriginOf('gyeongbuk_pohang', '')).toBeUndefined();
    expect(harvestOriginOf('gangwon_sokcho', 'gyeongbuk_pohang')).toBeUndefined();
    expect(harvestOriginOf('gyeongbuk_pohang', undefined)).toBe('gyeongbuk_pohang');   // 403 전에 심은 칸
    expect(specialtyOf('crop_spinach', harvestOriginOf('gyeongbuk_pohang', ''))).toBeUndefined();
  });
});

describe('403 — 필드 밭 자리', () => {
  // . 땅 · , 풀 · r 차도 · # 건물 · D 문
  const map = [
    '##########',
    '####D#####',
    'rrrr.rrrrr',
    ',,,,.,,,,,',
    ',,,,.,,,,,',
    ',,,,,,,,,,',
    ',,,,,,,,,,',
    ',,,,,,,,,,',
  ];
  const at = (x: number, y: number): string => map[y]?.[x] ?? '#';
  const field = (x: number, y: number): boolean => at(x, y) === ',' || at(x, y) === '.';
  const walk = (x: number, y: number): boolean => field(x, y);
  it('문 앞 길을 비우고 가까운 풀밭에 놓는다', () => {
    const s = pickRegionalPlotSpot({ tx: 4, ty: 1 }, field, walk, { size: 2, maxR: 8, margin: 1, doorClear: 3 }, (x, y) => at(x, y) === ',');
    expect(s).not.toBeNull();
    // 둘레 포함 모두 걸을 땅 · 차도 줄(2)은 밭 · 둘레에 없다
    for (let y = s!.ty - 1; y < s!.ty + 3; y++) for (let x = s!.tx - 1; x < s!.tx + 3; x++) expect(walk(x, y)).toBe(true);
    // 문 칸 · 그 아래 세 칸은 비운다
    for (let k = 0; k <= 3; k++) {
      const inBox = 4 >= s!.tx - 1 && 4 < s!.tx + 3 && 1 + k >= s!.ty - 1 && 1 + k < s!.ty + 3;
      expect(inBox).toBe(false);
    }
  });
  it('자리가 없으면 null', () => {
    expect(pickRegionalPlotSpot({ tx: 4, ty: 1 }, () => false, () => true, { size: 2, maxR: 6 })).toBeNull();
  });
});
