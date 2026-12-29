/**
 * @file index.ts
 * @description @tra/core 패키지 공개 API
 *
 * 이 파일에서 export하는 것만 외부 패키지에서 사용 가능합니다.
 */

// Types
export type { PlayerState, PlayerStatus, FacingDirection, CaughtFishRecord, Inventory, RemotePlayerSnapshot } from './types/Player.js';
export type { TackleSetup, RodSpec, ReelSpec, LineSpec, LineForm, FloatSpec, HookSpec, BaitItem, RigType, RodType, ReelType, BaitCategory } from './types/Gear.js';
export type { TideInfo, WeatherData, WaterTemperatureData, FishingEnvironment, FishingSpotInfo, SpotType, WeatherCondition } from './types/Environment.js';
export type { FishingPhase, BitePattern, SetHookResult, FightingState, FishingSessionResult, CastingResult, FishingPoint } from './types/Fishing.js';
export type {
  ShoreCreatureCategory,
  ShoreHuntingGear,
  ShoreHuntingPhase,
  ShoreHarvestItem,
  ShoreHuntingResult,
  TrapType,
  TrapSpec,
  DeployedTrap,
  TrapCatchItem,
  TrapHarvestResult,
  CoolerSpec,
  CoolerInventory,
  CoolerSlotItem,
  FishProcessingStep,
  ProcessingLocation,
  CookingRecipe,
  RecipeIngredient,
  CookingPhase,
  RestaurantTier,
  RestaurantState,
  DiningCustomer,
  FloatingCondoState,
  CondoReservation,
  CondoAmenity,
  TrapBycatch
} from './types/Activities.js';
export type {
  LicenseType,
  LicenseDef,
  LicenseCategory,
  UnlockRequirement,
  UnlockableFeature,
  PlayerLicenses,
  HeldLicense
} from './types/License.js';
export type {
  QuestObjectiveType,
  QuestObjective,
  QuestReward,
  QuestCategory,
  Quest,
  PlayerQuestProgress
} from './types/Quest.js';
export type {
  WholesalePriceInfo,
  AuctionMappingDef,
  MartRetailMappingDef,
  AuctionCategory,
  AuctionTimeWindow,
  AuctionScheduleRule,
  AuctionLotStatus,
  AuctionLot,
  AuctionSession,
  AuctionBidResult,
  ConsignmentLot,
  ConsignmentPhase,
  ConsignmentSession,
  ConsignmentEvent,
  ConsignmentLotResult,
  ConsignmentSettlement,
} from './types/Economy.js';
export { SEAFOOD_AUCTION_MAPPING, MART_RETAIL_DATABASE, DEFAULT_AUCTION_SCHEDULE, FISH_PIECE_FLOOR_KRW, fishPieceFloorKrw, PRICE_SPECIES_ALIAS, auctionMappingOf } from './types/Economy.js';
export type {
  ItemConditionState,
  ItemUsePurpose,
  ItemSourceVendor,
  ItemConversionRule,
  ConditionDecayRule,
  UniversalItem,
  InventoryItemInstance,
} from './types/Item.js';
export { evaluateItemCondition, getCurrentGameMinute } from './types/Item.js';
export type { DiscoveryKind, DiscoverySource, DiscoveryEntry } from './types/Discovery.js';
export { DISCOVERY_SOURCE_LABEL, discoveryKey } from './types/Discovery.js';

// DB Schema
export { FISH_DATABASE, getFishById, getFishBySpotType, getFishByMonth } from './db-schema/FishDatabase.js';
export type { FishSpecies, FishRarity } from './db-schema/FishDatabase.js';
export { ROD_DATABASE, REEL_DATABASE, LINE_DATABASE, FLOAT_DATABASE, HOOK_DATABASE, getRodById, getReelById, getLineById, getFloatById } from './db-schema/GearSpecs.js';
export { SPOT_DATABASE, getSpotById, getSpotsByRegion, getSpotsByType } from './db-schema/SpotDatabase.js';
export { BAIT_DATABASE, getBaitById, getForagableBaits } from './db-schema/BaitDatabase.js';
export type { WeightSinkerKind, WeightSinkerSpec } from './db-schema/SinkerDatabase.js';
export {
  WEIGHT_SINKER_DB, SINKER_KIND_LABEL, SINKER_KIND_BRAND, SINKER_PACK_QTY,
  SINKER_BASE_DRAG_CD, SINKER_BUNDLE_DRAG_CD, SINKER_HOLE_FEEDBACK_MULT,
  sinkerWeightByHo, getWeightSinkerSpec,
} from './db-schema/SinkerDatabase.js';
export { SHORE_CREATURE_DATABASE, getCreatureById, FORAGE_SPECIES_ALIAS, forageItemSpeciesId, forageCreatureOf, getCreaturesByCategory, getCreaturesBySpotType, getActiveCreaturesByMonth } from './db-schema/ShoreCreatureDatabase.js';
export type { ShoreCreature, ShoreCreatureSize } from './db-schema/ShoreCreatureDatabase.js';
export { TRAP_DATABASE, getTrapById, getTrapsByType } from './db-schema/TrapDatabase.js';
export { RECIPE_DATABASE, getRecipeById, getRecipesByLocation, getRecipesByIngredient } from './db-schema/RecipeDatabase.js';
// 제작 도면 (P7 — 요리와 분리된 별도 DB)
export type { CraftStation, CraftGroup, CraftMaterial, CraftBlueprint, CraftLearn } from './db-schema/CraftingDatabase.js';
// ── 제작 판정 규칙 — 222차(시간 · 품질 · 취소 · 분야 숙련 · 손재주) ──
export type { CraftQuality, CraftHandState, CraftModifiers, DexterityInput, CraftScrapLine } from './simulation/CraftRules.js';
export {
  CRAFT_QUALITY_LABEL, CRAFT_MASTERY_XP, CRAFT_MASTERY_MAX, craftMasteryLevel, craftMasteryNextXp,
  craftModifiers, craftSuccessFinal, craftUnitMs, craftLossChance, rollCraftQuality, craftCancelRefund,
  craftMasteryGain, dexterityScore, craftLevelBonus, craftScrapReturn, craftScrapLearnChance,
} from './simulation/CraftRules.js';
export {
  CRAFT_BLUEPRINTS, CRAFT_GROUP_LABEL, CRAFT_GROUP_ORDER, CRAFT_STATION_LABEL, CRAFT_DEFAULT_TIME_SEC,
  blueprintsFor, getBlueprint, craftSuccessRate, materialSaveChance,
  blueprintPaperId, blueprintsByOutput, CRAFT_SCRAP_GROUPS,
} from './db-schema/CraftingDatabase.js';
export { ANGLER_APP_REGIONS, TIDAL_CHARACTERISTICS, getRegionByCode, getRegionsByProvince, getRegionsByTidalCharacteristic, getAnglerAppRegions } from './db-schema/AnglerAppSpots.js';
export type { AnglerAppRegion } from './db-schema/AnglerAppSpots.js';
export { LICENSE_DATABASE, LICENSE_CATEGORY_LABEL, LICENSE_CATEGORY_ORDER, getLicenseByType, checkUnlockRequirements } from './types/License.js'; // Note: Defined directly inside types/License.ts
// 자격 이야기 경로 (170차) — 면허사무소 경로는 그대로 두고 퀘스트로 수수료·실적 요건만 면제한다
export type { LicenseStoryRoute, LicenseIssueTerms } from './db-schema/LicenseStoryRoutes.js';
export { LICENSE_STORY_ROUTES, licenseStoryRoute, applyLicenseWaiver, validateLicenseStoryRoutes } from './db-schema/LicenseStoryRoutes.js';
export { QUEST_DATABASE, getQuestById, getQuestsByCategory, getAvailableQuests } from './db-schema/QuestDatabase.js';
export { FISH_BEHAVIOR_DB, getBehaviorProfile, interpolateTempActivity, isClosedSeason } from './db-schema/FishBehaviorDatabase.js';
export type { FishBehaviorProfile, TempActivityPoint } from './db-schema/FishBehaviorDatabase.js';
export {
  UNIVERSAL_ITEM_DATABASE,
  getUniversalItemById,
  getItemsByVendor,
  getBaitableItems,
  getCookingItems,
} from './db-schema/UniversalItemDatabase.js';

// Simulation
export { calculateTideInfo, evaluateFishingTide } from './simulation/TideCalculator.js';
// 204차 — 물때 흐름 8단계(초·중·끝 들물/날물 · 물돌이)
export type { TideFlowPhase, TideFlowDirection, TideFlowState, TideFlowProfile } from './types/TideFlow.js';
export {
  TIDE_FLOW_PROFILE, TIDE_FLOW_LABEL_KO, TIDE_FLOW_LABEL_EN, TIDE_FLOW_NOTE_KO, TIDE_FLOW_NOTE_EN, TIDE_FLOW_TIP_KO, TIDE_SLACK_HALF_MIN,
  tideFlowStateAt, nextTideFlowPhase, tideFlowBiteMult, tideFlowCurrentMult, tideFlowSizeBias,
  isFloodPhase, isEbbPhase, isSlackPhase,
} from './simulation/TideFlowPhase.js';
// 205차 — 어종 × 물때 · 장르 조건 · 해루질/통발 (TIDE_PHASE_STRATEGY_SPEC P1~P3)
export type { TidePhaseRow, TidePhasePrefGroup, TideLureGroup, SurfSinkerTideResult } from './types/TideFlow.js';
export {
  TIDE_PHASE_PREF_GROUPS, TIDE_PREF_PHASE_ORDER, tidePhasePrefGroupOf, rawTidePhasePref, rawTidePhaseSize, isFavoredTidePhase,
} from './db-schema/TidePhasePreference.js';
export {
  tideRegionK, tideRegionFlowK, tideSpringK, tideFlow01, tideWaterLevel01,
  speciesTidePhaseMult, speciesTidePhaseBest, speciesTideSizeBias, regionalSizeBias,
  chumBankDeposit, chumBankRelease, chumBandSigmaMult, surfSinkerTide, tideLureGroupOf, lureKindTideMult,
  holeWaterLevelMult, forageTideMult, forageTideWindow, forageFloodWarning, averageTideFlow01, trapTideMult, tidePhaseKindKo,
} from './simulation/TidePhaseStrategy.js';
export { calculateBiteChance, pickFishByWeight, generateFishSize } from './simulation/FishBiteEngine.js';
export type { BiteCalculationResult, BiteFactors } from './simulation/FishBiteEngine.js';
export { getLineTensionRatio, getEffectiveDragKg, getTensionDangerLevel, getRetrieveSpeedMps, adjustDrag, simulateFightTick, canReel, getRecommendedDragKg, castLineOut } from './simulation/LinePhysics.js';
export type { LineState } from './simulation/LinePhysics.js';

