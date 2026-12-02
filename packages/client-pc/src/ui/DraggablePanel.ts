/**
 * @file DraggablePanel.ts
 * @description 드래그 이동 가능한 공통 팝업 패널 베이스
 *
 * 모든 단축키 팝업(인벤토리/스테이터스/장비/활용/상점/다이얼로그)의 공통 기반:
 *  - 헤더 드래그로 위치 이동 (화면 밖으로 나가지 않게 클램프)
 *  - 우측 상단 X 버튼 / (씬에서) ESC 최상단 우선 닫기
 *  - 패널 클릭 시 최상단으로 올라옴 (bringToTop)
 *  - 화면 고정(scrollFactor 0) 히트 영역 보정
 *
 * 히트 영역 보정 배경: Phaser는 컨테이너 "자식"의 입력 판정에 자식 자신의
 * scrollFactor(기본 1)를 사용한다. 화면 고정 UI(컨테이너 scrollFactor 0) 안의
 * 자식이 scrollFactor 1이면, 카메라가 스크롤된 만큼 클릭 판정이 어긋난다.
 * → applyScreenFixed()로 트리 전체에 scrollFactor 0을 재귀 적용해야 한다.
 *
 * 259차 — 안전망: 자기 컨테이너를 비우고 다시 그리는 보드(제작 보드 등)는 새 자식이 scrollFactor 1로 태어난다.
 * 필드처럼 카메라가 움직인 씬에서는 첫 클릭 뒤로 모든 클릭이 카메라 이동량만큼 어긋나 「아무것도 안 눌린다」(제작 창 실측).
 * 그래서 패널은 매 프레임 끝(`postupdate`)에 트리를 훑어 0이 아닌 것만 0으로 고친다(`ensureScreenFixed`).
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { paintHudPanel, paintPixelClose, paintTitleMark, titleColor, titleLook, type TitleLook } from './HudPanelStyle.js';
import type { UiSkin } from './UiTheme.js';
import { auditTextBottom } from './TextFit.js';
import { handCursorCss } from './GameCursor.js';
import { playSfx } from '../audio/SfxBank.js';

/** 화면 고정 컨테이너 트리 전체에 scrollFactor 0 재귀 적용 (입력 판정 어긋남 방지) */
export function applyScreenFixed(root: Phaser.GameObjects.Container): void {
  root.setScrollFactor(0);
  const walk = (c: Phaser.GameObjects.Container): void => {
    for (const child of c.getAll()) {
      const sf = child as unknown as { setScrollFactor?: (v: number) => unknown };
      sf.setScrollFactor?.(0);
      if (child instanceof Phaser.GameObjects.Container) walk(child);
    }
  };
  walk(root);
}

/**
 * 259차 — `applyScreenFixed`의 가벼운 판: 0이 아닌 것만 고친다(읽기만 하는 비용 — 매 프레임 불러도 된다).
 * @returns 고친 개수
 */
export function ensureScreenFixed(root: Phaser.GameObjects.Container): number {
  let fixed = 0;
  if (root.scrollFactorX !== 0 || root.scrollFactorY !== 0) { root.setScrollFactor(0); fixed++; }
  const walk = (c: Phaser.GameObjects.Container): void => {
    for (const child of c.list) {
      const o = child as unknown as { scrollFactorX?: number; scrollFactorY?: number; setScrollFactor?: (v: number) => unknown };
      if (o.setScrollFactor && (o.scrollFactorX !== 0 || o.scrollFactorY !== 0)) { o.setScrollFactor(0); fixed++; }
      if (child instanceof Phaser.GameObjects.Container) walk(child);
    }
  };
  walk(root);
  return fixed;
}

