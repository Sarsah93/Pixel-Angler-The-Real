/**
 * @file GameState.ts
 * @description 전역 게임 상태 관리 (Activity 확장 포함)
 *
 * Phaser와 독립적인 순수 TypeScript 상태 관리.
 * 씬 간 데이터 공유 및 세이브/로드의 중심입니다.
 *
 * 포함 상태:
 * - 플레이어 기본 정보 (PlayerState)
 * - 배치된 통발 목록 (DeployedTrap[])
 * - 쿨러 인벤토리 (CoolerInventory)
 * - 보유 라이선스 (HeldLicense[])
 * - 식당 상태 (RestaurantState | null)
 * - 선상콘도 상태 (FloatingCondoState | null)
 */

import type { DeployedStove, ParkedRodState } from '@tra/core';
import type { ParkedGear } from './InventoryStore.js';

/** 208차 — 세이브에 남는 거치대 한 대(core 상태 + 옮겨 둔 낚싯대 한 벌) */
export type ParkedRodSave = ParkedRodState & { gear?: ParkedGear };
import type {
  PlayerState,
  TackleSetup,
  DeployedTrap,
  CoolerInventory,
  CoolerSlotItem,
  HeldLicense,
  LicenseType,
  RestaurantState,
  FloatingCondoState,
  ShoreHarvestItem,
  TrapCatchItem,
  CaughtFishRecord,
} from '@tra/core';
import type { CoinReason } from '@tra/core';
import { catchMark, type CatchMark, type WorldObjectState, type CatchMethod, type StorySpotKind } from '@tra/core';
import { type CharConfig, type CharSex, defaultAppearance, starterOutfit, PLAYER_CANON_AGE, playerAgeOf } from '@tra/core';
import {   // 305차 — 홈타운 소유 · 머무는 집
  HOMETOWN_REGION_ID, newHomeId, isHomeId, hometownAllows, claimHometownOwner, resolveHometownStay,
  type HometownStay, type HometownAction, type HometownFallback, type MpHomeView, type MpHomeInteriorView,
} from '@tra/core';
import { StoryStore, type StorySaveState } from './StoryStore.js';
import { playCoin } from '../audio/Sfx.js';
import { profSkillLabel, profCategoryLabel, PROF_ACTION_KO } from './ProfLabel.js';
import { LedgerStore, type LedgerSaveState } from './LedgerStore.js';
import { enforceSaveEpoch } from './SaveEpoch.js';
import { ConsignQueue, type ConsignQueueSave } from './ConsignQueue.js';
import { MillQueue, type MillQueueSave } from './MillQueue.js';
import { ProcessQueue, type ProcessQueueSave } from './ProcessQueue.js';   // 295차
import { MailboxStore, type MailboxSave } from './MailboxStore.js';   // 296차
import { RegionalPlotStore, type RegionalPlotSave } from './RegionalPlotStore.js';   // 300차 — 지역 빌린 밭
import { CureQueue, type CureQueueSave } from './CureQueue.js';
import { canSleep, applyPartialSleep, offlineCountsAsSleep, type SleepGate, kstParts, getQuestItem } from '@tra/core';
import { carriedWeightG as coreCarriedWeightG, encumbranceOf, type Encumbrance } from '@tra/core';   // 324차 — 가방 무게 · 과적
import { clothingSpecOf, clothingWarm, clothingWearDelta, rainExposure as coreRainExposure, type ClothingSpec } from '@tra/core';   // 359(2) 겉옷 · 우산
import { prologueSquid } from './Prologue.js';
import { buildItemWikiCatalog } from '../data/WikiCatalog.js';
import {
  skillPointsForLevel, SKILL_STARTER_BONUS_PT, skillPointsSpent, skillPrereqsMet, getSkillById, SKILL_CATEGORIES,
  skillPointsFromLicenses as coreSkillPointsFromLicenses, skillUnlockMissing,
  newlyUnlockedHiddenSkills, describeUnlockCond as coreDescribeUnlockCond,
  type SkillDef, type SkillUnlockCtx,
  skillMult as coreSkillMult, skillBonus as coreSkillBonus, type SkillRanks, type SkillEffectKey,
  profGain as coreProfGain, profLevel, PROF_LEVEL_XP, getSkillById as coreGetSkillById, skillsOfCategory,
  type SkillProficiency, type ProfActionKey, type SkillCategoryId, type ProfGain,
  MAX_LEVEL, xpToNext, catchXp, activityXp, type XpActivity,
  getStoryQuest as coreGetStoryQuest,
} from '@tra/core';
import {
  tickVitals as coreTickVitals, applyVitalsAction as coreVitalsAction,
  applyIntake as coreApplyIntake, applySleep as coreApplySleep,
  vitalsSpeedMult as coreVitalsSpeed, isVitalsLow as coreVitalsLow,
  aggregateStatus, tickStatuses as coreTickStatuses, addStatus as coreAddStatus,
  cureStatus as coreCureStatus, chillRatePerHour as coreChillRate, spawnedStatusOf,
  BASE_HUNGER_MAX, BASE_HYDRATION_MAX,
  type VitalsState, type VitalsActivity, type VitalsAction, type VitalsEnv,
  getStatusEffect,
  type ActiveStatus, type StatusEffectId, type StatusModifiers, type StatusCure,
} from '@tra/core';
// 404차 — 음식 효과(종류마다 하나)
import { addFoodBuff, tickFoodBuffs, foodBuffMods, sanitizeFoodBuffs, type FoodBuff, type FoodBuffMods, type FoodEffectDef } from '@tra/core';
import {
  getLicenseByType, getCurrentGameMinute, calculateTideInfo, getFishById,
  createEmptyWorldObjectState, TUNING, HOMETOWN_MAP_GRAPH, FARM_TUNING, farmPlotCap as coreFarmPlotCap, rentedPlotCount,
} from '@tra/core';
import { EnvironmentStore } from './EnvironmentStore.js';
import { ExternalDataStore } from './ExternalDataStore.js';
import { CoolerStore, CoolerSaveState } from './CoolerStore.js';
import { LiveTankStore, type LiveTankSaveState } from './LiveTankStore.js';
import { TownNewsStore, type TownNewsSave } from './TownNewsStore.js';
import { LiveWellStore, type LiveWellSaveState } from './LiveWellStore.js';   // 410
import { GroundItemStore, type GroundItemSaveState } from './GroundItemStore.js';
import { InventoryStore, InventorySaveState, setFreshnessMult, CATEGORY_LABEL, type InvCategory, type InvItem } from './InventoryStore.js';
import { repairQuestItems } from './QuestItemGuard.js';
import { FridgeStore, FridgeSaveState } from './FridgeStore.js';
import { HomeStore, type HomeSaveState } from './HomeStore.js';
import type { FurnKind } from '../data/HomeFurniture.js';
import { MarketStore, type MarketSaveState } from './MarketStore.js';
import { ShopStore, type ShopSaveState } from './ShopStore.js';
import { setAuctionBidMult } from '../data/Consignment.js';
import { CraftingStore, type CraftingSaveState } from './CraftingStore.js';
import { FarmStore, type FarmSaveState } from './FarmStore.js';
import { petGuardStrength, isRegionalPlotId as isRentPlot } from '@tra/core';
// 368차 — 텃밭을 지키는 개: 집 마당 구획만(빌린 밭은 집에서 멀다) · 맡긴 아이는 지키지 못한다
FarmStore.setGardenGuard((plotId) => {
  const dog = HomeStore.pets.dog;
  if (!dog || isRentPlot(plotId) || plotId === 'indoor') return { guard: 0, name: '' };
  return { guard: petGuardStrength(dog), name: dog.name };
});
import { TitleStore, type TitleSaveState } from './TitleStore.js';
import { MultiplayerClient } from '../net/MultiplayerClient.js';
import { WorldDepletionStore } from './WorldDepletionStore.js';
import { FloraStore, type FloraSaveState } from './FloraStore.js';
import { KarmaStore, type KarmaSave } from './KarmaStore.js';
KarmaStore.vaseFresh = () => HomeStore.hasFreshVase();   // 356 C — 싱싱한 꽃이 꽂힌 꽃병(하룻밤 한 번)
import { TideLoreStore, type TideLoreSaveState } from './TideLoreStore.js';
import { DiscoveryStore, DiscoverySaveState } from './DiscoveryStore.js';
import {
  listUpkeep, upkeepAlerts, upkeepPenalty, licenseRenewalFee, fisheryGroundFee, upkeepKeysOfLicense, POWER_UPKEEP_KEY,
  FARM_RENT_UPKEEP_KEY, enforcementRepeatMult, type UpkeepItem, type UpkeepLedger, type UpkeepPenalty,
} from '@tra/core';
import { playSfx } from '../audio/SfxBank.js';

// ─────────────────────────────────────────────
// 기본 쿨러 상태
// ─────────────────────────────────────────────
function createDefaultCoolerInventory(): CoolerInventory {
  return {
    coolerSpecId: 'cooler_basic_20l',
    items: [],
    icePackRemainingRatio: 1.0,
    totalWeightG: 0,
  };
}

// ─────────────────────────────────────────────
// 기본 플레이어 상태
// ─────────────────────────────────────────────
function createDefaultPlayer(): PlayerState {
  return {
    id: crypto.randomUUID(),
    nickname: '이름없는꾼',
    characterSkinId: 'default',
    position: { x: 100, y: 100, sceneKey: 'WorldMapScene' },
    facing: 'down',
    status: 'idle',
    currentTackle: null,
    inventory: {
      rodIds: ['rod_daiwaSS1500_1p5'],
      reelIds: ['reel_daiwa3000'],
      consumables: [
        {
          instanceId: 'default_krill_instance',
          itemId: 'tackle_krill_frozen',
          quantity: 30,
          conditionState: 'frozen',
          usePurpose: 'fishing_gear_only',
          sourceVendor: 'tackle_shop',
          acquiredAtGameMinute: 0,
          coolerStoredAtGameMinute: null,
          convertedToBaitAtGameMinute: null,
        },
        {
          instanceId: 'default_squid_instance',
          itemId: 'tackle_squid_chilled',
          quantity: 20,
          conditionState: 'fresh',
          usePurpose: 'fishing_gear_only',
          sourceVendor: 'tackle_shop',
          acquiredAtGameMinute: 0,
          coolerStoredAtGameMinute: null,
          convertedToBaitAtGameMinute: null,
        },
      ],
      livewell: [],
      coins: 50000,
    },
    caughtFishHistory: [],
    personalRecords: {},
    totalTrips: 0,
    totalPlayMinutes: 0,
    createdAt: new Date(),
    lastSavedAt: new Date(),
    stamina: 100,
    fatigue: 0,
    activeQuickslotIndex: 0,
    level: 1,
    experience: 0,
  };
}

// ─────────────────────────────────────────────
// 생활 스킬 (손질 등 — 성공 시 XP 누적 → 레벨업)
// ─────────────────────────────────────────────
/** 생활 스킬 상태 */
export interface SkillState {
  /** 회 손질(삼면뜨기/박피) — 레벨↑ 시 수율·슬라이스·등급 상향 */
  filleting: { level: number; xp: number };
}

function createDefaultSkills(): SkillState {
  return { filleting: { level: 0, xp: 0 } };
}

// ─────────────────────────────────────────────
// 생존 지표 저장 구조 (125차 — SPEC §4)
// ─────────────────────────────────────────────
/**
 * 허기·수분·상태이상만 저장한다 — HP(=`player.stamina`)·피로도(=`player.fatigue`)는
 * 기존 필드가 원본이라 중복 저장하지 않는다(승계 원칙). 구세이브는 만복(100/100)으로 시작.
 */
export interface VitalsSaveState {
  hunger: number;
  hydration: number;
  statuses: ActiveStatus[];
  /** 404차 — 먹어서 걸린 음식 효과(종류마다 하나 · 남은 활동 시간). 없으면 없음 */
  foodBuffs?: FoodBuff[];
  /** 404차 — 보양 소모 감소 버프(129차)도 저장한다(전에는 다시 켜면 사라졌다). 없으면 없음 */
  drainBuff?: { leftMs: number; mult: number };
}

// ─────────────────────────────────────────────
// 저장 가능한 전체 게임 데이터 구조
// ─────────────────────────────────────────────
interface SaveData {
  player: PlayerState;
  /**
   * 멀티 재접속 열쇠 (231차) — **캐릭터마다** 하나. 이전엔 브라우저당 하나라 슬롯 1~3이 세션의
   * 한 자리(위치·통발·미적용 거래)를 나눠 썼다. 구세이브는 브라우저 id를 그대로 물려받는다(이어하기 보존).
   */
  mpUserId?: string;
  /**
   * 내 인벤토리에 적용한 확정 거래 id (232차 — 최근 50건). **세이브 안에 둔다** — 거래 직후 자동 저장과
   * 한 번에 기록돼야 「물건은 옛 세이브인데 적용 기록만 남는」 엇갈림(복제·소실)이 생기지 않는다.
   */
  mpAppliedTrades?: string[];
  /**
   * 305차 — 이 캐릭터 홈타운의 공개 id(`HomeId`). 세션에 알리는 홈타운 키의 꼬리표 · 홈타운 데이터의 주인 표시.
   * 재접속 열쇠(`mpUserId`)와 따로다(남에게 보여도 된다). 구세이브는 로드 때 새로 만든다.
   */
  homeId?: string;
  /** 233차 — 채집 자리 · 과증식 개체 고갈 기한(키 → 다시 나타나는 시각 ms). 없으면 고갈 없음 */
  worldDepleted?: Record<string, number>;
  /** 356차 — 들꽃(꺾은 포기 · 평년 기온 차이 · 비바람 · 처음 본 군락). 없으면 빈 기록 */
  flora?: FloraSaveState;
  /** 356 C — 보이지 않는 운(숫자 하나 · 마지막 이야기 날짜) */
  karma?: KarmaSave;
  deployedTraps: DeployedTrap[];
  /** 설치된 화구 + 위에 걸린 조리 세션 (154차 불요리) — 시각은 전부 ms 숫자라 Date 복원 불요 */
  deployedStoves?: DeployedStove[];
  coolerInventory: CoolerInventory;
  licenses: HeldLicense[];
  restaurant: RestaurantState | null;
  condo: FloatingCondoState | null;
  visitedSpotIds: string[];
  completedQuestIds: string[];
  skills?: SkillState;
  /** 스킬 트리 랭크 (122차) — 포인트는 레벨에서 파생하므로 랭크만 저장 */
  skillTree?: SkillRanks;
  /** 휴대 쿨러 상태 (어획/매질/밑밥) — 로드 시 실경과 시간만큼 신선도/매질 진행 */
  coolerBox?: CoolerSaveState;
  /** 410 살림통 · 담가 둔 살림망 · 통발에 맡긴 것 */
  liveWells?: LiveWellSaveState;
  /** 412 — 마당 보관 수조 */
  liveTanks?: LiveTankSaveState;
  /** 413 — 주민 소식 장부(없으면 빈 장부) */
  townNews?: TownNewsSave;
  /** 인벤토리 상태 (아이템/퀵슬롯/채비/편대/루어 모드) — 신선도는 lazy refresh로 실경과 반영 */
  inventoryStore?: InventorySaveState;
  /** 집 냉장고 보관 (냉동고 8칸 + 냉장고 16칸) */
  fridge?: FridgeSaveState;
  /** 189차 — 집 실내: 가구 배치 · 옷장/수납 선반 · 화분. 구세이브에는 없다(기본 배치) */
  home?: HomeSaveState;
  /** 196차 — 판매처별 시세 하락 장부(구세이브 = 빈 장부) */
  market?: MarketSaveState;
  /** 221차 — 가게별 오늘 판 수(재고) · 즐겨찾기 */
  shops?: ShopSaveState;
  /** 222차 — 제작 큐 · 보관함 · 분야 숙련 */
  crafting?: CraftingSaveState;
  /** 235차 — 텃밭(마당 구획 · 집 안 선반). 구세이브 = 빈 텃밭 */
  farm?: FarmSaveState;
  /** 203차 — 타이틀(칭호) 업적: 행동 누적 수 · 얻은 것 · 단 것(구세이브 = 없음) */
  titles?: TitleSaveState;
  /** 205차 — 물때 공략 발견 기록(어종 묶음 id · 구세이브 = 빈 기록) */
  tideLore?: TideLoreSaveState;
  /** 207차 — 거치대에 걸어 둔 원투 낚싯대(한 대 · 구세이브 = 없음) */
  parkedRod?: ParkedRodState;
  /** 208차 — 거치대 여러 대(최대 `TUNING.rodHolder.maxHolders`) · 구세이브 `parkedRod` 한 대는 여기로 옮긴다 */
  parkedRods?: ParkedRodSave[];
  /** 211차 — 하루 기록 장부(지금 장 + 지난 14장 · 구세이브 = 빈 장부) */
  ledger?: LedgerSaveState;
  /** 213차 — 잠: 지난 잠 뒤 깨어 논 시간 · 마지막으로 다 잔 시각(구세이브 = 바로 잘 수 있게 `minAwakeMin` 채움) */
  sleep?: { awakeMs: number; lastSleepAtMs?: number };
  /** 213차 — 위판장에 맡겨 둔 물건(다음 회차 정산 · 구세이브 = 없음) */
  consignQueue?: ConsignQueueSave;
  /** 284차 — 방앗간에 맡겨 둔 일(기름 짜기 · 들깨 갈기 · 참깨 볶기 — 구세이브 = 없음) */
  millQueue?: MillQueueSave;
  /** 295차 — 지역 가공대 대기열 */
  processQueue?: ProcessQueueSave;
  /** 296차 — 집 앞 우편함(유찰품 · 받지 못한 물건) */
  mailbox?: MailboxSave;
  /** 300차 — 그 고장 종묘사에서 빌린 밭 계약(구세이브 = 없음 · 구획 칸은 `farm.plots`) */
  regionalPlots?: RegionalPlotSave;
  /** 285차 — 텃밭 걸대 · 장독에 걸어 둔 갈무리(구세이브 = 없음) */
  cureQueue?: CureQueueSave;
  /** 1회성 안내 플래그 (chumGuideSeen 등 — 최초 표시 여부) */
  flags?: Record<string, boolean>;
  /** 371 — 세는 값(쓰리쿼터로 던진 횟수 `cast_tq` 등 · 구세이브 = 없음) */
  counters?: Record<string, number>;
  /** 맵별 오브젝트 월드 상태 — 초기 배치 − removed + moved + placed (HOMETOWN_HOME_SPEC) */
  worldObjects?: Record<string, WorldObjectState>;
  /** 178차 — 바닥에 놓인 아이템(내려놓기/줍기). 구세이브에는 없다 */
  groundItems?: GroundItemSaveState;
  /** 발견(도감/위키) 기록 — 어종·해양생물·아이템. 구세이브는 어획 기록에서 백필 */
  discoveries?: DiscoverySaveState;
  /** 생존 지표 — 허기·수분·상태이상 (125차). HP·피로도는 `player.stamina/fatigue`가 원본 */
  vitals?: VitalsSaveState;
  /** 스토리·퀘스트 진행 (134차) — 없으면 새 게임과 같이 M1-01만 활성 */
  story?: StorySaveState;
  /** 플레이어 외형·복장 (138차) — 없으면 기본 남성 + 스타터 한 벌 */
  character?: CharConfig;
  /** 숙련도 (140차) — skillId → 누적 XP. 없으면 0(배운 기술형 스킬은 다시 익혀야 한다) */
  skillProf?: SkillProficiency;
  /** 399 — 배우지 않은 기술에 이야기가 준 숙련도(「미리 익힌 몫」) — 배우는 순간 넣는다. 없으면 빈 것 */
  profBank?: SkillProficiency;
  /** 퀘스트 선택지로 받은 보너스 스킬 포인트 (140차) — 레벨·면허 파생분에 더한다 */
  bonusSkillPoints?: number;
  /** 정기 지출 납부 이력 (171차) — key → 마지막 납부한 **게임 일자** */
  upkeepLedger?: UpkeepLedger;
  /** 마지막으로 머문 항구 지역 (188차) — 없으면 속초 */
  lastHarborRegionId?: string;
  version: number;
}