// 회 뜨기(활어 손질~삼면뜨기~박피) 미니게임 — 방향 상태 머신 + 컷 판정 + 수율 산출
export type {
  OrientationState, ButcheryTool, CutPoint, CutSpec, ButcheryProfile,
  ButcheryPrimitive, ButcheryStage, CutEvalResult, SashimiGrade, ButcheryResult,
  FilletShape, KnifeSpec, FilletYieldInput, FilletYieldResult, ButcheryFamily,
  ButcheryByproducts,
  BoardRotation, ButcheryGuideProfile, ButcheryProductId, ButcheryProgress, ButcheryYieldPopup, ButcheryStackable,
  PrimitiveInputKind, ButcheryGuideOverride, ButcheryGuideOverrideTable, EelGuideSet,
  LoinPart, LoinSide, LoinSideLines, LoinSideGeometry,   // 317차 — 4덩어리 해체
  KamaGeometry, KamaSideGeometry,   // 333차 — 가마살 기하
} from './types/Butchery.js';
export { ORIENTATION_LABEL, ROTATION_LABEL, canStack, primitiveInput } from './types/Butchery.js';
// 두족류 손질 (CEPHALOPOD_BUTCHERY_SPEC v3.1) — 뷰 유니온 2종 + 프로필 4종 + 가이드 좌표
export type {
  CephOrientation, OctopusOrientation, ButcheryOrientation, FlipKind,
  CephalopodKind, CephalopodProfile, CephByproductId, CephByproductDef,
} from './types/Butchery.js';
export { CEPH_ORIENTATION_LABEL, orientationLabel } from './types/Butchery.js';
export {
  BIGFIN_REEF_SQUID, SWORDTIP_SQUID, GOLDEN_CUTTLEFISH, COMMON_OCTOPUS,
  getCephalopodProfile, isCephalopodButcherable, CEPH_BYPRODUCTS, cephByproductIcon,
} from './db-schema/CephalopodProfiles.js';
export {
  CEPH_SLIT_PATH, CEPH_SHIME_1, CEPH_SHIME_2, CEPH_SKIN_GRIP, CEPH_PEEL_PATH,
  CEPH_PEEL_STEP_SWEEPS,
  CEPH_PEEL_FINISH_SWEEP, CEPH_FINSKIN_PATHS, CEPH_FIN_PATHS,
  CEPH_VISCERA_PATH, CEPH_VISCERA_PATH_2, CEPH_HEAD_SPLIT_PATHS, CEPH_GILL_SWEEP,
  CEPH_SKIN_LIFT_PATH, CEPH_SKIN_LIFT_TAP,
  CEPH_INNER_SKIN_PATH, CEPH_TOWEL_GRIP, CEPH_BONE_OUTLINE, CEPH_BONE_LIFT_PATH,
  CEPH_BEAK_CENTER, CEPH_BEAK_PATH,
  OCTO_INVERT_PATH, OCTO_VISCERA_GRIP, OCTO_VISCERA_PATH, OCTO_BEAK_CENTER,
  OCTO_BEAK_PATH, OCTO_SALT_REGION, OCTO_SCRUB_REGION,
} from './db-schema/CephalopodGuides.js';
// 삼면뜨기 픽셀 가이드 — 선행 9컷 + 본편 38컷 시트 바인딩 (SASHIMI_PIXEL_GUIDE_SPEC)
export type { ButcheryGuideCut, ButcheryByproductRow } from './db-schema/ButcheryGuideCuts.js';
export {
  SASHIMI_GUIDE_SHEET, SASHIMI_GUIDE_CUTS, LIVE_STAGE_GUIDE, GUIDE_CUT_DONE_KEY,
  SASHIMI_GUIDE_GROUP, SEABREAM_GUIDE_PROFILE, BUTCHERY_BYPRODUCT_TABLE,
  guideCutKey, guideCutByKey, guideCutGridIndex, guideCutFrameRect, allGuideCutKeys,
  getGuideCuts, resolveLiveGuideCut,
} from './db-schema/ButcheryGuideCuts.js';
export {
  BUTCHERY_PROFILES, DEFAULT_BUTCHERY_PROFILE, getButcheryProfile,
  getButcheryFamily, BUTCHERY_FAMILY_NOTICE, BUTCHERY_IMPLEMENTED_SPECIES, canButcherSpecies,
  BUTCHERY_WIRED_SPECIES, BUTCHERY_ART_PENDING_SPECIES,
  butcheryArtFamily, BUTCHERY_NATIVE_ART_SPECIES,   // 313 — 도마 어종군 단일 출처
  LOIN_BREAKDOWN_MIN_CM, isLoinBreakdown, butcheryProfileFor, LOIN_KAMA_SPECIES, yieldsKama,   // 317 — 대방어급 · 참다랑어 = 4덩어리 해체
} from './db-schema/ButcheryProfiles.js';
export type { ButcheryArtFamily } from './db-schema/ButcheryProfiles.js';
export { KNIFE_SPECS, getBestKnife, isKnifeItem } from './db-schema/KnifeDatabase.js';
export {
  SASHIMI_MODES, SASHIMI_SIZE_BOUNDS, sashimiSizeTier, sashimiGradeFromQuality, buildSashimiCutPaths,
  SASHIMI_PLATE_SPECS, MIXED_SASHIMI_PRICING, SINGLE_SASHIMI_PRICING, singleSashimiPlatePrice,
  ENGAWA_CUTS, ENGAWA_PIECES, SASHIMI_CUT_OVERRIDES,
} from './db-schema/SashimiSlicing.js';
export type { SashimiMode, SashimiModeSpec, SashimiSizeTier } from './db-schema/SashimiSlicing.js';
export type { SashimiGradeInput } from './simulation/ButcheryProcess.js';
export {
  ButcheryProcess, evaluateCut, computeSashimiGrade, buildButcheryStages, computeFilletYield,
  remapGuidePoint,   // 313 — 어종 그림 자리로 유도선 옮기기
} from './simulation/ButcheryProcess.js';
export type { ButcheryStageOptions, GuideNormRect, GuideFrameRemap, FilletGuideView, GuideColumnProfile } from './simulation/ButcheryProcess.js';
export { applyGuideOverrides, isBodyGuideStage, butcheryGuideFamilyKey } from './simulation/ButcheryProcess.js';   // 315차 — F9 [확정]
export { filletGuideView, stageGuideRemap, invertGuideRemap } from './simulation/ButcheryProcess.js';   // 316차 — 어종 필렛 그림 자리로 유도선 옮기기
export { splitPinStrokes, butcheryGuideTwin, PIN_STROKE_SPREAD } from './simulation/ButcheryProcess.js';   // 328차 — 지아이뼈 위 · 아래 두 칼 · 같은 그림 어종 쌍
export { BUTCHERY_GUIDE_OVERRIDES } from './db-schema/ButcheryGuideOverrides.js';
export { buildEelStages, isEelButcherySpecies } from './db-schema/EelStages.js';   // 315차 — 장어류 손질
export { EEL_GUIDE } from './db-schema/EelGuideGeometry.js';
export { EEL_SECTIONS } from './db-schema/ButcherySections.js';
// 317차 — 4덩어리 해체(참다랑어 · 대방어급)
export {
  LOIN_FRONT_STAGE_IDS, LOIN_BLOCKS, LOIN_MASS_SHARE, LOIN_TRIM_SHARE, LOIN_SAKU_TARGET_G,
  buildLoinTailStages, defaultLoinSideGeometry, mirrorLoinLines, loinBlockIndex, loinBlockEdges, loinBlockPoint,
  loinBlockLines, loinSakuCuts, loinSakuPieces, loinSakuUnits, loinValueShare, isLoinStageId, loinTrimBlockOf,
} from './db-schema/LoinStages.js';
export type { LoinBlockDef, LoinBlockEdges, LoinStageOptions } from './db-schema/LoinStages.js';
export { LOIN_SECTIONS, LOIN_SECTIONS_NO_KAMA, loinBlockOfTask } from './db-schema/ButcherySections.js';
// 333 — 가마살 공정(가마살 떼기 · 도려내기 — 기하 · 단계)
export {
  BUTCHER_BOARD_ASPECT, KAMA_VIEW_SCALE_DEFAULT, KAMA_BLOCK_SLOTS, KAMA_MEAT_SHARE, KAMA_THREE_PIECE_MIN_G, KAMA_PIECE_TARGET_G, KAMA_PIECE_MAX, KAMA_MEAT_UNITS_MAX, kamaMeatUnits,
  pathXAtY, pectoralLineOf, kamaHeadLine, kamaSideGeometry, kamaGeometry, kamaBlockPoint, kamaCarveView,
  buildKamaCutStages, buildKamaTrimStages, isKamaStageId, kamaTrimSideOf, kamaPieceCount,
  pickKamaViewScale,
} from './db-schema/KamaStages.js';
// 자유 손질 섹션/작업 정의 (달성도 기반 — 2026-07-30 자유 손질 개편)
export type { ButcheryTaskDef, ButcherySectionDef, ButcherySectionYield } from './db-schema/ButcherySections.js';
export {
  WHOLE_FISH_SECTIONS, FLAT_FISH_SECTIONS, SQUID_SECTIONS, SMALL_FISH_SECTIONS,
  sectionsForBodyShape, sectionsForCephalopod, sectionsForSpecies, findTaskOfStage,
  resolveButcherySections,   // 304차 — 공정에 있는 단계로 줄인 트리
} from './db-schema/ButcherySections.js';
// 두족류 스테이지 트리 (87차 — 무늬오징어 1종)
export { buildCephalopodStages, isCephalopodTreeReady } from './db-schema/CephalopodStages.js';

// 파이트 피로 4페이즈 (어종·사이즈별 스태미나 풀 + 회복/서지 — thrust 게이팅)
export type { FatiguePhase, FatigueInput, FatigueTick, SecondWindPlan } from './simulation/FishFatigueModel.js';
export {
  FishFatigueModel, staminaMaxFor, STAMINA_BASE, DEFAULT_STAMINA_BASE, FATIGUE_PHASE_LABEL,
  fightEscapeScale,   // 324차 — 탈출 확률의 체급 배수
  fightSubdueBonusCap,   // 324차 — 대응만으로 채울 수 있는 제압도 상한
  secondWindCount, rollSecondWind,   // 324차 — 되살아남(제압 뒤 다시 힘을 쓴다)
} from './simulation/FishFatigueModel.js';

// 파이트 모드 2D 횡 러닝 (측면하중 + heading/displacement — LinePhysics 1D 재사용 확장)
export type { Vec2, MovementProfile, FightState2D, FightInput2D, FightTick2DResult } from './simulation/FightPhysics2D.js';
export {
  simulateFightTick2D, computeFishThrustKg, pickRunHeading,
  MOVEMENT_PROFILES, DEFAULT_MOVEMENT_PROFILE, getMovementProfile,
  TIER_POWER_MUL, TIER_STAMINA_MUL, LOW_STAMINA_ROLL,
} from './simulation/FightPhysics2D.js';
export { calculateCast } from './simulation/CastingModel.js';
export type { CastInput, CastResult } from './simulation/CastingModel.js';
export { evaluateFishingSafety, isGoldenHour, isNighttime, buildFishingEnvironment, getWindDirectionLabel } from './simulation/WeatherModel.js';
export { canPerformNightHunting, getHuntableCreatures, attemptHunt, simulateNightHuntingSession } from './simulation/NightHuntingEngine.js';
export type { NightHuntingContext } from './simulation/NightHuntingEngine.js';
export type { TrapIndividual } from './simulation/TrapSystem.js';
export {
  TRAP_ROPE_M, trapMassKg, trapThrowPlan, trapRockShare, trapBottomAt, TrapHaul, trapReleaseReason, trapSortMistakes,
} from './rules/TrapHandling.js';
export type { TrapThrowPlan, TrapHaulPhase, TrapHaulInit, TrapStroke, TrapReleaseReason } from './rules/TrapHandling.js';
export { trapCatchKind, crabPinchChance, octopusEscapeSec, trapEscapeSec, hagfishKnot, potShakeGain, potShakeMode, POT_SHAKE_FACTOR, trapWeightHint, trapClingHold, slipperyGrabChance } from './rules/TrapHandling.js';
export type { PotShakeTrap } from './rules/TrapHandling.js';   // 408(2) · 409
export { blindSideStain } from './rules/BlindSideStain.js';   // 410(5) 넙치류 배의 얼룩
// 410 살림통 · 살림망
export {
  LIVE_WELLS, liveKindOf, liveShapeOf, liveTraitsOf, oxygenSaturation, createLiveWell, liveLoadKg, liveCount, liveWellBlock, addLiveBody, fillLiveWell, emptyLiveWell,
  stepLiveWell, liveOxygenNeed, liveAirMinutes, vigorOnCatch, liveLandCondition, scuffSellMult, hungDepthShare, sunShare,
} from './simulation/LiveWell.js';
export type { LiveTie, LiveWellKind, LiveWellSpec, LiveDeathCause, LiveTraits, LiveBody, LiveWellState, LiveWellEnv, LiveWellEvent } from './simulation/LiveWell.js';
export type { TrapCatchKind, TrapWeightHint } from './rules/TrapHandling.js';
export { TRAP_SINKERS, trapSinkerOf, trapSinkerByItem, trapNeedsSinker, trapHoldSpeed, waveBottomSpeed, trapDriftShare, trapDriftRisk } from './rules/TrapSinker.js';   // 409(13) 통발 추
export type { TrapSinkerId, TrapSinkerSpec, TrapDriftInput } from './rules/TrapSinker.js';
export { harvestTrap, rollTrapIndividuals, hideoutVisitors, rollHideoutVisitors, calculateTrapLossRisk, rollTrapLoss, validateTrapDeployment, getNextOptimalHarvestTime, creatureSeaWeight } from './simulation/TrapSystem.js';

// 인-맵 채집(해루질) · 어장 폴리곤 · 강원 조례 (121차)
export type {
  ForageTool, ForageAccess, ForageSpotKind, ForageCandidate, ForageSpot, ForageBehavior, ForageGameKind,
  FishFarmKind, FishFarm, RegionFishFarms,
} from './types/Foraging.js';
export {
  isProtectedFarmKind, FISH_FARM_KIND_LABEL, pointInRing, farmAt,
  GANGWON_FORAGE_ORDINANCE, FORAGE_CATCH_SELLABLE, isGiantOctopusSpawnProtected,
} from './types/Foraging.js';
export type { ForageEnvContext, ForageSafety, RollForageOpts, ForageOutcome, ForageResult, EnforcementResult, ForageMods } from './simulation/ForagingEngine.js';

