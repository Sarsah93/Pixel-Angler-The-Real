/**
 * @file RegionHud.ts
 * @description RegionFieldScene 전용 HUD 오버레이
 *
 * 구성:
 *  - 좌상단: HP(스태미나) 바, 피로도 바, 시계(현재 시각), 지역 날씨 정보
 *  - 우상단: 미니맵 (실제 지형 타일 그리드 축소 렌더, M 키 3단계 크기 순환)
 *  - 중앙 하단: 퀵슬롯 8칸 (InventoryStore 배정 연동, 1~8 키/클릭 선택)
 *  - 좌하단: 이벤트 메시지 로그 + 커뮤니티 채팅 (멀티플레이 대비 목업)
 */

import Phaser from 'phaser';
import { canvasContextOf, destroyCanvasTexture, refreshCanvasTexture } from './CanvasTextureGuard.js';
import { MP_CHAT_MAX_LEN, type RegionTerrain, type WeatherKind, type StatusEffectId, type FoodEffectKind } from '@tra/core';
import {
  WEATHER_LABEL, kstParts, isNightHour,
  getStatusEffect, statusRemainMs, STATUS_CURE_LABEL, xpToNext, MAX_LEVEL,
} from '@tra/core';
import { GameState } from '../store/GameState.js';
import { loadSettings, saveSettings } from '../scenes/SettingsScene.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { CraftingStore, type CraftJob } from '../store/CraftingStore.js';
import { durText } from './CraftBoard.js';
import { ExternalDataStore } from '../store/ExternalDataStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { MultiplayerClient } from '../net/MultiplayerClient.js';
import { applyScreenFixed, restoreHandCursor } from './DraggablePanel.js';
import { createItemIcon } from './ItemIcon.js';
import { setSlotLabel, SLOT_LABEL_PX } from './SlotLabel.js';
import { clampTextWidth } from './TextFit.js';
import { gramsText } from './QtyLabel.js';
import { addPixelIcon, ensurePixelIcon } from './PixelIcon.js';
import { hudHeaderMidY, paintGauge, paintHudPanel, paintHudSlot, paintTitleMark, titleColor, titleLook } from './HudPanelStyle.js';
import { UI, UI_TEXT } from './UiTheme.js';
import { a11ySig, cv, cvCss, drawHatch, shapeCuesOn } from './ColorAssist.js';
import { buildMarkerTip, placeTip, tipSignature, tipHolds, tipItems, isPinnedAt } from './MapMarkerTip.js';
import type { ShopHours } from '../data/ShopCatalog.js';
import { MapPinStore } from '../store/MapPinStore.js';
import { getLocale } from '../i18n/I18n.js';
import { StoryStore } from '../store/StoryStore.js';
import { HomeStore } from '../store/HomeStore.js';   // 365차 — 배웅 발자국
import { tideFlowStateAt, TIDE_FLOW_LABEL_KO, TIDE_FLOW_NOTE_KO, TIDE_FLOW_PROFILE, getBlueprint } from '@tra/core';
import { ENCUMBRANCE_LABEL, carryWeightText, type EncumbranceStage } from '@tra/core';   // 324차 — 과적 칸

/** 324차 — 과적 단계 칸 색(무거움 노랑 · 매우 무거움 주황 · 움직일 수 없음 빨강) */
const ENCUMBRANCE_TINT: Record<EncumbranceStage, number> = { 1: 0xd0e8f5, 2: 0xffd257, 3: 0xff9a3c, 4: 0xff5a4a };
import { playSfx } from '../audio/SfxBank.js';

/** 미니맵 마커 — priority: 0 상점 / 2 퀘스트 보유 / 3 완료 가능 (높을수록 셀 점유 우선) */
export interface MiniMarker {
  wx: number;
  wy: number;
  /** PixelIconArt 키 (mm_*) */
  icon: string;
  priority: number;
  /** 155차 — 아이콘 대신 그리는 도형 (핀) */
  shape?: 'pin';
  /** 165차 — 전체 지도에서 마우스를 올렸을 때 보여 줄 이름 */
  label?: string;
  /** 200차 정보 카드 2줄 — 가게 종류 / 사람의 나이·직업 / 장소 종류 (이름과 같으면 비운다) */
  sub?: string;
  /** 200차 정보 카드 3줄 — 가게가 파는 것 */
  goods?: string;
  /** 200차 — 인물의 의뢰 상태(지도 범례와 같은 말) */
  status?: 'quest' | 'ready';
  /** 201차 — 가게 영업시간(카드에 지금 열림·닫힘) */
  hours?: ShopHours;
  /** 201차 — 돌아다니는 마커(사람) — 핀 일치 판정을 넓게 */
  moves?: boolean;
}

/** 165차 — 「지금 할 일」 한 줄(할 일 하나) */
export interface QuestTrackerEntry {
  /** 메인/서브 구분 — 창에서 카테고리 바로 나뉜다 */
  kind: 'main' | 'sub';
  title: string;
  objective: string;
  howTo?: string;
  distance?: string;
  /** 일지에서 고정한 할 일인가 */
  pinned?: boolean;
}

/** 155차 추적기 → 165차 메인·서브 2블록 */
export interface QuestTrackerData {
  entries: QuestTrackerEntry[];
}

/** 155차 — 획득 토스트 */
export interface ItemToastData {
  /** 399 — prof = 숙련도가 붙음 · profUp = 숙련도 단계가 오름(황동 테) */
  kind: 'item' | 'quest' | 'coin' | 'prof' | 'profUp';
  name: string;
  qty: number;
  bound?: boolean;
  /** 아이템 아이콘(createItemIcon) — 있으면 우선 */
  item?: Parameters<typeof createItemIcon>[3];
  /** 픽셀 아이콘 키 폴백 */
  iconKey?: string;
  /** 399 — 이미 구운 텍스처 키(기술 그림) */
  iconTex?: string;
  /** 399 — 배우지 않은 기술이라 「미리 익힌 몫」에 모아 둠 */
  banked?: boolean;
}

export interface RegionHudConfig {
  /** 지역 ID — 기상/해양 데이터 조회 키 (KMA_GRID_BY_REGION / REGION_TO_MMSI) */
  regionId: string;
  mapId: string;
  terrain: RegionTerrain[][];
  cols: number;
  rows: number;
  worldW: number;
  worldH: number;
  /** 200차 — 월드 1px = N 미터 (마커 정보 카드의 거리 표기) */
  metersPerPx?: number;
  /** 340차 — 재설계 지도: 칸의 지도 색(설계 격자의 땅 종류대로 — 풀밭 · 가게 앞 · 항만 바닥이 갈린다). 없으면 지형 종류 색 */
  miniColorAt?: (c: number, r: number) => number | undefined;
}

// ── 미니맵 지형 색 (필드 팔레트 축소판) ────────────────
const MINI_COL: Record<RegionTerrain, number> = {
  water: 0x4a86b0,
  land: 0xbfae82,
  building: 0x6f523a,
  grass: 0x7ba352,
  // OSM 심리스 v2 신규 지형 (필드 팔레트 축소판)
  road: 0x4c4f54,
  sidewalk: 0xb3b8bf,
  sand: 0xe2d2a2,
  pier: 0x9aa5b0,
  // 172차 어휘 확장
  paved: 0xb9b6af,
  dirt: 0xa8916b,
  tidal: 0x9c8f70,
  farm: 0x9aa855,
  wood: 0x4e7a3c,
  // 183차 어휘 — 갯바위 · 암반 절벽 · 데크
  rock: 0x7d7a74,
  cliff: 0x5e5a55,
  deck: 0xa78a5e,
};

const MINI_SIZES = [150, 250, 350] as const;
/** 미니맵과 독립적으로 조절되는 「지금 할 일」 패널 폭 */
const QUEST_TRACKER_WIDTHS = [236, 300, 380] as const;
/** 178차 — 획득 알림 유지 시간(사용자 지시 "최소 30초") · 동시 표시 장수 · 추적기와의 간격 */
const TOAST_HOLD_MS = 30000;
const TOAST_MAX = 4;
const TOAST_GAP_FROM_TRACKER = 12;
const QUEST_TRACKER_HEIGHTS = [124, 172, 224] as const;
type HudWindow = 'status' | 'chat' | 'map' | 'quest';
type HudRect = { x: number; y: number; w: number; h: number };

// ── 상태 패널 레이아웃 ────────────────────────────────
// 텍스트가 패널 밖으로 밀려나지 않도록 모든 요소를 이 상수 기준으로 배치한다.
// (기존 236px 패널에 날씨 문자열이 x=110부터 그려져 우측으로 넘치던 버그 수정)
const SP = {
  x: 16, y: 16, w: 300, h: 112,   // 335차 — 320 × 176에서 줄였다(게이지 14px · 날씨 한 줄 — 넓이 35% 줄임)
  pad: 10,
  /** 게이지 라벨 폭 */
  labelW: 48,
} as const;

/**
 * HUD 패널 공통 **타이틀바(캡션바) 높이**.
 * 규칙(119차 ①): 타이틀바에는 패널 제목과 조절 버튼(◱ 크기 / ◐ 투명)만 들어가고,
 * 컨텐츠는 이 밴드 **아래**에서 시작한다. 버튼(16px)이 밴드 안에 완전히 들어가도록
 * 어떤 축소 단계에서도 20px 아래로 내려가지 않는다.
 */
const HUD_HEADER_H = 20;
/** 타이틀바 안쪽 조절 버튼 y (밴드 상단에서 2px 여유) */
const HUD_CTRL_INSET = 2;
/** 상태 패널 컨텐츠 시작 y — 타이틀바 아래 */
const SP_CONTENT_Y = SP.y + HUD_HEADER_H;

/**
 * HUD 패널 제목(341차 — 모양은 `HudPanelStyle.titleLook` 한 벌 · 팝업과 같다). `x`는 제목 왼쪽, `midY`는 제목 띠 세로 가운데
 * (`hudHeaderMidY`). 글자는 12px 굵게 — 갈무리에서 굵은 판이 있는 유일한 크기다(옛 10px은 굵기가 먹지 않아 가늘었다).
 * 글이 바뀌면(로케일) 폭을 다시 잰다.
 */
