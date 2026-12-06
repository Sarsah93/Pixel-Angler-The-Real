/**
 * @file WorldMapScene.ts
 * @description 한국 지도 출조지 선택 씬 — 픽셀 지도 배경 + 동적 핀포인트 노드
 *
 * 상태 머신:
 *  REGION_SELECT → 지역 핀/리스트 클릭 → 줌인 애니메이션 → 지역 지도(출조 구역 선택)
 *                                                            → 구역 클릭 → 출조 확인 → RegionFieldScene
 *                              ← ESC / [뒤로가기] ←
 *
 * 구조 원칙:
 *  - WORLD_NODE_DATABASE만 수정하면 지도에 핀이 자동으로 추가됨
 *  - 리스트 hover ↔ 지도 마커 양방향 하이라이트 동기화
 *  - 클릭 시 카메라 줌인 후 스팟 선택 뷰 전환
 */

import { whenPlayerSheetReady } from '../ui/CharacterSprite.js';
import Phaser from 'phaser';
import { tagUiRect } from '../ui/ScreenReserve.js';
import { cv, drawMark, shapeCuesOn, type MarkShape } from '../ui/ColorAssist.js';
import { GameState } from '../store/GameState.js';
import { TitleStore } from '../store/TitleStore.js';
import { setLoadingStage, showLoadingThen } from '../ui/LoadingOverlay.js';
import { inPrologue } from '../store/Prologue.js';
import {
  REGION_DATABASE,
  RegionDef,
  WORLD_NODE_DATABASE,
  FishingSpotNode,
  RegionAreaNode,
  SNAG_RISK_LABEL,
  isRegionUnlocked,
  isRegionOpenAtChapter,
  getRegionAreaNodes,
  computeTravelFare,
} from '@tra/core';
import { StoryStore } from '../store/StoryStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { GuideTour, maybeStartTour, type TourOptions } from '../ui/GuideTour.js';
import { playSfx } from '../audio/SfxBank.js';
import { worldLabelStyle, WORLD_LABEL_WARN } from '../ui/WorldLabel.js';
import { isAllRegionsOpen } from '../dev/DevMode.js';

// ── 뷰 상태 머신 ────────────────────────────────────────
// region    : 전국 지도 + 지역 핀/리스트 선택
// regionmap : 지역 클릭 후 해당 지역 픽셀 지도로 줌인 진입 (출조 구역 선택)
// areaconfirm: 지역 구역 출조 확인 팝업 (예/아니오)
type ViewState = 'region' | 'regionmap' | 'areaconfirm';

// ── 범례 설정 ────────────────────────────────────────────
// 251차 — `shape` = 「모양으로도 표시」일 때 점 모양(선상 ↔ 해수욕장 금빛 · 방파제 ↔ 갯벌이 비슷한 색이라)
const LEGEND_ITEMS: { type: string; color: number; label: string; shape: MarkShape }[] = [
  { type: 'BREAKWATER', color: 0x00d2ff, label: '방파제', shape: 'square' },
  { type: 'REEF',       color: 0xff6b6b, label: '갯바위', shape: 'triangle' },
  { type: 'BOAT',       color: 0xffd700, label: '선상', shape: 'diamond' },
  { type: 'MUD',        color: 0x78e08f, label: '갯벌', shape: 'hollowSquare' },
  { type: 'BEACH',      color: 0xffe066, label: '해수욕장', shape: 'circle' },
];

// ── 지도 영역 설정 (화면 내 지도 배치 좌표) ──────────────
// webglmap_pixel.png 이미지를 화면 오른쪽 절반에 배치
const MAP_IMAGE_KEY = 'korea_pixel_map';
// 지도 이미지 크기 기준 (실제 webglmap_pixelazed.png 원본 해상도)
const MAP_NATIVE_W = 256;
const MAP_NATIVE_H = 256;
// 게임 화면 내 지도 배치 영역 (우측 영역)
const MAP_DISPLAY_X = 380;   // 지도 좌상단 X
const MAP_DISPLAY_Y = 60;    // 지도 좌상단 Y
const MAP_DISPLAY_W = 580;   // 지도 표시 너비
const MAP_DISPLAY_H = 580;   // 지도 표시 높이

/** 범례 판 윗변 y(198차 — 개발 도구 단추가 이 위에 선다) */
const LEGEND_TOP_Y = GAME_HEIGHT - 130 - 24;

export class WorldMapScene extends Phaser.Scene {
  // ── 상태 머신 ────────────────────────────────────────
  private viewState: ViewState = 'region';
  /** 좌상단 '집으로 돌아가기' 버튼 부품 — 전국 지도 뷰에서만 표시 */
  private homeBtnParts: Phaser.GameObjects.GameObject[] = [];

  // ── 컨테이너 ─────────────────────────────────────────
  private regionContainer!: Phaser.GameObjects.Container;
  private spotContainer!: Phaser.GameObjects.Container;
  private pinContainer!: Phaser.GameObjects.Container;   // 지도 핀포인트 레이어

  // ── 툴팁 ─────────────────────────────────────────────
  private tooltipContainer?: Phaser.GameObjects.Container;

  // ── 핀 마커 참조 (양방향 동기화용) ───────────────────
  /** nodeId → { dot, ring, label } */
  private pinMarkerMap = new Map<string, {
    dot: Phaser.GameObjects.Arc;
    ring: Phaser.GameObjects.Arc;
    label: Phaser.GameObjects.Text;
  }>();

  // ── 줌인 상태 ─────────────────────────────────────────
  private isZooming = false;

  // ── 전국 지도 배경 이미지 (줌 전환 시 페이드용) ────────
  private nationalMapImg?: Phaser.GameObjects.Image;
  private nationalMapLabel?: Phaser.GameObjects.Text;

  // ── 지역 구역 출조 확인 팝업 ──────────────────────────
  private areaConfirmContainer?: Phaser.GameObjects.Container;

  // ── 핀 편집 모드 (개발자 도구: P 키 토글) ────────────
  private _pinEditMode = false;
  /** 편집 모드 UI 컨테이너 */
  private _editOverlay?: Phaser.GameObjects.Container;
  /** 편집 모드 중 마우스 좌표 표시 텍스트 */
  private _editCoordText?: Phaser.GameObjects.Text;
  /** 배너에 선택된 핀 ID 표시 텍스트 */
  private _editBannerSelText?: Phaser.GameObjects.Text;
  /** 클릭으로 캡처된 새 핀 좌표 표시 텍스트 */
  private _editClickCaptureText?: Phaser.GameObjects.Text;
  /** 마지막으로 드래그/선택된 핀의 nodeId (배너 강조용) */
  private _editSelectedId?: string;

  /** 개발자 도구 진입 버튼 배경 */
  private _devToolBtnBg?: Phaser.GameObjects.Graphics;
  /** 개발자 도구 진입 버튼 텍스트 */
  private _devToolBtnText?: Phaser.GameObjects.Text;
  /** 개발자 도구 진입 버튼 인터랙션 영역 */
  private _devToolBtnHit?: Phaser.GameObjects.Rectangle;

  constructor() {
    super({ key: 'WorldMapScene' });
  }

  create(): void {
    // ⚠ 전환 플래그 리셋 — Phaser 씬은 1회 생성 후 재사용되므로 필드 초기값은 재진입 시
    //   다시 적용되지 않는다. 리셋이 없으면 첫 출조/귀가 후 월드맵 재진입 시 플래그가
    //   true로 남아 '집으로 돌아가기'·출조 클릭이 전부 무시되는 실버그 (QA 2026-08-05 재현 확정).
    this.isTransitioning = false;
    this.titleEscArmedUntil = 0;
    TitleStore.enterRegion(null, false);   // 203차 — 월드맵으로 나오면 출조가 끝난다(「빈 쿨러」)
    // 191차 — 직전 세대의 팝업 참조(파괴됨)가 남으면 출조 확인 카드가 다시 열리지 않는다
    //   (`showAreaConfirm`의 `if (this.areaConfirmContainer) return` — 출조 후 월드맵 재진입 시 구역 클릭 무반응).
    this.areaConfirmContainer = undefined;
    this.fareAlertText = undefined;
    this.tooltipContainer = undefined;

    // 배경 (어두운 해양 색조)
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x0b0c0e).setOrigin(0, 0);

    // ── 픽셀 지도 배경 이미지 ────────────────────────────
    this.placeMapImage();

    // ── 툴팁 초기화 ──────────────────────────────────────
    this.createTooltipContainer();

    // ── 컨테이너 생성 ────────────────────────────────────
    this.pinContainer = this.add.container(0, 0).setDepth(10);
    this.regionContainer = this.add.container(0, 0).setDepth(20);
    this.spotContainer = this.add.container(0, 0).setDepth(20);

    // ── ESC 핸들링 ───────────────────────────────────────
    this.input.keyboard?.on('keydown-ESC', () => {
      if (GuideTour.blocksKey('Escape')) return;   // 188차 — 가이드 중에는 뒤로 가지 않는다
      this.handleEsc();
    });

