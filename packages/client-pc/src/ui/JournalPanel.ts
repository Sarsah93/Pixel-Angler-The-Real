/**
 * @file JournalPanel.ts
 * @description 일지 패널 (J) — **150차 전면 재작성**. 좌 임무 목록(표) / 우 임무 상세.
 *
 * 136차 구조(레일 + 2트랙)는 폐기했다. 실검증에서 두 가지가 드러났다 —
 *  ① **아직 만나지도 않은 퀘스트의 제목·목표·레벨이 전부 열려 있었다.** 조행록 17장의 지표 어종·
 *     계절·크기 조건, 인물 23명의 이야기까지. "유저가 미리 전체 퀘스트를 보게 되는 매우 안 좋은
 *     효과"(사용자). 재미를 먼저 깨는 구현이었다.
 *  ② 표현형이 텍스트 나열이었다 — 무엇이 얼마나 진행됐는지 한눈에 안 들어왔다.
 *
 * 그래서 AGENTS §4 R2(스포일러 금지)·R4(나레이션) 아래 다시 만든다:
 *  - **목록 = 표**: 의뢰인 초상 · 임무 · 지역 · 상태 · **진행률 N% + 진행 바**.
 *  - **기본은 진행 중·받을 수 있는 것만.** `완료한 임무 표시` / `잠긴 임무 표시` 토글로 넓힌다
 *    (둘 다 기본 꺼짐). 잠긴 임무는 이름만 — 목표·보상은 열지 않는다.
 *  - **상세 = 초상 + 나레이션(그 박스만 스크롤) + 목표 바 + 보상 카드.**
 *    나레이션은 `descKo`(설계 요약)가 아니라 `StoryNarrative`(NPC의 말 + 내 생각)를 쓴다.
 *
 * 정의는 core `STORY_QUESTS`, 상태는 `StoryStore`.
 *
 * 188차 — 처음 열 때 체험 가이드(`GuideTour` — 'journal'): 할 일 고르기 → 고정 체크(필드 화살표) →
 *   「완료한 할 일 표시」 → 「이야기」 탭을 **직접 눌러 보게** 한다. 고정 칩의 설명 꼬리
 *   (「— 「지금 할 일」에 표시」)는 지웠다 — 기능은 글이 아니라 가이드가 가르친다.
 */

import Phaser from 'phaser';
import {
  STORY_CHAPTERS, STORY_QUESTS, getStoryNpc, getLicenseByType, narrativeOf, getSkillById,
  characterOf, questDifficulty, objectiveHowToKo, type StoryQuestDef, type QuestDifficultyTier,
  JOURNAL_PAGES, FATHER_LAST_PAGE, ORACLE_FISH_DB, FISH_DATABASE, INQUIRY_NODES, INQUIRY_KIND_LABEL, endingArcOfQuest,
} from '@tra/core';
import { GUIDE_NAMES as JOURNAL_GUIDE_NAMES } from '../data/QuestGuideNames.js';
import { actionStepGuide } from '../data/ActionGuide.js';
import { DraggablePanel, applyScreenFixed, restoreHandCursor } from './DraggablePanel.js';
import { StoryStore } from '../store/StoryStore.js';
import { TownNewsStore } from '../store/TownNewsStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { clampTextWidth, enforceTextBounds } from './TextFit.js';
import { ensureFacePortrait } from './CharacterSprite.js';
import { characterLook } from '../data/EquipOutfit.js';
import { GameState } from '../store/GameState.js';
import { addPixelIcon } from './PixelIcon.js';
import { createItemIcon } from './ItemIcon.js';
import { buildItemWikiCatalog } from '../data/WikiCatalog.js';
import { questRewardItemName } from '../data/QuestRewardItems.js';
import { getLocale, t } from '../i18n/I18n.js';
import { maybeStartTour, type TourOptions } from './GuideTour.js';
import { LedgerStore } from '../store/LedgerStore.js';
import { ConsignQueue } from '../store/ConsignQueue.js';
import { getRegionById, spokenFish, kstYmd, fillPlayerName, particle, GIFT_REACTION_LABEL, upcomingFestivals, festivalPeriodLabel, isRegionOpenAtChapter, regionalPlotOffer, plotRentStage, plotRentDryAtMs, plotRentSeizeAtMs, type DayLedgerPage, type InquiryTopicDef } from '@tra/core';
import { RegionalPlotStore } from '../store/RegionalPlotStore.js';   // 403차 — 빌린 밭 사용료
import { festivalNow } from '../data/FestivalClock.js';   // 298차 — 축제
import { isAllRegionsOpen } from '../dev/DevMode.js';

const PANEL_W = 1080;
const PANEL_H = 656;
const FONT = '"Noto Sans KR", sans-serif';

const LIST_X = 12;
const LIST_W = 486;
const DET_X = LIST_X + LIST_W + 14;
const DET_W = PANEL_W - DET_X - 14;

/** 표 컬럼 — 고정 / 초상 / 임무 / 지역 / 상태 / 진행률 */
const C_FACE = 34;
const C_TRACK = 34;
const C_REGION = 74;
const C_STATE = 66;
const C_PROG = 72;
/**
 * 177차 — 열 합이 **행 배경 폭**(LIST_W - 8)에 맞아야 한다.
 * 구 식(-34)은 합이 500으로 행 배경(478)을 22px 넘어, 마지막 진행률 바가 창 밖으로 삐져나왔다.
 * 좌우 안여백 6+6 · 열 사이 간격 4+8+6+6+6 = 30 을 빼고 남은 폭이 할 일 이름 칸이다.
 */
const C_NAME = (LIST_W - 8) - 12 - 30 - C_TRACK - C_FACE - C_REGION - C_STATE - C_PROG;

const ROW_H = 40;

const C_TEXT = '#F0ECE1';
const C_DIM = '#9BA2B0';

/** 152차 — 난이도 색. 대화는 조용한 회색, 손이 많이 갈수록 주황으로 간다. */
const DIFF_COLOR: Record<QuestDifficultyTier, string> = {
  talk: '#7A8396', light: '#7fb27f', normal: '#cbb26a', hard: '#e0913f', severe: '#df6a4a',
};
const C_GOLD = '#ffd98a';
const C_OK = '#7fe0b0';
const C_ACT = '#ffb26b';
const C_LOCK = '#636C7F';

const REGION_LABEL: Record<string, string> = {
  gangwon_sokcho: '속초', busan: '부산', ulsan: '울산', gyeongbuk_pohang: '포항',
  gyeongnam_geoje: '거제', jeonnam_yeosu: '여수', chungnam_taean: '태안',
  jeju: '제주', ulleungdo: '울릉도', dokdo: '독도', incheon: '인천', hometown: '집',
};

type Row = { q: StoryQuestDef; st: ReturnType<typeof StoryStore.status>; pct: number };

export interface JournalConfig {
  onClose: () => void;
  /** 214차 「나날」 — 지난 하루 한 장을 결산 창으로 연다(씬의 팝업 스택에 올린다) */
  onOpenDay?: (pages: DayLedgerPage[], idx: number) => void;
  /** 214차 「나날」 — 맡겨 둔 위판 물건 목록 */
  onOpenConsign?: () => void;
}

export class JournalPanel extends DraggablePanel {
  /** 완료한 임무도 보여준다 (기본 꺼짐 — 재미를 깨지 않는다) */
  private showDone = false;
  /** 아직 받을 수 없는 임무를 이름만 보여준다 (기본 꺼짐 — R2) */
  private showLocked = false;

  /** 임무 목록 / 이야기(챕터 체인) / 나날 / 수첩(253차 — 물어보기로 알게 된 것) */
  private tab: 'tasks' | 'chain' | 'days' | 'notes' = 'tasks';
  /** 253차 「수첩」 — 아는 화제 목록 스크롤 · 고른 화제 · 목록 영역(휠) */
  private notesScroll = 0;
  private notesSel: string | null = null;
  private notesListRect: Phaser.Geom.Rectangle | null = null;
  private readonly cfg: JournalConfig;
  /** 214차 「나날」 — 지난 하루 목록 스크롤 · 영역(휠) · 가이드가 짚는 칸 */
  private daysScroll = 0;
  private daysPastRect: Phaser.Geom.Rectangle | null = null;
  private daysRects: Record<'head' | 'ahead' | 'past', Phaser.Geom.Rectangle | null> = { head: null, ahead: null, past: null };
  /** 188차 — 이야기 탭 안의 보기: 이번 장(체인) / 조행록(지나온 장 + 채워 가는 장) */
  private storyView: 'chapter' | 'log' = 'chapter';
  private selId: string | null = null;
  private scroll = 0;
  private rows: Row[] = [];

  private listC?: Phaser.GameObjects.Container;
  private detC?: Phaser.GameObjects.Container;
  /** 나레이션 박스 — 자체 스크롤(사용자 지시) */
  private narrC?: Phaser.GameObjects.Container;
  private narrScroll = 0;
  private narrMax = 0;
  private narrMask?: Phaser.GameObjects.Graphics;
  private narrRect: Phaser.Geom.Rectangle | null = null;
  private listRect: Phaser.Geom.Rectangle | null = null;
  /** 286차 — 할 일 목록 스크롤바(끌기 · 누르기): 트랙 자리(패널 좌표) · 끄는 중인가 */
  private listTrack: { x: number; y: number; h: number; thumb: number } | null = null;
  private listDrag = false;
  private readonly onListDragMove = (p: Phaser.Input.Pointer): void => { if (this.listDrag) this.scrollListTo(p.y - this.y); };
  private readonly onListDragUp = (): void => { this.listDrag = false; };
  private wheelHandler?: (p: Phaser.Input.Pointer, o: unknown[], dx: number, dy: number) => void;
  private readonly postUpdate: () => void;
  private lastX = NaN; private lastY = NaN;
  /** 체험 가이드 — 머리줄 단추 자리(패널 로컬) · 목록 행 클릭 수 */
  private hdrRects: Record<string, Phaser.Geom.Rectangle> = {};
  private tourRowClicks = 0;

  constructor(scene: Phaser.Scene, cfg: JournalConfig) {
    super(scene, {
      x: (GAME_WIDTH - PANEL_W) / 2, y: Math.max(8, (GAME_HEIGHT - PANEL_H) / 2),
      width: PANEL_W, height: PANEL_H, title: '일지 — 할 일', onClose: cfg.onClose, dim: false, depth: 891,
    });

    this.cfg = cfg;
    this.frameG = scene.add.graphics();
    this.add(this.frameG);

    this.wheelHandler = (p, _o, _dx, dy) => {
      const lx = p.x - this.x, ly = p.y - this.y;
      if (this.narrRect && Phaser.Geom.Rectangle.Contains(this.narrRect, lx, ly)) {
        const next = Phaser.Math.Clamp(this.narrScroll + (dy > 0 ? 34 : -34), 0, this.narrMax);
        if (next !== this.narrScroll) { this.narrScroll = next; this.applyNarrScroll(); }
        return;
      }
      if (this.tab === 'notes') {
        if (this.notesListRect && Phaser.Geom.Rectangle.Contains(this.notesListRect, lx, ly)) {
          const next = Math.max(0, this.notesScroll + (dy > 0 ? 1 : -1));
          if (next !== this.notesScroll) { this.notesScroll = next; this.renderNotes(); }
        }
        return;
      }
      if (this.tab === 'days') {
        if (this.daysPastRect && Phaser.Geom.Rectangle.Contains(this.daysPastRect, lx, ly)) {
          const max = Math.max(0, LedgerStore.closedPages().length - this.daysVisible());
          const next = Phaser.Math.Clamp(this.daysScroll + (dy > 0 ? 1 : -1), 0, max);
          if (next !== this.daysScroll) { this.daysScroll = next; this.renderDays(); }
        }
        return;
      }
      if (this.listRect && Phaser.Geom.Rectangle.Contains(this.listRect, lx, ly)) {
        const max = Math.max(0, this.rows.length - this.visibleRows());
        const next = Phaser.Math.Clamp(this.scroll + (dy > 0 ? 1 : -1), 0, max);
        if (next !== this.scroll) { this.scroll = next; this.renderList(); }
      }
    };
    scene.input.on('wheel', this.wheelHandler);
    // 286차 — 목록 스크롤바 끌기(ui-panel 규칙: 요소 pointerdown → 씬 pointermove/pointerup)
    scene.input.on('pointermove', this.onListDragMove);
    scene.input.on('pointerup', this.onListDragUp);
    this.postUpdate = () => { if (this.x !== this.lastX || this.y !== this.lastY) this.syncNarrMask(); };
    scene.events.on('postupdate', this.postUpdate);

    this.rebuild();
    maybeStartTour(scene, () => this.buildTour());
  }

  override destroy(fromScene?: boolean): void {
    if (this.wheelHandler) this.scene?.input?.off('wheel', this.wheelHandler);
    this.scene?.input?.off('pointermove', this.onListDragMove);
    this.scene?.input?.off('pointerup', this.onListDragUp);
    this.scene?.events?.off('postupdate', this.postUpdate);
    this.narrMask?.destroy();
    super.destroy(fromScene);
  }

