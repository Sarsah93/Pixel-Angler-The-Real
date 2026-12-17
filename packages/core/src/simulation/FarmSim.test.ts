/**
 * @file FarmSim.test.ts
 * @description 235차 — 텃밭 성장 · 수확 · 시세 · 별점 상한 시험(실제 시간 · 실제 계절 · 시설 상한 · 시들 뿐 죽지 않는다)
 */
import { describe, expect, it } from 'vitest';
import {
  newFarmPlot, plantCell, advanceCell, harvestCell, interimHarvestCell, interimOpen, cellReady, canPlant, speedMultOf,
  producePrice, cropDailyValue, climateRainAt, kstMonthOf, waterCell, compostCell, gradeOf, FARM_TUNING,
  cropTier, cropGate, cropGateBlock, CROP_CARE_KO, cellDays, likesShade,
} from './FarmSim.js';
import { cultivationOf, waterBandOf } from '../db-schema/CropCultivationDatabase.js';
import {
  CROP_DATABASE, CROP_DIFFICULTY, getCrop, produceItemId, parseProduceId, cropOfProduce, cropStartOfItem, FARM_SUPPLIES, supplyOfFacility,
} from '../db-schema/CropDatabase.js';
import { LICENSE_DATABASE } from '../types/License.js';
import { SKILL_BONUS_EXCLUDED_LICENSES, skillPointsFromLicenses } from '../types/Skills.js';
import { SKILL_LICENSE_BONUS_TOTAL_PT } from '../db-schema/SkillDatabase.js';
import { dishStarsAt } from './CookingSim.js';
import { careDue, doCare } from './CropCareSim.js';
import { getFireRecipe } from '../db-schema/FireRecipeDatabase.js';
import type { FarmEnv, FarmPlotState } from '../types/Farming.js';
import type { DishData } from '../types/Cooking.js';

const DAY = 86_400_000;
/** KST 자정 기준 날짜(달은 1~12) */
const kst = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) - 9 * 3_600_000;
const alwaysRain: FarmEnv = { rainAt: () => true };
const neverRain: FarmEnv = { rainAt: () => false };
const half = (): number => 0.5;
const ctxAll = { hasSkill: () => true };

function planted(cropId: string, kind: 'seed' | 'seedling' | 'set', atMs: number, site: 'plot' | 'indoor' = 'plot'): FarmPlotState {
  const plot = newFarmPlot(site, atMs);
  const cell = plot.cells[0];
  cell.tilled = true;
  const crop = getCrop(cropId)!;
  const start = crop.starts.find((s) => s.kind === kind)!;
  plantCell(cell, crop, start, atMs, half, ctxAll);
  return plot;
}

/** 247차 — 사흘에 하루 아침 세 시간 비(하루 내내 오는 비는 흙이 마를 틈이 없어 과습 탈이 난다) */
const morningRain: FarmEnv = { rainAt: (ms) => { const h = Math.floor(((ms + 9 * 3_600_000) % DAY) / 3_600_000); return h >= 6 && h < 9; } };

/**
 * 245차 — 날마다 물을 주며 굴린다(사흘에 하루 비). `managed`면 그날 할 일을 다 한다(작업 점수 1)
 * 247차 — 물은 작물에 알맞게: 흙이 알맞은 구간 아래로 마르면 그 작물의 한 번 양만큼 · 거두기 전 물 끊기 동안은 바짝 마를 때만 조금
 */
function grow(plot: FarmPlotState, from: number, to: number, managed: boolean): void {
  const cell = plot.cells[0];
  let d = 0;
  for (let t = from + DAY; t <= to; t += DAY, d++) {
    const c0 = cell.cropId ? getCrop(cell.cropId) : undefined;
    if (c0) {
      const left = cell.picks === 0 && cell.growth < 1 ? (1 - cell.growth) * cellDays(c0, cell) : undefined;
      const { band, stopping } = waterBandOf(c0, left);
      if (stopping) { if (cell.moisture < 0.25) waterCell(cell, 'light'); }
      else if (cell.moisture < band[0] + 0.05) waterCell(cell, cultivationOf(c0).water.amount);
    }
    advanceCell(plot, 0, t, d % 3 === 0 ? morningRain : neverRain);
    const crop = cell.cropId ? getCrop(cell.cropId) : undefined;
    if (managed && crop) for (const s of careDue(cell, crop, t)) doCare(cell, crop, s.def.id, t, 1);
  }
}