// 스킬 트리 (122차) — 카테고리·노드·포인트·효과 배율
export type {
  SkillCategoryId, SkillEffectKey, SkillEffect, SkillDef, SkillCategoryDef, SkillRanks,
  SkillUnlockCond, SkillUnlockCtx,
} from './types/Skills.js';
export {
  SKILL_POINTS_PER_LEVEL, skillPointsForLevel,
  // 130차 — 면허 보너스 포인트 (등식 우변 둘째 항)
  SKILL_POINTS_PER_LICENSE, SKILL_BONUS_EXCLUDED_LICENSES, skillPointsFromLicenses, SKILL_STARTER_BONUS_PT,
} from './types/Skills.js';
export {
  SKILL_CATEGORIES, SKILL_DATABASE, SKILL_TREE_TOTAL_PT, getSkillById, skillsOfCategory, skillPointsSpent, skillPrereqsMet, isSkillPending, skillPendingViolations, skillMult, skillBonus,
  // 130차 — 해금 조건 (d) · 시너지 히든 (e) · 티어 제약
  SKILL_LICENSE_BONUS_TOTAL_PT, SKILL_TIER_MAX_NODES,
  categoryRanks, categoryMaxRanks, skillUnlockMet, skillUnlockCondMet, skillUnlockMissing,
  describeUnlockCond, newlyUnlockedHiddenSkills,
} from './db-schema/SkillDatabase.js';
// 140차 — 숙련도
export type { ProfActionKey, SkillProficiencyDef, SkillProficiency } from './types/Skills.js';
export { PROF_LEVEL_XP, PROF_MAX_LEVEL, PROF_EFFECT_SCALE, profLevel, profScale, profNextXp, profLevelStartXp } from './types/Skills.js';
export type { ProfGain } from './db-schema/SkillDatabase.js';
export { proficiencySkills, skillEffectScale, profGain } from './db-schema/SkillDatabase.js';
export type { XpActivity } from './types/Progression.js';
export {
  MAX_LEVEL, xpToNext, cumulativeXp, rarityBaseXp, catchXp, activityXp, GRADE_XP_MULT,
} from './types/Progression.js';
// 생존 지표·상태이상 (125차 — SPEC §4·§5)
export type { VitalsState, VitalsActivity, VitalsAction, VitalsEnv, VitalsTickResult } from './types/Vitals.js';
export {
  createVitals, tickVitals, applyVitalsAction, applyIntake, applySleep, setVitalsCaps,
  isVitalsLow, vitalsSpeedMult, vitalsFatigueMult,
  normalizeVitals, BASE_HUNGER_MAX, BASE_HYDRATION_MAX,
} from './types/Vitals.js';
export type {
  CastWeatherInput, CastWeatherEffect, Vec2 as CastVec2,
} from './simulation/CastWeather.js';
export {
  computeCastWeather, castScatterRadius, applyCastScatter,
  windUnitFromBearing, rainIntensityOf, castWeatherLabelKo, castWeatherLabelEn,
} from './simulation/CastWeather.js';
export type {
  StatusEffectId, StatusCure, StatusEffectDef, StatusBadge, ActiveStatus, StatusModifiers, StatusTickResult,
  ChillExposure,
} from './types/StatusEffects.js';
export {
  STATUS_EFFECTS, getStatusEffect, aggregateStatus, tickStatuses, addStatus, cureStatus,
  STATUS_CURE_LABEL, statusRemainMs, chillRatePerHour, spawnedStatusOf,
} from './types/StatusEffects.js';
export {
  mulberry32, forageSeed, forageSafety, creatureSpotKinds, creatureTools, FORAGE_TOOL_LABEL,
  pickForageTool, forageHoldMs, rollForageSpots, attemptForage, isOrdinanceViolation,
  rollEnforcement, enforcementFineWon, enforcementRepeatMult, trapSeasonViolations,
  forageBehaviorOf, forageGameKindOf, isWildGreen, WILD_GREEN_GAME_LABEL, isEastSeaRegion, rollForageHarvest, forageInjuryRoll, shallowWaterDepthM,
  rollForageSizeCm, forageWeightG, forageImageSizeScale, FORAGE_BAIT_KEY, forageBaitKeyOf, rodFishingClosure,   // 288차 — 종별 크기 · 무게 · 그림 배율
  isCrabCreature, BERRIED_MONTHS, BERRIED_CHANCE,
} from './simulation/ForagingEngine.js';
export type { ForageInjury, ForageHarvest } from './simulation/ForagingEngine.js';
// 224차 — 채집 손놀림 놀이(덮치기 · 줍기 · 떼기 · 파기 · 당기기)
export { createForageGame, stepForageGame, forageLossLineKo, FORAGE_GAME } from './simulation/ForageMinigame.js';
// 389차 — 어촌계 공동작업 손놀림 놀이(양망 보조 · 걸린 것 떼기 · 미역 고르기)
export {
  COOP_GAME, COOP_STAGES, createCoopStage, stepCoopStage, coopStageScore, coopGrade, coopWageMult, haulLean, seaweedCrate,
} from './simulation/CoopWorkGame.js';
export type {
  CoopStageKind, CoopGrade, CoopInput, CoopStageState, HaulState, HaulVerdict, PickState, PickItem, PickKind,
  SortState, SeaweedPiece, SeaweedTone, SeaweedJunk,
} from './simulation/CoopWorkGame.js';
export {
  COOP_PRE_FIRST, COOP_PRE_DAILY, COOP_GO, COOP_WEAK_LINE, COOP_AFTER, COOP_SHOUT, coopWeakness, coopAfterLines, coopPreLines,
} from './db-schema/CoopWorkScenes.js';
export type { CoopLine, CoopWeakness, CoopStats } from './db-schema/CoopWorkScenes.js';
// 390차 — 앞 이야기 없는 일감의 짧은 연출
export { DAY_JOB_SCENES, dayJobSceneOf } from './db-schema/DayJobScenes.js';
export type { DayJobScene } from './db-schema/DayJobScenes.js';
export type {
  ForageGameInput, ForageGameState, ForageGameLoss, SnatchState, PryState, DigState, PullState,
} from './simulation/ForageMinigame.js';
// 235차 — 달아나는 채집 생물의 멀티 공용 움직임(시드 어슬렁 + 공유 도망 기록)
export {
  advanceRunner, runnerStepIntervalMs, runnerHash, encodeRunnerFlee, decodeRunnerFlee, runnerFleeKey, runnerEpoch,
  RUNNER_STEP_MIN_MS, RUNNER_STEP_SPAN_MS,
} from './simulation/ForageRunners.js';
export type { RunnerAnchor, RunnerCursor, RunnerFlee } from './simulation/ForageRunners.js';
export type { TrapDeploymentContext } from './simulation/TrapSystem.js';
export { evaluateFishSellPrice } from './simulation/MarketPriceEvaluator.js';
export type { PriceEvaluationResult } from './simulation/MarketPriceEvaluator.js';
export {
  getActiveAuctionCategories,
  isAuctionOpen,
  minutesUntilNextAuction,
  createAuctionLot,
  createAuctionSession,
  placeBid,
  simulateNpcCounterBid,
  advanceAuctionSession,
  calcPlayerAuctionTotal,
} from './simulation/AuctionEngine.js';
export type { LotGenerationParams } from './simulation/AuctionEngine.js';

// 위판(판매자 측) — 147차. 구매자 측 AuctionEngine과 방향이 반대다(파일 헤더 참조).
export {
  canConsign,
  consignmentFeeRate,
  buildConsignmentLots,
  isConsignmentOpen,
  minutesUntilConsignment,
  nextConsignmentWindowStart,
  openConsignmentSession,
  stepConsignment,
  runConsignmentToEnd,
  settleConsignment,
} from './simulation/ConsignmentAuction.js';
export type { ConsignInput } from './simulation/ConsignmentAuction.js';

// HydroDynamics & TacklePhysics
export type { WaterType, TileWaterState, HydroGrid, FightIncident } from './types/Hydrodynamics.js';
export { generateHydroGrid, getWaterStateAt } from './simulation/HydroDynamicsEngine.js';
export { calculateSinkingDepth, updateBaitDrift, getBaitDepthAffinity, evaluateFightIncidents } from './simulation/TacklePhysicsEngine.js';

// API Clients
export { PublicDataClient } from './api-client/PublicDataClient.js';
export { WeatherApiClient } from './api-client/WeatherApiClient.js';
export { OceanApiClient, TIDE_STATION_CODES } from './api-client/OceanApiClient.js';

// 정부/공공기관 OpenAPI 통합 수집 (바다낚시지수/경락가/어획량)
export type { SeaFishingIndexInfo, FishingIndexGubun } from './api-client/FishingIndexApiClient.js';
export { FishingIndexApiClient, getMockFishingIndex } from './api-client/FishingIndexApiClient.js';
export { AuctionPriceApiClient, getMockWholesalePrices } from './api-client/AuctionPriceApiClient.js';
export type { MafraFishPriceRow, MafraGridResponse, MafraQueryOptions } from './api-client/MafraAuctionApiClient.js';
export { MafraAuctionApiClient, MAFRA_ITEM_TO_SPECIES, matchMafraSpecies, mapToDatasetDate } from './api-client/MafraAuctionApiClient.js';
export type { RegionalCatchStat } from './api-client/KosisCatchApiClient.js';
export { KosisCatchApiClient, getMockRegionalCatch } from './api-client/KosisCatchApiClient.js';
export type { ExternalApiKeys, ExternalDataSnapshot } from './api-client/ExternalApiService.js';
export { ExternalApiService } from './api-client/ExternalApiService.js';

// 해양수산부 국립해양측위정보원 해양기상 (전국 76개 관측소)
export type { NmpntWeatherRow, MarineWeatherInfo } from './api-client/MarineWeatherApiClient.js';
export { MarineWeatherApiClient, parseNmpntDateTime } from './api-client/MarineWeatherApiClient.js';
export type { MarineStation, StationSensors } from './db-schema/MarineStations.js';
export {
  MARINE_STATIONS, MMAF_OFFICES, getStation, getStationsByOffice, getStationsWithSensor,
} from './db-schema/MarineStations.js';

// 기상청 단기예보 (하늘상태·강수·파고 — 해양기상 API에 없는 항목)
export type {
  SkyCode, PtyCode, WeatherKind, KmaFcstItem, KmaGrid, KmaWeatherInfo, KmaDailyOutlook,
} from './api-client/KmaVilageFcstApiClient.js';
export {
  KmaVilageFcstApiClient, WEATHER_LABEL, resolveWeatherKind, parsePrecipitation, summarizeDailyForecast,
  ultraSrtNcstBase, vilageFcstBase,
} from './api-client/KmaVilageFcstApiClient.js';
export type { KmaGridPoint } from './db-schema/KmaGridPoints.js';
export { KMA_GRID_BY_REGION, getKmaGrid } from './db-schema/KmaGridPoints.js';

// 공공데이터 출처 표기 (이용약관상 출처 표시 의무)
export type { DataAttribution, DataLicense } from './db-schema/DataAttributions.js';
export {
  DATA_ATTRIBUTIONS, LICENSE_LABEL, LICENSE_LABEL_EN, groupAttributionsByProvider,
} from './db-schema/DataAttributions.js';

// 입질 시퀀스 (초릿대 구부러짐 3단계 + 챔질 판정)
export type { BendStage, HooksetResult, BiteSequenceTick, BiteSequenceOptions } from './simulation/BiteSequenceEngine.js';
export {
  BiteSequenceEngine, FLOAT_SINK_BY_STAGE, HOOKSET_SUCCESS,
} from './simulation/BiteSequenceEngine.js';

// 조류 물리 (조수/본대조류/횡조류/반탄류/조경지대)
export type { TidalVector3, TidalZone, TidalInfluence, TidalEngineOptions } from './simulation/TidalCurrentEngine.js';
export { TidalCurrentEngine, TIDAL_ZONE_LABEL } from './simulation/TidalCurrentEngine.js';

// 해저 지형 프로필 (거리 기반 연속 지형 — 수심 모식도 바닥/여밭 판정/어탐 기반)
export type { SeabedSample } from './simulation/SeabedProfile.js';
export { SeabedProfile } from './simulation/SeabedProfile.js';

// Utils
export { getApproxLunarDay, getLunarDayDisplay } from './utils/LunarCalendar.js';
// 332 — 손질 산출물 무게 표기(1,000g 이상 = 「18.3kg(18,269g)」)
export { formatGramsKo, upgradeWeightSuffix } from './utils/WeightFormat.js';
export type { KstParts } from './utils/KstTime.js';
export {
  toKstDate, kstParts, kstHour, kstHourFloat, kstHm, kstTime, kstStartOfDay, kstYmd, isNightHour, isNightNow,
} from './utils/KstTime.js';
export { getDistanceBetweenCoordinates } from './utils/GeoUtils.js';
export { latLonToDotMapXY, dotMapXYToWorld, latLonToKmaGrid, haversineDistanceKm, enrichSpotCoordinates } from './utils/CoordinateUtils.js';

// Services
export { WeatherEvents } from './services/WeatherEventEmitter.js';
export type { WeatherEventType, WeatherEvent, WeatherEventEffect } from './services/WeatherEventEmitter.js';

// Region Database
export type { RegionDef } from './db-schema/RegionDatabase.js';
export { REGION_DATABASE, getRegionById, getRegionBySpotId, getFishingRegionByCode } from './db-schema/RegionDatabase.js';

// Tile Gather Engine
export type { EdgeTileType, GatherToolType, GatherableItem, GatherAttemptResult, SlipCheckResult } from './simulation/TileGatherEngine.js';
export { GATHER_ITEM_DATABASE, checkSlipHazard, getAvailableGatherItems, attemptGather } from './simulation/TileGatherEngine.js';

// World Map
// 1인칭 낚시 물리 파이프라인 (캐스팅 → 수중 침강/흘림 → 입질 → 파이팅)
export type { WindVector, CastLaunchParams, CastProjectile } from './simulation/CastingPhysicsEngine.js';
export { launchCast, stepCast, simulateCastTrajectory, solveCastPower } from './simulation/CastingPhysicsEngine.js';
// 362 던지기 — 채비별 휘두름 · 놓는 때 표적 · 실수
export type { CastStyle, CastStyleSpec, CastFlaw, CastReleaseInput, CastReleaseResult, CastForm, CastFormSpec, CastTriggerInput, CastTriggerResult } from './simulation/CastRelease.js';
export { CAST_STYLES, CAST_WINDUP_DEG, CAST_WINDUP_SPEED, castTheta, swingTheta, swingReleaseT, evaluateCastRelease, castStyleOf,
  CAST_FORMS, CAST_TRIGGER_SWING_MS, CAST_FILL_MS, castSpecFor, chargePowerAt, threeQuarterSkill, leaderNeedKg, evaluateCastTrigger, CAST_HOLD_MS, CAST_FOLLOW_MS, swingTotalMs, swingReleaseAtMs, swingThetaAt, castDriveMs, castWindowMs, CAST_SETTLE_MS } from './simulation/CastRelease.js';   // 371 자세 · 방아쇠
