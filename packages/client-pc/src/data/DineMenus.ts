/**
 * @file DineMenus.ts
 * @description 370차 식당 갈래별 메뉴(사용자 결정 「추천대로」) — 갈래마다 4 ~ 7가지 · 회는 횟집에서만.
 *
 * - 고깃집 · 조개구이집은 **날것을 1인분으로 팔고** 손님이 탁자 연탄 석쇠에 직접 굽는다(「구워 먹기」 — `TableGrill`).
 *   고기 아이템은 g 재료 묶음(`weightG` = 1인분 무게 · `cookIngredient`) — 불요리 레시피 `grill_pork_belly` 등.
 * - 다 된 음식(국밥 · 짜장면 …)의 허기 · 수분은 core `FoodNutrition`에서, 체력 · 피로는 `ItemVitals`에서 온다.
 * - 쌈 채소 = 상추 · 깻잎 한 바구니(`ssam`) — 텃밭 상추 9종 · 깻잎도 같은 재료라 집에서 기른 것을 들고 와도 된다.
 * - 흑돼지는 제주에서만 판다(`dineMenu(…, region)`).
 */

import type { DineStyle } from '@tra/core';
import type { InvItemTemplate } from '../store/InventoryStore.js';
import { ITEM_ART_BY_ID } from './ItemArtManifest.js';

type Entry = InvItemTemplate & { price: number; maxPerPurchase: number; desc: string };

/** 다 된 음식 한 그릇 · 한 접시 */
const M = (id: string, name: string, icon: string, price: number, desc: string, sub = '가공품'): Entry => ({
  id, name, icon: '', iconTexture: ITEM_ART_BY_ID[id] ?? `px:${icon}`, category: 'food', subCategory: sub,
  basePrice: Math.round(price * 0.82), price, maxPerPurchase: 3, equippable: false, desc,
});

/** 탁자에서 구울 날것(1인분) — 신선도 있음 · g 재료 */
const RAW = (id: string, name: string, icon: string, price: number, weightG: number, cookIngredient: string, desc: string): Entry => ({
  id, name, icon: '', iconTexture: ITEM_ART_BY_ID[id] ?? `px:${icon}`, category: 'food', subCategory: '식자재',
  basePrice: Math.round(price * 0.82), price, maxPerPurchase: 4, equippable: false, desc,
  condition: 'fresh', weightG, cookIngredient,
});

export const DINE_ITEMS = {
  // ── 횟집 ──
  dine_mulhoe: M('dine_mulhoe', '물회', 'it_dish_stew_clear', 13000, '살얼음 육수에 회 · 채소 · 국수. 더운 날 바닷가의 한 그릇.'),
  dine_hoedeopbap: M('dine_hoedeopbap', '회덮밥', 'it_dish_porridge', 12000, '밥 위에 회와 채소 · 초고추장.'),
  // ── 고깃집(날것 — 탁자에서 굽는다) ──
  dine_pork_belly: RAW('dine_pork_belly', '생삼겹살 1인분 (200g)', 'it_dish_grill', 15000, 200, 'pork_belly', '연탄 석쇠에 직접 굽는다.'),
  dine_pork_neck: RAW('dine_pork_neck', '목살 1인분 (200g)', 'it_dish_grill', 15000, 200, 'pork_neck', '두툼하게 썬 목살. 탁자 석쇠에 굽는다.'),
  dine_black_pork: RAW('dine_black_pork', '흑돼지 1인분 (200g)', 'it_dish_grill', 19000, 200, 'black_pork', '껍질째 두껍게 썬 제주 흑돼지.'),
  dine_beef_galbi: RAW('dine_beef_galbi', '양념 소갈비 1인분 (250g)', 'it_dish_grill', 32000, 250, 'beef_galbi', '간장 양념에 재운 소갈비. 간이 되어 있다.'),
  dine_ssam: { ...M('dine_ssam', '쌈 채소 한 바구니', 'it_veg', 2000, '상추 · 깻잎. 구이에 곁들이면 한 끼가 든든해진다.', '식자재'), condition: 'fresh', cookIngredient: 'ssam' } as Entry,
  dine_doenjang: M('dine_doenjang', '된장찌개', 'it_dish_stew_red', 5000, '고기 먹고 마지막에 밥 한 공기와.'),
  dine_naengmyeon: M('dine_naengmyeon', '물냉면', 'it_dish_stew_clear', 8000, '고깃집 후식 냉면.'),
  // ── 조개구이집 ──
  dine_shell_platter: RAW('dine_shell_platter', '조개 모둠 (600g)', 'it_dish_grill', 30000, 600, 'clam', '가리비 · 대합 · 키조개. 탁자 석쇠에 올린다.'),
  dine_jogaetang: M('dine_jogaetang', '조개탕', 'it_dish_stew_clear', 10000, '맑게 끓인 조개 국물.'),
  // ── 국밥집 ──
  dine_dwaeji_gukbap: M('dine_dwaeji_gukbap', '돼지국밥', 'it_dish_stew_clear', 9000, '뽀얀 국물에 밥을 말아 먹는다.'),
  dine_haejangguk: M('dine_haejangguk', '해장국', 'it_dish_stew_red', 9000, '새벽 뱃일 끝나고 먹는 한 그릇.'),
  dine_sundae: M('dine_sundae', '순대 한 접시', 'it_food_box', 9000, '찹쌀순대 · 머리 고기 · 내장.'),
  // ── 백반집 ──
  dine_baekban: M('dine_baekban', '백반 정식', 'it_food_box', 9000, '밥 · 국 · 반찬 여섯 가지. 그날 들어온 것으로.'),
  dine_kimchi_jjigae: M('dine_kimchi_jjigae', '김치찌개', 'it_dish_stew_red', 8000, '묵은지로 끓인 찌개.'),
  // ── 포장마차 ──
  dine_eomuktang: M('dine_eomuktang', '어묵탕', 'it_dish_stew_clear', 13000, '큰 냄비에 어묵 · 무 · 꼬치. 둘이 나눠 먹는다.'),
  dine_gyeranmari: M('dine_gyeranmari', '계란말이', 'it_food_box', 10000, '두툼하게 만 계란말이.'),
  // ── 중식당 ──
  dine_jjajang: M('dine_jjajang', '짜장면', 'it_dish_stirfry', 7000, '춘장에 볶은 짜장. 빨리 나온다.'),
  dine_jjamppong: M('dine_jjamppong', '짬뽕', 'it_dish_stew_red', 9000, '해물을 넣은 얼큰한 국물.'),
  dine_tangsuyuk: M('dine_tangsuyuk', '탕수육 (소)', 'it_dish_stirfry', 18000, '튀긴 돼지고기에 새콤달콤한 소스.'),
  // ── 분식 · 간식 ──
  dine_tteokbokki: M('dine_tteokbokki', '떡볶이', 'it_dish_stirfry', 5000, '고추장 떡볶이 한 접시.'),
  dine_gimbap: M('dine_gimbap', '김밥 한 줄', 'it_food_box', 3500, '들고 나가 먹기 좋다.'),
  dine_chicken: M('dine_chicken', '후라이드 치킨 반 마리', 'it_food_box', 12000, '바삭하게 튀긴 닭.'),
} satisfies Record<string, Entry>;