describe('FarmSim — 실제 시간대로 자란다', () => {
  it('상추 모종은 씨앗보다 빨리 첫 잎을 딴다(육묘 건너뛰기)', () => {
    const t0 = kst(2026, 4, 5);
    const a = planted('lettuce', 'seedling', t0);
    const b = planted('lettuce', 'seed', t0);
    advanceCell(a, 0, t0 + 26 * DAY, alwaysRain);
    advanceCell(b, 0, t0 + 26 * DAY, alwaysRain);
    expect(cellReady(a.cells[0])).toBe(true);
    expect(cellReady(b.cells[0])).toBe(false);
    // 씨앗 55일(정식 후 25~30일 + 육묘 약 4주 — 농진청 웹진) → 26일이면 절반 가까이
    expect(b.cells[0].growth).toBeGreaterThan(0.4);
    expect(b.cells[0].growth).toBeLessThan(0.6);
  });

  it('잎 따기는 정해진 횟수만큼 다시 자라고, 그 뒤 칸이 빈다', () => {
    const t0 = kst(2026, 4, 5);
    const plot = planted('lettuce', 'seedling', t0);
    let t = t0 + 26 * DAY;
    advanceCell(plot, 0, t, alwaysRain);
    let picks = 0;
    for (let i = 0; i < 20 && plot.cells[0].cropId; i++) {
      const r = harvestCell(plot.cells[0], half);
      if (r) picks++;
      t += 5 * DAY;
      advanceCell(plot, 0, t, alwaysRain);
    }
    expect(picks).toBe(11);   // 첫 수확 + 10번 더
    expect(plot.cells[0].cropId).toBeNull();
  });

  it('마늘은 가을에 심어 겨울을 쉬고 이듬해 6월에 거둔다 · 5월에는 마늘종 · 245차 — 짚 · 이른 봄 웃거름 · 김매기 · 녹병을 챙기면 제 수량', () => {
    const run = (managed: boolean): number => {
      const t0 = kst(2026, 10, 10);
      const plot = planted('garlic', 'set', t0);
      grow(plot, t0, kst(2027, 1, 15), managed);
      const winter = plot.cells[0].growth;
      const winterQ = plot.cells[0].quality;
      advanceCell(plot, 0, kst(2027, 2, 25), neverRain);
      expect(plot.cells[0].growth).toBeCloseTo(winter, 5);   // 휴면 — 자라지 않는다
      expect(plot.cells[0].quality).toBeCloseTo(winterQ, 5); // 겨울나기 작물은 추위에 상하지 않는다(휴면 중엔 병충해도 없다)
      grow(plot, kst(2027, 2, 25), kst(2027, 5, 20), managed);
      expect(interimOpen(plot.cells[0], getCrop('garlic')!)).toBe(true);
      const scape = interimHarvestCell(plot.cells[0], half);
      expect(scape?.itemId).toBe('crop_garlic_scape');
      grow(plot, kst(2027, 5, 20), kst(2027, 6, 25), managed);
      expect(cellReady(plot.cells[0])).toBe(true);
      return harvestCell(plot.cells[0], half)!.qty;
    };
    // 종구 40쪽 → 30~36통 × 섬 × 마늘종 효과(1.05) — 일을 다 하면 제 수량
    const kept = run(true);
    expect(kept).toBeGreaterThanOrEqual(27);
    expect(kept).toBeLessThanOrEqual(38);
    // 손을 놓으면(겨울 짚 · 웃거름 · 김매기를 거르고 녹병을 두면) 덜 나지만 거둔다
    const bare = run(false);
    expect(bare).toBeGreaterThanOrEqual(1);
    expect(bare).toBeLessThan(kept);
  });

  it('씨감자 1칸 분(200g) → 2~3kg — 약 10배(245차 — 싹 정리 · 북주기 두 번을 하면)', () => {
    const t0 = kst(2026, 3, 20);
    const plot = planted('potato', 'set', t0);
    grow(plot, t0, t0 + 110 * DAY, true);
    const r = harvestCell(plot.cells[0], half)!;
    expect(r.itemId).toBe('crop_potato');
    expect(r.qty).toBeGreaterThanOrEqual(2);
    expect(r.qty).toBeLessThanOrEqual(3);
  });

  it('물을 안 줘도 죽지 않는다 — 시들어 품질만 바닥(0.3)까지 내려간다', () => {
    const t0 = kst(2026, 7, 1);
    const plot = planted('cucumber', 'seedling', t0);
    advanceCell(plot, 0, t0 + 40 * DAY, neverRain);
    const c = plot.cells[0];
    expect(c.cropId).toBe('cucumber');
    expect(c.quality).toBeGreaterThanOrEqual(FARM_TUNING.qualityFloor);
    expect(c.quality).toBeLessThan(0.5);
    expect(c.dryH).toBeGreaterThan(24 * 20);
    expect(c.growth).toBeLessThan(1);   // 마른 동안은 자라지 않는다
    waterCell(c);
    expect(c.moisture).toBe(1);
  });

  it('빗물통이 있으면 비우는 동안에도 흙이 마르지 않는다', () => {
    const t0 = kst(2026, 7, 1);
    const plot = planted('cucumber', 'seedling', t0);
    plot.facilities.push('rainBarrel');
    advanceCell(plot, 0, t0 + 42 * DAY, neverRain);
    expect(plot.cells[0].dryH).toBe(0);
    expect(cellReady(plot.cells[0])).toBe(true);
  });

  it('여러해살이(부추)는 다 거둔 뒤 쉬고, 겨울을 넘기면 절반 기간에 다시 올라온다', () => {
    const t0 = kst(2026, 4, 10);
    const plot = planted('chive', 'seedling', t0);
    let t = t0;
    for (let i = 0; i < 40 && !plot.cells[0].resting; i++) {
      t += 7 * DAY;
      advanceCell(plot, 0, t, alwaysRain);
      harvestCell(plot.cells[0], half);
    }
    expect(plot.cells[0].resting).toBe(true);
    advanceCell(plot, 0, kst(2027, 1, 10), alwaysRain);
    expect(plot.cells[0].resting).toBe(false);
    expect(plot.cells[0].established).toBe(true);
    advanceCell(plot, 0, kst(2027, 3, 1) + 19 * DAY, alwaysRain);   // 35일 × 0.5 ≈ 18일
    expect(cellReady(plot.cells[0])).toBe(true);
  });
});