export type { RetrieveRigKind, RetrieveMedium, RetrieveBottom, LureWobble, RetrieveTensionInput, RetrieveTension } from './simulation/RetrieveTension.js';
export { retrieveTension, rodTipDeflection, waterDragG, lureWobbleOf, RETRIEVE_BEND_MAX } from './simulation/RetrieveTension.js';   // 371(3) 회수 장력 · 초릿대 처짐
export type { V3, CastBody, CastSimSetup, CastSimPhase, CastLandingTrace, CastTimingTrace } from './simulation/CastFlightSim.js';
export { CastFlightSim, castRodDir, castBodyOf, lineDiaMmOf, simulateCastLanding, castLandingSteps, castTimingSteps, assistedReleaseOff, castReleaseVelocity, castSwungTo, CAST_WINDOW_ASSIST, CAST_ARM_M } from './simulation/CastFlightSim.js';   // 371(4) 던지기 물리
export type { TideVector, RigPhysicsParams, UnderwaterRigState, UnderwaterStepInput, SinkRateResult } from './simulation/UnderwaterSinkPhysics.js';
export { createUnderwaterRig, computeSinkSpeed, stepUnderwater, isHoldState, computeSinkRate } from './simulation/UnderwaterSinkPhysics.js';
export type { LineTensionInput, LineTensionOutput } from './simulation/LineTensionPhysics.js';
export { LineTensionPhysics, HOLD_LIFT_M } from './simulation/LineTensionPhysics.js';
// ── 구멍치기 (149차) ──
export type { HoleSpotKind, HoleSpotInput, HoleSpotInfo } from './simulation/HoleFishing.js';
export {
  holeKindOfBreakwaterClass, HOLE_KIND_LABEL, HOLE_SPECIES_BIAS,
  evaluateHoleSpot, holeSlipChance, holeGearWarning, holeSurge,
} from './simulation/HoleFishing.js';
export type { SpoolState, SpoolStepInput, SpoolStepResult } from './simulation/SpoolSystem.js';
export { initSpool, stepSpool, driftPullKg } from './simulation/SpoolSystem.js';
export type {
  GearFaultId, GearRepairKind, GearFaultDef, SnagOutcome, SnagOutcomeRow,
} from './db-schema/GearDurability.js';
export {
  GEAR_FAULTS, GEAR_FAULT_BASE, GEAR_REF_PRICE, ROD_OVERLOAD_SNAP, FLOAT_BUOYANCY_AFTER_CASTS,
  SNAG_PULL_UP, SNAG_BREAK_OFF,
  gearQualityMult, rodMaxCasts, wearFactor, gearFaultChance, gearRepairFee,
  gearUsable, gearBiteMult, gearCastLineWearMult, gearCastDistMult, rollSnagOutcome,
} from './db-schema/GearDurability.js';
// 206차 — 채비 손실 계획(트리 기준 — 밑걸림·줄터짐·절단 공통)
export type { RigLossCause, RigLossScope, RigLossPlan } from './types/RigLoss.js';
export { planRigLoss, type RigLossOpts } from './simulation/RigLoss.js';
export type {
  SnagRigKind, SnagDragInput, SinkerHoldResult, ParkedRodPhase, ParkedRigSnapshot, ParkedRodLaunch, ParkedRodState,
  ParkedRodEvent, ParkedRodStepEnv,
} from './types/SnagDrag.js';
export { snagReachM, snagProximity, snagHazardPerM, snagDragChance, sinkerHoldsBottom } from './simulation/SnagDrag.js';
// 273차 — 원줄 · 목줄 내구도(마모) — 묶인 줄 한 가닥의 상태 · 재질별 성질 · 쌓이는 길 · 다시 매기
export type { LineMaterialKey, LineRole, LineWearStage, LineMaterialTraits, LineWearSummary } from './types/LineWear.js';
export {
  LINE_MATERIAL_TRAITS, LINE_WEAR_STAGE_KO, LINE_ROLE_KO, LINE_WEAR_STAGE_ORDER, lineMaterialOf, clampLineWear, lineWearStage,
  effectiveLineStrengthKg, fightFatigueWear, lineTensionRatioOf, landingShockWear, snagPullWear, castWear, bottomDragWear,
  retieCutM, addLineWear,
} from './simulation/LineWear.js';
// 209차 — 낚싯대 · 릴 제원 + 판정 · 거치대 한 대 굴리기(탑다운 · 1인칭 공용)
export { stepParkedRod } from './simulation/ParkedRodSim.js';
export type { Fp3dDesignLike, Fp3dLightLike, Fp3dSpot, Fp3dStage, Fp3dMountains, BuildFp3dStageInput } from './simulation/Fp3dStage.js';
export { buildFp3dStage, fp3dBearing, FP3D_REGION_GEO, FP3D_BUILDING_KINDS, FP3D_PROP_IDS, FP3D_STAGE_RADIUS } from './simulation/Fp3dStage.js';   // 373 3D 1인칭 무대
export type { BoatPose } from './simulation/BoatLane.js';
export { BOAT_LANE, boatLocal, hullGap, floatAvoidTurn, fishingLaneCells } from './simulation/BoatLane.js';   // 398 배와 낚시 줄
export type {
  RodUse, ReelKind, RodLineBasis, RodItemSpec, ReelItemSpec, RodLoadState, RigStow, CarryImpact, RodCatalogEntry, ReelCatalogEntry,
} from './types/RodItem.js';
export {
  ROD_SHOP, REEL_SHOP, ROD_SPEC_BY_ID, REEL_SPEC_BY_ID, rodSpecFor, reelSpecFor, getRodCatalogEntry, getReelCatalogEntry,
  BIG_GAME_ROD_SHOP, BIG_GAME_REEL_SHOP, isBigGameGear,   // 324차 — 큰 고기용 장비
  reelLookOf,   // 361 릴 생김새
} from './db-schema/RodCatalog.js';
export {
  ROD_USE_LABEL, ROD_USE_CAST, PE_TO_NYLON_NO, rodLoadState, rodLoadCastK, rodCastDistanceMult, rodTipSnapChance,
  rodLineFit, reelFitsRod, rodFitsHole, rodSelfHookChance,
  reelLineCapacityM, reelHoldsLine, rodDragFit, REEL_MIN_LINE_M,   // 324차 — 줄 · 릴 · 대 궁합
  // 210차 — 릴 드랙 · 기어비 → 파이팅
  reelSpoolDiamCm, reelCmPerTurn, reelGearK, reelWindLoad, reelRetrieveMps, reelFloorK, effectiveDragKg, reelDragBinds,
  // 371(6) 드랙 노브(마우스 휠)
  DRAG_NOTCHES, DRAG_DEFAULT_LINE_FRAC, DRAG_ADVISED_LINE_FRAC, dragKgAtNotch, dragNotchForLineFrac, defaultDragNotch, dragBandOf, hooksetDragMult,
} from './simulation/RodFit.js';
export type { DragBand } from './simulation/RodFit.js';
export type { ChumBall, ChumProbePos, ChumParcel, ChumDrift, ChumSyncTarget, ChumPathPrediction, ChumSyncOpts } from './simulation/ChumPhysics.js';
export {
  ChumPhysics, CHUM_PARCEL_TTL_SEC,
  createChumParcel, stepChum, computeChumSync, maxChumSync, predictChumPath, optimalThrowX,
  isChumExpired, chumAlpha01, chumEllipseRadii,
} from './simulation/ChumPhysics.js';

// 튜닝값 단일 소스 (feel=dev 패널 / balance=시뮬) — 매직넘버 중앙화
export type {
  TuningConfig, TuningParamMeta, ChumTypeSpec, ChumTypeKey, SinkBodyType,
  BodyFormKey, BodyFormFight, ViolationKind, FineRule,
} from './config/tuning.js';
export { TUNING, TUNING_META, getTuning, setTuning } from './config/tuning.js';
export type { BiteContext, BiteTickResult } from './simulation/BiteProbabilityEngine.js';
export { BiteProbabilityEngine } from './simulation/BiteProbabilityEngine.js';
export type {
  SwimLayer, BaitKey, HabitatTerrain, FightProfile, FishBodyForm,
  FishMasterSpec, FishSizeMode, SpawnContext, SpawnedFish,
} from './simulation/FishSpawningOracle.js';
export {
  ORACLE_FISH_DB, isClosedSeasonExempt, spawnFish, classifyLayer, getBaitAffinity, candidateCount, speciesBiteShare, speciesBiteReadiness,
  standardWeightG, speciesStandardWeightG, fishSizeModeFor, conditionFactorFor, baitPrefOf, presenceBiteRate,
} from './simulation/FishSpawningOracle.js';
// 289차 — 어종 존재 가중(바다 · 계절 · 수온 — D1 · D2 · D5 · D6)
export type { SeaKey, PresenceContext, PresenceBreakdown } from './rules/SpeciesPresence.js';
export {
  seaOf, SEA_LABEL_KO, SEA_LABEL_EN, SPECIES_SEA_WEIGHT, SST_CLIMATOLOGY_C, sstStationOf, climatologySstC,
  seaPresence, seasonPresence, tempPresence, presenceSstC, presenceBreakdown, speciesPresence,
} from './rules/SpeciesPresence.js';
// 248차 — 땅지렁이(텃밭에서 드러난다 · 바다 미끼로는 금방 늘어진다)
export type { EarthwormAct, EarthwormCtx } from './simulation/EarthwormRules.js';
export {
  EARTHWORM_TUNING, earthwormChance, rollEarthworms, earthwormSeaFade, earthwormSeaPref,
} from './simulation/EarthwormRules.js';

// 195차 — 무리 걸림(열기·전갱이 · 제철 + 입질 확률(활성도) 50% 이상 → 두 마리 10% · 세 마리 2.5%)
export type { SchoolCount } from './simulation/SchoolHookup.js';
export {
  SCHOOL_HOOKUP_SPECIES, SCHOOL_DOUBLE_CHANCE, SCHOOL_TRIPLE_CHANCE, SCHOOL_MIN_BITE_CHANCE, SCHOOL_FIGHT_MULT,
  isPeakSeason, schoolHookupEligible, rollSchoolHookup, SCHOOL_KIT_MULT, schoolKitMult,
} from './simulation/SchoolHookup.js';
// 196차 — 랜딩(들어뽕) 바늘 빠짐 · 판매처별 시세 하락
export type {
  FootingKind, LandingFish, LandingDropInput, LandingDropOdds, LandingDropResult,
} from './simulation/LandingDrop.js';
export {
  FOOTING_LIFT_M, FOOTING_LABEL, LANDING_DROP_BASE, WEAK_MOUTH_ADD, LIFT_FREE_M, LIFT_ADD_PER_M,
  LIFT_WEIGHT_MULT_MAX, TETRAPOD_ADD, BEACH_MULT, BIG_FISH_CM, BIG_FISH_ADD, BIG_FISH_ADD_PER_CM,
  BIG_FISH_ADD_MAX, NET_DIP_MARGIN_M, LANDING_DROP_MAX, netUsable, landingDropOdds, rollLandingDrop,
} from './simulation/LandingDrop.js';
export type { SaturationEntry, SaturationBook, SaturationInput, MarketTrend } from './simulation/MarketSaturation.js';
export {
  SAT_HALF_LIFE_MS, SAT_STEP, SAT_MAX_CUT, SAT_LIVE_SOFTEN, SAT_BIG_SOFTEN, BRANCH_PREF_PCT,
  PRICE_HIGH, PRICE_LOW, SAT_PRUNE_MS, saturationKey, saturationThreshold, decayedLoad, saturationSteps,
  saturationMult, branchPreference, branchPreferenceMult, priceLevel, demandLevel, marketTrend,
  recordSale, pruneSaturation,
} from './simulation/MarketSaturation.js';

// 크기 등급(소/중/대) + 루어 무게·주간·급심 게이트 (중대형 회유어)
export type { SizeTier, TierRollContext } from './simulation/SizeTierRules.js';
export {
  SIZE_TIER_BOUNDS, SIZE_TIER_LABEL, PELAGIC_DAYTIME_SPECIES,
  classifySizeTier, rollTierWeights, rollTieredLength, fishImageSizeScale,
} from './simulation/SizeTierRules.js';

// 피딩타임 (계절 시간창 × 조류 × 날씨 → 활성도 배율 — 입질/보일링/스쿨링 공통 입력)
export type { FeedingRegionProfile, FeedingTimeInput, FeedingActivityResult } from './simulation/FeedingTimeCalculator.js';
export {
  computeFeedingActivity, seasonTimeWindow, tideActivityFactor,
  weatherActivityFactor, feedingRegionProfileOf,
} from './simulation/FeedingTimeCalculator.js';

// 채비 추천 알고리즘 (지역/지형/물때/대상어종 → 조법·찌·봉돌·미끼)
export type { FishingTechnique, SnagRisk, RigRecoContext, RigRecommendation } from './simulation/RigRecommender.js';
export { getRigRecommendation, TECHNIQUE_LABEL } from './simulation/RigRecommender.js';

// 루어(가짜 미끼) 채비 — 카탈로그 + 연산
export type { LureFamily, LureKind, SinkType, LureActionFlag, LureSpec } from './types/Lure.js';
export { LURES_CATALOG_DB, getLureSpec, getLuresByKind } from './db-schema/LuresCatalogDB.js';
export type { LureSinkProfile } from './simulation/LureRig.js';
export {
  JIGHEAD_WEIGHTS_G, jigHeadWeightById,
  computeLureRigWeight, getLureCastCd, getLureSinkProfile, lureBodyType,
} from './simulation/LureRig.js';
export type { FightPattern, FightInput, FightEvent, FightStatus, FightingFishSpec } from './simulation/FightingPhase.js';
export { FightingPhase } from './simulation/FightingPhase.js';
export type { FlowVec, ShoreInfo, CurrentFieldSpec, DriftBiteInput } from './simulation/CurrentField.js';
export { currentAt, seamAt, tideFlowFromLevels, regionTideFlowOf, driftBiteMult, windGust, windRodKg, REGION_TIDE_FLOW, SHORE_BLEND_M, COUNTER_BAND_M, FLOW_POWER } from './simulation/CurrentField.js';   // 383 물 흐름 장
export type { DriftVec3, RigDriftKind, RigDriftPartKind, RigDriftSpec, RigDriftEnv, RigDriftInput, RigDriftPart, RigDriftState } from './simulation/RigDrift.js';
export { createRigDrift, stepRigDrift, mainLength, rigSlackM } from './simulation/RigDrift.js';   // 383 채비 흘림 물리
export type { FightGroup, RarityTier, FishRarityInfo } from './simulation/FishRarity.js';
export {
  fightGroupOf, fightBurstMult, fightBodyFormOf, fishReferenceLengthCm, fishRarity, RARITY_STYLE, lineStrengthKg,
} from './simulation/FishRarity.js';

// 실측 연안 수심 프로필 (연안정보도 SHP → 거리별 수심)
export type { DepthAnchorProfile, RegionDepthProfile } from './types/DepthProfile.js';
export { depthAtDistance, findDepthAnchor } from './types/DepthProfile.js';

// Angler 물리 스탯 + 다차원 캐스팅 공간 (Zone/수심)
export type { AnglerStats, SeaZone, ZoneDepthProfile } from './types/AnglerStats.js';
export {
  DEFAULT_ANGLER_STATS, ANGLER_STAT_INFO,
  DEFAULT_ZONE_DEPTH_PROFILES, computeZoneMaxDepth,
} from './types/AnglerStats.js';

export type { FishingSpotNode, WorldMapSpotType, RegionAreaNode } from './types/WorldMap.js';
export {
  WORLD_NODE_DATABASE, REGION_AREA_NODES, SNAG_RISK_LABEL, SNAG_RISK_MULT,
  isRegionUnlocked, getRegionAreaNodes, getAreaNodeById, getAreaSnagRiskMult,
} from './types/WorldMap.js';

// Region Map (지역 상세 타일맵 + OSM 심리스 v2)
export type {
  RegionTerrain, RegionMapPoi, RegionMapData, EdgeDir,
  RegionMapLinks, RegionMapNode, RegionMapGraph,
  RegionMeta, PoiType, RegionPoi, SeamlessRegionDef,
  RegionRoad, RegionProp, RegionPatch, RegionTileTex, RegionLight, RegionBuilding,
} from './types/RegionMap.js';
export {
  TERRAIN_BY_CHAR, OPPOSITE_EDGE, SOKCHO_MAP_GRAPH, BUSAN_MAP_GRAPH,
  HOMETOWN_MAP_GRAPH, REGION_MAP_GRAPHS, getRegionMapNode,
  isWalkableTerrain, isFishableStandTerrain,
  ACTIVE_REGION_MODE, SEAMLESS_REGIONS, SEAMLESS_AREA_REGIONS, seamlessRegionOf, allSeamlessRegionDefs,
} from './types/RegionMap.js';

