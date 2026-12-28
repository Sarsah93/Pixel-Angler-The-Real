/**
 * @file SettingsScene.ts
 * @description 게임 설정(옵션) 씬
 *
 * 탭 구조:
 *  [단축키] — 단축키 목록 확인 (추후 리맵 지원)
 *  [음향]   — 효과음 / 배경음 볼륨 슬라이더
 *  [언어]   — 언어 선택 (현재: 한국어 전용)
 *
 * 씬 진입 경로: MainMenuScene [설정] → SettingsScene
 * 씬 복귀:       ESC / [닫기] 버튼 → scene.stop() + scene.resume('MainMenuScene')
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { fadeOutThen } from './SceneFade.js';
import { setLocale } from '../i18n/I18n.js';
import { refreshAudioVolumes, playUiClick } from '../audio/Sfx.js';
import { VoiceTyper } from '../audio/Voice.js';
import { GUIDE_VOICE } from '@tra/core';
import { DEFAULT_CURSOR_OPTIONS, applyCursorOptions, type CursorEdge, type CursorOptions, type CursorScale, type CursorStyle } from '../ui/GameCursor.js';
import { renderAccessTab, renderPlayTab } from '../ui/AccessSettingsTab.js';
import { cv, cvCss, setColorVisionMode, setShapeCues, type ColorVisionMode } from '../ui/ColorAssist.js';
import { setFarmPrefs, type FarmCardMode, type FarmMarks } from '../ui/FarmPrefs.js';
import { UI, UI_TEXT, loadUiFonts, setUiFontMode } from '../ui/UiTheme.js';
import { setSharpPresent, setIntegerScale } from '../ui/SharpPresent.js';
import { paintHudPanel, paintTitleMark, titleColor, paintInsetSlot, paintOptionButton, paintPixelCheck, paintPixelClose, paintPixelSwitch } from '../ui/HudPanelStyle.js';
import { setGuideTipsEnabled } from '../ui/GuideTour.js';

// ─────────────────────────────────────────────
// 설정 저장 구조체
// ─────────────────────────────────────────────
export interface GameSettings {
  sfxVolume: number;    // 0.0 ~ 1.0
  /** 배경 음악(261차 — `audio/Music.ts`) 0.0 ~ 1.0 */
  bgmVolume: number;    // 0.0 ~ 1.0
  /** 261차 — 환경음(파도 · 비 · 바람 · 천둥) 0.0 ~ 1.0. 옛 설정본에 없으면 `bgmVolume`을 따른다(`loadSettings`) */
  ambVolume: number;
  /** 211차 — 대사 소리(글자마다 나는 목소리 블립) 0.0 ~ 1.0 */
  voiceVolume: number;
  /**
   * 334차 — 소리 종류마다 켜고 끄기(사용자 지시 — 「효과음(SFX)/ 배경음(BGM)/ 환경음/ 대사 소리를 각각 켜고/끄기」).
   * 끄면 그 버스의 게인만 0이 된다 — 음량 값은 그대로 남아 다시 켜면 그 음량이다. 옛 설정본에는 없다 → 켜짐.
   */
  sfxOn: boolean;
  bgmOn: boolean;
  ambOn: boolean;
  voiceOn: boolean;
  /**
   * 335차 — UI 글꼴. `pixel` = 한글 픽셀 글꼴(갈무리 — 제 크기 9 · 11 · 14로 모은다) · `system` = 옛 글꼴 그대로.
   * 바꾸면 다음에 만드는 글자부터 따른다(다시 켜면 전부). 옛 설정본에는 없다 → `pixel`.
   */
  uiFont: 'pixel' | 'system';
  /** 336차 — 창이 정수 배가 아닐 때 또렷하게 보이기(정수 배로 키운 뒤 줄임). 옛 설정본에는 없다 → 켬 */
  sharpScale: boolean;
  /** PIXEL_GRID — 정수 배율로 보기(1 · 2 · 3배 · 남는 자리 검은 띠) */
  integerScale?: boolean;
  language: 'ko' | 'en';
  /** 1인칭 낚시 뷰 낚싯대(로드) 화면 위치 — 화면 중앙 기준 좌/우 */
  rodSide: 'left' | 'right';
  /** 릴 핸들(감는 손잡이) 위치 — 화면이 아닌 **로드 기준** 좌/우 */
  reelHandle: 'left' | 'right';
  /** HUD 축소 단계 0(전체)/1/2(최소) · 투명도 단계 0(불투명)~3(거의 투명) — 상태 패널·지역 채널 (116차) */
  hudStatusSize: number;
  hudStatusAlpha: number;
  hudChatSize: number;
  hudChatAlpha: number;
  /**
   * 미니맵 장소 핀 (143차 — 기본 끔 · 217차 — 바닥 이름표·점은 폐지, 미니맵 핀만 바꾼다).
   * 켜면 지도 데이터의 모든 지점 이름이 땅 위에 뜬다. 끄면 상호작용 가능한 건물 표시만 남고,
   * 장소는 미니맵 핀으로만 보인다.
   */
  showFieldLabels: boolean;
  /**
   * 할 일 위치 안내(178차 — 기본 켬).
   * 켜면 목표 방향을 가리키는 점멸 화살표가 캐릭터 주변에 뜬다. 끄면 화살표만 사라지고
   * 일지(J)·「지금 할 일」의 안내 문구는 그대로 남는다.
   */
  showQuestGuide: boolean;
  /**
   * 277차 — 안내 말풍선(처음 여는 창 · 처음 하는 일의 체험 가이드 · 프롤로그 코치 · 물가의 캐스팅 · 구멍치기 안내) 켜고 끄기.
   * 기본 켬. 끄면 새 말풍선이 뜨지 않고 떠 있던 것도 닫힌다(본 것으로 치지 않는다 — `ui/GuideTour.setGuideTipsEnabled`).
   */
  showGuideTips: boolean;
  /** 371(5) — 던지기 새 기록 알림(기본 켬). 끄면 떨어진 자리에 거리만 뜨고 「새 기록」은 알리지 않는다(기록은 계속 센다) */
  showCastRecord: boolean;
  /** 251차 — 마우스 포인터 색: 찌(빨강) · 야광찌(형광 연두노랑 — 색약 배려) · 운영체제 기본 */
  cursorStyle: CursorStyle;
  /** 251차 — 기본 포인터 흰 테: 0 없음 · 1 옅게 · 2 또렷하게 (누를 수 있는 곳은 한 단계 더 진하게) */
  cursorEdge: CursorEdge;
  /** 251차 — 포인터 크기: 1 보통(23px) · 2 크게(46px) */
  cursorScale: CursorScale;
  /** 251차 — 색 구분 보정: 끔 · 적록 색약(제1 · 2색각) · 청황 색약(제3색각) — HUD의 뜻이 있는 색을 옮긴다(`ui/ColorAssist`) */
  colorVision: ColorVisionMode;
  /** 251차 — 모양으로도 표시: 색으로만 가르던 곳에 막힌 칸 X · 위험 빗금 · 눈금 · 기호를 더한다 */
  shapeCues: boolean;
  /**
   * 373 B — 1인칭 싸움 도움 표시(사용자 결정 「대 · 소리로만 + 도움 보조 켜고 끄기 · 설정 · 처음엔 켬」).
   * 켜면 릴 둘레 장력 호 · 드랙 칸 · 고기가 달리는 쪽 화살표와 한마디가 보인다. 끄면 대 휨 · 소리로만 싸운다.
   * 옛 설정본에는 없다 → 켬.
   */
  fightAssist: boolean;
  /** 373 C(2) 1인칭 3D 화면을 고운 점(1px · 1280×720)으로 — 기본은 굵은 점(2px · 640×360). 느려지면 저절로 굵은 점으로 돌아간다 */
  fp3dFinePx?: boolean;
  /** 402 텃밭 표시 — 그림만(기본) · 모서리 점 · 할 일 그림(`ui/FarmPrefs`) */
  farmMarks?: FarmMarks;
  /** 402 텃밭 칸 카드 — 밟으면 뜸(기본) · [F]를 누를 때만 */
  farmCard?: FarmCardMode;
  /** 413 지나가는 말 — 곁을 지나는 마을 사람의 소식 한 줄. 옛 설정본에는 없다 → 켬 */
  streetTalk?: boolean;
  /** 374(2) 화면 흔들림(놓친 순간 · 장비 고장 · 해루질 · 입질 손맛 · 1인칭 고기 몸부림) — 끄면 흔들지 않는다. 옛 설정본에는 없다 → 켬 */
  screenShake?: boolean;
}