  // ═══════════ 데이터 ═══════════
  /**
   * 보여줄 임무 목록 (R2 — 스포일러 금지).
   *  기본: 진행 중 + 지금 받을 수 있는 것.  토글로 완료분·잠긴 것을 더한다.
   *  잠긴 임무는 **이름만** 내준다(상세에서 목표·보상을 열지 않는다).
   */
  private buildRows(): Row[] {
    const out: Row[] = [];
    for (const q of STORY_QUESTS) {
      const st = StoryStore.status(q);
      if ((st === 'done' || st === 'failed') && !this.showDone) continue;   // 286차 — 실패로 닫힌 편은 끝난 편과 함께(토글)
      if ((st === 'locked' || st === 'declined') && !this.showLocked) continue;
      if (st === 'declined' && !StoryStore.wasDeclined(q.id)) continue;   // 376 — 거절한 편 뒤에 오던 편은 오지 않을 편이라 이름도 내지 않는다(R2)
      out.push({ q, st, pct: this.pctOf(q, st) });
    }
    // 진행 중 → 받을 수 있는 것 → 완료 → 잠김 순, 그 안에서는 챕터·발행 순
    const rank = (s: string): number => (s === 'active' ? 0 : s === 'available' ? 1 : s === 'done' || s === 'failed' ? 2 : 3);
    out.sort((a, b) => rank(a.st) - rank(b.st) || a.q.chapter - b.q.chapter || a.q.id.localeCompare(b.q.id));
    return out;
  }

  /** 진행률 — 목표 완료수 / 전체. 단일 목표 임무는 0% → 100% (사용자 지시) */
  private pctOf(q: StoryQuestDef, st: string): number {
    if (st === 'done') return 100;
    if (st !== 'active') return 0;
    const n = q.objectives.length || 1;
    let acc = 0;
    q.objectives.forEach((o, i) => {
      const tgt = StoryStore.objectiveTarget(o);
      const cur = Math.min(tgt, o.actionKey
        ? StoryStore.actionStep(q.id, i)
        : (StoryStore.progress(q.id)?.obj[i] ?? 0));
      acc += tgt > 0 ? cur / tgt : 0;
    });
    return Math.round((acc / n) * 100);
  }

  private stateLabel(st: string): { ko: string; color: string } {
    switch (st) {
      case 'active': return { ko: '진행 중', color: C_ACT };
      case 'available': return { ko: '새 할 일', color: C_OK };
      case 'done': return { ko: '완료함', color: C_DIM };
      case 'declined': return { ko: '거절함', color: C_LOCK };
      case 'failed': return { ko: '실패 — 거절', color: C_LOCK };   // 286차 — 받는 자리에서 끝내 거절
      default: return { ko: '잠김', color: C_LOCK };
    }
  }

  private visibleRows(): number {
    return Math.floor((PANEL_H - (this.contentTop + 26) - 56) / ROW_H);
  }

