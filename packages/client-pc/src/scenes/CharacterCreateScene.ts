/**
 * @file CharacterCreateScene.ts
 * @description 캐릭터 만들기 (138차 신설 · 139차 UI 재정비) — 새 게임 시작 직후 1회.
 *
 * 바닐라 베이스(나체 + 언더웨어) 위에 외형을 고르고, 확정 시 **스타터 한 벌**(상의·하의 — 188차 신발 제외)을
 * 장착한 상태로 게임에 들어간다. 즉 옷은 처음부터 "입혀진 장비"이지 몸의 일부가 아니다.
 *
 * ⚠ 미리보기는 `CharacterSprite`가 굽는 **실제 게임 시트**를 그대로 쓴다 — 여기서 예쁘게 보이던 것이
 *   인게임에서 달라지는 일이 없도록(별도 프리뷰 렌더러 금지).
 *
 * 300차 — 무대 오른쪽 위에 **얼굴 초상 미리보기**(대화창 · 일지와 같은 층 합성 초상 `ensureFacePortrait(…, 'player')` — 96px).
 *   마우스를 올리면 192px(원본 크기)로 커져 눈 · 입 · 머리를 자세히 본다(사용자 지시 「초상화 미리보기 … 호버링하면 확대」). 옵션을 바꾸면 같이 바뀐다.
 *
 * 330차 — 「눈동자 크기」 줄(작게 · 크게 — 사용자 지시 「캐릭터 만들기에서 눈동자 크기 '작게'와 '크게' 수정할 수 있도록」). 정면 눈에만 보인다.
 *   미리보기 서는 자리를 발바닥 행(`CHAR_FOOT_Y`)에서 셈한다 — 329(2)에 몸이 두 줄 커진 뒤에도 옛 숫자(28행)로 놓아
 *   발이 이름 줄을 덮었다(사용자 리포트 「발 부분이 이름없는 꾼과 겹쳐지고 있음」). 배율은 10 → 9(상투까지 무대 홈 안에 든다).
 *
 * 359차 — **탭 넷(몸 · 얼굴 · 머리 · 옷과 이름)** · 복셀 조절 막대 14(끌기 + 「기본」 되돌리기 · 숫자는 보이지 않는다) ·
 *   머리 모양 12 · 늘어뜨린 머리 끝 모양 · 앞머리 길이 · 수염 모양 · 나이 20 ~ 40(이야기 글의 나이가 따라간다) ·
 *   **미리보기는 복셀 인형**(대기 네 방향은 바로 그리고 · 걷기 · 달리기는 누르면 온 시트를 굽는다 — 사용자 결정).
 *   조작 안내 글은 창에 두지 않는다 — 처음 열면 가리킴 가이드(R11 · R15).
 *
 * UI 문법은 HUD와 통일한다(`HudPanelStyle.paintHudPanel` / `paintHudSlot`).
 * 색 항목은 숫자(`3 / 10`)가 아니라 **실제 색 견본**을 깔고 직접 고르게 한다 —
 * 픽셀 팔레트는 이름이 없으므로 숫자로는 무엇을 고르는지 알 수 없다.
 */
import Phaser from 'phaser';
import {
  CHAR_CELL, CHAR_FOOT_Y, CHAR_RUN_SEQ,
  CLOTH_COLORS, EYE_COLORS, FACE_SHAPES, HAIR_COLORS, MOUTH_STYLES, PUPIL_SIZES, SKIN_TONES, VOX_BARS,
  PLAYER_CANON_AGE, bareOutfit, defaultAppearance, starterOutfit,
  type VoxBarKey, type VoxTail,
  type CharAppearance, type CharConfig, type CharDir, type CharSex,
  type FaceShape, type HairStyle, type MouthStyle, type PupilSize,
  MP_PROGRESS_KO, validateCharacterName,
} from '@tra/core';
import { TextInput } from '../ui/TextInput.js';
import { GameState } from '../store/GameState.js';
import { TUNING } from '@tra/core';
import { MultiplayerClient } from '../net/MultiplayerClient.js';
import { ensureCharSheet, ensureFacePortrait, charFrameName, CHAR_WALK_MS, WALK_SEQ, whenPlayerSheetReady } from '../ui/CharacterSprite.js';
import { paintHudPanel, paintHudSlot } from '../ui/HudPanelStyle.js';
import { clampTextWidth } from '../ui/TextFit.js';
import { setLoadingStage, showLoadingThen } from '../ui/LoadingOverlay.js';
import { GuideTour } from '../ui/GuideTour.js';
import { renderVoxIdle, VOX_CELL } from '../vox/VoxChar.js';
import { requestVoxSheet, voxSheetKey, voxSheetNow, voxSheetProgress } from '../vox/VoxSheets.js';

const W = 1280, H = 720;
/**
 * 미리보기 배율 — 칸(32) 전체가 무대 홈(높이 336) 안에 들어야 한다(상투는 칸 맨 윗줄까지 쓴다).
 * 329(2)에 키가 28줄이 되면서 10배(칸 320px + 이름 줄)는 홈을 넘는다 → 9배(칸 288px · 키 252px — 몸을 키우기 전 260px과 비슷하다).
 */
const PREVIEW_SCALE = 4;   // 345 — 셀이 64칸(점 1px)이 되어 9 → 4
/** 미리보기 발바닥이 닿는 y(바닥 그림자 · 발판 줄) — 이름 줄(y 438)은 그 아래다 */
const STAGE_FOOT_Y = 420;
/** 300차 — 얼굴 초상 미리보기: 무대 안쪽 오른쪽 위 · 평소 96px(192 그림의 절반 — 셀 2px이 1px로 딱 떨어진다) · 올리면 192px */
const FACE_SMALL = 96, FACE_BIG = 192, FACE_PAD = 10;
const FACE_RIGHT = 56 + 398 - FACE_PAD, FACE_TOP = 126 + FACE_PAD;
/** 층 그림이 없을 때의 절차 초상 배율(32칸 × 3 = 96px) */
const FACE_FALLBACK_SCALE = 6;

/** 프리뷰 회전 순서 — ◀ = 이 순서로 +1(화면상 왼쪽으로 돌아감) · ▶ = −1 */
const TURN_ORDER: CharDir[] = ['down', 'left', 'up', 'right'];
const DIR_KO: Record<CharDir, string> = {
  down: '정면', left: '왼쪽', up: '뒷면', right: '오른쪽',
};

/** 프리뷰 동작 — 구현된 모션이 대기/걷기뿐이라 달리기는 같은 걷기 프레임을 빠르게 돌린다 */
type PreviewMotion = 'idle' | 'walk' | 'run';
const MOTION_KO: Record<PreviewMotion, string> = { idle: '정지', walk: '걷기', run: '달리기' };

const FONT = '"Noto Sans KR", sans-serif';
const COL = {
  accent: '#ffe9a0',
  text: '#F0ECE1',
  dim: '#9BA2B1',
  muted: '#757F93',
  ok: '#a8e6b0',
  warn: '#e8a8a8',
  /** 생성 실패 — 사용자 지정 '빨간 폰트' */
  fail: '#ff5c4d',
};

/** 좌/우 열 지오메트리 — 라벨 104px + 조작 240px */
const COL_W = 344, CTRL_DX = 104, CTRL_W = 240;
const ROW_H = 36;   // 359 — 얼굴 탭 조절 막대 11줄이 판 안에 든다

/** 성별별 머리 모양 후보 — 전부 허용하되 기본 정렬만 다르게 둔다(359 — 열둘) */
const STYLES_M: HairStyle[] = ['short', 'buzz', 'curly', 'topknot', 'bun', 'none', 'bob', 'pony', 'ponyLow', 'long', 'braid', 'twin'];
const STYLES_F: HairStyle[] = ['bob', 'pony', 'ponyLow', 'long', 'braid', 'twin', 'bun', 'curly', 'short', 'topknot', 'buzz', 'none'];

