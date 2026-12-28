/**
 * @file TrapDatabase.ts
 * @description 통발 장비 데이터베이스
 *
 * 통발 종류, 목표 생물, 효율, 내구도 등의 데이터.
 */

import type { TrapBycatch, TrapSpec, TrapType } from '../types/Activities.js';

/**
 * 409 — 게 통발 혼획(근거: 남해 그물통발 — 붕장어 · 민꽃게 · 문어 주 어획 · 쥐노래미 · 조피볼락 혼획률 40% ·
 * 가덕도 꽃게통발 — 붕장어 > 볼락 > 쥐노래미 · 감포 통발 — 붕장어 · 조피볼락 · 쥐노래미 우점).
 * 복섬 · 쥐치류는 사용자 실경험 「금지체장 미만이거나 딱 준수하는 작은 크기가 가끔」 — 드물게 · 작은 개체만.
 */
const POT_BYCATCH: TrapBycatch[] = [
  { id: 'conger_eel', w: 0.45 },
  { id: 'black_rockfish', w: 0.3, reef: true },
  { id: 'fat_greenling', w: 0.3, reef: true },
  { id: 'greenling', w: 0.2, reef: true },
  { id: 'scorpionfish', w: 0.15, reef: true },
  { id: 'golden_rockfish', w: 0.1, reef: true },
  { id: 'blue_rockfish', w: 0.1, reef: true },
  { id: 'yellowfin_goby', w: 0.15 },
  { id: 'grass_puffer', w: 0.05, small: true },
  { id: 'filefish', w: 0.04, small: true, reef: true },
  { id: 'black_scraper', w: 0.03, small: true, reef: true },
];

