/**
 * @file FishSpawningOracle.ts
 * @description 다차원 어종 마스터 + 물때/미끼/지형 연동 오라클 (Phase 3, 49종)
 *
 * 입질이 성공했을 때 어떤 물고기가 낚일지 결정한다.
 *  - 마스터 스키마: 서식 지형/수심 범위/수심층/미끼 선호도(0~100)/크기·무게 분포/
 *    성비(성전환 규칙 포함)/규제(금지체장·금어기)/1~15물때 활성도/야간 보정/
 *    파이팅 프로필(여박기·횡이동·바늘털이 패턴 가중치, 입 강도, 목줄 절단)
 *  - 필터·가중: 현재 미끼 수심층 + 지형(여밭/모래) + 미끼 종류 + 물때 + 주야간
 *  - 정규 분포(Box-Muller)로 최종 크기(cm)/무게(g)/성별 결정
 *
 * 실측 기반 데이터 (2026-07-15~16 사용자 제공 43종 + 2026-07-20~25 지깅 중대형 확장) —
 * 추후 API 연동으로 교체 예정. 중대형 회유어는 SizeTierRules(크기 등급/주간·급심 게이트)와 연동.
 * 순수 TS — 렌더링/브라우저 API 없음.
 */

import { rollTieredLength } from './SizeTierRules.js';
import type { TideFlowPhase } from '../types/TideFlow.js';
import { speciesTideSizeBias, speciesTidePhaseBest, speciesTidePhaseMult } from './TidePhaseStrategy.js';
import { isGiantOctopusSpawnProtected } from '../types/Foraging.js';
import { TUNING, type BodyFormKey } from '../config/tuning.js';
import type { ClosedSeason } from '../types/LegalSeason.js';
import { isClosedOn } from '../rules/ClosedSeason.js';
import { earthwormSeaPref } from './EarthwormRules.js';
import { speciesPresence, seaPresence, tempPresence, presenceSstC, seaOf, type SeaKey } from '../rules/SpeciesPresence.js';

/**
 * 체형 분류 (133차) — **같은 체중이라도 파이트에서 내는 힘·압력이 다르다.**
 *  - deepBody  측편·체고형(돔류·벵에돔·병어): 옆면이 넓어 kg당 박는 힘이 크다
 *  - fusiform  방추형(방어류·고등어·삼치·농어): 지속 고속 러닝
 *  - elongated 장어·리본형(갈치·붕장어·갯장어·학꽁치): **몸을 비틀며 요동**친다.
 *              단면이 작아 직선 추력·정적 하중은 작지만 텐션이 출렁이고 바늘구멍이 넓어진다
 *  - flat      저서 납작형(광어·가자미·서대·양태): 바닥에 붙어 **판자처럼 버티는** 정적 하중
 *  - globular  뭉툭·구형(복어류·쥐치): 부풀어 항력은 크지만 추력은 약함
 *  - cephalopod 두족류: 제트 추진 단발
 *  - roundish  일반 통통형(볼락·노래미·망둑 등 — 기본)
 */
export type FishBodyForm = BodyFormKey;

/** 수심층 분류 */
export type SwimLayer = 'surface' | 'mid' | 'bottom';

/** 미끼 분류 키 */
export type BaitKey =
  | 'krill'       // 크릴
  | 'worm_blue'   // 청갯지렁이/지렁이
  | 'worm_king'   // 참갯지렁이(혼무시)
  | 'crab'        // 게·소라
  | 'shellfish'   // 조개살·개불
  | 'urchin'      // 성게
  | 'corn'        // 옥수수
  | 'bread'       // 빵가루 경단·떡밥 (벵에돔/숭어류)
  | 'fishcut'     // 생선·오징어 살
  | 'livefish'    // 살아있는 생미끼 (전갱이/미꾸라지 등)
  | 'slater'      // 224차 — 갯강구(갯바위에서 직접 잡는 생미끼 · 망상어 · 벵에돔 · 감성돔)
  | 'earthworm'   // 248차 — 땅지렁이(텃밭에서 줍는다 · 바닷물에서 금방 늘어진다 — 표에 없으면 청갯지렁이의 4할)
  | 'lure';       // 루어류

/** 서식 지형 분류 */
export type HabitatTerrain = 'reef' | 'sand' | 'mud' | 'mixed' | 'open' | 'structure';

/** 파이팅 프로필 — 어종별 저항 패턴/난이도 */
export interface FightProfile {
  /** 기본 힘 계수 (0.1 잔어 ~ 1.0 대형 회유어) */
  basePower: number;
  /** 패턴 가중치 — jump: 바늘털이 / dive: 여 박기 / lateral: 좌우 횡이동(쓸림) */
  patternWeights: { jump: number; dive: number; lateral: number };
  /** 패턴 발동 간격 배율 (1.0 표준, 낮을수록 자주 저항) */
  intervalMult: number;
  /** 입 연약도 (0~1) — 높으면 과텐션 시 바늘 빠짐 급증 (전갱이 등) */
  mouthFragility: number;
  /** 목줄 절단 어종 (복어류 — 탈출 시 목줄 손실) */
  lineCutter?: boolean;
}

/** 어종 마스터 스펙 */
/** 324 — 체장 분포 한 벌(cm) */
export interface FishSizeMode { minCm: number; maxCm: number; meanCm: number; sdCm: number }

export interface FishMasterSpec {
  speciesId: string;
  nameKo: string;
  nameEn: string;
  /** 서식 지형 */
  habitat: HabitatTerrain[];
  /** 서식 수심 범위 (m) */
  minDepthM: number;
  maxDepthM: number;
  /** 선호 수심층 */
  preferredLayers: SwimLayer[];
  /** 미끼 선호도 (0~100) */
  baitPreference: Partial<Record<BaitKey, number>>;
  /** 크기 분포 (cm) */
  minCm: number;
  maxCm: number;
  meanCm: number;
  sdCm: number;
  /**
   * 체장-체중 관계(LWR) 계수 a — **W(g) = lwrA × L(cm)^lwrB** (FishBase 표준형).
   * ⚠ 133차 이전은 `weightFactor × L^3`(b = 3 고정)이라 체형 차이를 표현하지 못했다:
   *   길쭉한 갈치가 전장 1m에 10kg(실제 ≈ 0.7kg), 붕장어 1m에 5kg(실제 ≈ 1.4kg).
   */
  lwrA: number;
  /** LWR 지수 b — 미지정 = 3(등척). 장어·리본형 3.1~3.3 / 두족류 2.3~2.9 */
  lwrB?: number;
  /** 체형 — 파이트 힘·압력(TUNING.fightPhys.form)과 비만도 계산이 공유 */
  bodyForm: FishBodyForm;
  /** 수컷 비율 (0~1) — sexRule 있으면 크기 기반으로 대체 */
  maleRatio: number;
  /** 크기(cm) → 수컷 비율 (성전환 어종: 감성돔/참돔/용치놀래기 등) */
  sexRule?: (lengthCm: number) => number;
  /** 생태 특이사항 (도감 표시용) */
  sexNote?: string;
  /** 금지체장 (cm) */
  legalMinCm?: number;
  /** 금어기 (월) — 산란기 비만도 계산에도 쓴다. 날짜 구간이 있으면 판정은 `closedSeasons`가 정본 */
  closedMonths?: number[];
  /** 227차 — 금어기 날짜 구간(참문어 5.16~6.30) */
  closedSeasons?: ClosedSeason[];
  /**
   * 322차 — **금어기가 걸리지 않는 지역**(지역 id에 이 말이 들어 있으면 금어기 아님).
   * 전어 5.1~7.15는 「강원 · 경북 제외」다(수산자원관리법 시행령 별표 — 속초 · 포항 · 울릉은 여름에도 잡는다).
   */
  closedSeasonExemptRegions?: readonly string[];
  /** 227차 — 금지체중(g) — 대문어 600g(2021 개정 400 → 600) */
  legalMinWeightG?: number;
  /** 1~15물때 활성도 (0~1) */
  tideActivity: number[];
  /** 야간 활성 배율 (기본 1.0, 2.0 = 야간 어종) */
  nightBonus?: number;
  /**
   * 322차 — **개체 수 자체가 적은 어종의 스폰 가중 배수**(0~1 · 없으면 1).
   * 바다 · 철 · 수심 · 미끼가 다 맞아도 드문 고기가 있다(자바리는 「가끔」 · 다금바리는 「평생 한 번」).
   * 그 자리에 사는 다른 어종이 적으면 가중이 낮아도 몫이 커지므로, 드문 어종은 이 값으로 눌러 둔다.
   */
  abundance?: number;
  /**
   * 324 — **바다마다 드는 크기 무리가 다른 어종**(참다랑어 — 남해 · 제주에는 30kg 미만 어린 고기, 동해에는 100kg급 어른 고기).
   * 그 바다에서는 이 분포로 체장을 뽑는다. 적지 않은 바다는 기본 분포(`minCm` · `maxCm` · `meanCm` · `sdCm`)다.
   * 기본 분포의 `meanCm`은 그대로 종 전체의 기준 체장이다(희귀도 등급 · 싸움 체급 보정이 이 값을 쓴다).
   */
  sizeBySea?: Partial<Record<SeaKey, FishSizeMode>>;
  /** 에기 전용 두족류 — 스폰 필터(speciesFilter)에 포함될 때만 후보에 오른다 */
  egiOnly?: boolean;
  fight: FightProfile;
}

/** 균일 15칸 활성도 */
function flatTide(v: number): number[] {
  return Array.from({ length: 15 }, () => v);
}
/**
 * 205차 — 쌍봉 활성도: 사리·조금을 피하고 중간 물때(4물·12물 근처)에 피크 · 사리(7~9물)는 `trough`로 받친다.
 * 「돌돔은 3~5물 · 11~13물」(조사 보고서 §3 물때 곡선 정정).
 */
function twinPeak(base: number, peak: number, trough: number): number[] {
  return Array.from({ length: 15 }, (_, i) => {
    const t = i + 1;
    const d = Math.min(Math.abs(t - 4), Math.abs(t - 12));
    const v = base + (peak - base) * Math.max(0, 1 - d / 3);
    // 사리(7~9물)는 바닥값 대신 `trough`까지는 받쳐 준다(완전히 죽지는 않는다)
    return t >= 7 && t <= 9 ? Math.max(v, trough) : v;
  });
}
/** 205차 — 조금(1·15물 쪽) 피크: 사리에서 멀수록 활성 ↑ (볼락 「조금~6물」 · 바닥 두족류) */
function neapPeak(base: number, peak: number): number[] {
  return Array.from({ length: 15 }, (_, i) => {
    const d = Math.abs(i + 1 - 8);
    return base + (peak - base) * Math.min(1, d / 7);
  });
}
/** 사리(7~9물) 피크 활성도 */
function sariPeak(base: number, peak: number): number[] {
  return Array.from({ length: 15 }, (_, i) => {
    const d = Math.abs(i + 1 - 8);
    return base + (peak - base) * Math.max(0, 1 - d / 5);
  });
}

/**
 * 어종 마스터 DB (322차 기준 69종 — 사용자 제공 실측 데이터 기반)
 * 추후 API 연동 매칭 예정.
 */
