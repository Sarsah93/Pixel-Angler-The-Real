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

/** 380(4) — 물가 띠(드러나는 갯벌)에서 씨앗(만조 물가) 바닥을 그대로 물려받는 띠 수 */
export const INTERTIDAL_SEED_BANDS = 2;
/** 380(4) — 띠 바닥을 굴리는 덩어리 크기(칸) — 이만큼씩 펄 · 바위가 뭉쳐 깔린다 */
export const INTERTIDAL_PATCH_TILES = 6;

/**
 * 380(4) — 물가 띠 칸의 바닥 종류(1 무른 바닥 · 2 바위 · 3 섞임).
 * 만조 물가에서 `INTERTIDAL_SEED_BANDS` 띠까지는 맞닿은 땅(씨앗)을 그대로 따르고, 그 바깥은 그 자리의 진흙 몫(`mudShareOf` — 입질 바닥과 같은 값)만큼
 * 덩어리째 무른 바닥(펄 · 모래)으로 바뀐다 — 서해 갯바위 앞도 조금만 나가면 펄이다(사용자 결정 「바위 앞에서 펄로 바뀌는 띠」).
 * @param key 지역 키(같은 지역 · 같은 칸이면 늘 같은 바닥)
 */
export function intertidalKindAt(seedKind: number, band: number, mudShare: number, c: number, r: number, key: string): number {
  if (seedKind === 1 || band <= INTERTIDAL_SEED_BANDS || mudShare <= 0) return seedKind;
  const p = INTERTIDAL_PATCH_TILES;
  return hash01(`${key}#${Math.floor(c / p)},${Math.floor(r / p)}`) < mudShare ? 1 : seedKind;
}
