/**
 * @file ChumRecipeBook.ts
 * @description 407 — 밑밥 배합 수첩(사람에게 배운 배합 카드).
 *
 * 옛 밑밥 품질 탭 아래 「추천 배합」 글 다섯 줄(R11 · R15에 어긋남)을 카드로 바꿨다.
 *  - 국민 표준은 처음부터 안다.
 *  - 낚시점(낚시용품점 · 직판장 아님 — 가게 종류 `tackle`) 주인에게 바닥 경단을, 밑밥 감각이 늘면 표층 흩뿌림을 배운다.
 *  - 어촌계 공동작업을 마치면 계원에게 잡어 피하기를 배운다.
 * 배운 것은 GameState 깃발 `chumRecipe.<id>`(세이브 깃발 — 따로 저장하지 않는다).
 */
import { CHUM_RECIPES, type ChumRecipe } from '@tra/core';
import { GameState } from './GameState.js';

const FLAG = (id: string): string => `chumRecipe.${id}`;

/** 아는 배합(처음부터 + 배운 것) */
export function knownChumRecipes(): ChumRecipe[] {
  return CHUM_RECIPES.filter((r) => r.source === 'start' || GameState.getFlag(FLAG(r.id)));
}

/** 배합 하나를 배운다 — 처음 배웠으면 그 배합(알림용), 이미 알면 null */
export function learnChumRecipe(id: string): ChumRecipe | null {
  const r = CHUM_RECIPES.find((x) => x.id === id);
  if (!r || r.source === 'start' || GameState.getFlag(FLAG(id))) return null;
  GameState.setFlag(FLAG(id));
  return r;
}

/** 낚시점에 들렀다 — 처음이면 바닥 경단, 밑밥 감각이 한 단계 이상이면 표층 흩뿌림 */
export function learnAtTackleShop(): ChumRecipe | null {
  return learnChumRecipe('deep') ?? (GameState.profLevelOf('fish_chum') >= 1 ? learnChumRecipe('surface') : null);
}
