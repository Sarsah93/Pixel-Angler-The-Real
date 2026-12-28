/**
 * @file CatchRank.ts
 * @description 413 — 낚은 고기 한 마리가 이 사람에게 어떤 고기인가 — 처음 만남 · 큰 고기 · 내 기록.
 *
 * 「크다」는 어종마다 다르다. 게임의 크기 분포로 뽑은 표(`CatchRankTable`)의 상위 5% · 0.5%를 쓴다 — 표는 고정이라
 * 좋은 물때와 장비를 고른 사람이 더 자주 큰 고기를 만난다.
 */

import { ORACLE_FISH_DB } from '../simulation/FishSpawningOracle.js';
import { CATCH_RANK_TABLE, type CatchRankRow } from './CatchRankTable.js';
import { seaOf } from './SpeciesPresence.js';

/** 기록을 세기 시작하는 마릿수 — 두 번째 마리는 둘 중 하나가 기록이라 축하가 흔해진다 */
const RECORD_FROM_NTH = 3;

export function catchRankRow(speciesId: string, regionId: string): CatchRankRow | null {
  const t = CATCH_RANK_TABLE[speciesId];
  return t ? t[seaOf(regionId)] ?? t.any : null;
}

export interface CatchMark {
  speciesId: string;
  lengthCm: number;
  regionId: string;
  first: boolean;
  /** 0 = 보통 · 1 = 상위 5% · 2 = 상위 0.5% */
  big: 0 | 1 | 2;
  /** 내 기록을 넘었으면 옛 기록(cm) */
  from?: number;
}

export type CatchStamp = 'first' | 'big' | 'record';

/**
 * @param prevCm 이 고기를 적기 전의 내 최고 기록(없으면 undefined)
 * @param prevCount 이 고기를 적기 전에 낚은 같은 어종 수
 * @returns 축하할 것이 없거나 놓아줘야 하는 크기면 null
 */
export function catchMark(speciesId: string, lengthCm: number, regionId: string, prevCm: number | undefined, prevCount: number): CatchMark | null {
  const min = ORACLE_FISH_DB.find((f) => f.speciesId === speciesId)?.legalMinCm;
  if (min !== undefined && lengthCm <= min) return null;
  const row = catchRankRow(speciesId, regionId);
  const first = prevCount === 0 && prevCm === undefined;
  const big = !row ? 0 : lengthCm >= row[4] ? 2 : lengthCm >= row[3] ? 1 : 0;
  const record = prevCm !== undefined && prevCount + 1 >= RECORD_FROM_NTH && lengthCm > prevCm && !!row && lengthCm > row[0];
  if (!first && !big && !record) return null;
  return { speciesId, lengthCm, regionId, first, big, ...(record ? { from: prevCm } : {}) };
}

/** 기록지 도장 하나 — 처음 만남 > 큰 고기 > 내 기록 */
export function catchStampOf(m: CatchMark | null | undefined): CatchStamp | null {
  if (!m) return null;
  return m.first ? 'first' : m.big ? 'big' : 'record';
}

/** 사람들이 부르는 크기 — 「7짜」 · 작은 고기와 다리로 재는 것은 「24cm」 · 1m가 넘으면 「2미터 10짜리」 */
export function sizeWordKo(speciesId: string, lengthCm: number): string {
  const ceph = ORACLE_FISH_DB.find((f) => f.speciesId === speciesId)?.bodyForm === 'cephalopod';
  if (lengthCm < 30 || ceph) return `${Math.round(lengthCm)}cm`;
  if (lengthCm < 100) return `${Math.floor(lengthCm / 10)}짜`;
  const m = Math.floor(lengthCm / 100), rest = Math.floor((lengthCm % 100) / 10) * 10;
  return rest ? `${m}미터 ${rest}짜리` : `${m}미터짜리`;
}
