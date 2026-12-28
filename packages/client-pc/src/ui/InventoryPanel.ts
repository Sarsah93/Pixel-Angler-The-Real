/**
 * @file InventoryPanel.ts
 * @description 인벤토리 팝업 패널 (I 키 토글, 드래그 이동 가능)
 *
 * 구성:
 *  - 상단 카테고리 탭: 장비 / 소모품 / 음식 / 낚시용품 / 기타 (탭별 독립 소켓 공간)
 *  - 그리드는 **윈도우드 스크롤**(148차) — 보이는 행만 생성 + 휠 + 스크롤바 + `n–m / N행` 표기.
 *    Phaser 마스크는 입력을 클립하지 않아 스크롤아웃된 셀의 팬텀 히트가 남는다(54차 ShopPanel 전례).
 *  - 용량(가방)을 벗어난 칸에 아이템이 남아 있으면 **'잠긴 칸'으로 그려 꺼낼 수 있게** 한다.
 *  - 아이템 드래그 앤 드랍으로 소켓 간 위치 이동 (대상 소켓 점유 시 교환)
 *  - 아이템 우클릭 → 액션 메뉴 (상세보기 / 사용하기(음식·소모품, 녹색) /
 *    착용·해제 / 채비하기(낚싯대) / 퀵슬롯 등록(1~8 키 지정) / 전환하기 /
 *    버리기·완전제거(빨간색 + "정말 버리시겠습니까?" 확인창))
 *  - 최하단: 보유 재화(원화) 표시
 *
 * 추후 계획: 낚싯대 채비 모딩(소켓별 부품 선택) 뷰 정식 연동, 음식 효과 적용.
 */

import Phaser from 'phaser';
import { fishRarity, carryWeightText, type EncumbranceStage } from '@tra/core';
import { dishEffectsOf } from '../data/DishEffects.js';   // 404차
import { GameState } from '../store/GameState.js';
import { cv, cvCss, drawBlockedX, shapeCuesOn } from './ColorAssist.js';
import { LIVE_NET_KIND } from '../data/ShopCatalog.js';
import { bagToWell, liveItemToCatch, liveTargets } from '../store/CatchTransfer.js';   // 410
import {
  InventoryStore, InvCategory, InvItem, InvItemTemplate,
  CATEGORY_LABEL,  CONDITION_COLOR, refreshCondition,
  CONDITION_NEXT, conditionRemainMs, formatDhms, plateWipProgress,
 isBundlePack, condLabel } from '../store/InventoryStore.js';
import { DraggablePanel, applyScreenFixed, restoreHandCursor } from './DraggablePanel.js';
import { ConfirmDialog, QuantityDialog } from './Dialogs.js';
import { createItemIcon } from './ItemIcon.js';
import { paintBrackets, paintInsetSlot } from './HudPanelStyle.js';
import { UI, UI_TEXT } from './UiTheme.js';
import { drawTrendIcon, TREND_ICON_PX } from './MarketTrendIcon.js';
import { MarketStore, isMarketFish } from '../store/MarketStore.js';
import { setSlotLabel, SLOT_LABEL_PX } from './SlotLabel.js';
import { addPixelIcon } from './PixelIcon.js';
import { specialtyTagOf, specialtyDisplayName } from '../data/SpecialtyTag.js';
import { GEAR_FAULTS, TUNING, rawEatStatus, packOfLoose, isProducePack, biteNutrition, restoreFromNutrition, FARM_PACK_CONTAINER,
  bagsOfLoose, isProduceBag, FARM_BAG_CONTAINER, oilBottleDef } from '@tra/core';
import { FLOWER_SUB, BOUQUET_STEMS } from '../data/FlowerItems.js';   // 356 C
import { PRODUCE_SUB, PIECE_SUB, SEED_SUB, FARM_SUB, looseCountKo, cropItemTemplate } from '../data/CropItems.js';
import { gramsText } from './QtyLabel.js';
import { playEatSfx } from '../audio/Sfx.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { GuideTour, maybeStartTour, tourSeen, type TourOptions } from './GuideTour.js';
import { inventorySortCompare, inventoryWeightCompare } from '../store/InventorySort.js';
import { openContextMenu as openMenu, contextMenuRectOf, MENU_DEPTH_OVER_PANELS } from './ContextMenu.js';
import { prologueProtects, PROLOGUE_PROTECT_MSG } from '../store/Prologue.js';
import { itemKeepReason } from '../store/ItemKeepGuard.js';
import { CraftingStore } from '../store/CraftingStore.js';
import { FarmStore } from '../store/FarmStore.js';
import { playSfx } from '../audio/SfxBank.js';
import { qtyBadge, qtyWord } from './QtyLabel.js';

/** 190차 — 식탁 식사 보너스 (허기 회복량의 25% 추가) */
const TABLE_MEAL_BONUS = 0.25;
const TABS: InvCategory[] = ['gear', 'consumable', 'food', 'tackle', 'quest', 'etc'];

/** 335차 — 탭 아래 종류 색 띠(장비 강철 · 소모품 초록 · 음식 주황 · 낚시용품 파랑 · 퀘스트 황동 · 기타 회색) */
const TAB_BAR: Record<InvCategory, number> = {
  gear: 0x9aa7b8, consumable: 0x52b788, food: 0xe07a5f, tackle: 0x4ea8de, lure: 0x4ea8de, quest: 0xe5a93b, etc: 0x7d8594,
};

/** 324차 — 과적 단계 색(가벼움 흰 · 무거움 노랑 · 매우 무거움 주황 · 움직일 수 없음 빨강) */
export const ENCUMBRANCE_COLOR: Record<EncumbranceStage, string> = { 1: '#F0ECE1', 2: '#ffd257', 3: '#ff9a3c', 4: '#ff5a4a' };

const PANEL_W = 440;
const PANEL_H = 596;
const GRID_COLS = 5;
const SLOT = 66;
const SLOT_GAP = 7;
const DRAG_THRESHOLD = 6;
/**
 * 그리드 뷰포트 하단 (148차) — 135차에 6행이 들어가던 그 자리(패널 상단 기준 504px)를 그대로 쓴다.
 * 이 아래로는 **한 칸도 그리지 않고** 스크롤로 접근한다(AGENTS §4 오버플로/스크롤).
 * 아래 13px은 선택 요약(statusText, 최대 2줄 → 상단 517)과의 여백이다.
 */
const GRID_VP_BOTTOM = PANEL_H - 92;
/** 스크롤바 트랙 x — 그리드 우측 끝(399) 바깥 */
const BAR_X = PANEL_W - 20;
/** 드래그 중 뷰포트 가장자리 자동 스크롤 — 판정 띠 높이 / 최소 간격 */
const AUTOSCROLL_BAND = 26;
const AUTOSCROLL_MS = 220;

/**
 * 그리드 밖 드랍 라우팅 결과 — `inventory-drop` 이벤트로 전달된다.
 * 수신자(장비창 등)가 처리하면 handled=true로 표시하고, 안내 문구를 message에 담는다.
 * (인벤토리는 수신자를 알 필요가 없다 — 씬 이벤트로 느슨하게 연결)
 */
export interface InvDropResult {
  handled: boolean;
  message?: string;
}

export interface InventoryPanelCallbacks {
  onClose: () => void;
  /** 상세보기 액션 */
  onOpenDetail: (item: InvItem) => void;
  /** 낚싯대 '채비하기' 액션 → Utilization 창 채비 탭 */
  onOpenTackle: () => void;
}

/** 미완성 접시에 보관된 접시(식기)를 인벤토리 템플릿 형태로 되돌린다 (qty/slot 제거) */
function plateTemplateOf(plate: InvItem): InvItemTemplate {
  const { qty: _q, slot: _s, ...tpl } = plate;
  return tpl;
}

export class InventoryPanel extends DraggablePanel {
  private currentTab: InvCategory = 'gear';
  private tabBgs = new Map<InvCategory, Phaser.GameObjects.Graphics>();
  private tabTexts = new Map<InvCategory, Phaser.GameObjects.Text>();
  private gridContainer!: Phaser.GameObjects.Container;
  private footerText!: Phaser.GameObjects.Text;
  /** 324차 — 재화 줄 왼쪽의 짐 무게(단계마다 색이 바뀐다) */
  private weightText!: Phaser.GameObjects.Text;
  /** 351 R15 — 짐 무게 눈금 막대(40 · 55 · 70kg 구간을 색으로) — 글로 늘어놓던 단계 설명을 갈음 */
  private weightBar!: Phaser.GameObjects.Graphics;
  private weightBarY = 0;
  private statusText!: Phaser.GameObjects.Text;
  /** 하단 요약이 가리키는 선택 아이템 id — 남은 시간 실시간 갱신 대상 (다른 안내 표시 시 해제) */
  private summaryItemId: string | null = null;
  /**
   * 334차 — 고른 아이템 id(칸을 누르거나 우클릭한 것). Delete 키와 칸 모서리 꺾쇠 표식의 대상이다.
   * 하단 요약(`summaryItemId`)과 달리 다른 안내 글이 떠도 남는다 — 아이템이 이 탭에서 사라지거나 탭을 바꾸면 푼다.
   */
  private selectedItemId: string | null = null;
  /** 334차 — 고른 칸 표식(모서리 꺾쇠). 그리드 위 · 메뉴 아래 */
  private selG!: Phaser.GameObjects.Graphics;
  /**
   * 334차 — 이 창이 띄운 확인 · 수량 창. **한 번에 하나**다(우클릭 「버리기」와 Delete 키가 같은 창을 쓴다).
   * 가방이 닫히면 같이 닫히고, ESC는 이 창만 닫는다(`onEscIntercept` · `closeModalChild`).
   */
  private childDialog: DraggablePanel | null = null;
  private contextMenu?: Phaser.GameObjects.Container;

  private cbs: InventoryPanelCallbacks;

  /** 퀵슬롯 배정 대기 중인 아이템 id */
  private assignItemId: string | null = null;
  private keyHandler?: (ev: KeyboardEvent) => void;

  // ── 아이템 드래그 앤 드랍 상태 ──
  private itemDrag: {
    item: InvItem; fromSlot: number;
    startX: number; startY: number;
    /** 178차 — 이모지 텍스트가 아니라 **실제 아이템 아이콘**을 반투명하게 끌고 다닌다 */
    ghost?: Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Container;
    moved: boolean;
    /** 현재 하이라이트된 목표 소켓 (없으면 -1) */
    hoverSlot: number;
  } | null = null;
  /** 드래그 중 목표 소켓 하이라이트 (그리드 위에 겹쳐 그린다 — 178차) */
  private dropHiG?: Phaser.GameObjects.Graphics;
  private itemDragMove: (p: Phaser.Input.Pointer) => void;
  private itemDragUp: (p: Phaser.Input.Pointer) => void;

  /** 그리드 좌상단 (패널 로컬 좌표) */
  private gridX0 = 0;
  private gridY0 = 0;

  // ── 윈도우드 스크롤 (148차) ──
  /** 최상단에 보이는 행 인덱스 */
  private scrollRow = 0;
  private maxScrollRow = 0;
  private rowsVisible = 1;
  /** 스크롤바 트랙 기하 (썸 드래그 판정용) */
  private barGeom: { top: number; h: number } | null = null;
  private thumbDrag = false;
  private wheelHandler: (p: Phaser.Input.Pointer, go: unknown, dx: number, dy: number) => void;
  private barMoveHandler: (p: Phaser.Input.Pointer) => void;
  private barUpHandler: () => void;
  /** 드래그 중 가장자리 자동 스크롤 — 마지막 스크롤 시각 */
  private lastAutoScrollMs = 0;

  /** 277차 — 「정리」 단추(재화 줄 오른쪽 안 · 패널 로컬 좌표) · 가이드 대기용 눌림 표시 */
  private sortBtnRect = new Phaser.Geom.Rectangle(0, 0, 0, 0);
  private sortedOnce = false;
  /** 326차 — 「정리」를 누르면 뜨는 순서 메뉴 */
  private sortMenu: Phaser.GameObjects.Container | null = null;

  /** 신선도 실시간 갱신 타이머 + 마지막 상태 시그니처 (변화 시에만 리랜더) */
  private freshnessTimer?: Phaser.Time.TimerEvent;
  private condSig = '';