/**
 * hover 중인 버튼의 손 커서를 다시 세운다 (118차 실측 버그).
 *
 * Phaser의 `InputManager.resetCursor`는 **`useHandCursor` 객체가 파괴되기만 하면** 캔버스 커서를
 * 기본값으로 되돌린다(그 객체가 포인터 아래 있었는지와 무관). 그래서 "버튼을 눌러 팝업을 열고/닫거나,
 * 버튼 자신을 재생성"하면 포인터가 여전히 버튼 위인데도 손 커서가 풀린다 — 포인터가 나갔다 들어오기
 * 전까지 `pointerover`가 다시 오지 않으므로 복구되지 않는다.
 * 그런 동작 직후에 이 함수를 호출한다.
 * 250차 — 손 커서는 게임 포인터(찌 화살 + 흰 테 · `ui/GameCursor`)다. 키워드 `'pointer'`를 직접 넣지 않는다.
 */
export function restoreHandCursor(scene: Phaser.Scene): void {
  const canvas = scene.input?.manager?.canvas;
  if (canvas) canvas.style.cursor = handCursorCss();
}

export interface DraggablePanelConfig {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  /** X 버튼/ESC 등으로 닫힐 때 호출 (씬이 destroy + 스택 제거 담당) */
  onClose: () => void;
  /** true면 패널 뒤 전체 화면 딤 (모달) */
  dim?: boolean;
  depth?: number;
  /** 헤더 우측 X 버튼 숨김 (기본 표시) */
  hideClose?: boolean;
  /** 335차 — 창 재질(기본 금속). 종이 · 나무는 그 창 안쪽 글자색도 함께 맞춘 창만 쓴다 */
  skin?: UiSkin;
  /** 252차 — 열기 · 닫기 소리(기본 켬). 대화창처럼 제 소리를 따로 내는 창은 끈다 */
  sound?: boolean;
}

/**
 * 252차 — 창 열기 · 닫기 소리. 창을 **다시 만드는** 경우(크기 바꾸기 · 통째 재구성 — 닫고 곧바로 같은 자리에 연다)는
 * 소리를 내지 않는다: 닫기 소리는 40ms 뒤에 내고, 그 사이 새 창이 열리면 둘 다 거둔다.
 */
const PANEL_SFX_GRACE_MS = 40;
let pendingClose: ReturnType<typeof setTimeout> | null = null;
function panelOpened(): void {
  if (pendingClose) { clearTimeout(pendingClose); pendingClose = null; return; }   // 다시 만들기
  playSfx('panel_open');
}
function panelClosed(): void {
  if (pendingClose) clearTimeout(pendingClose);
  pendingClose = setTimeout(() => { pendingClose = null; playSfx('panel_close'); }, PANEL_SFX_GRACE_MS);
}

const HEADER_H = 32;
/** 335차 — 제목 띠의 세로 가운데(띠는 테두리 3px 안쪽에서 29px) */
const TITLE_MID_Y = 17;

/**
 * 팝업 depth 밴드 — 정적 depth는 "처음 열릴 때의 초기 서열"일 뿐이고,
 * 상호작용(클릭) 시 같은 밴드 안에서 동적으로 최상단이 된다 (76차 z-order 규칙):
 *  - 일반 팝업 밴드 [800, 899): 인벤토리/장비/상점/쿨러/상세보기 등 — 서로 자유 전환
 *  - 모달 밴드 [900, ∞): 손질/회썰기/가이드/확인·수량 다이얼로그 — dim이 아래 입력을 흡수
 * 일반 팝업은 모달 밴드 위로 절대 올라가지 않는다 (다이얼로그가 항상 최상단 보장).
 */
const MODAL_BAND_MIN = 900;

export class DraggablePanel extends Phaser.GameObjects.Container {
  /**
   * 열려 있는 팝업 레지스트리 (150차) — 텍스트가 창 아래 경계에 걸리는지 **전수 조사**하는 데 쓴다.
   * 가로 넘침은 `enforceTextBounds`가 자동으로 고치지만 세로는 잘라 낼 수 없어 배치를 고쳐야 한다.
   */
  static readonly open = new Set<DraggablePanel>();

  protected panelW: number;
  protected panelH: number;
  protected requestClose: () => void;
  /** 헤더 타이틀 텍스트 — setTitle()로 동적 갱신 가능 */
  protected titleText!: Phaser.GameObjects.Text;
  /** 제목 표식(342차 — 왼쪽 황동 띠 · HUD 창과 같은 한 벌. 종이 창은 335차의 황동 명판 그대로) */
  private titlePlateG!: Phaser.GameObjects.Graphics;
  private readonly titleLookV: TitleLook;