const SAVE_VERSION = 1;
const SAVE_KEY = 'tra_save_v1';

/** 세이브로 읽을 수 있는 최소 구조 — player 객체와 가방(inventory)이 있어야 한다 */
function isSaveShape(v: unknown): v is SaveData {
  const p = (v as { player?: { inventory?: unknown } } | null)?.player;
  return !!p && typeof p === 'object' && !!p.inventory && typeof p.inventory === 'object';
}

/** 슬롯 저장 키 (1~3) */
const SLOT_KEY = (slot: number): string => `tra_save_slot_${slot}`;
export const SAVE_SLOT_COUNT = 3;

/** 저장 슬롯 메타 정보 (메인 메뉴 슬롯 UI 표시용) */
export interface SaveSlotMeta {
  exists: boolean;
  nickname?: string;
  level?: number;
  coins?: number;
  savedAt?: Date;
}

// ─────────────────────────────────────────────
// GameState 싱글톤 매니저
// ─────────────────────────────────────────────
/**
 * 399 — 숙련도가 붙은 일 한 건(보이는 알림 — `scenes/field/ProfFeed`).
 * act = 행위로 조금씩 · grant = 이야기에서 배움 · bank = 배우는 순간 미리 익힌 몫이 들어옴 · level = 단계가 오름
 */
export interface ProfGainEvent {
  kind: 'act' | 'grant' | 'bank' | 'level';
  /** 아이콘 기준 스킬(카테고리 묶음이면 그 안의 첫 기술) */
  skillId: string;
  /** 보이는 이름 — 기술 이름 또는 분야 이름(「낚시」) */
  label: string;
  xp: number;
  level?: number;
  /** 배우지 않아 「미리 익힌 몫」으로 모아 두었다 */
  banked?: boolean;
}

/** 399 — 이야기 숙련도 지급 결과 */
export interface ProfGrantResult { applied: string[]; banked: string[] }

export class GameStateManager {
  private _player: PlayerState | null = null;
  private _deployedTraps: DeployedTrap[] = [];
  /** 207차 — 거치대에 걸어 둔 낚싯대(없으면 null) */
  private _parkedRods: ParkedRodSave[] = [];
  /** 213차 — 지난 잠(다 잔 잠) 뒤 깨어 논 시간(ms) · 잠 가부(`canSleep`)가 읽는다 */
  private _awakeMs = 0;
  private _lastSleepAtMs = 0;
  /** 213차 — 불러오며 「그사이 잤다」로 친 경우 필드 · 집이 한 번 혼잣말로 알린다 */
  private _wakeNote: { offlineMs: number } | null = null;
  private _deployedStoves: DeployedStove[] = [];
  private _coolerInventory: CoolerInventory = createDefaultCoolerInventory();
  private _licenses: HeldLicense[] = [];
  private _restaurant: RestaurantState | null = null;
  private _condo: FloatingCondoState | null = null;
  private _visitedSpotIds: Set<string> = new Set();
  private _completedQuestIds: Set<string> = new Set();
  private _skills: SkillState = createDefaultSkills();
  private _skillRanks: SkillRanks = {};
  /** 숙련도 (140차) — 기술형 스킬은 배운 뒤 행위로 채워야 효과가 난다 */
  private _skillProf: SkillProficiency = {};
  /** 선택지 보상 스킬 포인트 (140차) */
  private _bonusSkillPoints = 0;
  /** 399 — 배우지 않은 기술의 「미리 익힌 몫」(skillId → XP). 배우는 순간 숙련도로 옮긴다 */
  private _profBank: SkillProficiency = {};
  /** 최근 숙련도 레벨업 — UI가 한 번만 꺼내 안내 */
  private _recentProfUps: ProfGain[] = [];
  /**
   * 399 — 숙련도가 붙을 때마다 부른다(필드 HUD가 머리 위 · 오른쪽 알림으로 보인다 — `scenes/field/ProfFeed`).
   * 받는 쪽이 없으면(다른 씬 · 타이틀) 조용히 넘어간다.
   */
  onProfGain: ((g: ProfGainEvent) => void) | null = null;
  /** 자전거 숙련 적립용 누적 주행 시간(ms) */
  private _rideAccMs = 0;
  /** 생존 지표 — 허기·수분 (HP/피로도는 player.stamina/fatigue가 원본, 125차) */
  private _hunger = 100;
  private _hydration = 100;
  /** 활성 상태이상 (125차) */
  private _statuses: ActiveStatus[] = [];
  /** 카페인 리바운드 대기열 — 활동 시간으로만 줄어든다(129차 P7) */
  private _rebounds: { leftMs: number; fatigue: number }[] = [];
  /**
   * 보양식 드레인 감소 버프 (129차 P7) — 남은 **활동 시간**(ms)과 배율.
   * `tickVitals`의 `extraMult` 3요소 전부에 곱해 허기·수분·피로가 천천히 닳게 한다.
   * 리바운드와 같은 이유로 **활동 시간**으로 잰다(오프라인 중 소진되지 않는다).
   */
  private _drainBuff: { leftMs: number; mult: number } | null = null;
  /** 404차 — 먹어서 걸린 음식 효과(종류마다 하나 · 활동 시간으로 줄어든다 — core `rules/FoodBuffs.ts`) */
  private _foodBuffs: FoodBuff[] = [];
  /** 아직 안내하지 않은 히든 시너지 해금 (130차 (e)) — UI가 `takeRecentHiddenUnlocks`로 꺼낸다 */
  private _recentHidden: SkillDef[] = [];
  /** 237차 — 레벨이 올라 새로 열린 작물 난이도 단계(2~4). UI가 `takeRecentFarmTiers`로 꺼내 한 번 알린다 */
  private _recentFarmTiers: number[] = [];
  /** 1회성 안내 플래그 (세이브 대상) — 예: chumGuideSeen */
  private _flags: Record<string, boolean> = {};
  /** 371 — 세는 값(세이브 대상) */
  private _counters: Record<string, number> = {};
  /** 맵별 오브젝트 월드 상태 (세이브 대상) — key = mapId */
  private _worldObjects: Record<string, WorldObjectState> = {};
  private _currentSpotId: string | null = null;
  private _isInitialized = false;
  /** 현재 진행 중인 저장 슬롯 (1~3, 미지정 시 null) */
  private _activeSlot: number | null = null;
  /** 자전거 탑승 여부 — 필드 씬(Field/RegionField) 간 유지되는 세션 상태 (저장 비대상) */
  isMounted = false;
  /** 현재 지역 id (WorldMap RegionDef.id) — 필드 씬이 갱신, 퀘스트 어획 이벤트의 regionId (저장 비대상) */
  get currentRegionId(): string { return this._currentRegionId; }
  /** 294차 — 얻은 것의 「지역」(특산 판정용): 홈타운 텃밭 · 집은 속초 근교다 */
  get originRegionId(): string { return this._currentRegionId === 'hometown' ? 'gangwon_sokcho' : this._currentRegionId; }
  set currentRegionId(id: string) {
    this._currentRegionId = id;
    // 188차 — 항구 평판이 걸리는 지역만 기억한다(홈타운은 항구가 아니다)
    if (id && id !== 'hometown') this._lastHarborRegionId = id;
  }
  private _currentRegionId = 'gangwon_sokcho';
  /**
   * 마지막으로 머문 **항구 지역** (188차 — AG ①a).
   * 정기 지출 연체 감점·위생 점검 합격률은 "지금 서 있는 곳"이 아니라 일하는 항구에 걸린다.
   * 수면(= 하루 넘김)은 홈타운 집에서 일어나므로 `currentRegionId`를 쓰면 'hometown'이라는
   * 존재하지 않는 항구의 평판이 깎였다. 구세이브·첫 시작은 이야기의 무대인 속초.
   */
  private _lastHarborRegionId = 'gangwon_sokcho';
  get harborRegionId(): string { return this._lastHarborRegionId; }
  /**
   * 현재 위치 태그 (세션 — 씬 진입 시 설정).
   * 'menu' | 'hometown' | 'hometown_interior' | 'region_field' | 'fishing' …
   * 저장은 TUNING.save.allowedTags 위치에서만 허용 (집 침대 = hometown_interior).
   */
  locationTag = 'menu';
  /** 마지막 디스크 저장 이후 진행 여부 (세션) — 침대 저장 시 해제 */
  private _dirty = false;

  readonly environment = EnvironmentStore;

  // ─── 초기화 ───────────────────────────────

  initialize(): void {
    if (this._isInitialized) return;

    const saved = this.load();
    LedgerStore.coinsOf = () => this._player?.inventory.coins ?? 0;   // 211차 — 장부가 지금 가진 돈을 읽는다
    LiveTankStore.host = { day: () => StoryStore.storyDay, powered: () => !this.powerCut(), placed: () => this.liveTankIds(), reportedFishery: () => this.hasLicense('reported_fishery') };
    LedgerStore.storyDayOf = () => StoryStore.storyDay;                 // 214차 — 장마다 이야기 날짜를 적는다(일지 「나날」)
    LedgerStore.suspend(true);   // 211차 — 불러오며 다시 쌓이는 발견 · 타이틀을 오늘 일로 적지 않는다
    if (saved) {
      this.applySaveData(saved);
    } else {
      this._player = createDefaultPlayer();
      // 기본 면허 부여 (기본 낚시 면허)
      this._licenses = [{
        type: 'basic_angling',
        acquiredAt: new Date(),
        isExpired: false,
      }];
    }

    // 시드 인벤 발견 동기 — 첫 부팅(세이브 없음)은 applySaveData를 거치지 않으므로 여기서 보장 (멱등)
    this.syncInventoryDiscoveries();
    LedgerStore.suspend(false);

    this._isInitialized = true;
    console.log('[GameState] Initialized. Player:', this._player?.nickname);
  }

  /** 파싱된 세이브 데이터를 현재 상태에 적용 */
  private applySaveData(saved: SaveData): void {
    this._player = saved.player;
    this._mpUserId = saved.mpUserId || MultiplayerClient.legacyUserId;
    this._mpAppliedTrades = saved.mpAppliedTrades ?? [];
    WorldDepletionStore.deserialize(saved.worldDepleted);
    FloraStore.deserialize(saved.flora);
    KarmaStore.deserialize(saved.karma);
    MultiplayerClient.useCharacterId(this._mpUserId);
    // 305차 — 집 id(구세이브는 새로 — 저장 표시를 세워 다음 저장에 남긴다) · 머무는 집은 언제나 내 집에서 시작
    this._homeId = isHomeId(saved.homeId) ? saved.homeId : newHomeId();
    if (!isHomeId(saved.homeId)) this._dirty = true;
    this.resetHometownStay();
    this._deployedTraps = saved.deployedTraps ?? [];
    // 154차 — 화구 위 조리는 오프라인(게임 종료) 중 정지한다(신선도·통발과 같은 규칙):
    //  저장~로드 실경과만큼 lastTickMs를 밀어 "그 사이 익지 않은 것"으로 만든다.
    {
      const savedAt = saved.player?.lastSavedAt ? new Date(saved.player.lastSavedAt).getTime() : Date.now();
      const gap = Math.max(0, Date.now() - savedAt);
      this._deployedStoves = (saved.deployedStoves ?? []).filter((st) => st.instanceId !== 'table_grill').map((st) => ({ ...st, lastTickMs: st.lastTickMs + gap }));
      // 207차 한 대(`parkedRod`) → 208차 여러 대. 구세이브 = 거치 없음
      //  280차 — 거치대에 옮겨 둔 미끼의 신선도 시계도 같은 규칙으로 민다(가방 미끼는 멈추는데 거치대 미끼만 상해 돌아왔다)
      const rods: ParkedRodSave[] = saved.parkedRods ?? (saved.parkedRod ? [saved.parkedRod] : []);
      this._parkedRods = rods.map((r) => (r.gear ? {
        ...r,
        gear: {
          ...r.gear,
          items: r.gear.items.map(({ item, qty }) => ({
            item: item.conditionSinceMs !== undefined ? { ...item, conditionSinceMs: item.conditionSinceMs + gap } : item, qty,
          })),
        },
      } : r));
    }
    this._coolerInventory = saved.coolerInventory ?? createDefaultCoolerInventory();
    this._licenses = saved.licenses ?? [];
    this._restaurant = saved.restaurant ?? null;
    this._condo = saved.condo ?? null;
    this._visitedSpotIds = new Set(saved.visitedSpotIds ?? []);
    this._completedQuestIds = new Set(saved.completedQuestIds ?? []);
    this._skills = saved.skills ?? createDefaultSkills();
    this._skillRanks = saved.skillTree ?? {};
    // 222차 — 아직 없는 시스템에 걸려 잠근 스킬은 옛 세이브의 랭크를 지운다(포인트는 파생값이라 저절로 돌아온다)
    for (const id of Object.keys(this._skillRanks)) {
      const d = getSkillById(id);
      if (d?.pendingSystem) delete this._skillRanks[id];
    }
    this._skillProf = saved.skillProf ?? {};
    this._profBank = { ...(saved.profBank ?? {}) };
    this._bonusSkillPoints = saved.bonusSkillPoints ?? 0;
    // 171차 — 정기 지출 이력. 구세이브는 비어 있으므로, 이미 가진 자격의 기산점을
    //   **지금 일자로 백필**한다. 안 하면 납부 예정일이 매번 '오늘 + 한 주기'로 다시 계산돼
    //   영영 도래하지 않는다(= 갱신이 또 사문이 된다).
    this._upkeepLedger = { ...(saved.upkeepLedger ?? {}) };   // 기산일 백필은 스토리 일자 복원 뒤(아래)
    this._lastHarborRegionId = saved.lastHarborRegionId && saved.lastHarborRegionId !== 'hometown'
      ? saved.lastHarborRegionId : 'gangwon_sokcho';
    this._flags = saved.flags ?? {};
    this._counters = saved.counters ?? {};
    this._worldObjects = saved.worldObjects ?? {};
    // 쿨러 복원 — 저장~로드 사이 실경과 시간을 sync로 반영 (어획 신선도/매질 만료, 밑밥은 그대로)
    CoolerStore.deserialize(saved.coolerBox);
    LiveWellStore.deserialize(saved.liveWells);
    GroundItemStore.deserialize(saved.groundItems);
    // 인벤토리 복원 — 구버전 세이브(필드 없음)는 시드로 리셋
    InventoryStore.deserialize(saved.inventoryStore);
    // 410 — 바칸만 들고 어창을 쓰던 세이브: 어창은 이제 쿨러의 것이라 담긴 것이 갈 데가 없다 → 쿨러를 하나 준다
    if (!saved.liveWells && !InventoryStore.hasCooler() && CoolerStore.hasContents()) { const c = InventoryStore.seedTemplate('inv_cooler'); if (c) InventoryStore.addItem(c, 1, { silent: true }); }
    // 집 냉장고 복원 (냉동고/냉장고 보관물)
    FridgeStore.deserialize(saved.fridge);
    HomeStore.deserialize(saved.home);
    MarketStore.deserialize(saved.market);
    ShopStore.deserialize(saved.shops);
    CraftingStore.deserialize(saved.crafting);
    FarmStore.deserialize(saved.farm);   // 235차 — 꺼 둔 동안 자란 만큼 따라잡는다
    TitleStore.deserialize(saved.titles);   // 203차 — 타이틀 업적(구세이브 = 0부터)
    LedgerStore.deserialize(saved.ledger);   // 211차 — 하루 기록(구세이브 = 빈 장부)
    // 213차 — 잠 · 맡긴 위판(구세이브 = 바로 잘 수 있게 · 빈 큐)
    this._awakeMs = saved.sleep?.awakeMs ?? TUNING.sleep.minAwakeMin * 60_000;
    this._lastSleepAtMs = saved.sleep?.lastSleepAtMs ?? 0;
    this._wakeNote = null;
    ConsignQueue.deserialize(saved.consignQueue);
    MillQueue.deserialize(saved.millQueue);   // 284차
    ProcessQueue.deserialize(saved.processQueue);   // 295차
    MailboxStore.deserialize(saved.mailbox);   // 296차
    RegionalPlotStore.deserialize(saved.regionalPlots);   // 300차 — 텃밭 뒤(구획이 있어야 잠금을 건다)
    CureQueue.deserialize(saved.cureQueue);   // 285차
    TideLoreStore.deserialize(saved.tideLore);   // 205차 — 물때 공략 발견 기록
    this.claimHometownData(saved);   // 305차 — 홈타운 데이터 넷의 주인 = 이 세이브의 집
    TitleStore.setStat('licenses', this._licenses.length);   // 204차 — 지금 가진 자격 수
    // 발견 기록 복원 — 구세이브(필드 없음)는 어획 기록의 어종을 'legacy'로 백필
    DiscoveryStore.deserialize(
      saved.discoveries,
      (saved.player?.caughtFishHistory ?? []).map((r) => r.fishSpeciesId),
    );
    // 생존 지표 — 구세이브(필드 없음)는 만복 시작. 오프라인 경과는 반영하지 않는다(활동 시간만 진행).
    this._hunger = saved.vitals?.hunger ?? 100;
    this._hydration = saved.vitals?.hydration ?? 100;
    this._statuses = saved.vitals?.statuses ?? [];
    this._foodBuffs = sanitizeFoodBuffs(saved.vitals?.foodBuffs);   // 404차
    const db = saved.vitals?.drainBuff;
    this._drainBuff = db && db.leftMs > 0 && db.mult > 0 && db.mult < 1 ? { leftMs: db.leftMs, mult: db.mult } : null;
    // 134차 — 스토리 진행 (구세이브 = M1-01만 활성)
    StoryStore.deserialize(saved.story);
    LiveTankStore.deserialize(saved.liveTanks);   // 412 — 이야기 날짜가 돌아온 뒤에
    TownNewsStore.deserialize(saved.townNews);
    // 188차 — 면허 id 분리: 구 'marine_tourism'은 선상콘도용 '해양관광사업 등록'과 Ch5 스토리 자격
    //   '해양관광업 등록'이 같은 id를 나눠 썼다. 스토리(M5-04)를 마치지 않았는데 들고 있다면
    //   면허사무소에서 산 선상콘도 쪽이다 → 새 id로 옮긴다(납부 이력 키도 함께).
    if (!StoryStore.isDone('M5-04')) {
      for (const l of this._licenses) {
        if (l.type !== 'marine_tourism') continue;
        l.type = 'marine_tourism_condo';
        if (this._upkeepLedger['marine_tourism'] !== undefined && this._upkeepLedger['marine_tourism_condo'] === undefined) {
          this._upkeepLedger['marine_tourism_condo'] = this._upkeepLedger['marine_tourism'];
          delete this._upkeepLedger['marine_tourism'];
        }
      }
    }
    // ⚠ 188차 — 아래 기산일 백필은 **스토리 일자(`StoryStore.storyDay`)가 복원된 뒤**에 해야 한다.
    //   전에는 복원 전에 돌아 이전 세션(또는 새 게임)의 일자가 찍혔다 — 40일차 세이브에 1일차가
    //   기산일로 들어가 로드 즉시 연체가 되는 경로.
    for (const l of this._licenses) {
      if (this._upkeepLedger[l.type] !== undefined) continue;
      const d = getLicenseByType(l.type);
      if (d?.requiresRenewal && licenseRenewalFee(d) > 0) this._upkeepLedger[l.type] = StoryStore.storyDay;
    }
    // 188차 — 조합비·선박 유지비·위생 점검도 기산일이 없으면 영영 청구되지 않는다(같은 함정).
    //   이미 가진 자격이 거는 키 중 이력이 없는 것만 지금 일자로 백필한다(납부 이력은 덮지 않는다).
    for (const l of this._licenses) {
      for (const k of upkeepKeysOfLicense(l.type)) {
        if (this._upkeepLedger[k] === undefined) this._upkeepLedger[k] = StoryStore.storyDay;
      }
    }
    // 138차 — 구세이브는 외형 필드가 없다(기본 남성 + 스타터 한 벌로 시작)
    this._character = saved.character ?? GameStateManager.defaultCharacter('m');
    // 288차 — 구세이브는 나이가 없다 → 정본 22세(누락분만 채운다 · 저장된 값은 그대로)
    if (this._character.age === undefined) this._character = { ...this._character, age: PLAYER_CANON_AGE };
    // 130차 (e) — 구세이브가 이미 조합을 갖췄을 수 있다(히든 노드는 세이브에 없던 시절 데이터).
    //   포인트를 쓰지 않으므로 소급 지급해도 예산이 어긋나지 않는다.
    this.refreshHiddenSkills();
    this.syncInventoryDiscoveries();
  }