    // ── 홈타운(집) 귀가 버튼 — 좌상단 고정 (귀가 무료. HOMETOWN_HOME_SPEC §3) ──
    {
      const bx = 16, by = 14, bw = 150, bh = 34;
      const g = this.add.graphics().setDepth(120);
      g.fillStyle(0x21252c, 0.95); g.fillRoundedRect(bx, by, bw, bh, 6);
      g.lineStyle(1.5, 0xc9973f, 0.95); g.strokeRoundedRect(bx, by, bw, bh, 6);
      const t = this.add.text(bx + bw / 2, by + bh / 2, '집으로 돌아가기', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#F6D58A', fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(121);
      const hit = this.add.rectangle(bx + bw / 2, by + bh / 2, bw, bh, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true }).setDepth(122);
      hit.on('pointerover', () => t.setColor('#ffffff'));
      hit.on('pointerout', () => t.setColor('#F6D58A'));
      hit.on('pointerdown', () => this.goHome());
      // 부품을 보관해 **전국 지도 뷰에서만** 표시한다 (119차 ③):
      // 지역/스팟 뷰의 '← 전국 지도'·'← 지역 지도' 버튼이 같은 좌상단 자리라, 그대로 두면
      // depth 122 히트렉트가 뒤로가기 클릭을 통째로 삼킨다(실측 확정 버그).
      this.homeBtnParts = [g, t, hit];
    }

    // ── P 키: 핀 위치 편집 모드 토글 (개발자 도구) ──────────
    // 핀 편집 Dev Tool은 dev 빌드 전용 — 프로덕션에서는 키 바인딩 자체를 만들지 않는다
    if (import.meta.env.DEV) {
      this.input.keyboard?.on('keydown-P', () => { if (!GuideTour.blocksKey('KeyP')) this.togglePinEditMode(); });
    }

