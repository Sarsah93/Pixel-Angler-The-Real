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
import { isNightNow as isNightNowKst } from '@tra/core';
import { presenceBiteRate } from '@tra/core';
import {
  createUnderwaterRig, stepUnderwater, isHoldState, computeSinkRate, SinkBodyType,
  UnderwaterRigState, RigPhysicsParams, TideVector,
  LineTensionPhysics, BiteProbabilityEngine,
  ChumParcel, createChumParcel, stepChum, maxChumSync, predictChumPath,
  isChumExpired, chumAlpha01, chumEllipseRadii,
  spawnFish, SpawnedFish, FightingPhase, FightStatus,
  calculateTideInfo, getBaitAffinity, candidateCount, BaitKey, SpawnContext, earthwormSeaFade,
  speciesBiteReadiness, rollSchoolHookup, schoolKitMult, SCHOOL_FIGHT_MULT, type SchoolCount,
  FLASHER_ONLY_BITE_MULT, FLASHER_TARGET_SPECIES,
  getAreaSnagRiskMult,
  BiteSequenceEngine, TidalCurrentEngine, TidalInfluence,
  SeabedProfile, kstHour, kstParts,
  LureSpec, LureSinkProfile, getLureSinkProfile, jigHeadWeightById, lureBodyType,
  computeFeedingActivity, feedingRegionProfileOf, FeedingActivityResult,
  tideFlowStateAt, tideFlowSizeBias, type TideFlowState,
  tideRegionK, tideRegionFlowK, tideFlow01, tideWaterLevel01, regionalSizeBias,
  chumBankDeposit, chumBankRelease, chumBandSigmaMult, surfSinkerTide, lureKindTideMult, holeWaterLevelMult,
  getMovementProfile, pickRunHeading,
  FishFatigueModel, FatigueTick, FATIGUE_PHASE_LABEL,
  fightBurstMult, fightBodyFormOf, fishRarity, RARITY_STYLE, lineHoOf, reelLineCapacityM, encumbranceOf, haulFeeWon, fightEscapeScale, fightSubdueBonusCap, rollSecondWind, type SecondWindPlan,
  fishImageSizeScale,
  TUNING,
  computeCastWeather, rodFitsHole,
  type CastWeatherEffect,
  initSpool, stepSpool, driftPullKg, type SpoolState,
  SNAG_PULL_UP, SNAG_BREAK_OFF, rollSnagOutcome, type SnagOutcome,
  GEAR_FAULTS, GEAR_REF_PRICE, ROD_OVERLOAD_SNAP, FLOAT_BUOYANCY_AFTER_CASTS,
  gearFaultChance, rodMaxCasts, wearFactor, gearBiteMult, gearCastLineWearMult, type GearFaultId,
  type HoleSpotInfo, type StorySpotKind,
  rollLandingDrop, FOOTING_LABEL, type FootingKind, type LandingDropResult,
  FISH_DATABASE,
} from '@tra/core';
import {
  reelGearK, reelRetrieveMps, reelCmPerTurn, hooksetDragMult,
} from '@tra/core';
import {
  playSplash, playBiteTick, playHookSet, playHookMiss, playReelTick, playDragZing, playLineSnap,
  playCatchFanfare, playRelease, playBailClick, playDragClick,
} from '../audio/Sfx.js';
import { reelDragKgNow, stepReelDrag, reelDragView, lineCapNowKg } from '../store/ReelDrag.js';
import { setAmbience } from '../audio/Ambience.js';
import { playMusic } from '../audio/Music.js';
import { weatherSoundLevels } from '../audio/WeatherSound.js';
import {
  snagDragChance, snagHazardPerM, sinkerHoldsBottom, snagProximity,
  type SnagRigKind, type SinkerHoldResult, type ParkedRigSnapshot, type ParkedRodPhase, type ParkedRodEvent,
} from '@tra/core';
// 273차 — 원줄 · 목줄 내구도: 던지기 · 바닥 끌림 · 파이팅 피로 · 랜딩 충격 · 밑걸림 당김이 묶인 줄에 쌓인다
import {
  castWear, fightFatigueWear, lineTensionRatioOf, landingShockWear, snagPullWear, bottomDragWear, lineWearStage, LINE_WEAR_STAGE_ORDER, LINE_ROLE_KO,
  type LineRole, type LineWearStage,
} from '@tra/core';
import { drawRigIcon, RigIconKind } from '../ui/RigIconRenderer.js';
import { GameState } from '../store/GameState.js';
import { KarmaStore } from '../store/KarmaStore.js';   // 356 C — 보이지 않는 운
import { TitleStore } from '../store/TitleStore.js';
import { StoryStore } from '../store/StoryStore.js';
import { pumpTitleBanners } from '../ui/TitleBanner.js';
import { pumpTideFlow, tideSenseLabel, queueTideLoreNote } from '../ui/TideFlowNotifier.js';
import { pumpMillReady } from '../ui/MillNotifier.js';
import { TideLoreStore } from '../store/TideLoreStore.js';
import { baitKeyOf } from '../store/RigParts.js';
import { InventoryStore, RigStepKey, CARD_RIG_INFO, netReachFromName } from '../store/InventoryStore.js';
import { isGod } from '../dev/DevMode.js';
import { CoolerStore, COOLER_CAPACITY } from '../store/CoolerStore.js';
import { LedgerStore } from '../store/LedgerStore.js';
import { ExternalDataStore } from '../store/ExternalDataStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { applyScreenFixed } from '../ui/DraggablePanel.js';
import { cv, cvCss, drawHatch, shapeCuesOn } from '../ui/ColorAssist.js';
import { CoolerPanel } from '../ui/CoolerPanel.js';
import { CoolerSwapPanel } from '../ui/CoolerSwapPanel.js';
import { ConfirmDialog } from '../ui/Dialogs.js';
import { MailboxStore } from '../store/MailboxStore.js';   // 324차 — 큰 고기 용달(집 앞 우편함)
import { tagUiRect } from '../ui/ScreenReserve.js';
import { InventoryPanel } from '../ui/InventoryPanel.js';
import { ItemDetailPanel } from '../ui/ItemDetailPanel.js';
import { GuidePanel } from '../ui/GuidePanel.js';
import { GuideTour, maybeStartTour } from '../ui/GuideTour.js';
import { GuideCatKey } from '../data/GuideContent.js';
import { resolveFishTexture } from '../data/FishTextures.js';
import { fadeOutThen } from './SceneFade.js';
import { t } from '../i18n/I18n.js';
import { playSfx } from '../audio/SfxBank.js';
import { worldLabelStyle, WORLD_LABEL_WARN } from '../ui/WorldLabel.js';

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
}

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
const WATERLINE = 268;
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

// ── 수평뷰(plan)/수심 패널 지오메트리 — 렌더와 밑밥 마스크(rev2)가 공유하는 단일 소스 ──
const PLAN_X = 16, PLAN_Y = 408, PLAN_W = 232, PLAN_H = 212;
/** 209차 — 거치대 칩(평면 판 위 한 줄 · 최대 3개가 판 폭에 맞는다) */
const PARK_CHIP_W = 72, PARK_CHIP_H = 26, PARK_CHIP_GAP = 8;
const PARK_CHIP_COLOR: Record<ParkedRodPhase, number> = {
  waiting: 0x5a7a96, bite: 0xffd257, hooked: 0xff6a4a, snagged: 0xd0903a, tangled: 0xb07ad8,
};
const DP_W = 338, DP_H = 288;
const DP_X = GAME_WIDTH - DP_W - 14, DP_Y = 44;
const DP_BOX_X = DP_X + 14, DP_BOX_W = 196;
const DP_GAUGE_TOP = DP_Y + 66, DP_GAUGE_H = DP_H - 92;

/**
 * 랜딩/회수 완료(result) 후 남은 수면 거리를 발앞으로 당겨 붙이는 속도(m/s).
 * 랜딩 판정이 발앞 3m에서 나기 때문에, 그대로 두면 거리축 마커가 캐릭터 아이콘에
 * 닿지 않은 채 멈춘다 (119차 ④-2).
 */
const LANDED_PULL_MPS = 6;

/**
 * 수심 정보 거리축 물고기 아이콘 색 — 희귀도 6단계 중 **괴물급(≥2.4×)만 대물(빨강)로 낮춰** 표시.
 * 검붉은색을 미리 보여주지 않아, 랜딩 후 어획 팝업에서 더 강한 개체임을 확인하는
 * 서프라이즈를 남긴다 (119차 ⑤-2, 사용자 지정).
 */
function depthFishTint(speciesId: string, lengthCm: number): number {
  const r = fishRarity(speciesId, lengthCm);
  return r.tier === 'monster' ? RARITY_STYLE.trophy.tint : r.tint;
}
/**
 * 회수 수렴 앵커/최대 배율/투척점 수 등 튜닝 스칼라는 TUNING(core 단일 소스)에서
 * 매 프레임 읽는다 — dev 튜닝 패널(F8)의 슬라이더 변경이 리빌드 없이 반영된다.
 * 거리→크기·투명도 규칙 (FP_CAST_RETRIEVE_SPEC):
 *  approach = 1 − distM/castDist, vp = easeOutCubic(approach) (0 착수 ~ 1 = 70% 지점)
 *  anchorY  = GAME_HEIGHT × TUNING.retrieve.anchorYRatio (기본 0.70)
 *  scale    = castScaleMin × (1 + vp·(growFactor − 1))    (착수 최소 → 최대 ×2)
 *  수중 채비 α = vp (착수 시 숨김 → 접근할수록 불투명), 원줄 α = 채비α × 0.5
 */
/** 밑밥 투척점 간격 (m) — 개수는 TUNING.chumThrow.pointCount */
const CHUM_THROW_SPACING_M = 1.5;

// ── 연속 보간 헬퍼 (FP_FLOAT_RIG_DEPTH_SPEC §7 — 분기점 급전환 금지) ──────
/** 역보간 (0~1 클램프) */
function invLerp01(a: number, b: number, x: number): number {
  return a === b ? 0 : Phaser.Math.Clamp((x - a) / (b - a), 0, 1);
}
/**
 * 앵커 포인트 조각 보간 — 모든 α는 진행도 변수에 대한 연속 lerp로 계산한다.
 * 예) [[0.9,0.10],[0.95,0.30]] 이면 0.93 → 0.22 자동 보간 (step 금지).
 */
function piecewiseLerp(x: number, pts: [number, number][]): number {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (x <= x1) return Phaser.Math.Linear(y0, y1, invLerp01(x0, x1, x));
  }
  return pts[pts.length - 1][1];
}

// 어종 → 실사 픽셀 생선 이미지 텍스처 해소 (공용 모듈 — 인벤토리 폴백과 동일 소스)

export class FirstPersonFishingScene extends Phaser.Scene {
  private cfg!: FirstPersonFishingInit;
  private fpState: FpState = 'drift';

  // 물리 모듈
  private rig!: UnderwaterRigState;
  private rigParams!: RigPhysicsParams;
  private lineTension!: LineTensionPhysics;
  private biteEngine!: BiteProbabilityEngine;

  // ── 밑밥 3D 파슬 (좌우 X · 원근거리 D · 수심 Z — core stepChum 구동) ──
  private chumParcels: ChumParcel[] = [];
  /** 현재 선택된 투척점 인덱스 (커서 X 최근접 스냅) */
  private chumThrowIdx = Math.floor(TUNING.chumThrow.pointCount / 2);
  /** 선택 투척점의 궤적 최대 동조율 예측 (미표시 시 -1) */
  private chumPredPeak = -1;
  /** 투척점 행/예측 고스트/파슬 구름 전용 레이어 */
  private chumG!: Phaser.GameObjects.Graphics;
  // ── 밑밥 rev2 3뷰 레이어 (각 창 사각형 지오메트리 마스크로 클립 — 창 밖 오버플로 금지) ──
  /** 정면뷰 표면 확산(스며듦) 레이어 — 수면 밴드 마스크 */
  private chumFrontG!: Phaser.GameObjects.Graphics;
  /** 수평뷰 파슬 레이어 — plan 박스 마스크 */
  private chumPlanG!: Phaser.GameObjects.Graphics;
  /** 수직뷰 파슬+지형 코팅 레이어 — 수심 게이지 박스 마스크 */
  private chumDepthG!: Phaser.GameObjects.Graphics;
  private fight: FightingPhase | null = null;
  /** 210차 — 릴 드랙이 미끄러지는 중(넘친 장력만큼 줄이 나간다) — 하네스 · 연출 */
  private dragSlipping = false;
  /** 324차 — 이 릴에 이 원줄이 감긴 길이(m) · 스풀 끝에서 끌려 나간 시간 · 바늘이 버티는 힘(kg) · 바늘에 무리가 간 시간 */
  private fightSpoolCapM = 150;
  private spoolOutT = 0;
  private hookKg = Infinity;
  private hookStrainT = 0;
  /**
   * 324차 — 되살아남(사용자 「큰 개체들은 제압 뒤 … 갑자기 다시 힘을 쓰면서 살아나서 쳐박기, 횡이동 등 액션을 할 수도 있어. (실제로도 그럼)」).
   * 끌어오기를 시작할 때 굴린 계획(없으면 null) · 이 싸움에서 되살아난 횟수 · 예고 남은 시간(초).
   */
  private secondWind: SecondWindPlan | null = null;
  private secondWindUsed = 0;
  private secondWindWarnT = 0;
  /** 211차 — 릴 딸깍 누적(감은 m) · 드랙 지지직 간격 */
  private reelSoundAccM = 0;
  private dragZingT = 0;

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
  private pxPerMZ = 30;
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
  /** 현재 초릿대 굽힘 각도 (도) — 입질/파이팅 렌더 공용 */
  private rodBendDeg = 0;
  /** 부호 포함 벤딩 각(도, 스무딩) — 부호 = 하중 side (renderRod rev2, 전환 시 0 경유) */
  private rodBendSmDeg = 0;
  /** 전방 말림 0~1 (스무딩) — 축 정렬+손잡이쪽 축하중 시 초릿대 z 말림(투영 축소) */
  private rodFoldSm = 0;
  /** 파이트 중 물고기 스크린 좌표 (renderRigVisuals가 기록 — 로드 벤딩 하중 앵커) */
  private fightFishScreen: { x: number; y: number } | null = null;
  /** 낚싯대 화면 위치 (설정 연동 — 화면 중앙 기준 좌/우) */
  private rodSide: 'left' | 'right' = 'right';
  /** 릴 핸들 위치 (설정 연동 — 로드 기준 좌/우) */
  private reelHandleSide: 'left' | 'right' = 'left';
  /** 찌 잠김 깊이 (m) — 입질 단계별 0.05/0.10/0.25 */
  private floatSinkM = 0;
  /** 렌더용 찌 잠김(부드러운 보간) — 입질 dip/복귀를 급전환 없이 표현 (챔질 놓침 후 원래대로 떠오름) */
  private floatSinkVisM = 0;
  /** 원투(찌 없이 도래 직결) 모드 — 찌 없이 초릿대 끝으로 입질 판단 */
  private surfMode = false;

  // ── 파이트 2D 시뮬 (상단 앵커 수중 단면 좌표 — 렌더는 정면/수평/수직뷰가 담당) ──
  /** 무대 로컬 좌표 (원 중심 원점, +y 아래=수심) */
  private f2dPos = { x: 0, y: 90 };
  private f2dHeading = Math.PI / 2;
  private f2dRunTimer = 0;
  private f2dPrevPattern: string = 'none';
  private f2dProfile = getMovementProfile('default');
  /** ←/→ 로드 스티어 키 */
  private steerLeftKey?: Phaser.Input.Keyboard.Key;
  private steerRightKey?: Phaser.Input.Keyboard.Key;
  /** 파이트 물고기 깊이 정규화(0=수면~1=깊음) — 찌 투명도/실루엣 알파 연동 */
  private fightDepthNorm = 0;
  /**
   * 완전 제압(subdue 100 또는 피로 SPENT) 후 끌어오기 모드 — 저항이 멈추고 릴링만 남는다.
   * 132차: 거리 물리는 파이트와 동일(같은 회수 속도 식)하고, 도주분만 사라진다.
   */
  private dragInMode = false;
  // ── 132차 파이트 거리 물리 (수평뷰·수심뷰·진행도 게이지의 단일 소스) ──
  /** 챔질 순간의 수면 거리 (m) — 랜딩 진행도 = 1 − distM/hookDistM */
  private hookDistM = 0;
  /** 물고기 횡 오프셋 (m, + = 우) — 수평뷰 좌우/정면뷰 무대 x의 정본 */
  private fleeLatM = 0;
  /**
   * 수평면 도주각 (rad, 0 = **플레이어 반대쪽 정면**). 저항은 언제나 유저 반대쪽이므로
   * 이 각은 ±90° 안에서만 움직인다 — 수평뷰의 "왼쪽 / 가운데 위 / 오른쪽"(사용자 요구 2).
   */
  private fleePlanAng = 0;
  /** 도주각 재추첨 타이머 (초) */
  private fleeRepickT = 0;
  /** 직전 틱 제압도 (0~100) — 렌더/판정 공유 */
  private fightSubdue = 0;
  /** 파이트 경과 (게임 시간 초) — 챔질~랜딩. 결과 안내 표기 + 하네스 타이밍 측정 */
  private fightElapsedSec = 0;
  /** 파이트 패턴 대응 판정 배지 (116차) */
  private responseText!: Phaser.GameObjects.Text;
  /** 136차 — 줄 주기 슬랙 경고 (바늘 빠짐까지 남은 시간) */
  private slackWarnText!: Phaser.GameObjects.Text;
  /** 끌어오기 방향 안내 화살표 (116차) */
  private dragPromptText!: Phaser.GameObjects.Text;
  /** 좌측 수평뷰(plan) 전용 그래픽스 */
  private planG!: Phaser.GameObjects.Graphics;
  /** 파이트 피로 모델 (RUN/LULL/SURGE/SPENT — thrust 게이트) */
  private fatigue: FishFatigueModel | null = null;
  private lastFatigue: FatigueTick | null = null;
  /** 정면 뷰 채비/물고기 표시 heading — 머리가 먼저 돌고 몸이 따라오는 선행 lerp */
  private visHeading = 0;
  /** 수평뷰(plan) 이동 방향 추적용 이전 프레임 (baitX, distM) */
  private planPrev = { x: 0, d: 0 };
  private planHeading = -Math.PI / 2;
  /** 루어 모드 (rigMode === 'lure') — 찌 없이 루어 자체 침강/리트리브 */
  private lureMode = false;
  /** 장착 루어 스펙 (루어 모드일 때) */
  private lureSpec?: LureSpec;
  /** 루어 침강 프로파일 (sinkType/sinkRate/dive) */
  private lureSink?: LureSinkProfile;
  /** 침강 물리 — 현재 라인각(도) + 못뚫음(표층 쓸림) 상태 (루어/봉돌, HUD/수직뷰 표기) */
  private rigLineAngleDeg = 60;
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
  /** 371(6) 드랙이 미끄러지는 동안 감은 시간(초) — 줄이 꼬인다(줄 마모) */
  private lineTwistSec = 0;
  private twistWarnAt = 0;
  /** 371(6) 드랙 노브 표시(휠을 돌린 뒤 잠깐) */
  private dragHudUntil = 0;
  /** 371(6) 드랙 · 베일 가리킴을 이번 판에 물었나(본 적 있으면 `maybeStartTour`가 건너뛴다) */
  private dragTourAsked = false;
  private dragFightTourAsked = false;
  private fightTourAt = 0;
  /** 371(6) 휠을 돌린 횟수(가리킴 「직접 해 보기」 판정) */
  private wheelTurns = 0;
  /** 371(6) 릴 앞 드랙 노브 화면 자리(노브 게이지가 이 옆에 뜬다 — 화면 끝 상수가 아니라 릴에 붙는다) */
  private reelKnobPos: { x: number; y: number } | null = null;
  /** 371(6) 이 고기 · 이 드랙의 안전 구간 아래 끝(게이지 · 줄 색) */
  private lastSafeMinPct = 30;
  private dragHudG?: Phaser.GameObjects.Graphics;
  /** 직전 프레임 스풀 결과 (HUD·파이팅 공용) */
  private spoolSlackM = 0;
  private spoolTaut = false;
  private spoolPayoutMps = 0;
  private spoolWarnedAt = 0;
  /** 베일 변형 고장 — 닫아도 줄이 샌다 (내구도 시스템 연동) */
  private bailBent = false;
  /** 과방출(백래시) 누적 시간 — 원줄 꼬임 고장 판정의 입력 */
  private spoolOverrunT = 0;
  /** 밑걸림 대처 선택창이 떠 있는 동안 낚시 진행 정지 */
  private snagChoice = false;
  /** 장비 마모·고장 판정은 출조 1사이클에 한 번만 */
  private wearRolled = false;

  // ── 실시간 날씨 파티클 (하늘 배경 연동 — 2026-07-20) ──
  private fpRainDrops: { obj: Phaser.GameObjects.Rectangle; speed: number }[] = [];
  private fpSnowFlakes: { obj: Phaser.GameObjects.Arc; speed: number; sway: number }[] = [];
  private fpFogBlobs: { obj: Phaser.GameObjects.Ellipse; speed: number }[] = [];
  /**
   * 259차 — 수면 빗방울(사용자 「비올 때, 실제처럼 바다에 빗물이 튀는 등 영향을 받는 표현」). 비 · 소나기 · 진눈깨비일 때만 만든다.
   * `mult` = 날씨 · 강수량 배율, `dim` = 시간대 밝기. 하나 = 떨어진 자리 · 원근(0 먼바다 ~ 1 발밑) · 나이 · 튀는 물방울.
   */
  private rainSplash: {
    g: Phaser.GameObjects.Graphics; mult: number; dim: number; acc: number;
    list: { x: number; y: number; d: number; p: number; age: number; life: number; r: number; drops: { vx: number; vy: number }[] }[];
  } | null = null;
  private lastTidal: TidalInfluence | null = null;
  private distText!: Phaser.GameObjects.Text;
  private foamParticles: Phaser.GameObjects.Arc[] = [];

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
  /** 텐션 위험 비네트 그래픽 */
  private vignetteG!: Phaser.GameObjects.Graphics;

  // 입력
  private hKey!: Phaser.Input.Keyboard.Key;
  private upKey!: Phaser.Input.Keyboard.Key;
  private reeling = false;

  // 렌더 오브젝트
  private waveG!: Phaser.GameObjects.Graphics;
  private dynamicG!: Phaser.GameObjects.Graphics;   // 라인/미끼/찌 연결 등 매 프레임
  private rodG!: Phaser.GameObjects.Graphics;
  /** 우측 수심 모식도 전용 레이어 — 낚싯대(depth 60)보다 위에 그려 겹침 방지 */
  private panelG!: Phaser.GameObjects.Graphics;
  /**
   * 회수 세트 컨테이너 — 로드팁 아래 물리 채비를 한 덩어리로 (모드별 구성):
   *  찌 채비 = 찌+목줄+봉돌+미끼(+제압 물고기) / 루어 = 루어(+물고기, 찌 없음).
   * scale/pos/alpha는 이 컨테이너에만 적용 — 원줄(초릿대→세트 top)은 컨테이너
   * 밖(renderRod)에서 매 프레임 재드로우 (scale로 굵기·길이가 왜곡되지 않게 분리).
   */
  private retrieveGroup!: Phaser.GameObjects.Container;
  /** 세트 내용 드로잉 (로컬 좌표 — (0,0) = 세트 top 앵커) */
  private setG!: Phaser.GameObjects.Graphics;
  /** 세트 top 앵커 월드 좌표 — 원줄(초릿대→세트) 연결점 */
  private groupTopWorld = { x: GAME_WIDTH / 2, y: WATERLINE };
  /** 착수 침강 카메오 시작 시각 — -1 = 착수 직후 시작 대기 / 0 = 종료·취소 */
  private sinkCameoStart = -1;
  /**
   * 구멍찌 완전 잠김 래치 — 입질 3단계 진입 또는 파이팅 시작 시 true.
   * 래치 중 구멍찌는 숨김 유지, 회수 후반(appearFrom~1)에 수면 위로 떠오르며 재등장.
   */
  private floatSubmerged = false;

  // UI
  private uiG!: Phaser.GameObjects.Graphics;
  private probText!: Phaser.GameObjects.Text;
  private stateText!: Phaser.GameObjects.Text;
  private patternText!: Phaser.GameObjects.Text;
  private depthValsText!: Phaser.GameObjects.Text;
  private coolerCatchText!: Phaser.GameObjects.Text;
  private coolerChumText!: Phaser.GameObjects.Text;
  /** 어창(쿨러) 3x3 팝업 — 열림 중 낚시 입력 차단 */
  private coolerPanel?: CoolerPanel;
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
    this.fpState = 'drift';
    this.soakSec = 0;
    this.fight = null;
    this.dragSlipping = false;
    this.hookedFish = null;
    this.pendingFish = null;
    this.pendingSchool = []; this.pendingSchoolHooks = []; this.pendingBittenHook = null;
    this.schoolExtras = []; this.schoolHooks = []; this.bittenHook = null; this.schoolMult = 1;
    this.reeling = false;
    this.viewCenterX = 0;
    this.sessionCatch = [];
    this.chumParcels = [];
    this.chumThrowIdx = Math.floor(TUNING.chumThrow.pointCount / 2);
    this.chumPredPeak = -1;
    this.groupTopWorld = { x: GAME_WIDTH / 2, y: WATERLINE };
    this.sinkCameoStart = -1;
    this.floatSubmerged = false;
    this.resultContainer = undefined;
    this.biteSeq = new BiteSequenceEngine();
    InventoryStore.beginCast();   // 306차 — 새로 던진 채비: 물속 바늘에 미끼가 꿰여 있다
    this.rodBendDeg = 0;
    this.rodBendSmDeg = 0;
    this.rodFoldSm = 0;
    this.fightFishScreen = null;
    this.floatSinkM = 0;
    this.floatSinkVisM = 0;
    this.distM = data.castDistanceM;
    this.spool = initSpool(data.castDistanceM, 0.3);
    // 371(6) 착수 물리가 내보낸 줄을 이어 쓴다(늘어진 줄 · 엉킴 그대로) · 베일은 열린 채
    //   늘어진 줄은 스풀 「넘침」(백래시 판정) 문턱 아래까지만 이어 받는다 — 착수 직후의 공중 배는 이미 물에 내려앉았다
    if (data.castLine && data.castLine.lineOutM > this.spool.lineOutM) this.spool.lineOutM = Math.min(data.castLine.lineOutM, this.spool.lineOutM + TUNING.spool.maxSlackM * 0.75);
    this.castTangled = !!data.castLine?.tangled;
    this.bailOpen = !!data.bailOpen && !data.parked && !data.hole;
    this.lineTwistSec = 0;
    this.dragHudUntil = 0;
    this.dragTourAsked = false; this.dragFightTourAsked = false;
    this.dragHudG = undefined;   // 371(6) 다시 들어올 때 지난 판의 그래픽을 쓰지 않는다(scene-transition)
    this.reelKnobPos = null;
    // 136차 — 베일 휨 고장이면 닫아도 줄이 샌다 (유저가 이상을 눈치채는 단서)
    this.bailBent = InventoryStore.equippedReel?.fault === 'reel_bail';
    this.wearRolled = false;
    this.spoolOverrunT = 0;
    this.lastTidal = null;
    this.foamParticles = [];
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
    this.fpRainDrops = [];
    this.fpSnowFlakes = [];
    this.fpFogBlobs = [];
    this.rainSplash = null;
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
    this.reelSoundAccM = 0; this.dragZingT = 0;
    if (!this.cfg.splashed) playSplash(Math.min(1, InventoryStore.getRigTotalWeightG() / 120));
    {
      // 253차 — 비 · 바람 · 천둥도 기상 실데이터로(센 바람은 파도를 키운다)
      const w = weatherSoundLevels(this.cfg.region);
      setAmbience({ sea: Math.min(1, 0.9 * (1 + 0.2 * w.wind)), ...w });
    }
    void playMusic('fishing');   // 261차 — 배경 음악: 기다림
    // 207차 — 끌림 거리 · 걸림 상태 · 봉돌 굴림도 캐스팅마다 새로
    this.dragPrev = null; this.snagStuck = null; this.snagChoice = false; this.parkTourAsked = false; this.parkChipAcc = 0; this.parkToastUntil = 0; this.snagHazardNow = 0; this.sinkerHold = SINKER_HOLDS;
    this.lastBiteProbPerSec = 0; this.lastSnagRisk = 1;
    const zMax = this.cfg.zMaxM;
    this.pxPerMZ = Math.min(46, (GAME_HEIGHT - WATERLINE - 110) / Math.max(2, zMax));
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
    this.rodSide = InventoryStore.handRod?.equippedHand === 'L' ? 'left' : 'right';
    this.reelHandleSide = this.rodSide === 'right' ? 'left' : 'right';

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

    this.buildBackdrop();
    this.dynamicG = this.add.graphics().setDepth(30);
    this.chumG = this.add.graphics().setDepth(33);    // 밑밥 투척점 행/예측 고스트 (마스크 없음)
    // ── 밑밥 rev2 3뷰 레이어 + 지오메트리 마스크 (창 밖 오버플로 클립 — 스펙 §3) ──
    // 마스크 Graphics는 디스플레이 리스트 밖 — scrollFactor 0 필수 (33차 교훈. FP 카메라는
    // 정지 상태지만 방어적으로 고정), 씬 shutdown 시 명시 파괴 (stop/start 반복 누수 방지).
    this.chumFrontG = this.add.graphics().setDepth(32);
    const chumFrontMask = this.make.graphics({}, false).setScrollFactor(0);
    chumFrontMask.fillRect(0, WATERLINE - 16, GAME_WIDTH, 560 - WATERLINE);
    this.chumFrontG.setMask(chumFrontMask.createGeometryMask());
    this.chumPlanG = this.add.graphics().setDepth(81);
    const chumPlanMask = this.make.graphics({}, false).setScrollFactor(0);
    chumPlanMask.fillRect(PLAN_X + 2, PLAN_Y + 2, PLAN_W - 4, PLAN_H - 4);
    this.chumPlanG.setMask(chumPlanMask.createGeometryMask());
    this.chumDepthG = this.add.graphics().setDepth(86);
    const chumDepthMask = this.make.graphics({}, false).setScrollFactor(0);
    chumDepthMask.fillRect(DP_BOX_X + 1, DP_GAUGE_TOP + 1, DP_BOX_W - 2, DP_GAUGE_H - 2);
    this.chumDepthG.setMask(chumDepthMask.createGeometryMask());
    this.events.once('shutdown', () => {
      chumFrontMask.destroy(); chumPlanMask.destroy(); chumDepthMask.destroy();
    });
    this.buildRetrieveGroup();                        // 회수 세트 컨테이너 (depth 35)
    this.rodG = this.add.graphics().setDepth(60);
    this.panelG = this.add.graphics().setDepth(85);   // 수심 모식도 — 낚싯대 위
    tagUiRect(this.panelG, 'fp.depthPanel', DP_X, DP_Y, DP_W, DP_H);   // 199차 — 겹침 감사가 볼 수 있게
    this.buildUi();