const MOUTH_KO: Record<MouthStyle, string> = {
  smile: '미소', neutral: '담담', small: '작은 입', open: '활짝',
};
const FACE_KO: Record<FaceShape, string> = {
  oval: '계란형', round: '둥근형', square: '사각형',
};
/** 330차 — 눈동자 크기(정면 눈 — 작게 = 한 열 · 크게 = 코 쪽으로 한 열 더) */
const PUPIL_KO: Record<PupilSize, string> = { small: '작게', large: '크게' };
const STYLE_KO: Record<HairStyle, string> = {
  short: '단발 컷', bob: '보브', pony: '포니테일', long: '긴 머리',
  buzz: '짧은 스포츠', curly: '곱슬', braid: '땋은 머리', topknot: '상투 번',
  ponyLow: '낮게 묶음', twin: '트윈테일', bun: '똥머리', none: '민머리',
};
/** 359 — 늘어뜨린 머리 끝 모양(긴 머리 · 포니테일 · 낮게 묶음 · 트윈테일에만 보인다) */
const TAIL_STYLES = new Set<HairStyle>(['long', 'pony', 'ponyLow', 'twin']);
const TAILS: VoxTail[] = ['straight', 'v', 'a'];
const TAIL_KO: Record<VoxTail, string> = { straight: '일자', v: '아래로 좁게', a: '아래로 퍼짐' };
/** 359 — 나이(사용자 결정 20 ~ 40) */
const AGE_MIN = 20, AGE_MAX = 40;
/** 359 — 탭 넷 */
const TABS = ['몸', '얼굴', '머리', '옷과 이름'] as const;
const TAB_Y = 122, TAB_H = 30, TAB_X0 = 504, TAB_W = 172;
/** 359 — 조절 막대가 어느 탭에 서나(몸 = 머리 크기 · 목 · 체형 / 나머지는 얼굴) */
const BODY_BARS = new Set<VoxBarKey>(['headSize', 'neckLen', 'femBody']);
/** 조절 막대 — 끄는 줄 폭 · 「되돌리기」 단추 폭 */
const SLIDER_W = CTRL_W - 80, RESET_W = 66;   // 381 B 뒤 — 단추가 글보다 좁고 오른쪽 열은 창 테두리에 붙었다(글 12px · 단추 66 · 줄 160)

type RowKind = 'cycle' | 'swatch' | 'slider';

interface OptionRow {
  key: string;
  label: string;
  kind: RowKind;
  /** 359 — 이 줄이 서는 탭(0 몸 · 1 얼굴 · 2 머리 · 3 옷과 이름) */
  tab: number;
  /** 359 — 지금 보이는가(성별 · 머리 모양에 따라 숨는 줄) */
  visible?: () => boolean;
  /** 359 slider 전용 — 조절 막대 키 */
  bar?: VoxBarKey;
  /** 열 (0 = 왼쪽, 1 = 오른쪽) */
  col: 0 | 1;
  /** 이 행부터 시작하는 섹션 제목 (없으면 이어지는 행) */
  section?: string;
  /** cycle 전용 */
  value?: () => string;
  prev?: () => void;
  next?: () => void;
  /** swatch 전용 */
  palette?: number[];
  /** 팔레트 앞에 '없음' 칸을 둔다 */
  none?: boolean;
  get?: () => number;
  set?: (i: number) => void;
}

interface RowView {
  row: OptionRow;
  x: number;
  y: number;
  label: Phaser.GameObjects.Text;
  value?: Phaser.GameObjects.Text;
  arrowL?: Phaser.GameObjects.Text;
  arrowR?: Phaser.GameObjects.Text;
  cells: Phaser.GameObjects.Zone[];
  cellW: number;
  /** 359 — 이 줄이 만든 그림 · 칸(탭을 바꾸면 지운다) */
  objs: Phaser.GameObjects.GameObject[];
}

export class CharacterCreateScene extends Phaser.Scene {
  private look!: CharAppearance;
  private nickname = '한여름';
  private rows: OptionRow[] = [];
  private views: RowView[] = [];
  private cursor = 0;
  private starterShirt = 0;
  private starterPants = 1;
  /** 359 — 고른 나이(20 ~ 40) · 지금 탭 · 끄는 중인 조절 막대 */
  private age = PLAYER_CANON_AGE;
  private tab = 0;
  private dragRow: OptionRow | null = null;
  private tabG!: Phaser.GameObjects.Graphics;
  private tabTexts: Phaser.GameObjects.Text[] = [];
  /** 359 — 보이는 줄 모양(성별 · 머리 모양으로 바뀌면 줄을 다시 놓는다) */
  private visSig = '';
  /** 359 — 복셀 미리보기: 대기 네 방향 캔버스 · 다시 그릴 때 · 걷기 · 달리기용 온 시트 키 · 굽는 중인 키 */
  private voxCanvas?: Phaser.Textures.CanvasTexture;
  private voxDirtyAt = 0;
  private voxDrawnSig = '';
  private sheetWanted: PreviewMotion | null = null;

  private chromeG!: Phaser.GameObjects.Graphics;
  private rowG!: Phaser.GameObjects.Graphics;
  private btnG!: Phaser.GameObjects.Graphics;

  private previewImg?: Phaser.GameObjects.Image;
  /** 300차 — 얼굴 초상 미리보기 · 그 틀 · 확대 중인가 */
  private faceImg?: Phaser.GameObjects.Image;
  private faceG?: Phaser.GameObjects.Graphics;
  private faceBig = false;
  private captionText?: Phaser.GameObjects.Text;
  /** 프리뷰 방향 라벨 (◀ ▶ 사이) */
  private dirLabel?: Phaser.GameObjects.Text;
  /** 스테이지 버튼(회전 2 + 동작 3) — 푸터 버튼과 별도 페인터 */
  private stageBtns: { cx: number; cy: number; w: number; h: number; label: string; motion?: PreviewMotion; fn: () => void }[] = [];
  private stageG!: Phaser.GameObjects.Graphics;
  private stageHover = -1;

  private buttons: { cx: number; cy: number; w: number; h: number; label: string; color: string; fn: () => void }[] = [];
  private hoverBtn = -1;

  private editingName = false;
  /** 한글(IME) 입력용 숨김 DOM 입력 (150차) — 열려 있으면 이름 편집 중 */
  private nameInput?: TextInput;
  private previewDir: CharDir = 'down';
  /** 프리뷰 동작 상태 (144차 — 정지/걷기/달리기) */
  private previewMotion: PreviewMotion = 'idle';
  private previewPhase = 0;
  private previewTimer = 0;
  private starting = false;
  /** 생성 진행 상태 한 줄 (143차 — 중복 검사 → 통과 → 생성 → 접속) */
  private progressText?: Phaser.GameObjects.Text;

  constructor() { super({ key: 'CharacterCreateScene' }); }