// 홈타운(집) 거점 — 오브젝트 인스턴스/영속 · 칸 단위 배치 · 수족관 · 하우스 확장 · 교통비
export type {
  MapObjectType, MapObjectInteract, MapObject, WorldObjectState,
  PlaceTerrain, PlacementRule, PlaceWorld, PlacementCheck, PlacementDef,
  AquariumSpec, AquariumState, TankBody, TankLot, TankPlace, TankSide, HouseTier, TransportProfile,
} from './types/HomeBase.js';
export {
  createEmptyWorldObjectState, effectiveObjects, canPlaceAt,
  PLACEMENT_DEFS, AQUARIUM_SPECS, HOUSE_TIERS,
  TRANSPORT_PROFILES, computeTravelFare,
  HOMETOWN_SPAWN, HOMETOWN_OBJECTS,
} from './types/HomeBase.js';

// ── 134차 스토리·퀘스트 (STORY_SPEC_v3) — 법 규칙 5조 · 퀘스트 120 · 조행록 17장 · NPC 17아크 · 가방 사다리 ──
export type {
  CatchMethod, StorySpotKind, StoryLicenseId, LegalFlag, CatchProvenance, FisheryLawRuleId, LawVerdict,
  Season, StoryPart, StoryChapter, StoryChapterDef, QualificationStep,
  StoryQuestKind, StoryObjectiveKind, StoryActionKey, StoryObjective, QuestDeadline, QuestRewards, QuestTeaches, StoryQuestDef,
  JournalPageDef, JournalPageState, StoryNpcDef, StoryArcDef, ReputationState,
} from './types/Story.js';
export { seasonOfMonth, SEASON_LABEL, createDefaultReputation, clampHarbor, clampSea, spotKindSatisfies, SPOT_KIND_LABEL } from './types/Story.js';
// 140차 — 대화 선택지 · 우호도
export type { MeetPlace, QuestMeetingDef } from './types/Story.js';
export type { ChoiceOutcome, ChoiceRequires, QuestChoiceDef, QuestChoiceSet, ChoiceDepthEntry, AffinityTier, AffinityState } from './types/Story.js';
export {
  AFFINITY_MIN, AFFINITY_MAX, clampAffinity, affinityTier, AFFINITY_TIER_LABEL, affinityRewardMult,
  affinityJobWageMult, canOfferSubQuest, canOfferJobs, affinityPips, talksNear,
} from './rules/Affinity.js';
export type { ChoiceCtx } from './db-schema/StoryChoices.js';
// 141차 — 나레이션 층(주인공 서두·NPC 대사·내용 기반 선택지)
export { STORY_NARRATIVE, narrativeOf, allNarrativeLines, narrativeEnCoverage, choiceEnCoverage, type NarrativeEntry } from './db-schema/StoryNarrative.js';
export { STORY_NARRATIVE_EN, type NarrativeEnEntry } from './db-schema/StoryNarrativeEn.js';
// 152차 — 퀘스트 클리어 난이도(수행 활동 기준)
export {
  questDifficulty, difficultyHistogram, DIFFICULTY_BANDS,
  type QuestDifficultyTier, type QuestDifficultyInfo,
} from './rules/QuestDifficulty.js';
export {
  STORY_CHOICE_OVERRIDES, toneOfferChoices, selfOfferChoices, selfCompleteChoices, lessonCategoryOf, payChoiceCoins, defaultCompleteChoices, choicesFor,
  choiceVisible, describeOutcomeKo, allChoiceLines, validateStoryChoices, hasCustomChoices, DEFAULT_DECLINE,
} from './db-schema/StoryChoices.js';
// 253차 — 받는 자리 · 끝내는 자리 답 깊이(전 편 3개 이상 · 긴 응답)
export { STORY_CHOICE_DEPTH, choiceDepthOf } from './db-schema/StoryChoiceDepth.js';
export { d as choiceDepthAnswer, dNo as choiceDepthDecline } from './db-schema/StoryChoiceDepthKit.js';
// 253차 — 물어보기(조사 대화 · 킹덤컴 방식): 화제 · 물음 · 꼬리 질문 · 조사 목표
export type { InquiryTopicKind, InquiryGate, InquiryTopicDef, InquiryEffect, InquiryNodeDef } from './types/Story.js';
export { INQUIRY_TOPICS, INQUIRY_NODES, INQUIRY_TOPICS_BASE } from './db-schema/StoryInquiry.js';
export { QUEST_MEETING } from './db-schema/StoryMeeting.js';
export { meetPlaceOf, questGuestsIn, meetStageOpenIn, npcRegionNow, type MeetStage, type MeetingCtx, type QuestGuest } from './rules/QuestMeeting.js';
// 398차 — 어획 목표 판정(지역 조건 포함)
export { catchObjectiveMiss, catchObjectiveMatches, objectiveRegionOk, type CatchFacts, type CatchMiss } from './rules/StoryObjectiveMatch.js';
export { closedByDecline } from './rules/StoryClosure.js';   // 376
export { topic as inquiryTopicDef, ask as inquiryAskDef } from './db-schema/StoryInquiryKit.js';
export {
  INQUIRY_KIND_LABEL, inquiryTopic, inquiryNode, inquiryGateOk, inquiryKnows, inquiryKnownTopics, isInquiryActionNode,
  inquiryNodeOpen, inquiryTopicsFor, inquiryFollowUps, inquiryNodesForQuest, inquiryDrivesAction, allInquiryLines, validateInquiry,
  type InquiryCtx, type InquiryQuestState, type InquiryTopicEntry,
} from './rules/Inquiry.js';
// 254차 — 이어지는 대화(갈래 · 여러 사람 우호도 · 표시) · 이야기 결말(1~3 — 하나로 모이는 · 갈라지는 · 이도 저도 아닌)
export type {
  TalkStance, TalkGate, TalkEndDef, TalkChoiceDef, TalkNodeDef, StoryTalkDef,
  StoryEndingKind, NpcShopTerms, StoryEndingEffects, StoryEndingDef,
  // 286차 — 대본(주고받는 장면) · 몸짓
  TalkActId, TalkActDef, TalkBeat, TalkLineBeat, TalkActBeat, TalkGiveBeat,
} from './types/Story.js';
export { STORY_TALKS } from './db-schema/StoryTalks.js';
export { STORY_ENDINGS } from './db-schema/StoryEndings.js';
export {
  opt as talkOpt, say as talkSay, endTalk, type OptExtra as TalkOptExtra,
  line as talkLine, act as talkAct, give as talkGive, scene as talkScene,
} from './db-schema/StoryTalkKit.js';
export { TALK_ACTS, talkActDef, talkActBlocks, talkActStep } from './rules/TalkActs.js';
export {
  talkById, talksOfQuest, offerTalkOf, completeTalkOf, objectiveTalkOf, actionTalkOf, progressTalksOfNpc,
  talkNode, talkGateOk, talkVisibleChoices, endingById, endingsOfArc, canonEndingOf, endingArcOfQuest,
  npcShopTerms, npcAffinityCap, npcEndingRole, allTalkLines, validateTalks, validateEndings, TALK_AFFINITY_MAX, TALK_GIVE_AFFINITY_MAX,
  talkAnswerRef, talkCoverageIssues, talkAddressWarnings,
  type TalkCtx,
} from './rules/StoryTalk.js';
// 290차 — 호칭 「OOO 씨」(주인공 이름 자리 표시 · 부름말 검사)
export { PLAYER_TOKEN, fillPlayerName, fillPlayerAge, ageWords, playerAddressIssues, npcAddressIssue, playerTokenIssue, type AddressIssue } from './rules/PlayerAddress.js';
// 287차 — 진행 중 물음(목표마다 물음 · 내 답 · 조언 — 자문자답 · 진행 나레이션 대신)
export type { ProgressAskDef } from './types/Story.js';
export {
  STORY_PROGRESS_ASKS, PROGRESS_ASK_FALLBACK, progressAskOf, allProgressAskLines, validateProgressAsks,
} from './db-schema/StoryProgressAsk.js';
export { pa as progressAsk, type KoEn } from './db-schema/StoryProgressAskKit.js';
// 257차 — 대사를 문장마다 가르고 쉬는 자리를 돌려준다(대화창 · 혼잣말 · 컷씬 공통)
export type { PacedText, PaceOptions } from './rules/DialoguePacing.js';
export { paceSentences, quoteSpeech, SENTENCE_PAUSE_MS } from './rules/DialoguePacing.js';
// ── 지형 전이 규칙 — 172차 ──
export type { TerrainClass, TerrainDef, SeamKind, SeamRule, BreakwaterClass } from './rules/TerrainTransition.js';
export {
  TERRAIN_DEFS, TERRAIN_CHARS_V2, TERRAIN_CHARS_V3, isRockTerrain, terrainDef, terrainClass, terrainPaint,
  seamBetween, needsInterstitial, terrainGroup, reliefHeight, castsReliefShadow,
} from './rules/TerrainTransition.js';
// ── 고도 레이어·계단 규칙 — 183차 ──
export type { TileEdge, StairDir, RegionStair, RegionArmor, LevelCell, LevelSeam, StepOptions } from './rules/Elevation.js';
export { computeAutoLevels } from './rules/ElevationGen.js';
export { poissonDisk, type PoissonDiskOptions } from './rules/PoissonDisk.js';
export type { AutoLevelInput, AutoLevels } from './rules/ElevationGen.js';
// 184차 — 고가도로·대교 상판 (지면 위 두 번째 층)
export type { RegionOverpass, OverpassProjection, OverpassStair } from './rules/Overpass.js';
export {
  overpassStairAt, OVERPASS_STAIR_HALF, OVERPASS_STAIR_RUN, OVERPASS_STAIR_UP_T, OVERPASS_STAIR_DOWN_T,
  overpassLength, projectOnOverpass, overpassHeightAt, onOverpassBand, inOverpassEndZone,
  overpassBlocksGround, OVERPASS_END_TILES, OVERPASS_CLEARANCE,
} from './rules/Overpass.js';
// 301차 — 도로망 정리(토막 · 바다 위 도로 빼기 · 차량 예산)
export type { RoadPruneResult } from './rules/RoadNetwork.js';
export {
  ROAD_PRUNE, VEHICLE_BUDGET, isMinorRoadClass, isUndrivableRoadClass, roadLength, roadComponents,
  pruneRoadsDetailed, pruneRoads, mainRoadLength, vehicleBudget,
} from './rules/RoadNetwork.js';
// 385 — 걷기 칸 길 찾기(할 일 · 핀 안내의 우회 길)
export { GridPathfinder, simplifyGridPath } from './rules/GridPath.js';
export type { GridPathOptions, GridPathResult } from './rules/GridPath.js';
export {
  STAIR_DIRS, STAIR_DIR_LABEL, oppositeEdge, stairHighEdges, stairLowEdges, levelAtEdge, canStep, levelSeam,
} from './rules/Elevation.js';

// ── 정기 지출(유지비) — 171차 ──
export type { UpkeepKind, UpkeepItem, UpkeepLedger, UpkeepContext, UpkeepPenalty } from './rules/Upkeep.js';
export {
  licenseRenewalFee, licenseRenewalDays, listUpkeep, upkeepAlerts,
  upkeepPenalty, fisheryGroundFee, coopDuesFeeCut, upkeepKeysOfLicense, POWER_UPKEEP_KEY, FARM_RENT_UPKEEP_KEY,
} from './rules/Upkeep.js';

// ── 상점 진열 재고 — 221차 ──
export type { ShopScale, StockBucket, ShopScaleInput, StockEntryInput } from './rules/ShopStock.js';
export {
  SHOP_STOCK_BASE, SHOP_STOCK_PLENTY, SHOP_STOCK_BIG_PRICE, shopScaleOf, stockBucketOf, stockUnlimited, shopStockCap,
} from './rules/ShopStock.js';

// ── 낚싯줄 세기 — 281차(호수가 기준 · lb는 표시값) ──
export type { LineStrengthSource } from './rules/LineStrength.js';
export {
  MONO_LINE_KG_PER_HO, PE_LINE_KG_PER_HO, KG_TO_LB, lineHoOf, isPeLine, lineKgFromHo, lineLbFromKg, lineLbFromHo,
  lineStrengthKgOf, lineStrengthView,
} from './rules/LineStrength.js';

// 282차 — 개체 아이템 id(장비 · 단단한 루어는 `<카탈로그 id>#<번호>`)
export {
  ITEM_INSTANCE_SEP, itemBaseId, isInstanceId, makeInstanceId, instanceNumberOf, sameItemKind,
  ITEM_ORIGIN_SEP, unsealItemId, originSealOf, sealItemId,   // 403(2)차 — 산지 도장 칸
} from './rules/ItemInstance.js';

// 227차 — 금어기 날짜 단위 · 지역 규정(제주)
export type { MonthDay, ClosedSeason, LegalRegionKey, RegionalLegalRule, ResolvedLegalRule } from './types/LegalSeason.js';
export { inSeason, seasonTouchesMonth, isClosedOn, monthsOfSeasons, formatSeasons, legalRegionOf, resolveLegal, closedFor }
  from './rules/ClosedSeason.js';