const SETTINGS_STORAGE_KEY = 'pixelAngler_settings';

const DEFAULT_SETTINGS: GameSettings = {
  sfxVolume: 0.7, bgmVolume: 0.5, ambVolume: 0.5, voiceVolume: 0.6, language: 'ko',
  sfxOn: true, bgmOn: true, ambOn: true, voiceOn: true,
  uiFont: 'pixel',
  sharpScale: true,
  rodSide: 'right', reelHandle: 'left',
  hudStatusSize: 0, hudStatusAlpha: 0, hudChatSize: 0, hudChatAlpha: 0,
  showFieldLabels: false,
  showQuestGuide: true,
  showGuideTips: true,
  showCastRecord: true,
  cursorStyle: DEFAULT_CURSOR_OPTIONS.style,
  cursorEdge: DEFAULT_CURSOR_OPTIONS.edge,
  cursorScale: DEFAULT_CURSOR_OPTIONS.scale,
  colorVision: 'off',
  shapeCues: false,
  fightAssist: true,
  fp3dFinePx: false,
  screenShake: true,
};

/** 251차 — 설정값을 색 보정 모듈에 넣는다(부팅 · 설정 창이 부른다) */
export function applyColorAssist(st: GameSettings): void {
  setColorVisionMode(st.colorVision);
  setShapeCues(st.shapeCues === true);
  setFarmPrefs(st.farmMarks, st.farmCard);   // 402
}

/** 251차 — 설정값 → 포인터 옵션(저장본 값이 이상하면 기본값) */
export function cursorOptionsOf(st: GameSettings): CursorOptions {
  const style: CursorStyle = st.cursorStyle === 'glow' || st.cursorStyle === 'system' ? st.cursorStyle : 'float';
  const edge: CursorEdge = st.cursorEdge === 1 || st.cursorEdge === 2 ? st.cursorEdge : 0;
  const scale: CursorScale = st.cursorScale === 2 ? 2 : 1;
  return { style, edge, scale };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    // 기존 저장본에 신규 필드가 없을 수 있으므로 기본값과 병합
    if (raw) {
      const saved = JSON.parse(raw) as Partial<GameSettings>;
      // 261차 — 환경음 볼륨이 생기기 전 저장본: 옛 「배경음」 값을 환경음에도 그대로
      if (typeof saved.ambVolume !== 'number' && typeof saved.bgmVolume === 'number') saved.ambVolume = saved.bgmVolume;
      return { ...DEFAULT_SETTINGS, ...saved };
    }
  } catch (_e) {/* ignore */}
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(settings: GameSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  refreshAudioVolumes();   // 211차 — 다음 소리부터 새 볼륨
}

// ─────────────────────────────────────────────
// 단축키 정의 목록 (2026-07-24 현행화 — 필드/1인칭 낚시/파이팅)
// ─────────────────────────────────────────────
interface HotkeyEntry { key: string; desc: string; }
interface HotkeySection { title: string; items: HotkeyEntry[]; }