export const ORACLE_FISH_DB: FishMasterSpec[] = [
  {
    speciesId: 'stone_beakperch', nameKo: '돌돔', nameEn: 'Striped Beakperch',
    habitat: ['reef'], minDepthM: 5, maxDepthM: 30, preferredLayers: ['bottom'],
    baitPreference: { urchin: 50, worm_king: 30, crab: 15, krill: 5 },
    minCm: 20, maxCm: 80, meanCm: 48, sdCm: 10, lwrA: 0.0185, lwrB: 3.04, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '수컷 성어는 줄무늬가 사라지고 주둥이가 검게 변함(강구)',
    // 주행성 — 시력에 의존하는 낮 사냥꾼, 야간 활동 거의 없음
    legalMinCm: 24, nightBonus: 0.35, tideActivity: twinPeak(0.45, 0.9, 0.6),
    fight: { basePower: 0.85, patternWeights: { jump: 0.1, dive: 0.7, lateral: 0.2 }, intervalMult: 0.9, mouthFragility: 0.1 },
  },
  {
    speciesId: 'spotted_knifejaw', nameKo: '강담돔', nameEn: 'Spotted Knifejaw',
    habitat: ['reef'], minDepthM: 10, maxDepthM: 40, preferredLayers: ['bottom'],
    baitPreference: { urchin: 45, crab: 30, worm_king: 20, krill: 5 },
    minCm: 22, maxCm: 90, meanCm: 52, sdCm: 11, lwrA: 0.02, lwrB: 3.04, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '수컷 성어는 주둥이가 하얗게 변함(백화)',
    // 주행성 — 돌돔과 동일한 낮 시력 사냥꾼
    legalMinCm: 24, nightBonus: 0.35, tideActivity: twinPeak(0.4, 0.85, 0.55),
    fight: { basePower: 0.9, patternWeights: { jump: 0.1, dive: 0.65, lateral: 0.25 }, intervalMult: 0.9, mouthFragility: 0.1 },
  },
  {
    speciesId: 'amberjack', nameKo: '부시리', nameEn: 'Yellowtail Amberjack',
    habitat: ['open'], minDepthM: 2, maxDepthM: 30, preferredLayers: ['surface', 'mid'],
    baitPreference: { livefish: 50, lure: 30, krill: 20 },
    minCm: 50, maxCm: 150, meanCm: 95, sdCm: 20, lwrA: 0.0092, lwrB: 3.02, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '자웅이체 — 드랙을 치고 나가 여 밭에 줄을 쓸어버리는 힘이 강함',
    // 여명/황혼 피딩 회유어 — 한밤엔 활성 급감
    nightBonus: 0.5, tideActivity: sariPeak(0.3, 0.9),
    fight: { basePower: 1.0, patternWeights: { jump: 0.3, dive: 0.1, lateral: 0.6 }, intervalMult: 0.7, mouthFragility: 0.05 },
  },
  {
    speciesId: 'red_seabream', nameKo: '참돔', nameEn: 'Red Seabream',
    habitat: ['mixed'], minDepthM: 20, maxDepthM: 100, preferredLayers: ['mid', 'bottom'],
    // 타이라바(러버지그) 폴링·등속 릴링에 잘 반응 — lure 선호 반영 (2026-07 리서치)
    baitPreference: { worm_king: 40, krill: 30, shellfish: 20, lure: 25, corn: 10 },
    minCm: 22, maxCm: 100, meanCm: 52, sdCm: 13, lwrA: 0.0145, lwrB: 3.02, bodyForm: 'deepBody',
    maleRatio: 0.5,
    sexRule: (len) => (len < 30 ? 0.5 : 0.55),
    sexNote: '자웅동체 성전환 — 이마가 튀어나온 개체는 주로 수컷 성어',
    // 주야 모두 먹지만 밤 대물 원투/타이라바 실적이 좋은 어종
    legalMinCm: 25, nightBonus: 1.3, tideActivity: sariPeak(0.4, 0.85),
    fight: { basePower: 0.8, patternWeights: { jump: 0.2, dive: 0.45, lateral: 0.35 }, intervalMult: 1.0, mouthFragility: 0.15 },
  },
  {
    speciesId: 'chub_mackerel', nameKo: '고등어', nameEn: 'Chub Mackerel',
    // 표층~중층 회유 — 서식 수심대 자체는 0~300m로 넓음 (실측 데이터 2026-07-16)
    habitat: ['open', 'structure'], minDepthM: 0, maxDepthM: 300, preferredLayers: ['surface', 'mid'],
    baitPreference: { krill: 60, worm_blue: 30, slater: 20, lure: 10 },
    minCm: 15, maxCm: 60, meanCm: 32, sdCm: 5, lwrA: 0.0092, lwrB: 3.1, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '무리 지어 회유 — 찌를 사방으로 빠르게 끌고 다님',
    // 야간 집어등 불빛에 유집 — 방파제 밤 고등어 카드채비 실적
    legalMinCm: 21, closedMonths: [4, 5, 6], nightBonus: 1.2, tideActivity: flatTide(0.75),
    fight: { basePower: 0.35, patternWeights: { jump: 0.25, dive: 0.05, lateral: 0.7 }, intervalMult: 0.8, mouthFragility: 0.3 },
  },
  {
    speciesId: 'horse_mackerel', nameKo: '전갱이', nameEn: 'Japanese Horse Mackerel',
    // 연안 회유 5~50m, 야간 집어등에 강하게 반응 (실측 데이터 2026-07-16)
    habitat: ['structure', 'reef'], minDepthM: 5, maxDepthM: 50, preferredLayers: ['mid', 'bottom'],
    baitPreference: { krill: 60, worm_blue: 30, slater: 20, lure: 10 },
    minCm: 12, maxCm: 50, meanCm: 25, sdCm: 5, lwrA: 0.0088, lwrB: 3.1, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '입가가 약해 과텐션 시 입술이 찢어져 바늘이 빠지기 쉬움. 야간 집어등 불빛에 강하게 반응',
    nightBonus: 1.4, tideActivity: flatTide(0.75),
    fight: { basePower: 0.3, patternWeights: { jump: 0.3, dive: 0.1, lateral: 0.6 }, intervalMult: 1.0, mouthFragility: 0.8 },
  },
  {
    speciesId: 'rainbow_wrasse', nameKo: '용치놀래기', nameEn: 'Multicolorfin Rainbow Wrasse',
    habitat: ['reef'], minDepthM: 2, maxDepthM: 15, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 50, slater: 45, krill: 40, shellfish: 10, earthworm: 30 },   // 225차 — 갯강구는 잡어가 다 좋아한다
    minCm: 10, maxCm: 26, meanCm: 18, sdCm: 3, lwrA: 0.0105, lwrB: 3.05, bodyForm: 'roundish',
    maleRatio: 0.3,
    sexRule: (len) => (len > 22 ? 0.85 : 0.3),
    sexNote: '암컷→수컷 성전환 — 우두머리가 화려한 녹색 수컷으로 변함',
    // 놀래기류는 해가 지면 모래에 파묻혀 잠든다 — 야간엔 사실상 안 잡힘
    nightBonus: 0.1, tideActivity: flatTide(0.85),
    fight: { basePower: 0.15, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 1.2, mouthFragility: 0.3 },
  },
  {
    // 표준명 정정: 구 '졸복어'(fine_puffer) → 복섬 (Takifugu alboplumbeus, 항·방파제 흔한 소형 복어)
    speciesId: 'grass_puffer', nameKo: '복섬', nameEn: 'Grass Puffer',
    habitat: ['sand', 'structure'], minDepthM: 1, maxDepthM: 20, preferredLayers: ['bottom'],
    baitPreference: { krill: 50, worm_blue: 45, crab: 40, slater: 35, shellfish: 5 },   // 225차 — 복어는 쫄장게도 잘 문다
    minCm: 6, maxCm: 15, meanCm: 10, sdCm: 2, lwrA: 0.024, lwrB: 3, bodyForm: 'globular', maleRatio: 0.5,
    sexNote: '테트로도톡신 맹독 — 이빨로 바늘과 목줄을 갉아 끊는 미끼 도둑',
    // 복어류 — 주야 모두 먹는 잡식성 (강한 야행성 아님)
    nightBonus: 1.0, tideActivity: flatTide(0.8),
    fight: { basePower: 0.1, patternWeights: { jump: 0.2, dive: 0.3, lateral: 0.5 }, intervalMult: 1.3, mouthFragility: 0.2, lineCutter: true },
  },
  {
    speciesId: 'tiger_puffer', nameKo: '참복어(자주복)', nameEn: 'Tiger Puffer',
    habitat: ['mixed'], minDepthM: 10, maxDepthM: 50, preferredLayers: ['bottom'],
    baitPreference: { shellfish: 40, crab: 35, worm_king: 30, krill: 20, slater: 20, fishcut: 10 },
    minCm: 18, maxCm: 75, meanCm: 40, sdCm: 9, lwrA: 0.0205, lwrB: 3.02, bodyForm: 'globular', maleRatio: 0.5,
    sexNote: '치명적 맹독 — 이빨 힘이 강해 와이어가 아니면 채비를 끊음',
    // 복어류는 주행성
    nightBonus: 0.4, tideActivity: flatTide(0.6),
    fight: { basePower: 0.55, patternWeights: { jump: 0.2, dive: 0.5, lateral: 0.3 }, intervalMult: 1.1, mouthFragility: 0.15, lineCutter: true },
  },
  {
    speciesId: 'conger_eel', nameKo: '붕장어', nameEn: 'Conger Eel',
    habitat: ['sand', 'mud'], minDepthM: 5, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { fishcut: 60, worm_blue: 40 },
    minCm: 25, maxCm: 100, meanCm: 55, sdCm: 15, lwrA: 0.0011, lwrB: 3.05, bodyForm: 'elongated', maleRatio: 0.4,
    sexRule: (len) => (len > 60 ? 0.01 : 0.5),
    sexNote: '60cm 이상 대물은 99% 암컷 — 원줄을 휘감아 꼬아버림',
    legalMinCm: 35, nightBonus: 2.2, tideActivity: flatTide(0.6),
    fight: { basePower: 0.5, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 1.1, mouthFragility: 0.1 },
  },
  {
    speciesId: 'yellowfin_goby', nameKo: '문절망둑', nameEn: 'Yellowfin Goby',
    habitat: ['mud', 'sand'], minDepthM: 0.5, maxDepthM: 5, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 70, slater: 30, krill: 20, lure: 10, earthworm: 60 },
    minCm: 8, maxCm: 25, meanCm: 15, sdCm: 3, lwrA: 0.0095, lwrB: 3.05, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '1년생 — 식탐이 강해 미끼를 넣자마자 삼킴',
    // 낮 생활낚시 대표 어종 — 밤엔 활성 저하
    nightBonus: 0.6, tideActivity: flatTide(0.9),
    fight: { basePower: 0.1, patternWeights: { jump: 0.2, dive: 0.4, lateral: 0.4 }, intervalMult: 1.4, mouthFragility: 0.3 },
  },
  {
    speciesId: 'surfperch', nameKo: '망상어', nameEn: 'Ditrema temminckii',
    habitat: ['structure'], minDepthM: 2, maxDepthM: 10, preferredLayers: ['mid', 'bottom'],
    baitPreference: { krill: 60, slater: 45, worm_blue: 35, corn: 5 },
    minCm: 12, maxCm: 30, meanCm: 21, sdCm: 3, lwrA: 0.015, lwrB: 3.05, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '태생 어종 — 봄에 완전히 자란 새끼를 직접 출산',
    // 주행성 — 봄철 낮 방파제 찌낚시 어종
    nightBonus: 0.4, tideActivity: flatTide(0.7),
    fight: { basePower: 0.25, patternWeights: { jump: 0.2, dive: 0.3, lateral: 0.5 }, intervalMult: 1.2, mouthFragility: 0.35 },
  },
  {
    speciesId: 'scorpionfish', nameKo: '쏨뱅이', nameEn: 'False Kelpfish',
    habitat: ['reef', 'structure'], minDepthM: 5, maxDepthM: 40, preferredLayers: ['bottom'],
    baitPreference: { fishcut: 40, worm_blue: 40, slater: 30, krill: 20 },
    minCm: 10, maxCm: 35, meanCm: 20, sdCm: 4, lwrA: 0.029, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '난태생 — 미끼가 눈앞에 정렬될 때 물고 틈새로 파고듦',
    nightBonus: 1.5, tideActivity: flatTide(0.65),
    fight: { basePower: 0.35, patternWeights: { jump: 0.05, dive: 0.8, lateral: 0.15 }, intervalMult: 1.0, mouthFragility: 0.1 },
  },
  {
    speciesId: 'fat_greenling', nameKo: '쥐노래미', nameEn: 'Fat Greenling',
    habitat: ['reef'], minDepthM: 2, maxDepthM: 30, preferredLayers: ['bottom'],
    baitPreference: { worm_king: 45, krill: 35, slater: 30, crab: 20 },
    minCm: 15, maxCm: 65, meanCm: 35, sdCm: 8, lwrA: 0.0145, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '산란기 수컷은 황금색 혼인색으로 변해 알을 지킴',
    // 주행성 저서 어종 — 밤엔 활성 저하
    legalMinCm: 20, closedMonths: [11, 12], nightBonus: 0.6, tideActivity: flatTide(0.65),
    fight: { basePower: 0.45, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 1.0, mouthFragility: 0.15 },
  },
  {
    speciesId: 'greenling', nameKo: '노래미', nameEn: 'Hexagrammos otakii',
    habitat: ['reef', 'structure'], minDepthM: 1, maxDepthM: 15, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 60, slater: 35, krill: 30, shellfish: 10 },
    minCm: 10, maxCm: 30, meanCm: 18, sdCm: 3, lwrA: 0.018, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '측선 1개 (쥐노래미는 5개) — 꼬리 끝이 둥근 부채꼴',
    // 주행성 저서 어종
    nightBonus: 0.6, tideActivity: flatTide(0.75),
    fight: { basePower: 0.2, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 1.3, mouthFragility: 0.2 },
  },
  {
    // 황볼락 = Sebastes owstoni — 다소 깊은 암초·구조물의 난태생 볼락 (법정 금지체장 근거 없음)
    speciesId: 'golden_rockfish', nameKo: '황볼락', nameEn: 'Owston\'s Rockfish',
    habitat: ['reef', 'structure'], minDepthM: 20, maxDepthM: 90, preferredLayers: ['bottom', 'mid'],
    baitPreference: { fishcut: 45, worm_king: 35, krill: 20 },
    minCm: 12, maxCm: 35, meanCm: 21, sdCm: 4, lwrA: 0.024, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '난태생 — 다소 깊은 암초대에서 밤에 활발히 먹이 활동',
    nightBonus: 1.3, tideActivity: flatTide(0.6),
    fight: { basePower: 0.3, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 1.1, mouthFragility: 0.2 },
  },
  {
    speciesId: 'blue_rockfish', nameKo: '청볼락', nameEn: 'Blue Rockfish',
    // 171차: '볼락'은 청볼락·황볼락을 아우르는 상위 이름이라 별도 종으로 두지 않는다(사용자 지시).
    //   구 dark_banded_rockfish('볼락')의 야간 상층 보일링 형질을 여기로 흡수했다.
    habitat: ['reef', 'structure'], minDepthM: 2, maxDepthM: 25, preferredLayers: ['surface', 'mid'],
    baitPreference: { krill: 60, lure: 25, worm_blue: 15 },
    minCm: 10, maxCm: 35, meanCm: 19, sdCm: 3.5, lwrA: 0.022, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '중층에 무리 지어 조류를 타는 회유성 — 야간 상층 피딩 보일링을 형성한다',
    legalMinCm: 15, nightBonus: 2.0, tideActivity: neapPeak(0.55, 0.85),
    fight: { basePower: 0.3, patternWeights: { jump: 0.2, dive: 0.3, lateral: 0.5 }, intervalMult: 1.1, mouthFragility: 0.25 },
  },
  {
    speciesId: 'black_rockfish', nameKo: '조피볼락(우럭)', nameEn: 'Jacopever',
    habitat: ['reef', 'structure'], minDepthM: 3, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { livefish: 45, fishcut: 30, worm_king: 20, krill: 5 },
    minCm: 15, maxCm: 60, meanCm: 35, sdCm: 8, lwrA: 0.0175, lwrB: 3.02, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '탐식성 — 물면 돌 틈으로 단숨에 파고드는 여박기 대표 주자',
    // 텔레메트리상 볼락/열기만큼 강한 야행성은 아님 — 주야 매복형 (야간 보정 완화 1.4→1.2)
    legalMinCm: 23, nightBonus: 1.2, tideActivity: flatTide(0.6),
    fight: { basePower: 0.6, patternWeights: { jump: 0.05, dive: 0.85, lateral: 0.1 }, intervalMult: 0.9, mouthFragility: 0.1 },
  },
  {
    speciesId: 'flatfish', nameKo: '광어(넙치)', nameEn: 'Olive Flounder',
    // 모래 바닥 10~200m (실측 데이터 2026-07-16)
    habitat: ['sand'], minDepthM: 10, maxDepthM: 200, preferredLayers: ['bottom'],
    baitPreference: { livefish: 50, lure: 40, worm_king: 10 },
    minCm: 20, maxCm: 120, meanCm: 50, sdCm: 13, lwrA: 0.0098, lwrB: 3.06, bodyForm: 'flat',
    maleRatio: 0.5,
    sexRule: (len) => (len > 70 ? 0.2 : 0.5),
    sexNote: '두 눈이 왼쪽 — 암컷이 압도적으로 크게 자람',
    // 낮 매복 사냥이 메인 — 밤에도 먹지만 활성 저하
    legalMinCm: 35, nightBonus: 0.7, tideActivity: flatTide(0.7),
    fight: { basePower: 0.7, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 1.0, mouthFragility: 0.1 },
  },
  {
    speciesId: 'flounder', nameKo: '문치가자미', nameEn: 'Marbled Flounder',
    // 모래·뻘 10~100m, 대한민국 전 해역 (실측 데이터 2026-07-16)
    habitat: ['sand', 'mud'], minDepthM: 10, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 70, worm_king: 20, krill: 10, earthworm: 40 },
    minCm: 15, maxCm: 50, meanCm: 30, sdCm: 6, lwrA: 0.0145, lwrB: 3, bodyForm: 'flat', maleRatio: 0.5,
    sexNote: '두 눈이 오른쪽 — 입이 작고 예민해 소형 바늘에 잘 잡힘. 시장에서 흔히 도다리로 유통',
    // 주행성 가자미류
    legalMinCm: 20, closedMonths: [12, 1], nightBonus: 0.7, tideActivity: flatTide(0.6),
    fight: { basePower: 0.3, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 1.2, mouthFragility: 0.2 },
  },
  // ── 신규 어종 12종 (2026-07-16 사용자 제공 실측 데이터) ──
  {
    speciesId: 'frog_flounder', nameKo: '도다리', nameEn: 'Frog Flounder',
    // 표준명 도다리 — 모래·뻘 50~100m, 군산/목포/여수/마산/진해/부산 분포
    habitat: ['sand', 'mud'], minDepthM: 50, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 70, worm_king: 20, krill: 10, earthworm: 40 },
    minCm: 15, maxCm: 40, meanCm: 27, sdCm: 5, lwrA: 0.0145, lwrB: 3, bodyForm: 'flat', maleRatio: 0.5,
    sexNote: '눈 사이에 가시가 솟은 표준명 도다리 — 문치가자미와 달리 남해 서부에 국지 분포',
    // 주행성 가자미류
    legalMinCm: 20, nightBonus: 0.7, tideActivity: flatTide(0.6),
    fight: { basePower: 0.3, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 1.2, mouthFragility: 0.2 },
  },
  {
    speciesId: 'starry_flounder', nameKo: '강도다리', nameEn: 'Starry Flounder',
    // 모래·뻘 20~250m — 20~40cm급은 전 해역 기수역(주로 울산 강 하구)
    habitat: ['sand', 'mud'], minDepthM: 20, maxDepthM: 250, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 65, worm_king: 20, krill: 15, earthworm: 40 },
    minCm: 18, maxCm: 70, meanCm: 30, sdCm: 7, lwrA: 0.0125, lwrB: 3.02, bodyForm: 'flat', maleRatio: 0.5,
    sexNote: '지느러미의 검은 줄무늬가 선명한 냉수성 가자미 — 금지체장 없음(14cm 미만 자율 방생 권장)',
    // 주행성 가자미류
    nightBonus: 0.7, tideActivity: flatTide(0.6),
    fight: { basePower: 0.35, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 1.2, mouthFragility: 0.2 },
  },
  {
    speciesId: 'tonguefish', nameKo: '개서대', nameEn: 'Robust Tonguefish',
    // 진흙·갯벌·모래 20~100m, 회유 4~6월 제주/서해 → 7~10월 서해/남해
    habitat: ['mud', 'sand'], minDepthM: 20, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 70, shellfish: 20, krill: 10, earthworm: 40 },
    minCm: 18, maxCm: 60, meanCm: 32, sdCm: 6, lwrA: 0.0075, lwrB: 3, bodyForm: 'flat', maleRatio: 0.5,
    sexNote: '혓바닥처럼 길쭉한 서대류 — 입이 작아 미끼를 빨아들이듯 삼킨다',
    nightBonus: 1.8, tideActivity: flatTide(0.6),
    fight: { basePower: 0.25, patternWeights: { jump: 0.05, dive: 0.5, lateral: 0.45 }, intervalMult: 1.25, mouthFragility: 0.25 },
  },
  {
    speciesId: 'pike_conger', nameKo: '갯장어', nameEn: 'Daggertooth Pike Conger',
    // 모래·암초 20~50m, 회유 4~7월 제주>서해 / 10~12월 서해>제주. 남해·동해 소규모 분포
    habitat: ['sand', 'reef'], minDepthM: 20, maxDepthM: 50, preferredLayers: ['bottom'],
    baitPreference: { fishcut: 60, livefish: 30, worm_blue: 10 },
    minCm: 40, maxCm: 200, meanCm: 70, sdCm: 18, lwrA: 0.00042, lwrB: 3.2, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '하모 — 단검 같은 이빨로 목줄을 단숨에 끊고 손까지 물어뜯는 난폭한 장어',
    legalMinCm: 40, nightBonus: 1.6, tideActivity: flatTide(0.6),
    fight: { basePower: 0.7, patternWeights: { jump: 0.1, dive: 0.55, lateral: 0.35 }, intervalMult: 0.95, mouthFragility: 0.1, lineCutter: true },
  },
  {
    speciesId: 'pacific_saury', nameKo: '꽁치', nameEn: 'Pacific Saury',
    // 표층·중층 0~50m, 회유 4~7월 제주>남해>동해>북한 / 9~12월 동해>남해>제주>일본
    habitat: ['open'], minDepthM: 0, maxDepthM: 50, preferredLayers: ['surface', 'mid'],
    baitPreference: { krill: 60, lure: 25, worm_blue: 15 },
    minCm: 20, maxCm: 45, meanCm: 35, sdCm: 4, lwrA: 0.0012, lwrB: 3.3, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '표층을 빠르게 스치는 가늘고 긴 등푸른 회유어 — 집어등 불빛에 몰린다',
    nightBonus: 1.9, tideActivity: flatTide(0.65),
    fight: { basePower: 0.2, patternWeights: { jump: 0.35, dive: 0.05, lateral: 0.6 }, intervalMult: 1.0, mouthFragility: 0.5 },
  },
  {
    speciesId: 'blackthroat_seaperch', nameKo: '눈볼대(금태)', nameEn: 'Blackthroat Seaperch',
    // 모래·진흙 저층 100~400m(수온 10~20°C) — 회유 7~8월 제주, 8~6월 제주>남해>일본
    habitat: ['sand', 'mud'], minDepthM: 100, maxDepthM: 400, preferredLayers: ['bottom'],
    baitPreference: { fishcut: 50, livefish: 30, lure: 20 },
    minCm: 15, maxCm: 50, meanCm: 30, sdCm: 6, lwrA: 0.012, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '아카무츠 — 목구멍이 검고 눈이 큰 심해 고급어. 기름기가 풍부해 최고급 횟감',
    nightBonus: 1.7, tideActivity: flatTide(0.55),
    fight: { basePower: 0.45, patternWeights: { jump: 0.05, dive: 0.7, lateral: 0.25 }, intervalMult: 1.05, mouthFragility: 0.3 },
  },
  {
    speciesId: 'round_herring', nameKo: '눈퉁멸', nameEn: 'Round Herring',
    // 표층·중층 50~150m, 회유 12월 제주/남해 → 1~8월 일본>남해>제주
    habitat: ['open'], minDepthM: 50, maxDepthM: 150, preferredLayers: ['surface', 'mid'],
    baitPreference: { krill: 70, lure: 20, worm_blue: 10 },
    minCm: 10, maxCm: 26, meanCm: 18, sdCm: 3, lwrA: 0.0068, lwrB: 3.05, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '눈이 유난히 큰 소형 청어류 — 대형어의 주 먹이(베이트피시)라 생미끼로도 쓰인다',
    nightBonus: 1.8, tideActivity: flatTide(0.65),
    fight: { basePower: 0.12, patternWeights: { jump: 0.25, dive: 0.1, lateral: 0.65 }, intervalMult: 1.3, mouthFragility: 0.55 },
  },
  {
    speciesId: 'pacific_cod', nameKo: '태평양 대구', nameEn: 'Pacific Cod',
    // 45~450m, 주로 남해 분포 — 회유 12월 제주/남해 → 1~8월 일본>남해>제주
    habitat: ['sand', 'mud', 'open'], minDepthM: 45, maxDepthM: 450, preferredLayers: ['bottom'],
    baitPreference: { livefish: 40, fishcut: 30, lure: 30 },
    minCm: 30, maxCm: 120, meanCm: 55, sdCm: 12, lwrA: 0.0085, lwrB: 3.07, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '입이 머리만큼 큰 한류성 대형 저서어 — 겨울 거제·진해 대구탕의 주인공',
    legalMinCm: 35, closedMonths: [1, 2], tideActivity: flatTide(0.6),
    fight: { basePower: 0.75, patternWeights: { jump: 0.05, dive: 0.7, lateral: 0.25 }, intervalMult: 1.0, mouthFragility: 0.2 },
  },
  {
    speciesId: 'korean_pomfret', nameKo: '덕대', nameEn: 'Korean Pomfret',
    // 모래·뻘 0~100m, 남해/서해 분포 (6~9월)
    habitat: ['sand', 'mud'], minDepthM: 0, maxDepthM: 100, preferredLayers: ['mid', 'bottom'],
    baitPreference: { krill: 50, worm_blue: 30, shellfish: 20 },
    minCm: 12, maxCm: 28, meanCm: 17, sdCm: 3, lwrA: 0.022, lwrB: 3.05, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '병어와 쏙 닮은 소형종 — 입이 아주 작아 큰 바늘에는 걸리지 않는다. 14cm 미만 자율 방생 권장',
    // 주간 무리 지어 피딩
    nightBonus: 0.7, tideActivity: flatTide(0.6),
    fight: { basePower: 0.25, patternWeights: { jump: 0.1, dive: 0.35, lateral: 0.55 }, intervalMult: 1.2, mouthFragility: 0.4 },
  },
  {
    speciesId: 'silver_pomfret', nameKo: '병어', nameEn: 'Silver Pomfret',
    // 모래·뻘 0~100m, 남해/서해 분포 및 회유 (6~9월)
    habitat: ['sand', 'mud'], minDepthM: 0, maxDepthM: 100, preferredLayers: ['mid', 'bottom'],
    baitPreference: { krill: 50, worm_blue: 30, shellfish: 20 },
    minCm: 14, maxCm: 40, meanCm: 25, sdCm: 5, lwrA: 0.021, lwrB: 3, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '납작한 마름모꼴 은빛 몸통 — 뼈가 연해 통째로 썰어 먹는 여름 별미. 14.6cm 미만 자율 방생 권장',
    // 주간 무리 지어 피딩
    nightBonus: 0.7, tideActivity: flatTide(0.6),
    fight: { basePower: 0.35, patternWeights: { jump: 0.1, dive: 0.35, lateral: 0.55 }, intervalMult: 1.15, mouthFragility: 0.4 },
  },
  {
    speciesId: 'sandfish', nameKo: '도루묵', nameEn: 'Japanese Sandfish',
    // 모래·진흙 140~150m — 동해. 10~12월 산란을 위해 2~10m 연안으로 몰려든다
    habitat: ['sand', 'mud'], minDepthM: 2, maxDepthM: 150, preferredLayers: ['bottom'],
    baitPreference: { krill: 40, worm_blue: 35, lure: 25 },
    minCm: 10, maxCm: 30, meanCm: 18, sdCm: 3, lwrA: 0.0088, lwrB: 3.05, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '늦가을 산란기에만 연안 해조류로 붙는 동해 어종 — 알이 가득 찬 암컷이 별미',
    legalMinCm: 11, nightBonus: 1.5, tideActivity: flatTide(0.6),
    fight: { basePower: 0.2, patternWeights: { jump: 0.15, dive: 0.4, lateral: 0.45 }, intervalMult: 1.25, mouthFragility: 0.35 },
  },
  {
    speciesId: 'black_scraper', nameKo: '말쥐치', nameEn: 'Black Scraper',
    // 내만·암초·해조류 70~100m — 회유 1~3월 제주, 4~11월 남해>동해, 6~10월 제주>서해
    habitat: ['reef', 'structure'], minDepthM: 20, maxDepthM: 100, preferredLayers: ['mid', 'bottom'],
    baitPreference: { shellfish: 45, krill: 35, slater: 30, worm_blue: 20 },
    minCm: 12, maxCm: 36, meanCm: 22, sdCm: 4, lwrA: 0.013, lwrB: 3.05, bodyForm: 'globular', maleRatio: 0.5,
    sexNote: '쥐치보다 크고 길쭉한 쥐포의 주 원료 — 작은 입으로 미끼만 갉아먹는 악명 높은 미끼 도둑',
    // 쥐치류는 주행성 — 밤엔 취면(수면) 상태
    legalMinCm: 18, closedMonths: [5, 6, 7], nightBonus: 0.3, tideActivity: flatTide(0.65),
    fight: { basePower: 0.3, patternWeights: { jump: 0.15, dive: 0.4, lateral: 0.45 }, intervalMult: 1.25, mouthFragility: 0.25 },
  },
  // ── FISH_DATABASE 통합 추가분 (2026-07-16 — 기존 DB 어종을 오라클에 편입) ──
  {
    speciesId: 'largescale_blackfish', nameKo: '벵에돔', nameEn: 'Largescale Blackfish',
    // 조류 완만한 내만성 갯바위/암초/테트라포드, 해조류 무성한 곳 (실측 데이터 2026-07-16)
    habitat: ['reef', 'structure'], minDepthM: 3, maxDepthM: 15, preferredLayers: ['mid'],
    baitPreference: { bread: 50, krill: 30, slater: 25, worm_blue: 20 },
    minCm: 15, maxCm: 55, meanCm: 30, sdCm: 5, lwrA: 0.0205, lwrB: 3, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '수온·소음에 극도로 예민 — 이물감이 느껴지면 바로 뱉는 약은 입질. 금지체장 없음(20~23cm 미만 자율 방생 권장)',
    // 주행성 — 낮 찌낚시 대표 어종
    nightBonus: 0.5, tideActivity: sariPeak(0.4, 0.85),
    fight: { basePower: 0.7, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 0.9, mouthFragility: 0.3 },
  },
  {
    speciesId: 'longtail_blackfish', nameKo: '긴꼬리벵에돔', nameEn: 'Japanese Largescale Blackfish',
    // 조류 소통 원활한 외양성 암초 — 10~30m에 머물다 밑밥 반응 시 표층 1~5m까지 부상
    habitat: ['reef', 'open'], minDepthM: 10, maxDepthM: 30, preferredLayers: ['mid', 'surface'],
    baitPreference: { krill: 70, bread: 15, worm_blue: 15 },
    minCm: 20, maxCm: 60, meanCm: 38, sdCm: 7, lwrA: 0.0195, lwrB: 3, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '아가미 테두리 검은 띠 + 제비꼬리. 난류 선호(제주/남해 먼바다). 이빨이 날카로워 목줄을 잘 끊음. 22~25cm 미만 자율 방생',
    // 여름밤 제주 밤낚시 대물 실적 — 벵에돔과 달리 야간에도 활발
    nightBonus: 1.3, tideActivity: sariPeak(0.35, 0.95),
    fight: { basePower: 0.75, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 0.85, mouthFragility: 0.2, lineCutter: true },
  },
  {
    speciesId: 'hairtail', nameKo: '갈치', nameEn: 'Hairtail',
    // 진흙·모래 바닥 위를 회유 — 여름 50~100m, 겨울 70~120m (실측 데이터 2026-07-16)
    habitat: ['mud', 'sand', 'open'], minDepthM: 20, maxDepthM: 150, preferredLayers: ['mid', 'surface'],
    baitPreference: { fishcut: 60, krill: 20, lure: 20 },
    minCm: 40, maxCm: 130, meanCm: 70, sdCm: 15, lwrA: 0.00032, lwrB: 3.17, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '야간 집어등에 유집되는 은빛 회유어 — 이빨이 날카로워 목줄 주의. 법정 금지체장은 항문장 18cm(≈ 전장 47cm)',
    // 법정 기준은 항문장 18cm이나 게임은 전장(lengthCm)으로 판정 — 전장 환산값 47cm 사용
    legalMinCm: 47, closedMonths: [7],
    nightBonus: 2.5, tideActivity: flatTide(0.6),
    fight: { basePower: 0.45, patternWeights: { jump: 0.1, dive: 0.4, lateral: 0.5 }, intervalMult: 1.0, mouthFragility: 0.25, lineCutter: true },
  },
  {
    speciesId: 'yellowtail', nameKo: '방어', nameEn: 'Japanese Amberjack',
    habitat: ['open'], minDepthM: 5, maxDepthM: 40, preferredLayers: ['mid', 'surface'],
    baitPreference: { livefish: 50, lure: 35, krill: 15 },
    minCm: 50, maxCm: 150, meanCm: 90, sdCm: 18, lwrA: 0.0105, lwrB: 3.02, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '겨울 대방어 — 부시리와 함께 드랙을 치고 나가는 대형 회유어',
    // 여명/황혼 피딩 회유어 — 한밤엔 활성 급감. 금지체장 30cm (2026-07 리서치)
    legalMinCm: 30, nightBonus: 0.5, tideActivity: sariPeak(0.3, 0.85),
    fight: { basePower: 0.95, patternWeights: { jump: 0.2, dive: 0.25, lateral: 0.55 }, intervalMult: 0.75, mouthFragility: 0.05 },
  },
  {
    speciesId: 'red_snapper_rockfish', nameKo: '열기(불볼락)', nameEn: 'Goldeye Rockfish',
    habitat: ['reef'], minDepthM: 20, maxDepthM: 80, preferredLayers: ['bottom', 'mid'],
    baitPreference: { krill: 55, fishcut: 25, worm_king: 20 },
    minCm: 14, maxCm: 35, meanCm: 22, sdCm: 4, lwrA: 0.019, lwrB: 3, bodyForm: 'roundish', maleRatio: 0.5,
    nightBonus: 1.6, tideActivity: flatTide(0.6),
    fight: { basePower: 0.3, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 1.1, mouthFragility: 0.2 },
  },
  {
    speciesId: 'sea_bass', nameKo: '농어', nameEn: 'Japanese Seabass',
    habitat: ['open', 'structure'], minDepthM: 1, maxDepthM: 30, preferredLayers: ['mid', 'surface'],
    baitPreference: { lure: 45, livefish: 35, krill: 10, worm_blue: 10 },
    minCm: 30, maxCm: 110, meanCm: 60, sdCm: 14, lwrA: 0.0105, lwrB: 3, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '점프하며 아가미를 터는 에라 세척(바늘털이)의 대명사',
    legalMinCm: 30, nightBonus: 1.6, tideActivity: sariPeak(0.35, 0.9),
    fight: { basePower: 0.8, patternWeights: { jump: 0.45, dive: 0.2, lateral: 0.35 }, intervalMult: 0.85, mouthFragility: 0.25 },
  },
  {
    speciesId: 'striped_mullet', nameKo: '숭어(보리숭어)', nameEn: 'Flathead Grey Mullet',
    // 물 흐름 있는 연안 암초/내만, 표층 회유성 (실측 데이터 2026-07-16 — 방언: 개숭어/보리숭어)
    habitat: ['structure', 'open', 'mud'], minDepthM: 0.5, maxDepthM: 10, preferredLayers: ['surface', 'mid'],
    baitPreference: { worm_blue: 55, krill: 25, worm_king: 10, bread: 10, earthworm: 35 },
    minCm: 25, maxCm: 80, meanCm: 50, sdCm: 9, lwrA: 0.0105, lwrB: 3.05, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '꼬리가 V자로 깊게 갈라짐. 겨울엔 눈에 기름눈꺼풀(백태). 보리 익을 무렵(3~5월)이 제철 보리숭어',
    // 낮 표층 회유 — 밤엔 활성 저하
    nightBonus: 0.6, tideActivity: flatTide(0.7),
    fight: { basePower: 0.5, patternWeights: { jump: 0.5, dive: 0.1, lateral: 0.4 }, intervalMult: 0.9, mouthFragility: 0.3 },
  },
  {
    speciesId: 'redlip_mullet', nameKo: '가숭어(참숭어)', nameEn: 'So-iuy Mullet',
    // 진흙/모래 연안·강 하구(기수역), 숭어류 중 가장 크게 성장 (실측 데이터 2026-07-16)
    habitat: ['mud', 'sand'], minDepthM: 1, maxDepthM: 15, preferredLayers: ['surface', 'mid'],
    baitPreference: { worm_blue: 50, krill: 30, bread: 20, earthworm: 30 },
    minCm: 35, maxCm: 100, meanCm: 65, sdCm: 12, lwrA: 0.0105, lwrB: 3.05, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '눈 테두리가 선명한 노란색, 꼬리 끝이 일직선. 산란기 5~6월, 겨울(11~2월) 밀치회가 별미',
    // 낮 표층 회유 — 밤엔 활성 저하
    nightBonus: 0.6, tideActivity: flatTide(0.65),
    fight: { basePower: 0.65, patternWeights: { jump: 0.4, dive: 0.2, lateral: 0.4 }, intervalMult: 0.85, mouthFragility: 0.25 },
  },
  {
    speciesId: 'filefish', nameKo: '쥐치', nameEn: 'Thread-sail Filefish',
    // 갯바위·방파제 수중여 주변 5~30m (실측 데이터 2026-07-16)
    habitat: ['reef', 'structure'], minDepthM: 5, maxDepthM: 30, preferredLayers: ['mid'],
    baitPreference: { shellfish: 40, krill: 40, slater: 30, worm_blue: 20 },
    minCm: 10, maxCm: 30, meanCm: 18, sdCm: 4, lwrA: 0.021, lwrB: 3, bodyForm: 'globular', maleRatio: 0.5,
    sexNote: '작은 입으로 미끼를 갉아먹는 미끼 도둑 — 쥐포의 원료',
    // 쥐치류는 주행성 — 밤엔 취면(수면) 상태
    nightBonus: 0.25, tideActivity: flatTide(0.7),
    fight: { basePower: 0.2, patternWeights: { jump: 0.2, dive: 0.4, lateral: 0.4 }, intervalMult: 1.3, mouthFragility: 0.2 },
  },
  {
    speciesId: 'black_seabream', nameKo: '감성돔', nameEn: 'Black Seabream',
    habitat: ['reef'], minDepthM: 10, maxDepthM: 40, preferredLayers: ['bottom'],
    baitPreference: { crab: 40, corn: 30, slater: 25, krill: 20, worm_blue: 10, earthworm: 15 },
    minCm: 18, maxCm: 72, meanCm: 40, sdCm: 8, lwrA: 0.0179, lwrB: 2.95, bodyForm: 'deepBody',
    maleRatio: 0.5,
    sexRule: (len) => (len < 30 ? 0.9 : len < 40 ? 0.6 : 0.25),
    sexNote: '모두 수컷으로 태어나 4~5년생에 70~80%가 암컷으로 성전환',
    // 야행성 성향 — 밤 원투/찌낚시 대물 실적이 좋은 대표 어종
    legalMinCm: 25, closedMonths: [5], nightBonus: 1.5, tideActivity: sariPeak(0.4, 1.0),
    fight: { basePower: 0.75, patternWeights: { jump: 0.05, dive: 0.75, lateral: 0.2 }, intervalMult: 0.95, mouthFragility: 0.1 },
  },
  // ── 두족류 (에기 전용 — egiOnly) ─────────────────────
  {
    speciesId: 'squid', nameKo: '무늬오징어', nameEn: 'Bigfin Reef Squid',
    habitat: ['reef', 'structure', 'open'], minDepthM: 3, maxDepthM: 30, preferredLayers: ['mid', 'bottom'],
    baitPreference: { lure: 90 }, egiOnly: true,
    // ⚠ 무늬오징어 lengthCm = **전장** 기준 (두족류 관례인 외투장의 예외 — 실측 캡처 정합,
    //   2026-08-10 사용자 제공: 전장 30cm(몸통 10cm) = 400~500g / 전장 45cm(몸통 18cm) = 1.2~1.3kg).
    //   W = 0.015·L³ → 30cm 405g · 40cm 960g · 45cm 1,367g — 1kg 돌파는 전장 40.5cm부터.
    //   (구 wf 0.02는 45cm에서 1,823g로 캡처 대비 +46% 과체중이었음)
    minCm: 15, maxCm: 45, meanCm: 26, sdCm: 6, lwrA: 0.015, lwrB: 3, bodyForm: 'cephalopod', maleRatio: 0.5,
    sexNote: '가을 무늬오징어 시즌이 에깅 최성기 — 먹물 주의',
    // 야행성 — 야간 에깅이 최성기
    nightBonus: 1.6, tideActivity: sariPeak(0.4, 0.9),
    fight: { basePower: 0.4, patternWeights: { jump: 0.1, dive: 0.3, lateral: 0.6 }, intervalMult: 1.1, mouthFragility: 0.4 },
  },
  {
    speciesId: 'octopus', nameKo: '돌문어', nameEn: 'Common Octopus',
    // 남해·서해 따뜻한 연안 암초/방파제 바닥 — 대문어보다 소형(성체 최대 ~4kg 급)
    habitat: ['reef', 'structure'], minDepthM: 2, maxDepthM: 30, preferredLayers: ['bottom'],
    baitPreference: { lure: 80, crab: 30 }, egiOnly: true,
    minCm: 20, maxCm: 65, meanCm: 38, sdCm: 9, lwrA: 0.06, lwrB: 2.6, bodyForm: 'cephalopod', maleRatio: 0.5,
    sexNote: '따뜻한 남해권 돌문어 — 바닥에 붙는 힘이 강해 초반에 띄우는 것이 관건',
    // 야행성 — 밤에 은신처를 벗어나 사냥
    // 227차 — 참문어(동해 「돌문어」) 금어기 5.16~6.30(국가 기본 · 강원 적용) · 금지체중은 국가 기준 없음
    closedMonths: [5, 6], closedSeasons: [{ from: [5, 16], to: [6, 30] }],
    nightBonus: 1.5, tideActivity: flatTide(0.6),
    fight: { basePower: 0.55, patternWeights: { jump: 0.0, dive: 0.8, lateral: 0.2 }, intervalMult: 1.0, mouthFragility: 0.2 },
  },
  {
    speciesId: 'giant_octopus', nameKo: '대문어(피문어)', nameEn: 'Giant Pacific Octopus',
    // 동해 냉수대 암초 대형 문어 (Enteroctopus dofleini) — 작은 개체부터 팔 벌리면 사람만 한
    // 초대형까지 편차가 매우 큼. 동해안 대표 대물 두족류.
    habitat: ['reef', 'structure'], minDepthM: 5, maxDepthM: 80, preferredLayers: ['bottom'],
    baitPreference: { lure: 80, crab: 40 }, egiOnly: true,
    minCm: 30, maxCm: 200, meanCm: 80, sdCm: 40, lwrA: 0.115, lwrB: 2.32, bodyForm: 'cephalopod', maleRatio: 0.5,
    sexNote: '동해 대표 대물 문어 — 개체 편차가 커 작은 놈부터 수십 kg 대물까지 나온다',
    // 냉수성 야행성 — 동해 깊은 바닥
    // 227차 — 대문어는 금어기 없음 · 금지체중 600g(참문어와 다른 종 · 다른 규정)
    legalMinWeightG: 600,
    nightBonus: 1.5, tideActivity: flatTide(0.6),
    fight: { basePower: 0.85, patternWeights: { jump: 0.0, dive: 0.85, lateral: 0.15 }, intervalMult: 0.9, mouthFragility: 0.15 },
  },
  {
    speciesId: 'cuttlefish', nameKo: '갑오징어', nameEn: 'Cuttlefish',
    // 연안 방파제·모래 바닥에서 20~50cm 단차로 붙는 에깅 대상 (2026-07 리서치)
    habitat: ['structure', 'sand'], minDepthM: 5, maxDepthM: 50, preferredLayers: ['bottom'],
    baitPreference: { lure: 85 }, egiOnly: true,
    minCm: 10, maxCm: 30, meanCm: 17, sdCm: 4, lwrA: 0.055, lwrB: 2.9, bodyForm: 'cephalopod', maleRatio: 0.5,
    sexNote: '주야 무관하게 먹는 연안 에깅 입문 대상 — 바닥 단차에 에기를 붙여 노린다',
    nightBonus: 1.2, tideActivity: neapPeak(0.6, 0.75),
    fight: { basePower: 0.3, patternWeights: { jump: 0.0, dive: 0.6, lateral: 0.4 }, intervalMult: 1.2, mouthFragility: 0.3 },
  },
  {
    speciesId: 'swordtip_squid', nameKo: '한치(창꼴뚜기)', nameEn: 'Swordtip Squid',
    // 난류성 연안 두족류 (Uroteuthis edulis) — 제주·남해 여름 밤 집어등 채낚기 대상 (2026-08 리서치).
    // 서식 수심 30~170m이나, 밤이면 불빛을 따라 20~30m권 중층까지 떠오른다 → 연안 공략 가능.
    habitat: ['open', 'structure'], minDepthM: 15, maxDepthM: 120, preferredLayers: ['mid', 'surface'],
    baitPreference: { lure: 95 }, egiOnly: true,
    // 크기 = 외투장(몸통) 기준 — 두족류 공통 관례. 최대 외투장 35~40cm
    minCm: 12, maxCm: 40, meanCm: 22, sdCm: 5, lwrA: 0.016, lwrB: 3, bodyForm: 'cephalopod', maleRatio: 0.5,
    sexNote: '몸통이 가늘고 길어 같은 길이 무늬오징어보다 가볍다 — 여름 제주 밤바다의 주인공',
    // 두족류 중 가장 강한 야행성 (집어등 조업이 기본) — 야간 표층~중층에서 압도적
    nightBonus: 1.9, tideActivity: flatTide(0.65),
    fight: { basePower: 0.35, patternWeights: { jump: 0.05, dive: 0.35, lateral: 0.6 }, intervalMult: 1.15, mouthFragility: 0.45 },
  },
  {
    speciesId: 'flying_squid', nameKo: '살오징어', nameEn: 'Japanese Flying Squid',
    // 289차 — 사용자 결정 D6. 동해 회유성 오징어(Todarodes pacificus) — 가을 밤 방파제 불빛 아래 표층~중층으로 몰려온다.
    habitat: ['open', 'structure'], minDepthM: 5, maxDepthM: 200, preferredLayers: ['surface', 'mid'],
    baitPreference: { lure: 95 }, egiOnly: true,
    // 크기 = 외투장 — 법정 15cm 이하 방류 · 무게 W ≈ 0.026·L³(외투장 22cm ≈ 280g)
    minCm: 12, maxCm: 35, meanCm: 22, sdCm: 4, lwrA: 0.026, lwrB: 3, bodyForm: 'cephalopod', maleRatio: 0.5,
    legalMinCm: 15, closedSeasons: [{ from: [4, 1], to: [5, 31] }],
    sexNote: '몸통이 붉은 갈색 · 지느러미가 몸통 끝 마름모 — 가을 동해 밤바다의 오징어',
    // 밤 집어등 조업 어종 — 낮에는 깊이 내려가 연안에서 거의 안 문다
    nightBonus: 2.4, tideActivity: flatTide(0.6),
    fight: { basePower: 0.3, patternWeights: { jump: 0.05, dive: 0.4, lateral: 0.55 }, intervalMult: 1.1, mouthFragility: 0.5 },
  },
  // ── 루어/지깅 중대형 (2026-07 리서치 — 잿방어/삼치 신규) ──
  {
    speciesId: 'greater_amberjack', nameKo: '잿방어', nameEn: 'Greater Amberjack',
    // '바다의 폭군' — 남해·제주 급심 심해 지깅 대물 (최대 2m/40kg)
    habitat: ['open'], minDepthM: 30, maxDepthM: 150, preferredLayers: ['mid'],
    baitPreference: { lure: 55, livefish: 45 },
    minCm: 50, maxCm: 200, meanCm: 95, sdCm: 25, lwrA: 0.0125, lwrB: 3, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '이마가 각지고 눈을 가로지르는 사선 줄무늬로 방어와 구분 — 방어·부시리보다 힘이 강함',
    // 여명/황혼 피딩 회유어 — 한밤엔 활성 급감 (청물 주간 규칙)
    nightBonus: 0.45, tideActivity: sariPeak(0.3, 0.85),
    fight: { basePower: 1.0, patternWeights: { jump: 0.1, dive: 0.35, lateral: 0.55 }, intervalMult: 0.65, mouthFragility: 0.05 },
  },
  {
    speciesId: 'spanish_mackerel', nameKo: '삼치', nameEn: 'Japanese Spanish Mackerel',
    // 표층 고속 회유 이빨 포식자 — 메탈지그·스푼 고속 릴링, 해뜰녘·해질녘 집중
    habitat: ['open'], minDepthM: 0, maxDepthM: 50, preferredLayers: ['surface'],
    baitPreference: { lure: 70, livefish: 30, fishcut: 20 },
    minCm: 40, maxCm: 100, meanCm: 62, sdCm: 10, lwrA: 0.0042, lwrB: 3.1, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '날카로운 이빨 — 목줄이 쓸리기 쉬워 굵은 쇼크리더가 유리. 가을(9~11월)이 시즌',
    // 주행성 — 여명/황혼 피딩, 한밤 억제. 5월 금어기
    closedMonths: [5], nightBonus: 0.4, tideActivity: flatTide(0.7),
    fight: { basePower: 0.6, patternWeights: { jump: 0.2, dive: 0.1, lateral: 0.7 }, intervalMult: 0.75, mouthFragility: 0.35 },
  },
  // ══ 신규 어종 6종 (2026-07-25 실측 리서치 — 에셋 추가에 따른 DB 확보) ══
  {
    speciesId: 'yellowfin_puffer', nameKo: '까치복', nameEn: 'Yellowfin Puffer',
    habitat: ['reef', 'mixed', 'open'], minDepthM: 10, maxDepthM: 100, preferredLayers: ['bottom', 'mid'],
    baitPreference: { fishcut: 35, crab: 35, shellfish: 20, slater: 20, worm_blue: 15, krill: 10 },
    minCm: 20, maxCm: 50, meanCm: 33, sdCm: 7, lwrA: 0.019, lwrB: 3, bodyForm: 'globular', maleRatio: 0.5,
    sexNote: '등에 흰 줄무늬·노란 지느러미의 대형 참복류. 테트로도톡신 보유, 이빨로 목줄을 끊는다',
    nightBonus: 1.0, tideActivity: flatTide(0.65),
    fight: { basePower: 0.35, patternWeights: { jump: 0.1, dive: 0.5, lateral: 0.4 }, intervalMult: 1.1, mouthFragility: 0.1, lineCutter: true },
  },
  {
    speciesId: 'bartail_flathead', nameKo: '양태', nameEn: 'Bartail Flathead',
    habitat: ['sand', 'mud'], minDepthM: 5, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { livefish: 30, worm_king: 25, fishcut: 20, lure: 15, worm_blue: 10 },
    minCm: 25, maxCm: 90, meanCm: 55, sdCm: 12, lwrA: 0.0042, lwrB: 3.12, bodyForm: 'flat', maleRatio: 0.5,
    sexNote: '모래·펄 바닥에 몸을 묻고 매복하는 여름 대표 어종. 넓적한 머리와 큰 입으로 소어를 삼킨다',
    // 여명/황혼·야간 매복 포식자
    nightBonus: 1.3, tideActivity: flatTide(0.6),
    fight: { basePower: 0.4, patternWeights: { jump: 0.1, dive: 0.4, lateral: 0.5 }, intervalMult: 1.0, mouthFragility: 0.2 },
  },
  {
    speciesId: 'bluefin_searobin', nameKo: '성대', nameEn: 'Spiny Red Gurnard',
    habitat: ['sand', 'mud'], minDepthM: 20, maxDepthM: 150, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 30, fishcut: 25, krill: 20, lure: 15, shellfish: 10 },
    minCm: 15, maxCm: 40, meanCm: 27, sdCm: 6, lwrA: 0.0088, lwrB: 3.05, bodyForm: 'flat', maleRatio: 0.5,
    sexNote: '큰 가슴지느러미 아래 발가락 모양 유리기조로 모래 바닥을 기어 먹이를 찾는다',
    nightBonus: 1.0, tideActivity: flatTide(0.55),
    fight: { basePower: 0.25, patternWeights: { jump: 0.1, dive: 0.45, lateral: 0.45 }, intervalMult: 1.1, mouthFragility: 0.25 },
  },
  {
    speciesId: 'hagfish', nameKo: '먹장어', nameEn: 'Inshore Hagfish',
    habitat: ['mud'], minDepthM: 10, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { fishcut: 60, shellfish: 25, crab: 15 },
    minCm: 25, maxCm: 60, meanCm: 40, sdCm: 8, lwrA: 0.00075, lwrB: 3.1, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '턱이 없는 원구류(곰장어). 펄 바닥에 숨어 밤에 죽은 물고기를 파고드는 청소부 — 위협 시 점액 분비',
    nightBonus: 2.0, tideActivity: flatTide(0.55),
    fight: { basePower: 0.15, patternWeights: { jump: 0.05, dive: 0.6, lateral: 0.35 }, intervalMult: 1.3, mouthFragility: 0.1 },
  },
  {
    speciesId: 'halfbeak', nameKo: '학꽁치', nameEn: 'Japanese Halfbeak',
    habitat: ['open', 'structure'], minDepthM: 0, maxDepthM: 30, preferredLayers: ['surface'],
    baitPreference: { krill: 70, bread: 20, worm_blue: 10 },
    minCm: 18, maxCm: 40, meanCm: 28, sdCm: 5, lwrA: 0.0009, lwrB: 3.2, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '아랫턱이 바늘처럼 길게 뻗은 표층 회유어. 무리 지어 수면을 스치며 크릴 밑밥에 잘 모인다',
    // 주행성 표층 무리 — 약한 입가로 과텐션 시 잘 떨어짐
    nightBonus: 0.9, tideActivity: flatTide(0.75),
    fight: { basePower: 0.15, patternWeights: { jump: 0.4, dive: 0.1, lateral: 0.5 }, intervalMult: 1.1, mouthFragility: 0.55 },
  },
  {
    speciesId: 'northern_whiting', nameKo: '보리멸', nameEn: 'Japanese Whiting',
    habitat: ['sand'], minDepthM: 0, maxDepthM: 30, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 55, worm_king: 25, krill: 10, fishcut: 10 },
    minCm: 12, maxCm: 30, meanCm: 20, sdCm: 4, lwrA: 0.0068, lwrB: 3.05, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '여름 모래 해변 원투낚시의 대표 손맛. 갯지렁이 미끼에 잘 물며 은백색 몸이 파도밭을 훑는다',
    nightBonus: 0.9, tideActivity: flatTide(0.7),
    fight: { basePower: 0.2, patternWeights: { jump: 0.15, dive: 0.25, lateral: 0.6 }, intervalMult: 1.0, mouthFragility: 0.35 },
  },
  // ── 295차 — 섬 어종 넷(사용자 지시 「자리돔 · 혹돔 · 옥돔 · 참다랑어 추가」 · 294 조사: 제주 · 울릉 · 독도 돔류 · 등푸른)
  {
    speciesId: 'pearl_spot_chromis', nameKo: '자리돔', nameEn: 'Pearl-spot Chromis',
    // 제주 연안 암초 위 무리 — 「자리」(자리그물 · 자리물회) · 자리 방어의 미끼 (294 조사)
    habitat: ['reef'], minDepthM: 2, maxDepthM: 25, preferredLayers: ['mid', 'surface'],
    baitPreference: { krill: 60, worm_blue: 35, slater: 25, bread: 20, earthworm: 15 },
    minCm: 8, maxCm: 20, meanCm: 13, sdCm: 2.5, lwrA: 0.021, lwrB: 3.0, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '손가락만 한 작은 돔 — 떼로 몰려 찌를 톡톡 친다. 여름 산란기에 수컷이 알 자리를 지킨다',
    // 주행성 — 해가 지면 바위틈에 숨는다
    nightBonus: 0.3, tideActivity: flatTide(0.8),
    fight: { basePower: 0.1, patternWeights: { jump: 0.2, dive: 0.3, lateral: 0.5 }, intervalMult: 1.2, mouthFragility: 0.35 },
  },
  {
    speciesId: 'bulgyhead_wrasse', nameKo: '혹돔', nameEn: 'Bulgyhead Wrasse',
    // 암초 바닥의 대형 놀래기 — 이마에 혹이 선 수컷. 게 · 조개 · 성게를 이빨로 깨 먹는다 (울릉 · 제주)
    habitat: ['reef', 'structure'], minDepthM: 5, maxDepthM: 60, preferredLayers: ['bottom'],
    baitPreference: { crab: 60, shellfish: 55, urchin: 50, worm_king: 30, fishcut: 20 },
    minCm: 25, maxCm: 100, meanCm: 55, sdCm: 12, lwrA: 0.019, lwrB: 3.02, bodyForm: 'deepBody',
    maleRatio: 0.4,
    sexRule: (len) => (len > 60 ? 0.85 : 0.3),
    sexNote: '암컷 → 수컷 성전환 — 60cm를 넘긴 수컷은 이마의 혹과 턱이 불룩하다',
    // 놀래기류 — 밤에는 바위 틈에서 잔다
    nightBonus: 0.2, tideActivity: sariPeak(0.4, 0.8),
    fight: { basePower: 0.9, patternWeights: { jump: 0.05, dive: 0.65, lateral: 0.3 }, intervalMult: 0.9, mouthFragility: 0.08 },
  },
  {
    speciesId: 'red_tilefish', nameKo: '옥돔', nameEn: 'Red Tilefish',
    // 제주 깊은 모래 · 펄 바닥의 외줄낚시 — 30~200m. 금어기 7.21~8.20(수산자원관리법 시행령)
    habitat: ['sand', 'mud'], minDepthM: 30, maxDepthM: 200, preferredLayers: ['bottom'],
    baitPreference: { shellfish: 50, fishcut: 50, krill: 35, worm_king: 30, lure: 15 },
    minCm: 18, maxCm: 60, meanCm: 35, sdCm: 7, lwrA: 0.0125, lwrB: 3.0, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '머리가 네모지고 붉은 몸에 노란 세로줄 — 살이 희고 달아 제주에서는 제사상에 올린다',
    closedMonths: [7, 8], closedSeasons: [{ from: [7, 21], to: [8, 20] }],
    nightBonus: 0.7, tideActivity: flatTide(0.7),
    fight: { basePower: 0.5, patternWeights: { jump: 0.05, dive: 0.6, lateral: 0.35 }, intervalMult: 1.0, mouthFragility: 0.2 },
  },
  {
    speciesId: 'bluefin_tuna', nameKo: '참다랑어', nameEn: 'Pacific Bluefin Tuna',
    // 먼바다 표층 회유 — 동해(울산 · 울릉 · 독도) 여름 정치망 · 제주 남쪽 캐스팅 · 지깅. 가장 센 물고기
    habitat: ['open'], minDepthM: 10, maxDepthM: 200, preferredLayers: ['surface', 'mid'],
    baitPreference: { lure: 70, fishcut: 45, livefish: 60, krill: 10 },
    minCm: 50, maxCm: 300, meanCm: 110, sdCm: 30, lwrA: 0.019, lwrB: 3.0, bodyForm: 'fusiform', maleRatio: 0.5,
    // 324 — 실제 국내 어획대로 가른다(323 조사): 남해 · 제주 = 30kg 미만 어린 고기(80cm ≈ 10kg) /
    //  동해 · 울릉 · 독도 = 1.5 ~ 2m · 100 ~ 150kg급(180cm ≈ 111kg). 기본 분포(평균 110cm)는 종 전체의 기준 체장으로 남는다
    sizeBySea: {
      jeju: { minCm: 50, maxCm: 125, meanCm: 80, sdCm: 16 },
      south: { minCm: 50, maxCm: 125, meanCm: 80, sdCm: 16 },
      west: { minCm: 50, maxCm: 125, meanCm: 80, sdCm: 16 },
      east: { minCm: 130, maxCm: 270, meanCm: 180, sdCm: 20 },
      ulleung: { minCm: 130, maxCm: 270, meanCm: 180, sdCm: 20 },
    },
    sexNote: '한 번 달리면 줄이 수백 미터 풀린다 — 드랙을 잠그면 줄이 끊어지고, 놓아주면 바닥으로 박는다',
    nightBonus: 0.6, tideActivity: sariPeak(0.5, 0.9),
    fight: { basePower: 1.5, patternWeights: { jump: 0.1, dive: 0.6, lateral: 0.3 }, intervalMult: 0.55, mouthFragility: 0.05 },
  },
  // ── 324차 — 큰 회유어 셋(사용자 「이왕 종 추가하는 김에 눈다랑어, 황새치, 청새치도」) ──
  //  셋 다 따뜻한 물(쿠로시오 · 대마난류)을 타고 여름 ~ 가을에 제주 남쪽 · 동해로 올라오는 드문 고기다(`abundance`).
  //  체장은 **전장**(새치류는 부리 끝까지) — 체장-체중 식의 계수도 전장 기준으로 옮겨 적었다.
  {
    speciesId: 'bigeye_tuna', nameKo: '눈다랑어', nameEn: 'Bigeye Tuna',
    // 참다랑어보다 깊은 물(낮 100m 아래) · 눈이 크다. 우리 바다에서는 제주 남쪽 먼바다에 가끔
    habitat: ['open'], minDepthM: 30, maxDepthM: 300, preferredLayers: ['mid'],
    baitPreference: { lure: 60, fishcut: 55, livefish: 60, krill: 5 },
    minCm: 60, maxCm: 230, meanCm: 105, sdCm: 22, lwrA: 0.03661, lwrB: 2.90182, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '참다랑어보다 몸이 통통하고 눈이 크다 — 낮에는 깊이 머물다 해 질 녘에 떠오른다',
    abundance: 0.05, nightBonus: 1.1, tideActivity: sariPeak(0.5, 0.9),
    fight: { basePower: 1.4, patternWeights: { jump: 0.05, dive: 0.7, lateral: 0.25 }, intervalMult: 0.6, mouthFragility: 0.06 },
  },
  {
    speciesId: 'swordfish', nameKo: '황새치', nameEn: 'Swordfish',
    // 낮에는 수백 미터 아래, 밤에 표층으로 올라와 오징어 · 작은 물고기를 부리로 쳐서 먹는다. 동해 · 제주에 여름 ~ 가을
    habitat: ['open'], minDepthM: 20, maxDepthM: 600, preferredLayers: ['mid'],
    baitPreference: { livefish: 60, fishcut: 55, lure: 35 },
    minCm: 120, maxCm: 450, meanCm: 230, sdCm: 40, lwrA: 0.004145, lwrB: 3.074, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '납작한 칼 같은 긴 부리 · 비늘과 배지느러미가 없다 — 입이 물러 바늘이 잘 빠진다',
    abundance: 0.04, nightBonus: 1.6, tideActivity: sariPeak(0.5, 0.9),
    fight: { basePower: 1.5, patternWeights: { jump: 0.15, dive: 0.6, lateral: 0.25 }, intervalMult: 0.6, mouthFragility: 0.35 },
  },
  {
    speciesId: 'striped_marlin', nameKo: '청새치', nameEn: 'Striped Marlin',
    // 표층 회유 — 끌낚시(트롤링) 대상. 걸리면 수면 위로 연달아 뛴다. 제주 · 남해 · 동해 남부에 여름 ~ 가을
    habitat: ['open'], minDepthM: 0, maxDepthM: 150, preferredLayers: ['surface'],
    baitPreference: { lure: 75, livefish: 65, fishcut: 30 },
    minCm: 150, maxCm: 380, meanCm: 250, sdCm: 30, lwrA: 0.0042, lwrB: 3.0, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '둥근 창 같은 부리 · 옆구리에 푸른 가로줄 — 뛰어오르며 머리를 털어 바늘을 뱉는다',
    abundance: 0.06, nightBonus: 0.5, tideActivity: sariPeak(0.5, 0.9),
    fight: { basePower: 1.35, patternWeights: { jump: 0.55, dive: 0.15, lateral: 0.3 }, intervalMult: 0.5, mouthFragility: 0.3 },
  },
  // ── 322차 — 사용자 요청 9종: 청어과 셋(전어 · 청어 · 멸치) · 조기류 둘(참조기 · 백조기) · 바리류 넷(붉바리 · 자바리 · 다금바리 · 능성어) ──
  {
    speciesId: 'gizzard_shad', nameKo: '전어', nameEn: 'Dotted Gizzard Shad',
    // 내만 · 강어귀 표층~중층에 떼로 다닌다 — 가을(9~11월) 연안 방파제. 금어기 5.1~7.15(강원 · 경북 제외)
    habitat: ['sand', 'mud', 'open'], minDepthM: 0, maxDepthM: 30, preferredLayers: ['surface', 'mid'],
    baitPreference: { krill: 60, lure: 30, bread: 20, worm_blue: 10 },
    minCm: 12, maxCm: 32, meanCm: 21, sdCm: 3.5, lwrA: 0.0085, lwrB: 3.05, bodyForm: 'deepBody', maleRatio: 0.5,
    sexNote: '아가미 뒤에 검은 점 하나, 등지느러미 끝 줄기가 실처럼 길다 — 가을에 기름이 올라 구우면 고소하다',
    closedMonths: [5, 6, 7], closedSeasons: [{ from: [5, 1], to: [7, 15] }],
    closedSeasonExemptRegions: ['gangwon', 'sokcho', 'gangneung', 'donghae', 'samcheok', 'hometown', 'gyeongbuk', 'pohang', 'uljin', 'ulleung', 'dokdo'],
    // 주행성 — 낮에 떼로 표층을 돈다
    nightBonus: 0.6, tideActivity: sariPeak(0.5, 0.85),
    fight: { basePower: 0.12, patternWeights: { jump: 0.3, dive: 0.1, lateral: 0.6 }, intervalMult: 1.3, mouthFragility: 0.5 },
  },
  {
    speciesId: 'pacific_herring', nameKo: '청어', nameEn: 'Pacific Herring',
    // 찬물 고기 — 겨울(12~3월) 동해 연안 방파제에 떼로 붙는다(포항 · 영덕 · 속초). 금지체장 20cm 이하
    habitat: ['open', 'sand', 'structure'], minDepthM: 0, maxDepthM: 150, preferredLayers: ['surface', 'mid'],
    baitPreference: { krill: 60, lure: 40, worm_blue: 15, fishcut: 10 },
    minCm: 15, maxCm: 40, meanCm: 27, sdCm: 4, lwrA: 0.006, lwrB: 3.1, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '등은 짙은 청록, 배는 은백 — 과메기의 본래 재료다. 겨울 알배기는 소금구이가 으뜸',
    legalMinCm: 20, nightBonus: 1.3, tideActivity: flatTide(0.65),
    fight: { basePower: 0.16, patternWeights: { jump: 0.25, dive: 0.1, lateral: 0.65 }, intervalMult: 1.2, mouthFragility: 0.55 },
  },
  {
    speciesId: 'anchovy', nameKo: '멸치', nameEn: 'Japanese Anchovy',
    // 연안 표층을 큰 떼로 돈다 — 봄(기장 대멸) · 가을. 작은 바늘 여러 개(카드 채비)에 줄줄이 문다. 큰 고기의 먹이
    habitat: ['open', 'sand'], minDepthM: 0, maxDepthM: 60, preferredLayers: ['surface'],
    baitPreference: { krill: 45, lure: 35 },
    minCm: 5, maxCm: 17, meanCm: 10, sdCm: 2.2, lwrA: 0.0048, lwrB: 3.1, bodyForm: 'elongated', maleRatio: 0.5,
    sexNote: '물 위로 멸치 떼가 튀면 밑에 삼치 · 방어가 있다 — 성질이 급해 올리자마자 죽는다',
    // 밤에 불빛으로 모인다
    nightBonus: 1.4, tideActivity: flatTide(0.7),
    fight: { basePower: 0.1, patternWeights: { jump: 0.3, dive: 0.05, lateral: 0.65 }, intervalMult: 1.4, mouthFragility: 0.7 },
  },
  {
    speciesId: 'yellow_croaker', nameKo: '참조기', nameEn: 'Small Yellow Croaker',
    // 서해 · 남해 서쪽 모래 · 펄 바닥 20~160m — 추자도 · 흑산도 선상 외줄. 금지체장 15cm 이하 · 금어기 7.1~7.31
    habitat: ['sand', 'mud'], minDepthM: 20, maxDepthM: 160, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 55, worm_king: 40, krill: 35, fishcut: 30, shellfish: 20 },
    minCm: 12, maxCm: 40, meanCm: 24, sdCm: 4.5, lwrA: 0.0105, lwrB: 3.0, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '배가 황금빛이고 부레로 「구구」 운다 — 소금에 절여 말리면 굴비',
    legalMinCm: 15, closedMonths: [7], closedSeasons: [{ from: [7, 1], to: [7, 31] }],
    // 사리 무렵 물이 셀 때 떼가 움직인다
    nightBonus: 1.2, tideActivity: sariPeak(0.5, 0.9),
    fight: { basePower: 0.3, patternWeights: { jump: 0.05, dive: 0.55, lateral: 0.4 }, intervalMult: 1.1, mouthFragility: 0.3 },
  },
  {
    speciesId: 'white_croaker', nameKo: '백조기', nameEn: 'White Croaker',
    // 표준명 보구치 — 서해 · 남해 여름(6~9월) 선상 대표 어종. 모래 · 펄 바닥 10~100m
    habitat: ['sand', 'mud'], minDepthM: 10, maxDepthM: 100, preferredLayers: ['bottom'],
    baitPreference: { worm_blue: 60, worm_king: 40, krill: 30, fishcut: 25, shellfish: 20 },
    minCm: 15, maxCm: 50, meanCm: 28, sdCm: 5, lwrA: 0.0098, lwrB: 3.03, bodyForm: 'roundish', maleRatio: 0.5,
    sexNote: '표준명은 보구치 — 몸이 은백색이라 낚시꾼은 백조기라 부른다. 올리면 부레로 「뽀드득」 운다',
    nightBonus: 0.9, tideActivity: sariPeak(0.5, 0.85),
    fight: { basePower: 0.35, patternWeights: { jump: 0.05, dive: 0.55, lateral: 0.4 }, intervalMult: 1.05, mouthFragility: 0.3 },
  },
  {
    speciesId: 'redspotted_grouper', nameKo: '붉바리', nameEn: 'Red-spotted Grouper',
    // 남해 · 제주 얕은 암초 5~60m — 여름(6~9월). 낮에는 굴에 박혀 있다가 해 질 녘에 나온다
    habitat: ['reef', 'structure'], minDepthM: 5, maxDepthM: 60, preferredLayers: ['bottom'],
    baitPreference: { livefish: 50, lure: 40, fishcut: 40, krill: 30, worm_king: 30, crab: 20 },
    minCm: 18, maxCm: 58, meanCm: 33, sdCm: 6.5, lwrA: 0.0125, lwrB: 3.05, bodyForm: 'roundish', maleRatio: 0.3,
    // 바리류는 암컷으로 자라 크면 수컷으로 바뀐다
    sexRule: (len) => (len > 40 ? 0.75 : len > 32 ? 0.3 : 0.05),
    sexNote: '갈색 몸에 붉은 점이 빽빽하다 — 암컷으로 자라 40cm 무렵 수컷으로 바뀐다. 여름 횟감의 으뜸',
    nightBonus: 1.4, tideActivity: twinPeak(0.45, 0.85, 0.55),
    abundance: 0.45,   // 자원이 줄어 귀하다(방류로 받치는 어종)
    fight: { basePower: 0.7, patternWeights: { jump: 0.02, dive: 0.8, lateral: 0.18 }, intervalMult: 0.95, mouthFragility: 0.12 },
  },
  {
    speciesId: 'longtooth_grouper', nameKo: '자바리', nameEn: 'Longtooth Grouper',
    // 제주에서 「다금바리」라 부르는 그 고기(표준명 자바리). 암초 굴 15~200m — 밤에 나오는 큰 바리. 가끔 낚인다
    habitat: ['reef', 'structure'], minDepthM: 15, maxDepthM: 200, preferredLayers: ['bottom'],
    baitPreference: { livefish: 60, fishcut: 50, lure: 25, crab: 15 },
    minCm: 30, maxCm: 136, meanCm: 62, sdCm: 16, lwrA: 0.0122, lwrB: 3.07, bodyForm: 'roundish', maleRatio: 0.3,
    sexRule: (len) => (len > 90 ? 0.8 : len > 70 ? 0.35 : 0.05),
    sexNote: '제주에서는 다금바리라 부른다 — 비스듬한 짙은 띠 여섯 줄, 굴에 박히면 꺼내기 어렵다. 돌돔보다 귀한 횟감',
    nightBonus: 1.7, tideActivity: twinPeak(0.4, 0.85, 0.5),
    abundance: 0.08,   // 제주에서도 가끔
    fight: { basePower: 1.05, patternWeights: { jump: 0, dive: 0.85, lateral: 0.15 }, intervalMult: 0.85, mouthFragility: 0.06 },
  },
  {
    speciesId: 'sawedged_perch', nameKo: '다금바리', nameEn: 'Saw-edged Perch',
    // 표준명 다금바리 — 깊은 암초 80~260m. 서태평양 분포의 끝자락이라 아주 드물다(5~8월에 가끔 · 1m 안팎)
    habitat: ['reef', 'mixed'], minDepthM: 80, maxDepthM: 260, preferredLayers: ['bottom'],
    baitPreference: { fishcut: 55, livefish: 55, lure: 30 },
    minCm: 40, maxCm: 130, meanCm: 82, sdCm: 16, lwrA: 0.0105, lwrB: 3.05, bodyForm: 'fusiform', maleRatio: 0.5,
    sexNote: '아가미뚜껑에 굵은 가시가 있고 주둥이가 뾰족하다 — 제주 다금바리(자바리)와는 다른 고기. 평생 한 번 보기 어렵다',
    nightBonus: 1.0, tideActivity: flatTide(0.6),
    abundance: 0.035,   // 분포의 끝자락 — 아주 드물다
    fight: { basePower: 0.95, patternWeights: { jump: 0, dive: 0.75, lateral: 0.25 }, intervalMult: 0.9, mouthFragility: 0.08 },
  },
  {
    speciesId: 'sevenband_grouper', nameKo: '능성어', nameEn: 'Sevenband Grouper',
    // 남해 · 제주 말로 구문쟁이 — 암초 5~150m. 일곱 줄 가로띠는 클수록 흐려진다
    habitat: ['reef', 'structure'], minDepthM: 5, maxDepthM: 150, preferredLayers: ['bottom'],
    baitPreference: { livefish: 55, fishcut: 45, lure: 35, crab: 20, krill: 15 },
    minCm: 25, maxCm: 110, meanCm: 50, sdCm: 13, lwrA: 0.0135, lwrB: 3.05, bodyForm: 'roundish', maleRatio: 0.3,
    sexRule: (len) => (len > 80 ? 0.8 : len > 60 ? 0.35 : 0.05),
    sexNote: '구문쟁이라고도 한다 — 몸에 짙은 가로띠 일곱 줄. 살이 단단하고 달아 자바리 못지않다',
    nightBonus: 1.3, tideActivity: twinPeak(0.45, 0.85, 0.55),
    abundance: 0.5,   // 암초에 드문드문
    fight: { basePower: 0.9, patternWeights: { jump: 0, dive: 0.8, lateral: 0.2 }, intervalMult: 0.9, mouthFragility: 0.08 },
  },
];