// 229차 — 봄철 패류독소 채취 금지 발령(연도 × 바다 결정적)
export { TOXIN_SHELLFISH_IDS, seaZoneOf, toxinBanWindows, toxinBanActive, toxinBanCurrent, toxinBanLabel, isToxinShellfish } from './rules/ShellfishToxin.js';
export type { ToxinSeaZone } from './rules/ShellfishToxin.js';
export type { FisheryLawRule } from './rules/FisheryLaw.js';
export {
  FISHERY_LAW_RULES, getFisheryLawRule, NON_FISHER_GEAR_WHITELIST, VILLAGE_FISHERY_TARGETS,
  canSell, canKeep, canUseGear, canGather, requiredLicenseFor, landingLegalFlags, rodProvenance, provenanceOf,
} from './rules/FisheryLaw.js';
export type { BackpackId, BackpackSpec } from './inventory/Backpack.js';
export { BASE_SLOTS_PER_TAB, BACKPACK_SPECS, resolveSlotsPerTab, canUnequipBag } from './inventory/Backpack.js';
export { STORY_CHAPTERS, getStoryChapter, chapterOfRegion, isRegionOpenAtChapter } from './db-schema/StoryChapters.js';
export { JOURNAL_PAGES, getJournalPage, journalCatchMatches, FATHER_LAST_PAGE } from './db-schema/JournalPages.js';
export { STORY_MAIN_NPCS, STORY_ARCS, getStoryArc, getStoryNpc, arcOfNpc } from './db-schema/StoryArcs.js';
export type { DayJobDef, DeliveryDef, DeliverySpotDef, DeliveryTerms, StoryDeliveryDef } from './db-schema/DayJobs.js';
export { STORY_DELIVERIES, storyDeliveryOf, DAY_JOBS, dayJobsOfNpc, getDayJob, jobOpenAt, jobWageMultAt, pickDeliverySpot, deliveryTerms, deliveryMelt, deliveryWage } from './db-schema/DayJobs.js';
// 298차 — 축제 달력
export type { FestivalDef, FestivalPhase } from './db-schema/Festivals.js';
export {
  FESTIVALS, FESTIVAL_MONTH_MULT, FESTIVAL_PEAK_MULT, FESTIVAL_PEAK_CROWD, FESTIVAL_JOB_PEAK_WAGE, FESTIVAL_STALL_OFF,
  kstYmdOf, inFestivalPeak, festivalPhase, festivalById, festivalsOfRegion, festivalsOfSpecialty, activeFestivalsOfRegion,
  festivalSellMult, specialtySellMultAt, daysUntilFestivalPeak, upcomingFestivals, festivalPeriodLabel, validateFestivals,
} from './db-schema/Festivals.js';
export {
  STORY_QUESTS, getStoryQuest, storyQuestsOfChapter, lastMainQuestOfChapter, validateStoryQuests,
} from './db-schema/StoryQuestDatabase.js';
// 233차 — 개인 전용 퀘스트 아이템 · 확률 드롭 · 까다로운 퀘스트(직접 마련한 것만)
export {
  QUEST_ITEMS, QUEST_ITEM_DROPS, OWN_ONLY_QUEST_IDS, OWN_ONLY_KINDS, getQuestItem,
  type QuestItemDef, type QuestItemDrop, type QuestDropTrigger,
} from './db-schema/QuestItemDrops.js';

// ── 138차 바닐라 베이스 캐릭터 아트 (순수 래스터라이저 — 굽기는 client `ui/CharacterSprite.ts`) ──
export type {
  CharDir, CharFrame, CharSex, HairStyle, MouthStyle,
  CharAppearance, CharOutfit, CharConfig,
  ShirtKind, PantsKind, ShoesKind, HatKind, OuterKind, HeldKind, ReelLook, FaceShape,
  PupilSize,   // 330차 — 눈동자 크기
  VoxShape, VoxTail, VoxBarKey,   // 351차 — 복셀 캐릭터 조절 막대
} from './art/CharacterArt.js';
export {
  CHAR_CELL, CHAR_FOOT_Y, CHAR_HEAD_TOP, CHAR_HAND_Y, CHAR_MOUTH_Y, CHAR_SCALE, CHAR_DIRS, CHAR_FRAMES,
  CHAR_SEAT_Y, CHAR_RUN_SEQ, CHAR_SIT, CHAR_FISH,   // 345차 — 앉기 · 달리기 · 낚시 동작
  SKIN_TONES, HAIR_COLORS, EYE_COLORS, CLOTH_COLORS, HAIR_STYLES, MOUTH_STYLES, FACE_SHAPES, PUPIL_SIZES, VOX_BARS,
  ramp, defaultAppearance, bareOutfit, starterOutfit,
  renderCharCell, renderCharSheet, charCfgKey, makeCharConfig,
  PLAYER_CANON_AGE, playerAgeOf,   // 288차 — 주인공 나이
  legacyHairStyle,   // 359 — 새 머리 모양 → 옛 그림의 가까운 모양
} from './art/CharacterArt.js';
// 152차 — 대화창 초상 전용 고밀도 얼굴 렌더러 (필드 스프라이트와 별도 격자)
export { renderFacePortrait, PORTRAIT_CELL, type PortraitRaster } from './art/FacePortrait.js';
export type { CharAge, CharRole, CastTrait, CastArch, CastBand } from './art/CharacterCast.js';
// 359차 — 날씨 차림(기온 네 단계 · 비 · 눈)
export * from './db-schema/ClothingCatalog.js';   // 359(2) 주인공 겉옷 · 우산 · 브랜드 · 내구도 · 수선
export { weatherWearOf, dressForWeather, WEATHER_WEARS, UMBRELLA_COLORS, UMBRELLA_WIND_MS, type WeatherWear, type WearWho } from './art/WeatherWear.js';
export { CAST_TRAITS, CAST_OVERRIDE, characterOf, castWearWho, castIds, CAST_AGE_YEARS, CAST_BANK, castBankConfig, castBankConfigs, isAnonymousCastId } from './art/CharacterCast.js';
// 211차 — 하루 기록 · 결산 카드
export type { CoinReason, LedgerCatch, LedgerTankNight, DayLedgerPage, LedgerCard, NextDayPlanKind, NextDayInput, NextDayPlan } from './types/DayLedger.js';
export { COIN_REASON_LABEL, newLedgerPage, normalizeLedgerPage, wonText, playTimeText, buildLedgerCards, josaWa, DAY_BOUNDARY_HOUR, logicalYmd, addYmd, nextDayOf, planNextDay, type LedgerNames } from './simulation/DayLedger.js';
// 211차 — 대사 목소리(동물의 숲식 블립 — 인물별 음높이 · 모음 억양)
export type { VoiceProfile, VoiceWave } from './types/Voice.js';
export { voiceFor, voiceOfNpc, voiceOfPlayer, voiceSemitone, GUIDE_VOICE } from './art/CharacterVoice.js';

// ── 138차 과증식 해양생물 (해파리 2 · 불가사리 2) ──
export type { NuisanceKind, NuisanceHarvest, MarineNuisance } from './db-schema/MarineNuisanceDatabase.js';
export {
  MARINE_NUISANCES, getNuisance, nuisanceBloomWeight, rollNuisance, nuisanceCullValue,
} from './db-schema/MarineNuisanceDatabase.js';
export { renderNuisanceArt, NUISANCE_ART_KEYS } from './art/NuisanceArt.js';

// ── 143차 싱글/멀티 플레이 계약 (클라이언트·서버 공용) ──
export type {
  GameMode, MpPeer, NameValidation,
  MpCreateSessionRes, MpSessionInfoRes, MpNameCheckRes, MpJoinRes, MpPresenceRes, MpRetireRes, MpTakenLine,
  MpPlaceItem, MpPlacedSyncRes,
} from './types/Multiplayer.js';
export {
  SESSION_CODE_LEN, SESSION_CODE_ALPHABET, MP_DEFAULT_SERVER,
  MP_PRESENCE_TIMEOUT_MS, MP_PRESENCE_INTERVAL_MS, CHAR_NAME_MAX, MP_PROGRESS_KO,
  characterNameKey, validateCharacterName,
} from './types/Multiplayer.js';

// ── 145차 세션 세계 (설치물 공유 · 공용 시드 · 활동 · 채팅 · 이어하기) ──
export type {
  MpWorldState, MpPlacedTrap, MpActivity, MpSharedRngKind, MpChatLine,
  MpIdentity, MpSavedPlayer, MpSavedSession, MpResume,
} from './types/Multiplayer.js';
export {
  MP_ACTIVITY_KO, MP_SHARED_RNG_KINDS, MP_CHAT_KEEP, MP_CHAT_MAX_LEN, MP_TAKEN_KEEP, MP_TAKEN_TTL_MAX_MS, MP_TAKEN_TTL_MIN_MS, MP_TAKEN_KEY_MAX,
  MP_TAKEN_VAL_MAX, MP_PLACED_MAX_PER_OWNER, MP_TAKEN_KEY_PREFIXES, MP_TAKEN_MAX_PER_OWNER,
  MP_MAX_SESSIONS, MP_MAX_LIVE_PLAYERS, MP_MAX_SEATS,
  isFieldActive, mpWorldSeed, mpTimeSlot, mpRng, mpPlacedClash,
} from './types/Multiplayer.js';

// ── 234차 세션 정본 날씨 (지역 × 1시간 카드 · 공용 추첨 구간화) ──
export type { SessionWeatherCard } from './rules/SessionWeather.js';
// 305차 — 홈타운 소유(사람마다 한 벌 · 세션 키 꼬리표 · 방문자 허용 행동 · 머무는 집 정하기)
export type { HomeId, HometownAction, HometownStay, HometownFallback } from './types/Multiplayer.js';
export type { HometownStayContext } from './rules/HometownOwnership.js';
// 306차 — 홈타운 방문(집 구경 청하기 · 들이기 · 주인 집 모습)
export type { MpVisit, MpVisitStatus, MpHomeView, MpHomeTankFish, MpHomeInteriorView, MpHomeFurniture, MpRoomPos } from './types/Multiplayer.js';
export {
  MP_VISIT_PENDING_MS, MP_VISIT_KEEP_DONE_MS, MP_HOME_VIEW_MAX_JSON, MP_VISIT_MAX_PER_SESSION, MP_VISIT_REASON_KO, MP_ROOM_COORD_MAX,
} from './types/Multiplayer.js';
export {
  isVisitLive, visitAllowedFor, guestVisitOf, hostVisitsOf, liveVisitBetween, cleanHomeView, isVisitShape, cleanRoomPos,
} from './rules/HometownVisit.js';
export {
  HOMETOWN_REGION_ID, newHomeId, isHomeId, isHometownRegion,
  mpScopedRegionId, mpUnscopeRegionId, mpScopedMapKey, mpScopedWorldKey,
  HOMETOWN_VISITOR_ACTIONS, hometownAllows, hometownBlockReasonKo, claimHometownOwner,
  resolveHometownStay, hometownFallbackReasonKo,
} from './rules/HometownOwnership.js';
export {
  SESSION_WEATHER_SLOT_MS, sessionWeatherKey, encodeWeatherCard, decodeWeatherCard, sharedWeatherKind, quantizeShared,
} from './rules/SessionWeather.js';

// ── 146차 유저 간 거래(공증) · 정보 보기 · 플리마켓 계약 ──
export type {
  MpTradeItem, MpTradeOffer, MpTradePhase, MpTradeState, MpProfile, MarketListing,
} from './types/Multiplayer.js';
export {
  MP_TRADE_PROPOSE_TIMEOUT_MS, MP_TRADE_RANGE_PX, MP_TRADE_MAX_ITEMS, MP_TRADE_REASON_KO,
  MP_TRADE_MAX_QTY, MP_TRADE_MAX_COINS, MP_TRADE_PAYLOAD_MAX_CHARS, sanitizeTradeItems, sanitizeTradeCoins,
} from './types/Multiplayer.js';

// ── 154차 불요리 (화구·용기·연료 · 재료 · 레시피 · 조리 시뮬 · 맛 별 5개) ──
export type {
  CookwareKind, HeatSourceDef, CookwareDef, FuelDef, IngredientKind, IngredientUnit, CookIngredientDef,
  RecipeFamily, RecipeRole, StageTrigger, RecipeIngredientReq, RecipeStageDef, DishVitals, FireRecipeDef,
  HeatLevel, CookContent, CookStatus, CookSessionState, DeployedStove, DishScores, SaltLabel, SugarLabel,
  DishData, DishStars,
} from './types/Cooking.js';
export {
  HEAT_SOURCES, COOKWARES, FUELS, getHeatSource, getCookware, getFuel,
  HEAT_FRAC, HEAT_LABEL_KO, HEAT_LABEL_EN, COOKWARE_KIND_KO, TABLE_GRILL_COOKWARE,
} from './db-schema/CookwareDatabase.js';
export type { CookableItemLike, IngredientMatch } from './db-schema/CookIngredientDatabase.js';
export { COOK_INGREDIENTS, getCookIngredient, ingredientOfItem } from './db-schema/CookIngredientDatabase.js';
export { FIRE_RECIPES, getFireRecipe, recipesForCookware, RECIPE_FAMILY_KO } from './db-schema/FireRecipeDatabase.js';
// 156차 — 불요리 확장 (Recipe ≠ Dish)
export type { SeafoodCookingProfile, FishCookingProfile, CephalopodCookingProfile, ShellfishCookingProfile,
  FoodEffectKind, FoodEffect, FoodEffectDef, FoodBuff, FoodBuffMods, DishQuality, DishIngredientProfile, DishNameModifier, DishResult, DishInstance, DishDiscoveryRecord,
  DishEffectDriver, DishVariantEffectTuning } from './types/Cooking.js';
export { FISH_COOKING_PROFILES, DEFAULT_FISH_COOKING_PROFILE, fishCookingProfileOf, hasFishCookingProfile,
  COOKING_SPECIES_ALIAS, cookingSpeciesId,
  fatnessLabel, textureLabel, fishinessLabel, flavorLabel, brothLabel, cookingWeightBand, WEIGHT_BAND_KO, type CookingWeightBand } from './db-schema/FishCookingProfiles.js';
export { RECIPE_LORE, DISH_VARIANT_LORE, RECIPE_BASE_NAME, DISH_MODIFIER_KO, DISH_MODIFIER_EN, dishBaseName, particleEuro, variantDescription, type RecipeLore,
  RECIPE_VARIANT_DESC, DISH_SPECIES_NAME, DISH_VARIANT_NAME } from './db-schema/RecipeLore.js';
export { FOOD_EFFECT_KIND_KO, RECIPE_EFFECTS, recipeEffectOf } from './db-schema/FoodEffects.js';
export { VARIANT_RECIPES, isVariantRecipe, dishDiscoveryId, parseDishDiscoveryId, dishDiscoveryName, dishVariantCandidates,
  cookSpeciesNames, dishSpeciesName, dishVariantKind, dishDiscoveryIdsFor, allDishVariantLines, type DishVariantKind } from './db-schema/DishDiscovery.js';
