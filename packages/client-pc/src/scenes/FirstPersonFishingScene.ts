/**
 * @file FirstPersonFishingScene.ts
 * @description 1인칭 낚시 뷰 (2단계) — 의사 3D 레이어 + 수중 물리 통합
 *
 * RegionFieldScene에서 캐스팅 찌가 착수하면 pause + launch로 진입한다.
 * (착수 지점 수심 Z_max, 캐스팅 거리, 여 밭 시드, 지역을 브릿징)
 *
 * 레이어 구조 (Pseudo-3D):
 *  하늘/수평선 → 수면 경계·파도 → 수중 그라데이션/기포 → 해저(모래/여 밭)
 *  → 찌/라인/미끼 → 물고기 실루엣 → 낚싯대 뷰(우측) → UI(게이지/쿨러/버튼)
 *
 * 물리 파이프라인 (@tra/core):
 *  UnderwaterSinkPhysics(침강·드리프트) + LineTensionPhysics(H 뒷줄견제·정렬도 A)
 *  + 밑밥 3D 파슬(stepChum — 좌우 X·원근거리 D·수심 Z 통합 드리프트/동조)
 *  + BiteProbabilityEngine(입질/밑걸림)
 *  → bite → FishSpawningOracle(어종 결정) → FightingPhase(텐션 파이팅)
 *
 * 회수 세트 (2026-07-22): 릴링으로 distM이 줄수록 채비 세트(retrieveGroup —
 *  찌 채비 = 찌+목줄+봉돌+미끼 / 루어 = 루어 단독)가 easeOutCubic으로 화면
 *  중앙~하단 중간 앵커까지 커지며(최대 ×2) 다가온다. 원줄(초릿대→세트 top)은
 *  컨테이너 밖에서 매 프레임 재드로우. 파이트 제압(dragIn) 물고기는 세트에 편입.
 *
 * 조작: H = 뒷줄견제 · C/밑밥칸 클릭 = 밑밥 투척(투척점 커서 스냅) ·
 *        좌클릭 유지 = (파이팅) 릴링 · SPACE = 결과 확인 후 필드 복귀 ·
 *        ESC/그만하기 = 필드 복귀 (stop + resume)
 *  155차 — **결과가 나오면 성공·실패를 가리지 않고 탑다운으로 돌아간다.** 같은 자리에서 곧바로
 *        다시 캐스팅되어 있는 상태(구 SPACE 재캐스팅)는 "던진 적이 없는 것처럼" 느껴져 폐기했다.
 *        다음 캐스팅은 탑다운에서 조준해 다시 시작한다(채비 고정은 U 창 우측 하단).
 */

import { HomeStore } from '../store/HomeStore.js';
import Phaser from 'phaser';
import { softBottomKindAt } from '@tra/core';   // 378차 — 바닥 질 셋
import { isNightNow as isNightNowKst, kstHourFloat } from '@tra/core';
import { presenceBiteRate } from '@tra/core';
import {
  blindSideStain,
  createUnderwaterRig, stepUnderwater, isHoldState, computeSinkRate, SinkBodyType,
  UnderwaterRigState, RigPhysicsParams, TideVector,
  LineTensionPhysics, BiteProbabilityEngine,
  ChumParcel, stepChum, maxChumSync, isChumExpired, chumAlpha01, spawnFish, SpawnedFish, FightingPhase, calculateTideInfo, getBaitAffinity, candidateCount, BaitKey, SpawnContext, earthwormSeaFade,
  speciesBiteReadiness, rollSchoolHookup, schoolKitMult, SCHOOL_FIGHT_MULT, type SchoolCount,
  FLASHER_ONLY_BITE_MULT, FLASHER_TARGET_SPECIES,
  getAreaSnagRiskMult,
  BiteSequenceEngine, TidalCurrentEngine, TidalInfluence,
  SeabedProfile, kstParts,
  LureSpec, LureSinkProfile, getLureSinkProfile, jigHeadWeightById, lureBodyType,
  computeFeedingActivity, feedingRegionProfileOf, FeedingActivityResult,
  tideFlowStateAt, tideFlowSizeBias, type TideFlowState,
  tideRegionK, tideRegionFlowK, tideFlow01, tideWaterLevel01, regionalSizeBias,
  chumBankDeposit, chumBankRelease, chumBandSigmaMult,
  CHUM_SCOOPS, CHUM_SYNC_GLOW, pickChumScoop, chumChargeOf, chumThrowDistance, chumThrowPlan, chumParcelFromPiece, anglerDexterity, CHUM_BASE_STRENGTH, type ChumThrowResult, newZakoSwarm, stepZakoSwarm, zakoStealHazard, zakoPresence, type ZakoSwarm, surfSinkerTide, lureKindTideMult, holeWaterLevelMult, holeSurge,
  getMovementProfile, fightBurstMult, fightBodyFormOf, fishRarity, encumbranceOf, haulFeeWon, fightEscapeScale, fightSubdueBonusCap, fishImageSizeScale,
  TUNING,
  computeCastWeather, rodFitsHole,
  type CastWeatherEffect,
  initSpool, stepSpool, driftPullKg, type SpoolState,
  GEAR_FAULTS, GEAR_REF_PRICE, ROD_OVERLOAD_SNAP, FLOAT_BUOYANCY_AFTER_CASTS,
  gearFaultChance, rodMaxCasts, wearFactor, gearBiteMult, gearCastLineWearMult, type GearFaultId,
  type HoleSpotInfo, type StorySpotKind,
  rollLandingDrop, FOOTING_LABEL, type FootingKind, type LandingDropResult,
  FISH_DATABASE,
} from '@tra/core';
import {
  reelGearK, reelCmPerTurn, hooksetDragMult,
} from '@tra/core';
import {
  playSplash, playHookMiss, playReelTick, playLineSnap,
  playCatchFanfare, playRelease, playBailClick, playDragClick,
} from '../audio/Sfx.js';
import { reelDragKgNow, stepReelDrag, reelDragView, lineCapNowKg } from '../store/ReelDrag.js';
import { setAmbience } from '../audio/Ambience.js';
import { playMusic } from '../audio/Music.js';
import { weatherSoundLevels } from '../audio/WeatherSound.js';
import {
  snagDragChance, sinkerHoldsBottom, snagProximity,
  type SnagRigKind, type SinkerHoldResult, type ParkedRigSnapshot, type ParkedRodPhase, type ParkedRodEvent,
} from '@tra/core';
// 273차 — 원줄 · 목줄 내구도: 던지기 · 바닥 끌림 · 파이팅 피로 · 랜딩 충격 · 밑걸림 당김이 묶인 줄에 쌓인다
import {
  castWear, fightFatigueWear, lineTensionRatioOf, landingShockWear, snagPullWear, bottomDragWear, lineWearStage, LINE_WEAR_STAGE_ORDER, LINE_ROLE_KO,
  type LineRole, type LineWearStage,
} from '@tra/core';
import { GameState } from '../store/GameState.js';
import { KarmaStore } from '../store/KarmaStore.js';   // 356 C — 보이지 않는 운
import { TitleStore } from '../store/TitleStore.js';
import { StoryStore } from '../store/StoryStore.js';
import { pumpTitleBanners } from '../ui/TitleBanner.js';
import { pumpTideFlow, queueTideLoreNote } from '../ui/TideFlowNotifier.js';
import { pumpMillReady } from '../ui/MillNotifier.js';
import { TideLoreStore } from '../store/TideLoreStore.js';
import { baitKeyOf } from '../store/RigParts.js';
import { InventoryStore, RigStepKey, CARD_RIG_INFO, netReachFromName, type InvItem } from '../store/InventoryStore.js';
import { CoolerStore, COOLER_CAPACITY, CHUM_THROW_COST, type CoolerFishInput } from '../store/CoolerStore.js';
import { LedgerStore } from '../store/LedgerStore.js';
import { ExternalDataStore } from '../store/ExternalDataStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { applyScreenFixed } from '../ui/DraggablePanel.js';
import { cvCss } from '../ui/ColorAssist.js';
import { LIVE_WELLS, liveCount } from '@tra/core';   // 410 살림통
import { LiveWellPanel } from '../ui/LiveWellPanel.js';
import { LIVE_PUT_WHY, LiveWellStore } from '../store/LiveWellStore.js';
import { liveTargets, putLive, stowCatch } from '../store/CatchTransfer.js';
import { CoolerPanel } from '../ui/CoolerPanel.js';
import { CoolerSwapPanel } from '../ui/CoolerSwapPanel.js';
import { ConfirmDialog } from '../ui/Dialogs.js';
import { MailboxStore } from '../store/MailboxStore.js';   // 324차 — 큰 고기 용달(집 앞 우편함)
import { InventoryPanel } from '../ui/InventoryPanel.js';
import { ItemDetailPanel } from '../ui/ItemDetailPanel.js';
import { GuidePanel } from '../ui/GuidePanel.js';
import { GuideTour, maybeStartTour } from '../ui/GuideTour.js';
import { GuideCatKey } from '../data/GuideContent.js';
import { resolveFishTexture } from '../data/FishTextures.js';
import { fadeOutThen } from './SceneFade.js';
import { playSfx } from '../audio/SfxBank.js';
import { worldLabelStyle, WORLD_LABEL_WARN } from '../ui/WorldLabel.js';
import { Fp3dLayer, fp3dWeatherOf } from '../fp3d/Fp3dLayer.js';   // 373 화면 전체 = 3D 엔진
import type { Fp3dEndInfo, Fp3dGameFish, Fp3dShape, Fp3dScreen, Fp3dSnagInfo, Fp3dDrift, Fp3dDriftOut } from '../fp3d/fp3dEngine.mjs';
import { RodHolderWindows } from './field/RodHolderWindows.js';
import type { ParkRequest } from './field/RodHolderSystem.js';
import { BOAT_PASS_KO, type FpTrafficBoat } from './field/BoatTraffic.js';   // 398 배와 낚시 줄
import { loadSettings } from './SettingsScene.js';
import { t } from '../i18n/I18n.js';
import { isGod } from '../dev/DevMode.js';
import { rollSecondWind, lineHoOf, reelLineCapacityM, reelRetrieveMps, type SecondWindPlan, type FightStatus, type RigLossCause } from '@tra/core';
import { landingNetSpecOf, gaffSpecOf, hoopRatedKg, netPoleBreakChance, netTearChance, NET_TORN_SLIP_CHANCE, type GaffMark } from '@tra/core';   // 373 C
import type { Fp3dStage } from '@tra/core';
import { injuryStatusOf, rodDropBreaksTip, FRACTURE_NO_FISHING_KO, BLEED_FIGHT_EXTRA_HP_PER_MIN, FP_LOW_HP_LINES } from '@tra/core';   // 373 E 다친 몸 · 체력 · 대 놓침
import { fishPersonaOf, hookPosOf, fp3dShoeOf, TETRAPOD_PATROL_P, gaffUndersizePatrolChance, soakDurationMs, enforcementFineWon, getRegionById, calculateTideInfo as calcTide373d } from '@tra/core';   // 373 D
import { FpCatchShow, type CatchCheer, type CatchChoice, type CatchRecordRow } from '../fp3d/FpCatchShow.js';
import { catchStampOf, sizeWordKo, type CatchMark } from '@tra/core';
import { TownNewsStore } from '../store/TownNewsStore.js';
import { FpBelt, FpGuideLine, FpFightRing, FpLineCounter, showFpMissed, makeKeyChip, type BeltSlotState, type FpLostItem } from '../fp3d/FpHud.js';
import { DRAG_ADVISED_LINE_FRAC } from '@tra/core';   // 374 E2 권하는 드랙
import { driftBiteMult, regionTideFlowOf, lineDiaMmOf } from '@tra/core';   // 383 흘림 물리 — 입질 배율 · 예보 기울기 · 지역 조류 · 원줄 굵기
import { TideForecastStore } from '../store/TideForecastStore.js';
import { PauseMenu } from '../ui/PauseMenu.js';
import { outfitWithGear } from '../data/EquipOutfit.js';
import { shakeScreen } from '../ui/ScreenShake.js';

export interface FirstPersonFishingInit {
  /** 362 — 필드 착수에서 풍덩을 이미 울렸다(1인칭을 열며 다시 울리지 않는다) */
  splashed?: boolean;
  /** 착수 지점 바닥 수심 Z_max (m) */
  zMaxM: number;
  /** 캐스팅 실거리 (m) — 수면 거리 표시 */
  castDistanceM: number;
  /** 여 밭 배치 시드 (착수 타일 해시) */
  reefSeed: number;
  /** 지역 ID */
  region: string;
  /** 383 데이터 지역(조석 예보 지점 · 지역 조류) — 없으면 계산 물때 */
  dataRegion?: string;
  /** 캐릭터가 서 있는 지면 종류 (지도 지형 기반 전경) */
  shoreKind?: 'sand' | 'grass' | 'gravel';
  /**
   * 탑다운 필드 이벤트(보일링/스쿨링) 착수 보너스 —
   * 착수점이 이벤트 패치와 겹칠 때 RegionFieldScene이 산출해 전달.
   */
  fieldEvent?: {
    kind: 'boiling' | 'schooling';
    /** 입질 확률 배율 (보일링 중심 직격은 1 미만 페널티) */
    biteMult: number;
    /** 이벤트 어종 가중 (스폰 오라클 speciesWeightBias에 병합) */
    speciesBias?: Record<string, number>;
    /** 보일링 히트 — 회유어 크기 tier 상향 */
    tierBoost?: boolean;
    /** HUD 안내 라벨 */
    label: string;
  };
  /**
   * 149차 — 구멍치기(테트라포드·사석 틈). 값이 있으면 **캐스팅이 아니라 발밑 수직 낚시**다:
   * 수면 거리 1~2m 고정 · 구멍 수심이 Z_max · 밑걸림 배율 상승 · 구멍 어종 가중.
   */
  hole?: HoleSpotInfo;
  /**
   * 149차 — 어획 장소 종류. 퀘스트 목표의 "방파제에서 낚기" 조건을 실제로 판정하는 값이다
   * (탑다운이 플레이어가 선 지형에서 산출해 넘긴다). 구멍치기는 `hole`.
   */
  spotKind?: StorySpotKind;
  /** 196차 — 캐릭터가 선 발판(랜딩 높이) — 없으면 안벽 취급 */
  footing?: FootingKind;
  /** 196차 — 물때 높이 보정(m · 간조 +) */
  tideLiftM?: number;
  /**
   * 207차 — 거치대에서 다시 잡았다: 걸어 둔 채비를 그대로 돌려 놓는다(캐스팅 · 침강 연출 없이).
   * `phase` 'bite'면 초릿대가 움직이는 중 — 바로 입질 시퀀스로, 'snagged'면 걸린 채로 시작한다.
   */
  parked?: { rig: ParkedRigSnapshot; phase: ParkedRodPhase };
  /**
   * 371(6) 필드 착수에서 넘긴 줄 상태 — 던진 물리(core `CastFlightSim`)가 착수 순간 스풀에서 내보낸 줄(m) ·
   * 엉킴(찌 채비 두 몸이 감김 · 베이트 백래시). 줄은 이 길이를 이어 쓴다(옛: 던진 거리로 스풀을 새로 만들었다).
   */
  castLine?: { lineOutM: number; tangled: boolean };
  /** 371(6) 착수 뒤 베일(베이트 릴은 클러치)이 열린 채로 시작한다 — 던질 때 열었으니. 핸들을 처음 돌리면 닫힌다 */
  bailOpen?: boolean;
  /** 373 그 자리 3D 무대(필드가 지도에서 잘라 넘긴다 — core `buildFp3dStage`) */
  stage?: Fp3dStage;
  /**
   * 375 기다림 창 — 찌 · 원투(봉돌) 채비는 착수 뒤 탑다운에 남는다(사용자 결정 「탑다운 + 작은 창」).
   * 이 씬은 보이지 않은 채(입력 · 엔진 소리 끔) 기다림(조류 · 침강 · 입질)만 굴리고, 필드가 3D 화면 텍스처를 잘라 작은 창에 보인다.
   * 필드에서 챔질해 걸리거나 창을 누르면 `expandFromWindow`로 화면 전체 1인칭이 된다.
   */
  windowed?: boolean;
}

/** 373 B — 처음 세 번 싸움은 도움 보조를 꺼도 한마디 안내가 나온다(사용자 결정) */
const FP3D_FIGHT_FLAGS = ['fp3d.fight1', 'fp3d.fight2', 'fp3d.fight3'] as const;
/** 잃은 것 한 줄(없으면 빈 글) */
const lostLine = (lost: string[]): string => (lost.length ? `\n손실: ${lost.join(', ')}` : '');

/** 207차 — 봉돌이 구르지 않는 기본값 */
const SINKER_HOLDS: SinkerHoldResult = { rolling: false, cause: 'none', shorewardMps: 0 };

type FpState = 'drift' | 'fighting' | 'result';

/** 어획 결정/안내 패널 버튼 정의 */
interface DecisionButton {
  label: string;
  fill: number;
  stroke: number;
  color: string;
  onClick: () => void;
  /** 비활성 (회색 렌더 + 클릭 시 disabledHint 안내) */
  disabled?: boolean;
  disabledHint?: string;
}

// ── 화면 상수 ──────────────────────────────────────
const PX_PER_M_X = 24;
/** 뒷줄견제(H) 시 속채비(목줄·미끼)가 조류 방향(하류)으로 펴지는 최대 거리 계수 (m per m/s, 정렬도 가중) */
const SUBRIG_EXTEND_K = 7;
/** 홈타운(집 앞 바다) 어획 규제 어종 — 볼락류 4종 + 보리멸 (초보 구역) */
const HOMETOWN_SPECIES = [
  'black_rockfish', 'golden_rockfish',
  'blue_rockfish', 'red_snapper_rockfish', 'northern_whiting',
];
/** 정면뷰 뷰 중심이 찌를 따라가지 않고 캐스터를 기준으로 유지할 화면 여백(px) — 이보다 밖으로 나가면 그만큼만 팬 */
const VIEW_EDGE_MARGIN = 220;
/**
 * 랜딩/회수 완료(result) 후 남은 수면 거리를 발앞으로 당겨 붙이는 속도(m/s).
 * 랜딩 판정이 발앞 3m에서 나기 때문에, 그대로 두면 거리축 마커가 캐릭터 아이콘에
 * 닿지 않은 채 멈춘다 (119차 ④-2).
 */
const LANDED_PULL_MPS = 6;

/**
 * 회수 수렴 앵커/최대 배율/투척점 수 등 튜닝 스칼라는 TUNING(core 단일 소스)에서
 * 매 프레임 읽는다 — dev 튜닝 패널(F8)의 슬라이더 변경이 리빌드 없이 반영된다.
 * 거리→크기·투명도 규칙 (FP_CAST_RETRIEVE_SPEC):
 *  approach = 1 − distM/castDist, vp = easeOutCubic(approach) (0 착수 ~ 1 = 70% 지점)
 *  anchorY  = GAME_HEIGHT × TUNING.retrieve.anchorYRatio (기본 0.70)
 *  scale    = castScaleMin × (1 + vp·(growFactor − 1))    (착수 최소 → 최대 ×2)
 *  수중 채비 α = vp (착수 시 숨김 → 접근할수록 불투명), 원줄 α = 채비α × 0.5
 */

// ── 연속 보간 헬퍼 (FP_FLOAT_RIG_DEPTH_SPEC §7 — 분기점 급전환 금지) ──────

// 어종 → 실사 픽셀 생선 이미지 텍스처 해소 (공용 모듈 — 인벤토리 폴백과 동일 소스)

/** 마리 앞에 붙는 수 */
const COUNT_KO = ['한', '두', '세', '네', '다섯'];

export class FirstPersonFishingScene extends Phaser.Scene {
  private cfg!: FirstPersonFishingInit;
  private fpState: FpState = 'drift';

  // 물리 모듈
  private rig!: UnderwaterRigState;
  private rigParams!: RigPhysicsParams;
  private lineTension!: LineTensionPhysics;
  private biteEngine!: BiteProbabilityEngine;

  // ── 밑밥 3D 파슬 (좌우 X · 원근거리 D · 수심 Z — core stepChum 구동) ──
  private chumParcels: (ChumParcel & { id: number })[] = [];
  // ── 405 밑밥 3D — C 누르는 동안 조준 · 떼면 빈 손이 주걱으로 던진다 · 물에 닿으면 덩이가 생긴다 · 잡어 떼 ──
  private chumAiming = false;
  /** 406 C를 누른 시간(초) */
  private chumHoldSec = 0;
  /** 던졌지만 아직 날아가는 덩이(남은 초) — 물에 닿으면 `chumParcels`로 */
  private chumPending: { leftSec: number; parcel: ChumParcel & { id: number } }[] = [];
  private chumNextId = 1;
  private zako: ZakoSwarm = newZakoSwarm();
  /** 이번 틱 미끼의 밑밥 동조율 — 찌 둘레 빛 */
  private chumSyncNow = 0;
  private fight: FightingPhase | null = null;
  /**
   * 324차 — 되살아남(사용자 「큰 개체들은 제압 뒤 … 갑자기 다시 힘을 쓰면서 살아나서 쳐박기, 횡이동 등 액션을 할 수도 있어. (실제로도 그럼)」).
   * 끌어오기를 시작할 때 굴린 계획(없으면 null) · 이 싸움에서 되살아난 횟수 · 예고 남은 시간(초).
   */
  /** 211차 — 릴 딸깍 누적(감은 m) · 드랙 지지직 간격 */
  private reelSoundAccM = 0;

  /**
   * 211차 — 감은 길이로 릴 딸깍을 낸다. 핸들 ¼바퀴(한 바퀴 감기 ÷ 4)마다 한 번 —
   * 하이기어 릴은 같은 속도에 핸들이 덜 돌고, 무거운 고기는 감기 자체가 느려 딸깍이 드문드문해진다.
   */
  private tickReelSound(dt: number, mps: number, load01: number): void {
    if (mps <= 0) return;
    const spec = InventoryStore.reelSpec;
    const quarterM = (spec ? reelCmPerTurn(spec) : 78) / 100 / 4;
    this.reelSoundAccM += mps * dt;
    let n = 0;
    while (this.reelSoundAccM >= quarterM && n < 3) { this.reelSoundAccM -= quarterM; n++; playReelTick(load01); }
    if (this.reelSoundAccM > quarterM) this.reelSoundAccM = 0;
  }
  private hookedFish: SpawnedFish | null = null;

  private zLimitM = 5;
  /** 이번 출조의 날씨 계수 (127차) — 강수 유속·밑걸림 배율 소비 */
  private castWx!: CastWeatherEffect;
  private tideBase = 0.3;
  private viewCenterX = 0;

  // ── 입질 시퀀스 / 챔질 (2026-07-17 — 자동 파이팅 진입 대체) ──
  private biteSeq = new BiteSequenceEngine();

  /** 피딩타임 활성도 (계절 시간창×조류×날씨 — 60초 주기 갱신, 입질 확률 공통 배율) */
  private feeding: FeedingActivityResult = {
    activity: 1, seasonWindow: 1, tideFactor: 1, weatherFactor: 1, label: '보통',
  };
  /** 입질 시퀀스 대상 물고기 (챔질 성공 시 hookedFish로 승격) */
  private pendingFish: SpawnedFish | null = null;
  /**
   * 195차 무리 걸림 — 입질 때 정해 둔, 같은 입질에 함께 물린 개체(문 바늘 외)와 그 바늘(미끼 칸 순번).
   * 챔질하면 `school*`로 옮겨 파이트를 무겁게 하고, **낚아 올리기 전까지 화면에 드러내지 않는다**.
   */
  private pendingSchool: SpawnedFish[] = [];
  private pendingSchoolHooks: number[] = [];
  private pendingBittenHook: number | null = null;
  private schoolExtras: SpawnedFish[] = [];
  private schoolHooks: number[] = [];
  private bittenHook: number | null = null;
  /** 파이트 난이도 배율 — 힘·무게·체력 (한 마리 1 · 두 마리 1.2 · 세 마리 1.5) */
  private schoolMult = 1;
  /** dev — 다음 입질의 마릿수 강제(하네스) */
  devSchoolForce: SchoolCount | null = null;
  /** 낚싯대 화면 위치 (설정 연동 — 화면 중앙 기준 좌/우) */
  /** 찌 잠김 깊이 (m) — 입질 단계별 0.05/0.10/0.25 */
  private floatSinkM = 0;
  /** 렌더용 찌 잠김(부드러운 보간) — 입질 dip/복귀를 급전환 없이 표현 (챔질 놓침 후 원래대로 떠오름) */
  private floatSinkVisM = 0;
  /** 원투(찌 없이 도래 직결) 모드 — 찌 없이 초릿대 끝으로 입질 판단 */
  private surfMode = false;

  /**
   * 완전 제압(subdue 100 또는 피로 SPENT) 후 끌어오기 모드 — 저항이 멈추고 릴링만 남는다.
   * 132차: 거리 물리는 파이트와 동일(같은 회수 속도 식)하고, 도주분만 사라진다.
   */
  private dragInMode = false;
  /** 물고기 횡 오프셋 (m, + = 우) — 수평뷰 좌우/정면뷰 무대 x의 정본 */
  private fleeLatM = 0;
  /**
   * 수평면 도주각 (rad, 0 = **플레이어 반대쪽 정면**). 저항은 언제나 유저 반대쪽이므로
   * 이 각은 ±90° 안에서만 움직인다 — 수평뷰의 "왼쪽 / 가운데 위 / 오른쪽"(사용자 요구 2).
   */
  /** 파이트 경과 (게임 시간 초) — 챔질~랜딩. 결과 안내 표기 + 하네스 타이밍 측정 */
  private fightElapsedSec = 0;
  /** 136차 — 줄 주기 슬랙 경고 (바늘 빠짐까지 남은 시간) */
  private slackWarnText!: Phaser.GameObjects.Text;
  /** 루어 모드 (rigMode === 'lure') — 찌 없이 루어 자체 침강/리트리브 */
  private lureMode = false;
  /** 장착 루어 스펙 (루어 모드일 때) */
  private lureSpec?: LureSpec;
  /** 루어 침강 프로파일 (sinkType/sinkRate/dive) */
  private lureSink?: LureSinkProfile;
  private rigSwept = false;
  /** 루어 액션 반응형 입질 배율 (방치 0.15 ~ 트위칭 3.0, 지깅 보정) — 게이지 표기용 */
  private lureActionMult = 1;
  /** 289차 — 존재 가중의 입질 빈도 배율(마지막 프레임 값 · 하네스 · 디버그) */
  private presenceRate = 1;
  /** 입질 유도용 연속 릴링 시간 (초) — 1~2단계 중 1초 릴링 시 provoke */
  private provokeReelT = 0;

  // ── 조류 (TidalCurrentEngine) ──
  private tidal!: TidalCurrentEngine;
  /** 수면 거리 (m) — 반탄류로 늘고 릴링으로 준다 */
  private distM = 0;

  // ── 해저 지형 프로필 (거리 연속 — 지형 지도/실측 수심/밑걸림 위험도 연동) ──
  private seabed!: SeabedProfile;
  /** 뒷줄견제 홀드 앵커 수심 (H 누른 순간 -0.2m 지점, 떼면 null) */
  private holdAnchorZ: number | null = null;

  // ── 136차 스풀·베일 (전유동/흘림 · 줄 주기) ──
  /** 스풀에서 풀려나간 원줄 길이 — 채비 위치를 구속하는 실제 상태 */
  private spool: SpoolState = { lineOutM: 0 };
  /** R 홀드 = 베일 개방 */
  /**
   * 371(6) 베일(베이트 릴은 클러치)이 열려 있나 — R 한 번 = 열기 / 다시 = 닫기(사용자 결정 「전환」).
   * 핸들을 처음 돌리면 저절로 닫힌다(실제 스피닝 릴). 착수 뒤에는 열린 채로 시작한다(`cfg.bailOpen`).
   */
  private bailOpen = false;
  /** 371(6) 던진 채비가 엉켰다(착수 물리) — 입질이 확 준다 */
  private castTangled = false;
  /** 371(6) 드랙 · 베일 가리킴을 이번 판에 물었나(본 적 있으면 `maybeStartTour`가 건너뛴다) */
  private dragTourAsked = false;
  /** 371(6) 휠을 돌린 횟수(가리킴 「직접 해 보기」 판정) */
  private wheelTurns = 0;
  /** 371(6) 릴 앞 드랙 노브 화면 자리(노브 게이지가 이 옆에 뜬다 — 화면 끝 상수가 아니라 릴에 붙는다) */
  private reelKnobPos: { x: number; y: number } | null = null;
  private spoolWarnedAt = 0;
  /** 베일 변형 고장 — 닫아도 줄이 샌다 (내구도 시스템 연동) */
  private bailBent = false;
  /** 과방출(백래시) 누적 시간 — 원줄 꼬임 고장 판정의 입력 */
  private spoolOverrunT = 0;
  /** 장비 마모·고장 판정은 출조 1사이클에 한 번만 */
  private wearRolled = false;

  private lastTidal: TidalInfluence | null = null;

  // ── 리프트/루어 액션 상태 ──
  /** 채비 자세 (우측 모식도 애니메이션) */
  private rigPose: 'idle' | 'lift' | 'fall' | 'retrieve' | 'twitch' | 'hop' = 'idle';
  private poseTimer = 0;
  private twitchCooldown = 0;
  private lastTapAt = 0;
  private pointerDownAt = 0;
  /** 파이팅 과부하 릴링 (텐션 한계에서 무리한 입력) 누적 */
  /** 273차 — 이번 낚시에서 알린 줄 마모 단계(역할별 — 오르는 쪽만 한 번씩) */
  private lineWearNoticed: Record<LineRole, LineWearStage> = { main: 'fresh', leader: 'fresh' };

  // ── 가이드/이펙트 (2026-07-23 — 통합 가이드 허브로 일원화) ──
  /** 통합 가이드 허브 (파이트·회수·밑밥·회뜨기 — GuidePanel, 구 텍스트 가이드 대체) */
  private guideHub?: GuidePanel;
  /** 입질 단계 전환 감지용 (이펙트 1회 발동) */
  private prevStage: number | null = null;
  /** 조류 존 전환 감지용 (토스트 1회) */
  private prevZone: string | null = null;

  // 입력
  private hKey!: Phaser.Input.Keyboard.Key;
  private upKey!: Phaser.Input.Keyboard.Key;
  private reeling = false;

  /**
   * 회수 세트 컨테이너 — 로드팁 아래 물리 채비를 한 덩어리로 (모드별 구성):
   *  찌 채비 = 찌+목줄+봉돌+미끼(+제압 물고기) / 루어 = 루어(+물고기, 찌 없음).
   * scale/pos/alpha는 이 컨테이너에만 적용 — 원줄(초릿대→세트 top)은 컨테이너
   * 밖(renderRod)에서 매 프레임 재드로우 (scale로 굵기·길이가 왜곡되지 않게 분리).
   */
  /** 착수 침강 카메오 시작 시각 — -1 = 착수 직후 시작 대기 / 0 = 종료·취소 */
  private sinkCameoStart = -1;
  /**
   * 구멍찌 완전 잠김 래치 — 입질 3단계 진입 또는 파이팅 시작 시 true.
   * 래치 중 구멍찌는 숨김 유지, 회수 후반(appearFrom~1)에 수면 위로 떠오르며 재등장.
   */

  // UI
  private uiG!: Phaser.GameObjects.Graphics;
  private stateText!: Phaser.GameObjects.Text;
  private patternText!: Phaser.GameObjects.Text;
  /** 어창(쿨러) 3x3 팝업 — 열림 중 낚시 입력 차단 */
  private coolerPanel?: CoolerPanel | LiveWellPanel;
  private wellTickMs = 0;
  /** 인벤토리 팝업 (I 토글) — 쿨러 드래그 이송의 대상. 열림 중 낚시 입력 차단 */
  private invPanel?: InventoryPanel;
  /** 인벤토리에서 연 아이템 상세 팝업 */
  private fpDetailPanel?: ItemDetailPanel;
  private resultContainer?: Phaser.GameObjects.Container;

  /** 이번 세션 어획 목록 */
  private sessionCatch: string[] = [];

  constructor() {
    super({ key: 'FirstPersonFishingScene' });
  }

  init(data: FirstPersonFishingInit): void {
    this.cfg = data;
    this.windowed = !!data.windowed;   // 375 기다림 창
    this.fpState = 'drift';
    this.soakSec = 0;
    this.fight = null;

    this.hookedFish = null;
    this.pendingFish = null;
    this.pendingSchool = []; this.pendingSchoolHooks = []; this.pendingBittenHook = null;
    this.schoolExtras = []; this.schoolHooks = []; this.bittenHook = null; this.schoolMult = 1;
    this.reeling = false;
    this.viewCenterX = 0;
    this.sessionCatch = [];
    this.chumParcels = [];
    this.chumPending = []; this.chumAiming = false; this.zako = newZakoSwarm(); this.chumSyncNow = 0;


    this.sinkCameoStart = -1;

    this.resultContainer = undefined;
    this.biteSeq = new BiteSequenceEngine();
    InventoryStore.beginCast();   // 306차 — 새로 던진 채비: 물속 바늘에 미끼가 꿰여 있다




    this.floatSinkM = 0;
    this.floatSinkVisM = 0;
    this.distM = data.castDistanceM;
    this.spool = initSpool(data.castDistanceM, 0.3);
    // 371(6) 착수 물리가 내보낸 줄을 이어 쓴다(늘어진 줄 · 엉킴 그대로) · 베일은 열린 채
    //   늘어진 줄은 스풀 「넘침」(백래시 판정) 문턱 아래까지만 이어 받는다 — 착수 직후의 공중 배는 이미 물에 내려앉았다
    if (data.castLine && data.castLine.lineOutM > this.spool.lineOutM) this.spool.lineOutM = Math.min(data.castLine.lineOutM, this.spool.lineOutM + TUNING.spool.maxSlackM * 0.75);
    this.castTangled = !!data.castLine?.tangled;
    this.bailOpen = !!data.bailOpen && !data.parked && !data.hole;


    this.dragTourAsked = false; 
    // 371(6) 다시 들어올 때 지난 판의 그래픽을 쓰지 않는다(scene-transition)
    this.reelKnobPos = null;
    this.missedShown = false; this.lossSnap = null;   // 374 G1 — 씬 인스턴스는 다시 쓰인다
    // 136차 — 베일 휨 고장이면 닫아도 줄이 샌다 (유저가 이상을 눈치채는 단서)
    this.bailBent = InventoryStore.equippedReel?.fault === 'reel_bail';
    this.wearRolled = false;
    this.spoolOverrunT = 0;
    this.lastTidal = null;

    this.rigPose = 'idle';
    this.poseTimer = 0;
    this.twitchCooldown = 0;
    this.lastTapAt = 0;
    this.pointerDownAt = 0;
    this.lineWearNoticed = { main: lineWearStage(InventoryStore.lineWearOf('main')), leader: lineWearStage(InventoryStore.lineWearOf('leader')) };
    this.guideHub = undefined;
    this.prevStage = null;
    this.prevZone = null;
    this.holdAnchorZ = null;




  }