  /**
   * 인벤토리 보유 아이템을 위키 발견 처리 (로드/뉴게임 직후 — 갖고 있으면 본 것).
   * onNew 훅을 잠시 꺼서 일괄 동기 시 토스트가 쏟아지지 않게 한다.
   */
  private syncInventoryDiscoveries(): void {
    const hook = DiscoveryStore.onNew;
    DiscoveryStore.onNew = null;
    for (const it of InventoryStore.items) {
      DiscoveryStore.record('item', it.id, 'inventory');
    }
    DiscoveryStore.onNew = hook;
  }

  // ─── Getter ───────────────────────────────

  get player(): PlayerState {
    if (!this._player) throw new Error('GameState not initialized. Call GameState.initialize() first.');
    return this._player;
  }

  get currentSpotId(): string | null {
    return this._currentSpotId;
  }

  /** 207차 — 거치대에 걸어 둔 낚싯대 */
  get parkedRods(): readonly ParkedRodSave[] { return this._parkedRods; }
  addParkedRod(r: ParkedRodSave): void { this._parkedRods.push(r); this.markDirty(); }
  removeParkedRod(id: string): ParkedRodSave | null {
    const i = this._parkedRods.findIndex((r) => r.id === id);
    if (i < 0) return null;
    const [r] = this._parkedRods.splice(i, 1);
    this.markDirty();
    return r ?? null;
  }

  get deployedTraps(): DeployedTrap[] {
    return this._deployedTraps;
  }

  /** 설치된 화구 (154차) — CookingStore가 소유·갱신한다 */
  get deployedStoves(): DeployedStove[] {
    return this._deployedStoves;
  }

  get coolerInventory(): CoolerInventory {
    return this._coolerInventory;
  }

  get licenses(): HeldLicense[] {
    return this._licenses;
  }

  get restaurant(): RestaurantState | null {
    return this._restaurant;
  }

  get condo(): FloatingCondoState | null {
    return this._condo;
  }

  get visitedSpotIds(): string[] {
    return Array.from(this._visitedSpotIds);
  }

  get completedQuestIds(): string[] {
    return Array.from(this._completedQuestIds);
  }

  /** 생활 스킬 상태 */
  get skills(): SkillState {
    return this._skills;
  }

  /**
   * 손질 스킬 XP 지급 → 레벨업 판정.
   * 레벨업 임계 = (level + 1) × 100 XP. 레벨 상한 20.
   */
  addFilletingXp(xp: number): { leveledUp: boolean; level: number } {
    const s = this._skills.filleting;
    if (s.level >= 20) return { leveledUp: false, level: s.level };
    s.xp += Math.max(0, Math.round(xp));
    let leveledUp = false;
    let threshold = (s.level + 1) * 100;
    while (s.level < 20 && s.xp >= threshold) {
      s.xp -= threshold;
      s.level += 1;
      leveledUp = true;
      threshold = (s.level + 1) * 100;
    }
    if (s.level >= 20) s.xp = 0;
    return { leveledUp, level: s.level };
  }

  // ─── 플레이어 조작 ─────────────────────────

  /** 플레이어 상태 부분 업데이트 */
  updatePlayer(partial: Partial<PlayerState>): void {
    if (!this._player) return;
    this._player = { ...this._player, ...partial };
  }

  /** 현재 낚시터 설정 */
  setCurrentSpot(spotId: string): void {
    this._currentSpotId = spotId;
    this._visitedSpotIds.add(spotId);
  }

  /** 현재 채비 설정 */
  equipTackle(tackle: TackleSetup | null): void {
    this.updatePlayer({ currentTackle: tackle });
  }

  /**
   * 코인 추가/차감.
   * `quiet` = 스토리 이벤트를 쏘지 않는다 (146차 — **거래로 받은 재화는 `earn` 목표에 안 센다**.
   * 인벤토리를 읽는 목표가 없는 이 게임에서 유저 간 거래가 새는 유일한 구멍이 이 이벤트였다).
   */
  addCoins(amount: number, quiet = false, reason: CoinReason = 'other'): boolean {
    if (!this._player) return false;
    if (!Number.isFinite(amount)) return false;   // 숫자가 아닌 값이 잔액을 오염시키지 않게(저장하면 null → 0원이 된다)
    const newCoins = this._player.inventory.coins + amount;
    if (newCoins < 0) return false;
    this._player.inventory.coins = newCoins;
    if (!quiet) StoryStore.event({ kind: 'coins', coins: newCoins });   // 134차 — earn 목표
    if (amount !== 0) playCoin(Math.abs(amount));   // 211차 — 짤랑(큰돈이면 한 번 더)
    LedgerStore.coin(amount, reason);   // 211차 — 하루 기록(들고 난 까닭)
    return true;
  }

  /** 물고기 포획 성공 시 살림망에 추가 및 개인 최고기록 갱신 — 축하할 고기(처음 만남 · 큰 고기 · 내 기록)면 그 표시를 돌려준다 */
  addCaughtFish(speciesId: string, _nameKo: string, lengthCm: number, weightGram: number, method: CatchMethod = 'rod', spotKind?: StorySpotKind): CatchMark | null {
    if (!this._player) return null;
    // 188차 — 조과 기록의 장소. 홈타운은 출조 구역이 없고(전에 고른 구역이 남아 있다), 구역 미지정이면
    //   구 기본값 '거제 구조라 방파제'가 박혀 엉뚱한 곳으로 기록됐다 → 지금 지역으로 남긴다(AG ⑤c).
    const spotId = this.currentRegionId === 'hometown' ? 'hometown' : (this._currentSpotId || this.currentRegionId);
    const tide = calculateTideInfo();
    const env = EnvironmentStore.environment;
    const waterTempC = env ? env.weather.seaSurfaceTempC : 20.0;
    
    // 현재 장착된 채비 스냅샷 (없으면 더미 생성)
    const tackleSnapshot = this.player.currentTackle || {
      rod: { id: 'rod_daiwaSS1500_1p5', name: '다이와 SS 1.5호 대', type: 'iso', lengthM: 5.3, maxLineWeightLbs: 12, maxLureWeightG: 20 },
      reel: { id: 'reel_daiwa3000', name: '다이와 3000번 스피닝릴', type: 'spinning', gearRatio: 5.3, maxDragKg: 6, lineCapacityM: 150 },
      mainLine: { id: 'line_nylon_2', name: '나일론 원줄 2호', material: 'nylon', diameterMm: 0.235, testLbs: 8, lengthM: 150 },
      rigType: 'iso_semi_float',
      hook: { id: 'hook_chinu_3', name: '감성돔 바늘 3호', size: 3, targetFishWeightMaxG: 5000 },
      bait: { id: 'bait_sandworm_fresh', name: '청갯지렁이', category: 'sandworm', baseEffectiveness: 1.0, isConsumable: true, canBeForaged: true },
    };

    const prevCm = this.player.personalRecords[speciesId] as number | undefined;
    const prevCount = this.player.caughtFishHistory.filter((r) => r.fishSpeciesId === speciesId).length;
    const mark = catchMark(speciesId, lengthCm, this.currentRegionId, prevCm, prevCount);
    const isBest = !prevCm || lengthCm > prevCm;
    if (isBest) {
      this.player.personalRecords[speciesId] = lengthCm;
    }

    // 도감 발견 기록 (최초 1회 — 이미 발견된 어종은 무시. true = 첫 포획 → XP ×firstDiscoveryMult)
    const firstDiscovery = DiscoveryStore.record('fish', speciesId, 'catch');
    // 211차 — 하루 기록(보관으로 적고, 결정 창에서 놓아주면 `LedgerStore.released`가 고친다)
    LedgerStore.fish({ speciesId, nameKo: getFishById(speciesId)?.nameKo ?? _nameKo, lengthCm, weightG: weightGram, fate: 'kept' });

    const record: CaughtFishRecord = {
      id: crypto.randomUUID(),
      fishSpeciesId: speciesId,
      lengthCm,
      weightGram,
      caughtAt: new Date(),
      locationId: spotId,
      tackleUsed: JSON.parse(JSON.stringify(tackleSnapshot)) as TackleSetup,
      tidePhase: tide.tidePhase,
      waterTempC,
      isBestRecord: isBest,
      baitUsed: tackleSnapshot.bait.name,
    };

    TownNewsStore.landed(this.currentRegionId);   // 413(2) 오늘은 꽝이 아니다
    this.player.inventory.livewell.push(record);
    this.player.caughtFishHistory.push(record);

    // 경험치 획득 — 어획 XP = 희귀도 기본 × 체장계수 (core catchXp — 124차 스펙 §1-3).
    // 첫 포획(도감 신규)은 ×firstDiscoveryMult.
    const fish = getFishById(speciesId);
    const avgCm = fish ? (fish.avgSizeRangeCm[0] + fish.avgSizeRangeCm[1]) / 2 : undefined;
    let gained = catchXp(fish?.rarity ?? 'common', lengthCm, avgCm);
    if (firstDiscovery) gained = Math.round(gained * TUNING.xp.firstDiscoveryMult);
    this.grantXp(gained);
    this.addProficiency('landing');   // 140차 — 챔질·파이팅 숙련
    this.addProficiency('fight');
    // 134차 — 퀘스트·조행록 어획 이벤트 (자가어획)
    StoryStore.event({ kind: 'catch', speciesId, lengthCm, method, selfCaught: true, regionId: this.currentRegionId, month: Number(kstParts().mo), spotKind });
    return mark;
  }

  // ─── 플레이어 레벨 XP (124차 — core Progression 곡선 · MAX_LEVEL 200 캡) ───

  /**
   * 레벨 XP 지급 + 레벨업 처리. `experience`는 레벨 내 잔여값(현행 저장 구조 유지),
   * 임계 = `xpToNext(level)` (구 `level × 100` 폐기 — 구세이브 잔여 XP는 새 임계와 그대로 비교).
   * 반환 = 이번 지급으로 오른 레벨 수.
   */
  grantXp(amount: number): number {
    const add = Math.max(0, Math.round(amount));
    if (add <= 0) return 0;
    const p = this.player;
    // 138차 — 만렙(200)에서도 XP는 계속 쌓인다. 퀘스트가 계속 늘어나는데 만렙에서 보상이
    // 통째로 증발하면 후반 퀘스트가 무보상이 된다. 레벨만 200에서 멈추고 경험치는 누적한다.
    p.experience = (p.experience ?? 0) + add;
    if ((p.level ?? 1) >= MAX_LEVEL) { LedgerStore.xp(add, 0); return 0; }
    let ups = 0;
    const before = p.level ?? 1;
    while ((p.level ?? 1) < MAX_LEVEL && p.experience >= xpToNext(p.level ?? 1)) {
      p.experience -= xpToNext(p.level ?? 1);
      p.level = (p.level ?? 1) + 1;
      ups++;
    }
    LedgerStore.xp(add, ups);   // 211차
    if (ups > 0) {
      playSfx('level_up');   // 252차
      // 237차 — 작물 난이도 단계 문턱(15 · 25 · 40)을 넘었으면 한 번 알린다
      FARM_TUNING.tierLevels.forEach((lv, i) => { if (i > 0 && before < lv && (p.level ?? 1) >= lv) this._recentFarmTiers.push(i + 1); });
      console.log(`[GameState] Level Up! Lv.${(p.level ?? 1) - ups} -> Lv.${p.level} (스킬 포인트 +${ups})`);
      this.commitVitals(this.vitals);   // maxHp가 레벨에 비례하므로 상한 재계산
      this.refreshHiddenSkills();       // 130차 (d) — 레벨 조건 히든이 열릴 수 있다
      StoryStore.event({ kind: 'level', level: p.level ?? 1 });   // 134차 — reachLevel 목표·자동 시작 퀘
      TitleStore.recheck();   // 204차 — 전설 타이틀 레벨 문턱
      this.markDirty();
    }
    return ups;
  }

  /** 만렙 여부 — HUD·일지는 이 값으로 '누적' 표기로 전환한다 */
  get isMaxLevel(): boolean { return (this.player.level ?? 1) >= MAX_LEVEL; }

  /**
   * 경험치 바 표시값. 만렙이면 `max`가 없고 `cur`는 **만렙 도달 후 누적 XP**다
   * (레벨 내 잔여가 아니다 — 만렙에선 차감이 일어나지 않는다).
   */
  xpDisplay(): { cur: number; max: number | null; maxed: boolean } {
    const p = this.player;
    const lv = p.level ?? 1;
    const cur = p.experience ?? 0;
    if (lv >= MAX_LEVEL) return { cur, max: null, maxed: true };
    return { cur, max: xpToNext(lv), maxed: false };
  }

  /** 활동 XP — 손질/회뜨기/채집/제작/요리 완료 시 호출 (mult = 등급·품질 계수). 반환 = 레벨업 수 */
  addActivityXp(kind: XpActivity, mult = 1, src: { traded?: boolean } = {}): number {
    // 233차 — 거래로 받은 것(계보 포함)으로 한 행동이면 표시해 보낸다 — 「직접 마련한 것만」 목표는 세지 않는다
    StoryStore.event({ kind: 'activity', activity: kind, regionId: this.currentRegionId, ...(src.traded ? { traded: true } : {}) });
    // 140차 — 같은 행위가 숙련도도 채운다(손질·회뜨기·채집·제작·요리)
    const profOf: Partial<Record<XpActivity, ProfActionKey>> = { butcher: 'butcher', sashimi: 'sashimi', forage: 'forage', craft: 'craft', cook: 'cook' };
    const pa = profOf[kind];
    if (pa) this.addProficiency(pa);
    // 211차 — 하루 기록 생활 칸
    const lifeOf: Partial<Record<XpActivity, 'cook' | 'butcher' | 'sashimi' | 'craft' | 'forage'>> = { butcher: 'butcher', sashimi: 'sashimi', forage: 'forage', craft: 'craft', cook: 'cook' };
    const lk = lifeOf[kind];
    if (lk) LedgerStore.life(lk);
    return this.grantXp(activityXp(kind, mult));
  }

  /** 준법 방생 XP — 금지체장·금어기 개체 자동 방생 보상 (어획 XP × lawfulReleaseMult) */
  addLawfulReleaseXp(speciesId: string, lengthCm: number): number {
    const fish = getFishById(speciesId);
    const avgCm = fish ? (fish.avgSizeRangeCm[0] + fish.avgSizeRangeCm[1]) / 2 : undefined;
    StoryStore.event({ kind: 'release', speciesId, lengthCm });
    TownNewsStore.landed(this.currentRegionId);
    KarmaStore.add('release_small');   // 356 C — 작은 고기 · 알밴 고기를 놓아줌
    LedgerStore.fish({ speciesId, nameKo: fish?.nameKo ?? speciesId, lengthCm, weightG: 0, fate: 'lawful' });   // 211차
    return this.grantXp(catchXp(fish?.rarity ?? 'common', lengthCm, avgCm) * TUNING.xp.lawfulReleaseMult);
  }

  // ─── 생존 지표 · 상태이상 (125차 — SPEC §4·§5) ───

  /** 활성 상태이상 합산 효과 (최대치·소모 배율·이동 배율) */
  get statusModifiers(): StatusModifiers {
    return aggregateStatus(this._statuses);
  }

  /** 최대 체력 — `100 + floor(level×0.5) + stamina_max 보너스` − 상태이상 감소 (SPEC §1-4) */
  get maxHp(): number {
    const m = this.statusModifiers;
    const base = 100 + Math.floor((this.player.level ?? 1) * 0.5) + this.skillBonus('stamina_max');
    return Math.max(10, Math.round(base * (1 - m.maxHpPct) - m.maxHpDelta));
  }

  /** 최대 피로도 — 상태이상(감기·골절 등)이 상한을 깎고, '강단'(130차)이 올린다 */
  get maxFatigue(): number {
    return Math.max(20, 100 + this.skillBonus('fatigue_max') - this.statusModifiers.maxFatigueDelta);
  }

  /** 최대 허기 — 기본 100 + '대식가'(130차 (a)) */
  get maxHunger(): number {
    return Math.max(10, BASE_HUNGER_MAX + this.skillBonus('hunger_max'));
  }

  /** 최대 수분 — 기본 100 + '큰 물통' */
  get maxHydration(): number {
    return Math.max(10, BASE_HYDRATION_MAX + this.skillBonus('thirst_max'));
  }

  /** 생존 지표 스냅샷 (HP·피로도는 player에서, 허기·수분은 자체 필드에서) */
  get vitals(): VitalsState {
    const p = this.player;
    return {
      hp: p.stamina, maxHp: this.maxHp,
      fatigue: p.fatigue, maxFatigue: this.maxFatigue,
      hunger: this._hunger, maxHunger: this.maxHunger,
      hydration: this._hydration, maxHydration: this.maxHydration,
    };
  }