/** 322차 — 이 지역에서는 이 어종의 금어기가 걸리지 않는가(전어 — 강원 · 경북 제외) */
export function isClosedSeasonExempt(
  spec: Pick<FishMasterSpec, 'closedSeasonExemptRegions'>, regionId: string | undefined | null,
): boolean {
  const r = regionId ?? '';
  return !!r && !!spec.closedSeasonExemptRegions?.some((k) => r.includes(k));
}

/** 스폰/입질 컨텍스트 */
export interface SpawnContext {
  /** 현재 미끼 수심 (m) */
  depthZ: number;
  /** 착수 지점 바닥 수심 (m) */
  zMax: number;
  /** 지역 ID */
  region: string;
  /** 물때 (1~15) */
  tidePhase: number;
  /** 월 (1~12) */
  month: number;
  /** 227차 — 오늘 날짜(1~31). 없으면 금어기를 달 단위로 본다 */
  day?: number;
  /** 현재 미끼 종류 */
  baitKey: BaitKey;
  /** 미끼가 여 밭(암초) 지형에 있는지 */
  inReef: boolean;
  /**
   * 378차(F08) — 바위가 아닌 바닥이 모래인지 진흙인지(`softBottomKindAt`). 없으면 옛 판정(모래 · 진흙을 가르지 않는다).
   * `inReef`가 참이면 읽지 않는다.
   */
  softBottom?: 'sand' | 'mud';
  /** 야간 여부 */
  isNight: boolean;
  /**
   * 지역 어획량 기반 스폰 가중 배율 (speciesId → 배율).
   * KOSIS 시도별 어종별 어획량 API를 캐시한 값 — 미지정 어종은 1.0.
   */
  catchWeightBySpecies?: Partial<Record<string, number>>;