export const TRAP_DATABASE: TrapSpec[] = [
  // ────────── 게 통발 ──────────
  {
    id: 'trap_crab_basic',
    nameKo: '기본 게 통발',
    type: 'crab_pot',
    maxCapacityG: 3000,
    baitDurationHours: 8,
    maxDepthM: 20,
    durability: 100,
    maxDurability: 100,
    targetCategories: ['crustacean', 'cephalopod'],
    categoryWeight: { cephalopod: 0.35 },
    bycatch: POT_BYCATCH,
    licenseTier: 'basic', priceWon: 18000,
  },
  {
    id: 'trap_crab_pro',
    nameKo: '프로 게 통발 (대형)',
    type: 'crab_pot',
    maxCapacityG: 6000,
    baitDurationHours: 12,
    maxDepthM: 40,
    durability: 200,
    maxDurability: 200,
    // ⚠ 'shellfish'는 생물 DB에 실생물이 0이라 영영 매칭되지 않는다 (조개류는 bivalve/gastropod).
    //   통발에 실제로 기어드는 패류는 소라(복족류)뿐 — bivalve(바지락·굴)는 매몰·고착형이라 제외.
    targetCategories: ['crustacean', 'gastropod', 'cephalopod'],
    categoryWeight: { cephalopod: 0.35 },
    bycatch: POT_BYCATCH,
    licenseTier: 'basic', priceWon: 45000,
  },
  {
    // 409 — 원통 접이식 통발(사용자 사진): 세로로 선 원통 그물을 스프링 고리 대여섯 개가 받친다 · 위 · 아래 테에서 원뿔대 입구가
    //   가운데로 들어오고 · 아래 테의 고리를 풀어 쏟는다. 게 · 새우 · 문어 · 작은 물고기가 고루 든다(바닥에 세워 둔다).
    id: 'trap_spring',
    nameKo: '원통 접이식 통발',
    type: 'crab_pot',
    maxCapacityG: 4000,
    baitDurationHours: 10,
    maxDepthM: 25,
    durability: 90,
    maxDurability: 90,
    targetCategories: ['crustacean', 'cephalopod'],
    categoryWeight: { cephalopod: 0.3 },
    bycatch: POT_BYCATCH,
    licenseTier: 'basic', priceWon: 22000,
  },
  // ────────── 새우 통발 ──────────
  {
    id: 'trap_shrimp_basic',
    nameKo: '새우 통발',
    type: 'shrimp_trap',
    maxCapacityG: 1500,
    baitDurationHours: 6,
    maxDepthM: 15,
    durability: 80,
    maxDurability: 80,
    targetCategories: ['crustacean'],
    licenseTier: 'basic', priceWon: 12000,
  },
  // ────────── 장어 통발 (심화 면허 필요) ──────────
  {
    id: 'trap_eel_basic',
    nameKo: '장어 통발 (원통형)',
    type: 'eel_trap',
    maxCapacityG: 4000,
    baitDurationHours: 12,
    maxDepthM: 10,
    durability: 150,
    maxDurability: 150,
    targetCategories: ['crustacean'],           // 게류 혼획
    targetFishSpecies: ['conger_eel', 'hagfish'], // 붕장어·먹장어 (FishDatabase)
    bycatch: [{ id: 'black_rockfish', w: 0.1, reef: true }, { id: 'fat_greenling', w: 0.08, reef: true }, { id: 'scorpionfish', w: 0.06, reef: true }],
    licenseTier: 'advanced', priceWon: 35000,
  },
  {
    id: 'trap_eel_pro',
    nameKo: '장어 통발 (대형 연결식)',
    type: 'eel_trap',
    maxCapacityG: 8000,
    baitDurationHours: 24,
    maxDepthM: 15,
    durability: 300,
    maxDurability: 300,
    targetCategories: ['crustacean'],
    targetFishSpecies: ['conger_eel', 'hagfish', 'pike_conger'], // 대형식은 갯장어(하모)까지
    bycatch: [{ id: 'black_rockfish', w: 0.1, reef: true }, { id: 'fat_greenling', w: 0.08, reef: true }, { id: 'scorpionfish', w: 0.06, reef: true }],
    licenseTier: 'advanced', priceWon: 90000,
  },
  // ────────── 문어 단지 (심화 면허 필요) ──────────
  {
    id: 'trap_octopus_earthen',
    nameKo: '문어 단지 (토기)',
    type: 'octopus_trap',
    maxCapacityG: 5000,
    baitDurationHours: 24,
    maxDepthM: 30,
    durability: 60,
    maxDurability: 60,
    targetCategories: ['cephalopod'],
    targetFishSpecies: ['giant_octopus'],   // 409 — 동해 대문어 통발(바다 가중으로 동해 · 울릉에서만 든다)
    licenseTier: 'advanced', priceWon: 15000,
  },
  {
    id: 'trap_octopus_pvc',
    nameKo: '문어 PVC 단지',
    type: 'octopus_trap',
    maxCapacityG: 5000,
    baitDurationHours: 24,
    maxDepthM: 30,
    durability: 250,
    maxDurability: 250,
    targetCategories: ['cephalopod'],
    targetFishSpecies: ['giant_octopus'],
    licenseTier: 'advanced', priceWon: 28000,
  },
  // ────────── 어류 통발 ──────────
  {
    id: 'trap_fish_net',
    nameKo: '어류 그물 통발',
    type: 'fish_trap',
    maxCapacityG: 10000,
    baitDurationHours: 24,
    maxDepthM: 25,
    durability: 180,
    maxDurability: 180,
    targetCategories: ['crustacean', 'cephalopod'],
    // 그물 통발에 실제로 드는 저서 어종 — 청볼락·우럭·노래미류·문절망둑·붕장어
    targetFishSpecies: [
      'blue_rockfish', 'black_rockfish', 'fat_greenling', 'greenling',
      'yellowfin_goby', 'conger_eel',
      // 도루묵 — 겨울 동해 산란 접안. 10~12월 산란기 통발 포획은 강원 조례 위반(단속 이벤트)
      'sandfish',
      // 409 — 쏨뱅이 · 황볼락도 같은 바위 정착어
      'scorpionfish', 'golden_rockfish',
    ],
    bycatch: [
      { id: 'grass_puffer', w: 0.06, small: true }, { id: 'filefish', w: 0.05, small: true, reef: true },
      { id: 'black_scraper', w: 0.04, small: true, reef: true }, { id: 'giant_octopus', w: 0.1, reef: true },
    ],
    licenseTier: 'advanced', priceWon: 60000,
  },
  // ────────── 갑오징어 통발 (409) ──────────
  {
    // 위가 좁은 원뿔대 그물 · 노란 줄 감은 위 · 아래 테 · 가운데 테 · 세로 기둥 · 윗면 가운데 깔때기 입구(사용자 사진).
    // 봄 산란기에 알을 붙이러 든다 — 남해 4 · 5월, 서해 5 · 6월(산란 수온 10~21℃ · 군산 산란용 통발 900개 사례).
    id: 'trap_cuttle',
    nameKo: '갑오징어 통발',
    type: 'cuttle_trap',
    maxCapacityG: 6000,
    baitDurationHours: 24,
    maxDepthM: 20,
    durability: 160,
    maxDurability: 160,
    targetCategories: ['cephalopod', 'crustacean'],
    categoryWeight: { cephalopod: 0.25, crustacean: 0.25 },
    targetFishSpecies: ['cuttlefish'],
    targetSeaMonths: { south: [4, 5], west: [5, 6], jeju: [3, 4, 5] },
    licenseTier: 'advanced', priceWon: 32000,
  },
];

export function getTrapById(id: string): TrapSpec | undefined {
  return TRAP_DATABASE.find((t) => t.id === id);
}

export function getTrapsByType(type: TrapType): TrapSpec[] {
  return TRAP_DATABASE.filter((t) => t.type === type);
}
