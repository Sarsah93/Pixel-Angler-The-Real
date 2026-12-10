/**
 * @file BottomSubstrate.ts
 * @description 378차(입질 감사 F08) — 바닥 질 셋(바위 · 모래 · 진흙).
 *
 * 바위(여)는 지금처럼 낚시터 `snagRisk`가 정하는 해저 프로필(`SeabedProfile.isRockAt`)이 가른다.
 * 이 표는 **바위가 아닌 바닥**이 모래인지 진흙인지를 정한다 — 출조 구역마다 진흙 몫(0~1).
 * 근거: 각 구역 설명(「모래 · 펄 · 여밭 혼재」 · 「바닥 펄」) · 바다의 일반 지형(서해 갯벌 · 동해 모래 · 제주 · 울릉 화산암).
 * 근사값이다 — 실측 퇴적물 지도로 바꿀 자리는 이 표 하나다.
 *
 * 그림(화면 바닥 색)은 이번에 바꾸지 않는다 — 입질 판정만 읽는다.
 */

import { seaOf, type SeaKey } from './SpeciesPresence.js';

/** 바닥 갈래 — `inReef`가 참이면 'reef' */
export type BottomKind = 'reef' | 'sand' | 'mud';

/** 출조 구역 id → 바위 아닌 바닥 가운데 진흙 몫(0~1) */
export const AREA_MUD_SHARE: Readonly<Record<string, number>> = Object.freeze({
  sokcho_area_sokchohang: 0.15,        // 동해 모래 해변 · 내항만 조금 펄
  busan_area_gamcheon_west: 0.45,      // 상항 물골 — 가라앉은 펄
  busan_area_gamcheon_east: 0.45,
  busan_area_amnam: 0.4,               // 「모래 · 펄 · 여밭 혼재」
  busan_area_namhang: 0.6,             // 안벽 · 탁한 물
  busan_area_baekunpo: 0.3,
  ulsan_area_bangeojin: 0.25,
  pohang_area_guryongpo: 0.25,
  geoje_area_jisepo: 0.45,             // 「안쪽 모래 · 펄 바닥」
  geoje_area_haegeumgang: 0.15,        // 갯바위 · 급심
  yeosu_area_guhang: 0.55,             // 남해 내만 — 갈치 · 주꾸미
  taean_area_anheung: 0.7,             // 서해 — 물 빠지면 갯벌
  taean_area_manripo: 0.2,             // 긴 모래 해변
  incheon_area_yeonan: 0.85,           // 「바닥 펄」 · 조차 9m
  jeju_area_dodu: 0.05,                // 화산암 · 모래 조금
  jeju_area_moseulpo: 0.05,
  jeju_area_seogwipo: 0.05,
  ulleungdo_area_dodong: 0.05,
  dokdo_area_dongdo: 0.05,
});

/** 구역 표에 없을 때 — 바다마다 기본 진흙 몫 */
const SEA_MUD_SHARE: Readonly<Record<SeaKey, number>> = Object.freeze({
  west: 0.7, south: 0.4, east: 0.15, jeju: 0.05, ulleung: 0.05,
});

/** 그 자리(구역 · 지역)의 진흙 몫 */
export function mudShareOf(areaId: string | undefined | null, regionId: string | undefined | null): number {
  const a = areaId ? AREA_MUD_SHARE[areaId] : undefined;
  return a ?? SEA_MUD_SHARE[seaOf(regionId)];
}

/** 바닥 조각 길이(m) — 이만큼씩 모래 · 진흙이 번갈아 깔린다(같은 자리에 던지면 늘 같은 바닥) */
export const BOTTOM_PATCH_M = 4;

/** 문자열 해시(FNV-1a) → 0~1 */
function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h >>> 0) / 0x100000000;
}

/**
 * 바위가 아닌 바닥이 모래인지 진흙인지 — 구역 · 던진 거리 조각으로 결정적으로 정한다.
 * @param distM 던진 거리(m) — `BOTTOM_PATCH_M` 조각마다 한 번 굴린다
 */
export function softBottomKindAt(areaId: string | undefined | null, regionId: string | undefined | null, distM: number): 'sand' | 'mud' {
  const share = mudShareOf(areaId, regionId);
  if (share <= 0) return 'sand';
  if (share >= 1) return 'mud';
  const patch = Math.floor(Math.max(0, distM) / BOTTOM_PATCH_M);
  return hash01(`${areaId ?? regionId ?? ''}#${patch}`) < share ? 'mud' : 'sand';
}