    // ── 지도 위 마우스 이동 시 편집 모드에서 좌표 실시간 표시
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this._pinEditMode || !this._editCoordText) return;
      const px = ((pointer.x - MAP_DISPLAY_X) / MAP_DISPLAY_W) * MAP_NATIVE_W;
      const py = ((pointer.y - MAP_DISPLAY_Y) / MAP_DISPLAY_H) * MAP_NATIVE_H;
      if (px >= 0 && px <= MAP_NATIVE_W && py >= 0 && py <= MAP_NATIVE_H) {
        this._editCoordText.setText(`마우스 픽셀 좌표: pixelX=${Math.round(px)}, pixelY=${Math.round(py)}`);
      } else {
        this._editCoordText.setText('마우스를 지도 위로 이동하세요');
      }
    });

    // ── 초기 상태: 지역 뷰 ──────────────────────────────
    this.renderRegionView();
    // 188차 — 첫 방문 가이드 (구 조작 안내 줄들을 대신한다)
    maybeStartTour(this, () => this.buildTour());

    // ── 개발자 도구 토글 버튼 (dev 빌드 전용 — 프로덕션에는 렌더되지 않음) ──
    if (import.meta.env.DEV) {
      this.createDevToolToggleButton();
    }

    this.cameras.main.fadeIn(300, 0, 10, 20);
  }

  // ═══════════════════════════════════════════════════════
  // 핀 위치 편집 모드 (P 키 토글)
  // ═══════════════════════════════════════════════════════
  private togglePinEditMode(): void {
    this._pinEditMode = !this._pinEditMode;

    if (this._pinEditMode) {
      this.enterPinEditMode();
    } else {
      this.exitPinEditMode();
    }

    this.drawDevToolButtonState(false);
  }

  private enterPinEditMode(): void {
    // 오버레이 생성
    this._editOverlay = this.add.container(0, 0).setDepth(200);

    // 상단 배너
    const bannerBg = this.add.graphics();
    bannerBg.fillStyle(0xff6b00, 0.92);
    bannerBg.fillRect(0, 0, GAME_WIDTH, 42);

    // 배너 좌측: 안내 텍스트
    const bannerText = this.add.text(16, 21,
      '📍 핀 편집 모드 [P] 종료  |  핀 드래그: 위치 조정  |  지도 클릭: 새 좌표 캡처',
      {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#fff',
        fontStyle: 'bold',
      }).setOrigin(0, 0.5);

    // 배너 우측: 선택된 핀 표시
    this._editBannerSelText = this.add.text(GAME_WIDTH - 16, 21,
      '선택: —',
      {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#ffee44',
        fontStyle: 'bold',
      }).setOrigin(1, 0.5);

    // 배너 우측: 전체 덤프 버튼
    const dumpBtnBg = this.add.graphics();
    dumpBtnBg.fillStyle(0xffffff, 0.18);
    dumpBtnBg.fillRoundedRect(GAME_WIDTH - 200, 6, 110, 28, 4);
    const dumpBtnText = this.add.text(GAME_WIDTH - 145, 20, '📋 전체 덤프', {
      fontFamily: 'monospace', fontSize: '11px', color: '#fff', fontStyle: 'bold',
    }).setOrigin(0.5);
    const dumpHit = this.add.rectangle(GAME_WIDTH - 145, 20, 110, 28, 0xffffff, 0)
      .setInteractive({ useHandCursor: true });
    dumpHit.on('pointerdown', () => this.dumpAllPinCoords());
    dumpHit.on('pointerover', () => { dumpBtnBg.clear(); dumpBtnBg.fillStyle(0xffffff, 0.32); dumpBtnBg.fillRoundedRect(GAME_WIDTH - 200, 6, 110, 28, 4); });
    dumpHit.on('pointerout',  () => { dumpBtnBg.clear(); dumpBtnBg.fillStyle(0xffffff, 0.18); dumpBtnBg.fillRoundedRect(GAME_WIDTH - 200, 6, 110, 28, 4); });

    // 하단 패널 (마우스 좌표 + 클릭 캡처)
    const panelY = MAP_DISPLAY_Y + MAP_DISPLAY_H + 8;

    // 마우스 좌표 텍스트
    this._editCoordText = this.add.text(MAP_DISPLAY_X, panelY,
      '마우스를 지도 위로 이동하세요',
      {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#ffcc44',
        backgroundColor: '#060f1eee',
        padding: { x: 6, y: 3 },
      });

    // 클릭 캡처 텍스트 (지도 빈 공간 클릭 시 업데이트)
    this._editClickCaptureText = this.add.text(MAP_DISPLAY_X, panelY + 26,
      '지도 빈 공간을 클릭하면 새 핀 좌표가 캡처됩니다',
      {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#F6D58A',
        backgroundColor: '#060f1eee',
        padding: { x: 6, y: 3 },
      });

    this._editOverlay.add([
      bannerBg, bannerText,
      this._editBannerSelText,
      dumpBtnBg, dumpBtnText, dumpHit,
      this._editCoordText,
      this._editClickCaptureText,
    ]);

    // ── 지도 빈 공간 클릭 → 새 핀 좌표 캡처 ──────────────
    this.input.on('pointerdown-edit', (pointer: Phaser.Input.Pointer) => {
      // 핀 드래그 중에는 무시 (Phaser가 drag 이벤트로 먼저 소비)
      if (!this._pinEditMode || !this._editClickCaptureText) return;
      const px = Math.round(((pointer.x - MAP_DISPLAY_X) / MAP_DISPLAY_W) * MAP_NATIVE_W);
      const py = Math.round(((pointer.y - MAP_DISPLAY_Y) / MAP_DISPLAY_H) * MAP_NATIVE_H);
      if (px >= 0 && px <= MAP_NATIVE_W && py >= 0 && py <= MAP_NATIVE_H) {
        const tsCode = `  { id: 'NEW_NODE', name: '새 지점', shortName: '새 지점', region: '지역명',\n    regionDatabaseId: 'region_id', pixelX: ${px}, pixelY: ${py},\n    spotsCount: 1, availableTypes: ['BREAKWATER'] },`;
        console.log('[WorldMap 클릭 캡처]', tsCode);
        this._editClickCaptureText.setText(`클릭 캡처: pixelX=${px}, pixelY=${py}  (콘솔에 TS 코드 출력됨)`);
        // 클립보드 복사 시도
        void navigator.clipboard.writeText(tsCode).then(() => {
          if (this._editClickCaptureText) {
            this._editClickCaptureText.setText(`✅ 클립보드 복사 완료: pixelX=${px}, pixelY=${py}`);
          }
        }).catch(() => {
          // 클립보드 API 없을 시 무시 (콘솔에는 출력됨)
        });
      }
    });

    // pointerdown 리스너 (핀 위가 아닌 지도 영역 클릭 감지)
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this._pinEditMode || !this._editClickCaptureText) return;
      const px = Math.round(((pointer.x - MAP_DISPLAY_X) / MAP_DISPLAY_W) * MAP_NATIVE_W);
      const py = Math.round(((pointer.y - MAP_DISPLAY_Y) / MAP_DISPLAY_H) * MAP_NATIVE_H);
      if (px >= 0 && px <= MAP_NATIVE_W && py >= 0 && py <= MAP_NATIVE_H) {
        const tsCode = `  { id: 'NEW_NODE', name: '새 지점', shortName: '새 지점', region: '지역명', regionDatabaseId: 'region_id', pixelX: ${px}, pixelY: ${py}, spotsCount: 1, availableTypes: ['BREAKWATER'] },`;
        console.log('[WorldMap 클릭 캡처]', `pixelX: ${px}, pixelY: ${py}`);
        this._editClickCaptureText.setText(`클릭 → pixelX=${px}, pixelY=${py}  (콘솔 출력 완료)`);
        void navigator.clipboard.writeText(tsCode).then(() => {
          if (this._editClickCaptureText) {
            this._editClickCaptureText.setText(`✅ 클립보드 복사: pixelX=${px}, pixelY=${py}`);
          }
        }).catch(() => {});
      }
    });

    // 편집 모드에서 핀 드래그 활성화
    this.pinMarkerMap.forEach(({ dot, ring, label }, nodeId) => {
      dot.setInteractive(new Phaser.Geom.Circle(0, 0, 14), Phaser.Geom.Circle.Contains);
      this.input.setDraggable(dot);

      dot.on('dragstart', () => {
        this._editSelectedId = nodeId;
        // 배너에 선택된 핀 ID 표시
        if (this._editBannerSelText) {
          this._editBannerSelText.setText(`선택: ${nodeId}`);
        }
        dot.setFillStyle(0xffffff);
        ring.setAlpha(0);
      });

      dot.on('drag', (_ptr: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        dot.setPosition(dragX, dragY);
        ring.setPosition(dragX, dragY);
        label.setPosition(dragX, dragY + 14);

        // 지도 픽셀 좌표로 변환
        const px = Math.round(((dragX - MAP_DISPLAY_X) / MAP_DISPLAY_W) * MAP_NATIVE_W);
        const py = Math.round(((dragY - MAP_DISPLAY_Y) / MAP_DISPLAY_H) * MAP_NATIVE_H);
        label.setText(`${nodeId}\npixelX:${px}, pixelY:${py}`);
        label.setFontSize(8);
        label.setColor('#ffcc44');
      });

      dot.on('dragend', (_ptr: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        const px = Math.round(((dragX - MAP_DISPLAY_X) / MAP_DISPLAY_W) * MAP_NATIVE_W);
        const py = Math.round(((dragY - MAP_DISPLAY_Y) / MAP_DISPLAY_H) * MAP_NATIVE_H);

        // _editSelectedId 활용: 배너에 확정 좌표 표시
        const selId = this._editSelectedId ?? nodeId;
        const output = `[${selId}] pixelX: ${px}, pixelY: ${py}`;
        console.log('[WorldMap 편집]', output);

        // 하단 마우스 좌표 텍스트에 결과 표시
        if (this._editCoordText) {
          this._editCoordText.setText(`✅ 드래그 확정: ${output}`);
        }
        // 배너에도 업데이트
        if (this._editBannerSelText) {
          this._editBannerSelText.setText(`확정: ${output}`);
        }

        // 클립보드 복사 시도
        const tsLine = `  pixelX: ${px}, pixelY: ${py},  // ${selId}`;
        void navigator.clipboard.writeText(tsLine).then(() => {
          if (this._editCoordText) {
            this._editCoordText.setText(`✅ 클립보드 복사: ${output}`);
          }
        }).catch(() => {});

        // 원래 노드 색으로 복원
        const node = WORLD_NODE_DATABASE.find((n: FishingSpotNode) => n.id === nodeId);
        const primaryType = node?.availableTypes[0];
        const baseColor = LEGEND_ITEMS.find((l) => l.type === primaryType)?.color ?? 0x52b788;
        dot.setFillStyle(baseColor);
        ring.setAlpha(1);
      });
    });
  }

  /** 편집 모드: 현재 모든 핀의 pixelX/Y 좌표를 콘솔에 덤프 */
  private dumpAllPinCoords(): void {
    const lines: string[] = ['// WORLD_NODE_DATABASE 현재 좌표 덤프 (드래그 반영 전 원본)'];
    WORLD_NODE_DATABASE.forEach((node: FishingSpotNode) => {
      lines.push(`  // ${node.name}  pixelX: ${node.pixelX}, pixelY: ${node.pixelY}`);
    });
    const dump = lines.join('\n');
    console.log(dump);
    if (this._editCoordText) {
      this._editCoordText.setText('📋 전체 핀 좌표 콘솔에 출력 완료 (개발자 도구 열어 확인)');
    }
    void navigator.clipboard.writeText(dump).then(() => {
      if (this._editCoordText) {
        this._editCoordText.setText('📋 전체 핀 좌표 클립보드 복사 완료');
      }
    }).catch(() => {});
  }

  private exitPinEditMode(): void {
    this._editOverlay?.destroy();
    this._editOverlay = undefined;
    this._editCoordText = undefined;
    this._editBannerSelText = undefined;
    this._editClickCaptureText = undefined;
    this._editSelectedId = undefined;

    // pointerdown 리스너 정리
    this.input.off('pointerdown');

    // 드래그 비활성화 및 원래 위치/색상 복원
    this.pinMarkerMap.forEach(({ dot, ring, label }, nodeId) => {
      this.input.setDraggable(dot, false);
      dot.removeAllListeners();

      const node = WORLD_NODE_DATABASE.find((n: FishingSpotNode) => n.id === nodeId);
      if (!node) return;
      const { x, y } = this.nodeToPinXY(node);
      const primaryType = node.availableTypes[0];
      const baseColor = LEGEND_ITEMS.find((l) => l.type === primaryType)?.color ?? 0x52b788;

      dot.setPosition(x, y).setFillStyle(baseColor);
      ring.setPosition(x, y);
      label.setPosition(x, y + 14).setText(node.shortName).setFontSize(9).setColor('#F0ECE1');

      // 편집 모드 종료 후 원래 클릭 핸들러 복원
      dot.setInteractive(new Phaser.Geom.Circle(0, 0, 14), Phaser.Geom.Circle.Contains);
      dot.on('pointerover', () => {
        dot.setFillStyle(0xffffff);
        this.showNodeTooltip(node, x, y);
      });
      dot.on('pointerout', () => {
        dot.setFillStyle(baseColor);
        this.hideTooltip();
      });
      dot.on('pointerdown', () => {
        const region = REGION_DATABASE.find((r) => r.id === node.regionDatabaseId);
        if (region) this.navigateToRegion(region, node);
      });
    });
  }

  // ═══════════════════════════════════════════════════════
  // 픽셀 지도 배경 배치
  // ═══════════════════════════════════════════════════════
  private placeMapImage(): void {
    // 지도 이미지를 지정 영역에 맞게 스케일 조정
    const scaleX = MAP_DISPLAY_W / MAP_NATIVE_W;
    const scaleY = MAP_DISPLAY_H / MAP_NATIVE_H;

    this.nationalMapImg = this.add.image(MAP_DISPLAY_X, MAP_DISPLAY_Y, MAP_IMAGE_KEY)
      .setOrigin(0, 0)
      .setScale(scaleX, scaleY)
      .setDepth(1);

    // 지도 라벨 (우하단 — 매우 작고 반투명하게)
    this.nationalMapLabel = this.add.text(MAP_DISPLAY_X + MAP_DISPLAY_W - 10, MAP_DISPLAY_Y + MAP_DISPLAY_H + 2,
      'VWorld 기반 픽셀 지도', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#1a2d40',
      }).setOrigin(1, 0).setDepth(3).setAlpha(0.4);
  }

  // ═══════════════════════════════════════════════════════
  // 핀포인트 좌표 변환 유틸
  // (webglmap_pixel.png 기준 픽셀 → 화면 표시 좌표)
  // ═══════════════════════════════════════════════════════
  private nodeToPinXY(node: FishingSpotNode): { x: number; y: number } {
    const rx = node.pixelX / MAP_NATIVE_W;
    const ry = node.pixelY / MAP_NATIVE_H;
    return {
      x: MAP_DISPLAY_X + rx * MAP_DISPLAY_W,
      y: MAP_DISPLAY_Y + ry * MAP_DISPLAY_H,
    };
  }

  // ═══════════════════════════════════════════════════════
  // 첫 방문 가이드 (188차 — tour id 'worldmap') — 전국 지도 뷰에서만
  // ═══════════════════════════════════════════════════════
  private buildTour(): TourOptions | null {
    if (this.viewState !== 'region') return null;
    const listH = REGION_DATABASE.length * 52 - 8;
    return {
      id: 'worldmap',
      alive: () => this.sys.isActive() && this.viewState === 'region',
      steps: [
        {
          text: '갈 수 있는 지역\n닫힌 곳은 이야기로 열린다',
          target: () => new Phaser.Geom.Rectangle(16, 116, 340, listH),
        },
        {
          text: '지역 고르기\n떠날 때 교통비가 든다',
          target: () => new Phaser.Geom.Rectangle(MAP_DISPLAY_X, MAP_DISPLAY_Y, MAP_DISPLAY_W, MAP_DISPLAY_H),
        },
        {
          text: '집으로\n돈이 들지 않는다',
          target: () => new Phaser.Geom.Rectangle(16, 14, 150, 34),
        },
      ],
    };
  }

  // ═══════════════════════════════════════════════════════
  // ESC 계층 복귀
  // ═══════════════════════════════════════════════════════
  private handleEsc(): void {
    if (this.isZooming) return;
    switch (this.viewState) {
      case 'areaconfirm':
        this.closeAreaConfirm();
        break;
      case 'regionmap':
        this.switchToRegionView();
        break;
      case 'region':
      default:
        // 188차 — 미저장 진행 경고(AG ⑤e). 저장은 집 침대에서만이라 여기서 타이틀로 나가면 그날 진행이
        //   사라진다. 필드 일시정지 메뉴의 [타이틀 화면]과 같은 '한 번 더' 규칙 — 3초 안에 다시 ESC.
        if (GameState.isDirty && this.time.now > this.titleEscArmedUntil) {
          this.titleEscArmedUntil = this.time.now + 3000;
          this.showFareAlert('저장되지 않은 진행이 있습니다 — ESC를 한 번 더 누르면 타이틀로 나갑니다');
          return;
        }
        this.fadeOutThen(() => this.scene.start('MainMenuScene'));
        break;
    }
  }
  /** 미저장 경고 후 '한 번 더 ESC' 유효 시각 (씬 시계 ms) — 재진입 시 0으로 시작 */
  private titleEscArmedUntil = 0;

  // ═══════════════════════════════════════════════════════
  // 지역 뷰 (REGION_SELECT)
  // ═══════════════════════════════════════════════════════
  private renderRegionView(): void {
    this.viewState = 'region';
    this.setHomeBtnVisible(true);
    this.regionContainer.removeAll(true);
    this.spotContainer.removeAll(true);
    this.pinContainer.removeAll(true);
    this.pinMarkerMap.clear();
    this.areaPinMap.clear();
    this.closeAreaConfirm();

    // 카메라 줌 초기화
    this.cameras.main.setZoom(1);
    this.cameras.main.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);

    // 전국 지도 배경 복원 (지역 뷰에서 페이드아웃했던 것 되돌림)
    this.nationalMapImg?.setVisible(true).setAlpha(1);
    this.nationalMapLabel?.setVisible(true).setAlpha(0.4);

    // ── 타이틀 영역 ─────────────────────────────────────
    // 타이틀·힌트·목록은 좌상단 홈 버튼(y 14~48) **아래**에서 시작한다 (119차 ③ 겹침 수정)
    const title = this.add.text(20, 56, '출조지 선택', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '20px',
      color: '#F6D58A',
      fontStyle: 'bold',
    });
    // 188차 — 조작 안내 줄('지역을 클릭하거나 … [ESC] 메인 메뉴')은 지웠다. 첫 방문 가이드가 짚는다.
    this.regionContainer.add([title]);

    // ── 지역 목록 (왼쪽 패널) ────────────────────────────
    REGION_DATABASE.forEach((region, idx) => {
      const itemY = 116 + idx * 52;   // 홈 버튼·타이틀·힌트 아래
      const node = WORLD_NODE_DATABASE.find((n: FishingSpotNode) => n.regionDatabaseId === region.id);
      this.addRegionListItem(region, node, itemY);
    });

    // ── 지도 위 핀포인트 마커 (데이터 기반) ──────────────
    WORLD_NODE_DATABASE.forEach((node: FishingSpotNode) => {
      this.drawWorldNodePin(node);
    });

    // ── 범례 ─────────────────────────────────────────────
    this.drawLegend();
  }

  /** 홈 버튼 표시 전환 — 좌상단 자리를 뒤로가기 버튼과 공유하므로 뷰마다 배타적으로 쓴다 */
  private setHomeBtnVisible(v: boolean): void {
    this.homeBtnParts.forEach((o) => {
      (o as unknown as { setVisible?: (b: boolean) => void }).setVisible?.(v);
      // 입력은 **이미 인터랙티브한 오브젝트**의 enabled만 토글한다 —
      // Graphics/Text에 setInteractive를 걸면 히트 영역이 없어 포인터 처리 중 터진다
      // (실측: TypeError: input.hitAreaCallback is not a function)
      if (o.input) o.input.enabled = v;
    });
  }

  /**
   * 263차 — 지역은 장 순서대로 열린다(사용자 결정). 타일맵이 있어도 그 지역을 여는 장이 오기 전에는 잠긴다.
   * 장 번호는 화면에 내지 않는다(R2 — 「아직 갈 수 없는 곳」).
   * 276차 — dev 「모든 지역 열기」(F10)가 켜져 있으면 장 잠금만 건너뛴다(지도가 없는 지역은 그대로 잠금).
   */
  private regionOpen(regionId: string): boolean {
    if (isAllRegionsOpen()) return isRegionUnlocked(regionId);
    return isRegionOpenAtChapter(regionId, StoryStore.currentChapter());
  }

  // ── 지역 리스트 아이템 ───────────────────────────────
  private addRegionListItem(region: RegionDef, node: FishingSpotNode | undefined, itemY: number): void {
    const unlocked = this.regionOpen(region.id);
    const btn = this.add.container(0, 0);

    const baseFill = unlocked ? 0x191c22 : 0x0e0f12;
    const baseStroke = unlocked ? 0x343a45 : 0x2a2f38;

    const bg = this.add.graphics();
    bg.fillStyle(baseFill, 0.9);
    bg.fillRoundedRect(16, itemY, 340, 44, 4);
    bg.lineStyle(1.5, baseStroke, 0.8);
    bg.strokeRoundedRect(16, itemY, 340, 44, 4);

    const nameText = this.add.text(40, itemY + 8, region.nameKo, {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '15px',
      color: unlocked ? '#F0ECE1' : '#5a6472',
      fontStyle: 'bold',
    });
    const subText = this.add.text(40, itemY + 26,
      unlocked
        ? `포인트 ${region.subSpotIds.length}개${node ? '  ·  ' + node.availableTypes.map((t: string) => LEGEND_ITEMS.find((l) => l.type === t)?.label ?? t).join(' / ') : ''}`
        : isRegionUnlocked(region.id) ? '아직 갈 수 없는 곳' : '준비중 — 현재 잠금',
      {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '9px',
        color: unlocked ? '#697285' : '#4a525e',
      });

    btn.add([bg, nameText, subText]);

    // 잠금 지역: 우측 자물쇠 (§8-8 — 이모지 금지, 절차 픽셀 그래픽)
    if (!unlocked) {
      btn.add(this.makeLockGlyph(338, itemY + 14, 0x8a99a6));
    }

    const hit = this.add.rectangle(186, itemY + 22, 340, 44, 0xffffff, 0)
      .setInteractive({ useHandCursor: true });

    hit.on('pointerover', () => {
      bg.clear();
      bg.fillStyle(unlocked ? 0x252931 : 0x14181f, 0.95);
      bg.fillRoundedRect(16, itemY, 340, 44, 4);
      bg.lineStyle(1.5, unlocked ? 0x4d5667 : 0x3a414c, 1);
      bg.strokeRoundedRect(16, itemY, 340, 44, 4);
      nameText.setColor(unlocked ? '#7FD6A8' : '#7a8494');
      // 지도 마커 하이라이트
      if (unlocked && node) this.highlightPin(node.id, true);
    });
    hit.on('pointerout', () => {
      bg.clear();
      bg.fillStyle(baseFill, 0.9);
      bg.fillRoundedRect(16, itemY, 340, 44, 4);
      bg.lineStyle(1.5, baseStroke, 0.8);
      bg.strokeRoundedRect(16, itemY, 340, 44, 4);
      nameText.setColor(unlocked ? '#F0ECE1' : '#5a6472');
      // 하이라이트 해제
      if (unlocked && node) this.highlightPin(node.id, false);
      this.hideTooltip();
    });
    hit.on('pointerdown', () => {
      if (!unlocked) { this.showLockedRegionAlert(region.nameKo, isRegionUnlocked(region.id)); return; }
      this.navigateToRegion(region, node);
    });
    btn.add(hit);

    this.regionContainer.add(btn);
  }

  // ── 지도 위 핀포인트 마커 그리기 ────────────────────
  private drawWorldNodePin(node: FishingSpotNode): void {
    const { x, y } = this.nodeToPinXY(node);
    const unlocked = this.regionOpen(node.regionDatabaseId);

    // 주 타입 색상 (잠금 지역은 회색)
    const primaryType = node.availableTypes[0];
    const legend = LEGEND_ITEMS.find((l) => l.type === primaryType);
    const color = unlocked ? cv(legend?.color ?? 0x4af2a1) : 0x556070;

    const dot = this.add.circle(x, y, unlocked ? 6 : 5, color).setAlpha(unlocked ? 1 : 0.7);
    // 251차 — 「모양으로도 표시」: 종류별 모양을 점 위에 그리고 둥근 점은 히트 영역으로만 남긴다
    if (unlocked && legend && shapeCuesOn()) {
      dot.setFillStyle(color, 0.001);
      const mg = this.add.graphics();
      drawMark(mg, legend.shape, x, y, 6, color);
      this.pinContainer.add(mg);
    }
    const ring = this.add.circle(x, y, 12, color, 0);
    ring.setStrokeStyle(1.5, color);

    // 펄스 애니메이션 (준비된 지역만 — 잠금 지역은 정적)
    if (unlocked) {
      this.tweens.add({
        targets: ring,
        scaleX: 2.2, scaleY: 2.2, alpha: 0,
        duration: 1600, repeat: -1, ease: 'Sine.easeOut',
      });
    } else {
      ring.setAlpha(0);
    }

    // 259차 — 지점 이름도 바탕 상자 없이 흰 테 글자(R14). 잠긴 곳은 글자만 회색
    const label = this.add.text(x, y + 14, unlocked ? node.shortName : `${node.shortName} (잠금)`,
      worldLabelStyle(9, unlocked ? {} : { ink: '#4C5361' })).setOrigin(0.5, 0);

    // 핀 인터랙션
    dot.setInteractive(new Phaser.Geom.Circle(0, 0, 14), Phaser.Geom.Circle.Contains);
    dot.on('pointerover', () => {
      dot.setFillStyle(unlocked ? 0xffffff : 0x8a95a5);
      if (unlocked) this.showNodeTooltip(node, x, y);
    });
    dot.on('pointerout', () => {
      dot.setFillStyle(color);
      this.hideTooltip();
    });
    dot.on('pointerdown', () => {
      if (!unlocked) { this.showLockedRegionAlert(node.name, isRegionUnlocked(node.regionDatabaseId)); return; }
      const region = REGION_DATABASE.find((r) => r.id === node.regionDatabaseId);
      if (region) this.navigateToRegion(region, node);
    });

    this.pinContainer.add([dot, ring, label]);
    this.pinMarkerMap.set(node.id, { dot, ring, label });
  }

  /** 잠금 지역 클릭 시 안내 — 입장 가능 지역을 하드코딩하지 않고 동적으로 나열. 263차 — 장 잠금(`exists`)이면 「아직 갈 수 없다」로(까닭은 말하지 않는다 — R2) */
  private showLockedRegionAlert(regionName: string, exists = false): void {
    const unlocked = WORLD_NODE_DATABASE
      .filter((n: FishingSpotNode) => this.regionOpen(n.regionDatabaseId))
      .map((n: FishingSpotNode) => n.name);
    const msg = exists
      ? `${regionName} 은(는) 아직 갈 수 없습니다. 지금 갈 수 있는 곳: ${unlocked.join(' · ')}`
      : `${regionName} 은(는) 아직 준비중입니다. 입장 가능: ${unlocked.join(' · ')}`;
    const alertTxt = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 56, msg, worldLabelStyle(12)).setOrigin(0.5)   // 257차 — 흰 테 글자.setDepth(400);
    this.time.delayedCall(2600, () => alertTxt.destroy());
  }

  // ── 핀 하이라이트 (리스트 hover → 지도 마커) ────────
  private highlightPin(nodeId: string, on: boolean): void {
    const marker = this.pinMarkerMap.get(nodeId);
    if (!marker) return;
    const node = WORLD_NODE_DATABASE.find((n: FishingSpotNode) => n.id === nodeId);
    const primaryType = node?.availableTypes[0];
    const baseColor = LEGEND_ITEMS.find((l) => l.type === primaryType)?.color ?? 0x52b788;

    if (on) {
      marker.dot.setFillStyle(0xffffff);
      marker.dot.setRadius(9);
      marker.label.setColor('#7FD6A8');
    } else {
      marker.dot.setFillStyle(baseColor);
      marker.dot.setRadius(6);
      marker.label.setColor('#F0ECE1');
    }
  }

  // ── 지역 클릭 → "한 지도가 확대되는" 이음새 없는 줌인 → 지역 지도 뷰 ─────
  private navigateToRegion(region: RegionDef, node: FishingSpotNode | undefined): void {
    if (this.isZooming) return;

    if (!node) { this.renderRegionMapView(region, undefined); return; }

    // 클릭된 핀 위치 = 확대의 중심점 (전국 지도 → 지역 지도로 이어지는 앵커)
    const { x, y } = this.nodeToPinXY(node);
    this.isZooming = true;

    // 리스트/범례/툴팁은 즉시 사라지게 (지도 확대에 집중)
    this.hideTooltip();
    this.tweens.add({ targets: this.regionContainer, alpha: 0, duration: 220 });

    // 전국 지도 배경 + 핀을 핀 지점 기준으로 확대하며 페이드아웃
    // → 뒤이어 등장하는 지역 지도가 "같은 지도를 더 확대한 것"처럼 보이게 함
    this.cameras.main.pan(x, y, 520, 'Cubic.easeInOut');
    this.cameras.main.zoomTo(2.4, 520, 'Cubic.easeInOut');
    this.tweens.add({ targets: [this.nationalMapImg, this.nationalMapLabel], alpha: 0, duration: 480 });
    this.tweens.add({ targets: this.pinContainer, alpha: 0, duration: 340 });

    this.time.delayedCall(540, () => {
      // 카메라/레이어 원복 (지역 지도는 자체 좌표계로 그려짐)
      this.cameras.main.setZoom(1);
      this.cameras.main.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
      this.regionContainer.setAlpha(1);
      this.pinContainer.setAlpha(1);
      this.nationalMapImg?.setVisible(false);
      this.nationalMapLabel?.setVisible(false);
      this.isZooming = false;
      this.renderRegionMapView(region, node);
    });
  }

  // ═══════════════════════════════════════════════════════
  // 지역 상세 지도 뷰 (REGION_MAP) — pixelazed 지도로 줌인 진입
  // 지도 내 세부 포인트 지정은 추후 구현 (타일맵 에셋 준비 후)
  // ═══════════════════════════════════════════════════════
  private renderRegionMapView(region: RegionDef, node: FishingSpotNode | undefined): void {
    this.viewState = 'regionmap';
    this.setHomeBtnVisible(false);
    this.regionContainer.removeAll(true);
    this.spotContainer.removeAll(true);
    this.pinContainer.removeAll(true);
    this.pinMarkerMap.clear();
    this.hideTooltip();

    // 전국 지도 배경은 숨김 상태 유지 (지역 지도가 화면을 차지)
    this.nationalMapImg?.setVisible(false);
    this.nationalMapLabel?.setVisible(false);

    // ── 지도 배치 영역 (좌측 정보 패널 오른쪽을 크게 차지) ─────
    const mapSize = 600;
    const cx = 812;                 // 지도 중심 X (정보 패널 360px 우측 여백 중앙)
    const cy = GAME_HEIGHT / 2;     // 지도 중심 Y
    const fullScale = mapSize / MAP_NATIVE_W;
    const texKey = node ? `zoom_${node.mapSlug}` : '';
    const hasMap = texKey !== '' && this.textures.exists(texKey);

    // ── 지도 프레임 (테두리) ─────────────────────────────
    const frame = this.add.graphics();
    frame.lineStyle(2, 0x343a45, 0.9);
    frame.strokeRect(cx - mapSize / 2 - 2, cy - mapSize / 2 - 2, mapSize + 4, mapSize + 4);
    this.spotContainer.add(frame);

    if (hasMap) {
      // 픽셀 지도 이미지 — 중앙에서 확대(전국 지도 줌인의 연속) 후 구역 핀 등장
      const mapImg = this.add.image(cx, cy, texKey).setOrigin(0.5);
      mapImg.setScale(fullScale * 0.62);
      mapImg.setAlpha(0.2);
      this.spotContainer.add(mapImg);

      this.tweens.add({
        targets: mapImg,
        scaleX: fullScale, scaleY: fullScale, alpha: 1,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          // 지도 확대가 끝난 뒤 출조 구역 핀 표시 (준비된 지역만)
          this.drawRegionAreaPins(region, texKey, cx, cy, fullScale);
        },
      });
    } else {
      // 지도 미준비 지역 (예: 태안) — 플레이스홀더
      const ph = this.add.graphics();
      ph.fillStyle(0x15171b, 0.95);
      ph.fillRect(cx - mapSize / 2, cy - mapSize / 2, mapSize, mapSize);
      ph.lineStyle(1, 0x383e4b, 0.8);
      for (let gx = -mapSize / 2; gx <= mapSize / 2; gx += 40) {
        ph.lineBetween(cx + gx, cy - mapSize / 2, cx + gx, cy + mapSize / 2);
        ph.lineBetween(cx - mapSize / 2, cy + gx, cx + mapSize / 2, cy + gx);
      }
      const phText = this.add.text(cx, cy, `${region.nameKo}\n지도 준비중`, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '16px', color: '#6A7487', align: 'center', lineSpacing: 8,
      }).setOrigin(0.5);
      this.spotContainer.add([ph, phText]);
    }

    // ── 좌측 정보 패널 ───────────────────────────────────
    // 뒤로가기 버튼
    const backBtn = this.add.container(0, 0);
    const backBg = this.add.graphics();
    backBg.fillStyle(0x2b3039, 0.9);
    backBg.fillRoundedRect(16, 14, 130, 30, 4);
    backBg.lineStyle(1, 0x4d5667, 0.8);
    backBg.strokeRoundedRect(16, 14, 130, 30, 4);
    const backText = this.add.text(81, 29, '← 전국 지도', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '11px', color: '#9CA3B2', fontStyle: 'bold',
    }).setOrigin(0.5);
    backBtn.add([backBg, backText]);
    const backHit = this.add.rectangle(81, 29, 130, 30, 0xffffff, 0).setInteractive({ useHandCursor: true });
    backHit.on('pointerdown', () => this.switchToRegionView());
    backHit.on('pointerover', () => backText.setColor('#F6D58A'));
    backHit.on('pointerout', () => backText.setColor('#9CA3B2'));
    backBtn.add(backHit);
    this.spotContainer.add(backBtn);

    // 지역 타이틀
    const title = this.add.text(20, 62, region.nameKo, {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '22px', color: '#F6D58A', fontStyle: 'bold',
    });
    const desc = this.add.text(20, 96, region.description, {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '11px', color: '#9CA3B2', lineSpacing: 5,
      wordWrap: { width: 320 },
    });
    this.spotContainer.add([title, desc]);

    // 출조 구역 목록 (지도 위 핀과 동일 — 좌측 리스트로도 선택 가능)
    const areas = getRegionAreaNodes(region.id);
    const hasFieldMap = areas.length > 0;

    const note = this.add.text(20, 150,
      hasFieldMap
        ? ''
        : '이 지역의 세부 낚시 포인트는\n준비중입니다 (타일맵 에셋 제작 예정).', {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '11px', color: hasFieldMap ? '#7fe6b0' : '#697285', lineSpacing: 6,
      });
    this.spotContainer.add(note);

    // 좌측 구역 선택 리스트 (핀과 연동)
    areas.forEach((area: RegionAreaNode, idx: number) => {
      const ay = 236 + idx * 60;
      const aBtn = this.add.container(0, 0);
      const aBg = this.add.graphics();
      aBg.fillStyle(0x292e37, 0.92);
      aBg.fillRoundedRect(16, ay, 330, 50, 5);
      aBg.lineStyle(1.5, 0xc9973f, 0.9);
      aBg.strokeRoundedRect(16, ay, 330, 50, 5);
      const aName = this.add.text(30, ay + 8, area.name, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '15px', color: '#F6D58A', fontStyle: 'bold',
      });
      const aDesc = this.add.text(30, ay + 30, area.desc, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '9px', color: '#F6D58A',
      });
      aBtn.add([aBg, aName, aDesc]);
      const aHit = this.add.rectangle(181, ay + 25, 330, 50, 0xffffff, 0).setInteractive({ useHandCursor: true });
      aHit.on('pointerover', () => {
        aBg.clear();
        aBg.fillStyle(0x3e4553, 0.95);
        aBg.fillRoundedRect(16, ay, 330, 50, 5);
        aBg.lineStyle(2, 0xe5a93b, 1);
        aBg.strokeRoundedRect(16, ay, 330, 50, 5);
        this.highlightAreaPin(area.id, true);
      });
      aHit.on('pointerout', () => {
        aBg.clear();
        aBg.fillStyle(0x292e37, 0.92);
        aBg.fillRoundedRect(16, ay, 330, 50, 5);
        aBg.lineStyle(1.5, 0xc9973f, 0.9);
        aBg.strokeRoundedRect(16, ay, 330, 50, 5);
        this.highlightAreaPin(area.id, false);
      });
      aHit.on('pointerdown', () => this.showAreaConfirm(region, area));
      aBtn.add(aHit);
      this.spotContainer.add(aBtn);
    });
  }

  // ═══════════════════════════════════════════════════════
  // 지역 지도 위 출조 구역 핀 (속초항/동명항 등)
  // ═══════════════════════════════════════════════════════
  /** 구역 id → 지도 위 핀 마커 참조 (리스트 hover 연동용) */
  private areaPinMap = new Map<string, {
    dot: Phaser.GameObjects.Arc; ring: Phaser.GameObjects.Arc; label: Phaser.GameObjects.Container;
  }>();

  private drawRegionAreaPins(
    region: RegionDef, texKey: string, cx: number, cy: number, fullScale: number,
  ): void {
    this.areaPinMap.clear();
    const areas = getRegionAreaNodes(region.id);
    if (areas.length === 0) return;

    // 지역 지도 원본 해상도 (핀 픽셀 좌표 기준)
    const src = this.textures.get(texKey).getSourceImage() as HTMLImageElement;
    const nativeW = src?.width || MAP_NATIVE_W;
    const nativeH = src?.height || MAP_NATIVE_H;

    for (const area of areas) {
      // 원본 픽셀 → 화면 좌표 (지도 중심 기준)
      const x = cx + (area.pixelX - nativeW / 2) * fullScale;
      const y = cy + (area.pixelY - nativeH / 2) * fullScale;

      const color = 0x00d2ff;
      const ring = this.add.circle(x, y, 13, color, 0).setStrokeStyle(2, color, 0.9);
      const dot = this.add.circle(x, y, 7, color).setStrokeStyle(2, 0xffffff, 0.95);
      this.tweens.add({ targets: ring, scale: 2.0, alpha: 0, duration: 1500, repeat: -1, ease: 'Sine.easeOut' });

      // 라벨 (이름표)
      const labelBox = this.add.container(x, y - 26);
      const lblBg = this.add.graphics();
      const lblText = this.add.text(0, 0, area.name, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '13px', color: '#ffffff', fontStyle: 'bold',
      }).setOrigin(0.5);
      const w = lblText.width + 16;
      lblBg.fillStyle(0x16181d, 0.92);
      lblBg.fillRoundedRect(-w / 2, -12, w, 24, 4);
      lblBg.lineStyle(1.5, color, 0.9);
      lblBg.strokeRoundedRect(-w / 2, -12, w, 24, 4);
      labelBox.add([lblBg, lblText]);

      // 등장 연출 (fade + pop)
      [dot, ring, labelBox].forEach((o) => o.setAlpha(0));
      dot.setScale(0.4);
      this.tweens.add({ targets: dot, alpha: 1, scale: 1, duration: 260, ease: 'Back.easeOut' });
      this.tweens.add({ targets: [ring, labelBox], alpha: 1, duration: 320 });

      dot.setInteractive(new Phaser.Geom.Circle(0, 0, 15), Phaser.Geom.Circle.Contains);
      dot.on('pointerover', () => { dot.setFillStyle(0xffffff); this.highlightAreaPin(area.id, true); });
      dot.on('pointerout', () => { dot.setFillStyle(color); this.highlightAreaPin(area.id, false); });
      dot.on('pointerdown', () => this.showAreaConfirm(region, area));

      this.spotContainer.add([ring, dot, labelBox]);
      this.areaPinMap.set(area.id, { dot, ring, label: labelBox });
    }
  }

  private highlightAreaPin(areaId: string, on: boolean): void {
    const m = this.areaPinMap.get(areaId);
    if (!m) return;
    m.dot.setFillStyle(on ? 0xffffff : 0x00d2ff);
    m.dot.setScale(on ? 1.35 : 1);
    m.label.setScale(on ? 1.1 : 1);
  }

  // ═══════════════════════════════════════════════════════
  // 출조 구역 확인 팝업 (예 / 아니오)
  // ═══════════════════════════════════════════════════════
  private showAreaConfirm(region: RegionDef, area: RegionAreaNode): void {
    if (this.areaConfirmContainer) return;
    this.viewState = 'areaconfirm';
    this.hideTooltip();

    const W = GAME_WIDTH, H = GAME_HEIGHT;
    const c = this.add.container(0, 0).setDepth(500);

    // 딤 배경
    const dim = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.62)
      .setInteractive();  // 뒤 클릭 차단
    c.add(dim);

    // 진입 가능 여부 (필드 타일맵 미제작 지역은 설명만 제공하고 출조 차단)
    const canEnter = area.enterable !== false;

    // ── 카드 (특성 상세 줄 수에 맞춰 높이 가변) ──
    const detailLines = area.details ?? [];
    const cardW = 560;
    const headerH = 96;                       // 이름 + 요약(수심/밑걸림)
    // 상세 줄은 wordWrap으로 2줄이 될 수 있다 — 고정 피치(21px) 가정이 겹침의 원인이었다.
    // 먼저 텍스트를 만들어 **실측 높이**로 카드 높이를 산출한다 (119차 ③).
    const DETAIL_GAP = 6;
    const detailTexts = detailLines.map((line) => this.add.text(0, 0, `· ${line}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#DCD8CE',
      wordWrap: { width: cardW - 56 },
    }));
    const detailH = detailTexts.length > 0
      ? detailTexts.reduce((sum, t) => sum + t.height + DETAIL_GAP, 0) + 16
      : 0;
    const footerH = 96;                       // 질문 + 버튼
    const cardH = headerH + detailH + footerH;
    const cardX = W / 2 - cardW / 2, cardY = H / 2 - cardH / 2;
    const card = this.add.graphics();
    card.fillStyle(0x121418, 0.98);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 8);
    card.lineStyle(2, canEnter ? 0xc9973f : 0x8a6a2a, 1);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 8);
    c.add(card);

    // 이름 + 한 줄 설명
    const q1 = this.add.text(W / 2, cardY + 30, area.name, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '22px',
      color: canEnter ? '#7FD6A8' : '#ffcc44', fontStyle: 'bold',
    }).setOrigin(0.5);
    const q1b = this.add.text(W / 2, cardY + 56, area.desc, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#BABFC9',
    }).setOrigin(0.5);
    c.add([q1, q1b]);

    // 요약 배지 라인 — 수심/밑걸림
    const summaryBits: string[] = [];
    if (area.depthRangeM) summaryBits.push(`수심 ${area.depthRangeM[0]}~${area.depthRangeM[1]}m`);
    if (area.snagRisk) summaryBits.push(SNAG_RISK_LABEL[area.snagRisk]);
    if (summaryBits.length > 0) {
      const sum = this.add.text(W / 2, cardY + 78, summaryBits.join('   ·   '), {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px',
        color: area.snagRisk === 'high' ? '#ff9a6b' : '#7fe6b0',
      }).setOrigin(0.5);
      c.add(sum);
    }

    // 특성 상세 (리서치 기반 낚시터 설명)
    if (detailTexts.length > 0) {
      const sep = this.add.graphics();
      sep.lineStyle(1, 0x4d5667, 0.6);
      sep.lineBetween(cardX + 24, cardY + headerH - 2, cardX + cardW - 24, cardY + headerH - 2);
      c.add(sep);
      let dy = cardY + headerH + 10;
      detailTexts.forEach((t) => {
        t.setPosition(cardX + 28, dy);
        c.add(t);
        dy += t.height + DETAIL_GAP;
      });
    }

    const q2 = this.add.text(W / 2, cardY + headerH + detailH + 14,
      canEnter ? '해당 구역으로 출조하시겠습니까?' : '필드 지도 준비중 — 타일맵 제작 후 출조할 수 있습니다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px',
        color: canEnter ? '#F0ECE1' : '#c8a060',
      }).setOrigin(0.5);
    c.add(q2);

    // [아니오] 버튼
    const noBtn = this.add.container(W / 2 - 90, cardY + cardH - 40);
    const noBg = this.add.graphics();
    noBg.fillStyle(0x2b3039, 0.95); noBg.fillRoundedRect(-72, -20, 144, 40, 5);
    noBg.lineStyle(1.5, 0x5b6579, 0.9); noBg.strokeRoundedRect(-72, -20, 144, 40, 5);
    const noText = this.add.text(0, 0, '아니오', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#9CA3B2', fontStyle: 'bold',
    }).setOrigin(0.5);
    noBtn.add([noBg, noText]);
    noBtn.setInteractive(new Phaser.Geom.Rectangle(-72, -20, 144, 40), Phaser.Geom.Rectangle.Contains);
    noBtn.on('pointerover', () => noText.setColor('#F0ECE1'));
    noBtn.on('pointerout', () => noText.setColor('#9CA3B2'));
    noBtn.on('pointerdown', () => this.closeAreaConfirm());
    c.add(noBtn);

    // [예] 버튼 — 필드 미준비(enterable === false) 구역은 비활성 표시로 진입 차단
    const yesBtn = this.add.container(W / 2 + 90, cardY + cardH - 40);
    const yesBg = this.add.graphics();
    if (canEnter) {
      yesBg.fillStyle(0x0d4a2e, 0.97); yesBg.fillRoundedRect(-72, -20, 144, 40, 5);
      yesBg.lineStyle(2, 0x52b788, 1); yesBg.strokeRoundedRect(-72, -20, 144, 40, 5);
    } else {
      yesBg.fillStyle(0x23272f, 0.95); yesBg.fillRoundedRect(-72, -20, 144, 40, 5);
      yesBg.lineStyle(1.5, 0x3a4a58, 0.9); yesBg.strokeRoundedRect(-72, -20, 144, 40, 5);
    }
    const yesText = this.add.text(0, 0, canEnter ? '예, 출조하기 ▶' : '준비중', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px',
      color: canEnter ? '#7FD6A8' : '#60697B', fontStyle: 'bold',
    }).setOrigin(0.5);
    yesBtn.add([yesBg, yesText]);
    if (canEnter) {
      yesBtn.setInteractive(new Phaser.Geom.Rectangle(-72, -20, 144, 40), Phaser.Geom.Rectangle.Contains);
      yesBtn.on('pointerover', () => {
        yesBg.clear(); yesBg.fillStyle(0x1a6a3e, 0.97); yesBg.fillRoundedRect(-72, -20, 144, 40, 5);
        yesBg.lineStyle(2, 0x52b788, 1); yesBg.strokeRoundedRect(-72, -20, 144, 40, 5);
      });
      yesBtn.on('pointerout', () => {
        yesBg.clear(); yesBg.fillStyle(0x0d4a2e, 0.97); yesBg.fillRoundedRect(-72, -20, 144, 40, 5);
        yesBg.lineStyle(2, 0x52b788, 1); yesBg.strokeRoundedRect(-72, -20, 144, 40, 5);
      });
      yesBtn.on('pointerdown', () => this.enterFieldArea(region, area));
    }
    c.add(yesBtn);

    // 188차 — '[ESC] 취소' 안내 줄은 지웠다(카드에 취소 버튼이 있다)

    // 등장 연출
    c.setScale(0.9); c.setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 180, ease: 'Back.easeOut' });

    this.areaConfirmContainer = c;
  }

  private closeAreaConfirm(): void {
    if (this.areaConfirmContainer) {
      this.areaConfirmContainer.destroy();
      this.areaConfirmContainer = undefined;
    }
    if (this.viewState === 'areaconfirm') this.viewState = 'regionmap';
  }

  /** '예' 확정 → 교통비 차감 → RegionFieldScene(해당 구역 맵)로 입장 (HOMETOWN_HOME_SPEC §3) */
  private enterFieldArea(region: RegionDef, area: RegionAreaNode): void {
    // 전환 중 재클릭 가드 — 요금 차감보다 먼저 (없으면 페이드 중 더블클릭에 요금이 이중 차감된다)
    if (this.isTransitioning) return;
    // 출조 요금 (일괄 — TransportProfile 확장 자리). 잔액 부족 시 출조 불가.
    const coins = GameState.player.inventory.coins;
    // 219차 — 프롤로그(첫 장보기 · 판매) 중에 차비가 모자라면 오도 가도 못 한다 → 그때만 차비를 받지 않는다
    const fare = inPrologue() && coins < computeTravelFare(region.id) ? 0 : computeTravelFare(region.id);
    if (coins < fare) {
      playSfx('deny');
      this.showFareAlert(`교통비가 부족합니다 (₩${fare.toLocaleString()}) — 보유 ₩${coins.toLocaleString()}`);
      return;
    }
    playSfx('travel');
    GameState.addCoins(-fare, true, 'travel');   // 211차 — 하루 기록(구: 직접 대입)
    GameState.applyVitalsAction('travel');   // 125차 — 지역 간 이동(출조) 행동 비용
    GameState.markDirty();

    GameState.setCurrentSpot(area.id);
    this.fadeOutThen(() => {
      // 219차 — 검은 화면 대신 「Loading...」 가림막을 먼저 그리고 지역을 연다
      showLoadingThen('맵 불러오는 중', () => whenPlayerSheetReady(() => this.scene.start('RegionFieldScene', { region: region.id, mapId: area.fieldMapId }), () => setLoadingStage('캐릭터 준비 중')));
    });
  }

  /**
   * 씬 전환 공용 안전망 — 페이드아웃 후 action 실행 (RegionFieldScene.fadeOutThen과 동일 패턴).
   * camerafadeoutcomplete가 오지 않는 엣지 케이스(fadeIn 중 재fadeOut 등)를 폴백 타이머로
   * 방어해 **'집으로 돌아가기' 등에서 검정 화면 멈춤을 원천 차단**한다. 이중 클릭도 가드.
   */
  private isTransitioning = false;
  private fadeOutThen(action: () => void, fadeMs = 300): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    let done = false;
    const run = (): void => {
      if (done) return;
      done = true;
      action();
    };
    this.cameras.main.once('camerafadeoutcomplete', run);
    this.cameras.main.fadeOut(fadeMs, 0, 10, 20);
    this.time.delayedCall(fadeMs + 150, run);   // 폴백 — 이벤트 미발화 방어
  }

  /** 요금 관련 알림 토스트 */
  private fareAlertText?: Phaser.GameObjects.Text;
  private showFareAlert(msg: string): void {
    this.fareAlertText?.destroy();
    this.fareAlertText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 90, msg, worldLabelStyle(14, { ink: WORLD_LABEL_WARN })).setOrigin(0.5)   // 257차 — 흰 테 글자.setDepth(300);
    this.time.delayedCall(2600, () => { this.fareAlertText?.destroy(); this.fareAlertText = undefined; });
  }

  /** 홈타운(집) 귀가 — 무료 (TUNING.travel.returnFareKrw = 0, 하루 왕복권 개념) */
  private goHome(): void {
    this.fadeOutThen(() => {
      showLoadingThen('맵 불러오는 중', () => whenPlayerSheetReady(() => this.scene.start('RegionFieldScene', { region: 'hometown' }), () => setLoadingStage('캐릭터 준비 중')));
    }, 280);
  }

  /**
   * 잠금 표시 자물쇠 — 2px 격자 절차 픽셀(§8-8: 이모지 금지 / 절차 픽셀 그래픽은 허용).
   * 고리(위 아치) + 몸통 + 열쇠구멍.
   */
  private makeLockGlyph(x: number, y: number, color: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics({ x, y });
    g.fillStyle(color, 0.9);
    g.fillRect(2, 0, 2, 2); g.fillRect(8, 0, 2, 2);          // 고리 어깨
    g.fillRect(4, -2, 4, 2);                                   // 고리 윗변
    g.fillRect(2, 2, 2, 2); g.fillRect(8, 2, 2, 2);
    g.fillRect(0, 4, 12, 9);                                   // 몸통
    g.fillStyle(0x13151a, 1);
    g.fillRect(5, 7, 2, 3);                                    // 열쇠구멍
    return g;
  }

  private switchToRegionView(): void {
    this.hideTooltip();
    this.renderRegionView();
  }

  // ═══════════════════════════════════════════════════════
  // 범례
  // ═══════════════════════════════════════════════════════
  private drawLegend(): void {
    const lx = GAME_WIDTH - 140;
    const ly = GAME_HEIGHT - 130;

    // 198차 — 제목이 판 윗변에 걸쳐 있었다(겹침 감사) → 판을 제목 띠(14px)만큼 위로 늘린다
    const bgG = this.add.graphics();
    bgG.fillStyle(0x0f1115, 0.88);
    bgG.fillRoundedRect(lx - 10, LEGEND_TOP_Y, 132, LEGEND_ITEMS.length * 22 + 38, 4);
    bgG.lineStyle(1, 0x343a45, 0.7);
    bgG.strokeRoundedRect(lx - 10, LEGEND_TOP_Y, 132, LEGEND_ITEMS.length * 22 + 38, 4);
    tagUiRect(bgG, 'worldmap.legend', lx - 10, LEGEND_TOP_Y, 132, LEGEND_ITEMS.length * 22 + 38);   // 199차 — 겹침 감사

    const legendTitle = this.add.text(lx + 50, ly - 4, '낚시 유형', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '9px', color: '#F6D58A', fontStyle: 'bold',
    }).setOrigin(0.5, 1);

    this.regionContainer.add([bgG, legendTitle]);

    LEGEND_ITEMS.forEach((item, i) => {
      const dot = this.add.graphics();
      drawMark(dot, shapeCuesOn() ? item.shape : 'circle', lx + 6, ly + i * 22 + 6, 5, cv(item.color));
      const label = this.add.text(lx + 18, ly + i * 22 - 1, item.label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '10px', color: '#ABB1BD',
      });
      this.regionContainer.add([dot, label]);
    });
  }

  // ═══════════════════════════════════════════════════════
  // 툴팁
  // ═══════════════════════════════════════════════════════
  private createTooltipContainer(): void {
    this.tooltipContainer = this.add.container(0, 0).setDepth(300).setVisible(false);

    const bg = this.add.graphics();
    const titleTxt = this.add.text(12, 10, '', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '13px', color: '#F6D58A', fontStyle: 'bold',
    });
    const bodyTxt = this.add.text(12, 30, '', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '10px', color: '#F0ECE1', lineSpacing: 4,
      wordWrap: { width: 200 },
    });
    // 본문(bodyTxt)이 3~4줄로 늘어나면 고정 y=76은 겹친다 — showXxxTooltip에서 흐름 배치한다
    const typeLine = this.add.text(12, 76, '', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '10px', color: '#9CA3B2',
    });
    this.tooltipContainer.add([bg, titleTxt, bodyTxt, typeLine]);
  }

  private showNodeTooltip(node: FishingSpotNode, x: number, y: number): void {
    if (!this.tooltipContainer) return;

    let px = x + 15;
    let py = y - 90;
    if (px + 230 > GAME_WIDTH) px = x - 245;
    if (py < 10) py = y + 15;

    this.tooltipContainer.setPosition(px, py);

    const bg = this.tooltipContainer.getAt(0) as Phaser.GameObjects.Graphics;
    bg.clear();
    bg.fillStyle(0x0f1114, 0.96);
    bg.fillRoundedRect(0, 0, 230, 100, 4);
    bg.lineStyle(1.5, 0x52b788, 0.9);
    bg.strokeRoundedRect(0, 0, 230, 100, 4);

    (this.tooltipContainer.getAt(1) as Phaser.GameObjects.Text).setText(node.name);
    (this.tooltipContainer.getAt(2) as Phaser.GameObjects.Text).setText(
      `포인트 ${node.spotsCount}개  ·  ${node.region}`
    );
    const typeLabels = node.availableTypes
      .map((t: string) => LEGEND_ITEMS.find((l) => l.type === t)?.label ?? t).join(' / ');
    (this.tooltipContainer.getAt(3) as Phaser.GameObjects.Text).setText(`낚시 유형: ${typeLabels}`);

    this.tooltipContainer.setVisible(true);
  }

  private hideTooltip(): void {
    this.tooltipContainer?.setVisible(false);
  }

  // ── 개발자 도구 진입 버튼 관련 ────────────────────────
  private createDevToolToggleButton(): void {
    const bx = GAME_WIDTH - 150;
    const bw = 132;
    const bh = 32;
    // 198차 — 고정 y(GAME_HEIGHT − 170)는 범례 판·제목을 덮었다(겹침 감사) → 범례 윗변 위 8px
    const by = LEGEND_TOP_Y - 8 - bh;

    this._devToolBtnBg = this.add.graphics().setDepth(250);
    this._devToolBtnText = this.add.text(bx + bw / 2, by + bh / 2, 'Dev Tool (P)', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '11px',
      color: '#ABB1BD',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(251);

    this._devToolBtnHit = this.add.rectangle(bx + bw / 2, by + bh / 2, bw, bh, 0xffffff, 0)
      .setOrigin(0.5)
      .setDepth(252)
      .setInteractive({ useHandCursor: true });

    this._devToolBtnHit.on('pointerdown', () => {
      this.togglePinEditMode();
    });

    this._devToolBtnHit.on('pointerover', () => {
      if (this._pinEditMode) return;
      this.drawDevToolButtonState(true);
    });

    this._devToolBtnHit.on('pointerout', () => {
      if (this._pinEditMode) return;
      this.drawDevToolButtonState(false);
    });

    this.drawDevToolButtonState(false);
  }

  private drawDevToolButtonState(hover: boolean): void {
    if (!this._devToolBtnBg || !this._devToolBtnText) return;
    this._devToolBtnBg.clear();

    const bx = GAME_WIDTH - 150;
    const bw = 132;
    const bh = 32;
    const by = LEGEND_TOP_Y - 8 - bh;   // 198차 — 생성부와 같은 자리(범례 판 위)

    if (this._pinEditMode) {
      // 활성화 상태 (오렌지 배너 테마색)
      this._devToolBtnBg.fillStyle(0xff6b00, 0.95);
      this._devToolBtnBg.fillRoundedRect(bx, by, bw, bh, 4);
      this._devToolBtnBg.lineStyle(1.5, 0xffcc44, 1);
      this._devToolBtnBg.strokeRoundedRect(bx, by, bw, bh, 4);
      this._devToolBtnText.setColor('#ffffff');
      this._devToolBtnText.setText('Dev Tool ON');
    } else {
      // 비활성화 상태 (일반 버튼)
      const bgColor = hover ? 0x252931 : 0x21242b;
      const strokeColor = hover ? 0xe5a93b : 0x4d5667;
      const textColor = hover ? '#E5A93B' : '#ABB1BD';

      this._devToolBtnBg.fillStyle(bgColor, 0.9);
      this._devToolBtnBg.fillRoundedRect(bx, by, bw, bh, 4);
      this._devToolBtnBg.lineStyle(1.5, strokeColor, 0.8);
      this._devToolBtnBg.strokeRoundedRect(bx, by, bw, bh, 4);
      this._devToolBtnText.setColor(textColor);
      this._devToolBtnText.setText('Dev Tool (P)');
    }
  }
}