  // ── 루어 채비 연동 (LureSpec 데이터 소비) ──────────────
  /**
   * 스폰 후보 제한 (에기 spawnBinding 등). 지정 시 이 speciesId만 후보에 남는다.
   * egiOnly 두족류는 이 필터에 포함될 때만 등장한다.
   */
  speciesFilter?: string[];
  /** 어종별 타겟 가중치 (LureSpec.speciesWeightBias) — weight ×(1+bias) */
  speciesWeightBias?: Partial<Record<string, number>>;
  /** 서식 성향 가중 (LureSpec.targetHabitatBias) — 서식 지형 교집합이면 가중 */
  habitatBias?: string[];

  // ── 크기 등급/행동 규칙 연동 (SizeTierRules — 2026-07) ──
  /** 루어 채비 총중량 (g) — 클수록 대물 tier 가중. 미끼 채비면 미지정 */
  lureWeightG?: number;
  /**
   * 포말지대(백파·파도치는 여/직벽 앞) 여부 — 농어 야간 예외 룰.
   * 야간 + 포말이면 농어 스폰·입질이 대폭 강세(surfNightBonus).
   */
  inWashZone?: boolean;
  /** 보일링 히트 등 필드 이벤트 tier 상향 가중 */
  eventTierBoost?: boolean;
  /** 204차 — 물때 대물 가중 0~1(`tideFlowSizeBias` — 물돌이·끝들물) */
  sizeBias?: number;
  /** 205차 — 지금 물때 흐름 단계(있으면 어종별 단계 선호 · 단계 대물 가중을 건다) */
  flowPhase?: TideFlowPhase;
  /** 205차 — 사리·조금 세기 0~1(`TideInfo.currentStrength`) — 없으면 0.5 */
  tideStrength01?: number;
  /** 205차 — 물때 효과 지역 계수(`tideRegionK` — 동해 0.3) — 없으면 1 */
  tideRegionK?: number;