  private dimRect?: Phaser.GameObjects.Rectangle;
  /** 생성 시 지정된 기준 depth — 밴드 판정 기준 (동적 최상단은 이 밴드 안에서만 이동) */
  private readonly zBase: number;
  private dragActive = false;
  private dragOffX = 0;
  private dragOffY = 0;
  private moveHandler: (p: Phaser.Input.Pointer) => void;
  private upHandler: () => void;
  private focusDownHandler: (p: Phaser.Input.Pointer) => void;
  /**
   * 244차 — 이 클릭(pointerdown의 `downTime`)으로 새로 연 창이 있으면 그 값. 같은 클릭을 받은 다른 창이
   * 「눌린 창은 맨 위로」로 포커스를 되가져가지 않게 한다 — 가방 우클릭 「상세보기」가 연 상세 창이
   * 곧바로 가방 창 아래로 깔려 반쯤 가려졌다(실측 상세 881 · 가방 882).
   */
  private static openedOnDown = -1;
  /** 252차 — 열기 · 닫기 소리를 내는 창인가 */
  private readonly sfx: boolean;
  /** 259차 — 매 프레임 끝 화면 고정 안전망(다시 그린 자식) */
  private readonly fixHandler = (): void => { if (this.active) ensureScreenFixed(this); };

  constructor(scene: Phaser.Scene, cfg: DraggablePanelConfig) {
    super(scene, cfg.x, cfg.y);
    this.panelW = cfg.width;
    this.panelH = cfg.height;
    this.requestClose = cfg.onClose;
    this.zBase = cfg.depth ?? 800;
    this.titleLookV = titleLook(cfg.skin);
    this.sfx = cfg.sound !== false;
    if (this.sfx) panelOpened();
    DraggablePanel.open.add(this);
    this.setDepth(this.zBase);
    this.setScrollFactor(0);

    // ── 모달 딤 (패널과 별개로 화면 전체 고정 — 드래그와 무관) ──
    if (cfg.dim) {
      this.dimRect = scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.5)
        .setScrollFactor(0)
        .setDepth(this.depth - 1)
        .setInteractive();
    }

    // ── 패널 프레임 (143차 — HUD 공용 문법으로 통일) ──
    //  구 구현은 팝업만 둥근 남색 사각형이라 HUD(상태/미니맵/퀵슬롯)와 문법이 달랐다.
    //  paintHudPanel 하나로 그리면 모든 창이 같은 프레임·베벨·스터드를 쓴다.
    const bg = scene.add.graphics();
    paintHudPanel(bg, 0, 0, this.panelW, this.panelH, { alpha: 0.95, headerH: HEADER_H - 3, skin: cfg.skin });
    this.add(bg);

    // 패널 빈 공간 클릭 → 최상단으로 (자식 인터랙션 요소가 우선 처리됨)
    const basePlate = scene.add.rectangle(this.panelW / 2, this.panelH / 2, this.panelW, this.panelH, 0xffffff, 0.001)
      .setInteractive();
    basePlate.on('pointerdown', () => this.bringSelfToTop());
    this.add(basePlate);

    // ── 헤더 (드래그 존) — 밴드는 paintHudPanel이 그렸다 ──
    //  342차 — 제목은 왼쪽 황동 띠 + 밝은 굵은 글자(사용자 지시 — HUD 창과 같게). 표식 너비는 글자를 따라간다 — 언어를 바꿔도
    this.titlePlateG = scene.add.graphics();
    this.add(this.titlePlateG);
    this.titleText = scene.add.text(18, TITLE_MID_Y, cfg.title, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: titleColor(this.titleLookV), fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    this.add(this.titleText);
    const setTitleText = this.titleText.setText.bind(this.titleText);
    this.titleText.setText = (value: string | string[]) => { const r = setTitleText(value); this.paintTitlePlate(); return r; };
    this.paintTitlePlate();

    const dragZone = scene.add.rectangle((this.panelW - 44) / 2, HEADER_H / 2, this.panelW - 44, HEADER_H, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    dragZone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragActive = true;
      this.dragOffX = p.x - this.x;
      this.dragOffY = p.y - this.y;
      this.bringSelfToTop();
    });
    this.add(dragZone);

