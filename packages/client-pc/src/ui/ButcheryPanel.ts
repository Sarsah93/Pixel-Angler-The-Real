/**
 * @file ButcheryPanel.ts
 * @description 회 뜨기(활어 손질~삼면뜨기~박피) 미니게임 패널
 *
 * UtilizationPanel 요리 탭 도마의 [손질 시작]에서 열린다.
 * 로직/판정은 전부 core(ButcheryProcess/evaluateCut)가 담당하고,
 * 이 패널은 **방향 상태 렌더(파라메트릭 생선 템플릿) + 입력 수집 + 연출**만 한다.
 *
 * 인터랙션 프리미티브:
 *  - tap(시메): 뇌 지점 클릭
 *  - guided_cut: 노란 점선 가이드를 따라 드래그 트레이스 (커버율·이탈 판정은 core)
 *  - drag_fill(비늘)/scoop(내장): 영역을 문질러 채움
 *  - wash: 버튼 (세척/얼음물)
 *  - peel(박피): 꼬리 손잡이를 잡고 왼쪽으로 당김 (각도·거리 → 품질)
 * 방향 전환은 하단 Orient 버튼 — 잘못된 방향이면 칼질 비활성 + 힌트.
 */

import Phaser from 'phaser';
import {
  ButcheryProcess, CutPoint, OrientationState, ButcheryStage, ButcheryPrimitive,
  orientationLabel, ButcheryOrientation, ROTATION_LABEL, BoardRotation, FISH_DATABASE, BUTCHERY_PROFILES, getButcheryFamily,
  computeFilletYield, getBestKnife, KnifeSpec,
  TUNING,
  SASHIMI_GUIDE_GROUP, SASHIMI_GUIDE_SHEET, LIVE_STAGE_GUIDE,
  guideCutByKey,
  WHOLE_FISH_SECTIONS, sectionsForSpecies, resolveButcherySections, ButcherySectionDef, ButcherySectionYield,
  primitiveInput, CEPH_BYPRODUCTS, cephByproductIcon, CephByproductId, getCephalopodProfile,
  GRADE_XP_MULT, BUTCHERY_NATIVE_ART_SPECIES, blindSideStain,
  isBodyGuideStage, butcheryGuideFamilyKey, remapGuidePoint, EEL_GUIDE, stageGuideRemap, filletGuideView, invertGuideRemap,
  butcheryProfileFor, buildButcheryStages, applyGuideOverrides, LOIN_BLOCKS, LOIN_MASS_SHARE, LOIN_TRIM_SHARE,
  loinValueShare, loinSakuPieces, loinSakuUnits, loinSakuCuts, loinBlockOfTask, loinBlockIndex, loinTrimBlockOf,
  BUTCHERY_GUIDE_OVERRIDES, formatGramsKo, yieldsKama, kamaTrimSideOf, KAMA_MEAT_SHARE, kamaMeatUnits, KAMA_BLOCK_SLOTS, pectoralLineOf,
} from '@tra/core';
import type { ButcheryGuideOverride, GuideFrameRemap, LoinPart, LoinSide, LoinStageOptions, ButcheryProfile, KamaGeometry } from '@tra/core';
import {
  drawLoinSide, drawLoinBlocks, loinColumnsFor, loinSideGeometry, loinShapeFromLines, loinNakaochiLine, ensureLoinTexture, loinIconKey,
  type LoinColumns, type LoinSideState, type LoinBlocksState, type LoinGuideShape,
} from './LoinArt.js';

/** 328 — 해체 측면 선의 기준 어종(사용자가 1m급 잿방어에서 확정한 선을 모든 해체 어종에 같은 모양으로 놓는다) */
const LOIN_GUIDE_REFERENCE = 'greater_amberjack';
import { devGuideOverrides, loadDevGuideOverrides, postDevGuideOverride } from './DevGuideCaptures.js';
import { drawKamaHead, drawKamaBlocks, pectoralFinMask, withoutPectoralFin, type KamaPrep, type KamaSide } from './KamaArt.js';
import { drawEelBoard, ensureEelTrimTexture, type EelBoardState } from './EelBoard.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { cv, cvCss, shapeCuesOn } from './ColorAssist.js';
import { InventoryStore, InvItem } from '../store/InventoryStore.js';
import { GameState } from '../store/GameState.js';
import { DraggablePanel, applyScreenFixed } from './DraggablePanel.js';
import { GuideTour, maybeStartTour, type TourOptions } from './GuideTour.js';
import { fitTextHeight, clampTextWidth } from './TextFit.js';
import { getFishColors } from './FishTemplateRenderer.js';
import { isHeadRight } from '../data/FishTextures.js';
import { trimHeadIconKey, trimSpineIconKey, trimKamaIconKey, trimFleshIconKey, trimKamaMeatIconKey, ensureTintedFillet } from './TrimPartIcons.js';
import { drawPixelButcherFish, butcherSpritesFor, computeFishFrame, butcherFamilyOf, butcherGuideFrame, butcherFilletFrames, butcherPinLine, butcherTailLines, butcherVariantFrame, BUTCHER_FISH_W0, BUTCHER_FISH_H0, type ButcherIndividual, type PixelFishState } from './PixelButcherFish.js';
import { speciesFilletIconKey } from './FilletSpeciesIcons.js';
import { SASHIMI_GUIDE_TEXTURE, guideFrameName, hasGuideFrames } from '../data/SashimiGuideFrames.js';
import {
  drawCephalopodFish, CephFishState, CEPH_VIEW_LABEL, cephStageSprite, cephFitRect,
  cephHasDragFrames,
} from './CephalopodFish.js';
import type { PixelFishSprite } from '../data/PixelFishSprites.js';
import { playSfx } from '../audio/SfxBank.js';
import { worldLabelStyle, WORLD_LABEL_WARN } from './WorldLabel.js';

/**
 * 어류 트리 전용 뷰 좁히기 — 이 패널의 어류 경로는 항상 어류 5종 뷰(OrientationState)만 낸다.
 * 두족류 9종 뷰는 별도 렌더러가 담당하므로, `ButcheryOrientation` 위드닝(v3.1) 이후의 경계 어댑터.
 */
const asFishOri = (o: ButcheryOrientation): OrientationState => o as OrientationState;

// 315차 — dev F9 [확정] 좌표를 게임을 켤 때 한 번 받아 둔다(dev 서버가 없으면 조용히 건너뛴다)
if (import.meta.env.DEV) void loadDevGuideOverrides();

const PANEL_W = 1080;
/** 656 = 세로 생선(90° 회전)이 도마 밖으로 자연스럽게 튀어나올 하단 여유 확보 (화면 720 안 — 32~688) */
const PANEL_H = 656;

export interface ButcheryCallbacks {
  onClose: () => void;
  /** 손질 완료 — 필렛 지급/원본 소모까지 끝난 뒤 호출 (도마 비우기용) */
  onComplete: () => void;
  /** [다음 생선 손질] — 인벤토리의 다음 finfish 어획물로 이어서 손질 (연속 흐름, P1-4). 없으면 미제공 */
  onNext?: () => void;
  /**
   * 재장착 시작 섹션 — 껍질 붙은 필렛을 도마에 올리면 `'sec_peel'`로 시작한다.
   * 그 앞 섹션·작업은 모두 완료 처리된다 (원물이 아니라 중간 산출물이므로).
   */
  resumeSectionId?: string;
}

/** 도마에 올린 그 개체 — 크기 · 암수 · 넙치류 배의 얼룩(410(5)) */
const butcherIndivOf = (speciesId: string, it: InvItem): ButcherIndividual => ({
  lengthCm: it.lengthCm, sex: it.sex, stain: blindSideStain({ speciesId, lengthCm: it.lengthCm ?? 0, weightG: it.weightG ?? 0, catchMethod: it.catchMethod }),
});

export class ButcheryPanel extends DraggablePanel {
  private source: InvItem;
  private process: ButcheryProcess;
  private cbs: ButcheryCallbacks;
  /** 보유 최고 회칼 (null이면 회뜨기 단계 잠금) */
  private knife: KnifeSpec | null;
  /** 결과 처리 완료 후 추가 입력 차단 */
  private done = false;

  // 생선 렌더 영역 (패널 로컬) — 가로 배치 기준값
  private static readonly FISH_X0 = 56;
  private static readonly FISH_Y0 = 190;
  private static readonly FISH_W0 = BUTCHER_FISH_W0;
  private static readonly FISH_H0 = BUTCHER_FISH_H0;
  /**
   * 90° 회전 시 생선 축소율 — **도마는 가로 그대로 두고 생선만 세로로 돌린다**
   * (사용자 지시 2026-08-06 — 구 "도마 프레임 자체를 세로로 세우는" 방식 폐기).
   * 생선이 도마 밖으로는 튀어나와도 되지만(사용자 승인 — 실물처럼 머리/꼬리가 도마를 넘음)
   * **손질 창 안에는 들어와야 한다**: 0.55 → 세로 308px(141~449) — 상단 작업 패널(하단 ≈130)과
   * 하단 상태줄(≈455)을 피한다. PANEL_H 656 확장과 한 쌍으로 잡은 값.
   */
  private static readonly ROT_SCALE = 0.55;

  /** 생선이 세로로 서 있는가 (90·270°) — 도마는 회전과 무관하게 가로 고정 */
  private get rotated(): boolean {
    const r = this.renderedRotation;
    return r === 90 || r === 270;
  }
  /** 도마 중심 (회전과 무관하게 고정) */
  private get boardCx(): number { return ButcheryPanel.FISH_X0 + ButcheryPanel.FISH_W0 / 2; }
  private get boardCy(): number { return ButcheryPanel.FISH_Y0 + ButcheryPanel.FISH_H0 / 2; }

  // 도마 rect — **항상 가로 고정**. 도마 프레임·오버레이·플래시·dev 목록 등
  // 레이아웃 앵커는 전부 이 rect를 쓴다 (회전해도 UI가 밀리지 않는다).
  private get boardX(): number { return ButcheryPanel.FISH_X0; }
  private get boardY(): number { return ButcheryPanel.FISH_Y0; }
  private get boardW(): number { return ButcheryPanel.FISH_W0; }
  private get boardH(): number { return ButcheryPanel.FISH_H0; }

  // 회전이 반영된 **생선** rect — 유도선(toPanelPx)·입력(toNorm)·스프라이트 렌더만 공유한다.
  private get fishW(): number {
    const S = ButcheryPanel.ROT_SCALE;
    return this.rotated ? Math.round(ButcheryPanel.FISH_H0 * S) : ButcheryPanel.FISH_W0;
  }
  private get fishH(): number {
    const S = ButcheryPanel.ROT_SCALE;
    return this.rotated ? Math.round(ButcheryPanel.FISH_W0 * S) : ButcheryPanel.FISH_H0;
  }
  private get fishX(): number { return Math.round(this.boardCx - this.fishW / 2); }
  private get fishY(): number { return Math.round(this.boardCy - this.fishH / 2); }

  /**
   * 좌표 정규화 기준 rect — 유도선(`toPanelPx`)·입력(`toNorm`)·F9 핸들이 전부 이걸 쓴다.
   *
   * 어류는 생선 rect 그대로(회귀 없음). **두족류만** 실사 스프라이트가 실제로 차지하는
   * rect로 좁힌다 — 뷰마다 종횡비가 0.27~2.6으로 흔들려서, 도마 rect를 기준으로 두면
   * 좌표 0~1이 오징어 몸이 아니라 빈 도마까지 덮고 `tolerance`의 실제 관대함도 뷰마다
   * 달라진다. (스프라이트가 없으면 = 파라메트릭 폴백이라 생선 rect가 곧 피사체다.)
   */
  private get subjectRect(): { x: number; y: number; w: number; h: number } {
    const base = { x: this.fishX, y: this.fishY, w: this.fishW, h: this.fishH };
    if (!this.process.cephalopod) return base;
    // ⚠ peelDragT를 넣지 않는다 — 드래그로 프레임이 바뀌어도 좌표 기준(캐노니컬)은
    //   스테이지 시작 프레임 고정 (F9 실측·유도선·판정이 한 프레임에 정착).
    const spr = cephStageSprite({
      stageId: this.process.stage?.id,
      finPathsDone: this.process.donePathIndices.size,
      finished: this.process.finished,
      octopus: this.process.profile.speciesId.includes('octopus'),
    });
    if (!spr) return base;
    const rot = this.renderedRotation;
    if (rot === 0) return cephFitRect(base, spr);
    // 회전 배치 (092차 — 껍질 들추기 270° · 마무리 90°): 스프라이트는 회전 전 도마 공간에
    // 맞춰 그린 뒤 캔버스 변환으로 돌린다(drawFish와 동일 수식). 화면 점유 rect = 변환 후 풋프린트.
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const fit = cephFitRect({ x: 0, y: 0, w: W0, h: H0 }, spr);
    const s = this.cephRotScaleFor(spr);
    const vert = rot === 90 || rot === 270;
    const fw = (vert ? fit.h : fit.w) * s;
    const fh = (vert ? fit.w : fit.h) * s;
    return { x: this.boardCx - fw / 2, y: this.boardCy - fh / 2, w: fw, h: fh };
  }

  /**
   * 두족류 회전 배치 목표 높이 — 사진마다 피사체 크롭 배율이 달라 "도마에 맞춤 + 예산 클램프"
   * 방식이면 프레임 전환 때 크기가 널뛴다(096차 사용자 리포트 "같은 에셋인데 갑자기 작아짐" ·
   * "도마 밖으로 벗어남"). **표시 중 스프라이트의 회전 후 세로 길이를 고정 목표로** 맞춘다.
   * 250 < 예산 308(= FISH_W0 × ROT_SCALE) — 창 침범 없음.
   */
  private static readonly CEPH_ROT_TARGET_H = 250;

  /** 해당 스프라이트를 회전 배치할 때의 스케일 (세로 길이 = CEPH_ROT_TARGET_H) */
  private cephRotScaleFor(spr: PixelFishSprite): number {
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const fit = cephFitRect({ x: 0, y: 0, w: W0, h: H0 }, spr);
    return fit.w > 0 ? ButcheryPanel.CEPH_ROT_TARGET_H / fit.w : 1;
  }

  // ── 넙치류 포 뜨기 — 칼 팔로우 연출 (84차. 사용자 공정 재정의 2026-08-06) ──
  //  유저가 드래그한 자리(= 칼길과 칼의 접점)를 **딜레이 후 사시미칼 스프라이트가 천천히
  //  따라오고**(칼끝은 살에 파묻혀 비표시), 칼이 지나간 구간부터 살이 두더지처럼 들린다.
  //  컷 성공 시 경로 끝까지 자동 진행(그동안 입력 차단 = actionAnim) 후 완료 처리 실행.
  //  구 "칼질 후 일괄 벌어짐 보간"(80차 flatOpenAnim)은 이 시스템이 대체·폐지.
  private knifeImg: Phaser.GameObjects.Image | null = null;
  private knifeFx: {
    stageId: string; half: 'up' | 'dn';
    path: CutPoint[];                        // 가이드 경로 (도마 정규화)
    pts: [number, number][];                 // 패널 px 변환 경로점
    cum: number[]; total: number;            // 호길이 테이블 (px)
    travel: number;                          // 칼 진행 호길이
    delayedMax: number;                      // 딜레이 반영된 드래그 목표 호길이
    samples: { s: number; t: number }[];     // 드래그 샘플 (딜레이 추종)
    finishing: boolean;                      // 성공 — 경로 끝까지 자동 진행 중
    fromDepth: number; toDepth: number;      // 벌어짐 깊이 (이 스테이지 전 → 후)
  } | null = null;
  private knifeEvent?: Phaser.Time.TimerEvent;

  private fishG!: Phaser.GameObjects.Graphics;
  private guideG!: Phaser.GameObjects.Graphics;
  private traceG!: Phaser.GameObjects.Graphics;
  private uiC!: Phaser.GameObjects.Container;

  // 트레이스/드래그 상태
  private tracing = false;
  private tracePoints: CutPoint[] = [];
  private lastFillPt: CutPoint | null = null;
  private peelStart: CutPoint | null = null;
  /**
   * 껍질 뜯기(peel) 드래그 진행 (0~1) — 잡은 지점에서 스윕 방향으로 끌어낸 비율.
   * 두족류 뜯기 ①/②의 진행 프레임(온전→4.1 / 4.1→합성B)이 이 값을 본다. doRefresh가 리셋.
   */
  private peelDragT = 0;
  private lastPeelDrawMs = 0;
  /** 문어 소금 치대기 — 굵은소금 소모 완료 여부 (세션당 1회 차감. 097차) */
  private octoSaltPaid = false;
  /** 두족류 액션 연출 중간 프레임 (내장 뽑기 lift1→lift2) — 연출 재생 동안만, doRefresh가 해제 */
  private cephAnimOverride?: string;
  /**
   * 연출 중 표시 스테이지 고정 (096차) — advance()가 먼저 실행돼 process.stage는 이미 다음
   * 스테이지다. 연출이 끝나기 전 다음 뷰 분기(3분할 조각 등)로 넘어가지 않게 옛 id를 잡아둔다.
   */
  private cephAnimStageId?: string;
  /** 머리부 3분할 — 방금 그은 선의 밀림 연출 (연출 후반 0→1) + 연출 중 완료선 스냅샷 */
  private headSplitAnim: { idx: number; t: number } | null = null;
  private headSplitDoneSnap: number[] | null = null;
  /**
   * 화면에 표시 중인 도마 회전 — `renderedOrientation`의 회전판 (092차).
   * 두족류는 advance()가 회전을 자동 스냅하는데, 연출(pendingAfterAction) 중에는 옛 회전으로
   * 계속 그려야 좌표(rotNorm/subjectRect)와 스프라이트가 어긋나지 않는다. doRefresh가 동기화.
   */
  private renderedRotation: BoardRotation = 0;
  /** 스윕 커버리지 게이지 상태 (drag_fill·scoop) — 스테이지 단위 */
  private sweepCoverStage = '';
  /** 317 — 표본을 만든 스윕 경로의 지문(F9로 선을 옮기면 표본을 다시 만든다) */
  private sweepCoverSig = '';
  private sweepCover: { pts: CutPoint[]; hit: boolean[] } | null = null;
  /** 비늘 튐 파티클 (드래그 중 커서 위치마다 생성 — destroy 시 일괄 정리) */
  private flakes = new Set<Phaser.GameObjects.Rectangle>();
  private lastFlakeMs = 0;
  /** 장뜨기 벌어짐 — 액션 연출 중 표시할 단계(연출이 끝나면 해제). mirrorX = 방금 자른 필렛(1/2면) */
  private filletOpen: { view: 'dorsal' | 'belly'; state: number; mirrorX: boolean } | null = null;
  /** 다음 액션 연출에서 적용할 벌어짐 단계 (칼이 지나간 뒤 벌어지도록 지연 적용) */
  private filletOpenPending: { view: 'dorsal' | 'belly'; state: number; mirrorX: boolean } | null = null;
  /**
   * 작업/섹션 완료 처리(전환·부산물 팝업·작업 선택)를 **연출 완료 후**로 미루는 큐.
   * 액션 연출/뒤집기 재생 중에 스프라이트가 다음 상태로 먼저 바뀌거나 팝업이 뜨지 않도록
   * (사용자 지시 2026-07-30 — "연출이 다 끝난 뒤에 이미지 전환"). onComplete에서 실행.
   */
  private pendingAfterAction: (() => void) | null = null;

  // 연출 상태 플래그 (렌더 전용)
  private scaledSides = 0;
  private headOff = false;
  private washCount = 0;

  // 뒤집기 연출 상태 — 화면에 그려진 방향(process.orientation과 다르면 flip 연출 후 동기화)
  private renderedOrientation: OrientationState = 'BASE';
  private flipping = false;
  private flipTweens: Phaser.Tweens.Tween[] = [];

  private butcheryMoveHandler: (p: Phaser.Input.Pointer) => void;
  private butcheryUpHandler: (p: Phaser.Input.Pointer) => void;
  private keyHandler: (ev: KeyboardEvent) => void;

  // 삼면뜨기 픽셀 가이드 (선행 9컷 + 본편 38컷 시트) — 돔류 + 프레임 등록 시에만 활성
  private guideSpeciesOk = false;
  /** 313 — 어종군 대표 그림 rect → 이 어종 그림 rect(측면 유도선 옮기기) · 315 [군 확정]이 거꾸로 옮길 때도 쓴다 */
  private guideFrame: GuideFrameRemap | undefined;
  /** 328 — 어종 확정 좌표를 잰 그림(기본 개체) → 이 개체의 그림(돌돔 수컷 · 용치놀래기 수컷 — 같은 그림이면 없다) */
  private speciesFrame: GuideFrameRemap | undefined;
  /** 316 — 필렛 뷰(갈빗대 · 지아이뼈 · 박피) 유도선을 어종 필렛 그림 자리로(core `filletFrames`) */
  private filletFrames: ReturnType<typeof butcherFilletFrames>;
  private sheetViewer?: Phaser.GameObjects.Container;

  // ── 가이드/액션 애니메이션 (2026-07-29 — 2s 기본, TUNING.butchery.*AnimMs로 조율) ──
  private guideAnimG!: Phaser.GameObjects.Graphics;
  private actionAnimG!: Phaser.GameObjects.Graphics;
  private guideAnimTween?: Phaser.Tweens.Tween;
  private actionTween?: Phaser.Tweens.Tween;
  /** 액션 연출 재생 중 — 입력 차단 (flipping과 동일 계열 가드) */
  private actionAnim = false;
  /**
   * 가이드 끄기 — true면 외곽 화살표 큐(유도 연출)를 숨긴다.
   * **유도선(drawGuide)은 토글과 무관하게 항상 표시.** GameState.flags에 영속.
   */
  private guideOff = false;

  // ── 자유 손질 섹션 컨트롤러 (2026-07-30 개편 — 달성도 기반 작업 선택) ──
  //  체형별 트리 — round = 삼면뜨기(WHOLE_FISH_SECTIONS) / flat = 다섯장뜨기 (constructor에서 선택)
  private sections: ButcherySectionDef[] = WHOLE_FISH_SECTIONS;
  private sectionIdx = 0;
  private doneStages = new Set<string>();
  /** taskId → 스트로크 정확도 누적 */
  private taskAcc = new Map<string, number[]>();
  /** taskId → 완료 정확도 % (도장) */
  private doneTasks = new Map<string, number>();
  private activeTaskId: string | null = null;
  /** anyOrder 섹션에서 작업 선택 대기 중 — 손질 입력 차단 */
  private awaitingSelect = false;
  /**
   * 이번 세션에서 **즉시 지급**한 부산물 로그 — [id, qty].
   * (구 "레저 적립 후 정산 시 일괄 지급" 구조 폐지 — 사용자 지시 2026-08-03 "과정마다 지급".
   *  체크포인트 전 이탈 시 원물 복구 규칙은 이 로그로 **지급분을 회수**해 유지한다.
   *  손질 중엔 인벤토리를 열 수 없어(모달) 회수 시점에 아이템이 이미 소비됐을 수 없다.)
   */
  private grantedLog: { id: string; qty: number }[] = [];
  /** 손질 종료 가능 체크포인트 (none = 이탈 시 원물 복구) */
  private checkpoint: 'none' | 'fillets' | 'ribs' = 'none';
  private byproductPopup?: Phaser.GameObjects.Container;
  /** 부산물 팝업 확인 후 이어질 진행 (작업 완료 → 남은 작업 선택 / 섹션 완료 → 다음 섹션) */
  private byproductDone?: () => void;

  // ── 가이드선 편집 (dev 전용, F9) — 핸들 드래그 + **곡선 그리기** + 좌표 복사 ──
  private editMode = false;
  private editDragIdx = -1;
  private editHandles: { pt: CutPoint; sx: number; sy: number }[] = [];
  private editHandleG?: Phaser.GameObjects.Graphics;
  private editReadout?: Phaser.GameObjects.Text;
  /** 곡선 그리기 모드 — 도마 위 드래그로 자유곡선을 그려 경로 전체를 교체 */
  private editDraw = false;
  /** 곡선 그리기 중 캡처된 원시 궤적 (정규화) */
  private editDrawPts: CutPoint[] = [];
  private editDrawG?: Phaser.GameObjects.Graphics;
  /** 곡선 리샘플 점 수 (그리기 커밋 시 이 개수로 균등 리샘플) */
  private editCurveN = 7;
  /** 편집 중인 유도선 인덱스 (다중 유도선 — 지느러미 등/뒷/가슴) */
  private editLineIdx = 0;
  /** 합성 스윕선(비늘/내장/박피)의 편집 오버라이드 — stage.id별 편집 가능 배열 */
  private sweepOverride = new Map<string, CutPoint[]>();

  /** dev 개별 작업 목록 확장 (좌측 하단) */
  private devExpand = false;
  /** 중간 산출물 재장착으로 시작했는가 (박피부터 등) — 정산 로직 분기 */
  private resumed = false;

  // ── 317 4덩어리 해체 ──
  /** 해체 측면 몸통 열 기하(그림 · 유도선 한 식) */
  private loinCols?: LoinColumns;
  /** 이 세션의 덩어리 · 사쿠 id 번호(덩어리 id를 미리 알아야 다듬기에서 바꿔 낼 수 있다) */
  private loinSeq = 0;
  /** 덩어리마다 사쿠 수(번호 0~3) */
  private loinSakuN: number[] = [3, 3, 3, 3];
  /** 사쿠 지급 뒤 가방에서 뺄 덩어리 id(팝업 확정 때) */
  private pendingLoinBlockId?: string;
  /** 317 — 이 세션에 지급한 사쿠 토막 수(결과 창 — 해체는 슬라이스 대신 사쿠) */
  private loinSakuGranted = 0;
  /** 333 — 껍질 붙은 가마살 덩이를 다시 올린 세션(덩이 하나 도려내기) */
  private kamaResume = false;
  /** 333 — 이 세션에서 도려낸 횟감 가마살 수 · 팝업 확정 때 뺄 덩이 id */
  private kamaMeatGranted = 0;
  private pendingKamaBlockId?: string;
  /** 333 — 공정을 짓기 전에 미리 구운 가마살 기하(덩이 뷰 배율 후보를 지느러미 길이까지 넣어 고르는 데 쓴다) */
  private kamaPreGeo?: KamaGeometry;

  /** 인벤토리 칸 부족으로 지급하지 못한 부산물 이름 (결과 화면 경고) */
  private grantFailed: string[] = [];

  // ── 박피 톱질 연출 — 드래그하는 동안 칼이 제자리에서 위아래로 왕복 ──
  private peelSawPhase = 0;
  private peelSawEvent?: Phaser.Time.TimerEvent;

  // ── 좌표 로그 스크롤 (마더 HUD 안 — 넘치면 스크롤바) ──
  private editLogRect?: { x: number; y: number; w: number; h: number };
  private editLogBarG?: Phaser.GameObjects.Graphics;
  private editLogScroll = 0;
  private editLogMax = 0;

  constructor(scene: Phaser.Scene, source: InvItem, cbs: ButcheryCallbacks) {
    super(scene, {
      x: (GAME_WIDTH - PANEL_W) / 2,
      y: (GAME_HEIGHT - PANEL_H) / 2,
      width: PANEL_W, height: PANEL_H,
      title: '손질하기',   // create 이후 refreshTitle()이 '손질하기 — {작업} ({어종}, 무게, 길이)'로 갱신
      onClose: cbs.onClose, dim: true, depth: 900,
    });
    this.source = source;
    InventoryStore.setTradedLineage(!!source.traded);   // 233차 — 거래로 받은 원물이면 산출물도 거래품 계보
    this.cbs = cbs;

    const speciesId = source.speciesId ?? this.guessSpecies(source);
    // 313 — 도마가 어종 실사 그림을 그리면 측면 유도선을 그 그림 자리로 옮긴다(core `guideFrame`)
    this.guideFrame = butcherGuideFrame(speciesId, { lengthCm: source.lengthCm, sex: source.sex },
      ButcheryPanel.FISH_W0, ButcheryPanel.FISH_H0);
    // 316 — 어종 필렛 그림(Gemini)이 있으면 갈빗대 · 지아이뼈 · 박피 선도 그 그림 자리로
    this.filletFrames = butcherFilletFrames(speciesId, ButcheryPanel.FISH_W0, ButcheryPanel.FISH_H0);
    // 321 — 지아이뼈 분리 선은 그 어종 한 면 필렛 그림의 혈합육 줄(그림에서 잰 것 — F9 확정이 있으면 그것이 먼저)
    const pinLine = butcherPinLine(speciesId, ButcheryPanel.FISH_W0, ButcheryPanel.FISH_H0);
    // 328 — 꼬리 칼집 선은 그림의 꼬리 자루 · 개체 그림이 기본 그림과 다르면 어종 확정 좌표를 그 그림 자리로
    const indiv = { lengthCm: source.lengthCm, sex: source.sex };
    const tailLines = butcherTailLines(speciesId, indiv, ButcheryPanel.FISH_W0, ButcheryPanel.FISH_H0);
    this.speciesFrame = butcherVariantFrame(speciesId, indiv, ButcheryPanel.FISH_W0, ButcheryPanel.FISH_H0);
    // 317 — 손질 공정은 크기로도 갈린다(대방어급 · 참다랑어 = 4덩어리 해체 — `butcheryProfileFor`)
    // 333 — 껍질 붙은 가마살 덩이는 언제나 해체 공정의 「가마살 도려내기」로(옛 덩이는 길이가 적혀 있지 않다 — 길이로 가르지 않는다)
    this.kamaResume = ButcheryPanel.isKamaBlock(source);
    const sized = butcheryProfileFor(speciesId, source.lengthCm);
    const profile: ButcheryProfile = this.kamaResume && sized.tree !== 'loin' ? { ...sized, tree: 'loin', filletCount: 4 } : sized;
    const loin = profile.tree === 'loin' ? this.buildLoinOptions(speciesId, profile, source) : undefined;
    this.process = new ButcheryProcess(profile, this.freshnessFactor(source), {
      guideFrame: this.guideFrame,
      filletFrames: this.filletFrames,
      pinLine,
      tailLines,
      speciesFrame: this.speciesFrame,
      // 315 — dev F9 [확정] 좌표(이 판에서 확정한 것까지). 배포본은 core에 저장된 표만 쓴다
      guideOverrides: import.meta.env.DEV ? devGuideOverrides : undefined,
      loin,
      kamaViewScale: loin ? this.kamaViewScales(speciesId, indiv) : undefined,
    });
    // 체형별 섹션 트리 — 넙치류(flat)는 다섯장뜨기 (2026-08-05)
    // 두족류는 전용 섹션 트리(스테이지 1개 = 작업 1개·순서 강제) — 어종 우선 판정 (87차)
    // 304차 — 트리를 이 공정에 있는 단계로 줄인다(비늘 없는 고등어 = 밑손질에 비늘치기 없음).
    //  안 줄이면 없는 단계를 고르는 순간 공정이 화면과 따로 흘러가 갈빗대 단계(필렛 뷰)에서 멈췄다.
    this.sections = resolveButcherySections(
      sectionsForSpecies(speciesId, this.process.profile.bodyShape, this.process.profile.tree), this.process.stageList.map((st) => st.id));
    // 회칼 = **손 장착** 기준 (2026-07-30 자유 손질 개편) — 손에 든 칼만 수율/등급에 반영.
    // 시작 게이트(장착 필수)는 UtilizationPanel [손질 시작]이 담당.
    this.knife = getBestKnife(
      InventoryStore.items.filter((i) => i.tool === 'knife' && i.equipped).map((i) => i.id));

    // 닫기(X/ESC) 가로채기 — 체크포인트 전 = 원물 복구(레저 폐기), 후 = 체크포인트 정산
    const origClose = cbs.onClose;
    this.requestClose = (): void => {
      // 체크포인트 이후 이탈 = 그 시점으로 정산. **부산물 팝업이 떠 있으면 [보관] 선택분을 먼저 적립**
      // 하고 정산한다 (팝업에서 ESC를 눌러도 그 단계 부산물을 잃지 않도록).
      if (!this.done && this.byproductPopup && this.checkpoint !== 'none') {
        this.confirmByproductPopup(true);
        return;
      }
      if (!this.done && this.checkpoint !== 'none') {
        this.settleAtCheckpoint();   // 필렛 저장 시점 이후 이탈 = 그 시점으로 정산
        return;                      // settle이 결과 오버레이 → [확인]에서 닫힘
      }
      origClose();                   // 체크포인트 전 = 아무것도 지급 안 함 (원물 보존)
    };

    // 가이드 켜짐/꺼짐 — 영속 플래그 (유도선은 이 값과 무관하게 항상 표시)
    this.guideOff = GameState.getFlag('butcheryGuideOff');
    // 픽셀 가이드 활성 — 돔류(SASHIMI_GUIDE_GROUP 등재) + 시트 프레임 등록 완료 시
    this.guideSpeciesOk = !!SASHIMI_GUIDE_GROUP[speciesId] && hasGuideFrames(scene);
    if (import.meta.env.DEV) this.devAssertGuideBinding();

    this.fishG = scene.add.graphics();
    this.guideG = scene.add.graphics();
    this.guideAnimG = scene.add.graphics();    // 가이드 경로 루프 연출 (칼 프리뷰)
    this.traceG = scene.add.graphics();
    this.actionAnimG = scene.add.graphics();   // 조작 성공 액션 연출 (칼질/탭/문지르기/박피)
    this.uiC = scene.add.container(0, 0);
    this.add([this.fishG, this.guideG, this.guideAnimG, this.traceG, this.actionAnimG, this.uiC]);

    // 씬 레벨 포인터 (트레이스가 히트 영역 밖으로 나가도 추적)
    this.butcheryMoveHandler = (p) => this.onPointerMove(p);
    this.butcheryUpHandler = (p) => this.onPointerUp(p);
    scene.input.on('pointermove', this.butcheryMoveHandler);
    scene.input.on('pointerup', this.butcheryUpHandler);
    scene.input.on('pointerdown', this.onPointerDownBound, this);
    if (import.meta.env.DEV) scene.input.on('wheel', this.onEditLogWheel);   // 좌표 로그 스크롤

    // 키보드 — F/Space 요구 방향 뒤집기 · 1~5 방향 직접 · Enter 세척 확정
    this.keyHandler = (ev) => this.onKey(ev);
    scene.input.keyboard?.on('keydown', this.keyHandler);

    // 자유 손질 섹션 컨트롤러 초기화 (그래픽 레이어 생성 이후 — selectTask가 refresh 호출)
    this.renderedOrientation = asFishOri(this.process.orientation);
    this.renderedRotation = this.process.rotation;
    if (cbs.resumeSectionId) this.resumeAtSection(cbs.resumeSectionId);
    else this.enterSection(0);
    this.refresh();
    this.applyFix();
    // 317 — 해체 공정이면 처음에 한 줄(대방어급은 크기로 갈린다는 것을 알려 준다)
    if (this.isLoin && !this.resumed) {
      // 324 — 늘 해체하는 어종(참다랑어 · 눈다랑어 · 새치류)은 어종 이름으로, 크기로 갈린 방어류 · 바리류는 「큰 개체」
      const sid = this.process.profile.speciesId;
      const always = BUTCHERY_PROFILES[sid]?.tree === 'loin';
      const nm = FISH_DATABASE.find((x) => x.id === sid)?.nameKo;
      this.flash(always && nm ? `${nm} — 등살 · 뱃살 4덩어리로 해체합니다` : '큰 개체 — 등살 · 뱃살 4덩어리로 해체합니다', true);
    }
    // 188차 — 첫 손질 체험 가이드 (구 사이드바 하단 키 안내 줄을 대신한다)
    maybeStartTour(scene, () => this.buildTour());
  }

  // ═══════════════════════════════════════════════════
  // 첫 손질 가이드 (188차 — tour id 'butchery')
  //  고기 방향이 지금 작업과 어긋나 있으면 직접 맞춰 보게 하고(뒤집기 버튼 · F/V/R 키),
  //  칼질은 설명으로 짚는다 — 칼질 판정은 작업마다 달라 가이드가 대신 기다릴 수 없다.
  // ═══════════════════════════════════════════════════
  private buildTour(): TourOptions {
    const sx = 700;
    const board = (): Phaser.Geom.Rectangle => this.localRect(ButcheryPanel.FISH_X0 - 16, ButcheryPanel.FISH_Y0 - 40, ButcheryPanel.FISH_W0 + 32, ButcheryPanel.FISH_H0 + 80);
    const sideTop = (): Phaser.Geom.Rectangle => this.localRect(sx - 6, this.contentTop + 10, PANEL_W - sx - 20, 130);
    const flipBtns = (): Phaser.Geom.Rectangle => this.localRect(sx - 4, this.contentTop + 156, 338, 82);
    const busy = (): boolean => this.done || this.process.finished || !this.process.stage || this.awaitingSelect;
    return {
      id: 'butchery',
      anchor: () => this.panelBounds(),
      alive: () => this.active,
      steps: [
        {
          text: '손질\n빛나는 선이 칼길',
          target: board,
        },
        {
          text: '지금 할 작업',
          target: sideTop,
        },
        {
          text: '누르기\nF 좌우 V 위아래 R 회전',
          target: flipBtns,
          allowKeys: ['KeyF', 'KeyV', 'KeyR', 'Space'],
          skipIf: () => this.fixedView || busy() || this.process.canAct(),
          wait: () => this.process.canAct(),
        },
        {
          text: '뒤집기와 돌리기\nF 좌우 V 위아래 R 회전',
          target: flipBtns,
          skipIf: () => this.fixedView,
        },
        {
          text: '선 따라 끌기\n씻기는 Enter',
          target: board,
        },
      ],
    };
  }

  private onPointerDownBound(p: Phaser.Input.Pointer): void {
    this.onPointerDown(p);
  }

  /**
   * ESC 위임 진입점 — 씬의 popupStack ESC가 U패널을 닫기 전에 이 패널을 먼저 닫도록
   * (UtilizationPanel.onEscIntercept → 여기). requestClose는 protected라 공개 래퍼.
   */
  escClose(): void {
    this.requestClose();
  }

  override destroy(fromScene?: boolean): void {
    // ── 이탈 정산 안전망 (사용자 리포트 2026-07-31 "ESC로 나가면 부산물이 사라짐") ──
    //  씬 ESC → UtilizationPanel.destroy → 이 destroy가 **requestClose를 거치지 않고 직행**하는
    //  경로가 있다(교체 확인·씬 셧다운도 동일). 부산물은 팝업 확인 시점에 이미 지급돼 있으므로:
    //  체크포인트 이후 = 열린 팝업 선택분 지급 → 원물 소모 → XP /
    //  체크포인트 전 = 원물 보존 규칙 — **이번 세션 지급분을 회수**(revokeGranted).
    if (!this.done && this.checkpoint !== 'none') {
      this.done = true;
      this.absorbByproductPopup();
      InventoryStore.removeItem(this.source.id, false);
      GameState.addFilletingXp(Math.round(14 + (this.checkpoint === 'ribs' ? 10 : 0)));
    } else if (!this.done) {
      this.revokeGranted();
    }
    // 233차 — 계보 모드는 이 창이 열려 있는 동안만. 234차 — 이탈 정산(부산물 지급) **뒤에** 끈다:
    //  먼저 끄면 거래로 받은 원물에서 나온 부산물이 「직접 마련한 것」으로 남았다(감사 낮음-6)
    InventoryStore.setTradedLineage(false);
    this.closeSheetViewer();
    this.closeByproductPopup();
    this.editDrawG?.destroy();
    this.editDrawG = undefined;
    this.stopGuideAnim();
    this.stopActionAnim();
    this.stopKnifeFx();
    this.clearFlakes();
    this.scene?.input?.off('pointermove', this.butcheryMoveHandler);
    this.scene?.input?.off('pointerup', this.butcheryUpHandler);
    this.scene?.input?.off('pointerdown', this.onPointerDownBound, this);
    this.peelSawEvent?.remove();
    this.peelSawEvent = undefined;
    this.scene?.input?.off('wheel', this.onEditLogWheel);
    this.scene?.input?.keyboard?.off('keydown', this.keyHandler);
    this.flipTweens.forEach((t) => t.remove());
    this.flipTweens = [];
    super.destroy(fromScene);
  }