  // ── 289차 — 존재 가중(바다 · 계절 · 수온 — `rules/SpeciesPresence.ts`) ──
  /** 실측 수온(℃) — 없으면 지역 × 달 평년 수온 */
  waterTempC?: number;
  /** 진행 중인 이야기가 찾는 어종(존재 가중 하한 `TUNING.presence.storyFloor`) */
  storyTargets?: readonly string[];
  /** dev · 시험 — 존재 가중을 끈다(288차까지의 분포) */
  presenceOff?: boolean;
}

/** 당첨 물고기 결과 */
export interface SpawnedFish {
  speciesId: string;
  nameKo: string;
  lengthCm: number;
  weightG: number;
  sex: 'M' | 'F';
  isUndersized: boolean;
  isClosedSeason: boolean;
  /**
   * 방생 사유가 금어기·금지체장이 아닌 별도 규정일 때의 안내 (188차 — 강원 조례 대문어 8kg).
   * 있으면 `isClosedSeason`도 true로 세워 기존 방생 경로를 그대로 탄다.
   */
  protectReasonKo?: string;
  protectReasonEn?: string;
  /** 파이팅 힘 계수 (크기 × 어종 기본 힘) */
  powerFactor: number;
  /** 어종 파이팅 프로필 */
  fight: FightProfile;
  /** 목줄 절단 어종 (복어류) */
  lineCutter: boolean;
  /** 체형 — 파이트 물리(형상 배수)가 소비 */
  bodyForm: FishBodyForm;
  /**
   * 비만도(condition factor) — 1.0이 그 체장의 표준 무게. 계절·산란 상태·개체 편차로
   * 같은 길이라도 무게가 달라진다(겨울 영양 상태·알 밴 개체 = 1 초과).
   */
  conditionFactor: number;
  sexNote?: string;
}