describe('FarmSim — 시설 배율 상한(잎채소 ×2.0 · 철 작물 ×1.4)', () => {
  it('수경 랙 + 퇴비 잎채소는 ×2.0에서 멈춘다', () => {
    const lettuce = getCrop('lettuce')!;
    const m = speedMultOf(lettuce, { compost: true }, { site: 'indoor', facilities: ['hydroRack'] }, 1);
    expect(m).toBe(2.0);
  });
  it('하우스 + 퇴비 철 작물은 ×1.4에서 멈춘다', () => {
    const garlic = getCrop('garlic')!;
    const m = speedMultOf(garlic, { compost: true }, { site: 'plot', facilities: ['greenhouse'] }, 12);
    expect(m).toBeCloseTo(1.4, 5);
  });
  it('퇴비는 품질을 올려 특 등급에 닿게 한다', () => {
    const plot = newFarmPlot('plot', 0);
    const cell = plot.cells[0];
    cell.tilled = true;
    compostCell(cell);
    const crop = getCrop('lettuce')!;
    plantCell(cell, crop, crop.starts[1], kst(2026, 4, 5), half, ctxAll);
    expect(gradeOf(cell.quality)).toBe('special');
  });
});

describe('FarmSim — 자격 · 철', () => {
  it('산채는 스킬과 차광막이 있어야 심는다', () => {
    const plot = newFarmPlot('plot', 0);
    plot.cells[0].tilled = true;
    const crop = getCrop('gomchwi')!;
    const st = crop.starts[0];
    expect(canPlant(crop, st, plot, plot.cells[0], 4, { hasSkill: () => false }).ok).toBe(false);
    expect(canPlant(crop, st, plot, plot.cells[0], 4, ctxAll).reasonKo).toContain('차광막');
    plot.facilities.push('shade');
    expect(canPlant(crop, st, plot, plot.cells[0], 4, ctxAll).ok).toBe(true);
  });
  it('철이 아니면 심지 못하고, 하우스는 앞뒤 한 달을 연다', () => {
    const plot = newFarmPlot('plot', 0);
    plot.cells[0].tilled = true;
    const crop = getCrop('chili')!;
    const st = crop.starts.find((s) => s.kind === 'seedling')!;
    // 238차 — 고추 모종은 4월 하순~5월 상순(늦서리 뒤)에 심는다. 3월은 철이 아니고, 하우스면 앞 달(3월)이 열린다
    const no = canPlant(crop, st, plot, plot.cells[0], 3, ctxAll);
    expect(no.ok).toBe(false);
    expect(no.reasonKo).toContain('4~5월');
    plot.facilities.push('greenhouse');
    expect(canPlant(crop, st, plot, plot.cells[0], 3, ctxAll).ok).toBe(true);
  });
  it('시루 작물은 실내 선반에만 — 시루가 있어야 한다', () => {
    const plot = newFarmPlot('indoor', 0);
    const crop = getCrop('bean_sprout')!;
    expect(canPlant(crop, crop.starts[0], plot, plot.cells[0], 10, ctxAll).ok).toBe(false);
    plot.facilities.push('sproutJar');
    expect(canPlant(crop, crop.starts[0], plot, plot.cells[0], 10, ctxAll).ok).toBe(true);
  });
  it('솎음은 씨앗으로 시작했을 때만 열린다', () => {
    const t0 = kst(2026, 8, 25);
    const a = planted('napa_cabbage', 'seed', t0);
    const b = planted('napa_cabbage', 'seedling', t0);
    advanceCell(a, 0, t0 + 20 * DAY, alwaysRain);
    advanceCell(b, 0, t0 + 15 * DAY, alwaysRain);
    expect(interimOpen(a.cells[0], getCrop('napa_cabbage')!)).toBe(true);
    expect(interimOpen(b.cells[0], getCrop('napa_cabbage')!)).toBe(false);
  });
});