const HOTKEY_SECTIONS: HotkeySection[] = [
  {
    // 187차 — 현행 조작으로 교정(구: 좌클릭 이동 · M 미니맵 크기 · V 오버레이 · SPACE 다시 캐스팅은 모두 없어진 조작).
    //   왼쪽 열은 패널 하단(640) 안에 들어가도록 18행 이내 — 창 단축키는 두 개씩 묶는다.
    title: '필드 (탑다운)',
    items: [
      { key: '방향키', desc: '캐릭터 이동 (Shift = 달리기 1.55배)' },
      { key: '좌클릭(유지)', desc: '캐스팅 차지 → 착수 시 낚시 진입' },
      { key: '좌클릭(짧게)', desc: '테트라포드·사석 위 구멍치기' },
      { key: 'F', desc: '상호작용 (대화·거래·채집·통발·줍기)' },
      { key: 'Shift+F', desc: '설치물 회수' },
      { key: 'Enter', desc: '지역 채널 대화' },
      { key: 'R', desc: '자전거 승·하차 (탑승 시 이동 2배)' },
      { key: 'E / I', desc: '장비 패널 / 인벤토리' },
      { key: 'U', desc: '활용 (채비·요리·밑밥·제작)' },
      { key: 'B', desc: '쿨러(어창) 열기' },
      { key: 'S', desc: '능력치(스탯) 패널' },
      { key: 'N', desc: '도감' },
      { key: 'L / K', desc: '면허 · 허가 / 스킬 트리' },
      { key: 'J', desc: '일지 (이야기 · 할 일)' },
      { key: 'T', desc: '통발 놓기' },
      { key: 'M', desc: '전체 지도' },
      { key: '1 ~ 8', desc: '퀵슬롯 선택' },
      { key: 'F1 / ESC', desc: '도움말 / 팝업 닫기 · 일시정지 메뉴' },
    ],
  },
  {
    title: '1인칭 낚시 (채비 흘림)',
    items: [
      { key: '우클릭', desc: '챔질 (3단계에 성공률 최고)' },
      { key: '좌클릭(유지)', desc: '릴링 (발앞까지 감으면 채비 회수)' },
      { key: '좌클릭 탭', desc: '호핑 (채비 살짝 들기)' },
      { key: '좌클릭 더블탭', desc: '트위칭 / 저킹' },
      { key: '←/→', desc: '채비 횡 이동 (조류 방향·세기 연동)' },
      { key: '↑ (유지)', desc: '리프트 (채비 수심 상승)' },
      { key: 'H', desc: '뒷줄견제 (그 지점 홀드)' },
      { key: 'R (유지)', desc: '베일 개방 — 줄 주기 (흘림)' },
      { key: 'C', desc: '밑밥 투척 (동조율)' },
      { key: 'I', desc: '인벤토리 토글' },
      { key: 'SPACE', desc: '필드로 돌아가기 (결과 화면)' },
      { key: 'F1 / /', desc: '도움말 가이드' },
      { key: 'ESC', desc: '종료 (가이드→인벤→쿨러→나가기)' },
    ],
  },
  {
    title: '1인칭 파이팅',
    items: [
      { key: '마우스', desc: '대 방향 (위로 = 세워 버티기 · 옆으로 = 고기 머리 돌리기)' },
      { key: '좌클릭(유지)', desc: '릴링 (거리 좁힘)' },
      { key: '휠', desc: '드랙 조이기 / 풀기' },
      { key: 'R', desc: '베일 열기 / 닫기' },
      { key: 'N', desc: '뜰채 꺼내기 (W/A/S/D 테 옮기기 · SPACE 뜨기)' },
      { key: 'K', desc: '갸프 꺼내기 (SPACE 찍기)' },
      { key: 'G', desc: '턱 잡기 (수면 가까이 왔을 때)' },
      { key: 'F', desc: '발판 내려서기 / 올라서기' },
    ],
  },
];

// ─────────────────────────────────────────────
// 씬 클래스
// ─────────────────────────────────────────────
/** 설정 창 높이 — 373 B에 560 → 600(접근성 탭 「낚시 싸움 도움」 줄이 아래 경계를 넘었다) */
const SETTINGS_PANEL_H = 600;
type SettingsTab = 'hotkey' | 'display' | 'audio' | 'language' | 'access' | 'play';   // 371(2) 「낚시」 탭(낚싯대 · 릴 핸들 위치)은 없앴다 — 장비창 손 칸이 정한다

/** 탭 순서 · 이름 — 251차 「접근성」 추가(탭 6개 · 폭 120) */
const TAB_DEFS: readonly { id: SettingsTab; label: string }[] = [
  { id: 'hotkey', label: '단축키' },
  { id: 'display', label: '화면' },
  { id: 'audio', label: '음향' },
  { id: 'language', label: '언어' },
  { id: 'access', label: '접근성' },
  { id: 'play', label: '놀이' },   // 402 — 텃밭 표시 · 칸 카드
];
const TAB_W = 120;
const TAB_GAP = 8;

export class SettingsScene extends Phaser.Scene {
  private currentTab: SettingsTab = 'hotkey';
  /** 닫을 때 resume할 씬 — 메인 메뉴(기본) 또는 인게임 ESC 메뉴에서 열었으면 그 필드 씬 */
  private returnScene = 'MainMenuScene';
  private settings: GameSettings = loadSettings();
  private contentContainer!: Phaser.GameObjects.Container;

  // 탭 버튼 배경 참조 (강조 표시용)
  private tabBgs: Partial<Record<SettingsTab, Phaser.GameObjects.Graphics>> = {};

  constructor() {
    super({ key: 'SettingsScene' });
  }

  init(data?: { returnScene?: string }): void {
    this.returnScene = data?.returnScene ?? 'MainMenuScene';
    // 197차 — 빈 launch가 지난번 returnScene을 다시 쓰지 않게 읽은 뒤 비운다(Phaser는 데이터 없는 launch에 옛 데이터를 넘긴다)
    this.sys.settings.data = {};
    this.settings = loadSettings();
    this.currentTab = 'hotkey';
    this.tabBgs = {};
  }

  create(): void {
    // 전체 배경
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x07090c, 0.94).setOrigin(0, 0);

    // 패널 카드
    const panelW = 800;
    const panelH = SETTINGS_PANEL_H;
    const panelX = (GAME_WIDTH - panelW) / 2;
    const panelY = (GAME_HEIGHT - panelH) / 2;

    const panelBg = this.add.graphics();
    // 335차 — 창 틀은 다른 창과 같은 금속 판(각진 틀 · 황동 가는 줄 · 리벳), 제목은 황동 명판
    paintHudPanel(panelBg, panelX, panelY, panelW, panelH, { alpha: 1, headerH: 46 });