/**
 * 체장 → 표준 체중(g) — **W = a·L^b** (비만도 미적용 기준값).
 * 도감·시세·시뮬이 "그 길이의 표준 무게"를 물을 때 쓴다.
 */
/** 324 — 그 지역(바다)에서 이 어종의 체장 분포 — `sizeBySea`에 그 바다가 없으면 기본 분포 */
export function fishSizeModeFor(spec: FishMasterSpec, regionId: string | undefined | null): FishSizeMode {
  return spec.sizeBySea?.[seaOf(regionId)] ?? spec;
}

export function standardWeightG(spec: Pick<FishMasterSpec, 'lwrA' | 'lwrB'>, lengthCm: number): number {
  return spec.lwrA * Math.pow(Math.max(0.1, lengthCm), spec.lwrB ?? 3);
}

/**
 * speciesId → 그 체장의 **표준 체중(g)**. 클라이언트(도감·상세보기·dev 지급)가 무게를
 * 자체 근사식으로 다시 만들지 않도록 하는 단일 진입점 — 오라클 미등재는 범용 근사.
 */
export function speciesStandardWeightG(speciesId: string, lengthCm: number): number {
  const spec = ORACLE_FISH_DB.find((f) => f.speciesId === speciesId);
  return spec ? standardWeightG(spec, lengthCm) : 0.015 * Math.pow(Math.max(0.1, lengthCm), 3);
}