  /** 허기 또는 수분이 임계(20%) 미만인가 — 감속·피로 가중 표기용 */
  get isVitalsLow(): boolean {
    return coreVitalsLow(this.vitals);
  }

  /** 이동 속도 배율 — 생존 임계(−20%) × 상태이상(골절 등) × 324차 과적(짐 무게) */
  get moveSpeedMult(): number {
    return coreVitalsSpeed(this.vitals) * this.statusModifiers.moveMult * this.encumbrance.moveMult;
  }

  /** 자전거 탑승 가능 여부 — 골절 시 불가 · 324차 짐이 40kg을 넘으면 불가 */
  get canRideBike(): boolean {
    return !this.statusModifiers.noBike && this.encumbrance.canRide;
  }

  /** 324차 — 자전거를 못 타는 까닭(다리를 다쳤다 · 짐이 무겁다). 탈 수 있으면 null */
  get bikeBlockReason(): 'injury' | 'overweight' | null {
    if (this.statusModifiers.noBike) return 'injury';
    return this.encumbrance.canRide ? null : 'overweight';
  }

  // ── 324차 가방 무게 · 과적 4단계(core `rules/CarryWeight`) ──
  /** 무게는 250ms마다 다시 센다(매 프레임 가방 전체를 훑지 않는다) */
  private _carryCache: { atMs: number; g: number; enc: Encumbrance } | null = null;
  private carrySnapshot(): { atMs: number; g: number; enc: Encumbrance } {
    const now = Date.now();
    if (this._carryCache && now - this._carryCache.atMs < 250) return this._carryCache;
    // 든 것 전부 — 가방 · 입고 든 장비 · 쿨러 속 고기(쿨러를 들고 있을 때)
    let g = coreCarriedWeightG(InventoryStore.items);
    if (InventoryStore.hasCooler()) for (const f of CoolerStore.all()) g += f.weightG;
    if (InventoryStore.hasBakkan()) g += LiveWellStore.bakkanWeightG();   // 410 — 물 채운 살림 바칸
    g += HomeStore.carriedPetWeightG(now);   // 366차 — 이동장에 넣어 든 아이
    this._carryCache = { atMs: now, g, enc: encumbranceOf(g / 1000) };
    return this._carryCache;
  }
  /** 지금 든 무게(g) */
  get carriedWeightG(): number { return this.carrySnapshot().g; }
  /** 지금 무게가 몸에 주는 것(단계 · 속도 · 달리기 · 탈것 · 소모 배율) */
  get encumbrance(): Encumbrance { return this.carrySnapshot().enc; }
  /** 가방이 바뀐 직후 곧바로 다시 세게 한다(어획 · 버리기 · 구매 뒤 화면 표시가 250ms 늦지 않게) */
  refreshCarryWeight(): void { this._carryCache = null; }

  private commitVitals(v: VitalsState): void {
    const p = this.player;
    p.stamina = Math.max(0, Math.min(v.hp, v.maxHp));
    p.fatigue = Math.max(0, Math.min(v.fatigue, v.maxFatigue));
    // 상한은 **스킬에서 파생**하므로 v가 들고 온 값이 아니라 현재 계산값으로 다시 클램프한다
    // (리스펙으로 '대식가'를 물리면 그릇이 줄어드는데, v의 옛 상한을 믿으면 넘친 채로 남는다).
    this._hunger = Math.max(0, Math.min(this.maxHunger, v.hunger));
    this._hydration = Math.max(0, Math.min(this.maxHydration, v.hydration));
  }

  /**
   * 활동 시간 드레인 + 상태이상 진행. **활동 시간만** 넘길 것
   * (오프라인·일시정지·모달 중에는 호출하지 않는다 — 그것이 오프라인 정지 규약).
   */
  tickVitals(dtMs: number, activity: VitalsActivity = 'idle', env: VitalsEnv = {}): {
    hpLost: number; starving: boolean; fainted: boolean; dead: boolean;
    added: StatusEffectId[]; removed: StatusEffectId[];
  } {
    const v = this.vitals;
    const mods = this.statusModifiers;
    // 127차 P5 — 상태이상 발생·진행 롤에 면역력(life_immune) 반영
    const st = coreTickStatuses(this._statuses, dtMs, { chanceMult: this.skillMult('immunity') });
    // 188차 — 보온 남은 시간 차감 · 저온·비 노출로 오한 발생(AG ③b). 오한→감기→독감은 위 진행 체인이 잇는다.
    if (this._warmMs > 0) this._warmMs = Math.max(0, this._warmMs - dtMs);
    if (this._soakMs > 0 && env.feelsLikeC !== undefined) this._soakMs = Math.max(0, this._soakMs - dtMs);   // 373 D 젖은 옷은 밖에서 마른다
    if (env.feelsLikeC !== undefined) this.wearClothes(dtMs);   // 359(2) 밖에서 입은 겉옷 · 펼친 우산이 닳는다
    if (this.rollChill(dtMs, env)) st.added.push('chill');
    // 상태이상 지속 피해 + 설사 등 추가 수분 소모
    if (st.hpLoss > 0) v.hp = Math.max(0, v.hp - st.hpLoss);
    if (mods.hydrationPerHour > 0) {
      v.hydration = Math.max(0, v.hydration - mods.hydrationPerHour * (dtMs / 3_600_000));
    }
    // 소모 배율 = 상태이상 × 스킬(소식가·수분 관리·회복력). 피로는 **음수 드레인(앉기)일 때 회복 배율**이라
    // 부호에 따라 다른 키를 쓴다 — 회복력은 회복을 키우고, 그 외 구간은 상태이상만 곱한다.
    const restoring = activity === 'sit';
    const sk: [number, number, number] = [
      this.skillMult('hunger_drain'),
      this.skillMult('thirst_drain'),
      // 222차 「자전거 지구력」 — 자전거 탈 때 피로 누적만 줄인다
      restoring ? this.skillMult('fatigue_recovery') : activity === 'bike' ? this.skillMult('bike_fatigue') : 1,
    ];
    // 카페인 리바운드 — 활동 시간 경과분만 차감하고, 만료분은 피로로 되돌린다
    let reboundFatigue = 0;
    if (this._rebounds.length > 0) {
      for (const rb of this._rebounds) rb.leftMs -= dtMs;
      const due = this._rebounds.filter((rb) => rb.leftMs <= 0);
      if (due.length > 0) {
        reboundFatigue = due.reduce((a, rb) => a + rb.fatigue, 0);
        this._rebounds = this._rebounds.filter((rb) => rb.leftMs > 0);
        v.fatigue = Math.min(v.maxFatigue, v.fatigue + reboundFatigue);
      }
    }
    // 보양식 버프 — 남은 활동 시간만 차감(만료 시 해제). 드레인 3요소 전부에 곱한다.
    let buff = 1;
    if (this._drainBuff) {
      buff = this._drainBuff.mult;
      this._drainBuff.leftMs -= dtMs;
      if (this._drainBuff.leftMs <= 0) this._drainBuff = null;
    }
    // 404차 — 음식 효과(포만감 = 허기 · 덜 지침 = 쌓이는 피로 · 활력 = 달리기 · 자전거 · 뜨끈한 속 = 추위 허기)
    const fb = foodBuffMods(this._foodBuffs);
    if (this._foodBuffs.length) this._foodBuffs = tickFoodBuffs(this._foodBuffs, dtMs);
    const moving = activity === 'run' || activity === 'bike';
    const enc = this.encumbrance;
    const r = coreTickVitals(v, dtMs, activity, {
      ...env,
      coldResistRank: env.coldResistRank ?? this.skillRank('life_cold'),
      coldShield: env.coldShield || fb.coldShield,
      // 324차 — 무거운 짐은 허기 · 수분 · 피로를 더 쓴다(앉아 쉬는 회복에는 곱하지 않는다)
      // 404차 — 앉아 쉬는 회복에는 소모 감소 버프도 곱하지 않는다(전에는 보양 버프가 앉은 회복까지 늦췄다)
      extraMult: [
        mods.drainMult[0] * sk[0] * buff * fb.hungerDrainMult * enc.drainMult[0],
        mods.drainMult[1] * sk[1] * buff * enc.drainMult[1],
        mods.drainMult[2] * sk[2] * (restoring ? 1 : buff * enc.drainMult[2] * fb.fatigueGainMult * (moving ? fb.moveFatigueMult : 1)),
      ],
    });
    this.commitVitals(v);
    if (r.hpLost > 0 || st.hpLoss > 0 || st.added.length > 0 || st.removed.length > 0) this.markDirty();
    return {
      hpLost: r.hpLost + st.hpLoss, starving: r.starving,
      fainted: r.fainted, dead: this.player.stamina <= 0,
      added: st.added, removed: st.removed,
    };
  }

  /**
   * 1회성 행동 비용 (캐스팅·파이팅·손질·출조 등).
   *
   * 130차 (c): '요령'(`action_free`) 랭크만큼 **비용이 통째로 면제될 확률**이 있다.
   * 비용을 깎는 게 아니라 **가끔 아예 안 드는** 형태라, 같은 기대값이어도 체감이 다르다
   * (재료 절약(`materialSaveChance`)과 같은 모델 — 소수점 소모를 만들지 않는다).
   * 반환 = 이번 호출이 면제됐는가(호출측이 토스트를 띄울 수 있다).
   */
  applyVitalsAction(action: VitalsAction, mult = 1, rng: () => number = Math.random): boolean {
    const free = this.skillBonus('action_free');
    if (free > 0 && rng() < Math.min(0.6, free)) return true;
    const v = this.vitals;
    const f0 = v.fatigue;
    coreVitalsAction(v, action, mult);
    // 203차 — 단 타이틀 「올빼미」: 행동으로 쌓이는 피로만 그 비율만큼 줄인다
    // 404차 — 음식 효과 「덜 지침」도 행동으로 쌓이는 피로를 줄인다
    const fm = TitleStore.modifiers().fatigueMult * foodBuffMods(this._foodBuffs).fatigueGainMult;
    if (fm < 1 && v.fatigue > f0) v.fatigue = f0 + (v.fatigue - f0) * fm;
    this.commitVitals(v);
    this.markDirty();
    return false;
  }

  /**
   * 품삯 노동 비용 (135차) — 허기·수분 감소 / 피로 증가를 **임의 벡터**로 적용한다.
   * `VitalsAction`은 고정 enum이라 일감마다 다른 비용을 담을 수 없어 별도 경로로 둔다.
   * '요령'(action_free) 면제는 **적용하지 않는다** — 일은 대가를 치러야 품삯의 의미가 산다.
   */
  spendLabor(hunger: number, hydration: number, fatigue: number): void {
    const v = this.vitals;
    v.hunger = Math.max(0, Math.min(v.maxHunger, v.hunger - hunger));
    v.hydration = Math.max(0, Math.min(v.maxHydration, v.hydration - hydration));
    // 404차 — 음식 효과 「덜 지침」은 일로 쌓이는 피로도 줄인다
    const fg = fatigue > 0 ? fatigue * foodBuffMods(this._foodBuffs).fatigueGainMult : fatigue;
    v.fatigue = Math.max(0, Math.min(v.maxFatigue, v.fatigue + fg));
    this.commitVitals(v);
    this.markDirty();
  }

  /**
   * 섭취 회복 — 음수 허용(술 = 수분 −). 상한 클램프는 core가 처리.
   * `fatigue` 양수 = 피로 감소(129차 P7 — 보양식·카페인).
   */
  /**
   * 190차 — 집 식탁 앞 의자에 앉아 있는가 (세션 상태 · 저장하지 않는다). 이때 먹으면 허기가 25% 더 찬다
   * (`InventoryPanel.applyIntakeOf`). HomeInteriorScene이 앉을 때 켜고 일어날 때 끈다.
   */
  mealAtTable = false;

  applyIntake(hunger = 0, hydration = 0, hp = 0, fatigue = 0): void {
    const v = this.vitals;
    coreApplyIntake(v, hunger, hydration, hp, fatigue);
    this.commitVitals(v);
    this.markDirty();
  }

  /**
   * 카페인 리바운드 예약 (129차 P7) — `delayMs` **활동 시간** 뒤에 피로가 `fatigue`만큼 되돌아온다.
   * 실시각이 아니라 활동 시간으로 재는 이유: 오프라인·일시정지 중에는 지표가 멈추는 규약(§4-1)을
   * 리바운드만 예외로 두면 "접속을 끊어 부채를 피하는" 우회가 생긴다.
   */
  scheduleFatigueRebound(fatigue: number, delayMs: number): void {
    if (!(fatigue > 0) || !(delayMs > 0)) return;
    this._rebounds.push({ leftMs: delayMs, fatigue });
    this.markDirty();
  }

  /** 대기 중인 리바운드 수 (검증·UI용) */
  get pendingReboundCount(): number {
    return this._rebounds.length;
  }

  /**
   * 보양식 드레인 감소 버프 (129차 P7) — `mult`(0.75 = −25%)를 `durMs` **활동 시간** 동안 적용.
   * 이미 버프가 있으면 **더 센 쪽을 남기고 지속시간은 긴 쪽**으로 — 중첩 곱으로 0에 수렴하는 것을 막는다.
   */
  applyDrainBuff(mult: number, durMs: number): void {
    if (!(mult > 0) || mult >= 1 || !(durMs > 0)) return;
    const cur = this._drainBuff;
    this._drainBuff = cur
      ? { mult: Math.min(cur.mult, mult), leftMs: Math.max(cur.leftMs, durMs) }
      : { mult, leftMs: durMs };
    this.markDirty();
  }

  /** 현재 드레인 감소 버프 (없으면 null — 검증·UI용) */
  get drainBuff(): { leftMs: number; mult: number } | null {
    return this._drainBuff ? { ...this._drainBuff } : null;
  }

  /**
   * 404차 — 음식 효과 하나를 건다(종류마다 하나 — 같은 종류는 더 센 것 · 더 긴 것이 남는다).
   * 「뜨끈한 속」(추위)은 그 시간만큼 보온(오한 막음)도 늘린다.
   */
  applyFoodEffect(eff: FoodEffectDef): void {
    this._foodBuffs = addFoodBuff(this._foodBuffs, eff);
    if (eff.kind === 'cold_resistance') this.warmUp(eff.durationMin);
    this.markDirty();
  }

  /** 404차 — 지금 걸린 음식 효과(사본 — HUD · 검증용) */
  get foodBuffs(): FoodBuff[] { return this._foodBuffs.map((b) => ({ ...b })); }

  /** 404차 — 음식 효과가 주는 배율(입질 · 피로 · 허기 — 낚시 씬이 입질 배율을 읽는다) */
  get foodBuffMods(): FoodBuffMods { return foodBuffMods(this._foodBuffs); }

  /** 수면(침대) — 피로 0 · HP +50% · 허기/수분 −10 */
  sleepRecover(mult = 1, opts: { offline?: boolean } = {}): void {
    const v = this.vitals;
    coreApplySleep(v, mult * this.skillMult('sleep_recovery'));   // 127차 — 쾌면(life_sleep)
    this.commitVitals(v);
    // 187차 — 치료 수단이 '휴식'인 상태(감기·탈진·기절)는 수면으로 낫는다. 상태 설명과 툴팁이
    //   「휴식 필요 · 쉬면 풀린다」고 약속하는데 수면이 아무것도 풀지 않아 보건소만 답이었다.
    this.applyRemedy('rest');
    this.warmUp();   // 188차 — 이불 속에서 자고 나면 몸이 녹는다(오한 해제 + 보온)
    KarmaStore.onStoryDay(StoryStore.advanceDay());   // 356 C — 하룻밤 1/4씩 0으로 · 꽃병   // 134차 — 스토리 하루는 침대 수면으로만 간다 (D-180)
    this.applyUpkeepOverdue();  // 171차 — 연체 중인 정기 지출은 하루마다 평판을 깎는다
    LedgerStore.closeForSleep(!opts.offline, LiveTankStore.night());   // 211차 — 잠들면 오늘 장을 닫는다(오프라인 잠은 다음 진입 때 「지난 하루」로)
    this._awakeMs = 0;   // 213차 — 다 잔 잠은 깨어 있은 시간을 0으로
    this._lastSleepAtMs = Date.now();
    this.markDirty();
  }

  /** 213차 — 노는 시간(필드 · 집 · 1인칭 update가 부른다). 잠 가부에 쓴다 */
  noteAwake(ms: number): void { this._awakeMs += Math.min(Math.max(0, ms), 1000); }
  get awakeMs(): number { return this._awakeMs; }
  /** dev · 하네스 — 깨어 있은 시간을 바꾼다 */
  devSetAwakeMs(ms: number): void { this._awakeMs = Math.max(0, ms); }

  /** 213차 A — 지금 잠들 수 있는가(피로 50% 이상 또는 60분 이상 깨어 있었다) */
  sleepGate(): SleepGate {
    const v = this.vitals;
    return canSleep({ fatigue: v.fatigue, maxFatigue: v.maxFatigue, awakeMs: this._awakeMs });
  }

  /**
   * 213차 B — 다 자기 전에 일어났다(선잠). 잔 비율만큼만 회복하고, 하루 · 저장 · 병 낫기는 없다.
   * @param frac 하룻밤 중 잔 비율 0~1
   */
  napRecover(frac: number): void {
    const v = this.vitals;
    applyPartialSleep(v, frac, this.skillMult('sleep_recovery'));
    this.commitVitals(v);
    this.markDirty();
  }

  /** 213차 E — 불러오며 「그사이 잤다」로 쳤다면 한 번 꺼내 준다(혼잣말용) */
  get hasWakeNote(): boolean { return !!this._wakeNote; }

  consumeWakeNote(): { offlineMs: number } | null {
    const n = this._wakeNote;
    this._wakeNote = null;
    return n;
  }

  /**
   * 213차 E — 침대에서 저장하고 끈 뒤 오래 지나 돌아왔다면 그사이 잔 것으로 친다.
   * 잠들 수 있는 상태(피곤했거나 오래 깨어 있었다)였을 때만 — 자고 나서 바로 끈 경우는 다시 자지 않는다.
   */
  private applyOfflineSleep(offlineMs: number): void {
    const v = this.vitals;
    if (!offlineCountsAsSleep(offlineMs, { fatigue: v.fatigue, maxFatigue: v.maxFatigue, awakeMs: this._awakeMs })) return;
    this.sleepRecover(1, { offline: true });
    this._wakeNote = { offlineMs };
  }

  /** 활성 상태이상 목록 (읽기 전용 뷰) */
  get statuses(): readonly ActiveStatus[] {
    return this._statuses;
  }

  /** 상태이상 보유 여부 */
  hasStatus(id: StatusEffectId): boolean {
    return this._statuses.some((a) => a.id === id);
  }

  /**
   * 확률 판정 후 상태이상 부여 (127차 P5) — **면역력(`life_immune`)이 발생 확률을 깎는다**.
   * 명시적 롤(채집 부상·식중독 등)은 전부 이 함수를 거쳐야 스킬이 반영된다.
   */
  rollStatus(id: StatusEffectId, chance: number, rng: () => number = Math.random): boolean {
    // 면역력은 전 상태이상 공통, **위생 관념은 식중독 전용**(130차 배선 — 설명 문구가 그렇게 적혀 있었다).
    const extra = id === 'food_poison' ? this.skillMult('hygiene') : 1;
    const p = Math.max(0, Math.min(1, chance * this.skillMult('immunity') * extra));
    return rng() < p && this.addStatus(id);
  }

