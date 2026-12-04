/**
 * @file FlowerItems.ts
 * @description 356차 — 꺾은 들꽃의 가방 틀(아이템 id = core 종 id `flower_<이름>`).
 *
 * - 분류 「기타」 · 소분류 「들꽃」(무게 20g — core `CarryWeight`) · 한 칸에 겹친다.
 * - 시든다: condProfile 'flower'(싱싱함 36시간 → 조금 시듦 24시간 → 시듦 12시간 → 말라 버림 = 실제 사흘 · 꺼 둔 동안은 멈춤).
 * - 그림: 가방 · 도감은 `flowerimg_<id>`(356 B — Gemini 한 송이 카드). 없으면 필드 꽃핀 포기 그림(`flora_<id>_bloom`).
 */
import { WILD_FLOWER_DATABASE, wildFlowerOf } from '@tra/core';
import type { InvItemTemplate } from '../store/InventoryStore.js';

/** 들꽃 가방 소분류 */
export const FLOWER_SUB = '들꽃';

/** 가방 아이콘 텍스처 키(카드 그림) */
export function flowerIconKey(id: string): string { return `flowerimg_${id}`; }

/** id → 들꽃 가방 틀(들꽃이 아니면 null) */
export function flowerItemTemplate(id: string): InvItemTemplate | null {
  const sp = wildFlowerOf(id);
  if (!sp) return null;
  return {
    id: sp.id, name: sp.nameKo, icon: '', iconTexture: flowerIconKey(sp.id),
    category: 'etc', subCategory: FLOWER_SUB, basePrice: sp.basePrice, equippable: false,
    condition: 'fresh', condProfile: 'flower',
  };
}

/** 356 C — 꽃다발 · 압화 소분류 */
export const BOUQUET_SUB = '꽃다발';
export const PRESSED_SUB = '압화';
/** 꽃다발 하나에 드는 송이 수 */
export const BOUQUET_STEMS = 3;

/** 356 C — 꽃다발(같은 꽃 세 송이 · 시든다 — 송이와 같은 시계) · 압화(시들지 않는다) 틀 */
export function flowerFormTemplate(id: string): InvItemTemplate | null {
  const m = /^(bouquet|pressed)_(flower_[a-z]+)$/.exec(id.split('#')[0]!);
  const sp = m ? wildFlowerOf(m[2]!) : undefined;
  if (!m || !sp) return null;
  if (m[1] === 'bouquet') {
    return {
      id: `bouquet_${sp.id}`, name: `${sp.nameKo} 꽃다발`, icon: '', iconTexture: flowerIconKey(sp.id),
      category: 'etc', subCategory: BOUQUET_SUB, basePrice: Math.round(sp.basePrice * BOUQUET_STEMS * 1.2), equippable: false,
      condition: 'fresh', condProfile: 'flower',
    };
  }
  return {
    id: `pressed_${sp.id}`, name: `${sp.nameKo} 압화`, icon: '', iconTexture: `pressedimg_${sp.id}`,
    category: 'etc', subCategory: PRESSED_SUB, basePrice: Math.round(sp.basePrice * 2), equippable: false,
  };
}

/** 들꽃 가방 틀 전부(도감 · 위키 · dev 지급) — 생화 · 꽃다발 · 압화 */
export const FLOWER_ITEM_TEMPLATES: InvItemTemplate[] = WILD_FLOWER_DATABASE.flatMap((f) => [
  flowerItemTemplate(f.id)!, flowerFormTemplate(`bouquet_${f.id}`)!, flowerFormTemplate(`pressed_${f.id}`)!,
]);