/**
 * 비만도(condition factor) — 같은 체장이라도 무게가 달라지는 이유 3가지를 합성한다.
 *  ① 저수온기(겨울) 영양 상태 — 지방을 축적해 살이 오른다
 *  ② 산란 상태 — 산란기(금어기 = 산란 보호기로 간주)엔 알·정소로 무겁고, **직후 한 달은 홀쭉**
 *  ③ 개체 편차 — 정규분포(sd = TUNING.lwr.varianceSd)
 * @param month 1~12 (KST 기준 현재 월)
 * @param roll  개체 편차 표준편차 배수 (표준정규 난수). 미지정 = 0(편차 없음)
 */
export function conditionFactorFor(
  spec: Pick<FishMasterSpec, 'closedMonths'>, month: number, roll = 0,
): number {
  const L = TUNING.lwr;
  let k = 1;
  if (L.winterMonths.includes(month)) k += L.winterGain;
  const spawn = spec.closedMonths;
  if (spawn && spawn.length > 0) {
    if (spawn.includes(month)) k += L.roeGain;
    // 산란 직후 = 금어기 마지막 달의 다음 달
    else if (month === (Math.max(...spawn) % 12) + 1) k -= L.postSpawnLoss;
  }
  k += roll * L.varianceSd;
  return Math.max(L.minFactor, Math.min(L.maxFactor, k));
}

/** 정규 분포 난수 (Box-Muller) */
function gaussian(mean: number, sd: number): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v) * sd;
}

/** 수심(m)/바닥 수심 비율로 수심층 분류 */
export function classifyLayer(depthZ: number, zMax: number): SwimLayer {
  const ratio = zMax > 0 ? depthZ / zMax : 0;
  if (ratio < 0.33) return 'surface';
  if (ratio < 0.72) return 'mid';
  return 'bottom';
}

/** 지형 적합 여부 */
function terrainFit(spec: FishMasterSpec, inReef: boolean, softBottom?: 'sand' | 'mud'): number {
  const reefLike = spec.habitat.some((h) => h === 'reef' || h === 'structure');
  const sandLike = spec.habitat.some((h) => h === 'sand' || h === 'mud' || h === 'open');
  const mixed = spec.habitat.includes('mixed');
  if (inReef) return reefLike || mixed ? 1 : 0.15;
  if (!softBottom) return sandLike || mixed ? 1 : 0.25;
  return softBottomFit(spec.habitat, softBottom);
}

/**
 * 378차(F08) — 바위 아닌 바닥(모래 · 진흙)에서의 지형 적합.
 * 그 바닥을 맨 앞에 적은 종 1 · 뒤에 적은 종 `TUNING.bottom.secondFit` · 중층 · 섞인 바닥 종 1 ·
 * 다른 무른 바닥만 사는 종 `TUNING.bottom.otherSoftFit` · 바위 종 0.25(옛 값).
 */
export function softBottomFit(habitat: readonly HabitatTerrain[], kind: 'sand' | 'mud'): number {
  const i = habitat.indexOf(kind);
  if (i === 0) return 1;
  if (habitat.includes('open') || habitat.includes('mixed')) return 1;
  if (i > 0) return TUNING.bottom.secondFit;
  if (habitat.includes(kind === 'sand' ? 'mud' : 'sand')) return TUNING.bottom.otherSoftFit;
  return 0.25;
}

/**
 * 어종 고유의 입질 조건 가중 — 수심층 · 서식 수심 · 지형 · 미끼 · 물때 · 주야간 (다른 어종·통계·채비 가중 제외).
 * 195차 — 스폰 가중(`weightedCandidates`)과 어종 활성도(`speciesBiteReadiness`)가 같은 식을 쓴다.
 */