describe('FarmSim — 비 · 시세 · 수익 균형', () => {
  it('기후 비는 결정적이고 7월이 1월보다 비가 잦다', () => {
    const count = (y: number, m: number): number => {
      let n = 0;
      for (let d = 1; d <= 28; d++) for (let h = 0; h < 24; h++) if (climateRainAt(kst(y, m, d) + h * 3_600_000)) { n++; break; }
      return n;
    };
    expect(count(2026, 7)).toBeGreaterThan(count(2026, 1));
    expect(climateRainAt(kst(2026, 7, 3) + 5 * 3_600_000)).toBe(climateRainAt(kst(2026, 7, 3) + 5 * 3_600_000));
    expect(kstMonthOf(kst(2026, 7, 1))).toBe(7);
  });

  it('값은 등급 · 달 · 숨은 재조정을 따른다', () => {
    const t = kst(2026, 10, 8);
    const good = producePrice('crop_lettuce', t, 'good')!;
    const sp = producePrice('crop_lettuce', t, 'special')!;
    const nm = producePrice('crop_lettuce', t, 'normal')!;
    expect(sp).toBeGreaterThan(good);
    expect(nm).toBeLessThan(good);
    // 산마늘 — 기준가 1,500원 × 재조정 0.8 → 같은 달 같은 출렁임에서 재조정만큼 낮다
    const myeongi = getCrop('myeongi')!;
    const raw = myeongi.price.base * myeongi.price.season[9];
    expect(producePrice('crop_myeongi', t, 'good')!).toBeLessThan(raw * 2.5 * 0.8 + 10);
    expect(producePrice('crop_nothing', t)).toBeNull();
  });

  it('칸 · 날 수익이 상한(1,000원)을 넘는 작물이 없다', () => {
    for (const crop of CROP_DATABASE) for (const st of crop.starts) {
      if (st.cost === 0) continue;
      expect(cropDailyValue(crop, st.kind), `${crop.id}/${st.kind}`).toBeLessThanOrEqual(1000);
    }
  });

  it('마트에 없는 작물이 서른다섯 종을 넘는다(235차 조사 96종 중 21종 추가)', () => {
    expect(CROP_DATABASE.filter((c) => !c.inMart).length).toBeGreaterThanOrEqual(35);
  });

  it('작물 id · 아이템 id가 겹치지 않는다', () => {
    const ids = CROP_DATABASE.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const items = CROP_DATABASE.flatMap((c) => [...c.starts.filter((s) => !s.itemId.startsWith('crop_')).map((s) => s.itemId), c.harvest.itemId,
      ...(c.harvest.ripenTo ? [c.harvest.ripenTo.itemId] : []), ...(c.interim ? [c.interim.itemId] : [])]);
    expect(new Set(items).size).toBe(items.length);
  });
});