  // ═══════════ 렌더 ═══════════
  private rebuild(): void {
    this.rows = this.buildRows();
    if (!this.selId || !this.rows.some((r) => r.q.id === this.selId)) {
      this.selId = this.rows[0]?.q.id ?? null;
      this.narrScroll = 0;
    }
    const max = Math.max(0, this.rows.length - this.visibleRows());
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, max);
    this.paintFrame();
    this.setTitle(this.tab === 'days' ? '일지 — 나날' : this.tab === 'chain' ? '일지 — 이야기' : this.tab === 'notes' ? '일지 — 수첩' : '일지 — 할 일');   // 214차 — 탭을 따라간다
    this.renderHeader();
    if (this.tab === 'chain' || this.tab === 'days' || this.tab === 'notes') {
      this.listC?.destroy(); this.listC = undefined;
      this.detC?.destroy(); this.detC = undefined;
      this.narrMask?.destroy(); this.narrMask = undefined; this.narrRect = null;
      if (this.tab === 'days') this.renderDays();
      else if (this.tab === 'notes') this.renderNotes();
      else if (this.storyView === 'log') this.renderLog(); else this.renderChain();
    } else {
      this.chainC?.destroy(); this.chainC = undefined;
      this.renderList(); this.renderDetail();
    }
  }

  private headerC?: Phaser.GameObjects.Container;
  private frameG?: Phaser.GameObjects.Graphics;

  /** 배경 틀 — 임무 탭은 2단(목록/상세), 이야기 탭은 한 장 */
  private paintFrame(): void {
    const g = this.frameG;
    if (!g) return;
    g.clear();
    const top = this.contentTop + 26;
    const h = PANEL_H - top - 10;
    if (this.tab === 'chain' || this.tab === 'days' || this.tab === 'notes') {
      g.fillStyle(0x181a1f, 0.6); g.fillRect(LIST_X - 4, top, PANEL_W - LIST_X - 8, h);
      g.lineStyle(1, 0x333843, 1); g.strokeRect(LIST_X - 4, top, PANEL_W - LIST_X - 8, h);
      return;
    }
    g.fillStyle(0x181a1f, 0.6); g.fillRect(LIST_X - 4, top, LIST_W + 8, h);
    g.lineStyle(1, 0x333843, 1); g.strokeRect(LIST_X - 4, top, LIST_W + 8, h);
    g.fillStyle(0x1a1d22, 0.55); g.fillRect(DET_X - 6, top, DET_W + 12, h);
    g.lineStyle(1, 0x333843, 1); g.strokeRect(DET_X - 6, top, DET_W + 12, h);
  }

  /** 토글 2종 — 기본은 둘 다 꺼져 있다 */
  private renderHeader(): void {
    this.headerC?.destroy();
    const c = this.scene.add.container(0, 0);
    this.headerC = c; this.add(c);
    const y = this.contentTop + 10;

    this.hdrRects = {};
    const toggle = (key: string, x: number, on: boolean, label: string, hit: () => void): number => {
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x1f5a3a : 0x22252c, 1); g.fillRect(x, y - 7, 14, 14);
      g.lineStyle(1, on ? 0xe5a93b : 0x474e5d, 1); g.strokeRect(x, y - 7, 14, 14);
      if (on) { g.lineStyle(2, 0xd8ffe8, 1); g.lineBetween(x + 3, y, x + 6, y + 4); g.lineBetween(x + 6, y + 4, x + 11, y - 4); }
      const t = this.scene.add.text(x + 20, y, label, {
        fontFamily: FONT, fontSize: '11px', color: on ? C_TEXT : C_DIM,
      }).setOrigin(0, 0.5);
      const w = 20 + t.width + 14;
      this.hdrRects[key] = new Phaser.Geom.Rectangle(x - 7, y - 11, w, 22);
      const h = this.scene.add.rectangle(x + w / 2 - 7, y, w, 22, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      h.on('pointerdown', () => { hit(); restoreHandCursor(this.scene); });
      c.add([g, t, h]);
      return x + w;
    };

    // 탭 — 할 일 목록 / 이야기(챕터 체인)
    let tx = LIST_X + 2;
    for (const [key, label] of [['tasks', '할 일'], ['chain', '이야기'], ['days', '나날'], ['notes', '수첩']] as const) {
      const on = this.tab === key;
      const t = this.scene.add.text(tx + 26, y, label, {
        fontFamily: FONT, fontSize: '12px', color: on ? C_GOLD : C_DIM, fontStyle: on ? 'bold' : 'normal',
      }).setOrigin(0.5, 0.5);
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x2f343e : 0x181b20, on ? 0.95 : 0.5); g.fillRect(tx, y - 11, 52, 22);
      if (on) { g.fillStyle(0xd8b25f, 1); g.fillRect(tx, y + 9, 52, 2); }
      this.hdrRects[key] = new Phaser.Geom.Rectangle(tx, y - 11, 52, 22);
      const h = this.scene.add.rectangle(tx + 26, y, 52, 22, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      h.on('pointerdown', () => {
        this.tab = key; this.rebuild(); restoreHandCursor(this.scene);
        // 214차 — 「나날」을 처음 열면 그 칸만의 체험 가이드(R11) · 253차 「수첩」도
        if (key === 'days') maybeStartTour(this.scene, () => this.buildDaysTour());
        if (key === 'notes') maybeStartTour(this.scene, () => this.buildNotesTour());
      });
      c.add([g, t, h]);
      tx += 56;
    }

    let x = tx + 12;
    if (this.tab === 'tasks') {
      x = toggle('done', x, this.showDone, '완료한 할 일 표시', () => { this.showDone = !this.showDone; this.scroll = 0; this.rebuild(); });
      toggle('locked', x + 6, this.showLocked, '잠긴 할 일 표시', () => { this.showLocked = !this.showLocked; this.scroll = 0; this.rebuild(); });
    } else if (this.tab === 'chain') {
      // 188차 — 이야기 탭 보기 전환: 이번 장 / 조행록 (AG ④e)
      for (const [key, label] of [['chapter', '이번 장'], ['log', '조행록']] as const) {
        const on = this.storyView === key;
        const t = this.scene.add.text(0, y, label, {
          fontFamily: FONT, fontSize: '11px', color: on ? C_TEXT : C_DIM, fontStyle: on ? 'bold' : 'normal',
        }).setOrigin(0.5, 0.5);
        const w = Math.max(58, t.width + 20);
        t.setX(x + w / 2);
        const g = this.scene.add.graphics();
        g.fillStyle(on ? 0x1f5a3a : 0x22252c, 1); g.fillRect(x, y - 10, w, 20);
        g.lineStyle(1, on ? 0xe5a93b : 0x474e5d, 1); g.strokeRect(x, y - 10, w, 20);
        this.hdrRects[key] = new Phaser.Geom.Rectangle(x, y - 10, w, 20);
        const h = this.scene.add.rectangle(x + w / 2, y, w, 20, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
        h.on('pointerdown', () => { this.storyView = key; this.rebuild(); restoreHandCursor(this.scene); });
        c.add([g, t, h]);
        x += w + 6;
      }
    }

    const ch = StoryStore.currentChapter();
    const def = STORY_CHAPTERS.find((x2) => x2.chapter === ch);
    const info = this.scene.add.text(PANEL_W - 16, y, `제${ch}장 · ${def?.titleKo ?? ''}`, {
      fontFamily: FONT, fontSize: '12px', color: C_GOLD,
    }).setOrigin(1, 0.5);
    clampTextWidth(info, DET_W - 20);
    c.add(info);
    applyScreenFixed(this);
  }

  /** 286차 — 스크롤바 위 세로 자리(패널 좌표)로 목록을 옮긴다(손잡이 가운데가 그 자리에 오게) */
  private scrollListTo(py: number): void {
    const tr = this.listTrack;
    if (!tr) return;
    const max = Math.max(0, this.rows.length - this.visibleRows());
    const rel = Phaser.Math.Clamp((py - tr.y - tr.thumb / 2) / Math.max(1, tr.h - tr.thumb), 0, 1);
    const next = Math.round(rel * max);
    if (next !== this.scroll) { this.scroll = next; this.renderList(); }
  }

  private renderList(): void {
    this.listC?.destroy();
    const c = this.scene.add.container(0, 0);
    this.listC = c; this.add(c);
    const top = this.contentTop + 26;
    this.listRect = new Phaser.Geom.Rectangle(LIST_X - 4, top, LIST_W + 8, PANEL_H - top - 10);

    // 표 헤더
    const hy = top + 14;
    const head = (x: number, w: number, s: string, align: 0 | 0.5 | 1 = 0): void => {
      const t = this.scene.add.text(x + (align === 1 ? w : align === 0.5 ? w / 2 : 0), hy, s, {
        fontFamily: FONT, fontSize: '11px', color: '#99A0AE',
      }).setOrigin(align, 0.5);
      c.add(t);
    };
    let cx = LIST_X + 6;
    head(cx, C_TRACK, '고정', 0.5); cx += C_TRACK + 4;
    head(cx, C_FACE, '의뢰인'); cx += C_FACE + 8;
    head(cx, C_NAME, '할 일'); cx += C_NAME + 6;
    head(cx, C_REGION, '지역', 0.5); cx += C_REGION + 6;
    head(cx, C_STATE, '상태', 0.5); cx += C_STATE + 6;
    head(cx, C_PROG, '진행률', 0.5);

    const line = this.scene.add.graphics();
    line.lineStyle(1, 0x333843, 1); line.lineBetween(LIST_X, hy + 10, LIST_X + LIST_W, hy + 10);
    c.add(line);

    if (this.rows.length === 0) {
      const t = this.scene.add.text(LIST_X + LIST_W / 2, top + 70, '지금 맡고 있는 할 일이 없습니다.\n항구 사람들과 이야기해 보세요.', {
        fontFamily: FONT, fontSize: '12px', color: C_DIM, align: 'center', lineSpacing: 5,
      }).setOrigin(0.5, 0);
      c.add(t);
      applyScreenFixed(this);
      return;
    }

    // 윈도우드 렌더 — 보이는 행만 만든다(마스크는 입력을 안 자른다, ui-panel 규칙)
    const vis = this.visibleRows();
    const start = this.scroll;
    const end = Math.min(this.rows.length, start + vis);
    let y = hy + 34;   // 구분선(hy+10) 아래로 행 밴드를 내린다 — 머리글 침범 해소
    for (let i = start; i < end; i++) {
      this.drawRow(c, this.rows[i], y);
      y += ROW_H;
    }

    // 스크롤바 + 위치 표기 (조용한 잘림 금지)
    this.listTrack = null;
    if (this.rows.length > vis) {
      const trackY = hy + 14, trackH = vis * ROW_H;
      const bx = LIST_X + LIST_W - 4;
      const g = this.scene.add.graphics();
      g.fillStyle(0x191b20, 1); g.fillRect(bx, trackY, 5, trackH);
      const th = Math.max(22, trackH * (vis / this.rows.length));
      const ty = trackY + (trackH - th) * (start / Math.max(1, this.rows.length - vis));
      g.fillStyle(this.listDrag ? 0x5a93bf : 0x5b6578, 1); g.fillRect(bx, ty, 5, th);
      c.add(g);
      // 286차 — 사용자 「리스트가 늘어나면 상하 스크롤바로 내릴 수 있도록」: 휠뿐 아니라 막대를 누르거나 끌어도 내려간다.
      //  잡는 폭은 그림(5px)보다 넓게(14px) — 행 칸(LIST_W − 8)과 겹치지 않는 오른쪽 끝 띠
      this.listTrack = { x: bx, y: trackY, h: trackH, thumb: th };
      const hit = this.scene.add.rectangle(bx + 2, trackY + trackH / 2, 14, trackH, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => { this.listDrag = true; this.scrollListTo(p.y - this.y); });
      c.add(hit);
      const pos = this.scene.add.text(LIST_X + LIST_W - 12, PANEL_H - 16,
        `${start + 1}–${end} / ${this.rows.length}`, { fontFamily: FONT, fontSize: '9px', color: '#768094' })
        .setOrigin(1, 1);
      c.add(pos);
    }
    applyScreenFixed(this);
  }

  private drawRow(c: Phaser.GameObjects.Container, row: Row, y: number): void {
    const { q, st, pct } = row;
    const sel = q.id === this.selId;
    const locked = st === 'locked' || st === 'declined';
    const g = this.scene.add.graphics();
    g.fillStyle(sel ? 0x2f343e : 0x181b20, sel ? 0.95 : 0.55);
    g.fillRect(LIST_X, y - ROW_H / 2, LIST_W - 8, ROW_H - 3);
    if (sel) { g.fillStyle(0xd8b25f, 1); g.fillRect(LIST_X, y - ROW_H / 2, 3, ROW_H - 3); }
    c.add(g);

    let cx = LIST_X + 6;
    // ① 고정 — 메인·서브 각 1건만. 진행 중·받을 수 있는 할 일에 체크가 선다(177차).
    const canPin = st === 'active' || st === 'available';
    const pinned = StoryStore.isPinned(q.id);
    const box = this.scene.add.graphics();
    const bxp = cx + C_TRACK / 2 - 7, byp = y - 7;
    box.setAlpha(canPin ? 1 : 0.35);
    box.fillStyle(pinned ? 0x2c6f52 : 0x191b20, 1); box.fillRect(bxp, byp, 14, 14);
    box.lineStyle(1, canPin ? 0x5b6578 : 0x313640, 1); box.strokeRect(bxp, byp, 14, 14);
    if (pinned) {
      box.lineStyle(2, 0x7fe0b0, 1);
      box.lineBetween(bxp + 3, byp + 7, bxp + 6, byp + 11);
      box.lineBetween(bxp + 6, byp + 11, bxp + 11, byp + 3);
    }
    c.add(box);
    const pinHitX = cx + C_TRACK / 2;
    cx += C_TRACK + 4;
    // 의뢰인 얼굴 — 잠긴 임무는 누가 주는지도 알려주지 않는다.
    // 177차 — 발주자가 없는(스스로 정한) 할 일은 주인공 얼굴을 세운다. 회색 점은 잠긴 것에만 남긴다.
    if (!locked) {
      const cfg = q.giver ? characterOf(q.giver) : characterLook();
      // 283차 — 스스로 정한 할 일은 의뢰인이 빈 글자('')다. `??`는 빈 글자를 통과시켜 그림 얼굴을 건너뛰었다 → `||`
      const key = ensureFacePortrait(this.scene, cfg, 2, q.giver || 'player');
      const fx = cx + C_FACE / 2;
      const plate = this.scene.add.graphics();
      plate.fillStyle(0x16181d, 1); plate.fillRect(fx - 15, y - 15, 30, 30);
      plate.lineStyle(1, sel ? 0x4d7ea6 : 0x383e4b, 1); plate.strokeRect(fx - 15, y - 15, 30, 30);
      c.add(plate);
      const img = this.scene.add.image(fx, y, key).setOrigin(0.5).setDisplaySize(28, 28);
      c.add(img);
    } else {
      const dot = addPixelIcon(this.scene, 'mk_quest', cx + C_FACE / 2, y, 16);
      if (dot) { dot.setAlpha(0.25); c.add(dot); }
    }
    cx += C_FACE + 8;

    const name = this.scene.add.text(cx, y, locked ? '???' : q.titleKo, {
      fontFamily: FONT, fontSize: '14px',
      color: locked ? C_LOCK : sel ? '#ffffff' : C_TEXT,
      fontStyle: st === 'available' ? 'bold' : 'normal',
    }).setOrigin(0, 0.5);
    clampTextWidth(name, C_NAME);
    c.add(name);
    cx += C_NAME + 6;

    const reg = this.scene.add.text(cx + C_REGION / 2, y, locked ? '—' : (REGION_LABEL[q.region] ?? q.region), {
      fontFamily: FONT, fontSize: '12px', color: locked ? C_LOCK : C_DIM,
    }).setOrigin(0.5);
    clampTextWidth(reg, C_REGION);
    c.add(reg);
    cx += C_REGION + 6;

    const lab = this.stateLabel(st);
    const stT = this.scene.add.text(cx + C_STATE / 2, y, lab.ko, {
      fontFamily: FONT, fontSize: '12px', color: lab.color,
    }).setOrigin(0.5);
    c.add(stT);
    cx += C_STATE + 6;

    // 진행률 — 숫자 + 그 아래 바 (접힌 상태에서 한눈에)
    const pT = this.scene.add.text(cx + C_PROG / 2, y - 7, locked ? '—' : `${pct}%`, {
      fontFamily: FONT, fontSize: '12px', color: locked ? C_LOCK : pct >= 100 ? C_OK : C_TEXT, fontStyle: 'bold',
    }).setOrigin(0.5);
    c.add(pT);
    if (!locked) {
      const bg = this.scene.add.graphics();
      // 행 배경 오른쪽 끝(LIST_X + LIST_W - 8) 안으로 가둔다 — 넘치면 패널 밖으로 삐져나온다
      const bx = cx + 6, bw = Math.max(20, Math.min(C_PROG - 12, LIST_X + LIST_W - 8 - 6 - bx));
      bg.fillStyle(0x191b20, 1); bg.fillRect(bx, y + 5, bw, 5);
      bg.fillStyle(pct >= 100 ? 0x52b788 : 0xffb26b, 1); bg.fillRect(bx, y + 5, (bw * pct) / 100, 5);
      bg.lineStyle(1, 0x383e4b, 1); bg.strokeRect(bx, y + 5, bw, 5);
      c.add(bg);
    }

    const hit = this.scene.add.rectangle(LIST_X + (LIST_W - 8) / 2, y, LIST_W - 8, ROW_H - 3, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      this.tourRowClicks++;
      this.selId = q.id; this.narrScroll = 0;
      this.renderList(); this.renderDetail(); restoreHandCursor(this.scene);
    });
    c.add(hit);

    // 고정 체크칸의 히트는 **행 선택보다 뒤에** 올린다 — 앞에 두면 행 전체 히트가 클릭을 삼킨다(177차)
    if (canPin) {
      const ph = this.scene.add.rectangle(pinHitX, y, 24, ROW_H - 4, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      ph.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
        ev?.stopPropagation();
        StoryStore.setTracked(q.id);
        this.scene.time.delayedCall(0, () => { this.renderList(); this.renderDetail(); restoreHandCursor(this.scene); });
      });
      c.add(ph);
    }

  }

  // ═══════════ 체험 가이드 (188차) ═══════════
  /** 목록 위 행 사각형 범위 (패널 로컬) */
  private get listTop(): number { return this.contentTop + 26; }

  /** 목록 첫 행 중심 y (패널 로컬) — renderList의 `hy + 34`와 같은 식 */
  private rowCenterY(visIndex: number): number { return this.listTop + 14 + 34 + visIndex * ROW_H; }

  /** 고정할 수 있는(진행 중·새) 첫 행 — 보이는 창 안에서 */
  private firstPinnable(): { id: string; vis: number } | null {
    const vis = this.visibleRows();
    for (let i = this.scroll; i < Math.min(this.rows.length, this.scroll + vis); i++) {
      const r = this.rows[i];
      if (r.st === 'active' || r.st === 'available') return { id: r.q.id, vis: i - this.scroll };
    }
    return null;
  }

  private listScreenRect(): Phaser.Geom.Rectangle {
    return this.localRect(LIST_X - 4, this.listTop, LIST_W + 8, PANEL_H - this.listTop - 10);
  }

  private detailScreenRect(): Phaser.Geom.Rectangle {
    return this.localRect(DET_X - 6, this.listTop, DET_W + 12, PANEL_H - this.listTop - 10);
  }

  private hdrScreenRect(key: string): Phaser.Geom.Rectangle | null {
    const r = this.hdrRects[key];
    return r ? this.localRect(r.x, r.y, r.width, r.height) : null;
  }

  /**
   * 첫 열기 체험 가이드 — 일지가 하는 일 = **할 일 고르기 · 고정(필드 화살표) · 지나온 일 다시 보기 · 이야기**.
   * 창이 화면을 거의 다 덮으므로 말풍선은 **짚는 곳의 반대편 칸 위**에 앉힌다(목록을 짚으면 상세 쪽).
   */
  private buildTour(): TourOptions {
    let anchor: () => Phaser.Geom.Rectangle | null = () => this.listScreenRect();
    // 시작 시점에 갈래를 정해 둔다 — skipIf가 진행 중에 뒤집히면 「n / N」 쪽수가 흔들린다
    const first = this.firstPinnable();
    const plan = {
      tasks: this.tab === 'tasks' && this.rows.length > 0,
      pin: this.tab === 'tasks' && !!first && !StoryStore.isPinned(first.id),
      done: this.tab === 'tasks' && !this.showDone,
    };
    const pinId = plan.pin ? first?.id ?? null : null;
    const pinRect = (): Phaser.Geom.Rectangle | null => {
      const p = this.firstPinnable();
      if (!p) return null;
      return this.localRect(LIST_X + 6 + C_TRACK / 2 - 12, this.rowCenterY(p.vis) - (ROW_H - 4) / 2, 24, ROW_H - 4);
    };
    return {
      id: 'journal',
      anchor: () => anchor(),
      alive: () => this.active && !!this.scene,
      steps: [
        {
          text: '일지\n맡은 일이 모두 적힌다',
          target: () => this.panelBounds(),
          onEnter: () => { anchor = () => this.listScreenRect(); },
        },
        {
          text: '누르기',
          target: () => this.listScreenRect(),
          skipIf: () => !plan.tasks,
          onEnter: () => { anchor = () => this.listScreenRect(); this.tourRowClicks = 0; },
          wait: () => this.tourRowClicks > 0,
        },
        {
          text: '이야기와 목표\n길면 휠로 굴린다',
          target: () => this.detailScreenRect(),
          skipIf: () => !plan.tasks,
          onEnter: () => { anchor = () => this.detailScreenRect(); },
        },
        {
          text: '체크하기',
          target: pinRect,
          skipIf: () => !plan.pin,
          onEnter: () => { anchor = () => this.listScreenRect(); },
          // 체크한 행이 목록 밖으로 밀렸거나 탭을 옮겼으면 막히지 않게 넘긴다
          wait: () => (!!pinId && StoryStore.isPinned(pinId)) || this.tab !== 'tasks',
        },
        {
          text: '고정\n길 위에 화살표가 뜬다',
          target: () => pinRect() ?? this.listScreenRect(),
          skipIf: () => plan.pin || !plan.tasks,
          onEnter: () => { anchor = () => this.listScreenRect(); },
        },
        {
          text: '켜기',
          target: () => this.hdrScreenRect('done'),
          skipIf: () => !plan.done,
          onEnter: () => { anchor = () => this.hdrScreenRect('done'); },
          wait: () => this.showDone || this.tab !== 'tasks',
        },
        {
          text: '누르기',
          target: () => this.hdrScreenRect('chain'),
          onEnter: () => { anchor = () => this.hdrScreenRect('chain'); },
          wait: () => this.tab === 'chain',
        },
        {
          text: '걸어온 길\n지나온 목표가 이어진다',
          target: () => this.localRect(LIST_X - 4, this.listTop, PANEL_W - LIST_X - 8, PANEL_H - this.listTop - 10),
          onEnter: () => { anchor = () => this.hdrScreenRect('log'); },
        },
      ],
    };
  }

  // ═══════════ 나날 (214차) ═══════════
  /**
   * 「나날」 — 이야기 날짜(다 잔 잠 횟수)와 실제 날짜를 따로 보여 준다(사용자 지시: 「N일째」는 실제 일수와 헷갈린다 → 「이야기 N번째」).
   *  - 위: 이야기 N번째 + 오늘 실제 날짜.
   *  - 왼쪽 「앞으로」: 정해진 때가 있는 일 — 실습 기한 · 정기 납부 · 맡긴 위판. 남은 것은 **잠 횟수**로 센다(「잠 N번 남음」).
   *  - 오른쪽 「지난 날들」: 닫힌 장(최근 14장) — 누르면 그날의 결산 창.
   * 장부는 하루 경계(새벽 4시)마다 · 잠마다 닫히므로 실제 날짜 줄과 이야기 번째가 1:1이 아니다(하루에 두 번 자면 두 번째가 늘어난다).
   */
  private static readonly DAYS_ROW_H = 38;

  private daysTop(): number { return this.contentTop + 26; }
  private daysVisible(): number {
    const top = this.daysTop() + 92 + 30;
    return Math.max(3, Math.floor((PANEL_H - 16 - top) / JournalPanel.DAYS_ROW_H));
  }

  // ═══════════ 253차 수첩 — 물어보기로 알게 된 것 ═══════════
  private static readonly NOTE_ROW_H = 30;

  /** 왼쪽 = 아는 화제(갈래 순) · 오른쪽 = 고른 화제의 노트와 들은 이야기(누가 · 무엇을 물었고 · 답 첫머리) */
  private renderNotes(): void {
    this.chainC?.destroy();
    const c = this.scene.add.container(0, 0);
    this.chainC = c; this.add(c);
    const top = this.contentTop + 36;
    const L = LIST_X + 8;
    const listW = 380;
    const R = PANEL_W - 24;
    const detX = L + listW + 22;
    const detW = R - detX;
    // 297차 — 선물로 알게 된 취향은 맨 위 「선물 취향」 한 칸(물어보기 화제와 같은 목록)
    const giftNotes = StoryStore.giftNotes();
    const GIFT_TOPIC: InquiryTopicDef = { id: '__gifts', kind: 'person', labelKo: '선물 취향', labelEn: 'Gift tastes', noteKo: '선물로 알게 된 것', noteEn: 'Learned from gifts' };
    const topics: InquiryTopicDef[] = [...(giftNotes.length ? [GIFT_TOPIC] : []), ...StoryStore.inquiryKnownTopics()];
    const heardOf = (id: string) => INQUIRY_NODES.filter((n) => n.topic === id && StoryStore.inquiryAsked(n.id));
    if (!topics.length) {
      c.add(this.scene.add.text(L + 4, top + 8, '아직 알게 된 것이 없다. 사람들에게 말을 걸어 보자.', { fontFamily: FONT, fontSize: '13px', color: C_DIM }));
      this.notesListRect = null;
      return;
    }
    if (!this.notesSel || !topics.some((x) => x.id === this.notesSel)) this.notesSel = topics[0].id;
    const RH = JournalPanel.NOTE_ROW_H;
    const vis = Math.max(1, Math.floor((PANEL_H - top - 40) / RH));
    this.notesScroll = Phaser.Math.Clamp(this.notesScroll, 0, Math.max(0, topics.length - vis));
    this.notesListRect = new Phaser.Geom.Rectangle(L, top, listW, vis * RH);
    let y = top;
    for (const tp of topics.slice(this.notesScroll, this.notesScroll + vis)) {
      const sel = tp.id === this.notesSel;
      const n = heardOf(tp.id).length;
      const g = this.scene.add.graphics();
      g.fillStyle(sel ? 0x2f343e : 0x181b20, sel ? 0.95 : 0.6); g.fillRect(L, y, listW, RH - 4);
      if (sel) { g.fillStyle(0xd8b25f, 1); g.fillRect(L, y, 3, RH - 4); }
      const right = this.scene.add.text(L + listW - 8, y + (RH - 4) / 2, n ? `${INQUIRY_KIND_LABEL[tp.kind].ko} · 들은 이야기 ${n}` : INQUIRY_KIND_LABEL[tp.kind].ko, {
        fontFamily: FONT, fontSize: '10px', color: C_DIM,
      }).setOrigin(1, 0.5);
      const nm = this.scene.add.text(L + 12, y + (RH - 4) / 2, tp.labelKo, { fontFamily: FONT, fontSize: '13px', color: sel ? '#ffffff' : C_TEXT }).setOrigin(0, 0.5);
      clampTextWidth(nm, listW - right.width - 30);
      const hit = this.scene.add.rectangle(L + listW / 2, y + (RH - 4) / 2, listW, RH - 4, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => { this.notesSel = tp.id; this.renderNotes(); restoreHandCursor(this.scene); });
      c.add([g, right, nm, hit]);
      y += RH;
    }
    if (topics.length > vis) {
      c.add(this.scene.add.text(L + listW, top + vis * RH + 4, `${this.notesScroll + 1}–${Math.min(topics.length, this.notesScroll + vis)} / ${topics.length}`, {
        fontFamily: FONT, fontSize: '10px', color: C_DIM,
      }).setOrigin(1, 0));
    }

    // ── 오른쪽 — 노트 + 들은 이야기(흐름 배치 · 넘치면 「그 밖 n개」) ──
    const tp = topics.find((x) => x.id === this.notesSel)!;
    const bottom = PANEL_H - 22;
    const head = this.scene.add.text(detX, top, tp.labelKo, { fontFamily: FONT, fontSize: '20px', color: C_GOLD, fontStyle: 'bold' });
    clampTextWidth(head, detW);
    const kind = this.scene.add.text(detX, head.y + head.height + 2, INQUIRY_KIND_LABEL[tp.kind].ko, { fontFamily: FONT, fontSize: '11px', color: C_DIM });
    const note = this.scene.add.text(detX, kind.y + kind.height + 8, tp.noteKo, {
      fontFamily: FONT, fontSize: '13px', color: C_TEXT, lineSpacing: 4, wordWrap: { width: detW, useAdvancedWrap: true },
    });
    c.add([head, kind, note]);
    let yy = note.y + note.height + 14;
    const sep = this.scene.add.graphics();
    sep.lineStyle(1, 0x333843, 1); sep.lineBetween(detX, yy - 6, R, yy - 6);
    c.add(sep);
    if (tp.id === '__gifts') {
      // 297차 — 사람마다 한 줄씩: 「정옥선 씨 — 막걸리를 아주 좋아함」
      for (const n of giftNotes) {
        const who = getStoryNpc(n.npcId)?.nameKo ?? n.npcId;
        for (const e of n.entries) {
          const line = this.scene.add.text(detX, yy, `${who} 씨 — ${e.name}${particle(e.name, '을', '를')} ${GIFT_REACTION_LABEL[e.reaction].ko}`, {
            fontFamily: FONT, fontSize: '12px', color: e.reaction === 'dislike' ? '#ffb3a7' : e.reaction === 'love' ? C_GOLD : C_TEXT,
          });
          clampTextWidth(line, detW);
          if (line.y + line.height > bottom - 4) { line.destroy(); return; }
          c.add(line);
          yy += line.height + 4;
          // 356차 — 싫어하는 까닭(꽃가루 알레르기 · 얽힌 기억 등)은 그 아래 작은 줄
          if (e.why) {
            const why = this.scene.add.text(detX + 14, yy, e.why, { fontFamily: FONT, fontSize: '11px', color: C_DIM, wordWrap: { width: detW - 14 } });
            if (why.y + why.height > bottom - 4) { why.destroy(); return; }
            c.add(why);
            yy += why.height + 4;
          }
        }
      }
      return;
    }
    const heard = heardOf(tp.id);
    if (!heard.length) {
      c.add(this.scene.add.text(detX, yy, '아직 누구에게도 물어보지 않았다.', { fontFamily: FONT, fontSize: '12px', color: C_DIM }));
      return;
    }
    let shown = 0;
    for (const nd of heard) {
      const who = getStoryNpc(nd.npcId)?.nameKo ?? '';
      const q = this.scene.add.text(detX, yy, `${who} — ${nd.askKo}`, { fontFamily: FONT, fontSize: '12px', color: C_GOLD, fontStyle: 'bold' });
      clampTextWidth(q, detW);
      // 답 첫 단락 — 번역을 먼저 하고 자른다(잘린 한국어는 사전에 없다)
      const first = fillPlayerName(t(nd.answerKo.split('\n\n')[0]), GameState.player.nickname, GameState.playerAge);   // 290차 — 주인공 이름 자리 표시
      const a = this.scene.add.text(detX + 10, q.y + q.height + 2, first.length > 120 ? `${first.slice(0, 118)}…` : first, {
        fontFamily: FONT, fontSize: '12px', color: C_DIM, lineSpacing: 3, wordWrap: { width: detW - 10, useAdvancedWrap: true },
      });
      if (a.y + a.height > bottom - 18) { q.destroy(); a.destroy(); break; }
      c.add([q, a]);
      yy = a.y + a.height + 10;
      shown++;
    }
    if (shown < heard.length) c.add(this.scene.add.text(detX, Math.min(yy, bottom - 14), `그 밖 ${heard.length - shown}개`, { fontFamily: FONT, fontSize: '11px', color: C_DIM }));
    enforceTextBounds(c, PANEL_W - 14, '일지 수첩');
  }

  private renderDays(): void {
    this.chainC?.destroy();
    const c = this.scene.add.container(0, 0);
    this.chainC = c; this.add(c);
    const en = getLocale() === 'en';
    const top = this.daysTop();
    const L = LIST_X + 8;
    const R = PANEL_W - 24;
    const midX = LIST_X + 8 + 470;

    // ── 머리 — 이야기 N번째 + 실제 날짜 ──
    const nth = StoryStore.storyDay + 1;
    const big = this.scene.add.text(L + 6, top + 14, `이야기 ${nth}번째`, {
      fontFamily: FONT, fontSize: '26px', color: C_GOLD, fontStyle: 'bold',
    });
    const k = new Date(Date.now() + 9 * 3_600_000);
    const dows = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토'];
    const real = en
      ? `Today · ${k.getUTCMonth() + 1}/${k.getUTCDate()} (${dows[k.getUTCDay()]})`
      : `오늘 · ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 (${dows[k.getUTCDay()]})`;
    const realT = this.scene.add.text(L + 6, top + 56, real, { fontFamily: FONT, fontSize: '12px', color: C_DIM });
    c.add([big, realT]);
    this.daysRects.head = new Phaser.Geom.Rectangle(L, top + 8, Math.max(big.width, realT.width) + 16, 72);
    const sep = this.scene.add.graphics();
    sep.lineStyle(1, 0x333843, 1);
    sep.lineBetween(L, top + 88, R, top + 88);
    sep.lineBetween(midX, top + 96, midX, PANEL_H - 18);
    c.add(sep);

    // ── 왼쪽 「앞으로」 ──
    const colTop = top + 100;
    const head = (x: number, label: string): void => {
      c.add(this.scene.add.text(x, colTop, label, { fontFamily: FONT, fontSize: '12px', color: '#99A0AE', fontStyle: 'bold' }));
    };
    head(L, '앞으로');
    type Ahead = { name: string; sub?: string; right: string; color: string; onClick?: () => void };
    const ahead: Ahead[] = [];
    const left = StoryStore.deadlineDaysLeft();
    if (left !== null) {
      ahead.push({
        name: '실습 기한', sub: `이야기 ${nth + Math.max(0, left)}번째까지`,
        right: left >= 0 ? `잠 ${left}번 남음` : `${-left}번 지남`, color: left < 0 ? '#ff8a7a' : left <= 14 ? C_ACT : C_TEXT,
      });
    }
    for (const it of [...GameState.upkeepItems()].sort((a, b) => a.daysLeft - b.daysLeft)) {
      ahead.push({
        name: en ? it.nameEn : it.nameKo,
        sub: `${it.costKrw.toLocaleString()}원 · 이야기 ${it.dueDay + 1}번째`,
        right: it.overdue ? `${it.overdueDays}번 밀림` : `잠 ${it.daysLeft}번 남음`,
        color: it.overdue ? '#ff8a7a' : it.daysLeft <= 3 ? C_ACT : C_TEXT,
      });
    }
    // 403차 — 지역 빌린 밭 사용료(다음 기한 · 밀렸으면 물 끊김 · 거둬 가기까지)
    for (const c of RegionalPlotStore.all) {
      const offer = regionalPlotOffer(c.regionId);
      if (!offer) continue;
      const now = Date.now();
      const daysTo = (ms: number): number => Math.max(0, Math.ceil((ms - now) / 86_400_000));
      const stage = plotRentStage(c, now);
      const fee = `${offer.weeklyFeeWon.toLocaleString()}원`;
      ahead.push(stage === 'paid'
        ? { name: `${offer.nurseryKo} 밭 사용료`, sub: `${fee} · 저절로 나감`, right: `${daysTo(c.paidUntilMs)}일 뒤`, color: daysTo(c.paidUntilMs) <= 1 ? C_ACT : C_TEXT }
        : stage === 'locked'
          ? { name: `${offer.nurseryKo} 밭 사용료`, sub: `물 끊기기까지 ${daysTo(plotRentDryAtMs(c))}일`, right: '밀림', color: '#ff8a7a' }
          : { name: `${offer.nurseryKo} 밭 사용료`, sub: `밭을 거둬 가기까지 ${daysTo(plotRentSeizeAtMs(c))}일`, right: '물 끊김', color: '#ff8a7a' });
    }
    // 413(2) — 맡은 부탁(도현수의 내기 · 오세찬의 재고 놓아주기)
    for (const { ask, state, left: sleeps } of TownNewsStore.openAsks()) {
      const who = getStoryNpc(ask.npcId)?.nameKo ?? '', fish = spokenFish(ask.speciesId).ko, at = getRegionById(ask.regionId)?.nameKo ?? '';
      ahead.push({
        name: ask.kind === 'bet' ? `${who}${particle(who, '과', '와')} 한 내기` : `${who}의 부탁`,
        sub: ask.kind === 'bet' ? `${at}에서 ${fish} ${ask.goal}cm 넘기` : `${at}에서 ${fish} 재고 놓아주기, ${ask.goal}마리 중 ${ask.got}마리`,
        right: state === 'done' ? '말하러 가기' : state === 'over' ? '날이 지남' : `잠 ${sleeps}번 남음`,
        color: state === 'done' ? C_GOLD : state === 'over' ? '#ff8a7a' : sleeps <= 1 ? C_ACT : C_TEXT,
      });
    }
    const pend = ConsignQueue.pending;
    if (pend.length) {
      const due = Math.min(...pend.map((b) => b.dueAtMs));
      const kd = new Date(due + 9 * 3_600_000);
      const hm = `${String(kd.getUTCHours()).padStart(2, '0')}:${String(kd.getUTCMinutes()).padStart(2, '0')}`;
      const day = kstYmd(new Date(due)) === kstYmd(new Date()) ? '오늘' : '내일';
      const lots = pend.reduce((n, b) => n + b.items.length, 0);
      ahead.push({ name: `위판장에 맡긴 물건 ${lots}개`, sub: `다음 경매 ${day} ${hm}`, right: '목록 보기', color: '#F0ECE1', onClick: this.cfg.onOpenConsign });
    }
    // 298차 — 지역 축제(열린 지역만 · 진행 중이 먼저 · 가까운 순 · 넷까지)
    const chNow = StoryStore.currentChapter();
    for (const e of upcomingFestivals(festivalNow(), (r) => isAllRegionsOpen() || isRegionOpenAtChapter(r, chNow)).slice(0, 4)) {
      ahead.push({
        name: en ? e.def.nameEn : e.def.nameKo,
        sub: `${en ? e.def.placeEn : e.def.placeKo} · ${festivalPeriodLabel(e.def, en ? 'en' : 'ko')}`,
        right: e.phase === 'peak' ? '지금 한창' : e.phase === 'month' ? (e.days <= 31 ? `축제 달 · ${e.days}일 뒤 절정` : '축제 달 · 절정 지남') : `${e.days}일 뒤`,
        color: e.phase === 'peak' ? C_GOLD : e.phase === 'month' ? C_ACT : C_TEXT,
      });
    }
    const RH = JournalPanel.DAYS_ROW_H;
    const colW = midX - L - 12;
    const maxAhead = this.daysVisible();
    let y = colTop + 24;
    if (!ahead.length) {
      c.add(this.scene.add.text(L + 4, y + 4, '정해진 때가 있는 일이 없다.', { fontFamily: FONT, fontSize: '12px', color: C_DIM }));
    }
    for (const a of ahead.slice(0, maxAhead)) {
      const g = this.scene.add.graphics();
      g.fillStyle(0x181b20, 0.6); g.fillRect(L, y, colW, RH - 4);
      c.add(g);
      const rt = this.scene.add.text(L + colW - 8, y + (RH - 4) / 2, a.right, {
        fontFamily: FONT, fontSize: '12px', color: a.color, fontStyle: 'bold',
      }).setOrigin(1, 0.5);
      const nm = this.scene.add.text(L + 8, y + 3, a.name, { fontFamily: FONT, fontSize: '13px', color: C_TEXT });
      clampTextWidth(nm, colW - rt.width - 28);
      c.add([rt, nm]);
      if (a.sub) {
        const st = this.scene.add.text(L + 8, y + 19, a.sub, { fontFamily: FONT, fontSize: '10px', color: C_DIM });
        clampTextWidth(st, colW - rt.width - 28);
        c.add(st);
      }
      if (a.onClick) {
        const hit = this.scene.add.rectangle(L + colW / 2, y + (RH - 4) / 2, colW, RH - 4, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
        const cb = a.onClick;
        hit.on('pointerdown', () => { cb(); restoreHandCursor(this.scene); });
        c.add(hit);
      }
      y += RH;
    }
    if (ahead.length > maxAhead) {
      c.add(this.scene.add.text(L + colW, y, `외 ${ahead.length - maxAhead}건`, { fontFamily: FONT, fontSize: '10px', color: C_DIM }).setOrigin(1, 0));
    }
    this.daysRects.ahead = new Phaser.Geom.Rectangle(L - 4, colTop - 4, colW + 8, Math.max(60, y - colTop + 4));

    // ── 오른쪽 「지난 하루」 ──
    const PX = midX + 14;
    const pw = R - PX;
    head(PX, '지난 날들');
    const pages = LedgerStore.closedPages();
    const order = pages.map((p, i) => ({ p, i })).reverse();
    const vis = this.daysVisible();
    this.daysScroll = Phaser.Math.Clamp(this.daysScroll, 0, Math.max(0, order.length - vis));
    this.daysPastRect = new Phaser.Geom.Rectangle(PX - 4, colTop - 4, pw + 8, PANEL_H - colTop - 12);
    this.daysRects.past = this.daysPastRect;
    let py = colTop + 24;
    if (!order.length) {
      c.add(this.scene.add.text(PX + 4, py + 4, '아직 지난 하루가 없다.', { fontFamily: FONT, fontSize: '12px', color: C_DIM }));
    }
    const end = Math.min(order.length, this.daysScroll + vis);
    for (let j = this.daysScroll; j < end; j++) {
      const { p, i } = order[j]!;
      this.drawDayRow(c, p, PX, py, pw - 10, () => this.cfg.onOpenDay?.(pages, i));
      py += RH;
    }
    if (order.length > vis) {
      const trackY = colTop + 24, trackH = vis * RH - 4;
      const g = this.scene.add.graphics();
      g.fillStyle(0x191b20, 1); g.fillRect(R - 4, trackY, 4, trackH);
      const th = Math.max(20, trackH * (vis / order.length));
      g.fillStyle(0x5b6578, 1); g.fillRect(R - 4, trackY + (trackH - th) * (this.daysScroll / Math.max(1, order.length - vis)), 4, th);
      c.add(g);
      c.add(this.scene.add.text(R, PANEL_H - 16, `${this.daysScroll + 1}–${end} / ${order.length}`, { fontFamily: FONT, fontSize: '9px', color: '#768094' }).setOrigin(1, 1));
    }
    enforceTextBounds(c, PANEL_W - 20, 'JournalPanel.days');
    applyScreenFixed(this);
  }

  /** 지난 하루 한 줄 — 날짜 · 이야기 번째 · 돈 변화 · 어획 수 */
  private drawDayRow(c: Phaser.GameObjects.Container, p: DayLedgerPage, x: number, y: number, w: number, onClick: () => void): void {
    const RH = JournalPanel.DAYS_ROW_H;
    const en = getLocale() === 'en';
    const g = this.scene.add.graphics();
    g.fillStyle(0x181b20, 0.6); g.fillRect(x, y, w, RH - 4);
    c.add(g);
    const ymd = p.openedYmd;
    const d = new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8))));
    const dows = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토'];
    const date = en ? `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${dows[d.getUTCDay()]})` : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${dows[d.getUTCDay()]})`;
    const net = p.coinsEnd - p.coinsStart;
    const money = net === 0 ? '±0원' : `${net > 0 ? '+' : '−'}${Math.abs(net).toLocaleString()}원`;
    const fish = p.catches.length;
    const rt = this.scene.add.text(x + w - 8, y + 9, money, {
      fontFamily: FONT, fontSize: '12px', color: net > 0 ? C_OK : net < 0 ? '#ff9b8a' : C_DIM, fontStyle: 'bold',
    }).setOrigin(1, 0);
    const dt = this.scene.add.text(x + 8, y + 3, date, { fontFamily: FONT, fontSize: '13px', color: C_TEXT });
    const sub = [p.storyDay !== undefined ? `이야기 ${p.storyDay + 1}번째` : '', fish > 0 ? `어획 ${fish}` : '', p.closedBy === 'sleep' ? '잠으로 마침' : '새벽 4시를 넘김']
      .filter(Boolean).join(' · ');
    const st = this.scene.add.text(x + 8, y + 19, sub, { fontFamily: FONT, fontSize: '10px', color: C_DIM });
    clampTextWidth(dt, w - rt.width - 28);
    clampTextWidth(st, w - rt.width - 28);
    const hit = this.scene.add.rectangle(x + w / 2, y + (RH - 4) / 2, w, RH - 4, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => { g.clear(); g.fillStyle(0x2f343e, 0.9); g.fillRect(x, y, w, RH - 4); });
    hit.on('pointerout', () => { g.clear(); g.fillStyle(0x181b20, 0.6); g.fillRect(x, y, w, RH - 4); });
    hit.on('pointerdown', () => { onClick(); restoreHandCursor(this.scene); });
    c.add([rt, dt, st, hit]);
  }

  /** 「나날」 첫 열기 가이드 — 이야기 번째 · 앞으로 · 지난 하루 */
  /** 253차 — 「수첩」 처음 열 때 */
  private buildNotesTour(): TourOptions | null {
    if (!this.notesListRect) return null;
    const list = (): Phaser.Geom.Rectangle | null => {
      const x = this.notesListRect;
      return x ? this.localRect(x.x, x.y, x.width, x.height) : null;
    };
    return {
      id: 'journal_notes',
      anchor: () => list(),
      alive: () => this.active && !!this.scene && this.tab === 'notes',
      steps: [
        { text: '사람들에게 물어 알게 된 사람 · 곳 · 물건 · 낱말 · 단서가 여기 모인다. 하나를 고르면 누가 무엇이라고 했는지 다시 볼 수 있다.', target: () => list() },
      ],
    };
  }

  private buildDaysTour(): TourOptions {
    const r = (k: 'head' | 'ahead' | 'past'): Phaser.Geom.Rectangle | null => {
      const x = this.daysRects[k];
      return x ? this.localRect(x.x, x.y, x.width, x.height) : null;
    };
    let anchor: () => Phaser.Geom.Rectangle | null = () => r('past');
    return {
      id: 'journal_days',
      anchor: () => anchor(),
      alive: () => this.active && !!this.scene && this.tab === 'days',
      steps: [
        { text: '침대에서 다 자고 일어날 때마다 이야기가 한 번씩 넘어간다. 달력 날짜와는 따로 센다.', target: () => r('head'), onEnter: () => { anchor = () => r('past'); } },
        { text: '기한이나 납부처럼 정해진 때가 있는 일이 여기 모인다. 「잠 N번 남음」은 그때까지 남은 잠의 횟수다.', target: () => r('ahead'), onEnter: () => { anchor = () => r('past'); } },
        { text: '지난 하루를 누르면 그날의 결산을 다시 펼쳐 볼 수 있다.', target: () => r('past'), onEnter: () => { anchor = () => r('ahead'); } },
      ],
    };
  }

  // ═══════════ 이야기 (챕터 체인) ═══════════
  private chainC?: Phaser.GameObjects.Container;

  /**
   * 챕터 하나 = **세로 체인 하나** (사용자 지정 — 타르코프 챕터 화면).
   *
   * 진행 레일(283차 — 옛 붉은 점선 + ▼)을 따라 체크박스 행이 내려오고, **지금 자리**에 금빛 고리가 선다(`drawProgressRail`).
   * ⚠ R2 — 미래 목표는 그리지 않는다. 지나온 것과 **지금 하나**까지다.
   */
  private renderChain(): void {
    this.chainC?.destroy();
    const c = this.scene.add.container(0, 0);
    this.chainC = c; this.add(c);
    const top = this.contentTop + 26;

    const ch = StoryStore.currentChapter();
    const def = STORY_CHAPTERS.find((x) => x.chapter === ch);
    const bx = LIST_X + 8;
    const bw = PANEL_W - bx - 20;

    // 챕터 배너
    const g = this.scene.add.graphics();
    g.fillStyle(0x21242b, 0.95); g.fillRect(bx, top + 8, bw, 56);
    g.lineStyle(1, 0x5a6477, 1); g.strokeRect(bx, top + 8, bw, 56);
    g.fillStyle(0xd8b25f, 1); g.fillRect(bx, top + 8, 4, 56);
    c.add(g);
    const eyebrow = this.scene.add.text(bx + 16, top + 22, '제 ' + ch + ' 장', {
      fontFamily: FONT, fontSize: '10px', color: '#7A8396',
    }).setOrigin(0, 0.5);
    const title = this.scene.add.text(bx + 16, top + 42, def?.titleKo ?? '', {
      fontFamily: FONT, fontSize: '18px', color: C_TEXT, fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    clampTextWidth(title, bw - 140);
    const badge = this.scene.add.text(bx + bw - 16, top + 32, '진행 중', {
      fontFamily: FONT, fontSize: '11px', color: '#0b1620', fontStyle: 'bold',
      backgroundColor: '#d8b25f', padding: { x: 8, y: 3 },
    }).setOrigin(1, 0.5);
    c.add([eyebrow, title, badge]);

    // 1인칭 한 줄 — 지금 어디에 서 있는지
    const chain = this.chainRows(ch);
    const cur = chain.find((r) => !r.done);
    const lead = cur ? (narrativeOf(cur.q.id)?.intro ?? cur.q.descKo) : '이 장에서 할 일은 다 했다.';
    const quote = this.scene.add.text(bx + 4, top + 76, lead, {
      fontFamily: FONT, fontSize: '12px', color: '#d6c9a8', fontStyle: 'italic',
      lineSpacing: 4, wordWrap: { width: bw - 8, useAdvancedWrap: true },
    });
    c.add(quote);

    let y = top + 76 + quote.height + 16;
    const hd = this.scene.add.text(bx + 4, y, '목표', { fontFamily: FONT, fontSize: '12px', color: '#7A8396' });
    c.add(hd); y += hd.height + 8;

    // 283차 — 진행 레일(사용자 「삼각형과 점선을 합친 도형 … 좀 더 세련된 도형으로」 — 옛 붉은 점선 + ▼).
    //   지나온 칸 = 청록 실선 + 작은 점(체크 칸과 같은 색) · 지금 칸 = 금빛 고리(장 배너 색 · 숨 쉬듯 빛남) ·
    //   그 아래는 레일이 흐려지며 끝난다(앞일은 그리지 않는다 — R2).
    const spineX = bx + 12;
    const nodes: { y: number; done: boolean; cur: boolean }[] = [];
    const doneCount = chain.filter((x) => x.done).length;

    let drawn = 0;
    for (const r of chain) {
      if (y + 26 > PANEL_H - this.contentTop - 12) break;
      // 체크박스
      const box = this.scene.add.graphics();
      box.fillStyle(r.done ? 0x14352c : 0x181b20, 1); box.fillRect(spineX + 14, y + 2, 13, 13);
      box.lineStyle(1, r.done ? 0x52b788 : 0x5a6477, 1); box.strokeRect(spineX + 14, y + 2, 13, 13);
      if (r.done) {
        box.lineStyle(2, 0xd8ffe8, 1);
        box.lineBetween(spineX + 17, y + 8, spineX + 20, y + 12);
        box.lineBetween(spineX + 20, y + 12, spineX + 25, y + 4);
      }
      c.add(box);
      const t = this.scene.add.text(spineX + 36, y + 9, r.label, {
        fontFamily: FONT, fontSize: '13px',
        color: r.done ? C_DIM : C_TEXT, fontStyle: r.done ? 'normal' : 'bold',
      }).setOrigin(0, 0.5);
      clampTextWidth(t, bw - 130);
      c.add(t);
      if (r.note) {
        const n = this.scene.add.text(spineX + 36, y + 24, r.note, {
          fontFamily: FONT, fontSize: '10px', color: '#6F798D',
        }).setOrigin(0, 0);
        clampTextWidth(n, bw - 130);
        c.add(n);
      }
      if (r.target > 1) {
        const p2 = this.scene.add.text(bx + bw - 8, y + 9, `${r.cur}/${r.target}`, {
          fontFamily: FONT, fontSize: '11px', color: C_DIM,
        }).setOrigin(1, 0.5);
        const bg = this.scene.add.graphics();
        const pw = 54, px = bx + bw - 8 - 44 - pw;
        bg.fillStyle(0x191b20, 1); bg.fillRect(px, y + 6, pw, 6);
        bg.fillStyle(0xffb26b, 1); bg.fillRect(px, y + 6, (pw * r.cur) / Math.max(1, r.target), 6);
        c.add([bg, p2]);
      }
      // 레일 마디 — 체크 칸 한가운데 높이(y + 2 + 13/2)
      nodes.push({ y: y + 8.5, done: r.done, cur: !r.done && drawn === doneCount });
      y += r.note ? 38 : 26;
      drawn++;
    }
    this.drawProgressRail(c, spineX, nodes, bx + bw - 4);

    const tail = this.scene.add.text(bx + 4, y + 10,
      '다음 할 일은 그 사람과 이야기해야 열립니다.', {
        fontFamily: FONT, fontSize: '11px', color: '#6F798D',
      });
    c.add(tail);

    enforceTextBounds(c, PANEL_W - 10, 'JournalPanel/chain');
    applyScreenFixed(this);
  }

  /**
   * 283차 — 목표 목록 옆 진행 레일. 마디(`nodes`)는 위에서부터 지나온 칸 · 지금 칸 순서다.
   *  - 마디 사이 = 2px 청록 실선(지나온 길)
   *  - 지나온 마디 = 어두운 테를 두른 청록 점 · 지금 마디 = 금빛 고리 + 가운데 점 + 숨 쉬는 후광
   *  - 지금 마디 아래 = 금빛 꼬리가 몇 칸에 걸쳐 흐려진다(다음 일이 남았다는 뜻만 — 앞일은 그리지 않는다)
   *  - 지금 할 일 줄 = 은은한 금빛 바탕(`right` = 줄 오른쪽 끝)
   */
  private drawProgressRail(c: Phaser.GameObjects.Container, x: number, nodes: { y: number; done: boolean; cur: boolean }[], right: number): void {
    if (!nodes.length) return;
    const RAIL = 0x2f9a72, DONE = 0x52b788, NOW = 0xd8b25f, HOLE = 0x181b20;
    const now0 = nodes.find((n) => n.cur);
    if (now0) {
      // 지금 할 일 줄 — 은은한 금빛 바탕(글 아래에 깔리게 컨테이너 맨 아래로)
      const band = this.scene.add.graphics();
      band.fillStyle(NOW, 0.07); band.fillRect(x + 10, now0.y - 11, right - x - 10, 22);
      band.lineStyle(1, NOW, 0.22); band.strokeRect(x + 10, now0.y - 11, right - x - 10, 22);
      c.addAt(band, 0);
    }
    const g = this.scene.add.graphics();
    g.fillStyle(RAIL, 0.9);
    for (let i = 0; i + 1 < nodes.length; i++) g.fillRect(x - 1, nodes[i].y, 2, nodes[i + 1].y - nodes[i].y);
    const now = nodes.find((n) => n.cur);
    if (now) {
      const steps = 6;
      for (let k = 0; k < steps; k++) {
        g.fillStyle(NOW, 0.5 * (1 - k / steps));
        g.fillRect(x - 1, now.y + 7 + k * 3, 2, 3);
      }
    }
    for (const n of nodes) {
      if (n.cur) continue;
      g.fillStyle(HOLE, 1); g.fillCircle(x, n.y, 5);
      g.fillStyle(n.done ? DONE : 0x5a6477, 1); g.fillCircle(x, n.y, 3);
    }
    c.add(g);
    if (!now) return;
    const halo = this.scene.add.graphics().setPosition(x, now.y);
    halo.fillStyle(NOW, 0.3); halo.fillCircle(0, 0, 9);
    const ring = this.scene.add.graphics();
    ring.fillStyle(HOLE, 1); ring.fillCircle(x, now.y, 6);
    ring.lineStyle(2, NOW, 1); ring.strokeCircle(x, now.y, 5);
    ring.fillStyle(NOW, 1); ring.fillCircle(x, now.y, 2);
    c.add([halo, ring]);
    this.scene.tweens.add({
      targets: halo, alpha: { from: 1, to: 0.2 }, scale: { from: 0.8, to: 1.2 },
      duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
    });
    halo.once('destroy', () => this.scene.tweens.killTweensOf(halo));
  }

  /**
   * 조행록 보기 (188차 — AG ④e). 「동명 조행록」 17장 중 **손이 닿은 장만** 펼친다(R2).
   *  - 지나온 장(챕터): 지금 장까지의 제목만. 다음 장 제목은 쓰지 않는다.
   *  - 조행록 장: 지표 어종을 잡았거나 그 지역 사람들의 이야기를 마친 장만 카드로 — 두 조건 중
   *    어느 쪽이 채워졌는지 체크 칸으로 보인다. 아무것도 시작하지 않은 장은 목록에 없다(제목도 숨김).
   */
  private renderLog(): void {
    this.chainC?.destroy();
    const c = this.scene.add.container(0, 0);
    this.chainC = c; this.add(c);
    const top = this.contentTop + 26;
    const bx = LIST_X + 8;
    const bw = PANEL_W - bx - 20;
    const states = StoryStore.journalPageStates();
    const filled = states.filter((st) => st.caught && st.arcDone).length;

    // 배너
    const g = this.scene.add.graphics();
    g.fillStyle(0x21242b, 0.95); g.fillRect(bx, top + 8, bw, 44);
    g.lineStyle(1, 0x5a6477, 1); g.strokeRect(bx, top + 8, bw, 44);
    g.fillStyle(0xd8b25f, 1); g.fillRect(bx, top + 8, 4, 44);
    const title = this.scene.add.text(bx + 16, top + 30, '동명 조행록', {
      fontFamily: FONT, fontSize: '17px', color: C_TEXT, fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    const cnt = this.scene.add.text(bx + bw - 16, top + 30, getLocale() === 'en'
      ? `${filled} / ${JOURNAL_PAGES.length} pages filled` : `${filled} / ${JOURNAL_PAGES.length} 장 채움`, {
      fontFamily: FONT, fontSize: '12px', color: C_GOLD,
    }).setOrigin(1, 0.5);
    c.add([g, title, cnt]);

    // 지나온 장 — 지금 장까지만
    let y = top + 64;
    const cur = StoryStore.currentChapter();
    const hd = this.scene.add.text(bx + 4, y, '지나온 장', { fontFamily: FONT, fontSize: '12px', color: '#7A8396' });
    c.add(hd); y += hd.height + 6;
    const chs = STORY_CHAPTERS.filter((d) => d.chapter <= cur);
    // 데이터에 영문이 있으므로 조립 문장은 로케일별로 만든다(합성 문자열은 사전을 비껴간다 — 131차)
    const en = getLocale() === 'en';
    const chLine = chs.map((d) => (en
      ? `Ch.${d.chapter} ${d.titleEn}${d.chapter === cur ? ' (now)' : ''}`
      : `제${d.chapter}장 ${d.titleKo}${d.chapter === cur ? ' (지금)' : ''}`)).join('   ·   ');
    const chT = this.scene.add.text(bx + 4, y, chLine, {
      fontFamily: FONT, fontSize: '12px', color: C_TEXT, lineSpacing: 4, wordWrap: { width: bw - 8, useAdvancedWrap: true },
    });
    c.add(chT); y += chT.height + 14;

    // 388차 — 아버지의 마지막 장(외출증에서 받은 뒤) — 아버지 글씨 한 장, 그다음 빈 장부터 내 기록
    if (StoryStore.isDone(FATHER_LAST_PAGE.questId)) {
      const lines = en ? FATHER_LAST_PAGE.linesEn : FATHER_LAST_PAGE.linesKo;
      const body = this.scene.add.text(bx + 18, y + 28, lines.join('\n'), {
        fontFamily: FONT, fontSize: '12px', color: '#3b3226', fontStyle: 'italic', lineSpacing: 5, wordWrap: { width: bw - 36, useAdvancedWrap: true },
      });
      const ph = body.height + 40;
      const pg = this.scene.add.graphics();
      pg.fillStyle(0xe8dcc0, 1); pg.fillRect(bx, y, bw, ph);
      pg.lineStyle(1, 0x9c8a66, 1); pg.strokeRect(bx, y, bw, ph);
      // 줄 친 종이
      pg.lineStyle(1, 0xcdbd98, 0.9);
      for (let ly = y + 40; ly < y + ph - 6; ly += 17) pg.lineBetween(bx + 12, ly + 3, bx + bw - 12, ly + 3);
      const ft = this.scene.add.text(bx + 14, y + 8, en ? FATHER_LAST_PAGE.titleEn : FATHER_LAST_PAGE.titleKo, {
        fontFamily: FONT, fontSize: '12px', color: '#6b5636', fontStyle: 'bold',
      });
      c.add([pg, ft, body]);
      y += ph + 14;
    }

    // 조행록 장 — 손이 닿은 것만 (2열 카드)
    const hd2 = this.scene.add.text(bx + 4, y, '채워 가는 장', { fontFamily: FONT, fontSize: '12px', color: '#7A8396' });
    c.add(hd2); y += hd2.height + 8;
    const open = states.filter((st) => st.caught || st.arcDone);
    if (open.length === 0) {
      const none = this.scene.add.text(bx + 4, y, '아직 한 장도 쓰지 못했다. 제철 고기를 잡고, 그 바다 사람들과 이야기를 끝내면 한 장이 채워진다.', {
        fontFamily: FONT, fontSize: '12px', color: '#d6c9a8', fontStyle: 'italic', wordWrap: { width: bw - 8, useAdvancedWrap: true },
      });
      c.add(none);
    }
    const cardH = 58;
    const bottom = PANEL_H - 16;
    // 388차 — 두 줄로 넘치면 세 줄로(아버지의 마지막 장이 위에 서면 17장이 2열에 다 들어가지 않는다)
    const ncol = y + Math.ceil(open.length / 2) * (cardH + 8) > bottom ? 3 : 2;
    const colW = Math.floor((bw - 12 * (ncol - 1)) / ncol);
    const speciesName = (id: string): string => {
      const o = ORACLE_FISH_DB.find((f) => f.speciesId === id);
      const f = FISH_DATABASE.find((x) => x.id === id);
      return en ? (o?.nameEn ?? f?.nameEn ?? '') : (o?.nameKo ?? f?.nameKo ?? '');
    };
    open.forEach((st, i) => {
      const def = JOURNAL_PAGES.find((pg) => pg.page === st.page);
      if (!def) return;
      const cx = bx + (i % ncol) * (colW + 12);
      const cy = y + Math.floor(i / ncol) * (cardH + 8);
      if (cy + cardH > bottom) return;   // 넘치는 카드는 그리지 않는다(17장 · 2열이면 들어간다)
      const full = st.caught && st.arcDone;
      const cg = this.scene.add.graphics();
      cg.fillStyle(full ? 0x14352c : 0x181b20, 0.95); cg.fillRect(cx, cy, colW, cardH);
      cg.lineStyle(1, full ? 0x52b788 : 0x474e5d, 1); cg.strokeRect(cx, cy, colW, cardH);
      c.add(cg);
      const head = this.scene.add.text(cx + 10, cy + 8, en ? `Page ${def.page} · ${def.labelEn}` : `${def.page}장 · ${def.labelKo}`, {
        fontFamily: FONT, fontSize: '13px', color: full ? C_OK : C_TEXT, fontStyle: 'bold',
      });
      clampTextWidth(head, colW - 20);
      const cond = (en
        ? [def.minCm ? `${def.minCm}cm+` : '', def.count && def.count > 1 ? `×${def.count}` : '']
        : [def.minCm ? `${def.minCm}cm 이상` : '', def.count && def.count > 1 ? `${def.count}마리` : '']).filter(Boolean).join(' · ');
      const sub = this.scene.add.text(cx + 10, cy + 27, `${speciesName(def.speciesId)}${cond ? ` (${cond})` : ''} — ${en ? def.howEn : def.howKo}`, {
        fontFamily: FONT, fontSize: '10px', color: C_DIM,
      });
      clampTextWidth(sub, colW - 20);
      c.add([head, sub]);
      // 두 조건 체크 칸 — 어획 / 인연(이야기 완주)
      let kx = cx + 10;
      for (const [ok, label] of [[st.caught, '잡았다'], [st.arcDone, '이야기를 마쳤다']] as const) {
        const box = this.scene.add.graphics();
        box.fillStyle(ok ? 0x1f5a3a : 0x22252c, 1); box.fillRect(kx, cy + 42, 10, 10);
        box.lineStyle(1, ok ? 0x52b788 : 0x474e5d, 1); box.strokeRect(kx, cy + 42, 10, 10);
        if (ok) { box.lineStyle(2, 0xd8ffe8, 1); box.lineBetween(kx + 2, cy + 47, kx + 4, cy + 50); box.lineBetween(kx + 4, cy + 50, kx + 8, cy + 44); }
        const lt = this.scene.add.text(kx + 14, cy + 47, label, {
          fontFamily: FONT, fontSize: '10px', color: ok ? C_TEXT : C_DIM,
        }).setOrigin(0, 0.5);
        c.add([box, lt]);
        kx += 14 + lt.width + 16;
      }
    });

    enforceTextBounds(c, PANEL_W - 10, 'JournalPanel/log');
    applyScreenFixed(this);
  }

  /**
   * 체인 행 — 이 챕터에서 **지나온 목표 + 지금 하나**.
   * 완료한 임무의 목표는 모두, 진행 중 임무는 완료분 + 다음 하나, 그 뒤는 그리지 않는다.
   */
  private chainRows(ch: number): { q: StoryQuestDef; label: string; note?: string; done: boolean; cur: number; target: number }[] {
    const out: { q: StoryQuestDef; label: string; note?: string; done: boolean; cur: number; target: number }[] = [];
    const qs = STORY_QUESTS.filter((q) => q.chapter === ch);
    for (const q of qs) {
      const st = StoryStore.status(q);
      if (st === 'locked' || st === 'declined' || st === 'failed') continue;
      const n = narrativeOf(q.id);
      let stop = false;
      q.objectives.forEach((o, i) => {
        if (stop || StoryStore.isClosingObjective(q, i)) return;   // 385 — 끝내는 대본이 흡수한 「보고」 줄은 감춘다
        const done = StoryStore.objectiveDone(q, i);
        const tgt = StoryStore.objectiveTarget(o);
        const cur = Math.min(tgt, o.actionKey
          ? StoryStore.actionStep(q.id, i)
          : (StoryStore.progress(q.id)?.obj[i] ?? 0));
        out.push({ q, label: n?.objectives?.[i] ?? o.labelKo, note: i === 0 ? q.titleKo : undefined, done, cur, target: tgt });
        if (!done) stop = true;    // 미래 목표는 열지 않는다 (R2)
      });
      if (stop) break;
      if (st !== 'done') break;
    }
    return out;
  }

  // ═══════════ 상세 ═══════════
  private renderDetail(): void {
    this.detC?.destroy();
    this.narrMask?.destroy(); this.narrMask = undefined;
    this.narrRect = null;
    const c = this.scene.add.container(0, 0);
    this.detC = c; this.add(c);
    const top = this.contentTop + 26;

    const row = this.rows.find((r) => r.q.id === this.selId);
    if (!row) { applyScreenFixed(this); return; }
    const { q, st, pct } = row;
    const locked = st === 'locked' || st === 'declined';

    // 상단 바 — 임무명 · 지역 · 상태
    const title = this.scene.add.text(DET_X + 4, top + 16, locked ? '???' : `[${q.titleKo}]`, {
      fontFamily: FONT, fontSize: '16px', color: locked ? C_LOCK : C_GOLD, fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    clampTextWidth(title, DET_W - 190);
    const lab = this.stateLabel(st);
    const meta = this.scene.add.text(DET_X + DET_W - 4, top + 16,
      locked ? lab.ko : `${REGION_LABEL[q.region] ?? q.region}  ·  ${lab.ko}  ·  ${pct}%`, {
        fontFamily: FONT, fontSize: '12px', color: lab.color,
      }).setOrigin(1, 0.5);
    c.add([title, meta]);
    const hr = this.scene.add.graphics();
    hr.lineStyle(1, 0x333843, 1); hr.lineBetween(DET_X, top + 30, DET_X + DET_W, top + 30);
    c.add(hr);
    // 165차 — 고정 조작은 목록 첫 칸(고정 체크)이 전담한다. 여기서는 상태만 알린다.
    const pinChip = st === 'active' && StoryStore.isPinned(q.id);
    if (pinChip) {
      // 188차 — 설명 꼬리(「— 「지금 할 일」에 표시」) 삭제. 무엇이 되는지는 체험 가이드가 가르친다.
      const chip = this.scene.add.text(DET_X + DET_W - 4, top + 42, '고정됨', {
        fontFamily: FONT, fontSize: '11px', color: '#7fe0b0',
      }).setOrigin(1, 0.5);
      clampTextWidth(chip, DET_W - 20);
      c.add(chip);
    }

    if (locked) {
      const t = this.scene.add.text(DET_X + DET_W / 2, top + 110,
        '아직 받지 않은 의뢰입니다.\n조건이 갖춰지면 그 사람이 먼저 말을 걸어 옵니다.', {
          fontFamily: FONT, fontSize: '12px', color: C_DIM, align: 'center', lineSpacing: 6,
        }).setOrigin(0.5, 0);
      c.add(t);
      enforceTextBounds(c, PANEL_W - 10, 'JournalPanel');
      applyScreenFixed(this);
      return;
    }

    // ── 초상 + 나레이션 ──
    // 고정 칩이 붙으면 그만큼 아래로 흐른다(고정 y 금지 — ui-panel 규칙)
    const py = top + (pinChip ? 58 : 44);
    const FACE = 6;                     // 16px 아트 × 6 = 96
    const faceW = 16 * FACE;
    const npc = q.giver ? getStoryNpc(q.giver) : undefined;
    {
      // 177차 — 발주자가 없으면 주인공 얼굴. 초상 칸을 비워 두지 않는다.
      const g = this.scene.add.graphics();
      g.fillStyle(0x21242b, 1); g.fillRect(DET_X + 4, py, faceW, faceW);
      g.lineStyle(1, 0x5a6477, 1); g.strokeRect(DET_X + 4, py, faceW, faceW);
      c.add(g);
      const key = ensureFacePortrait(this.scene, q.giver ? characterOf(q.giver) : characterLook(), FACE, q.giver || 'player');   // 283차 — 빈 의뢰인 = 주인공
      c.add(this.scene.add.image(DET_X + 4, py, key).setOrigin(0, 0).setDisplaySize(faceW, faceW));   // 267차 — 그림 초상(192px)도 칸에 맞춘다
      const nm = this.scene.add.text(DET_X + 4 + faceW / 2, py + faceW + 4,
        q.giver ? (npc?.nameKo ?? '') : (GameState.player.nickname || '나'), {
        fontFamily: FONT, fontSize: '11px', color: C_TEXT,
      }).setOrigin(0.5, 0);
      clampTextWidth(nm, faceW);
      c.add(nm);
    }

    const nx = DET_X + 4 + faceW + 12;
    const nw = DET_X + DET_W - 4 - nx;
    const nh = faceW + 22;
    this.buildNarration(c, q, nx, py, nw, nh);

    // ── 목표 ──
    let y = py + nh + 14;
    const oh = this.scene.add.text(DET_X + 4, y, '목표', { fontFamily: FONT, fontSize: '12px', color: '#7A8396' });
    c.add(oh);
    // 152차 — 클리어 난이도. "무엇을 실제로 해야 하는가"를 목표 바로 위에서 알려 준다.
    const diff = questDifficulty(q);
    const dTxt = diff.actionsKo.length ? `${diff.labelKo} · ${diff.actionsKo.join(' · ')}` : diff.labelKo;
    const dt = this.scene.add.text(DET_X + DET_W - 4, y + oh.height / 2, dTxt, {
      fontFamily: FONT, fontSize: '11px', color: DIFF_COLOR[diff.tier],
    }).setOrigin(1, 0.5);
    clampTextWidth(dt, DET_W - 70);
    c.add(dt);
    y += oh.height + 6;
    // 188차 — 순서형(M1-01 프롤로그 17목표)은 길어서 패널 아래로 넘친다. 앞서 마친 것은 한 줄로 접고
    //   (최근 2개만 남김) 아직 닿지 않은 뒤 목표는 열지 않는다(R2 — 챕터 뷰와 같은 규칙).
    let shown = q.objectives.map((_o, i) => i);
    if (q.ordered) {
      const first = q.objectives.findIndex((_o, k) => !StoryStore.objectiveDone(q, k));
      const cur = first < 0 ? q.objectives.length - 1 : first;
      const folded = Math.max(0, cur - 2);
      shown = shown.filter((i) => i >= folded && i <= cur);
      if (folded > 0) {
        const g0 = this.scene.add.graphics();
        g0.fillStyle(0x14352c, 0.92); g0.fillRect(DET_X + 4, y, DET_W - 8, 24);
        g0.lineStyle(1, 0x2f7a5c, 1); g0.strokeRect(DET_X + 4, y, DET_W - 8, 24);
        c.add(g0);
        c.add(this.scene.add.text(DET_X + 16, y + 12, `앞의 일 ${folded}가지를 마쳤다`, {
          fontFamily: FONT, fontSize: '11px', color: C_OK,
        }).setOrigin(0, 0.5));
        y += 28;
      }
    }
    q.objectives.forEach((o, i) => {
      if (!shown.includes(i) || StoryStore.isClosingObjective(q, i)) return;   // 385 — 끝내는 대본이 흡수한 「보고」 줄
      const done = StoryStore.objectiveDone(q, i);
      const tgt = StoryStore.objectiveTarget(o);
      const cur = Math.min(tgt, o.actionKey
        ? StoryStore.actionStep(q.id, i)
        : (StoryStore.progress(q.id)?.obj[i] ?? 0));
      const g = this.scene.add.graphics();
      g.fillStyle(done ? 0x14352c : 0x22252c, 0.92);
      g.fillRect(DET_X + 4, y, DET_W - 8, 30);
      g.lineStyle(1, done ? 0x2f7a5c : 0x383e4b, 1);
      g.strokeRect(DET_X + 4, y, DET_W - 8, 30);
      c.add(g);
      const label = narrativeOf(q.id)?.objectives?.[i] ?? o.labelKo;
      // 155차 — 진행 중인 첫 목표에는 **조작법 한 줄**을 붙인다(테스터: "얼음을 어떻게 운반해야 하는지 모르겠다")
      const showHow = !done && StoryStore.status(q) === 'active' && q.objectives.findIndex((_x, k) => !StoryStore.objectiveDone(q, k)) === i;
      const rowH = showHow ? 46 : 30;
      if (showHow) { g.clear(); g.fillStyle(0x22252c, 0.92); g.fillRect(DET_X + 4, y, DET_W - 8, rowH); g.lineStyle(1, 0x5a6477, 1); g.strokeRect(DET_X + 4, y, DET_W - 8, rowH); }
      const t = this.scene.add.text(DET_X + 16, y + 15, label, {
        fontFamily: FONT, fontSize: '12px', color: done ? C_OK : C_TEXT,
      }).setOrigin(0, 0.5);
      clampTextWidth(t, DET_W - 110);
      c.add(t);
      if (showHow) {
        // 235차 — 행동 목표는 지금 단계의 출처가 방법을 정한다(현장 지점 · 의뢰인 · 창)
        const howKo = actionStepGuide(q, i, JOURNAL_GUIDE_NAMES.npcName)?.howToKo ?? objectiveHowToKo(q, o, JOURNAL_GUIDE_NAMES);
        const how = this.scene.add.text(DET_X + 16, y + 30, `방법 · ${howKo}`, {
          fontFamily: FONT, fontSize: '10px', color: '#B1B7C2',
        }).setOrigin(0, 0);
        clampTextWidth(how, DET_W - 30);
        c.add(how);
      }
      if (o.actionKey || tgt > 1) {
        const p2 = this.scene.add.text(DET_X + DET_W - 34, y + 15,
          `${cur}/${tgt}${o.actionKey && done ? ' (준비 완료!)' : ''}`, {
          fontFamily: FONT, fontSize: '11px', color: C_DIM,
        }).setOrigin(1, 0.5);
        c.add(p2);
      }
      if (done) {
        const ck = this.scene.add.graphics();
        ck.lineStyle(2, 0x7fe0b0, 1);
        ck.lineBetween(DET_X + DET_W - 24, y + 15, DET_X + DET_W - 19, y + 20);
        ck.lineBetween(DET_X + DET_W - 19, y + 20, DET_X + DET_W - 12, y + 9);
        c.add(ck);
      }
      y += rowH + 4;
    });

    // ── 보상 (완료 후에만 전부 드러난다 — 141차 규칙) ──
    y += 6;
    const rh = this.scene.add.text(DET_X + 4, y, '보상', { fontFamily: FONT, fontSize: '12px', color: '#7A8396' });
    c.add(rh); y += rh.height + 6;
    this.drawRewards(c, q, st, y);

    enforceTextBounds(c, PANEL_W - 10, 'JournalPanel');
    applyScreenFixed(this);
  }

  /**
   * 브리핑 나레이션 — **박스 자체 스크롤**(사용자 지시).
   * R4: 정의문 요약(descKo)이 아니라 NPC의 말 + 내가 받아들인 것.
   */
  private buildNarration(
    c: Phaser.GameObjects.Container, q: StoryQuestDef, x: number, y: number, w: number, h: number,
  ): void {
    const g = this.scene.add.graphics();
    g.fillStyle(0x0f1115, 0.8); g.fillRect(x, y, w, h);
    g.lineStyle(1, 0x383e4b, 1); g.strokeRect(x, y, w, h);
    c.add(g);

    const n = narrativeOf(q.id);
    const st = StoryStore.status(q);
    const parts: string[] = [];
    // 274차 — 대화창에서 뺀 배경 나레이션(받는 자리 서두 · 맺음)은 여기서 읽는다.
    //  말(따옴표)과 나레이션(따옴표 없음)을 가른다 — 맺음은 나레이션이라 따옴표를 씌우지 않는다.
    if (n?.intro) parts.push(n.intro);
    // 286차 — 대본 장면의 요약: 지나온 장면 · 고른 말마다 한두 문장(대화창에서 주고받은 것을 1인칭으로 되짚는다)
    for (const note of StoryStore.talkNotes(q.id)) parts.push(note.ko);
    if (st === 'failed') {
      parts.push('(결국 거절했다. 그 일은 여기서 내 손을 떠났다.)');
    } else if (st === 'done') {
      if (n?.done) parts.push(`"${n.done}"`);
      if (n?.epilogue) parts.push(n.epilogue);
    } else {
      // 287차 — 진행 중에도 맡긴 말(`offer`)을 둔다 — 옛 진행 중 한 줄(`progress`)은 자문자답이라 지웠고,
      //  무엇이 얼마나 남았는지는 아래 목표 바가 보여 준다(대화창에서 뺀 진행 나레이션은 일지가 맡는다 — 사용자 지시)
      if (n?.offer) parts.push(`"${n.offer}"`);
    }
    // 254차 — 이 편이 이야기의 결말을 정한 편이면 다다른 결말(제목 · 한두 문장)
    if (st === 'done') {
      const arcId = endingArcOfQuest(q.id);
      const e = arcId ? StoryStore.endingOf(arcId) : undefined;
      if (e) parts.push(`결말 — 「${e.titleKo}」`, e.summaryKo);
    }
    if (parts.length === 0) parts.push(q.descKo);
    const note = StoryStore.offerNoteKo(q);
    if (note) parts.push(note);

    const inner = this.scene.add.container(0, 0);
    this.narrC = inner;
    c.add(inner);
    const t = this.scene.add.text(x + 10, y + 8, parts.join('\n\n'), {
      fontFamily: FONT, fontSize: '13px', color: '#d6c9a8', lineSpacing: 5,
      wordWrap: { width: w - 28, useAdvancedWrap: true },
    });
    inner.add(t);

    const maskG = this.scene.make.graphics({}, false).setScrollFactor(0);
    this.narrMask = maskG;
    inner.setMask(maskG.createGeometryMask());
    this.narrRect = new Phaser.Geom.Rectangle(x, y, w, h);
    this.narrMax = Math.max(0, t.height + 16 - h);
    this.lastX = NaN;
    this.syncNarrMask();
    this.applyNarrScroll();

    // 스크롤바 — 넘칠 때만
    if (this.narrMax > 0) {
      const bar = this.scene.add.graphics();
      this.narrBar = bar;
      c.add(bar);
      this.paintNarrBar();
      const hit = this.scene.add.rectangle(x + w - 7, y + h / 2, 12, h, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
        const rel = Phaser.Math.Clamp((p.y - this.y - y) / h, 0, 1);
        this.narrScroll = Math.round(rel * this.narrMax);
        this.applyNarrScroll();
      });
      c.add(hit);
    }
  }

  private narrBar?: Phaser.GameObjects.Graphics;

  private paintNarrBar(): void {
    const g = this.narrBar; const r = this.narrRect;
    if (!g || !r || this.narrMax <= 0) return;
    g.clear();
    const bx = r.x + r.width - 8;
    g.fillStyle(0x191b20, 1); g.fillRect(bx, r.y + 2, 5, r.height - 4);
    const th = Math.max(20, (r.height - 4) * (r.height / (r.height + this.narrMax)));
    const ty = r.y + 2 + (r.height - 4 - th) * (this.narrScroll / this.narrMax);
    g.fillStyle(0x5b6578, 1); g.fillRect(bx, ty, 5, th);
  }

  private applyNarrScroll(): void {
    this.narrC?.setY(-this.narrScroll);
    this.paintNarrBar();
  }

  private syncNarrMask(): void {
    const g = this.narrMask; const r = this.narrRect;
    if (!g || !r) return;
    this.lastX = this.x; this.lastY = this.y;
    g.clear(); g.fillStyle(0xffffff, 1);
    g.fillRect(this.x + r.x + 1, this.y + r.y + 1, r.width - 2, r.height - 2);
  }

  /** 보상 카드 — 아이콘 + 라벨 + 값. 줄바꿈으로 흐른다 */
  private drawRewards(c: Phaser.GameObjects.Container, q: StoryQuestDef, st: string, y0: number): void {
    // 286차 — 물건 보상은 그 물건의 그림(옛 「가방」 16px 공용 그림 대신) · 나머지는 그린 보상 아이콘(`rw_*` — Gemini)
    const cards: { icon: string; label: string; value: string; itemId?: string }[] = [];
    cards.push({ icon: 'rw_xp', label: '경험치', value: `+${q.xp.toLocaleString()}` });
    const r = q.rewards;
    if (r?.coins) cards.push({ icon: 'rw_coin', label: '재화', value: `${r.coins.toLocaleString()}원` });
    for (const it of r?.items ?? []) {
      cards.push({ icon: 'it_backpack', itemId: it.id, label: questRewardItemName(it.id) ?? it.id, value: it.qty > 1 ? `x${it.qty}` : (it.bound ? '귀속' : '') });
    }
    for (const lic of r?.licenses ?? []) {
      cards.push({ icon: 'rw_license', label: getLicenseByType(lic)?.nameKo ?? String(lic), value: '자격' });
    }
    for (const sk of r?.skillUnlocks ?? []) {
      if (getSkillById(sk)?.pendingSystem) continue;   // 222차 — 아직 배울 수 없는 스킬은 보상으로 내세우지 않는다
      cards.push({ icon: 'rw_skill', label: getSkillById(sk)?.nameKo ?? sk, value: '기술' });
    }
    if (r?.shopUnlocks?.length) {
      cards.push({ icon: 'rw_shop', label: '상점 품목', value: `${r.shopUnlocks.length}종` });
    }
    if (q.reputation?.sea) cards.push({ icon: 'rw_rep', label: '바다 평판', value: `${q.reputation.sea > 0 ? '+' : ''}${q.reputation.sea}` });

    // 완료 전에는 해금형 보상을 감춘다(141차 — 보상은 고른 뒤에만 드러난다)
    const hide = st !== 'done';
    const CW = (DET_W - 8 - 8) / 3, CH = 42;
    let i = 0;
    for (const card of cards) {
      const col = i % 3, rowI = Math.floor(i / 3);
      if (y0 + rowI * (CH + 6) + CH > PANEL_H - this.contentTop - 4) break;
      const x = DET_X + 4 + col * (CW + 4);
      const y = y0 + rowI * (CH + 6);
      const g = this.scene.add.graphics();
      g.fillStyle(0x22252c, 0.92); g.fillRect(x, y, CW, CH);
      g.lineStyle(1, 0x383e4b, 1); g.strokeRect(x, y, CW, CH);
      c.add(g);
      const secret = hide && card.label !== '경험치' && card.label !== '재화';
      // 286차 — 18px(16px 손그림을 비정수로 늘림) → 32px 그린 아이콘 · 물건은 그 물건 그림
      const tpl = card.itemId && !secret ? buildItemWikiCatalog().find((w) => w.id === card.itemId)?.tpl : undefined;
      const ic = tpl ? createItemIcon(this.scene, x + 21, y + CH / 2, { id: tpl.id, icon: tpl.icon, iconTexture: tpl.iconTexture, name: tpl.name }, 32)
        : addPixelIcon(this.scene, card.icon, x + 21, y + CH / 2, 32);
      if (ic) { ic.setAlpha(secret ? 0.3 : 1); c.add(ic); }
      const lt = this.scene.add.text(x + 42, y + 13, secret ? '???' : card.label, {
        fontFamily: FONT, fontSize: '11px', color: secret ? C_LOCK : C_TEXT,
      }).setOrigin(0, 0.5);
      clampTextWidth(lt, CW - 48);
      const vt = this.scene.add.text(x + 42, y + 29, secret ? '' : card.value, {
        fontFamily: FONT, fontSize: '11px', color: C_GOLD,
      }).setOrigin(0, 0.5);
      clampTextWidth(vt, CW - 48);
      c.add([lt, vt]);
      i++;
    }
  }
}
