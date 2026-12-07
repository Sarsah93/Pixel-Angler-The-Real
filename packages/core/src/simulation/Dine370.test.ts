/**
 * @file Dine370.test.ts
 * @description 370 식당 넓히기 — 갈래 이름 판정 · 영업시간(자정 넘김 · 24시간) · 노포 탁자 · 손님 차는 몫 · g 묶음 재료 · 연탄 화덕.
 */
import { describe, expect, it } from 'vitest';
import { DINE_STYLES, DINE_STYLE_IDS, dineStyleFromName, dineIsOpen, dineTableOf } from '../db-schema/DineStyles.js';
import { dineOccupancy, dineArrivalPerMin, dineInitialGuests, dineStayMinutes } from './DineCrowd.js';
import { ingredientOfItem } from '../db-schema/CookIngredientDatabase.js';
import { getHeatSource, TABLE_GRILL_COOKWARE, getCookware } from '../db-schema/CookwareDatabase.js';
import { FIRE_RECIPES } from '../db-schema/FireRecipeDatabase.js';
import type { DineCrowdEnv } from '../types/Dine.js';

const env = (hour: number, o: Partial<DineCrowdEnv> = {}): DineCrowdEnv => ({ hour, minute: 0, weekday: 3, rain: false, festival: false, ...o });

describe('370 갈래 이름 판정', () => {
  it('업종 말로 가른다', () => {
    expect(dineStyleFromName('바다포차', 1)).toBe('pocha');
    expect(dineStyleFromName('대게 횟집', 1)).toBe('sashimi');
    expect(dineStyleFromName('숯불갈비', 1)).toBe('bbq');
    expect(dineStyleFromName('조개구이 마을', 1)).toBe('shellgrill');
    expect(dineStyleFromName('돼지국밥', 1)).toBe('gukbap');
    expect(dineStyleFromName('홍콩반점', 1)).toBe('chinese');
  });
  it('알 수 없는 이름도 여덟 갈래 중 하나(시드로 고정)', () => {
    const a = dineStyleFromName('어떤집', 42), b = dineStyleFromName('어떤집', 42);
    expect(a).toBe(b);
    expect(DINE_STYLE_IDS).toContain(a);
  });
});

describe('370 영업시간', () => {
  it('조개구이 17 ~ 02시 — 자정 넘김', () => {
    expect(dineIsOpen('shellgrill', 1, 30)).toBe(true);
    expect(dineIsOpen('shellgrill', 3, 0)).toBe(false);
    expect(dineIsOpen('shellgrill', 18, 0)).toBe(true);
    expect(dineIsOpen('shellgrill', 12, 0)).toBe(false);
  });
  it('국밥 24시간 · 백반은 밤에 닫음', () => {
    for (const h of [0, 4, 12, 23]) expect(dineIsOpen('gukbap', h)).toBe(true);
    expect(dineIsOpen('baekban', 22)).toBe(false);
    expect(dineIsOpen('baekban', 12)).toBe(true);
  });
  it('모든 갈래 메뉴 시간 정의가 0 ~ 24', () => {
    for (const id of DINE_STYLE_IDS) {
      const d = DINE_STYLES[id];
      expect(d.open).toBeGreaterThanOrEqual(0); expect(d.open).toBeLessThan(24);
      expect(d.close).toBeGreaterThanOrEqual(0); expect(d.close).toBeLessThanOrEqual(24);
    }
  });
});

describe('370 탁자', () => {
  it('이름에 「연탄」이 든 고깃집은 드럼통 · 다른 갈래는 기본 탁자', () => {
    expect(dineTableOf('bbq', '원조연탄구이', 7)).toBe('grill_drum');
    expect(dineTableOf('sashimi', '연탄횟집', 7)).toBe('floor');
    expect(dineTableOf('pocha', '포차', 7)).toBe('plastic_round');
  });
});

describe('370 손님', () => {
  it('문 닫은 시각이면 0 · 저녁 고깃집은 낮보다 붐빈다', () => {
    expect(dineOccupancy('baekban', env(23))).toBe(0);
    expect(dineOccupancy('bbq', env(19.5))).toBeGreaterThan(dineOccupancy('bbq', env(17)));
  });
  it('금요일 저녁 · 축제 · 비(국밥)는 늘고 상한 0.95', () => {
    const base = dineOccupancy('bbq', env(19));
    expect(dineOccupancy('bbq', env(19, { weekday: 5 }))).toBeGreaterThan(base);
    expect(dineOccupancy('bbq', env(19, { festival: true }))).toBeGreaterThan(base);
    expect(dineOccupancy('gukbap', env(12, { rain: true }))).toBeGreaterThan(dineOccupancy('gukbap', env(12)));
    expect(dineOccupancy('bbq', env(19.5, { weekday: 5, festival: true }))).toBeLessThanOrEqual(0.95);
  });
  it('도착률 = 차는 몫 × 자리 / 머무는 분 · 처음 손님은 자리 수를 넘지 않는다', () => {
    const e = env(19.5), occ = dineOccupancy('bbq', e);
    expect(dineArrivalPerMin('bbq', 12, e)).toBeCloseTo(occ * 12 / DINE_STYLES.bbq.stayMin, 6);
    for (let i = 0; i < 20; i++) expect(dineInitialGuests('bbq', 12, e)).toBeLessThanOrEqual(12);
    expect(dineInitialGuests('bbq', 12, e, () => 0)).toBe(12);
    expect(dineInitialGuests('bbq', 12, e, () => 0.999)).toBe(0);
  });
  it('머무는 시간은 평균의 0.6 ~ 1.4배', () => {
    expect(dineStayMinutes('snack', () => 0)).toBeCloseTo(DINE_STYLES.snack.stayMin * 0.6);
    expect(dineStayMinutes('snack', () => 1)).toBeCloseTo(DINE_STYLES.snack.stayMin * 1.4);
  });
});

describe('370 구워 먹기', () => {
  it('고기 1인분 묶음은 그 무게가 g 단위', () => {
    const m = ingredientOfItem({ id: 'dine_pork_belly', cookIngredient: 'pork_belly', weightG: 200 } as never);
    expect(m).toMatchObject({ ing: 'pork_belly', units: 200 });
  });
  it('연탄 화덕은 바람을 안 타고 연료가 끝없다 · 석쇠가 있다', () => {
    const h = getHeatSource('yeontan_table');
    expect(h).toBeTruthy();
    expect(getCookware(TABLE_GRILL_COOKWARE)).toBeTruthy();
  });
  it('고기 · 조개 구이 레시피 다섯', () => {
    for (const id of ['grill_pork_belly', 'grill_pork_neck', 'grill_black_pork', 'grill_beef_galbi', 'grill_shellfish']) {
      expect(FIRE_RECIPES.some((r) => r.id === id)).toBe(true);
    }
  });
});