describe('등급별 수확물 id · 농자재', () => {
  it('등급 꼬리가 왕복한다(상 = 꼬리 없음)', () => {
    expect(produceItemId('crop_lettuce', 'good')).toBe('crop_lettuce');
    expect(produceItemId('crop_lettuce', 'special')).toBe('crop_lettuce_sp');
    expect(parseProduceId('crop_lettuce_nm')).toEqual({ baseId: 'crop_lettuce', grade: 'normal' });
    expect(parseProduceId('crop_chili_red')).toEqual({ baseId: 'crop_chili_red', grade: 'good' });
  });
  it('등급 꼬리가 붙어도 작물 · 값 · 씨앗 조회가 된다', () => {
    expect(cropOfProduce('crop_garlic_scape_sp')?.id).toBe('garlic');
    const t = kst(2026, 5, 10);
    const good = producePrice('crop_lettuce', t)!;
    expect(producePrice('crop_lettuce_sp', t)).toBe(Math.max(10, Math.round(good / 10 / FARM_TUNING.gradePrice.good * FARM_TUNING.gradePrice.special) * 10));
    expect(producePrice('crop_lettuce_nm', t)!).toBeLessThan(good);
    expect(cropStartOfItem('crop_soybean_nm')?.crop.id).toBe('bean_sprout');
  });
  it('설비마다 사는 농자재가 하나씩 있다', () => {
    for (const f of ['rainBarrel', 'greenhouse', 'shade', 'coldWater', 'sproutJar', 'hydroRack'] as const) {
      expect(supplyOfFacility(f)?.facility).toBe(f);
    }
    expect(FARM_SUPPLIES.every((s) => s.price > 0)).toBe(true);
  });
});

describe('CookingSim — 가게 채소 별점 상한(235차)', () => {
  const recipe = getFireRecipe('stew_red')!;
  const base: DishData = {
    recipeId: 'stew_red', cookedAtMs: 1_000_000, tempAtDoneC: recipe.servingC + 5,
    base: { season: 1, temp: 1, texture: 1, fresh: 1, finish: 1 }, saltLabel: 'ok', sugarLabel: 'ok',
    contents: [], stoveKind: 'home', cookwareId: 'pot_home', burnt: false, servings: 2, skillRank: 0, missingRequired: 0,
  };
  it('직접 기른 채소면 별 5개', () => {
    const st = dishStarsAt({ ...base, produce: 'homegrown' }, recipe, base.cookedAtMs);
    expect(st.stars).toBe(5);
    expect(st.rating).toBe(5);
  });
  it('가게 채소면 4개 — 완성도 별이 막힌다', () => {
    const st = dishStarsAt({ ...base, produce: 'store' }, recipe, base.cookedAtMs);
    expect(st.stars).toBe(4);
    expect(st.rating).toBe(4);
    expect(st.produceCapped).toBe(true);
    expect(st.total).toBeLessThanOrEqual(85);
  });
  it('가게 채소라도 요리 스킬 2단계면 4.5개까지', () => {
    const st = dishStarsAt({ ...base, produce: 'store', halfStar: true }, recipe, base.cookedAtMs);
    expect(st.stars).toBe(4);
    expect(st.rating).toBe(4.5);
  });
});

