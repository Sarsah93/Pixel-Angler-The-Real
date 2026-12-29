/**
 * @file RegionFieldScene.ts
 * @description 지역 상세 탑다운 필드 씬 — 실제 지형 지도 기반 타일맵
 *
 * `tools/build_region_maps.py`가 실제 지형 지도(PNG)를 색상 분류해 생성한
 * 타일 그리드 JSON(`public/data/<region>/<mapId>.json`)을 로드하여
 * 2D 픽셀 탑다운 필드로 렌더링한다.
 *
 * 핵심 기능:
 *  - 지형 타일 렌더링 (바다/육지/건물/잔디) — RenderTexture로 1회 베이킹
 *  - 충돌: 바다·건물 타일은 이동 불가 (병합된 정적 바디)
 *  - 맵 간 엣지 전환: 그래프(`SOKCHO_MAP_GRAPH`) 연결에 따라 인접 맵으로 이동
 *  - 바다 인접 시 낚시 캐스팅 액션 (좌클릭 차지 → 캐스팅 연출)
 *  - POI 마커 표시 및 근접 상호작용 힌트 (세부 구현 추후)
 *
 * 씬 전환: WorldMapScene에서 진입, ESC로 복귀 (top-level 씬).
 * 맵 이동은 scene.restart(데이터 전달) 방식.
 */

import { learnAtTackleShop, learnChumRecipe } from '../store/ChumRecipeBook.js';   // 407
import Phaser from 'phaser';
import { Y_SORT, setYSortTile } from './field/YSort.js';
import { VOX_SEQ } from '../vox/VoxChar.js';
import { StrayCatField, STRAY_BREED, STRAY_AGE_MONTHS } from './field/StrayCatField.js';   // 365차 — 첫 고양이 이야기
import { PET_ITEMS, takeFromPack } from '../data/PetItems.js';
import { buildFp3dStage, fp3dBearing, FRACTURE_NO_FISHING_KO, type Fp3dStage } from '@tra/core';   // 373 3D 1인칭 무대 · 373 E 골절
import { getAreaSnagRiskMult, CHUM_BASE_STRENGTH } from '@tra/core';   // 408차 통발 — 바위 몫 · 근력
import { DINE_STYLES, dineStyleFromName, dineTableOf, dineInitialGuests, dineArrivalPerMin, dineStayMinutes, toKstDate, type DineCrowdEnv } from '@tra/core';   // 370차 식당 갈래
import { dineGoodsLine, SHELLGRILL_TABLE_FEE } from '../data/DineMenus.js';
import { cookCornerTemplate } from '../data/CookItems.js';
import { createPet, feedStrayCat, strayFedToday, petFoodVerdict, particle, keeperOfNpc, newRescueDog, kstDayIndex, isRegionOpenAtChapter, type LateStoryDef } from '@tra/core';
import { UmbrellaDrips } from './field/UmbrellaDrips.js';
import { RodDangle, playerDangleKind, type DangleKind } from './field/RodDangle.js';
import { RodCastView, simToScreen, type CastSimDraw, type RodCastFrame } from './field/RodCastView.js';
import { CastPreview, type PreviewAt } from './field/CastPreview.js';
import { signboardTexture, SIGNBOARD, prerenderPick, propSwayTextures, swayFrame } from './field/PropArt.js';
import { PRERENDER_BUILDINGS } from '../data/PrerenderBuildingArt.js';
import { homeRoadColor, placeHomeYardDecor } from './field/HomeYardDecor.js';
import { townGroundColor, townNoise, type TownDesign } from './field/TownArt.js';
import { designEnabled, designBuildings, designPois, designRoads, designMiniColor, designHomeDoors, designOverpasses, BARRIER_REGIONS, osmStepCells, type RegionBarriers } from './field/TownDesignData.js';
import {
  CHAR_CELL, CHAR_FISH, CHAR_FOOT_Y, CHAR_SCALE, characterOf, type CharRole, type CharDir,
  isFieldActive, type MpActivity, mpTimeSlot, mpWorldSeed,
  MP_TRADE_RANGE_PX, MP_TRADE_REASON_KO, type MpTradeState, type MpProfile, type MpPeer,
  // 149차 — 구멍치기(테트라포드·사석 틈)
  type HoleSpotInfo, type StorySpotKind, type FootingKind,
  holeKindOfBreakwaterClass, evaluateHoleSpot, holeSlipChance, holeGearWarning,
  STAIR_DIR_LABEL,
  getTitleById,
  activeFestivalsOfRegion, FESTIVAL_PEAK_CROWD,   // 298차 — 축제
  pruneRoads, vehicleBudget,   // 301차 — 도로망 정리(토막 · 바다 위 도로 빼기 · 차량 예산)
  brandOfShopName,   // 359(2) — 옷 브랜드 매장
  retrieveTension, rodTipDeflection, lureWobbleOf, type RetrieveRigKind, type RetrieveMedium, type RetrieveBottom,   // 371(3) 회수 처짐
} from '@tra/core';
import { openContextMenu } from '../ui/ContextMenu.js';
import { PeerInfoPanel } from '../ui/PeerInfoPanel.js';
import { TradePanel } from '../ui/TradePanel.js';
import { CharacterSprite, ensureCharSheet, charFrameName, retextureOnVox, charDepthAt } from '../ui/CharacterSprite.js';
import { NuisanceField } from '../ui/NuisanceField.js';
import { planBuildingUnits, drawBuildingUnit, packUnits, labelBuildingComps, unitBodyRects, pointInPoly, doorEdgeOf, doorPointsOf, type BuildingUnit } from './field/BuildingArt.js';
import type { MarineNuisance } from '@tra/core';
// 288차 — dev 콘솔 「해루질 놀이 바로 시작」
import { getCreatureById, creatureTools, forageLossLineKo, FORAGE_TOOL_LABEL, rollForageHarvest, forageImageSizeScale, rodFishingClosure, type LiveTie } from '@tra/core';
import { DevHooks, isAllRegionsOpen } from '../dev/DevMode.js';
import { RegionLight, RegionBuilding,
  REGION_MAP_GRAPHS,
  getRegionMapNode,
  OPPOSITE_EDGE,
  TERRAIN_BY_CHAR,
  RegionMapData,
  RegionMapGraph,
  RegionMapNode,
  RegionTerrain,
  EdgeDir,
  CastFlightSim, castBodyOf, lineDiaMmOf, castDriveMs, castSwungTo, assistedReleaseOff, castWindowMs, castLandingSteps,
  type CastSimSetup, type V3,
  CastProjectile,
  CAST_STYLES,
  castTheta,
  castStyleOf,
  castSpecFor,
  chargePowerAt,
  swingThetaAt,
  swingTotalMs,
  swingReleaseAtMs,
  evaluateCastTrigger,
  threeQuarterSkill,
  CAST_FORMS,
  type CastForm,
  reelLookOf,
  type CastStyleSpec,
  type CastReleaseResult,
  WindVector,
  DEFAULT_ANGLER_STATS,
  computeZoneMaxDepth,
  RegionDepthProfile,
  depthAtDistance,
  findDepthAnchor,
  kstHour, kstHourFloat,
  calculateTideInfo, mudShareOf, intertidalStepCap, intertidalSteps, tideExposureSteps, FALLBACK_TIDE_RANGE_CM,
  computeFeedingActivity,
  tideFlowStateAt,
  feedingRegionProfileOf,
  MapObject,
  effectiveObjects,
  canPlaceAt,
  PLACEMENT_DEFS,
  PlacementDef,
  HOMETOWN_OBJECTS,
  HOMETOWN_SPAWN,
  RegionMeta,
  RegionPoi,
  RegionRoad,
  RegionPatch, RegionOverpass,
  SeamlessRegionDef,
  seamlessRegionOf, SEAMLESS_AREA_REGIONS,
  getRegionAreaNodes,
  getStatusEffect,
  computeCastWeather, castScatterRadius, applyCastScatter, castWeatherLabelKo, kstParts,
  sharedWeatherKind, quantizeShared,
  rodLoadState, rodTipSnapChance, reelFitsRod, rodFitsHole,
  nextRigStow, isCarryJolt, carryTangleChance, carryHeavyHitChance, carryImpactChance, carryImpactFault,   // 369 대 들고 뛰기
  wrappedCastSnapChance, gearQualityMult, gearCastDistMult, type CarryImpact,
  reelHoldsLine, reelLineCapacityM, rodLineFit, rodDragFit, lineHoOf, isPeLine,   // 324차 — 줄 · 릴 · 대 궁합
  carryWeightText,
  FARM_TUNING,
  type CastWeatherEffect,
  type VitalsActivity,
} from '@tra/core';
import { SeamlessChunks, type OccluderObj, PROP_DEFS, propFootprint, mapArtScale, type PropDef } from './SeamlessChunks.js';
import { ForageGamePanel } from '../ui/ForageGamePanel.js';
import { CoopWorkPanel, type CoopWorkResult } from '../ui/CoopWorkPanel.js';   // 389차 — 공동작업 놀이
import { FloraSystem } from './field/FloraSystem.js';   // 356차 — 들꽃
import { FloraStore } from '../store/FloraStore.js';
import { ForageSystem, devGrantForage } from './field/ForageSystem.js';
import { TownTalk } from './field/TownTalk.js';
import { TownNewsStore } from '../store/TownNewsStore.js';
import { AmbientNpcSystem, StoryNpcActor, NPC_PACE, type NpcFieldHost } from './field/FieldNpcSystem.js';
import { TrapFieldSystem, type TrapPeekResult } from './field/TrapFieldSystem.js';
import { TrapPeekPanel } from '../ui/TrapPeekPanel.js';   // 408(2) — 걷어 올린 통발을 작은 3D 창에서 돌려 보며 고른다
import { TrapDeployPanel } from '../ui/TrapDeployPanel.js';
import { ShoreStones } from './field/ShoreStones.js';
import { LiveNetField } from './field/LiveNetField.js';   // 410
import { LiveTankField } from './field/LiveTankField.js';   // 412
import { LiveTankPanel } from '../ui/LiveTankPanel.js';
import { LiveTankStore } from '../store/LiveTankStore.js';
import { LiveWellPanel } from '../ui/LiveWellPanel.js';
import { LiveWellStore } from '../store/LiveWellStore.js';
import { StoveFieldSystem } from './field/StoveFieldSystem.js';
import { RodHolderSystem, type ParkRequest } from './field/RodHolderSystem.js';
import { RodHolderWindows, registerHolderSnap, type HolderSnap } from './field/RodHolderWindows.js';
import type { ParkedRodSave } from '../store/GameState.js';
import { StoveDeployPanel } from '../ui/StoveDeployPanel.js';
import { CookingPanel } from '../ui/CookingPanel.js';
import { CookingStore, TABLE_GRILL_ID } from '../store/CookingStore.js';
import { CraftingStore } from '../store/CraftingStore.js';
import { CraftResultDialog } from '../ui/CraftResultDialog.js';
import { LicensePanel } from '../ui/LicensePanel.js';
import { SkillTreePanel } from '../ui/SkillTreePanel.js';
import { JournalPanel } from '../ui/JournalPanel.js';
import { addPixelIcon } from '../ui/PixelIcon.js';
import { FarmPanel } from '../ui/FarmPanel.js';
import { FarmFieldSystem, type FarmPlotLayout } from './field/FarmFieldSystem.js';
import { bakeTexture, drawPlotBase } from './field/FarmCellArt.js';   // 401차 — 텃밭 바탕 1px
import { worldLabelStyle } from '../ui/WorldLabel.js';
import { DeliveryDrops } from './field/DeliveryDrops.js';
import { FarmStore, createFarmViewStore, type FarmStoreImpl } from '../store/FarmStore.js';
import { RegionalPlotStore } from '../store/RegionalPlotStore.js';   // 300차 — 지역 빌린 밭
import type { MiniMarker, QuestTrackerEntry } from '../ui/RegionHud.js';
import { TextInput } from '../ui/TextInput.js';
import { MonologuePanel, OPENING_MONOLOGUE } from '../ui/MonologuePanel.js';
import { RescuePupField } from './field/RescuePupField.js';
import { WalkDogField, PasserbyDogs, leashHandPx, type ScentTarget } from './field/WalkDogField.js';   // 368차 — 산책 동행
import {
  lostFindsOfDay, coinPouchWon, SCENT_JOBS, scentJobSeed, POOP_WITNESS_M, POOP_LEFT_AFFINITY, WARY_NEIGHBORS, WARY_WALK_AFFINITY,
  PET_POOP_BAGS_ID, seededRandom, canUnleash, walkHashStr,
} from '@tra/core';
import { openVetDesk, openShelter, placeShelterAnimals, placeBoardedPets, type VetHost } from '../ui/VetDesk.js';
import { GuideTour, maybeStartTour, tourSeen, type TourOptions } from '../ui/GuideTour.js';
import { PrologueCoach, type CoachStage } from '../ui/PrologueCoach.js';
import {
  prologueKeyAllowed, markPrologue, syncPrologue, prologueRunning, prologueStepDone,
  noteProloguePurchase, notePrologueSale, PROLOGUE_PHOTO_ID,
  inPrologue, PROLOGUE_BUY_KINDS, PROLOGUE_BUY_LABEL, prologueProtects, buyKindOf, prologueHeavySinker, PROLOGUE_SINKER_HO, PROLOGUE_SINKER_G,
} from '../store/Prologue.js';
import { repairQuestItems, iceCrateNeeded } from '../store/QuestItemGuard.js';
import { DialoguePanel, type DialogueSceneRequest } from '../ui/DialoguePanel.js';
import { ProfFeed } from './field/ProfFeed.js';   // 399
import { AffinityHearts, labelHeartAnchor } from './field/AffinityHeart.js';   // 399(2) · 399(3)
import { showRewardCard } from '../ui/RewardCard.js';
import { GuideRoute, type GuideTarget } from './field/GuideRoute.js';
import { ensureQuestNoteTextures, questNoteOrigin, QUEST_NOTE_STACK_KEY, QUEST_NOTE_KEY, QUEST_NOTE_H, QUEST_NOTE_PIN_Y, QUEST_NOTE_DEPTH, type QuestNoteKind } from './field/QuestNote.js';
import { GeneralMeetingPanel } from '../ui/GeneralMeetingPanel.js';
import { StoryStore } from '../store/StoryStore.js';
import { storyActionScene, storyActionSpec, auditStoryActionOrigins } from '../store/StoryActionRegistry.js';
import { actionStepGuide } from '../data/ActionGuide.js';
import { QUEST_REWARD_ITEMS } from '../data/QuestRewardItems.js';
import { questSceneFor, type SceneExtra } from '../data/QuestScenes.js';
import { isProduceItem, farmTierNoticeKo } from '../data/CropItems.js';
import { loadSettings } from './SettingsScene.js';
import { MultiplayerClient } from '../net/MultiplayerClient.js';
import { WorldDepletionStore } from '../store/WorldDepletionStore.js';
import { WeatherSync } from '../net/WeatherSync.js';
import { ConsignListPanel } from '../ui/ConsignListPanel.js';
import { STORY_NPC_PLACEMENTS, STORY_PLACES, STORY_FIELD_TRIGGERS, STORY_GUEST_ANCHORS, STORY_GUEST_OFFSETS, npcHomeRegions, type StoryNpcPlacement, type StoryFieldTrigger } from '../data/StoryNpcs.js';
import { GroundItemStore, type GroundItem } from '../store/GroundItemStore.js';
import { InteractChoicePanel, type InteractOption } from '../ui/InteractChoicePanel.js';
import { createItemIcon, itemImageKeyOf } from '../ui/ItemIcon.js';
import { DialogueStage } from './field/DialogueStage.js';
import { getStoryNpc, validateStoryQuests, validateStoryChoices, validateLicenseStoryRoutes, getSkillById, profScale, gearFaultChance, GEAR_REF_PRICE, gearUsable, GEAR_FAULTS,
  STORY_QUESTS, getStoryQuest, narrativeOf, nextObjectiveIndex, objectiveTarget, objectiveHowToKo, getDayJob, storyDeliveryOf, getRegionById, WORLD_NODE_DATABASE,
  type StoryQuestDef, type QuestGuideTarget, type GuideNames } from '@tra/core';
import { FullMapPanel } from '../ui/FullMapPanel.js';
import { MapPinStore } from '../store/MapPinStore.js';
import { TitleStore } from '../store/TitleStore.js';
import { pumpTitleBanners, TITLE_RARITY_COLOR, titleTagStyle } from '../ui/TitleBanner.js';
import { pumpTideFlow } from '../ui/TideFlowNotifier.js';
import { pumpMillReady } from '../ui/MillNotifier.js';
import { MillQueue } from '../store/MillQueue.js';
import { ProcessQueue } from '../store/ProcessQueue.js';   // 295차
import { MailboxStore } from '../store/MailboxStore.js';   // 296차
import { MailboxPanel } from '../ui/MailboxPanel.js';   // 296차
import { buildItemWikiCatalog } from '../data/WikiCatalog.js';
import { playCollapse, type CollapseKind } from '../ui/CollapseOverlay.js';
import { rollTetrapodSlip, isTetrapodWet } from '@tra/core';   // PIXEL_GRID 5 — 테트라포드 틈
import { WaveField, TIDE_FLOW_PROFILE } from '@tra/core';   // MOTION_FX 1단계 — 퍼져 나가는 파도 띠
import { WaveFx } from './field/WaveFx.js';
import { TideShore } from './field/TideShore.js';
import { TideForecastStore } from '../store/TideForecastStore.js';
import { Pontoons, pontoonSpots, pontoonWalkCells, pontoonFootprint, pontoonTideSteps, type PontoonSpot } from './field/Pontoons.js';
import { TUNING, shallowWaterDepthM, getTrapById, MP_CHAT_MAX_LEN, looseOfPack, type RegionFishFarms } from '@tra/core';
import { isHometownRegion, hometownBlockReasonKo, hometownFallbackReasonKo, type HometownAction } from '@tra/core';   // 305차 — 홈타운 소유
import {
  createEmptyWorldObjectState, HOMETOWN_MAP_GRAPH, guestVisitOf, liveVisitBetween, isHomeId, MP_VISIT_REASON_KO, type MpVisit,
} from '@tra/core';   // 306차 — 홈타운 방문(집 구경)

// 306차 — 이미 화면에 알린 방문 상태 · 307차 — 집주인 집 모습 올리기 · 손님 받기는 집 안 장면과 같이 쓴다
import { VISIT_SEEN, kickHomeViewPush, pumpHomeViewPush, resetGuestView, pumpGuestView, guestViewSerial } from '../net/VisitSync.js';
import { regionalPlotOffer, regionalPlotId, pickRegionalPlotSpot } from '@tra/core';   // 300차 — 지역 빌린 밭 · 403차 필드 자리
// 147차 — 위판(경매 현장). 구매자 측 AuctionEngine과 방향이 반대다(ConsignmentAuction 헤더 참조).
import { buildConsignmentLots, isConsignmentOpen, nextConsignmentWindowStart, kstYmd, openConsignmentSession, coopDuesFeeCut, type ConsignInput, type ConsignmentSettlement } from '@tra/core';
import { AuctionHousePanel } from '../ui/AuctionHousePanel.js';
import { tilesetPathOf } from '../data/TilesetManifest.js';
import { OverpassSystem, clipRoadsUnderOverpasses, trimRoadEndsAtWater } from './field/OverpassSystem.js';
import { voxRideNow } from '../vox/VoxSheets.js';
import { TrafficSystem } from './TrafficSystem.js';
import { BOAT_PASS_KO, BoatTraffic, type BoatFloat, type BoatView, type FpTrafficBoat } from './field/BoatTraffic.js';
import { TILESET_MANIFEST } from '../data/TilesetManifest.js';
import {
  openMapEditor, closeMapEditor, isMapEditorOpen, mapEditorState, setMapEditorStatus,
  rotateEditorPlacement, flipEditorPlacement, toggleEditorOverlap,
} from '../dev/MapEditorPanel.js';
import { GameState } from '../store/GameState.js';
import { festivalNow } from '../data/FestivalClock.js';   // 298차 — 축제 시계
import { HomeStore } from '../store/HomeStore.js';
import { characterLook } from '../data/EquipOutfit.js';
import { registerNames, getLocale } from '../i18n/I18n.js';
import { ExternalDataStore } from '../store/ExternalDataStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { RegionHud } from '../ui/RegionHud.js';
import type { ReservedRect } from '../ui/ScreenReserve.js';
import { StoryCinematicPanel, type CineActor, type CineDir, type CineScript } from '../ui/StoryCinematicPanel.js';
import { CINE_M1_ICE_DROP, CINE_M1_OKSEON_STALL, CINE_M1_YEONGGEUMJEONG, CINE_N186_LEDGER, CINE_N186_REPORT, CINE_N186_WATCH, cineM1OkseonStallLate } from '../data/StoryCinematics.js';
import { FieldEventManager } from '../ui/FieldEventManager.js';
import { InventoryPanel } from '../ui/InventoryPanel.js';
import { ItemDetailPanel } from '../ui/ItemDetailPanel.js';
import { StatusPanel } from '../ui/StatusPanel.js';
import { EquipmentPanel } from '../ui/EquipmentPanel.js';
import { HelpLibraryPanel } from '../ui/HelpLibraryPanel.js';
import { BreakwaterSignPanel } from '../ui/BreakwaterSignPanel.js';
import { SignboardPanel } from '../ui/SignboardPanel.js';
import { UtilizationPanel, UtilizationTab } from '../ui/UtilizationPanel.js';
import { CoolerPanel } from '../ui/CoolerPanel.js';
import { ShopPanel, shopBuyUnitPrice, shopSellUnitPrice, entryKey } from '../ui/ShopPanel.js';
import { MillPanel } from '../ui/MillPanel.js';
import { ProcessPanel } from '../ui/ProcessPanel.js';   // 295차
import { ShopStore } from '../store/ShopStore.js';
import { ConfirmDialog, QuantityDialog, NameDialog } from '../ui/Dialogs.js';
import { FishWaitWindow } from './field/FishWaitWindow.js';   // 375 기다림 창
import type { FirstPersonFishingScene } from './FirstPersonFishingScene.js';
import { AdvancedCraftPanel } from '../ui/AdvancedCraftPanel.js';
import { paintTitlePlate } from '../ui/HudPanelStyle.js';
import { DraggablePanel } from '../ui/DraggablePanel.js';
import { PauseMenu, type PauseMenuItem } from '../ui/PauseMenu.js';
import { cv, drawBlockedX, okBadLegend, shapeCuesOn } from '../ui/ColorAssist.js';
import { MarketStore, type MarketBranch } from '../store/MarketStore.js';
import { InventoryStore, InvItem, isSealedBaitBundle, conditionSinceForRemaining } from '../store/InventoryStore.js';
import { specialtyDisplayName } from '../data/SpecialtyTag.js';   // 403(2)차 — 획득 알림 산지 이름
import { CoolerStore } from '../store/CoolerStore.js';
import { DiscoveryStore } from '../store/DiscoveryStore.js';
import { LedgerStore } from '../store/LedgerStore.js';
import { KarmaStore } from '../store/KarmaStore.js';   // 371 끊긴 봉돌
import { playSplash, playPickup, playQuestChime, playCoin, playKnock, playDoorbell, doorStyleOf, playRelease, playLineSnap, playCastWhoosh, playSpoolOut, playBailClick, playReelTick, playCastTiming, playDragClick, playBiteTick } from '../audio/Sfx.js';
import { stepReelDrag, reelDragView } from '../store/ReelDrag.js';
import { npcWhereabouts, routineOfNpc, type NpcHomeReason } from '@tra/core';
import { dressedOf, regionWear, regionWindy, resetWardrobe, setFieldWear, tickWardrobe, trackImage, trackSprite, wardrobeCfg } from './field/WeatherDress.js';   // 359 — 날씨 차림
import { offlineWakeLines } from '../data/WakeLines.js';
import { settleDueConsignments } from '../store/ConsignSettle.js';
import { ConsignQueue } from '../store/ConsignQueue.js';
import { DayReportPanel } from '../ui/DayReportPanel.js';
import { InteriorSystem } from './field/InteriorSystem.js';
import { interiorLayoutOf, interiorTemplateOf, homeLayoutOf, type InteriorAction, type InteriorLayout } from '../data/InteriorLayouts.js';
import { homeLineOf } from '../data/StoryDialogue.js';
import { hideLoadingAfterRender, isLoadingShown, setLoadingProgress, setLoadingStage, stageForFile } from '../ui/LoadingOverlay.js';
import { setAmbience } from '../audio/Ambience.js';
import { playMusic, type MusicPlace } from '../audio/Music.js';
import { weatherSoundLevels } from '../audio/WeatherSound.js';
import { BuildingKind, BUILDING_LABEL, BUILDING_GOODS, shopHoursState, shopHoursFor, BUILDING_KIND_CYCLE, SHOP_CATALOG, shopDefFor, ShopEntry, packQtyOf, packLabelOf, lureTemplate } from '../data/ShopCatalog.js';
import { playSfx } from '../audio/SfxBank.js';
import { shakeScreen } from '../ui/ScreenShake.js';

interface RegionFieldInit {
  region: string;
  mapId?: string;
  /** 진입 엣지 (이 엣지를 통해 들어옴 → 해당 엣지 근처에서 스폰) */
  entryEdge?: EdgeDir | null;
  /** 진입 엣지 상의 상대 위치 (0~1) */
  entryT?: number;
  /** 265차 — 심리스로 열리는 지역을 구 맵(맵 그래프 노드 · 타일 20px)으로 연다. 위키 지도 캡처 · 폴백 점검 전용 — 게임 흐름은 쓰지 않는다 */
  legacy?: boolean;
  /**
   * 305차 — 홈타운이면 **누구의** 홈타운인가(집 id). 없으면 내 집. 남의 집은 `GameState.enterRegion`이
   * 접속 · 주인 있음 · 방문 허락을 보고 정한다 — 아니면 내 집으로 돌리고 까닭을 띄운다(방문은 아직 없다).
   */
  hometownOwner?: string;
  hometownOwnerName?: string;
}

/** 과증식 대발생 주기 (145차) — 이 시간마다 배치가 새로 굴러간다(표류 되감기 상한도 여기서 나온다) */
const NUISANCE_SLOT_MS = 6 * 3_600_000;

// ── 렌더/전환 상수 ──────────────────────────────────
/**
 * 타일 렌더 크기(px). legacy(손그림) 맵 = 20. **심리스 = 32**(101차 후속 — Kenney 16px 지면
 * 타일의 정수 2배 = 픽셀 보존. 사용자 결정 2026-08-28). init()에서 모드에 따라 확정한다.
 */
let TR = 20;
/** 문 앞으로 치는 좌우 폭의 절반(px) — 문짝 30px + 몸 14px */
const DOOR_HALF_W = 26;
/** 385 — 옛 칸 지도 둘레에 이어 칠하는 폭(px) — 지도가 화면보다 작을 때 가장자리 너머 */
const LEGACY_MARGIN = 200;
/** 386 — 홈타운 마당 나무의 구운 그림 종류(바닷가 쪽 열은 해송 · 안쪽은 넓은잎과 섞음) */
const HOME_TREES_SHORE = ['pine_m'] as const;
const HOME_TREES_INLAND = ['tree', 'tree_m1', 'pine_m', 'tree_m2'] as const;
/**
 * 336차(브랜치 `claude/map-scale-336`) — 심리스 타일 크기. 32 → 64: 지도가 캐릭터에 견줘 2배가 된다(집 · 문 · 길).
 * 캐릭터 쪽 값(몸 · 속도 · 닿는 거리 px)은 그대로다. dev에서는 주소에 `?tr=32`를 붙여 옛 크기와 견준다.
 */
const SEAMLESS_TR: number = (() => {
  try { const q = Number(new URLSearchParams(globalThis.location?.search ?? '').get('tr')); if (q === 32 || q === 64) return q; } catch { /* 주소 없음 */ }
  return 64;
})();
const EDGE_MARGIN = 0;      // 최외곽 타일에 닿아야 전환 (과거 2 → 인식 범위가 너무 넓었음)
const SPAWN_INSET = 4;      // 전환 후 스폰 시 엣지에서 안쪽으로 들여쓸 타일 수

/** 267차 — 할 일 화살표 색: 메인 노란 · 서브 파란(지도 핀 하늘색 0x5cd0ff와 갈린다) */
const QUEST_ARROW_MAIN = 0xffd257;
const QUEST_ARROW_SUB = 0x4f8dff;

/** 371 던지기 자세 칸 — 대 기울기(도)에 가장 가까운 칸(371(2) 오버헤드 0 ~ 5 · 쓰리쿼터 6 ~ 11 · `vox/anim.mjs` `cast`) — 시트 열(`VOX_SEQ.cast`) */
const CAST_POSE_THETA: Record<CastForm, number[]> = { overhead: [165, 140, 105, 75, 55, 40], threequarter: [200, 165, 130, 90, 60, 45] };
function castPoseCol(form: CastForm, theta: number): number {
  const th = CAST_POSE_THETA[form];
  let best = 0;
  for (let i = 1; i < th.length; i++) if (Math.abs(th[i]! - theta) < Math.abs(th[best]! - theta)) best = i;
  return VOX_SEQ.cast[0] + (form === 'threequarter' ? 6 : 0) + best;
}

export class RegionFieldScene extends Phaser.Scene {
  private region!: string;
  private mapId!: string;
  private entryEdge?: EdgeDir | null;
  private entryT = 0.5;
  /** 262차 — 출조 구역의 fieldMapId(WorldMapScene이 넘긴 mapId). 심리스에서는 데이터 지역 선택 · 구역별 스폰에 쓴다 */
  private areaMapId?: string;

  private graph?: RegionMapGraph;
  private node!: RegionMapNode;
  private mapData!: RegionMapData;

  // ── OSM 심리스 단일 맵 (OSM_TILEMAP_SPEC — 청크 스트리밍) ──
  /** 이 지역이 심리스 모드로 열렸는가 (seamlessRegionOf 등록 + ACTIVE_REGION_MODE) */
  private seamlessDef?: SeamlessRegionDef;
  private get seamless(): boolean { return !!this.seamlessDef; }
  /** 234차 — 바닥 물건의 맵 구분(레거시 다중 맵 지역만 — 심리스는 지역 하나가 맵 하나다) */
  private get groundMapKey(): string | undefined { return this.seamless ? undefined : this.mapId; }
  /** 청크 스트리밍 베이킹 + 근접 충돌 관리자 */
  private chunks?: SeamlessChunks;
  /** 주행 차량 (심리스 전용) */
  private traffic?: TrafficSystem;
  /** 345차 — 운항하는 배(스프라이트 쌓기 · 큰 지도만) */
  private boats?: BoatTraffic;
  /** 184차 — 고가·대교 상판 (지면 위 두 번째 층) */
  private overpass?: OverpassSystem;
  /** 지면 충돌 — 상판 위에 올라서 있는 동안 끈다 */
  private wallCollider?: Phaser.Physics.Arcade.Collider;
  private poiCollider?: Phaser.Physics.Arcade.Collider;
  /** 224차 — 얕은 물 충돌(장화를 신으면 끈다) */
  private wadeCollider?: Phaser.Physics.Arcade.Collider;
  /** 380차 — 물때 물가선(드러난 칸 · 그림 · 들물 경고 · 밀려남 — 380(3)에 `field/TideShore`로 뗌) */
  private tideShore?: TideShore;
  /** 224차 — 지금 얕은 물에 들어가 서 있다 */
  wading = false;
  private wadeRipple?: Phaser.GameObjects.Graphics;
  private wadeRippleT = 0;
  private overpassCollider?: Phaser.Physics.Arcade.Collider;
  /** POI 상점 프리팹 충돌 바디 (심리스 전용 — 청크 walls와 별도) */
  private poiWalls?: Phaser.Physics.Arcade.StaticGroup;
  /** dev 편집기 — 프롭 풋프린트 미리보기 격자 */
  private editPreviewG?: Phaser.GameObjects.Graphics;
  /** dev 편집기 — 호버 고스트(선택 타일/오브젝트 실물 미리보기 — 회전·반전 반영, 106차-b) */
  private editGhost?: Phaser.GameObjects.Image;
  private regionMeta?: RegionMeta;
  /** OSM POI 전체 (pois.json — RegionPoi 스키마) */
  private regionPois: RegionPoi[] = [];
  /** POI 문(door) 타일 — 앵커가 건물(#) 안이면 최근접 r/. 타일 (인덱스 = regionPois) */
  private poiDoors: { x: number; y: number }[] = [];
  /** 266차 — POI별 건물 그림 단위 · 문 변 위 점(벽에 붙는 간판용) — `assignUnitDoors`가 채운다 */
  private poiUnit: (BuildingUnit | null)[] = [];
  private poiUnitDoor: ([number, number] | null)[] = [];
  /** 청크 키("cc,cr") → 그 청크에 속한 POI 인덱스 목록 */
  private poiByChunk = new Map<string, number[]>();
  /** 상주 청크의 POI 마커 오브젝트 (청크 키 → 오브젝트들) */
  private poiObjects = new Map<string, Phaser.GameObjects.GameObject[]>();
  /**
   * 캐릭터를 가릴 수 있는 건물 프리팹 (145차 — 건물 뒤로 들어가면 반투명).
   * 청크 수명과 같이 간다(상주 해제 시 함께 버린다).
   */
  private occludersByChunk = new Map<string, Phaser.GameObjects.Image[]>();
  /**
   * 261차 — 가게(POI)가 있는데 건물 윤곽이 없는 자리에 합성한 발자국(이 지역 로드 동안만 · 지형 '#'로도 찍는다).
   * 심리스는 `SeamlessChunks`에 OSM 윤곽과 함께 넘기고, 레거시(부산 · 홈타운)는 `planLegacyBuildings`가 쓴다.
   */
  private synthBuildings: RegionBuilding[] = [];
  /** 340차 — 재설계 지역의 설계 격자(없으면 옛 지도). 지형 글자 · 도로 · 건물 · 가게 자리가 여기서 온다 */
  private townDesign?: TownDesign;
  /** 261차 — 합성 발자국이 찍은 타일 키(편집기 저장 diff에서 제외) */
  private synthTiles = new Set<number>();
  /** 261차 — 레거시(비심리스) 맵의 벡터 건물 단위 · 그 단위가 맡은 '#' 칸(충돌은 윤곽 사각형) · 그림 */
  private legacyUnits: BuildingUnit[] = [];
  private legacyCover = new Uint8Array(0);
  private legacyBuildingImgs: Phaser.GameObjects.Image[] = [];
  /** 386 — 홈타운 집 · 보건소는 3D로 구운 그림(`bld_home_*`) — 건물 단위 id → 그림 키 */
  private legacyBakedKey = new Map<string, string>();
  /** 387 — 홈타운 마당 들풀(꽃 무더기 · 덤불 — 충돌 없음) */
  private homeDecor: Phaser.GameObjects.Image[] = [];
  /** 386 — 홈타운 마당 나무(구운 그림)의 흔들림 칸 — 바람대로 갈아 끼운다(심리스 `updatePropAnims`와 같은 계산) */
  private homeSway: { img: Phaser.GameObjects.Image; frames: string[]; phase: number; cur: number }[] = [];
  /** 402차 — 마당 나무 그림(갓 자리 — 텃밭 그늘 · 설치 막기 · 비침) */
  private homeTrees: Phaser.GameObjects.Image[] = [];
  /** 266차 — 레거시 건물 아틀라스(RenderTexture) — 컨텍스트 복구 때 다시 굽는다 */
  private legacyAtlases: Phaser.GameObjects.RenderTexture[] = [];
  /** 지금 반투명 상태인 프리팹 — 이력(hysteresis)에 쓴다 */
  private faded = new Set<OccluderObj>();
  /** 359 — 날씨 차림 갈아입히기 시계(ms) */
  private wardrobeMs = 0;
  private occludeAt = 0;
  /** 338차 — 지금 비쳐 보이게 한 산 나무 */
  private fadedTrees = new Set<Phaser.GameObjects.Image>();
  /** 차도 중심선 벡터 (roads.json) — 차선·중앙선 마킹 */
  private regionRoads: RegionRoad[] = [];
  /** dev 편집 패치 (patch.json — 타일/프롭/지붕 오버라이드). 편집기가 수정·저장 */
  private regionPatch: RegionPatch = { tiles: [], props: [], roofs: {} };
  /** 편집기 — 드래그 페인트 중 (pointerup에 스트로크 확정) */
  private editPainting = false;
  /** 현재 스트로크의 변경 타일 (재베이킹 대상) */
  private editDirty = new Map<number, { c: number; r: number }>();
  /** 되돌리기 스택 — 스트로크 단위 [타일 idx → 이전 문자] (+ 프롭 스냅샷) */
  private editUndo: { tiles: Map<number, string>; props?: RegionPatch['props']; roofs?: RegionPatch['roofs']; roads?: RegionRoad[]; tileTex?: RegionPatch['tileTex']; levels?: RegionPatch['levels']; stairs?: RegionPatch['stairs']; armor?: RegionPatch['armor'] }[] = [];
  /** 스트로크 시작 시점의 타일 그림 오버라이드 스냅샷 (되돌리기용 — 106차) */
  private editTexPrev: RegionPatch['tileTex'] | null = null;
  /** 도로 툴 — 드래그 중인 정점 [도로, 정점] */
  private editRoadDrag: { ri: number; pi: number } | null = null;
  /** 새 도로 그리기 — 진행 중 폴리라인 정점 (Enter/재클릭 확정, 우클릭 = 마지막 취소) */
  private editRoadNewPts: [number, number][] = [];
  /** 차량 충돌 넉백 (ms 시각·속도) · 재충돌 무적 */
  private knockUntil = 0;
  private knockVx = 0;
  private knockVy = 0;
  private hitCooldownUntil = 0;
  /** 허기·수분 고갈 경고 재표시 시각 (125차 — 30초 간격) */
  private starveWarnAt = 0;
  /** 기절·사망 연출 진행 중 — 이동·상호작용 전면 차단 (126차 P4) */
  private collapsing = false;
  /** 연출 오버레이 정리자 (씬 전환·재시작 시 잔상 방지) */
  private collapseCleanup?: () => void;
  private editStrokePrev = new Map<number, string>();

  private cols = 0;
  private rows = 0;
  private worldW = 0;
  private worldH = 0;
  private terrain: RegionTerrain[][] = [];
  private blocked: boolean[][] = [];

  // 플레이어
  private playerBody!: Phaser.Types.Physics.Arcade.ImageWithDynamicBody;
  private playerSprite!: Phaser.GameObjects.Image;
  private charSprite?: CharacterSprite;
  /** 138차 — 과증식 해양생물(해파리·불가사리) 필드 */
  private nuisance?: NuisanceField;
  private playerFacing: 'up' | 'down' | 'left' | 'right' = 'down';
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private readonly PLAYER_DISPLAY_H = 52;
  private readonly PLAYER_FOOT_OFFSET = 9;
  /**
   * 접지 보정 — man 스프라이트 하단의 투명 여백 때문에 발이 그림자보다 위에 떠
   * 보이던 문제를 스프라이트만 아래로 내려 보정한다 (그림자/충돌 바디는 불변).
   */

  private isTransitioning = false;
  /** 맵 JSON 로드 실패로 안내 화면만 띄운 상태 — update()가 필드 오브젝트를 만지면 안 된다 */
  private bootFailed = false;

  // ESC 일시정지 메뉴
  private isPaused = false;
  private pauseMenu?: PauseMenu;

  // HUD
  private hud?: RegionHud;
  /** 399 — 숙련도 알림(머리 위 · 오른쪽) */
  private profFeed?: ProfFeed;
  /** 399(2) — 우호도가 오를 때 이름표 옆 하트 */
  private affinityHearts?: AffinityHearts;
  /** 개인 전용 컷씬 재생 중 — HUD/필드 입력을 숨기고 presence에는 바쁨을 보낸다. */
  private cinematicActive = false;
  /** 286차 — 대본 장면 무대(몸짓 그림 · 카메라). create()에서 새로 만든다 */
  private dialogueStage?: DialogueStage;
  /** 286차 — 대본 장면 동안 카메라를 들어 올리는 양(px) — 대화창(화면 아래 452px) 위 띠에 두 사람이 서게 */
  private static readonly TALK_CAM_LIFT = 175;
  private cinematic?: StoryCinematicPanel;
  /** 보일링/스쿨링 필드 이벤트 매니저 */
  private fieldEvents?: FieldEventManager;
  /** 피딩타임 활성도 (이벤트 발생 확률 입력 — 60초 주기 갱신) */
  private fieldFeeding = 1;

  // ── 팝업 스택 (ESC는 최상단부터 닫음) ──
  private popupStack: { panel: Phaser.GameObjects.Container; close: () => void }[] = [];
  // ── 155차 — 퀘스트 목표 화살표 가이드 + 「지금 할 일」 추적기 + 전체 지도 ──
  private questGuideAt = 0;
  private questTargetPos: { x: number; y: number; label: string } | null = null;
  /** 267차 — 서브 할 일의 목표 자리(파란 화살표) — 메인과 따로 가리킨다 */
  private questSubTargetPos: { x: number; y: number; label: string } | null = null;
  /** 388차 — 맡은 운반 일감의 자리(또는 돌아갈 사람) */
  private questJobTargetPos: { x: number; y: number } | null = null;
  private guideItemNames = new Map<string, string>();
  private fullMapClose?: () => void;
  private lastMiniMarkers: MiniMarker[] = [];
  /** 155차 — 전체 지도 핀 화살표(청록) */
  // 단축키 토글용 패널 참조
  private invPanel: InventoryPanel | null = null;
  private statusPanel: StatusPanel | null = null;
  private equipPanel: EquipmentPanel | null = null;
  /** 도움말 라이브러리 (116차 — F1 / 우하단 단축키 버튼) */
  private helpPanel: HelpLibraryPanel | null = null;
  private utilPanel: UtilizationPanel | null = null;
  private coolerPanel: CoolerPanel | null = null;
  private shopPanel: ShopPanel | null = null;
  /** 284차 — 방앗간 압착기 창 */
  private millPanel: MillPanel | null = null;
  private processPanel: ProcessPanel | null = null;   // 295차

  // ── 건물(상점) ──
  /** 196차 — branch = 판매처(시세 하락·가게 수요를 따로 센다) */
  /** 217차 — `stall` = 길가 좌판(노점 그림 + 상인). [F]가 들어가기가 아니라 바로 거래다 */
  private buildings: { x: number; y: number; kind: BuildingKind; branch: MarketBranch; stall?: boolean }[] = [];
  private nearBuilding: { x: number; y: number; kind: BuildingKind; branch: MarketBranch; stall?: boolean } | null = null;
  /** 215차 — 들어가 있는 건물 실내(필드 위 겹층). 그 건물의 거래 종류 · 지점(보건소는 kind null) */
  private interior: InteriorSystem | null = null;
  /** 216차 — `npcId` = 그 사람 집 안(실내 공간 2단계) */
  private interiorAt: { kind: BuildingKind | null; branch?: MarketBranch; name: string; npcId?: string } | null = null;

  // ── 홈타운(집) — 오브젝트 인스턴스 + 칸 단위 설치 모드 (HOMETOWN_HOME_SPEC) ──
  /** 유효 오브젝트 (초기 배치 − removed + moved + placed) */
  private homeObjects: MapObject[] = [];
  /** 오브젝트 스프라이트 (instanceId → 표시 오브젝트들) */
  private homeObjSprites = new Map<string, Phaser.GameObjects.GameObject[]>();
  private nearObject: MapObject | null = null;
  /** 인-맵 채집(해루질)·어장·통발 필드 시스템 (121차) */
  private forage?: ForageSystem;
  /** 356차 — 들꽃 군락(해마다 같은 자리 · [F] 꺾기) */
  private flora?: FloraSystem;
  /** 409(13) 물가의 돌(통발 추) */
  private shoreStones?: ShoreStones;
  /** 410 물에 담가 둔 살림망 */
  private liveNet?: LiveNetField;
  /** 412 — 마당 보관 수조 그림 */
  private liveTanks?: LiveTankField;
  private tankAnimAt = 0;
  private wellPanel: LiveWellPanel | null = null;
  private wellTickMs = 0;
  /** 166차 — 퀘스트 없는 마을 사람(결정적 배치·자율 배회) */
  private ambientNpcs?: AmbientNpcSystem;
  /** 413 지나가는 말 */
  private townTalk?: TownTalk;
  private trapField?: TrapFieldSystem;
  /** 154차 불요리 — 화구 조합 설치물(탑다운 [F] 조리) */
  private stoveField?: StoveFieldSystem;
  /** 207차 — 원투 거치대(걸어 둔 낚싯대 · 입질 연출 · [F]로 다시 잡기) */
  private rodHolder?: RodHolderSystem;
  /** 375(2) 걸어 둔 낚싯대마다 초릿대 창 한 줄 */
  private holderRow?: RodHolderWindows;
  /** 207차 — 마지막 착수점(월드 px) — 거치대 낚싯대가 이쪽으로 줄을 드리운다 */
  private lastCastLand: { x: number; y: number } | null = null;
  /** 면허(L) · 스킬(K) · 일지(J) 팝업 (122차) */
  private licensePanel: LicensePanel | null = null;
  private skillPanel: SkillTreePanel | null = null;
  private journalPanel: JournalPanel | null = null;
  /** 지역 타이틀 명패 — 로케일 전환 시 텍스트 폭이 바뀌므로 다시 그린다 (122차) */
  private titleTxt?: Phaser.GameObjects.Text;
  private titlePlateG?: Phaser.GameObjects.Graphics;
  private localeHandler?: () => void;
  /** 설치 모드 상태 (아이템 사용 → 그리드 프리뷰 → 클릭 설치) */
  private placing: { def: PlacementDef; itemId: string } | null = null;
  private placeG?: Phaser.GameObjects.Graphics;
  /** '타이틀 화면' 미저장 경고 1회 무장 (한 번 더 선택 시 이동) */
  private titleConfirmArmed = false;

  // ── 자전거 (R 승·하차 — 이동 속도 2배, GameState.isMounted로 씬 간 유지) ──

  /** 달리기 중인가 (144차 — Shift 홀드 + 방향키). `tickVitals`가 활동 종류로 소비한다 */
  private running = false;
  /** 숨참 안내 스로틀 — 피로도 게이트에 걸렸을 때 로그를 도배하지 않게 */
  private runGateWarnAt = 0;
  /** 324차 — 줄 · 릴 · 대 궁합을 이미 일러 준 조합(같은 채비로 던질 때마다 되풀이하지 않는다) */
  private gearFitWarnedKey = '';
  /** 324차 — 「짐이 너무 무겁다」를 다시 띄울 수 있는 시각 */
  private overweightWarnAt = 0;

  // ── 대기/조명/날씨 (2026-07-20) ──
  /** 화면 고정 빗줄기 풀 */
  private rainDrops: { obj: Phaser.GameObjects.Image; speed: number }[] = [];
  /** 화면 고정 안개 구름 (수평 드리프트 — 픽셀 구름 텍스처) */
  private fogBlobs: { obj: Phaser.GameObjects.Image; speed: number }[] = [];
  /** 화면 고정 눈송이 풀 */
  private snowFlakes: { obj: Phaser.GameObjects.Image; speed: number; sway: number }[] = [];
  /** 우박 파티클 풀 (진눈깨비에 혼재 — 빠른 낙하 + 지면 튐) */
  private hailStones: { obj: Phaser.GameObjects.Image; speed: number; drift: number }[] = [];
  /** 지면 물파문 스폰 누적 타이머 (ms) */
  private rainSplashAcc = 0;
  /** 현재 강수 종류 — 물파문/연출 게이트 */
  private precipKind: 'none' | 'rain' | 'shower' | 'sleet' = 'none';

  /** 이동/캐스팅을 차단해야 하는 UI 상태 (일시정지 or 팝업 열림 or 쓰러짐 연출) */
  private get uiBlocked(): boolean {
    // 145차 — 채팅 입력 중에는 이동·상호작용을 멈춘다(글자를 치다 캐릭터가 걸어가면 안 된다)
    return this.isPaused || this.collapsing || this.popupStack.length > 0 || !!this.hud?.isComposing || this.cinematicActive
      || GuideTour.blocking;   // 188차 — 체험 가이드 중 이동·상호작용 정지 (191차 — 세상 안 말풍선은 제외)
  }

  /**
   * 패널 단축키(E·I·U·S·B·L·K·J·M·F1)를 받지 않아야 하는 상태 (178차).
   *
   * 「상호작용」 선택 창은 "지금 이 자리에서 무엇을 할까"를 묻는 **순간 선택**이다.
   * 그 위에 다른 창이 겹치면 ↑↓/Enter가 어느 창의 것인지 알 수 없다 —
   * 실측: 선택 창을 띄운 채 `E`로 장비창을 열고 Enter를 누르면 **아래의 선택지가 실행**됐다.
   * 답하거나 ESC로 닫은 뒤에 열도록 한다.
   *
   * ⚠ `uiBlocked`로 막지 않는다 — 인벤토리 ↔ 장비창 **동시 열기**는 72차 드래그 장착의 전제다.
   */
  private get panelHotkeyBlocked(): boolean {
    return this.isPaused || !!this.interactPanel;
  }

  /**
   * 188차 — 패널 단축키를 받아도 되는가.
   * ① 위 `panelHotkeyBlocked` ② 체험 가이드가 그 키를 허용하는가(`GuideTour.blocksKey`)
   * ③ 프롤로그 단계(아직 배우지 않은 창은 열리지 않는다 — `prologueKeyAllowed`).
   */
  private hotkeyOk(code: string): boolean {
    return !this.panelHotkeyBlocked && !GuideTour.blocksKey(code) && prologueKeyAllowed(code);
  }

  /**
   * 팝업 버튼 클릭이 같은 프레임에 씬 pointerdown으로 흘러
   * 캐스팅 시도("물가에서 던지세요" 힌트)로 새는 것을 방지하는 유예 시각.
   */
  private suppressClickUntil = 0;

  // 낚시 캐스팅
  private nearWater = false;
  /** 211차 — 배경음 갱신 간격(ms) */
  private ambienceT = 0;
  /**
   * 149차 — 발밑 구멍치기 자리. 테트라포드 피복(단면 2)·사석(3) 위에 서 있을 때만 값이 있다.
   * 좌클릭을 **짧게 탭**하면 구멍치기, 꾹 누르면 종전대로 캐스팅 차지다.
   */
  private holeSpot: HoleSpotInfo | null = null;
  /** 현재 구멍 타일 (시드·로그용) */
  private holeTile: { c: number; r: number } | null = null;
  private charging = false;
  /** 좌클릭을 누른 시각 — 구멍 위에서 탭/홀드를 가르는 기준 */
  private chargeDownAt = 0;
  private chargePower = 0;
  private chargeBar?: Phaser.GameObjects.Graphics;
  private castBusy = false;
  /** 222차 — 제작 큐 틱 간격(ms) · 열려 있는 제작 결과 창 */
  private craftTickT = 0;
  private craftResult?: CraftResultDialog;

  // 3D 탄도 캐스팅 비행 상태 (CastingPhysicsEngine)
  private castProj: CastProjectile | null = null;
  private castShadow?: Phaser.GameObjects.Ellipse;
  private castBobber?: Phaser.GameObjects.Arc;
  private castLineG?: Phaser.GameObjects.Graphics;
  private aimG?: Phaser.GameObjects.Graphics;
  private lastAimDir: { x: number; y: number } = { x: 1, y: 0 };
  /** 이번 캐스팅의 날씨 계수 (127차) — 착수 산포·1인칭 인계에 쓰고 착수 후 비운다 */
  private castWeatherEff?: CastWeatherEffect;
  /** 캐스팅 비행 중 카메라가 채비를 좇는 중인가 (127차 P6) */
  private castCamFollow = false;
  // ── 362 던지기 연출 — 낚싯대 · 줄 · 채비 그림 · 채비별 휘두름 · 놓는 때 표적 · 실수 ──
  private rodView: RodCastView | null = null;
  private castStyle: CastStyleSpec = CAST_STYLES.float;
  private castKind: DangleKind = 'none';
  /** 누른 순간 사람 ~ 포인터 거리 · 젖힘(0~1 — 누른 채 몸 쪽으로 끌어당긴 만큼) */
  private castPressDist = 0;
  private castWindup = 0;
  /** 놓는 때 표적(조준한 곳까지 닿는 힘 · null = 닿지 못함) · 다시 셀지 가르는 열쇠 */
  private castTarget: number | null = null;
  /**
   * 휘두르는 중 — 젖힌 기울기 · 경과 · 힘 · 놓았나.
   * 371 「젖힘 + 방아쇠」(사용자 결정) — 휘두르는 도중 한 번 더 누른 순간의 대 기울기(`releaseTheta`)가 탄도각이다. 끝까지 안 누르면 null(처박힘).
   */
  /** 371(5) bestOff = 이 힘에서 가장 멀리 가는 놓는 때(ms · 놓기 좋은 순간 기준 — 미리 센 표) · win = 황동 창 반폭(ms · 던질수록 좁아짐) · pv = 세 고리 · pressOff = 누른 때 */
  private castSwing: { from: number; ms: number; drive: number; released: boolean; power: number; releaseDt: number | null; bestOff: number; win: number; pv: PreviewAt | null; pressOff: number } | null = null;
  /** 371(5) 놓은 때 막대(머리 위 — 가장 좋은 순간 기준 어긋남 ms · 창) · 놓는 순간 예상 자리(지도 px) · 놓은 시각 */
  private castFb: { off: number; win: number; at: number; theta: number } | null = null;
  private castPred: { x: number; y: number } | null = null;
  private castPredM: V3 | null = null;
  /** 371(5) 착수 거리 이름표(떨어진 자리 위 2초 — 사용자 결정) */
  private castDistTag?: Phaser.GameObjects.Text;
  private castRelAtMs = 0;
  /**
   * 371(4) 던지기 물리(core `CastFlightSim` — 사용자 결정 「전부 물리로」) · 휘두름 시계(놓은 뒤에도 대 끝 마무리 기울기를 센다) ·
   * 놓는 순간의 대 끝 화면 자리(지도 자리의 닻) · 조준 미리보기 표 · 페더링(날아가는 동안 C · 왼쪽 버튼을 누르고 있음)
   */
  private castSim: CastFlightSim | null = null;
  private castSimClock = { from: 0, drive: 1, ms: 0 };
  private castSimAnchor: { x: number; y: number; gy: number } | null = null;
  private readonly castPreview = new CastPreview();
  private castCHeld = false;
  /** 371(2) 놓는 순간 잠깐 멈춤(히트스톱 · ms 남음) — 휘두름 · 비행이 함께 선다 */
  private castHitStop = 0;
  /** 371 이번 던지기 자세(오버헤드 · 쓰리쿼터 — 공간이 좁으면 오버헤드) */
  private castForm: CastForm = 'overhead';
  /** 이번 던지기 결과 · 내려앉은 뒤(1인칭으로 넘어가기 전) · 엉킴 · 걸림 · 되감는 중 */
  private castResult: CastReleaseResult | null = null;
  private castSettleAt = 0;
  private castTangle: { at: number; ms: number } | null = null;
  private castRetrieving = false;
  /**
   * 371 — 끌려오는 회수(사용자 「자석처럼 되돌아오는 것이 아니라 … 질질 끌려오듯이」). 채비 땅 자리 · 물 위인가 · 속도(px/s) ·
   * 물가에서 들어 올리는 중(0~1) · 땅 위 튐. 옛 `retrieveCastToPlayer`는 0.3초 트윈으로 사람에게 날아왔다.
   */
  private castReel: { x: number; y: number; water: boolean; v: number; lift: number; vx: number; vy: number; travelled: number; mps: number } | null = null;   // 371(3) mps = 감는 속도(m/s — 장력)

  // UI
  private promptText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'RegionFieldScene' });
  }

  init(dataIn: RegionFieldInit): void {
    // 같은 Scene 인스턴스의 restart/start에서는 Phaser가 init과 create 사이에
    // 이전 display list를 정리한다. 이 짧은 구간에 update가 한 번 들어오면
    // 이전 Text/RenderTexture를 새 지역 데이터로 갱신하려다 폐기된 Frame을
    // 참조할 수 있으므로, 새 create가 준비될 때까지 필드 루프를 잠근다.
    this.bootFailed = true;
    // 219차 — 지역 진입 가림막(「Loading...」 · 단계 이름)은 첫 화면이 그려진 뒤 걷는다.
    //   create()에 중간 return이 있어도 CREATE 이벤트는 끝에 한 번 온다.
    this.events.once(Phaser.Scenes.Events.CREATE, () => hideLoadingAfterRender(this.game, 2));
    this.region = dataIn.region;
    // 305차 — 머무는 집 정하기(홈타운 = 누구의 집인가 · 다른 지역 = 내 집으로 되돌림). 세션 키 꼬리표가 여기서 정해진다
    {
      const fb = GameState.enterRegion(this.region, { ownerHomeId: dataIn.hometownOwner, ownerName: dataIn.hometownOwnerName });
      this.stayNotice = fb ? hometownFallbackReasonKo(fb) : null;
      this.stayMiss = 0;
      MultiplayerClient.noteRegion(this.region);
      // 306차 — 구경하던 집을 떠났으면(다른 지역 · 내 집) 그 방문은 끝난다(손님이 마친 것)
      const gv = guestVisitOf(MultiplayerClient.visits, MultiplayerClient.playerId);
      const entered = this.registry.get('visitEnteredId') as string | undefined;
      if (gv && gv.status === 'accepted' && entered === gv.id && GameState.hometownStay.ownerHomeId !== gv.homeId) void MultiplayerClient.endVisit(gv.id);
      this.registry.set('visitEnteredId', GameState.visitingHometown && gv ? gv.id : '');
      this.visitFarmStore = undefined;
      resetGuestView();
      this.visitAppliedSerial = guestViewSerial();
      this.registry.set('visitReturn', '');
    }
    this.graph = REGION_MAP_GRAPHS[this.region];
    // 심리스 모드 판정 — 등록 지역이면 맵 그래프(엣지 전환)를 무시하고 단일 맵으로 연다.
    // 262차 — dataIn.mapId(구역별 fieldMapId)로 ① 데이터 지역을 고르고(부산 백운포는 감천과 다른 bbox — `SEAMLESS_AREA_REGIONS`)
    //   ② 구역별 스폰(`RegionAreaNode.spawnLatLon`)을 잡는다(스펙 §12-2 스폰 다중화).
    this.areaMapId = dataIn.mapId;
    this.seamlessDef = dataIn.legacy ? undefined : seamlessRegionOf(this.region, dataIn.mapId);   // 265차 — legacy = 구 맵 강제(캡처 전용)
    TR = this.seamlessDef ? SEAMLESS_TR : 20;
    setYSortTile(TR);   // 336 — y-정렬 깊이 계수는 타일 크기에 반비례(밤 · 날씨 막 40 ~ 46을 넘지 않게)
    NPC_PACE.k = TR >= 48 ? TUNING.vitals.bigMapWalkMult : 1;   // 338 — 마을 사람 걸음도 큰 지도에 맞춘다
    this.mapId = this.seamlessDef
      ? `${this.seamlessDef.dataRegion}_seamless`
      : (dataIn.mapId ?? this.graph!.entryMapId);
    this.entryEdge = dataIn.entryEdge ?? null;
    this.entryT = dataIn.entryT ?? 0.5;
    // 이전 create의 자원은 해당 create가 등록한 shutdown 콜백이 소유한다.
    // 여기서 `this.chunks`를 즉시 파괴하면 아직 이전 display list가 한 프레임 렌더 중일 수 있고,
    // 더 나쁘게는 이전 shutdown 콜백이 새 create의 `this.chunks`를 잡아 속초 청크를 파괴할 수 있다.
    // 따라서 init에서는 참조를 갈아끼우지 않고, 세대별 로컬 참조를 shutdown에서 정리한다.
    this.regionMeta = undefined;
    this.regionPois = [];
    this.designHomeTable = undefined;
    this.poiDoors = [];
    this.poiByChunk = new Map();
    this.poiObjects = new Map();
    this.occludersByChunk = new Map();
    this.splashLive = 0; this.splashAcc = 0; this.splashAt = 0;
    this.winHourAt = 0;   // PIXEL_GRID 6(3) — 씬을 다시 열면 시간이 0부터라 창 불 갱신 시각도 비운다
    this.waves.clear(); this.waveEnvAt = 0; this.waveStepAt = 0; this.waveFx = undefined;   // MOTION_FX — 씬마다 새 물
    this.pontoons = undefined; this.pontoonSpots = []; this.pontoonTide = 0;   // MOTION_FX 2 — 부잔교
    this.stairWaterG = undefined; this.tideKMax = 2;                            // 357(2) — 안벽 계단 물때 잠김
    this.faded = new Set();
    this.fadedTrees = new Set();
    // 234차 — 장소 도착은 「들어선 순간」만 본다. 새 게임 · 다른 슬롯 · 지역 이동 때 비운다(구 `firedPlaces`는 세션 내내 남았다)
    this.insidePlaces.clear();
    this.placeActionSent.clear();
    // 상태 초기화 (scene.restart 대비)
    this.isTransitioning = false;
    // 쓰러짐 연출은 씬을 넘어가지 않는다 — 재진입 시 남아 있으면 조작이 영구히 잠긴다
    this.collapseCleanup?.();
    this.collapseCleanup = undefined;
    this.collapsing = false;
    this.castCamFollow = false;
    this.charging = false;
    this.chargePower = 0;
    this.castBusy = false;
    this.isPaused = false;
    this.pauseMenu = undefined;
    this.hud = undefined;
    // 씬 재시작 때 이전 디스플레이 리스트는 Phaser가 파괴하지만, 필드 씬의
    // 지연 생성 UI 참조는 클래스 필드에 남는다. 특히 퀘스트 화살표 라벨은
    // 다음 update()에서 setText()를 호출하므로, 파괴된 CanvasTexture의 Frame을
    // 다시 갱신해 `drawImage` 예외를 만들 수 있다. 새 create 세대는 항상 새 UI를
    // 만들도록 참조와 관련 상태를 함께 초기화한다.
    this.guideRoute = undefined;   // 385 안내 길(씬과 함께 사라졌다)
    this.questGuideAt = 0;
    this.questTargetPos = null;
    this.questSubTargetPos = null;
    this.guideItemNames.clear();
    this.fullMapClose = undefined;
    this.lastMiniMarkers = [];
    this.titleTxt = undefined;
    this.titlePlateG = undefined;
    this.chargeBar = undefined;
    this.castLineG = undefined;
    this.placeG = undefined;
    this.editGhost = undefined;
    this.editPreviewG = undefined;
    this.popupStack = [];
    // 191차 전수 — 토글 패널·연출·표식 참조도 세대마다 비운다. 남아 있으면 재진입 첫 단축키가
    //   파괴된 창을 「닫기」로 처리하거나(두 번 눌러야 열림), 파괴된 객체를 갱신한다.
    this.helpPanel = null;
    this.coolerPanel = null;
    this.wellPanel = null;
    this.licensePanel = null;
    this.skillPanel = null;
    this.journalPanel = null;
    this.tradePanel = null;
    this.interactPanel = undefined;
    this.iceDropMarker = undefined;
    this.deliveryDrops = undefined;   // 388차
    this.cinematic = undefined;
    this.cinematicActive = false;
    this.dialogueStage = undefined;   // 286차 — 무대는 create()에서 새로
    if (this.chatInput) { this.chatInput.close(); this.chatInput = undefined; }
    this.invPanel = null;
    this.statusPanel = null;
    this.equipPanel = null;
    this.utilPanel = null;
    this.shopPanel = null;
    this.millPanel = null;   // 284차
    this.processPanel = null;   // 295차
    this.millMarks = new Map();   // 285차 — 방앗간 「다 됐다」 표시(씬 재사용 — 옛 그림은 씬과 함께 파괴됐다)
    this.buildings = [];
    this.nearBuilding = null;
    this.interior = null;
    this.interiorAt = null;
    this.homeObjects = [];
    this.homeObjSprites = new Map();
    this.liveTanks = undefined;   // 412
    this.mailFlag = undefined; this.mailMark = undefined;   // 296차
    this.stray = undefined;   // 365차
    this.nearObject = null;
    this.placing = null;
    this.placeG = undefined;
    this.titleConfirmArmed = false;
    this.castProj = null;
    this.castShadow = undefined;
    this.castBobber = undefined;
    this.castLineG = undefined;
    this.aimG = undefined;
    this.castSwing = null; this.castResult = null; this.castSettleAt = 0; this.castTangle = null; this.castRetrieving = false;
    this.castReel = null;
    this.castSim = null; this.castSimAnchor = null; this.castCHeld = false;
    this.holderRow = undefined;   // 375(2) 거치대 창 줄(씬과 함께 사라졌다)
    this.fpWin = null;   // 375 기다림 창(씬 인스턴스는 다시 쓰인다 · 창 그림은 씬과 함께 사라졌다)
    this.fieldDragG = undefined; this.fieldDragHudUntil = 0;   // 371(6) 다시 들어올 때 지난 판 그래픽을 쓰지 않는다
    this.castDistTag = undefined; this.castFb = null; this.castPred = null; this.castPredM = null; this.castArcLast = null;   // 371(5)
    this.castWindup = 0;
    this.rainDrops = [];
    // 359(5) 우산 빗방울 — create마다 새로(씬 인스턴스는 재사용된다)
    this.umbrellaDrips = new UmbrellaDrips(this);
    this.events.once('shutdown', () => { this.umbrellaDrips?.destroy(); this.umbrellaDrips = null; });
    this.rodDangle = new RodDangle(this);   // 361 세워 든 낚싯대 끝의 찌 · 루어(프레임 끝에 스스로 돈다)
    this.events.once('shutdown', () => { this.rodDangle?.destroy(); this.rodDangle = null; });
    // 362 던지기 — 낚시 자세의 낚싯대 · 릴 · 줄 · 채비(프레임 끝에 스스로 그린다)
    this.rodView = new RodCastView(this, () => this.charSprite?.image, () => this.rodCastFrame(), (y) => 20 + y * Y_SORT.k);   // 371(2) 줄 · 찌는 땅 y 띠 깊이
    this.events.once('shutdown', () => { this.rodView?.destroy(); this.rodView = null; });
    this.fogBlobs = [];
    this.snowFlakes = [];
    this.hailStones = [];
    this.nightLights = []; this.nightCullAt = 0;   // 385 밤 불빛(씬과 함께 사라졌다)
    this.rainSplashAcc = 0;
    this.precipKind = 'none';
    this.weatherFxObjs = [];   // 234차 — 지난 세대 연출은 씬 종료 때 이미 파괴됐다
    this.fxWeather = null;
  }

  preload(): void {
    // 219차 — 가림막이 떠 있으면 파일 이름 대신 단계 이름 + 진행 막대(맵 데이터 · 맵 그림 · 인물 …)
    if (isLoadingShown()) {
      const onProg = (v: number): void => setLoadingProgress(v);
      const onFile = (f: { key: string; url?: unknown; type?: string }): void => setLoadingStage(stageForFile(f, true));
      this.load.on('progress', onProg);
      this.load.on('fileprogress', onFile);
      const off = (): void => {
        this.load.off('progress', onProg);
        this.load.off('fileprogress', onFile);
        setLoadingStage('맵 그리는 중');
      };
      this.load.once('complete', off);
      this.events.once(Phaser.Scenes.Events.CREATE, () => { this.load.off('complete', off); off(); });
    }
    const key = `rmap_${this.mapId}`;
    if (this.seamlessDef) {
      // 심리스 — 단일 seamless.json + OSM POI + 지역 메타 (스펙 §1 산출물)
      if (!this.cache.json.has(key)) {
        this.load.json(key, `${this.seamlessDef.dataDir}/seamless.json`);
      }
      const dr = this.seamlessDef.dataRegion;
      if (!this.cache.json.has(`rpois_${dr}`)) {
        this.load.json(`rpois_${dr}`, `${this.seamlessDef.dataDir}/pois.json`);
      }
      if (!this.cache.json.has(`rmeta_${dr}`)) {
        this.load.json(`rmeta_${dr}`, `${this.seamlessDef.dataDir}/meta.json`);
      }
      if (!this.cache.json.has(`rroads_${dr}`)) {
        this.load.json(`rroads_${dr}`, `${this.seamlessDef.dataDir}/roads.json`);
      }
      // 340차 — 재설계 지역의 설계 격자(계획기가 구운 것 — 있는 지역만: 없는 주소는 SPA 폴백 pageerror)
      if (designEnabled(dr) && !this.cache.json.has(`rdesign_${dr}`)) {
        this.load.json(`rdesign_${dr}`, `${this.seamlessDef.dataDir}/design.json`);
      }
      // PIXEL_GRID 7 — OSM 계단 · 방호 시설(수집된 지역만 — 없는 주소는 SPA 폴백 pageerror)
      if (designEnabled(dr) && BARRIER_REGIONS.has(dr) && !this.cache.json.has(`rbarrier_${dr}`)) {
        this.load.json(`rbarrier_${dr}`, `${this.seamlessDef.dataDir}/barriers.json`);
      }
      // 패치는 build_region_maps가 항상 써 둔다(빈 패치라도) — 로드 실패 = SPA 폴백 pageerror 방지
      if (!this.cache.json.has(`rpatch_${dr}`)) {
        this.load.json(`rpatch_${dr}`, `${this.seamlessDef.dataDir}/patch.json`);
        // 항로표지(114차) — 있는 지역만 (없는 지역에서 로드하면 SPA 폴백 HTML → JSON 파싱 pageerror)
        if (this.seamlessDef.hasLights) this.load.json(`rlights_${dr}`, `${this.seamlessDef.dataDir}/lights.json`);
        // 어촌계 어장 폴리곤 (121차) — hasFishFarms 지역만 (없는 URL = SPA 폴백 pageerror 함정)
        if (this.seamlessDef.hasFishFarms) this.load.json(`rfarms_${dr}`, `${this.seamlessDef.dataDir}/fishfarms.json`);
        // 239차 — OSM 건물 윤곽 · 종류 · 층수(벡터 건물 그림) — hasBuildings 지역만
        if (this.seamlessDef.hasBuildings) this.load.json(`rbuildings_${dr}`, `${this.seamlessDef.dataDir}/buildings.json`);
      }
      // 타일셋 스프라이트 (건물 프리팹·프롭·차량·NPC) — 심리스 전용, 1회 로드
      for (const e of TILESET_MANIFEST) {
        if (!this.textures.exists(e.key)) this.load.image(e.key, e.path);
      }
    } else if (!this.cache.json.has(key)) {
      this.load.json(key, `${this.graph!.dataDir}/${this.mapId}.json`);
    }
    // 실측 연안 수심 프로필 — 그래프에 경로가 등록된 지역만 로드
    // (미등록 지역을 무조건 로드하면 Vite dev SPA 폴백이 index.html을 돌려줘
    //  JSON 파싱 pageerror가 발생한다. 프로필 없으면 그라디언트 폴백.)
    if (this.graph?.depthProfileUrl) {
      const depthKey = `depth_${this.region}`;
      if (!this.cache.json.has(depthKey)) {
        this.load.json(depthKey, `${this.graph.depthProfileUrl}`);
      }
    }
  }

  create(): void {
    // 286차 — 대본 장면 무대(필드 인물 위 몸짓 · 대화창 위로 카메라). 지역마다 새로 만든다
    this.dialogueStage = new DialogueStage({
      scene: this,
      actor: (who) => this.stageActor(who),
      setTalkView: (on) => this.setTalkView(on),
      itemTexture: (id) => itemImageKeyOf(this, { id }),
    });
    // ── 재진입 가드 — Phaser 씬은 1회 생성 후 재사용된다. 직전 지역의 심리스 객체(청크·차량·POI 충돌)가
    //    shutdown 정리 도중 예외로 남으면, legacy 지역(홈타운)에서도 update()가 죽은 RenderTexture에
    //    베이킹을 시도해 "Cannot read properties of null (reading 'drawImage')"가 난다(2026-08-29 리포트).
    //    지역 무관하게 create 시작 시 반드시 비운다.
    resetWardrobe(this.region);   // 359 — 지난 필드의 사람을 잊고 그 지역 날씨 차림으로
    this.poiObjects.clear();
    this.occludersByChunk.clear();
    this.faded.clear();
    this.fadedTrees.clear();
    this.synthBuildings = [];
    this.synthTiles.clear();
    this.legacyUnits = [];
    this.legacyBakedKey.clear();
    this.homeSway = [];
    this.homeDecor = [];
    this.legacyCover = new Uint8Array(0);
    this.legacyBuildingImgs = [];
    this.legacyAtlases = [];
    const st0 = loadSettings();
    this.showFieldLabels = st0.showFieldLabels;
    // 178차 — 할 일 위치 안내(화살표) 켜고 끄기. 설정 창에서 바꾸면 즉시 반영된다.
    this.showQuestGuide = st0.showQuestGuide;
    const onGuideToggle = (v: boolean): void => { this.showQuestGuide = v; };
    this.game.events.on('quest-guide-changed', onGuideToggle);
    this.events.once('shutdown', () => this.game.events.off('quest-guide-changed', onGuideToggle));
    // 217차 — 「장소 핀」 설정(구 장소 이름표)은 미니맵 핀만 바꾼다 — 바꾸면 바로 반영(구: 지역 재진입 뒤)
    const onLabelsToggle = (v: boolean): void => { this.showFieldLabels = v; this.refreshQuestMarkers(true); };
    this.game.events.on('field-labels-changed', onLabelsToggle);
    this.events.once('shutdown', () => this.game.events.off('field-labels-changed', onLabelsToggle));
    // 266차 — WebGL 컨텍스트가 끊겼다 돌아오면(다른 창 · 탭에 있다가 복귀) RenderTexture 내용은 비어 있다 —
    //   청크 · 지붕 아틀라스 · 레거시 건물 아틀라스를 다시 굽는다(캔버스 텍스처 · Text · generateTexture는 Phaser가 원본에서 다시 올린다).
    const onWebglRestored = (): void => this.rebakeAfterContextRestore();
    this.game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, onWebglRestored);
    this.events.once('shutdown', () => this.game.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, onWebglRestored));
    // 멀티 — 세션에 들어와 있으면 위치 알림을 켠다 (싱글이면 아무것도 하지 않는다)
    MultiplayerClient.startPresence();
    this.events.once('shutdown', () => this.clearPeers());
    // 지연 생성 Text — shutdown 때 디스플레이 리스트가 파괴해 캔버스 컨텍스트가 null이 된 채 참조만 남는다
    //   (홈타운 재진입 시 setText → Frame.updateUVs → drawImage null = 사용자 리포트의 실제 스택).
    // NPC 근접 힌트도 같은 수명 문제를 가진다. 홈타운에서 만든 Text를 속초 씬이
    // 재사용하면 첫 updateNpcHint()의 setText가 파괴된 CanvasTexture를 갱신한다.
    this.npcHintText = undefined;
    this.selfTitleText = undefined;   // 203차 — 같은 수명 문제(지연 생성 Text)
    this.selfTitleKey = '';
    // 맵 JSON 로드 실패(서버 순단·404 등) 시 mapData가 캐시에 없다 — 그대로 진행하면
    // 아래 필드 접근에서 TypeError로 create가 중단돼 **에러 표시 없는 검은 화면**이 된다
    // (2026-08-10 전수검사). 안내를 띄우고 메인 메뉴로 안전 복귀한다.
    const loadedMap = this.cache.json.get(`rmap_${this.mapId}`) as RegionMapData | undefined;
    // 심리스 = 그래프 노드 없이 합성 노드(links 없음 → 엣지 전환 자체가 발생하지 않는다)
    const loadedNode = this.seamlessDef
      ? { id: this.mapId, name: this.seamlessDef.name, links: {} } satisfies RegionMapNode
      : (this.graph ? getRegionMapNode(this.graph, this.mapId) : undefined);
    if (!loadedMap || !loadedNode) {
      this.bootFailed = true;
      this.cameras.main.setBackgroundColor(0x101820);
      // 371 앞 — 메인 메뉴로 바로 보내지 않는다(QA — 요청 수 제한 429로 맵 파일 하나가 빠졌다). 로더가 이미 여러 번 다시 받았다(`boot/NetRetry`).
      //   [다시 시도] = 같은 자리로 이 씬을 다시 연다(preload가 빠진 파일만 다시 받는다) · [메인 메뉴]
      this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 40,
        '맵 데이터를 불러오지 못했습니다\n잠시 뒤 다시 시도해 주세요', {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '16px', color: '#d0e8f5',
          align: 'center', lineSpacing: 8,
        }).setOrigin(0.5);
      const data = this.sys.settings.data as RegionFieldInit;
      const btn = (x: number, label: string, run: () => void): void => {
        const t = this.add.text(x, GAME_HEIGHT / 2 + 30, label, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#10161e', backgroundColor: '#d8b45a',
          padding: { x: 14, y: 7 },
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        let done = false;
        t.on('pointerdown', () => { if (done) return; done = true; run(); });
      };
      btn(GAME_WIDTH / 2 - 80, '다시 시도', () => this.scene.restart(data));
      btn(GAME_WIDTH / 2 + 80, '메인 메뉴', () => this.scene.start('MainMenuScene'));
      return;
    }
    this.bootFailed = false;
    this.mapData = loadedMap;
    this.node = loadedNode;
    this.cols = this.mapData.cols;
    this.rows = this.mapData.rows;
    this.worldW = this.cols * TR;
    this.worldH = this.rows * TR;

    // 위치 태그 — 저장 정책(집 침대에서만)의 기준 (HOMETOWN_HOME_SPEC)
    GameState.locationTag = this.region === 'hometown' ? 'hometown' : 'region_field';
    // 203차 — 「빈 쿨러」 출조 단위: 낚시 지역 진입 = 출조 시작/이어 가기, 집 동네 = 출조 끝
    TitleStore.enterRegion(this.region, this.region !== 'hometown');
    TownNewsStore.enter(this.region);   // 413 주민 소식 — 지난 잠만큼 식힌다
    // 365차 — 첫 출조(바다 지역에 한 번 나감) — 돌아오면 우편함 옆에 길고양이가 와 있다
    if (this.region !== 'hometown' && !GameState.visitingHometown && !GameState.getFlag('pet.trip.out')) GameState.setFlag('pet.trip.out');
    // 홈타운은 실데이터 지역이 아니므로 날씨를 방문마다 랜덤 추첨 (HUD/조명/날씨효과 공유)
    // 145차 — 홈타운 날씨도 세션 공용(1시간 슬롯). 날씨는 피딩 활성도를 통해 이벤트 스케줄까지 좌우한다.
    // 234차 — 연출을 그리기 전에 날씨를 맞춘다: 홈타운은 지금 슬롯으로 굴리고, 실지역은 이미 와 있는
    //   세션 정본 카드가 있으면 따른다. 머무는 동안의 변화는 아래 5초 타이머(`WeatherSync.tick`)가 잇는다.
    WeatherSync.enter(this.region);

    if (this.seamlessDef) {
      const dr = this.seamlessDef.dataRegion;
      this.regionMeta = this.cache.json.get(`rmeta_${dr}`) as RegionMeta | undefined;
      this.regionPois = (this.cache.json.get(`rpois_${dr}`) as RegionPoi[] | undefined) ?? [];
      // 상호명 영문 등록 (120차 ②) — OSM `name:en` 을 i18n 런타임 사전에 붙인다.
      // 라벨은 Phaser Text 라 훅이 알아서 번역하고, 언어 전환(refreshAll)에도 따라온다.
      // 이미 있는 키(지명·큐레이션 사전)는 덮지 않는다.
      registerNames(
        this.regionPois
          .filter((p) => p.name && p.nameEn)
          .map((p) => [p.name, p.nameEn as string] as const),
      );
      const patch = this.cache.json.get(`rpatch_${dr}`) as Partial<RegionPatch> | undefined;
      // 도로 벡터 — 패치에 오버라이드가 있으면(편집기 도로 툴) roads.json 대신 사용
      this.regionRoads = patch?.roads ?? (this.cache.json.get(`rroads_${dr}`) as RegionRoad[] | undefined) ?? [];
      this.regionPatch = {
        tiles: patch?.tiles ?? [], props: patch?.props ?? [], roofs: patch?.roofs ?? {},
        ...(patch?.roads ? { roads: patch.roads } : {}),
        tileTex: patch?.tileTex ?? [],
        // 183차 — 고도 층·계단·방파제 피복(영금정 파일럿). 없으면 빈 배열 = 전부 평지·181차 크기 기반 피복
        levels: patch?.levels ?? [], stairs: patch?.stairs ?? [], armor: patch?.armor ?? [],
        // 184차 — 고가·대교 상판. ⚠ 편집기 저장은 regionPatch 통째로 쓰므로 여기서 빠지면 지워진다
        overpasses: patch?.overpasses ?? [],
      };
      // 340차 — 재설계 지역: 지형 글자 · 도로 · 가게 자리를 설계 격자에서 가져온다(옛 파일은 그대로 · `?design=0`이면 옛 지도).
      //   손 패치의 지형 칸은 계획기가 이미 얹었다 — 여기서 다시 얹으면 옛 도로 · 보도 칸이 새 배치 위에 되살아난다
      const design = designEnabled(dr) ? (this.cache.json.get(`rdesign_${dr}`) as TownDesign | undefined) : undefined;
      this.townDesign = design?.terrain && design.cols === this.mapData.cols && design.rows === this.mapData.rows ? design : undefined;
      if (this.townDesign?.terrain) {
        this.regionPois = designPois(this.townDesign, this.regionPois);
        this.regionRoads = designRoads(this.townDesign);
        this.mapData = { ...this.mapData, terrain: this.townDesign.terrain.slice() };
        // MOTION_FX 2 — 부잔교 자리(연결 다리 1칸 + 데크 3칸)를 걷는 땅으로 — 걷기 · 충돌 · 물가 캐스팅이 그대로 돈다
        this.pontoonSpots = pontoonSpots(this.townDesign);
        if (this.pontoonSpots.length) {
          const rows = this.mapData.terrain.slice();
          for (const s of this.pontoonSpots) for (const [c, r] of pontoonWalkCells(s)) {
            if (r >= 0 && r < rows.length && c >= 0 && c < rows[r].length) rows[r] = rows[r].slice(0, c) + '.' + rows[r].slice(c + 1);
          }
          this.mapData = { ...this.mapData, terrain: rows };
        }
      } else {
        // 패치 타일 오버라이드를 런타임 지형에 반영 (재빌드 없이 F5 반영)
        const rows = this.mapData.terrain.slice();
        for (const [c, r, ch] of this.regionPatch.tiles) {
          if (r < 0 || r >= rows.length || c < 0 || c >= rows[r].length) continue;
          rows[r] = rows[r].slice(0, c) + ch + rows[r].slice(c + 1);
        }
        this.mapData = { ...this.mapData, terrain: rows };
      }
      this.editUndo = [];
      this.editDirty.clear();
      this.editPainting = false;
      this.editRoadDrag = null;      // 씬 재사용 — 이전 지역의 드래그/그리기 상태 오염 방지 (함정 23)
      this.editRoadNewPts = [];
    }

    if (!this.seamlessDef) this.townDesign = undefined;
    if (this.townDesign) {
      // 340차 — 재설계 지역은 건물이 전부 설계 격자에 있다(길 위 건물 깎기 · 가게 발자국 합성이 필요 없다)
      this.roadTrimmed.clear();
      this.synthBuildings = [];
      this.synthTiles.clear();
    } else {
      if (this.seamlessDef) this.trimBuildingsOnRoads();
      // 261차 — 가게가 있는데 건물이 없는 자리에 건물 발자국을 찍는다(지형 '#' + 윤곽) — 걷기 그리드 · 청크 · 충돌보다 먼저
      this.synthesizePoiBuildings();
    }
    this.buildTerrainGrid();
    // 홈타운 오브젝트 유효 상태 산출 → 충돌 타일 선반영 (병합 충돌/걷기 판정 공유)
    if (this.region === 'hometown') { this.computeHomeObjects(); if (!GameState.visitingHometown) this.upgradeFarmPlots(); }
    if (this.seamlessDef) {
      // ── 심리스: 전맵 베이킹·전맵 충돌 대신 청크 스트리밍 (스펙 §6) ──
      let mapSeed = 2166136261;
      for (let i = 0; i < this.mapId.length; i++) {
        mapSeed = Math.imul(mapSeed ^ this.mapId.charCodeAt(i), 16777619);
      }
      // 301차 — 그릴 · 달릴 도로는 토막 · 바다 위 도로를 뺀 것(core `pruneRoads`). 편집기 데이터(`regionRoads`)는 그대로.
      const fieldRoads = this.fieldRoads();
      this.chunks = new SeamlessChunks(this, {
        terrainRows: this.mapData.terrain,
        // 184차 — 고가와 나란한 지면 도로 구간은 굽지 않는다(물 위 아스팔트 방지 — 상판이 대신 그린다)
        // 186차 — 막다른 끝이 물로 삐져나가는 도로 머리를 뭍 쪽으로 당긴다
        roads: trimRoadEndsAtWater(clipRoadsUnderOverpasses(fieldRoads, this.fieldOverpasses()), this.mapData.terrain),
        noVehicles: vehicleBudget(fieldRoads) === 0,   // 301차 — 간선 없는 섬(독도)은 주차 차량도 없다
        props: this.regionPatch.props,
        tileTex: this.regionPatch.tileTex ?? [],
        lights: this.seamlessDef.hasLights
          ? ((this.cache.json.get(`rlights_${this.seamlessDef.dataRegion}`) as RegionLight[] | undefined) ?? [])
          : [],
        roofOverrides: this.regionPatch.roofs,
        // 239차 — 벡터 건물(윤곽 · 종류 · 층수). 없는 지역은 '#' 타일 윤곽만으로 그린다. 261차 — 가게 자리 합성 발자국을 뒤에 잇는다
        buildings: this.townDesign ? designBuildings(this.townDesign) : [
          ...(this.seamlessDef.hasBuildings
            ? ((this.cache.json.get(`rbuildings_${this.seamlessDef.dataRegion}`) as RegionBuilding[] | undefined) ?? [])
            : []),
          ...this.synthBuildings,
        ],
        design: this.townDesign,
        pontoonWater: this.pontoonSpots.length ? pontoonFootprint(this.pontoonSpots, this.cols) : undefined,
        osmSteps: this.townDesign && BARRIER_REGIONS.has(this.seamlessDef.dataRegion) ? osmStepCells(this.cache.json.get(`rbarrier_${this.seamlessDef.dataRegion}`) as RegionBarriers | undefined, this.townDesign) : undefined,
        levels: this.regionPatch.levels ?? [], stairs: this.regionPatch.stairs ?? [], armor: this.regionPatch.armor ?? [],
        cols: this.cols, rows: this.rows, tr: TR, seed: mapSeed >>> 0,
        tideCap: intertidalStepCap(this.seamlessDef.dataRegion),   // 380차 — 물가 띠 상한(서해 8 · 남해 · 제주 3 · 동해 1)
        tideMudShare: this.tideMudShare(), tideKey: this.seamlessDef.dataRegion,   // 380(4) — 바깥 띠 펄 몫
        chunkTiles: RegionFieldScene.SEAMLESS_CHUNK_TILES,
        onChunkLoad: (cc, cr) => this.loadChunkPois(cc, cr),
        onChunkUnload: (cc, cr) => this.unloadChunkPois(cc, cr),
      });
      this._walls = this.chunks.walls;
      // POI 사람(좌판 상인 · 경찰) 충돌 — 청크 walls와 별도 그룹 (POI 로드/언로드가 관리). 261차 — 상점 프리팹 몸체는 없어졌다(건물 윤곽이 막는다)
      this.poiWalls = this.physics.add.staticGroup();
      this.overpass = new OverpassSystem(this, this.fieldOverpasses(), TR, !!this.townDesign);
      this.prepareSeamlessPois();
      this.spawnPlayer();
      this.poiCollider = this.physics.add.collider(this.playerBody, this.poiWalls);
      this.overpassCollider = this.physics.add.collider(this.playerBody, this.overpass.groundWalls);
      this.wadeCollider = this.physics.add.collider(this.playerBody, this.chunks.wadeWalls);   // 224차
      // 스폰 지점 주변 상주 즉시 확보 (충돌 바디는 로드 즉시 생성 — 낙하/관통 방지)
      // 182차 — 3×3을 페이드인 동안 모두 굽는다(첫 화면에 빈 청크가 보이지 않게)
      this.chunks.preloadAround(this.playerBody.x, this.playerBody.y);
      // 주행 차량 — 도로 그래프 우측통행 (101차 후속)
      // 배경 차량은 교차로 판정 오류가 누적될 때 화면을 막지 않도록 과밀을 피한다.
      // 301차 — 차량 수는 간선 길이로(core `vehicleBudget` — 300타일 미만 0 · 150타일당 1대 · 상한 36). 독도(service 34타일)에 36대가 돌던 것을 고쳤다.
      this.traffic = new TrafficSystem(this, fieldRoads, TR, vehicleBudget(fieldRoads), this.cols, this.rows, this.trafficSeed());
      if (this.chunks) this.traffic.bumps = this.chunks.speedBumps();   // PIXEL_GRID 8 — 과속방지턱 앞에서 느려진다
      this.wireTrafficLayers();
      // 345차 — 운항하는 배(먼바다 칸을 물보라를 끌며 오간다 · 큰 지도만)
      const chunksForBoats = this.chunks;
      this.boats = TR >= 48 && chunksForBoats
        ? new BoatTraffic(this, TR, this.cols, this.rows, (c, r) => chunksForBoats.waterDistAt(c, r), this.playerBody.x, this.playerBody.y, this.trafficSeed())
        : undefined;
      // MOTION_FX 1단계 — 배 항적 고리 · 그 자리 파도 높이를 배 · 떠 있는 소품이 같이 쓴다
      if (chunksForBoats) {
        const waves = this.waves;
        this.waveFx = new WaveFx(this, (x, y) => this.terrainAt(Math.floor(x / TR), Math.floor(y / TR)) === 'water');
        chunksForBoats.waveAt = (x, y) => waves.sample(x, y).h;
        if (this.boats) {
          this.boats.onRing = (x, y, large, heading) => { waves.emit(large ? 'boat_large' : 'boat_small', x, y, 1, heading); };
          this.boats.waveAt = (x, y) => waves.sample(x, y).wake;
          // 398 배와 낚시 줄 — 물에 든 찌를 비켜 가고, 닿으면 그 낚시를 걷는다
          this.boats.floats = () => this.boatFloats();
          this.boats.onFloatHit = (id) => this.onBoatFloatHit(id);
        }
        if (this.pontoonSpots.length) {
          this.pontoons = new Pontoons(this, this.pontoonSpots, TR, this.trafficSeed());
          // 393 — 연결 다리 옆 물은 막는다(걷는 칸은 칸 단위 · 다리 그림은 좁다)
          for (const r of this.pontoons.gangwaySideRects(TR)) {
            const body = new Phaser.GameObjects.Rectangle(this, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h).setVisible(false);
            this.physics.add.existing(body, true);
            this.poiWalls?.add(body);
          }
        }
        // 357(2) — 안벽 V자 계단에 차오른 물(계단 그림 19.45 바로 위)
        this.stairWaterG = this.add.graphics().setDepth(19.455);
        this.tideKMax = pontoonTideSteps(this.seamlessDef?.dataRegion ?? '');
        // 380차 — 물때 물가선: 드러난 갯벌 · 바위 그림 층 · 띠 번호별 칸 목록(지형 칸 표를 갈아 끼울 때)
        this.tideShore = this.createTideShore(chunksForBoats);
      }
      const ownedTideShore = this.tideShore;
      this.events.once('shutdown', () => { ownedTideShore?.destroy(); if (this.tideShore === ownedTideShore) this.tideShore = undefined; });
      const ownedStairWater = this.stairWaterG;
      const ownedWaveFx = this.waveFx;
      const ownedPontoons = this.pontoons;
      // 중요: `this.chunks`를 캡처하지 않으면 다음 restart의 init/create가 먼저 실행된 경우
      // 이전 세대 shutdown 콜백이 새 속초 청크를 파괴한다. 반드시 생성 세대의 객체만 정리한다.
      const ownedChunks = this.chunks;
      const ownedTraffic = this.traffic;
      const ownedBoats = this.boats;
      const ownedPoiWalls = this.poiWalls;
      const ownedOverpass = this.overpass;
      this.events.once('shutdown', () => {
        ownedOverpass?.destroy();
        if (this.overpass === ownedOverpass) this.overpass = undefined;
        ownedTraffic?.destroy();
        ownedWaveFx?.destroy();
        if (this.waveFx === ownedWaveFx) this.waveFx = undefined;
        ownedPontoons?.destroy();
        if (this.pontoons === ownedPontoons) this.pontoons = undefined;
        ownedStairWater?.destroy();
        if (this.stairWaterG === ownedStairWater) this.stairWaterG = undefined;
        ownedBoats?.destroy();
        if (this.boats === ownedBoats) this.boats = undefined;
        ownedChunks?.destroy();
        ownedPoiWalls?.destroy(true);
        if (this.chunks === ownedChunks) this.chunks = undefined;
        if (this.traffic === ownedTraffic) this.traffic = undefined;
        if (this.poiWalls === ownedPoiWalls) this.poiWalls = undefined;
        closeMapEditor();
      });
    } else {
      this.renderTerrain();
      this.planLegacyBuildings();      // 261차 — 벡터 건물 단위(충돌 · 그림 · 간판 자리의 기준) — 충돌 바디보다 먼저
      this.buildCollision();
      this.spawnPlayer();
      this.drawPois();
      this.renderLegacyBuildings();
    }
    this.initFarmField();   // 247차 — 텃밭 칸 그림은 이 시스템이 그린다(홈타운 그림보다 먼저)
    if (this.region === 'hometown') { this.renderHomeObjects(); this.setupStray(); }
    this.setupRescuePup();   // 366차 — 속초 방파제의 황구 새끼
    this.setupWalkDog();   // 368차 — 산책 나온 강아지
    this.rollLateStory();    // 367차 — 늦은 품종 사연이 들어오는가
    // 178차 — 바닥에 놓아둔 물건은 지역과 무관하게 그린다(세이브에서 복원)
    this.renderGroundItems();
    this.events.once('shutdown', () => {
      this.groundSprites.forEach((objs) => objs.forEach((o) => o.destroy()));
      this.groundSprites.clear();
    });
    this.setupInput();
    this.createHud();
    // 낮/밤 명암 + 건물 조명·네온·가로등 + 날씨(비/안개) 효과
    this.setupAtmosphere();

    // ── HUD 오버레이 (상태 바 / 미니맵 / 퀵슬롯 / 로그·채팅) ──
    this.hud = new RegionHud(this, {
      regionId: this.region,
      mapId: this.mapId,
      terrain: this.terrain,
      cols: this.cols,
      rows: this.rows,
      worldW: this.worldW,
      worldH: this.worldH,
      metersPerPx: this.metersPerPx(),
      miniColorAt: this.townDesign ? designMiniColor(this.townDesign) : undefined,
    });
    // 305차 — 남의 홈타운에 머물 수 없어 내 집으로 왔으면 까닭을 한 줄(주인이 나간 뒤 다시 연 장면은 registry로 받는다)
    {
      const carried = this.registry.get('stayNotice') as string | undefined;
      if (carried) this.registry.remove('stayNotice');
      const note = this.stayNotice ?? carried ?? null;
      this.stayNotice = null;
      if (note) { this.hud.pushLog(`[홈타운] ${note}`); this.time.delayedCall(600, () => this.floatingHint(note)); }
    }
    this.add.existing(this.hud);
    this.hud.pushLog(`[이동] ${this.node.name}에 도착했습니다.`);
    this.initFieldSystems();

    // ── 신규 발견 토스트 — 도감/위키에 처음 등록되는 순간 HUD 로그로 알림 ──
    DiscoveryStore.onNew = (entry, name) => {
      if (entry.kind === 'dish') {
        // 156차 — 요리 도감(레시피 × 주재료) 최초 발견: 로그 + 화면 힌트
        this.hud?.pushLog(`[도감] 새로운 요리를 발견했습니다 — 「${name}」 (N 키 요리 도감)`);
        this.floatingHint(`새로운 요리를 발견했습니다 — 「${name}」`);
        return;
      }
      // 아이템은 위키 카탈로그에 있는 것만 알린다 — 개체형 id(어획물·완성 요리 `inv_catch_*`/`inv_dish_*`)는
      // 카탈로그 밖이라 이름이 없고, 내부 id를 화면에 내면 §8-9 위반이다(156차 실측 — 이 가드 전엔 그대로 찍혔다)
      let shown = name;
      if (entry.kind === 'item') {
        const w = buildItemWikiCatalog().find((x) => x.id === entry.id);
        if (!w) return;
        shown = w.name;
      }
      const kindLabel = entry.kind === 'fish' ? '어종' : entry.kind === 'creature' ? (getCreatureById(entry.id)?.category === 'wild_green' ? '산나물' : '해양생물') : '아이템';   // 299차
      this.hud?.pushLog(`[도감] 새로운 ${kindLabel} 발견 — ${shown} (N 키로 확인)`);
    };
    this.events.once('shutdown', () => { DiscoveryStore.onNew = null; });
    this.events.once('shutdown', () => { this.collapseCleanup?.(); this.collapseCleanup = undefined; this.collapsing = false; });

    // ── 보일링/스쿨링 필드 이벤트 (피딩타임 활성도 기반 발생 롤) ──
    this.refreshFieldFeeding();
    this.time.addEvent({ delay: 60_000, loop: true, callback: () => this.refreshFieldFeeding() });
    // 235차 — 텃밭: 30초마다 자람을 따라잡고 바뀐 칸만 다시 그린다
    this.time.addEvent({ delay: 30_000, loop: true, callback: () => this.refreshFarmOverlays(true) });
    this.fieldEvents = new FieldEventManager(this, {
      isWaterAt: (c, r) => this.terrainAt(c, r) === 'water',
      tileSize: TR,
      playerPos: () => ({ x: this.playerBody.x, y: this.playerBody.y }),
      pushLog: (msg) => this.hud?.pushLog(msg),
      // 145차 공용 시드 — 같은 세션이면 같은 자리에 같은 보일링이 뜬다
      mapKey: `${this.region}:${this.mapId}`,
      worldSeed: () => MultiplayerClient.worldSeed,
      feedingAt: (atMs) => this.sharedFeedingAt(atMs),
    });
    // 234차 — 날씨 맞추기: 5초마다 실황(한 시간에 한 번) · 세션 정본 · 홈타운 시간 바뀜을 확인하고,
    //   바뀌었으면 보일링 스케줄과 비 · 안개 연출을 다시 그린다. 핸들러는 이 세대 것만 지운다(아래 주석과 같은 이유).
    const onWx = (r: string): void => { if (r === this.region && this.playerBody?.active) this.onWeatherChanged(); };
    WeatherSync.onChange = onWx;
    this.time.addEvent({ delay: 5_000, loop: true, callback: () => WeatherSync.tick(this.region) });
    this.events.once('shutdown', () => { if (WeatherSync.onChange === onWx) WeatherSync.onChange = null; });
    // shutdown 콜백은 다음 restart의 create보다 늦게 실행될 수 있다. 현재 필드를
    // 참조하면 이전 세대의 정리 코드가 새 세대 시스템을 파괴할 수 있으므로,
    // 생성 시점의 객체만 소유·정리한다.
    const ownedFieldEvents = this.fieldEvents;
    const ownedNuisance = this.nuisance;
    this.events.once('shutdown', () => {
      ownedFieldEvents?.destroy();
      ownedNuisance?.destroy();
      if (this.fieldEvents === ownedFieldEvents) this.fieldEvents = undefined;
      if (this.nuisance === ownedNuisance) this.nuisance = undefined;
    });

    // 인벤토리 조작으로 퀵슬롯이 바뀌면 HUD 갱신 (restart 중복 등록 방지)
    this.events.off('inventory-changed');
    this.events.off('chat-log');
    this.events.on('chat-log', (line: string) => this.hud?.pushLog(line));   // 367차 — 대화 창이 남기는 한 줄
    this.events.on('inventory-changed', () => {
      this.hud?.refreshQuickslots();
      // 151차 — 착용이 바뀌면 페이퍼돌도 바뀐다(모자·조끼·가방·손에 든 대).
      this.refreshCharacterLook();
      syncPrologue();   // 188차 — 대·릴 착용·오징어 챙김은 가방 상태로 판정한다
      this.repairQuestItemsNow();   // 234차 — 맡은 물건이 사라졌으면 되살린다 · 모으기 진행은 보유 수로
    });

    // 1인칭 낚시 뷰(pause+launch)에서 복귀 시: 페이드인 + 캐스팅 상태 정리
    this.events.off('resume');
    this.events.on('resume', () => {
      // 안전망 — 하위 씬(낚시/실내)에서 복귀 시 전환 플래그가 남아 이동이 막히는 일 방지
      this.isTransitioning = false;
      this.fpLineEnd = null;   // 398 1인칭이 알린 줄 끝은 거기까지
      MultiplayerClient.setActivity('field');   // 145차 — 하위 씬에서 돌아오면 다시 필드
      this.syncMusic();   // 261차 — 낚시 · 집에서 돌아오면 필드 곡으로
      this.cameras.main.fadeIn(300, 0, 10, 20);
      this.restoreCamFollow();   // 127차 — 1인칭에서 돌아오면 카메라를 플레이어로
      this.clearCastFlight();
      this.hud?.refreshQuickslots();
      // 207차 — 1인칭에서 「거치하기」: 서 있던 자리에 거치대를 세운다
      const park = this.registry.get('fp_park') as ParkRequest | undefined;
      if (park) {
        this.registry.remove('fp_park');
        const at = { x: this.playerBody.x, y: this.playerBody.y };
        this.rodHolder?.park(park, at, this.lastCastLand ?? { x: at.x, y: at.y + TR * 3 });
      }
      // 1인칭 씬이 남긴 종료 사유(채비 손실 등) 표시
      const exitMsg = this.registry.get('fp_exit_msg') as string | undefined;
      if (exitMsg) {
        this.registry.remove('fp_exit_msg');
        this.hud?.pushLog(`[낚시] ${exitMsg}`);
        this.floatingHint(exitMsg);
      } else {
        this.hud?.pushLog('[낚시] 필드로 복귀했습니다.');
      }
      // 복귀 직후 클릭이 캐스팅으로 새지 않도록 유예
      this.suppressClickUntil = this.time.now + 400;
    });

    // 우클릭 컨텍스트 메뉴(브라우저 기본) 차단 — 인벤토리 우클릭 액션용
    this.input.mouse?.disableContextMenu();

    this.physics.world.setBounds(0, 0, this.worldW, this.worldH);
    // 385 — 옛 칸 지도는 둘레까지 그려 두었다(`renderTerrain`) — 지도가 화면보다 작아도 가장자리 너머가 검게 비지 않게 카메라는 거기까지 본다
    const camM = this.chunks ? 0 : LEGACY_MARGIN;
    this.cameras.main.setBounds(-camM, -camM, this.worldW + camM * 2, this.worldH + camM * 2);
    this.followPlayerCam(true);
    this.cameras.main.setBackgroundColor(0x2b3f4d);
    this.cameras.main.fadeIn(280, 0, 10, 20);
    this.maybePlayOpening();
  }

  /**
   * 오프닝 혼잣말 (150차 — 사용자 지시).
   * 캐릭터를 만들고 홈타운에서 **처음** 눈을 뜨는 순간 한 번만. 세이브 플래그로 기억한다.
   */
  private maybePlayOpening(): void {
    // 306차 — 남의 집 구경 중에는 내 오프닝(내 집 안에서 눈뜨기)을 틀지 않는다 — 내 집에 처음 왔을 때 튼다
    if (this.region !== 'hometown' || GameState.visitingHometown) return;
    if (GameState.getFlag('intro.monologue')) return;
    GameState.setFlag('intro.monologue');
    GameState.markDirty();
    // 188차 — 프롤로그 「떠나는 날 아침」: 새 캐릭터는 **집 안 침대 옆에서** 눈을 뜬다.
    //   혼잣말·첫 조작 안내는 실내 씬이 맡는다(wake). 필드는 그 아래에서 멈춰 기다린다(pause + launch 규칙).
    //   ⚠ `time.delayedCall`로 미루지 않는다 — 홈타운 create()는 재시작으로 다시 돌 수 있고 타이머가 죽는다(150차 실측).
    if (StoryStore.isActive('M1-01') && !prologueStepDone('box')) {
      MultiplayerClient.setActivity('indoor');
      this.scene.pause('RegionFieldScene');
      this.scene.launch('HomeInteriorScene', { wake: true });
      return;
    }
    this.openPopup((close) => new MonologuePanel(this, OPENING_MONOLOGUE, close));
  }

  // ═══════════════════════════════════════════════════
  // 지형 그리드 구축
  // ═══════════════════════════════════════════════════
  private buildTerrainGrid(): void {
    this.terrain = [];
    this.blocked = [];
    for (let r = 0; r < this.rows; r++) {
      const trow: RegionTerrain[] = [];
      const brow: boolean[] = [];
      const line = this.mapData.terrain[r] ?? '';
      for (let c = 0; c < this.cols; c++) {
        const t = TERRAIN_BY_CHAR[line[c]] ?? 'land';
        trow.push(t);
        brow.push(t === 'water' || t === 'building' || t === 'cliff');
      }
      this.terrain.push(trow);
      this.blocked.push(brow);
    }
  }

  /** 교통 초기 편성 시드 (145차 — 같은 세션이면 같은 차들로 시작한다) */
  private trafficSeed(): number {
    return mpWorldSeed(MultiplayerClient.worldSeed, 'traffic', `${this.region}:${this.mapId}`, 0);
  }

  private terrainAt(c: number, r: number): RegionTerrain | undefined {
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return undefined;
    return this.terrain[r][c];
  }

  private isWalkable(c: number, r: number): boolean {
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
    if (this.blocked[r][c]) return false;
    // 261차 — 발 끝(칸 아랫변)이 건물 윤곽 안에 드는 칸도 아니다 — OSM 윤곽은 '#' 칸보다 반 칸 북쪽까지 나와 있어
    //   그 칸에 선 인물은 발이 벽 그림 속에 들어가 「지붕 위에 선」 것처럼 보였다(261차 실측 — 동명항 바람)
    if (this.insideBuildingArtAt(c * TR + TR / 2, r * TR + TR - 1)) return false;
    // 258차 — 건물 그림 윤곽이 거의 맞붙은 틈(몸이 들어가지 않는 칸)은 걷는 칸이 아니다(스폰 · 인물 자리 · 길찾기)
    return !this.chunks || this.chunks.tileFitsBody(c, r);
  }

  /** 261차 — 점이 건물 바닥 윤곽 안인가 — 심리스는 청크, 레거시는 단위 목록 */
  private insideBuildingArtAt(x: number, y: number): boolean {
    if (this.chunks) return this.chunks.insideBuildingArt(x, y);
    for (const u of this.legacyUnits) {
      if (x < u.x0 || x > u.x1 || y < u.y0 || y > u.y1) continue;
      if (pointInPoly(x, y, u.poly)) return true;
    }
    return false;
  }

  // ═══════════════════════════════════════════════════
  // 지형 렌더링 (RenderTexture 베이킹)
  // ═══════════════════════════════════════════════════
  /**
   * 바다 타일의 "육지로부터의 거리"(타일 단위) 계산 — 멀티소스 BFS.
   * 수심 그라데이션 렌더의 기준 (거리 멀수록 깊은 색).
   */
  private computeWaterDistance(): number[][] {
    const dist: number[][] = Array.from({ length: this.rows }, () => new Array(this.cols).fill(-1));
    const queue: [number, number][] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.terrain[r][c] !== 'water') { dist[r][c] = 0; queue.push([c, r]); }
      }
    }
    let head = 0;
    while (head < queue.length) {
      const [c, r] = queue[head++];
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        if (dist[nr][nc] !== -1) continue;
        dist[nr][nc] = dist[r][c] + 1;
        queue.push([nc, nr]);
      }
    }
    return dist;
  }

  /**
   * 옛 칸 지도(홈타운 마당)의 바닥 — 385부터 **바닷가 지역과 같은 1px 땅 무늬**(`TownArt.townGroundColor`)로 칠한다
   * (사용자 「홈타운 마당 맵이 옛날 px를 쓰고 있는 것 같은데」 · 결정 「지금 칸 위에 새 그림으로」 — 칸 · 텃밭 · 우편함 자리는 그대로).
   *  - 칸 종류: 풀 → 풀 · 흙 · 건물 칸 → 흙 마당 · 물에 붙은 땅 → 모래 · 물 → 물가 2칸은 얕은 물, 그 너머 깊은 물.
   *  - 가장자리는 칸 계단이 아니라 부드러운 잡음으로 흔든 자리에서 칸을 읽어 들쭉날쭉하다(구: 20px 계단 · 2px 알갱이).
   *  - 물가 1 ~ 2px에는 흰 물거품.
   *  - 지도가 화면보다 작아 가장자리 너머가 검게 비던 것 — 둘레 `LEGACY_MARGIN`px를 가장 가까운 칸으로 이어 칠하고 카메라가 거기까지 본다(걷기는 지도 안만).
   */
  private renderTerrain(): void {
    const texKey = `rmaptex_${this.mapId}`;
    const M = LEGACY_MARGIN;
    const W = this.worldW + M * 2, H = this.worldH + M * 2;
    if (!this.textures.exists(texKey)) {
      const waterDist = this.computeWaterDistance();
      const tAt = (c: number, r: number): RegionTerrain => this.terrain[Phaser.Math.Clamp(r, 0, this.rows - 1)][Phaser.Math.Clamp(c, 0, this.cols - 1)];
      // 물에서 두 칸 안의 땅은 모래(물가) — 한 칸만 모래로 두면 그 뒤가 흙 띠로 남았다
      const nearWater = (c: number, r: number): boolean => {
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          if (Math.abs(dr) + Math.abs(dc) <= 3 && tAt(c + dc, r + dr) === 'water') return true;
        }
        return false;
      };
      const kindOf = (c: number, r: number): string => {
        const t = tAt(c, r);
        if (t === 'water') return waterDist[Phaser.Math.Clamp(r, 0, this.rows - 1)][Phaser.Math.Clamp(c, 0, this.cols - 1)] <= 2 ? '-' : '~';
        if (t === 'grass') return 'g';
        if (t === 'land') return nearWater(c, r) ? 's' : 'd';
        return 'd';   // 건물 칸 · 벼랑 — 벡터 건물이 그 위에 선다
      };
      const kinds = this.terrain.map((row, r) => row.map((_, c) => kindOf(c, r)));
      const homeYard = this.mapId === HOMETOWN_MAP_GRAPH.entryMapId;   // 387 — 정류장에서 동쪽 밖으로 나가는 차선 도로
      const kindAt = (c: number, r: number): string => kinds[Phaser.Math.Clamp(r, 0, this.rows - 1)][Phaser.Math.Clamp(c, 0, this.cols - 1)];
      const tex = this.textures.createCanvas(texKey, W, H);
      const ctx = tex?.getContext();
      if (tex && ctx) {
        const img = ctx.createImageData(W, H);
        const px = new Uint32Array(img.data.buffer);
        const isWater = (k: string): boolean => k === '-' || k === '~';
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const wx = x - M, wy = y - M;
            // 가장자리를 흔들어 읽는다(±6px) — 칸 계단이 아니라 들쭉날쭉한 물가 · 길가
            const jx = (townNoise(wx, wy, 11, 7) - 0.5) * 12, jy = (townNoise(wx, wy, 11, 8) - 0.5) * 12;
            const c = Math.floor((wx + jx) / TR), r = Math.floor((wy + jy) / TR);
            const k = kindAt(c, r);
            let col = townGroundColor(k, wx, wy);
            const road = homeYard ? homeRoadColor(wx, wy) : null;
            if (road !== null) col = road;
            else if (isWater(k)) {
              // 물가 물거품 — 2px 안에 땅이 있으면 흰 거품(잡음으로 끊어서)
              const near = !isWater(kindAt(Math.floor((wx + jx + 2) / TR), r)) || !isWater(kindAt(Math.floor((wx + jx - 2) / TR), r))
                || !isWater(kindAt(c, Math.floor((wy + jy + 2) / TR))) || !isWater(kindAt(c, Math.floor((wy + jy - 2) / TR)));
              if (near && townNoise(wx, wy, 3, 9) > 0.35) col = 0xe6f2f6;
            }
            px[y * W + x] = (0xff000000 | ((col & 0xff) << 16) | (col & 0xff00) | ((col >> 16) & 0xff)) >>> 0;
          }
        }
        ctx.putImageData(img, 0, 0);
        tex.refresh();
      }
      // 261차 — 건물은 `renderLegacyBuildings`가 심리스와 같은 벡터 건물로 세운다(R13)
    }
    this.add.image(-M, -M, texKey).setOrigin(0, 0).setDepth(0);
  }

  // ═══════════════════════════════════════════════════
  // 충돌 (병합된 정적 바디)
  // ═══════════════════════════════════════════════════
  private buildCollision(): void {
    const walls = this.physics.add.staticGroup();
    this.fillWallRects(walls);
    // 충돌은 spawnPlayer 이후 collider 등록 (playerBody 필요) → 임시 저장
    this._walls = walls;
  }

  /**
   * blocked 그리드 → 행 병합 정적 바디 (초기 빌드/설치 후 재베이크 공용).
   * 261차 — 벡터 건물 단위가 맡은 '#' 칸은 칸으로 막지 않고 **그림 윤곽 사각형**(`unitBodyRects` — 심리스 258차와 같은 규칙)으로 막는다.
   */
  private fillWallRects(walls: Phaser.Physics.Arcade.StaticGroup): void {
    const covered = (c: number, r: number): boolean =>
      this.legacyCover.length > 0 && this.terrain[r][c] === 'building' && this.legacyCover[r * this.cols + c] === 1;
    for (let r = 0; r < this.rows; r++) {
      let cStart = -1;
      for (let c = 0; c <= this.cols; c++) {
        const blocked = c < this.cols && this.blocked[r][c] && !covered(c, r);
        if (blocked && cStart < 0) {
          cStart = c;
        } else if (!blocked && cStart >= 0) {
          const runLen = c - cStart;
          const rect = this.add.rectangle(
            cStart * TR + (runLen * TR) / 2, r * TR + TR / 2,
            runLen * TR, TR, 0x000000, 0
          );
          this.physics.add.existing(rect, true);
          walls.add(rect);
          cStart = -1;
        }
      }
    }
    const clip = { x0: 0, y0: 0, x1: this.worldW, y1: this.worldH };
    for (const u of this.legacyUnits) {
      for (const b of unitBodyRects(u.poly, clip)) {
        const rect = this.add.rectangle(b.x + b.w / 2, b.y + b.h / 2, b.w, b.h, 0x000000, 0).setVisible(false);
        this.physics.add.existing(rect, true);
        walls.add(rect);
      }
    }
  }

  /** 설치/회수 후 충돌 재베이크 — blocked 재계산 + 기존 그룹 리필 (collider 유지) */
  private rebuildCollision(): void {
    this.buildTerrainGrid();          // 지형 기반 blocked 리셋
    this.applyObjectBlocking();       // 오브젝트 충돌 타일 재반영
    this._walls.clear(true, true);
    this.fillWallRects(this._walls);
  }
  private _walls!: Phaser.Physics.Arcade.StaticGroup;

  // ═══════════════════════════════════════════════════
  // 플레이어 스폰
  // ═══════════════════════════════════════════════════
  private spawnPlayer(): void {
    const { col, row } = this.computeSpawnTile();
    const px = col * TR + TR / 2;
    const py = row * TR + TR / 2;

    this.playerBody = this.physics.add.image(px, py, '__DEFAULT') as Phaser.Types.Physics.Arcade.ImageWithDynamicBody;
    // 134차 — 스토리: 지역 방문 이벤트 · NPC 배치 · 데이터 무결성(dev)
    GameState.currentRegionId = this.region;
    StoryStore.event({ kind: 'visit', placeKey: `region:${this.region}` });
    LedgerStore.region(this.region);   // 211차 — 하루 기록 다닌 곳
    this.time.delayedCall(1500, () => this.maybeShowUnseenDay(0));   // 211차 — 자는 사이 넘어간 하루
    // 188차 — 프롤로그: 홈타운 밖(속초)에 내리면 「막차를 타고 속초로 간다」
    // 219차 — 프롤로그 목적지는 속초뿐(다른 지역에 내려도 「속초에 도착」으로 닫지 않는다)
    if (this.region === 'gangwon_sokcho') markPrologue('arrive'); else syncPrologue();
    this.repairQuestItemsNow();   // 234차
    MapPinStore.onChange = () => this.refreshQuestMarkers(true);
    this.events.once('shutdown', () => { MapPinStore.onChange = null; });
    StoryStore.onNotify = (m) => {
      this.hud?.pushLog(m);
      // 155차 — 수락·완료·거절은 로그 한 줄로 끝내지 않는다(테스터: "코드-내적 로그로만 주고받는다")
      // 385 — 완료는 보상 카드가 맡는다(떠오르는 글을 따로 띄우지 않는다)
      if (m.startsWith('[할 일]') && !/ 완료 — XP/.test(m)) this.floatingHint(m.replace(/^\[할 일\]\s*/, ''));
      // 211차 — 완료는 화음, 목표 달성 · 수락은 두 음
      if (/ 완료 — XP/.test(m)) playQuestChime(true);
      else if (/ 달성$| 수락$/.test(m)) playQuestChime(false);
    };
    StoryStore.onLog = (m) => this.hud?.pushLog(m);
    // 385 — 끝낸 의뢰의 보상은 카드 한 장(대화창이 열려 있으면 그 위) — 돈 · 물건 토스트는 그동안 거른다(`StoryStore.paying`)
    StoryStore.onReward = (r) => {
      const dlg = this.popupStack.map((e) => e.panel).find((pnl): pnl is DialoguePanel => pnl instanceof DialoguePanel);
      showRewardCard(this, r.titleKo, r.entries, dlg ? dlg.y : undefined);
    };
    StoryStore.onActionProgress = (key, step) => this.showActionProgressScene(key, step);
    // 399 — 숙련도가 붙는 것을 머리 위 · 오른쪽 알림으로(의뢰를 마치는 몫은 보상 카드가)
    this.profFeed?.destroy();
    this.profFeed = new ProfFeed({
      scene: this,
      anchor: () => (this.interior ? null : { x: this.playerBody.x, y: this.playerHintY }),
      toast: (d) => this.hud?.showItemToast(d),
    });
    GameState.onProfGain = (e) => this.profFeed?.push(e, StoryStore.paying);
    // 399(2) — 우호도가 오르면 그 사람 이름표 옆에 작은 하트(사용자 결정 「오를 때만 하트」)
    this.affinityHearts?.destroy();
    this.affinityHearts = new AffinityHearts(this);
    StoryStore.onAffinityUp = (npcId) => {
      // 399(3) — 집 · 가게 안이면 방 안 그 사람 머리 위, 아니면 필드 이름표 옆
      const inRoom = this.interior?.heartAnchor(npcId);
      if (inRoom) { this.affinityHearts?.pop(this.interior!, inRoom, Date.now()); return; }
      const label = this.storyNpcs.find((n) => n.def.npcId === npcId)?.label;
      if (label) this.affinityHearts?.pop(label, labelHeartAnchor(label), Date.now());
    };
    // 155차 — 획득 토스트(아이콘 + 수량, 우측 페이드). 퀘스트 보상·상점 구매·손질 산출 전부 같은 경로다.
    InventoryStore.onGained = (item, qty) => {
      playPickup();   // 211차
      if (StoryStore.paying) return;   // 385 — 의뢰 보상은 카드 한 장
      this.hud?.showItemToast({ kind: item.bound ? 'quest' : 'item', name: specialtyDisplayName(item), qty, bound: item.bound, item });   // 403(2)차 — 산지 도장 칸은 「포항 시금치」
    };
    StoryStore.onCoins = (n, why) => StoryStore.paying ? undefined : this.hud?.showItemToast({ kind: 'coin', name: `${n > 0 ? '+' : ''}${n.toLocaleString()}원 — ${why}`, qty: 1, iconKey: 'rw_coin' });
    this.events.once('shutdown', () => {
      InventoryStore.onGained = null; StoryStore.onCoins = null; StoryStore.onActionProgress = null; StoryStore.onReward = null; StoryStore.onLog = null;
      GameState.onProfGain = null; this.profFeed?.destroy(); this.profFeed = undefined;
      StoryStore.onAffinityUp = null; this.affinityHearts?.destroy(); this.affinityHearts = undefined;
      this.cinematic?.destroy(); this.cinematic = undefined; this.cinematicActive = false;
      MultiplayerClient.setActivity('field');
    });
    this.placeStoryNpcs();
    this.placeStoryTriggers();
    if (import.meta.env.DEV) {
      const issues = [...validateStoryQuests(), ...validateStoryChoices(), ...validateLicenseStoryRoutes(STORY_QUESTS)];
      if (issues.length) console.warn('[Story] 퀘스트·선택지·자격 경로 DB 무결성', issues);
      // 288차 — dev 콘솔 「해루질 놀이 바로 시작」: 스팟 없이 그 갯것의 손놀림 놀이 창을 바로 연다
      DevHooks.playForageGame = (id, tool, underwater, keepCatch) => {
        const c = getCreatureById(id);
        if (!c) return '그런 갯것이 없습니다';
        if (!this.scene.isActive()) return '필드가 멈춰 있습니다 — 창을 닫고 다시';
        const tl = tool ?? creatureTools(c)[0];
        const dex = Math.max(0, Math.min(1, (GameState.skillMult('forage_speed') - 1) * 2));
        const pre = rollForageHarvest(c, Math.random, this.region);   // 288차 — 판에 그 크기로 그린다
        this.openPopup((close) => new ForageGamePanel(this, c, tl, { dex, underwater, sizeMul: forageImageSizeScale(c, pre.sizeCm), ...(this.forage?.boardEnv() ?? {}) }, (st) => {
          const msg = st.status === 'won' ? `${c.nameKo} — 잡았다` : forageLossLineKo(c.nameKo, st.lost ?? 'escaped');
          this.hud?.pushLog(`[dev 채집 놀이] ${msg} (${FORAGE_TOOL_LABEL[tl]}${underwater ? ' · 물속' : ''})`);
          if (st.status === 'won' && keepCatch && !devGrantForage(c, false, pre)) this.hud?.pushLog('[dev 채집 놀이] 가방이 가득 차 넣지 못했다');
        }, close));
        return null;
      };
      this.events.once('shutdown', () => { DevHooks.playForageGame = undefined; });
    }
    this.playerBody.setVisible(false);
    this.playerBody.setCollideWorldBounds(true);
    this.playerBody.setSize(14, 14);

    const feetY = py + this.PLAYER_FOOT_OFFSET;
    // 138차 — 구 외부 출력물(man-idle-*) 축소 배치 폐기. 바닐라 베이스 시트를 정수 x2로 굽는다.
    this.charSprite = new CharacterSprite(this, px, feetY + this.charFootSink, characterLook(), CHAR_SCALE);
    if (InventoryStore.find('inv_bike')) voxRideNow(characterLook());   // 409(9) 자전거가 있으면 탄 그림을 미리 굽는다
    this.playerSprite = this.charSprite.image;
    this.playerSprite.setDepth(20);

    const shadow = this.add.ellipse(px, feetY, this.PLAYER_DISPLAY_H * 0.42, this.PLAYER_DISPLAY_H * 0.12, 0x000000, 0.28)
      .setDepth(19);
    this.registry.set('_rfShadow', shadow);

    this.wallCollider = this.physics.add.collider(this.playerBody, this._walls);


    this.setupNuisanceField();
  }

  /** 과증식 해양생물 배치 — 계절(월) 기준으로 그 달에 나오는 종만 뜬다 */
  private setupNuisanceField(): void {
    this.nuisance?.destroy();
    this.nuisance = new NuisanceField(this, {
      tile: TR,
      cols: this.cols,
      rows: this.rows,
      isWater: (c, r) => this.terrainAt(c, r) === 'water',
      waterDist: (c, r) => this.chunks?.waterDistAt(c, r) ?? 0,
      playerPos: () => ({ x: this.playerBody.x, y: this.playerBody.y }),
      reeling: () => this.input.activePointer.leftButtonDown(),
      log: (m) => this.hud?.pushLog(m),
      hint: (m) => this.floatingHint(m),
      collect: (nu, sizeCm, weightKg) => {
        if (!this.collectNuisance(nu, sizeCm, weightKg)) return false;
        this.onNuisanceCollected(nu);
        return true;
      },
      month: () => Number(kstParts().mo),   // 232차 — KST(시간대가 다른 사람끼리 같은 달)
      // 232차 — 같은 세션에서 누가 거둬 간 개체는 모두의 화면에서 사라진다(`n:` 키)
      // 233차 — 내가 거둔 것은 세이브의 고갈 기록에 남아 재입장 · 재시작에도 대발생 슬롯 끝까지 안 살아난다
      isTaken: (key) => WorldDepletionStore.isDepleted(`n:${key}`) || MultiplayerClient.isWorldTaken(`n:${key}`),
      onTaken: (key) => {
        const until = (mpTimeSlot(Date.now(), NUISANCE_SLOT_MS) + 1) * NUISANCE_SLOT_MS;
        WorldDepletionStore.mark(`n:${key}`, until);
        void MultiplayerClient.takeWorld(`n:${key}`, { ttlMs: until - Date.now() });
      },
    });
    // 맵마다 결정적 배치 — 같은 맵에 다시 오면 같은 자리에서 시작한다
    // 145차 — 세션 공용 시드 + 6시간 주기 대발생 슬롯. 표류는 슬롯 시작부터 되감아 재생한다.
    const slot = mpTimeSlot(Date.now(), NUISANCE_SLOT_MS);
    this.nuisance.spawn(
      mpWorldSeed(MultiplayerClient.worldSeed, 'nuisance', `${this.region}:${this.mapId}`, slot),
      slot * NUISANCE_SLOT_MS,
    );
  }

  /** 수거한 개체를 인벤토리(식품)에 넣는다 */
  private collectNuisance(nu: MarineNuisance, sizeCm: number, weightKg: number): boolean {
    const cull = nu.cullPricePerKg > 0 ? Math.round((nu.cullPricePerKg * weightKg) / 10) * 10 : 0;
    return InventoryStore.addItem({
      id: `inv_nuisance_${nu.id}`,
      name: nu.nameKo,
      icon: '',
      // 170차 — 슬롯·상세는 실사 사진, 필드 렌더는 여전히 core 절차 도트(`nui_*`)다.
      iconTexture: `nuisance_${nu.id}`,
      category: 'food',
      subCategory: nu.kind === 'jellyfish' ? '해파리' : '불가사리',
      basePrice: cull,
      equippable: false,
      speciesId: nu.id,
      lengthCm: sizeCm,
      weightG: Math.round(weightKg * 1000),
    }, 1);
  }

  /** 수거 성공 → 퀘스트 이벤트 + 발견 기록 */
  private onNuisanceCollected(nu: MarineNuisance): void {
    StoryStore.event({ kind: 'cull', speciesId: nu.id });
  }

  /** 셀 하단 여백 보정 — 발이 지면 타일에 닿게 한다 (구 PLAYER_FOOT_SINK 대체) */
  private get charFootSink(): number {
    return (CHAR_CELL - 1 - CHAR_FOOT_Y) * CHAR_SCALE;
  }

  /** 머리 위 라벨(이름표·힌트)과 캐릭터 사이 여백 */
  private static readonly LABEL_GAP = 6;

  /**
   * 발 기준선 → **셀 상단**까지의 오프셋(음수 = 위쪽).
   * ⚠ 머리 꼭대기(`CHAR_HEAD_TOP` = 3행)가 아니라 **셀 상단**을 기준으로 잡는다 —
   *   모자(비니 방울·챙)와 곱슬 머리는 머리 사각형보다 최대 3행 위로 튀어나오므로,
   *   머리 기준으로 라벨을 붙이면 모자 쓴 인물에서 다시 글자가 파묻힌다.
   */
  private get charTopFromFeet(): number {
    return this.charFootSink - CHAR_CELL * CHAR_SCALE;
  }

  /** 플레이어 머리 위 라벨의 하단 y (라벨은 `setOrigin(0.5, 1)` 전제) */
  private get playerLabelY(): number {
    return this.playerBody.y + this.PLAYER_FOOT_OFFSET + this.charTopFromFeet - RegionFieldScene.LABEL_GAP;
  }

  /** 머리 위 안내([F] · 떠오르는 힌트)의 하단 y — 203차: 타이틀을 달았으면 그 위로 비켜 선다 */
  private get playerHintY(): number {
    const t = this.selfTitleText;
    return this.playerLabelY - (t?.visible ? t.height + 2 : 0);
  }

  // ── 203차 타이틀 — 머리 위 작은 한 줄(레어도 색) ──
  private selfTitleText?: Phaser.GameObjects.Text;
  private selfTitleKey = '';

  /** 내 머리 위 타이틀 — 단 것이 바뀌었을 때만 글자를 다시 쓴다(매 프레임 위치만) */
  private updateSelfTitle(depth: number): void {
    const def = TitleStore.equippedDef();
    if (!def) { this.selfTitleText?.setVisible(false); this.selfTitleKey = ''; return; }
    if (!this.selfTitleText || !this.selfTitleText.active) {
      this.selfTitleText = this.add.text(0, 0, '', titleTagStyle()).setOrigin(0.5, 1);
      this.selfTitleKey = '';
    }
    if (this.selfTitleKey !== def.id) {
      this.selfTitleKey = def.id;
      this.selfTitleText.setText(def.nameKo).setColor(TITLE_RARITY_COLOR[def.rarity]);
    }
    this.selfTitleText.setVisible(true).setPosition(this.playerBody.x, this.playerLabelY).setDepth(depth + 0.0007);
  }

  /** 359(2) 비 · 눈이 오고 바람이 약한가(1초마다) — 우산을 펼 날씨 */
  private umbrellaWeather = false;
  /** 359(5) 비가 오나(눈 · 진눈깨비 빼고 비만 — 우산 살 끝에서 물방울이 떨어진다) · 그 물방울 */
  private dripWeather = false;
  private umbrellaDrips: UmbrellaDrips | null = null;
  private rodDangle: RodDangle | null = null;
  /**
   * 359(2) 주인공 우산 — 비 올 때 저절로 편다(사용자 결정). 낚시(힘 모으기 · 던지는 중) · 채집 · 자전거 · 실내면 접는다.
   * 바람 센 날은 펴지 않는다. 바뀐 순간에만 그림을 다시 굽는다.
   */
  private updatePlayerUmbrella(): void {
    const busy = this.charging || this.castBusy || !!this.castProj || !!this.interior || GameState.isMounted
      || !!this.forage?.isPlaying || !!this.forage?.isHolding;
    if (GameState.setUmbrellaOpen(this.umbrellaWeather && !busy)) this.refreshCharacterLook();
  }

  /** 장비·외형이 바뀌면 시트를 다시 굽는다 (장착 변경 → 즉시 반영) */
  refreshCharacterLook(): void {
    this.charSprite?.setConfig(characterLook());
  }

  /** 진입 엣지/기본 진입에 따라 스폰 타일 계산 (걷기 가능 타일 보장) */
  private computeSpawnTile(): { col: number; row: number } {
    // 145차 이어하기 — 서버가 기억한 마지막 자리. 한 번만 쓰고 비운다(맵 이동까지 따라오면 안 된다).
    const rs = MultiplayerClient.resume;
    // 305차 — 홈타운 자리는 **같은 집**일 때만(서버가 기억한 자리가 남의 집이면 쓰지 않는다 · 옛 서버 기록은 집 id 없음 = 내 집으로 본다)
    if (rs && rs.regionId === this.region
      && (this.region !== 'hometown' || (rs.homeId ?? GameState.homeId) === GameState.hometownStay.ownerHomeId)) {
      MultiplayerClient.resume = null;
      return this.nearestWalkable(Math.floor(rs.x / TR), Math.floor(rs.y / TR));
    }
    // 심리스 = 구역별 스폰(262차 — `RegionAreaNode.spawnLatLon` WGS84 → meta bbox 등장방형 타일 · 걷는 칸으로 스냅)
    //   → 없으면 지역 기본 meta.spawn (build_osm_tilemap이 최근접 이동가능 타일로 스냅한 값)
    if (this.seamlessDef) {
      const m = this.regionMeta;
      const area = this.areaMapId ? getRegionAreaNodes(this.region).find((a) => a.fieldMapId === this.areaMapId) : undefined;
      const ll = area?.spawnLatLon;
      if (m && ll) {
        const [s, w, n, e] = m.bbox;
        const tx = Math.floor((ll[1] - w) / (e - w) * m.width);
        const ty = Math.floor((n - ll[0]) / (n - s) * m.height);
        if (tx >= 0 && ty >= 0 && tx < m.width && ty < m.height) return this.nearestWalkable(tx, ty);
      }
      const sp = m?.spawn;
      if (sp) return this.nearestWalkable(sp[0], sp[1]);
      return this.nearestWalkable(Math.floor(this.cols / 2), Math.floor(this.rows / 2));
    }
    if (!this.entryEdge) {
      // 홈타운 = 집 문 앞 스폰 (새 게임/귀가 공통)
      if (this.region === 'hometown') {
        return this.nearestWalkable(HOMETOWN_SPAWN.col, HOMETOWN_SPAWN.row);
      }
      return this.nearestWalkable(Math.floor(this.cols / 2), Math.floor(this.rows / 2));
    }
    // 엣지 진입: 이전 맵에서 나온 상대 위치(entryT)를 유지한 채,
    // 반드시 진입 엣지 근처 밴드 안에서 스폰 (길 이어짐 보장)
    return this.edgeSpawnTile(this.entryEdge, this.entryT);
  }

  /**
   * 진입 엣지 밴드(엣지에서 SPAWN_INSET 타일 이내)에 한정해 스폰 타일을 찾는다.
   * entryT 지점에서 엣지를 따라 좌우(또는 상하)로 벌려가며 탐색하므로,
   * 이전 맵에서 나온 지점과 이어지는 길목 위에 스폰된다.
   */
  private edgeSpawnTile(edge: EdgeDir, t: number): { col: number; row: number } {
    const horizontal = edge === 'N' || edge === 'S';   // 엣지를 따라 col을 움직임
    const alongMax = horizontal ? this.cols : this.rows;
    const center = Math.round(t * alongMax);

    // 엣지에서 안쪽으로 depth칸, entryT에서 along 방향으로 offset칸 순으로 탐색
    for (let offset = 0; offset < alongMax; offset++) {
      for (const sign of offset === 0 ? [1] : [1, -1]) {
        const along = center + sign * offset;
        if (along < 1 || along > alongMax - 2) continue;
        for (let depth = SPAWN_INSET; depth <= SPAWN_INSET + 6; depth++) {
          let c: number, r: number;
          if (edge === 'N') { c = along; r = depth; }
          else if (edge === 'S') { c = along; r = this.rows - 1 - depth; }
          else if (edge === 'W') { c = depth; r = along; }
          else { c = this.cols - 1 - depth; r = along; }
          if (!this.isWalkable(c, r)) continue;
          // 엣지 방향으로 통로가 이어져 있는지 확인 (엣지까지 걷기 가능해야
          // "길 끝에서 이어 들어온" 스폰이 됨). 막혀 있으면 다음 후보로.
          if (this.walkableTowardEdge(c, r, edge, depth)) return { col: c, row: r };
        }
      }
    }
    // 엣지 밴드에서 못 찾으면 기존 나선 탐색 폴백
    const fallbackC = horizontal ? center : (edge === 'W' ? SPAWN_INSET : this.cols - 1 - SPAWN_INSET);
    const fallbackR = horizontal ? (edge === 'N' ? SPAWN_INSET : this.rows - 1 - SPAWN_INSET) : center;
    return this.nearestWalkable(fallbackC, fallbackR);
  }

  /** (c,r)에서 엣지 방향으로 depth칸이 모두 걷기 가능한지 (경계 1칸 직전까지) */
  private walkableTowardEdge(c: number, r: number, edge: EdgeDir, depth: number): boolean {
    for (let d = 1; d <= depth - 1; d++) {
      let cc = c, rr = r;
      if (edge === 'N') rr = r - d;
      else if (edge === 'S') rr = r + d;
      else if (edge === 'W') cc = c - d;
      else cc = c + d;
      if (cc < 0 || cc >= this.cols || rr < 0 || rr >= this.rows) break;
      if (!this.isWalkable(cc, rr)) return false;
    }
    return true;
  }

  /**
   * 277차 — 사람이 설 칸: 6칸 안에서 걷기 가능 + 차도 밖(`offRoadAt` — 지형 'road' · 차도 벡터 밴드 제외).
   * 없으면 `nearestWalkable`(옛 규칙). 이야기 인물 앵커 · 집 문 앞이 쓴다(사용자 리포트 — 차도 위 사람 옆에 차가 엉켰다).
   */
  private nearestStandable(c0: number, r0: number): { col: number; row: number } {
    const ok = (c: number, r: number): boolean =>
      c >= 1 && r >= 1 && c <= this.cols - 2 && r <= this.rows - 2 && this.isWalkable(c, r)
      && this.offRoadAt(c * TR + TR / 2, r * TR + TR / 2) && this.offRoadAt(c * TR + TR / 2, r * TR + TR - 2);
    // 338차 — 건물 그림 뒤에 가려지지 않는 칸을 먼저 찾고(큰 지도), 없으면 옛 기준
    return this.ringSearch(c0, r0, 6, (c, r) => ok(c, r) && !this.hiddenBehindBuilding(c, r))
      ?? this.ringSearch(c0, r0, 6, ok)
      ?? this.nearestWalkable(c0, r0);
  }

  /** (c0, r0)에서 가까운 순으로 `ok`인 칸 — 반지름 `maxR` 칸까지. 없으면 null */
  private ringSearch(c0: number, r0: number, maxR: number, ok: (c: number, r: number) => boolean): { col: number; row: number } | null {
    if (ok(c0, r0)) return { col: c0, row: r0 };
    for (let radius = 1; radius <= maxR; radius++) {
      let best: { col: number; row: number; d: number } | null = null;
      for (let dc = -radius; dc <= radius; dc++) {
        for (let dr = -radius; dr <= radius; dr++) {
          if (Math.abs(dc) !== radius && Math.abs(dr) !== radius) continue;
          const c = c0 + dc, r = r0 + dr;
          const d = dc * dc + dr * dr;
          if ((!best || d < best.d) && ok(c, r)) best = { col: c, row: r, d };
        }
      }
      if (best) return { col: best.col, row: best.row };
    }
    return null;
  }

  /**
   * 338차 — 그 칸에 선 사람(발 = 칸 아래 가운데)이 건물 그림 뒤에 가려지는가.
   * 큰 지도(타일 64px)는 벽이 캐릭터 키만큼 높아 건물 북쪽 한두 칸이 지붕에 가린다 — 말을 걸 사람 · 표식은 그 자리에 세우지 않는다.
   */
  private hiddenBehindBuilding(c: number, r: number): boolean {
    return mapArtScale(TR) > 1 && !!this.chunks?.behindBuildingArt(c * TR + TR / 2, r * TR + TR);
  }

  /** 338차 — 걷는 칸 가운데 건물 그림 뒤에 가려지지 않는 가장 가까운 칸(표식 · 장면 인물 자리) */
  private nearestVisibleWalkable(c0: number, r0: number): { col: number; row: number } {
    const w = this.nearestWalkable(c0, r0);
    if (!this.hiddenBehindBuilding(w.col, w.row)) return w;
    const inMap = (c: number, r: number): boolean => c >= 1 && r >= 1 && c <= this.cols - 2 && r <= this.rows - 2;
    return this.ringSearch(w.col, w.row, 6, (c, r) => inMap(c, r) && this.isWalkable(c, r) && !this.hiddenBehindBuilding(c, r)) ?? w;
  }

  /** (c,r)에서 가장 가까운 걷기 가능 타일을 나선형 탐색 (테두리 제외) */
  private nearestWalkable(c0: number, r0: number): { col: number; row: number } {
    const lo = 1, hiC = this.cols - 2, hiR = this.rows - 2;
    const clamp = (v: number, mn: number, mx: number) => Math.max(mn, Math.min(mx, v));
    c0 = clamp(c0, lo, hiC); r0 = clamp(r0, lo, hiR);
    if (this.isWalkable(c0, r0)) return { col: c0, row: r0 };
    for (let radius = 1; radius < Math.max(this.cols, this.rows); radius++) {
      for (let dc = -radius; dc <= radius; dc++) {
        for (let dr = -radius; dr <= radius; dr++) {
          if (Math.abs(dc) !== radius && Math.abs(dr) !== radius) continue;
          const c = c0 + dc, r = r0 + dr;
          if (c >= lo && c <= hiC && r >= lo && r <= hiR && this.isWalkable(c, r)) {
            return { col: c, row: r };
          }
        }
      }
    }
    return { col: c0, row: r0 };
  }

  // ═══════════════════════════════════════════════════
  // 건물 (레거시 맵 — POI 칸 북쪽에 합성 발자국이 서고, 문 옆에 간판)
  // ═══════════════════════════════════════════════════
  private drawPois(): void {
    this.buildings = [];
    const used = new Set<string>();
    this.mapData.pois.forEach((poi, i) => {
      const x = poi.col * TR + TR / 2;
      const y = poi.row * TR + TR / 2;
      const kind = BUILDING_KIND_CYCLE[i % BUILDING_KIND_CYCLE.length];
      // 261차 — 구 `bld_<kind>` 도트 건물 그림은 그리지 않는다. 건물은 `synthesizePoiBuildings`가 POI 칸 북쪽에 찍은 발자국을
      //   `renderLegacyBuildings`가 벡터 건물로 세운다. 여기선 거래 지점과 문 옆 간판만.
      // 217차 — 바닥 이름표는 그리지 않는다(이름은 다가가면 [F] 안내가 말한다)
      this.buildings.push({ x, y, kind, branch: { key: `${this.region}:${this.mapId}:poi${i}`, name: BUILDING_LABEL[kind] } });
      const at = this.shopSignSpot({ x, y }, (i + 1) * 7919, used);
      if (at) this.addShopSign(at.x, at.y, kind, { poi: i, door: { x, y }, via: at.via });
    });
  }

  // ═══════════════════════════════════════════════════
  // OSM 심리스 POI — 문(door) 규칙 · 청크 상주 마커 · 거래 연결 (OSM_TILEMAP_SPEC §4)
  // ═══════════════════════════════════════════════════
  /** SeamlessChunks 청크 한 변 타일 수와 동일해야 상주 훅과 키가 일치한다 (TR 32 → 32타일 = 1024px RT) */
  private static readonly SEAMLESS_CHUNK_TILES = Math.round(1024 / SEAMLESS_TR);

  /** POI 타입 폴백 라벨 (name 없는 공공 POI 표기) */
  private static readonly POI_LABEL: Partial<Record<RegionPoi['type'], string>> = {
    toilet: '공중화장실', police: '파출소', ferry_terminal: '여객터미널',
    lighthouse: '등대', viewpoint: '전망 포인트', fishing_spot: '낚시터',
    market: '시장', info: '관광안내소', fuel: '주유소',
  };

  /**
   * OSM POI → 상점 카탈로그 종류. 매핑되지 않는 시설(미용실 등)은 마커만 표시.
   * (SHOP_CATALOG 6종 프리셋을 재사용 — 지역 실상점 카탈로그는 후속)
   */
  private poiBuildingKind(poi: RegionPoi): BuildingKind | null {
    if (poi.type === 'restaurant') return 'restaurant';
    if (poi.type === 'cafe') return 'cafe';
    if (poi.type === 'market') return 'market';
    if (poi.type === 'pharmacy') return 'pharmacy';   // 129차 P7 — 구급품·제작 재료 판매
    if (poi.type === 'shop') {
      // 263차 — 위판장이 OSM에서 shop=supermarket으로 올라온 곳(부산공동어시장)도 이름으로 위판장이다
      if (/공동어시장|수협|위판|어판장|공판장|활어\s*센터/.test(poi.name ?? '')) return 'market';
      const k = poi.shopKind ?? '';
      if (k === 'convenience') return 'convenience';
      // 311차 — 편의점 체인(게임 상호 GX24 · QU · 세븐나인 · 미니스톱)이 OSM에서 shop=general로 올라온 곳은 생활용품점이 아니라 편의점이다
      //   (속초 general 12곳 중 11곳 — 사이소 물건(대 · 릴)을 파는 「GX24」가 생겼다)
      if (/^(GX24|QU|세븐나인|미니스톱|이마트24|CU|GS25|세븐일레븐)/.test(poi.name ?? '')) return 'convenience';
      // 311차 — 철물점(OSM shop=hardware · doityourself · paint · trade · 이름에 철물 · 공구 · 건재) — 전에는 생활용품점으로 묶었다
      // 366차 — 동물병원(보호소 겸 · 손 POI `shopKind: 'vet'` · OSM amenity=veterinary · 이름에 동물병원 · 동물의료)
      if (k === 'vet' || k === 'veterinary' || k === 'pet_grooming' || /동물병원|동물의료|동물메디컬/.test(poi.name ?? '')) return 'vet';
      if (k === 'hardware' || k === 'doityourself' || k === 'paint' || k === 'trade' || k === 'building_materials'
        || /철물|철몰|공구|건재|페인트/.test(poi.name ?? '')) return 'hardware';
      // 359(2) 옷가게 · 브랜드 매장(OSM shop=clothes · sports · outdoor(낚시 아님) · 손 POI `brand`) — 간판에 해안선 · 갯바위 · 먼바다면 그 브랜드 매장
      //   낚시 가게 이름에 「갯바위」가 들어가도 옷 매장이 아니다 — 옷 종류일 때만 브랜드를 본다
      const clothesKind = k === 'clothes' || k === 'fashion' || k === 'boutique' || k === 'sports'
        || (k === 'outdoor' && !/낚시|낚스|피싱|fishing|tackle/i.test(poi.name ?? ''));
      if (k === 'brand' || (clothesKind && brandOfShopName(poi.name) !== null)) return 'brand';
      if (clothesKind) return 'clothes';
      if (k === 'supermarket' || k === 'grocery' || k === 'greengrocer') return 'mart';
      // 292차 — 낚시용품점(OSM shop=fishing · 「낚시」가 든 outdoor · 게임 캡처 tackle). 전에는 fishing이 직판장이었다
      if (k === 'fishing' || k === 'tackle' || (k === 'outdoor' && /낚시|낚스|피싱|fishing|tackle/i.test(poi.name ?? ''))) return 'tackle';
      if (k === 'seafood' || k === 'fishery') return 'market';
      if (k === 'alcohol' || k === 'beverages' || k === 'pub') return 'pub';
      if (k === 'chemist' || k === 'medical_supply' || k === 'herbalist') return 'pharmacy';
      // 135차 — 생활용품점(사이소): Ch1 저가 장비 한 벌. 속초 실데이터 general 12 · variety_store 5
      if (k === 'general' || k === 'variety_store' || k === 'houseware'
        || k === 'department_store' || k === 'kiosk') return 'daily';
      // 238차 — 종묘사 · 화원 · 농자재(OSM shop=garden_centre · florist · agrarian · farm): 모종 · 씨앗 · 농약
      // 300차 — 손 POI `shopKind: 'nursery'`(빌릴 밭이 있는 고장의 종묘사)
      if (k === 'garden_centre' || k === 'florist' || k === 'agrarian' || k === 'farm' || k === 'nursery') return 'nursery';
      // 284차 — 방앗간(게임 캡처 POI `shopKind: 'mill'` · OSM 가게 이름이 방앗간 · 기름집인 곳)
      // 295차 — 지역 가공장(손 POI `shopKind: 'processor'` · 덕장 · 장아찌 · 순대집)
      if (k === 'processor' || /덕장|가공장|장아찌|순대집|건조장/.test(poi.name ?? '')) return 'processor';
      if (k === 'mill' || /방앗간|기름집/.test(poi.name ?? '')) return 'mill';
      return null;
    }
    return null;
  }

  /** 도로 밖으로 민 POI 문 수 (dev 로그 — 전 맵 검수 계측) */
  private poiNudged = 0;

  /** 문 좌표를 도로 벡터 밴드 밖으로 (밀 필요·밀 곳이 없으면 그대로) */
  private nudgePoiDoor(door: { x: number; y: number }): { x: number; y: number } {
    const n = this.chunks?.nudgeOffRoad(door.x, door.y);
    if (!n || !n.moved) return door;
    this.poiNudged++;
    return { x: n.x, y: n.y };
  }

  /**
   * 출입구 배치 규칙 (스펙 §4): 손 지정 door 필드가 우선, 없고 앵커가 건물(#) 안이면
   * 앵커에서 가장 가까운 걷기 가능 타일(r/. 우선)을 문 위치로 삼는다.
   */
  private resolvePoiDoor(poi: RegionPoi): { x: number; y: number } {
    const toWorld = (c: number, r: number): { x: number; y: number } =>
      ({ x: c * TR + TR / 2, y: r * TR + TR / 2 });
    if (poi.door) return toWorld(poi.door[0], poi.door[1]);
    // 258차 — 건물 그림 윤곽이 맞붙은 틈(몸이 들어가지 않는 칸)에는 문을 두지 않는다 — 윤곽대로 막으면 [F]가 닿지 않는다
    const fits = (c: number, r: number): boolean => !this.chunks || this.chunks.tileFitsBody(c, r);
    if (this.terrainAt(poi.tx, poi.ty) !== 'building' && fits(poi.tx, poi.ty)) return toWorld(poi.tx, poi.ty);
    // BFS ≤ 12타일 — 보도('sidewalk')/맨땅('land')을 우선. **차도는 최후 폴백**(101차 후속 4 —
    //  "도로 위에 횟집": 문 앞 상점 오브젝트가 차도를 침범하던 원인이 도로 우선 선택이었다)
    let anyWalkable: { c: number; r: number } | null = null;
    const seen = new Set<number>();
    const queue: [number, number, number][] = [[poi.tx, poi.ty, 0]];
    seen.add(poi.ty * this.cols + poi.tx);
    while (queue.length > 0) {
      const [c, r, d] = queue.shift()!;
      if (d > 12) break;
      const t = this.terrainAt(c, r);
      if ((t === 'sidewalk' || t === 'land' || t === 'grass') && this.terrainAt(c, r + 1) !== 'road' && fits(c, r)) return toWorld(c, r);
      if (!anyWalkable && t !== undefined && t !== 'water' && t !== 'building' && fits(c, r)) {
        anyWalkable = { c, r };
      }
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const k = nr * this.cols + nc;
        if (!seen.has(k)) { seen.add(k); queue.push([nc, nr, d + 1]); }
      }
    }
    if (anyWalkable) return toWorld(anyWalkable.c, anyWalkable.r);
    return toWorld(poi.tx, poi.ty);
  }

  /**
   * 217차 — 길가 좌판(노점)인가. 거래 종류가 직판장(`market`)이고 위판장(수협 · 활어센터 · 어판장)이 아니며,
   * 시장(OSM marketplace) · 이름에 시장/난전/노점/좌판 · 수산물 가게(shop=seafood)일 때.
   * 좌판은 노점 그림 + 상인이 서고, [F]가 들어가기가 아니라 상인과 바로 거래다(실내 없음).
   */
  private isStallPoi(poi: RegionPoi): boolean {
    if (this.poiBuildingKind(poi) !== 'market') return false;
    const name = poi.name ?? '';
    if (interiorTemplateOf('market', name) === 'auction') return false;
    return poi.type === 'market' || poi.shopKind === 'seafood' || /시장|난전|노점|좌판/.test(name);
  }

  /**
   * 261차 — 가게가 서는 건물의 꼴(구 프리팹 분류를 이어받았다 — 사용자 규칙 「편의점에 팝업스토어/횟집 금지」는 그대로).
   *  횟집 = 음식점/수산 상점 중 이름이 횟집·회센터·활어·물회·해물 계열 → 상가 1~2층
   *  좌판 = 시장 · 수산 좌판(`isStallPoi`) → 차양(기둥 + 천막) · 숙소 = 호텔/리조트(상가 6층) · 모텔/레지던스(상가 4층) · 민박/게스트하우스(주택 2층)
   *  은행 = 상가 3층. 그 밖(편의점 · 마트 · 카페 …)은 건물 윤곽이 있으면 그 건물, 없으면 간판만.
   * 반환 = 발자국 크기(타일) · 종류 · 층수. null = 발자국을 만들지 않는다.
   */
  private poiSynthSpec(poi: RegionPoi): { w: number; h: number; kind: RegionBuilding['kind']; levels: number } | null {
    const name = poi.name ?? '';
    const kind = poi.shopKind ?? '';
    const h = Math.abs(Math.imul(poi.osmId | 0, 2654435761) >>> 0) / 4294967296;
    const seafoodName = /횟집|회센터|회 센터|활어|물회|해물|수산|어시장|생선|횟/.test(name);
    if ((poi.type === 'restaurant' && seafoodName) || (poi.type === 'shop' && kind === 'seafood' && /횟집|회/.test(name))) {
      return { w: 3, h: 2, kind: 'commercial', levels: h < 0.5 ? 1 : 2 };
    }
    if (this.isStallPoi(poi)) return { w: 2, h: 1, kind: 'roof', levels: 1 };
    if (poi.type === 'lodging') {
      if (/호텔|hotel|리조트|resort|콘도/i.test(name)) return { w: 4, h: 3, kind: 'commercial', levels: 5 + (Math.floor(h * 3) % 3) };
      if (/모텔|motel|레지던스|스위트|하버뷰/i.test(name)) return { w: 3, h: 3, kind: 'commercial', levels: 4 };
      return { w: 3, h: 2, kind: 'house', levels: 2 };
    }
    if (poi.type === 'bank') return { w: 3, h: 2, kind: 'commercial', levels: 3 };
    // 그 밖의 가게(편의점 · 마트 · 음식점 · 카페 · 주점 · 약국 · 생활용품 · 종묘사)도 건물이 없으면 발자국을 받는다 —
    //   사용자 「표지판이 있는 위치가 해당 상가 건물들일텐데」: 간판만 홀로 선 가게가 없게. 위판장(경매)은 큰 창고(패널 지붕).
    const bk = this.poiBuildingKind(poi);
    if (!bk) return null;
    if (bk === 'market' && interiorTemplateOf('market', name) === 'auction') return { w: 4, h: 3, kind: 'industrial', levels: 1 };
    const size: Record<BuildingKind, [number, number]> = {
      convenience: [2, 2], mart: [3, 2], market: [3, 2], restaurant: [3, 2], cafe: [2, 2], pub: [2, 2], pharmacy: [2, 2], daily: [3, 2], nursery: [3, 2],
      mill: [2, 2], tackle: [3, 2], processor: [3, 2], hardware: [2, 2], clothes: [2, 2], brand: [3, 2], vet: [3, 2],
    };
    const [w, hh] = size[bk];
    return { w, h: hh, kind: 'commercial', levels: bk === 'mart' || bk === 'daily' || bk === 'pharmacy' ? 2 : (h < 0.5 ? 1 : 2) };
  }

  /**
   * 261차 — 가게(POI)가 있는데 건물 윤곽이 없는 자리에 **합성 발자국**을 찍는다(사용자 「구 에셋 건물 이미지들 … 전부 사용하지 않고 …
   * 지도 기반 건물들로 바꿔줘 … 표지판이 있는 위치가 해당 상가 건물들일텐데 거기에 반영을 잘 해줘」).
   * 구 프리팹(횟집 · 팝업 · 고층 · 주택 그림)이 서던 110곳 가운데 83곳은 가장 가까운 건물 윤곽이 4칸 넘게 떨어져 있었다(261차 실측) —
   * 그림만 빼면 간판만 남는다. 그래서 문 칸(앵커 · 차도면 가까운 땅) **북쪽**에 종류별 크기의 직사각형을 놓고 지형을 '#'로 찍은 뒤
   * `RegionBuilding` 윤곽으로 `BuildingArt`에 보낸다 — 걷기 · 충돌 · 미니맵 · 문 · 간판이 전부 같은 칸을 본다.
   *  조건: 전 칸이 맨땅 · 잔디 · 흙 · 광장('.' ',' 'd' 'p') · 기존 '#' · OSM 윤곽 · 다른 가게 앵커 · 차도 벡터 밴드(반폭 + 0.35칸) 밖.
   *  자리가 없으면 좌우 ±1 · ±2칸 → 한 칸 줄여서(최소 2×2 · 좌판 2×1) → 그래도 없으면 발자국 없이 간판만(원인은 dev 로그).
   *  이미 건물이 붙어 있는 가게(앵커가 '#'이거나 8이웃에 '#' · OSM 윤곽 안)는 그 건물의 가게다 — 만들지 않는다.
   * 레거시 맵(부산)은 `pois`(col · row)마다 상가 3×2, 홈타운은 보건소 오브젝트 자리(2×2 공공)만.
   */
  private synthesizePoiBuildings(): void {
    this.synthBuildings = [];
    this.synthTiles.clear();
    const cols = this.cols, nrows = this.rows;
    const rows = this.mapData.terrain.slice();
    const at = (c: number, r: number): string => (c < 0 || r < 0 || c >= cols || r >= nrows) ? '~' : (rows[r][c] ?? '~');
    const occupied = new Set<number>();
    // OSM 윤곽 안 칸(트림으로 '.'이 된 곳 포함)은 건물 자리다
    if (this.seamlessDef?.hasBuildings) {
      const osm = (this.cache.json.get(`rbuildings_${this.seamlessDef.dataRegion}`) as RegionBuilding[] | undefined) ?? [];
      for (const b of osm) {
        if (b.pts.length < 3) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [x, y] of b.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        for (let r = Math.max(0, Math.floor(y0)); r <= Math.min(nrows - 1, Math.ceil(y1)); r++) {
          for (let c = Math.max(0, Math.floor(x0)); c <= Math.min(cols - 1, Math.ceil(x1)); c++) {
            if (pointInPoly(c + 0.5, r + 0.5, b.pts)) occupied.add(r * cols + c);
          }
        }
      }
    }
    // 차도 벡터 밴드 — 세그먼트 bbox로 먼저 거른다
    const segs = this.regionRoads.flatMap((rd) => {
      const out: { ax: number; ay: number; bx: number; by: number; hw: number }[] = [];
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [ax, ay] = rd.pts[i], [bx, by] = rd.pts[i + 1];
        out.push({ ax, ay, bx, by, hw: rd.w / 2 });
      }
      return out;
    });
    // 세그먼트 격자 색인(16칸) + 칸별 기억 — 가게 400곳 × 후보 칸 수십을 세그먼트 4천과 다 비교하면 느리다
    const CELL = 16, gw = Math.ceil(cols / CELL) + 2;
    const segGrid = new Map<number, number[]>();
    segs.forEach((sg, i) => {
      const pad = sg.hw + 1;
      for (let gy = Math.floor((Math.min(sg.ay, sg.by) - pad) / CELL); gy <= Math.floor((Math.max(sg.ay, sg.by) + pad) / CELL); gy++) {
        for (let gx = Math.floor((Math.min(sg.ax, sg.bx) - pad) / CELL); gx <= Math.floor((Math.max(sg.ax, sg.bx) + pad) / CELL); gx++) {
          const k = (gy + 1) * gw + gx + 1;
          const list = segGrid.get(k);
          if (list) list.push(i); else segGrid.set(k, [i]);
        }
      }
    });
    const roadMemo = new Map<number, boolean>();
    const roadNear = (c: number, r: number, margin: number): boolean => {
      const mk = r * cols + c;
      const memo = roadMemo.get(mk);
      if (memo !== undefined) return memo;
      const px = c + 0.5, py = r + 0.5;
      let hit = false;
      for (const si of segGrid.get((Math.floor(py / CELL) + 1) * gw + Math.floor(px / CELL) + 1) ?? []) {
        const sg = segs[si];
        const hw = sg.hw + margin;
        if (px < Math.min(sg.ax, sg.bx) - hw || px > Math.max(sg.ax, sg.bx) + hw || py < Math.min(sg.ay, sg.by) - hw || py > Math.max(sg.ay, sg.by) + hw) continue;
        const vx = sg.bx - sg.ax, vy = sg.by - sg.ay;
        const l2 = vx * vx + vy * vy || 1;
        const t = Math.max(0, Math.min(1, ((px - sg.ax) * vx + (py - sg.ay) * vy) / l2));
        const dx = sg.ax + vx * t - px, dy = sg.ay + vy * t - py;
        if (dx * dx + dy * dy <= hw * hw) { hit = true; break; }
      }
      roadMemo.set(mk, hit);
      return hit;
    };
    // 1차는 맨땅 · 잔디 · 흙 · 광장만, 2차(`walk`)는 보도('w')도 — 길가 상가는 보도에 붙어 선다(동명항 횟집 거리처럼 보도 띠가 넓은 곳)
    const buildable = (c: number, r: number, walk: boolean): boolean => {
      const ch = at(c, r);
      if (ch !== '.' && ch !== ',' && ch !== 'd' && ch !== 'p' && !(walk && ch === 'w')) return false;
      if (occupied.has(r * cols + c)) return false;
      return !roadNear(c, r, 0.35);
    };
    const doorOk = (c: number, r: number): boolean => {
      const ch = at(c, r);
      return (ch === '.' || ch === 'w' || ch === ',' || ch === 'p' || ch === 's' || ch === 'd') && !roadNear(c, r, 0.35);
    };
    // 가게 자리 목록 — 심리스는 OSM POI(앵커 타일), 레거시는 pois(col · row) + 홈타운 보건소
    type Want = { id: string; name: string; tx: number; ty: number; w: number; h: number; kind: RegionBuilding['kind']; levels: number; fixed?: boolean };
    const wants: Want[] = [];
    if (this.seamlessDef) {
      for (const poi of this.regionPois) occupied.add(poi.ty * cols + poi.tx);   // 다른 가게 앵커 위에 짓지 않는다
      for (const poi of this.regionPois) {
        const spec = this.poiSynthSpec(poi);
        if (!spec) continue;
        // 이미 건물이 있는 가게 — 앵커가 '#'이거나 8이웃에 '#'(OSM 윤곽 건물은 그 '#' 칸이 앵커 자리 · 바로 옆에 있다)
        let near = false;
        for (let dr = -1; dr <= 1 && !near; dr++) for (let dc = -1; dc <= 1; dc++) if (at(poi.tx + dc, poi.ty + dr) === '#') { near = true; break; }
        if (near) continue;
        wants.push({ id: `syn_${poi.osmId || `${poi.tx}_${poi.ty}`}`, name: poi.name, tx: poi.tx, ty: poi.ty, ...spec });
      }
    } else {
      this.mapData.pois.forEach((poi, i) => {
        occupied.add(poi.row * cols + poi.col);
        wants.push({ id: `syn_${this.mapId}_${i}`, name: BUILDING_LABEL[BUILDING_KIND_CYCLE[i % BUILDING_KIND_CYCLE.length]], tx: poi.col, ty: poi.row, w: 3, h: 2, kind: 'commercial', levels: 1 + (i % 2) });
      });
      if (this.region === 'hometown') {
        for (const o of HOMETOWN_OBJECTS) {
          if (o.type !== 'clinic') continue;
          wants.push({ id: 'syn_clinic', name: '보건소', tx: o.tx, ty: o.ty, w: o.fw ?? 2, h: o.fh ?? 2, kind: 'public', levels: 1, fixed: true });
        }
      }
    }
    let made = 0, dropped = 0;
    const stamp = (c0: number, r0: number, w: number, h: number, wt: Want): void => {
      for (let r = r0; r < r0 + h; r++) {
        rows[r] = rows[r].slice(0, c0) + '#'.repeat(w) + rows[r].slice(c0 + w);
        for (let c = c0; c < c0 + w; c++) { occupied.add(r * cols + c); this.synthTiles.add(r * cols + c); }
      }
      this.synthBuildings.push({ id: wt.id, kind: wt.kind, levels: wt.levels, name: wt.name, pts: [[c0, r0], [c0 + w, r0], [c0 + w, r0 + h], [c0, r0 + h]] });
      made++;
    };
    for (const wt of wants) {
      if (wt.fixed) {
        // 오브젝트 자리 그대로(충돌은 오브젝트가 이미 막는다) — 지형만 '#'로 찍어 윤곽 단위가 서게 한다
        stamp(wt.tx, wt.ty, wt.w, wt.h, wt);
        continue;
      }
      // 문 칸 후보 — 앵커가 걷는 땅이면 그 칸부터, 가까운 땅(≤ 3칸)을 가까운 순으로 전부(길 건너 보도에만 자리가 나는 가게가 있다)
      const doorCands: [number, number][] = [];
      if (doorOk(wt.tx, wt.ty)) doorCands.push([wt.tx, wt.ty]);
      for (let rad = 1; rad <= 3; rad++) {
        for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
          if (doorOk(wt.tx + dx, wt.ty + dy)) doorCands.push([wt.tx + dx, wt.ty + dy]);
        }
      }
      if (doorCands.length === 0) { dropped++; if (import.meta.env.DEV) console.log(`[RegionField] 발자국 문 칸 없음 — ${wt.name} (${wt.tx},${wt.ty})`); continue; }
      // 크기 후보(원래 → 한 칸씩 줄여서) × 좌우 밀기 × 문 칸 후보 × (맨땅만 → 보도까지)
      const sizes: [number, number][] = [[wt.w, wt.h]];
      if (wt.w > 2) sizes.push([wt.w - 1, wt.h]);
      if (wt.h > 2) sizes.push([wt.w, wt.h - 1]);
      if (wt.w > 2 && wt.h > 2) sizes.push([wt.w - 1, wt.h - 1]);
      if (wt.h > 1 && (wt.w > 2 || wt.h > 2)) sizes.push([2, 2]);
      let placed = false;
      for (const walk of [false, true]) {
        for (const [dc, dr] of doorCands) {
          for (const [w, h] of sizes) {
            for (const shift of [0, -1, 1, -2, 2]) {
              const c0 = dc - Math.floor((w - 1) / 2) + shift, r0 = dr - h;
              if (c0 < 0 || r0 < 0 || c0 + w > cols || r0 + h > nrows) continue;
              let ok = true;
              for (let r = r0; r < r0 + h && ok; r++) for (let c = c0; c < c0 + w; c++) if (!buildable(c, r, walk)) { ok = false; break; }
              if (!ok) continue;
              stamp(c0, r0, w, h, wt);
              placed = true;
              break;
            }
            if (placed) break;
          }
          if (placed) break;
        }
        if (placed) break;
      }
      if (!placed) { dropped++; if (import.meta.env.DEV) console.log(`[RegionField] 발자국 자리 없음 — ${wt.name} (${wt.tx},${wt.ty})`); }
    }
    if (made > 0) this.mapData = { ...this.mapData, terrain: rows };
    if (import.meta.env.DEV && wants.length > 0) console.log(`[RegionField] 가게 건물 발자국 ${made}개 합성 · ${dropped}개 자리 없음 (${this.mapId})`);
  }

  /**
   * POI → 배경 NPC 역할. 138차 — 구 gem NPC 텍스처 5장 돌려막기를 폐기하고
   * **POI마다 고유 인물**을 `characterOf(id)`로 생성한다(같은 얼굴이 두 번 서지 않는다).
   * 반환 null이면 그 POI엔 NPC가 없다.
   */
  private poiNpcRole(poi: RegionPoi): CharRole | null {
    const h = Math.abs(Math.imul((poi.osmId | 0) ^ 0x5bd1, 2246822519) >>> 0) / 4294967296;
    if (poi.type === 'police') return 'official';
    // 217차 — 좌판에는 상인이 늘 선다(그 사람과 거래한다). 가게 · 음식점 · 숙소 문 옆에 서 있던 장식 인물은 걷었다 —
    //  가게 사람은 안(계산대)에 있다. 문 옆 인물이 「밖에서 장사하는 사람」으로 읽혔다(사용자 지적).
    if (this.isStallPoi(poi)) return 'vendor';
    if (poi.type === 'viewpoint' || poi.type === 'info') return h < 0.5 ? 'office' : null;
    if (poi.type === 'ferry_terminal' || poi.type === 'toilet') return h < 0.5 ? 'crew' : null;
    return null;
  }

  /**
   * 261차 — 가게마다 건물의 문 하나. POI 앵커가 들어 있는(또는 1.6칸 안의) 건물 그림 단위에 가게들을 모으고, 그 단위의 문 변(가장 아래
   * 남향 변) 위에 가게 수만큼 문을 둔다 — 앵커 x를 변에 사영하고 24px 간격으로 벌린다(변이 짧으면 공유). 그림의 문 · [F] 문 칸 · 간판이
   * 전부 이 점을 쓴다(사용자 「표지판이 있는 위치가 해당 상가 건물들일텐데 거기에 반영을 잘 해줘」).
   * 반환 = POI 인덱스 → 문 점(월드 px) · 없으면 null(건물이 없는 가게 · 차양).
   */
  private assignUnitDoors(): ([number, number] | null)[] {
    const out: ([number, number] | null)[] = this.regionPois.map(() => null);
    this.poiUnit = this.regionPois.map(() => null);
    if (!this.chunks) return out;
    const byUnit = new Map<BuildingUnit, number[]>();
    this.regionPois.forEach((poi, i) => {
      if (!this.poiBuildingKind(poi)) return;   // 거래하는 가게만 문을 받는다
      // 합성 발자국이 있는 가게는 그 건물(id 1:1) — 문 칸이 앵커에서 두세 칸 떨어진 경우도 잇는다
      const u = this.chunks!.unitById(`syn_${poi.osmId || `${poi.tx}_${poi.ty}`}`)
        ?? this.chunks!.unitNear(poi.tx * TR + TR / 2, poi.ty * TR + TR / 2, TR * 1.6)?.u ?? null;
      if (!u) return;
      this.poiUnit[i] = u;
      const list = byUnit.get(u);
      if (list) list.push(i); else byUnit.set(u, [i]);
    });
    for (const [u, idxs] of byUnit) {
      const e = doorEdgeOf(u);
      if (!e) continue;
      const dx = e.bx - e.ax, dy = e.by - e.ay;
      const L = Math.hypot(dx, dy) || 1;
      const minT = Math.min(0.84, 24 / L);
      // 앵커 x를 변에 사영(끝 8%는 피한다) → x 순으로 정렬 → 간격 벌리기
      const ts = idxs.map((i) => {
        const ax = this.regionPois[i].tx * TR + TR / 2;
        const t = Math.abs(dx) < 1e-3 ? 0.5 : (ax - e.ax) / dx;
        return { i, t: Math.max(0.08, Math.min(0.92, t)) };
      }).sort((a, b) => a.t - b.t);
      for (let k = 1; k < ts.length; k++) if (ts[k].t - ts[k - 1].t < minT) ts[k].t = ts[k - 1].t + minT;
      const over = ts[ts.length - 1].t - 0.92;
      if (over > 0) for (const t of ts) t.t = Math.max(0.08, t.t - over);
      this.chunks.setUnitDoors(u, ts.map((t) => e.ax + dx * t.t));
      const pts = doorPointsOf(u);
      ts.forEach((t, k) => { out[t.i] = pts[Math.min(k, pts.length - 1)] ?? null; });
    }
    return out;
  }

  /** POI 문 위치·청크 배정·거래 가능 목록 사전 계산 (create 1회) */
  /** 277차 — 칸(또는 점)이 차도 밖인가 — 지형 'road'도 아니고 차도 벡터 밴드(그림의 아스팔트)도 아니다 */
  private offRoadAt(x: number, y: number): boolean {
    if (this.terrainAt(Math.floor(x / TR), Math.floor(y / TR)) === 'road') return false;
    return !this.chunks || !this.chunks.onRoadBand(x, y);
  }

  /**
   * 277차 — 바깥에 서는 가게 사람(경찰 · 좌판 상인 · 사무실 · 선원)의 자리. 문 옆 18px(osmId로 좌우)이 기본이고,
   * 거기가 차도면 반대쪽 → 조금 위 → 조금 멀리를 본다. 다 차도면 null(세우지 않는다).
   * 사용자 리포트(백운포) — 차도 위에 선 가게 사람 · [F] 자리 옆으로 차가 멈추고 엉켰다.
   */
  private poiNpcSpot(door: { x: number; y: number }, side: 1 | -1): { x: number; y: number } | null {
    // 337 — 큰 지도는 문이 32px라 문 옆 자리도 그만큼 벌린다 · 지붕 뒤(가려지는 자리)는 건너뛰고 더 위쪽 자리도 본다
    const big = mapArtScale(TR) > 1;
    const a = big ? 34 : 18, b = big ? 60 : 30;
    const cands: [number, number][] = [[side * a, 8], [-side * a, 8], [side * a, -4], [-side * a, -4], [side * b, 8], [-side * b, 8]];
    if (big) for (const up of [-70, -120, -180]) cands.push([side * a, up], [-side * a, up]);
    for (const [dx, dy] of cands) {
      const x = door.x + dx, y = door.y + dy;
      if (big && this.chunks?.behindBuildingArt(x, y)) continue;
      const t = this.terrainAt(Math.floor(x / TR), Math.floor(y / TR));
      if (t === undefined || t === 'water' || t === 'building' || t === 'cliff') continue;
      if (!this.offRoadAt(x, y) || !this.offRoadAt(x, y - 10)) continue;
      if (this.chunks && (this.chunks.insideBuildingArt(x, y) || this.chunks.crossesRoad(door.x, door.y, x, y))) continue;
      return { x, y };
    }
    return null;
  }

  /**
   * 277차 — 문 자리가 끝내 차도 위면(건물 문이 정해지지 않은 가게 · 옛 BFS 폴백) 반경 3칸 안의 차도 밖 칸으로.
   * 길 건너는 받지 않는다. 못 찾으면 그대로.
   */
  private doorOffRoad(door: { x: number; y: number }): { x: number; y: number } {
    if (!this.chunks || this.offRoadAt(door.x, door.y)) return door;
    const c0 = Math.floor(door.x / TR), r0 = Math.floor(door.y / TR);
    let best: { x: number; y: number; d: number } | null = null;
    for (let dr = -3; dr <= 3; dr++) {
      for (let dc = -3; dc <= 3; dc++) {
        const c = c0 + dc, r = r0 + dr;
        const t = this.terrainAt(c, r);
        if (t === undefined || t === 'water' || t === 'building' || t === 'cliff' || t === 'road' || !this.chunks.tileFitsBody(c, r)) continue;
        const x = c * TR + TR / 2, y = r * TR + TR / 2;
        const d = Math.hypot(x - door.x, y - door.y);
        if (best && d >= best.d) continue;
        if (!this.offRoadAt(x, y) || this.chunks.insideBuildingArt(x, y) || this.chunks.crossesRoad(door.x, door.y, x, y)) continue;
        best = { x, y, d };
      }
    }
    return best ? { x: best.x, y: best.y } : door;
  }

  private prepareSeamlessPois(): void {
    this.buildings = [];
    this.poiDoors = [];
    this.miniShopMarkers = [];
    this.miniPlaceMarkers = [];
    this.poiByChunk.clear();
    const N = RegionFieldScene.SEAMLESS_CHUNK_TILES;
    const unitDoor = this.assignUnitDoors();
    this.poiUnitDoor = unitDoor;
    this.regionPois.forEach((poi, i) => {
      // 150차 — 문 좌표가 차도 벡터 밴드 안이면 땅으로 민다(사용자 리포트 "횟집이 도로 위에").
      //  ⚠ 106차 `trimBuildingsOnRoads`는 **타일**만 걷어냈고, 화면의 아스팔트는 101차 이후
      //     **도로 벡터 밴드**가 그린다 — 타일은 '.'인데 그림은 차도인 자리가 생긴다.
      //     `resolvePoiDoor`의 차도 회피는 타일 문자만 봐서 이 경우를 못 걸렀다.
      //  ⚠ 스프라이트가 아니라 **문**을 민다 — 거래 판정·NPC·미니맵 핀이 한 좌표를 공유하므로
      //     그림만 옮기면 "보이는 곳과 [F] 되는 곳"이 어긋난다.
      // 261차 — 건물의 문이 정해진 가게는 **그 문 앞 칸**(문 점에서 반 칸 남쪽 · 몸이 서는 칸)이 [F] 자리다. 밀린 자리가 건물 안이면 옛 규칙(BFS)으로.
      let door: { x: number; y: number } | null = null;
      const dp = unitDoor[i];
      if (dp) {
        const dc = Math.floor(dp[0] / TR), drr = Math.floor((dp[1] + TR * 0.5) / TR);
        let fallback: { x: number; y: number } | null = null;
        // 칸 하나를 [F] 자리로 시험 — 몸이 서는 땅이면 문 좌표(도로 밖으로 민 것) · 차도 위면 'band'(마지막 수단으로 보관) · 못 서면 null
        const probe = (c: number, r: number, x: number): { x: number; y: number } | 'band' | null => {
          const t = this.terrainAt(c, r);
          if (t === undefined || t === 'building' || t === 'water' || t === 'cliff' || !this.chunks!.tileFitsBody(c, r)) return null;
          const cand = this.nudgePoiDoor({ x, y: r * TR + TR / 2 });
          if (this.chunks!.insideBuildingArt(cand.x, cand.y)) return null;
          // 차도 밴드 위 문은 마지막 수단 — 길가에 바짝 붙은 건물은 문 앞 칸이 아스팔트일 수 있다
          if (t === 'road' || this.chunks!.onRoadBand(cand.x, cand.y)) { fallback ??= cand; return 'band'; }
          return cand;
        };
        for (const [c, r] of [[dc, drr], [dc - 1, drr], [dc + 1, drr], [dc, drr + 1]] as const) {
          const got = probe(c, r, Math.max(c * TR + 4, Math.min(c * TR + TR - 4, dp[0])));
          if (got && got !== 'band') { door = got; break; }
        }
        // 266차 — 넷이 다 막히면(이웃 윤곽 · 좁은 틈 · 물) 문 앞 칸에서 BFS ≤ 3칸 — [F] 자리가 그림의 문 곁을 떠나지 않게.
        //   옛 폴백(앵커 기준 `resolvePoiDoor` BFS ≤ 12)은 큰 건물에서 문 변 반대편(최대 9칸)에 [F]를 두어 벽 간판과 갈라졌다.
        // 277차 — 문 앞 넷이 **전부 차도 밴드**여도 찾는다(사용자 리포트 — 백운포 사거리 모서리 가게의 [F] 자리가 아스팔트라
        //   거래하러 선 주인공이 차에 치이고 차가 엉켰다). 그때는 4칸까지 · 길 건너(차도 중심선을 넘는 자리)는 받지 않는다 ·
        //   끝내 못 찾을 때만 차도 위 자리(`fallback`)를 쓴다.
        if (!door) {
          const reach = fallback ? 4 : 3;
          const seen = new Set<number>([drr * this.cols + dc]);
          const queue: [number, number, number][] = [[dc, drr, 0]];
          while (queue.length > 0 && !door) {
            const [c, r, d] = queue.shift()!;
            if (d > reach) break;
            if (d >= 2) {
              const got = probe(c, r, c * TR + TR / 2);
              if (got && got !== 'band' && !this.chunks!.crossesRoad(dp[0], dp[1], got.x, got.y)) { door = got; break; }
            }
            for (const [ddc, ddr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nc = c + ddc, nr = r + ddr;
              if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
              const k = nr * this.cols + nc;
              if (!seen.has(k)) { seen.add(k); queue.push([nc, nr, d + 1]); }
            }
          }
        }
        door ??= fallback;
      }
      if (!door) door = this.doorOffRoad(this.nudgePoiDoor(this.resolvePoiDoor(poi)));
      this.poiDoors.push(door);
      const key = `${Math.floor(poi.tx / N)},${Math.floor(poi.ty / N)}`;
      const list = this.poiByChunk.get(key);
      if (list) list.push(i);
      else this.poiByChunk.set(key, [i]);
      // 거래 가능 POI = 기존 건물 근접([F] 거래) 흐름에 그대로 편입
      const kind = this.poiBuildingKind(poi);
      if (kind) {
        this.buildings.push({
          x: door.x, y: door.y, kind,
          branch: {
            key: `${this.region}:osm:${poi.osmId || `${poi.tx},${poi.ty}`}`, name: poi.name || BUILDING_LABEL[kind],
            // 370차 — 음식점 갈래(도구가 적은 것 · 없으면 화면 이름으로)
            ...(kind === 'restaurant' ? { dine: poi.dine ?? dineStyleFromName(poi.name ?? '', poi.osmId || poi.tx * 7919 + poi.ty), seed: poi.osmId || poi.tx * 7919 + poi.ty } : {}),
          },
          stall: this.isStallPoi(poi) || undefined,
        });
        // 물품 상점(1)이 음식점·카페·주점(0)보다 미니맵 셀을 먼저 차지한다
        const goods = kind !== 'restaurant' && kind !== 'cafe' && kind !== 'pub';
        // 200차 — 지도 정보 카드: 이름 + 가게 종류(이름이 곧 종류면 생략) + 파는 것
        const shopName = poi.name || BUILDING_LABEL[kind];
        const dine = this.buildings[this.buildings.length - 1]!.branch.dine;   // 370차 — 식당 갈래
        const kindLabel = dine ? DINE_STYLES[dine].nameKo : BUILDING_LABEL[kind];
        this.miniShopMarkers.push({
          wx: door.x, wy: door.y,
          icon: RegionFieldScene.MINI_SHOP_ICON[kind], priority: goods ? 1 : 0,
          label: shopName,
          sub: shopName === kindLabel ? undefined : kindLabel,
          goods: dine ? dineGoodsLine(dine, this.region) : BUILDING_GOODS[kind],
          hours: shopHoursFor(kind, dine),   // 201차 — 카드에 지금 열림·닫힘 · 370 식당은 갈래마다
        });
      }
      else if ((poi.name ?? '') !== '' || RegionFieldScene.POI_LABEL[poi.type] !== undefined) {
        // 거래는 안 되지만 이름이 있는 장소 — 바닥 이름표 대신 미니맵 핀으로만 (143차)
        const placeKind = RegionFieldScene.POI_LABEL[poi.type];
        const placeName = poi.name || placeKind;
        this.miniPlaceMarkers.push({
          wx: door.x, wy: door.y, icon: 'mm_poi', priority: 0,
          label: placeName,
          sub: placeKind && placeKind !== placeName ? placeKind : undefined,
        });
      }
    });
  }

  /** 청크 상주 시작 — 해당 청크 POI 마커/라벨 생성 (스펙 §6-6: 상주 청크만 활성) */
  private loadChunkPois(cc: number, cr: number): void {
    const key = `${cc},${cr}`;
    if (this.poiObjects.has(key)) return;
    const list = this.poiByChunk.get(key);
    if (!list) return;
    const objs: Phaser.GameObjects.GameObject[] = [];
    const signDoors = new Set<string>();   // 239차 — 같은 문을 쓰는 가게는 간판 하나
    for (const i of list) {
      const poi = this.regionPois[i];
      const door = this.poiDoors[i];
      const kind = this.poiBuildingKind(poi);
      // 261차 — 구 건물 프리팹(Gemini 횟집 · 팝업 · 고층 파사드 · TopDown 주택 + 자체 충돌 · 야간 발광 · 가림)은 그리지 않는다.
      //   건물은 청크 아틀라스의 벡터 건물(합성 발자국 포함)이고, 가림 · 충돌 · 문도 거기서 온다(`SeamlessChunks`).
      // NPC (정적 — 문 옆에 선다, 충돌 있음)
      const role = this.poiNpcRole(poi);
      // 277차 — 서는 자리는 차도 밖(`poiNpcSpot`) · 차도뿐이면 세우지 않는다(차는 사람을 모르고 지나간다)
      const npcAt = role ? this.poiNpcSpot(door, (poi.osmId & 1) === 0 ? 1 : -1) : null;
      if (role && npcAt) {
        const nx = npcAt.x, ny = npcAt.y;
        // 깊이 = max(자기 y, 소속 건물 하단 y) — 문이 건물 북쪽이면 지붕 RT 뒤로 숨던 것(리포트 6)
        const bb = this.chunks?.buildingBoundsAt(poi.tx, poi.ty);
        // 337 — 벽이 캐릭터 키만큼 높은 큰 지도에서는 건물 앞으로 끌어내지 않는다(지붕 위에 선 것처럼 보였다 — 사용자 리포트).
        //   건물 뒤(북쪽)면 가려진다. 그래서 서는 자리를 고를 때 지붕 뒤를 피한다(`poiNpcSpot`).
        const depthY = mapArtScale(TR) > 1 ? ny : Math.max(ny, bb ? (bb.r1 + 1) * TR + 1 : 0);
        const ownerCfg = dressedOf(`poi_${poi.osmId}`, { role });   // 359 — 날씨 차림
        const sheet = ensureCharSheet(this, ownerCfg, CHAR_SCALE);
        const pad = (CHAR_CELL - 1 - CHAR_FOOT_Y) * CHAR_SCALE;
        // 좌판 상인은 손님(앞)을 본다
        const face = role === 'vendor' ? 'down' : nx > door.x ? 'left' : 'right';
        const img = this.add.image(nx, ny + pad, sheet, charFrameName(face, 0))
          .setOrigin(0.5, 1).setDepth(20 + depthY * Y_SORT.k + 0.0006);
        retextureOnVox(img, ownerCfg);   // 358 — 미리 구운 복셀 그림이 실리면 갈아입는다
        trackImage(`poi_${poi.osmId}`, { role }, ownerCfg, img);   // 359 — 날씨가 바뀌면 화면 밖에서 갈아입는다
        objs.push(img);
        const body = this.add.rectangle(nx, ny - 6, Math.max(12, img.displayWidth * 0.7), 12, 0, 0).setVisible(false);
        this.poiWalls?.add(body);
        objs.push(body);
      }
      // 217차 — 바닥의 점(「o」)과 이름표를 걷었다(사용자 지적 「날 것의 o 표시와 상호명」).
      //  가게는 문 옆에 **작은 간판**(기둥 + 판 + 종류 아이콘)이 선다 — 상호는 다가가면 [F] 안내가 말한다.
      //  거래가 없는 장소(정류장 · 여객터미널 …)는 땅에 아무것도 없고 지도(미니맵 · M)에만 핀이 있다.
      //  261차 — 가게마다 문이 하나씩이라 간판도 가게마다(같은 칸을 쓰는 문만 하나로 묶인다).
      if (kind && !this.townDesign) {   // 340차 — 재설계 건물은 간판이 정면에 있다(세움 간판을 따로 세우지 않는다)
        const wu = this.poiUnit[i], wdp = this.poiUnitDoor[i];
        // 266차 — [F] 자리가 그림의 문에서 2.5칸 넘게 떨어졌으면(옛 폴백) 벽 간판 대신 [F] 자리 옆에 세운다 — 간판은 거래하는 곳을 가리킨다
        const wallAt = wu && wdp && Math.hypot(door.x - wdp[0], door.y - wdp[1]) <= TR * 2.5 ? { u: wu, dp: wdp } : undefined;
        const at = this.shopSignSpot(door, poi.osmId | 0, signDoors, wallAt);
        // 370차 — 식당 간판 판은 갈래 색(횟집 남색 · 고깃집 주홍 …)
        const accent = kind === 'restaurant' && poi.dine ? DINE_STYLES[poi.dine].accent : undefined;
        if (at) objs.push(...this.addShopSign(at.x, at.y, kind, { poi: i, door, via: at.via }, at.depthY, accent));
      }
    }
    this.poiObjects.set(key, objs);
  }

  /**
   * 239차 — 간판 자리 규칙(사용자 확정): ① 문 양옆 가운데 **차도 · 건물이 아닌 쪽**에 선다(둘 다 되면 osmId로 좌우).
   * ② 문이 차도를 못 벗어났으면(양옆이 다 아스팔트) 문에서 가장 가까운 **보도 · 땅**(≤ 5타일)으로 옮긴다.
   * ③ 그런 자리도 없으면 세우지 않는다. 지붕 위(건물 타일 · 지붕 그림 아래)도 같은 규칙으로 내려온다.
   * ④ 같은 문(타일)을 쓰는 가게들은 간판 하나로 묶는다 — 217차의 문 옆 간판이 상가 한 채에 여섯 개씩 서서 밀도가 부담이었다.
   *
   * 266차 — **간판은 입구 바로 옆**(사용자 「표지판이 편의점이면, 도로 옆에 건물이 있고, 입구 바로 옆에 표지판이 서있게」).
   * 전 지역 감사(14지역 · 간판 3,057)에서 차도 벡터 밴드 안에 선 간판은 0이었지만, 문이 차도에 바짝 붙은 가게(497)의 간판이
   * ②의 BFS로 최대 5칸 떠밀려 길가에 홀로 섰다(523). 순서를 바꾼다:
   *   side(문 양옆 20px) → side2(36px · 한 칸 더) → **wall(건물 문 변 위 · 문 옆 18px — 벽에 붙는 간판, 건물 그림 앞에 그린다)**
   *   → bfs(≤ 2칸 — 건물 없는 가게 · 좌판) → 없으면 세우지 않는다.
   * 반환 = 기둥 밑 월드 px · 자리 종류 · 벽 간판은 깊이 기준 y(건물 바닥선 + 1). 없으면 null.
   */
  private shopSignSpot(
    door: { x: number; y: number }, seed: number, used: Set<string>, wall?: { u: BuildingUnit; dp: [number, number] },
  ): { x: number; y: number; via: 'side' | 'side2' | 'wall' | 'bfs'; depthY?: number } | null {
    const dkey = `${Math.floor(door.x / TR)},${Math.floor(door.y / TR)}`;
    if (used.has(dkey)) return null;
    const ok = (x: number, y: number): boolean => {
      const c = Math.floor(x / TR), r = Math.floor(y / TR);
      const t = this.terrainAt(c, r);
      if (t === undefined || t === 'building' || t === 'water' || t === 'road') return false;
      if (this.chunks?.onRoadBand(x, y)) return false;
      if (this.coveredByBuildingArt(x, y - 10)) return false;   // 판(기둥 위 20px)이 지붕에 가리지 않게
      return true;
    };
    const pref = (seed & 2) === 0 ? 1 : -1;
    for (const off of [20, 36]) {
      for (const side of [pref, -pref]) {
        const x = door.x + side * off, y = door.y + 10;
        if (ok(x, y)) { used.add(dkey); return { x, y, via: off === 20 ? 'side' : 'side2' }; }
      }
    }
    // 266차 — 벽 간판: 문 변을 따라 문 옆 18px, 윤곽 안쪽 2px(벽 발치). 기둥 · 판이 남향 벽 그림 위에 서고 건물보다 앞에 그려진다.
    //   변 끝(모서리)을 넘지 않게 안쪽 점이 바닥 윤곽 안인지 본다. 차양(roof) · 남향 변 없는 건물은 문 변이 없다.
    if (wall) {
      const e = doorEdgeOf(wall.u);
      if (e) {
        const dx = e.bx - e.ax, dy = e.by - e.ay, L = Math.hypot(dx, dy) || 1;
        const ex = dx / L, ey = dy / L;
        const nx = dy / L, ny = -dx / L;   // 바깥(남쪽) 법선 — 시계 방향 윤곽 · y 아래
        for (const side of [pref, -pref]) {
          const px = wall.dp[0] + side * 18 * ex, py = wall.dp[1] + side * 18 * ey;
          if (!pointInPoly(px - nx * 6, py - ny * 6, wall.u.poly)) continue;   // 모서리 밖
          const x = px - nx * 2, y = py - ny * 2;
          if (this.terrainAt(Math.floor(x / TR), Math.floor(y / TR)) === 'water') continue;
          used.add(dkey);
          return { x, y, via: 'wall', depthY: wall.u.bottomY + 1 };
        }
      }
    }
    // 건물이 없는 가게(좌판 · 차양) — 문 타일에서 BFS ≤ 2칸의 보도 · 땅
    const c0 = Math.floor(door.x / TR), r0 = Math.floor(door.y / TR);
    const seen = new Set<number>([r0 * this.cols + c0]);
    const queue: [number, number, number][] = [[c0, r0, 0]];
    let best: { x: number; y: number; d2: number } | null = null;
    while (queue.length > 0) {
      const [c, r, d] = queue.shift()!;
      if (d > 2) break;
      const t = this.terrainAt(c, r);
      if (d > 0 && (t === 'sidewalk' || t === 'land' || t === 'grass')) {
        const x = c * TR + TR / 2, y = r * TR + TR / 2 + 8;
        if (ok(x, y)) {
          const d2 = (x - door.x) ** 2 + (y - door.y) ** 2;
          if (!best || d2 < best.d2) best = { x, y, d2 };
        }
      }
      if (best && d >= 1) break;   // 가까운 고리에서 찾았으면 더 멀리 안 본다
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const k = nr * this.cols + nc;
        if (!seen.has(k)) { seen.add(k); queue.push([nc, nr, d + 1]); }
      }
    }
    if (!best) { this.signsDropped++; return null; }
    used.add(dkey);
    return { x: best.x, y: best.y, via: 'bfs' };
  }

  /** 세울 자리가 없어 뺀 간판 수(dev 계측) */
  private signsDropped = 0;

  /**
   * 217차 — 가게 간판(땅에 박힌 기둥 + 판 + 종류 아이콘). 판은 종류마다 색이 다르다.
   * 자리는 `shopSignSpot`(239차 규칙)이 정하고, y 정렬로 사람 앞뒤가 맞는다. `sx, sy` = 기둥 밑.
   */
  private addShopSign(
    sx: number, sy: number, kind: BuildingKind, meta?: { poi: number; door: { x: number; y: number }; via: string }, depthY?: number, accent?: number,
  ): Phaser.GameObjects.GameObject[] {
    const base = accent === undefined ? `poi_sign_${kind}` : `poi_sign_${kind}_${accent.toString(16)}`;
    const col: Record<BuildingKind, number> = {
      convenience: 0x2f8a57, mart: 0xc8662a, market: 0x2a6aa8, restaurant: 0xa8402a,
      cafe: 0x6a4a2a, pub: 0x7a2a3a, pharmacy: 0x2a8a7a, daily: 0xb83a4a, nursery: 0x4a8a3a, mill: 0x8a5a2a, tackle: 0x2a7ab8, processor: 0x9a6a3a, hardware: 0x5a6a7a, clothes: 0x8a4a7a, brand: 0x2a3a5a, vet: 0x3a9ab0,
    };
    // 339차 — 큰 지도(타일 64px)는 코드로 찍은 간판(48 × 68px · 도트 입자 2px · 아이콘 2배). 옛 판은 24 × 32px이라 문(32 × 50px) 옆에서 작았다
    const plate = accent ?? col[kind];
    const art = mapArtScale(TR) > 1 ? signboardTexture(this, plate) : null;
    if (art) {
      const depth = 20 + (depthY ?? sy) * Y_SORT.k + 0.0004;
      const board = this.add.image(sx, sy, art).setOrigin(0.5, SIGNBOARD.originY).setDepth(depth);
      board.setData('sign', meta ?? null);
      const out: Phaser.GameObjects.GameObject[] = [board];
      const icon = addPixelIcon(this, RegionFieldScene.MINI_SHOP_ICON[kind], sx, sy - SIGNBOARD.iconUp, SIGNBOARD.iconPx);
      if (icon) { icon.setDepth(depth + 0.00005); out.push(icon); }
      return out;
    }
    if (!this.textures.exists(base)) {
      const g = this.add.graphics();
      g.fillStyle(0x3a2616, 1); g.fillRect(10, 18, 4, 12);            // 기둥
      g.fillStyle(0x000000, 0.25); g.fillEllipse(12, 30, 14, 4);       // 그림자
      g.fillStyle(0x1a1410, 1); g.fillRect(0, 0, 24, 20);             // 판 테
      g.fillStyle(plate, 1); g.fillRect(1, 1, 22, 18);             // 판
      g.fillStyle(0xffffff, 0.18); g.fillRect(1, 1, 22, 3);            // 윗면 빛
      g.generateTexture(base, 24, 32);
      g.destroy();
    }
    const depth = 20 + (depthY ?? sy) * Y_SORT.k + 0.0004;   // 266차 — 벽 간판은 건물 바닥선 + 1(건물 그림 앞)
    const board = this.add.image(sx, sy, base).setOrigin(0.5, 30 / 32).setDepth(depth);
    board.setData('sign', meta ?? null);   // 266차 — 전 지역 간판 자리 감사(dev 하네스)가 읽는다
    const out: Phaser.GameObjects.GameObject[] = [board];
    const icon = addPixelIcon(this, RegionFieldScene.MINI_SHOP_ICON[kind], sx, sy - 30 + 10, 16);
    if (icon) { icon.setDepth(depth + 0.00005); out.push(icon); }
    return out;
  }

  /** 청크 상주 해제 — 마커 파괴 (프리팹·프롭도 같은 수명 규칙을 따른다 — §11) */
  private unloadChunkPois(cc: number, cr: number): void {
    const key = `${cc},${cr}`;
    for (const img of this.occludersByChunk.get(key) ?? []) this.faded.delete(img);
    this.occludersByChunk.delete(key);
    const objs = this.poiObjects.get(key);
    if (!objs) return;
    this.poiObjects.delete(key);
    for (const o of objs) o.destroy();
  }

  // ═══════════════════════════════════════════════════
  // dev 맵 편집기 (F7) · 순간이동 — 심리스 전용, 프로덕션 데드코드
  // ═══════════════════════════════════════════════════
  /**
   * 차도 안 건물 타일 정리(106차-b) — OSM 래스터화(terrain)와 도로 벡터가 어긋나 `'#'` 타일이
   * 아스팔트 밴드 위로 튀어나오는 곳이 많다(사용자: "도로 위로 건물 지형이 얹혀져 있다 —
   * 도로는 건드리지 말고 안쪽으로"). 도로 중심선에서 반폭 안에 **중심이 들어온** 건물 타일을
   * 맨땅('.')으로 바꿔 건물 가장자리를 안쪽으로 밀어 넣는다. 걷기·충돌·지붕이 함께 따라온다.
   * terrain 원본(JSON)은 그대로 — 로드 시 런타임 변환이라 전 지역에 일괄 적용된다.
   */
  /** trimBuildingsOnRoads가 바꾼 타일 키 — 편집기 저장 diff에서 제외(런타임 변환을 패치로 굽지 않기 위해) */
  private roadTrimmed = new Set<number>();

  private trimBuildingsOnRoads(): void {
    this.roadTrimmed.clear();
    if (this.regionRoads.length === 0) return;
    const rows = this.mapData.terrain.slice();
    let trimmed = 0;
    for (const rd of this.regionRoads) {
      const hw = rd.w / 2 - 0.05;
      if (hw <= 0) continue;
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [ax, ay] = rd.pts[i], [bx, by] = rd.pts[i + 1];
        const vx = bx - ax, vy = by - ay;
        const l2 = vx * vx + vy * vy || 1;
        const cMin = Math.max(0, Math.floor(Math.min(ax, bx) - hw - 1));
        const cMax = Math.min(this.cols - 1, Math.ceil(Math.max(ax, bx) + hw + 1));
        const rMin = Math.max(0, Math.floor(Math.min(ay, by) - hw - 1));
        const rMax = Math.min(this.rows - 1, Math.ceil(Math.max(ay, by) + hw + 1));
        for (let r = rMin; r <= rMax; r++) {
          for (let c = cMin; c <= cMax; c++) {
            if (rows[r][c] !== '#') continue;
            const px = c + 0.5, py = r + 0.5;
            const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
            const dx = ax + vx * t - px, dy = ay + vy * t - py;
            if (dx * dx + dy * dy > hw * hw) continue;
            rows[r] = rows[r].slice(0, c) + '.' + rows[r].slice(c + 1);
            this.roadTrimmed.add(r * this.cols + c);
            trimmed++;
          }
        }
      }
    }
    if (trimmed > 0) {
      this.mapData = { ...this.mapData, terrain: rows };
      console.log(`[RegionField] 차도 안 건물 타일 ${trimmed}개 정리 (건물을 도로 안쪽으로)`);
    }
  }

  /** 순간이동 — 월드 좌표(클램프) + 청크 즉시 상주 (충돌 바디는 로드 즉시라 관통 없음) */
  private devTeleport(x: number, y: number): void {
    const cx = Phaser.Math.Clamp(x, TR, this.worldW - TR);
    const cy = Phaser.Math.Clamp(y, TR, this.worldH - TR);
    this.clearCastFlight();
    this.playerBody.setPosition(cx, cy);
    this.playerBody.setVelocity(0, 0);
    this.chunks?.preloadAround(cx, cy);
    this.cameras.main.centerOn(cx, cy);
    this.hud?.pushLog(`[dev] 순간이동 → 타일 (${Math.floor(cx / TR)}, ${Math.floor(cy / TR)})`);
  }

  private toggleMapEditor(): void {
    if (isMapEditorOpen()) { closeMapEditor(); this.editGhost?.setVisible(false); this.hud?.pushLog('[dev] 맵 편집기 닫힘'); return; }
    openMapEditor(this.seamlessDef?.dataRegion ?? this.region,
      PROP_DEFS.map((d) => ({ id: d.id, label: d.label, cat: d.cat, thumb: tilesetPathOf(d.tex), scale: d.scale })), {
        onSave: () => this.editSavePatch(),
        onUndo: () => this.editUndoStroke(),
        onClose: () => { closeMapEditor(); this.editPreviewG?.clear(); this.editGhost?.setVisible(false); },
      });
    this.hud?.pushLog('[dev] 맵 편집기 열림 (F7) — 지형/프롭/지붕 편집 · 저장은 patch.json');
  }

  private editBeginStroke(p: Phaser.Input.Pointer): void {
    this.editPainting = true;
    this.editStrokePrev = new Map();
    this.editTexPrev = null;
    this.editDirty.clear();
    this.editApplyAt(p);
  }

  /** 포인터 위치에 현재 모드 적용 (드래그 중 반복 호출 — 지형은 브러시 크기, 프롭/지붕은 1타일) */
  private editApplyAt(p: Phaser.Input.Pointer): void {
    const w = this.pointerWorld(p);
    const tc = Math.floor(w.x / TR), trw = Math.floor(w.y / TR);
    if (tc < 0 || tc >= this.cols || trw < 0 || trw >= this.rows) return;
    const st = mapEditorState;
    if (st.mode === 'tile') {
      const half = Math.floor(st.brush / 2);
      // 개별 시트 셀(106차): 그림 오버라이드 + base 지형 문자를 함께 칠한다.
      //   ⚠ 걷기·충돌은 **지형 문자**가 결정한다 — 그림만 바꾸면 바다 위를 걷게 된다.
      const texList = this.regionPatch.tileTex ?? (this.regionPatch.tileTex = []);
      if (this.editTexPrev === null) this.editTexPrev = texList.map((t) => ({ ...t }));
      for (let dr = -half; dr <= half; dr++) {
        for (let dc = -half; dc <= half; dc++) {
          const c = tc + dc, r = trw + dr;
          if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) continue;
          const key = r * this.cols + c;
          const row = this.mapData.terrain[r];
          if (row[c] !== st.tileChar) {
            if (!this.editStrokePrev.has(key)) this.editStrokePrev.set(key, row[c]);
            this.mapData.terrain[r] = row.slice(0, c) + st.tileChar + row.slice(c + 1);
            const t = TERRAIN_BY_CHAR[st.tileChar] ?? 'land';
            this.terrain[r][c] = t;
            this.blocked[r][c] = t === 'water' || t === 'building' || t === 'cliff';
          }
          const at = texList.findIndex((t) => t.tx === c && t.ty === r);
          if (st.tileTex) {
            const entry = { tx: c, ty: r, tex: st.tileTex, rot: st.rot, fx: st.fx, fy: st.fy };
            if (at >= 0) texList[at] = entry; else texList.push(entry);
          } else if (at >= 0) {
            texList.splice(at, 1);           // 기본 지형 문자로 칠하면 그림 오버라이드는 해제
          }
          this.editDirty.set(key, { c, r });
        }
      }
      this.chunks?.setTileTex(texList);
      setMapEditorStatus(`지형 '${st.tileChar}'${st.tileTex ? ` + 셀 ${st.tileTex.replace(/^ts_/, '')}` : ''}`
        + ` — (${tc}, ${trw}) · 변경 ${this.editDirty.size}타일`);
      return;
    }
    if (st.mode === 'road') {
      // 드래그 중이면 정점 이동(재베이킹은 pointerup에서), 아니면 잡을 정점/세그먼트 탐색
      const px = w.x / TR, py = w.y / TR;
      if (this.editRoadDrag) {
        this.regionRoads[this.editRoadDrag.ri].pts[this.editRoadDrag.pi] = [Math.round(px * 10) / 10, Math.round(py * 10) / 10];
        this.editDrawPreview(p);
        return;
      }
      const hit = this.editRoadHit(px, py);
      if (!hit) { setMapEditorStatus('도로 정점(원)이나 선(세그먼트) 근처를 클릭하세요 · 우클릭 = 정점 삭제'); return; }
      this.editUndo.push({ tiles: new Map(), roads: this.regionRoads.map((r) => ({ ...r, pts: r.pts.map((q) => [q[0], q[1]] as [number, number]) })) });
      if (hit.kind === 'segment') {
        this.regionRoads[hit.ri].pts.splice(hit.pi + 1, 0, [Math.round(px * 10) / 10, Math.round(py * 10) / 10]);
        this.editRoadDrag = { ri: hit.ri, pi: hit.pi + 1 };
        setMapEditorStatus(`정점 삽입 — 도로 ${hit.ri} (${this.regionRoads[hit.ri].cls}) · 드래그로 위치 조정`);
      } else {
        this.editRoadDrag = { ri: hit.ri, pi: hit.pi };
        setMapEditorStatus(`정점 이동 — 도로 ${hit.ri} 정점 ${hit.pi}`);
      }
      return;
    }
    if (st.mode === 'roadNew') {
      // 클릭당 정점 1개 (드래그 반복 방지 — 프롭과 같은 스트로크 가드)
      if (this.editDirty.has(-1)) return;
      this.editDirty.set(-1, { c: -1, r: -1 });   // editFinishStroke의 invalidate 대상에서 제외
      this.editRoadNewAddPoint(w.x / TR, w.y / TR);
      return;
    }
    // 183차 — 층 브러시(드래그 가능 · 한 스트로크에 같은 칸은 한 번만)
    if (st.mode === 'level') {
      const key = trw * this.cols + tc;
      if (this.editDirty.has(key)) return;
      if (!this.editDirty.has(-2)) {
        this.editUndo.push({ tiles: new Map(), levels: (this.regionPatch.levels ?? []).map((l) => [l[0], l[1], l[2]] as [number, number, number]) });
        this.editDirty.set(-2, { c: -1, r: -1 });
      }
      const levels = this.regionPatch.levels ?? (this.regionPatch.levels = []);
      const half = Math.floor(st.brush / 2);
      for (let dr = -half; dr <= half; dr++) for (let dc = -half; dc <= half; dc++) {
        const c = tc + dc, r = trw + dr;
        if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) continue;
        const at = levels.findIndex((l) => l[0] === c && l[1] === r);
        const cur = at >= 0 ? levels[at][2] : 0;
        const next = Math.max(0, cur + st.levelDelta);
        if (at >= 0) { if (next === 0) levels.splice(at, 1); else levels[at][2] = next; }
        else if (next > 0) levels.push([c, r, next]);
        this.editDirty.set(r * this.cols + c, { c: -1, r: -1 });
      }
      this.editDirty.set(key, { c: -1, r: -1 });
      this.chunks?.setLevels(levels, this.regionPatch.stairs ?? [], true, false);   // 338차 — 자동 층은 붓을 뗄 때 한 번(`editFinishStroke`)
      const lv = levels.find((l) => l[0] === tc && l[1] === trw)?.[2] ?? 0;
      setMapEditorStatus(`층 ${st.levelDelta > 0 ? '+1' : '−1'} → (${tc}, ${trw}) = ${lv}층 · 층 지정 ${levels.length}칸`);
      return;
    }
    // 프롭/지붕/계단/피복은 스트로크당 1회 (드래그 반복 방지)
    if (this.editDirty.has(-1)) return;
    this.editDirty.set(-1, { c: tc, r: trw });
    if (st.mode === 'stair') {
      // 계단 = 1타일 전이. from = 낮은 변 이웃의 층, to = from + 1 (없으면 이 칸의 층 기준)
      const stairs = this.regionPatch.stairs ?? (this.regionPatch.stairs = []);
      this.editUndo.push({ tiles: new Map(), stairs: stairs.map((q) => ({ ...q })) });
      const lvAt = (c: number, r: number): number => (this.regionPatch.levels ?? []).find((l) => l[0] === c && l[1] === r)?.[2] ?? 0;
      const lowDir = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0], ne: [-1, 1], nw: [1, 1], se: [-1, -1], sw: [1, -1] }[st.stairDir];
      const from = lvAt(tc + lowDir[0], trw + lowDir[1]);
      const at = stairs.findIndex((q) => q.tx === tc && q.ty === trw);
      const entry = { tx: tc, ty: trw, dir: st.stairDir, from, to: from + 1 };
      if (at >= 0) stairs[at] = entry; else stairs.push(entry);
      this.chunks?.setLevels(this.regionPatch.levels ?? [], stairs);
      setMapEditorStatus(`계단 ${STAIR_DIR_LABEL[st.stairDir]} → (${tc}, ${trw}) ${from}층 → ${from + 1}층 · 계단 ${stairs.length}개`);
      return;
    }
    if (st.mode === 'armor') {
      const armor = this.regionPatch.armor ?? (this.regionPatch.armor = []);
      this.editUndo.push({ tiles: new Map(), armor: armor.map((q) => ({ ...q, sides: q.sides ? [...q.sides] : undefined })) });
      const comp = this.chunks?.breakwaterCompAt(tc, trw) ?? -1;
      if (comp < 0) { setMapEditorStatus('방파제 성분 타일(b)을 클릭하세요'); this.editUndo.pop(); return; }
      // 같은 성분의 기존 지정은 지운다(성분당 1건)
      for (let i = armor.length - 1; i >= 0; i--) if (this.chunks?.breakwaterCompAt(armor[i].tx, armor[i].ty) === comp) armor.splice(i, 1);
      const sides = st.armorSides.length ? [...st.armorSides] : undefined;
      armor.push({ tx: tc, ty: trw, kind: st.armorKind, ...(sides ? { sides } : {}) });
      this.chunks?.setArmor(armor);
      setMapEditorStatus(`피복 ${st.armorKind === 'tetrapod' ? '테트라포드' : st.armorKind === 'quay' ? '연석 직벽' : '사석'}${sides ? ` (${sides.join('/')})` : ' (전 방위)'} → 성분 #${comp} (${tc}, ${trw}) · 지정 ${armor.length}건`);
      return;
    }
    if (st.mode === 'prop') {
      const def = PROP_DEFS.find((d) => d.id === st.propId);
      if (!def) return;
      const tfm = { rot: st.rot, fx: st.fx, fy: st.fy };
      if (st.overlap) {
        // 자유 배치(106차) — 격자 스냅·겹침 검사 없이 포인터 위치 그대로. 충돌 바디도 만들지 않는다
        //   (테트라포드처럼 겹쳐 쌓는 무더기가 통째로 벽이 되면 안 된다).
        const fx = w.x / TR - 0.5, fy = w.y / TR - 0.5;
        this.editUndo.push({ tiles: new Map(), props: this.regionPatch.props.slice() });
        this.regionPatch.props.push({ tx: Math.round(fx * 4) / 4, ty: Math.round(fy * 4) / 4, id: st.propId, ...tfm, free: true });
        this.chunks?.setProps(this.regionPatch.props);
        this.chunks?.rebakeResident();
        setMapEditorStatus(`자유 배치 '${def.label}' → (${fx.toFixed(2)}, ${fy.toFixed(2)}) · ${st.rot * 90}°`
          + `${st.fx ? ' ↔' : ''}${st.fy ? ' ↕' : ''} · 총 ${this.regionPatch.props.length}개`);
        return;
      }
      const cells = this.propPlacementCells(def, tc, trw);
      const bad = cells.filter((k) => k.state === 'red');
      if (bad.length > 0) {
        setMapEditorStatus(`배치 불가 — ${bad[0].why} (${bad.length}칸) · O 키 = 겹침 허용`);
        return;
      }
      this.editUndo.push({ tiles: new Map(), props: this.regionPatch.props.slice() });
      this.regionPatch.props.push({ tx: tc, ty: trw, id: st.propId, ...tfm });
      this.chunks?.setProps(this.regionPatch.props);
      this.chunks?.rebakeResident();
      const warn = cells.some((k) => k.state === 'yellow') ? ' · [경고] 일부 칸이 차도/보도 위' : '';
      setMapEditorStatus(`프롭 '${def.label}' 배치 → (${tc}, ${trw}) · ${cells.length}칸 · 총 ${this.regionPatch.props.length}개${warn}`);
    } else if (st.mode === 'erase') {
      const before = this.regionPatch.props.length;
      this.editUndo.push({ tiles: new Map(), props: this.regionPatch.props.slice() });
      this.regionPatch.props = this.regionPatch.props.filter((q) => Math.abs(q.tx - tc) > 1.5 || Math.abs(q.ty - trw) > 1.5);
      this.chunks?.setProps(this.regionPatch.props);
      this.chunks?.rebakeResident();
      setMapEditorStatus(`프롭 제거 ${before - this.regionPatch.props.length}개 (3×3 범위)`);
    } else if (st.mode === 'roof') {
      const key = this.chunks?.buildingKeyAt(tc, trw);
      if (!key) { setMapEditorStatus('건물 타일을 클릭하세요'); return; }
      this.editUndo.push({ tiles: new Map(), roofs: { ...this.regionPatch.roofs } });
      this.regionPatch.roofs[key] = ((this.regionPatch.roofs[key] ?? 0) + 1) % 5;
      this.chunks?.setRoofOverrides(this.regionPatch.roofs);
      this.chunks?.rebakeResident();
      setMapEditorStatus(`지붕 팔레트 ${this.regionPatch.roofs[key]} — 건물 ${key}`);
    }
  }

  /**
   * 프롭 풋프린트 칸별 판정 (101차 후속 4 — 배치 UI 격자):
   *  green = 놓을 수 있음 · yellow = 가능하나 애매(차도/보도 위 비차량, 물가 등) · red = 불가
   *  (바다/건물 타일 · 다른 프롭 풋프린트와 겹침 · 맵 밖). 겹침 방지가 "오브젝트 중복 적층"을 막는다.
   */
  private propPlacementCells(def: PropDef, tc: number, trw: number): { c: number; r: number; state: 'green' | 'yellow' | 'red'; why?: string }[] {
    const fp = propFootprint(this, def, TR);
    const cL = tc - Math.floor((fp.w - 1) / 2);
    const rT = def.anchor === 'center' ? trw - Math.floor((fp.h - 1) / 2) : trw - fp.h + 1;
    // 기존 수동 프롭 점유 칸
    const occ = new Set<number>();
    for (const p of this.regionPatch.props) {
      const d = PROP_DEFS.find((x) => x.id === p.id);
      if (!d) continue;
      const f = propFootprint(this, d, TR);
      const l = p.tx - Math.floor((f.w - 1) / 2);
      const t = d.anchor === 'center' ? p.ty - Math.floor((f.h - 1) / 2) : p.ty - f.h + 1;
      for (let r = t; r < t + f.h; r++) for (let c = l; c < l + f.w; c++) occ.add(r * this.cols + c);
    }
    const out: { c: number; r: number; state: 'green' | 'yellow' | 'red'; why?: string }[] = [];
    for (let r = rT; r < rT + fp.h; r++) {
      for (let c = cL; c < cL + fp.w; c++) {
        if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) { out.push({ c, r, state: 'red', why: '맵 밖' }); continue; }
        const t = this.terrain[r][c];
        if (occ.has(r * this.cols + c)) { out.push({ c, r, state: 'red', why: '다른 오브젝트와 겹침' }); continue; }
        if (def.water) {
          out.push(t === 'water' ? { c, r, state: 'green' } : { c, r, state: 'red', why: '바다 타일에만' });
          continue;
        }
        if (t === 'water') { out.push({ c, r, state: 'red', why: '바다' }); continue; }
        if (t === 'building') { out.push({ c, r, state: 'red', why: '건물 타일' }); continue; }
        const vehicle = def.cat === '차량';
        if ((t === 'road' && !vehicle) || (t === 'sidewalk' && def.cat === '건물')) { out.push({ c, r, state: 'yellow' }); continue; }
        out.push({ c, r, state: 'green' });
      }
    }
    return out;
  }

  /** 도로 툴 — 포인터(타일 좌표) 근처의 정점(반경 0.4타일) 또는 세그먼트(0.35타일) 탐색 */
  private editRoadHit(px: number, py: number): { kind: 'vertex' | 'segment'; ri: number; pi: number } | null {
    let best: { kind: 'vertex' | 'segment'; ri: number; pi: number; d: number } | null = null;
    this.regionRoads.forEach((rd, ri) => {
      rd.pts.forEach((q, pi) => {
        const d = Math.hypot(q[0] - px, q[1] - py);
        if (d < 0.4 && (!best || d < best.d)) best = { kind: 'vertex', ri, pi, d };
      });
    });
    if (best) return best;
    this.regionRoads.forEach((rd, ri) => {
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [ax, ay] = rd.pts[i], [bx, by] = rd.pts[i + 1];
        const vx = bx - ax, vy = by - ay;
        const len2 = vx * vx + vy * vy || 1;
        const t = Phaser.Math.Clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1);
        const d = Math.hypot(ax + vx * t - px, ay + vy * t - py);
        if (d < 0.35 && t > 0.05 && t < 0.95 && (!best || d < best.d)) best = { kind: 'segment', ri, pi: i, d };
      }
    });
    return best;
  }

  /** 도로 툴 — 우클릭 정점 삭제 (정점 2개는 유지) */
  private editRoadDelete(p: Phaser.Input.Pointer): void {
    const w = this.pointerWorld(p);
    const hit = this.editRoadHit(w.x / TR, w.y / TR);
    if (!hit || hit.kind !== 'vertex') { setMapEditorStatus('삭제할 정점 근처에서 우클릭하세요'); return; }
    const rd = this.regionRoads[hit.ri];
    if (rd.pts.length <= 2) { setMapEditorStatus('정점이 2개뿐인 도로 — 삭제 불가'); return; }
    this.editUndo.push({ tiles: new Map(), roads: this.regionRoads.map((r) => ({ ...r, pts: r.pts.map((q) => [q[0], q[1]] as [number, number]) })) });
    rd.pts.splice(hit.pi, 1);
    this.editCommitRoads(`정점 삭제 — 도로 ${hit.ri}`);
  }

  /**
   * 새 도로 그리기 — 정점 추가 (101차 잔여 해소).
   * 접속 스냅: 기존 **정점** 0.45타일 안 = 그 정점 좌표로 스냅(노드 공유 → 교통 분기·마킹 컷 성립) ·
   * 기존 **세그먼트** 0.4타일 안 = 그 도로에 정점을 삽입하고 삽입점으로 스냅(T자 접속 —
   * 관통 도로는 정점이 있어야 노드가 된다). 그 외 = 0.1타일 스냅 자유 정점.
   * 마지막 정점과 같은 자리(0.3타일 안) 재클릭 = 확정.
   */
  private editRoadNewAddPoint(px: number, py: number): void {
    const pts = this.editRoadNewPts;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(px - last[0], py - last[1]) < 0.3) {
      this.editRoadNewCommit();
      return;
    }
    let np: [number, number] = [Math.round(px * 10) / 10, Math.round(py * 10) / 10];
    let snapMsg = '';
    // 정점 스냅 — 노드 키(0.1 반올림) 일치를 위해 기존 좌표를 그대로 쓴다
    let bestV: { q: [number, number]; d: number } | null = null;
    for (const rd of this.regionRoads) {
      for (const q of rd.pts) {
        const d = Math.hypot(q[0] - px, q[1] - py);
        if (d < 0.45 && (!bestV || d < bestV.d)) bestV = { q, d };
      }
    }
    if (bestV) {
      np = [bestV.q[0], bestV.q[1]];
      snapMsg = ' · 기존 정점에 접속';
    } else {
      const hit = this.editRoadHit(px, py);
      if (hit && hit.kind === 'segment') {
        // 관통 도로에 접속 정점 삽입 (undo 스냅샷 포함 — 그리기 취소 시 함께 되돌아간다).
        // 삽입점은 클릭점이 아니라 **선 위 투영점** — 기존 도로가 굴절되지 않는다.
        const rd = this.regionRoads[hit.ri];
        const [ax, ay] = rd.pts[hit.pi], [bx, by] = rd.pts[hit.pi + 1];
        const vx = bx - ax, vy = by - ay;
        const t = Phaser.Math.Clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
        np = [Math.round((ax + vx * t) * 10) / 10, Math.round((ay + vy * t) * 10) / 10];
        this.editUndo.push({ tiles: new Map(), roads: this.regionRoads.map((r) => ({ ...r, pts: r.pts.map((q) => [q[0], q[1]] as [number, number]) })) });
        this.regionRoads[hit.ri].pts.splice(hit.pi + 1, 0, np);
        snapMsg = ` · 도로 ${hit.ri}에 접속 정점 삽입`;
      }
    }
    pts.push(np);
    setMapEditorStatus(`새 도로 — 정점 ${pts.length}개${snapMsg} · Enter/같은 자리 재클릭 = 확정 · 우클릭 = 마지막 취소`);
  }

  /** 새 도로 확정 — regionRoads에 추가 후 공통 커밋 (정점 2개 미만이면 폐기) */
  private editRoadNewCommit(): void {
    const pts = this.editRoadNewPts;
    this.editRoadNewPts = [];
    if (pts.length < 2) { setMapEditorStatus('새 도로 취소 — 정점이 2개 미만'); return; }
    this.editUndo.push({ tiles: new Map(), roads: this.regionRoads.map((r) => ({ ...r, pts: r.pts.map((q) => [q[0], q[1]] as [number, number]) })) });
    const st = mapEditorState;
    this.regionRoads.push({ cls: st.roadCls, w: st.roadW, lanes: st.roadLanes, pts });
    this.editCommitRoads(`새 도로 추가 — ${st.roadCls} 폭 ${st.roadW} · 정점 ${pts.length}개`);
  }

  /** 새 도로 그리기 — 우클릭: 마지막 정점 취소 (없으면 안내만) */
  private editRoadNewUndoPoint(): void {
    if (this.editRoadNewPts.length === 0) { setMapEditorStatus('그리는 중인 새 도로 없음 — 클릭으로 시작하세요'); return; }
    this.editRoadNewPts.pop();
    setMapEditorStatus(`마지막 정점 취소 — 남은 정점 ${this.editRoadNewPts.length}개`);
  }

  /**
   * 301차 — 그릴 · 달릴 도로(core `pruneRoads`): 지도 안쪽의 간선 없는 짧은 토막(독도 접안시설 service 셋)과
   * 바다 위 도로를 뺀다. 편집기가 쥔 `regionRoads`는 그대로 둔다(저장 · 편집 대상은 원본).
   */
  private fieldRoads(): RegionRoad[] {
    if (this.townDesign) return this.regionRoads;   // 340차 — 계획기가 편 길은 토막 · 바다 위 도로가 없다
    return pruneRoads(this.regionRoads, this.mapData.terrain);
  }

  /** 도로 벡터 변경 확정 — 청크 재색인·재베이킹 + 교통 재구성 + 패치 오버라이드 기록 */
  private editCommitRoads(msg: string): void {
    this.regionPatch.roads = this.regionRoads;
    const fieldRoads = this.fieldRoads();   // 301차 — 편집 결과도 같은 규칙(토막 · 바다 위 도로 빼기 · 차량 예산)으로 그린다
    this.chunks?.setRoads(trimRoadEndsAtWater(clipRoadsUnderOverpasses(fieldRoads, this.fieldOverpasses()), this.mapData.terrain));
    this.traffic?.destroy();
    this.traffic = new TrafficSystem(this, fieldRoads, TR, vehicleBudget(fieldRoads), this.cols, this.rows, this.trafficSeed());
    if (this.chunks) this.traffic.bumps = this.chunks.speedBumps();
    this.wireTrafficLayers();
    setMapEditorStatus(`${msg} · 저장하면 patch.json roads 오버라이드 (타일 r/w는 판정용 — 필요하면 지형 탭에서 함께 칠하세요)`);
  }

  /** 편집기 프롭 모드 — 포인터 아래 풋프린트 격자 미리보기 (녹/황/적) · 도로 모드 — 정점/세그먼트 핸들 */
  /**
   * 호버 고스트(106차-b) — 선택한 타일/오브젝트의 **실물 스프라이트**를 반투명으로 커서에 붙인다.
   * 격자(녹/황/적)만으로는 회전·반전·실제 크기를 배치 전에 알 수 없다(사용자 리포트).
   */
  private editUpdateGhost(tex: string | null, x: number, y: number, opts?: { rot?: number; fx?: boolean; fy?: boolean; scale?: number; originY?: number }): void {
    if (!tex || !this.textures.exists(tex)) { this.editGhost?.setVisible(false); return; }
    if (!this.editGhost) this.editGhost = this.add.image(0, 0, tex).setDepth(61).setAlpha(0.55);
    const gh = this.editGhost;
    if (gh.texture.key !== tex) gh.setTexture(tex);
    gh.setVisible(true);
    gh.setPosition(x, y);
    gh.setOrigin(0.5, opts?.originY ?? 0.5);
    gh.setAngle((opts?.rot ?? 0) * 90);
    gh.setFlip(!!opts?.fx, !!opts?.fy);
    gh.setScale(opts?.scale ?? 1);
  }

  private editDrawPreview(p: Phaser.Input.Pointer): void {
    if (!this.editPreviewG) this.editPreviewG = this.add.graphics().setDepth(60);
    const g = this.editPreviewG;
    g.clear();
    if (!isMapEditorOpen()) { this.editGhost?.setVisible(false); return; }
    if (mapEditorState.mode === 'road' || mapEditorState.mode === 'roadNew') {
      this.editGhost?.setVisible(false);
      const cam = this.cameras.main.worldView;
      const x0 = cam.x / TR - 2, y0 = cam.y / TR - 2, x1 = cam.right / TR + 2, y1 = cam.bottom / TR + 2;
      const w = this.pointerWorld(p);
      const hit = this.editRoadDrag ? { kind: 'vertex' as const, ri: this.editRoadDrag.ri, pi: this.editRoadDrag.pi } : this.editRoadHit(w.x / TR, w.y / TR);
      this.regionRoads.forEach((rd, ri) => {
        let vis = false;
        for (const q of rd.pts) if (q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1) { vis = true; break; }
        if (!vis) return;
        g.lineStyle(2, hit?.ri === ri ? 0x4af2a1 : 0x9ad0ff, 0.9);
        for (let i = 0; i < rd.pts.length - 1; i++) {
          g.lineBetween(rd.pts[i][0] * TR, rd.pts[i][1] * TR, rd.pts[i + 1][0] * TR, rd.pts[i + 1][1] * TR);
        }
        rd.pts.forEach((q, pi) => {
          const active = hit?.kind === 'vertex' && hit.ri === ri && hit.pi === pi;
          g.fillStyle(active ? 0xf2d24a : 0xffffff, 1);
          g.fillCircle(q[0] * TR, q[1] * TR, active ? 6 : 4);
          g.lineStyle(1, 0x0a1628, 1);
          g.strokeCircle(q[0] * TR, q[1] * TR, active ? 6 : 4);
        });
      });
      if (mapEditorState.mode === 'road' && hit?.kind === 'segment') { g.fillStyle(0xf2d24a, 0.9); g.fillCircle(w.x, w.y, 5); }
      // 새 도로 — 그리는 중 폴리라인(초록) + 마지막 정점 → 커서 고스트 선
      if (mapEditorState.mode === 'roadNew') {
        const np = this.editRoadNewPts;
        if (np.length > 0) {
          g.lineStyle(3, 0x4af2a1, 0.95);
          for (let i = 0; i < np.length - 1; i++) {
            g.lineBetween(np[i][0] * TR, np[i][1] * TR, np[i + 1][0] * TR, np[i + 1][1] * TR);
          }
          g.lineStyle(2, 0x4af2a1, 0.5);
          g.lineBetween(np[np.length - 1][0] * TR, np[np.length - 1][1] * TR, w.x, w.y);
          np.forEach((q) => {
            g.fillStyle(0x4af2a1, 1);
            g.fillCircle(q[0] * TR, q[1] * TR, 5);
            g.lineStyle(1, 0x0a1628, 1);
            g.strokeCircle(q[0] * TR, q[1] * TR, 5);
          });
        }
        // 접속 스냅 표시 — 커서가 기존 정점/선 근처면 노란 링
        if (hit) { g.lineStyle(2, 0xf2d24a, 0.9); g.strokeCircle(w.x, w.y, 8); }
      }
      return;
    }
    const st = mapEditorState;
    if (st.mode === 'tile') {
      // 개별 시트 셀 = 실물 고스트 (기본 지형 문자는 그림이 해시 변형이라 고스트 없이 셀 테두리만)
      const w = this.pointerWorld(p);
      const tc = Math.floor(w.x / TR), trw = Math.floor(w.y / TR);
      if (tc < 0 || tc >= this.cols || trw < 0 || trw >= this.rows) { this.editGhost?.setVisible(false); return; }
      this.editUpdateGhost(st.tileTex, tc * TR + TR / 2, trw * TR + TR / 2, { rot: st.rot, fx: st.fx, fy: st.fy });
      const half = Math.floor(st.brush / 2);
      g.lineStyle(1, 0x9ad0ff, 0.9);
      g.strokeRect((tc - half) * TR + 0.5, (trw - half) * TR + 0.5, st.brush * TR - 1, st.brush * TR - 1);
      return;
    }
    if (st.mode !== 'prop') { this.editGhost?.setVisible(false); return; }
    const def = PROP_DEFS.find((d) => d.id === st.propId);
    if (!def) { this.editGhost?.setVisible(false); return; }
    const w = this.pointerWorld(p);
    const tc = Math.floor(w.x / TR), trw = Math.floor(w.y / TR);
    if (tc < 0 || tc >= this.cols || trw < 0 || trw >= this.rows) { this.editGhost?.setVisible(false); return; }
    const COLS = { green: 0x4af2a1, yellow: 0xf2d24a, red: 0xf25a4a } as const;
    const center = def.anchor === 'center' || st.rot !== 0;
    // 겹침 허용(106차) — 격자 판정 대신 **포인터 위치 고스트**(자유 배치라 칸 개념이 없다)
    if (st.overlap) {
      this.editUpdateGhost(def.tex, w.x, w.y, { rot: st.rot, fx: st.fx, fy: st.fy, scale: def.scale ?? 1 });
      return;
    }
    // 격자 배치 — 스냅 위치에 실물 고스트(spawnProp와 같은 앵커) + 판정 격자
    this.editUpdateGhost(def.tex, tc * TR + TR / 2, center ? trw * TR + TR / 2 : trw * TR + TR,
      { rot: st.rot, fx: st.fx, fy: st.fy, scale: def.scale ?? 1, originY: center ? 0.5 : 1 });
    for (const cell of this.propPlacementCells(def, tc, trw)) {
      g.fillStyle(COLS[cell.state], 0.28);
      g.fillRect(cell.c * TR, cell.r * TR, TR, TR);
      g.lineStyle(1, COLS[cell.state], 0.9);
      g.strokeRect(cell.c * TR + 0.5, cell.r * TR + 0.5, TR - 1, TR - 1);
    }
  }

  /** 183차 — 우클릭: 계단 제거 / 방파제 피복 지정 해제 */
  private editRemoveLevelSpec(p: Phaser.Input.Pointer): void {
    const w = this.pointerWorld(p);
    const tc = Math.floor(w.x / TR), trw = Math.floor(w.y / TR);
    if (mapEditorState.mode === 'stair') {
      const stairs = this.regionPatch.stairs ?? [];
      const at = stairs.findIndex((q) => q.tx === tc && q.ty === trw);
      if (at < 0) { setMapEditorStatus('제거할 계단이 없습니다'); return; }
      this.editUndo.push({ tiles: new Map(), stairs: stairs.map((q) => ({ ...q })) });
      stairs.splice(at, 1);
      this.chunks?.setLevels(this.regionPatch.levels ?? [], stairs);
      setMapEditorStatus(`계단 제거 (${tc}, ${trw}) · 계단 ${stairs.length}개`);
    } else {
      const armor = this.regionPatch.armor ?? [];
      const comp = this.chunks?.breakwaterCompAt(tc, trw) ?? -1;
      const before = armor.length;
      this.editUndo.push({ tiles: new Map(), armor: armor.map((q) => ({ ...q, sides: q.sides ? [...q.sides] : undefined })) });
      for (let i = armor.length - 1; i >= 0; i--) if (comp >= 0 && this.chunks?.breakwaterCompAt(armor[i].tx, armor[i].ty) === comp) armor.splice(i, 1);
      if (armor.length === before) { this.editUndo.pop(); setMapEditorStatus('이 성분에 피복 지정이 없습니다'); return; }
      this.chunks?.setArmor(armor);
      setMapEditorStatus(`피복 지정 해제 — 성분 #${comp} · 지정 ${armor.length}건 (규모 추정으로 복귀)`);
    }
  }

  /** 스트로크 확정 — 변경 타일을 패치에 기록하고 영향 청크 재베이킹 */
  private editFinishStroke(): void {
    this.editPainting = false;
    if (this.editRoadDrag) {
      const d = this.editRoadDrag;
      this.editRoadDrag = null;
      this.editCommitRoads(`정점 확정 — 도로 ${d.ri} 정점 ${d.pi}`);
      return;
    }
    if (this.editStrokePrev.size > 0 || this.editTexPrev) {
      this.editUndo.push({ tiles: this.editStrokePrev, ...(this.editTexPrev ? { tileTex: this.editTexPrev } : {}) });
      this.editStrokePrev = new Map();
      this.editTexPrev = null;
      this.editSyncTilePatch();
    }
    const dirty = [...this.editDirty.values()].filter((d) => d.c >= 0);
    const levelStroke = this.editDirty.has(-2);   // 층 붓 스트로크였다(183차 — 되돌리기 표시 키)
    this.editDirty.clear();
    if (dirty.length > 0) this.chunks?.invalidateTiles(dirty);
    else if (levelStroke) this.chunks?.setLevels(this.regionPatch.levels ?? [], this.regionPatch.stairs ?? []);   // 338차 — 손 지정 둘레의 자동 층을 다시
  }

  /** 패치의 tiles = 원본(seamless.json) 대비 현재 지형 차이 — 패치 자체를 원본 기준으로 재구성 */
  private editSyncTilePatch(): void {
    const dr = this.seamlessDef?.dataRegion ?? '';
    const base = this.cache.json.get(`rmap_${this.mapId}`) as RegionMapData | undefined;
    if (!base) return;
    const tiles: RegionPatch['tiles'] = [];
    for (let r = 0; r < this.rows; r++) {
      const cur = this.mapData.terrain[r], org = base.terrain[r] ?? '';
      if (cur === org) continue;
      for (let c = 0; c < this.cols; c++) {
        if (cur[c] === org[c]) continue;
        // 차도 안 건물 트림(런타임 변환)은 사용자 편집이 아니다 — 패치에 굽지 않는다(106차-b)
        if (cur[c] === '.' && this.roadTrimmed.has(r * this.cols + c)) continue;
        // 261차 — 가게 자리 합성 발자국('#')도 런타임 변환이다
        if (cur[c] === '#' && this.synthTiles.has(r * this.cols + c)) continue;
        tiles.push([c, r, cur[c]]);
      }
    }
    this.regionPatch.tiles = tiles;
    void dr;
  }

  private editUndoStroke(): void {
    const last = this.editUndo.pop();
    if (!last) { setMapEditorStatus('되돌릴 스트로크 없음'); return; }
    if (last.props) {
      this.regionPatch.props = last.props;
      this.chunks?.setProps(last.props);
      this.chunks?.rebakeResident();
    }
    if (last.roofs) {
      this.regionPatch.roofs = last.roofs;
      this.chunks?.setRoofOverrides(last.roofs);
      this.chunks?.rebakeResident();
    }
    if (last.roads) {
      this.regionRoads = last.roads;
      this.editCommitRoads('도로 되돌림');
    }
    if (last.tileTex) {
      this.regionPatch.tileTex = last.tileTex;
      this.chunks?.setTileTex(last.tileTex);
      this.chunks?.rebakeResident();
    }
    // 183차 — 층·계단·피복
    if (last.levels || last.stairs) {
      if (last.levels) this.regionPatch.levels = last.levels;
      if (last.stairs) this.regionPatch.stairs = last.stairs;
      this.chunks?.setLevels(this.regionPatch.levels ?? [], this.regionPatch.stairs ?? []);
    }
    if (last.armor) {
      this.regionPatch.armor = last.armor;
      this.chunks?.setArmor(last.armor);
    }
    const dirty: { c: number; r: number }[] = [];
    for (const [key, ch] of last.tiles) {
      const c = key % this.cols, r = Math.floor(key / this.cols);
      const row = this.mapData.terrain[r];
      this.mapData.terrain[r] = row.slice(0, c) + ch + row.slice(c + 1);
      const t = TERRAIN_BY_CHAR[ch] ?? 'land';
      this.terrain[r][c] = t;
      this.blocked[r][c] = t === 'water' || t === 'building' || t === 'cliff';
      dirty.push({ c, r });
    }
    if (dirty.length > 0) { this.editSyncTilePatch(); this.chunks?.invalidateTiles(dirty); }
    setMapEditorStatus(`되돌림 (타일 ${dirty.length}) · 남은 스트로크 ${this.editUndo.length}`);
  }

  /** vite dev 미들웨어로 patch.json 저장 (정본 pixelazed/ + 런타임 public/data/) */
  private async editSavePatch(): Promise<string> {
    const region = this.seamlessDef?.dataRegion ?? this.region;
    const res = await fetch(`/__dev/region-patch?region=${encodeURIComponent(region)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.regionPatch),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const t = this.regionPatch;
    const extra = ` · 층 ${t.levels?.length ?? 0} · 계단 ${t.stairs?.length ?? 0} · 피복 ${t.armor?.length ?? 0}`;
    this.hud?.pushLog(`[dev] patch.json 저장 — 타일 ${t.tiles.length} · 프롭 ${t.props.length} · 지붕 ${Object.keys(t.roofs).length}${extra}`);
    return `저장됨 — 타일 ${t.tiles.length} · 프롭 ${t.props.length} · 지붕 ${Object.keys(t.roofs).length}${extra}\n(재빌드 시 build_region_maps가 굽는다)`;
  }

  // ═══════════════════════════════════════════════════
  // 입력
  // ═══════════════════════════════════════════════════
  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys();

    // ESC: 설치 모드 취소 → 최상단 팝업 닫기 → 일시정지 메뉴 토글
    this.input.keyboard!.on('keydown-ESC', () => {
      if (GuideTour.blocksKey('Escape')) return;   // 188차 — 체험 가이드 중에는 창을 닫지 않는다
      // 컷씬 재생 중에는 일시정지 메뉴로 새지 않는다 — ESC = 컷씬 건너뛰기
      if (this.skipCinematic()) return;
      if (this.placing) { this.cancelPlacement(); return; }
      if (this.trapField?.hauling) { this.trapField.quitHaul(); return; }   // 408(2) 당기다 놓는다(통발은 물에 그대로)
      if (this.trapField?.placing) { this.trapField.cancelPlacement(); return; }
      if (this.stoveField?.placing) { this.stoveField.cancelPlacement(); return; }
      if (this.closeTopPopup()) return;
      // 215차 — 실내: 고를 거리 접기 · 앉아 있으면 일어서기.
      // 277차 — 그 밖의 ESC는 **밖으로 나가지 않고 일시정지 메뉴**다(사용자 지시 — 가게 · 직판장 · 마트 모두. 267 집과 같은 규칙).
      //   나가기는 문 매트를 밟는다.
      if (this.interior && !this.isPaused && this.interior.escape()) return;
      this.togglePauseMenu();
    });

    // 일시정지 메뉴 네비게이션 (열려 있을 때만 처리)
    this.input.keyboard!.on('keydown-UP', () => { if (this.isPaused) this.movePauseSel(-1); });
    this.input.keyboard!.on('keydown-DOWN', () => { if (this.isPaused) this.movePauseSel(1); });
    // ⚠ 채팅 Enter는 `isPaused`·팝업일 때 열리지 않으므로 이 핸들러와 겹치지 않는다 (145차)
    this.input.keyboard!.on('keydown-ENTER', () => { if (this.isPaused) this.activatePauseSel(); });

    // M: 미니맵 / I: 인벤토리 / S: 스테이터스 / U: 활용 / E: 상호작용·장비
    // 155차 — M = 전체 지도 오버레이(휠 줌). 미니맵 크기는 타이틀바 [−][+]가 맡는다.
    this.input.keyboard!.on('keydown-M', () => { if (this.hotkeyOk('KeyM')) this.toggleFullMap(); });
    this.input.keyboard!.on('keydown-I', () => { if (this.hotkeyOk('KeyI')) this.toggleInventory(); });
    this.input.keyboard!.on('keydown-F1', (e: KeyboardEvent) => { e.preventDefault?.(); if (!this.panelHotkeyBlocked && !GuideTour.blocksKey('F1')) this.openHelpLibrary(); });
    this.input.keyboard!.on('keydown-S', () => { if (this.hotkeyOk('KeyS')) this.toggleStatus(); });
    this.input.keyboard!.on('keydown-U', () => { if (this.hotkeyOk('KeyU')) this.toggleUtilization('tackles'); });
    this.input.keyboard!.on('keydown-B', () => { if (this.hotkeyOk('KeyB')) this.toggleCooler(); });
    this.input.keyboard!.on('keydown-R', (e: KeyboardEvent) => {
      // 편집기가 열려 있으면 R = 배치 회전(자전거 승·하차보다 우선 — 106차)
      if (isMapEditorOpen()) { rotateEditorPlacement(e.shiftKey ? -1 : 1); return; }
      if (!this.isPaused && !this.uiBlocked && !this.interior && this.hotkeyOk('KeyR')) this.toggleBike();
    });
    // N: 도감 & 조과첩 (발견 도감 — 인게임 열람. 복귀는 stop+resume)
    this.input.keyboard!.on('keydown-N', () => {
      if (this.isPaused || this.uiBlocked || !this.hotkeyOk('KeyN')) return;
      this.scene.pause();
      this.scene.launch('AnglerLogScene', { returnScene: 'RegionFieldScene' });
    });
    // E = 장비창 전용 · F = 상호작용 (122차 — 사용자 지시: E가 장비창과 혼용되던 것을 분리)
    this.input.keyboard!.on('keydown-E', () => { if (this.hotkeyOk('KeyE')) this.toggleEquipment(); });
    this.input.keyboard!.on('keydown-F', (ev: KeyboardEvent) => {
      if (this.isPaused || this.uiBlocked) return;
      if (this.interior) { if (!this.isTransitioning) this.interior.interact(); return; }   // 215차 — 실내 집기 · 앉은 자리 고를 거리
      // 160차 — 스토리 현장 지점은 무엇보다 먼저 소비한다. 같은 장소에서 도현수와
      // 마주쳐도 증거 연출/기록/보고의 순서를 건너뛸 수 없다(각본 게이트라 선택지로 내리지 않는다).
      if (this.nearStoryTrigger) { this.startStoryTrigger(this.nearStoryTrigger); return; }
      // 178차 — 선택 창에서 「채집」을 고른 직후엔 이 [F]를 채집에 넘긴다(홀드 동작)
      if (this.interactPrefer && this.time.now < this.interactPrefer.until) {
        this.interactPrefer = null;
        if (this.region === 'hometown' && this.forage?.hasNearSpot && this.hometownBlocked('forage')) return;   // 305차
        if (this.forage?.onInteractKey()) return;
      }
      this.interactPrefer = null;
      // Shift+F = 회수 의도가 분명하므로 선택 창을 띄우지 않고 구 순서대로 처리한다
      if (ev.shiftKey) { this.runLegacyInteract(true); return; }
      // 178차 — 상호작용이 겹치면 무엇을 할지 고른다 (하나면 바로 실행)
      this.farmField?.noteInteractKey();   // 402 — 「[F]를 누를 때」면 그 칸의 카드를 띄운다
      const opts = this.collectInteractOptions();
      if (!opts.length) { if (this.interactGuideBlocked) GuideTour.nudge(); return; }
      if (opts.length === 1) {
        const only = opts[0];
        // 후보가 하나인데 그 하나가 「펼쳐지는 것」이면(= 바닥에 물건만 여러 개) 그 목록을 바로 연다.
        // ⚠ 여기서 `run?.()`만 부르면 `run`이 없어 **[F]가 조용히 아무것도 하지 않는다**(실측).
        if (only.sub) { this.openInteractChoice(only.sub(), only.label); return; }
        only.run?.();
        return;
      }
      this.openInteractChoice(opts);
    });
    // L 면허 · K 스킬 · J 일지 (122차 복원)
    this.input.keyboard!.on('keydown-L', () => { if (this.hotkeyOk('KeyL')) this.togglePanel('license'); });
    this.input.keyboard!.on('keydown-K', () => { if (this.hotkeyOk('KeyK')) this.togglePanel('skill'); });
    this.input.keyboard!.on('keydown-J', () => { if (this.hotkeyOk('KeyJ')) this.togglePanel('journal'); });

    // ── 145차 지역 채널 채팅 — Enter로 열고 Enter로 보낸다 ──
    this.input.keyboard!.on('keydown-ENTER', () => {
      if (this.isPaused || this.popupStack.length > 0 || this.hud?.isComposing || GuideTour.blocking) return;
      if (this.interior?.menuOpen) return;   // 215차 — 앉은 자리 고를 거리의 Enter
      this.startCompose();
    });
    this.events.once('shutdown', () => this.endCompose());
    // 191차 — 프롤로그 말풍선 코치(마당 → 속초 직판장). 세대마다 새로 만든다(씬 인스턴스 재사용)
    this.coach = new PrologueCoach(this);
    // 219차 — 가이드 말풍선 · 테두리가 피할 창: DraggablePanel이 아닌 팝업(전체 지도 등)과 연출 화면
    GuideTour.setOccluders(this, () => [
      ...this.popupStack.map((e) => e.panel).filter((pnl) => !(pnl instanceof DraggablePanel) && pnl.active && (pnl as Phaser.GameObjects.Container).visible)
        .map((pnl) => (pnl as Phaser.GameObjects.Container).getBounds()),
      this.cinematic?.active ? new Phaser.Geom.Rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT) : null,
    ]);
    // 178차 — 인벤토리 우클릭 '내려놓기' → 캐릭터가 서 있는 자리에 둔다
    const onPlace = (item: InvItem, res: { ok: boolean; message: string }): void => {
      const r = this.placeItemFromInventory(item);
      res.ok = r.ok; res.message = r.message;
    };
    this.events.on('inventory-place', onPlace);
    this.events.once('shutdown', () => this.events.off('inventory-place', onPlace));
    // T: 통발 놓기 (121차 — 보유 통발 + 미끼 선택 → 물 위 클릭 설치)
    this.input.keyboard!.on('keydown-T', () => {
      if (this.isPaused || this.uiBlocked || this.interior || !this.hotkeyOk('KeyT')) return;
      this.trapField?.openDeploy();
    });
    // 408(2) 통발 줄 걷기 — ← → · A D도 손 하나씩 · 걸리면 마우스를 좌우로 흔든다
    for (const [k, side] of [['LEFT', 'L'], ['A', 'L'], ['RIGHT', 'R'], ['D', 'R']] as const) {
      this.input.keyboard!.on(`keydown-${k}`, (e: KeyboardEvent) => {
        if (e.repeat || !this.trapField?.hauling || this.uiBlocked || this.isPaused) return;
        this.trapField.haulInput(side);
      });
    }
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.trapField?.hauling || this.uiBlocked) return;
      this.trapField.haulShake(p.x - p.prevPosition.x);
    });
    // 371 — C = 던지기(왼쪽 버튼과 같다): 누르는 동안 젖힘 · 떼면 휘두름 · 휘두르는 도중 한 번 더 = 방아쇠
    this.input.keyboard!.on('keydown-C', (e: KeyboardEvent) => {
      // 408 통발을 들고 있으면 C = 통발 던지기(누른 만큼 멀리)
      if (this.trapField?.placing) {
        if (!e.repeat && !this.isPaused && !this.uiBlocked && !this.interior) this.trapField.beginHold();
        return;
      }
      // 405 대가 물에 있는 동안(기다림 창)은 C = 밑밥 — 던질 수 없으니 겹치지 않는다
      if (this.fpWin && !this.fpWin.expanded) {
        if (!e.repeat && !this.isPaused && !this.uiBlocked && !this.interior) this.beginFieldChum();
        return;
      }
      this.castCHeld = true;
      if (e.repeat || this.isPaused || this.uiBlocked || this.interior || this.placing || GuideTour.blocksKey('KeyC')) return;
      if (this.castTrigger()) return;
      this.tryStartCharge();
    });
    this.input.keyboard!.on('keyup-C', () => {
      if (this.trapField?.aiming) { this.trapField.releaseHold(); return; }   // 408
      if (this.chumAimOn) { this.releaseFieldChum(); return; }   // 405
      this.castCHeld = false; if (this.charging) this.releaseCast();
    });
    // 369 — 들고 다니는 채비 거두기(매달기 → 훅 키퍼 → 감아올리기) · 감긴 줄 풀기
    this.input.keyboard!.on('keydown-H', () => {
      if (this.isPaused || this.uiBlocked || this.interior || !this.hotkeyOk('KeyH')) return;
      this.toggleRigStow();
    });

    // 1~8: 퀵슬롯 선택 (팝업 열림 중엔 각 패널의 키 처리가 우선)
    const digitKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT'];
    digitKeys.forEach((key, i) => {
      this.input.keyboard!.on(`keydown-${key}`, () => {
        if (this.uiBlocked || GuideTour.blocksKey(`Digit${i + 1}`)) return;
        GameState.updatePlayer({ activeQuickslotIndex: i });
        this.hud?.refreshQuickslots();
      });
    });

    // ── dev: F7 맵 편집기 · Ctrl+좌클릭 순간이동 · Ctrl+Z 되돌리기 ──
    if (import.meta.env.DEV && this.seamless) {
      this.input.keyboard!.on('keydown-F7', () => this.toggleMapEditor());
      this.input.keyboard!.on('keydown-Z', (e: KeyboardEvent) => {
        if (e.ctrlKey && isMapEditorOpen()) this.editUndoStroke();
      });
      // 배치 변환 단축키 — X/Y 반전 · O 겹침 허용 토글 (편집기 열림 중에만)
      this.input.keyboard!.on('keydown-X', () => { if (isMapEditorOpen()) flipEditorPlacement('x'); });
      this.input.keyboard!.on('keydown-Y', () => { if (isMapEditorOpen()) flipEditorPlacement('y'); });
      this.input.keyboard!.on('keydown-O', () => { if (isMapEditorOpen()) toggleEditorOverlap(); });
      this.input.keyboard!.on('keydown-ENTER', () => {
        if (isMapEditorOpen() && mapEditorState.mode === 'roadNew') this.editRoadNewCommit();
      });
      this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
        if (this.editPainting && p.isDown) this.editApplyAt(p);
        if (isMapEditorOpen()) this.editDrawPreview(p);
        else this.editPreviewG?.clear();
      });
      this.input.on('pointerup', () => { if (this.editPainting) this.editFinishStroke(); });
      this.events.on('minimap-click', (nx: number, ny: number, ctrl: boolean) => {
        if (ctrl) this.devTeleport(nx * this.worldW, ny * this.worldH);
      });
    }

    // 371(6) 대를 세워 들고 있으면 마우스 휠 = 릴 드랙 노브(위로 조임 · 아래로 풂) — 머리 위에 칸 게이지가 잠깐 뜬다
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (dy === 0 || this.uiBlocked || !this.rodHeldUp() || !InventoryStore.reelSpec) return;
      const delta: 1 | -1 = dy < 0 ? 1 : -1;
      const n = stepReelDrag(delta);
      this.fieldDragHudUntil = this.time.now + 1400;
      if (n !== null) playDragClick(n / reelDragView().notches, delta > 0);
    });

    // 좌클릭 차지 캐스팅 (바다 인접 + 낚싯대 슬롯) / 설치 모드 중엔 설치 확정
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (import.meta.env.DEV && this.seamless && isMapEditorOpen() && p.rightButtonDown() && mapEditorState.mode === 'road') {
        this.editRoadDelete(p);
        return;
      }
      if (import.meta.env.DEV && this.seamless && isMapEditorOpen() && p.rightButtonDown() && mapEditorState.mode === 'roadNew') {
        this.editRoadNewUndoPoint();
        return;
      }
      if (import.meta.env.DEV && this.seamless && isMapEditorOpen() && p.rightButtonDown()
        && (mapEditorState.mode === 'stair' || mapEditorState.mode === 'armor')) {
        this.editRemoveLevelSpec(p);
        return;
      }
      if (import.meta.env.DEV && this.seamless && p.leftButtonDown()) {
        const ev = p.event as MouseEvent | undefined;
        if (ev?.ctrlKey) { const w = this.pointerWorld(p); this.devTeleport(w.x, w.y); return; }
        if (isMapEditorOpen()) { this.editBeginStroke(p); return; }
      }
      // 입력 조건(117차 피드백 2): "맵(지면)을 직접 클릭했을 때"만 캐스팅/설치 시도다.
      //   HUD 버튼·단축키 버튼·팝업·일시정지 메뉴 등 인터랙티브 오브젝트 위 클릭(over.length > 0)은
      //   그 오브젝트의 몫이지 맵 클릭이 아니다 — 힌트("바다 가까이에서 캐스팅하세요")도 여기서 끊는다.
      if (over.length > 0) return;
      // 375 기다림 창 — 우클릭은 챔질, 좌클릭은 던지지 않는다(대는 물에 있다)
      if (this.fpWin && !this.fpWin.expanded) { if (p.rightButtonDown()) this.strikeFpWindow(); return; }
      // 408(2) 통발 줄 걷기 — 왼쪽 · 오른쪽 버튼을 번갈아(손 하나씩)
      if (this.trapField?.hauling) {
        if (!this.uiBlocked && !this.isPaused) this.trapField.haulInput(p.rightButtonDown() ? 'R' : 'L');
        return;
      }
      if (this.trapField?.placing) {
        // 408 — 누르는 동안 고리가 나가고 떼면 던진다(C도 같다) · 우클릭 = 그만두기
        if (p.rightButtonDown()) this.trapField.cancelPlacement();
        else if (p.leftButtonDown()) this.trapField.beginHold();
        return;
      }
      if (this.stoveField?.placing) {
        if (p.rightButtonDown()) this.stoveField.cancelPlacement();
        else if (p.leftButtonDown()) { const pw = this.pointerWorld(p); this.stoveField.confirmAt(pw.x, pw.y); }
        return;
      }
      if (this.placing) {
        if (p.rightButtonDown()) this.cancelPlacement();
        else if (p.leftButtonDown()) this.confirmPlacement(p);
        return;
      }
      if (this.uiBlocked || this.isPaused || this.time.now < this.suppressClickUntil) return;
      if (this.interior) return;   // 215차 — 실내에서는 캐스팅하지 않는다
      // 247차 — 손 닿는 텃밭 칸을 누르면 손에 든 것을 그 칸에 쓴다(물뿌리개는 누르는 동안 붓는다)
      if (p.leftButtonDown() && this.farmField?.pointerDown()) return;
      if (p.leftButtonDown() && this.castTrigger()) return;   // 371 휘두르는 도중 = 방아쇠
      if (p.leftButtonDown()) this.tryStartCharge();
    });
    this.input.on('pointerup', () => { if (this.trapField?.aiming) { this.trapField.releaseHold(); return; } this.farmField?.pointerUp(); this.releaseCast(); });

    // 인벤토리 '설치하기' → 설치 모드 진입 (홈타운 전용 — InvItem.placeKey)
    this.events.off('placement-request');
    this.events.on('placement-request', (item: InvItem) => this.startPlacement(item));
    // 인벤토리 '통발 놓기' (121차)
    this.events.off('trap-place-request');
    this.events.on('trap-place-request', (item: InvItem) => this.trapField?.openDeploy(item));
    // 410 — 가방에서 살림통 열기 · 망태기 담그기
    this.events.off('livewell-open-request').on('livewell-open-request', () => this.openLiveWell('bakkan'));
    this.events.off('livenet-place-request').on('livenet-place-request', (item: InvItem) => this.liveNet?.place(item));
    // 인벤토리 '화구 설치' (154차)
    this.events.off('stove-place-request');
    this.events.on('stove-place-request', (item: InvItem) => this.stoveField?.openDeploy(item));
  }

  // ═══════════════════════════════════════════════════
  // 팝업 스택 관리 (ESC 최상단 우선 닫기)
  // ═══════════════════════════════════════════════════
  /** 패널을 만들어 씬/스택에 등록. factory는 close 콜백을 받아 패널을 생성 */
  private openPopup<T extends Phaser.GameObjects.Container>(
    factory: (close: () => void) => T,
    onClosed?: () => void,
  ): T {
    this.charging = false;
    this.chargeBar?.clear();

    let panel!: T;
    const close = (): void => {
      this.popupStack = this.popupStack.filter((e) => e.panel !== panel);
      panel.destroy();
      onClosed?.();
      this.flushPendingProgressScene();   // 235차 — 마지막 창이 닫히면 미뤄 둔 행동 결과 장면
      this.hud?.refreshQuickslots();
      // 닫기 클릭이 씬 pointerdown으로 이어져 캐스팅을 시도하지 않도록 유예
      this.suppressClickUntil = this.time.now + 250;
    };
    panel = factory(close);
    this.add.existing(panel);
    // 새로 연 팝업은 밴드 최상단 (122차 — 스킬 892 위에 일지 891이 열리면 통째로 가려졌다)
    if (panel instanceof DraggablePanel) panel.raiseToTop();
    this.popupStack.push({ panel, close });
    return panel;
  }

  /**
   * 211차 — 자지 않고 날짜가 넘어가 자정에 닫힌 장이 있으면 한 번 보여 준다(실시간 시계 — 지난 하루).
   * 창 · 컷씬 · 가이드 · 프롤로그 중이면 2초 뒤 다시 본다(최대 30번 — 1분).
   */
  private maybeShowUnseenDay(tries: number): void {
    if (!this.scene.isActive()) return;
    if (!LedgerStore.unseenClosed() && !GameState.hasWakeNote) return;
    const busy = this.popupStack.length > 0 || this.cinematicActive || GuideTour.blocking || prologueRunning() || this.isPaused;
    if (busy) { if (tries < 30) this.time.delayedCall(2000, () => this.maybeShowUnseenDay(tries + 1)); return; }
    const report = (): void => {
      const page = LedgerStore.unseenClosed();
      if (!page) return;
      const pages = LedgerStore.closedPages();
      LedgerStore.markShown(page.no);
      this.openPopup((close) => new DayReportPanel(this, pages, pages.length - 1, 'past', close));
    };
    // 213차 E — 꺼 둔 사이 잤다면 먼저 「잘 잤다 · 지금 몇 시」 혼잣말(이어하기는 집 앞에서 시작한다), 그다음 지난 하루
    const note = GameState.consumeWakeNote();
    if (!note) { report(); return; }
    this.openPopup((close) => new MonologuePanel(this, offlineWakeLines(note.offlineMs, getLocale() === 'en' ? 'en' : 'ko'), () => { close(); report(); }));
  }

  /** 213차 — 맡겨 둔 위판이 회차를 지났으면 정산하고 알린다(꺼 둔 사이 열린 회차는 들어오자마자) */
  private settleConsignments(): void {
    const r = settleDueConsignments();
    if (!r) return;
    if (r.netWon > 0) playCoin(r.netWon);
    this.events.emit('inventory-changed');
    this.shopPanel?.refresh();
    // 296차 — 유찰품은 집 우편함으로 온다(가방에 바로 넣지 않는다)
    this.hud?.pushLog(r.soldLots > 0
      ? `[위판] 맡겨 둔 물건 낙찰 ${r.soldLots}건 · 유찰 ${r.unsoldLots}건 — 실수령 ${r.netWon.toLocaleString()}원 (수수료 ${r.feeWon.toLocaleString()}원)${r.mailed ? ' · 유찰품은 집 우편함으로' : ''}`
      : `[위판] 맡겨 둔 물건이 유찰돼 집 우편함으로 돌아왔다 (${r.unsoldLots}건)`);
  }

  /** 최상단(가장 나중에 열린) 팝업 닫기. 닫은 게 있으면 true */
  private closeTopPopup(): boolean {
    if (!this.popupStack.length) return false;
    // 334차 — 창이 띄운 확인 창(모달 — 화면 맨 위)이 떠 있으면 ESC는 그것만 닫는다. 그 창이 맨 위가 아니어도 같다
    //  (가방의 「정말 버리시겠습니까?」가 떠 있는데 위에 있던 다른 창이 닫히거나, 가방만 닫혀 확인 창이 남던 길)
    for (const e of this.popupStack) {
      const m = e.panel as unknown as { closeModalChild?: () => boolean };
      if (m.closeModalChild?.()) return true;
    }
    // ESC = "시각적 최상단(포커스)" 팝업부터 (76차 — 클릭 포커스로 z순서가 바뀌면
    //  열림 순서(LIFO)와 어긋나므로 depth 최고 = 사용자가 보고 있는 패널을 닫는다.
    //  depth 동률이면 나중에 연 것(스택 뒤쪽) 우선 = 기존 LIFO와 동일).
    const top = this.popupStack.reduce((a, b) => (b.panel.depth >= a.panel.depth ? b : a));
    // 패널이 자식 팝업(도마 손질 등)을 먼저 닫아야 하면 ESC를 위임한다 —
    //  구 동작은 U패널을 통째로 destroy해 진행 중 손질의 부산물 레저가 조용히 소실됐다
    const intercept = top.panel as unknown as { onEscIntercept?: () => boolean };
    if (intercept.onEscIntercept?.()) return true;
    top.close();
    return true;
  }

  // ── 인벤토리 (I) ──
  private toggleInventory(atX?: number): void {
    if (this.invPanel) {
      const entry = this.popupStack.find((e) => e.panel === this.invPanel);
      entry?.close();
      return;
    }
    const x = atX ?? (GAME_WIDTH - 440) / 2;
    this.invPanel = this.openPopup(
      (close) => new InventoryPanel(this, x, 60, {
        onClose: close,
        onOpenDetail: (item) => this.openItemDetail(item),
        onOpenTackle: () => this.toggleUtilization('tackles', true),
      }),
      () => { this.invPanel = null; },
    );
  }

  // ── 스테이터스 (S) ──
  private toggleStatus(): void {
    if (this.statusPanel) {
      this.popupStack.find((e) => e.panel === this.statusPanel)?.close();
      return;
    }
    this.statusPanel = this.openPopup(
      (close) => new StatusPanel(this, 80, 80, close),
      () => { this.statusPanel = null; },
    );
    markPrologue('status');   // 188차 — 프롤로그 「상태 창(S)으로 몸 상태를 살핀다」
  }

  // ── 면허(L) · 스킬(K) · 일지(J) — 토글 (122차) ──
  private togglePanel(kind: 'license' | 'skill' | 'journal'): void {
    const cur = kind === 'license' ? this.licensePanel : kind === 'skill' ? this.skillPanel : this.journalPanel;
    if (cur) { this.popupStack.find((e) => e.panel === cur)?.close(); return; }
    if (kind === 'license') {
      this.licensePanel = this.openPopup((close) => new LicensePanel(this, (GAME_WIDTH - 720) / 2, 100, close), () => { this.licensePanel = null; });
    } else if (kind === 'skill') {
      this.skillPanel = this.openPopup((close) => new SkillTreePanel(this, { onClose: close }), () => { this.skillPanel = null; });
    } else {
      markPrologue('journal');   // 371 — 기록 먼저(창이 첫 화면에 그 목표를 체크된 채 그린다)
      this.journalPanel = this.openPopup((close) => new JournalPanel(this, {
        onClose: close,
        onOpenDay: (pages, idx) => { this.openPopup((c2) => new DayReportPanel(this, pages, idx, 'past', c2)); },
        onOpenConsign: () => this.openConsignList(false),
      }), () => { this.journalPanel = null; });
    }
  }

  // ── 장비 (E) ──
  /** 도움말 라이브러리 열기/토픽 이동 (116차) — 일반 팝업 밴드(890) · ESC LIFO 편입 */
  private openHelpLibrary(topic?: string): void {
    if (this.helpPanel) {
      if (topic) this.helpPanel.showTopic(topic);
      else this.popupStack.find((e) => e.panel === this.helpPanel)?.close();
      return;
    }
    this.helpPanel = this.openPopup(
      (close) => new HelpLibraryPanel(this, { onClose: close, initialTopic: topic }),
      () => { this.helpPanel = null; },
    );
  }

  private toggleEquipment(): void {
    if (this.equipPanel) {
      this.popupStack.find((e) => e.panel === this.equipPanel)?.close();
      return;
    }
    // 인체 배치형 장비창(382×674) — 세로가 길어 상단 22에 배치 (하단 696 ≤ 720)
    this.equipPanel = this.openPopup(
      (close) => new EquipmentPanel(this, GAME_WIDTH - 420, 22, close,
        () => { this.hud?.refreshQuickslots(); this.refreshCharacterLook(); }),
      () => { this.equipPanel = null; },
    );
  }

  /**
   * 배타적 플레이어 액션 잠금 — 진행 중엔 이동/자전거 승·하차/다른 액션 시작이 막힌다.
   * 현재는 낚시 캐스팅(차지~탄도 비행~1인칭 진입 전)만 해당.
   * ⚠️ 추후 해루질/채집 등 새 액션을 추가할 때는 액션별 진행 상태를 이 getter에
   * OR로 편입시켜 액션 간 독립성(동시 진행 금지)을 유지할 것 — 상태 플래그를
   * 별도로 두지 말고 각 액션의 원 상태(charging/castProj 등)에서 파생시킨다.
   */
  // ── 369 대를 들고 뛰다 생기는 초릿대 사고 ──
  /** 지난 프레임에 낸 속도(바닥 위 px/s) · 그때 뛰고 있었나 · 벽을 밀고 있었나 · 마지막으로 뛴 시각 */
  private carryPrevV = { x: 0, y: 0 };
  private carryWasFast = false;
  private carryPushing = false;
  private lastRunAt = -1e9;
  /** 훅 키퍼에 걸기 · 감긴 줄 풀기 동안 멈춰 선다 */
  private carryBusyUntil = 0;

  /** 371(6) 휠로 드랙을 돌린 뒤 머리 위 칸 게이지를 보일 때까지(시각 ms) */
  private fieldDragHudUntil = 0;
  private fieldDragG?: Phaser.GameObjects.Graphics;

  /**
   * 371(6) 머리 위 드랙 칸 게이지 — 칸 열둘 · 권하는 칸 황동 테 · 지금 칸까지 채움(줄보다 센 칸은 빨강).
   * 글 없이 칸과 색(R15) · 사람을 따라다닌다(화면 고정이 아니다).
   */
  private drawFieldDragHud(): void {
    const show = this.time.now <= this.fieldDragHudUntil && this.rodHeldUp() && !!this.playerBody;
    if (!show) { this.fieldDragG?.clear(); return; }
    const g = this.fieldDragG ?? (this.fieldDragG = this.add.graphics());
    g.clear();
    const v = reelDragView();
    const cw = 4, ch = 7, gap = 1, w = v.notches * (cw + gap) - gap;
    const x0 = Math.round(this.playerBody.x - w / 2), y0 = Math.round(this.playerBody.y - 74);
    g.setDepth(20 + this.playerBody.y * Y_SORT.k + 0.01);
    g.fillStyle(0x101820, 0.85); g.fillRect(x0 - 3, y0 - 3, w + 6, ch + 6);
    for (let i = 1; i <= v.notches; i++) {
      const x = x0 + (i - 1) * (cw + gap);
      const overLine = v.reelMaxKg * (i / v.notches) ** 2 >= v.lineCapKg;
      g.fillStyle(i <= v.notch ? cv(overLine ? 0xff5a4a : 0x4af2a1) : 0x2a3340, 1);
      g.fillRect(x, y0, cw, ch);
      if (i >= v.advisedLo && i <= v.advisedHi) { g.lineStyle(1, 0xc9a24a, 1); g.strokeRect(x - 0.5, y0 - 0.5, cw + 1, ch + 1); }
    }
  }

  /** 대를 세워 들고 있나(그림에 대가 있다 — 360) */
  private rodHeldUp(): boolean {
    return !!InventoryStore.handRod && this.charSprite?.getConfig().outfit.held === 'rod';
  }

  /** 사고가 날 수 있나 — 대를 세워 들었고, 첫날 안내처럼 [H]를 아직 못 쓰는 때가 아니다 */
  private carryActive(): boolean {
    return this.rodHeldUp() && prologueKeyAllowed('KeyH');
  }

  /** 지금 이 지역 바람(m/s · 불어오는 쪽) — 기상 실측 → 해양 관측 → 환경 */
  private carryWind(): { ms: number; fromDeg: number } {
    const env = GameState.environment.environment;
    const kma = ExternalDataStore.getKmaWeather(this.region);
    const marine = ExternalDataStore.getRegionMarineWeather(this.region);
    return {
      ms: kma?.windSpeedMs ?? marine?.windSpeedMs ?? env?.weather.windSpeedMs ?? 0,
      fromDeg: kma?.windDirectionDeg ?? env?.weather.windDirectionDeg ?? 0,
    };
  }

  /** 손에 든 대의 품질 배수(싼 대 1 · 고급 약 1/3) */
  private carryQuality(): number {
    const rod = InventoryStore.handRod;
    return gearQualityMult(rod?.basePrice ?? GEAR_REF_PRICE.rod, GEAR_REF_PRICE.rod);
  }

  /** [H] — 매달기 → 훅 키퍼(바늘이 있을 때) → 감아올리기 → 매달기. 줄이 감겼으면 서서 푼다 */
  private toggleRigStow(): void {
    if (!this.rodHeldUp() || this.playerActionLocked || this.time.now < this.carryBusyUntil) return;
    if (playerDangleKind() === 'none') { this.floatingHint('매단 채비가 없다'); return; }
    const R = TUNING.rodCarry;
    if (InventoryStore.rodTipWrapped) {
      this.carryBusyUntil = this.time.now + R.untangleMs;
      playSfx('work_step');
      this.time.delayedCall(R.untangleMs, () => {
        InventoryStore.rodTipWrapped = false;
        this.floatingHint('줄을 풀었다');
      });
      return;
    }
    const next = nextRigStow(InventoryStore.effectiveRigStow, InventoryStore.canHookKeeper());
    const done = (): void => {
      InventoryStore.rigStow = next;
      this.floatingHint(next === 'keeper' ? '훅 키퍼에 걸었다' : next === 'reeled' ? '끝까지 감아올렸다' : '풀어 내렸다');
    };
    playSfx(next === 'hang' ? 'unequip' : 'equip');
    if (next === 'keeper') { this.carryBusyUntil = this.time.now + R.keeperMs; this.time.delayedCall(R.keeperMs, done); } else done();
  }

  /** 대 끝이 상했다 — 고장을 붙이고 알린다(고장이 이미 있거나 잘 만든 대가 버티면 아무 일 없음) */
  private carryDamage(fault: 'rod_guide' | 'rod_tip', why: string): void {
    const rod = InventoryStore.handRod;
    if (!rod || !InventoryStore.setFault(rod, fault)) return;
    if (fault === 'rod_tip') InventoryStore.rodTipWrapped = false;
    playSfx('deny');
    shakeScreen(this, 120, 0.003);
    this.floatingHint(fault === 'rod_tip' ? '딱 — 초릿대가 부러졌다' : '툭 — 끝 가이드가 깨졌다');
    this.hud?.pushLog(`[장비] ${rod.name} — ${GEAR_FAULTS[fault].labelKo}. ${why}`);
  }

  /** 뛰다 대 끝이 닿았다(벽 · 가지 · 문틀) — 채비와 상관없다 · 걸으면 없다 */
  private carryImpact(kind: CarryImpact): void {
    if (!this.carryActive()) return;
    if (Math.random() >= carryImpactChance(kind, this.carryQuality())) return;
    const fault = carryImpactFault(!!InventoryStore.handRodSpec?.telescopic, Math.random());
    this.carryDamage(fault, kind === 'door' ? '뛰어 들어가다 문틀에 닿았다' : kind === 'branch' ? '뛰다 나뭇가지에 걸렸다' : '뛰다 대 끝이 부딪혔다');
  }

  /** 매단 채 뛰다 크게 흔들렸다 — 줄 감김 · 무거운 채비가 끝 가이드를 때림 */
  private carryJolt(): void {
    if (InventoryStore.rodTipWrapped || playerDangleKind() === 'none') return;
    const stow = InventoryStore.effectiveRigStow, q = this.carryQuality();
    if (Math.random() < carryTangleChance(stow, this.carryWind().ms, q)) {
      InventoryStore.rodTipWrapped = true;
      playSfx('work_miss');
      this.floatingHint('줄이 대 끝에 감겼다');
      this.hud?.pushLog('[장비] 매단 채비가 흔들려 줄이 대 끝에 감겼다 — 풀고 던지자.');
      this.maybeRodCarryTour('rod_unwrap');
      return;
    }
    const spec = InventoryStore.handRodSpec;
    if (!spec) return;
    if (Math.random() < carryHeavyHitChance(stow, rodLoadState(spec, InventoryStore.getRigTotalWeightG()), q)) {
      this.carryDamage('rod_guide', '무거운 채비가 흔들려 대 끝을 때렸다');
    }
  }

  /** 매 프레임(이동 뒤) — 흔들림(속도 변화) · 벽 부딪힘 판정. 방향과 상관없이 바닥 위 속도로 본다 */
  private updateRodCarry(): void {
    const body = this.playerBody.body as Phaser.Physics.Arcade.Body | null;
    if (!body) return;
    const v = { x: body.velocity.x, y: body.velocity.y };
    const fast = (this.running || GameState.isMounted) && (v.x !== 0 || v.y !== 0);
    if (fast) this.lastRunAt = this.time.now;
    const held = this.carryActive() && !this.playerActionLocked;
    if (held) {
      const walk = (this.seamless ? 210 : 150) * (TR >= 48 ? TUNING.vitals.bigMapWalkMult : 1);
      if (isCarryJolt(this.carryPrevV, v, walk, this.carryWasFast)) this.carryJolt();
      // 벽을 미는 첫 프레임 — 지난 물리 단계에서 막힌 쪽으로 계속 가려 한다
      const b = body.blocked, t = body.touching;
      const pushing = ((b.left || t.left) && v.x < 0) || ((b.right || t.right) && v.x > 0)
        || ((b.up || t.up) && v.y < 0) || ((b.down || t.down) && v.y > 0);
      if (pushing && !this.carryPushing && this.carryWasFast && this.carryHitIsWall(v)) this.carryImpact('wall');
      this.carryPushing = pushing;
      // 처음 한 번 — 매단 채 뛰면 거두기를 가리킨다
      if (fast && InventoryStore.effectiveRigStow === 'hang' && !InventoryStore.rodTipWrapped && playerDangleKind() !== 'none') this.maybeRodCarryTour('rod_stow');
    } else this.carryPushing = false;
    this.carryPrevV = v;
    this.carryWasFast = fast;
    // 채비를 다 뗐으면 감긴 줄도 없다
    if (InventoryStore.rodTipWrapped && (!InventoryStore.handRod || playerDangleKind() === 'none')) InventoryStore.rodTipWrapped = false;
  }

  /** 막힌 쪽이 대 끝이 닿는 것(건물 · 절벽 · 나무 줄기)인가 — 물가 · 사람 · 층 턱은 대 끝이 닿지 않는다 */
  private carryHitIsWall(v: { x: number; y: number }): boolean {
    const l = Math.hypot(v.x, v.y) || 1;
    const x = this.playerBody.x + (v.x / l) * TR * 0.6, y = this.playerBody.y + this.PLAYER_FOOT_OFFSET + (v.y / l) * TR * 0.6;
    const t = this.terrainAt(Math.floor(x / TR), Math.floor(y / TR));
    if (t === 'building' || t === 'cliff') return true;
    return (this.chunks?.canopiesNear(x, y, TR) ?? []).some((img) => Math.abs(img.x - x) < TR * 0.5 && Math.abs(img.y - y) < TR * 0.5);
  }

  /** 369 — 뛰어 와서 곧장 문으로 들어가면 문틀에 대 끝이 닿을 수 있다 */
  private carryDoorCheck(): void {
    if (this.time.now - this.lastRunAt < TUNING.rodCarry.doorRunGraceMs) this.carryImpact('door');
  }

  /** 369 — 처음 한 번 가리킴(R15): 매단 채 뛰면 「[H] 거두기」 · 감기면 「[H] 풀기」 */
  private maybeRodCarryTour(id: 'rod_stow' | 'rod_unwrap'): void {
    if (GuideTour.busy || tourSeen(id) || this.uiBlocked) return;
    maybeStartTour(this, () => ({
      id,
      alive: () => this.sys.isActive() && this.rodHeldUp() && !this.interior,
      steps: [{
        text: id === 'rod_stow' ? '[H] 거두기' : '[H] 풀기',
        passive: true,
        target: () => this.playerScreenRect(),
        wait: () => (id === 'rod_stow' ? InventoryStore.effectiveRigStow !== 'hang' : !InventoryStore.rodTipWrapped),
      }],
    }));
  }

  /** 408(2) 통발 줄을 걷는 자세(바라볼 쪽 · 두 장 중 하나) */
  private trapHaulPose: { dx: number; dy: number; frame: 0 | 1 } | null = null;

  private get playerActionLocked(): boolean {
    // 362 — 휘두름 · 엉킴 풀기 · 내려앉은 채비(1인칭으로 넘어가기 전) · 되감기도 던지기 안이다
    // 408(2) — 통발 줄을 걷는 동안은 그 자리에 숙여 있다
    return !!this.trapField?.hauling || this.charging || this.castProj !== null || !!this.castSwing || !!this.castTangle || this.castSettleAt > 0 || this.castRetrieving;
  }

  // ── 자전거 (R) — 승·하차 토글, 탑승 중 이동 속도 2배 ──
  private toggleBike(): void {
    if (this.playerActionLocked) {
      this.floatingHint('낚시 중에는 자전거를 탈 수 없습니다');
      return;
    }
    // 자전거는 인벤토리(기타)에 보유해야 탈 수 있다.
    // 219차 — 자전거가 없으면 **아무 말도 하지 않는다**(사용자 지적: 자전거를 모르는 사람이 R을 잘못 눌렀는데
    //  「자전거를 보유해야 탈 수 있다」가 뜨면 요구하지도 않은 정보가 튀어나온 것처럼 보인다). 안내는 자전거를 얻은 뒤 코치가 한다.
    if (!GameState.isMounted && !InventoryStore.find('inv_bike')) return;
    // 221차 — 골절이면 탈 수 없다(상태 이상 정의에만 있고 막지 않았다 — 성장·생존 감사)
    if (!GameState.isMounted && !GameState.canRideBike) {
      // 324차 — 짐이 40kg을 넘으면 탈 수 없다
      this.floatingHint(GameState.bikeBlockReason === 'overweight'
        ? `짐이 무거워 자전거를 탈 수 없다(${carryWeightText(GameState.carriedWeightG)} · 40kg까지)`
        : '다리를 다쳐 자전거를 탈 수 없다 — 부목을 대고 나을 때까지 걷자');
      return;
    }
    GameState.isMounted = !GameState.isMounted;
    playSfx(GameState.isMounted ? 'bike_bell' : 'unequip');   // 252차 — 타면 따르릉 · 내리면 받침대 찰칵
    if (GameState.isMounted) StoryStore.event({ kind: 'custom', key: 'bikeMount' });   // 134차 — M1-10 자전거 목표
    // 219차 — 자전거 코치: 처음 타면 2단계(달리기 · 저절로 내림)로, 그 뒤 내리면 끝
    if (GameState.isMounted) { if (!GameState.getFlag('guide.bike.mount')) { GameState.setFlag('guide.bike.mount'); this.bikeCoachMs = 0; } }
    else if (GameState.getFlag('guide.bike.mount')) GameState.setFlag('guide.bike.done');
    this.hud?.pushLog(GameState.isMounted
      ? '[이동] 자전거에 탔다 — 걸을 때보다 두 배 빠르다.'
      : '[이동] 자전거에서 내렸다.');
  }

  /** 219차 — 자전거 코치가 둘째 말풍선을 띄운 시간(오래 타면 접는다) */
  private bikeCoachMs = 0;

  /**
   * 219차 — 자전거를 얻은 뒤의 단계 안내(사용자 지시: 자전거 안내는 얻은 뒤에 단계적으로).
   *  1) 가방에 자전거가 생겼는데 아직 안 타 봤다 → [R]로 올라타 보자.
   *  2) 처음 탔다 → 빠르다 · 가게나 낚시에 들어가면 저절로 내린다 · 내릴 때도 [R] (내리거나 20초 지나면 끝).
   * 막는 행동은 없다(focus 없음) — 말풍선만 띄운다.
   */
  private bikeCoachStage(delta: number): CoachStage | null {
    if (GameState.getFlag('guide.bike.done') || this.interior) return null;
    if (!GameState.getFlag('guide.bike.mount')) {
      if (!InventoryStore.find('inv_bike')) return null;
      return this.coachDock('bike_get', '[R] 자전거 타기');
    }
    if (!GameState.isMounted) return null;
    this.bikeCoachMs += delta;
    if (this.bikeCoachMs > 20000) { GameState.setFlag('guide.bike.done'); return null; }
    return this.coachDock('bike_ride', '두 배 빠르다\n내릴 때도 [R]');
  }

  /** 하위 씬(낚시/상점 등) 진입 시 자동 하차 — 실내/낚시 중 자전거 금지 */
  private dismountBike(): void {
    if (!GameState.isMounted) return;
    GameState.isMounted = false;
  }

  // ── 어창/쿨러 (B) — 보관 어획 확인·이송·방생 (낚시 종료 후에도 상시 사용) ──
  private toggleCooler(): void {
    // 410 — 쿨러와 살림통을 둘 다 가졌으면 B를 누를 때마다 쿨러 → 살림통 → 닫기
    if (this.wellPanel) { this.popupStack.find((e) => e.panel === this.wellPanel)?.close(); return; }
    if (this.coolerPanel) {
      this.popupStack.find((e) => e.panel === this.coolerPanel)?.close();
      if (InventoryStore.hasBakkan()) this.openLiveWell('bakkan');
      return;
    }
    if (!InventoryStore.hasCooler() && InventoryStore.hasBakkan()) { this.openLiveWell('bakkan'); return; }
    if (!InventoryStore.hasCooler()) {
      playSfx('deny');
      this.floatingHint('쿨러가 없습니다 — 기타 아이템에 쿨러(아이스박스)가 필요합니다');
      return;
    }
    this.coolerPanel = this.openPopup(
      (close) => new CoolerPanel(this, { onClose: close }),
      () => { this.coolerPanel = null; },
    );
  }

  /** 410 — 살림통(바칸) · 담가 둔 살림망 속 */
  private openLiveWell(kind: 'bakkan' | 'net' | 'trap', trapId?: string): void {
    if (this.wellPanel || (kind === 'net' && !LiveWellStore.net) || (kind === 'trap' && !LiveWellStore.traps.has(trapId ?? ''))) return;
    this.wellPanel = this.openPopup((close) => new LiveWellPanel(this, {
      kind, trapId, nearSea: () => this.nearWater, netDepthM: () => this.liveNet?.depthNow() ?? 2, onUnhang: () => (trapId ? this.trapField?.takeDown(trapId) : this.liveNet?.pickUp()), onClose: close,
    }), () => { this.wellPanel = null; });
  }
  /** 살림통 · 살림망의 시간을 흘리고 일어난 일을 띄운다(1초마다) */
  private tickLiveWells(ms: number): void {
    this.liveNet?.update(ms);
    if ((this.wellTickMs -= ms) > 0 || this.wellPanel) return;
    this.wellTickMs = 1000;
    LiveWellStore.sync();
    const [note] = LiveWellStore.takeNotes(); if (note) this.floatingHint(note);
  }
  /** 410(5) 서 있는 자리에서 줄을 묶을 데 — 부잔교 갑판 고리 · 갯바위 · 테트라포드의 큰 돌 · 모래 · 갯벌의 말뚝 · 나머지는 안벽 계선주 */
  private tieHere(): LiveTie {
    const { x, y } = this.playerBody, c = Math.floor(x / TR), r = Math.floor((y + 8) / TR), k = this.terrainAt(c, r);
    if (this.pontoons && this.pontoons.offsetAt(x, y + 8) !== null) return 'raft';
    if (k === 'rock' || (this.chunks?.breakwaterClassAt(c, r) ?? 0) > 0) return 'rock';
    return k === 'sand' || k === 'tidal' ? 'shore' : 'quay';
  }
  /** 담가 둔 살림망을 두고 떠나려 하면 막는다 */
  private netHoldsHere(): boolean {
    if (!LiveWellStore.net || LiveWellStore.net.regionId !== this.region) return false;
    playSfx('deny'); this.floatingHint('물에 담가 둔 살림망부터 거둔다');
    return true;
  }

  // ── 활용 (U) — 요리하기/채비하기 탭 ──
  private toggleUtilization(tab: UtilizationTab, forceOpen = false): void {
    if (this.utilPanel) {
      if (!forceOpen) {
        this.popupStack.find((e) => e.panel === this.utilPanel)?.close();
        return;
      }
      this.popupStack.find((e) => e.panel === this.utilPanel)?.close();
    }
    this.utilPanel = this.openPopup(
      (close) => new UtilizationPanel(this, close, tab),
      () => { this.utilPanel = null; },
    );
  }

  // ── 아이템 상세보기 ──
  private openItemDetail(item: InvItem): void {
    if (item.id === PROLOGUE_PHOTO_ID) markPrologue('photo');   // 188차 — 사진 뒷면 「영금정」
    this.openPopup((close) => new ItemDetailPanel(this, item, 180 + this.popupStack.length * 24, 100 + this.popupStack.length * 24, close));
  }

  // ═══════════════════════════════════════════════════
  // 상점 (건물 근접 E → 거래 확인 → 상점+인벤토리 나란히)
  // ═══════════════════════════════════════════════════
  /**
   * 건물 문 [F] — 215차부터는 확인 창(「…에 들어갑니다. 상품을 거래하시겠습니까?」) 대신 **안으로 들어간다**.
   * 거래는 안의 계산대 · 창구 앞에서 [F]. 문 닫은 시간이면 문 앞 혼잣말(202차)만.
   */
  private enterBuilding(kind: BuildingKind, branch?: MarketBranch, stall = false): void {
    // 202차 — 문 닫은 시간엔 거래하지 않는다(사용자 지시). 문 앞에서 혼잣말로 알려 준다.
    const hours = shopHoursFor(kind, branch?.dine);   // 370차 — 식당은 갈래마다(포차 밤 · 국밥 24시간)
    const k = kstParts(new Date());
    const hh = Number(k.hh), mi = Number(k.mi);
    if (hours !== 'always' && shopHoursState(hours, hh, mi).tone === 'closed') {
      this.showClosedDoor(kind, hours, hh * 60 + mi < hours.open * 60);
      return;
    }
    StoryStore.event({ kind: 'visit', placeKey: 'shop:any' });   // 134차 — M1-02 상점 UI 목표
    if (stall) { this.openShop(kind, branch, 'buy', true); return; }   // 217차 — 좌판: 상인과 바로 거래
    this.enterInterior(kind, branch, branch?.name || BUILDING_LABEL[kind]);
  }

  // ═══════════════════════════════════════════════════
  // 건물 실내 (215차 — 실내 공간 1단계: 가게 · 보건소 · 위판장)
  // ═══════════════════════════════════════════════════
  /**
   * 실내로 들어간다 — 필드 위 겹층(`InteriorSystem`). 씬을 멈추지 않으므로 거래 · 위판 · 진료는
   * 이 씬의 원래 흐름(`openShop` · `openClinic`)을 그대로 부른다. `kind === null` = 보건소.
   */
  private enterInterior(
    kind: BuildingKind | null, branch: MarketBranch | undefined, name: string,
    /** 216차 — 인물의 집: 배치 · 집 주인 · 들어서며 듣는 말 */
    home?: { layout: InteriorLayout; npcId: string; greetKo: string },
  ): void {
    if (this.interior) return;
    this.carryDoorCheck();
    playSfx('door_open');
    this.fadeOutThen(() => {
      this.dismountBike();   // 실내에선 자전거에서 내린다
      this.charging = false;
      this.chargeBar?.clear();
      // 370차 — 식당은 갈래 · 탁자대로(노포 고깃집 = 드럼통)
      const dine = kind === 'restaurant' && branch?.dine ? { style: branch.dine, table: dineTableOf(branch.dine, name, branch.seed ?? 0) } : undefined;
      const layout0 = home?.layout ?? interiorLayoutOf(kind, name, dine);
      CookingStore.clearTableGrill();
      this.dineVisit = { fee: false, salt: false };
      // 300차 — 종묘사의 밭 빌리는 탁자는 그 고장에 빌릴 밭이 있고 그 종묘사일 때만 [F]가 된다(다른 종묘사 · 화원은 그냥 탁자)
      const offer = kind === 'nursery' ? regionalPlotOffer(this.region) : undefined;
      const layout = kind === 'nursery' && !(offer && offer.nurseryKo === name)
        ? { ...layout0, fixtures: layout0.fixtures.map((f) => (f.action === 'rentPlot' ? { ...f, action: undefined } : f)) }
        : layout0;
      this.interiorAt = { kind, branch, name, npcId: home?.npcId };
      this.interior = new InteriorSystem(this, {
        onAction: (a) => this.onInteriorAction(a),
        actionHint: (a) => (a === 'rentPlot' ? (RegionalPlotStore.has(this.region) ? '[F] 빌린 밭' : '[F] 밭 빌리기') : undefined),   // 300차
        onMeal: () => { GameState.mealAtTable = true; this.openMealBag(); },
        onLeave: () => this.leaveInterior(),
        onTalk: (id) => this.openDialogue(id, 'inside'),
        onGrill: () => this.openTableGrill(),   // 370차
        grillBusy: () => !!CookingStore.byId(TABLE_GRILL_ID)?.session?.contents.length,
      }, {
        layout,
        seed: home ? `home:${home.npcId}` : `interior:${branch?.key ?? `${this.region}:${kind ?? 'clinic'}`}`,
        greetKo: home?.greetKo,
      });
      if (home) this.interior.setMark(home.npcId, this.npcMarkerIcon(home.npcId, false));
      // 370차 — 식당 손님: 들어설 때 앉아 있는 사람 + 이후 도착(시각 · 요일 · 비 · 축제)
      if (dine) {
        const style = dine.style, seats = layout.fixtures.filter((f) => f.action === 'sit').length;
        const env = (): DineCrowdEnv => {
          const k = kstParts(new Date());
          return {
            hour: Number(k.hh), minute: Number(k.mi), weekday: toKstDate().getUTCDay(),
            rain: ExternalDataStore.getWeatherKind(this.region) === 'rain',
            festival: activeFestivalsOfRegion(GameState.currentRegionId, festivalNow()).length > 0,
          };
        };
        const first = Math.min(Math.max(0, seats - 2), dineInitialGuests(style, seats, env()));
        this.interior.enableGuests(first, `dine:${branch?.key ?? name}`, () => dineArrivalPerMin(style, seats, env()), () => dineStayMinutes(style));
      }
      // 366차 — 맡아 주는 이웃 집이면 맡긴 아이가 바닥에 있다
      const kp = home ? keeperOfNpc(home.npcId) : null;
      if (kp) {
        const it = this.interior;
        const off = placeBoardedPets(this, kp.id, (n, key, frame, oy) => (this.interior === it ? it.placeOnFloor(n, key, frame, oy) : null));
        this.time.delayedCall(60_000, off);
      }
      // 366차 — 동물병원 보호 칸에 이번 주 아이들(그림이 구워지는 대로 놓인다)
      if (kind === 'vet') {
        const it = this.interior;
        const off = placeShelterAnimals(this, this.seamlessDef?.dataRegion ?? this.region, (id, key, frame, oy) => (this.interior === it ? it.placeOnFixture(id, key, frame, oy) : null));
        this.time.delayedCall(60_000, off);
      }
      MultiplayerClient.setActivity('indoor');   // 145차 — 이름표 옆 배지
      this.titleTxt?.setText(name);
      this.layoutTitlePlate();
      this.hud?.pushLog(`[실내] ${name}에 들어왔다`);
      this.cameras.main.fadeIn(240, 0, 10, 20);
      // 처음 들어선 가게 — 체험 가이드(R11): 무엇에 [F]를 하고 어디로 나가는지
      maybeStartTour(this, () => this.buildInteriorTour());
    }, 220, false);
  }

  /** 370차 — 이번 식당 걸음(상차림 값 · 소금은 한 번씩) */
  private dineVisit: { fee: boolean; salt: boolean } | null = null;

  /**
   * 370차 「구워 먹기」 — 탁자 연탄 석쇠에 직접 굽는다(불요리 창 · 연탄 화덕).
   * 조개구이집은 가게 조개 모둠 없이 앉으면 상차림 값을 한 번 받는다(내가 잡은 것을 굽는다) · 고깃집은 소금 한 줌을 내준다.
   */
  private openTableGrill(): void {
    const at = this.interiorAt;
    const style = at?.branch?.dine;
    const v = this.dineVisit;
    if (!at || !style || !v) return;
    const open = (): void => {
      if (style === 'bbq' && !v.salt) {
        v.salt = true;
        const salt = cookCornerTemplate('cook_salt');
        if (salt && InventoryStore.addItem(salt, 1, { silent: true })) this.interior?.flash('소금 한 줌');
      }
      const st = CookingStore.ensureTableGrill();
      this.openPopup((close) => new CookingPanel(this, GAME_WIDTH / 2 - 450, 60, st, {
        onClose: close, onChanged: () => this.events.emit('inventory-changed'),
      }));
    };
    const ownPlatter = InventoryStore.items.some((i) => i.id === 'dine_shell_platter');
    if (style === 'shellgrill' && !v.fee && !ownPlatter) {
      const fee = SHELLGRILL_TABLE_FEE;
      this.openPopup((close) => new ConfirmDialog(this, `상차림 값 ${fee.toLocaleString()}원`, () => {
        close();
        if (GameState.player.inventory.coins < fee) { this.interior?.flash('돈이 모자란다'); return; }
        GameState.addCoins(-fee, true, 'shop');
        v.fee = true;
        open();
      }, close, { yes: '내고 굽기', no: '그만두기' }));
      return;
    }
    open();
  }

  /** 실내 → 필드(문 앞). 열린 거래 창 · 고를 거리는 먼저 닫는다 */
  private leaveInterior(instant = false): void {
    const it = this.interior;
    if (!it) return;
    if (!instant) playSfx('door_close');
    const done = (): void => {
      while (this.popupStack.length) this.popupStack[this.popupStack.length - 1]!.close();
      // 370차 — 석쇠에 남긴 것은 가게가 치운다
      if (CookingStore.clearTableGrill()) this.hud?.pushLog('[식당] 석쇠에 남긴 것은 가게에서 치웠다');
      this.dineVisit = null;
      it.destroy();
      this.interior = null;
      this.interiorAt = null;
      GameState.mealAtTable = false;
      MultiplayerClient.setActivity('field');
      this.titleTxt?.setText(this.node.name);
      this.layoutTitlePlate();
      this.playerFacing = 'down';
      this.updateSpriteAndShadow();
      if (!instant) this.cameras.main.fadeIn(220, 0, 10, 20);
    };
    if (instant) { done(); return; }
    this.fadeOutThen(done, 200, false);
  }

  private onInteriorAction(a: Exclude<InteriorAction, 'sit'>): void {
    const at = this.interiorAt;
    if (!at) return;
    switch (a) {
      case 'trade':
      case 'consign':
        if (at.kind) this.openShop(at.kind, at.branch, a === 'consign' ? 'consign' : 'buy');
        break;
      case 'clinic': this.openClinic(); break;
      case 'schedule': this.openAuctionBoard(); break;
      case 'mill': this.openMill(at.branch); break;
      case 'process': this.openProcessor(at.branch); break;   // 295차 — 지역 가공대
      case 'rentPlot': this.openRegionalPlot(); break;   // 300차 — 종묘사 빌린 밭
      case 'vet': openVetDesk(this.vetHost()); break;   // 366차 — 동물병원 접수대
      case 'shelter': openShelter(this.vetHost()); break;   // 366차 — 보호 칸
    }
  }

  /** 366차 — 동물병원 창이 쓰는 씬 손잡이(데이터 지역 · 간판 이름 · 창 열기) */
  private vetHost(): VetHost {
    const at = this.interiorAt;
    return {
      scene: this,
      openPopup: (make) => { this.openPopup(make); },
      dataRegion: this.seamlessDef?.dataRegion ?? this.region,
      shopName: at?.name ?? '동물병원',
      log: (line) => this.hud?.pushLog(line),
      hint: (msg) => (this.interior ? this.interior.flash(msg) : this.floatingHint(msg)),
      openShop: () => { if (at?.kind) this.openShop(at.kind, at.branch); },
      changed: () => { this.events.emit('inventory-changed'); this.shopPanel?.refresh(); },
    };
  }

  /** 의자에서 「식사하기」 — 가방 음식 칸 (식탁 보너스는 앉아 있는 동안만) */
  private openMealBag(): void {
    if (!this.invPanel) this.toggleInventory(GAME_WIDTH - 470);
    this.invPanel?.showTab('food');
  }

  /**
   * 위판장 경매대 [F] — 경매사가 다음 경매 시각을 알려 준다(R3 — 혼잣말 창 · 타이핑).
   * 맡겨 둔 물건이 있으면 그것도 한마디. 시간표는 위판 창구와 같은 `nextConsignmentWindowStart`.
   */
  private openAuctionBoard(): void {
    const now = Date.now();
    const hm = (ms: number): string => {
      const k = new Date(ms + 9 * 3_600_000);
      const d = kstYmd(new Date(ms)) === kstYmd(new Date(now)) ? '오늘' : kstYmd(new Date(ms)) === kstYmd(new Date(now + 86_400_000)) ? '내일' : '모레';
      return `${d} ${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
    };
    const line = (cat: 'fish_live' | 'fish_fresh', label: string): string => {
      const t = nextConsignmentWindowStart(cat, now);
      if (t < 0) return `${label} 경매는 당분간 없다.`;
      return t <= now + 60_000 ? `${label} 경매는 지금 서고 있다.` : `${label} 경매는 ${hm(t)}에 선다.`;
    };
    const lines = [
      `경매사가 장부를 넘기며 말한다. 「${line('fish_live', '활어')} ${line('fish_fresh', '선어')}」`,
    ];
    const n = ConsignQueue.pending.length;
    lines.push(n > 0
      ? `「맡겨 둔 물건 ${n}건은 그때 올라가요. 경매 전에 도로 가져가려면 창구로 가요.」`
      : '「물건 올리려면 창구에 맡겨요. 문 닫은 시간에 맡겨도 다음 경매에 올라가요.」');
    this.openPopup((close) => new MonologuePanel(this, lines, close));
  }

  /** 처음 들어선 가게의 체험 가이드 — 계산대(창구 · 접수대)와 현관 매트 */
  private buildInteriorTour(): TourOptions | null {
    const it = this.interior;
    if (!it) return null;
    // 216차 — 인물의 집: 집 주인에게 말 걸기 · 나가기
    const owner = this.interiorAt?.npcId;
    if (owner) {
      return {
        id: 'interior_home',
        alive: () => this.interior === it,
        steps: [
          { text: '집 주인에게 다가가 [F]를 누르면 이야기를 나눈다. 밖에서 하던 이야기와 같다.', target: () => it.personRect(owner) },
          { text: '나갈 때는 문 앞 매트를 밟고 아래로 걸어 나간다.', target: () => it.matRect() },
        ],
      };
    }
    // 366차 — 동물병원: 접수대 · 보호 칸 · 매트
    if (it.layout.key === 'vet') {
      return {
        id: 'interior_vet',
        alive: () => this.interior === it,
        steps: [
          { text: '진료 · 맡기기', target: () => it.actionRect('vet') },
          { text: '보호 중인 아이', target: () => it.actionRect('shelter') },
          { text: '나가는 곳', target: () => it.matRect() },
        ],
      };
    }
    const main: InteriorAction = it.layout.template === 'clinic' ? 'clinic' : it.layout.template === 'auction' ? 'consign' : 'trade';
    const what = it.layout.template === 'clinic' ? '접수대 앞에서 [F]를 누르면 진료를 받는다.'
      : it.layout.template === 'auction' ? '위판 창구 앞에서 [F]를 누르면 잡은 고기를 경매에 올리거나 맡겨 둔다. 경매대에서는 다음 경매 시각을 알려 준다.'
        : it.layout.template === 'food' ? '카운터 앞에서 [F]를 누르면 주문한다. 의자에 앉아 먹으면 더 든든하다.'
          : '계산대 앞에서 [F]를 누르면 물건을 사고판다.';
    return {
      id: 'interior_shop',
      alive: () => this.interior === it,
      steps: [
        { text: what, target: () => it.actionRect(main) },
        { text: '나갈 때는 문 앞 매트를 밟고 아래로 걸어 나간다.', target: () => it.matRect() },
      ],
    };
  }

  /**
   * 202차 — 문 닫은 가게 앞의 혼잣말(R3 — 타이핑 · ▼). 첫 단락은 가게 모습(먹는 곳 / 물건 파는 곳 · 열기 전 / 닫은 뒤),
   * 둘째 단락은 문에 붙은 영업시간과 언제 다시 올지. 카드(지도)와 같은 시간표(`BUILDING_HOURS`)를 읽는다.
   */
  private showClosedDoor(kind: BuildingKind, hours: { open: number; close: number }, beforeOpen: boolean): void {
    const food = kind === 'restaurant' || kind === 'cafe' || kind === 'pub';
    const hhmm = (h: number): string => `${String(h).padStart(2, '0')}:00`;
    const first = beforeOpen
      ? (food ? '아직 문을 열기 전이다. 안쪽 주방에서 재료 손질하는 소리만 난다.'
        : '아직 문을 열기 전이다. 셔터가 반쯤 올라가 있고, 안에서 진열대를 채우고 있다.')
      : (food ? '가게 불이 꺼져 있다. 의자가 모두 테이블 위에 올라가 있다.'
        : '셔터가 내려가 있다. 오늘 장사는 끝났다.');
    const sign = `문에 붙은 안내문 — 「영업시간 ${hhmm(hours.open)} ~ ${hhmm(hours.close % 24)}」.`;
    const when = beforeOpen ? `${hhmm(hours.open)}에 연다. 그때 다시 와야겠다.` : `내일 ${hhmm(hours.open)}에 다시 와야겠다.`;
    this.hud?.pushLog(`[상점] ${BUILDING_LABEL[kind]} — 영업시간이 아니다`);
    TitleStore.bump('closedDoor');   // 203차 — 「올빼미」
    this.openPopup((close) => new MonologuePanel(this, [first, `${sign} ${when}`], close));
  }

  private openShop(kind: BuildingKind, branch?: MarketBranch, tab: 'buy' | 'consign' = 'buy', stall = false): void {
    if (this.shopPanel) return;
    this.dismountBike();   // 실내(상점)에선 자전거에서 내린다
    const shop = shopDefFor(kind, branch?.name, branch?.dine, this.region);   // 370차 — 식당은 갈래의 메뉴   // 359(2) 브랜드 매장은 간판의 브랜드만
    // 196차 — 판매처(지점)를 알려 둔다: 매입가의 가게 수요·시세 하락과 인벤 화살표가 이 지점 기준이 된다
    const where = branch ?? { key: `${this.region}:${kind}`, name: shop.name };
    MarketStore.open(where);
    // 221차 — 진열 재고 · 즐겨찾기 장부(가게 규모 = 종류 + 상호 + 좌판/인물 가게)
    const shopCtx = ShopStore.open(where.key, {
      kind, name: where.name, stall, npc: where.key.includes(':npc:'), fallback: !branch,
    });

    void playMusic('market');   // 261차 — 가게 안에서는 시장 곡(가 · 나 번갈아)
    // 407 — 낚시점 주인이 밑밥 배합 하나를 일러 준다(배합 수첩)
    if (kind === 'tackle') {
      const learned = learnAtTackleShop();
      if (learned) this.time.delayedCall(700, () => this.floatingHint(`배합 수첩 — 「${learned.nameKo}」`));
    }
    // 좌측: 상점 / 우측: 인벤토리
    this.shopPanel = this.openPopup(
      (close) => new ShopPanel(this, 40, 60, shop, {
        onClose: close,
        onBuy: (lines) => this.handleBuy(lines),
        onSell: (lines) => this.handleSell(lines),
        openPopup: (make) => { this.openPopup(make); },
        onOpenDetail: (itemLike) => this.openItemDetail({ slot: 0, qty: 1, ...itemLike } as InvItem),
        onConsign: (inputs) => this.openConsignment(inputs),
        onShowConsigned: () => this.openConsignList(true),
      }, tab, shopCtx),
      () => {
        this.shopPanel = null;
        MarketStore.close();
        ShopStore.close();
        this.syncMusic();   // 261차 — 가게를 닫으면 필드 곡
        this.events.emit('inventory-changed');   // 인벤 칸의 시세 화살표를 거둔다
      },
    );
    if (!this.invPanel) this.toggleInventory(GAME_WIDTH - 470);
    else this.events.emit('inventory-changed');   // 이미 열린 인벤에 화살표를 그린다
    this.hud?.pushLog(`[상점] ${shop.name} 이용 시작`);
    if (kind === 'market') this.prologueBuyAid();
  }

  /**
   * 219차 — 프롤로그 장보기 안전망. 비싼 물건을 먼저 사 버려 남은 첫 채비(236차부터 원투 — 원줄 · 목줄 · 봉돌 · 바늘 · 미끼)를
   * 살 돈이 모자라면 진행이 막힌다(벌 길이 없다) → 그 차액만 채워 준다(비상금). 봉돌은 아버지 대가 견디는 가벼운 것만 센다.
   */
  private prologueBuyAid(): void {
    if (!inPrologue() || prologueStepDone('buy')) return;
    const left = PROLOGUE_BUY_KINDS.filter((k) => !GameState.getFlag(`prologue.buy.${k}`));
    let need = 0;
    for (const k of left) {
      const prices = SHOP_CATALOG.market.sells.filter((e) => buyKindOf(e) === k).map((e) => e.price);
      if (prices.length) need += Math.min(...prices);
    }
    const coins = GameState.player.inventory.coins;
    if (need <= coins) return;
    GameState.addCoins(need - coins, true, 'quest');
    GameState.markDirty();
    this.hud?.pushLog('주머니 안쪽에서 어머니가 넣어 둔 비상금을 찾았다. 꼭 필요한 채비부터 사자.');
  }

  // ── 위판 (147차) ───────────────────────────────────
  /**
   * 출품 → 경매 회차 개설 → 현장 패널. 정산은 패널이 `onSettle`로 돌려준다.
   *
   * 한 회차는 카테고리 하나(활어 / 선어)만 다룬다 — 실제 위판장의 개장 시간이
   * 그렇게 갈린다(선어 01~03시 · 활어 03~07시). 지금 열려 있지 않은 쪽을 골랐으면
   * 남겨 두고 열린 쪽만 올린다.
   */
  private openConsignment(inputs: ConsignInput[]): void {
    if (inputs.length === 0) return;
    const kst = toKstDate(), h = kst.getUTCHours(), m = kst.getUTCMinutes(), wd = kst.getUTCDay();

    const openCat = (['fish_live', 'fish_fresh'] as const).find((c) => isConsignmentOpen(c, h, m, wd));
    // 213차 — 경매가 서지 않는 시간(또는 다른 카테고리)이면 위판장에 맡겨 두고 다음 회차에 올린다(R12 — 새벽에 못 오는 사람도 위판한다)
    if (!openCat) { this.confirmDeferConsignment(inputs); return; }
    const going = inputs.filter((i) => i.category === openCat);
    const leftInputs = inputs.filter((i) => i.category !== openCat);
    const left = leftInputs.length;
    if (going.length === 0) { this.confirmDeferConsignment(inputs); return; }
    if (left > 0) this.deferConsignment(leftInputs);

    const rep = StoryStore.harborRep(GameState.currentRegionId);
    // 171차 — 조합비를 내고 있으면 위판 수수료가 더 싸다
    const session = openConsignmentSession(
      openCat, buildConsignmentLots(going), h, m, wd, rep,
      undefined, coopDuesFeeCut(GameState.coopDuesPaid()) + GameState.ledgerFeeCut(),
    );
    if (!session) { this.shopPanel?.setStatus('경매를 열 수 없습니다.'); return; }

    if (left > 0) this.shopPanel?.setStatus(`${left}건은 경매 시간이 달라 다음 회차에 맡겨 두었습니다.`);
    this.openPopup((close) => new AuctionHousePanel(this, session, {
      onClose: close,
      onSettle: (result) => this.settleConsignment(result),
    }));
  }

  /** 213차 — 「맡겨 두기」 확인. 다음 회차 시각을 알려 주고, 맡기면 물건은 가방에서 빠져 위판장이 보관한다 */
  private confirmDeferConsignment(inputs: ConsignInput[]): void {
    const now = Date.now();
    const next = Math.min(...inputs.map((i) => nextConsignmentWindowStart(i.category, now)).filter((t) => t > 0));
    const k = kstParts(new Date(next));
    const dayWord = kstYmd(new Date(next)) === kstYmd(new Date(now)) ? '오늘' : '내일';
    const when = Number.isFinite(next) ? `${dayWord} ${k.hh}:${k.mi}` : '다음 회차';
    this.openPopup((close) => new ConfirmDialog(
      this,
      `지금은 경매가 서지 않는다.\n위판장에 맡겨 두면 다음 경매(${when})에 올라가고,\n값은 경매가 끝나는 대로 들어온다. 맡겨 둘까?`,
      () => { close(); this.deferConsignment(inputs); },
      close,
    ));
  }

  /** 213차 — 위판장에 맡긴다(카테고리별 다음 회차로 묶는다) */
  private deferConsignment(inputs: ConsignInput[]): void {
    const now = Date.now();
    const byCat = new Map<ConsignInput['category'], ConsignInput[]>();
    for (const i of inputs) byCat.set(i.category, [...(byCat.get(i.category) ?? []), i]);
    let n = 0;
    for (const [cat, list] of byCat) {
      const due = nextConsignmentWindowStart(cat, now);
      if (due < 0) continue;
      const items: InvItem[] = [];
      for (const inp of list) {
        const it = InventoryStore.find(inp.sourceItemId);
        if (!it || prologueProtects(it.id)) continue;   // 219차 — 프롤로그 판매 체험용 물건은 직접 판다
        items.push(JSON.parse(JSON.stringify(it)) as InvItem);
        InventoryStore.removeItem(inp.sourceItemId, true);
      }
      const kept = list.filter((inp) => items.some((it) => it.id === inp.sourceItemId));
      if (!kept.length) continue;
      ConsignQueue.add({ regionId: GameState.currentRegionId, category: cat, inputs: kept, items, leftAtMs: now, dueAtMs: due });
      n += kept.length;
    }
    if (n === 0) { this.shopPanel?.setStatus('맡길 물건이 없습니다.'); return; }
    GameState.markDirty();
    this.events.emit('inventory-changed');
    this.shopPanel?.refresh();
    this.shopPanel?.setStatus(`위판장에 ${n}건을 맡겼습니다 — 다음 경매가 끝나는 대로 값이 들어옵니다.`);
    this.hud?.pushLog(`[위판] ${n}건을 위판장에 맡겼다 — 다음 경매에 올라간다`);
  }

  /** 정산 — 낙찰분만 인벤에서 빠지고 실수령액이 들어온다. 유찰분은 그대로 남는다(회수) */
  private settleConsignment(result: ConsignmentSettlement): void {
    let sold = 0;
    for (const row of result.perLot) {
      if (row.status !== 'sold') continue;
      sold++;
      const traded = !!InventoryStore.find(row.sourceItemId)?.traded;   // 233차 — 거래품 계보는 「직접 마련한 것만」 위판 목표에서 빠진다
      InventoryStore.removeItem(row.sourceItemId, false);
      // 위판은 정당한 수입이라 조용히 넣지 않는다 — `earn` 목표에 그대로 잡힌다
      StoryStore.event({ kind: 'sell', ...(traded ? { traded: true } : {}) });
    }
    if (result.netWon > 0) GameState.addCoins(result.netWon, false, 'auction');
    LedgerStore.life('auctionLots', sold);   // 211차
    TitleStore.bump('auctionSold', sold);   // 204차 — 「위판장 큰손」
    this.events.emit('inventory-changed');
    this.shopPanel?.refresh();
    this.hud?.pushLog(`[위판] 낙찰 ${result.soldLots}건 · 유찰 ${result.unsoldLots}건 — 실수령 ${result.netWon.toLocaleString()}원 (수수료 ${result.feeWon.toLocaleString()}원)`);
    if (sold > 0) this.shopPanel?.setStatus(`위판 완료 — ${result.netWon.toLocaleString()}원이 입금되었습니다.`);
    else this.shopPanel?.setStatus('전부 유찰되었습니다 — 물건은 그대로 돌려받았습니다.');
  }

  /**
   * 220차 — 장바구니 구매. 상점 창의 장바구니 확인 창(`ShopCartDialog`)이 수량을 정하고 확인까지 받은 뒤 부른다.
   * 돈은 합계로 먼저 확인하고, 줄마다 가방(또는 집 「넣어 둔 가구」)에 넣는다 — 안 들어간 줄은 값을 받지 않는다.
   */
  private handleBuy(lines: { entry: ShopEntry; qty: number }[]): void {
    const total = lines.reduce((n, l) => n + shopBuyUnitPrice(l.entry) * l.qty, 0);
    if (GameState.player.inventory.coins < total) { this.shopPanel?.setStatus('재화가 부족합니다.'); return; }
    let paid = 0;
    let heavySinker = false;
    const done: string[] = [];
    const failed: string[] = [];
    const ctx = ShopStore.current;
    for (const line of lines) {
      const { entry } = line;
      // 221차 — 진열 재고: 그새 바뀌었으면 남은 만큼만(품절이면 그 줄은 사지 않는다)
      const used = entry.usedUid && ctx ? ShopStore.usedGoods(ctx.key).find((u) => u.uid === entry.usedUid) : undefined;
      const left = used ? used.qty : entry.usedUid ? 0 : ctx ? ShopStore.remaining(ctx, entry, entryKey(entry)) : null;
      const qty = left === null ? line.qty : Math.min(line.qty, left);
      if (qty <= 0) { failed.push(`${entry.name}(다 팔림)`); continue; }
      const cost = shopBuyUnitPrice(entry) * qty;
      // 224차 — 중고 장비는 판 그대로(이름 · 상태 · 고장)로 돌아온다
      if (used) {
        if (!InventoryStore.addItem(used.tpl, qty)) { failed.push(`${entry.name}(가방에 자리 없음)`); continue; }
        ShopStore.takeUsed(ctx!.key, used.uid, qty);
        paid += cost;
        done.push(`${entry.name} x${qty}`);
        this.hud?.pushLog(`[구매] ${entry.name} x${qty} (-${cost.toLocaleString()}원)`);
        continue;
      }
      // 272차 — 묶음 판매(바늘 10 · 봉돌 6 · 묶음추 4 …): 장바구니 수량 = 묶음 수, 가방에는 낱개로(`packQty`는 가방에 싣지 않는다)
      const { packQty: _packQty, bundle: _bundle, condLeftMin, ...tpl } = entry;
      const units = qty * packQtyOf(entry);
      // 300 D — 「해동된 급랭 백크릴」처럼 산 직후 다음 단계까지 남는 시간이 정해진 물건은 신선도 시계를 그만큼 앞당겨 넣는다
      if (condLeftMin !== undefined && tpl.condition) tpl.conditionSinceMs = conditionSinceForRemaining(tpl.condition, tpl.condProfile, condLeftMin);
      // 280차 — 미끼 갑(청갯지렁이 · 혼무시 1갑)은 갑째 넣는다 — 열기 전까지 그대로(사용자 지시). 세트 상품(루어 · 에기)만 산 자리에서 푼다
      const opensNow = !!entry.bundle && !isSealedBaitBundle(entry.id);
      // 190차 — 가구는 가방이 아니라 집 「넣어 둔 가구」로 배달된다
      if (entry.furnKind) {
        for (let i = 0; i < qty; i++) HomeStore.addStored(entry.furnKind);
      } else if (!(opensNow ? InventoryStore.addBundle(entry.bundle!, qty) : InventoryStore.addItem(tpl, units))) {
        // 188차 — 세트 상품은 구성품으로 풀어 넣는다(전부 들어갈 때만)
        failed.push(`${entry.name}(가방에 자리 없음)`);
        continue;
      }
      paid += cost;
      if (ctx) ShopStore.take(ctx, entryKey(entry), qty);
      done.push(`${entry.name}${packLabelOf(entry)} x${qty}`);
      this.hud?.pushLog(`[구매] ${entry.name}${packLabelOf(entry)} x${qty} (-${cost.toLocaleString()}원)`);
      // 135차 — 구매를 스토리 목표로 쓸 수 있게 이벤트를 흘린다 (M1-04 사이소 저가 장비 등)
      StoryStore.event({ kind: 'custom', key: `buy:${entry.id}` });
      noteProloguePurchase(entry);   // 188차 — 기본 채비 하나씩 사기
      // 300 D — 아버지 대에 너무 무거운 봉돌은 첫 장보기로 치지 않는다 — 산 자리에서 바로 일러 준다(말풍선과 별개 · 사용자 「잘못 샀을 때 대비」)
      if (inPrologue() && prologueHeavySinker(entry) && !GameState.getFlag('prologue.buy.sinker')) heavySinker = true;
    }
    if (paid > 0) {
      GameState.addCoins(-paid, false, 'shop');
      GameState.markDirty();
      TitleStore.recordTrade(MarketStore.branch?.key);   // 203차 — 「단골」
      GameState.addProficiency('haggle');   // 188차 — 흥정 숙련은 사고팔아야 는다
    }
    this.events.emit('inventory-changed');
    this.shopPanel?.refresh();
    const head = done.length === 1 ? done[0] : `${done.length}가지`;
    this.shopPanel?.setStatus(failed.length
      ? `${done.length ? `${head} 구매 완료 · ` : ''}못 산 것: ${failed.join(', ')}`
      : `${head} 구매 완료 (-${paid.toLocaleString()}원)`);
    if (lines.some((l) => l.entry.furnKind)) this.hud?.pushLog('[구매] 가구는 집 「넣어 둔 가구」로 보냈다');
    if (heavySinker) {
      const note = `그 봉돌은 아버지 대에 너무 무겁다 — 첫 채비는 ${PROLOGUE_SINKER_HO}호(${PROLOGUE_SINKER_G}g)`;
      this.hud?.pushLog(`[구매] ${note}`);
      this.floatingHint(note);
    }
    this.prologueBuyAid();   // 219차 — 남은 채비 살 돈이 모자라면 채워 준다
  }

  /** 220차 — 판매 목록을 한 번에 판다(판매 목록 확인 창이 수량 · 확인을 받은 뒤) */
  private handleSell(lines: { item: InvItem; qty: number }[]): void {
    let got = 0;
    const done: string[] = [];
    const failed: string[] = [];
    for (const { item, qty } of lines) {
      // 쿨러는 내용물(어획/해수·얼음/밑밥)이 남아 있으면 판매 불가 (유실 방지)
      if (InventoryStore.coolerRemovalBlocked(item.id, qty)) {   // 280차 — 바칸 포함 · 마지막 그릇일 때만
        failed.push(`${item.name}(내용물이 남아 있음)`);
        continue;
      }
      const unit = this.sellPriceOf(item);
      if (!InventoryStore.removeQty(item.id, qty)) { failed.push(item.name); continue; }
      got += unit * qty;
      done.push(`${item.name} x${qty}`);
      // 224차 — 장비는 가게 중고 칸에 올라 웃돈을 얹어 되팔린다(장착 칸 표시는 떼고)
      if (item.category === 'gear' && ShopStore.current) {
        const { slot: _slot, qty: _qty, equipped: _eq, equippedHand: _hand, ...tpl } = item;
        ShopStore.addUsed(ShopStore.current.key, tpl, qty, unit);
      }
      MarketStore.recordSale(item, qty);   // 196차 — 이 지점에 풀린 물량(판 수)
      this.hud?.pushLog(`[판매] ${item.name} x${qty} (+${(unit * qty).toLocaleString()}원)`);
      notePrologueSale(item);   // 188차 — 냉동 오징어 팔기
    }
    if (got > 0) {
      GameState.addCoins(got, false, 'sell');
      TitleStore.recordTrade(MarketStore.branch?.key);   // 203차 — 「단골」
      // 235차 — 정옥선 좌판(만복상회)에서 판 날 = 「좌판 하루 운영」(이야기 하루 한 번만 오른다 — StoryStore가 센다)
      if (MarketStore.branch?.key.endsWith(':npc:okseon')) StoryStore.emitActionOrigin('stall-day:okseon');
      GameState.addProficiency('haggle');   // 188차 — 흥정 숙련
    }
    this.events.emit('inventory-changed');
    this.shopPanel?.refresh();
    const head = done.length === 1 ? done[0] : `${done.length}가지`;
    this.shopPanel?.setStatus(failed.length
      ? `${done.length ? `${head} 판매 완료 · ` : ''}팔지 못한 것: ${failed.join(', ')}`
      : `${head} 판매 완료 (+${got.toLocaleString()}원)`);
  }

  private tryStartCharge(): void {
    if (this.castBusy || this.isTransitioning || this.uiBlocked) return;
    // 자전거 탑승 중엔 낚시 액션 자체가 발동하지 않는다 (안내 없이 무시 — 내려야 가능)
    if (GameState.isMounted) return;
    // 184차 — 고가 상판 위에서는 던지지 않는다(차도 한가운데다)
    if (this.overpass?.onDeck) return;
    // 208차 — 거치대에 건 낚싯대는 가방에서 빠져 있다(손에 다른 낚싯대가 있어야 던진다 — 아래 장비 게이트)
    // ── 장비 게이팅이 **최우선** (사용자 지시 2026-08-05) ──
    //  손에 낚싯대가 없으면 애초에 캐스팅 시도가 아니다 → 안내 없이 무시.
    //  (구 구현은 물가 판정을 먼저 해서, 낚싯대가 없어도 아무 데나 클릭하면
    //   "바다 가까이에서 캐스팅하세요"가 떴다.)
    const rod = InventoryStore.getEquippedRod();
    if (!rod) {
      // 퀵슬롯에 낚싯대를 올려둔 상태 = 낚시 의도 → 착용 안내만 제공
      const activeId = InventoryStore.quickslots[GameState.player.activeQuickslotIndex];
      const activeItem = activeId ? InventoryStore.find(activeId) : undefined;
      if (activeItem?.tool === 'rod') {
      }
      return;
    }
    // 373 E — 골절이면 낚시를 할 수 없다(사용자 결정 「심각한 골절로 인해 낚시를 할 수 없다!」 — 부목 · 병원)
    if (GameState.hasStatus('fracture')) { this.floatingHint(FRACTURE_NO_FISHING_KO); return; }
    // 136차 — 고장난 장비 게이트: 부러진 대·엉킨 스풀로는 던질 수 없다
    const broken = [rod, InventoryStore.equippedReel, InventoryStore.rigFloat]
      .find((it) => it?.fault && !gearUsable(it.fault));
    if (broken?.fault) {
      const def = GEAR_FAULTS[broken.fault];
      this.floatingHint(`${broken.name} — ${def.labelKo}. ${def.fixKo}`);
      return;
    }
    // 209차 — 릴이 대에 안 맞으면(스피닝대 · 베이트대) 던질 수 없다
    const rodSpec = InventoryStore.handRodSpec;
    if (rodSpec && !reelFitsRod(rodSpec, InventoryStore.reelSpec)) {
      this.floatingHint(rodSpec.reel === 'bait' ? '베이트대에는 베이트릴을 달아야 한다' : '스피닝대에는 스피닝릴을 달아야 한다');
      return;
    }
    // 구멍치기는 발밑 블록 틈에 그대로 내리는 조법이라 "바다 인접" 판정과 무관하다
    //  (테트라포드 안쪽 상판에 서 있어도 발밑에 구멍이 있다).
    if (!this.nearWater && !this.holeSpot) {
      this.floatingHint('바다 가까이에서 캐스팅하세요');
      return;
    }
    // 289차 — 풍랑 통제(사용자 결정 D4): 파고 · 풍속이 풍랑주의보 기준을 넘으면 던지지 않는다(구멍치기도 같은 방파제다)
    if (this.region !== 'hometown') {
      const kma = ExternalDataStore.getKmaWeather(this.region);
      const closed = rodFishingClosure({
        windSpeedMs: kma?.windSpeedMs ?? ExternalDataStore.getRegionMarineWeather(this.region)?.windSpeedMs ?? 0,
        waveHeightM: ExternalDataStore.getWaveHeightM(this.region) ?? 0,
      });
      if (closed) { this.floatingHint(closed); this.hud?.pushLog(`[안전] ${closed}`); return; }
    }
    // 채비 완성도 게이트: 필수 부품(원줄/찌/목줄/바늘·미끼)이 모두 장착되어야 캐스팅 가능
    const missing = InventoryStore.getMissingRigParts();
    if (missing.length > 0) {
      this.floatingHint(`채비가 불완전합니다 — ${missing.join(', ')} 장착 필요 (U 채비하기)`);
      return;
    }
    // 324차 — 줄 · 릴 · 대 궁합. 굵은 줄이 릴에 100m도 안 감기면 던질 수 없고, 그 밖의 어긋남은 한 번씩 일러 준다
    const mainLine = InventoryStore.rigMainLineItem;
    const mainNo = mainLine ? lineHoOf(mainLine) : null;
    const reelSp = InventoryStore.reelSpec;
    if (mainLine && mainNo && reelSp && !reelHoldsLine(reelSp, mainNo)) {
      this.floatingHint(`이 릴에는 ${mainNo}호 줄이 ${reelLineCapacityM(reelSp, mainNo)}m밖에 감기지 않는다 — 더 큰 릴이나 가는 줄을 쓰자`);
      return;
    }
    if (rodSpec && mainLine && mainNo) {
      const fit = rodLineFit(rodSpec, mainNo, isPeLine(mainLine));
      const drag = rodDragFit(rodSpec, InventoryStore.lineNominalCapacityKg() ?? 0, reelSp);
      const key = `${InventoryStore.handRod?.id}|${mainLine.id}|${InventoryStore.equippedReel?.id}`;
      if (key !== this.gearFitWarnedKey) {
        this.gearFitWarnedKey = key;
        if (drag === 'strained') this.hud?.pushLog('[채비] 줄과 드랙이 이 대가 버티는 힘보다 훨씬 세다 — 큰 고기를 걸면 대가 먼저 부러질 수 있다');
        else if (fit === 'thick') this.hud?.pushLog('[채비] 원줄이 이 대에 비해 굵다 — 대가 받는 줄보다 굵으면 덜 나가고 대에 무리가 간다');
        else if (fit === 'thin') this.hud?.pushLog('[채비] 원줄이 이 대에 비해 가늘다 — 대의 힘을 다 쓰기 전에 줄이 먼저 터진다');
      }
    }
    // 209차 — 채비가 대에 비해 너무 무거우면 미리 알린다(세게 던지면 초릿대가 부러진다)
    if (rodSpec && !this.holeSpot && rodLoadState(rodSpec, InventoryStore.getRigTotalWeightG()) === 'danger') {
      this.floatingHint('채비가 이 대에 비해 너무 무겁다 — 세게 던지면 초릿대가 부러진다');
    }
    InventoryStore.rigStow = 'hang';   // 369 — 던지려면 훅 키퍼에서 빼고 줄을 내린다
    this.charging = true;
    this.chargeDownAt = this.time.now;
    this.chargePower = 0;
    if (!this.chargeBar) this.chargeBar = this.add.graphics().setDepth(30);
    if (!this.aimG) this.aimG = this.add.graphics().setDepth(29);
    // 362 — 채비대로 휘두름 · 매단 것 · 젖힘 기준 거리 · 표적은 다시 센다
    this.castKind = playerDangleKind();
    // 371 던지기 자세 — 쓰리쿼터는 뒤 · 옆이 비어 있어야 한다(사람 · 벽이 있으면 오버헤드로)
    this.castForm = this.holeSpot ? 'overhead' : GameState.castForm;
    if (this.castForm === 'threequarter' && this.castSpaceBlocked()) {
      this.castForm = 'overhead';
      this.floatingHint('뒤가 좁다\n오버헤드로 던진다');
    }
    this.castStyle = castSpecFor(CAST_STYLES[this.castStyleKey()], this.castForm);
    const pw = this.pointerWorld(this.input.activePointer);
    this.castPressDist = Math.hypot(pw.x - this.playerBody.x, pw.y - this.playerBody.y);
    this.castWindup = 0;
  }

  /** 362 — 채비대로 휘두름 종류(에기 · 루어 · 찌 없이 봉돌만 = 원투 · 그 밖 = 찌) */
  private castStyleKey(): keyof typeof CAST_STYLES {
    const inv = InventoryStore;
    const lure = inv.rigMode === 'lure';
    const egi = lure && /에기/.test(inv.rigLure?.name ?? '');
    const hasFloat = !!inv.rigFloat || this.castKind === 'sub';
    const heavySinker = this.castKind === 'sinker' || InventoryStore.getRigTotalWeightG() >= 15;
    return castStyleOf({ lure, egi, hasFloat, heavySinker });
  }

  /** 362 — 손에 든 대 길이(m) · 장착한 릴 생김새 */
  private castRodLengthM(): number { return InventoryStore.handRodSpec?.lengthM ?? 3; }
  private castReelLook(): RodCastFrame['reel'] {
    const r = InventoryStore.equippedReel;
    return r ? reelLookOf(r.id, r.name) : 'none';
  }

  /**
   * 371(4) 던지기 물리 준비 — 지도 틀 m(발 = 원점 · 손 = 발 위 1.3m) · 채비 몸(찌 · 봉돌 · 루어) · 원줄 굵기(호수) · 릴 · 실측 바람 · 대 강성(적합 채비 상한).
   * 조준 미리보기 · 실제 던지기가 같은 값을 쓴다(예상 착수 고리가 거짓말을 하지 않게 — 362).
   */
  private castSimSetup(dir: { x: number; y: number }): CastSimSetup {
    const inv = InventoryStore, k = this.castKind;
    const kind = k === 'ball' || k === 'stick' || k === 'sub' ? 'float' : k === 'lure' ? 'lure' : k === 'sinker' ? 'sinker' : 'bare';
    const b = castBodyOf(kind, inv.getRigTotalWeightG(), Math.max(0, inv.rigFloat?.floatBuoyG ?? 0));
    const line = inv.rigMainLineItem, ho = line ? lineHoOf(line) : null;
    return {
      hand: [0, 0, 1.3], aim: { ...dir }, sideDeg: this.castStyle.sideDeg * this.castHandSign(), rodLenM: this.castRodLengthM(),
      dropM: b.dropM, main: b.main, ...(b.lead ? { lead: b.lead } : {}), lineDiaMm: lineDiaMmOf(ho ?? 3),
      reel: inv.reelSpec?.kind === 'bait' ? 'bait' : 'spinning', windMps: this.castWindMps(), rodLoadMaxG: inv.handRodSpec?.loadG[1] ?? 30,
    };
  }

  /** 371(4) 실측 바람(m/s · 지도 틀 — 바람이 불어 가는 쪽) */
  private castWindMps(): { x: number; y: number } {
    const env = GameState.environment.environment;
    const kma = ExternalDataStore.getKmaWeather(this.region), marine = ExternalDataStore.getRegionMarineWeather(this.region);
    const speed = kma?.windSpeedMs ?? marine?.windSpeedMs ?? env?.weather.windSpeedMs ?? 0;
    const u = this.castWeather(this.lastAimDir).windUnit;
    return { x: u.x * speed, y: u.y * speed };
  }

  /**
   * 371(4) 휘두름 빠르기 배율 — 완력 · 던지기 숙련 · 원투 숙련(원투대) · 깨진 끝 가이드(369) · 쓰리쿼터 숙련(371).
   * 비거리는 속도의 제곱이라 배율의 제곱근만큼 빨리 휘두른다(거리 그 자체는 물리가 낸다).
   */
  private castSpeedK(): number {
    const st = (DEFAULT_ANGLER_STATS.strength + GameState.skillBonus('strength')) / DEFAULT_ANGLER_STATS.strength;
    const spec = InventoryStore.handRodSpec, surf = spec?.use === 'surf' ? GameState.skillMult('surf_distance') : 1;
    const f = CAST_FORMS[this.castForm], tq = 1 + (f.distMax - 1) * threeQuarterSkill(GameState.getCounter('cast_tq'));
    return Math.sqrt(st * GameState.skillMult('cast_distance') * surf * gearCastDistMult(InventoryStore.handRod?.fault) * tq);
  }
  private castDrive(power: number): number { return castDriveMs(CAST_FORMS[this.castForm].driveMs, power) / this.castSpeedK(); }

  /** 371(4) sim 점(m) → 지도 화면 자리(x · 화면 y · 땅 y) — 대 끝 가까운 점은 그림의 대 끝에 붙는다 */
  private castSimScreen(p: V3): { x: number; y: number; gy: number } {
    const d = this.castSimDraw();
    const tip = this.rodView?.tipGround ?? { x: this.playerBody.x, y: this.playerBody.y - 40, gy: this.playerBody.y + this.PLAYER_FOOT_OFFSET };
    return d ? simToScreen(d, p, tip) : { x: tip.x, y: tip.y, gy: tip.gy };
  }

  /** 371(4) 그리기 몫 — 줄 마디 · 채비 · 찌 채비 봉돌 */
  private castSimDraw(): CastSimDraw | null {
    const sim = this.castSim;
    if (!sim) return null;
    const released = sim.phase !== 'swing';
    // 371(5) 그림의 대 끝 높이를 따라가는 몫 — 휘두름 1 · 날아가는 동안 놓은 뒤 0.35초와 채비 높이로 0까지 · 내려앉으면 0
    const tz = Math.max(0.5, (released ? this.castSimAnchorSim : sim.tip)[2]);
    const lift = !released ? 1 : sim.phase !== 'flight' ? 0
      : Math.exp(-(this.time.now - this.castRelAtMs) / 350) * Phaser.Math.Clamp(sim.A.p[2] / tz, 0, 1);
    return {
      released, anchor: this.castSimAnchor, anchorSim: this.castSimAnchorSim, tipSim: sim.tip, ppm: 1 / this.metersPerPx(), lift, origin: this.castSimOrigin,
      nodes: released && sim.nodes.length > 1 ? sim.nodes : [sim.tip, sim.A.p], rig: sim.A.p, ...(sim.B ? { lead: sim.B.p } : {}),
    };
  }
  private castSimAnchorSim: V3 = [0, 0, 0];
  /** 371(5) 물리 원점(발)의 화면 자리 — 휘두르기 시작할 때 굳힌다(감는 동안 사람이 움직여도 채비 자리가 따라 움직이지 않게) */
  private castSimOrigin = { x: 0, gy: 0 };

  /** 362 — 놓는 때 표적 반폭(채비대로 · 정투 랭크마다 넓어진다) */
  private castTargetHalf(): number {
    return this.castStyle.targetHalf + 0.015 * GameState.skillRank('fish_scatter');
  }

  /** 371(2) 대를 쥔 손(장비창 손 칸 — 사용자 결정) · 왼손이면 대가 왼쪽으로 눕고 쓰리쿼터 공간도 왼쪽 */
  private castHand(): 'L' | 'R' { return InventoryStore.handRod?.equippedHand === 'L' ? 'L' : 'R'; }
  private castHandSign(): number { return this.castHand() === 'L' ? -1 : 1; }

  /**
   * 371(5) 방아쇠 창 = 물리의 가장 좋은 순간 ± 창 반폭 동안 대 끝이 지나는 기울기(황동) · 누른 뒤 1초는 남겨 누른 자리를 찍는다
   * (사용자 결정 「막대를 호에 합치기」 — 황동 안 초록 · 밖 빨강 · 호의 뒤쪽 = 일찍 · 앞쪽 = 늦게)
   */
  private castTriggerArc(): { trigger?: { theta: number; lo: number; hi: number; mark: { theta: number; inside: boolean; a: number } | null } } {
    const sw = this.castSwing, fb = this.castFb, now = this.time.now;
    if (sw && !sw.released) {
      const at = swingReleaseAtMs(sw.drive) + sw.bestOff, W = sw.win;
      const a = swingThetaAt(this.castStyle, sw.from, at - W, sw.drive), b = swingThetaAt(this.castStyle, sw.from, at + W, sw.drive);
      this.castArcLast = { theta: this.castStyle.thetaRelease, lo: Math.min(a, b), hi: Math.max(a, b) };
      return { trigger: { ...this.castArcLast, mark: null } };
    }
    if (!fb || !this.castArcLast || now - fb.at > 1000) return {};
    return { trigger: { ...this.castArcLast, mark: { theta: fb.theta, inside: Math.abs(fb.off) <= fb.win, a: 1 - Math.max(0, (now - fb.at - 700) / 300) } } };
  }
  private castArcLast: { theta: number; lo: number; hi: number } | null = null;

  /** 371(5) 이 자세로 던진 수(창이 좁아지는 숙련) */
  private castThrows(): number { return GameState.getCounter(this.castForm === 'threequarter' ? 'cast_tq' : 'cast_oh'); }
  /** 371(5) 황동 창 반폭(ms) — 처음 넓게(±0.12초) → 200번 던지면 자세 본래 폭 */
  private castWindowNow(): number { return castWindowMs(this.castForm, this.castThrows()); }

  /** 362 — 낚싯대 그림 한 프레임(던지기 상태에서) · 던지는 중이 아니면 null */
  private rodCastFrame(): RodCastFrame | null {
    if (!this.playerBody || !(this.charging || this.castSwing || this.castBobber || this.castSim)) return null;   // 371(2) 몸이 생기기 전 · 던지는 중이 아니면 그리지 않는다
    const base = {
      aim: this.lastAimDir, sideDeg: this.castStyle.sideDeg * this.castHandSign(), lengthM: this.castRodLengthM(), reel: this.castReelLook(),
      kind: this.castKind, wind: this.castWind, footY: this.playerBody.y + this.PLAYER_FOOT_OFFSET, hand: this.castHand(),
      ...(this.castSim ? { sim: this.castSimDraw()! } : {}),   // 371(5) 감는 동안에도 물리 줄
    };
    if (this.charging) {
      if (this.holeSpot && this.time.now - this.chargeDownAt < TUNING.hole.tapMs) return null;
      return {
        ...base, phase: 'charge', theta: castTheta(this.castStyle, this.chargePower, this.castWindup), lagBend: 0, droop: 0.15,
        gauge: { spec: this.castStyle, windup: this.castWindup, target: this.castTarget, half: this.castTargetHalf() },
      };
    }
    const sw = this.castSwing;
    if (sw) {
      // 371(2) 방아쇠 창 = 놓기 좋은 순간 ± 창 ms 동안 대 끝이 지나는 기울기(시간 판정을 그림으로)
      return { ...base, phase: 'swing', theta: this.castSwingTheta() ?? sw.from, lagBend: 0, droop: 0.1, ...this.castTriggerArc() };
    }
    if (this.castSim?.phase === 'swing') return { ...base, phase: 'swing', theta: this.castStyle.thetaFollow, lagBend: 0, droop: 0.1 };   // 371(4) 원줄을 놓지 않았다 — 채비가 대 끝을 감아 돈다
    const b = this.castBobber;
    const rig = b ? { x: b.x, y: b.y, vx: this.castProj?.vx ?? 0, vy: (this.castProj?.vy ?? 0) - (this.castProj?.vz ?? 0), gy: this.castShadow?.y ?? b.y } : undefined;
    if (this.castTangle && rig) return { ...base, phase: 'tangle', theta: 58, lagBend: 0, droop: 0.2, rig, since: this.time.now - this.castTangle.at };
    if (this.castProj && rig) return { ...base, phase: 'flight', theta: this.castStyle.thetaFollow + 10, lagBend: -0.3, droop: 0.25, rig, ...this.castTriggerArc() };
    const cr = this.castReel;
    if (cr && rig) {
      // 371 — 감는 동안 대를 세워 든다 · 땅 위는 튀며 · 물가에서는 들어 올린다(채비가 대 끝으로)
      const hop = !cr.water && cr.lift === 0 ? Math.abs(Math.sin(cr.travelled * 0.12)) * 3 : 0;
      const lift = cr.lift > 0 ? cr.lift * 26 : 0;
      const k = this.castKind, floats = k === 'ball' || k === 'stick';
      // 371(2) 감는 동안 대는 끌려오는 채비 쪽을 향한다(처음 조준 쪽 고정이 아니라)
      const fx = rig.x - this.playerBody.x, fy = rig.y - (this.playerBody.y + this.PLAYER_FOOT_OFFSET), fl = Math.hypot(fx, fy);
      if (fl > 20) base.aim = { x: fx / fl, y: fy / fl };
      return {
        ...base, phase: 'reel', theta: 52, lagBend: 0, droop: 0.12, crank: this.crankIndex(), pull: this.castPull(cr),
        rig: { x: rig.x, y: rig.y - hop - lift, vx: cr.vx, vy: cr.vy, gy: rig.y },
        under: cr.water && cr.lift === 0 && !floats, wake: cr.water && cr.lift === 0 && floats,
      };
    }
    if (this.castRetrieving && rig) return { ...base, phase: 'flight', theta: 50, lagBend: 0, droop: 0.2, rig };
    if (this.castSettleAt && rig) return { ...base, phase: 'settle', theta: 42, lagBend: 0, droop: 0.35, rig, since: this.time.now - this.castSettleAt };
    return null;
  }

  /**
   * 371(3) 회수 중 초릿대 처짐 — 채비 저항(core `retrieveTension` — 찌 물저항 · 바닥 끌기 · 루어 떨림 · 공중 무게 · 핸들 주기 · 파도)을
   * 대 무르기(`rodTipDeflection` — 적합 채비 무게 · 쓰임별 휨새)로 바꾼다. 바닥 갈래는 자리 해시(3칸 묶음 — 모래 6 · 자갈 2.5 · 바위 1.5).
   */
  private castPull(cr: { x: number; y: number; water: boolean; lift: number; mps: number }): { frac: number; p: number } {
    const k = this.castKind;
    const kind: RetrieveRigKind = k === 'ball' || k === 'stick' || k === 'sub' ? 'float' : k === 'lure' ? 'lure' : k === 'sinker' ? 'sinker' : 'bare';
    const medium: RetrieveMedium = cr.lift > 0 ? 'air' : !cr.water ? 'ground' : kind === 'float' ? 'surface' : kind === 'lure' ? 'midwater' : 'bottom';
    const hx = Math.floor(cr.x / (TR * 3)), hy = Math.floor(cr.y / (TR * 3));
    const hv = ((Math.imul(hx, 73856093) ^ Math.imul(hy, 19349663)) >>> 0) % 1000 / 1000;
    const bottom: RetrieveBottom = hv < 0.6 ? 'sand' : hv < 0.85 ? 'gravel' : 'rock';
    const inv = InventoryStore, lure = inv.rigLure;
    const t = retrieveTension({
      kind, medium, bottom, rigWeightG: inv.getRigTotalWeightG(), floatBuoyG: Math.max(0, inv.rigFloat?.floatBuoyG ?? 0),
      wobble: lure ? lureWobbleOf(lure.name) : 'none', speedMps: cr.mps, tSec: this.time.now / 1000, crankHz: 2.5,
      waveM: ExternalDataStore.getWaveHeightM(this.region) ?? 0.3,
    });
    const rod = inv.handRodSpec;
    return rodTipDeflection(t.totalG, rod ? { use: rod.use, loadG: rod.loadG } : { use: 'budget', loadG: [5, 30] });
  }

  /** 362 — 이번 던지기의 바람(줄이 휜다 · 지도 px/s²) */
  private get castWind(): { x: number; y: number } {
    return this.windForce(this.castWeather(this.lastAimDir));
  }

  /**
   * 149차 — 플레이어가 선 자리의 어획 장소 종류 (퀘스트 장소 조건 판정용).
   * 방파제 단면 분류(0 안벽·1 상판·2 피복·3 사석)가 있거나 부두 타일이면 방파제로 본다.
   */
  /**
   * 196차 — 캐릭터가 선 발판 → 랜딩(들어뽕) 높이. 방파제 단면 분류(0 없음/안벽 · 1 상판 · 2 사석 ·
   * 3 테트라포드)를 먼저 보고, 없으면 지형(안벽 · 갯바위 · 모래)으로 가른다. 그 밖(도로·잔디 등 물가)은 안벽 취급.
   */
  private standingFooting(): FootingKind {
    const c = Math.floor(this.playerBody.x / TR);
    const r = Math.floor(this.playerBody.y / TR);
    const k = this.chunks?.breakwaterClassAt(c, r) ?? 0;
    if (k === 1) return 'breakwater_top';
    if (k === 2) return 'riprap';
    if (k === 3) return 'tetrapod';
    const t = this.terrainAt(c, r);
    if (t === 'rock' || t === 'cliff') return 'rocks';
    if (t === 'sand' || t === 'tidal') return 'beach';
    return 'quay';
  }

  /** 196차 — 물때 높이 보정(m): 중간 수위보다 물이 빠져 있으면 그만큼 더 들어 올린다 */
  private tideLiftM(): number {
    const ti = calculateTideInfo();
    const mid = (ti.highTideHeightCm + ti.lowTideHeightCm) / 2;
    return Math.round((mid - ti.currentWaterLevelCm)) / 100;
  }

  private standingSpotKind(): StorySpotKind {
    const c = Math.floor(this.playerBody.x / TR);
    const r = Math.floor(this.playerBody.y / TR);
    const k = this.chunks?.breakwaterClassAt(c, r) ?? 0;
    if (k > 0 || this.terrainAt(c, r) === 'pier') return 'breakwater';
    return 'shore';
  }

  /**
   * 149차 — 발밑 구멍치기 판정. 플레이어가 선 타일(또는 인접 타일)이 방파제 **피복(2)·사석(3)**이면
   * 그 자리가 곧 구멍이다. 단면 분류는 114차부터 있던 `breakwaterClassAt`을 그대로 쓴다.
   */
  private updateHoleSpot(): void {
    if (!this.chunks) { this.holeSpot = null; this.holeTile = null; return; }
    const c = Math.floor(this.playerBody.x / TR);
    const r = Math.floor(this.playerBody.y / TR);
    // 선 타일 우선 — 없으면 4방 인접(상판 가장자리에 서서 옆 블록 틈에 내리는 경우)
    const cells: Array<[number, number]> = [[c, r], [c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]];
    for (const [cc, rr] of cells) {
      const kind = holeKindOfBreakwaterClass(this.chunks.breakwaterClassAt(cc, rr));
      if (!kind) continue;
      // 같은 구멍이면 다시 계산하지 않는다 — 매 프레임 도는 판정이다
      if (this.holeSpot && this.holeTile?.c === cc && this.holeTile.r === rr) return;
      const seed = ((cc * 73856093) ^ (rr * 19349663)) >>> 0;
      const shoreDepthM = this.resolveCastDepth(TUNING.hole.distanceM + 2, true);
      this.holeSpot = evaluateHoleSpot({
        kind, seed, shoreDepthM,
        // 381 B — 구멍 깊이는 물높이(380 조석 예보)로 — 전에는 물살 세기(currentStrength)를 물높이로 잘못 썼다
        tideLevel01: TideForecastStore.levelFor(this.seamlessDef?.dataRegion ?? '').level01,
      });
      this.holeTile = { c: cc, r: rr };
      return;
    }
    this.holeSpot = null;
    this.holeTile = null;
  }

  /**
   * 구멍치기 진입 — 캐스팅 비행이 없다. 채비를 그대로 내리고 1인칭으로 넘어간다.
   * 블록 위는 젖으면 미끄럽다 — 파고가 높으면 발을 헛디뎌 진입이 무산되고 체력을 잃는다.
   */
  private enterHoleFishing(): void {
    const hole = this.holeSpot;
    if (!hole || this.castBusy || this.isTransitioning) return;
    // 미끄러짐 — 파고 반영 (테트라포드 안전, M1-04 학습 태그)
    const waveM = ExternalDataStore.getWaveHeightM(this.region) ?? 0.5;
    if (Math.random() < holeSlipChance(hole, waveM)) {
      const lost = Math.max(4, Math.round(GameState.player.stamina * 0.12));
      GameState.player.stamina = Math.max(1, GameState.player.stamina - lost);
      this.floatingHint('블록을 헛디뎠습니다 — 발밑을 확인하세요');
      this.hud?.pushLog(`[안전] 테트라포드에서 미끄러졌습니다 (체력 -${lost}). 파고가 높으면 올라서지 마세요.`);
      return;
    }
    const warn = holeGearWarning(InventoryStore.getEquippedRod()?.basePrice);
    if (warn) this.hud?.pushLog(`[구멍치기] ${warn.ko}`);
    // 209차 — 긴 대는 블록 틈에서 휘두르기 어렵다(걸린 고기가 잘 빠진다 — 1인칭 미끄러짐 가중)
    const hs = InventoryStore.handRodSpec;
    if (hs && !rodFitsHole(hs)) this.hud?.pushLog('[구멍치기] 대가 길어 틈 속에서 다루기 어렵다 — 짧은 대가 낫다');
    this.castBusy = true;
    this.hud?.pushLog(`[구멍치기] ${hole.labelKo} 틈에 채비를 내립니다 — 구멍 수심 ${hole.depthM.toFixed(1)}m`);
    // 381 B 그 블록 쪽 3D 무대 — 엔진이 블록 위 발판에 세우고 발밑 틈을 고른다
    const t = this.holeTile;
    const stage = this.fp3dStageFor(t ? (t.c + 0.5) * TR : this.playerBody.x, t ? (t.r + 0.5) * TR : this.playerBody.y);
    this.fadeOutThen(() => {
      this.dismountBike();
      MultiplayerClient.setActivity('fishing');
      TitleStore.recordCast();   // 203차 — 새벽 첫 줄 · 출조 캐스팅
      TownNewsStore.cast(this.region);   // 413(2) 꽝 친 날
      this.scene.pause();
      this.scene.launch('FirstPersonFishingScene', {
        zMaxM: hole.depthM,
        castDistanceM: hole.distanceM,
        reefSeed: ((this.holeTile?.c ?? 0) * 73856093) ^ ((this.holeTile?.r ?? 0) * 19349663),
        region: this.region,
        shoreKind: 'gravel' as const,
        hole,
        footing: 'hole' as const, tideLiftM: this.tideLiftM(),
        stage,
      });
    }, 260, false);
  }

  /**
   * 캐스팅 시점의 날씨 계수 (127차 — SPEC §3-3 + 사용자 지시).
   * 풍속 `TUNING.castWeather.calmMs`(3m/s) 이하면 전부 1배 = 아무 영향 없음.
   */
  private castWeather(aim?: { x: number; y: number }): CastWeatherEffect {
    const env = GameState.environment.environment;
    const kma = ExternalDataStore.getKmaWeather(this.region);
    const marine = ExternalDataStore.getRegionMarineWeather(this.region);
    const speed = kma?.windSpeedMs ?? marine?.windSpeedMs ?? env?.weather.windSpeedMs ?? 0;
    const fromDeg = kma?.windDirectionDeg ?? env?.weather.windDirectionDeg ?? 0;
    return computeCastWeather({
      windSpeedMs: speed,
      windFromDeg: fromDeg,
      weatherKind: ExternalDataStore.getWeatherKind(this.region),
      rain1hMm: kma?.rain1hMm,
      windComp: GameState.skillBonus('wind_comp'),   // 바람 읽기(fish_wind) — 상한은 core
    }, aim);
  }

  /**
   * 비행 중 바람 가속 (px/s²) — **횡 성분만**.
   * 맞바람의 비거리 손실은 `distanceMult`가 발사 속도에서 처리하므로 여기서 또 빼면 이중 계산이다.
   */
  private windForce(eff: CastWeatherEffect): WindVector {
    const g = 260;   // 횡풍 강도 게인 (crossWind는 0~driftMax 비율값)
    return { x: eff.crossWind.x * g, y: eff.crossWind.y * g };
  }

  private releaseCast(): void {
    if (!this.charging) return;
    this.charging = false;
    const power = this.chargePower;
    const heldMs = this.time.now - this.chargeDownAt;
    this.chargeBar?.clear();
    this.aimG?.clear();
    // 149차 — 발밑에 구멍이 있으면 **짧은 탭 = 구멍치기 / 꾹 누르기 = 캐스팅**.
    //  (탭/홀드 문법은 1인칭 호핑·릴링과 동일 — 새 단축키를 만들지 않는다)
    if (this.holeSpot && heldMs < TUNING.hole.tapMs) { this.enterHoleFishing(); return; }
    // 339차 — 블록 띠가 넓어 물가가 먼 자리(구멍 자리라 차지는 됐다): 넘겨 던지면 줄이 블록에 쓸린다 → 던지지 않는다
    if (!this.nearWater) {
      this.floatingHint('물가가 멀다 — 넘겨 던지면 줄이 블록에 쓸린다');
      return;
    }
    // 369 — 줄이 대 끝에 감긴 채 던지면 초릿대가 부러질 수 있다(아니면 채비가 나가지 않는다 — 풀어야 한다)
    if (InventoryStore.rodTipWrapped && InventoryStore.handRod) {
      if (Math.random() < wrappedCastSnapChance(this.carryQuality())) {
        this.carryDamage('rod_tip', '감긴 줄을 풀지 않고 던졌다');
      } else {
        playSfx('deny');
        this.floatingHint('감긴 줄에 걸려 채비가 나가지 않았다');
        this.maybeRodCarryTour('rod_unwrap');
      }
      return;
    }
    // 209차 — 대가 받는 무게를 한참 넘는 채비를 힘껏 휘두르면 초릿대가 부러진다(수리 가능한 고장)
    const rod = InventoryStore.handRod;
    const rodSpec = InventoryStore.handRodSpec;
    if (rod && rodSpec && Math.random() < rodTipSnapChance(rodSpec, InventoryStore.getRigTotalWeightG(), power)) {
      if (InventoryStore.setFault(rod, 'rod_tip')) {
        this.floatingHint('딱 — 휘두르는 순간 초릿대가 부러졌다');
        this.hud?.pushLog(`[장비] ${rod.name} — 초릿대 부서짐. 채비가 대에 비해 너무 무거웠다`);
        return;
      }
    }
    // 371 「젖힘 + 방아쇠」 — 떼면 휘두르기 시작. 원줄은 휘두르는 도중 한 번 더 누를 때 놓는다(`castTrigger`) — 그 순간의 대 기울기가 탄도각.
    const from = castTheta(this.castStyle, power, this.castWindup);
    // 371(4) 휘두름은 힘이 약할수록 느리다(`castDriveMs`) · 채비는 대 끝에 줄로 매달려 끌려온다(물리)
    const drive = this.castDrive(power);
    // 371(5) 이 힘에서 가장 멀리 가는 순간(미리 센 표 — 아직 못 셌으면 놓기 좋은 순간 그대로) · 창 반폭(처음 넓게 → 던질수록 좁게)
    const pv = this.castPreview.at(power, this.castWindup);
    this.castSwing = { from, ms: 0, drive, released: false, power, releaseDt: null, bestOff: pv?.bestOff ?? 0, win: this.castWindowNow(), pv, pressOff: 0 };
    this.castSim = new CastFlightSim(this.castSimSetup(this.lastAimDir), from);
    this.castSimClock = { from, drive, ms: 0 };
    this.castSimOrigin = { x: this.playerBody.x, gy: this.playerBody.y + this.PLAYER_FOOT_OFFSET };
    this.castSimAnchor = null;
    this.castBusy = true;
    // 371(2) 「휙」은 놓는 순간(`releaseCastLine`) — 휘두르기 시작에는 소리를 내지 않는다
  }

  /** 362 — 뒤(대 길이 안)에 건물 · 절벽이 있나 — 크게 젖히면 걸린다 */
  private castObstacleBehind(): boolean {
    const Lpx = RodCastView.lengthCells(this.castRodLengthM()) * (this.charSprite?.image ? this.charSprite.image.displayWidth / 64 : 1);
    for (let k = 0.3; k <= 1.0001; k += 0.35) {
      const x = this.playerBody.x - this.lastAimDir.x * Lpx * k, y = this.playerBody.y + this.PLAYER_FOOT_OFFSET - this.lastAimDir.y * Lpx * k;
      const t = this.terrainAt(Math.floor(x / TR), Math.floor(y / TR));
      if (t === 'building' || t === 'cliff') return true;
    }
    return false;
  }

  /** 371 휘두르는 지금의 대 기울기(도) — 371(2) 채찍 곡선(멈칫 → 급가속 → 탁 멈춤) */
  private castSwingTheta(): number | null {
    const sw = this.castSwing;
    return sw ? swingThetaAt(this.castStyle, sw.from, Math.min(sw.ms, swingTotalMs(sw.drive)), sw.drive) : null;
  }

  private lastCrankTick = -1;
  /** 371(2) 감기 핸들 자리(0 ~ 3) — 감는 속도(초당 2.5바퀴)로 돈다 */
  private crankIndex(): number { return Math.floor(this.time.now / 100) % 4; }

  /** 371 방아쇠 — 휘두르는 도중 한 번 더 누름(C · 왼쪽 버튼). 놓았으면 true(입력을 먹는다) */
  private castTrigger(): boolean {
    const sw = this.castSwing;
    if (!sw) return false;
    if (!sw.released) {
      // 371(2) 판정은 시간(± 창 ms) · 371(5) 가장 좋은 순간 기준
      sw.pressOff = sw.ms - swingReleaseAtMs(sw.drive);
      sw.releaseDt = sw.pressOff - sw.bestOff;
      this.castHitStop = 45;   // 371(2) 놓는 순간 잠깐 멈춤(쫀득함)
      this.releaseCastLine();
    }
    return true;
  }

  /** 362 — 휘두름 1프레임. 371 — 끝까지 누르지 않으면 대가 앞으로 넘어간 뒤 놓친다(앞 바닥 · 수면에 처박힘) */
  private stepCastSwing(deltaMs: number): void {
    const sw = this.castSwing;
    if (!sw) return;
    // 371 처음 배우는 동안(방아쇠 안내를 끝까지 보기 전) 놓기 전 휘두름을 느리게
    if (this.castHitStop > 0) { this.castHitStop -= deltaMs; return; }
    // 371(5) 황동 가까이에서 느리게 — 「첫 캐스팅」(M1-05)을 끝내기 전에는 늘 · 배운 뒤에는 장비창에서 「느리게」를 고르면(기본 · 사용자 결정)
    const A = TUNING.castAssist, nearWin = Math.abs(sw.ms - (swingReleaseAtMs(sw.drive) + sw.bestOff)) < sw.win * 2;
    const learn = sw.released ? 1 : !tourSeen('cast_trigger') ? 0.4 : !GameState.castSpeedFast && nearWin ? A.learnSlow : 1;
    const inc = Math.min(50, deltaMs) * learn * (sw.released ? 1 : A.swingX);   // 371(5) 뻗는 빠르기(물리는 이 시계로 돌아 착수는 그대로)
    sw.ms += inc;
    // 371(4) 놓기 전 — 물리 대 · 매단 채비를 같은 시계로(배울 때 느리게 도는 것도 함께)
    const sim = this.castSim;
    if (sim && sim.phase === 'swing') { this.castSimClock.ms = sw.ms; sim.stepSwing(swingThetaAt(this.castStyle, sw.from, Math.min(sw.ms, swingTotalMs(sw.drive)), sw.drive), inc / 1000); }
    const done = sw.ms >= swingTotalMs(sw.drive);
    if (!sw.released && done) this.releaseCastLine();
    if (done && this.castSwing === sw) this.castSwing = null;
  }

  /** 371 원줄을 놓는 순간 — 대 기울기로 결과를 내고 채비를 날리거나(실수대로) 뒤에 걸린다 · 힘줄이 약하면 끊긴다 */
  private releaseCastLine(): void {
    const sw = this.castSwing;
    if (!sw || sw.released) return;
    sw.released = true;
    const form = this.castForm, inv = InventoryStore;
    const res = evaluateCastTrigger({
      spec: this.castStyle, form, releaseDtMs: sw.releaseDt, power: sw.power, reel: this.castReelLook(),
      naturalBait: inv.rigMode === 'bait' && inv.baitNodeFilled(0),
      windup: this.castWindup, obstacleBehind: this.castObstacleBehind(),
      skill: threeQuarterSkill(GameState.getCounter('cast_tq')),
      sinkerG: inv.getRigTotalWeightG(), lineKg: inv.lineNominalCapacityKg() ?? null, rand: Math.random, windowMs: sw.win,
    });
    GameState.addCounter(form === 'threequarter' ? 'cast_tq' : 'cast_oh');   // 371(5) 던진 수 — 창이 좁아지는 숙련
    this.castResult = res;
    // 371(5) 누른 자리(호 위 1초) · 소리 — 황동 안이면 맑게 · 밖이면 탁하게
    if (sw.releaseDt !== null) {
      this.castFb = { off: sw.releaseDt, win: sw.win, at: this.time.now, theta: swingThetaAt(this.castStyle, sw.from, swingReleaseAtMs(sw.drive) + sw.pressOff, sw.drive) };
      playCastTiming(Math.abs(sw.releaseDt) <= sw.win);
    }
    // 371(4) 엉킴 · 백래시는 물리가 가른다(찌 채비 두 몸 · 베이트 스풀) — 주사위 몫은 버린다
    if (res.flaw === 'tangle' || res.flaw === 'backlash') { res.flaw = 'none'; res.powerMult = 1; }
    if (res.flaw === 'snag') {
      // 뒤에 걸림 — 채비가 대 끝에 매달린 채 멈춘다 · 잠깐 뒤 풀린다
      this.castSwing = null; this.castSim = null;
      this.floatingHint('뒤에 걸렸다');
      this.hud?.pushLog('[낚시] 크게 젖히다 뒤에 걸렸다 — 풀고 다시 던지자.');
      this.time.delayedCall(1100, () => { if (!this.castProj) this.clearCastFlight(); });
      return;
    }
    if (res.flaw === 'crackoff') {
      // 371 끊긴 봉돌 — 원줄이 봉돌 무게를 못 이겨 채비가 통째로 날아간다(쓰리쿼터일수록 잦다 · 「봉돌 1온스에 10lb」)
      this.castSwing = null; this.castSim = null;
      const lost = inv.applyRigLoss(inv.planRigLoss('line_break_main'));
      playLineSnap();
      LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');
      this.floatingHint('딱\n봉돌이 끊겨 날아갔다');
      this.hud?.pushLog(`[낚시] 휘두르는 힘에 원줄이 끊겼다 — 잃은 것: ${lost.join(', ') || '없음'}. 봉돌이 무거우면 원줄을 굵게 하자.`);
      this.clearCastFlight();
      return;
    }
    if (sw.releaseDt === null) {
      // 371(4) 끝까지 놓지 않았다 — 원줄이 손가락에 걸려 있으니 채비는 대 끝을 감아 돌고 매달린다(물리 그대로 · 날아가지 않는다)
      this.castSwing = null;
      this.castResult = { ...res, flaw: 'short' };
      this.floatingHint('줄을 놓지 않았다');
      this.hud?.pushLog('[낚시] 휘두르는 동안 원줄을 놓지 않아 채비가 대 끝에 감겼다 — 황동에서 한 번 더 누르자.');
      this.time.delayedCall(1000, () => { if (!this.castProj && this.castSim?.phase === 'swing') this.clearCastFlight(); });
      return;
    }
    if (res.flaw === 'bait_off' && inv.baitNodeFilled(0)) {
      inv.consumeBaitNode(0);
      this.floatingHint('미끼가 떨어져 나갔다');
      this.hud?.pushLog('[낚시] 세게 휘두르다 미끼가 떨어져 나갔다 — 빈 바늘이다.');
    }
    const a = (res.driftDeg * Math.PI) / 180, d = this.lastAimDir;
    const dir = { x: d.x * Math.cos(a) - d.y * Math.sin(a), y: d.x * Math.sin(a) + d.y * Math.cos(a) };
    // 371(2) 소리 — 놓는 순간의 「휙」(빠를수록 높게) · 날아가는 동안 줄 풀리는 소리
    const speed = Math.min(1, sw.power * 0.6 + (res.onTarget ? 0.4 : 0.2));
    playCastWhoosh(speed);
    if (res.flaw !== 'short') playSpoolOut(0.6 + sw.power * 1.1);
    this.startCastFlight(dir, sw.power, res);
  }

  /**
   * 371 쓰리쿼터 공간 — 뒤와 쥔 손 쪽 옆(약 2.5m) 안에 벽 · 절벽 · 사람이 있으면 그 자세로 던지지 못한다.
   */
  private castSpaceBlocked(): boolean {
    const img = this.charSprite?.image;
    const px = RodCastView.lengthCells(CAST_FORMS.threequarter.spaceM) * (img ? img.displayWidth / 64 : 1);
    const hs = this.castHandSign(), d = this.lastAimDir, side = { x: -d.y * hs, y: d.x * hs };   // 쥔 손 쪽(371(2) 왼손이면 왼쪽)
    const fx = this.playerBody.x, fy = this.playerBody.y + this.PLAYER_FOOT_OFFSET;
    const pts: { x: number; y: number }[] = [];
    for (const k of [0.4, 0.75, 1]) {
      pts.push({ x: fx - d.x * px * k, y: fy - d.y * px * k });
      pts.push({ x: fx + side.x * px * k, y: fy + side.y * px * k });
      pts.push({ x: fx + (side.x - d.x) * px * k * 0.7, y: fy + (side.y - d.y) * px * k * 0.7 });
    }
    for (const p of pts) {
      const t = this.terrainAt(Math.floor(p.x / TR), Math.floor(p.y / TR));
      if (t === 'building' || t === 'cliff') return true;
    }
    const near = (x: number, y: number): boolean => {
      const vx = x - fx, vy = y - fy, along = vx * d.x + vy * d.y, across = vx * side.x + vy * side.y;
      return along < px * 0.3 && along > -px && across > -px * 0.3 && across < px;   // 뒤 · 쥔 손 쪽 사분면
    };
    for (const n of this.storyNpcs) if (n.actor.visible && near(n.actor.x, n.actor.y)) return true;
    for (const f of this.peerFeet) if (near(f.x, f.y)) return true;
    return false;
  }

  /**
   * 371(5) 착수 거리 — 떨어진 자리 위에 2초(흰 테 검은 글자 — R14 · 사용자 결정 「떨어진 자리」).
   * 장비(채비 종류 · 대 · 릴 · 자세)마다 최고 기록을 세고, 깼을 때만 「새 기록」(설정 「새 기록 알림」으로 끈다 · 처음 던진 것은 기록만).
   */
  private showCastDistance(x: number, y: number, sim: CastFlightSim): void {
    const L = sim.landAt;
    if (!L) return;
    const dM = Math.hypot(L[0], L[1]), dm = Math.round(dM * 10);
    const inv = InventoryStore, key = `cast_rec|${this.castKind}|${inv.handRod?.id ?? ''}|${inv.reelSpec?.kind ?? ''}|${this.castForm}`;
    const prev = GameState.getCounter(key);
    if (dm > prev) GameState.addCounter(key, dm - prev);
    const isRec = prev > 0 && dm > prev && loadSettings().showCastRecord !== false;
    this.castDistTag?.destroy();
    const t = this.add.text(Math.round(x), Math.round(y) - 14, isRec ? `새 기록 ${dM.toFixed(1)}m` : `${dM.toFixed(1)}m`, worldLabelStyle(isRec ? 13 : 12))
      .setOrigin(0.5, 1).setDepth(63);
    this.castDistTag = t;
    if (isRec) playQuestChime(false);
    this.tweens.add({ targets: t, y: t.y - 6, duration: 2000, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, delay: 1500, duration: 500, onComplete: () => { t.destroy(); if (this.castDistTag === t) this.castDistTag = undefined; } });
  }

  /** 비행 중 채비가 화면 밖으로 나가면 카메라가 좇는다 (127차 P6) */
  private updateCastCamera(): void {
    const b = this.castBobber;
    if (!b) return;
    const cam = this.cameras.main;
    const v = cam.worldView;
    const m = 90;   // 가장자리 여유 — 이 안쪽이면 굳이 카메라를 흔들지 않는다
    const outside = b.x < v.x + m || b.x > v.right - m || b.y < v.y + m || b.y > v.bottom - m;
    if (!outside && !this.castCamFollow) return;
    if (!this.castCamFollow) { this.castCamFollow = true; cam.stopFollow(); }
    cam.scrollX += (b.x - cam.width / 2 - cam.scrollX) * 0.15;
    cam.scrollY += (b.y - cam.height / 2 - cam.scrollY) * 0.15;
  }

  /** 카메라를 플레이어 추적으로 되돌린다 (착수 홀드 후·회수·복귀 공통) */
  private restoreCamFollow(): void {
    if (!this.castCamFollow) return;
    this.castCamFollow = false;
    this.followPlayerCam();
  }

  /**
   * 3D 탄도 캐스팅 발사 — 조준 방향(마우스) × 파워 × 완력 + 바람/공기저항.
   * 그림자는 (x, y) 평면을 미끄러지고, 찌는 y - z 보정으로 포물선 비행.
   */
  private startCastFlight(dir: { x: number; y: number }, power: number, res?: CastReleaseResult): void {
    this.castBusy = true;

    // 125차 — 캐스팅 1회 행동 비용. 130차 (c) '요령'이 터지면 이번 캐스팅은 공짜다(로그로만 알린다).
    if (GameState.applyVitalsAction('cast')) this.hud?.pushLog('[요령] 힘을 아껴 캐스팅했습니다');

    const eff = this.castWeather(dir);
    this.castWeatherEff = eff;
    GameState.addProficiency('cast');   // 140차 — 롱캐스트·정투·원투·스풀 숙련은 던져야 는다
    // 371(4) 놓는 순간 — 채비는 대 끝 뒤 제자리 · 제 속도로 난다(대 끝에서 발사되지 않는다). 옆으로 샌 만큼 수평 속도를 돌린다
    // 371(5) 놓는 때 — 창 안이면 가장 좋은 순간 쪽으로 당긴 때(창 밖은 누른 때 그대로) · 그 때까지 같은 휘두름을 다시 돌린 물리로 놓는다
    //   (대 · 채비 자리와 속도가 모두 그 때의 것 — 예상 자리와 실제 착수가 같다)
    const sw = this.castSwing;
    if (sw && sw.releaseDt !== null) {
      const relAt = swingReleaseAtMs(sw.drive) + assistedReleaseOff(sw.pressOff, sw.bestOff, sw.win), setup = this.castSimSetup(this.lastAimDir);
      this.castSim = castSwungTo(setup, this.castStyle, sw.from, sw.drive, relAt);
      this.castSimClock.ms = relAt;   // 371(5) 물리 시계 — 놓은 때부터 날아가는 시계로 센다(대 마무리 각도 같은 시계)
      // 놓는 순간 예상 자리 — 같은 물리로 끝까지(옆으로 샘은 아래에서 함께 돌린다)
      const g = castLandingSteps(setup, this.castStyle, sw.from, sw.drive, relAt);
      let r = g.next();
      while (!r.done) r = g.next();
      this.castPredM = r.value.land;
    } else this.castPredM = null;
    const sim = this.castSim!;
    sim.release();
    this.castRelAtMs = this.time.now;
    const a = ((res?.driftDeg ?? 0) * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (const b of [sim.A, sim.B]) if (b) b.v = [b.v[0] * ca - b.v[1] * sa, b.v[0] * sa + b.v[1] * ca, b.v[2]];
    if (this.castPredM) {
      const L = this.castPredM, ppm = 1 / this.metersPerPx(), fx = this.playerBody.x, fy = this.playerBody.y + this.PLAYER_FOOT_OFFSET;
      this.castPred = { x: fx + (L[0] * ca - L[1] * sa) * ppm, y: fy + (L[0] * sa + L[1] * ca) * ppm };
    } else this.castPred = null;
    this.castSimAnchor = this.rodView?.tipGround ?? null;
    this.castSimAnchorSim = [...sim.tip];
    const R = this.castSimScreen(sim.A.p);
    this.castProj = { x: R.x, y: R.gy, z: R.gy - R.y, vx: 0, vy: 0, vz: 0, t: 0, landed: false, wind: this.windForce(eff), airDragCd: 0 };
    const base = { originX: R.x, originY: R.gy, originZ: R.gy - R.y };

    // 그림자 / 채비 이원화 — 채비 그림은 `RodCastView`가 이 자리에 실제 채비 모양으로 그린다(옛 빨간 동그라미는 자리만)
    this.castShadow = this.add.ellipse(base.originX, base.originY, 10, 5, 0x000000, 0.3).setDepth(21);
    this.castBobber = this.add.circle(base.originX, base.originY - (base.originZ ?? 6), 4, 0xff5252).setDepth(23).setAlpha(0);
    if (!this.castLineG) this.castLineG = this.add.graphics().setDepth(22);
    this.castResult = res ?? null;

    if (res?.onTarget) this.floatingHint('정투');
    else if (res?.flaw === 'short') this.floatingHint('짧게 떨어졌다');
    const wl = castWeatherLabelKo(eff);
    const how = res ? (res.onTarget ? ' · 정투' : res.flaw === 'tangle' ? ' · 줄 엉킴' : res.flaw === 'backlash' ? ' · 백래시' : res.driftDeg ? ' · 옆으로 샘' : '') : '';
    this.hud?.pushLog(`[낚시] 캐스팅 — 파워 ${Math.round(power * 100)}%${how}${wl ? ` · ${wl}` : ''}`);
  }

  /** 캐스팅 비행 1프레임 진행 (update 루프에서 호출) */
  private stepCastFlight(deltaMs: number): void {
    const proj = this.castProj;
    if (!proj || !this.castShadow || !this.castBobber) return;
    if (this.castHitStop > 0 && !this.castSwing) { this.castHitStop -= deltaMs; return; }   // 371(2) 히트스톱(휘두름이 끝났으면 여기서 센다)
    if (this.castHitStop > 0) return;

    // 371(4) 물리 한 걸음 — 대 끝은 휘두름 마무리 기울기로 · 채비는 줄을 끌며 난다 · 누르고 있으면 페더링(스풀을 손가락으로 눌러 줄이 덜 나간다)
    const sim = this.castSim;
    if (!sim) { this.castProj = null; this.clearCastFlight(); return; }
    const dt = Math.min(0.05, deltaMs / 1000), ck = this.castSimClock;
    const wasFeather = sim.feather;
    sim.feather = this.castCHeld || this.input.activePointer.leftButtonDown();
    if (sim.feather && !wasFeather) playReelTick(0.25);
    const wasBacklash = sim.backlash;
    // 371(5) 날아가는 동안만 시계를 빨리(캐릭터 크기 기준 2.6배 — 궤적 · 거리는 그대로) · 1/240초씩 잘게 돌려 예상 자리와 같은 궤적
    //   대 마무리 각도 같은 시계로 센다(실제 시간으로 세면 일찍 놓은 짧은 비행에서 줄 당김이 달라져 예상 고리와 갈렸다 — 예상 자리와 같은 식)
    { const tot = dt * TUNING.castAssist.flightTimeX, n = Math.max(1, Math.ceil(tot * 240)), h = tot / n;
      for (let i = 0; i < n && sim.phase === 'flight'; i++) { ck.ms += h * 1000; sim.stepFlight(swingThetaAt(this.castStyle, ck.from, ck.ms, ck.drive), h); } }
    if (sim.backlash && !wasBacklash) playLineSnap();   // 스풀이 잠기는 소리 — 글은 떨어진 뒤 한 번(엉킴 · 백래시 갈래)
    const R = this.castSimScreen(sim.A.p);
    proj.vx = (R.x - proj.x) / dt; proj.vy = (R.gy - proj.y) / dt; proj.vz = (R.gy - R.y - proj.z) / dt;
    proj.x = R.x; proj.y = R.gy; proj.z = Math.max(0, R.gy - R.y); proj.t += dt;
    proj.landed = sim.phase === 'landed';

    // 그림자: 순수 XY / 찌: y - z 보정 (포물선)
    this.castShadow.setPosition(proj.x, proj.y).setDepth(20 + proj.y * Y_SORT.k - 0.0002);   // 371(2) 그림자 깊이 = 그 땅 y
    const shadowScale = Math.max(0.4, 1 - proj.z / 260);
    this.castShadow.setScale(shadowScale);
    this.castBobber.setPosition(proj.x, proj.y - proj.z);
    // 원줄 · 채비는 `RodCastView`가 대 끝에서 바람 쪽으로 휘게 그린다(362)

    // ── 카메라 팔로우 (127차 P6 — SPEC §3-1) ──
    //   예상 착수점이 뷰포트 밖이면 캐스팅 중 카메라가 채비를 lerp로 좇는다.
    //   심리스 카메라 bounds는 그대로라 맵 밖으로는 나가지 않는다.
    this.updateCastCamera();

    if (!proj.landed) return;

    // ── 착수 판정 (z <= 0) ──
    this.castProj = null;
    this.castPred = null;
    this.showCastDistance(proj.x, proj.y, sim);
    // 착수 후 0.4초 홀드 뒤 플레이어 추적 복귀 (1인칭 인계 시엔 resume에서 복귀)
    if (this.castCamFollow) this.time.delayedCall(400, () => this.restoreCamFollow());

    // 127차 — 산포: 371(4)부터 옆으로만(거리는 물리 그대로 — 사용자 결정 「완전히 물리대로」). 손목 흔들림 · 옆바람 돌풍 몫 − 정투(fish_scatter)
    const eff = this.castWeatherEff;
    const flightDist = Math.hypot(proj.x - this.playerBody.x, proj.y - this.playerBody.y);
    const radius = castScatterRadius(flightDist, (eff?.scatterMult ?? 1) * (this.castResult?.scatterMult ?? 1), GameState.skillMult('cast_scatter'));
    if (radius > 0.5) {
      const aim = { x: (proj.x - this.playerBody.x) / (flightDist || 1), y: (proj.y - this.playerBody.y) / (flightDist || 1) };
      const p2 = applyCastScatter({ x: proj.x, y: proj.y }, aim, radius);
      const side = (p2.x - proj.x) * -aim.y + (p2.y - proj.y) * aim.x;
      // 물리 그림의 채비 자리도 함께 옮긴다(줄 끝)
      const ppm = 1 / this.metersPerPx();
      sim.A.p[0] += (-aim.y * side) / ppm; sim.A.p[1] += (aim.x * side) / ppm;
    }
    // 371(5) 착수한 채비 그림 = 물리 자리 그대로(옛 식은 착수 지점 − 6px에 놓아 회수 첫 프레임에 찌가 12px 튀었다 — 사용자 리포트 1)
    { const L = this.castSimScreen(sim.A.p); proj.x = L.x; proj.y = L.gy; this.castShadow?.setPosition(L.x, L.gy); this.castBobber?.setPosition(L.x, L.gy); }
    // 371(4) 엉킴 · 백래시는 물리 결과(찌 채비 두 몸이 감김 · 베이트 스풀이 줄보다 빨리 돎)
    if (this.castResult && (sim.tangled || sim.backlash)) this.castResult = { ...this.castResult, flaw: sim.backlash ? 'backlash' : 'tangle', onTarget: false };
    this.castWeatherEff = undefined;

    const col = Math.floor(proj.x / TR);
    const row = Math.floor(proj.y / TR);
    const onWater = this.terrainAt(col, row) === 'water';

    // 362 — 줄 엉킴 · 백래시: 채비가 가까이 떨어지고 줄을 푸는 동안 기다린다(1인칭으로 넘어가지 않는다)
    const flaw = this.castResult?.flaw;
    if (flaw === 'tangle' || flaw === 'backlash') {
      if (onWater) { this.rodView?.splash(proj.x, proj.y, 0.2, 20 + proj.y * Y_SORT.k + 0.0003); playSplash(0.2); }
      const ms = flaw === 'backlash' ? 2600 : 1700;
      this.castTangle = { at: this.time.now, ms };
      this.floatingHint(flaw === 'backlash' ? '백래시' : '줄 엉킴');
      this.hud?.pushLog(flaw === 'backlash'
        ? '[낚시] 백래시 — 스풀이 줄보다 빨리 돌아 줄이 뭉쳤다. 푸는 중.'
        : '[낚시] 줄이 엉켰다 — 푸는 중.');
      this.time.delayedCall(ms, () => { this.castTangle = null; this.retrieveCastToPlayer(); });
      return;
    }

    if (!onWater) {
      // 육지 착지 — 회수. 136차: 뭍·바위를 때린 찌는 절반 확률로 깨진다(사용자 지시)
      const cracked = this.rollFloatImpact();
      this.floatingHint(cracked ? '찌가 바위에 부딪혀 깨졌습니다' : '육지에 떨어졌습니다 — 바다를 조준하세요');
      if (cracked) this.hud?.pushLog('[장비] 찌가 깨졌습니다 — 여유분으로 교체하세요.');
      this.retrieveCastToPlayer();
      return;
    }

    // ── 라인 경로 육지 통과 검사 — 릴링 시 줄이 땅에 쓸리는 캐스팅 차단 ──
    // (예: 우측 바다 경계에서 반대편 바다로 곶/방파제를 가로질러 던진 경우)
    if (this.castPathCrossesLand(col, row)) {
      this.floatingHint('잘못된 캐스팅입니다 — 릴링 경로가 육지에 걸립니다');
      this.hud?.pushLog('[낚시] 잘못된 캐스팅 — 캐스팅 과정에서 땅에 쓸리게 되므로 회수합니다.');
      this.retrieveCastToPlayer();
      return;
    }

    this.waves.emit('cast', proj.x, proj.y);   // MOTION_FX — 착수 고리(어선 물결보다 훨씬 작다)
    // 362 착수 — 물보라 · 풍덩(채비가 무거울수록 크게) · 찌가 잠겼다 떠오르는 동안 기다린다
    const size = Math.min(1, InventoryStore.getRigTotalWeightG() / 120);
    this.rodView?.splash(proj.x, proj.y, size, 20 + proj.y * Y_SORT.k + 0.0003);   // 371(2) 물보라 깊이 = 그 땅 y
    playSplash(size);
    this.castSettleAt = this.time.now;
    const ripple = this.add.circle(proj.x, proj.y, 3, 0x000000, 0).setStrokeStyle(2, 0xdff0ff, 0.9).setDepth(20 + proj.y * Y_SORT.k - 0.0001);
    this.tweens.add({ targets: ripple, scale: 4, alpha: 0, duration: 700, onComplete: () => ripple.destroy() });

    // 138차 — 착수점에 해파리·불가사리가 걸리면 **씬 전환 없이** 훌치기로 끌어온다.
    //   (사용자 지시: 1인칭 전환이 아니라 던져진 라인을 릴링해 수거하는 느낌)
    if (this.nuisance?.tryHook(proj.x, proj.y)) {
      this.clearCastFlight();
      return;
    }

    // 착수 파문 → 1인칭 낚시 뷰 진입
    if (InventoryStore.rigMode === 'lure') this.hud?.pushLog('[낚시] 착수! 1인칭 낚시 모드 진입');   // 375 찌 · 원투는 기다림 창이 따로 알린다
    // 371(6) 착수 순간의 줄 상태 — 1인칭이 이 줄을 이어 쓴다(풀린 줄 · 엉킴 · 베일은 열린 채)
    const castLine = sim ? { lineOutM: sim.lineOut, tangled: sim.tangled || sim.backlash } : undefined;
    this.time.delayedCall(420, () => this.enterFirstPersonFishing(proj.x, proj.y, col, row, castLine));
  }

  /**
   * 136차 — 뭍·바위 충돌 시 찌 파손 판정 (기본 50%, 고급 찌일수록 낮다).
   * 깨진 찌는 수리할 수 없다 — 버리고 여유분으로 교체한다.
   */
  private rollFloatImpact(): boolean {
    // 루어 채비도 같은 충돌을 받는다 — 아이가 휘고 훅이 무뎌진다(사용 가능·입질 저하)
    const lure = InventoryStore.rigLure;
    if (lure && !lure.fault) {
      const pl = gearFaultChance({
        fault: 'lure_damaged', basePrice: lure.basePrice ?? GEAR_REF_PRICE.lure, refPrice: GEAR_REF_PRICE.lure,
      });
      if (Math.random() < pl) InventoryStore.setFault(lure, 'lure_damaged');
    }
    const fl = InventoryStore.rigFloat;
    if (!fl || fl.fault) return false;
    const p = gearFaultChance({
      fault: 'float_cracked', basePrice: fl.basePrice ?? GEAR_REF_PRICE.float, refPrice: GEAR_REF_PRICE.float,
    });
    if (Math.random() >= p) return false;
    return InventoryStore.setFault(fl, 'float_cracked');
  }

  /**
   * 플레이어→착수점 라인이 중간에 육지를 가로지르는지 검사 (타일 격자 레이캐스트).
   *
   * 낚싯줄은 릴링 중 플레이어와 채비를 잇는 직선을 따라 끌려오므로,
   * 경로 중간에 육지(곶/방파제 등)가 끼면 줄이 땅에 쓸린다 — 이런 캐스팅은 무효.
   * 캐스터는 육지에 서 있으므로 **발밑 쪽 선행 육지 구간은 허용**하고,
   * 한 번 물에 진입한 뒤 다시 육지가 나오면 차단으로 판정한다.
   */
  private castPathCrossesLand(landCol: number, landRow: number): boolean {
    const pc = Math.floor(this.playerBody.x / TR);
    const pr = Math.floor((this.playerBody.y + this.PLAYER_FOOT_OFFSET) / TR);

    // Bresenham — 플레이어 타일 → 착수 타일
    let x = pc, y = pr;
    const dx = Math.abs(landCol - pc), dy = Math.abs(landRow - pr);
    const sx = pc < landCol ? 1 : -1, sy = pr < landRow ? 1 : -1;
    let err = dx - dy;

    let enteredWater = false;
    for (let guard = 0; guard < 4096; guard++) {
      if (x === landCol && y === landRow) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }

      const isWater = this.terrainAt(x, y) === 'water';
      if (isWater) enteredWater = true;
      // 물에 진입한 이후 다시 육지를 만나면 — 릴링 경로가 땅에 걸리는 구조
      else if (enteredWater && !(x === landCol && y === landRow)) return true;
    }
    return false;
  }

  /** 피딩타임 활성도 갱신 (계절 시간창 × 물때 × 날씨 — 필드 이벤트 발생 확률 입력) */
  private refreshFieldFeeding(): void {
    this.fieldFeeding = this.feedingAt(Date.now());
  }

  /**
   * 그 시각의 피딩 활성도. **인자로 시각을 받는 이유**(145차):
   * 필드 이벤트 스케줄이 "슬롯 시작 시각"의 값을 물어야, 중간에 접속한 사람도
   * 먼저 와 있던 사람과 같은 이벤트를 계산한다(프레임마다 갈리는 "지금" 값은 못 쓴다).
   */
  private feedingAt(atMs: number): number {
    const d = new Date(atMs);
    const tide = calculateTideInfo(d);
    return computeFeedingActivity({
      hour: kstHourFloat(d),
      month: Number(kstParts(d).mo),   // 234차 — KST(시간대가 다른 사람끼리 같은 달 · 공용 스케줄)
      tidePhase: tide.tidePhase,
      minutesToNextTide: tide.minutesToNextTide,
      nextTideType: tide.nextTideType,
      weatherKind: ExternalDataStore.getWeatherKind(this.region),
      regionProfile: feedingRegionProfileOf(this.region),
      // 204차 — 물때 흐름 8단계(보일링·스쿨링 이벤트 발생률도 같은 물때를 탄다)
      flowPhase: this.region === 'hometown' ? undefined : tideFlowStateAt(d).phase,
    }).activity;
  }

  /**
   * 234차 — 공용 추첨(보일링 · 스쿨링 스케줄)용 피딩 활성도. 같은 세션이면 **누가 계산해도 같은 값**이어야 한다:
   * - 날씨는 그 슬롯의 **세션 정본 카드**(없으면 지금 날씨)를 피딩 판정이 구분하는 갈래로 접는다(`sharedWeatherKind`).
   * - 결과는 0.01 단위로 구간화한다(엔진마다 다른 부동소수 끝자리가 문턱을 넘나들지 않게).
   */
  private sharedFeedingAt(atMs: number): number {
    const d = new Date(atMs);
    const tide = calculateTideInfo(d);
    const f = computeFeedingActivity({
      hour: kstHourFloat(d),
      month: Number(kstParts(d).mo),
      tidePhase: tide.tidePhase,
      minutesToNextTide: tide.minutesToNextTide,
      nextTideType: tide.nextTideType,
      weatherKind: sharedWeatherKind(ExternalDataStore.weatherKindAt(this.region, atMs)),
      regionProfile: feedingRegionProfileOf(this.region),
      flowPhase: this.region === 'hometown' ? undefined : tideFlowStateAt(d).phase,
    }).activity;
    return quantizeShared(f);
  }

  /**
   * 234차 — 날씨가 바뀌었다(세션 정본 도착 · 새 시간 실황 · 홈타운 재추첨). 보일링 스케줄을 새 날씨로 다시 굴리고,
   * 비 · 안개 · 눈 연출이 지금 날씨와 다르면 다시 그린다(구: 지역에 다시 들어와야 바뀌었다).
   */
  private onWeatherChanged(): void {
    this.fieldEvents?.resetSchedule();
    this.wardrobeMs = 1000;   // 359(2) 다음 프레임에 우산 날씨를 다시 본다
    setFieldWear(regionWear(this.region), regionWindy(this.region));   // 359 — 마을 사람 날씨 차림(옷은 화면 밖에서 · 우산은 바로)
    this.refreshFieldFeeding();
    const kind = ExternalDataStore.getWeatherKind(this.region);
    if (kind !== this.fxWeather) this.applyWeatherFx(kind);
  }

  /**
   * 캐스팅 회수 — 371: 감는 속도대로 줄을 따라 끌려온다(물 위 = 찌는 수면 · 봉돌 · 루어는 물속 / 땅 위 = 튀며 끌림).
   * 물가에 닿으면 들어 올려 대 끝에 매단다(361 `RodDangle`이 이어받는다).
   * 속도 = 릴 1회전 권취 길이 × 초당 2.5바퀴(빠른 감기) · 32px = 1m. 다만 회수가 6초를 넘지 않게 하한을 둔다(멀리 던진 채비).
   */
  private retrieveCastToPlayer(): void {
    const b = this.castBobber;
    if (!b) { this.clearCastFlight(); return; }
    this.castRetrieving = true;
    // 371(5) 내려앉은 물리는 감는 동안에도 이어 간다 — 감는 만큼 줄이 대 끝으로 들어가고, 늘어진 줄이 먼저 펴진 뒤 채비가 끌려온다
    //   (착수 자리 · 줄 마디가 그대로라 회수 첫 프레임에 찌 · 줄이 순간이동하지 않는다 — 사용자 리포트)
    if (this.castSim && this.castSim.phase !== 'landed') this.castSim = null;
    // 1회전 권취(cm) ≈ π × 스풀 지름 × 기어비 — 지름은 번수로 어림(2500번 ≈ 4.5cm · 베이트 ≈ 3.4cm). 2500번 5.2:1 ≈ 73cm(실제 제원 70~80cm)
    const reel = InventoryStore.reelSpec;
    const spoolCm = !reel ? 4.5 : reel.kind === 'bait' ? 3.4 : Phaser.Math.Clamp(3.2 + reel.size / 2000, 3.2, 7);
    const mps = (Math.PI * spoolCm * (reel?.gearRatio ?? 5.2) * 2.5) / 100;
    // 371(5) 물리가 있으면 찌 자리는 물리 자리에서 시작한다(그림 자리와 한 점 — 첫 프레임에 튀지 않게)
    if (this.castSim?.phase === 'landed') { const L = this.castSimScreen(this.castSim.A.p); b.setPosition(L.x, L.gy); }
    const dist = Math.hypot(b.x - this.playerBody.x, b.y - (this.playerBody.y + this.PLAYER_FOOT_OFFSET));
    const v = Math.max(mps * 32, dist / 6);   // 물리가 없을 때(뒤에 걸림 등)만 쓰는 곧은 끌림 빠르기
    const water = this.terrainAt(Math.floor(b.x / TR), Math.floor(b.y / TR)) === 'water';
    this.castReel = { x: b.x, y: b.y, water, v, lift: 0, vx: 0, vy: 0, travelled: 0, mps };
    this.castShadow?.setAlpha(0);
    playBailClick();   // 371(2) 베일을 닫고 감기 시작
  }

  /** 371 — 회수 한 프레임: 대 끝 아래 땅 쪽으로 줄을 따라 · 물 → 땅이 되면 들어 올림 · 다 오면 정리 */
  private stepCastReel(deltaMs: number): void {
    const r = this.castReel;
    if (!r) return;
    // 371(2) 래칫 딸깍 — 핸들 자리가 바뀔 때마다(초당 열 번)
    const ci = this.crankIndex();
    if (ci !== this.lastCrankTick) { this.lastCrankTick = ci; playReelTick(0.1); }
    const dt = Math.min(0.05, deltaMs / 1000);
    const aim = this.lastAimDir;
    const tx = this.playerBody.x + aim.x * 18, ty = this.playerBody.y + this.PLAYER_FOOT_OFFSET + aim.y * 18;
    const sim = this.castSim;
    if (r.lift === 0 && sim && sim.phase === 'landed') {
      // 371(5) 물리 감기 — 릴 권사 × 감기 배율(사용자 조율 6배 · 숙련되면 7배) · 줄이 자리 잡는 시계 · 채비는 팽팽해진 뒤에만 끌려온다
      //   숙련 몫은 던진 횟수(두 자세 합)로 — 백래시 · 엉킴이 난 판은 줄을 풀어 가며 감아야 하니 더하지 않는다
      const A = TUNING.castAssist;
      const skill = sim.backlash || sim.tangled ? 0 : Math.min(1, (GameState.getCounter('cast_oh') + GameState.getCounter('cast_tq')) / 200);
      sim.reelIn(52, dt, r.mps * (A.reelX + A.reelSkillX * skill), true, A.lineSettleX);
      const R = this.castSimScreen(sim.A.p);
      r.vx = (R.x - r.x) / dt; r.vy = (R.gy - r.y) / dt;
      r.travelled += Math.hypot(R.x - r.x, R.gy - r.y);
      r.x = R.x; r.y = R.gy;
      const onWater = this.terrainAt(Math.floor(r.x / TR), Math.floor(r.y / TR)) === 'water';
      const near = Math.hypot(sim.A.p[0] - sim.tip[0], sim.A.p[1] - sim.tip[1]) < 1.2;
      if ((r.water && !onWater) || near) { r.lift = 0.0001; this.castSim = null; }   // 물가에 닿았다 · 발밑까지 왔다 → 들어 올린다
      r.water = onWater;
    } else if (r.lift > 0) {
      r.lift = Math.min(1, r.lift + dt / 0.35);
      if (r.lift >= 1) { this.castReel = null; this.clearCastFlight(); return; }
    } else {
      const dx = tx - r.x, dy = ty - r.y, d = Math.hypot(dx, dy);
      const step = Math.min(d, r.v * dt);
      // 물속에서는 줄 따라 조금씩 흔들린다(물살) · 땅에서는 곧게 끌린다
      const sway = r.water ? Math.sin(r.travelled * 0.08) * 0.35 : 0;
      const ux = d > 0 ? dx / d : 0, uy = d > 0 ? dy / d : 0;
      const nx = r.x + (ux - uy * sway) * step, ny = r.y + (uy + ux * sway) * step;
      r.vx = (nx - r.x) / dt; r.vy = (ny - r.y) / dt;
      r.x = nx; r.y = ny; r.travelled += step;
      const onWater = this.terrainAt(Math.floor(r.x / TR), Math.floor(r.y / TR)) === 'water';
      if ((r.water && !onWater) || d < 6) r.lift = 0.0001;   // 물가에 닿았다 · 발밑까지 왔다 → 들어 올린다
      r.water = onWater;
    }
    const b = this.castBobber;
    if (b) b.setPosition(r.x, r.y);
  }

  /** 캐스팅 비행 오브젝트 정리 */
  private clearCastFlight(): void {
    this.restoreCamFollow();   // 127차 — 비행 중단(회수·전환)에도 카메라를 놓치지 않는다
    this.castProj = null;
    this.castShadow?.destroy(); this.castShadow = undefined;
    this.castBobber?.destroy(); this.castBobber = undefined;
    this.castLineG?.clear();
    this.aimG?.clear();
    this.castBusy = false;
    // 362 던지기 상태
    this.castSwing = null; this.castResult = null; this.castSettleAt = 0; this.castTangle = null; this.castRetrieving = false;
    this.castReel = null;
    this.castSim = null; this.castSimAnchor = null;
    this.castPred = null;
  }

  /**
   * 207차 — 거치해 둔 낚싯대를 다시 잡는다. 걸어 둔 채비를 그대로 1인칭에 돌려 놓는다(캐스팅 · 침강 없이).
   * 375(2) — 잡으면 손에 든 대의 기다림 창이 된다(초릿대가 움직이면 우클릭 챔질 · 걸려 있던 고기는 곧바로 펼쳐 싸운다).
   */
  private pickUpParkedRod(rod: ParkedRodSave): void {
    if (this.isTransitioning) return;
    this.lastCastLand = { x: rod.landX, y: rod.landY };
    this.hud?.pushLog(rod.phase === 'bite' ? '[거치대] 낚싯대를 집어 들었다 — 초릿대가 움직인다'
      : rod.phase === 'hooked' ? '[거치대] 낚싯대를 집어 들었다 — 고기가 걸려 있다'
        : rod.phase === 'snagged' ? '[거치대] 낚싯대를 집어 들었다 — 바닥에 걸려 있다' : '[거치대] 낚싯대를 집어 들었다');
    this.dismountBike();
    MultiplayerClient.setActivity('fishing');
    // 탑다운 — 대를 든 자세와 물에 든 채비 자리(착수 그림 없이 내려앉은 채)
    const dx = rod.landX - this.playerBody.x, dy = rod.landY - this.playerBody.y, dl = Math.hypot(dx, dy) || 1;
    this.lastAimDir = { x: dx / dl, y: dy / dl };
    this.clearCastFlight();
    this.castKind = playerDangleKind();
    this.castShadow = this.add.ellipse(rod.landX, rod.landY, 10, 5, 0x000000, 0.3).setDepth(21).setAlpha(0);
    this.castBobber = this.add.circle(rod.landX, rod.landY, 4, 0xff5252).setDepth(23).setAlpha(0);
    if (!this.castLineG) this.castLineG = this.add.graphics().setDepth(22);
    this.castSettleAt = this.time.now - 5000;
    this.castBusy = true;   // 물에 채비가 든 동안은 던지기 안내 · 새 캐스팅이 없다(창이 끝나면 회수가 푼다)
    this.openFpWindow({
      ...rod.launch, region: this.region,
      parked: { rig: rod.rig, phase: rod.phase },
      stage: this.fp3dStageFor(rod.landX, rod.landY),
      splashed: true, bailOpen: false,
    }, rod.landX);
  }

  /** 착수 → 1인칭 낚시 씬 진입 (pause + launch — 복귀 시 위치 보존) */
  private enterFirstPersonFishing(landX: number, landY: number, col: number, row: number, castLine?: { lineOutM: number; tangled: boolean }): void {
    this.lastCastLand = { x: landX, y: landY };
    // 375 찌 · 원투 채비는 탑다운에 남는다(기다림 창) — 내려앉은 채비 그림을 그대로 둔다. 루어는 지금처럼 1인칭
    const windowed = InventoryStore.rigMode !== 'lure';
    if (!windowed) this.castSettleAt = 0;   // 362 — 내려앉은 채비 그림은 1인칭이 이어받는다
    const distPx = Math.hypot(landX - this.playerBody.x, landY - this.playerBody.y);
    const castDistanceM = distPx * this.metersPerPx();   // 371(4) 지도 자 그대로(심리스 1칸 = 5m) — 던진 물리 거리와 같은 m
    const zMaxM = this.resolveCastDepth(castDistanceM);
    const reefSeed = ((col * 73856093) ^ (row * 19349663)) >>> 0;

    // 캐릭터가 서 있는 지형 → 1인칭 전경 지면 종류 (지도 기반)
    const pc = Math.floor(this.playerBody.x / TR);
    const pr = Math.floor(this.playerBody.y / TR);
    const standing = this.terrainAt(pc, pr) ?? 'land';
    const nearSea =
      this.terrainAt(pc + 1, pr) === 'water' || this.terrainAt(pc - 1, pr) === 'water' ||
      this.terrainAt(pc, pr + 1) === 'water' || this.terrainAt(pc, pr - 1) === 'water';
    // OSM 심리스 지형 반영: 모래사장(s) = sand · 방파제/도로(b·r) = gravel(콘크리트 톤)
    const shoreKind: 'sand' | 'grass' | 'gravel' =
      standing === 'grass' ? 'grass'
      : standing === 'sand' ? 'sand'
      : standing === 'pier' || standing === 'road' || standing === 'sidewalk' ? 'gravel'
      : nearSea ? 'sand' : 'gravel';

    // keepTransitioning=false — pause+launch(씬 살아있음). 폴백 타이머로 멈춤 방지.
    const stage = this.fp3dStageFor(landX, landY);   // 373 그 자리 3D 무대(설계 격자 · 옛 지도는 지도 칸)
    // 착수점이 보일링/스쿨링 패치와 겹치면 입질 보너스/페널티를 1인칭에 전달
    const launch = (): Record<string, unknown> => {
      const fieldEvent = this.fieldEvents?.getLandingBonus(landX, landY);
      if (fieldEvent) {
        this.hud?.pushLog(`[이벤트] ${fieldEvent.label} — 입질 x${fieldEvent.biteMult.toFixed(1)}`);
      }
      this.dismountBike();   // 낚시 진입 시 자동 하차
      MultiplayerClient.setActivity('fishing');   // 145차 — 이름표 옆 배지 + 밀어내기 제외
      TitleStore.recordCast();   // 203차 — 새벽 첫 줄 · 출조 캐스팅
      TownNewsStore.cast(this.region);   // 413(2) 꽝 친 날
      return {
        zMaxM, castDistanceM, reefSeed, region: this.region, dataRegion: this.seamlessDef?.dataRegion, shoreKind, fieldEvent,   // 383 dataRegion = 조석 예보 · 지역 조류
        spotKind: this.standingSpotKind(),
        footing: this.standingFooting(), tideLiftM: this.tideLiftM(),
        splashed: true,   // 362 — 풍덩은 필드 착수에서 이미 울렸다
        castLine,         // 371(6) 착수 물리의 줄(풀린 길이 · 엉킴)
        bailOpen: true,   // 371(6) 던질 때 연 베일은 열린 채 — 핸들 첫 바퀴 · R로 닫는다
        stage,
      };
    };
    if (windowed) { this.openFpWindow(launch(), landX); return; }
    this.fadeOutThen(() => {
      this.scene.pause();
      this.scene.launch('FirstPersonFishingScene', launch());
    }, 260, false);
  }

  // ═══════════════════════════════════════════════════
  // 375 기다림 창 — 찌 · 원투는 탑다운에 남아 작은 창으로 본다
  // ═══════════════════════════════════════════════════

  // ── 405 밑밥(탑다운) — 기다림 창 동안 C 누르면 물 위 조준 고리 · 떼면 주걱 던지기 · 물속 구름 · 잡어 · 발치 밑밥통 ──
  private chumAimOn = false;
  /** 주걱 던지기 자세 시간(초 · 음수 = 안 던짐) — 0 ~ 0.3 뜨기 · ~ 0.6 휘두르기 · ~ 0.9 놓기 */
  private chumPoseT = -1;
  /** 405 — 주걱을 던진 쪽(자세가 도는 동안 몸이 이쪽을 본다) */
  private chumDir = { x: 0, y: 1 };
  /** 406 날아가는 밑밥 — 손을 떠난 뒤(releaseSec) 겨눈 자리로 포물선 · 형태대로 풀려 조각마다 떨어진다(필드 px) */
  private chumBall: {
    sx: number; sy: number; ax: number; ay: number; t: number; releaseSec: number; flightSec: number; breakSec: number | null; form: string;
    pieces: { x: number; y: number; sec: number; done: boolean }[];
  } | null = null;
  /** 406 C를 누른 시간(초) */
  private chumHold = 0;
  private chumG?: Phaser.GameObjects.Graphics;
  private chumBucketG?: Phaser.GameObjects.Graphics;

  /** 숨어 도는 1인칭(기다림 창) */
  private fpWindowScene(): FirstPersonFishingScene | null {
    const sc = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
    return sc && sc.sys.isActive() && sc.isWindowed() ? sc : null;
  }

  private beginFieldChum(): void {
    if (!InventoryStore.hasChumTub()) { this.floatingHint('밑밥통이 없다'); return; }
    if (CoolerStore.chumRemaining <= 0) { this.floatingHint('밑밥통이 비었다'); return; }
    if (this.chumPoseT >= 0 || this.chumBall) return;
    this.chumAimOn = true;
    this.chumHold = 0;
    this.chumPoseT = 0;   // 한 주걱 떠 들고 기다린다
  }

  private releaseFieldChum(): void {
    this.chumAimOn = false;
    const fp = this.fpWindowScene();
    if (!fp || !this.fpWin || this.fpWin.expanded) { this.chumPoseT = -1; return; }
    const w = this.pointerWorld(this.input.activePointer);
    const res = fp.chumThrowTowardTile(w.x / TR, w.y / TR, this.chumHold);
    if (!res) { this.chumPoseT = -1; return; }
    this.chumDir = { x: w.x - this.playerBody.x, y: w.y - this.playerBody.y };
    this.chumPoseT = 0.3;   // 휘두르기부터
    this.chumBall = {
      sx: this.playerBody.x, sy: this.playerBody.y - 30, ax: res.aim.tx * TR, ay: res.aim.ty * TR, t: 0,
      releaseSec: res.releaseSec, flightSec: res.flightSec, breakSec: res.breakSec, form: res.form,
      pieces: res.pieces.map((pc) => ({ x: pc.tx * TR, y: pc.ty * TR, sec: pc.sec, done: false })),
    };
  }

  /** 한 프레임 — 조준 고리 · 날아가는 덩이 · 물속 구름 · 잡어 · 발치 밑밥통 */
  private drawFieldChum(dt: number): void {
    const fp = this.fpWin && !this.fpWin.expanded ? this.fpWindowScene() : null;
    if (!fp) {
      this.chumAimOn = false; this.chumPoseT = -1; this.chumBall = null;
      this.chumG?.clear(); this.chumBucketG?.clear();
      return;
    }
    const g = (this.chumG ??= this.add.graphics());
    g.clear();
    const ppm = 1 / this.metersPerPx(), t = this.time.now / 1000;
    if (this.chumAimOn) this.chumHold += dt;
    else if (this.chumPoseT >= 0) { this.chumPoseT += dt; if (this.chumPoseT > 0.9) this.chumPoseT = -1; }
    // 물속 구름 — 덩이마다 점 열둘(깊을수록 옅게) · 잡어 = 어두운 점
    const view = fp.chumFieldView();
    let cy = this.playerBody.y - 40;
    if (view) {
      const COL: Record<string, number> = { powder: 0xe89478, grain: 0xf2da86, ball: 0xc4765c };
      for (const p of view.parcels) {
        const vis = Math.max(0, Math.min(1, p.alpha * (0.3 + 0.7 * Math.exp(-p.z / 5))));
        if (vis < 0.03) continue;
        g.fillStyle(COL[p.type] ?? COL.powder, 0.85 * vis);
        const cx0 = p.tx * TR, cy0 = p.ty * TR, sp = Math.max(0.3, p.spread) * ppm;
        cy = cy0;
        for (let k = 0; k < 12; k++) {
          const a = ((Math.sin(p.id * 12.9 + k * 78.2) * 43758.5) % 1) * 6.283, r = Math.abs((Math.sin(p.id * 3.1 + k * 17.7) * 9631.3) % 1) * sp;
          g.fillRect(Math.round(cx0 + Math.cos(a) * r), Math.round(cy0 + Math.sin(a) * r * 0.8), 2, 2);
        }
      }
      if (view.zako) {
        const z = view.zako, n = Math.round(14 * z.s);
        g.fillStyle(0x1a2a2c, 0.55);
        for (let k = 0; k < n; k++) {
          const a = k * 2.4 + t * (0.5 + (k % 3) * 0.2) * (k % 2 ? 1 : -1), r = (0.3 + 0.7 * ((k * 0.37) % 1)) * z.r * ppm;
          g.fillRect(Math.round(z.tx * TR + Math.cos(a) * r), Math.round(z.ty * TR + Math.sin(a) * r * 0.8), 2, 1);
        }
      }
    }
    // 406 조준 고리 — 마우스 쪽으로, 누른 만큼 발치에서 나간다 · 헛힘이면 바랜 색으로 떨린다
    if (this.chumAimOn) {
      const w = this.pointerWorld(this.input.activePointer);
      this.chumDir = { x: w.x - this.playerBody.x, y: w.y - this.playerBody.y };
      const pv = fp.chumPreviewTile(w.x / TR, w.y / TR, this.chumHold);
      if (pv) {
        const jit = pv.over01 * 3 * Math.sin(t * 40), ax = pv.tx * TR + jit, ay = pv.ty * TR;
        const r = ppm * (1 + 0.08 * Math.sin(t * 5));
        g.lineStyle(2, 0xffffff, 0.9).strokeEllipse(ax, ay, r * 2 + 2, r * 1.6 + 2);
        g.lineStyle(1, pv.over01 < 0.05 ? 0xc8963c : 0x8a8478, 1).strokeEllipse(ax, ay, r * 2, r * 1.6);
      }
    }
    // 날아가는 밑밥 — 덩이째 = 한 덩이 · 공중 분해 = 날다가 셋으로 · 흩날림 = 처음부터 점이 퍼져 · 닿으면 물보라 고리
    const b = this.chumBall;
    if (b) {
      b.t += dt;
      const ft = b.t - b.releaseSec;
      const arc = (x0: number, y0: number, x1: number, y1: number, u: number, apexK: number): [number, number] =>
        [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - 4 * u * (1 - u) * Math.hypot(x1 - x0, y1 - y0) * apexK];
      if (ft >= 0) {
        const bs = b.breakSec;
        if (bs == null || ft < bs) {
          const u = Math.min(1, ft / b.flightSec), [x, y] = arc(b.sx, b.sy, b.ax, b.ay, u, 0.25);
          g.fillStyle(0x000000, 0.25).fillEllipse(b.sx + (b.ax - b.sx) * u, b.sy + 30 + (b.ay - b.sy - 30) * u, 6, 3);
          g.fillStyle(0xb88a68, 1).fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
        }
        if (bs != null && ft >= bs) {
          const [bx0, by0] = arc(b.sx, b.sy, b.ax, b.ay, Math.min(1, bs / b.flightSec), 0.25), spray = bs <= 0.001;
          for (let i = 0; i < b.pieces.length; i++) {
            const pc = b.pieces[i];
            if (pc.done) continue;
            const u = Math.min(1, (ft - bs) / Math.max(0.2, pc.sec - bs)), [x, y] = arc(bx0, by0, pc.x, pc.y, u, spray ? 0.2 : 0.1);
            g.fillStyle(0xb88a68, 1);
            const per = spray ? 4 : 2, spread = (spray ? 3 : 1.5) + u * (spray ? 8 : 3);
            for (let k = 0; k < per; k++) g.fillRect(Math.round(x + Math.sin(i * 7 + k * 3.1) * spread), Math.round(y + Math.cos(i * 5 + k * 2.3) * spread * 0.7), 2, 2);
          }
        }
        for (const pc of b.pieces) {
          if (pc.done || ft < pc.sec) continue;
          pc.done = true;
          const rip = this.add.circle(pc.x, pc.y, b.form === 'spray' ? 2 : 3, 0x000000, 0).setStrokeStyle(b.form === 'spray' ? 1 : 2, 0xdff0ff, 0.9).setDepth(20 + pc.y * Y_SORT.k - 0.0001);
          this.tweens.add({ targets: rip, scale: b.form === 'spray' ? 3 : 4, alpha: 0, duration: 650, onComplete: () => rip.destroy() });
        }
        if (b.pieces.every((pc) => pc.done)) this.chumBall = null;
      }
    }
    g.setDepth(20 + cy * Y_SORT.k - 0.0003);
    // 발치 밑밥통 — 대를 쥐지 않은 쪽 발치(쿨러가 있으면)
    const bg = (this.chumBucketG ??= this.add.graphics());
    bg.clear();
    if (InventoryStore.hasChumTub()) {
      const side = InventoryStore.getEquippedRod()?.equippedHand === 'L' ? 1 : -1;
      const bx = Math.round(this.playerBody.x + side * 16), by = Math.round(this.playerBody.y + this.PLAYER_FOOT_OFFSET);
      bg.fillStyle(0x1c2630, 1).fillRect(bx - 5, by - 9, 11, 10);        // 테두리
      bg.fillStyle(0x3d6e8f, 1).fillRect(bx - 4, by - 8, 9, 8);          // 통
      bg.fillStyle(0x6c9ab8, 1).fillRect(bx - 4, by - 8, 9, 2);          // 테
      bg.fillStyle(CoolerStore.chumRemaining > 0 ? 0xd88a70 : 0x2a3a46, 1).fillRect(bx - 3, by - 7, 7, 1);   // 밑밥
      bg.lineStyle(1, 0xd8823a, 1).lineBetween(bx + 2, by - 8, bx + 5, by - 15);   // 주걱 자루
      bg.setDepth(20 + by * Y_SORT.k);
      bg.setVisible(this.chumPoseT < 0 || this.chumPoseT > 0.3);   // 뜨는 동안은 손에 들린 셈
    }
  }

  /** 375 기다림 창 — 필드가 일시정지 메뉴를 연 동안은 숨은 1인칭도 멈춘다(챔질할 수 없는 동안 입질이 지나가지 않게) */
  fpWindowHold(): boolean { return this.isPaused || this.cinematicActive; }

  /** 지금 기다림 창(1인칭 씬이 보이지 않은 채 돈다) */
  private fpWin: { win: FishWaitWindow; expanded: boolean; biteStage: number | null; asking: boolean; parking?: boolean; snap?: HolderSnap | null; chumHinted?: boolean } | null = null;

  /** 1인칭 씬을 창 모드로 띄우고 창을 연다 — 필드는 멈추지 않는다 */
  private openFpWindow(data: Record<string, unknown>, landX: number): void {
    this.closeFpWindow();
    const fp = (): FirstPersonFishingScene | null => {
      const sc = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
      return sc && sc.sys.isActive() && sc.isWindowed() ? sc : null;
    };
    const cam = this.cameras.main;
    const anchor = (): { px: number; py: number; dirX: number } => ({
      px: (this.playerBody.x - cam.worldView.x) * cam.zoom,
      py: (this.playerBody.y - cam.worldView.y) * cam.zoom,
      dirX: landX - this.playerBody.x,
    });
    const kind = InventoryStore.isSurfRigReady() ? 'tip' : 'float';
    const win = new FishWaitWindow(this, kind, anchor, () => fp()?.expandFromWindow(), () => fp()?.windowStrike());
    this.fpWin = { win, expanded: false, biteStage: null, asking: false };
    this.hud?.pushLog(kind === 'float' ? '[낚시] 찌를 지켜본다' : '[낚시] 초릿대를 지켜본다');
    this.scene.launch('FirstPersonFishingScene', { ...data, windowed: true });
    const sc = this.scene.get('FirstPersonFishingScene');
    sc.events.once('shutdown', () => this.onFpWindowEnded());
    this.game.events.off('fp-window-expanded', this.onFpWindowExpanded, this);
    this.game.events.on('fp-window-expanded', this.onFpWindowExpanded, this);
  }

  private onFpWindowExpanded(): void {
    if (this.fpWin) this.fpWin.expanded = true;
  }

  /** 한 프레임 — 창 그림 · 입질 소리 */
  private stepFpWindow(dt: number): void {
    const w = this.fpWin;
    if (!w || w.expanded) return;
    const sc = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
    const focus = sc && sc.sys.isActive() && sc.isWindowed() ? sc.windowFocus() : null;
    w.win.update(focus, dt);
    // 375(2) 거치 — 대 · 손을 뺀 화면이 실리면 한 장 찍고 거치를 마친다(창이 끝나면 거치대가 선다)
    if (w.parking && sc && focus && sc.windowParkReady()) {
      w.parking = false;
      w.snap = w.win.snapshot(`rodwin_${Date.now().toString(36)}`, focus);
      sc.windowParkCommit();
      return;
    }
    const stage = focus?.stage ?? null;
    // 405 — 밑밥을 아직 던져 본 적이 없고 밑밥통에 남아 있으면, 창 아래에서 C를 한 번 가리킨다
    if (sc?.sys.isActive() && !w.chumHinted && !GameState.getFlag('guideSeen.chum') && InventoryStore.hasChumTub() && CoolerStore.chumRemaining > 0) {
      w.chumHinted = true;
      w.win.pointChum();
    }
    if (stage !== w.biteStage) {
      if (stage !== null) playBiteTick(stage);
      // 처음 입질 — 우클릭이 챔질임을 창 아래에서 가리킨다(한 번)
      if (stage !== null && w.biteStage === null && !GameState.getFlag('guideSeen.winStrike')) { GameState.setFlag('guideSeen.winStrike'); w.win.pointStrike(); }
      w.biteStage = stage;
    }
  }

  /** 우클릭 — 창 모드면 챔질하고 true */
  private strikeFpWindow(): boolean {
    if (!this.fpWin || this.fpWin.expanded) return false;
    const sc = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
    if (sc?.isWindowed()) sc.windowStrike();
    return true;
  }

  /** 걸으려 하면 — 「채비를 거둘까?」(그 자리에 선 채 기다린다 · 사용자 결정) */
  /** 398 — 「채비를 거둘까?」 확인 창을 닫는 손잡이(떠 있을 때만) */
  private fpAskClose: (() => void) | null = null;

  private askRetrieveFpWindow(): void {
    const w = this.fpWin;
    if (!w || w.expanded || w.asking || w.parking) return;
    // 375(2) 봉돌이 바닥에 닿았고 거치대가 남았으면 묻지 않고 걸어 둔다(사용자 결정 「저절로 거치」)
    const fp = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
    if (fp?.isWindowed() && fp.canWindowPark() && this.rodHolder?.canParkHere()) {
      w.parking = true;
      fp.windowParkBegin();
      return;
    }
    w.asking = true;
    this.openPopup((close) => { this.fpAskClose = close; return new ConfirmDialog(this, '채비를 거둘까?', () => {
      close();
      const sc = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
      if (sc?.isWindowed()) sc.windowRetrieve();
    }, close, { yes: '감아 들이기', no: '계속 기다리기' }); }, () => { this.fpAskClose = null; if (this.fpWin) this.fpWin.asking = false; });
  }

  // ═══════════════════════════════════════════════════
  // 398 배와 낚시 줄 — 운항하는 배는 찌를 비켜 가고, 닿으면 그 낚시를 걷는다
  // ═══════════════════════════════════════════════════

  /** 1인칭(창 · 화면 전체)이 알려 준 내 줄 끝(지도 칸 좌표 — 찌 · 채비 · 걸린 고기) */
  private fpLineEnd: { x: number; y: number } | null = null;
  private boatFloatBuf: BoatFloat[] = [];
  private boatViewBuf: BoatView[] = [];
  private fpBoatBuf: FpTrafficBoat[] = [];

  /** 지금 물에 든 찌(배가 매 프레임 본다) — 낚시하는 인물 · 나 · 거치대 */
  private boatFloats(): readonly BoatFloat[] {
    const out = this.boatFloatBuf;
    let n = 0;
    const put = (id: string, x: number, y: number): void => {
      const f = (out[n] ??= { id, x, y });
      f.id = id; f.x = x; f.y = y; n++;
    };
    for (const e of this.storyNpcs) {
      const p = e.ai?.floatAt();
      if (p) put(`npc:${e.def.npcId}`, p.x, p.y);
    }
    if (this.fpLineEnd && this.scene.isActive('FirstPersonFishingScene')) put('player', this.fpLineEnd.x * TR, this.fpLineEnd.y * TR);
    else if (this.fpWin && !this.fpWin.expanded && this.castBobber) put('player', this.castBobber.x, this.castBobber.y);
    for (const r of this.rodHolder?.parkedLines() ?? []) put(`holder:${r.id}`, r.landX, r.landY);
    out.length = n;
    return out;
  }

  /** 배가 찌에 닿았다 — 그 낚시를 걷는다(잃는 것 없음 · 싸우던 고기만 놓친다) */
  private onBoatFloatHit(id: string): void {
    if (id.startsWith('npc:')) { this.storyNpcs.find((n) => n.def.npcId === id.slice(4))?.ai?.boatRetrieve(); return; }
    if (id.startsWith('holder:')) { this.rodHolder?.boatRetrieve(id.slice(7)); return; }
    if (id !== 'player') return;
    const sc = this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null;
    if (!sc?.sys.isActive()) return;
    if (sc.isWindowed()) {
      // 375 기다림 창 — 창을 닫고 감아 들이는 그림으로 회수(필드가 남긴 말을 띄운다)
      this.registry.set('fp_exit_msg', BOAT_PASS_KO);
      this.fpAskClose?.();   // 「채비를 거둘까?」가 떠 있었으면 함께 접는다(배가 먼저 걷었다)
      sc.windowRetrieve();
      return;
    }
    sc.boatContact();
  }

  /**
   * 398 — 1인칭이 매 프레임 부른다. 내 줄 끝(지도 칸 · 없으면 null)을 알리고, 필드가 멈춘 동안(화면 전체 1인칭)은
   * 배를 대신 움직인다(닿으면 `boatContact`가 곧바로 불린다). 돌려주는 배 = 지도 칸 자리 · 방향(라디안) · 길이 · 폭(m) · 선체 색.
   */
  fpTraffic(dtMs: number, lineEnd: { x: number; y: number } | null): readonly FpTrafficBoat[] {
    this.fpLineEnd = lineEnd;
    const boats = this.boats, out = this.fpBoatBuf;
    if (!boats) { out.length = 0; return out; }
    if (this.sys.isPaused()) boats.update(dtMs, this.playerBody.x, this.playerBody.y);
    const views = boats.views(this.boatViewBuf), mpp = this.metersPerPx();
    out.length = views.length;
    for (let i = 0; i < views.length; i++) {
      const v = views[i]!, o = (out[i] ??= { tx: 0, ty: 0, heading: 0, lenM: 0, beamM: 0, hull: 0 });
      o.tx = v.x / TR; o.ty = v.y / TR; o.heading = v.heading; o.lenM = v.len * mpp; o.beamM = v.beam * mpp; o.hull = v.hull;
    }
    return out;
  }

  /** 창 모드 1인칭이 끝났다(거두기 · 화면을 열지 못함 · 펼친 뒤 싸움이 끝남) */
  private onFpWindowEnded(): void {
    this.fpLineEnd = null;   // 398
    const w = this.fpWin;
    this.game.events.off('fp-window-expanded', this.onFpWindowExpanded, this);
    this.closeFpWindow();
    if (!w || w.expanded) return;   // 펼쳤으면 필드의 resume이 정리한다
    // 375(2) 걸어 나가며 거치 — 발 앞에 거치대를 세우고 창은 거치대 창 줄로 접힌다
    const park = this.registry.get('fp_park') as ParkRequest | undefined;
    if (park) {
      this.registry.remove('fp_park');
      MultiplayerClient.setActivity('field');
      const at = { x: this.playerBody.x, y: this.playerBody.y };
      const id = this.rodHolder?.park(park, at, this.lastCastLand ?? { x: at.x, y: at.y + TR * 3 }) ?? null;
      if (id && w.snap) registerHolderSnap(id, w.snap);
      else if (w.snap?.key && this.textures.exists(w.snap.key)) this.textures.remove(w.snap.key);
      this.clearCastFlight();
      if (id) {
        this.holderRow?.update(0);
        this.holderRow?.foldFrom(w.win.rect);
        this.floatingHint('걸어 두자');
        if (!GameState.getFlag('guideSeen.holderRow')) { GameState.setFlag('guideSeen.holderRow'); this.time.delayedCall(300, () => this.holderRow?.pointOnce()); }
      }
      this.suppressClickUntil = this.time.now + 300;
      return;
    }
    // 창에서 끝남 — 감아 들이는 그림으로 채비를 회수하고, 1인칭이 남긴 말이 있으면 알린다
    MultiplayerClient.setActivity('field');
    this.castSettleAt = 0;
    this.retrieveCastToPlayer();
    const exitMsg = this.registry.get('fp_exit_msg') as string | undefined;
    if (exitMsg) { this.registry.remove('fp_exit_msg'); this.hud?.pushLog(`[낚시] ${exitMsg}`); this.floatingHint(exitMsg); }
    this.suppressClickUntil = this.time.now + 300;
  }

  private closeFpWindow(): void {
    this.fpWin?.win.destroy();
    this.fpWin = null;
  }

  /**
   * 373 — 1인칭 3D 무대: 선 자리 둘레를 지도에서 잘라 낸다(같은 자리는 언제나 같은 무대).
   * 설계 격자가 있는 지역은 지형 · 건물 · 소품 · 등대까지, 옛 지도(홈타운 등)는 지도 칸만.
   * 바라보는 쪽 = 선 자리에서 착수점.
   */
  private fp3dStageFor(landX: number, landY: number): Fp3dStage {
    const px = this.playerBody.x / TR, py = this.playerBody.y / TR;
    const facing = fp3dBearing(px, py, landX / TR, landY / TR);
    const dr = this.seamlessDef?.dataRegion ?? this.region;
    const lights = this.seamlessDef?.hasLights ? ((this.cache.json.get(`rlights_${dr}`) as RegionLight[] | undefined) ?? []) : [];
    const td = this.townDesign;
    const design = td?.terrain ? { ...td, terrain: td.terrain } : { terrain: this.mapData.terrain };
    // 398 — 필드에서 낚시꾼 줄 자리를 비켜 거둔 매어 둔 배는 3D 무대에도 세우지 않는다
    const chunks = this.chunks;
    const skipProp = chunks ? (id: string, x: number, y: number): boolean => id === 'boat' && chunks.mooredBoatBlocked(x * TR, y * TR) : undefined;
    return buildFp3dStage({ region: dr, design, lights, standX: px, standY: py, facing, skipProp });
  }

  /**
   * 캐스팅 거리 → 착수 지점 수심 (m).
   * 실측 연안정보도 수심 프로필(현재 맵의 항구 앵커 기준)을 우선 사용하고,
   * 프로필이 없으면 기존 Land-to-Sea 그라디언트(computeZoneMaxDepth)로 폴백.
   * 프로필 범위를 넘는 거리는 depthAtDistance가 거리 비례로 외삽한다.
   */
  private resolveCastDepth(castDistanceM: number, quiet = false): number {
    const profile = this.cache.json.get(`depth_${this.region}`) as RegionDepthProfile | undefined;
    if (profile && Array.isArray(profile.anchors) && profile.anchors.length > 0) {
      // 현재 맵 ID(sokcho_dongmyeonghang_1 등)로 앵커 매칭.
      // 심리스는 맵 ID가 단일이라 플레이어 위치로 앵커를 고른다 —
      // 속초 심리스 기준 북측(상단) ≈ 동명항 / 남측 ≈ 속초항 (terrain 실배치).
      const anchorKey = this.seamless
        ? (this.playerBody.y < this.worldH * 0.5 ? 'dongmyeonghang' : 'sokchohang')
        : this.mapId;
      const anchor = findDepthAnchor(profile, anchorKey);
      if (anchor) {
        const depth = depthAtDistance(anchor, castDistanceM);
        if (!quiet) this.hud?.pushLog(`[수심] ${anchor.name} 기준 실측 ${depth.toFixed(1)}m (거리 ${castDistanceM.toFixed(0)}m)`);
        return Math.max(2, Math.round(depth * 10) / 10);
      }
    }
    const distRatio = Phaser.Math.Clamp(castDistanceM / 70, 0, 1);
    return computeZoneMaxDepth(distRatio);
  }

  // ═══════════════════════════════════════════════════
  // HUD
  // ═══════════════════════════════════════════════════
  /**
   * 198차 — 화면 예약 영역(HUD 창 · 지역 명패). 이 씬 위에 그려지는 상시 단추·트레이
   * (집 안 [가구 배치] 등)는 `ui/ScreenReserve`로 이 영역을 피한다.
   */
  screenReserved(): ReservedRect[] {
    const out: ReservedRect[] = [...(this.hud?.occupiedRects() ?? [])];
    if (this.titleTxt) {
      const plateW = Math.max(120, this.titleTxt.width + 56);
      out.push({ name: 'field.title', rect: new Phaser.Geom.Rectangle(GAME_WIDTH / 2 - plateW / 2, 10, plateW, 32) });
    }
    return out;
  }

  /** 지역 타이틀 명패 — 텍스트 실측 폭 기준 (생성 시 + 로케일 전환 시) */
  private layoutTitlePlate(): void {
    if (!this.titleTxt || !this.titlePlateG) return;
    const plateW = Math.max(120, this.titleTxt.width + 56);
    this.titlePlateG.clear();
    paintTitlePlate(this.titlePlateG, GAME_WIDTH / 2 - plateW / 2, 10, plateW, 32);
  }

  private createHud(): void {
    // 지역 타이틀 — 명패 플레이트 (구 "배경 없는 글자" → HudPanelStyle 공용 문법)
    const titleTxt = this.add.text(GAME_WIDTH / 2, 26, this.node.name, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#2A1F0E', fontStyle: 'bold',   // 335차 — 황동 명판 위의 어두운 글자
    }).setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(101);
    // 337차 — 굵게: 갈무리는 15px에 굵은 판이 없어 `bold`가 먹지 않는다. 같은 글자를 1px 옆에 한 번 더 찍는다(픽셀 글꼴의 굵게 — 번지지 않는다)
    titleTxt.setShadow(1, 0, '#2A1F0E', 0, false, true);
    const plateG = this.add.graphics().setScrollFactor(0).setDepth(100);
    this.titleTxt = titleTxt; this.titlePlateG = plateG;
    this.layoutTitlePlate();
    // 로케일 전환(설정) 시 i18n 훅이 텍스트를 갈아끼워 폭이 바뀐다 — 명패를 실측 폭으로 다시 그린다 (122차 HUD 텍스트 이탈)
    this.localeHandler = () => this.layoutTitlePlate();
    this.game.events.on('locale-changed', this.localeHandler);
    this.events.once('shutdown', () => { if (this.localeHandler) this.game.events.off('locale-changed', this.localeHandler); });

    // 341차 — 우하단 「도움말」 단추는 없앴다(사용자 지시). 도움말은 F1 · 일시정지 메뉴(ESC)의 「도움말」로 연다.

    this.promptText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 96, '', worldLabelStyle(13)).setOrigin(0.5)   // 257차.setScrollFactor(0).setDepth(100).setVisible(false);
  }

  /** 237차 — 떠 있는 안내(같은 순간에 여럿 뜨면 위로 쌓는다 — 한 자리에 겹쳐 그려지던 것) */
  private liveHints: Phaser.GameObjects.Text[] = [];

  /** PIXEL_GRID 5 — 테트라포드: 마지막으로 블록 위에 섰던 자리 · 틈에서 다시 굴릴 시각 · 미끄러져 휘청이는 중 */
  private ttpSafe: { x: number; y: number } | null = null;
  private ttpNextRoll = 0;
  private ttpSlipping = false;

  /**
   * PIXEL_GRID 5 — 테트라포드 틈 위험(사용자 결정 — 블록 위만 · 틈은 위험 · 부상 + 떨어뜨림 · 갯바위 신발이 줄임 · 틈은 그림 그대로).
   * 발밑이 틈이면(구운 블록의 불투명 칸 밖) 굴려서, 미끄러지면 휘청 → 마지막 블록 자리로 · 체력 감소 · 손에 든 소모품 하나를 빠뜨린다.
   * 틈 위에 서 있기만 하면 다시 굴리지 않는다 — 움직일 때 `rerollMs`마다.
   */
  private updateTetrapodFooting(): void {
    if (this.ttpSlipping || !this.chunks) return;
    const fx = this.playerBody.x, fy = this.playerBody.y;
    const gap = this.chunks.tetrapodGapAt(fx, fy);
    if (gap === null) { this.ttpSafe = null; return; }
    if (!gap) { this.ttpSafe = { x: fx, y: fy }; this.ttpNextRoll = 0; return; }
    const body = this.playerBody.body as Phaser.Physics.Arcade.Body | undefined;
    const moving = !!body && Math.hypot(body.velocity.x, body.velocity.y) > 5;
    const now = this.time.now;
    if (this.ttpNextRoll && (!moving || now < this.ttpNextRoll)) return;
    this.ttpNextRoll = now + TUNING.tetrapod.rerollMs;
    const shoes = InventoryStore.items.find((it) => it.equipped && it.subCategory === '신발');
    const res = rollTetrapodSlip({
      wet: isTetrapodWet(this.precipKind === 'rain' || this.precipKind === 'shower', ExternalDataStore.getWaveHeightM(this.region)),
      gripShoes: !!shoes && /갯바위|스파이크|논슬립|고무|펠트/.test(shoes.name),
      roll: Math.random(), roll2: Math.random(),
    });
    if (!res.slip) return;
    this.ttpSlipping = true;
    this.playerBody.setVelocity(0, 0);
    if (res.hpLoss > 0) GameState.applyIntake(0, 0, -res.hpLoss, 0);
    this.floatingHint('미끄러졌다');
    if (res.dropHeld) {
      const id = InventoryStore.quickslots[GameState.player.activeQuickslotIndex];
      const it = id ? InventoryStore.find(id) : undefined;
      if (it && !it.equipped && (it.category === 'consumable' || it.category === 'tackle' || it.category === 'lure' || it.category === 'food') && it.qty > 0) {
        InventoryStore.removeQty(it.id, 1);
        this.time.delayedCall(260, () => this.floatingHint('손에 든 것을 틈에 빠뜨렸다'));
      }
    }
    // 휘청 — 좌우로 두 번 흔들린 뒤 마지막 블록 자리로 되돌아온다
    const back = this.ttpSafe;
    this.tweens.add({
      targets: this.playerBody, x: fx + 3, duration: 70, yoyo: true, repeat: 2,
      onComplete: () => {
        if (back && this.playerBody?.active) { this.playerBody.setPosition(back.x, back.y); this.updateSpriteAndShadow(); }
        this.ttpSlipping = false;
        this.ttpNextRoll = 0;
      },
    });
  }

  private floatingHint(msg: string): void {
    // 215차 — 실내에서는 머리 위(세상 좌표)가 방에 가려진다 → 방 안 알림 줄
    if (this.interior) { this.interior.flash(msg); return; }
    // 237차 — 아직 떠 있는 안내가 있으면 그중 가장 높은 것의 위로(2px 띄움)
    this.liveHints = this.liveHints.filter((h) => h.active);
    // 300 D — 같은 글이 아직 떠 있으면 다시 띄우지 않는다([F]를 연타하면 같은 줄이 탑처럼 쌓였다 — 원문은 i18n이 바꾸므로 data로 비교)
    if (this.liveHints.some((h) => h.getData('src') === msg)) return;
    const y = Math.min(this.playerHintY, ...this.liveHints.map((h) => h.y - h.height - 2));
    // 247차 — 필드 글자는 배경 상자 없이 검은 글자 · 흰 테(사용자 지시 · `ui/WorldLabel`)
    const t = this.add.text(this.playerBody.x, y, msg, worldLabelStyle(12)).setOrigin(0.5, 1).setDepth(63).setData('src', msg);
    this.liveHints.push(t);
    this.tweens.add({ targets: t, y: t.y - 22, alpha: 0, duration: 1200, onComplete: () => t.destroy() });
  }

  // ═══════════════════════════════════════════════════
  // 업데이트 루프
  // ═══════════════════════════════════════════════════
  // ═══════════════════════════════════════════════════
  // 대기·조명·날씨 — 낮/밤 명암 + 건물 조명/네온 + 방파제 가로등 + 비/안개/눈
  // ═══════════════════════════════════════════════════
  private setupAtmosphere(): void {
    const hour = kstHour();
    const isNight = hour >= 20 || hour < 5;
    const isDusk = (hour >= 17 && hour < 20) || (hour >= 5 && hour < 7);
    const weather = ExternalDataStore.getWeatherKind(this.region);

    // 방파제 가로등 — 낮에도 기둥은 보이고, 밤에만 점등
    this.placeStreetlamps(isNight);

    // 시간대 명암 오버레이 (화면 고정 — HUD(depth 100+) 아래, 조명 글로우(42)보다 아래)
    if (isNight) {
      this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x061024, 0.45)
        .setScrollFactor(0).setDepth(40);
    } else if (isDusk) {
      this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x2a1630, 0.24)
        .setScrollFactor(0).setDepth(40);
    }

    // 건물 조명 + 네온사인 (밤 점등, 황혼은 약하게)
    if (isNight || isDusk) this.lightBuildings(isNight);

    // 날씨 명암 · 파티클 (234차 — 머무는 동안 날씨가 바뀌면 이것만 다시 그린다)
    this.applyWeatherFx(weather);
  }

  /** 234차 — 지금 그려 둔 날씨 연출의 종류 · 그 오브젝트(다시 그릴 때 지운다) */
  private fxWeather: string | null = null;
  private weatherFxObjs: Phaser.GameObjects.GameObject[] = [];

  /**
   * 날씨 명암 + 파티클을 그린다(있던 것은 지우고). 종류·강도별 —
   * 비 2레이어+물파문 / 소나기 강우 / 진눈깨비 = 비+눈+우박 / 눈 / 안개.
   */
  private applyWeatherFx(weather: string): void {
    for (const o of this.weatherFxObjs) o.destroy();
    this.weatherFxObjs = [];
    for (const d of this.rainDrops) d.obj.destroy();
    for (const f of this.snowFlakes) f.obj.destroy();
    for (const h of this.hailStones) h.obj.destroy();
    for (const b of this.fogBlobs) b.obj.destroy();
    this.rainDrops = []; this.snowFlakes = []; this.hailStones = []; this.fogBlobs = [];
    this.precipKind = 'none';
    this.fxWeather = weather;

    // 날씨 추가 명암 (흐림/강수 시 전체 톤 다운)
    const weatherDim: Partial<Record<string, [number, number]>> = {
      cloudy: [0x66788a, 0.12],
      rain: [0x0a1420, 0.20],
      shower: [0x0a1420, 0.25],
      sleet: [0x0a1420, 0.20],
      snow: [0x8a96a8, 0.10],
    };
    const dim = weatherDim[weather];
    if (dim) {
      this.weatherFxObjs.push(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, dim[0], dim[1])
        .setScrollFactor(0).setDepth(40));
    }
    if (weather === 'rain') { this.spawnRain(70); this.precipKind = 'rain'; }
    else if (weather === 'shower') { this.spawnRain(150); this.precipKind = 'shower'; }
    else if (weather === 'sleet') {
      this.spawnRain(55); this.spawnSnow(40); this.spawnHail(14);
      this.precipKind = 'sleet';
    } else if (weather === 'snow') this.spawnSnow(70);
    else if (weather === 'fog') this.spawnFog();
  }

  /** 방파제 길(양쪽이 바다인 통로)을 따라 가로등 배치 */
  private placeStreetlamps(lit: boolean): void {
    this.ensureLampTexture();
    for (let r = 1; r < this.rows - 1; r++) {
      for (let c = 1; c < this.cols - 1; c++) {
        if (this.blocked[r][c] || this.terrain[r][c] === 'water') continue;
        const wN = this.terrainAt(c, r - 1) === 'water', wS = this.terrainAt(c, r + 1) === 'water';
        const wE = this.terrainAt(c + 1, r) === 'water', wW = this.terrainAt(c - 1, r) === 'water';
        if (this.seamless) {
          // 심리스(5m/타일) — 방파제가 2타일+ 폭이라 "양옆 바다" 규칙이 성립하지 않는다.
          // 114차: 단면 분류가 있으면 **상판 가장자리**(피복/사석과 맞닿은 상판)에, 피복 위는 금지.
          //   분류 없는 안벽(0)은 종전대로 부두(b) 물가 가장자리. 8타일 간격.
          const k = this.chunks?.breakwaterClassAt(c, r) ?? 0;
          if (k === 2 || k === 3) continue;
          if (k === 1) {
            const armor = (cc: number, rr: number): boolean => { const kk = this.chunks?.breakwaterClassAt(cc, rr) ?? 0; return kk === 2 || kk === 3; };
            if (!(armor(c, r - 1) || armor(c, r + 1) || armor(c - 1, r) || armor(c + 1, r))) continue;
          } else if (this.terrain[r][c] !== 'pier' || !(wN || wS || wE || wW)) continue;
          if ((c + r) % 8 !== 0) continue;
        } else {
          // 방파제 길: 진행 방향 양옆이 바다
          if (!((wN && wS) || (wE && wW))) continue;
          if ((c + r) % 6 !== 0) continue;   // 6타일 간격
        }
        const x = c * TR + TR / 2, y = r * TR + TR / 2;
        this.add.image(x, y + 6, 'lamp_post').setOrigin(0.5, 1).setDepth(14 + y * Y_SORT.k);
        if (lit) {
          // 전구는 가로등 기둥(14+y·0.001)에 붙는 요소 — 플레이어 아래 (가림 방지)
          const bulb = this.addDisc(x, y - 15, 4.5, 0xfff2b0, 0.9, 16 + y * Y_SORT.k, true);
          const pool = this.addDisc(x, y + 4, 27, 0xffd980, 0.13, 42, true).setScale(1, 26 / 54);
          this.nightLights.push(bulb, pool);
          // 은은한 명멸
          this.tweens.add({
            targets: bulb, alpha: 0.55,
            duration: 1500 + ((c * 31 + r * 17) % 800), yoyo: true, repeat: -1,
          });
        }
      }
    }
  }

  /** 가로등 기둥 텍스처 (1회 베이킹) */
  private ensureLampTexture(): void {
    if (this.textures.exists('lamp_post')) return;
    const g = this.add.graphics();
    g.fillStyle(0x2a3138, 1);
    g.fillRect(4, 24, 8, 2);      // 받침
    g.fillRect(7, 6, 2, 18);      // 기둥
    g.fillRect(3, 3, 10, 3);      // 램프 헤드
    g.fillStyle(0xfff2b0, 1);
    g.fillRect(6, 6, 4, 2);       // 전구
    g.generateTexture('lamp_post', 16, 26);
    g.destroy();
  }

  /**
   * 밤 건물 조명 — 창문 불빛 + 주변광 + 종류별 네온사인 (명멸).
   * 파사드 부착 요소(창문/네온)는 건물 표면의 일부이므로 **플레이어(20+y·0.001)보다
   * 아래**(16+y·0.001)에 그린다 — 캐릭터가 건물 앞에 서면 캐릭터가 불빛을 가린다.
   * (기존 depth 42는 ADD 광이 캐릭터 위로 씻겨 "건물 뒤에 있는 것처럼" 보이던 원인.)
   * 부드러운 주변광 글로우만 명암 오버레이(40) 위(42)에 남겨 어둠을 뚫는 연출 유지.
   */
  private lightBuildings(strong: boolean): void {
    // 문 앞 불빛만 — 오브젝트(상점·NPC)보다 위 깊이(y-sort +0.003)라 뒤에 가려지지 않는다.
    // 261차 — 레거시 맵의 창문 불빛 · 네온사인(구 `bld_` 도트 건물의 창 위치에 맞춘 것)은 뺐다 — 건물은 전부 벡터 건물이라 창이 그 그림에 있다.
    for (const b of this.buildings) {
      this.nightLights.push(
        this.addDisc(b.x, b.y + 6, 26, 0xffd980, strong ? 0.12 : 0.06, 20 + b.y * Y_SORT.k + 0.003, true),
        this.addDisc(b.x, b.y - 6, 2, 0xfff2b0, strong ? 0.85 : 0.5, 20 + b.y * Y_SORT.k + 0.003, true),
      );
    }
    this.cullNightLights(true);
  }

  /**
   * 385 — 밤 불빛 · 눈 · 비 · 우박은 도형(Arc) 대신 미리 구운 원판 그림 한 장(`fx_disc_<r>`)을 색 · 알파로 바꿔 쓴다.
   *   도형은 한 개마다 그리기 호출이 끊겨(밤 속초 917개 → 호출 239번) 프레임이 무거웠다. 그림은 같은 그림끼리 묶여 그려진다.
   */
  private addDisc(x: number, y: number, r: number, color: number, alpha: number, depth: number, add = false): Phaser.GameObjects.Image {
    const R = Math.max(1, Math.round(r * 2) / 2), key = `fx_disc_${R}`;
    if (!this.textures.exists(key)) {
      const sz = Math.ceil(R * 2), g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1); g.fillCircle(sz / 2, sz / 2, R);
      g.generateTexture(key, sz, sz); g.destroy();
    }
    const img = this.add.image(x, y, key).setTint(color).setAlpha(alpha).setDepth(depth);
    if (add) img.setBlendMode(Phaser.BlendModes.ADD);
    return img;
  }

  /** 385 — 지역 전체에 깔린 밤 불빛 중 화면 둘레(여유 160px)의 것만 그린다(화면 밖 수천 개가 그리기 목록을 돌았다) */
  private nightLights: Phaser.GameObjects.Image[] = [];
  private nightCullAt = 0;
  private cullNightLights(force = false): void {
    if (!this.nightLights.length) return;
    const now = this.time.now;
    if (!force && now - this.nightCullAt < 250) return;
    this.nightCullAt = now;
    const v = this.cameras.main.worldView, m = 160;
    const x0 = v.x - m, y0 = v.y - m, x1 = v.right + m, y1 = v.bottom + m;
    for (const o of this.nightLights) {
      if (!o.active) continue;
      o.setVisible(o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1);
    }
  }

  /** 빗줄기 파티클 풀 (화면 고정 — 바람 사선) */
  /** 빗줄기 파티클 풀 — 근경(굵고 빠름)/원경(가늘고 느림) 2레이어, 강도 = count */
  private spawnRain(count: number): void {
    for (let i = 0; i < count; i++) {
      const near = i % 3 !== 0;   // 2/3 근경 + 1/3 원경 (깊이감)
      const obj = this.addDisc(Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, 1, 0xbfd8ee, near ? 0.6 : 0.32, near ? 46 : 45)
        .setDisplaySize(near ? 2 : 1.1, near ? 13 : 8).setScrollFactor(0).setAngle(8);
      this.rainDrops.push({ obj, speed: near ? 640 + Math.random() * 240 : 380 + Math.random() * 140 });
    }
  }

  /** 우박 파티클 풀 — 빠른 낙하 + 지면 튐 스파크 (진눈깨비에 혼재) */
  private spawnHail(count: number): void {
    for (let i = 0; i < count; i++) {
      const obj = this.addDisc(Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, 2.2 + Math.random() * 1.2, 0xe8f2fa, 0.95, 46).setScrollFactor(0);
      this.hailStones.push({ obj, speed: 760 + Math.random() * 220, drift: 30 + Math.random() * 40 });
    }
  }

  /** 눈송이 파티클 풀 */
  private spawnSnow(count: number): void {
    for (let i = 0; i < count; i++) {
      const obj = this.addDisc(Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, 1.5 + Math.random() * 1.2, 0xf0f6fc, 0.85, 46).setScrollFactor(0);
      this.snowFlakes.push({ obj, speed: 55 + Math.random() * 50, sway: Math.random() * Math.PI * 2 });
    }
  }

  /** 픽셀 구름 텍스처 2종 (겹친 원 클러스터 — 4px 스텝 배치로 도트 느낌) */
  private ensureCloudTextures(): void {
    for (let v = 0; v < 2; v++) {
      const key = `fx_cloud_${v}`;
      if (this.textures.exists(key)) continue;
      const W = 260, H = 104;
      const g = this.add.graphics();
      // 결정적 배치 (v 시드) — 아래 어두운 톤 → 위 밝은 톤 겹침
      const h = (i: number): number => {
        let n = (Math.imul(i + 1, 374761393) ^ Math.imul(v + 7, 668265263)) >>> 0;
        n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
      };
      g.fillStyle(0xaebcc6, 0.9);
      for (let i = 0; i < 9; i++) {
        const cx = 36 + Math.floor(h(i) * (W - 72) / 4) * 4;
        const cy = 46 + Math.floor(h(i + 20) * 40 / 4) * 4;
        g.fillCircle(cx, cy, 22 + Math.floor(h(i + 40) * 16));
      }
      g.fillStyle(0xcdd9e2, 0.95);
      for (let i = 0; i < 7; i++) {
        const cx = 48 + Math.floor(h(i + 60) * (W - 96) / 4) * 4;
        const cy = 34 + Math.floor(h(i + 80) * 30 / 4) * 4;
        g.fillCircle(cx, cy, 18 + Math.floor(h(i + 90) * 12));
      }
      g.fillStyle(0xe4edf3, 0.9);
      for (let i = 0; i < 5; i++) {
        const cx = 64 + Math.floor(h(i + 110) * (W - 128) / 4) * 4;
        const cy = 26 + Math.floor(h(i + 130) * 22 / 4) * 4;
        g.fillCircle(cx, cy, 12 + Math.floor(h(i + 140) * 9));
      }
      g.generateTexture(key, W, H);
      g.destroy();
    }
  }

  /** 안개 — 전체 헤이즈 + 드리프트하는 픽셀 구름 (구 단순 타원 블롭 폐기 — 101차) */
  private spawnFog(): void {
    this.ensureCloudTextures();
    this.weatherFxObjs.push(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0xc8d4dc, 0.12)
      .setScrollFactor(0).setDepth(45));
    for (let i = 0; i < 6; i++) {
      const obj = this.add.image(
        Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, `fx_cloud_${i % 2}`,
      ).setScrollFactor(0).setDepth(45)
        .setAlpha(0.16 + Math.random() * 0.1)
        .setScale(0.9 + Math.random() * 1.1)
        .setFlipX(Math.random() < 0.5);
      this.fogBlobs.push({ obj, speed: 6 + Math.random() * 11 });
    }
  }

  /** 날씨 파티클 이동 (매 프레임 — 일시정지와 무관하게 대기는 흐른다) */
  private updateWeatherFx(deltaMs: number): void {
    const dt = deltaMs / 1000;
    for (const d of this.rainDrops) {
      d.obj.y += d.speed * dt;
      d.obj.x += 62 * dt;
      if (d.obj.y > GAME_HEIGHT + 12) {
        d.obj.y = -12;
        d.obj.x = Math.random() * GAME_WIDTH;
      }
      if (d.obj.x > GAME_WIDTH + 8) d.obj.x = -8;
    }
    for (const s of this.snowFlakes) {
      s.obj.y += s.speed * dt;
      s.obj.x += Math.sin(this.time.now / 700 + s.sway) * 20 * dt;
      if (s.obj.y > GAME_HEIGHT + 6) {
        s.obj.y = -6;
        s.obj.x = Math.random() * GAME_WIDTH;
      }
    }
    for (const f of this.fogBlobs) {
      f.obj.x += f.speed * dt;
      if (f.obj.x - f.obj.displayWidth / 2 > GAME_WIDTH) f.obj.x = -f.obj.displayWidth / 2;
    }
    // 우박 — 빠른 낙하, 지면 부근에서 튐 스파크 후 상단 재투입
    for (const hs of this.hailStones) {
      hs.obj.y += hs.speed * dt;
      hs.obj.x += hs.drift * dt;
      if (hs.obj.y > GAME_HEIGHT - 10) {
        const spark = this.add.circle(hs.obj.x, hs.obj.y, 2, 0xffffff, 0.9)
          .setScrollFactor(0).setDepth(46);
        this.tweens.add({
          targets: spark, y: hs.obj.y - 9, alpha: 0, scale: 0.4, duration: 240,
          onComplete: () => spark.destroy(),
        });
        hs.obj.y = -8;
        hs.obj.x = Math.random() * GAME_WIDTH;
      }
      if (hs.obj.x > GAME_WIDTH + 8) hs.obj.x = -8;
    }
    // 지면 물파문 — 비 오는 동안 화면 곳곳에 확산 링 (소나기일수록 잦음)
    if (this.precipKind !== 'none') {
      this.rainSplashAcc += deltaMs;
      const interval = this.precipKind === 'shower' ? 70 : 150;
      while (this.rainSplashAcc >= interval) {
        this.rainSplashAcc -= interval;
        const ripple = this.add.circle(Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, 2, 0x000000, 0)
          .setStrokeStyle(1.2, 0xd8ecf8, 0.55).setScrollFactor(0).setDepth(45);
        this.tweens.add({
          targets: ripple, scale: 3.2, alpha: 0, duration: 460,
          onComplete: () => ripple.destroy(),
        });
      }
    }
  }

  /**
   * 261차 — 지금 자리에 맞는 배경 음악. 가게 창 · 실내 가게 = 시장, 홈타운 = 텃밭, 그 밖은 필드(낮 / 밤은 `Music`이 가른다).
   * 1초 틱 · 하위 씬에서 돌아올 때 · 가게를 열고 닫을 때 부른다 — 같은 곡이면 아무것도 하지 않는다.
   */
  private syncMusic(): void {
    let place: MusicPlace;
    if (this.shopPanel) place = 'market';
    else if (this.interior && this.interiorAt?.kind) place = 'market';   // 인물의 집(kind null) · 보건소는 필드 곡 그대로
    else place = this.region === 'hometown' ? 'farm' : 'field';
    void playMusic(place);
  }

  update(_time: number, delta: number): void {
    LedgerStore.playTick(delta);   // 211차 — 하루 기록 놀던 시간
    GameState.noteAwake(delta);   // 213차 — 잠 가부(깨어 논 시간)
    // 211차 — 배경음: 물가에 서면 파도가 커지고, 비가 오면 빗소리(1초마다 목표만 갱신)
    //   253차 — 날씨 환경음: 비 굵기 · 바람(센 바람은 파도도 키운다) · 천둥을 기상 실데이터로(`WeatherSound`)
    this.ambienceT -= delta;
    if (this.ambienceT <= 0) {
      this.ambienceT = 1000;
      const w = weatherSoundLevels(this.region);
      const sea = this.region === 'hometown' ? 0.2 : this.nearWater ? 0.85 : 0.4;
      setAmbience(this.interior
        ? { sea: 0.08, ...w, indoor: true }   // 215차 — 실내: 문 너머로 먼 소리만(253차 — 벽 너머 먹먹하게)
        : { sea: Math.min(1, sea * (1 + 0.3 * w.wind)), ...w });
      this.syncMusic();   // 261차 — 자리(가게 · 실내 가게 · 홈타운 텃밭 · 낮 / 밤 필드)에 맞는 곡
      this.settleConsignments();   // 213차 — 맡겨 둔 위판(회차가 열렸으면 정산)
      if (this.rodDangle) { const cw = this.carryWind(); this.rodDangle.setWind(this.interior ? 0 : cw.ms, cw.fromDeg); }   // 369 — 매단 채비가 실측 바람에 흔들린다
    }
    // init → create 사이 또는 shutdown 직전의 stale update 차단.
    if (this.bootFailed || !this.playerBody?.active) return;
    this.drawFieldDragHud();   // 371(6) 휠 드랙 칸 게이지
    this.profFeed?.tick(Date.now());   // 399 숙련도 알림(쌓인 것 · 묶인 행동 몫)
    this.affinityHearts?.tick(Date.now());   // 399(2) 이름표 옆 하트
    this.stepFpWindow(Math.min(0.1, delta / 1000));   // 375 기다림 창
    this.drawFieldChum(Math.min(0.1, delta / 1000));   // 405 밑밥(탑다운)
    this.craftTickT -= delta;
    if (this.craftTickT <= 0) { this.craftTickT = 250; this.pumpCrafting(); }
    pumpTitleBanners(this);   // 203차 — 숨은 업적 달성 배너
    pumpTideFlow(this);       // 204차 — 패시브 「물때 감각」: 물때가 바뀌면 지역 채널 알림
    pumpMillReady(this, { hold: this.cinematicActive });   // 285차 — 방앗간 「다 됐다」(채널 · 시계 알람 · 문 위 느낌표)
    this.updateStoryProximity(delta);
    this.deliveryDrops?.update(delta / 1000, this.uiBlocked || this.isTransitioning || this.cinematicActive);
    this.updateFieldNpcs(delta);
    this.updateTownTalk(delta);
    this.nuisance?.update(delta);
    if (this.boats) { const cam = this.cameras.main; this.boats.update(delta, cam.midPoint.x, cam.midPoint.y); }
    if (this.traffic) {
      const cam = this.cameras.main;
      const pl = this.playerBody ? { x: this.playerBody.x / TR, y: this.playerBody.y / TR } : null;
      this.traffic.update(delta, cam.midPoint.x, cam.midPoint.y, pl);
      // 캐릭터가 차량에 부딪힘 — 진행 방향 뒤로 넉백 + HP −20% (차량은 잠시 정지 — 277차 20초)
      if (pl) {
        const hit = this.traffic.playerInteract(pl.x, pl.y);
        const now = this.time.now;
        if (hit && now > this.hitCooldownUntil) {
          this.hitCooldownUntil = now + 1500;
          const vx = this.playerBody.body ? (this.playerBody.body as Phaser.Physics.Arcade.Body).velocity.x : 0;
          const vy = this.playerBody.body ? (this.playerBody.body as Phaser.Physics.Arcade.Body).velocity.y : 0;
          const vl = Math.hypot(vx, vy);
          const kx = vl > 10 ? -vx / vl : hit.dx, ky = vl > 10 ? -vy / vl : hit.dy;
          this.knockVx = kx * 280; this.knockVy = ky * 280;
          this.knockUntil = now + 260;
          const st = GameState.player.stamina;
          GameState.updatePlayer({ stamina: Math.max(0, st - 20) });
          shakeScreen(this, 180, 0.006);
          this.hud?.pushLog('[사고] 차량과 부딪혔습니다 — HP -20% · 차량 정지');
        }
      }
    }
    this.hud?.updatePlayerMarker(this.playerBody.x, this.playerBody.y);
    this.updateQuestGuide(delta);
    this.cullNightLights();   // 385 화면 둘레 불빛만
    this.updateWeatherFx(delta);
    // 심리스 청크 스트리밍 — 상주 갱신 + 프레임당 1청크 베이킹
    // (UI 열림/전환 중에도 대기 베이킹은 계속 소화한다 — 시각 공백 방지)
    this.chunks?.update(this.playerBody.x, this.playerBody.y);
    this.stepPropAnims(this.time.now);
    // 보일링/스쿨링 필드 이벤트 (피딩 활성도 기반 발생/이동/소멸)
    this.fieldEvents?.update(delta, this.fieldFeeding);
    // 캐스팅 비행은 UI 상태와 무관하게 진행 (착수까지 물리 유지)
    if (this.castSwing) this.stepCastSwing(delta);   // 362 휘두름 — 놓는 순간 채비가 대 끝을 떠난다
    if (this.castProj) this.stepCastFlight(delta);
    else if (this.castSim?.phase === 'swing' && !this.castSwing) this.castSim.stepSwing(this.castStyle.thetaFollow, Math.min(0.05, delta / 1000));   // 371(4) 놓지 않은 채비가 대 끝을 감아 돈다
    else if (this.castSim?.phase === 'landed' && !this.castReel) this.castSim.stepFlight(this.castStyle.thetaFollow, Math.min(0.05, delta / 1000) * TUNING.castAssist.lineSettleX);   // 371(4) 줄이 채비보다 늦게 내려앉는다 · 371(5) 자리 잡는 시계 1.4배
    if (this.castReel) this.stepCastReel(delta);   // 371 끌려오는 회수
    this.drawCastAfter();   // 371(5) 휘두르는 동안 세 고리 · 날아가는 동안 예상 자리
    this.precomputeCast();   // 371(5) 물가에 서 있는 동안 미리 센다
    // 371(5) 「첫 캐스팅」을 끝낸 뒤 한 번 — 배운 것만 알린다(고르는 곳은 장비창이 처음 열릴 때 가리킨다 · R15)
    if (GameState.castSpeedLearned && !GameState.getFlag('cast_speed_told') && !this.uiBlocked && !this.castBusy) {
      GameState.setFlag('cast_speed_told');
      this.floatingHint('던지기 빠르기를 배웠다');
    }
    // 146차 — 멀티 동기화는 **팝업이 열려 있어도** 돈다. 거래창·인벤 열고 있는 동안 남이 얼어붙거나
    //   확정된 거래가 영영 적용되지 않던 결함(실측). 밀어내기만 uiBlocked를 스스로 본다.
    this.syncPeers(delta);
    this.applyPeerPush(delta);
    this.updateOccluders(delta);
    for (const line of MultiplayerClient.drainChat()) this.hud?.pushLog(`${line.name}: ${line.text}`);
    this.coach?.update(this.coachStage() ?? this.bikeCoachStage(delta), this.coachBlocked());
    // 215차 — 건물 실내: 필드 몸은 문 앞에 세워 두고 방 안에서만 움직인다(장면이 시작되면 바로 밖으로)
    if (this.interior) {
      this.playerBody.setVelocity(0, 0);
      if (this.cinematicActive) { this.leaveInterior(true); return; }
      this.interior.update(delta, this.cursors, this.isTransitioning || this.uiBlocked);
      if (!this.interior.seated) GameState.mealAtTable = false;   // 식탁 보너스는 앉아 있는 동안만
      if (!this.isTransitioning && !this.uiBlocked) this.tickVitals(delta);
      return;
    }
    if (this.isTransitioning || this.uiBlocked) { this.playerBody.setVelocity(0, 0); this.farmField?.idle(); return; }
    if (this.placing) {
      // 설치 모드 — 이동은 허용, 프리뷰는 커서 추적 (클릭=설치 / 우클릭·ESC=취소)
      this.updatePlacementPreview();
    }
    if (this.stoveField?.placing) {
      const pw = this.pointerWorld(this.input.activePointer);
      this.stoveField.updatePreview(pw.x, pw.y);
    }
    this.handleMovement();
    this.updateRodCarry();   // 369 — 대를 들고 뛰다 생기는 사고
    this.stepOverpass();
    this.updateWading(delta);
    this.tickVitals(delta);
    this.updateSpriteAndShadow();
    this.updateTetrapodFooting();
    this.updateBuildingProximity();
    this.updateObjectProximity();
    this.stray?.update(delta);   // 365차 — 우편함 옆 길고양이
    this.rescuePup?.update(delta, this.playerBody.x, this.playerBody.y, TR);   // 366차
    if (this.walkDog) {   // 368차 — 산책
      const pm = Math.hypot(this.playerBody.x - this.walkPrev.x, this.playerBody.y - this.walkPrev.y) > 0.3;
      this.walkPrev = { x: this.playerBody.x, y: this.playerBody.y, moving: pm };
      this.walkDog.update(delta);
    }
    if (this.passDogs && this.ambientNpcs && !this.cinematicActive) {
      const mp = this.cameras.main.midPoint;
      this.passDogs.update(delta, this.ambientNpcs.walkerPositions(), mp.x, mp.y);
    }
    this.maybeSeeStray();
    this.updateWaterProximity();
    this.farmField?.update(delta);   // 247차 — 텃밭 칸 겨누기 · 칸 정보 · 물 붓기
    this.forage?.update(delta);
    this.flora?.update(delta);   // 356차 — 들꽃
    this.shoreStones?.update();
    this.tickLiveWells(delta);   // 410
    this.trapField?.update(delta);
    this.stoveField?.update(delta);
    this.rodHolder?.update(delta);
    this.holderRow?.update(Math.min(0.1, delta / 1000));   // 375(2) 거치대 창 줄
    this.updateCharge();
    this.checkEdgeTransition();
  }

  // ── 프롤로그 말풍선 코치 (191차) ─────────────────────

  /**
   * 짚을 자리 없는 안내의 자리 — 화면 왼편, 상태 창 아래 (꼬리 없음).
   * 오른편은 「지금 할 일」 창 아래로 아이템 알림 카드가 30초씩 쌓여 겹친다(191차 실측).
   */
  /** 219차 — `focus` = 이 단계에서 허용하는 세상 행동(없으면 [] — 가이드 밖 행동은 말풍선이 흔들리며 막힌다) */
  private coachDock(key: string, text: string, focus: string[] = []): CoachStage {
    return { key, text, anchor: () => new Phaser.Geom.Rectangle(-2, this.coachDockTop(0), 0, 0), side: 'right', dockY: (h) => this.coachDockTop(h), focus };
  }

  /**
   * 274차 — 안내 말풍선(왼쪽 · x 16~316) 위 끝 = HUD 왼쪽 기둥(상태 창 · 물때 칩 · 제작 칩 · 상태이상 띠) 아래 + 18px.
   * 구: 위 끝 236 고정 — 상태 창 크기 · 위치와 상관없이 그 자리라 물때 칩(아래 끝 232)에 붙거나 겹쳤다(사용자 캡처).
   * 지역 채널 위에서 멈추되(아래 8px), 자리가 모자라면 기둥과의 틈을 4px까지 줄인다. `h` = 글을 다 찍었을 때의 말풍선 높이.
   */
  private coachDockTop(h: number): number {
    const COL_X0 = 16, COL_X1 = 16 + 300, GAP = 18;
    let bottom = 0;
    for (const r of this.hud?.statusColumnRects() ?? []) {
      if (r.right < COL_X0 || r.x > COL_X1 || r.y > GAME_HEIGHT / 2) continue;   // 말풍선 열과 안 겹치거나 화면 아래쪽에 옮겨 둔 것
      bottom = Math.max(bottom, r.bottom);
    }
    if (bottom <= 0) return 236;
    let top = bottom + GAP;
    const chat = this.hud?.chatRect();
    if (chat && h > 0 && chat.right > COL_X0 && chat.x < COL_X1 && chat.y > bottom && top + h > chat.y - 8) {
      top = Math.max(bottom + 4, chat.y - 8 - h);
    }
    return Math.round(top);
  }

  /** 385 — 지금 할 일 목표의 화면 사각형(화면 안일 때만) — 코치가 손 · 점선으로 짚는다 */
  private questTargetScreenRect(): Phaser.Geom.Rectangle | null {
    const t = this.questTargetPos;
    if (!t) return null;
    const cam = this.cameras.main, v = cam.worldView;
    if (t.x < v.x + 20 || t.x > v.right - 20 || t.y < v.y + 40 || t.y > v.bottom - 20) return null;
    const sx = (t.x - v.x) * cam.zoom, sy = (t.y - v.y) * cam.zoom;
    return new Phaser.Geom.Rectangle(sx - 22, sy - 44, 44, 52);
  }

  /** 직판장이 열려 있을 때의 자리 — 왼쪽 상점 창과 오른쪽 가방 사이 (191차 실측 500~812px) */
  private coachShopDock(key: string, text: string): CoachStage {
    return { key, text, anchor: () => new Phaser.Geom.Rectangle(488, 430, 0, 0), side: 'right', dockY: 430, focus: [] };
  }

  /** 지금 단계의 말풍선 — 집 밖 단계(우물 → 상태 창 → 지도 → 막차 → 직판장 구매·판매) */
  private coachStage(): CoachStage | null {
    if (!inPrologue() || !prologueStepDone('leave')) return null;
    const home = this.region === 'hometown';
    if (!prologueStepDone('well')) return home ? this.coachDock('well', '[F]로 물 마시기', ['obj:well', 'obj:door']) : null;
    if (!prologueStepDone('status')) return this.coachDock('status', '[S] 상태 창 열기');
    if (!prologueStepDone('map')) return this.coachDock('map', '[M] 지도 열기');
    if (!prologueStepDone('arrive')) {
      return home ? this.coachDock('arrive', '[F]로 버스 타기\n속초 고르기', ['obj:bus', 'obj:door']) : null;
    }
    // 197차 — 속초에 다녀와 집(홈타운)에 돌아오면 「속초에 왔다」 말풍선이 다시 떴다(QA). 집에서는 갈 곳만 짚는다
    if (home && (!prologueStepDone('buy') || !prologueStepDone('sell'))) {
      return this.coachDock('back_to_sokcho', '[F]로 버스 타기\n속초 고르기', ['obj:bus', 'obj:door']);
    }
    if (!prologueStepDone('buy')) {
      const left = PROLOGUE_BUY_KINDS.filter((k) => !GameState.getFlag(`prologue.buy.${k}`));
      const names = left.map((k) => PROLOGUE_BUY_LABEL[k]).join(', ');   // 353 R15 — 가운뎃점 나열 대신 쉼표
      // 236차 — 첫 채비는 원투. 무거운 봉돌을 샀으면 아버지 대가 견디는 무게를 먼저 일러 준다
      if (this.shopPanel && left.includes('sinker') && GameState.getFlag('prologue.heavySinker')) {
        return this.coachShopDock(`buy_heavy_${left.join('_')}`, `${PROLOGUE_SINKER_HO}호(${PROLOGUE_SINKER_G}g) 봉돌 고르기\n남은 것: ${names}`);
      }
      if (this.shopPanel) return this.coachShopDock(`buy_${left.join('_')}`, `원투 채비 사기\n남은 것: ${names}`);
      // 215차 — 직판장 안: 계산대로
      if (this.interior) return this.coachDock('buy_in', `[F]로 계산대 보기\n남은 것: ${names}`);
      // 385 — 살 것 목록은 「지금 할 일」 칸이 맡는다(R15 — 글로 늘어놓지 않는다). 직판장 문을 짚고 그 칸과 점선으로 잇는다
      return { ...this.coachDock('buy', '[F]로 직판장 들어가기', ['shop:market', 'quest', 'npc']),
        target: () => this.questTargetScreenRect(), linkTo: () => this.hud?.trackerBounds() ?? null };
    }
    if (!prologueStepDone('sell')) {
      if (this.shopPanel) return this.coachShopDock('sell_tab', '누르기');
      if (this.interior) return this.coachDock('sell_in', '[F]로 오징어 팔기');
      return { ...this.coachDock('sell', '[F]로 직판장 들어가기', ['shop:market', 'quest', 'npc']),
        target: () => this.questTargetScreenRect(), linkTo: () => this.hud?.trackerBounds() ?? null };
    }
    return null;
  }

  /** 코치가 끼면 안 되는 순간 — 전환·일시정지·연출·대화·창(직판장만 예외) */
  private coachBlocked(): boolean {
    if (this.isTransitioning || this.isPaused || this.collapsing || this.cinematicActive || this.hud?.isComposing || this.interactPanel) return true;
    // 직판장은 가방과 함께 열린다 — 그 둘만 떠 있으면 사이에 말풍선을 둔다
    const shopOnly = !!this.shopPanel && this.popupStack.every((e) => e.panel === this.shopPanel || e.panel === this.invPanel);
    return this.popupStack.length > 0 && !shopOnly;
  }

  /**
   * 생존 지표 드레인 (125차 — SPEC §4). **활동 시간만** 진행하므로
   * `update()`의 일시정지·모달 가드(`uiBlocked`/`isTransitioning`) 뒤에서만 호출한다.
   */
  /** 238차 — 텃밭 알림용 마지막 굴림 시각 */
  private lastFarmSyncMs = 0;

  private tickVitals(delta: number): void {
    const body = this.playerBody.body as Phaser.Physics.Arcade.Body | undefined;
    const moving = !!body && Math.hypot(body.velocity.x, body.velocity.y) > 4;
    const activity: VitalsActivity = this.forage?.isHolding ? 'forage'
      : moving ? (GameState.isMounted ? 'bike' : this.running ? 'run' : 'walk')
      : 'idle';
    const feelsLikeC = ExternalDataStore.getRegionMarineWeather(this.region)?.airTempC;
    const r = GameState.tickVitals(delta, activity, { feelsLikeC });
    // 126차 P4 — 사망이 기절보다 우선(HP 0이면 피로도와 무관하게 사망)
    if (r.dead) { this.beginCollapse('death'); return; }
    if (r.fainted) { this.beginCollapse('faint'); return; }
    if (r.starving && this.time.now > this.starveWarnAt) {
      this.starveWarnAt = this.time.now + 30_000;
      this.hud?.pushLog('[경고] 허기·수분이 바닥났습니다 — 체력이 줄고 있습니다');
    }
    for (const id of r.added) {
      this.hud?.pushLog(`[상태] ${getStatusEffect(id)?.nameKo ?? id} 증상이 나타났습니다`);
    }
    for (const name of GameState.takeWornOutNotices()) {
      this.hud?.pushLog(`[알림] ${name} — 다 닳았습니다`);   // 359(2) 따뜻함 · 방수가 절반 — 옷가게에서 수선
    }
    // 130차 (e) — 레벨업·면허 취득으로 열린 시너지를 여기서 한 번만 알린다
    //   (스킬 패널 밖에서 열리는 경로가 있어서 큐를 씬이 비운다)
    for (const d of GameState.takeRecentHiddenUnlocks()) {
      this.hud?.pushLog(`[시너지] ${d.nameKo} 해금 — ${d.descKo}`);
    }
    // 237차 — 레벨이 올라 새 작물 단계가 열렸다(15 · 25 · 40)
    for (const tier of GameState.takeRecentFarmTiers()) {
      const m = farmTierNoticeKo(tier, GameState.hasLicense('organic_farming'));
      this.hud?.pushLog(m);
      this.floatingHint(m.replace(/^\[텃밭\]\s*/, ''));
    }
    // 238차 — 텃밭 할 일 · 병 · 쓰러짐 · 서리 알림(20초마다 굴려서 새로 생긴 것만). 첫 줄만 떠오르고 나머지는 로그로
    const nowMs = Date.now();
    if (nowMs - this.lastFarmSyncMs > 20_000) {
      this.lastFarmSyncMs = nowMs;
      FarmStore.advanceAll(nowMs);
      const lines = FarmStore.takeNotices(3);
      lines.forEach((m, i) => { this.hud?.pushLog(m); if (i === 0) this.floatingHint(m.replace(/^\[텃밭\]\s*/, '').replace(/\s*\([^)]*\)$/, '')); });
    }
    // 140차 — 숙련도 레벨업(캐스팅·손질·제작 … 행위로 오른 것)도 같은 자리에서 알린다
    for (const g of GameState.takeRecentProfUps()) {
      this.hud?.pushLog(`[숙련] ${getSkillById(g.skillId)?.nameKo ?? g.skillId} 숙련도 Lv.${g.level} — 효과 ×${profScale(g.level).toFixed(2)}`);
    }
    for (const id of r.removed) {
      this.hud?.pushLog(`[상태] ${getStatusEffect(id)?.nameKo ?? id} 증상이 가라앉았습니다`);
    }
  }

  /**
   * 기절·사망 연출 시작 (126차 P4 — SPEC §6).
   * 연출 중에는 이동·상호작용을 전부 막고(`collapsing`), 팝업 버튼으로만 빠져나온다.
   * ⚠ 부활은 **저장하지 않는다** — 저장은 집 침대에서만(§SavePolicy)이라는 규칙을 건드리지 않는다.
   */
  private beginCollapse(kind: CollapseKind): void {
    // 375 기다림 창 중에 쓰러지면 채비부터 거둔다(숨은 1인칭이 혼자 돌지 않게)
    if (this.fpWin && !this.fpWin.expanded) (this.scene.get('FirstPersonFishingScene') as FirstPersonFishingScene | null)?.windowRetrieve();
    if (this.collapsing) return;
    if (this.interior) this.leaveInterior(true);   // 215차 — 쓰러지는 연출은 필드에서(실내 겹층에 가려진다)
    this.collapsing = true;
    if (kind === 'faint') { GameState.addStatus('faint'); TitleStore.bump('faint'); }   // 204차 — 「몸 갈아 넣는 조사」
    this.playerBody.setVelocity(0, 0);
    this.hud?.pushLog(kind === 'death' ? '[치명] 의식을 잃고 쓰러졌습니다' : '[경고] 피로도가 한계에 도달해 쓰러졌습니다');

    const detail = kind === 'death'
      ? `체력이 바닥났습니다. 집에서 눈을 뜨면 소지금 일부(${Math.round(TUNING.collapse.deathCoinLossRate * 100)}%)를 잃고 탈진 상태로 시작합니다. 가방 속 물건과 창고·냉장고 보관분은 그대로입니다.`
      : '잠시 정신을 잃었습니다. 일어나도 피로가 완전히 풀리지는 않습니다 — 침대에서 자야 회복됩니다.';

    this.collapseCleanup = playCollapse(this, kind, {
      sprite: this.playerSprite,
      detail,
      onConfirm: () => {
        this.collapseCleanup = undefined;
        this.collapsing = false;
        if (kind === 'faint') {
          GameState.reviveFromFaint();
          this.hud?.pushLog('[상태] 정신을 차렸습니다 — 탈진 상태입니다');
        } else {
          const { coinLost } = GameState.reviveFromDeath();
          this.hud?.pushLog(`[상태] 집에서 눈을 떴습니다 — 소지금 ${coinLost.toLocaleString()}원을 잃었습니다`);
          this.goHomeAfterDeath();
        }
      },
    });
  }

  /**
   * 229차 — 파산 엔딩(사용자 지정). 단속 벌금을 낼 돈이 없다 → 혼잣말 → 암전 → 「파산했다. 처음부터?」 →
   * 같은 슬롯에서 새 게임(캐릭터 만들기부터).
   * 231차 — **연출보다 먼저 세이브를 지운다**(사용자 지시 「되돌릴 수 없게」). 저장은 침대에서만 되므로
   *   지우지 않으면 탭을 닫고 마지막 침대 저장으로 돌아갈 수 있었다. 지운 뒤로는 새 게임 전까지 저장이 막힌다.
   */
  private beginBankruptcy(fineWon: number): void {
    if (this.collapsing) return;
    const erasedSlot = GameState.declareBankruptcy();
    // 231차 — 멀티: 이 캐릭터는 세계에서 사라진다. 자리·이름·통발을 서버에서 걷고(재시도 포함)
    //   거래는 서버가 취소/정리한다. 연출 동안 남에게 「필드에 서 있는 사람」으로 보이지 않게 바로 끊는다.
    if (MultiplayerClient.isConnected) MultiplayerClient.retire();
    if (this.interior) this.leaveInterior(true);
    this.collapsing = true;
    this.playerBody.setVelocity(0, 0);
    this.hud?.pushLog(`[파산] 벌금 ${fineWon.toLocaleString()}원 — 그만한 돈이 없다`);
    // 닫을 수 있는 창은 다 닫는다(파산 위에 인벤이 떠 있으면 안 된다)
    for (const e of [...this.popupStack]) e.close();
    const black = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 1)
      .setScrollFactor(0).setDepth(935).setAlpha(0).setInteractive();
    this.tweens.add({ targets: black, alpha: 0.55, duration: 900, ease: 'Quad.easeIn' });
    const paras = [
      '그만한 돈이 없다.',
      '감당할 수 없는 불행에 심장이 빨리 뛰고, 눈앞이 깜깜하다.',
    ];
    const restartSlot = erasedSlot ?? 1;
    const askRestart = (): void => {
      this.openPopup((close) => new ConfirmDialog(
        this,
        '파산했다.\n낚싯대도, 배도, 이 바다에 남을 이유도 없다.\n지난 기록은 모두 사라졌다. 처음부터 다시 시작할까?',
        () => {
          close();
          GameState.startNewGameInSlot(restartSlot);
          this.collapsing = false;
          this.scene.start('CharacterCreateScene');
        },
        () => {
          close();
          this.collapsing = false;
          this.scene.start('MainMenuScene');
        },
        { yes: '처음부터 다시 시작', no: '타이틀로' },
      ));
    };
    this.time.delayedCall(950, () => {
      this.openPopup((close) => new MonologuePanel(this, paras, () => {
        close();
        // 암전 — 완전히 검게 덮고 나서 묻는다
        this.tweens.add({ targets: black, alpha: 1, duration: 1300, ease: 'Quad.easeIn', onComplete: askRestart });
      }, '혼잣말'));
    });
  }

  /**
   * 305차 — 남의 홈타운에서 내 홈타운으로(주인이 나감 · 접속 끊김 · 허락 없음). 장면을 내 집으로 다시 연다 —
   * 가방 · 진행은 각자 세이브라 잃는 것이 없다. 안내 글은 새 장면 첫 화면에 뜬다.
   */
  private returnToOwnHometown(reasonKo: string): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    GameState.resetHometownStay();
    this.registry.set('stayNotice', reasonKo);
    this.scene.restart({ region: 'hometown' } as RegionFieldInit);
  }

  /** 305차 — 남의 홈타운에서 막힌 행동이면 안내하고 true(호출한 쪽이 멈춘다). 내 집 · 다른 지역은 늘 false */
  private hometownBlocked(action: HometownAction): boolean {
    if (this.region !== 'hometown' || GameState.canInHometown(action)) return false;
    playSfx('deny');
    this.floatingHint(hometownBlockReasonKo(action));
    return true;
  }

  /** 사망 부활 — 홈타운 집 앞으로 이동(장면 재시작). 요금은 받지 않는다 */
  private goHomeAfterDeath(): void {
    this.collapseCleanup?.();
    this.collapseCleanup = undefined;
    if (this.region === 'hometown') { this.scene.restart({ region: 'hometown' }); return; }
    this.scene.start('RegionFieldScene', { region: 'hometown' });
  }

  /**
   * 261차 — 레거시(비심리스) 맵 벡터 건물 단위. '#' 성분을 심리스와 같은 함수(`planBuildingUnits`)로 계획하되 타일 20px ·
   * 1칸 묶음도 그린다(`minGroup` 1) · 계단은 0.5칸만 편다. 합성 발자국(`synthBuildings` — 부산 가게 · 홈타운 보건소)은 윤곽 폴리곤으로,
   * 나머지 묶음은 홈타운 = 주택(집) · 부산 작은 덩어리(≤ 4칸) = 주택. 홈타운 집의 문은 집 문 오브젝트 x에 맞춘다.
   */
  private planLegacyBuildings(): void {
    const { comps, compOf } = labelBuildingComps(this.mapData.terrain, this.cols, this.rows);
    this.legacyCover = new Uint8Array(this.cols * this.rows);
    let seed = 2166136261;
    for (let i = 0; i < this.mapId.length; i++) seed = Math.imul(seed ^ this.mapId.charCodeAt(i), 16777619);
    this.legacyUnits = planBuildingUnits({
      terrainRows: this.mapData.terrain, cols: this.cols, rows: this.rows, tr: TR, seed: seed >>> 0,
      comps, compOf, buildings: this.synthBuildings, minGroup: 1, tileEps: 0.5,
      groupKind: (g) => this.region === 'hometown'
        ? { kind: 'house', levels: 2, name: '집' }
        : (g.tiles <= 4 ? { kind: 'house', levels: 1 + ((g.c0 + g.r0) % 2) } : undefined),
    }, this.legacyCover);
    if (this.region === 'hometown') {
      for (const o of HOMETOWN_OBJECTS) {
        if (o.type !== 'door') continue;
        const x = o.tx * TR + TR / 2, y = o.ty * TR + TR / 2;
        const u = this.legacyUnits.find((v) => pointInPoly(x, y, v.poly));
        if (u) u.doors = [x];
      }
      // 386 — 집 · 보건소는 그 '#' 발자국에 딱 맞춰 구운 그림으로 선다(충돌 · 가림 판정은 단위 그대로)
      for (const o of HOMETOWN_OBJECTS) {
        const key = o.type === 'door' ? 'home_house' : o.type === 'clinic' ? 'home_clinic' : null;
        if (!key || !PRERENDER_BUILDINGS[key]) continue;
        const x = o.tx * TR + TR / 2, y = o.ty * TR + TR / 2;
        const u = this.legacyUnits.find((v) => pointInPoly(x, y, v.poly));
        if (u) this.legacyBakedKey.set(u.id, key);
      }
    }
  }

  /**
   * 266차 — 컨텍스트 복구 뒤 GPU에만 있던 그림(RenderTexture)을 다시 굽는다.
   * 사용자 리포트 「브라우저에 창 두 개 띄워 놓고 다른 거 보다가 다시 게임 창 켜면 검정 화면」 — 브라우저가 뒤에 있던 창의 WebGL
   * 컨텍스트를 끊었다 돌려주면 Phaser는 텍스처 · 셰이더를 되살리지만 RenderTexture(청크 지면 · 지붕 · 건물 아틀라스)는 비어 있다.
   */
  private rebakeAfterContextRestore(): void {
    if (this.bootFailed) return;
    if (this.chunks) this.chunks.rebakeResident();
    else this.renderLegacyBuildings();
    console.warn(`[PixelAngler] WebGL 복구 — ${this.chunks ? '청크 · 지붕 아틀라스' : '레거시 건물 아틀라스'} 다시 굽기`);
  }

  /** 261차 — 레거시 건물 단위 그림(심리스 `buildChunkRoofs`와 같은 아틀라스 방식) — 깊이 = 바닥선 · 뒤로 들어가면 반투명 */
  private renderLegacyBuildings(): void {
    for (const img of this.legacyBuildingImgs) img.destroy();
    this.legacyBuildingImgs = [];
    for (const a of this.legacyAtlases) a.destroy();   // 266차 — 다시 굽을 때 옛 아틀라스를 버린다
    this.legacyAtlases = [];
    if (this.legacyUnits.length === 0) return;
    // 386 — 구운 그림이 있는 단위(홈타운 집 · 보건소) — 기준점 = 발자국 남서쪽 모서리 땅
    const drawn: BuildingUnit[] = [];
    for (const u of this.legacyUnits) {
      const key = this.legacyBakedKey.get(u.id), art = key ? PRERENDER_BUILDINGS[key] : undefined;
      if (!key || !art || !this.textures.exists(`bld_${key}`)) { drawn.push(u); continue; }
      const x0 = Math.min(...u.poly.map((p) => p[0]));
      const img = this.add.image(x0 - art.ax, u.bottomY - art.ay, `bld_${key}`).setOrigin(0, 0).setDepth(20 + u.bottomY * Y_SORT.k);
      img.setData('bottomY', u.bottomY);
      this.legacyBuildingImgs.push(img);
    }
    this.occludersByChunk.set('legacy', this.legacyBuildingImgs);
    if (drawn.length === 0) return;
    const MAX_W = Math.max(1024, ...drawn.map((u) => u.x1 - u.x0));
    const sheets = packUnits(drawn, MAX_W, 4096);
    for (const sheet of sheets) {
      const atlas = this.make.renderTexture({ x: 0, y: 0, width: sheet.w, height: Math.max(16, sheet.h) }, false);
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      for (const { u, x, y } of sheet.items) drawBuildingUnit(g, u, x - u.x0, y - u.y0);
      atlas.draw(g, 0, 0);
      g.destroy();
      for (const { u, x, y } of sheet.items) {
        const fname = `b_${u.id}`;
        atlas.texture.add(fname, 0, x, y, u.x1 - u.x0, u.y1 - u.y0);
        const img = this.add.image(u.x0, u.y0, atlas.texture, fname).setOrigin(0, 0).setDepth(20 + u.bottomY * Y_SORT.k);
        img.setData('bottomY', u.bottomY);
        this.legacyBuildingImgs.push(img);
      }
      this.legacyAtlases.push(atlas);
    }
    this.events.once('shutdown', () => { for (const a of this.legacyAtlases) a.destroy(); this.legacyAtlases = []; });
    this.occludersByChunk.set('legacy', this.legacyBuildingImgs);
  }

  /** 261차 — 점이 건물 그림(발자국 · 벽 높이만큼 올라간 지붕)에 가리는가 — 심리스는 청크, 레거시는 단위 목록 */
  private coveredByBuildingArt(x: number, y: number): boolean {
    if (this.chunks) return this.chunks.coveredByBuilding(x, y);
    for (const u of this.legacyUnits) {
      if (x < u.x0 || x > u.x1 || y < u.y0 || y > u.y1) continue;
      if (pointInPoly(x, y, u.poly) || pointInPoly(x, y + u.wallH, u.poly)) return true;
    }
    return false;
  }

  /** 건물 입구 근접 감지 → [F] 거래 힌트 */
  private updateBuildingProximity(): void {
    const px = this.playerBody.x, py = this.playerBody.y;
    let nearest: { x: number; y: number; kind: BuildingKind; branch: MarketBranch } | null = null;
    let bestDist = 52;
    for (const b of this.buildings) {
      const d = Math.hypot(b.x - px, b.y - py);
      if (d < bestDist) { bestDist = d; nearest = b; }
    }
    this.nearBuilding = nearest;
  }

  // ═══════════════════════════════════════════════════
  // 홈타운(집) — 오브젝트 인스턴스 렌더/충돌/상호작용 + 칸 단위 설치 모드
  // (HOMETOWN_HOME_SPEC 2026-07-28 — 초기 배치 − removed + moved + placed)
  // ═══════════════════════════════════════════════════

  /** 유효 오브젝트 산출 + 충돌 타일 반영 (buildCollision 전에 호출) */
  private computeHomeObjects(): void {
    // 306차 — 남의 집 구경 중이면 집주인이 보낸 집 모습(아직 안 왔으면 처음 배치 그대로) — 내 세이브의 마당이 아니다
    const state = GameState.visitingHometown && this.mapId === HOMETOWN_MAP_GRAPH.entryMapId
      ? (GameState.visitView?.world ?? createEmptyWorldObjectState())
      : GameState.getWorldObjects(this.mapId);
    this.homeObjects = effectiveObjects(HOMETOWN_OBJECTS, state);
    this.applyObjectBlocking();
  }

  /** collides 오브젝트의 footprint 타일을 blocked에 반영 */
  private applyObjectBlocking(): void {
    for (const o of this.homeObjects) {
      if (!o.collides) continue;
      const fw = o.fw ?? 1, fh = o.fh ?? 1;
      for (let dr = 0; dr < fh; dr++) {
        for (let dc = 0; dc < fw; dc++) {
          const c = o.tx + dc, r = o.ty + dr;
          if (c >= 0 && c < this.cols && r >= 0 && r < this.rows) this.blocked[r][c] = true;
        }
      }
    }
  }

  /** 오브젝트 스프라이트 전체 렌더 (파라메트릭 텍스처 — 타입별 1회 베이킹) */
  private renderHomeObjects(): void {
    this.homeObjSprites.forEach((objs) => objs.forEach((s) => s.destroy()));
    this.homeObjSprites.clear();
    this.liveTanks?.clear();
    this.liveTanks = new LiveTankField({
      scene: this, tr: TR, depthAt: (y) => 14 + y * Y_SORT.k,
      // 남의 집 구경 중이면 집주인이 보낸 고기(보기만)
      fishOf: (id) => (GameState.visitingHometown ? GameState.visitView?.tanks?.[id] ?? [] : LiveTankStore.view()[id] ?? []),
      lit: () => (GameState.visitingHometown ? !GameState.visitView?.tanksDark : LiveTankStore.powered),
      openOf: (id) => (GameState.visitingHometown ? !!GameState.visitView?.tanksOpen?.includes(id) : !!LiveTankStore.tank(id).open),
    });
    this.homeSway = [];
    this.homeTrees = [];
    this.clearFarmOverlays();
    for (const o of this.homeObjects) this.renderHomeObject(o);
    this.renderHomeDecor();
  }

  /**
   * 387 — 마당 풀밭에 들풀을 흩는다. 길 · 건물 · 물 칸과 맞닿지 않은 풀밭 칸, 오브젝트 발자국에서 한 칸 떨어진 곳, 도로 둘레 밖.
   * 오브젝트를 놓거나 치우면 다시 흩는다(같은 씨앗 — 그 둘레만 달라진다).
   */
  private renderHomeDecor(): void {
    for (const d of this.homeDecor) d.destroy();
    this.homeDecor = [];
    if (this.mapId !== HOMETOWN_MAP_GRAPH.entryMapId) return;
    const taken = new Set<number>();
    for (const o of this.homeObjects) {
      const fw = o.fw ?? 1, fh = o.fh ?? 1;
      for (let r = o.ty - 1; r <= o.ty + fh; r++) for (let c = o.tx - 1; c <= o.tx + fw; c++) taken.add(r * this.cols + c);
    }
    const grassFree = (c: number, r: number): boolean => {
      if (c < 1 || r < 1 || c >= this.cols - 1 || r >= this.rows - 1 || taken.has(r * this.cols + c)) return false;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (this.terrain[r + dr]?.[c + dc] !== 'grass') return false;
      return true;
    };
    const { imgs, sway } = placeHomeYardDecor({ scene: this, tr: TR, cols: this.cols, rows: this.rows, grassFree });
    this.homeDecor = imgs;
    this.homeSway.push(...sway);
  }

  // ── 235차 — 텃밭 칸 그림 · 247차 칸마다 그리고 손에 든 것으로 일하는 필드 시스템(`FarmFieldSystem`) ──
  private farmField?: FarmFieldSystem;

  private clearFarmOverlays(): void {
    this.farmField?.clearAll();
  }

  /** 모든 텃밭 칸 그림을 다시 맞춘다(advance = 자람부터 따라잡기 · 바뀐 칸만 다시 그린다) */
  private refreshFarmOverlays(advance = false): void {
    if (advance) FarmStore.advanceAll();
    this.farmField?.refreshAll();
  }

  private renderFarmOverlay(o: MapObject): void {
    this.farmField?.renderPlot(o);
  }

  /**
   * 247차 — 구세이브의 4×3 타일 텃밭(한 칸 = 1타일)을 8×6 타일(한 칸 = 2×2 타일)로 넓힌다
   * (사용자 「한 칸이 캐릭터 머리보다 작다 — 2×2를 한 칸으로」). 옛 자리를 품는 원점들 가운데 놓을 수 있는 첫 자리로 옮긴다
   * — 칸 상태(심은 것)는 칸 번호로 그대로 따라간다. 자리가 없으면 그대로 두고 1배로 그린다(`FarmFieldSystem.cellPx`).
   */
  private upgradeFarmPlots(): void {
    const placed = GameState.getWorldObjects(this.mapId).placed;
    const rule = PLACEMENT_DEFS.farm_plot.rule;
    const W = rule.footprint.w, H = rule.footprint.h;
    let grown = 0, kept = 0;
    for (const o of placed) {
      const fw = o.fw ?? 4, fh = o.fh ?? 3;
      if (o.type !== 'farmPlot' || (fw >= W && fh >= H)) continue;
      const world = this.placementWorld();
      const others = { ...world, objects: world.objects.filter((x) => x.instanceId !== o.instanceId) };
      let at: { tx: number; ty: number } | null = null;
      for (let dy = 0; dy <= H - fh && !at; dy++) {
        for (let dx = 0; dx <= W - fw && !at; dx++) {
          if (canPlaceAt(o.tx - dx, o.ty - dy, rule, others).ok) at = { tx: o.tx - dx, ty: o.ty - dy };
        }
      }
      if (!at) { kept++; continue; }
      o.tx = at.tx; o.ty = at.ty; o.fw = W; o.fh = H;
      grown++;
      this.computeHomeObjects();
    }
    if (grown) {
      GameState.markDirty();
      this.time.delayedCall(800, () => this.hud?.pushLog(`[텃밭] 텃밭 ${grown}구획의 칸을 넓혔다 — 이제 한 칸이 2×2다`));
    }
    if (kept) this.time.delayedCall(900, () => this.hud?.pushLog(`[텃밭] 텃밭 ${kept}구획은 둘레에 자리가 없어 예전 크기 그대로다 — 걷고 넓은 풀밭에 다시 내면 넓어진다`));
  }

  /** 247차 — 텃밭 필드 시스템(홈타운) — 칸 그림 · 겨누기 · 손에 든 것 · 연출 */
  private initFarmField(): void {
    this.rentPlot = undefined;
    if (this.region !== 'hometown') { this.initRentPlotField(); return; }
    const field = new FarmFieldSystem({
      scene: this, tr: TR,
      plots: () => this.homeObjects.filter((o) => o.type === 'farmPlot'),
      feet: () => ({ x: this.playerBody.x, y: this.playerBody.y + this.PLAYER_FOOT_OFFSET }),
      facing: () => this.playerFacing,
      pointer: () => {
        const p = this.input.activePointer;
        if (!p || p.x < 0 || p.y < 0) return null;
        return this.pointerWorld(p);
      },
      floatingHint: (m) => this.floatingHint(m),
      pushLog: (m) => this.hud?.pushLog(m),
      openPanel: (o, cell) => this.openFarm(o, cell),
      openPopup: (build) => { this.openPopup(build); },
      inventoryChanged: () => this.events.emit('inventory-changed'),
      // 305차 — 남의 집 텃밭에는 손이 닿지 않는다(창 · 칸 일 전부)
      blocked: () => this.uiBlocked || this.isPaused || this.isTransitioning || !!this.interior || !!this.placing
        || (this.region === 'hometown' && !GameState.canInHometown('farm')),
      // 306차 — 남의 집 구경 중이면 집주인이 보낸 텃밭(보기만 — 내 세이브에 쓰지 않는다)
      store: () => (GameState.visitingHometown ? (this.visitFarmStore ??= createFarmViewStore({})) : FarmStore),
      // 402 — [F] 선택 창이 떠 있는 동안 칸 카드를 그대로 둔다
      choiceOpen: () => !!this.interactPanel,
      // 402 — 칸이 나무 갓 아래인 몫(그늘 — 볕 작물이 더디다)
      shadeOf: (x, y, w, h) => this.crownShadeOf(new Phaser.Geom.Rectangle(x, y, w, h)),
    });
    this.farmField = field;
    this.events.once('shutdown', () => { field.destroy(); if (this.farmField === field) this.farmField = undefined; });
  }

  // ── 403차 — 지역 빌린 밭을 필드에(종묘사 옆 빈 땅 · 2×2 · 칸 40px) ──
  /**
   * 빌린 밭 그림 자리 — undefined = 아직 안 셈 · null = 이 고장에 놓을 자리가 없다(창만).
   * 내 밭만 그린다(사용자 「각자 자기 밭만 보이도록」) — 함께 쓰는 세상 물건(`MultiplayerClient` 설치물)에 넣지 않는다.
   */
  private rentPlot?: { obj: MapObject; layout: FarmPlotLayout; base?: Phaser.GameObjects.Image } | null;
  /** 빌린 밭 한 칸(px) — 마당 텃밭 칸과 같은 그림(`FarmCellArt` 40) */
  private static readonly RENT_CELL = 40;

  /** 403차 — 그 고장 종묘사 문 둘레 빈 땅을 고른다(core `pickRegionalPlotSpot`) */
  private computeRentPlot(): { obj: MapObject; layout: FarmPlotLayout } | null {
    const offer = regionalPlotOffer(this.region);
    if (!offer || !this.seamlessDef) return null;
    const shop = this.buildings.find((b) => b.kind === 'nursery' && b.branch.name === offer.nurseryKo);
    if (!shop) return null;
    const door = { tx: Math.floor(shop.x / TR), ty: Math.floor(shop.y / TR) };
    const doorTiles = new Set(this.poiDoors.map((d) => `${Math.floor(d.x / TR)},${Math.floor(d.y / TR)}`));
    const size = Math.ceil((2 * RegionFieldScene.RENT_CELL + 8) / TR);   // 밭 80px + 나무틀
    // 두 번 고른다 — ① 풀밭 · 맨땅 · 흙에 둘레 한 칸까지 소품이 없는 곳 ② 없으면(시가지 종묘사 — 부산 · 태안 · 제주) 포장 마당까지 · 그 칸에만 소품이 없으면
    const pass = (field: Set<RegionTerrain>, propRad: number): { tx: number; ty: number } | null => pickRegionalPlotSpot(door,
      (c, r) => field.has(this.terrainAt(c, r) as RegionTerrain) && this.isWalkable(c, r) && !doorTiles.has(`${c},${r}`) && !this.chunks?.propNear(c, r, propRad),
      (c, r) => this.terrainAt(c, r) !== 'water' && this.isWalkable(c, r),
      { size, maxR: 12, margin: 1, doorClear: 2 },
      (c, r) => this.terrainAt(c, r) === 'grass');
    const spot = pass(new Set<RegionTerrain>(['grass', 'land', 'dirt', 'farm']), 1)
      ?? pass(new Set<RegionTerrain>(['grass', 'land', 'dirt', 'farm', 'paved']), 0);
    if (!spot) return null;
    const S = RegionFieldScene.RENT_CELL;
    // 2px 격자에 맞춘다(바닥 입자와 위상)
    const x = Math.round((spot.tx * TR + (size * TR - 2 * S) / 2) / 2) * 2;
    const y = Math.round((spot.ty * TR + (size * TR - 2 * S) / 2) / 2) * 2;
    const obj: MapObject = { instanceId: regionalPlotId(this.region), type: 'farmPlot', tx: spot.tx, ty: spot.ty, fw: size, fh: size, collides: false, movable: false, removable: false };
    return { obj, layout: { x, y, cols: 2, rows: 2, cell: S } };
  }

  /** 403차 — 지금 그릴 빌린 밭(계약이 있을 때만) — 바탕 그림을 붙이고 떼는 일도 여기서 */
  private rentPlotNow(): { obj: MapObject; layout: FarmPlotLayout } | null {
    if (this.rentPlot === undefined) this.rentPlot = this.computeRentPlot();
    const rp = this.rentPlot;
    if (!rp) return null;
    const rented = RegionalPlotStore.has(this.region);
    if (rented && !rp.base) {
      const L = rp.layout, key = 'farm_plot_base_rent';
      bakeTexture(this, key, () => drawPlotBase(L.cols * L.cell, L.rows * L.cell));
      rp.base = this.add.image(L.x, L.y, key).setOrigin(0, 0).setDepth(6);
    } else if (!rented && rp.base) {
      rp.base.destroy(); rp.base = undefined;
      this.farmField?.dropPlot(rp.obj.instanceId);
    }
    return rented ? rp : null;
  }

  /** 403차 — 지역 빌린 밭 칸 시스템(마당 텃밭과 같은 `FarmFieldSystem` — 손에 든 것으로 일 · 칸 카드 · 그림 징후) */
  private initRentPlotField(): void {
    if (!regionalPlotOffer(this.region) || !this.seamlessDef) return;
    const field = new FarmFieldSystem({
      scene: this, tr: TR,
      plots: () => { const rp = this.rentPlotNow(); return rp ? [rp.obj] : []; },
      layoutOf: (o) => (this.rentPlot && o === this.rentPlot.obj ? this.rentPlot.layout : null),
      feet: () => ({ x: this.playerBody.x, y: this.playerBody.y + this.PLAYER_FOOT_OFFSET }),
      facing: () => this.playerFacing,
      pointer: () => {
        const p = this.input.activePointer;
        if (!p || p.x < 0 || p.y < 0) return null;
        return this.pointerWorld(p);
      },
      floatingHint: (m) => this.floatingHint(m),
      pushLog: (m) => this.hud?.pushLog(m),
      openPanel: () => this.openRegionalPlot(),
      openPopup: (build) => { this.openPopup(build); },
      inventoryChanged: () => this.events.emit('inventory-changed'),
      blocked: () => this.uiBlocked || this.isPaused || this.isTransitioning || !!this.interior || !!this.placing,
      choiceOpen: () => !!this.interactPanel,
    });
    this.farmField = field;
    this.events.once('shutdown', () => { field.destroy(); if (this.farmField === field) this.farmField = undefined; this.rentPlot = undefined; });
  }

  /** 235차 — 텃밭 창 */
  private openFarm(o: MapObject, cell?: number): void {
    if (this.hometownBlocked('farm')) return;   // 305차 — 남의 집 텃밭
    this.openPopup((close) => new FarmPanel(this, GAME_WIDTH / 2 - 390, 60, {
      plotId: o.instanceId, cell,
      onClose: close,
      onChanged: () => { this.events.emit('inventory-changed'); this.renderFarmOverlay(o); },
      log: (line) => this.hud?.pushLog(line),
      confirm: (msg, yes, labels) => {
        this.openPopup((c2) => new ConfirmDialog(this, msg, () => { c2(); yes(); }, c2, labels));
      },
      openPopup: (build) => { this.openPopup(build); },   // 238차 — 작업 장면
    }), () => this.renderFarmOverlay(o));
  }

  /**
   * 300차 — 종묘사 안 탁자 [F]: 그 고장 밭 한 구획을 빌리거나(확인 창 · 첫 주 선납), 이미 빌렸으면 밀린 사용료를 내고 텃밭 창을 연다.
   * 필드에 밭을 그리지 않는다(1단계 — 창 관리형). 구획 id는 `rent:<고장>`.
   */
  private openRegionalPlot(): void {
    const offer = regionalPlotOffer(this.region);
    if (!offer) { this.floatingHint('여기서는 빌릴 밭이 없다'); return; }
    const open = (): void => {
      const r = RegionalPlotStore.settle(this.region);
      if (r.paidWon > 0) this.hud?.pushLog(`[텃밭] ${offer.nurseryKo} 사용료 ${r.paidWon.toLocaleString()}원을 냈다`);
      this.openPopup((close) => new FarmPanel(this, GAME_WIDTH / 2 - 390, 60, {
        plotId: regionalPlotId(this.region),
        onClose: close,
        onChanged: () => { this.events.emit('inventory-changed'); },
        log: (line) => this.hud?.pushLog(line),
        confirm: (msg, yes, labels) => {
          this.openPopup((c2) => new ConfirmDialog(this, msg, () => { c2(); yes(); }, c2, labels));
        },
        openPopup: (build) => { this.openPopup(build); },
      }));
    };
    if (RegionalPlotStore.has(this.region)) { open(); return; }
    const fee = offer.weeklyFeeWon.toLocaleString();
    this.openPopup((close) => new ConfirmDialog(
      this,
      `${offer.nurseryKo} 뒤 밭 한 구획(${offer.cells}칸)을 빌립니다.\n사용료는 주 ${fee}원 — 첫 주 ${fee}원을 지금 냅니다.\n물은 종묘사가 줍니다.`,
      () => {
        close();
        const r = RegionalPlotStore.rent(this.region);
        if (!r.ok) { this.floatingHint(r.message ?? '빌릴 수 없다'); return; }
        this.hud?.pushLog(`[텃밭] ${offer.nurseryKo} 밭을 빌렸다 — 첫 주 ${fee}원`);
        open();
      },
      close,
      { yes: '빌리기', no: '그만두기' },
    ));
  }

  /**
   * 386 — 마당 소품의 3D로 구운 그림 id(나무는 자리마다 종류 · 각도). 없으면 null → 옛 코드 그림.
   * 바닷가 쪽(서쪽 열) 나무는 해송, 안쪽은 넓은잎 나무를 섞는다.
   */
  private homeObjPrerender(o: MapObject): { id: string; h: number } | null {
    let hsh = 2166136261;
    for (let i = 0; i < o.instanceId.length; i++) hsh = Math.imul(hsh ^ o.instanceId.charCodeAt(i), 16777619);
    const h = ((hsh >>> 0) % 997) / 997;
    switch (o.type) {
      case 'tree': {
        const ids = o.tx < 20 ? HOME_TREES_SHORE : HOME_TREES_INLAND;
        return { id: ids[Math.floor(h * 7919) % ids.length]!, h };
      }
      case 'rock': return { id: 'boulder', h };
      case 'tidalRock': return { id: 'searock', h };
      case 'well': return { id: 'well', h: 0 };
      case 'pier': return { id: 'deck', h: 0 };
      case 'mailbox': return { id: 'mailbox', h: 0 };
      case 'busStop': return { id: 'busstop', h: 0 };
      default: return null;
    }
  }

  private renderHomeObject(o: MapObject): void {
    // 261차 — 집 문 · 보건소는 건물 단위가 그린다(386 — 구운 그림 `bld_home_*`). 상호작용은 그대로
    if (o.type === 'door' || o.type === 'clinic') { this.homeObjSprites.set(o.instanceId, []); return; }
    if (o.type === 'aquarium_live' && this.liveTanks) { this.homeObjSprites.set(o.instanceId, this.liveTanks.build(o)); return; }   // 412
    const fw = o.fw ?? 1, fh = o.fh ?? 1;
    const cx = o.tx * TR + (fw * TR) / 2;
    const bottomY = o.ty * TR + fh * TR;
    const ground = o.type === 'pier' || o.type === 'farmPlot' || o.type === 'tidalRock';
    const pr = this.homeObjPrerender(o);
    const pick = pr ? prerenderPick(this, pr.id, pr.h) : null;
    let img: Phaser.GameObjects.Image;
    let labelY = bottomY + 2;
    if (pr && pick) {
      // 386 — 구운 그림 기준점(줄기 밑동 · 바닥 가운데) = 발자국 가운데 땅
      const ay = o.ty * TR + (fh * TR) / 2;
      img = this.add.image(cx, ay, pick.tex).setOrigin(pick.art.ax / pick.art.w, pick.art.ay / pick.art.h)
        .setDepth(ground ? 6 : 20 + ay * Y_SORT.k);
      if (o.type === 'tree') {
        img.setData('artUp', pick.art.up).setData('artHalfW', pick.art.halfW);
        this.homeTrees.push(img);
        const frames = propSwayTextures(this, pr.id, pick.tex);
        if (frames) this.homeSway.push({ img, frames, phase: pr.h, cur: 2 });
      }
      labelY = ay + 8;
    } else {
      this.ensureObjTexture(o.type, o);
      img = this.add.image(cx, bottomY, this.objTexKey(o.type, o))
        .setOrigin(0.5, 1)
        .setDepth(ground ? 6 : 14 + bottomY * Y_SORT.k);
    }
    const objs: Phaser.GameObjects.GameObject[] = [img];
    const labelDepth = 20 + labelY * Y_SORT.k + 0.0005;
    if (o.type === 'busStop') {
      const lbl = this.add.text(cx, labelY, '출조 버스', worldLabelStyle(10)).setOrigin(0.5, 0).setDepth(labelDepth);
      objs.push(lbl);
    }
    if (o.type === 'mailbox') {
      // 296차 — 이름표 + 깃발(편지가 있으면 올라간다 — `refreshMailMark`가 600ms마다 맞춘다) · 386 깃발은 구운 우편함 동쪽 옆
      const lbl = this.add.text(cx, labelY, '우편함', worldLabelStyle(10)).setOrigin(0.5, 0).setDepth(labelDepth);
      objs.push(lbl);
      this.ensureMailFlagTexture();
      const flag = (pick ? this.add.image(cx + 8, img.y - 17, 'hobj_mailbox_flag') : this.add.image(cx + 6, bottomY - 26, 'hobj_mailbox_flag'))
        .setOrigin(0, 1).setDepth(img.depth + 0.0001).setVisible(this.mailFlagUp());
      this.mailFlag = flag; objs.push(flag);
    }
    this.homeObjSprites.set(o.instanceId, objs);
    if (o.type === 'farmPlot') this.renderFarmOverlay(o);   // 235차 — 칸마다 자라는 것
  }

  /** 296차 — 우편함 깃발(빨강 · 올라간 모양) · 386 1px 도트(구운 우편함과 같은 입자 — 깃대 · 깃발 · 밝은 윗줄 · 짙은 테) */
  private ensureMailFlagTexture(): void {
    const key = 'hobj_mailbox_flag';
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    const px = (x: number, y: number, w: number, h: number, c: number): void => { g.fillStyle(c, 1); g.fillRect(x, y, w, h); };
    px(0, 0, 3, 12, 0x2c2a36);                                            // 깃대 테
    px(1, 0, 1, 12, 0x6a6f78);                                            // 깃대
    px(2, 0, 7, 6, 0x2c2a36);                                             // 깃발 테
    px(2, 1, 6, 4, 0xd9402c);                                             // 깃발
    px(2, 1, 6, 1, 0xff7a5a);                                             // 윗줄 빛
    g.generateTexture(key, 9, 12);
    g.destroy();
  }

  private objTexKey(type: string, o: MapObject): string {
    return `hobj_${type}_${o.fw ?? 1}x${o.fh ?? 1}`;
  }

  /**
   * 타입별 오브젝트 텍스처 (173차 재작성).
   *
   * 구 구현은 `fillCircle`·`fillEllipse` 두어 개로 그린 도형 조합이라 **지면과 입자가 달랐다**
   * (지면은 2px 그레인인데 오브젝트만 매끈한 벡터 원). 화면에서 "올드한 에셋"으로 읽힌 이유다.
   * 이제 전부 **2px 그리드에 맞춘 도트**로 그린다 — 덩어리 + 그늘 + 해 드는 면 3층,
   * 접지 그림자, 재질별 질감(나뭇결·돌 결·널빤지 이음).
   *
   * ⚠ 좌표·크기는 2의 배수로 맞춘다. 홀수로 놓으면 지면 그레인과 위상이 어긋나 흐릿해 보인다(106차).
   */
  private ensureObjTexture(type: MapObject['type'], o: MapObject): void {
    const key = this.objTexKey(type, o);
    if (this.textures.exists(key)) return;
    const fw = o.fw ?? 1, fh = o.fh ?? 1;
    // 401차 — 텃밭 바탕은 1px(칸 틈 흙 + 둘레 나무틀 — 칸 그림 `FarmCellArt`와 같은 입자)
    if (type === 'farmPlot') { bakeTexture(this, key, () => drawPlotBase(fw * TR, fh * TR)); return; }
    const g = this.add.graphics();
    let w = TR, h = TR;
    /** 2px 그레인 점 — 지면과 같은 격자에 얹는다 */
    const dot = (x: number, y: number, col: number, a = 1): void => {
      g.fillStyle(col, a); g.fillRect(x, y, 2, 2);
    };
    /** 결정적 얼룩 — 같은 오브젝트는 언제 구워도 같은 그림 */
    const spec = (x0: number, y0: number, ww: number, hh: number, col: number, dens: number, seed: number): void => {
      for (let y = 0; y < hh; y += 2) for (let x = 0; x < ww; x += 2) {
        const hsh = ((x * 73856093) ^ (y * 19349663) ^ (seed * 83492791)) >>> 0;
        if ((hsh % 1000) / 1000 < dens) dot(x0 + x, y0 + y, col);
      }
    };
    /** 접지 그림자 — 발밑 타원 대신 납작한 도트 밴드 */
    const groundShadow = (cx: number, by: number, ww: number): void => {
      for (let x = -ww; x <= ww; x += 2) {
        const t = 1 - Math.abs(x) / (ww + 2);
        if (t > 0.25) dot(cx + x, by, 0x1a2430, 0.28 * t + 0.1);
      }
    };
    switch (type) {
      case 'tree': {
        w = 32; h = 44;
        groundShadow(16, 40, 10);
        // 줄기 — 나뭇결 두 톤
        for (let y = 26; y < 42; y += 2) { dot(14, y, 0x5a3c22); dot(16, y, 0x74512e); }
        dot(12, 36, 0x5a3c22); dot(18, 34, 0x5a3c22);            // 뿌리목
        // 수관 — 그늘 → 본색 → 해 드는 면 3층 (덩어리 3개가 겹쳐 실루엣이 둥글지 않다)
        const crown = (cx: number, cy: number, rr: number, dark: number, mid: number, lit: number): void => {
          for (let y = -rr; y <= rr; y += 2) for (let x = -rr; x <= rr; x += 2) {
            const d = Math.hypot(x, y * 1.15);
            if (d > rr) continue;
            const c = d > rr - 3 ? dark : (x + y < -rr * 0.3 ? lit : mid);
            dot(cx + x, cy + y, c);
          }
        };
        crown(10, 20, 9, 0x1f4a26, 0x2e6b34, 0x3f8a45);
        crown(22, 18, 9, 0x1f4a26, 0x2e6b34, 0x3f8a45);
        crown(16, 12, 10, 0x24562b, 0x347a3b, 0x4d9b52);
        spec(6, 6, 22, 20, 0x56a85c, 0.16, 7);                    // 잎 반짝임
        break;
      }
      case 'rock': {
        w = 28; h = 20;
        groundShadow(14, 17, 10);
        // 각진 덩어리 — 원이 아니라 면(facet) 3개
        for (let y = 4; y < 16; y += 2) {
          const half = 11 - Math.abs(y - 10) * 0.7;
          for (let x = -half; x <= half; x += 2) dot(14 + Math.round(x / 2) * 2, y, y < 9 ? 0x9aa0a8 : 0x767c84);
        }
        for (let x = 6; x < 16; x += 2) dot(x, 6, 0xb4bac2);       // 해 드는 면
        dot(8, 8, 0xb4bac2); dot(10, 8, 0xb4bac2);
        spec(4, 4, 20, 12, 0x5f666e, 0.14, 3);                    // 돌 결
        dot(18, 12, 0x4a7a44); dot(20, 12, 0x4a7a44);             // 이끼
        break;
      }
      case 'stump': {
        w = 20; h = 14;
        groundShadow(10, 12, 7);
        for (let y = 4; y < 12; y += 2) for (let x = 2; x < 18; x += 2) dot(x, y, y < 6 ? 0x8a6540 : 0x6a4a2c);
        for (let x = 6; x < 14; x += 2) dot(x, 4, 0xb08a5c);       // 절단면
        dot(9, 6, 0x8a6540); dot(11, 6, 0x8a6540);                // 나이테
        break;
      }
      case 'well': {
        w = 26; h = 30;
        groundShadow(13, 27, 9);
        for (let y = 16; y < 26; y += 2) for (let x = 2; x < 24; x += 2) dot(x, y, (x + y) % 4 === 0 ? 0x8b9097 : 0x74797f);
        for (let y = 16; y < 22; y += 2) for (let x = 8; x < 18; x += 2) dot(x, y, 0x16222c);   // 물 그림자
        dot(10, 18, 0x2a4a5e); dot(14, 20, 0x2a4a5e);              // 물빛
        for (let y = 2; y < 16; y += 2) { dot(4, y, 0x5a3c22); dot(20, y, 0x5a3c22); }          // 기둥
        for (let x = 2; x < 24; x += 2) { dot(x, 2, 0x8a3a34); dot(x, 4, 0x6f2e29); }           // 지붕
        for (let x = 6; x < 20; x += 2) dot(x, 0, 0x9c453e);
        dot(12, 8, 0x3a2a1a); dot(12, 10, 0x3a2a1a);               // 두레박 줄
        break;
      }
      case 'tidalRock': {
        w = 26; h = 16;
        for (let y = 4; y < 14; y += 2) {
          const half = 9 - Math.abs(y - 9) * 0.8;
          for (let x = -half; x <= half; x += 2) dot(13 + Math.round(x / 2) * 2, y, y < 8 ? 0x676d75 : 0x4e545c);
        }
        spec(4, 4, 18, 10, 0x3d4f3a, 0.2, 11);                     // 물이끼
        for (let x = 4; x < 22; x += 2) dot(x, 14, 0xdfeef6, 0.5); // 물에 닿는 자리 포말
        break;
      }
      case 'pier': {
        w = fw * TR; h = 18;
        for (let x = 0; x < w; x += 2) {
          for (let y = 4; y < 14; y += 2) dot(x, y, (Math.floor(x / 12) % 2 === 0) ? 0x8a6a44 : 0x7d5f3c);
          dot(x, 4, 0xa07f52);                                      // 위 모서리 하이라이트
        }
        for (let x = 10; x < w; x += 12) for (let y = 4; y < 14; y += 2) dot(x, y, 0x5a4028);  // 널빤지 이음
        for (let x = 4; x < w; x += 24) for (let y = 12; y < 18; y += 2) { dot(x, y, 0x4a3420); dot(x + 2, y, 0x3c2a19); }
        break;
      }
      case 'busStop': {
        w = 30; h = 40;
        groundShadow(15, 37, 9);
        for (let y = 10; y < 38; y += 2) dot(14, y, 0x7d838b);      // 기둥
        for (let x = 2; x < 28; x += 2) { dot(x, 6, 0x2a3f52); dot(x, 8, 0x1d2f3e); }   // 차양
        for (let y = 10; y < 22; y += 2) for (let x = 4; x < 26; x += 2) dot(x, y, 0x155a7c);   // 표지판
        for (let x = 8; x < 22; x += 2) dot(x, 14, 0x9fd8f2);       // 노선 띠
        for (let x = 8; x < 22; x += 2) dot(x, 18, 0x9fd8f2, 0.6);
        for (let x = 4; x < 26; x += 2) dot(x, 30, 0x6a4a2c);       // 벤치 좌판
        dot(6, 32, 0x4a3420); dot(24, 32, 0x4a3420);
        break;
      }
      case 'workbench': {
        w = fw * TR; h = 28;
        groundShadow(w / 2, 26, w / 2 - 2);
        for (let x = 0; x < w; x += 2) { dot(x, 8, 0x8a6a44); for (let y = 10; y < 18; y += 2) dot(x, y, 0x6a4a2c); }
        for (let x = 6; x < w; x += 14) for (let y = 10; y < 18; y += 2) dot(x, y, 0x55391f);  // 상판 이음
        for (let y = 18; y < 28; y += 2) { dot(4, y, 0x4a3420); dot(w - 6, y, 0x4a3420); }
        for (let y = 2; y < 8; y += 2) for (let x = 8; x < 14; x += 2) dot(x, y, 0x9aa3ac);    // 바이스
        for (let x = w - 20; x < w - 10; x += 2) dot(x, 4, 0xc0c7ce);                           // 망치 머리
        for (let y = 4; y < 10; y += 2) dot(w - 12, y, 0x6a4a2c);
        break;
      }
      case 'clinic': {
        w = fw * TR; h = fh * TR + 12;
        for (let y = 14; y < h; y += 2) for (let x = 2; x < w - 2; x += 2) dot(x, y, (x + y) % 6 === 0 ? 0xe2e7ec : 0xeceff2);
        for (let x = 0; x < w; x += 2) { dot(x, 6, 0x3a9a72); dot(x, 8, 0x2f7f5e); dot(x, 10, 0x266a4e); }
        for (let y = 20; y < 30; y += 2) for (let x = 6; x < 16; x += 2) dot(x, y, 0xa9c4d6);
        for (let y = 20; y < 30; y += 2) for (let x = w - 16; x < w - 6; x += 2) dot(x, y, 0xa9c4d6);
        for (let y = h - 16; y < h; y += 2) for (let x = w / 2 - 6; x < w / 2 + 6; x += 2) dot(x, y, 0x5a3a22);
        for (let y = 0; y < 12; y += 2) dot(w / 2 - 2, y, 0x4fc38a);
        for (let x = w / 2 - 6; x < w / 2 + 6; x += 2) dot(x, 4, 0x4fc38a);
        break;
      }
      case 'door': {
        w = 18; h = 24;
        for (let y = 0; y < 24; y += 2) for (let x = 0; x < 18; x += 2) dot(x, y, 0x4a2f1c);
        for (let y = 2; y < 22; y += 2) for (let x = 2; x < 16; x += 2) dot(x, y, (y % 8 < 4) ? 0x7a5232 : 0x6d4a2d);
        for (let x = 2; x < 16; x += 2) { dot(x, 2, 0x8f6440); dot(x, 20, 0x5a3a22); }
        dot(12, 12, 0xffd257); dot(12, 14, 0xd6a93d);               // 손잡이
        break;
      }
      case 'mailbox': {
        // 296차 — 집 앞 우편함(앞모습 · 문과 같은 눈높이). 기둥 + 빨간 상자 + 투입구 + 이름판. 깃발은 따로(`hobj_mailbox_flag`)
        w = 20; h = 32;
        groundShadow(10, 30, 8);
        for (let y = 16; y < 32; y += 2) { dot(8, y, 0x6f4a2c); dot(10, y, 0x4a2f1c); }           // 기둥(해 드는 면 · 그늘)
        for (let y = 4; y < 18; y += 2) for (let x = 2; x < 18; x += 2) dot(x, y, x >= 14 ? 0x8e2a1f : 0xc0392b);   // 상자
        for (let x = 2; x < 18; x += 2) dot(x, 4, 0xe0574a);                                      // 윗면 빛
        for (let x = 2; x < 18; x += 2) dot(x, 16, 0x6d1f16);                                     // 아랫단 그늘
        for (let x = 6; x < 14; x += 2) dot(x, 8, 0x2b1a14);                                      // 투입구
        for (let x = 6; x < 12; x += 2) dot(x, 12, 0xf0ece2);                                     // 이름판
        break;
      }
      case 'fence': {
        w = TR; h = TR;
        for (let y = 4; y < 20; y += 2) { dot(2, y, 0x8a6a44); dot(4, y, 0x6f5233); dot(16, y, 0x8a6a44); dot(18, y, 0x6f5233); }
        for (let x = 0; x < TR; x += 2) { dot(x, 8, 0x8a6a44); dot(x, 10, 0x6f5233); dot(x, 14, 0x8a6a44); dot(x, 16, 0x6f5233); }
        groundShadow(TR / 2, 20, 8);
        break;
      }
      case 'aquarium_display': {
        w = fw * TR; h = fh * TR + 8;
        for (let y = h - 6; y < h; y += 2) for (let x = 0; x < w; x += 2) dot(x, y, 0x2a3846);
        for (let y = 2; y < h - 6; y += 2) for (let x = 2; x < w - 2; x += 2) dot(x, y, 0xaed4ea);
        spec(2, 2, w - 4, h - 8, 0x7fb4d4, 0.12, 17);
        for (let x = 0; x < w; x += 2) dot(x, 0, 0xd8dde2);
        for (let y = 0; y < h - 6; y += 2) { dot(0, y, 0xd8dde2); dot(w - 2, y, 0xd8dde2); }
        break;
      }
      default: {
        w = TR; h = TR;
        for (let y = 2; y < TR - 2; y += 2) for (let x = 2; x < TR - 2; x += 2) dot(x, y, 0x8a6a44);
      }
    }
    g.generateTexture(key, w, h);
    g.destroy();
  }

  /** 상호작용 가능한 오브젝트 근접 감지 → `nearObject` (안내는 178차 머리 위 [F] 힌트가 맡는다) */
  private updateObjectProximity(): void {
    if (this.region !== 'hometown') return;
    const px = this.playerBody.x, py = this.playerBody.y;
    let nearest: MapObject | null = null;
    let bestDist = 46;
    for (const o of this.homeObjects) {
      const canInteract = (o.interact && o.interact !== 'none') || (o.placedByPlayer && o.removable);
      if (!canInteract) continue;
      const fw = o.fw ?? 1, fh = o.fh ?? 1;
      const cx = o.tx * TR + (fw * TR) / 2, cy = o.ty * TR + (fh * TR) / 2;
      // 건물(집 · 보건소)은 문 앞에 섰을 때만 잡힌다 — 벽 너머 · 뒤 · 옆에서는 문까지 가까워도 열리지 않는다(386 · 414)
      if (o.type === 'clinic' || o.type === 'door') {
        const wallY = (o.ty + fh) * TR, d = Math.hypot(cx - px, wallY + 10 - py);
        if (py > wallY && Math.abs(cx - px) < DOOR_HALF_W && d < bestDist) { bestDist = d; nearest = o; }
        continue;
      }
      const d = Math.hypot(cx - px, cy - py);
      if (d < bestDist + Math.max(fw, fh) * TR * 0.4) { bestDist = d; nearest = o; }
    }
    this.nearObject = nearest;

    // 183차 — 구 근접 힌트(44차 `objHintText`)는 지웠다. 178차 머리 위 `[F]` 안내(`updateStoryProximity`)가
    // 같은 오브젝트를 이미 알리므로 두 개가 겹쳐 떴다(사용자 캡처: 출조 버스). `nearObject`만 남긴다.
  }

  /** 설치물이 **기능**을 가졌는가 (회수만 되는 울타리 등과 구분) */
  private hasFunction(o: MapObject): boolean {
    return !!o.interact && o.interact !== 'none';
  }


  // ═══════════════════════════════════════════════════════════════
  // 134차 — 스토리 NPC (Ch1 발주자) · 방문 장소 · 대화
  // ═══════════════════════════════════════════════════════════════
  private storyNpcs: {
    def: StoryNpcPlacement;
    x: number;
    y: number;
    actor: Phaser.GameObjects.Image;
    /** 머리 위 이름표 — 컷씬 이동 시 본체와 함께 따라간다 */
    label: Phaser.GameObjects.Text;
    mark?: Phaser.GameObjects.Image;
    markKey?: string;
    /** 386 — 바로 앞 표시(쪽지가 바뀌는 순간 연출 — 진행 중 → 끝낼 수 있음이면 도장) */
    prevMarkKey?: string;
    /** 166차 — 자유 행동(3x3 배회·낚시·좌판·순찰). 이미지는 `ai.image === actor` */
    ai?: StoryNpcActor;
    /** 214차 — 일과 밖 시간에 머무는 집의 문 앞(발 좌표 · 타일) */
    door?: { x: number; y: number; c: number; r: number };
    /** 214차 — 문(그림) · 집에 있으면 켜지는 창빛 */
    doorG?: Phaser.GameObjects.Graphics;
    doorLight?: Phaser.GameObjects.Rectangle;
    /** 214차 — 지금 집에 있다(인물은 숨고 [F]는 「문 두드리기」) */
    atHome?: boolean;
    homeReason?: NpcHomeReason;
    /** 214차 — 집 ↔ 일터 전환 페이드 중 */
    shifting?: boolean;
    /** 291차 — 출장 나온 사람(이 지역 이야기 때문에 와 있다 — 부른 편 id). 이야기가 끝나면 돌아간다 */
    guest?: string;
    /**
     * 312차 — 장면이 밖으로 불러낸 사람을 일과가 다시 들여보내지 않는 동안 참(밤에 가게 문에서 나와 나를 마주친 정옥선 —
     * 그 자리에서 말을 걸 때까지 밖에 있다). 거짓이 되면 지우고 평소 일과로 돌아간다.
     */
    holdOut?: () => boolean;
  }[] = [];
  /** 214차 — 일과 재평가 누적(ms) */
  private routineAt = 0;
  /** dev — 하네스가 일과 시각을 고정한다(분 0~1439 · 요일 0~6) */
  devRoutineClock: { min: number; wd: number } | null = null;
  private nearNpc: StoryNpcPlacement | null = null;
  private npcHintText?: Phaser.GameObjects.Text;
  private storyTriggers: {
    def: StoryFieldTrigger; x: number; y: number; mark: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.Text;
    /** 167차 — 사람이 서 있는 트리거(수상한 사람). 걷기 프레임은 컷씬이 `walking`으로 켠다 */
    actor?: { spr: CharacterSprite; walking: boolean };
  }[] = [];
  /** 167차 — 장면이 세운 임시 배우. 장면이 끝나면 전부 치운다 */
  private sceneExtras: { key: string; spr: CharacterSprite; label: Phaser.GameObjects.Text; walking: boolean }[] = [];
  /** 컷씬이 플레이어를 걷게 하는 동안 true */
  private playerCineWalking = false;
  /** 대화·선택 계통의 장면이 끝난 직후 `finishActionChoice`가 올리는 단계에는 후속 장면을 또 틀지 않는다 */
  private suppressActionScene = false;
  private nearStoryTrigger: StoryFieldTrigger | null = null;
  private storyProxAt = 0;
  /** 234차 — 지금 반경 안에 서 있고 그 진입에서 도착을 이미 알린 장소(나가면 지운다) */
  private insidePlaces = new Set<string>();
  /** 234차 — 이번 진입에서 현장 행동 사건(`place:*`)을 이미 보낸 장소(나가면 지운다) */
  private placeActionSent = new Set<string>();
  private nearIceDrop = false;
  /** 388차 — 운반 일감 · 이야기 운반의 내려놓을 자리 */
  private deliveryDrops?: DeliveryDrops;
  /** 365차 — 우편함 옆 길고양이(첫 고양이 이야기) */
  private stray?: StrayCatField;
  /** 366차 — 방파제에 묶인 강아지 */
  private rescuePup?: RescuePupField;
  /** 368차 — 산책 나온 강아지 · 지나는 개 · 그날 떨어진 물건(냄새로만 찾는다) */
  private walkDog?: WalkDogField;
  private passDogs?: PasserbyDogs;
  private lostFinds: { key: string; x: number; y: number; itemId: string; nameKo: string; seed: number }[] = [];
  private walkPrev = { x: 0, y: 0, moving: false };
  private iceDropMarker?: Phaser.GameObjects.Container;

  private placeStoryTriggers(): void {
    this.storyTriggers = [];
    if (import.meta.env.DEV) {   // 235차 — 행동 27종의 출처 수 · 지점 짝 대조(어긋나면 콘솔 경고)
      const bad = auditStoryActionOrigins(STORY_FIELD_TRIGGERS);
      if (bad.length) console.warn('[StoryActionOrigins]', bad);
    }
    for (const def of STORY_FIELD_TRIGGERS) {
      if (def.regionId !== this.region || def.viaNpc) continue;   // viaNpc = 대화창 행으로만 닿는다
      if (def.dataRegion && def.dataRegion !== this.seamlessDef?.dataRegion) continue;   // 263차
      const { col, row } = this.nearestVisibleWalkable(def.tx, def.ty);
      const x = col * TR + TR / 2, y = row * TR + TR;
      const mark = this.add.graphics().setDepth(20 + y * Y_SORT.k + 0.001);
      mark.fillStyle(0xb89b55, 0.92).fillCircle(x, y - 28, 5);
      mark.lineStyle(1, 0xf5e3a3, 0.8).strokeCircle(x, y - 28, 9);
      // 167차 — 사람이 서 있는 트리거: 금색 점 대신 얼굴이 있는 인물 + 이름표
      let actor: { spr: CharacterSprite; walking: boolean } | undefined;
      if (def.actor) {
        const tFb = { role: def.actor.role, sex: def.actor.sex, age: def.actor.age };
        const cfg = dressedOf(`trigger:${def.id}`, tFb);
        const spr = new CharacterSprite(this, x, y, cfg, CHAR_SCALE);
        trackSprite(`trigger:${def.id}`, tFb, cfg, spr);
        spr.image.setPosition(x, y + spr.footPad).setDepth(20 + y * Y_SORT.k + 0.0006);
        spr.setDir(def.actor.facing ?? 'down');
        actor = { spr, walking: false };
      }
      const label = this.add.text(x, actor ? y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP : y - 43,
        def.actor ? def.actor.nameKo : def.labelKo, worldLabelStyle(10)).setOrigin(0.5, 1)   // 257차 — R14에서 빠졌던 이름표.setDepth(20 + y * Y_SORT.k + 0.002);
      this.storyTriggers.push({ def, x, y, mark, label, actor });
      mark.setVisible(false); label.setVisible(false); actor?.spr.image.setVisible(false);
    }
    const ice = STORY_PLACES.find((p) => p.key === 'poi:auction-ice-drop' && p.regionId === this.region);
    if (ice) {
      const { col, row } = this.nearestWalkable(ice.tx, ice.ty);
      const x = col * TR + TR / 2, y = row * TR + TR / 2;
      const ring = this.add.graphics().setDepth(19 + y * Y_SORT.k);
      ring.lineStyle(2, 0x79d7e8, 0.9).strokeRect(x - 22, y - 16, 44, 32);
      ring.lineStyle(1, 0x79d7e8, 0.35).strokeRect(x - 28, y - 22, 56, 44);
      const label = this.add.text(x, y - 28, '얼음 하역 위치', worldLabelStyle(10)).setOrigin(0.5, 1)   // 257차 — R14에서 빠졌던 꼬리표.setDepth(19 + y * Y_SORT.k + 0.001);
      this.iceDropMarker = this.add.container(0, 0, [ring, label]);
      this.iceDropMarker.setVisible(false);
    }
    // 388차 — 운반 일감 · 이야기 운반(얼음 상자를 들고 정한 자리까지 → [F] 내려놓기)
    this.deliveryDrops?.destroy();
    this.deliveryDrops = new DeliveryDrops(this, {
      region: () => this.region, tr: TR, cols: this.cols, rows: this.rows,
      passable: (c, r) => this.isWalkable(c, r),
      nearestWalkable: (c, r) => this.nearestWalkable(c, r),
      poiDoorByName: (name) => {
        const i = this.regionPois.findIndex((p) => p.name === name);
        if (i < 0) return null;
        const d = this.poiDoors[i];   // 문 자리는 px — 칸으로
        return d ? { x: Math.floor(d.x / TR), y: Math.floor(d.y / TR) } : { x: this.regionPois[i].tx, y: this.regionPois[i].ty };
      },
      feet: () => ({ x: this.playerBody?.x ?? 0, y: this.playerBody?.y ?? 0 }),
      footY: () => (this.playerBody?.y ?? 0) + this.PLAYER_FOOT_OFFSET,
      floatingHint: (m) => this.floatingHint(m),
      log: (m) => this.hud?.pushLog(m),
    });
    StoryStore.deliveryPath = (regionId, spot) => (regionId === this.region && this.deliveryDrops ? this.deliveryDrops.pathTilesTo(spot) : null);
    this.events.once('shutdown', () => {
      this.deliveryDrops?.destroy(); this.deliveryDrops = undefined;
      StoryStore.deliveryPath = null;
    });
  }

  private storyTriggerAvailable(t: StoryFieldTrigger): boolean {
    return StoryStore.canPerformAction(t.questId, t.objectiveIndex, t.phase);
  }

  // ═══════════════════════════════════════════════════════════════
  // 165차 — 컷씬 재생 (실제 필드 무대 · 말풍선 · 배우 이동 · 조작 봉쇄)
  // ═══════════════════════════════════════════════════════════════

  /** 286차 — 대본 장면 무대의 배우(주인공 · 이 필드에 서 있는 스토리 인물) */
  private stageActor(who: string): { obj: Phaser.GameObjects.Image; dir(): CharDir; face(d: CharDir): void } | undefined {
    if (who === 'player') {
      if (!this.playerSprite?.active) return undefined;
      return { obj: this.playerSprite, dir: () => this.charSprite?.facing ?? 'down', face: (d) => this.charSprite?.setDir(d) };
    }
    const n = this.storyNpcs.find((s) => s.def.npcId === who && !s.atHome);
    if (!n || !n.actor.active) return undefined;
    return {
      obj: n.actor,
      dir: () => n.ai?.walker.dir ?? 'down',
      face: (d) => {
        if (n.ai) { n.ai.face(d); return; }
        n.actor.setTexture(ensureCharSheet(this, wardrobeCfg(n.def.npcId), CHAR_SCALE), charFrameName(d, 0));
      },
    };
  }

  /** 286차 — 대본 장면 보기: HUD를 접고 카메라를 들어 두 사람이 대화창 위 띠에 서게(두 사람 가운데로) */
  private setTalkView(on: boolean): void {
    const cam = this.cameras.main;
    if (!on) { cam.setFollowOffset(0, 0); this.hud?.setVisible(true); return; }
    this.hud?.setVisible(false);
    const me = this.playerSprite;
    const partner = this.dialogueStage?.partnerId;
    const n = partner ? this.storyNpcs.find((s) => s.def.npcId === partner) : undefined;
    // 말을 거는 거리(48px) 안이면 몸이 겹쳐 선다 — 마주 보기 좋게 옆으로 한 걸음 벌린다(걸을 수 있는 칸일 때만)
    if (n && me && this.playerBody && Math.abs(n.actor.x - me.x) < 36 && Math.abs(n.actor.y - me.y) < 30) {
      const side = me.x >= n.actor.x ? 1 : -1;
      for (const sx of [side, -side]) {
        const tx = n.actor.x + sx * 40;
        if (!this.walkableAtWorld(tx, this.playerBody.y)) continue;
        this.playerBody.setPosition(tx, this.playerBody.y);
        this.updateSpriteAndShadow();
        break;
      }
    }
    const dx = n && me ? (n.actor.x - me.x) / 2 : 0;
    const dy = n && me ? Math.max(-48, Math.min(48, (n.actor.y - me.y) / 2)) : 0;
    cam.setFollowOffset(-dx, -RegionFieldScene.TALK_CAM_LIFT - dy);
  }

  /** 각본이 부르는 배우 키를 현재 필드의 실제 오브젝트에 연결한다. */
  private cineActor(who: string): CineActor | undefined {
    if (who === 'player') {
      // 385 — 발밑 그림자 · 머리 위 칭호도 몸과 함께 걷는다(빠지면 컷씬이 몸만 옮겨 그림자가 제자리에 남는다)
      const followers: (Phaser.GameObjects.GameObject & { x: number; y: number })[] = [];
      const shadow = this.registry.get('_rfShadow') as Phaser.GameObjects.Ellipse | undefined;
      if (shadow?.active) followers.push(shadow);
      if (this.selfTitleText?.active) followers.push(this.selfTitleText);
      return {
        obj: this.playerSprite,
        followers,
        nameKo: GameState.player.nickname || '나',
        headY: this.charTopFromFeet - 6,
        setFacing: (d: CineDir) => this.charSprite?.setDir(d),
        setWalking: (on: boolean) => { this.playerCineWalking = on; },
      };
    }
    const n = this.storyNpcs.find((s) => s.def.npcId === who);
    if (!n) return undefined;
    this.npcStepOut(n);   // 214차 — 집에 있던 사람은 문 앞으로 나와 장면에 선다
    return {
      obj: n.actor,
      followers: [n.label],
      nameKo: getStoryNpc(n.def.npcId)?.nameKo ?? n.def.npcId,
      voiceId: n.def.npcId,   // 211차 — 대사 목소리(인물 표의 성별 · 나이)
      headY: this.charTopFromFeet - 6,
      setFacing: (d: CineDir) => {
        if (n.ai) { n.ai.face(d); return; }
        const sheet = ensureCharSheet(this, wardrobeCfg(n.def.npcId), CHAR_SCALE);
        n.actor.setTexture(sheet, charFrameName(d, 0));
      },
      setWalking: (on: boolean) => { if (n.ai) n.ai.cineWalking = on; },
    };
  }

  /**
   * 각본을 지금 서 있는 필드에서 재생한다.
   * `roles`는 각본의 배우 키 → 실제 NPC id 치환표(예: `watcher` → `hyeonsu`).
   * 치환 대상이 이 지역에 없으면 그 배우의 대사는 말풍선 없이 대사창으로만 흐른다.
   */
  private playCinematic(script: CineScript, roles: Record<string, string>, onDone?: () => void, extraActors?: Record<string, CineActor>): boolean {
    if (this.cinematicActive || this.cinematic || !this.scene.isActive()) return false;
    const actors: Record<string, CineActor> = { ...(extraActors ?? {}) };
    for (const [key, npcId] of Object.entries(roles)) {
      if (actors[key]) continue;
      const a = this.cineActor(npcId);
      if (a) actors[key] = a;
    }
    this.cinematicActive = true;
    this.nearStoryTrigger = null;
    this.nearNpc = null;
    this.npcHintText?.setVisible(false);
    this.hud?.setVisible(false);
    this.playerBody.setVelocity(0, 0);
    MultiplayerClient.setActivity('cinematic');
    this.cinematic = new StoryCinematicPanel(this, {
      script, actors, tileSize: TR, camera: this.cameras.main,
      onComplete: () => {
        this.cinematic = undefined;
        this.cinematicActive = false;
        this.playerCineWalking = false;
        this.charSprite?.update(0, false);
        this.followPlayerCam();
        MultiplayerClient.setActivity('field');
        this.hud?.setVisible(true);
        onDone?.();
      },
    });
    return true;
  }

  /** ESC — 재생 중인 컷씬을 끝까지 건너뛴다(일시정지 메뉴로 새지 않는다). */
  private skipCinematic(): boolean {
    if (!this.cinematic) return false;
    this.cinematic.skip();
    return true;
  }

  /** M1-01 — 장소에 도착한 뒤 실제 속초 필드에서 재생되는 개인 독백 연출. */
  private startSokchoArrivalCinematic(placeKey: string): void {
    if (!StoryStore.isActive('M1-01')) return;
    const done = (): void => {
      this.hud?.pushLog(placeKey === 'poi:yeonggeumjeong'
        ? '[할 일] 동명항 방파제 쪽 좌판 거리로 이동한다'
        : '[할 일] 정옥선 씨에게 말을 건다');
    };
    if (placeKey === 'poi:yeonggeumjeong') { this.playCinematic(CINE_M1_YEONGGEUMJEONG, { player: 'player' }, done); return; }
    // 312차 — 할머니가 좌판에 없으면(밤 · 일과 밖 — 집이 200m 넘게 떨어져 있다) 가까운 가게 문에서 나와 나를 마주친다
    //   (사용자 「200m도 더 멀리있는 정옥선이 '나를 지켜보고 있다'는 말이 안되지 … 근처 건물에서 나와서 마주친 후 처다보는 것으로」)
    const late = this.cineEntrance('okseon');
    if (late) {
      const actor = this.cineActor('okseon');
      if (actor) {
        actor.keepPosition = true;   // 나와서 선 자리가 진짜다(장면이 끝나도 문 앞으로 되돌리지 않는다)
        const settle = (): void => {
          // ESC로 건너뛰면 나오기 · 걷기 단계가 돌지 않는다 — 걸어왔을 자리에 보이게 세운다(투명한 채 문 앞에 남지 않게)
          const n = this.storyNpcs.find((s) => s.def.npcId === 'okseon');
          if (n) {
            const end = late.walk[late.walk.length - 1];
            if (end && n.ai && (n.ai.walker.col !== end.tx || n.ai.walker.row !== end.ty)) n.ai.relocate(end.tx, end.ty);
            n.x = n.ai?.x ?? n.x; n.y = n.ai?.y ?? n.y;
            n.actor.setVisible(true).setAlpha(1);
            n.label.setVisible(true).setAlpha(1).setPosition(n.x, n.y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP);
            this.placeNpcMark(n);
          }
          done();
        };
        if (this.playCinematic(cineM1OkseonStallLate(late.walk), { player: 'player' }, settle, { okseon: actor })) return;
        settle();   // 장면을 못 열었으면(다른 장면 중) 그 자리에 바로 세운다
        return;
      }
    }
    this.playCinematic(CINE_M1_OKSEON_STALL, { player: 'player', okseon: 'okseon' }, done);
  }

  /** 312차 — 장면 인물이 「그 자리」에 있다고 보는 거리(타일 · 화면 반 너비 남짓) */
  private static readonly CINE_PRESENT_TILES = 12;

  /**
   * 312차 — 장면이 부른 인물이 자리에 없을 때(집 · 일과 밖 · 화면 밖 멀리) 가까운 가게 문 앞에 세우고, 나에게 두 칸 앞까지 걸어올 길을 돌려준다.
   * 인물은 투명하게 문 앞에 서고(각본의 `fade`가 「문을 열고 나온다」) 일과가 장면 뒤 다시 들여보내지 않는다(`holdOut` — 그 이야기가 이어지는 동안).
   * 자리에 있으면(가까이 · 밖) null — 원래 각본 그대로. 가까운 문(걸음 3 ~ 22칸)이 없으면 null(원래 각본 — 문 앞 214차 방식).
   * 길 = 내 칸에서 넓이 우선(±16칸 · 걸을 수 있는 칸)으로 잰 뒤 문에서 거슬러 와 나와 체비쇼프 2칸이 되는 곳에서 멈춘다 — 꺾이는 칸만(`moveTo`는 한 축씩 걷는다).
   */
  private cineEntrance(npcId: string): { walk: { tx: number; ty: number }[] } | null {
    const n = this.storyNpcs.find((s) => s.def.npcId === npcId);
    if (!n) return null;
    const px = this.playerBody.x, py = this.playerBody.y + this.PLAYER_FOOT_OFFSET;
    if (!n.atHome && !n.shifting && Math.hypot(n.x - px, n.y - py) <= RegionFieldScene.CINE_PRESENT_TILES * TR) return null;
    const pc = Math.floor(px / TR), pr = Math.floor(py / TR);
    const R = 16, W = R * 2 + 1;
    const idx = (c: number, r: number): number => (r - pr + R) * W + (c - pc + R);
    const inBox = (c: number, r: number): boolean => Math.abs(c - pc) <= R && Math.abs(r - pr) <= R;
    const ok = (c: number, r: number): boolean => c >= 1 && r >= 1 && c <= this.cols - 2 && r <= this.rows - 2 && this.isWalkable(c, r);
    const dist = new Int16Array(W * W).fill(-1), parent = new Int32Array(W * W).fill(-1);
    if (!ok(pc, pr)) return null;
    dist[idx(pc, pr)] = 0;
    const q: [number, number][] = [[pc, pr]];
    for (let h = 0; h < q.length; h++) {
      const [c, r] = q[h];
      for (const [dc, dr, edge] of [[1, 0, 'e'], [-1, 0, 'w'], [0, 1, 's'], [0, -1, 'n']] as const) {
        const nc = c + dc, nr = r + dr;
        if (!inBox(nc, nr) || dist[idx(nc, nr)] >= 0 || !ok(nc, nr)) continue;
        if (this.chunks && !this.chunks.stepOk(c, r, edge)) continue;   // 338차 — 층 경계(절벽)를 가로질러 걷지 않는다
        dist[idx(nc, nr)] = dist[idx(c, r)] + 1; parent[idx(nc, nr)] = idx(c, r);
        q.push([nc, nr]);
      }
    }
    let best: { c: number; r: number; d: number } | null = null;
    for (const b of this.buildings) {
      if (b.stall) continue;   // 노천 좌판은 건물이 아니다
      const s = this.nearestStandable(Math.floor(b.x / TR), Math.floor((b.y - 1) / TR));
      if (!inBox(s.col, s.row)) continue;
      const d = dist[idx(s.col, s.row)];
      if (d < 3 || d > 22) continue;
      if (!best || d < best.d) best = { c: s.col, r: s.row, d };
    }
    if (!best) return null;
    // 문 → 나: 부모를 따라 걷다 나와 2칸(체비쇼프)이 되면 멈춘다
    const tiles: { c: number; r: number }[] = [];
    let k = idx(best.c, best.r);
    for (;;) {
      const c = (k % W) + pc - R, r = Math.floor(k / W) + pr - R;
      tiles.push({ c, r });
      if (Math.max(Math.abs(c - pc), Math.abs(r - pr)) <= 2) break;
      k = parent[k];
      if (k < 0) break;
    }
    const walk: { tx: number; ty: number }[] = [];
    for (let i = 1; i < tiles.length; i++) {
      const a = tiles[i - 1], b = tiles[i], c = tiles[i + 1];
      const turn = !c || (c.c - b.c) !== (b.c - a.c) || (c.r - b.r) !== (b.r - a.r);
      if (turn) walk.push({ tx: b.c, ty: b.r });
    }
    // 문 앞에 세운다 — 집에 있었으면 밖으로(창빛 끔) · 보이지 않게(각본이 문을 열고 나오게 한다)
    n.atHome = false;
    n.shifting = false;
    n.doorLight?.setVisible(false);
    n.ai?.relocate(best.c, best.r);
    n.x = n.ai?.x ?? best.c * TR + TR / 2; n.y = n.ai?.y ?? best.r * TR + TR;
    n.actor.setVisible(true).setAlpha(0);
    n.label.setVisible(true).setAlpha(0).setPosition(n.x, n.y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP);
    this.placeNpcMark(n);
    const qid = StoryStore.isActive('M1-01') ? 'M1-01' : null;
    n.holdOut = () => !!qid && StoryStore.isActive(qid) && this.region === 'gangwon_sokcho';
    return { walk };
  }

  private startStoryTrigger(t: StoryFieldTrigger): void {
    if (!this.storyTriggerAvailable(t)) return;
    // 235차 — N18-6 사용자 각본 지점 외에는 공용 지점 장면(혼잣말 두 줄 + 심부름 물건 주고받기)
    if (!t.id.startsWith('n18-6-')) { this.startGenericTrigger(t); return; }
    const suffix = t.id.replace('n18-6-', '');
    const source = `n18-6:${suffix === 'origin-watch' ? 'watch-cinematic' : suffix}`;
    const done = (): void => {
      this.clearSceneExtras();
      StoryStore.emitAction(t.actionKey as import('@tra/core').StoryActionKey, source);
      this.hud?.pushLog(`[할 일] ${t.labelKo} — 진행 ${StoryStore.actionStep(t.questId, t.objectiveIndex)}/3`);
      this.refreshQuestMarkers(true);
    };
    if (t.phase === 0) {
      // 167차 — 사용자 각본: 숨은 수상한 사람 1(트리거 배우) + 동쪽에서 오는 수상한 사람 2(임시 배우)
      const tr = this.storyTriggers.find((x) => x.def.id === t.id);
      const extras: Record<string, CineActor> = {};
      if (tr?.actor && t.actor) {
        extras[t.actor.actorKey] = {
          obj: tr.actor.spr.image, followers: [tr.label], nameKo: t.actor.nameKo, headY: this.charTopFromFeet - 6,
          setFacing: (d: CineDir) => tr.actor!.spr.setDir(d),
          setWalking: (on: boolean) => { tr.actor!.walking = on; },
          keepPosition: true,
        };
      }
      const s2 = this.spawnSceneExtra({
        key: 's2', nameKo: '수상해 보이는 사람 2', nameEn: 'Suspicious person 2', role: 'office', sex: 'm', age: 'mid',
        tx: 601, ty: 154, facing: 'left', alpha: 0,
      });
      if (s2) extras.s2 = s2;
      if (!this.playCinematic(CINE_N186_WATCH, { player: 'player' }, () => {
        // 1은 장면 끝에 퇴장했다 — 단계가 올라 트리거가 닫히면 그대로 사라진다
        if (tr?.actor) { tr.actor.walking = false; tr.actor.spr.image.setAlpha(1); }
        done();
      }, extras)) this.clearSceneExtras();
      return;
    }
    const script = t.phase === 1 ? CINE_N186_LEDGER : CINE_N186_REPORT;
    this.playCinematic(script, { player: 'player', watcher: 'hyeonsu' }, done);
  }

  /**
   * 235차 — 일반 현장 지점(행동 목표마다 진짜 출처). 혼잣말 장면이 끝나면(ESC로 건너뛰어도) 물건을 주고받고
   * `trigger:<id>` 출처로 단계가 오른다. 받는 물건은 **장면 전에** 가방 자리부터 본다(다 보고 「자리가 없다」면 허탈하다).
   */
  private startGenericTrigger(t: StoryFieldTrigger): void {
    const tpl = t.give ? QUEST_REWARD_ITEMS.find((i) => i.id === t.give) : undefined;
    const noRoom = (): boolean => !!tpl && !InventoryStore.find(tpl.id)
      && Object.keys(InventoryStore.slotShortfall([{ tpl, qty: 1 }])).length > 0;
    if (noRoom()) { this.hud?.pushLog(`[할 일] 가방에 자리가 없다 — 한 칸 비우고 다시 「${t.labelKo}」`); return; }
    const lines = t.linesKo ?? [t.labelKo, t.labelKo];
    const script: CineScript = {
      id: `trigger-${t.id}`, placeKo: this.node.name, placeEn: this.node.nameEn,
      steps: [
        { kind: 'focus', who: 'player', ms: 380 },
        { kind: 'say', who: 'player', thought: true, text: lines[0] },
        { kind: 'say', who: 'player', thought: true, text: lines[1] },
      ],
    };
    const done = (): void => {
      if (!this.storyTriggerAvailable(t)) return;   // 장면 사이 다른 경로로 이미 올랐다
      if (tpl && !InventoryStore.find(tpl.id)) {
        if (noRoom() || !InventoryStore.addItem({ ...tpl, bound: true }, 1)) {
          this.hud?.pushLog(`[할 일] 가방에 자리가 없다 — 한 칸 비우고 다시 「${t.labelKo}」`);
          return;
        }
      }
      // 들고 온 물건을 내려놓는다(없으면 QuestItemGuard가 이미 되살려 두었다 — 그래도 없으면 진행은 막지 않는다)
      if (t.take) InventoryStore.removeQty(t.take, 1);
      this.events.emit('inventory-changed');
      this.suppressActionScene = true;   // 지점 장면이 곧 결과 장면이다 — 같은 내용을 두 번 틀지 않는다
      StoryStore.emitAction(t.actionKey as import('@tra/core').StoryActionKey, `trigger:${t.id}`);
      this.suppressActionScene = false;
      this.hud?.pushLog(`[할 일] ${t.labelKo} — 진행 ${StoryStore.actionStep(t.questId, t.objectiveIndex)}/3`);
      this.refreshQuestMarkers(true);
    };
    if (!this.playCinematic(script, { player: 'player' }, done)) done();
  }

  // ═══════════════════════════════════════════════════════════════
  // 167차 — 퀘스트 장면: talk·수동 목표는 컷씬이 끝나야 닫힌다
  // ═══════════════════════════════════════════════════════════════

  /** 대화창이 넘긴 장면 요청 — 대화창은 이미 닫혔다 */
  private runSceneRequest(req: DialogueSceneRequest): void {
    if (req.kind === 'objective') { this.playQuestScene(req.questId, req.objectiveIndex); return; }
    if (req.kind === 'playJob') { this.openPlayJob(req.jobId); return; }
    if (req.kind === 'trigger') {
      const def = STORY_FIELD_TRIGGERS.find((t) => t.id === req.triggerId);
      if (def) this.startStoryTrigger(def);
      return;
    }
    this.playActionChoiceScene(req.questId, req.objectiveIndex, req.choiceId);
  }

  /**
   * 389차 — 손으로 하는 일감(어촌계 공동작업): 놀이 창 셋(양망 · 떼기 · 고르기) → 등급으로 품삯 →
   * 그 사람에게 다시 말을 건 대화창(뒤 장면 — 등급 · 서툴렀던 곳). 그만두면 품삯도 목표도 없다.
   */
  private openPlayJob(jobId: string): void {
    const job = getDayJob(jobId);
    if (!job) return;
    let res: CoopWorkResult | null = null;
    this.openPopup((close) => new CoopWorkPanel(this, (r) => { res = r; }, close), () => {
      const r = res as CoopWorkResult | null;
      if (!r || r.quit || !StoryStore.settlePlayJob(jobId, r)) return;
      if (r.grade === 'good') TownNewsStore.addHandwork(job.regionId);   // 413(2)
      // 407 — 공동작업을 마치면 어촌계원이 잡어 피하는 배합을 일러 준다
      { const learned = learnChumRecipe('zako'); if (learned) this.time.delayedCall(1200, () => this.floatingHint(`배합 수첩 — 「${learned.nameKo}」`)); }
      this.time.delayedCall(140, () => this.openDialogue(job.npcId));
    });
  }

  /** 임시 배우 하나를 무대에 세운다 — 같은 얼굴 규칙(`characterOf`)·이름표·발 위치 */
  private spawnSceneExtra(extra: SceneExtra): CineActor | undefined {
    const pc = Math.floor(this.playerBody.x / TR), pr = Math.floor((this.playerBody.y + this.PLAYER_FOOT_OFFSET - 1) / TR);
    const want = extra.tx !== undefined && extra.ty !== undefined
      ? { c: extra.tx, r: extra.ty } : { c: pc + (extra.dx ?? 2), r: pr + (extra.dy ?? 0) };
    const { col, row } = this.nearestVisibleWalkable(want.c, want.r);
    const x = col * TR + TR / 2, y = row * TR + TR;
    const xId = extra.npcId ?? `extra:${extra.key}:${extra.nameKo}`;
    const xFb = extra.npcId ? undefined : { role: extra.role, sex: extra.sex, age: extra.age };
    const cfg = dressedOf(xId, xFb);   // 359 — 날씨 차림
    const spr = new CharacterSprite(this, x, y, cfg, CHAR_SCALE);
    trackSprite(xId, xFb, cfg, spr);
    spr.image.setPosition(x, y + spr.footPad).setDepth(20 + y * Y_SORT.k + 0.0006).setAlpha(extra.alpha ?? 1);
    spr.setDir(extra.facing ?? 'down');
    const label = this.add.text(x, y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP, extra.nameKo, {
      ...worldLabelStyle(10),
    }).setOrigin(0.5, 1).setDepth(20 + y * Y_SORT.k + 0.0007).setAlpha(extra.alpha ?? 1);
    const rec = { key: extra.key, spr, label, walking: false };
    this.sceneExtras.push(rec);
    return {
      obj: spr.image, followers: [label], nameKo: extra.nameKo, headY: this.charTopFromFeet - 6,
      setFacing: (d: CineDir) => spr.setDir(d),
      setWalking: (on: boolean) => { rec.walking = on; },
      keepPosition: true,
    };
  }

  private clearSceneExtras(): void {
    for (const e of this.sceneExtras) { e.spr.destroy(); e.label.destroy(); }
    this.sceneExtras = [];
  }

  /**
   * 목표 장면 재생 → 끝나면 그 목표만 닫힌다(`scene` 이벤트). 상대가 이 필드에 없으면 임시 배우가 걸어와 만난다.
   * 이 함수가 167차의 핵심 계약이다 — **대화창 클릭이 목표를 닫는 경로는 더 이상 없다.**
   */
  private playQuestScene(questId: string, objectiveIndex: number): void {
    const def = questSceneFor(questId, objectiveIndex, {
      regionId: this.region, fieldNpcIds: this.storyNpcs.map((n) => n.def.npcId),
      // 장소 자막은 지금 서 있는 곳 — 퀘스트가 적어 둔 무대(병실·부산)를 쓰면 화면과 어긋난다(168차)
      placeKo: this.node.name, placeEn: this.node.nameEn,
      has: (itemId) => !!InventoryStore.find(itemId),   // 235차 — 실제 물건을 쓰는 장면(M7-04 가족사진)
      // 237차 — N19-8 첫물: 가방(보관함 아님)에 든 텃밭 수확물 하나
      //  280차 — 낱개를 먼저 건넨다(포장한 팩이 앞에 있으면 딸기 25개 한 팩이 통째로 빠졌다)
      produce: () => {
        const held = InventoryStore.items.filter((i) => i.slot >= 0 && i.qty > 0 && isProduceItem(i));
        return (held.find((i) => !looseOfPack(i.id)) ?? held[0])?.id ?? null;
      },
    });
    if (!def) return;
    this.clearSceneExtras();
    const extras: Record<string, CineActor> = {};
    for (const ex of def.extras) { const a = this.spawnSceneExtra(ex); if (a) extras[ex.key] = a; }
    const roles: Record<string, string> = {};
    for (const [k, v] of Object.entries(def.roles)) if (!extras[k]) roles[k] = v;
    const ok = this.playCinematic(def.script, roles, () => {
      let chained = false;
      if (!def.noComplete) {   // 235차 — 물건을 안 들고 왔으면 닫지 않는다
        // 237차 — 장면에서 건넨 물건은 실제로 가방에서 빠진다(N19-8 첫물)
        if (def.consumeItemId && InventoryStore.find(def.consumeItemId)) InventoryStore.removeQty(def.consumeItemId, 1);
        StoryStore.event({ kind: 'scene', questId, objectiveIndex });
        // 385 — 의뢰인과의 장면이 마지막 목표였으면 곧장 끝내는 대본(다시 말 걸기 · 「도와줄 일」 고르기 없이)
        const withGiver = (q: { giver: string }): boolean => Object.values(def.roles).includes(q.giver) || def.extras.some((e) => e.npcId === q.giver);
        chained = this.continueToClosing(questId, withGiver, () => this.clearSceneExtras());
      }
      if (!chained) this.clearSceneExtras();   // 385 — 이어지면 걸어온 사람은 대화가 끝날 때 거둔다
      this.refreshQuestMarkers(true);
    }, extras);
    if (!ok) this.clearSceneExtras();
  }

  /**
   * 385 — 마지막 목표가 의뢰인과 마주하는 장면 · 행동이었으면, 그것이 끝나는 순간 그 사람과의 끝내는 대본을 곧장 연다
   * (사용자 「대화 스토리가 끝나면서 보상이 지급되어야 하는데, 보상 지급을 위한 별도의 말 걸기 및 종료 씬 … 중복」 · 결정 「장면이 끝나면 곧장 끝내는 대본으로」).
   * 다른 인물과의 장면 뒤 의뢰인에게 돌아가 보고하는 편은 그대로 둔다(`withGiver`가 거짓).
   */
  private continueToClosing(questId: string, withGiver: (q: { giver: string }) => boolean, after?: () => void): boolean {
    const q = STORY_QUESTS.find((x) => x.id === questId);
    if (!q || !withGiver(q)) return false;
    if (!StoryStore.questsForNpc(q.giver, this.region).completable.some((x) => x.id === questId)) return false;
    // 컷씬이 걷힌 다음 프레임에 연다(카메라가 주인공으로 돌아온 뒤). 못 열면 뒷정리만
    this.time.delayedCall(120, () => {
      if (!this.scene.isActive() || this.cinematicActive || this.popupStack.length > 0) { after?.(); return; }
      this.openDialogue(q.giver, undefined, true, after);
    });
    return true;
  }

  /** 대화·선택 계통 행동 — 고른 태도가 장면으로 흐르고, 장면이 끝나야 단계가 오른다 */
  private playActionChoiceScene(questId: string, objectiveIndex: number, choiceId: string): void {
    const q = STORY_QUESTS.find((x) => x.id === questId);
    const o = q?.objectives[objectiveIndex];
    if (!q || !o?.actionKey) return;
    const spec = storyActionSpec(o.actionKey);
    const choice = spec.choices.find((c) => c.id === choiceId);
    const sc = storyActionScene(o.actionKey);
    const step = StoryStore.actionStep(questId, objectiveIndex);
    const partner = this.actionActorNpcId(o.actionKey);
    const stepLine = spec.stepsKo[Math.min(step, spec.stepsKo.length - 1)];
    const script: CineScript = {
      id: `action-choice-${o.actionKey}-${step}`,
      placeKo: sc.placeKo,
      steps: [
        { kind: 'focus', who: partner ? 'partner' : 'player', ms: 440 },
        ...(partner ? [{ kind: 'faceTo' as const, who: 'partner', target: 'player' }, { kind: 'faceTo' as const, who: 'player', target: 'partner' }] : []),
        { kind: 'say', who: 'player', thought: true, text: stepLine },
        ...(choice ? [{ kind: 'say' as const, who: 'player', text: choice.replyKo, bubble: '...' }] : []),
        ...(partner ? [{ kind: 'say' as const, who: 'partner', text: sc.linesKo[1], bubble: '...' }]
          : [{ kind: 'say' as const, who: 'player', thought: true, text: sc.linesKo[1] }]),
        { kind: 'say', who: 'player', thought: true, text: sc.linesKo[0] },
      ],
    };
    const roles: Record<string, string> = { player: 'player' };
    if (partner) roles.partner = partner;
    this.playCinematic(script, roles, () => {
      this.suppressActionScene = true;
      StoryStore.finishActionChoice(questId, objectiveIndex, choiceId);
      this.suppressActionScene = false;
      this.hud?.pushLog(`[할 일] ${sc.titleKo} — 진행 ${StoryStore.actionStep(questId, objectiveIndex)}/${spec.stepsKo.length}`);
      this.refreshQuestMarkers(true);
      this.continueToClosing(questId, (x) => partner === x.giver);   // 385 — 의뢰인 앞에서 고른 마지막 단계면 곧장 끝내는 대본
    });
  }

  /** N18-6 전용 3부작 외의 행동도 성공 직후 결과를 짧게 보여준다. */
  private showActionProgressScene(key: import('@tra/core').StoryActionKey, step: number): void {
    if (key === 'label_violation_review' || this.suppressActionScene || !this.scene.isActive()) return;
    // 235차 — 창(면허 · 장비 · 쿨러 · 지도)을 연 채 오른 단계는 창을 다 닫은 뒤에 장면을 튼다(창 위로 컷씬이 덮이지 않게)
    if (this.popupStack.length > 0 || this.cinematicActive) { this.pendingProgressScene = { key, step }; return; }
    const sc = storyActionScene(key);
    if (!sc || step < 1 || step > 3) return;
    const partner = this.actionActorNpcId(key);
    const script: CineScript = {
      id: `action-${key}-${step}`,
      placeKo: sc.placeKo,
      steps: [
        { kind: 'focus', who: 'player', ms: 440 },
        { kind: 'say', who: 'player', thought: true, text: sc.linesKo[0] },
        ...(partner ? [{ kind: 'say' as const, who: 'partner', text: sc.linesKo[1] }]
          : [{ kind: 'say' as const, who: 'player', thought: true, text: sc.linesKo[1] }]),
      ],
    };
    const roles: Record<string, string> = { player: 'player' };
    if (partner) roles.partner = partner;
    this.playCinematic(script, roles, () => {
      this.hud?.pushLog(`[할 일] ${sc.titleKo} — 진행 ${step}/3`);
    });
  }

  /** 235차 — 창이 열린 채 오른 행동 단계의 결과 장면(마지막 창이 닫히면 튼다) */
  private pendingProgressScene: { key: import('@tra/core').StoryActionKey; step: number } | null = null;

  private flushPendingProgressScene(): void {
    const p = this.pendingProgressScene;
    if (!p || this.popupStack.length > 0 || this.cinematicActive) return;
    this.pendingProgressScene = null;
    this.showActionProgressScene(p.key, p.step);
  }

  /** 현재 행동의 발주 인물을 이 지역의 실제 배우로 찾는다. */
  private actionActorNpcId(key: import('@tra/core').StoryActionKey): string | undefined {
    const quest = STORY_QUESTS.find((q) => StoryStore.isActive(q.id) && q.objectives.some((o) => o.actionKey === key));
    const giver = quest?.giver;
    if (giver && this.storyNpcs.some((n) => n.def.npcId === giver)) return giver;
    return this.storyNpcs.find((n) => n.def.npcId !== giver)?.def.npcId;
  }

  /** 166차 — NPC 시스템이 쓰는 지형 접근자 (씬 내부를 넘기지 않는다) */
  private get npcHost(): NpcFieldHost {
    return {
      cols: this.cols, rows: this.rows, tr: TR,
      terrainAt: (c, r) => this.terrainAt(c, r),
      isWalkable: (c, r) => this.isWalkable(c, r),
      offRoad: (c, r) => this.offRoadAt(c * TR + TR / 2, r * TR + TR / 2) && this.offRoadAt(c * TR + TR / 2, r * TR + TR - 2),
      inView: (c, r) => !this.hiddenBehindBuilding(c, r),
      canStep: (c0, r0, c1, r1) => !this.chunks
        || this.chunks.stepOk(c0, r0, c1 > c0 ? 'e' : c1 < c0 ? 'w' : r1 > r0 ? 's' : 'n'),
      armorAt: (c, r) => (this.chunks?.breakwaterClassAt(c, r) ?? 0) >= 2,
      reserveLane: (cells) => this.chunks?.reserveFishingLane(cells),   // 398 매어 둔 배가 비켜 선다
    };
  }

  /** 스토리 인물 하나를 세운다 — 외형 · 자유 행동 · 이름표 · 집 문(있으면). 목록에 넣는 것은 부르는 쪽 */
  private spawnStoryNpc(def: StoryNpcPlacement, guestOf?: string): (typeof this.storyNpcs)[number] {
    const { col, row } = this.nearestStandable(def.tx ?? 0, def.ty ?? 0);   // 277차 — 차도 밖 칸
    const npcCfg = dressedOf(def.npcId);   // 359 — 날씨 차림(표식 · 앞치마 · 장화는 그대로)
    const ai = new StoryNpcActor(this, this.npcHost, npcCfg, col, row, def.behavior ?? 'wander', def.facing ?? 'down');
    trackSprite(def.npcId, undefined, npcCfg, ai.walker.spr);
    const x = ai.x, y = ai.y;
    const actor = ai.image;
    const npc = getStoryNpc(def.npcId);
    const label = this.add.text(x, y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP, npc?.nameKo ?? def.npcId, {
      ...worldLabelStyle(10),
    }).setOrigin(0.5, 1).setDepth(20 + y * Y_SORT.k + 0.0007);
    if (import.meta.env.DEV && def.behavior === 'fishing' && !ai.fishingSpotFound) {
      console.warn(`[FieldNpc] ${def.npcId}: 앵커 5x5 안에 물가가 없어 낚시 대신 배회한다 (${col},${row})`);
    }
    const entry: (typeof this.storyNpcs)[number] = { def, x, y, actor, label, ai, guest: guestOf };
    if (def.home) this.buildNpcDoor(entry, def.home);
    return entry;
  }

  /**
   * 291차 — 출장 나온 사람을 맞춘다. 집 자리가 이 지역에 없는 의뢰인 · 대화 상대를 이 지역 이야기가 부르면
   * 출장 자리(`STORY_GUEST_ANCHORS`) 둘레에 세우고, 부른 이야기가 끝나면 돌려보낸다.
   * 말을 거는 중(창 · 장면)에는 바꾸지 않는다 — 대화 상대가 눈앞에서 사라지면 안 된다.
   */
  /**
   * 294차 — 지나다니는 사람 상한(땅 넓이). 표본 4,000칸 중 걷는 땅 비율 × 전체 칸 ÷ 1,500 · 최소 6 · 최대 maxCount.
   *  속초(약 1.2M칸)는 상한에 닿아 그대로 120, 독도(594×325 · 바다 94%)는 6~7명.
   */
  private ambientLandCap(maxCount: number): number {
    const host = this.npcHost;
    const total = host.cols * host.rows;
    if (!total) return maxCount;
    const n = Math.min(4000, total);
    let seed = (0x9e3779b9 ^ total) >>> 0;
    const rnd = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    let land = 0;
    for (let i = 0; i < n; i++) {
      const c = Math.floor(rnd() * host.cols), r = Math.floor(rnd() * host.rows);
      if (host.isWalkable(c, r)) land++;
    }
    const landTiles = (land / n) * total;
    return Math.max(6, Math.min(maxCount, Math.round(landTiles / 1500)));
  }

  private syncStoryGuests(initial = false): void {
    if (!initial && (this.uiBlocked || this.interior)) return;
    const anchor = STORY_GUEST_ANCHORS.find((a) => a.regionId === this.region);
    const here = !!anchor && (!anchor.dataRegion || anchor.dataRegion === this.seamlessDef?.dataRegion);
    const want = here ? StoryStore.guestsIn(this.region) : [];
    const wantIds = new Set(want.map((g) => g.npcId));
    let changed = false;
    // 돌아갈 사람
    for (const n of [...this.storyNpcs]) {
      if (!n.guest || wantIds.has(n.def.npcId)) continue;
      n.ai?.destroy(); n.label.destroy(); n.mark?.destroy();
      this.storyNpcs.splice(this.storyNpcs.indexOf(n), 1);
      if (this.nearNpc === n.def) this.nearNpc = null;
      changed = true;
    }
    // 새로 온 사람 — 집 자리로 이미 서 있으면 건너뛴다
    let slot = this.storyNpcs.filter((n) => n.guest).length;
    for (const g of want) {
      if (!anchor || this.storyNpcs.some((n) => n.def.npcId === g.npcId)) continue;
      const [dx, dy] = STORY_GUEST_OFFSETS[slot % STORY_GUEST_OFFSETS.length];
      slot++;
      const def: StoryNpcPlacement = {
        npcId: g.npcId, regionId: this.region, dataRegion: anchor.dataRegion,
        tx: anchor.tx + dx, ty: anchor.ty + dy, behavior: 'wander',
      };
      this.storyNpcs.push(this.spawnStoryNpc(def, g.questId));
      changed = true;
    }
    if (changed && !initial) {
      StoryStore.setFieldNpcs(this.storyNpcs.map((n) => n.def.npcId));
      this.refreshQuestMarkers(true);
    }
  }

  /**
   * 지역에 배치된 스토리 NPC — 인물마다 고유 외형(`characterOf`, 138차) + 자유 행동(`StoryNpcActor`, 166차).
   * 이름표는 씬이 들고 매 프레임 본체를 따라간다(`updateFieldNpcs`).
   */
  private placeStoryNpcs(): void {
    this.storyNpcs = [];
    for (const def of STORY_NPC_PLACEMENTS) {
      if (def.regionId !== this.region) continue;
      if (def.dataRegion && def.dataRegion !== this.seamlessDef?.dataRegion) continue;   // 263차 — 데이터 지역이 여럿인 지역은 그 필드에서만
      // 178차 — 좌표 없는 등록은 **지역 안내 전용**이다(무대가 아직 없는 인물). 세우지 않는다.
      if (def.tx === undefined || def.ty === undefined) continue;
      this.storyNpcs.push(this.spawnStoryNpc(def));
    }
    this.syncStoryGuests(true);   // 291차 — 이 지역 이야기로 출장 나온 사람
    this.refreshNpcRoutines(true);   // 214차 — 지금 시각에 집에 있는 사람은 문 안으로
    StoryStore.setFieldNpcs(this.storyNpcs.map((n) => n.def.npcId));   // 167차 — 장면 입구 판정
    this.refreshQuestMarkers(true);
    // 166차 — 마을 사람: 스토리 NPC 앵커를 피해 결정적으로 흩어 놓는다
    // ⚠ 홈타운(집)은 시골 외곽이라 지나다니는 사람을 만들지 않는다 (177차 사용자 지시)
    this.ambientNpcs?.destroy();
    this.ambientNpcs = undefined;
    if (this.region !== 'hometown') {
      this.ambientNpcs = new AmbientNpcSystem(this, this.npcHost);
      // 214차 — 지나다니는 사람 수도 시각을 따른다(한밤 ¼ · 늦은 밤/새벽 ½ · 낮 전부). 씬에 들어올 때 정한다.
      const hr = Math.floor(this.routineClock().min / 60);
      // 298차 — 축제: 절정 주 두 배 · 축제 달 1.25배(땅 넓이 상한은 그대로)
      const fest = activeFestivalsOfRegion(GameState.currentRegionId, festivalNow())[0];
      const festMul = fest?.phase === 'peak' ? FESTIVAL_PEAK_CROWD : fest ? 1.25 : 1;
      const crowd = Math.round((hr < 5 ? 30 : hr < 7 || hr >= 22 ? 60 : 120) * festMul);
      // 294차 — 땅 넓이 상한: 걷는 땅이 좁은 섬(독도 — 약 1만 칸)에 낮 120명이 몰려 한 화면에 12명이 섰다. 1,500칸당 한 명 · 최소 6.
      this.ambientNpcs.spawn(`${this.region}:${this.mapId}`, this.storyNpcs.map((n) => ({ c: Math.floor(n.x / TR), r: Math.floor((n.y - 1) / TR) })), Math.min(crowd, Math.round(this.ambientLandCap(crowd) * festMul)));   // 298차 — 절정 주는 땅 상한도 두 배(1,500칸당 2명)
    }
    this.townTalk?.destroy();
    this.townTalk = this.ambientNpcs ? new TownTalk(this) : undefined;
    if (import.meta.env.DEV) DevHooks.townTalkNow = () => this.townTalk?.devNow();
    // 368차 — 지나는 개(행인 몇이 데리고 걷는다)
    this.passDogs?.destroy();
    this.passDogs = this.ambientNpcs ? new PasserbyDogs(this, walkHashStr(`${this.region}:${this.mapId}`), (y) => 20 + y * Y_SORT.k + 0.0004) : undefined;
    this.events.once('shutdown', () => {
      this.sceneExtras = [];   // 씬이 내려가며 오브젝트는 같이 파괴된다
      this.ambientNpcs?.destroy(); this.ambientNpcs = undefined;
      this.townTalk?.destroy(); this.townTalk = undefined; DevHooks.townTalkNow = undefined;
      this.passDogs?.destroy(); this.passDogs = undefined;
      for (const n of this.storyNpcs) n.ai?.destroy();
    });
  }

  // ── 214차 — 인물 일과 (집 ↔ 일터 · 문 두드리기) ──

  /** 일과 판정 시각 — 실제 KST(하네스는 `devRoutineClock`) */
  private routineClock(): { min: number; wd: number } {
    if (this.devRoutineClock) return this.devRoutineClock;
    const k = kstParts(new Date());
    const wd = ['일', '월', '화', '수', '목', '금', '토'].indexOf(k.dow);
    return { min: Number(k.hh) * 60 + Number(k.mi), wd };
  }

  /**
   * 집 문 앞 칸 + 문 그림. 문 앞 칸은 건물 바로 아래 보도(데이터는 대략값 — 가장 가까운 걸을 수 있는 칸으로 스냅).
   * 문은 건물 아랫변에 붙인 작은 나무문 — 집에 있으면 문 위 창(채광창)에 불이 켜진다.
   */
  private buildNpcDoor(n: (typeof this.storyNpcs)[number], home: { tx: number; ty: number; labelKo: string }): void {
    // 340차 — 재설계 지도: 집 자리에서 가장 가까운 살림집의 문 앞이 그 사람 집이다(문 그림은 그 집 정면에 이미 있다 — 등불만 단다).
    //   같은 집 자리를 쓰는 식구는 같은 집, 다른 집 자리끼리는 다른 집.
    const dh = this.designHome(home.tx, home.ty);
    if (dh) {
      const x = dh.col * TR + TR / 2, y = dh.row * TR + TR;
      n.door = { x, y, c: dh.col, r: dh.row };
      const k = TR / 32;
      n.doorLight = this.add.rectangle(x, dh.row * TR - 27 * k, 9 * k, 3 * k, 0xffd884, 1).setDepth(20 + y * Y_SORT.k + 0.0003).setVisible(false);
      return;
    }
    const { col, row } = this.nearestStandable(home.tx, home.ty);   // 277차 — 차도 밖 칸
    const x = col * TR + TR / 2, y = row * TR + TR;
    n.door = { x, y, c: col, r: row };
    const top = row * TR;   // 건물 아랫변 = 문 앞 칸의 윗변
    // 건물 그림(바닥선 기준 20 + y·0.001)보다 위 — 문은 문 앞 칸의 발 좌표로 정렬한다(그 칸 앞 사람은 문을 가린다)
    const g = this.add.graphics().setDepth(20 + y * Y_SORT.k + 0.0002);
    const w = 16, h = 24;
    g.fillStyle(0x3b2617, 1); g.fillRect(x - w / 2 - 2, top - h - 2, w + 4, h + 2);          // 문틀
    g.fillStyle(0x7a4f2c, 1); g.fillRect(x - w / 2, top - h, w, h);                           // 문짝
    g.fillStyle(0x8f6037, 1); g.fillRect(x - w / 2 + 2, top - h + 3, w - 4, 8); g.fillRect(x - w / 2 + 2, top - h + 13, w - 4, 8);   // 널판
    g.fillStyle(0xd9b45a, 1); g.fillRect(x + w / 2 - 5, top - h / 2, 2, 3);                   // 손잡이
    g.fillStyle(0x5d5d5d, 1); g.fillRect(x - w / 2 - 3, top, w + 6, 3);                       // 문턱
    n.doorG = g;
    n.doorLight = this.add.rectangle(x, top - h - 6, w - 2, 5, 0xffd884, 1).setDepth(20 + y * Y_SORT.k + 0.0003).setVisible(false);
  }

  /** 341차 — 소품 움직임에 쓰는 바람(2초마다 다시 읽는다). dev에서는 `globalThis.__WIND = [m/s, 불어오는 쪽 도]`로 바꿔 본다 */
  private animWind = { at: -1e9, ms: 0, deg: 0 };
  private stepPropAnims(time: number): void {
    this.liveTanks?.update(Math.min(100, time - this.tankAnimAt)); this.tankAnimAt = time;
    if (!this.chunks && this.homeSway.length === 0) return;
    if (time - this.animWind.at > 2000) {
      const kma = ExternalDataStore.getKmaWeather(this.region);
      const marine = ExternalDataStore.getRegionMarineWeather(this.region);
      const env = GameState.environment.environment;
      const dev = import.meta.env.DEV ? (globalThis as { __WIND?: [number, number] }).__WIND : undefined;
      this.animWind = {
        at: time,
        ms: dev?.[0] ?? kma?.windSpeedMs ?? marine?.windSpeedMs ?? env?.weather.windSpeedMs ?? 0,
        deg: dev?.[1] ?? kma?.windDirectionDeg ?? env?.weather.windDirectionDeg ?? 270,
      };
    }
    if (!this.chunks) {
      // 386 — 홈타운 마당 나무(구운 그림) — 심리스 소품과 같은 흔들림 칸
      for (const a of this.homeSway) {
        if (!a.img.active) continue;
        const k = swayFrame(time, this.animWind.ms, this.animWind.deg, a.img.x, a.img.y, a.phase) + 2;
        if (k !== a.cur) { a.cur = k; a.img.setTexture(a.frames[k]!); }
      }
      return;
    }
    this.chunks.updatePropAnims(time, this.animWind.ms, this.animWind.deg, this.cameras.main.worldView);
    this.stepWaves(time);
    this.stepSplashes(Math.min(100, time - this.splashAt)); this.splashAt = time;
    // PIXEL_GRID 6(3) — 밤 창 불: 분이 바뀔 때마다 시각을 알려 준다(켜진 창이 한 창씩 바뀐다)
    if (time >= this.winHourAt) {
      this.winHourAt = time + 15000;
      const h = kstHourFloat();
      this.chunks.setWindowHour(Math.round(h * 60) / 60);
    }
  }
  /** MOTION_FX 1단계 — 물 위 파도 띠(배 항적 · 떨어진 것 · 던진 채비) · 바탕 너울 · 물 흐름 */
  private readonly waves = new WaveField();
  private waveFx?: WaveFx;
  /** MOTION_FX 2 — 부잔교(자리 · 그림 · 지금 물이 빠진 칸 수) */
  private pontoons?: Pontoons;
  private pontoonSpots: PontoonSpot[] = [];
  private pontoonTide = 0;
  /** 357(2) — 안벽 V자 계단 물 그림 · 지역 조차 칸 수(만조에 차오르는 높이 = (조차 칸 − 빠진 칸) × 3px) */
  private stairWaterG?: Phaser.GameObjects.Graphics;
  private tideKMax = 2;

  /** 357(2) — 안벽 계단에 지금 차오른 물 높이(px · 안벽 앞면 18px 중 아래부터) */
  private quayStairRise(): number {
    return Math.max(0, Math.min(14, Math.round((this.tideKMax - this.pontoonTide) * 3)));
  }

  /** 357(2) — 계단 모양(구운 모형 `qstair_cut`과 같은 값): 가운데 평지 반폭 · 한쪽 계단 폭 · 단 수 · 파 넣은 깊이 */
  private static readonly STAIR_SHAPE = {
    small: { flat: 4, sw: 28, n: 5, D: 12 },
    wide: { flat: 32, sw: 64, n: 6, D: 64 },
  } as const;

  /** 357(2) — 계단 가운데에서 |dx|만큼 떨어진 자리의 디딤 높이(상판에서 내려간 px — 양 끝 첫 단 → 가운데 평지 17) */
  private static stairDrop(dx: number, kind: 'small' | 'wide' = 'small'): number {
    const sh = RegionFieldScene.STAIR_SHAPE[kind];
    const a = Math.abs(dx), W = sh.flat + sh.sw;
    if (a < sh.flat) return 17;
    if (a >= W) return 0;
    const i = Math.min(sh.n - 1, Math.floor((W - a) / (sh.sw / sh.n)));
    return Math.round((18 * (i + 1)) / (sh.n + 1));
  }

  /** 357(2) — 발밑이 안벽 V자 계단(파 넣은 반 칸) 안이면 내려간 px(물에 잠긴 단은 마른 단까지만). 아니면 null */
  private quayStairOffset(x: number, feetY: number): number | null {
    const st = this.chunks?.quayStairs;
    if (!st || st.size === 0) return null;
    const c = Math.floor(x / TR), r = Math.floor((feetY - 1) / TR);
    const sp = st.get(r * this.cols + c);
    if (!sp || feetY < sp.y - RegionFieldScene.STAIR_SHAPE[sp.kind].D + 1) return null;
    const dry = 18 - this.quayStairRise() - 1;
    const drop = RegionFieldScene.stairDrop(x - sp.x, sp.kind);
    if (drop <= dry) return drop;
    // 물에 잠긴 단 — 가장 깊은 마른 단 높이까지만
    let best = 0;
    for (let dx = 0; dx <= 96; dx++) { const d = RegionFieldScene.stairDrop(dx, sp.kind); if (d <= dry && d > best) best = d; }
    return best;
  }

  /** 357(2) — 화면 안 안벽 계단마다 차오른 물(파낸 자리 안 · 앞면 아래쪽)을 그린다 */
  private drawStairWater(view: Phaser.Geom.Rectangle): void {
    const g = this.stairWaterG, st = this.chunks?.quayStairs;
    if (!g) return;
    g.clear();
    if (!st || st.size === 0) return;
    const rise = this.quayStairRise();
    if (rise <= 0) return;
    const line = 18 - rise;                                                     // 상판에서 물낯까지(px)
    const seen = new Set<string>();
    for (const sp of st.values()) {
      const key = `${sp.x},${sp.y}`;
      if (seen.has(key)) continue;                                              // 넓은 계단은 세 칸이 한 자리
      seen.add(key);
      if (sp.x < view.x - 120 || sp.x > view.right + 120 || sp.y < view.y - 80 || sp.y > view.bottom + 40) continue;
      const sh = RegionFieldScene.STAIR_SHAPE[sp.kind], W = sh.flat + sh.sw;
      // 앞면 아래쪽 띠(계단 폭 전체)
      g.fillStyle(0x2e6a94, 0.88).fillRect(sp.x - W, sp.y + line, W * 2, rise + 1);
      // 파낸 자리 안 — 물낯보다 깊은 단 위(물낯 평면 = 파 넣은 깊이만큼 뒤에서부터)
      for (let dx = -W + 1; dx < W; dx++) {
        if (RegionFieldScene.stairDrop(dx, sp.kind) <= line) continue;
        g.fillRect(sp.x + dx, sp.y - sh.D + line, 1, sh.D);
      }
      g.fillStyle(0xcfe8f5, 0.55).fillRect(sp.x - W, sp.y + line, W * 2, 1);     // 물낯 반짝 줄
    }
  }
  private waveEnvAt = 0;
  private waveStepAt = 0;
  private stepWaves(time: number): void {
    const dt = this.waveStepAt ? Math.min(0.1, (time - this.waveStepAt) / 1000) : 0;
    this.waveStepAt = time;
    if (time >= this.waveEnvAt) {
      // 2초마다 실측 파고 · 바람 · 물때(몇 물 → 조류 세기) · 흐름 단계(물돌이 0.25배 …)
      this.waveEnvAt = time + 2000;
      let currentStrength = 0.5, flowMult = 1;
      try { currentStrength = calculateTideInfo().currentStrength; flowMult = TIDE_FLOW_PROFILE[tideFlowStateAt().phase].currentMult; } catch { /* 물때 계산 실패 — 보통값 */ }
      this.waves.env = {
        waveM: ExternalDataStore.getWaveHeightM(this.region) ?? 0.5,
        windMs: this.animWind.ms, windFromDeg: this.animWind.deg, currentStrength, flowMult,
      };
      // MOTION_FX 2 — 부잔교 높이: 물이 빠진 정도(만조 0 · 간조 1) × 지역 조차 칸 수
      // 380차 — 물높이는 국립해양조사원 조석 예보(못 받으면 계산 물때) — 부잔교 · 물가선이 같은 값을 쓴다
      const dr = this.seamlessDef?.dataRegion ?? '';
      const tide = TideForecastStore.levelFor(dr);
      if (this.pontoons || this.stairWaterG) {
        const springK = Math.max(0.4, Math.min(1, tide.rangeCm / Math.max(1, FALLBACK_TIDE_RANGE_CM[dr] ?? tide.rangeCm)));
        this.pontoonTide = (1 - tide.level01) * this.tideKMax * springK;
      }
      this.tideShore?.setTide(tideExposureSteps(tide.level01, intertidalSteps(tide.rangeCm, dr)), tide.rising);
    }
    this.waves.step(dt);
    const view = this.cameras.main.worldView;
    this.waveFx?.draw(this.waves, view);
    this.tideShore?.draw(view);   // 380차 — 드러난 갯벌 그림(보이는 청크만)
    this.chunks?.updateFloaters(view);
    if (this.pontoons) { const waves = this.waves; this.pontoons.update(this.pontoonTide, (x, y) => waves.sample(x, y).h, view); }
    this.drawStairWater(view);
    // 배 항적 띠가 테트라포드 · 방파제 물가에 닿으면 그 자리에 물보라(띠 높이만큼)
    if (dt > 0 && this.waves.rings.length && this.chunks) {
      const pts = this.chunks.splashPointsIn(view);
      for (let i = 0; i < pts.length && this.splashLive < 20; i += 2) {
        const a = this.waves.crossing(pts[i]!, pts[i + 1]!, dt);
        if (a > 0.18) this.spawnSplash(pts[i]!, pts[i + 1]!, a * 2.2);
      }
    }
  }

  /** PIXEL_GRID 6(3) — 다음 창 불 시각 갱신(씬 시간 ms) */
  private winHourAt = 0;

  /** PIXEL_GRID 5(5) — 테트라포드에 부딪히는 물보라(사용자 답 「물보라 + 거품 · 파고 연동」). 지금 떠 있는 수 · 쌓인 몫 */
  private splashLive = 0;
  private splashAcc = 0;
  private splashAt = 0;
  private stepSplashes(delta: number): void {
    if (!this.chunks) return;
    const cam = this.cameras.main.worldView;
    const wave = Math.max(0.2, Math.min(3.5, ExternalDataStore.getWaveHeightM(this.region) ?? 0.5));
    const pts = this.chunks.splashPointsIn(cam);
    if (pts.length === 0) return;
    // 파고가 높을수록 자주 · 크게(보이는 물보라 자리 수에 비례 — 1m에 자리 하나당 약 7초마다)
    this.splashAcc += (delta / 1000) * (pts.length / 2) * (wave / 7);
    while (this.splashAcc >= 1 && this.splashLive < 16) {
      this.splashAcc -= 1;
      const i = (Math.random() * (pts.length / 2)) | 0;
      this.spawnSplash(pts[i * 2]!, pts[i * 2 + 1]!, wave);
    }
    if (this.splashAcc > 3) this.splashAcc = 3;
  }
  private spawnSplash(x: number, y: number, wave: number): void {
    const big = Math.min(1.6, 0.6 + wave * 0.35);
    const depth = 20 + y * Y_SORT.k + 0.002;
    const foam = this.add.ellipse(x, y, 8, 3).setStrokeStyle(1, 0xe8f4fa, 0.85).setDepth(depth);
    this.splashLive++;
    this.tweens.add({ targets: foam, scaleX: 2.6 * big, scaleY: 1.8 * big, alpha: 0, duration: 900, ease: 'Sine.easeOut', onComplete: () => foam.destroy() });
    const n = 4 + ((wave * 2) | 0);
    let left = n;
    for (let k = 0; k < n; k++) {
      const d = this.add.rectangle(x + (Math.random() - 0.5) * 10, y - 1, Math.random() < 0.4 ? 2 : 1, Math.random() < 0.4 ? 2 : 1, 0xf2f9fc, 1).setDepth(depth + 0.0001);
      const up = (6 + Math.random() * 12) * big, dx = (Math.random() - 0.5) * 14 * big;
      this.tweens.add({ targets: d, y: d.y - up, x: d.x + dx * 0.6, duration: 260 + Math.random() * 120, ease: 'Quad.easeOut',
        onComplete: () => this.tweens.add({ targets: d, y: d.y + up * 0.9, x: d.x + dx * 0.4, alpha: 0, duration: 320, ease: 'Quad.easeIn',
          onComplete: () => { d.destroy(); if (--left === 0) this.splashLive--; } }) });
    }
  }

  /** 341차 — 지금 지도의 고가 · 대교. 재설계 지도는 곧게 편 상판(손 패치 `regionPatch.overpasses`는 실제 모양 그대로 둔다 — 편집기가 통째로 저장한다) */
  private fieldOverpasses(): RegionOverpass[] {
    const real = this.regionPatch.overpasses ?? [];
    return this.townDesign ? designOverpasses(this.townDesign, real) : real;
  }

  /** 340차 — 집 자리(칸) → 설계 살림집의 문 앞 칸. 재설계 지도가 아니면 null */
  private designHomeTable?: { doors: { i: number; col: number; row: number; far: number }[]; byHome: Map<string, number>; used: Set<number> };
  private designHome(tx: number, ty: number): { col: number; row: number } | null {
    if (!this.townDesign) return null;
    const t = (this.designHomeTable ??= { doors: designHomeDoors(this.townDesign), byHome: new Map(), used: new Set() });
    const key = `${tx},${ty}`;
    let pick = t.byHome.get(key);
    if (pick === undefined) {
      let best = -1, bd = Infinity;
      t.doors.forEach((d, k) => {
        if (t.used.has(k)) return;
        const dist = Math.hypot(d.col - tx, d.row - ty) + d.far;
        if (dist < bd && this.isWalkable(d.col, d.row) && !this.chunks?.onRoadBand(d.col * TR + TR / 2, d.row * TR + TR / 2)) { bd = dist; best = k; }
      });
      if (best < 0 || bd > 40) return null;
      pick = best; t.byHome.set(key, best); t.used.add(best);
    }
    const d = t.doors[pick];
    return { col: d.col, row: d.row };
  }

  /** 지금 시각에 맞춰 집 ↔ 일터를 옮긴다. `instant` = 페이드 없이(씬 시작) */
  private refreshNpcRoutines(instant: boolean): void {
    const { min, wd } = this.routineClock();
    for (const n of this.storyNpcs) {
      if (!n.door || !n.ai || n.shifting) continue;
      if (this.interiorAt?.npcId === n.def.npcId) continue;   // 216차 — 손님이 집 안에 있는 동안은 집에 머문다
      if (n.holdOut) { if (n.holdOut()) continue; n.holdOut = undefined; }   // 312차 — 장면이 불러낸 사람(말을 걸 때까지 밖에)
      const w = npcWhereabouts(routineOfNpc(n.def.npcId), min, wd);
      const home = w.where === 'home';
      n.homeReason = w.reason;
      if (home === !!n.atHome) continue;
      // 지금 이 사람과 말하는 중이면 다음 평가로 미룬다
      if (!instant && this.nearNpc === n.def && this.popupStack.length > 0) continue;
      if (home) this.npcGoHome(n, instant); else this.npcGoOut(n, instant);
    }
  }

  private npcGoHome(n: (typeof this.storyNpcs)[number], instant: boolean): void {
    const d = n.door!;
    const settle = (): void => {
      n.shifting = false;
      n.atHome = true;
      n.ai?.relocate(d.c, d.r);
      n.actor.setVisible(false).setAlpha(1);
      n.x = d.x; n.y = d.y;
      // 집 이름표는 띄우지 않는다 — 누구 집인지는 문 앞 [F] 안내가 말한다(공방처럼 문이 붙어 있으면 이름표끼리 겹친다)
      n.label.setVisible(false);
      this.placeNpcMark(n);
      n.doorLight?.setVisible(true);
      this.refreshQuestMarkers(true);
    };
    if (instant) { settle(); return; }
    n.shifting = true;
    this.tweens.add({ targets: [n.actor, n.label], alpha: 0, duration: 600, onComplete: () => { n.label.setAlpha(1); settle(); } });
  }

  private npcGoOut(n: (typeof this.storyNpcs)[number], instant: boolean): void {
    n.atHome = false;
    n.doorLight?.setVisible(false);
    n.ai?.relocate();
    n.x = n.ai?.x ?? n.x; n.y = n.ai?.y ?? n.y;
    n.label.setVisible(true).setPosition(n.x, n.y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP).setDepth(20 + n.y * Y_SORT.k + 0.0007);
    n.actor.setVisible(true);
    this.refreshQuestMarkers(true);
    if (instant) { n.actor.setAlpha(1); return; }
    n.shifting = true;
    n.actor.setAlpha(0); n.label.setAlpha(0);
    this.tweens.add({ targets: [n.actor, n.label], alpha: 1, duration: 600, onComplete: () => { n.shifting = false; } });
  }

  /**
   * 장면(컷씬)이 집에 있는 사람을 부르면 — 문 앞으로 나와 선다. 일과 재평가가 장면이 끝난 뒤 다시 들여보낸다.
   */
  private npcStepOut(n: (typeof this.storyNpcs)[number]): void {
    if (!n.atHome || !n.door) return;
    n.atHome = false;
    n.doorLight?.setVisible(false);
    n.ai?.relocate(n.door.c, n.door.r);
    n.x = n.ai?.x ?? n.door.x; n.y = n.ai?.y ?? n.door.y;
    n.label.setVisible(true).setAlpha(1).setPosition(n.x, n.y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP);
    n.actor.setVisible(true).setAlpha(1);
    this.placeNpcMark(n);
  }

  /**
   * 216차 — 집 문 [F] 「들어가기」: 똑똑 → 문이 열리고 안으로 들인다(실내 공간 2단계).
   * 잘 시간(22~05시)이면 들이지 않는다 — 214차처럼 문 앞에서 말한다(`knockDoor`).
   */
  private visitHome(npcId: string): void {
    const n = this.storyNpcs.find((x) => x.def.npcId === npcId);
    const layout = homeLayoutOf(npcId);
    if (!n?.atHome || !layout || n.homeReason === 'sleep') { this.knockDoor(npcId); return; }
    this.playDoorSound(n.def.home?.labelKo ?? npcId);
    this.time.delayedCall(550, () => {
      if (!this.scene.isActive() || this.interior || !n.atHome) return;
      this.enterNpcHome(npcId);
    });
  }

  /** 인물의 집 안으로(하네스도 이 입구를 쓴다 — 헤드리스는 지연 호출이 돌지 않는다) */
  private enterNpcHome(npcId: string): void {
    const n = this.storyNpcs.find((x) => x.def.npcId === npcId);
    const layout = homeLayoutOf(npcId);
    if (!n || !layout) return;
    const name = n.def.home?.labelKo ?? getStoryNpc(npcId)?.nameKo ?? npcId;
    this.enterInterior(null, undefined, name, { layout, npcId, greetKo: homeLineOf(npcId).welcome[0] });
  }

  /** 294차 — 집마다 다른 문 소리(벨 띵동 · 두드림 변주) — `doorStyleOf`(집 이름 해시 · 벨 건물 말) */
  private playDoorSound(labelKo: string): void {
    const st = doorStyleOf(labelKo);
    if (st.bell) playDoorbell(st.variant); else playKnock(st.variant);
  }

  /** 문 두드리기 · 벨 누르기 → (잠깐 뒤) 문이 열리고 평소와 같은 대화(R12) */
  private knockDoor(npcId: string): void {
    const n = this.storyNpcs.find((x) => x.def.npcId === npcId);
    if (!n?.atHome) { this.openDialogue(npcId); return; }
    this.playDoorSound(n.def.home?.labelKo ?? npcId);
    const reason = n.homeReason ?? 'rest';
    this.time.delayedCall(reason === 'sleep' ? 900 : 600, () => {
      if (!this.scene.isActive()) return;
      this.openDialogue(npcId, reason);
    });
  }

  /** 413 지나가는 말 — 창 · 장면 · 실내 · 끝낼 의뢰가 있으면 기다린다(설정 「지나가는 말」) */
  private updateTownTalk(delta: number): void {
    if (!this.townTalk || !this.ambientNpcs) return;
    this.townTalk.update(delta, {
      regionId: this.region, x: this.playerBody.x, y: this.playerBody.y, walkers: this.ambientNpcs.walkerPositions(), view: this.cameras.main.worldView,
      headDy: this.charTopFromFeet - RegionFieldScene.LABEL_GAP,
      busy: () => this.uiBlocked || this.isTransitioning || !!this.interior || loadSettings().streetTalk === false || StoryStore.hasCompletable(),
    });
  }

  /**
   * 166차 — NPC 자율 행동 1프레임. `updateStoryProximity` 뒤·`uiBlocked` 가드 **앞**에서 돈다
   * (인벤토리를 열어도 마을은 계속 산다). 컷씬 중엔 스토리 NPC는 손을 떼고(`paused`) 이미지 좌표만 되읽는다.
   * 이름표·마커·[F] 판정·가이드 화살표는 전부 `n.x/n.y`를 보므로 여기서 되받아 적는다.
   */
  private updateFieldNpcs(delta: number): void {
    const cam = this.cameras.main;
    if (!this.cinematicActive) this.ambientNpcs?.update(delta, cam.midPoint.x, cam.midPoint.y);
    this.wardrobeMs += delta;
    if (this.wardrobeMs >= 1000) {
      this.wardrobeMs = 0; tickWardrobe(cam.worldView);   // 359 — 화면 밖 사람부터 날씨 차림으로
      const kind = ExternalDataStore.getWeatherKind(this.region);
      this.umbrellaWeather = (kind === 'rain' || kind === 'shower' || kind === 'sleet' || kind === 'snow') && !regionWindy(this.region);
      this.dripWeather = kind === 'rain' || kind === 'shower';
    }
    this.updatePlayerUmbrella();
    this.umbrellaDrips?.update(delta, this.dripWeather && !this.interior, cam.worldView);
    const px = this.playerBody.x, py = this.playerBody.y;
    this.swayNpcMarks(this.time.now);
    if (this.cinematicActive) {
      // 167차 — 컷씬 배우들의 걷기 프레임(임시 배우·트리거 인물·플레이어)
      for (const e of this.sceneExtras) { e.spr.update(delta, e.walking); e.spr.image.setDepth(20 + (e.spr.image.y - e.spr.footPad) * Y_SORT.k + 0.0006); }
      for (const t of this.storyTriggers) if (t.actor) t.actor.spr.update(delta, t.actor.walking);
      this.charSprite?.update(delta, this.playerCineWalking);
    }
    // 214차 — 일과(집 ↔ 일터)는 5초마다 다시 본다(실시간 시계라 그보다 촘촘할 필요가 없다)
    this.routineAt += delta;
    if (this.routineAt >= 5000 && !this.cinematicActive) { this.routineAt = 0; this.refreshNpcRoutines(false); }
 const stagePartner = this.dialogueStage?.isOpen ? this.dialogueStage.partnerId : '';
    for (const n of this.storyNpcs) {
      if (!n.ai || n.atHome) continue;
      if (n.def.npcId === stagePartner) continue;   // 286차 — 대본 장면 중인 상대는 무대가 움직인다(돌아서기 · 끄덕이기)
      const hold = !this.cinematicActive && (this.nearNpc === n.def || (this.popupStack.length > 0 && Math.hypot(n.x - px, n.y - 12 - py) < 64)
        // 312차 — 장면이 불러낸 사람은 마주친 자리에 서서 나를 본다(4칸 안 — 멀어지면 평소대로 좌판으로)
        || (!!n.holdOut && Math.hypot(n.x - px, n.y - 12 - py) < 4 * TR));
      n.ai.update(delta, { paused: this.cinematicActive, hold, playerX: px, playerY: py });
      if (this.cinematicActive) continue;   // 컷씬이 이미지·이름표를 직접 옮긴다
      if (n.x === n.ai.x && n.y === n.ai.y) continue;
      n.x = n.ai.x; n.y = n.ai.y;
      n.label.setPosition(n.x, n.y + this.charTopFromFeet - RegionFieldScene.LABEL_GAP).setDepth(20 + n.y * Y_SORT.k + 0.0007);
      this.placeNpcMark(n);
    }
  }

  // ── 136차 — NPC 퀘스트 마커 (필드 머리 위 + 미니맵) ──

  /** 상점 카테고리 → 미니맵 아이콘 키 */
  private static readonly MINI_SHOP_ICON: Record<BuildingKind, string> = {
    convenience: 'mm_conv', mart: 'mm_mart', market: 'mm_market', restaurant: 'mm_food',
    cafe: 'mm_cafe', pub: 'mm_pub', pharmacy: 'mm_pharm', daily: 'mm_daily', nursery: 'mm_nursery', mill: 'mm_mill', tackle: 'mm_tackle', processor: 'mm_mill', hardware: 'mm_hardware', clothes: 'mm_clothes', brand: 'mm_clothes', vet: 'mm_vet',
  };

  /** 상점 POI 마커 (create 1회 — 위치·종류가 고정) */
  private miniShopMarkers: MiniMarker[] = [];
  /** 상호작용 없는 일반 장소 마커 — 바닥 이름표를 대신해 미니맵에만 남는다 (143차) */
  private miniPlaceMarkers: MiniMarker[] = [];
  /** 설정 '장소 이름표' — 끄면 바닥 이름표·점이 사라진다 (기본 끔) */
  private showFieldLabels = false;
  /** 할 일 위치 안내(점멸 화살표) 표시 — 설정 '화면' 탭 (178차) */
  private showQuestGuide = true;
  // ── 178차 — 바닥의 물건(내려놓기/줍기) + 상호작용 겹침 선택 ──
  /** 바닥 아이템 스프라이트 (uid → 표시 객체들) */
  private groundSprites = new Map<string, Phaser.GameObjects.GameObject[]>();
  /** 겹침 선택 패널 (열려 있으면 하나) */
  private interactPanel?: InteractChoicePanel;
  /**
   * 다음 [F]에서 겹침 선택을 건너뛰고 곧바로 실행할 행동.
   * 채집은 **키를 누르고 있는 동안** 진행되는 홀드 동작이라 마우스 클릭으로는 시작할 수 없다 —
   * 선택 창에서 「채집」을 고르면 이 값을 세우고 안내만 띄운 뒤, 바로 다음 [F]를 채집에 넘긴다.
   */
  private interactPrefer: { kind: 'forage'; until: number } | null = null;

  // ── 143차 멀티플레이 — 같은 지역의 다른 사람 (145차 외형·활동·밀어내기) ──
  /** playerId → 스프라이트·이름표·활동 배지 */
  private peerObjs = new Map<string, {
    img: Phaser.GameObjects.Image; tag: Phaser.GameObjects.Text;
    badge?: Phaser.GameObjects.Image; badgeKey?: string;
    /** 203차 — 이름 위 타이틀 한 줄(단 것이 없으면 숨김) */
    title?: Phaser.GameObjects.Text; titleKey?: string;
  }>();
  /** 밀어내기 대상 — 필드에서 실제로 걸어다니는 피어의 발 위치만 (145차) */
  private peerFeet: { x: number; y: number; id: string }[] = [];
  private peerSyncAt = 0;
  /** 305차 — 남의 홈타운 머묾 점검 누적(ms) · 연달아 빠진 횟수 · 이번 진입에서 띄울 안내(내 집으로 돌아온 까닭) */
  private stayCheckAt = 0;
  private stayMiss = 0;
  private stayNotice: string | null = null;
  /** 306차 — 남의 집 구경: 그 집 텃밭(보기만) · 307차 — 마지막으로 입힌 집 모습 판(`VisitSync.guestViewSerial`) */
  private visitFarmStore?: FarmStoreImpl;
  private visitAppliedSerial = 0;
  private questMarkerAt = 0;

  /**
   * NPC 퀘스트 상태 → 마커 아이콘.
   *  노란 물음표 = **말을 걸면 지금 해결/진행되는 것**(완료 가능 · manual 목표 대기)
   *  빨간 느낌표 = 수락 가능한 새 의뢰 보유
   * 메인/서브는 구분하지 않는다(사용자 결정 — 둘 다 가진 NPC에서 표기가 갈라지지 않게).
   */
  private npcMarkerIcon(npcId: string, mini: boolean): string | null {
    const q = StoryStore.questsForNpc(npcId, this.region);
    // 385 — 「지금 차례인」 장면 목표의 상대가 이 사람일 때만(옛 판정은 차례를 보지 않아 수동 목표가 있는 편은 받자마자 「?」가 떴다 — M1-02 얼음 나르는 내내)
    const manualReady = StoryStore.sceneObjectivesFor(npcId).length > 0;
    if (q.completable.length > 0 || manualReady) return mini ? 'mm_ready' : 'mk_ready';
    if (q.offer.length > 0) return mini ? 'mm_quest' : 'mk_quest';
    if (!mini && q.active.length > 0) return 'mk_going';   // 386 — 맡은 일이 진행 중이면 옅은 쪽지(필드만)
    return null;
  }

  /**
   * 386 — 의뢰 쪽지는 **이름표 바로 위 한가운데**에 선다(시안 가안 · 사용자 결정). 건물 · 지붕보다 늘 위(깊이 47 — 밤 · 날씨 막 위)라
   * 건물 뒤에 선 사람도 쪽지는 보인다. 그 사람과 [F]로 말할 수 있을 만큼 가까우면 감춘다(머리 위 안내와 겹치지 않게).
   * 집에 있어 이름표를 감춘 사람은 문 위에 둔다.
   */
  private placeNpcMark(n: (typeof this.storyNpcs)[number]): void {
    if (!n.mark) return;
    const below = QUEST_NOTE_H - QUEST_NOTE_PIN_Y;   // 축(압정)에서 쪽지 바닥까지
    if (n.atHome) { n.mark.setPosition(n.x, n.y - TR - 6 - below).setDepth(QUEST_NOTE_DEPTH); return; }
    const lb = n.label;
    n.mark.setPosition(Math.round(lb.x), Math.round(lb.y - lb.height - 2 - below)).setDepth(QUEST_NOTE_DEPTH);
  }

  /** 386 — 쪽지가 바람에 나부낀다(실측 풍속 — 압정이 축) · 말 걸 거리면 감춘다. 매 프레임 */
  private swayNpcMarks(time: number): void {
    const wind = Math.min(1, this.carryWind().ms / 10);
    for (const n of this.storyNpcs) {
      const m = n.mark;
      if (!m) continue;
      m.setVisible(this.nearNpc !== n.def && !this.cinematicActive && (n.atHome || n.label.visible));
      const ph = n.x * 0.013;
      m.setAngle(Math.sin(time / (520 - wind * 220) + ph) * (2 + wind * 7));
    }
  }

  /** 필드 NPC 머리 위 마커 + 미니맵 마커 갱신 (스토리 상태가 바뀔 때만 실제 교체) */
  private refreshQuestMarkers(force = false): void {
    // 일반 장소(정류장·터미널 등)는 설정을 켰을 때만 — 기본은 거래처·인물만 찍는다
    const markers: MiniMarker[] = this.showFieldLabels
      ? [...this.miniShopMarkers, ...this.miniPlaceMarkers]
      : [...this.miniShopMarkers];
    for (const n of this.storyNpcs) {
      const key = this.npcMarkerIcon(n.def.npcId, false);
      // 387 — 이 사람에게 걸린 의뢰(새 · 끝낼 · 진행 중)가 둘 이상이면 두 장 겹침(사용자 결정)
      const qs = key ? StoryStore.questsForNpc(n.def.npcId, this.region) : null;
      const stack = !!qs && qs.offer.length + qs.completable.length + qs.active.length >= 2;
      const markKey = key ? `${key}${stack ? '#2' : ''}` : undefined;
      if (force || markKey !== n.markKey) {
        n.mark?.destroy();
        n.mark = undefined;
        n.markKey = markKey;
        if (key) {
          // 386 — 쪽지(압정 꽂은 새 부탁 · 도장 찍힌 끝낼 것 · 옅은 진행 중). 압정 자리가 축이라 바람에 그 점을 두고 흔들린다
          ensureQuestNoteTextures(this);
          const kind: QuestNoteKind = key === 'mk_ready' ? 'ready' : key === 'mk_quest' ? 'new' : 'going';
          const [ox, oy] = questNoteOrigin(stack);
          const img = this.add.image(n.x, n.y, (stack ? QUEST_NOTE_STACK_KEY : QUEST_NOTE_KEY)[kind]).setOrigin(ox, oy);
          if (kind === 'going') img.setAlpha(0.8);
          const was = n.prevMarkKey;
          n.mark = img; this.placeNpcMark(n);
          // 새로 생긴 쪽지는 팔랑 내려앉고, 진행 중 → 끝낼 수 있음은 도장을 「쾅」 찍는다
          if (kind === 'ready' && was === 'mk_going') this.tweens.add({ targets: img, scale: { from: 1.6, to: 1 }, duration: 260, ease: 'Back.easeOut' });
          else if (kind === 'new' && was !== 'mk_quest') { const y0 = img.y; img.setY(y0 - 10).setAlpha(0); this.tweens.add({ targets: img, y: y0, alpha: 1, duration: 380, ease: 'Sine.easeOut' }); }
        }
        n.prevMarkKey = key ?? undefined;
        // 216차 — 그 사람 집 안이면 방 안 머리 위 표시도 같이 바꾼다(386 — 진행 중 쪽지는 바깥만)
        if (this.interiorAt?.npcId === n.def.npcId) this.interior?.setMark(n.def.npcId, key === 'mk_going' ? null : key);
      }
      const mk = this.npcMarkerIcon(n.def.npcId, true);
      // 의뢰가 없어도 인물은 미니맵에 남는다 (143차 — 바닥 이름표를 끈 대신)
      const npcDef = getStoryNpc(n.def.npcId);
      const npcName = npcDef?.nameKo ?? n.def.npcId;
      // 200차 — 정보 카드: 나이·직업 한 줄 + 의뢰 상태(범례와 같은 말). 의뢰 이름은 싣지 않는다(대화로 연다 — R3).
      const npcSub = npcDef ? StoryStore.npcRole(n.def.npcId)[getLocale() === 'en' ? 'en' : 'ko'] : undefined;   // 253차 — 가린 직함(R2)
      markers.push(mk
        ? { wx: n.x, wy: n.y - 12, icon: mk, priority: mk === 'mm_ready' ? 3 : 2, label: npcName, sub: npcSub,
          status: mk === 'mm_ready' ? 'ready' : 'quest', moves: true }
        : { wx: n.x, wy: n.y - 12, icon: 'mm_npc', priority: 2, label: npcName, sub: npcSub, moves: true });
    }
    // 155차 — 전체 지도에서 찍은 핀은 미니맵에도 (청록 다이아)
    const pin = MapPinStore.get(this.region);
    if (pin) markers.push({ wx: pin.x, wy: pin.y, icon: 'mm_pin', priority: 4, shape: 'pin', label: '핀', sub: '내가 꽂은 곳' });
    if (this.flora) markers.push(...this.flora.miniMarkers());   // 356차 — 처음 본 들꽃 군락
    this.refreshMillMarks(markers);   // 285차 — 맡긴 일이 다 된 방앗간(문 위 초록 느낌표 · 미니맵 · 전체 지도)
    this.refreshMailMark(markers);    // 296차 — 집 우편함(깃발 · 느낌표 · 미니맵)
    this.lastMiniMarkers = markers;
    this.hud?.setMiniMarkers(markers);
  }

  /** 285차 — 방앗간 문 위 「다 됐다」 표시(가게 key → 그림) */
  private millMarks = new Map<string, Phaser.GameObjects.Image>();
  /** 296차 — 집 앞 우편함 깃발(편지가 있으면 보인다) · 머리 위 느낌표 */
  private mailFlag?: Phaser.GameObjects.Image;
  private mailMark?: Phaser.GameObjects.Image;

  /**
   * 285차 — 맡긴 일이 다 된 방앗간에 초록 느낌표(사용자 「가게 근처나 표지판 쪽에 느낌표 아이콘으로 알림(맵에도 표시)」).
   * 맡긴 방앗간 이름(`MillOrder.shopName`)과 같은 가게에만 — 다른 지역 같은 이름이면 그 지역에서도 뜬다(대기열은 하나다).
   * 다 된 일을 찾아 가면(대기열에서 빠지면) 다음 갱신(600ms)에 걷힌다.
   */
  /** 296차 — 집 앞 우편함: 편지가 있으면 깃발을 올리고 머리 위 느낌표 · 미니맵 표시(홈타운에서만). 편지를 다 받으면 걷힌다 */
  private refreshMailMark(markers: MiniMarker[]): void {
    if (this.region !== 'hometown') return;
    const o = this.homeObjects.find((h) => h.type === 'mailbox');
    if (!o) return;
    const up = this.mailFlagUp();
    if (this.mailFlag?.active) this.mailFlag.setVisible(up);
    // 306차 — 남의 집 우편함은 깃발만(편지 수 · 느낌표 · 지도 표시는 주인 것)
    if (GameState.visitingHometown) { if (this.mailMark) { this.mailMark.destroy(); this.mailMark = undefined; } return; }
    const wx = o.tx * TR + TR / 2, wy = o.ty * TR + TR;
    if (!up) {
      if (this.mailMark) { this.mailMark.destroy(); this.mailMark = undefined; }
      return;
    }
    if (!this.mailMark || !this.mailMark.active) {
      const made = addPixelIcon(this, 'mk_pickup', wx, wy - 46, 16);
      if (made) {
        made.setDepth(20 + wy * Y_SORT.k + 0.0009);
        this.tweens.add({ targets: made, y: wy - 51, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.mailMark = made;
      }
    }
    const n = MailboxStore.withItemsCount;
    markers.push({ wx, wy: wy - 16, icon: 'mm_pickup', priority: 4, label: '우편함', sub: n ? `물건이 든 편지 ${n}통` : '새 편지' });
  }

  // ═══════════════════════════════════════════════════
  // 365차 — 첫 고양이 이야기: 우편함 옆 치즈 길고양이(아버지가 밥을 주던 녀석)
  // ═══════════════════════════════════════════════════

  /** 첫 출조를 다녀왔고 아직 들이지 않았으면 우편함 오른쪽에 앉아 있다(내 집 · 낮 · 밤 상관없이) */
  private setupStray(): void {
    this.stray?.destroy();
    this.stray = undefined;
    if (GameState.visitingHometown || this.mapId !== HOMETOWN_MAP_GRAPH.entryMapId) return;
    const st = HomeStore.care.stray;
    if (st.adopted || HomeStore.pets.cat) return;
    if (!st.appeared) {
      if (!GameState.getFlag('pet.trip.out')) return;
      st.appeared = true;
      GameState.markDirty();
    }
    const mb = this.homeObjects.find((h) => h.type === 'mailbox');
    if (!mb) return;
    this.stray = new StrayCatField(this, {
      home: () => ({ x: (mb.tx + 1.5) * TR, y: (mb.ty + 1) * TR - 2 }),
      player: () => ({ x: this.playerBody.x, y: this.playerBody.y }),
      tile: TR,
      depthOf: (y) => 20 + y * Y_SORT.k + 0.0005,
    }, () => HomeStore.care.stray);
    this.events.once('shutdown', () => { this.stray?.destroy(); this.stray = undefined; });
  }

  // ═══════════════════════════════════════════════════
  // 368차 — 산책 동행: 목줄 단 강아지 · 냄새(바람) · 똥 · 지나는 개 · 경계하던 이웃
  // ═══════════════════════════════════════════════════

  private setupWalkDog(): void {
    this.walkDog?.destroy();
    this.walkDog = undefined;
    this.lostFinds = [];
    if (!HomeStore.walkingDog()) return;
    this.walkPrev = { x: this.playerBody.x, y: this.playerBody.y, moving: false };
    const tileOf = (x: number, y: number): [number, number] => [Math.floor(x / TR), Math.floor((y - 1) / TR)];
    this.walkDog = new WalkDogField(this, {
      player: () => ({ x: this.playerBody.x, y: this.playerBody.y, moving: this.walkPrev.moving, facing: this.playerFacing }),
      playerHand: (tx) => {
        const o = this.charSprite?.getConfig().outfit ?? { held: 'none' as const, umbHand: undefined, heldHand: undefined };
        // 371(2) 대 · 도구를 쥔 손은 장비창 손 칸 그대로(왼손이면 목줄은 오른손)
        const busy = o.held === 'umbrella' ? (o.umbHand === 'L' ? 'L' : 'R') : o.held !== 'none' ? (o.heldHand === 'L' ? 'L' : 'R') : undefined;
        return leashHandPx(this.playerSprite.x, this.playerSprite.y, this.playerFacing, tx, busy);
      },
      playerImage: () => this.playerSprite ?? null,
      playerDepthAt: (wx, wy) => (this.playerSprite ? charDepthAt(this.playerSprite, wx, wy) : null),   // 370(2) 목줄 입체 가림
      tile: TR,
      metersPerTile: 5,
      terrainAtPx: (x, y) => { const [c, r] = tileOf(x, y); return this.terrainAt(c, r) ?? null; },
      walkablePx: (x, y) => { const [c, r] = tileOf(x, y); return this.isWalkable(c, r); },
      depthOf: (y) => 20 + y * Y_SORT.k + 0.0005,
      wind: () => {
        const kma = ExternalDataStore.getKmaWeather(this.region);
        const env = GameState.environment.environment;
        const marine = ExternalDataStore.getRegionMarineWeather(this.region);
        return { fromDeg: kma?.windDirectionDeg ?? env?.weather.windDirectionDeg ?? null, speed: kma?.windSpeedMs ?? marine?.windSpeedMs ?? env?.weather.windSpeedMs ?? 0 };
      },
      scentTargets: () => this.walkScentTargets(),
      onFound: (t) => this.onWalkScentFound(t),
      passerbyDogs: () => this.passDogs?.list() ?? [],
      busy: () => this.charging || this.uiBlocked,
      tied: () => !!this.interior,
      say: (msg) => this.floatingHint(msg),
      onProgress: () => GameState.markDirty(),
      onPoopLeft: (x, y) => this.onWalkPoopLeft(x, y),
      onMuzzledTick: (x, y) => this.onWalkMuzzledTick(x, y),
    }, () => HomeStore.walkingDog(), () => HomeStore.walkGear());
    this.placeLostFinds();
    this.events.once('shutdown', () => { this.walkDog?.destroy(); this.walkDog = undefined; });
  }

  /** 데이터 지역(심리스) 또는 지역 키 */
  private walkRegionKey(): string { return this.seamlessDef?.dataRegion ?? this.region; }

  /** 그날 이 고장의 떨어진 물건 — 내린 자리 둘레(6 ~ 28칸)의 걷는 칸(같은 날 같은 물건 · 주운 것은 다시 없다) */
  private placeLostFinds(): void {
    const region = this.walkRegionKey();
    const now = Date.now();
    const { seed, picks } = lostFindsOfDay(region, now);
    const day = kstDayIndex(now);
    const rnd = seededRandom(seed ^ 0x5bd1);
    const pc = Math.floor(this.playerBody.x / TR), pr = Math.floor((this.playerBody.y - 1) / TR);
    const OK = new Set(['sidewalk', 'land', 'grass', 'sand', 'pier', 'paved', 'dirt']);
    picks.forEach((f, i) => {
      const key = `${region}:${day}:${i}`;
      if (HomeStore.walkSave.lostTaken.includes(key)) return;
      for (let k = 0; k < 80; k++) {
        const a = rnd() * Math.PI * 2, r = 6 + rnd() * 22;
        const c = Math.round(pc + Math.cos(a) * r), rr = Math.round(pr + Math.sin(a) * r);
        if (!this.isWalkable(c, rr) || !OK.has(this.terrainAt(c, rr) ?? '')) continue;
        this.lostFinds.push({ key, x: c * TR + TR / 2, y: rr * TR + TR - 6, itemId: f.itemId, nameKo: f.nameKo, seed: seed + i });
        break;
      }
    });
  }

  /** 냄새 맡을 것 — 숨은 채집 자리 · 떨어진 물건 · 일감 물건(개 둘레 14칸 안) */
  private walkScentTargets(): ScentTarget[] {
    const wd = this.walkDog;
    if (!wd) return [];
    const R = TR * 14;
    const out: ScentTarget[] = [];
    for (const s of this.forage?.hiddenSpotsNear(wd.x, wd.y, R) ?? []) out.push({ key: `forage:${s.id}`, x: s.x, y: s.y, kind: 'forage' });
    for (const f of this.lostFinds) if (Math.hypot(f.x - wd.x, f.y - wd.y) < R) out.push({ key: `lost:${f.key}`, x: f.x, y: f.y, kind: 'lost' });
    for (const j of this.activeScentJobSpots()) if (Math.hypot(j.x - wd.x, j.y - wd.y) < R) out.push({ key: `job:${j.id}`, x: j.x, y: j.y, kind: 'job' });
    return out;
  }

  /** 맡은 냄새 일감의 물건 자리 — 그 사람 자리에서 정해진 거리의 걷는 칸(맡은 날 씨 · 이 고장일 때만) */
  private activeScentJobSpots(): { id: string; x: number; y: number }[] {
    const region = this.walkRegionKey();
    const out: { id: string; x: number; y: number }[] = [];
    for (const j of SCENT_JOBS) {
      const st = HomeStore.walkSave.jobs[j.id];
      if (!st || st.stage !== 'active' || j.regionKey !== region) continue;
      const n = this.storyNpcs.find((x) => x.def.npcId === j.npcId);
      if (!n || n.def.tx === undefined || n.def.ty === undefined) continue;
      const rnd = seededRandom(scentJobSeed(j.id, st.day));
      for (let k = 0; k < 120; k++) {
        const a = rnd() * Math.PI * 2, r = j.distTiles[0] + rnd() * (j.distTiles[1] - j.distTiles[0]);
        const c = Math.round(n.def.tx + Math.cos(a) * r), rr = Math.round(n.def.ty + Math.sin(a) * r);
        if (!this.isWalkable(c, rr)) continue;
        out.push({ id: j.id, x: c * TR + TR / 2, y: rr * TR + TR - 6 });
        break;
      }
    }
    return out;
  }

  /** 냄새를 따라가 찾았다 */
  private onWalkScentFound(t: ScentTarget): void {
    const name = HomeStore.walkingDog()?.name ?? '';
    if (t.kind === 'forage') {
      this.forage?.reveal(t.key.slice('forage:'.length));
      this.floatingHint(`${name}${particle(name, '이', '가')} 발로 땅을 긁는다`);
      return;
    }
    if (t.kind === 'lost') {
      const f = this.lostFinds.find((x) => `lost:${x.key}` === t.key);
      if (!f) return;
      this.lostFinds = this.lostFinds.filter((x) => x !== f);
      HomeStore.walkSave.lostTaken = [...HomeStore.walkSave.lostTaken, f.key].slice(-40);
      if (f.itemId === 'lost_coin_pouch') {
        const won = coinPouchWon(f.seed);
        GameState.addCoins(won, true, 'other');
        this.floatingHint(`${f.nameKo} — ${won.toLocaleString()}원`);
      } else {
        const tpl = this.shopTemplateOf(f.itemId);
        if (tpl && InventoryStore.addItem({ ...tpl, originRegion: GameState.originRegionId }, 1)) this.floatingHint(f.nameKo);
        else this.floatingHint('가방에 자리가 없다');
        this.events.emit('inventory-changed');
      }
      GameState.markDirty();
      return;
    }
    const j = SCENT_JOBS.find((x) => `job:${x.id}` === t.key);
    if (!j) return;
    const tpl = this.shopTemplateOf(j.itemId);
    if (!tpl || !InventoryStore.addItem(tpl, 1)) { this.floatingHint('가방에 자리가 없다'); return; }
    HomeStore.walkSave.jobs[j.id] = { ...HomeStore.walkSave.jobs[j.id]!, stage: 'found' };
    GameState.markDirty();
    this.events.emit('inventory-changed');
    this.floatingHint(`${j.itemKo}${particle(j.itemKo, '을', '를')} 찾았다`);
    this.hud?.pushLog(`[산책] ${name}${particle(name, '이', '가')} ${j.itemKo}${particle(j.itemKo, '을', '를')} 찾아냈다`);
  }

  /** 368차 — 아이템 틀(일감 물건 · 가게 진열 어디서든) */
  private shopTemplateOf(id: string): import('../store/InventoryStore.js').InvItemTemplate | undefined {
    const q = QUEST_REWARD_ITEMS.find((i) => i.id === id);
    if (q) return q;
    if (id.startsWith('lure_')) { try { return lureTemplate(id); } catch { return undefined; } }
    for (const def of Object.values(SHOP_CATALOG)) {
      const e = def.sells.find((x) => x.id === id);
      if (e) { const { price: _p, maxPerPurchase: _m, ...tpl } = e; return tpl as import('../store/InventoryStore.js').InvItemTemplate; }
    }
    return undefined;
  }

  /** 똥 치우기 — 배변봉투 한 장 */
  private pickWalkPoop(i: number): void {
    const bag = InventoryStore.items.find((it) => it.id === PET_POOP_BAGS_ID && it.qty > 0);
    if (!bag) { this.floatingHint('배변봉투가 없다'); return; }
    takeFromPack(bag, 1);
    if (bag.qty <= 0) InventoryStore.removeQty(PET_POOP_BAGS_ID, 0);
    this.walkDog?.pickPoop(i);
    this.events.emit('inventory-changed');
    GameState.markDirty();
    this.floatingHint('봉투에 담았다');
  }

  /** 똥을 두고 간 채 말미가 지났다 — 곁에서 본 인물의 우호도가 준다 */
  private onWalkPoopLeft(x: number, y: number): void {
    const R = (POOP_WITNESS_M / 5) * TR;
    const w = this.storyNpcs.find((n) => !n.atHome && Math.hypot(n.x - x, n.y - y) < R);
    if (!w) return;
    StoryStore.addAffinity(w.def.npcId, POOP_LEFT_AFFINITY);
    const nm = getStoryNpc(w.def.npcId)?.nameKo ?? '';
    this.hud?.pushLog(`[산책] ${nm}${particle(nm, '이', '가')} 치우지 않은 똥을 보고 얼굴을 찌푸렸다`);
  }

  /** 입마개 · 짧은 줄로 걷는 중 — 곁(3칸)의 경계하던 이웃은 하루 한 번 마음이 조금 풀린다 */
  private onWalkMuzzledTick(x: number, y: number): void {
    const day = kstDayIndex(Date.now());
    for (const n of this.storyNpcs) {
      const id = n.def.npcId;
      if (n.atHome || !WARY_NEIGHBORS[id] || HomeStore.walkSave.wary[id] === day) continue;
      if (Math.hypot(n.x - x, n.y - y) > TR * 3) continue;
      HomeStore.walkSave.wary[id] = day;
      StoryStore.addAffinity(id, WARY_WALK_AFFINITY);
      GameState.markDirty();
      const nm = getStoryNpc(id)?.nameKo ?? '';
      this.hud?.pushLog(`[산책] ${nm}${particle(nm, '이', '가')} 입마개를 한 녀석을 한 번 더 본다`);
    }
  }

  /**
   * 366차 — 첫 강아지: 고양이가 식구가 되고 이틀 지난 뒤 속초 방파제 위에 묶여 있다.
   * 자리 = 내린 자리에서 걸어서 닿는 방파제 칸(가까운 것부터 · 물가 쪽으로 조금 더 들어간 칸).
   */
  private setupRescuePup(): void {
    this.rescuePup?.destroy();
    this.rescuePup = undefined;
    if (GameState.visitingHometown || this.seamlessDef?.dataRegion !== 'sokcho_v2' || !this.chunks) return;
    const rescue = HomeStore.care.rescue;
    if (rescue && rescue.stage !== 'none') return;
    const cat = HomeStore.pets.cat;
    if (!cat || HomeStore.pets.dog || kstDayIndex(Date.now()) - cat.adoptedDay < 2) return;
    const spot = this.pickBreakwaterSpot();
    if (!spot) return;
    const x = spot.c * TR + TR / 2, y = spot.r * TR + TR - 4;
    this.rescuePup = new RescuePupField(this, x, y, 20 + y * Y_SORT.k + 0.0005);
    this.events.once('shutdown', () => { this.rescuePup?.destroy(); this.rescuePup = undefined; });
  }

  /**
   * 367차 — 늦은 품종 사연: 첫 아이와 7일 · 정 60이 넘으면 들어오고, 3일마다 하나씩. 인물 사연은 그 사람의 고장이 열려 있어야 한다.
   * 들어오면 지역 채널 한 줄(누가 · 어디서) — 인물 사연은 그 사람과의 대화 「무슨 일 있으세요?」, 게시판은 동물병원 접수대.
   */
  private rollLateStory(): void {
    if (GameState.visitingHometown) return;
    const ch = StoryStore.currentChapter();
    const canMeet = (st: LateStoryDef): boolean => {
      if (st.kind !== 'npc' || !st.npcId) return true;
      return isAllRegionsOpen() || npcHomeRegions(st.npcId).some((r) => isRegionOpenAtChapter(r, ch));
    };
    const st = HomeStore.rollLateStory(canMeet);
    if (!st) return;
    GameState.markDirty();
    const who = st.kind === 'npc' ? getStoryNpc(st.npcId!)?.nameKo ?? '' : '';
    this.time.delayedCall(2500, () => this.hud?.pushLog(st.kind === 'npc'
      ? `${who} 씨가 할 말이 있는 것 같다.`
      : '동물병원 게시판에 새 공고가 붙었다.'));
  }

  /** 플레이어 자리에서 걸어서 닿는 첫 방파제 칸 → 방파제를 따라 12칸 더(끝 쪽) */
  private pickBreakwaterSpot(): { c: number; r: number } | null {
    const ch = this.chunks;
    if (!ch) return null;
    const sc = Math.floor(this.playerBody.x / TR), sr = Math.floor(this.playerBody.y / TR);
    const seen = new Set<number>([sr * this.cols + sc]);
    let q: [number, number][] = [[sc, sr]];
    let hit: [number, number] | null = null;
    for (let step = 0; step < 420 && q.length && !hit; step++) {
      const nq: [number, number][] = [];
      for (const [c, r] of q) {
        if (ch.breakwaterClassAt(c, r) > 0) { hit = [c, r]; break; }
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nc = c + dc, nr = r + dr, k = nr * this.cols + nc;
          if (seen.has(k) || !this.isWalkable(nc, nr)) continue;
          seen.add(k); nq.push([nc, nr]);
        }
      }
      q = nq;
    }
    if (!hit) return null;
    // 방파제 위로 더 들어간다(방파제 칸끼리)
    let cur = hit;
    const on = new Set<number>([cur[1] * this.cols + cur[0]]);
    for (let i = 0; i < 12; i++) {
      const next = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
        .map(([dc, dr]) => [cur[0] + dc, cur[1] + dr] as [number, number])
        .find(([c, r]) => !on.has(r * this.cols + c) && ch.breakwaterClassAt(c, r) > 0 && this.isWalkable(c, r));
      if (!next) break;
      on.add(next[1] * this.cols + next[0]);
      cur = next;
    }
    return { c: cur[0], r: cur[1] };
  }

  /** 목줄을 풀어 준다 → 품에 안고 동물병원으로 */
  private freeRescuePup(): void {
    const st = (HomeStore.care.rescue ??= newRescueDog());
    if (st.stage !== 'none') return;
    this.openPopup((close) => new MonologuePanel(this, [
      '난간 기둥에 목줄이 짧게 묶여 있다.',
      '줄이 목을 파고들어 털이 빠져 있다.',
      '얼마나 이러고 있었던 걸까.',
      '매듭을 풀자 다리 사이로 파고든다.',
      '품에 안으니 가볍다. 떨고 있다.',
      '동물병원에 데려가 보자.',
    ], () => {
      close();
      st.stage = 'found';
      GameState.markDirty();
      this.rescuePup?.destroy();
      this.rescuePup = undefined;
      playSfx('dog_yip', { gain: 0.5 });
      this.hud?.pushLog('방파제에 묶여 있던 강아지를 안았다. 동물병원에 데려가자.');
      this.floatingHint('동물병원');
    }));
  }

  /** 처음 눈에 띄었을 때 한 번 — 혼잣말 */
  private maybeSeeStray(): void {
    const s = this.stray;
    if (!s || GameState.getFlag('pet.stray.seen') || this.uiBlocked || this.popupStack.length) return;
    if (Math.hypot(s.x - this.playerBody.x, s.y - this.playerBody.y) > TR * 7) return;
    GameState.setFlag('pet.stray.seen');
    GameState.markDirty();
    this.openPopup((close) => new MonologuePanel(this, [
      '우편함 옆에 노란 고양이가 웅크리고 있다.',
      '눈이 마주치자 슬금슬금 물러난다.',
      '배가 고픈가 보다.',
    ], close));
  }

  /** 길고양이 밥 — 가방에서 고양이가 먹을 수 있는 것(사료 · 파우치 · 생선밥 · 신선한 중골 살)을 하나 내려놓는다 */
  private feedStray(): void {
    const s = this.stray;
    if (!s) return;
    const st = HomeStore.care.stray;
    const now = Date.now();
    if (strayFedToday(st, now)) { this.floatingHint('오늘은 이미 밥을 줬다. 내일 또 오자.'); return; }
    const food = InventoryStore.items.find((i) => i.qty > 0 && (i.petFood === 'kibble' || i.petFood === 'wet' || i.petFood === 'fishmeal'))
      ?? InventoryStore.items.find((i) => i.qty > 0 && petFoodVerdict(i, 'cat').ok);
    if (!food) { this.floatingHint('줄 만한 게 없다. 편의점에 고양이 먹을 게 있을 거다.'); return; }
    if (food.petFood === 'kibble') {
      // 한 줌(약 40g) — 봉지에서 던다
      const live = InventoryStore.find(food.id)!;
      const before = live.qty;
      takeFromPack(live, 40);
      const used = before - live.qty;
      live.qty = before;
      if (used > 0) InventoryStore.removeQty(food.id, used);
    } else if (!InventoryStore.removeQty(food.id, 1)) return;
    this.events.emit('inventory-changed');
    const r = feedStrayCat(st, now);
    GameState.markDirty();
    s.placeFood(r.adopt, r.adopt ? () => this.adoptStray() : undefined);
    playSfx('panel_open', { gain: 0.5, pitch: 0.7 });
    const name = food.name.replace(/ \(\d+kg\)/, '');
    if (r.dayCount === 1) {
      this.openPopup((close) => new MonologuePanel(this, [
        `우편함 옆에 ${name}${particle(name, '을', '를')} 조금 내려놓고 물러섰다.`,
        '멀찍이서 지켜보니 그제야 다가와 먹는다.',
        '「어머, 그 녀석 또 왔네.」',
        '지나가던 옆집 할머니가 걸음을 멈췄다.',
        '「너희 아버지가 매일 생선 대가리 삶아 주던 녀석이야. 아버지 가시고는 통 안 보이더니.」',
        '아버지가…',
        '그랬구나.',
      ], close));
    } else if (!r.adopt) {
      this.floatingHint('어제보다 조금 가까이 와서 먹는다.');
    } else {
      this.floatingHint('다 먹더니 이쪽으로 걸어온다.');
    }
  }

  /** 사흘째 — 발치에 와서 비빈다 → 이름 짓기 → 집 식구 · 기본 한 벌 */
  private adoptStray(): void {
    const st = HomeStore.care.stray;
    if (st.adopted) return;
    this.openPopup((close) => new MonologuePanel(this, [
      '다리에 몸을 비빈다.',
      '문을 열어 두니 망설임 없이 따라 들어올 기세다.',
      '「그 녀석 결국 너를 따르는구나.」',
      '옆집 할머니가 상자 하나를 들고 왔다.',
      '「아버지가 맡겨 둔 거야. 그 녀석 밥그릇이랑 화장실.」',
    ], () => {
      close();
      this.openPopup((c2) => new NameDialog(this, '이름 짓기', '치즈', (name) => {
        c2();
        this.finishAdoptStray(name);
      }, () => { c2(); this.finishAdoptStray('치즈'); }));
    }));
  }

  private finishAdoptStray(name: string): void {
    const st = HomeStore.care.stray;
    if (st.adopted) return;
    st.adopted = true;
    const now = Date.now();
    const pet = createPet({ breedId: STRAY_BREED, name, ageMonths: STRAY_AGE_MONTHS, route: 'story', nowMs: now, sex: 'm', affection: 40 });
    HomeStore.adoptPet(pet, 'neighbor', now);
    // 기본 한 벌 — 「아버지가 맡겨 둔 것」(밥그릇 · 물그릇 · 화장실 = 넣어 둔 가구 · 사료 한 봉지 = 가방)
    for (const k of ['pet_bowl', 'water_bowl', 'litter_box'] as const) HomeStore.addStored(k);
    HomeStore.care.toilets.cat.supplyLeft = Math.max(HomeStore.care.toilets.cat.supplyLeft, 12);   // 모래를 채워 둔 화장실
    const bag = PET_ITEMS.pet_kibble_cat_2kg;
    if (bag) InventoryStore.addItem({ ...bag }, 1);
    this.events.emit('inventory-changed');
    GameState.markDirty();
    this.stray?.destroy();
    this.stray = undefined;
    this.floatingHint(`「${name}」${particle(name, '이', '가')} 집으로 들어갔다.`);
    this.hud?.pushLog(`${name}${particle(name, '이', '가')} 식구가 되었다. 밥그릇과 물그릇, 화장실은 넣어 둔 가구 칸에 있다.`);
  }

  /** 306차 — 우편함 깃발(남의 집 구경 중이면 집주인이 보낸 집 모습의 깃발) */
  private mailFlagUp(): boolean {
    return GameState.visitingHometown ? !!GameState.visitView?.mailboxFlag : MailboxStore.flagUp;
  }

  /** 296차 — 우편함 창(집 앞 우편함 [F]) */
  openMailbox(): void {
    if (this.hometownBlocked('mailbox')) return;   // 305차 — 남의 집 우편함
    this.openPopup((close) => new MailboxPanel(this, {
      onClose: close,
      onChanged: () => { this.events.emit('inventory-changed'); this.shopPanel?.refresh(); },
      log: (line) => this.hud?.pushLog(line),
    }));
  }

  private refreshMillMarks(markers: MiniMarker[]): void {
    const ready = new Set([...MillQueue.ready(Date.now()).map((o) => o.shopName), ...ProcessQueue.ready(Date.now()).map((o) => o.shopName)]);   // 295차 — 가공장도
    const want = new Set<string>();
    for (const b of this.buildings) {
      if ((b.kind !== 'mill' && b.kind !== 'processor') || !ready.has(b.branch.name)) continue;
      want.add(b.branch.key);
      let img = this.millMarks.get(b.branch.key);
      if (!img || !img.active) {
        const made = addPixelIcon(this, 'mk_pickup', b.x, b.y - 44, 16);
        if (!made) continue;
        img = made;
        img.setDepth(20 + b.y * Y_SORT.k + 0.0009);
        // 둥실 — 눈에 띄게(필드 위 느낌표는 멈춰 있으면 간판에 묻힌다)
        this.tweens.add({ targets: img, y: b.y - 49, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.millMarks.set(b.branch.key, img);
      }
      markers.push({ wx: b.x, wy: b.y, icon: 'mm_pickup', priority: 4, label: b.branch.name, sub: '맡긴 것이 다 됐다' });
    }
    for (const [k, img] of this.millMarks) {
      if (want.has(k)) continue;
      this.tweens.killTweensOf(img);
      img.destroy();
      this.millMarks.delete(k);
    }
  }

  // ── 143차 멀티플레이 — 같은 지역의 다른 사람 그리기 ──

  /**
   * 내 위치를 올리고, 같은 지역에 있는 사람들을 그린다 (200ms 스로틀).
   *
   * **외형(145차)**: 서버가 각자 만든 `CharConfig`를 들고 있다가 그대로 돌려준다.
   * 구 구현은 `characterOf('mp_' + playerId)`로 id에서 얼굴을 지어냈다 — 모두의 화면에서
   * 일관되긴 했지만 **본인이 캐릭터 만들기에서 고른 얼굴과는 무관**했다. 외형이 없으면
   * (구 클라이언트) 예전 방식으로 폴백한다.
   *
   * **활동(145차)**: 1인칭·상점·실내에 들어간 사람은 마지막 자리에 서 있는 껍데기다.
   * 이름표 옆에 무엇을 하는지 배지를 달고 스프라이트를 흐리게 해서 "멈춰 있는 사람"과
   * "자리만 남은 사람"을 구분한다. 밀어내기 대상에서도 빠진다(보이지 않는 볼라드 방지).
   *
   * 이름표 높이는 내 캐릭터와 같은 기준(`charTopFromFeet`)을 쓴다.
   */
  private syncPeers(delta: number): void {
    // 305차 — 남의 홈타운에 서 있는 동안 주인이 나가거나 접속이 끊기면 내 집으로(2초마다 · 두 번 연달아 빠지면 — 폴링 늦음에 흔들리지 않게)
    if (this.region === 'hometown' && GameState.visitingHometown) {
      // 307차 — 집 안 구경 중에 방문이 끝나 집 안 장면이 밖으로 내보냈다 — 그 까닭으로 곧바로 내 집으로
      const vr = this.registry.get('visitReturn') as string | undefined;
      if (vr) { this.registry.set('visitReturn', ''); this.returnToOwnHometown(vr); return; }
      this.stayCheckAt += delta;
      if (this.stayCheckAt >= 2000) {
        this.stayCheckAt = 0;
        const fb = GameState.checkHometownStay();
        this.stayMiss = fb ? this.stayMiss + 1 : 0;
        if (fb && (this.stayMiss >= 2 || fb === 'notConnected')) { this.returnToOwnHometown(hometownFallbackReasonKo(fb)); return; }
      }
    }
    if (!MultiplayerClient.isConnected) {
      if (this.peerObjs.size > 0) this.clearPeers();
      return;
    }
    // ⚠ 상점은 씬을 멈추지 않는다(팝업) — 매 프레임 여기서 덮어쓰므로 활동을 파생시킨다.
    //   1인칭·실내는 씬이 pause라 이 함수가 아예 안 돌고, 그쪽에서 건 setActivity가 그대로 남는다.
    MultiplayerClient.reportPosition(
      this.region, this.playerBody.x, this.playerBody.y, this.playerFacing,
      Math.hypot(this.playerBody.body.velocity.x, this.playerBody.body.velocity.y) > 4,
      // 231차 — 건물 실내(겹층)·기절/파산 연출도 필드로 덮어쓰지 않는다(거래 제안·밀어내기 대상에서 빠진다)
      this.cinematicActive || this.collapsing ? 'cinematic' : this.interior ? 'indoor' : this.shopPanel ? 'shop'
        : this.forage?.isPlaying ? 'foraging' : 'field',   // 233차 — 채집 놀이 중엔 거래 · 밀어내기 대상이 아니다
    );
    this.peerSyncAt += delta;
    if (this.peerSyncAt < 200) return;
    this.peerSyncAt = 0;

    MultiplayerClient.setProfile(this.buildProfile());   // 146차 — 내용이 같으면 안 올라간다
    // 308차 — 내 모습(만든 얼굴 · 입은 옷). 부르는 곳이 없어 남에게는 id로 지어낸 얼굴(`characterOf`)로 보였다
    MultiplayerClient.setLook(characterLook());
    this.syncTrade();
    this.syncVisits();   // 306차 — 집 구경(청 · 답 · 집 모습)
    const peers = MultiplayerClient.peersInRegion(this.region);
    const alive = new Set<string>();
    this.peerFeet = [];
    for (const peer of peers) {
      alive.add(peer.playerId);
      const feetY = peer.y + this.PLAYER_FOOT_OFFSET;
      const depth = 20 + peer.y * Y_SORT.k;
      const tagY = feetY + this.charTopFromFeet - RegionFieldScene.LABEL_GAP;
      const onField = isFieldActive(peer.activity);
      if (onField) this.peerFeet.push({ x: peer.x, y: peer.y, id: peer.playerId });

      let o = this.peerObjs.get(peer.playerId);
      if (!o) {
        const sheet = ensureCharSheet(this, peer.look ?? characterOf(`mp_${peer.playerId}`), CHAR_SCALE);
        const img = this.add.image(peer.x, feetY, sheet, charFrameName(peer.facing, 0)).setOrigin(0.5, 1)
          .setInteractive();
        const pid = peer.playerId;
        img.on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.rightButtonDown()) this.onPeerRightClick(pid, p); });
        const tag = this.add.text(peer.x, tagY, peer.name, {
          ...worldLabelStyle(10),
        }).setOrigin(0.5, 1);
        o = { img, tag };
        this.peerObjs.set(peer.playerId, o);
      }
      o.img.setPosition(peer.x, feetY)
        .setFrame(charFrameName(peer.facing, peer.moving ? 1 : 0))
        .setDepth(depth)
        .setAlpha(onField ? 1 : 0.55);
      o.tag.setPosition(peer.x, tagY).setText(peer.activity === 'cinematic' ? `${peer.name} · 바쁨` : peer.name).setDepth(depth + 0.0007);

      // 203차 — 타이틀은 이름 위 작은 한 줄(id로 받아 내 언어로 이름을 찾는다)
      const tdef = getTitleById(peer.profile?.title);
      if (!tdef) {
        o.title?.setVisible(false);
      } else {
        if (!o.title) o.title = this.add.text(peer.x, tagY, '', titleTagStyle()).setOrigin(0.5, 1);
        if (o.titleKey !== tdef.id) { o.titleKey = tdef.id; o.title.setText(tdef.nameKo).setColor(TITLE_RARITY_COLOR[tdef.rarity]); }
        o.title.setVisible(true).setPosition(peer.x, tagY - o.tag.height - 1).setDepth(depth + 0.0007);
      }

      // 활동 배지 — 이름표 오른쪽에 붙인다(이름 길이에 따라 자리가 따라간다)
      const key = RegionFieldScene.ACTIVITY_ICON[peer.activity ?? 'field'];
      if (!key) {
        o.badge?.destroy(); o.badge = undefined; o.badgeKey = undefined;
      } else {
        if (o.badgeKey !== key) {
          o.badge?.destroy();
          o.badge = addPixelIcon(this, key, peer.x, tagY, 10) ?? undefined;
          o.badgeKey = key;
        }
        o.badge?.setPosition(peer.x + o.tag.width / 2 + 7, tagY - 5).setDepth(depth + 0.0008);
      }
    }
    for (const [id, o] of this.peerObjs) {
      if (alive.has(id)) continue;
      o.img.destroy(); o.tag.destroy(); o.badge?.destroy(); o.title?.destroy();
      this.peerObjs.delete(id);
    }
  }

  /** 활동 → 이름표 옆 배지 (필드는 배지 없음 — 늘 붙어 있으면 소음이다) */
  private static readonly ACTIVITY_ICON: Record<MpActivity, string | null> = {
    field: null, fishing: 'act_fish', shop: 'act_shop', indoor: 'act_home', menu: 'act_away', cinematic: null, foraging: 'act_forage',
  };

  // ── 146차 유저 간 거래 · 정보 보기 ──────────────────────────

  private tradePanel: TradePanel | null = null;
  /** 이미 응답 창을 띄운 제안 id (같은 제안에 두 번 묻지 않게) */
  private askedTradeId = '';
  /** 취소 사유를 한 번만 띄우기 위한 기록 */
  private notedTradeId = '';

  /** 남에게 보이는 프로필 — 계약 §MpProfile의 공개 항목만 */
  private buildProfile(): MpProfile {
    const gear = InventoryStore.items
      .filter((i) => i.equipped || i.equippedHand)
      .map((i) => ({ slot: i.equippedHand ? `손(${i.equippedHand})` : i.subCategory, name: i.name }));
    const rec = Object.entries(GameState.player.personalRecords ?? {})
      .sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([speciesId, cm]) => ({ speciesId, cm: Math.round(cm) }));
    return {
      level: GameState.player.level, gear,
      licenses: GameState.licenses.filter((l) => !l.isExpired).map((l) => l.type as string),
      records: rec, trips: GameState.player.totalTrips,
      ...(TitleStore.equippedId() ? { title: TitleStore.equippedId()! } : {}),
      ...(GameState.homeId ? { homeId: GameState.homeId } : {}),   // 305차 — 공개 집 id(머무는 집 판정 · 나중의 방문)
    };
  }

  /** 피어 우클릭 — **한 칸 안**에서만 메뉴가 열린다(사용자 지시) */
  private onPeerRightClick(playerId: string, p: Phaser.Input.Pointer): void {
    if (this.uiBlocked) return;
    const peer = MultiplayerClient.peers.find((x) => x.playerId === playerId);
    if (!peer) return;
    const d = Math.hypot(peer.x - this.playerBody.x, peer.y - this.playerBody.y);
    if (d > MP_TRADE_RANGE_PX) { this.floatingHint('한 칸 안으로 다가가세요'); return; }
    this.suppressClickUntil = this.time.now + 250;
    openContextMenu(this, p.x, p.y, [
      { label: '정보 보기', run: () => this.openPeerInfo(peer) },
      { label: '거래하기', run: () => void this.requestTrade(peer) },
      ...this.visitMenuItems(peer),   // 306차 — 집 구경
      { label: '취소', run: () => {/* 닫기만 */} },
    ]);
  }

  private openPeerInfo(peer: MpPeer): void {
    this.openPopup((close) => new PeerInfoPanel(this, GAME_WIDTH - 400, 60, peer, close));
  }

  /** 거래 요청 — 거절 사유는 채팅 로그에 그대로 (사용자 지시 "대상자가 바쁩니다") */
  private async requestTrade(peer: MpPeer): Promise<void> {
    if (!isFieldActive(peer.activity)) { this.hud?.pushLog(`[거래] ${MP_TRADE_REASON_KO.busy}`); return; }
    if (peer.trading) { this.hud?.pushLog(`[거래] ${MP_TRADE_REASON_KO.trading}`); return; }
    if (MultiplayerClient.trade && MultiplayerClient.trade.phase !== 'cancelled') { this.hud?.pushLog(`[거래] ${MP_TRADE_REASON_KO.meTrading}`); return; }
    const r = await MultiplayerClient.proposeTrade(peer.playerId);
    this.hud?.pushLog(r.ok ? `[거래] ${peer.name} 님에게 거래를 요청했습니다 — 응답을 기다립니다` : `[거래] ${r.reasonKo ?? '요청하지 못했습니다.'}`);
  }

  // ── 306차 홈타운 방문(집 구경) ─────────────────────────

  /** 피어 우클릭 메뉴의 집 구경 줄 — 상대에게 공개 집 id가 있을 때만 */
  private visitMenuItems(peer: MpPeer): { label: string; run: () => void }[] {
    if (!isHomeId(peer.profile?.homeId) || peer.profile?.homeId === GameState.homeId) return [];
    const me = MultiplayerClient.playerId;
    const v = liveVisitBetween(MultiplayerClient.visits, me, peer.playerId);
    if (!v) return [{ label: '집 구경 청하기', run: () => void this.requestVisit(peer) }];
    if (v.fromPlayerId === me && v.status === 'pending') return [{ label: '청한 집 구경 거두기', run: () => void MultiplayerClient.endVisit(v.id) }];
    if (v.fromPlayerId === me) {
      return GameState.hometownStay.ownerHomeId === v.homeId
        ? [{ label: '집 구경 마치기', run: () => { void MultiplayerClient.endVisit(v.id); this.returnToOwnHometown(MP_VISIT_REASON_KO.endedByGuest); } }]
        : [{ label: '집 구경 가기', run: () => this.goVisit(v) }];
    }
    return v.status === 'accepted' ? [{ label: '손님 배웅하기', run: () => void MultiplayerClient.endVisit(v.id) }] : [];
  }

  private async requestVisit(peer: MpPeer): Promise<void> {
    const r = await MultiplayerClient.requestVisit(peer.playerId);
    this.hud?.pushLog(r.ok ? `[홈타운] ${peer.name} 씨에게 집 구경을 청했습니다 — 답을 기다립니다` : `[홈타운] ${r.reasonKo ?? '청하지 못했습니다.'}`);
  }

  /** 들인 방문의 집으로 간다(장면을 그 집 홈타운으로 다시 연다) */
  private goVisit(v: MpVisit): void {
    if (this.isTransitioning) return;
    this.fadeOutThen(() => {
      this.scene.restart({ region: 'hometown', hometownOwner: v.homeId, hometownOwnerName: v.toName } as RegionFieldInit);
    }, 280);
  }

  /** 받은 집 모습을 화면에 입힌다(마당 설치물 · 충돌 · 텃밭 · 우편함 깃발) */
  private applyVisitView(): void {
    const view = GameState.visitView;
    if (!view || this.region !== 'hometown') return;
    this.farmField?.clearAll();
    this.visitFarmStore = createFarmViewStore(view.farm);
    this.computeHomeObjects();
    this.rebuildCollision();
    this.renderHomeObjects();
  }

  /**
   * 서버의 방문 상태를 화면에 맞춘다(200ms) —
   * 집주인: 청이 오면 묻기 · 들인 동안 집 모습 올리기 / 손님: 답(들임 · 사양 · 무응답) 알리기 · 집 모습 받기 · 끝나면 내 집으로.
   */
  private syncVisits(): void {
    const me = MultiplayerClient.playerId;
    if (!me) return;
    for (const v of MultiplayerClient.visits) {
      const seen = VISIT_SEEN.get(v.id);
      const host = v.toPlayerId === me;
      if (seen === v.status) continue;
      if (v.status === 'pending') {
        if (!host) { VISIT_SEEN.set(v.id, v.status); continue; }
        if (this.uiBlocked || this.isTransitioning) continue;   // 창이 닫히면 묻는다
        VISIT_SEEN.set(v.id, v.status);
        playSfx('notice');
        this.openPopup((close) => new ConfirmDialog(
          this, `${v.fromName} 씨가 집 구경을 오고 싶어 합니다.\n들이시겠습니까?`,
          () => { close(); void MultiplayerClient.respondVisit(v.id, true); },
          () => { close(); void MultiplayerClient.respondVisit(v.id, false); },
          { yes: '들이기', no: '사양하기' },
        ));
        continue;
      }
      if (v.status === 'accepted') {
        if (host) {
          VISIT_SEEN.set(v.id, v.status);
          this.hud?.pushLog(`[홈타운] ${v.fromName} 씨를 집 구경에 들였습니다`);
          kickHomeViewPush();   // 곧바로 집 모습을 올린다
          continue;
        }
        if (GameState.hometownStay.ownerHomeId === v.homeId) { VISIT_SEEN.set(v.id, v.status); continue; }
        if (this.uiBlocked || this.isTransitioning) continue;
        VISIT_SEEN.set(v.id, v.status);
        this.hud?.pushLog(`[홈타운] ${v.toName} 씨가 집 구경을 허락했습니다`);
        this.openPopup((close) => new ConfirmDialog(
          this, `${v.toName} 씨가 집 구경을 허락했습니다.\n지금 가 보시겠습니까?`,
          () => { close(); this.goVisit(v); },
          () => { close(); },
          { yes: '가기', no: '나중에' },
        ));
        continue;
      }
      // 끝남 · 사양 · 무응답 — 한 줄 · 구경 중이던 집이면 내 집으로
      VISIT_SEEN.set(v.id, v.status);
      const reason = v.reasonKo ?? MP_VISIT_REASON_KO.endedByHost;
      if (!host && v.status === 'ended' && GameState.visitingHometown && GameState.hometownStay.ownerHomeId === v.homeId && this.region === 'hometown') {
        this.returnToOwnHometown(reason);
        return;
      }
      if (seen !== undefined || v.status !== 'ended') this.hud?.pushLog(`[홈타운] ${reason}`);
    }
    // 집주인 — 들인 방문이 있으면 집 모습을 올린다(바뀌었거나 15초마다 한 번) · 307차 — 집 안 장면도 같은 함수를 부른다
    pumpHomeViewPush();
    // 손님 — 구경 중인 집의 모습이 새 판이면 받아 입힌다(집 안에 있는 동안 받은 판도 돌아오면 입힌다)
    if (GameState.visitingHometown && this.region === 'hometown') {
      pumpGuestView();
      if (this.visitAppliedSerial !== guestViewSerial()) {
        this.visitAppliedSerial = guestViewSerial();
        this.applyVisitView();
      }
    }
  }

  /**
   * 서버가 돌려준 거래 상태를 화면에 맞춘다 (200ms).
   *  proposed(내게 온 것) → 수락/거절 창 · open → 거래 창 · committed → 적용 · cancelled → 사유 한 번.
   */
  private syncTrade(): void {
    // 231차 — 파산한 캐릭터는 거래를 받지도 적용하지도 않는다(서버 retire가 내 쪽을 적용 완료로 닫는다)
    if (GameState.isBankrupt) { if (this.tradePanel) this.closeTradePanel(); return; }
    const t = MultiplayerClient.trade;
    if (!t) { if (this.tradePanel) this.closeTradePanel(); return; }
    const { me, other } = MultiplayerClient.tradeSides(t);
    switch (t.phase) {
      case 'proposed':
        if (t.to.userId === MultiplayerClient.userId && this.askedTradeId !== t.tradeId && !this.uiBlocked) {
          this.askedTradeId = t.tradeId;
          this.openPopup((close) => new ConfirmDialog(
            this, `${other.name} 님이 거래를 요청했습니다.\n수락하시겠습니까?`,
            () => { close(); void MultiplayerClient.respondTrade(t.tradeId, true); },
            () => { close(); void MultiplayerClient.respondTrade(t.tradeId, false); },
          ));
        }
        return;
      case 'open':
        if (!this.tradePanel) {
          this.tradePanel = this.openPopup(
            (close) => new TradePanel(this, () => { void MultiplayerClient.cancelTrade(t.tradeId); close(); }, {
              openQuantity: (cfg) => { this.openPopup((c2) => new QuantityDialog(this, { ...cfg, onConfirm: (q) => { c2(); cfg.onConfirm(q); }, onCancel: () => { c2(); cfg.onCancel(); } })); },
              pushLog: (m) => this.hud?.pushLog(m),
            }),
            () => { this.tradePanel = null; },
          );
        } else this.tradePanel.sync();
        return;
      case 'committed':
        this.closeTradePanel();
        if (!me.offer.applied) {
          // 232차 — 세이브에 적용 기록이 있으면(저장 직후 꺼져 서버에 못 알린 경우) 서버에만 알린다
          //   이미 알린 적이 있는데도 서버가 미적용이라고 하면 그 통지가 닿지 못한 것 — 간격을 두고 다시 알린다
          if (GameState.hasAppliedTrade(t.tradeId)) {
            if (!MultiplayerClient.hasAppliedTrade(t.tradeId)) MultiplayerClient.markTradeApplied(t.tradeId);
            else MultiplayerClient.resendTradeApplied(t.tradeId);
          }
          else if (!MultiplayerClient.hasAppliedTrade(t.tradeId)) this.applyTrade(t, me, other);
        }
        return;
      case 'cancelled':
        this.closeTradePanel();
        if (this.notedTradeId !== t.tradeId) {
          this.notedTradeId = t.tradeId;
          this.hud?.pushLog(`[거래] ${t.reasonKo ?? MP_TRADE_REASON_KO.cancelled}`);
        }
        return;
    }
  }

  private closeTradePanel(): void {
    const p = this.tradePanel;
    if (!p) return;
    this.tradePanel = null;
    const e = this.popupStack.find((x) => x.panel === p);
    if (e) e.close(); else p.destroy();
  }

  /**
   * 도장 찍힌 거래를 내 인벤토리에 적용한다 — **한 번만**(localStorage 기억).
   * 내가 준 것을 빼고 상대가 준 것을 넣는다. 재화는 `quiet`로 — earn 목표에 세지 않는다.
   */
  private applyTrade(t: MpTradeState, me: MpTradeState['from'], other: MpTradeState['from']): void {
    // 232차 — 내 쪽은 **있는 만큼만** 낸다(확정과 적용 사이에 물건 · 돈이 줄었으면 `removeQty`/`addCoins`가
    //   통째로 실패해 아무것도 안 빠지는데 상대는 받는다 = 생성). 모자란 몫은 로그로 남긴다.
    let short = 0;
    for (const it of me.offer.items) {
      const have = InventoryStore.find(it.srcId)?.qty ?? 0;
      const take = Math.min(have, it.qty);
      if (take > 0) InventoryStore.removeQty(it.srcId, take);
      short += it.qty - take;
    }
    if (me.offer.coins > 0) {
      const pay = Math.min(me.offer.coins, GameState.player.inventory.coins);
      if (pay > 0) GameState.addCoins(-pay, true, 'trade');
      if (pay < me.offer.coins) short += 1;
    }
    let lost = 0;
    for (const it of other.offer.items) if (!InventoryStore.importTradeItem(it)) lost += it.qty;
    // 233차 — 받은 돈도 「재화 모으기」에 센다(사용자 결정: 빌린 돈으로 채우는 것도 멀티의 한 방법)
    if (other.offer.coins > 0) GameState.addCoins(other.offer.coins, false, 'trade');
    // 232차 — 적용 기록 + 인벤토리 + 돈을 한 번에 저장한 **뒤에** 서버에 「적용함」을 알린다.
    //   (저장 전에 알리면, 그 사이 꺼졌을 때 서버 기록은 지워지고 세이브는 옛 것이라 복제된다)
    const saved = GameState.commitTradeApplied(t.tradeId);
    MultiplayerClient.markTradeApplied(t.tradeId);
    this.events.emit('inventory-changed');
    this.hud?.refreshQuickslots();
    const gave = [...me.offer.items.map((i) => `${i.name} x${i.qty}`), ...(me.offer.coins ? [`${me.offer.coins.toLocaleString()}원`] : [])].join(', ') || '없음';
    const got = [...other.offer.items.map((i) => `${i.name} x${i.qty}`), ...(other.offer.coins ? [`${other.offer.coins.toLocaleString()}원`] : [])].join(', ') || '없음';
    this.hud?.pushLog(`[거래] ${MP_TRADE_REASON_KO.done} 준 것: ${gave} / 받은 것: ${got}`);
    if (saved) this.hud?.pushLog('[거래] 거래 내용을 저장했습니다');
    if (lost) this.hud?.pushLog(`[경고] 가방이 가득 차 ${lost}개를 받지 못했습니다`);
    if (short) this.hud?.pushLog('[경고] 건네기로 한 것 중 일부가 이미 없어 다 건네지 못했습니다');
  }

  /**
   * 피어 소프트 푸시 (145차 — 스타듀 방식). 겹침을 허용하되 서서히 벌린다.
   *
   * ⚠ **피어에게 물리 바디를 달지 않는다** — 피어 좌표는 1초 폴링이라 스냅샷이 튄다.
   * 정지 바디를 달면 순간이동한 유령에 내가 끼인다. 대신 **내 바디만** 분리 속도를 받는다.
   * 양쪽 클라이언트가 각자 자기를 밀어내므로 결과는 대칭이고, 지터에 면역이며, 이동이 막히지 않는다.
   * 또 **밀려 들어갈 칸이 막혀 있으면 그 축으로는 밀지 않는다**(벽·바다로 밀려나는 것 방지).
   */
  private applyPeerPush(delta: number): void {
    if (!this.peerFeet.length || !this.playerBody || this.playerActionLocked || this.uiBlocked) return;
    const R = RegionFieldScene.PEER_PUSH_RADIUS;
    let ax = 0, ay = 0;
    for (const f of this.peerFeet) {
      let dx = this.playerBody.x - f.x;
      let dy = this.playerBody.y - f.y;
      let d = Math.hypot(dx, dy);
      if (d >= R * 2) continue;
      if (d < 0.001) {
        // ⚠ 정확히 겹치면 분리 방향이 0벡터라 영영 안 벌어진다(실측으로 잡음).
        //   id 비교로 서로 **반대 방향**을 고른다 — 양쪽이 자기를 밀므로 결과가 대칭이다.
        dx = MultiplayerClient.playerId < f.id ? -1 : 1;
        dy = 0;
        d = 1;
      }
      const push = (1 - d / (R * 2));
      ax += (dx / d) * push;
      ay += (dy / d) * push;
    }
    if (ax === 0 && ay === 0) return;
    const mag = Math.hypot(ax, ay);
    const sp = RegionFieldScene.PEER_PUSH_SPEED * Math.min(1, mag);
    const vx = (ax / mag) * sp;
    const vy = (ay / mag) * sp;
    const step = delta / 1000;
    const nx = this.playerBody.x + vx * step;
    const ny = this.playerBody.y + vy * step;
    if (this.walkableAtWorld(nx, this.playerBody.y)) this.playerBody.x = nx;
    if (this.walkableAtWorld(this.playerBody.x, ny)) this.playerBody.y = ny;
  }

  /** 발밑 반경 (px) — 32px 타일의 약 1/4. 몸통이 아니라 발만 본다 */
  private static readonly PEER_PUSH_RADIUS = 7;
  /** 분리 속도 (px/s) — 걷기(210)의 절반 아래라 "밀려난다"기보다 "비켜진다" */
  private static readonly PEER_PUSH_SPEED = 90;

  /** 월드 좌표가 걸어갈 수 있는 칸인가 (밀어내기 안전판) */
  private walkableAtWorld(x: number, y: number): boolean {
    const c = Math.floor(x / TR), r = Math.floor(y / TR);
    const t = this.terrainAt(c, r);
    return t !== undefined && t !== 'water' && t !== 'building';
  }

  /**
   * 건물 뒤로 들어가면 지붕·벽을 반투명하게 (145차 — 사용자 지시).
   *
   * ⚠ **트리거 콜라이더를 새로 달지 않는다.** 이 게임의 건물 몸통은 청크 텍스처에 구워져 있고,
   * 그 위에 얹히는 것은 POI 프리팹 이미지다. POI 187곳에 트리거를 다는 대신 **이미 있는
   * 프리팹 사각형**에 발끝을 넣어 본다(새 물리 바디 0개).
   *
   * 판정은 두 가지를 모두 만족할 때다 —
   *  ① 발끝이 프리팹 그림 안에 있고 ② 내 깊이가 그 그림보다 뒤(= 내 y가 더 작다).
   * ②가 없으면 건물 **앞**을 지날 때도 투명해진다(그때는 내가 이미 앞에 그려진다).
   *
   * 나가는 판정은 사각형을 `OCCLUDE_HYSTERESIS`만큼 넓혀서 본다 — 가장자리를 따라 걸을 때
   * 켜졌다 꺼졌다 깜빡이지 않게.
   */
  private updateOccluders(delta: number): void {
    this.occludeAt += delta;
    if (this.occludeAt < 120 || !this.playerBody) return;
    this.occludeAt = 0;
    const px = this.playerBody.x;
    const py = this.playerBody.y + this.PLAYER_FOOT_OFFSET;

    // 대상 = POI 프리팹(145차) + **타일 건물 지붕·주택 오브젝트**(150차).
    //  구 구현은 프리팹만 봐서 "상호작용 건물 뒤는 비치는데 타일 건물 뒤는 안 보인다"는
    //  사용자 리포트가 났다.
    const targets: OccluderObj[] = [];
    for (const list of this.occludersByChunk.values()) targets.push(...list);
    const fromChunks = this.chunks?.listOccluders();
    if (fromChunks) targets.push(...fromChunks);

    for (const img of targets) {
      if (!img.active) continue;
      const on = this.faded.has(img);
      const pad = on ? RegionFieldScene.OCCLUDE_HYSTERESIS : 0;
      // ⚠ 원점이 제각각이다(프리팹 0.5/1 · 지붕 RT 0/0) → **경계 상자**로 판정한다.
      //  239차 — 벡터 건물은 틀에 벽 높이 · 그림자가 들어 틀 아래쪽은 건물 **앞**이다. 바닥선(`bottomY`)이 있으면 그 위만 "뒤"로 본다.
      const b = img.getBounds();
      const bottom = (img.getData('bottomY') as number | undefined) ?? b.bottom;
      const inside = py < bottom + pad && py > b.top - pad
        && px > b.left - pad && px < b.right + pad;
      if (inside === on) continue;
      if (inside) this.faded.add(img); else this.faded.delete(img);
      const wl = img.getData('winLight') as Phaser.GameObjects.Graphics | undefined;   // PIXEL_GRID 6(3) — 창 불도 같이 비친다
      this.tweens.killTweensOf(img); if (wl) this.tweens.killTweensOf(wl);
      this.tweens.add({
        targets: wl ? [img, wl] : img, alpha: inside ? RegionFieldScene.OCCLUDE_ALPHA : 1,
        duration: RegionFieldScene.OCCLUDE_MS, ease: 'Sine.easeOut',
      });
    }

    // 338차 — 산의 나무(촘촘한 숲): 내 앞(남쪽)에 서서 나를 덮는 나무는 비쳐 보인다.
    //  수가 많아 경계 상자를 만들지 않는다 — 나무는 바닥 가운데가 원점이라 폭 · 키만으로 본다.
    // 402 — 홈타운(레거시 맵)은 마당 나무 그림이 갓이다(밭 칸을 밟고 갓 밑에 들면 비친다)
    const near = this.chunks?.canopiesNear(px, py, 140)
      ?? (this.homeTrees.length ? this.homeTrees.filter((t) => Math.abs(t.x - px) < 140 && Math.abs(t.y - py) < 180) : undefined);
    if (near) {
      const hit = new Set<Phaser.GameObjects.Image>();
      /** (fx, fy) = 발 자리 · `tall` = 그 위로 가려지면 안 되는 높이. 밑동이 그 발보다 아래(앞에 그려진다)고 수관이 몸에 걸치는 나무 */
      const mark = (list: Phaser.GameObjects.Image[], fx: number, fy: number, tall: number): void => {
        for (const img of list) {
          if (!img.active) continue;
          const pad = this.fadedTrees.has(img) ? RegionFieldScene.OCCLUDE_HYSTERESIS : 0;
          // 348차 — 구운 나무는 표의 수관 키 · 반폭(그림 크기에는 그림자가 들어 있다)
          const up = (img.getData('artUp') as number | undefined) ?? img.displayHeight;
          const hw = (img.getData('artHalfW') as number | undefined) ?? img.displayWidth * 0.42;
          if (img.y > fy - pad && img.y - up < fy - tall + pad && Math.abs(img.x - fx) < hw + pad) hit.add(img);
        }
      };
      mark(near, px, py, 20);
      // 369 — 뛰어서 새 나무 가지 밑으로 들어가면 세운 대 끝이 가지에 걸릴 수 있다(나무 한 그루마다 한 번)
      if (this.time.now - this.lastRunAt < 200) for (const img of hit) if (!this.fadedTrees.has(img)) this.carryImpact('branch');
      // 산나물 포기(299차 — 칸 바닥에 선 작은 그림)가 나무에 덮이면 찾을 수 없다 — 화면 둘레의 포기를 덮는 나무도 비친다
      if (this.forage && this.chunks) {
        for (const sp of this.forage.allSpots()) {
          const sx = sp.tx * TR + TR / 2, sy = sp.ty * TR + TR - 1;
          if (Math.abs(sx - px) > 760 || Math.abs(sy - py) > 480) continue;
          mark(this.chunks.canopiesNear(sx, sy, 110), sx, sy, 6);
        }
      }
      for (const img of hit) {
        if (this.fadedTrees.has(img)) continue;
        this.fadedTrees.add(img);
        this.tweens.killTweensOf(img);
        // 343차 — 늘 비치는 그림(시장 지붕 `baseAlpha`)은 그 값의 절반 아래로 더 흐리게
        const base = (img.getData('baseAlpha') as number | undefined) ?? 1;
        this.tweens.add({ targets: img, alpha: Math.min(RegionFieldScene.CANOPY_ALPHA, base * 0.45), duration: RegionFieldScene.OCCLUDE_MS, ease: 'Sine.easeOut' });
      }
      for (const img of [...this.fadedTrees]) {
        if (hit.has(img)) continue;
        this.fadedTrees.delete(img);
        if (!img.active) continue;
        this.tweens.killTweensOf(img);
        this.tweens.add({ targets: img, alpha: (img.getData('baseAlpha') as number | undefined) ?? 1, duration: RegionFieldScene.OCCLUDE_MS, ease: 'Sine.easeOut' });
      }
    }

    // 청크가 내려가면 그 그림은 파괴된다 — 죽은 참조를 걷어낸다.
    if (this.faded.size > 64) {
      for (const img of [...this.faded]) if (!img.active) this.faded.delete(img);
    }
  }

  /** 건물 뒤에 섰을 때 지붕 알파 */
  private static readonly OCCLUDE_ALPHA = 0.38;
  /** 338차 — 나를 덮은 산 나무의 알파(줄기는 보이고 몸이 비친다) */
  private static readonly CANOPY_ALPHA = 0.34;
  /** 페이드 시간 (ms) — 딱 끊기면 튀어 보인다 */
  private static readonly OCCLUDE_MS = 200;
  /** 나가는 판정 여유 (px) — 경계를 따라 걸을 때 깜빡임 방지 */
  private static readonly OCCLUDE_HYSTERESIS = 6;

  /**
   * 채팅 입력 시작 (145차).
   *
   * ⚠ **Phaser 키보드 플러그인을 통째로 끈다.** 일반 `keydown` 리스너에서 삼키고
   * `stopPropagation()`을 불러도 소용이 없다 — Phaser는 같은 DOM 이벤트로 `keydown-B`,
   * `keydown-ESC` 같은 조합 이벤트를 **따로 emit**하기 때문이다(실측: 채팅에 `b`를 치면
   * 쿨러 창이 열렸다). 입력 중에는 window에서 직접 받아 HUD로 넘긴다.
   */
  private startCompose(): void {
    if (this.chatInput) return;
    this.hud?.beginCompose();
    // ⚠ 150차: 구 구현은 window keydown에서 `ev.key`를 한 자씩 받아 **한글이 입력되지 않았다**
    //   (조합 중에는 key가 'Process'로 오고 완성 글자는 keydown으로 오지 않는다).
    //   숨김 DOM 입력에 맡기고 값만 받아 온다. Phaser 키보드는 TextInput이 꺼 준다.
    this.chatInput = new TextInput(this, {
      maxLength: MP_CHAT_MAX_LEN,
      filter: (v) => v.replace(/[\r\n\t]/g, ''),
      onChange: (v) => this.hud?.setCompose(v),
      onSubmit: (v) => {
        const text = v.trim();
        this.hud?.commitCompose();
        this.endCompose();
        if (!text) return;
        MultiplayerClient.say(text);
        // 혼자 하는 중이면 서버가 돌려줄 사람이 없다 — 내 화면에만 남긴다(혼잣말).
        if (!MultiplayerClient.isConnected) this.hud?.pushLog(`${GameState.player.nickname}: ${text}`);
      },
      onCancel: () => { this.hud?.cancelCompose(); this.endCompose(); },
    });
  }

  private endCompose(): void {
    if (!this.chatInput) return;
    this.chatInput.close();
    this.chatInput = undefined;
    this.hud?.cancelCompose();
  }

  /** 채팅 입력 중인 숨김 DOM 입력 (없으면 입력 중이 아니다) */
  private chatInput?: TextInput;
  /** 191차 — 프롤로그 말풍선 코치 (create에서 새로 만든다) */
  private coach?: PrologueCoach;

  private clearPeers(): void {
    for (const o of this.peerObjs.values()) { o.img.destroy(); o.tag.destroy(); o.badge?.destroy(); o.title?.destroy(); }
    this.peerObjs.clear();
    this.peerFeet = [];
  }

  /** NPC 근접 [F] 힌트 + 방문 장소(영금정 등) 자동 달성 — 150ms 스로틀 */
  // ═══════════════════════════════════════════════════
  // 155차 — 퀘스트 목표 화살표 가이드 + 추적기 + 전체 지도
  // ═══════════════════════════════════════════════════

  /** 이름 조회 — core `objectiveHowToKo`가 클라 데이터 이름을 쓰게 한다 */
  private guideNames(): GuideNames {
    return {
      npcName: (id) => getStoryNpc(id)?.nameKo ?? id,
      itemName: (id) => {
        const hit = this.guideItemNames.get(id);
        if (hit) return hit;
        const n = buildItemWikiCatalog().find((w) => w.id === id)?.name ?? id;
        this.guideItemNames.set(id, n);
        return n;
      },
      regionName: (id) => this.regionNameKo(id),
      jobName: (id) => getDayJob(id)?.nameKo ?? id,
      placeName: (key) => STORY_PLACES.find((p) => p.key === key)?.labelKo ?? key.replace(/^poi:/, ''),
    };
  }

  /** 263차 — 데이터 지역 → 그 데이터 지역을 쓰는 이 지역의 출조 구역 이름(여럿이면 첫째) */
  private areaNameOfDataRegion(dataRegion: string): string {
    for (const a of getRegionAreaNodes(this.region)) {
      if (SEAMLESS_AREA_REGIONS[a.fieldMapId]?.dataRegion === dataRegion) return a.name;
    }
    return this.regionNameKo(this.region);
  }

  private regionNameKo(id: string): string {
    if (id === 'hometown') return '숙소(집)';
    return getRegionById(id)?.nameKo ?? WORLD_NODE_DATABASE.find((n) => n.id === id)?.name ?? id;
  }

  /**
   * 지금 안내할 할 일 — 활성(메인 우선) → 전부 끝났으면 발주자에게 보고 → 활성이 없으면 받을 수 있는 메인.
   * 화살표는 **하나만** 가리킨다(여럿을 동시에 가리키면 어느 것도 못 가리킨 셈이다).
   */
  private pickGuideQuest(kindWanted?: 'main' | 'sub'): { q: StoryQuestDef; idx: number | null; kind: 'active' | 'offer' } | null {
    const entry = (q: StoryQuestDef): { q: StoryQuestDef; idx: number | null; kind: 'active' } =>
      ({ q, idx: nextObjectiveIndex(q, (i) => StoryStore.objectiveDone(q, i)), kind: 'active' });
    // 일지에서 고정한 할 일이 최우선(사용자 지시) — 없으면 활성 할 일, 그다음 받을 수 있는 메인
    const pinnedId = kindWanted === 'sub' ? StoryStore.pinned.sub : StoryStore.pinned.main;
    const pinned = pinnedId ? STORY_QUESTS.find((q) => q.id === pinnedId) : undefined;
    if (pinned) {
      const pst = StoryStore.status(pinned);
      if (pst === 'active') return entry(pinned);
      // 177차 — 아직 받지 않은 할 일을 고정했다면 발주자에게 가는 길을 가리킨다
      if (pst === 'available' && pinned.giver) return { q: pinned, idx: null, kind: 'offer' };
    }
    const act = STORY_QUESTS.filter((q) => StoryStore.status(q) === 'active'
      && (!kindWanted || q.kind === kindWanted))
      .sort((a2, b2) => (a2.kind === b2.kind ? 0 : a2.kind === 'main' ? -1 : 1));
    if (act.length) return entry(act[0]);
    if (kindWanted === 'sub') return null;
    const off = STORY_QUESTS.find((q) => q.kind === 'main' && !!q.giver && StoryStore.status(q) === 'available');
    return off ? { q: off, idx: null, kind: 'offer' } : null;
  }

  /** 목표 → 이 지역의 월드 좌표(있으면) / 다른 지역이면 `away` */
  private resolveGuideTarget(t: QuestGuideTarget): { x: number; y: number; label: string } | { away: string } | null {
    const names = this.guideNames();
    switch (t.kind) {
      case 'npc': {
        if (!t.npcId) return null;
        // 291차 — 그 지역에서만 만나는 단계면 다른 지역의 그 사람은 가리키지 않는다(속초의 도현수 ≠ 부산에서 받는 편)
        const must = t.meetRegion;
        const mustArea = must ? STORY_GUEST_ANCHORS.find((a) => a.regionId === must)?.dataRegion : undefined;
        const n = !must || (must === this.region && (!mustArea || mustArea === this.seamlessDef?.dataRegion))
          ? this.storyNpcs.find((s) => s.def.npcId === t.npcId) : undefined;
        if (n) return { x: n.x, y: n.y - 12, label: names.npcName(t.npcId) };
        // 178차 — 이 지역에 서 있지 않으면 어느 지역으로 가야 하는지 알려준다.
        // 291차 — **그 사람이 지금 있는 곳**(집 자리 · 출장)을 본다. 구: 할 일의 지역을 먼저 가리켜, 의뢰인이 속초에만 서 있는
        //  다른 지역 편 76편이 「같은 지역인데 안내 없음」 · 「엉뚱한 지역」이 됐다. 추적 중인 할 일의 지역에 그 사람이 있으면 그것이 먼저다.
        const where = must ? { regionId: must, dataRegion: mustArea } : StoryStore.npcWhere(t.npcId, t.regionId);
        if (!where) return null;
        // 263차 — 같은 지역의 다른 데이터 지역(부산 백운포 ↔ 감천 등)이면 그 출조 구역 이름으로 안내한다
        if (where.regionId === this.region && where.dataRegion && where.dataRegion !== this.seamlessDef?.dataRegion) {
          return { away: this.areaNameOfDataRegion(where.dataRegion) };
        }
        if (where.regionId === this.region) return null;   // 같은 지역인데 안 서 있으면(집 안 · 일과) 조용히 안내 없음
        return { away: this.regionNameKo(where.regionId) };
      }
      case 'place': {
        // 188차 — 프롤로그 홈타운 지점(집 문·우물·버스 정류장)
        if (t.placeKey?.startsWith('home:')) {
          const inst = ({ 'home:door': 'home_door', 'home:well': 'well_1', 'home:bus': 'bus_stop' } as Record<string, string>)[t.placeKey];
          const o = this.region === 'hometown' ? this.homeObjects.find((h) => h.instanceId === inst) : undefined;
          if (!o) return this.region === 'hometown' ? null : { away: '숙소(집)' };
          const label = t.placeKey === 'home:door' ? '집' : t.placeKey === 'home:well' ? '우물' : '출조 버스';
          return { x: o.tx * TR + TR / 2, y: o.ty * TR + TR / 2, label };
        }
        const pl = STORY_PLACES.find((p) => p.key === t.placeKey);
        if (!pl) return null;
        if (pl.regionId !== this.region) return { away: this.regionNameKo(pl.regionId) };
        return { x: pl.tx * TR + TR / 2, y: pl.ty * TR + TR / 2, label: pl.labelKo };
      }
      case 'shop': {
        const want = t.shopHint === 'daily' ? 'mm_daily' : t.shopHint === 'market' ? 'mm_market' : t.shopHint === 'mart' ? 'mm_mart' : null;
        const px = this.playerBody.x, py = this.playerBody.y;
        const pool = want ? this.miniShopMarkers.filter((m) => m.icon === want) : this.miniShopMarkers;
        const list = pool.length ? pool : this.miniShopMarkers;
        let best: MiniMarker | null = null, bd = Infinity;
        for (const m of list) { const d = Math.hypot(m.wx - px, m.wy - py); if (d < bd) { bd = d; best = m; } }
        if (!best) return this.region === 'hometown' ? { away: '속초 시장' } : null;
        const kind = (Object.entries(RegionFieldScene.MINI_SHOP_ICON).find(([, ic]) => ic === best!.icon)?.[0] ?? 'market') as BuildingKind;
        return { x: best.wx, y: best.wy, label: pool.length ? BUILDING_LABEL[kind] : '가까운 상점' };
      }
      case 'region': {
        if (!t.regionId || t.regionId === this.region) return null;
        if (this.region === 'hometown') {
          const bus = this.homeObjects.find((o) => o.interact === 'bus');
          if (bus) return { x: bus.tx * TR + TR / 2, y: bus.ty * TR + TR / 2, label: '출조 버스' };
        }
        return { away: this.regionNameKo(t.regionId) };
      }
      case 'bed': {
        if (this.region === 'hometown') {
          const door = this.homeObjects.find((o) => o.interact === 'door');
          if (door) return { x: door.tx * TR + TR / 2, y: door.ty * TR + TR / 2, label: '집 (침대)' };
        }
        return { away: '숙소(집)' };
      }
      default: return null;
    }
  }

  /** 235차 — 행동 목표의 현장 지점 → 이 지역의 좌표 / 다른 지역이면 `away` */
  private resolveTriggerTarget(def: StoryFieldTrigger): { x: number; y: number; label: string } | { away: string } | null {
    if (def.regionId !== this.region) return { away: this.regionNameKo(def.regionId) };
    const tr = this.storyTriggers.find((x) => x.def.id === def.id);
    return tr ? { x: tr.x, y: tr.y - 12, label: def.labelKo } : null;
  }

  /** 400ms마다 목표를 다시 고르고, 매 프레임 화살표를 그린다 */
  private updateQuestGuide(delta: number): void {
    this.questGuideAt += delta;
    if (this.questGuideAt >= 400) {
      this.questGuideAt = 0;
      const main = this.pickGuideQuest('main');
      const sub = this.pickGuideQuest('sub');
      // 267차 — 화살표 둘: 메인(노란) · 서브(파란)를 **각각** 가리킨다(사용자 「두 개 별도로 indicator 분리 … 각각 추적되고 표시되도록」).
      //   옛 규칙은 메인이 있으면 서브는 줄만 있고 화살표가 없어 「서브 체크 넣어도 메인 안내만 나옴」으로 보였다.
      this.questTargetPos = null;
      this.questSubTargetPos = null;
      const entries: QuestTrackerEntry[] = [];
      // 307차 — 남의 집(홈타운 구경)에서는 할 일 화살표를 감춘다(사용자 지시 — 그 마당의 표지는 내 이야기의 자리가 아니다).
      //   「지금 할 일」 줄은 그대로 둔다. 내 집 · 다른 지역으로 돌아오면 다음 400ms 틱에 다시 뜬다
      const arrows = !GameState.visitingHometown;
      if (main) { const b = this.buildTrackerEntry(main, arrows); if (b.pos) this.questTargetPos = b.pos; entries.push(b.entry); }
      if (sub) { const b = this.buildTrackerEntry(sub, arrows); if (b.pos) this.questSubTargetPos = b.pos; entries.push(b.entry); }
      // 388차 — 맡은 운반 일감(자리까지 → 돌아가 품삯)
      this.questJobTargetPos = null;
      const jb = this.deliveryJobEntry(arrows);
      if (jb) { entries.push(jb.entry); this.questJobTargetPos = jb.pos; }
      this.hud?.setQuestTracker(entries.length ? { entries } : null);
    }
    this.drawQuestArrow();
  }

  /** 388차 — 맡은 운반 일감의 「지금 할 일」 한 줄 + 안내 자리 */
  private deliveryJobEntry(claimArrow: boolean): { entry: QuestTrackerEntry; pos: { x: number; y: number } | null } | null {
    const run = StoryStore.deliveryRun();
    const job = run ? getDayJob(run.jobId) : undefined;
    if (!run || !job?.delivery) return null;
    const names = this.guideNames();
    const who = names.npcName(job.npcId);
    if (!run.dropped) {
      const spot = job.delivery.spots.find((x) => x.id === run.spotId);
      const n = this.deliveryDrops?.nearestTarget();
      const here = n && n.target.key === `job:${job.id}`;
      return {
        entry: { kind: 'sub', title: job.nameKo, objective: `${spot?.labelKo ?? '정한 자리'}에 얼음 상자를 내려놓는다`,
          howTo: '자리 표시 위에서 [F]', distance: here || this.region === job.regionId ? undefined : `다른 지역 — ${names.regionName(job.regionId)}` },
        pos: claimArrow && here && n ? { x: n.x, y: n.y } : null,
      };
    }
    const res = this.resolveGuideTarget({ kind: 'npc', npcId: job.npcId, regionId: job.regionId });
    return {
      entry: { kind: 'sub', title: job.nameKo, objective: `${who}에게 돌아가 품삯을 받는다`, howTo: `${who}에게 [F] → 「다녀왔어요.」`,
        distance: res && 'away' in res ? `다른 지역 — ${res.away}` : undefined },
      pos: claimArrow && res && !('away' in res) ? { x: res.x, y: res.y } : null,
    };
  }

  /** 할 일 하나 → 「지금 할 일」 한 줄. `claimArrow`면 필드 화살표 목표도 이 할 일이 가져간다. */
  private buildTrackerEntry(
    pick: { q: StoryQuestDef; idx: number | null; kind: 'active' | 'offer' },
    claimArrow: boolean,
  ): { entry: QuestTrackerEntry; tookArrow: boolean; pos: { x: number; y: number; label: string } | null } {
    const names = this.guideNames();
    const { q, idx, kind } = pick;
    let target: QuestGuideTarget; let objective: string; let howTo: string;
    let stepTrigger: StoryFieldTrigger | undefined;
    if (kind === 'offer') {
      target = { kind: 'npc', npcId: q.giver, regionId: q.region, meetRegion: StoryStore.meetRegionFor(q, 'offer') };
      objective = `새 할 일 — ${names.npcName(q.giver)}에게 말을 건다`;
      howTo = `${names.npcName(q.giver)}에게 다가가 [F] → 「내가 도와줄 수 있는 게 있을까요?」`;
    } else if (idx === null) {
      target = q.giver ? { kind: 'npc', npcId: q.giver, regionId: q.region, meetRegion: StoryStore.meetRegionFor(q, 'complete') } : { kind: 'none' };
      objective = q.giver ? `${names.npcName(q.giver)}에게 돌아가 보고한다` : '할 일을 마쳤다 — 일지(J)에서 확인';
      howTo = q.giver ? `${names.npcName(q.giver)}에게 [F]` : '';
    } else {
      const o = q.objectives[idx];
      target = objectiveTarget(q, o);
      if (target.kind === 'npc' && (o.kind === 'talk' || o.kind === 'deliverFree')) target.meetRegion = StoryStore.meetRegionFor(q, idx);
      const tgt = StoryStore.objectiveTarget(o);
      const cur = Math.min(tgt, o.actionKey
        ? StoryStore.actionStep(q.id, idx)
        : (StoryStore.progress(q.id)?.obj[idx] ?? 0));
      objective = (narrativeOf(q.id)?.objectives?.[idx] ?? o.labelKo)
        + (o.actionKey || tgt > 1 ? ` (${cur}/${tgt}${o.actionKey && cur >= tgt ? ' · 준비 완료!' : ''})` : '');
      howTo = objectiveHowToKo(q, o, names);
      // 235차 — 행동 목표는 **지금 단계의 출처**가 어디로 · 어떻게를 정한다(현장 지점 · 의뢰인 · 좌판 주인 · 창)
      const ag = actionStepGuide(q, idx, names.npcName);
      if (ag) {
        howTo = ag.howToKo;
        stepTrigger = ag.trigger;
        target = ag.npcId ? { kind: 'npc', npcId: ag.npcId, regionId: q.region }
          : ag.market ? { kind: 'shop', shopHint: 'market' } : { kind: 'none' };
      }
    }
    let res = stepTrigger ? this.resolveTriggerTarget(stepTrigger) : this.resolveGuideTarget(target);
    // 388차 — 이야기 운반 목표(외출증 세 횟집)는 아직 내려놓지 않은 가장 가까운 자리를 가리킨다
    if (idx !== null && kind === 'active' && q.objectives[idx]?.placeKey && storyDeliveryOf(q.id)?.objectiveKey === q.objectives[idx].placeKey) {
      const n = this.deliveryDrops?.nearestTarget();
      if (n && n.target.key.startsWith(`story:${q.id}:`)) res = { x: n.x, y: n.y, label: n.target.spot.labelKo };
    }
    let distance: string | undefined;
    let tookArrow = false;
    let pos: { x: number; y: number; label: string } | null = null;
    if (res && 'away' in res) {
      distance = `다른 지역 — ${res.away}`;
      if (!howTo || target.kind === 'npc') howTo = `${res.away}(으)로 이동 — 버스 정류장 [F] → 전국 지도`;
    } else if (res && claimArrow) {
      pos = res;   // 267차 — 어느 화살표가 가져갈지는 부르는 쪽이 정한다(메인 · 서브 따로)
      tookArrow = true;
    }
    // 직전 목표가 「완료 직후 안내」를 갖고 있고 이번 목표를 아직 시작하지 않았다면,
    // 방금 무엇을 끝냈고 이제 무엇을 할 차례인지 한 줄로 잇는다 (165차).
    let settled = idx !== null && !!q.objectives[idx] && StoryStore.objectiveDone(q, idx);
    if (idx !== null && idx > 0) {
      const prev = q.objectives[idx - 1];
      const started = (StoryStore.progress(q.id)?.obj[idx] ?? 0) > 0;
      if (prev?.afterKo && StoryStore.objectiveDone(q, idx - 1) && !started) {
        objective = prev.afterKo;
        settled = true;
      }
    }
    const title = `${q.titleKo}${settled ? ' (완료!)' : ''}`;
    return {
      entry: {
        kind: q.kind === 'sub' ? 'sub' : 'main',
        title, objective, howTo: howTo || undefined, distance,
        pinned: StoryStore.isPinned(q.id),
      },
      tookArrow,
      pos,
    };
  }

  /** 캐릭터 기준 화살표 — 목표 방향, 반지름 46px. 가까우면(56px) 감춘다. 점멸(사용자 지시 "빤짝이는 화살표"). */
  /**
   * 385 — 할 일 · 핀 안내는 걸어갈 길로(`GuideRoute`): 화면 밖이면 길이 화면을 빠져나가는 가장자리에 화살표 + 남은 길이,
   * 화면 안이면 목표 머리 위 핀, 첫째 목표는 발밑 발자국. 옛 「주인공 둘레 화살표 + 이름 · 거리 글」은 글이 화살표를 가렸다(사용자 리포트).
   * 178차 — 설정에서 끄면 할 일 안내만 사라진다(직접 찍은 지도 핀은 그대로). 색: 메인 노란 · 서브 파란 · 핀 하늘색(267차).
   */
  private guideRoute?: GuideRoute;
  private drawQuestArrow(): void {
    const blocked = !this.playerBody || this.uiBlocked || this.isTransitioning;
    if (!this.guideRoute) {
      this.guideRoute = new GuideRoute(this, {
        cols: this.cols, rows: this.rows, tr: TR,
        passable: (c, r) => this.isWalkable(c, r),
        player: () => ({ x: this.playerBody.x, y: this.playerBody.y + this.PLAYER_FOOT_OFFSET }),
        metersPerPx: () => this.metersPerPx(),
        reserved: () => this.screenReserved(),
      });
      this.events.once('shutdown', () => { this.guideRoute?.destroy(); this.guideRoute = undefined; });
    }
    const targets: GuideTarget[] = [];
    if (this.showQuestGuide && this.questTargetPos) targets.push({ key: 'main', x: this.questTargetPos.x, y: this.questTargetPos.y, color: QUEST_ARROW_MAIN });
    if (this.showQuestGuide && this.questSubTargetPos) targets.push({ key: 'sub', x: this.questSubTargetPos.x, y: this.questSubTargetPos.y, color: QUEST_ARROW_SUB });
    if (this.showQuestGuide && this.questJobTargetPos) targets.push({ key: 'job', x: this.questJobTargetPos.x, y: this.questJobTargetPos.y, color: QUEST_ARROW_SUB });
    const pin = MapPinStore.get(this.region);
    if (pin) targets.push({ key: 'pin', x: pin.x, y: pin.y, color: 0x5cd0ff, lift: 0 });
    this.guideRoute.update(targets, !blocked);
  }

  /** 월드 1px = N 미터 — 심리스 지역 1타일 5m · 구 타일맵 2m (안내 화살표·지도 정보 카드가 같은 값을 쓴다) */
  private metersPerPx(): number {
    return (this.chunks ? 5 : 2) / TR;
  }

  /** M — 전체 지도 오버레이 토글 */
  private toggleFullMap(): void {
    if (this.fullMapClose) { this.fullMapClose(); return; }
    if (this.uiBlocked || !this.hud) return;
    const mapTex = `rhud_mini_${this.mapId}`;
    if (!this.textures.exists(mapTex)) return;
    markPrologue('map');   // 188차 — 프롤로그 「지도(M)를 펼쳐 버스 정류장을 찾는다」
    StoryStore.emitActionOrigin('map-open');   // 235차 — 「항로와 기상 예보를 확인한다」(M6-07 항해 계획)
    this.openPopup((close) => {
      this.fullMapClose = close;
      return new FullMapPanel(this, {
        mapTex, cols: this.cols, rows: this.rows, worldW: this.worldW, worldH: this.worldH,
        titleKo: this.node.name,
        regionId: this.region,
        markers: () => (this.showFieldLabels ? this.lastMiniMarkers : [...this.lastMiniMarkers, ...this.miniPlaceMarkers]),
        player: () => ({ x: this.playerBody.x, y: this.playerBody.y }),
        peers: () => [...this.peerObjs.values()].map((o) => ({ x: o.img.x, y: o.img.y, name: o.tag.text })),
        target: () => this.questTargetPos,
        metersPerPx: this.metersPerPx(),
        onClose: close,
      });
    }, () => { this.fullMapClose = undefined; });
  }

  private updateStoryProximity(delta: number): void {
    this.storyProxAt += delta;
    if (this.storyProxAt < 150 || !this.playerBody) return;
    this.storyProxAt = 0;
    const px = this.playerBody.x, py = this.playerBody.y;
    let trigger: StoryFieldTrigger | null = null;
    let triggerDist = 58;
    for (const t of this.storyTriggers) {
      const available = this.storyTriggerAvailable(t.def);
      t.mark.setVisible(available && !t.actor); t.label.setVisible(available);
      t.actor?.spr.image.setVisible(available);
      if (!available) continue;
      const d = Math.hypot(t.x - px, t.y - py);
      if (d < triggerDist) { triggerDist = d; trigger = t.def; }
    }
    // 186차 — 상판 위에서는 밑의 현장 지점·인물이 가깝게 잡히지 않는다
    const deck = !!this.overpass?.onDeck;
    this.nearStoryTrigger = deck ? null : trigger;
    let nearest: StoryNpcPlacement | null = null, best = deck ? -1 : 48;
    for (const n of this.storyNpcs) {
      const d = Math.hypot(n.x - px, (n.y - 12) - py);
      if (d < best) { best = d; nearest = n.def; }
    }
    this.nearNpc = trigger ? null : nearest;
    // 퀘스트 마커는 600ms마다만 재평가 (상태가 안 바뀌면 교체도 없다)
    this.questMarkerAt += 150;
    if (this.questMarkerAt >= 600) { this.questMarkerAt = 0; this.syncStoryGuests(); this.refreshQuestMarkers(); }
    // ── 머리 위 [F] 안내 ──
    //  178차 — 상호작용이 겹치면 낱개로 나열하지 않고 「상호작용 — N가지」로 묶어 안내한다.
    //  각본 게이트(스토리 현장 지점)는 선택지로 내리지 않으므로 그것만 따로 먼저 알린다.
    const hintFor = (text: string, color: string): void => {
      if (!this.npcHintText) {
        // 63 — 할 일 화살표(62)가 머리 위를 지나도 글자가 위에 온다
        this.npcHintText = this.add.text(0, 0, '', worldLabelStyle(12)).setOrigin(0.5, 1).setDepth(63);
      }
      try {
        void color;   // 247차 — 색으로 나누던 것(각본 · 여럿)은 글로 말한다 — 글자는 늘 검정 · 흰 테
        this.npcHintText.setText(text).setPosition(px, this.playerHintY).setVisible(true);
      } catch (e) {
        console.warn('[RegionFieldScene] 오래된 상호작용 힌트 텍스트 폐기', e);
        this.npcHintText = undefined;
      }
    };
    if (this.uiBlocked || this.placing || this.forage?.isHolding) {   // 채집 중에는 진행 문구·바가 대신한다
      this.npcHintText?.setVisible(false);
    } else if (trigger) {
      hintFor(`[F] ${trigger.labelKo}`, '#ffe9a0');
    } else {
      const opts = this.collectInteractOptions();
      // 402 — 텃밭 칸 카드가 떠 있으면 머리 위 안내는 감춘다(할 일은 카드가 보인다 — 카드 옆에 글자가 겹쳤다)
      if (!opts.length || this.farmField?.cardShown) this.npcHintText?.setVisible(false);
      // 186차 — 채집·통발·화구는 자기 상태(허가·도구·남은 시간)를 담은 문장을 준다
      else if (opts.length === 1) {
        hintFor(opts[0].hint ?? `[F] ${opts[0].label}`, '#ffe9a0');
        // 214차 — 문 두드리기는 안내를 **문 위**에 띄운다(머리 위에 두면 바로 앞의 문을 덮는다 · 누구 집인지 문에 붙어 읽힌다)
        const home = this.nearNpc ? this.storyNpcs.find((x) => x.def === this.nearNpc && x.atHome && x.door) : undefined;
        if (home?.door) this.npcHintText?.setPosition(home.door.x, home.door.r * TR - 30);
      }
      else hintFor(`[F] 상호작용 — ${opts.length}가지`, '#b9f2ff');
    }
    // 방문 장소 — 234차: 반경에 **들어선 진입마다** 보고, 그 장소를 기다리는 목표가 있을 때만 「도착」을 알린다.
    //   구: 세션 내내 남는 `firedPlaces` — 퀘스트를 받기 전에 지나간 자리(경매장 하역 표시 등)는 그 세션 동안
    //   다시 잡히지 않아 진행이 막혔고, 파산 · 새 게임 · 다른 슬롯을 불러와도 지워지지 않았다(감사 치명-4).
    for (const pl of STORY_PLACES) {
      if (pl.regionId !== this.region) continue;
      if (pl.dataRegion && pl.dataRegion !== this.seamlessDef?.dataRegion) continue;   // 263차
      const cx = pl.tx * TR + TR / 2, cy = pl.ty * TR + TR / 2;
      if (Math.hypot(cx - px, cy - py) > pl.radiusTiles * TR) {
        this.insidePlaces.delete(pl.key);
        this.placeActionSent.delete(pl.key);
        continue;
      }
      // 기다리는 목표가 지금 생겨도(앞 목표를 이 자리에서 마쳤다) 같은 진입 안에서 잡힌다 — 순서형 M1-01 포함
      if (!this.insidePlaces.has(pl.key) && StoryStore.wantsVisit(pl.key)) {
        const m101q = getStoryQuest('M1-01');
        const m101i = m101q ? m101q.objectives.findIndex((o) => o.kind === 'visit' && o.placeKey === pl.key) : -1;
        const arrivalScene = m101q && m101i >= 0 && StoryStore.isActive('M1-01') && !StoryStore.objectiveDone(m101q, m101i);
        this.insidePlaces.add(pl.key);
        StoryStore.event({ kind: 'visit', placeKey: pl.key });
        this.placeActionSent.delete(pl.key);   // 도착 뒤에 이어지는 현장 행동이 이 도착을 받게 아래에서 다시 보낸다
        this.hud?.pushLog(`[장소] ${pl.labelKo}에 도착했습니다`);
        if (arrivalScene && (pl.key === 'poi:yeonggeumjeong' || pl.key === 'poi:okseon-stall')) {
          this.startSokchoArrivalCinematic(pl.key);
        }
      }
      // 장소 도착 뒤 이어지는 수동 목표의 현장 행동을 실제 이동/도착 이벤트에 연결한다(진입마다 한 번 —
      //  의뢰인에게 방식을 고른 목표만 받는다: `StoryStore.emitActionSource`).
      if (!this.placeActionSent.has(pl.key)) {
        this.placeActionSent.add(pl.key);
        StoryStore.emitActionSource('field', `place:${pl.key}`);
      }
    }
    const icePlace = STORY_PLACES.find((p) => p.key === 'poi:auction-ice-drop' && p.regionId === this.region);
    const iceProgress = StoryStore.progress('M1-02');
    const carryingIce = !!InventoryStore.find('quest_ice_crate');
    this.nearIceDrop = !!icePlace && StoryStore.isActive('M1-02') && carryingIce
      && (iceProgress?.obj[1] ?? 0) >= 1 && (iceProgress?.obj[2] ?? 0) === 0
      && Math.hypot(icePlace.tx * TR + TR / 2 - px, icePlace.ty * TR + TR / 2 - py) <= 48;
    this.iceDropMarker?.setVisible(StoryStore.isActive('M1-02') && (iceProgress?.obj[1] ?? 0) < 1);
  }

  // ═══════════════════════════════════════════════════
  // 178차 — 상호작용 겹침 선택 · 바닥의 물건(내려놓기 / 줍기 / 회수)
  // ═══════════════════════════════════════════════════

  /** 구 [F] 순서 그대로 (Shift+F 회수 · 선택지 실행의 공용 경로) */
  private runLegacyInteract(shift: boolean): void {
    if (this.nearObject) this.interactWithObject(this.nearObject, shift);
    else if (this.rodHolder?.onInteractKey()) { /* 207차 — 거치해 둔 낚싯대 잡기 */ }
    else if (this.stoveField?.onInteractKey(shift)) { /* 요리 패널 · 회수 확인 */ }
    else if (this.liveNet?.hasNear) this.liveNet.interact();   // 410
    else if (this.trapField?.onInteractKey()) { /* 통발 수거 확인 */ }
  }

  /** 캐릭터가 서 있는 타일 */
  private playerTile(): { c: number; r: number } {
    return { c: Math.floor(this.playerBody.x / TR), r: Math.floor(this.playerBody.y / TR) };
  }

  /**
   * 지금 [F]로 할 수 있는 것 전부 (178차).
   * 하나면 곧바로 실행되고, 둘 이상이면 선택 창이 뜬다 — 우선순위는 목록 순서다.
   */
  private collectInteractOptions(): InteractOption[] {
    const opts: InteractOption[] = [];
    // 184차 — 고가 상판 위에서는 밑의 건물·사람과 상호작용하지 않는다
    if (this.overpass?.onDeck) return opts;
    // ① 퀘스트 하역 (지정 위치에서 얼음 상자 내려놓기)
    if (this.nearIceDrop) {
      opts.push({ label: '얼음 상자 내려놓기', note: '경매장 하역 표시', run: () => { this.tryPlaceQuestIceCrate(); }, action: 'quest' });
    }
    // 388차 — 운반 일감 · 이야기 운반의 자리
    const drop = this.deliveryDrops?.near;
    if (drop && !this.nearIceDrop) {
      opts.push({ label: '얼음 상자 내려놓기', note: drop.spot.labelKo, run: () => { this.deliveryDrops?.drop(); }, action: 'quest' });
    }
    // ② 인물과 대화
    if (this.nearNpc) {
      const id = this.nearNpc.npcId;
      const npc = getStoryNpc(id);
      const q = StoryStore.questsForNpc(id, this.region);
      const note = q.completable.length ? '의뢰 완료' : q.offer.length ? '새 의뢰' : q.active.length ? '진행 중' : undefined;
      // 187차 — 받침 없는 이름은 「와」(구: 「도현수과 대화하기」). EN 규칙은 과/와 둘 다 받는다.
      const nm = npc?.nameKo ?? id;
      const last = nm.charCodeAt(nm.length - 1);
      const gwa = last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 === 0 ? '와' : '과';
      const home = this.storyNpcs.find((x) => x.def.npcId === id && x.atHome);
      if (home?.door) {
        // 293차 — 같은 문을 쓰는 식구(부순덕 · 강해솔 · 탁씨 공방)는 저마다 한 줄 — 「누구 집 — 누구 부르기」. 구: 가장 가까운 한 사람만 잡혀
        //  「해녀의 딸」 안내를 따라온 문이 「오세린의 집 — 문 두드리기」로만 읽혔다(사용자 캡처 — 강해솔의 집 문이 오세린의 집 문과 같은 칸).
        const d = home.door;
        const mates = this.storyNpcs.filter((x) => x.atHome && x.door && x.door.c === d.c && x.door.r === d.r);
        for (const m of mates) {
          const mid = m.def.npcId;
          const mq = mid === id ? q : StoryStore.questsForNpc(mid, this.region);
          const mnote = mq.completable.length ? '의뢰 완료' : mq.offer.length ? '새 의뢰' : mq.active.length ? '진행 중' : undefined;
          const mname = getStoryNpc(mid)?.nameKo ?? mid;
          const label = m.def.home?.labelKo ?? mname;
          // 216차 — 들일 수 있는 집이고 잘 시간이 아니면 「들어가기」(똑똑 → 안으로). 아니면 문 앞에서(214차)
          const canEnter = m.homeReason !== 'sleep' && !!homeLayoutOf(mid);
          const many = mates.length > 1;
          const knockLabel = doorStyleOf(label).bell ? '벨 누르기' : '문 두드리기';   // 294차 — 벨이 달린 집은 「벨 누르기」
          if (canEnter) opts.push({ label: many ? `${label} — 들어가기 (${mname})` : `${label} — 들어가기`, note: mnote, run: () => this.visitHome(mid), action: 'npc' });
          else opts.push({ label: many ? `${label} — ${mname} 부르기` : `${label} — ${knockLabel}`, note: mnote, run: () => this.knockDoor(mid), action: 'npc' });
        }
      }
      else opts.push({ label: `${nm}${gwa} 대화하기`, note, run: () => this.openDialogue(id), action: 'npc' });
    }
    // 368차 — 산책 — 똥 치우기 · 풀어 주기 / 부르기 · 공 던지기
    if (this.walkDog) {
      const wd = this.walkDog;
      const pi = wd.poopNear(this.playerBody.x, this.playerBody.y);
      if (pi >= 0) opts.push({ label: '똥 치우기', run: () => this.pickWalkPoop(pi), action: 'stray' });
      if (Math.hypot(wd.x - this.playerBody.x, wd.y - this.playerBody.y) < TR * 1.8) {
        const dog = HomeStore.walkingDog();
        if (wd.offLeash) {
          opts.push({ label: '부르기', run: () => this.floatingHint(wd.call()), action: 'stray' });
          if (InventoryStore.items.some((i) => i.petTool === 'ball' && i.qty > 0) && !wd.busyBall) opts.push({ label: '공 던지기', run: () => { if (!wd.throwBall()) this.floatingHint('지금은 쉬고 싶어 한다'); }, action: 'stray' });
        } else if (dog && canUnleash(dog, this.terrainAt(Math.floor(this.playerBody.x / TR), Math.floor((this.playerBody.y - 1) / TR))).ok) {
          opts.push({ label: '목줄 풀어 주기', run: () => this.floatingHint(wd.toggleLeash()), action: 'stray' });
        }
      }
    }
    // 366차 — 방파제에 묶인 강아지
    if (this.rescuePup && this.rescuePup.near(this.playerBody.x, this.playerBody.y, TR)) {
      opts.push({ label: '목줄 풀어 주기', run: () => this.freeRescuePup(), action: 'stray' });
    }
    // 365차 — 우편함 옆 길고양이에게 밥 내려놓기
    if (this.stray && this.stray.canPlaceFood(this.playerBody.x, this.playerBody.y) && !this.stray.eating) {
      opts.push({ label: '고양이 밥 내려놓기', run: () => this.feedStray(), action: 'stray' });
    }
    // ③ 오브젝트(문·버스·설치물) — 247차 텃밭 칸을 겨누고 있으면 그 칸의 일(손에 든 것 · 할 일 · 텃밭 창)이 대신한다
    const farmOpts = this.farmField?.options() ?? [];
    opts.push(...farmOpts);
    // 402 — 칸을 밟고 있으면 칸 일만(옆 나무 베기 · 들꽃 꺾기 · 우편함 같은 것이 목록에 섞이지 않게 · 바닥 물건 줍기는 남긴다)
    const onCell = farmOpts.length > 0;
    if (this.nearObject && !onCell) {
      const o = this.nearObject;
      opts.push({ label: this.objInteractLabel(o).replace(/^\[F\]\s*/, '').split(' · ')[0], run: () => this.interactWithObject(o, false), action: `obj:${o.interact ?? 'other'}` });
    }
    // ④ 건물 거래
    if (this.nearBuilding && !onCell) {
      const { kind, branch, stall } = this.nearBuilding;
      // 215차 — 문 앞 [F]는 안으로 들어간다(거래는 안의 계산대에서)
      // 217차 — 좌판은 안이 없다 — 상인에게 바로 「물건 보기」
      if (stall) opts.push({ label: `${branch.name || BUILDING_LABEL[kind]} — 물건 보기`, run: () => this.enterBuilding(kind, branch, true), action: `shop:${kind}` });
      else opts.push({ label: `${branch.name || BUILDING_LABEL[kind]} — 들어가기`, run: () => this.enterBuilding(kind, branch), action: `shop:${kind}` });
    }
    // ⑤ 밀려온 불가사리 (자격·크기 제한 없음)
    const washed = onCell ? null : this.nuisance?.gatherableNear(this.playerBody.x, this.playerBody.y, TR * 1.4);
    if (washed) {
      opts.push({
        label: `${washed.nameKo} 줍기`,
        run: () => { this.nuisance?.gatherNear(this.playerBody.x, this.playerBody.y, TR * 1.4); },
      });
    }
    // ⑥ 바닥의 물건 — 여러 개면 우측으로 한 겹 더 펼친다 (사용자 지시)
    const tile = this.playerTile();
    const ground = GroundItemStore.at(this.region, tile.c, tile.r, 1, this.groundMapKey);
    if (ground.length) {
      const allPlaced = ground.every((g) => g.placed);
      const label = allPlaced ? '놓아둔 물건 회수하기' : '아이템 줍기';
      if (ground.length === 1) {
        const g = ground[0];
        opts.push({
          label, note: `${g.tpl.name}${g.qty > 1 ? ` ×${g.qty}` : ''}`, icon: g.tpl,
          run: () => this.takeGroundItem(g.uid),
        });
      } else {
        opts.push({
          label, note: `${ground.length}가지`,
          sub: () => GroundItemStore.at(this.region, tile.c, tile.r, 1, this.groundMapKey).map((g) => ({
            label: `${g.tpl.name}${g.qty > 1 ? ` ×${g.qty}` : ''}`,
            note: g.placed ? '내가 놓아둔 물건' : undefined,
            icon: g.tpl,
            run: () => this.takeGroundItem(g.uid),
          })),
        });
      }
    }
    // 356차 — 들꽃: 핀 포기 한 송이 꺾기(동백은 떨어진 꽃 줍기) — 홀드 없이 한 번
    const flowerName = onCell ? undefined : this.flora?.nearName;
    if (flowerName && this.flora) {
      const verb = this.flora.nearVerb;
      opts.push({ label: `${flowerName} ${verb}`, run: () => { this.flora?.pick(); } });
    }
    // ⑦ 채집 스팟 — **홀드 동작**이라 선택 창에서 고르면 다음 [F]로 넘긴다
    if (!onCell && this.shoreStones?.hasNear) opts.push({ label: '돌 줍기', run: () => this.shoreStones?.pick(), action: 'pickup' });
    const forageName = onCell ? undefined : this.forage?.nearSpotNameKo;
    if (forageName) {
      opts.push({
        label: `${forageName} 채집하기`, note: '[F]를 길게 누른다',
        hint: this.forage?.nearHintKo ?? undefined,
        run: () => {
          if (this.forage?.onInteractKey()) return;   // 키를 누른 채 골랐다면 바로 시작된다
          this.interactPrefer = { kind: 'forage', until: this.time.now + 6000 };
          this.floatingHint('[F]를 길게 눌러 채집합니다');
        },
      });
    }
    // PIXEL_GRID 5(5) — 방파제 입구 위험 표지판(수영 금지 · 테트라포드 위험)
    const bws = this.chunks?.bwSignSpots().find((p) => Math.abs(p.x - this.playerBody.x) < TR * 0.9 && Math.abs(p.y - this.playerBody.y) < TR * 0.9);
    if (bws) opts.push({ label: '표지판 읽기', note: '방파제 안전 안내', hint: '[F] 표지판 읽기', run: () => this.openPopup((close) => new BreakwaterSignPanel(this, close)) });
    // 229차 — 어촌계 표지판: 읽어야 그 바다의 규칙을 안다(지도에는 어장을 그리지 않는다)
    const signFarm = this.forage?.nearSignFarm;
    if (signFarm) {
      opts.push({
        label: '표지판 읽기', note: signFarm.name, hint: '[F] 표지판 읽기',
        run: () => this.forage?.openSign(signFarm),
      });
    }
    // ⑧ 거치대 · 화구 · 통발
    if (this.rodHolder?.hasNearHolder) {
      opts.push({ label: '거치해 둔 낚싯대 잡기', hint: this.rodHolder.nearHintKo ?? undefined, run: () => { this.rodHolder?.onInteractKey(); } });
    }
    if (this.stoveField?.hasNearStove) {
      opts.push({ label: '화구에서 요리하기', hint: this.stoveField.nearHintKo ?? undefined, run: () => { this.stoveField?.onInteractKey(false); } });
    }
    if (this.liveNet?.hasNear) opts.push({ label: '살림망 보기', hint: '[F] 살림망 보기', run: () => this.liveNet?.interact() });   // 410
    if (this.trapField?.hasNearTrap) {
      opts.push({ label: '통발 수거하기', hint: this.trapField.nearHintKo ?? undefined, run: () => { this.trapField?.onInteractKey(); } });
    }
    // 219차 — 가이드 단계가 허용하지 않는 행동은 빼 둔다(머리 위 [F] 안내도 뜨지 않는다).
    //   빠진 것만 남았는데 [F]를 누르면 말풍선이 흔들려 지금 할 일을 다시 짚는다(`interactGuideBlocked`).
    const allowed = opts.filter((o) => GuideTour.allows(o.action ?? 'other'));
    this.interactGuideBlocked = opts.length > 0 && allowed.length === 0;
    return allowed;
  }

  /** 219차 — 닿는 상호작용이 있지만 가이드 단계가 전부 막았다 */
  private interactGuideBlocked = false;

  /** 겹침 선택 창 — 캐릭터 아래가 기본 위치, 드래그로 옮길 수 있다 */
  private openInteractChoice(opts: InteractOption[], title = '상호작용'): void {
    this.closeInteractChoice();
    const cam = this.cameras.main;
    const sx = (this.playerBody.x - cam.worldView.x) * cam.zoom;
    const sy = (this.playerBody.y - cam.worldView.y) * cam.zoom;
    const pos = InteractChoicePanel.placeNear(sx, sy, opts.length);
    this.interactPanel = this.openPopup(
      (close) => new InteractChoicePanel(this, pos.x, pos.y, opts, close, title),
      () => { this.interactPanel = undefined; },
    );
    // 위에 다른 창이 겹치면 ↑↓/←→/Enter를 넘기지 않는다 (단축키로 겹칠 길은 막았지만 안전망 —
    //  클릭 포커스로 다른 패널이 위로 올라온 경우도 같이 걸린다)
    this.interactPanel.keyGate = () => {
      const p = this.interactPanel;
      return !!p && !this.popupStack.some((e) => e.panel !== p && e.panel.depth >= p.depth);
    };
  }

  private closeInteractChoice(): void {
    const panel = this.interactPanel;
    if (!panel) return;
    this.interactPanel = undefined;
    this.popupStack.find((e) => e.panel === panel)?.close();
  }

  /** 바닥의 물건을 집어 인벤토리로 (가득 차면 그대로 남는다) */
  private takeGroundItem(uid: string): void {
    const g = GroundItemStore.all.find((x) => x.uid === uid);
    if (!g) return;
    // 신선도 시계는 집는 순간부터 다시 흐른다 (놓여 있던 동안은 정지 — 쿨러와 같은 규칙)
    // 324차 — 내가 내려놓은 것은 바닥에서도 시간이 흐른다(바닥이 냉장고가 되지 않게 — 놓을 때의 시계를 그대로 잇는다)
    const keepClock = !!g.placed && g.tpl.conditionSinceMs !== undefined;
    const tpl = { ...g.tpl, conditionSinceMs: g.tpl.condition ? (keepClock ? g.tpl.conditionSinceMs : Date.now()) : undefined };
    if (!InventoryStore.addItem(tpl, g.qty)) {
      this.floatingHint('인벤토리 공간이 부족합니다');
      return;
    }
    GroundItemStore.take(uid);
    GameState.markDirty();
    GameState.refreshCarryWeight();
    this.renderGroundItems();
    this.events.emit('inventory-changed');
    this.hud?.pushLog(`[획득] ${g.tpl.name}${g.qty > 1 ? ` ×${g.qty}` : ''}을(를) 집었습니다.`);
  }

  /** 234차 — 맡은 물건 되살리기(`QuestItemGuard`) + 모으기 진행 맞추기. 고친 것은 로그로 남기고 바닥 그림을 다시 그린다 */
  private repairQuestItemsNow(): void {
    const lines = repairQuestItems();
    StoryStore.syncHeldQuestItems();
    if (!lines.length) return;
    for (const l of lines) this.hud?.pushLog(l);
    this.renderGroundItems();
    this.hud?.refreshQuickslots();
  }

  /**
   * 인벤토리 '내려놓기' → 캐릭터가 서 있는 자리에 놓는다 (178차 사용자 지시).
   * 지정 하역 위치에 서 있고 그 물건이 얼음 상자면 곧바로 하역으로 넘긴다.
   */
  private placeItemFromInventory(item: InvItem): { ok: boolean; message: string } {
    if (item.id === 'quest_ice_crate') {
      // 234차 — 인벤토리 창이 열려 있어도(`uiBlocked`) 하역은 된다 — 구: 창이 열린 채로는 「내려놓았습니다」만 뜨고
      //  실제로는 아무 일도 없었다(감사 낮음-1). 맡은 상자는 정해진 하역 자리 말고는 바닥에 두지 않는다.
      if (this.nearIceDrop && this.tryPlaceQuestIceCrate(true)) return { ok: true, message: '얼음 상자를 하역 위치에 내려놓았습니다.' };
      if (iceCrateNeeded()) return { ok: false, message: '맡은 얼음 상자는 경매장 옆 하역 표시 위에 내려놓아야 한다.' };
      // 388차 — 운반 일감 · 이야기 운반: 정한 자리에 서 있으면 그 자리에 내려놓는다
      if (this.deliveryDrops?.near && this.deliveryDrops.drop()) return { ok: true, message: '얼음 상자를 내려놓았습니다.' };
      if (StoryStore.deliveryHolds(item.id)) return { ok: false, message: '맡은 얼음 상자는 정한 자리에 내려놓아야 한다.' };
    }
    const { c, r } = this.playerTile();
    if (this.blocked[r]?.[c]) return { ok: false, message: '여기에는 내려놓을 수 없습니다.' };
    if (GroundItemStore.countAt(this.region, c, r, this.groundMapKey) >= 8) {
      return { ok: false, message: '이 자리에 물건이 너무 많습니다 — 한 칸 옮겨서 놓으세요.' };
    }
    // 324차 — 심부름 물건 · 이야기가 준 장비는 한 개씩(옛 규칙), 그 밖의 물건은 묶음째 내려놓는다(짐 덜기)
    const n = item.subCategory === '심부름' || item.bound ? 1 : Math.max(1, item.qty);
    const snapshot = { ...item };
    if (!InventoryStore.removeQty(item.id, n)) return { ok: false, message: '아이템이 없습니다.' };
    GroundItemStore.drop(this.region, c, r, snapshot, n, true, this.groundMapKey);
    playSfx('item_drop');
    GameState.markDirty();
    GameState.refreshCarryWeight();
    this.renderGroundItems();
    this.events.emit('inventory-changed');
    this.hud?.pushLog(`[내려놓기] ${item.name}을(를) 바닥에 놓았습니다. [F]로 다시 회수할 수 있습니다.`);
    return { ok: true, message: `${item.name}을(를) 발밑에 내려놓았습니다 — [F]로 회수` };
  }

  /** 바닥 아이템 스프라이트 재구성 (지역 진입·놓기·집기 때) */
  private renderGroundItems(): void {
    this.groundSprites.forEach((objs) => objs.forEach((o) => o.destroy()));
    this.groundSprites.clear();
    for (const g of GroundItemStore.inRegion(this.region, this.groundMapKey)) this.renderGroundItem(g);
  }

  private renderGroundItem(g: GroundItem): void {
    const cx = g.tx * TR + TR / 2, cy = g.ty * TR + TR / 2;
    const shadow = this.add.ellipse(cx, cy + 7, 18, 7, 0x000000, 0.34).setDepth(13 + cy * Y_SORT.k);
    const icon = createItemIcon(this, cx, cy, g.tpl, 22);
    icon.setDepth(14 + cy * Y_SORT.k);
    const objs: Phaser.GameObjects.GameObject[] = [shadow, icon];
    // 내가 놓아둔 물건은 금색 점으로 표시한다(잊고 지나치지 않게)
    if (g.placed) {
      const dot = this.add.graphics().setDepth(14 + cy * Y_SORT.k + 0.0002);
      dot.fillStyle(0xffd257, 0.95); dot.fillCircle(cx + 9, cy - 9, 2.5);
      objs.push(dot);
    }
    this.groundSprites.set(g.uid, objs);
  }

  /**
   * M1-02의 하역은 인벤토리 아이템을 실제 필드 지정 위치에 내려놓는 행동이다.
   * @param fromUi 인벤토리 창의 「내려놓기」에서 불렀다(창이 열려 있어 `uiBlocked`여도 진행한다 — 234차)
   */
  private tryPlaceQuestIceCrate(fromUi = false): boolean {
    if (!this.nearIceDrop || (!fromUi && this.uiBlocked)) return false;
    if (!InventoryStore.find('quest_ice_crate')) {
      this.floatingHint('정옥선의 심부름용 얼음 상자가 없습니다');
      return true;
    }
    InventoryStore.removeQty('quest_ice_crate', 1);
    StoryStore.event({ kind: 'custom', key: 'ice:auction-drop' });
    StoryStore.emitActionSource('delivery', 'ice:auction-drop');
    this.nearIceDrop = false;
    this.iceDropMarker?.setVisible(false);
    this.npcHintText?.setVisible(false);
    // 안내 문구는 목표 데이터(`afterKo`)가 갖는다 — 여기서 문장을 다시 적지 않는다.
    const done = getStoryQuest('M1-02');
    const after = done?.objectives.find((o) => o.placeKey === 'ice:auction-drop')?.afterKo;
    this.hud?.pushLog(`[할 일] ${done?.titleKo ?? '얼음 나르기'} (완료!)${after ? ` — ${after}` : ''}`);
    this.floatingHint('얼음 상자를 내려놓았습니다 — 정옥선에게 돌아가세요');
    this.startIceDropCinematic();
    return true;
  }

  /** M1-02 — 하역 직후, 실제 경매장 근처 배우가 물건을 확인하는 짧은 연출. */
  private startIceDropCinematic(): void {
    this.playCinematic(CINE_M1_ICE_DROP, { player: 'player', coop: 'coop' });
  }

  /**
   * 214차 — 맡겨 둔 물건 목록. `canRetrieve` = 위판장 창구에서 열었다(찾아오기 가능).
   * 찾아오면 가방이 바뀌므로 열린 상점 창을 다시 그린다.
   */
  openConsignList(canRetrieve: boolean): void {
    this.openPopup((close) => new ConsignListPanel(this, {
      onClose: close, canRetrieve,
      onBlocked: (why) => this.hud?.pushLog(`[위판] ${why}`),
      onRetrieved: (n) => {
        this.hud?.pushLog(`[위판] 맡겨 둔 물건 ${n}개를 찾아왔다`);
        this.shopPanel?.refresh();
        this.events.emit('inventory-changed');
      },
    }));
  }

  private openDialogue(npcId: string, atDoor?: NpcHomeReason | 'inside', closing = false, onClosed?: () => void): void {
    // 147차 — M1-11 「총회」는 대화 이전에 표결 장면이 먼저다.
    //  계장(coop)과 마주 선 순간, 레벨 목표를 채웠고 아직 총회에 서지 않았다면
    //  총회장이 열리고 그 결과(찬성률 → 항구 신뢰)를 들고 대화로 넘어간다.
    if (npcId === 'coop' && StoryStore.meetingReady()) {
      this.openPopup((close) => new GeneralMeetingPanel(this, {
        onClose: close,
        onDone: (repGain) => {
          if (repGain > 0) StoryStore.addHarborRep(GameState.currentRegionId, repGain);
          this.hud?.pushLog(`[총회] 정계원 승격 가결${repGain > 0 ? ` — 항구 신뢰 +${repGain}` : ''}`);
          // 167차 — 표결 장면이 곧 「총회에 선다」 목표다(대화창을 여는 것이 아니라).
          const mq = STORY_QUESTS.find((q) => StoryStore.isActive(q.id) && q.objectives.some((o) => o.kind === 'talk' && o.npcId === 'coop' && o.labelKo.includes('총회')));
          if (mq) {
            const idx = mq.objectives.findIndex((o) => o.kind === 'talk' && o.npcId === 'coop' && o.labelKo.includes('총회'));
            StoryStore.event({ kind: 'scene', questId: mq.id, objectiveIndex: idx });
          }
          // 표결이 끝나면 계장이 이름을 부른다 — 이어서 대화창
          this.openPopup((c2) => new DialoguePanel(this, npcId, c2, this.region, undefined, this.onDialogueScene, undefined, this.dialogueStage));
        },
      }));
      return;
    }
    // 217차 — 「물건을 볼 수 있을까요?」(R3 — 거래하는 사람만): 인물의 `shopId`가 거래 종류면 그 자리에서 거래창
    const onTrade = (shopId: string): void => {
      if (shopId in BUILDING_LABEL) this.openShop(shopId as BuildingKind, { key: `${this.region}:npc:${npcId}`, name: getStoryNpc(npcId)?.nameKo ?? '' });
    };
    playSfx('talk');
    this.openPopup((close) => {
      const p = new DialoguePanel(this, npcId, close, this.region, onTrade, this.onDialogueScene, atDoor, this.dialogueStage);
      if (closing) p.beginClosing();   // 385 — 장면이 끝난 자리에서 곧장 끝내는 대본
      return p;
    }, onClosed);
  }

  /** 대화창 → 장면 요청. 창이 닫히고 dim이 걷힌 다음 프레임에 컷씬을 튼다 */
  private readonly onDialogueScene = (req: DialogueSceneRequest): void => {
    this.time.delayedCall(90, () => this.runSceneRequest(req));
  };

  private objInteractLabel(o: MapObject): string {
    // ⚠ 129차 수정: 구 코드는 플레이어 설치물이면 **무조건 '[F] 회수'** 를 반환해
    //   기능이 있는 설치물(고급 제작대·수조)을 영영 열 수 없었다. 기능이 있으면
    //   [F] = 기능 · [Shift+F] = 회수로 나눈다.
    if (o.placedByPlayer && o.removable && !this.hasFunction(o)) return '[F] 회수';
    switch (o.interact) {
      case 'door': return GameState.visitingHometown ? '[F] 집 안 구경하기' : '[F] 집으로 들어가기';   // 307차 — 남의 집은 보기만
      case 'bus': return '[F] 출조 버스 (전국 지도)';
      case 'well': return '[F] 우물물 마시기';
      case 'mailbox': return '[F] 우편함 열기';   // 296차
      case 'aquarium': return o.placedByPlayer ? '[F] 수조 열기 · [Shift+F] 회수' : '[F] 수조 열기';
      case 'chop': return '[F] 벌목';
      case 'mine': return '[F] 채굴';
      case 'gather': return '[F] 채집';
      case 'board': return '[F] 보트';
      case 'clinic': return '[F] 보건소 들어가기';
      case 'craft': return o.placedByPlayer ? '[F] 작업대 · [Shift+F] 회수' : '[F] 작업대';
      case 'till': return o.placedByPlayer ? '[F] 텃밭 · [Shift+F] 회수' : '[F] 텃밭';
      default: return '[F]';
    }
  }

  private interactWithObject(o: MapObject, recover = false): void {
    // 플레이어 설치물 회수 (설치의 역방향 — 아이템 반환 + 충돌 재베이크).
    // 기능이 있는 설치물은 **Shift+F 로만** 회수한다(그냥 [F]는 기능을 연다).
    if (o.placedByPlayer && o.removable && (recover || !this.hasFunction(o))) {
      // 235차 — 텃밭은 심은 것을 다 거둔 뒤에 걷는다(설비는 가방으로 돌려준다)
      if (o.type === 'farmPlot') {
        const r = FarmStore.removePlot(o.instanceId);
        if (!r.ok) { this.floatingHint(r.message ?? '아직 걷을 수 없다'); return; }
      }
      // 412 — 보관 수조는 비었을 때만 걷는다
      if (o.type === 'aquarium_live' && !GameState.visitingHometown && !LiveTankStore.remove(o.instanceId)) { playSfx('deny'); this.floatingHint('안에 든 고기부터 꺼낸다'); return; }
      this.recoverPlacedObject(o); return;
    }
    switch (o.interact) {
      case 'door': this.enterHomeInterior(); break;
      case 'bus':
        // 188차 — 프롤로그: 지도를 펴 보기 전에는 아직 떠날 때가 아니다(집에서 챙길 것이 남았다)
        if (prologueRunning() && !prologueStepDone('map')) { this.floatingHint('아직 챙길 것이 남았다.'); break; }
        this.exitToWorldMap();
        break;
      case 'well': this.drinkFromWell(); break;
      case 'mailbox': this.openMailbox(); break;   // 296차
      case 'aquarium':
        if (o.type !== 'aquarium_live') this.floatingHint('수조는 아직 쓸 수 없습니다.');
        else if (GameState.visitingHometown) this.floatingHint('남의 집 수조다');
        else this.openPopup((close) => new LiveTankPanel(this, o.instanceId, close));   // 412
        break;
      case 'chop': this.floatingHint('벌목은 추후 — 도끼가 필요합니다'); break;
      case 'mine': this.floatingHint('채굴은 추후 — 곡괭이가 필요합니다'); break;
      case 'gather': this.floatingHint('갯바위 채집은 추후 개방됩니다'); break;
      case 'board': this.floatingHint('개인 보트 출조는 추후 개방됩니다'); break;
      case 'clinic': this.enterInterior(null, undefined, '보건소'); break;   // 215차 — 안에 들어가 접수대에서 진료
      case 'craft': this.openAdvancedCraft(); break;
      case 'till': this.openFarm(o); break;   // 235차
      default: break;
    }
  }

  /** 188차 — 우물 [F]: 수분 +25 (프롤로그 「우물물을 한 모금 마신다」) */
  private drinkFromWell(): void {
    GameState.applyIntake(0, 25);
    GameState.markDirty();
    this.floatingHint('시원하다. 목이 트인다.');
    markPrologue('well');
  }

  /**
   * 222차 — 제작 큐를 벽시계로 진행한다. 맨손 제작은 캐스팅 중엔 멈춘다(1인칭 낚시 · 손질은 이 씬이 멈춰 있어
   * 틱 자체가 없고, 돌아와서 첫 틱의 큰 dt는 스토어가 버린다). 끝난 건이 있으면 결과 창을 띄운다.
   */
  private pumpCrafting(): void {
    const done = CraftingStore.tick(Date.now(), !this.castBusy);
    if (done.length) {
      this.events.emit('inventory-changed');
      for (const r of done) {
        if (r.reason !== 'cancel') this.hud?.pushLog(`[제작] ${r.name} — 성공 ${r.ok} · 실패 ${r.fail}`);
      }
    }
    if (this.craftResult?.active || !CraftingStore.hasReports()) return;
    if (this.isTransitioning || this.cinematicActive) return;
    const reports = CraftingStore.takeReports();
    this.craftResult = this.openPopup((close) => new CraftResultDialog(this, reports, close),
      () => { this.craftResult = undefined; });
  }

  /** 작업대 [F] — 도면 목록은 U 창 '제작' 탭과 같은 보드를 station만 바꿔 쓴다 */
  private openAdvancedCraft(): void {
    this.openPopup((close) => new AdvancedCraftPanel(this, GAME_WIDTH / 2 - 450, 92, {
      onClose: close,
      onCrafted: () => this.events.emit('inventory-changed'),
    }));
  }

  /**
   * 보건소 진료 (129차 P7) — 구급품으로 못 고치는 `cure: 'hospital'` 계열(독감·이상고열 등)을
   * 진료비를 내고 치료하고, 체력을 전량 회복한다. 감기·탈진처럼 휴식(`rest`)으로 낫는 것도
   * 같이 봐준다 — 실제 의원의 동작이고, "병원까지 갔는데 하나만 고쳐준다"가 더 이상하다.
   * ⚠ 수면(침대)과 달리 **저장하지 않는다**(126차 규칙 — 침대 저장 정책 불침범).
   */
  /** 284차 — 방앗간 압착기 [F]: 깨 맡기기 · 찾기 · 무르기(`ui/MillPanel`) */
  private openMill(branch?: MarketBranch): void {
    if (this.millPanel) return;
    this.dismountBike();
    const name = branch?.name ?? SHOP_CATALOG.mill.name;
    this.millPanel = this.openPopup(
      (close) => new MillPanel(this, 40, 60, name, {
        onClose: close,
        onChanged: () => { this.events.emit('inventory-changed'); },
        log: (line) => this.hud?.pushLog(line),
      }),
      () => { this.millPanel = null; },
    );
  }

  /** 295차 — 지역 가공대 창(덕장 · 장아찌 공방 · 순대집) — 이 지역 가공만 보인다 */
  private openProcessor(branch?: MarketBranch): void {
    if (this.processPanel) return;
    this.dismountBike();
    const name = branch?.name ?? SHOP_CATALOG.processor.name;
    this.processPanel = this.openPopup(
      (close) => new ProcessPanel(this, 40, 60, name, this.region, {
        onClose: close,
        onChanged: () => { this.events.emit('inventory-changed'); },
        log: (line) => this.hud?.pushLog(line),
      }),
      () => { this.processPanel = null; },
    );
  }

  private openClinic(): void {
    const fee = TUNING.craft.hospitalFee;
    const treatable = GameState.statuses.filter((a) => {
      const d = getStatusEffect(a.id);
      return d?.cure === 'hospital' || d?.cure === 'rest';
    });
    const v = GameState.vitals;
    const hurt = v.hp < v.maxHp;
    if (treatable.length === 0 && !hurt) {
      this.floatingHint('지금은 진료가 필요하지 않습니다');
      return;
    }
    const what = treatable.length > 0
      ? `${treatable.map((a) => getStatusEffect(a.id)?.nameKo ?? a.id).join(' · ')} 치료`
      : '체력 회복';
    this.openPopup((close) => new ConfirmDialog(
      this,
      `보건소 진료 — ${what}\n진료비 ${fee.toLocaleString()}원을 지불하시겠습니까?`,
      () => {
        close();
        if (GameState.player.inventory.coins < fee) {
          this.floatingHint(`진료비가 부족합니다 (${fee.toLocaleString()}원 필요)`);
          return;
        }
        GameState.addCoins(-fee, true, 'clinic');   // 211차 — 하루 기록(구: 직접 차감 · 이벤트 없이)
        const cured = [
          ...GameState.applyRemedy('hospital', 1.5).cured,
          ...GameState.applyRemedy('rest', 1.5).cured,
        ];
        GameState.applyIntake(0, 0, v.maxHp);        // 체력 전량 회복
        GameState.markDirty();
        this.hud?.pushLog(`[보건소] 진료 완료 — ${cured.length > 0 ? `${cured.length}건 치료 · ` : ''}체력 회복 (−${fee.toLocaleString()}원)`);
        this.floatingHint('진료를 받았습니다 — 몸이 한결 가볍다');
      },
      close,
    ));
  }

  /** 집 문 → 실내 (pause + launch — 복귀는 stop + resume 규칙) */
  private enterHomeInterior(): void {
    // 307차 — 남의 집은 「집 안 구경」(집주인이 올린 집 안 모습으로 그린 읽기 전용 장면 — 손님 세이브는 닿지 않는다).
    //   주인 행동 `enterHouse`(집 안을 쓰기)는 305 규칙 그대로 막혀 있다.
    const visit = GameState.visitingHometown;
    if (visit && !GameState.visitView?.interior) {
      playSfx('deny');
      this.floatingHint('집 안 모습을 아직 받지 못했습니다. 잠시 뒤에 다시 해 보세요.');
      return;
    }
    if (!visit && this.hometownBlocked('enterHouse')) return;   // 305차 — 남의 집 안
    this.carryDoorCheck();
    playSfx('door_open');
    // keepTransitioning=false — 씬이 살아있는(paused) 전환이라 액션 직전 플래그 해제
    this.fadeOutThen(() => {
      MultiplayerClient.setActivity('indoor');   // 145차
      this.scene.pause('RegionFieldScene');
      // 197차 — 데이터를 꼭 넘긴다: 빈 launch는 새 게임 때의 `{ wake: true }`를 다시 쓴다(Phaser 동작)
      this.scene.launch('HomeInteriorScene', { wake: false, visit });
    }, 250, false);
  }

  // ── 칸 단위 자유 배치 (설치 모드 — 인벤토리 '설치하기'로 진입) ──

  private startPlacement(item: InvItem): void {
    if (this.region !== 'hometown') { this.floatingHint('설치는 홈타운에서만 가능합니다'); return; }
    if (this.hometownBlocked('yard')) return;   // 305차 — 남의 집 마당
    const def = item.placeKey ? PLACEMENT_DEFS[item.placeKey] : undefined;
    if (!def) return;
    if (!def.rule.scope.includes('exterior')) {
      this.floatingHint(`${def.label}은(는) 집 안에서만 놓을 수 있습니다.`);
      return;
    }
    // 236차 — 텃밭은 마당 두 구획까지, 그 너머는 농지 이용권으로 빌린다
    const farmWhy = def.key === 'farm_plot' ? this.farmPlotBlock() : null;
    if (farmWhy) { this.floatingHint(farmWhy); return; }
    if (this.tankFull(def.key)) { playSfx('deny'); this.floatingHint(`활어 수조는 ${TUNING.liveTank.maxPerHouse}대까지 놓을 수 있다`); return; }
    this.placing = { def, itemId: item.id };
    if (!this.placeG) this.placeG = this.add.graphics().setDepth(48);
    this.hud?.pushLog(`[설치] ${def.label} — 클릭 = 설치 · 우클릭/ESC = 취소`);
    this.floatingHint(`${def.label} 설치 모드 (${okBadLegend()})`);
  }

  /**
   * 포인터 → 월드 좌표. ⚠ `pointer.worldX/Y`를 쓰지 않는다 — Phaser는 카메라가
   * 움직여도(그리고 일부 입력 경로에서 이동 이벤트가 와도) worldX를 갱신하지 않아
   * **스크롤된 카메라에서 스크린 좌표가 그대로 들어온다** (심리스 대형 맵에서 실측 —
   * 소형 맵은 스크롤 ≈ 0이라 우연히 정답이어서 잠복해 있던 버그). 항상 getWorldPoint로 변환.
   */
  private pointerWorld(p: Phaser.Input.Pointer): { x: number; y: number } {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    return { x: wp.x, y: wp.y };
  }

  /** 설치 그리드 프리뷰 — footprint 칸별 초록/빨강 */
  private updatePlacementPreview(): void {
    if (!this.placing || !this.placeG) return;
    const pw = this.pointerWorld(this.input.activePointer);
    const tx = Math.floor(pw.x / TR), ty = Math.floor(pw.y / TR);
    const rule = this.placing.def.rule;
    const check = canPlaceAt(tx, ty, rule, this.placementWorld());
    // 402 — 텃밭은 나무 갓 아래 칸에 놓지 않는다(빨강 칸 · 그늘)
    if (this.placing.def.key === 'farm_plot') {
      for (const cell of check.cells) if (cell.ok && this.crownBlocksTile(cell.c, cell.r)) { cell.ok = false; check.ok = false; }
    }
    for (const cell of check.cells) if (cell.ok && this.roofHidesTile(cell.c, cell.r)) { cell.ok = false; check.ok = false; }
    const g = this.placeG;
    g.clear();
    // 주변 타일 그리드 (가독)
    g.lineStyle(1, 0xffffff, 0.12);
    for (let r = Math.max(0, ty - 4); r <= Math.min(this.rows, ty + rule.footprint.h + 4); r++) {
      g.lineBetween(Math.max(0, tx - 4) * TR, r * TR, Math.min(this.cols, tx + rule.footprint.w + 4) * TR, r * TR);
    }
    for (let c = Math.max(0, tx - 4); c <= Math.min(this.cols, tx + rule.footprint.w + 4); c++) {
      g.lineBetween(c * TR, Math.max(0, ty - 4) * TR, c * TR, Math.min(this.rows, ty + rule.footprint.h + 4) * TR);
    }
    // footprint 칸별 판정 색(251차 — 색 구분 보정 · 막힌 칸 X)
    for (const cell of check.cells) {
      g.fillStyle(cv(cell.ok ? 0x4af2a1 : 0xff5a4a), 0.38);
      g.fillRect(cell.c * TR + 1, cell.r * TR + 1, TR - 2, TR - 2);
      if (!cell.ok) drawBlockedX(g, cell.c * TR + 1, cell.r * TR + 1, TR - 2, TR - 2, 0xffffff, 0.9, 7);
    }
    g.lineStyle(2, cv(check.ok ? 0x4af2a1 : 0xff5a4a), 0.9);
    g.strokeRect(tx * TR, ty * TR, rule.footprint.w * TR, rule.footprint.h * TR);
  }

  /** canPlaceAt이 소비하는 월드 뷰 (지형 + 유효 오브젝트) */
  private placementWorld(): Parameters<typeof canPlaceAt>[3] {
    return {
      cols: this.cols,
      rows: this.rows,
      terrainAt: (c: number, r: number) => this.terrainAt(c, r) ?? null,
      objects: this.homeObjects,
      scope: 'exterior',
    };
  }

  private placeSeq = 0;
  private confirmPlacement(p: Phaser.Input.Pointer): void {
    if (!this.placing) return;
    const def = this.placing.def;
    const pw = this.pointerWorld(p);
    const tx = Math.floor(pw.x / TR), ty = Math.floor(pw.y / TR);
    const check = canPlaceAt(tx, ty, def.rule, this.placementWorld());
    if (!check.ok) { playSfx('deny'); this.floatingHint('여기에는 설치할 수 없습니다'); return; }
    // 402 — 나무 갓 아래(그늘)에는 텃밭을 내지 않는다
    if (def.key === 'farm_plot' && check.cells.some((cl) => this.crownBlocksTile(cl.c, cl.r))) {
      playSfx('deny'); this.floatingHint('나무 그늘이 진 자리다'); return;
    }
    if (check.cells.some((cl) => this.roofHidesTile(cl.c, cl.r))) { playSfx('deny'); this.floatingHint('지붕에 가려 보이지 않는 자리다'); return; }
    const farmWhy = def.key === 'farm_plot' ? this.farmPlotBlock() : null;
    if (farmWhy) { this.floatingHint(farmWhy); this.cancelPlacement(); return; }

    // 인벤토리 1개 소모 → placed 등록 → 충돌/렌더 재베이크
    if (!InventoryStore.removeQty(this.placing.itemId, 1)) {
      this.floatingHint('아이템이 없습니다'); this.cancelPlacement(); return;
    }
    const obj: MapObject = {
      instanceId: `pl_${Date.now().toString(36)}_${this.placeSeq++}`,
      type: def.objectType, tx, ty,
      fw: def.rule.footprint.w, fh: def.rule.footprint.h,
      collides: def.collides, interact: def.interact,
      movable: true, removable: true, placedByPlayer: true,
      ownerHomeId: GameState.homeId || undefined,   // 305차 — 마당 설치물의 주인
      itemId: this.placing.itemId,
      specId: def.objectType === 'aquarium_live' ? 'aq_live_std'
        : def.objectType === 'aquarium_display' ? 'aq_display_std' : undefined,
    };
    GameState.getWorldObjects(this.mapId).placed.push(obj);
    playSfx(def.objectType === 'aquarium_live' || def.objectType === 'aquarium_display' ? 'trap_place' : 'place');
    GameState.markDirty();
    this.computeHomeObjects();
    this.rebuildCollision();
    this.renderHomeObjects();
    this.hud?.pushLog(`[설치] ${def.label} 설치 완료 (${tx}, ${ty})`);
    if (def.key === 'farm_plot' && GameState.isRentedPlot(obj.instanceId)) {
      const rent = Math.round(TUNING.upkeep.farmRentKrw * GameState.skillMult('ledger_fees'));   // 정기 지출과 같은 값(「장부 정리」)
      this.floatingHint(`마을 농지 한 구획을 빌렸다 (한 달 사용료 ₩${rent.toLocaleString()})`);
    }
    // 같은 아이템이 남아 있으면 설치 모드 유지, 없으면 종료(텃밭은 상한에 닿아도 종료)
    const remain = InventoryStore.find(this.placing.itemId);
    if (!remain || remain.qty <= 0 || (def.key === 'farm_plot' && this.farmPlotBlock()) || this.tankFull(def.key)) this.cancelPlacement();
  }

  /** 412 — 보관 수조를 더 놓을 수 없는가 */
  private tankFull(placeKey: string): boolean { return placeKey === 'aquarium_live' && GameState.liveTankIds().length >= TUNING.liveTank.maxPerHouse; }

  /**
   * 236차 — 텃밭 구획을 더 낼 수 없는 이유(낼 수 있으면 null).
   * 마당(내 땅)은 자격 없이 `FARM_TUNING.yardPlots`구획, 그 너머는 농지 이용권으로 마을 농지를 빌린다.
   */
  /**
   * 402차 — 마당 나무 갓이 땅에 드리운 자리(세상 좌표). 갓 그림의 반폭 · 키(구운 나무 표)에서 —
   * 밑동 둘레 위쪽(화면 위)으로 갓이 덮는 사각형. 줄기 한 칸만 보던 설치 판정이 갓 밑 칸을 놓쳤다(사용자 캡처).
   */
  crownRects(): Phaser.Geom.Rectangle[] {
    const out: Phaser.Geom.Rectangle[] = [];
    for (const img of this.homeTrees) {
      if (!img.active) continue;
      const up = (img.getData('artUp') as number | undefined) ?? img.displayHeight;
      const hw = (img.getData('artHalfW') as number | undefined) ?? img.displayWidth * 0.42;
      out.push(new Phaser.Geom.Rectangle(img.x - hw, img.y - up, hw * 2, Math.max(0, up - 4)));
    }
    return out;
  }

  /** 402차 — 사각형 넓이 중 나무 갓 아래인 몫(0..1 · 겹친 갓은 큰 쪽) */
  crownShadeOf(r: Phaser.Geom.Rectangle): number {
    let best = 0;
    for (const c of this.crownRects()) {
      const x0 = Math.max(r.x, c.x), x1 = Math.min(r.right, c.right), y0 = Math.max(r.y, c.y), y1 = Math.min(r.bottom, c.bottom);
      if (x1 > x0 && y1 > y0) best = Math.max(best, ((x1 - x0) * (y1 - y0)) / Math.max(1, r.width * r.height));
    }
    return Math.min(1, best);
  }

  /** 402차 — 텃밭을 놓을 칸이 나무 갓 아래인가(칸 넓이의 30% 넘게) */
  private crownBlocksTile(c: number, r: number): boolean {
    return this.crownShadeOf(new Phaser.Geom.Rectangle(c * TR, r * TR, TR, TR)) > 0.3;
  }

  /** 414 — 칸이 건물 그림 뒤에 숨는가. 지붕은 벽 높이만큼 위로 솟아 그려져, 뒤뜰 몇 칸은 놓아도 보이지 않는다 */
  private roofHidesTile(c: number, r: number): boolean {
    const x = (c + 0.5) * TR, y = (r + 0.5) * TR;
    return this.legacyBuildingImgs.some((im) => { const b = im.getBounds(); return x > b.x && x < b.right && y > b.y && y < (im.getData('bottomY') as number); });
  }

  private farmPlotBlock(): string | null {
    const n = GameState.farmPlotIds().length;
    if (n < GameState.farmPlotCap()) {
      return n >= FARM_TUNING.yardPlots && GameState.farmRentOverdue() ? '밀린 농지 사용료부터 내야 더 빌릴 수 있다' : null;
    }
    return GameState.hasLicense('farmland_use')
      ? `빌릴 수 있는 마을 농지는 ${FARM_TUNING.rentPlotsMax}구획까지다`
      : `마당 텃밭은 ${FARM_TUNING.yardPlots}구획까지다 — 더 내려면 농지 이용권으로 마을 농지를 빌린다`;
  }

  private cancelPlacement(): void {
    this.placing = null;
    this.placeG?.clear();
  }

  /** 플레이어 설치물 회수 — placed에서 제거 + 아이템 반환 + 재베이크 */
  private recoverPlacedObject(o: MapObject): void {
    if (this.hometownBlocked('pickup')) return;   // 305차 — 남의 집 물건
    const state = GameState.getWorldObjects(this.mapId);
    state.placed = state.placed.filter((x) => x.instanceId !== o.instanceId);
    GameState.markDirty();
    if (o.itemId) InventoryStore.recoverPlaceable(o.itemId);
    playSfx('unplace');
    this.computeHomeObjects();
    this.rebuildCollision();
    this.renderHomeObjects();
    this.floatingHint('회수했습니다 (인벤토리로 반환)');
  }

  // ═══════════════════════════════════════════════════
  // 인-맵 채집(해루질) · 어장 · 통발 (121차) — 씬은 접근자만 넘긴다
  // ═══════════════════════════════════════════════════
  private initFieldSystems(): void {
    const dr = this.seamlessDef?.dataRegion;
    const farmsJson = dr && this.seamlessDef?.hasFishFarms
      ? (this.cache.json.get(`rfarms_${dr}`) as RegionFishFarms | undefined)
      : undefined;
    const farms = farmsJson?.farms ?? [];
    const chunks = this.chunks;
    const common = {
      scene: this, tr: TR, cols: this.cols, rows: this.rows, regionId: this.region,
      mapKey: dr ?? this.mapId,
      terrainAt: (c: number, r: number) => this.terrainAt(c, r),
      isIsletAt: chunks ? (c: number, r: number) => chunks.isIsletAt(c, r) : undefined,
      breakwaterClassAt: chunks ? (c: number, r: number) => chunks.breakwaterClassAt(c, r) : undefined,
      isHarborAt: chunks ? (c: number, r: number) => chunks.isHarborAt(c, r) : undefined,
      waterDistAt: chunks ? (c: number, r: number) => chunks.waterDistAt(c, r) : undefined,
      player: () => ({ x: this.playerBody.x, y: this.playerBody.y }),
      // 186차 — 고가 상판 위에서는 밑의 채집 스팟·통발·화구와 상호작용하지 않는다(힌트도 숨는다).
      //   184차는 [F] 선택 목록만 막아서, 상판 위에 선 채 밑의 「굴 — 해루질 입문」 힌트가 떴다(사용자 캡처).
      blocked: () => this.uiBlocked || this.isPaused || this.isTransitioning || this.castBusy || !!this.overpass?.onDeck,
      pushLog: (msg: string) => this.hud?.pushLog(msg),
      floatingHint: (msg: string) => this.floatingHint(msg),
    };
    // 410(5) — 줄로 묶어 담그는 것(살림망 · 매단 통발)이 함께 쓴다
    const mooring = {
      dataRegion: dr ?? '', depthAtWaterTile: (c: number, r: number) => this.depthAtWaterTile(c, r),
      tieAt: () => this.tieHere(), deckDy: (x: number, y: number) => this.pontoons?.offsetAt(x, y) ?? 0,
      boatAt: (x: number, y: number) => !!this.chunks?.mooredBoatAt(x, y) || !!this.pontoons?.boatAt(x, y),
    };
    this.forage = new ForageSystem({
      ...common,
      knockback: (dx: number, dy: number) => {
        this.knockVx = dx * 220; this.knockVy = dy * 220; this.knockUntil = this.time.now + 220;
      },
      // 224차 — 얕은 물 · 장화 · 달리기 · 손놀림 놀이 창
      wadeAt: chunks ? (c: number, r: number) => chunks.wadeAt(c, r) : undefined,
      // 380차 — 드러난 물가 띠 · 조석 예보 물높이
      tideFlatAt: chunks ? (c: number, r: number) => (chunks.tideExposedAt(c, r) ? chunks.tideKindAt(c, r) : 0) : undefined,
      tideFlatDepth: chunks ? (c: number, r: number) => chunks.tideExposure - chunks.tideBandAt(c, r) : undefined,
      tideLevel01: () => TideForecastStore.levelFor(this.seamlessDef?.dataRegion ?? '').level01,
      wading: () => this.wading,
      running: () => this.running,
      openForageGame: (c, tool, opts, onEnd) => {
        this.openPopup((close) => new ForageGamePanel(this, c, tool, opts, onEnd, close));
      },
      // 229차 — 파산 · 알 밴 암컷 놓아주기 · 어촌계 표지판
      bankrupt: (fineWon) => this.beginBankruptcy(fineWon),
      noticeRelease: (lines, portraitKey, name) => {
        this.openPopup((close) => new MonologuePanel(this, lines, close, '놓아주다', { portraitKey, name }));
      },
      openSignboard: (farm) => {
        this.openPopup((close) => new SignboardPanel(this, {
          farm, regionId: this.region, onClose: close,
          onHelp: () => { close(); this.openHelpLibrary('forage-law'); },
        }));
      },
    }, farms);
    // 356차 — 들꽃 군락(실내 · 남의 집 마당 판정은 [F] 쪽에서)
    this.flora = new FloraSystem({
      scene: this, tr: TR, cols: this.cols, rows: this.rows, regionId: this.region, mapKey: common.mapKey,
      terrainAt: common.terrainAt, player: common.player, blocked: common.blocked,
      pushLog: common.pushLog, floatingHint: common.floatingHint,
      onFound: () => this.refreshQuestMarkers(true),
    });
    this.shoreStones = new ShoreStones({ scene: this, tr: TR, cols: this.cols, rows: this.rows, mapKey: common.mapKey, terrainAt: common.terrainAt, player: common.player, floatingHint: common.floatingHint });
    this.trapField = new TrapFieldSystem({
      ...common, ...mooring,
      openHungTrap: (id) => this.openLiveWell('trap', id),
      confirm: (message: string, onYes: () => void) => {
        this.openPopup((close) => new ConfirmDialog(this, message, () => { close(); onYes(); }, close));
      },
      openDeployPanel: (onPick, gauge) => {
        this.openPopup((close) => new TrapDeployPanel(this, GAME_WIDTH / 2 - 311, 110, { onClose: close, onPick, gauge }));
      },
      bankrupt: (fineWon) => this.beginBankruptcy(fineWon),
      // 408 — 던지기 · 당기기
      pointerWorld: () => this.pointerWorld(this.input.activePointer),
      metersPerPx: () => this.metersPerPx(),
      rockShare: () => Math.min(0.7, 0.35 * getAreaSnagRiskMult(GameState.currentSpotId)),
      areaId: () => GameState.currentSpotId ?? null,
      strength: () => CHUM_BASE_STRENGTH + GameState.skillBonus('strength'),
      waveM: () => ExternalDataStore.getWaveHeightM(this.region) ?? 0.5,
      reserveLane: (cells: number[]) => this.chunks?.reserveFishingLane(cells),
      setHaulPose: (p) => { this.trapHaulPose = p; },
      openPeek: (opts, onEnd) => {
        let res: TrapPeekResult | null = null;
        const sx = (this.playerBody.x - this.cameras.main.worldView.x) * this.cameras.main.zoom;
        this.openPopup((close) => new TrapPeekPanel(this, opts, sx, (r) => { res = r; }, close), () => {
          // 창을 그냥 닫으면 남은 것은 모두 바다로(고르지 않은 것을 담지 않는다)
          onEnd(res ?? { kept: [], released: opts.catch.slice(), rebait: null });
        });
      },
    });
    // 410 — 물에 담그는 살림망
    this.liveNet = new LiveNetField({
      ...mooring, scene: this, tr: TR, regionId: this.region, mapKey: common.mapKey, terrainAt: common.terrainAt, player: common.player, floatingHint: common.floatingHint,
      waveM: () => ExternalDataStore.getWaveHeightM(this.region) ?? 0.5,
      banned: () => (isHometownRegion(this.region) ? hometownBlockReasonKo('place') : null), open: () => this.openLiveWell('net'),
    });
    // 154차 불요리 — 화구 설치물. 뭍 위(막힌 칸 제외) · 놓는 순간 남에게도 보인다(통발 채널 kind:'stove').
    CookingStore.windProvider = () => {
      const kma = ExternalDataStore.getKmaWeather(this.region);
      const marine = ExternalDataStore.getRegionMarineWeather(this.region);
      return kma?.windSpeedMs ?? marine?.windSpeedMs ?? GameState.environment.environment?.weather.windSpeedMs ?? 0;
    };
    this.stoveField = new StoveFieldSystem({
      ...common,
      occupiedAt: (c: number, r: number) => !!this.blocked[r]?.[c],
      confirm: (message: string, onYes: () => void) => {
        this.openPopup((close) => new ConfirmDialog(this, message, () => { close(); onYes(); }, close));
      },
      openDeployPanel: (onPick) => {
        this.openPopup((close) => new StoveDeployPanel(this, GAME_WIDTH / 2 - 320, 110, { onClose: close, onPick }));
      },
      openCookPanel: (stove) => {
        this.openPopup((close) => new CookingPanel(this, GAME_WIDTH / 2 - 450, 60, stove, {
          onClose: close, onChanged: () => this.events.emit('inventory-changed'),
        }));
      },
    });
    this.rodHolder = new RodHolderSystem({
      scene: this, tr: TR, regionId: this.region, mapKey: common.mapKey,
      player: common.player, blocked: common.blocked, pushLog: common.pushLog, floatingHint: common.floatingHint,
      pickUp: (rod: ParkedRodSave) => this.pickUpParkedRod(rod),
      pickUpBlocked: () => (this.fpWin ? '손에 든 낚싯대가 물에 있다' : null),
      dropAtFeet: (item, qty) => {
        const { c, r } = this.playerTile();
        GroundItemStore.drop(this.region, c, r, item, qty, true, this.groundMapKey);
        this.renderGroundItems();
      },
    });
    const holderMapKey = common.mapKey;
    this.holderRow = new RodHolderWindows(this, () => GameState.parkedRods.filter((r) => r.mapKey === holderMapKey), 'field');
    // 209차 — 1인칭 동안 필드는 멈춘다. 다른 거치대는 1인칭이 이 함수를 불러 대신 굴린다(파이팅 중 엉킴 포함)
    this.registry.set('rodHolderTick', (ms: number, tanglePerSec: number) => this.rodHolder?.simulate(ms, tanglePerSec) ?? []);
    if (import.meta.env.DEV) {
      const st = this.forage.candidateStats();
      this.hud?.pushLog(`[dev] 채집 후보 갯바위 ${st.rock_shore} · 사석/TTP ${st.armor_foot} · 웅덩이 ${st.tidepool} · 안벽 ${st.harbor_wall} · 스팟 ${this.forage.allSpots().length} · 어장 ${farms.length}`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).__FIELD = { tide: TideForecastStore, forage: this.forage, flora: this.flora, floraStore: FloraStore, shoreStones: this.shoreStones, liveNet: this.liveNet, wells: LiveWellStore, trapField: this.trapField, stoveField: this.stoveField, rodHolder: this.rodHolder, farmField: this.farmField, scene: this, cooler: CoolerStore, tuning: TUNING, getTrapById };
    }
    const ownedForage = this.forage;
    const ownedFlora = this.flora, ownedStones = this.shoreStones, ownedNet = this.liveNet;
    const ownedTrapField = this.trapField;
    const ownedStoveField = this.stoveField;
    const ownedRodHolder = this.rodHolder;
    this.events.once('shutdown', () => {
      ownedForage?.destroy();
      ownedFlora?.destroy();
      if (this.flora === ownedFlora) this.flora = undefined;
      ownedStones.destroy();
      ownedNet.destroy();
      if (this.liveNet === ownedNet) this.liveNet = undefined;
      if (this.shoreStones === ownedStones) this.shoreStones = undefined;
      ownedTrapField?.destroy();
      ownedStoveField?.destroy();
      ownedRodHolder?.destroy();
      this.holderRow?.destroy(); this.holderRow = undefined;
      if (this.rodHolder === ownedRodHolder) { this.rodHolder = undefined; this.registry.remove('rodHolderTick'); }
      if (this.forage === ownedForage) this.forage = undefined;
      if (this.trapField === ownedTrapField) this.trapField = undefined;
      if (this.stoveField === ownedStoveField) this.stoveField = undefined;
    });
  }

  /** 물 타일의 실측 수심(m) — 육지 거리(타일 × 5m)를 수심 프로필 앵커로 환산 (캐스팅 수심과 같은 규칙) */
  private depthAtWaterTile(c: number, r: number): number {
    const wd = this.chunks?.waterDistAt(c, r) ?? 1;
    const distM = Math.max(5, wd * 5);
    const profile = this.cache.json.get(`depth_${this.region}`) as RegionDepthProfile | undefined;
    if (profile && Array.isArray(profile.anchors) && profile.anchors.length > 0) {
      const anchorKey = this.seamless ? (r * TR < this.worldH * 0.5 ? 'dongmyeonghang' : 'sokchohang') : this.mapId;
      const anchor = findDepthAnchor(profile, anchorKey);
      if (anchor) return Math.max(1, Math.round(depthAtDistance(anchor, distM) * 10) / 10);
    }
    return Math.max(1, Math.round(computeZoneMaxDepth(Phaser.Math.Clamp(distM / 70, 0, 1)) * 10) / 10);
  }

  /** 판매가 — 스킬 흥정·단골 배율 (122차) */
  private sellPriceOf(item: InvItem): number {
    // 203차 — 단 타이틀 판매가 · 196차 지점 수요 × 시세 하락. 221차 — 상점 창과 한 함수
    return shopSellUnitPrice(item);
  }

  private handleMovement(): void {
    // 221차 — 타는 중에 다리를 다치면(골절) 그 자리에서 내린다
    if (GameState.isMounted && !GameState.canRideBike) {
      this.dismountBike();
      // 324차 — 타는 중에 짐이 40kg을 넘어도 그 자리에서 내린다
      this.floatingHint(GameState.bikeBlockReason === 'overweight'
        ? '짐이 무거워 자전거를 탈 수 없다 — 짐을 덜어야 한다'
        : '다리를 다쳐 자전거를 탈 수 없다 — 부목을 대고 나을 때까지 걷자');
    }
    // 자전거 탑승 시 이동 속도 2배 (충돌/카메라 팔로우는 불변).
    // 심리스는 타일 32px라 같은 px/s면 타일 체감이 느려진다 → 1.4배 보정 (동서 횡단 ≈ 3분 유지)
    // 스킬 트리(122차): 달리기 배율 · 자전거 배율
    // 125차: 허기·수분 임계(−20%)와 상태이상(골절 등) 배율을 곱한다
    const speed = (this.seamless ? 210 : 150) * (TR >= 48 ? TUNING.vitals.bigMapWalkMult : 1)   // 337 — 지도 2배면 걸음도 빠르게
      * GameState.skillMult('run_speed')
      * (GameState.isMounted ? 2 * GameState.skillMult('bike_speed') : 1)
      * this.runSpeedFactor()
      * GameState.moveSpeedMult
      * (this.wading ? 0.55 : 1);   // 224차 — 물속은 느리다
    let vx = 0, vy = 0;
    if (this.time.now < this.knockUntil) {
      // 차량 충돌 넉백 — 입력 무시, 진행 방향 뒤로 밀림
      this.playerBody.setVelocity(this.knockVx, this.knockVy);
      this.updateWalkTexture(false);
      return;
    }
    if (this.playerActionLocked || this.time.now < this.carryBusyUntil) {
      // 375 기다림 창 — 걸으려 하면 채비를 거둘지 묻는다(그 자리에 선 채 기다린다)
      if (this.fpWin && !this.uiBlocked && (this.cursors.left.isDown || this.cursors.right.isDown || this.cursors.up.isDown || this.cursors.down.isDown)) this.askRetrieveFpWindow();
      // 배타 액션(캐스팅 차지·비행) 중에는 이동 정지 — 조준/자세 유지 · 369 훅 키퍼에 걸기 · 감긴 줄 풀기도 서서 한다
      this.playerBody.setVelocity(0, 0);
      this.running = false;
      this.updateWalkTexture(false);
      return;
    }
    if (this.cursors.left.isDown) { vx = -speed; this.playerFacing = 'left'; }
    else if (this.cursors.right.isDown) { vx = speed; this.playerFacing = 'right'; }
    if (this.cursors.up.isDown) { vy = -speed; this.playerFacing = 'up'; }
    else if (this.cursors.down.isDown) { vy = speed; this.playerFacing = 'down'; }
    if (vx !== 0 && vy !== 0) { vx *= 0.707; vy *= 0.707; }
    // 324차 — 과적 4단계(70kg 초과): 방향키를 눌러도 제자리다. 몸은 그쪽을 보고, 왜 못 가는지 일러 준다
    if (speed <= 0 && GameState.encumbrance.immobile
      && (this.cursors.left.isDown || this.cursors.right.isDown || this.cursors.up.isDown || this.cursors.down.isDown)
      && this.time.now > this.overweightWarnAt) {
      this.overweightWarnAt = this.time.now + 6000;
      this.floatingHint(`짐이 너무 무겁다(${carryWeightText(GameState.carriedWeightG)}) — 내려놓아야 움직일 수 있다`);
    }
    this.playerBody.setVelocity(vx, vy);
    const moving = vx !== 0 || vy !== 0;
    this.running = this.running && moving;
    this.updateWalkTexture(moving);
  }

  /**
   * 달리기 판정 (144차) — Shift 홀드 + 방향키. 걷기 대비 `TUNING.vitals.runSpeedMult` 배.
   *
   * 자전거 탑승 중에는 걸리지 않는다(페달을 밟으며 뛸 수 없다 — 배율 중첩 방지).
   * 피로도가 `runFatigueGatePct` 이상이거나 허기·수분이 임계 미만이면 **숨이 차서 걷기로 강등**한다:
   * 소모값만으로 벌하지 않고 "못 뛰는 상태"를 만드는 쪽이 회복 행동(식사·수면)의 동기가 된다.
   */
  private runSpeedFactor(): number {
    this.running = false;
    if (GameState.isMounted) return 1;
    if (!this.cursors.shift?.isDown) return 1;
    const v = TUNING.vitals;
    const vit = GameState.vitals;
    const gate = vit.maxFatigue * (v.runFatigueGatePct / 100);
    if (vit.fatigue >= gate || (v.runBlockWhenLow && GameState.isVitalsLow)) {
      if (this.time.now > this.runGateWarnAt) {
        this.runGateWarnAt = this.time.now + 12_000;
        this.hud?.pushLog(vit.fatigue >= gate
          ? '[경고] 숨이 차서 더 달릴 수 없습니다 — 쉬었다 가세요'
          : '[경고] 허기·수분이 부족해 달릴 수 없습니다');
      }
      return 1;
    }
    // 324차 — 과적: 2단계(40kg 초과)는 달리기 가산분이 줄고, 3단계(55kg 초과)부터는 달리지 못한다
    const enc = GameState.encumbrance;
    if (!enc.canRun) {
      if (this.time.now > this.runGateWarnAt) {
        this.runGateWarnAt = this.time.now + 12_000;
        this.hud?.pushLog('[경고] 짐이 너무 무거워 달릴 수 없습니다');
      }
      return 1;
    }
    this.running = true;
    return 1 + (v.runSpeedMult - 1) * enc.runBonus;
  }

  private updateWalkTexture(moving: boolean): void {
    if (!this.charSprite) return;
    this.charSprite.setDir(this.playerFacing);
    // 351차 — 복셀 캐릭터는 8방향(대각선 걸음 = 대각선 그림)
    const pb = this.playerBody.body as Phaser.Physics.Arcade.Body | null;
    if (moving && pb) this.charSprite.setFacing8(pb.velocity.x, pb.velocity.y);
    // 409(9) 자전거 — 앉아서 페달을 밟는 그림(시트가 다 구워질 때까지는 걷는 그림). 발 박자는 그림이 옮겨 간 거리로 저절로 맞는다
    if (GameState.isMounted !== this.charSprite.isRiding) this.charSprite.setRiding(GameState.isMounted);
    this.charSprite.update(this.game.loop.delta, moving, this.running);
    // 345차 — 낚시 동작: 힘을 모으는 동안 대를 뒤로 젖히고, 채비가 나는 동안 앞으로 뻗은 자세
    // 362 — 던지는 동안 몸은 조준 쪽 8방향(조준 각도는 자유) · 휘두름은 놓는 순간까지 젖힘 → 그 뒤 뻗음 · 내려앉으면 쥐기
    const sw = this.castSwing;
    const casting = this.charging || !!sw || !!this.castProj || this.castRetrieving || !!this.castTangle || this.castSettleAt > 0;
    if (casting) {
      const a = this.lastAimDir;
      this.charSprite.setFacing8(a.x, a.y);
      this.playerFacing = Math.abs(a.x) > Math.abs(a.y) ? (a.x > 0 ? 'right' : 'left') : (a.y > 0 ? 'down' : 'up');
    } else if (this.chumPoseT >= 0) {   // 405 — 주걱을 떠 들고 겨누는 동안 · 던지는 동안은 그쪽을 본다
      const a = this.chumDir;
      this.charSprite.setFacing8(a.x, a.y);
      this.playerFacing = Math.abs(a.x) > Math.abs(a.y) ? (a.x > 0 ? 'right' : 'left') : (a.y > 0 ? 'down' : 'up');
    } else if (this.trapHaulPose) {   // 408(2) — 통발 줄을 걷는 동안은 통발 쪽을 본다
      const a = this.trapHaulPose;
      this.charSprite.setFacing8(a.dx, a.dy);
      this.playerFacing = Math.abs(a.dx) > Math.abs(a.dy) ? (a.dx > 0 ? 'right' : 'left') : (a.dy > 0 ? 'down' : 'up');
    }
    // 371 — 던지는 동안 팔 · 몸은 대 기울기에 맞춘 던지기 자세(오버헤드 · 쓰리쿼터 여덟 칸)
    const castTh = this.charging ? (this.holeSpot && this.time.now - this.chargeDownAt < TUNING.hole.tapMs ? null : castTheta(this.castStyle, this.chargePower, this.castWindup))
      : sw ? this.castSwingTheta() : this.castProj ? this.castStyle.thetaFollow : null;
    this.charSprite.setCastCol(castTh !== null ? castPoseCol(this.castForm, castTh) : this.castReel ? VOX_SEQ.crank[0] + this.crankIndex()
      : this.chumPoseT >= 0 ? VOX_SEQ.chum[0] + Math.min(2, Math.floor(this.chumPoseT / 0.3))
        : this.trapHaulPose ? VOX_SEQ.haul[0] + this.trapHaulPose.frame : null);   // 371(2) 감기 넉 장 · 405 밑밥 주걱 세 장 · 408(2) 줄 걷기 두 장
    this.charSprite.setPose(this.charging ? CHAR_FISH.windup
      : sw ? (!sw.released ? CHAR_FISH.windup : CHAR_FISH.release)
        : this.castReel ? (Math.floor(this.time.now / 170) % 2 ? CHAR_FISH.reelA : CHAR_FISH.reelB)   // 371 감기 — 손잡이를 돌린다
        : this.castProj || this.castRetrieving ? CHAR_FISH.release
          : this.castTangle || this.castSettleAt > 0 ? CHAR_FISH.hold : null);
    if (moving && GameState.isMounted) GameState.noteRiding(this.game.loop.delta);   // 140차 — 자전거 숙련
  }

  /**
   * 351 — 떨림 없는 카메라. PIXEL_GRID(2026-12-04)부터 플레이어 · 카메라 모두 소수 좌표 그대로 — 그릴 때 Phaser roundPixels가 한 번 floor로 맞춘다.
   * PIXEL_GRID(2026-12-04) — 352의 부드러운 지연(lerp)은 뺐다(사용자 결정 「플레이어에 고정」 — 유니티 시네머신 감쇠 끄기와 같은 뜻).
   * 옛 방식(물리 몸 소수 좌표를 lerp 0.14 + 내림으로 따라감)은 오른쪽 · 아래로 갈 때 카메라가 7칸쯤 멈췄다 1칸씩 튀어 플레이어와 배경이 번갈아 떨렸다.
   */
  private camAnchor = { x: 0, y: 0 };
  private camFloat: { x: number; y: number } | null = null;
  private pixX = 0;
  private pixY = 0;
  private fltX = 0;
  private fltY = 0;
  private followPlayerCam(snap = false): void {
    this.fltX = this.playerBody.x; this.fltY = this.playerBody.y;
    // PIXEL_GRID — 물체마다 반올림하지 않는다. 소수 좌표 그대로 두고 그릴 때 한 번(Phaser roundPixels — 물체 · 카메라 모두 floor)
    this.pixX = this.fltX; this.pixY = this.fltY;
    if (snap || !this.camFloat) this.camFloat = { x: this.fltX, y: this.fltY };
    this.events.off('postupdate', this.onPixelCam, this);
    this.events.on('postupdate', this.onPixelCam, this);
    this.camAnchor.x = this.playerBody.x; this.camAnchor.y = this.playerBody.y;
    this.cameras.main.startFollow(this.camAnchor, true, 1, 1);
  }
  private onPixelCam(_t: number, dt: number): void { this.updatePixelCam(dt); }
  /** 매 프레임(postupdate) — 카메라 따라갈 자리 */
  private updatePixelCam(_dtMs: number): void {
    if (!this.camFloat) return;
    // PIXEL_GRID(2026-12-04 사용자 결정 「끄기 — 플레이어에 고정」) — 카메라 감쇠(lerp)를 뺐다.
    //   플레이어는 늘 화면 가운데 · 배경이 정확히 1칸씩 흐른다(지연 · 멈출 때 더 흘러감 · 밀림 없음).
    this.camFloat.x = this.fltX; this.camFloat.y = this.fltY;
    this.camAnchor.x = this.pixX;
    this.camAnchor.y = this.pixY;
  }

  private updateSpriteAndShadow(): void {
    // PIXEL_GRID — 몸 · 그림자 · 이름표 · 자전거 · 카메라가 모두 같은 소수 좌표를 쓰고, 그릴 때 한 번만 맞춘다(밀림 없음)
    this.fltX = this.playerBody.x; this.fltY = this.playerBody.y;
    this.pixX = this.fltX; this.pixY = this.fltY;
    const feetY = this.pixY + this.PLAYER_FOOT_OFFSET;
    // 184차 — 고가 상판 위에서는 상판(30)보다 위에 그린다
    const depth = this.overpass?.onDeck
      ? this.overpass.riderDepth(this.playerBody.y)
      : 20 + this.playerBody.y * Y_SORT.k;

    // MOTION_FX 2 — 부잔교 · 연결 다리 위에 서 있으면 데크와 같이 오르내린다(그림만 — 걷기 칸은 그대로)
    const pontoonDy = this.pontoons?.offsetAt(this.pixX, feetY) ?? this.quayStairOffset(this.pixX, feetY);
    this.playerSprite.setPosition(this.pixX, feetY + this.charFootSink + (pontoonDy ?? 0));
    this.playerSprite.setDepth(depth);
    this.updateSelfTitle(depth);
    const shadow = this.registry.get('_rfShadow') as Phaser.GameObjects.Ellipse | undefined;
    if (shadow) {
      shadow.setDepth(this.overpass?.onDeck ? depth - 0.0001 : pontoonDy !== null ? 19.47 : 19);
      shadow.setPosition(this.pixX, feetY + (pontoonDy ?? 0));
      // 자전거 풋프린트에 맞춰 그림자 확장
      shadow.setScale(GameState.isMounted ? 1.6 : 1, 1);
    }
  }

  /**
   * 184차 — 고가 층 갱신. 끝단에서 오르내리고, 상판 위에서는 난간에 막히며 지면 충돌을 끈다.
   * 물리 스텝(update 이벤트)이 이미 끝난 뒤라 여기서 옮긴 위치는 다음 스텝의 출발점이 된다.
   */
  private stepOverpass(): void {
    const ov = this.overpass;
    if (!ov || !this.playerBody) return;
    const r = ov.step(this.playerBody.x, this.playerBody.y + this.PLAYER_FOOT_OFFSET);
    if (r.clamp) this.playerBody.setPosition(r.clamp.x, r.clamp.y - this.PLAYER_FOOT_OFFSET);
    if (r.changed) {
      const ground = !ov.onDeck;
      if (this.wallCollider) this.wallCollider.active = ground;
      if (this.poiCollider) this.poiCollider.active = ground;
      if (this.overpassCollider) this.overpassCollider.active = ground;
    }
    if (this.traffic) this.traffic.playerOnDeck = ov.onDeck;
  }

  /**
   * 224차 — 얕은 물 들어가기(사용자 지시 「장화를 신고 · 완만한 물가 · 캐릭터 한 칸」).
   * 걸어 들어갈 수 있는 물은 `SeamlessChunks.wadeAt`이 정한 물가 한 칸뿐이고, 그 칸의 충돌은 장화를 신고
   * (자전거를 타지 않고 · 고가 위가 아닐 때) 꺼진다. 물때가 높아 1m를 넘으면 들어가지 못한다.
   */
  private updateWading(delta: number): void {
    if (!this.chunks || !this.playerBody) return;
    const deck = this.overpass?.onDeck ?? false;
    const can = InventoryStore.wearingWaders && !GameState.isMounted && !deck && shallowWaterDepthM(this.wadeTideLevel()) < 1;
    // 380차 — 띠 칸 몸은 청크가 물때 · 장화에 따라 하나씩 켜고 끈다(collider는 고가 위에서만 끈다)
    if (this.wadeCollider) this.wadeCollider.active = !deck;
    this.tideShore?.update(delta, can);
    const c = Math.floor(this.playerBody.x / TR);
    const r = Math.floor((this.playerBody.y + this.PLAYER_FOOT_OFFSET * 0.5) / TR);
    const was = this.wading;
    this.wading = can && this.chunks.wadeAt(c, r) > 0;   // 380차 — 장화 없이 밀려 들어선 얕은 물은 「걸어 들어감」이 아니다
    if (this.wading && !was) { playRelease(); this.hud?.pushLog('[채집] 장화를 신고 얕은 물에 들어섰다.'); }
    // 발목 물결 — 서 있는 자리에 작은 동심원
    if (this.wading) {
      this.wadeRippleT += delta;
      if (!this.wadeRipple) this.wadeRipple = this.add.graphics().setDepth(this.playerSprite ? this.playerSprite.depth - 0.01 : 7);
      const g = this.wadeRipple;
      g.clear();
      const ph = (this.wadeRippleT % 1200) / 1200;
      const fx = this.playerBody.x, fy = this.playerBody.y + this.PLAYER_FOOT_OFFSET;
      g.lineStyle(1.5, 0xd8f0ff, 0.6 * (1 - ph));
      g.strokeEllipse(fx, fy, 18 + ph * 22, 6 + ph * 7);
      g.fillStyle(0x3d7fa8, 0.5);      // 발목까지 잠긴 물
      g.fillEllipse(fx, fy - 2, 22, 9);
      g.lineStyle(1, 0xd8f0ff, 0.35);
      g.strokeEllipse(fx, fy, 16, 5);
      if (this.playerSprite) g.setDepth(this.playerSprite.depth + 0.01);
    } else if (this.wadeRipple) {
      this.wadeRipple.clear();
    }
  }

  /** 224차 — 지금 물가 수위(0~1) — 380차 조석 예보(없으면 계산 물때) */
  private wadeTideLevel(): number {
    return TideForecastStore.levelFor(this.seamlessDef?.dataRegion ?? '').level01;
  }

  /** 380(4) — 이 자리의 진흙 몫(입질 바닥 `softBottomKindAt`과 같은 값 — 출조 구역 → 지역) */
  private tideMudShare(): number {
    return mudShareOf(GameState.currentSpotId, this.region);
  }

  /** 380차 — 물때 물가선 모듈에 씬의 칸 표 · 플레이어 몸 · 알림을 빌려준다(380(3) — 씬 밖으로 뗌) */
  private createTideShore(chunks: SeamlessChunks): TideShore {
    const scene = this;   // 칸 표는 지역을 다시 읽으면 새 배열이 된다 — 늘 씬의 지금 배열을 읽게 getter로
    return new TideShore({
      scene, chunks, tr: TR, cols: this.cols, rows: this.rows, chunkTiles: RegionFieldScene.SEAMLESS_CHUNK_TILES,
      mud: this.tideMudShare() >= 0.5,   // 380(4) 무른 바닥 그림 — 진흙 몫이 반 넘으면 갯벌, 아니면 모래
      get terrain() { return scene.terrain; },
      get blocked() { return scene.blocked; },
      terrainAt: (c, r) => this.terrainAt(c, r),
      isWalkable: (c, r) => this.isWalkable(c, r),
      body: () => this.playerBody ?? null,
      footOffset: this.PLAYER_FOOT_OFFSET,
      playerDepth: () => this.playerSprite?.depth ?? 20,
      setWadeColliderActive: (on) => { if (this.wadeCollider) this.wadeCollider.active = on; },
      knock: (vx, vy, until) => { this.knockVx = vx; this.knockVy = vy; this.knockUntil = until; },
      floatingHint: (t) => this.floatingHint(t),
      pushLog: (t) => this.hud?.pushLog(t),
      onExposureChanged: () => this.forage?.onTideChanged(),
    });
  }

  /** 184차 — 차량이 고가 위/밑을 구분하게 한다 */
  private wireTrafficLayers(): void {
    const ov = this.overpass;
    if (this.traffic && ov) {
      this.traffic.elevatedAt = (x, y) => ov.elevatedAtTile(x, y);
      this.traffic.deckDepth = ov.deckDepth;
    }
  }

  /** 339차 — 상판 가장자리에서 넘겨 던질 수 있는 피복 띠 폭(칸 — 1칸 = 5m · 3칸 = 15m) */
  private static readonly ARMOR_CAST_REACH = 3;

  /**
   * 339차 — 방파제 피복 띠(사석 · 테트라포드 = −1층) 너머의 물. (c, r)에서 곧은 줄로 띠만 지나 닿는 물 칸 가운데 가장 가까운 것.
   * 사용자: 「구지 테트라포드 위 자리까지 내려가지 않아도, 테트라포드와 인도 경계지점이면 캐스팅할 수 있으니까 …
   * 물가와 테트라포트가 너무 멀리있으면 안되겠지만」 → 사이 칸이 모두 띠이고 띠 폭이 `ARMOR_CAST_REACH`칸 안일 때만.
   * 방파제는 비스듬히 놓인 것이 많아 네 방향만 보지 않고 둘레 칸을 모두 본다.
   */
  private waterPastArmor(c: number, r: number): { c: number; r: number } | null {
    const ch = this.chunks;
    if (!ch) return null;
    const armor = (cc: number, rr: number): boolean => ch.breakwaterClassAt(cc, rr) >= 2;
    const R = RegionFieldScene.ARMOR_CAST_REACH + 1;
    let best: { c: number; r: number } | null = null, bd = Infinity;
    for (let dr = -R; dr <= R; dr++) {
      for (let dc = -R; dc <= R; dc++) {
        const d = Math.hypot(dc, dr);
        if (d < 1.5 || d > R + 0.01 || d >= bd) continue;      // 맞닿은 물은 부르는 쪽이 이미 봤다
        if (this.terrainAt(c + dc, r + dr) !== 'water') continue;
        const n = Math.max(Math.abs(dc), Math.abs(dr));
        let ok = true;
        for (let i = 1; i < n && ok; i++) ok = armor(Math.round(c + (dc * i) / n), Math.round(r + (dr * i) / n));
        if (ok) { best = { c: c + dc, r: r + dr }; bd = d; }
      }
    }
    return best;
  }

  private updateWaterProximity(): void {
    // 184차 — 고가 상판 위: 밑이 물이어도 낚시·구멍치기 자리가 아니다
    if (this.overpass?.onDeck) {
      this.nearWater = false;
      this.holeSpot = null;
      this.promptText.setVisible(false);
      return;
    }
    const c = Math.floor(this.playerBody.x / TR);
    const r = Math.floor(this.playerBody.y / TR);
    let found: { x: number; y: number } | undefined;
    // 인접 8타일 중 바다 방향 탐색
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      if (this.terrainAt(c + dc, r + dr) === 'water') {
        found = { x: (c + dc) * TR + TR / 2, y: (r + dr) * TR + TR / 2 };
        break;
      }
    }
    // 339차 — 맞닿은 물이 없어도, 방파제 피복 띠 너머 가까운 물이면 던질 자리다(상판 가장자리 · 띠 안쪽 블록 위)
    if (!found) {
      const w = this.waterPastArmor(c, r);
      if (w) found = { x: w.c * TR + TR / 2, y: w.r * TR + TR / 2 };
    }
    this.nearWater = !!found;
    this.updateHoleSpot();
    if (this.castBusy) { this.promptText.setVisible(false); return; }
    // 건물 근접은 178차 머리 위 [F] 안내가 알린다(183차 — 하단 중복 문구 제거). 건물 앞에서는 캐스팅 힌트를 내지 않는다.
    if (this.nearBuilding) {
      this.promptText.setVisible(false);
    } else if (this.holeSpot && InventoryStore.getEquippedRod()) {
      // 149차 — 블록 위에 서면 캐스팅보다 구멍치기가 먼저다(여기서 할 조법이다)
      // 199차 — 하단 조작 안내 글(「좌클릭 짧게 = 구멍치기 · 길게 = 캐스팅」)은 R11로 지웠다 → 처음 한 번 말풍선
      this.promptText.setVisible(false);
      this.maybeCastTour(true);
    } else if (this.nearWater) {
      // 캐스팅 가능 조건 = **손에 낚싯대 착용** (퀵슬롯 선택은 무관 — 2026-08-05 개편)
      // 199차 — 「좌클릭 유지 = 조준·차지 → …」 하단 글 삭제(R11) → 처음 한 번 말풍선
      this.promptText.setVisible(false);
      if (InventoryStore.getEquippedRod()) this.maybeCastTour(false);
    } else {
      this.promptText.setVisible(false);
    }
  }

  /**
   * 199차 — 물가·구멍 자리 첫 캐스팅 체험 말풍선(구 하단 조작 안내 글 대체 · R11).
   * 플레이어 곁에 띄우고 차지를 시작하면 끝난다. 물가를 벗어나면 접히고(본 것으로 치지 않음) 다음에 다시 뜬다.
   */
  private maybeCastTour(hole: boolean): void {
    const id = hole ? 'cast_hole' : 'cast_first';
    if (GuideTour.busy || tourSeen(id) || this.uiBlocked) return;
    maybeStartTour(this, () => ({
      id,
      alive: () => this.sys.isActive() && (hole ? !!this.holeSpot : this.nearWater) && !this.castBusy,
      steps: [{
        text: hole
          ? '짧게 누르면 구멍치기\n길게 누르면 캐스팅'
          : '누른 채 조준\n떼면 던진다',
        passive: true,
        target: () => this.playerScreenRect(),
        wait: () => this.charging || this.castBusy,
      }],
    }));
  }

  /**
   * 362 — 처음 힘을 모을 때 놓는 때 표적을 가리킨다(R15 — 화살표 + 짧은 말). 그다음 힘을 모을 때 젖힘(몸 쪽으로 끌기)을 가리킨다.
   * 놓거나 던지기가 끝나면 접힌다. 끝까지 보면 다시 뜨지 않는다.
   */
  private maybeCastTimingTour(): void {
    if (GuideTour.busy || this.uiBlocked) return;
    const timingSeen = tourSeen('cast_trigger');   // 371 「젖힘 + 방아쇠」 — 옛 「황동에서 떼기」(cast_timing)를 본 사람도 다시 본다
    if (timingSeen && tourSeen('cast_windup')) return;
    const toScreen = (r: Phaser.Geom.Rectangle | null | undefined): Phaser.Geom.Rectangle | null => {
      if (!r) return null;
      const cam = this.cameras.main;
      return new Phaser.Geom.Rectangle((r.x - cam.worldView.x) * cam.zoom - 4, (r.y - cam.worldView.y) * cam.zoom - 4, r.width * cam.zoom + 8, r.height * cam.zoom + 8);
    };
    maybeStartTour(this, () => (!timingSeen ? {
      id: 'cast_trigger',
      alive: () => this.sys.isActive() && (this.charging || !!this.castSwing),
      steps: [
        { text: '황동에서 떼기', passive: true, target: () => toScreen(this.rodView?.targetRect), wait: () => !!this.castSwing },
        { text: '황동에서 한 번 더', passive: true, target: () => toScreen(this.rodView?.triggerRect), wait: () => !this.castSwing || this.castSwing.released },
      ],
    } : {
      id: 'cast_windup',
      alive: () => this.sys.isActive() && (this.charging || !!this.castSwing),
      steps: [{ text: '몸 쪽으로 당기면\n더 멀리', passive: true, target: () => this.playerScreenRect(), wait: () => this.castWindup > 0.6 || !!this.castSwing }],
    }));
  }

  /** 플레이어 둘레 화면 사각형(말풍선이 짚는 자리) */
  private playerScreenRect(): Phaser.Geom.Rectangle {
    const cam = this.cameras.main;
    const sx = (this.playerBody.x - cam.worldView.x) * cam.zoom;
    const sy = (this.playerBody.y - cam.worldView.y) * cam.zoom;
    return new Phaser.Geom.Rectangle(sx - 30, sy - 60, 60, 76);
  }

  /**
   * 371(5) 조준 띠(실제로 날아갈 줄기) · 일찍 · 늦게 놓았을 때 떨어질 자리(점선 고리 — 하늘색 · 주황) — 글 대신 가리킴(R15).
   * 맞게 놓았을 때 자리는 원래 고리(물이면 초록 · 땅이면 빨강)가 그린다. 표가 차기 전에는 발치에서 도는 점(세는 중).
   */
  private drawCastRings(pv: PreviewAt | null, fx: number, fy: number, ppm: number): void {
    const g = this.aimG;
    if (!g) return;
    const aim = this.lastAimDir, far = (pv?.dist ?? 25) + 6;
    for (let d = 2; d <= far; d += 1.2) g.fillStyle(0xf4f1e8, 0.28).fillRect(Math.round(fx + aim.x * d * ppm), Math.round(fy + aim.y * d * ppm), 2, 2);
    if (!pv) {
      const cx = fx + aim.x * 30, cy = fy + aim.y * 30;
      for (let i = 0; i < 3; i++) { const t = this.time.now / 200 + i * 2.1; g.fillStyle(0xf4f1e8, 0.8).fillRect(Math.round(cx + Math.cos(t) * 5), Math.round(cy + Math.sin(t) * 3), 2, 2); }
      return;
    }
    const ring = (m: V3 | null, col: number): void => {
      if (!m) return;
      const x = fx + m[0] * ppm, y = fy + m[1] * ppm;
      for (let i = 0; i < 20; i += 2) {
        const a0 = (i / 20) * Math.PI * 2;
        g.fillStyle(cv(col), 0.85).fillRect(Math.round(x + Math.cos(a0) * 7), Math.round(y + Math.sin(a0) * 4), 2, 2);
      }
    };
    ring(pv.early, 0x9fd0e4); ring(pv.late, 0xe8a07a);
  }

  /** 371(5) 휘두르는 동안 — 누를 때 본 세 고리를 그대로 · 놓은 뒤 날아가는 동안 — 놓는 순간 예상 자리(흰 고리) */
  private drawCastAfter(): void {
    const g = this.aimG;
    if (!g || this.charging) return;
    const sw = this.castSwing, pred = this.castPred;
    if (!(sw && !sw.released) && !(pred && this.castProj)) { if (this.castAfterDrawn) { g.clear(); this.castAfterDrawn = false; } return; }
    g.clear(); this.castAfterDrawn = true;
    const ppm = 1 / this.metersPerPx(), fx = this.playerBody.x, fy = this.playerBody.y + this.PLAYER_FOOT_OFFSET;
    if (sw && !sw.released) {
      const pv = sw.pv;
      this.drawCastRings(pv, fx, fy, ppm);
      if (pv) { const x = fx + pv.land[0] * ppm, y = fy + pv.land[1] * ppm; g.lineStyle(1.5, cv(0xe0b04c), 0.95).strokeEllipse(x, y, 16, 9); }
      return;
    }
    if (pred) { g.lineStyle(1.5, 0xffffff, 0.95).strokeEllipse(pred.x, pred.y, 16, 9); g.fillStyle(0xffffff, 0.95).fillRect(Math.round(pred.x) - 1, Math.round(pred.y) - 1, 2, 2); }
  }
  private castAfterDrawn = false;

  /** 371(4) 조준 미리보기 표를 청한다(장비 · 자세 · 젖힘 · 창 폭 · 바람이 불면 조준까지 — 같으면 다시 세지 않는다) */
  private requestCastPreview(): void {
    const inv = InventoryStore, windM = this.castWindMps(), windy = Math.hypot(windM.x, windM.y) > 0.5;
    const aimKey = windy ? Math.round(Math.atan2(this.lastAimDir.y, this.lastAimDir.x) / (Math.PI / 8)) : 0;
    const gearKey = [this.castForm, this.castStyleKey(), this.castKind, inv.getRigTotalWeightG().toFixed(1), inv.rigFloat?.floatBuoyG ?? 0,
      inv.rigMainLineItem?.id ?? '', inv.reelSpec?.kind ?? '', inv.handRod?.id ?? '', this.castHand(), aimKey, Math.round(windM.x), Math.round(windM.y), this.castSpeedK().toFixed(3), this.castWindowNow()].join('|');
    const aimNow = { ...this.lastAimDir }, wu = Math.round(this.castWindup * 4) / 4, win = this.castWindowNow();
    this.castPreview.request(gearKey, this.castWindup, (P) => ({
      setup: this.castSimSetup(aimNow), spec: this.castStyle, from: castTheta(this.castStyle, P, wu), drive: this.castDrive(P), windowMs: win,
    }));
  }

  /**
   * 371(5) 물가에 대를 들고 서 있는 동안 미리 센다(젖힘 없는 표) — 누른 뒤 세 고리를 기다리지 않게.
   * 프레임마다 3ms만(누르는 동안은 8ms). 장비 · 자세가 그대로면 다시 세지 않는다.
   */
  private precomputeCast(): void {
    if (!this.nearWater || this.charging || this.castBusy || this.holeSpot || !InventoryStore.handRod || this.uiBlocked) return;
    this.castKind = playerDangleKind();
    this.castForm = GameState.castForm;
    this.castStyle = castSpecFor(CAST_STYLES[this.castStyleKey()], this.castForm);
    this.castWindup = 0;
    this.requestCastPreview();
    this.castPreview.tick(3);
  }

  private updateCharge(): void {
    if (!this.charging || !this.chargeBar) return;
    // 구멍 위에서는 탭 유예(`TUNING.hole.tapMs`) 동안 아무것도 그리지 않는다 —
    // 짧은 클릭 한 번에 차지 바가 번쩍이면 "던진 건가?" 하고 헷갈린다.
    if (this.holeSpot && this.time.now - this.chargeDownAt < TUNING.hole.tapMs) {
      this.chargeBar.clear();
      this.aimG?.clear();
      return;
    }
    // 371 — 누르는 동안 한 번 차오른다(왕복 없음 · 사용자 결정 「젖힘 + 방아쇠」). 힘은 대 기울기로 보인다(대 끝 호 위 황동 = 조준한 곳까지 닿는 힘)
    //   371(5) 젖히는 빠르기(TUNING castAssist.chargeX) × 「배운 뒤 빠르게」면 젖힘도 빠르게(fastChargeX — 사용자 리포트 「던지는 것만 빨라졌다」)
    { const A = TUNING.castAssist, rate = A.chargeX * (GameState.castSpeedFast ? A.fastChargeX : 1);
      this.chargePower = chargePowerAt((this.time.now - this.chargeDownAt - (this.holeSpot ? TUNING.hole.tapMs : 0)) * rate); }
    this.chargeBar.clear();

    // ── 조준: 마우스 방향 = 발사 각도(자유 · 몸만 8방향) · 몸 쪽으로 끌어당기면 젖힘(362) ──
    const pw = this.pointerWorld(this.input.activePointer);
    const dx = pw.x - this.playerBody.x;
    const dy = pw.y - this.playerBody.y;
    const len = Math.hypot(dx, dy);
    if (len > 24) this.lastAimDir = { x: dx / len, y: dy / len };
    this.castWindup = Phaser.Math.Clamp((this.castPressDist - len) / 70, 0, 1);

    // 362 처음 몇 번 — 표적 · 젖힘을 가리킨다(R11 · R15)
    if (this.time.now - this.chargeDownAt > 250) this.maybeCastTimingTour();

    // ── 371(4) 조준 미리보기 — 실제 던지기와 같은 물리로 힘마다 미리 센 표(장비 · 자세 · 젖힘 · 바람이 불면 조준까지) ──
    this.requestCastPreview();
    this.castPreview.tick(8);
    const ppm = 1 / this.metersPerPx(), fx = this.playerBody.x, fy = this.playerBody.y + this.PLAYER_FOOT_OFFSET;
    // 놓는 때 표적 — 조준한 곳까지 닿는 힘(표를 거꾸로)
    this.castTarget = this.castPreview.powerFor(Math.hypot(pw.x - fx, pw.y - fy) / ppm, this.castWindup);

    if (!this.aimG) return;
    this.aimG.clear();

    const px = this.playerBody.x, py = this.playerBody.y;

    // 예상 탄도 점선 (지금 힘 · 놓기 좋은 순간에 놓았을 때) — 표가 차기 전에는 그리지 않는다(거짓 고리를 보이지 않게)
    const eff = this.castWeather(this.lastAimDir);
    const pv = this.castPreview.at(this.chargePower, this.castWindup);
    for (let i = 2; pv && i < pv.path.length - 1; i += 2) {
      const pt = pv.path[i]!;
      this.aimG.fillStyle(0xffffff, 0.5);
      this.aimG.fillCircle(fx + pt[0] * ppm, fy + (pt[1] - pt[2]) * ppm, 1.6);
    }
    const last = pv ? { x: fx + pv.land[0] * ppm, y: fy + pv.land[1] * ppm } : null;
    this.drawCastRings(pv, fx, fy, ppm);
    if (last) {
      const landsWater = this.terrainAt(Math.floor(last.x / TR), Math.floor(last.y / TR)) === 'water';
      this.aimG.lineStyle(1.5, cv(landsWater ? 0x4af2a1 : 0xff6a5a), 0.9);
      this.aimG.strokeCircle(last.x, last.y, 8);
      // 251차 — 「모양으로도 표시」: 땅에 떨어지면 고리 안에 X
      if (!landsWater && shapeCuesOn()) {
        this.aimG.lineStyle(1.5, 0xffffff, 0.9);
        this.aimG.lineBetween(last.x - 4, last.y - 4, last.x + 4, last.y + 4);
        this.aimG.lineBetween(last.x + 4, last.y - 4, last.x - 4, last.y + 4);
      }

      // 산포 — 371(4)부터 옆으로만 흩어진다(거리는 물리 그대로) · 조준에 가로로 놓인 막대(정투 랭크로 줄어든다)
      const distPx = Math.hypot(last.x - px, last.y - py);
      const rad = castScatterRadius(distPx, eff.scatterMult, GameState.skillMult('cast_scatter'));
      if (rad > 2) {
        const sx = -this.lastAimDir.y * rad, sy = this.lastAimDir.x * rad;
        this.aimG.lineStyle(1, 0xffe08a, 0.45);
        this.aimG.lineBetween(last.x - sx, last.y - sy, last.x + sx, last.y + sy);
      }

      // 바람 편향 화살표 — 바람 읽기(fish_wind) 1랭크부터 (SPEC §3-3)
      if (eff.active && eff.excessMs > 0 && GameState.skillRank('fish_wind') >= 1) {
        const ax = last.x + eff.windUnit.x * 26, ay = last.y + eff.windUnit.y * 26;
        this.aimG.lineStyle(2, 0x9fd0e4, 0.9);
        this.aimG.lineBetween(last.x, last.y, ax, ay);
        const bax = -eff.windUnit.x, bay = -eff.windUnit.y;
        this.aimG.lineBetween(ax, ay, ax + bax * 7 - bay * 5, ay + bay * 7 + bax * 5);
        this.aimG.lineBetween(ax, ay, ax + bax * 7 + bay * 5, ay + bay * 7 - bax * 5);
      }
    }
  }

  // ═══════════════════════════════════════════════════
  // 맵 간 엣지 전환
  // ═══════════════════════════════════════════════════
  private checkEdgeTransition(): void {
    // 심리스 단일 맵 = 엣지 전환 없음 (legacy 그래프 폴백용으로 코드는 보존 — 스펙 §6-4)
    if (this.seamless) return;
    if (this.isTransitioning || this.castBusy) return;
    // 건물 근접 중에는 전환 억제 — 엣지 부근 건물과의 상호작용([F])이 우선
    if (this.nearBuilding) return;
    const c = Math.floor(this.playerBody.x / TR);
    const r = Math.floor(this.playerBody.y / TR);
    const links = this.node.links;

    let edge: EdgeDir | undefined;
    if (c <= EDGE_MARGIN && links.W && this.cursors.left.isDown) edge = 'W';
    else if (c >= this.cols - 1 - EDGE_MARGIN && links.E && this.cursors.right.isDown) edge = 'E';
    else if (r <= EDGE_MARGIN && links.N && this.cursors.up.isDown) edge = 'N';
    else if (r >= this.rows - 1 - EDGE_MARGIN && links.S && this.cursors.down.isDown) edge = 'S';
    if (!edge) return;

    const neighbor = links[edge]!;
    // 진입 엣지 상의 상대 위치 t
    const t = (edge === 'W' || edge === 'E')
      ? Phaser.Math.Clamp(r / this.rows, 0, 1)
      : Phaser.Math.Clamp(c / this.cols, 0, 1);

    this.fadeOutThen(() => {
      this.scene.restart({
        region: this.region,
        mapId: neighbor,
        entryEdge: OPPOSITE_EDGE[edge!],
        entryT: t,
      } as RegionFieldInit);
    }, 240);
  }

  /**
   * 씬 전환 공용 안전망 — 페이드아웃 후 action 실행.
   * camerafadeoutcomplete 이벤트가 오지 않는 엣지 케이스(fadeIn 중 재fadeOut, 리셋 등)를
   * 대비해 폴백 타이머를 함께 걸어 **전환 중 멈춤(black/frozen)을 원천 차단**한다.
   * keepTransitioning=false: pause+launch처럼 씬이 살아있는 전환 — 액션 직전 플래그 해제
   * (복귀 시 이동 차단이 남지 않게). scene.start/restart는 true(새 씬 init이 리셋).
   */
  private fadeOutThen(action: () => void, fadeMs = 260, keepTransitioning = true): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.charging = false;
    this.chargeBar?.clear();
    this.playerBody?.setVelocity(0, 0);
    let done = false;
    const run = (): void => {
      if (done) return;
      done = true;
      if (!keepTransitioning) this.isTransitioning = false;
      action();
    };
    this.cameras.main.once('camerafadeoutcomplete', run);
    this.cameras.main.fadeOut(fadeMs, 0, 10, 20);
    this.time.delayedCall(fadeMs + 150, run);   // 폴백 — 이벤트 미발화 방어
  }

  private exitToWorldMap(): void {
    // 324차 — 움직일 수 없는 짐(70kg 초과)으로는 다른 곳으로 가지 못한다
    if (GameState.encumbrance.immobile) { this.floatingHint('짐이 너무 무거워 움직일 수 없다 — 짐을 덜어야 떠날 수 있다'); return; }
    if (this.netHoldsHere()) return;
    playSfx('panel_open', { pitch: 0.7 });   // 지도 펼치기 — 출발 소리(travel)는 지도에서 행선지를 고를 때
    this.fadeOutThen(() => this.scene.start('WorldMapScene'), 280);
  }

  /** ESC 메뉴 '집으로 가기' — 확인 팝업 후 '예'면 홈타운(집)으로 이동 (귀가 무료) */
  private confirmGoHome(): void {
    // 일시정지 메뉴(depth 1000)를 먼저 닫는다 — 안 닫으면 확인 팝업(950)이 메뉴 뒤에
    // 가려져 "아무 일도 안 일어나는" 것처럼 보였다 (QA 2026-08-05 스크린샷 확정).
    this.closePauseMenu();
    if (GameState.encumbrance.immobile) { this.floatingHint('짐이 너무 무거워 움직일 수 없다 — 짐을 덜어야 집에 갈 수 있다'); return; }
    if (this.netHoldsHere()) return;
    const dlg = new ConfirmDialog(
      this,
      '정말로 집으로 돌아가시겠습니까?',
      () => {
        dlg.destroy();
        this.fadeOutThen(() => {
          this.scene.start('RegionFieldScene', { region: 'hometown' } as RegionFieldInit);
        }, 280);
      },
      () => dlg.destroy(),
    );
    this.add.existing(dlg);
    dlg.setDepth(1200);   // 이중 안전 — ESC로 메뉴를 다시 열어도 확인 팝업이 항상 위
  }

  // ═══════════════════════════════════════════════════
  // ESC 일시정지 메뉴 (Traveler's Rest 풍 도트 메뉴)
  // ═══════════════════════════════════════════════════
  private togglePauseMenu(): void {
    if (this.isTransitioning) return;
    if (this.isPaused) this.closePauseMenu();
    else this.openPauseMenu();
  }

  /** ESC 메뉴 [환경설정] — SettingsScene을 위에 띄운다(pause+launch). 닫으면 `returnScene`으로 resume. */
  private openSettingsFromPause(): void {
    this.closePauseMenu();
    this.scene.pause();
    this.scene.launch('SettingsScene', { returnScene: 'RegionFieldScene' });
  }

  private openPauseMenu(): void {
    if (this.isPaused) return;
    this.isPaused = true;
    this.charging = false;
    this.chargeBar?.clear();
    this.playerBody.setVelocity(0, 0);

    const items: PauseMenuItem[] = [
      { label: '계속하기', action: () => this.closePauseMenu() },
      {
        label: '저장하기',
        action: () => {
          // 저장은 집 실내 침대에서만 (HOMETOWN_HOME_SPEC — SavePolicy)
          if (GameState.save()) {
            playSfx('save');
            this.hud?.pushLog(`[시스템] 슬롯 ${GameState.activeSlot ?? 1}에 저장했습니다.`);
            this.closePauseMenu();
            this.floatingHint('저장 완료');
          } else {
            this.closePauseMenu();
            playSfx('deny');
            this.floatingHint('집 침대에서만 저장할 수 있습니다');
          }
        },
      },
      // 환경설정 — 설정 씬을 pause+launch로 열고 닫으면 이 씬으로 복귀 (언어·HUD·낚시 탭 포함, 117차)
      { label: '환경설정', action: (): void => this.openSettingsFromPause() },
      // 341차 — 우하단 단추가 맡던 도움말(조작 · 단축키 쪽부터)
      { label: '도움말', action: (): void => { this.closePauseMenu(); this.openHelpLibrary('keys-field'); } },
      // 홈타운 밖 = '집으로 가기' (확인 팝업 → 예 = 홈타운 이동. '전국 지도'는 폐지 —
      //  출조는 홈타운 출조 버스로만, 귀가는 여기서 바로. 사용자 지시 2026-07-30)
      ...(this.region === 'hometown' && !GameState.visitingHometown
        ? []
        : [{ label: GameState.visitingHometown ? '내 집으로 가기' : '집으로 가기', action: (): void => this.confirmGoHome() }]),
      // 306차 — 집주인이 들인 방문이 있으면 여기서도 그 집으로 간다(멀리 떨어져 있어도)
      ...((): { label: string; action: () => void }[] => {
        const gv = guestVisitOf(MultiplayerClient.visits, MultiplayerClient.playerId);
        if (!gv || gv.status !== 'accepted' || GameState.hometownStay.ownerHomeId === gv.homeId) return [];
        return [{ label: `${gv.toName} 씨 집 구경 가기`, action: (): void => { this.closePauseMenu(); this.goVisit(gv); } }];
      })(),
      {
        label: '타이틀 화면',
        action: () => {
          // 미저장 진행 경고 — 한 번 더 선택 시 이동 (스타듀형 리스크 안내)
          if (GameState.isDirty && !this.titleConfirmArmed) {
            this.titleConfirmArmed = true;
            this.floatingHint('저장되지 않은 진행이 있습니다 — 한 번 더 선택하면 이동합니다');
            return;
          }
          this.gotoTitle();
        },
      },
    ];
    this.titleConfirmArmed = false;
    // 277차 — 그림 · 선택은 `ui/PauseMenu`(집 안과 같은 메뉴)
    this.pauseMenu = new PauseMenu(this, items);
  }

  private movePauseSel(dir: number): void {
    this.pauseMenu?.move(dir);
  }

  private activatePauseSel(): void {
    this.pauseMenu?.activate();
  }

  private closePauseMenu(): void {
    // 메뉴 항목 클릭이 같은 프레임 씬 pointerdown으로 흘러 캐스팅 시도
    // ("채비가 불완전합니다 (U 채비하기)" 힌트)로 새지 않도록 유예를 준다
    // — 팝업 스택 close()와 동일한 관통 방지 패턴.
    this.suppressClickUntil = this.time.now + 250;
    this.pauseMenu?.close();
    this.pauseMenu = undefined;
    this.isPaused = false;
  }

  private gotoTitle(): void {
    this.fadeOutThen(() => this.scene.start('MainMenuScene'), 280);
  }
}

