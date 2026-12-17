/**
 * @file DishEffects.ts
 * @description 404차 — 요리 한 그릇이 먹을 때 거는 음식 효과.
 *  주재료로 갈리는 레시피는 개체(`dishInstance.result.effects`)가, 고정 레시피(전복죽 · 지역 요리 · 석쇠 고기 · 조개구이)는
 *  core `fixedDishEffects`가 정한다(같은 문턱 — 탄 것은 없고 완성 직후 종합 완성도 60 이상).
 */

import { getFireRecipe, fixedDishEffects, type FoodEffectDef } from '@tra/core';
import type { InvItem } from '../store/InventoryStore.js';

export function dishEffectsOf(item: Pick<InvItem, 'dish' | 'dishInstance'>): FoodEffectDef[] {
  if (item.dishInstance) return item.dishInstance.result.effects;
  if (!item.dish) return [];
  const r = getFireRecipe(item.dish.recipeId);
  return r ? fixedDishEffects(r, item.dish) : [];
}