    // ── 닫기 버튼 ──
    if (!cfg.hideClose) {
      //  335차 — 닫기는 픽셀 X(글자 「✕」는 글꼴마다 굵기가 달랐다). 누르는 자리는 22 × 22
      const cx = this.panelW - 20, cy = TITLE_MID_Y;
      const closeG = scene.add.graphics();
      const paintClose = (hot: boolean): void => { closeG.clear(); paintPixelClose(closeG, cx - 1, cy, hot ? 0xff8a78 : (cfg.skin === 'paper' ? 0x6a5840 : 0x9ea5b4)); };
      paintClose(false);
      const closeHit = scene.add.rectangle(cx, cy, 22, 22, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      closeHit.on('pointerover', () => paintClose(true));
      closeHit.on('pointerout', () => paintClose(false));
      closeHit.on('pointerdown', () => this.requestClose());
      this.add([closeG, closeHit]);
    }

    // ── 드래그 이동 핸들러 (씬 레벨) ──
    this.moveHandler = (p: Phaser.Input.Pointer) => {
      if (!this.dragActive) return;
      const nx = Phaser.Math.Clamp(p.x - this.dragOffX, -this.panelW + 80, GAME_WIDTH - 80);
      const ny = Phaser.Math.Clamp(p.y - this.dragOffY, 0, GAME_HEIGHT - HEADER_H);
      this.setPosition(nx, ny);
    };
    this.upHandler = () => { this.dragActive = false; };
    scene.input.on('pointermove', this.moveHandler);
    scene.input.on('pointerup', this.upHandler);

    // ── 포커스 = 최상단 (씬 레벨 캡처) ──
    //  자식 인터랙티브 요소(그리드 셀·버튼)를 눌러도 basePlate가 이벤트를 못 받으므로,
    //  씬 pointerdown에서 "포인터가 패널 안 + 나를 덮는 상위 패널 없음"이면 최상단으로.
    //  (우클릭 컨텍스트 메뉴 등 자식 팝업이 다른 패널에 가려지는 문제의 근본 해결.)
    this.focusDownHandler = (p: Phaser.Input.Pointer) => {
      if (!this.containsPoint(p.x, p.y)) return;
      if (p.downTime === DraggablePanel.openedOnDown) return;   // 이 클릭으로 연 창이 맨 위를 지킨다
      const blocked = this.scene.children.list.some((o) =>
        o instanceof DraggablePanel && o !== this && o.depth > this.depth
        && (o.dimRect !== undefined || o.containsPoint(p.x, p.y)));
      if (!blocked) this.bringSelfToTop();
    };
    scene.input.on('pointerdown', this.focusDownHandler);
    scene.events.on('postupdate', this.fixHandler);
  }

  /** 스크린 좌표가 패널 rect 안인지 (패널은 scrollFactor 0 — p.x/p.y 그대로 비교) */
  private containsPoint(sx: number, sy: number): boolean {
    return sx >= this.x && sx <= this.x + this.panelW && sy >= this.y && sy <= this.y + this.panelH;
  }

  /**
   * 모달 dim 투명도 조정 (186차 — 집 안내처럼 호출측이 스포트라이트를 직접 그릴 때 0).
   * 입력 흡수는 그대로 유지된다(알파만 바뀐다).
   */
  setDimAlpha(a: number): this {
    this.dimRect?.setFillStyle(0x000000, a);
    return this;
  }

  /** 패널 depth 적용 — 모달 dim은 항상 패널 바로 아래를 따라간다 */
  private applyDepth(d: number): void {
    this.setDepth(d);
    this.dimRect?.setDepth(d - 1);
  }