    // 헤더
    const titleT = this.add.text(GAME_WIDTH / 2, panelY + 26, '설정', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '22px',
      color: titleColor(),
      fontStyle: 'bold',
    }).setOrigin(0.5, 0.5);
    // 342차 — 제목 표식은 다른 창과 같은 한 벌(왼쪽 황동 띠)
    paintTitleMark(panelBg, Math.round(GAME_WIDTH / 2 - titleT.width / 2), panelY + 26, titleT.width, 22, { rivets: true, plateH: 30, platePad: 22 });

    // 닫기 버튼 (우측 상단 X)
    const closeBtn = this.add.container(panelX + panelW - 30, panelY + 26).setInteractive(
      new Phaser.Geom.Rectangle(-14, -14, 28, 28),
      Phaser.Geom.Rectangle.Contains,
    );
    const closeBg = this.add.graphics();
    const paintClose = (hover: boolean): void => { closeBg.clear(); paintPixelClose(closeBg, 0, 0, hover ? 0xff8a7a : 0x9ea5b4); };
    paintClose(false);
    closeBtn.add(closeBg);
    closeBtn.on('pointerdown', () => this.closeScene());
    closeBtn.on('pointerover', () => paintClose(true));
    closeBtn.on('pointerout', () => paintClose(false));

    // ── 탭 버튼 ────────────────────────────────────────
    const tabStartX = panelX + 20;
    const tabY = panelY + 56;

    TAB_DEFS.forEach((tab, i) => {
      const tabW = TAB_W;
      const tx = tabStartX + i * (tabW + TAB_GAP);

      const tabBg = this.add.graphics();
      this.tabBgs[tab.id] = tabBg;
      this.renderTabBg(tabBg, tx, tabY, tabW, 36, tab.id === this.currentTab);

      const tabText = this.add.text(tx + tabW / 2, tabY + 18, tab.label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '13px',
        color: UI_TEXT.body,
        fontStyle: 'bold',
      }).setOrigin(0.5);

      const tabHit = this.add.rectangle(tx + tabW / 2, tabY + 18, tabW, 36, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      tabHit.on('pointerdown', () => this.switchTab(tab.id));
      tabHit.on('pointerover', () => tabText.setColor(UI_TEXT.accent));
      tabHit.on('pointerout', () => tabText.setColor(UI_TEXT.body));
    });

    // ── 구분선 ──────────────────────────────────────────
    const divLine = this.add.graphics();
    divLine.fillStyle(UI.edge, 0.9); divLine.fillRect(panelX + 10, panelY + 96, panelW - 20, 1);
    divLine.fillStyle(UI.bevelHi, 0.5); divLine.fillRect(panelX + 10, panelY + 97, panelW - 20, 1);

    // ── 콘텐츠 컨테이너 ────────────────────────────────
    this.contentContainer = this.add.container(0, 0);
    this.renderTab();

    // ESC
    this.input.keyboard?.on('keydown-ESC', () => this.closeScene());

    this.cameras.main.fadeIn(200, 0, 10, 20);
  }

  private renderTabBg(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, active: boolean): void {
    g.clear();
    paintOptionButton(g, x, y, w, h, active);
  }

  private switchTab(tab: SettingsTab): void {
    const prevTab = this.currentTab;
    this.currentTab = tab;

    // 탭 배경 갱신
    const panelX = (GAME_WIDTH - 800) / 2;
    const tabStartX = panelX + 20;
    const tabY = (GAME_HEIGHT - SETTINGS_PANEL_H) / 2 + 56;

    TAB_DEFS.forEach(({ id }, i) => {
      const bg = this.tabBgs[id];
      if (bg) this.renderTabBg(bg, tabStartX + i * (TAB_W + TAB_GAP), tabY, TAB_W, 36, id === tab);
    });

    if (prevTab !== tab) {
      this.contentContainer.removeAll(true);
      this.renderTab();
    }
  }

  private renderTab(): void {
    switch (this.currentTab) {
      case 'hotkey':   this.renderHotkeyTab(); break;
      case 'display':  this.renderDisplayTab(); break;
      case 'audio':    this.renderAudioTab(); break;
      case 'language': this.renderLanguageTab(); break;
      case 'access':   this.renderAccessTab(); break;
      case 'play':     this.renderPlayTab(); break;
    }
  }

  // ── 화면 탭 (143차 — 필드 표시 옵션) ──────────────────
  private renderDisplayTab(): void {
    const panelX = (GAME_WIDTH - 800) / 2;
    const panelY = (GAME_HEIGHT - SETTINGS_PANEL_H) / 2;
    const startX = panelX + 60;
    const startY = panelY + 130;

    const label = this.add.text(startX, startY, '장소 핀', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
    });
    const desc = this.add.text(startX, startY + 22,
      '미니맵에 정류장 · 여객터미널 같은 장소 핀을 가게 핀과 함께 띄웁니다. 전체 지도(M)에는 늘 보입니다. 땅 위에는 이름을 띄우지 않습니다 — 가게 앞에는 작은 간판이 서고, 이름은 다가가면 보입니다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: UI_TEXT.muted,
        wordWrap: { width: 640 },
      });
    this.contentContainer.add([label, desc]);
    // 251차 — 흐름 배치: 영어 설명이 세 줄로 넘어가 단추에 가려졌다(한국어는 두 줄이라 자리가 그대로다)
    const pinBy = Math.max(startY + 62, Math.ceil(desc.y + desc.height + 8));

    ([{ v: false, t: '끔' }, { v: true, t: '켬' }] as const).forEach((opt, j) => {
      const bx = startX + j * 180;
      const by = pinBy;
      const selected = this.settings.showFieldLabels === opt.v;
      const bg = this.add.graphics();
      paintOptionButton(bg, bx, by, 164, 40, selected);
      const txt = this.add.text(bx + 82, by + 20, opt.t, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px',
        color: selected ? UI_TEXT.accent : UI_TEXT.muted, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.add.rectangle(bx + 82, by + 20, 164, 40, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        this.settings.showFieldLabels = opt.v;
        saveSettings(this.settings);
        this.game.events.emit('field-labels-changed', opt.v);
        this.contentContainer.removeAll(true);
        this.renderTab();
      });
      this.contentContainer.add([bg, txt, hit]);
    });

    // ── 374(2) 화면 흔들림 — 자리가 없어 「장소 핀」 단추 줄 오른쪽에 둔다(「새 기록 알림」과 같은 스위치) ──
    //    놓친 순간 · 장비 고장 · 해루질 · 입질 손맛 · 1인칭 고기 몸부림(`ui/ScreenShake`)
    {
      const rx = startX + 372, midY = pinBy + 20;
      const rLabel = this.add.text(rx, midY, '화면 흔들림', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const swX = rx + Math.ceil(rLabel.width) + 14, swW = 34, swH = 16;
      const swG = this.add.graphics();
      const swText = this.add.text(swX + swW + 8, midY, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const paint = (): void => {
        const on = this.settings.screenShake !== false;
        swG.clear();
        paintPixelSwitch(swG, swX, midY - swH / 2, swW, swH, on, cv(0x52b788));
        swText.setText(on ? '켬' : '끔').setColor(on ? cvCss('#7fd6a8') : UI_TEXT.muted);
      };
      paint();
      const swHit = this.add.rectangle(swX + swW / 2 + 16, midY, swW + 44, 26, 0xffffff, 0).setInteractive({ useHandCursor: true });
      swHit.on('pointerdown', () => { this.settings.screenShake = this.settings.screenShake === false; saveSettings(this.settings); paint(); });
      this.contentContainer.add([rLabel, swG, swText, swHit]);
    }

    const note = this.add.text(startX, pinBy + 50,
      '캐릭터와 NPC의 이름표는 이 설정과 상관없이 늘 보입니다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#7d8594',
      });
    this.contentContainer.add(note);

    // ── 할 일 위치 안내 (178차) ──
    const gy = Math.max(startY + 152, Math.ceil(note.y + note.height + 24));
    const gLabel = this.add.text(startX, gy, '할 일 위치 안내', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
    });
    const gDesc = this.add.text(startX, gy + 22,
      '지금 할 일의 목표 방향을 가리키는 화살표를 캐릭터 주변에 띄웁니다. 끄면 화살표만 사라지고, 일지(J)와 「지금 할 일」의 안내 문구는 그대로 남습니다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: UI_TEXT.muted,
        wordWrap: { width: 640 },
      });
    this.contentContainer.add([gLabel, gDesc]);
    const guideBy = Math.max(gy + 62, Math.ceil(gDesc.y + gDesc.height + 8));
    // ── 371(5) 던지기 새 기록 알림 — 자리가 없어 「할 일 위치 안내」 단추 줄 오른쪽에 둔다(「화면 확대」와 같은 스위치) ──
    {
      const rx = startX + 372, midY = guideBy + 20;
      const rLabel = this.add.text(rx, midY, '새 기록 알림', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const swX = rx + Math.ceil(rLabel.width) + 14, swW = 34, swH = 16;
      const swG = this.add.graphics();
      const swText = this.add.text(swX + swW + 8, midY, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const paint = (): void => {
        const on = this.settings.showCastRecord !== false;
        swG.clear();
        paintPixelSwitch(swG, swX, midY - swH / 2, swW, swH, on, cv(0x52b788));
        swText.setText(on ? '켬' : '끔').setColor(on ? cvCss('#7fd6a8') : UI_TEXT.muted);
      };
      paint();
      const swHit = this.add.rectangle(swX + swW / 2 + 16, midY, swW + 44, 26, 0xffffff, 0).setInteractive({ useHandCursor: true });
      swHit.on('pointerdown', () => { this.settings.showCastRecord = this.settings.showCastRecord === false; saveSettings(this.settings); paint(); });
      this.contentContainer.add([rLabel, swG, swText, swHit]);
    }

    ([{ v: true, t: '켬' }, { v: false, t: '끔' }] as const).forEach((opt, j) => {
      const bx = startX + j * 180;
      const by = guideBy;
      const selected = this.settings.showQuestGuide === opt.v;
      const bg = this.add.graphics();
      paintOptionButton(bg, bx, by, 164, 40, selected);
      const txt = this.add.text(bx + 82, by + 20, opt.t, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px',
        color: selected ? UI_TEXT.accent : UI_TEXT.muted, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.add.rectangle(bx + 82, by + 20, 164, 40, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        this.settings.showQuestGuide = opt.v;
        saveSettings(this.settings);
        this.game.events.emit('quest-guide-changed', opt.v);
        this.contentContainer.removeAll(true);
        this.renderTab();
      });
      this.contentContainer.add([bg, txt, hit]);
    });

    // ── 안내 말풍선 (277차) — 처음 여는 창 · 처음 하는 일의 체험 가이드를 켜고 끈다 ──
    const ty = guideBy + 40 + 24;
    const tLabel = this.add.text(startX, ty, '안내 말풍선', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
    });
    const tDesc = this.add.text(startX, ty + 22,
      '창을 처음 열거나 물가에서 처음 캐스팅 · 구멍치기를 할 때 뜨는 안내 말풍선을 띄웁니다. 끄면 떠 있던 말풍선도 닫히고, 다시 켜면 못 본 안내가 그 자리에서 다시 뜹니다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: UI_TEXT.muted,
        wordWrap: { width: 640 },
      });
    this.contentContainer.add([tLabel, tDesc]);
    const tipsBy = Math.max(ty + 62, Math.ceil(tDesc.y + tDesc.height + 8));

    ([{ v: true, t: '켬' }, { v: false, t: '끔' }] as const).forEach((opt, j) => {
      const bx = startX + j * 180;
      const by = tipsBy;
      const selected = (this.settings.showGuideTips !== false) === opt.v;
      const bg = this.add.graphics();
      paintOptionButton(bg, bx, by, 164, 40, selected);
      const txt = this.add.text(bx + 82, by + 20, opt.t, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px',
        color: selected ? UI_TEXT.accent : UI_TEXT.muted, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.add.rectangle(bx + 82, by + 20, 164, 40, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        this.settings.showGuideTips = opt.v;
        saveSettings(this.settings);
        setGuideTipsEnabled(opt.v);
        this.contentContainer.removeAll(true);
        this.renderTab();
      });
      this.contentContainer.add([bg, txt, hit]);
    });

    // ── 글꼴 (335차 — UI 개선 실험) — 픽셀 글꼴(갈무리) / 기본 글꼴. 자리가 없어 안내 말풍선 단추 줄 오른쪽에 둔다 ──
    //    고른 뒤에 새로 그리는 글자부터 따른다(이미 떠 있는 화면은 다시 열면 바뀐다).
    const fx = startX + 372;
    const fLabel = this.add.text(fx, tipsBy + 20, '글꼴', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    this.contentContainer.add(fLabel);
    ([{ v: 'pixel', t: '픽셀 글꼴' }, { v: 'system', t: '기본 글꼴' }] as const).forEach((opt, j) => {
      const bx = fx + 48 + j * 134;
      const by = tipsBy;
      const selected = (this.settings.uiFont === 'system' ? 'system' : 'pixel') === opt.v;
      const bg = this.add.graphics();
      paintOptionButton(bg, bx, by, 126, 40, selected);
      const txt = this.add.text(bx + 63, by + 20, opt.t, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px',
        color: selected ? UI_TEXT.accent : UI_TEXT.muted, fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.add.rectangle(bx + 63, by + 20, 126, 40, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        if (this.settings.uiFont === opt.v) return;
        this.settings.uiFont = opt.v;
        saveSettings(this.settings);
        const apply = (): void => {
          setUiFontMode(opt.v);
          if (!this.scene.isActive()) return;
          this.contentContainer.removeAll(true);
          this.renderTab();
        };
        // 픽셀 글꼴은 파일이 실린 뒤에 켠다(먼저 켜면 그 사이 그린 글자가 대체 글꼴로 남는다)
        if (opt.v === 'pixel') void loadUiFonts().then(apply); else apply();
      });
      this.contentContainer.add([bg, txt, hit]);
    });

    // ── 또렷한 확대 (336차) — 창이 게임 화면의 정수 배가 아닐 때 글자 · 도트가 번지던 것:
    //    정수 배로 키운 뒤 창 크기에 맞춘다(`ui/SharpPresent.ts`). 자리가 없어 「안내 말풍선」 제목 줄 오른쪽에 둔다.
    {
      const sLabel = this.add.text(fx, ty + 10, '화면 확대', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const swX = fx + Math.ceil(sLabel.width) + 14, swW = 34, swH = 16, midY = ty + 10;
      const swG = this.add.graphics();
      const swText = this.add.text(swX + swW + 8, midY, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      // PIXEL_GRID — 세 가지를 돌아가며 고른다: 또렷하게(336) → 정수 배율(검은 띠) → 끔(부드럽게)
      const modeOf = (): 'sharp' | 'integer' | 'off' => this.settings.integerScale ? 'integer' : this.settings.sharpScale !== false ? 'sharp' : 'off';
      const paint = (): void => {
        const m = modeOf();
        swG.clear();
        paintPixelSwitch(swG, swX, midY - swH / 2, swW, swH, m !== 'off', cv(0x52b788));
        swText.setText(m === 'integer' ? '정수 배율' : m === 'sharp' ? '또렷하게' : '끔').setColor(m !== 'off' ? cvCss('#7fd6a8') : UI_TEXT.muted);
      };
      paint();
      const swHit = this.add.rectangle(swX + swW / 2 + 30, midY, swW + 72, 26, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      swHit.on('pointerdown', () => {
        const next = { sharp: 'integer', integer: 'off', off: 'sharp' }[modeOf()] as 'sharp' | 'integer' | 'off';
        this.settings.sharpScale = next !== 'off';
        this.settings.integerScale = next === 'integer';
        saveSettings(this.settings);
        setSharpPresent(this.settings.sharpScale);
        setIntegerScale(this.settings.integerScale);
        paint();
      });
      this.contentContainer.add([sLabel, swG, swText, swHit]);
    }

    // ── 373 C(2) 1인칭 화면 점 — 굵은 점(2px · 기본) / 고운 점(1px). 「글꼴」 줄 아래 ──
    {
      const midY = tipsBy + 66;
      const pLabel = this.add.text(fx, midY, '1인칭 화면', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      this.contentContainer.add(pLabel);
      ([{ v: false, t: '굵은 점' }, { v: true, t: '고운 점' }] as const).forEach((opt, j) => {
        const bx = fx + 96 + j * 112, by = midY - 18;
        const selected = (this.settings.fp3dFinePx === true) === opt.v;
        const bg = this.add.graphics();
        paintOptionButton(bg, bx, by, 104, 36, selected);
        const txt = this.add.text(bx + 52, by + 18, opt.t, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: selected ? UI_TEXT.accent : UI_TEXT.muted, fontStyle: 'bold',
        }).setOrigin(0.5);
        const hit = this.add.rectangle(bx + 52, by + 18, 104, 36, 0xffffff, 0).setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => {
          if ((this.settings.fp3dFinePx === true) === opt.v) return;
          this.settings.fp3dFinePx = opt.v;
          saveSettings(this.settings);
          this.game.events.emit('fp3d-px', opt.v ? 1 : 2);   // 1인칭이 열려 있으면 바로 바꾼다
          this.contentContainer.removeAll(true);
          this.renderTab();
        });
        this.contentContainer.add([bg, txt, hit]);
      });
    }
  }

  // ── 단축키 탭 (섹션별 2열: 좌=필드 / 우=1인칭 낚시·파이팅) ─────────────────
  private renderHotkeyTab(): void {
    const panelX = (GAME_WIDTH - 800) / 2;
    const panelY = (GAME_HEIGHT - SETTINGS_PANEL_H) / 2;
    const startX = panelX + 24;
    const startY = panelY + 106;
    const colW = 374;

    const headerNote = this.add.text(startX, startY, '※ 이번 업데이트까지의 조작을 반영했습니다. 단축키 변경(리맵)은 추후 지원 예정입니다.', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: UI_TEXT.muted, fontStyle: 'italic',
    });
    this.contentContainer.add(headerNote);

    // 좌측 열 = 필드, 우측 열 = 낚시 + 파이팅
    const columns: { x: number; sections: HotkeySection[] }[] = [
      { x: startX, sections: [HOTKEY_SECTIONS[0]] },
      { x: startX + colW + 8, sections: [HOTKEY_SECTIONS[1], HOTKEY_SECTIONS[2]] },
    ];
    const keyW = 118;
    const rowH = 22;

    columns.forEach((col) => {
      let y = startY + 20;
      col.sections.forEach((sec) => {
        const header = this.add.text(col.x, y, `▸ ${sec.title}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: UI_TEXT.accent, fontStyle: 'bold',
        });
        this.contentContainer.add(header);
        y += 22;

        sec.items.forEach((item) => {
          const keyBg = this.add.graphics();
          paintInsetSlot(keyBg, col.x, y, keyW, rowH - 3);   // 335차 — 키 칸 = 파인 칸

          const keyText = this.add.text(col.x + keyW / 2, y + (rowH - 3) / 2, item.key, {
            fontFamily: 'monospace', fontSize: '10px', color: UI_TEXT.accent, fontStyle: 'bold',
          }).setOrigin(0.5);
          if (keyText.width > keyW - 6) keyText.setScale((keyW - 6) / keyText.width);

          const descText = this.add.text(col.x + keyW + 8, y + 2, item.desc, {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: UI_TEXT.muted,
          });

          this.contentContainer.add([keyBg, keyText, descText]);
          y += rowH;
        });
        y += 8;   // 섹션 간 간격
      });
    });
  }

  // ── 음향 탭 ───────────────────────────────────────────
  private renderAudioTab(): void {
    const panelX = (GAME_WIDTH - 800) / 2;
    const panelY = (GAME_HEIGHT - SETTINGS_PANEL_H) / 2;
    const startX = panelX + 60;
    const startY = panelY + 130;

    type AudioOnKey = 'sfxOn' | 'bgmOn' | 'ambOn' | 'voiceOn';
    const audioItems: { key: keyof GameSettings; onKey: AudioOnKey; label: string; desc: string }[] = [
      { key: 'sfxVolume', onKey: 'sfxOn', label: '효과음 볼륨 (SFX)', desc: '캐스팅 · 입질 · 릴 · 드랙 · 돈 · 버튼 같은 효과음 음량' },
      { key: 'bgmVolume', onKey: 'bgmOn', label: '배경 음악 볼륨 (BGM)', desc: '장면마다 흐르는 음악 음량 — 항구 · 밤바다 · 낚시 · 집 · 텃밭 · 시장' },
      { key: 'ambVolume', onKey: 'ambOn', label: '환경음 볼륨', desc: '파도 · 비 · 바람 · 천둥 같은 환경음 음량' },
      { key: 'voiceVolume', onKey: 'voiceOn', label: '대사 소리', desc: '대화 글자가 찍힐 때 나는 인물 목소리 음량' },
    ];

    audioItems.forEach((item, i) => {
      const iy = startY + i * 92;   // 261차 — 4줄(효과음 · 배경 음악 · 환경음 · 대사)

      const label = this.add.text(startX, iy, item.label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '15px',
        color: UI_TEXT.body,
        fontStyle: 'bold',
      });
      const desc = this.add.text(startX, iy + 22, item.desc, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '11px',
        color: UI_TEXT.muted,
      });

      this.contentContainer.add([label, desc]);

      // 슬라이더 트랙
      const trackW = 500;
      const trackY = iy + 52;
      const track = this.add.graphics();
      track.fillStyle(0x0a0c0f, 1); track.fillRect(startX - 1, trackY - 5, trackW + 2, 10);
      track.fillStyle(UI.inset, 1); track.fillRect(startX, trackY - 4, trackW, 8);

      // 채워진 부분
      const currentVal = this.settings[item.key] as number;
      const fill = this.add.graphics();
      this.drawSliderFill(fill, startX, trackY - 4, trackW, currentVal);

      // 드래그 핸들
      const handleX = startX + currentVal * trackW;
      const handle = this.add.rectangle(handleX, trackY, 12, 22, UI.brass).setStrokeStyle(1, 0x0a0c0f, 1);   // 335차 — 네모 황동 손잡이

      // 현재 값 텍스트
      const valText = this.add.text(startX + trackW + 16, trackY, `${Math.round(currentVal * 100)}%`, {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: UI_TEXT.accent,
        fontStyle: 'bold',
      }).setOrigin(0, 0.5);

      this.contentContainer.add([track, fill, handle, valText]);

      // 334차 — 「숫자%」 오른쪽의 켜고 끄기 스위치. 끄면 그 소리만 멎고 음량 값은 남는다(슬라이더는 흐려지지만 그대로 움직인다).
      //  탭을 다시 그리지 않고 제자리에서 고친다 — 이 탭은 그릴 때마다 씬 포인터 리스너를 더한다.
      const swX = startX + trackW + 62, swW = 44, swH = 22;
      const swG = this.add.graphics();
      const swText = this.add.text(swX + swW + 8, trackY, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: UI_TEXT.body, fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const paintSwitch = (): void => {
        const isOn = this.settings[item.onKey] !== false;
        swG.clear();
        // 손잡이 — 켬 = 오른쪽 · 끔 = 왼쪽(색만으로 가르지 않는다). 335차 — 각진 픽셀 스위치
        paintPixelSwitch(swG, swX, trackY - swH / 2, swW, swH, isOn, cv(0x52b788));
        swText.setText(isOn ? '켬' : '끔').setColor(isOn ? cvCss('#7fd6a8') : UI_TEXT.muted);
        const a = isOn ? 1 : 0.35;
        fill.setAlpha(a); handle.setAlpha(a); valText.setAlpha(isOn ? 1 : 0.5);
      };
      paintSwitch();
      const swHit = this.add.rectangle(swX + swW / 2 + 16, trackY, swW + 44, 30, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      swHit.on('pointerdown', () => {
        const next = this.settings[item.onKey] === false;
        this.settings[item.onKey] = next;
        saveSettings(this.settings);
        paintSwitch();
        // 켠 직후 그 소리로 한 번 들려준다(효과음 · 대사 소리 — 음악 · 환경음은 흐르던 것이 곧 돌아온다)
        if (next && item.key === 'sfxVolume') playUiClick();
        if (next && item.key === 'voiceVolume') { const v = new VoiceTyper(GUIDE_VOICE); [...'안녕하세요'].forEach((ch, k) => this.time.delayedCall(k * 70, () => v.say(ch))); }
      });
      this.contentContainer.add([swG, swText, swHit]);

      // 드래그 인터랙션 영역
      const dragZone = this.add.rectangle(startX + trackW / 2, trackY, trackW, 24, 0xffffff, 0)
        .setInteractive({ draggable: true, useHandCursor: true });

      let isDragging = false;
      dragZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        isDragging = true;
        this.updateSlider(pointer.x, startX, trackW, item.key, fill, handle, valText);
      });
      this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
        if (!isDragging) return;
        this.updateSlider(pointer.x, startX, trackW, item.key, fill, handle, valText);
      });
      this.input.on('pointerup', () => {
        const was = isDragging;
        isDragging = false;
        saveSettings(this.settings);
        // 211차 — 놓는 순간 그 볼륨으로 한 번 들려준다(대사 소리는 짧은 한마디)
        if (was) {
          if (item.key === 'voiceVolume') { const v = new VoiceTyper(GUIDE_VOICE); [...'안녕하세요'].forEach((ch, i) => this.time.delayedCall(i * 70, () => v.say(ch))); }
          else if (item.key === 'sfxVolume') playUiClick();
        }
      });

      this.contentContainer.add(dragZone);
    });

    // 저장 안내
    const saveNote = this.add.text(startX, startY + 92 * 4 + 4, '슬라이더 · 스위치를 바꾸면 자동 저장됩니다. 끈 소리는 음량 값을 그대로 둔 채 멎습니다.', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '11px',
      color: UI_TEXT.muted,
      fontStyle: 'italic',
    });
    this.contentContainer.add(saveNote);
  }

  private drawSliderFill(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    trackW: number,
    ratio: number,
  ): void {
    g.clear();
    const fw = Math.round(trackW * ratio);
    if (fw <= 0) return;
    g.fillStyle(UI.brassMid, 1); g.fillRect(x, y, fw, 8);
    g.fillStyle(UI.brassLight, 0.8); g.fillRect(x, y, fw, 2);
    g.fillStyle(UI.brassShade, 1); g.fillRect(x, y + 6, fw, 2);
  }

  private updateSlider(
    pointerX: number,
    startX: number,
    trackW: number,
    key: keyof GameSettings,
    fill: Phaser.GameObjects.Graphics,
    handle: Phaser.GameObjects.Rectangle,
    valText: Phaser.GameObjects.Text,
  ): void {
    const raw = Phaser.Math.Clamp((pointerX - startX) / trackW, 0, 1);
    const rounded = Math.round(raw * 10) / 10; // 0.1 단위
    (this.settings as unknown as Record<keyof GameSettings, number | string | boolean>)[key] = rounded;
    this.drawSliderFill(fill, startX, handle.y - 4, trackW, rounded);
    handle.setX(startX + rounded * trackW);
    valText.setText(`${Math.round(rounded * 100)}%`);
  }

  // ── 접근성 탭 (251차 — 마우스 포인터 · 색 구분) ──────────────
  private renderAccessTab(): void {
    renderAccessTab({
      scene: this,
      container: this.contentContainer,
      settings: this.settings,
      commit: () => {
        saveSettings(this.settings);
        applyCursorOptions(this.game, cursorOptionsOf(this.settings));
        applyColorAssist(this.settings);
        this.game.events.emit('a11y-changed');
      },
      rerender: () => { this.contentContainer.removeAll(true); this.renderTab(); },
    }, (GAME_WIDTH - 800) / 2, (GAME_HEIGHT - SETTINGS_PANEL_H) / 2);
  }

  // ── 놀이 탭 (402차 — 텃밭 표시 · 칸 카드) ──────────────
  private renderPlayTab(): void {
    renderPlayTab({
      scene: this,
      container: this.contentContainer,
      settings: this.settings,
      commit: () => {
        saveSettings(this.settings);
        applyColorAssist(this.settings);
        this.game.events.emit('a11y-changed');
      },
      rerender: () => { this.contentContainer.removeAll(true); this.renderTab(); },
    }, (GAME_WIDTH - 800) / 2, (GAME_HEIGHT - SETTINGS_PANEL_H) / 2);
  }

  // ── 언어 탭 ───────────────────────────────────────────
  private renderLanguageTab(): void {
    const panelX = (GAME_WIDTH - 800) / 2;
    const panelY = (GAME_HEIGHT - SETTINGS_PANEL_H) / 2;
    const startX = panelX + 60;
    const startY = panelY + 130;

    const langTitle = this.add.text(startX, startY, '게임 언어', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '16px',
      color: UI_TEXT.body,
      fontStyle: 'bold',
    });
    this.contentContainer.add(langTitle);

    const langs: { id: 'ko' | 'en'; nameKo: string; desc: string }[] = [
      { id: 'ko', nameKo: '한국어', desc: '모든 텍스트를 한국어로 표시합니다. (기본값)' },
      { id: 'en', nameKo: 'English', desc: '인게임 텍스트를 영어로 표시합니다.' },
    ];

    langs.forEach((lang, i) => {
      const iy = startY + 50 + i * 80;
      const isSelected = this.settings.language === lang.id;
      const isAvailable = true;   // 117차 — 영어 사전 적용

      const bg = this.add.graphics();
      paintOptionButton(bg, startX, iy, 460, 60, isSelected);

      const nameText = this.add.text(startX + 20, iy + 12, lang.nameKo, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '16px',
        color: isSelected ? UI_TEXT.accent : (isAvailable ? UI_TEXT.body : '#5a6270'),
        fontStyle: 'bold',
      });
      const descText = this.add.text(startX + 20, iy + 36, lang.desc, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '11px',
        color: UI_TEXT.muted,
      });

      // 335차 — 고른 언어 표시 = 픽셀 체크(글자 「✓」 대신)
      const checkIcon = isSelected ? this.add.graphics() : null;
      if (checkIcon) paintPixelCheck(checkIcon, startX + 422, iy + 22, UI.brass);

      this.contentContainer.add([bg, nameText, descText, ...(checkIcon ? [checkIcon] : [])]);

      if (isAvailable) {
        const hit = this.add.rectangle(startX + 230, iy + 30, 460, 60, 0xffffff, 0)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => {
          this.settings.language = lang.id;
          saveSettings(this.settings);
          // 살아 있는 모든 씬의 텍스트를 즉시 갈아입힌다 (재시작 불필요)
          setLocale(lang.id, this.game);
          this.contentContainer.removeAll(true);
          this.renderTab();
        });
        this.contentContainer.add(hit);
      }
    });

    const note = this.add.text(startX, startY + 230, '※ 언어를 변경하면 즉시 저장·적용됩니다. 사전에 없는 일부 문장은 한국어로 남을 수 있습니다.', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '11px',
      color: UI_TEXT.muted,
      fontStyle: 'italic',
      wordWrap: { width: 660 },
    });
    this.contentContainer.add(note);
  }

  // ── 씬 닫기 ───────────────────────────────────────────
  private closeScene(): void {
    saveSettings(this.settings);
    fadeOutThen(this, () => {
      this.scene.stop();
      this.scene.resume(this.returnScene);
    }, 200);
  }
}