    // 입력
    this.hKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.H);
    this.upKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.UP);
    // ←/→ — 파이팅: 로드 스티어(+릴링 = 물고기 횡 견인) / 드리프트·착수: 채비 횡 이동 (홀드 폴링).
    // (구 드리프트 다트(keydown)는 폐기 — 홀드 기반 조류 연동 이동으로 대체. Task 7)
    this.steerLeftKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
    this.steerRightKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
    // 136차 — R = 스풀(베일) 개방. 탑다운의 자전거 R과 씬이 다르므로 충돌 없음.
    //   371(6) 누르고 있기 → 한 번 누르면 열고 다시 누르면 닫는다(흘림 채비를 원하는 거리에서 멈추기 · 사용자 결정)
    this.input.keyboard!.on('keydown-R', (ev: KeyboardEvent) => {
      if (ev.repeat || this.guideHub || this.coolerPanel || this.invPanel) return;
      if (this.fpState !== 'drift' && this.fpState !== 'fighting') return;
      this.setBail(!this.bailOpen);
    });
    // 371(6) 마우스 휠 = 릴 드랙 노브(위로 굴리면 조이고 아래로 굴리면 푼다 · 싸움 중에도)
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.guideHub || this.coolerPanel || this.invPanel || dy === 0) return;
      this.turnDragKnob(dy < 0 ? 1 : -1);
    });
    this.input.keyboard!.on('keydown-C', () => this.tossChum());
    this.input.keyboard!.on('keydown-I', () => this.toggleFpInventory());
    this.input.keyboard!.on('keydown-ESC', () => {
      // 198차 — 확인 창·쿨러 정리 창이 떠 있으면 ESC는 그 창만 닫는다(고기를 둔 채 필드로 나가지 않게)
      if (this.releaseConfirm) { this.releaseConfirm.destroy(); this.releaseConfirm = null; return; }
      if (this.coolerSwap?.active) { this.coolerSwap.onEsc(); return; }
      if (this.guideHub) { this.closeGuideHub(); return; }
      // 334차 — 가방이 띄운 확인 창 · 메뉴부터 접는다(가방만 닫히고 「정말 버리시겠습니까?」가 남지 않게)
      if (this.invPanel) { if (!this.invPanel.onEscIntercept()) this.closeFpInventory(); return; }
      if (this.coolerPanel) {
        // 199차 — 쿨러 창 안의 확인 창·메뉴·고르기부터 닫는다(창째 닫지 않는다)
        if (this.coolerPanel.onEscIntercept()) return;
        // 강제 방생 모드는 ESC로 닫을 수 없다 — 방생을 끝내야 진행
        if (!this.coolerPanel.lockedOpen) this.closeCoolerPanel();
        return;
      }
      this.exitToField();
    });
    this.input.keyboard!.on('keydown-SPACE', () => {
      if (this.coolerPanel || this.invPanel || this.guideHub) return;
      // 196차 — 들어뽕 알림은 SPACE로 [확인] · 쿨러 정리 창이 떠 있으면 무시(고른 것을 날리지 않게)
      if (this.landingAlert) { this.landingAlert.close(); return; }
      if (this.coolerSwap?.active || this.releaseConfirm || GuideTour.active) return;
      // 155차 — 결과 화면에서 SPACE = 필드 복귀(재캐스팅 폐기)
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
    this.vignetteG = this.add.graphics().setDepth(99);
    // 199차 — 하단 조작 안내 띠(「우클릭 챔질 · 좌클릭 릴링 · …」)는 R11(창에 조작 안내 금지)로 지웠다.
    //   조작은 상황 가이드(회수·입질·파이트·밑밥 — 첫 상황에서 게임을 멈추고 연다)와 F1 가이드북이 알려 준다.
    this.buildHelpButton();
    this.buildGuideBookButton();
    this.buildChumGuideButton();
    // F1 또는 / (물음표) 키 = 가이드 허브 토글
    this.input.keyboard!.on('keydown-F1', () => this.toggleGuideHub());
    this.input.keyboard!.on('keydown-FORWARD_SLASH', () => this.toggleGuideHub());
    // 첫 진입 시 회수/조작 가이드 1회 자동 표시 (세이브 플래그 —
    // 구 텍스트 가이드를 본 레거시 유저(localStorage)는 건너뛴다)
    if (!GameState.getFlag('guideSeen.retrieve') && !localStorage.getItem('tra_fp_guide_seen')) {
      this.time.delayedCall(400, () => this.openTutorial('retrieve'));
    }

    this.buildParkButton();
    this.buildParkChips();   // 209차 — 걸어 둔 다른 낚싯대 상태(평면 판 위)
    if (this.cfg.parked) this.restoreParked(this.cfg.parked.rig, this.cfg.parked.phase);

    this.cameras.main.fadeIn(320, 2, 12, 24);
  }

  // ═══════════════════════════════════════════════════
  // 온보딩 가이드 / 도움말 (첫 진입 튜토리얼 + F1 재열람)
  // ═══════════════════════════════════════════════════
  /** 도움말(?) 버튼 — 로드 반대편 하단(릴이 가려지지 않도록) */
  private buildHelpButton(): void {
    const bx = this.rodSide === 'right' ? 200 : GAME_WIDTH - 200;
    const btn = this.add.container(bx, GAME_HEIGHT - 44).setDepth(95);
    const g = this.add.graphics();
    g.fillStyle(0x14324a, 0.95);
    g.fillCircle(0, 0, 17);
    g.lineStyle(1.5, 0x33b0e0, 1);
    g.strokeCircle(0, 0, 17);
    const q = this.add.text(0, 0, '?', {
      fontFamily: 'monospace', fontSize: '16px', color: '#aee8ff', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.add.circle(0, 0, 17, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => q.setColor('#ffffff'));
    hit.on('pointerout', () => q.setColor('#aee8ff'));
    hit.on('pointerdown', () => this.toggleGuideHub());
    btn.add([g, q, hit]);
    applyScreenFixed(btn);
  }

  /**
   * 가이드북(?) 아이콘 — 우측 상단 수심 정보 패널 우측 아래 공간.
   * 클릭 시 도우미 가이드 재열람 (F1/우하단 ? 버튼과 동일 동작).
   */
  private buildGuideBookButton(): void {
    // 수심 패널: px = GAME_WIDTH-352, py = 44, 288 높이 → 바로 아래 우측 정렬
    const bx = GAME_WIDTH - 42;
    const by = 44 + 288 + 26;
    const btn = this.add.container(bx, by).setDepth(95);
    const g = this.add.graphics();
    // 책 몸통 (펼침 방향 표지) + 책등
    g.fillStyle(0x1c4a6a, 0.97);
    g.fillRoundedRect(-17, -21, 34, 42, 5);
    g.fillStyle(0x33b0e0, 1);
    g.fillRoundedRect(-17, -21, 7, 42, { tl: 5, bl: 5, tr: 0, br: 0 });
    g.lineStyle(1.5, 0x5cd0ff, 0.95);
    g.strokeRoundedRect(-17, -21, 34, 42, 5);
    // 페이지 줄 무늬
    g.lineStyle(1, 0x8fd4f0, 0.4);
    g.lineBetween(-6, -12, 12, -12);
    g.lineBetween(-6, 12, 12, 12);
    const q = this.add.text(3, 0, '?', {
      fontFamily: 'monospace', fontSize: '19px', color: '#aee8ff', fontStyle: 'bold',
    }).setOrigin(0.5);
    const lbl = this.add.text(0, 32, '가이드', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#7fb8d8',
    }).setOrigin(0.5);
    const hit = this.add.rectangle(0, 0, 40, 48, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => { q.setColor('#ffffff'); lbl.setColor('#aee8ff'); });
    hit.on('pointerout', () => { q.setColor('#aee8ff'); lbl.setColor('#7fb8d8'); });
    hit.on('pointerdown', () => this.toggleGuideHub());
    btn.add([g, q, lbl, hit]);
    applyScreenFixed(btn);
  }

  // ── 통합 가이드 허브 (파이트·회수·밑밥·회뜨기 — 데이터 구동 GuidePanel) ──
  /** 허브 토글 (F1 / ? / 가이드북 버튼) — 열림 중 낚시 진행 일시정지 */
  private toggleGuideHub(): void {
    if (this.guideHub) { this.closeGuideHub(); return; }
    this.openGuideHub();
  }

  /** 허브 열기 — cat 지정 시 해당 탭으로 (열려 있으면 탭만 전환) */
  private openGuideHub(cat?: GuideCatKey): void {
    if (this.guideHub) {
      if (cat) this.guideHub.showCategory(cat);
      return;
    }
    const panel = new GuidePanel(this, {
      initialCat: cat,
      onClose: () => this.closeGuideHub(),
    });
    this.add.existing(panel);
    this.guideHub = panel;
  }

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
    // 밑걸림 대처 선택 중 — 채비는 박혀 있다. 조류·침강·입질 전부 정지.
    if (this.snagChoice) return;
    const panel = new GuidePanel(this, {
      initialCat: cat, tutorial: true,
      onTutorialDone: (dontShowAgain) => { if (dontShowAgain) GameState.setFlag(`guideSeen.${cat}`); },
      onClose: () => this.closeGuideHub(),
    });
    this.add.existing(panel);
    this.guideHub = panel;
  }

  /** 밑밥 가이드 재열람 버튼 — 가이드북(?) 아이콘 바로 아래 (양동이 아이콘) */
  private buildChumGuideButton(): void {
    const bx = GAME_WIDTH - 42;
    const by = 44 + 288 + 26 + 78;
    const btn = this.add.container(bx, by).setDepth(95);
    const g = this.add.graphics();
    // 밑밥 양동이 (탑뷰 통 + 손잡이)
    g.fillStyle(0x1c4a6a, 0.97);
    g.fillRoundedRect(-15, -12, 30, 30, 5);
    g.lineStyle(1.5, 0x5cd0ff, 0.95);
    g.strokeRoundedRect(-15, -12, 30, 30, 5);
    g.lineStyle(2, 0x8fd4f0, 0.9);
    g.beginPath();
    g.arc(0, -12, 11, Math.PI, 0);
    g.strokePath();
    // 통 안 밑밥 알갱이
    g.fillStyle(0xc9a86a, 0.95);
    g.fillCircle(-5, 0, 2.4);
    g.fillCircle(4, 4, 2.1);
    g.fillCircle(1, 9, 1.9);
    const lbl = this.add.text(0, 32, '밑밥', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#7fb8d8',
    }).setOrigin(0.5);
    const hit = this.add.rectangle(0, 2, 40, 52, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => lbl.setColor('#aee8ff'));
    hit.on('pointerout', () => lbl.setColor('#7fb8d8'));
    hit.on('pointerdown', () => this.openGuideHub('chum'));
    btn.add([g, lbl, hit]);
    applyScreenFixed(btn);
  }

  // ═══════════════════════════════════════════════════
  // 챔질 (우클릭) — 입질 시퀀스 판정 → 성공 시에만 파이팅 진입
  // ═══════════════════════════════════════════════════
  private attemptHookset(): void {
    if (this.fpState !== 'drift') return;
    // 207차 — 걸린 채비를 채면 바닥이 버틴다 → 대처 창
    if (this.snagStuck) { this.onSnagged(); return; }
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
      this.rodBendDeg = 0;
      this.floatSinkM = 0;
      // 챔질 실패 시에도 잠김 래치 해제 → 찌가 원래대로 다시 떠오른다 (floatSinkVisM 보간)
      this.floatSubmerged = false;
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

  // ═══════════════════════════════════════════════════
  // 이벤트 이펙트 (입질 단계 / 챔질 성공 / 조류 존 전환)
  // ═══════════════════════════════════════════════════
  /**
   * 입질 단계 진입 이펙트 — 찌 파문 + 느낌표 + 강도별 카메라 쉐이크.
   * 3단계는 "지금 챔질!" 강조까지 (유저가 챔질 타이밍을 시각으로 읽도록).
   */
  private playStageEffect(stage: number): void {
    playBiteTick(stage);   // 211차 — 초릿대 톡 · 톡톡 · 쿡
    const fx = this.screenX(this.rig.floatX);
    const conf = [
      { marks: '!', color: '#ffe28a', ripple: 10, shake: 0 },
      { marks: '!!', color: '#ffab54', ripple: 16, shake: 0.0018 },
      { marks: '!!!', color: '#ff5a4a', ripple: 24, shake: 0.0042 },
    ][stage - 1] ?? { marks: '!', color: '#ffe28a', ripple: 10, shake: 0 };

    // 찌 파문 (단계별 크기)
    for (let i = 0; i < stage; i++) {
      const rip = this.add.circle(fx, WATERLINE + 2, 5, 0x000000, 0)
        .setStrokeStyle(2, 0xeaf6ff, 0.85).setDepth(36);
      this.tweens.add({
        targets: rip, scale: conf.ripple / 5, alpha: 0,
        duration: 550 + i * 160, delay: i * 110, onComplete: () => rip.destroy(),
      });
    }
    // 느낌표 (찌 위로 떠오르며 사라짐)
    const mark = this.add.text(fx, WATERLINE - 26, conf.marks, {
      fontFamily: 'monospace', fontSize: `${16 + stage * 4}px`, color: conf.color, fontStyle: 'bold',
      stroke: '#0a1628', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(96);
    this.tweens.add({ targets: mark, y: WATERLINE - 52, alpha: 0, duration: 900, onComplete: () => mark.destroy() });

    if (conf.shake > 0) this.cameras.main.shake(140 + stage * 40, conf.shake);
    if (stage === 3) {
      // 187차 — y 168 → 196: 조경지대 진입 안내(y 148 · 높이 ≈29)와 겹치지 않게 그 아래로
      const now = this.add.text(GAME_WIDTH / 2, 196, '지금 챔질!', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '22px', color: '#ff5a4a', fontStyle: 'bold',
        stroke: '#0a1628', strokeThickness: 5,
      }).setOrigin(0.5).setDepth(96).setScale(0.6);
      this.tweens.add({ targets: now, scale: 1, duration: 130, ease: 'Back.easeOut' });
      this.tweens.add({ targets: now, alpha: 0, delay: 850, duration: 250, onComplete: () => now.destroy() });
    } else {
      this.flashState(stage === 1 ? '미끼를 건드립니다… (1단계)' : '부분 섭취 중! (2단계)');
    }
  }

  /** 300 D — 지금 떠 있는 존 토스트 · 줄 마모 알림(새 줄이 오면 먼저 지운다 — 경계를 오가면 같은 자리에 겹쳐 찍혔다) */
  private zoneToast?: Phaser.GameObjects.Text;
  private wearNotice?: Phaser.GameObjects.Text;

  /** 조류 존 전환 토스트 — 조경지대 진입 강조 / 본류 진입 경고 */
  private showZoneToast(zone: string, label: string): void {
    const isRip = zone === 'rip';
    const isMain = zone === 'main';
    if (!isRip && !isMain) return;   // 일반 존 전환은 조용히 (우측 패널 라벨로 충분)
    // 187차 — 파이팅 중에는 띄우지 않는다. 문구가 채비를 흘릴 때의 조언(입질 확률 · 회수)이라 뜻이 없고,
    //   y 148 자리가 패턴 경고(104~136) · 슬랙 경고(142~) 와 포개졌다(실캡처).
    if (this.fpState === 'fighting') return;
    const msg = isRip ? `${label} 진입 — 입질 확률 급상승!` : `${label} 진입 — 채비 정렬 불가, 릴링으로 회수하세요`;
    // 257차 — 바탕 상자 없이 흰 테 글자 · 회수해야 하는 쪽은 짙은 빨강
    if (this.zoneToast?.active) { this.tweens.killTweensOf(this.zoneToast); this.zoneToast.destroy(); }
    const t = this.add.text(GAME_WIDTH / 2, 148, msg, worldLabelStyle(14, { ink: isRip ? undefined : WORLD_LABEL_WARN })).setOrigin(0.5).setDepth(96).setAlpha(0);
    this.zoneToast = t;
    this.tweens.add({ targets: t, alpha: 1, duration: 200 });
    this.tweens.add({ targets: t, alpha: 0, delay: 2400, duration: 400, onComplete: () => t.destroy() });
  }

  /** 챔질 성공 배너 — HOOK UP! 플래시 */
  private playHookUpEffect(): void {
    playHookSet();   // 211차
    const banner = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 90, 'HOOK UP!', {
      fontFamily: 'monospace', fontSize: '42px', color: '#4af2a1', fontStyle: 'bold',
      stroke: '#0a1628', strokeThickness: 8,
    }).setOrigin(0.5).setDepth(96).setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: banner, scale: 1, alpha: 1, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: banner, alpha: 0, y: GAME_HEIGHT / 2 - 120, delay: 900, duration: 300, onComplete: () => banner.destroy() });
    // 화면 플래시
    const flash = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0xffffff, 0.22).setDepth(95);
    this.tweens.add({ targets: flash, alpha: 0, duration: 260, onComplete: () => flash.destroy() });
  }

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
    this.fight = new FightingPhase({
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
    });

    // ── 파이트 2D 무대 초기화 (상단 앵커 수중 단면뷰) ──
    this.f2dProfile = getMovementProfile(f.speciesId);
    this.f2dPos = { x: (Math.random() - 0.5) * 70, y: 95 + Math.random() * 25 };
    this.f2dHeading = pickRunHeading(
      this.f2dProfile, Math.atan2(this.f2dPos.y, this.f2dPos.x), Math.random(), Math.random(),
    );
    this.f2dRunTimer = 0;
    this.f2dPrevPattern = 'none';

    // ── 132차 거리 물리 초기화 — 챔질 거리가 랜딩 진행도의 분모(= 파이트 길이) ──
    // ⚠ 188차 — 구멍치기는 수면 거리가 발밑(1.2±0.8m)이라 **랜딩 판정 거리(2.5m) 안에서** 챔질된다.
    //   그대로 두면 진행도가 첫 프레임에 100%가 되어 걸자마자 랜딩됐다(AG ②c 실측).
    //   구멍 속 고기와의 거리는 수평이 아니라 **블록 사이로 내려간 줄 길이**다 — 구멍 깊이만큼을
    //   파이트 길이로 잡는다(얕은 구멍도 최소 2m는 겨룬다).
    const hole = this.cfg.hole;
    if (hole) this.distM = TUNING.fightDist.landRangeM + Math.max(2, hole.depthM);
    this.hookDistM = Math.max(TUNING.fightDist.landRangeM + 0.5, this.distM);
    // 324차 — 이 릴에 이 원줄이 감긴 길이(스풀이 바닥나는 거리) · 바늘이 버티는 힘
    {
      const main = InventoryStore.rigMainLineItem;
      const no = main ? lineHoOf(main) : null;
      const reelSp = InventoryStore.reelSpec;
      const byReel = reelSp && no ? reelLineCapacityM(reelSp, no) : TUNING.spool.maxLineM;
      const byLine = main?.lineLengthM !== undefined ? Math.max(0, main.lineLengthM - (main.lineUsedM ?? 0)) : Infinity;
      this.fightSpoolCapM = Math.max(this.hookDistM + 10, Math.min(byReel, byLine));
      this.spoolOutT = 0;
      this.hookKg = InventoryStore.hookStrengthKg();
      this.hookStrainT = 0;
      this.secondWind = null;
      this.secondWindUsed = 0;
      this.secondWindWarnT = 0;
    }
    this.fleeLatM = this.rig.baitX;
    this.fleePlanAng = (Math.random() - 0.5) * Phaser.Math.DegToRad(TUNING.fightDist.runSpreadDeg * 2);
    this.fleeRepickT = 0;
    this.fightSubdue = 0;
    this.fightElapsedSec = 0;

    // ── 피로 페이즈 모델 (어종 × 사이즈 — RUN/LULL/SURGE/SPENT, thrust 게이트) ──
    this.fatigue = new FishFatigueModel(f.speciesId, f.weightG / 1000 * this.schoolMult, this.f2dProfile.runPower);
    this.lastFatigue = null;
    this.fightDepthNorm = 0;

    // 물고기 표현은 정면뷰 거리 기반 **방향 타원 그림자**가 전담 (renderRigVisuals —
    // 구 fishShadow 타원 접근 트윈은 아이콘과 겹쳐 보여 폐기, 피드백 ②)
    this.floatSubmerged = true;   // 파이트 = 구멍찌 완전 잠김 래치 (회수 후반 재등장)
    this.cameras.main.shake(180, 0.004);
    this.playHookUpEffect();
    this.prevStage = null;
    this.stateText.setText('챔질 성공! 초록 칸을 지키세요');   // 199차 — 키 안내는 파이트 가이드로

    // 최초 파이팅 — 파이트 튜토리얼(게임 정지 · 계속하기 · 다시 표시 안 함)
    if (!GameState.getFlag('guideSeen.fight')) {
      this.time.delayedCall(700, () => this.openTutorial('fight'));
    }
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
    if (this.fight && pattern) {
      this.fight.pattern = pattern;
      (this.fight as unknown as { lateralDir: number }).lateralDir = lateralDir;   // dev 강제 — private 우회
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

  /**
   * ←/→ 채비 횡 이동 강도 (m/s) — 조류 방향·세기 연동 (Task 7 §1, mockup 값).
   *  순류(조류와 같은 방향) = 크게 흘러가고, 역류(거스름) = 저항. 강한 역류는 막혀
   *  제자리(0)이며, 릴링 병행 시에만 조금씩 거슬러 이동한다.
   *  강도: 조금씩(tiny) < 서서히(slow) < 보통(normal) < 많이(lots) < 과감히(bold).
   */
  private lateralMoveRate(dir: -1 | 1, curX: number, reeling: boolean): number {
    const M = TUNING.castMove;
    const acx = Math.abs(curX);
    if (acx < M.stillCur) return M.normalMps;                  // 조류 정지 → 보통
    const withCurrent = Math.sign(curX) === dir;
    if (withCurrent) return acx < M.weakCur ? M.lotsMps : M.boldMps;   // 순류 약함=많이 / 중·강=과감히
    // 역류 (조류를 거스르는 방향)
    if (acx < M.weakCur) return M.normalMps;                   // 약함 → 보통
    if (acx < M.mediumCur) return M.slowMps;                   // 중간 → 서서히
    return reeling ? M.tinyMps : 0;                            // 강함 → 막힘(제자리), 릴링 시 조금씩
  }

  // ═══════════════════════════════════════════════════
  // 파이트 2D 시뮬 — 상단 앵커 수중 단면 좌표 (가로=횡 러닝 / 세로=수심)
  //  v2: 중앙 원형 무대 "렌더"는 제거 — 정면 뷰(drawRigIcon 물고기)·수평뷰·수직뷰가
  //  이 시뮬 상태(f2dPos/f2dHeading/fightDepthNorm)를 직접 소비한다.
  // ═══════════════════════════════════════════════════
  private updateFight2DSim(dt: number, st: FightStatus, reeling: boolean): void {
    if (!this.hookedFish) return;
    const R = 132;                                  // 무대 반경 (시뮬 좌표계)
    const anchorX = 0, anchorY = -R + 14;           // 로드 팁 앵커 (로컬)

    // ── 모션: 패턴 → heading (jump=상방 / dive=하방 / lateral=좌우 / none=프로필 러닝) ──
    if (st.pattern !== this.f2dPrevPattern) {
      this.f2dPrevPattern = st.pattern;
      const spread = (Math.random() - 0.5) * 0.5;
      if (st.pattern === 'jump') this.f2dHeading = -Math.PI / 2 + spread;
      else if (st.pattern === 'dive') this.f2dHeading = Math.PI / 2 + spread;
      else if (st.pattern === 'lateral') this.f2dHeading = (st.lateralDir < 0 ? Math.PI : 0) + spread * 0.5;
      else this.f2dHeading = pickRunHeading(this.f2dProfile, Math.atan2(this.f2dPos.y - anchorY, this.f2dPos.x), Math.random(), Math.random());
    }
    this.f2dRunTimer += dt;
    if (st.pattern === 'none' && this.f2dRunTimer >= this.f2dProfile.runDurationSec) {
      this.f2dRunTimer = 0;
      this.f2dHeading = pickRunHeading(this.f2dProfile, Math.atan2(this.f2dPos.y - anchorY, this.f2dPos.x), Math.random(), Math.random());
    }

    // 제압 근접(제압도 82+ 또는 피로 SPENT) — 머리를 앵커 쪽으로 돌린다(끌려오는 자세)
    const subdued = st.subdue >= 82 || this.lastFatigue?.phase === 'SPENT';
    if (subdued) {
      const toAnchor = Math.atan2(anchorY - this.f2dPos.y, anchorX - this.f2dPos.x);
      let d = toAnchor - this.f2dHeading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.f2dHeading += d * 1.6 * dt;
    }

    // ── 132차: 무대 좌표는 **물리에서 파생**된다 (구 구현은 여기서 별도 추진/견인을
    //   적분해 거리·수심과 따로 놀았다 — 세 뷰가 어긋난 근본 원인 중 하나).
    //   x = 횡 오프셋(m→px), y = 수심 정규화 → 무대 세로. 클램프는 무대 원 안쪽.
    void reeling;
    this.f2dPos.x = Phaser.Math.Clamp(this.fleeLatM * 22, -(R - 18), R - 18);
    this.f2dPos.y = anchorY + 26 + this.fightDepthNorm * (R * 1.5 - 26);
    const dC = Math.hypot(this.f2dPos.x, this.f2dPos.y);
    const maxR = R - 18;
    if (dC > maxR) { this.f2dPos.x *= maxR / dC; this.f2dPos.y *= maxR / dC; }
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
    this.spoolSlackM = sp.slackM;
    this.spoolTaut = sp.taut;
    this.spoolPayoutMps = sp.payoutMps;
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

  /** 파이트 상태 정리 (랜딩/실패/재캐스팅) — v2: 중앙 무대 렌더 제거, 시뮬 상태만 리셋 */
  private clearFight2DStage(): void {
    this.fightDepthNorm = 0;
    this.dragInMode = false;
    this.fleeLatM = 0;
    this.fleePlanAng = 0;
    this.fleeRepickT = 0;
    this.fightSubdue = 0;
    this.dragPromptText?.setVisible(false);
    this.responseText?.setVisible(false);
    this.slackWarnText?.setVisible(false);
  }

  /** 제압 성공 → 끌어오기 시작 — 지친 고기가 세트에 편입되어 수면에 떠서 끌려온다 */
  private beginDragIn(): void {
    this.dragInMode = true;
    // 324차 — 큰 고기는 끌려오다 다시 힘을 쓴다. 이번 끌어오기에서 되살아날지 · 어디서일지 지금 굴린다
    const f = this.hookedFish;
    this.secondWind = f
      ? rollSecondWind(f.speciesId, f.weightG / 1000 * this.schoolMult, this.secondWindUsed, this.distM, TUNING.fightDist.landRangeM)
      : null;
    this.secondWindWarnT = 0;
    this.flashState(this.secondWindUsed > 0
      ? '다시 제압했습니다 — 끝까지 끌어오세요'
      : '제압 성공! 지친 고기를 릴링으로 발앞까지 끌어오세요');
  }

  /**
   * 324차 — 되살아남: 제압돼 끌려오던 큰 고기가 다시 힘을 쓴다.
   * 스태미나를 조금 되찾고 대응 몫이 덜려 제압이 풀리고, 여 박기나 횡이동이 바로 일어난다 — 끌어오기를 멈추고 다시 겨룬다.
   */
  private reviveFish(): void {
    const plan = this.secondWind;
    this.secondWind = null;
    this.secondWindWarnT = 0;
    if (!plan || !this.fight) return;
    this.secondWindUsed++;
    this.dragInMode = false;
    this.fatigue?.recover(plan.recoverFrac);
    // 끌어오는 동안 멈춰 있던 피로 값을 지금 값으로(제압 판정이 옛 값을 보지 않게)
    this.lastFatigue = this.fatigue?.update({ dtSec: 0, reeling: false, holding: false, tensionRatio: 0 }) ?? this.lastFatigue;
    this.fight.revive(plan.bonusDrop, plan.patternSec);
    this.fleeRepickT = 0;
    this.dragPromptText.setVisible(false);
    playDragZing(1);
    this.flashState('고기가 다시 힘을 씁니다!');
  }

  /**
   * 제압 후 끌어오기 틱 — 저항은 사라지고(도주 시뮬 정지) 릴링만 거리를 좁힌다.
   * 방치하면 아주 천천히 풀려나가며, 발앞 3m 도달 시 정식 랜딩.
   */
  private updateDragIn(dt: number): void {
    const D = TUNING.fightDist;
    // 132차 — 파이트와 **같은 회수 식**을 쓴다(구 구현의 상수 2.4m/s는 거리·무게와 무관했다).
    //   방치하면 지친 고기가 아주 천천히 되풀려 나간다.
    const reelMps = this.reeling ? this.fightReelMps(true) : -0.15;
    // 324차 — 드랙 미끄럼으로 챔질 거리의 1.6배보다 멀리 끌려 나간 고기도 그 자리에서부터 끌어온다(옛 상한으로 순간 이동하지 않는다)
    this.distM = Phaser.Math.Clamp(this.distM - reelMps * dt, D.landRangeM * 0.4, Math.max(this.hookDistM * 1.6, this.fightSpoolCapM));

    // 324차 — 되살아남: 굴려 둔 자리까지 끌려오면 초릿대가 다시 처박히는 낌새(예고) → 잠시 뒤 다시 싸움
    if (this.secondWind && this.secondWindWarnT <= 0 && this.distM <= this.secondWind.atM) {
      this.secondWindWarnT = Math.max(0.05, TUNING.fightPhys.secondWind.warnSec);
      playDragZing(0.5);
      this.flashState('고기가 다시 힘을 씁니다!');   // 윗줄의 「제압 성공」 글도 바꾼다
    }
    if (this.secondWindWarnT > 0) {
      this.secondWindWarnT -= dt;
      if (this.secondWindWarnT <= 0) { this.reviveFish(); return; }
    }

    // 지친 롤 — 수면 부상 + 횡 편차가 중앙으로 수렴 (질질 끌려오는 자세)
    this.fightDepthNorm = Math.max(D.depthSubdued, this.fightDepthNorm - dt * 0.5);
    const bottom = this.getBottomDepthAt();
    const targetZ = Phaser.Math.Clamp(this.fightDepthNorm * bottom, 0.3, bottom);
    this.rig.baitZ += (targetZ - this.rig.baitZ) * Math.min(1, dt * 2.5);
    this.fleeLatM *= Math.max(0, 1 - dt * 0.8);
    this.f2dPos.x = Phaser.Math.Clamp(this.fleeLatM * 22, -114, 114);
    this.f2dPos.y = -118 + 26 + this.fightDepthNorm * (132 * 1.5 - 26);
    this.f2dHeading = this.lerpHeading(this.f2dHeading, Math.PI / 2, 0.05);
    // 324차 — 되살아남 예고 동안에는 초릿대가 다시 깊이 처박힌다
    this.rodBendDeg = this.secondWindWarnT > 0
      ? 46 + Math.sin(this.time.now / 45) * 7
      : 24 + Math.sin(this.time.now / 160) * 4;

    this.renderFightUi({
      tension: 24, progress: this.landProgress(), subdue: 100,
      pattern: 'none', patternTimeLeft: 0,
      event: 'none', escapeProbPerSec: 0, lateralDir: 1, slackRisk: 0,
      demandKg: 0, lineCapKg: 0, response: 'neutral', dragSlipKg: 0, dragKg: this.currentDragKg(), safeMinPct: this.lastSafeMinPct,
    });
    this.patternText
      .setText(this.secondWindWarnT > 0
        ? '초릿대가 다시 처박힙니다 — 고기가 힘을 씁니다!'
        : '제압 완료! 릴링으로 끌어오세요 — 남은 '
          + `${Math.max(0, this.distM - TUNING.fightDist.landRangeM).toFixed(1)}m`)
      .setVisible(true);
    // 물고기 머리가 치우친 쪽으로 ←/→ + 릴링 = 견인. 화살표를 물고기 바로 위에 크게 (슬로우 중)
    const off = this.f2dPos.x;
    const fs = this.fightFishScreen;
    const px = fs ? fs.x : GAME_WIDTH / 2, py = fs ? fs.y - 70 : GAME_HEIGHT / 2 - 40;
    const pulse = 0.85 + Math.sin(this.time.now / 140) * 0.15;
    if (this.secondWindWarnT > 0) {
      this.dragPromptText.setVisible(false);   // 예고 동안에는 「릴링 유지」를 권하지 않는다
    } else if (Math.abs(off) > 6) {
      this.dragPromptText
        .setText(off > 0 ? '◀ ←키 + 릴링' : '→키 + 릴링 ▶')
        .setPosition(px, py).setScale(pulse).setVisible(true);
    } else {
      this.dragPromptText.setText('▲ 릴링 유지').setPosition(px, py).setScale(pulse).setVisible(true);
    }

    if (this.distM <= TUNING.fightDist.landRangeM) {
      this.dragInMode = false;
      this.patternText.setVisible(false);
      this.dragPromptText.setVisible(false);
      this.onLanded();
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
  // 배경 레이어 (하늘/수면/수중/해저)
  // ═══════════════════════════════════════════════════
  private buildBackdrop(): void {
    const g = this.add.graphics().setDepth(0);

    // ── 실시간 시간대 × 날씨 반영 (기상청/해양기상 실데이터 캐시) ──
    const hour = kstHour();
    const isNight = hour >= 20 || hour < 5;
    const isDusk = (hour >= 17 && hour < 20) || (hour >= 5 && hour < 7);
    const weather = ExternalDataStore.getWeatherKind(this.cfg.region);
    const gloomy = weather === 'cloudy' || weather === 'rain' || weather === 'shower' || weather === 'sleet';

    // 하늘 팔레트 매트릭스 (위→아래 4밴드)
    let skyBands: number[];
    if (isNight) {
      skyBands = gloomy
        ? [0x05080f, 0x080c16, 0x0b111e, 0x0e1626]
        : [0x040a18, 0x081226, 0x0d1a32, 0x122240];
    } else if (isDusk) {
      skyBands = gloomy
        ? [0x2e2838, 0x453647, 0x5c4452, 0x74525c]
        : [0x3a2650, 0x6f3a5c, 0xc4552e, 0xe8945a];
    } else if (weather === 'fog') {
      skyBands = [0xaab6c0, 0xb4bfc8, 0xbec8d0, 0xc8d1d8];
    } else if (gloomy) {
      skyBands = weather === 'cloudy'
        ? [0x93a4b4, 0x9fb0c0, 0xacbcca, 0xbac8d4]
        : [0x6d7e8f, 0x77889a, 0x8494a4, 0x91a0b0];   // 비/소나기 — 더 낮게 깔린 하늘
    } else {
      skyBands = [0x8fc4e8, 0x9ecfee, 0xb2dcf4, 0xc8e8fa];
    }
    // 하늘 — 4 앵커 색을 skyBands개(기본 12)로 보간해 촘촘하게 (§4 — 띠 도드라짐 완화)
    const skySub = Math.max(4, Math.round(TUNING.view.skyBands));
    for (let i = 0; i < skySub; i++) {
      const seg = (i / (skySub - 1)) * (skyBands.length - 1);
      const a = skyBands[Math.floor(seg)];
      const b = skyBands[Math.min(skyBands.length - 1, Math.ceil(seg))];
      const t2 = seg - Math.floor(seg);
      const r = Math.round(((a >> 16) & 0xff) + ((((b >> 16) & 0xff) - ((a >> 16) & 0xff)) * t2));
      const gg = Math.round(((a >> 8) & 0xff) + ((((b >> 8) & 0xff) - ((a >> 8) & 0xff)) * t2));
      const bl = Math.round((a & 0xff) + (((b & 0xff) - (a & 0xff)) * t2));
      g.fillStyle((r << 16) | (gg << 8) | bl, 1);
      g.fillRect(0, (WATERLINE / skySub) * i, GAME_WIDTH, WATERLINE / skySub + 1);
    }

    // 밤하늘 별 + 달 (맑은 밤에만 선명)
    if (isNight && !gloomy && weather !== 'fog') {
      for (let i = 0; i < 46; i++) {
        const star = this.add.rectangle(
          Math.random() * GAME_WIDTH, Math.random() * (WATERLINE - 60),
          1 + Math.round(Math.random()), 1 + Math.round(Math.random()),
          0xffffff, 0.3 + Math.random() * 0.6,
        ).setDepth(1);
        this.tweens.add({
          targets: star, alpha: 0.1,
          duration: 1200 + Math.random() * 2400, yoyo: true, repeat: -1,
          delay: Math.random() * 2000,
        });
      }
      const moonX = GAME_WIDTH * 0.78, moonY = 66;
      this.add.circle(moonX, moonY, 26, 0xeef2dc, 0.14).setDepth(1);
      this.add.circle(moonX, moonY, 15, 0xeef2dc, 0.95).setDepth(1);
      this.add.circle(moonX + 5, moonY - 3, 12, skyBands[0], 1).setDepth(1);
    } else if (isDusk && !gloomy) {
      // 노을 태양 (수평선에 낮게)
      this.add.circle(GAME_WIDTH * 0.3, WATERLINE - 38, 20, 0xffc46a, 0.9).setDepth(1);
      this.add.circle(GAME_WIDTH * 0.3, WATERLINE - 38, 34, 0xff9a4a, 0.18).setDepth(1);
    } else if (!isNight && !gloomy && weather !== 'fog') {
      // 맑은 낮 태양광
      this.add.circle(GAME_WIDTH * 0.2, 70, 22, 0xfff2c8, 0.55).setDepth(1);
      this.add.circle(GAME_WIDTH * 0.2, 70, 40, 0xfff2c8, 0.14).setDepth(1);
    }

    // 흐림/비 — 낮게 깔린 구름 띠
    if (gloomy && !isNight) {
      for (let i = 0; i < 5; i++) {
        const cw = 220 + Math.random() * 200;
        const cloud = this.add.ellipse(
          Math.random() * GAME_WIDTH, 30 + Math.random() * (WATERLINE * 0.5),
          cw, 34 + Math.random() * 22, 0x5a6a7a, 0.28 + Math.random() * 0.14,
        ).setDepth(1);
        this.tweens.add({
          targets: cloud, x: cloud.x + 120, duration: 24000 + Math.random() * 18000,
          yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        });
      }
    }

    // 수평선 원경 (먼 산/방파제 실루엣 — 안개 시 거의 소실)
    g.fillStyle(isNight ? 0x0a1420 : 0x6f93ad, weather === 'fog' ? 0.15 : 0.55);
    g.fillRect(0, WATERLINE - 26, GAME_WIDTH, 26);

    // 수중 그라데이션 (깊어질수록 어둡게 — 시간대/날씨 밝기 배율)
    const waterDim = isNight ? 0.45 : isDusk ? 0.7 : gloomy ? 0.75 : weather === 'fog' ? 0.85 : 1;
    const depthPx = GAME_HEIGHT - WATERLINE;
    // 반전 그라데이션 (§4) — 상단(먼바다·착수면)이 가장 어둡고/깊게, 하단(근거리·로드
    // 손잡이)이 옅게. 2D로 원근(3D)을 간접 표현: 근거리=얕게 보이는 게 자연스럽다. 14밴드.
    const seaBands = Math.max(4, Math.round(TUNING.view.seaBands));
    const DEEP = { r: 0x07, g: 0x1c, b: 0x33 };      // 상단 — 깊은 먼바다
    const SHALLOW = { r: 0x3a, g: 0x7e, b: 0xa4 };   // 하단 — 옅은 근거리
    for (let i = 0; i < seaBands; i++) {
      const t = i / seaBands;   // 0 상단(깊음) → 1 하단(얕음)
      const r = Math.floor((DEEP.r * (1 - t) + SHALLOW.r * t) * waterDim);
      const gg = Math.floor((DEEP.g * (1 - t) + SHALLOW.g * t) * waterDim);
      const b = Math.floor((DEEP.b * (1 - t) + SHALLOW.b * t) * waterDim);
      g.fillStyle((r << 16) | (gg << 8) | b, 1);
      g.fillRect(0, WATERLINE + (depthPx / seaBands) * i, GAME_WIDTH, depthPx / seaBands + 1);
    }

    // 날씨 파티클 (비/눈/안개 — 화면 전면, 수심 패널(85) 아래)
    if (weather === 'rain' || weather === 'sleet') this.spawnFpRain(70);
    else if (weather === 'shower') this.spawnFpRain(110);
    // 259차 — 수면에 빗방울이 튀고 물결이 번진다(소나기 ×1.8 · 진눈깨비 ×0.6 · 시간당 강수량이 있으면 그만큼)
    const splashKind = weather === 'shower' ? 1.8 : weather === 'sleet' ? 0.6 : weather === 'rain' ? 1 : 0;
    if (splashKind > 0) {
      const mm = ExternalDataStore.getKmaWeather(this.cfg.region)?.rain1hMm;
      const amount = typeof mm === 'number' && mm > 0 ? Phaser.Math.Clamp(0.7 + mm * 0.12, 0.7, 2) : 1;
      this.rainSplash = { g: this.add.graphics().setDepth(22), mult: splashKind * amount, dim: 0.55 + 0.45 * waterDim, acc: 0, list: [] };
    }
    else if (weather === 'snow') this.spawnFpSnow(50);
    else if (weather === 'fog') this.spawnFpFog();

    // 파도 라인 렌더러 (매 프레임 갱신)
    this.waveG = this.add.graphics().setDepth(20);

    // 기포 파티클 (단순 원 상승 트윈 반복)
    for (let i = 0; i < 10; i++) {
      const bx = 80 + Math.random() * (GAME_WIDTH - 160);
      const by = WATERLINE + 60 + Math.random() * (depthPx - 120);
      const bubble = this.add.circle(bx, by, 1.5 + Math.random() * 2, 0xcfeaff, 0.25).setDepth(21);
      this.tweens.add({
        targets: bubble, y: WATERLINE + 8, alpha: 0,
        duration: 5000 + Math.random() * 6000, repeat: -1, delay: Math.random() * 4000,
        onRepeat: () => { bubble.setPosition(80 + Math.random() * (GAME_WIDTH - 160), by); bubble.setAlpha(0.25); },
      });
    }

    // ── 전경: 캐릭터가 서 있는 육지 지형 (지도 기반 — 해저 지형은 표시하지 않음) ──
    this.drawShoreForeground();
  }

  /** 1인칭 빗줄기 (바람 사선 — 수심 패널 아래 depth 70) */
  private spawnFpRain(count: number): void {
    for (let i = 0; i < count; i++) {
      const obj = this.add.rectangle(
        Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, 1.5, 12, 0xcfe0f0, 0.45,
      ).setDepth(70).setAngle(10);
      this.fpRainDrops.push({ obj, speed: 560 + Math.random() * 280 });
    }
  }

  /** 1인칭 눈송이 */
  private spawnFpSnow(count: number): void {
    for (let i = 0; i < count; i++) {
      const obj = this.add.circle(
        Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT,
        1.5 + Math.random() * 1.3, 0xf2f7fc, 0.85,
      ).setDepth(70);
      this.fpSnowFlakes.push({ obj, speed: 50 + Math.random() * 45, sway: Math.random() * Math.PI * 2 });
    }
  }

  /** 1인칭 안개 — 수평선을 지우는 헤이즈 + 드리프트 블롭 */
  private spawnFpFog(): void {
    // 수평선 부근 짙은 헤이즈 띠
    this.add.rectangle(GAME_WIDTH / 2, WATERLINE - 10, GAME_WIDTH, 120, 0xc4ced6, 0.3).setDepth(58);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0xc8d2da, 0.1).setDepth(58);
    for (let i = 0; i < 5; i++) {
      const obj = this.add.ellipse(
        Math.random() * GAME_WIDTH, WATERLINE - 60 + Math.random() * 160,
        360 + Math.random() * 200, 90 + Math.random() * 60,
        0xd0d9e0, 0.1 + Math.random() * 0.08,
      ).setDepth(58);
      this.fpFogBlobs.push({ obj, speed: 5 + Math.random() * 9 });
    }
  }

  /** 1인칭 날씨 파티클 이동 (update 루프) */
  private updateFpWeather(dtSec: number): void {
    for (const d of this.fpRainDrops) {
      d.obj.y += d.speed * dtSec;
      d.obj.x += 70 * dtSec;
      if (d.obj.y > GAME_HEIGHT + 14) { d.obj.y = -14; d.obj.x = Math.random() * GAME_WIDTH; }
      if (d.obj.x > GAME_WIDTH + 8) d.obj.x = -8;
    }
    for (const s of this.fpSnowFlakes) {
      s.obj.y += s.speed * dtSec;
      s.obj.x += Math.sin(this.time.now / 800 + s.sway) * 18 * dtSec;
      if (s.obj.y > GAME_HEIGHT + 6) { s.obj.y = -6; s.obj.x = Math.random() * GAME_WIDTH; }
    }
    for (const f of this.fpFogBlobs) {
      f.obj.x += f.speed * dtSec;
      if (f.obj.x - f.obj.width / 2 > GAME_WIDTH) f.obj.x = -f.obj.width / 2;
    }
    this.updateRainSplash(dtSec);
  }

  /**
   * 259차 — 수면 빗방울. 떨어진 자리에 물방울 두세 알이 0.2초 튀어 오르고, 원근에 맞춘 납작한 고리가 번지며 옅어진다.
   * 먼바다(수평선 쪽)는 작고 납작하게, 발밑은 크고 둥글게 · 가까운 것은 고리가 두 겹. 수는 `TUNING.view.rainSplashPerSec`.
   * 그래픽 한 장에 매 프레임 다시 그린다(동시에 수십 개 — 상한 220).
   */
  private updateRainSplash(dtSec: number): void {
    const rs = this.rainSplash;
    if (!rs || !rs.g.active) return;
    const top = WATERLINE + 3, bottom = GAME_HEIGHT - 40;
    rs.acc = Math.min(rs.acc + TUNING.view.rainSplashPerSec * rs.mult * dtSec, 12);
    while (rs.acc >= 1 && rs.list.length < 220) {
      rs.acc -= 1;
      const d = Math.random();                     // 0 = 수평선 · 1 = 발밑 — 화면 줄마다 고르게(먼 줄은 넓은 바다가 눌려 촘촘해 보인다)
      const p = 0.18 + 0.82 * d;                   // 원근 배율
      const nDrops = d > 0.3 ? 2 + Math.floor(Math.random() * 2) : 0;
      rs.list.push({
        x: Math.random() * GAME_WIDTH, y: top + (bottom - top) * d, d, p, age: 0,
        life: 0.4 + 0.45 * p, r: Math.max(1.5, TUNING.view.rainRippleMaxPx * p),
        drops: Array.from({ length: nDrops }, () => ({ vx: (Math.random() * 2 - 1) * 40 * p, vy: -(50 + Math.random() * 60) * p })),
      });
    }
    const g = rs.g;
    g.clear();
    rs.list = rs.list.filter((sp) => (sp.age += dtSec) < sp.life);
    for (const sp of rs.list) {
      const k = sp.age / sp.life;
      const flat = 0.16 + 0.3 * sp.d;               // 고리 납작함(높이 / 너비) — 먼 곳일수록 납작
      const x = Math.round(sp.x), y = Math.round(sp.y);
      const r = 1 + (sp.r - 1) * (1 - (1 - k) * (1 - k));
      g.lineStyle(1, 0xe2f2fb, (1 - k) * 0.6 * rs.dim);
      g.strokeEllipse(x, y, r * 2, Math.max(1, r * 2 * flat));
      if (sp.p > 0.5 && k > 0.3) {                 // 가까운 것은 안쪽 고리가 한 겹 더
        const k2 = (k - 0.3) / 0.7;
        const r2 = 1 + (sp.r * 0.55 - 1) * k2;
        g.lineStyle(1, 0xe2f2fb, (1 - k2) * 0.4 * rs.dim);
        g.strokeEllipse(x, y, r2 * 2, Math.max(1, r2 * 2 * flat));
      }
      if (sp.age < 0.07) { g.fillStyle(0xf2faff, 0.85 * rs.dim); g.fillRect(x - 1, y - 1, 2, 2); }   // 닿는 순간 반짝
      if (sp.age < 0.22 && sp.drops.length) {
        g.fillStyle(0xeaf6ff, (1 - sp.age / 0.22) * 0.9 * rs.dim);
        const sz = sp.p > 0.65 ? 2 : 1;
        for (const dr of sp.drops) {
          const px = sp.x + dr.vx * sp.age, py = sp.y + dr.vy * sp.age + 350 * sp.p * sp.age * sp.age;
          g.fillRect(Math.round(px), Math.round(py), sz, sz);
        }
      }
    }
  }

  /** 화면 최하단 육지 전경 (모래/잔디/자갈 — 캐스팅한 지점의 지형) */
  private drawShoreForeground(): void {
    const kind = this.cfg.shoreKind ?? 'gravel';
    const h = 64;
    const y0 = GAME_HEIGHT - h;
    const g = this.add.graphics().setDepth(55);

    const palette: Record<string, { base: number; dark: number; speck: number }> = {
      sand:   { base: 0xd9c99b, dark: 0xc4b285, speck: 0xf0e4bf },
      grass:  { base: 0x6f9a4c, dark: 0x5d8340, speck: 0x8ab364 },
      gravel: { base: 0x8b8577, dark: 0x736e60, speck: 0xa8a292 },
    };
    const p = palette[kind];

    // 물가 경계 (젖은 띠)
    g.fillStyle(p.dark, 1);
    g.fillRect(0, y0 - 6, GAME_WIDTH, 6);
    // 본체
    g.fillStyle(p.base, 1);
    g.fillRect(0, y0, GAME_WIDTH, h);
    // 도트 질감 (자갈 알갱이/모래 반점/풀잎)
    for (let i = 0; i < 140; i++) {
      const sx = Math.random() * GAME_WIDTH;
      const sy = y0 + 4 + Math.random() * (h - 8);
      if (kind === 'gravel') {
        g.fillStyle(Math.random() < 0.5 ? p.dark : p.speck, 1);
        g.fillEllipse(sx, sy, 5 + Math.random() * 6, 3 + Math.random() * 4);
      } else if (kind === 'grass') {
        g.fillStyle(p.speck, 0.9);
        g.fillRect(sx, sy, 2, 4 + Math.random() * 3);
      } else {
        g.fillStyle(Math.random() < 0.5 ? p.dark : p.speck, 0.8);
        g.fillRect(sx, sy, 2, 2);
      }
    }
  }

  /**
   * 회수 세트 컨테이너 생성 — 세트 내용은 setG(로컬 좌표)에 매 프레임 재드로우하고,
   * 컨테이너의 pos/scale/alpha만 retrieveT 매핑으로 구동한다 (A-2).
   */
  private buildRetrieveGroup(): void {
    this.setG = this.add.graphics();
    this.retrieveGroup = this.add.container(GAME_WIDTH / 2, WATERLINE, [this.setG]).setDepth(35);
  }

  /**
   * 구멍찌 드로잉 (주황 몸통 + 스템 + 수면 경계 얇은 밴드) — 세트 로컬/파이트 절대 좌표 공용.
   * 흰 몸통은 제거 — 수중찌처럼 붙어 보이던 문제 (스펙 §3, 수중찌는 drawSubFloatShape로 분리).
   */
  private drawFloatShape(g: Phaser.GameObjects.Graphics, x: number, y: number, scale: number, alpha: number): void {
    g.fillStyle(0x222222, alpha);
    g.fillRect(x - 1 * scale, y - 16 * scale, 2 * scale, 8 * scale);
    g.fillStyle(0xff6a2a, alpha);
    g.fillEllipse(x, y - 4 * scale, 10 * scale, 13 * scale);
    g.fillStyle(0xfff4e0, alpha * 0.9);
    g.fillRect(x - 4.5 * scale, y + 3 * scale, 9 * scale, 2.6 * scale);
  }

  /** 수중찌 드로잉 (흰 구슬) — 드리프트·파이트 내내 잠겨 숨겨져 있다가 회수 후반에만 등장 */
  private drawSubFloatShape(g: Phaser.GameObjects.Graphics, x: number, y: number, scale: number, alpha: number): void {
    g.fillStyle(0xffffff, alpha);
    g.fillEllipse(x, y, 8 * scale, 10 * scale);
    g.lineStyle(1, 0xb8c4cc, alpha * 0.8);
    g.strokeEllipse(x, y, 8 * scale, 10 * scale);
  }

  // ═══════════════════════════════════════════════════
  // UI (게이지/쿨러/버튼)
  // ═══════════════════════════════════════════════════
  private buildUi(): void {
    this.uiG = this.add.graphics().setDepth(80);
    // 좌측 하단 수평뷰(top-down plan) — 정보 텍스트는 좌상단 (v2.1 재배치)
    this.planG = this.add.graphics().setDepth(80);
    tagUiRect(this.planG, 'fp.planView', PLAN_X, PLAN_Y, PLAN_W, PLAN_H);   // 199차 — 겹침 감사
    this.add.text(24, 413, '수평뷰 (위에서 본 평면)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#7a98ac', fontStyle: 'bold',
    }).setDepth(81);

    this.stateText = this.add.text(GAME_WIDTH / 2, 16, this.driftHintText(), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#e8f4fd', fontStyle: 'bold',
      backgroundColor: '#0a1628cc', padding: { x: 12, y: 5 },
    }).setOrigin(0.5, 0).setDepth(90);

    // 257차 — 떠오르는 안내는 바탕 상자 없이 흰 테 글자(R14)
    this.responseText = this.add.text(GAME_WIDTH / 2, 96, '', worldLabelStyle(13)).setOrigin(0.5).setDepth(105).setVisible(false);
    this.slackWarnText = this.add.text(GAME_WIDTH / 2, 112, '', worldLabelStyle(12, { ink: WORLD_LABEL_WARN })).setOrigin(0.5, 0).setDepth(105).setVisible(false);
    // 끌어오기 방향 안내 — 물고기 위에 큰 화살표 (좌하단 수평뷰가 안 보인다는 피드백 116차 ①)
    this.dragPromptText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2, '', {
      // 132차 — 34px는 화면 한가운데를 덮어 채비·물고기를 가렸다(실캡처). 안내는 작게.
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '20px', color: '#ffe28a', fontStyle: 'bold',
      stroke: '#0a1628', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(112).setVisible(false);
    this.patternText = this.add.text(GAME_WIDTH / 2, 120, '', worldLabelStyle(17, { ink: WORLD_LABEL_WARN })).setOrigin(0.5).setDepth(90).setVisible(false);

    this.probText = this.add.text(20, 96, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#9fd0e4', lineSpacing: 5,
      backgroundColor: '#0a162899', padding: { x: 8, y: 6 },
    }).setDepth(90);

    // 수면 거리 + 조류 존 (반탄류에서는 가만히 있어도 거리가 조금씩 늘어난다)
    this.distText = this.add.text(GAME_WIDTH - 18, 38,
      `수면 거리 ${this.cfg.castDistanceM.toFixed(1)}m`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#eaf6ff', fontStyle: 'bold',
        backgroundColor: '#0a162899', padding: { x: 8, y: 4 },
      }).setOrigin(1, 1).setDepth(90);

    // 수심 패널 제목 + 실시간 수치 (패널 본체는 renderDepthPanel에서 그림)
    // 패널: px = GAME_WIDTH-352, pw 338 (2026-07-20 소폭 축소). 제목은 패널 중앙, 수치는 게이지 박스 우측 열.
    this.add.text(GAME_WIDTH - 352 + 169, 58, '수심 정보', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#7fb8d8', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(91);
    // wordWrap = 게이지 박스 우측 텍스트 열 폭 (텍스트 x=1152 → 패널 우측 DP_X+DP_W=1266).
    // 라인각 등 긴 행이 패널 밖으로 넘치지 않게 열 안에서 줄바꿈 (텍스트 전수조사 규칙).
    this.depthValsText = this.add.text(GAME_WIDTH - 352 + 224, 112, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#d0e8f5', lineSpacing: 11,
      wordWrap: { width: DP_X + DP_W - (GAME_WIDTH - 352 + 224) - 6 },
    }).setDepth(91);

    // ── 쿨러 (중앙 하단 — 어획 보관함 / 밑밥 보관함 2분할) ──
    this.buildCooler();

    // ── 그만하기 버튼 (로드 반대편 하단 — 릴이 가려지지 않도록) ──
    const exitX = this.rodSide === 'right' ? 92 : GAME_WIDTH - 92;
    const exitBtn = this.add.container(exitX, GAME_HEIGHT - 44).setDepth(95);
    const ebg = this.add.graphics();
    ebg.fillStyle(0x3a2020, 0.95);
    ebg.fillRoundedRect(-72, -20, 144, 40, 6);
    ebg.lineStyle(2, 0x8a4a4a, 1);
    ebg.strokeRoundedRect(-72, -20, 144, 40, 6);
    const etxt = this.add.text(0, 0, '그만하기', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#ffb0a0', fontStyle: 'bold',
    }).setOrigin(0.5);
    const ehit = this.add.rectangle(0, 0, 144, 40, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    ehit.on('pointerover', () => etxt.setColor('#ffffff'));
    ehit.on('pointerout', () => etxt.setColor('#ffb0a0'));
    ehit.on('pointerdown', () => this.exitToField());
    exitBtn.add([ebg, etxt, ehit]);
    applyScreenFixed(exitBtn);
  }

  /** 낚시용 쿨러 — 좌: 어창(클릭 시 3x3 팝업) / 우: 밑밥 게이지 (2026-07-20 확장) */
  private buildCooler(): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT - 58;
    const cooler = this.add.container(cx, cy).setDepth(92);

    const g = this.add.graphics();
    // 몸통 (좌우 340px — 어창/밑밥 2분할)
    g.fillStyle(0x2664a0, 1);
    g.fillRoundedRect(-170, -34, 340, 62, 8);
    // 뚜껑
    g.fillStyle(0x3a7cc0, 1);
    g.fillRoundedRect(-174, -44, 348, 18, 6);
    g.lineStyle(2, 0x143a5e, 1);
    g.strokeRoundedRect(-170, -34, 340, 62, 8);
    g.strokeRoundedRect(-174, -44, 348, 18, 6);
    // 중앙 분리선 (2분할)
    g.lineStyle(2, 0x143a5e, 0.9);
    g.lineBetween(0, -26, 0, 24);
    // 손잡이
    g.lineStyle(3, 0x143a5e, 1);
    g.strokeRoundedRect(-24, -52, 48, 10, 4);
    cooler.add(g);

    const catchLbl = this.add.text(-85, -22, '어창', {   // 199차 — '(클릭해서 열기)' 안내 글 삭제(R11)
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#cfe8ff', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.coolerCatchText = this.add.text(-85, 2, '0마리', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#ffe28a', fontStyle: 'bold',
    }).setOrigin(0.5);

    const chumLbl = this.add.text(85, -22, '밑밥 (C)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#cfe8ff', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.coolerChumText = this.add.text(85, 2, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#ffe28a', fontStyle: 'bold',
    }).setOrigin(0.5);
    cooler.add([catchLbl, this.coolerCatchText, chumLbl, this.coolerChumText]);

    // 상호작용: 좌측 = 어창 3x3 팝업 / 우측 = 밑밥 투척
    const catchHit = this.add.rectangle(-85, -6, 166, 54, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    catchHit.on('pointerdown', () => this.openCoolerPanel());
    const chumHit = this.add.rectangle(85, -6, 166, 54, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    chumHit.on('pointerdown', () => this.tossChum());
    cooler.add([catchHit, chumHit]);

    applyScreenFixed(cooler);
    this.refreshCoolerUi();
  }

  private refreshCoolerUi(): void {
    // 쿨러(기타 아이템) 미보유 시 어창/밑밥 기능 비활성 표기
    if (!InventoryStore.hasCooler()) {
      this.coolerCatchText?.setText('쿨러 없음');
      this.coolerChumText?.setText('사용 불가');
      return;
    }
    this.coolerCatchText?.setText(`${CoolerStore.count()} / ${COOLER_CAPACITY}마리`);
    this.coolerChumText?.setText(CoolerStore.chumRemaining > 0 ? `${CoolerStore.chumRemaining} / ${CoolerStore.chumMax}` : '비어있음');
  }

  // ── 어창(쿨러) 3x3 팝업 ─────────────────────────────
  private openCoolerPanel(): void {
    if (this.coolerPanel) return;
    if (!InventoryStore.hasCooler()) {
      this.flashState('쿨러가 없습니다 — 기타 아이템에 쿨러(아이스박스)가 필요합니다');
      return;
    }
    const panel = new CoolerPanel(this, {
      // 1인칭 낚시는 항상 물가 — 해수 넣기 상시 가능
      isNearSea: () => true,
      onChanged: () => this.refreshCoolerUi(),
      onClose: () => this.closeCoolerPanel(),
    });
    this.add.existing(panel);
    this.coolerPanel = panel;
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
  // 밑밥 투척 (Phase 1)
  // ═══════════════════════════════════════════════════
  private tossChum(): void {
    if (this.fpState === 'fighting' || this.coolerPanel) return;
    // 밑밥 통은 쿨러(기타 아이템)에 딸린 기능 — 쿨러가 없으면 사용 불가
    if (!InventoryStore.hasCooler()) {
      this.flashState('쿨러가 없어 밑밥을 쓸 수 없습니다 — 기타 아이템에 쿨러가 필요합니다');
      return;
    }
    // 최초 사용 시 밑밥 가이드 1회 자동 표시 (세이브 플래그 — 구 chumGuideSeen 호환)
    if (!GameState.getFlag('guideSeen.chum') && !GameState.getFlag('chumGuideSeen')) {
      this.openTutorial('chum');
      return;
    }
    // 배합 밑밥 1회 25 소모 (U 밑밥 품질 탭에서 배합 — 추후 능력치로 소모량 감소 예정)
    GameState.addProficiency('chum');   // 140차 — 밑밥 감각 숙련(던진 만큼)
    if (!CoolerStore.consumeChumThrow()) {
      playSfx('deny');
      this.flashState('밑밥이 비어 있습니다 — 탑다운 U 밑밥 품질에서 배합하세요');
      this.refreshCoolerUi();
      return;
    }
    // 선택 투척점(커서 X 최근접 스냅)에 착수 — 착수 D = 현재 미끼 거리(distM).
    // 이후 stepChum이 침강 + 조류 (x, d) 드리프트를 한 시뮬로 구동한다 (B-2).
    const xs = this.chumSnapXs();
    const x = xs[this.chumThrowIdx] ?? this.rig.floatX;
    // 배합 재료 → 밑밥 종류 (파우더=느림·넓음·조류↑ / 압맥=범용 / 경단=빠름·정밀)
    this.chumParcels.push(createChumParcel(x, this.distM, CoolerStore.chumTypeKey()));
    playSfx('chum');
    // 205차 — 물이 약할 때(물돌이·끝물) 던진 밑밥은 발밑에 쌓였다가 흐름이 붙으면 띠로 풀린다
    const tnChum = this.tideNow();
    if (tnChum) this.chumBank = chumBankDeposit(this.chumBank, tnChum.state.phase);
    this.refreshCoolerUi();

    // 착수 파문 (정면 뷰 — 투척점 거리의 수면 원근 Y)
    const sx = this.screenX(x);
    const sy = this.surfaceYAt(this.distM);
    const rip = this.add.circle(sx, sy + 2, 4, 0x000000, 0).setStrokeStyle(1.5, 0xeaf6ff, 0.8).setDepth(34);
    this.tweens.add({ targets: rip, scale: 3, alpha: 0, duration: 700, onComplete: () => rip.destroy() });

    this.flashState('밑밥 투척! 예측 궤적과 동조율을 확인하세요');
  }

  /** 밑밥 투척점 스냅 X 좌표 (world m) — 화면 중앙 기준 좌우 등간격 행 */
  private chumSnapXs(): number[] {
    const n = Math.max(3, Math.round(TUNING.chumThrow.pointCount));
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      xs.push(this.viewCenterX + (i - (n - 1) / 2) * CHUM_THROW_SPACING_M);
    }
    return xs;
  }

  // ═══════════════════════════════════════════════════
  // 좌표 변환
  // ═══════════════════════════════════════════════════
  private screenX(worldX: number): number {
    return GAME_WIDTH / 2 + (worldX - this.viewCenterX) * PX_PER_M_X;
  }

  /** 회수 진행도 — retrieveT = 1 − clamp(distM / castDist) */
  private retrieveT(distM = this.distM): number {
    return 1 - Phaser.Math.Clamp(distM / Math.max(1, this.cfg.castDistanceM), 0, 1);
  }

  /** 회수 수렴 앵커 Y — TUNING.retrieve.anchorYRatio (dev 패널 라이브 튜닝) */
  private retrieveAnchorY(): number {
    return GAME_HEIGHT * TUNING.retrieve.anchorYRatio;
  }

  /**
   * 수면 거리 → 수면 스크린 Y (회수 매핑 A-1).
   * 착수(원거리) = 수평선 부근 / 릴링으로 distM이 줄수록 easeOutCubic으로
   * 중앙~하단 중간 앵커(retrieveAnchorY)까지 내려온다.
   */
  private surfaceYAt(distM: number): number {
    const p = Phaser.Math.Easing.Cubic.Out(this.retrieveT(distM));
    return Phaser.Math.Linear(WATERLINE + 4, this.retrieveAnchorY(), p);
  }

  /** 수심 z → 스크린 Y — 기준 수면(surfY) 아래. 멀수록 수심 표현을 압축(원근). */
  private depthY(z: number, surfY = this.surfaceYAt(this.distM)): number {
    const near = Phaser.Math.Clamp(
      (surfY - (WATERLINE + 4)) / Math.max(1, this.retrieveAnchorY() - WATERLINE - 4), 0, 1);
    return surfY + z * this.pxPerMZ * (0.5 + 0.5 * near);
  }

  // 여 밭 판정은 해저 지형 프로필(this.seabed.isRockAt(distM))로 일원화 —
  // 측면 X 해시 방식(구 isReefAt)은 제거됨 (2026-07-20, Q3).

  // ═══════════════════════════════════════════════════
  // 메인 업데이트 루프
  // ═══════════════════════════════════════════════════
  update(_time: number, deltaMs: number): void {
    let dt = Math.min(0.05, deltaMs / 1000);
    LedgerStore.playTick(deltaMs);   // 211차 — 하루 기록 놀던 시간
    GameState.noteAwake(deltaMs);   // 213차 — 잠 가부(깨어 논 시간)
    pumpTitleBanners(this);   // 203차 — 숨은 업적 달성 배너(들어뽕 · 줄 터짐 · 방생 …)
    // 204차 — 「물때 감각」: 파이팅 중엔 미뤘다가 끝나면 띄운다(패턴 경고 자리와 겹치지 않게)
    pumpTideFlow(this, { toastY: 60, hold: this.fpState === 'fighting' });
    pumpMillReady(this, { toastY: 84, hold: this.fpState === 'fighting' });   // 285차 — 방앗간 「다 됐다」
    // 제압 후 끌어오기(dragIn)는 슬로우 — 연출이 너무 빨라 방향 대응을 못 따라간다는 피드백(116차 ①)
    if (this.dragInMode) dt *= TUNING.fightPhys.dragInTimeScale;

    // 실시간 날씨 파티클 (비/눈/안개)
    this.updateFpWeather(dt);

    // 도우미/밑밥 가이드 열람 중 — 낚시 진행(조류/침강/입질/파이팅)만 일시정지.
    // 실시간 시계·날씨 연출은 계속되고, 가이드를 닫는 순간부터 액션이 재개된다.
    if (this.guideHub) return;

    // 생존 지표 드레인 (125차) — 1인칭 낚시 중에는 서 있는 상태(idle).
    // 가이드 열람(위 return) 중에는 진행하지 않는다 = 활동 시간만 계산.
    const vit = GameState.tickVitals(deltaMs, 'idle');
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
    this.drawDragKnobHud();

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
      if (this.prevZone !== null && this.fpState === 'drift') {
        this.showZoneToast(influence.zone, influence.label);
      }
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
      this.dragPrev = this.fpState === 'drift' ? { x: this.rig.baitX, d: this.distM } : null;
      if (this.snagStuck) {
        // 걸린 채비는 그 자리에 박혀 있다 — 조류가 거리를 밀지 못한다
      } else if (this.sinkerAnchored()) {
        // 207차 — 바닥에 안착한 봉돌은 물살에 밀리지 않는다(구르지 않는 한). 파도에 밀리면 발 앞으로 끌려온다.
        this.distM = Math.max(0.3, this.distM - this.sinkerHold.shorewardMps * dt);
      } else {
        this.distM = Math.max(0.3, this.distM + influence.force.y * curK * dt);
      }
    }

    // 조류 벡터 (존별 X 유속 + 완만한 요동) — 결과 상태에서는 0 (채비 횡 드리프트 정지)
    const tide: TideVector = landed ? { x: 0, y: 0 } : {
      x: influence.force.x * (0.85 + 0.15 * Math.sin(this.time.now / 6000)),
      y: 0,
    };

    if (this.fpState === 'drift') this.updateDrift(dt, tide, influence);
    else if (this.fpState === 'fighting') this.updateFighting(dt, tide);
    const canPark = this.canPark();
    this.parkBtn?.setVisible(canPark);
    // 207차 — 단추가 처음 보이는 순간 말풍선으로 한 번 짚는다(창에 설명 문구를 두지 않는다 — R11)
    if (canPark && !this.parkTourAsked && this.parkBtn) {
      this.parkTourAsked = true;
      const b = this.parkBtn;
      maybeStartTour(this, () => ({
        id: 'rod_holder',
        steps: [{
          text: '바닥에 닿았다\n거치대에 걸어 둘 수 있다',
          target: () => new Phaser.Geom.Rectangle(b.x - 72, b.y - 20, 144, 40),
        }],
        alive: () => this.fpState === 'drift' && b.visible,
      }));
    }

    // 371(6) 처음 물에 섰을 때 한 번 — 릴 앞 드랙 노브(휠) · 베일(R)을 짚는다(R15 가리킴 · 글 나열 없이)
    if (this.fpState === 'drift' && this.reelKnobPos && InventoryStore.reelSpec && !this.dragTourAsked) {
      this.dragTourAsked = true;
      const knob = (): Phaser.Geom.Rectangle | null => this.reelKnobPos ? new Phaser.Geom.Rectangle(this.reelKnobPos.x - 18, this.reelKnobPos.y - 18, 36, 36) : null;
      const bait = InventoryStore.reelSpec.kind === 'bait';
      maybeStartTour(this, () => ({
        id: 'reel_drag',
        steps: [
          // 직접 해 보기(passive — 화면을 막지 않는다): 휠을 한 칸 돌리면 다음 · 열린 베일을 닫으면(R · 감기) 끝
          { text: '드랙\n휠', target: knob, passive: true, onEnter: () => { this.dragHudUntil = this.time.now + 4000; this.wheelTurns = 0; }, wait: () => this.wheelTurns > 0 },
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
    this.renderChumLayer();
    this.renderChumSideViews();
    this.renderWater(dt);
    this.renderFoam(influence);
    this.renderRigVisuals();
    this.renderPlanView();
    this.renderRod();
    this.refreshSpoolState();
    this.renderTensionVignette();
    this.distText?.setText(`수면 거리 ${this.distM.toFixed(1)}m · ${influence.label}`);
  }

  /** 텐션 위험 비네트 — 파이팅 중 텐션 85+ 시 화면 테두리 붉은 펄스 */
  private renderTensionVignette(): void {
    const g = this.vignetteG;
    g.clear();
    if (this.fpState !== 'fighting' || !this.fight) return;
    const tension = this.fight.tension;
    if (tension <= 82) return;
    const danger = Math.min(1, (tension - 82) / 18);
    const pulse = 0.55 + 0.45 * Math.sin(this.time.now / 110);
    const alpha = 0.16 * danger * pulse + 0.06 * danger;
    const t = 26 + danger * 18;   // 테두리 두께
    g.fillStyle(cv(0xff3a2a), alpha);
    g.fillRect(0, 0, GAME_WIDTH, t);
    g.fillRect(0, GAME_HEIGHT - t, GAME_WIDTH, t);
    g.fillRect(0, t, t, GAME_HEIGHT - t * 2);
    g.fillRect(GAME_WIDTH - t, t, t, GAME_HEIGHT - t * 2);
    // 251차 — 「모양으로도 표시」: 붉은 테두리가 거의 안 보이는 눈(제1색각)을 위해 흰 선이 함께 맥박친다
    if (shapeCuesOn()) {
      g.lineStyle(3, 0xffffff, 0.25 + 0.5 * danger * pulse);
      g.strokeRect(t - 2, t - 2, GAME_WIDTH - (t - 2) * 2, GAME_HEIGHT - (t - 2) * 2);
    }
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
    this.rodBendDeg = 0;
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

  /** 조경지대 포말 이펙트 — Hit Zone에 있을 때 찌 주변 수면에 거품 띠 */
  private renderFoam(influence: TidalInfluence): void {
    const inRip = influence.zone === 'rip';
    if (inRip && this.foamParticles.length < 14 && Math.random() < 0.3) {
      // 찌 실제 화면 위치 부근에 좁게 뭉쳐 생성 (수면 전역 띠가 아니라 찌 반탄류 표현, §3)
      const fx = this.groupTopWorld.x + (Math.random() - 0.5) * TUNING.foam.spreadPx;
      const fy = this.surfaceYAt(this.distM) + (Math.random() - 0.5) * 5;
      const foam = this.add.circle(fx, fy, 1.5 + Math.random() * 2.5, 0xffffff, 0.5).setDepth(22);
      this.foamParticles.push(foam);
      this.tweens.add({
        targets: foam, alpha: 0, scale: 1.8, duration: 1400 + Math.random() * 900,
        onComplete: () => {
          foam.destroy();
          this.foamParticles = this.foamParticles.filter((f) => f !== foam);
        },
      });
    }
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

  private updateDrift(dt: number, tide: TideVector, influence: TidalInfluence): void {
    this.soakSec += dt;
    // 207차 — 걸린 채 멈춘 상태: 물리 대신 「살짝 잠긴 찌 · 휜 초릿대」만 그린다(입질도 없다)
    // 대처 창을 고르는 동안은 채비도 시간도 멈춘다(창 뒤에서 또 걸리거나 입질이 오지 않게)
    if (this.snagChoice) return;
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
        this.rigLineAngleDeg = retrieving0 ? TUNING.sink.reelAngleDeg : 22;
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
          this.rigLineAngleDeg = TUNING.sink.reelAngleDeg;
        } else if (sr.swept) {
          // 조류 못 뚫음(스윕) → 침강이 거의 멎고(잔류 `residualSweptMps`) 조류 방향(하류)으로 쓸린다.
          // 301차 — **떠오르지 않는다**(사용자 「3g 봉돌도 물에 던지면 잠길 수밖에 … 무게는 침강 속도를 가를 뿐, 가볍다고 채비가 부상하는 건 말이 안 됨」).
          //   구 코드는 0.5m/s로 표층 0.2m까지 끌어올렸다 — 조류가 스윕각(72°) 경계에서 흔들리면 가라앉다 떠오르다를 반복해
          //   HUD 수심이 중간중간 위로 튀었다(리포트 「채비침강이 중간중간에 위로 떠오름」). 물에 없는 부력이라 뺐다.
          this.rig.baitZ = Math.min(bottom, this.rig.baitZ + sr.sinkRateMps * dt);
          const sweptDx = tide.x * TUNING.sink.sweptDriftK * dt;
          this.rig.floatX += sweptDx; this.rig.baitX += sweptDx;
          this.rig.settled = this.rig.baitZ >= bottom - 0.05;
          this.rigLineAngleDeg = sr.lineAngleDeg;
        } else {
          // 임계 뚫음 → 종단속도 포화 침강 (초과 무게↑ = 빠름)
          this.rig.baitZ = Math.min(bottom, this.rig.baitZ + sr.sinkRateMps * dt);
          this.rig.settled = this.rig.baitZ >= bottom - 0.05;
          this.rigLineAngleDeg = sr.lineAngleDeg;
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
    if (retrieving) {
      const p = this.input.activePointer;
      const side = p.x < GAME_WIDTH / 2 ? -1 : 1;   // 좌측 화면 릴링 = 좌로 당김
      const cross = this.tidal.crossSpeedNow(kstHour());   // 288차 — 기기 시간대가 아니라 KST
      // 조류 순방향 릴링은 빠르고, 역방향은 저항으로 느리다 (대신 입질 유도 리액션)
      const withCurrent = Math.sign(cross) === side;
      const reelMps = 1.7 * (withCurrent ? 1.4 : 0.65);
      frameReelMps = reelMps;
      this.tickReelSound(dt, reelMps, 0.05);   // 211차 — 빈 채비 감는 딸깍(가볍고 빠르다)
      this.distM = Math.max(0, this.distM - reelMps * dt);
      this.rig.floatX += side * (withCurrent ? 0.9 : 0.45) * dt;
      this.rig.baitX += side * (withCurrent ? 0.9 : 0.45) * dt;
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
      if (!withCurrent && Math.random() < dt * 0.5) this.biteEngine.triggerReactionLift();

      // ── 채비 회수: 플레이어 발앞(0.5m)까지 다 감으면 회수 → 탑다운 복귀 (모든 조법 공통) ──
      if (this.distM <= 0.5) {
        this.retrieveRig();
        return;
      }
    } else if (this.rigPose === 'retrieve') {
      this.rigPose = 'idle';
    }

    // ── Task 7 §1/§2: ←/→ = 채비 횡 이동 (조류 방향·세기 연동. 정면뷰·수평뷰에만 영향) ──
    // 순류=크게 흘러가고, 역강류=막힘(제자리)이며 릴링 병행 시에만 조금씩 거슬러 이동한다.
    const moveDir: -1 | 1 | 0 = this.steerLeftKey?.isDown ? -1 : this.steerRightKey?.isDown ? 1 : 0;
    if (moveDir !== 0) {
      const rate = this.lateralMoveRate(moveDir, tide.x, retrieving);
      const dx = moveDir * rate * dt;
      // 역류를 거스르는 방향이면 이번 프레임 자연 조류 드리프트를 상쇄 → 흐름만 멈추고 제자리
      const against = Math.sign(tide.x) === -moveDir && Math.abs(tide.x) >= TUNING.castMove.stillCur;
      if (against) this.rig.floatX -= tide.x * lt.driftBrake * dt;
      if (this.surfMode || this.lureMode) {
        // 찌 없음 — 원줄과 직결: 터미널(찌 없이 봉돌/루어)을 직접 이동 (§2-2)
        this.rig.floatX += dx; this.rig.baitX += dx;
      } else {
        // 찌 채비 — 찌(floatX)가 선행 이동, 속채비(baitX)는 stepUnderwater 추종으로 뒤따름 (§2-1)
        this.rig.floatX += dx;
      }
      // 위치 이동은 루어 액션이 아니므로 rigPose(→lureActionMult)를 건드리지 않는다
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
    const dragM = holding || !this.dragPrev ? 0 : Math.hypot(this.rig.baitX - this.dragPrev.x, this.distM - this.dragPrev.d);
    this.snagHazardNow = snagHazardPerM(snagGeom);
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
      baseProbPerSec: 0.035 * baitAffinity * indexModifier * this.presenceRate * influence.biteMult * this.lureActionMult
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
    this.rodBendDeg = seq.bendAngleDeg;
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
    if (seq.activeStage === 3) this.floatSubmerged = true;
    // 단계 진입 순간 1회 이펙트 (파문/느낌표/쉐이크 — 강도별)
    if (seq.activeStage !== this.prevStage) {
      if (seq.activeStage !== null) this.playStageEffect(seq.activeStage);
      // 첫 입질(1단계) 진입 순간 — 게임을 멈추고 "입질 읽기 · 챔질 타이밍" 튜토리얼 (116차 ② —
      //   챔질한 뒤에 타이밍 설명이 뜨던 것을 **입질 시작 시점**으로)
      if (seq.activeStage !== null && this.prevStage === null && !GameState.getFlag('guideSeen.bite')) {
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
      this.floatSubmerged = false;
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
    const moving = dragM / Math.max(dt, 1e-3) >= TUNING.snag.dragMinMps;
    this.renderGauges(tick.probPerSec, sync, inReef, hold,
      moving ? Math.min(1, this.snagHazardNow / Math.max(1e-6, TUNING.snag.dragHazardPerM)) : 0, tick.actionTimeLeft);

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
  private dragPrev: { x: number; d: number } | null = null;
  /** 207차 — 지금 1m 끌릴 때의 밑걸림 위험(게이지 · 거치 스냅샷) */
  private snagHazardNow = 0;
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
  /** 207차 — 「거치하기」 단추(원투 · 봉돌 안착 · 거치대 보유일 때만 보인다) */
  private parkBtn?: Phaser.GameObjects.Container;
  /** 207차 — 거치 말풍선을 이번 캐스팅에 이미 요청했나 */
  private parkTourAsked = false;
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
    if (this.cfg.region === 'hometown') return now.getHours() + now.getMinutes() / 60;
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
      hour: kstHour() + Number(kstParts().mi) / 60,   // 288차 — KST(입질 감사 F13)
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
      this.rodBendDeg = 3 + tug * 2;
    } else {
      // 초릿대 — 일정하게 휜 채(물고기의 떨림 · 리듬이 없다)
      this.floatSinkM = 0;
      this.rodBendDeg = T.stuckBendDeg + Math.sin(t * 0.5) * 0.4;
    }
    this.floatSinkVisM += (this.floatSinkM - this.floatSinkVisM) * Math.min(1, dt * 4);
    const retrieving = this.reeling && !this.bailOpen && this.time.now - this.pointerDownAt > 220;
    if (retrieving || this.hKey?.isDown || this.upKey?.isDown) this.onSnagged();
  }

  /** 거치할 수 있나 — 원투 봉돌이 바닥에 안착 · 입질 · 걸림 없음 · 거치대 보유 */
  private canPark(): boolean {
    return this.fpState === 'drift' && this.surfMode && !this.lureMode && !this.cfg.hole
      && this.rig.settled && !this.snagStuck && !this.snagChoice && !this.biteSeq.active && !this.pendingFish
      // 208차 — 거치대 여러 대: 상한(`maxHolders` 3)과 가진 거치대 수 중 작은 쪽까지
      && !this.guideHub && GameState.parkedRods.length < Math.min(TUNING.rodHolder.maxHolders, InventoryStore.rodHolderCount());
  }

  /**
   * 「거치하기」 단추 — 그만하기 · 도움말(?) 옆 같은 줄(로드 반대편 아래). 조건이 맞을 때만 보인다.
   * 그만하기 위는 수평뷰 판(아래 끝 ≈ 620)과 겹친다 — 같은 줄 안쪽으로 둔다.
   */
  private buildParkButton(): void {
    const x = this.rodSide === 'right' ? 302 : GAME_WIDTH - 302;
    const btn = this.add.container(x, GAME_HEIGHT - 44).setDepth(95).setVisible(false);
    const g = this.add.graphics();
    g.fillStyle(0x1d3a2c, 0.95);
    g.fillRoundedRect(-72, -20, 144, 40, 6);
    g.lineStyle(2, 0x4fae7c, 1);
    g.strokeRoundedRect(-72, -20, 144, 40, 6);
    const txt = this.add.text(0, 0, '거치하기', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#b8f0cf', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.add.rectangle(0, 0, 144, 40, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => txt.setColor('#ffffff'));
    hit.on('pointerout', () => txt.setColor('#b8f0cf'));
    hit.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      this.reeling = false;
      if (this.canPark()) this.parkRod();
    });
    btn.add([g, txt, hit]);
    applyScreenFixed(btn);
    this.parkBtn = btn;
  }

  /**
   * 거치 — 채비를 물속에 둔 채 탑다운으로 나간다. 탑다운이 그 자리에 거치대를 세우고(`fp_park`),
   * 걸어 둔 동안 입질 · 봉돌 굴림을 이어서 굴린다. 채비 소모 · 마모 판정은 하지 않는다(아직 회수 전).
   */
  private parkRod(): void {
    this.fpState = 'result';
    this.parkBtn?.setVisible(false);
    this.registry.set('fp_park', {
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
    });
    this.registry.set('fp_exit_msg', '낚싯대를 거치대에 걸어 두었다');
    this.stateText.setText('낚싯대를 거치대에 걸어 두었다');
    fadeOutThen(this, () => {
      this.scene.stop();
      this.scene.resume('RegionFieldScene');
    }, 240, [2, 12, 24]);
  }

  /** 거치대에서 다시 잡았다 — 걸어 둔 채비 그대로(캐스팅 · 침강 연출 없이) */
  private restoreParked(rig: ParkedRigSnapshot, phase: ParkedRodPhase): void {
    this.distM = rig.distM;
    this.rig.floatX = rig.floatX; this.rig.baitX = rig.baitX; this.rig.baitZ = rig.baitZ;
    this.rig.settled = rig.settled; this.rig.driftSpeed = 0;
    this.spool.lineOutM = Math.max(this.spool.lineOutM, rig.lineOutM);
    this.sinkCameoStart = 0;
    this.viewCenterX = rig.floatX;
    if (phase === 'snagged') {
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

  private parkChipsC?: Phaser.GameObjects.Container;
  private parkToast?: Phaser.GameObjects.Text;
  private parkChipAcc = 0;
  private parkToastUntil = 0;

  /** 평면 판(수평뷰) 바로 위에 한 줄 — 칩 하나 = 거치대 하나(번호 · 초릿대 그림 · 상태 색) */
  private buildParkChips(): void {
    this.parkChipsC = this.add.container(PLAN_X, PLAN_Y - 8 - PARK_CHIP_H).setDepth(40);
    this.parkToast = this.add.text(PLAN_X, PLAN_Y - 8 - PARK_CHIP_H - 6, '', worldLabelStyle(12, { wrap: PLAN_W - 12 })).setOrigin(0, 1)   // 257차.setDepth(40).setVisible(false);
    this.renderParkChips();
  }

  /** 이 맵에 걸어 둔 내 낚싯대 — 칩 · 굴림 대상 */
  private parkedHere(): typeof GameState.parkedRods {
    const key = GameState.parkedRods.find((r) => r.regionId === this.cfg.region)?.mapKey;
    return key ? GameState.parkedRods.filter((r) => r.mapKey === key) : [];
  }

  private renderParkChips(): void {
    const c = this.parkChipsC;
    if (!c) return;
    c.removeAll(true);
    const list = this.parkedHere();
    c.setVisible(list.length > 0);
    const t = this.time.now / 1000;
    list.forEach((r, i) => {
      const x = i * (PARK_CHIP_W + PARK_CHIP_GAP);
      const col = cv(PARK_CHIP_COLOR[r.phase]);
      const blink = (r.phase === 'bite' || r.phase === 'hooked') && Math.sin(t * 8) > 0;
      const bg = this.add.rectangle(x, 0, PARK_CHIP_W, PARK_CHIP_H, blink ? 0x2a1c0a : 0x0a1628, 0.9)
        .setOrigin(0, 0).setStrokeStyle(2, col, 1);
      const g = this.add.graphics();
      // 삼발이 + 초릿대 — 상태만큼 휜다(걸림 크게 · 입질 까딱)
      const bx = x + 12, by = PARK_CHIP_H - 5;
      g.lineStyle(1.5, 0x9aa8b4, 1);
      g.lineBetween(bx, by - 10, bx - 4, by); g.lineBetween(bx, by - 10, bx + 4, by);
      const bend = { waiting: 0, bite: Math.sin(t * 18) * 2, snagged: 4, hooked: 6 + Math.sin(t * 7) * 2, tangled: 2 }[r.phase];
      g.lineStyle(2, 0x3a74aa, 1);
      g.lineBetween(bx - 6, by - 6, bx + 14, by - 18 + bend);
      g.fillStyle(col, 1);
      g.fillRect(bx + 13, by - 19 + bend, 3, 3);
      const n = this.add.text(x + PARK_CHIP_W - 8, PARK_CHIP_H / 2, String(i + 1), {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#e8f4ff', fontStyle: 'bold',
      }).setOrigin(1, 0.5);
      c.add([bg, g, n]);
      // 251차 — 「모양으로도 표시」: 상태 기호(입질 ! · 걸림 !! · 밑걸림 X · 엉킴 물결) — 테 색만으로 가르던 것
      if (shapeCuesOn() && r.phase !== 'waiting') {
        const gx = x + 40, gy = PARK_CHIP_H / 2;
        if (r.phase === 'bite' || r.phase === 'hooked') {
          c.add(this.add.text(gx, gy, r.phase === 'hooked' ? '!!' : '!', {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#ffffff', fontStyle: 'bold',
          }).setOrigin(0.5));
        } else if (r.phase === 'snagged') {
          g.lineStyle(2, 0xffffff, 1);
          g.lineBetween(gx - 4, gy - 4, gx + 4, gy + 4); g.lineBetween(gx + 4, gy - 4, gx - 4, gy + 4);
        } else {
          g.lineStyle(2, 0xffffff, 1);
          g.beginPath(); g.moveTo(gx - 6, gy);
          for (let k = 1; k <= 6; k++) g.lineTo(gx - 6 + k * 2, gy + (k % 2 ? -3 : 3));
          g.strokePath();
        }
      }
    });
  }

  private tickParkedRods(deltaMs: number): void {
    const fn = this.registry.get('rodHolderTick') as
      ((ms: number, tangle: number) => { n: number; event: ParkedRodEvent; msg: string }[]) | undefined;
    if (!fn) return;
    const fighting = this.fpState === 'fighting' && !!this.fight;
    const tangle = fighting && Math.abs(this.fleeLatM) >= TUNING.rodHolder.fightTangleLateralM
      ? TUNING.rodHolder.fightTanglePerSec : 0;
    const evs = fn(deltaMs, tangle);
    if (evs.length && this.parkToast) {
      this.parkToast.setText(evs[evs.length - 1].msg).setVisible(true);
      this.parkToastUntil = this.time.now + 3500;
    }
    if (this.parkToast?.visible && this.time.now > this.parkToastUntil) this.parkToast.setVisible(false);
    this.parkChipAcc += deltaMs;
    if (evs.length || this.parkChipAcc > 120) { this.parkChipAcc = 0; this.renderParkChips(); }
  }

  private onSnagged(): void {
    if (this.snagChoice) return;
    this.snagChoice = true;
    this.reeling = false;
    this.snagStuck = null;
    this.buildDecisionPanel(
      '밑걸림',
      // 확률을 감추면 "왜 잃었는지 모르는" 선택이 된다 — 표를 그대로 보여준다(136차)
      '감아도 줄이 들어오지 않는다 — 바닥에 걸렸다. 어떻게 대처할까?\n\n[끌어당기기] 회수 10% · 미끼만 10% · 바늘+미끼 30% · 전량 50%\n[끊기] 채비 100% 손실 — 절반은 찌·수중찌·도래가 남는다',
      '#ffb26b', undefined,
      [
        {
          label: '로드 위로 끌어당기기', fill: 0x1f4a6a, stroke: 0x5cd0ff, color: '#e8f4fd',
          onClick: () => this.resolveSnag('pull'),
        },
        {
          label: '로드 뒤로 당겨 끊기', fill: 0x5a1f1f, stroke: 0xd06060, color: '#ffd8d8',
          onClick: () => this.resolveSnag('break'),
        },
      ],
    );
  }

  /** 밑걸림 대처 실행 — 확률표(core) → 손실 적용 → 로드 과부하 판정 → 종료 */
  private resolveSnag(kind: 'pull' | 'break'): void {
    this.snagChoice = false;
    const table = kind === 'pull' ? SNAG_PULL_UP : SNAG_BREAK_OFF;
    let row = rollSnagOutcome(table, Math.random());
    // 222차 — 「원줄 절약」: 통째로 뜯길 때 도래 위(찌 · 수중찌 · 도래)를 건질 확률
    if (row.outcome === 'all_lost' && Math.random() < GameState.skillBonus('rig_salvage')) {
      row = SNAG_BREAK_OFF.find((r) => r.outcome === 'below_swivel') ?? row;
    }
    const { lost, label } = this.applySnagLoss(row.outcome, row.labelKo);
    // 273차 — 끌어낸 줄은 바위에 긁혔다(잘려 나간 줄은 applyRigLoss가 새로 묶은 줄로 되돌린다)
    if (kind === 'pull' && (row.outcome === 'all_saved' || row.outcome === 'bait_lost' || row.outcome === 'hook_bait_lost')) this.applySnagPullWear();

    // 로드 과부하 — 라인이 로드 등급보다 **과하게** 강하면 줄이 아니라 대가 먼저 나간다.
    //   (적정 채비를 쓰면 줄이 끊어지며 대를 지킨다 — 채비 매칭을 가르치는 지점)
    const snapped = this.rollRodOverload(kind === 'break' ? 1 : 0.5);

    // 루어는 바위에 찍힌다 — 회수됐어도 흠집이 남는다
    if (this.lureMode && row.outcome !== 'all_lost' && row.outcome !== 'below_swivel') {
      this.rollFault(InventoryStore.rigLure, 'lure_damaged', GEAR_REF_PRICE.lure);
    }

    const lostLine = lost.length > 0 ? `손실: ${lost.join(', ')}` : '손실 없음';
    const rodLine = snapped ? '\n\n[경고] 무리한 힘에 낚싯대 절지가 부러졌습니다 — 수리할 수 없습니다.' : '';
    if (row.outcome === 'all_saved') {
      this.failAndExit('채비를 건졌습니다',
        `${label}\n${lostLine}${rodLine}\n\n여 위를 끌고 오는 동안 걸린다 — 바닥에 멈춰 있는 봉돌은 걸리지 않는다.`);
    } else {
      this.failAndExit('밑걸림', `${label}\n${lostLine}${rodLine}`);
    }
  }

  /**
   * 대처 결과 → 실제 채비 손실. 206차 — 평면 칸 목록 대신 **채비 트리의 어느 아래가 떨어졌는가**(core `planRigLoss`).
   * 남은 재고가 있는 칸은 그대로 다시 달린다(다시 채비하지 않아도 된다).
   * @returns 잃은 것 · 상황에 맞춘 한 줄(세트·루어는 「바늘과 미끼」가 아니다)
   */
  private applySnagLoss(outcome: SnagOutcome, labelKo: string): { lost: string[]; label: string } {
    const plan = InventoryStore.planRigLoss(outcome);
    const lost = InventoryStore.applyRigLoss(plan);
    let label = labelKo;
    if (outcome === 'hook_bait_lost' && plan.scope === 'kit') label = '가지바늘이 뜯겨 나갔다 — 채비 한 벌을 버렸다';
    else if (outcome === 'hook_bait_lost' && plan.scope === 'lure') label = '루어가 바위틈에 박혀 떨어져 나갔다';
    else if (outcome === 'below_swivel' && !InventoryStore.rigSummary().swivelId) label = '목줄 아래가 터졌다 — 원줄 쪽은 남았다';
    return { lost, label };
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

  // ── 파이팅 상태 ──────────────────────────────────────
  /**
   * 랜딩 진행도(0~100) = **거리 진행도** (132차 정합의 핵심).
   * 챔질 순간의 거리에서 발앞(`landRangeM`)까지 좁혀오면 100 — 상단 진행 바 · 수심 패널
   * 거리축 · 수평뷰 마커가 전부 이 한 값에서 나오므로 서로 어긋날 수 없다.
   */
  private landProgress(): number {
    const L = TUNING.fightDist.landRangeM;
    const span = Math.max(0.5, this.hookDistM - L);
    return Phaser.Math.Clamp((1 - (this.distM - L) / span) * 100, 0, 100);
  }

  /** 완전 제압 — 제압도 만렙 또는 피로 SPENT (저항 소멸 → 끌어오기) */
  private isSubdued(st: FightStatus): boolean {
    return st.subdue >= 100 || this.lastFatigue?.phase === 'SPENT';
  }

  /**
   * 릴링 회수 속도 (m/s) — 무게가 클수록 느리게 감긴다.
   * `reelBaseMps × 기어 배율 / (1 + kg × reelWeightK × 감기 부하)`, 완전 제압 시 보너스.
   * 210차 — 기어비 × 스풀 둘레(한 바퀴 회수 길이)가 길수록 빨리 감기지만, 무거운 고기에는 감기 부하가
   *   이득을 깎는다(core `reelRetrieveMps`). 릴이 없으면 기준 릴(배율 1)과 같다.
   */
  private fightReelMps(subdued: boolean): number {
    const D = TUNING.fightDist;
    const kg = (this.hookedFish?.weightG ?? 300) / 1000 * this.schoolMult;   // 195차 — 무리 걸림은 그만큼 무겁다
    const v = reelRetrieveMps(D.reelBaseMps, D.reelMinMps, kg, D.reelWeightK, InventoryStore.reelSpec);
    return v * (subdued ? D.subduedReelMult : 1);
  }

  /**
   * 파이트 3D 운동 — 횡(fleeLatM) · 거리(distM) · 수심(fightDepthNorm/baitZ).
   *
   * **저항은 언제나 플레이어 반대쪽**(사용자 요구 2): 수평면 도주각 `fleePlanAng`은
   * 0(정면으로 멀어짐) 기준 ±`runSpreadDeg` 안에서만 움직이고, 전진 성분은 `max(0, cos)`라
   * 도주가 플레이어 쪽으로 향하는 일이 없다. 수평뷰에서는 왼쪽/가운데 위/오른쪽으로,
   * 수심 패널에서는 (오른쪽이 나이므로) 왼쪽으로 달아나는 것으로 동시에 보인다.
   */
  private stepFightKinematics(dt: number, st: FightStatus, reeling: boolean, spoolOpen = false): void {
    if (!this.hookedFish) return;
    const D = TUNING.fightDist;
    const f = this.hookedFish;
    const subdued = this.isSubdued(st);

    // ① 도주 방향 — 횡이동 패턴은 거의 옆, 그 외는 주기적으로 재추첨되는 러닝 방향
    this.fleeRepickT -= dt;
    if (st.pattern === 'lateral') {
      this.fleePlanAng = Phaser.Math.DegToRad(D.lateralAngDeg) * st.lateralDir;
    } else if (this.fleeRepickT <= 0) {
      this.fleeRepickT = D.runRepickSec;
      this.fleePlanAng = (Math.random() - 0.5) * 2 * Phaser.Math.DegToRad(D.runSpreadDeg);
    }

    // ② 도주 속도 — 체급 × 피로 게이트 × 패턴 × (1 − 제압도). 완전 제압/끌어오기면 0
    const gate = this.lastFatigue?.thrustGate ?? 0.6;
    const patMul = st.pattern === 'dive' ? D.fleeDive
      : st.pattern === 'lateral' ? D.fleeLateral
      : st.pattern === 'jump' ? D.fleeJump : D.fleeIdle;
    const sub01 = Phaser.Math.Clamp(st.subdue / 100, 0, 1);
    // 저항 세기는 **회수 속도 대비 비율** — 생생할수록(gate↑) 제압 전일수록(sub01↓) 크다.
    //   reelCap은 릴링 여부와 무관한 기준값이라, 손을 놓아도 고기는 줄을 끌고 나간다.
    const resist01 = (this.dragInMode || subdued) ? 0 : gate * (1 - sub01 * D.subdueFleeCut);
    const reelCap = this.fightReelMps(false);
    // 133차 — 체형 배수: 방추형(회유어)은 줄을 끌고 나가고, 장어형은 직선 도주력이 약하다
    const formResist = TUNING.fightPhys.form[f.bodyForm ?? fightBodyFormOf(f.speciesId)].resist;
    const resistMps = reelCap * D.resistFrac
      * (D.fleePowerBase + f.powerFactor * this.schoolMult * D.fleePowerGain) * resist01 * patMul * formResist;

    // ③ 거리 = 도주 전진분 − 릴링 회수분 (랜딩의 유일한 시계)
    //    패턴이 진행되는 동안에는 물고기가 줄을 버텨(하한 holdMps) 릴링이 거의 거리를 못 번다 —
    //    이 구간이 "패턴 대응으로 제압도를 쌓는" 상호작용 몫이고, 제압·피로가 오르면 무너진다.
    let reelMps = reeling ? this.fightReelMps(subdued) : 0;
    // 210차 — 릴 드랙이 미끄러지면(요구 장력 > 릴 최대 드랙) 감아도 스풀이 헛돌고, 넘친 만큼 줄이 나간다
    const RF = TUNING.reelFight;
    const slipKg = spoolOpen || subdued || this.dragInMode ? 0 : st.dragSlipKg;
    const slip01 = slipKg > 0 ? Math.min(1, slipKg / Math.max(0.1, st.demandKg + slipKg)) : 0;
    // 371(6) 미끄러지는 동안 감으면 스풀이 헛돌아 거리가 줄지 않고(`slipReelCut` 1) 원줄이 꼬인다(마모)
    if (slipKg > 0 && reeling) {
      reelMps *= 1 - RF.slipReelCut;
      this.lineTwistSec += dt;
      this.bumpLineWear('main', RF.twistWearPerSec * dt);
      if (this.lineTwistSec > 1.2 && this.time.now - this.twistWarnAt > 4000) { this.twistWarnAt = this.time.now; this.flashState('줄이 꼬인다'); }
    } else this.lineTwistSec = Math.max(0, this.lineTwistSec - dt * 0.5);
    const slipOutMps = Math.min(RF.slipMaxMps, slipKg * RF.slipMpsPerKg);
    const holdMps = st.pattern !== 'none'
      ? reelCap * D.patternHoldFrac * resist01 * formResist
        * (D.fleePowerBase + f.powerFactor * this.schoolMult * D.fleePowerGain)
      : 0;
    let fwd = Math.max(holdMps, Math.max(0, Math.cos(this.fleePlanAng)) * resistMps);
    // 136차 — 줄을 내주면 물고기는 제 방향으로 거침없이 달린다(거리 손실 = 줄 주기의 대가)
    if (spoolOpen) fwd *= TUNING.spool.fightRunBonus;
    // 릴링 중에는 도주 전진을 회수 속도 아래로 묶는다 — **감는 동안은 항상 조금씩 가까워진다**.
    //   손을 놓으면(reelMps 0) 상한이 사라져 물고기가 줄을 끌고 나간다.
    if (reeling) fwd = Math.min(fwd, reelMps * D.reelHoldCap);
    this.dragSlipping = slipKg > 0;
    // 211차 — 소리: 감은 만큼 릴 딸깍(핸들 ¼바퀴마다) · 드랙이 풀리면 지지직
    this.tickReelSound(dt, reelMps, st.tension / 100);
    if (slipKg > 0) {
      this.dragZingT -= dt;
      if (this.dragZingT <= 0) { this.dragZingT = 0.14; playDragZing(slip01); }
    }
    // 324차 — 도주만으로는 챔질 거리의 1.6배를 넘지 못한다(옛 규칙 그대로). 드랙이 미끄러져 풀려 나가는 줄은
    //   스풀에 줄이 남아 있는 한 계속 나간다 — 큰 고기에 작은 릴이면 스풀이 바닥난다(`fightSpoolCapM`).
    {
      const softCap = this.hookDistM * 1.6;
      let next = this.distM + (fwd - reelMps) * dt;
      if (next > this.distM) next = Math.max(this.distM, Math.min(next, softCap));
      next += slipOutMps * dt;
      const cap = Math.max(softCap, this.fightSpoolCapM);
      this.distM = Phaser.Math.Clamp(next, D.landRangeM * 0.4, cap);
      // 스풀 끝에서도 계속 끌려 나가면 0.8초 뒤 줄이 다 풀려 끊어진다
      this.spoolOutT = slipOutMps > 0 && this.distM >= cap - 0.05 ? this.spoolOutT + dt : 0;
    }

    // ④ 횡 — 도주 횡분 + 릴링/제압 시 중앙 수렴 (끌려오면 정면으로 정렬)
    this.fleeLatM = Phaser.Math.Clamp(
      this.fleeLatM + Math.sin(this.fleePlanAng) * resistMps * dt, -D.latMaxM, D.latMaxM);
    if ((reeling || subdued) && !spoolOpen) this.fleeLatM *= Math.max(0, 1 - dt * D.latRecenterRate);

    // ⑤ 수심 — 패턴 목표로 추종 후 **실수심(m)** 으로 투영 (수심 패널이 그대로 소비)
    const depthTarget = subdued ? D.depthSubdued
      : st.pattern === 'dive' ? D.depthDive
      : st.pattern === 'jump' ? D.depthJump : D.depthCruise;
    this.fightDepthNorm += (depthTarget - this.fightDepthNorm) * Math.min(1, dt * D.depthRate);
    const bottomNow = this.getBottomDepthAt();
    const targetZ = Phaser.Math.Clamp(this.fightDepthNorm * bottomNow, 0.3, bottomNow);
    this.rig.baitZ += (targetZ - this.rig.baitZ) * Math.min(1, dt * 2.5);
  }

  private updateFighting(dt: number, tide: TideVector = { x: 0, y: 0 }): void {
    if (!this.fight || !this.hookedFish) return;
    this.fightElapsedSec += dt;
    if (this.dragInMode) { this.updateDragIn(dt); return; }

    // ── 136차 줄 주기(R) — 베일을 열면 감을 수 없고, 하중이 실리지 않아 텐션이 급락한다 ──
    const spoolOpen = !!this.bailOpen;

    // 371(6) — 옛 「텐션 70 위 감기 헛돎(무작위)」 · 「88 위에서 0.55초 감으면 줄터짐」을 없앴다.
    //   드랙이 그 일을 한다: 장력이 드랙을 넘으면 스풀이 미끄러져 감아도 거리가 줄지 않고 줄이 꼬인다(아래 `stepFightKinematics`).
    //   줄이 터지는 것은 드랙을 줄보다 세게 잠갔을 때(장력이 줄 세기에 닿음)와 드랙이 못 따라가는 순간 충격뿐이다(core `FightingPhase`).
    const effectiveReeling = this.reeling && !spoolOpen;

    // 로드 스티어 (←/→) — 횡이동 러닝과 같은쪽 = 버티기 / 반대쪽 = 제압 (core 밀당)
    const steerDir: -1 | 0 | 1 = this.steerLeftKey?.isDown ? -1 : this.steerRightKey?.isDown ? 1 : 0;
    // 버티기(홀드) = 방향키 ↑ (구 H → 파이트는 ↑로 통일)
    const fightHolding = this.upKey.isDown;
    // 132차 — 랜딩 진행도 = **거리 진행도**. 화면 상단 진행 바와 수심 패널 거리축,
    //   수평뷰 마커가 전부 이 한 값(distM)에서 나온다(사용자 요구 1·5).
    const landProgress = this.landProgress();
    const st = this.fight.update({
      dtSec: dt, holding: fightHolding, reeling: effectiveReeling, steerDir,
      thrustGate: this.lastFatigue?.thrustGate,   // 직전 틱 피로 게이트 — 지칠수록 요구 장력↓
      landProgress,
      fatigueRatio: this.lastFatigue?.ratio,      // 피로 잔여 → 제압도 기저
      spoolOpen,
      dragKg: this.currentDragKg(),               // 371(6) 릴 노브 드랙(휠 — 싸움 중에도 돌린다)
    });
    this.fightSubdue = st.subdue;
    // 371(6) 첫 싸움에 한 번 — 게이지 위 흰 삼각(드랙) = 장력이 멈추고 줄이 풀리는 자리
    if (!this.dragFightTourAsked && st.lineCapKg > 0) {
      this.dragFightTourAsked = true;
      maybeStartTour(this, () => ({
        id: 'fight_drag',
        steps: [{
          passive: true,   // 싸움을 막지 않는다 — 3.5초 보이고 접힌다
          wait: () => this.time.now - this.fightTourAt > 3500,
          onEnter: () => { this.fightTourAt = this.time.now; },
          text: '드랙\n넘으면 줄이 풀린다',
          target: () => {
            const f = this.fight; if (!f) return null;
            const bw = 420, bx = GAME_WIDTH / 2 - bw / 2;
            const dk = Math.min(1, this.currentDragKg() / Math.max(0.1, lineCapNowKg()));
            return new Phaser.Geom.Rectangle(bx + bw * dk - 14, 54 - 14, 28, 36);
          },
        }],
        alive: () => this.fpState === 'fighting',
      }));
    }
    this.applyFightWear(st.tension / 100, dt);   // 273차 — 한계 근처에서 버틴 시간만큼 줄이 지친다

    // ── 피로 페이즈 갱신 — 장력·릴링·견제가 피로를 누적, 슬랙이면 회복(긴장 유지) ──
    this.lastFatigue = this.fatigue?.update({
      dtSec: dt, reeling: effectiveReeling, holding: fightHolding,
      tensionRatio: st.tension / 100, randomUnit: Math.random(),
    }) ?? null;

    // ── Task 7 §3: ←/→ + 릴링 = 물고기 횡 견인 (수평뷰·정면뷰 f2dPos.x 소비) ──
    // 물고기가 횡으로 달리며 힘을 줄 때(lateral) 반대쪽 견인은 힘의 상충으로 제자리 유지(조류처럼),
    // 그 외(횡 힘 없음/같은쪽)에는 방향키 방향으로 서서히 끌려온다.
    if (effectiveReeling && steerDir !== 0) {
      const fishLatForce = st.pattern === 'lateral' ? st.lateralDir : 0;
      const opposing = fishLatForce !== 0 && Math.sign(fishLatForce) !== steerDir;
      if (!opposing) {
        // 견인은 미터 단위 횡 오프셋(fleeLatM)에 적용 — 무대 px(f2dPos.x)는 이 값에서 파생된다
        const L = TUNING.fightDist.latMaxM;
        this.fleeLatM = Phaser.Math.Clamp(
          this.fleeLatM + steerDir * (TUNING.fightPull.lateralStagePerSec / 22) * dt, -L, L);
      }
    }

    this.rodBendDeg = 20 + (st.tension / 100) * 45;   // 파이팅 중 초릿대는 텐션 비례로 휨

    // ── 132차 파이트 3D 운동 (횡 · 거리 · 수심) — 세 뷰가 같은 물리를 소비 ──
    this.stepFightKinematics(dt, st, effectiveReeling, spoolOpen);
    // 324차 — 스풀이 바닥났다: 큰 고기가 드랙을 이기고 줄을 다 끌고 나갔다
    if (this.spoolOutT > 0.8 && st.event === 'none' && !isGod()) { this.failSpooledOut(); return; }
    // 324차 — 바늘이 펴진다: 줄 · 드랙이 바늘보다 세서, 바늘에 걸리는 힘이 버티는 힘을 넘은 채 0.6초
    if (st.event === 'none' && st.demandKg > this.hookKg) {
      this.hookStrainT += dt;
      if (this.hookStrainT > 0.6 && !isGod()) { this.failHookBent(); return; }
    } else this.hookStrainT = Math.max(0, this.hookStrainT - dt);
    // 210차 — 드랙이 미끄러지는 동안 초릿대가 잘게 떨린다(스풀이 역회전하며 줄이 풀린다)
    if (this.dragSlipping) this.rodBendDeg += Math.sin(this.time.now / 35) * 2.5;

    // ── 줄 주기 중 스풀 방출 + 조류에 따른 횡 흐름 (실시간 연동) ──
    //  물고기가 원하는 방향(수평뷰의 좌/좌상/상/우상/우)으로 달리는 동안 줄이 나가고,
    //  느슨해진 원줄은 조류에 밀려 함께 흐른다.
    {
      const required = Math.hypot(this.distM, this.fleeLatM, this.rig.baitZ);
      const sp = stepSpool(this.spool, {
        dtSec: dt, open: spoolOpen, reelMps: effectiveReeling ? this.fightReelMps(false) : 0,
        pullKg: st.demandKg, dragKg: this.currentDragKg(),
        requiredM: required, bailBent: this.bailBent,
      });
      this.spoolSlackM = sp.slackM;
      this.spoolTaut = sp.taut;
      this.spoolPayoutMps = sp.payoutMps;
      this.spoolOverrunT = sp.overrun ? this.spoolOverrunT + dt : Math.max(0, this.spoolOverrunT - dt * 0.5);
      if (spoolOpen) {
        this.fleeLatM = Phaser.Math.Clamp(
          this.fleeLatM + tide.x * 0.35 * dt, -TUNING.fightDist.latMaxM, TUNING.fightDist.latMaxM);
        if (sp.spooled && this.time.now - this.spoolWarnedAt > 4000) {
          this.spoolWarnedAt = this.time.now;
          this.flashState('스풀이 바닥났습니다 — 더는 줄을 줄 수 없습니다');
        }
      }
    }
    // 무대(정면뷰) 좌표는 위 물리에서 **파생**된다 — heading만 패턴/프로필로 갱신(이중 시뮬 금지)
    this.updateFight2DSim(dt, st, effectiveReeling);

    // 완전 제압 → 끌어오기 (저항 소멸, 릴링만 남음 — 사용자 요구 3)
    if (!this.dragInMode && this.isSubdued(st) && this.distM > TUNING.fightDist.landRangeM) {
      this.beginDragIn();
    }

    this.renderFightUi(st);

    // 패턴 경고 — 피로 서지 버스트가 최우선
    if ((this.lastFatigue?.surgeBurst ?? 0) > 0) {
      this.patternText.setText('파상 저항! 순간 폭발 — 릴링 신중!').setVisible(true);
    } else if (st.pattern === 'jump') {
      this.patternText.setText('바늘털이! 릴링 멈추고 ↑를 떼세요!').setVisible(true);
    } else if (st.pattern === 'dive') {
      this.patternText.setText('여 박기! 릴링을 멈추고 ↑를 꾹 눌러 버티세요!').setVisible(true);
    } else if (st.pattern === 'lateral') {
      this.patternText
        .setText(`횡으로 쏩니다! 릴링을 멈추고 ${st.lateralDir < 0 ? '←' : '→'} 같은쪽 스티어로 버티세요!`)
        .setVisible(true);
    } else if ((TUNING.fightPhys.form[this.hookedFish.bodyForm ?? 'roundish'].thrashAmp) >= 0.4) {
      // 133차 — 장어·리본형: 패턴이 없어도 몸을 비틀어 텐션이 출렁인다(요구 장력 주기 변동)
      this.patternText.setText('몸을 비틀며 요동칩니다 — 텐션이 출렁이니 안전대를 지키세요').setVisible(true);
    } else {
      this.patternText.setVisible(false);
    }

    if (st.event !== 'none') {
      this.patternText.setVisible(false);
      switch (st.event) {
        case 'landed': {
          // 132차 — 랜딩 진행도 = 거리 진행도라, 이 이벤트는 **발앞 도달** 그 자체다.
          this.flashState(`랜딩! 파이팅 ${this.fightElapsedSec.toFixed(1)}초`);
          this.dragInMode = false;
          this.patternText.setVisible(false);
          this.dragPromptText.setVisible(false);
          this.onLanded();
          break;
        }
        case 'line_break': {
          // 목줄 터짐 — 30% 확률로 찌(원줄 파단 — 수중찌 포함)까지 함께 손실.
          // 루어 모드는 루어도 목줄째 손실.
          const floatToo = Math.random() < 0.3;
          const lost = this.applyLineLoss(floatToo ? 'above_float' : 'leader');   // 206차 — 트리 기준
          TitleStore.bump('lineBreak');   // 203차 — 「줄 끊는 사람」
          playLineSnap();   // 211차
          LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');   // 356 C — 끊고 간 채비
          this.failAndExit(floatToo ? '줄터짐! 찌까지 터졌습니다' : '줄터짐! 목줄이 터졌습니다',
            `${st.dragKg >= st.lineCapKg ? '드랙을 줄보다 세게 잠가' : '드랙이 못 따라가는 순간 충격에'} ${floatToo ? '찌 위에서' : '목줄이'} 터졌습니다.\n손실: ${lost.join(', ')}\n\nU 채비하기에서 재장착 후 다시 캐스팅하세요.`);
          break;
        }
        case 'hook_off': {
          LedgerStore.lost('hookOff');   // 211차
          // 미끼 털림 / 복어류는 목줄째 절단
          if (this.hookedFish?.lineCutter) {
            const lost = this.applyLineLoss('cutter');   // 206차 — 도래 아래 전부(목줄은 길이만)
            this.failAndExit('복어가 목줄을 끊었습니다!',
              `날카로운 이빨에 목줄째 잘려나갔습니다.\n손실: ${lost.join(', ')}`);
          } else {
            // 바늘 빠짐 — 바늘은 원줄에 남고 미끼만 털린다 (루어 채비는 손실 없음)
            const lost = InventoryStore.loseRigParts(['bait'] as RigStepKey[]);
            this.failAndExit('미끼가 털렸습니다',
              lost.length
                ? `바늘이 빠지며 미끼를 잃었습니다.\n손실: ${lost.join(', ')}\n\n미끼를 다시 달고 캐스팅하세요.`
                : '바늘이 빠졌습니다. 루어는 무사히 회수했습니다.\n\n다시 캐스팅하세요.');
          }
          break;
        }
        case 'escaped': {
          playHookMiss();   // 211차
          LedgerStore.lost('escaped');
          const lost = InventoryStore.loseRigParts(['bait'] as RigStepKey[]);
          this.failAndExit('놓쳤다! 물고기가 탈출했습니다',
            `${lost.length ? `물고기가 탈출하며 미끼를 채갔습니다.\n손실: ${lost.join(', ')}` : '물고기가 탈출했습니다. 루어는 무사히 회수했습니다.'}\n패턴(바늘털이/여 박기/횡이동)에 맞게 대응하세요.`);
          break;
        }
      }
    }
  }

  /**
   * 과부하 줄터짐 — 한계 텐션에서 저항을 무시하고 릴링을 강행했을 때.
   * (텐션 저항 시스템: 릴링이 미끄러지는데도 초과 입력을 유지하면 강제 파단)
   */
  /** 324차 — 스풀이 바닥났다(줄이 다 풀려 끊어진다 — 채비 전부와 원줄을 잃는다) */
  private failSpooledOut(): void {
    const lost = this.applyLineLoss('above_float');
    TitleStore.bump('lineBreak');
    playLineSnap();
    LedgerStore.lost('lineBreak'); KarmaStore.add('lost_rig');   // 356 C — 끊고 간 채비
    this.failAndExit('스풀이 바닥났다! 줄이 다 풀려 끊어졌습니다',
      `고기가 드랙을 이기고 감아 둔 줄 ${Math.round(this.fightSpoolCapM)}m를 다 끌고 나갔습니다.\n손실: ${lost.join(', ')}\n\n`
      + '큰 고기에는 드랙이 센 릴과 줄이 넉넉히 감기는 큰 릴을 쓰세요.');
  }

  /** 324차 — 바늘이 펴졌다(굵은 줄 · 센 드랙에 작은 바늘) */
  private failHookBent(): void {
    LedgerStore.lost('hookOff');
    playHookMiss();
    const lost = InventoryStore.loseRigParts(['hook', 'bait'] as RigStepKey[]);
    this.failAndExit('바늘이 펴졌습니다',
      `줄과 드랙이 바늘보다 세서, 큰 고기의 힘을 바늘이 버티지 못했습니다.\n손실: ${lost.join(', ')}\n\n`
      + '큰 고기를 노리는 채비에는 굵은 바늘(돌돔 바늘 · 참치 서클 훅)을 묶으세요.');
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
    this.clearFight2DStage();
    this.patternText.setVisible(false);
    this.slackWarnText.setVisible(false);
    this.uiG.clear();

    this.stateText.setText(title);
    // 257차 — 결과 띠도 바탕 상자 없이 흰 테 글자
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, `${title}\n\n${body}`, { ...worldLabelStyle(14, { align: 'center' }), lineSpacing: 6 }).setOrigin(0.5).setDepth(120);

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

    if (protectedFish) {
      GameState.addLawfulReleaseXp(f.speciesId, f.lengthCm);   // 준법 방생 XP (124차 — 어획 XP × 0.5)
      const reason = f.protectReasonKo ?? (f.isClosedSeason ? '금어기' : `금지체장 이하`);   // 188차 — 대문어 8kg 조례
      this.finishFight(`${f.nameKo} ${f.lengthCm}cm — 방생`,
        `${f.nameKo} ${f.lengthCm}cm / ${(f.weightG / 1000).toFixed(2)}kg / ${sexLabel}\n\n${reason} 개체입니다. 규정에 따라 방생합니다.`, '#9fd0e4', fishTexture, imgScale);
    } else {
      // 도감/기록 등록은 어획 시점 (쿨러 보관/방생 선택과 무관)
      //   195차 — 무리 걸림이면 같이 올라온 개체도 한 마리씩 기록한다(도감·숙련·퀘스트 집계가 마릿수만큼)
      const hooked = [f, ...this.schoolExtras];
      // 196차 — 들어뽕: 물 밖으로 들어 올리다 바늘이 빠진다(최대 한 마리). 빠진 고기는 기록하지 않는다
      const drop = this.rollLanding(hooked);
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
        GameState.addCaughtFish(x.speciesId, x.nameKo, x.lengthCm, x.weightG, 'rod', this.spotKind());
      }
      // 같이 물린 바늘의 미끼도 먹혔다(문 바늘은 챔질 때 이미 소모 · 반짝이 빈 바늘은 소모 없음)
      for (const h of this.schoolHooks) if (InventoryStore.baitNodeFilled(h)) InventoryStore.consumeBaitNode(h);

      // ── 다관점 히트 (Multi-Hit): 카드 채비의 **남은** 바늘에도 개별 입질 판정 ──
      const extra = this.rollMultiHit(new Set([this.bittenHook ?? -1, ...this.schoolHooks]));
      this.refreshCoolerUi();

      // 보관/방생 선택은 유저 몫 — 결정 패널은 세트 접근 애니가 정착한 뒤 표시 (겹침 방지)
      this.fpState = 'result';
      this.fight = null;
      this.clearFight2DStage();
      this.time.delayedCall(420, () => {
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
      return `${x.nameKo} ${x.lengthCm}cm / ${(x.weightG / 1000).toFixed(2)}kg / ${x.sex === 'M' ? '수컷' : '암컷'} [${r.ratio.toFixed(2)}×, ${r.label}]`;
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
        GameState.markDirty();
        this.showPostDecisionPanel(`용달로 집에 보냈습니다. 집 앞 우편함에서 찾으세요. (요금 ${haulFee.toLocaleString()}원)`, '#ffe28a', fishTexture, imgScale, n);
      }),
    };
    this.buildDecisionPanel(
      `${lead.nameKo} ${lead.lengthCm}cm 낚음!${extra.length > 0 ? ` (+${extra.length})` : ''}`,
      body, cvCss(rr.color), fishTexture,
      [
        {
          label: heavy ? '쿨러에 보관' : '쿨러에 보관하기', fill: 0x0d4a2e, stroke: 0x4af2a1, color: '#4af2a1',
          disabled: !hasCooler,
          disabledHint: '쿨러가 없습니다 — 기타 아이템에 쿨러(아이스박스)가 필요합니다',
          onClick: () => {
            // 무리는 통째로 — 자리가 모자라면 한 마리도 넣지 않는다(반쯤 들어가고 나머지가 사라지지 않게)
            const free = COOLER_CAPACITY - CoolerStore.count();
            if (free < n) {
              // 196차 — 쿨러 정리 창: 쿨러에 있던 고기와 바꿔 넣거나, 들어가는 만큼만 넣는다
              this.openCoolerSwap(school, extra, fishTexture);
              return;
            }
            for (const x of school) {
              CoolerStore.add({
                speciesId: x.speciesId, nameKo: x.nameKo, lengthCm: x.lengthCm,
                weightG: x.weightG, sex: x.sex, iconTexture: texOf(x), catchMethod: 'rod', originRegion: GameState.originRegionId,
              });
            }
            playSfx('cooler_in');
            this.refreshCoolerUi();
            this.showPostDecisionPanel(n > 1 ? `쿨러에 ${n}마리 보관하였습니다.` : '쿨러에 보관하였습니다.', '#4af2a1', fishTexture, imgScale, n);
          },
        },
        {
          label: heavy ? '가방에 보관' : '인벤토리에 보관하기', fill: 0x14425e, stroke: 0x33b0e0, color: '#aee8ff',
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
            this.showPostDecisionPanel(n > 1
              ? `인벤토리에 ${n}마리 보관하였습니다. (활어 10분부터 신선도 진행)`
              : '인벤토리에 보관하였습니다. (활어 10분부터 신선도 진행)', '#aee8ff', fishTexture, imgScale, n);
          },
        },
        {
          label: '방생하기', fill: 0x123a52, stroke: 0x5cd0ff, color: '#9fd0e4',
          // 198차 — 잘못 눌러 놓치지 않게 한 번 더 묻는다(사용자 지시)
          onClick: () => this.confirmReleaseCatch(school, () => this.showPostDecisionPanel(
            n > 1 ? `${n}마리를 모두 방생하였습니다.` : '해당 어종을 방생하였습니다.', '#9fd0e4', fishTexture, imgScale, n)),
        },
        ...(heavy ? [haulButton] : []),
      ],
      imgScale, n,
    );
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
  private confirmReleaseCatch(school: SpawnedFish[], onYes: () => void): void {
    if (this.releaseConfirm) return;
    const rows = school.map((x) => `${x.nameKo} ${x.lengthCm}cm`).join('\n');
    const dlg = new ConfirmDialog(this,
      `${school.length > 1 ? `${school.length}마리를 모두` : '이 고기를'} 방생할까요?\n${rows}\n방생한 고기는 되돌릴 수 없습니다.`,
      () => { dlg.destroy(); this.releaseConfirm = null; TitleStore.bump('release', school.length); playRelease(); LedgerStore.released(school.length); onYes(); },
      () => { dlg.destroy(); this.releaseConfirm = null; },
      { yes: '방생하기', no: '취소', danger: true });
    this.add.existing(dlg);
    this.releaseConfirm = dlg;
  }

  /** 196차 — 쿨러 정리 창(결정 패널을 내리고 연다 · [돌아가기]면 결정 패널을 다시 세운다) */
  private coolerSwap: CoolerSwapPanel | null = null;
  private openCoolerSwap(school: SpawnedFish[], extra: string[], fishTexture?: string): void {
    this.resultContainer?.destroy();
    this.resultContainer = undefined;
    const lead = school.reduce((a, b) => (b.lengthCm > a.lengthCm ? b : a), school[0]);
    const imgScale = fishImageSizeScale(lead.speciesId, lead.lengthCm);
    this.coolerSwap = new CoolerSwapPanel(this, school.map((x) => ({
      speciesId: x.speciesId, nameKo: x.nameKo, lengthCm: x.lengthCm, weightG: x.weightG, sex: x.sex,
      iconTexture: resolveFishTexture(x.speciesId, x.lengthCm, x.sex),
    })), {
      onDone: (r) => {
        this.coolerSwap = null;
        this.refreshCoolerUi();
        const parts: string[] = [];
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
        // 추가 어획은 어창(쿨러)에 즉시 보관 — 쿨러 미보유 시 인벤토리 직행,
        // 둘 다 공간 없으면 방생 처리
        const efTexture = resolveFishTexture(ef.speciesId, ef.lengthCm, ef.sex);
        let tag = '';
        if (InventoryStore.hasCooler()) {
          const slot = CoolerStore.add({
            speciesId: ef.speciesId, nameKo: ef.nameKo, lengthCm: ef.lengthCm,
            weightG: ef.weightG, sex: ef.sex, iconTexture: efTexture, catchMethod: 'rod', originRegion: GameState.originRegionId,
          });
          tag = slot < 0 ? ' (쿨러 가득 — 방생)' : ' (어창)';
        } else {
          const ok = InventoryStore.addItem({
            id: `inv_catch_${ef.speciesId}_${InventoryStore.nextCatchSeq()}`,
            name: `${ef.nameKo} (${ef.lengthCm}cm)`,
            icon: '', iconTexture: efTexture,
            category: 'food', subCategory: '어획물',
            basePrice: Math.max(2000, Math.round(ef.weightG * 12)),
            condition: 'live', equippable: false,
            speciesId: ef.speciesId, lengthCm: ef.lengthCm, weightG: ef.weightG, sex: ef.sex, catchMethod: 'rod', originRegion: GameState.originRegionId,
          }, 1);
          tag = ok ? ' (인벤토리)' : ' (인벤 가득 — 방생)';
        }
        this.sessionCatch.push(`${ef.nameKo} ${ef.lengthCm}cm`);
        GameState.addCaughtFish(ef.speciesId, ef.nameKo, ef.lengthCm, ef.weightG, 'rod', this.spotKind());
        if (baitItem) InventoryStore.consumeBaitNode(i);   // 해당 단 미끼 소모(두 미끼면 2개 · 남은 미끼가 있으면 다시 꿰어 둔다)
        extra.push(`${ef.nameKo} ${ef.lengthCm}cm${tag}`);
      }
    }
    return extra;
  }

  private finishFight(title: string, body: string, color: string, fishTexture?: string, imgScale = 1): void {
    this.fpState = 'result';
    this.fight = null;
    this.clearFight2DStage();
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
    playBailClick();
  }

  /** 371(6) 휠 한 칸 — 드랙 노브를 돌린다(칸 끝이면 소리 없이 그대로) · 노브 게이지를 잠깐 띄운다 */
  private turnDragKnob(delta: 1 | -1): void {
    this.wheelTurns++;
    const n = stepReelDrag(delta);
    this.dragHudUntil = this.time.now + 1400;
    if (n === null) return;
    const v = reelDragView();
    playDragClick(n / v.notches, delta > 0);
  }

  /**
   * 371(6) 노브 게이지 — 릴 앞 노브 옆에 칸 열둘 · 권하는 칸 황동 테 · 지금 칸 채움(줄보다 센 칸은 빨강 빗금).
   * 글이 아니라 칸과 색으로 읽힌다(R15). 휠을 돌린 뒤 1.4초만 보인다.
   */
  private drawDragKnobHud(): void {
    const g = this.dragHudG ?? (this.dragHudG = this.add.graphics().setDepth(118));
    g.clear();
    if (this.time.now > this.dragHudUntil || !this.reelKnobPos) return;
    const v = reelDragView();
    if (!v.hasReel) return;
    const cw = 7, ch = 12, gap = 2, w = v.notches * (cw + gap) - gap;
    const x0 = Math.round(this.reelKnobPos.x - w / 2), y0 = Math.round(this.reelKnobPos.y - 34);
    g.fillStyle(0x101820, 0.88); g.fillRoundedRect(x0 - 5, y0 - 5, w + 10, ch + 10, 4);
    for (let i = 1; i <= v.notches; i++) {
      const x = x0 + (i - 1) * (cw + gap);
      const kg = v.reelMaxKg * (i / v.notches) ** 2;
      const overLine = kg >= v.lineCapKg;
      const fill = i <= v.notch;
      g.fillStyle(fill ? (overLine ? cv(0xff5a4a) : cv(0x4af2a1)) : 0x2a3340, 1);
      g.fillRect(x, y0, cw, ch);
      if (overLine) drawHatch(g, x, y0, cw, ch, 0x101418, 0.6, 4);
      if (i >= v.advisedLo && i <= v.advisedHi) { g.lineStyle(1.5, 0xc9a24a, 1); g.strokeRect(x - 1, y0 - 1, cw + 2, ch + 2); }
    }
    g.lineStyle(1, 0x2a5a8a, 1); g.strokeRoundedRect(x0 - 5, y0 - 5, w + 10, ch + 10, 4);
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

  // ═══════════════════════════════════════════════════
  // 렌더링 (파도/라인/미끼/게이지/낚싯대)
  // ═══════════════════════════════════════════════════
  private renderWater(_dt: number): void {
    const g = this.waveG;
    g.clear();
    // 수면 경계 파도 (사인 웨이브 2겹)
    const t = this.time.now / 700;
    g.lineStyle(2, 0xe6f6ff, 0.75);
    g.beginPath();
    for (let x = 0; x <= GAME_WIDTH; x += 8) {
      const y = WATERLINE + Math.sin(x / 46 + t) * 3 + Math.sin(x / 21 - t * 1.4) * 1.6;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokePath();
    g.lineStyle(1, 0xbfe4f8, 0.4);
    g.beginPath();
    for (let x = 0; x <= GAME_WIDTH; x += 10) {
      const y = WATERLINE + 7 + Math.sin(x / 38 - t * 1.2) * 2.4;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokePath();

    // 해저 지형은 정면 뷰에 표시하지 않음 — 여 밭 여부는 좌측 게이지/우측 수심 패널로 안내
  }

  private renderRigVisuals(): void {
    const g = this.dynamicG;
    g.clear();

    // ── 회수 매핑 (A-1): retrieveT = 1 − distM/castDist → easeOutCubic ──
    const p = Phaser.Math.Easing.Cubic.Out(this.retrieveT());
    const surfY = this.surfaceYAt(this.distM);
    const fx = this.screenX(this.rig.floatX);
    const wave = Math.sin(this.time.now / 500) * 2.2;
    // 입질 단계별 찌 잠김 (1단계 0.05m / 2단계 0.10m / 3단계 0.25m) — 시각 배율 x3.
    // 보간된 floatSinkVisM을 써서 어신 종료 후 찌가 부드럽게 원래대로 떠오르게 한다.
    const sinkPx = this.floatSinkVisM * this.pxPerMZ * 3;
    // ── 입질/챔질 시 채비 세트 전체가 물속으로 당겨지는 연출 ──
    // 보간된 찌 잠김(floatSinkVisM)에 비례 — rodBendDeg는 어신 종료 시 즉시 0으로 스냅되지만
    // 이 값은 부드럽게 복귀하므로, 챔질을 놓쳐도 세트가 튀지 않고 원래대로 스르르 떠오른다.
    const bitePull = this.fpState !== 'fighting'
      ? Phaser.Math.Clamp(this.floatSinkVisM / Math.max(0.01, TUNING.float.biteDipS3M), 0, 1.1) * 44
      : 0;

    // 세트 스케일 — 착수 최소(castScaleMin) → 70% 도달 시 ×growFactor (기본 2배).
    // 전방(유저 쪽) 조류는 distM을 줄여 자연히 커지지만, 필요 시 forwardCurrentScaleK로 미세 가산.
    const fwd = Math.max(0, -(this.lastTidal?.force.y ?? 0));
    const setScale = TUNING.retrieve.castScaleMin
      * (1 + p * (TUNING.retrieve.growFactor - 1))
      * (1 + TUNING.retrieve.forwardCurrentScaleK * fwd);

    // ── 표시 heading — 목표각으로 머리가 먼저 돌고(빠른 lerp) 몸이 따라온다 ──
    this.visHeading = this.lerpHeading(this.visHeading, this.rigHeadingTarget(), 0.16);

    if (this.fpState === 'fighting' && !this.dragInMode && this.hookedFish) {
      // ── 활성 파이트 — 세트 그룹 숨김. 물고기는 아이콘이 아니라 **방향 타원 그림자**로만
      //  표현하고, 먼 거리에선 아예 보이지 않는다 (접근 α: 9/10 0.10 → 9.5/10 0.30 → 도달 0.50).
      this.retrieveGroup.setVisible(false);
      const a = this.retrieveT();
      const dn = this.fightDepthNorm;
      // 물고기 견인 대각 이동 — 찌/원줄 앵커가 물고기 횡 방향으로 일부 딸려간다 (~15° 체감)
      const latOff = Phaser.Math.Clamp(this.f2dPos.x * 0.35, -70, 70);
      const fxF = Phaser.Math.Clamp(fx + latOff * 0.45, 30, GAME_WIDTH - 30);
      const floatY = surfY + wave + dn * 30;
      // 파이트 = 구멍찌 완전 잠김 래치 (스펙 §4 — 파이트 내내 숨김, 회수 후반 재등장)
      if (!this.surfMode && !this.lureMode && !this.floatSubmerged) {
        this.drawFloatShape(g, fxF, floatY, setScale, Phaser.Math.Clamp(1 - dn * 1.15, 0, 1));
      }
      const bxF = Phaser.Math.Clamp(fxF + this.f2dPos.x * 0.55, 30, GAME_WIDTH - 30);
      const byF = surfY + 12 + dn * Math.max(40, Math.min(170, GAME_HEIGHT - 70 - surfY));
      // 로드 벤딩 rev2 하중 앵커 — 파이트 중엔 물고기 스크린 좌표 (renderRod가 소비)
      this.fightFishScreen = { x: bxF, y: byF };

      const shadowA = this.shadowApproachAlpha(a) * Phaser.Math.Clamp(1 - dn * 0.5, 0.5, 1);
      if (shadowA > 0.005) {
        // 방향 타원 그림자 — 장축 = heading (좁은 끝 = 머리/꼬리), 가까울수록 크고 진하게
        const len = (36 + this.hookedFish.powerFactor * 26) * this.shadowApproachGrow(a) * setScale;
        const head = this.drawFishShadowOriented(g, bxF, byF, this.visHeading, len, shadowA);
        // 수중 목줄 — 그림자 머리와 연결 (접근 알파 — 먼 거리에선 함께 숨김)
        const leadA = this.rigApproachAlpha(a) * 0.6;
        if (leadA > 0.01) {
          g.lineStyle(1.4, 0xd8ecf8, leadA);
          g.beginPath();
          g.moveTo(fxF, this.surfMode || this.lureMode ? surfY + 6 : floatY + 4);
          g.lineTo((fxF + head.x) / 2, (surfY + 6 + head.y) / 2);
          g.lineTo(head.x, head.y);
          g.strokePath();
        }
      }
      // 원줄 연결점 — 항상 수면까지만 (찌 상단 / 수면 진입점 — 수면 아래 원줄 비표시).
      // 구멍찌가 잠김 래치로 숨겨진 동안은 수면 진입점으로 종단한다.
      this.groupTopWorld = this.surfMode || this.lureMode || this.floatSubmerged
        ? { x: fxF, y: surfY + 4 }
        : { x: fxF, y: floatY - 16 * setScale };
    } else {
      // ── 채비 세트 (retrieveGroup) — 드리프트/결과/제압 끌어오기(dragIn) 공통 ──
      this.fightFishScreen = null;   // 비활성 파이트 — 로드 하중 앵커는 groupTopWorld
      this.retrieveGroup.setVisible(true);
      this.updateRetrieveGroup(p, fx, surfY + wave + bitePull, setScale, sinkPx);
    }

    // ── 우측 상단 수심 정보 패널 (전용 레이어 — 낚싯대와 겹치지 않음) ──
    this.panelG.clear();
    this.renderDepthPanel(this.panelG);
  }

  /**
   * 회수 세트 갱신 (A-2) — 모드별 구성:
   *  찌 채비 = 찌 + 목줄 + 좁쌀봉돌 + 미끼 (+dragIn 물고기), top 앵커 = 찌 상단
   *  원투     = 수면 진입점 + 무게추 봉돌 + 미끼,             top 앵커 = 수면 진입점
   *  루어     = 루어 (+물고기, 찌 없음),                      원줄 연결점 = 루어 라인타이
   * scale/pos/alpha는 컨테이너에만 적용 → 세트 전체가 함께 딸려온다. 원줄은
   * renderRod가 rodTip→groupTopWorld로 매 프레임 재드로우 (컨테이너에 넣으면
   * scale로 굵기·길이가 왜곡되므로 분리 — 굵기 고정, 좌표만 갱신).
   */
  private updateRetrieveGroup(p: number, fx: number, gy: number, scale: number, sinkPx: number): void {
    const sg = this.setG;
    sg.clear();

    // 컨테이너 변환 — x는 회수될수록 화면 중앙으로 수렴 (A-1). 알파는 요소별(찌 vs 수중) 분리
    const gx = Phaser.Math.Linear(fx, GAME_WIDTH / 2, p);
    this.retrieveGroup.setPosition(gx, gy).setScale(scale).setAlpha(1);

    // ── 거리 → 투명도 (피드백 반영 — 후반 램프): 수중 채비는 이동 거리 7/8 지점까지
    //  거의 보이지 않다가(α≤0.10) 7.5/8에서 α0.55, 도달 시 α1로 그라데이션 복구.
    //  (easeOutCubic(vp)를 그대로 쓰면 절반 거리에서 이미 88%가 보이는 문제 — 선형 거리 기준으로 후반 집중)
    //  SINK CAMEO: 착수 직후 무입력일 때만 수중 채비를 α0.5→0으로 잠깐 보여주며 살짝 하강.
    const approach = this.retrieveT();
    const cameo01 = this.sinkCameo01();
    const cameoAlpha = cameo01 !== null ? Phaser.Math.Linear(0.5, 0, cameo01) : 0;
    const cameoDescent = cameo01 !== null ? TUNING.retrieve.sinkCameoDescentPx * cameo01 : 0;
    const la = Math.max(this.rigApproachAlpha(approach), cameoAlpha);   // 수중 요소 알파
    const lineA = la * TUNING.retrieve.mainLineAlphaFactor;             // 수중 원줄/목줄 = 채비α × 0.5

    // 로컬 좌표계 — (0,0) = 세트 top 앵커. 수심은 로컬 px 압축 (원근은 컨테이너 scale)
    const dl = this.pxPerMZ * 0.55;
    const latLocal = Phaser.Math.Clamp((this.rig.baitX - this.rig.floatX) * PX_PER_M_X * 0.6, -140, 140);
    const maxLocal = Math.max(20, (GAME_HEIGHT - 46 - gy) / scale);
    const depthLocal = Math.min(maxLocal, this.rig.baitZ * dl + cameoDescent);
    const dragFish = this.dragInMode && !!this.hookedFish;
    const foreshorten = this.rigPose === 'retrieve' ? 0.55 : 1;

    if (this.lureMode) {
      // ── B 모드: 루어 단독 (찌 없음) — "원줄이 바다에 꽂힌 느낌": 원줄은 **수면 진입점에서
      //  종단**하고 수면 아래(진입점→루어) 원줄은 항상 비표시. 루어 자체도 접근 램프(la)로만
      //  서서히 드러난다 (먼 거리 = 수면 진입 마커만 보임).
      sg.fillStyle(0x9fd0e4, 0.85);
      sg.fillCircle(0, 0, 2.4);   // 수면 진입 마커
      if (dragFish) this.drawSetFish(sg, latLocal, depthLocal);
      else drawRigIcon(sg, latLocal, depthLocal, this.currentIconKind(), this.visHeading, 1, la, foreshorten);
      this.groupTopWorld = { x: gx, y: gy };
      return;
    }

    // ── 찌/원투 공통: 수중 목줄 (top → 터미널, 정렬도 사선 — 세트 내부라 함께 scale) ──
    const sinkLocal = this.surfMode ? 0 : sinkPx * 0.8;   // 찌 잠김 (로컬)
    const lineTop = this.surfMode ? 2 : sinkLocal + 8;
    const midX = latLocal / 2 + (1 - this.lineTension.alignmentIndex) * 14;
    sg.lineStyle(1.2, 0xd8ecf8, lineA);
    sg.beginPath();
    sg.moveTo(0, lineTop);
    sg.lineTo(midX, (lineTop + depthLocal) / 2);
    sg.lineTo(latLocal, depthLocal - 4);
    sg.strokePath();

    if (this.surfMode) {
      // 수면 진입점 마커 (원투 — 찌 없음. 수면 요소라 항상 표시)
      sg.fillStyle(0x9fd0e4, 0.9);
      sg.fillTriangle(-4, -2, 4, -2, 0, 5);
      // 무게추 봉돌 — 터미널 바로 위 (바닥 공략 표현)
      sg.fillStyle(0x6a6f78, la);
      sg.fillEllipse(latLocal, depthLocal - 13, 7, 12);
      sg.lineStyle(1, 0x2a2e34, la * 0.8);
      sg.strokeEllipse(latLocal, depthLocal - 13, 7, 12);
    } else {
      // ── 구멍찌 — 잠김 깊이 → 연속 α 페이드 (잠길수록 옅어짐) + 3단계/파이트 래치 ──
      let floatAlpha = Phaser.Math.Clamp(1 - sinkPx / TUNING.float.biteFadeSpanPx, 0, 1);
      let floatYLocal = sinkLocal;
      if (this.floatSubmerged) {
        // 래치 중 숨김 — 회수 후반(appearFrom~1)에 수면 위로 떠오르며 재등장
        const re = invLerp01(TUNING.subfloat.appearFrom, 1, approach);
        floatAlpha = re;
        floatYLocal = Phaser.Math.Linear(30, 0, re);
        if (approach >= 0.999) this.floatSubmerged = false;
      }
      if (floatAlpha > 0.004) this.drawFloatShape(sg, 0, floatYLocal, 1, floatAlpha);

      // ── 수중찌 — 드리프트·파이트 내내 잠겨 숨김, 회수 후반에만 등장하며 구멍찌 곁까지 상승 ──
      // 등장 앵커 [appearFrom→0, 0.95→0.10, 1.00→1.0] (9.5/10 = 투명도 90%, 도달 = 0%)
      const subA = piecewiseLerp(approach, [[TUNING.subfloat.appearFrom, 0], [0.95, 0.10], [1.0, 1.0]]);
      if (subA > 0.004) {
        const subYBase = Math.min(depthLocal - 8, lineTop + TUNING.subfloat.buoyancyDepthM * dl);
        const subY = Phaser.Math.Linear(subYBase, floatYLocal + 9, invLerp01(0.95, 1, approach));
        const subX = latLocal * Phaser.Math.Clamp(subY / Math.max(1, depthLocal), 0, 1);
        this.drawSubFloatShape(sg, subX, subY, 1, subA);
      }

      // 좁쌀봉돌 (목줄 70% 지점 — 추후 tackle 커스터마이징 자리)
      sg.fillStyle(0x3a3f48, la);
      sg.fillCircle(Phaser.Math.Linear(0, latLocal, 0.7), Phaser.Math.Linear(lineTop, depthLocal, 0.7), 2.2);
    }

    // 터미널 — dragIn 제압 물고기 편입 or 미끼 아이콘
    if (dragFish) this.drawSetFish(sg, latLocal, depthLocal);
    else drawRigIcon(sg, latLocal, depthLocal, this.currentIconKind(), this.visHeading, 1, la, foreshorten);

    // 원줄 연결점 (월드) — 찌 상단 / 원투 수면 진입점.
    // 구멍찌 잠김 래치 중엔 수면 진입점 종단 (수면 아래 원줄 비표시 원칙)
    this.groupTopWorld = {
      x: gx,
      y: this.surfMode || this.floatSubmerged ? gy : gy + (sinkLocal - 16) * scale,
    };
  }

  /**
   * 세트 편입 물고기 (dragIn) — 아이콘이 아니라 **방향 타원 그림자**로만 표현 (피드백 ②).
   * 접근할수록 커지고 진해지며, 수면 부상은 updateDragIn의 fightDepthNorm이 구동.
   */
  private drawSetFish(sg: Phaser.GameObjects.Graphics, x: number, y: number): void {
    const a = this.retrieveT();
    const alpha = this.shadowApproachAlpha(a);
    if (alpha <= 0.005) return;
    const f = this.hookedFish!;
    const roll = Math.sin(this.time.now / 240) * 0.12;   // 지친 요동 — 그림자 방향이 살짝 흔들림
    const len = (34 + f.powerFactor * 26) * this.shadowApproachGrow(a);
    this.drawFishShadowOriented(sg, x, y, this.visHeading + roll, len, alpha);
  }

  // ── 거리 접근 알파 곡선 (피드백 ①·② — 후반 집중 그라데이션) ──────────
  /**
   * 수중 채비(수중찌/목줄/봉돌/바늘/미끼/루어) 접근 알파.
   * 이동 거리 기준: 7/8 지점 α0.10 → 7.5/8 α0.55 → 도달 α1.0 (그 전엔 숨김).
   */
  private rigApproachAlpha(a: number): number {
    return piecewiseLerp(a, [[0.80, 0], [0.875, 0.10], [0.9375, 0.55], [1.0, 1.0]]);
  }

  /**
   * 물고기 그림자 접근 알파 — 채비보다 늦게 드러난다.
   * 9/10 지점 α0.10 → 9.5/10 α0.30 → 도달 α0.50 (그림자라 완전 불투명은 없음).
   */
  private shadowApproachAlpha(a: number): number {
    return piecewiseLerp(a, [[0.85, 0], [0.90, 0.10], [0.95, 0.30], [1.0, 0.50]]);
  }

  /** 물고기 그림자 크기 배율 — 가까울수록 커진다 (등장 구간 0.85~1.0에서 0.6→1.3배) */
  private shadowApproachGrow(a: number): number {
    return Phaser.Math.Linear(0.6, 1.3, Phaser.Math.Clamp((a - 0.85) / 0.15, 0, 1));
  }

  /**
   * 방향 타원 그림자 — 장축이 heading을 향해 좁은 양 끝이 머리/꼬리가 된다.
   * 반환값 = 머리 끝 좌표 (릴링 채비 목줄과의 연결점 보장 — 피드백 ②).
   */
  private drawFishShadowOriented(
    g: Phaser.GameObjects.Graphics, x: number, y: number,
    heading: number, len: number, alpha: number,
  ): { x: number; y: number } {
    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(heading);
    g.fillStyle(0x07131e, alpha);
    g.fillEllipse(0, 0, len, len * 0.34);
    // 꼬리 쪽 얕은 지느러미 암시 (형상 힌트 — 과한 디테일 금지)
    g.fillEllipse(-len * 0.52, 0, len * 0.16, len * 0.2);
    g.restore();
    return { x: x + Math.cos(heading) * len * 0.5, y: y + Math.sin(heading) * len * 0.5 };
  }

  /**
   * 착수 침강 카메오 진행도 (0~1) — 비활성이면 null.
   * 착수 직후 무입력·무조류일 때만 수중 채비를 잠깐 보여주는 연출 (스펙 §3-3).
   * 릴링/액션/견제가 시작되면 즉시 취소되고 RETRIEVE 규칙(α=vp)으로 넘어간다.
   */
  private sinkCameo01(): number | null {
    if (this.fpState !== 'drift') return null;
    if (this.sinkCameoStart === -1) {
      // 시작 대기 — 강한 조류면 카메오 생략 (채비가 흐르는 중이라 어울리지 않음)
      const tf = this.lastTidal?.force;
      if (tf && Math.hypot(tf.x, tf.y) > 0.35) { this.sinkCameoStart = 0; return null; }
      this.sinkCameoStart = this.time.now;
    }
    if (this.sinkCameoStart <= 0) return null;
    const t01 = (this.time.now - this.sinkCameoStart) / Math.max(100, TUNING.retrieve.sinkCameoMs);
    if (t01 >= 1) { this.sinkCameoStart = 0; return null; }
    return Phaser.Math.Clamp(t01, 0, 1);
  }

  /**
   * 좌측 하단 수평뷰(top-down plan) — 위에서 본 평면: 하단 중앙 = 나, 위 = 캐스팅 방향.
   * 거리 링(10m 간격) + 조류 화살표 + 채비/물고기 마커. 정면 뷰(원근)·수직뷰(수심)와
   * 같은 스냅샷(distM·rig·f2d)을 소비해 물고기의 좌우/전후 이동을 명확히 보여준다.
   * (v2.1 — 좌하단 재배치 + 링 반경을 가로/세로 모두 패널 안으로 클램프)
   */
  private renderPlanView(): void {
    const g = this.planG;
    g.clear();
    // result(결과/결정 패널) 상태에서도 마지막 채비 위치를 계속 표시 (갑자기 사라지지 않게)

    const PX = PLAN_X, PY = PLAN_Y, PW = PLAN_W, PH = PLAN_H;
    g.fillStyle(0x08131f, 0.82);
    g.fillRoundedRect(PX, PY, PW, PH, 8);
    g.lineStyle(1.5, 0x2a5a8a, 0.9);
    g.strokeRoundedRect(PX, PY, PW, PH, 8);

    // 좌표 매핑 — planMapping()과 단일 소스 (밑밥 rev2 수평뷰가 같은 매핑 사용)
    const { mx, my, s } = this.planMapping();
    const maxD = Math.max(this.cfg.castDistanceM, this.distM, 12) * 1.15;

    // 거리 링 (10m 간격 반원) + 캐스팅 방향 축선
    g.lineStyle(1, 0x1c3c58, 0.85);
    for (let d = 10; d <= maxD; d += 10) {
      g.beginPath();
      g.arc(mx, my, d * s, Math.PI, Math.PI * 2, false);
      g.strokePath();
    }
    g.lineBetween(mx, my, mx, PY + 12);

    // 나 (하단 중앙 — 위(캐스팅 방향)를 보는 삼각)
    g.fillStyle(0xd8d4c8, 1);
    g.fillTriangle(mx - 5, my + 5, mx + 5, my + 5, mx, my - 6);

    // 조류 방향 + 강도 (우상단 — 셰브론 개수로 강도 표기: 약함 < / 중간 << / 매우 강함 <<<)
    const tf = this.lastTidal?.force ?? { x: 0, y: 0 };
    const tMag = Math.hypot(tf.x, tf.y);
    if (tMag > 0.02) {
      const ang = Math.atan2(-tf.y, tf.x);
      const tier = tMag >= 0.40 ? 3 : tMag >= 0.15 ? 2 : 1;
      const ax = PX + PW - 30, ay = PY + 20;
      const hxA = Math.cos(ang), hyA = Math.sin(ang);
      g.lineStyle(2, 0x5cd0ff, 0.9);
      for (let i = 0; i < tier; i++) {
        // 흐름 방향으로 나란히 배치되는 화살촉(셰브론)들 — 뒤에서 앞으로 진행
        const off = (i - (tier - 1) / 2) * 7;
        const cx = ax + hxA * off, cy = ay + hyA * off;
        g.lineBetween(cx - hxA * 5 - hyA * 4.2, cy - hyA * 5 + hxA * 4.2, cx + hxA * 3.5, cy + hyA * 3.5);
        g.lineBetween(cx - hxA * 5 + hyA * 4.2, cy - hyA * 5 - hxA * 4.2, cx + hxA * 3.5, cy + hyA * 3.5);
      }
    }

    // (밑밥 파슬은 rev2부터 전용 마스크 레이어 chumPlanG — renderChumSideViews가 회전 타원으로 렌더)

    // ── 채비/물고기 마커 (파이트 중엔 횡 러닝을 f2d 무대에서 투영) ──
    const fight = this.fpState === 'fighting' && !!this.hookedFish;
    // 132차 — 파이트 중 횡 위치의 정본은 fleeLatM(m). 무대 px를 되돌리지 않는다.
    const latM = fight ? this.fleeLatM : this.rig.baitX;
    const dM = this.distM;
    const rx = Phaser.Math.Clamp(mx + latM * s * 1.6, PX + 12, PX + PW - 12);
    const ry = Phaser.Math.Clamp(my - dM * s, PY + 14, my - 4);

    // 이동 방향 → plan heading 선행 lerp (움직일 때만 갱신 — 머리가 먼저 돈다)
    const dxm = latM - this.planPrev.x;
    const ddm = dM - this.planPrev.d;
    if (Math.hypot(dxm, ddm) > 0.015) {
      this.planHeading = this.lerpHeading(this.planHeading, Math.atan2(-ddm, dxm), 0.3);
    }
    this.planPrev = { x: latM, d: dM };

    // ── 줄 체인 (§2) — 찌낚시: 나→찌(원줄) + 찌→미끼(목줄, 찌는 중간 노드) ──
    //  원투/루어/파이트는 찌가 없으므로 나→채비(물고기) 직결. 뒷줄견제 시에도 찌는
    //  체인에서 빠지지 않고 원줄·목줄 사이의 실제 노드로 유지된다.
    const floatMode = !fight && !this.surfMode && !this.lureMode;
    if (floatMode) {
      const fxp = Phaser.Math.Clamp(mx + this.rig.floatX * s * 1.6, PX + 12, PX + PW - 12);
      g.lineStyle(1, 0xd8ecf8, 0.35);
      g.lineBetween(mx, my - 5, fxp, ry);            // 원줄 (나 → 찌)
      g.lineStyle(1, 0xbfe0f2, 0.3);
      g.lineBetween(fxp, ry, rx, ry);                // 목줄 (찌 → 미끼)
      g.fillStyle(0xff5a3c, 0.9);                    // 찌 마커 (중간 노드 — 주황 점)
      g.fillCircle(fxp, ry, 2.6);
    } else {
      g.lineStyle(1, 0xd8ecf8, 0.35);
      g.lineBetween(mx, my - 5, rx, ry);             // 나 → 채비/물고기 직결
    }
    drawRigIcon(g, rx, ry,
      fight ? { t: 'fish', speciesId: this.hookedFish!.speciesId } : this.currentIconKind(),
      this.planHeading, 0.72, 0.95);
  }

  /** 현재 채비 터미널 아이콘 종류 — 루어 kind / 미끼(웜·새우·살점) / 떡밥 */
  private currentIconKind(): RigIconKind {
    if (this.lureMode && this.lureSpec) return { t: 'lure', kind: this.lureSpec.kind };
    const key = this.currentBaitKey();
    if (key === 'worm_king' || key === 'worm_blue' || key === 'earthworm') return { t: 'bait', kind: 'worm' };
    if (key === 'bread' || key === 'corn') return { t: 'chum' };
    if (key === 'fishcut') return { t: 'bait', kind: 'strip' };
    return { t: 'bait', kind: 'shrimp' };
  }

  /** 최단각 보간 — heading 선행 lerp의 공통 유틸 */
  private lerpHeading(current: number, target: number, k: number): number {
    let d = target - current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return current + d * k;
  }

  /** 채비/물고기 정면 뷰 목표 heading — 파이트는 무대 heading, 드리프트는 자세 기반 */
  private rigHeadingTarget(): number {
    if (this.fpState === 'fighting') return this.f2dHeading;
    const drift = (this.lastTidal?.force.x ?? 0) >= 0 ? 1 : -1;
    switch (this.rigPose) {
      case 'lift': return -Math.PI / 2 + drift * 0.35;    // 상승
      case 'fall': return Math.PI / 2 - drift * 0.3;      // 폴 (하강)
      case 'retrieve': return drift > 0 ? Math.PI - 0.35 : 0.35;   // 내 쪽으로 끌려옴 (역방향)
      case 'twitch': return drift * -0.5;                 // 측면 다트
      case 'hop': return -Math.PI / 3;
      default: return drift > 0 ? 0.22 : Math.PI - 0.22;  // 조류 방향으로 흘러감
    }
  }

  /**
   * 우측 상단 수심 모식도 — 상단 거리축(채비→나) + 수심층(상/중/바닥) +
   * 찌(수면 경계)/면사매듭/채비 자세 아이콘 + 원투 다단 훅 도트.
   */
  private renderDepthPanel(g: Phaser.GameObjects.Graphics): void {
    // 확장 레이아웃 — 좌측 넓은 게이지 박스(채비 좌우 이동까지 표현) + 우측 텍스트 열
    // (2026-07-20: 낚싯대 개편에 맞춰 소폭 축소 354×302 → 338×288)
    // 지오메트리 = 모듈 상수 단일 소스 (밑밥 rev2 마스크/코팅과 공유)
    const pw = DP_W;
    const ph = DP_H;
    const px = DP_X;
    const py = DP_Y;
    const boxX = DP_BOX_X;                // 게이지 박스 좌측
    const boxW = DP_BOX_W;                // 게이지 박스 폭 (넓게)
    const gaugeTop = DP_GAUGE_TOP;
    const gaugeH = DP_GAUGE_H;
    const centerX = boxX + boxW / 2;      // 찌 기준 수직선

    // 패널 배경
    g.fillStyle(0x0a1628, 0.88);
    g.fillRoundedRect(px, py, pw, ph, 6);
    g.lineStyle(1.2, 0x2a5a8a, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 6);

    // ── 상단 거리축: [채비] ──▶── [나] — 릴링으로 거리가 좁혀지면 좌→우 이동 ──
    const axL = px + 18, axR = px + pw - 20, axY = py + 34;
    g.lineStyle(1.4, 0x3a6a92, 0.9);
    g.lineBetween(axL + 12, axY, axR - 12, axY);
    g.fillStyle(0x3a6a92, 0.9);
    g.fillTriangle(axR - 12, axY - 4, axR - 12, axY + 4, axR - 4, axY);
    // 좌: 채비(물고기) / 우: 사람(나) — 물고기는 머리가 '나'(우측)를 향한다 (119차 ⑤-1 좌우 반전)
    g.fillStyle(0x7fb8d8, 1);
    g.fillEllipse(axL + 10, axY, 11, 7);
    g.fillTriangle(axL + 5, axY, axL, axY - 3.5, axL, axY + 3.5);
    g.fillStyle(0xffce54, 1);
    g.fillCircle(axR, axY - 6, 3.4);
    g.fillRect(axR - 2, axY - 3, 4, 9);
    // 현재 거리 마커
    // 132차 — 파이트 중에는 거리축이 **상단 랜딩 바와 완전히 같은 값**이 되도록 한다:
    //   분모 = 챔질 거리, 원점 = 발앞(landRangeM). 그래야 "물고기 아이콘이 사람 아이콘에
    //   닿는 순간 = 진행도 100% = 실제 랜딩"이 세 군데에서 동시에 성립한다.
    const fighting = this.fpState === 'fighting';
    const maxD = Math.max(fighting ? this.hookDistM : this.cfg.castDistanceM, this.distM, 1);
    const dRatio = fighting
      ? this.landProgress() / 100
      : 1 - Phaser.Math.Clamp(this.distM / maxD, 0, 1);
    const mx = axL + 18 + (axR - axL - 36) * dRatio;
    // 머리는 '나'(우측)를 향하고 꼬리가 뒤(좌측)에 온다 (119차 ⑤-1).
    // 챔질 성공 후에는 1.2배 확대 + 희귀도 색으로 개체 급을 미리 가늠하게 한다 (119차 ⑤-2).
    const hooked = this.hookedFish;
    const ms = hooked ? 1.2 : 1;
    // 132차 — 완전 제압되면 옆으로 누워(납작한 타원) 끌려온다 (사용자 요구 3 연출)
    const rolled = this.dragInMode || this.fightSubdue >= 100;
    g.fillStyle(cv(hooked ? depthFishTint(hooked.speciesId, hooked.lengthCm) : 0x4af2a1), 1);
    g.fillEllipse(mx, axY, 10 * ms, (rolled ? 3.6 : 6) * ms);
    // 251차 — 「모양으로도 표시」: 걸린 물고기 급을 머리 위 점 개수로도(소형 1 · 평균 2 · 우량 3 · 준대물 4 · 대물 이상 5)
    if (hooked && shapeCuesOn()) {
      const tier = fishRarity(hooked.speciesId, hooked.lengthCm).tier;
      const pips = { small: 1, common: 2, fine: 3, big: 4, trophy: 5, monster: 5 }[tier];
      g.fillStyle(0xffffff, 0.95);
      for (let k = 0; k < pips; k++) g.fillRect(mx - pips * 2 + k * 4, axY - 10 * ms, 3, 3);
    }
    g.fillTriangle(mx - 5 * ms, axY, mx - 9 * ms, axY - (rolled ? 1.8 : 3) * ms,
      mx - 9 * ms, axY + (rolled ? 1.8 : 3) * ms);

    const bottomM = this.cfg.zMaxM;
    const yOf = (z: number): number => gaugeTop + (Phaser.Math.Clamp(z, 0, bottomM) / bottomM) * gaugeH;

    // ── 게이지 박스 (넓은 수직 단면) ──
    g.fillStyle(0x0f2a40, 0.9);
    g.fillRoundedRect(boxX, gaugeTop, boxW, gaugeH, 4);
    g.lineStyle(1, 0x2a5a8a, 0.9);
    g.strokeRoundedRect(boxX, gaugeTop, boxW, gaugeH, 4);

    // 수심층 경계 (상/중/바닥 — 박스 전체 폭 가로선, 캡처 3 명세)
    g.lineStyle(1, 0x33b0e0, 0.4);
    g.lineBetween(boxX + 4, yOf(bottomM * 0.33), boxX + boxW - 4, yOf(bottomM * 0.33));
    g.lineBetween(boxX + 4, yOf(bottomM * 0.72), boxX + boxW - 4, yOf(bottomM * 0.72));

    // ── 해저 지형 단면 (거리 연속 — 채비 위치 중심 ±12m 창, 릴링 시 함께 흐름) ──
    // 박스 좌측 = 채비 너머(멀리) / 우측 = 나(유저) 쪽 — 상단 거리축과 같은 방향감
    this.renderSeabedSection(g, boxX, boxW, gaugeTop, gaugeH, yOf);

    // (밑밥 파슬은 rev2부터 전용 마스크 레이어 chumDepthG — renderChumSideViews가
    //  틸트 타원 + 지형 코팅으로 렌더. 관통 금지는 core stepChum 클램프가 보장)

    // 채비 좌우 편차 (조류/릴링에 따른 X 이동 — 찌 기준)
    const latPx = Phaser.Math.Clamp((this.rig.baitX - this.rig.floatX) * 10, -(boxW / 2 - 24), boxW / 2 - 24);
    const rigX = centerX + latPx;

    // 침강 라인 (수면 진입 → 채비, 좌우 편차 반영 사선)
    g.lineStyle(1.4, 0x9fd0e4, 0.8);
    g.lineBetween(centerX, yOf(this.surfMode ? 0 : this.floatSinkM), rigX, yOf(this.rig.baitZ));

    if (this.surfMode) {
      // 원투 모드: 찌 대신 수면 진입점만 표시하고, 채비 위에 무게추 봉돌을 그린다
      g.fillStyle(0x9fd0e4, 0.9);
      g.fillTriangle(centerX - 4, gaugeTop, centerX + 4, gaugeTop, centerX, gaugeTop + 6);
      // 312차 — 봉돌 채비가 바닥에 닿았으면 봉돌을 바닥에 눕힌다(미끼는 목줄 끝에서 바닥 위 여유만큼 떠 있다).
      //   옛 그림은 봉돌을 미끼보다 9px 위에 그려 바닥에 닿은 채비가 떠 보였다(사용자 「채비가 바닥까지 내려가지 않네」)
      const bedZ = this.seabed.depthAt(this.distM);
      const onBed = !this.lureMode && this.rig.baitZ >= bedZ - TUNING.seabed.rigClearanceM - 0.05;
      const sinkerY = onBed ? yOf(bedZ) - 5 : yOf(this.rig.baitZ) - 9;
      if (onBed) { g.lineStyle(1, 0x9fd0e4, 0.7); g.lineBetween(rigX, sinkerY, rigX, yOf(this.rig.baitZ)); }
      g.fillStyle(0x6a6f78, 1);
      g.fillEllipse(rigX, sinkerY, onBed ? 10 : 6, onBed ? 6 : 10);
    } else {
      // 찌 — 수면(0m) 상단 경계에 걸침 + 입질 잠김 반영
      g.fillStyle(0xff6a2a, 1);
      g.fillEllipse(centerX, yOf(this.floatSinkM) - 2, 11, 9);
      g.fillStyle(0xfff4e0, 1);
      g.fillEllipse(centerX, yOf(this.floatSinkM) + 4, 8, 7);
    }

    // 면사매듭 한계선 (박스 전체 폭 — 전유동이면 표시하지 않음)
    if (Number.isFinite(this.zLimitM)) {
      const zlY = yOf(Math.min(this.zLimitM, bottomM));
      g.lineStyle(2, 0xffce54, 1);
      g.lineBetween(boxX + 4, zlY, boxX + boxW - 4, zlY);
    }

    // ── 채비/루어 아이콘 (자세 애니메이션 — 머리는 내 위치인 우측을 향함) ──
    const bz = yOf(this.rig.baitZ);
    const poseAng: Record<typeof this.rigPose, number> = {
      idle: 8, lift: -40, fall: 42, retrieve: 0, twitch: -34, hop: -24,
    };
    const ang = Phaser.Math.DegToRad(poseAng[this.rigPose]);
    const hx = Math.cos(ang), hy = Math.sin(ang);
    g.lineStyle(5, 0x4af2a1, 1);
    g.lineBetween(rigX + hx * 8, bz + hy * 8, rigX - hx * 8, bz - hy * 8);
    g.fillStyle(0xd6ffe8, 1);
    g.fillCircle(rigX + hx * 9, bz + hy * 9, 3);
    g.lineStyle(2.2, 0x4af2a1, 1);
    g.lineBetween(rigX - hx * 8, bz - hy * 8, rigX - hx * 12, bz - hy * 12 - 3.5);
    g.lineBetween(rigX - hx * 8, bz - hy * 8, rigX - hx * 12, bz - hy * 12 + 3.5);
    // 리트리브 물결 (수평 이동 시 꼬리 뒤 파문)
    if (this.rigPose === 'retrieve') {
      g.lineStyle(1.2, 0xbfe4f8, 0.8);
      for (let w = 0; w < 3; w++) {
        const wx = rigX - 15 - w * 7;
        g.beginPath();
        g.arc(wx, bz, 4, -0.9, 0.9);
        g.strokePath();
      }
    }

    // ── 원투 카드 채비: 다단 훅 도트 (봉돌 위로 간격 배열) ──
    const sp = InventoryStore.spreader;
    const surfMode = this.surfMode;
    if (surfMode && sp.kind === 'CARD_RIG' && sp.cardType) {
      const info = CARD_RIG_INFO[sp.cardType];
      for (let i = 0; i < (sp.hookBaits.length || info.hooks); i++) {
        const hz = Math.max(0.3, this.rig.baitZ - (i + 1) * info.gapM);
        const hyPx = yOf(hz);
        const baited = !!sp.hookBaits[i];
        g.fillStyle(baited ? 0xffe28a : 0x5d6f7e, 1);
        g.fillCircle(rigX + 20, hyPx, 3.2);
        g.lineStyle(1, 0x8898a8, 0.7);
        g.lineBetween(rigX + 12, hyPx, rigX + 17, hyPx);
      }
    }

    // 원투 모드 — 채비 부근 바닥 밀착 강조선 (지형 단면 위)
    if (surfMode) {
      const bedY = yOf(this.seabed.depthAt(this.distM));
      g.lineStyle(1.5, 0xffce54, 0.8);
      g.lineBetween(Math.max(boxX + 3, rigX - 26), bedY - 3, Math.min(boxX + boxW - 3, rigX + 26), bedY - 3);
    }

    // ── 우측 텍스트 열 (게이지 박스 밖 — 캡처 3 명세) ──
    const inReefHere = this.seabed.isRockAt(this.distM);
    const kelpHere = this.seabed.hasKelpAt(this.distM);
    const bedHere = this.seabed.depthAt(this.distM);
    const zoneLabel = this.lastTidal ? this.lastTidal.label.replace(' (Hit Zone)', '') : '';
    const hitZone = this.lastTidal?.zone === 'rip';
    // 원투 모드: 찌/매듭 대신 조법·초릿대 상태를 표기
    const topRows = this.surfMode
      ? ['원투 (찌 없음)', '입질은 초릿대 끝']
      : [
          `찌  ${this.floatSinkM > 0 ? `-${this.floatSinkM.toFixed(2)}m` : '0m'}`,
          Number.isFinite(this.zLimitM) ? `매듭  ${this.zLimitM}m` : '매듭 없음 (전유동)',
        ];
    // 라인각 (루어/봉돌 침강 물리) — 적정 45~60° / 쓸림 / 무게 과부족
    const la = this.rigLineAngleDeg;
    const laRow = (this.lureMode || this.surfMode)
      ? (this.rigSwept
          ? `라인각 ${la.toFixed(0)}° 쓸림`   // 301 — 실제 각(구 「~80°」 고정 글)
          : `라인각 ${la.toFixed(0)}° ${la <= 45 ? '충분' : la <= 60 ? '적정' : '부족'}`)
      : null;
    // 136차 — 스풀: 방출 중 / 여유줄 / 팽팽(끌려옴). 전유동·흘림 운용의 핵심 지표다.
    //   ⚠ 우측 열은 110px뿐이라 한 줄로 압축한다 — 나간 줄 길이는 항상 같이 보여준다.
    //   ⚠ 합성이라 사전을 비껴간다 — 조각마다 t()로 번역한다(131차 교훈).
    const lineOut = `${t('줄')} ${this.spool.lineOutM.toFixed(1)}m`;
    const spoolRow = this.spoolOverrunT > 0.05
      ? `${lineOut} · ${t('백래시!')}`
      : this.spoolPayoutMps > 0.01
        ? `${lineOut} · ${t('방출')} ${this.spoolPayoutMps.toFixed(1)}`
        : this.spoolTaut ? `${lineOut} · ${t('팽팽')}`
          : `${lineOut} · ${t('여유')} ${this.spoolSlackM.toFixed(1)}m`;
    this.depthValsText?.setText([
      ...topRows,
      `채비  ${this.rig.baitZ.toFixed(1)}m`,
      // 312차 — 봉돌 채비가 바닥에 닿았으면 그렇다고(미끼는 바닥 위 여유만큼 떠 있어 두 수가 0.1 ~ 0.2m 다르다)
      this.surfMode && !this.lureMode && this.rig.baitZ >= bedHere - TUNING.seabed.rigClearanceM - 0.05
        ? `바닥  ${bedHere.toFixed(1)}m · ${t('닿음')}` : `바닥  ${bedHere.toFixed(1)}m`,
      spoolRow,
      ...(laRow ? [laRow] : []),
      inReefHere ? (kelpHere ? '여 밭 + 수초' : '여 밭 (암초)') : '모래/갯벌',
      hitZone ? `${zoneLabel} ★` : zoneLabel,
      // 204차 — 「물때 감각」을 배웠으면 지금 물때
      ...(tideSenseLabel() ? [tideSenseLabel()!] : []),
    ].join('\n'));
  }

  /**
   * 해저 지형 단면 렌더 — 채비 위치(distM) 중심 ±12m 거리 창.
   * 암초는 어두운 바위색 + 거친 상단, 모래는 밝은 모래색 + 완만한 기복,
   * 수초(켈프)는 암초 위에 흔들리는 녹색 줄기. 릴링으로 distM이 줄면
   * 단면이 유저 쪽 지형으로 자연스럽게 스크롤된다.
   */
  private renderSeabedSection(
    g: Phaser.GameObjects.Graphics,
    boxX: number, boxW: number, gaugeTop: number, gaugeH: number,
    yOf: (z: number) => number,
  ): void {
    const halfWinM = 12;
    const step = 4;   // px 단위 컬럼 폭
    const gaugeBottom = gaugeTop + gaugeH;
    // 박스 x → 거리: 좌측 = distM + halfWin (멀리), 우측 = distM - halfWin (나 쪽)
    const distAtX = (x: number): number =>
      Math.max(0, this.distM + ((boxX + boxW / 2 - x) / (boxW / 2)) * halfWinM);

    // 1) 바닥 채움 (컬럼 단위 — 암초/모래 색 구분)
    for (let x = boxX + 2; x < boxX + boxW - 2; x += step) {
      const d = distAtX(x + step / 2);
      const bedY = Math.min(gaugeBottom - 1, yOf(this.seabed.depthAt(d)));
      const rock = this.seabed.isRockAt(d);
      g.fillStyle(rock ? 0x4a4438 : 0x8a7a58, 0.95);
      g.fillRect(x, bedY, step, gaugeBottom - bedY);
      // 상단 능선 하이라이트 (암초는 거친 밝은 선)
      g.fillStyle(rock ? 0x6b6252 : 0xa89670, 0.9);
      g.fillRect(x, bedY, step, 2);
    }

    // 2) 수초(켈프) — 암초 위 흔들리는 줄기 (6px 간격 샘플)
    const sway = Math.sin(this.time.now / 900);
    g.lineStyle(1.6, 0x3f9e63, 0.85);
    for (let x = boxX + 6; x < boxX + boxW - 6; x += 6) {
      const d = distAtX(x);
      if (!this.seabed.hasKelpAt(d)) continue;
      const bedY = Math.min(gaugeBottom - 2, yOf(this.seabed.depthAt(d)));
      const hPx = Math.min(26, gaugeH * 0.16);
      g.beginPath();
      g.moveTo(x, bedY);
      g.lineTo(x + sway * 2.2, bedY - hPx * 0.5);
      g.lineTo(x + sway * 4, bedY - hPx);
      g.strokePath();
    }
  }

  /**
   * 좌측 정보 텍스트 — v2: 임시 게이지 바 3종은 제거되고 그 자리에 수평뷰(plan)가
   * 배치된다. 정렬도/동조율 등 수치는 수평뷰 아래 텍스트 블록으로 통합.
   */
  private renderGauges(probPerSec: number, chumSync: number, inReef: boolean, hold: boolean, snagProgress: number, actionLeft: number): void {
    this.uiG.clear();

    const lines = [
      `정렬도 A ${(this.lineTension.alignmentIndex * 100).toFixed(0)}%`,
      `밑밥 동조 ${(chumSync * 100).toFixed(0)}%${this.chumPredPeak >= 0 ? ` (투척 예측 ${(this.chumPredPeak * 100).toFixed(0)}%)` : ''}`,
      `입질 확률 ${(probPerSec * 100).toFixed(1)}%/s${actionLeft > 0 ? '  [리액션 x2.0]' : ''}${this.lureMode ? (this.lureActionMult < 1 ? '  [루어 방치 x0.15 — 액션 필요!]' : `  [액션 x${this.lureActionMult.toFixed(1)}]`) : ''}`,
      `피딩 ${this.feeding.label} x${this.feeding.activity.toFixed(2)}${this.cfg.fieldEvent ? `  [${this.cfg.fieldEvent.label} x${this.cfg.fieldEvent.biteMult.toFixed(1)}]` : ''}`,
      `지형: ${inReef ? (hold ? '여 밭 안착 (x2.5)' : '여 밭') : '모래/갯벌'}${snagProgress > 0.3 ? '  · 밑걸림 주의' : ''}`,
      `미끼 수심 ${this.rig.baitZ.toFixed(1)}m / 매듭 ${Number.isFinite(this.zLimitM) ? `${this.zLimitM}m` : '없음'} / 바닥 ${this.seabed.depthAt(this.distM).toFixed(1)}m (지점 최대 ${this.cfg.zMaxM.toFixed(0)}m)`,   // 312차 — 옛 「바닥」은 지점 최대 수심이었다
    ];
    this.probText.setText(lines.join('\n')).setPosition(16, 40);
  }

  private renderFightUi(st: FightStatus): void {
    const g = this.uiG;
    g.clear();

    // 텐션 바 (상단 중앙 — 안전 구간 30~80 표시)
    const bw = 420, bx = GAME_WIDTH / 2 - bw / 2, by = 54;
    g.fillStyle(0x101820, 0.9);
    g.fillRoundedRect(bx, by, bw, 18, 4);
    // 안전 구간 — 371(6) 아래 끝은 이 드랙에서의 하한(드랙을 풀면 함께 내려간다 · 옛 30 고정)
    this.lastSafeMinPct = st.safeMinPct;
    const sLo = Math.max(0, Math.min(0.8, st.safeMinPct / 100));
    g.fillStyle(cv(0x1d4a30), 0.9);
    g.fillRect(bx + bw * sLo, by, bw * (0.8 - sLo), 18);
    // 371(6) 권하는 드랙(줄 세기의 1/4 ~ 1/3) — 황동 띠(게이지 아래 가장자리)
    g.fillStyle(0xc9a24a, 0.95);
    g.fillRect(bx + bw * 0.25, by + 18, bw * (1 / 3 - 0.25), 3);
    // 현재 텐션 — 251차 색 구분 보정
    const tRatio = st.tension / 100;
    const tColor = cv(st.tension < st.safeMinPct ? 0x66b8ff : st.tension > 80 ? 0xff5a4a : 0x4af2a1);
    g.fillStyle(tColor, 1);
    g.fillRoundedRect(bx, by, bw * tRatio, 18, 4);
    // 251차 — 「모양으로도 표시」: 위험(80 위)에 빗금 · 안전 구간 경계 30 · 80 눈금(채움이 띠를 덮어도 보이게)
    if (st.tension > 80) drawHatch(g, bx + bw * 0.8, by, bw * (Math.min(tRatio, 1) - 0.8), 18, 0x101418, 0.85, 6);
    if (shapeCuesOn()) {
      g.lineStyle(2, 0xffffff, 0.95);
      for (const k of [0.3, 0.8]) g.lineBetween(bx + bw * k, by - 4, bx + bw * k, by + 22);
    }
    g.lineStyle(1.5, 0x2a5a8a, 1);
    g.strokeRoundedRect(bx, by, bw, 18, 4);
    // 371(6) 드랙 = 장력이 멈추는 자리(넘으면 스풀이 미끄러진다) — 아래로 향한 흰 삼각(줄보다 세면 오른쪽 끝에 빨강)
    if (st.lineCapKg > 0) {
      const over = st.dragKg >= st.lineCapKg;
      const dx = bx + bw * Math.min(1, st.dragKg / st.lineCapKg);
      g.fillStyle(over ? cv(0xff5a4a) : 0xffffff, 1);
      g.fillTriangle(dx - 5, by - 8, dx + 5, by - 8, dx, by - 1);
      g.lineStyle(1, 0x101418, 0.9);
      g.strokeTriangle(dx - 5, by - 8, dx + 5, by - 8, dx, by - 1);
    }

    // ── 랜딩 진행 바 = **거리 진행도** (132차) — 수심 패널 거리축·수평뷰와 같은 값 ──
    g.fillStyle(0x101820, 0.9);
    g.fillRoundedRect(bx, by + 26, bw, 10, 3);
    g.fillStyle(cv(this.dragInMode ? 0x4af2a1 : 0xffe28a), 0.95);
    g.fillRoundedRect(bx, by + 26, bw * (st.progress / 100), 10, 3);
    g.lineStyle(1, 0x2a5a8a, 0.9);
    g.strokeRoundedRect(bx, by + 26, bw, 10, 3);
    // 제압도 바 (얇게 — 랜딩 바 아래). 100 = 완전 제압 → 저항 소멸·끌어오기
    g.fillStyle(0x101820, 0.9);
    g.fillRoundedRect(bx, by + 39, bw, 6, 2);
    g.fillStyle(cv(st.subdue >= 100 ? 0x4af2a1 : 0xc08cff), 0.95);
    g.fillRoundedRect(bx, by + 39, bw * (st.subdue / 100), 6, 2);
    g.lineStyle(1, 0x2a5a8a, 0.8);
    g.strokeRoundedRect(bx, by + 39, bw, 6, 2);

    // ── 136차 슬랙 경고 — 줄을 주는 동안 바늘 빠짐이 얼마나 임박했는지 **보여준다** ──
    //   (경고 없이 빠지면 "왜 놓쳤는지 모르는" 상태가 된다 — 튜토리얼 대체)
    if (st.slackRisk > 0.02) {
      // 187차 — 패턴 경고(여 박기·바늘털이 — y 104~136)와 같은 자리였다(실캡처: 두 문구가 포개짐).
      //   경고가 떠 있으면 그 아래로 내린다(경고 표시 여부는 직전 프레임 값 — 1프레임 지연은 보이지 않는다).
      const sw = 260, sx = GAME_WIDTH / 2 - sw / 2;
      const sy = this.patternText.visible
        ? Math.round(this.patternText.y + this.patternText.height / 2 + 6)
        : by + 50;
      g.fillStyle(0x101820, 0.9);
      g.fillRoundedRect(sx, sy, sw, 8, 3);
      g.fillStyle(cv(st.slackRisk > 0.6 ? 0xff5a4a : 0xffb26b), 0.95);
      g.fillRoundedRect(sx, sy, sw * st.slackRisk, 8, 3);
      if (st.slackRisk > 0.6) drawHatch(g, sx, sy, sw * st.slackRisk, 8, 0x101418, 0.8, 5);
      g.lineStyle(1, 0x2a5a8a, 0.8);
      g.strokeRoundedRect(sx, sy, sw, 8, 3);
      // ⚠ 합성 문자열은 사전을 비껴간다 — 붙이기 전에 t()로 번역한다(131차 교훈)
      const left = TUNING.fightPhys.slackHookOffSec * (1 - st.slackRisk)
        / (this.bailOpen ? TUNING.fightPhys.slackOpenGraceMult : 1);
      this.slackWarnText
        .setText(`${t('줄이 느슨합니다 — 바늘 빠짐까지')} ${left.toFixed(1)}${t('초')}`)
        .setColor(cvCss(st.slackRisk > 0.6 ? '#ff5a4a' : '#ffb26b'))
        .setPosition(GAME_WIDTH / 2, sy + 12).setVisible(true);
    } else this.slackWarnText.setVisible(false);

    const ft = this.lastFatigue;
    const load = st.lineCapKg > 0 ? `하중 ${st.demandKg.toFixed(1)}kg / 줄 ${st.lineCapKg.toFixed(1)}kg` : '';
    // 210차 — 드랙(줄 · 릴 중 약한 쪽)과 미끄럼 — 미끄러지면 줄이 풀려 나간다
    const dragLine = st.lineCapKg > 0
      ? (st.dragSlipKg > 0 ? `드랙 ${st.dragKg.toFixed(1)}kg — 줄이 풀려 나간다` : `드랙 ${st.dragKg.toFixed(1)}kg`)
      : '';
    // 패턴 대응 판정 — 맞게 대응하면 요구 장력이 감쇠돼 텐션이 오르지 않는다(116차 ③)
    if (st.pattern !== 'none' && st.response !== 'neutral') {
      this.responseText
        .setText(st.response === 'good' ? '대응 OK — 텐션 억제 중' : '대응 실패 — 텐션 급등!')
        .setColor(cvCss(st.response === 'good' ? '#4af2a1' : '#ff5a4a')).setVisible(true);
    } else this.responseText.setVisible(false);
    this.probText.setText([
      `텐션 ${st.tension.toFixed(0)} / 100  (안전 ${Math.round(st.safeMinPct)}~80)${load ? '  ' + load : ''}`,
      dragLine,
      `랜딩 ${st.progress.toFixed(0)}%  (남은 거리 ${Math.max(0, this.distM - TUNING.fightDist.landRangeM).toFixed(1)}m)`,
      `제압 ${st.subdue.toFixed(0)}%${st.subdue >= 100 ? ' — 완전 제압!' : ''}`,
      this.hookedFish ? `상대: ??? (힘 ${(this.hookedFish.powerFactor * 100).toFixed(0)})` : '',
      ft
        ? `피로: ${FATIGUE_PHASE_LABEL[ft.phase]} (잔여 ${(ft.ratio * 100).toFixed(0)}%)`
          + `${ft.recovering ? '  · 슬랙 — 물고기 회복 중!' : ''}${ft.phase === 'SPENT' ? '  — 랜딩 찬스!' : ''}`
        : '',
    ].join('\n')).setPosition(16, 40);
  }

  /**
   * 낚싯대 뷰 — 하단 모서리(설정: 좌/우)에서 손잡이+스피닝릴이 시작되어
   * 화면 중상단으로 뻗는 **5절 로드** (절 경계마다 가이드 링).
   *
   * 끝 3개 절(초릿대 구간)이 rodBendDeg에 따라 구부러지며, 방향은 **항상
   * 물(찌·수면) 쪽**이다 — 우측 로드는 로드 직선 기준 좌측 아래,
   * 좌측 로드는 우측 아래 (하늘 쪽으로 휘던 기존 버그 수정, 2026-07-20).
   */
  private renderRod(): void {
    const g = this.rodG;
    g.clear();

    const right = this.rodSide === 'right';
    const s = right ? 1 : -1;

    // 기저 휨: H 견제/파이팅 기본 자세 — 입질(rodBendDeg)이 여기에 더해진다
    const baseTension = this.fight ? 0.12 : (this.hKey?.isDown ? 0.18 : 0.06);
    // 로드팁 추가 휨 — 끌려오는 채비 쪽으로, 접근 진행(부하) 비례 (스펙 §4)
    const approachP = Phaser.Math.Easing.Cubic.Out(this.retrieveT());
    const retrieveBend = (this.reeling || this.dragInMode) ? approachP * 10 : 0;
    const bendDeg = this.rodBendDeg + retrieveBend;

    // 손잡이(버트): 하단 모서리(릴이 보이도록 살짝 안쪽) / 무부하 팁 목표: 화면 중상단
    const baseX = right ? GAME_WIDTH - 30 : 30;
    const baseY = GAME_HEIGHT - 2;
    const tipTargetX = GAME_WIDTH / 2 + s * 76;
    const tipTargetY = 198 + baseTension * 50;

    const ang0 = Math.atan2(tipTargetY - baseY, tipTargetX - baseX);
    const totalLen = Math.hypot(tipTargetX - baseX, tipTargetY - baseY);

    // ═══ 로드 벤딩 rev2 — 하중 side 5분절 점증 각도 · 일자 축 재교차 금지 ═══
    // (구 OUT_AMP 비대칭 증폭 폐기 — 누적 ~190°가 일자 축을 뒤로 재교차해 "초릿대가
    //  늘어난 것처럼" 되말리던 문제. 이제 상한 90°로 축을 넘지 않는 최대 굴곡까지만.)
    // 가이드 링·릴 장착면 — 로드에 물리적으로 고정된 면 (힘 방향으로 뒤집히지 않음)
    const mountSign = right ? -1 : 1;
    const R = TUNING.rod;

    // ── §3-1 하중 side + 정렬도 (cross = sin(축→하중 각)) — 좌/우 프리셋 자동 미러 ──
    // 하중 앵커: 드리프트 = 찌/수면 진입점(groupTopWorld), 파이트 = 물고기 스크린 좌표.
    // 하중이 로드 **일자 궤도 위**(정렬)면 측면 모멘트가 없다 — sin으로 부호(side)와
    // 크기(축 이탈 정도)를 함께 얻어 정렬 시 벤딩이 0으로 연속 수렴(초릿대 펴짐)하고,
    // alignRefDeg 이상 벗어나면 풀 벤딩. (구 sign×풀벤딩의 축 근처 임의 풀꺾임/스윕 제거)
    const A = this.fpState === 'fighting' && this.fightFishScreen
      ? this.fightFishScreen : this.groupTopWorld;
    const ux = Math.cos(ang0), uy = Math.sin(ang0);
    const tlx = A.x - tipTargetX, tly = A.y - tipTargetY;
    const tlLen = Math.hypot(tlx, tly) || 1;
    // 축→하중 각의 sin(측면 성분)·cos(축 성분) — 하나의 방향으로 두 효과를 연속 분배
    const sinTheta = (ux * tly - uy * tlx) / tlLen;   // 부호 = 좌/우 side
    const cosTheta = (ux * tlx + uy * tly) / tlLen;   // + = 팁 너머(순수 인장) / − = 손잡이쪽(축 역하중)
    // 측면 램프 파워 커브 — 축 근처 소이탈(±5°)은 거의 티 안 나게 억제(§ latRampPow),
    // alignRefDeg에서 풀 벤딩. |latSigned| = 측면 굴곡 비율, 나머지(1−|lat|) = 축 정렬분.
    const sinRef = Math.max(1e-4, Math.sin(Phaser.Math.DegToRad(R.alignRefDeg)));
    const latMag = Math.pow(Phaser.Math.Clamp(Math.abs(sinTheta) / sinRef, 0, 1), R.latRampPow);
    const latSigned = (sinTheta >= 0 ? 1 : -1) * latMag;

    // ── §3-4 벤딩 강도 — 입질/텐션 + 근접·화면밖 가산 (상한이 우선) ──
    let rawBendDeg = bendDeg + baseTension * 22;
    const near = 1 - Phaser.Math.Clamp(this.distM / Math.max(1, this.cfg.castDistanceM), 0, 1);
    const off = Phaser.Math.Clamp(
      (Math.abs(A.x - GAME_WIDTH / 2) - GAME_WIDTH * 0.42) / (GAME_WIDTH * 0.1), 0, 1);
    rawBendDeg *= 1 + R.nearGain * near + R.offscreenGain * off;
    // §3-3 축 재교차 금지: 누적이 일자 축 대비 90°(maxTipBendDeg)를 넘으면 팁이 축을
    // 되넘어(되말림) 초릿대가 늘어난 것처럼 보인다 — 축을 넘지 않는 최대 굴곡까지만.
    const totalBendDeg = Phaser.Math.Clamp(rawBendDeg, 0, R.maxTipBendDeg);
    const forceFrac = totalBendDeg / Math.max(1, R.maxTipBendDeg);
    // §3-5 측면 굴곡(화면 평면) — 부호 포함 스무딩. 축 근처에서 연속 0 수렴이라 전환 조용.
    this.rodBendSmDeg = Phaser.Math.Linear(this.rodBendSmDeg, totalBendDeg * latSigned, R.smoothLerp);
    const bendRad = (Math.abs(this.rodBendSmDeg) * Math.PI) / 180;
    const bendSide = Math.sign(this.rodBendSmDeg) || 1;

    // ── 전방 말림(포어쇼트닝) — 하중이 축 정렬 + 손잡이(릴) 쪽(cosθ<0)일수록 로드가
    //  z(깊이)로 말려 투영상 초릿대가 짧아진다. 축 너머(cosθ>0, 순수 인장)면 길이 유지.
    //  측면 굴곡분(1−|lat|)만큼만(정렬분에 비례) 적용 — 측면으로 꺾이면 말림은 양보한다.
    const handleSide01 = Phaser.Math.Clamp(-cosTheta, 0, 1);       // 손잡이 쪽 정도
    const alignFrac = 1 - Math.abs(latSigned);                     // 축 정렬분 (측면이면 0)
    const foldTarget = R.foldMax * handleSide01 * alignFrac * forceFrac;
    this.rodFoldSm = Phaser.Math.Linear(this.rodFoldSm, foldTarget, R.smoothLerp);

    // ── 버트~초릿대 시작 = 직선 (두께·색 그라데이션 유지 — 벤딩은 초릿대에 집중) ──
    const tipLen = totalLen * R.tipLenRatio;
    let px = baseX, py = baseY;
    // u = 로드 진행(0 버트 ~ 1 팁) — 가이드 링 크기·굵기 산정 공용
    const joints: { x: number; y: number; ang: number; u: number }[] = [];
    const widthAt = (u: number): number => Math.max(1.4, 7 - u * 5.6);   // u: 0(버트)~1(팁)
    const BUTT_CHUNKS = 4;
    for (let i = 0; i < BUTT_CHUNKS; i++) {
      const u0 = (i / BUTT_CHUNKS) * (1 - R.tipLenRatio);
      const u1 = ((i + 1) / BUTT_CHUNKS) * (1 - R.tipLenRatio);
      const nx = baseX + Math.cos(ang0) * totalLen * u1;
      const ny = baseY + Math.sin(ang0) * totalLen * u1;
      g.lineStyle(widthAt(u0), u0 < 0.1 ? 0x27170d : 0x16161a, 1);   // 그립 → 블랭크
      g.lineBetween(px, py, nx, ny);
      px = nx; py = ny;
      joints.push({ x: px, y: py, ang: ang0, u: u1 });
    }

    // ── §3-2 초릿대 5분절 점증 각도 — 끝으로 갈수록 큰 몫으로 하중 쪽 회전 ──
    // + 전방 말림(rodFoldSm): 분절 투영 길이를 팁쪽일수록 더 축소 = "짧아 보임".
    //   분절 가중 i/(n−1) → 총 축소분 = fold×0.5 (foldMax 0.8 → 최대 2/5 = 5단 중 2단).
    const shares = R.tipShare;
    const segLen = tipLen / Math.max(1, shares.length);
    const denom = Math.max(1, shares.length - 1);
    let ang = ang0;
    for (let i = 0; i < shares.length; i++) {
      ang += bendRad * shares[i] * bendSide;
      const foldW = i / denom;                             // 0(초릿대 시작)~1(팁 최말단)
      const fLen = segLen * (1 - this.rodFoldSm * foldW);
      const nx = px + Math.cos(ang) * fLen;
      const ny = py + Math.sin(ang) * fLen;
      const u = (1 - R.tipLenRatio) + ((i + 1) / shares.length) * R.tipLenRatio;
      // 끝 2분절(초릿대 최말단)만 흰색(형광) — 아래 분절은 로드 블랭크색과 일치
      const tipColor = i >= shares.length - 2 ? 0xd8d4c8 : 0x16161a;
      g.lineStyle(widthAt(u), tipColor, 1);
      g.lineBetween(px, py, nx, ny);
      px = nx; py = ny;
      // 분절마다 조인트 등록 — 각 분절 경계에 원줄 가이드 링을 배치 (팁 최말단 제외)
      joints.push({ x: px, y: py, ang, u });
    }
    // §3-3 안전장치 — 팁 끝이 일자 축을 재교차하면(상한 ≤110°에선 이론상 불가하지만 방어)
    // 다음 프레임 벤딩을 줄여 원천 차단.
    const endSide = Math.sign(ux * (py - baseY) - uy * (px - baseX)) || bendSide;
    if (endSide !== bendSide) this.rodBendSmDeg *= 0.7;

    // ── 가이드 링 (분절 경계마다 — 원줄이 통과하는 라인 가이드. 장착면 정적 mountSign 법선) ──
    // 팁 최말단(마지막 조인트)은 형광 팁 마커가 대신하므로 제외. 크기는 로드 진행 u로
    // 산정 — 버트쪽 크고 팁쪽 작게 (분절 수와 무관하게 항상 물리적으로 자연스럽게).
    for (let i = 0; i < joints.length - 1; i++) {
      const j = joints[i];
      const n = j.ang + mountSign * (Math.PI / 2);
      const footLen = 6 - j.u * 4;
      const gx = j.x + Math.cos(n) * footLen;
      const gy = j.y + Math.sin(n) * footLen;
      g.lineStyle(1.2, 0x8898a8, 0.95);
      g.lineBetween(j.x, j.y, gx, gy);
      const ringR = Math.max(1.1, 3.4 - j.u * 2.2);
      g.strokeCircle(gx + Math.cos(n) * ringR, gy + Math.sin(n) * ringR, ringR);
    }

    // 초릿대 끝 표식 (형광 팁 — 입질 강도별 색)
    g.fillStyle(cv(bendDeg > 40 ? 0xff5a4a : bendDeg > 15 ? 0xffce54 : 0xff8a3d), 1);
    g.fillCircle(px, py, 3);

    // ── 스피닝릴 (버트에서 로드 길이 13% 지점, 가이드와 같은 면에 장착) ──
    const reelDist = totalLen * 0.13;
    const rx = baseX + Math.cos(ang0) * reelDist;
    const ry = baseY + Math.sin(ang0) * reelDist;
    const n0 = ang0 + mountSign * (Math.PI / 2);
    const rcx = rx + Math.cos(n0) * 14;
    const rcy = ry + Math.sin(n0) * 14;
    // 스템 + 바디(기어박스)
    g.lineStyle(3.5, 0x23232a, 1);
    g.lineBetween(rx, ry, rcx, rcy);
    g.fillStyle(0x2a2a32, 1);
    g.fillCircle(rcx, rcy, 10);
    g.lineStyle(1.2, 0x4a4a55, 1);
    g.strokeCircle(rcx, rcy, 10);
    // 스풀 (로드 축 앞쪽 — 감긴 라인 표현) + 베일 암
    const spx = rcx + Math.cos(ang0) * 11;
    const spy = rcy + Math.sin(ang0) * 11;
    g.fillStyle(0x9aa4b0, 1);
    g.fillCircle(spx, spy, 6.5);
    g.fillStyle(0xe8e4da, 1);
    g.fillCircle(spx, spy, 4);
    g.lineStyle(1.5, 0xb8c2cc, 1);
    g.beginPath();
    // 371(6) 베일 암 — 열리면 반대쪽으로 젖혀진다(베이트 릴은 클러치라 그대로 · 아래 노브만)
    const bailFlip = this.bailOpen && InventoryStore.reelSpec?.kind !== 'bait' ? Math.PI : 0;
    g.arc(spx, spy, 8.5, ang0 - 1.15 + bailFlip, ang0 + 1.15 + bailFlip);
    g.strokePath();
    // 371(6) 앞 드랙 노브 — 스풀 앞 둥근 손잡이 · 칸만큼 돌아간 눈금(마우스 휠)
    {
      const dv = reelDragView();
      const kx = spx + Math.cos(ang0) * 6, ky = spy + Math.sin(ang0) * 6;
      g.fillStyle(0x3a3a44, 1); g.fillCircle(kx, ky, 4.2);
      g.lineStyle(1, 0xc9a24a, 1); g.strokeCircle(kx, ky, 4.2);
      const a = -Math.PI * 0.8 + (Math.PI * 1.6) * ((dv.notch - 1) / Math.max(1, dv.notches - 1));
      g.lineStyle(1.5, 0xffe28a, 1); g.lineBetween(kx, ky, kx + Math.cos(a) * 3.6, ky + Math.sin(a) * 3.6);
      this.reelKnobPos = { x: kx, y: ky };
    }
    // 핸들 — **로드 기준** 좌/우 (버트→팁 진행 방향에서 본 좌/우, 설정 연동)
    const handleN = ang0 + (this.reelHandleSide === 'left' ? -1 : 1) * (Math.PI / 2);
    const hx = rcx + Math.cos(handleN) * 15;
    const hy = rcy + Math.sin(handleN) * 15;
    g.lineStyle(2.5, 0x3a3a44, 1);
    g.lineBetween(rcx, rcy, hx, hy);
    g.fillStyle(0x8a8a96, 1);
    g.fillCircle(hx, hy, 3.8);

    // ── 원줄: 초릿대 끝 → 세트 top 앵커 (A-2 — 컨테이너 밖 동적 연결) ──
    // 세트가 딸려오면 원줄이 자연히 따라오고 길이·각도가 축소된다.
    // 굵기는 고정(scale 왜곡 없음 — TUNING.retrieve.mainLineWidth), 좌표만 매 프레임 갱신.
    // α = 채비α × mainLineAlphaFactor(0.5) — 물고기보다 2배 투명 (스펙 §3-2).
    //  수면 위 구간은 드리프트에서도 보이도록 하한(0.5×factor = 연한 반투명)을 둔다.
    //  색: 비파이트 = 연한 흰색(0xeef6ff) / 파이팅 = 텐션 색 (느슨 파랑/안전 초록/위험 빨강)
    const lineAlpha = Math.max(0.5, approachP) * TUNING.retrieve.mainLineAlphaFactor;
    let lineColor = 0xeef6ff;
    let drawAlpha = lineAlpha;
    if (this.fight) {
      const t = this.fight.tension;
      lineColor = cv(t < this.lastSafeMinPct ? 0x66b8ff : t > 80 ? 0xff5a4a : 0x4af2a1);
      drawAlpha = Math.max(lineAlpha, 0.75);   // 파이팅 텐션 피드백은 항상 또렷하게
    }
    g.lineStyle(TUNING.retrieve.mainLineWidth, lineColor, drawAlpha);
    g.lineBetween(px, py, this.groupTopWorld.x, this.groupTopWorld.y);
  }

  /**
   * 밑밥 파슬 시뮬 (B-2) — 각 파슬 위치의 조류(TidalCurrentEngine)로 (x, d) 드리프트
   * + z 침강 + 확산. 같은 parcel 데이터를 정면/수평/수직 세 뷰가 동시에 소비한다.
   */
  private updateChumParcels(dt: number, hoursNow: number): void {
    if (this.chumParcels.length > 0) {
      for (const pc of this.chumParcels) {
        const inf = this.tidal.calc({ x: pc.x, y: pc.d, z: pc.z }, 0, hoursNow);
        // rev2: 국소 지형(seabed.depthAt) 주입 — 관통 금지 + 접촉 시 코팅 시작 (§2-4)
        stepChum(pc, dt, { x: inf.force.x, d: inf.force.y }, this.cfg.zMaxM,
          (d) => this.seabed.depthAt(d));
      }
      // rev2: 수명(8s) 초과 or 코팅 페이드 종료 = 완전 제거
      this.chumParcels = this.chumParcels.filter((pc) => !isChumExpired(pc));
    }
  }

  /** 회전 타원 — 밑밥 rev2 3뷰 공용 (캔버스 변환으로 tilt 각도 회전 렌더, 스펙 §2-3) */
  private drawTiltedEllipse(
    g: Phaser.GameObjects.Graphics,
    cx: number, cy: number, rMajPx: number, rMinPx: number,
    tiltRad: number, color: number, alpha: number,
  ): void {
    g.save();
    g.translateCanvas(cx, cy);
    g.rotateCanvas(tiltRad);
    g.fillStyle(color, alpha);
    g.fillEllipse(0, 0, rMajPx * 2, rMinPx * 2);
    g.restore();
  }

  /** 수평뷰 좌표 매핑 (renderPlanView와 밑밥 수평뷰 렌더가 공유 — 단일 소스) */
  private planMapping(): { mx: number; my: number; s: number } {
    const maxD = Math.max(this.cfg.castDistanceM, this.distM, 12) * 1.15;
    const s = Math.min((PLAN_H - 46) / maxD, (PLAN_W / 2 - 16) / maxD);
    return { mx: PLAN_X + PLAN_W / 2, my: PLAN_Y + PLAN_H - 18, s };
  }

  /** 수심 게이지 z → 화면 y (renderDepthPanel과 밑밥 수직뷰가 공유) */
  private depthGaugeYOf(z: number): number {
    const bottomM = Math.max(0.5, this.cfg.zMaxM);
    return DP_GAUGE_TOP + (Phaser.Math.Clamp(z, 0, bottomM) / bottomM) * DP_GAUGE_H;
  }

  /**
   * 밑밥 rev2 — 수평뷰(top-down) + 수직뷰(수심 게이지) 파슬 렌더.
   * 원(circle)이 아니라 **속도벡터 방향으로 신장·회전한 타원** (§2-3) — 조류 따라
   * 비스듬히 흘러내리는 인상. 각 레이어는 창 사각형 마스크로 클립되어 밖으로 안 넘친다.
   */
  private renderChumSideViews(): void {
    const pg = this.chumPlanG;
    const dg = this.chumDepthG;
    pg.clear();
    dg.clear();
    if (this.chumParcels.length === 0) return;

    // ── 수평뷰 — 평면 (조류좌우 vx, 조류원근 vd) 방향 타원 ──
    const { mx, my, s } = this.planMapping();
    for (const pc of this.chumParcels) {
      const a = chumAlpha01(pc) * 0.55;
      if (a <= 0.012) continue;
      const cxp = mx + pc.x * s * 1.6;
      const cyp = my - pc.d * s;
      const vpx = pc.vx * 1.6, vpy = -pc.vd;
      const tilt = Math.abs(vpx) + Math.abs(vpy) > 0.0005 ? Math.atan2(vpy, vpx) : 0;
      const { rMajorM, rMinorM } = chumEllipseRadii(pc, Math.hypot(pc.vx, pc.vd));
      const sPx = s * 1.3;   // m → px (x 1.6s / d 1.0s 평균)
      this.drawTiltedEllipse(pg, cxp, cyp,
        Math.max(2.2, rMajorM * sPx), Math.max(1.6, rMinorM * sPx), tilt, 0xc9a86a, a);
    }

    // ── 수직뷰 — (조류좌우 vx, 침강 vz) 방향 틸트 타원 + 지형 코팅 (§3-B) ──
    const centerX = DP_BOX_X + DP_BOX_W / 2;
    const bottomM = Math.max(0.5, this.cfg.zMaxM);
    const pxPerMLat = 10;
    const pxPerMZ = DP_GAUGE_H / bottomM;
    const halfWinM = 12;
    const C = TUNING.chum;
    const maxTiltDev = Phaser.Math.DegToRad(C.tiltMaxDeg);
    for (const pc of this.chumParcels) {
      const dNear = Math.abs(pc.d - this.distM);
      if (dNear > 14) continue;
      const prox = 1 - dNear / 14;

      if (pc.contacted) {
        // 지형 코팅 — 접촉 d 주변 바닥 윤곽을 따라 얇은 갈색 밴드 (슬로프 따라 번짐, 2s 페이드)
        const coatT = Phaser.Math.Clamp((pc.ageSec - pc.contactAgeSec) / Math.max(0.001, C.coatMs / 1000), 0, 1);
        const coatA = 0.55 * (1 - coatT) * prox;
        if (coatA <= 0.015) continue;
        const winM = 1.5 + coatT * 2.5;
        dg.fillStyle(0xc9a56e, coatA);
        const step = 4;
        // 박스 x ↔ 거리 매핑 (renderSeabedSection과 동일: 좌측 = 멀리)
        const xAtDist = (d: number): number => centerX - ((d - this.distM) / halfWinM) * (DP_BOX_W / 2);
        const x0 = xAtDist(pc.d + winM), x1 = xAtDist(pc.d - winM);
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += step) {
          const d2 = Math.max(0, this.distM + ((centerX - x) / (DP_BOX_W / 2)) * halfWinM);
          const bedY = this.depthGaugeYOf(this.seabed.depthAt(d2));
          dg.fillRect(x, bedY - 3, step, 3.5);
        }
        continue;
      }

      const a = chumAlpha01(pc) * 0.5 * prox;
      if (a <= 0.012) continue;
      const cxp = centerX + (pc.x - this.rig.floatX) * pxPerMLat;
      const vpx = pc.vx * pxPerMLat, vpy = pc.vz * pxPerMZ;
      // 틸트 = 속도 방향 — 수직(90°)에서 tiltMaxDeg 이내로만 눕힘 (완전 수평 과회전 방지)
      let tilt = Math.abs(vpx) + Math.abs(vpy) > 0.0005 ? Math.atan2(vpy, vpx) : Math.PI / 2;
      tilt = Math.PI / 2 + Phaser.Math.Clamp(tilt - Math.PI / 2, -maxTiltDev, maxTiltDev);
      const { rMajorM, rMinorM } = chumEllipseRadii(pc, Math.hypot(pc.vx, pc.vz));
      this.drawTiltedEllipse(dg, cxp, this.depthGaugeYOf(pc.z),
        Math.max(2.6, rMajorM * pxPerMZ), Math.max(2, rMinorM * pxPerMZ), tilt, 0xc9a86a, a);
    }
  }

  /**
   * 밑밥 레이어 렌더 (B-1·B-4) — ① 파슬 구름 (정면 뷰: 침강+드리프트+확산)
   * ② 투척점 스냅 행 (중앙 1 + 좌우 6 — 커서 X 최근접 강조)
   * ③ 선택 투척점의 예측 드리프트 고스트 + 동조 피크 마커.
   */
  private renderChumLayer(): void {
    const g = this.chumG;
    g.clear();

    // ── 정면뷰 = 표면 착수 확산(스며듦)만 (rev2 §3-C — 구 침강 구름 원 제거) ──
    // 착수점 수면에서 타원이 가로로 번지며 seepFadeMs 동안 스며들 듯 소멸.
    // 깊은 침강 표시는 수직뷰(수심 게이지)가 전담 — 정면에 큰 원이 떠다니지 않는다.
    const fg = this.chumFrontG;
    fg.clear();
    const FS = TUNING.frontSplash;
    this.chumParcels.forEach((pc, i) => {
      const tMs = pc.ageSec * 1000;
      if (tMs >= FS.seepFadeMs) return;
      const t = tMs / FS.seepFadeMs;
      const sx = this.screenX(pc.x);
      if (sx < -60 || sx > GAME_WIDTH + 60) return;
      const sy = this.surfaceYAt(pc.d) + 3;   // 표면 유지 — 아래로 내려가지 않음
      const lean = (this.lastTidal?.force.x ?? 0) * FS.leanK;
      // 갈색 확산 타원 2~3겹 — 조류 쪽으로 살짝 기울고(leanK) 흘러가며 페이드
      for (let k = 0; k < 3; k++) {
        const rx = 7 + k * 6 + t * 34;
        const ry = Math.max(1.2, 3 + k * 1.2 - t * 1.5);
        const a = TUNING.chum.alphaStart * (1 - t) * (0.30 - k * 0.08);
        if (a <= 0.012) continue;
        this.drawTiltedEllipse(fg, sx + lean * (8 + k * 6) * t, sy + k * 1.5, rx, ry, lean * 0.25, 0x9a7b4f, a);
      }
      // 알갱이 점묘 (스며듦 동안만 — 결정적 배치)
      fg.fillStyle(0xc9a86a, 0.4 * (1 - t));
      for (let k = 0; k < 5; k++) {
        const aa = i * 2.4 + k * 1.26;
        fg.fillCircle(sx + Math.cos(aa) * (6 + t * 22), sy + Math.sin(aa) * 2.2, 1.3);
      }
    });

    // ── 투척점 행 + 예측 고스트 — 드리프트 상태 + 배합 밑밥 보유 시에만 ──
    this.chumPredPeak = -1;
    if (this.fpState !== 'drift' || this.guideHub) return;
    if (!InventoryStore.hasCooler() || CoolerStore.chumRemaining <= 0) return;

    const xs = this.chumSnapXs();
    const rowY = this.surfaceYAt(this.distM);
    // 커서 X 최근접 스냅 (높낮이 무시)
    const px = this.input.activePointer.x;
    let bi = this.chumThrowIdx;
    let bd = Number.POSITIVE_INFINITY;
    xs.forEach((x, i) => {
      const d = Math.abs(this.screenX(x) - px);
      if (d < bd) { bd = d; bi = i; }
    });
    this.chumThrowIdx = bi;

    xs.forEach((x, i) => {
      const sx = this.screenX(x);
      if (i === bi) {
        g.lineStyle(1.6, 0xffe28a, 0.95);
        g.strokeCircle(sx, rowY, 7);
        g.fillStyle(0xff5a3c, 1);
        g.fillCircle(sx, rowY, 3.4);
      } else {
        g.fillStyle(0xff5a3c, 0.7);
        g.fillCircle(sx, rowY, 2.6);
      }
    });

    // ── 예측 드리프트 고스트 (조준) — 침강+조류 궤적 점선 + 동조 피크 마커 ──
    if (!TUNING.chumThrow.predictGhost) { this.chumPredPeak = -1; return; }
    const hoursNow = this.tideClockHours();
    const inf = this.tidal.calc({ x: xs[bi], y: this.distM, z: Math.min(2, this.rig.baitZ) }, 0, hoursNow);
    const pred = predictChumPath(
      xs[bi], this.distM, { x: inf.force.x, d: inf.force.y },
      { x: this.rig.baitX, d: this.distM, z: this.rig.baitZ },
      this.cfg.zMaxM,
      CoolerStore.chumTypeKey(),   // 현재 배합의 밑밥 종류 (침강/확산/조류 친화)
      40, 0.5,
      (d) => this.seabed.depthAt(d),   // rev2: 예측도 지형 접촉(코팅 정지) 반영
    );
    this.chumPredPeak = pred.peakSync;
    g.lineStyle(1, 0xffe28a, 0.5);
    for (let k = 0; k + 1 < pred.path.length; k += 2) {   // 2스텝 중 1 = 점선
      const a = pred.path[k], b = pred.path[k + 1];
      g.lineBetween(
        this.screenX(a.x), this.depthY(a.z, this.surfaceYAt(a.d)),
        this.screenX(b.x), this.depthY(b.z, this.surfaceYAt(b.d)),
      );
    }
    // 동조 피크 별 마커 (밑밥=미끼 교차 지점)
    const pk = pred.path[pred.peakIndex];
    const pkx = this.screenX(pk.x);
    const pky = this.depthY(pk.z, this.surfaceYAt(pk.d));
    g.lineStyle(1.6, 0x7fe6b0, 0.95);
    g.lineBetween(pkx - 6, pky, pkx + 6, pky);
    g.lineBetween(pkx, pky - 6, pkx, pky + 6);
    g.lineBetween(pkx - 4, pky - 4, pkx + 4, pky + 4);
    g.lineBetween(pkx - 4, pky + 4, pkx + 4, pky - 4);
  }

  private flashState(msg: string): void {
    this.stateText.setText(msg);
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
   * 쿨러의 매질(해수/얼음) 규칙에 따라 신선도가 진행된다.
   */
  private exitToField(): void {
    // 188차 — 밑걸림 대처를 고르는 중에 나가면(ESC·그만하기) 채비가 바위에 박힌 채 손실 없이
    //   빠져나갔다(AG ②d). 박힌 줄을 두고 떠나는 것은 끊는 것과 같다 — [끊기]로 처리하고,
    //   결과 화면이 뜬 뒤 평소처럼 복귀한다(failAndExit가 다시 이 함수를 부른다).
    if (this.snagChoice) { this.resolveSnag('break'); return; }
    // 207차 — 걸린 채로는 감아 들일 수 없다 — 먼저 대처한다
    if (this.snagStuck && this.fpState === 'drift') { this.onSnagged(); return; }
    fadeOutThen(this, () => {
      this.scene.stop();
      this.scene.resume('RegionFieldScene');
    }, 240, [2, 12, 24]);
  }
}