  create(): void {
    // dev 전용 — 하네스가 입질/파이팅을 강제할 수 있게 씬 인스턴스를 노출 (도움말 캡처·검증용, 117차)
    if (import.meta.env.DEV) (globalThis as unknown as { __FP?: unknown }).__FP = this;
    // 205차 — 씬 인스턴스는 재사용된다: 지역별 물때 캐시(동해 계수)·쌓인 밑밥은 캐스팅마다 새로
    this.tideNowCache = null; this.tideClock = null; this.chumBank = 0;
    // 206차 — 처음 진행하는 퀘스트에 낚싯대 어획 목표가 열려 있으면 밑걸림을 덜 낸다(QA — 퀘스트 원활 진행)
    this.snagQuestMult = StoryStore.firstRunRodObjectiveOpen() ? TUNING.snag.questFirstMult : 1;
    // 273차 — 던질 때마다 줄이 가이드를 지난다(합사가 가장 크게) · 이미 끊어지기 직전인 줄은 바로 일러 준다
    this.applyCastWear();
    // 211차 — 착수 풍덩(채비가 무거울수록 낮고 크게) · 바닷가 배경음
    this.reelSoundAccM = 0; 
    if (!this.cfg.splashed) playSplash(Math.min(1, InventoryStore.getRigTotalWeightG() / 120));
    // 375 기다림 창이면 필드의 곡 · 환경음이 그대로 흐른다(펼칠 때 바꾼다)
    if (!this.windowed) this.startFpSound();
    // 207차 — 끌림 거리 · 걸림 상태 · 봉돌 굴림도 캐스팅마다 새로
    this.dragPrev = null; this.snagStuck = null; this.windowParkFrames = -1; this.sinkerHold = SINKER_HOLDS;
    this.lastBiteProbPerSec = 0; this.lastSnagRisk = 1;

    // 면사매듭 제거(전유동) 시 Z_limit 무한 — 바닥까지 무한 침강
    this.zLimitM = InventoryStore.hasFloatStop ? InventoryStore.rigDepthLimitM : Number.POSITIVE_INFINITY;

    // 물때 기반 조류 속력 — 홈타운(집 앞 바다)은 실물때 데이터가 없으므로 물살을 랜덤화
    const tide = calculateTideInfo();
    const isHometown = this.cfg.region === 'hometown';
    const curStrength = isHometown ? Math.random() : tide.currentStrength;   // 0~1 랜덤

    // 127차 — 비 오는 날은 유속이 빨라지고 밑걸림·채비 손실이 잦다 (사용자 지시 3).
    //   같은 계수를 조류 세기·횡류·밑걸림 배율에 함께 먹인다.
    this.castWx = computeCastWeather({
      windSpeedMs: ExternalDataStore.getKmaWeather(this.cfg.region)?.windSpeedMs ?? 0,
      windFromDeg: ExternalDataStore.getKmaWeather(this.cfg.region)?.windDirectionDeg ?? 0,
      weatherKind: ExternalDataStore.getWeatherKind(this.cfg.region),
      rain1hMm: ExternalDataStore.getKmaWeather(this.cfg.region)?.rain1hMm,
      windComp: GameState.skillBonus('wind_comp'),
    });
    const rainCur = this.castWx.currentMult;
    // 204차 — 물때 흐름: 조류의 오르내림은 `tideClockHours()`(만조·간조 시각에 맞춘 시계)가 맡는다
    const flow = tideFlowStateAt();
    this.tideBase = (0.12 + curStrength * 0.5) * rainCur;

    // 조류 엔진 — 물때 세기/밀물썰물/횡류 방향, 존 경계는 캐스팅 거리 비례
    this.tidal = new TidalCurrentEngine({
      tideStrength: (0.5 + curStrength) * rainCur,
      isFloodTide: isHometown ? Math.random() < 0.5 : flow.direction === 'slack' ? flow.nextExtreme === 'high' : flow.direction === 'flood',
      crossSpeed: this.tideBase * (Math.random() < 0.5 ? 1 : -1),
      maxCastM: Math.max(12, this.cfg.castDistanceM * 1.15),
    });

    // 해저 지형 프로필 — 지형 지도 연동:
    //  시드 = 착수 타일 해시 / 원거리 수심 = 실측 Z_max / 암초 비율 = 낚시터 snagRisk
    //  (snagRiskMult low 0.6 → 암초 21% / mid 1.0 → 35% / high 1.6 → 56%)
    const snagMult = getAreaSnagRiskMult(GameState.currentSpotId) * this.castWx.snagMult
      * (this.cfg.hole?.snagRiskMult ?? 1);
    // 구멍치기는 바닥 전체가 블록이다 — 암초 비율 하한을 크게 올린다
    const rockRatio = this.cfg.hole
      ? Phaser.Math.Clamp(0.7 + (snagMult - 2) * 0.1, 0.6, 0.9)
      : Phaser.Math.Clamp(0.35 + (snagMult - 1) * 0.35, 0.15, 0.6);
    this.seabed = new SeabedProfile(
      this.cfg.reefSeed,
      this.cfg.zMaxM,
      Math.max(12, this.cfg.castDistanceM * 1.15 + 20),
      rockRatio,
      // 149차 — 구멍치기는 발앞이 곧 바닥이고 사방이 콘크리트 블록이다.
      //  (기본 프로필은 발앞을 얕게 깎아 2.2m 구멍이 0.8m로 그려졌다 — 실측으로 발견)
      this.cfg.hole ? { floorRatio: 0.94, alwaysRock: true } : {},
    );

    // 물리 초기화 (밑밥은 3D 파슬 배열 — init에서 리셋됨)
    this.rig = createUnderwaterRig(0);
    this.rigParams = this.computeRigParams();
    this.lineTension = new LineTensionPhysics();
    this.biteEngine = new BiteProbabilityEngine();

    // 피딩타임 활성도 — 60초 주기 갱신 (시간창/조류/날씨가 느리게 변하므로 충분)
    this.refreshFeedingActivity();
    this.time.addEvent({ delay: 60_000, loop: true, callback: () => this.refreshFeedingActivity() });

    // 371(2) 대를 쥔 손 = 장비창 손 칸(사용자 결정) · 릴 핸들은 늘 반대 손(대가 오른손이면 핸들은 왼쪽 — 같은 쪽이면 감을 수 없다).
    //   옛 설정 「낚싯대 위치」 · 「릴 핸들 위치」는 없앴다(필드 던지기 · 감기 자세와 한 규칙).


    // 채비 모드 판별 — 루어 모드 우선, 아니면 원투(찌 없이 도래 직결) 여부
    this.lureMode = InventoryStore.rigMode === 'lure';
    if (this.lureMode) {
      this.lureSpec = InventoryStore.getEquippedLureSpec();
      if (this.lureSpec) {
        this.lureSink = getLureSinkProfile(this.lureSpec, jigHeadWeightById(InventoryStore.jigHeadId));
      }
    }
    // 루어/원투 모두 찌 없이 초릿대 끝으로 입질 판단 (수면 찌 미표시)
    this.surfMode = this.lureMode || InventoryStore.isSurfRigReady();
    // 312차 — 찌가 없는 채비에는 면사매듭(찌멈춤) 한계가 없다. 위에서 찌 채비 설정(`hasFloatStop` 기본 참 · 5m)을 먼저 읽어
    //   원투 게이지 바닥에 노란 「매듭 한계선」을 긋고 디버그 줄에 「매듭 5m」를 찍었다(사용자 「채비가 바닥까지 내려가지 않네」의 한 원인)
    if (this.surfMode) this.zLimitM = Number.POSITIVE_INFINITY;

    // 373 — 화면 전체를 3D 엔진이 그린다(옛 2D 화면은 없앴다 — 사용자 결정). 싣는 동안은 검은 화면
    this.fp3d?.destroy();
    this.fp3d = new Fp3dLayer(this);
    this.events.once('shutdown', () => { this.fp3d?.destroy(); this.fp3d = undefined; });
    this.startFp3d();
    this.buildUi();

    // 입력
    this.hKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.H);
    this.upKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.UP);
    // ←/→ — 파이팅: 로드 스티어(+릴링 = 물고기 횡 견인) / 드리프트·착수: 채비 횡 이동 (홀드 폴링).
    // (구 드리프트 다트(keydown)는 폐기 — 홀드 기반 조류 연동 이동으로 대체. Task 7)
    // 136차 — R = 스풀(베일) 개방. 탑다운의 자전거 R과 씬이 다르므로 충돌 없음.
    //   371(6) 누르고 있기 → 한 번 누르면 열고 다시 누르면 닫는다(흘림 채비를 원하는 거리에서 멈추기 · 사용자 결정)
    this.input.keyboard!.on('keydown-R', (ev: KeyboardEvent) => {
      if (ev.repeat || this.guideHub || this.coolerPanel || this.invPanel) return;
      if (this.fpState !== 'drift' && this.fpState !== 'fighting') return;
      this.setBail(!this.bailOpen);
    });
    // 371(6) 마우스 휠 = 릴 드랙 노브(위로 굴리면 조이고 아래로 굴리면 푼다 · 싸움 중에도)
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.guideHub || this.coolerPanel || this.invPanel || this.fpPause || dy === 0) return;
      if (this.catchShow?.onWheel(dy)) return;   // 373 D 손 보이지 않기 — 고기를 굴려 본다
      this.turnDragKnob(dy < 0 ? 1 : -1);
    });
    // 405 C = 밑밥 — 누르는 동안 마우스가 물 위 조준 고리를 옮기고(대는 그대로), 떼면 빈 손이 주걱으로 던진다
    this.input.keyboard!.on('keydown-C', (ev: KeyboardEvent) => { if (!ev.repeat) this.beginChumAim(); });
    this.input.keyboard!.on('keyup-C', () => this.endChumAim(true));
    // 373 — 싸움 · 랜딩 조작은 3D 엔진의 것(뜰채 N · 갸프 K · 턱 잡기 G · Space · W/A/S/D · 발판 F)
    const FP3D_KEYS = new Set(['KeyN', 'KeyK', 'KeyG', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF']);
    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => {
      if (this.fpState !== 'fighting' || ev.repeat || !FP3D_KEYS.has(ev.code) || this.coolerPanel || this.invPanel || this.guideHub) return;
      if ((ev.code === 'KeyN' || ev.code === 'KeyK') && !this.landingKey(ev.code === 'KeyN' ? 'net' : 'gaff')) return;   // 373 C 없음 · 가방에서 꺼내는 중
      this.fp3d?.api?.key(ev.code, true);
    });
    this.input.keyboard!.on('keyup', (ev: KeyboardEvent) => { if (FP3D_KEYS.has(ev.code)) this.fp3d?.api?.key(ev.code, false); });
    this.input.keyboard!.on('keydown-I', () => this.toggleFpInventory());
    this.input.keyboard!.on('keydown-V', () => { if (this.coolerPanel instanceof LiveWellPanel) this.closeCoolerPanel(); else if (!this.invPanel && !this.guideHub && !this.fpPause && !this.catchShow) this.openWellPanel(); });   // 410
    this.input.keyboard!.on('keydown-ESC', () => {
      if (this.fpPause) { this.closeFpPause(); return; }   // 373 D
      // 198차 — 확인 창·쿨러 정리 창이 떠 있으면 ESC는 그 창만 닫는다(고기를 둔 채 필드로 나가지 않게)
      if (this.releaseConfirm) { this.releaseConfirm.destroy(); this.releaseConfirm = null; return; }
      if (this.quitConfirm) { this.quitConfirm.destroy(); this.quitConfirm = null; return; }
      if (this.coolerSwap?.active) { this.coolerSwap.onEsc(); return; }
      if (this.guideHub) { this.closeGuideHub(); return; }
      // 334차 — 가방이 띄운 확인 창 · 메뉴부터 접는다(가방만 닫히고 「정말 버리시겠습니까?」가 남지 않게)
      if (this.invPanel) { if (!this.invPanel.onEscIntercept()) this.closeFpInventory(); return; }
      if (this.coolerPanel) {
        // 199차 — 쿨러 창 안의 확인 창·메뉴·고르기부터 닫는다(창째 닫지 않는다)
        if (this.coolerPanel.onEscIntercept()) return;
        // 강제 방생 모드는 ESC로 닫을 수 없다 — 방생을 끝내야 진행
        if (!(this.coolerPanel instanceof CoolerPanel && this.coolerPanel.lockedOpen)) this.closeCoolerPanel();
        return;
      }
      if (this.ctrlHint) { this.hideControlsHint(); return; }
      // 373 D — ESC는 일시정지 메뉴(필드 · 집 · 가게와 같은 길 · 절대 규칙 16). 그만두기는 메뉴 안에서
      this.openFpPause();
    });
    // 373 D 일시정지 메뉴 · 기록지 키
    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => {
      if (this.fpPause) {
        if (ev.code === 'ArrowUp') this.fpPause.move(-1);
        else if (ev.code === 'ArrowDown') this.fpPause.move(1);
        else if (ev.code === 'Enter') this.fpPause.activate();
        return;
      }
      if (this.catchShow && !this.coolerSwap?.active && !this.releaseConfirm && !this.coolerPanel && !this.invPanel) this.catchShow.onKey(ev.code);
    });
    this.input.keyboard!.on('keydown-SPACE', () => {
      if (this.coolerPanel || this.invPanel || this.guideHub) return;
      // 196차 — 들어뽕 알림은 SPACE로 [확인] · 쿨러 정리 창이 떠 있으면 무시(고른 것을 날리지 않게)
      if (this.landingAlert) { this.landingAlert.close(); return; }
      if (this.coolerSwap?.active || this.releaseConfirm || GuideTour.active) return;
      // 155차 — 결과 화면에서 SPACE = 필드 복귀(재캐스팅 폐기)
      if (this.fpPause || (this.catchShow && this.catchShow.phase !== 'done')) return;   // 373 D 기록지를 고르기 전
      if (this.fpState === 'result' && this.resultContainer) this.exitToField();
    });
    // 우클릭 = 챔질 (입질 시퀀스 판정) / 좌클릭 = 릴링(홀드)·루어 액션(탭/더블탭)
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.guideHub || this.coolerPanel || this.invPanel) return;   // 가이드/어창/인벤 열림 중엔 낚시 입력 차단
      if (p.rightButtonDown()) { this.attemptHookset(); return; }
      if (p.leftButtonDown()) {
        // 어종 정보창(result) 상태에서 배경을 좌클릭하면 릴링 연출이 진행되던 버그 차단 (119차 ④-3)
        if (this.fpState === 'result') return;
        this.pointerDownAt = this.time.now;
        this.reeling = true;
      }
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.button !== 0) return;
      this.reeling = false;
      // 숏탭 판별 (220ms 미만) — 더블탭(350ms 내 재탭) = 트위칭/저킹, 단일 탭 = 호핑
      const heldMs = this.time.now - this.pointerDownAt;
      if (heldMs < 220 && this.fpState === 'drift') {
        if (this.time.now - this.lastTapAt < 350) {
          this.doTwitch(p.x < GAME_WIDTH / 2 ? -1 : 1);
          this.lastTapAt = 0;
        } else {
          this.lastTapAt = this.time.now;
          this.doHop();
        }
      }
    });

    // ── 가이드/이펙트 계층 (2026-07-19) ──

    // 199차 — 하단 조작 안내 띠(「우클릭 챔질 · 좌클릭 릴링 · …」)는 R11(창에 조작 안내 금지)로 지웠다.
    //   조작은 상황 가이드(회수·입질·파이트·밑밥 — 첫 상황에서 게임을 멈추고 연다)와 F1 가이드북이 알려 준다.
    // 373 C(2) — F1 · / · ? = 조작 보기(3D 화면 위 실제 물건을 가리키는 짧은 말 · 싸움을 멈추지 않는다).
    //   옛 가이드 책 단추 · 가이드 허브는 1인칭에서 쓰지 않는다(긴 읽을거리는 필드 F1 도움말 한 곳)
    this.input.keyboard!.addCapture('F1');
    this.input.keyboard!.on('keydown-F1', (e: KeyboardEvent) => { e.preventDefault?.(); this.showControlsHint(); });
    this.input.keyboard!.on('keydown-FORWARD_SLASH', () => this.showControlsHint());
    // 첫 진입 시 회수/조작 가이드 1회 자동 표시 (세이브 플래그 —
    // 구 텍스트 가이드를 본 레거시 유저(localStorage)는 건너뛴다)
    //   373 — 옛 2D 화면을 찍은 글 가이드라 3D 화면에서는 자동으로 열지 않는다(가리킴 안내로 다시 짠다)
    if (!this.fp3d && !GameState.getFlag('guideSeen.retrieve') && !localStorage.getItem('tra_fp_guide_seen')) {
      this.time.delayedCall(400, () => this.openTutorial('retrieve'));
    }

    // 375(2) 거치대 — 다시 잡은 대는 걸어 둔 채비 그대로. 펼친 화면에서는 다른 거치대가 위 가운데 창 줄로 보인다(필드와 같은 그림)
    this.parkRow = new RodHolderWindows(this, () => this.parkedHere(), 'fp', 60);
    if (this.cfg.parked) this.restoreParked(this.cfg.parked.rig, this.cfg.parked.phase);

    if (this.windowed) {
      // 375 기다림 창 — 보이지 않고 입력을 받지 않는다(필드가 걷기 · 가방 · 챔질을 받는다)
      this.scene.setVisible(false);
      this.input.enabled = false;
      this.input.keyboard!.enabled = false;
      this.setBail(false);   // 착수하고 베일을 닫고 기다린다(창에서는 R을 쓸 수 없다)
    } else this.cameras.main.fadeIn(320, 2, 12, 24);
  }

  /** 1인칭 곡 · 바닷가 환경음 */
  private startFpSound(): void {
    // 253차 — 비 · 바람 · 천둥도 기상 실데이터로(센 바람은 파도를 키운다)
    const w = weatherSoundLevels(this.cfg.region);
    setAmbience({ sea: Math.min(1, 0.9 * (1 + 0.2 * w.wind)), ...w });
    void playMusic('fishing');   // 261차 — 배경 음악: 기다림
  }

  // ═══════════════════════════════════════════════════
  // 375 기다림 창 — 필드가 부르는 것
  // ═══════════════════════════════════════════════════

  /** 지금 창 모드인가(필드가 창을 그릴지 정한다) */
  isWindowed(): boolean { return this.windowed; }

  /** 창에 비출 자리(엔진 화면 0~1) — 찌 채비는 찌, 원투는 초릿대. 엔진이 아직 없으면 null */
  windowFocus(): { p: [number, number]; size: [number, number]; bite: boolean; stage: number | null; reel: [number, number] | null } | null {
    const api = this.fp3d?.api;
    if (!api) return null;
    const scr = api.screen();
    // 원투 창 — 초릿대 끝이 화면 위쪽 1/3에 오도록 시선을 천천히 맞춘다(대를 세운 각은 그대로)
    if (this.surfMode && scr.tip) this.windowLookUp = Phaser.Math.Clamp(this.windowLookUp + (0.3 - scr.tip[1]) * 4, 0, 60);
    const p = (!this.surfMode && scr.float) ? scr.float : scr.tip;
    if (!p) return null;
    return { p, size: api.size(), bite: this.biteSeq.active, stage: this.prevStage ?? null, reel: scr.reel ?? null };
  }

  /** 필드에서 우클릭 — 챔질(걸리면 다음 프레임에 화면 전체로 펼친다) */
  windowStrike(): void {
    if (this.windowed && this.fpState === 'drift') this.attemptHookset();
  }

  /** 필드에서 걷기 → 「거두기」 — 채비를 감아 들이고 끝낸다(필드가 회수 그림을 잇는다) */
  windowRetrieve(): void {
    if (!this.windowed) return;
    this.biteSeq.reset();
    this.scene.stop();
  }

  /** 창 → 화면 전체 1인칭(챔질해 걸렸다 · 창을 눌렀다) — 필드는 멈추고 이 씬이 보인다 */
  expandFromWindow(): void {
    if (!this.windowed) return;
    this.windowed = false;
    this.scene.setVisible(true);
    this.input.enabled = true;
    this.input.keyboard!.enabled = true;
    this.cameras.main.fadeIn(180, 2, 12, 24);
    this.startFpSound();
    const api = this.fp3d?.api;
    if (api) {
      const st = loadSettings();
      api.sound(st.sfxOn !== false, st.sfxOn !== false ? st.sfxVolume : 0);
      if (this.fp3dSound) setAmbience({ sea: 0, rain: 0, wind: 0, thunder: weatherSoundLevels(this.cfg.region).thunder });
      this.fp3dPx = st.fp3dFinePx ? 1 : 2;
      api.setPx(this.fp3dPx);
    }
    this.scene.pause('RegionFieldScene');
    this.game.events.emit('fp-window-expanded');
  }

  // ═══════════════════════════════════════════════════
  // 온보딩 가이드 / 도움말 (첫 진입 튜토리얼 + F1 재열람)
  // ═══════════════════════════════════════════════════
  // ── 통합 가이드 허브 (파이트·회수·밑밥·회뜨기 — 데이터 구동 GuidePanel) ──

  private closeGuideHub(): void {
    const p = this.guideHub;
    if (!p) return;
    this.guideHub = undefined;
    p.destroy();
  }

  /**
   * 상황 튜토리얼(116차 — 테스터 피드백 2): 착수 직후 / **첫 입질 1단계 진입** / 첫 파이팅 / 첫 밑밥에
   * 게임을 멈추고(update가 guideHub로 정지) 그 상황 페이지만 띄운다. [계속하기]로 닫히면 재개.
   * 플래그는 "다시 표시하지 않기"가 켜진 채 닫혔을 때만 기록한다(기본 on).
   */
  private openTutorial(cat: GuideCatKey): void {
    if (this.guideHub) return;
    const panel = new GuidePanel(this, {
      initialCat: cat, tutorial: true,
      onTutorialDone: (dontShowAgain) => { if (dontShowAgain) GameState.setFlag(`guideSeen.${cat}`); },
      onClose: () => this.closeGuideHub(),
    });
    this.add.existing(panel);
    this.guideHub = panel;
  }



  // ═══════════════════════════════════════════════════
  // 챔질 (우클릭) — 입질 시퀀스 판정 → 성공 시에만 파이팅 진입
  // ═══════════════════════════════════════════════════
  private attemptHookset(): void {
    if (this.fpState !== 'drift') return;
    // 207차 — 걸린 채비를 채면 바닥이 버틸 뿐이다(381 A 풀기는 손동작 — 엔진)
    if (this.snagStuck) return;
    // 371(6) 베일이 열린 채 채면 먼저 베일을 닫느라 한 박자 늦고(늘어진 줄) · 드랙이 너무 풀렸으면 스풀이 돌아 바늘이 덜 박힌다
    const bailWasOpen = this.bailOpen;
    if (bailWasOpen) this.setBail(false);
    const r = this.biteSeq.attemptHook(GameState.skillBonus('hook_set'));   // 222차 — 「챔질 타이밍」
    if (r.reason === 'no_bite') {
      this.flashState(r.message);
      return;
    }
    if (r.success) {
      const keep = hooksetDragMult(this.currentDragKg(), lineCapNowKg()) * (bailWasOpen ? 0.5 : 1);
      if (keep < 1 && Math.random() > keep) {
        r.success = false;
        r.message = bailWasOpen ? '베일을 닫는 사이 줄이 늘어져 바늘이 박히지 않았습니다' : '드랙이 너무 풀려 챔질 힘이 바늘까지 가지 않았습니다';
      }
    }
    if (r.success && this.pendingFish) {
      this.enterFight();
    } else {
      // 챔질 실패 — 물고기는 떠난다. 루어는 소모되지 않고, 실미끼만 소모성.
      // 1단계(약은 입질) 실패는 60% 확률로 미끼가 살아남는다(가볍게 건드린 정도).
      this.pendingFish = null;

      this.floatSinkM = 0;
      // 챔질 실패 시에도 잠김 래치 해제 → 찌가 원래대로 다시 떠오른다 (floatSinkVisM 보간)

      let baitKept = false;
      if (InventoryStore.hookNeedsBait()) {
        if (r.stage === 1 && Math.random() < 0.6) baitKept = true;
        else InventoryStore.consumeRigItem('bait');
      }
      this.refreshCoolerUi();
      this.fpState = 'result';
      const tail = this.lureMode
        ? '\n\n루어는 그대로 회수했습니다. 3단계 입질에 챔질하세요.'
        : baitKept
          ? '\n\n미끼는 살아남았습니다. 3단계 입질에 챔질하세요.'
          : '\n\n물고기가 미끼를 뱉고 달아났습니다.\n초릿대가 크게 휘는 3단계 입질에 챔질하세요.';
      playHookMiss();   // 211차
      LedgerStore.lost('missed');
      this.showResultPanel('챔질 실패', `${r.message}${tail}`, '#ff9a6a');
    }
  }

  private wearNotice?: Phaser.GameObjects.Text;

  /** 챔질 성공 — 파이팅 돌입 (기존 자동 진입 로직 이관) */
  private enterFight(): void {
    const f = this.pendingFish!;
    this.hookedFish = f;
    this.pendingFish = null;
    // 195차 — 무리 걸림은 입질 때 정해졌다. 마릿수는 파이트의 무게로만 느껴진다(표시 없음)
    this.schoolExtras = this.pendingSchool;
    this.schoolHooks = this.pendingSchoolHooks;
    this.bittenHook = this.pendingBittenHook;
    this.pendingSchool = []; this.pendingSchoolHooks = []; this.pendingBittenHook = null;
    this.schoolMult = SCHOOL_FIGHT_MULT[(1 + this.schoolExtras.length) as SchoolCount] ?? 1;
    this.fpState = 'fighting';
    this.events.emit('Biting');

    // 챔질 순간 미끼 1개 소모 (루어는 닳지 않음)
    if (InventoryStore.hookNeedsBait()) InventoryStore.consumeRigItem('bait');
    this.refreshCoolerUi();

    // 116차 — 물리 텐션: 체중 × 어종군 순간가속 ÷ 라인 인장강도(원줄·목줄 약한 쪽).
    //   목줄이 없는 채비(구세이브 등)는 3kg(1.5호급)로 간주 — 텐션 게이지 분모가 0이 되지 않게.
    const lineCap = (InventoryStore.lineCapacityKg() ?? 3) * TitleStore.modifiers().lineMult   // 203차 — 타이틀 줄 강도
      * GameState.skillMult('line_strength');   // 222차 — 「라인 관리」
    // 373 — 싸움 생성 값은 게임 규칙 그대로 만들고, 싸움 · 랜딩은 3D 엔진이 굴린다(같은 core FightingPhase)
    const fightOpts = {
      powerFactor: f.powerFactor * this.schoolMult,
      tackleA: this.computeTackleA(),
      patternWeights: f.fight.patternWeights,
      intervalMult: f.fight.intervalMult,
      mouthFragility: f.fight.mouthFragility,
      weightKg: f.weightG / 1000 * this.schoolMult,
      // 324 — 체급 보정(기준 체장보다 큰 참치 · 새치는 체중 대비 순간 힘이 준다)
      burstMult: fightBurstMult(f.speciesId, f.lengthCm),
      // 324 — 큰 고기는 싸움이 길다. 초당 탈출 확률을 지치는 시간만큼 낮춘다(방어 90cm급까지는 그대로 0.05)
      baseEscapePerSec: 0.05 * fightEscapeScale(f.speciesId, f.weightG / 1000 * this.schoolMult),
      // 324 — 큰 고기는 대응만으로 제압되지 않는다(상한 아래는 지치게 해서 채운다 — 참다랑어 25kg급까지는 그대로 100)
      subdueBonusCap: fightSubdueBonusCap(f.speciesId, f.weightG / 1000 * this.schoolMult),
      // 133차 — 체형: 어종군(힘의 크기)과 직교하는 "힘의 성질"(면적·추력·요동)
      bodyForm: f.bodyForm ?? fightBodyFormOf(f.speciesId),
      lineCapacityKg: lineCap,
      // 210차 — 릴 드랙이 줄보다 약하면 릴이 먼저 미끄러진다 · 기어비는 감는 중 하중
      reelDragKg: InventoryStore.reelSpec?.maxDragKg,
      tensionResist: GameState.skillMult('drag_control'),   // 222차 — 「드랙 제어」
      reelGearK: reelGearK(InventoryStore.reelSpec),
    };

    // 132차 — 챔질 거리 = 파이트 길이(결과 · 기록용)

    this.fightElapsedSec = 0;
    // 373 B — 이 릴에 감아 둔 줄(스풀 바닥) · 바늘이 버티는 힘 · 되살아남 · 꼬임 · 안내 횟수
    this.fightSpoolCapM = this.spoolCapacityM(this.distM);
    this.hookKg = InventoryStore.hookStrengthKg();
    this.hookStrainT = 0;
    this.secondWind = null; this.secondWindRolled = false; this.secondWindUsed = 0; this.secondWindWarnT = 0;
    this.lineTwistSec = 0;
    this.landedGaffMark = null;
    this.armLandingGear();   // 373 C 뜰채 · 갸프(허리 · 손 · 가방) 제원을 엔진에
    {
      const seen = FP3D_FIGHT_FLAGS.filter((k) => GameState.getFlag(k)).length;
      this.fightTutor = seen < FP3D_FIGHT_FLAGS.length;
      if (this.fightTutor) GameState.setFlag(FP3D_FIGHT_FLAGS[seen]!, true);
    }
    // 373 — 엔진에 고기를 넘긴다: 찌가 있던 자리에서 문다 · 성격 · 바늘 자리 · 가장 약한 곳 · 뜰채 · 턱 잡기 · 들어 올리기는 엔진
    const api = this.fp3d?.api;
    if (api) {
      api.F.bail = false;
      api.hookUp({ ...this.fp3dGear(f), fightOpts, runPower: getMovementProfile(f.speciesId).runPower, stain: blindSideStain(f) });
    }
    shakeScreen(this, 180, 0.004);
    this.prevStage = null;
  }

  /**
   * dev 전용 — 즉시 파이팅 진입(어종 스폰 → enterFight) + 패턴 강제. 도움말/튜토리얼 실캡처와
   * 하네스 검증에서 "입질을 기다릴 수 없다"는 한계를 푼다. 프로덕션에서는 no-op.
   */
  devForceFight(pattern?: 'dive' | 'jump' | 'lateral' | 'none', lateralDir: -1 | 1 = 1): void {
    if (!import.meta.env.DEV) return;
    if (this.fpState !== 'drift') return;
    const ctx = this.buildSpawnCtx(false);
    this.pendingFish = spawnFish(ctx);
    this.rollSchool(ctx, this.pendingFish);
    this.enterFight();
    // 373 — 싸움은 3D 엔진이 굴린다(엔진 안 FightingPhase)
    const fight = this.fp3d?.api?.F.fight as FightingPhase | undefined;
    if (fight && pattern) {
      fight.pattern = pattern;
      (fight as unknown as { lateralDir: number }).lateralDir = lateralDir;   // dev 강제 — private 우회
    }
  }

  /** dev 전용 — 입질 시퀀스 즉시 시작(초릿대 굽힘·찌 잠김 캡처용). */
  devForceBite(): void {
    if (!import.meta.env.DEV) return;
    if (this.fpState !== 'drift' || this.biteSeq.active) return;
    const ctx = this.buildSpawnCtx(false);
    this.pendingFish = spawnFish(ctx);
    this.rollSchool(ctx, this.pendingFish);
    this.biteSeq.start({ speciesId: this.pendingFish.speciesId, biteProbPerSec: 0.5, stageTimeScale: 1 });
  }

  // ── 루어 액션 (호핑 / 트위칭·저킹) ──────────────────
  /**
   * 루어 조작 숙련 (188차 — AG ③c). 루어 모드에서 채비를 움직이면 루어 액션 숙련이 오르고,
   * 메탈지그·타이라바는 지깅, 에기는 에깅 숙련이 함께 오른다. 연타로 쌓지 못하게 1.5초에 1회.
   */
  private lureProfAt = 0;
  private noteLureActionProf(): void {
    if (!this.lureMode || this.time.now - this.lureProfAt < 1500) return;
    this.lureProfAt = this.time.now;
    GameState.addProficiency('lureAction');
    const kind = InventoryStore.getEquippedLureSpec()?.kind;
    if (kind === 'metal_jig' || kind === 'tairaba') GameState.addProficiency('jig');
    else if (kind === 'egi') GameState.addProficiency('egi');
  }

  /** 호핑 — 좌클릭 싱글 탭: 머리만 살짝 위로 들었다 복귀 */
  private doHop(): void {
    if (this.rigPose === 'twitch') return;
    this.noteLureActionProf();
    this.rigPose = 'hop';
    this.poseTimer = 0.4;
    this.rig.baitZ = Math.max(0.3, this.rig.baitZ - 0.15);
  }

  /**
   * 트위칭/저킹 — 좌클릭 더블 탭 (쿨다운 0.8초).
   * 309차 — 채비가 **빠르게 떠오르고**(`TUNING.twitch` — 1m · 0.2초), 내려올 때는 **채비 무게대로** 평소 침강이 맡는다
   *   (찌 채비 = `stepUnderwater` · 루어 · 봉돌 = `computeSinkRate`). 옛 동작은 0.7초 동안 「1m 상승 → 0.6m 하강」을 채비와 상관없이
   *   고정으로 그려(오르는 데 0.32초) 가벼운 찌 채비도 초속 1.5m로 떨어졌다(QA 「떠오르는 속도를 조금 빠르게 · 내려가는 속도를 채비 무게에 따라」).
   */
  private doTwitch(_side: -1 | 1): void {
    if (this.twitchCooldown > 0) return;
    this.twitchCooldown = 0.8;
    this.noteLureActionProf();
    this.rigPose = 'twitch';
    this.poseTimer = 0.7;
    const z0 = this.rig.baitZ;
    const riseM = TUNING.twitch.riseM;
    this.tweens.addCounter({
      from: 0, to: 1, duration: Math.max(40, TUNING.twitch.riseSec * 1000), ease: 'Quad.easeOut',
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        this.rig.baitZ = Math.max(0.3, Math.min(this.cfg.zMaxM, z0 - riseM * t));
        this.rig.settled = false;
      },
    });
    // 309차 — 원투 · 찌 · 루어 채비 모두 트위칭한다(QA 「'루어'라는 표현 … 채비가 살짝 떴다 가라앉습니다 등으로」)
    this.flashState('트위칭! 채비가 살짝 떴다 가라앉습니다');
  }

  // ═══════════════════════════════════════════════════════════════
  // 136차 — 스풀·베일 (전유동/흘림 · 줄 주기)
  // ═══════════════════════════════════════════════════════════════

  /**
   * 현재 드랙 설정 (kg) — 라인 강도 × 드랙 비율 (파이팅 드랙 조절과 같은 기준).
   * 210차 — 릴 최대 드랙보다 세게 조일 수는 없다(약한 릴은 줄보다 먼저 미끄러진다).
   */
  private currentDragKg(): number {
    // 371(6) 릴 노브 드랙 하나(마우스 휠) — 줄 풀림과 싸움이 같은 값을 쓴다(옛: 스풀 0.55 · 싸움 0.85 / 0.97 상수)
    return reelDragKgNow();
  }

  /**
   * 스풀 한 프레임 — 하중 산출 → 방출/회수 → 팽팽하면 채비를 호로 끌어온다.
   * 하중은 **인게임 물리 그대로** 합성한다: 조류 속도(TidalCurrentEngine) + 채비 무게 +
   * 수면 위 원줄이 받는 바람(기상청 실측 풍속).
   */
  private stepSpoolConstraint(dt: number, tide: TideVector, open: boolean, reelMps: number): void {
    const required = Math.hypot(this.distM, this.rig.baitX, this.rig.baitZ);
    const windMps = ExternalDataStore.getKmaWeather(this.cfg.region)?.windSpeedMs ?? 0;
    const pullKg = driftPullKg({
      currentMps: Math.hypot(tide.x, tide.y),
      rigWeightG: this.rigParams.tackleWeightG,
      windMps,
      lineOutM: this.spool.lineOutM,
    });
    const sp = stepSpool(this.spool, {
      dtSec: dt, open, reelMps, pullKg,
      dragKg: this.currentDragKg(), requiredM: required, bailBent: this.bailBent,
    });



    this.spoolOverrunT = sp.overrun ? this.spoolOverrunT + dt : Math.max(0, this.spoolOverrunT - dt * 0.5);

    if (sp.taut && required > 0.05) {
      // 즉시 스냅하지 않고 추종 속도로 수렴 — 줄이 팽팽해지며 서서히 끌려오는 느낌
      const k = Math.min(1, sp.lineOutM / required);
      const kk = 1 + (k - 1) * Math.min(1, dt * TUNING.spool.tautFollowRate);
      const dx = this.rig.baitX * (kk - 1);
      this.distM = Math.max(0.3, this.distM * kk);
      this.rig.baitX += dx;
      this.rig.floatX += dx;     // 찌·속채비가 한 몸으로 호를 그린다
      this.rig.baitZ = Math.max(0.15, this.rig.baitZ * kk);
    }
    if (sp.spooled && this.time.now - this.spoolWarnedAt > 4000) {
      this.spoolWarnedAt = this.time.now;
      this.flashState('스풀이 바닥났습니다 — 더는 줄을 줄 수 없습니다');
    }
  }

  /** 채비 조립(UtilizationPanel과 동일 기준)으로 침강 파라미터 산출 */
  private computeRigParams(): RigPhysicsParams {
    let weightG = 1.5;   // 바늘+미끼 기본
    let buoyG = 0;
    const rig = InventoryStore.rig;
    (Object.keys(rig) as (keyof typeof rig)[]).forEach((k) => {
      const id = rig[k];
      if (!id) return;
      const item = InventoryStore.find(id);
      if (!item) return;
      // 원투 무게추 봉돌은 자중이 크다(60~113g) — 무게 비례로 빠르게 침강
      if (item.sinkerWeightG !== undefined) weightG += item.sinkerWeightG;
      // 찌 제원 (floatBuoyG): 양수 = 부력찌 부력 / 음수 = 수중찌·잠길찌 침력
      else if (item.floatBuoyG !== undefined) {
        if (item.floatBuoyG >= 0) buoyG += item.floatBuoyG;
        else weightG += -item.floatBuoyG;
      }
      else if (item.name.includes('봉돌')) weightG += 3.2;
      else if (item.name.includes('수중찌')) weightG += 8;
      else if (item.name.includes('구멍찌')) buoyG += 8;
    });
    // 258차 — 원줄 유동 봉돌 + 목줄 중간 봉돌처럼 봉돌이 둘이면 나머지도 더한다(평면 소켓은 봉돌 자리가 하나)
    for (const id of InventoryStore.rigExtraSinkerIds()) {
      const item = InventoryStore.find(id);
      if (item) weightG += item.sinkerWeightG ?? (item.name.includes('봉돌') ? 3.2 : 0);
    }
    return { tackleWeightG: weightG + 8, floatBuoyancyG: buoyG * 0.55 };
  }

  /** 채비 완성도 A_tackle (조립 소켓 채움 비율) — 파이팅 탈출 억제 */
  private computeTackleA(): number {
    const rig = InventoryStore.rig;
    const keys = Object.keys(rig) as (keyof typeof rig)[];
    const filled = keys.filter((k) => rig[k] !== null).length;
    return 0.35 + (filled / keys.length) * 0.55;
  }

  // ═══════════════════════════════════════════════════
  // UI (게이지/쿨러/버튼)
  // ═══════════════════════════════════════════════════
  private buildUi(): void {
    this.uiG = this.add.graphics().setDepth(80);
    // 373 — 3D 화면에는 글 띠를 두지 않는다(사용자 결정 「겹침 그림과 짧은 말풍선만」). 상태 줄은 숨긴 채 기록용으로만 남긴다
    this.stateText = this.add.text(GAME_WIDTH / 2, 16, this.driftHintText(), worldLabelStyle(13)).setOrigin(0.5, 0).setDepth(90).setVisible(false);
    this.slackWarnText = this.add.text(GAME_WIDTH / 2, 112, '', worldLabelStyle(12, { ink: WORLD_LABEL_WARN })).setOrigin(0.5, 0).setDepth(105).setVisible(false);
    this.patternText = this.add.text(GAME_WIDTH / 2, 120, '', worldLabelStyle(17, { ink: WORLD_LABEL_WARN })).setOrigin(0.5).setDepth(90).setVisible(false);

    // 373 D — 파란 어창 상자 · 「그만하기」 단추 대신 허리 벨트(뜰채 · 갸프 · 가방 · 어창 — 시안 B4). 그만두기는 ESC 일시정지 메뉴
    this.belt = new FpBelt(this, InventoryStore.hasBakkan() ? ['N', 'K', 'I', 'C', 'V'] : ['N', 'K', 'I', 'C']);
    this.guideLine = new FpGuideLine(this);
    this.fightRing = new FpFightRing(this);   // 374 시안 E2 릴 옆 반고리
    this.lineCounter = new FpLineCounter(this);   // 374(2) 라인 카운터 릴 숫자 창
  }

  /** 373 D 어창 수는 벨트가 매 프레임 읽는다(옛 상자 글은 없앴다) */
  private refreshCoolerUi(): void { /* 벨트가 매 프레임 그린다 */ }

  // ── 어창(쿨러) 3x3 팝업 ─────────────────────────────
  private openCoolerPanel(): void {
    if (this.coolerPanel) return;
    if (!InventoryStore.hasCooler()) {
      this.flashState('쿨러가 없습니다 — 기타 아이템에 쿨러(아이스박스)가 필요합니다');
      return;
    }
    const panel = new CoolerPanel(this, {
      onChanged: () => this.refreshCoolerUi(),
      onClose: () => this.closeCoolerPanel(),
    });
    this.add.existing(panel);
    this.coolerPanel = panel;
  }

  /** 410 — 살림통. 쿨러 창과 같은 자리(하나만 열린다 · 낚시 입력을 함께 막는다) */
  private openWellPanel(): void {
    if (this.coolerPanel || !InventoryStore.hasBakkan()) return;
    const panel = new LiveWellPanel(this, { kind: 'bakkan', nearSea: () => true, onClose: () => this.closeCoolerPanel() });
    this.add.existing(panel); this.coolerPanel = panel;
  }
  /** 살림통 · 살림망의 시간(1초마다) — 숨이 모자라면 말풍선 */
  private tickLiveWells(dt: number): void {
    if ((this.wellTickMs -= dt * 1000) > 0 || this.coolerPanel instanceof LiveWellPanel) return;
    this.wellTickMs = 1000;
    LiveWellStore.sync();
    const [note] = LiveWellStore.takeNotes(); if (note) this.sayBubble(note, true);
  }

  private closeCoolerPanel(): void {
    const p = this.coolerPanel;
    if (!p) return;
    this.coolerPanel = undefined;
    p.destroy();
    this.refreshCoolerUi();
  }

  // ── 인벤토리 (I) — 쿨러 어획 드래그 이송·슬롯 정리용 ────
  private toggleFpInventory(): void {
    if (this.invPanel) { this.closeFpInventory(); return; }
    if (this.fpState === 'fighting' || this.guideHub) return;   // 파이팅/가이드 중엔 열지 않음
    const panel = new InventoryPanel(this, GAME_WIDTH - 470, 60, {
      onClose: () => this.closeFpInventory(),
      onOpenDetail: (item) => {
        this.fpDetailPanel?.destroy();
        const d = new ItemDetailPanel(this, item, 180, 90, () => {
          d.destroy();
          this.fpDetailPanel = undefined;
        });
        this.add.existing(d);
        this.fpDetailPanel = d;
      },
      onOpenTackle: () => this.flashState('채비 조립은 탑다운 U 활용 창에서 가능합니다'),
    });
    this.add.existing(panel);
    this.invPanel = panel;
  }

  private closeFpInventory(): void {
    const p = this.invPanel;
    if (!p) return;
    this.invPanel = undefined;
    this.fpDetailPanel?.destroy();
    this.fpDetailPanel = undefined;
    p.destroy();
    this.refreshCoolerUi();
  }

  // ═══════════════════════════════════════════════════
  // 405 밑밥 — 주걱 던지기(1인칭 · 탑다운 기다림 창이 같은 길)
  // ═══════════════════════════════════════════════════
  /** 지금 밑밥을 던질 수 있는가 — 흘리는 중 · 걸린 고기 없음 · 밑밥통(쿨러) · 남은 밑밥 · 손이 비어 있음 */
  private canChum(say: boolean): boolean {
    const api = this.fp3d?.api;
    if (this.fpState !== 'drift' || this.hookedFish || this.coolerPanel || this.invPanel || this.fpPause || !api) return false;
    if (!InventoryStore.hasChumTub()) { if (say) this.sayBubble('밑밥통이 없다', true); return false; }
    if (CoolerStore.chumRemaining < CHUM_THROW_COST) { if (say) { playSfx('deny'); this.sayBubble('밑밥통이 비었다', true); } return false; }
    return !api.chumBusy();
  }

  /** C 누름 — 빈 손이 한 주걱 뜨고, 누르는 동안 힘이 차 고리가 발치에서 앞으로 나간다(406) */
  private beginChumAim(): void {
    if (this.chumAiming || !this.canChum(true)) return;
    this.chumAiming = true;
    this.chumHoldSec = 0;
    if (this.fp3d?.api) { this.fp3d.api.IN.aim = true; this.fp3d.api.chumCharge(true); }
  }

  /** C 뗌 — 마우스 쪽으로, 모인 힘만큼 던진다(throwIt = false면 거둠) */
  private endChumAim(throwIt: boolean): void {
    if (!this.chumAiming) return;
    this.chumAiming = false;
    const api = this.fp3d?.api;
    if (this.fp3d) this.fp3d.ext.chumAim = null;
    if (!api) return;
    api.IN.aim = false;
    const g = throwIt ? api.waterPick(api.IN.mx, api.IN.my) : null;
    if (!g || !this.chumThrowDir(g.d, g.x, this.chumHoldSec)) api.chumCharge(false);
  }

  /** 조준 중 — 마우스 쪽 · 누른 만큼의 거리에 고리(헛힘이면 바랜 색으로 떨린다) */
  private updateChumAim(dt: number): void {
    const api = this.fp3d?.api;
    if (!this.chumAiming || !api || !this.fp3d) return;
    if (this.fpState !== 'drift' || this.hookedFish) { this.endChumAim(false); return; }
    this.chumHoldSec += dt;
    const g = api.waterPick(api.IN.mx, api.IN.my);
    const pv = this.chumPreview(this.chumHoldSec), l = g ? Math.hypot(g.x, g.d) || 1 : 1;
    this.fp3d.ext.chumAim = g ? { d: g.d / l * pv.distM, x: g.x / l * pv.distM, ok: pv.over01 < 0.05, over: pv.over01, power: pv.power01 } : null;
  }

  /** 가진 주걱(밑밥통에 딸린 기본 주걱 + 가방의 것) */
  private ownedScoops(): typeof CHUM_SCOOPS[number][] {
    const ids = CHUM_SCOOPS.filter((sc) => InventoryStore.countOf(sc.id) > 0).map((sc) => sc.id);
    return CHUM_SCOOPS.filter((sc) => sc.id === CHUM_SCOOPS[0].id || ids.includes(sc.id));
  }

  /** 근력 · 민첩 — 근력은 기본 + 기술 「근력」, 민첩은 레벨을 따라(406 사용자 「B」) */
  private chumBody(): { strength: number; dexterity: number } {
    return { strength: CHUM_BASE_STRENGTH + GameState.skillBonus('strength'), dexterity: anglerDexterity(GameState.player.level ?? 1) };
  }

  /** 406 누른 시간 → 힘 · 헛힘 · 쓸 주걱 · 갈 거리(멀면 원투 컵 — 컵 한 번 양이 남아 있을 때만) */
  chumPreview(holdSec: number): { power01: number; over01: number; scoop: typeof CHUM_SCOOPS[number]; distM: number } {
    const { power01, over01 } = chumChargeOf(holdSec), { strength } = this.chumBody(), owned = this.ownedScoops().map((sc) => sc.id);
    const near = pickChumScoop(owned, 0, CoolerStore.chumRemaining);
    const scoop = pickChumScoop(owned, chumThrowDistance(power01, over01, near, strength), CoolerStore.chumRemaining);
    return { power01, over01, scoop, distM: chumThrowDistance(power01, over01, scoop, strength) };
  }

  /**
   * 406 주걱 던지기 — 바라보는 쪽 거리 d · 오른쪽 옆 x(m) 쪽으로, 누른 시간만큼의 힘으로.
   * 형태(덩이째 · 공중 분해 · 흩날림)는 점도 · 주걱 · 숙련 · 민첩 · 힘 · 맞바람으로 core가 정한다.
   * 탑다운 기다림 창도 이 함수를 부른다(필드가 고른 쪽을 이 좌표로 옮겨서).
   * @returns 던진 계획과 놓을 때까지의 초(던지지 못했으면 null)
   */
  chumThrowDir(d: number, x: number, holdSec: number): { plan: ChumThrowResult; releaseSec: number } | null {
    const api = this.fp3d?.api;
    if (!api || !this.canChum(true)) return null;
    const pv = this.chumPreview(holdSec), body = this.chumBody();
    const skill01 = Math.min(1, GameState.profLevelOf('fish_chum') / 5);
    const plan = chumThrowPlan({
      dir: { x, d }, power01: pv.power01, over01: pv.over01, scoop: pv.scoop, strength: body.strength, dexterity: body.dexterity,
      skill01, mix: CoolerStore.chumMixState(), wind: api.windLocal(), rand: Math.random,
    });
    const type = CoolerStore.chumTypeKey();
    const first = api.chumThrow({ d: plan.aim.d, x: plan.aim.x, flightSec: plan.flightSec, type, form: plan.form, breakSec: plan.breakSec, pieces: plan.pieces });
    if (!first || !CoolerStore.consumeChumThrow(plan.ladles)) return null;
    const releaseSec = first - Math.min(...plan.pieces.map((pc) => pc.atSec));
    GameState.addProficiency('chum');   // 140차 — 밑밥 감각 숙련(던진 만큼)
    GameState.setFlag('guideSeen.chum');   // 405 — 한 번 던졌으면 「C 밑밥」 칩은 다시 뜨지 않는다
    if (this.ctrlHint?.key === 'chum') this.hideControlsHint();
    if (!this.fp3dSound) playSfx('chum');
    for (const pc of plan.pieces) this.chumPending.push({ leftSec: releaseSec + pc.atSec, parcel: Object.assign(chumParcelFromPiece(pc, type), { id: this.chumNextId++ }) });
    // 205차 — 물이 약할 때(물돌이 · 끝물) 던진 밑밥은 발밑에 쌓였다가 흐름이 붙으면 띠로 풀린다
    const tn = this.tideNow();
    if (tn) this.chumBank = chumBankDeposit(this.chumBank, tn.state.phase);
    this.refreshCoolerUi();
    return { plan, releaseSec };
  }

  /** 406 탑다운 — 필드 칸(tx, ty)으로 가는 방향 · 누른 시간 → 고리가 설 필드 칸과 헛힘 */
  chumPreviewTile(tx: number, ty: number, holdSec: number): { tx: number; ty: number; over01: number } | null {
    const api = this.fp3d?.api, st = this.cfg.stage;
    if (!api || !st) return null;
    const g = api.tileToGame(tx - st.x0, ty - st.y0), l = Math.hypot(g.x, g.d) || 1, pv = this.chumPreview(holdSec);
    const [ax, ay] = api.gameToTile(g.d / l * pv.distM, g.x / l * pv.distM);
    return { tx: ax + st.x0, ty: ay + st.y0, over01: pv.over01 };
  }

  /**
   * 405 · 406 탑다운 기다림 창 — 필드 칸 자리(tx, ty) 쪽으로, 누른 시간만큼 던진다.
   * @returns 형태 · 겨눈 칸 · 조각 칸(물에 닿는 초 — 던진 뒤) · 풀리는 초(던지지 못했으면 null)
   */
  chumThrowTowardTile(tx: number, ty: number, holdSec: number): {
    form: ChumThrowResult['form']; aim: { tx: number; ty: number }; flightSec: number; releaseSec: number; breakSec: number | null;
    pieces: { tx: number; ty: number; sec: number }[];
  } | null {
    const api = this.fp3d?.api, st = this.cfg.stage;
    if (!api || !st) return null;
    const g = api.tileToGame(tx - st.x0, ty - st.y0);
    const r = this.chumThrowDir(g.d, g.x, holdSec);
    if (!r) return null;
    const toTile = (d: number, x: number): { tx: number; ty: number } => { const [lx, ly] = api.gameToTile(d, x); return { tx: lx + st.x0, ty: ly + st.y0 }; };
    return {
      form: r.plan.form, aim: toTile(r.plan.aim.d, r.plan.aim.x), flightSec: r.plan.flightSec, releaseSec: r.releaseSec, breakSec: r.plan.breakSec,
      pieces: r.plan.pieces.map((pc) => ({ ...toTile(pc.d, pc.x), sec: pc.atSec })),
    };
  }

  /** 405 탑다운 — 물속 밑밥 덩이 · 잡어 떼(필드 칸 좌표) · 찌 둘레 빛 */
  chumFieldView(): { parcels: { id: number; tx: number; ty: number; z: number; alpha: number; spread: number; type: string }[]; zako: { tx: number; ty: number; r: number; s: number } | null; glow: boolean } | null {
    const api = this.fp3d?.api, st = this.cfg.stage;
    if (!api || !st) return null;
    const parcels = this.chumParcels.map((p) => { const [tx, ty] = api.gameToTile(p.d, p.x); return { id: p.id, tx: tx + st.x0, ty: ty + st.y0, z: p.z, alpha: chumAlpha01(p), spread: p.spreadM, type: p.type }; });
    let zako = null as { tx: number; ty: number; r: number; s: number } | null;
    if (this.zako.strength > 0.02) { const [tx, ty] = api.gameToTile(this.zako.d, this.zako.x); zako = { tx: tx + st.x0, ty: ty + st.y0, r: this.zako.radiusM, s: this.zako.strength }; }
    return { parcels, zako, glow: this.chumSyncNow >= CHUM_SYNC_GLOW };
  }

  /** 405 밑밥 한 틱 — 날아가는 덩이 착수 · 잡어 떼 · 엔진에 넘길 구름 */
  private tickChum(dt: number): void {
    for (const p of this.chumPending) p.leftSec -= dt;
    const landed = this.chumPending.filter((p) => p.leftSec <= 0);
    if (landed.length) {
      this.chumParcels.push(...landed.map((p) => p.parcel));
      this.chumPending = this.chumPending.filter((p) => p.leftSec > 0);
    }
    stepZakoSwarm(this.zako, this.chumParcels, dt, zakoPresence(ExternalDataStore.getWaterTempC(this.cfg.region)));
    this.updateChumAim(dt);
    if (this.fp3d) {
      this.fp3d.ext.chum = this.chumParcels.length || this.zako.strength > 0.01 ? {
        parcels: this.chumParcels.map((p) => ({ id: p.id, x: p.x, d: p.d, z: p.z, spread: p.spreadM, alpha: chumAlpha01(p), type: p.type, contacted: p.contacted })),
        zako: this.zako.strength > 0.01 ? { ...this.zako } : null,
        glow: this.chumSyncNow >= CHUM_SYNC_GLOW,
      } : null;
    }
  }

  /**
   * 405 잡어 — 떼 안의 얕은 미끼를 따먹는다(미끼 채비 · 입질이 없는 동안). 따먹힌 바늘은 이번 캐스팅 동안 빈 바늘(306차와 같다)
   */
  private zakoSteal(needle: { x: number; d: number; z: number }, dt: number): void {
    if (this.lureMode || this.biteSeq.active || !InventoryStore.hookNeedsBait() || InventoryStore.liveBaitHooks() <= 0) return;
    const hz = zakoStealHazard(this.zako, needle);
    if (hz <= 0 || Math.random() >= hz * dt) return;
    InventoryStore.stripBittenBait();
    this.refreshCoolerUi();
    this.sayBubble('잡어가 미끼를 따 갔다', true);
  }

  // ═══════════════════════════════════════════════════
  // 좌표 변환
  // ═══════════════════════════════════════════════════




  // 여 밭 판정은 해저 지형 프로필(this.seabed.isRockAt(distM))로 일원화 —
  // 측면 X 해시 방식(구 isReefAt)은 제거됨 (2026-07-20, Q3).

  // ═══════════════════════════════════════════════════
  // 메인 업데이트 루프
  // ═══════════════════════════════════════════════════
  update(_time: number, deltaMs: number): void {
    let dt = Math.min(0.05, deltaMs / 1000);
    // 375 기다림 창 — 챔질해 걸렸으면(싸움) 화면 전체로 펼친다
    if (this.windowed && this.fpState !== 'drift') this.expandFromWindow();
    // 375 필드가 일시정지 메뉴 · 장면을 띄운 동안은 기다림도 멈춘다
    if (this.windowed && (this.scene.get('RegionFieldScene') as unknown as { fpWindowHold?: () => boolean } | null)?.fpWindowHold?.()) return;
    // 375 창 모드에서는 필드가 살아 있다 — 놀던 시간 · 몸 · 알림은 필드가 센다(두 번 세지 않게)
    if (!this.windowed) {
      LedgerStore.playTick(deltaMs);   // 211차 — 하루 기록 놀던 시간
      GameState.noteAwake(deltaMs);   // 213차 — 잠 가부(깨어 논 시간)
      pumpTitleBanners(this);   // 203차 — 숨은 업적 달성 배너(들어뽕 · 줄 터짐 · 방생 …)
      // 204차 — 「물때 감각」: 파이팅 중엔 미뤘다가 끝나면 띄운다(패턴 경고 자리와 겹치지 않게)
      pumpTideFlow(this, { toastY: 60, hold: this.fpState === 'fighting' });
      pumpMillReady(this, { toastY: 84, hold: this.fpState === 'fighting' });   // 285차 — 방앗간 「다 됐다」
    }
    // 제압 후 끌어오기(dragIn)는 슬로우 — 연출이 너무 빨라 방향 대응을 못 따라간다는 피드백(116차 ①)
    if (this.dragInMode) dt *= TUNING.fightPhys.dragInTimeScale;

    // 실시간 날씨 파티클 (비/눈/안개)
    this.stepBoatTraffic(deltaMs);   // 398 운항하는 배(실제 시간 — 끌어오기 느린 화면과 상관없이)
    this.stepFp3d(dt);   // 373 3D 화면(엔진 한 프레임 · 화면 텍스처)
    this.watchFp3dFps(deltaMs);

    // 도우미/밑밥 가이드 열람 중 — 낚시 진행(조류/침강/입질/파이팅)만 일시정지.
    // 실시간 시계·날씨 연출은 계속되고, 가이드를 닫는 순간부터 액션이 재개된다.
    if (this.guideHub || this.fpPause) return;   // 373 D 일시정지 메뉴도

    // 생존 지표 드레인 (125차) — 1인칭 낚시 중에는 서 있는 상태(idle).
    // 가이드 열람(위 return) 중에는 진행하지 않는다 = 활동 시간만 계산.
    const vit = this.windowed ? { fainted: false, dead: false } : GameState.tickVitals(deltaMs, 'idle');   // 375 창 모드 = 필드가 센다
    // 126차 P4 — 기절·사망 연출은 **필드 씬이 전담**한다(캐릭터 스프라이트가 거기 있다).
    //   여기서는 채비를 정리하고 즉시 빠져나가고, 다음 필드 틱이 쓰러짐을 감지한다.
    if ((vit.fainted || vit.dead) && this.fpState !== 'result') {
      this.failAndExit(vit.dead ? '의식을 잃었습니다' : '기절했습니다', '채비를 회수하고 물러났습니다.');
      return;
    }

    // 371(6) 핸들을 처음 돌리면 베일이 저절로 닫힌다(드리프트는 220ms 넘게 누른 감기부터 — 짧은 탭은 대 액션)
    if (this.bailOpen && this.reeling && (this.fpState === 'fighting' || (this.fpState === 'drift' && this.time.now - this.pointerDownAt > 220))) {
      this.setBail(false);
    }

    // 209차 — 거치해 둔 다른 낚싯대도 계속 산다(필드가 멈춰 있어 1인칭이 대신 굴린다 · 파이팅 중 옆 째기는 엉킴)
    this.tickParkedRods(deltaMs);

    // 착수 침강 카메오 취소 — 릴링/루어 액션/뒷줄견제가 시작되면 즉시 RETRIEVE 규칙(α=vp)으로
    if (this.sinkCameoStart > 0 && (this.reeling || this.rigPose !== 'idle' || this.hKey?.isDown)) {
      this.sinkCameoStart = 0;
    }

    // ── 조류 엔진 — 수면 거리(distM) 기반 존 판정 + 힘 벡터 ──
    // 어획/회수가 끝난 result 상태에서는 조류·바람 영향을 **정지**시킨다 (119차 ④):
    // 결과창을 띄운 채 채비가 계속 흘러가면 "다 잡았는데 물고기가 뒤로 간다"로 보인다.
    // 마지막 조류값(lastTidal)을 그대로 유지해 수평뷰 화살표·포말도 그 자리에 멈춘다.
    const landed = this.fpState === 'result';
    const hoursNow = this.tideClockHours();
    const influence = landed && this.lastTidal
      ? this.lastTidal
      : this.tidal.calc({ x: this.rig.baitX, y: this.distM, z: this.rig.baitZ }, 0, hoursNow);
    this.lastTidal = influence;
    // 존 전환 토스트 (조경지대 진입 강조 / 본류 경고)
    if (influence.zone !== this.prevZone) {
      this.prevZone = influence.zone;
    }
    if (landed) {
      // 랜딩 판정은 발앞 3m에서 나므로, 결과 상태에서는 남은 거리를 **앞으로** 당겨 붙인다.
      // (수심 정보 거리축 마커가 캐릭터 아이콘까지 도달 — 119차 ④-2)
      this.distM = Math.max(0.3, this.distM - LANDED_PULL_MPS * dt);
      this.reeling = false;   // 결과창 중 좌클릭이 남긴 릴링 상태 잔류 방지
    } else {
      // 반탄류(+Y)/횡류·본류(-Y)로 수면 거리가 변한다
      // 하한 0.3m — 1m로 막으면 릴링이 발앞(0.5m) 회수 지점에 도달할 수 없다
      // 132차: 파이트 중에는 줄이 팽팽해 채비가 자유 표류하지 않는다 → 기여를 35%로 감쇠
      //   (거리 = 랜딩 시계이므로 조류 노이즈가 진행도를 흔들면 정합이 무너진다)
      const curK = this.fpState === 'fighting' ? 0.35 : 1;
      // 207차 — 끌림 거리의 출발점(이 아래 조류 · 릴링 · 굴림이 옮긴 만큼이 「끌린 거리」다)
      this.dragPrev = this.fpState === 'drift' ? { x: this.rig.baitX, d: this.distM, z: this.rig.baitZ } : null;
      if (this.snagStuck) {
        // 걸린 채비는 그 자리에 박혀 있다 — 조류가 거리를 밀지 못한다
      } else if (this.physDrift) {
        // 383 엔진 흘림 물리가 채비를 옮긴다(아래 applyEngineDrift)
      } else if (this.sinkerAnchored()) {
        // 207차 — 바닥에 안착한 봉돌은 물살에 밀리지 않는다(구르지 않는 한). 파도에 밀리면 발 앞으로 끌려온다.
        this.distM = Math.max(0.3, this.distM - this.sinkerHold.shorewardMps * dt);
      } else {
        this.distM = Math.max(0.3, this.distM + influence.force.y * curK * dt);
      }
    }

    // 조류 벡터 (존별 X 유속 + 완만한 요동) — 결과 상태에서는 0 (채비 횡 드리프트 정지)
    const fl = !landed && this.physDrift ? this.fp3d?.api?.flowLocal(this.distM, this.rig.baitX, this.rig.baitZ) : null;
    const tide: TideVector = landed ? { x: 0, y: 0 } : fl ? { x: fl.x, y: fl.d } : {
      x: influence.force.x * (0.85 + 0.15 * Math.sin(this.time.now / 6000)),
      y: 0,
    };

    if (this.fpState === 'drift') this.updateDrift(dt, tide, influence);
    else if (this.fpState === 'fighting') this.updateFighting3D(dt);

    // 371(6) 처음 물에 섰을 때 한 번 — 릴 앞 드랙 노브(휠) · 베일(R)을 짚는다(R15 가리킴 · 글 나열 없이)
    if (this.fpState === 'drift' && !this.windowed && this.reelKnobPos && InventoryStore.reelSpec && !this.dragTourAsked) {
      this.dragTourAsked = true;
      const knob = (): Phaser.Geom.Rectangle | null => this.reelKnobPos ? new Phaser.Geom.Rectangle(this.reelKnobPos.x - 18, this.reelKnobPos.y - 18, 36, 36) : null;
      const bait = InventoryStore.reelSpec.kind === 'bait';
      maybeStartTour(this, () => ({
        id: 'reel_drag',
        steps: [
          // 직접 해 보기(passive — 화면을 막지 않는다): 휠을 한 칸 돌리면 다음 · 열린 베일을 닫으면(R · 감기) 끝
          { text: '드랙\n휠', target: knob, passive: true, onEnter: () => { this.wheelTurns = 0; }, wait: () => this.wheelTurns > 0 },
          { text: bait ? '클러치\nR' : '베일\nR', target: knob, passive: true, skipIf: () => !this.bailOpen, wait: () => !this.bailOpen },
        ],
        alive: () => this.fpState === 'drift',
      }));
    }

    // 타이머 감쇠
    this.twitchCooldown = Math.max(0, this.twitchCooldown - dt);
    if (this.poseTimer > 0) {
      this.poseTimer -= dt;
      if (this.poseTimer <= 0 && (this.rigPose === 'hop' || this.rigPose === 'twitch' || this.rigPose === 'fall')) {
        this.rigPose = 'idle';
      }
    }

    // ── 뷰 중심 = 캐스터(원점) 고정 → 조류에 찌·원줄이 흘러가는 것이 정면뷰에 보인다 ──
    // (구: viewCenterX가 찌를 추종해 찌가 항상 화면 중앙에 고정 → 드리프트가 상쇄돼 안 보였다.
    //  수평뷰는 고정 중심 기준이라 드리프트가 보이던 것과 정합을 맞춘다.)
    // 단, 찌가 화면 밖으로 나가려 하면 그만큼만 팬해 가장자리에 붙여 시야를 유지한다.
    const maxOffM = (GAME_WIDTH / 2 - VIEW_EDGE_MARGIN) / PX_PER_M_X;
    this.viewCenterX = Phaser.Math.Clamp(
      this.viewCenterX, this.rig.floatX - maxOffM, this.rig.floatX + maxOffM,
    );

    this.updateChumParcels(dt, hoursNow);
    this.tickChum(dt);   // 405
    this.refreshSpoolState();
  }

  /**
   * 채비 회수 — 릴링으로 플레이어 발앞(0.5m)까지 다 감았을 때 (모든 조법 공통).
   * 손실 없이 채비를 걷어 올리고 안내와 함께 탑다운 필드로 복귀한다.
   */
  private retrieveRig(): void {
    if (this.fpState !== 'drift') return;
    this.fpState = 'result';   // 회수 중 입질/입력 차단
    this.biteSeq.reset();
    this.pendingFish = null;

    this.floatSinkM = 0;
    this.reeling = false;

    // 136차 — 한 사이클(던지고 감기)의 장비 마모·고장 판정
    const faults = this.rollGearWear();
    const msg = this.lureMode ? '루어를 회수했습니다' : '채비를 회수했습니다';
    const tail = faults.length > 0
      ? `\n\n[장비] ${faults.join(' · ')}`
      : '\n\n탑다운 뷰로 돌아갑니다 — 다시 조준해 캐스팅하세요.';
    this.stateText.setText(msg);
    // 257차 — 결과 띠도 바탕 상자 없이 흰 테 글자
    const banner = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, `${msg}${tail}`, { ...worldLabelStyle(14, { align: 'center' }), lineSpacing: 6 }).setOrigin(0.5).setDepth(120);
    this.tweens.add({ targets: banner, alpha: 0.9, duration: 150 });

    this.registry.set('fp_exit_msg', msg);
    this.time.delayedCall(900, () => this.exitToField());
  }

  /**
   * 밑밥 동조 판정용 미끼(바늘) 3D 위치 — 뒷줄견제 목줄 스트리밍 반영 (Task 5 §3).
   *  홀드 + 조류로 목줄+바늘이 하류(다운커런트)로 θ만큼 눕는다(중간 조류 ~70°). 그만큼
   *  하류로 밀리고(수평 오프셋) 얕아진다(리프트). 밑밥도 같은 조류로 하류 70° 틸트 하강하므로
   *  둘이 3D로 겹치는 순간 동조가 급상승한다 (computeChumSync = depthGate × horizNear = AND 겹침).
   */
  private needleSyncPos(tide: TideVector): { x: number; d: number; z: number } {
    if (!this.hKey.isDown) {
      return { x: this.rig.baitX, d: this.distM, z: this.rig.baitZ };
    }
    const L = TUNING.leader;
    const spd = Math.hypot(tide.x, tide.y);
    const cur01 = Phaser.Math.Clamp(spd / TUNING.chum.currentRefMps, 0, 1);
    const thetaDeg = Math.min(L.maxDeg, L.baseDeg + L.holdDeg + L.curGain * cur01);
    const theta = Phaser.Math.DegToRad(thetaDeg);
    const off = L.defaultLenM * Math.sin(theta);          // 하류 수평 오프셋 (θ클수록 큼)
    const lift = L.defaultLenM * (1 - Math.cos(theta));   // 목줄이 누우며 얕아지는 양
    const dcx = spd > 0.001 ? tide.x / spd : 0;
    const dcd = spd > 0.001 ? tide.y / spd : 0;
    return {
      x: this.rig.floatX + off * dcx,
      d: this.distM + off * dcd,
      z: Math.max(0.2, this.rig.baitZ - lift),
    };
  }

  // ── 흘림(드리프트) 상태 ──────────────────────────────
  /** 248차 — 이번 캐스팅에서 미끼가 물에 든 시간(초) — 땅지렁이는 바닷물에서 늘어진다 */
  private soakSec = 0;

  /** 248차 — 땅지렁이 미끼는 1분 뒤부터 매력이 줄어 4분이면 바닥(core `earthwormSeaFade`). 다른 미끼 · 루어는 1 */
  private baitSoakMult(): number {
    return !this.lureMode && this.currentBaitKey() === 'earthworm' ? earthwormSeaFade(this.soakSec) : 1;
  }

  // ── 383 흘림 물리(찌 · 원투) ──────────────────────────
  /** 이번 캐스팅 번호 — 엔진이 이 값이 바뀔 때만 채비를 새로 놓는다 */
  private readonly castId = Date.now();
  /** 엔진이 돌려준 채비(지난 프레임) */
  private driftOut: Fp3dDriftOut | null = null;
  private driftFlowCache: { at: number; flow: Fp3dDrift['flow'] } | null = null;

  /** 찌 · 원투 채비는 엔진 흘림 물리가 옮긴다(루어 · 구멍치기 · 3D가 없을 때는 옛 물리) */
  private get physDrift(): boolean { return !!this.fp3d?.api && !this.lureMode && !this.cfg.hole; }

  /**
   * 물 흐름 — 세기는 조석 예보 물높이가 오르내리는 빠르기(앞뒤 10분), 방향은 지역 밀물 방향(썰물이면 반대) · 30초마다.
   * 예보를 못 받으면 계산 물때로 같은 셈을 한다(`TideForecastStore` 폴백). 홈타운은 물때가 없다.
   */
  private driftFlow(): Fp3dDrift['flow'] {
    const now = Date.now();
    if (this.driftFlowCache && now - this.driftFlowCache.at < 30_000) return this.driftFlowCache.flow;
    const key = this.cfg.dataRegion ?? this.cfg.region;
    const r = regionTideFlowOf(key);
    let flow: Fp3dDrift['flow'] = { flow01: 0, flooding: true, regionMaxMps: r.maxMps, floodBearingDeg: r.floodBearingDeg };
    if (this.cfg.region !== 'hometown') {
      const t = TideForecastStore.flowFor(this.cfg.dataRegion ?? '', now);
      flow = { ...flow, flow01: t.flow01, flooding: t.flooding };
    }
    this.driftFlowCache = { at: now, flow };
    return flow;
  }

  /** 엔진에 넘기는 채비 — 던진 거리 · 갈래 · 원줄 굵기 · 찌 부력 · 유동 / 고정 · 봉돌 · 목줄(찌멈춤 수심) · 바닥 수심 */
  private driftExt(): Fp3dDrift {
    const sinker = this.surfMode;
    const lineDiaMm = lineDiaMmOf(lineHoOf(InventoryStore.rigMainLineItem ?? { name: '' }) ?? 2);
    const bedHere = this.seabed.depthAt(this.cfg.castDistanceM);
    const leaderM = sinker ? 1 : Math.max(0.5, Math.min(Number.isFinite(this.zLimitM) ? this.zLimitM : bedHere * 0.8, Math.max(0.6, bedHere - 0.3)));
    return {
      castId: this.castId, dist: this.cfg.castDistanceM, kind: sinker ? 'sinker' : 'float',
      spec: {
        lineDiaMm, leaderM,
        floatBuoyG: Math.max(0.5, this.rigParams.floatBuoyancyG / 0.55), floatMassG: 6,
        sinkerG: sinker ? Math.max(5, InventoryStore.getSinkerWeightG()) : Math.max(0.5, this.rigParams.tackleWeightG - 9.5),
        baitG: 1.5,
        // 구멍찌 · 기울찌 · 제로찌는 원줄이 고리를 지나는 유동찌(봉돌이 줄을 끌어 편다) · 막대찌는 찌고무에 끼운 고정찌
        sliding: !/막대|고정/.test(InventoryStore.rigFloat?.name ?? ''),
      },
      flow: this.driftFlow(),
      bedAtDist: (d) => this.seabed.depthAt(d),
    };
  }

  /** 엔진이 옮긴 채비를 게임 값(거리 · 옆 · 미끼 깊이)으로 받는다 · 다 감았으면 회수하고 true */
  private applyEngineDrift(dt: number): boolean {
    const d = this.fp3d?.api?.rdOut() ?? null;
    this.driftOut = d;
    if (this.reeling && !this.bailOpen) {
      if (!this.fp3dSound) this.tickReelSound(dt, 1.7, 0.05);
      if (this.rigPose !== 'twitch' && this.rigPose !== 'lift') this.rigPose = 'retrieve';
    } else if (this.rigPose === 'retrieve') this.rigPose = 'idle';
    if (!d) return false;
    this.distM = Math.max(0.3, d.dist);
    this.rig.floatX = d.lat; this.rig.baitX = d.baitLat; this.rig.baitZ = d.baitDepth; this.rig.settled = d.settled;
    if (d.home) { this.retrieveRig(); return true; }
    return false;
  }

  /** 입질 배율 — 찌 · 원투는 조목 · 먼 본류 · 물과 같이 흐르는지(core `driftBiteMult`), 루어는 옛 띠 */
  private driftBiteK(influence: TidalInfluence): number {
    const d = this.driftOut;
    if (!this.physDrift || !d) return influence.biteMult;
    return driftBiteMult({ seam: d.seam, shoreM: d.shoreM, speedMps: d.speedMps, slipMps: d.slipMps, floatRig: !this.surfMode });
  }

  private updateDrift(dt: number, tide: TideVector, influence: TidalInfluence): void {
    this.soakSec += dt;
    // 207차 — 걸린 채 멈춘 상태: 물리 대신 「살짝 잠긴 찌 · 휜 초릿대」만 그린다(입질도 없다)
    if (this.snagStuck) { this.updateSnagStuck(dt, tide); return; }
    const holding = this.hKey.isDown;
    // 207차 — 안착한 봉돌은 프레임 시작 자리를 지킨다(아래 stepUnderwater의 수평 표류를 되돌린다)
    const anchorX = this.sinkerAnchored() ? { b: this.rig.baitX, f: this.rig.floatX } : null;
    const tideSpeed = Math.hypot(tide.x, tide.y);

    const lt = this.lineTension.update({
      dtSec: dt, holding, tideSpeed, baitSettled: this.rig.settled,
    });

    // 리액션 리프트: 밑걸림 타이머 초기화 + 1.5초 액션 가중치
    if (lt.reactionLiftTriggered) {
      this.biteEngine.triggerReactionLift();
      this.flashState('뒷줄견제! 채비를 세워 그 지점에 홀드합니다 (리액션 찬스)');
    }

    const prevZ = this.rig.baitZ;
    // 해저 지형 프로필 — 현재 거리의 실제 바닥 수심 (암초 융기 반영, 릴링 시 단차를 타고 오름)
    const bedHereM = this.seabed.depthAt(this.distM);
    // 조류 존이 침강 속도에 저항 (조경지대 가속 / 본류·강한 횡류 감속).
    // 조경지대 침강 가속은 상한(sinkMultCap)으로 캡 — 급수직강하 인상 완화 (스펙 §2-B)
    // 383 찌 · 원투 채비는 엔진 흘림 물리(core `RigDrift` — 물 흐름 · 대 끝 · 줄 장력)가 옮긴다. 아래 옛 물리는 루어만
    if (this.physDrift) {
      if (this.applyEngineDrift(dt)) return;
    } else {
      const frameParams: RigPhysicsParams = {
        ...this.rigParams,
        tackleWeightG: this.rigParams.tackleWeightG * Math.min(TUNING.zone.sinkMultCap, influence.sinkMult),
      };
      stepUnderwater(this.rig, {
        dtSec: dt, tide, params: frameParams,
        zLimitM: this.zLimitM, zMaxM: bedHereM,
        driftBrake: lt.driftBrake, baitLiftMps: lt.baitLiftMps,
      });

      // ── 루어/봉돌 침강 물리 — 조류 세기 × 유효무게 → 중력 (LURE_SINK_PHYSICS) ──
      // 무게가 조류 임계를 뚫어야 가라앉고, 못 뚫으면 표층에서 조류 방향으로 쓸린다.
      // 단일 루어 = 루어 무게 / 봉돌 채비(원투) = 봉돌 무게. 찌 채비는 기존 stepUnderwater 유지.
      const applySinkModel = (this.lureMode || this.surfMode) && !holding && !this.upKey.isDown;
      let rigSinkMps = 0;   // 312차 — 이번 프레임 채비 침강 속도(릴링 중 바닥을 따라 내려갈 때 이 속도로 — 순간 이동 없음)
      if (applySinkModel) {
        this.rig.baitZ = prevZ;   // stepUnderwater 수직 침강 취소 (수평 드리프트는 유지) — 이중적용 방지
        const bottom = this.getBottomDepthAt();
        // 312차 — 아래 릴링 블록과 같은 판정(베일(R)이 열려 있으면 감기지 않는다 — 옛 판정은 R + 좌클릭이면 채비가 중층에 얼었다)
        const retrieving0 = this.reeling && !this.bailOpen && this.time.now - this.pointerDownAt > 220;
        // 라인각 모델 rev2 — 실제 조류 속도(m/s)를 그대로 넘긴다 (구 cur01 클램프는 약~강조류를
        // 전부 1로 뭉개 약조류 침강을 막았음). 조류 존 보정(조경지대=잘 가라앉음 → θ↓ / 본류 θ↑)
        const curMps = Math.hypot(tide.x, tide.y);
        const threshMult = 1 / Math.max(0.3, influence.sinkMult);

        if (this.lureMode && this.lureSink?.sinkType === 'floating') {
          // 플로팅 루어 — 부력: 리트리브로 파고들고 멈추면 수면 복귀 (중력 침강 없음)
          if (retrieving0) {
            this.rig.baitZ = Math.min(bottom, this.rig.baitZ + this.lureSink.diveDepthPerRetrieve * 1.1 * dt);
          } else {
            this.rig.baitZ = Math.max(0.15, this.rig.baitZ - 0.9 * dt);
          }
          this.rig.settled = false;
          this.rigSwept = false;

        } else {
          // 싱킹 루어(무게=루어) / 봉돌 채비(무게=봉돌) — 조류×무게 침강
          const isSinkerRig = !this.lureMode && this.surfMode;
          const weightG = isSinkerRig ? InventoryStore.getSinkerWeightG() : InventoryStore.getLureRigWeightG();
          const body: SinkBodyType = isSinkerRig
            ? 'sinker' : (this.lureSpec ? lureBodyType(this.lureSpec.kind) : 'softPlastic');
          const sr = computeSinkRate(curMps, weightG, body, threshMult, this.rigSwept);   // 301 — 직전 스윕 상태 = 히스테리시스
          this.rigSwept = sr.swept;
          rigSinkMps = sr.sinkRateMps;
          if (retrieving0) {
            // 릴링 — 채비 상승은 아래 릴링 블록이 담당. 라인각만 상승각으로 표기.

          } else if (sr.swept) {
            // 조류 못 뚫음(스윕) → 침강이 거의 멎고(잔류 `residualSweptMps`) 조류 방향(하류)으로 쓸린다.
            // 301차 — **떠오르지 않는다**(사용자 「3g 봉돌도 물에 던지면 잠길 수밖에 … 무게는 침강 속도를 가를 뿐, 가볍다고 채비가 부상하는 건 말이 안 됨」).
            //   구 코드는 0.5m/s로 표층 0.2m까지 끌어올렸다 — 조류가 스윕각(72°) 경계에서 흔들리면 가라앉다 떠오르다를 반복해
            //   HUD 수심이 중간중간 위로 튀었다(리포트 「채비침강이 중간중간에 위로 떠오름」). 물에 없는 부력이라 뺐다.
            this.rig.baitZ = Math.min(bottom, this.rig.baitZ + sr.sinkRateMps * dt);
            const sweptDx = tide.x * TUNING.sink.sweptDriftK * dt;
            this.rig.floatX += sweptDx; this.rig.baitX += sweptDx;
            this.rig.settled = this.rig.baitZ >= bottom - 0.05;

          } else {
            // 임계 뚫음 → 종단속도 포화 침강 (초과 무게↑ = 빠름)
            this.rig.baitZ = Math.min(bottom, this.rig.baitZ + sr.sinkRateMps * dt);
            this.rig.settled = this.rig.baitZ >= bottom - 0.05;

            // 205차 — 물살이 센 물때에 봉돌이 가벼우면 바닥에서 구르며 하류로 끌린다
            // 207차 — 굴림 원인을 물살 · 파도로 나눴다. 파도는 거리(발 앞)로, 물살은 하류(옆)로 민다.
            //   구르지 않는 봉돌은 그 자리에 멈춘다(stepUnderwater의 수평 표류를 되돌린다).
            if (isSinkerRig && this.rig.settled) {
              if (anchorX && !retrieving0) { this.rig.baitX = anchorX.b; this.rig.floatX = anchorX.f; }
              if (this.sinkerHold.cause === 'current') {
                const rollDx = Math.sign(tide.x || 1) * TUNING.tidePhase.surfRollDriftMps * dt;
                this.rig.floatX += rollDx; this.rig.baitX += rollDx;
              }
            }
          }
        }
      }

      // ── 뒷줄견제(H) = 줄을 손으로 잡아 그 지점에 홀드 ──
      // 누른 순간 0.2m만 살짝 떠오른 뒤 정지. 침강/드리프트 없음(driftBrake 0),
      // 속조류에 의한 목줄 정렬(A)만 진행된다. (전유동 침강 정지도 이 로직이 포괄)
      if (holding) {
        if (this.holdAnchorZ === null) {
          this.holdAnchorZ = Math.max(0.25, prevZ - TUNING.hold.liftM);
        }
        // 뒷줄견제 = 원줄을 손끝으로 잡아 채비를 그 지점에 세움 — 거의 제자리(≈0.02m) 정지.
        // (구 HOLD_LIFT_M 2m 급상승 폐기 — 실제 뒷줄견제는 손가락 두 마디 수준)
        this.rig.baitZ = Math.max(this.holdAnchorZ, prevZ - TUNING.hold.liftRateMps * dt);
        this.rig.settled = false;
        // ── 찌는 그 자리에 멈추지만(driftBrake 0) 속조류가 목줄·미끼를 하류로 밀어
        //    downstream으로 펴진다 — 정렬도(A)가 오를수록·조류 셀수록 더 벌어져 "펴지는" 느낌.
        //    stepUnderwater가 baitX를 (멈춘)찌로 수렴시켜 수직으로 모으는 것을 여기서 덮어써,
        //    찌 하류로 목표 오프셋만큼 벌어지게 한다.
        const align = this.lineTension.alignmentIndex;
        const extendM = Phaser.Math.Clamp(tide.x * SUBRIG_EXTEND_K * (0.35 + 0.65 * align), -5, 5);
        const targetBaitX = this.rig.floatX + extendM;
        this.rig.baitX += (targetBaitX - this.rig.baitX) * Math.min(1, dt * 1.6);
      } else {
        this.holdAnchorZ = null;
      }

      // ── 리프트 (방향키 ↑ 홀드): 채비/루어를 수면 쪽으로 — 떼면 다시 침강 ──
      if (this.upKey.isDown) {
        this.rig.baitZ = Math.max(0.3, this.rig.baitZ - 1.1 * dt);
        if (this.rigPose !== 'twitch') { this.rigPose = 'lift'; this.poseTimer = 0.2; }
      } else if (this.rigPose === 'lift') {
        this.rigPose = 'fall';
        this.poseTimer = 1.2;
      }

      // ── 릴링 (좌클릭 홀드 220ms+): 거리 좁힘 + 화면 좌/우측에 따른 방향 당김 ──
      //   136차 — **베일이 열려 있으면 감을 수 없다**(스풀이 헛돈다). R을 떼야 회수가 시작된다.
      const spoolOpen = !!this.bailOpen;
      const retrieving = this.reeling && !spoolOpen && this.time.now - this.pointerDownAt > 220;
      let frameReelMps = 0;
      if (retrieving && !this.cfg.hole) {
        // 383 화면 왼쪽 · 오른쪽에 따라 당기던 규칙은 걷었다(사용자 결정 — 채비는 대 방향대로 · 찌 · 원투는 엔진 흘림 물리)
        const reelMps = 1.7;
        frameReelMps = reelMps;
        if (!this.fp3dSound) this.tickReelSound(dt, reelMps, 0.05);   // 211차 — 빈 채비 감는 딸깍(373 B — 엔진 소리가 켜져 있으면 엔진 기어 소리)
        this.distM = Math.max(0, this.distM - reelMps * dt);
        // 릴링하면 채비가 조금씩 상층으로 떠오른다 (루어 리트리브)
        const zReel0 = this.rig.baitZ;
        this.rig.baitZ = Math.max(0.3, this.rig.baitZ - 0.28 * dt);
        // 207차 — 원투 봉돌은 무거울수록 바닥을 긁으며 끌려온다(60g 이상은 거의 뜨지 않는다) — 여 위라면 이때 걸린다
        // 312차 — 옛 식(`baitZ = bed − (bed − baitZ) · liftK`)은 **매 프레임** 바닥까지의 높이를 liftK배로 줄였다(dt 없음).
        //   중층에 있던 채비도 감기 시작하면 0.15초 안에 바닥으로 꽂혔고(3호 11g · 60fps — 약 4m/s) 프레임 수에 따라 빠르기가 달랐다
        //   (사용자 리포트 「천천히 채비를 내리다가 … 릴링을 하니까 밑채비가 갑자기 땅에 가깝게 내려가 버리네」).
        //   지금: 떠오름은 무게대로(무거울수록 덜) · 바닥을 따라가는 것은 **이미 바닥에 있던** 무거운 봉돌만 · 내려갈 때는 그 채비의 침강 속도로.
        if (this.surfMode && !this.lureMode) {
          const liftK = Phaser.Math.Clamp(1 - InventoryStore.getSinkerWeightG() / 60, 0, 1);
          this.rig.baitZ = zReel0 - (zReel0 - this.rig.baitZ) * liftK;
          const clear = TUNING.seabed.rigClearanceM;
          const wasOnBed = prevZ >= bedHereM - clear - 0.05;
          const dragging = wasOnBed && liftK < 0.5;
          if (dragging) {
            const floor = this.seabed.depthAt(this.distM) - clear;   // 끌려온 자리의 바닥(아래 지형 관통 방지와 같은 여유)
            if (this.rig.baitZ < floor) this.rig.baitZ = Math.min(floor, this.rig.baitZ + Math.max(rigSinkMps, 0.3) * dt);
          }
          this.rig.settled = dragging;
        }
        if (this.rigPose !== 'twitch' && this.rigPose !== 'lift') this.rigPose = 'retrieve';

        // ── 채비 회수: 플레이어 발앞(0.5m)까지 다 감으면 회수 → 탑다운 복귀 (모든 조법 공통) ──
        if (this.distM <= 0.5) {
          this.retrieveRig();
          return;
        }
      } else if (this.rigPose === 'retrieve') {
        this.rigPose = 'idle';
      }

      // ── 지형 관통 방지 (스펙 §2-A — 핵심 버그 수정): 채비는 항상 바닥 위 clearance 유지 ──
      // stepUnderwater의 zMaxM은 '하강 한계'일 뿐 이미 깊이 내려간 채비를 끌어올리지 않는다.
      // 깊은 물에서 가라앉은 채비가 얕은 여밭(융기) 쪽으로 흘러/끌려오면 릴링 상승(0.28m/s)이
      // 융기 속도를 못 따라가 바닥을 파고들던 문제 — 매프레임 바닥 위로 부드럽게 끌어올린다.
      {
        const ceilFromBed = Math.max(0.3, this.seabed.depthAt(this.distM) - TUNING.seabed.rigClearanceM);
        if (this.rig.baitZ > ceilFromBed) {
          this.rig.baitZ = Math.max(ceilFromBed, this.rig.baitZ - TUNING.seabed.followRiseMps * dt);
          this.rig.settled = this.rig.baitZ >= ceilFromBed - 0.05;
        }
      }

      // ══ 136차 스풀 구속 — 채비 위치의 **마지막 심판** ══
      //  풀려나간 원줄(lineOutM)보다 채비가 멀어질 수는 없다. 줄이 팽팽해지면 채비는
      //  반지름 lineOutM 구면에 갇혀 **호를 그리며 끌려온다**(진자) — 조류에 밀릴수록 얕아지고,
      //  가라앉을수록 가까워진다. 이것이 "스풀 없이는 릴링하면 유저 쪽으로 당겨져 온다"의 정체다.
      //  R(베일 개방)을 누르면 줄이 계속 나가 채비가 조류를 타고 자유롭게 흘러간다(전유동·흘림).
      this.stepSpoolConstraint(dt, tide, spoolOpen, frameReelMps);
    }
    if (this.cfg.hole && this.applyHoleRig()) return;

    const hold = isHoldState(this.rig);
    const nearBottom = this.rig.baitZ >= Math.min(this.zLimitM, bedHereM) - 1.2;
    const inReef = nearBottom && this.seabed.isRockAt(this.distM);
    // 288차 — 어떤 고기가 오는가(스폰 · 미끼 친화)는 「발밑 바닥이 여인가」로 본다(미끼 높이와 무관).
    //  옛 판정은 여 위 중층 찌를 모래로 쳐서 벵에돔이 38% → 11%로 떨어졌다(입질 감사 F07). 미끼가 여에 닿았나(`inReef`)는 입질 확률 · 걸림 쪽만.
    const reefBottom = this.seabed.isRockAt(this.distM);
    // 밑밥 동조율 — 3D 파슬 (x 좌우 · d 원근거리 · z 수심) 최대 동조 (B-3)
    // rev2: 바닥층 미끼(국소 바닥 근처)는 코팅 파슬의 bottomSyncBonus 가산 대상 (§2-5)
    // 미끼(바늘) 위치 = 뒷줄견제 목줄 스트리밍 반영 (Task 5) — 밑밥 파슬과의 3D 겹침 판정
    const needle = this.needleSyncPos(tide);
    // 205차 — 물때 장르 조건: 찌(밑밥 띠·쌓인 밑밥) · 원투(봉돌 구름) · 루어 종류 · 구멍치기(수위)
    const tn = this.tideNow();
    const floatRig = !this.lureMode && !this.surfMode;
    const sync = maxChumSync(
      this.chumParcels,
      needle,
      { baitNearBottom: needle.z >= bedHereM - 1.2, horizSigmaMult: tn && floatRig ? chumBandSigmaMult(tn.flow01) : 1 },
    );
    this.chumSyncNow = sync;   // 405 찌 둘레 빛
    this.zakoSteal(needle, dt);   // 405 잡어
    let chumBankBonus = 0;
    if (tn && floatRig) {
      const rel = chumBankRelease(this.chumBank, tn.state.phase, dt, tn.k);
      this.chumBank = rel.bank;
      chumBankBonus = rel.syncBonus;
    }
    let tideGenreBite = 1;
    if (tn) {
      if (this.surfMode && !this.lureMode) {
        // 205차 봉돌 구름의 입질 몫만 쓴다 — 밑걸림 몫(×1.3)은 207차 끌림 거리가 대신한다(구르면 끌리고, 끌리면 걸린다)
        const sr = surfSinkerTide(tn.state.phase, tn.flow01, InventoryStore.getSinkerWeightG(), tn.k);
        tideGenreBite *= sr.biteMult;
      }
      if (this.cfg.hole) tideGenreBite *= holeWaterLevelMult(tn.level01, tn.k);
    }
    // 207차 — 원투 봉돌: 물살(205차 문턱) + 파도(파고 × 55g) 중 하나라도 이기면 구른다
    this.sinkerHold = this.surfMode && !this.lureMode && !this.cfg.hole
      ? sinkerHoldsBottom(tn?.flow01 ?? 0, ExternalDataStore.getWaveHeightM(this.cfg.region) ?? 0, InventoryStore.getSinkerWeightG())
      : SINKER_HOLDS;

    // ══ 207차 밑걸림 = 여 위를 끌린 거리 ══
    //  구 모델은 「여 위에 세워 둔 채」 5초 뒤 초당 25%로 걸렸다(멈춘 봉돌이 걸리는 모순 · 초반 퀘스트 붕괴).
    //  이제 이번 프레임 바닥 위를 움직인 거리(릴링 · 표류 · 굴림)만큼만 굴린다. 견제(H)로 줄을 잡으면 끌리지 않는다.
    const snagKind: SnagRigKind = this.lureMode ? 'lure' : this.surfMode ? 'sinker' : 'float';
    const snagRisk = getAreaSnagRiskMult(GameState.currentSpotId)
      * (this.lureSpec?.snagRiskMult ?? 1) * (this.castWx?.snagMult ?? 1)
      // 149차 — 콘크리트 블록 틈은 밑걸림이 기본값이다(그래서 저가 장비로 한다)
      * (this.cfg.hole?.snagRiskMult ?? 1) * this.snagQuestMult * KarmaStore.mult('snag');   // 356 C — 운
    this.lastSnagRisk = snagRisk;
    const snagGeom = {
      clearanceM: Math.max(0, bedHereM - this.rig.baitZ),
      inReef: this.seabed.isRockAt(this.distM),
      kind: snagKind, flow01: tn?.flow01 ?? Math.min(1, Math.hypot(tide.x, tide.y) / 0.6), riskMult: snagRisk,
    };
    // 381 B 구멍치기는 고패질로 위아래로 끌린다(틈 벽 · 바닥 블록에 걸린다)
    const dragM = holding || !this.dragPrev ? 0
      : this.cfg.hole ? Math.abs(this.rig.baitZ - this.dragPrev.z) : Math.hypot(this.rig.baitX - this.dragPrev.x, this.distM - this.dragPrev.d);

    // 273차 — 여 위를 끌린 만큼 줄이 긁힌다(걸리지 않아도 목줄은 상한다)
    if (snagGeom.inReef && dragM > 0 && !this.snagStuck) this.applyBottomDragWear(dragM, snagProximity(snagKind, snagGeom.clearanceM, snagGeom.flow01));
    const snagNow = !this.biteSeq.active && !this.pendingFish
      && Math.random() < snagDragChance({ ...snagGeom, dragM, dtSec: dt });

    // 미끼 종류 × 어종 선호도 친화도 (오라클 연동)
    //   193차 — 바늘마다 미끼가 다르면 끼운 미끼들의 평균(서로 다른 미끼 = 더 많은 어종에 말을 건다)
    const baitAffinity = this.rigBaitAffinity(reefBottom);
    // 193차 — 반짝이 깃 카드 채비만 단 채(미끼 없음): 전갱이만, 미끼를 끼웠을 때의 10%.
    //   이 자리에 전갱이가 없으면(지역·수심·홈타운 규제) 입질 자체가 없다
    //   306차 — 미끼를 다 따먹히고 반짝이 바늘만 남아도 같다 · 미끼 채비인데 물속 바늘이 비었으면(따먹힘 · 빈 칸) 입질이 없다
    const flasherMult = InventoryStore.flasherOnlyInWater()
      ? (candidateCount(this.buildSpawnCtx(reefBottom)) > 0 ? FLASHER_ONLY_BITE_MULT : 0)
      : InventoryStore.bareHookInWater() ? 0 : 1;
    // 바다낚시지수 API 캐시 → P_base 보정 (지수 1~5 → 0.7~1.4배)
    const indexModifier = ExternalDataStore.getRegionFishingIndexModifier(this.cfg.region);   // 288차 — 그 지역 지수(옛: 전국 목록 첫 지점)
    // 289차 — 철 밖 · 차가운 물 · 그 바다에 드문 고기뿐이면 무는 고기 자체가 적다(존재 가중의 빈도 몫 — `TUNING.presence.rate*`)
    this.presenceRate = presenceBiteRate(this.buildSpawnCtx(reefBottom));

    // ── 루어/지깅 액션 반응형 입질 (찌낚시=기다림 ↔ 루어=액션이 입질을 만든다) ──
    // 방치된 루어는 거의 물지 않고(0.15배), 리트리브/폴/트위칭 등 살아있는 움직임에
    // 반응한다. 폴링(떨어질 때)이 실제로 가장 잘 무는 순간. 메탈지그는 리프트앤폴
    // 지깅에 추가 보정 — 중대형 회유어 타겟은 루어 speciesWeightBias가 담당.
    this.lureActionMult = 1;
    if (this.lureMode) {
      const poseMult: Record<typeof this.rigPose, number> = {
        idle: 0.15, retrieve: 2.2, lift: 1.8, fall: 2.6, twitch: 3.0, hop: 2.0,
      };
      this.lureActionMult = poseMult[this.rigPose] * GameState.skillMult('lure_action');   // 222차 — 「루어 액션」
      // 패스트싱킹(메탈지그 등) 리프트앤폴 = 지깅 — 추가 보정
      if (this.lureSink?.sinkType === 'fast_sinking' && (this.rigPose === 'lift' || this.rigPose === 'fall')) {
        this.lureActionMult *= 1.3 * GameState.skillMult('jig_efficiency');   // 222차 — 「지깅 숙련」
      }
      // 205차 — 루어 종류별 물때 반응(지그·미노우 중물 · 에기 물돌이 · 타이라바 정조 약세 · 바닥 웜 초물)
      if (tn) this.lureActionMult *= lureKindTideMult(this.lureSpec?.kind, tn.state.phase, tn.flow01, tn.k);
    }

    const tick = this.biteEngine.update({
      dtSec: dt,
      // 조경지대(Hit Zone) 1.6배 / 본대조류 0.35배 — 조류 존 입질 배율
      // × 피딩타임 활성도(계절/조류/날씨) × 필드 이벤트(보일링 링/스쿨 히트) 보너스
      baseProbPerSec: 0.035 * baitAffinity * indexModifier * this.presenceRate * this.driftBiteK(influence) * this.lureActionMult
        // 136차 — 고장난 채비는 입질을 깎는다 (찌 부력 변성 ×0.78 / 루어 부분 파손 ×0.72)
        * gearBiteMult(InventoryStore.rigFloat?.fault)
        * gearBiteMult(this.lureMode ? InventoryStore.rigLure?.fault : undefined)
        * this.feeding.activity * (this.cfg.fieldEvent?.biteMult ?? 1) * this.skillBiteMult()
        // 193차 — 미끼 수(+2%씩) · 이웃한 같은 미끼(+1%) · 한 바늘에 두 미끼(바늘마다 +2%) · 반짝이 단독(전갱이 10%)
        * InventoryStore.rigBiteMult() * flasherMult * tideGenreBite
        // 248차 — 땅지렁이는 바닷물에서 늘어진다
        * this.baitSoakMult(),
      inReefZone: inReef,
      isHold: hold,
      alignmentIndex: this.lineTension.alignmentIndex,
      isHoldingLine: holding,
      // 동조→입질 배율 스케일 (TUNING.chumSync.syncToBiteMul — balance 튜닝)
      chumSyncRate: Math.min(1, sync * TUNING.chumSync.syncToBiteMul * GameState.skillMult('chum_sync') + chumBankBonus),   // 222차 — 「밑밥 감각」
      // 207차 — 엔진의 「세워 두면 걸리는」 타이머는 끈다(0). 밑걸림은 위 끌림 거리 모델이 굴린다.
      snagRiskMult: 0,
    });
    this.lastBiteProbPerSec = tick.probPerSec;

    // ── 입질 시퀀스 진행 (초릿대 굽힘/찌 잠김 구동) ──
    const seq = this.biteSeq.update(dt);

    // 잠김 깊이 = TUNING.float.biteDip* 데이터 재매핑 (core 기본 진폭 0.05/0.10/0.25 대비 배율 —
    // 1단계 살짝 / 2단계 더 깊이 / 3단계 쭉. core BiteSequenceEngine은 불변)
    const dipScale = seq.activeStage === 1 ? TUNING.float.biteDipS1M / 0.05
      : seq.activeStage === 2 ? TUNING.float.biteDipS2M / 0.10
        : seq.activeStage === 3 ? TUNING.float.biteDipS3M / 0.25 : 1;
    this.floatSinkM = seq.floatSinkM * dipScale;
    // 렌더용 잠김은 부드럽게 보간 — 입질 dip은 빠르게 내려가고, 어신이 끝나면(floatSinkM→0)
    // 급전환 없이 원래 수면 높이로 스르르 떠오른다 ("분기점 즉시전환 금지" 원칙)
    this.floatSinkVisM += (this.floatSinkM - this.floatSinkVisM) * Math.min(1, dt * 8);
    // 3단계(완전 흡입) 진입 = 구멍찌 완전 잠김 래치 (파이트 진입 시에도 래치 — attemptHookset)
    if (seq.activeStage === 3) 
    // 단계 진입 순간 1회 이펙트 (파문/느낌표/쉐이크 — 강도별)
    if (seq.activeStage !== this.prevStage) {
      if (seq.activeStage === 3) shakeScreen(this, 160, 0.003);   // 373 — 찌 · 초릿대는 3D가 보인다 · 3단계만 손에 툭
      // 첫 입질(1단계) 진입 순간 — 게임을 멈추고 "입질 읽기 · 챔질 타이밍" 튜토리얼 (116차 ② —
      //   챔질한 뒤에 타이밍 설명이 뜨던 것을 **입질 시작 시점**으로)
      if (seq.activeStage !== null && this.prevStage === null && !GameState.getFlag('guideSeen.bite') && !this.fp3d) {
        this.openTutorial('bite');
      }
      this.prevStage = seq.activeStage;
    }
    if (seq.ended) {
      // 챔질 없이 어신 종료 — 물고기가 미끼를 따먹고 떠남.
      // 강한 입질(3단계)로 찌가 완전 잠겼던 래치를 여기서 해제해, 챔질 타이밍을 놓쳐도
      // 찌가 원래대로 다시 떠오르게 한다 (floatSinkVisM 보간으로 부드럽게 상승·재등장).
      //   306차 — 「끝났다」는 끝난 틱에 한 번만 온다(옛 엔진은 매 틱 참이라 매 프레임 미끼를 하나씩 먹혀 가방의 미끼가 전부 사라졌다).
      //   따먹힌 바늘은 이번 캐스팅 동안 빈 바늘이다 — 가방에 남은 미끼가 물속에서 저절로 다시 꿰이지 않는다.

      this.pendingFish = null;
      const stolen = InventoryStore.hookNeedsBait() ? InventoryStore.stripBittenBait() : null;
      this.refreshCoolerUi();
      this.flashState(stolen && InventoryStore.bareHookInWater()
        ? '입질이 끊겼습니다 — 미끼를 따먹힌 것 같습니다. 빈 바늘로는 물지 않습니다.'
        : '입질이 끊겼습니다 — 미끼를 따먹혔을 수 있습니다.');
    }

    // ── 입질 유도 — 1~2단계 중 릴링 1초 유지 or 뒷줄견제(H) → 70% 3단계 승격 ──
    if (this.biteSeq.active) {
      this.provokeReelT = this.reeling ? this.provokeReelT + dt : 0;
      if (hold || this.provokeReelT >= 1) {
        if (this.biteSeq.provoke() === 'escalated') {
          this.flashState('입질 유도 성공 — 미끼가 움직이자 반응이 커집니다!');
        }
      }
    } else {
      this.provokeReelT = 0;
    }

    // ── UI 게이지 갱신 ──
    // 207차 — 「밑걸림 주의」는 여 위를 **움직이는** 동안만(멈춘 채비는 걸리지 않는다)
    if (snagNow) {
      this.enterSnagStuck(snagKind);
    } else if (tick.event === 'bite' && !this.biteSeq.active && !this.pendingFish
      // 288차 — 이 자리 · 이 미끼로 올 고기가 하나도 없으면 입질이 아니다(옛 `spawnFish`는 빈 후보에서 55종 아무거나 뽑았다 — 입질 감사 F26)
      && candidateCount(this.buildSpawnCtx(reefBottom)) > 0) {
      // 입질 발생 → 어종 결정 + 입질 시퀀스 시작 (파이팅은 챔질 성공 시에만)
      //   193차 — 미끼를 단 바늘 하나가 물린다: 그 바늘의 미끼가 어종을 정하고, 소모도 그 바늘에서만 일어난다
      InventoryStore.pickBittenBait();
      const biteCtx = this.buildSpawnCtx(reefBottom);
      this.pendingFish = spawnFish(biteCtx);
      this.rollSchool(biteCtx, this.pendingFish);   // 195차 — 열기·전갱이 무리 걸림(제철 + 입질 확률 50% 이상)
      this.biteSeq.start({
        speciesId: this.pendingFish.speciesId,
        biteProbPerSec: tick.probPerSec,
        // 구멍 봉돌 장착 시 예신 단계가 길어져 챔질 피드백이 완만 (+15%)
        stageTimeScale: InventoryStore.getBiteFeedbackMult(),
      });
      this.stateText.setText(this.surfMode
        ? '입질 감지! 초릿대 끝을 지켜보세요'
        : '입질 감지! 초릿대를 지켜보세요');
    }
  }

  /**
   * 205차 — 지금 물때(30초 캐시): 단계 · 사리 세기 · 물살 0~1 · 수위 0~1 · 지역 계수(동해 0.3).
   * 홈타운(실물때 없음)은 null — 물때 공략 규칙을 전부 끈다.
   */
  private tideNow(): { state: TideFlowState; strength: number; flow01: number; level01: number; k: number } | null {
    if (this.cfg.region === 'hometown') return null;
    const nowMs = Date.now();
    if (!this.tideNowCache || nowMs - this.tideNowCache.at > 30_000) {
      const state = tideFlowStateAt(new Date(nowMs));
      const strength = calculateTideInfo().currentStrength;
      this.tideNowCache = {
        at: nowMs, state, strength,
        flow01: tideFlow01(state, strength, tideRegionFlowK(this.cfg.region)),
        level01: tideWaterLevel01(state),
        k: tideRegionK(this.cfg.region),
      };
    }
    return this.tideNowCache;
  }
  private tideNowCache: { at: number; state: TideFlowState; strength: number; flow01: number; level01: number; k: number } | null = null;
  /** 206차 — 퀘스트 첫 진행 밑걸림 배율(`TUNING.snag.questFirstMult` · 캐스팅마다 판정) */
  private snagQuestMult = 1;
  /** 207차 — 프레임 시작 때 미끼 위치 — 이번 프레임 바닥 위를 끌린 거리를 잰다 */
  private dragPrev: { x: number; d: number; z: number } | null = null;
  /** 207차 — 원투 봉돌이 물살 · 파도에 구르는가 */
  private sinkerHold: SinkerHoldResult = SINKER_HOLDS;
  /** 207차 — 마지막 입질 확률(초당)과 밑걸림 위험 배율 — 거치대 스냅샷에 넘긴다 */
  private lastBiteProbPerSec = 0;
  private lastSnagRisk = 1;
  /**
   * 207차 — 걸린 채 멈춘 상태. 찌는 살짝 잠긴 채 거의 멈춰(속조류에 들락날락) 있고,
   * 원투 · 루어는 초릿대가 휜 채 떨림이 없다. 감거나 챔질하거나 견제하면 그때 대처 창이 뜬다.
   */
  private snagStuck: { at: number; anchorX: number; anchorD: number; anchorZ: number; floatX: number; kind: SnagRigKind } | null = null;
  /** 375(2) 창 모드 거치 — 대 · 손을 뺀 화면을 그린 프레임 수(-1 = 거치 중 아님) */
  private windowParkFrames = -1;
  /** 375(2) 펼친 화면의 다른 거치대 창 줄 */
  private parkRow?: RodHolderWindows;
  /** 205차 — 물때 고인 밑밥 저장량 0~1(찌) */
  private chumBank = 0;

  /**
   * 204차 — 조류 엔진에 넣는 「물때 시계」(시간). 엔진은 |sin(2π/12.5 × t)|로 유속을 정하는데,
   * 벽시계를 넣으면 만조·간조 시각과 위상이 어긋났다(HUD는 만조인데 물살은 최강 — 조사 보고서 P0).
   * 직전 극점 이후 경과를 반주기(6.25h)에 펼쳐 넣으면 만조·간조(물돌이)에 0, 중들물·중날물에 최대가 된다.
   * 홈타운(실물때 없음)은 벽시계 그대로.
   */
  private tideClockHours(): number {
    const now = new Date();
    if (this.cfg.region === 'hometown') return kstHourFloat(now);
    // 1분 캐시 — 매 프레임 극점 계산을 피한다
    if (!this.tideClock || now.getTime() - this.tideClock.at > 60_000) {
      const st = tideFlowStateAt(now);
      const half = Math.max(60, st.minutesSinceExtreme + st.minutesToNextExtreme);
      this.tideClock = { at: now.getTime(), since: st.minutesSinceExtreme, half };
    }
    const since = this.tideClock.since + (now.getTime() - this.tideClock.at) / 60_000;
    return 6.25 * Math.min(1, since / this.tideClock.half);
  }
  private tideClock: { at: number; since: number; half: number } | null = null;

  /** 피딩타임 활성도 갱신 — 계절 시간창 × 물때/조류 × 날씨 (실데이터 캐시) */
  private refreshFeedingActivity(): void {
    const tide = calculateTideInfo();
    this.feeding = computeFeedingActivity({
      hour: kstHourFloat(),   // 288차 — KST(입질 감사 F13)
      month: Number(kstParts().mo),
      tidePhase: tide.tidePhase,
      minutesToNextTide: tide.minutesToNextTide,
      nextTideType: tide.nextTideType,
      weatherKind: ExternalDataStore.getWeatherKind(this.cfg.region),
      regionProfile: feedingRegionProfileOf(this.cfg.region),
      // 204차 — 물때 흐름 8단계(초들물 최고 · 끝날물 소강 · 깊은 자리는 날물 감소 완화)
      flowPhase: this.cfg.region === 'hometown' ? undefined : tideFlowStateAt().phase,
      deepSpot: this.cfg.zMaxM >= 15,
    });
  }

  /**
   * 193차 — 끼운 미끼들의 평균 친화도. 같은 미끼는 한 번만 센다(종류가 다양할수록 여러 어종에 말을 건다).
   * 미끼가 없으면(루어·반짝이 단독) 기존 한 키 경로.
   */
  private rigBaitAffinity(inReef: boolean): number {
    const ctx = this.buildSpawnCtx(inReef);
    if (!InventoryStore.hookNeedsBait()) return getBaitAffinity(ctx);
    const keys = [...new Set(InventoryStore.rigBaitItems().map((it) => baitKeyOf(it) ?? 'krill'))];
    if (keys.length <= 1) return getBaitAffinity(ctx);
    return keys.reduce((a, k) => a + getBaitAffinity({ ...ctx, baitKey: k }), 0) / keys.length;
  }

  /** 현재 채비 미끼 → BaitKey 매핑 (루어 장착 시 'lure') */
  private currentBaitKey(): BaitKey {
    // 바늘 소켓의 루어(가짜미끼)가 미끼보다 우선 — 루어 채비는 미끼 소켓이 비어 있다
    if (!InventoryStore.hookNeedsBait()) return 'lure';
    // 193차 — 입질 중이면 문 바늘의 미끼, 아니면 첫 미끼(반짝이 단독은 미끼가 없어 'krill' — 전갱이 기준 친화도)
    const item = InventoryStore.bittenBait ?? InventoryStore.rigBaitItems()[0];
    if (!item) return 'krill';
    if (item.subCategory === '바늘/훅') return 'lure';
    // 192차 — 분류기는 채비창(권장 미끼 대조)과 같은 것을 쓴다
    return baitKeyOf(item) ?? 'krill';
  }

  /**
   * 투척 지점 국소 수심 (m) — 침강 하한.
   * 현재는 해저 지형 프로필 기반. 추후 실지형/어탐 기능이 이 함수를 교체한다.
   */
  private getBottomDepthAt(): number {
    return this.seabed.depthAt(this.distM);
  }

  /** 오라클 스폰/친화도 컨텍스트 구성 (루어 스펙 데이터 소비) */
  /** 스킬 트리 입질 배율 (122차) — 입질 감각 × 궂은날(비·눈) × 야간 */
  private skillBiteMult(): number {
    const wk = ExternalDataStore.getWeatherKind(this.cfg.region);
    const foul = wk === 'rain' || wk === 'shower' || wk === 'sleet' || wk === 'snow';
    return GameState.skillMult('bite_chance') * (foul ? GameState.skillMult('weather_bite') : 1) * (isNightNowKst() ? GameState.skillMult('night_bite') : 1)
      * TitleStore.biteMultNow(foul)   // 203차 · 204차 — 단 타이틀 효과(입질 · 밤/새벽 · 물때 단계 · 궂은 날)
      * KarmaStore.mult('bite')   // 356 C — 보이지 않는 운(오늘 듣는 갈래면 ±3% 안)
      * GameState.foodBuffMods.biteMult   // 404차 — 음식 효과 「섬의 밥상」(옥돔구이)
      * (1 + (HomeStore.care.sendOffActive ?? 0))   // 365차 — 반려동물 배웅(그날 첫 출조 · 정 100 = +4%)
      * (this.castTangled ? 0.3 : 1);   // 371(6) 엉킨 채비(착수 물리) — 미끼가 제대로 서지 않는다
  }

  private buildSpawnCtx(inReef: boolean): SpawnContext {
    const kp = kstParts();   // 288차 — 기기 시간대가 아니라 KST(입질 감사 F13 — 채집은 232차에 고쳤다)
    const tnSpawn = this.tideNow();
    const ctx: SpawnContext = {
      depthZ: this.rig.baitZ,
      zMax: this.cfg.zMaxM,
      region: this.cfg.region,
      tidePhase: calculateTideInfo().tidePhase,
      month: Number(kp.mo), day: Number(kp.d),
      // 204차 — 물돌이·끝들물 대물 가중(205차 — 동해 감쇠) · 205차 어종별 물때 선호 · 단계 대물
      // 222차 — 「대물 운」은 물때 대물 가중에 더해진다(0~1로 묶임)
      sizeBias: Math.min(1, (tnSpawn ? regionalSizeBias(tideFlowSizeBias(tnSpawn.state.phase), tnSpawn.k) : 0) + GameState.skillBonus('big_fish_luck')),
      flowPhase: tnSpawn?.state.phase,
      tideStrength01: tnSpawn?.strength,
      tideRegionK: tnSpawn?.k,
      baitKey: this.currentBaitKey(),
      inReef,
      // 378차(F08) — 바위 아닌 바닥은 모래 · 진흙으로 가른다(구역 진흙 몫 · 던진 거리 4m 조각마다 · 같은 자리면 늘 같은 바닥)
      softBottom: softBottomKindAt(GameState.currentSpotId, this.cfg.region, this.distM),
      // 288차 — 밤은 게임 전체가 쓰는 철 따라 바뀌는 밤(겨울 17~07시 · 화면 · 밤 스킬과 같다 — 옛 20~05시 고정은 겨울 초저녁을 낮으로 쳤다)
      isNight: isNightNowKst(),
      // KOSIS 시도별 어획량 캐시 → 지역 어종 스폰 가중치(289차 — 약한 보정 1.0~1.3 · 지역의 주 신호는 바다 가중이다)
      catchWeightBySpecies: ExternalDataStore.getCatchWeights(this.cfg.region),
      // 289차 — 존재 가중(바다 · 계절 · 수온): 실측 수온이 있으면 그것, 없으면 core가 지역 × 달 평년 수온을 쓴다 ·
      //   진행 중인 이야기가 찾는 어종은 그 자리에서도 아주 드물지는 않게(사용자 결정 D1)
      waterTempC: ExternalDataStore.getWaterTempC(this.cfg.region),
      storyTargets: StoryStore.rodCatchTargets(),
    };
    // 루어 스펙 → 타겟 가중/스폰 바인딩/서식 성향 (하드코딩 금지, 데이터 소비)
    const lure = this.lureSpec;
    if (lure) {
      if (lure.spawnBinding?.length) ctx.speciesFilter = lure.spawnBinding;
      if (lure.speciesWeightBias) ctx.speciesWeightBias = lure.speciesWeightBias;
      if (lure.targetHabitatBias?.length) ctx.habitatBias = lure.targetHabitatBias;
      // 루어 총중량 → 크기 등급(tier) 가중 (큰 지그일수록 대물, 소형은 항상 가능)
      ctx.lureWeightG = InventoryStore.getLureRigWeightG();
    }
    // 149차 구멍치기 — 구멍에 숨은 것들이 나온다(가중이지 필터가 아니다). 블록 틈 = 구조물·암초.
    const hole = this.cfg.hole;
    if (hole) {
      ctx.speciesWeightBias = { ...hole.speciesBias, ...ctx.speciesWeightBias };
      ctx.habitatBias = ['reef', 'structure'];
    }
    // 192차 — 채비 세트의 대상어종 가중(타이라바 → 참돔) + 비권장 미끼 페널티(대상어종 가중 −92%)
    const rigBias = InventoryStore.rigSpeciesBias();
    if (Object.keys(rigBias).length) ctx.speciesWeightBias = { ...ctx.speciesWeightBias, ...rigBias };
    // 홈타운(집 앞 바다) 어획 규제 — 볼락류 + 보리멸만 (초보 구역. 루어 바인딩보다 우선)
    if (this.cfg.region === 'hometown') ctx.speciesFilter = HOMETOWN_SPECIES;
    // 193차 — 반짝이 깃 카드 채비 단독(미끼 없음) = 전갱이만 덤빈다(기존 필터와 교집합 — 홈타운엔 없다)
    if (InventoryStore.flasherOnlyInWater()) {   // 306차 — 미끼를 다 따먹혀 반짝이 바늘만 남은 때도
      ctx.speciesFilter = ctx.speciesFilter
        ? ctx.speciesFilter.filter((id) => id === FLASHER_TARGET_SPECIES)
        : [FLASHER_TARGET_SPECIES];
      // 필터가 비면 spawnFish가 전 어종으로 폴백하므로, 없는 어종 id를 넣어 후보 0을 유지한다
      if (ctx.speciesFilter.length === 0) ctx.speciesFilter = ['__none__'];
    }
    // 포말지대(농어 야간 예외) — 발앞 반탄류(counter) 존이 백파·포말대에 해당
    ctx.inWashZone = this.lastTidal?.zone === 'counter';
    // 필드 이벤트(보일링/스쿨링) 착수 보너스 — 어종 가중 병합 + tier 상향
    const ev = this.cfg.fieldEvent;
    if (ev) {
      if (ev.speciesBias) ctx.speciesWeightBias = { ...ev.speciesBias, ...ctx.speciesWeightBias };
      if (ev.tierBoost) ctx.eventTierBoost = true;
    }
    // 356 C — 보이지 않는 운: 오늘 듣는 갈래만(드문 고기 몫 · 큰 개체 쪽으로 아주 조금) — 화면에는 나오지 않는다
    const kRare = KarmaStore.mult('rare'), kBig = KarmaStore.mult('big');
    if (kBig !== 1) ctx.sizeBias = Math.max(0, Math.min(1, (ctx.sizeBias ?? 0) + (kBig - 1) * 2));
    if (kRare !== 1) {
      const bias: Partial<Record<string, number>> = { ...ctx.speciesWeightBias };
      for (const f of FISH_DATABASE) if (f.rarity === 'rare' || f.rarity === 'epic' || f.rarity === 'legendary') bias[f.id] = (bias[f.id] ?? 0) + (kRare - 1);
      ctx.speciesWeightBias = bias;
    }
    return ctx;
  }

  // ═══════════════════════════════════════════════════════════════
  // 136차 — 밑걸림 대처 (즉시 손실 → 플레이어 선택)
  // ═══════════════════════════════════════════════════════════════

  /**
   * 밑걸림 발생 — 구현 전에는 곧바로 원줄을 끊고 채비를 통째로 잃었다.
   * 이제 **어떻게 대처할지 고르게 한다**(사용자 지시).
   *  ① 로드 위로 끌어당기기 — 살살 들어 빼낸다. 10 / 10 / 30 / 50 (완전 회수 → 전량 손실)
   *  ② 로드 뒤로 당겨 끊기 — 100% 채비 손실. 도래 위가 남느냐만 반반.
   * 어느 쪽이든 로드에는 무리가 간다 — 라인이 로드 등급보다 과하게 강하면 절지 파단 위험.
   */
  // ═══════════════════════════════════════════════════
  // 207차 — 밑걸림 관찰 상태 · 봉돌 안착 · 거치대
  // ═══════════════════════════════════════════════════

  /** 바닥에 안착해 구르지 않는 원투 봉돌 — 물살 · 표류가 옮기지 못한다 */
  private sinkerAnchored(): boolean {
    return this.fpState === 'drift' && this.surfMode && !this.lureMode && !this.cfg.hole
      && this.rig.settled && !this.sinkerHold.rolling && !this.reeling && !this.hKey?.isDown && !this.upKey?.isDown;
  }

  /**
   * 걸렸다 — 곧바로 창을 띄우지 않는다. 채비는 그 자리에 박히고, 화면이 단서를 준다:
   *  - 찌: 쑥 잠기지 않고 **살짝 잠긴 채 거의 멈춰** 있다(속조류가 당길 때마다 들락날락).
   *  - 원투 · 루어: 초릿대가 **휜 채 떨림이 없다**.
   * 감거나 · 채거나 · 견제하면 그때 「바닥이다」를 알고 대처 창이 뜬다.
   */
  private enterSnagStuck(kind: SnagRigKind): void {
    this.snagStuck = {
      at: this.time.now, kind,
      anchorX: this.rig.baitX, anchorD: this.distM, anchorZ: this.rig.baitZ, floatX: this.rig.floatX,
    };
    this.biteSeq.reset();
    this.pendingFish = null;
    this.prevStage = null;
    this.reeling = false;   // 감던 손이 그대로면 바로 창이 뜬다 — 한 번 놓고 다시 감아야 한다
    this.stateText.setText(kind === 'float'
      ? '찌가 살짝 잠긴 채 움직이지 않는다'
      : kind === 'sinker' ? '초릿대가 휜 채 그대로다 — 떨림이 없다' : '줄이 팽팽한데 루어가 움직이지 않는다');
  }

  /** 걸린 채 멈춘 프레임 — 그림만 움직이고, 감기 · 견제가 들어오면 대처 창 */
  private updateSnagStuck(dt: number, tide: TideVector): void {
    const st = this.snagStuck!;
    const T = TUNING.snag;
    this.rig.baitX = st.anchorX; this.distM = st.anchorD; this.rig.baitZ = st.anchorZ;
    this.rig.settled = true; this.rig.driftSpeed = 0;
    const t = (this.time.now - st.at) / 1000;
    if (st.kind === 'float') {
      // 찌는 걸린 목줄에 묶여 하류로 조금 기울고, 속조류가 당길 때마다 살짝 더 잠겼다 떠오른다
      const lean = Phaser.Math.Clamp(tide.x * 1.2, -0.9, 0.9);
      st.floatX += (st.anchorX + lean - st.floatX) * Math.min(1, dt * 0.8);
      this.rig.floatX = st.floatX;
      const tug = Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 0.31 + 1.2));
      this.floatSinkM = T.stuckDipM + T.stuckBobAmpM * (tug * 2 - 0.6);

    } else {
      // 초릿대 — 일정하게 휜 채(물고기의 떨림 · 리듬이 없다)
      this.floatSinkM = 0;

    }
    this.floatSinkVisM += (this.floatSinkM - this.floatSinkVisM) * Math.min(1, dt * 4);
  }

  /**
   * 381 B 구멍치기 — 채비 깊이 · 바닥 닿음은 3D 엔진이 정한다(베일 열고 스르르 · 바닥 톡 · 고패질).
   * 게임은 그 깊이로 입질 · 밑걸림(위아래로 끌린 거리)을 굴린다. 고패질 톡마다 리액션 찬스.
   * @returns 다 감아 들여 회수했으면 true(이번 프레임 끝)
   */
  private applyHoleRig(): boolean {
    const hs = this.fp3d?.api?.screen().hole;
    if (!hs) return false;
    this.distM = this.cfg.castDistanceM;
    this.rig.floatX = 0; this.rig.baitX = 0;
    this.rig.baitZ = Math.max(0.3, hs.depth);
    this.rig.settled = hs.onBottom;
    if (hs.taps > this.holeTaps) this.biteEngine.triggerReactionLift();
    this.holeTaps = hs.taps;
    if (hs.L > 0.5) this.holeWasDown = true;
    if (this.holeWasDown && hs.L <= 0.05) { this.holeWasDown = false; this.retrieveRig(); return true; }
    return false;
  }
  private holeTaps = 0;
  private holeWasDown = false;

  /** 거치할 수 있나 — 원투 봉돌이 바닥에 안착 · 입질 · 걸림 없음 · 거치대 보유 */
  private canPark(): boolean {
    return this.fpState === 'drift' && this.surfMode && !this.lureMode && !this.cfg.hole
      && this.rig.settled && !this.snagStuck && !this.biteSeq.active && !this.pendingFish
      // 208차 — 거치대 여러 대: 상한(`maxHolders` 3)과 가진 거치대 수 중 작은 쪽까지
      && !this.guideHub && GameState.parkedRods.length < Math.min(TUNING.rodHolder.maxHolders, InventoryStore.rodHolderCount());
  }

  // ═══════════════════════════════════════════════════
  // 375(2) 창 모드 거치 — 걸어 나가면 저절로 거치대에 건다(사용자 결정)
  // ═══════════════════════════════════════════════════

  /** 지금 걸어 둘 수 있나(필드가 걸어 나갈 때 묻는다) */
  canWindowPark(): boolean { return this.windowed && this.windowParkFrames < 0 && this.canPark(); }

  /** 거치 시작 — 엔진이 대 · 손을 뺀 화면을 그리게 한다(필드가 그 한 장을 찍는다) */
  windowParkBegin(): void { if (this.canWindowPark()) this.windowParkFrames = 0; }

  /** 대 · 손을 뺀 화면이 텍스처에 실렸나 */
  windowParkReady(): boolean { return this.windowParkFrames >= 3; }

  /** 거치 마침 — 채비를 물속에 둔 채 끝낸다. 필드가 그 자리에 거치대를 세운다(`fp_park`) */
  windowParkCommit(): void {
    if (this.windowParkFrames < 0) return;
    this.registry.set('fp_park', this.parkRequest());
    this.biteSeq.reset();
    this.fpState = 'result';
    this.scene.stop();
  }

  /** 거치 스냅샷 — 1인칭 채비 상태 그대로(필드 `RodHolderSystem.park`) */
  private parkRequest(): ParkRequest {
    return {
      launch: {
        zMaxM: this.cfg.zMaxM, castDistanceM: this.cfg.castDistanceM, reefSeed: this.cfg.reefSeed,
        shoreKind: this.cfg.shoreKind, spotKind: this.cfg.spotKind, footing: this.cfg.footing, tideLiftM: this.cfg.tideLiftM,
      },
      rig: {
        distM: this.distM, floatX: this.rig.floatX, baitX: this.rig.baitX, baitZ: this.rig.baitZ,
        settled: this.rig.settled, lineOutM: this.spool.lineOutM,
      },
      biteProbPerSec: this.lastBiteProbPerSec,
      onReef: this.seabed.isRockAt(this.distM),
      snagRisk: this.lastSnagRisk,
      sinkerG: InventoryStore.getSinkerWeightG(),
    };
  }

  /** 거치대에서 다시 잡았다 — 걸어 둔 채비 그대로(캐스팅 · 침강 연출 없이) */
  private restoreParked(rig: ParkedRigSnapshot, phase: ParkedRodPhase): void {
    this.distM = rig.distM;
    this.rig.floatX = rig.floatX; this.rig.baitX = rig.baitX; this.rig.baitZ = rig.baitZ;
    this.rig.settled = rig.settled; this.rig.driftSpeed = 0;
    this.spool.lineOutM = Math.max(this.spool.lineOutM, rig.lineOutM);
    this.sinkCameoStart = 0;
    this.viewCenterX = rig.floatX;
    if (phase === 'snagged') {   // 걸린 채 집어 들었다 — 풀기는 1인칭 손동작(381 A)
      this.enterSnagStuck('sinker');
    } else if (phase === 'bite') {
      // 초릿대가 움직이는 중에 잡았다 — 입질 시퀀스가 이어진다(챔질은 플레이어 몫)
      InventoryStore.pickBittenBait();
      const ctx = this.buildSpawnCtx(this.seabed.isRockAt(this.distM));
      this.pendingFish = spawnFish(ctx);
      this.rollSchool(ctx, this.pendingFish);
      this.biteSeq.start({ speciesId: this.pendingFish.speciesId, biteProbPerSec: 0.2, stageTimeScale: InventoryStore.getBiteFeedbackMult() });
      this.stateText.setText('초릿대 끝이 까딱거린다');
    } else if (phase === 'hooked') {
      // 209차 — 지켜보지 않는 사이 고기가 스스로 걸렸다. 집어 드는 순간 파이팅이다(챔질 없음)
      InventoryStore.pickBittenBait();
      const ctx = this.buildSpawnCtx(this.seabed.isRockAt(this.distM));
      this.pendingFish = spawnFish(ctx);
      this.rollSchool(ctx, this.pendingFish);
      this.enterFight();
      this.stateText.setText('걸려 있던 고기가 차고 나간다');
    } else {
      this.stateText.setText('거치대에서 낚싯대를 집었다');
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // 209차 — 걸어 둔 다른 낚싯대(1인칭 중에도 굴린다 · 평면 판 위 칩 · 알림 한 줄)
  // ═══════════════════════════════════════════════════════════════

  /** 이 맵에 걸어 둔 내 낚싯대 — 창 줄 · 굴림 대상 */
  private parkedHere(): typeof GameState.parkedRods {
    const key = GameState.parkedRods.find((r) => r.regionId === this.cfg.region)?.mapKey;
    return key ? GameState.parkedRods.filter((r) => r.mapKey === key) : [];
  }

  private tickParkedRods(deltaMs: number): void {
    // 375(2) 창 모드(기다림 창)에서는 필드가 살아 있어 필드가 굴린다 — 두 번 굴리지 않는다
    if (this.windowed) return;
    this.parkRow?.update(deltaMs / 1000);
    const fn = this.registry.get('rodHolderTick') as
      ((ms: number, tangle: number) => { n: number; event: ParkedRodEvent; msg: string }[]) | undefined;
    if (!fn) return;
    const fighting = this.fpState === 'fighting' && !!this.fight;
    const tangle = fighting && Math.abs(this.fleeLatM) >= TUNING.rodHolder.fightTangleLateralM
      ? TUNING.rodHolder.fightTanglePerSec : 0;
    const evs = fn(deltaMs, tangle);
    if (evs.length) this.parkRow?.flash(evs[evs.length - 1].msg.replace(/^\[[^\]]*\]\s*/, ''));
  }

  /**
   * 381 A 엔진이 밑걸림을 풀었다 · 끊었다 — 손동작(대를 크게 흔들기 · 줄 늦추고 기다리기 · 계속 감아 당기기)이 정한다.
   * 옛 대처 창(「끌어당기기 · 끊기」 확률표)은 없앴다(사용자 결정) — 끊길 때 잃는 것은 가장 약한 곳(372(4) 엔진 `weakParts`).
   */
  private onFp3dSnag(info: Fp3dSnagInfo): void {
    if (!this.snagStuck) return;
    const kind = this.snagStuck.kind;
    this.snagStuck = null;
    if (this.fp3d) this.fp3d.ext.snag = false;
    this.dragPrev = null;
    if (info.res === 'free') {
      // 흔들어 뺐다 = 바위 위를 끌고 나왔다 — 줄이 긁히고(273차), 미끼가 뜯기거나 루어에 흠이 난다
      if (info.how === 'shake') {
        this.applySnagPullWear();
        if (kind === 'lure') this.rollFault(InventoryStore.rigLure, 'lure_damaged', GEAR_REF_PRICE.lure);
        else if (Math.random() < TUNING.snag.shakeBaitLoss && InventoryStore.loseRigParts(['bait'] as RigStepKey[]).length) this.sayBubble('미끼가 뜯겨 나갔다', true);
      }
      this.stateText.setText('채비가 빠졌다');
      return;
    }
    this.snapLoss();   // 374 G1 — 잃은 채비를 그림으로
    // 끊어진 곳 아래 전부(373 B와 같은 길) — 원줄 · 원줄 매듭 = 원줄 부속부터 아래 · 도래 매듭 · 목줄 = 도래 아래 · 바늘 매듭 = 바늘 · 미끼
    let cause: RigLossCause = info.weak === 'main' || info.weak === 'conn' ? 'line_break_main'
      : info.weak === 'hook' ? 'hook_bait_lost' : 'line_break_leader';
    // 222차 — 「원줄 절약」: 원줄째 뜯길 때 도래 위(찌 · 수중찌 · 도래)를 건진다
    if (cause === 'line_break_main' && Math.random() < GameState.skillBonus('rig_salvage')) cause = 'line_break_leader';
    const lost = InventoryStore.applyRigLoss(InventoryStore.planRigLoss(cause));
    LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');
    // 로드 과부하 — 대 등급보다 과하게 센 줄로 끝까지 당기면 줄이 아니라 대가 먼저 나간다(채비 매칭)
    const snapped = this.rollRodOverload(1);
    this.failAndExit(`밑걸림${info.weakKo ? ` — ${info.weakKo}` : ''}`,
      `바닥에 걸린 채 당겨 끊었다${lostLine(lost)}${snapped ? '\n\n[경고] 무리한 힘에 낚싯대 절지가 부러졌습니다' : ''}`);
  }

  /** 걸린 채로 떠난다 — 박힌 줄을 두고 갈 수는 없다(188차 AG ②d) · 끊고 나간다 */
  private cutSnagAndLeave(): void {
    if (!this.fp3d?.api?.snagCut()) this.onFp3dSnag({ res: 'break', weak: 'leader', weakKo: '목줄' });
  }

  /** 206차 — 파이팅 중 파단 · 이빨 절단 손실(밑걸림과 같은 트리 규칙) */
  private applyLineLoss(kind: 'leader' | 'above_float' | 'cutter'): string[] {
    const cause = kind === 'above_float' ? 'line_break_main' : kind === 'cutter' ? 'cutter' : 'line_break_leader';
    return InventoryStore.applyRigLoss(InventoryStore.planRigLoss(cause));
  }

  // ═══════════════════════════════════════════════════════════════
  // 136차 — 장비 고장·파손 판정
  // ═══════════════════════════════════════════════════════════════

  /** 로드가 견딜 수 있는 하중 (kg) — 209차부터 대의 제원(`powerKg`) · 사이소 2.4kg ~ 쇼어지깅 18kg */
  private rodMaxLoadKg(): number {
    // 209차 — 대마다 정한 하중(용도 · 호수). 제원표에 없는 대는 이름 · 가격으로 추정(구 공식 = 2.2 + 가격/6만)
    return InventoryStore.handRodSpec?.powerKg ?? 2.2 + 12000 / 60000;
  }

  /**
   * 절지 파단 판정 — **라인이 로드 등급의 1.5배를 넘게 강할 때만** 굴린다.
   * 적정 채비에서는 줄이 먼저 끊어져 대를 지키므로, 이 판정은 "싸구려 대에 굵은 합사"를
   * 쓰는 선택을 벌한다(무작위 징벌이 아니라 채비 매칭 학습).
   */
  private rollRodOverload(scale: number): boolean {
    const rod = InventoryStore.handRod;
    if (!rod || rod.fault) return false;
    // 210차 — 대에 실리는 하중은 줄과 릴 드랙 중 약한 쪽(드랙이 먼저 미끄러지면 대를 지킨다)
    const lineKg = Math.min(InventoryStore.lineCapacityKg() ?? 3, InventoryStore.reelSpec?.maxDragKg ?? Infinity);
    if (lineKg <= this.rodMaxLoadKg() * 1.5) return false;
    if (Math.random() >= ROD_OVERLOAD_SNAP * scale) return false;
    return InventoryStore.setFault(rod, 'rod_section');
  }

  /** 확률 판정 후 고장 부여 — 성공 시 true */
  private rollFault(
    item: ReturnType<typeof InventoryStore.find>, fault: GearFaultId, refPrice: number, wear = 1,
  ): boolean {
    if (!item || item.fault) return false;
    const p = gearFaultChance({ fault, basePrice: item.basePrice ?? refPrice, refPrice, wear });
    if (Math.random() >= p) return false;
    if (!InventoryStore.setFault(item, fault)) return false;
    this.hudFaultLog.push(`${item.name} — ${GEAR_FAULTS[fault].labelKo}`);
    return true;
  }

  private hudFaultLog: string[] = [];

  /**
   * 출조 1사이클(던지고 감기) 마모·고장 판정 — 종료 경로에서 **한 번만** 실행.
   * 로드·릴은 누적 사용 횟수가 마모 계수가 되고(사이소 200회 기준), 찌는 300회를 넘긴
   * 시점부터 부력 변성을 굴린다. 백래시(과방출)가 길었으면 원줄 꼬임이 크게 오른다.
   */
  private rollGearWear(): string[] {
    if (this.wearRolled) return [];
    this.wearRolled = true;
    this.hudFaultLog = [];

    const rod = InventoryStore.handRod;
    if (rod) {
      const used = InventoryStore.bumpUse(rod);
      const w = wearFactor(used, rodMaxCasts(rod.basePrice ?? GEAR_REF_PRICE.rod, InventoryStore.handRodSpec?.durabilityMult)) * KarmaStore.mult('gearFault');   // 324차 — 만든 곳마다 내구도가 다르다 · 356 C 운
      if (!this.rollFault(rod, 'rod_tip', GEAR_REF_PRICE.rod, w)) {
        this.rollFault(rod, 'rod_section', GEAR_REF_PRICE.rod, w);
      }
    }
    const reel = InventoryStore.equippedReel;
    if (reel) {
      const used = InventoryStore.bumpUse(reel);
      const w = wearFactor(used, rodMaxCasts(reel.basePrice ?? GEAR_REF_PRICE.reel, InventoryStore.reelSpec?.durabilityMult)) * KarmaStore.mult('gearFault');   // 356 C 운
      // 백래시가 오래 이어졌으면 스풀 꼬임이 크게 오른다 (스풀 개방 운용의 대가)
      const tangleW = w * (1 + Math.min(4, this.spoolOverrunT * 1.2)) * GameState.skillMult('spool_trouble');   // 222차 — 「스풀 컨트롤」
      if (!this.rollFault(reel, 'reel_tangle', GEAR_REF_PRICE.reel, tangleW)
        && !this.rollFault(reel, 'reel_bail', GEAR_REF_PRICE.reel, w)) {
        this.rollFault(reel, 'reel_handle', GEAR_REF_PRICE.reel, w);
      }
    }
    const fl = InventoryStore.rigFloat;
    if (fl) {
      const used = InventoryStore.bumpUse(fl);
      if (used > FLOAT_BUOYANCY_AFTER_CASTS) {
        this.rollFault(fl, 'float_buoyancy', GEAR_REF_PRICE.float);
      }
    }
    return this.hudFaultLog;
  }

  // ═══════════════════════════════════════════════════════════════
  // 273차 — 원줄 · 목줄 내구도(묶인 줄의 마모 — core `LineWear` · 값은 InventoryStore)
  // ═══════════════════════════════════════════════════════════════

  /** 캐스팅 한 번 — 가이드 쓸림. 이미 끊어지기 직전인 줄은 던지자마자 일러 준다 */
  private applyCastWear(): void {
    for (const v of InventoryStore.lineWearView()) {
      this.bumpLineWear(v.role, castWear(v.material, v.role) * gearCastLineWearMult(InventoryStore.handRod?.fault));   // 369 — 깨진 끝 가이드가 줄을 긁는다
      if (v.stage === 'critical') this.lineWearNotice(`${LINE_ROLE_KO[v.role]}이 끊어지기 직전이다 — 이대로는 큰 고기를 못 버틴다`, true);
    }
  }

  /** 여 위를 끌린 거리 × 바닥 근접도 — 목줄이 긁히고 원줄은 1/5 */
  private applyBottomDragWear(dragM: number, proximity01: number): void {
    for (const v of InventoryStore.lineWearView()) this.bumpLineWear(v.role, bottomDragWear(dragM, proximity01, v.material, v.role));
  }

  /** 파이팅 피로 — 게이지(약한 쪽 기준)를 그 줄의 장력비로 옮겨 쌓는다(센 원줄은 덜 받는다) */
  private applyFightWear(gauge01: number, dt: number): void {
    const views = InventoryStore.lineWearView();
    if (views.length === 0) return;
    const weakest = Math.min(...views.map((v) => v.effectiveKg));
    for (const v of views) this.bumpLineWear(v.role, fightFatigueWear(lineTensionRatioOf(gauge01, weakest, v.effectiveKg), dt, v.material));
  }

  /** 랜딩 충격 — 무게 ÷ 그 줄의 세기(목줄은 고기 몸에 쓸려 1.5배) */
  private applyLandingWear(weightKg: number): void {
    for (const v of InventoryStore.lineWearView()) this.bumpLineWear(v.role, landingShockWear(weightKg, v.effectiveKg, v.material, v.role));
  }

  /** 밑걸림을 끌어냈다 — 바위에 긁힌 몫 */
  private applySnagPullWear(): void {
    for (const v of InventoryStore.lineWearView()) this.bumpLineWear(v.role, snagPullWear(v.material, v.role));
  }

  /** 마모를 쌓고, 단계가 「쓸림 심함」 · 「끊어지기 직전」으로 오르면 한 번 일러 준다 */
  private bumpLineWear(role: LineRole, delta: number): void {
    if (!(delta > 0)) return;
    const after = InventoryStore.addLineWear(role, delta);
    if (after === null) return;
    const stage = lineWearStage(after);
    if (LINE_WEAR_STAGE_ORDER.indexOf(stage) <= LINE_WEAR_STAGE_ORDER.indexOf(this.lineWearNoticed[role])) return;
    this.lineWearNoticed[role] = stage;
    if (stage === 'heavy') this.lineWearNotice(`${LINE_ROLE_KO[role]}이 많이 쓸렸다 — 채비 창에서 줄 끝을 잘라 다시 매는 게 좋겠다`, false);
    else if (stage === 'critical') this.lineWearNotice(`${LINE_ROLE_KO[role]}이 끊어지기 직전이다 — 이대로는 큰 고기를 못 버틴다`, true);
  }

  /** 떠오르는 안내(R14 — 바탕 상자 없이 흰 테 글자) + 장비 일지 한 줄 */
  private lineWearNotice(msg: string, warn: boolean): void {
    LedgerStore.gear(msg);
    // 300 D — 원줄 · 목줄이 한 번에 쓸리면 두 줄이 같은 자리에 겹쳤다 → 먼저 뜬 줄은 지우고 새 줄만
    if (this.wearNotice?.active) { this.tweens.killTweensOf(this.wearNotice); this.wearNotice.destroy(); }
    const t = this.add.text(GAME_WIDTH / 2, 176, msg, worldLabelStyle(13, { align: 'center', ink: warn ? WORLD_LABEL_WARN : undefined }))
      .setOrigin(0.5).setDepth(120).setAlpha(0);
    this.wearNotice = t;
    this.tweens.add({ targets: t, alpha: 1, duration: 150, hold: 2800, yoyo: true, onComplete: () => t.destroy() });
  }

  /**
   * 낚시 실패 — 채비 손실 안내 후 즉시 1인칭 모드 해제 (필드 복귀).
   * 재캐스팅은 U 채비하기에서 손실 부품 재장착 후 가능.
   */
  private failAndExit(title: string, body: string): void {
    GameState.applyVitalsAction('fightLose');   // 125차 — 실패 파이팅 행동 비용
    // 136차 — 한 사이클(던지고 감기)의 장비 마모·고장 판정
    const faults = this.rollGearWear();
    if (faults.length > 0) body += `\n\n[장비] ${faults.join(' · ')}`;
    this.fpState = 'result';
    this.fight = null;
    this.patternText.setVisible(false);
    this.slackWarnText.setVisible(false);
    this.uiG.clear();

    this.stateText.setText(title);
    if (this.fp3d?.api) {
      // 374 시안 G1 — 3D 장면 위에 한마디 + 잃은 채비 그림 줄만 · 까닭은 일지(J) · 짧게 흔들림 · 2초 뒤 다음 던지기(필드)
      const lost = this.takeLoss();
      const why = body.replace(/\n+/g, ' ').replace(/\s*손실:.*$/, '').trim();
      LedgerStore.gear(`${title}${why ? ` — ${why}` : ''}${lost.length ? ` · 잃은 것 ${lost.map((l) => l.item.name).join(', ')}` : ''}`);
      this.fightRing?.update(false, null, 0, 0, [0, 0], 0, 0, 1);
      this.lineCounter?.update(undefined, null, 0, 1);
      this.guideLine?.update(null, { tip: null, reel: null, low: { x: 0, y: 0 } }, 9);
      showFpMissed(this, title.split(' — ')[0]!, lost);   // 화면엔 한마디만(「줄이 터졌다」) — 끊어진 곳은 일지에
      this.missedShown = true; this.fp3dSay?.setVisible(false);
      shakeScreen(this, 180, 0.004);
    } else {
      // 257차 — 결과 띠도 바탕 상자 없이 흰 테 글자
      this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, `${title}\n\n${body}`, { ...worldLabelStyle(14, { align: 'center' }), lineSpacing: 6 }).setOrigin(0.5).setDepth(120);
    }

    this.registry.set('fp_exit_msg', title);
    this.time.delayedCall(2000, () => this.exitToField());
  }

  /** 랜딩 성공 — 오라클 결과 반영 */
  private onLanded(): void {
    GameState.applyVitalsAction('fightWin');   // 125차 — 성공 파이팅 행동 비용
    const f = this.hookedFish!;
    this.applyLandingWear(f.weightG / 1000 * this.schoolMult);   // 273차 — 들어 올리는 충격(무리 걸림은 무게를 합쳐)
    // 211차 — 들어 올리는 첨벙 + 팡파르(1kg · 3kg을 넘으면 한 음씩 더)
    playCatchFanfare(f.weightG >= 3000 ? 2 : f.weightG >= 1000 ? 1 : 0);
    const protectedFish = f.isUndersized || f.isClosedSeason;
    const sexLabel = f.sex === 'M' ? '수컷' : '암컷';
    const fishTexture = resolveFishTexture(f.speciesId, f.lengthCm, f.sex);
    const imgScale = fishImageSizeScale(f.speciesId, f.lengthCm);

    if (protectedFish && this.landedGaffMark) {
      // 373 C — 보호 개체를 갸프로 찍었다: 가져갈 수 없고, 놓아줘도 살기 어렵다(준법 방생 보상 없음 · 운이 깎인다)
      KarmaStore.add('gaff_undersize');
      LedgerStore.lost('escaped');
      const reason = f.protectReasonKo ?? (f.isClosedSeason ? '금어기' : `금지체장 이하`);
      // 373 D — 그 자리에 단속원이 지날 때만 적발(금지체장 벌금 80만 원 — 사용자 결정)
      if (Math.random() < gaffUndersizePatrolChance(isNightNowKst())) this.onPatrol('sizeSeason');
      if (this.fp3d?.api) { this.fpState = 'result'; this.fight = null; this.presentProtected(f, `${reason} 개체를 갸프로 찍었다`, '놓아줬지만 상처가 깊어 살기 어렵다'); }
      else this.finishFight(`${f.nameKo} ${f.lengthCm}cm — 방생`,
        `${f.nameKo} ${f.lengthCm}cm / ${(f.weightG / 1000).toFixed(2)}kg / ${sexLabel}\n\n${reason} 개체를 갸프로 찍었다.\n놓아줬지만 상처가 깊어 살기 어렵다.`, '#e0a080', fishTexture, imgScale);
    } else if (protectedFish) {
      GameState.addLawfulReleaseXp(f.speciesId, f.lengthCm);   // 준법 방생 XP (124차 — 어획 XP × 0.5)
      const reason = f.protectReasonKo ?? (f.isClosedSeason ? '금어기' : `금지체장 이하`);   // 188차 — 대문어 8kg 조례
      if (this.fp3d?.api) { this.fpState = 'result'; this.fight = null; this.presentProtected(f, `${reason} 개체다`, '규정대로 놓아준다'); }
      else this.finishFight(`${f.nameKo} ${f.lengthCm}cm — 방생`,
        `${f.nameKo} ${f.lengthCm}cm / ${(f.weightG / 1000).toFixed(2)}kg / ${sexLabel}\n\n${reason} 개체입니다. 규정에 따라 방생합니다.`, '#9fd0e4', fishTexture, imgScale);
    } else {
      // 도감/기록 등록은 어획 시점 (쿨러 보관/방생 선택과 무관)
      //   195차 — 무리 걸림이면 같이 올라온 개체도 한 마리씩 기록한다(도감·숙련·퀘스트 집계가 마릿수만큼)
      const hooked = [f, ...this.schoolExtras];
      // 196차 — 들어뽕: 물 밖으로 들어 올리다 바늘이 빠진다(최대 한 마리). 빠진 고기는 기록하지 않는다
      //   373 — 들어 올리다 빠지는 일은 3D 엔진의 들어뽑기 · 뜰채 · 턱 잡기가 이미 정했다(여기서 한 번 더 굴리지 않는다)
      const drop = this.rollLanding(this.fp3d?.api ? [] : hooked);
      const school = drop.droppedIndex === null ? hooked : hooked.filter((_, i) => i !== drop.droppedIndex);
      if (school.length >= 2) TitleStore.bump('doubleHook');   // 204차 — 「쌍걸이 복권」(올라온 것만)
      // 205차 — 이 어종이 잘 무는 물때에 잡았다면 그 한 줄이 기록으로 남는다(처음 한 번)
      const tnCatch = this.tideNow();
      for (const x of school) {
        const learned = TideLoreStore.observeCatch(x.speciesId, tnCatch?.state.phase);
        if (learned) queueTideLoreNote(learned.noteKo);
      }
      for (const x of school) {
        this.sessionCatch.push(`${x.nameKo} ${x.lengthCm}cm (${x.sex === 'M' ? '수컷' : '암컷'})`);
        this.catchMarks.set(x, GameState.addCaughtFish(x.speciesId, x.nameKo, x.lengthCm, x.weightG, 'rod', this.spotKind()));
        TownNewsStore.noteCatch(this.cfg.region, x.speciesId, x.lengthCm, false);   // 413(2) 내기
        if (x === f) { const pe = fishPersonaOf(this.landedPers); if (pe) LedgerStore.persona(x.speciesId, pe.line); }   // 373 D 일지 한 줄
      }
      // 같이 물린 바늘의 미끼도 먹혔다(문 바늘은 챔질 때 이미 소모 · 반짝이 빈 바늘은 소모 없음)
      for (const h of this.schoolHooks) if (InventoryStore.baitNodeFilled(h)) InventoryStore.consumeBaitNode(h);

      // ── 다관점 히트 (Multi-Hit): 카드 채비의 **남은** 바늘에도 개별 입질 판정 ──
      const extra = this.rollMultiHit(new Set([this.bittenHook ?? -1, ...this.schoolHooks]));
      this.refreshCoolerUi();

      // 보관/방생 선택은 유저 몫 — 결정 패널은 세트 접근 애니가 정착한 뒤 표시 (겹침 방지)
      this.fpState = 'result';
      this.fight = null;
        this.time.delayedCall(this.fp3d?.api ? 0 : 420, () => {
        if (this.fpState !== 'result' || this.resultContainer) return;
        if (drop.droppedIndex === null) { this.showCatchDecisionPanel(school, extra, fishTexture); return; }
        // 낚시 성공 팝업(올라온 그대로) 위에 「바늘이 빠졌다」 알림을 한 장 더 띄운다
        this.showLandingDropAlert(hooked, drop, () => {
          if (school.length > 0) {
            this.showCatchDecisionPanel(school, extra, resolveFishTexture(school[0].speciesId, school[0].lengthCm, school[0].sex));
          } else {
            const lost = hooked[0];
            this.showPostDecisionPanel(`${lost.nameKo} ${lost.lengthCm}cm — 놓침`, '#ff9a7a', fishTexture, imgScale, 1);
          }
        }, extra, fishTexture);
      });
    }
  }

  /**
   * 196차 — 들어뽕 판정. 발판(탑다운이 넘긴 `footing`)·물때·손에 든 뜰채·고기 크기로 확률을 정하고
   * 최대 한 마리를 떨군다. 개발용 강제(`devLandingDrop`)는 무조건 빠지게 한다.
   */
  devLandingDrop = false;
  /** 209차 — 구멍치기에 긴 대(> `rodSpec.holeMaxLenM`)를 쓰면 틈에서 들어 올리다 빠지기 쉽다 */
  private holeLongRodK(): number {
    const sp = InventoryStore.handRodSpec;
    return this.cfg.hole && sp && !rodFitsHole(sp) ? TUNING.rodSpec.holeLongSlipMult : 1;
  }
  private rollLanding(hooked: SpawnedFish[]): LandingDropResult {
    const net = [InventoryStore.getHandEquipped('L'), InventoryStore.getHandEquipped('R')].find((i) => i?.tool === 'net');
    const res = rollLandingDrop({
      fish: hooked.map((x) => ({ speciesId: x.speciesId, lengthCm: x.lengthCm, weightG: x.weightG })),
      footing: this.cfg.footing ?? (this.cfg.hole ? 'hole' : 'quay'),
      tideLiftM: this.cfg.tideLiftM ?? 0,
      netReachM: net ? (net.netReachM ?? netReachFromName(net.name)) : null,
    }, Math.random() / Math.max(0.05, TitleStore.modifiers().landingDropMult * this.holeLongRodK()), Math.random());   // 203차 — 타이틀 효과(빠짐 확률 비율 감소)
    if (import.meta.env.DEV && this.devLandingDrop) {
      this.devLandingDrop = false;
      TitleStore.bump('landingDrop');
      return { ...res, droppedIndex: Math.min(hooked.length - 1, Math.floor(Math.random() * hooked.length)) };
    }
    if (res.droppedIndex !== null) TitleStore.bump('landingDrop');   // 203차 — 「들어뽕의 아픔」
    return res;
  }

  /** 196차 — 성공 팝업(올라온 무리 그대로) + 그 위에 「바늘이 빠졌습니다」 알림. [확인] 뒤 남은 고기로 결정 패널 */
  private showLandingDropAlert(
    hooked: SpawnedFish[], drop: LandingDropResult, onConfirm: () => void, extra: string[], fishTexture?: string,
  ): void {
    const lead = hooked.reduce((a, b) => (b.lengthCm > a.lengthCm ? b : a), hooked[0]);
    const rr = fishRarity(lead.speciesId, lead.lengthCm);
    const body = hooked.map((x) => {
      const r = fishRarity(x.speciesId, x.lengthCm);
      return `${x.nameKo} ${x.lengthCm}cm / ${(x.weightG / 1000).toFixed(2)}kg / ${x.sex === 'M' ? '수컷' : '암컷'} [${r.ratio.toFixed(2)}×, ${r.label}]`;
    }).join('\n');
    // 1) 성공 팝업 — 버튼 없이(알림을 먼저 본다)
    this.buildDecisionPanel(
      `${lead.nameKo} ${lead.lengthCm}cm 낚음!${extra.length > 0 ? ` (+${extra.length})` : ''}`,
      body, cvCss(rr.color), fishTexture, [], fishImageSizeScale(lead.speciesId, lead.lengthCm), hooked.length,
    );
    // 2) 알림 — 빠진 고기 · (있으면) 뜰채를 못 쓴 사유
    const lost = hooked[drop.droppedIndex ?? 0];
    const footing = this.cfg.footing ?? (this.cfg.hole ? 'hole' : 'quay');
    const why = drop.netBlocked
      ? (footing === 'hole' ? '\n구멍이 좁아 뜰채를 넣을 수 없었습니다.' : `\n뜰채 자루가 수면까지 닿지 않았습니다 (${FOOTING_LABEL[footing]}).`)
      : '';
    const c = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 24).setDepth(115);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH * 2, GAME_HEIGHT * 2, 0x000000, 0.45).setInteractive();
    const w = 380;
    const msg = this.add.text(0, -22, `어획물을 회수하는 과정에서 바늘이 빠져버렸습니다!\n\n${lost.nameKo} ${lost.lengthCm}cm 놓침${why}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#ffd0c4', fontStyle: 'bold',
      align: 'center', lineSpacing: 6, wordWrap: { width: w - 40 },
    }).setOrigin(0.5);
    const h = Math.max(170, msg.height + 100);
    msg.y = -h / 2 + 22 + msg.height / 2;
    const g = this.add.graphics();
    g.fillStyle(0x2a0f12, 0.98); g.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    g.lineStyle(2, 0xff6a5a, 1); g.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    const by = h / 2 - 32;
    const bg = this.add.graphics();
    bg.fillStyle(0x4a1a1a, 0.95); bg.fillRoundedRect(-70, by - 18, 140, 36, 5);
    bg.lineStyle(2, 0xff8a7a, 1); bg.strokeRoundedRect(-70, by - 18, 140, 36, 5);
    const bt = this.add.text(0, by, '확인', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#ffd0c4', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.add.rectangle(0, by, 140, 36, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    const close = (): void => {
      if (!c.active) return;
      c.destroy();
      this.landingAlert = null;
      this.resultContainer?.destroy();
      this.resultContainer = undefined;
      onConfirm();
    };
    hit.on('pointerdown', close);
    c.add([dim, g, msg, bg, bt, hit]);
    applyScreenFixed(c);
    this.landingAlert = { close };
  }
  /** 196차 — 떠 있는 들어뽕 알림(SPACE/Enter로도 닫는다) */
  private landingAlert: { close: () => void } | null = null;

  /**
   * 어획 결정 패널 — [쿨러에 보관하기] / [인벤토리에 보관하기] / [방생하기] 선택.
   * 쿨러(기타 아이템) 미보유 시 '쿨러에 보관하기'는 비활성 — 인벤토리/방생만 가능.
   * 선택 후 안내 메시지와 함께 [계속하기] / [그만하기]로 이어진다.
   */
  private showCatchDecisionPanel(school: SpawnedFish[], extra: string[], fishTexture?: string): void {
    const f = school[0];
    const n = school.length;   // 195차 — 무리 걸림 마릿수(1~3). 보관·방생은 무리 전체에 한 번에 적용한다
    const extraLine = extra.length > 0
      ? `\n\n다관점 히트! 카드 채비 추가 어획 ${extra.length}마리:\n${extra.join(', ')}`
      : '';
    // 희귀도(116차 ⑤) — 평균 개체 대비 길이 비율 6단계 (검붉 ≥2.4× … 초록 ≤0.8×). 제목이 그 색.
    //   무리 걸림은 그중 가장 큰 개체의 희귀도를 제목에 쓴다
    const lead = school.reduce((a, b) => (b.lengthCm > a.lengthCm ? b : a), f);
    const rr = fishRarity(lead.speciesId, lead.lengthCm);
    const line = (x: SpawnedFish): string => {
      const r = fishRarity(x.speciesId, x.lengthCm);
      const gm = this.gaffMarkOf(x);   // 373 C 갸프 자국 — 값이 내린다
      const wound = gm ? `\n${{ head: '아가미 뒤에 갸프 자국', body: '몸통에 갸프 자국', tail: '꼬리 쪽에 갸프 자국' }[gm]}` : '';
      return `${x.nameKo} ${x.lengthCm}cm / ${(x.weightG / 1000).toFixed(2)}kg / ${x.sex === 'M' ? '수컷' : '암컷'} [${r.ratio.toFixed(2)}×, ${r.label}]${wound}`;
    };
    // 324차 — 짐 무게: 이 고기를 들면 몇 kg이 되는지, 느려지거나 움직일 수 없게 되면 미리 일러 준다
    const schoolKg = school.reduce((a, x) => a + x.weightG, 0) / 1000;
    GameState.refreshCarryWeight();
    const afterKg = GameState.carriedWeightG / 1000 + schoolKg;
    const afterEnc = encumbranceOf(afterKg);
    const loadLine = afterEnc.stage >= 2
      ? `\n\n들고 가면 짐이 ${afterKg.toFixed(1)}kg — ${afterEnc.immobile ? '움직일 수 없음' : afterEnc.stage === 3 ? '매우 무거움(달릴 수 없다)' : '무거움(느려지고 자전거를 못 탄다)'}`
      : '';
    const body = `${school.map(line).join('\n')}${extraLine}${loadLine}`;
    const hasCooler = InventoryStore.hasCooler();
    // 들고는 움직일 수 없는 고기(짐 70kg 초과)는 용달을 불러 집 앞 우편함으로 보낼 수 있다
    const haulFee = haulFeeWon(schoolKg);
    const heavy = afterEnc.immobile;
    const imgScale = fishImageSizeScale(lead.speciesId, lead.lengthCm);
    const texOf = (x: SpawnedFish): string | undefined => resolveFishTexture(x.speciesId, x.lengthCm, x.sex);
    const invTpl = (x: SpawnedFish) => ({
      id: `inv_catch_${x.speciesId}_${InventoryStore.nextCatchSeq()}`,
      name: `${x.nameKo} (${x.lengthCm}cm)`,
      icon: '', iconTexture: texOf(x),
      category: 'food' as const, subCategory: '어획물',
      basePrice: Math.max(2000, Math.round(x.weightG * 12)),
      condition: 'live' as const, equippable: false,
      speciesId: x.speciesId, lengthCm: x.lengthCm, weightG: x.weightG, sex: x.sex, catchMethod: 'rod' as const,
      gaffMark: this.gaffMarkOf(x),   // 373 C 갸프 자국(값이 내린다)
      pers: this.persOf(x), hookPos: this.hposOf(x),   // 373 D 성향 · 바늘 자리
      originRegion: GameState.originRegionId,   // 295차 — 가방으로 보관한 고기도 얻은 지역을 기억한다(294는 쿨러 쪽만 붙였다)
    });
    const haulButton: DecisionButton = {
      label: '집으로 보내기', fill: 0x3a2f12, stroke: 0xe0b060, color: '#ffe28a',
      disabled: GameState.player.inventory.coins < haulFee,
      disabledHint: `용달 값 ${haulFee.toLocaleString()}원이 모자랍니다`,
      onClick: () => this.confirmHaulHome(school, haulFee, () => {
        MailboxStore.send({
          kind: 'overflow', from: '용달',
          title: `${lead.nameKo} ${lead.lengthCm}cm${n > 1 ? ` 외 ${n - 1}마리` : ''}를 실어다 놓았습니다`,
          body: `들고 올 수 없는 큰 고기라 용달이 얼음에 재워 집 앞까지 실어다 놓았습니다.\n요금 ${haulFee.toLocaleString()}원 · ${schoolKg.toFixed(1)}kg`,
          items: school.map((x) => ({ tpl: invTpl(x), qty: 1 })),
        });
        this.spreadNews(school);
        GameState.markDirty();
        this.showPostDecisionPanel(`용달이 집 앞 우편함으로 실어다 준다 (요금 ${haulFee.toLocaleString()}원)`, '#ffe28a', fishTexture, imgScale, n);
      }),
    };
    // 410 — 물 채운 살림통 · 가까이 담가 둔 살림망. 무리는 통째로 들어갈 때만
    const asCatch = (x: SpawnedFish): CoolerFishInput => ({
      speciesId: x.speciesId, nameKo: x.nameKo, lengthCm: x.lengthCm, weightG: x.weightG, sex: x.sex, iconTexture: texOf(x), catchMethod: 'rod', originRegion: GameState.originRegionId, gaffMark: this.gaffMarkOf(x), pers: this.persOf(x), hookPos: this.hposOf(x),
    });
    const wellButtons: DecisionButton[] = liveTargets().map(({ label, short, well }) => {
      const why = school.map((x) => LiveWellStore.canPut(well, x)).find((r) => r !== 'ok') ?? (liveCount(well.state) + n > LIVE_WELLS[well.state.kind].slots ? 'full' : 'ok');
      return {
        label, fill: 0x123f4a, stroke: 0x5cd0d8, color: '#a8f0f4', disabled: why !== 'ok', disabledHint: why === 'ok' ? '' : LIVE_PUT_WHY[why],
        onClick: () => {
          for (const x of school) putLive(well, asCatch(x));
          this.spreadNews(school);
          playSfx('plop', { gain: 0.8 });
          this.showPostDecisionPanel(n > 1 ? `${short}에 ${n}마리 넣었다` : `${short}에 넣었다`, '#a8f0f4', fishTexture, imgScale, n);
        },
      };
    });
    const buttons: DecisionButton[] = [
        ...wellButtons,
        {
          label: '쿨러에 넣기', fill: 0x0d4a2e, stroke: 0x4af2a1, color: '#4af2a1',
          disabled: !hasCooler,
          disabledHint: '쿨러가 없다',
          onClick: () => {
            // 무리는 통째로 — 자리가 모자라면 한 마리도 넣지 않는다(반쯤 들어가고 나머지가 사라지지 않게)
            const free = COOLER_CAPACITY - CoolerStore.count();
            if (free < n) {
              // 196차 — 쿨러 정리 창: 쿨러에 있던 고기와 바꿔 넣거나, 들어가는 만큼만 넣는다
              this.openCoolerSwap(school, extra, fishTexture);
              return;
            }
            for (const x of school) CoolerStore.add(asCatch(x));
            this.spreadNews(school);
            playSfx('cooler_in');
            this.refreshCoolerUi();
            this.showPostDecisionPanel(n > 1 ? `쿨러에 ${n}마리 넣었다` : '쿨러에 넣었다', '#4af2a1', fishTexture, imgScale, n);
          },
        },
        {
          label: '가방에 넣기', fill: 0x14425e, stroke: 0x33b0e0, color: '#aee8ff',
          onClick: () => {
            // 개체마다 길이·무게가 달라 칸을 따로 쓴다 — 전부 들어갈 때만 넣는다(addBundle)
            const ok = InventoryStore.addBundle(school.map((x) => ({ tpl: invTpl(x), qty: 1 })));
            if (!ok) {
              playSfx('deny');
              this.flashState(n > 1
                ? `인벤토리(음식) 빈 칸이 ${n}칸 필요합니다 — 방생하거나 자리를 비우세요`
                : '인벤토리(음식) 공간이 없습니다 — 방생하거나 자리를 비우세요');
              return;
            }
            this.spreadNews(school);
            this.showPostDecisionPanel(n > 1 ? `가방에 ${n}마리 넣었다` : '가방에 넣었다', '#aee8ff', fishTexture, imgScale, n);
          },
        },
        {
          label: '놓아주기', fill: 0x123a52, stroke: 0x5cd0ff, color: '#9fd0e4',
          // 198차 — 잘못 눌러 놓치지 않게 한 번 더 묻는다(사용자 지시)
          onClick: () => this.confirmReleaseCatch(school, (note) => this.showPostDecisionPanel(
            [n > 1 ? `${n}마리를 모두 놓아주었다` : '놓아주었다', note].filter(Boolean).join('. '), '#9fd0e4', fishTexture, imgScale, n)),
        },
        ...(heavy ? [haulButton] : []),
    ];
    // 373 D — 3D 화면이면 들어 보이기 → 돌려 보기 → 기록지(A3 · A6). 아니면 옛 결정 창
    if (this.fp3d?.api) {
      this.presentCatch(`${lead.nameKo} ${lead.lengthCm}cm`, n, this.catchRecord(school, extra, loadLine.trim()),
        buttons.map((b, i) => ({ key: String(i + 1), label: b.label, disabled: b.disabled, hint: b.disabledHint, onPick: b.onClick })), this.catchCheer(school));
      return;
    }
    this.buildDecisionPanel(
      `${lead.nameKo} ${lead.lengthCm}cm 낚음!${extra.length > 0 ? ` (+${extra.length})` : ''}`,
      body, cvCss(rr.color), fishTexture, buttons, imgScale, n,
    );
  }

  /** 373 D 기록지를 띄운다(처음이면 들어 보이기부터 · 이미 떠 있으면 고를 것만 바꾼다) */
  private presentCatch(title: string, count: number, record: CatchRecordRow[], choices: CatchChoice[], cheer?: CatchCheer): void {
    if (this.catchShow) { this.catchShow.setChoices(choices, record, title, count); this.catchShow.setVisible(true); return; }
    this.guideLine?.clear(); this.hideControlsHint();
    this.catchShow = new FpCatchShow(this, { layer: this.fp3d!, title, count, record, choices, cheer, flash: (m) => this.sayBubble(m, true) });
  }

  /** 413 이번에 올라온 고기마다의 축하 표시(처음 만남 · 큰 고기 · 내 기록) */
  private readonly catchMarks = new WeakMap<SpawnedFish, CatchMark | null>();
  /** 가져가기로 한 고기의 소식 */
  private spreadNews(kept: readonly SpawnedFish[]): void {
    for (const x of kept) TownNewsStore.add(this.catchMarks.get(x), this.spotKind());
  }
  /** 413(2) 살려서 놓아준 고기 — 큰 고기는 소식이 되고, 부탁받은 어종이면 한 마리로 센다. 재던 이야기를 돌려준다 */
  private noteFreed(freed: readonly SpawnedFish[]): string {
    let said = '';
    for (const x of freed) {
      TownNewsStore.add(this.catchMarks.get(x), this.spotKind(), true);
      const r = TownNewsStore.noteCatch(this.cfg.region, x.speciesId, x.lengthCm, true);
      if (r?.ask.kind === 'survey') said = r.state === 'done' ? '부탁받은 고기를 다 쟀다' : `부탁받은 고기를 ${COUNT_KO[r.ask.got - 1] ?? r.ask.got} 마리 쟀다`;
    }
    return said;
  }
  /** 기록지의 주인공 — 바늘에 걸린 고기 */
  private recordFish(school: SpawnedFish[]): SpawnedFish { return this.hookedFish && school.includes(this.hookedFish) ? this.hookedFish : school[0]; }
  private catchCheer(school: SpawnedFish[]): CatchCheer | undefined {
    const f = this.recordFish(school), m = this.catchMarks.get(f), stamp = catchStampOf(m);
    if (!m || !stamp) return undefined;
    const texture = resolveFishTexture(f.speciesId, f.lengthCm, f.sex);
    return {
      stamp: stamp === 'first' ? '처음 만남' : stamp === 'big' ? sizeWordKo(f.speciesId, f.lengthCm) : '내 기록', big: m.big > 0,
      ...(stamp === 'first' && texture ? { codex: { texture, open: () => this.openCodex(f.speciesId) } } : {}),
      ...(stamp === 'record' && m.from !== undefined ? { ruler: { from: m.from, to: f.lengthCm } } : {}),
    };
  }
  private openCodex(fishId: string): void {
    this.scene.pause();
    this.scene.launch('AnglerLogScene', { returnScene: 'FirstPersonFishingScene', fishId });
    this.scene.bringToTop('AnglerLogScene');
  }

  /** 373 D 보호 개체(금지체장 · 금어기) — 기록지에 붉은 줄 · 고를 것은 놓아주기 하나 */
  private presentProtected(f: SpawnedFish, why: string, after: string): void {
    const rec = this.catchRecord([f], [], '');
    rec.push({ label: '규정', value: why, warn: true });
    this.presentCatch(`${f.nameKo} ${f.lengthCm}cm`, 1, rec, [{
      key: '1', label: '놓아주기',
      onPick: () => { playRelease(); this.showPostDecisionPanel(after, '#9fd0e4'); },
    }]);
  }

  /** 373 D 기록지 줄 — 날짜 · 장소 · 물때 · 길이 · 무게 · 성별 · 성향 · 바늘 · 상처(가운뎃점 나열 없이 한 줄에 하나) */
  private catchRecord(school: SpawnedFish[], extra: string[], loadLine: string): CatchRecordRow[] {
    const f = this.recordFish(school);
    const kp = kstParts();
    const hh = Number(kp.hh), ampm = hh === 0 || hh >= 18 ? '밤' : hh < 5 ? '새벽' : hh < 12 ? '오전' : '오후';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    const rows: CatchRecordRow[] = [
      { label: '날짜', value: `${kp.mo}월 ${kp.d}일 ${ampm} ${h12}시 ${Number(kp.mi)}분` },
      { label: '장소', value: getRegionById(this.cfg.region)?.nameKo ?? '바닷가' },
    ];
    const tn = this.tideNow(), ti = calcTide373d();
    const flow = !tn ? '' : /flood/.test(tn.state.phase) ? '들물' : /ebb/.test(tn.state.phase) ? '날물' : '물 멈춤';
    if (ti?.tidePhaseLabel) rows.push({ label: '물때', value: `${ti.tidePhaseLabel} ${flow}`.trim() });
    const kg = f.weightG / 1000;
    rows.push({ label: '크기', value: `${f.lengthCm}cm ${kg >= 1 ? `${kg.toFixed(2)}kg` : `${Math.round(f.weightG)}g`} ${f.sex === 'M' ? '수컷' : '암컷'}` });
    const rr = fishRarity(f.speciesId, f.lengthCm);
    rows.push({ label: '등급', value: rr.label });
    // 413 — 도장은 하나, 나머지는 한 줄씩
    const m = this.catchMarks.get(f), stamp = catchStampOf(m);
    if (m && m.big > 0 && stamp !== 'big') rows.push({ label: '드묾', value: m.big === 2 ? '이만한 고기는 이백 마리에 하나' : '이만한 고기는 스무 마리에 하나' });
    if (m?.from !== undefined && stamp !== 'record') rows.push({ label: '내 기록', value: `${m.from.toFixed(1)} → ${f.lengthCm.toFixed(1)}cm` });
    // 413(2) 맡은 부탁과 상관있는 고기
    const asked = TownNewsStore.askFor(this.cfg.region, f.speciesId);
    if (asked?.ask.kind === 'bet' && asked.state !== 'over') {
      const short = asked.ask.goal - f.lengthCm;
      rows.push({ label: '내기', value: short <= 0 ? `${asked.ask.goal}cm를 넘었다` : `${asked.ask.goal}cm에 ${Number(short.toFixed(1))}cm 모자라다` });
    } else if (asked?.state === 'open') rows.push({ label: '부탁', value: `놓아주면 ${COUNT_KO[asked.ask.got] ?? asked.ask.got + 1} 마리째` });
    const pe = fishPersonaOf(this.persOf(f));
    if (pe) rows.push({ label: '성향', value: pe.line });
    const hp = hookPosOf(this.hposOf(f));
    if (hp) rows.push({ label: '바늘', value: hp.say, warn: this.hposOf(f) === 'throat' });
    const gm = this.gaffMarkOf(f);
    if (gm) rows.push({ label: '상처', value: { head: '아가미 뒤에 갸프 자국', body: '몸통에 갸프 자국', tail: '꼬리 쪽에 갸프 자국' }[gm], warn: gm !== 'head' });
    if (school.length > 1) rows.push({ label: '함께', value: school.filter((x) => x !== f).map((x) => `${x.nameKo} ${x.lengthCm}cm`).join(', ') });
    if (extra.length > 0) rows.push({ label: '덤', value: extra.join(', ') });
    if (loadLine) rows.push({ label: '짐', value: loadLine, warn: true });
    return rows;
  }

  /** 324차 — 용달 확인 창(무엇을 · 얼마에 · 어디로). 돈이 나가는 일이라 한 번 더 묻는다 */
  private confirmHaulHome(school: SpawnedFish[], fee: number, onYes: () => void): void {
    if (this.releaseConfirm) return;
    const rows = school.map((x) => `${x.nameKo} ${x.lengthCm}cm · ${(x.weightG / 1000).toFixed(1)}kg`).join('\n');
    const dlg = new ConfirmDialog(this,
      `용달을 불러 집으로 보낼까요?\n${rows}\n요금 ${fee.toLocaleString()}원 — 집 앞 우편함에서 찾는다.`,
      () => {
        dlg.destroy(); this.releaseConfirm = null;
        if (!GameState.addCoins(-fee, false, 'other')) { this.flashState('돈이 모자랍니다'); return; }
        onYes();
      },
      () => { dlg.destroy(); this.releaseConfirm = null; },
      { yes: '보내기', no: '취소' });
    this.add.existing(dlg);
    this.releaseConfirm = dlg;
  }
  /** 198차 — 방생 확인 창(이름·크기 목록 + 「방생하기」/「취소」) */
  private releaseConfirm: ConfirmDialog | null = null;
  private confirmReleaseCatch(school: SpawnedFish[], onYes: (note: string) => void): void {
    if (this.releaseConfirm) return;
    const hurt = (x: SpawnedFish): string => x === this.hookedFish && this.landedGaffMark ? ' — 갸프 자국이 깊다' : this.hposOf(x) === 'throat' ? ' — 삼켰다' : '';
    const rows = school.map((x) => `${x.nameKo} ${x.lengthCm}cm${hurt(x)}`).join('\n');
    const weak = school.some((x) => hurt(x) !== '');   // 373 D 놓아줘도 살기 어렵다(삼킨 바늘 · 갸프 자국)
    const dlg = new ConfirmDialog(this,
      `${school.length > 1 ? `${school.length}마리를 모두` : '이 고기를'} 놓아줄까요?\n${rows}\n${weak ? '놓아줘도 살기 어렵다.\n' : ''}놓아준 고기는 되돌릴 수 없습니다.`,
      () => { dlg.destroy(); this.releaseConfirm = null; TitleStore.bump('release', school.length); playRelease(); LedgerStore.released(school.length); onYes(this.noteFreed(school.filter((x) => hurt(x) === ''))); },
      () => { dlg.destroy(); this.releaseConfirm = null; },
      { yes: '놓아주기', no: '취소', danger: true });
    this.add.existing(dlg);
    this.releaseConfirm = dlg;
  }

  /** 196차 — 쿨러 정리 창(결정 패널을 내리고 연다 · [돌아가기]면 결정 패널을 다시 세운다) */
  private coolerSwap: CoolerSwapPanel | null = null;
  private openCoolerSwap(school: SpawnedFish[], extra: string[], fishTexture?: string): void {
    this.catchShow?.setVisible(false);   // 373 D
    if (!this.catchShow) this.resultContainer?.destroy();
    this.resultContainer = undefined;
    const lead = school.reduce((a, b) => (b.lengthCm > a.lengthCm ? b : a), school[0]);
    const imgScale = fishImageSizeScale(lead.speciesId, lead.lengthCm);
    this.coolerSwap = new CoolerSwapPanel(this, school.map((x) => ({
      speciesId: x.speciesId, nameKo: x.nameKo, lengthCm: x.lengthCm, weightG: x.weightG, sex: x.sex, catchMethod: 'rod' as const,
      iconTexture: resolveFishTexture(x.speciesId, x.lengthCm, x.sex), gaffMark: this.gaffMarkOf(x), originRegion: GameState.originRegionId, pers: this.persOf(x), hookPos: this.hposOf(x),
    })), {
      onDone: (r) => {
        this.coolerSwap = null;
        this.refreshCoolerUi();
        const parts: string[] = [];
        this.spreadNews(school.filter((x) => r.stored.some((f) => f.speciesId === x.speciesId && f.lengthCm === x.lengthCm)));
        TitleStore.bump('release', r.releasedNew + r.releasedOld);   // 203차 — 「구원자」
        if (r.stored.length > 0) parts.push(`쿨러에 ${r.stored.length}마리 보관`);
        if (r.releasedNew > 0) parts.push(`방금 낚은 ${r.releasedNew}마리 방생`);
        if (r.releasedOld > 0) parts.push(`쿨러의 ${r.releasedOld}마리 방생`);
        this.showPostDecisionPanel(`${parts.join(' · ')}하였습니다.`, '#4af2a1', fishTexture, imgScale, school.length);
      },
      onCancel: (remaining) => {
        // 198차 — 정리 창에서 이미 놓아준 새 고기는 결정 패널에서 빠진다
        this.coolerSwap = null;
        this.refreshCoolerUi();
        const left = remaining.map((i) => school[i]);
        if (left.length === 0) { this.showPostDecisionPanel('방금 낚은 고기를 모두 방생하였습니다.', '#9fd0e4', fishTexture, imgScale, school.length); return; }
        this.showCatchDecisionPanel(left, left.length === school.length ? extra : [], fishTexture);
      },
    });
  }

  /** 보관/방생 후 안내 — [필드로 돌아가기] (155차 — 성공해도 같은 자리 재캐스팅은 없다) */
  private showPostDecisionPanel(message: string, color: string, fishTexture?: string, imgScale = 1, schoolCount = 1): void {
    const missing = InventoryStore.getMissingRigParts();
    if (this.catchShow) {   // 373 D 기록지의 고를 것 자리에 결과 한 줄 · 「Space 필드로 돌아가기」
      this.catchShow.setVisible(true);
      this.catchShow.showResult(message, missing.length > 0 ? `채비가 모자라다 ${missing.join(', ')}` : undefined);
      this.resultContainer = this.catchShow.root;
      return;
    }
    const buttons: DecisionButton[] = [{
      label: '필드로 돌아가기 (SPACE)', fill: 0x0d4a2e, stroke: 0x4af2a1, color: '#4af2a1',
      onClick: () => this.exitToField(),
    }];
    this.buildDecisionPanel(
      message,
      missing.length > 0
        ? `채비 보충 필요: ${missing.join(', ')}\n(U 채비하기에서 재장착 후 다시 캐스팅하세요)`
        : '탑다운으로 돌아갑니다 — 다시 조준해 캐스팅하세요.',
      color, fishTexture, buttons, imgScale, schoolCount,
    );
  }

  /**
   * 어종 이미지 표시 크기 — 보통 크기 개체를 refBox에 맞춘 뒤 개체 크기배율(sizeMul)을 곱한다.
   * 소형 < 보통 < 대형 < 특대 순으로 단조 증가(각 tier가 구별됨) + capBox로 레이아웃 보호.
   * refBox는 보통(sizeMul 1.0) 기준, capBox는 sizeMul 최대(1.35)에도 팝업/텍스트와 겹치지 않게 넉넉히.
   */
  private fishDisplaySize(
    src: { width: number; height: number },
    refW: number, refH: number, capW: number, capH: number, sizeMul: number,
  ): [number, number] {
    const fitRef = Math.min(refW / src.width, refH / src.height);
    const ds = Math.min(fitRef * sizeMul, capW / src.width, capH / src.height);
    return [src.width * ds, src.height * ds];
  }

  /** 결정 패널 공통 렌더 — 제목/본문/어종 이미지 + 버튼 목록 */
  private buildDecisionPanel(
    title: string, body: string, color: string, fishTexture: string | undefined,
    buttons: DecisionButton[], imgScale = 1, schoolCount = 1,
  ): void {
    this.resultContainer?.destroy();
    const hasImage = !!fishTexture && this.textures.exists(fishTexture);
    const ph = hasImage ? 380 : 250;
    const half = ph / 2;
    const c = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 24).setDepth(110);

    const bg = this.add.graphics();
    bg.fillStyle(0x0a1628, 0.97);
    bg.fillRoundedRect(-230, -half, 460, ph, 8);
    bg.lineStyle(2, 0x2a5a8a, 1);
    bg.strokeRoundedRect(-230, -half, 460, ph, 8);
    c.add(bg);

    const t1 = this.add.text(0, -half + 30, title, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '19px', color, fontStyle: 'bold',
    }).setOrigin(0.5);
    c.add(t1);

    if (hasImage && fishTexture) {
      const src = this.textures.get(fishTexture).getSourceImage() as HTMLImageElement;
      const [dw, dh] = this.fishDisplaySize(src, 264, 107, 360, 146, imgScale);
      const img = this.add.image(0, -half + 122, fishTexture).setDisplaySize(dw, dh);
      c.add(img);
      // 195차 — 무리 걸림: 물고기 옆에 노란 굵은 x2 / x3 (패널 오른쪽 안쪽으로 붙여 창을 넘지 않게)
      if (schoolCount > 1) {
        const badge = this.add.text(0, -half + 122, `x${schoolCount}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '30px', color: '#ffd84a', fontStyle: 'bold',
          stroke: '#3a2a00', strokeThickness: 5,
        }).setOrigin(0, 0.5);
        badge.x = Math.min(dw / 2 + 8, 230 - 12 - badge.width);
        c.add(badge);
      }
    } else if (schoolCount > 1) {
      const badge = this.add.text(0, -half + 30, `x${schoolCount}`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '22px', color: '#ffd84a', fontStyle: 'bold',
        stroke: '#3a2a00', strokeThickness: 4,
      }).setOrigin(0, 0.5);
      badge.x = Math.min(t1.width / 2 + 8, 230 - 12 - badge.width);
      c.add(badge);
    }

    const t2 = this.add.text(0, hasImage ? half - 130 : -10, body, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#d0e8f5', align: 'center', lineSpacing: 6,
    }).setOrigin(0.5);
    c.add(t2);

    const btnY = half - 48;
    // 버튼 폭/간격 — 개수에 따라 자동 배치 (3개 = 어획 결정 쿨러/인벤/방생 · 324차 4개 = 큰 고기 「집으로 보내기」)
    const bw = buttons.length >= 4 ? 104 : buttons.length >= 3 ? 142 : buttons.length === 2 ? 180 : 200;
    const spacing = bw + (buttons.length >= 4 ? 6 : 10);
    buttons.forEach((btn, i) => {
      const bx = (i - (buttons.length - 1) / 2) * spacing;
      const g = this.add.graphics();
      if (btn.disabled) {
        g.fillStyle(0x18222e, 0.95); g.fillRoundedRect(bx - bw / 2, btnY - 19, bw, 38, 5);
        g.lineStyle(2, 0x2a3846, 1); g.strokeRoundedRect(bx - bw / 2, btnY - 19, bw, 38, 5);
      } else {
        g.fillStyle(btn.fill, 0.95); g.fillRoundedRect(bx - bw / 2, btnY - 19, bw, 38, 5);
        g.lineStyle(2, btn.stroke, 1); g.strokeRoundedRect(bx - bw / 2, btnY - 19, bw, 38, 5);
      }
      const txt = this.add.text(bx, btnY, btn.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: buttons.length >= 4 ? '11px' : buttons.length >= 3 ? '12px' : '13px',
        color: btn.disabled ? '#546a7c' : btn.color, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.add.rectangle(bx, btnY, bw, 38, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: !btn.disabled });
      if (btn.disabled) {
        // 비활성 — 클릭 시 사유 안내만
        hit.on('pointerdown', () => { if (btn.disabledHint) this.flashState(btn.disabledHint); });
      } else {
        hit.on('pointerover', () => txt.setColor('#ffffff'));
        hit.on('pointerout', () => txt.setColor(btn.color));
        hit.on('pointerdown', btn.onClick);
      }
      c.add([g, txt, hit]);
    });

    applyScreenFixed(c);
    this.resultContainer = c;
  }

  /**
   * 195차 무리 걸림 판정 — 입질이 정해진 직후(문 바늘 선택 뒤 · 챔질 전) 한 번.
   * 열기·전갱이가 제철이고 그 어종의 입질 확률(활성도)이 50% 이상이면 두 마리 10% · 세 마리 2.5%.
   * 같이 물리는 개체는 같은 어종으로 다시 뽑고(크기는 제각각), 미끼를 단 다른 바늘(전갱이면 반짝이 빈 바늘도)에 건다.
   * 바늘이 모자라면 그 마릿수는 나오지 않는다.
   */
  private rollSchool(ctx: SpawnContext, f: SpawnedFish): void {
    const plan = InventoryStore.schoolHookPlan(f.speciesId);
    this.pendingBittenHook = plan.bitten;
    const slots = 1 + plan.extras.length;
    // 196차 — 루어는 무리 걸림 없음 · 타이라바(바늘 2개)는 ¼ — 드문 쌍걸이
    const kitMult = schoolKitMult(this.lureMode ? 'lure_hard' : InventoryStore.rigSummary().kit);
    let n: SchoolCount = rollSchoolHookup(f.speciesId, ctx.month, speciesBiteReadiness(ctx, f.speciesId), slots, Math.random(), kitMult);
    if (import.meta.env.DEV && this.devSchoolForce) {
      n = Math.min(this.devSchoolForce, slots) as SchoolCount;
      this.devSchoolForce = null;
    }
    const hooks = Phaser.Utils.Array.Shuffle([...plan.extras]);
    const sctx: SpawnContext = { ...ctx, speciesFilter: [f.speciesId] };
    this.pendingSchool = [];
    this.pendingSchoolHooks = [];
    for (let k = 1; k < n; k++) {
      this.pendingSchool.push(spawnFish(sctx));
      this.pendingSchoolHooks.push(hooks[k - 1]);
    }
  }

  /**
   * 다관점 히트 — 원투 카드 채비의 각 미끼 바늘에 개별 확률(수심층별 오라클)로
   * 추가 어획을 판정한다. 걸린 바늘의 미끼는 소모된다.
   * 195차 — 이미 고기가 걸린 바늘(문 바늘 · 무리 걸림 바늘)은 건너뛴다.
   */
  private rollMultiHit(occupied: ReadonlySet<number> = new Set()): string[] {
    const sp = InventoryStore.spreader;
    if (!InventoryStore.isSurfRigReady() || sp.kind !== 'CARD_RIG' || !sp.cardType) return [];
    const info = CARD_RIG_INFO[sp.cardType];
    const extra: string[] = [];
    const flasher = InventoryStore.rigSummary().flasher;
    // 196차 — 단수가 3~7로 늘었다: 실제 미끼 칸 수(= 아이템 단수)가 기준이다(표의 단수는 간격용)
    const hooks = sp.hookBaits.length || info.hooks;
    for (let i = 0; i < hooks; i++) {
      if (occupied.has(i)) continue;
      const baitItem = sp.hookBaits[i] ? InventoryStore.find(sp.hookBaits[i]!) : undefined;
      // 193차 — 미끼 없는 반짝이 바늘도 전갱이는 문다(10%). 민바늘에 미끼가 없으면 판정하지 않는다
      if (!baitItem && !flasher) continue;
      const hz = Math.max(0.3, this.rig.baitZ - (i + 1) * info.gapM);
      const ctx = this.buildSpawnCtx(false);
      ctx.depthZ = hz;
      if (baitItem) ctx.baitKey = baitKeyOf(baitItem) ?? ctx.baitKey;
      else {
        ctx.baitKey = 'krill';
        ctx.speciesFilter = (ctx.speciesFilter ?? [FLASHER_TARGET_SPECIES]).filter((id) => id === FLASHER_TARGET_SPECIES);
        if (ctx.speciesFilter.length === 0 || candidateCount(ctx) === 0) continue;
      }
      // 바늘별 독립 판정 — 수심층 친화도에 비례 (기본 18%) · 반짝이 단독 바늘은 그 10%
      const p = 0.18 * Math.min(1.6, Math.max(0.4, getBaitAffinity(ctx))) * (baitItem ? 1 : FLASHER_ONLY_BITE_MULT);
      if (Math.random() < p) {
        const ef = spawnFish(ctx);
        if (ef.isUndersized || ef.isClosedSeason) continue;
        // 추가 어획은 살림통 → 어창 → 가방 차례로 즉시 보관(410 `stowCatch`) — 다 차면 방생 처리
        const efTexture = resolveFishTexture(ef.speciesId, ef.lengthCm, ef.sex);
        let tag = '';
        const where = stowCatch({ speciesId: ef.speciesId, nameKo: ef.nameKo, lengthCm: ef.lengthCm, weightG: ef.weightG, sex: ef.sex, iconTexture: efTexture, catchMethod: 'rod', originRegion: GameState.originRegionId });
        tag = where === 'well' ? ' (살림통)' : where === 'cooler' ? ' (쿨러)' : where === 'bag' ? ' (인벤토리)' : ' (자리 없음 — 방생)';
        this.sessionCatch.push(`${ef.nameKo} ${ef.lengthCm}cm`);
        const mark = GameState.addCaughtFish(ef.speciesId, ef.nameKo, ef.lengthCm, ef.weightG, 'rod', this.spotKind());
        if (where) TownNewsStore.add(mark, this.spotKind());
        TownNewsStore.noteCatch(this.cfg.region, ef.speciesId, ef.lengthCm, false);
        if (baitItem) InventoryStore.consumeBaitNode(i);   // 해당 단 미끼 소모(두 미끼면 2개 · 남은 미끼가 있으면 다시 꿰어 둔다)
        extra.push(`${ef.nameKo} ${ef.lengthCm}cm${tag}`);
      }
    }
    return extra;
  }

  private finishFight(title: string, body: string, color: string, fishTexture?: string, imgScale = 1): void {
    this.fpState = 'result';
    this.fight = null;
    this.showResultPanel(title, body, color, fishTexture, imgScale);
  }

  /** 결과 패널 (다시 캐스팅 / 그만하기) — 어종 이미지가 있으면 실사 픽셀 생선 표시 */
  private showResultPanel(title: string, body: string, color: string, fishTexture?: string, imgScale = 1): void {
    this.resultContainer?.destroy();
    const hasImage = !!fishTexture && this.textures.exists(fishTexture);
    const ph = hasImage ? 360 : 230;
    const half = ph / 2;
    const c = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 24).setDepth(110);

    const bg = this.add.graphics();
    bg.fillStyle(0x0a1628, 0.97);
    bg.fillRoundedRect(-230, -half, 460, ph, 8);
    bg.lineStyle(2, 0x2a5a8a, 1);
    bg.strokeRoundedRect(-230, -half, 460, ph, 8);
    c.add(bg);

    const t1 = this.add.text(0, -half + 30, title, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '19px', color, fontStyle: 'bold',
    }).setOrigin(0.5);
    c.add(t1);

    // 실사 픽셀 생선 이미지 (감성돔/광어 등) — 개체 크기에 따라 확대/축소
    if (hasImage && fishTexture) {
      const src = this.textures.get(fishTexture).getSourceImage() as HTMLImageElement;
      const [dw, dh] = this.fishDisplaySize(src, 264, 107, 360, 146, imgScale);
      const img = this.add.image(0, -half + 122, fishTexture).setDisplaySize(dw, dh);
      c.add(img);
    }

    const t2 = this.add.text(0, hasImage ? half - 130 : -6, body, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#d0e8f5', align: 'center', lineSpacing: 6,
    }).setOrigin(0.5);
    c.add(t2);

    const btnY = half - 48;
    const mkBtn = (bx: number, label: string, fill: number, stroke: number, txtColor: string, onClick: () => void): void => {
      const g = this.add.graphics();
      g.fillStyle(fill, 0.95); g.fillRoundedRect(bx - 90, btnY - 19, 180, 38, 5);
      g.lineStyle(2, stroke, 1); g.strokeRoundedRect(bx - 90, btnY - 19, 180, 38, 5);
      const txt = this.add.text(bx, btnY, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: txtColor, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.add.rectangle(bx, btnY, 180, 38, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => txt.setColor('#ffffff'));
      hit.on('pointerout', () => txt.setColor(txtColor));
      hit.on('pointerdown', onClick);
      c.add([g, txt, hit]);
    };
    // 155차 — 결과 뒤에는 언제나 필드로 돌아간다. 채비가 모자라면 그 사실만 알려 둔다.
    const missing = InventoryStore.getMissingRigParts();
    if (missing.length > 0) {
      const note = this.add.text(-100, btnY, `채비 보충 필요: ${missing.join(', ')}`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ff9a6a', fontStyle: 'bold',
        align: 'center', wordWrap: { width: 190 },
      }).setOrigin(0.5);
      c.add(note);
    }
    mkBtn(missing.length > 0 ? 100 : 0, '필드로 돌아가기 (SPACE)', 0x0d4a2e, 0x4af2a1, '#4af2a1', () => this.exitToField());

    applyScreenFixed(c);
    this.resultContainer = c;
  }


  /** 149차 — 이 세션의 어획 장소 종류 (구멍치기 우선) */
  private spotKind(): StorySpotKind {
    return this.cfg.hole ? 'hole' : (this.cfg.spotKind ?? 'shore');
  }

  /**
   * 드리프트 상태 조작 안내. 149차 — 구멍치기는 **흘리는 낚시가 아니다**:
   * 발밑 수직이라 횡이동·뒷줄견제·밑밥 리드가 의미 없고, 대신 들었다 내리는 고패질이 전부다.
   */
  /**
   * 371(6) 베일(베이트 릴은 클러치)을 열고 닫는다 — R · 핸들 첫 바퀴 · 챔질. 「탁」 소리와 릴 그림의 베일 암이 함께 바뀐다.
   */
  private setBail(open: boolean): void {
    if (this.bailOpen === open) return;
    this.bailOpen = open;
    if (this.fp3dSound && this.fp3d?.api) this.fp3d.api.sfx('bail'); else playBailClick();   // 373 B — 엔진 소리가 켜져 있으면 엔진이 낸다
  }

  /** 371(6) 휠 한 칸 — 드랙 노브를 돌린다(칸 끝이면 소리 없이 그대로) · 노브 게이지를 잠깐 띄운다 */
  private turnDragKnob(delta: 1 | -1): void {
    this.wheelTurns++;
    const n = stepReelDrag(delta);

    if (n === null) return;
    const v = reelDragView();
    const api = this.fp3d?.api;
    if (api) api.F.knobT = 1.6;   // 373 B 도움 보조 — 릴 옆 드랙 칸이 잠깐 보인다
    if (this.fp3dSound && api) api.sfx('detent', n / v.notches); else playDragClick(n / v.notches, delta > 0);
  }

  /** 199차 — 스풀(베일)을 열고 닫는 순간 상태 줄만 바꾼다(구 하단 조작 띠가 하던 상황 알림) */
  private lastSpoolOpen = false;
  private refreshSpoolState(): void {
    const open = !!this.bailOpen && (this.fpState === 'drift' || this.fpState === 'fighting');
    if (open === this.lastSpoolOpen) return;
    this.lastSpoolOpen = open;
    const bait = InventoryStore.reelSpec?.kind === 'bait';   // 371(6) 베이트 릴은 베일이 아니라 클러치
    if (open) this.stateText.setText(this.fpState === 'fighting' ? '줄 주는 중 — 고기가 원하는 방향으로 달립니다' : bait ? '클러치 열림 — 원줄이 나갑니다' : '베일 열림 — 원줄이 나갑니다');
    else if (this.fpState === 'fighting') this.stateText.setText('파이팅 — 초록 칸을 지키세요');
    else if (this.fpState === 'drift') this.stateText.setText(this.driftHintText());
  }

  private driftHintText(): string {
    const hole = this.cfg.hole;
    // 199차 — 상태 줄은 「지금 무슨 상황인가」만 말한다(키 안내는 R11 — 회수 가이드·F1)
    if (hole) return `구멍치기 (${hole.labelKo})`;
    return '채비 흘리는 중';
  }

  /**
   * 밑밥 파슬 시뮬 (B-2) — 각 파슬 위치의 조류(TidalCurrentEngine)로 (x, d) 드리프트
   * + z 침강 + 확산. 같은 parcel 데이터를 정면/수평/수직 세 뷰가 동시에 소비한다.
   */
  private updateChumParcels(dt: number, hoursNow: number): void {
    if (this.chumParcels.length > 0) {
      for (const pc of this.chumParcels) {
        // 383 찌 · 원투는 채비와 같은 흐름(엔진 흐름 장)으로 흘린다
        const fl = this.physDrift ? this.fp3d?.api?.flowLocal(pc.d, pc.x, pc.z) : null;
        const inf = fl ? null : this.tidal.calc({ x: pc.x, y: pc.d, z: pc.z }, 0, hoursNow);
        // rev2: 국소 지형(seabed.depthAt) 주입 — 관통 금지 + 접촉 시 코팅 시작 (§2-4)
        stepChum(pc, dt, fl ? { x: fl.x, d: fl.d } : { x: inf!.force.x, d: inf!.force.y }, this.cfg.zMaxM,
          (d) => this.seabed.depthAt(d));
      }
      // rev2: 수명(8s) 초과 or 코팅 페이드 종료 = 완전 제거
      this.chumParcels = this.chumParcels.filter((pc) => !isChumExpired(pc));
    }
  }

  private flashState(msg: string): void {
    this.stateText.setText(msg);
    if (this.fp3d) this.sayBubble(msg, true);   // 373 D 3D 화면에서는 상태 줄이 숨어 있다 — 짧은 말풍선으로
    this.time.delayedCall(2200, () => {
      if (this.fpState === 'drift') this.stateText.setText(this.driftHintText());
    });
  }

  // ═══════════════════════════════════════════════════
  // 필드 복귀 (그만하기 / ESC) — stop + resume (낚시 시점 위치 보존)
  // ═══════════════════════════════════════════════════
  /**
   * 1인칭 종료 — 쿨러 어획은 **자동으로 인벤토리로 이송하지 않는다**.
   * 쿨러 팝업(B/보관함 클릭) 우클릭 '인벤토리로 넣기'로 직접 옮겨야 하며,
   * 쿨러의 매질(얼음) 규칙에 따라 신선도가 진행된다.
   */
  // ═══════════════════════════════════════════════════
  // 373 — 3D 화면(엔진) · 싸움 · 랜딩
  // ═══════════════════════════════════════════════════
  /** 3D 층 — 화면 전체를 그리는 엔진(시험장과 같은 원본) */
  private fp3d?: Fp3dLayer;
  /** 하늘 · 해 자리를 마지막으로 맞춘 때(ms) — 실시간 시계를 1분마다 따라간다 */
  private fp3dSkyAt = 0;
  /** 373 B 엔진 3D 소리가 켜져 있다(겹치는 게임 효과음 · 환경음은 끈다) */
  private fp3dSound = false;
  /** 373 B 설정 「낚시 싸움 도움」(장력 호 · 드랙 칸 · 화살표) */
  private fightAssist = true;
  /** 375 기다림 창 모드(보이지 않고 필드가 창으로 비춘다) */
  private windowed = false;
  /** 375 원투 창 — 시선을 드는 각(°) · 초릿대 끝이 화면 위 1/3에 오도록 프레임마다 맞춘다 */
  private windowLookUp = 24;
  /** 374(2) 설정 「화면 흔들림」 */
  private shakeOn = true;
  /** 373 B 처음 세 번 싸움 — 도움 보조를 꺼도 안내 한마디가 나온다 */
  private fightTutor = false;
  /** 324 → 373 B 스풀에 감아 둔 줄 · 바늘이 버티는 힘 · 바늘에 힘이 걸린 시간 */
  private fightSpoolCapM = 300;
  private hookKg = Infinity;
  private hookStrainT = 0;
  /** 324 → 373 B 되살아남 — 굴린 계획 · 이번 제압에서 굴렸나 · 되살아난 횟수 · 낌새 남은 시간 */
  private secondWind: SecondWindPlan | null = null;
  private secondWindRolled = false;
  private secondWindUsed = 0;
  private secondWindWarnT = 0;
  /** 371(6) → 373 B 원줄 꼬임(드랙이 미끄러지는 동안 감은 시간) */
  private lineTwistSec = 0;

  /** 엔진을 싣는다 — 못 쓰면(WebGL 없음) 알리고 필드로 */
  private startFp3d(): void {
    const layer = this.fp3d;
    const stage = this.cfg.stage;
    if (!layer || !stage) { this.failNo3d(); return; }
    this.fp3dSkyAt = this.time.now;
    void layer.load({ stage, opts: this.fp3dOpts(), gear: this.fp3dGear(), onEnd: (i) => this.onFp3dEnd(i), onGear: (g) => this.onLandingGear(g.k), onInjury: (i) => this.onFp3dInjury(i.k), onSnag: (i) => this.onFp3dSnag(i), depth: 0 }).then((ok) => {
      if (layer !== this.fp3d) return;   // 그사이 씬을 나갔다
      if (!ok) { this.failNo3d(); return; }
      const api = layer.api!;
      api.F.bail = !!this.bailOpen;
      api.F.notch = reelDragView().notch;
      // 373 B — 3D 소리(드랙 클리커 · 기어 · 대 삐걱 · 물보라 · 파도 · 바람 · 비)는 엔진이 · 겹치는 게임 환경음은 끈다
      const st = loadSettings();
      this.fp3dSound = st.sfxOn !== false;
      if (this.windowed) api.sound(false, 0);   // 375 창 모드 — 필드의 바닷가 소리가 흐른다(펼칠 때 켠다)
      else {
        api.sound(st.sfxOn !== false, st.sfxOn !== false ? st.sfxVolume : 0);
        if (this.fp3dSound) setAmbience({ sea: 0, rain: 0, wind: 0, thunder: weatherSoundLevels(this.cfg.region).thunder });
      }
      this.fightAssist = st.fightAssist !== false;
      this.shakeOn = st.screenShake !== false;
      // 373 C(2) 화면 점 크기(설정 「1인칭 화면」) — 설정 창에서 바꾸면 곧바로
      this.fp3dPx = this.windowed ? 2 : st.fp3dFinePx ? 1 : 2;   // 375 창은 굵은 점(창 배율이 정수 3)
      api.setPx(this.fp3dPx);
      const onPx = (n: number): void => { this.fp3dPx = n; this.fpsLowT = 0; layer.api?.setPx(n); };
      this.game.events.on('fp3d-px', onPx);
      this.events.once('shutdown', () => this.game.events.off('fp3d-px', onPx));
      // 374(2) 일시정지 메뉴 → 설정에서 바꾼 「낚시 싸움 도움」 · 「화면 흔들림」을 돌아오는 순간 다시 읽는다
      const onResume = (): void => { const s2 = loadSettings(); this.fightAssist = s2.fightAssist !== false; this.shakeOn = s2.screenShake !== false; };
      this.events.on('resume', onResume); this.events.on('wake', onResume);
      this.events.once('shutdown', () => { this.events.off('resume', onResume); this.events.off('wake', onResume); });
      this.fp3dSay = this.add.text(GAME_WIDTH / 2, 150, '', worldLabelStyle(20)).setOrigin(0.5).setDepth(72).setVisible(false);
    });
  }

  /** WebGL을 못 쓰는 컴퓨터 — 알리고 필드로(채비는 그대로) */
  private failNo3d(): void {
    if (this.fpState === 'result') return;
    if (this.windowed) { this.registry.set('fp_exit_msg', '낚시 화면을 열지 못했다'); this.scene.stop(); return; }   // 375 창 모드 — 필드가 알린다
    this.fpState = 'result';
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2, '이 컴퓨터에서는 낚시 화면을 열 수 없다\n하드웨어 가속을 켜 보자', { ...worldLabelStyle(16, { align: 'center' }), lineSpacing: 8 })
      .setOrigin(0.5).setDepth(120);
    this.registry.set('fp_exit_msg', '낚시 화면을 열지 못했다');
    this.time.delayedCall(2600, () => this.exitToField());
  }

  /** 엔진 고를 것 — 실제 시각(KST) · 날씨 · 바람(실측 풍향 · 풍속) · 너울 · 물높이 · 물때 · 달 */
  /** 381 B 엔진에 넘기는 구멍 — 수심 · 실측 파고에서 구멍 안 출렁임 · 가진 헤드랜턴 밝기 */
  private holeExt(): { depth: number; ampM: number; periodS: number; lampLm: number } {
    const waveM = ExternalDataStore.getWaveHeightM(this.cfg.region) ?? 0.5;
    // 바닥 = 입질 · 밑걸림이 보는 그 해저(구멍 자리의 단면 수심) — 엔진의 「톡」과 게임의 「바닥」이 한 값
    const depth = Math.min(this.cfg.zMaxM, this.seabed.depthAt(this.cfg.castDistanceM));
    return { depth, ...holeSurge(waveM), lampLm: InventoryStore.bestLampLumens() };
  }

  private fp3dOpts(): Record<string, unknown> {
    const region = this.cfg.region;
    const kma = ExternalDataStore.getKmaWeather(region);
    const waveM = ExternalDataStore.getWaveHeightM(region) ?? 0.5;
    const cs = calculateTideInfo().currentStrength;
    return {
      hour: kstHourFloat(),
      month: Number(kstParts().mo),
      weather: fp3dWeatherOf(ExternalDataStore.getWeatherKind(region)),
      wave: Phaser.Math.Clamp(waveM / 2, 0, 1.2),
      windFrom: kma?.windDirectionDeg ?? 0,
      windMs: kma?.windSpeedMs ?? 2,
      tide: Phaser.Math.Clamp(-(this.cfg.tideLiftM ?? 0), -1.2, 1.2),
      tideK: cs > 0.66 ? 'spring' : cs < 0.33 ? 'neap' : 'mid',
      realSun: true, px: 2, tutor: false, armK: 10, glove: this.fp3dGlove(), shoe: this.fp3dShoe(), spot: 0, turn: 0,
      ctrl: true,   // 373 D 방파제 테트라포드 위(F 발판)는 출입통제 구역(사용자 결정)
    };
  }

  /** 어종 → 엔진 몸 모양(7) */
  private fp3dShapeOf(speciesId: string, kg: number): Fp3dShape {
    const form = fightBodyFormOf(speciesId);
    if (form === 'flat') return 'flat';
    if (form === 'cephalopod') return /octopus/.test(speciesId) ? 'octo' : /cuttle/.test(speciesId) ? 'cuttle' : 'squid';
    if (form === 'fusiform' || form === 'elongated') return kg >= 20 ? 'tuna' : 'fusi';
    return 'deep';
  }

  /** 엔진 장비 · 고기 — 대 길이 · 대가 견디는 힘 · 릴 드랙 · 원줄/목줄 세기(마모 반영) · 고기(있으면) */
  private fp3dGear(f?: SpawnedFish): Fp3dGameFish {
    const rod = InventoryStore.handRodSpec, reel = InventoryStore.reelSpec;
    const lines = InventoryStore.lineWearView();
    const mat = (m: string | undefined): string => (m === 'pe_braid' ? 'pe' : m === 'fluorocarbon' ? 'fluoro' : 'nylon');
    const main = lines.find((l) => l.role === 'main'), leader = lines.find((l) => l.role === 'leader') ?? main;
    const cap = InventoryStore.lineCapacityKg() ?? 3;
    const kg = f ? f.weightG / 1000 * this.schoolMult : 1;
    const floatRig = !this.lureMode && !this.surfMode;
    return {
      shape: f ? this.fp3dShapeOf(f.speciesId, kg) : 'deep',
      fish: {
        ...(f ? { ko: `${f.nameKo} ${kg.toFixed(2)}kg`, id: f.speciesId, kg, lenM: f.lengthCm / 100 } : {}),
        line: cap, reel: reel?.maxDragKg ?? 3,
        rodLen: rod?.lengthM ?? 3, rodKg: Math.max(0.3, (rod?.powerKg ?? 2) * 0.35),
      },
      rig: {
        main: [mat(main?.material), main?.effectiveKg ?? cap],
        leader: [mat(leader?.material), leader?.effectiveKg ?? cap],
        conn: floatRig ? 'swivel' : 'direct',
        rig: this.lureMode ? '루어' : this.surfMode ? '봉돌 · 바늘' : '찌 · 봉돌 · 도래',
      },
    };
  }

  /** 한 프레임 — 게임 값(마우스 · 감기 · 베일 · 드랙 · 찌 잠김 · 대 끝 · 채비 자리)을 엔진에 넣고 그린다 */
  private stepFp3d(dt: number): void {
    const layer = this.fp3d, api = layer?.api;
    if (!layer || !api) return;
    // 마우스 자리 → 대의 좌우 · 세운 높이(시험장과 같은 조작). 마우스를 처음 움직이기 전에는 기본 겨눔(가운데 · 조금 아래)
    const p = this.input.activePointer;
    if (p.x !== 0 || p.y !== 0) {
      api.IN.mx = Phaser.Math.Clamp((p.x / GAME_WIDTH) * 2 - 1, -1, 1);
      api.IN.my = Phaser.Math.Clamp((p.y / GAME_HEIGHT) * 2 - 1, -1, 1);
    }
    const blocked = !!(this.guideHub || this.coolerPanel || this.invPanel || this.fpState === 'result');
    api.IN.down = this.reeling && !blocked;
    api.F.notch = reelDragView().notch;
    // 373 B — 도움 보조 · 안내 · 감기 빠르기(릴 제원) · 스풀 · 대 · 꼬임 · 무리
    const fighting = this.fpState === 'fighting';
    layer.ext.assist = this.fightAssist;
    // 381 A 걸린 동안 엔진이 채비를 그 자리에 박는다(풀기 · 끊기는 손동작) — 거치대에서 걸린 채 집어 든 대도 같은 길
    const snagged = !!this.snagStuck && this.fpState === 'drift';
    layer.ext.snag = snagged;
    const holeDrift = !!this.cfg.hole && this.fpState === 'drift';   // 381 B 내리기 · 고패질 혼잣말
    layer.ext.tutor = (fighting && (this.fightTutor || this.fightAssist)) || snagged || holeDrift || (fighting && !!this.cfg.hole);
    api.O.reelSpd = fighting ? this.fightReelMps() : 1.7;
    layer.ext.spoolCapM = fighting ? this.fightSpoolCapM : this.spoolCapacityM(this.distM);
    layer.ext.rodPowerKg = InventoryStore.handRodSpec?.powerKg ?? 0;
    layer.ext.twist = Math.min(1, this.lineTwistSec / 3);
    layer.ext.extras = fighting ? this.schoolExtras.map((x) => ({ shape: this.fp3dShapeOf(x.speciesId, x.weightG / 1000), lenM: x.lengthCm / 100 })) : [];
    layer.ext.hole = this.cfg.hole ? this.holeExt() : null;
    if (this.fpState === 'drift') {
      api.F.bail = !!this.bailOpen;
      // 383 찌 · 원투는 엔진 흘림 물리가 채비를 쥔다(rig = null) · 루어는 게임이 자리를 넘긴다
      const phys = this.physDrift;
      layer.ext.drift = phys ? this.driftExt() : null;
      layer.ext.flowVis = phys;
      api.IN.hold = !!this.hKey?.isDown;
      layer.ext.rig = this.cfg.hole || phys ? null : { dist: Math.max(1, this.distM), lat: this.rig.floatX, settle: this.rig.settled ? 1 : 0.4 };
      layer.ext.floatSink = this.floatSinkVisM;
      layer.ext.tipKg = this.surfMode ? Math.min(1.5, this.floatSinkVisM * 2) : 0;   // 원투 · 루어 — 찌 대신 초릿대가 까딱
    } else {
      layer.ext.rig = null; layer.ext.floatSink = 0; layer.ext.tipKg = 0; layer.ext.flowVis = false;
    }
    // 실시간 시계 — 1분마다 해 자리 · 하늘
    if (this.time.now - this.fp3dSkyAt > 60_000) {
      this.fp3dSkyAt = this.time.now;
      api.O.hour = kstHourFloat();
      api.applySky();
    }
    // 373 C 가이드 · 도움말이 열려 있으면 엔진을 멈춘다(373 A에서는 뒤에서 싸움이 계속 흘렀다)
    layer.ext.patrolP = TETRAPOD_PATROL_P;
    if (this.guideHub || this.fpPause) return;
    this.tickLandingDraw(dt);
    const hpBefore = this.syncFp3dBody(api);   // 373 E 엔진 체력 = 게임 HP(1인칭에서는 보이지 않는다)
    layer.step(performance.now());
    this.afterFp3dBody(api, hpBefore, dt);
    this.catchShow?.update(dt);   // 373 D 들어 보이기 → 돌려 보기 → 기록지
    // 릴 노브 화면 자리 — 드랙 · 베일 가리킴 안내가 3D 릴을 가리킨다
    const scr = api.screen();
    this.reelKnobPos = layer.toGame(scr.reel);
    // 373 D 상황 한마디(주인공 혼잣말 + 키 칩 · 화살표와 릴 고리는 엔진 겹침 그림) — 그 일이 일어난 자리 옆
    const tip = layer.toGame(scr.tip);
    this.guideLine?.update(fighting || snagged || holeDrift ? scr.word : null, { tip, reel: layer.toGame(scr.reel), low: { x: GAME_WIDTH / 2, y: (this.belt?.topY ?? GAME_HEIGHT - 80) - 22 } }, dt);
    this.updateBelt(dt, scr);
    // 373 C 엔진이 한 말(빗나갔다 · 찍었다 · 그물이 찢어졌다 …) — 앞부분만 짧은 말풍선으로
    if (scr.say && scr.say.n !== this.fp3dSayN) {
      this.fp3dSayN = scr.say.n;
      if (!this.missedShown) this.sayBubble(scr.say.t.split(' — ')[0], scr.say.cls === 'bad');   // 374 G1 놓친 한마디가 떠 있으면 같은 말을 또 띄우지 않는다
    }
    if (this.fp3dSay?.visible && (this.fp3dSayT -= dt) <= 0) this.fp3dSay.setVisible(false);
    this.updateControlsHint(layer, scr, dt);
    // 374 시안 E2 — 릴 옆 반고리(장력 · 드랙 · 칸) · 「낚시 싸움 도움」을 켠 동안 · 싸우는 동안만. 엔진의 릴 둘레 호는 끈다(같은 정보 두 번)
    layer.ext.gameRing = true;
    layer.ext.calm = !this.shakeOn;
    layer.ext.lookUp = this.windowed && this.surfMode ? this.windowLookUp : 0;   // 375 원투 창 — 초릿대 끝을 본다
    // 375(2) 거치 순간 — 대 · 손을 뺀 화면을 몇 프레임 그린다(필드가 거치대 창 배경으로 한 장 찍는다)
    layer.ext.bare = this.windowParkFrames >= 0;
    if (this.windowParkFrames >= 0) this.windowParkFrames++;
    const dv = reelDragView(), lc = Math.max(0.1, dv.lineCapKg);
    this.fightRing?.update(fighting && this.fightAssist && !this.catchShow, this.reelKnobPos, Number(scr.tension), dv.dragKg / lc,
      [DRAG_ADVISED_LINE_FRAC[0], DRAG_ADVISED_LINE_FRAC[1]], dv.notch, dv.notches, dt);
    // 374(2) 라인 카운터 릴이면 릴 아래 숫자 창(풀린 줄 m) — 기록지 · 놓친 순간엔 접는다
    this.lineCounter?.update(this.catchShow || this.missedShown ? undefined : InventoryStore.reelSpec?.lineCounter, this.reelKnobPos, Number(scr.lineM ?? 0), dt);
  }

  // ── 373 D 화면 위 것들 — 허리 벨트 · 상황 한마디 · 조작 칩 · 일시정지 메뉴 ──
  private belt?: FpBelt;
  private guideLine?: FpGuideLine;
  private fightRing?: FpFightRing;
  private lineCounter?: FpLineCounter;
  private fpPause?: PauseMenu;
  private catchShow?: FpCatchShow;
  private quitConfirm: ConfirmDialog | null = null;
  /** 조작 칩(? · F1 · 첫 입질) — 4초 뒤 저절로 사라진다(상시로 띄우지 않는다 — 사용자 지시) */
  private ctrlHint?: { chips: Phaser.GameObjects.Container[]; key: string; ttl: number; sig: string };
  /** 입질을 처음 만났을 때 한 번 — 대 끝 옆 「우클릭 챔질」 칩 */
  private biteHintShown = false;
  /** 405 — 이 판에 「C 밑밥」 칩을 띄웠다 */
  private chumHintShown = false;

  /** 벨트 칸 상태 — 뜰채 · 갸프(허리 · 손 · 가방) · 가방 · 어창 수. 고기가 다 왔거나 안내가 그 키를 말하면 빛난다 */
  private updateBelt(dt: number, scr: Fp3dScreen): void {
    const b = this.belt;
    if (!b) return;
    const show = !this.catchShow;
    b.setVisible(show);
    if (!show) return;
    const keys = new Set(scr.word?.keys ?? []);
    const net = InventoryStore.landingTool('net')?.item ?? null, gaff = InventoryStore.landingTool('gaff')?.item ?? null;
    const bag = InventoryStore.items.find((i) => i.equipped && i.subCategory === '가방') ?? null;
    const cooler = InventoryStore.find('inv_cooler') ?? null, bakkan = InventoryStore.find('inv_bakkan') ?? null;
    this.tickLiveWells(dt);
    const st: BeltSlotState[] = [
      { key: 'N', item: net, hot: keys.has('N') },
      { key: 'K', item: gaff, hot: keys.has('K') },
      { key: 'I', item: bag, onClick: () => this.toggleFpInventory() },
      { key: 'C', item: cooler, count: cooler ? `${CoolerStore.count()}/${COOLER_CAPACITY}` : '', onClick: () => this.openCoolerPanel() },
      // 410 살림통 — 물이 없으면 마릿수를 적지 않는다
      { key: 'V', item: bakkan, count: LiveWellStore.bakkanFilled ? `${liveCount(LiveWellStore.bakkan.state)}/${LIVE_WELLS.bakkan.slots}` : '', onClick: () => this.openWellPanel() },
    ];
    b.set(st, dt, this.fpState === 'fighting');
  }

  /** ? · F1 — 지금 쓸 수 있는 조작을 그 자리 옆 키 칩으로 4초(다시 누르면 접는다) */
  private showControlsHint(ttl = 4): void {
    if (this.ctrlHint) { this.hideControlsHint(); return; }
    this.ctrlHint = { chips: [], key: '', ttl, sig: '' };
  }
  private hideControlsHint(): void {
    this.ctrlHint?.chips.forEach((c) => c.destroy());
    this.ctrlHint = undefined;
  }

  /** 지금 할 수 있는 조작 — 자리(대 끝 · 릴 · 아래)마다 키 칩 + 한 낱말 */
  private controlsFor(): { at: 'tip' | 'reel' | 'low'; k: string; w: string }[] {
    if (this.fpState === 'fighting') return [
      { at: 'tip', k: '마우스', w: '대 세우기' },
      { at: 'reel', k: 'LMB', w: '감기' }, { at: 'reel', k: 'Wheel', w: '드랙' }, { at: 'reel', k: 'R', w: '베일' },
      { at: 'low', k: 'N', w: '뜰채' }, { at: 'low', k: 'K', w: '갸프' }, { at: 'low', k: 'G', w: '턱 잡기' }, { at: 'low', k: 'F', w: '발판' },
    ];
    if (this.fpState === 'drift') return [
      { at: 'tip', k: 'RMB', w: '챔질' },
      { at: 'reel', k: 'LMB', w: '감기' }, { at: 'reel', k: 'Wheel', w: '드랙' }, { at: 'reel', k: 'R', w: '베일' },
      { at: 'low', k: 'H', w: '뒷줄 잡기' }, { at: 'low', k: 'C', w: '밑밥' }, { at: 'low', k: 'ESC', w: '메뉴' },
    ];
    return [];
  }

  private updateControlsHint(layer: Fp3dLayer, scr: Fp3dScreen, dt: number): void {
    // 첫 입질 — 대 끝 옆 「우클릭 챔질」 칩 4초(멈추지 않는다)
    if (!this.windowed && !this.biteHintShown && this.fpState === 'drift' && this.prevStage != null && !GameState.getFlag('guideSeen.bite')) {   // 375 창 모드는 필드 창이 짚는다
      this.biteHintShown = true;
      GameState.setFlag('guideSeen.bite');
      if (!this.ctrlHint) { this.showControlsHint(4); this.ctrlHint!.key = 'bite'; }
    }
    // 405 — 밑밥을 한 번도 던져 보지 않았으면 기다리는 동안 「C 밑밥」 칩(던지면 다시 뜨지 않는다)
    if (!this.windowed && !this.chumHintShown && !this.ctrlHint && this.fpState === 'drift' && this.prevStage == null
      && !GameState.getFlag('guideSeen.chum') && InventoryStore.hasChumTub() && CoolerStore.chumRemaining > 0) {
      this.chumHintShown = true;
      this.showControlsHint(5); this.ctrlHint!.key = 'chum';
    }
    const h = this.ctrlHint;
    if (!h) return;
    if ((h.ttl -= dt) <= 0) { this.hideControlsHint(); return; }
    const items = h.key === 'bite' ? [{ at: 'tip' as const, k: 'RMB', w: '챔질' }]
      : h.key === 'chum' ? [{ at: 'low' as const, k: 'C', w: '밑밥' }] : this.controlsFor();
    const sig = `${h.key}|${items.map((i) => i.w).join('/')}`;
    if (h.sig !== sig) {
      h.chips.forEach((c) => c.destroy());
      h.chips = items.map((i) => {
        const chip = makeKeyChip(this, i.k, 13);
        const lb = this.add.text(chip.width / 2 + 6, 0, t(i.w), worldLabelStyle(15)).setOrigin(0, 0.5);
        const c = this.add.container(0, 0, [chip, lb]).setDepth(75);
        c.setSize(chip.width + 6 + lb.width, 26);
        applyScreenFixed(c);
        return c;
      });
      h.sig = sig;
    }
    const tip = layer.toGame(scr.tip) ?? { x: GAME_WIDTH * 0.6, y: 120 };
    const reel = layer.toGame(scr.reel) ?? { x: GAME_WIDTH * 0.62, y: GAME_HEIGHT * 0.68 };
    const count: Record<string, number> = { tip: 0, reel: 0, low: 0 };
    const lows = items.filter((i) => i.at === 'low').length;
    items.forEach((i, k) => {
      const c = h.chips[k], n = count[i.at]++;
      let x: number, y: number;
      if (i.at === 'low') { x = GAME_WIDTH / 2 + (n - (lows - 1) / 2) * 132 - 40; y = (this.belt?.topY ?? GAME_HEIGHT - 80) - 20; }
      else if (i.at === 'reel') { x = reel.x - 190; y = reel.y - 70 + n * 30; }
      else { x = tip.x - 40; y = tip.y + 40; }
      c.setPosition(Phaser.Math.Clamp(x, 20, GAME_WIDTH - 170), Phaser.Math.Clamp(y, 24, GAME_HEIGHT - 24));
    });
  }

  /** 373 D 일시정지 메뉴(필드 · 집 · 가게와 같은 메뉴) — 계속하기 · 환경설정 · 낚시 그만하기 */
  private openFpPause(): void {
    if (this.fpPause) return;
    this.reeling = false;
    this.fpPause = new PauseMenu(this, [
      { label: '계속하기', action: () => this.closeFpPause() },
      { label: '환경설정', action: () => { this.closeFpPause(); this.scene.pause(); this.scene.launch('SettingsScene', { returnScene: 'FirstPersonFishingScene' }); } },
      {
        label: '낚시 그만하기',
        action: () => {
          if (this.catchShow && this.catchShow.phase !== 'done') { this.flashState('먼저 이 고기를 어떻게 할지 정하자'); return; }
          this.closeFpPause();
          if (this.fpState === 'fighting') this.confirmQuitFight(); else this.exitToField();
        },
      },
    ]);
  }
  private closeFpPause(): void { this.fpPause?.close(); this.fpPause = undefined; }

  /** 장비창 장갑 → 1인칭 손(엔진 장갑 셋 — 기모 · 목장갑 · 해루질 고무장갑) */
  private fp3dGlove(): string {
    const g = InventoryStore.items.find((i) => i.equipped && i.subCategory === '장갑');
    if (!g) return 'none';
    if (/고무|해루질/.test(g.name)) return 'rubber';
    if (/목장갑|작업/.test(g.name) || g.id.startsWith('inv_gloves_work')) return 'work';
    return 'fleece';
  }

  /** 신은 신발 → 엔진 미끄럼(운동화 1 · 갯바위 단화 0.45 · 스파이크 0.32 · 장화 0.8 — 사용자 결정) */
  private fp3dShoe(): string {
    const s = InventoryStore.items.find((i) => i.equipped && i.subCategory === '신발');
    const look = outfitWithGear(GameState.character.outfit);
    return fp3dShoeOf(s ? look.shoes : undefined, s?.name);
  }

  /** 373 C(2) 싸움 중 그만두기 — 고기를 놓는다 */
  private confirmQuitFight(): void {
    if (this.quitConfirm) return;
    const dlg = new ConfirmDialog(this, '고기를 놓고 그만둘까요?',
      () => { dlg.destroy(); this.quitConfirm = null; this.exitToField(); },
      () => { dlg.destroy(); this.quitConfirm = null; },
      { yes: '그만두기', no: '계속 싸우기', danger: true });
    this.add.existing(dlg);
    this.quitConfirm = dlg;
  }

  // ── 373 C(2) 화면 점 크기 · 느려지면 굵은 점으로 ──
  private fp3dPx = 2;
  private fpsLowT = 0;
  /** 고운 점(1px)에서 3초 넘게 초당 40장 아래면 굵은 점(2px)으로 돌아가고 한 번 알린다(설정은 그대로 — 다음 판에 다시 해 본다) */
  private watchFp3dFps(deltaMs: number): void {
    if (this.fp3dPx !== 1) return;
    const fps = 1000 / Math.max(1, deltaMs);
    this.fpsLowT = fps < 40 ? this.fpsLowT + deltaMs / 1000 : Math.max(0, this.fpsLowT - deltaMs / 2000);
    if (this.fpsLowT > 3) {
      this.fp3dPx = 2; this.fpsLowT = 0;
      this.fp3d?.api?.setPx(2);
      this.sayBubble('화면을 굵은 점으로 바꿨다');
    }
  }

  // ── 373 C 뜰채 · 갸프 ──
  private fp3dSay?: Phaser.GameObjects.Text;
  private fp3dSayN = 0;
  private fp3dSayT = 0;
  /** 엔진에서 갸프가 들어간 자리(잡은 고기에 남는다) */
  private landedGaffMark: GaffMark | null = null;
  /** 373 D 엔진이 정한 이 고기의 성향 · 바늘 걸린 자리 */
  private landedPers: string | null = null;
  private landedHpos: string | null = null;
  private landingNetId?: string;
  private landingDrawSec = { net: 0, gaff: 0 };
  private landingOut = { net: false, gaff: false };
  private landingDraw: { kind: 'net' | 'gaff'; t: number } | null = null;

  /** 짧은 말풍선(필드 글자 한 벌 · 2.2초) */
  private sayBubble(text: string, warn = false): void {
    if (!this.fp3dSay) return;
    this.fp3dSay.setText(t(text)).setColor(warn ? WORLD_LABEL_WARN : '#000000').setVisible(true);
    this.fp3dSayT = 2.2;
  }

  /** 373 D 걸린 고기 하나의 성향 · 바늘 자리(무리 걸림 덤 고기는 없음) */
  private persOf(x: SpawnedFish): string | undefined { return x === this.hookedFish && this.landedPers ? this.landedPers : undefined; }
  private hposOf(x: SpawnedFish): string | undefined { return x === this.hookedFish && this.landedHpos ? this.landedHpos : undefined; }

  /** 잡은 고기 중 갸프로 찍은 것(걸린 고기 하나 — 무리 걸림 덤 고기는 아니다) */
  private gaffMarkOf(x: SpawnedFish): GaffMark | undefined {
    return x === this.hookedFish && this.landedGaffMark ? this.landedGaffMark : undefined;
  }

  /** 싸움에 들어갈 때 — 쓸 수 있는 뜰채 · 갸프 제원(찢김 · 자루 꺾임 확률은 이 고기 무게 · 이빨로) */
  private armLandingGear(): void {
    const ext = this.fp3d?.ext;
    if (!ext) return;
    const f = this.hookedFish;
    const kg = f ? (f.weightG / 1000) * this.schoolMult : 0;
    const n = InventoryStore.landingTool('net');
    if (n) {
      const sp = landingNetSpecOf(n.item.id);
      const poleM = sp?.poleM ?? n.item.netReachM ?? 5, hoop = sp?.hoopCm ?? n.item.netHoopCm ?? 50;
      const mesh = sp?.mesh ?? 'nylon', grade = sp?.grade ?? 'basic';
      ext.netSpec = {
        ko: n.item.name, L: poleM, n: sp?.sections ?? Math.max(2, Math.round(poleM / 0.9)), R: hoop / 200, mesh,
        moment: sp?.momentKgM ?? 16, ratedKg: hoopRatedKg(hoop), torn: n.item.fault === 'net_torn', slipP: NET_TORN_SLIP_CHANCE,
        tearP: f ? netTearChance(f.speciesId, mesh) : 0, breakP: netPoleBreakChance(kg, hoop, grade),
      };
      this.landingNetId = n.item.id;
      this.landingDrawSec.net = n.drawSec;
    } else { ext.netSpec = null; this.landingNetId = undefined; }
    const g = InventoryStore.landingTool('gaff');
    if (g) {
      const gs = gaffSpecOf(g.item.id);
      ext.gaffSpec = { ko: g.item.name, L: gs?.poleM ?? 1.5, n: gs?.sections ?? 2, moment: gs?.momentKgM ?? 40 };
      this.landingDrawSec.gaff = g.drawSec;
    } else ext.gaffSpec = null;
    this.landingOut = { net: false, gaff: false };
    this.landingDraw = null;
  }

  /** [N] · [K] — 없으면 말풍선, 가방에만 있으면 꺼내는 동안 기다린다. 엔진에 넘겨도 되면 true */
  private landingKey(kind: 'net' | 'gaff'): boolean {
    const ext = this.fp3d?.ext;
    if (!ext) return true;
    if (!(kind === 'net' ? ext.netSpec : ext.gaffSpec)) { this.sayBubble(kind === 'net' ? '뜰채가 없다' : '갸프가 없다', true); return false; }
    if (this.landingOut[kind] || this.landingDrawSec[kind] <= 0) return true;
    if (this.landingDraw) return false;
    this.landingDraw = { kind, t: this.landingDrawSec[kind] };
    this.sayBubble(kind === 'net' ? '가방에서 뜰채를 꺼낸다' : '가방에서 갸프를 꺼낸다');
    return false;
  }

  /** 가방에서 다 꺼냈으면 엔진에 [N] · [K]를 넘긴다(이 싸움 동안은 꺼내 둔 셈) */
  private tickLandingDraw(dt: number): void {
    const d = this.landingDraw;
    if (!d || (d.t -= dt) > 0) return;
    this.landingDraw = null;
    this.landingOut[d.kind] = true;
    if (this.fpState !== 'fighting') return;
    const code = d.kind === 'net' ? 'KeyN' : 'KeyK';
    this.fp3d?.api?.key(code, true);
    this.fp3d?.api?.key(code, false);
  }

  /** 엔진 — 뜰채가 상했다(그물 찢어짐 · 자루 마디 부러짐) */
  private onLandingGear(k: 'net_torn' | 'net_pole' | 'patrol' | 'rod_drop'): void {
    if (k === 'patrol') { this.onPatrol('restricted'); return; }
    if (k === 'rod_drop') { this.onRodDropped(false); return; }
    const it = this.landingNetId ? InventoryStore.find(this.landingNetId) : undefined;
    if (it) InventoryStore.setFault(it, k);
    if (k === 'net_pole' && this.fp3d?.ext) this.fp3d.ext.netSpec = null;   // 이 싸움에서는 더 못 쓴다
  }

  // ── 374 G1 잃은 채비 — 손실 직전 가방을 찍어 두고, 나간 만큼을 그림 줄로 ──
  private lossSnap: Map<string, { qty: number; item: InvItem }> | null = null;
  private missedShown = false;
  private snapLoss(): void {
    this.lossSnap = new Map(InventoryStore.items.map((i) => [i.id, { qty: i.qty, item: { ...i } }]));
  }
  private takeLoss(): FpLostItem[] {
    const snap = this.lossSnap; this.lossSnap = null;
    if (!snap) return [];
    const out: FpLostItem[] = [];
    for (const [id, s] of snap) {
      const now = InventoryStore.find(id), d = s.qty - (now?.qty ?? 0);
      if (d > 0 && s.item.subCategory !== '어획물') out.push({ item: s.item, qty: d });
    }
    return out;
  }

  // ── 373 E 몸 — 엔진 체력 = 게임 HP · 다친 몸 = 게임 몸 상태 · 대 놓침 = 초릿대 고장(사용자 결정 2026-12-09) ──

  /** 게임 HP를 엔진 체력(0 ~ 100)으로 넣고 다친 몸을 맞춘다 — 엔진은 이 값으로 미끄럼 · 넘어짐을 굴린다 */
  private syncFp3dBody(api: NonNullable<Fp3dLayer['api']>): number {
    if (this.fp3d?.ext) this.fp3d.ext.gameBody = true;
    const v = GameState.vitals;
    const pct = v.maxHp > 0 ? (v.hp / v.maxHp) * 100 : 100;
    api.P.hp = pct;
    const I = api.P.inj;
    I.scrape = GameState.hasStatus('bleed');
    I.wrist = GameState.hasStatus('sprain_wrist');
    I.ankle = GameState.hasStatus('sprain_ankle');
    I.fracture = GameState.hasStatus('fracture');
    return pct;
  }

  /** 엔진이 깎은 체력(넘어짐) → 게임 HP · 싸우는 동안 피가 나면 더 빨리 · 체력이 낮아지면 혼잣말 */
  private fpLowHpSaid = 0;
  private afterFp3dBody(api: NonNullable<Fp3dLayer['api']>, before: number, dt: number): void {
    const v = GameState.vitals;
    if (v.maxHp <= 0) return;
    let lose = Math.max(0, before - Number(api.P.hp)) / 100 * v.maxHp;
    if (this.fpState === 'fighting' && GameState.hasStatus('bleed')) lose += BLEED_FIGHT_EXTRA_HP_PER_MIN * (dt / 60);
    if (lose > 0) GameState.applyIntake(0, 0, -lose, 0);
    const frac = GameState.vitals.hp / v.maxHp;
    while (this.fpLowHpSaid < FP_LOW_HP_LINES.length && frac < FP_LOW_HP_LINES[this.fpLowHpSaid]!.below) {
      // 다쳤을 때만 말한다(굶주림 · 피로로 깎인 체력은 필드의 몫)
      if (GameState.hasStatus('bleed') || GameState.hasStatus('sprain_wrist') || GameState.hasStatus('sprain_ankle')) this.sayBubble(FP_LOW_HP_LINES[this.fpLowHpSaid]!.ko, true);
      this.fpLowHpSaid++;
    }
  }

  /** 엔진: 넘어져 다쳤다 → 게임 몸 상태. 골절이면 그 자리에서 낚시를 멈춘다 */
  private onFp3dInjury(k: string): void {
    const st = injuryStatusOf(k);
    if (st) GameState.addStatus(st);
    if (st !== 'fracture') return;
    if (this.fpState === 'fighting') return;   // 싸우는 중이면 엔진이 싸움을 끝내고(injury) onFp3dEnd가 같은 말로 나간다
    this.failAndExit(FRACTURE_NO_FISHING_KO, '부목을 대고 병원에 가야 한다');
  }

  /** 미끄러지며 대를 놓쳤다 — 30%면 바위에 부딪혀 초릿대가 부서진다 */
  private onRodDropped(fighting: boolean): boolean {
    const rod = InventoryStore.handRod;
    const tip = !!rod && rodDropBreaksTip(Math.random());
    if (rod && tip) InventoryStore.setFault(rod, 'rod_tip');
    if (!fighting) {
      if (tip) this.failAndExit('초릿대가 부서졌다', '미끄러지며 놓친 대가 바위에 부딪혔다');
      else this.sayBubble('대를 다시 주워 들었다');
    }
    return tip;
  }

  /** 373 D 단속 — 출입통제 구역(테트라포드 위 · 어촌·어항법 과태료 100만 원 이하) · 금지체장 갸프(80만 원). 한 번 나온 동안 한 번만 매긴다 */
  private patrolFined = false;
  private onPatrol(kind: 'restricted' | 'sizeSeason'): void {
    if (this.patrolFined) { this.sayBubble('해경이 다시 내려가지 말라고 한다', true); return; }
    this.patrolFined = true;
    const coins = GameState.player.inventory.coins;
    const fine = enforcementFineWon(coins, kind);
    const paid = GameState.addCoins(-fine, false, 'fine') ? fine : (GameState.addCoins(-coins, false, 'fine'), coins);
    const repLine = GameState.applyEnforcementRep();
    GameState.markDirty();
    this.cameras.main.flash(220, 200, 40, 40);
    this.sayBubble(kind === 'restricted' ? `출입통제 구역이라 과태료 ${paid.toLocaleString()}원을 냈다` : `금지체장 단속에 걸려 벌금 ${paid.toLocaleString()}원을 냈다`, true);
    this.registry.set('fp_exit_msg', kind === 'restricted' ? `테트라포드 출입통제 단속에 걸려 과태료 ${paid.toLocaleString()}원을 냈다` : `금지체장 고기를 갸프로 찍어 벌금 ${paid.toLocaleString()}원을 냈다`);
    void repLine;
  }

  /** 싸움 중 — 엔진이 싸움 · 랜딩을 굴린다. 게임은 거리 · 베일을 받아 적고, 줄 피로(마모)를 쌓는다 */
  private updateFighting3D(dt: number): void {
    const api = this.fp3d?.api;
    if (!api || !this.hookedFish) return;
    this.fightElapsedSec += dt;
    this.distM = Math.max(0.3, api.F.dist);
    if (this.bailOpen !== api.F.bail) this.bailOpen = api.F.bail;
    this.applyFightWear(api.screen().tension, dt);   // 273차 — 한계 근처에서 버틴 시간만큼 줄이 지친다
    const st = api.F.st as FightStatus | null;
    if (!st) return;
    const f = this.hookedFish;
    // 324 → 373 B 바늘이 펴진다 — 바늘에 걸리는 힘이 버티는 힘을 넘은 채 0.6초
    if (st.demandKg > this.hookKg) {
      this.hookStrainT += dt;
      if (this.hookStrainT > 0.6 && !isGod()) { this.hookStrainT = -99; api.end('hook_bent'); }
    } else if (this.hookStrainT > 0) this.hookStrainT = Math.max(0, this.hookStrainT - dt);
    // 324 → 373 B 되살아남 — 제압된 큰 고기가 가까이 와서 한 번 더 차고 나간다(낌새 → 잠시 뒤)
    const last = api.F.last as { phase?: string } | null;
    const subdued = st.subdue >= 100 || last?.phase === 'SPENT';
    if (subdued && !this.secondWind && !this.secondWindRolled && this.distM > TUNING.fightDist.landRangeM) {
      this.secondWindRolled = true;
      this.secondWind = rollSecondWind(f.speciesId, f.weightG / 1000 * this.schoolMult, this.secondWindUsed, this.distM, TUNING.fightDist.landRangeM);
    }
    if (this.secondWind && this.secondWindWarnT <= 0 && this.distM <= this.secondWind.atM) {
      this.secondWindWarnT = Math.max(0.05, TUNING.fightPhys.secondWind.warnSec);
      api.jolt(0.3);
    }
    if (this.secondWindWarnT > 0) {
      this.secondWindWarnT -= dt;
      if (this.secondWindWarnT <= 0 && this.secondWind) {
        api.revive(this.secondWind);
        this.secondWindUsed++; this.secondWind = null; this.secondWindRolled = false;
      }
    }
    // 371(6) → 373 B 드랙이 미끄러지는 동안 감으면 원줄이 꼬이며 닳는다(소리 · 스풀 줄 고리)
    //   382 — 스풀이 헛도는 몫(감는 빠르기 − 실제로 감긴 빠르기)이 있을 때. 드랙이 약하면 빨리 감을수록 더 헛돈다
    if ((api.screen().reelSlip ?? 0) > 0.05 && this.reeling && !this.bailOpen) {
      this.lineTwistSec += dt;
      this.bumpLineWear('main', TUNING.reelFight.twistWearPerSec * dt);
    } else this.lineTwistSec = Math.max(0, this.lineTwistSec - dt * 0.5);
  }

  /** 373 B — 싸움 중 감기 빠르기: 릴 제원(기어비 · 번수) · 고기 무게(무리 걸림 포함) · 제압되면 빨라진다 */
  private fightReelMps(): number {
    const D = TUNING.fightDist;
    const kg = (this.hookedFish?.weightG ?? 300) / 1000 * this.schoolMult;
    const v = reelRetrieveMps(D.reelBaseMps, D.reelMinMps, kg, D.reelWeightK, InventoryStore.reelSpec);
    const st = this.fp3d?.api?.F.st as FightStatus | null | undefined;
    return v * ((st?.subdue ?? 0) >= 100 ? D.subduedReelMult : 1);
  }

  /** 324 → 373 B 이 릴에 이 원줄이 감긴 길이(스풀이 바닥나는 거리) — 지금 거리 + 10m보다 짧지 않게 */
  private spoolCapacityM(minM: number): number {
    const main = InventoryStore.rigMainLineItem;
    const no = main ? lineHoOf(main) : null;
    const reelSp = InventoryStore.reelSpec;
    const byReel = reelSp && no ? reelLineCapacityM(reelSp, no) : TUNING.spool.maxLineM;
    const byLine = main?.lineLengthM !== undefined ? Math.max(0, main.lineLengthM - (main.lineUsedM ?? 0)) : Infinity;
    return Math.max(minM + 10, Math.min(byReel, byLine));
  }

  // ── 398 배와 낚시 줄 — 필드의 배가 1인칭 동안에도 다니고, 바라보는 쪽을 지나가면 3D 무대에 보인다 ──
  private trafficBuf: FpTrafficBoat[] = [];

  /** 한 프레임 — 필드에 내 줄 끝을 알리고(닿으면 필드가 `boatContact`를 부른다) · 필드의 배를 무대 칸 좌표로 엔진에 넘긴다 */
  private stepBoatTraffic(deltaMs: number): void {
    const layer = this.fp3d, api = layer?.api, stage = this.cfg.stage;
    if (!layer || !api || !stage) return;
    const field = this.scene.get('RegionFieldScene') as unknown as { fpTraffic?: (dtMs: number, end: { x: number; y: number } | null) => readonly FpTrafficBoat[] } | null;
    if (!field?.fpTraffic) return;
    // 줄 끝은 흘리는 동안 · 싸우는 동안만(메뉴 · 가이드를 연 동안 · 구멍치기는 배가 닿지 않는다)
    const live = (this.fpState === 'drift' || this.fpState === 'fighting') && !this.guideHub && !this.fpPause && !this.cfg.hole;
    const e = live ? api.lineEnd() : null;
    const boats = field.fpTraffic(deltaMs, e ? { x: e[0] + stage.x0, y: e[1] + stage.y0 } : null);
    const out = this.trafficBuf;
    out.length = Math.min(6, boats.length);
    for (let i = 0; i < out.length; i++) {
      const b = boats[i]!, o = (out[i] ??= { tx: 0, ty: 0, heading: 0, lenM: 0, beamM: 0, hull: 0 });
      o.tx = b.tx - stage.x0; o.ty = b.ty - stage.y0; o.heading = b.heading; o.lenM = b.lenM; o.beamM = b.beamM; o.hull = b.hull;
    }
    layer.ext.traffic = out;
  }

  /**
   * 398 — 지나가는 배가 내 줄 끝에 닿았다(필드가 부른다 — 사용자 「찌에 닿으면 그냥 회수」).
   * 흘리는 중이면 잃는 것 없이 걷고 필드로 · 싸우는 중이면 고기만 놓친다(채비는 그대로 — 엔진 `end('boat')` → `onFp3dEnd`).
   */
  boatContact(): void {
    if (this.windowed) { this.registry.set('fp_exit_msg', BOAT_PASS_KO); this.windowRetrieve(); return; }
    if (this.fpState === 'fighting') { this.fp3d?.api?.end('boat'); return; }
    if (this.fpState !== 'drift') return;
    this.fpState = 'result';   // 입질 · 입력 막기
    this.biteSeq.reset();
    this.pendingFish = null;
    this.reeling = false;
    this.floatSinkM = 0;
    this.snagStuck = null;   // 바닥에 걸려 있던 채비도 배가 끌어 풀었다(떠날 때 끊지 않는다)
    const faults = this.rollGearWear();   // 한 사이클(던지고 걷기)의 마모 · 고장 — 평소 회수와 같다
    LedgerStore.gear(`${BOAT_PASS_KO}${faults.length ? ` · ${faults.join(', ')}` : ''}`);
    this.stateText.setText(BOAT_PASS_KO);
    if (this.fp3d?.api) { showFpMissed(this, '배가 지나간다', []); this.missedShown = true; this.fp3dSay?.setVisible(false); }
    this.registry.set('fp_exit_msg', BOAT_PASS_KO);
    this.time.delayedCall(1400, () => this.exitToField());
  }

  /** 엔진이 싸움을 끝냈다 — 결과는 게임 규칙(쿨러 · 손실 · 기록 · 칭호) */
  private onFp3dEnd(info: Fp3dEndInfo): void {
    if (this.fpState !== 'fighting' || !this.hookedFish) return;
    if (info.ev !== 'landed') this.snapLoss();   // 374 G1 — 잃은 채비를 그림으로
    this.fightElapsedSec = info.t;
    const ev = info.ev;
    if (ev === 'landed') { this.landedGaffMark = info.gaffMark ?? null; this.landedPers = info.pers ?? null; this.landedHpos = info.hpos ?? null; this.onLanded(); return; }
    if (ev === 'line_break' || ev === 'rub_break' || ev === 'wedge_break' || ev === 'lift_break') {
      // 373 B — 끊어진 곳 아래 전부(사용자 결정): 원줄 · 원줄 매듭 = 원줄 부속부터 아래 전부 · 도래 매듭 · 목줄 = 도래 아래 · 바늘 매듭 = 바늘 · 미끼
      const cause: RigLossCause = info.weak === 'main' || info.weak === 'conn' ? 'line_break_main'
        : info.weak === 'hook' ? 'hook_bait_lost' : 'line_break_leader';
      const lost = InventoryStore.applyRigLoss(InventoryStore.planRigLoss(cause));
      TitleStore.bump('lineBreak');
      if (!this.fp3dSound) playLineSnap();
      LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');
      const why = ev === 'rub_break' ? '줄이 바위에 쓸려' : ev === 'wedge_break' ? '바위 틈에 처박혀' : ev === 'lift_break' ? '들어 올리다' : '';
      this.failAndExit(`줄이 터졌다${info.weakKo ? ` — ${info.weakKo}` : ''}`, `${why ? why + ' ' : ''}끊어졌다${lostLine(lost)}`);
      return;
    }
    if (ev === 'spool_out') {
      const lost = this.applyLineLoss('above_float');
      TitleStore.bump('lineBreak');
      LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');
      this.failAndExit('스풀이 바닥났다', `감아 둔 줄 ${Math.round(this.fightSpoolCapM)}m를 다 끌고 나갔다${lostLine(lost)}`);
      return;
    }
    if (ev === 'hook_bent') {
      LedgerStore.lost('hookOff');
      const lost = InventoryStore.loseRigParts(['hook', 'bait'] as RigStepKey[]);
      this.failAndExit('바늘이 펴졌다', `줄과 드랙이 바늘보다 셌다${lostLine(lost)}`);
      return;
    }
    if (ev === 'rod_snap') {
      const rod = InventoryStore.handRod;
      if (rod) InventoryStore.setFault(rod, 'rod_section');
      LedgerStore.lost('escaped');
      const lost = InventoryStore.loseRigParts(['bait'] as RigStepKey[]);
      this.failAndExit('초릿대가 부러졌다', `대가 견디는 힘보다 세게 버텼다${lostLine(lost)}`);
      return;
    }
    if (ev === 'hook_off' || ev === 'lift_off' || ev === 'spit') {
      LedgerStore.lost('hookOff');
      if (this.hookedFish.lineCutter) {
        const lost = this.applyLineLoss('cutter');
        this.failAndExit('목줄이 잘렸다', `이빨에 목줄째 잘렸다${lostLine(lost)}`);
      } else {
        const lost = InventoryStore.loseRigParts(['bait'] as RigStepKey[]);
        this.failAndExit(ev === 'spit' ? '미끼만 먹고 뱉었다' : ev === 'lift_off' ? '들어 올리다 바늘이 빠졌다' : '바늘이 빠졌다',
          lost.length ? `손실: ${lost.join(', ')}` : '루어는 무사하다');
      }
      return;
    }
    if (ev === 'injury') { this.failAndExit(FRACTURE_NO_FISHING_KO, '부목을 대고 병원에 가야 한다'); return; }
    if (ev === 'boat') {
      // 398 지나가는 배가 줄을 걸었다 — 고기는 놓치고 채비는 그대로
      LedgerStore.lost('escaped');
      this.failAndExit('배가 줄을 걸고 지나갔다', '고기는 놓쳤다');
      return;
    }
    if (ev === 'rod_drop') {
      // 373 E 대가 손에서 빠지며 줄이 터지고 고기는 달아났다 · 30%면 초릿대도 부서진다
      const tip = this.onRodDropped(true);
      LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');
      const lost = InventoryStore.applyRigLoss(InventoryStore.planRigLoss('line_break_leader'));
      this.failAndExit('미끄러지며 대를 놓쳤다', `${tip ? '초릿대가 바위에 부딪혀 부서졌다' : '줄이 터지고 고기는 달아났다'}${lostLine(lost)}`);
      return;
    }
    if (!this.fp3dSound) playHookMiss();
    LedgerStore.lost('escaped');
    const lost = InventoryStore.loseRigParts(['bait'] as RigStepKey[]);
    this.failAndExit('놓쳤다', lost.length ? `손실: ${lost.join(', ')}` : '루어는 무사하다');
  }

  private exitToField(): void {
    // 188차 — 걸린 채 나가면(ESC · 그만하기) 박힌 줄을 두고 떠나는 것 = 끊는 것(AG ②d).
    //   결과 화면이 뜬 뒤 평소처럼 복귀한다(failAndExit가 다시 이 함수를 부른다).
    if (this.snagStuck && this.fpState === 'drift') { this.cutSnagAndLeave(); return; }
    // 373 D 너울 · 물보라에 젖은 채 나가면 필드에서도 한동안 젖어 있다(추운 날이면 오한 — 비 맞은 것과 같은 길)
    const wet = Number(this.fp3d?.api?.P.wet ?? 0);
    if (wet > 0) GameState.soak(wet, soakDurationMs(wet));
    this.catchShow?.destroy(); this.catchShow = undefined;
    this.closeFpPause();
    fadeOutThen(this, () => {
      this.scene.stop();
      this.scene.resume('RegionFieldScene');
    }, 240, [2, 12, 24]);
  }
}