  /**
   * 구급품 사용 (129차 P7) — 치료 수단(`StatusCure`)이 일치하는 상태이상을 전부 해제한다.
   * 붕대 = bandage(출혈) · 부목 = splint(골절) · 상비약 = medicine(생물중독).
   *
   * **상비약은 추가로** 자연치유 대상(식중독·감기)의 경과를 `TUNING.craft.medicineShortenMin`
   * 만큼 앞당긴다 — 스펙 §5 "자연치유(활동 90분)·상비약 단축".
   * 재발(출혈 30%·골절 25%)은 `life_firstaid`(응급처치)로 감소한다.
   *
   * @param quality 구급품 품질 배율 (craft_medic 제작품 = 1 초과)
   * @returns 해제된 상태이상 id · 재발한 id
   */
  applyRemedy(
    kind: StatusCure, quality = 1, rng: () => number = Math.random,
  ): { cured: StatusEffectId[]; relapsed: StatusEffectId[] } {
    const cured: StatusEffectId[] = [];
    const relapsed: StatusEffectId[] = [];
    if (kind !== 'hospital' && kind !== 'rest' && kind !== 'warmth') this.addProficiency('firstaid');   // 140차 — 스스로 처치한 것만 숙련
    // 재발 억제 — ⚠ `firstaid`는 **add 모드** 효과다(랭크당 −10%p). skillMult로 읽으면
    // 등록된 mult 항목이 없어 항상 1이 나와 스킬이 조용히 무시된다. 반드시 skillBonus로 뺄 것.
    // 구급품 제작 스킬은 **품질 배율**(mult 모드)로 곱해 들어간다 — 약을 잘 만들면 잘 듣는다.
    const q = quality * this.skillMult('medic_quality');
    const relapseMult = Math.max(0, Math.min(1,
      TUNING.craft.medicRelapseMult - this.skillBonus('firstaid') - Math.max(0, q - 1)));

    for (const a of [...this._statuses]) {
      const def = getStatusEffect(a.id);
      if (!def || def.cure !== kind) continue;
      const r = coreCureStatus(this._statuses, a.id, rng);
      if (!r.removed) continue;
      cured.push(a.id);
      // core가 굴린 재발을 품질·스킬로 한 번 더 완화한다(억제되면 그대로 치료 성공)
      if (r.relapse && rng() < relapseMult) {
        coreAddStatus(this._statuses, a.id);
        relapsed.push(a.id);
      }
    }

    if (kind === 'medicine') {
      const shortenMs = TUNING.craft.medicineShortenMin * 60_000 * q;
      for (const a of this._statuses) {
        const def = getStatusEffect(a.id);
        if (def?.selfHealMin) a.elapsedMs += shortenMs;   // 자연치유 앞당김
      }
    }

    if (cured.length > 0) { this.commitVitals(this.vitals); this.markDirty(); }
    return { cured, relapsed };
  }

  /** 상태이상 부여 — 중복이면 false. 최대치 변화가 있으면 현재값을 즉시 클램프 */
  addStatus(id: StatusEffectId, rng: () => number = Math.random): boolean {
    const ok = coreAddStatus(this._statuses, id);
    if (ok) {
      // 188차 — 정의표 `spawns`(식중독 → 설사)는 진행 체인에서만 지워지고 **붙는 경로가 없었다**(AG ③b).
      //   걸릴 때 확률로 함께 붙인다. 원 상태가 자연치유되면 core가 파생 상태도 같이 걷는다.
      const sp = spawnedStatusOf(id);
      if (sp && rng() < TUNING.status.spawnChance) coreAddStatus(this._statuses, sp);
      this.commitVitals(this.vitals); this.markDirty();
    }
    return ok;
  }

  // ─── 보온 · 오한 (188차 — AG ③b) ───

  /** 보온 남은 활동 시간(ms) — 이 동안 오한이 들지 않는다 (세이브 비대상: 수면·불로 언제든 다시 얻는다) */
  private _warmMs = 0;
  /** 373 D 너울 · 물보라에 젖은 옷 — 남은 시간(ms · 밖에서 보낸 활동 시간) · 젖은 정도(0~1) */
  private _soakMs = 0;
  private _soakLevel = 0;
  /** 373 D 1인칭에서 젖어 나왔다 — 더 많이 젖은 쪽이 이긴다 */
  soak(wet: number, durationMs: number): void {
    if (durationMs <= 0) return;
    this._soakLevel = Math.max(this._soakMs > 0 ? this._soakLevel : 0, Math.max(0, Math.min(1, wet)));
    this._soakMs = Math.max(this._soakMs, durationMs);
  }
  /** 지금 젖어 있는 정도(0~1 · 남은 시간이 줄수록 마른다) */
  get soakedLevel(): number { return this._soakMs > 0 ? this._soakLevel * Math.min(1, this._soakMs / (10 * 60_000)) : 0; }
  get warmLeftMs(): number { return this._warmMs; }

  /**
   * 몸을 녹인다 — 불을 쬐거나(설치 화구) 자고 나면(침대). 보온을 걸고, 치료 수단이 '보온'인
   * 상태(오한)를 푼다. 반환 = 이번에 풀린 상태.
   */
  warmUp(min: number = TUNING.status.warmBuffMin): StatusEffectId[] {
    const before = this._warmMs;
    this._warmMs = Math.max(this._warmMs, min * 60_000);
    const r = this.applyRemedy('warmth');
    if (before <= 0 && r.cured.length === 0) this.markDirty();
    return r.cured;
  }

  /** 입은 옷 중 추위를 막는 겹 수 (후드·니트 · 재킷 · 비니 · 장갑 · 웨이더 + 359(2) 패딩 2 · 조끼 1) — 최대 3으로 core가 자른다 */
  private warmLayers(): number {
    const o = this._character?.outfit;
    const worn = this.wornClothing().reduce((n, w) => n + clothingWarm(w.spec, w.item.wearPct), 0);
    if (!o) return worn;
    return (o.shirt === 'hoodie' || o.shirt === 'knit' ? 1 : 0)
      + (o.outer === 'jacket' ? 1 : 0)
      + (o.hat === 'beanie' ? 1 : 0)
      + (o.gloves ? 1 : 0)
      + (o.pants === 'waders' ? 1 : 0)
      + worn;
  }

  // ─── 359(2) 겉옷 · 우산 ───
  /** 우산을 펼쳤나 — 필드가 정한다(비 · 눈 · 바람 약함 · 밖 · 낚시 · 채집 · 자전거가 아님 · 손에 든 우산 — 359(5)) */
  private _umbrellaOpen = false;
  get umbrellaOpen(): boolean { return this._umbrellaOpen && !!this.umbrellaItem(); }
  /** 바뀌었으면 true(그림을 다시 굽는다) */
  setUmbrellaOpen(open: boolean): boolean {
    const next = open && !!this.umbrellaItem();
    if (next === this._umbrellaOpen) return false;
    this._umbrellaOpen = next;
    return true;
  }
  /**
   * 손에 든 우산(359(5) 사용자 결정 「자동으로 펼치는 건 착용시에만」) — 가방에 있기만 한 우산은 펴지 않는다.
   * 다 닳은 우산은 펴지 않는다.
   */
  umbrellaItem(): InvItem | undefined {
    for (const i of InventoryStore.items) {
      if (!i.equipped || !i.equippedHand || clothingSpecOf(i.id)?.kind !== 'umbrella') continue;
      if ((i.wearPct ?? 0) >= 100) continue;
      return i;
    }
    return undefined;
  }
  /** 입은 겉옷(패딩 · 조끼 · 우비) */
  private wornClothing(): { item: InvItem; spec: ClothingSpec }[] {
    const out: { item: InvItem; spec: ClothingSpec }[] = [];
    for (const i of InventoryStore.items) {
      if (!i.equipped) continue;
      const spec = clothingSpecOf(i.id);
      if (spec && spec.kind !== 'umbrella') out.push({ item: i, spec });
    }
    return out;
  }
  /** 비에 젖는 몫(1 = 그대로) — 입은 겉옷 중 가장 잘 막는 것과 펼친 우산 */
  private rainExposureNow(): number {
    let coat: { spec: ClothingSpec; wearPct?: number } | undefined;
    for (const w of this.wornClothing()) if (!coat || w.spec.rainBlock > coat.spec.rainBlock) coat = { spec: w.spec, wearPct: w.item.wearPct };
    const u = this.umbrellaOpen ? this.umbrellaItem() : undefined;
    const us = u ? clothingSpecOf(u.id) : undefined;
    return coreRainExposure(coat, us && u ? { spec: us, wearPct: u.wearPct } : undefined);
  }
  /** 다 닳은 옷 이름(필드가 한 번 알리고 비운다) */
  private _wornOutNotices: string[] = [];
  takeWornOutNotices(): string[] { const r = this._wornOutNotices; this._wornOutNotices = []; return r; }
  private wearClothes(dtMs: number): void {
    const hours = dtMs / 3_600_000;
    const raining = this.rainingHere();
    const wear = (item: InvItem, spec: ClothingSpec): void => {
      if (InventoryStore.addClothingWear(item, clothingWearDelta(spec, hours, raining))) this._wornOutNotices.push(item.name);
    };
    for (const w of this.wornClothing()) wear(w.item, w.spec);
    if (this.umbrellaOpen) {
      const u = this.umbrellaItem();
      const us = u ? clothingSpecOf(u.id) : undefined;
      if (u && us) wear(u, us);
    }
  }
  private rainingHere(): boolean {
    const kind = ExternalDataStore.getWeatherKind(this.currentRegionId);
    return kind === 'rain' || kind === 'shower' || kind === 'sleet' || kind === 'snow';
  }

  /**
   * 저온·비 노출 → 오한 (188차). 실외 체감온도(`env.feelsLikeC`)를 아는 틱에서만 굴린다
   * (실내·1인칭은 env를 넘기지 않는다). 보온 중이거나 이미 오한·감기·독감이면 굴리지 않는다.
   */
  private rollChill(dtMs: number, env: VitalsEnv): boolean {
    if (this._warmMs > 0 || env.feelsLikeC === undefined) return false;
    if (this.hasStatus('chill') || this.hasStatus('cold') || this.hasStatus('flu')) return false;
    const raining = this.rainingHere();
    const rate = coreChillRate({
      feelsLikeC: env.feelsLikeC, raining, rainExposure: this.rainExposureNow(),
      coldResistRank: env.coldResistRank ?? this.skillRank('life_cold'),
      warmLayers: this.warmLayers(),
      soaked: this.soakedLevel,   // 373 D 너울에 젖은 옷
    });
    if (rate <= 0) return false;
    return this.rollStatus('chill', 1 - Math.exp(-rate * (dtMs / 3_600_000)));
  }

  /** 상태이상 치료 — 재발 확률이 걸리면 `relapse: true`(호출측이 잠시 뒤 재부여) */
  cureStatus(id: StatusEffectId): { removed: boolean; relapse: boolean } {
    const r = coreCureStatus(this._statuses, id);
    if (r.removed) { this.commitVitals(this.vitals); this.markDirty(); }
    return r;
  }

  // ─── 기절·사망 (126차 P4 — SPEC §6) ───

  /**
   * 기절에서 기상. 피로도를 **최대치의 faintFatiguePct까지만** 되돌린다
   * (0으로 풀면 공짜 휴식, 최대치 그대로 두면 즉시 재기절 — 그 사이 안전거리).
   * 후유증으로 `exhaust`(탈진)를 부여한다.
   */
  reviveFromFaint(): void {
    const t = TUNING.collapse;
    const p = this.player;
    p.fatigue = Math.min(p.fatigue, this.maxFatigue * (t.faintFatiguePct / 100));
    this.cureStatus('faint');
    this.addStatus('exhaust');
    this.markDirty();
  }

  /**
   * 사망 후 집(침대)에서 부활. 기본 프리셋은 **재화 일부 상실 + 인벤토리 유지**
   * (하드코어 프리셋은 `TUNING.collapse.deathDropInventory = 1`).
   * 창고·냉장고 보관분은 어떤 프리셋에서도 손대지 않는다.
   */
  reviveFromDeath(): { coinLost: number } {
    const t = TUNING.collapse;
    const p = this.player;
    const coinLost = Math.floor((p.inventory.coins ?? 0) * t.deathCoinLossRate);
    if (coinLost > 0) this.addCoins(-coinLost, false, 'death');
    // 사망 판정을 부른 상태이상은 전부 해제하고 후유증만 남긴다
    for (const a of [...this._statuses]) this.cureStatus(a.id);
    this._statuses.length = 0;
    // 후유증(탈진)을 **먼저** 부여해야 `maxHp`가 확정된다 — 순서를 바꾸면 'HP 50%'가 최대치 감소분만큼 후해진다
    this.addStatus('exhaust');
    p.stamina = Math.max(1, Math.round(this.maxHp * (t.deathReviveHpPct / 100)));
    p.fatigue = 0;
    this._hunger = t.deathReviveVitalsPct;
    this._hydration = t.deathReviveVitalsPct;
    this.markDirty();
    return { coinLost };
  }

  // ─── 스킬 트리 (122차) — 포인트 = 레벨 파생 · 랭크만 영속 ───
  get skillRanks(): SkillRanks { return this._skillRanks; }
  skillRank(id: string): number { return this._skillRanks[id] ?? 0; }

  /** 유효 면허 타입 목록 (만료 제외) — 보너스 포인트·해금 조건의 단일 소스 */
  get heldLicenseTypes(): string[] {
    return this._licenses.filter((l) => !l.isExpired).map((l) => String(l.type));
  }

  /** 해금 조건 판정 컨텍스트 (130차 (d)) */
  private get unlockCtx(): SkillUnlockCtx {
    return { level: this._player?.level ?? 1, licenses: this.heldLicenseTypes, ranks: this._skillRanks, questsDone: [...this._completedQuestIds] };
  }

  /** 해금 조건 판정 컨텍스트 (패널이 남은 조건을 표시할 때 쓴다) */
  get skillUnlockCtxPublic(): SkillUnlockCtx { return this.unlockCtx; }

  /** 면허에서 온 보너스 포인트 (130차 — 등식 우변 둘째 항) */
  skillPointsFromLicenses(): number {
    return coreSkillPointsFromLicenses(this.heldLicenseTypes);
  }

  /**
   * 총 스킬 포인트 = **레벨 파생 + 면허 보너스** (130차).
   * 만렙(200) + 전 면허(15) + 시작 1(193차) = 216 = 유료 노드 총비용 — "만렙 + 전 면허 = 전 스킬 마스터".
   */
  skillPointsTotal(): number {
    // 193차 — 시작 보너스 1pt(SKILL_STARTER_BONUS_PT): 「한 바늘에 두 미끼」 노드를 더하면서 우변도 같이 늘렸다
    return skillPointsForLevel(this._player?.level ?? 1) + this.skillPointsFromLicenses() + this._bonusSkillPoints + SKILL_STARTER_BONUS_PT;
  }
  /** 선택지 보상 스킬 포인트 (140차) — 예산 우변에 더한다(노드 비용 불변) */
  get bonusSkillPoints(): number { return this._bonusSkillPoints; }
  addBonusSkillPoints(n: number): void {
    this._bonusSkillPoints = Math.max(0, this._bonusSkillPoints + Math.round(n));
    this.markDirty();
  }
  skillPointsAvailable(): number { return Math.max(0, this.skillPointsTotal() - skillPointsSpent(this._skillRanks)); }

  canLearnSkill(id: string): { ok: boolean; reason?: string } {
    const d = getSkillById(id);
    if (!d) return { ok: false, reason: '알 수 없는 스킬' };
    if (SKILL_CATEGORIES.find((c) => c.id === d.category)?.locked) return { ok: false, reason: '이 카테고리는 아직 잠겨 있습니다' };
    if (d.pendingSystem) return { ok: false, reason: `아직 배울 수 없다 — ${d.pendingSystem.ko} 열린다` };   // 222차
    // 130차 (e) — 히든 시너지는 **사는 것이 아니라 열리는 것**이다(조건 충족 시 자동 습득).
    if (d.hidden) return { ok: false, reason: '조합을 완성하면 저절로 열립니다' };
    if ((this._skillRanks[id] ?? 0) >= d.maxRank) return { ok: false, reason: '이미 최대 랭크입니다' };
    if (!skillPrereqsMet(d, this._skillRanks)) return { ok: false, reason: '선행 스킬이 필요합니다' };
    // 130차 (d) — 선행 랭크와 **직교하는** 추가 관문(레벨·면허·카테고리 숙련)
    const missing = skillUnlockMissing(d, this.unlockCtx);
    if (missing.length > 0) {
      return { ok: false, reason: `해금 조건 미충족 — ${this.describeUnlock(missing[0])}` };
    }
    if (this.skillPointsAvailable() < d.costPerRank) return { ok: false, reason: '스킬 포인트가 부족합니다' };
    return { ok: true };
  }

  learnSkill(id: string): boolean {
    if (!this.canLearnSkill(id).ok) return false;
    this._skillRanks[id] = (this._skillRanks[id] ?? 0) + 1;
    LedgerStore.skill(coreGetSkillById(id)?.nameKo ?? id);   // 211차
    this.drainProfBank(id);   // 399 — 이야기에서 미리 익힌 몫이 이제 붙는다
    playSfx('skill_learn');   // 252차
    this.commitVitals(this.vitals);      // 최대치 스킬(대식가·강단 등)은 즉시 상한 재계산
    this.markDirty();
    this.refreshHiddenSkills();          // 이번 습득으로 시너지가 완성됐을 수 있다
    return true;
  }

  /** 해금 조건 문구 — 면허는 id 대신 사람이 읽는 이름으로 */
  describeUnlock(cond: Parameters<typeof coreDescribeUnlockCond>[0]): string {
    if (cond.kind === 'quest') return `할 일 「${coreGetStoryQuest(cond.value)?.titleKo ?? cond.value}」 완료`;
    return coreDescribeUnlockCond(cond, (t) => getLicenseByType(t as never)?.nameKo);
  }

  /**
   * 시너지 히든 스킬 자동 해금 (130차 (e)) — 조건을 채운 히든 노드에 랭크 1을 넣는다.
   * **포인트를 쓰지 않는다**(costPerRank 0). 레벨업·면허 취득·스킬 습득 뒤에 호출한다.
   * 반환 = 이번에 열린 노드(호출측이 안내를 띄운다).
   */
  refreshHiddenSkills(): SkillDef[] {
    const opened = newlyUnlockedHiddenSkills(this.unlockCtx);
    if (opened.length === 0) return [];
    for (const d of opened) this._skillRanks[d.id] = 1;
    this._recentHidden.push(...opened);
    this.commitVitals(this.vitals);
    this.markDirty();
    return opened;
  }