function intrinsicWeight(spec: FishMasterSpec, ctx: SpawnContext): number {
  const layer = classifyLayer(ctx.depthZ, ctx.zMax);
  const tideIdx = Math.min(14, Math.max(0, Math.round(ctx.tidePhase) - 1));
  // 수심층 적합 — 선호층 1.0 / 인접층 0.15 / 두 층 어긋남 0.03
  // (저서 어종이 표층에, 표층 회유어가 바닥에 나타나는 일은 사실상 없어야 한다)
  const layerOrder: Record<SwimLayer, number> = { surface: 0, mid: 1, bottom: 2 };
  const layerDist = Math.min(
    ...spec.preferredLayers.map((l) => Math.abs(layerOrder[l] - layerOrder[layer])),
  );
  const layerW = layerDist === 0 ? 1 : layerDist === 1 ? 0.15 : 0.03;
  // 서식 수심 범위 적합 (바닥 수심 기준 느슨하게)
  const depthW = ctx.zMax >= spec.minDepthM * 0.5 && ctx.zMax <= spec.maxDepthM * 1.5 ? 1 : 0.2;
  // 지형 적합
  const terrW = terrainFit(spec, ctx.inReef, ctx.softBottom);
  // 미끼 선호도 (미정의 미끼는 기본 5)
  const baitW = Math.max(0.03, baitPrefOf(spec, ctx.baitKey) / 50);
  // 물때 활성도
  const tideW = Math.max(0.05, spec.tideActivity[tideIdx] ?? 0.5);
  // 주야간 — 야간엔 nightBonus 그대로 (야행성 증폭 / 주행성 nb<1 억제),
  // 주간엔 강한 야행성(nb>1.5)만 0.55로 억제하고 주행성은 1.0 유지
  const nb = spec.nightBonus ?? 1;
  const dayNightW = ctx.isNight ? nb : nb > 1.5 ? 0.55 : 1;
  // 205차 — 어종별 물때 흐름 선호(감성돔 초들물 · 참돔 중물 · 벵에돔 물돌이 약세 …) — 사리·지역으로 눌린다
  const phaseW = ctx.flowPhase
    ? speciesTidePhaseMult(spec.speciesId, ctx.flowPhase, ctx.tideStrength01 ?? 0.5, ctx.tideRegionK ?? 1)
    : 1;
  // 322차 — 개체 수가 적은 어종(자바리 · 다금바리 …)은 조건이 다 맞아도 드물다
  return layerW * depthW * terrW * baitW * tideW * dayNightW * phaseW * (spec.abundance ?? 1);
}

/** 후보 어종 + 가중치 계산 (스폰/미끼 친화도 공용) */
/**
 * 248차 — 이 어종의 미끼 선호(0~100). 표에 없으면 기본 5 — 땅지렁이만은 표에 없을 때 청갯지렁이 선호의 4할
 * (바닷물에 넣으면 금방 늘어진다 — `EarthwormRules.earthwormSeaPref`).
 */
export function baitPrefOf(spec: Pick<FishMasterSpec, 'baitPreference'>, key: BaitKey): number {
  const v = spec.baitPreference[key];
  if (v !== undefined) return v;
  return key === 'earthworm' ? earthwormSeaPref(spec.baitPreference.worm_blue) : 5;
}

function weightedCandidates(ctx: SpawnContext): { spec: FishMasterSpec; weight: number }[] {
  // 289차 — 존재 가중(바다 · 계절 · 수온)은 후보를 거른 **뒤에** 곱한다 — 드문 어종도 후보에서 빠지지 않는다(D1 「드물게」)
  return baseCandidates(ctx).map((c) => ({ spec: c.spec, weight: c.weight * speciesPresence(c.spec.speciesId, ctx) }));
}

/** 존재 가중을 곱하기 전의 후보 · 가중(미끼 · 지형 · 수심층 · 물때 · 주야 · 통계 · 채비) */
function baseCandidates(ctx: SpawnContext): { spec: FishMasterSpec; weight: number }[] {
  const filterSet = ctx.speciesFilter && ctx.speciesFilter.length > 0 ? new Set(ctx.speciesFilter) : null;

  return ORACLE_FISH_DB.map((spec) => {
    // 에기 전용 두족류는 스폰 필터에 포함될 때만 후보에 오른다
    if (spec.egiOnly && !(filterSet && filterSet.has(spec.speciesId))) return { spec, weight: 0 };
    // 스폰 필터가 있으면 그 어종만 남긴다 (에기 spawnBinding)
    if (filterSet && !filterSet.has(spec.speciesId)) return { spec, weight: 0 };

    // 지역 어획량 통계 가중 (KOSIS 캐시 — 없으면 1.0)
    const catchW = ctx.catchWeightBySpecies?.[spec.speciesId] ?? 1;
    // 루어 타겟 가중 (speciesWeightBias) + 서식 성향 가중 (habitatBias)
    const lureBias = 1 + (ctx.speciesWeightBias?.[spec.speciesId] ?? 0);
    const habW = ctx.habitatBias && ctx.habitatBias.some((h) => spec.habitat.includes(h as HabitatTerrain)) ? 1.3 : 1;
    // 농어 포말/야간 예외 (surfNightBonus) — 포말지대 + 야간이면 대폭 강세
    const washW = spec.speciesId === 'sea_bass' && ctx.inWashZone && ctx.isNight ? 2.2 : 1;

    return { spec, weight: intrinsicWeight(spec, ctx) * catchW * lureBias * habW * washW };
  }).filter((c) => c.weight > 0.001);
}

/**
 * 어종 활성도(0~1) — 195차 무리 걸림의 「입질 확률」.
 * 지금 조건에서 그 어종 고유의 입질 가중을 **그 어종이 가장 잘 무는 조건**(선호층 · 서식 수심 · 맞는 지형 ·
 * 가장 좋아하는 미끼 · 최고 물때 · 유리한 주야간)의 가중으로 나눈 값. 다른 어종이 얼마나 많은지와는 무관하다
 * (떼가 먹이를 쫓는 정도를 본다). 후보 몫(`speciesBiteShare`)은 어종이 수십 종이라 최대 20~25%에 머문다.
 */
export function speciesBiteReadiness(ctx: SpawnContext, speciesId: string): number {
  const spec = ORACLE_FISH_DB.find((s) => s.speciesId === speciesId);
  if (!spec) return 0;
  const baitBest = Math.max(5, ...Object.values(spec.baitPreference).map((v) => v ?? 0));
  const tideBest = Math.max(...spec.tideActivity);
  const nb = spec.nightBonus ?? 1;
  // 205차 — 최고 물때 단계 배율도 기준에 넣는다(안 넣으면 선호 단계에서 1을 넘어 잘려 정보가 사라진다)
  const phaseBest = ctx.flowPhase
    ? speciesTidePhaseBest(speciesId, ctx.tideStrength01 ?? 0.5, ctx.tideRegionK ?? 1) : 1;
  const ideal = Math.max(0.03, baitBest / 50) * Math.max(0.05, tideBest) * Math.max(1, nb) * phaseBest;
  // 289차 — 그 바다에 없거나 물이 맞지 않으면 떼도 없다(계절은 무리 걸림이 따로 제철로 본다 — 두 번 곱하지 않는다)
  const here = ctx.presenceOff ? 1 : seaPresence(speciesId, ctx.region) * tempPresence(speciesId, presenceSstC(ctx));
  return Math.min(1, (intrinsicWeight(spec, ctx) / ideal) * here);
}

/**
 * 289차 — 존재 가중이 입질 **빈도**에 거는 배율(`TUNING.presence.rateFloor` ~ 1).
 * 후보 가중을 존재 가중 전 · 후로 합쳐 비율을 내고 `rateExponent`로 누른다 — 철 밖 · 차가운 물에서는 무는 고기 자체가 적다
 * (겨울 서해 · 한여름 동해 냉수대). 어종 고르기와는 따로 1인칭 씬이 입질 확률에 곱한다.
 */
export function presenceBiteRate(ctx: SpawnContext): number {
  if (ctx.presenceOff) return 1;
  const base = baseCandidates(ctx);
  const raw = base.reduce((a, c) => a + c.weight, 0);
  if (raw <= 0) return 1;
  const withP = base.reduce((a, c) => a + c.weight * speciesPresence(c.spec.speciesId, ctx), 0);
  const P = TUNING.presence;
  return Math.min(1, Math.max(P.rateFloor, Math.pow(withP / raw / Math.max(0.01, P.rateRef), P.rateExponent)));
}

/**
 * 이 조건에서 물 수 있는 어종 수 (193차) — 필터(반짝이 카드 채비 = 전갱이 전용 등)가 걸렸을 때
 * 후보가 0이면 `spawnFish`는 전 어종으로 폴백하므로, 입질 자체를 막으려면 호출측이 먼저 이것을 본다.
 */
export function candidateCount(ctx: SpawnContext): number {
  return weightedCandidates(ctx).length;
}

/**
 * 이 조건에서 입질이 오면 그것이 이 어종일 확률(0~1) — 후보 가중치 중 그 어종의 몫 (195차 무리 걸림 판정).
 * 후보가 없으면 0.
 */
export function speciesBiteShare(ctx: SpawnContext, speciesId: string): number {
  const candidates = weightedCandidates(ctx);
  const total = candidates.reduce((a, c) => a + c.weight, 0);
  if (total <= 0) return 0;
  return (candidates.find((c) => c.spec.speciesId === speciesId)?.weight ?? 0) / total;
}

/**
 * 현재 미끼/지형/수심 조건의 미끼 친화도 (0.25 ~ 1.6).
 * BiteProbabilityEngine의 기본 입질 확률에 곱해 사용한다.
 */
export function getBaitAffinity(ctx: SpawnContext): number {
  const candidates = weightedCandidates(ctx);
  if (candidates.length === 0) return 0.25;
  const totalW = candidates.reduce((a, c) => a + c.weight, 0);
  // 가중 평균 미끼 선호도
  const avgPref = candidates.reduce(
    (a, c) => a + baitPrefOf(c.spec, ctx.baitKey) * c.weight, 0,
  ) / totalW;
  return Math.min(1.6, Math.max(0.25, avgPref / 40));
}

/** 체장 하나를 뽑는다 — `spawnFish`와 크기 기준표(`tools/gen_catch_rank.mjs`)가 함께 쓴다 */
export function rollFishLength(picked: FishMasterSpec, ctx: Pick<SpawnContext, 'region' | 'zMax' | 'isNight' | 'lureWeightG' | 'eventTierBoost' | 'sizeBias' | 'flowPhase' | 'tideStrength01' | 'tideRegionK'>): number {
  // 개체 생성 — tier 등재 어종(중대형 회유어)은 크기 등급 규칙으로 길이 결정:
  // 루어 무게↑ → 대물 가중 / 청물 야간 = 소형만 / 얕은 수심 = 중·대형 저확률.
  // 미등재 어종은 기존 가우시안 분포 그대로.
  // 205차 — 공통 단계 대물 가중 + 그 어종만의 단계 대물 가중(감성돔 물돌이 · 참돔 강물 …)
  const sizeBias = Math.min(1, (ctx.sizeBias ?? 0) + (ctx.flowPhase
    ? speciesTideSizeBias(picked.speciesId, ctx.flowPhase, ctx.tideStrength01 ?? 0.5, ctx.tideRegionK ?? 1) : 0));
  // 324 — 바다마다 크기 무리가 다른 어종은 그 바다의 분포로
  const size = fishSizeModeFor(picked, ctx.region);
  const tiered = rollTieredLength(picked.speciesId, size.minCm, size.maxCm, {
    lureWeightG: ctx.lureWeightG,
    zMax: ctx.zMax,
    isNight: ctx.isNight,
    eventTierBoost: ctx.eventTierBoost,
    sizeBias,
  });
  return Math.round(
    (tiered >= 0
      ? tiered
      // 204차 — 물돌이·끝물 대물 가중: 평균을 표준편차의 최대 0.5배까지 위로
      : Math.min(size.maxCm, Math.max(size.minCm,
        gaussian(size.meanCm + size.sdCm * 0.5 * Math.max(0, sizeBias), size.sdCm)))) * 10,
  ) / 10;
}

/**
 * 입질 성공 시 당첨 어종/개체 결정 팩토리.
 * 지형·수심층·미끼 선호·물때·주야간 가중 추첨 → 정규 분포 개체 생성.
 */
export function spawnFish(ctx: SpawnContext): SpawnedFish {
  let candidates = weightedCandidates(ctx);
  if (candidates.length === 0) {
    candidates = ORACLE_FISH_DB.map((spec) => ({ spec, weight: 1 }));
  }

  const total = candidates.reduce((a, c) => a + c.weight, 0);
  let roll = Math.random() * total;
  let picked = candidates[0].spec;
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) { picked = c.spec; break; }
  }

  const lengthCm = rollFishLength(picked, ctx);
  // 133차 — 체형별 LWR(W = a·L^b) × 비만도(계절·산란·개체 편차)
  const conditionFactor = conditionFactorFor(picked, ctx.month, gaussian(0, 1));
  const weightG = Math.max(1, Math.round(standardWeightG(picked, lengthCm) * conditionFactor));
  const maleRatio = picked.sexRule ? picked.sexRule(lengthCm) : picked.maleRatio;
  const sex: 'M' | 'F' = Math.random() < maleRatio ? 'M' : 'F';

  // 288차 — 금지체장 · 금지체중은 「이하」(법 그대로 — 그 크기 · 무게 그대로도 못 가진다 · 해루질과 같은 규칙)
  const underWeight = picked.legalMinWeightG !== undefined && weightG <= picked.legalMinWeightG;
  const isUndersized = (picked.legalMinCm !== undefined && lengthCm <= picked.legalMinCm) || underWeight;
  // 188차 — 강원 조례: 산란기 8kg 이상 대문어는 방생 대상(금어기와 같은 경로로 처리)
  const octoProtected = isGiantOctopusSpawnProtected(picked.speciesId, weightG, ctx.month, ctx.region);
  // 322차 — 금어기가 걸리지 않는 지역(전어 — 강원 · 경북 제외)
  const closedHere = !isClosedSeasonExempt(picked, ctx.region);
  const isClosedSeason = (closedHere && (picked.closedSeasons && picked.closedSeasons.length > 0
    ? isClosedOn(picked.closedSeasons, ctx.month, ctx.day)
    : (picked.closedMonths?.includes(ctx.month) ?? false))) || octoProtected;
  // 힘 계수: 어종 기본 힘 × 크기 비율 보정
  const powerFactor = Math.min(1.15, Math.max(0.12,
    picked.fight.basePower * (0.55 + 0.65 * (lengthCm / picked.maxCm)),
  ));

  return {
    speciesId: picked.speciesId,
    nameKo: picked.nameKo,
    lengthCm,
    weightG,
    sex,
    isUndersized,
    isClosedSeason,
    ...(octoProtected ? { protectReasonKo: '산란기 8kg 이상 대문어', protectReasonEn: 'Spawning-season giant octopus of 8 kg or more' }
      : underWeight ? { protectReasonKo: `금지체중 ${picked.legalMinWeightG}g 이하`, protectReasonEn: `At or under the ${picked.legalMinWeightG} g legal weight limit` } : {}),
    powerFactor,
    fight: picked.fight,
    lineCutter: picked.fight.lineCutter ?? false,
    bodyForm: picked.bodyForm,
    conditionFactor,
    sexNote: picked.sexNote,
  };
}
