/**
 * @file FlowerGifts.ts
 * @description 356차 — 꽃 선물 반응. 생화(`flower_*`) · 꽃다발(`bouquet_*` — 같은 꽃 세 송이) · 압화(`pressed_*`)는 일반 선물 표보다 먼저 꽃 취향 표를 본다.
 *
 *  - 좋아하는 꽃 → 「아주 좋아함」 · 싫어하는 꽃 → 「싫어함」 · 그 밖 → 「보통」(꽃 말).
 *  - 꽃다발은 우호도 1.5배(좋은 반응일 때만 — 싫은 꽃을 세 송이 묶어도 더 싫어하지는 않는다).
 *  - 알레르기는 「싫어함」 말을 하지만 우호도는 그대로(0) — 수첩에 까닭이 적힌다.
 *  - 압화는 생화와 같은 반응이다(시들지 않는 꽃 — 사용자 결정).
 */
import type { GiftReaction, FlowerDislikeWhy } from '../types/Gift.js';
import { flowerPrefOf } from '../db-schema/NpcFlowerPrefs.js';
import { wildFlowerOf } from '../db-schema/WildFlowerDatabase.js';
import { GIFT_AFFINITY } from './Gifts.js';

/** 꽃 아이템의 갈래 */
export type FlowerGiftForm = 'fresh' | 'bouquet' | 'pressed';

/** 아이템 id → 꽃 종 · 갈래(꽃이 아니면 null) — 개체 번호(`#n`)는 뗀다 */
export function flowerGiftOf(itemId: string): { speciesId: string; form: FlowerGiftForm } | null {
  const id = itemId.split('#')[0]!;
  const m = /^(bouquet_|pressed_)?(flower_[a-z]+)$/.exec(id);
  if (!m || !wildFlowerOf(m[2]!)) return null;
  return { speciesId: m[2]!, form: m[1] === 'bouquet_' ? 'bouquet' : m[1] === 'pressed_' ? 'pressed' : 'fresh' };
}

/** 꽃다발 우호도 배율 */
export const BOUQUET_AFFINITY_MULT = 1.5;

/** 무관심한 사람이 꽃을 받을 때의 말 */
export const FLOWER_NEUTRAL_LINE: readonly [string, string] = ['꽃이네요. 고마워요. 어디 꽂아 둘게요.', 'Flowers. Thank you. I\'ll put them somewhere.'];
/** 좋아하는 꽃인데 그 사람 말이 없을 때 */
const FLOWER_LOVE_LINE: readonly [string, string] = ['이 꽃 좋아해요. 어떻게 알았어요?', 'I love this flower. How did you know?'];

export interface FlowerGiftResult {
  reaction: GiftReaction;
  /** 우호도 변화(칭호 배율 전) */
  affinity: number;
  line: readonly [string, string];
  why?: FlowerDislikeWhy;
  /** 수첩에 적힐 까닭(싫어함) */
  noteKo?: string;
  noteEn?: string;
}

/** 꽃 선물 반응 */
export function flowerGiftReaction(npcId: string, speciesId: string, form: FlowerGiftForm): FlowerGiftResult {
  const p = flowerPrefOf(npcId);
  const mult = form === 'bouquet' ? BOUQUET_AFFINITY_MULT : 1;
  const hates = p?.dislikes === 'all' || (Array.isArray(p?.dislikes) && p!.dislikes.includes(speciesId));
  if (p && hates) {
    return {
      reaction: 'dislike', affinity: p.why === 'allergy' ? 0 : GIFT_AFFINITY.dislike,
      line: p.dislikeLine ?? ['…이 꽃은 좀.', '…Not this flower.'], why: p.why, noteKo: p.noteKo, noteEn: p.noteEn,
    };
  }
  if (p && p.loves.includes(speciesId)) return { reaction: 'love', affinity: GIFT_AFFINITY.love * mult, line: p.loveLine ?? FLOWER_LOVE_LINE };
  return { reaction: 'neutral', affinity: GIFT_AFFINITY.neutral * mult, line: FLOWER_NEUTRAL_LINE };
}