  create(): void {
    this.starting = false;
    this.editingName = false;
    this.cursor = 0;
    this.hoverBtn = -1;
    this.views = [];
    this.stageBtns = [];
    this.stageHover = -1;
    this.previewDir = 'down';
    this.previewMotion = 'idle';
    this.previewPhase = 0;
    this.previewTimer = 0;
    this.buttons = [];
    // 191차 — 씬 인스턴스는 재사용된다. 지연 생성 Text(`progressText`)가 직전 세대의 파괴된 객체를 들고 있으면
    //   두 번째 캐릭터 만들기에서 [이대로 생성하기] → setText → Frame.updateUVs → "reading 'drawImage'" 로 멈춘다(사용자 리포트).
    this.progressText = undefined;
    this.previewImg = undefined;
    this.faceImg = undefined;
    this.faceG = undefined;
    this.faceBig = false;
    this.captionText = undefined;
    this.dirLabel = undefined;
    this.look = defaultAppearance('m');
    this.age = GameState.playerAge >= AGE_MIN && GameState.playerAge <= AGE_MAX ? GameState.playerAge : PLAYER_CANON_AGE;
    this.tab = 0;
    this.dragRow = null;
    this.tabTexts = [];
    this.visSig = '';
    this.voxCanvas = undefined;
    this.voxDirtyAt = 0;
    this.voxDrawnSig = '';
    this.sheetWanted = null;
    this.starterShirt = 0;
    this.starterPants = 1;
    this.nickname = GameState.player.nickname || '한여름';
    this.cameras.main.setBackgroundColor('#0c0e12');
    this.cameras.main.fadeIn(260, 1, 8, 18);

    this.drawBackdrop();
    this.buildRows();
    this.drawTabs();
    this.rowG = this.add.graphics();
    this.layoutRows();
    this.drawPreviewStage();
    this.drawFooter();
    this.refresh();

    this.input.keyboard?.on('keydown', this.onKey, this);
    // 359 조절 막대 끌기 — 칸을 누른 뒤 씬 어디서 움직여도 따라간다(커스텀 끌기 · ui-panel 규칙)
    this.input.on('pointermove', this.onDragMove, this);
    this.input.on('pointerup', this.onDragEnd, this);
    this.requestTour();
    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown', this.onKey, this);
      this.input.off('pointermove', this.onDragMove, this);
      this.input.off('pointerup', this.onDragEnd, this);
      this.nameInput?.close();
      this.nameInput = undefined;
    });
  }

  // ── 배경 · 패널 ─────────────────────────────────────
  private drawBackdrop(): void {
    const bg = this.add.graphics();
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      bg.fillStyle(Phaser.Display.Color.GetColor(
        Math.round(12 + t * 16), Math.round(14 + t * 18), Math.round(18 + t * 24)), 1);   // 336차 — 남색 → 중성 남회색
      bg.fillRect(0, (H / 16) * i, W, H / 16 + 1);
    }
    // 배경 도트 그레인 (2px — 맵 격자와 같은 입자)
    bg.fillStyle(0xffffff, 0.02);
    for (let y = 0; y < H; y += 8) for (let x = ((y / 8) % 2) * 4; x < W; x += 8) bg.fillRect(x, y, 2, 2);

    this.chromeG = this.add.graphics();
    const g = this.chromeG;
    paintHudPanel(g, 40, 88, 430, 540, { headerH: 26 });
    paintHudPanel(g, 486, 88, 754, 540, { headerH: 26 });
    paintHudPanel(g, 40, 640, 1200, 64, { studs: false });

    this.add.text(40, 42, '캐릭터 만들기', {
      fontFamily: FONT, fontSize: '26px', color: COL.accent,
    });
    this.add.text(212, 52, '당신은 어떤 사람인가요?', {
      fontFamily: FONT, fontSize: '13px', color: COL.muted,
    });
    this.add.text(255, 94, '미리보기', {
      fontFamily: FONT, fontSize: '14px', color: COL.dim,
    }).setOrigin(0.5, 0);
    this.add.text(500, 94, '외형', {
      fontFamily: FONT, fontSize: '14px', color: COL.dim,
    });
  }

  // ── 359 탭 ─────────────────────────────────────────
  private drawTabs(): void {
    this.tabG = this.add.graphics();
    TABS.forEach((name, i) => {
      const x = TAB_X0 + i * (TAB_W + 6);
      this.tabTexts.push(this.add.text(x + TAB_W / 2, TAB_Y + TAB_H / 2, name, {
        fontFamily: FONT, fontSize: '15px', color: COL.text,
      }).setOrigin(0.5));
      this.hit(x, TAB_Y, TAB_W, TAB_H, () => this.setTab(i));
    });
    this.paintTabs();
  }

  private paintTabs(): void {
    this.tabG.clear();
    TABS.forEach((_, i) => {
      const x = TAB_X0 + i * (TAB_W + 6);
      paintHudSlot(this.tabG, x + TAB_W / 2, TAB_Y + TAB_H / 2, TAB_W, TAB_H, i === this.tab);
      this.tabTexts[i]?.setColor(i === this.tab ? COL.accent : COL.dim);
    });
  }

  /** 탭 사각형(가이드가 짚는다) */
  private tabRect(i: number): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(TAB_X0 + i * (TAB_W + 6), TAB_Y, TAB_W, TAB_H);
  }

  private setTab(i: number): void {
    if (this.editingName) this.setEditingName(false);
    this.tab = (i + TABS.length) % TABS.length;
    this.cursor = 0;
    this.paintTabs();
    this.layoutRows();
    this.refresh();
  }

  /** 패널 안 얕은 홈 (스테이지·안내 박스) */
  private inset(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
    g.fillStyle(0x090a0c, 0.55);
    g.fillRect(x, y, w, h);
    g.fillStyle(0x1a1d22, 0.75);
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle(0x474e5d, 0.45);
    g.fillRect(x + 1, y + h - 2, w - 2, 1);
    g.fillRect(x + 1, y + 1, w - 2, 1);
  }

  private drawPreviewStage(): void {
    const g = this.chromeG;
    this.inset(g, 56, 126, 398, 336);
    this.inset(g, 56, 470, 398, 146);

    // 바닥 그림자 + 발판 라인
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(255, STAGE_FOOT_Y + 2, 140, 22);
    g.fillStyle(0x474e5d, 0.30);
    g.fillRect(120, STAGE_FOOT_Y + 1, 270, 1);

    // 원점이 그림 아래 끝이라 발바닥 아래 남는 줄만큼 내려 놓는다 — 줄 수는 core 상수에서(몸 줄 수가 바뀌어도 발이 제자리에 선다)
    this.previewImg = this.add.image(255, STAGE_FOOT_Y + (CHAR_CELL - 1 - CHAR_FOOT_Y) * PREVIEW_SCALE, '__DEFAULT').setOrigin(0.5, 1);
    this.voxDirtyAt = 0;   // 359 첫 그림 — 다음 프레임에 굽는다
    // 300차 — 얼굴 초상 미리보기(오른쪽 위 · 올리면 두 배) — 틀은 그림 아래 층, 그림은 무대 캐릭터 위 층(커지면 캐릭터를 덮는다)
    this.faceG = this.add.graphics().setDepth(4);
    this.faceImg = this.add.image(FACE_RIGHT, FACE_TOP, '__DEFAULT').setOrigin(1, 0).setDepth(5)
      .setInteractive({ useHandCursor: true });
    this.faceImg.on('pointerover', () => this.setFaceBig(true));
    this.faceImg.on('pointerout', () => this.setFaceBig(false));
    this.sizeFace(FACE_SMALL);
    this.captionText = this.add.text(255, 438, '', {
      fontFamily: FONT, fontSize: '14px', color: COL.accent,
    }).setOrigin(0.5, 0);

    this.drawStageControls();
  }

  /**
   * 프리뷰 조작대 (144차) — 위 행 = 회전(◀ 방향명 ▶) · 아래 행 = 동작(정지/걷기/달리기).
   *
   * 구 미니어처 4종(정면·좌·우·후면)을 대체한다. 네 장을 한꺼번에 작게 보여주는 것보다
   * 큰 프리뷰 하나를 돌려 보는 편이 실제로 보이는 크기와 같아 판단에 쓸모가 있다.
   * `◀ ▶`는 UI 예외 글리프(AGENTS §4)라 그대로 쓴다.
   */
  private drawStageControls(): void {
    this.stageG = this.add.graphics();

    this.dirLabel = this.add.text(255, 515, '', {
      fontFamily: FONT, fontSize: '14px', color: COL.accent,
    }).setOrigin(0.5);

    const motions: PreviewMotion[] = ['idle', 'walk', 'run'];
    this.stageBtns = [
      { cx: 167, cy: 515, w: 48, h: 30, label: '◀', fn: () => this.turn(1) },
      { cx: 343, cy: 515, w: 48, h: 30, label: '▶', fn: () => this.turn(-1) },
      ...motions.map((m, i) => ({
        cx: 131 + i * 124, cy: 571, w: 116, h: 32,
        label: MOTION_KO[m], motion: m, fn: () => this.setMotion(m),
      })),
    ];

    this.stageBtns.forEach((b, i) => {
      this.add.text(b.cx, b.cy, b.label, {
        fontFamily: FONT, fontSize: b.motion ? '14px' : '18px', color: COL.text,
      }).setOrigin(0.5);
      const z = this.add.zone(b.cx - b.w / 2, b.cy - b.h / 2, b.w, b.h)
        .setOrigin(0, 0).setInteractive({ useHandCursor: true });
      z.on('pointerover', () => { this.stageHover = i; this.paintStage(); });
      z.on('pointerout', () => { if (this.stageHover === i) { this.stageHover = -1; this.paintStage(); } });
      z.on('pointerdown', b.fn);
    });
    this.paintStage();
  }

  /** 회전 — `d`만큼 `TURN_ORDER`를 돈다(◀ = +1) */
  private turn(d: number): void {
    const i = TURN_ORDER.indexOf(this.previewDir);
    this.previewDir = TURN_ORDER[(i + d + TURN_ORDER.length) % TURN_ORDER.length];
    this.applyPreviewFrame();
    this.paintStage();
  }

  private setMotion(m: PreviewMotion): void {
    // 359 — 걷기 · 달리기는 온 시트가 있어야 움직인다: 없으면 지금 굽고(진행 막대) 다 되면 움직인다(사용자 결정 「누르면 굽기」)
    if (m !== 'idle') {
      const cfg = this.cfg(true);
      if (!voxSheetNow(voxSheetKey(cfg), true)) { this.sheetWanted = m; void requestVoxSheet(cfg, true); this.paintStage(); return; }
    } else this.sheetWanted = null;
    this.previewMotion = m;
    this.previewPhase = 0;
    this.previewTimer = 0;
    this.applyPreviewFrame();
    this.paintStage();
  }

  /** 현재 방향·동작에 맞는 프레임 1장 반영 — 359: 대기는 복셀 미리보기 캔버스, 걷기 · 달리기는 구운 온 시트 */
  private applyPreviewFrame(): void {
    this.dirLabel?.setText(DIR_KO[this.previewDir]);
    if (!this.previewImg) return;
    if (this.previewMotion !== 'idle') {
      // 345차 — 달리기는 달리기 네 프레임(`CHAR_RUN_SEQ`)
      const frame = this.previewMotion === 'run' ? CHAR_RUN_SEQ[this.previewPhase % CHAR_RUN_SEQ.length] : WALK_SEQ[this.previewPhase];
      const key = ensureCharSheet(this, this.cfg(true), PREVIEW_SCALE);
      this.previewImg.setTexture(key, charFrameName(this.previewDir, frame));
      return;
    }
    if (this.voxCanvas) this.previewImg.setTexture(this.voxCanvas.key, this.previewDir);
  }

  /** 300차 — 얼굴 초상을 지금 옵션으로(대화창 · 일지와 같은 합성 — 변형마다 한 번만 굽는다) */
  private refreshFace(): void {
    if (!this.faceImg) return;
    const key = ensureFacePortrait(this, this.cfg(true), FACE_FALLBACK_SCALE, 'player');   // 317 — 상의 색도 초상에(옷 입은 설정)
    if (key !== this.faceImg.texture.key) this.faceImg.setTexture(key);
    this.sizeFace(this.faceBig ? FACE_BIG : FACE_SMALL);
  }

  private sizeFace(px: number): void {
    this.faceImg?.setDisplaySize(px, px);
    this.paintFaceFrame(px);
  }

  /** 초상 틀 — 대화창 초상 틀과 같은 톤 · 커져 있으면 금색 테 */
  private paintFaceFrame(px: number): void {
    const g = this.faceG;
    if (!g) return;
    g.clear();
    const x = FACE_RIGHT - px, y = FACE_TOP;
    g.fillStyle(0x21242b, 1);
    g.fillRect(x - 3, y - 3, px + 6, px + 6);
    g.lineStyle(2, this.faceBig ? 0xd8b25f : 0x586174, 0.95);
    g.strokeRect(x - 3, y - 3, px + 6, px + 6);
  }

  /** 마우스를 올리면 두 배(192px · 원본 크기)로 — 오른쪽 위 모서리를 붙박이로 두고 왼쪽 · 아래로 자란다 */
  private setFaceBig(on: boolean): void {
    if (this.faceBig === on || !this.faceImg) return;
    this.faceBig = on;
    const img = this.faceImg;
    this.tweens.killTweensOf(img);
    const to = on ? FACE_BIG : FACE_SMALL;
    this.tweens.add({
      targets: img, displayWidth: to, displayHeight: to, duration: 110, ease: 'Quad.easeOut',
      onUpdate: () => this.paintFaceFrame(img.displayWidth),
      onComplete: () => { if (img.active) this.sizeFace(to); },
    });
  }

  /** 스테이지 버튼 프레임 — 선택된 동작은 활성 슬롯으로 그린다 · 359: 굽는 중이면 그 단추 아래에 진행 막대 */
  private paintStage(): void {
    this.stageG.clear();
    const prog = this.sheetWanted ? voxSheetProgress(voxSheetKey(this.cfg(true))) ?? 0 : 0;
    this.stageBtns.forEach((b, i) => {
      const on = b.motion ? b.motion === this.previewMotion || b.motion === this.sheetWanted : this.stageHover === i;
      paintHudSlot(this.stageG, b.cx, b.cy, b.w, b.h, on);
      if (b.motion && b.motion === this.sheetWanted) {
        const w = b.w - 12, x = b.cx - w / 2, y = b.cy + b.h / 2 - 7;
        this.stageG.fillStyle(0x090a0c, 0.9); this.stageG.fillRect(x, y, w, 4);
        this.stageG.fillStyle(0xd8b25f, 1); this.stageG.fillRect(x, y, Math.round(w * Math.max(0.04, Math.min(1, prog))), 4);
      }
    });
  }

  private drawFooter(): void {
    this.btnG = this.add.graphics();
    this.buttons = [
      { cx: 180, cy: 672, w: 224, h: 38, label: '이대로 생성하기', color: COL.ok, fn: () => void this.confirm() },
      { cx: 404, cy: 672, w: 160, h: 38, label: '무작위 외형', color: COL.text, fn: () => this.randomize() },
      { cx: 566, cy: 672, w: 140, h: 38, label: '처음으로', color: COL.warn, fn: () => this.back() },
    ];
    this.buttons.forEach((b, i) => {
      this.add.text(b.cx, b.cy, b.label, {
        fontFamily: FONT, fontSize: '16px', color: b.color,
      }).setOrigin(0.5);
      const z = this.add.zone(b.cx - b.w / 2, b.cy - b.h / 2, b.w, b.h)
        .setOrigin(0, 0).setInteractive({ useHandCursor: true });
      z.on('pointerover', () => { this.hoverBtn = i; this.paintButtons(); });
      z.on('pointerout', () => { if (this.hoverBtn === i) { this.hoverBtn = -1; this.paintButtons(); } });
      z.on('pointerdown', b.fn);
    });
    this.paintButtons();
  }

  private paintButtons(): void {
    this.btnG.clear();
    this.buttons.forEach((b, i) => paintHudSlot(this.btnG, b.cx, b.cy, b.w, b.h, this.hoverBtn === i));
  }

  // ── 옵션 정의 ───────────────────────────────────────
  private cycle<T>(arr: readonly T[], cur: T, d: number): T {
    const i = Math.max(0, arr.indexOf(cur));
    return arr[(i + d + arr.length) % arr.length];
  }
  private styles(): HairStyle[] { return this.look.sex === 'f' ? STYLES_F : STYLES_M; }

  private buildRows(): void {
    const sw = (
      key: string, label: string, tab: number, col: 0 | 1, palette: number[],
      get: () => number, set: (i: number) => void, extra?: Partial<OptionRow>,
    ): OptionRow => ({ key, label, kind: 'swatch', tab, col, palette, get, set, ...extra });
    const cyc = (
      key: string, label: string, tab: number, col: 0 | 1, value: () => string, step: (d: number) => void, extra?: Partial<OptionRow>,
    ): OptionRow => ({ key, label, kind: 'cycle', tab, col, value, prev: () => step(-1), next: () => step(1), ...extra });
    const bar = (key: VoxBarKey, label: string, tab: number, col: 0 | 1, extra?: Partial<OptionRow>): OptionRow =>
      ({ key: `bar_${key}`, label, kind: 'slider', tab, col, bar: key, ...extra });
    const male = (): boolean => this.look.sex === 'm';

    this.rows = [
      // ── 몸
      cyc('sex', '성별', 0, 0, () => (this.look.sex === 'm' ? '남성' : '여성'), () => this.setSex(this.look.sex === 'm' ? 'f' : 'm')),
      sw('skin', '피부', 0, 0, SKIN_TONES, () => this.look.skin, (i) => { this.look.skin = i; }),
      cyc('age', '나이', 0, 0, () => `${this.age}세`, (d) => { this.age = Math.max(AGE_MIN, Math.min(AGE_MAX, this.age + d)); }),
      ...VOX_BARS.filter((b) => BODY_BARS.has(b[0])).map((b) =>
        bar(b[0], b[1], 0, 1, b[0] === 'femBody' ? { visible: () => !male() } : {})),   // 사용자 결정 — 여자 체형 차이는 여성일 때만

      // ── 얼굴
      cyc('faceShape', '얼굴형', 1, 0, () => FACE_KO[this.look.faceShape], (d) => { this.look.faceShape = this.cycle(FACE_SHAPES, this.look.faceShape, d); }),
      sw('eye', '눈동자 색', 1, 0, EYE_COLORS, () => this.look.eye, (i) => { this.look.eye = i; }),
      cyc('pupil', '눈동자 크기', 1, 0, () => PUPIL_KO[this.look.pupil ?? 'small'], (d) => { this.look.pupil = this.cycle(PUPIL_SIZES, this.look.pupil ?? 'small', d); }),
      cyc('mouth', '입', 1, 0, () => MOUTH_KO[this.look.mouth], (d) => { this.look.mouth = this.cycle(MOUTH_STYLES, this.look.mouth, d); }),
      cyc('brow', '눈썹', 1, 0, () => (this.look.brow > 0.7 ? '진하게' : this.look.brow > 0.3 ? '보통' : '옅게'),
        (d) => { const L = [0.2, 0.5, 0.8], i = L.findIndex((v) => Math.abs(v - this.look.brow) < 0.16); this.look.brow = L[(Math.max(0, i) + d + 3) % 3]!; }),
      cyc('blush', '볼 홍조', 1, 0, () => (this.look.blush ? '있음' : '없음'), () => { this.look.blush = !this.look.blush; }),
      ...VOX_BARS.filter((b) => !BODY_BARS.has(b[0])).map((b) => bar(b[0], b[1], 1, 1)),

      // ── 머리
      cyc('hairStyle', '머리 모양', 2, 0, () => STYLE_KO[this.look.hairStyle], (d) => { this.look.hairStyle = this.cycle(this.styles(), this.look.hairStyle, d); }),
      sw('hair', '머리 색', 2, 0, HAIR_COLORS, () => this.look.hair, (i) => { this.look.hair = i; }),
      cyc('fringe', '앞머리', 2, 0, () => (this.look.fringe === 'high' ? '눈썹 보이게' : '눈 바로 위'),
        () => { this.look.fringe = this.look.fringe === 'high' ? 'low' : 'high'; },
        { visible: () => this.look.hairStyle !== 'buzz' && this.look.hairStyle !== 'none' }),
      cyc('tail', '끝 모양', 2, 0, () => TAIL_KO[this.look.vox?.tail ?? 'straight'],
        (d) => { this.look.vox = { ...this.look.vox, tail: this.cycle(TAILS, this.look.vox?.tail ?? 'straight', d) }; },
        { visible: () => TAIL_STYLES.has(this.look.hairStyle) }),
      sw('beard', '수염', 2, 1, HAIR_COLORS, () => this.look.beard, (i) => { this.look.beard = i; }, { none: true, visible: male }),
      cyc('beardStyle', '수염 모양', 2, 1, () => (this.look.beardStyle === 'short' ? '짧게' : '덥수룩'),
        () => { this.look.beardStyle = this.look.beardStyle === 'short' ? 'full' : 'short'; },
        { visible: () => male() && this.look.beard >= 0 }),

      // ── 옷과 이름
      sw('shirt', '기본 상의', 3, 0, CLOTH_COLORS, () => this.starterShirt, (i) => { this.starterShirt = i; }),
      sw('pants', '기본 하의', 3, 0, CLOTH_COLORS, () => this.starterPants, (i) => { this.starterPants = i; }),
      {
        key: 'name', label: '이름', kind: 'cycle', tab: 3, col: 1,
        value: () => (this.editingName ? `${this.nickname}_` : this.nickname),
        prev: () => { this.setEditingName(!this.editingName); },
        next: () => { this.setEditingName(!this.editingName); },
      },
    ];
  }

  private setSex(sex: CharSex): void {
    this.look.sex = sex;
    if (!this.styles().includes(this.look.hairStyle)) this.look.hairStyle = this.styles()[0];
    if (sex === 'f') this.look.beard = -1;
  }

  /** 359 — 지금 탭에서 보이는 줄 */
  private tabRows(): OptionRow[] {
    return this.rows.filter((r) => r.tab === this.tab && (r.visible?.() ?? true));
  }

  /** 359 — 조절 막대 값(없으면 기본) · 쓰기 */
  private barValue(k: VoxBarKey): number {
    const def = VOX_BARS.find((b) => b[0] === k)!;
    return this.look.vox?.bars?.[k] ?? def[5];
  }
  private setBar(k: VoxBarKey, v: number): void {
    const [, , mn, mx, st, d] = VOX_BARS.find((b) => b[0] === k)!;
    const q = Math.max(mn, Math.min(mx, Math.round((v - mn) / st) * st + mn));
    const bars = { ...(this.look.vox?.bars ?? {}) };
    if (Math.abs(q - d) < st / 2) delete bars[k]; else bars[k] = Number(q.toFixed(3));
    this.look.vox = { ...this.look.vox, bars };
  }

  // ── 행 레이아웃 (359 — 탭마다 다시 놓는다) ──────────────
  private layoutRows(): void {
    for (const v of this.views) for (const o of v.objs) o.destroy();
    this.views = [];
    this.visSig = this.visibleSig();
    const colX = [512, 884];
    const y0 = 172;
    const cy = [y0, y0];
    const rows = this.tabRows();
    this.cursor = Math.min(this.cursor, Math.max(0, rows.length - 1));

    for (const row of rows) {
      const c = row.col;
      const x = colX[c];
      const y = cy[c];
      cy[c] += ROW_H;
      const objs: Phaser.GameObjects.GameObject[] = [];
      const label = this.add.text(x, y, row.label, { fontFamily: FONT, fontSize: '15px', color: COL.text });
      clampTextWidth(label, CTRL_DX - 8);
      objs.push(label);
      const view: RowView = { row, x, y, label, cells: [], cellW: 0, objs };
      const idx = rows.indexOf(row);
      const ctrlX = x + CTRL_DX;
      const hit = (hx: number, hy: number, w: number, h: number, fn: () => void): Phaser.GameObjects.Zone => {
        const z = this.hit(hx, hy, w, h, fn); objs.push(z); return z;
      };
      if (row.kind === 'cycle') {
        view.arrowL = this.add.text(ctrlX, y, '◀', { fontFamily: 'monospace', fontSize: '15px', color: COL.muted });
        view.value = this.add.text(ctrlX + CTRL_W / 2, y, '', { fontFamily: FONT, fontSize: '15px', color: COL.accent }).setOrigin(0.5, 0);
        view.arrowR = this.add.text(ctrlX + CTRL_W - 12, y, '▶', { fontFamily: 'monospace', fontSize: '15px', color: COL.muted });
        objs.push(view.arrowL, view.value, view.arrowR);
        hit(ctrlX - 6, y - 6, 34, 30, () => { this.cursor = idx; row.prev?.(); this.changed(); });
        hit(ctrlX + CTRL_W - 22, y - 6, 34, 30, () => { this.cursor = idx; row.next?.(); this.changed(); });
        hit(ctrlX + 30, y - 6, CTRL_W - 60, 30, () => {
          this.cursor = idx;
          if (row.key === 'name') this.setEditingName(true);
          this.refresh();
        });
      } else if (row.kind === 'slider') {
        // 끄는 줄 + 「기본」 — 숫자는 보이지 않는다(사용자 결정)
        hit(ctrlX - 4, y - 6, SLIDER_W + 8, 30, () => { this.cursor = idx; this.dragRow = row; this.dragTo(row, this.input.activePointer.x); });
        view.value = this.add.text(ctrlX + SLIDER_W + 8 + RESET_W / 2, y + 2, '되돌리기', { fontFamily: FONT, fontSize: '12px', color: COL.dim }).setOrigin(0.5, 0);
        objs.push(view.value);
        hit(ctrlX + SLIDER_W + 8, y - 5, RESET_W, 28, () => { this.cursor = idx; if (row.bar) this.setBar(row.bar, this.barDefault(row.bar)); this.changed(); });
      } else {
        const n = (row.palette?.length ?? 0) + (row.none ? 1 : 0);
        const cellW = Math.min(26, Math.floor(CTRL_W / n));
        view.cellW = cellW;
        for (let i = 0; i < n; i++) {
          const pi = row.none ? i - 1 : i;
          view.cells.push(hit(ctrlX + i * cellW, y - 4, cellW, 26, () => { this.cursor = idx; row.set?.(pi); this.changed(); }));
        }
      }
      this.views.push(view);
    }
  }

  /**
   * 359 — 처음 열 때 가리킴 가이드(R11 · R15 — 화살표 · 하이라이트 · 짧은 말 한마디). 탭 → 조절 막대 끌기 → 「기본」 → 걷기.
   * 해 보는 단계는 실제로 해야 넘어간다.
   */
  private requestTour(): void {
    let tab0 = -1, bars0 = '';
    GuideTour.request(this, () => ({
      id: 'charcreate359',
      alive: () => this.scene.isActive(),
      steps: [
        { text: '탭을 눌러 보세요', target: () => this.tabRect(1), onEnter: () => { tab0 = this.tab; }, wait: () => this.tab !== tab0,
          allow: () => TABS.map((_, i) => this.tabRect(i)) },
        { text: '끌어서 조절', target: () => this.rowRect('*slider'),
          onEnter: () => { if (!this.tabRows().some((r) => r.kind === 'slider')) this.setTab(1); bars0 = JSON.stringify(this.look.vox?.bars ?? {}); },
          wait: () => JSON.stringify(this.look.vox?.bars ?? {}) !== bars0 },
        { text: '처음 모양으로', target: () => this.rowRect('*slider', 'reset') },
        { text: '움직임 보기', target: () => { const b = this.stageBtns.find((x) => x.motion === 'walk'); return b ? new Phaser.Geom.Rectangle(b.cx - b.w / 2, b.cy - b.h / 2, b.w, b.h) : null; } },
      ],
    }));
  }

  private barDefault(k: VoxBarKey): number { return VOX_BARS.find((b) => b[0] === k)![5]; }

  /** 359 — 줄 사각형(가이드가 짚는다) */
  private rowRect(key: string, part: 'all' | 'reset' = 'all'): Phaser.Geom.Rectangle | null {
    const v = this.views.find((w) => w.row.key === key || (key === '*slider' && w.row.kind === 'slider'));
    if (!v) return null;
    const ctrlX = v.x + CTRL_DX;
    if (part === 'reset') return new Phaser.Geom.Rectangle(ctrlX + SLIDER_W + 8, v.y - 5, RESET_W, 28);
    return new Phaser.Geom.Rectangle(v.x - 8, v.y - 7, COL_W + 8, 32);
  }

  /** 보이는 줄이 달라지는가(성별 · 머리 모양 · 수염) */
  private visibleSig(): string { return this.tabRows().map((r) => r.key).join(','); }

  /** 무엇인가 바뀌었다 — 줄 모양이 바뀌면 다시 놓고 · 미리보기는 잠시 뒤 다시 그린다 */
  private changed(): void {
    if (this.visibleSig() !== this.visSig) this.layoutRows();
    this.voxDirtyAt = this.time.now;
    if (this.previewMotion !== 'idle') this.setMotion('idle');
    this.refresh();
  }

  private dragTo(row: OptionRow, px: number): void {
    const v = this.views.find((w) => w.row === row);
    if (!v || !row.bar) return;
    const [, , mn, mx] = VOX_BARS.find((b) => b[0] === row.bar)!;
    const t = Math.max(0, Math.min(1, (px - (v.x + CTRL_DX)) / SLIDER_W));
    const before = this.barValue(row.bar);
    this.setBar(row.bar, mn + t * (mx - mn));
    if (this.barValue(row.bar) !== before) this.changed(); else this.refresh();
  }
  private onDragMove(p: Phaser.Input.Pointer): void { if (this.dragRow && p.isDown) this.dragTo(this.dragRow, p.x); }
  private onDragEnd(): void { this.dragRow = null; }

  private hit(x: number, y: number, w: number, h: number, fn: () => void): Phaser.GameObjects.Zone {
    const z = this.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    z.on('pointerdown', fn);
    return z;
  }

  // ── 갱신 ────────────────────────────────────────────
  private cfg(withOutfit: boolean): CharConfig {
    const outfit = withOutfit ? starterOutfit(this.look.sex) : bareOutfit();
    if (withOutfit) {
      outfit.shirtColor = CLOTH_COLORS[this.starterShirt];
      outfit.pantsColor = CLOTH_COLORS[this.starterPants];
    }
    // 359 — 나이는 만들기에서 고른다(20 ~ 40 · 이야기 글의 나이가 따라간다)
    return { look: { ...this.look, vox: this.look.vox ? { ...this.look.vox, bars: { ...(this.look.vox.bars ?? {}) } } : undefined }, outfit, age: this.age };
  }

  private refresh(): void {
    this.applyPreviewFrame();
    this.refreshFace();

    this.captionText?.setText(`${this.nickname || '한여름'} · ${this.look.sex === 'm' ? '남성' : '여성'} · ${this.age}세`);

    this.rowG.clear();
    this.views.forEach((v, i) => {
      const sel = i === this.cursor;
      // 선택 강조 — 색 + 좌측 바 (메인 메뉴와 같은 문법)
      if (sel) {
        this.rowG.fillStyle(0x2f343e, 0.55);
        this.rowG.fillRect(v.x - 12, v.y - 7, COL_W + 16, 32);
        this.rowG.fillStyle(0xd8b25f, 1);
        this.rowG.fillRect(v.x - 12, v.y - 7, 3, 32);
      }
      v.label.setColor(sel ? COL.accent : COL.text);

      if (v.row.kind === 'cycle') {
        v.value?.setText(v.row.value?.() ?? '');
        if (v.value) clampTextWidth(v.value, CTRL_W - 40);
        v.value?.setColor(sel ? '#ffffff' : COL.accent);
        v.arrowL?.setColor(sel ? COL.accent : '#4D5461');
        v.arrowR?.setColor(sel ? COL.accent : '#4D5461');
      } else if (v.row.kind === 'slider') {
        this.paintSlider(v, sel);
      } else {
        this.paintSwatch(v, sel);
      }
    });
  }

  /** 359 — 조절 막대: 홈 · 채운 몫 · 기본 자리 눈금 · 손잡이(숫자 없음) · 「기본」 단추 */
  private paintSlider(v: RowView, sel: boolean): void {
    const g = this.rowG, k = v.row.bar!;
    const [, , mn, mx, , d] = VOX_BARS.find((b) => b[0] === k)!;
    const x0 = v.x + CTRL_DX, y = v.y + 9, w = SLIDER_W;
    const t = (this.barValue(k) - mn) / (mx - mn), td = (d - mn) / (mx - mn);
    g.fillStyle(0x090a0c, 0.9); g.fillRect(x0, y - 3, w, 6);
    g.fillStyle(0x2f343e, 1); g.fillRect(x0 + 1, y - 2, w - 2, 4);
    g.fillStyle(sel ? 0xd8b25f : 0x8a7440, 1);
    const xd = x0 + Math.round(td * w), xv = x0 + Math.round(t * w);
    g.fillRect(Math.min(xd, xv), y - 2, Math.max(1, Math.abs(xv - xd)), 4);
    g.fillStyle(0x9ba2b1, 0.9); g.fillRect(xd - 1, y - 6, 2, 12);   // 기본 자리
    g.fillStyle(0x090a0c, 1); g.fillRect(xv - 5, y - 8, 10, 16);
    g.fillStyle(sel ? 0xffe9a0 : 0xd8b25f, 1); g.fillRect(xv - 4, y - 7, 8, 14);
    g.fillStyle(0xffffff, 0.35); g.fillRect(xv - 4, y - 7, 8, 1);
    const atDefault = Math.abs(this.barValue(k) - d) < 1e-6;
    paintHudSlot(g, x0 + SLIDER_W + 8 + RESET_W / 2, v.y + 9, RESET_W, 24, false);
    v.value?.setColor(atDefault ? '#4D5461' : sel ? COL.accent : COL.dim);
  }

  private paintSwatch(v: RowView, sel: boolean): void {
    const g = this.rowG;
    const row = v.row;
    const cur = row.get?.() ?? 0;
    const ctrlX = v.x + CTRL_DX;
    const cw = v.cellW;
    const n = v.cells.length;
    for (let i = 0; i < n; i++) {
      const pi = row.none ? i - 1 : i;
      const cx = ctrlX + i * cw;
      const on = pi === cur;
      g.fillStyle(0x090a0c, 0.9);
      g.fillRect(cx, v.y - 3, cw - 2, 24);
      if (pi < 0) {
        // '없음' 칸 — 대각 사선
        g.fillStyle(0x2f343e, 1);
        g.fillRect(cx + 1, v.y - 2, cw - 4, 22);
        g.fillStyle(0x6f8399, 1);
        for (let k = 0; k < 18; k += 2) g.fillRect(cx + 2 + k, v.y - 1 + (18 - k), 2, 2);
      } else {
        g.fillStyle(row.palette![pi], 1);
        g.fillRect(cx + 1, v.y - 2, cw - 4, 22);
        // 위 1px 하이라이트 (도트 톤)
        g.fillStyle(0xffffff, 0.18);
        g.fillRect(cx + 1, v.y - 2, cw - 4, 1);
      }
      if (on) {
        g.fillStyle(sel ? 0xffe9a0 : 0xd8b25f, 1);
        g.fillRect(cx - 1, v.y - 5, cw, 2);
        g.fillRect(cx - 1, v.y + 19, cw, 2);
        g.fillRect(cx - 1, v.y - 5, 2, 26);
        g.fillRect(cx + cw - 3, v.y - 5, 2, 26);
      }
    }
  }

  private randomize(): void {
    const r = (n: number) => Math.floor(Math.random() * n);
    this.look.sex = Math.random() < 0.5 ? 'm' : 'f';
    this.look.skin = r(SKIN_TONES.length);
    this.look.hair = r(HAIR_COLORS.length);
    this.look.hairStyle = this.styles()[r(this.styles().length)];
    this.look.faceShape = FACE_SHAPES[r(FACE_SHAPES.length)];
    this.look.eye = r(EYE_COLORS.length);
    this.look.pupil = PUPIL_SIZES[r(PUPIL_SIZES.length)];
    this.look.mouth = MOUTH_STYLES[r(MOUTH_STYLES.length)];
    this.look.blush = Math.random() < 0.6;
    this.look.brow = [0.2, 0.5, 0.8][r(3)]!;
    this.look.beard = this.look.sex === 'm' && Math.random() < 0.25 ? r(HAIR_COLORS.length) : -1;
    this.look.beardStyle = Math.random() < 0.5 ? 'short' : 'full';
    this.look.fringe = Math.random() < 0.3 ? 'high' : 'low';
    // 359 조절 막대 — 기본값에서 양쪽 ⅓ 안쪽으로만(사용자 결정 「기본값 가까이만」)
    this.look.vox = { tail: TAILS[r(TAILS.length)], bars: {} };
    for (const [k, , mn, mx, , d] of VOX_BARS) {
      const span = Math.min(d - mn, mx - d) / 3;
      this.setBar(k, d + (Math.random() * 2 - 1) * span);
    }
    this.starterShirt = r(CLOTH_COLORS.length);
    this.starterPants = r(CLOTH_COLORS.length);
    this.changed();
  }

  // ── 입력 ────────────────────────────────────────────
  private step(d: number): void {
    const row = this.tabRows()[this.cursor];
    if (!row) return;
    if (row.kind === 'cycle') { (d < 0 ? row.prev : row.next)?.(); return; }
    if (row.kind === 'slider' && row.bar) { const st = VOX_BARS.find((b) => b[0] === row.bar)![4]; this.setBar(row.bar, this.barValue(row.bar) + d * st); return; }
    const n = (row.palette?.length ?? 0);
    const lo = row.none ? -1 : 0;
    const cur = row.get?.() ?? 0;
    const span = n - lo;
    const next = lo + (((cur - lo) + d + span) % span);
    row.set?.(next);
  }

  /**
   * 이름 편집 토글 (150차).
   *
   * ⚠ 한글은 Phaser `keydown`으로 받을 수 없다 — 조합(IME)을 거치므로 완성 글자가
   * `input`/`compositionend`로만 온다. 화면 밖 `<input>`에 입력을 맡기고 값만 받아 온다.
   */
  private setEditingName(on: boolean): void {
    if (on === this.editingName) { if (!on) this.refresh(); return; }
    this.editingName = on;
    if (on) {
      this.nameInput = new TextInput(this, {
        value: this.nickname,
        maxLength: 8,
        // 공백만으로 된 이름·줄바꿈은 받지 않는다
        filter: (v) => v.replace(/[\r\n\t]/g, ''),
        onChange: (v) => { this.nickname = v; this.refresh(); },
        onSubmit: () => this.setEditingName(false),
        onCancel: () => this.setEditingName(false),
      });
    } else {
      this.nameInput?.close();
      this.nameInput = undefined;
    }
    this.refresh();
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.starting) return;
    // 이름 편집 중에는 Phaser 키보드가 꺼져 있다(TextInput이 DOM 입력으로 전담 — 한글 IME).
    if (this.editingName) return;
    if (GuideTour.blocksKey(ev.code)) return;
    const n = this.tabRows().length;
    switch (ev.key) {
      case 'ArrowUp': this.cursor = (this.cursor - 1 + n) % n; this.refresh(); break;
      case 'ArrowDown': this.cursor = (this.cursor + 1) % n; this.refresh(); break;
      case 'ArrowLeft': this.step(-1); this.changed(); break;
      case 'ArrowRight': this.step(1); this.changed(); break;
      case 'Tab': ev.preventDefault?.(); this.setTab(this.tab + (ev.shiftKey ? -1 : 1)); break;
      case 'Enter':
        if (this.tabRows()[this.cursor]?.key === 'name') { this.setEditingName(true); }
        else this.confirm();
        break;
      case 'Escape': this.back(); break;
      default: break;
    }
  }

  update(t: number, dt: number): void {
    // 359 — 바뀐 뒤 잠깐(끄는 동안 너무 자주 굽지 않게) 대기 네 방향을 다시 그린다
    if (this.voxDirtyAt >= 0 && t - this.voxDirtyAt > 70) this.renderVoxPreview();
    // 걷기 · 달리기를 누른 뒤 온 시트를 굽는 중 — 진행 막대를 칠하고, 다 되면 움직인다
    if (this.sheetWanted) {
      const key = voxSheetKey(this.cfg(true));
      if (voxSheetNow(key, true)) { const m = this.sheetWanted; this.sheetWanted = null; this.setMotion(m); }
      else this.paintStage();
    }
    // 144차 — 자동 회전 폐기(방향은 ◀ ▶ 버튼이 전담). 선택한 동작만 프레임을 돌린다.
    if (this.previewMotion === 'idle') return;
    const pace = this.previewMotion === 'run' ? TUNING.vitals.runSpeedMult : 1;
    const step = CHAR_WALK_MS / pace;
    this.previewTimer += dt;
    while (this.previewTimer >= step) {
      this.previewTimer -= step;
      this.previewPhase = (this.previewPhase + 1) % WALK_SEQ.length;
      this.applyPreviewFrame();
    }
  }

  /**
   * 359 — 복셀 미리보기(대기 · 네 방향). 한 번 약 0.1 ~ 0.3초라 막대를 끄는 동안에도 따라온다.
   * 캔버스 한 장(64 × 4칸 · 배율 PREVIEW_SCALE)을 다시 칠한다 — 프레임 이름 = 방향.
   */
  private renderVoxPreview(): void {
    this.voxDirtyAt = -1;
    const cfg = this.cfg(true);
    const sig = voxSheetKey(cfg) + '|' + JSON.stringify(cfg.outfit);
    if (sig === this.voxDrawnSig) return;
    this.voxDrawnSig = sig;
    const C = VOX_CELL, S = PREVIEW_SCALE, rows = TURN_ORDER.map((d) => ({ down: 0, left: 6, up: 4, right: 2 }[d]));
    let cells: Uint8ClampedArray[];
    try { cells = renderVoxIdle(cfg, rows); } catch (e) { console.warn('[CharacterCreate] 미리보기를 그리지 못함', e); return; }
    if (!this.voxCanvas) {
      const key = 'cc_vox_preview';
      if (this.textures.exists(key)) this.textures.remove(key);
      const cv = this.textures.createCanvas(key, C * S * rows.length, C * S);
      if (!cv) return;
      this.voxCanvas = cv;
      TURN_ORDER.forEach((d, i) => cv.add(d, 0, i * C * S, 0, C * S, C * S));
    }
    const ctx = this.voxCanvas.getContext();
    const tmp = document.createElement('canvas'); tmp.width = C; tmp.height = C;
    const tctx = tmp.getContext('2d');
    if (!tctx) return;
    ctx.clearRect(0, 0, C * S * rows.length, C * S);
    ctx.imageSmoothingEnabled = false;
    cells.forEach((px, i) => {
      const img = tctx.createImageData(C, C); img.data.set(px);
      tctx.clearRect(0, 0, C, C); tctx.putImageData(img, 0, 0);
      ctx.drawImage(tmp, 0, 0, C, C, i * C * S, 0, C * S, C * S);
    });
    this.voxCanvas.refresh();
    this.applyPreviewFrame();
  }

  /**
   * 진행 상태 한 줄 — 푸터 버튼 위에 뜬다 (143차).
   * 멀티에서는 이름 중복 검사 결과가 여기에 그대로 나온다(빨간 글씨 = 실패).
   */
  private setProgress(msg: string, color: string = COL.accent): void {
    if (!this.progressText) {
      this.progressText = this.add.text(180, 640, '', {
        fontFamily: FONT, fontSize: '13px', color, wordWrap: { width: 760 },
      }).setOrigin(0.5, 1);
    }
    this.progressText.setText(msg).setColor(color);
  }

  /** 잠깐 멈춤 — 진행 문구가 눈에 보이도록 */
  private wait(ms: number): Promise<void> {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  private async confirm(): Promise<void> {
    if (this.starting) return;
    const name = this.nickname.trim();
    const form = validateCharacterName(name);
    if (!form.ok) { this.setProgress(form.reasonKo ?? '이름을 확인하세요.', COL.fail); return; }

    this.starting = true;
    if (MultiplayerClient.isMulti) {
      // 같은 방 안에서 이름이 겹치면 누가 누군지 알 수 없다 — 서버가 판정한다.
      this.setProgress(MP_PROGRESS_KO.checking, COL.accent);
      await this.wait(420);
      const chk = await MultiplayerClient.checkName(name);
      if (!chk.ok) {
        this.starting = false;
        this.setProgress(chk.duplicate ? MP_PROGRESS_KO.duplicate : (chk.reasonKo ?? '이름을 확인할 수 없습니다.'), COL.fail);
        return;
      }
      this.setProgress(MP_PROGRESS_KO.passed, COL.ok);
      await this.wait(420);
      this.setProgress(MP_PROGRESS_KO.creating, COL.accent);
      await this.wait(320);
      // 145차 — 외형을 함께 올린다. 서버가 들고 있다가 다른 사람 화면에 그대로 내려준다.
      const joined = await MultiplayerClient.claimName(name, this.cfg(true));
      if (!joined.ok) {
        this.starting = false;
        this.setProgress(joined.duplicate ? MP_PROGRESS_KO.duplicate : (joined.reasonKo ?? '접속하지 못했습니다.'), COL.fail);
        return;
      }
      this.setProgress(MP_PROGRESS_KO.connecting, COL.ok);
      await this.wait(420);
    } else {
      this.setProgress(MP_PROGRESS_KO.creating, COL.accent);
      await this.wait(260);
    }

    GameState.setCharacter(this.cfg(true));
    GameState.updatePlayer({ nickname: name || '한여름' });
    this.cameras.main.fadeOut(280, 1, 8, 18);
    this.time.delayedCall(320, () => showLoadingThen('맵 불러오는 중', () => whenPlayerSheetReady(() => this.scene.start('RegionFieldScene', { region: 'hometown' }), () => setLoadingStage('캐릭터 준비 중'))));
  }

  private back(): void {
    if (this.starting) return;
    this.starting = true;
    this.cameras.main.fadeOut(200, 1, 8, 18);
    this.time.delayedCall(240, () => this.scene.start('MainMenuScene'));
  }
}