  // ═══════════════════════════════════════════════════
  // 키보드 — F/Space 뒤집기 · 1~5 방향 · Enter 세척
  // ═══════════════════════════════════════════════════
  private onKey(ev: KeyboardEvent): void {
    // 188차 — 가이드 중에는 그 단계가 허용한 키만
    if (GuideTour.blocksKey(ev.code)) return;
    // 시트 뷰어 열림 중 — ESC = 뷰어만 닫기 (손질 입력 차단)
    if (this.sheetViewer) {
      if (ev.key === 'Escape') this.closeSheetViewer();
      return;
    }
    // G = 가이드 켜기/끄기 (유도선은 항상 유지) — 손질 진행 중에만
    if (ev.code === 'KeyG') {
      if (!this.done && !this.process.finished && !this.flipping && !this.actionAnim) this.toggleGuide();
      return;
    }
    // F9 = dev 가이드선 편집 토글 (끝점 드래그 + 좌표 복사)
    if (import.meta.env.DEV && ev.code === 'F9') { this.toggleEditMode(); return; }
    if (this.byproductPopup) {
      if (ev.code === 'Enter' || ev.code === 'NumpadEnter') this.confirmByproductPopup(false);
      return;
    }
    if (this.done || this.flipping || this.actionAnim || this.awaitingSelect || this.process.finished) return;
    const stage = this.process.stage;
    if (!stage) return;
    // 수동 뒤집기 (자동 뒤집기 폐지 — 2026-07-30): F/Space = 좌우 · V = 상하
    if (ev.code === 'KeyF' || ev.code === 'Space') {
      this.doFlipLR();
    } else if (ev.code === 'KeyV') {
      this.doFlipUD();
    } else if (ev.code === 'KeyR') {
      // R = 시계방향 90° / Shift+R = 반시계방향 (넙치류 세로 배치 — 자세한 뷰.pdf)
      this.doRotate(ev.shiftKey ? -1 : 1);
    } else if (ev.code === 'Enter' || ev.code === 'NumpadEnter') {
      if (primitiveInput(stage.primitive) === 'button' && this.process.submitWash()) {
        this.washCount++;
        playSfx(stage.id === 'bleed_ice' ? 'cooler_in' : 'rinse');
        this.flash(stage.id === 'bleed_ice' ? '방혈 완료 — 선도 보너스!' : '깨끗이 씻었습니다', true);
        const willFlip = this.process.orientation !== this.renderedOrientation;
        if (!willFlip && !this.process.finished) this.playActionAnim(stage);   // 전환은 연출 완료 후
        else this.refresh();
        this.onStageComplete(stage.id, 1);
      }
    }
  }

  // ═══════════════════════════════════════════════════
  // 수동 뒤집기 — 상하/좌우 (자동 뒤집기 폐지. FLESH_UP(필렛 뷰)에서는 비활성)
  // ═══════════════════════════════════════════════════
  /** 315 — 장어류 공정인가(송곳에 박은 채 한 자리 — 뒤집기 · 회전 없음 · 전용 도마 그림) */
  private get isEel(): boolean { return this.process.profile.tree === 'eel'; }

  /** 317 — 4덩어리 해체 공정인가(참다랑어 · 대방어급) */
  private get isLoin(): boolean { return this.process.profile.tree === 'loin'; }

  /** 315 — 뒤집기 · 회전이 없는 공정(두족류 · 장어류) */
  private get fixedView(): boolean { return this.process.cephalopod || this.isEel; }

  private doFlipLR(): void {
    if (this.process.orientation === 'FLESH_UP') return;
    if (this.isEel) { this.flash('장어는 송곳에 박은 그대로 손질합니다 (뒤집기 없음)', false); return; }
    const map: Record<OrientationState, OrientationState> = {
      BASE: 'FLIP', FLIP: 'BASE', BELLY_UP: 'BACK_DOWN', BACK_DOWN: 'BELLY_UP', FLESH_UP: 'FLESH_UP',
    };
    this.process.orientation = map[asFishOri(this.process.orientation)];
    playSfx('flip');
    this.refresh();
  }

  // ═══════════════════════════════════════════════════
  // 넙치류 포 뜨기 — 칼 팔로우 연출 (84차)
  //  드래그 접점 = 파묻힌 칼끝과 보이는 칼날의 경계(사용자 캡처의 노란 점선).
  //  칼 몸체·손잡이 경로(빨간·검정 점선)는 접점 + 진행각 + 바깥 기울기에서 자동 파생.
  // ═══════════════════════════════════════════════════
  private static readonly FLAT_KNIFE_RE = /^flat_(belly|back)_(up|dn)_(score|sep1|sep2)$/;
  /** 포 뜨기 단계별 벌어짐 깊이 — 힌지가 지느러미 경계→중앙선으로 이동한 비율 */
  private static readonly FLAT_DEPTH = { score: 0.18, sep1: 0.55, sep2: 1 } as const;

  private flatKnifeInfo(id: string | undefined):
  { side: 'belly' | 'back'; half: 'up' | 'dn'; step: 'score' | 'sep1' | 'sep2' } | null {
    const m = id ? ButcheryPanel.FLAT_KNIFE_RE.exec(id) : null;
    return m
      ? { side: m[1] as 'belly' | 'back', half: m[2] as 'up' | 'dn', step: m[3] as 'score' | 'sep1' | 'sep2' }
      : null;
  }

  /** 해당 반쪽의 확정(완료 스테이지 기준) 벌어짐 깊이 */
  private flatHalfDepth(side: 'belly' | 'back', half: 'up' | 'dn'): number {
    const p = `flat_${side}_${half}`;
    if (this.doneStages.has(`${p}_sep2`)) return 1;
    if (this.doneStages.has(`${p}_sep1`)) return ButcheryPanel.FLAT_DEPTH.sep1;
    if (this.doneStages.has(`${p}_score`)) return ButcheryPanel.FLAT_DEPTH.score;
    return 0;
  }

  /** 드래그 시작 — 칼 팔로우 세션 준비 (칼은 첫 이동부터 표시) */
  private startKnifeFollow(stage: ButcheryStage): void {
    const info = this.flatKnifeInfo(stage.id);
    const path = stage.cut?.guidePath;
    if (!info || !path?.length || !this.scene) return;
    this.stopKnifeFx();
    const pts = path.map((p) => this.toPanelPx(p));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    this.knifeFx = {
      stageId: stage.id, half: info.half, path, pts, cum, total: cum[cum.length - 1],
      travel: 0, delayedMax: 0, samples: [], finishing: false,
      fromDepth: this.flatHalfDepth(info.side, info.half),
      toDepth: ButcheryPanel.FLAT_DEPTH[info.step],
    };
    if (!this.knifeImg) {
      const img = this.scene.add.image(0, 0, 'butchery_knife');
      this.addAt(img, this.getIndex(this.uiC));       // 생선 위 · UI 아래
      this.knifeImg = img;
      this.applyFix();
    }
    // 파묻힘 비율은 F8 라이브 튜닝 대상 — 세션마다 크롭·원점 재계산 (setCrop은 width를 바꾸지 않음)
    const knife = this.knifeImg;
    const tex = knife.width;                          // 텍스처 원폭 (74)
    const visW = Math.round(tex * (1 - TUNING.butchery.knifeBuryFrac));
    knife.setCrop(0, 0, visW, knife.height);          // 칼끝(오른쪽) 파묻힘 — 비표시
    knife.setOrigin(visW / tex, 0.5);                 // 원점 = 파묻힘 경계 = 드래그 접점
    knife.setVisible(false).setAlpha(1);
    this.knifeEvent = this.scene.time.addEvent({ delay: 33, loop: true, callback: () => this.tickKnife() });
  }

