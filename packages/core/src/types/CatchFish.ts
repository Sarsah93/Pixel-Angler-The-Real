/**
 * @file CatchFish.ts
 * @description 412 — 잡은 것 한 마리의 꼴. 가방 · 쿨러 · 살림통 · 살림망 · 관상 수조 · 보관 수조가 모두 이 한 벌을 옮겨 든다.
 *
 * 통마다 필드를 손으로 옮겨 적던 때는 옮길 때마다 산지 · 상처 · 거래품 표식이 하나씩 빠졌다.
 * 꼬리표를 더할 때는 `CatchTags`와 `TAG_KEYS`만 고친다 — 빠뜨리면 타입이 막는다.
 */

import type { CatchMethod } from './Story.js';
import type { GaffMark } from '../rules/LandingGear.js';

/** 옮겨 다녀도 남아야 하는 꼬리표 */
export interface CatchTags {
  /** 어획 경로 */
  catchMethod?: CatchMethod;
  /** 잡은 지역(지역 특산) — 없으면 옛 세이브라 특산이 아니다 */
  originRegion?: string;
  /** 갸프로 찍은 자리 — 값이 내린다 */
  gaffMark?: GaffMark;
  /** 성향 · 바늘 걸린 자리 */
  pers?: string;
  hookPos?: string;
  /** 비늘이 벗겨진 정도(남은 0 ~ 100) — 50 아래면 값이 내린다 */
  scuff?: number;
  /** 패류독소 채취 금지 기간에 캔 조개류 — 먹으면 탈이 난다 */
  toxin?: boolean;
  /** 거래로 받은 개체 — 「직접 마련한 것만」 의뢰에서 빠진다 */
  traded?: boolean;
}

export interface CatchFish extends CatchTags {
  speciesId: string;
  nameKo: string;
  lengthCm: number;
  weightG: number;
  sex: 'M' | 'F';
  /** 실사 그림 텍스처 키 */
  iconTexture?: string;
  /** 갯것으로 잡은 개체(조례상 팔 수 없음) — 어종 id로 든 돌문어는 id만으로 가를 수 없다 */
  forage?: boolean;
}

const TAG_KEYS: Readonly<Record<keyof CatchTags, true>> = {
  catchMethod: true, originRegion: true, gaffMark: true, pers: true, hookPos: true, scuff: true, toxin: true, traded: true,
};

/** 꼬리표만 뽑는다 — 없는 것은 싣지 않는다 */
export function catchTagsOf(src: CatchTags): CatchTags {
  return Object.fromEntries((Object.keys(TAG_KEYS) as (keyof CatchTags)[])
    .filter((k) => src[k] !== undefined && src[k] !== false).map((k) => [k, src[k]])) as CatchTags;
}

/** 한 마리만 뽑는다 — 통이 덧붙인 신선도 · 넣은 시각 따위는 두고 간다 */
export function catchFishOf(src: CatchFish): CatchFish {
  return {
    speciesId: src.speciesId, nameKo: src.nameKo, lengthCm: src.lengthCm, weightG: src.weightG, sex: src.sex,
    ...(src.iconTexture ? { iconTexture: src.iconTexture } : {}), ...(src.forage ? { forage: true } : {}), ...catchTagsOf(src),
  };
}