function hudTitlePlate(scene: Phaser.Scene, x: number, midY: number, title: string, px = 12): Phaser.GameObjects.Container {
  const look = titleLook();
  const c = scene.add.container(x, midY);
  const g = scene.add.graphics();
  const tx = look === 'tick' ? 7 : look === 'plate' ? 6 : 0;
  const t = scene.add.text(tx, 0, title, {
    fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${px}px`, fontStyle: 'bold', color: titleColor(look),
  }).setOrigin(0, 0.5);
  const paint = (): void => {
    if (!g.active || !t.active) return;
    g.clear();
    paintTitleMark(g, tx, 0, t.width, px, { look, plateH: Math.max(14, Math.ceil(t.height)), platePad: 6 });
  };
  const setText = t.setText.bind(t);
  t.setText = (value: string | string[]) => { const r = setText(value); paint(); return r; };
  paint();
  c.add([g, t]);
  return c;
}

/**
 * 지역 채널 로그 1줄 — 표시 형식이 크기 단계마다 달라서 **시각·머리말·본문을 분리 보관**한다 (119차 ②).
 *  - 큰   : `[HH:MM] [이벤트] 본문`
 *  - 중간 : `[이벤트] 본문`      (시각 제거 — 창 안 글씨 크기는 그대로)
 *  - 최소 : `[이벤트] ...`       (본문 10자 초과 시. 짧은 내용은 그대로 보인다)
 */
interface LogEntry {
  time: string;
  /** `[이벤트]` 같은 태그 또는 `안개낀바다:` 같은 캐릭터 ID (콜론 포함) */
  head: string;
  body: string;
}
/** 최소 단계에서 본문을 '...'로 줄이는 글자 수 기준 */
const LOG_MIN_BODY_CHARS = 10;

/** 원문 메시지 → 머리말(태그/캐릭터 ID) + 본문 분리 */
function splitLogMessage(message: string): { head: string; body: string } {
  const tag = /^(\[[^\]]+\])\s*([\s\S]*)$/.exec(message);
  if (tag) return { head: tag[1], body: tag[2] };
  const id = /^([^:\n]{1,16}:)\s*([\s\S]*)$/.exec(message);
  if (id) return { head: id[1], body: id[2] };
  return { head: '', body: message };
}

/** 원형 날씨 아이콘 배지 반지름 */
const BADGE_R = 13;
/** HUD 축소 3단계(미니맵 M 순환과 같은 문법) · 투명도 4단계 — 마지막 단계도 0이 아니라 아주 희미하게 남긴다 (116차) */
const HUD_SCALES = [1, 0.75, 0.5];
const HUD_ALPHAS = [1, 0.7, 0.4, 0.05];   // 최저 = 뒤 배경이 거의 그대로 비친다 (117차 피드백)
/**
 * 335차 — '대' 단계의 날씨 배지는 **한 줄**이다(옛 2열 × 2행). 캡션 폭이 제각각이라 왼쪽부터 흘려 놓는다
 * (`drawBadge`가 앞 배지의 캡션 폭만큼 밀어 놓는다). 캡션은 짧은 꼴(「11.7m/s」)이고 아이콘이 종류를 말한다.
 */
const FULL_BADGE_R = 10;
const FULL_BADGE_Y = SP_CONTENT_Y + 95;
const FULL_BADGE_GAP = 9;
/** '대' 단계 오른쪽 시계 칸 폭 · 게이지 라벨 폭 */
const FULL_CLOCK_W = 98;
const FULL_LABEL_W = 38;

/**
 * 상태 패널 3단계 레이아웃 (118차 피드백 1) — **축소 = 정보량 축소**이지 글씨 축소가 아니다.
 * 구현은 컨테이너 scale이 아니라 **단계별 재생성**: 글씨 크기는 어느 단계에서나 전체 크기와 같다.
 *  - full  : 배지 2열 × 2행 + 캡션 (기존과 동일)
 *  - icons : 배지 아이콘만 1행 4개 — 아이콘 호버 시 그 항목 설명 툴팁
 *  - none  : HP·피로도·시각만 — 패널 어디든 호버하면 날씨 전체 툴팁
 */
interface StatusLayout { w: number; h: number; date: boolean; badges: 'full' | 'icons' | 'none' }
const SP_LAYOUTS: StatusLayout[] = [
  { w: SP.w, h: SP.h + HUD_HEADER_H, date: true, badges: 'full' },
  { w: 236, h: 132 + HUD_HEADER_H, date: true, badges: 'icons' },
  { w: 196, h: 84 + HUD_HEADER_H, date: false, badges: 'none' },
];

/**
 * 상태 패널 게이지 키 — 렌더와 호버 히트가 **같은 rect 소스**(`barRects`)를 공유한다.
 * xp·hunger·hydration은 '대' 단계 전용(중·소는 118차 정보량 축소 원칙대로 무변경).
 */
type VitalKey = 'hp' | 'fatigue' | 'xp' | 'hunger' | 'hydration';

/** 게이지 라벨 Ko/En — 이 텍스트만 사전을 타고, 수치는 숫자만이라 번역 대상이 아니다 (119차 규칙) */
const VITAL_LABEL: Record<VitalKey, { ko: string; en: string; color: number; icon?: string }> = {
  hp: { ko: '체력', en: 'HP', color: UI.hp },
  fatigue: { ko: '피로도', en: 'Fatigue', color: UI.fatigue },
  xp: { ko: '경험치', en: 'EXP', color: 0xe8ddc0 },
  // 허기·수분은 **라벨 텍스트 대신 픽셀 아이콘**(빵·물방울) — 로케일과 무관해 폭이 흔들리지 않는다
  hunger: { ko: '허기', en: 'Hunger', color: UI.hunger, icon: 'hunger' },
  hydration: { ko: '수분', en: 'Water', color: UI.water, icon: 'hydration' },
};

/** 생존 지표 아이콘 표시 크기(px) */
const VITAL_ICON = 16;

/** 게이지 한 줄의 기하 — `barRects()`가 렌더·히트·툴팁 앵커에 같은 값을 공급한다 */
interface VitalRect {
  key: VitalKey;
  /** 라벨(또는 아이콘) 좌측 x */
  labelX: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 툴팁 앵커 사각형 — 이 박스를 피해 여유 있는 쪽으로 팝업이 펼쳐진다 */
interface TipAnchor { x: number; y: number; w: number; h: number }

/**
 * 상태이상 스트립 — **패널 밖 하단 좌정렬**(SPEC §7).
 * 통일된 칩 프레임 + **16x16 손그림 픽셀 아이콘**(텍스트 약어·이모지 금지 — AGENTS §4).
 * 4개를 넘으면 둘째 줄로 접힌다.
 */
const STRIP = { chip: 22, gap: 4, perRow: 4, top: 6, icon: 16 } as const;

/**
 * 물때 단계 칩(206차) — 상태 패널 **바로 아래 한 줄**(상태이상 스트립은 그 아래로 밀린다).
 * 이름은 누구나 본다(물때표로 알 수 있는 정보). 「물때 감각」(fish_tide ≥ 1)이 있으면
 * 다음 단계까지 남은 분과 입질도 색(테두리)이 붙는다 — 스킬의 몫을 칩이 빼앗지 않게.
 */
const TIDE_CHIP = { h: 22, padX: 6, icon: 16, gap: 4 } as const;

/** 입질도 별 → 칩 테두리 색 (스킬 있을 때만) */
function tideStarColor(stars: number): number {
  if (stars >= 4.5) return 0xffcc44;
  if (stars >= 3.5) return 0x52b788;
  if (stars >= 3) return 0x6fb8e0;
  return 0x8fa4b8;
}

/** 남은 활동 시간 표기 — 상위 0단위는 생략 (44차 compactRemain과 같은 문법) */
function formatRemain(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

/** 배지 idx → 중심 좌표 (레이아웃별) */
function badgePos(layout: StatusLayout, idx: number): { x: number; y: number } {
  if (layout.badges === 'icons') {
    const step = (layout.w - SP.pad * 2) / 4;
    return { x: SP.x + SP.pad + step / 2 + idx * step, y: SP_CONTENT_Y + 108 };
  }
  // '대' — 한 줄 흐름 배치의 처음 자리(실제 x는 `drawBadge`가 캡션 폭대로 민다)
  return { x: SP.x + SP.pad + FULL_BADGE_R + idx * 70, y: FULL_BADGE_Y };
}

// ── 날씨 종류 → 원형 배지 아이콘/색/라벨 ─────────────
// 기상청 SKY/PTY 코드에서 정규화된 WeatherKind 기준 (@tra/core)
// 아이콘은 16x16 손그림 픽셀 아이콘(`PixelIconArt`의 `wx_*`) — OS 글꼴 글리프(☀ ☁ ☂ …)는 기기마다 모양이 달라 쓰지 않는다
const KIND_ICON: Record<WeatherKind, string> = {
  clear: 'wx_clear', partly: 'wx_partly', cloudy: 'wx_cloudy', rain: 'wx_rain',
  sleet: 'wx_sleet', snow: 'wx_snow', shower: 'wx_shower', fog: 'wx_fog',
};
/** 배지 아이콘 한 변(px) — 16x16 아트를 1배로 얹는다(배지 지름 26) */
const BADGE_ICON = 16;
const KIND_COLOR: Record<WeatherKind, number> = {
  clear: 0xffcc44, partly: 0xc8d8e8, cloudy: 0x8fa4b8, rain: 0x4a9fe0,
  sleet: 0x7ab8e0, snow: 0xdfe9ff, shower: 0x3d8fd0, fog: 0x9aa8b0,
};

/** 404차 — 음식 효과 칸 색 · 그림(종류마다) */
const FOOD_BUFF_TINT: Partial<Record<FoodEffectKind, number>> = {
  satiety: 0xe0a060, fatigue_recovery: 0x8fd0a0, movement_endurance: 0x9ac8f0, cold_resistance: 0xf08060, fishing_focus: 0xf6d58a,
};
const FOOD_BUFF_ICON: Partial<Record<FoodEffectKind, string>> = {
  satiety: 'it_dish_braise', fatigue_recovery: 'it_dish_stew', movement_endurance: 'it_dish_stirfry', cold_resistance: 'it_dish_porridge', fishing_focus: 'it_dish_grill',
};
/** 404차 — 음식 효과가 듣는 것 한 줄 */
function foodBuffLine(kind: FoodEffectKind, mag: number, en: boolean): string {
  const p = Math.round(mag * 100);
  switch (kind) {
    case 'satiety': return en ? `Hunger drains ${p}% slower` : `허기 줄어드는 속도 -${p}%`;
    case 'fatigue_recovery': return en ? `Fatigue builds ${p}% slower` : `피로 쌓임 -${p}%`;
    case 'movement_endurance': return en ? `Running and cycling tire you ${p}% less` : `달리기와 자전거 피로 -${p}%`;
    case 'cold_resistance': return en ? 'No chills, no cold-weather hunger' : '오한이 들지 않는다';
    case 'fishing_focus': return en ? `Bites +${p}%` : `입질 +${p}%`;
    default: return '';
  }
}

export class RegionHud extends Phaser.GameObjects.Container {
  private cfg: RegionHudConfig;

  // 상태 패널
  private barsG!: Phaser.GameObjects.Graphics;
  /** 날짜 (KST 명시) */
  private dateText?: Phaser.GameObjects.Text;
  /** 시각 HH:MM:SS */
  private clockText!: Phaser.GameObjects.Text;
  /** 주간/야간 라벨 */
  private dayNightText!: Phaser.GameObjects.Text;
  /** 원형 배지 그래픽 (아이콘 원/테두리) */
  private badgeG!: Phaser.GameObjects.Graphics;
  /** 배지 아이콘 (주야간/날씨/안개/바람 — 16x16 픽셀 아이콘) */
  private badgeGlyphs: Phaser.GameObjects.Image[] = [];
  /** 배지 하단 캡션 */
  private badgeCaptions: Phaser.GameObjects.Text[] = [];
  /** 배지 호버 히트 영역 (아이콘 단계) */
  private badgeHits: Phaser.GameObjects.Rectangle[] = [];
  /** 최신 배지 내용 — 축소 단계의 호버 툴팁이 이 값을 그린다 */
  private badgeData: { icon: string; caption: string; color: number; active: boolean }[] = [];
  /** 호버 툴팁 (커서 우측 하단) */
  private weatherTip?: Phaser.GameObjects.Container;
  /** 현재 상태 패널 레이아웃 */
  private statusLayout: StatusLayout = SP_LAYOUTS[0];

  // ── 생존 지표 UI (126차 P3) ──
  /** 게이지 라벨(체력/피로도/경험치/허기/수분) — 로케일 전환 시 setText 훅이 처리 */
  private vitalLabels = new Map<VitalKey, Phaser.GameObjects.Text>();
  /** 335차 — '대' 단계 게이지 안 숫자(체력 · 피로도 · 허기 · 수분) */
  private vitalNums = new Map<VitalKey, Phaser.GameObjects.Text>();
  /** 열려 있는 호버 팝업의 매초 갱신 훅 (없으면 팝업 없음) */
  private tipRefresh?: () => void;
  /** 게이지 호버 히트 — 수치는 상시 표기하지 않고 호버 팝업으로만 (118차 방향) */
  private vitalHits: Phaser.GameObjects.Rectangle[] = [];
  /** 수치 호버 팝업 */
  private valueTip?: Phaser.GameObjects.Container;
  /** 상태이상 스트립 (패널 밖 — 크기 단계와 무관하게 항상 표시) */
  private stripC?: Phaser.GameObjects.Container;
  /** 스트립 재생성 판단용 시그니처 (id 목록 + 로케일) */
  private stripSig = '';
  /** 물때 단계 칩 (206차 — 패널 밖 바로 아래) */
  private tideC?: Phaser.GameObjects.Container;
  /** 칩 재생성 판단용 시그니처 (로케일 · 크기 단계 · 단계 · 남은 분) */
  private tideSig = '';
  /** 칩 박스(패널 좌표 — statusOffset 전) · 없으면 숨김 */
  private tideBox: TipAnchor | null = null;
  /** 222차 — 제작 진행 칩(물때 칩 아래 · 만드는 게 있을 때만) */
  private craftC?: Phaser.GameObjects.Container;
  private craftSig = '';
  private craftBox: TipAnchor | null = null;
  private craftLabel?: Phaser.GameObjects.Text;
  private craftBar?: Phaser.GameObjects.Graphics;

  /** 상태 패널·지역 채널 래퍼 — 크기(scale)·투명도(alpha)를 통째로 조절 (116차) */
  private statusC!: Phaser.GameObjects.Container;
  /** 지역 채널 패널 구성 오브젝트 — 크기 단계마다 통째로 재생성(중첩 컨테이너+마스크는 입력 시 렌더러 크래시 실측) */
  private logParts: Phaser.GameObjects.GameObject[] = [];
  private statusSize = 0;
  private statusAlpha = 0;
  private chatSize = 0;
  private chatAlpha = 0;
  /** 크기/투명 조절 버튼 (래퍼 밖 — 투명도를 끝까지 내려도 버튼은 남아 복구 가능) */
  private statusCtrl: Phaser.GameObjects.GameObject[] = [];
  private chatCtrl: Phaser.GameObjects.GameObject[] = [];

  // 미니맵
  private miniContainer!: Phaser.GameObjects.Container;
  /** 155차 — 미니맵 아래 「지금 할 일」 추적기 */
  private trackerC?: Phaser.GameObjects.Container;
  /** 385 — 「지금 할 일」 칸의 화면 사각형(가이드가 세상의 목표와 점선으로 잇는다) — 없으면 null */
  trackerBounds(): Phaser.Geom.Rectangle | null { return this.trackerC?.visible ? this.trackerC.getBounds() : null; }
  private trackerData: QuestTrackerData | null = null;
  private trackerSizeIdx = 0;
  private statusOffset = { x: 0, y: 0 };
  private chatPosition?: { x: number; y: number };
  private mapPosition?: { right: number; top: number };
  private trackerPosition?: { right: number; top: number };
  private trackerHeight = 0;
  private hudDrag?: { key: HudWindow; sx: number; sy: number; rect: HudRect };
  private readonly hudMove = (p: Phaser.Input.Pointer): void => {
    const d = this.hudDrag;
    if (!d || !p.isDown) return;
    this.moveHud(d.key,
      Phaser.Math.Clamp(d.rect.x + p.x - d.sx, 6, Math.max(6, GAME_WIDTH - d.rect.w - 6)),
      Phaser.Math.Clamp(d.rect.y + p.y - d.sy, 6, Math.max(6, GAME_HEIGHT - d.rect.h - 6)));
  };
  private readonly hudUp = (): void => { this.hudDrag = undefined; };
  /** 155차 — 우측 획득 토스트(아이템 아이콘 + 수량, 페이드 인/아웃) */
  private toasts: { c: Phaser.GameObjects.Container; h: number }[] = [];
  /** 알림 스택 아래 [모두 닫기] 줄 (2장 이상일 때만) */
  private toastClearC?: Phaser.GameObjects.Container;
  /** 미니맵 타이틀 밴드 높이 (155차 — +/− 버튼이 들어간다) */
  private static readonly MINI_HDR = 18;
  private miniSizeIdx = 0;
  private miniMarker!: Phaser.GameObjects.Arc;
  private miniDispW = 0;
  private miniDispH = 0;
  /** 미니맵 마커 (136차 — 상점 카테고리 · 퀘스트 느낌표/물음표) */
  private miniMarkers: MiniMarker[] = [];
  private miniMarkerC?: Phaser.GameObjects.Container;
  /** 200차 — 그려진 마커(미니맵 로컬 좌표)와 그 셀에 있는 마커 전부(겹쳐 가려진 것 포함) */
  private miniDrawn: { x: number; y: number; m: MiniMarker; items: MiniMarker[] }[] = [];
  /** 200차 — 미니맵 호버 정보 카드 · 강조 링 · 마지막 포인터(화면 좌표 — 마커를 다시 그린 뒤 재판정) */
  private miniTip?: Phaser.GameObjects.Container;
  private miniTipSig = '';
  /** 201차 — 지금 카드의 마커(미니맵 로컬) · 카드 화면 사각형 — 마커에서 카드로 가는 동안 붙잡는 데 쓴다 */
  private miniTipHit: { x: number; y: number; items: MiniMarker[] } | null = null;
  private miniTipRect: Phaser.Geom.Rectangle | null = null;
  private miniTipRing?: Phaser.GameObjects.Graphics;
  private miniHoverPtr: { x: number; y: number } | null = null;
  private miniPlayerWorld: { x: number; y: number } | null = null;

  // 퀵슬롯
  private slotContainers: Phaser.GameObjects.Container[] = [];
  /** 퀵슬롯 띠 화면 사각형(198차 — 화면 예약) */
  private quickBarRect: HudRect = { x: 0, y: 0, w: 0, h: 0 };
  /** 슬롯별 아이콘 오브젝트 (이미지/이모지 동적 교체) */
  private slotIcons: (Phaser.GameObjects.GameObject | null)[] = [];

  // 로그/채팅 (지역 채널 — 마스크 클립 + 스크롤백)
  private logLines: LogEntry[] = [];
  private logText!: Phaser.GameObjects.Text;
  /** 로그 뷰포트 (헤더 아래 ~ 입력란 위 — 마스크/스크롤 대상) */
  private logRect = { x: 0, y: 0, w: 0, h: 0 };
  /** 패널 전체 (휠 스크롤 호버 판정) */
  private logAreaRect = { x: 0, y: 0, w: 0, h: 0 };
  /** 스크롤 오프셋 — 0 = 맨 위 … maxScroll = 맨 아래(최신) */
  private logScrollY = 0;
  private logBarG?: Phaser.GameObjects.Graphics;
  private logMaskShape?: Phaser.GameObjects.Graphics;
  private logDragging = false;
  private logWheelHandler?: (p: Phaser.Input.Pointer, go: unknown, dx: number, dy: number) => void;
  private logMoveHandler?: (p: Phaser.Input.Pointer) => void;
  private logUpHandler?: () => void;

  constructor(scene: Phaser.Scene, cfg: RegionHudConfig) {
    super(scene);
    this.cfg = cfg;
    this.setScrollFactor(0);
    // 201차 — 미니맵 정보 카드: 지도 밖 포인터 이동(카드로 가는 길) · 창 밖으로 나가면 닫기
    scene.input.on('pointermove', this.onScenePointerMove);
    scene.input.on('gameout', this.onMiniGameOut);
    this.setDepth(200);

    const st = loadSettings();
    this.statusSize = Phaser.Math.Clamp(st.hudStatusSize ?? 0, 0, SP_LAYOUTS.length - 1);
    this.statusAlpha = Phaser.Math.Clamp(st.hudStatusAlpha ?? 0, 0, HUD_ALPHAS.length - 1);
    this.chatSize = Phaser.Math.Clamp(st.hudChatSize ?? 0, 0, HUD_SCALES.length - 1);
    this.chatAlpha = Phaser.Math.Clamp(st.hudChatAlpha ?? 0, 0, HUD_ALPHAS.length - 1);

    this.createMiniMap();
    this.createQuickslots();
    this.applyStatusView();
    this.applyChatView();   // createLogPanel 포함 (크기 단계 반영)
    scene.input.on('pointermove', this.hudMove);
    scene.input.on('pointerup', this.hudUp);
    scene.input.on('gameout', this.hudUp);

    // 화면 고정 히트 영역 보정 (카메라 스크롤 시 퀵슬롯 클릭 어긋남 방지)
    applyScreenFixed(this);

    this.updateStatus();
    scene.time.addEvent({ delay: 1000, loop: true, callback: this.updateStatus, callbackScope: this });
    // 251차 — 설정 「접근성」에서 색 구분 보정 · 모양 표시를 바꾸면 한 번 그려 둔 것을 다시 그린다
    scene.game.events.on('a11y-changed', this.onA11yChanged);
  }

  /** 251차 — 색 보정이 바뀌었다: 서명을 비우고 다시 그린다(게이지 · 물때 칩 · 스트립 · 미니맵 나 · 추적기 · 퀵슬롯) */
  private readonly onA11yChanged = (): void => {
    if (!this.scene) return;
    this.tideSig = '';
    this.stripSig = '';
    this.craftSig = '';
    this.miniMarker?.setFillStyle(cv(0xff4040));
    this.updateStatus();
    if (this.trackerData) this.layoutTracker();
    this.refreshQuickslots();
  };

  // ═══════════════════════════════════════════════════
  // 좌상단 상태 패널 (HP / 피로도 / 시계 / 날씨)
  // ═══════════════════════════════════════════════════
  /** 상태 패널 파괴 — 단계 재생성 전 필수(안 걷으면 뒤에 겹쳐 남는다, 118차 채널 사례와 동일) */
  private destroyStatusPanel(): void {
    this.hideWeatherTip();
    this.hideValueTip();
    this.statusC?.destroy();          // 컨테이너 destroy = 자식까지
    this.badgeGlyphs = [];
    this.badgeCaptions = [];
    this.badgeHits = [];
    this.vitalHits = [];
    this.vitalLabels.clear();
    // 스트립은 패널 밖 컨테이너 — 단계마다 y가 달라지므로 시그니처를 비워 다음 틱에 재생성시킨다
    this.stripC?.destroy();
    this.stripC = undefined;
    this.stripSig = '';
    this.tideC?.destroy();
    this.tideC = undefined;
    this.tideSig = '';
    this.tideBox = null;
    this.craftC?.destroy();
    this.craftC = undefined;
    this.craftSig = '';
    this.craftBox = null;
  }

  /**
   * 상태 패널 생성 — `statusSize` 단계에 맞춘 **실치수 레이아웃**.
   * 글씨 크기는 단계와 무관하게 같다(작은 패널에서 글씨까지 줄어들면 읽을 수 없다 — 118차 피드백).
   */
  private createStatusPanel(): void {
    this.destroyStatusPanel();
    const L = SP_LAYOUTS[Phaser.Math.Clamp(this.statusSize, 0, SP_LAYOUTS.length - 1)];
    this.statusLayout = L;

    // 래퍼는 HUD(this)의 자식 — (116차엔 `statusC.add(statusC)`로 자기 자신에 넣어 화면에 아예 안 나왔다)
    this.statusC = this.scene.add.container(0, 0);
    this.add(this.statusC);
    const bg = this.scene.add.graphics();
    paintHudPanel(bg, SP.x, SP.y, L.w, L.h, { headerH: HUD_HEADER_H });
    this.statusC.add(bg);

    // 타이틀바 — 제목은 좌측, 조절 버튼(◱ ◐)은 우측(rebuildCtrl). 아래 컨텐츠와 겹치지 않는다.
    this.statusC.add(hudTitlePlate(this.scene, SP.x + 12, hudHeaderMidY(SP.y, HUD_HEADER_H), '상태'));
    if (L.badges === 'full') {
      // 335차 — 게이지와 날씨 줄 사이 가는 금
      bg.fillStyle(UI.edge, 0.9); bg.fillRect(SP.x + 8, SP_CONTENT_Y + 80, L.w - 16, 1);
      bg.fillStyle(UI.bevelHi, 0.45); bg.fillRect(SP.x + 8, SP_CONTENT_Y + 81, L.w - 16, 1);
    }

    const lx = SP.x + SP.pad;
    const full = L.badges === 'full';

    // ── 게이지 라벨 — rect는 barRects()가 단일 소스(렌더·히트 공유) ──
    this.vitalLabels.clear();
    this.barsG = this.scene.add.graphics();
    for (const r of this.barRects()) {
      const iconKey = VITAL_LABEL[r.key].icon;
      if (iconKey) {
        // 허기·수분 = 텍스트 라벨 대신 픽셀 아이콘 (호버 툴팁이 이름을 설명한다)
        const img = addPixelIcon(this.scene, iconKey, r.labelX + VITAL_ICON / 2, r.y + r.h / 2, VITAL_ICON);
        if (img) this.statusC.add(img);
        continue;
      }
      // 경험치 라벨은 `Lv.n`이라 updateStatus에서 매초 갱신한다(생성 시엔 빈 문자열)
      const label = this.scene.add.text(r.labelX, r.y + r.h / 2,
        r.key === 'xp' ? '' : this.vitalLabelText(r.key), {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#ABB1BD', fontStyle: 'bold',
        }).setOrigin(0, 0.5);
      this.vitalLabels.set(r.key, label);
      this.statusC.add(label);
    }
    this.statusC.add(this.barsG);
    // 335차 — '대' 단계는 숫자를 게이지 안에 적는다(체력 · 피로도 = 「지금 / 최대」 · 허기 · 수분 = 지금 값)
    this.vitalNums.clear();
    if (full) {
      for (const r of this.barRects()) {
        if (r.key === 'xp') continue;
        const num = this.scene.add.text(r.x + Math.round(r.w / 2), r.y + Math.round(r.h / 2), '', {
          fontFamily: 'monospace', fontSize: '10px', color: '#ffffff',
        }).setOrigin(0.5).setStroke('#0a0c0f', 2);   // 테는 한 칸씩만 — 픽셀 글꼴에 두꺼운 테를 두르면 뭉친다
        this.vitalNums.set(r.key, num);
        this.statusC.add(num);
      }
    }
    this.createVitalHits();

    // ── 날짜 / 시각 (KST 명시) — 최소 단계는 시각만 ──
    // '대'는 경험치 바(+52)가 끼어 날짜·시계가 14px 아래로 밀린다. '중/소'는 무변경.
    //  335차 — '대'는 오른쪽 칸에 시계(위) · 날짜 · 주야(아래)를 오른쪽 맞춤으로 쌓는다. '중/소'는 옛 자리 그대로.
    const rightX = SP.x + L.w - SP.pad;
    if (L.date) {
      this.dateText = full
        ? this.scene.add.text(rightX, SP_CONTENT_Y + 34, '', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: UI_TEXT.muted }).setOrigin(1, 0)
        : this.scene.add.text(lx, SP_CONTENT_Y + 52, '', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: UI_TEXT.muted });
      this.statusC.add(this.dateText);
    } else {
      this.dateText = undefined;
    }

    const clockY = full ? SP_CONTENT_Y + 8 : L.date ? SP_CONTENT_Y + 68 : SP_CONTENT_Y + 50;
    this.clockText = this.scene.add.text(full ? rightX : lx, clockY, '', {
      fontFamily: 'monospace', fontSize: '18px', color: UI_TEXT.body, fontStyle: 'bold',
    }).setOrigin(full ? 1 : 0, 0);
    this.statusC.add(this.clockText);

    // '중/소'의 x는 updateStatus에서 시계 실폭 기준으로 다시 잡는다(생성 시점엔 시계가 비어 있다)
    this.dayNightText = full
      ? this.scene.add.text(rightX, SP_CONTENT_Y + 48, '', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#ffcc44' }).setOrigin(1, 0)
      : this.scene.add.text(lx + 92, clockY + 5, '', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffcc44' });
    this.statusC.add(this.dayNightText);

    // ── 원형 날씨 배지 (주야간 / 날씨 / 안개 / 바람) ──
    this.badgeG = this.scene.add.graphics();
    this.statusC.add(this.badgeG);

    if (L.badges !== 'none') {
      for (let i = 0; i < 4; i++) {
        const { x: bx, y: by } = badgePos(L, i);
        // 아이콘은 갱신 때 텍스처만 바꾼다(`drawBadge`). 처음에는 맑음으로 자리만 잡는다
        const glyph = addPixelIcon(this.scene, 'wx_clear', bx, by, BADGE_ICON);
        if (glyph) {
          this.badgeGlyphs[i] = glyph;
          this.statusC.add(glyph);
        }
        if (L.badges === 'full') {
          // wordWrap으로 슬롯 폭을 넘지 못하게 한다 (maxLines는 쓰지 않는다 —
          // 값이 잘려 '맑음 25.9°C'가 '맑음'이 되어버린다)
          const cap = this.scene.add.text(bx + FULL_BADGE_R + 4, by, '', {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: UI_TEXT.body,
          }).setOrigin(0, 0.5);
          this.badgeCaptions.push(cap);
          this.statusC.add(cap);
        } else {
          // 아이콘 단계 — 캡션 대신 **아이콘 호버 툴팁**
          const hit = this.scene.add.rectangle(bx, by, BADGE_R * 2 + 8, BADGE_R * 2 + 8, 0xffffff, 0.001)
            .setInteractive({ useHandCursor: false });
          hit.on('pointerover', (p: Phaser.Input.Pointer) => this.showWeatherTip([i], p));
          hit.on('pointermove', (p: Phaser.Input.Pointer) => this.moveWeatherTip(p));
          hit.on('pointerout', () => this.hideWeatherTip());
          this.badgeHits.push(hit);
          this.statusC.add(hit);
        }
      }
      if (L.badges === 'full') {
        // 335차 — 캡션이 짧은 꼴이라 날씨 줄에 올리면 네 가지 전체 설명을 띄운다
        const hit = this.scene.add.rectangle(SP.x + L.w / 2, FULL_BADGE_Y, L.w - 12, FULL_BADGE_R * 2 + 6, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: false });
        hit.on('pointerover', (p: Phaser.Input.Pointer) => this.showWeatherTip([0, 1, 2, 3], p));
        hit.on('pointermove', (p: Phaser.Input.Pointer) => this.moveWeatherTip(p));
        hit.on('pointerout', () => this.hideWeatherTip());
        this.badgeHits.push(hit);
        this.statusC.add(hit);
      }
    } else {
      // 최소 단계 — 패널 어디든 호버하면 날씨 4종 전체를 커서 우측 하단에 띄운다
      const hit = this.scene.add.rectangle(SP.x + L.w / 2, SP_CONTENT_Y + (L.h - HUD_HEADER_H) / 2, L.w, L.h - HUD_HEADER_H, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      hit.on('pointerover', (p: Phaser.Input.Pointer) => this.showWeatherTip([0, 1, 2, 3], p));
      hit.on('pointermove', (p: Phaser.Input.Pointer) => this.moveWeatherTip(p));
      hit.on('pointerout', () => this.hideWeatherTip());
      this.badgeHits.push(hit);
      this.statusC.add(hit);
    }
  }

  // ── 생존 지표 게이지 (126차 P3) ─────────────────────
  /**
   * 게이지 라벨 텍스트 — **항상 한국어 원문**을 넘긴다.
   * `Text.setText` i18n 훅이 사전으로 번역하고, 로케일 전환 시 `setLocale`이 원문으로 되돌려 다시 번역한다
   * (여기서 영어를 직접 넣으면 ko로 되돌아올 때 역방향 사전이 없어 영어가 굳는다 — 118차 규칙).
   */
  private vitalLabelText(key: VitalKey): string {
    return VITAL_LABEL[key].ko;
  }

  /**
   * 게이지 rect 단일 소스. 렌더(`updateStatus`)와 호버 히트(`createVitalHits`)가 이 값을 공유하므로
   * 레이아웃을 고쳐도 툴팁 판정이 어긋나지 않는다.
   *
   * '대' 배치 (CONTENT_Y 기준):
   *   좌: 체력 +12 / 피로도 +32 / 경험치 +52(얇게 6px)
   *   우: 허기 +68 / 수분 +84 (컴팩트 — 날짜·시계 우측 컬럼)
   */
  private barRects(): VitalRect[] {
    const L = this.statusLayout;
    const lx = SP.x + SP.pad;
    const bx = lx + SP.labelW;
    const bw = L.w - SP.pad * 2 - SP.labelW;
    if (L.badges !== 'full') {
      return [
        { key: 'hp', labelX: lx, x: bx, y: SP_CONTENT_Y + 12, w: bw, h: 10 },
        { key: 'fatigue', labelX: lx, x: bx, y: SP_CONTENT_Y + 32, w: bw, h: 10 },
      ];
    }
    // 335차 '대' — 왼쪽에 게이지 넉 줄(14px · 숫자는 게이지 안), 오른쪽 칸(`FULL_CLOCK_W`)은 시계 · 날짜.
    //   체력 +8 / 피로도 +26 / 경험치 +45(얇게 6px · 라벨 `Lv.n`) / 허기 · 수분 +58 한 줄(라벨은 픽셀 아이콘)
    const fx = lx + FULL_LABEL_W;
    const fw = L.w - SP.pad * 2 - FULL_LABEL_W - FULL_CLOCK_W - 6;
    const half = Math.floor((fx + fw - lx - 8) / 2);   // 허기 · 수분 한 칸(아이콘 20 + 바)
    return [
      { key: 'hp', labelX: lx, x: fx, y: SP_CONTENT_Y + 8, w: fw, h: 14 },
      { key: 'fatigue', labelX: lx, x: fx, y: SP_CONTENT_Y + 26, w: fw, h: 14 },
      { key: 'xp', labelX: lx, x: fx, y: SP_CONTENT_Y + 45, w: fw, h: 6 },
      { key: 'hunger', labelX: lx, x: lx + 20, y: SP_CONTENT_Y + 58, w: half - 20, h: 14 },
      { key: 'hydration', labelX: lx + half + 8, x: lx + half + 28, y: SP_CONTENT_Y + 58, w: half - 20, h: 14 },
    ];
  }

  /** 게이지 호버 히트 — 라벨~바 전체를 덮는다(얇은 바를 정확히 겨냥하지 않아도 뜨게) */
  private createVitalHits(): void {
    for (const r of this.barRects()) {
      const x0 = Math.min(r.labelX, r.x) - 2;
      const w = r.x + r.w - x0 + 2;
      const hit = this.scene.add.rectangle(x0 + w / 2, r.y + r.h / 2, w, Math.max(r.h + 8, 16), 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      const anchor: TipAnchor = { x: x0, y: r.y - 4, w, h: r.h + 8 };
      hit.on('pointerover', () => this.showValueTip(r.key, anchor));
      hit.on('pointerout', () => this.hideValueTip());
      this.vitalHits.push(hit);
      this.statusC.add(hit);
    }
  }

  /** 게이지 현재/최대 + 비율 — 툴팁과 렌더가 같은 값을 쓴다 */
  private vitalValue(key: VitalKey): { cur: number; max: number; ratio: number; extra?: string } {
    const v = GameState.vitals;
    const p = GameState.player;
    switch (key) {
      case 'hp': return { cur: Math.round(v.hp), max: v.maxHp, ratio: v.maxHp > 0 ? v.hp / v.maxHp : 0 };
      case 'fatigue': return { cur: Math.round(v.fatigue), max: v.maxFatigue, ratio: v.maxFatigue > 0 ? v.fatigue / v.maxFatigue : 0 };
      // 221차 — 최대는 100 고정이 아니다(대식가 · 큰 물통 스킬로 늘어난다 — 구: /100이라 바가 넘치고 호버가 틀렸다)
      case 'hunger': return { cur: Math.round(v.hunger), max: v.maxHunger, ratio: v.maxHunger > 0 ? v.hunger / v.maxHunger : 0 };
      case 'hydration': return { cur: Math.round(v.hydration), max: v.maxHydration, ratio: v.maxHydration > 0 ? v.hydration / v.maxHydration : 0 };
      case 'xp': {
        const lv = p.level ?? 1;
        // 138차 — 만렙에서도 XP는 쌓인다. 바는 채운 채로 두고 누적치를 숫자로 보여준다.
        if (lv >= MAX_LEVEL) {
          return { cur: Math.round(p.experience ?? 0), max: 0, ratio: 1, extra: `Lv.${lv} MAX` };
        }
        const need = xpToNext(lv);
        return { cur: Math.round(p.experience ?? 0), max: need, ratio: need > 0 ? (p.experience ?? 0) / need : 0, extra: `Lv.${lv}` };
      }
    }
  }

  /**
   * 수치 호버 팝업 — 상시 숫자를 없앤 대신(SPEC §7) 호버로만 보여준다.
   * 라벨(사전 대상)과 수치(숫자만)를 **분리된 Text**로 그린다 — 통짜 문자열은 i18n 규칙이 갉아먹는다(119차).
   */
  private showValueTip(key: VitalKey, anchor: TipAnchor): void {
    this.hideValueTip();
    const d = VITAL_LABEL[key];
    const val = this.vitalValue(key);
    const pct = Math.round(val.ratio * 100);
    // 허기·수분은 100 만점 지표라 **비율 표기**가 직관적이다 — `62% / 100%`.
    // 체력·피로도·경험치는 절대치가 의미를 가지므로 `현재 / 최대 (비율)`을 유지한다.
    const valueStr = d.icon
      ? `${val.cur}% / ${val.max}%`
      : (val.max > 0 ? `${val.cur} / ${val.max} (${pct}%)` : `(${pct}%)`);

    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 7;
    const label = this.scene.add.text(padX, padY, this.vitalLabelText(key), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#F0ECE1', fontStyle: 'bold',
    });
    const value = this.scene.add.text(padX, padY + 16, valueStr, {
      fontFamily: 'monospace', fontSize: '12px', color: '#F0ECE1',
    });
    c.add([label, value]);
    let h = padY * 2 + 32;
    let w = padX * 2 + Math.max(label.width, value.width);
    if (val.extra) {
      const ex = this.scene.add.text(padX, padY + 32, val.extra, {
        fontFamily: 'monospace', fontSize: '11px', color: '#e8ddc0',
      });
      c.add(ex);
      w = Math.max(w, padX * 2 + ex.width);
      h += 16;
    }
    g.fillStyle(0x0f1115, 0.96);
    g.fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, d.color, 0.9);
    g.strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
    // 매초 갱신 — 게이지는 실시간으로 줄어든다(팝업이 멈춰 있으면 거짓 정보가 된다)
    this.tipRefresh = () => this.showValueTip(key, anchor);
  }

  private hideValueTip(): void {
    this.tipRefresh = undefined;
    this.valueTip?.destroy();
    this.valueTip = undefined;
  }

  /**
   * 툴팁을 **앵커 옆 여유 공간 쪽으로** 펼친다 (커서 추종 아님 —
   * 칩/게이지 위에서 마우스를 움직여도 팝업이 흔들리지 않는다).
   * 좌우는 남는 폭이 큰 쪽, 상하는 남는 높이가 큰 쪽으로 확장하고 화면 안으로 클램프한다.
   */
  private anchorTip(c: Phaser.GameObjects.Container, a: TipAnchor): void {
    a = { ...a, x: a.x + this.statusOffset.x, y: a.y + this.statusOffset.y };
    const gap = 6;
    const w = c.width, h = c.height;
    const roomR = GAME_WIDTH - (a.x + a.w) - gap * 2;
    const roomL = a.x - gap * 2;
    let x = (roomR >= w || roomR >= roomL) ? a.x + a.w + gap : a.x - gap - w;
    x = Math.min(Math.max(4, x), Math.max(4, GAME_WIDTH - w - 4));
    const roomD = GAME_HEIGHT - a.y - 4;
    const roomU = a.y + a.h - 4;
    let y = (roomD >= h || roomD >= roomU) ? a.y : a.y + a.h - h;
    y = Math.min(Math.max(4, y), Math.max(4, GAME_HEIGHT - h - 4));
    c.setPosition(x, y);
  }

  // ── 상태이상 스트립 (패널 밖 하단 좌정렬) ────────────
  /** 활성 목록이 바뀔 때만 재생성 — 매초 파괴/생성하면 호버가 끊긴다 */
  private refreshStatusStrip(): void {
    const list = GameState.statuses;
    // 324차 — 과적(짐 무게 40kg 초과)도 이 띠의 한 칸이다. 단계가 바뀔 때만 다시 그린다
    const encStage = GameState.encumbrance.stage;
    const encChip = encStage >= 2;
    // 365차 — 반려동물 배웅을 받고 나온 출조(발자국 칸)
    const pawBonus = HomeStore.care.sendOffActive ?? 0;
    const pawChip = pawBonus > 0;
    // 404차 — 먹어서 걸린 음식 효과(종류마다 한 칸 · 아래 막대 = 남은 몫 — 10% 단위로만 다시 그린다)
    const buffs = GameState.foodBuffs;
    const buffSig = buffs.map((b) => `${b.kind}:${Math.ceil((b.leftMs / Math.max(1, b.totalMs)) * 10)}`).join(',');
    const sig = `${getLocale()}|${this.statusSize}|${this.tideBox ? 1 : 0}|${this.craftBox ? 1 : 0}|${list.map((a) => a.id).join(',')}|w${encStage}|p${pawChip ? 1 : 0}|f${buffSig}`;
    if (sig === this.stripSig) return;
    this.stripSig = sig;
    this.stripC?.destroy();
    this.stripC = undefined;
    if (list.length === 0 && !encChip && !pawChip && buffs.length === 0) return;

    const c = this.scene.add.container(0, 0);
    // 물때 칩이 있으면 그 아래로 내려간다
    const above = this.craftBox ?? this.tideBox;
    const y0 = above ? above.y + above.h + STRIP.gap : SP.y + this.statusLayout.h + STRIP.top;
    // 툴팁 앵커는 **스트립 전체 박스**다 — 칩 하나에 붙이면 팝업이 옆 칩들을 덮어
    // 다른 상태이상으로 커서를 옮길 수 없다(실렌더에서 확인).
    const chipCount = list.length + (encChip ? 1 : 0) + (pawChip ? 1 : 0) + buffs.length;
    const rows = Math.ceil(chipCount / STRIP.perRow);
    const stripBox: TipAnchor = {
      x: SP.x,
      y: y0,
      w: Math.min(chipCount, STRIP.perRow) * (STRIP.chip + STRIP.gap) - STRIP.gap,
      h: rows * (STRIP.chip + STRIP.gap) - STRIP.gap,
    };
    list.forEach((a, i) => {
      const def = getStatusEffect(a.id);
      if (!def) return;
      const col = i % STRIP.perRow;
      const row = Math.floor(i / STRIP.perRow);
      const x = SP.x + col * (STRIP.chip + STRIP.gap);
      const y = y0 + row * (STRIP.chip + STRIP.gap);
      const g = this.scene.add.graphics();
      g.fillStyle(def.badge.color, 0.32);
      g.fillRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      g.lineStyle(1.2, def.badge.color, 0.95);
      g.strokeRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      // 칩 안의 그림 = 16x16 손그림 픽셀 아이콘 (로케일 무관 — 사전을 타지 않는다)
      const icon = addPixelIcon(this.scene, def.badge.icon, x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.icon);
      const hit = this.scene.add.rectangle(x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.chip + 2, STRIP.chip + 2, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      hit.on('pointerover', () => this.showStatusTip(def.id, stripBox));
      hit.on('pointerout', () => this.hideValueTip());
      c.add(icon ? [g, icon, hit] : [g, hit]);
    });
    // 324차 — 과적 칸(가방 그림 · 단계 색). 상태 이상 칸들 뒤에 선다
    if (encChip) {
      const i = list.length;
      const x = SP.x + (i % STRIP.perRow) * (STRIP.chip + STRIP.gap);
      const y = y0 + Math.floor(i / STRIP.perRow) * (STRIP.chip + STRIP.gap);
      const color = ENCUMBRANCE_TINT[encStage];
      const g = this.scene.add.graphics();
      g.fillStyle(color, 0.32);
      g.fillRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      g.lineStyle(1.2, color, 0.95);
      g.strokeRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      const icon = addPixelIcon(this.scene, 'it_backpack', x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.icon);
      const hit = this.scene.add.rectangle(x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.chip + 2, STRIP.chip + 2, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      hit.on('pointerover', () => this.showEncumbranceTip(stripBox));
      hit.on('pointerout', () => this.hideValueTip());
      c.add(icon ? [g, icon, hit] : [g, hit]);
    }
    // 365차 — 배웅 발자국 칸(분홍) — 호버하면 입질 보탬
    if (pawChip) {
      const i = list.length + (encChip ? 1 : 0);
      const x = SP.x + (i % STRIP.perRow) * (STRIP.chip + STRIP.gap);
      const y = y0 + Math.floor(i / STRIP.perRow) * (STRIP.chip + STRIP.gap);
      const color = 0xe8a0a8;
      const g = this.scene.add.graphics();
      g.fillStyle(color, 0.32).fillRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      g.lineStyle(1.2, color, 0.95).strokeRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      const icon = addPixelIcon(this.scene, 'it_paw', x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.icon);
      const hit = this.scene.add.rectangle(x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.chip + 2, STRIP.chip + 2, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      hit.on('pointerover', () => this.showPawTip(stripBox, pawBonus));
      hit.on('pointerout', () => this.hideValueTip());
      c.add(icon ? [g, icon, hit] : [g, hit]);
    }
    // 404차 — 음식 효과 칸(그릇 그림 · 따뜻한 색 · 아래 막대 = 남은 몫) — 호버하면 이름 · 듣는 것 · 남은 시간
    buffs.forEach((b, k) => {
      const i = list.length + (encChip ? 1 : 0) + (pawChip ? 1 : 0) + k;
      const x = SP.x + (i % STRIP.perRow) * (STRIP.chip + STRIP.gap);
      const y = y0 + Math.floor(i / STRIP.perRow) * (STRIP.chip + STRIP.gap);
      const color = FOOD_BUFF_TINT[b.kind] ?? 0xf6d58a;
      const g = this.scene.add.graphics();
      g.fillStyle(color, 0.28).fillRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      g.lineStyle(1.2, color, 0.95).strokeRoundedRect(x, y, STRIP.chip, STRIP.chip, 4);
      const frac = Math.max(0, Math.min(1, b.leftMs / Math.max(1, b.totalMs)));
      g.fillStyle(color, 0.95).fillRect(x + 3, y + STRIP.chip - 4, Math.max(1, Math.round((STRIP.chip - 6) * frac)), 2);
      const icon = addPixelIcon(this.scene, FOOD_BUFF_ICON[b.kind] ?? 'it_dish_stew', x + STRIP.chip / 2, y + STRIP.chip / 2 - 1, STRIP.icon);
      const hit = this.scene.add.rectangle(x + STRIP.chip / 2, y + STRIP.chip / 2, STRIP.chip + 2, STRIP.chip + 2, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      hit.on('pointerover', () => this.showFoodBuffTip(stripBox, b.kind));
      hit.on('pointerout', () => this.hideValueTip());
      c.add(icon ? [g, icon, hit] : [g, hit]);
    });
    this.stripC = c;
    c.setPosition(this.statusOffset.x, this.statusOffset.y);
    this.add(c);
    applyScreenFixed(this);
  }

  // ── 물때 단계 칩 (206차 — 패널 밖 바로 아래) ────────────
  /** 단계가 바뀌거나(스킬이 있으면) 남은 분이 바뀔 때만 재생성 — 홈타운은 물때가 없다 */
  private refreshTideChip(): void {
    const hidden = this.cfg.regionId.includes('hometown');
    const st = hidden ? null : tideFlowStateAt();
    const skilled = GameState.skillRank('fish_tide') >= 1;
    const remain = st ? Math.max(1, st.minutesToPhaseEnd) : 0;
    const sig = st ? `${getLocale()}|${this.statusSize}|${st.phase}|${skilled ? remain : ''}|${a11ySig()}` : 'none';
    if (sig === this.tideSig) return;
    this.tideSig = sig;
    this.tideC?.destroy();
    this.tideC = undefined;
    this.tideBox = null;
    if (!st) return;

    const x = SP.x, y = SP.y + this.statusLayout.h + STRIP.top;
    const maxW = this.statusLayout.w;
    const color = skilled ? cv(tideStarColor(TIDE_FLOW_PROFILE[st.phase].stars)) : 0x8fa4b8;
    const label = skilled
      ? `${TIDE_FLOW_LABEL_KO[st.phase]} · ${remain}분 뒤 ${TIDE_FLOW_LABEL_KO[st.nextPhase]}`
      : TIDE_FLOW_LABEL_KO[st.phase];
    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    const icon = addPixelIcon(this.scene, 'tide', x + TIDE_CHIP.padX + TIDE_CHIP.icon / 2, y + TIDE_CHIP.h / 2, TIDE_CHIP.icon);
    const textX = x + TIDE_CHIP.padX + TIDE_CHIP.icon + TIDE_CHIP.gap;
    const t = this.scene.add.text(textX, y + TIDE_CHIP.h / 2, label, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1',
    }).setOrigin(0, 0.5);
    const avail = maxW - (textX - x) - TIDE_CHIP.padX;
    // 좁은 단계에서 넘치면 다음 단계 이름을 빼고 남은 분만 남긴다(말줄임이 숫자를 먹지 않게)
    if (skilled && t.width > avail) t.setText(`${TIDE_FLOW_LABEL_KO[st.phase]} · ${remain}분`);
    clampTextWidth(t, avail);
    const w = Math.min(maxW, Math.ceil(textX - x + t.width + TIDE_CHIP.padX));
    g.fillStyle(0x0f1115, 0.82);
    g.fillRoundedRect(x, y, w, TIDE_CHIP.h, 4);
    g.lineStyle(1.2, color, 0.95);
    g.strokeRoundedRect(x, y, w, TIDE_CHIP.h, 4);
    // 251차 — 「모양으로도 표시」: 입질도(별)를 칩 아래 테 위 작은 칸 수로도(테 색만으로 가르던 것)
    if (skilled && shapeCuesOn()) {
      const n = Math.max(1, Math.round(TIDE_FLOW_PROFILE[st.phase].stars));
      g.fillStyle(0xffffff, 0.95);
      for (let k = 0; k < n; k++) g.fillRect(textX + k * 5, y + TIDE_CHIP.h - 4, 3, 3);
    }
    const box: TipAnchor = { x, y, w, h: TIDE_CHIP.h };
    const hit = this.scene.add.rectangle(x + w / 2, y + TIDE_CHIP.h / 2, w, TIDE_CHIP.h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: false });
    hit.on('pointerover', () => this.showTideTip(box));
    hit.on('pointerout', () => this.hideValueTip());
    c.add(icon ? [g, icon, t, hit] : [g, t, hit]);
    this.tideC = c;
    this.tideBox = box;
    c.setPosition(this.statusOffset.x, this.statusOffset.y);
    this.add(c);
    applyScreenFixed(this);
  }

  // ── 제작 진행 칩 (222차 — 물때 칩 바로 아래, 만드는 게 있을 때만) ────────────
  /** 지금 칩이 보여 줄 건 — 먼저 끝나는 쪽 */
  private craftFocus(): CraftJob | null {
    const act = (['hand', 'bench'] as const).map((l) => CraftingStore.activeJob(l)).filter((j): j is CraftJob => !!j);
    if (!act.length) return null;
    return act.reduce((a, b) => (CraftingStore.remainingMs(a) <= CraftingStore.remainingMs(b) ? a : b));
  }

  /** 칩 틀은 건이 바뀔 때만 다시 만들고(호버 유지), 글자 · 막대는 매초 제자리에서 고친다 */
  private refreshCraftChip(): void {
    const job = this.craftFocus();
    const lanes = CraftingStore.allJobs().length;
    const sig = job ? `${getLocale()}|${this.statusSize}|${this.tideBox ? this.tideBox.y + this.tideBox.h : 0}|${job.id}|${lanes}` : 'none';
    if (sig !== this.craftSig) {
      this.craftSig = sig;
      this.craftC?.destroy();
      this.craftC = undefined;
      this.craftBox = null;
      this.craftLabel = undefined;
      this.craftBar = undefined;
      if (!job) return;
      const x = SP.x;
      const y = this.tideBox ? this.tideBox.y + this.tideBox.h + STRIP.gap : SP.y + this.statusLayout.h + STRIP.top;
      const w = this.statusLayout.w;
      const c = this.scene.add.container(0, 0);
      const g = this.scene.add.graphics();
      g.fillStyle(0x0f1115, 0.82);
      g.fillRoundedRect(x, y, w, TIDE_CHIP.h, 4);
      g.lineStyle(1.2, 0xd8a656, 0.95);
      g.strokeRoundedRect(x, y, w, TIDE_CHIP.h, 4);
      const icon = addPixelIcon(this.scene, job.lane === 'bench' ? 'it_workbench' : 'it_rig',
        x + TIDE_CHIP.padX + TIDE_CHIP.icon / 2, y + TIDE_CHIP.h / 2 - 1, TIDE_CHIP.icon);
      const textX = x + TIDE_CHIP.padX + TIDE_CHIP.icon + TIDE_CHIP.gap;
      const label = this.scene.add.text(textX, y + TIDE_CHIP.h / 2 - 1, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#ffe8bf',
      }).setOrigin(0, 0.5);
      const bar = this.scene.add.graphics();
      const box: TipAnchor = { x, y, w, h: TIDE_CHIP.h };
      const hit = this.scene.add.rectangle(x + w / 2, y + TIDE_CHIP.h / 2, w, TIDE_CHIP.h, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: false });
      hit.on('pointerover', () => this.showCraftTip(box));
      hit.on('pointerout', () => this.hideValueTip());
      c.add(icon ? [g, bar, icon, label, hit] : [g, bar, label, hit]);
      this.craftC = c;
      this.craftBox = box;
      this.craftLabel = label;
      this.craftBar = bar;
      c.setPosition(this.statusOffset.x, this.statusOffset.y);
      this.add(c);
      applyScreenFixed(this);
    }
    if (!job || !this.craftBox || !this.craftLabel || !this.craftBar) return;
    const bp = getBlueprint(job.bpId);
    const b = this.craftBox;
    const more = lanes > 1 ? ` 외 ${lanes - 1}` : '';
    const avail = b.w - (this.craftLabel.x - b.x) - TIDE_CHIP.padX;
    this.craftLabel.setText(`${bp?.nameKo ?? ''} ${job.done + 1}/${job.qty}${more} · ${durText(CraftingStore.remainingMs(job))}`);
    if (this.craftLabel.width > avail) this.craftLabel.setText(`${job.done + 1}/${job.qty} · ${durText(CraftingStore.remainingMs(job))}`);
    clampTextWidth(this.craftLabel, avail);
    // 지금 1개 진행 막대 — 칩 아래 테두리 안쪽 2px
    const p = CraftingStore.progressOf(job);
    this.craftBar.clear();
    this.craftBar.fillStyle(0x323742, 1);
    this.craftBar.fillRect(b.x + 3, b.y + b.h - 4, b.w - 6, 2);
    this.craftBar.fillStyle(0x52b788, 1);
    this.craftBar.fillRect(b.x + 3, b.y + b.h - 4, Math.round((b.w - 6) * p), 2);
  }

  /** 제작 칩 툴팁 — 줄(맨손 · 작업대)마다 만드는 것 · 개수 · 남은 시간 · 기다리는 건 */
  private showCraftTip(anchor: TipAnchor): void {
    this.hideValueTip();
    const jobs = CraftingStore.allJobs();
    if (!jobs.length) return;
    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 8, maxW = 260;
    const parts: Phaser.GameObjects.Text[] = [];
    let yy = padY;
    const line = (s: string, color: string, size: string, bold = false): void => {
      const tx = this.scene.add.text(padX, yy, s, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: size, color, wordWrap: { width: maxW },
        fontStyle: bold ? 'bold' : 'normal',
      });
      parts.push(tx);
      yy = tx.y + tx.height + 3;
    };
    for (const lane of ['hand', 'bench'] as const) {
      const list = CraftingStore.laneJobs(lane);
      if (!list.length) continue;
      line(lane === 'hand' ? '손으로 만드는 중' : '작업대에서 만드는 중', '#ffd58a', '11px', true);
      list.forEach((j, i) => {
        const bp = getBlueprint(j.bpId);
        const name = bp?.nameKo ?? '';
        if (i === 0) {
          const pct = Math.round(CraftingStore.progressOf(j) * 100);
          line(`${name} ${j.done + 1}/${j.qty} · ${pct}% · 남은 시간 ${durText(CraftingStore.remainingMs(j))}`, '#F0ECE1', '11px');
          if (j.stopAfterUnit) line('지금 것까지만 만들고 멈춘다', '#A9AFBC', '10px');
        } else {
          line(`기다리는 중 — ${name} ${j.qty}개`, '#A9AFBC', '10px');
        }
      });
    }
    c.add(parts);
    const w = padX * 2 + Math.max(...parts.map((p) => p.width));
    const h = yy - 3 + padY;
    g.fillStyle(0x0f1115, 0.96);
    g.fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, 0xd8a656, 0.95);
    g.strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
    this.tipRefresh = () => this.showCraftTip(anchor);
  }

  /** 물때 칩 툴팁 — (스킬 없음) 물 방향 / (스킬) 단계 한마디 · 다음 단계까지 */
  private showTideTip(anchor: TipAnchor): void {
    this.hideValueTip();
    const st = tideFlowStateAt();
    const skilled = GameState.skillRank('fish_tide') >= 1;
    const dir = st.direction === 'flood' ? '물이 들어오는 중' : st.direction === 'ebb' ? '물이 빠지는 중' : '물이 멈췄다';
    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 8, maxW = 240;
    const tipIcon = addPixelIcon(this.scene, 'tide', padX + 9, padY + 9, 16);
    if (tipIcon) c.add(tipIcon);
    const nameX = tipIcon ? padX + 24 : padX;
    const name = this.scene.add.text(nameX, padY + 2, TIDE_FLOW_LABEL_KO[st.phase], {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    });
    const parts: Phaser.GameObjects.Text[] = [name];
    let yy = Math.max(name.y + name.height, padY + 18) + 4;
    const line = (s: string, color: string, size: string): void => {
      const tx = this.scene.add.text(padX, yy, s, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: size, color, wordWrap: { width: maxW },
      });
      parts.push(tx);
      yy = tx.y + tx.height + 4;
    };
    // 스킬이 있으면 단계 한마디가 물 방향까지 말한다(같은 말 두 번 금지)
    if (!skilled) line(dir, '#F0ECE1', '11px');
    else {
      line(TIDE_FLOW_NOTE_KO[st.phase], '#e8ddc0', '10px');
      line(`${Math.max(1, st.minutesToPhaseEnd)}분 뒤 ${TIDE_FLOW_LABEL_KO[st.nextPhase]}`, '#ffcc44', '11px');
    }
    c.add(parts);
    const w = padX * 2 + Math.max(nameX - padX + name.width, ...parts.slice(1).map((p) => p.width));
    const h = yy - 4 + padY;
    const color = skilled ? cv(tideStarColor(TIDE_FLOW_PROFILE[st.phase].stars)) : 0x8fa4b8;
    g.fillStyle(0x0f1115, 0.96);
    g.fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, color, 0.95);
    g.strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
    this.tipRefresh = () => this.showTideTip(anchor);
  }

  /**
   * 상태이상 툴팁 — 아이콘 · 이름 · 남은 시간(자연치유) 또는 치료 수단 · 설명 (Ko/En).
   * **매초 갱신**되므로 남은 시간이 실시간으로 줄어든다. 상태가 풀리면 스스로 닫힌다.
   */
  private showStatusTip(id: StatusEffectId, anchor: TipAnchor): void {
    this.hideValueTip();
    const a = GameState.statuses.find((x) => x.id === id);
    const def = a ? getStatusEffect(a.id) : undefined;
    if (!a || !def) return;
    const en = getLocale() === 'en';
    const remain = statusRemainMs(a);
    const sub = remain !== null
      ? `${en ? 'Recovers in' : '자연치유까지'} ${formatRemain(remain)}`
      : (en ? STATUS_CURE_LABEL[def.cure].en : STATUS_CURE_LABEL[def.cure].ko);

    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 8, maxW = 240;
    // 제목 줄 = 아이콘 + 이름 (스트립 칩과 같은 그림이라 어느 배지의 설명인지 즉시 연결된다)
    const tipIcon = addPixelIcon(this.scene, def.badge.icon, padX + 9, padY + 9, 16);
    if (tipIcon) c.add(tipIcon);
    const nameX = tipIcon ? padX + 24 : padX;
    const name = this.scene.add.text(nameX, padY + 2, en ? def.nameEn : def.nameKo, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    });
    // wordWrap 아래는 고정 y 금지 — 실측 흐름 배치 (119차 규칙)
    const subT = this.scene.add.text(padX, name.y + name.height + 4, sub, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffcc44',
      wordWrap: { width: maxW },
    });
    const desc = this.scene.add.text(padX, subT.y + subT.height + 4, en ? def.descEn : def.descKo, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#F0ECE1',
      wordWrap: { width: maxW },
    });
    c.add([name, subT, desc]);
    const w = padX * 2 + Math.max(nameX - padX + name.width, subT.width, desc.width);
    const h = desc.y + desc.height + padY;
    g.fillStyle(0x0f1115, 0.96);
    g.fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, def.badge.color, 0.95);
    g.strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
    this.tipRefresh = () => this.showStatusTip(id, anchor);
  }

  /** 324차 — 과적 칸 설명(지금 무게 · 단계 · 무엇이 달라졌나). 숫자는 지금 값으로 다시 그린다 */
  /** 365차 — 배웅 칸 호버: 이름 한 줄 + 입질 보탬 한 줄 */
  /** 404차 — 음식 효과 칸 툴팁(이름 · 듣는 것 · 남은 시간). 호버 때의 값이다 */
  private showFoodBuffTip(anchor: TipAnchor, kind: FoodEffectKind): void {
    this.hideValueTip();
    const b = GameState.foodBuffs.find((x) => x.kind === kind);
    if (!b) return;
    const en = getLocale() === 'en';
    const color = FOOD_BUFF_TINT[b.kind] ?? 0xf6d58a;
    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 8;
    const icon = addPixelIcon(this.scene, FOOD_BUFF_ICON[b.kind] ?? 'it_dish_stew', padX + 9, padY + 9, 16);
    if (icon) c.add(icon);
    const name = this.scene.add.text(padX + 24, padY + 2, en ? (b.nameEn || b.nameKo) : b.nameKo, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    });
    const line = this.scene.add.text(padX, padY + 24, foodBuffLine(b.kind, b.magnitude, en), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#c8d2dc',
    });
    const min = Math.max(1, Math.ceil(b.leftMs / 60_000));
    const left = this.scene.add.text(padX, line.y + line.height + 3, en ? `${min} min left` : `${min}분 남음`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#9aa6b2',
    });
    c.add([name, line, left]);
    const w = Math.max(name.x + name.width, line.x + line.width, left.x + left.width) + padX, h = left.y + left.height + padY;
    g.fillStyle(0x0f1115, 0.96).fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, color, 0.95).strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
  }

  private showPawTip(anchor: TipAnchor, bonus: number): void {
    this.hideValueTip();
    const en = getLocale() === 'en';
    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 8;
    const icon = addPixelIcon(this.scene, 'it_paw', padX + 9, padY + 9, 16);
    if (icon) c.add(icon);
    const name = this.scene.add.text(padX + 24, padY + 2, en ? 'Seen off' : '배웅', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    });
    const line = this.scene.add.text(padX, padY + 24, en ? `Bites +${(bonus * 100).toFixed(1)}%` : `입질 +${(bonus * 100).toFixed(1)}%`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#c8d2dc',
    });
    c.add([name, line]);
    const w = Math.max(name.x + name.width, line.x + line.width) + padX, h = line.y + line.height + padY;
    g.fillStyle(0x0f1115, 0.96).fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, 0xe8a0a8, 0.95).strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
  }

  private showEncumbranceTip(anchor: TipAnchor): void {
    this.hideValueTip();
    const enc = GameState.encumbrance;
    if (enc.stage < 2) return;
    const en = getLocale() === 'en';
    const color = ENCUMBRANCE_TINT[enc.stage];
    const c = this.scene.add.container(0, 0);
    const g = this.scene.add.graphics();
    c.add(g);
    const padX = 10, padY = 8, maxW = 240;
    const tipIcon = addPixelIcon(this.scene, 'it_backpack', padX + 9, padY + 9, 16);
    if (tipIcon) c.add(tipIcon);
    const nameX = tipIcon ? padX + 24 : padX;
    // 이름은 상태를 가리키는 말로 — 「짐 무거움」 · 「짐 매우 무거움」 · 「움직일 수 없음」(「짐이 움직일 수 없다」는 짐이 주어가 돼 틀린 말이다)
    const label = en ? ENCUMBRANCE_LABEL[enc.stage].en : enc.immobile ? ENCUMBRANCE_LABEL[4].ko : `짐 ${ENCUMBRANCE_LABEL[enc.stage].ko}`;
    const name = this.scene.add.text(nameX, padY + 2, `${label} · ${carryWeightText(GameState.carriedWeightG)}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    });
    const pct = (m: number): string => `${Math.round((1 - m) * 100)}%`;
    const more = (m: number): string => `${Math.round((m - 1) * 100)}%`;
    const lines: string[] = enc.immobile
      ? [en ? 'You cannot move until you put something down.' : '짐을 내려놓기 전에는 그 자리에서 움직일 수 없다.']
      : [
        en ? `Walking −${pct(enc.moveMult)}` : `걷기 ${pct(enc.moveMult)} 느림`,
        enc.canRun ? (en ? `Running bonus −${pct(enc.runBonus)}` : `달리기 덧속도 ${pct(enc.runBonus)} 줄어듦`) : (en ? 'Cannot run' : '달릴 수 없다'),
        en ? 'Cannot ride the bicycle' : '자전거를 탈 수 없다',
        en ? `Hunger +${more(enc.drainMult[0])} · Thirst +${more(enc.drainMult[1])} · Fatigue +${more(enc.drainMult[2])}`
          : `허기 ${more(enc.drainMult[0])} · 수분 ${more(enc.drainMult[1])} · 피로 ${more(enc.drainMult[2])} 더 든다`,
      ];
    const subT = this.scene.add.text(padX, name.y + name.height + 4, lines.join('\n'), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffcc44', lineSpacing: 3,
      wordWrap: { width: maxW },
    });
    const desc = this.scene.add.text(padX, subT.y + subT.height + 4,
      en ? 'Up to 40kg is fine. Over 40kg you slow down, over 55kg much more, over 70kg you cannot move.'
        : '40kg까지는 평소와 같다. 40kg을 넘으면 느려지고, 55kg을 넘으면 훨씬 심해지며, 70kg을 넘으면 움직일 수 없다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#F0ECE1',
        wordWrap: { width: maxW },
      });
    c.add([name, subT, desc]);
    const w = padX * 2 + Math.max(nameX - padX + name.width, subT.width, desc.width);
    const h = desc.y + desc.height + padY;
    g.fillStyle(0x0f1115, 0.96);
    g.fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, color, 0.95);
    g.strokeRoundedRect(0, 0, w, h, 5);
    c.setSize(w, h);
    this.valueTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.anchorTip(c, anchor);
    this.tipRefresh = () => this.showEncumbranceTip(anchor);
  }

  // ── 날씨 호버 툴팁 (축소 단계 전용) ──────────────────
  /** 커서 우측 하단에 날씨 항목 설명을 띄운다 (아이콘 + 텍스트) */
  private showWeatherTip(indices: number[], p: Phaser.Input.Pointer): void {
    this.hideWeatherTip();
    if (this.badgeData.length < 4) return;
    const rows = indices.map((i) => this.badgeData[i]).filter(Boolean);
    if (rows.length === 0) return;

    const c = this.scene.add.container(0, 0);
    const padX = 10, padY = 8, rowH = 26, r = 11;   // 원 지름 22 — 16px 아이콘이 원 안에 든다
    const g = this.scene.add.graphics();
    c.add(g);
    let maxTextW = 0;
    rows.forEach((row, idx) => {
      const cy = padY + rowH / 2 + idx * rowH;
      const glyph = addPixelIcon(this.scene, row.icon, padX + r, cy, BADGE_ICON);
      glyph?.setAlpha(row.active ? 1 : 0.4);
      const cap = this.scene.add.text(padX + r * 2 + 6, cy, row.caption, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: row.active ? '#F0ECE1' : '#80899B',
      }).setOrigin(0, 0.5);
      maxTextW = Math.max(maxTextW, cap.width);
      c.add(glyph ? [glyph, cap] : [cap]);
    });
    const w = padX * 2 + r * 2 + 6 + maxTextW;
    const h = padY * 2 + rows.length * rowH;
    g.fillStyle(0x0f1115, 0.96);
    g.fillRoundedRect(0, 0, w, h, 5);
    g.lineStyle(1.2, 0x4d5667, 0.95);
    g.strokeRoundedRect(0, 0, w, h, 5);
    // 배지 원 (아이콘 뒤)
    rows.forEach((row, idx) => {
      const cy = padY + rowH / 2 + idx * rowH;
      g.fillStyle(row.active ? row.color : 0x2a2f38, row.active ? 0.28 : 0.5);
      g.fillCircle(padX + r, cy, r);
      g.lineStyle(1.2, row.active ? row.color : 0x3a4a58, row.active ? 0.95 : 0.7);
      g.strokeCircle(padX + r, cy, r);
    });
    c.setSize(w, h);
    this.weatherTip = c;
    this.add(c);
    applyScreenFixed(this);
    this.moveWeatherTip(p);
  }

  /** 툴팁을 커서 우측 하단에 붙인다 (화면 밖으로 나가면 반대편으로) */
  private moveWeatherTip(p: Phaser.Input.Pointer): void {
    const c = this.weatherTip;
    if (!c) return;
    const w = c.width, h = c.height;
    let x = p.x + 14, y = p.y + 16;
    if (x + w > GAME_WIDTH - 4) x = Math.max(4, p.x - 14 - w);
    if (y + h > GAME_HEIGHT - 4) y = Math.max(4, p.y - 16 - h);
    c.setPosition(x, y);
  }

  private hideWeatherTip(): void {
    this.weatherTip?.destroy();
    this.weatherTip = undefined;
  }

  /**
   * 335차 — '대' 단계 날씨 줄: 날씨 · 시정 · 바람을 **한 줄**로 흘려 놓는다(사각 배지 20px + 캡션).
   * 낮 · 밤(0번)은 그리지 않는다 — 오른쪽 칸 글(「주간 · 야간」)이 말하고, 해 아이콘이 둘 나란히 서지 않는다(툴팁에는 남는다).
   * 캡션이 길어 줄을 넘으면 이름을 뗀 꼴(「바람 11.7m/s」 → 「11.7m/s」)로 다시 놓는다 — 아이콘이 종류를 말한다.
   */
  private paintFullBadges(): void {
    const R = FULL_BADGE_R, by = FULL_BADGE_Y;
    const limit = SP.x + this.statusLayout.w - SP.pad;
    this.badgeGlyphs[0]?.setVisible(false);
    this.badgeCaptions[0]?.setVisible(false);
    const place = (compact: boolean, paint: boolean): number => {
      let x = SP.x + SP.pad;
      for (let i = 1; i < 4; i++) {
        const d = this.badgeData[i];
        if (!d) continue;
        const bx = Math.round(x) + R;
        const cap = this.badgeCaptions[i];
        cap?.setPosition(bx + R + 4, by).setText(compact ? d.caption.replace(/^\S+\s+/, '') : d.caption)
          .setColor(d.active ? UI_TEXT.body : '#6b7482');
        if (paint) {
          this.badgeG.fillStyle(0x0a0c0f, 1); this.badgeG.fillRect(bx - R, by - R, R * 2, R * 2);
          this.badgeG.fillStyle(d.active ? d.color : 0x3a4250, d.active ? 0.9 : 0.7); this.badgeG.fillRect(bx - R + 1, by - R + 1, R * 2 - 2, R * 2 - 2);
          this.badgeG.fillStyle(UI.inset, 1); this.badgeG.fillRect(bx - R + 2, by - R + 2, R * 2 - 4, R * 2 - 4);
          const glyph = this.badgeGlyphs[i];
          const tex = ensurePixelIcon(this.scene, d.icon, 1);
          if (glyph) { if (tex) glyph.setTexture(tex); glyph.setPosition(bx, by).setDisplaySize(16, 16).setAlpha(d.active ? 1 : 0.4); }
        }
        x = bx + R + 4 + (cap?.width ?? 0) + FULL_BADGE_GAP;
      }
      return x - FULL_BADGE_GAP;
    };
    const compact = place(false, false) > limit;
    place(compact, true);
  }

  /**
   * 원형 배지 1개 렌더.
   * @param active 비활성이면 어둡게 (해당 기상 현상이 없음)
   */
  private drawBadge(idx: number, icon: string, caption: string, color: number, active: boolean): void {
    // 내용은 단계와 무관하게 항상 기록한다 — 축소 단계의 호버 툴팁이 이 값을 그린다
    this.badgeData[idx] = { icon, caption, color, active };
    if (this.statusLayout.badges === 'none') return;

    if (this.statusLayout.badges === 'full') {
      // 335차 — '대'는 넷이 다 모인 뒤 한 줄로 흘려 놓는다(캡션 폭이 제각각이라 앞 것을 재야 뒤 것 자리가 나온다)
      if (idx === 3) this.paintFullBadges();
      return;
    }
    const tex = ensurePixelIcon(this.scene, icon, 1);

    const { x: bx, y: by } = badgePos(this.statusLayout, idx);
    this.badgeG.fillStyle(active ? color : 0x2a2f38, active ? 0.28 : 0.5);
    this.badgeG.fillCircle(bx, by, BADGE_R);
    this.badgeG.lineStyle(1.5, active ? color : 0x3a4a58, active ? 0.95 : 0.7);
    this.badgeG.strokeCircle(bx, by, BADGE_R);

    if (tex) this.badgeGlyphs[idx]?.setTexture(tex).setAlpha(active ? 1 : 0.4);
    this.badgeCaptions[idx]?.setText(caption).setColor(active ? '#F0ECE1' : '#60697B');
  }

  private updateStatus = (): void => {
    const p = GameState.player;

    // ── 게이지 (체력·피로도 / '대'는 경험치·허기·수분 추가) ──
    // 최대치는 100 고정이 아니다 — 레벨·스킬·상태이상이 maxHp/maxFatigue를 바꾼다(125차).
    this.barsG.clear();
    const low = GameState.isVitalsLow;
    for (const r of this.barRects()) {
      const val = this.vitalValue(r.key);
      // 허기·수분은 임계(20%) 미만이면 경고색
      // 251차 — 색 구분 보정 · 「모양으로도 표시」면 경고 막대 전체에 빗금(빨강 ↔ 노랑 막대가 같은 색으로 보이는 눈)
      const warn = (r.key === 'hunger' || r.key === 'hydration') && val.ratio < 0.2;
      // 335차 — 파인 홈에 색 띠(위 밝은 줄 · 아래 그늘). 막대 본색은 이름표가 있어 그대로
      paintGauge(this.barsG, r.x, r.y, r.w, r.h, Phaser.Math.Clamp(val.ratio, 0, 1), warn ? cv(0xe04b3a) : VITAL_LABEL[r.key].color);
      if (warn) drawHatch(this.barsG, r.x, r.y, r.w, r.h, 0xffffff, 0.6, 4);
      const num = this.vitalNums.get(r.key);
      if (num) num.setText(r.key === 'hp' || r.key === 'fatigue' ? `${val.cur} / ${val.max}` : `${val.cur}`);
      if (r.key === 'xp') {
        const lv = p.level ?? 1;
        this.vitalLabels.get('xp')?.setText(lv >= MAX_LEVEL ? 'Lv.MAX' : `Lv.${lv}`);
      }
    }
    // 허기·수분 임계 시 라벨을 붉게 (감속·피로 가중이 걸린 상태)
    for (const key of ['hunger', 'hydration'] as const) {
      this.vitalLabels.get(key)?.setColor(low ? '#ff9a8a' : '#ABB1BD');
    }

    // ── 물때 칩 · 상태이상 스트립 (패널 밖 — 칩이 위, 스트립이 그 아래) ──
    this.refreshTideChip();
    this.refreshCraftChip();
    this.refreshStatusStrip();
    // 열린 호버 팝업이 있으면 같은 주기로 다시 그린다(남은 시간·수치 실시간)
    this.tipRefresh?.();

    // ── 날짜/시각 (KST 고정) ──
    // 사용자의 로컬 타임존이 KST가 아니어도 게임 시간은 항상 한국시간 기준이므로
    // toLocaleString에 Asia/Seoul을 명시해 실제 KST를 표시한다.
    const now = new Date();
    const kst = kstParts(now);
    // 134차 — 실습생 기한 D-nn (STORY_SPEC §6 상태 패널 뱃지)
    // ⚠ dl 은 음수가 될 수 있다(기한 초과) — 그대로 넣으면 `D--3` 이 된다(135차 실측).
    const dl = StoryStore.deadlineDaysLeft();
    const ddayTxt = dl == null ? ''
      : dl >= 0 ? ` · D-${dl}` : ` · D+${-dl} (기한 초과)`;
    const fullL = this.statusLayout.badges === 'full';
    // 335차 — '대'는 오른쪽 칸이 좁다: 날짜는 「12월 1일 (화)」, 기한 뱃지는 주야 줄 뒤에 붙인다
    this.dateText?.setText(fullL ? `${kst.mo}월 ${kst.d}일 (${kst.dow})` : `${kst.y}년 ${kst.mo}월 ${kst.d}일 (${kst.dow}) · KST${ddayTxt}`);
    this.clockText.setText(`${kst.hh}:${kst.mi}:${kst.ss}`);

    const night = isNightHour(Number(kst.hh));
    this.dayNightText.setText(`${night ? '야간' : '주간'}${fullL ? ddayTxt : ''}`).setColor(night ? '#A6ACB9' : '#ffcc44');
    // 시계 폭은 **텍스트가 채워진 뒤에야** 확정된다 — 생성 시점(빈 문자열, width 0)에 잡으면 시계 위에 겹친다
    if (!fullL) this.dayNightText.setX(SP.x + SP.pad + this.clockText.width + 8);

    // ── 원형 날씨 배지 ──
    const region = this.cfg.regionId;
    const kind = ExternalDataStore.getWeatherKind(region);
    const kma = ExternalDataStore.getKmaWeather(region);
    const marine = ExternalDataStore.getRegionMarineWeather(region);

    this.badgeG.clear();

    // 1) 주간/야간
    this.drawBadge(0, night ? 'wx_night' : 'wx_clear', night ? '어두움' : '밝음',
      night ? 0x8fa9d0 : 0xffcc44, true);   // '대'는 그리지 않는다 — 오른쪽 칸이 「주간 · 야간」을 적는다(툴팁에는 남는다)

    // 2) 날씨 (기상청 SKY/PTY)
    const tempC = kma?.tempC ?? marine?.airTempC;
    this.drawBadge(1, KIND_ICON[kind], tempC !== undefined ? `${WEATHER_LABEL[kind]} ${tempC.toFixed(1)}°C` : WEATHER_LABEL[kind],
      KIND_COLOR[kind], true);   // 날씨는 종류 이름까지 그대로(짧다)

    // 3) 안개 — 해양기상 시정(HORIZON_VISIBL) 기반. 시정 관측소가 없으면 비활성.
    const vis = marine?.visibilityM;
    const foggy = kind === 'fog' || (vis !== undefined && vis < 1000);
    this.drawBadge(2, 'wx_fog',
      vis !== undefined ? (foggy ? `안개 ${(vis / 1000).toFixed(1)}km` : `시정 ${(vis / 1000).toFixed(1)}km`) : '안개 —',
      0x9aa8b0, foggy);

    // 4) 바람 — 기상청 풍속 우선, 없으면 해양기상 실측
    const wind = kma?.windSpeedMs ?? marine?.windSpeedMs;
    const windy = wind !== undefined && wind >= 4;
    this.drawBadge(3, 'wx_wind', wind !== undefined ? `바람 ${wind.toFixed(1)}m/s` : '바람 —',
      cv(windy ? 0x6fd3e0 : 0x4a86b0), wind !== undefined);
  };

  // ═══════════════════════════════════════════════════
  // 우상단 미니맵 (M 키 크기 순환)
  // ═══════════════════════════════════════════════════
  private createMiniMap(): void {
    // 지형 그리드를 1타일=1px 텍스처로 1회 베이킹
    const texKey = `rhud_mini_${this.cfg.mapId}`;
    if (!this.scene.textures.exists(texKey)) {
      const total = this.cfg.cols * this.cfg.rows;
      if (total > 60_000) {
        // 대형(심리스) 맵 — Graphics 커맨드 수십만 개는 generateTexture가 느리다.
        // CanvasTexture에 ImageData로 직접 픽셀을 쓰는 경로 (한 번에 O(N) 바이트 쓰기).
        const tex = this.scene.textures.createCanvas(texKey, this.cfg.cols, this.cfg.rows);
        const ctx = tex ? canvasContextOf(tex) : null;
        if (!tex || !ctx) { if (tex) destroyCanvasTexture(tex); return; }
        const img = ctx.createImageData(this.cfg.cols, this.cfg.rows);
        const d = img.data;
        let i = 0;
        for (let r = 0; r < this.cfg.rows; r++) {
          const row = this.cfg.terrain[r];
          for (let c = 0; c < this.cfg.cols; c++) {
            const col = this.cfg.miniColorAt?.(c, r) ?? MINI_COL[row[c]];
            d[i] = (col >> 16) & 255; d[i + 1] = (col >> 8) & 255; d[i + 2] = col & 255; d[i + 3] = 255;
            i += 4;
          }
        }
        try { ctx.putImageData(img, 0, 0); }
        catch { destroyCanvasTexture(tex); return; }
        if (!refreshCanvasTexture(tex, `미니맵 ${texKey}`)) { destroyCanvasTexture(tex); return; }
      } else {
        const g = this.scene.add.graphics();
        for (let r = 0; r < this.cfg.rows; r++) {
          for (let c = 0; c < this.cfg.cols; c++) {
            g.fillStyle(MINI_COL[this.cfg.terrain[r][c]], 1);
            g.fillRect(c, r, 1, 1);
          }
        }
        g.generateTexture(texKey, this.cfg.cols, this.cfg.rows);
        g.destroy();
      }
    }

    this.miniContainer = this.scene.add.container(0, 0);
    this.add(this.miniContainer);
    this.buildMiniMap();
  }

  private buildMiniMap(): void {
    this.hideMiniTip();
    this.miniHoverPtr = null;
    this.miniContainer.removeAll(true);

    const size = MINI_SIZES[this.miniSizeIdx];
    const scale = Math.min(size / this.cfg.cols, size / this.cfg.rows);
    this.miniDispW = this.cfg.cols * scale;
    this.miniDispH = this.cfg.rows * scale;

    const HDR = RegionHud.MINI_HDR;
    const ox = (this.mapPosition?.right ?? GAME_WIDTH - 11) - this.miniDispW - 5;
    const oy = (this.mapPosition?.top ?? 11) + 5 + HDR;
    this.miniContainer.setPosition(ox, oy);

    // 타이틀 밴드(155차) — 제목 + [−][+] 크기 버튼. 컨텐츠(지도)는 밴드 아래에서 시작한다(119차 규칙).
    const frame = this.scene.add.graphics();
    paintHudPanel(frame, -5, -5 - HDR, this.miniDispW + 10, this.miniDispH + 10 + HDR, { alpha: 0.95, headerH: HDR });
    this.miniContainer.add(frame);
    this.miniContainer.add(hudTitlePlate(this.scene, 7, hudHeaderMidY(-5 - HDR, HDR), '지도'));
    this.miniContainer.add(this.dragHeader('map', -5, -5 - HDR, this.miniDispW - 32, HDR));
    const mkBtn = (x: number, glyph: string, onClick: () => void): void => {
      const top = -5 - HDR + 2;
      const g = this.scene.add.graphics();
      g.fillStyle(0x16181d, 0.92); g.fillRoundedRect(x, top, 14, 14, 3);
      g.lineStyle(1, 0x4d5667, 1); g.strokeRoundedRect(x, top, 14, 14, 3);
      const t = this.scene.add.text(x + 7, top + 7, glyph, { fontFamily: 'sans-serif', fontSize: '11px', color: '#B1B7C2', fontStyle: 'bold' }).setOrigin(0.5);
      const hit = this.scene.add.rectangle(x + 7, top + 7, 16, 16, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => t.setColor('#ffffff'));
      hit.on('pointerout', () => t.setColor('#B1B7C2'));
      // 클릭 핸들러 안에서 미니맵을 재생성하면 입력 디스패치 중 오브젝트가 사라진다 — 다음 틱으로
      hit.on('pointerdown', () => { this.scene.time.delayedCall(0, () => { onClick(); restoreHandCursor(this.scene); }); });
      this.miniContainer.add([g, t, hit]);
    };
    mkBtn(this.miniDispW + 5 - 34, '−', () => this.stepMiniMapSize(-1));
    mkBtn(this.miniDispW + 5 - 16, '+', () => this.stepMiniMapSize(1));

    const img = this.scene.add.image(0, 0, `rhud_mini_${this.cfg.mapId}`)
      .setOrigin(0, 0)
      .setScale(scale)
      .setAlpha(0.92)
      .setInteractive();
    // 200차 — 마커 호버 정보 카드. 마커 아이콘은 입력을 받지 않으므로 지도 이미지가 포인터를 받는다
    //  (topOnly — 다른 창이 미니맵을 덮고 있으면 이미지가 이벤트를 못 받아 카드도 뜨지 않는다).
    img.on('pointermove', (p: Phaser.Input.Pointer) => { this.miniHoverPtr = { x: p.x, y: p.y }; this.updateMiniTip(); });
    // 지도 밖으로 나가도 바로 지우지 않는다 — 카드(지도 바깥)로 가는 중일 수 있다. 판정은 씬 pointermove(`onScenePointerMove`)
    img.on('pointerout', (p: Phaser.Input.Pointer) => { this.miniHoverPtr = { x: p.x, y: p.y }; this.updateMiniTip(); });
    // 미니맵 클릭 → 정규화 좌표 이벤트 (dev: Ctrl+클릭 순간이동 — RegionFieldScene가 소비)
    img.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const ev = p.event as MouseEvent | undefined;
      const nx = Phaser.Math.Clamp((p.x - this.miniContainer.x) / this.miniDispW, 0, 1);
      const ny = Phaser.Math.Clamp((p.y - this.miniContainer.y) / this.miniDispH, 0, 1);
      this.scene.events.emit('minimap-click', nx, ny, !!ev?.ctrlKey);
    });
    this.miniContainer.add(img);

    const hint = this.scene.add.text(this.miniDispW / 2, this.miniDispH + 6, 'M 전체 지도', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#868FA0',
    }).setOrigin(0.5, 0);
    this.miniContainer.add(hint);

    this.miniMarkerC = this.scene.add.container(0, 0);
    this.miniContainer.add(this.miniMarkerC);
    this.drawMiniMarkers();

    this.miniMarker = this.scene.add.circle(0, 0, 3.5, cv(0xff4040)).setStrokeStyle(1, 0xffffff, 0.9);
    this.miniContainer.add(this.miniMarker);

    // 재구성된 자식 히트 영역 보정
    applyScreenFixed(this.miniContainer);
    this.clampHud('map');
  }

  /** 155차 — 타이틀바 [−]/[+]: 크기 단계 이동 (150 ↔ 250 ↔ 350, 양 끝에서 멈춘다) */
  stepMiniMapSize(dir: 1 | -1): void {
    const next = Phaser.Math.Clamp(this.miniSizeIdx + dir, 0, MINI_SIZES.length - 1);
    if (next === this.miniSizeIdx) return;
    this.resizeMiniMap(next);
  }

  /**
   * 200차 — 미니맵 크기를 바꾸면 그 아래 붙어 있던 「지금 할 일」도 따라 움직인다.
   * 구: 추적기 자리는 처음 한 번(작은 지도 기준)만 정해져, 지도를 키우면 지도 아래쪽을 덮었다(규칙 10).
   * 붙어 있던 추적기(사용자가 옮기지 않음)이거나 커진 지도와 겹치면 지도 바로 아래로 다시 붙인다.
   */
  private resizeMiniMap(idx: number): void {
    const oldBottom = this.miniBottomY();
    const wasDocked = !this.trackerPosition || Math.abs(this.trackerPosition.top - oldBottom) < 2;
    this.miniSizeIdx = idx;
    this.buildMiniMap();
    if (!this.trackerPosition) return;
    const m = this.hudRect('map'), q = this.hudRect('quest');
    const overlaps = !!this.trackerC && q.x < m.x + m.w && q.x + q.w > m.x && q.y < m.y + m.h && q.y + q.h > m.y;
    if (wasDocked || overlaps) {
      this.trackerPosition = { right: this.trackerPosition.right, top: this.miniBottomY() };
      this.layoutTracker();
      this.relayoutToasts();
    }
  }

  /** 미니맵 하단 y (화면 좌표) — 추적기·토스트가 그 아래에 선다 */
  private miniBottomY(): number { return this.miniContainer.y + this.miniDispH + 22; }

  // ═══════════════════════════════════════════════════
  // 155차 — 「지금 할 일」 추적기 (미니맵 아래)
  // ═══════════════════════════════════════════════════
  setQuestTracker(data: QuestTrackerData | null): void {
    const same = JSON.stringify(data) === JSON.stringify(this.trackerData);
    this.trackerData = data;
    if (!same) this.layoutTracker();
  }

  private layoutTracker(): void {
    this.trackerC?.destroy();
    this.trackerC = undefined;
    const d = this.trackerData;
    if (!d || !d.entries.length) return;
    // 미니맵의 폭을 그대로 따라가던 구 구현은 맵을 키울 때 퀵 퀘스트도
    // 함께 비대해졌다. 추적기는 별도 컨테이너·별도 폭 단계로 관리한다.
    const W = QUEST_TRACKER_WIDTHS[this.trackerSizeIdx];
    this.trackerPosition ??= { right: GAME_WIDTH - 11, top: this.miniBottomY() };
    const x = this.trackerPosition.right - W, y = this.trackerPosition.top;
    const c = this.scene.add.container(x, y);
    const HDR = 18, PADX = 8;
    const parts: Phaser.GameObjects.GameObject[] = [];
    let cy = HDR + 6;
    const mk = (txt: string, size: number, color: string, bold = false, indent = 0): Phaser.GameObjects.Text => {
      const t = this.scene.add.text(PADX + indent, cy, txt, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal',
        wordWrap: { width: W - PADX * 2 - indent }, lineSpacing: 2,
      });
      cy += t.height + 4;
      parts.push(t);
      return t;
    };
    // 메인 → 서브 순으로 카테고리 바를 나눠 싣는다 (165차 사용자 지시)
    const ordered = [...d.entries].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'main' ? -1 : 1));
    ordered.forEach((e, i) => {
      if (i > 0) {
        const sep = this.scene.add.graphics();
        sep.lineStyle(1, 0x4d5667, 0.7).lineBetween(PADX, cy, W - PADX, cy);
        parts.push(sep);
        cy += 7;
      }
      // 188차 — 구 Ⓜ/Ⓢ 글리프(§8-8) 대신 **색 막대 칩**: 메인 = 금색, 서브 = 하늘색 (제목 색과 짝)
      const titleT = mk(`${e.title}${e.pinned ? ' · 고정' : ''}`, 12, cvCss(e.kind === 'main' ? '#ffe9a0' : '#c9e3f5'), true, 8);
      const chip = this.scene.add.graphics();
      chip.fillStyle(cv(e.kind === 'main' ? 0xffd257 : 0x7fc4ec), 1);
      chip.fillRoundedRect(PADX, titleT.y + 2, 4, Math.max(10, titleT.height - 4), 1);
      parts.push(chip);
      mk(e.objective, 11, '#F0ECE1', false, 4);
      if (e.howTo) mk(e.howTo, 10, '#B1B7C2', false, 4);
      if (e.distance) mk(e.distance, 10, '#7fe0b0', true, 4);
    });
    const H = Math.max(cy + 10, QUEST_TRACKER_HEIGHTS[this.trackerSizeIdx]);
    this.trackerHeight = H;
    const bg = this.scene.add.graphics();
    paintHudPanel(bg, 0, 0, W, H, { alpha: 0.92, headerH: HDR });
    const head = hudTitlePlate(this.scene, 12, hudHeaderMidY(0, HDR), '지금 할 일');
    const badge = this.scene.add.text(W - PADX - 48, 3, 'J 일지', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#868FA0',
    }).setOrigin(1, 0);
    c.add(bg);
    c.add(this.dragHeader('quest', 0, 0, W - 52, HDR));
    const mkBtn = (bx: number, glyph: string, onClick: () => void): void => {
      const top = 2;
      const g = this.scene.add.graphics();
      g.fillStyle(0x16181d, 0.92); g.fillRoundedRect(bx, top, 14, 14, 3);
      g.lineStyle(1, 0x4d5667, 1); g.strokeRoundedRect(bx, top, 14, 14, 3);
      const t = this.scene.add.text(bx + 7, top + 7, glyph, {
        fontFamily: 'sans-serif', fontSize: '11px', color: '#B1B7C2', fontStyle: 'bold',
      }).setOrigin(0.5);
      const hit = this.scene.add.rectangle(bx + 7, top + 7, 16, 16, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => t.setColor('#ffffff'));
      hit.on('pointerout', () => t.setColor('#B1B7C2'));
      // 입력 디스패치 중 현재 컨테이너를 파괴하지 않도록 다음 틱에서 재구성한다.
      hit.on('pointerdown', () => {
        this.scene.time.delayedCall(0, () => { onClick(); restoreHandCursor(this.scene); });
      });
      c.add([g, t, hit]);
    };
    mkBtn(W - PADX - 32, '−', () => this.stepQuestTrackerSize(-1));
    mkBtn(W - PADX - 16, '+', () => this.stepQuestTrackerSize(1));
    c.add([head, badge, ...parts]);
    this.add(c);
    this.trackerC = c;
    this.clampHud('quest');
    applyScreenFixed(this);
    // 178차 — 추적기 높이가 바뀌면 그 아래 알림 줄도 다시 내려 잡는다(겹침 방지)
    this.relayoutToasts();
  }

  /** 우상단을 고정하고 좌하단으로 3단계 확장한다. */
  private stepQuestTrackerSize(dir: 1 | -1): void {
    const next = Phaser.Math.Clamp(this.trackerSizeIdx + dir, 0, QUEST_TRACKER_WIDTHS.length - 1);
    if (next === this.trackerSizeIdx) return;
    this.trackerSizeIdx = next;
    this.layoutTracker();
  }

  // ═══════════════════════════════════════════════════
  // 155차 — 획득 토스트 (우측 · 아이콘 + 이름 × 수량 · 페이드 인/아웃)
  // ═══════════════════════════════════════════════════
  showItemToast(t: ItemToastData): void {
    const W = 250, H = 46;
    const c = this.scene.add.container(GAME_WIDTH - 16 - W + 30, 0);
    const bg = this.scene.add.graphics();
    const gold = t.kind === 'quest' || t.kind === 'profUp' || t.bound;
    paintHudPanel(bg, 0, 0, W, H, { alpha: 0.94 });
    if (gold) { bg.lineStyle(1.5, 0xffd257, 0.95); bg.strokeRect(0.5, 0.5, W - 1, H - 1); }
    c.add(bg);
    if (t.item) {
      const icon = createItemIcon(this.scene, 24, H / 2, t.item, 26);
      c.add(icon);
    } else if (t.iconTex && this.scene.textures.exists(t.iconTex)) {
      c.add(this.scene.add.image(24, H / 2, t.iconTex));
    } else if (t.iconKey) {
      const ic = addPixelIcon(this.scene, t.iconKey, 24, H / 2, 16);
      if (ic) c.add(ic);
    }
    const headKo = t.kind === 'quest' ? '할 일 보상' : t.kind === 'coin' ? '재화' : t.kind === 'profUp' ? '숙련 단계'
      : t.kind === 'prof' ? (t.banked ? '미리 익힌 몫' : '숙련') : t.bound ? '이야기가 준 물건' : '획득';
    const head = this.scene.add.text(46, 7, headKo, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: gold ? '#ffd257' : '#868FA0', fontStyle: 'bold',
    });
    // 284차 — 무게로 세는 물건(털어 낸 낱알 · 밭 부산물 · 깻묵)은 g으로(「×725」가 아니라 「725g」)
    const unitG = (t.item as { unitG?: number } | undefined)?.unitG;
    const qtyTxt = unitG ? gramsText(t.qty * unitG) : t.qty > 1 ? `×${t.qty}` : '';
    const name = this.scene.add.text(46, 21, qtyTxt ? `${t.name}  ${qtyTxt}` : t.name, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    });
    clampTextWidth(name, W - 46 - 24);   // ✕ 버튼 자리를 비워 둔다
    c.add([head, name]);
    // 178차 — 30초를 유지하므로 **유저가 직접 닫을 수 있어야** 한다.
    //  ✕ 버튼 + 본문 아무 곳이나 클릭 = 확인(닫기). 알림이 쌓여 있으면 아래에 [모두 닫기].
    const body = this.scene.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    body.on('pointerdown', () => this.dismissToast(c));
    const x = this.scene.add.text(W - 11, 10, '✕', {
      fontFamily: 'sans-serif', fontSize: '11px', color: '#868FA0', fontStyle: 'bold',
    }).setOrigin(0.5);
    const xHit = this.scene.add.rectangle(W - 11, 10, 18, 18, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    xHit.on('pointerover', () => x.setColor('#ffffff'));
    xHit.on('pointerout', () => x.setColor('#868FA0'));
    xHit.on('pointerdown', () => this.dismissToast(c));
    c.add([body, x, xHit]);
    c.setAlpha(0);
    this.add(c);
    applyScreenFixed(this);
    this.toasts.push({ c, h: H });
    if (this.toasts.length > TOAST_MAX) { const old = this.toasts.shift(); old?.c.destroy(); }
    this.relayoutToasts();
    this.scene.tweens.add({ targets: c, alpha: 1, x: GAME_WIDTH - 16 - W, duration: 220, ease: 'Sine.easeOut' });
    this.scene.time.delayedCall(TOAST_HOLD_MS, () => this.dismissToast(c));
  }

  /** 토스트 한 장 닫기 (자동 만료·✕·본문 클릭·[모두 닫기] 공용) */
  private dismissToast(c: Phaser.GameObjects.Container): void {
    if (!this.toasts.some((e) => e.c === c)) return;   // 이미 닫혔다
    this.toasts = this.toasts.filter((e) => e.c !== c);
    this.scene.tweens.add({
      targets: c, alpha: 0, x: c.x + 30, duration: 240, ease: 'Sine.easeIn',
      onComplete: () => { c.destroy(); restoreHandCursor(this.scene); },
    });
    this.relayoutToasts();
  }

  private relayoutToasts(): void {
    // 178차 — 「지금 할 일」 창이 **드래그로 옮겨지고 내용에 따라 높이가 변하므로**,
    //  미니맵 기준으로 계산하던 구 코드는 추적기와 겹쳤다. 추적기의 실제 위치·높이를 쓴다.
    const trackerBottom = this.trackerC ? this.trackerC.y + this.trackerHeight : this.miniBottomY();
    let y = Math.max(this.miniBottomY(), trackerBottom) + TOAST_GAP_FROM_TRACKER;
    for (const e of this.toasts) {
      this.scene.tweens.add({ targets: e.c, y, duration: 160, ease: 'Sine.easeOut' });
      y += e.h + 6;
      if (y > GAME_HEIGHT - 90) break;
    }
    this.layoutToastClearAll(y);
  }

  /** 알림이 2장 이상이면 스택 아래에 [모두 닫기] 한 줄 */
  private layoutToastClearAll(y: number): void {
    this.toastClearC?.destroy();
    this.toastClearC = undefined;
    if (this.toasts.length < 2 || y > GAME_HEIGHT - 104) return;
    const W = 250, H = 20;
    const c = this.scene.add.container(GAME_WIDTH - 16 - W, y);
    const bg = this.scene.add.graphics();
    paintHudPanel(bg, 0, 0, W, H, { alpha: 0.9 });
    const t = this.scene.add.text(W / 2, H / 2, `모두 닫기 (${this.toasts.length})`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#B1B7C2', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => t.setColor('#ffffff'));
    hit.on('pointerout', () => t.setColor('#B1B7C2'));
    hit.on('pointerdown', () => {
      // 입력 디스패치 중 자기 자신을 파괴하지 않도록 다음 틱에서 정리한다.
      this.scene.time.delayedCall(0, () => {
        for (const e of [...this.toasts]) this.dismissToast(e.c);
        restoreHandCursor(this.scene);
      });
    });
    c.add([bg, t, hit]);
    this.add(c);
    applyScreenFixed(this);
    this.toastClearC = c;
  }

  /**
   * 미니맵 마커 갱신 (136차) — 씬이 상점 POI·NPC 퀘스트 상태를 계산해 넘긴다.
   * 좌표는 **월드 픽셀**. 같은 셀에 여럿이면 우선순위가 높은 하나만 그린다(아이콘 더미 방지).
   */
  setMiniMarkers(list: MiniMarker[]): void {
    this.miniMarkers = list;
    this.drawMiniMarkers();
  }

  private drawMiniMarkers(): void {
    const c = this.miniMarkerC;
    if (!c) return;
    c.removeAll(true);
    if (this.miniDispW <= 0) return;
    // 표시 하한 (143차 — 바닥 이름표를 끈 대신 미니맵이 장소를 떠맡는다):
    //  150 = 의뢰 · 인물 / 250 = 물품 상점까지 / 350 = 음식점·카페와 그 밖의 장소까지.
    //  한 지역 상점이 200곳 가까이라, 작은 미니맵에 전부 찍으면 지형이 아이콘에 묻힌다.
    const size = MINI_SIZES[this.miniSizeIdx];
    const minPri = size < 250 ? 2 : size < 350 ? 1 : 0;
    const cell = size < 250 ? 16 : size < 350 ? 14 : 12;
    const taken = new Map<string, number>();
    const picked: { x: number; y: number; m: MiniMarker; key: string }[] = [];
    // 200차 — 셀마다 그 자리에 있는 마커 전부(우선순위순). 하나만 그려도 정보 카드는 전부 보여 준다.
    const cellAll = new Map<string, MiniMarker[]>();
    for (const m of [...this.miniMarkers].sort((a, b) => b.priority - a.priority)) {
      if (m.priority < minPri) continue;
      const x = (m.wx / this.cfg.worldW) * this.miniDispW;
      const y = (m.wy / this.cfg.worldH) * this.miniDispH;
      if (x < 0 || y < 0 || x > this.miniDispW || y > this.miniDispH) continue;
      const key = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
      if (m.label) { const arr = cellAll.get(key); if (arr) arr.push(m); else cellAll.set(key, [m]); }
      const best = taken.get(key) ?? -1;
      if (best >= m.priority) continue;
      taken.set(key, m.priority);
      picked.push({ x, y, m, key });
    }
    this.miniDrawn = picked.map((p) => ({ x: p.x, y: p.y, m: p.m, items: cellAll.get(p.key) ?? [] }));
    for (const { x, y, m } of picked) {
      if (m.shape === 'pin') {
        const g = this.scene.add.graphics();
        g.fillStyle(0x16181d, 0.9); g.fillTriangle(x - 5, y - 6, x + 5, y - 6, x, y + 2); g.fillCircle(x, y - 7, 5);
        g.fillStyle(0x5cd0ff, 1); g.fillTriangle(x - 3.5, y - 6, x + 3.5, y - 6, x, y); g.fillCircle(x, y - 7, 3.5);
        c.add(g);
        continue;
      }
      const img = addPixelIcon(this.scene, m.icon, x, y, 10);
      if (img) c.add(img);
    }
    // 마커가 바뀌어도(의뢰 상태·핀) 포인터가 그대로 있으면 카드를 다시 맞춘다
    if (this.miniHoverPtr) this.updateMiniTip();
  }

  /**
   * 200차 — 미니맵 마커 정보 카드. 포인터 가까이(8px) 그려진 마커가 있으면 그 셀의 마커 전부를 카드로 보인다.
   * 내용이 같으면(서명 비교) 다시 만들지 않는다 — 걸어가는 동안 거리 줄만 바뀌면 그때 다시 만든다.
   * 201차 — 포인터가 카드 위나 마커→카드 통로 안이면 지금 카드를 붙잡는다(지나가는 다른 마커로 바뀌지 않는다).
   */
  private updateMiniTip(): void {
    const ptr = this.miniHoverPtr;
    if (!ptr || !this.miniContainer.visible || !this.visible) { this.hideMiniTip(); return; }
    let hit: { x: number; y: number; items: MiniMarker[] } | null = null;
    if (this.miniTip && this.miniTipHit && this.miniTipRect) {
      const apex = { x: this.miniContainer.x + this.miniTipHit.x, y: this.miniContainer.y + this.miniTipHit.y };
      if (tipHolds(ptr.x, ptr.y, apex, this.miniTipRect)) {
        // 마커를 다시 그렸으면 같은 자리 항목을 새로 받는다(핀·의뢰 상태)
        const prev = this.miniTipHit;
        hit = this.miniDrawn.find((d) => Math.abs(d.x - prev.x) < 0.5 && Math.abs(d.y - prev.y) < 0.5) ?? prev;
      }
    }
    if (!hit) {
      const lx = ptr.x - this.miniContainer.x, ly = ptr.y - this.miniContainer.y;
      const onMap = lx >= 0 && ly >= 0 && lx <= this.miniDispW && ly <= this.miniDispH;
      let bestD = 8;
      for (const d of onMap ? this.miniDrawn : []) {
        if (d.items.length === 0) continue;
        const dd = Math.hypot(d.x - lx, d.y - ly);
        if (dd <= bestD) { bestD = dd; hit = d; }
      }
    }
    if (!hit || hit.items.length === 0) { this.hideMiniTip(); return; }
    const items = tipItems(hit.items);
    const from = this.miniPlayerWorld && this.cfg.metersPerPx
      ? { x: this.miniPlayerWorld.x, y: this.miniPlayerWorld.y, metersPerPx: this.cfg.metersPerPx } : null;
    const pin = MapPinStore.get(this.cfg.regionId);
    const sig = `${Math.round(hit.x)},${Math.round(hit.y)}|${tipSignature(items, from, pin)}`;
    this.miniTipHit = hit;
    if (sig === this.miniTipSig && this.miniTip) return;
    this.hideMiniTip();
    this.miniTipHit = hit;
    this.miniTipSig = sig;
    const { c, w, h } = buildMarkerTip(this.scene, items, from, { pinnedAt: pin, onPick: (m) => this.toggleMarkerPin(m) });
    // 카드는 미니맵 **바깥**(좌우 중 여유가 큰 쪽)에 둔다 — 지도를 덮으면 옆 아이콘을 못 본다. 높이는 마커에 맞춘다.
    //  어느 아이콘인지는 흰 링이 짚는다.
    const ay = this.miniContainer.y + hit.y;
    const frameL = this.miniContainer.x - 6, frameR = this.miniContainer.x + this.miniDispW + 6;
    placeTip(c, w, h, new Phaser.Geom.Rectangle(frameL, ay - 8, frameR - frameL, 16), new Phaser.Geom.Rectangle(4, 4, GAME_WIDTH - 8, GAME_HEIGHT - 8));
    this.add(c);
    this.bringToTop(c);
    const ring = this.scene.add.graphics();
    ring.lineStyle(2, 0xffffff, 0.95); ring.strokeCircle(hit.x, hit.y, 7);
    ring.lineStyle(1, 0x16181d, 0.9); ring.strokeCircle(hit.x, hit.y, 8.5);
    this.miniContainer.add(ring);
    this.miniTip = c;
    this.miniTipRing = ring;
    this.miniTipRect = new Phaser.Geom.Rectangle(c.x, c.y, w, h);
    applyScreenFixed(this);
    restoreHandCursor(this.scene);
  }

  /** 201차 — 카드를 누르면 그 자리에 핀(이미 꽂힌 자리면 뽑는다). 미니맵·필드 화살표는 `MapPinStore.onChange`가 갱신한다 */
  private toggleMarkerPin(m: MiniMarker): void {
    const region = this.cfg.regionId;
    if (isPinnedAt(m, MapPinStore.get(region))) MapPinStore.clear(region);
    else MapPinStore.set(region, m.wx, m.wy);
    this.updateMiniTip();
  }

  private readonly onMiniGameOut = (): void => { this.miniHoverPtr = null; this.hideMiniTip(); };

  /** 201차 — 지도 밖(카드 위·통로)에서의 포인터 이동도 본다. 카드가 떠 있을 때만 일한다 */
  private readonly onScenePointerMove = (p: Phaser.Input.Pointer): void => {
    if (!this.miniTip) return;
    this.miniHoverPtr = { x: p.x, y: p.y };
    this.updateMiniTip();
  };

  private hideMiniTip(): void {
    const had = !!this.miniTip;
    this.miniTip?.destroy();
    this.miniTip = undefined;
    this.miniTipRing?.destroy();
    this.miniTipRing = undefined;
    this.miniTipSig = '';
    this.miniTipHit = null;
    this.miniTipRect = null;
    if (had) restoreHandCursor(this.scene);
  }

  toggleMiniMapSize(): void {
    this.resizeMiniMap((this.miniSizeIdx + 1) % MINI_SIZES.length);
  }

  updatePlayerMarker(worldX: number, worldY: number): void {
    this.miniPlayerWorld = { x: worldX, y: worldY };
    // 카드가 떠 있으면 거리·방향 줄을 따라 갱신(서명이 같으면 아무것도 하지 않는다)
    if (this.miniTip) this.updateMiniTip();
    if (!this.miniMarker) return;
    const mx = Phaser.Math.Clamp((worldX / this.cfg.worldW) * this.miniDispW, 3, this.miniDispW - 3);
    const my = Phaser.Math.Clamp((worldY / this.cfg.worldH) * this.miniDispH, 3, this.miniDispH - 3);
    this.miniMarker.setPosition(mx, my);
  }

  // ═══════════════════════════════════════════════════
  // 중앙 하단 퀵슬롯 8칸
  // ═══════════════════════════════════════════════════
  private createQuickslots(): void {
    const slotW = 46, slotH = 46, gap = 8;
    const totalW = 8 * slotW + 7 * gap;
    const startX = (GAME_WIDTH - totalW) / 2;
    const slotY = GAME_HEIGHT - slotH - 20;

    const barBg = this.scene.add.graphics();
    paintHudPanel(barBg, startX - 10, slotY - 8, totalW + 20, slotH + 16, { alpha: 0.8 });
    this.quickBarRect = { x: startX - 10, y: slotY - 8, w: totalW + 20, h: slotH + 16 };
    this.add(barBg);

    for (let i = 0; i < 8; i++) {
      const sx = startX + i * (slotW + gap) + slotW / 2;
      const sc = this.scene.add.container(sx, slotY + slotH / 2);

      const box = this.scene.add.graphics();
      box.name = 'box';
      sc.add(box);

      const keyLabel = this.scene.add.text(-slotW / 2 + 4, -slotH / 2 + 3, String(i + 1), {
        fontFamily: 'monospace', fontSize: '9px', color: '#9CA3B2',
      });
      sc.add(keyLabel);

      const nameTxt = this.scene.add.text(0, slotH / 2 - 1, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${SLOT_LABEL_PX}px`, color: '#ffffffaa',
      }).setOrigin(0.5, 1);
      nameTxt.name = 'name';
      sc.add(nameTxt);

      const hit = this.scene.add.rectangle(0, 0, slotW, slotH, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        GameState.updatePlayer({ activeQuickslotIndex: i });
        this.refreshQuickslots();
        this.scene.events.emit('quickslot-changed', i);
      });
      sc.add(hit);

      this.slotContainers.push(sc);
      this.add(sc);
    }
    this.refreshQuickslots();
  }

  refreshQuickslots(): void {
    const activeIdx = GameState.player.activeQuickslotIndex;
    const slotW = 46, slotH = 46;

    this.slotContainers.forEach((sc, i) => {
      const box = sc.getByName('box') as Phaser.GameObjects.Graphics;
      const nameTxt = sc.getByName('name') as Phaser.GameObjects.Text;

      const itemId = InventoryStore.quickslots[i];
      const item = itemId ? InventoryStore.find(itemId) : undefined;

      // 아이콘 재생성 (이미지/이모지 혼용 지원)
      this.slotIcons[i]?.destroy();
      this.slotIcons[i] = null;
      if (item) {
        const icon = createItemIcon(this.scene, 0, -4, item, 26);
        icon.setScrollFactor(0);
        sc.add(icon);
        this.slotIcons[i] = icon;
      }
      // **번역 후** 줄인다 — 원문을 먼저 자르면 조각('용상')이 사전에 없어 영어에서 한글이 남는다 (119차 6).
      // 188차 — 첫 단어 자르기 대신 슬롯 이름표 축약(SlotLabel — 번역 뒤 축약)
      if (item) setSlotLabel(nameTxt, item.name, slotW - 4);
      else nameTxt.setText('');

      box.clear();
      paintHudSlot(box, 0, 0, slotW, slotH, i === activeIdx);
    });
  }

  // ═══════════════════════════════════════════════════
  // 좌하단 이벤트 로그 + 커뮤니티 채팅 (목업)
  // ═══════════════════════════════════════════════════
  /** 지역 채널 구성 오브젝트·마스크·씬 입력 핸들러를 전부 걷어낸다 (크기 단계 재생성 전 필수 — 안 걷으면 뒤에 겹쳐 남는다) */
  private destroyLogPanel(): void {
    if (this.logWheelHandler) { this.scene.input.off('wheel', this.logWheelHandler); this.logWheelHandler = undefined; }
    if (this.logMoveHandler) { this.scene.input.off('pointermove', this.logMoveHandler); this.logMoveHandler = undefined; }
    if (this.logUpHandler) { this.scene.input.off('pointerup', this.logUpHandler); this.logUpHandler = undefined; }
    this.logParts.forEach((o) => o.destroy());
    this.logParts = [];
    this.logMaskShape?.destroy();
    this.logMaskShape = undefined;
    this.logBarG = undefined;
    this.logDragging = false;
  }

  private createLogPanel(): void {
    this.destroyLogPanel();
    // 크기 단계 k — 좌하단 모서리(16, GAME_HEIGHT−20)를 고정한 채 실치수·폰트를 함께 줄인다
    //   (래퍼 컨테이너 scale 방식은 마스크+인터랙티브 자식과 함께 렌더러 크래시 — 재생성이 정답)
    const k = HUD_SCALES[this.chatSize];
    const fs = (base: number): string => `${Math.max(7, Math.round(base * k))}px`;
    // 고정 3영역 — [타이틀바][로그 뷰포트(마스크/스크롤)][입력란(하단 고정)]. 로그는 뷰포트
    // 밖(입력란 아래/창 밖)으로 절대 못 나간다 (지오메트리 마스크로 강제).
    // 타이틀바는 축소 단계에서도 조절 버튼(16px)이 들어갈 최소 높이를 지킨다 (119차 ① 규칙).
    const headerH = Math.max(HUD_HEADER_H + 4, Math.round(24 * k)), inputH = Math.round(30 * k);
    const w = Math.round(300 * k);
    // 타이틀바 최소 높이 때문에 로그 뷰포트가 사라지지 않도록 패널 높이에 하한을 둔다
    const h = Math.max(headerH + inputH + 36, Math.round(148 * k));
    const px = this.chatPosition?.x ?? 16, py = this.chatPosition?.y ?? GAME_HEIGHT - h - 20;
    this.logRect = { x: px + 10, y: py + headerH, w: w - 20, h: h - headerH - inputH };
    this.logAreaRect = { x: px, y: py, w, h };

    const bg = this.scene.add.graphics();
    paintHudPanel(bg, px, py, w, h, { headerH: Math.max(HUD_HEADER_H, Math.round(21 * k)) });
    this.addLogPart(bg);

    this.addLogPart(hudTitlePlate(this.scene, px + 12, hudHeaderMidY(py, Math.max(HUD_HEADER_H, Math.round(21 * k))), '지역 채널'));
    this.addLogPart(this.dragHeader('chat', px, py, w - 40, HUD_HEADER_H));

    // ── 로그 텍스트 — 마스크된 컨테이너 안에서 y = −scrollY로 이동 (워드랩 = 가로 삐짐 방지) ──
    const logContainer = this.scene.add.container(this.logRect.x, this.logRect.y);
    this.addLogPart(logContainer);
    this.logText = this.scene.add.text(0, 0, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: fs(9), color: '#F0ECE1', lineSpacing: Math.round(4 * k),
      wordWrap: { width: this.logRect.w - 12 },   // 우측 스크롤바 폭 제외
    });
    logContainer.add(this.logText);
    // 뷰포트 마스크 — HUD는 화면 고정(scrollFactor 0)인데 마스크가 기본값(1)이면
    // 카메라 스크롤 씬에서 클립 영역이 어긋난다 (33차 교훈) — 마스크도 화면 고정.
    const maskG = this.scene.make.graphics({}, false).setScrollFactor(0);
    maskG.fillStyle(0xffffff, 1);
    maskG.fillRect(this.logRect.x, this.logRect.y, this.logRect.w, this.logRect.h);
    logContainer.setMask(maskG.createGeometryMask());
    this.logMaskShape = maskG;

    // ── 스크롤바 (넘칠 때만 표시) + 썸 드래그/트랙 점프 ──
    this.logBarG = this.scene.add.graphics();
    this.addLogPart(this.logBarG);
    const trackX = this.logRect.x + this.logRect.w - 5;
    const barHit = this.scene.add.rectangle(
      trackX + 2.5, this.logRect.y + this.logRect.h / 2, 14, this.logRect.h, 0xffffff, 0.001,
    ).setInteractive({ useHandCursor: true });
    this.addLogPart(barHit);
    barHit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.logMaxScroll() <= 0) return;
      this.logDragging = true;
      this.logScrollFromPointer(p.y);
    });
    this.logMoveHandler = (p) => { if (this.logDragging) this.logScrollFromPointer(p.y); };
    this.logUpHandler = () => { this.logDragging = false; };
    this.scene.input.on('pointermove', this.logMoveHandler);
    this.scene.input.on('pointerup', this.logUpHandler);
    // 휠 스크롤 — 패널 호버 중에만 (다른 UI 휠과 충돌 방지)
    this.logWheelHandler = (p, _go, _dx, dy) => {
      const r = this.logScreenArea();
      if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return;
      this.setLogScroll(this.logScrollY + Math.sign(dy) * 22);
    };
    this.scene.input.on('wheel', this.logWheelHandler);

    // ── 채팅 입력 (145차 — 목업에서 실채팅으로) ──
    const inputBg = this.scene.add.rectangle(px + 10, py + h - Math.round(24 * k), w - 20, Math.round(17 * k), 0x0f1114)
      .setOrigin(0, 0).setStrokeStyle(1, 0x343a45);
    const inputText = this.scene.add.text(px + 14, py + h - Math.round(21 * k), '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: fs(8), color: '#697285',
    });
    this.chatInputBg = inputBg;
    this.chatInputText = inputText;
    this.refreshChatInput();
    this.addLogPart([inputBg, inputText]);

    // 초기 안내 (최초 1회) — 재생성 시엔 보존된 로그를 다시 채운다
    if (this.logLines.length === 0) {
      this.pushLog('[시스템] 지역 채널에 접속했습니다.');
    } else {
      this.renderLogText();
      this.setLogScroll(Number.MAX_SAFE_INTEGER);
    }
    this.logParts.forEach((o) => (o as unknown as { setAlpha?: (a: number) => void }).setAlpha?.(HUD_ALPHAS[this.chatAlpha]));
    applyScreenFixed(this);
  }

  // ═══════════════════════════════════════════════════
  // HUD 크기/투명도 (116차 — 상태 패널·지역 채널: 3단계 축소 + 4단계 투명. 설정에 영속)
  // ═══════════════════════════════════════════════════
  private persistHud(): void {
    saveSettings({
      ...loadSettings(),
      hudStatusSize: this.statusSize, hudStatusAlpha: this.statusAlpha,
      hudChatSize: this.chatSize, hudChatAlpha: this.chatAlpha,
    });
  }

  /**
   * 상태 패널 — **좌상단 모서리 고정**. 단계는 scale이 아니라 레이아웃 재생성으로 바꾼다
   * (118차: scale로 줄이면 글씨까지 작아져 읽을 수 없었다).
   */
  private applyStatusView(): void {
    this.createStatusPanel();
    this.statusC.setAlpha(HUD_ALPHAS[this.statusAlpha]);
    this.statusC.setPosition(this.statusOffset.x, this.statusOffset.y);
    this.statusC.add(this.dragHeader('status', SP.x, SP.y, this.statusLayout.w - 40, HUD_HEADER_H));
    this.updateStatus();
    const right = SP.x + this.statusLayout.w + this.statusOffset.x;
    this.rebuildCtrl(this.statusCtrl, right, SP.y + HUD_CTRL_INSET + this.statusOffset.y, () => {
      this.statusSize = (this.statusSize + 1) % SP_LAYOUTS.length; this.applyStatusView(); this.persistHud();
    }, () => {
      this.statusAlpha = (this.statusAlpha + 1) % HUD_ALPHAS.length; this.applyStatusView(); this.persistHud();
    }, this.statusAlpha === HUD_ALPHAS.length - 1);
    this.clampHud('status');
  }

  /** 지역 채널 — 크기 단계에 맞춰 패널을 재생성(좌하단 고정) + 투명도 */
  private applyChatView(): void {
    this.createLogPanel();
    const area = this.logScreenArea();
    this.rebuildCtrl(this.chatCtrl, area.x + area.w, area.y + HUD_CTRL_INSET, () => {
      this.chatSize = (this.chatSize + 1) % HUD_SCALES.length; this.applyChatView(); this.persistHud();
    }, () => {
      this.chatAlpha = (this.chatAlpha + 1) % HUD_ALPHAS.length; this.applyChatView(); this.persistHud();
    }, this.chatAlpha === HUD_ALPHAS.length - 1);
    this.clampHud('chat');
  }

  /** 제목 밴드만 드래그한다. 마스크를 중첩시키지 않고 기존 표시 객체를 함께 옮긴다. */
  private dragHeader(key: HudWindow, x: number, y: number, w: number, h: number): Phaser.GameObjects.Rectangle {
    const hit = this.scene.add.rectangle(x, y, w, h, 0xffffff, 0.001).setOrigin(0).setInteractive({ cursor: 'move' });
    hit.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      if (!p.leftButtonDown()) return;
      event.stopPropagation();
      this.hideValueTip(); this.hideWeatherTip();
      this.hudDrag = { key, sx: p.x, sy: p.y, rect: this.hudRect(key) };
    });
    return hit;
  }

  /**
   * 198차 — 지금 HUD가 차지한 화면 사각형(`ui/ScreenReserve`). 창을 끌어 옮기거나 크기를 바꿔도 실제 위치를 돌려준다.
   * 상태 이상 띠·알림(잠깐 뜨는 것)은 넣지 않는다.
   */
  occupiedRects(): { name: string; rect: Phaser.Geom.Rectangle }[] {
    const R = (r: HudRect): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(r.x, r.y, r.w, r.h);
    const out = [
      { name: 'hud.status', rect: R(this.hudRect('status')) },
      { name: 'hud.chat', rect: R(this.hudRect('chat')) },
      { name: 'hud.map', rect: R(this.hudRect('map')) },
      { name: 'hud.quickslot', rect: R(this.quickBarRect) },
    ];
    if (this.trackerC?.visible) out.push({ name: 'hud.quest', rect: R(this.hudRect('quest')) });
    // 206차 물때 칩 — 상시 요소(상태이상 띠와 달리 늘 떠 있다)
    if (this.tideBox) {
      const b = this.tideBox;
      out.push({ name: 'hud.tide', rect: new Phaser.Geom.Rectangle(b.x + this.statusOffset.x, b.y + this.statusOffset.y, b.w, b.h) });
    }
    if (this.craftBox) {
      const b = this.craftBox;
      out.push({ name: 'hud.craft', rect: new Phaser.Geom.Rectangle(b.x + this.statusOffset.x, b.y + this.statusOffset.y, b.w, b.h) });
    }
    return out;
  }

  /**
   * 274차 — 상태 창 기둥(상태 창 · 물때 칩 · 제작 칩 · 상태이상 띠)의 화면 사각형.
   * 프롤로그 안내 말풍선이 이 기둥 바로 아래에 선다(사용자 「안내 가이드 메시지 창이 위의 '만조' 알림 표시와 겹치고 있어」).
   * 상태이상 띠는 늘 떠 있지 않아 `occupiedRects`에는 넣지 않았다 — 여기서만 함께 센다.
   */
  statusColumnRects(): Phaser.Geom.Rectangle[] {
    const out = this.occupiedRects()
      .filter((o) => o.name === 'hud.status' || o.name === 'hud.tide' || o.name === 'hud.craft')
      .map((o) => o.rect);
    if (this.stripC?.visible) out.push(this.stripC.getBounds());
    return out;
  }

  /** 274차 — 지역 채널 사각형(화면 좌표) — 안내 말풍선이 그 위에서 멈춘다 */
  chatRect(): Phaser.Geom.Rectangle {
    const r = this.hudRect('chat');
    return new Phaser.Geom.Rectangle(r.x, r.y, r.w, r.h);
  }

  private hudRect(key: HudWindow): HudRect {
    if (key === 'status') return { x: SP.x + this.statusOffset.x, y: SP.y + this.statusOffset.y, w: this.statusLayout.w, h: this.statusLayout.h };
    if (key === 'chat') return { ...this.logAreaRect };
    if (key === 'map') return { x: this.miniContainer.x - 5, y: this.miniContainer.y - 5 - RegionHud.MINI_HDR, w: this.miniDispW + 10, h: this.miniDispH + RegionHud.MINI_HDR + 26 };
    return { x: this.trackerC?.x ?? 0, y: this.trackerC?.y ?? 0, w: QUEST_TRACKER_WIDTHS[this.trackerSizeIdx], h: this.trackerHeight };
  }

  private clampHud(key: HudWindow): void {
    const r = this.hudRect(key);
    this.moveHud(key, Phaser.Math.Clamp(r.x, 6, Math.max(6, GAME_WIDTH - r.w - 6)), Phaser.Math.Clamp(r.y, 6, Math.max(6, GAME_HEIGHT - r.h - 6)));
  }

  private moveHud(key: HudWindow, x: number, y: number): void {
    const r = this.hudRect(key), dx = x - r.x, dy = y - r.y;
    const shift = (objects: Phaser.GameObjects.GameObject[]): void => {
      for (const object of objects) {
        const o = object as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;
        o.setPosition(o.x + dx, o.y + dy);
      }
    };
    if (key === 'status') {
      this.statusOffset = { x: x - SP.x, y: y - SP.y };
      this.statusC.setPosition(this.statusOffset.x, this.statusOffset.y);
      this.stripC?.setPosition(this.statusOffset.x, this.statusOffset.y);
      this.tideC?.setPosition(this.statusOffset.x, this.statusOffset.y);
      this.craftC?.setPosition(this.statusOffset.x, this.statusOffset.y);
      shift(this.statusCtrl);
    } else if (key === 'chat') {
      shift([...this.logParts.filter((o) => o !== this.logBarG), ...this.chatCtrl]);
      this.chatPosition = { x, y };
      this.logAreaRect.x = x; this.logAreaRect.y = y;
      this.logRect.x += dx; this.logRect.y += dy;
      this.logMaskShape?.clear().fillStyle(0xffffff).fillRect(this.logRect.x, this.logRect.y, this.logRect.w, this.logRect.h);
      this.drawLogBar();
    } else if (key === 'map') {
      this.miniContainer.setPosition(x + 5, y + 5 + RegionHud.MINI_HDR);
      this.mapPosition = { right: x + r.w, top: y };
    } else {
      this.trackerC?.setPosition(x, y);
      this.trackerPosition = { right: x + r.w, top: y };
      this.relayoutToasts();   // 178차 — 추적기를 옮기면 알림 줄도 따라 내려간다
    }
  }

  /**
   * 패널 우상단 모서리의 조절 버튼 2개 — [◱ 크기] [◐ 투명]. 래퍼 밖(항상 불투명)이라 투명도를
   * 최저로 내려도 이 버튼으로 되돌린다. 최저 단계에서는 버튼을 강조색으로.
   */
  private rebuildCtrl(
    store: Phaser.GameObjects.GameObject[], right: number, top: number,
    onSize: () => void, onAlpha: () => void, atMinAlpha: boolean,
  ): void {
    store.forEach((o) => o.destroy());
    store.length = 0;
    const mk = (x: number, glyph: string, onClick: () => void, hot: boolean): void => {
      const g = this.scene.add.graphics();
      g.fillStyle(hot ? 0x3a2a08 : 0x16181d, 0.92); g.fillRoundedRect(x, top, 16, 16, 4);
      g.lineStyle(1, hot ? 0xffce54 : 0x4d5667, 1); g.strokeRoundedRect(x, top, 16, 16, 4);
      const t = this.scene.add.text(x + 8, top + 8, glyph, {
        fontFamily: 'sans-serif', fontSize: '10px', color: hot ? '#ffce54' : '#B1B7C2',
      }).setOrigin(0.5);
      const hit = this.scene.add.rectangle(x + 8, top + 8, 18, 18, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => t.setColor('#ffffff'));
      hit.on('pointerout', () => t.setColor(hot ? '#ffce54' : '#B1B7C2'));
      // 클릭 핸들러 안에서 버튼 자신을 destroy/재생성하면 입력 디스패치 도중 오브젝트가 사라진다 —
      //   다음 틱으로 미룬다(실측: 즉시 재생성 시 렌더러 탭 크래시)
      hit.on('pointerdown', () => {
        this.scene.time.delayedCall(0, () => {
          onClick();
          // 버튼 자신이 재생성되며 커서가 풀린다 — 포인터는 아직 버튼 위이므로 다시 세운다
          restoreHandCursor(this.scene);
        });
      });
      this.add([g, t, hit]);
      store.push(g, t, hit);
    };
    mk(right - 36, '◱', onSize, false);
    mk(right - 18, '◐', onAlpha, atMinAlpha);
    applyScreenFixed(this);
  }

  /** 로그 최대 스크롤 (0 = 넘치지 않음) */
  private logMaxScroll(): number {
    return Math.max(0, (this.logText?.height ?? 0) - this.logRect.h);
  }

  /** 스크롤 적용 — 텍스트 이동 + 스크롤바 갱신 */
  private setLogScroll(v: number): void {
    this.logScrollY = Phaser.Math.Clamp(v, 0, this.logMaxScroll());
    this.logText?.setY(-this.logScrollY);
    this.drawLogBar();
  }

  /** 썸 드래그/트랙 클릭 → scrollY 매핑 */
  private logScrollFromPointer(pointerY: number): void {
    const max = this.logMaxScroll();
    if (max <= 0) return;
    const r = this.logScreenRect();
    const thumbH = this.logThumbH();
    const ratio = Phaser.Math.Clamp((pointerY - r.y - thumbH / 2) / Math.max(1, r.h - thumbH), 0, 1);
    this.setLogScroll(ratio * max);
  }

  /** 로그 뷰포트의 화면 좌표 (패널이 실치수로 재생성되므로 그대로) */
  private logScreenRect(): { x: number; y: number; w: number; h: number } {
    return { ...this.logRect };
  }

  /** 지역 채널 패널 전체의 화면 좌표 */
  private logScreenArea(): { x: number; y: number; w: number; h: number } {
    return { ...this.logAreaRect };
  }

  private addLogPart(objs: Phaser.GameObjects.GameObject | Phaser.GameObjects.GameObject[]): void {
    const arr = Array.isArray(objs) ? objs : [objs];
    this.add(arr);
    this.logParts.push(...arr);
  }

  private logThumbH(): number {
    const contentH = Math.max(1, this.logText?.height ?? 1);
    return Math.max(22, this.logRect.h * Math.min(1, this.logRect.h / contentH));
  }

  /** 스크롤바 렌더 — 콘텐츠 대비 비율 썸, 넘치지 않으면 숨김 */
  private drawLogBar(): void {
    const g = this.logBarG;
    if (!g) return;
    g.clear();
    const max = this.logMaxScroll();
    if (max <= 0) return;
    const trackX = this.logRect.x + this.logRect.w - 5;
    g.fillStyle(0x000000, 0.28);
    g.fillRoundedRect(trackX, this.logRect.y, 5, this.logRect.h, 2);
    const thumbH = this.logThumbH();
    const thumbY = this.logRect.y + (this.logRect.h - thumbH) * (this.logScrollY / max);
    g.fillStyle(0x8a93a3, 0.6);
    g.fillRoundedRect(trackX, thumbY, 5, thumbH, 2);
  }

  // ═══════════════════════════════════════════════════
  // 지역 채널 채팅 (145차)
  // ═══════════════════════════════════════════════════

  private chatInputBg?: Phaser.GameObjects.Rectangle;
  private chatInputText?: Phaser.GameObjects.Text;
  /** 입력 중인가 — 씬은 이 동안 이동·단축키를 막는다 */
  private composing = false;
  private draft = '';

  get isComposing(): boolean { return this.composing; }
  get chatDraft(): string { return this.draft; }

  /** 입력 시작 */
  beginCompose(): void {
    this.composing = true;
    this.draft = '';
    this.refreshChatInput();
  }

  /** 입력 중이면 취소하고 true */
  cancelCompose(): boolean {
    if (!this.composing) return false;
    this.composing = false;
    this.draft = '';
    this.refreshChatInput();
    return true;
  }

  /** 입력을 끝내고 친 글을 돌려준다 (빈 문자열이면 보내지 않는다) */
  commitCompose(): string {
    const text = this.draft.trim();
    this.composing = false;
    this.draft = '';
    this.refreshChatInput();
    return text;
  }

  /**
   * 입력 중인 글을 통째로 교체 (150차) — 한글 IME는 글자 단위로 오지 않는다.
   * 씬의 `TextInput`(숨김 DOM 입력)이 조합이 끝날 때마다 현재 값을 통째로 넘긴다.
   */
  setCompose(text: string): void {
    if (!this.composing) return;
    this.draft = [...text].slice(0, MP_CHAT_MAX_LEN).join('');
    this.refreshChatInput();
  }

  private refreshChatInput(): void {
    if (!this.chatInputText) return;
    if (this.composing) {
      this.chatInputText.setText(`> ${this.draft}_`).setColor('#F0ECE1');
      this.chatInputBg?.setStrokeStyle(1, 0x4a9fd8);
    } else {
      const ready = MultiplayerClient.isConnected;
      this.chatInputText
        .setText(ready ? '[ENTER] 대화 입력' : '[ENTER] 대화 입력 (혼자 하는 중)')
        .setColor(ready ? '#9BA2B1' : '#697285');
      this.chatInputBg?.setStrokeStyle(1, 0x343a45);
    }
  }

  /** 이벤트/채팅 메시지 추가 (최근 200줄 보존 — 과거는 스크롤백으로 열람) */
  pushLog(message: string): void {
    // 252차 — 경고 · 안전 · 주의 · 치명 줄은 낮은 알림음(로그를 안 보고 있어도 알아챈다)
    if (/^\[(경고|안전|주의|치명)\]/.test(message)) playSfx('notice', { pitch: 0.75 });
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const { head, body } = splitLogMessage(message);
    this.logLines.push({ time: `${hh}:${mm}`, head, body });
    if (this.logLines.length > 200) this.logLines.shift();
    if (!this.logText) return;
    // auto-stick: 하단(최신)에 있었으면 새 메시지로 자동 스크롤, 과거 열람 중이면 위치 유지
    const atBottom = this.logScrollY >= this.logMaxScroll() - 2;
    this.renderLogText();
    if (atBottom) this.setLogScroll(Number.MAX_SAFE_INTEGER);
    else this.drawLogBar();
  }

  /** 크기 단계별 로그 1줄 포맷 (119차 ② — 큰=시각 포함 / 중간=시각 제거 / 최소=본문 말줄임) */
  private formatLogLine(e: LogEntry): string {
    const head = e.head ? `${e.head} ` : '';
    if (this.chatSize >= 2) {
      return `${head}${e.body.length > LOG_MIN_BODY_CHARS ? '...' : e.body}`;
    }
    if (this.chatSize === 1) return `${head}${e.body}`;
    return `[${e.time}] ${head}${e.body}`;
  }

  /** 보존된 로그를 현재 크기 단계 형식으로 다시 그린다 */
  private renderLogText(): void {
    this.logText?.setText(this.logLines.map((e) => this.formatLogLine(e)).join('\n'));
  }

  override destroy(fromScene?: boolean): void {
    this.scene?.game?.events.off('a11y-changed', this.onA11yChanged);
    this.scene?.input?.off('pointermove', this.hudMove);
    this.scene?.input?.off('pointerup', this.hudUp);
    this.scene?.input?.off('gameout', this.hudUp);
    this.scene?.input?.off('pointermove', this.onScenePointerMove);
    this.scene?.input?.off('gameout', this.onMiniGameOut);
    this.hideWeatherTip();
    if (this.scene?.input) this.destroyLogPanel();
    super.destroy(fromScene);
  }
}