describe('236차 — 버섯 덤 · 단전', () => {
  /** 정해 둔 순서대로 내놓는 난수 */
  const seq = (...v: number[]): (() => number) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };

  it('느타리는 거둘 때 0~30% 덤을 굴린다 — 30%가 나오면 그 확률로 한 송이 더', () => {
    const t0 = kst(2026, 10, 1);
    const plot = planted('oyster_mushroom', 'set', t0, 'indoor');
    plot.cells[0].growth = 1;
    // 243차 — 송이 단위: 수량 → 2송이 · 덤 단계 0.99 → 3단계(30% = 0.6송이) · 나머지 0.1 < 0.6 → 한 송이 더
    const r = harvestCell(plot.cells[0], seq(0.5, 0.99, 0.1))!;
    expect(r.qty).toBe(3);
    expect(r.bonusQty).toBe(1);
    expect(r.bonusPct).toBe(30);
  });

  it('덤 0단계면 그대로 · 덤이 없는 작물은 굴리지 않는다', () => {
    const t0 = kst(2026, 10, 1);
    const plot = planted('oyster_mushroom', 'set', t0, 'indoor');
    plot.cells[0].growth = 1;
    const r = harvestCell(plot.cells[0], seq(0.5, 0.1, 0.0))!;
    expect(r.qty).toBe(2);   // 243차 — 두 송이(한 팩 분)
    expect(r.bonusQty).toBeUndefined();
    const sp = planted('spinach', 'seed', kst(2026, 4, 1));
    sp.cells[0].growth = 1;
    expect(harvestCell(sp.cells[0], seq(0.5, 0.0, 0.0))!.bonusQty).toBeUndefined();
  });

  it('느타리 배지 한 개의 기대 수확은 약 4.6송이(460g · 2.3팩) — 덤 평균 +15%', () => {
    let total = 0; const N = 4000;
    for (let k = 0; k < N; k++) {
      const plot = planted('oyster_mushroom', 'set', kst(2026, 10, 1), 'indoor');
      const c = plot.cells[0];
      for (let flush = 0; flush < 2; flush++) {
        if (flush > 0) { c.regrow = 1; }
        c.growth = 1;
        total += harvestCell(c, Math.random)!.qty;
      }
    }
    const mean = total / N;
    expect(mean).toBeGreaterThan(4.3);   // 243차 — 송이 단위(한 팩 = 두 송이)
    expect(mean).toBeLessThan(4.9);
  });

  it('실내 잎채소는 수경 재배기 불빛으로만 자란다 — 단전이면 멈추고 시들지 않는다', () => {
    const t0 = kst(2026, 10, 1);
    const plot = planted('lettuce', 'seedling', t0, 'indoor');
    plot.facilities = ['hydroRack'];
    const lit = JSON.parse(JSON.stringify(plot)) as FarmPlotState;
    advanceCell(lit, 0, t0 + 5 * DAY, neverRain);
    expect(lit.cells[0].growth).toBeGreaterThan(0.2);
    advanceCell(plot, 0, t0 + 5 * DAY, { rainAt: () => false, powerOff: true });
    expect(plot.cells[0].growth).toBe(0);
    expect(plot.cells[0].quality).toBeGreaterThanOrEqual(0.7);
  });
});

