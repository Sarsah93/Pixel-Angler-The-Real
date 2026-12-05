/**
 * @file Clothing359.test.ts
 * @description 359(2) 겉옷 · 우산 — 판매처 · 브랜드 매장 · 닳기 · 수선비 · 비 막기 · 따뜻함
 */
import { describe, it, expect } from 'vitest';
import {
  CLOTHING_SPECS, clothingSpecOf, clothingForShop, clothingEffectMult, clothingWearDelta, clothingWarm,
  rainExposure, clothingRepairFee, brandOfShopName, CLOTHING_WORN_OUT,
} from './ClothingCatalog.js';
import { chillRatePerHour } from '../types/StatusEffects.js';

describe('359(2) 겉옷 · 우산', () => {
  it('아이디는 겹치지 않고 개체 번호를 떼고 찾는다', () => {
    const ids = CLOTHING_SPECS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(clothingSpecOf('cl_pad_farsea_1#3')?.brand).toBe('farsea');
    expect(clothingSpecOf('inv_cap')).toBeUndefined();
  });
  it('가게마다 파는 옷 — 브랜드 매장은 그 브랜드만', () => {
    expect(clothingForShop('daily').every((s) => s.brand === 'saiso' || s.brand === 'cvs')).toBe(true);
    expect(clothingForShop('convenience').every((s) => s.brand === 'cvs')).toBe(true);
    expect(clothingForShop('brand', 'rockline').length).toBeGreaterThan(0);
    expect(clothingForShop('brand', 'rockline').every((s) => s.brand === 'rockline')).toBe(true);
    expect(clothingForShop('tackle').some((s) => s.brand === 'rockline')).toBe(true);
  });
  it('싼 옷은 빨리 닳고 비 오면 두 배 · 다 닳으면 효과 절반', () => {
    const cheap = clothingSpecOf('cl_pad_saiso')!, top = clothingSpecOf('cl_pad_farsea')!;
    expect(clothingWearDelta(cheap, 10, false)).toBeGreaterThan(clothingWearDelta(top, 10, false));
    expect(clothingWearDelta(cheap, 10, true)).toBeCloseTo(clothingWearDelta(cheap, 10, false) * 2);
    expect(clothingEffectMult(CLOTHING_WORN_OUT)).toBe(0.5);
    expect(clothingWarm(top, CLOTHING_WORN_OUT)).toBeCloseTo(top.warm / 2);
  });
  it('수선비 — 브랜드 매장에서 그 브랜드는 절반 · 일회용은 못 고침', () => {
    const r = clothingSpecOf('cl_rain_rockline')!;
    const elsewhere = clothingRepairFee(r, 80)!, home = clothingRepairFee(r, 80, 'rockline')!;
    expect(home).toBeLessThan(elsewhere);
    expect(clothingRepairFee(clothingSpecOf('cl_rain_cvs')!, 80)).toBeNull();
    expect(clothingRepairFee(r, 0)).toBe(0);
  });
  it('우비 · 우산은 비에 젖는 몫을 줄여 오한을 늦춘다', () => {
    const coat = { spec: clothingSpecOf('cl_rain_farsea')! }, umb = { spec: clothingSpecOf('cl_umb_cvs')! };
    expect(rainExposure()).toBe(1);
    expect(rainExposure(coat)).toBe(0);
    expect(rainExposure(undefined, umb)).toBe(0);
    expect(rainExposure({ spec: clothingSpecOf('cl_rain_cvs')! })).toBeCloseTo(0.5);
    const wet = chillRatePerHour({ feelsLikeC: 4, raining: true });
    const dry = chillRatePerHour({ feelsLikeC: 4, raining: true, rainExposure: 0 });
    expect(dry).toBeLessThan(wet);
  });
  it('간판 이름으로 브랜드 매장을 가린다', () => {
    expect(brandOfShopName('먼바다 FARSEA 제주점')).toBe('farsea');
    expect(brandOfShopName('갯바위 ROCKLINE 남항점')).toBe('rockline');
    expect(brandOfShopName('해안선 TIDEWAY')).toBe('tideway');
    expect(brandOfShopName('탑나인')).toBeNull();
  });
});