  /**
   * 최근 해금된 히든 시너지를 **한 번만** 꺼낸다 (안내용).
   * 해금은 학습·레벨업·면허 취득·세이브 로드 등 여러 지점에서 일어나는데, 그 전부에
   * 안내를 배선하는 대신 여기에 모아 두고 **UI가 편할 때 꺼내 쓴다**(HUD 로그·패널 배너).
   */
  /** 237차 — 레벨이 올라 새로 열린 작물 난이도 단계(꺼내면 비운다) */
  takeRecentFarmTiers(): number[] {
    const out = this._recentFarmTiers;
    this._recentFarmTiers = [];
    return out;
  }

  takeRecentHiddenUnlocks(): SkillDef[] {
    const out = this._recentHidden;
    this._recentHidden = [];
    return out;
  }
  /** 효과 배율 (1 + Σ) — 소비처는 매 호출 읽는다 */
  /**
   * 스킬 포인트 전부 환급 (127차 P5 — '조업 재교육 이수증').
   * 랭크만 지우면 `skillPointsAvailable`이 레벨 파생 총량으로 되돌아온다(포인트를 따로 보관하지 않는다).
   */
  resetSkills(): number {
    const spent = skillPointsSpent(this._skillRanks);
    // 히든 시너지도 함께 지운다 — 조합이 무너졌는데 보상만 남으면 앞뒤가 안 맞는다.
    // (조건이 아직 유효하면 아래 refreshHiddenSkills가 그 자리에서 다시 열어준다.)
    for (const k of Object.keys(this._skillRanks)) delete this._skillRanks[k];
    this.refreshHiddenSkills();
    this.commitVitals(this.vitals);   // stamina_max 등 최대치 즉시 재클램프
    this.markDirty();
    return spent;
  }

  skillMult(key: SkillEffectKey): number { return coreSkillMult(this._skillRanks, key, this._skillProf); }
  skillBonus(key: SkillEffectKey): number { return coreSkillBonus(this._skillRanks, key, this._skillProf); }

  // ─── 숙련도 (140차) — 배운 기술형 스킬은 행위로 채워야 효과가 난다 ───
  get skillProf(): SkillProficiency { return this._skillProf; }
  profXp(skillId: string): number { return this._skillProf[skillId] ?? 0; }
  profLevelOf(skillId: string): number { return profLevel(this.profXp(skillId)); }

  /**
   * 행위 1회 → 배운 숙련도 스킬 전부에 XP. 레벨이 오른 것은 `takeRecentProfUps()`로 UI가 꺼내 안내한다.
   * (캐스팅·랜딩·손질·제작·채집·통발·밑밥·주행·응급처치 … 호출 지점은 각 시스템 훅)
   */
  addProficiency(action: ProfActionKey, mult = 1): ProfGain[] {
    const before = { ...this._skillProf };
    const gains = coreProfGain(this._skillRanks, this._skillProf, action, mult * TUNING.proficiency.xpMult);
    if (gains.length === 0) return gains;
    // 399(라) — 행동 한 번의 몫은 행동 이름으로 하나(「캐스팅」 — 같은 행동에 붙는 기술이 여럿이어도 한 줄)
    const delta = Math.max(0, ...gains.map((g) => g.xp - (before[g.skillId] ?? 0)));
    if (delta > 0) this.onProfGain?.({ kind: 'act', skillId: gains[0].skillId, label: PROF_ACTION_KO[action] ?? profSkillLabel(gains[0].skillId), xp: delta });
    for (const g of gains) if (g.leveled) this.noteProfUp(g);
    this.markDirty();
    return gains;
  }

  /** 399 — 숙련도 단계가 올랐다: HUD 로그 큐 · 수첩 · 머리 위 알림 한 곳에서 */
  private noteProfUp(g: ProfGain): void {
    this._recentProfUps.push(g);
    LedgerStore.profUp(`${coreGetSkillById(g.skillId)?.nameKo ?? g.skillId} ${g.level}단계`);   // 211차
    this.onProfGain?.({ kind: 'level', skillId: g.skillId, label: profSkillLabel(g.skillId), xp: 0, level: g.level });
  }

  /** 399 — 미리 익힌 몫 (배우지 않은 기술에 이야기가 준 숙련도) */
  profBanked(skillId: string): number { return this._profBank[skillId] ?? 0; }

  /** 399 — 기술을 처음 배우는 순간 미리 익힌 몫을 숙련도로 옮긴다 */
  private drainProfBank(id: string): void {
    const bank = this._profBank[id] ?? 0;
    if (bank <= 0 || (this._skillRanks[id] ?? 0) <= 0) return;
    delete this._profBank[id];
    const before = this._skillProf[id] ?? 0;
    this._skillProf[id] = before + bank;
    this.onProfGain?.({ kind: 'bank', skillId: id, label: profSkillLabel(id), xp: bank });
    const lv = profLevel(this._skillProf[id]);
    if (lv > profLevel(before)) this.noteProfUp({ skillId: id, xp: this._skillProf[id], level: lv, leveled: true });
  }

  /**
   * 퀘스트 선택지 '가르침' — skillId 또는 카테고리의 숙련도 스킬 전부에 XP.
   * 399(사용자 결정 ①) — 아직 배우지 않은 기술은 「미리 익힌 몫」에 모아 두었다가 배우는 순간 넣는다(전에는 조용히 사라졌다).
   * 반환 = 붙은 기술(`applied`) · 모아 둔 기술(`banked`). 보이는 알림은 묶음 하나(카테고리면 카테고리 이름)다.
   */
  grantProfXp(target: { skillId?: string; category?: SkillCategoryId }, xp: number): ProfGrantResult {
    const ids: string[] = [];
    if (target.skillId) ids.push(target.skillId);
    else if (target.category) ids.push(...skillsOfCategory(target.category).filter((d) => d.proficiency).map((d) => d.id));
    const add = Math.max(0, Math.round(xp));
    const applied: string[] = [], banked: string[] = [];
    if (add <= 0) return { applied, banked };
    const ups: ProfGain[] = [];
    for (const id of ids) {
      const d = coreGetSkillById(id);
      if (!d?.proficiency || d.pendingSystem) continue;
      if ((this._skillRanks[id] ?? 0) <= 0) { this._profBank[id] = (this._profBank[id] ?? 0) + add; banked.push(id); continue; }
      const before = this._skillProf[id] ?? 0;
      this._skillProf[id] = before + add;
      const lv = profLevel(this._skillProf[id]);
      if (lv > profLevel(before)) ups.push({ skillId: id, xp: this._skillProf[id], level: lv, leveled: true });
      applied.push(id);
    }
    if (applied.length || banked.length) {
      const lead = applied[0] ?? banked[0];
      const label = target.skillId ? profSkillLabel(target.skillId) : profCategoryLabel(target.category);
      this.onProfGain?.({ kind: 'grant', skillId: lead, label, xp: add, banked: applied.length === 0 });
      for (const g of ups) this.noteProfUp(g);
      this.markDirty();
    }
    return { applied, banked };
  }

  /** 선택지 '숙련도 1레벨' — 배운 경우에만. 다음 임계까지 채운다 */
  grantProfLevelUp(skillId: string): boolean {
    const d = coreGetSkillById(skillId);
    if (!d?.proficiency || (this._skillRanks[skillId] ?? 0) <= 0) return false;
    const cur = this._skillProf[skillId] ?? 0;
    const lv = profLevel(cur);
    if (lv >= PROF_LEVEL_XP.length) return false;
    this._skillProf[skillId] = PROF_LEVEL_XP[lv];
    this.noteProfUp({ skillId, xp: PROF_LEVEL_XP[lv], level: lv + 1, leveled: true });
    this.markDirty();
    return true;
  }

  /** 최근 숙련도 레벨업을 한 번만 꺼낸다 (HUD 로그용) */
  takeRecentProfUps(): ProfGain[] { const o = this._recentProfUps; this._recentProfUps = []; return o; }

  /** 자전거 주행 시간 적립 — 3초마다 'ride' 1회 (RegionFieldScene update가 dt를 넘긴다) */
  noteRiding(dtMs: number): void {
    this._rideAccMs += dtMs;
    while (this._rideAccMs >= 3000) { this._rideAccMs -= 3000; this.addProficiency('ride'); }
  }

  // ─── 통발 조작 ─────────────────────────────

  /** 통발 설치 */
  deployTrap(trap: DeployedTrap): void {
    this._deployedTraps.push(trap);
  }

  /** 통발 수거/제거 */
  removeTrap(instanceId: string): DeployedTrap | null {
    const idx = this._deployedTraps.findIndex((t) => t.instanceId === instanceId);
    if (idx === -1) return null;
    const [removed] = this._deployedTraps.splice(idx, 1);
    return removed ?? null;
  }

  /** 통발 상태 업데이트 (미끼 잔량 등) */
  updateTrap(instanceId: string, partial: Partial<DeployedTrap>): void {
    const trap = this._deployedTraps.find((t) => t.instanceId === instanceId);
    if (trap) Object.assign(trap, partial);
  }

  // ─── 쿨러 조작 ─────────────────────────────

  /** 쿨러에 아이템 추가 (해루질/통발/낚시 결과) */
  addToCooler(item: CoolerSlotItem): void {
    this._coolerInventory.items.push(item);
    this._coolerInventory.totalWeightG += item.weightGrams;
  }

  /** 해루질 결과를 쿨러에 일괄 추가 */
  addHarvestToCooler(harvestItems: ShoreHarvestItem[]): void {
    for (const h of harvestItems) {
      DiscoveryStore.record('creature', h.creatureId, 'night_hunting');
      this.addToCooler({
        instanceId: `harvest_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        type: h.category === 'crustacean' ? 'crustacean'
              : h.category === 'shellfish' || h.category === 'bivalve' || h.category === 'gastropod' ? 'shellfish'
              : 'shellfish',
        speciesId: h.creatureId,
        nameKo: h.nameKo,
        weightGrams: h.countOrWeightG,
        condition: 'live',
        storedAtGameMinute: getCurrentGameMinute(),
      });
    }
  }

  /** 통발 포획물을 쿨러에 일괄 추가 */
  addTrapCatchToCooler(catchItems: TrapCatchItem[]): void {
    for (const c of catchItems) {
      DiscoveryStore.record(c.isFishSpecies ? 'fish' : 'creature', c.creatureId, 'trap');
      this.addToCooler({
        instanceId: `trap_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        // 어종(장어·볼락 등)은 'fish'로 — speciesId가 FishDatabase id라 판매가·도감 경로 연동
        type: c.isFishSpecies ? 'fish' : 'crustacean',
        speciesId: c.creatureId,
        nameKo: c.nameKo,
        weightGrams: c.countOrWeightG,
        condition: 'live',
        storedAtGameMinute: getCurrentGameMinute(),
      });
    }
  }

  /** 쿨러에서 아이템 제거 (조리 시) */
  removeFromCooler(speciesId: string, amountG: number): boolean {
    const idx = this._coolerInventory.items.findIndex((i) => i.speciesId === speciesId);
    if (idx === -1) return false;
    const item = this._coolerInventory.items[idx]!;
    if (item.weightGrams < amountG) return false;
    item.weightGrams -= amountG;
    this._coolerInventory.totalWeightG -= amountG;
    if (item.weightGrams <= 0) {
      this._coolerInventory.items.splice(idx, 1);
    }
    return true;
  }

  // ─── 라이선스 조작 ─────────────────────────

  /**
   * 라이선스 보유 여부.
   * ⚖ **미갱신(연체)이어도 보유는 보유다** — 171차. 만료를 "자격 상실"로 만들면 진행 중
   *   세이브가 막힌다(선행 자격을 요구하는 퀘스트가 영영 안 열린다). 연체의 불이익은
   *   `upkeepPenalty`(위판 거부·평판 감점·단속 강화)로만 준다.
   */
  hasLicense(type: LicenseType): boolean {
    return this._licenses.some((l) => l.type === type);
  }

  /** 라이선스 취득 — 취득일은 **게임 일자**로 기록되고, 그때부터 갱신 주기가 돈다 */
  acquireLicense(type: LicenseType): boolean {
    if (this.hasLicense(type)) return false;
    const def = getLicenseByType(type);
    if (!def) return false;

    this._licenses.push({
      type,
      acquiredAt: new Date(),
      isExpired: false,
    });
    playSfx('license');   // 252차 — 가게 발급 · 퀘스트 보상 어느 쪽이든
    // 171차 — 갱신 주기의 기산점은 취득한 **게임 일자**다(실제 벽시계가 아니다).
    if (def.requiresRenewal && licenseRenewalFee(def) > 0) {
      this._upkeepLedger[type] = StoryStore.storyDay;
    }
    // 188차 — 자격이 거는 정기 지출(조합비·선박 유지비·위생 점검)도 이날부터 주기가 돈다
    for (const k of upkeepKeysOfLicense(type)) {
      if (this._upkeepLedger[k] === undefined) this._upkeepLedger[k] = StoryStore.storyDay;
    }
    // 130차 — 면허는 **스킬 포인트 +1**(등식 우변)이자 (d) 해금 조건이다.
    //   취득 즉시 히든 시너지 조건이 채워질 수 있으므로 함께 갱신한다.
    this.refreshHiddenSkills();
    StoryStore.event({ kind: 'license', licenseId: type });   // 134차 — 퀘스트 면허 목표
    TitleStore.setStat('licenses', this._licenses.length);   // 204차 — 「자격증 부자」
    this.markDirty();
    return true;
  }

  // ─── 정기 지출(유지비) — 171차 ───────────────

  /** 납부 이력 (key → 마지막 납부한 게임 일자) */
  private _upkeepLedger: UpkeepLedger = {};

  /** 지금 걸려 있는 정기 지출 전체 (납부 예정일 순) */
  upkeepItems(): UpkeepItem[] {
    // 222차 「장부 정리」 — 정기 지출 −8%/랭크(표시 · 납부가 같은 값을 쓴다)
    const m = this.skillMult('ledger_fees');
    const hydroRacks = HomeStore.placed.filter((f) => f.kind === 'hydro_rack').length, liveTanks = this.liveTankIds().length;
    this.syncMeteredLedger(POWER_UPKEEP_KEY, hydroRacks + liveTanks, TUNING.upkeep.hydroPowerDays);   // 412 — 재배기와 수조는 한 고지서
    const rented = this.syncMeteredLedger(FARM_RENT_UPKEEP_KEY, rentedPlotCount(this.farmPlotIds().length),
      TUNING.upkeep.farmRentDays);
    return listUpkeep({
      day: StoryStore.storyDay,
      heldLicenses: this._licenses.map((l) => l.type),
      licenseDef: (t) => getLicenseByType(t),
      ledger: this._upkeepLedger,
      hydroRacks, liveTanks,
      rentedPlots: rented,
    }).map((i) => (m === 1 ? i : { ...i, costKrw: Math.round(i.costKrw * m) }));
  }

  /**
   * 236차 — 쓴 만큼 내는 정기 지출(수경 재배기 전기료 · 농지 사용료)의 장부. 대수 · 구획 수를 받아 기산일을 맞춘다.
   *  - 처음 생긴 날이 기산일이다(이력이 없으면 `dueDayOf`가 납부일을 영영 미룬다 — 171차 함정).
   *  - 모두 치운 날을 적어 두고(`<키>_off`), 다시 생겼을 때 그사이 납부일이 지나 있었으면
   *    다시 생긴 날부터 새로 센다(꺼 둔 · 돌려준 동안은 쓰지 않았다). 납부일 전에 다시 생겼으면 그대로.
   * @returns 받은 수 그대로(0이면 청구하지 않는다)
   */
  private syncMeteredLedger(key: string, count: number, intervalDays: number): number {
    const L = this._upkeepLedger, day = StoryStore.storyDay, offKey = `${key}_off`;
    if (count <= 0) {
      if (L[key] !== undefined && L[offKey] === undefined) { L[offKey] = day; this.markDirty(); }
      return 0;
    }
    if (L[key] === undefined) { L[key] = day; delete L[offKey]; this.markDirty(); }
    else if (L[offKey] !== undefined) {
      if (L[key] + intervalDays <= day) L[key] = day;
      delete L[offKey];
      this.markDirty();
    }
    return count;
  }

  /** 236차 — 전기료가 밀려 단전 중인가(수경 재배기 · 보관 수조가 꺼진다) */
  powerCut(): boolean { return this.upkeepPenalty().powerCut; }

  // ─── 보관 수조 — 412 ───────────────────────

  /** 마당에 놓은 보관 수조 id */
  liveTankIds(): string[] {
    return this.getWorldObjects(HOMETOWN_MAP_GRAPH.entryMapId).placed.filter((o) => o.type === 'aquarium_live').map((o) => o.instanceId);
  }
  /** 설치물을 가진 수(가방 + 마당에 놓은 것) */
  placeablesOwned(itemId: string): number {
    return (InventoryStore.find(itemId)?.qty ?? 0) + this.getWorldObjects(HOMETOWN_MAP_GRAPH.entryMapId).placed.filter((o) => o.itemId === itemId).length;
  }

  // ─── 텃밭 구획 — 236차 ───────────────────────

  /** 마당에 낸 텃밭 구획 id(설치한 순서 — 앞의 `FARM_TUNING.yardPlots`개가 마당, 나머지는 빌린 농지) */
  farmPlotIds(): string[] {
    return this.getWorldObjects(HOMETOWN_MAP_GRAPH.entryMapId).placed
      .filter((o) => o.type === 'farmPlot').map((o) => o.instanceId);
  }

  /** 낼 수 있는 구획 수(마당 2 + 농지 이용권이 있으면 빌릴 수 있는 5) */
  farmPlotCap(): number { return coreFarmPlotCap(this.hasLicense('farmland_use')); }

  /** 이 구획이 빌린 농지인가(마당 구획 수를 넘는 순서) */
  isRentedPlot(id: string): boolean { return this.farmPlotIds().indexOf(id) >= FARM_TUNING.yardPlots; }

  /** 농지 사용료가 밀렸는가(빌린 텃밭에 새로 심을 수 없다 — 내면 바로 풀린다) */
  farmRentOverdue(): boolean { return this.upkeepPenalty().rentOverdue; }

  /** 222차 「장부 정리」 — 위판 수수료율에서 덜어 낼 몫(기본 수수료율 × 할인율) */
  ledgerFeeCut(): number {
    return TUNING.auction.feeRateBase * (1 - this.skillMult('ledger_fees'));
  }

  /** 곧 다가오거나 이미 지난 것만 (알림용) */
  upkeepAlerts(): UpkeepItem[] { return upkeepAlerts(this.upkeepItems()); }

  /** 연체 중일 때의 불이익 — 위판 거부 · 평판 감점 · 단속 강화 */
  upkeepPenalty(): UpkeepPenalty { return upkeepPenalty(this.upkeepItems()); }

  /** 조합비를 성실히 내고 있는가 (위판 수수료 할인 조건) */
  coopDuesPaid(): boolean {
    if (!this.hasLicense('fishery_member')) return false;
    return !this.upkeepItems().some((i) => i.kind === 'coop_dues' && i.overdue);
  }