export { speciesMainIngredient, forageMainIngredient } from './db-schema/CookIngredientDatabase.js';
export { createDishInstance, dishInstanceValueKrw, dishWeightMult, pickDishModifier, dishEffectScore, scaleDishEffect, fixedDishEffects, type PrimaryIngredientInfo } from './simulation/DishFactory.js';
// 404차 — 음식 효과가 몸에 듣는 규칙(종류마다 하나)
export { addFoodBuff, tickFoodBuffs, foodBuffMagnitude, foodBuffMods, sanitizeFoodBuffs } from './rules/FoodBuffs.js';
export type { AddCheck, CookEnv, CookStepResult, CompositionCheck, SeasonEval, FinishEval } from './simulation/CookingSim.js';
export {
  createCookSession, reqFor, unitsOf, canAddIngredient, fmtUnits, addIngredient, setHeat, flip,
  effectiveHeatW, stepCook, isReady, checkComposition, evalSeason, evalTexture, evalFresh, evalTempAt, evalFinish,
  evaluateSession, finishCook, dishStarsAt, dishValueKrw, dishVitalsMult, dishItemName, produceSummary,
  SALT_LABEL_KO, SALT_LABEL_EN, SUGAR_LABEL_KO, SUGAR_LABEL_EN, STAR_NAME_KO, STAR_NAME_EN,
} from './simulation/CookingSim.js';
export { sashimiStarsAt, sashimiStarPriceMult, sashimiPlateName, sashimiFreshScore, quadBalanceOf,
  SASHIMI_STAR_LABEL_KO, SASHIMI_STAR_LABEL_EN,
  type SashimiPlateMeta, type SashimiStars, type SashimiStarPart, type SashimiStarKey, type SashimiKnifeTier } from './simulation/SashimiQuality.js';
export { FOOD_NUTRITION, DAILY_KCAL, DAILY_WATER_ML, restoreFromNutrition, foodNutritionOf, sashimiNutrition, nutritionLineKo,
  type FoodNutrition } from './db-schema/FoodNutrition.js';
export { objectiveTarget, objectiveHowToKo, nextObjectiveIndex,
  type QuestGuideTarget, type QuestGuideTargetKind, type GuideNames } from './rules/QuestGuide.js';
export { hasBatchim, particle, withParticle, objectiveNominalKo, spokenProgressKo, spokenDoneKo, type SpokenObjective } from './rules/KoreanPhrase.js';
// 237차 — 철 따라 다른 퀘스트 선물(N19-7 정옥선의 남는 모종 · 씨앗)
export { okseonSpareGift, type OkseonSpareGift, type OkseonSpareHave, type QuestGiftItem } from './rules/QuestGifts.js';

// 192차 — 채비 모딩 트리 (원줄 → 매듭 → … 좌→우 확장 · 앞 노드 변경 시 자손 해제)
export type {
  RigPartKind, RigItemView, RigSlotKind, RigNodeType, RigChoiceOption, RigSlotDef, RigKitKind, RigKitDef,
  RigNode, RigTreeState, RigValue, RigSummary, LegacyRigSockets,
} from './simulation/RigTree.js';
export {
  RIG_PART_LABEL, RIG_SLOTS, KIT_DEFS, KIT_ORDER, CARD_TYPES, KNOT_DIRECT, KNOT_SWIVEL, OFF_RECOMMENDED_BIAS,
  newRigTree, nodeFilled, nodeOptional, nodeLabel, childrenOf, descendantsOf, setRigValue, dropMissingItems,
  missingParts, summarize, baitRecommendedFor, treeFromLegacy, rigTreeIsStale, migrateRigTree,   // 258차 — 목줄 중간 · 목줄 끝 갈래
  MULTI_BAIT_BONUS, SAME_BAIT_SYNERGY, DOUBLE_BAIT_BONUS, DOUBLE_BAIT_MAX, CARD_RIG_BITE_BONUS_MAX, CARD_TARGET_BIAS, CARD_HOOKS_MIN, CARD_HOOKS_MAX, FLASHER_ONLY_BITE_MULT, FLASHER_TARGET_SPECIES, baitBiteBonus,
} from './simulation/RigTree.js';

// 203차 — 타이틀(칭호) 히든 업적
export type { TitleRarity, TitleStatKey, TitleEffectKind, TitleDef, TitleReq, TitleStats, TitleModifiers } from './types/Titles.js';
export {
  TITLE_DATABASE, TITLE_EFFECT_SCALE, TITLE_RARITY_LABEL_KO,
  getTitleById, titleEffectValue, titleEffectLabelKo, titleModifiers, titleBiteMultAt, titlesNewlyEarned,
  isTitleNightHour, isTitleDawnHour, trophyPointsOf, titleConditionMet, TITLE_STAT_LABEL_KO, titleConditionLabelKo,
} from './db-schema/TitleDatabase.js';

// 213차 — 잠 규칙(잘 수 있는 때 · 부분 수면 · 오프라인 = 잠)
export type { SleepGateInput, SleepGate, DayPart } from './types/Sleep.js';
export { canSleep, sleepFraction, applyPartialSleep, offlineCountsAsSleep, dayPartOf } from './simulation/SleepRules.js';
export type { NpcRoutineKind, NpcShift, NpcRoutineDef, NpcWhere, NpcHomeReason, NpcWhereabouts } from './types/NpcRoutine.js';
export { NPC_ROUTINES, STORY_NPC_ROUTINE, routineOfNpc } from './db-schema/NpcRoutines.js';
export { npcWhereabouts, routinePostMinutes } from './simulation/NpcRoutine.js';

// 235차 — 텃밭 농사(실제 시간 · 실제 계절 · 시설 상한 · 시들 뿐 죽지 않는다)
export type {
  CropCategory, CropSpeedClass, CropRarity, CropGrade, CropStartKind, FarmSite, FarmFacility, CropStart, CropHarvest,
  CropInterim, CropRequirement, CropPrice, CropDef, FarmCellState, FarmPlotState, FarmEnv, FarmClimate, FarmPlantCtx, FarmHarvestResult,
  CropDifficulty, CropCare, CropVariant, CropPack,
  CropDisease, CropDiseaseState, CareTaskId, CareWorkKind, CareTaskDef, CropCarePlan, DiseaseDef,
  // 247차 — 재배 요소(물 양 · 품 · 도구 · 거둔 뒤 밭 손질 · 철 · 늘리기)
  WaterAmount, OverwaterHarm, HarvestBy, FieldProcessDef, OffTimingKind, CropPropagation, CropCultivation, FieldProcessStage, FarmLaborAction,
  // 284차 — 무게 수확물 봉지 · 부산물
  CropBag, CropByproduct, ByproductUse,
} from './types/Farming.js';
export {
  CROP_DATABASE, CROP_DIFFICULTY, getCrop, cropStartOfItem, cropOfProduce, isFarmProduce,
  SAVED_SEED_TAIL, savedSeedItemId, isSavedSeedId,
  LOCAL_SEED_SEP, localSeedItemId, parseLocalSeedId,   // 403차 — 그 고장 씨앗
  PRODUCE_GRADE_SUFFIX, produceItemId, parseProduceId,
  FARM_SUPPLIES, getFarmSupply, supplyOfFacility,
  // 243차 — 포장(낱개 → 팩)
  FARM_PACK_CONTAINER, isProducePack, packOfLoose, looseOfPack, legacyPackItemId,
  // 284차 — 무게(g) 수확물 · 봉지 담기 · 옛 단위 이전 · 부산물
  FARM_BAG_CONTAINER, produceUnitG, bagsOfLoose, looseOfBag, isProduceBag, legacyUnitGrams, byproductOf,
} from './db-schema/CropDatabase.js';
// 284차 — 밭 부산물(깻대 · 콩대 · 보릿짚 · 옥수숫대 · 검불 · 폐배지 · 깻묵) · 방앗간
export { FARM_RESIDUES, farmResidueDef, mulchResidues } from './db-schema/FarmResidues.js';
export type { FarmResidueDef } from './db-schema/FarmResidues.js';
export {
  OIL_BOTTLE_SIZES, MILL_TUNING, SPOON_ML, OIL_BOTTLES, oilBottleDef, OILCAKE_ID, MILL_SERVICES, millService, oilQuote, grindQuote, maxBottles, millStepG,
} from './rules/OilMill.js';
export type { OilBottleMl, MillServiceId, OilBottleDef, MillServiceDef, MillQuote } from './rules/OilMill.js';
// 285차 — 나물 볶음 주재료별 이름
export { NAMUL_VEG, NAMUL_PERILLA_TAIL, NAMUL_PERILLA_EFFECT_MULT, namulVariantIds, parseNamulVariant, namulVariantOf } from './db-schema/NamulDishes.js';
export type { NamulVegDef } from './db-schema/NamulDishes.js';
// 285차 — 갈무리(건조 걸대 · 장독)
export {
  CURE_RECIPES, CURE_TUNING, CURE_STATION_FACILITY, CURE_STATION_LABEL, cureRecipe, cureRecipesAt, cureReadyAt, cureLeftKo, cureLeftEn,
  CURE_ITEMS, cureItem,
} from './rules/HomeCure.js';
export type { CureStation, CureInputDef, CureRecipeDef, CureItemDef } from './rules/HomeCure.js';
export type { FarmSupplyDef } from './db-schema/CropDatabase.js';
export { variantsOf, baseCropOf, variantUnlockKo } from './db-schema/CropDatabase.js';
// 241차 — 날로 먹기(수확물 · 조각 · 영양)
export {
  CROP_RAW_EAT, CROP_NO_RAW, PIECE_SUFFIX, pieceItemId, rawEatStatus, isPieceItemId, RAW_EAT_ITEM_IDS, allProduceBaseIds, rawEatLineKo,
  biteNutrition,
} from './db-schema/CropRawEatDatabase.js';
export type { RawEatDef, NoRawDef, RawEatStatus } from './db-schema/CropRawEatDatabase.js';
export {
  FARM_COLS, FARM_ROWS, FARM_CELLS, FARM_CELL_TILES, INDOOR_SLOTS, FARM_TUNING, kstMonthOf, kstDayIndex, climateRainAt, newFarmCell, newFarmPlot,
  startOf, gradeOf, GRADE_KO, GRADE_EN, cellReady, interimOpen, seasonFactor, speedMultOf, likesShade, cellDays, advanceCell, advancePlot,
  tillCell, compostCell, waterCell, monthRangeKo, canPlant, plantCell, clearCell, harvestCell, interimHarvestCell, cellStage,
  daysToNextHarvest, producePriceShock, producePrice, cropDailyValue, farmPlotCap, rentedPlotCount, producePriceBase, roundWon,
  CROP_TIER_KO, CROP_TIER_EN, CROP_CARE_KO, CROP_CARE_EN, cropTier, tierGate, cropGate, cropGateBlock,
} from './simulation/FarmSim.js';
export type { PlantCheck, HarvestSkills, FarmCellStage } from './simulation/FarmSim.js';
export { harvestPreview } from './simulation/FarmSim.js';
// 247차 — 재배 요소: 저절로 난 싹 · 모종 꺼내기 · 밭 손질 · 포기 나누기 · 산채 모종 들어오는 날
export {
  wildUnknown, pullSeedlings, processStageOf, processHoursLeft, startFieldProcess, finishFieldProcess, divideBlockKo, divideCell, rareArrivalInDays,
  seedSaveBlockKo, saveSeedsCell, seedPacketsFromGrain, applySavedSeed, SAVED_SEED_TUNING,
  rollByproducts,
} from './simulation/FarmSim.js';
export {
  SICKLE_ID, HARVEST_SCISSORS_ID, FORK_ID, TROWEL_ID, FLAIL_ID, WINNOW_ID, GLOVES_ID, CULTIVATION_TUNING, FARM_LABOR, FARM_SECONDS,
  WATER_AMOUNT_KO, WATER_AMOUNT_EN, OVERWATER_KO, OVERWATER_EN, FEED_KO, FEED_EN, HARVEST_BY_KO, HARVEST_BY_EN, OFF_TIMING_KO, OFF_TIMING_EN,
  PROCESS_FIRST_KO, PROCESS_FIRST_EN, PROCESS_LAST_KO, PROCESS_LAST_EN, LABOR_KO, LABOR_EN, CROP_CULTIVATION, cultivationOf,
  harvestToolEval, plantToolEval, processLastToolEval, laborOf, laborVector, tooTiredKo, wateredMoisture, waterBandOf, moistureStateOf,
  MOISTURE_STATE_KO, MOISTURE_STATE_EN, offTimingOf, WILD_SPROUTS, WILD_TUNING, pickWildSprout, RARE_ARRIVAL_EVERY, TOOL_NAME_KO, TOOL_NAME_EN,
  waterLineKo, waterLineEn, toolLineKo, toolLineEn, processLineKo, processLineEn, timingLineKo, timingLineEn, laborLineKo, laborLineEn,
  propagateLineKo, propagateLineEn,
} from './db-schema/CropCultivationDatabase.js';
export type { ToolEval, WildSproutDef, MoistureState } from './db-schema/CropCultivationDatabase.js';
// 238차 — 관리 작업 · 병해 3종 · 육묘 · 서리 · 익는 단계 / 245차 — 작물 84종 · 병해충 16종
export {
  CARE_TASK_KO, CARE_TASK_EN, CARE_WORK_KO, CARE_WORK_EN, DISEASE_KO, DISEASE_EN, DISEASE_SYMPTOM_KO, DISEASE_SYMPTOM_EN,
  DISEASE_CONTROL_KO, DISEASE_CONTROL_EN, TRAY_ID, STAKE_ID, TWINE_ID, MULCH_ID, FERT_ID, FUNGICIDE_ID, PHOSPHITE_ID, CALCIUM_ID, INSECTICIDE_ID,
  NURSERY_PLAN, CROP_CARE_PLANS, DISEASE_SEASON, RISK_SEASON, carePlanOf, hasCarePlan, carePlanSummaryKo,
  // 245차 — 작물 84종의 일 · 병해충 16종 · 새 자재
  DISEASE_DEFS, PREVENT_LEAD_MONTHS, carePlanSummaryEn, riskMonthsOf, taskWhenKo, taskWhenEn, monthRuns, monthsKo, monthsEn, diseaseOnsetKo,
  STEVIA_ID, FARM_HOMI_ID, NET_ID, BIRD_NET_ID, FLEECE_ID, STRAW_ID, TRELLIS_ID, PEAT_ID, SHEARS_ID,
  // 284차 — 보릿짚 짚 덮기 · 순지르기에서 딴 깻순
  BARLEY_STRAW_ID, PERILLA_SHOOT_ID,
  // 247차 — 거둔 뒤 밭 손질의 작업 장면
  PROCESS_WORK_DEFS,
} from './db-schema/CropCareDatabase.js';
export {
  CARE_TUNING, lastFrostDayIndex, firstFrostDayIndex, isRiskSeason, frostBlockKo, planOfCell, cellDay, cellDiseases, careStatusOf,
  careStatusList, careDue, inEstablishment, doCare, skipExpiredRounds, dailyCare, establishHour, diseaseYieldMult, ripeStageOf,
  RIPE_STAGE_KO, RIPE_STAGE_EN, perPlantYield,
  // 245차 — 달력 구간 · 여러해살이 작기
  windowKeyAt, lastEndedWindow, daysUntilWindow, resetCareCycle, careTierScale, settleCareRounds,
} from './simulation/CropCareSim.js';
export type { CareStatusKind, CareStatus, CareResult, DailyCareReport, RipeStage } from './simulation/CropCareSim.js';
// ── 농산물 실시간 시세(KAMIS 하루치 스냅샷) — 236차 ──
export type { KamisPriceRow, ProduceMarketSnapshot } from './rules/ProduceMarket.js';
export {
  KAMIS_CROP_ITEMS, PRODUCE_MARKET_TUNING, isProduceMarketSnapshot, snapshotAgeDays, kamisRatioOf,
  setProduceMarket, produceMarketRatio, produceMarketInfo,
} from './rules/ProduceMarket.js';
// 294차 — 지역 특산물
export { REGIONAL_SPECIALTIES, specialtyOf, specialtyInSeason, specialtyPriceMult, specialtySellMult, SPECIALTY_AWAY_MULT, specialtiesOfRegion, specialtyRegionsOf } from './db-schema/RegionalSpecialty.js';
// 295차 — 지역 가공대
export { PROCESSED_ITEMS, PROCESS_RECIPES, processRecipe, processRecipesOf, processedItem, processQuote } from './rules/RegionalProcessing.js';
export type { ProcessRecipeDef, ProcessInputDef, ProcessedItemDef, ProcessQuote } from './rules/RegionalProcessing.js';
export type { RegionalSpecialtyDef, SpecialtyKind } from './db-schema/RegionalSpecialty.js';
// 300차 — 지역 텃밭 1단계(그 고장 종묘사에서 빌리는 밭 한 구획)
export {
  REGIONAL_PLOT_OFFERS, regionalPlotOffer, REGIONAL_PLOT_PREFIX, regionalPlotId, isRegionalPlotId, regionOfRegionalPlot,
  PLOT_RENT_PERIOD_MS, newPlotContract, plotRentDueWeeks, settlePlotRent, validateRegionalPlotOffers,
  PLOT_RENT_RULES, plotRentStage, plotRentDryAtMs, plotRentSeizeAtMs, plotRentRemindDue,   // 403차
  REGIONAL_FARM_CLIMATES, farmClimateOf, localSeedOffers, harvestOriginOf,   // 403차
} from './db-schema/RegionalPlots.js';
export type { RegionalPlotOffer, RegionalPlotContract, PlotRentSettle, PlotRentStage, LocalSeedOffer } from './db-schema/RegionalPlots.js';