describe('237차 — 작물 난이도 단계 · 기를 자격', () => {
  const start = (id: string, kind: 'seed' | 'seedling' | 'set') => getCrop(id)!.starts.find((x) => x.kind === kind)!;

  it('작물 84종 전부 난이도가 있고, 표에 없는 id가 없다', () => {
    for (const c of CROP_DATABASE) expect(c.difficulty, c.id).toBeGreaterThanOrEqual(1);
    const ids = new Set(CROP_DATABASE.map((c) => c.id));
    for (const id of Object.keys(CROP_DIFFICULTY)) expect(ids.has(id), id).toBe(true);
    const n = [1, 2, 3, 4].map((t) => CROP_DATABASE.filter((c) => c.difficulty === t).length);
    expect(n).toEqual([42, 29, 6, 9]);   // 241차 — 새 작물 5 · 개량종 3(쉬움 +1 · 보통 +5 · 까다로움 +2) · 242차 상추 품종 8(쉬움 +8) · 247차 들깨(쉬움) · 참깨(보통)
  });

  it('단계 문턱 — 쉬움 1 · 보통 15 · 까다로움 25 + 유기농업기능사 · 아주 까다로움 40 + 유기농업기능사', () => {
    expect(cropGate(getCrop('lettuce')!, start('lettuce', 'seedling'))).toEqual({ tier: 1, level: 1 });
    expect(cropGate(getCrop('eggplant')!, start('eggplant', 'seedling'))).toEqual({ tier: 2, level: 15 });
    expect(cropGate(getCrop('cucumber')!, start('cucumber', 'seedling'))).toEqual({ tier: 3, level: 25, license: 'organic_farming' });
    expect(cropGate(getCrop('wasabi')!, getCrop('wasabi')!.starts[0])).toEqual({ tier: 4, level: 40, license: 'organic_farming' });
  });

  it('육묘가 긴 작물은 씨앗부터면 한 단계 위 — 모종이 먼저 열린다', () => {
    expect(cropTier(getCrop('chili')!, start('chili', 'seedling'))).toBe(2);
    expect(cropTier(getCrop('chili')!, start('chili', 'seed'))).toBe(3);
    expect(cropTier(getCrop('napa_cabbage')!, start('napa_cabbage', 'seedling'))).toBe(1);
    expect(cropTier(getCrop('napa_cabbage')!, start('napa_cabbage', 'seed'))).toBe(2);
    // 육묘 표시가 없는 작물은 씨앗이어도 그대로
    expect(cropTier(getCrop('lettuce')!, start('lettuce', 'seed'))).toBe(1);
  });

  it('못 기르는 이유 문장 — 레벨만 · 자격만 · 둘 다', () => {
    const lic = (has: boolean) => () => has;
    expect(cropGateBlock(getCrop('eggplant')!, start('eggplant', 'seedling'), { level: 10, hasLicense: lic(false) }))
      .toBe('레벨 15부터 기를 수 있는 작물이다');
    expect(cropGateBlock(getCrop('cucumber')!, start('cucumber', 'seedling'), { level: 30, hasLicense: lic(false) }))
      .toBe('까다로운 작물이다 — 유기농업기능사가 있어야 기를 수 있다');
    expect(cropGateBlock(getCrop('cucumber')!, start('cucumber', 'seedling'), { level: 20, hasLicense: lic(true) }))
      .toBe('레벨 25부터 기를 수 있는 작물이다');
    expect(cropGateBlock(getCrop('wasabi')!, getCrop('wasabi')!.starts[0], { level: 20, hasLicense: lic(false) }))
      .toBe('아주 까다로운 작물이다 — 레벨 40 · 유기농업기능사가 있어야 기를 수 있다');
    expect(cropGateBlock(getCrop('cucumber')!, start('cucumber', 'seedling'), { level: 25, hasLicense: lic(true) })).toBeNull();
  });

  it('심기 판정이 단계 요건을 본다 — 문맥에 레벨이 없으면(구 호출) 막지 않는다', () => {
    const plot = newFarmPlot('plot', kst(2026, 5, 1));
    const cell = plot.cells[0]; cell.tilled = true;
    const crop = getCrop('eggplant')!; const st = start('eggplant', 'seedling');
    const m = st.months[0];
    expect(canPlant(crop, st, plot, cell, m, { hasSkill: () => true, level: 12, hasLicense: () => false }))
      .toEqual({ ok: false, reasonKo: '레벨 15부터 기를 수 있는 작물이다' });
    expect(canPlant(crop, st, plot, cell, m, { hasSkill: () => true, level: 15, hasLicense: () => false }).ok).toBe(true);
    expect(canPlant(crop, st, plot, cell, m, { hasSkill: () => true }).ok).toBe(true);
  });

  it('까다로운 점 이름에는 목록 구분자(\u00b7)가 없다', () => {
    for (const v of Object.values(CROP_CARE_KO)) expect(v.includes(' · '), v).toBe(false);
  });

  it('유기농업기능사 — 농업 갈래 · 텃밭 10번 · 스킬 보너스 제외(면허 보너스 총량 15 불변)', () => {
    const def = LICENSE_DATABASE.find((l) => l.type === 'organic_farming')!;
    expect(def.category).toBe('farming');
    expect(def.requirements).toContainEqual({ type: 'min_harvests', value: 10 });
    expect(LICENSE_DATABASE.find((l) => l.type === 'farmland_use')!.category).toBe('farming');
    expect(SKILL_BONUS_EXCLUDED_LICENSES).toContain('organic_farming');
    expect(skillPointsFromLicenses(LICENSE_DATABASE.map((l) => l.type))).toBe(SKILL_LICENSE_BONUS_TOTAL_PT);
  });
});

describe('402 — 나무 그늘', () => {
  it('볕 작물은 갓 아래 몫만큼 더디고, 그늘 작물은 그대로다', () => {
    const tomato = getCrop('tomato')!;
    const open = speedMultOf(tomato, {}, { site: 'plot', facilities: [] }, 6);
    const half = speedMultOf(tomato, { shade: 0.5 }, { site: 'plot', facilities: [] }, 6);
    const full = speedMultOf(tomato, { shade: 1 }, { site: 'plot', facilities: [] }, 6);
    expect(half).toBeCloseTo(open * (1 - FARM_TUNING.shadeSlow * 0.5));
    expect(full).toBeCloseTo(open * (1 - FARM_TUNING.shadeSlow));
    const shadeCrop = CROP_DATABASE.find((c) => likesShade(c));
    expect(shadeCrop).toBeTruthy();
    expect(speedMultOf(shadeCrop!, { shade: 1 }, { site: 'plot', facilities: ['shade'] }, 5)).toBeCloseTo(speedMultOf(shadeCrop!, {}, { site: 'plot', facilities: ['shade'] }, 5));
    expect(likesShade(tomato)).toBe(false);
  });
});