  /**
   * 정기 지출 1건 납부.
   * 연체분은 **한 회차만** 정산한다 — 오래 미룬 사람에게 누적 청구서를 던지면
   * 회복 불가능해진다(147차 「기한 초과는 재화가 아니라 평판」과 같은 원칙).
   */
  payUpkeep(key: string): { ok: boolean; reason?: string; paidKrw?: number; note?: string } {
    const item = this.upkeepItems().find((i) => i.key === key);
    if (!item) return { ok: false, reason: '해당 납부 항목이 없습니다.' };
    if (item.daysLeft > TUNING.upkeep.warnDays) {
      return { ok: false, reason: '아직 납부일이 되지 않았습니다.' };
    }
    if ((this._player?.inventory.coins ?? 0) < item.costKrw) {
      return { ok: false, reason: '재화가 부족합니다.' };
    }
    this.addCoins(-item.costKrw, false, 'upkeep');
    // 기산점은 "원래 납부일" — 늦게 냈다고 주기가 통째로 밀리지 않는다.
    this._upkeepLedger[key] = item.overdue ? StoryStore.storyDay : item.dueDay;

    // ── 위생 점검은 돈만 내면 끝나는 절차가 아니다 ──
    //  항구 평판(= 그동안 어떻게 일했는가)이 합격률을 정한다. 불합격이면 재검사료를 내고
    //  짧은 기한 안에 다시 받아야 한다 — 식당 운영자에게 붙는 되풀이 압박.
    let note: string | undefined;
    if (item.kind === 'hygiene_inspection') {
      const rep = StoryStore.harborRep(this.harborRegionId);   // 188차 — 일하는 항구 기준
      const passRate = Math.min(0.95, 0.55 + rep * 0.004);
      if (Math.random() >= passRate) {
        const retest = TUNING.upkeep.hygieneRetestKrw;
        this.addCoins(-retest, false, 'upkeep');
        // 다음 점검을 곧(=경고 구간 안)으로 당긴다 — 재검사
        this._upkeepLedger[key] = StoryStore.storyDay - item.intervalDays + TUNING.upkeep.warnDays;
        note = `점검 불합격 — 재검사료 ${retest.toLocaleString()}원, 곧 재점검을 받아야 합니다.`;
      } else {
        note = '점검 합격.';
      }
    }
    this.markDirty();
    return { ok: true, paidKrw: item.costKrw, note };
  }

  /** 어장 행사료 (채취 1회당) — 계원이면 싸다 */
  fisheryGroundFeeKrw(): number { return fisheryGroundFee(this.hasLicense('fishery_member')); }

  /**
   * 하루가 지날 때 연체 중인 정기 지출만큼 항구 평판을 깎는다.
   * ⚖ **재화를 압류하지 않는다**(147차 기한 초과 규칙과 같은 원칙) — 돈이 없어 못 낸 사람에게서
   *   또 돈을 빼앗으면 회복할 방법이 사라진다. 평판은 일을 더 해서 되돌릴 수 있다.
   */
  private applyUpkeepOverdue(): void {
    const pen = this.upkeepPenalty();
    if (pen.repPerDay <= 0) return;
    // 188차 — 수면은 홈타운에서 일어난다. 지금 위치('hometown')가 아니라 일하는 항구에 건다.
    StoryStore.addHarborRep(this.harborRegionId, -pen.repPerDay);
  }

  /** 재범 가중 — 바다 평판이 0 아래면 단속에 더 자주 걸린다(적발 롤의 배수에 곱한다) */
  repeatOffenderMult(): number { return enforcementRepeatMult(StoryStore.seaRep); }

  /**
   * 단속에 걸려 벌금을 낸 뒤의 평판 감소 — 바다 평판과 일하는 항구의 신뢰가 함께 깎인다.
   * ⚖ 평판은 가격에 걸지 않는다(기존 원칙). 바다 평판은 재범 가중으로, 항구 신뢰는 위판 수수료 · 총회 · 위생 점검으로 돌아온다.
   * @returns 지역 채널에 띄울 한 줄
   */
  applyEnforcementRep(): string {
    const sea = TUNING.rep.seaVillageFisheryViolation;
    const harbor = TUNING.rep.harborEnforcementCaught;
    if (sea) StoryStore.addSeaRep(sea);
    if (harbor) StoryStore.addHarborRep(this.harborRegionId, harbor);
    return `[단속] 소문이 돈다 — 바다 평판 ${sea} · 항구 신뢰 ${harbor}`;
  }

  // ─── 식당/콘도 조작 ─────────────────────────

  setRestaurant(state: RestaurantState | null): void {
    this._restaurant = state;
  }

  setCondo(state: FloatingCondoState | null): void {
    this._condo = state;
  }

  // ─── 퀘스트 ────────────────────────────────

  completeQuest(questId: string): void {
    this._completedQuestIds.add(questId);
  }
  /** 카탈로그 아이템 이름 (일지·대화창 보상 표기 — 141차) */
  itemNameOf(id: string): string {
    return buildItemWikiCatalog().find((w) => w.id === id)?.name ?? id;
  }

  // ─── 세이브/로드 ───────────────────────────

  get activeSlot(): number | null {
    return this._activeSlot;
  }

  /** 현재 상태를 SaveData로 직렬화 */
  private buildSaveData(): SaveData | null {
    if (!this._player) return null;
    this._player.lastSavedAt = new Date();
    return {
      player: this._player,
      mpUserId: this._mpUserId || undefined,
      homeId: this._homeId || undefined,
      mpAppliedTrades: this._mpAppliedTrades.length ? this._mpAppliedTrades : undefined,
      worldDepleted: WorldDepletionStore.serialize(),
      flora: FloraStore.serialize(),
      karma: KarmaStore.serialize(),
      deployedTraps: this._deployedTraps,
      deployedStoves: this._deployedStoves,
      coolerInventory: this._coolerInventory,
      licenses: this._licenses,
      restaurant: this._restaurant,
      condo: this._condo,
      visitedSpotIds: Array.from(this._visitedSpotIds),
      completedQuestIds: Array.from(this._completedQuestIds),
      skills: this._skills,
      skillTree: this._skillRanks,
      skillProf: this._skillProf,
      profBank: this._profBank,
      bonusSkillPoints: this._bonusSkillPoints,
      upkeepLedger: this._upkeepLedger,
      lastHarborRegionId: this._lastHarborRegionId,
      coolerBox: CoolerStore.serialize(),
      liveWells: LiveWellStore.serialize(),
      liveTanks: { ...LiveTankStore.serialize(), ownerHomeId: this._homeId || undefined },
      townNews: TownNewsStore.serialize(),
      groundItems: GroundItemStore.serialize(),
      inventoryStore: InventoryStore.serialize(),
      fridge: FridgeStore.serialize(),
      // 305차 — 홈타운 데이터 넷(집 안 · 텃밭 · 우편함 · 마당 설치물)에 주인(집 id)을 적어 둔다
      home: { ...HomeStore.serialize(), ownerHomeId: this._homeId || undefined },
      market: MarketStore.serialize(),
      shops: ShopStore.serialize(),
      crafting: CraftingStore.serialize(),
      farm: { ...FarmStore.serialize(), ownerHomeId: this._homeId || undefined },
      titles: TitleStore.serialize(),
      tideLore: TideLoreStore.serialize(),
      parkedRods: this._parkedRods,
      ledger: LedgerStore.serialize(),
      sleep: { awakeMs: this._awakeMs, lastSleepAtMs: this._lastSleepAtMs },
      consignQueue: ConsignQueue.serialize(),
      millQueue: MillQueue.serialize(),   // 284차
      processQueue: ProcessQueue.serialize(),   // 295차
      mailbox: { ...MailboxStore.serialize(), ownerHomeId: this._homeId || undefined },   // 296차 · 305차 주인
      regionalPlots: RegionalPlotStore.serialize(),   // 300차
      cureQueue: CureQueue.serialize(),   // 285차
      flags: this._flags,
      counters: this._counters,
      worldObjects: this._worldObjects,
      discoveries: DiscoveryStore.serialize(),
      vitals: {
        hunger: this._hunger, hydration: this._hydration, statuses: this._statuses,
        ...(this._foodBuffs.length ? { foodBuffs: this._foodBuffs } : {}),
        ...(this._drainBuff ? { drainBuff: { ...this._drainBuff } } : {}),
      },
      story: StoryStore.serialize(),
      character: this._character,
      version: SAVE_VERSION,
    };
  }

  /** 1회성 안내 플래그 조회/설정 (예: 'chumGuideSeen' — 밑밥 가이드 최초 자동표시) */
  getFlag(key: string): boolean {
    return !!this._flags[key];
  }

  setFlag(key: string, value = true): void {
    this._flags[key] = value;
  }

  /** 371 — 세는 값 */
  getCounter(key: string): number { return this._counters[key] ?? 0; }
  addCounter(key: string, n = 1): number { return (this._counters[key] = (this._counters[key] ?? 0) + n); }

  /**
   * 371 — 쓰리쿼터 던지기를 배웠나. 「만리포 서프」(M4-08 · 탁새벽 — 「제게도 가르쳐 주세요」)를 끝내면 배운다.
   * dev 「모든 지역 열기」(F10)처럼 플래그로도 연다(`cast_tq_open`).
   */
  get castThreeQuarterLearned(): boolean { return this._completedQuestIds.has('M4-08') || !!this._flags['cast_tq_open']; }
  /** 371 — 고른 던지기 자세(배우기 전에는 늘 오버헤드) */
  get castForm(): 'overhead' | 'threequarter' { return this.castThreeQuarterLearned && this._flags['cast_form_tq'] ? 'threequarter' : 'overhead'; }
  setCastForm(f: 'overhead' | 'threequarter'): void { this._flags['cast_form_tq'] = f === 'threequarter'; }
  /**
   * 371(5) — 던지기 빠르기를 고를 수 있나. 「첫 캐스팅」(M1-05)을 끝내면 배운다(그 전에는 황동 근처에서 늘 느려진다 — 사용자 결정).
   * dev 「모든 지역 열기」(F10)처럼 플래그로도 연다(`cast_tq_open`).
   */
  get castSpeedLearned(): boolean { return this._completedQuestIds.has('M1-05') || !!this._flags['cast_tq_open']; }
  /** 371(5) — 배운 뒤 「빠르게」를 골랐나(기본 느리게 — 사용자 결정 · 배우기 전에는 늘 false) */
  get castSpeedFast(): boolean { return this.castSpeedLearned && !!this._flags['cast_speed_fast']; }
  setCastSpeedFast(v: boolean): void { this._flags['cast_speed_fast'] = v; }

  // ─── 저장 정책 (HOMETOWN_HOME_SPEC — "집 침대에서만 저장") ───

  /** 현재 위치에서 저장 가능한지 — TUNING.save.allowedTags (기본: 집 실내 침대) */
  canSaveHere(): boolean {
    return TUNING.save.allowedTags.includes(this.locationTag);
  }

  /** 마지막 디스크 저장 이후 진행이 있는지 (종료 경고용) */
  get isDirty(): boolean {
    return this._dirty;
  }

  /** 진행 발생 표시 — 구 자동저장 지점들이 호출 (디스크 기록은 침대에서만) */
  markDirty(): void {
    this._dirty = true;
  }

  /**
   * 세이브 — 저장 허용 위치(집 침대)에서만 디스크 기록.
   * 불가 위치면 false 반환 (호출부가 안내 표시). 슬롯 생성 등 강제 저장은 saveToSlot 직접 사용.
   */
  save(): boolean {
    if (!this.canSaveHere()) {
      console.log(`[GameState] Save blocked — location '${this.locationTag}' not allowed (집 침대에서만 저장).`);
      return false;
    }
    return this.saveToSlot(this._activeSlot ?? 1);
  }

  /**
   * 231차 — 파산한 판. 세이브를 지운 뒤 새 게임을 시작하거나 다른 슬롯을 불러오기 전까지 **어떤 저장도 하지 않는다**
   * (사용자 지시 「파산하면 저장 파일도 지워서 되돌릴 수 없게」 — 침대 저장 · Tauri 창 닫기 저장 · 슬롯 생성 전부).
   */
  private _bankrupt = false;
  /** 231차 — 이 캐릭터의 멀티 재접속 열쇠(세이브에 남는다) */
  private _mpUserId = '';
  /** 232차 — 적용한 확정 거래 id (세이브 필드) */
  private _mpAppliedTrades: string[] = [];
  /** 305차 — 내 홈타운의 공개 id(세이브 필드) */
  private _homeId = '';
  /** 305차 — 지금 서 있는(서 있을) 홈타운. 세이브에 남기지 않는다 — 불러오면 언제나 내 집에서 시작한다 */
  private _hometownStay: HometownStay = { ownerHomeId: '' };
  /** 305차 — dev 훅: 남의 집 방문 허락을 흉내 낸다(방문 신청 · 허락이 생기기 전 연결 길 점검용) */
  private _devVisitAllowed = new Set<string>();
  get isBankrupt(): boolean { return this._bankrupt; }

  /**
   * 231차 — 파산 확정. 지금 슬롯의 세이브를 **바로** 지운다(연출이 끝나기 전에 탭을 닫아도 마지막 침대 저장으로 돌아가지 못한다).
   * @returns 지운 슬롯 번호(새 게임을 그 자리에 연다). 활성 슬롯이 없으면 null
   */
  declareBankruptcy(): number | null {
    const slot = this._activeSlot;
    if (slot !== null) this.deleteSlot(slot);
    this._bankrupt = true;
    this._dirty = false;
    return slot;
  }

  /** 지정 슬롯(1~3)에 저장. 성공 여부 반환 (위치 게이트 없는 프리미티브 — 슬롯 생성용) */
  /** 232차 — 이 캐릭터가 이미 적용한 확정 거래인가 */
  hasAppliedTrade(tradeId: string): boolean { return this._mpAppliedTrades.includes(tradeId); }

  /**
   * 232차 — 거래를 적용한 직후 **그 자리에서 저장한다**(사용자 결정: 「저장은 침대에서만」의 유일한 예외).
   * 적용 기록(`tradeId`)과 바뀐 인벤토리 · 돈이 한 번의 쓰기로 같이 남는다 —
   * 저장 없이 꺼서 준 물건이 세이브에 남는 복제가 막힌다. 활성 슬롯이 없거나 파산 잠금이면 false.
   */
  commitTradeApplied(tradeId: string): boolean {
    this._mpAppliedTrades = [...this._mpAppliedTrades.filter((x) => x !== tradeId), tradeId].slice(-50);
    this.markDirty();
    return this._activeSlot !== null ? this.saveToSlot(this._activeSlot) : false;
  }

  saveToSlot(slot: number): boolean {
    if (this._bankrupt) {
      console.log('[GameState] Save blocked — 파산한 판은 저장하지 않는다.');
      return false;
    }
    const data = this.buildSaveData();
    if (!data) return false;
    try {
      localStorage.setItem(SLOT_KEY(slot), JSON.stringify(data));
      this._activeSlot = slot;
      this._dirty = false;
      console.log(`[GameState] Saved to slot ${slot}.`);
      return true;
    } catch (e) {
      console.error('[GameState] Save failed:', e);
      return false;
    }
  }

  // ─── 305차 — 홈타운 소유 · 머무는 집 ───

  /** 내 홈타운의 공개 id */
  get homeId(): string { return this._homeId; }
  /** 지금 서 있는(서 있을) 홈타운 — 비어 있으면 내 집 */
  get hometownStay(): HometownStay { return { ...this._hometownStay, ownerHomeId: this._hometownStay.ownerHomeId || this._homeId }; }
  /** 남의 홈타운에 서 있는가 */
  get visitingHometown(): boolean { return !!this._hometownStay.ownerHomeId && this._hometownStay.ownerHomeId !== this._homeId; }

  /** 머무는 집을 내 집으로 — 세이브 로드 · 새 게임 · 홈타운 밖으로 나갈 때 */
  resetHometownStay(): void {
    this._hometownStay = { ownerHomeId: this._homeId };
    this._visitView = null;
    MultiplayerClient.setHomeScope(this._homeId, this._homeId);
  }

  // ── 306차 홈타운 방문 — 집 모습(읽기 전용) ──
  /** 남의 집 구경 중 — 집주인이 보낸 집 모습(세이브하지 않는다 · 내 집으로 돌아오면 지운다) */
  private _visitView: MpHomeView | null = null;
  get visitView(): MpHomeView | null { return this.visitingHometown ? this._visitView : null; }
  setVisitView(view: MpHomeView | null): void { this._visitView = view; }

  /**
   * 306차 — 집주인이 손님에게 보낼 내 집 모습: 집 앞 마당 월드 상태 · 마당 텃밭 구획 · 우편함 깃발.
   * 가방 · 돈 · 집 안 · 편지 내용은 싣지 않는다(손님이 볼 수 있는 것만).
   */
  buildHomeView(): MpHomeView {
    const w = this.getWorldObjects(HOMETOWN_MAP_GRAPH.entryMapId);
    const world = JSON.parse(JSON.stringify(w)) as WorldObjectState;
    const plotIds = new Set(world.placed.filter((o) => o.type === 'farmPlot').map((o) => o.instanceId));
    const allPlots = FarmStore.serialize().plots;
    const farm: Record<string, unknown> = {};
    for (const id of plotIds) if (allPlots[id]) farm[id] = JSON.parse(JSON.stringify(allPlots[id]));
    // 307차 — 집 안(가구 배치 · 화분 · 스탠드 · 수조 · 어탁 — 보관함 속은 싣지 않는다). 연 낚시 상자는 방에 없다
    const room = HomeStore.interiorView();
    if (this.getFlag('prologue.box')) room.placed = room.placed.filter((f) => f.id !== 'father_box');
    const best = [...this.player.caughtFishHistory].sort((a, b) => b.lengthCm - a.lengthCm)[0];
    const interior: MpHomeInteriorView = { ...room, ...(best ? { fishPrint: { speciesId: best.fishSpeciesId, lengthCm: best.lengthCm } } : {}) };
    return { world, farm, tanks: LiveTankStore.view(), tanksOpen: LiveTankStore.openIds(), ...(LiveTankStore.powered ? {} : { tanksDark: true }), mailboxFlag: MailboxStore.flagUp, interior, atMs: Date.now() };
  }

  /**
   * 지역에 들어갈 때(필드 씬 init) — 홈타운이면 머무는 집을 정하고, 다른 지역이면 내 집으로 되돌린다.
   * 남의 집은 접속 · 주인이 세션에 있음 · 방문 허락 셋이 모두 참일 때만 — 아니면 내 집으로 돌리고 까닭을 돌려준다.
   * 306차 — 허락 = 내가 청해 집주인이 들인 방문(`MultiplayerClient.visitAllowedTo`) · dev 훅 `devAllowVisit`.
   */
  enterRegion(regionId: string, want?: { ownerHomeId?: string; ownerName?: string }): HometownFallback | undefined {
    if (regionId !== HOMETOWN_REGION_ID) { this.resetHometownStay(); return undefined; }
    const r = resolveHometownStay(want, {
      myHomeId: this._homeId,
      connected: MultiplayerClient.isConnected,
      ownerOnline: (h) => MultiplayerClient.isHomeOwnerOnline(h),
      visitAllowed: (h) => this._devVisitAllowed.has(h) || MultiplayerClient.visitAllowedTo(h),   // 306차 — 집주인이 들인 방문
    });
    if (r.stay.ownerHomeId !== this._hometownStay.ownerHomeId) this._visitView = null;   // 306차 — 다른 집이면 받은 집 모습을 버린다
    this._hometownStay = r.stay;
    MultiplayerClient.setHomeScope(this._homeId, r.stay.ownerHomeId);
    return r.fallback;
  }