// 297차 — 인물 선물 선호
export type { GiftReaction, GiftKind, GiftTag, GiftItemView, NpcGiftPrefDef, GiftLog } from './types/Gift.js';
export { NPC_GIFT_PREFS, giftPrefOf, giftHomeRegionOf, GIFT_PREF_NPC_COUNT } from './db-schema/NpcGiftPrefs.js';
export { GIFT_AFFINITY, GIFT_DAILY_CAP, GIFT_REACTION_LABEL, GIFT_AGAIN_LINE, GIFT_GENERIC_LINES, giftReaction, giftLine, giftTitleGoals, canGiftToday, validateGiftPrefs } from './rules/Gifts.js';

// 324차 — 가방 무게 · 과적 4단계
export {
  itemUnitWeightG, itemStackWeightG, carriedWeightG, encumbranceOf, ENCUMBRANCE_LABEL, carryWeightText, haulFeeWon,
  weightFromNameG, lineDiameterMm, lineMassG, reelWeightG,
  type CarryWeightItem, type Encumbrance, type EncumbranceStage,
} from './rules/CarryWeight.js';
// 356차 — 들꽃(바닷가 들꽃 8종 · 군락 · 개화 · 꺾기)
export type { FlowerSpotKind, FlowerPickMode, FloraClimateZone, WildFlowerSpecies, FlowerPlantLook, FlowerCluster } from './types/Flora.js';
export { WILD_FLOWER_DATABASE, wildFlowerOf, isWildFlowerItem } from './db-schema/WildFlowerDatabase.js';
export {
  FLORA_NORMAL_C, floraZoneOf, kstParts as floraKstParts, doyOf, normalTempC, updateWarmthAnomaly, bloomShiftDays, bloomPhase, floraHash01,
  plantLook, isFloraStorm, flowersFor, placeFlowerClusters,
} from './simulation/FloraEngine.js';
export type { BloomPhase, PlantLookInput, FloraCandidate, PlaceFlowerOpts } from './simulation/FloraEngine.js';
// 356 C — 꽃 선물(인물 꽃 취향 · 꽃다발 · 압화)
export type { FlowerDislikeWhy, NpcFlowerPrefDef } from './types/Gift.js';
export { NPC_FLOWER_PREFS, flowerPrefOf } from './db-schema/NpcFlowerPrefs.js';
export { flowerGiftOf, flowerGiftReaction, BOUQUET_AFFINITY_MULT, FLOWER_NEUTRAL_LINE } from './rules/FlowerGifts.js';
export type { FlowerGiftForm, FlowerGiftResult } from './rules/FlowerGifts.js';
// 356 C — 보이지 않는 운(카르마)
export {
  LANDING_NETS, GAFFS, landingNetSpecOf, gaffSpecOf, hoopRatedKg, netPoleBreakChance, NET_TEETH_SPECIES, netTearChance,
  NET_TORN_SLIP_CHANCE, LANDING_DRAW_SEC, gaffSellMult, gaffReleaseSurvival,
} from './rules/LandingGear.js';
export type { LandingGrade, NetMesh, LandingNetSpec, GaffSpec, GaffMark } from './rules/LandingGear.js';
export { KARMA_DELTA, KARMA_NIGHT_DECAY, KARMA_MAX, KARMA_HINT_AT, karmaAdd, karmaAfterNights, karmaKindsForDay, karmaMults, karmaHint } from './rules/Karma.js';
export type { KarmaSource, KarmaEffectKind } from './rules/Karma.js';
export * from './simulation/TetrapodHazard.js';
export * from './simulation/WindowLights.js';
export * from './simulation/WaveField.js';
// 364차 — 반려동물(고양이 10 · 강아지 12 · 스탯 다섯 · 나이 · 성격 · 욕구 점수)
export type {
  PetSpecies, PetBreedId, PetSizeClass, PetRoute, PetCoatPattern, PetEarShape, PetTailShape, PetBody, PetCoat, PetBreed,
  PetStatKey, PetStats, PetPersonality, PetGrowth, PetSickness, PetState, PetBoarded, PetHousehold, PetActionId, PetWeather, PetContext, PetActionScore,
  PetCommand, PetFoodKind, PetFoodItemLike, PetFoodVerdict, StrayCatState, ShelterAnimal, RescueDogState,
  HarnessShape, HarnessSize, PetWalkGear,
} from './types/Pets.js';
export { PET_BREEDS, PET_BREED_IDS, petBreed, breedsOf } from './db-schema/PetDatabase.js';
export * from './simulation/PetSim.js';
// 365차 — 반려동물 돌봄(먹이 · 한 끼 g · 놀이 · 털 손질 · 훈련 · 화장실 · 도움 효과 · 길고양이)
export * from './simulation/PetCare.js';
export * from './simulation/PetClinic.js';
export * from './simulation/PetLateBreeds.js';
export * from './simulation/PetWalk.js';

// 369 — 대를 들고 뛰다 생기는 초릿대 사고
export {
  nextRigStow, isCarryJolt, carryTangleChance, carryHeavyHitChance, carryImpactChance, carryImpactFault,
  wrappedCastSnapChance, carryWindAccel,
} from './simulation/RodCarry.js';
// 370차 — 식당 갈래 · 손님 북적임
export type { DineStyle, DineStyleDef, DineTable, DineCrowdEnv } from './types/Dine.js';
export { DINE_STYLES, DINE_STYLE_IDS, dineStyleFromName, dineIsOld, dineTableOf, dineIsOpen } from './db-schema/DineStyles.js';
export { dineOccupancy, dineArrivalPerMin, dineInitialGuests, dineStayMinutes } from './simulation/DineCrowd.js';
// 373 D — 잡은 고기 기록(성향 · 바늘 자리) · 신발 미끄럼 · 단속 · 젖음
export * from './rules/FishingRecord373d.js';

// 378차(F08) — 바닥 질 셋(바위 · 모래 · 진흙)
export { AREA_MUD_SHARE, mudShareOf, softBottomKindAt, BOTTOM_PATCH_M, intertidalKindAt, INTERTIDAL_SEED_BANDS, INTERTIDAL_PATCH_TILES, type BottomKind } from './rules/BottomSubstrate.js';
export { softBottomFit, rollFishLength } from './simulation/FishSpawningOracle.js';
// 380차 — 국립해양조사원 조석 예보 · 물가 띠
export {
  KHOA_TIDE_STATIONS, FALLBACK_TIDE_RANGE_CM, INTERTIDAL_STEP_CAP, TIDE_CM_PER_STEP,
  parseKstStamp, kstDateKey, parseTideHighLowJson, tideLevelAt, intertidalSteps, intertidalStepCap, tideExposureSteps, fallbackTideLevel,
  type TideStation, type TideExtreme, type TideLevelNow,
} from './rules/TideForecast.js';
// 403차 — 지역 빌린 밭 필드 자리
export { pickRegionalPlotSpot } from './simulation/RegionalPlotSpot.js';
export type { PlotSpotOpts } from './simulation/RegionalPlotSpot.js';
// 405 — 밑밥 주걱 · 한 통의 양 · 잡어 떼 · 406 던지기(힘 · 근력 · 민첩 · 점도 · 투척 형태)
export type { ChumScoopSpec, ZakoSwarm, ChumMixState, ChumThrowForm, ChumThrowInput, ChumThrowPiece, ChumThrowResult, ChumSqueeze, ChumTypeTraits, ChumRecipe, ChumRecipeSource } from './rules/ChumGear.js';
export {
  CHUM_SCOOPS, CHUM_SCOOP_BASIC_ID, CHUM_THROW_COOLDOWN_S, CHUM_LADLE_COST, CHUM_LADLES_BY_ITEM, CHUM_LADLES_BY_KIND,
  CHUM_SYNC_GLOW, ZAKO_DEPTH_M, CHUM_FAR_M, CHUM_THROW_MAX_M, CHUM_CHARGE_S, CHUM_OVERHOLD_S, CHUM_OVERHOLD_FULL_S,
  CHUM_BASE_STRENGTH, CHUM_BASE_DEXTERITY, CHUM_WATER_IDEAL, CHUM_DRY_MIN_PER_LEVEL,
  chumScoopSpec, pickChumScoop, chumLadlesOf, chumTubLadles,
  chumChargeOf, anglerDexterity, chumStrengthMult, chumDexterityScatterMult, chumThrowDistance,
  chumDriedWater, chumMixCohesion, chumThrowPlan, chumParcelFromPiece,
  chumSqueezeResult, chumMixProfile, CHUM_RECIPES,
  newZakoSwarm, zakoPresence, stepZakoSwarm, zakoStealHazard,
} from './rules/ChumGear.js';
// 412 — 잡은 것 한 마리의 꼴(통마다 같은 한 벌)
export { catchTagsOf, catchFishOf } from './types/CatchFish.js';
export type { CatchFish, CatchTags } from './types/CatchFish.js';
// 412 — 보관 수조의 하루
export {
  LIVE_TANK_SPEC_ID, TANK_SIDES, tankSideCap, tankMaxCm, dividerOutBlock, dividerInBlock, takeDividerOut, putDividerIn, createTank, readTank, tankLoadKg, tankClashOn, tankBlock, pickTankSide, tankLotOf, addToTank, moveTankSide,
  tankFleshLoss, tankWeightG, takeFromTank, firstNightRisk, advanceTank,
} from './simulation/LiveTank.js';
export type { TankBlock, TankNight } from './simulation/LiveTank.js';
// 413 — 주민 반응 1단계: 크기 기준 · 기록지 도장 · 소식 장부 · 대사
export { catchMark, catchStampOf, catchRankRow, sizeWordKo, type CatchMark, type CatchStamp } from './rules/CatchRank.js';
export {
  newTownNewsBook, readTownNewsBook, enterTown, newsOf, addNews, addDeed, noteCast, noteLanded, spokenFish, newsToTell, tellNews, streetNews, type TownNews, type TownNewsBook,
} from './rules/TownNews.js';
export { TOWN_NEWS_VOICES } from './db-schema/TownNewsLines.js';
export {
  newTownAskBook, readTownAskBook, offerAsk, answerAsk, noteAskCatch, closeAsk, askState, askSleepsLeft, askOfferLines, askRemindLines, askEndLine, fillAskLine, nextFishTip,
  type TownAsk, type TownAskBook, type TownAskState,
} from './rules/TownAsk.js';
export { TOWN_ASKERS, type TownLine } from './db-schema/TownAskLines.js';
export { NPC_IDLE } from './db-schema/NpcIdleLines.js';