  /** 드래그 좌표(생선 로컬)를 경로 호길이로 투영해 딜레이 샘플로 적립 (단조 증가) */
  private feedKnife(n: CutPoint): void {
    const kf = this.knifeFx;
    if (!kf || kf.finishing) return;
    const [nx, ny] = this.toPanelPx(n);
    let best = 0, bestD = Infinity;
    for (let i = 1; i < kf.pts.length; i++) {
      const [ax, ay] = kf.pts[i - 1], [bx, by] = kf.pts[i];
      const vx = bx - ax, vy = by - ay;
      const len2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((nx - ax) * vx + (ny - ay) * vy) / len2));
      const d = Math.hypot(nx - (ax + vx * t), ny - (ay + vy * t));
      if (d < bestD) { bestD = d; best = kf.cum[i - 1] + Math.sqrt(len2) * t; }
    }
    const lastS = kf.samples.length ? kf.samples[kf.samples.length - 1].s : 0;
    kf.samples.push({ s: Math.max(lastS, best), t: this.scene.time.now });
  }

  /** 33ms 틱 — 딜레이 지난 샘플을 목표로 승격 → 제한 속도로 추종 · 벌어짐 재드로우 */
  private tickKnife(): void {
    const kf = this.knifeFx;
    if (!kf) return;
    const now = this.scene.time.now;
    while (kf.samples.length && kf.samples[0].t <= now - TUNING.butchery.knifeFollowDelayMs) {
      kf.delayedMax = Math.max(kf.delayedMax, kf.samples.shift()!.s);
    }
    const target = kf.finishing ? kf.total : kf.delayedMax;
    if (kf.travel < target) {
      kf.travel = Math.min(target, kf.travel + (TUNING.butchery.knifeFollowSpeedPx / 1000) * 33);
      this.updateKnifeVisual();
      this.drawFish();               // 칼이 지나간 구간의 벌어짐 갱신 (도마 그래픽만)
    }
    if (kf.finishing && kf.travel >= kf.total - 0.5) this.completeKnife();
  }

  /** 호길이 s 지점의 패널 px 좌표 + 진행각 */
  private knifeArcPoint(s: number): { x: number; y: number; ang: number } {
    const kf = this.knifeFx!;
    const sc = Math.max(0, Math.min(kf.total, s));
    let i = 1;
    while (i < kf.cum.length - 1 && kf.cum[i] < sc) i++;
    const segLen = kf.cum[i] - kf.cum[i - 1] || 1;
    const t = (sc - kf.cum[i - 1]) / segLen;
    const [ax, ay] = kf.pts[i - 1], [bx, by] = kf.pts[i];
    return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, ang: Math.atan2(by - ay, bx - ax) };
  }

  /** 칼 진행 위치의 가이드 좌표계 x (길이축) — 렌더 라이브 엔벌로프용 */
  private knifeLocalX(): number {
    const kf = this.knifeFx!;
    const sc = Math.max(0, Math.min(kf.total, kf.travel));
    let i = 1;
    while (i < kf.cum.length - 1 && kf.cum[i] < sc) i++;
    const segLen = kf.cum[i] - kf.cum[i - 1] || 1;
    const t = (sc - kf.cum[i - 1]) / segLen;
    return kf.path[i - 1].x + (kf.path[i].x - kf.path[i - 1].x) * t;
  }

  /** 칼 스프라이트 배치 — 접점 고정·진행각 + 바깥 기울기·칼날은 살 쪽 */
  private updateKnifeVisual(): void {
    const kf = this.knifeFx;
    const img = this.knifeImg;
    if (!kf || !img) return;
    const p = this.knifeArcPoint(kf.travel);
    // 바깥(지느러미) 방향 = 생선 중심에서 먼 쪽 — 손잡이가 그쪽으로 눕는다
    const outX = p.x - (this.fishX + this.fishW / 2);
    const outY = p.y - (this.fishY + this.fishH / 2);
    const tilt = (TUNING.butchery.knifeTiltDeg * Math.PI) / 180;
    // 후보 두 기울기 중 손잡이(칼끝 반대)가 바깥으로 가는 쪽을 고른다 — 면/방향 무관 일반식
    const handleOut = (side: 1 | -1): number => {
      const a = p.ang + tilt * side;
      return -Math.cos(a) * outX - Math.sin(a) * outY;
    };
    const side: 1 | -1 = handleOut(1) >= handleOut(-1) ? 1 : -1;
    const ang = p.ang + tilt * side;
    img.setPosition(p.x, p.y).setRotation(ang);
    img.setScale(TUNING.butchery.knifeLenPx / img.width);
    // 칼날(텍스처 아래 변)이 생선 안쪽을 향하게 — 에지 법선·안쪽 내적으로 플립
    const en = [-Math.sin(ang), Math.cos(ang)];
    img.setFlipY(en[0] * -outX + en[1] * -outY < 0);
    if (!img.visible && kf.travel > 0.5) img.setVisible(true);
  }

  /** 컷 실패 — 칼 페이드아웃 + 라이브 벌어짐 해제 */
  private failKnife(): void {
    if (!this.knifeFx) return;
    this.knifeFx = null;
    this.knifeEvent?.remove(); this.knifeEvent = undefined;
    const img = this.knifeImg;
    if (img?.visible) {
      this.scene.tweens.add({
        targets: img, alpha: 0, duration: 200,
        onComplete: () => img.setVisible(false).setAlpha(1),
      });
    }
    this.drawFish();
  }

  /** 컷 성공 — 칼이 경로 끝까지 마저 진행 (연출 동안 입력 차단 · 완료 처리는 그 후) */
  private finishKnife(): void {
    const kf = this.knifeFx;
    if (!kf) return;
    kf.finishing = true;
    kf.samples.length = 0;
    this.actionAnim = true;          // playActionAnim과 동일 계열 입력 가드
    this.stopGuideAnim();
    if (kf.travel > 0.5) this.knifeImg?.setVisible(true);
  }

  private completeKnife(): void {
    this.knifeFx = null;
    this.knifeEvent?.remove(); this.knifeEvent = undefined;
    const img = this.knifeImg;
    if (img?.visible) {
      this.scene.tweens.add({
        targets: img, alpha: 0, duration: 160,
        onComplete: () => img.setVisible(false).setAlpha(1),
      });
    }
    this.actionAnim = false;
    this.doRefresh();                // 벌어짐 확정 상태로 전환 + 가이드 루프 재시작
    this.runPendingAfterAction();    // 미뤄둔 작업/섹션 완료 처리 (팝업·전환)
  }

  private stopKnifeFx(): void {
    this.knifeFx = null;
    this.knifeEvent?.remove(); this.knifeEvent = undefined;
    this.knifeImg?.setVisible(false).setAlpha(1);
  }

  /**
   * 도마 90° 회전 (dir 1 = 시계 / -1 = 반시계) — 뒤집기와 **독립 축**.
   * 넙치류 지느러미쪽 칼길·포 뜨기는 꼬리를 아래로 세워 꼬리→머리 방향으로 긋는다(자세한 뷰.pdf).
   */
  private doRotate(dir: 1 | -1): void {
    // 두족류는 회전이 공정의 일부라 advance()가 자동 스냅한다 (092차) — 수동 회전 차단
    if (this.fixedView) {
      this.flash(this.isEel ? '장어는 송곳에 박은 그대로 손질합니다 (회전 없음)' : '두족류는 공정에 맞춰 자동으로 배치됩니다', false);
      playSfx('deny');
      return;
    }
    this.process.rotate(dir);
    playSfx('flip', { pitch: 1.3, gain: 0.6 });
    this.flash(`도마 배치: ${this.rotLabel(this.process.rotation)}`, true);
    this.refresh();
  }

  private doFlipUD(): void {
    if (this.process.orientation === 'FLESH_UP') return;
    if (this.isEel) { this.flash('장어는 송곳에 박은 그대로 손질합니다 (뒤집기 없음)', false); return; }
    const map: Record<OrientationState, OrientationState> = {
      BASE: 'BELLY_UP', BELLY_UP: 'BASE', FLIP: 'BACK_DOWN', BACK_DOWN: 'FLIP', FLESH_UP: 'FLESH_UP',
    };
    this.process.orientation = map[asFishOri(this.process.orientation)];
    playSfx('flip');
    this.refresh();
  }

  // ═══════════════════════════════════════════════════
  // 자유 손질 섹션 컨트롤러 — 섹션 순서 강제 + 섹션 내 작업 자유 선택 (달성도)
  // ═══════════════════════════════════════════════════
  private get section(): ButcherySectionDef { return this.sections[this.sectionIdx]; }

  /**
   * 현재 작업 단계 이름 — 구현 계획서의 3단계 (사용자 지시 2026-07-30).
   *  원물 손질(시메~2면 뜨기) / 필렛 손질(갈빗대~박피) / 회뜨기(썰기 — 추후)
   */
  private phaseLabel(): string {
    const id = this.section.id;
    if (id === 'sec_rib' || id === 'sec_pin' || id === 'sec_peel' || id === 'sec_engawa') return '필렛 손질';
    return '원물 손질';
  }

  /** 헤더 타이틀 갱신 — '손질하기 — {작업} ({어종}, {무게}, {길이})' */
  private refreshTitle(): void {
    const nameKo = this.speciesName();
    const w = this.source.weightG;
    const l = this.source.lengthCm;
    const spec = [
      nameKo,
      w !== undefined ? (w >= 1000 ? `${(w / 1000).toFixed(1)}kg` : `${w}g`) : null,
      l !== undefined ? `${l}cm` : null,
    ].filter(Boolean).join(', ');
    this.setTitle(`손질하기 — ${this.phaseLabel()} (${spec})`);
  }

  private taskDone(taskId: string): boolean { return this.doneTasks.has(taskId); }

  /**
   * 방향 라벨 — 넙치류는 뒤집어도 머리가 같은 쪽이라 원형어 라벨('머리 오른쪽')이 맞지 않는다.
   * flat: BASE = 등면(어두운 면) / FLIP = 배면(흰 면).
   */
  private orientLabel(o: ButcheryOrientation): string {
    const ceph = CEPH_VIEW_LABEL[o as string];
    if (ceph) return ceph;
    if (this.process.profile.bodyShape === 'flat') {
      if (o === 'BASE') return '등면 (어두운 면 위)';
      if (o === 'FLIP') return '배면 (흰 면 위)';
    }
    return orientationLabel(o);
  }

  /** 도마 배치 이름 — 라벨 표는 머리 왼쪽 생선 기준이라 도다리 · 문치가자미는 반 바퀴 옮겨 읽는다(412(2)) */
  private rotLabel(r: BoardRotation): string {
    return ROTATION_LABEL[isHeadRight(this.process.profile.speciesId) ? ((r + 180) % 360) as BoardRotation : r];
  }

  /** 섹션 진입 — 선형 섹션은 첫 미완료 작업 자동 선택, 자유 섹션은 선택 대기 */
  private enterSection(i: number): void {
    this.sectionIdx = Math.min(i, this.sections.length - 1);
    const sec = this.section;
    const next = sec.tasks.find((t) => !this.taskDone(t.id));
    if (!next) { this.advanceSection(); return; }
    if (sec.anyOrder) {
      this.activeTaskId = null;
      this.awaitingSelect = true;
    } else {
      this.selectTask(next.id);
    }
  }

  /**
   * 재장착 시작 — 지정 섹션 앞의 모든 섹션/작업을 완료 처리하고 그 섹션부터 진행.
   * (껍질 붙은 필렛을 도마에 올린 경우 = 박피부터)
   */
  private resumeAtSection(sectionId: string): void {
    const si = this.sections.findIndex((s) => s.id === sectionId);
    if (si <= 0) { this.enterSection(0); return; }
    this.sections.forEach((sec, i) => {
      if (i >= si) return;
      sec.tasks.forEach((t) => {
        t.stageIds.forEach((id) => this.doneStages.add(id));
        this.doneTasks.set(t.id, 100);
      });
    });
    this.resumed = true;
    // 재장착은 **필렛 1장** 세션 — 반대쪽(B면) 작업은 이 세션 대상이 아니다(별도 세션에서 처리).
    if (sectionId === 'sec_rib' || sectionId === 'sec_pin') {
      const all = this.sections.flatMap((s) => s.tasks);
      for (const id of ['t_rib_b', 't_pin_b']) {
        const t = all.find((x) => x.id === id);
        if (!t) continue;
        t.stageIds.forEach((sid) => this.doneStages.add(sid));
        this.doneTasks.set(id, 100);
      }
    }
    // 317 — 껍질 붙은 덩어리 재장착 = 그 덩어리 하나 다듬기(나머지 덩어리 작업은 완료 처리 — 도마에 없다)
    if (sectionId === 'sec_loin_trim') {
      const k = this.loinBlockOfSource();
      const all = this.sections.flatMap((s) => s.tasks);
      for (let i = 0; i < LOIN_BLOCKS.length; i++) {
        if (i === k) continue;
        const t = all.find((x) => x.id === `t_trim_${i + 1}`);
        if (!t) continue;
        t.stageIds.forEach((sid) => this.doneStages.add(sid));
        this.doneTasks.set(t.id, 100);
      }
      // 333 — 가마살 도려내기: 덩어리를 올린 세션은 대상이 아니고, 가마살 덩이를 올린 세션은 그 덩이 하나(1면 작업)만
      for (const id of this.kamaResume ? ['t_ktrim_2'] : ['t_ktrim_1', 't_ktrim_2']) {
        const t = all.find((x) => x.id === id);
        if (!t) continue;
        t.stageIds.forEach((sid) => this.doneStages.add(sid));
        this.doneTasks.set(t.id, 100);
      }
    }
    // 넙치류 — 엔가와 재장착도 필렛 1장 세션: 나머지 3장 작업은 완료 처리 (엔가와 1개만 분리)
    if (sectionId === 'sec_engawa') {
      const all = this.sections.flatMap((s) => s.tasks);
      for (const id of ['t_engawa_2', 't_engawa_3', 't_engawa_4']) {
        const t = all.find((x) => x.id === id);
        if (!t) continue;
        t.stageIds.forEach((sid) => this.doneStages.add(sid));
        this.doneTasks.set(id, 100);
      }
    }
    this.syncDerivedFromDone();
    this.enterSection(si);
  }

  /** 작업 선택 (작업 목록 클릭 / 선형 자동) — 해당 작업의 첫 미완료 스테이지로 점프 */
  private selectTask(taskId: string): void {
    const task = this.section.tasks.find((t) => t.id === taskId);
    if (!task || this.taskDone(taskId)) return;
    const stageId = task.stageIds.find((id) => !this.doneStages.has(id)) ?? task.stageIds[0];
    this.activeTaskId = taskId;
    this.awaitingSelect = false;
    // 304차 — 공정에 없는 단계로는 못 간다. 그대로 두면 공정이 화면 작업과 따로 다음 단계로 흘러간다
    //  (고등어 「비늘치기」 → 배따기 · 필렛 뜨기가 몰래 진행 → 갈빗대(필렛 뷰)에서 멈춤). 트리는 생성자에서
    //  이미 줄였으니 여기는 마지막 안전망이다 — 없는 단계뿐인 작업은 끝난 것으로 넘긴다.
    if (!this.process.jumpTo(stageId)) {
      console.warn(`[Butchery] 공정에 없는 단계 ${stageId}(${taskId}) — 작업을 건너뛴다`);
      task.stageIds.forEach((id) => this.doneStages.add(id));
      this.onStageComplete(task.stageIds[task.stageIds.length - 1], 1);
      return;
    }
    this.refresh();
  }

  /**
   * 스테이지 완료 훅 — 모든 submit 성공 지점이 호출 (구 `finished → showResult` 대체).
   * 작업/섹션 달성도를 갱신하고, 섹션 완료 시 부산물 팝업 → 다음 섹션.
   */
  private onStageComplete(stageId: string, quality: number): void {
    this.doneStages.add(stageId);
    let task = this.section.tasks.find((t) => t.id === this.activeTaskId)
      ?? this.section.tasks.find((t) => t.stageIds.includes(stageId));
    // **자가 복구** — 완료된 스테이지가 현재 섹션에 없다면 섹션 인덱스가 어긋난 것이다.
    //  구 구현은 여기서 조용히 return해, 한 번 어긋나면 이후 **모든 부산물 팝업/정산이 통째로
    //  사라졌다**(사용자 리포트 2026-07-31 — "부산물이 어디 갔는지 없고 순수 필렛만 나옴").
    if (!task) {
      const si = this.sections.findIndex((s) => s.tasks.some((t) => t.stageIds.includes(stageId)));
      if (si < 0) return;
      this.sectionIdx = si;
      task = this.sections[si].tasks.find((t) => t.stageIds.includes(stageId));
      if (!task) return;
      this.activeTaskId = task.id;
    }
    const acc = this.taskAcc.get(task.id) ?? [];
    acc.push(Math.max(0, Math.min(1, quality)));
    this.taskAcc.set(task.id, acc);

    // 작업의 모든 스테이지가 끝나야 작업 완료 (예: 머리 제거 = 앞면 + 뒷면 2스테이지)
    if (!task.stageIds.every((id) => this.doneStages.has(id))) {
      // 304차 — 공정이 이 작업의 다음 단계에 서 있어야 한다(작업 안 단계는 공정 목록에서 이어져 있다 — 시험이 지킨다).
      //  어긋났으면 그 단계로 데려온다 — 화면은 이 작업인데 공정만 다른 단계로 흘러가는 일을 막는다.
      const nextId = task.stageIds.find((id) => !this.doneStages.has(id));
      if (nextId && this.process.stage?.id !== nextId) this.process.jumpTo(nextId);
      // 같은 작업의 다음 스테이지로 계속 — 방향이 바뀌는 스테이지면 뒤집기 안내가 뜬다.
      // 액션 연출 재생 중이면 전환은 연출 완료(onComplete doRefresh)까지 미룬다 (플래시 방지).
      if (!this.actionAnim) this.refresh();
      return;
    }

    // 작업 완료 — 도장 (정확도 %)
    const avg = acc.length ? acc.reduce((a, b) => a + b, 0) / acc.length : 1;
    this.doneTasks.set(task.id, Math.round(avg * 100));
    this.activeTaskId = null;
    const sec = this.section;
    const secDone = sec.tasks.every((t) => this.taskDone(t.id));
    // 렌더-영향 상태(작업 선택 대기)를 미리 확정 — 연출 완료 후 doRefresh가 올바른 상태를 그린다.
    if (!secDone && sec.anyOrder) this.awaitingSelect = true;

    // 작업/섹션 완료 후 진행 — 부산물 팝업이 있으면 그 확인 뒤에 실행된다
    const after = (): void => {
      if (secDone) {
        // **체크포인트를 팝업보다 먼저 확정** — 팝업 도중/직후 ESC로 나가도 그 시점 부산물을
        //  받을 수 있어야 한다 (구 구현은 advanceSection에서야 설정돼, 팝업에서 ESC = 전부 폐기.
        //  사용자 리포트 2026-07-31 "여기까지 하고 나가면 아이템이 하나도 안 보임").
        if (sec.exitAfter) {
          if (sec.id === 'sec_fillet_b') this.checkpoint = 'fillets';
          else if (sec.id === 'sec_rib' || sec.id === 'sec_engawa') this.checkpoint = 'ribs';
          else if (this.checkpoint === 'none') this.checkpoint = 'fillets';
        }
        if (sec.yields?.length) {
          this.showByproductPopup(sec.yields, sec.label, !!sec.exitAfter, () => this.advanceSection());
        } else {
          this.advanceSection();
        }
        return;
      }
      if (sec.anyOrder) {
        this.awaitingSelect = true;      // 남은 작업을 플레이어가 다시 고른다 (자유 순서)
        this.refresh();
      } else {
        const next = sec.tasks.find((t) => !this.taskDone(t.id));
        if (next) this.selectTask(next.id);
      }
    };
    const runCompletion = (): void => {
      playSfx('work_step');
      // **작업 단위 부산물**(머리·내장처럼 그 작업만으로 분리) — 팝업 후 진행
      if (task.yields?.length) this.showByproductPopup(task.yields, task.label, false, after, task.id);
      else after();
    };
    // **연출/뒤집기 재생 중이면 완료 처리(전환·팝업·작업 선택)를 연출 완료 후로 미룬다** —
    //  칼질 연출이 다 끝나기 전에 픽셀 이미지·작업 목록·부산물 팝업이 먼저 뜨지 않도록
    //  (사용자 지시 2026-07-30). 연출 없으면 즉시.
    // ⚠ 큐가 이미 차 있으면 **덮어쓰지 말고 이어붙인다** — 덮어쓰면 앞 완료 처리(팝업·섹션 전환)가
    //   통째로 유실된다.
    if (this.actionAnim || this.flipping) {
      const prev = this.pendingAfterAction;
      this.pendingAfterAction = prev ? (): void => { prev(); runCompletion(); } : runCompletion;
    } else runCompletion();
  }

  /** 다음 섹션으로 (마지막 섹션이면 최종 완료) */
  private advanceSection(): void {
    // 체크포인트 갱신 — 2면 뜨기 완료 = 'fillets' / 갈빗대 완료 = 'ribs'
    if (this.section.id === 'sec_fillet_b') this.checkpoint = 'fillets';
    if (this.section.id === 'sec_rib') { this.checkpoint = 'ribs'; this.morphPendingFilletsToSkinOnly(); }
    // 넙치류 — 배/등쪽 뜨기 = 'fillets' / 엔가와 완료 = 'ribs' (대체 지급은 yields 경로가 처리)
    if (this.section.id === 'sec_flat_belly' || this.section.id === 'sec_flat_back') this.checkpoint = 'fillets';
    if (this.section.id === 'sec_engawa') this.checkpoint = 'ribs';
    // 두족류 등 id 매핑이 없는 트리 — `exitAfter`면 그 시점을 체크포인트로 (일반 규칙).
    //  구 구현은 어류 섹션 id만 나열해 두족류가 항상 'none'으로 남았고, 중도 이탈 시
    //  지급분이 전부 회수됐다 (부산물 소실 계열 재발 — 59~63차).
    if (this.section.exitAfter && this.checkpoint === 'none') this.checkpoint = 'fillets';
    if (this.sectionIdx >= this.sections.length - 1) {
      this.process.forceFinish();
      this.showResult();
      return;
    }
    this.enterSection(this.sectionIdx + 1);
    this.refresh();
  }

  // ═══════════════════════════════════════════════════
  // 부산물 팝업 (보관/버리기) + 보관 레저 + 정산
  //  — 지급은 레저에 쌓았다가 **정산 시점**(체크포인트 종료/최종 완료)에만 실지급.
  //  체크포인트 전 이탈 = 레저 폐기 + 원물 보존 (중간 상태 에셋 없음 — 사용자 규칙).
  // ═══════════════════════════════════════════════════
  private speciesName(): string {
    const def = FISH_DATABASE.find((f) => f.id === this.process.profile.speciesId);
    return def?.nameKo ?? this.source.name.replace(/\s*\(.*$/, '');
  }

  /** 부산물 무게 근사 (core computeFilletYield와 동일 비율) */
  private bypWeights(): { headG: number; spineG: number; ribG: number; pinG: number; visceraG: number; filletG: number; engawaG: number } {
    const w = this.source.weightG ?? 800;
    // 필렛 분할 수 — round 2장 / flat(다섯장뜨기) 4장
    const nFillet = this.isEel ? 1 : this.process.profile.bodyShape === 'flat' || this.isLoin ? 4 : 2;   // 315 — 장어 = 펼친 포 한 장 · 317 해체 = 덩어리 넷
    return {
      // 317 — 해체는 가마살(2.5% × 2)을 머리에서 따로 뗀다 · 332(2) — 가마살을 내지 않는 큰 바리류는 머리에 붙어 나간다
      headG: Math.round(w * (this.isLoin && yieldsKama(this.process.profile.speciesId) ? 0.09 : 0.12)), spineG: Math.round(w * 0.06), ribG: Math.round(w * 0.04),
      pinG: Math.round(w * 0.02), visceraG: Math.round(w * 0.08),
      filletG: Math.round((w * this.process.profile.baseYieldRate) / nFillet + w * 0.02),
      engawaG: Math.max(1, Math.round(w * 0.02)),   // 엔가와 (필렛 1장당 — 넙치류)
    };
  }

  /** yields 종류 목록 → 팝업/레저 행 목록 */
  /**
   * 두족류 부산물 중량 비율 — 프로필의 부위 비율(§6)을 그대로 쓴다.
   * 프로필에 없는 잡부산물(껍질·아가미·부리 등)은 소량 고정.
   */
  private cephRatio(id: CephByproductId): number {
    const p = getCephalopodProfile(this.process.profile.speciesId);
    if (!p) return 0.02;
    switch (id) {
      case 'ceph_mantle_fillet': return p.mantleRatio;
      case 'ceph_fin_meat': return p.finRatio;
      case 'ceph_arms': return p.armsRatio;
      case 'ceph_tentacle': return p.tentacleRatio || 0.03;
      case 'ceph_head': return p.headRatio;
      case 'ceph_pen': case 'ceph_cuttlebone': return p.boneRatio;
      // 머리+다리+내장 덩어리 = 몸통 순살을 뺀 나머지 (중간 산출물)
      case 'ceph_head_mass': return Math.max(0.05, 1 - p.mantleRatio - p.finRatio);
      // 문어 (097차) — 통마리 순살 = 프로필 수율, 내장은 소량
      case 'octo_whole': return p.baseYieldRate ?? 0.78;
      case 'octo_viscera': return 0.12;
      default: return 0.02;
    }
  }

  private buildYieldRows(yields: ButcherySectionYield[], taskId?: string): { key: string; tpl: Omit<InvItem, 'slot' | 'qty'>; qty: number }[] {
    const speciesId = this.process.profile.speciesId;
    const nameKo = this.speciesName();
    const fam = this.trimFamily(speciesId);
    const wts = this.bypWeights();
    const now = Date.now();
    const seq = InventoryStore.nextCatchSeq();
    const base = { category: 'food' as const, subCategory: '부산물', condition: 'live' as const, conditionSinceMs: now, equippable: false };
    const rows: { key: string; tpl: Omit<InvItem, 'slot' | 'qty'>; qty: number }[] = [];
    for (const y of yields) {
      // ── 두족류 (87차) — 부산물 테이블이 이미 id 단위라 yield 키를 그대로 조회한다 ──
      if (this.process.cephalopod && CEPH_BYPRODUCTS[y as CephByproductId]) {
        const def = CEPH_BYPRODUCTS[y as CephByproductId];
        if (def.defaultAction === 'auto_discard') continue;       // 점액 등 — 인벤 미적재
        const g = Math.max(1, Math.round((this.source.weightG ?? 500) * this.cephRatio(def.id)));
        // 메인 수율(몸통살·문어 통마리)은 **원물 판매가를 승계** — 어류 필렛과 동일 철학
        //  (원물가 분할 · 가치 상승은 회뜨기/접시에서 실현. 097차)
        const mainYield = def.id === 'ceph_mantle_fillet' || def.id === 'octo_whole';
        const price = mainYield
          ? Math.max(def.price, Math.round(Math.max(1000, InventoryStore.getMarketValue(this.source)) * 0.75))
          : def.price;
        rows.push({
          key: def.id, qty: def.id === 'ceph_gill' ? 2 : 1,
          tpl: {
            ...base,
            // 스택 가능한 폐기물(부리·연골 등)은 어종 무관 공유 id, 식용 부산물은 개체별 id
            id: def.stack > 1 ? `inv_ceph_${def.id}` : `inv_ceph_${def.id}_${speciesId}_${seq}`,
            name: def.stack > 1 ? def.nameKo : `${nameKo} ${def.nameKo} ${formatGramsKo(g)}`,
            icon: '', iconTexture: cephByproductIcon(def.id, speciesId),
            // ⚠ 'viscera'는 **내장류에만** — 전 부산물에 박으면 몸통살·통마리에 인벤 우클릭
            //   '만들기'(내장→밑밥 전환)가 떠서 메인 수율이 밑밥으로 갈리는 함정 (098차 정정)
            byproductKind: def.id === 'octo_viscera' || def.id === 'octo_ink_sac' || def.id === 'ceph_gonad'
              ? 'viscera' : undefined,
            basePrice: price,
            speciesId, weightG: def.stack > 1 ? undefined : g,
          },
        });
        continue;
      }
      switch (y) {
        case 'head':
          rows.push({ key: 'head', qty: 1, tpl: { ...base, id: `inv_byp_head_${speciesId}_${seq}`, name: `${nameKo} 머리 ${formatGramsKo(wts.headG)}`, icon: '', iconTexture: (this.isEel ? ensureEelTrimTexture(this.scene, speciesId, 'head') : undefined) ?? this.trimHeadKey(speciesId), byproductKind: 'head', basePrice: Math.max(200, wts.headG * 3), speciesId, weightG: wts.headG } });
          break;
        case 'viscera':
          rows.push({ key: 'viscera', qty: 1, tpl: { ...base, id: 'inv_byp_guts', name: '생선 내장', icon: '', iconTexture: 'trim_guts', byproductKind: 'viscera', basePrice: 300, condProfile: 'viscera' } });
          break;
        case 'filletA':
        case 'filletB':
          rows.push({ key: y, qty: 1, tpl: { ...base, subCategory: '손질 필렛', id: `inv_filletribs_${speciesId}_${seq}_${y === 'filletA' ? 'a' : 'b'}`, name: `껍질과 갈빗대가 붙어있는 ${nameKo} 필렛 ${formatGramsKo(wts.filletG)}`, icon: '', iconTexture: speciesFilletIconKey(this.scene, speciesId, 'ribs') ?? 'trim_fillet_ribs', basePrice: Math.max(1000, wts.filletG * 6), speciesId, weightG: wts.filletG, lengthCm: this.source.lengthCm } });
          break;
        case 'spine':
          // 315 — 장어 중골은 「뼈」(뼈튀김 · 육수) · 그림은 그 장어의 뼈 층
          rows.push({ key: 'spine', qty: 1, tpl: { ...base, id: `inv_byp_spine_${speciesId}_${seq}`, name: `${nameKo} ${this.isEel ? '뼈' : '척추뼈'} ${formatGramsKo(wts.spineG)}`, icon: '', iconTexture: (this.isEel ? ensureEelTrimTexture(this.scene, speciesId, 'spine') : undefined) ?? trimSpineIconKey(this.scene, speciesId), byproductKind: 'spine', basePrice: Math.max(200, wts.spineG * 3), speciesId, weightG: wts.spineG } });
          break;
        case 'rib':
          // 필렛 A/B 각각의 갈빗대 → **2개** (사용자 지시 2026-07-31)
          // 재장착 = 필렛 1장 세션 → 갈빗대 1개 / 원물 통짜 = 2개
          rows.push({ key: 'rib', qty: this.resumed ? 1 : 2, tpl: { ...base, id: `inv_byp_rib_${speciesId}_${seq}`, name: `${nameKo} 갈빗대뼈 ${formatGramsKo(Math.max(1, Math.round(wts.ribG / 2)))}`, icon: '', iconTexture: `trim_rib_${fam}`, byproductKind: 'rib', basePrice: Math.max(200, wts.ribG * 2), speciesId, weightG: Math.max(1, Math.round(wts.ribG / 2)) } });
          break;
        case 'pin':
          rows.push({ key: 'pin', qty: this.resumed ? 1 : 2, tpl: { ...base, id: 'inv_byp_pin', name: '생선 지아이뼈', icon: '', iconTexture: 'trim_pin', byproductKind: 'pin', basePrice: 200 } });
          break;
        case 'skinFillet': {
          // 지아이 분리 후 = 1·2면에서 각 2장 → **껍질 붙은 순살 필렛 4장**.
          //  이 아이템을 도마에 다시 올리면 박피 섹션부터 이어서 진행한다 (재장착).
          //  ⚠ 재장착(필렛 1장) 세션은 원물 = 필렛인데 bypWeights가 '통짜 생선' %로 계산해
          //    880g 필렛이 97g 반쪽 2장이 되던 결함 — **원물 실중량/가치를 반씩 분할** (2026-08-04).
          let sw: number;
          let price: number;
          if (this.resumed) {
            const srcW = this.source.weightG ?? 100;
            // 갈빗대 필렛(rib 미제거)에서 시작했으면 갈빗대 몫을 빼고 분할
            const baseW = this.source.id.startsWith('inv_filletpin_') ? srcW : srcW - wts.ribG / 2;
            sw = Math.max(1, Math.round(baseW / 2));
            price = Math.max(500, Math.round((this.source.basePrice || 2000) / 2));   // 가치 승계 (원물가 분할 철학)
          } else {
            sw = Math.max(1, Math.round(wts.filletG / 2));
            price = Math.max(1000, sw * 7);
          }
          rows.push({
            key: 'skinFillet', qty: this.resumed ? 2 : 4,
            tpl: {
              ...base, subCategory: '손질 필렛',
              id: `inv_filletskin_${speciesId}_${seq}`,
              name: `껍질이 붙어있는 ${nameKo} 순살 필렛 ${formatGramsKo(sw)}`,
              icon: '', iconTexture: speciesFilletIconKey(this.scene, speciesId, 'skin') ?? `trim_fillet_skinonly_${fam}`,
              basePrice: price,
              speciesId, weightG: sw, lengthCm: this.source.lengthCm,
            },
          });
          break;
        }
        case 'skin':
          // 박피는 **필렛 1장** 처리 → 껍질 1장 (사용자 지시 2026-07-31)
          // 315 — 먹장어 껍질은 통째로 벗긴 한 장(가죽 공예 재료로 따로 거래된다 — 같은 생선 껍질 칸에 쌓이지 않게 어종 id)
          if (this.isEel) rows.push({ key: 'skin', qty: 1, tpl: { ...base, id: `inv_byp_skin_${speciesId}`, name: `${nameKo} 껍질`, icon: '', iconTexture: 'trim_skin', byproductKind: 'skin', basePrice: 600 } });
          else rows.push({ key: 'skin', qty: 1, tpl: { ...base, id: 'inv_byp_skin', name: '생선 껍질', icon: '', iconTexture: 'trim_skin', byproductKind: 'skin', basePrice: 250 } });
          break;
        // ── 넙치류 다섯장뜨기 전용 (2026-08-05) ──
        case 'flatFillet': {
          // 포 뜨기 작업마다 1장 — 껍질+엔가와 붙은 **반쪽 필렛** (2026-08-07 사용자 교체):
          //  에셋은 내장 유무로 나뉜다 — upper = 내장 없는 쪽 / under = 내장쪽 (사용자 확정 명명).
          //  내장쪽 반 = 배쪽(FLIP) **위** / 등쪽(BASE) **아래** (082차 — 면마다 반대) →
          //  작업 id로 판정: t_flb_upper(배·위) / t_flk_lower(등·아래) = 내장쪽.
          //  구 _1/_2(등·배 포 2장이 붙은 3면뜨기용 합체 이미지)는 구세이브 아이콘 호환으로만 잔존.
          const n = this.grantedLog.filter((g) => g.id.startsWith('inv_filletengw_')).length + 1;
          const gutSide = taskId === 't_flb_upper' || taskId === 't_flk_lower';
          const tex = gutSide ? 'trim_fillet_engw_halibut_under' : 'trim_fillet_engw_halibut_upper';
          rows.push({
            key: y, qty: 1,
            tpl: {
              ...base, subCategory: '손질 필렛',
              id: `inv_filletengw_${speciesId}_${seq}_${n}`,
              name: `껍질과 엔가와가 붙어있는 ${nameKo} 필렛 ${formatGramsKo(wts.filletG)}`,
              icon: '', iconTexture: tex,
              basePrice: Math.max(1000, wts.filletG * 6),
              speciesId, weightG: wts.filletG, lengthCm: this.source.lengthCm,
            },
          });
          break;
        }
        case 'engawaSkin':
          // 엔가와 분리 작업마다 1장 — 껍질 붙은 엔가와 (지느러미살. 박피 재장착 대상)
          rows.push({
            key: y, qty: 1,
            tpl: {
              ...base, subCategory: '손질 필렛',
              id: `inv_engwskin_${speciesId}_${seq}_${InventoryStore.nextCatchSeq()}`,
              name: `껍질이 붙어있는 ${nameKo} 엔가와 ${formatGramsKo(wts.engawaG)}`,
              icon: '', iconTexture: 'trim_engawa_skin',
              basePrice: Math.max(400, wts.engawaG * 20),   // 엔가와 = 지느러미살 프리미엄
              speciesId, weightG: wts.engawaG, lengthCm: this.source.lengthCm,
            },
          });
          break;
        case 'flatSkinFillet': {
          // 엔가와 섹션 완료 — 기존 flatFillet(엔가와 붙음)을 **엔가와 제거된 껍질 필렛**으로 대체.
          //  id 접두 inv_filletskin_ = 기존 박피 재장착 체인 그대로 재사용 (sec_peel부터 재개).
          let fw: number;
          let price: number;
          if (this.resumed) {
            // 재장착(엔가와 붙은 필렛 1장) 세션 — 원물 실중량에서 엔가와 몫만 빼고 가치 승계
            fw = Math.max(1, Math.round((this.source.weightG ?? 100) - wts.engawaG));
            price = Math.max(500, Math.round(this.source.basePrice || 2000));
          } else {
            fw = Math.max(1, wts.filletG - wts.engawaG);
            price = Math.max(1000, fw * 6);
          }
          rows.push({
            key: y, qty: this.resumed ? 1 : 4,
            tpl: {
              ...base, subCategory: '손질 필렛',
              id: `inv_filletskin_${speciesId}_${seq}`,
              name: `껍질이 붙어있는 ${nameKo} 순살 필렛 ${formatGramsKo(fw)}`,
              icon: '', iconTexture: 'trim_fillet_skinonly_halibut',
              basePrice: price,
              speciesId, weightG: fw, lengthCm: this.source.lengthCm,
            },
          });
          break;
        }
        // ── 317 4덩어리 해체 ──
        case 'kama': {
          // 333 — 껍질 붙은 가마살 덩이(양쪽 둘) — 「가마살 떼기」 두 칼로 떼어 낸 배 쪽 세모 덩이(가슴지느러미가 붙어 있다).
          //  그대로 구이감이고, 다듬기 구간(또는 도마에 다시 올려)에서 가슴지느러미 아래 뱃살만 도려내면 횟감 가마살이 된다
          const g = Math.max(1, Math.round((this.source.weightG ?? 800) * 0.025));
          rows.push({ key: 'kama', qty: 2, tpl: { ...base, id: this.kamaBlockItemId(), name: `껍질 붙은 ${nameKo} 가마살 (${this.loinGradeNow()}) ${formatGramsKo(g)}`, icon: '', iconTexture: trimKamaIconKey(this.scene, speciesId) ?? this.loinIcon('kama'), basePrice: Math.max(500, Math.round(this.marketPerG() * g * 1.1)), speciesId, weightG: g, lengthCm: this.source.lengthCm, originRegion: this.source.originRegion } });
          break;
        }
        case 'kamaMeat': {
          // 333 — 횟감 가마살: 덩이 하나에서 도려낸 뱃살(덩이를 대신한다 — 덩이 아이템은 팝업 확정 때 하나 뺀다). 값은 덩이 값을 잇는다
          const blockId = this.kamaResume ? this.source.id : this.kamaBlockItemId();
          const blk = InventoryStore.find(blockId);
          const blockG = blk?.weightG ?? Math.max(1, Math.round((this.source.weightG ?? 800) * 0.025));
          const blockPrice = blk?.basePrice ?? Math.max(500, Math.round(this.marketPerG() * blockG * 1.1));
          // 333(2) — 큰 개체의 뱃살은 횟감 여러 덩이로 나눈다(한 덩이가 회썰기 한 번 — 최대 12점 — 에 맞게 · 값도 나눈다)
          const meatG = Math.max(1, Math.round(blockG * KAMA_MEAT_SHARE));
          const units = kamaMeatUnits(meatG);
          const g = Math.max(1, Math.round(meatG / units));
          const grade = this.loinGradeNow();
          const gk = ({ 특: 's', 상: 'a', 중: 'b', 하: 'c' } as Record<string, string>)[grade] ?? 'b';
          rows.push({ key: 'kamaMeat', qty: units, tpl: { ...base, subCategory: '손질 필렛', id: `inv_fillet_${speciesId}_${this.loinSeq}_kama_${gk}`, name: `${nameKo} 가마살 (${grade}) ${formatGramsKo(g)}`, icon: '', iconTexture: trimKamaMeatIconKey(this.scene, speciesId) ?? trimKamaIconKey(this.scene, speciesId) ?? this.loinIcon('kama'), basePrice: Math.max(300, Math.round(blockPrice / units)), speciesId, weightG: g, lengthCm: this.source.lengthCm ?? blk?.lengthCm, originRegion: this.source.originRegion } });
          this.pendingKamaBlockId = blockId;
          break;
        }
        case 'loinBlock': {
          // 껍질 붙은 덩어리 — 등살 · 뱃살 떼기 작업마다 하나(면 · 부위는 작업 id). 원물 시세를 덩어리 몫으로 나눈다
          const blk = loinBlockOfTask(taskId);
          if (!blk) break;
          const g = this.loinBlockGrams(this.process.profile, this.source, blk.part);
          const price = Math.max(1000, Math.round(Math.max(1000, InventoryStore.getMarketValue(this.source)) * loinValueShare(speciesId, blk.part)));
          rows.push({ key: 'loinBlock', qty: 1, tpl: { ...base, subCategory: '손질 필렛', id: this.loinBlockItemId(blk.side, blk.part), name: `껍질 붙은 ${nameKo} ${blk.part === 'back' ? '등살' : '뱃살'} 덩어리 (${this.loinGradeNow()}) ${formatGramsKo(g)}`, icon: '', iconTexture: this.loinIcon(blk.part), basePrice: price, speciesId, weightG: g, lengthCm: this.source.lengthCm, originRegion: this.source.originRegion } });
          break;
        }
        case 'nakaochi': {
          const g = Math.max(1, Math.round((this.source.weightG ?? 800) * 0.03));
          rows.push({ key: 'nakaochi', qty: 1, tpl: { ...base, id: `inv_nakaochi_${speciesId}_${seq}`, name: `${nameKo} 중골 살 ${formatGramsKo(g)}`, icon: '', iconTexture: trimFleshIconKey(this.scene, speciesId, 'nakaochi') ?? this.loinIcon('nakaochi'), basePrice: Math.max(300, Math.round(this.marketPerG() * g * 0.9)), speciesId, weightG: g, originRegion: this.source.originRegion } });
          break;
        }
        case 'saku': {
          // 다듬은 덩어리 → 사쿠 n개(혈합육 · 껍질 뺀 살을 무게로 나눈다 · 값은 덩어리 값을 나눈다). 덩어리 아이템은 팝업 확정 때 뺀다
          const k = Number(/^t_trim_(\d)$/.exec(taskId ?? '')?.[1] ?? 0) - 1;
          const b = LOIN_BLOCKS[k];
          if (!b) break;
          const blockId = this.resumed ? this.source.id : this.loinBlockItemId(b.side, b.part);
          const blk = InventoryStore.find(blockId);
          const blockG = blk?.weightG ?? this.loinBlockGrams(this.process.profile, this.source, b.part);
          const blockPrice = blk?.basePrice ?? Math.round(Math.max(1000, InventoryStore.getMarketValue(this.source)) * loinValueShare(speciesId, b.part));
          // 333(3) — 사쿠 개수는 무게로(큰 개체는 사쿠 하나가 400g 언저리 — 도마의 나누기 선 수 `loinSakuN`과 따로다)
          const n = loinSakuUnits(blockG);
          const sg = Math.max(1, Math.round(blockG * (1 - LOIN_TRIM_SHARE.chiai - LOIN_TRIM_SHARE.skin) / n));
          const grade = this.loinGradeNow();
          const gk = ({ 특: 's', 상: 'a', 중: 'b', 하: 'c' } as Record<string, string>)[grade] ?? 'b';
          rows.push({ key: 'saku', qty: n, tpl: { ...base, subCategory: '손질 필렛', id: `inv_fillet_${speciesId}_${this.loinSeq}_saku_${b.part}_${gk}`, name: `${nameKo} ${b.part === 'back' ? '등살' : '뱃살'} 사쿠 (${grade}) ${formatGramsKo(sg)}`, icon: '', iconTexture: this.loinIcon(b.part === 'back' ? 'sakuback' : 'sakubelly'), basePrice: Math.max(300, Math.round(blockPrice / n)), speciesId, weightG: sg, lengthCm: this.source.lengthCm, originRegion: this.source.originRegion } });
          this.pendingLoinBlockId = blockId;
          break;
        }
        case 'chiai': {
          if (this.kamaResume) break;   // 333 — 가마살 덩이만 올린 세션에는 혈합육 · 껍질이 없다
          // 혈합육 — 이 세션에서 다듬은 덩어리 몫을 한 칸에(통짜 = 넷 · 재장착 = 하나)
          const total = this.resumed ? (this.source.weightG ?? 800)
            : LOIN_BLOCKS.reduce((a, b) => a + this.loinBlockGrams(this.process.profile, this.source, b.part), 0);
          const g = Math.max(1, Math.round(total * LOIN_TRIM_SHARE.chiai));
          rows.push({ key: 'chiai', qty: 1, tpl: { ...base, id: `inv_byp_chiai_${speciesId}_${seq}`, name: `${nameKo} 혈합육 ${formatGramsKo(g)}`, icon: '', iconTexture: trimFleshIconKey(this.scene, speciesId, 'chiai') ?? this.loinIcon('chiai'), basePrice: Math.max(200, g * 3), speciesId, weightG: g } });
          break;
        }
        case 'loinSkin':
          if (this.kamaResume) break;
          rows.push({ key: 'loinSkin', qty: this.resumed ? 1 : 4, tpl: { ...base, id: 'inv_byp_skin', name: '생선 껍질', icon: '', iconTexture: 'trim_skin', byproductKind: 'skin', basePrice: 250 } });
          break;
        case 'pureFillet':
          break;   // 순수 필렛은 최종 정산(showResult)에서 수율 계산으로 지급
      }
    }
    return rows;
  }

  /**
   * 321 — 갈빗대만 뗀 한 면 필렛(지아이뼈 분리 전) 아이콘: 그 어종의 한 면 필렛 그림,
   * 없으면(작은 생선 — 껍질 붙은 필렛이 한 덩이 그대로) 껍질 붙은 필렛 그림, 그것도 없으면 공용 사진.
   * 한 덩어리 그림(`skin`)은 지아이뼈를 가른 뒤(`inv_filletskin_`)의 것이라 19종 · 감성돔 · 잿방어에는 쓰지 않는다.
   */
  private wholeSideFilletIcon(speciesId: string): string {
    return speciesFilletIconKey(this.scene, speciesId, 'side')
      ?? speciesFilletIconKey(this.scene, speciesId, 'skin') ?? 'trim_fillet_skin';
  }

  /** 갈빗대 제거 완료 — **이미 지급된** 갈빗대 필렛 아이템을 '껍질이 붙어있는 필렛'으로 갱신 */
  private morphPendingFilletsToSkinOnly(): void {
    const nameKo = this.speciesName();
    for (const g of this.grantedLog) {
      if (!g.id.startsWith('inv_filletribs_')) continue;
      const item = InventoryStore.find(g.id);
      if (!item) continue;
      const w = Math.max(1, Math.round((item.weightG ?? 100) - (this.bypWeights().ribG / 2)));
      item.name = `껍질이 붙어있는 ${nameKo} 필렛 ${formatGramsKo(w)}`;
      // 321 — 갈빗대만 뗀 한 면 필렛(지아이뼈 분리 전)이다 — 한 덩어리 그림(`skin`)은 분리 뒤 `inv_filletskin_`의 것
      item.iconTexture = this.wholeSideFilletIcon(this.process.profile.speciesId);
      item.weightG = w;
    }
    // ── 재장착 세션 — 필렛이 grantedLog가 아니라 **원물(source)** 이다 (사용자 리포트 2026-08-04:
    //  "갈빗대 제거 후 순살 필렛이 안 나옴"). 정산이 원물을 소모하므로 모프 대상이 없으면
    //  필렛이 통째로 증발했다 → **대체 필렛을 새로 지급**한다 (id `inv_filletpin_` = 지아이
    //  분리부터 재개하는 재장착 대상. 가치는 원물 필렛 몫 승계).
    if (this.resumed && this.source.id.startsWith('inv_filletribs_')) {
      const speciesId = this.process.profile.speciesId;
      const w = Math.max(1, Math.round((this.source.weightG ?? 100) - (this.bypWeights().ribG / 2)));
      const tpl = {
        id: `inv_filletpin_${speciesId}_${InventoryStore.nextCatchSeq()}`,
        name: `껍질이 붙어있는 ${nameKo} 필렛 ${formatGramsKo(w)}`,
        icon: '', iconTexture: this.wholeSideFilletIcon(speciesId),
        category: 'food' as const, subCategory: '손질 필렛',
        basePrice: Math.max(500, Math.round(this.source.basePrice)),
        condition: 'live' as const, conditionSinceMs: Date.now(),
        equippable: false,
        speciesId, weightG: w, lengthCm: this.source.lengthCm, originRegion: this.source.originRegion,
      };
      if (InventoryStore.addItem(tpl, 1)) this.grantedLog.push({ id: tpl.id, qty: 1 });
      else this.grantFailed.push(tpl.name);
    }
    this.scene.events.emit('inventory-changed');
  }

  /** 지아이 분리로 껍질 필렛이 나올 때 — 지급돼 있던 갈빗대 필렛/모프 대체 필렛 회수 (분할됨) */
  private removeGrantedRibFillets(): void {
    this.grantedLog = this.grantedLog.filter((g) => {
      if (!g.id.startsWith('inv_filletribs_') && !g.id.startsWith('inv_filletpin_')) return true;
      InventoryStore.removeQty(g.id, g.qty);
      return false;
    });
  }

  /**
   * 넙치류 — 엔가와 섹션 완료로 '엔가와 제거된 껍질 필렛'이 나올 때,
   * 지급돼 있던 '껍질+엔가와 붙은 필렛'(inv_filletengw_)을 회수한다 (대체 지급 — 중복 방지).
   */
  private removeGrantedFlatFillets(): void {
    this.grantedLog = this.grantedLog.filter((g) => {
      if (!g.id.startsWith('inv_filletengw_')) return true;
      InventoryStore.removeQty(g.id, g.qty);
      return false;
    });
  }

  /**
   * 부산물 팝업 — [보관/버리기] 토글 + 확인 / (exitAfter) 손질 마치기.
   * **작업 완료**(머리·내장) 또는 **섹션 완료**(필렛·척추뼈 등) 시점에 호출되고,
   * 확인 후 onDone으로 진행을 이어받는다.
   */
  private showByproductPopup(
    yields: ButcherySectionYield[], label: string, exitBtn: boolean, onDone: () => void,
    taskId?: string,
  ): void {
    this.closeByproductPopup();
    this.stopGuideAnim();
    const rows = this.buildYieldRows(yields, taskId);
    if (rows.length === 0) { onDone(); return; }
    this.byproductDone = onDone;
    const keep = rows.map(() => true);

    const scene = this.scene;
    const W = 420, rowH = 42;
    const H = 92 + rows.length * rowH + (exitBtn ? 92 : 52);
    const c = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2).setDepth(1600);
    const dim = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55).setInteractive();
    const bg = scene.add.graphics();
    bg.fillStyle(0x16181d, 0.98); bg.fillRoundedRect(-W / 2, -H / 2, W, H, 8);
    bg.lineStyle(2, 0xc8a060, 1); bg.strokeRoundedRect(-W / 2, -H / 2, W, H, 8);
    const title = scene.add.text(0, -H / 2 + 24, `부산물 발생 — ${label.replace(/ \(.*\)$/, '')}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#ffe28a', fontStyle: 'bold',
    }).setOrigin(0.5);
    c.add([dim, bg, title]);

    rows.forEach((row, i) => {
      const ry = -H / 2 + 56 + i * rowH;
      if (row.tpl.iconTexture && scene.textures.exists(row.tpl.iconTexture)) {
        const img = scene.add.image(-W / 2 + 34, ry + 12, row.tpl.iconTexture);
        const s = Math.min(36 / img.width, 30 / img.height);
        img.setScale(s);
        c.add(img);
      }
      const nameT = scene.add.text(-W / 2 + 62, ry + 12, `${row.tpl.name}${row.qty > 1 ? `  x${row.qty}` : ''}`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1',
      }).setOrigin(0, 0.5);
      if (nameT.width > W - 240) nameT.setScale((W - 240) / nameT.width);
      // [보관] [버리기] — **선택형 2버튼** (선택된 쪽만 강조).
      //  ⚠ 구 단일 토글은 "현재 상태 표시"였는데 액션 버튼처럼 읽혀, '보관'이라 떠 있을 때
      //    누르면 오히려 버리기로 뒤집혔다 (사용자가 부산물을 의도치 않게 버리던 함정 UI).
      const tg = scene.add.graphics();
      const keepT = scene.add.text(W / 2 - 128, ry + 12, '보관', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', fontStyle: 'bold',
      }).setOrigin(0.5);
      const dropT = scene.add.text(W / 2 - 58, ry + 12, '버리기', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', fontStyle: 'bold',
      }).setOrigin(0.5);
      const paint = (): void => {
        tg.clear();
        // 보관 버튼 (좌)
        tg.fillStyle(keep[i] ? 0x0d4a2e : 0x1c1f26, keep[i] ? 0.95 : 0.7);
        tg.fillRoundedRect(W / 2 - 158, ry, 60, 24, 4);
        tg.lineStyle(1.4, keep[i] ? cv(0x4af2a1) : 0x414856, 0.95);
        tg.strokeRoundedRect(W / 2 - 158, ry, 60, 24, 4);
        // 버리기 버튼 (우)
        tg.fillStyle(!keep[i] ? 0x4a1d1d : 0x1c1f26, !keep[i] ? 0.95 : 0.7);
        tg.fillRoundedRect(W / 2 - 92, ry, 68, 24, 4);
        tg.lineStyle(1.4, !keep[i] ? cv(0xff6b6b) : 0x414856, 0.95);
        tg.strokeRoundedRect(W / 2 - 92, ry, 68, 24, 4);
        keepT.setColor(keep[i] ? cvCss('#7fe6b0') : '#687285');
        dropT.setColor(!keep[i] ? cvCss('#ff9a9a') : '#687285');
      };
      paint();
      const keepHit = scene.add.rectangle(W / 2 - 128, ry + 12, 60, 24, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      keepHit.on('pointerdown', () => { keep[i] = true; paint(); });
      const dropHit = scene.add.rectangle(W / 2 - 58, ry + 12, 68, 24, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      dropHit.on('pointerdown', () => { keep[i] = false; paint(); });
      c.add([tg, keepT, dropT, nameT, keepHit, dropHit]);
    });

    const mkBtn = (y: number, label: string, color: string, stroke: number, onClick: () => void): void => {
      const g = scene.add.graphics();
      g.fillStyle(0x22262e, 0.98); g.fillRoundedRect(-150, y - 16, 300, 32, 5);
      g.lineStyle(1.5, stroke, 0.95); g.strokeRoundedRect(-150, y - 16, 300, 32, 5);
      const t = scene.add.text(0, y, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = scene.add.rectangle(0, y, 300, 32, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', onClick);
      c.add([g, t, hit]);
    };
    const by0 = H / 2 - (exitBtn ? 66 : 32);
    mkBtn(by0, '확인 후 계속 (Enter)', '#F6D58A', 0xc9973f, () => this.confirmByproductPopup(false));
    if (exitBtn) {
      mkBtn(by0 + 38, '보관 후 손질 마치기 (필렛 저장)', '#ffd257', 0xc8a060, () => this.confirmByproductPopup(true));
    }

    applyScreenFixed(c);
    this.byproductPopup = c;
    // 확정 시점에 keep 상태를 읽도록 보관
    (c as Phaser.GameObjects.Container & { __rows?: typeof rows; __keep?: boolean[] }).__rows = rows;
    (c as Phaser.GameObjects.Container & { __rows?: typeof rows; __keep?: boolean[] }).__keep = keep;
  }

  private closeByproductPopup(): void {
    this.byproductPopup?.destroy();
    this.byproductPopup = undefined;
  }

  /** 열린 부산물 팝업의 [보관] 선택분을 **즉시 지급**하고 팝업을 닫는다. 지급 수 반환 */
  private absorbByproductPopup(): number {
    const c = this.byproductPopup as (Phaser.GameObjects.Container & {
      __rows?: { key: string; tpl: Omit<InvItem, 'slot' | 'qty'>; qty: number }[]; __keep?: boolean[];
    }) | undefined;
    if (!c) return 0;
    const rows = c.__rows ?? [];
    const keep = c.__keep ?? [];
    const kept = rows.filter((_, i) => keep[i]);
    // 껍질 붙은 순살 필렛(지아이 분리 산출)이 나오면 — 갈빗대 필렛 2장이 4장으로 쪼개진 것이므로
    // 앞서 지급한 갈빗대 필렛을 회수한다 (중복 방지)
    if (kept.some((r) => r.key === 'skinFillet')) this.removeGrantedRibFillets();
    // 넙치류 — 엔가와 제거 필렛(대체 지급)이 나오면 기존 엔가와 붙은 필렛 회수
    if (kept.some((r) => r.key === 'flatSkinFillet')) this.removeGrantedFlatFillets();
    this.grantRows(kept);
    // 317 — 다듬은 덩어리는 사쿠가 대신한다(보관 · 버리기와 상관없이 그 덩어리는 도마에서 다 썼다).
    //  재장착 세션은 덩어리가 원물이라 여기서 빠진다 — 이 뒤로는 체크포인트(나가도 사쿠는 남는다)
    if (this.pendingLoinBlockId && rows.some((r) => r.key === 'saku')) {
      const id = this.pendingLoinBlockId;
      InventoryStore.removeItem(id, false);
      this.grantedLog = this.grantedLog.filter((g) => g.id !== id);
      this.pendingLoinBlockId = undefined;
      if (this.checkpoint === 'none') this.checkpoint = 'fillets';
      this.scene.events.emit('inventory-changed');
    }
    // 333 — 가마살 덩이를 버렸으면 도려낼 것이 없다(「가마살」 두 작업을 끝난 것으로 넘긴다)
    if (rows.some((r) => r.key === 'kama') && !kept.some((r) => r.key === 'kama')) this.skipKamaTrimTasks();
    // 333 — 도려낸 횟감이 덩이를 대신한다(보관 · 버리기와 상관없이 그 덩이는 도마에서 다 썼다).
    //  덩이를 다시 올린 세션은 덩이가 원물이라 정산(종료)이 하나를 뺀다 — 여기서는 체크포인트만 건다
    if (this.pendingKamaBlockId && rows.some((r) => r.key === 'kamaMeat')) {
      const id = this.pendingKamaBlockId;
      this.pendingKamaBlockId = undefined;
      if (!this.kamaResume) {
        InventoryStore.removeQty(id, 1);
        const log = this.grantedLog.find((g) => g.id === id);
        if (log) { log.qty -= 1; if (log.qty <= 0) this.grantedLog = this.grantedLog.filter((g) => g !== log); }
      }
      this.kamaMeatGranted += kept.filter((r) => r.key === 'kamaMeat').reduce((n, r) => n + r.qty, 0);   // 333(2) — 큰 개체는 한 칼에 횟감 여러 덩이
      if (this.checkpoint === 'none') this.checkpoint = 'fillets';
      this.scene.events.emit('inventory-changed');
    }
    this.closeByproductPopup();
    return kept.length;
  }

  /** 팝업 확정 — [보관] 행 **즉시 인벤토리 지급** (사용자 지시 2026-08-03). exitNow면 정산 종료 */
  private confirmByproductPopup(exitNow: boolean): void {
    if (!this.byproductPopup) return;
    const kept = { length: this.absorbByproductPopup() };
    const done = this.byproductDone;
    this.byproductDone = undefined;
    this.flash(kept.length
      ? `부산물 ${kept.length}종 인벤토리에 지급되었습니다`
      : '부산물을 버렸습니다', true);
    if (exitNow) {
      // 즉시 종료 — 체크포인트 갱신 후 정산 (필렛만 저장하고 손질 마침)
      if (this.section.id === 'sec_fillet_b') this.checkpoint = 'fillets';
      if (this.section.id === 'sec_rib') { this.checkpoint = 'ribs'; this.morphPendingFilletsToSkinOnly(); }
      this.settleAtCheckpoint();
      return;
    }
    if (done) done();
    else this.advanceSection();
  }

  /**
   * 레저 실지급 — `addItem`은 **칸이 없으면 조용히 false**를 반환하므로 실패를 모아 알린다.
   * (부산물이 말없이 사라지던 원인 중 하나 — 사용자 리포트 2026-07-31)
   */
  /** 부산물 행 **즉시 지급** — 성공분은 grantedLog에 기록(이탈 회수/변형용), 실패는 경고 */
  private grantRows(rows: { key: string; tpl: Omit<InvItem, 'slot' | 'qty'>; qty: number }[]): void {
    for (const p of rows) {
      const tpl = p.tpl as Parameters<typeof InventoryStore.addItem>[0];
      if (InventoryStore.addItem(tpl, p.qty)) {
        this.grantedLog.push({ id: p.tpl.id, qty: p.qty });
        if (p.tpl.id.includes('_saku_')) this.loinSakuGranted += p.qty;
      } else this.grantFailed.push(p.tpl.name);
    }
    // dev 진단 — "부산물이 안 들어왔다" 리포트 시 콘솔에서 지급 시점 상태를 확인
    if (import.meta.env.DEV) {
      console.log('[Butchery] 부산물 지급:',
        rows.map((p) => `${p.tpl.name} x${p.qty}`).join(', ') || '(지급 대상 없음)',
        this.grantFailed.length ? `실패 ${this.grantFailed.length}건(칸 부족)` : '');
    }
    if (this.grantFailed.length) {
      this.flash(`인벤토리 칸 부족 — ${this.grantFailed.length}종 미지급`, false);
    }
    this.scene.events.emit('inventory-changed');
  }

  /** 체크포인트 **전** 이탈 — 원물 보존 규칙: 이번 세션에 지급했던 부산물을 전량 회수 */
  private revokeGranted(): void {
    for (const g of this.grantedLog) InventoryStore.removeQty(g.id, g.qty);
    if (import.meta.env.DEV && this.grantedLog.length) {
      console.log('[Butchery] 체크포인트 전 이탈 — 지급분 회수:', this.grantedLog.length, '건');
    }
    this.grantedLog = [];
  }

  /** 체크포인트 정산 — 부산물은 팝업 시점에 이미 지급됨. 원물 소모 + XP + 종료 오버레이 */
  private settleAtCheckpoint(): void {
    if (this.done) return;
    this.done = true;
    this.stopGuideAnim();
    this.stopActionAnim();
    this.absorbByproductPopup();   // 아직 열린 팝업이 있으면 그 선택분까지 지급
    InventoryStore.removeItem(this.source.id, false);
    const xp = Math.round(14 + (this.checkpoint === 'ribs' ? 10 : 0));
    const lv = GameState.addFilletingXp(xp);

    // 오버레이는 고정 도마 rect 기준 — 생선 회전 상태와 무관하게 같은 자리
    const BX = this.boardX, BY = this.boardY, BW = this.boardW, BH = this.boardH;
    const c = this.scene.add.container(0, 0);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x121418, 0.96);
    bg.fillRoundedRect(BX + 40, BY + 20, BW - 80, BH - 40, 8);
    bg.lineStyle(2, 0xffd257, 0.95);
    bg.strokeRoundedRect(BX + 40, BY + 20, BW - 80, BH - 40, 8);
    const title = this.scene.add.text(BX + BW / 2, BY + 58, '손질 종료 — 필렛 저장', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '20px', color: '#ffd257', fontStyle: 'bold',
    }).setOrigin(0.5);
    const desc = this.scene.add.text(BX + BW / 2, BY + 92,
      `보관 선택한 부산물이 인벤토리에 지급되었습니다. (+${xp} XP · Lv.${lv.level})\n`
      + '필렛은 나중에 도마에 다시 올려 이어서 손질할 수 있습니다 (추후 재장착 지원).', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', align: 'center', lineSpacing: 6,
      }).setOrigin(0.5, 0);
    const btnBg = this.scene.add.graphics();
    btnBg.fillStyle(0x313641, 0.98);
    btnBg.fillRoundedRect(BX + BW / 2 - 70, BY + BH - 66, 140, 34, 5);
    btnBg.lineStyle(1.5, 0xc9973f, 1);
    btnBg.strokeRoundedRect(BX + BW / 2 - 70, BY + BH - 66, 140, 34, 5);
    const btnTxt = this.scene.add.text(BX + BW / 2, BY + BH - 49, '확인', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#F6D58A', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(BX + BW / 2, BY + BH - 49, 140, 34, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this.cbs.onComplete());
    c.add([bg, title, desc, btnBg, btnTxt, hit]);
    this.add(c);
    this.applyFix();
  }

  // ═══════════════════════════════════════════════════
  // 좌표/판정 헬퍼
  // ═══════════════════════════════════════════════════
  /** 스크린 → 생선 bbox 정규화 (0~1). 영역 밖이면 null */
  private toNorm(p: Phaser.Input.Pointer, slack = 0.12): CutPoint | null {
    const R = this.subjectRect;
    const u = (p.x - this.x - R.x) / R.w;
    const v = (p.y - this.y - R.y) / R.h;
    // 회전된 도마에서도 판정은 항상 **생선 로컬 좌표**에서 한다 (가이드 좌표계와 동일 기준)
    const [lx, ly] = this.unrotNorm(u, v);
    if (lx < -slack || lx > 1 + slack || ly < -slack || ly > 1 + slack) return null;
    return { x: lx, y: ly };
  }

  private freshnessFactor(item: InvItem): number {
    switch (item.condition) {
      case 'live': return 1.0;
      case 'fresh': return 0.9;
      case 'chilled': return 0.85;   // 냉장은 사시미 취급 가능
      case 'normal': return 0.6;     // 보통 — 사시미 부적합 (등급 하락)
      case 'frozen': return 0.55;
      case 'thawed': return 0.5;
      case 'bad': return 0.35;
      case 'spoiled': return 0.25;
      default: return 0.85;
    }
  }

  /** speciesId가 없는 레거시 어획물 — 이름으로 추정 */
  private guessSpecies(item: InvItem): string {
    const n = item.name;
    if (n.includes('감성돔')) return 'black_seabream';
    if (n.includes('긴꼬리')) return 'longtail_blackfish';
    if (n.includes('벵에돔')) return 'largescale_blackfish';
    if (n.includes('광어') || n.includes('넙치')) return 'flatfish';
    if (n.includes('농어')) return 'sea_bass';
    if (n.includes('방어')) return 'yellowtail';
    if (n.includes('고등어')) return 'chub_mackerel';   // 300 D
    if (n.includes('부시리')) return 'amberjack';
    if (n.includes('참돔')) return 'red_seabream';
    if (n.includes('돌돔')) return 'stone_beakperch';
    if (n.includes('강담돔')) return 'spotted_knifejaw';
    if (n.includes('전갱이')) return 'horse_mackerel';
    if (n.includes('삼치')) return 'spanish_mackerel';   // 301
    // 313 — 새로 손질되는 어종(긴 이름을 먼저 — 학꽁치 ⊃ 꽁치 · 가숭어 ⊃ 숭어 · 강도다리 ⊃ 도다리)
    if (n.includes('우럭') || n.includes('조피볼락')) return 'black_rockfish';
    if (n.includes('청볼락')) return 'blue_rockfish';
    if (n.includes('황볼락')) return 'golden_rockfish';
    if (n.includes('열기') || n.includes('불볼락')) return 'red_snapper_rockfish';
    if (n.includes('가숭어')) return 'redlip_mullet';
    if (n.includes('숭어')) return 'striped_mullet';
    if (n.includes('망상어')) return 'surfperch';
    if (n.includes('용치놀래기')) return 'rainbow_wrasse';
    if (n.includes('학꽁치')) return 'halfbeak';
    if (n.includes('꽁치')) return 'pacific_saury';
    if (n.includes('눈퉁멸')) return 'round_herring';
    if (n.includes('보리멸')) return 'northern_whiting';
    if (n.includes('문절망둑')) return 'yellowfin_goby';
    if (n.includes('개서대')) return 'tonguefish';
    if (n.includes('강도다리')) return 'starry_flounder';
    if (n.includes('도다리')) return 'frog_flounder';
    if (n.includes('문치가자미')) return 'flounder';
    return 'black_seabream';
  }

  /** 현재 스테이지가 회칼이 필요한 회뜨기(장 뜨기/박피) 단계인지 */
  private isFilletingStage(): boolean {
    const id = this.process.stage?.id ?? '';
    return id === 'tail_grip' || id.startsWith('fillet_') || id === 'peel'
      // 넙치류 다섯장뜨기 — 포 뜨기/엔가와 분리도 회뜨기 단계 (회칼 소프트 게이트 대상)
      || id.startsWith('flat_belly_') || id.startsWith('flat_back_') || id.startsWith('engawa_');
  }

  /** 체장 미달 — 회뜨기 비효율(통마리 유도 대상) */
  private isUndersized(): boolean {
    const len = this.source.lengthCm ?? 999;
    return len < this.process.profile.minFilletLengthCm;
  }

  /**
   * 회칼 미보유 + 회뜨기 단계 하드 잠금 — TUNING.butchery.knifeHardLock=true일 때만.
   * 기본(false)은 소프트 페널티: 막칼 폴백으로 진행 허용(수율 0.85 + 등급 '상' 캡),
   * 사이드바에 안내 + [통마리로 마무리] 선택지 유지.
   */
  private knifeLocked(): boolean {
    if (!TUNING.butchery.knifeHardLock) return false;
    return !this.knife && !this.process.finished && !this.done && this.isFilletingStage();
  }

  // ═══════════════════════════════════════════════════
  // 입력 (프리미티브별)
  // ═══════════════════════════════════════════════════
  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.sheetViewer) return;   // 시트 뷰어 열림 중 — 손질 입력 차단 (뷰어 자체 핸들러가 처리)
    if (this.editMode) {            // dev 가이드 편집 (손질 입력 차단)
      const lx = p.x - this.x, ly = p.y - this.y;
      let best = -1, bestD = 16;
      this.editHandles.forEach((h, i) => { const d = Math.hypot(lx - h.sx, ly - h.sy); if (d < bestD) { bestD = d; best = i; } });
      // 우클릭 = 핸들 점 삭제 (곡선 다듬기)
      if (p.rightButtonDown()) {
        if (best >= 0) this.editDeletePoint(best);
        return;
      }
      // 곡선 그리기 모드 — 도마 안에서 시작하면 자유곡선 캡처
      if (this.editDraw) {
        const n0 = this.toNorm(p, 0.05);
        if (n0) {
          this.editDrawPts = [n0];
          if (!this.editDrawG) { this.editDrawG = this.scene.add.graphics(); this.add(this.editDrawG); }
          this.paintEditDraw();
        }
        return;
      }
      this.editDragIdx = best;
      return;
    }
    if (this.process.finished || this.done || this.knifeLocked() || this.flipping || this.actionAnim) return;
    if (this.awaitingSelect) {
      this.flash('우측 상단 작업 목록에서 다음 작업을 선택하세요', false);
      return;
    }
    if (this.byproductPopup) return;
    const stage = this.process.stage;
    if (!stage) return;
    const n = this.toNorm(p);
    if (!n) return;
    // 방향 불일치 — 조용한 무시 대신 명확한 안내 (수동 뒤집기 유도, 먹통 방지)
    if (!this.process.canAct()) {
      this.flash(`먼저 [${this.orientLabel(stage.orientation)}] 방향으로 — 좌우(F)/상하(V) 뒤집기`, false);
      return;
    }

    if (stage.primitive === 'tap') {
      const tp = stage.tapPoint ?? { x: 0.16, y: 0.38 };
      const dist = Math.hypot(n.x - tp.x, n.y - tp.y);
      const r = this.process.submitTap(dist);
      // 두족류 껍질 들추기(092차 — 클릭 1회)는 시메가 아니다 — 문구 분기
      const skinLift = stage.id === 'ceph_flip_skin';
      playSfx(r.passed ? (skinLift ? 'flip' : 'knife_cut') : 'work_miss');
      this.flash(r.passed
        ? (skinLift ? `껍질 가장자리를 들춰 잡았습니다 (정확도 ${(r.quality * 100).toFixed(0)}%)`
          : `시메 성공 (정확도 ${(r.quality * 100).toFixed(0)}%) — 선도가 유지됩니다`)
        : (skinLift ? '빗나갔습니다 — 표시된 가장자리 지점을 클릭하세요'
          : '빗나갔습니다 — 눈 뒤 지점을 다시 탭하세요'), r.passed);
      const willFlip = this.process.orientation !== this.renderedOrientation;
      if (r.passed && !willFlip) this.playActionAnim(stage);   // 전환은 연출 완료 후 (플래시 방지)
      else this.refresh();
      if (r.passed) this.onStageComplete(stage.id, r.quality);
    } else if (primitiveInput(stage.primitive) === 'path') {
      this.tracing = true;
      this.tracePoints = [n];
      this.traceG.clear();
      // 넙치류 포 뜨기(경계 칼길·분리 1/2) — 칼 팔로우 세션 시작 (84차)
      if (this.flatKnifeInfo(stage.id)) this.startKnifeFollow(stage);
    } else if (primitiveInput(stage.primitive) === 'fill') {
      // 박피 당기기 = **껍질(도마 왼쪽 회색)을 클릭**해서 시작 (사용자 지시 2026-07-31)
      if (stage.id === 'peel_pull' && n.x > 0.42) {
        this.flash('왼쪽 껍질을 잡고 시작하세요', false);
        return;
      }
      // 문어 소금 치대기 — **굵은소금 1개 소모 게이트** (097차. 시작 시점에 1회 차감)
      if (stage.id === 'octo_salt' && !this.octoSaltPaid) {
        const salt = InventoryStore.items.find((i) => i.id === 'inv_coarse_salt' && i.qty > 0);
        if (!salt) {
          this.flash('굵은소금이 필요합니다 — 식자재마트에서 구매하세요', false);
          return;
        }
        InventoryStore.removeQty('inv_coarse_salt', 1);
        this.octoSaltPaid = true;
        this.flash('굵은소금 1개 사용 — 몸 전체를 왕복으로 치대세요', true);
      }
      this.tracing = true;
      this.lastFillPt = n;
    } else if (stage.primitive === 'peel') {
      // 잡기 시작 지점 — 스테이지가 지정한 tapPoint(두족류: 몸통 끝/위 가장자리) 우선,
      // 없으면 어류 관례(꼬리 손잡이 = 우측 끝). ⚠ 구 구현은 x>0.72 하드코딩이라
      // 대각 스윕(껍질 뜯기 ② — 시작점 y 0.106)의 잡기 지점을 인식하지 못했다 (091차).
      if (stage.tapPoint) {
        const rad = (stage.tapRadius ?? 0.14) * 1.6;
        if (Math.hypot(n.x - stage.tapPoint.x, n.y - stage.tapPoint.y) <= rad) this.peelStart = n;
        else this.flash('표시된 지점을 잡고 시작하세요', false);
      } else if (n.x > 0.72) this.peelStart = n;
      else this.flash('꼬리 쪽 손잡이를 잡고 시작하세요', false);
    }
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (this.editMode) {
      // 곡선 그리기 캡처 중 — 일정 간격으로 궤적 누적 (그 외에는 핸들 드래그)
      if (this.editDraw) {
        if (this.editDrawPts.length > 0 && p.isDown) {
          const n = this.toNorm(p, 0.08);
          const last = this.editDrawPts[this.editDrawPts.length - 1];
          if (n && Math.hypot(n.x - last.x, n.y - last.y) > 0.006) {
            this.editDrawPts.push(n);
            this.paintEditDraw();
          }
        }
        return;
      }
      this.updateEditDrag(p);
      return;
    }
    if (this.done || this.knifeLocked() || this.flipping || this.actionAnim) return;
    if (!this.tracing && !this.peelStart) return;
    const stage = this.process.stage;
    if (!stage) return;
    const n = this.toNorm(p);
    if (!n) return;

    if (this.tracing && primitiveInput(stage.primitive) === 'path') {
      const last = this.tracePoints[this.tracePoints.length - 1];
      if (Math.hypot(n.x - last.x, n.y - last.y) > 0.01) {
        this.tracePoints.push(n);
        // 칼선 렌더 (은색) — 반드시 toPanelPx(회전 변환) 경유.
        //  ⚠ 좌표는 생선 로컬 정규화라, 직접 fishX+n.x·fishW로 그리면 90° 회전 시
        //    세로로 그었는데 자국이 가로로 남는다 (사용자 리포트 2026-08-06).
        const [lpx, lpy] = this.toPanelPx(last);
        const [npx, npy] = this.toPanelPx(n);
        this.traceG.lineStyle(2.2, 0xe8f4ff, 0.9);
        this.traceG.lineBetween(lpx, lpy, npx, npy);
        this.feedKnife(n);   // 포 뜨기 칼 팔로우 — 드래그 샘플 적립 (해당 스테이지가 아니면 no-op)
        // 두족류 진행 프레임 스테이지(날개 뜯기 등) — 드래그가 유도선을 따라간 만큼
        // 들려지는 실사가 **실시간으로** 넘어간다 (093차 사용자 지시).
        if (this.process.cephalopod && cephHasDragFrames(stage.id) && stage.cut) {
          const gp = stage.cut.guidePath;
          const dxs = gp[gp.length - 1].x - gp[0].x, dys = gp[gp.length - 1].y - gp[0].y;
          const gLen2 = Math.max(1e-6, dxs * dxs + dys * dys);
          this.peelDragT = Math.max(0, Math.min(1,
            ((n.x - gp[0].x) * dxs + (n.y - gp[0].y) * dys) / gLen2));
          const nowMs = this.scene.time.now;
          if (nowMs - this.lastPeelDrawMs > 45) {
            this.lastPeelDrawMs = nowMs;
            this.drawFish();
          }
        }
      }
    } else if (this.peelStart && stage.primitive === 'peel') {
      // ── 껍질 뜯기 라이브 진행 (092차) — 잡은 지점에서 스윕 방향으로 끌어낸 비율만큼
      //    진행 프레임(온전→4.1 / 4.1→합성B)이 넘어가고, 그립 링 + 뜯김 잔선이 따라온다.
      const sw = this.sweepPathFor(stage);
      const dxs = sw[sw.length - 1].x - sw[0].x, dys = sw[sw.length - 1].y - sw[0].y;
      const swLen = Math.max(1e-6, Math.hypot(dxs, dys));
      const along = ((n.x - this.peelStart.x) * dxs + (n.y - this.peelStart.y) * dys) / swLen;
      this.peelDragT = Math.max(0, Math.min(1, along / swLen));
      // 도마 그림 경량 재드로우 (45ms 스로틀 — peelSaw 패턴)
      const nowMs = this.scene.time.now;
      if (nowMs - this.lastPeelDrawMs > 45) {
        this.lastPeelDrawMs = nowMs;
        this.drawFish();
      }
      // 라이브 시각 피드백 — 뜯김 잔선(잡은 지점 → 커서) + 그립 링
      this.traceG.clear();
      const [ax, ay] = this.toPanelPx(this.peelStart);
      const [bx, by] = this.toPanelPx(n);
      this.traceG.lineStyle(3, 0x7fe6b0, 0.5);
      this.traceG.lineBetween(ax, ay, bx, by);
      this.traceG.lineStyle(2.4, 0xffffff, 0.9);
      this.traceG.strokeCircle(bx, by, 7.5);
      this.traceG.fillStyle(0xffd9c8, 0.95);
      this.traceG.fillCircle(bx, by, 3.4);
    } else if (this.tracing && (primitiveInput(stage.primitive) === 'fill')) {
      if (this.lastFillPt) {
        // 게이지 = 스윕 경로 커버리지 (제자리 흔들기로는 안 찬다)
        const delta = this.sweepCoverDelta(stage, n);
        // 커서가 지나가는 위치마다 비늘/부스러기 튐 (진행 방향 앞쪽으로)
        const nowMs = this.scene.time.now;
        const mvx = n.x - this.lastFillPt.x, mvy = n.y - this.lastFillPt.y;
        if (nowMs - this.lastFlakeMs > 40 && Math.hypot(mvx, mvy) > 0.004) {
          this.lastFlakeMs = nowMs;
          if (delta > 0) {
            if (stage.primitive === 'drag_fill') playSfx('knife_scale');
            else if (stage.id === 'peel_pull') playSfx('knife_scale', { pitch: 0.6 });
            else playSfx('knife_gut');
          }
          // 위치·진행 방향 모두 화면 좌표(toPanelPx) 기준 — 회전 시에도 커서를 따라간다
          const [bpx, bpy] = this.toPanelPx(n);
          const [blx, bly] = this.toPanelPx(this.lastFillPt);
          this.spawnScaleBurst(
            bpx, bpy,
            Math.atan2(bpy - bly, bpx - blx),
            delta > 0 ? 5 : 2,
            stage.primitive === 'drag_fill' ? 'scale' : 'gut',
          );
        }
        const res = this.process.submitFill(delta);
        if (res.stageDone) {
          // 내장/핏줄(scoop) 상태는 doneStages에서 파생 — 여기선 비늘 면수만 센다
          if (stage.primitive === 'drag_fill') this.scaledSides++;
          this.tracing = false;
          this.flash(stage.primitive === 'drag_fill' ? '비늘을 말끔히 벗겼습니다'
            : stage.id === 'vessel_scrub' ? '척추 아래 핏줄을 긁어냈습니다' : '내장을 통째로 꺼냈습니다', true);
          const willFlip = this.process.orientation !== this.renderedOrientation;
          // 박피 당기기(peel_pull)는 게이지 완료 후 **선 따라 칼 스윕 연출을 하지 않는다** —
          //  드래그 중 위아래 톱질 연출이 이미 재생됐으므로 중복·어색 (사용자 지시 2026-08-05).
          if (!willFlip && stage.id !== 'peel_pull') this.playActionAnim(stage, this.sweepPathFor(stage));
          else this.refresh();
          this.onStageComplete(stage.id, 1);
        } else {
          this.updateFillBar(res.progress);
        }
      }
      this.lastFillPt = n;
    }
  }

  private onPointerUp(p: Phaser.Input.Pointer): void {
    if (this.editMode) {                                    // dev 편집 — 드래그/캡처 종료
      if (this.editDraw && this.editDrawPts.length > 0) this.commitEditDraw();
      this.editDragIdx = -1;
      return;
    }
    if (this.done || this.knifeLocked() || this.flipping) { this.tracing = false; this.peelStart = null; return; }
    const stage = this.process.stage;

    // 박피 당김 판정 — 당김 방향은 **스테이지의 스윕 경로**를 따른다 (없으면 어류 관례 = 좌로).
    //  ⚠ 구 구현은 "좌로 당김" 고정이라 대각 스윕(껍질 뜯기 ② — 아래·왼쪽 45°)에서
    //    수직 성분이 전부 벌점 처리되어 가이드를 그대로 따라도 실패했다 (091차).
    if (this.peelStart && stage?.primitive === 'peel') {
      const n = this.toNorm(p, 0.4) ?? this.peelStart;
      const sw = stage.sweepPath;
      const dirRaw = sw && sw.length >= 2
        ? { x: sw[sw.length - 1].x - sw[0].x, y: sw[sw.length - 1].y - sw[0].y }
        : { x: -1, y: 0 };
      const dirLen = Math.max(1e-6, Math.hypot(dirRaw.x, dirRaw.y));
      const dir = { x: dirRaw.x / dirLen, y: dirRaw.y / dirLen };
      const mvx = n.x - this.peelStart.x, mvy = n.y - this.peelStart.y;
      const along = mvx * dir.x + mvy * dir.y;                       // 스윕 방향 성분 = +
      const perp = Math.abs(mvx * -dir.y + mvy * dir.x);             // 직각 이탈
      const angleQ = Math.max(0.2, 1 - perp / Math.max(0.12, along));
      // 당김량은 **스윕 길이 비례** — 구 절대거리(along×1.5)는 095차 단계 분할로 스윕이
      // 짧아지자(1/4 구간 0.158) 가이드를 끝까지 따라도 임계(0.25) 미달이었다.
      const quality = Math.max(0, Math.min(1, along / Math.max(0.12, dirLen))) * angleQ;
      const r = this.process.submitPeelPull(quality);
      playSfx(r.passed ? 'knife_gut' : 'work_miss');
      this.flash(r.passed
        ? (r.stageDone ? '뜯어냈습니다!' : `껍질 분리 — 남은 장 ${r.pullsLeft}`)
        : '당김이 약합니다 — 잡은 지점에서 유도선 방향으로 길게 당기세요', r.passed);
      this.peelStart = null;
      this.traceG.clear();
      const willFlip = this.process.orientation !== this.renderedOrientation;
      // 성공 = 마무리 뜯김 연출 (092차 — stageDone에도 재생: 스윕 추종 + 완료 프레임을
      //  cephAnimOverride로 표시. 스테이지 전환은 연출 완료 후 pendingAfterAction이 처리).
      //  실패 = 시작 프레임 복귀. ⚠ 성공 시 process는 이미 다음 스테이지 — peelDragT는 리셋하고
      //  완료 프레임은 CEPH_ANIM_FRAMES(오버라이드)가 담당한다.
      this.peelDragT = 0;
      if (r.passed && !willFlip) this.playActionAnim(stage);
      else if (r.passed) this.refresh();
      else this.drawFish();
      if (r.stageDone) this.onStageComplete(stage.id, quality);
      return;
    }
    this.peelStart = null;

    // 가이드 컷 판정
    if (this.tracing && stage && primitiveInput(stage.primitive) === 'path') {
      this.tracing = false;
      const strokesBefore = stage.cut?.strokesRequired
        ? stage.cut.strokesRequired - this.process.currentStrokesLeft
        : 0;
      // 넙치류 포 뜨기 — 이 스테이지의 칼 팔로우 세션이 살아 있는가 (84차)
      const knife = !!this.knifeFx && this.knifeFx.stageId === stage.id;
      // 3분할 스냅샷은 **submit 전** — 마지막 컷이면 advance가 donePathIndices를 리셋한다 (096차)
      const headDoneBefore = stage.id === 'ceph_head_split' ? [...this.process.donePathIndices] : null;
      const r = this.process.submitCut(this.tracePoints);
      this.tracePoints = [];
      this.scene.time.delayedCall(150, () => this.traceG.clear());
      if (!r.passed) {
        this.flash('가이드 선을 따라 다시 그어주세요 (커버율 부족)', false);
        playSfx('work_miss');
        if (knife) this.failKnife();   // 칼 페이드아웃 + 라이브 벌어짐 원복
        // 두족류 진행 프레임 — 실패한 드래그로 넘어간 프레임을 시작 상태로 되돌린다 (093차)
        if (this.process.cephalopod && this.peelDragT > 0) {
          this.peelDragT = 0;
          this.drawFish();
        }
      } else {
        playSfx('knife_cut');
        if (stage.id === 'head_flip') this.headOff = true;
        // 머리부 3분할 — 방금 그은 선의 조각 밀림 연출 예약 + 완료선 스냅샷
        //  (advance로 donePathIndices가 리셋되어도 연출 동안 앞선 벌어짐을 유지 — 096차)
        if (headDoneBefore && r.matchedPath >= 0) {
          this.headSplitDoneSnap = headDoneBefore;
          this.headSplitAnim = { idx: r.matchedPath, t: 0 };
        }
        this.flash(r.stageDone
          ? `컷 성공 — 정확도 ${(r.quality * 100).toFixed(0)}%`
          : `칼집 ${r.strokesLeft}회 남음 (정확도 ${(r.quality * 100).toFixed(0)}%)`, true);
      }
      // 장뜨기 — 칼이 지나간 뒤 **벌어지는 연출** 단계 예약 (칼집 회차 = 벌어짐 정도).
      //  스테이지가 넘어가도(3회째/분리) 연출 동안은 마지막 벌어짐을 유지한다.
      if (r.passed && stage.id.startsWith('fillet_')) {
        // 배쪽(sever·ribsever·bellyribcut)=belly / 등쪽(score·ribcut)=dorsal
        const belly = stage.id.includes('sever') || stage.id.includes('belly');
        const view = belly ? 'belly' : 'dorsal';
        // **연결부 끊기 단계는 이미 완전히 벌어진 상태** — 벌어짐 3 고정.
        //  ⚠ 구 구현은 `strokesBefore + 1`이라 1스트로크 스테이지(ribcut/bellyribcut)에서 **1**이 되어,
        //    연출 순간 "살짝만 열린" 그림이 튀었다 (사용자 리포트 2026-07-31).
        //    2면은 스테이지가 쪼개져 있으므로 **완료된 앞 단계까지 누적**해서 계산한다.
        const done = (id: string): boolean => this.doneStages.has(id);
        const junction = stage.id.includes('ribsever') || stage.id.endsWith('ribcut');
        let openState: number;
        if (junction) {
          openState = 3;
        } else if (stage.id.startsWith('fillet_1')) {
          const base = belly
            ? (done('fillet_1_bellyribcut') ? 1 : 0)
            : (done('fillet_1_score') ? 1 : 0) + (done('fillet_1_score2') ? 1 : 0);
          openState = Math.min(3, base + strokesBefore + 1);
        } else {
          openState = Math.min(3, strokesBefore + 1);
        }
        this.filletOpenPending = { view, state: openState, mirrorX: stage.id.startsWith('fillet_1') };
      }
      const willFlip = this.process.orientation !== this.renderedOrientation;
      // 다중 유도선이면 방금 판정된 그 선(matchedPath)을 따라 칼이 지나간다.
      const multi = stage.cut?.guidePaths;
      const cutPath = multi && r.matchedPath >= 0 ? multi[r.matchedPath] : undefined;
      // 컷 성공 + 방향 유지 = 연출을 **pre-cut 스프라이트 위에서** 재생하고, 스프라이트/사이드바
      //  전환은 연출 완료(onComplete doRefresh)까지 미룬다 (플래시 방지). 방향 전환(뒤집기)이
      //  이어지면 flip 연출이 전환을 담당하므로 즉시 refresh.
      //  포 뜨기 칼 팔로우 스테이지는 playActionAnim 대신 **칼이 경로 끝까지 마저 진행**한다.
      if (r.passed && !willFlip) {
        if (knife) this.finishKnife();
        else this.playActionAnim(stage, cutPath);
      } else {
        if (knife && r.passed) this.stopKnifeFx();   // 뒤집기가 전환을 담당 — 칼만 정리
        this.filletOpenPending = null;
        this.refresh();
      }
      if (r.passed && r.stageDone) this.onStageComplete(stage.id, r.quality);
      return;
    }
    this.tracing = false;
    this.lastFillPt = null;
  }

  // ═══════════════════════════════════════════════════
  // 렌더
  // ═══════════════════════════════════════════════════
  /**
   * 리렌더 — 방향이 바뀌어 있으면(자동 스냅/수동 전환) 뒤집기 연출을 먼저 재생하고
   * 완료 시점에 실제 리렌더(doRefresh). 연출 중 입력은 flipping 가드로 차단.
   */
  private refresh(): void {
    if (!this.done && !this.flipping && this.process.orientation !== this.renderedOrientation) {
      this.playFlipAnim();
      return;
    }
    this.doRefresh();
  }

  private doRefresh(): void {
    this.cephAnimOverride = undefined;   // 연출 중간 프레임 해제 — 정식 상태로 복귀
    this.cephAnimStageId = undefined;    // 연출 중 표시 스테이지 고정 해제 (096차)
    this.headSplitAnim = null;
    this.headSplitDoneSnap = null;
    this.peelDragT = 0;                  // 껍질 뜯기 진행 프레임 리셋 (새 스테이지/재시도)
    this.renderedRotation = this.process.rotation;   // 회전 표시 동기화 (두족류 자동 스냅 반영)
    this.refreshTitle();   // '손질하기 — 원물 손질 (감성돔, 900g, 38cm)'
    this.uiC.removeAll(true);
    this.syncPeelSaw();    // 박피 톱질 루프 on/off
    this.drawFish();
    if (!this.knifeLocked()) this.drawGuide();
    this.drawSidebar();
    if (this.knifeLocked()) this.drawKnifeLock();
    // 가이드 경로 루프 연출 재시작 (가이드 꺼짐/편집 모드면 외곽 화살표 큐는 정지 — 유도선은 유지)
    if (this.guideOff || this.editMode) this.stopGuideAnim();
    else if (!this.actionAnim) this.startGuideAnim();
    if (import.meta.env.DEV && this.editMode) this.drawGuideEditor();   // 편집 핸들 오버레이
    this.applyFix();
  }

  /** 뒤집기 연출 — 생선을 가로로 접었다 펴며 새 방향으로 리렌더 */
  private playFlipAnim(): void {
    this.flipping = true;
    this.stopGuideAnim();     // 옛 방향 좌표의 루프/액션 연출 정리
    this.stopActionAnim();
    this.stopKnifeFx();   // 뒤집기 중 칼 팔로우 세션은 무효 (라이브 엔벌로프 해제)
    this.guideG.clear();
    this.traceG.clear();
    this.tracing = false;
    this.peelStart = null;
    const dur = Math.max(80, TUNING.butchery.flipAnimMs);
    const cx = this.fishX + this.fishW / 2;   // 패널 로컬 뒤집기 축
    const st = { s: 1 };
    const apply = (): void => {
      if (!this.scene) return;
      this.fishG.scaleX = st.s;
      this.fishG.x = cx * (1 - st.s);
    };
    const t1 = this.scene.tweens.add({
      targets: st, s: 0, duration: dur / 2, ease: 'Sine.easeIn',
      onUpdate: apply,
      onComplete: () => {
        if (!this.scene) return;
        // 접힌 시점에 새 방향(+회전)으로 몸통 교체
        this.renderedOrientation = asFishOri(this.process.orientation);
        this.renderedRotation = this.process.rotation;
        this.drawFish();
        const t2 = this.scene.tweens.add({
          targets: st, s: 1, duration: dur / 2, ease: 'Sine.easeOut',
          onUpdate: apply,
          onComplete: () => {
            if (!this.scene) return;
            this.fishG.scaleX = 1;
            this.fishG.x = 0;
            this.flipping = false;
            this.doRefresh();
            this.runPendingAfterAction();   // 뒤집기 후로 미뤄둔 완료 처리 실행
          },
        });
        this.flipTweens.push(t2);
      },
    });
    this.flipTweens.push(t1);
  }

  /** 회칼 미보유 잠금 오버레이 — 회뜨기 단계 진입 시 안내 + [통마리로 마무리] */
  private drawKnifeLock(): void {
    const X = this.boardX, Y = this.boardY, W = this.boardW, H = this.boardH;   // 고정 도마 rect
    const g = this.scene.add.graphics();
    g.fillStyle(0x121418, 0.9);
    g.fillRoundedRect(X + 20, Y - 6, W - 40, H + 12, 8);
    g.lineStyle(2, 0xffb454, 0.95);
    g.strokeRoundedRect(X + 20, Y - 6, W - 40, H + 12, 8);
    this.uiC.add(g);

    const title = this.scene.add.text(X + W / 2, Y + 44, '회칼이 필요합니다', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '20px', color: '#ffb454', fontStyle: 'bold',
    }).setOrigin(0.5);
    const desc = this.scene.add.text(X + W / 2, Y + 96, [
      '시메·방혈·손질(비늘/머리/내장)까지 마쳤습니다.',
      '회뜨기(장 뜨기·박피)는 인벤토리 기타 아이템에 회칼이 있어야 합니다.',
      '(식자재마트에서 막칼/회칼/야나기바 구매)',
    ].join('\n'), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#e0d0b8', align: 'center', lineSpacing: 8,
    }).setOrigin(0.5, 0);
    this.uiC.add([title, desc]);

    const bw = 220, bx = X + W / 2, by = Y + H - 34;
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x3a2e14, 0.98); bg.fillRoundedRect(bx - bw / 2, by - 18, bw, 36, 6);
    bg.lineStyle(2, 0xffb454, 1); bg.strokeRoundedRect(bx - bw / 2, by - 18, bw, 36, 6);
    const t = this.scene.add.text(bx, by, '통마리로 마무리 (손질까지)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#ffd9a0', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(bx, by, bw, 36, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this.finishWhole());
    this.uiC.add([bg, t, hit]);
  }

  /** 회칼 미보유 종료 — 통마리(손질 완료 생선)로 지급 + 소량 XP */
  private finishWhole(): void {
    if (this.done) return;
    this.done = true;
    const speciesId = this.process.profile.speciesId;
    const fishDef = FISH_DATABASE.find((f) => f.id === speciesId);
    const nameKo = fishDef?.nameKo ?? this.source.name;
    const weightKg = (this.source.weightG
      ?? (fishDef ? (fishDef.avgWeightRangeG[0] + fishDef.avgWeightRangeG[1]) / 2 : 800)) / 1000;
    const price = Math.max(1200, Math.round((fishDef?.sashimiValuePerKg ?? 15000) * weightKg * 0.4));

    const seq = InventoryStore.nextCatchSeq();
    InventoryStore.addItem({
      id: `inv_dressed_${speciesId}_${seq}`, originRegion: this.source.originRegion,
      name: `${nameKo} 손질 (통마리)`,
      icon: '', iconTexture: this.source.iconTexture,
      category: 'food', subCategory: '손질 통마리',
      basePrice: price, condition: this.source.condition ?? 'fresh',
      equippable: false, speciesId, lengthCm: this.source.lengthCm, weightG: this.source.weightG,
    }, 1);
    InventoryStore.removeItem(this.source.id, false);
    GameState.addFilletingXp(8);

    // 완료 오버레이 — 고정 도마 rect 기준
    this.uiC.removeAll(true);
    const BX = this.boardX, BY = this.boardY, BW = this.boardW, BH = this.boardH;
    const c = this.scene.add.container(0, 0);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x121418, 0.96);
    bg.fillRoundedRect(BX + 40, BY - 10, BW - 80, BH + 20, 8);
    bg.lineStyle(2, 0xffb454, 0.95);
    bg.strokeRoundedRect(BX + 40, BY - 10, BW - 80, BH + 20, 8);
    const title = this.scene.add.text(BX + BW / 2, BY + 50, '손질 완료 (통마리)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '20px', color: '#ffd9a0', fontStyle: 'bold',
    }).setOrigin(0.5);
    const desc = this.scene.add.text(BX + BW / 2, BY + 100,
      `${nameKo} 손질 (통마리) — ${price.toLocaleString()}원\n회칼이 없어 회뜨기는 하지 못했습니다. 통마리 판매/조림용으로 인벤토리에 지급되었습니다.`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#e0d0b8', align: 'center', lineSpacing: 8,
      }).setOrigin(0.5, 0);
    const btnBg = this.scene.add.graphics();
    btnBg.fillStyle(0x3a2e14, 0.95);
    btnBg.fillRoundedRect(BX + BW / 2 - 80, BY + BH - 44, 160, 38, 6);
    btnBg.lineStyle(2, 0xffb454, 0.95);
    btnBg.strokeRoundedRect(BX + BW / 2 - 80, BY + BH - 44, 160, 38, 6);
    const btnTxt = this.scene.add.text(BX + BW / 2, BY + BH - 25, '확인', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#ffd9a0', fontStyle: 'bold',
    }).setOrigin(0.5);
    const btnHit = this.scene.add.rectangle(BX + BW / 2, BY + BH - 25, 160, 38, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    btnHit.on('pointerdown', () => this.cbs.onComplete());
    c.add([bg, title, desc, btnBg, btnTxt, btnHit]);
    this.add(c);
    this.applyFix();
  }

  /**
   * 박피 톱질 루프 — `peel_pull` 단계에서 **드래그하는 동안** 칼이 제자리 위아래로 움직인다.
   * (사용자 지시 2026-07-31 — "칼을 제자리에서 위아래로만 톱질하듯이")
   * 도마 그래픽만 다시 그려 비용을 낮춘다 (doRefresh 아님).
   */
  private syncPeelSaw(): void {
    const active = this.process.stage?.id === 'peel_pull' && !this.done && !this.process.finished;
    if (active && !this.peelSawEvent) {
      this.peelSawEvent = this.scene.time.addEvent({
        delay: 40, loop: true,
        callback: () => {
          // 드래그 중일 때만 톱질 (멈추면 그 자리에 정지)
          if (!this.tracing) return;
          this.peelSawPhase = (this.peelSawPhase + 0.09) % 1;
          this.drawFish();
        },
      });
    } else if (!active && this.peelSawEvent) {
      this.peelSawEvent.remove();
      this.peelSawEvent = undefined;
      this.peelSawPhase = 0;
    }
  }

  /** 도마 위 픽셀 생선 — 가이드 시트와 동일한 도트 스프라이트 (FSM 상태 기반) */
  /**
   * 두족류 렌더 상태 — 어류와 마찬가지로 **완료 스테이지 집합에서 파생**한다.
   * 별도 플래그를 들고 있으면 dev 점프·재개에서 화면과 진행이 어긋난다 (55차 교훈).
   */
  private cephState(): CephFishState {
    const d = this.doneStages;
    const dispStageId = this.cephAnimStageId ?? this.process.stage?.id;
    return {
      orientation: this.renderedOrientation,
      stageId: dispStageId,
      shime: (d.has('ceph_shime_mantle') ? 1 : 0) + (d.has('ceph_shime_arms') ? 1 : 0),
      opened: d.has('ceph_mantle_open'),
      // 펼치기 스테이지 제거(2026-08-11) — 개복 완료 = 곧 펼쳐진 상태 (파라메트릭 폴백용 파생)
      spread: d.has('ceph_mantle_open'),
      visceraOut: d.has('ceph_viscera_pull_2') || d.has('octo_viscera_pull'),
      penOut: d.has('ceph_pen_out'),
      // 껍질 박리 진행(파라메트릭 폴백 전용) — 2회 뜯기(091차): 가로 완료 = 0.6, 아래로 완료 = 1
      peelProgress: d.has('ceph_skin_finish') ? 1 : d.has('ceph_skin_peel') ? 0.6 : 0,
      skinOff: d.has('ceph_skin_finish'),
      gillClean: d.has('ceph_gill_wash'),
      finsOff: d.has('ceph_fin_off_2'),
      headSplit: d.has('ceph_head_split'),
      beakOut: d.has('ceph_beak_out') || d.has('octo_beak_out'),
      fillProgress: this.process.currentFill,
      finPathsDone: this.process.donePathIndices.size,
      // 완료 시엔 stage가 없다 — 이 플래그가 없으면 파라메트릭 폴백이 뜬다(어류 `finished`와 동일 규칙)
      finished: this.process.finished,
      // 액션 연출 중간 프레임 (내장 뽑기 lift1→lift2) — 렌더 전용
      overrideKey: this.cephAnimOverride,
      // 껍질 뜯기 드래그 진행 — 진행 프레임(온전→4.1 / 4.1→합성B) 전환 (092차)
      peelDragT: this.peelDragT,
      // 머리부 3분할 — 완료선(연출 중엔 스냅샷)·밀림 연출 진행 (096차)
      headSplitDone: dispStageId === 'ceph_head_split'
        ? (this.headSplitDoneSnap ?? [...this.process.donePathIndices]) : undefined,
      headSplitAnim: this.headSplitAnim ?? undefined,
      // 문어 트리 — 오징어 실사 폴백 차단 (097차)
      octopus: this.process.profile.speciesId.includes('octopus'),
    };
  }

  // ═══════════════════════════════════════════════════
  // 317 4덩어리 해체 — 기하 · 도마 모습 · 덩어리 id · 무게
  // ═══════════════════════════════════════════════════
  /**
   * 해체 기하 — 어종 온마리 그림에서 머리 · 지느러미를 지운 몸통 열을 재고(도마가 그리는 식과 같다) 측면 유도선과
   * 덩어리마다 사쿠 수를 정한다. 머리 · 지느러미 선은 이 개체의 실제 칼선(F9 확정 포함)이다. 생성자에서 공정보다 먼저 부른다.
   */
  private buildLoinOptions(speciesId: string, profile: ButcheryProfile, source: InvItem): LoinStageOptions {
    this.loinSeq = InventoryStore.nextCatchSeq();
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const sprites = butcherSpritesFor(speciesId, butcherIndivOf(speciesId, source));
    this.loinCols = this.loinBodyColumns(speciesId, profile, sprites, this.guideFrame, this.filletFrames, this.speciesFrame);
    let side = loinSideGeometry(sprites, this.loinCols, W0, H0, this.loinReferenceShape());
    const own = this.loinBlockOfItem(source);
    this.loinSakuN = LOIN_BLOCKS.map((b) => loinSakuPieces(own >= 0 ? (source.weightG ?? 800) : this.loinBlockGrams(profile, source, b.part)));
    // 332 — 중골 긁기 선은 2면에서 보이는 척추 위다: 이 어종에 [확정]한 2면 옆줄 선까지 입힌 뒤 그 선의 곧은 맞춤선으로 다시 놓는다
    //  (그림의 척추 `loinAxis.spine`과 같은 식 — 선과 뼈가 한 자리. 중골 긁기 선을 따로 [확정]하면 그것이 먼저다)
    const pre = applyGuideOverrides(buildButcheryStages(profile, { guideFrame: this.guideFrame, loin: { side, sakuPieces: this.loinSakuN } }),
      speciesId, false, this.guideFrame, import.meta.env.DEV ? devGuideOverrides : undefined, this.filletFrames, this.speciesFrame);
    this.kamaPreGeo = pre.find((st) => st.kamaGeometry)?.kamaGeometry;
    const bMid = pre.find((st) => st.id === 'loin_b_mid')?.cut?.guidePath;
    if (bMid && bMid.length >= 2) side = { ...side, nakaochi: loinNakaochiLine(bMid, sprites, this.loinCols, W0, H0) };
    return { side, sakuPieces: this.loinSakuN };
  }

  /** 317 — 해체 몸통 열: 머리 · 지느러미 [확정] 선대로 지운 몸통의 열마다 위 · 아래 끝(그림과 같은 표) */
  private loinBodyColumns(
    speciesId: string, profile: ButcheryProfile, sprites: ReturnType<typeof butcherSpritesFor>,
    guideFrame: GuideFrameRemap | undefined, filletFrames: ReturnType<typeof butcherFilletFrames>, speciesFrame: GuideFrameRemap | undefined,
  ): LoinColumns {
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const pre = applyGuideOverrides(buildButcheryStages(profile, { guideFrame }), speciesId, false,
      guideFrame, import.meta.env.DEV ? devGuideOverrides : undefined, filletFrames, speciesFrame);
    const f = computeFishFrame(sprites.whole, { x: 0, y: 0, w: W0, h: H0 });
    const toFrame = (p: CutPoint): CutPoint => ({ x: (p.x * W0 - f.ox) / f.dw, y: (p.y * H0 - f.oy) / f.dh });
    const head = pre.find((st) => st.id === 'head_base')?.cut?.guidePath.map(toFrame);
    const fc = pre.find((st) => st.id === 'finectomy')?.cut;
    const fins = fc ? (fc.guidePaths?.length ? fc.guidePaths : [fc.guidePath]).map((l) => l.map(toFrame)) : undefined;
    return loinColumnsFor(sprites, {
      orientation: 'BASE', headOff: true, headCutPath: head, finsOff: true, finCutPaths: fins,
      gutted: true, scaledSides: 2, hasScales: false, finished: false, currentPullsLeft: 0, anusRatio: profile.anusRatio,
    });
  }

  /**
   * 328 — **해체 측면 선의 모양 = 기준 어종(잿방어)에서 확정한 선**(사용자 지시 — 「내가 잿방어 1m 급을 손질했어서 … 4덩어리로 분리하는 작업도
   *  가이드 확정했을텐데, 등 푸른 대형종들 4덩어리 분리 작업 동일하게 반영될테니 … 전부 확정한 걸로 똑같이 적용」).
   * 기준 어종의 확정 선(옆줄 · 등 · 배 × 두 면)을 그 어종의 몸통 열에서 「열 비율 · 살 높이 비율」로 바꾼다 —
   * 332 — 옆줄 선은 놓은 뒤 곧게 편다 · 중골 긁기 선은 기준 어종 것을 옮기지 않고 2면 옆줄 선에서 낸다(`loinNakaochiLine`).
   *
   * 확정 표가 바뀌면 다음에 여는 손질 창부터 따라온다(구운 표가 따로 없다). 확정한 선이 없으면 undefined(전처럼 열에서 굽는다).
   * 이 어종 자체에 확정한 선이 있으면 그것이 먼저다(`applyGuideOverrides`).
   */
  private loinReferenceShape(): LoinGuideShape | undefined {
    const ref = LOIN_GUIDE_REFERENCE;
    const line = (id: string): CutPoint[] | undefined => {
      const o = (import.meta.env.DEV ? devGuideOverrides[ref]?.[id] : undefined) ?? BUTCHERY_GUIDE_OVERRIDES[ref]?.[id];
      const l = o?.guidePath ?? o?.guidePaths?.[0] ?? o?.sweepPath;
      return l && l.length >= 2 ? l : undefined;
    };
    const sideOf = (s: LoinSide): Partial<Record<LoinPart | 'mid', CutPoint[]>> => ({
      mid: line(`loin_${s}_mid`), back: line(`loin_${s}_back`), belly: line(`loin_${s}_belly`),
    });
    const lines = { a: sideOf('a'), b: sideOf('b') };
    if (![lines.a.mid, lines.a.back, lines.a.belly, lines.b.mid, lines.b.back, lines.b.belly].some(Boolean)) return undefined;
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const sprites = butcherSpritesFor(ref);
    const cols = this.loinBodyColumns(ref, butcheryProfileFor(ref), sprites,
      butcherGuideFrame(ref, undefined, W0, H0), butcherFilletFrames(ref, W0, H0), undefined);
    return loinShapeFromLines(sprites, cols, W0, H0, lines);
  }

  /** 껍질 붙은 덩어리 아이템이면 그 덩어리 번호(0~3) — 아니면 -1 */
  private loinBlockOfItem(item: InvItem): number {
    const m = item.id.startsWith('inv_loinskin_') ? /_(a|b)_(back|belly)$/.exec(item.id) : null;
    return m ? loinBlockIndex(m[1] as LoinSide, m[2] as LoinPart) : -1;
  }
  private loinBlockOfSource(): number { return this.loinBlockOfItem(this.source); }

  /** 덩어리 하나 무게(g) — 살(수율) + 껍질 · 혈합육 몫을 부위 비율로 */
  private loinBlockGrams(profile: ButcheryProfile, source: InvItem, part: LoinPart): number {
    return Math.max(1, Math.round((source.weightG ?? 800) * (profile.baseYieldRate + 0.04) * LOIN_MASS_SHARE[part]));
  }
  /** 이 세션에서 떼어 낸 덩어리 아이템 id(다듬기에서 사쿠로 바꿔 낸다) */
  private loinBlockItemId(side: LoinSide, part: LoinPart): string {
    return `inv_loinskin_${this.process.profile.speciesId}_${this.loinSeq}_${side}_${part}`;
  }
  private loinIcon(kind: Parameters<typeof loinIconKey>[0]): string {
    const key = loinIconKey(kind, this.process.profile.speciesId);
    ensureLoinTexture(this.scene, key);
    return key;
  }
  /** 원물 시세 1g 값 */
  private marketPerG(): number {
    return Math.max(1000, InventoryStore.getMarketValue(this.source)) / Math.max(1, this.source.weightG ?? 800);
  }
  /** 지금까지의 칼질로 본 등급(사쿠를 다듬기 단계마다 지급하므로 그때 등급을 매긴다) */
  private loinGradeNow(): string {
    // 덩어리를 다시 올린 세션 — 등급은 해체할 때 그 덩어리에 적힌 것(시메 · 방혈은 그때 했다 — 이 세션 기록에는 없다)
    if (this.resumed && this.isLoin) {
      const m = /\((특|상|중|하)\)/.exec(this.source.name);
      if (m) return m[1];
      if (this.kamaResume) return '중';   // 333 — 등급이 적히지 않은 옛 가마살 덩이
    }
    const r = this.process.result();
    const fishDef = FISH_DATABASE.find((fd) => fd.id === this.process.profile.speciesId);
    return computeFilletYield({
      profile: this.process.profile,
      weightGram: this.source.weightG ?? 800,
      lengthCm: this.source.lengthCm ?? (fishDef ? fishDef.avgSizeRangeCm[0] : 80),
      knife: this.knife,
      skillLevel: GameState.skills.filleting.level + Math.round((GameState.skillMult('fillet_yield') - 1) * 100 / 3),
      cutAccuracyAvg: r.avgCutQuality,
      freshnessFactor: this.freshnessFactor(this.source),
      ikejimeDone: r.ikejimeDone, bledDone: r.bledDone,
    }).grade;
  }

  /** 측면 해체 모습을 그릴 때인가 — 해체 단계(옆줄 칼집 ~ 중골)에 들어왔고 측면(BASE · FLIP)을 보고 있다 */
  private loinSideActive(): boolean {
    if (!this.loinCols) return false;
    const o = this.renderedOrientation;
    if (o !== 'BASE' && o !== 'FLIP') return false;
    const sid = this.process.stage?.id ?? '';
    return sid.startsWith('loin_') || [...this.doneStages].some((id) => id.startsWith('loin_'));
  }
  private loinSideState(): LoinSideState {
    const d = this.doneStages;
    const prog = (sd: LoinSide): LoinSideState['a'] => ({ mid: d.has(`loin_${sd}_mid`), back: d.has(`loin_${sd}_back`), belly: d.has(`loin_${sd}_belly`) });
    const st = this.process.stage;
    const nak = d.has('loin_nakaochi') ? 1
      : st?.id === 'loin_nakaochi' ? Math.min(1, this.process.currentFill / (st.fillTarget ?? 0.85)) : 0;
    const vis: LoinSide = this.renderedOrientation === 'FLIP' ? 'b' : 'a';
    const midCut = d.has(`loin_${vis}_mid`) ? this.process.stageList.find((x) => x.id === `loin_${vis}_mid`)?.cut?.guidePath : undefined;
    return { speciesId: this.process.profile.speciesId, cols: this.loinCols!, a: prog('a'), b: prog('b'), nakaochi: nak, midCut };
  }
  /** 다듬기 뷰(덩어리 넷)를 그릴 때인가 */
  private loinBlocksActive(): boolean {
    return this.section?.id === 'sec_loin_trim' || loinTrimBlockOf(this.process.stage?.id) >= 0
      || (this.process.finished && this.doneStages.has('loin_nakaochi'));
  }
  private loinBlocksState(): LoinBlocksState {
    const d = this.doneStages;
    const st = this.process.stage;
    const cur = loinTrimBlockOf(st?.id);
    return {
      speciesId: this.process.profile.speciesId,
      blocks: LOIN_BLOCKS.map((b) => {
        const k = b.index + 1;
        const sakuId = `trim_${k}_saku`;
        const cuts = loinSakuCuts(this.loinSakuN[b.index]);
        const sakuCuts = d.has(sakuId) ? cuts
          : st?.id === sakuId && cuts.length > 1 ? cuts.filter((_, i) => this.process.donePathIndices.has(i)) : [];
        return {
          present: !this.taskDone(`t_trim_${k}`),
          chiaiOff: d.has(`trim_${k}_chiai`), skinOff: d.has(`trim_${k}_skin`), sakuCuts, active: cur === b.index,
        };
      }),
    };
  }

  // ═══════════════════════════════════════════════════
  // 333 가마살 — 덩이 id · 뷰 배율 · 떼어 낸 머리 뷰 · 덩이 뷰
  // ═══════════════════════════════════════════════════
  /** 껍질 붙은 가마살 덩이 아이템인가 — 도마에 다시 올리면 「가마살 도려내기」부터(가마살을 내는 어종만) */
  static isKamaBlock(item: Pick<InvItem, 'id' | 'speciesId'>): boolean {
    return item.id.startsWith('inv_kama_') && !!item.speciesId && yieldsKama(item.speciesId);
  }
  /** 이 세션에서 떼어 낸 가마살 덩이 아이템 id(양쪽 둘이 한 칸에 쌓인다) */
  private kamaBlockItemId(): string {
    return `inv_kama_${this.process.profile.speciesId}_${this.loinSeq}`;
  }
  /**
   * 덩이 뷰 배율 후보(큰 것부터) — 그림 칸이 정수 px로 떨어지는 값들. core가 두 덩이가 도마에 드는 가장 큰 값을 고른다.
   * 덩이에 붙은 가슴지느러미(다랑어류는 길다)가 도마 밖으로 나가는 값은 미리 뺀다 — 지느러미 길이는 그림에서 잰다(core는 모른다).
   */
  private kamaViewScales(speciesId: string, indiv: { lengthCm?: number; sex?: 'M' | 'F' }): number[] {
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const spr = butcherSpritesFor(speciesId, indiv).whole;
    const f = computeFishFrame(spr, { x: 0, y: 0, w: W0, h: H0 });
    const all: number[] = [];
    for (let k = f.cell * 2; k >= f.cell; k--) all.push(k / f.cell);
    const G = this.kamaPreGeo?.a;
    const base = this.kamaPectoralBase(speciesId, this.kamaPreGeo);
    const mask = base ? pectoralFinMask(spr, base.map((p) => ({ x: (p.x * W0 - f.ox) / f.dw, y: (p.y * H0 - f.oy) / f.dh }))) : null;
    if (!G || !mask) return all;
    let maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let r = 0; r < spr.h; r++) for (let c = 0; c < spr.w; c++) {
      if (!mask[r * spr.w + c]) continue;
      maxX = Math.max(maxX, (f.ox + (c + 1) * f.cell) / W0);
      minY = Math.min(minY, (f.oy + r * f.cell) / H0);
      maxY = Math.max(maxY, (f.oy + (r + 1) * f.cell) / H0);
    }
    // 덩이 상자 밖으로 뻗은 만큼(도마 정규화) — 1면 덩이는 오른쪽 자리에서 지느러미가 오른쪽으로 뻗는다(2면은 좌우 대칭)
    const reach = Math.max(0, maxX - (G.center.x + G.half.x));
    const up = Math.max(0, (G.center.y - G.half.y) - minY), down = Math.max(0, maxY - (G.center.y + G.half.y));
    const slot = KAMA_BLOCK_SLOTS[0];
    const fit = all.filter((s) => slot.x + (G.half.x + reach) * s <= 1 && slot.y + (G.half.y + down) * s <= 1 && slot.y - (G.half.y + up) * s >= 0);
    return fit.length ? fit : [all[all.length - 1]];
  }
  /** 가마살 기하(확정 좌표를 끼운 뒤의 방혈 호 · 머리따기 사선에서 구운 것) — 가마살 단계가 없으면 undefined */
  private kamaGeo(): KamaGeometry | undefined {
    return this.process.stageList.find((st) => st.kamaGeometry)?.kamaGeometry;
  }
  /** 가마살 덩이를 버렸으면 「가마살」 두 작업은 할 것이 없다 */
  private skipKamaTrimTasks(): void {
    for (const sec of this.sections) for (const t of sec.tasks) {
      if (!t.id.startsWith('t_ktrim_')) continue;
      t.stageIds.forEach((sid) => this.doneStages.add(sid));
      this.doneTasks.set(t.id, 100);
    }
  }
  /** 덩이 모양에 닿는 밑손질 상태 — 면마다 머리 절단선(그려진 생선 rect 정규화) · 그은 지느러미 칼선 */
  private kamaPrep(geom: { x: number; y: number; w: number; h: number }, sprites: ReturnType<typeof butcherSpritesFor>): KamaPrep {
    const f = computeFishFrame(sprites.whole, geom);
    const head = (id: string): { x: number; y: number }[] | undefined => {
      const path = this.process.stageList.find((st) => st.id === id)?.cut?.guidePath;
      return path?.length ? path.map((p) => ({ x: (geom.x + p.x * geom.w - f.ox) / f.dw, y: (geom.y + p.y * geom.h - f.oy) / f.dh })) : undefined;
    };
    return {
      headPaths: { a: head('head_base'), b: head('head_flip') },
      finsOff: this.doneStages.has('finectomy'),
      finCutPaths: this.finCutPathsForFrame(geom, sprites),
      finMask: this.kamaFinMask(geom, sprites),
    };
  }
  /**
   * 가슴지느러미 밑동 선(도마 정규화 · 1면) — **그 어종 그림 위에서 [확정]한 선만** 쓴다.
   * 확정하지 않은 어종(새치류)의 기본 선은 어종군 대표 그림에서 옮긴 어림값이라, 그 자리에서 지느러미 칸을 찾으면 머리 · 눈이 걸린다.
   */
  private kamaPectoralBase(speciesId: string, geo: KamaGeometry | undefined): CutPoint[] | undefined {
    const o = (import.meta.env.DEV ? devGuideOverrides[speciesId]?.finectomy : undefined) ?? BUTCHERY_GUIDE_OVERRIDES[speciesId]?.finectomy;
    const confirmed = o && yieldsKama(speciesId) ? pectoralLineOf(o.guidePaths ?? (o.guidePath ? [o.guidePath] : [])) : undefined;
    // 해체 크기가 아니면(가마살 단계가 없다) 확정한 선 그대로 — 머리와 함께 나간 가슴지느러미 자국을 몸통에서 메우는 데만 쓴다
    return confirmed ? (geo?.a.pectoral ?? confirmed) : undefined;
  }
  /** 가슴지느러미 칸 표 — 가마살 기하의 밑동 선에서(없으면 null). 지느러미는 가마살 덩이에 붙어 나가고 몸통 그림에서는 메운다 */
  private kamaFinMask(geom: { x: number; y: number; w: number; h: number }, sprites: ReturnType<typeof butcherSpritesFor>): Uint8Array | null {
    const base = this.kamaPectoralBase(this.process.profile.speciesId, this.kamaGeo());
    if (!base) return null;
    const f = computeFishFrame(sprites.whole, geom);
    return pectoralFinMask(sprites.whole, base.map((p) => ({ x: (geom.x + p.x * geom.w - f.ox) / f.dw, y: (geom.y + p.y * geom.h - f.oy) / f.dh })));
  }
  /** 떼어 낸 머리 뷰를 그릴 때인가 — 「가마살 떼기」 단계이고 옆면(BASE · FLIP)을 보고 있다 */
  private kamaHeadActive(): boolean {
    const sid = this.process.stage?.id;
    if (sid !== 'kama_a' && sid !== 'kama_b') return false;
    if (this.process.finished || this.renderedRotation !== 0 || !this.doneStages.has('head_flip')) return false;
    const o = this.renderedOrientation;
    return (o === 'BASE' || o === 'FLIP') && !!this.kamaGeo();
  }
  /** 가마살 덩이 뷰를 그릴 때인가 — 「가마살」 작업 중이거나, 덩어리가 도마에 없고 가마살 덩이만 남았다 */
  private kamaBlocksActive(): boolean {
    if (this.section?.id !== 'sec_loin_trim' || this.process.finished || !this.kamaGeo()) return false;
    if (this.activeTaskId) return this.activeTaskId.startsWith('t_ktrim_');
    const tasks = this.section.tasks;
    return tasks.some((t) => t.id.startsWith('t_ktrim_') && !this.taskDone(t.id))
      && !tasks.some((t) => t.id.startsWith('t_trim_') && !this.taskDone(t.id));
  }
  private kamaBlockView(side: KamaSide): { present: boolean; active: boolean; carved: boolean } {
    const k = side === 'a' ? 1 : 2;
    return {
      present: !this.taskDone(`t_ktrim_${k}`),
      active: kamaTrimSideOf(this.process.stage?.id) === side && this.activeTaskId === `t_ktrim_${k}`,
      carved: this.doneStages.has(`ktrim_${k}`),
    };
  }

  /** 315 — 장어 도마 모습을 완료 단계 · 지금 단계 진행에서 파생한다(순서가 강제라 플래그 없이 완료 집합으로 충분) */
  private eelState(): EelBoardState {
    const d = this.doneStages;
    const sp = this.process.profile.speciesId;
    const geo = EEL_GUIDE[sp];
    const stage = this.process.stage;
    const byId = (id: string) => this.process.stageList.find((s) => s.id === id);
    const cutSt = byId('eel_back_cut') ?? byId('eel_belly_cut');
    const pinSt = byId('eel_pin');
    // 점액 빼기 — 훑고 간 표본 자리에 소금 알갱이(끝나면 씻겨 없어진다)
    const saltPts = stage?.id === 'eel_slime' && this.sweepCoverStage === 'eel_slime' && this.sweepCover
      ? this.sweepCover.pts.filter((_, i) => this.sweepCover!.hit[i]) : undefined;
    // 껍질 벗기기 — 진행(드래그 중) · 끝
    const skinT = d.has('eel_skin_peel') ? 1 : stage?.id === 'eel_skin_peel' ? this.peelDragT : 0;
    const peel = byId('eel_skin_peel')?.sweepPath ?? geo?.peel;
    // 뼈끊기 — 그은 줄 · 다 끝나면 자국 층
    const hk = byId('eel_honekiri');
    const marks = stage?.id === 'eel_honekiri' && hk?.cut?.guidePaths
      ? hk.cut.guidePaths.filter((_, i) => this.process.donePathIndices.has(i)) : [];
    const finDone = stage?.id === 'eel_fin_trim' ? this.process.donePathIndices : new Set<number>();
    return {
      speciesId: sp,
      pinPoint: pinSt?.tapPoint ?? geo?.pin,
      pinned: d.has('eel_pin'),
      saltPts,
      cutPath: cutSt && d.has(cutSt.id) ? cutSt.cut?.guidePath : undefined,
      spread: d.has('eel_spread'),
      skinT,
      skinFromCell: peel ? peel[0].x * 140 - 0.5 : undefined,
      skinToCell: peel ? peel[peel.length - 1].x * 140 - 0.5 : undefined,
      gutted: d.has('eel_gut_out'),
      boned: d.has('eel_spine_cut'),
      finTopOff: d.has('eel_fin_trim') || finDone.has(0),
      finBotOff: d.has('eel_fin_trim') || finDone.has(1),
      headOff: d.has('eel_head_off'),
      marks,
      marksAll: d.has('eel_honekiri'),
    };
  }

  private drawFish(): void {
    const g = this.fishG;
    g.clear();
    const X = this.fishX, Y = this.fishY, W = this.fishW, H = this.fishH;

    // 작업대 (도마 배경) — **회전과 무관하게 가로 고정** (생선만 돈다)
    const BX = this.boardX, BY = this.boardY, BW = this.boardW, BH = this.boardH;
    g.fillStyle(0x8a6a44, 1);
    g.fillRoundedRect(BX - 16, BY - 26, BW + 32, BH + 52, 10);
    g.fillStyle(0xa8845a, 1);
    g.fillRoundedRect(BX - 6, BY - 16, BW + 12, BH + 32, 8);

    // 도마 픽셀 생선 — 어종별 스프라이트 세트(방어류=잿방어 형태 / 그 외=감성돔 가이드 형태).
    // orientation은 화면 표시 방향(renderedOrientation) — 뒤집기 연출 중간(접힌 시점)에
    // 새 방향으로 교체된다 (process.orientation은 로직/게이트 기준).
    // 방어류·돔류(가이드 원본군)는 스프라이트 실색 그대로(무틴트), 그 외 어종은 어종 색 약한 틴트.
    const speciesId = this.process.profile.speciesId;

    // ── 두족류는 부위 구성·뷰 전이가 통째로 달라 **전용 렌더러**로 간다 (87차) ──
    if (this.process.cephalopod) {
      const cephRot = this.renderedRotation;
      const st = this.cephState();
      if (cephRot !== 0) {
        // 회전 배치 (092차) — 회전 전 도마 공간에 그린 뒤 캔버스 변환으로 돌린다.
        //  subjectRect·toPanelPx(rotNorm)와 수학적으로 동일한 변환이라 좌표가 정확히 일치한다.
        //  스케일은 **지금 표시할 스프라이트**(연출 오버라이드 포함) 기준 — 프레임마다 세로
        //  길이를 고정 목표(250px)에 맞춰 사진 간 크기 널뜀을 없앤다 (096차).
        const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
        const dispSpr = cephStageSprite(st);
        const s = dispSpr ? this.cephRotScaleFor(dispSpr) : 1;
        g.save();
        g.translateCanvas(this.boardCx, this.boardCy);
        g.rotateCanvas((cephRot * Math.PI) / 180);
        g.scaleCanvas(s, s);
        drawCephalopodFish(g, { x: -W0 / 2, y: -H0 / 2, w: W0, h: H0 }, st);
        g.restore();
      } else {
        drawCephalopodFish(g, { x: X, y: Y, w: W, h: H }, st);
      }
      return;
    }

    // ── 315 장어류 — 전용 렌더러(측면 → 펼친 살 · 층이 단계마다 빠진다) ──
    if (this.isEel) {
      drawEelBoard(g, { x: X, y: Y, w: W, h: H }, this.eelState());
      return;
    }

    // ── 333 가마살 도려내기 — 덩이 둘을 키워 늘어놓은 뷰(껍질 쪽이 위 — 가슴지느러미가 보인다) ──
    if (this.isLoin && this.kamaBlocksActive()) {
      const ksp = butcherSpritesFor(speciesId, butcherIndivOf(speciesId, this.source));
      const kgeom = { x: X, y: Y, w: W, h: H };
      drawKamaBlocks(g, kgeom, ksp, (SASHIMI_GUIDE_GROUP[speciesId] || ksp.nativeColor) ? null : getFishColors(speciesId).body, {
        speciesId, geo: this.kamaGeo()!, prep: this.kamaPrep(kgeom, ksp),
        blocks: { a: this.kamaBlockView('a'), b: this.kamaBlockView('b') },
      });
      return;
    }

    // ── 317 4덩어리 해체 — 다듬기(덩어리 넷을 도마에 늘어놓은 뷰) ──
    if (this.isLoin && this.loinBlocksActive()) {
      drawLoinBlocks(g, { x: X, y: Y, w: W, h: H }, this.loinBlocksState());
      return;
    }

    // 개체 정보(체장·성별) 전달 — 돌돔 40cm↑ 수컷은 줄무늬 없는 전용 스프라이트 (87차)
    const sprites = butcherSpritesFor(speciesId, butcherIndivOf(speciesId, this.source));
    const tint = (SASHIMI_GUIDE_GROUP[speciesId] || sprites.nativeColor) ? null : getFishColors(speciesId).body;
    // 몸통 상태는 **완료 스테이지 집합에서 파생** — 자유 순서에서도 화면과 실제 진행이 어긋나지
    // 않는다 (구 구현은 this.headOff/this.gutted 플래그라 순서에 따라 불일치 가능).
    const headOff = this.doneStages.has('head_flip') || this.doneStages.has('flat_head_scut') || this.headOff;
    const finsOff = this.doneStages.has('finectomy');
    // 넙치류는 내장이 머리와 함께 나간다(84차 — 내장 스테이지 없음) — flat은 headOff가 대변
    const gutted = this.doneStages.has('gut_scoop');
    // 90° 회전 = **생선만** 회전 (도마는 가로 고정) — 스프라이트는 가로 기준 geom으로
    // 그린 뒤 캔버스 변환으로 회전한다. (유도선 toPanelPx의 rotNorm과 수학적으로 동일한
    // 변환이라 좌표가 정확히 일치한다.)
    const rot = this.renderedRotation;
    const W0 = ButcheryPanel.FISH_W0, H0 = ButcheryPanel.FISH_H0;
    const geom = rot === 0 ? { x: X, y: Y, w: W, h: H } : { x: -W0 / 2, y: -H0 / 2, w: W0, h: H0 };
    if (rot !== 0) {
      g.save();
      g.translateCanvas(this.boardCx, this.boardCy);
      g.rotateCanvas((rot * Math.PI) / 180);
      const s = this.rotated ? ButcheryPanel.ROT_SCALE : 1;
      g.scaleCanvas(s, s);
    }
    const fishState: PixelFishState = {
      orientation: this.renderedOrientation,
      headOff,
      // 머리 삭제 영역 = **실제 머리 절단선**을 따라간다 (F9로 선을 옮기면 잘린 모양도 따라옴)
      headCutPath: this.headCutPathForFrame(geom, sprites),
      finsOff,
      // 317 — 지느러미는 그은 칼선을 따라 지운다(선 하나 끝낼 때마다 그 지느러미)
      finCutPaths: this.finCutPathsForFrame(geom, sprites),
      // 322 — 모비늘(전갱이류)은 저민 면만 그 선을 따라 띠가 벗겨진다
      scuteCutPath: this.scuteCutPathForFrame(geom, sprites),
      scaledSides: this.scaledSides,
      gutted,
      hasScales: this.process.profile.hasScales,
      finished: this.process.finished,
      currentPullsLeft: this.process.currentPullsLeft,
      anusRatio: this.process.profile.anusRatio,
      stageId: this.process.stage?.id,
      // 장뜨기 길내기 진행 (완료 스트로크 수) — 단계 스프라이트/폴백 절개선 선택
      strokesDone: this.process.stage?.cut?.strokesRequired
        ? this.process.stage.cut.strokesRequired - this.process.currentStrokesLeft
        : 0,
      // 2면은 여러 스테이지로 나뉘어 있어 완료 스테이지 수로 벌어짐을 누적한다.
      //  ⚠ 연결부 끊기(ribcut)까지 포함해야 **완료 직후 전환에서 덜 벌어진 그림으로 되돌아가지 않는다**
      //    (사용자 리포트 2026-07-31 — 순간적으로 살짝 열린 이미지가 보이던 문제).
      spineOpen: (this.doneStages.has('fillet_1_score') ? 1 : 0)
        + (this.doneStages.has('fillet_1_score2') ? 1 : 0)
        + (this.doneStages.has('fillet_1_ribcut') ? 1 : 0),
      bellyOpen: (this.doneStages.has('fillet_1_sever') ? 2 : 0)
        + (this.doneStages.has('fillet_1_bellyribcut') ? 1 : 0),
      // 박피 — 당기기 진행(껍질이 늘어나는 정도) + 꼬리 손잡이 완료 여부
      peelProgress: this.process.stage?.id === 'peel_pull'
        ? Math.min(1, this.process.currentFill / (this.process.stage.fillTarget ?? 0.9)) : 0,
      peelGripDone: this.doneStages.has('peel_grip'),
      peelGripLine: this.process.stageList.find((st) => st.id === 'peel_grip')?.cut?.guidePath,
      peelSawPhase: this.peelSawPhase,
      // 칼질 성공 연출 중에만 — 스테이지가 넘어가도 마지막 벌어짐을 유지
      openOverride: this.filletOpen ?? undefined,
      // 넙치류 — 현재 표시 면의 다섯장뜨기 진행 상태
      flatSide: this.process.profile.bodyShape === 'flat'
        ? this.buildFlatSideState() : undefined,
      // 엔가와 분리 슬랩 — 현재 필렛의 반쪽 종류 (upper=내장 없음 / under=내장쪽)
      flatFilletKind: this.flatFilletKind(),
    };
    // 317 — 해체 측면(옆줄 칼집부터 중골까지): 뗀 덩어리 자리는 뼈대 · 반대편 살
    // 333 — 가마살 어종: 머리를 떼면 가슴지느러미도 가마살과 함께 나간다 — 몸통은 지느러미 자리를 메운 그림으로
    //  (작은 개체도 머리따기 사선이 가슴지느러미 뒤를 지난다 — 가마살 단계가 없어도 지느러미는 머리와 함께 나간다)
    const body = headOff && yieldsKama(speciesId)
      ? { ...sprites, whole: withoutPectoralFin(sprites.whole, this.kamaFinMask(geom, sprites)) } : sprites;
    if (this.isLoin && rot === 0 && this.loinSideActive()) drawLoinSide(g, geom, body, fishState, this.loinSideState());
    // 333 — 가마살 떼기: 떼어 낸 머리(가마살 덩이가 붙어 있다)를 제자리에 또렷이 · 몸통은 흐리게
    else if (this.isLoin && this.kamaHeadActive()) {
      drawKamaHead(g, geom, sprites, tint, fishState, {
        speciesId, geo: this.kamaGeo()!, prep: this.kamaPrep(geom, sprites),
        off: { a: this.doneStages.has('kama_a'), b: this.doneStages.has('kama_b') },
        veil: { x: BX - 6, y: BY - 16, w: BW + 12, h: BH + 32 },
      }, body);
    } else drawPixelButcherFish(g, geom, tint, fishState, body);
    if (rot !== 0) g.restore();
  }

  /**
   * 넙치류 엔가와 분리 — 현재 작업 중인 반쪽 필렛 종류 (2026-08-07 사용자 지시).
   * 통짜 세션 = 지급 순서 매핑(배·위(1)·등·아래(4) = 내장쪽 under / 2·3 = upper).
   * 재장착(1장) 세션 = 원물 아이콘 텍스처가 반쪽을 안다 (85차 upper/under 아이콘).
   * 구세이브 합체 아이콘(_1/_2) = 반쪽 불명 → undefined (순수 필렛 슬랩 폴백).
   */
  private flatFilletKind(): 'upper' | 'under' | undefined {
    if (this.process.profile.bodyShape !== 'flat') return undefined;
    const sid = this.process.stage?.id;
    if (!sid?.startsWith('engawa_')) return undefined;
    if (this.resumed && this.source.id.startsWith('inv_filletengw_')) {
      const t = this.source.iconTexture ?? '';
      if (t.endsWith('_under')) return 'under';
      if (t.endsWith('_upper')) return 'upper';
      return undefined;
    }
    const n = Number(sid.slice('engawa_'.length));
    return n === 1 || n === 4 ? 'under' : 'upper';
  }

  /**
   * 넙치류 — 표시 면(BASE = 등 / FLIP = 배)의 다섯장뜨기 진행 상태를 doneStages에서 파생.
   * 반대쪽 면의 포는 위에서 보이지 않으므로 면별 독립 (물리적으로 정확).
   * 벌어짐 깊이 = 완료 스테이지 기준(확정) + 칼 팔로우 라이브 엔벌로프(진행 구간만).
   */
  private buildFlatSideState(): import('./PixelButcherFish.js').FlatSideState {
    const belly = this.renderedOrientation === 'FLIP';
    const side: 'belly' | 'back' = belly ? 'belly' : 'back';
    const p = `flat_${side}`;
    const has = (id: string): boolean => this.doneStages.has(id);
    // 칼 팔로우 라이브 엔벌로프 — 현재 면의 스테이지가 진행 중일 때만
    const kf = this.knifeFx;
    let live: import('./PixelButcherFish.js').FlatSideState['live'];
    if (kf && kf.stageId.startsWith(p) && kf.travel > 1) {
      live = {
        half: kf.half, fromDepth: kf.fromDepth, toDepth: kf.toDepth,
        xFrom: kf.path[0].x, xKnife: this.knifeLocalX(),
      };
    }
    return {
      center: has(`${p}_center`),
      upDepth: this.flatHalfDepth(side, 'up'),
      dnDepth: this.flatHalfDepth(side, 'dn'),
      upTaken: has(`${p}_up_sep2`),
      dnTaken: has(`${p}_dn_sep2`),
      live,
      scaled: has(belly ? 'scale_flip' : 'scale_base') || !this.process.profile.hasScales,
    };
  }

  /**
   * 317 — **이미 그은 지느러미 칼선**을 BASE 그림 rect 정규화로(사용자 「내가 그린 곡선 모양을 따라 이미지를 잘라주면」).
   * 지느러미 단계를 끝냈으면 선 전부, 그 단계 중이면 그은 선만, 아니면 빈 배열. 칼선은 BASE(머리 왼쪽)에서 긋는다 —
   * FLIP 화면은 렌더가 좌우로 뒤집는다. F9로 선을 옮기거나 [확정]하면 잘린 모양도 그 선을 따라온다.
   */
  private finCutPathsForFrame(geom: { x: number; y: number; w: number; h: number },
    sprites: ReturnType<typeof butcherSpritesFor>): { x: number; y: number }[][] | undefined {
    if (this.process.cephalopod || this.isEel || this.process.profile.bodyShape === 'flat') return undefined;
    const st = this.process.stageList.find((s) => s.id === 'finectomy');
    const cut = st?.cut;
    if (!cut) return undefined;
    const lines = cut.guidePaths?.length ? cut.guidePaths : [cut.guidePath];
    const all = this.doneStages.has('finectomy');
    const live = this.process.stage?.id === 'finectomy' ? this.process.donePathIndices : null;
    const f = computeFishFrame(sprites.whole, geom);
    return lines
      .filter((_, i) => all || !!live?.has(i))
      .map((path) => path.map((p) => ({
        x: (geom.x + p.x * geom.w - f.ox) / f.dw,
        y: (geom.y + p.y * geom.h - f.oy) / f.dh,
      })));
  }

  /**
   * 322 — **지금 보이는 면에서 저며 낸 모비늘 선**을 그려진 생선 rect 정규화로(전갱이류 — `hasScutes`).
   * 앞면(BASE · 뒤집기 전 자세의 옆면)은 `scute_base`, 뒷면(FLIP)은 `scute_flip` — 그 단계를 끝낸 면만 돌려준다.
   * 머리 절단선과 같은 환산이다(유도선 = 도마 rect · 그림 = 생선 rect). F9로 선을 옮기면 벗겨진 띠도 따라온다.
   */
  private scuteCutPathForFrame(geom: { x: number; y: number; w: number; h: number },
    sprites: ReturnType<typeof butcherSpritesFor>): { x: number; y: number }[] | undefined {
    if (!this.process.profile.hasScutes) return undefined;
    const id = this.renderedOrientation === 'FLIP' ? 'scute_flip' : 'scute_base';
    if (!this.doneStages.has(id)) return undefined;
    const path = this.process.stageList.find((s) => s.id === id)?.cut?.guidePath;
    if (!path || path.length < 2) return undefined;
    const f = computeFishFrame(sprites.whole, geom);
    return path.map((p) => ({
      x: (geom.x + p.x * geom.w - f.ox) / f.dw,
      y: (geom.y + p.y * geom.h - f.oy) / f.dh,
    }));
  }

  /**
   * 현재 표시 방향의 머리 절단선을 **그려진 생선 rect 정규화 좌표**로 변환.
   * 유도선은 도마 rect(toPanelPx) 기준이고 삭제 판정은 생선 rect 기준이라 한 번 환산한다.
   */
  private headCutPathForFrame(geom: { x: number; y: number; w: number; h: number },
    sprites: ReturnType<typeof butcherSpritesFor>): { x: number; y: number }[] | undefined {
    // 넙치류 = S자 절단선 하나 (양면 공통 — 뒤집어도 머리 왼쪽·미러 없음)
    const id = this.process.profile.bodyShape === 'flat'
      ? 'flat_head_scut'
      : this.renderedOrientation === 'FLIP' ? 'head_flip' : 'head_base';
    const path = this.process.stageList.find((s) => s.id === id)?.cut?.guidePath;
    if (!path?.length) return undefined;
    const f = computeFishFrame(sprites.whole, geom);
    return path.map((p) => ({
      x: (geom.x + p.x * geom.w - f.ox) / f.dw,
      y: (geom.y + p.y * geom.h - f.oy) / f.dh,
    }));
  }

  /**
   * 스테이지 유도선 — **원물 위 절단 유도선 (항상 표시)**. 가이드 토글과 무관하게 상시 렌더
   * (사용자 지시 2026-07-30: 가이드는 켜고 끌 수 있어도 유도선 표시만은 유지).
   * 칼 모양은 그리지 않고 점선 경로 + 시작(초록 링)/끝(붉은 사각) 마커 + 진행 방향 화살촉만
   * 그린다(48차 "원물 위 칼 모양 금지" 준수). 가이드 켜짐일 때의 팝업 일러스트·외곽 화살표
   * 큐는 startGuideAnim/drawGuideCutPopup이 별도로 담당한다(guideOff로 토글).
   */
  private drawGuide(): void {
    this.guideG.clear();
    if (this.done || this.process.finished) return;
    // ① 작업 미선택(awaitingSelect) / 부산물 팝업 중 = **아직 과제를 지급하지 않은 상태** —
    //    유도선을 그리면 "고르기 전에 과제가 이미 떠 있는" 문제가 된다 (사용자 지적 2026-07-30).
    if (this.awaitingSelect || this.byproductPopup) return;
    const stage = this.process.stage;
    if (!stage) return;
    // ② 방향 불일치 = 유도선 좌표가 **다른 면 기준**이라 화면에 엉뚱한 위치로 찍힌다
    //    (예: head_flip(뒷면 x0.83)을 BASE 화면에 그리면 꼬리에 사선이 생김 — 실제 버그였음).
    //    선을 숨기고 도마 중앙에 뒤집기 안내를 띄운다.
    if (this.process.orientation !== this.renderedOrientation
      || this.process.orientation !== stage.orientation
      || !this.process.rotationOk()) {
      if (!this.editMode) this.drawFlipNeededHint(stage);
      return;
    }
    const g = this.guideG;
    if (primitiveInput(stage.primitive) === 'path' && stage.cut) {
      const multi = stage.cut.guidePaths;
      if (multi?.length) {
        // 다중 유도선 (지느러미 등·뒷·가슴) — 완료선은 흐리게, 미완료선만 또렷하게.
        // dev 편집 중에는 **편집 대상 선만** 또렷하게(나머지는 흐리게) 해 작업 대상을 구분.
        const done = this.process.donePathIndices;
        // 328 — 순서가 있는 선(지아이뼈 위 → 아래): 지금 그을 선만 또렷하게 · 다음 선은 가는 점선으로 자리만 보인다
        const turn = stage.cut.ordered ? multi.findIndex((_, i) => !done.has(i)) : -1;
        multi.forEach((path, i) => {
          if (!this.editMode && turn >= 0 && i > turn) { this.strokeUpcomingLine(g, path); return; }
          const faint = this.editMode ? i !== this.editLineIdx : done.has(i);
          this.strokeGuideLine(g, path, faint);
        });
      } else {
        this.strokeGuideLine(g, stage.cut.guidePath);
      }
    } else if (stage.primitive === 'tap' && stage.tapPoint) {
      // 시메 — 목표점 링(탭 좌표 = 게임플레이)
      const [tx, ty] = this.toPanelPx(stage.tapPoint);
      g.lineStyle(2, cv(0xff5a4a), 0.9);
      g.strokeCircle(tx, ty, 9);
      g.fillStyle(cv(0xff5a4a), 0.85);
      g.fillCircle(tx, ty, 3);
      // 251차 — 「모양으로도 표시」: 붉은 생선(참돔) 위에서도 보이게 흰 바깥 고리
      if (shapeCuesOn()) { g.lineStyle(1, 0xffffff, 0.95); g.strokeCircle(tx, ty, 11.5); }
    } else if (primitiveInput(stage.primitive) === 'fill' || stage.primitive === 'peel') {
      // 문지르기(꼬리→머리 좌향) / 박피(꼬리 손잡이→머리 당김) — 합성 스윕선 (편집 가능)
      this.strokeGuideLine(g, this.sweepPathFor(stage));
    }
    // wash — 버튼 인터페이스라 유도선 없음
  }

  /**
   * 뒤집기 필요 안내 — 유도선 좌표가 현재 화면 방향과 다를 때 도마 위에 크게 표시.
   * (자동 뒤집기 폐지 후 "왜 아무것도 안 되지" 먹통 체감을 막는 장치)
   */
  private drawFlipNeededHint(stage: ButcheryStage): void {
    const want = stage.rotationRequired ?? 0;
    // 회전 어긋남이 우선 — 뒤집기로는 도달할 수 없는 자세라 먼저 안내한다
    const need = !this.process.rotationOk()
      ? ((want - this.process.rotation + 360) % 360 === 270 ? '[90° 회전] 필요 — Shift+R (반대: R)' : '[90° 회전] 필요 — R (반대: Shift+R)')
      : this.flipHintFor(this.process.orientation, stage.orientation);
    const g = this.guideG;
    const cx = this.fishX + this.fishW / 2, cy = this.fishY + this.fishH / 2;
    g.fillStyle(0x121418, 0.8);
    g.fillRoundedRect(cx - 186, cy - 28, 372, 56, 8);
    g.lineStyle(2, 0xffd257, 0.95);
    g.strokeRoundedRect(cx - 186, cy - 28, 372, 56, 8);
    const sub = this.process.rotationOk()
      ? `${this.orientLabel(stage.orientation)} 상태에서 손질합니다`
      : `${this.rotLabel(want)} 배치에서 손질합니다`;
    const t = this.scene.add.text(cx, cy, `${need}\n${sub}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#ffd257',
      fontStyle: 'bold', align: 'center', lineSpacing: 4,
    }).setOrigin(0.5);
    this.uiC.add(t);
  }

  /** 현재 방향 → 목표 방향에 필요한 뒤집기 안내 문구 (좌우 F / 상하 V / 둘 다) */
  private flipHintFor(cur: ButcheryOrientation, want: ButcheryOrientation): string {
    const LR: Partial<Record<OrientationState, OrientationState>> = {
      BASE: 'FLIP', FLIP: 'BASE', BELLY_UP: 'BACK_DOWN', BACK_DOWN: 'BELLY_UP',
    };
    const UD: Partial<Record<OrientationState, OrientationState>> = {
      BASE: 'BELLY_UP', BELLY_UP: 'BASE', FLIP: 'BACK_DOWN', BACK_DOWN: 'FLIP',
    };
    if (LR[asFishOri(cur)] === want) return '[좌우 뒤집기] 필요 — F 또는 버튼';
    if (UD[asFishOri(cur)] === want) return '[상하 뒤집기] 필요 — V 또는 버튼';
    if (want === 'FLESH_UP') return '필렛 뷰 전환 필요';
    return '[좌우(F)] + [상하(V)] 뒤집기 필요';
  }

  /** 점선 세그먼트 (lineStyle은 호출측이 설정) */
  private dashSeg(g: Phaser.GameObjects.Graphics, ax: number, ay: number, bx: number, by: number, dash = 6, gap = 4): void {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) return;
    const ux = dx / len, uy = dy / len;
    for (let d = 0; d < len; d += dash + gap) {
      const e = Math.min(len, d + dash);
      g.lineBetween(ax + ux * d, ay + uy * d, ax + ux * e, ay + uy * e);
    }
  }

  /** 진행 방향 화살촉 (칼 모양 아님 — 삼각 헤드만) */
  private drawArrowHead(g: Phaser.GameObjects.Graphics, x: number, y: number, ang: number, color: number): void {
    const c = Math.cos(ang), s = Math.sin(ang);
    const P = (dx: number, dy: number): [number, number] => [x + dx * c - dy * s, y + dx * s + dy * c];
    const [tx, ty] = P(6.5, 0);
    const [l1, l2] = P(-4.5, -4.5);
    const [r1, r2] = P(-4.5, 4.5);
    g.fillStyle(color, 0.95);
    g.fillTriangle(tx, ty, l1, l2, r1, r2);
  }

  /** 절단 유도선 — 점선 경로 + 시작(초록 링)/끝(붉은 사각) 마커 + 방향 화살촉 */
  /** 328 — 차례가 아직 안 온 유도선(순서 있는 다중 유도선) — 가는 점선만(시작 · 끝 표식 없음) */
  private strokeUpcomingLine(g: Phaser.GameObjects.Graphics, path: CutPoint[]): void {
    const pts = path.map((p) => this.toPanelPx(p));
    g.lineStyle(1.5, 0xfff2c0, 0.7);
    for (let i = 1; i < pts.length; i++) this.dashSeg(g, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  }

  private strokeGuideLine(g: Phaser.GameObjects.Graphics, path: CutPoint[], done = false): void {
    const pts = path.map((p) => this.toPanelPx(p));
    if (pts.length < 2) return;
    if (done) {
      // 이미 그은 선 (다중 유도선) — 흐린 실선 + 체크 마커만
      g.lineStyle(1.6, 0x4af2a1, 0.35);
      for (let i = 1; i < pts.length; i++) g.lineBetween(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      g.fillStyle(0x4af2a1, 0.5);
      g.fillCircle(pts[0][0], pts[0][1], 3);
      return;
    }
    g.lineStyle(2, 0xffd257, 0.92);
    for (let i = 1; i < pts.length; i++) this.dashSeg(g, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    // 시작 마커 (초록 링) — 251차 색 구분 보정(모양은 이미 링 ↔ 사각으로 다르다)
    g.lineStyle(2, cv(0x2ecc71), 0.95);
    g.strokeCircle(pts[0][0], pts[0][1], 4.5);
    // 끝 마커 (붉은 사각)
    const [ex, ey] = pts[pts.length - 1];
    g.fillStyle(cv(0xff3b30), 0.95);
    g.fillRect(ex - 2.6, ey - 2.6, 5.2, 5.2);
    // 진행 방향 화살촉 (경로 80% 지점)
    const a = this.pathPointAt(path, 0.8);
    this.drawArrowHead(g, a.x, a.y, a.ang, 0xffb43a);
  }

  // ═══════════════════════════════════════════════════
  // 가이드선 편집 (dev 전용, F9) — 유도선 끝점을 드래그해 위치 조정 + 좌표 복사
  //  guided_cut → stage.cut.guidePath(core 데이터) / tap → stage.tapPoint /
  //  비늘·내장·박피 → sweepOverride(합성선). 드래그로 맞춘 뒤 [복사]로 코드 스니펫을
  //  클립보드에 담아 ButcheryProcess.ts(cut/tapPoint) / drawGuide(스윕)에 붙여넣는다.
  // ═══════════════════════════════════════════════════
  /**
   * 스윕선(비늘/내장/박피)의 편집 가능 경로.
   * **core 스테이지 데이터(`stage.sweepPath`)가 1차 소스** — 있으면 그 배열을 그대로 참조해
   * dev 편집(F9)이 제자리 수정되고 [복사] 스니펫이 실좌표와 일치한다. 없으면 기본 직선.
   */
  private sweepPathFor(stage: ButcheryStage): CutPoint[] {
    let p = this.sweepOverride.get(stage.id);
    if (!p) {
      p = stage.sweepPath
        ?? (stage.primitive === 'peel' ? [{ x: 0.9, y: 0.5 }, { x: 0.14, y: 0.5 }]
          : stage.primitive === 'scoop' ? [{ x: 0.85, y: 0.55 }, { x: 0.28, y: 0.55 }]
            : [{ x: 0.85, y: 0.5 }, { x: 0.28, y: 0.5 }]);   // drag_fill
      this.sweepOverride.set(stage.id, p);
    }
    return p;
  }

  // ── 스윕 커버리지 게이지 (drag_fill·scoop) ──────────────────
  //  게이지 = **지정된 스윕 경로를 얼마나 훑었는지**(구현 전: 누적 이동거리 × 계수라
  //  제자리에서 흔들어도 찼다). 경로를 SWEEP_SAMPLES등분해 커서 반경 안에 든 샘플을
  //  체크 → 진행률 = 체크수/전체. 전 구간을 훑어야 100%(fillTarget 0.92) — 사용자 지시
  //  "지정한 스윕을 전부 충족할 때를 100% 기준" (2026-07-30).
  private static readonly SWEEP_SAMPLES = 44;
  /** 커서 반경(정규 좌표) — 이 안의 샘플이 훑힌 것으로 인정 */
  private static readonly SWEEP_BRUSH = 0.06;

  /** 현재 스테이지의 스윕 샘플/체크 배열 확보 (스테이지 전환 시 리셋) */
  private sweepSamplesFor(stage: ButcheryStage): { pts: CutPoint[]; hit: boolean[] } {
    const path = this.sweepPathFor(stage);
    // 317 — 경로가 바뀌었으면(F9 편집 · 확정) 표본도 새 선으로. 구 구현은 단계마다 한 번만 만들어
    //  긁던 중 선을 옮기면 새 선을 따라 긁어도 옛 선 자리 표본만 남아 게이지가 멈췄다(사용자 리포트 — 핏줄 긁기)
    const sig = path.map((q) => `${q.x.toFixed(4)},${q.y.toFixed(4)}`).join(';');
    if (this.sweepCoverStage !== stage.id || !this.sweepCover || this.sweepCoverSig !== sig) {
      const n = ButcheryPanel.SWEEP_SAMPLES;
      const pts: CutPoint[] = [];
      // 호길이 균등 샘플 (pathPointAt은 패널 픽셀 반환이라 정규 좌표로 별도 보간)
      const segs: number[] = [];
      let total = 0;
      for (let i = 1; i < path.length; i++) {
        const d = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        segs.push(d); total += d;
      }
      for (let k = 0; k < n; k++) {
        let target = total * (k / (n - 1));
        let i = 0;
        while (i < segs.length && target > segs[i]) { target -= segs[i]; i++; }
        if (i >= segs.length) { pts.push(path[path.length - 1]); continue; }
        const t = segs[i] > 0 ? target / segs[i] : 0;
        pts.push({
          x: path[i].x + (path[i + 1].x - path[i].x) * t,
          y: path[i].y + (path[i + 1].y - path[i].y) * t,
        });
      }
      this.sweepCoverStage = stage.id;
      this.sweepCoverSig = sig;
      this.sweepCover = { pts, hit: pts.map(() => false) };
    }
    return this.sweepCover;
  }

  /** 커서 위치로 새로 훑은 샘플 비율(0~1) — submitFill 델타 */
  private sweepCoverDelta(stage: ButcheryStage, n: CutPoint): number {
    const { pts, hit } = this.sweepSamplesFor(stage);
    const r = ButcheryPanel.SWEEP_BRUSH;
    let added = 0;
    for (let i = 0; i < pts.length; i++) {
      if (hit[i]) continue;
      if (Math.hypot(pts[i].x - n.x, pts[i].y - n.y) <= r) { hit[i] = true; added++; }
    }
    return added / pts.length;
  }

  /**
   * 비늘/부스러기 튐 — **마우스가 지나가는 위치마다** 즉시 튀는 파티클
   * (사용자 지시: "게이지를 채우면서 비늘을 치는 동작 시, 마우스가 호버링 되는 위치마다
   * 비늘이 튀는 연출"). 진행 방향 앞쪽으로 부채꼴 분사 후 낙하·소멸.
   */
  private spawnScaleBurst(
    px: number, py: number, ang: number, count = 4, kind: 'scale' | 'gut' = 'scale',
  ): void {
    if (!this.scene) return;
    const cols = kind === 'gut' ? [0x8a3040, 0x5a1218] : [0xeaf6ff, 0xc3dced];
    for (let k = 0; k < count; k++) {
      const spread = (Math.random() - 0.5) * 1.3;
      const dist = 14 + Math.random() * 26;
      const size = 2 + Math.round(Math.random() * 2);
      const flake = this.scene.add.rectangle(px, py, size, size,
        cols[k % 2], 0.95);
      flake.setScrollFactor(0);
      this.add(flake);
      this.flakes.add(flake);
      this.scene.tweens.add({
        targets: flake,
        x: px + Math.cos(ang + spread) * dist,
        y: py + Math.sin(ang + spread) * dist + 10 + Math.random() * 14,
        alpha: 0,
        angle: (Math.random() - 0.5) * 220,
        duration: 260 + Math.random() * 220,
        ease: 'Quad.easeOut',
        onComplete: () => { this.flakes.delete(flake); flake.destroy(); },
      });
    }
  }

  private clearFlakes(): void {
    this.flakes.forEach((f) => { this.scene?.tweens.killTweensOf(f); f.destroy(); });
    this.flakes.clear();
  }

  /**
   * 편집 대상 선 목록 — guided_cut은 다중 유도선(guidePaths)을 지원한다.
   * 없으면 guidePath 단일 선을 1개짜리 목록으로 승격해 편집 경로를 통일한다.
   */
  private editableLines(): CutPoint[][] | null {
    const stage = this.process.stage;
    if (!stage || primitiveInput(stage.primitive) !== 'path' || !stage.cut) return null;
    // 317 — 단일 선 단계는 스테이지를 바꾸지 않고 임시 목록(같은 선 배열 참조)으로 감싼다.
    //  구 구현은 편집기를 열기만 해도 `guidePaths = [선]`을 박아, 같은 선을 여러 번 긋는 칼집(1면 등쪽 3회)이
    //  「선마다 한 번」 판정으로 바뀌어 첫 칼 뒤 막혔다. 선을 늘리는 것은 [+ 선](`editAddLine`)뿐이다.
    return stage.cut.guidePaths ?? [stage.cut.guidePath];
  }

  /** 현재 스테이지의 편집 대상 점들(가변 참조) — wash는 없음 */
  private editablePoints(): CutPoint[] | null {
    const stage = this.process.stage;
    if (!stage) return null;
    if (primitiveInput(stage.primitive) === 'path' && stage.cut) {
      const lines = this.editableLines();
      if (lines?.length) {
        this.editLineIdx = Math.min(this.editLineIdx, lines.length - 1);
        return lines[this.editLineIdx];
      }
      return stage.cut.guidePath;
    }
    if (stage.primitive === 'tap') {
      if (!stage.tapPoint) stage.tapPoint = { x: 0.16, y: 0.38 };
      return [stage.tapPoint];
    }
    if (primitiveInput(stage.primitive) === 'fill' || stage.primitive === 'peel') {
      return this.sweepPathFor(stage);
    }
    return null;   // wash — 편집 없음
  }

  /** dev — 가이드 편집 모드 토글 (F9 / 버튼) */
  private toggleEditMode(): void {
    if (!import.meta.env.DEV) return;
    this.editMode = !this.editMode;
    this.editDragIdx = -1;
    this.editDraw = false;
    this.editDrawPts = [];
    this.editLogScroll = 0;
    if (this.editMode) this.devExpand = false;   // 좌표 편집 박스와 자리 충돌 (둘 다 도마 아래)
    this.flash(this.editMode
      ? '가이드 편집 ON — 핸들 드래그 / [곡선 그리기]로 자유곡선 / 우클릭 = 점 삭제'
      : '가이드 편집 OFF', true);
    this.refresh();
  }

  // ── 곡선 편집 수학 (정규화 좌표계 — 생선 bbox 0~1) ──────────
  /** 폴리라인 호길이 균등 리샘플 (n점, 시작·끝 보존) */
  private resampleNorm(path: CutPoint[], n: number): CutPoint[] {
    if (path.length < 2 || n < 2) return path.slice();
    const seg: number[] = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      const l = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      seg.push(l); total += l;
    }
    if (total <= 1e-6) return [path[0], path[path.length - 1]];
    const out: CutPoint[] = [];
    for (let k = 0; k < n; k++) {
      let target = (k / (n - 1)) * total;
      let i = 0;
      while (i < seg.length && target > seg[i]) { target -= seg[i]; i++; }
      if (i >= seg.length) { out.push({ ...path[path.length - 1] }); continue; }
      const t = seg[i] > 1e-9 ? target / seg[i] : 0;
      out.push({
        x: path[i].x + (path[i + 1].x - path[i].x) * t,
        y: path[i].y + (path[i + 1].y - path[i].y) * t,
      });
    }
    return out;
  }

  /** Chaikin 스무딩 1회 (끝점 고정 — 모서리를 둥글게) */
  private smoothNorm(path: CutPoint[]): CutPoint[] {
    if (path.length < 3) return path.slice();
    const out: CutPoint[] = [{ ...path[0] }];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    out.push({ ...path[path.length - 1] });
    return out;
  }

  /**
   * 편집 대상 배열을 **제자리 교체** (splice) — stage.cut.guidePath / sweepOverride 배열은
   * 가변 참조라 배열 자체를 바꾸면 렌더·판정이 옛 배열을 계속 본다.
   */
  private replaceEditPath(next: CutPoint[]): void {
    const pts = this.editablePoints();
    if (!pts || next.length < 2) return;
    pts.splice(0, pts.length, ...next.map((p) => ({
      x: Phaser.Math.Clamp(p.x, 0, 1), y: Phaser.Math.Clamp(p.y, 0, 1),
    })));
  }

  /** [+ 점] — 각 세그먼트 중점을 삽입해 세분화 (직선 → 곡선으로 다듬을 준비) */
  private editSubdivide(): void {
    const pts = this.editablePoints();
    if (!pts || pts.length < 2) { this.flash('이 단계는 점 추가 대상이 아닙니다', false); return; }
    if (pts.length >= 15) { this.flash('점이 너무 많습니다 (최대 15)', false); return; }
    const next: CutPoint[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      next.push({ ...pts[i] });
      next.push({ x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 });
    }
    next.push({ ...pts[pts.length - 1] });
    this.replaceEditPath(next);
    this.flash(`점 ${next.length}개 — 중간 핸들을 끌어 곡선을 만드세요`, true);
    this.refresh();
  }

  /** [스무딩] — Chaikin 1회 후 같은 점 수로 리샘플 (형태 유지·모서리 완화) */
  private editSmooth(): void {
    const pts = this.editablePoints();
    if (!pts || pts.length < 3) { this.flash('점 3개 이상에서 스무딩 가능 ([+ 점] 먼저)', false); return; }
    const n = pts.length;
    this.replaceEditPath(this.resampleNorm(this.smoothNorm(pts), n));
    this.flash('곡선 스무딩 적용', true);
    this.refresh();
  }

  /** 핸들 우클릭 삭제 (2점 미만으로는 줄이지 않음) */
  private editDeletePoint(idx: number): void {
    const pts = this.editablePoints();
    if (!pts) return;
    if (pts.length <= 2) { this.flash('점은 최소 2개 필요합니다', false); return; }
    if (idx < 0 || idx >= pts.length) return;
    const next = pts.filter((_, i) => i !== idx);
    this.replaceEditPath(next);
    this.editDragIdx = -1;
    this.flash(`점 삭제 — 남은 점 ${next.length}개`, true);
    this.refresh();
  }

  // ── 다중 유도선 편집 (지느러미 등·뒷·가슴처럼 한 스테이지에 선이 여러 개) ──
  /** [+ 선] — 새 유도선 추가 (현재 선을 아래로 오프셋 복제 → 바로 편집 대상으로 전환) */
  private editAddLine(): void {
    const lines = this.editableLines();
    if (!lines) { this.flash('이 단계는 다중 유도선 대상이 아닙니다 (칼질 단계만)', false); return; }
    if (lines.length >= 6) { this.flash('유도선은 최대 6개입니다', false); return; }
    const src = lines[this.editLineIdx] ?? lines[0];
    lines.push(src.map((p) => ({
      x: Phaser.Math.Clamp(p.x, 0, 1),
      y: Phaser.Math.Clamp(p.y + 0.18, 0, 1),   // 겹치지 않게 아래로 살짝 내려 복제
    })));
    // 단일 선 단계를 다중 유도선으로 바꾸는 것은 여기서만(명시적으로 선을 더했을 때) — 317
    const st = this.process.stage;
    if (st?.cut && !st.cut.guidePaths) st.cut.guidePaths = lines;
    this.editLineIdx = lines.length - 1;
    this.flash(`유도선 ${lines.length}개 — 선 ${this.editLineIdx + 1} 편집 중 (드래그/곡선 그리기로 조정)`, true);
    this.refresh();
  }

  /** [선 삭제] — 현재 선 제거 (마지막 1개는 유지) */
  private editRemoveLine(): void {
    const lines = this.editableLines();
    if (!lines) return;
    if (lines.length <= 1) { this.flash('유도선은 최소 1개 필요합니다', false); return; }
    lines.splice(this.editLineIdx, 1);
    this.editLineIdx = Math.max(0, Math.min(this.editLineIdx, lines.length - 1));
    // guidePath(단일 선 소비 경로)도 첫 선으로 동기화
    const stage = this.process.stage;
    if (stage?.cut) stage.cut.guidePath = lines[0];
    this.flash(`선 삭제 — 남은 유도선 ${lines.length}개`, true);
    this.refresh();
  }

  /** [◀ 선 ▶] — 편집 대상 선 전환 */
  private editCycleLine(dir: -1 | 1): void {
    const lines = this.editableLines();
    if (!lines || lines.length < 2) return;
    this.editLineIdx = (this.editLineIdx + dir + lines.length) % lines.length;
    this.editLogScroll = 0;      // 다른 선 = 다른 로그 — 맨 위부터
    this.flash(`선 ${this.editLineIdx + 1} / ${lines.length} 편집 중`, true);
    this.refresh();
  }

  /** [곡선 그리기] 토글 — ON이면 도마 드래그가 자유곡선 캡처가 된다 */
  private toggleEditDraw(): void {
    const pts = this.editablePoints();
    if (!pts || pts.length < 2) { this.flash('이 단계는 곡선 편집 대상이 아닙니다 (탭/세척)', false); return; }
    this.editDraw = !this.editDraw;
    this.editDrawPts = [];
    this.editDrawG?.clear();
    this.flash(this.editDraw
      ? `곡선 그리기 ON — 시작점에서 끝점까지 드래그 (${this.editCurveN}점으로 자동 리샘플)`
      : '곡선 그리기 OFF — 핸들 드래그 모드', true);
    this.refresh();
  }

  /** 곡선 캡처 미리보기 (드래그 중 — 경량 렌더) */
  private paintEditDraw(): void {
    if (!this.editDrawG) return;
    const g = this.editDrawG;
    g.clear();
    if (this.editDrawPts.length < 2) return;
    g.lineStyle(2.4, 0x00e0ff, 0.9);
    for (let i = 1; i < this.editDrawPts.length; i++) {
      const a = this.toPanelPx(this.editDrawPts[i - 1]);
      const b = this.toPanelPx(this.editDrawPts[i]);
      g.lineBetween(a[0], a[1], b[0], b[1]);
    }
  }

  /** 곡선 캡처 커밋 — 스무딩 → N점 균등 리샘플 → 경로 제자리 교체 */
  private commitEditDraw(): void {
    const raw = this.editDrawPts;
    this.editDrawPts = [];
    this.editDrawG?.clear();
    if (raw.length < 2) return;
    // 총 길이가 너무 짧으면 오조작으로 보고 무시 (클릭 튐 방지)
    let len = 0;
    for (let i = 1; i < raw.length; i++) len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    if (len < 0.08) { this.flash('너무 짧습니다 — 시작점에서 끝점까지 길게 드래그하세요', false); return; }
    const curve = this.resampleNorm(this.smoothNorm(this.smoothNorm(raw)), this.editCurveN);
    this.replaceEditPath(curve);
    this.flash(`곡선 적용 — ${curve.length}점 (핸들로 미세조정 후 [복사])`, true);
    this.refresh();
  }

  /**
   * 편집 오버레이 — 핸들 + 좌표 리드아웃 + 툴 버튼 4종.
   * 박스는 **도마 아래**에 둔다 (도마 위는 가이드 컷 팝업/작업 선택 목록 자리라 겹침 방지).
   */
  private drawGuideEditor(): void {
    const pts = this.editablePoints();
    const stage = this.process.stage;
    if (!pts || !stage) return;
    this.editHandles = pts.map((pt) => {
      const [sx, sy] = this.toPanelPx(pt);   // 회전 변환 경유 — 90° 배치에서도 핸들이 선 위에 얹힌다
      return { pt, sx, sy };
    });
    this.editHandleG = this.scene.add.graphics();
    this.uiC.add(this.editHandleG);
    this.paintEditHandles();

    // ── 마더 HUD (좌표 로그 + 툴 버튼) — 도마 아래 상태 텍스트와 dev 항법 버튼 **사이**를 꽉 채운다 ──
    //  구 레이아웃은 고정 높이 64라 긴 좌표 로그가 박스 밖으로 흘러 버튼·하단 UI를 침범했다.
    const bw = this.boardW;
    const bx = this.boardX, by = this.boardY + this.boardH + 84;   // 고정 도마 rect — 상태줄(466) 아래
    const bh = (PANEL_H - 36) - by;          // dev 항법 버튼(PANEL_H-30) 바로 위까지
    const box = this.scene.add.graphics();
    box.fillStyle(0x121418, 0.94); box.fillRoundedRect(bx, by, bw, bh, 5);
    box.lineStyle(1.2, this.editDraw ? 0x00e0ff : 0x00c8e0, 0.9); box.strokeRoundedRect(bx, by, bw, bh, 5);
    this.uiC.add(box);

    // 좌표 로그 — 넘치면 잘라 보여주고 우측(버튼 앞)에 세로 스크롤바
    this.editLogRect = { x: bx + 8, y: by + 6, w: 252, h: bh - 30 };   // 315 — 단추 4열([확정] 열)에 자리를 내줌
    this.editReadout = this.scene.add.text(this.editLogRect.x, this.editLogRect.y, '', {
      fontFamily: 'monospace', fontSize: '10px', color: '#F0ECE1', lineSpacing: 2,
    });
    this.uiC.add(this.editReadout);
    this.editLogBarG = this.scene.add.graphics();
    this.uiC.add(this.editLogBarG);
    this.refreshEditReadout(stage, pts);

    // 툴 버튼 4×2 — [곡선 그리기] [+ 점] [+ 선] [확정] / [스무딩] [복사] [선 삭제] [군 확정]
    const mkBtn = (
      col: number, row: number, label: string, on: boolean, act: () => void, dim = false,
    ): void => {
      const w = 66, h = 26;
      const x = bx + 278 + col * 70, y = by + 6 + row * 30;
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x313641 : dim ? 0x1e2128 : 0x2b3039, 0.98); g.fillRoundedRect(x, y, w, h, 4);
      g.lineStyle(1.2, on ? 0x00e0ff : dim ? 0x414856 : 0x33d0e8, 1); g.strokeRoundedRect(x, y, w, h, 4);
      const t = this.scene.add.text(x + w / 2, y + h / 2, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px',
        color: on ? '#ffffff' : dim ? '#737D91' : '#F6D58A', fontStyle: 'bold',
      }).setOrigin(0.5);
      if (t.width > w - 6) t.setScale((w - 6) / t.width);
      const hit = this.scene.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', act);
      this.uiC.add([g, t, hit]);
    };
    const lines = this.editableLines();
    const nLines = lines?.length ?? 0;
    mkBtn(0, 0, this.editDraw ? '곡선 ON' : '곡선 그리기', this.editDraw, () => this.toggleEditDraw());
    mkBtn(1, 0, `+ 점 (${pts.length})`, false, () => this.editSubdivide());
    mkBtn(2, 0, '+ 선', false, () => this.editAddLine(), !lines);
    mkBtn(0, 1, '스무딩', false, () => this.editSmooth());
    mkBtn(1, 1, '복사', false, () => this.copyEditPath(stage, this.editHandles.map((e) => e.pt)));
    mkBtn(2, 1, '선 삭제', false, () => this.editRemoveLine(), nLines <= 1);
    // 315 — [확정] = 이 어종 그림 위 좌표로 저장 · [군 확정] = 어종군 전체(온마리 선은 대표 그림 자리로 되옮겨 저장)
    const famKey = butcheryGuideFamilyKey(this.process.profile.speciesId, this.process.cephalopod);
    mkBtn(3, 0, '확정', false, () => this.confirmEditGuide('species'));
    mkBtn(3, 1, '군 확정', false, () => this.confirmEditGuide('family'), !famKey);

    // 다중 유도선 선택기 (선이 2개 이상일 때 — ◀ 선 n/N ▶).
    //  ⚠ 툴 버튼 2행(by+6 ~ by+62) **아래**에 배치 — 구 위치(by+bh-20)는 버튼과 겹쳤다.
    if (nLines >= 2) {
      const selY = by + 78, selX = bx + 278;
      const mkArrow = (ax: number, label: string, dir: -1 | 1): void => {
        const t = this.scene.add.text(ax, selY, label, {
          fontFamily: 'monospace', fontSize: '13px', color: '#F6D58A', fontStyle: 'bold',
        }).setOrigin(0.5);
        const hit = this.scene.add.rectangle(ax, selY, 20, 18, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => this.editCycleLine(dir));
        this.uiC.add([t, hit]);
      };
      mkArrow(selX + 8, '◀', -1);
      const lbl = this.scene.add.text(selX + 66, selY, `선 ${this.editLineIdx + 1} / ${nLines}`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffd257', fontStyle: 'bold',
      }).setOrigin(0.5);
      this.uiC.add(lbl);
      mkArrow(selX + 124, '▶', 1);
    }

    // 조작 힌트 (로그 뷰포트 아래 — 박스 하단)
    const hint = this.scene.add.text(bx + 8, by + bh - 16,
      this.editDraw
        ? '드래그 = 자유곡선 그리기 (놓으면 현재 선에 적용) · 우클릭 = 점 삭제'
        : '핸들 드래그 = 이동 · 우클릭 = 점 삭제 · [+ 선]으로 유도선 추가 (지느러미 3곳 등)', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#798396',
      });
    this.uiC.add(hint);
  }

  /**
   * 좌표 로그 갱신 — 워드랩된 줄을 **보이는 만큼만** 잘라 표시하고 스크롤바를 그린다.
   * (마스크 대신 윈도우드 렌더 — 박스 밖으로 글자가 흘러 버튼/하단 UI를 침범하지 않는다)
   */
  private refreshEditReadout(stage: ButcheryStage, pts: CutPoint[]): void {
    const r = this.editLogRect;
    if (!this.editReadout || !r) return;
    const full = this.formatEditPath(stage, pts);
    // 워드랩 결과 줄 배열을 얻기 위한 프로브 (표시는 랩 없이 슬라이스로)
    const probe = this.scene.add.text(0, 0, full, {
      fontFamily: 'monospace', fontSize: '10px', wordWrap: { width: r.w }, lineSpacing: 2,
    }).setVisible(false);
    const lines = probe.getWrappedText(full);
    probe.destroy();

    const lineH = 14;
    const visible = Math.max(1, Math.floor(r.h / lineH));
    this.editLogMax = Math.max(0, lines.length - visible);
    this.editLogScroll = Phaser.Math.Clamp(this.editLogScroll, 0, this.editLogMax);
    this.editReadout.setText(lines.slice(this.editLogScroll, this.editLogScroll + visible).join('\n'));

    const g = this.editLogBarG;
    if (!g) return;
    g.clear();
    if (this.editLogMax <= 0) return;
    const barX = r.x + r.w + 6;                  // 로그와 우측 버튼(bx+348) 사이
    g.fillStyle(0x282d36, 0.9); g.fillRoundedRect(barX, r.y, 5, r.h, 2);
    const thumbH = Math.max(20, (r.h * visible) / lines.length);
    const prog = this.editLogScroll / this.editLogMax;
    g.fillStyle(0x8a93a3, 0.95);
    g.fillRoundedRect(barX, r.y + (r.h - thumbH) * prog, 5, thumbH, 2);
  }

  /** 좌표 로그 휠 스크롤 (편집 모드 + 로그 영역 위에서만) */
  private onEditLogWheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number): void => {
    if (!this.editMode || this.editLogMax <= 0) return;
    const r = this.editLogRect;
    const stage = this.process.stage;
    if (!r || !stage) return;
    const lx = p.x - this.x, ly = p.y - this.y;
    if (lx < r.x || lx > r.x + r.w + 14 || ly < r.y || ly > r.y + r.h) return;
    const next = Phaser.Math.Clamp(this.editLogScroll + Math.sign(dy), 0, this.editLogMax);
    if (next === this.editLogScroll) return;
    this.editLogScroll = next;
    this.refreshEditReadout(stage, this.editHandles.map((e) => e.pt));
  };

  private paintEditHandles(): void {
    const g = this.editHandleG;
    if (!g) return;
    g.clear();
    // 곡선 그리기 모드에서는 핸들을 작게(참고용) — 드래그는 곡선 캡처가 가져간다
    const rk = this.editDraw ? 0.6 : 1;
    this.editHandles.forEach((h, i) => {
      const single = this.editHandles.length === 1;
      const col = single ? 0xff5a4a : (i === 0 ? 0x2ecc71 : (i === this.editHandles.length - 1 ? 0xff3b30 : 0xffd257));
      g.fillStyle(col, this.editDraw ? 0.5 : 0.92); g.fillCircle(h.sx, h.sy, 7 * rk);
      g.lineStyle(2 * rk, 0x00e0ff, this.editDraw ? 0.5 : 1); g.strokeCircle(h.sx, h.sy, 8.5 * rk);
      // 중간점 번호 (곡선 다듬기 시 어느 점인지 식별)
      if (!single && !this.editDraw && i > 0 && i < this.editHandles.length - 1) {
        g.fillStyle(0x121418, 0.85); g.fillCircle(h.sx + 10, h.sy - 10, 6.5);
        g.lineStyle(1, 0xffd257, 0.9); g.strokeCircle(h.sx + 10, h.sy - 10, 6.5);
      }
    });
  }

  private formatEditPath(stage: ButcheryStage, pts: CutPoint[]): string {
    const f = (p: CutPoint): string => `{ x: ${p.x.toFixed(3)}, y: ${p.y.toFixed(3)} }`;
    const arr = (a: CutPoint[]): string => `[${a.map(f).join(', ')}]`;
    if (primitiveInput(stage.primitive) === 'path') {
      const lines = stage.cut?.guidePaths;
      // 다중 유도선 — guidePaths 배열 스니펫 (지느러미 3곳 등). 단일이면 기존 형식 유지.
      if (lines && lines.length > 1) {
        return `cut('${stage.id}', '${stage.orientation}', ${arr(lines[0])}, { guidePaths: [\n`
          + lines.map((l, i) => `  /* 선${i + 1} */ ${arr(l)},`).join('\n')
          + '\n] })';
      }
      return `cut('${stage.id}', '${stage.orientation}', ${arr(pts)})`;
    }
    if (stage.primitive === 'tap') return `tapPoint: ${f(pts[0])}`;
    // 스윕 경로 — core 스테이지의 sweepPath 필드에 그대로 붙여넣는 형식
    return `sweepPath: ${arr(pts)}   // ${stage.id} (${stage.primitive})`;
  }

  private copyEditPath(stage: ButcheryStage, pts: CutPoint[]): void {
    const text = this.formatEditPath(stage, pts);
    try {
      void navigator.clipboard?.writeText(text);
      this.flash('좌표 복사됨 (클립보드+콘솔)', true);
    } catch { this.flash('복사 실패 — 콘솔 참고', false); }
    console.log('[ButcheryGuideEdit]', text);
  }

  /**
   * 315 — F9 [확정]: 지금 단계의 유도선(칼선 · 여러 선 · 스윕 · 탭)을 dev 서버에 저장한다(클립보드 복사 없이).
   * 저장 = `tools/f9_captures/captures.json` + `log.jsonl` + core 표 다시 굽기(`ButcheryGuideOverrides.ts`).
   *  - 'species' — 이 어종 그림 위 좌표 그대로(어종 키)
   *  - 'family' — 어종군 전체(`@amberjack` 등). 온마리 그림 위 선은 대표 그림 자리로 되옮겨 저장하고(`familyFrame`),
   *    쓸 때 어종마다 다시 그 어종 그림 자리로 옮긴다. 개복 뒤 공용 뷰 좌표는 그대로.
   */
  private confirmEditGuide(scope: 'species' | 'family'): void {
    const stage = this.process.stage;
    if (!stage) return;
    const sp = this.process.profile.speciesId;
    const key = scope === 'species' ? sp : butcheryGuideFamilyKey(sp, this.process.cephalopod);
    if (!key) { this.flash('두족류는 어종마다 확정합니다', false); return; }
    // 316 — 필렛 뷰(갈빗대 · 지아이뼈 · 박피)도 어종 그림 자리 ↔ 어종군 그림 자리(`filletFrames`)
    const familyFrame = scope === 'family' && (isBodyGuideStage(stage.id) || !!filletGuideView(stage.id));
    const fm = familyFrame ? stageGuideRemap(stage.id, { guideFrame: this.guideFrame, filletFrames: this.filletFrames }) : undefined;
    // 328 — 개체 그림이 기본 그림과 다르면(돌돔 수컷 · 용치놀래기 수컷) 어종 확정의 온마리 선은 기본 그림 자리로 되옮겨 저장한다
    const sf = scope === 'species' && this.speciesFrame && isBodyGuideStage(stage.id) ? this.speciesFrame : undefined;
    const inv: GuideFrameRemap | undefined = fm ? invertGuideRemap(fm) : sf ? invertGuideRemap(sf) : undefined;
    const mv = (p: CutPoint): CutPoint => (inv ? remapGuidePoint(p, inv)
      : { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 });
    const ov: ButcheryGuideOverride = {};
    if (primitiveInput(stage.primitive) === 'path' && stage.cut) {
      const lines = this.editableLines() ?? [stage.cut.guidePath];
      if (lines.length > 1) ov.guidePaths = lines.map((l) => l.map(mv));
      else ov.guidePath = lines[0].map(mv);
    } else if (stage.primitive === 'tap' && stage.tapPoint) {
      ov.tapPoint = mv(stage.tapPoint);
    } else if (primitiveInput(stage.primitive) === 'fill' || stage.primitive === 'peel') {
      ov.sweepPath = this.sweepPathFor(stage).map(mv);
    } else {
      this.flash('이 단계는 그을 선이 없습니다', false);
      return;
    }
    if (familyFrame) ov.familyFrame = true;
    console.log('[ButcheryGuideConfirm]', key, stage.id, JSON.stringify(ov));
    const who = scope === 'species' ? '이 어종' : '어종군 전체';
    void postDevGuideOverride(key, stage.id, ov, { speciesId: sp, label: stage.label, scope }).then((r) => {
      this.flash(r.ok ? `확정 — ${who} · ${stage.label} (저장 ${r.count ?? 0}건)` : `확정 저장 실패 — [복사]로 보내 주세요`, r.ok);
    });
  }

  /** 편집 드래그 중 — 유도선 + 핸들 + 리드아웃만 갱신 (doRefresh 없이 경량) */
  private updateEditDrag(p: Phaser.Input.Pointer): void {
    if (this.editDragIdx < 0 || this.editDragIdx >= this.editHandles.length) return;
    const h = this.editHandles[this.editDragIdx];
    const R = this.subjectRect;
    const u = Phaser.Math.Clamp((p.x - this.x - R.x) / R.w, 0, 1);
    const v = Phaser.Math.Clamp((p.y - this.y - R.y) / R.h, 0, 1);
    const [nx, ny] = this.unrotNorm(u, v);
    h.pt.x = Phaser.Math.Clamp(nx, 0, 1); h.pt.y = Phaser.Math.Clamp(ny, 0, 1);
    const [hx, hy] = this.toPanelPx(h.pt);
    h.sx = hx; h.sy = hy;
    this.drawGuide();
    this.paintEditHandles();
    const stage = this.process.stage;
    if (stage && this.editReadout) this.refreshEditReadout(stage, this.editHandles.map((e) => e.pt));
  }

  // ═══════════════════════════════════════════════════
  // dev 항법 — 섹션 건너뛰기 / 개별 작업 점프 (좌측 하단, import.meta.env.DEV 전용)
  //  손질은 앞 단계를 해야만 다음으로 넘어가므로, 뒤쪽 단계를 눈으로 확인하려면 매번
  //  처음부터 다 해야 했다. 임의 지점으로 점프하되 **앞 단계는 모두 수행된 것으로 처리**해
  //  픽셀 이미지·달성도가 그 시점 상태로 나오게 한다 (사용자 지시 2026-07-31).
  // ═══════════════════════════════════════════════════

  /** doneStages에서 파생 상태(비늘 면수·머리·체크포인트)를 재동기화 */
  private syncDerivedFromDone(): void {
    this.scaledSides = (this.doneStages.has('scale_base') ? 1 : 0)
      + (this.doneStages.has('scale_flip') ? 1 : 0);
    this.headOff = this.doneStages.has('head_flip') || this.doneStages.has('flat_head_scut');
    const secDone = (id: string): boolean => {
      const sec = this.sections.find((s) => s.id === id);
      return !!sec && sec.tasks.every((t) => t.stageIds.every((sid) => this.doneStages.has(sid)));
    };
    this.checkpoint = (secDone('sec_rib') || secDone('sec_engawa')) ? 'ribs'
      : (secDone('sec_fillet_b') || secDone('sec_flat_back') || secDone('sec_flat_belly')) ? 'fillets' : 'none';
  }

  /** 부산물 yields를 팝업 없이 **즉시 지급** (dev 항법 전용) */
  private accrueYields(yields: ButcherySectionYield[] | undefined, taskId?: string): void {
    if (!yields?.length) return;
    if (yields.includes('skinFillet')) this.removeGrantedRibFillets();
    if (yields.includes('flatSkinFillet')) this.removeGrantedFlatFillets();
    this.grantRows(this.buildYieldRows(yields, taskId));
  }

  /**
   * 현재 섹션의 모든 작업을 완료 처리하고 다음 섹션으로.
   * ⚠ 부산물은 팝업 없이 **레저에 자동 [보관] 적립**된다 — 구 동작(적립도 안 함)은
   *   dev로 진행한 뒤 나가면 원물만 소모되고 부산물이 0개가 되어 "부산물이 사라졌다"로
   *   체감됐다 (사용자 리포트 2026-08-03. 55차의 문서화된 한계였으나 함정이라 폐지).
   */
  private devSkipSection(): void {
    if (this.done || this.process.finished) return;
    const sec = this.section;
    sec.tasks.forEach((t) => {
      if (this.taskDone(t.id)) return;
      t.stageIds.forEach((id) => this.doneStages.add(id));
      this.doneTasks.set(t.id, 100);
      this.accrueYields(t.yields, t.id);      // 작업 단위 부산물 (머리·내장)
    });
    this.accrueYields(sec.yields);            // 섹션 단위 부산물 (필렛·척추뼈 등)
    if (sec.id === 'sec_rib') this.morphPendingFilletsToSkinOnly();
    this.syncDerivedFromDone();
    this.activeTaskId = null;
    this.awaitingSelect = false;
    this.flash(`dev: '${sec.label}' 건너뜀 — 부산물 레저 적립`, true);
    this.advanceSection();   // 체크포인트 갱신 + 다음 섹션 (마지막이면 최종 완료)
  }

  /**
   * 임의 작업으로 점프 — **그 앞의 모든 섹션/작업을 완료 처리**한 뒤 해당 작업의 첫 스테이지로.
   * (뒷 단계를 눌러도 앞 단계가 다 된 픽셀 이미지가 나오도록)
   */
  private devJumpToTask(secIdx: number, taskId: string): void {
    if (this.done || this.process.finished) return;
    const target = this.sections[secIdx]?.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const tIdx = this.sections[secIdx].tasks.indexOf(target);

    // 상태를 처음부터 재구성 — **이번 세션 지급분을 회수한 뒤** 완료 처리분을 다시 지급
    // (구 동작은 지급 없음 → dev 진행 후 나가면 부산물 0개 함정 — 사용자 리포트 2026-08-03)
    this.doneStages.clear(); this.doneTasks.clear(); this.taskAcc.clear();
    this.revokeGranted();
    this.sections.forEach((sec, i) => {
      const whole = i < secIdx;
      sec.tasks.forEach((t, j) => {
        if (!(i < secIdx || (i === secIdx && j < tIdx))) return;
        t.stageIds.forEach((id) => this.doneStages.add(id));
        this.doneTasks.set(t.id, 100);
        this.accrueYields(t.yields, t.id);
      });
      if (whole) {
        this.accrueYields(sec.yields);
        if (sec.id === 'sec_rib') this.morphPendingFilletsToSkinOnly();
      }
    });
    this.syncDerivedFromDone();

    this.sectionIdx = secIdx;
    this.activeTaskId = taskId;
    this.awaitingSelect = false;
    this.byproductPopup?.destroy(); this.byproductPopup = undefined;
    const stageId = target.stageIds[0];
    this.process.jumpTo(stageId);
    // 표시 방향도 스테이지 요구 방향으로 스냅 (자동 뒤집기 폐지 상태라 수동 정렬 대기 방지)
    this.renderedOrientation = asFishOri(this.process.orientation);
    this.flash(`dev: ${this.sections[secIdx].label} › ${target.label}`, true);
    this.refresh();
  }

  /** dev 항법 UI — 좌측 하단 버튼 2개 + (확장 시) 전 섹션/작업 목록 */
  private drawDevNav(): void {
    if (this.done || this.process.finished) return;
    const mkBtn = (bx: number, by: number, w: number, h: number, label: string,
      on: boolean, onClick: () => void): void => {
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x282d36 : 0x20232a, 0.96); g.fillRoundedRect(bx, by, w, h, 4);
      g.lineStyle(1.2, on ? 0xe5a93b : 0x546074, 0.9); g.strokeRoundedRect(bx, by, w, h, 4);
      const t = this.scene.add.text(bx + w / 2, by + h / 2, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px',
        color: on ? '#F6D58A' : '#8D95A5',
      }).setOrigin(0.5);
      const hit = this.scene.add.rectangle(bx + w / 2, by + h / 2, w, h, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', onClick);
      this.uiC.add([g, t, hit]);
    };

    const by = PANEL_H - 30;
    mkBtn(20, by, 130, 22, 'dev: 섹션 건너뛰기', false, () => this.devSkipSection());
    mkBtn(156, by, 130, 22, this.devExpand ? '개별 작업 ▼ 닫기' : 'dev: 개별 작업(확장)',
      this.devExpand, () => {
        this.devExpand = !this.devExpand;
        if (this.devExpand && this.editMode) this.toggleEditMode();  // 좌표 편집 박스와 자리 충돌
        this.refresh();
      });
    if (!this.devExpand) return;

    // ── 확장 목록 — 전 섹션 × 작업 (클릭 = 그 지점으로 점프, 앞 단계 완료 처리) ──
    // 상태 텍스트(boardY+boardH+66) 아래에서 시작 — **고정 도마 rect 기준**
    //  ⚠ 구 fishY+fishH 기준은 90° 회전 시 548까지 밀려 세로 공간이 소멸 → 열이
    //    무한정 우측으로 흘러넘쳐 사이드바·HUD를 덮었다 (사용자 리포트 2026-08-06).
    const LX = 20, LY = this.boardY + this.boardH + 80, LW = 660, LH = PANEL_H - 36 - LY;
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x111317, 0.96); bg.fillRoundedRect(LX, LY, LW, LH, 6);
    bg.lineStyle(1.4, 0x4d5667, 0.7); bg.strokeRoundedRect(LX, LY, LW, LH, 6);
    this.uiC.add(bg);
    const head = this.scene.add.text(LX + 10, LY + 6,
      'dev 개별 작업 — 클릭 시 그 작업으로 점프 (앞 단계는 모두 완료 처리)', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#7fe6b0',
      });
    this.uiC.add(head);

    // 열 수 자동 결정 — **11개 섹션이 하나도 잘리지 않도록** 들어갈 때까지 열을 늘린다
    //  (구 고정 3열은 8~11번 섹션을 조용히 버렸다)
    const SEC_H = 11, TASK_H = 14, SEC_GAP = 3;
    const colTop = LY + 22;
    const colH = LY + LH - 4 - colTop;
    const needOf = (sec: typeof this.sections[number]): number =>
      SEC_H + sec.tasks.length * TASK_H + SEC_GAP;
    const fits = (n: number): boolean => {
      let col = 0, y = 0;
      for (const sec of this.sections) {
        const h = needOf(sec);
        if (y + h > colH) { col++; y = 0; }
        if (col >= n) return false;
        y += h;
      }
      return true;
    };
    let COLS = 3;
    while (COLS < 8 && !fits(COLS)) COLS++;   // 상한 8 — 상한 초과 렌더가 박스 밖으로 새지 않게
    const COLW = Math.floor((LW - 20) / COLS);
    let col = 0, y = colTop;
    this.sections.forEach((sec, si) => {
      const need = needOf(sec);
      if (y + need > colTop + colH) { col++; y = colTop; }
      const cx = LX + 10 + col * COLW;
      // 열이 좁아져도 줄바꿈으로 높이가 밀리지 않도록 한 줄 고정(말줄임)
      const secT = clampTextWidth(this.scene.add.text(cx, y, `${si + 1}. ${sec.label}`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#c8a060',
      }), COLW - 10);
      this.uiC.add(secT);
      y += SEC_H;
      sec.tasks.forEach((t) => {
        const doneMark = '';   // 188차 — ✔ 글리프 금지(§8-8). 완료는 흐린 색으로 구분한다
        const cur = this.sectionIdx === si && this.activeTaskId === t.id;
        const label = clampTextWidth(this.scene.add.text(cx + 6, y, `${doneMark}${t.label}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px',
          color: cur ? '#E5A93B' : this.doneTasks.has(t.id) ? '#687285' : '#F0ECE1',
        }), COLW - 18);
        const hit = this.scene.add.rectangle(cx + COLW / 2 - 4, y + 6, COLW - 12, TASK_H, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerover', () => label.setColor('#ffd257'));
        hit.on('pointerout', () => label.setColor(cur ? '#E5A93B' : this.doneTasks.has(t.id) ? '#687285' : '#F0ECE1'));
        hit.on('pointerdown', () => this.devJumpToTask(si, t.id));
        this.uiC.add([label, hit]);
        y += TASK_H;
      });
      y += SEC_GAP;
    });
  }

  /** dev 가이드 편집 토글 버튼 (사이드바 — 가이드 토글 우측) */
  private drawEditToggle(): void {
    const bx = 916, by = PANEL_H - 30, w = 150, h = 22;
    const g = this.scene.add.graphics();
    g.fillStyle(this.editMode ? 0x282d36 : 0x20232a, 0.96); g.fillRoundedRect(bx, by, w, h, 4);
    g.lineStyle(1.2, this.editMode ? 0xe5a93b : 0x546074, 0.9); g.strokeRoundedRect(bx, by, w, h, 4);
    const t = this.scene.add.text(bx + w / 2, by + h / 2, this.editMode ? '가이드선 편집 ON·[F9]' : 'dev: 가이드선 편집·[F9]', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: this.editMode ? '#F6D58A' : '#8D95A5',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(bx + w / 2, by + h / 2, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this.toggleEditMode());
    this.uiC.add([g, t, hit]);
  }

  // ═══════════════════════════════════════════════════
  // 가이드 루프 연출 + 액션 성공 연출 (2026-07-29 — 기본 2s, TUNING으로 조율)
  //  가이드 루프: 칼이 지나갈 길을 프리뷰 (경로 하이라이트 + 이동하는 칼)
  //  액션 연출:   조작 성공 시 프리미티브별 애니 (칼질 스윕/탭 파문/문지르기/박피 당김/세척)
  // ═══════════════════════════════════════════════════
  /**
   * 생선 로컬 정규화 → 화면 정규화 (도마 회전 적용).
   * 90°(시계) = 머리(x=0)가 위로 간다 → 화면 u = 1−y, v = x.
   */
  private rotNorm(x: number, y: number): [number, number] {
    switch (this.renderedRotation) {
      case 90: return [1 - y, x];
      case 180: return [1 - x, 1 - y];
      case 270: return [y, 1 - x];
      default: return [x, y];
    }
  }

  /** 화면 정규화 → 생선 로컬 정규화 (rotNorm 역변환 — 입력 판정용) */
  private unrotNorm(u: number, v: number): [number, number] {
    switch (this.renderedRotation) {
      case 90: return [v, 1 - u];
      case 180: return [1 - u, 1 - v];
      case 270: return [1 - v, u];
      default: return [u, v];
    }
  }

  /** 정규화(0~1) → 패널 로컬 px (회전 반영) */
  private toPanelPx(p: CutPoint): [number, number] {
    const [u, v] = this.rotNorm(p.x, p.y);
    const R = this.subjectRect;
    return [R.x + u * R.w, R.y + v * R.h];
  }

  /** 폴리라인 호길이 비례 보간 — t(0~1) 지점 좌표 + 진행 각 */
  private pathPointAt(path: CutPoint[], t: number): { x: number; y: number; ang: number } {
    const pts = path.map((p) => this.toPanelPx(p));
    if (pts.length < 2) return { x: pts[0]?.[0] ?? 0, y: pts[0]?.[1] ?? 0, ang: 0 };
    const lens: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(l); total += l;
    }
    let target = Math.max(0, Math.min(1, t)) * total;
    for (let i = 0; i < lens.length; i++) {
      if (target <= lens[i] || i === lens.length - 1) {
        const tt = lens[i] > 0 ? Math.min(1, target / lens[i]) : 0;
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        return { x: ax + (bx - ax) * tt, y: ay + (by - ay) * tt, ang: Math.atan2(by - ay, bx - ax) };
      }
      target -= lens[i];
    }
    const [lx, ly] = pts[pts.length - 1];
    return { x: lx, y: ly, ang: 0 };
  }

  /** 폴리라인을 호길이 t(0~1)까지만 스트로크 (lineStyle은 호출측이 설정) */
  /** 경로를 법선 방향으로 offsetPx 만큼 밀어 그린다 (장뜨기 벌어짐 궤적) */
  private strokePathOffset(g: Phaser.GameObjects.Graphics, path: CutPoint[], offsetPx: number): void {
    const pts = path.map((p) => this.toPanelPx(p));
    if (pts.length < 2) return;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;   // 법선
      g.lineBetween(ax + nx * offsetPx, ay + ny * offsetPx, bx + nx * offsetPx, by + ny * offsetPx);
    }
  }

  private strokePathPartial(g: Phaser.GameObjects.Graphics, path: CutPoint[], t: number): void {
    const pts = path.map((p) => this.toPanelPx(p));
    if (pts.length < 2) return;
    const lens: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(l); total += l;
    }
    let remain = Math.max(0, Math.min(1, t)) * total;
    for (let i = 0; i < lens.length && remain > 0; i++) {
      const frac = Math.min(1, lens[i] > 0 ? remain / lens[i] : 1);
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      g.lineBetween(ax, ay, ax + (bx - ax) * frac, ay + (by - ay) * frac);
      remain -= lens[i];
    }
  }

  /** 작은 회칼 글리프 — 칼끝이 진행 방향(ang), 블레이드+손잡이 */
  private drawKnifeGlyph(g: Phaser.GameObjects.Graphics, x: number, y: number, ang: number, alpha = 1): void {
    const c = Math.cos(ang), s = Math.sin(ang);
    const P = (dx: number, dy: number): [number, number] => [x + dx * c - dy * s, y + dx * s + dy * c];
    // 손잡이 (뒤쪽)
    const [h0x, h0y] = P(-5, -0.5);
    const [h1x, h1y] = P(-15, -0.5);
    g.lineStyle(4, 0x6a4a2c, alpha);
    g.lineBetween(h0x, h0y, h1x, h1y);
    // 블레이드 (앞쪽 삼각 — 칼끝 = 진행 방향)
    const [tipX, tipY] = P(15, 0.5);
    const [heelTX, heelTY] = P(-5, -3.6);
    const [heelBX, heelBY] = P(-5, 2.4);
    g.fillStyle(0xe8f0f6, alpha);
    g.fillTriangle(tipX, tipY, heelTX, heelTY, heelBX, heelBY);
    g.lineStyle(1, 0x9aa8b4, alpha * 0.9);
    g.lineBetween(heelTX, heelTY, tipX, tipY);
  }

  private stopGuideAnim(): void {
    this.guideAnimTween?.remove();
    this.guideAnimTween = undefined;
    this.guideAnimG?.clear();
  }

  /** 시트 스타일 주황 화살표 (굵은 샤프트+삼각 헤드 — 가이드 시트와 동일 시각 언어) */
  private drawSheetArrow(g: Phaser.GameObjects.Graphics, x: number, y: number, ang: number, len: number, alpha: number): void {
    const c = Math.cos(ang), s = Math.sin(ang);
    const P = (dx: number, dy: number): Phaser.Geom.Point =>
      new Phaser.Geom.Point(x + dx * c - dy * s, y + dx * s + dy * c);
    const half = len / 2;
    g.fillStyle(0xe0592c, alpha);
    // 샤프트 (회전 사각)
    g.fillPoints([P(-half, -3.4), P(half - 13, -3.4), P(half - 13, 3.4), P(-half, 3.4)], true);
    // 헤드 (삼각)
    const tip = P(half, 0), h1 = P(half - 14, -9.5), h2 = P(half - 14, 9.5);
    g.fillTriangle(tip.x, tip.y, h1.x, h1.y, h2.x, h2.y);
  }

  /**
   * 유도 연출 루프 — **원물 주변**에서 진행 방향을 안내 (원물 위 방향선/칼 금지.
   * 사용자 지시 2026-07-29). 시트 스타일 주황 화살표가 원물 밖(경로에 가까운 가장자리)
   * 에서 진행 방향으로 슬라이드하며 반복. 시메(tap)만 목표점 맥동 링 유지.
   */
  private startGuideAnim(): void {
    this.stopGuideAnim();
    if (this.guideOff) return;   // 가이드 꺼짐 — 외곽 화살표 큐 정지 (유도선은 drawGuide가 유지)
    if (this.done || this.process.finished || this.flipping || this.knifeLocked() || this.awaitingSelect) return;
    const stage = this.process.stage;
    if (!stage || !this.process.canAct()) return;
    const g = this.guideAnimG;
    let drawFn: ((t: number) => void) | null = null;

    // 원물 밖 화살표 배치 — 경로 중심/방향에서 가장 가까운 바깥 가장자리 산출
    const arrowCueFor = (path: CutPoint[]): { ax: number; ay: number; ang: number } => {
      const pts = path.map((p) => this.toPanelPx(p));
      const p0 = pts[0], p1 = pts[pts.length - 1];
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      const ang = Math.atan2(dy, dx);
      const midX = (p0[0] + p1[0]) / 2, midY = (p0[1] + p1[1]) / 2;
      if (Math.abs(dx) >= Math.abs(dy)) {
        // 수평 컷 — 경로가 몸 위쪽이면 원물 위, 아래쪽이면 원물 아래
        const above = midY < this.fishY + this.fishH / 2;
        return { ax: midX, ay: above ? this.fishY - 16 : this.fishY + this.fishH + 16, ang };
      }
      // 수직 컷(방혈/꼬리 홈 등) — 경로 쪽 좌/우 바깥
      const leftSide = midX < this.fishX + this.fishW / 2;
      return { ax: leftSide ? this.fishX - 20 : this.fishX + this.fishW + 20, ay: midY, ang };
    };

    const arrowLoop = (cue: { ax: number; ay: number; ang: number }): ((t: number) => void) => (t) => {
      g.clear();
      // 진행 방향 슬라이드(0~85%) + 페이드아웃(85~100%) 루프
      const move = (t < 0.85 ? t / 0.85 : 1) * 30 - 15;
      const alpha = t < 0.85 ? 0.95 : 0.95 * (1 - (t - 0.85) / 0.15);
      this.drawSheetArrow(g, cue.ax + Math.cos(cue.ang) * move, cue.ay + Math.sin(cue.ang) * move, cue.ang, 46, alpha);
    };

    if (primitiveInput(stage.primitive) === 'path' && stage.cut) {
      // 다중 유도선이면 **아직 안 그은 첫 선**으로 화살표 큐를 맞춘다 (지느러미 3곳)
      const multi = stage.cut.guidePaths;
      const target = multi?.length
        ? (multi.find((_, i) => !this.process.donePathIndices.has(i)) ?? multi[0])
        : stage.cut.guidePath;
      drawFn = arrowLoop(arrowCueFor(target));
    } else if (stage.primitive === 'tap' && stage.tapPoint) {
      // 시메 — 목표점 맥동 링 (탭 좌표 자체가 게임플레이 — 선/칼 아님)
      const [tx, ty] = this.toPanelPx(stage.tapPoint);
      drawFn = (t) => {
        g.clear();
        g.lineStyle(2.5, cv(0xff5a4a), 0.9 * (1 - t));
        g.strokeCircle(tx, ty, 5 + t * 22);
        g.fillStyle(cv(0xff5a4a), 0.9);
        g.fillCircle(tx, ty, 3.2);
        if (shapeCuesOn()) { g.lineStyle(1, 0xffffff, 0.95); g.strokeCircle(tx, ty, 6); }
      };
    } else if (primitiveInput(stage.primitive) === 'fill') {
      // 문지르기 — 실제 스윕 경로의 시작→끝 방향으로 원물 밖 화살표 (지그재그 비늘치기 포함)
      drawFn = arrowLoop(arrowCueFor(this.sweepPathFor(stage)));
    } else if (stage.primitive === 'peel') {
      // 박피 — 슬랩 위쪽 바깥에서 좌향 당김 화살표
      drawFn = arrowLoop({ ax: this.fishX + this.fishW / 2, ay: this.fishY + this.fishH * 0.12, ang: Math.PI });
    }
    if (!drawFn) return;   // wash 등 — 루프 연출 없음 (버튼이 인터페이스)
    const fn = drawFn;
    this.guideAnimTween = this.scene.tweens.addCounter({
      from: 0, to: 1, duration: Math.max(400, TUNING.butchery.guideAnimMs),
      repeat: -1, repeatDelay: 260,
      onUpdate: (tw) => fn(tw.getValue() ?? 0),
    });
  }

  private stopActionAnim(): void {
    this.actionTween?.remove();
    this.actionTween = undefined;
    this.actionAnimG?.clear();
    this.actionAnim = false;
  }

  /** 미뤄둔 완료 처리(작업/섹션 전환·부산물 팝업) 실행 — 연출/뒤집기 onComplete에서 호출 */
  private runPendingAfterAction(): void {
    const fn = this.pendingAfterAction;
    this.pendingAfterAction = null;
    if (fn) fn();
  }

  /**
   * 조작 성공 액션 연출 — 프리미티브별 애니 (입력 차단, actionAnimMs).
   * 완료 시 가이드 루프 재시작. 방향 전환(플립)이 이어질 때는 호출측이 스킵.
   */
  private playActionAnim(
    stage: {
      primitive: ButcheryPrimitive; cut?: { guidePath: CutPoint[] };
      tapPoint?: CutPoint; sweepPath?: CutPoint[]; id?: string;
    } | null,
    pathOverride?: CutPoint[],
  ): void {
    if (!stage || !this.scene) return;
    this.stopActionAnim();
    this.stopGuideAnim();
    const g = this.actionAnimG;
    this.actionAnim = true;
    let drawFn: (t: number) => void;

    // ── 두족류 연출 프레임 — 연출 동안 도마 그림이 실사 프레임으로 진행한다
    //    (내장 뽑기 = 2프레임 lift1→lift2 · 껍질/날개 뜯기 완료 = 뜯어낸 결과 프레임 1장).
    //    doRefresh(연출 완료)가 오버라이드를 해제하고 다음 상태를 그린다.
    const CEPH_ANIM_FRAMES: Record<string, string[]> = {
      // 내장 2분할(094차) — 각 단계 완료 = 해당 뽑기 실사(미러)로 전환 (구 2프레임 연결 폐기)
      ceph_viscera_pull_1: ['squid_viscera_lift1'],
      ceph_viscera_pull_2: ['squid_viscera_lift2'],
      ceph_flip_skin: ['squid_skin_lift'],      // 껍질이 살짝 들리며 손잡이가 되는 연출 (093차)
      // 껍질 가로 4단계(095차) — 각 단계 완료 = 다음 사진 ("조금씩 드래깅해서 다음 사진으로")
      ceph_skin_peel_1: ['squid_peel1'],
      ceph_skin_peel_2: ['squid_peel2'],
      ceph_skin_peel_3: ['squid_peel3'],
      ceph_skin_peel_4: ['squid_skin_grip'],
      ceph_skin_finish: ['squid_skin_pull'],    // 4.2 원본 — "드래그 하고 나서 4.2가 나오도록" (095차)
      ceph_finskin_off_1: ['squid_fin_tear'],   // 날개+껍질이 뜯겨 나온 실사
      ceph_finskin_off_2: ['squid_fin_tear_m'],
      // 날개살 분리(095차) — 드래그 **후** 전환 이미지 표시 (라이브 전환 폐기)
      ceph_fin_off_1: ['squid_fin1'],
      ceph_fin_off_2: ['squid_fin2'],
    };
    const cephFrames: string[] | null =
      (this.process.cephalopod && stage.id && CEPH_ANIM_FRAMES[stage.id]) || null;
    // 연출 중 표시 스테이지 고정 — advance()가 먼저 실행돼 있어, 고정하지 않으면 도마 분기
    // (3분할 조각 등)가 연출이 끝나기 전에 다음 스테이지 뷰로 넘어간다 (096차).
    if (this.process.cephalopod && stage.id) this.cephAnimStageId = stage.id;
    /**
     * 결과 이미지 전환 시점 (096차) — **연출(스윕)이 끝난 뒤**에만 프레임을 바꾼다.
     * 구 구현은 연출 시작(t=0)에 전환해 "가이드 연출이 지나가는 중인데 에셋이 바뀌는" 문제
     * (사용자 리포트 — 53차 "연출이 끝나기 전 다음 상태 금지" 규칙 재적용).
     * 그 전에는 아무것도 다시 그리지 않아 직전 화면(옛 스테이지 그림)이 유지된다.
     */
    const CEPH_SWITCH_T = 0.7;
    let cephSwitched = false;
    const cephFrameAt = (t: number): void => {
      if (!cephFrames || cephSwitched || t < CEPH_SWITCH_T) return;
      cephSwitched = true;
      this.cephAnimOverride = cephFrames[cephFrames.length - 1];
      this.drawFish();                      // 도마 그림만 경량 재드로우 (doRefresh 아님)
    };

    if (primitiveInput(stage.primitive) === 'path') {
      // 다중 유도선(지느러미 3곳)은 **방금 그은 그 선**을 따라 칼이 지나가야 한다
      // (구 구현은 항상 guidePath = 1번 선만 연출 — 사용자 리포트 2026-07-30).
      const path = pathOverride ?? stage.cut?.guidePath ?? [{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }];
      // 잡아 뜯는 계열(내장 분리·연골 뽑기·들추기)은 **칼이 아니다** — 칼 글리프·절개 스파크 대신
      // 손으로 잡고 당기는 연출 (사용자 지시 2026-08-11 "칼로 절삭하는 행위가 아님").
      const isPull = stage.primitive === 'drag_out' || stage.primitive === 'lift_flap';
      // 장뜨기 = 칼이 지나간 뒤 절개면이 **벌어지는** 연출 (사용자 지시 2026-07-30)
      const openTo = this.filletOpenPending;
      this.filletOpenPending = null;
      let openApplied = false;
      const headSplit = stage.id === 'ceph_head_split';
      // 전반 = 스윕 연출 / 후반 = 결과(프레임 전환·벌어짐·조각 밀림) — 096차 규칙 재적용
      const SWEEP_T = openTo ? 0.5 : (cephFrames || headSplit) ? CEPH_SWITCH_T : 1;
      drawFn = (t) => {
        g.clear();
        if (cephFrames) cephFrameAt(t);   // 결과 프레임 — 스윕이 끝난 뒤(0.7)에만 전환
        // 3분할 조각 밀림 — 스윕 종료 후 방금 그은 선의 조각이 옆으로 밀린다 (096차)
        if (headSplit && this.headSplitAnim && t >= SWEEP_T) {
          const u = Math.min(1, (t - SWEEP_T) / (1 - SWEEP_T));
          if (u >= this.headSplitAnim.t + 0.08 || (u >= 1 && this.headSplitAnim.t < 1)) {
            this.headSplitAnim.t = u;
            this.drawFish();
          }
        }
        const st = Math.min(1, t / SWEEP_T);
        if (isPull) {
          // 지나간 자리 = 뜯겨 나온 흔적 (여열 글로우 없음)
          g.lineStyle(4, 0xd8ecf8, 0.4);
          this.strokePathPartial(g, path, st);
        } else {
          // 지나간 자리 = 밝은 절개선 + 여열 글로우
          g.lineStyle(6, 0xff8a5a, 0.22);
          this.strokePathPartial(g, path, st);
          g.lineStyle(3.2, 0xffffff, 0.9);
          this.strokePathPartial(g, path, st);
        }
        const p = this.pathPointAt(path, st);
        if (st < 1 && isPull) {
          // 잡은 손(그립 링) + 당김 방향 뒤로 끌려 나오는 잔선
          g.lineStyle(2.4, 0xffffff, 0.9);
          g.strokeCircle(p.x, p.y, 7.5);
          g.fillStyle(0xffd9c8, 0.95);
          g.fillCircle(p.x, p.y, 3.4);
          for (let k = 1; k <= 3; k++) {
            const bx = p.x - Math.cos(p.ang) * k * 8, by = p.y - Math.sin(p.ang) * k * 8;
            g.lineStyle(1.6, 0xe8eef4, Math.max(0, 0.55 - k * 0.14));
            g.lineBetween(bx - 4, by - 2, bx + 4, by + 2);
          }
        } else if (st < 1) {
          this.drawKnifeGlyph(g, p.x, p.y, p.ang, 1);
          for (let k = 0; k < 4; k++) {            // 스파크
            const a = t * 20 + k * 1.7;
            g.fillStyle(0xffe28a, 0.7 * (1 - t));
            g.fillCircle(p.x + Math.cos(a) * 9, p.y + Math.sin(a) * 9, 1.6);
          }
        }
        if (!openTo) return;
        // 후반 — 스프라이트를 벌어진 단계로 교체하고, 절개선 양쪽이 밀려나며 열리는 궤적
        if (!openApplied && t >= SWEEP_T) {
          openApplied = true;
          this.filletOpen = openTo;
          this.drawFish();
        }
        const u = Math.max(0, (t - SWEEP_T) / (1 - SWEEP_T));
        const lift = u * (openTo.state >= 3 ? 16 : openTo.state === 2 ? 8 : 4);
        for (const s of [-1, 1]) {
          g.lineStyle(2.4, s < 0 ? 0xffd9c8 : 0xe8b0a4, 0.55 * (1 - u * 0.5));
          this.strokePathOffset(g, path, s * lift);
        }
      };
    } else if (stage.primitive === 'tap') {
      const [tx, ty] = this.toPanelPx(stage.tapPoint ?? { x: 0.16, y: 0.38 });
      // 껍질 들추기 — 확산 링 연출이 끝나갈 때(0.7) 손잡이 플랩 프레임(squid_skin_lift)으로 전환
      drawFn = (t) => {
        g.clear();
        if (cephFrames) cephFrameAt(t);
        for (let k = 0; k < 3; k++) {
          const tt = Math.max(0, Math.min(1, t * 1.6 - k * 0.22));
          if (tt <= 0) continue;
          g.lineStyle(2.4, cv(0xff5a4a), 0.9 * (1 - tt));
          g.strokeCircle(tx, ty, 5 + tt * 30);
        }
        g.fillStyle(0xffffff, Math.max(0, 0.9 - t * 1.4));
        g.fillCircle(tx, ty, 4);
      };
    } else if (primitiveInput(stage.primitive) === 'fill') {
      // 마무리 스와이프 — **지정된 스윕 경로를 그대로 따라간다**(구 구현은 고정 수평선 3줄이라
      // 실제 문지른 방향과 어긋났다 — 사용자 리포트 "비늘 애니 방향이 맞지 않음").
      // 비늘/부스러기는 칼이 **진행하는 쪽 앞으로** 튄다 (날에 밀려 나가는 방향).
      const sweep = pathOverride ?? [{ x: 0.82, y: 0.5 }, { x: 0.22, y: 0.5 }];
      drawFn = (t) => {
        g.clear();
        g.lineStyle(5, 0xd8ecf8, 0.28);
        this.strokePathPartial(g, sweep, t);
        const p = this.pathPointAt(sweep, t);
        this.drawKnifeGlyph(g, p.x, p.y, p.ang, 1);
        // 진행 방향(ang) 앞쪽으로 부스러기 분사 — 좌우로 퍼지며 낙하
        for (let k = 0; k < 7; k++) {
          const spread = (k / 6 - 0.5) * 1.15;
          const dist = 8 + ((k * 13) % 17) + t * 10;
          const bx = p.x + Math.cos(p.ang + spread) * dist;
          const by = p.y + Math.sin(p.ang + spread) * dist - 4 + t * 6;
          g.fillStyle(k % 2 === 0 ? 0xeaf6ff : 0xbfd8e8, 0.85 * (1 - t * 0.7));
          g.fillCircle(bx, by, 1.3 + (k % 3) * 0.4);
        }
      };
    } else if (stage.primitive === 'peel') {
      // 껍질 뜯기 — **스테이지 스윕 경로**를 그대로 따라간다 (구: 수평선 하드코딩이라
      // 대각 스윕(뜯기 ② 아래로)과 어긋났다). 'peel' 프리미티브는 두족류 전용(손으로 뜯는
      // 동작)이라 칼 글리프 대신 그립 링 + 껍질 스트립 잔상 (091차).
      const path: CutPoint[] = stage.sweepPath && stage.sweepPath.length >= 2
        ? stage.sweepPath : [{ x: 0.72, y: 0.52 }, { x: 0.24, y: 0.52 }];
      // 전반(0~0.7) = 스윕·그립 연출 (옛 그림 위) / 후반 = 결과 프레임 전환 (096차)
      const SWEEP_T = cephFrames ? CEPH_SWITCH_T : 1;
      drawFn = (t) => {
        g.clear();
        if (cephFrames) cephFrameAt(t);
        const st = Math.min(1, t / SWEEP_T);
        g.lineStyle(3, 0x7fe6b0, 0.65);
        this.strokePathPartial(g, path, st);
        if (st < 1) {
          const p = this.pathPointAt(path, st);
          // 잡은 손(그립 링)
          g.lineStyle(2.4, 0xffffff, 0.9);
          g.strokeCircle(p.x, p.y, 7.5);
          g.fillStyle(0xffd9c8, 0.95);
          g.fillCircle(p.x, p.y, 3.4);
          // 벗겨져 딸려오는 껍질 스트립 — 진행 방향 뒤로 늘어짐
          const stripLen = Math.min(this.fishW, this.fishH) * 0.4 * st;
          g.lineStyle(7, 0x5a6a76, 0.85);
          g.lineBetween(p.x, p.y, p.x - Math.cos(p.ang) * stripLen, p.y - Math.sin(p.ang) * stripLen);
        }
      };
    } else {
      // wash — 물방울 낙하 + 푸른 세척광
      drawFn = (t) => {
        g.clear();
        g.fillStyle(0x66b8ff, 0.10 * (1 - Math.abs(t * 2 - 1)));
        g.fillRoundedRect(this.fishX, this.fishY, this.fishW, this.fishH, 12);
        for (let k = 0; k < 10; k++) {
          const dx = this.fishX + ((k * 61) % this.fishW);
          const dy = this.fishY - 8 + ((t * 1.3 + k * 0.1) % 1) * (this.fishH + 16);
          g.fillStyle(0x9fd0ff, 0.8);
          g.fillCircle(dx, dy, 1.8);
        }
      };
    }

    this.actionTween = this.scene.tweens.addCounter({
      from: 0, to: 1, duration: Math.max(300, TUNING.butchery.actionAnimMs),
      onUpdate: (tw) => drawFn(tw.getValue() ?? 0),
      onComplete: () => {
        this.stopActionAnim();
        // **연출이 다 끝난 뒤에만** 스프라이트·사이드바를 다음 상태로 전환한다 (사용자 지시
        //  2026-07-30 — "다음 단계로 넘어가기 전에 연출이 끝나야 한다"). doRefresh가 스프라이트
        //  갱신 + 가이드 루프 재시작을 담당. 연출 중엔 pre-cut 스프라이트가 그대로 유지된다.
        this.filletOpen = null;
        this.doRefresh();
        this.runPendingAfterAction();   // 미뤄둔 작업/섹션 완료 처리(전환·팝업) 실행
      },
    });
  }

  /** 우측 사이드바 — 진행/안내/방향·세척 버튼/필렛 카운트 */
  private drawSidebar(): void {
    const sx = 700;
    const stage = this.process.stage;

    const mkText = (x: number, y: number, text: string, size: number, color: string, bold = false): Phaser.GameObjects.Text => {
      const t = this.scene.add.text(x, y, text, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${size}px`, color,
        fontStyle: bold ? 'bold' : 'normal', wordWrap: { width: PANEL_W - sx - 40 },
      });
      this.uiC.add(t);
      return t;
    };

    // 진행도 — 섹션 n/N + 현재 스테이지 (자유 손질 개편)
    const sec = this.section;
    mkText(sx, this.contentTop + 16,
      this.process.finished
        ? '손질 완료!'
        : `섹션 ${this.sectionIdx + 1} / ${this.sections.length} — ${sec.label}`,
      15, '#ffe28a', true);

    if (!this.process.finished && stage) {
      mkText(sx, this.contentTop + 42,
        this.awaitingSelect ? '우측 상단 작업 목록에서 다음 작업을 선택하세요' : stage.guide,
        12, this.awaitingSelect ? '#ffd257' : '#F0ECE1');

      // 방향 게이트 상태
      const ok = this.process.canAct();
      mkText(sx, this.contentTop + 100,
        ok ? `방향 OK — ${this.orientLabel(this.process.orientation)}`
          : `${this.orientLabel(stage.orientation)} 방향으로 — 좌우(F)/상하(V) 뒤집기`,
        12, ok ? '#7fe6b0' : '#ff9a6a', true);

      if (ok) {
        // 반복/진행 표시 — 다중 유도선은 '남은 절단선 n / N곳'으로 표기 (지느러미 등·뒷·가슴)
        const nLines = stage.cut?.guidePaths?.length ?? 0;
        if (primitiveInput(stage.primitive) === 'path' && nLines > 1 && stage.cut?.ordered) {
          // 328 — 순서가 있는 선(지아이뼈 위 → 아래)은 칼집 수로 적는다
          mkText(sx, this.contentTop + 124, `남은 칼집: ${this.process.currentStrokesLeft}회`, 11, '#BABFC9');
        } else if (primitiveInput(stage.primitive) === 'path' && nLines > 1) {
          mkText(sx, this.contentTop + 124,
            `남은 절단선: ${this.process.currentStrokesLeft} / ${nLines}곳 (순서 자유)`, 11, '#BABFC9');
        } else if (primitiveInput(stage.primitive) === 'path' && this.process.currentStrokesLeft > 1) {
          mkText(sx, this.contentTop + 124, `남은 칼집: ${this.process.currentStrokesLeft}회`, 11, '#BABFC9');
        }
        if (stage.primitive === 'peel') {
          mkText(sx, this.contentTop + 124, `남은 장: ${this.process.currentPullsLeft}`, 11, '#BABFC9');
        }
      }

      // ── 수동 뒤집기 버튼 2종 (자동 뒤집기 폐지 — 상하/좌우 분리. FLESH_UP=필렛 뷰는 비활성) ──
      //  ⚠ 두족류는 버튼 없음 — 뷰 전이(개복→펼침→껍질면→살코기면)가 **공정 자체**라
      //    스테이지 진행에 딸려간다. 뒤집기로 도달할 수 있는 자세가 아니다 (§2.2).
      const filletView = this.process.orientation === 'FLESH_UP';
      const flipDefs: { label: string; act: () => void }[] = this.fixedView ? [] : [
        { label: '좌우 뒤집기 (F)', act: () => this.doFlipLR() },
        { label: '상하 뒤집기 (V)', act: () => this.doFlipUD() },
        // 회전은 뒤집기와 **독립 축** — 넙치류 지느러미쪽 칼길·포 뜨기는 세로로 세워서 한다
        { label: '↻ 90° 회전 (R)', act: () => this.doRotate(1) },
        { label: '↺ 90° 회전 (Shift+R)', act: () => this.doRotate(-1) },
      ];
      // 2×2 그리드 — 4버튼을 한 줄로 두면 사이드바 폭(160×4+간격)을 넘는다
      flipDefs.forEach((fd, i) => {
        const isRotate = i >= 2;
        // 회전은 필렛 뷰에서도 가능 (뒤집기와 독립 축이라 살 위 상태에서도 세워 놓을 수 있다)
        const dim = filletView && !isRotate;
        const bx = sx + (i % 2) * 170;
        const by = this.contentTop + 160 + Math.floor(i / 2) * 40;
        const bg = this.scene.add.graphics();
        bg.fillStyle(dim ? 0x15171b : (isRotate ? 0x175f4a : 0x3e4553), 0.95);
        bg.fillRoundedRect(bx, by, 160, 34, 4);
        bg.lineStyle(1.5, dim ? 0x313641 : (isRotate ? 0x5fe0a8 : 0xe5a93b), 0.95);
        bg.strokeRoundedRect(bx, by, 160, 34, 4);
        const t = this.scene.add.text(bx + 80, by + 17, fd.label, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px',
          color: dim ? '#4E5564' : (isRotate ? '#aef2d4' : '#F6D58A'), fontStyle: 'bold',
        }).setOrigin(0.5);
        if (!dim) {
          const hit = this.scene.add.rectangle(bx + 80, by + 17, 160, 34, 0xffffff, 0.001)
            .setInteractive({ useHandCursor: true });
          hit.on('pointerdown', fd.act);
          this.uiC.add(hit);
        }
        this.uiC.add([bg, t]);
      });
      // 현재 배치 상태 표기 — 요구 회전과 어긋나면 강조
      if (this.isEel) {
        mkText(sx, this.contentTop + 168, this.doneStages.has('eel_spread') ? '뷰: 펼친 살 (껍질이 도마에)' : '뷰: 도마에 눕힌 그대로', 11, '#7fd8c0');
        mkText(sx, this.contentTop + 188, '송곳에 박은 그대로 — 뒤집기 없음', 10, '#697285');
      } else if (this.process.cephalopod) {
        mkText(sx, this.contentTop + 168, `뷰: ${this.orientLabel(this.renderedOrientation)}`, 11, '#7fd8c0');
        mkText(sx, this.contentTop + 188, '공정에 따라 자동 전환됩니다 (뒤집기 없음)', 10, '#697285');
      } else {
        const rotWant = this.process.stage?.rotationRequired ?? 0;
        const rotOk = this.process.rotation === rotWant;
        mkText(sx, this.contentTop + 240,
          rotOk ? `배치: ${this.rotLabel(this.process.rotation)}`
            : `배치 필요: ${this.rotLabel(rotWant)} — ${rotWant === 270 ? 'Shift+R' : 'R'}로 회전`,
          11, rotOk ? '#949CAB' : '#ffd257', !rotOk);
      }
      if (filletView) {
        // 328 — 회전 단추 둘째 줄(+200 ~ +234) 뒤에 깔려 있던 글을 「배치」 줄 아래로
        mkText(sx, this.contentTop + 258, '필렛 뷰 — 뒤집기 없음 (살 위)', 10, '#697285');
      }

      // 버튼형 스테이지 — 세척/얼음물 + 두족류 `result`(결과 확인, 조작 없음 §0.5.4)
      if (primitiveInput(stage.primitive) === 'button') {
        const by = this.contentTop + 292;
        const label = stage.primitive === 'result' ? '확인'
          : stage.id === 'bleed_ice' ? '얼음물에 담그기' : '물로 세척하기';
        const bg = this.scene.add.graphics();
        bg.fillStyle(0x313641, 0.98);
        bg.fillRoundedRect(sx, by, 200, 40, 6);
        bg.lineStyle(2, 0xc9973f, 1);
        bg.strokeRoundedRect(sx, by, 200, 40, 6);
        const t = this.scene.add.text(sx + 100, by + 20, label, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#F6D58A', fontStyle: 'bold',
        }).setOrigin(0.5);
        const hit = this.scene.add.rectangle(sx + 100, by + 20, 200, 40, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => {
          if (this.process.submitWash()) {
            this.washCount++;
            playSfx(stage.id === 'bleed_ice' ? 'cooler_in' : 'rinse');
            this.flash(stage.id === 'bleed_ice' ? '방혈 완료 — 선도 보너스!' : '깨끗이 씻었습니다', true);
            this.refresh();
            this.onStageComplete(stage.id, 1);
          }
        });
        this.uiC.add([bg, t, hit]);
      }

      // 통마리 유도 — 회칼 미보유(막칼 폴백) 또는 체장 미달(회뜨기 비효율) 시 선택지 제공
      const noKnifeSoft = !this.knife && this.isFilletingStage() && !this.knifeLocked();
      const undersizedSoft = this.isUndersized() && this.isFilletingStage();
      if (noKnifeSoft || undersizedSoft) {
        const warn = noKnifeSoft ? '회칼 없음 — 막칼로 손질 중 (수율·등급 저하)'
          : `체장 미달 (${this.source.lengthCm}cm < ${this.process.profile.minFilletLengthCm}cm) — 회뜨기 비효율`;
        mkText(sx, this.contentTop + 292, warn, 11, '#ffb454', true);
        const by = this.contentTop + 314;
        const bg = this.scene.add.graphics();
        bg.fillStyle(0x2a2214, 0.96);
        bg.fillRoundedRect(sx, by, 200, 30, 5);
        bg.lineStyle(1.5, 0xffb454, 0.9);
        bg.strokeRoundedRect(sx, by, 200, 30, 5);
        const t = this.scene.add.text(sx + 100, by + 15, '통마리로 마무리', {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffd9a0',
        }).setOrigin(0.5);
        const hit = this.scene.add.rectangle(sx + 100, by + 15, 200, 30, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => this.finishWhole());
        this.uiC.add([bg, t, hit]);
      }
    }

    // 필렛/상태 요약
    mkText(sx, PANEL_H - 120,
      `${this.isLoin ? '덩어리' : '필렛'} ${this.process.filletsDone} / ${this.process.profile.filletCount}`
      + `   시메 ${this.process.ikejimeDone ? 'O' : 'X'} · 방혈 ${this.process.bledDone ? 'O' : 'X'} · 세척 ${this.washCount}회`,
      12, '#BABFC9');
    mkText(sx, PANEL_H - 96,
      this.isLoin ? '4덩어리 해체 (등살 2 · 뱃살 2 + 중골)'
        : this.process.profile.bodyShape === 'flat' ? '광어 5장뜨기 (4필렛 + 중골)' : '삼면뜨기 (양살 2필렛 + 중골)',
      11, '#868FA0');
    // 손질 스킬 레벨 + XP 진행 (상시 표시 — 상한 Lv.20)
    const fl = GameState.skills.filleting;
    const skillLine = fl.level >= 20
      ? '손질 스킬 Lv.20 (MAX)'
      : `손질 스킬 Lv.${fl.level}  ·  ${fl.xp} / ${(fl.level + 1) * 100} XP`;
    mkText(sx, PANEL_H - 74, skillLine, 11, '#ffd257');
    // 188차 — 키 안내 줄('키: F/Space 좌우 · V 상하 · R 회전…')은 지웠다. 첫 손질 가이드가 직접 해 보게 한다.

    // 가이드 켜기/끄기 토글 (전 어종 — 끄더라도 유도선은 항상 표시)
    this.drawGuideToggle();
    if (import.meta.env.DEV) {
      this.drawEditToggle();   // dev — 가이드선 편집 토글
      this.drawDevNav();       // dev — 섹션 건너뛰기 / 개별 작업 점프 (좌측 하단)
    }

    // 삼면뜨기 픽셀 가이드 슬롯 (돔류 — 현재 스테이지의 가이드 컷 + 전체 시트 버튼)
    this.drawGuideSlot();

    // 작업 선택 목록 (도마 우측 상단 — 섹션별 작업 유형 + 완료 도장)
    this.drawTaskPanel();
  }

  /**
   * 작업 선택 목록 — 도마 우측 상단 (자유 손질 개편). 현재 섹션의 작업들을 표시하고,
   * anyOrder 섹션은 클릭으로 직접 선택. 완료 작업은 '완료됨 (정확도 %)' 도장.
   */
  private drawTaskPanel(): void {
    if (this.done || this.process.finished) return;
    const sec = this.section;
    const rowH = 26;
    // 작업 4개 이상 = 다열 그리드 (사용자 지시 2026-08-05/13 — 세로 스택이 도마 프레임을
    //  침범하지 않게 **최대 3행**으로 열을 늘린다. 광어 배쪽 4작업 = 2×2 · 오징어 껍질 7작업 = 3×3).
    //  ⚠ 하단 한계: 도마 프레임 상단(boardY−26 = 164) — rows 3·H 110·py≈38 → 하단 148 ≤ 164.
    const cols = sec.tasks.length <= 3 ? 1 : sec.tasks.length <= 6 ? 2 : 3;
    const colW = cols === 3 ? 200 : 216;   // 3열은 패널 좌측 경계(x≥0) 안에 들도록 축소
    const W = cols * colW + 6;
    const rows = Math.ceil(sec.tasks.length / cols);
    const px = this.boardX + this.boardW - W + 10;   // 고정 도마 rect 기준 (회전과 무관)
    const py = this.contentTop + 6;
    const H = 26 + rows * rowH + 6;

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x16181d, 0.94);
    bg.fillRoundedRect(px, py, W, H, 6);
    bg.lineStyle(1.5, this.awaitingSelect ? 0xffd257 : 0x4d5667, 0.95);
    bg.strokeRoundedRect(px, py, W, H, 6);
    const hdr = this.scene.add.text(px + 8, py + 6, `${sec.label}${sec.anyOrder ? ' — 작업 선택' : ''}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffe28a', fontStyle: 'bold',
    });
    if (hdr.width > W - 16) hdr.setScale((W - 16) / hdr.width);
    this.uiC.add([bg, hdr]);

    sec.tasks.forEach((task, i) => {
      const rx = px + 6 + (i % cols) * colW;             // 행 우선 배치 (좌→우, 위→아래)
      const ry = py + 26 + Math.floor(i / cols) * rowH;
      const done = this.taskDone(task.id);
      const active = this.activeTaskId === task.id;
      const selectable = !done && sec.anyOrder && this.awaitingSelect;

      // 진행 중 작업의 하위 스테이지 진행도 (예: 머리 제거 = 앞면/뒷면 2스테이지)
      const stepTotal = task.stageIds.length;
      const stepDone = task.stageIds.filter((id) => this.doneStages.has(id)).length;

      const rg = this.scene.add.graphics();
      rg.fillStyle(done ? 0x0d2a1a : active ? 0x3e4553 : 0x191c22, done ? 0.6 : 0.95);
      rg.fillRoundedRect(rx, ry, colW - 12, rowH - 4, 4);
      rg.lineStyle(1.2, done ? 0x2e7a58 : active ? 0xe5a93b : selectable ? 0xffd257 : 0x343a45, done ? 0.6 : 0.9);
      rg.strokeRoundedRect(rx, ry, colW - 12, rowH - 4, 4);
      const label = done
        ? `${task.label} — 완료됨 (${this.doneTasks.get(task.id)}%)`
        : active
          ? `▶ ${task.label}${stepTotal > 1 ? ` (${stepDone + 1}/${stepTotal})` : ''}`
          : task.label;
      const t = this.scene.add.text(rx + 6, ry + (rowH - 4) / 2, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px',
        color: done ? '#5f8f78' : active ? '#F6D58A' : selectable ? '#ffd257' : '#9CA3B2',
        fontStyle: done || active ? 'bold' : 'normal',
      }).setOrigin(0, 0.5);
      if (t.width > colW - 24) t.setScale((colW - 24) / t.width);
      // 완료 작업 = 딤 처리 (도장만 남기고 흐리게)
      if (done) { rg.setAlpha(0.55); t.setAlpha(0.75); }
      this.uiC.add([rg, t]);

      if (selectable) {
        const hit = this.scene.add.rectangle(rx + (colW - 12) / 2, ry + (rowH - 4) / 2, colW - 12, rowH - 4, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => this.selectTask(task.id));
        this.uiC.add(hit);
      }
    });
  }

  /**
   * 가이드 켜기/끄기 토글 버튼 (사이드바 하단) — 팝업 일러스트·외곽 화살표 큐·캡션을 on/off.
   * **유도선(drawGuide)은 이 토글과 무관하게 항상 표시.** 전 어종 공통(guideSpeciesOk 무관).
   */
  private drawGuideToggle(): void {
    const sx = 700;
    const by = PANEL_H - 30;
    const w = 210, h = 22;
    const on = !this.guideOff;
    const g = this.scene.add.graphics();
    g.fillStyle(on ? 0x143a2a : 0x2a2214, 0.96);
    g.fillRoundedRect(sx, by, w, h, 4);
    g.lineStyle(1.2, on ? 0x33e0a0 : 0xffb454, 0.9);
    g.strokeRoundedRect(sx, by, w, h, 4);
    const t = this.scene.add.text(sx + w / 2, by + h / 2,
      on ? '가이드 켜짐 · [G] 끄기' : '가이드 꺼짐 (유도선 유지) · [G] 켜기', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px',
        color: on ? '#9fe8c8' : '#ffd9a0', fontStyle: 'bold',
      }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(sx + w / 2, by + h / 2, w, h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this.toggleGuide());
    this.uiC.add([g, t, hit]);
  }

  /** 가이드 on/off 전환 — 영속 저장 후 리렌더 (유도선은 항상 유지) */
  private toggleGuide(): void {
    this.guideOff = !this.guideOff;
    GameState.setFlag('butcheryGuideOff', this.guideOff);
    this.flash(this.guideOff ? '가이드 꺼짐 — 유도선만 표시' : '가이드 켜짐', true);
    this.refresh();
  }

  // ═══════════════════════════════════════════════════
  // 삼면뜨기 픽셀 가이드 시트 (선행 9컷 + 본편 38컷) — **수동 열람 전용**
  //  (자유 손질 개편 후 도마 위 컷 팝업은 폐지 — 시트는 1~38 순차라 섹션 진행과 매칭되지 않음)
  // ═══════════════════════════════════════════════════
  /**
   * 사이드바 [전체 시트] 버튼만 — **도마 위 가이드 컷 팝업/캡션은 폐지**
   * (사용자 지시 2026-07-30: 47컷 시트는 1~38 순차 나열이라 자유 손질 섹션/작업 진행과
   *  매칭되지 않아 오히려 혼란. 시트는 수동 열람용으로만 남긴다.)
   */
  private drawGuideSlot(): void {
    if (!this.guideSpeciesOk) return;

    const bx = 700, by = PANEL_H - 238;
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x22262e, 0.96);
    bg.fillRoundedRect(bx, by, 152, 26, 4);
    bg.lineStyle(1.2, 0xc9973f, 0.9);
    bg.strokeRoundedRect(bx, by, 152, 26, 4);
    const bt = this.scene.add.text(bx + 76, by + 13, '가이드 시트 (47컷)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#F6D58A', fontStyle: 'bold',
    }).setOrigin(0.5);
    const bhit = this.scene.add.rectangle(bx + 76, by + 13, 152, 26, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    bhit.on('pointerdown', () => this.openSheetViewer());
    this.uiC.add([bg, bt, bhit]);
  }

  /** 전체 시트 뷰어 — 화면 고정 오버레이 (휠 = 세로 스크롤 · 드래그 = 팬 · ESC/X = 닫기) */
  private openSheetViewer(): void {
    if (this.sheetViewer || !this.scene) return;
    const scene = this.scene;
    const vx = 40, vy = 30, vw = GAME_WIDTH - 80, vh = GAME_HEIGHT - 60;
    const c = scene.add.container(0, 0).setDepth(1500);

    // 딤 배경 (클릭 = 닫기 아님 — 오클릭 방지, X/ESC로만)
    const dim = scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.72)
      .setInteractive();
    c.add(dim);

    // 뷰포트 프레임
    const frame = scene.add.graphics();
    frame.fillStyle(0x16181d, 0.97);
    frame.fillRoundedRect(vx - 6, vy - 6, vw + 12, vh + 12, 8);
    frame.lineStyle(2, 0x4d5667, 1);
    frame.strokeRoundedRect(vx - 6, vy - 6, vw + 12, vh + 12, 8);
    c.add(frame);

    // 시트 이미지 (네이티브 스케일 — 캡션 가독성 유지, 드래그 팬)
    const S = SASHIMI_GUIDE_SHEET;
    const img = scene.add.image(vx, vy, SASHIMI_GUIDE_TEXTURE).setOrigin(0, 0);
    c.add(img);

    // 마스크 — 화면 고정 지오메트리 (33차 교훈: scrollFactor 0 필수)
    const maskG = scene.make.graphics({}, false).setScrollFactor(0);
    maskG.fillRect(vx, vy, vw, vh);
    img.setMask(maskG.createGeometryMask());

    // 팬 상태 + 클램프
    let ox = 0, oy = 0;
    const clampPan = (): void => {
      ox = Phaser.Math.Clamp(ox, Math.min(0, vw - S.sheetW), 0);
      oy = Phaser.Math.Clamp(oy, Math.min(0, vh - S.sheetH), 0);
      img.setPosition(vx + ox, vy + oy);
    };
    clampPan();

    // 드래그 팬 + 휠 스크롤
    let dragging = false, lastX = 0, lastY = 0;
    dim.on('pointerdown', (p: Phaser.Input.Pointer) => { dragging = true; lastX = p.x; lastY = p.y; });
    const moveH = (p: Phaser.Input.Pointer): void => {
      if (!dragging || !p.isDown) { dragging = false; return; }
      ox += p.x - lastX; oy += p.y - lastY;
      lastX = p.x; lastY = p.y;
      clampPan();
    };
    const upH = (): void => { dragging = false; };
    const wheelH = (_p: Phaser.Input.Pointer, _o: unknown[], _dx: number, dy: number): void => {
      oy -= dy * 0.9;
      clampPan();
    };
    scene.input.on('pointermove', moveH);
    scene.input.on('pointerup', upH);
    scene.input.on('wheel', wheelH);

    // 헤더 + 닫기
    const title = scene.add.text(vx + 8, vy + 6, '삼면뜨기 픽셀 가이드 — 선행 9컷 + 본편 38컷 (드래그 이동 · 휠 스크롤)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#ffe28a', fontStyle: 'bold',
      backgroundColor: '#0a1628dd', padding: { x: 6, y: 3 },
    });
    const closeBg = scene.add.circle(vx + vw - 16, vy + 16, 14, 0x22262e, 0.98).setStrokeStyle(1.5, 0x5b6579);
    const closeTxt = scene.add.text(vx + vw - 16, vy + 16, '✕', {
      fontFamily: 'monospace', fontSize: '14px', color: '#ff9a9a', fontStyle: 'bold',
    }).setOrigin(0.5);
    const closeHit = scene.add.rectangle(vx + vw - 16, vy + 16, 34, 34, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    closeHit.on('pointerdown', () => this.closeSheetViewer());
    c.add([title, closeBg, closeTxt, closeHit]);

    applyScreenFixed(c);
    // 뷰어 파괴 시 씬 레벨 핸들러/마스크 정리
    c.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.input?.off('pointermove', moveH);
      scene.input?.off('pointerup', upH);
      scene.input?.off('wheel', wheelH);
      maskG.destroy();
    });
    this.sheetViewer = c;
  }

  private closeSheetViewer(): void {
    this.sheetViewer?.destroy();
    this.sheetViewer = undefined;
  }

  /**
   * dev 어서션 (§7) — 모든 스테이지의 가이드 매핑이 실제 컷/프레임으로 해소되는지 +
   * 컷 방향/스테이지 방향 어긋남 목록 (브리지는 의도적 근사 — 정보 로그로만).
   */
  private devAssertGuideBinding(): void {
    if (!this.guideSpeciesOk) return;
    const problems: string[] = [];
    for (const [sid, seq] of Object.entries(LIVE_STAGE_GUIDE)) {
      for (const key of seq) {
        const cut = guideCutByKey(key);
        if (!cut) { problems.push(`${sid} → ${key}: 컷 행 없음`); continue; }
        if (!this.scene.textures.get(SASHIMI_GUIDE_TEXTURE).has(guideFrameName(key))) {
          problems.push(`${sid} → ${key}: 프레임 미등록`);
        }
      }
    }
    if (problems.length) console.warn('[ButcheryGuide] 바인딩 문제:', problems);
  }

  // ═══════════════════════════════════════════════════
  // 손질 부산물/필렛 아이콘 — trimmings 실사 에셋
  //  어종군 분리 (2026-07-30 사용자 매핑): 머리/척추뼈/갈빗대/순수 필렛 = 돔류(bream)·
  //  방어류(amberjack) 별도 에셋 / 껍질·내장·지아이뼈 = 물고기류 공통.
  // ═══════════════════════════════════════════════════
  /** 어종 → trimmings 어종군 ('amberjack' = 방어류 / 'halibut' = 넙치류 / 'bream' = 돔류·기본) */
  private trimFamily(speciesId: string): 'amberjack' | 'bream' | 'halibut' {
    if (butcherFamilyOf(speciesId) === 'amberjack') return 'amberjack';   // 300 D — 어종군은 `butcherFamilyOf` 한 곳(고등어 포함)
    if (this.process.profile.bodyShape === 'flat') return 'halibut';
    return 'bream';
  }

  /**
   * 어종별 머리 아이콘 키 — 327차: 어종 그림(Gemini) → 그 어종 도마 그림에서 머리 절단선대로 오려 낸 머리 → 어종군 사진(`TrimPartIcons`).
   * 옛 판은 어종군 사진(감성돔 · 잿방어)에 색을 입혀 여기서 구웠다 — 다시 켜면 그 텍스처가 없어 머리 아이콘이 비었다.
   */
  private trimHeadKey(speciesId: string): string {
    return trimHeadIconKey(this.scene, speciesId);
  }

  /** 어종별 순수 필렛 아이콘 키 — 어종군 로인 사진 (방어류 실색 / 돔류는 은은한 어종 색) */
  private trimFilletKey(speciesId: string): string {
    // 316 — 어종 필렛 그림(Gemini)이 있으면 그것
    const own = speciesFilletIconKey(this.scene, speciesId, 'pure');
    if (own) return own;
    const fam = this.trimFamily(speciesId);
    // 넙치류 — 순수 필렛 전용 에셋 미제작: 엔가와 제거 필렛(껍질 면이 안 보이는 탑뷰)으로 대용
    if (fam === 'halibut') return 'trim_fillet_skinonly_halibut';
    const base = `trim_fillet_${fam}`;
    if (fam === 'amberjack' && BUTCHERY_NATIVE_ART_SPECIES.has(speciesId)) return base;   // 방어류 3종 = 잿방어 로인 실색 그대로
    const body = getFishColors(speciesId).body;
    // 313 — 방어류 흐름의 다른 어종은 잿방어 로인을 어종 색으로(돔류 키와 갈라 둔다 — 같은 색이라도 바탕이 다르다)
    const key = fam === 'amberjack' ? `trimfillet_aj_${body.toString(16)}` : `trimfillet_${body.toString(16)}`;
    // 327차 — 굽기는 `TrimPartIcons`(키만으로 다시 구울 수 있다 — 다시 불러온 뒤에도 아이콘이 산다)
    return ensureTintedFillet(this.scene, key) ? key : base;
  }

  /** 채움 진행 바 (비늘/내장 — 즉석 표시) — 고정 도마 rect 기준 */
  private updateFillBar(progress: number): void {
    this.traceG.clear();
    // 317 — 도마 **아래**(사용자 리포트 「비늘치기 게이지바 위치가 손질 단계 창과 겹쳐지고 있어」 — 도마 위 40px는 오른쪽 위
    //  작업 목록 창 자리였다). 도마 틀 아래 끝(+26)과 안내 글(+66 가운데 · 위 끝 약 +58) 사이 — 외곽 화살표 큐(+16)도 피한다.
    const bx = this.boardX, by = this.boardY + this.boardH + ButcheryPanel.FILL_BAR_DY, bw = this.boardW;
    this.traceG.fillStyle(0x15171b, 0.9);
    this.traceG.fillRoundedRect(bx, by, bw, ButcheryPanel.FILL_BAR_H, 4);
    if (progress > 0) {
      this.traceG.fillStyle(0x52b788, 0.95);
      this.traceG.fillRoundedRect(bx, by, Math.max(8, bw * Math.min(1, progress)), ButcheryPanel.FILL_BAR_H, 4);
    }
  }
  /** 317 — 채움 진행 바 자리(도마 rect 아래 끝에서) · 높이 */
  private static readonly FILL_BAR_DY = 34;
  private static readonly FILL_BAR_H = 10;

  private flashMsg?: Phaser.GameObjects.Text;
  private flash(msg: string, good: boolean): void {
    this.flashMsg?.destroy();
    // 세로 생선 하단(≈449)과 F9 편집 박스(+84) **사이**에 배치 — 양쪽 어디와도 겹치지 않게.
    // 고정 도마 rect 기준 (+66 = 466 · 텍스트 상단 ≈455).
    // 257차 — 바탕 상자 없이 흰 테 글자 · 실패는 짙은 빨강(R14)
    this.flashMsg = this.scene.add.text(this.boardX + this.boardW / 2, this.boardY + this.boardH + 66, msg,
      worldLabelStyle(11, { ink: good ? undefined : WORLD_LABEL_WARN })).setOrigin(0.5);
    this.add(this.flashMsg);
    this.applyFix();
  }

  // ═══════════════════════════════════════════════════
  // 완료 — 필렛 지급 + 원본 소모
  // ═══════════════════════════════════════════════════
  private showResult(): void {
    if (this.done) return;
    this.done = true;
    playSfx('craft_done');
    const r = this.process.result();
    const speciesId = this.process.profile.speciesId;
    const fishDef = FISH_DATABASE.find((f) => f.id === speciesId);
    const nameKo = fishDef?.nameKo ?? this.source.name;

    // ── 수율/등급 산출 (core computeFilletYield) — 양(수율)과 질(등급) 분리 ──
    const weightGram = this.source.weightG
      ?? (fishDef ? (fishDef.avgWeightRangeG[0] + fishDef.avgWeightRangeG[1]) / 2 : 800);
    const lengthCm = this.source.lengthCm
      ?? (fishDef ? (fishDef.avgSizeRangeCm[0] + fishDef.avgSizeRangeCm[1]) / 2 : 30);
    const yieldRes = computeFilletYield({
      profile: this.process.profile,
      weightGram, lengthCm,
      knife: this.knife,
      // 127차 P5 — 손질 손(life_fillet)은 수율 계산의 스킬 레벨을 끌어올린다(Lv 환산 가산)
      skillLevel: GameState.skills.filleting.level
        + Math.round((GameState.skillMult('fillet_yield') - 1) * 100 / 3),
      cutAccuracyAvg: r.avgCutQuality,
      freshnessFactor: this.freshnessFactor(this.source),
      ikejimeDone: r.ikejimeDone, bledDone: r.bledDone,
    });

    // 필렛 가격 — **원물에 적용되던 판매가를 그대로 필렛 수로 분할** (사용자 가격 개편 2026-08-03:
    //  "필렛 덩어리 합가격 = 원물 가격" — 구 kg당 횟값×수율 방식은 350g 필렛이 헐값이 됐다.
    //  가치 상승은 사시미 접시 완성(모듬/단품 가격표)에서 발생).
    // 원물 시세(`getMarketValue`)를 나눈다 — 상점 매입 할인은 필렛을 팔 때 한 번만 걸린다(여기서 또 걸면 이중 할인)
    const totalValue = Math.max(1000, InventoryStore.getMarketValue(this.source));
    const perFillet = Math.max(500, Math.round(totalValue / yieldRes.filletCount));

    // 손질 스킬 XP 지급 (정확도·등급 비례)
    const gradeXp = yieldRes.grade === '특' ? 40 : yieldRes.grade === '상' ? 25 : yieldRes.grade === '중' ? 12 : 5;
    const xpGain = Math.round(20 + r.avgCutQuality * 40 + gradeXp);
    const lv = GameState.addFilletingXp(xpGain);
    // 플레이어 레벨 XP (124차 — 손질 숙련과 별개 축. 등급 계수 하0.6/중1.0/상1.5/특2.5)
    GameState.addActivityXp('butcher', GRADE_XP_MULT[yieldRes.grade] ?? 1, { traded: !!this.source.traded });
    GameState.applyVitalsAction('butcher');   // 125차 — 손질 1마리 행동 비용

    // 손질 산출물은 전부 **활어 상태로 새 시계 시작** (사용자 지정 2026-07-29 — "처음은 활어로")
    const outCond = 'live' as const;
    const outSince = Date.now();
    const perFilletG = Math.round(yieldRes.yieldMassG / Math.max(1, yieldRes.filletCount));

    const seq = InventoryStore.nextCatchSeq();
    // **재장착(껍질 붙은 필렛 1장 박피)** = 순수 필렛 1개만 (원물 수율 계산 대상이 아님)
    const single = this.resumed;
    // 재장착 원물이 **엔가와**(inv_engwskin_)면 산출물도 순수 엔가와 (넙치류 2026-08-05)
    const engawaSrc = single && this.source.id.startsWith('inv_engwskin_');
    const flat = this.process.profile.bodyShape === 'flat';
    const outCount = single ? 1 : yieldRes.filletCount;
    const outWeight = single
      ? Math.max(1, Math.round((this.source.weightG ?? 100) * 0.88))   // 껍질 제거분
      : perFilletG;
    // ── 두족류(097차) — **순수 필렛 지급 없음**: 메인 수율(몸통살·문어 통마리)은
    //  부산물 팝업으로 이미 지급됐다 (몸통살이 곧 필렛이라 이중 지급이 된다 — 사용자 지시)
    const ceph = this.process.cephalopod;
    // 필렛 — pure_pilet 실사 로인 + 어종 색 (P1-2 파라메트릭 → 2026-07-30 실사 에셋)
    // 315 — 장어류는 펼친 포 한 장(회썰기 대상이 아니다 — 굽기 · 샤부샤부 · 볶음 재료). id가 `inv_fillet_`가 아니라 회썰기가 열리지 않는다
    const eel = this.isEel;
    // 317 — 해체는 사쿠를 덩어리 다듬기마다 이미 지급했다(순수 필렛을 따로 내지 않는다)
    const loin = this.isLoin;
    if (!ceph && !loin) InventoryStore.addItem({
      id: engawaSrc ? `inv_engawa_${speciesId}_${seq}` : eel ? `inv_eelfillet_${speciesId}_${seq}` : `inv_fillet_${speciesId}_${seq}`, originRegion: this.source.originRegion,
      name: engawaSrc
        ? `${nameKo} 순수 엔가와 (${yieldRes.grade}) ${formatGramsKo(outWeight)}`
        : eel ? `손질한 ${nameKo} (${yieldRes.grade}) ${formatGramsKo(outWeight)}`
        : `${nameKo} 순수 필렛 (${yieldRes.grade}) ${formatGramsKo(outWeight)}`,
      icon: '', iconTexture: engawaSrc ? 'trim_engawa_icon'
        : (eel ? ensureEelTrimTexture(this.scene, speciesId, 'fillet') : undefined) ?? this.trimFilletKey(speciesId),
      category: 'food', subCategory: engawaSrc ? '엔가와' : '손질 필렛',
      // 재장착(1장 세션)은 원물 필렛의 기존 몫을 승계 — 이중 분할 방지
      basePrice: single ? Math.max(500, Math.round(this.source.basePrice)) : perFillet,
      condition: outCond, conditionSinceMs: outSince,
      equippable: false,
      speciesId, lengthCm: this.source.lengthCm, weightG: outWeight,
    }, outCount);

    // ── 넙치류 통짜 완주 — 순수 엔가와 ×4 동반 지급 (엔가와 껍질 제거분).
    //  세션 중 지급된 '껍질 붙은 엔가와'는 아래 grantedLog 정리에서 회수(대체 지급)된다.
    if (flat && !single) {
      const engW = Math.max(1, Math.round((this.source.weightG ?? 800) * 0.02 * 0.88));
      InventoryStore.addItem({
        id: `inv_engawa_${speciesId}_${seq}`,
        name: `${nameKo} 순수 엔가와 (${yieldRes.grade}) ${formatGramsKo(engW)}`,
        icon: '', iconTexture: 'trim_engawa_icon',
        category: 'food', subCategory: '엔가와',
        basePrice: Math.max(400, engW * 25),
        condition: outCond, conditionSinceMs: outSince,
        equippable: false,
        speciesId, lengthCm: this.source.lengthCm, weightG: engW, originRegion: this.source.originRegion,
      }, 4);
    }

    // ── 부산물 — 각 팝업 확인 시점에 **이미 즉시 지급**됨 (2026-08-03 개편).
    //  최종 완료 시 남아있는 중간 필렛(껍질 필렛)은 순수 필렛으로 대체되므로 회수한다.
    const bp = yieldRes.byproducts;
    this.grantedLog = this.grantedLog.filter((g) => {
      // 껍질 붙은 엔가와(inv_engwskin_)는 **통짜 완주에서만** 순수 엔가와로 대체 회수한다 —
      //  재장착(1장) 세션의 엔가와 산출물은 박피 대상이 아니었으므로 남긴다 (2026-08-05)
      if (!g.id.startsWith('inv_filletskin_') && !g.id.startsWith('inv_filletribs_')
        && !g.id.startsWith('inv_filletpin_') && !g.id.startsWith('inv_filletengw_')
        && !(!single && g.id.startsWith('inv_engwskin_'))) return true;
      // 재장착(1장) 세션 — 지아이 분리 2장 중 **박피된 1장만** 회수, 나머지 1장은 남긴다
      // (박피는 필렛 1장 처리 — 전량 회수하면 반쪽 하나가 증발. 2026-08-04)
      if (single && g.id.startsWith('inv_filletskin_') && g.qty > 1) {
        InventoryStore.removeQty(g.id, 1);
        g.qty -= 1;
        return true;
      }
      InventoryStore.removeQty(g.id, g.qty);
      return false;
    });
    // 원본 생선 1마리 소모
    InventoryStore.removeItem(this.source.id, false);

    // 결과 오버레이
    const c = this.scene.add.container(0, 0);
    // 결과 오버레이 — 고정 도마 rect 기준 (생선 회전 상태와 무관)
    const BX = this.boardX, BY = this.boardY, BW = this.boardW, BH = this.boardH;
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x121418, 0.96);
    bg.fillRoundedRect(BX + 40, BY - 10, BW - 80, BH + 20, 8);
    bg.lineStyle(2, 0x52b788, 0.95);
    bg.strokeRoundedRect(BX + 40, BY - 10, BW - 80, BH + 20, 8);
    c.add(bg);
    // 317 — 해체 덩어리를 다시 올린 세션은 그 덩어리에 적힌 등급(시메 · 방혈은 해체 때 했다)
    const shownGrade = loin ? this.loinGradeNow() : yieldRes.grade;
    const title = this.scene.add.text(BX + BW / 2, BY + 30, `손질 완료 — ${shownGrade}등급`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '22px', color: '#7FD6A8', fontStyle: 'bold',
    }).setOrigin(0.5);
    const knifeName = this.knife ? this.knife.nameKo : '막칼(폴백)';
    const skinNote = this.kamaResume ? '' : loin ? ` · 껍질 x${single ? 1 : 4}` : bp.skinPieces > 0 ? ` · 껍질 x${bp.skinPieces}` : '';
    // 결과 본문 — 버튼(btnY-19) 위쪽 공간 안에 반드시 들어가야 한다 (AGENTS §4 겹침 금지).
    //  구 레이아웃은 12px·lineSpacing 7 5줄(≈100px)이 버튼 상단(boardY+boardH-44)을 약 8px 침범했다.
    const descTop = BY + 68;
    const descMaxH = (BY + BH - 44) - descTop - 8;
    const desc = this.scene.add.text(BX + BW / 2, descTop, [
      ceph
        ? `${nameKo} 손질 완료 — 몸통살·부산물은 각 단계 팝업에서 지급됨`
        : this.kamaResume ? `${nameKo} 가마살 도려내기 완료 — 횟감 가마살 ${this.kamaMeatGranted}덩이`
        : loin && single ? `${nameKo} 덩어리 다듬기 완료 — 사쿠 ${this.loinSakuGranted}토막`
        : loin ? `${nameKo} 해체 완료 — 등살 · 뱃살 사쿠는 덩어리를 다듬을 때마다 지급됨`
        : `${nameKo} ${engawaSrc ? '순수 엔가와' : eel ? '손질한 포' : '순수 필렛'} x${outCount} (장당 ${perFillet.toLocaleString()}원)`
        + (flat && !single ? ' · 순수 엔가와 x4' : ''),
      `부산물: 각 단계 팝업에서 보관 선택분 지급${skinNote}`,
      this.kamaResume ? `컷 정확도 ${(r.avgCutQuality * 100).toFixed(0)}%`
        : `수율 ${formatGramsKo(yieldRes.yieldMassG)} · ${loin ? `사쿠 ${this.loinSakuGranted}토막` : `슬라이스 ${yieldRes.sliceCount}점`} · 컷 정확도 ${(r.avgCutQuality * 100).toFixed(0)}%`,
      `칼: ${knifeName}${loin && single ? '' : ` · 시메 ${r.ikejimeDone ? 'O' : 'X'} · 방혈 ${r.bledDone ? 'O' : 'X'}`} · 손질 스킬 Lv.${lv.level}${lv.leveledUp ? ' (레벨업!)' : ` (+${xpGain} XP)`}`,
      this.grantFailed.length
        ? `인벤토리 칸 부족 — ${this.grantFailed.length}종 미지급 (${this.grantFailed.slice(0, 2).join(', ')}…)`
        : yieldRes.undersizedForFillet ? '체장이 작아 회뜨기 비효율 — 통마리 판매/조림 권장' : '인벤토리(음식 탭)에 지급되었습니다.',
    ].join('\n'), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px',
      color: yieldRes.undersizedForFillet ? '#ffce9a' : '#F0ECE1', align: 'center', lineSpacing: 4,
      // 긴 칼 이름·레벨업 문구가 결과 박스(boardW-80) 밖으로 나가지 않게 줄바꿈
      wordWrap: { width: BW - 140 },
    }).setOrigin(0.5, 0);
    // 줄바꿈으로 줄 수가 늘어도 버튼과 겹치지 않도록 넘칠 때만 축소
    fitTextHeight(desc, descMaxH);
    c.add([title, desc]);

    // 레벨업 배너 (강조 — 레벨업 시에만)
    if (lv.leveledUp) {
      const banner = this.scene.add.text(BX + BW / 2, BY + 54,
        `손질 스킬 레벨업! Lv.${lv.level}`, worldLabelStyle(14)).setOrigin(0.5);   // 257차 — 흰 테 글자
      c.add(banner);
      this.scene.tweens.add({ targets: banner, scale: { from: 0.8, to: 1.08 }, yoyo: true, repeat: 2, duration: 220 });
    }

    // 버튼 — [다음 생선 손질](인벤에 finfish 어획물 남아 있으면) + [확인]
    const hasNext = !!this.cbs.onNext && InventoryStore.items.some(
      (i) => i.subCategory === '어획물' && getButcheryFamily(i.speciesId ?? '') === 'finfish',
    );
    const btnY = BY + BH - 25;
    const mkResultBtn = (bx: number, bw: number, label: string, fill: number, stroke: number, color: string, onClick: () => void): void => {
      const g = this.scene.add.graphics();
      g.fillStyle(fill, 0.95); g.fillRoundedRect(bx - bw / 2, btnY - 19, bw, 38, 6);
      g.lineStyle(2, stroke, 0.95); g.strokeRoundedRect(bx - bw / 2, btnY - 19, bw, 38, 6);
      const t = this.scene.add.text(bx, btnY, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.scene.add.rectangle(bx, btnY, bw, 38, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', onClick);
      c.add([g, t, hit]);
    };
    const cxm = BX + BW / 2;
    if (hasNext) {
      mkResultBtn(cxm - 92, 168, '다음 생선 손질', 0x313641, 0xc9973f, '#F6D58A', () => this.cbs.onNext!());
      mkResultBtn(cxm + 92, 150, '확인', 0x0d4a2e, 0x52b788, '#7FD6A8', () => this.cbs.onComplete());
    } else {
      mkResultBtn(cxm, 160, '확인', 0x0d4a2e, 0x52b788, '#7FD6A8', () => this.cbs.onComplete());
    }
    this.add(c);
    this.applyFix();
  }
}
