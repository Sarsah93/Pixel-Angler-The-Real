/**
 * @file StoryObjectiveMatch.ts
 * @description 398차 — 어획(`catch`) 목표 판정을 core 순수 함수로(지역 조건 포함).
 *
 * 왜(387 「외출증」 점검 페이지 M5 · 사용자 결정 「정할 것 1 — 가」):
 *  - 「제주 대회 예선 · 결선」이라는 목표가 속초 · 울산 어디서 잡아도 셌다. 채집(`gather`)은 286차부터 지역 조건(`regionId`)을 봤는데
 *    어획 판정은 지역을 보지 않았다. 이야기가 말하는 바다와 판정이 같아야 한다.
 *  - 판정은 클라이언트 `StoryStore.match`에 있었다 — 조건이 하나 늘 때마다 시험 없이 커졌다. 조건 검사만 여기로 옮겨 core 시험이 잡는다.
 *
 * 규칙
 *  - 목표에 적힌 조건만 본다(없는 조건은 통과) — 옛 목표 · 옛 세이브는 그대로 센다.
 *  - 어긋난 첫 조건을 돌려준다 — 장소 · 지역만 어긋났으면 클라이언트가 「어디서 낚아야 인정되는지」를 알린다.
 */

import type { CatchMethod, StoryObjective, StorySpotKind } from '../types/Story.js';
import { seasonOfMonth, spotKindSatisfies } from '../types/Story.js';

/** 어획 한 건의 사실 — 클라이언트 어획 이벤트가 채운다 */
export interface CatchFacts {
  speciesId: string;
  lengthCm: number;
  /** 실제 달(1~12) — 철 판정 */
  month: number;
  method: CatchMethod;
  selfCaught: boolean;
  spotKind?: StorySpotKind;
  /** 잡은 지역(WorldMap 지역 id) — 없으면 지역 조건이 있는 목표는 세지 않는다 */
  regionId?: string;
}

/** 어긋난 조건 — 첫 번째 하나 */
export type CatchMiss = 'kind' | 'species' | 'size' | 'season' | 'method' | 'self' | 'region' | 'spot';

/** 지역 조건 — 목표에 지역이 없으면 어디서든 · 있으면 그 지역에서 한 것만 */
export function objectiveRegionOk(o: Pick<StoryObjective, 'regionId'>, regionId: string | undefined): boolean {
  return !o.regionId || o.regionId === regionId;
}

/** 이 어획이 이 목표를 채우지 못하는 첫 까닭 · 채우면 null */
export function catchObjectiveMiss(o: StoryObjective, ev: CatchFacts): CatchMiss | null {
  if (o.kind !== 'catch') return 'kind';
  if (o.speciesId && o.speciesId !== ev.speciesId) return 'species';
  if (o.minCm && ev.lengthCm < o.minCm) return 'size';
  if (o.season && !o.season.includes(seasonOfMonth(ev.month))) return 'season';
  if (o.method && o.method !== ev.method) return 'method';
  if (o.selfCaught && !ev.selfCaught) return 'self';
  if (!objectiveRegionOk(o, ev.regionId)) return 'region';
  // 149차 — 장소 조건(「방파제에서 낚기」) · 구멍치기는 방파제도 만족
  if (o.spotKind && !spotKindSatisfies(o.spotKind, ev.spotKind)) return 'spot';
  return null;
}

/** 이 어획이 이 목표를 채우는가 */
export function catchObjectiveMatches(o: StoryObjective, ev: CatchFacts): boolean {
  return catchObjectiveMiss(o, ev) === null;
}