  /** 콘텐츠 시작 Y (헤더 아래) */
  protected get contentTop(): number {
    return HEADER_H + 8;
  }

  /** 헤더 타이틀 갱신 (쿨러 매질 상태 등 동적 표기용) */
  protected setTitle(title: string): void {
    this.titleText.setText(title);
  }

  /** 제목 표식을 글자 너비에 맞춰 다시 그린다 */
  private paintTitlePlate(): void {
    const g = this.titlePlateG;
    if (!g?.active || !this.titleText?.active) return;
    g.clear();
    if (this.titleText.text.length) paintTitleMark(g, this.titleText.x, TITLE_MID_Y, this.titleText.width, 12, { look: this.titleLookV });
  }

  /**
   * 같은 밴드 안에서 동적 최상단으로 (76차 재작성).
   * ⚠ 구 `children.bringToTop()`은 디스플레이 리스트 순서만 바꾸는데, Phaser 렌더/입력
   * 정렬은 depth 값이 우선이라 정적 depth가 다른 패널(인벤 800 vs 장비 810)끼리는
   * 완전히 무력했다 — "클릭 시 최상단"이 사실상 사문이던 원인.
   */
  /** 열리는 순간 같은 밴드 최상단으로 (122차 — 새 팝업이 먼저 열린 큰 패널 아래로 깔리지 않게. ESC LIFO와 정합) */
  raiseToTop(): void {
    this.bringSelfToTop();
    const ptr = this.scene?.input?.activePointer;
    if (ptr?.isDown) DraggablePanel.openedOnDown = ptr.downTime;
  }

  /** 화면 좌표의 패널 외곽 (188차 — 가이드 투어 말풍선 배치 기준) */
  panelBounds(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(this.x, this.y, this.panelW, this.panelH);
  }

  /** 패널 로컬 사각형 → 화면 좌표 (가이드 투어 하이라이트용) */
  localRect(x: number, y: number, w: number, h: number): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(this.x + x, this.y + y, w, h);
  }

  protected bringSelfToTop(): void {
    const modal = this.zBase >= MODAL_BAND_MIN;
    const bandBase = modal ? MODAL_BAND_MIN : 800;
    const bandCap = modal ? Number.MAX_SAFE_INTEGER : MODAL_BAND_MIN - 2;   // 일반 밴드는 모달(dim 899) 침범 금지
    const peers = this.scene.children.list.filter((o): o is DraggablePanel =>
      o instanceof DraggablePanel && o !== this && (o.zBase >= MODAL_BAND_MIN) === modal);
    let next = Math.max(this.depth, ...peers.map((p) => p.depth)) + 1;
    if (next >= bandCap) {
      // 밴드 포화 — depth 순서를 유지한 채 base부터 촘촘히 재정규화
      peers.sort((a, b) => a.depth - b.depth).forEach((p, i) => p.applyDepth(bandBase + i));
      next = bandBase + peers.length;
    }
    this.applyDepth(next);
  }

  /** 자식 추가/재구성 후 반드시 호출 — 화면 고정 히트 영역 보정 */
  protected applyFix(): void {
    applyScreenFixed(this);
  }

  /** 이 패널 안에서 하단 경계(패널 높이 − 6px)를 넘는 텍스트 목록 — dev 감사용 */
  auditBottom(): { text: string; bottom: number; over: number }[] {
    return auditTextBottom(this, this.panelH - 6, this.titleText?.text ?? 'panel');
  }

  override destroy(fromScene?: boolean): void {
    // 씬이 내려가며 한꺼번에 지우는 것(fromScene)은 닫기 소리를 내지 않는다
    if (this.sfx && !fromScene && DraggablePanel.open.has(this)) panelClosed();
    DraggablePanel.open.delete(this);
    this.scene?.input?.off('pointermove', this.moveHandler);
    this.scene?.input?.off('pointerup', this.upHandler);
    this.scene?.input?.off('pointerdown', this.focusDownHandler);
    this.scene?.events?.off('postupdate', this.fixHandler);
    this.dimRect?.destroy();
    super.destroy(fromScene);
  }
}