/** 식자재마트 — 캠핑 불요리용 삼겹살(370) */
export const MART_PORK_BELLY: Entry = RAW('cook_pork_belly', '삼겹살 (300g)', 'it_dish_grill', 9500, 300, 'pork_belly', '석쇠 · 팬에 굽는다. 냉장고에 두면 오래간다.');

/** 갈래별 진열 차례 — 앞의 것이 대표 메뉴 */
const MENU_IDS: Record<DineStyle, string[]> = {
  sashimi: ['shop_assorted_sashimi_small', 'shop_black_sea_bream_sashimi_small', 'dine_mulhoe', 'dine_hoedeopbap', 'shop_meal_soup'],
  bbq: ['dine_pork_belly', 'dine_pork_neck', 'dine_black_pork', 'dine_beef_galbi', 'dine_ssam', 'dine_doenjang', 'dine_naengmyeon'],
  shellgrill: ['dine_shell_platter', 'shop_meal_eel', 'dine_jogaetang', 'shop_soju'],
  gukbap: ['dine_dwaeji_gukbap', 'dine_haejangguk', 'dine_sundae'],
  baekban: ['dine_baekban', 'shop_meal_grilled', 'dine_kimchi_jjigae', 'dine_doenjang', 'shop_meal_abalone'],
  pocha: ['dine_eomuktang', 'dine_gyeranmari', 'shop_anju', 'shop_soju', 'shop_makgeolli'],
  chinese: ['dine_jjajang', 'dine_jjamppong', 'dine_tangsuyuk'],
  snack: ['dine_tteokbokki', 'dine_gimbap', 'dine_chicken'],
};

/** 갈래의 진열 — 옛 식당 · 주점 품목은 `legacy`(그 카탈로그의 항목)에서 찾는다 · 흑돼지는 제주만 */
export function dineMenu<T extends InvItemTemplate>(style: DineStyle, legacy: (id: string) => T | undefined, region?: string): (T | Entry)[] {
  const out: (T | Entry)[] = [];
  for (const id of MENU_IDS[style]) {
    if (id === 'dine_black_pork' && region && !region.startsWith('jeju')) continue;
    const e = (DINE_ITEMS as Record<string, Entry>)[id] ?? legacy(id);
    if (e) out.push(e);
  }
  return out;
}

/** 370차 — 손님이 구운 것을 사 가는가(조개구이집 「상차림 값」) */
export const SHELLGRILL_TABLE_FEE = 4000;

/** 지도 카드 「파는 것」 한 줄 — 갈래의 대표 메뉴 셋(이름의 괄호 · 1인분 표기는 뗀다) */
export function dineGoodsLine(style: DineStyle, region?: string): string {
  const names = MENU_IDS[style].filter((id) => !(id === 'dine_black_pork' && region && !region.startsWith('jeju')))
    .map((id) => (DINE_ITEMS as Record<string, Entry>)[id]?.name ?? LEGACY_NAME[id] ?? '')
    .filter(Boolean).slice(0, 3).map((n) => n.replace(/\s*\(.*\)$/, '').replace(/\s*1인분$/, ''));
  return names.join(', ');
}
/** 옛 식당 · 주점 품목 이름(지도 카드용 — 카탈로그를 거꾸로 import하지 않는다) */
const LEGACY_NAME: Record<string, string> = {
  shop_assorted_sashimi_small: '모듬회', shop_black_sea_bream_sashimi_small: '감성돔 회', shop_meal_soup: '매운탕', shop_meal_eel: '장어구이',
  shop_meal_grilled: '생선구이 정식', shop_meal_abalone: '전복죽', shop_anju: '해물 안주', shop_soju: '소주', shop_makgeolli: '막걸리',
};