  constructor(scene: Phaser.Scene, x: number, y: number, cbs: InventoryPanelCallbacks) {
    super(scene, { x, y, width: PANEL_W, height: PANEL_H, title: '인벤토리', onClose: cbs.onClose, depth: 800 });
    this.cbs = cbs;

    // 188차 — 타이틀바의 조작 안내 문구(우클릭 · 드래그)는 지웠다. 조작법은 첫 열기 가이드(GuideTour)가
    //   직접 해 보게 하며 가르친다(AGENTS §4 「기능을 글로 적지 않는다」).

    this.buildTabs();

    this.gridContainer = scene.add.container(0, 0);
    this.add(this.gridContainer);
    this.selG = scene.add.graphics();
    this.add(this.selG);   // 그리드 바로 위 — 뒤에 붙는 메뉴 · 드래그 표식보다는 아래

    const gridW = GRID_COLS * SLOT + (GRID_COLS - 1) * SLOT_GAP;
    this.gridX0 = (PANEL_W - gridW) / 2;
    this.gridY0 = this.contentTop + 48;

    this.buildFooter();
    this.renderGrid();
    maybeStartTour(scene, () => this.buildTour());
    // 277차 — 가방 가이드를 이미 본 사람(또는 방금 끝낸 사람)에게 「정리」 단추만 한 번 짚는다
    maybeStartTour(scene, () => (tourSeen('inventory') ? this.buildSortTour() : null));
    // 324차 — 짐 무게 줄도 같은 길로 한 번 짚는다
    maybeStartTour(scene, () => (tourSeen('inventory') ? this.buildWeightTour() : null));
    // 334차 — Delete 키로 버리기도 한 번 짚는다(창에 조작 글을 박지 않는다 — R11)
    maybeStartTour(scene, () => (tourSeen('inventory') ? this.buildDeleteTour() : null));

    // 퀵슬롯 배정용 숫자 키 리스너
    this.keyHandler = (ev: KeyboardEvent) => {
      // 334차 — 고른 아이템을 Delete 키로 버린다(우클릭 「버리기」 · 「완전제거」와 같은 확인 창)
      if (!this.assignItemId) { if (ev.key === 'Delete') this.onDeleteKey(ev); return; }
      const n = parseInt(ev.key, 10);
      if (n >= 1 && n <= 8) {
        InventoryStore.assignQuickslot(n - 1, this.assignItemId);
        const item = InventoryStore.find(this.assignItemId);
        this.setStatus(`${item?.name ?? '아이템'} → 퀵슬롯 ${n}번에 등록되었습니다.`);
        this.assignItemId = null;
        this.scene.events.emit('inventory-changed');
      } else if (ev.key === 'Escape') {
        this.assignItemId = null;
        this.setStatus('퀵슬롯 등록이 취소되었습니다.');
      }
    };
    scene.input.keyboard?.on('keydown', this.keyHandler);

    // 아이템 드래그 이동/드랍 (씬 레벨 리스너)
    this.itemDragMove = (p: Phaser.Input.Pointer) => {
      if (!this.itemDrag) return;
      const dx = p.x - this.itemDrag.startX;
      const dy = p.y - this.itemDrag.startY;
      if (!this.itemDrag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      this.itemDrag.moved = true;
      if (!this.itemDrag.ghost) {
        // 실제 아이콘을 살짝 투명하게 — "무엇을 들고 있는지"가 보이게 (178차 사용자 지시)
        this.itemDrag.ghost = createItemIcon(scene, 0, 0, this.itemDrag.item, 34);
        this.itemDrag.ghost.setAlpha(0.62).setDepth(this.depth + 50).setScrollFactor(0);
      }
      this.itemDrag.ghost.setPosition(p.x, p.y);
      this.updateDropHighlight(p);
      this.autoScrollWhileDragging(p);
    };
    this.itemDragUp = (p: Phaser.Input.Pointer) => {
      const drag = this.itemDrag;
      if (!drag) return;
      this.itemDrag = null;
      drag.ghost?.destroy();
      this.clearDropHighlight();
      if (!drag.moved) {
        // 클릭으로 간주 — 정보 라인 표시 (소모성 재료는 다음 상태까지 남은 시간 병기·실시간)
        //  334차 — 그 아이템이 「고른 아이템」이 된다(칸 모서리 꺾쇠 · Delete 키의 대상)
        this.selectItem(drag.item);
        return;
      }
      const toSlot = this.slotAtPointer(p);
      if (toSlot >= 0) {
        if (toSlot >= InventoryStore.gridCapacity()) {
          // 용량 밖 '잠긴 칸'에는 넣을 수 없다 — 꺼내는 방향만 허용 (148차)
          playSfx('deny');
          this.setStatus('용량 밖 칸에는 넣을 수 없습니다 — 가방을 착용하면 열립니다.');
          return;
        }
        if (toSlot !== drag.fromSlot) {
          playSfx('item_move');
          InventoryStore.moveItem(this.currentTab, drag.fromSlot, toSlot);
          this.renderGrid();
          this.scene.events.emit('inventory-changed');
        }
        return;
      }
      // 그리드 밖 드랍 — 장비창 등 외부 수신자에게 라우팅 (RPG식 드래그 장착).
      // 수신자가 처리하면 res.handled = true + 안내 문구를 채워준다.
      const res: InvDropResult = { handled: false };
      this.scene.events.emit('inventory-drop', drag.item, p, res);
      if (res.handled) {
        if (res.message) this.setStatus(res.message);
        this.renderGrid();
        this.scene.events.emit('inventory-changed');
      }
    };
    scene.input.on('pointermove', this.itemDragMove);
    scene.input.on('pointerup', this.itemDragUp);

    // 휠 스크롤 — 포인터가 이 패널 위에 있을 때만 (동시에 열리는 상점·장비창 휠을 가로채지 않음)
    this.wheelHandler = (p, _go, _dx, dy): void => {
      if (this.maxScrollRow <= 0 || !this.containsPointer(p)) return;
      this.scrollTo(this.scrollRow + Math.sign(dy));
    };
    scene.input.on('wheel', this.wheelHandler);

    // 스크롤바 썸 드래그 (트랙 클릭 = 그 위치로 점프)
    this.barMoveHandler = (p: Phaser.Input.Pointer): void => {
      if (!this.thumbDrag || !this.barGeom || this.maxScrollRow <= 0) return;
      const prog = Phaser.Math.Clamp((p.y - this.y - this.barGeom.top) / Math.max(1, this.barGeom.h), 0, 1);
      this.scrollTo(Math.round(prog * this.maxScrollRow));
    };
    this.barUpHandler = (): void => { this.thumbDrag = false; };
    scene.input.on('pointermove', this.barMoveHandler);
    scene.input.on('pointerup', this.barUpHandler);

    // 외부(상점 구매 등) 인벤토리 변경 반영
    scene.events.on('inventory-changed', this.onExternalChange, this);

    // 신선도 실시간 리랜더 — 열려 있는 동안 어획물 상태가 전이되면 즉시 배지·색 갱신
    // (닫았다 켜는 리프레시 없이 실시간 반영. Task 2)
    this.freshnessTimer = scene.time.addEvent({
      delay: 1000, loop: true, callback: () => this.tickFreshness(),
    });

    this.applyFix();
  }

  /** 현재 탭 아이템의 신선도 상태 시그니처 (변화 감지용) */
  private conditionSig(): string {
    let sig = '';
    const total = this.totalSlots();   // 용량 밖 '잠긴 칸'의 어획물도 계속 상해간다
    for (let idx = 0; idx < total; idx++) {
      const it = InventoryStore.itemAtSlot(this.currentTab, idx);
      if (it?.condition) sig += `${it.id}:${it.condition}|`;
    }
    return sig;
  }

  /** 1초 주기 — 신선도 지연 갱신 후 상태가 바뀌었으면 그리드만 다시 그린다 */
  private tickFreshness(): void {
    if (!this.scene || this.itemDrag?.moved) return;   // 드래그 중엔 건드리지 않음
    const total = this.totalSlots();
    for (let idx = 0; idx < total; idx++) {
      const it = InventoryStore.itemAtSlot(this.currentTab, idx);
      if (it) refreshCondition(it);
    }
    if (this.conditionSig() !== this.condSig) this.renderGrid();
    // 선택 요약의 남은 시간 실시간 카운트다운 (선택 아이템이 살아있는 동안만)
    if (this.summaryItemId) {
      const sel = InventoryStore.find(this.summaryItemId);
      if (sel) this.statusText.setText(this.itemSummaryLine(sel));
      else this.summaryItemId = null;
    }
  }

  private onExternalChange = (): void => {
    if (!this.scene) return;
    this.renderGrid();
    this.footerText?.setText(`보유 재화  ${GameState.player.inventory.coins.toLocaleString()} 원`);
  };

  /**
   * 행 간격 — 가방 착용이면 4px로 좁혀 뷰포트(416px)에 **6행**이 들어가게 한다.
   * 7px 간격이면 5행(135차 기본)이고, 가방 없는 25칸은 그것으로 정확히 맞는다.
   * 넘치는 행은 148차부터 스크롤이 맡으므로 이 값은 "한 화면에 몇 행"만 정한다.
   */
  private gapY(): number {
    return InventoryStore.gridCapacity() > GRID_COLS * 5 ? 4 : SLOT_GAP;
  }

  /**
   * 현재 탭에서 그려야 하는 칸 수 — 용량 + **용량 밖에 남은 아이템 칸**(148차).
   * 용량 밖 칸은 '잠김'으로 그리되 아이템을 꺼낼 수는 있다(조용한 소실 금지).
   */
  private totalSlots(): number {
    const cap = InventoryStore.gridCapacity();
    let highest = cap - 1;
    for (const it of InventoryStore.items) {
      if (it.category === this.currentTab && it.slot > highest) highest = it.slot;
    }
    return Math.max(cap, highest + 1);
  }

  /** 스크롤 위치 변경 (범위 클램프 + 변경 시에만 리랜더) */
  private scrollTo(row: number): void {
    const next = Phaser.Math.Clamp(row, 0, this.maxScrollRow);
    if (next === this.scrollRow) return;
    this.scrollRow = next;
    this.renderGrid();
  }

  /**
   * 드래그 중 뷰포트 가장자리 자동 스크롤 (148차).
   * 8행짜리 그리드에서 1행 → 8행으로 옮기려면 두 칸이 한 화면에 없다 —
   * 고스트를 위/아래 끝으로 가져가면 `AUTOSCROLL_MS` 간격으로 한 행씩 흐른다.
   */
  private autoScrollWhileDragging(p: Phaser.Input.Pointer): void {
    if (this.maxScrollRow <= 0) return;
    const lx = p.x - this.x;
    if (lx < this.gridX0 - 20 || lx > BAR_X + 10) return;
    const ly = p.y - this.y;
    let dir = 0;
    if (ly >= this.gridY0 - AUTOSCROLL_BAND && ly < this.gridY0 + AUTOSCROLL_BAND) dir = -1;
    else if (ly > GRID_VP_BOTTOM - AUTOSCROLL_BAND && ly <= GRID_VP_BOTTOM + AUTOSCROLL_BAND) dir = 1;
    if (dir === 0) return;
    const now = Date.now();
    if (now - this.lastAutoScrollMs < AUTOSCROLL_MS) return;
    this.lastAutoScrollMs = now;
    this.scrollTo(this.scrollRow + dir);
  }

  /** 화면 고정 패널이라 포인터 화면좌표와 직접 비교 가능 */
  private containsPointer(p: Phaser.Input.Pointer): boolean {
    return p.x >= this.x && p.x <= this.x + PANEL_W && p.y >= this.y && p.y <= this.y + PANEL_H;
  }

  /** 포인터 화면 좌표 → 현재 탭 그리드 소켓 인덱스 (-1: 그리드 밖) */
  private slotAtPointer(p: Phaser.Input.Pointer): number {
    const lx = p.x - this.x - this.gridX0;
    const ly = p.y - this.y - this.gridY0;
    if (lx < 0 || ly < 0) return -1;
    const gy = this.gapY();
    const col = Math.floor(lx / (SLOT + SLOT_GAP));
    const vrow = Math.floor(ly / (SLOT + gy));
    // 보이는 행 안에서만 판정한다 — 스크롤아웃된 칸은 화면에 없으므로 히트도 없다
    if (col < 0 || col >= GRID_COLS || vrow < 0 || vrow >= this.rowsVisible) return -1;
    // 셀 간 간격 부분 클릭 방지
    if (lx - col * (SLOT + SLOT_GAP) > SLOT || ly - vrow * (SLOT + gy) > SLOT) return -1;
    const idx = (this.scrollRow + vrow) * GRID_COLS + col;
    return idx < this.totalSlots() ? idx : -1;
  }

  /** 보이는 소켓의 패널 로컬 rect (스크롤아웃이면 null) */
  private slotRect(idx: number): { x: number; y: number } | null {
    const vrow = Math.floor(idx / GRID_COLS) - this.scrollRow;
    if (vrow < 0 || vrow >= this.rowsVisible) return null;
    const col = idx % GRID_COLS;
    return { x: this.gridX0 + col * (SLOT + SLOT_GAP), y: this.gridY0 + vrow * (SLOT + this.gapY()) };
  }

  /**
   * 드래그 중 목표 소켓 표시 (178차 사용자 지시).
   * 고스트가 소켓 경계 안에 들어오면 그 소켓을 "선택된 것처럼" 강조한다 —
   * 빈 칸 = 청록(여기에 놓는다) · 다른 아이템 = 금색(자리 교환) · 용량 밖 잠긴 칸 = 주황(놓을 수 없음).
   */
  private updateDropHighlight(p: Phaser.Input.Pointer): void {
    const drag = this.itemDrag;
    if (!drag) return;
    const idx = this.slotAtPointer(p);
    if (idx === drag.hoverSlot) return;   // 같은 칸이면 다시 그리지 않는다
    drag.hoverSlot = idx;
    if (!this.dropHiG) {
      this.dropHiG = this.scene.add.graphics();
      this.add(this.dropHiG);           // 그리드 위에 겹친다(나중에 추가 = 위)
      applyScreenFixed(this);
    }
    const g = this.dropHiG;
    g.clear();
    if (idx < 0) return;
    const r = this.slotRect(idx);
    if (!r) return;
    const locked = idx >= InventoryStore.gridCapacity();
    const occupied = !!InventoryStore.itemAtSlot(this.currentTab, idx);
    const color = cv(locked ? 0xffb45a : occupied && idx !== drag.fromSlot ? 0xffd257 : 0x4af2a1);
    g.fillStyle(color, locked ? 0.10 : 0.16);
    g.fillRect(r.x, r.y, SLOT, SLOT);
    g.lineStyle(2.5, color, 0.95);
    g.strokeRect(r.x - 1, r.y - 1, SLOT + 2, SLOT + 2);
    // 네 귀 브래킷 — 프레임만으로는 호버 테두리와 구별이 안 된다
    const L = 11;
    g.lineStyle(3, color, 1);
    const corners: [number, number, number, number][] = [
      [r.x, r.y, 1, 1], [r.x + SLOT, r.y, -1, 1],
      [r.x, r.y + SLOT, 1, -1], [r.x + SLOT, r.y + SLOT, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      g.beginPath();
      g.moveTo(cx + sx * L, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + sy * L);
      g.strokePath();
    }
    // 251차 — 「모양으로도 표시」: 잠긴 칸은 X · 바꿔 놓는 칸은 가운데 양쪽 화살(금빛 ↔ 주황이 비슷한 것)
    if (locked) drawBlockedX(g, r.x, r.y, SLOT, SLOT, color, 0.9, 16);
    else if (occupied && idx !== drag.fromSlot && shapeCuesOn()) {
      const mx = r.x + SLOT / 2, my = r.y + SLOT - 9;
      g.lineStyle(2, color, 1);
      g.lineBetween(mx - 9, my, mx + 9, my);
      g.lineBetween(mx - 9, my, mx - 5, my - 4); g.lineBetween(mx - 9, my, mx - 5, my + 4);
      g.lineBetween(mx + 9, my, mx + 5, my - 4); g.lineBetween(mx + 9, my, mx + 5, my + 4);
    }
  }

  private clearDropHighlight(): void {
    this.dropHiG?.clear();
  }

  // ═══════════════════════════════════════════════════
  // 카테고리 탭
  // ═══════════════════════════════════════════════════
  private buildTabs(): void {
    const gap = 5, tabH = 30;
    const tabW = (PANEL_W - 28 - gap * (TABS.length - 1)) / TABS.length;
    const startX = 14;
    const ty = this.contentTop + 8;

    TABS.forEach((tab, i) => {
      const tx = startX + i * (tabW + gap);
      const g = this.scene.add.graphics();
      this.tabBgs.set(tab, g);

      const t = this.scene.add.text(tx + tabW / 2, ty + tabH / 2, CATEGORY_LABEL[tab], {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
      }).setOrigin(0.5);
      // 381 B 뒤 — 긴 번역(「Consumables」)이 칸을 넘어 옆 탭을 덮었다 → 칸에 들 때까지 글자를 줄인다(9px까지)
      for (let fs = 12; t.width > tabW - 8 && fs > 9; fs--) t.setFontSize(fs - 1);
      this.tabTexts.set(tab, t);

      const hit = this.scene.add.rectangle(tx + tabW / 2, ty + tabH / 2, tabW, tabH, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        this.currentTab = tab;
        this.scrollRow = 0;   // 탭마다 행 수가 달라 스크롤 위치를 넘기지 않는다
        this.closeContextMenu();
        this.clearSelection(true);   // 334차 — 고른 아이템은 탭을 넘지 않는다
        this.paintTabs();
        this.renderGrid();
      });

      this.add([g, t, hit]);
    });
    this.paintTabs();
  }

  /** 190차 — 열자마자 특정 탭을 보인다 (집 식탁 「식사하기」 → 음식 탭) */
  showTab(tab: InvCategory): void {
    this.currentTab = tab;
    this.scrollRow = 0;
    this.closeContextMenu();
    this.clearSelection(true);
    this.paintTabs();
    this.renderGrid();
  }

  private paintTabs(): void {
    const gap = 5, tabH = 30;
    const tabW = (PANEL_W - 28 - gap * (TABS.length - 1)) / TABS.length;
    const startX = 14;
    const ty = this.contentTop + 8;
    TABS.forEach((tab, i) => {
      const tx = startX + i * (tabW + gap);
      const g = this.tabBgs.get(tab)!;
      const selected = tab === this.currentTab;
      g.clear();
      // 335차 — 각진 판: 고른 탭 = 돋은 판 + 황동 테, 나머지 = 파인 판. 아래 색 띠가 종류를 말한다(고른 탭은 3px)
      const X = Math.round(tx), W = Math.round(tabW);
      g.fillStyle(UI.edge, 1); g.fillRect(X, ty, W, tabH);
      g.fillStyle(selected ? UI.brassMid : UI.bevelHi, 1); g.fillRect(X + 1, ty + 1, W - 2, tabH - 2);
      g.fillStyle(selected ? UI.raised : UI.inset, 1); g.fillRect(X + 2, ty + 2, W - 4, tabH - 4);
      const barH = selected ? 3 : 2;
      g.fillStyle(TAB_BAR[tab], selected ? 1 : 0.55); g.fillRect(X + 2, ty + tabH - 2 - barH, W - 4, barH);
      // 155차 — 아직 살펴보지 않은 새 아이템이 있는 탭은 우상단에 금색 점(보상을 못 알아채는 일이 없게)
      if (InventoryStore.hasNewIn(tab)) {
        g.fillStyle(0x2a1c00, 1); g.fillRect(X + W - 11, ty + 3, 8, 8);
        g.fillStyle(UI.brass, 1); g.fillRect(X + W - 10, ty + 4, 6, 6);
      }
      this.tabTexts.get(tab)!.setColor(selected ? UI_TEXT.body : UI_TEXT.muted);
    });
  }

  // ═══════════════════════════════════════════════════
  // 5x5 소켓 그리드 (탭별 독립 공간, slot 위치 기반)
  // ═══════════════════════════════════════════════════
  private renderGrid(): void {
    this.gridContainer.removeAll(true);
    this.refreshWeight();   // 324차 — 가방이 바뀌면 짐 무게도 다시 쓴다

    const cap = InventoryStore.gridCapacity();
    const total = this.totalSlots();
    const gy = this.gapY();

    // ── 윈도우드 렌더 — 보이는 행만 생성 ──
    //  마스크로 가리면 스크롤아웃된 셀의 입력 히트가 그대로 남아(Phaser는 마스크로 입력을 클립하지
    //  않는다) 패널 밖 오클릭이 생긴다. 54차 ShopPanel과 같은 방식을 쓴다.
    const vpH = GRID_VP_BOTTOM - this.gridY0;
    this.rowsVisible = Math.max(1, Math.floor((vpH + gy) / (SLOT + gy)));
    const totalRows = Math.ceil(total / GRID_COLS);
    this.maxScrollRow = Math.max(0, totalRows - this.rowsVisible);
    this.scrollRow = Phaser.Math.Clamp(this.scrollRow, 0, this.maxScrollRow);

    const first = this.scrollRow * GRID_COLS;
    const last = Math.min(total, first + this.rowsVisible * GRID_COLS);

    for (let idx = first; idx < last; idx++) {
      const col = idx % GRID_COLS;
      const vrow = Math.floor(idx / GRID_COLS) - this.scrollRow;
      const sx = this.gridX0 + col * (SLOT + SLOT_GAP);
      const sy = this.gridY0 + vrow * (SLOT + gy);
      const item = InventoryStore.itemAtSlot(this.currentTab, idx);
      const locked = idx >= cap;   // 용량 밖 칸 — 꺼낼 수는 있고 넣을 수는 없다 (148차)

      const box = this.scene.add.graphics();
      this.paintSlotBox(box, sx, sy, item, false, locked);
      this.gridContainer.add(box);

      if (!item) continue;
      refreshCondition(item);   // 렌더 시점 실상태 반영 (신선도 지연 갱신)

      const icon = createItemIcon(this.scene, sx + SLOT / 2, sy + SLOT / 2 - 6, item, 30);
      this.gridContainer.add(icon);

      if (item.qty > 1 || item.unitG) {
        const qty = this.scene.add.text(sx + SLOT - 5, sy + 3, qtyBadge(item), {
          fontFamily: 'monospace', fontSize: '10px', color: '#ffe28a', fontStyle: 'bold',
        }).setOrigin(1, 0);
        this.gridContainer.add(qty);
      }

      // 196차 — 상점이 열려 있으면 어획물 칸 **우상단**에 그 지점의 시세·수요 화살표.
      //   우상단 = 수량 글자 자리인데 어획물은 개체마다 칸을 따로 써서 수량이 1이라 비어 있다
      //   (좌상단 = 신선도 배지 · 좌하단 = 미완성 접시 % · 우하단 = 고장 표식·NEW 점).
      //   사온 활어처럼 수량이 2 이상이면 수량 글자 아래에 둔다.
      if (MarketStore.branch && isMarketFish(item)) {
        const q = MarketStore.quote(item, 0);
        if (q) this.gridContainer.add(drawTrendIcon(this.scene, sx + SLOT - TREND_ICON_PX - 3, sy + (item.qty > 1 ? 15 : 3), q.trend));
      }

      if (item.condition) {
        const badge = this.scene.add.text(sx + 4, sy + 3, condLabel(item), {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '8px',
          color: cvCss(CONDITION_COLOR[item.condition]), fontStyle: 'bold',
          backgroundColor: '#050f1ecc', padding: { x: 2, y: 1 },
        });
        this.gridContainer.add(badge);
      }

      // 미완성 접시 진행률 — 좌하단 작은 % (우상단 = 수량 / 좌상단 = 신선도 배지라 자리가 겹치지 않는다. 135차)
      // ⚠ y = SLOT-30 (실측): SLOT-24면 배지 하단 sy+55가 이름 라벨 상단 sy+52를 3px 침범한다.
      if (item.plateWip) {
        const pr = plateWipProgress(item.plateWip);
        const prTxt = this.scene.add.text(sx + 4, sy + SLOT - 30, `${pr.pct}%`, {
          fontFamily: 'monospace', fontSize: '9px',
          color: pr.pct >= 100 ? '#7FD6A8' : '#ffd257', fontStyle: 'bold',
          backgroundColor: '#050f1ecc', padding: { x: 2, y: 1 },
        });
        this.gridContainer.add(prTxt);
      }

      // 229차 — 패류독소 배지: **좌하단** 보라 물방울(미완성 접시 %와 같은 자리 — 둘이 겹칠 일은 없다)
      if (item.toxin && !item.plateWip) {
        const tx = addPixelIcon(this.scene, 'toxin', sx + 11, sy + SLOT - 23, 12);
        if (tx) this.gridContainer.add(tx);
      }
      // 295차 — 명산지 도장: 얻은 지역의 특산이면 **좌하단**(독소 · 미완성 접시가 없을 때)
      if (!item.toxin && !item.plateWip && specialtyTagOf(item)) {
        const seal = addPixelIcon(this.scene, 'mk_origin', sx + 11, sy + SLOT - 23, 12);
        if (seal) this.gridContainer.add(seal);
      }
      // 136차 — 고장·파손 배지: **우하단** 빨간 삼각형 안 느낌표 (좌하단 = 미완성 접시 %)
      if (item.fault) {
        const warn = addPixelIcon(this.scene, 'warn_broken', sx + SLOT - 11, sy + SLOT - 24, 12);
        if (warn) this.gridContainer.add(warn);
      }

      // (착용 배지 없음 — 착용 아이템은 그리드에서 빠져 장비창(E)에 표시된다. 2026-08-05)
      // 188차 — 글씨 축소(7px·setScale) 대신 이름 축약. 하단 기준 배치(10px 높이가 칸 아래 테를 넘지 않게)
      const nameTxt = setSlotLabel(this.scene.add.text(sx + SLOT / 2, sy + SLOT - 2, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${SLOT_LABEL_PX}px`, color: '#B8BDC8',
      }).setOrigin(0.5, 1), specialtyDisplayName(item), SLOT - 4);   // 295차 — 「부산 고등어 (32cm)」
      this.gridContainer.add(nameTxt);

      // 155차 — 이야기가 준 물건(귀속)은 금색 테두리, 새로 받은 물건은 우상단 금색 점 + 잠깐 반짝임
      if (item.bound) {
        const bf = this.scene.add.graphics();
        bf.fillStyle(UI.brass, 0.95);
        bf.fillRect(sx + 1, sy + 1, SLOT - 2, 1); bf.fillRect(sx + 1, sy + SLOT - 2, SLOT - 2, 1);
        bf.fillRect(sx + 1, sy + 1, 1, SLOT - 2); bf.fillRect(sx + SLOT - 2, sy + 1, 1, SLOT - 2);
        this.gridContainer.add(bf);
      }
      let newDot: Phaser.GameObjects.Graphics | undefined;
      if (InventoryStore.newIds.has(item.id)) {
        newDot = this.scene.add.graphics();
        // 335차 — 왼쪽 위 모서리(옛 = 오른쪽 아래 — 이름 끝 글자를 덮었다. 오른쪽 위는 수량 자리)
        newDot.fillStyle(0x2a1c00, 1); newDot.fillRect(sx + 4, sy + 4, 9, 9);
        newDot.fillStyle(UI.brass, 1); newDot.fillRect(sx + 5, sy + 5, 7, 7);
        this.gridContainer.add(newDot);
        this.scene.tweens.add({ targets: newDot, alpha: 0.35, duration: 520, yoyo: true, repeat: -1 });
      }

      // 인터랙션: 좌버튼 = 드래그 시작(이동)/클릭, 우버튼 = 액션 메뉴
      const hit = this.scene.add.rectangle(sx + SLOT / 2, sy + SLOT / 2, SLOT, SLOT, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => {
        this.paintSlotBox(box, sx, sy, item, true, locked);
        if (newDot) { InventoryStore.markSeen(item.id); newDot.destroy(); newDot = undefined; this.paintTabs(); }
      });
      hit.on('pointerout', () => this.paintSlotBox(box, sx, sy, item, false, locked));
      hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (pointer.rightButtonDown()) {
          this.openContextMenu(item, pointer.x, pointer.y);
        } else if (pointer.leftButtonDown()) {
          this.itemDrag = {
            item, fromSlot: idx, hoverSlot: -1,
            startX: pointer.x, startY: pointer.y,
            moved: false,
          };
        }
      });
      this.gridContainer.add(hit);
    }

    this.drawScrollBar(vpH, totalRows);
    this.drawStrandedNote(total - cap);
    this.paintSelection();   // 334차 — 고른 칸 표식(아이템이 사라졌으면 여기서 풀린다)

    this.condSig = this.conditionSig();
    this.applyFix();
  }

  /** 우측 스크롤바 (트랙 + 행 비례 썸) + 위치 표기 — 스크롤이 필요한 경우에만 */
  private drawScrollBar(vpH: number, totalRows: number): void {
    if (this.maxScrollRow <= 0) { this.barGeom = null; return; }
    const gy0 = this.gridY0;

    const g = this.scene.add.graphics();
    g.fillStyle(UI.edge, 1);
    g.fillRect(BAR_X, gy0, 5, vpH);
    g.fillStyle(UI.inset, 1);
    g.fillRect(BAR_X + 1, gy0 + 1, 3, vpH - 2);
    const thumbH = Math.max(26, (vpH * this.rowsVisible) / totalRows);
    const prog = this.scrollRow / this.maxScrollRow;
    g.fillStyle(UI.brassMid, 1);
    g.fillRect(BAR_X, Math.round(gy0 + (vpH - thumbH) * prog), 5, Math.round(thumbH));
    this.gridContainer.add(g);

    const hit = this.scene.add.rectangle(BAR_X + 2.5, gy0 + vpH / 2, 18, vpH, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.thumbDrag = true;
      this.barMoveHandler(p);
    });
    this.gridContainer.add(hit);
    this.barGeom = { top: gy0, h: vpH };

    // 현재 위치 표기 (숨겨진 칸이 있다는 신호 — 조용한 잘림 금지).
    // 뷰포트 **아래** 13px 띠에 우측 정렬 — 중앙 정렬 선택 요약(최대 2줄·상단 517)과 세로로 겹치지 않는다.
    const info = this.scene.add.text(BAR_X + 5, GRID_VP_BOTTOM + 1,
      `${this.scrollRow + 1}–${Math.min(totalRows, this.scrollRow + this.rowsVisible)} / ${totalRows}행`, {
        fontFamily: 'monospace', fontSize: '8px', color: '#747E91',
      }).setOrigin(1, 0);
    this.gridContainer.add(info);
  }

  /** 용량 밖 칸 안내 — 잠긴 칸이 있을 때만 (좌측 정렬, 위치 표기와 같은 띠) */
  private drawStrandedNote(strandedSlots: number): void {
    if (strandedSlots <= 0) return;
    const rows = Math.ceil(strandedSlots / GRID_COLS);
    const note = this.scene.add.text(this.gridX0, GRID_VP_BOTTOM + 1,
      `잠긴 칸 ${rows}행 — 가방을 착용하면 열립니다`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '8px', color: '#ff9a6b',
      }).setOrigin(0, 0);
    this.gridContainer.add(note);
  }

  private paintSlotBox(
    box: Phaser.GameObjects.Graphics, sx: number, sy: number,
    _item: InvItem | undefined, hover: boolean, locked = false,
  ): void {
    box.clear();
    if (locked) {
      // 용량 밖 칸 — 어둡게 깔고 주황 테두리(넣을 수 없음), 꺼내기는 가능
      paintInsetSlot(box, sx, sy, SLOT, SLOT, { fill: 0x1a120d });
      box.fillStyle(hover ? 0xffb45a : 0x6b432a, 1);
      box.fillRect(sx, sy, SLOT, 1); box.fillRect(sx, sy + SLOT - 1, SLOT, 1); box.fillRect(sx, sy, 1, SLOT); box.fillRect(sx + SLOT - 1, sy, 1, SLOT);
      return;
    }
    // 335차 — 파인 칸(위 안쪽 그늘 2px). 올리면 황동 테 + 한 단 밝은 바탕
    paintInsetSlot(box, sx, sy, SLOT, SLOT, { hover });
  }

  // ═══════════════════════════════════════════════════
  // 우클릭 액션 컨텍스트 메뉴
  // ═══════════════════════════════════════════════════
  private openContextMenu(item: InvItem, screenX: number, screenY: number): void {
    this.closeContextMenu();
    // 334차 — 메뉴를 연 아이템이 「고른 아이템」이다. 메뉴가 뜬 채 Delete를 눌러도 같은 아이템을 가리킨다
    this.selectItem(item);

    const actions: { label: string; run: () => void; color?: string; hoverColor?: string }[] = [];

    actions.push({
      label: '상세보기',
      run: () => this.cbs.onOpenDetail(item),
    });
    // 136차 — 자가 수리 (초릿대 본드칠 / 스풀 원줄 되감기). 수리점 전용 고장은 안내만.
    if (item.fault) {
      const def = GEAR_FAULTS[item.fault];
      if (def.repair === 'self_or_shop') {
        actions.push({
          label: def.selfConsumes ? `자가 수리 (${def.selfConsumes} 1개)` : '자가 수리',
          color: '#ffd257', hoverColor: '#ffe9a0',
          run: () => {
            const r = InventoryStore.selfRepair(item);
            this.setStatus(r.ok ? `${item.name} 수리 완료` : (r.reason ?? '수리 실패'));
            this.renderGrid();
            this.closeContextMenu();
          },
        });
      }
    }
    // 음식/소모품 — 사용하기 (녹색). 음식은 섭취 SFX와 함께 소모, 소모품은 소모만.
    // 손질되지 않은 활어(어획물)·손질 필렛·통마리·부산물은 날것이라 섭취 불가 —
    // 조리(요리) 후에만 먹을 수 있으므로 사용하기 자체를 제공하지 않는다.
    const rawFishSubCats = ['어획물', '손질 필렛', '손질 통마리', '부산물'];
    // 241차 — 농산물은 날로 먹을 수 있는 것만(큰 단위는 「나누기」 뒤의 조각) · 못 먹는 것(생감자 · 토란 · 생콩 · 버섯 · 두릅 …)은 날생선처럼 사용하기 자체가 없다
    const raw = (item.subCategory === PRODUCE_SUB || item.subCategory === PIECE_SUB) ? rawEatStatus(item.id) : null;
    // 243차 — 씨앗 · 모종 · 농자재(퇴비 · 지주대 · 포장 용기 …)는 텃밭 창에서 쓴다 — 가방 「사용하기」는 효과 없이 하나를 없앴다
    const farmGoods = item.subCategory === SEED_SUB || item.subCategory === FARM_SUB;
    // 280차 — 먹거나 써서 **효과가 있는 것만**(허기 · 수분 · 체력 · 피로 · 치료 · 버프 · 따뜻한 요리).
    //  분류만 보던 때는 밑밥 블록 · 각얼음 · 집어제 · 부탄 · 양념 · 날 해파리 · 불가사리가 「사용하기」 한 번에 효과 없이 사라졌다
    const effect = !!(item.hungerRestore || item.hydrationRestore || item.hpRestore || item.fatigueRestore
      || item.cureKind || item.drainBuffMult || item.fatigueRebound || item.dish || item.dishInstance || raw?.kind === 'eat');
    const usable = !farmGoods && (item.skillReset === true
      || (effect && (item.category === 'consumable'
        || (item.category === 'food' && !rawFishSubCats.includes(item.subCategory) && (raw === null || raw.kind === 'eat')))));
    if (usable) {
      actions.push({
        label: '사용하기',
        color: '#7FD6A8', hoverColor: '#8dffce',
        run: () => {
          if (this.protectedNow(item)) return;
          // 127차 P5 — 리스펙(조업 재교육 이수증): 되돌릴 수 없으니 확인창을 거친다
          if (item.skillReset) {
            const spent = GameState.skillPointsTotal() - GameState.skillPointsAvailable();
            if (spent <= 0) { this.setStatus('되돌릴 스킬 포인트가 없습니다.'); return; }
            this.openChildDialog(new ConfirmDialog(
              this.scene,
              `스킬 포인트를 전부 되돌립니다.\n${item.name} 1장이 소모됩니다. (환급 ${spent}점)`,
              () => {
                this.closeChildDialog();
                // 334차 — 창이 떠 있는 사이 이수증이 사라졌으면(퀵슬롯 등) 포인트만 되돌려 주지 않는다
                if (!InventoryStore.find(item.id)) { this.setStatus(`${item.name}이(가) 가방에 없습니다.`); this.renderGrid(); return; }
                const back = GameState.resetSkills();
                InventoryStore.removeItem(item.id, false);
                this.setStatus(`${item.name} 사용 — 스킬 포인트 ${back}점을 되돌려 받았습니다.`);
                this.renderGrid();
                this.scene.events.emit('inventory-changed');
              },
              () => this.closeChildDialog(),
            ));
            return;
          }
          if (item.category === 'food') {
            // 부패는 섭취 불가. '나쁨'은 먹을 수 있으나 식중독 롤(125차 — SPEC §4-3·§5)
            if (item.condition === 'spoiled') {
              this.setStatus(`${item.name} — 상해서 먹을 수 없습니다 (${condLabel(item)})`);
              return;
            }
            // 252차 — 마실 것(수분이 허기의 두 배 이상 — 생수 · 커피 등)은 꿀꺽, 나머지는 냠냠
            const hyd = item.hydrationRestore ?? 0, hun = item.hungerRestore ?? 0;
            if (hyd > 0 && hun * 2 <= hyd) playSfx('drink'); else playEatSfx();
            // 243차 — 작은 낱개(딸기 · 방울토마토 · 블루베리)는 한 번에 여러 개(가진 만큼까지) — 허기 · 수분은 그만큼의 영양으로
            const eatDef = raw?.kind === 'eat' ? raw.def : undefined;
            const bite = eatDef?.bite;
            if (eatDef && bite && bite.units > 1) {
              const n = Math.min(item.qty, bite.units);
              const r = restoreFromNutrition(biteNutrition(eatDef, n));
              InventoryStore.removeQty(item.id, n);
              const label = n === bite.units ? bite.labelKo : looseCountKo(item.id, n);
              this.setStatus(this.applyIntakeOf({ ...item, name: label, hungerRestore: r.hungerRestore, hydrationRestore: r.hydrationRestore }));
              this.renderGrid();
              this.scene.events.emit('inventory-changed');
              return;
            }
            // 미완성 접시를 먹으면 담긴 회만 먹는 것이다 — 식기(접시)는 돌려준다.
            // (칸이 없으면 접시가 사라지므로 먹기 자체를 막고 안내한다 — 135차)
            const wipPlate = item.plateWip?.plate;
            if (wipPlate && !InventoryStore.addItem(plateTemplateOf(wipPlate), 1)) {
              this.setStatus('접시를 돌려받을 칸이 없습니다 — 한 칸 비우고 드세요.');
              return;
            }
            InventoryStore.removeItem(item.id, false);
            this.setStatus(this.applyIntakeOf(item)
              + (wipPlate ? ` · ${wipPlate.name} 회수` : ''));
          } else {
            InventoryStore.removeItem(item.id, false);
            playSfx('use_item');
            this.setStatus(this.applyIntakeOf(item, '사용'));
          }
          this.renderGrid();
          this.scene.events.emit('inventory-changed');
        },
      });
    }
    // 356 C — 꽃다발 묶기: 같은 꽃 세 송이 → 꽃다발 하나(시드는 시계는 송이 그대로 — 선물 우호도 1.5배 · 꽃병에 꽂으면 더 오래)
    if (item.subCategory === FLOWER_SUB && item.qty >= BOUQUET_STEMS && item.condition !== 'spoiled') {
      actions.push({
        label: '꽃다발 묶기',
        color: '#F0A0C0', hoverColor: '#ffc0d8',
        run: () => {
          const tpl = InventoryStore.seedTemplate(`bouquet_${item.id.split('#')[0]}`);
          if (!tpl) return;
          const since = item.conditionSinceMs, cond = item.condition;
          if (!InventoryStore.removeQty(item.id, BOUQUET_STEMS)) return;
          if (!InventoryStore.addItem({ ...tpl, condition: cond, conditionSinceMs: since, originRegion: item.originRegion }, 1)) {
            InventoryStore.addItem({ ...item }, BOUQUET_STEMS);   // 칸이 없으면 되돌린다
            this.setStatus('가방이 가득 찼습니다');
            return;
          }
          playSfx('use_item');
          this.setStatus(`${tpl.name} — 묶었다`);
          this.renderGrid();
          this.scene.events.emit('inventory-changed');
        },
      });
    }
    // 243차 — 포장하기: 낱개로 거둔 딸기 · 방울토마토 · 블루베리 · 버섯 · 새싹채소 → 팩(포장 용기 1개)
    const pk = item.subCategory === PRODUCE_SUB ? packOfLoose(item.id) : null;
    if (pk) {
      actions.push({
        label: '포장하기',
        color: '#7FD6A8', hoverColor: '#8dffce',
        run: () => this.askPack(item),
      });
    }
    // 284차 — 봉지 담기: 털어 낸 깨 · 콩 · 보리 낱알(g) → 봉지(곡물 봉투 1장) · 크기마다 한 줄
    if (item.subCategory === PRODUCE_SUB && item.unitG) {
      for (const b of bagsOfLoose(item.id)) {
        actions.push({
          label: `봉지 담기 (${gramsText(b.bag.grams)})`,
          color: '#7FD6A8', hoverColor: '#8dffce',
          run: () => this.askBag(item, b.bag.itemId, b.bag.grams, b.bag.nameKo),
        });
      }
    }
    // 285차 — 씨앗으로 덜기: 털어 낸 콩 · 깨 · 보리(g)에서 「1칸 분」 받은 씨앗을 던다(다시 심는다)
    const seedInfo = item.subCategory === PRODUCE_SUB && item.unitG ? FarmStore.grainSeedInfo(item.id) : null;
    if (seedInfo && seedInfo.packets > 0) {
      for (const n of seedInfo.packets >= 5 ? [1, 5] : [1]) {
        actions.push({
          label: `씨앗으로 덜기 (${n}칸 분)`,
          color: '#7FD6A8', hoverColor: '#8dffce',
          run: () => {
            const r = FarmStore.grainToSeeds(item.id, n);
            this.setStatus(r.message);
            if (r.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
          },
        });
      }
    }
    // 224차 — 포장 뜯기(빵가루 반죽 200g → 경단 10개 등)
    if (item.unpack) {
      const bag = isProduceBag(item.id);           // 284차 — 낱알 봉지는 「봉지 뜯기」
      const bottle = !!oilBottleDef(item.id);      // 284차 — 기름병은 「병 따기」(1큰술씩)
      const split = item.subCategory === PRODUCE_SUB && !isProducePack(item.id) && !bag;   // 241차 — 수박 한 통 · 무 한 개처럼 큰 수확물은 「나누기」 · 243차 팩은 「포장 뜯기」
      // 267차 — 미끼 곽(곽크릴 등)은 「열기」(사용자 「열기 (unbox)하면 낱개의 미끼들이 나오도록」) · 수확물 팩은 「포장 뜯기」 그대로
      const outG = cropItemTemplate(item.unpack.id)?.unitG;
      actions.push({
        label: bottle ? '병 따기' : bag ? '봉지 뜯기' : split ? '나누기' : item.subCategory === PRODUCE_SUB ? '포장 뜯기' : '열기',
        color: '#7FD6A8', hoverColor: '#8dffce',
        run: () => {
          const r = InventoryStore.unpack(item.id);
          const what = outG ? gramsText((r.qty ?? 0) * outG) : `${r.qty}개`;
          const verb = bottle ? '병을 땄다' : bag ? '봉지를 뜯었다' : split ? '나눴다' : '포장을 뜯었다';
          this.setStatus(r.ok ? `${verb} — ${r.name} ${what}` : (r.reason ?? '뜯을 수 없다'));
          if (r.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
        },
      });
    }
    // 267차 — 묶음(청갯지렁이 1갑 · 혼무시 1갑 — 상점 `bundle`)은 「열기」로 낱개가 된다. 묶음째로는 바늘에 못 꿴다.
    if (isBundlePack(item.id)) {
      actions.push({
        label: '열기',
        color: '#7FD6A8', hoverColor: '#8dffce',
        run: () => {
          const r = InventoryStore.openBundle(item.id);
          this.setStatus(r.ok ? `열었다 — ${r.name} ${r.qty}개` : (r.reason ?? '열 수 없다'));
          if (r.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
        },
      });
    }
    // 223차 — 도면 종이: 읽으면 그 도면을 만들 줄 알게 된다(한 장 소모 · 이미 알면 종이를 남긴다)
    if (item.blueprintId) {
      actions.push({
        label: '도면 읽기',
        color: '#7FD6A8', hoverColor: '#8dffce',
        run: () => {
          const r = CraftingStore.readPaper(item);
          this.setStatus(r.message);
          if (r.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
        },
      });
    }
    // 223차 — 분해: 만든 물건(채비 · 봉돌 · 루어 · 통발 · 장비)을 풀어 재료 일부를 돌려받는다.
    //  분해로 깨치는 도면이면 짜임새를 알게 될 수도 있다. 물건이 사라지므로 한 번 더 묻는다(198차 규칙).
    const scrapBp = CraftingStore.scrapTarget(item);
    if (scrapBp) {
      actions.push({
        label: '분해하기',
        color: '#ffd257', hoverColor: '#ffe9a0',
        run: () => {
          if (this.protectedNow(item)) return;
          this.openChildDialog(new ConfirmDialog(
            this.scene,
            `${item.name} 1개를 분해합니다.\n재료는 일부만 돌아오고 물건은 사라집니다.`,
            () => {
              this.closeChildDialog();
              // 334차 — 창이 떠 있는 사이 물건이 사라졌으면(퀵슬롯 등) 분해하지 않는다
              const cur = InventoryStore.find(item.id);
              if (!cur) { this.setStatus(`${item.name}이(가) 가방에 없습니다.`); this.renderGrid(); return; }
              const r = CraftingStore.scrap(cur);
              if (!r.ok) { this.setStatus(r.reason ?? '분해할 수 없다'); return; }
              const got = r.returned.length ? r.returned.map((x) => `${x.name} ${x.qty}`).join(' · ') : '건진 재료 없음';
              this.setStatus(`분해했다 — ${got}${r.learned ? ` · 도면을 깨쳤다: ${r.bpName}` : ''}`);
              this.renderGrid();
              this.scene.events.emit('inventory-changed');
            },
            () => this.closeChildDialog(),
            { yes: '분해하기', no: '취소', danger: true },
          ));
        },
      });
    }
    // 설치형 (placeKey) — 홈타운 칸 단위 자유 배치 (HOMETOWN_HOME_SPEC)
    if (item.placeKey) {
      actions.push({
        label: '설치하기',
        color: '#ffd257', hoverColor: '#ffe9a0',
        run: () => {
          // 씬(RegionFieldScene)이 수신 — 홈타운이 아니면 씬이 안내를 표시
          this.scene.events.emit('placement-request', item);
          this.cbs.onClose();
        },
      });
    }
    // 통발 아이템 (trapSpecId) — 물가에서 설치 모드 (121차)
    if (item.trapSpecId) {
      actions.push({
        label: '통발 놓기',
        color: '#ffd257', hoverColor: '#ffe9a0',
        run: () => {
          this.scene.events.emit('trap-place-request', item);
          this.cbs.onClose();
        },
      });
    }
    // 410 — 살림 바칸 열기 · 망태기 담그기 · 산 것 넣기. 받는 씬이 있을 때만(가게 · 집 안에는 없다)
    const ev = this.scene.events;
    if (item.id === 'inv_bakkan' && ev.listenerCount('livewell-open-request')) actions.push({ label: '살림통 열기', color: '#ffd257', hoverColor: '#ffe9a0', run: () => { this.cbs.onClose(); ev.emit('livewell-open-request'); } });
    if (LIVE_NET_KIND[item.id] && ev.listenerCount('livenet-place-request')) actions.push({ label: '물에 담그기', color: '#ffd257', hoverColor: '#ffe9a0', run: () => { this.cbs.onClose(); ev.emit('livenet-place-request', item); } });
    if (liveItemToCatch(item)) for (const q of liveTargets()) actions.push({
      label: q.label, color: '#aee8ff', hoverColor: '#ffffff',
      run: () => { const r = bagToWell(item, q.well); playSfx(r.ok ? 'plop' : 'deny'); if (!r.ok) this.setStatus(r.why ?? ''); ev.emit('inventory-changed'); },
    });
    // 화구 아이템 (stoveHeatId) — 뭍 위 조합 설치 (154차 불요리)
    if (item.stoveHeatId) {
      actions.push({
        label: '화구 설치',
        color: '#ffd257', hoverColor: '#ffe9a0',
        run: () => {
          this.scene.events.emit('stove-place-request', item);
          this.cbs.onClose();
        },
      });
    }
    // 미완성 사시미 접시 — '해체하기' (135차): 접시 + 담긴 조각 전부 반환
    if (item.plateWip) {
      const pr = plateWipProgress(item.plateWip);
      actions.push({
        label: '해체하기',
        color: '#ffb45a', hoverColor: '#ffd8a0',
        run: () => {
          const res = InventoryStore.dismantlePlateWip(item.id);
          this.setStatus(res.ok
            ? `접시와 회 조각 ${pr.placed}점을 되돌려 받았습니다.`
            : `해체할 수 없습니다 — ${res.reason ?? ''}`);
          this.renderGrid();
          this.scene.events.emit('inventory-changed');
        },
      });
    }
    // 고급 회 조각/사시미 — '요리하기' (스시 만들기 연계 산출물 — 사용자 지시 2026-08-03. 현재 준비 중 스텁)
    if (item.id.startsWith('inv_sashimi_cut_adv_') || item.id.startsWith('inv_sashimi_plate_adv_')) {
      actions.push({
        label: '요리하기',
        color: '#ffd257', hoverColor: '#ffe9a0',
        run: () => {
          this.setStatus('스시는 아직 만들 수 없습니다.');
        },
      });
    }
    // 문어 통마리 순살 — '삶기' (098차 — 불을 이용한 요리 간이 경로. 삶아야 도마에 올릴 수 있다)
    if (item.id.startsWith('inv_ceph_octo_whole_')) {
      actions.push({
        label: '삶기',
        color: '#ffb45a', hoverColor: '#ffd8a0',
        run: () => {
          const made = InventoryStore.boilOctopus(item.id);
          this.setStatus(made
            ? '삶은 문어를 만들었습니다 — 요리(U) 도마에 올려 다리를 분리하세요'
            : '삶을 수 없습니다 (부패했거나 인벤토리 공간이 부족합니다)');
          this.renderGrid();
        },
      });
    }
    // 내장 부산물 — '만들기' (소모성 밑밥 전환. 추후 통발 미끼 겸용)
    if (item.byproductKind === 'viscera') {
      actions.push({
        label: '만들기',
        color: '#7FD6A8', hoverColor: '#8dffce',
        run: () => {
          const made = InventoryStore.makeChumFromViscera(item.id);
          this.setStatus(made
            ? `${made} 1개를 만들었습니다.`
            : '부패한 내장은 사용할 수 없습니다 — 버리세요');
          this.renderGrid();
          this.scene.events.emit('inventory-changed');
        },
      });
    }
    // 착용 — 그리드의 아이템은 항상 미착용 상태다(착용 아이템은 장비창에만 존재).
    // 해제는 장비창(E)에서 슬롯 우클릭으로 수행한다.
    if (item.equippable && (item.tool === 'net' || item.tool === 'gaff')) {
      // 373 C 뜰채 · 갸프 — 허리 칸(좌 · 우)에 찬다(1인칭에서 곧바로 꺼낸다)
      (['L', 'R'] as const).forEach((side) => {
        actions.push({
          label: side === 'L' ? '허리 왼쪽에 차기' : '허리 오른쪽에 차기',
          run: () => {
            const r = InventoryStore.equipWaist(item.id, side);
            playSfx(r.ok ? 'equip' : 'deny');
            this.setStatus(r.ok ? `${item.name} → 허리(${side === 'L' ? '좌' : '우'})` : r.reason ?? '찰 수 없습니다.');
            this.renderGrid();
            this.scene.events.emit('inventory-changed');
          },
        });
      });
    } else if (item.equippable && item.tool) {
      // 손 도구(낚싯대/뜰채/회칼): 왼손/오른손 선택 착용 — 기존 장비는 그리드로 반환
      (['R', 'L'] as const).forEach((hand) => {
        actions.push({
          label: hand === 'R' ? '오른손 착용' : '왼손 착용',
          run: () => {
            const r = InventoryStore.equipHand(item.id, hand);
            playSfx(r.ok ? 'equip' : 'deny');
            this.setStatus(r.ok
              ? `${item.name} → ${hand === 'R' ? '오른' : '왼'}손 착용 완료`
              : r.reason ?? '착용할 수 없습니다.');
            this.renderGrid();
            this.scene.events.emit('inventory-changed');
          },
        });
      });
    } else if (item.equippable) {
      actions.push({
        label: '착용하기',
        run: () => {
          const r = InventoryStore.equipItem(item.id);
          playSfx(r.ok ? 'equip' : 'deny');
          this.setStatus(r.ok ? `${item.name} 착용 완료` : r.reason ?? '착용할 수 없습니다.');
          this.renderGrid();
          this.scene.events.emit('inventory-changed');
        },
      });
    }
    // 낚싯대 → 채비하기 (Utilization 채비 탭)
    if (item.tool === 'rod') {
      actions.push({ label: '채비하기', run: () => this.cbs.onOpenTackle() });
    }
    actions.push({
      label: '퀵슬롯 등록',
      run: () => {
        this.assignItemId = item.id;
        this.setStatus(`퀵슬롯 등록: 1~8 숫자 키를 눌러 슬롯을 지정하세요 (${item.name})`);
      },
    });
    actions.push({
      label: '전환하기',
      run: () => this.setStatus('전환 기능은 준비중입니다 (예: 어획물 → 미끼 전환).'),
    });
    // 178차 — 「내려놓기」: 할 일이 물건을 **어딘가에 두라고** 할 때 쓰는 행동.
    //  버리기(소멸)와 달리 바닥에 남고 [F]로 회수할 수 있다. 심부름 칸 물건과
    //  이야기가 준 물건에만 붙인다 — 일반 아이템까지 열면 '버리기'와 뜻이 겹친다.
    // 234차 — 퀘스트 칸의 나머지(모으는 물건 · 가족사진)는 바닥에 두지 않는다 — 끝난 뒤에도 바닥에 남아
    //  쓸모없는 퀘스트 물건이 되거나(감사 낮음-2) 진행과 엇갈렸다. 심부름 물건 + 이야기가 준 장비만.
    // 324차 — 짐 무게가 생기면서 「내려놓기」가 버리기와 다른 뜻을 갖는다(무거운 것을 잠깐 두고 간다 — [F]로 다시 줍는다).
    //  퀘스트 칸의 모으는 물건 · 가족사진만 여전히 막는다. 일반 물건은 묶음째 내려놓는다(필드가 수량을 정한다).
    if (item.subCategory === '심부름' || item.category !== 'quest') {
      actions.push({
        label: '내려놓기',
        run: () => {
          if (this.protectedNow(item, 'place')) return;
          const res = { ok: false, message: '여기서는 내려놓을 수 없습니다.' };
          this.scene.events.emit('inventory-place', item, res);
          this.setStatus(res.message);
          if (res.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
        },
      });
    }
    // 버리기/완전제거 — 빨간색 + "정말 버리시겠습니까?" 확인창
    actions.push({
      label: '버리기',
      color: '#ff6b6b', hoverColor: '#ff9a9a',
      run: () => { if (!this.protectedNow(item)) this.confirmDiscard(item, false); },
    });
    actions.push({
      label: '완전제거',
      color: '#ff6b6b', hoverColor: '#ff9a9a',
      run: () => { if (!this.protectedNow(item)) this.confirmDiscard(item, true); },
    });
    actions.push({ label: '취소', run: () => { /* 메뉴만 닫음 */ } });

    // 메뉴는 패널 로컬 좌표로 배치
    const menuW = 150;
    const rowH = 27;
    const menuH = actions.length * rowH + 10;
    let mx = screenX - this.x + 6;
    let my = screenY - this.y + 6;
    if (this.x + mx + menuW > 1270) mx -= menuW + 12;
    if (this.y + my + menuH > 712) my = 712 - this.y - menuH;

    const menu = this.scene.add.container(0, 0);

    // 바깥 클릭 시 메뉴 자동 닫기 — 화면 전체(패널 로컬 좌표 기준 넉넉한 범위)를 덮는
    // 투명 캐처를 메뉴 내용보다 먼저 추가해 뒤에 깔아둔다 (뒤에 추가된 항목 버튼이 우선 클릭됨).
    const outsideCatcher = this.scene.add.rectangle(
      mx - GAME_WIDTH, my - GAME_HEIGHT, GAME_WIDTH * 3, GAME_HEIGHT * 3, 0x000000, 0.001,
    ).setOrigin(0, 0).setInteractive();
    outsideCatcher.on('pointerdown', () => this.closeContextMenu());
    menu.add(outsideCatcher);

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x121418, 0.98);
    bg.fillRect(mx, my, menuW, menuH);
    bg.lineStyle(1.5, 0xc8a060, 0.95);
    bg.strokeRect(mx, my, menuW, menuH);
    menu.add(bg);

    actions.forEach((action, i) => {
      const ry = my + 5 + i * rowH;
      const baseColor = action.color ?? '#F0ECE1';
      const hoverColor = action.hoverColor ?? '#ffe28a';
      const rowBg = this.scene.add.graphics();
      const label = this.scene.add.text(mx + menuW / 2, ry + rowH / 2, action.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: baseColor,
        fontStyle: action.color ? 'bold' : 'normal',
      }).setOrigin(0.5);
      const hit = this.scene.add.rectangle(mx + menuW / 2, ry + rowH / 2, menuW - 10, rowH - 2, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => {
        rowBg.clear();
        rowBg.fillStyle(0xc8a060, 0.25);
        rowBg.fillRect(mx + 5, ry, menuW - 10, rowH - 2);
        label.setColor(hoverColor);
      });
      hit.on('pointerout', () => {
        rowBg.clear();
        label.setColor(baseColor);
      });
      hit.on('pointerdown', () => {
        this.closeContextMenu();
        action.run();
      });
      menu.add([rowBg, label, hit]);
    });

    this.add(menu);
    this.contextMenu = menu;
    this.applyFix();
  }

  // ═══════════════════════════════════════════════
  // 첫 열기 가이드 (188차)
  // ═══════════════════════════════════════════════

  /** 탭 안 슬롯 번호 → 화면 사각형 (스크롤 밖이면 null) */
  private slotScreenRect(slot: number): Phaser.Geom.Rectangle | null {
    const r = this.slotRect(slot);
    return r ? this.localRect(r.x, r.y, SLOT, SLOT) : null;
  }

  /**
   * 191차 — 프롤로그 코치가 짚을 자리: 그 아이템 칸(지금 탭에 보이면) · 아니면 그 아이템의 탭 단추.
   * 착용 중이거나 가방에 없으면 null.
   */
  /** 385 — 그 물건이 지금 보이는 탭에 있나(아니면 가이드는 먼저 탭을 「누르기」로 짚는다) */
  itemTabShown(id: string): boolean {
    const it = InventoryStore.find(id);
    return !!it && it.category === this.currentTab;
  }

  itemGuideRect(id: string): Phaser.Geom.Rectangle | null {
    const it = InventoryStore.find(id);
    if (!it || it.equipped || it.slot === undefined) return null;
    if (it.category !== this.currentTab) return TABS.includes(it.category as InvCategory) ? this.tabRect(it.category as InvCategory) : null;
    return this.slotScreenRect(it.slot);
  }

  private tabRect(tab?: InvCategory): Phaser.Geom.Rectangle {
    const gap = 5, tabH = 30;
    const tabW = (PANEL_W - 28 - gap * (TABS.length - 1)) / TABS.length;
    if (!tab) return this.localRect(14, this.contentTop + 8, PANEL_W - 28, tabH);
    const i = TABS.indexOf(tab);
    return this.localRect(14 + i * (tabW + gap), this.contentTop + 8, tabW, tabH);
  }

  private gridRect(): Phaser.Geom.Rectangle {
    const gridW = GRID_COLS * SLOT + (GRID_COLS - 1) * SLOT_GAP;
    return this.localRect(this.gridX0, this.gridY0, gridW, GRID_VP_BOTTOM - this.gridY0);
  }

  /** 가이드 대상 아이템 — 장비 탭에서 손에 드는 도구(낚싯대) 우선 */
  private tourItem(): InvItem | undefined {
    const gear = InventoryStore.items.filter((i) => i.category === 'gear' && !i.equipped && i.slot !== undefined);
    return gear.find((i) => i.tool === 'rod') ?? gear.find((i) => i.equippable) ?? gear[0];
  }

  private buildTour(): TourOptions {
    let tourId: string | undefined;
    let startSlot = -1;
    const item = (): InvItem | undefined => (tourId ? InventoryStore.find(tourId) : undefined);
    const itemRect = (): Phaser.Geom.Rectangle | null => {
      const it = item();
      return it && !it.equipped && it.slot !== undefined && it.category === this.currentTab ? this.slotScreenRect(it.slot) : null;
    };
    const noItem = (): boolean => !item();
    return {
      id: 'inventory',
      anchor: () => this.panelBounds(),
      alive: () => this.active,
      steps: [
        {
          text: '가방\n가진 물건이 모두 담긴다',
          target: () => this.localRect(14, 4, 120, 26),   // 351 R15 — 창 제목을 가리킨다(창 전체를 짚으면 화살표가 설 자리가 없다)
          onEnter: () => { const it = this.tourItem(); tourId = it?.id; },
        },
        {
          text: '누르기',
          target: () => this.tabRect('tackle'),
          wait: () => this.currentTab === 'tackle',
        },
        {
          text: '누르기',
          target: () => this.tabRect('gear'),
          wait: () => this.currentTab === 'gear',
        },
        {
          text: '끌어 옮기기',
          target: itemRect,
          allow: () => [this.gridRect()],
          skipIf: noItem,
          onEnter: () => { startSlot = item()?.slot ?? -1; },
          wait: () => { const it = item(); return !!it && (it.equipped || it.slot !== startSlot); },
        },
        {
          text: '우클릭',
          target: itemRect,
          skipIf: noItem,
          wait: () => !!this.contextMenu || !!item()?.equipped,
        },
        {
          text: '누르기',
          target: () => (this.contextMenu ? this.contextMenuRect() : itemRect()),
          // 191차 — 말풍선은 아이템 높이에 (우클릭 메뉴는 아래로 펼쳐져 말풍선이 내려가 보였다)
          alignTo: itemRect,
          allow: () => [this.contextMenuRect(), itemRect()],
          skipIf: () => noItem() || !item()?.equippable,
          wait: () => !!item()?.equipped,
        },
        {
          text: '가진 돈\n사고팔 때마다 늘고 준다',
          target: () => this.localRect(14, PANEL_H - 44, PANEL_W - 28, 32),
        },
      ],
    };
  }

  /** 277차 — 「정리」 단추 가이드(가방 가이드를 본 사람에게 한 번) */
  private buildSortTour(): TourOptions {
    const btn = (): Phaser.Geom.Rectangle => this.localRect(this.sortBtnRect.x, this.sortBtnRect.y, this.sortBtnRect.width, this.sortBtnRect.height);
    return {
      id: 'inventory_sort',
      anchor: () => this.panelBounds(),
      alive: () => this.active,
      steps: [
        {
          // 326차 — 누르면 순서를 고른다(종류 · 이름순 / 무거운 것부터)
          text: '누르기',
          target: () => contextMenuRectOf(this.sortMenu) ?? btn(),
          allow: () => { const m = contextMenuRectOf(this.sortMenu); return m ? [btn(), m] : [btn()]; },
          onEnter: () => { this.sortedOnce = false; },
          wait: () => this.sortedOnce,
        },
      ],
    };
  }

  /** 334차 — Delete 키 버리기 안내(가방 가이드를 본 사람에게 한 번). 버리는 일이라 직접 해 보게 하지는 않는다 */
  private buildDeleteTour(): TourOptions {
    return {
      id: 'inventory_delete',
      anchor: () => this.panelBounds(),
      alive: () => this.active,
      steps: [
        {
          text: '고른 뒤 Delete\n버릴지 한 번 묻는다',
          target: () => this.gridRect(),
        },
      ],
    };
  }

  /** 열린 우클릭 메뉴의 화면 사각형 */
  private contextMenuRect(): Phaser.Geom.Rectangle | null {
    if (!this.contextMenu) return null;
    const b = this.contextMenu.getBounds();
    return new Phaser.Geom.Rectangle(b.x, b.y, b.width, b.height);
  }

  private closeContextMenu(): void {
    this.contextMenu?.destroy();
    this.contextMenu = undefined;
  }

  // ═══════════════════════════════════════════════════
  // 334차 — 고른 아이템 · Delete 키 · 이 창이 띄운 확인 창
  // ═══════════════════════════════════════════════════

  /** 아이템을 고른다 — 하단 요약 줄(남은 시간 실시간)과 칸 모서리 꺾쇠 */
  private selectItem(item: InvItem): void {
    this.selectedItemId = item.id;
    this.statusText.setText(this.itemSummaryLine(item));
    this.footerText.setText(`보유 재화  ${GameState.player.inventory.coins.toLocaleString()} 원`);
    this.summaryItemId = item.condition ? item.id : null;
    this.paintSelection();
  }

  /** 고른 것을 푼다. `blankSummary` — 요약 줄도 비운다(탭을 바꿨을 때 — 다른 탭 아이템의 요약이 남으면 아직 고른 것처럼 읽힌다) */
  private clearSelection(blankSummary = false): void {
    const had = this.selectedItemId !== null;
    this.selectedItemId = null;
    this.selG?.clear();
    if (blankSummary && had) { this.summaryItemId = null; this.statusText?.setText(''); }
  }

  /** 고른 아이템 — 지금 탭의 그리드에 실제로 있는 것만(착용했거나 팔렸거나 다 쓴 것은 없다고 본다) */
  private selectedItem(): InvItem | undefined {
    if (!this.selectedItemId) return undefined;
    const it = InventoryStore.find(this.selectedItemId);
    if (!it || it.id !== this.selectedItemId || it.equipped || it.category !== this.currentTab) return undefined;
    return InventoryStore.itemAtSlot(this.currentTab, it.slot) === it ? it : undefined;
  }

  /**
   * 고른 칸 표식 — 네 모서리 꺾쇠(호버의 초록 테 · 귀속의 금색 테와 모양으로 갈린다).
   * 아이템이 이 탭에서 사라졌으면 고른 것을 풀고, 스크롤로 가려진 칸이면 그리지 않는다.
   */
  private paintSelection(): void {
    const g = this.selG;
    if (!g?.active) return;
    g.clear();
    if (!this.selectedItemId) return;
    const it = this.selectedItem();
    if (!it) { this.selectedItemId = null; return; }
    const r = this.slotRect(it.slot);
    if (!r) return;
    // 335차 — 황동 꺾쇠(먹선 한 겹 위). 옛 = 흰 꺾쇠
    paintBrackets(g, r.x, r.y, SLOT, SLOT, { len: 12, thick: 2, out: 2 });
  }

  /** 고른 아이템이 스크롤 밖이면 보이게 민다 — 확인 창이 묻는 대상이 눈에 보여야 한다 */
  private revealSlot(slot: number): void {
    const row = Math.floor(slot / GRID_COLS);
    let next = this.scrollRow;
    if (row < this.scrollRow) next = row;
    else if (row >= this.scrollRow + this.rowsVisible) next = row - this.rowsVisible + 1;
    next = Phaser.Math.Clamp(next, 0, this.maxScrollRow);
    if (next !== this.scrollRow) { this.scrollRow = next; this.renderGrid(); }
  }

  /** 이 창보다 위에 다른 창(나중에 누른 창 · 손질 · 확인 창 같은 모달)이 있는가 — Delete는 「보고 있는 창」에서만 듣는다 */
  private otherPanelOnTop(): boolean {
    for (const p of DraggablePanel.open) {
      if (p === this || !p.active || !p.visible || p.scene !== this.scene) continue;
      if (p.depth > this.depth) return true;
    }
    return false;
  }

  /**
   * Delete = 고른 아이템 「버리기」(하나) · Shift+Delete = 「완전제거」(가진 것 전부) — 우클릭 메뉴와 같은 확인 창을 거친다.
   * 듣지 않는 때: 누르고 있는 반복 · 체험 가이드 중 · 글 칸 입력 중 · 끄는 중 · 이미 묻는 창이 떠 있을 때 · 다른 창이 위에 있을 때.
   */
  private onDeleteKey(ev: KeyboardEvent): void {
    if (!this.active || !this.visible || !this.scene) return;
    if (ev.repeat || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (GuideTour.blocksKey('Delete')) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) return;
    if (this.itemDrag || this.thumbDrag) return;
    if (this.childDialog?.active) return;
    if (this.otherPanelOnTop()) return;
    const item = this.selectedItem();
    if (!item) return;
    this.closeContextMenu();
    this.closeSortMenu();
    if (this.protectedNow(item)) return;
    this.revealSlot(item.slot);
    this.confirmDiscard(item, ev.shiftKey);
  }

  /** 이 창이 띄우는 확인 · 수량 창은 한 번에 하나 — 앞의 것이 남아 있으면 닫고 연다 */
  private openChildDialog<T extends DraggablePanel>(dlg: T): T {
    this.closeChildDialog();
    this.closeContextMenu();
    this.childDialog = dlg;
    this.scene.add.existing(dlg);
    return dlg;
  }

  /** 띄운 확인 창을 닫는다(없으면 false). 「예」 · 「아니오」 · ✕ · ESC · 가방 닫기가 모두 이 길로 온다 */
  private closeChildDialog(): boolean {
    const d = this.childDialog;
    this.childDialog = null;
    if (!d?.active) return false;
    d.destroy();
    return true;
  }

  /**
   * ESC 위임 1 — 이 창이 띄운 확인 창(모달 · 화면 맨 위)만 닫는다.
   * 씬은 **어느 창이 맨 위든** 이것부터 묻는다(가방이 다른 창 아래에 있어도 확인 창은 화면 맨 위에 있다).
   */
  closeModalChild(): boolean {
    return this.closeChildDialog();
  }

  /**
   * ESC 위임 2 — 이 창이 맨 위일 때: 확인 창 → 우클릭 메뉴 → 「정리」 메뉴 → 퀵슬롯 등록 대기 순으로 하나씩 접는다.
   * 접을 것이 없으면 false(씬이 가방을 닫는다).
   */
  onEscIntercept(): boolean {
    if (this.closeChildDialog()) return true;
    if (this.contextMenu) { this.closeContextMenu(); return true; }
    if (this.sortMenu?.active) { this.closeSortMenu(); return true; }
    if (this.assignItemId) {
      this.assignItemId = null;
      this.setStatus('퀵슬롯 등록이 취소되었습니다.');
      return true;
    }
    return false;
  }

  /**
   * 219차 — 프롤로그에 아직 필요한 물건(대 · 릴 · 사진 · 오징어)은 버리기 · 먹기 · 내려놓기를 막는다(진행 막힘 방지).
   * 234차 — 이야기 전체로 넓혔다(`QuestItemGuard` — 맡은 얼음 상자 · 타 보기 전의 어촌계 자전거 · 가족사진).
   *  내려놓기(`place`)는 프롤로그만 본다 — 맡은 물건을 정해진 자리에 내려놓는 것이 바로 그 일이라 장면이 판단한다.
   */
  private protectedNow(item: InvItem, action: 'place' | 'lose' = 'lose'): boolean {
    const why = action === 'place'
      ? (prologueProtects(item.id) ? PROLOGUE_PROTECT_MSG : null)
      : itemKeepReason(item.id);
    if (!why) return false;
    this.setStatus(why);
    return true;
  }

  /**
   * 버리기/완전제거 확인창 — "정말 버리시겠습니까?" 예/아니오.
   * 334차 — 우클릭 메뉴와 Delete 키가 **같은 창 하나**를 쓴다(`openChildDialog` — 겹쳐 뜨지 않는다).
   *  「예」를 누르는 순간 다시 본다 — 창이 떠 있는 사이 퀵슬롯 · 다른 사람과의 거래로 물건이 줄거나 사라질 수 있다.
   */
  private confirmDiscard(item: InvItem, all: boolean): void {
    const blockedMsg = (it: InvItem): string | null =>
      // 쿨러는 내용물(어획/해수·얼음/밑밥)이 있으면 버릴 수 없다 (유실 방지)
      // 280차 — 바칸도 같은 어창이다(마지막 그릇일 때만 막는다)
      InventoryStore.coolerRemovalBlocked(it.id, all ? it.qty : 1)
        ? '통에 담긴 것이 있습니다 — 먼저 비우세요'
        : null;
    const blocked = blockedMsg(item);
    if (blocked) { this.setStatus(blocked); return; }
    const detail = item.unitG ? (all ? ` (${qtyWord(item, item.qty)})` : ` ${qtyWord(item, 1)}`)
      : all && item.qty > 1 ? ` (전체 ${item.qty}개)` : all ? '' : ' 1개';
    // 234차 — 이야기가 준 귀속 물건(`qr_*` 장비 등)은 다시 얻을 길이 없다 — 그 사실을 적고 버튼도 행동 이름으로(198차 규칙)
    const once = !!item.bound;
    this.openChildDialog(new ConfirmDialog(
      this.scene,
      once
        ? `${item.name}${detail}\n이야기에서 받은 물건이라 버리면 다시 얻을 수 없습니다.`
        : `정말 버리시겠습니까?\n${item.name}${detail}`,
      () => {
        this.closeChildDialog();
        const cur = InventoryStore.find(item.id);
        if (!cur) { this.setStatus(`${item.name}이(가) 가방에 없습니다.`); this.renderGrid(); return; }
        if (this.protectedNow(cur)) return;
        const nowBlocked = blockedMsg(cur);
        if (nowBlocked) { this.setStatus(nowBlocked); return; }
        InventoryStore.removeItem(cur.id, all);
        playSfx('discard');
        this.setStatus(all
          ? `${item.name}을(를) 완전히 제거했습니다.`
          : `${item.name} 1개를 버렸습니다.`);
        this.renderGrid();
        this.scene.events.emit('inventory-changed');
      },
      () => this.closeChildDialog(),
      once ? { yes: '버리기', no: '취소', danger: true } : undefined,
    ));
  }

  /**
   * 243차 — 포장하기: 낱개 `units`개 + 포장 용기 1개 → 팩 1개. 두 팩 이상 담을 수 있으면 몇 팩을 담을지 묻는다.
   * 용기가 없거나 낱개가 모자라면 까닭만 알린다(메뉴는 늘 보인다 — 「팩으로 담을 수 있다」는 것을 보여 주려고).
   */
  private askPack(item: InvItem): void {
    const p = packOfLoose(item.id);
    if (!p) return;
    const trays = InventoryStore.find(FARM_PACK_CONTAINER)?.qty ?? 0;
    const max = Math.floor(Math.min(item.qty / p.pack.units, trays));
    const perPack = looseCountKo(item.id, p.pack.units);
    if (trays < 1) { playSfx('deny'); this.setStatus(`포장 용기가 없습니다 — 생활용품점에서 팝니다 (한 팩에 ${perPack} + 용기 1개)`); return; }
    if (max < 1) { playSfx('deny'); this.setStatus(`한 팩을 채우려면 ${perPack} 필요 (지금 ${looseCountKo(item.id, item.qty)})`); return; }
    const done = (n: number): void => {
      const r = InventoryStore.packProduce(item.id, n);
      playSfx(r.ok ? 'pack' : 'deny');
      this.setStatus(r.ok ? `포장했습니다 — ${r.name} ${r.qty}개 (${looseCountKo(item.id, r.used ?? 0)} · 용기 ${r.qty}개)` : (r.reason ?? '포장할 수 없습니다'));
      if (r.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
    };
    if (max === 1) { done(1); return; }
    this.openChildDialog(new QuantityDialog(this.scene, {
      itemName: p.pack.nameKo, unitPrice: 0, maxQty: max, initialQty: max,
      actionLabel: '포장', confirmLabel: '포장하기',
      subText: `한 팩 = ${perPack} + 용기 1개 · 최대 ${max}팩`,
      totalFor: (q) => `${looseCountKo(item.id, q * p.pack.units)} · 용기 ${q}개를 씁니다`,
      onConfirm: (q) => { this.closeChildDialog(); done(q); },
      onCancel: () => this.closeChildDialog(),
    }));
  }

  /** 284차 — 봉지 담기: 크기 하나를 골랐다 → 몇 봉지(낱알 · 곡물 봉투가 되는 만큼) */
  private askBag(item: InvItem, bagBaseId: string, grams: number, bagName: string): void {
    const bags = InventoryStore.find(FARM_BAG_CONTAINER)?.qty ?? 0;
    const per = Math.max(1, Math.round(grams / (item.unitG ?? 1)));
    const max = Math.floor(Math.min(item.qty / per, bags));
    if (bags < 1) { playSfx('deny'); this.setStatus(`곡물 봉투가 없습니다 — 생활용품점 · 방앗간에서 팝니다 (한 봉지에 ${gramsText(grams)} + 봉투 1장)`); return; }
    if (max < 1) { playSfx('deny'); this.setStatus(`한 봉지를 채우려면 ${gramsText(grams)}이 필요합니다 (지금 ${gramsText(item.qty * (item.unitG ?? 1))})`); return; }
    const done = (n: number): void => {
      const r = InventoryStore.bagProduce(item.id, bagBaseId, n);
      playSfx(r.ok ? 'pack' : 'deny');
      this.setStatus(r.ok ? `봉지에 담았습니다 — ${r.name} ${r.qty}개 (${gramsText(r.usedG ?? 0)} · 봉투 ${r.qty}장)` : (r.reason ?? '담을 수 없습니다'));
      if (r.ok) { this.renderGrid(); this.scene.events.emit('inventory-changed'); }
    };
    if (max === 1) { done(1); return; }
    this.openChildDialog(new QuantityDialog(this.scene, {
      itemName: bagName, unitPrice: 0, maxQty: max, initialQty: max,
      actionLabel: '봉지 담기', confirmLabel: '담기',
      subText: `한 봉지 = ${gramsText(grams)} + 곡물 봉투 1장 · 최대 ${max}봉지`,
      totalFor: (q) => `${gramsText(q * grams)} · 봉투 ${q}장을 씁니다`,
      onConfirm: (q) => { this.closeChildDialog(); done(q); },
      onCancel: () => this.closeChildDialog(),
    }));
  }

  // ═══════════════════════════════════════════════════
  // 하단 재화 표시 + 상태 메시지
  // ═══════════════════════════════════════════════════
  private buildFooter(): void {
    this.statusText = this.scene.add.text(PANEL_W / 2, PANEL_H - 66, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#BABFC9',
      wordWrap: { width: PANEL_W - 40 }, align: 'center',
    }).setOrigin(0.5);
    this.add(this.statusText);

    const fy = PANEL_H - 44;
    const bar = this.scene.add.graphics();
    paintInsetSlot(bar, 14, fy, PANEL_W - 28, 32);
    bar.fillStyle(UI.brassDark, 1);
    bar.fillRect(14, fy, PANEL_W - 28, 1); bar.fillRect(14, fy + 31, PANEL_W - 28, 1); bar.fillRect(14, fy, 1, 32); bar.fillRect(PANEL_W - 15, fy, 1, 32);
    this.add(bar);

    this.footerText = this.scene.add.text(PANEL_W / 2, fy + 16,
      `보유 재화  ${GameState.player.inventory.coins.toLocaleString()} 원`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: UI_TEXT.accent, fontStyle: 'bold',
      }).setOrigin(0.5);
    this.add(this.footerText);
    // 324차 — 짐 무게: 재화 줄(금테 띠) 왼쪽 안쪽. 40 · 55 · 70kg을 넘을 때마다 색이 바뀐다(흰 → 노랑 → 주황 → 빨강)
    this.weightText = this.scene.add.text(24, fy + 16, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    this.add(this.weightText);
    this.weightBarY = fy + 25;
    this.weightBar = this.scene.add.graphics();
    this.add(this.weightBar);
    this.refreshWeight();
    this.buildSortButton(fy);
  }

  /** 324차 — 짐 무게 글을 다시 쓴다(가방이 바뀔 때마다). 재화 글과 겹치지 않게 단계 말은 무게 아래가 아니라 색으로만 전한다 */
  private refreshWeight(): void {
    if (!this.weightText) return;
    GameState.refreshCarryWeight();
    const enc = GameState.encumbrance;
    this.weightText.setText(`짐 ${carryWeightText(GameState.carriedWeightG)}`);
    this.weightText.setColor(ENCUMBRANCE_COLOR[enc.stage]);
    // 351 R15 — 눈금 막대: 구간 색(가벼움 · 느려짐 · 못 달림 · 못 움직임) + 지금 무게 표시
    const E = TUNING.encumbrance, top = E.maxKg * 1.2, W = 104, x0 = 24, y = this.weightBarY;
    const g = this.weightBar; g.clear();
    const seg = (a: number, b: number, col: number): void => { g.fillStyle(col, 0.9); g.fillRect(x0 + Math.round((a / top) * W), y, Math.max(1, Math.round(((b - a) / top) * W)), 3); };
    seg(0, E.freeKg, 0x8fa39a); seg(E.freeKg, E.heavyKg, 0xffd257); seg(E.heavyKg, E.maxKg, 0xff9a3c); seg(E.maxKg, top, 0xff5a4a);
    const mx = x0 + Math.round(Math.min(1, enc.totalKg / top) * W);
    g.fillStyle(0x0b0f14, 1); g.fillRect(mx - 1, y - 2, 3, 7);
    g.fillStyle(0xffffff, 1); g.fillRect(mx, y - 1, 1, 5);
  }

  /** 324차 — 짐 무게 가이드(가방 가이드를 본 사람에게 한 번) */
  private buildWeightTour(): TourOptions {
    const rect = (): Phaser.Geom.Rectangle => this.localRect(18, PANEL_H - 44, 120, 32);
    return {
      id: 'inventory_weight',
      anchor: () => this.panelBounds(),
      alive: () => this.active,
      steps: [
        {
          text: '짐 무게\n무거우면 걸음이 느려진다',
          target: rect,
        },
      ],
    };
  }

  /**
   * 277차 — 「정리」 단추. 재화 줄(금테 띠) 오른쪽 안쪽에 둔다 — 패널 콘텐츠에 붙인 자리라 화면 끝 상수가 아니다(절대 규칙 10).
   * 누르면 지금 탭만 정리한다(`InventoryStore.sortCategory` + `InventorySort` 순서).
   */
  private buildSortButton(fy: number): void {
    const w = 56, h = 24;
    const x = PANEL_W - 14 - 6 - w, y = fy + 4;
    this.sortBtnRect.setTo(x, y, w, h);
    const g = this.scene.add.graphics();
    const paint = (hover: boolean): void => {
      g.clear();
      g.fillStyle(UI.edge, 1); g.fillRect(x, y, w, h);
      g.fillStyle(hover ? UI.brassMid : UI.bevelHi, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle(hover ? 0x303746 : UI.raised, 1); g.fillRect(x + 2, y + 2, w - 4, h - 4);
    };
    paint(false);
    const label = this.scene.add.text(x + w / 2, y + h / 2, '정리', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#F0ECE1', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => { paint(true); label.setColor('#ffffff'); });
    hit.on('pointerout', () => { paint(false); label.setColor('#F0ECE1'); });
    hit.on('pointerdown', () => this.openSortMenu());
    this.add([g, label, hit]);
  }

  /**
   * 326차 — 「정리」 순서 메뉴(단추 위로 펼쳐진다). 종류 · 이름순(277) / 무거운 것부터(324 과적 — 내려놓을 것을 앞에).
   * 메뉴는 공용 `openContextMenu` — 바깥을 누르면 접힌다.
   */
  private openSortMenu(): void {
    if (this.itemDrag) return;
    this.closeContextMenu();
    this.closeSortMenu();
    const r = this.sortBtnRect;
    const MENU_W = 150, MENU_H = 2 * 27 + 10;
    this.sortMenu = openMenu(this.scene, this.x + r.right - MENU_W - 6, this.y + r.y - MENU_H - 10, [
      { label: '종류 · 이름순', run: () => { this.sortMenu = null; this.sortCurrentTab('kind'); } },
      { label: '무거운 것부터', run: () => { this.sortMenu = null; this.sortCurrentTab('weight'); } },
    ], MENU_DEPTH_OVER_PANELS);
  }

  private closeSortMenu(): void {
    if (this.sortMenu?.active) this.sortMenu.destroy();
    this.sortMenu = null;
  }

  /** 277차 — 지금 탭 정리: 비슷한 물건끼리(무리 순서) → 이름 가나다 · 알파벳 순 · 326차 — 또는 무거운 것부터 */
  private sortCurrentTab(mode: 'kind' | 'weight' = 'kind'): void {
    if (this.itemDrag) return;
    this.closeContextMenu();
    const moved = InventoryStore.sortCategory(this.currentTab, mode === 'weight' ? inventoryWeightCompare() : inventorySortCompare());
    this.sortedOnce = true;
    restoreHandCursor(this.scene);
    if (moved === 0) {
      this.setStatus('이미 정리되어 있습니다.');
      return;
    }
    playSfx('item_move');
    this.scrollRow = 0;
    GameState.markDirty();
    this.renderGrid();
    this.scene.events.emit('inventory-changed');
    this.setStatus(mode === 'weight' ? '무거운 것부터 앞에 놓았습니다.' : '비슷한 물건끼리 모아 이름 순으로 정리했습니다.');
  }

  /**
   * 섭취 효과 적용 (125차 — SPEC §4-3). 회복치가 없는 아이템은 종전처럼 소모만 하고 안내한다.
   * '나쁨' 상태 음식은 식중독 롤(§5) — 상한 음식이 상태이상의 실제 발생 소스다.
   */
  /**
   * 섭취·사용 효과 적용 (129차 P7 확장 — 피로 회복·보양식 버프·카페인 리바운드·구급품 치료).
   * 수치는 `data/ItemVitals.ts` 한 곳에서 오고, 이 함수는 **적용과 안내 문구**만 맡는다.
   * ⚠ `fatigueRestore` 는 **양수 = 피로 감소**(상점 설명의 '피로 −20').
   */
  private applyIntakeOf(item: InvItem, verb = '섭취'): string {
    const h = item.hungerRestore ?? 0;
    const w = item.hydrationRestore ?? 0;
    const hp = item.hpRestore ?? 0;
    const fa = item.fatigueRestore ?? 0;
    const parts: string[] = [];

    // 구급품 — 종류가 맞는 상태이상을 전부 치료. 걸린 게 없으면 소모하지 않았어야 하나,
    // 소모는 호출측에서 이미 일어났으므로 여기서는 "치료할 게 없었다"고 정확히 알린다.
    if (item.cureKind) {
      const r = GameState.applyRemedy(item.cureKind, item.medicQuality ?? 1);
      if (r.cured.length === 0) {
        return `${item.name} — 지금 치료할 증상이 없습니다.`;
      }
      parts.push(`${r.cured.length}건 치료`);
      if (r.relapsed.length > 0) parts.push('일부 재발');
    }

    // 190차 — 집 식탁 앞 의자에 앉아 먹으면 허기가 더 찬다(제대로 차린 끼니)
    const tableBonus = verb === '섭취' && h > 0 && GameState.mealAtTable ? Math.max(1, Math.round(h * TABLE_MEAL_BONUS)) : 0;
    if (h || w || hp || fa) GameState.applyIntake(h + tableBonus, w, hp, fa);
    if (h) parts.push(`허기 ${h > 0 ? '+' : ''}${h}`);
    if (tableBonus) parts.push(`식탁에서 먹었다 +${tableBonus}`);
    if (w) parts.push(`수분 ${w > 0 ? '+' : ''}${w}`);
    if (hp) parts.push(`체력 ${hp > 0 ? '+' : ''}${hp}`);
    if (fa) parts.push(`피로 ${fa > 0 ? '-' : '+'}${Math.abs(fa)}`);

    // 188차 — 갓 만든 따뜻한 요리(불요리 완성품)는 몸을 녹인다 — 오한 해제 + 보온(불 쬐기·침대와 같은 효과)
    if (verb === '섭취' && (item.dishInstance || item.dish) && item.condition !== 'spoiled' && item.condition !== 'bad' && item.condition !== 'chilled' && item.condition !== 'frozen') {
      const cured = GameState.warmUp(Math.round(TUNING.status.warmBuffMin / 2));
      parts.push(cured.length ? '몸이 녹았다 — 오한이 가라앉았다' : '몸이 따뜻해졌다');
    }
    // 404차 — 요리 효과(덜 지침 · 활력 · 포만감 · 뜨끈한 속 · 섬의 밥상)는 몸에 걸린다(종류마다 하나). 상한 요리는 없다
    if (verb === '섭취' && item.condition !== 'spoiled' && item.condition !== 'bad') {
      for (const e of dishEffectsOf(item)) { GameState.applyFoodEffect(e); parts.push(e.nameKo); }
    }
    // 보양식 — 드레인 감소 버프 (활동 시간 기준)
    if (item.drainBuffMult && item.drainBuffMin) {
      GameState.applyDrainBuff(item.drainBuffMult, item.drainBuffMin * 60_000);
      parts.push(`${item.drainBuffMin}분간 소모 -${Math.round((1 - item.drainBuffMult) * 100)}%`);
    }
    // 카페인 리바운드 — 활동 시간 뒤 피로가 되돌아온다(오프라인으로 피할 수 없다)
    if (item.fatigueRebound && item.fatigueReboundMin) {
      GameState.scheduleFatigueRebound(item.fatigueRebound, item.fatigueReboundMin * 60_000);
      parts.push(`${item.fatigueReboundMin}분 뒤 피로 +${item.fatigueRebound}`);
    }

    let msg = parts.length === 0
      ? `${item.name}을(를) ${verb === '사용' ? '사용했습니다' : '맛있게 먹었습니다'}.`
      : `${item.name} — ${parts.join(' · ')}`;
    if (item.category === 'food' && item.condition === 'bad'
      && GameState.rollStatus('food_poison', 0.3)) {
      msg += ' · 배가 아프기 시작한다… (식중독)';
    } else if (item.toxin && verb === '섭취'
      && GameState.rollStatus('food_poison', TUNING.forage.toxinPoisonChance)) {
      // 229차 — 패류독소는 익혀도 남는다(사용자 지정 — 채취는 되지만 먹으면 일정 확률로 식중독)
      msg += ' · 속이 뒤틀린다… 패류독소다 (식중독)';
    }
    return msg;
  }

  private setStatus(msg: string): void {
    this.summaryItemId = null;   // 다른 안내(퀵슬롯/착용 등)로 전환 — 요약 실시간 갱신 해제
    this.statusText.setText(msg);
    this.footerText.setText(`보유 재화  ${GameState.player.inventory.coins.toLocaleString()} 원`);
  }

  /**
   * 선택 아이템 요약 라인 — "이름 · 소분류 · 신선도 · 남은 시간".
   * 소모성 재료(condition 보유)는 **다음 상태까지 남은 시간**을 병기.
   * 종착(부패)/시계 정지(쿨러·시각 없음)는 상태 문구로 대체.
   */
  private itemSummaryLine(item: InvItem): string {
    let line = `${item.name}  ·  ${item.subCategory}`;
    // 어획물 희귀도(116차 ⑤) — 평균 대비 길이 비율 등급 병기
    if (item.speciesId && item.lengthCm) {
      const rr = fishRarity(item.speciesId, item.lengthCm);
      line = line + `  [${rr.ratio.toFixed(2)}×, ${rr.label}]`;
    }
    if (item.condition) {
      refreshCondition(item);   // 지연 갱신 — 클릭 시점 실상태
      line += `  ·  ${condLabel(item)}`;
      if (CONDITION_NEXT[item.condition] === null) {
        line += '  ·  종착 상태';
      } else {
        const remain = conditionRemainMs(item);
        line += Number.isFinite(remain)
          ? `  ·  다음 상태까지 ${this.compactRemain(remain)}`
          : '  ·  변질 정지';
      }
    }
    return line;
  }

  /** 카운트다운 압축 — 상위 0단위(00일/00시)는 생략 ("07분 36초") */
  private compactRemain(ms: number): string {
    return formatDhms(ms).replace(/^(00일 )?(00시 )?/, '') || formatDhms(ms);
  }

  override destroy(fromScene?: boolean): void {
    // 334차 — 띄워 둔 확인 창을 같이 닫는다(가방만 닫히고 확인 창이 남아 사라진 가방을 고치던 길).
    //  씬이 내려가며 지울 때는 씬이 그 창도 지운다 — 여기서는 손을 뗀다
    if (fromScene) this.childDialog = null; else this.closeChildDialog();
    this.selectedItemId = null;
    this.closeSortMenu();
    this.freshnessTimer?.remove();
    this.freshnessTimer = undefined;
    if (this.keyHandler) {
      this.scene?.input?.keyboard?.off('keydown', this.keyHandler);
      this.keyHandler = undefined;
    }
    this.scene?.input?.off('pointermove', this.itemDragMove);
    this.scene?.input?.off('pointerup', this.itemDragUp);
    this.scene?.input?.off('wheel', this.wheelHandler);
    this.scene?.input?.off('pointermove', this.barMoveHandler);
    this.scene?.input?.off('pointerup', this.barUpHandler);
    this.scene?.events?.off('inventory-changed', this.onExternalChange, this);
    this.itemDrag?.ghost?.destroy();
    super.destroy(fromScene);
  }
}
