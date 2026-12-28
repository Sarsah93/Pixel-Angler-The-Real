/**
 * @file CatchRankTable.ts
 * @description 413 — 어종별 크기 기준(cm) — 상위 50 · 20 · 10 · 5 · 0.5%. 자동 생성(`tools/gen_catch_rank.mjs`) — 손으로 고치지 않는다.
 * `any` = 기본 · 바다 이름 = 그 바다에서만 다른 어종.
 */

import type { SeaKey } from './SpeciesPresence.js';

export type CatchRankRow = readonly [p50: number, p20: number, p10: number, p5: number, p05: number];

export const CATCH_RANK_TABLE: Readonly<Record<string, Readonly<{ any: CatchRankRow } & Partial<Record<SeaKey, CatchRankRow>>>>> = {
  stone_beakperch: { any: [48, 56, 61, 65, 74] },   // 돌돔
  spotted_knifejaw: { any: [52, 61, 66, 70, 81] },   // 강담돔
  amberjack: { any: [28, 41, 54, 65, 117] },   // 부시리
  red_seabream: { any: [35, 44, 51, 65, 89] },   // 참돔
  chub_mackerel: { any: [32, 36, 38, 40, 45] },   // 고등어
  horse_mackerel: { any: [25, 29, 31, 33, 38] },   // 전갱이
  rainbow_wrasse: { any: [18, 21, 22, 23, 26] },   // 용치놀래기
  grass_puffer: { any: [10, 12, 13, 13, 15] },   // 복섬
  tiger_puffer: { any: [40, 48, 52, 55, 63] },   // 참복어(자주복)
  conger_eel: { any: [57, 69, 75, 81, 94] },   // 붕장어
  yellowfin_goby: { any: [15, 18, 19, 20, 23] },   // 문절망둑
  surfperch: { any: [21, 24, 25, 26, 29] },   // 망상어
  scorpionfish: { any: [20, 23, 25, 27, 30] },   // 쏨뱅이
  fat_greenling: { any: [35, 42, 45, 48, 56] },   // 쥐노래미
  greenling: { any: [18, 21, 22, 23, 26] },   // 노래미
  golden_rockfish: { any: [21, 24, 26, 28, 31] },   // 황볼락
  blue_rockfish: { any: [20, 22, 24, 25, 28] },   // 청볼락
  black_rockfish: { any: [36, 42, 46, 49, 56] },   // 조피볼락(우럭)
  flatfish: { any: [52, 62, 68, 72, 84] },   // 광어(넙치)
  flounder: { any: [30, 35, 38, 40, 46] },   // 문치가자미
  frog_flounder: { any: [28, 32, 34, 36, 40] },   // 도다리
  starry_flounder: { any: [30, 36, 39, 42, 48] },   // 강도다리
  tonguefish: { any: [32, 37, 40, 42, 48] },   // 개서대
  pike_conger: { any: [71, 86, 93, 100, 117] },   // 갯장어
  pacific_saury: { any: [35, 38, 40, 42, 45] },   // 꽁치
  blackthroat_seaperch: { any: [30, 35, 38, 40, 46] },   // 눈볼대(금태)
  round_herring: { any: [18, 21, 22, 23, 26] },   // 눈퉁멸
  pacific_cod: { any: [48, 59, 69, 84, 109] },   // 태평양 대구
  korean_pomfret: { any: [17, 20, 21, 22, 25] },   // 덕대
  silver_pomfret: { any: [25, 29, 31, 33, 38] },   // 병어
  sandfish: { any: [18, 21, 22, 23, 26] },   // 도루묵
  black_scraper: { any: [23, 26, 28, 29, 33] },   // 말쥐치
  largescale_blackfish: { any: [30, 34, 36, 38, 43] },   // 벵에돔
  longtail_blackfish: { any: [38, 44, 47, 50, 56] },   // 긴꼬리벵에돔
  hairtail: { any: [71, 83, 90, 95, 109] },   // 갈치
  yellowtail: { any: [43, 56, 66, 91, 132] },   // 방어
  red_snapper_rockfish: { any: [22, 25, 27, 29, 32] },   // 열기(불볼락)
  sea_bass: { any: [41, 54, 62, 74, 99] },   // 농어
  striped_mullet: { any: [50, 58, 62, 65, 73] },   // 숭어(보리숭어)
  redlip_mullet: { any: [65, 75, 80, 85, 96] },   // 가숭어(참숭어)
  filefish: { any: [18, 21, 23, 25, 28] },   // 쥐치
  black_seabream: { any: [40, 47, 50, 53, 61] },   // 감성돔
  squid: { any: [26, 31, 34, 36, 42] },   // 무늬오징어
  octopus: { any: [38, 46, 50, 53, 61] },   // 돌문어
  giant_octopus: { any: [88, 118, 135, 150, 186] },   // 대문어(피문어)
  cuttlefish: { any: [17, 20, 22, 24, 27] },   // 갑오징어
  swordtip_squid: { any: [22, 26, 28, 30, 35] },   // 한치(창꼴뚜기)
  flying_squid: { any: [22, 26, 27, 29, 32] },   // 살오징어
  greater_amberjack: { any: [35, 51, 68, 82, 153] },   // 잿방어
  spanish_mackerel: { any: [35, 51, 61, 69, 91] },   // 삼치
  yellowfin_puffer: { any: [33, 39, 42, 45, 50] },   // 까치복
  bartail_flathead: { any: [55, 65, 70, 75, 86] },   // 양태
  bluefin_searobin: { any: [27, 32, 35, 37, 40] },   // 성대
  hagfish: { any: [40, 47, 50, 53, 60] },   // 먹장어
  halfbeak: { any: [28, 32, 34, 36, 40] },   // 학꽁치
  northern_whiting: { any: [20, 23, 25, 27, 30] },   // 보리멸
  pearl_spot_chromis: { any: [13, 15, 16, 17, 20] },   // 자리돔
  bulgyhead_wrasse: { any: [55, 65, 70, 75, 86] },   // 혹돔
  red_tilefish: { any: [35, 41, 44, 47, 53] },   // 옥돔
  bluefin_tuna: { any: [80, 93, 100, 106, 122], jeju: [80, 93, 100, 106, 122], south: [80, 93, 100, 106, 122], west: [80, 93, 100, 106, 122], east: [180, 197, 206, 213, 232], ulleung: [180, 197, 206, 213, 232] },   // 참다랑어
  bigeye_tuna: { any: [105, 123, 133, 141, 162] },   // 눈다랑어
  swordfish: { any: [230, 264, 281, 296, 334] },   // 황새치
  striped_marlin: { any: [250, 275, 288, 300, 328] },   // 청새치
  gizzard_shad: { any: [21, 24, 26, 27, 30] },   // 전어
  pacific_herring: { any: [27, 31, 32, 34, 37] },   // 청어
  anchovy: { any: [10, 12, 13, 14, 16] },   // 멸치
  yellow_croaker: { any: [24, 28, 30, 32, 36] },   // 참조기
  white_croaker: { any: [28, 32, 34, 36, 41] },   // 백조기
  redspotted_grouper: { any: [33, 38, 41, 44, 50] },   // 붉바리
  longtooth_grouper: { any: [62, 75, 82, 88, 104] },   // 자바리
  sawedged_perch: { any: [82, 95, 102, 108, 124] },   // 다금바리
  sevenband_grouper: { any: [50, 61, 67, 72, 84] },   // 능성어
};