  /**
   * 남의 홈타운에 서 있는 동안 계속 머물 수 있는가 — 주인이 나가거나 접속이 끊기면 까닭을 돌려준다(필드가 내 집으로 옮긴다).
   * 내 집이면 늘 undefined.
   */
  checkHometownStay(): HometownFallback | undefined {
    if (!this.visitingHometown) return undefined;
    return resolveHometownStay(this._hometownStay, {
      myHomeId: this._homeId,
      connected: MultiplayerClient.isConnected,
      ownerOnline: (h) => MultiplayerClient.isHomeOwnerOnline(h),
      visitAllowed: (h) => this._devVisitAllowed.has(h) || MultiplayerClient.visitAllowedTo(h),   // 306차 — 집주인이 들인 방문
    }).fallback;
  }

  /** 지금 서 있는 홈타운에서 이 행동을 해도 되는가(주인 = 전부 · 방문자 = 보기 · 말 · 거래 · 선물) */
  canInHometown(action: HometownAction): boolean {
    return hometownAllows(action, this._homeId, this._hometownStay.ownerHomeId || this._homeId);
  }

  /** dev 전용 — 남의 집 방문 허락을 흉내 낸다(연결 길 점검). 세이브에 남지 않는다 */
  devAllowVisit(homeId: string, allow = true): void {
    if (allow) this._devVisitAllowed.add(homeId); else this._devVisitAllowed.delete(homeId);
  }

  /**
   * 홈타운 데이터 넷의 주인 — 로컬 세이브의 홈타운은 언제나 이 세이브의 집이다.
   * 적힌 주인이 없거나(구세이브) 다르면 이 집으로 다시 적는다(마당 설치물은 한 개씩 · 넷은 저장할 때 적힌다).
   */
  private claimHometownData(saved: SaveData): void {
    let restamped = 0;
    for (const v of [saved.home?.ownerHomeId, saved.farm?.ownerHomeId, saved.mailbox?.ownerHomeId, saved.liveTanks?.ownerHomeId]) {
      if (claimHometownOwner(v, this._homeId).restamped) restamped++;
    }
    for (const o of this.getWorldObjects(HOMETOWN_MAP_GRAPH.entryMapId).placed) {
      if (!o.placedByPlayer) continue;
      if (claimHometownOwner(o.ownerHomeId, this._homeId).restamped) { o.ownerHomeId = this._homeId; restamped++; }
    }
    if (restamped > 0) this._dirty = true;
  }

  // ─── 맵 오브젝트 월드 상태 (초기 배치 − removed + moved + placed) ───

  /** 맵의 오브젝트 월드 상태 조회 (없으면 빈 상태 생성) */
  getWorldObjects(mapId: string): WorldObjectState {
    if (!this._worldObjects[mapId]) this._worldObjects[mapId] = createEmptyWorldObjectState();
    return this._worldObjects[mapId];
  }

  /** 지정 슬롯(1~3)에서 불러오기. 성공 여부 반환 */
  loadFromSlot(slot: number): boolean {
    const raw = localStorage.getItem(SLOT_KEY(slot));
    if (!raw) return false;
    const parsed = this.parseSaveData(raw);
    if (!parsed) return false;
    LedgerStore.suspend(true);
    try { this.applySaveData(parsed); } finally { LedgerStore.suspend(false); }
    this._bankrupt = false;   // 231차 — 다른 판을 불러왔다
    this._activeSlot = slot;
    this._isInitialized = true;
    // 213차 E — 꺼 둔 사이(실제 시간)에 잤는가. 장부 기록이 다시 켜진 뒤에 한다(잠이 오늘 장을 닫는다)
    const savedAt = parsed.player?.lastSavedAt ? new Date(parsed.player.lastSavedAt).getTime() : 0;
    if (savedAt > 0) this.applyOfflineSleep(Date.now() - savedAt);
    // 234차 — 맡은 물건(얼음 상자 · 어촌계 자전거)이 사라진 세이브 · 목표 구성이 바뀐 구세이브를 바로잡는다
    for (const line of repairQuestItems()) console.log(`[GameState] ${line}`);
    console.log(`[GameState] Loaded from slot ${slot}.`);
    return true;
  }

  /** 슬롯 메타 정보 조회 (메인 메뉴 표시용 — 상태 변경 없음) */
  getSlotMeta(slot: number): SaveSlotMeta {
    try {
      const raw = localStorage.getItem(SLOT_KEY(slot));
      if (!raw) return { exists: false };
      const parsed = JSON.parse(raw) as SaveData;
      if (!isSaveShape(parsed)) return { exists: false };
      return {
        exists: true,
        nickname: parsed.player?.nickname ?? '이름없는꾼',
        level: parsed.player?.level ?? 1,
        coins: parsed.player?.inventory?.coins ?? 0,
        savedAt: parsed.player?.lastSavedAt ? new Date(parsed.player.lastSavedAt) : undefined,
      };
    } catch {
      return { exists: false };
    }
  }

  /** 지정 슬롯에서 새 게임 시작 (기존 데이터 덮어씀) */
  startNewGameInSlot(slot: number): void {
    this.newGame();
    this._bankrupt = false;   // 231차 — 새 판은 저장된다
    this._activeSlot = slot;
    this.saveToSlot(slot);
  }

  /** 저장 슬롯 삭제. 진행 중이던 슬롯이면 활성 슬롯 해제 */
  deleteSlot(slot: number): void {
    localStorage.removeItem(SLOT_KEY(slot));
    if (this._activeSlot === slot) this._activeSlot = null;
    console.log(`[GameState] Slot ${slot} deleted.`);
  }

  /** 세이브 원본 파싱 + Date 복원 */
  private parseSaveData(raw: string): SaveData | null {
    try {
      const parsed = JSON.parse(raw) as SaveData;
      // 하모니 — 구조가 깨진 세이브(`{}` · `[]` · player 없음)는 잘린 JSON과 같이 취급한다.
      //  통과시키면 슬롯은 멀쩡해 보이는데 이어하기에서 던지고 GameState가 비어 버린다
      if (!isSaveShape(parsed)) return null;

      // Date 복원
      if (parsed.player) {
        parsed.player.createdAt = new Date(parsed.player.createdAt);
        parsed.player.lastSavedAt = new Date(parsed.player.lastSavedAt);
        if (parsed.player.stamina === undefined) parsed.player.stamina = 100;
        if (parsed.player.fatigue === undefined) parsed.player.fatigue = 0;
        if (parsed.player.activeQuickslotIndex === undefined) parsed.player.activeQuickslotIndex = 0;
        if (parsed.player.level === undefined) parsed.player.level = 1;
        if (parsed.player.experience === undefined) parsed.player.experience = 0;
      }
      if (parsed.deployedTraps) {
        for (const trap of parsed.deployedTraps) {
          trap.deployedAt = new Date(trap.deployedAt);
          trap.nextCheckAt = new Date(trap.nextCheckAt);
          for (const c of trap.catchInside) {
            c.enteredAt = new Date(c.enteredAt);
          }
        }
      }
      // storedAtGameMinute는 숫자이므로 별도 역직렬화 불필요
      if (parsed.licenses) {
        for (const lic of parsed.licenses) {
          lic.acquiredAt = new Date(lic.acquiredAt);
          if (lic.expiresAt) lic.expiresAt = new Date(lic.expiresAt);
        }
      }

      return parsed;
    } catch {
      return null;
    }
  }

  /** 부팅 로드 — 레거시 단일 키(SAVE_KEY) 호환 */
  private load(): SaveData | null {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return this.parseSaveData(raw);
  }

  /** 새 게임 시작 (상태 초기화 — 슬롯 파일은 건드리지 않음) */
  /** 플레이어 외형·복장 (138차) — 바닐라는 나체+언더웨어, 생성 직후 스타터 한 벌 */
  private _character: CharConfig = GameStateManager.defaultCharacter('m');

  static defaultCharacter(sex: CharSex): CharConfig {
    return { look: defaultAppearance(sex), outfit: starterOutfit(sex), age: PLAYER_CANON_AGE };
  }

  /** 288차 — 주인공 나이(살 · 정본 22세 — 캐릭터 만들기에서 정하는 것은 다음 차수) */
  get playerAge(): number { return playerAgeOf(this._character); }

  get character(): CharConfig { return this._character; }

  setCharacter(cfg: CharConfig): void {
    this._character = cfg;
    this.markDirty();
  }

  newGame(): void {
    LedgerStore.suspend(true);   // 211차 — 시작 장비 · 시드 발견은 하루 기록이 아니다
    // 231차 — 새 캐릭터 = 새 멀티 신원(옛 자리·통발·거래를 물려받지 않는다)
    this._mpUserId = MultiplayerClient.newCharacterId();
    this._mpAppliedTrades = [];
    WorldDepletionStore.reset();
    FloraStore.reset();
    KarmaStore.reset();
    MultiplayerClient.useCharacterId(this._mpUserId);
    this._homeId = newHomeId();   // 305차 — 새 캐릭터 = 새 집
    this.resetHometownStay();
    this._character = GameStateManager.defaultCharacter('m');
    this._player = createDefaultPlayer();
    this._deployedTraps = [];
    this._parkedRods = [];
    this._deployedStoves = [];
    this._coolerInventory = createDefaultCoolerInventory();
    this._licenses = [{ type: 'basic_angling', acquiredAt: new Date(), isExpired: false }];
    this._restaurant = null;
    this._condo = null;
    this._visitedSpotIds = new Set();
    this._completedQuestIds = new Set();
    this._skills = createDefaultSkills();
    this._skillRanks = {};
    this._flags = {};
    this._counters = {};
    this._skillProf = {};
    this._profBank = {};
    this._bonusSkillPoints = 0;
    this._upkeepLedger = {};
    this._lastHarborRegionId = 'gangwon_sokcho';
    this._worldObjects = {};
    this._hunger = 100;
    this._hydration = 100;
    this._statuses = [];
    this._foodBuffs = [];   // 404차
    this._drainBuff = null;
    this._dirty = false;
    CoolerStore.resetAll();
    LiveWellStore.resetAll();
    LiveTankStore.resetAll();
    TownNewsStore.resetAll();
    InventoryStore.resetAll();
    InventoryStore.applyStaticBackfill();   // 188차 — 시드 소모품에도 효과 테이블(HP 회복 드링크 hpRestore 등)
    GroundItemStore.resetAll();
    FridgeStore.resetAll();
    FridgeStore.place('freezer', prologueSquid());   // 188차 — 프롤로그: 직판장에 팔아 볼 냉동 오징어
    HomeStore.resetAll();
    MarketStore.resetAll();
    ShopStore.resetAll();
    CraftingStore.resetAll();
    FarmStore.resetAll();
    TitleStore.resetAll();
    TideLoreStore.resetAll();
    DiscoveryStore.resetAll();
    StoryStore.resetAll();
    LedgerStore.resetAll();
    ConsignQueue.resetAll();   // 213차
    MillQueue.resetAll();      // 284차
    ProcessQueue.resetAll();   // 295차
    MailboxStore.resetAll();   // 296차
    RegionalPlotStore.resetAll();   // 300차
    CureQueue.resetAll();      // 285차
    this._awakeMs = 0; this._lastSleepAtMs = 0; this._wakeNote = null;
    this.syncInventoryDiscoveries();
    LedgerStore.suspend(false);
    this._currentSpotId = null;
    this._isInitialized = true;
  }
}

// 342차 — 큰 업데이트 뒤의 옛 저장 기록은 싱글톤을 만들기 전에 비운다(슬롯 메타 · 부팅 로드가 읽기 전)
enforceSaveEpoch();
export const GameState = new GameStateManager();
// 204차 — 타이틀 전설 레벨 문턱용 레벨 조회(TitleStore → GameState 순환 import를 피해 주입한다)
TitleStore.setLevelSource(() => GameState.player.level ?? 1);

// 134차 — 스토리 스토어에 XP·재화·면허·플래그 권한 위임 (순환 import 회피)
StoryStore.bind({
  grantXp: (n) => { GameState.grantXp(n); },
  addCoins: (n) => { GameState.addCoins(n, false, 'quest'); },
  acquireLicense: (t) => GameState.acquireLicense(t as never),
  heldLicenses: () => GameState.licenses.filter((l) => !l.isExpired).map((l) => l.type as string),
  level: () => GameState.player.level ?? 1,
  currentRegion: () => GameState.currentRegionId,   // 287차 — 받는 순간 지역 도착 목표
  coins: () => GameState.player.inventory.coins,
  setFlag: (k, v) => GameState.setFlag(k, v),
  markQuestDone: (id) => GameState.completeQuest(id),
  markDirty: () => GameState.markDirty(),
  spendLabor: (h, w, f) => GameState.spendLabor(h, w, f),
  fatigue: () => GameState.vitals.fatigue,
  // 140차 — 선택지 결과 보상
  hasFlag: (k) => GameState.getFlag(k),
  // 297차 — 선물 우호도 배율(칭호 「산타」 · 「박애주의자」 — 297(2) 이름)
  giftMult: () => TitleStore.modifiers().giftMult,
  giveItem: (id, qty, bound) => {
    const e = buildItemWikiCatalog().find((w) => w.id === id);
    if (!e) { console.warn(`[Story] 보상 아이템 카탈로그 없음: ${id}`); return false; }
    return InventoryStore.addItem(bound ? { ...e.tpl, bound: true } : e.tpl, qty);
  },
  itemName: (id) => buildItemWikiCatalog().find((w) => w.id === id)?.name ?? id,
  month: () => Number(kstParts().mo),
  addSkillPoints: (n) => GameState.addBonusSkillPoints(n),
  grantProfXp: (t, xp) => GameState.grantProfXp(t, xp),
  grantProfLevelUp: (id) => GameState.grantProfLevelUp(id),
  // 233차 — 개인 전용 퀘스트 아이템(귀속 · 남에게 안 보이고 못 넘긴다)
  giveQuestItem: (id) => {
    const d = getQuestItem(id);
    if (!d) return false;
    return InventoryStore.addItem({
      id: d.id, name: d.nameKo, icon: '', iconTexture: d.icon, category: 'quest', subCategory: '이야기 물건',
      basePrice: 0, equippable: false, bound: true,
    }, 1);
  },
  takeQuestItems: (id, qty) => {
    const held = InventoryStore.countOf(id);   // 282차 — 개체 아이템이면 개체 수를 센다
    if (held > 0) InventoryStore.removeQty(id, Math.min(held, qty));
    // 234차 — 바닥에 놓아 둔 것도 거둔다(끝난 퀘스트의 물건이 쓸모없이 남지 않게)
    for (const g of [...GroundItemStore.all]) if (g.tpl.id === id) GroundItemStore.take(g.uid);
  },
  // 234차 — 모으기 목표 진행 = 가방 보유 수 · 보상을 주기 전에 가방 자리 확인
  countItem: (id) => InventoryStore.countOf(id),   // 282차 — 장비 · 루어 개체는 번호가 달라도 같은 물건으로 센다
  roomFor: (items) => {
    const cat = buildItemWikiCatalog();
    const parts = items.flatMap((it) => {
      const tpl = cat.find((w) => w.id === it.id)?.tpl;
      return tpl ? [{ tpl, qty: it.qty }] : [];
    });
    const lack = InventoryStore.slotShortfall(parts);
    const lines = Object.entries(lack).map(([c, n]) => `${CATEGORY_LABEL[c as InvCategory]} 칸 ${n}개`);
    return lines.length ? lines.join(' · ') : null;
  },
  // 237차 — N19-7 겨울 선물(콩나물 시루)은 가방이 아니라 집 「넣어 둔 가구」로 간다
  hasFurniture: (kind) => HomeStore.placed.concat(HomeStore.stored).some((f) => f.kind === kind),
  giveFurniture: (kind) => { HomeStore.addStored(kind as FurnKind); GameState.markDirty(); return true; },
});

// 234차 — 멀티 설치물 대조: 세이브에 든 내 설치물(통발 · 화구 · 거치대)을 서버로 보낼 목록.
//   접속(재접속)할 때마다 서버의 내 몫을 이 목록과 똑같이 맞춘다(유령 지우기 · 빠진 것 다시 올리기).
//   집 가스레인지는 세계 설치물이 아니다.
MultiplayerClient.setPlacedProvider(() => [
  ...GameState.deployedTraps.map((t) => ({
    instanceId: t.instanceId, mapKey: t.mapId ?? t.spotId, tileX: t.tileX, tileY: t.tileY,
    trapSpecId: t.trapSpecId, deployedAtMs: new Date(t.deployedAt).getTime(),
  })),
  ...GameState.deployedStoves.filter((st) => st.instanceId !== 'home_stove' && st.mapId !== 'home').map((st) => ({
    instanceId: st.instanceId, mapKey: st.mapId, tileX: st.tileX, tileY: st.tileY,
    trapSpecId: st.heatSourceId, deployedAtMs: st.placedAtMs, kind: 'stove' as const,
  })),
  ...GameState.parkedRods.map((p) => ({
    instanceId: p.id, mapKey: p.mapKey,
    // 구세이브(칸 기록 없음)는 심리스 칸(32px)으로 어림한다 — 남의 화면에 보일 자리일 뿐이다
    tileX: p.tileX ?? Math.floor(p.x / 32), tileY: p.tileY ?? Math.floor(p.y / 32),
    trapSpecId: 'rod_holder', deployedAtMs: p.parkedAtMs, kind: 'rod_holder' as const,
  })),
]);

// 193차 — 채비 「한 바늘에 두 미끼」 스킬 게이트 (InventoryStore가 GameState를 import하면 순환이라 주입)
InventoryStore.doubleBaitAllowed = () => GameState.skillBonus('double_bait') > 0;
// 222차 — 「보관 요령」(신선도 단계 유지 시간) · 같은 이유로 주입
setFreshnessMult(() => GameState.skillMult('freshness_time'));
CoolerStore.freshnessMult = () => GameState.skillMult('freshness_time');
LiveWellStore.currentRegion = () => GameState.currentRegionId;   // 410
CoolerStore.chumAmountMult = () => GameState.skillMult('chum_amount');   // 222차 「밑밥 블렌딩」
// 222차 — 「단골 가게」(상점 재고) · 「물량 조절」(시세 하락폭)
ShopStore.stockMult = () => GameState.skillMult('shop_stock');
MarketStore.saturationMult = () => GameState.skillMult('market_saturation');
setAuctionBidMult(() => GameState.skillMult('auction_bonus'));   // 222차 「경매 배짱」

// dev 검증용 전역 노출 — 하네스의 `import('/src/…')` 모듈은 게임 인스턴스와 다를 수
// 있으므로(InventoryStore `__INV`와 동일한 함정) 실싱글턴을 노출한다. (프로덕션 미노출)
if (import.meta.env.DEV) {
  (globalThis as unknown as { __GS?: unknown }).__GS = GameState;
}
