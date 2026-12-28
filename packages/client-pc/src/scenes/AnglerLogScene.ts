/**
 * @file AnglerLogScene.ts
 * @description 도감 & 조과첩 씬 — 어종/해양생물/아이템 위키 + 조과 기록
 *
 * 모든 도감 탭은 DiscoveryStore(발견 기록) 기반 —
 * 한 번이라도 조우(어획/포획/채집/취득)한 항목만 공개하고, 미발견은 실루엣/???로 가린다.
 */

import Phaser from 'phaser';
import { paintPixelClose } from '../ui/HudPanelStyle.js';
import { GameState } from '../store/GameState.js';
import {
  FISH_DATABASE, getSpotById, SHORE_CREATURE_DATABASE,
  DISCOVERY_SOURCE_LABEL, REGION_AREA_NODES, WORLD_NODE_DATABASE, getRegionById,
  FIRE_RECIPES, RECIPE_LORE, isVariantRecipe, dishVariantCandidates, dishDiscoveryId, dishDiscoveryName, dishBaseName,
  dishVariantKind, dishDiscoveryIdsFor,
  resolveLegal, formatSeasons,
  REGIONAL_SPECIALTIES, isRegionOpenAtChapter, type RegionalSpecialtyDef,   // 295차 — 특산 탭
  festivalsOfSpecialty, festivalPeriodLabel,   // 298차 — 축제,
  kstParts,
} from '@tra/core';
import { recipeKnown } from '../data/RecipeUnlock.js';   // 295차
import { isAllRegionsOpen } from '../dev/DevMode.js';   // 295차 — 특산 탭도 dev 모든 지역 열기
import type { ShoreCreatureCategory, DiscoveryKind, ShoreCreature, DishVariantKind, RegionalSpecialtyDef as SpecialtyDefT } from '@tra/core';
import { isWildGreen, getCreatureById, forageBehaviorOf, monthRangeKo, WILD_FLOWER_DATABASE, type WildFlowerSpecies, type FlowerSpotKind } from '@tra/core';   // 300차 — 실루엣 그림 고르기 · 314차 산나물 탭
import { TideLoreStore } from '../store/TideLoreStore.js';
import { DiscoveryStore } from '../store/DiscoveryStore.js';
import { GuideTour, maybeStartTour, type TourOptions } from '../ui/GuideTour.js';
import { StoryStore } from '../store/StoryStore.js';
import { FISH_TEXTURE, fitFishTexture, resolveFishTexture } from '../data/FishTextures.js';
import { itemWikiByCategory, type WikiItemEntry } from '../data/WikiCatalog.js';
import { ItemDetailPanel } from '../ui/ItemDetailPanel.js';
import { restoreHandCursor } from '../ui/DraggablePanel.js';
import type { InvItem } from '../store/InventoryStore.js';
import { createItemIcon, itemArtKeyOf, itemImageKeyOf, ensurePressedTexture } from '../ui/ItemIcon.js';
import { FloraStore } from '../store/FloraStore.js';   // 356 C — 들꽃 칸(꺾어 본 종 · 압화)
import { CATEGORY_LABEL } from '../store/InventoryStore.js';
import type { InvCategory } from '../store/InventoryStore.js';
import { clampTextWidth } from '../ui/TextFit.js';
import { fadeOutThen } from './SceneFade.js';
import { ensureForageDotTextures, forageSpotTexKey, forageTexKey } from './field/ForageSystem.js';

type LogTab = 'encyclopedia' | 'creatures' | 'wildgreens' | 'items' | 'dishes' | 'specialty' | 'history';   // 295차 — 특산 · 314차 — 산나물

/**
 * 도감 탭 줄 — 탭 버튼과 첫 열기 가이드가 같은 표를 쓴다.
 * 314차 — 산나물을 「해양생물」에서 갈라 「산나물」 탭으로(사용자 지적 「어종 카테고리에 왜 산나물이 같이 있는 건지」).
 */
const LOG_TABS: { key: LogTab; label: string; w: number }[] = [
  { key: 'encyclopedia', label: '어종 도감',     w: 140 },
  { key: 'creatures',    label: '해양생물',      w: 130 },
  { key: 'wildgreens',   label: '들풀',          w: 100 },   // 314차 산나물 → 356 C 「들풀」(산나물 · 들꽃 갈래 칩)
  { key: 'items',        label: '아이템',        w: 120 },   // 300차 — 「아이템 위키」 → 「아이템」(사용자 지시)
  { key: 'dishes',       label: '요리',          w: 100 },
  { key: 'specialty',    label: '특산',          w: 90 },   // 295차 — 지역 특산(얻어 본 것)
  { key: 'history',      label: '나의 조과 기록', w: 160 },
];
const LOG_TAB_X0 = 60;
const LOG_TAB_GAP = 10;

/** 314차 — 산나물 거두는 손놀림(도감 카드 한 줄) */
const WILD_GREEN_HOW_KO: Record<string, string> = { leaf: '잎을 뜯는다', root: '뿌리를 캔다', shoot: '새순을 꺾는다' };

/** 356 C — 「들풀」 탭 갈래 */
type WildSub = 'greens' | 'flowers';
const WILD_SUBS: { key: WildSub; label: string }[] = [
  { key: 'greens', label: '산나물' },
  { key: 'flowers', label: '들꽃' },
];
/** 356 C — 들꽃 군락 자리(도감 한 줄 · 미발견 힌트) */
const FLOWER_SPOT_KO: Record<FlowerSpotKind, string> = {
  dune: '모래언덕', rock: '갯바위 위', roadside: '길가 풀밭', meadow: '들판', hill: '산자락',
};

/** 255차 — 요리 도감: 변형 레시피의 주재료 갈래별 목록 부제 · 미발견 힌트 (조개탕에 「다른 어종을」은 틀린 말이다) */
const DISH_KIND_SUB: Record<DishVariantKind, string> = {
  fish: '주재료 어종별 변형', squid: '오징어 종류별 변형', eel: '장어 종류별 변형', shellfish: '조개 종류별 변형',
  veg: '나물 종류별 변형',   // 285차 — 나물 볶음(토란대 들깨볶음 …)
};

/** 해양생물 카테고리 라벨 (위키 카드용) — 188차: 카테고리 이모지 폐기, 생물 도트 그림으로(§8-8) */
const CREATURE_CAT_LABEL: Record<ShoreCreatureCategory, string> = {
  shellfish: '조개류', crustacean: '갑각류', cephalopod: '두족류',
  echinoderm: '극피동물', bivalve: '이매패류', gastropod: '복족류', annelid: '갯지렁이류',
  wild_green: '산나물',   // 299차
};

/**
 * 도감 카드 대표 이미지 (188차 — AG ⑤g). 암수 이미지가 갈리는 어종(용치놀래기·돌돔)은 `FISH_TEXTURE`에
 * 단일 키가 없어 카드가 「이미지 없음」이었다 → 개체 해소 규칙으로 대표 한 장을 고른다
 * (용치놀래기 = 혼인색 수컷 · 돌돔 = 줄무늬가 있는 기본형).
 */
function codexFishTexture(speciesId: string): string | undefined {
  return FISH_TEXTURE[speciesId] ?? resolveFishTexture(speciesId, 0, speciesId === 'rainbow_wrasse' ? 'M' : 'F');
}

/**
 * 300차 — 미발견 실루엣 한 벌(어종 도감 기준 · 사용자 지시 「어종도감처럼 다른 카테고리들도 전부 실루엣 형태로 통일」):
 * 그림의 알파만 남겨 한 색으로 채운다. 어종 · 갯것 · 아이템 · 요리 · 특산이 같은 색 · 같은 흐림이다.
 */
const SIL_COLOR = 0x21252c;
const SIL_ALPHA = 0.9;

export class AnglerLogScene extends Phaser.Scene {
  private currentTab: LogTab = 'encyclopedia';
  private tabContainer?: Phaser.GameObjects.Container;

  // 조과 기록용 정렬/필터/페이징 상태
  private filterSpotId: string = 'all';
  private sortBy: 'latest' | 'length' | 'weight' = 'latest';
  private currentPage = 0;
  /** 조과 기록 1페이지 표시 수 — 행 60px, 시작 210 → 210+6*60+50=620 ≤ 네비(675) */
  private readonly ITEMS_PER_PAGE = 7;
  /** 아이템 위키 카테고리 필터 */
  private itemCatFilter: InvCategory = 'gear';
  /** 356 C — 「들풀」 탭 갈래(산나물 · 들꽃) */
  private wildSub: WildSub = 'greens';
  /** 요리 도감 — 선택한 레시피 (156차) */
  private dishRecipeSel: string = 'stew_red';
  /** 요리 도감 — 변형 목록 쪽 (255차 — 레시피 여덟이 각각 수십 종으로 갈라져 한 판에 다 못 담는다). 레시피를 바꾸면 0 */
  private dishPage = 0;
  /** 381 B 뒤 — 요리 탭 왼쪽 레시피 목록 쪽(목록이 화면 아래로 넘치던 것) */
  private dishListPage = 0;
  /** 240차 — 아이템 위키 카드 클릭 상세(가방 [상세보기]와 같은 창) */
  private detailPanel?: ItemDetailPanel;

  // 탭 버튼 배경 참조 (활성 하이라이트)
  private tabBtnBgs: Partial<Record<LogTab, Phaser.GameObjects.Rectangle>> = {};

  /** 나가기 시 resume할 씬 (메인 메뉴/필드 어디서든 진입 가능) */
  private returnScene = 'MainMenuScene';
  /** 413 — 이 고기가 있는 쪽부터 펴고 그 칸에 황동 테를 두른다(기록지 「처음 만남」의 [N]) */
  private focusFish: string | null = null;

  constructor() {
    super({ key: 'AnglerLogScene' });
  }

  init(data?: { returnScene?: string; fishId?: string }): void {
    this.returnScene = data?.returnScene ?? 'MainMenuScene';
    this.focusFish = data?.fishId ?? null;
  }

  create(): void {
    const { width, height } = this.scale;
    StoryStore.emitActionSource('inspection', 'codex-open');
    // 235차 — 「마흔 종 이상 기록을 검토한다」: 실제로 마흔 종(어종 + 갯것)을 채운 도감을 열어야 오른다
    if (DiscoveryStore.countByKind('fish') + DiscoveryStore.countByKind('creature') >= 40) StoryStore.emitActionOrigin('codex-40');

    // 전체 다크 배경
    this.add.rectangle(0, 0, width, height, 0x0b0c0e).setOrigin(0, 0);

    // 타이틀
    this.add.text(40, 30, '도감 & 조과첩 (Angler\'s Log)', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '24px',
      color: '#F6D58A',
      fontStyle: 'bold',
    });

    // 188차 — 조작 안내 줄('ESC 키 또는 우측 상단 ✕ 버튼을 누르면 월드로 귀환합니다.')은 지웠다.
    //   닫기는 우상단 ✕가 그림으로 말하고, 첫 열기 가이드가 짚는다.

    // ─────────────────────────────────────────────
    // [UI] 나가기 버튼
    // ─────────────────────────────────────────────
    // 닫기 = 우측 상단 ✕ (122차 — 팝업 공통 디자인. 구 '나가기' 사각 버튼 폐기)
    const closeBtn = this.add.container(width - 40, 34).setInteractive(
      new Phaser.Geom.Rectangle(-14, -14, 28, 28), Phaser.Geom.Rectangle.Contains,
    );
    const closeBg = this.add.graphics();
    const paintClose = (hot: boolean): void => { closeBg.clear(); paintPixelClose(closeBg, -1, 0, hot ? 0xff8a78 : 0x9ea5b4); };   // 336차 — 픽셀 X
    paintClose(false);
    closeBtn.add(closeBg);
    closeBtn.on('pointerdown', () => this.onBack());
    closeBtn.on('pointerover', () => paintClose(true));
    closeBtn.on('pointerout', () => paintClose(false));

    // ─────────────────────────────────────────────
    // [UI] 탭 버튼 영역 (배열 기반 4탭)
    // ─────────────────────────────────────────────
    const tabY = 110;
    let tabX = LOG_TAB_X0;
    for (const tab of LOG_TABS) {
      const cx = tabX + tab.w / 2;
      const btn = this.add.container(cx, tabY).setInteractive(
        new Phaser.Geom.Rectangle(-tab.w / 2, -16, tab.w, 32),
        Phaser.Geom.Rectangle.Contains
      );
      const bg = this.add.rectangle(0, 0, tab.w, 32, 0x191c22).setStrokeStyle(1.5, 0x4d5667);
      const txt = this.add.text(0, 0, tab.label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '14px',
        color: '#F0ECE1',
        fontStyle: 'bold',
      }).setOrigin(0.5);
      btn.add([bg, txt]);
      btn.on('pointerdown', () => this.switchTab(tab.key));
      this.tabBtnBgs[tab.key] = bg;
      tabX += tab.w + LOG_TAB_GAP;
    }

    // ESC 설정
    this.input.keyboard?.on('keydown-ESC', () => {
      if (GuideTour.blocksKey('Escape')) return;   // 188차 — 가이드 중에는 닫지 않는다
      if (this.detailPanel) { this.closeItemDetail(); return; }   // 240차 — 상세가 열려 있으면 그것부터(LIFO)
      this.onBack();
    });

    // 콘텐츠 렌더링 컨테이너
    this.tabContainer = this.add.container(0, 0);

    // 기본 탭 렌더링
    this.switchTab('encyclopedia');

    this.cameras.main.fadeIn(300, 0, 10, 20);

    // 188차 — 첫 열기 체험 가이드
    maybeStartTour(this, () => this.buildTour());
  }

  // ─────────────────────────────────────────────
  // 첫 열기 가이드 (188차 — tour id 'codex')
  //  탭 하나는 직접 넘겨 보게 하고(「나의 조과 기록」), 나머지는 짚어 설명한다.
  // ─────────────────────────────────────────────
  private buildTour(): TourOptions {
    const { width, height } = this.scale;
    // 314차 — 탭 표(LOG_TABS)에서 잰다(옛 손 계산은 아이템 탭 폭 140으로 20px 길었다)
    const tabsW = LOG_TABS.reduce((n, t) => n + t.w, 0) + (LOG_TABS.length - 1) * LOG_TAB_GAP;
    const histW = LOG_TABS[LOG_TABS.length - 1].w;
    const tabs = (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(LOG_TAB_X0, 110 - 16, tabsW, 32);
    const historyTab = (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(LOG_TAB_X0 + tabsW - histW, 110 - 16, histW, 32);
    const body = (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(30, 140, width - 60, height - 200);
    return {
      id: 'codex',
      anchor: () => body(),
      alive: () => this.sys.isActive(),
      steps: [
        {
          text: '도감\n위 탭으로 넘긴다',
          target: tabs,
        },
        {
          text: '만난 종 수',
          target: body,
          onEnter: () => { if (this.currentTab !== 'encyclopedia') this.switchTab('encyclopedia'); },
        },
        {
          text: '누르기',
          target: historyTab,
          wait: () => this.currentTab === 'history',
        },
        {
          text: '조과 기록\n장소로 거르고 줄 세운다',
          target: body,
        },
        {
          text: '닫기',
          target: () => new Phaser.Geom.Rectangle(width - 56, 18, 32, 32),
        },
      ],
    };
  }

  private onBack(): void {
    fadeOutThen(this, () => {
      this.scene.stop();
      this.scene.resume(this.returnScene);
    }, 220);
  }

  /**
   * 240차 — 아이템 위키 카드 → 상세(사용자 지시 「아이템 클릭 시 해당되는 모든 상세정보」).
   * 카탈로그 템플릿을 1개짜리 가방 물건으로 보고 `ItemDetailPanel`을 연다 — 씨앗 · 수확물 · 농자재 줄(235~238차)이 그대로 나온다.
   * 발견한 카드만 열린다(R2 — 미발견은 힌트뿐).
   */
  private openItemDetail(entry: WikiItemEntry): void {
    this.closeItemDetail();
    const item: InvItem = { ...entry.tpl, slot: -1, qty: 1 };
    const { width, height } = this.scale;
    const panel = new ItemDetailPanel(this, item, Math.round(width / 2 - 160), Math.max(60, Math.round(height / 2 - 220)), () => this.closeItemDetail());
    this.add.existing(panel);
    this.detailPanel = panel;
  }

  private closeItemDetail(): void {
    if (!this.detailPanel) return;
    const p = this.detailPanel;
    this.detailPanel = undefined;
    p.destroy();
  }

  private switchTab(tab: LogTab): void {
    this.closeItemDetail();   // 240차 — 탭을 바꾸면 상세는 닫는다
    if (this.currentTab !== tab) this.currentPage = 0;   // 탭마다 페이지 수가 달라 초기화
    this.currentTab = tab;

    // 활성 탭 버튼 시각적 효과 설정
    for (const [key, bg] of Object.entries(this.tabBtnBgs)) {
      // 336차 — 고른 탭 = 황동 테 + 한 단 밝은 바탕
      bg?.setFillStyle(key === tab ? 0x303746 : 0x191c22);
      bg?.setStrokeStyle(1.5, key === tab ? 0xe5a93b : 0x4d5667);
    }

    this.renderCurrentTab();
  }

  private renderCurrentTab(): void {
    if (this.tabContainer) {
      this.tabContainer.removeAll(true);
    }

    switch (this.currentTab) {
      case 'encyclopedia': this.renderEncyclopedia(); break;
      case 'creatures':    this.renderCreatures();    break;
      case 'wildgreens':   this.renderWildGreens();   break;   // 314차
      case 'items':        this.renderItems();        break;
      case 'dishes':       this.renderDishes();       break;
      case 'specialty':    this.renderSpecialty();    break;   // 295차
      case 'history':      this.renderHistory();      break;
    }
  }

  /** 발견 정보 한 줄 ("낚시로 어획 · 8/14") — 발견 카드 하단 공통 표기 */
  /**
   * 해양생물 그림 (188차 — 도감 생물 탭 이모지 대체). 실사 도트(`forage_<id>` — BootScene)가 있으면
   * 그것을, 없으면 필드 스팟 도트(`forage_dot_<id>`)를 정수 배율로 키운다. 상자(box) 안에 맞춘다.
   */
  private creaturePic(cr: ShoreCreature, x: number, y: number, box: number): Phaser.GameObjects.Image {
    ensureForageDotTextures(this);
    // 315차 — 산나물은 거두는 물건의 그림(작물 초상 · 약초 — 위키와 같은 생성 그림)이 먼저다.
    //   필드 포기 도트는 칸 모서리 배지(`addFieldDotBadge`)로 따로 붙인다(사용자 지적 「도감 한 칸 우측 하단에」).
    const art = this.wildGreenArtKey(cr);
    if (art) {
      const fit = fitFishTexture(this.textures, art, box, box);
      return this.add.image(x, y, fit.key).setOrigin(0.5).setDisplaySize(Math.round(fit.w), Math.round(fit.h));
    }
    const photo = forageTexKey(cr);
    if (this.textures.exists(photo)) {
      // 248차 — 카드(300×160 안) · 64px 아이콘 중 상자에 맞는 판(`fitFishTexture` — 72px 이하면 아이콘)
      const fit = fitFishTexture(this.textures, photo, box, box);
      return this.add.image(x, y, fit.key).setOrigin(0.5).setDisplaySize(fit.w, fit.h);
    }
    const img = this.add.image(x, y, forageSpotTexKey(cr)).setOrigin(0.5);
    const raw = Math.max(1, img.width, img.height);
    // 도트는 정수 배율(§8 비정수 배율 금지)
    return img.setScale(Math.max(1, Math.floor(box / raw)));
  }

  /**
   * 조과 기록의 장소 id → 이름 (188차). 기록은 시대별로 id 체계가 다르다 — 옛 낚시터(SpotDatabase) ·
   * 출조 구역(REGION_AREA_NODES) · 지도 노드 · 지역 id · 홈타운. 어느 것도 아니면 null.
   */
  private locationLabel(id: string): string | null {
    const spot = getSpotById(id);
    if (spot) return spot.name;
    for (const list of Object.values(REGION_AREA_NODES)) {
      const a = list.find((x) => x.id === id);
      if (a) return a.name;
    }
    const n = WORLD_NODE_DATABASE.find((x) => x.id === id);
    if (n) return n.name;
    if (id === 'hometown') return '집 앞바다';
    return getRegionById(id)?.nameKo ?? null;
  }

  private discoveryLine(kind: DiscoveryKind, id: string): string | null {
    const e = DiscoveryStore.get(kind, id);
    if (!e) return null;
    const d = kstParts(new Date(e.firstAtMs));
    // 300차 — 「아이템 취득 · 11/4」(로그 말투)가 아니라 「11/4 · 처음 얻음」
    return `${d.mo}/${d.d} · ${DISCOVERY_SOURCE_LABEL[e.source]}`;
  }

  /**
   * 300차 — 미발견 실루엣: 사진은 상자에 맞춰 줄이고(카드 · 아이콘 판 선택) 작은 도트는 정수 배율로.
   * 어종 · 갯것 · 특산 · 요리 카드가 전부 이것을 쓴다(해양생물 탭이 따로 색 · 흐림을 달리 쓰던 것을 없앴다).
   */
  private addSilhouette(texKey: string | null | undefined, cx: number, cy: number, boxW: number, boxH: number): Phaser.GameObjects.Image | null {
    if (!texKey || !this.textures.exists(texKey)) return null;
    const src = this.textures.get(texKey).getSourceImage() as { width: number; height: number };
    let img: Phaser.GameObjects.Image;
    if (Math.max(src.width, src.height) <= 48) {
      // 코드 도트(갯것 점 그림 · 산나물 포기)는 정수 배율(§8 비정수 배율 금지)
      img = this.add.image(cx, cy, texKey).setScale(Math.max(1, Math.floor(Math.min(boxW / src.width, boxH / src.height))));
    } else {
      const fit = fitFishTexture(this.textures, texKey, boxW, boxH);
      img = this.add.image(cx, cy, fit.key).setDisplaySize(Math.round(fit.w), Math.round(fit.h));
    }
    return img.setTintFill(SIL_COLOR).setAlpha(SIL_ALPHA);
  }

  /** 300차 — 이미 만든 아이콘(그림 · 글자 · 묶음)을 같은 실루엣으로 */
  private silhouetteOf<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    const paint = (o: Phaser.GameObjects.GameObject): void => {
      if (o instanceof Phaser.GameObjects.Container) { o.each((c: Phaser.GameObjects.GameObject) => paint(c)); return; }
      const t = o as Partial<Phaser.GameObjects.Components.Tint & Phaser.GameObjects.Components.Alpha>;
      t.setTintFill?.(SIL_COLOR);
      t.setAlpha?.(SIL_ALPHA);
    };
    paint(obj);
    return obj;
  }

  /**
   * 315차 — 산나물 그림 키: 거두는 물건(`harvestItemId`)의 생성 그림. 작물이면 작물 초상 카드(`cropimg_` —
   * 위키 `px_crop_*`와 같은 그림), 약초(쑥)면 아이템 그림(`art_herb`). 산나물이 아니거나 그림이 없으면 null.
   */
  private wildGreenArtKey(cr: ShoreCreature): string | null {
    if (!isWildGreen(cr) || !cr.harvestItemId) return null;
    const id = cr.harvestItemId;
    if (id.startsWith('crop_')) {
      for (const k of [`cropimg_${id}`, `cropicon_${id}`]) if (this.textures.exists(k)) return k;
      return null;
    }
    for (const k of [itemImageKeyOf(this, { id }), itemArtKeyOf({ id })]) if (k && this.textures.exists(k)) return k;
    return null;
  }

  /**
   * 315차 — 필드에서 보이는 모습(갯것 점 · 산나물 포기 도트)을 칸 오른쪽 아래 작은 판에 붙인다.
   * 큰 그림이 이미 그 도트면(사진 없는 갯것) 붙이지 않는다. 돌려주는 값 = 판의 왼쪽 · 위(글 줄이 피할 경계) — 없으면 null.
   */
  private addFieldDotBadge(cr: ShoreCreature, right: number, bottom: number, mainKey: string | null): { left: number; top: number } | null {
    const dot = forageSpotTexKey(cr);
    if (!this.textures.exists(dot) || dot === mainKey) return null;
    const S = 30;                                   // 판 한 변
    const bx = right - S, by = bottom - S;
    const g = this.add.graphics();
    g.fillStyle(0x24301f, 0.95); g.fillRect(bx, by, S, S);   // 흙빛 바탕 — 필드 땅 위에 선 모습
    g.lineStyle(1, 0x5a7a48, 0.9); g.strokeRect(bx, by, S, S);
    const img = this.add.image(bx + S / 2, by + S / 2, dot).setOrigin(0.5);
    const raw = Math.max(1, img.width, img.height);
    img.setScale(Math.max(1, Math.floor((S - 6) / raw)));   // 도트는 정수 배율(§8)
    if (raw > S - 6) img.setScale((S - 6) / raw);            // 판보다 큰 도트만 줄인다
    this.tabContainer?.add([g, img]);
    return { left: bx, top: by };
  }

  /** 300차 — 갯것 · 산나물 그림 키: 사진 카드가 있으면 그것, 없으면 필드 자리 그림(점 · 포기) */
  private creaturePicKey(cr: ShoreCreature): string | null {
    ensureForageDotTextures(this);
    const art = this.wildGreenArtKey(cr);   // 315차 — 산나물은 거두는 물건 그림
    if (art) return art;
    const photo = forageTexKey(cr);
    if (this.textures.exists(photo)) return photo;
    const spot = forageSpotTexKey(cr);
    return this.textures.exists(spot) ? spot : null;
  }

  /** 300차 — 특산 그림 키: 첫 열쇠(어종 · 갯것 · 수확물 · 가공품)의 그림 */
  private specialtyPicKey(d: SpecialtyDefT): string | null {
    const key = d.keys[0];
    if (!key) return null;
    if (d.kind === 'fish') { const k = codexFishTexture(key); return k && this.textures.exists(k) ? k : null; }
    if (d.kind === 'forage') { const cr = getCreatureById(key); return cr ? this.creaturePicKey(cr) : null; }
    for (const k of [`cropimg_${key}`, `cropicon_${key}`, `item_${key}`, key]) if (this.textures.exists(k)) return k;
    return null;
  }

  // ─────────────────────────────────────────────
  // 1. 어종 도감 탭 렌더링
  // ─────────────────────────────────────────────
  private renderEncyclopedia(): void {
    const { width, height } = this.scale;
    const startX = 40;
    const startY = 160;
    const itemW = 220;
    const itemH = 150;
    const colCount = 4;
    // 페이지 네비(height-45) 위까지만 채운다 — 구 구현은 전 어종을 한 번에 그려 하단이 잘렸다
    // (마지막 행 아래엔 간격이 필요 없으므로 +GAP 후 나눈다)
    const GAP = 20;
    const rowsPerPage = Math.max(1, Math.floor((height - 45 - 24 - startY + GAP) / (itemH + GAP)));
    const perPage = rowsPerPage * colCount;
    const maxPage = Math.max(0, Math.ceil(FISH_DATABASE.length / perPage) - 1);
    const focus = this.focusFish;
    this.focusFish = null;
    if (focus) this.currentPage = Math.max(0, Math.floor(FISH_DATABASE.findIndex((f) => f.id === focus) / perPage));
    this.currentPage = Math.min(this.currentPage, maxPage);   // 탭 전환 시 범위 밖 페이지 방어

    const records = GameState.player.caughtFishHistory;
    const pageFish = FISH_DATABASE.slice(this.currentPage * perPage, (this.currentPage + 1) * perPage);

    // 발견 현황 요약 — 발견 = 낚시 어획 + 통발 포획 등 최초 조우 (DiscoveryStore 단일 기준)
    const found = FISH_DATABASE.filter((f) => DiscoveryStore.isDiscovered('fish', f.id)).length;
    const summary = this.add.text(width - 40, startY - 26,
      `${found} / ${FISH_DATABASE.length}`, {   // 300차 — 수만(「발견 … 종」 같은 설명 말 없이)
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#9CA3B2',
      }).setOrigin(1, 0);
    this.tabContainer?.add(summary);

    pageFish.forEach((fish, idx) => {
      const col = idx % colCount;
      const row = Math.floor(idx / colCount);

      const x = startX + col * (itemW + GAP);
      const y = startY + row * (itemH + GAP);

      // 카드 배경
      const card = this.add.graphics();
      card.fillStyle(0x191c22);
      card.fillRect(x, y, itemW, itemH);
      card.lineStyle(fish.id === focus ? 3 : 1.5, fish.id === focus ? 0xe5a93b : 0x4d5667, fish.id === focus ? 1 : 0.8);
      card.strokeRect(x, y, itemW, itemH);
      this.tabContainer?.add(card);

      const caughtCount = records.filter(r => r.fishSpeciesId === fish.id).length;
      const bestRecord = GameState.player.personalRecords[fish.id] || 0;
      const discovered = DiscoveryStore.isDiscovered('fish', fish.id);

      if (discovered) {
        // 이름·학명 = 카드 전체 폭(안쪽 여백 15/12), 실사 이미지는 좌측 아래
        const nameText = clampTextWidth(this.add.text(x + 15, y + 12, fish.nameKo, {
          fontFamily: '"Noto Sans KR", sans-serif',
          fontSize: '15px',
          color: '#7FD6A8',
          fontStyle: 'bold'
        }), itemW - 27);
        const sciText = clampTextWidth(this.add.text(x + 15, y + 32, fish.scientificName, {
          fontFamily: 'monospace',
          fontSize: '9px',
          color: '#747E91',
          fontStyle: 'italic'
        }), itemW - 27);
        this.tabContainer?.add([nameText, sciText]);

        // 어종 실사 픽셀 이미지(있는 어종만) — 좌측 박스 안에 종횡비 유지로 축소
        const IMG_X = x + 12, IMG_Y = y + 48, IMG_W = 84, IMG_H = 66;
        const texKey = codexFishTexture(fish.id);
        if (texKey && this.textures.exists(texKey)) {
          const fit = fitFishTexture(this.textures, texKey, IMG_W, IMG_H);
          const img = this.add.image(IMG_X + IMG_W / 2, IMG_Y + IMG_H / 2, fit.key)
            .setDisplaySize(Math.round(fit.w), Math.round(fit.h));
          this.tabContainer?.add(img);
        } else {
          const noImg = this.add.text(IMG_X + IMG_W / 2, IMG_Y + IMG_H / 2, '이미지 없음', {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#24455f',
          }).setOrigin(0.5);
          this.tabContainer?.add(noImg);
        }

        // 우측 스탯 열 (좁으므로 폭 상한 고정 — §4 텍스트 오버플로 금지)
        const SX = x + 104;
        const SW = itemW - 104 - 12;
        const season = fish.peakSeasonMonths.length > 0
          ? `제철 ${fish.peakSeasonMonths.slice(0, 4).join('·')}월`
          : '제철 연중';
        // 낚시 어획이 없는 발견(통발 포획 등)은 기록 대신 발견 경로를 보여준다
        const discLine = this.discoveryLine('fish', fish.id);
        const rows: [string, string][] = caughtCount > 0
          ? [
              [`최대어 ${bestRecord} cm`, '#F0ECE1'],
              [`누적 ${caughtCount} 수`, '#F0ECE1'],
              [season, '#9CA3B2'],
              [`kg당 ${fish.sashimiValuePerKg.toLocaleString()}원`, '#c8a060'],
            ]
          : [
              [discLine ?? '발견', '#8fd4b8'],
              ['낚시 기록 없음', '#697285'],
              [season, '#9CA3B2'],
              [`kg당 ${fish.sashimiValuePerKg.toLocaleString()}원`, '#c8a060'],
            ];
        // 205차 — 잘 무는 물때에 잡아 본 어종만 「물때」 줄이 생긴다(미리 보여 주지 않는다 — R2).
        //   우측 열은 좁아 잘리므로 이미지 아래 카드 전체 폭(y+126 · 카드 아래 끝 150 안)에 둔다
        const tideLabel = TideLoreStore.favoredLabel(fish.id);
        if (tideLabel) {
          const tt = clampTextWidth(this.add.text(x + 15, y + 126, `물때 · ${tideLabel}`, {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#F6D58A',
          }), itemW - 27);
          this.tabContainer?.add(tt);
        }
        rows.forEach(([label, color], i) => {
          const t = clampTextWidth(this.add.text(SX, y + 50 + i * 19, label, {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color,
          }), SW);
          this.tabContainer?.add(t);
        });
      } else {
        // ── 미발견 카드: 실루엣 + ??? + 서식 힌트 (어디서 만날 수 있는지만 귀띔) ──
        const sil = this.addSilhouette(codexFishTexture(fish.id), x + itemW / 2, y + 52, 120, 60);   // 300차 — 한 벌
        if (sil) this.tabContainer?.add(sil);
        const secretText = this.add.text(x + itemW / 2, y + 96, '???', {
          fontFamily: '"Press Start 2P", monospace',
          fontSize: '14px',
          color: '#4F5665'
        }).setOrigin(0.5);
        // 서식 힌트 — 수심대·수층 (이름은 숨긴 채 조우 조건만)
        const LAYER_LABEL = { surface: '표층', mid: '중층', bottom: '바닥층' } as const;
        const hint = `${fish.preferredDepthM[0]}~${fish.preferredDepthM[1]}m · ${LAYER_LABEL[fish.swimmingLayer]}${fish.isNocturnal ? ' · 야행성' : ''}`;
        const descText = clampTextWidth(this.add.text(x + itemW / 2, y + 120, hint, {
          fontFamily: '"Noto Sans KR", sans-serif',
          fontSize: '10px',
          color: '#4E5564'
        }).setOrigin(0.5), itemW - 24);

        this.tabContainer?.add([secretText, descText]);
      }
    });

    this.renderPageNav(maxPage, width, height);
  }

  // ─────────────────────────────────────────────
  // 1b. 해양생물 도감 탭 (해루질·통발 생물) · 1c. 산나물 탭(314차 — 같은 카드 · 다른 줄)
  // ─────────────────────────────────────────────
  private renderCreatures(): void {
    // 314차 — 산나물은 바다 생물이 아니다 — 「산나물」 탭이 맡는다
    this.renderShoreCards(SHORE_CREATURE_DATABASE.filter((c) => !isWildGreen(c)), (cr) => {
      // 227차 — 금어기는 날짜 구간으로(참문어 5.16~6.30) · 지금 지역 규정(제주) 반영
      const legal = resolveLegal(cr, GameState.currentRegionId);
      const closed = legal.closedSeasons.length > 0 ? `금어기 ${formatSeasons(legal.closedSeasons)}` : '금어기 없음';
      return [
        [CREATURE_CAT_LABEL[cr.category] ?? cr.category, '#9CA3B2'],
        [`kg당 ${cr.marketValuePerKg.toLocaleString()}원`, '#c8a060'],
        [closed, legal.closedSeasons.length > 0 ? '#d47a6a' : '#697285'],
      ];
    });
  }

  /**
   * 356 C — 「들풀」 탭: 갈래 칩(산나물 · 들꽃) 아래 카드 격자. 잡초(357)가 생기면 칩이 하나 는다.
   * 산나물 = 314차 그대로(손놀림 · 값 · 나는 달) · 들꽃 = `renderFlowers`.
   */
  private renderWildGreens(): void {
    const filterY = 160;
    let fx = 40;
    for (const sub of WILD_SUBS) {
      const selected = this.wildSub === sub.key;
      const bw = 86;
      const btn = this.add.container(fx + bw / 2, filterY + 10).setInteractive(
        new Phaser.Geom.Rectangle(-bw / 2, -12, bw, 24), Phaser.Geom.Rectangle.Contains);
      const bg = this.add.rectangle(0, 0, bw, 24, selected ? 0x4d5667 : 0x191c22).setStrokeStyle(1, 0x343a45);
      const t = this.add.text(0, 0, sub.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: selected ? '#E5A93B' : '#ABB1BD',
      }).setOrigin(0.5);
      btn.add([bg, t]);
      btn.on('pointerdown', () => { this.wildSub = sub.key; this.currentPage = 0; this.renderCurrentTab(); });
      this.tabContainer?.add(btn);
      fx += bw + 8;
    }
    if (this.wildSub === 'flowers') { this.renderFlowers(196); return; }
    this.renderShoreCards(SHORE_CREATURE_DATABASE.filter((c) => isWildGreen(c)), (cr) => {
      const absent = new Set(cr.absentMonths ?? []);
      const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => !absent.has(m));
      return [
        [WILD_GREEN_HOW_KO[forageBehaviorOf(cr)] ?? '산나물', '#9CA3B2'],
        [`kg당 ${cr.marketValuePerKg.toLocaleString()}원`, '#c8a060'],
        [`나는 달 ${monthRangeKo(months)}`, '#7fae7a'],
      ];
    }, 196);
  }

  /** 356 C — 피는 때(평년 달) 한 줄 */
  private static bloomMonthsKo(f: WildFlowerSpecies): string {
    const a = Math.floor(f.bloomFrom / 100), b = Math.floor(f.bloomTo / 100);
    return a === b ? `${a}월` : `${a}월 ~ ${b}월`;
  }

  /**
   * 356 C — 들꽃 카드: 꺾어 본 종만 열린다(`FloraStore.hasSeen`). 그림 = 구운 꽃핀 포기 → 압화를 꺼내 본 종은 압화 그림
   * (사용자 결정 「도감 「들풀」 칸 채우기」) — 그때 필드 모습(꽃핀 포기)은 칸 오른쪽 아래 작은 판.
   * 미발견 = 실루엣 + 피는 달 + 자리(R2 — 이름은 숨긴다).
   */
  private renderFlowers(startY: number): void {
    const { width, height } = this.scale;
    const startX = 40, itemW = 220, itemH = 150, colCount = 4, GAP = 20;
    const all = WILD_FLOWER_DATABASE;
    const rowsPerPage = Math.max(1, Math.floor((height - 45 - 24 - startY + GAP) / (itemH + GAP)));
    const perPage = rowsPerPage * colCount;
    const maxPage = Math.max(0, Math.ceil(all.length / perPage) - 1);
    this.currentPage = Math.min(this.currentPage, maxPage);
    const found = all.filter((f) => FloraStore.hasSeen(f.id)).length;
    this.tabContainer?.add(this.add.text(width - 40, startY - 26, `${found} / ${all.length}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#9CA3B2',
    }).setOrigin(1, 0));

    all.slice(this.currentPage * perPage, (this.currentPage + 1) * perPage).forEach((f, idx) => {
      const x = startX + (idx % colCount) * (itemW + GAP);
      const y = startY + Math.floor(idx / colCount) * (itemH + GAP);
      const card = this.add.graphics();
      card.fillStyle(0x191c22); card.fillRect(x, y, itemW, itemH);
      card.lineStyle(1.5, 0x4d5667, 0.8); card.strokeRect(x, y, itemW, itemH);
      this.tabContainer?.add(card);
      const bloomKey = `flora_${f.id}_bloom`;
      const spotWord = FLOWER_SPOT_KO[f.spots[0] ?? 'meadow'];
      if (!FloraStore.hasSeen(f.id)) {
        const sil = this.addSilhouette(bloomKey, x + itemW / 2, y + 50, 120, 60);
        if (sil) this.tabContainer?.add(sil);
        this.tabContainer?.add(this.add.text(x + itemW / 2, y + 96, '???', {
          fontFamily: '"Press Start 2P", monospace', fontSize: '14px', color: '#4F5665',
        }).setOrigin(0.5));
        this.tabContainer?.add(clampTextWidth(this.add.text(x + itemW / 2, y + 118, AnglerLogScene.bloomMonthsKo(f), {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#4E5564',
        }).setOrigin(0.5), itemW - 24));
        this.tabContainer?.add(clampTextWidth(this.add.text(x + itemW / 2, y + 133, spotWord, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#4E5564',
        }).setOrigin(0.5), itemW - 24));
        return;
      }
      this.tabContainer?.add(clampTextWidth(this.add.text(x + 15, y + 12, f.nameKo, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#F0A0C0', fontStyle: 'bold',
      }), itemW - 27));
      this.tabContainer?.add(clampTextWidth(this.add.text(x + 15, y + 32, f.scientific, {
        fontFamily: 'monospace', fontSize: '9px', color: '#747E91', fontStyle: 'italic',
      }), itemW - 27));
      const pressed = FloraStore.hasPressed(f.id);
      const mainKey = pressed ? (ensurePressedTexture(this, `pressedimg_${f.id}`) ?? bloomKey) : bloomKey;
      if (this.textures.exists(mainKey)) {
        const img = this.add.image(x + 46, y + 92, mainKey).setOrigin(0.5);
        img.setScale(Math.max(1, Math.floor(Math.min(84 / img.width, 100 / img.height))));   // 도트는 정수 배율(§8) — 46 · 48px 판 = ×2
        this.tabContainer?.add(img);
      }
      let badge: { left: number; top: number } | null = null;
      if (pressed && mainKey !== bloomKey && this.textures.exists(bloomKey)) {
        // 압화가 큰 그림이면 필드에서 보이는 모습(꽃핀 포기)은 오른쪽 아래 작은 판(315차 산나물과 같은 자리)
        const S = 30, bx = x + itemW - 6 - S, by = y + itemH - 6 - S;
        const g = this.add.graphics();
        g.fillStyle(0x24301f, 0.95); g.fillRect(bx, by, S, S);
        g.lineStyle(1, 0x5a7a48, 0.9); g.strokeRect(bx, by, S, S);
        const im = this.add.image(bx + S / 2, by + S / 2, bloomKey).setOrigin(0.5);
        im.setScale((S - 4) / Math.max(im.width, im.height));
        this.tabContainer?.add([g, im]);
        badge = { left: bx, top: by };
      }
      const SX = x + 92, SW = itemW - 92 - 12;
      const rows: [string, string][] = [
        [spotWord, '#9CA3B2'],
        [AnglerLogScene.bloomMonthsKo(f), '#7fae7a'],
        [f.pickMode === 'fallen' ? '떨어진 꽃을 줍는다' : '한 송이씩 꺾는다', '#c8a060'],
      ];
      if (pressed) rows.push(['압화로 남겼다', '#E5A93B']);
      rows.forEach(([label, color], i) => {
        const ty = y + 54 + i * 19;
        const w = badge && ty + 16 > badge.top ? Math.min(SW, badge.left - 6 - SX) : SW;
        this.tabContainer?.add(clampTextWidth(this.add.text(SX, ty, label, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color,
        }), w));
      });
    });
    this.renderPageNav(maxPage, width, height);
  }

  /** 해양생물 · 산나물 카드 격자(발견 = 이름 · 학명 · 그림 · 줄들 + 발견 줄 / 미발견 = 실루엣 · 때 · 자리) */
  private renderShoreCards(all: readonly ShoreCreature[], rowsOf: (cr: ShoreCreature) => [string, string][], startY = 160): void {
    const { width, height } = this.scale;
    const startX = 40;
    const itemW = 220;
    const itemH = 150;
    const colCount = 4;
    const GAP = 20;
    const rowsPerPage = Math.max(1, Math.floor((height - 45 - 24 - startY + GAP) / (itemH + GAP)));
    const perPage = rowsPerPage * colCount;
    const maxPage = Math.max(0, Math.ceil(all.length / perPage) - 1);
    this.currentPage = Math.min(this.currentPage, maxPage);

    const found = all.filter((c) => DiscoveryStore.isDiscovered('creature', c.id)).length;
    const summary = this.add.text(width - 40, startY - 26,
      `${found} / ${all.length}`, {   // 300차 — 수만
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#9CA3B2',
      }).setOrigin(1, 0);
    this.tabContainer?.add(summary);

    const page = all.slice(this.currentPage * perPage, (this.currentPage + 1) * perPage);
    page.forEach((cr, idx) => {
      const col = idx % colCount;
      const row = Math.floor(idx / colCount);
      const x = startX + col * (itemW + GAP);
      const y = startY + row * (itemH + GAP);

      const card = this.add.graphics();
      card.fillStyle(0x191c22);
      card.fillRect(x, y, itemW, itemH);
      card.lineStyle(1.5, 0x4d5667, 0.8);
      card.strokeRect(x, y, itemW, itemH);
      this.tabContainer?.add(card);

      if (DiscoveryStore.isDiscovered('creature', cr.id)) {
        const nameText = clampTextWidth(this.add.text(x + 15, y + 12, cr.nameKo, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#7FD6A8', fontStyle: 'bold',
        }), itemW - 27);
        const sciText = clampTextWidth(this.add.text(x + 15, y + 32, cr.scientificName, {
          fontFamily: 'monospace', fontSize: '9px', color: '#747E91', fontStyle: 'italic',
        }), itemW - 27);
        // 생물 그림 — 실사 도트(아이템 아이콘)가 있으면 그것, 없으면 필드 스팟 도트 (188차 — 이모지 대체)
        const pic = this.creaturePic(cr, x + 44, y + 84, 64);
        this.tabContainer?.add([nameText, sciText, pic]);
        // 315차 — 필드에서 보이는 모습은 오른쪽 아래 작은 판(큰 그림은 생성 그림 · 사진)
        const badge = this.addFieldDotBadge(cr, x + itemW - 6, y + itemH - 6, this.creaturePicKey(cr));

        const SX = x + 92;
        const SW = itemW - 92 - 12;
        const discLine = this.discoveryLine('creature', cr.id);
        const rows: [string, string][] = [...rowsOf(cr), [discLine ?? '발견', '#8fd4b8']];
        rows.forEach(([label, color], i) => {
          const ty = y + 54 + i * 19;
          // 판과 같은 높이에 걸치는 줄은 판 왼쪽에서 끊는다(겹침 0)
          const w = badge && ty + 16 > badge.top ? Math.min(SW, badge.left - 6 - SX) : SW;
          const t = clampTextWidth(this.add.text(SX, ty, label, {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color,
          }), w);
          this.tabContainer?.add(t);
        });
      } else {
        // 미발견 — 어종 도감과 같은 실루엣(300차 — 사진 카드 · 점 그림 · 포기 전부 한 벌) + 때 · 자리 힌트
        const sil = this.addSilhouette(this.creaturePicKey(cr), x + itemW / 2, y + 52, 120, 60);
        if (sil) this.tabContainer?.add(sil);
        const secretText = this.add.text(x + itemW / 2, y + 96, '???', {
          fontFamily: '"Press Start 2P", monospace', fontSize: '14px', color: '#4F5665',
        }).setOrigin(0.5);
        const timeHint = cr.discoveryTime === 'night' ? '야간' : cr.discoveryTime === 'day' ? '주간' : '주야';
        const place = isWildGreen(cr) ? '산자락' : cr.trapOnly ? '통발' : '물가';   // 300차 — 방법 · 면허 글 대신 때 · 자리
        const hint = clampTextWidth(this.add.text(x + itemW / 2, y + 120, `${timeHint} · ${place}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#4E5564',
        }).setOrigin(0.5), itemW - 24);
        this.tabContainer?.add([secretText, hint]);
      }
    });

    this.renderPageNav(maxPage, width, height);
  }

  // ─────────────────────────────────────────────
  // 1e. 특산 탭 (295차) — 열린 지역의 특산만(R2) · 그 고장에서 얻어 본 것은 카드가 채워진다
  // ─────────────────────────────────────────────
  private renderSpecialty(): void {
    const { width, height } = this.scale;
    const startX = 40;
    const startY = 160;
    const itemW = 220;
    const itemH = 150;
    const colCount = 4;
    const GAP = 20;
    const KIND_KO: Record<RegionalSpecialtyDef['kind'], string> = { fish: '수산', forage: '갯것', crop: '작물', processed: '가공품' };
    const rowsPerPage = Math.max(1, Math.floor((height - 45 - 24 - startY + GAP) / (itemH + GAP)));
    const perPage = rowsPerPage * colCount;
    const chapter = StoryStore.currentChapter();
    // 276차 dev 「모든 지역 열기」가 켜져 있으면 장 잠금을 건너뛴다(세계 지도와 같은 규칙)
    const all = REGIONAL_SPECIALTIES.filter((d) => isAllRegionsOpen() || d.regionIds.some((r) => isRegionOpenAtChapter(r, chapter)));
    const maxPage = Math.max(0, Math.ceil(all.length / perPage) - 1);
    this.currentPage = Math.min(this.currentPage, maxPage);

    const found = all.filter((d) => DiscoveryStore.isDiscovered('specialty', d.id)).length;
    const summary = this.add.text(width - 40, startY - 26,
      `${found} / ${all.length}`, {   // 300차 — 수만
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#9CA3B2',
      }).setOrigin(1, 0);
    this.tabContainer?.add(summary);

    const page = all.slice(this.currentPage * perPage, (this.currentPage + 1) * perPage);
    page.forEach((d, idx) => {
      const col = idx % colCount;
      const row = Math.floor(idx / colCount);
      const x = startX + col * (itemW + GAP);
      const y = startY + row * (itemH + GAP);
      const regionShort = d.regionIds.map((r) => getRegionById(r)?.shortNameKo ?? r).join(' · ');

      const card = this.add.graphics();
      card.fillStyle(0x191c22);
      card.fillRect(x, y, itemW, itemH);
      card.lineStyle(1.5, 0x4d5667, 0.8);
      card.strokeRect(x, y, itemW, itemH);
      this.tabContainer?.add(card);

      if (DiscoveryStore.isDiscovered('specialty', d.id)) {
        // 300차 — 카드 오른쪽 위에 그림(어종 · 갯것 · 수확물 · 가공품) — 미발견 실루엣과 같은 그림
        const picKey = this.specialtyPicKey(d);
        const PIC_W = 64, PIC_H = 48;
        if (picKey) {
          const fit = fitFishTexture(this.textures, picKey, PIC_W, PIC_H);
          const src = this.textures.get(picKey).getSourceImage() as { width: number; height: number };
          const pic = Math.max(src.width, src.height) <= 48
            ? this.add.image(x + itemW - 12 - PIC_W / 2, y + 10 + PIC_H / 2, picKey).setScale(Math.max(1, Math.floor(Math.min(PIC_W / src.width, PIC_H / src.height))))
            : this.add.image(x + itemW - 12 - PIC_W / 2, y + 10 + PIC_H / 2, fit.key).setDisplaySize(Math.round(fit.w), Math.round(fit.h));
          this.tabContainer?.add(pic);
        }
        const textW = picKey ? itemW - 27 - PIC_W - 8 : itemW - 27;
        const nameText = clampTextWidth(this.add.text(x + 15, y + 12, d.nameKo, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '15px', color: '#ffd93b', fontStyle: 'bold',
        }), textW);
        const sub = clampTextWidth(this.add.text(x + 15, y + 32, `${regionShort} · ${KIND_KO[d.kind]}${d.gi ? ' · 지리적 표시' : ''}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#747E91',
        }), textW);
        const months = d.months && d.months.length ? `제철 ${d.months.join('·')}월` : '제철 연중';
        const discLine = this.discoveryLine('specialty', d.id);
        const fest = festivalsOfSpecialty(d.id)[0];   // 298차 — 축제 달력의 축제가 있으면 그 기간, 없으면 표의 축제 글
        const festLine = fest ? `${fest.nameKo} ${festivalPeriodLabel(fest)}` : d.festivalKo ?? '';
        const rows: [string, string][] = [
          [months, '#9CA3B2'],
          [`값 ×${d.priceMult}${festLine ? ` · ${festLine}` : ''}`, '#c8a060'],
          [discLine ?? '얻어 봄', '#8fd4b8'],
        ];
        rows.forEach(([label, color], i) => {
          const t = clampTextWidth(this.add.text(x + 15, y + 52 + i * 17, label, {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color,
          }), i === 0 ? textW : itemW - 27);   // 첫 줄은 그림(아래 끝 y+58) 옆
          this.tabContainer?.add(t);
        });
        const note = this.add.text(x + 15, y + 106, d.noteKo, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#B8BDC8', wordWrap: { width: itemW - 27 }, lineSpacing: 1,
        });
        // 두 줄까지만(카드 아래 테를 넘지 않게)
        while (note.getWrappedText().length > 2 && note.text.length > 4) note.setText(note.text.slice(0, -4).trimEnd() + '…');
        this.tabContainer?.add([nameText, sub, note]);
      } else {
        // 300차 — 어종 도감과 같은 실루엣 + ??? + 고장 · 갈래만(「…면 등록」 같은 방법 글은 쓰지 않는다)
        const sil = this.addSilhouette(this.specialtyPicKey(d), x + itemW / 2, y + 52, 120, 60);
        if (sil) this.tabContainer?.add(sil);
        const secretText = this.add.text(x + itemW / 2, y + 96, '???', {
          fontFamily: '"Press Start 2P", monospace', fontSize: '14px', color: '#4F5665',
        }).setOrigin(0.5);
        const hint = clampTextWidth(this.add.text(x + itemW / 2, y + 120, `${regionShort} · ${KIND_KO[d.kind]}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#4E5564',
        }).setOrigin(0.5), itemW - 24);
        this.tabContainer?.add([secretText, hint]);
      }
    });

    this.renderPageNav(maxPage, width, height);
  }

  // ─────────────────────────────────────────────
  // 1c. 아이템 위키 탭 (시드 + 상점 전 품목)
  // ─────────────────────────────────────────────
  private renderItems(): void {
    const { width, height } = this.scale;
    const startX = 40;
    const filterY = 160;
    const startY = 196;
    const itemW = 220;
    let itemH = 118;   // 아래에서 남는 세로에 맞춰 늘린다(381 B 뒤 — 마지막 줄과 쪽 단추 사이가 80px 비었다)
    const colCount = 4;
    const GAP = 16;

    // 카테고리 필터 바
    const cats: InvCategory[] = ['gear', 'consumable', 'food', 'tackle', 'lure', 'quest', 'etc'];
    let fx = startX;
    for (const cat of cats) {
      const selected = this.itemCatFilter === cat;
      const label = CATEGORY_LABEL[cat];
      const bw = 86;
      const btn = this.add.container(fx + bw / 2, filterY + 10).setInteractive(
        new Phaser.Geom.Rectangle(-bw / 2, -12, bw, 24),
        Phaser.Geom.Rectangle.Contains
      );
      const bg = this.add.rectangle(0, 0, bw, 24, selected ? 0x4d5667 : 0x191c22).setStrokeStyle(1, 0x343a45);
      const t = this.add.text(0, 0, label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px',
        color: selected ? '#E5A93B' : '#ABB1BD',
      }).setOrigin(0.5);
      btn.add([bg, t]);
      btn.on('pointerdown', () => {
        this.itemCatFilter = cat;
        this.currentPage = 0;
        this.renderCurrentTab();
      });
      this.tabContainer?.add(btn);
      fx += bw + 8;
    }

    const entries = itemWikiByCategory(this.itemCatFilter);
    const rowsPerPage = Math.max(1, Math.floor((height - 45 - 24 - startY + GAP) / (itemH + GAP)));
    itemH = Math.floor((height - 45 - 24 - startY + GAP) / rowsPerPage) - GAP;
    const perPage = rowsPerPage * colCount;
    const maxPage = Math.max(0, Math.ceil(entries.length / perPage) - 1);
    this.currentPage = Math.min(this.currentPage, maxPage);

    const foundAll = entries.filter((e) => DiscoveryStore.isDiscovered('item', e.id)).length;
    const summary = this.add.text(width - 40, filterY, `${foundAll} / ${entries.length}`, {   // 300차 — 수만
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#9CA3B2',
    }).setOrigin(1, 0);
    this.tabContainer?.add(summary);

    const page = entries.slice(this.currentPage * perPage, (this.currentPage + 1) * perPage);
    page.forEach((entry, idx) => {
      const col = idx % colCount;
      const row = Math.floor(idx / colCount);
      const x = startX + col * (itemW + GAP);
      const y = startY + row * (itemH + GAP);

      const card = this.add.graphics();
      card.fillStyle(0x191c22);
      card.fillRect(x, y, itemW, itemH);
      card.lineStyle(1, 0x343a45, 0.9);
      card.strokeRect(x, y, itemW, itemH);
      this.tabContainer?.add(card);

      if (DiscoveryStore.isDiscovered('item', entry.id)) {
        // 240차 — 카드 전체가 단추: 누르면 상세(가방 [상세보기]와 같은 창)
        const hit = this.add.zone(x, y, itemW, itemH).setOrigin(0, 0).setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => this.openItemDetail(entry));
        hit.on('pointerover', () => { card.clear(); card.fillStyle(0x292e37); card.fillRect(x, y, itemW, itemH); card.lineStyle(1, 0x52b788, 0.9); card.strokeRect(x, y, itemW, itemH); });
        hit.on('pointerout', () => { card.clear(); card.fillStyle(0x191c22); card.fillRect(x, y, itemW, itemH); card.lineStyle(1, 0x343a45, 0.9); card.strokeRect(x, y, itemW, itemH); });
        this.tabContainer?.add(hit);
        // 아이콘 (이미지 아이콘 있으면 이미지, 없으면 이모지)
        const icon = createItemIcon(this, x + 26, y + 26, entry, 30);
        this.tabContainer?.add(icon);

        const nameText = clampTextWidth(this.add.text(x + 48, y + 12, entry.name, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#F0ECE1', fontStyle: 'bold',
        }), itemW - 60);
        const subText = clampTextWidth(this.add.text(x + 48, y + 30, `${entry.subCategory} · ${entry.basePrice.toLocaleString()}원`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#9CA3B2',
        }), itemW - 60);
        this.tabContainer?.add([nameText, subText]);

        // 설명 (2줄 워드랩 — 카드 밖 금지)
        if (entry.desc) {
          const desc = this.add.text(x + 12, y + 50, entry.desc, {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#ABB1BD',
            wordWrap: { width: itemW - 24 }, maxLines: 2,
          });
          this.tabContainer?.add(desc);
        }

        const discLine = this.discoveryLine('item', entry.id);
        const foot = clampTextWidth(this.add.text(x + 12, y + itemH - 20, discLine ?? '얻음', {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#8fd4b8',
        }), itemW - 24);
        this.tabContainer?.add(foot);
      } else {
        // 300차 — 어종 도감처럼 실루엣(아이콘의 알파만) + ??? + 「???에서 구매」 · 「???로 입수」
        //   (사용자 지시 — 「가방 — 플레이로 입수」 · 「직판장에서 구매」는 로직 경로를 글로 보여 준 것이다)
        const sil = this.silhouetteOf(createItemIcon(this, x + itemW / 2, y + Math.round(itemH * 0.3), entry, 44));
        const secretText = this.add.text(x + itemW / 2, y + Math.round(itemH * 0.6), '???', {
          fontFamily: '"Press Start 2P", monospace', fontSize: '13px', color: '#4F5665',
        }).setOrigin(0.5);
        const hint = clampTextWidth(this.add.text(x + itemW / 2, y + Math.round(itemH * 0.8), entry.soldAt.length > 0 ? '???에서 구매' : '???로 입수', {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#4E5564',
        }).setOrigin(0.5), itemW - 24);
        this.tabContainer?.add([sil, secretText, hint]);
      }
    });

    if (entries.length === 0) {
      const empty = this.add.text(width / 2, startY + 120, '이 카테고리에 등록된 품목이 없습니다.', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#697285',
      }).setOrigin(0.5);
      this.tabContainer?.add(empty);
    }

    this.renderPageNav(maxPage, width, height);
  }

  // ─────────────────────────────────────────────
  // 1c. 요리 도감 탭 (156차) — 레시피 × 주재료 변형. 발견한 변형만 이름을 보이고 나머지는 ???
  // ─────────────────────────────────────────────
  /**
   * 레시피별 (발견 수 / 후보 수) — 변형 레시피는 주재료 후보, 전복죽은 1건.
   * 255차 — 변형이 되기 전에 만든 요리(지리 · 구이 …)는 주재료 없이 `generic`으로 기록돼 있다 → 한 항목으로 살려 센다.
   */
  private dishProgressOf(recipeId: string): { found: number; total: number } {
    const generic = DiscoveryStore.isDiscovered('dish', dishDiscoveryId(recipeId, null));
    if (isVariantRecipe(recipeId)) {
      const cands = dishVariantCandidates(recipeId);
      const found = cands.filter((sp) => this.dishVariantFoundId(recipeId, sp) !== null).length;
      return { found: found + (generic ? 1 : 0), total: cands.length + (generic ? 1 : 0) };
    }
    return { found: generic ? 1 : 0, total: 1 };
  }

  /** 이 (레시피 × 주재료) 항목을 발견한 기록 id — 정본 id 또는 옛 id(밤 참돔). 없으면 null */
  private dishVariantFoundId(recipeId: string, sp: string): string | null {
    return dishDiscoveryIdsFor(recipeId, sp).find((id) => DiscoveryStore.isDiscovered('dish', id)) ?? null;
  }

  private renderDishes(): void {
    const { width, height } = this.scale;
    const listX = 40, listY = 160, listW = 260, rowH = 44;
    const paneX = listX + listW + 20, paneW = width - paneX - 40, paneY = listY;
    const paneH = height - 45 - paneY - 10;
    const font = '"Noto Sans KR", sans-serif';

    // 요약 — 전 레시피 합산
    let foundAll = 0, totalAll = 0;
    const known = FIRE_RECIPES.filter(recipeKnown);   // 295차 — 모르는 지역 레시피는 숨긴다(R2)
    for (const r of known) { const p = this.dishProgressOf(r.id); foundAll += p.found; totalAll += p.total; }
    const summary = this.add.text(width - 40, listY - 28, `${foundAll} / ${totalAll}`, {   // 300차 — 수만
      fontFamily: font, fontSize: '12px', color: '#9CA3B2',
    }).setOrigin(1, 0);
    this.tabContainer?.add(summary);

    // 좌: 레시피 목록 — 오른쪽 판 높이 안에서 쪽으로 넘긴다(381 B 뒤 — 목록이 화면 아래로 넘쳐 잘렸다)
    const PAGER_H = 28;
    const fitAll = Math.floor((paneH + 6) / (rowH + 6));
    const perList = known.length > fitAll ? Math.max(1, Math.floor((paneH + 6 - PAGER_H) / (rowH + 6))) : known.length;
    const maxListPage = Math.max(0, Math.ceil(known.length / perList) - 1);
    this.dishListPage = Math.min(Math.max(0, this.dishListPage), maxListPage);
    if (maxListPage > 0) {
      this.renderDishPager(listX + listW / 2 + 52, paneY + paneH - PAGER_H / 2 + 4, maxListPage, this.dishListPage, (p) => { this.dishListPage = p; });
    }
    known.slice(this.dishListPage * perList, (this.dishListPage + 1) * perList).forEach((r, i) => {
      const y = listY + i * (rowH + 6);
      const sel = this.dishRecipeSel === r.id;
      const p = this.dishProgressOf(r.id);
      const btn = this.add.container(listX + listW / 2, y + rowH / 2).setInteractive(
        new Phaser.Geom.Rectangle(-listW / 2, -rowH / 2, listW, rowH), Phaser.Geom.Rectangle.Contains,
      );
      const bg = this.add.rectangle(0, 0, listW, rowH, sel ? 0x4d5667 : 0x191c22).setStrokeStyle(1, sel ? 0xe5a93b : 0x343a45);
      const name = clampTextWidth(this.add.text(-listW / 2 + 12, -8, r.nameKo, {
        fontFamily: font, fontSize: '13px', color: sel ? '#F0ECE1' : '#DCD8CE', fontStyle: 'bold',
      }).setOrigin(0, 0.5), listW - 90);
      const cnt = this.add.text(listW / 2 - 12, -8, `${p.found} / ${p.total}`, {
        fontFamily: font, fontSize: '11px', color: p.found > 0 ? '#7FD6A8' : '#697285',
      }).setOrigin(1, 0.5);
      const kind = dishVariantKind(r.id);
      const sub = clampTextWidth(this.add.text(-listW / 2 + 12, 10, kind ? DISH_KIND_SUB[kind] : (r.family === 'stew_clear' ? '탕 · 국' : ''), {
        fontFamily: font, fontSize: '10px', color: '#9CA3B2',
      }).setOrigin(0, 0.5), listW - 24);
      btn.add([bg, name, cnt, sub]);
      btn.on('pointerdown', () => { if (this.dishRecipeSel !== r.id) this.dishPage = 0; this.dishRecipeSel = r.id; this.renderCurrentTab(); });
      this.tabContainer?.add(btn);
    });

    // 우: 상세
    const r = known.find((x) => x.id === this.dishRecipeSel) ?? known[0];
    const pane = this.add.graphics();
    pane.fillStyle(0x191c22); pane.fillRect(paneX, paneY, paneW, paneH);
    pane.lineStyle(1, 0x343a45, 0.9); pane.strokeRect(paneX, paneY, paneW, paneH);
    this.tabContainer?.add(pane);
    const lore = RECIPE_LORE[r.id];
    const title = this.add.text(paneX + 16, paneY + 14, r.nameKo, { fontFamily: font, fontSize: '18px', color: '#F0ECE1', fontStyle: 'bold' });
    const descT = this.add.text(paneX + 16, title.y + title.height + 8, lore?.shortDescriptionKo ?? r.descKo, {
      fontFamily: font, fontSize: '12px', color: '#ABB1BD', wordWrap: { width: paneW - 32 },
    });
    this.tabContainer?.add([title, descT]);
    let cy = descT.y + descT.height + 10;
    const tipLines: string[] = [];
    if (lore?.cookingTipKo) tipLines.push(`조리 요령 · ${lore.cookingTipKo}`);
    if (lore?.ingredientTipKo) tipLines.push(`재료 요령 · ${lore.ingredientTipKo}`);
    for (const line of tipLines) {
      const t = this.add.text(paneX + 16, cy, line, { fontFamily: font, fontSize: '11px', color: '#8fd4b8', wordWrap: { width: paneW - 32 } });
      this.tabContainer?.add(t);
      cy = t.y + t.height + 4;
    }
    cy += 8;
    const hdr = this.add.text(paneX + 16, cy, isVariantRecipe(r.id) ? '발견한 변형' : '발견 기록', { fontFamily: font, fontSize: '13px', color: '#F0ECE1', fontStyle: 'bold' });
    this.tabContainer?.add(hdr);
    cy = hdr.y + hdr.height + 6;

    // 변형 목록 — 발견한 것은 이름·발견 정보, 나머지는 ??? + 힌트 (§8-10 — 어종 이름을 주지 않는다)
    const entries: { name: string; foot: string | null; found: boolean }[] = [];
    // 300차 — 갈래별 안내 말(DISH_KIND_HINT)은 없앴다 — 행 아래는 「주재료 ???」
    if (isVariantRecipe(r.id)) {
      const base = dishBaseName(r.id, r.nameKo, r.nameEn, '???', '???');
      // 255차 — 변형이 되기 전에 만든 기록(generic)은 레시피 이름 그대로 한 줄
      const genericId = dishDiscoveryId(r.id, null);
      if (DiscoveryStore.isDiscovered('dish', genericId)) entries.push({ name: r.nameKo, foot: this.discoveryLine('dish', genericId), found: true });
      for (const sp of dishVariantCandidates(r.id)) {
        const id = this.dishVariantFoundId(r.id, sp);
        if (id) entries.push({ name: dishDiscoveryName(id), foot: this.discoveryLine('dish', id), found: true });
        else entries.push({ name: base.ko, foot: null, found: false });
      }
      entries.sort((a, b) => Number(b.found) - Number(a.found));
    } else {
      // 188차 — 조리 완료는 `dish` 발견(`discovery_<레시피>_generic`)으로 기록된다(CookingStore).
      //   구 코드는 아이템 위키 id(`inv_dish_<레시피>`)를 찾았는데, 완성 요리 아이템 id는 개체형
      //   (`inv_dish_<레시피>_<순번>`)이라 영영 일치하지 않았다 — 비변형 7종은 만들어도 ??? 였다(AG ⑤b).
      const id = dishDiscoveryId(r.id, null);
      const found = DiscoveryStore.isDiscovered('dish', id);
      entries.push({ name: found ? r.nameKo : '???', foot: found ? this.discoveryLine('dish', id) : null, found });
    }
    const colW = Math.floor((paneW - 32 - 12) / 2), eh = 40;
    const maxRows = Math.max(1, Math.floor((paneY + paneH - 12 - cy) / (eh + 6)));
    // 255차 — 한 판에 못 담으면 쪽으로 넘긴다(◀ n / m ▶ — 머리줄 오른쪽 · 조용한 잘림 금지). 발견한 것이 앞쪽이다
    const perPage = maxRows * 2;
    const maxPage = Math.max(0, Math.ceil(entries.length / perPage) - 1);
    this.dishPage = Math.min(Math.max(0, this.dishPage), maxPage);
    if (maxPage > 0) this.renderDishPager(paneX + paneW - 16, hdr.y + hdr.height / 2, maxPage, this.dishPage, (p) => { this.dishPage = p; });
    const shown = entries.slice(this.dishPage * perPage, (this.dishPage + 1) * perPage);
    // 300차 — 행마다 요리 그림(아이콘 판) — 만든 것은 그대로 · 못 만든 것은 어종 도감과 같은 실루엣. 사진 없는 지역 레시피는 글만
    const dishPic = this.textures.exists(`food_${r.id}__icon`) ? `food_${r.id}__icon` : this.textures.exists(`food_${r.id}`) ? `food_${r.id}` : null;
    const PIC = dishPic ? 30 : 0;
    shown.forEach((e, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = paneX + 16 + col * (colW + 12), y = cy + row * (eh + 6);
      const g = this.add.graphics();
      g.fillStyle(e.found ? 0x242830 : 0x131519); g.fillRect(x, y, colW, eh);
      g.lineStyle(1, e.found ? 0x4d5667 : 0x292d36, 0.9); g.strokeRect(x, y, colW, eh);
      this.tabContainer?.add(g);   // 303차 — 칸 바탕을 먼저 넣는다(그림 뒤에 넣으면 바탕이 그림을 덮는다 — 300차부터 행 그림이 안 보였다)
      if (dishPic) {
        const pic = e.found
          ? (() => { const fit = fitFishTexture(this.textures, dishPic, PIC, PIC); return this.add.image(x + 6 + PIC / 2, y + eh / 2, fit.key).setDisplaySize(Math.round(fit.w), Math.round(fit.h)); })()
          : this.addSilhouette(dishPic, x + 6 + PIC / 2, y + eh / 2, PIC, PIC);
        if (pic) this.tabContainer?.add(pic);
      }
      const tx = x + 10 + (dishPic ? PIC + 4 : 0);
      const nm = clampTextWidth(this.add.text(tx, y + 8, e.name, {
        fontFamily: e.found ? font : '"Press Start 2P", monospace', fontSize: e.found ? '13px' : '10px',
        color: e.found ? '#F0ECE1' : '#4F5665', fontStyle: e.found ? 'bold' : 'normal',
      }), colW - 20 - (dishPic ? PIC + 4 : 0));
      // 300차 — 「다른 어종을 사용해 보세요」(안내 말) 대신 「주재료 ???」
      const ft = clampTextWidth(this.add.text(tx, y + 25, e.found ? (e.foot ?? '만듦') : '주재료 ???', {
        fontFamily: font, fontSize: '10px', color: e.found ? '#8fd4b8' : '#4E5564',
      }), colW - 20 - (dishPic ? PIC + 4 : 0));
      this.tabContainer?.add([nm, ft]);
    });
  }

  /** 255차 — 요리 도감 쪽 넘김 (◀ n / m ▶) — 오른쪽 끝 `right`에 맞춰 높이 `cy`에 둔다(변형 목록 · 381 B 뒤 레시피 목록) */
  private renderDishPager(right: number, cy: number, maxPage: number, page: number, setPage: (p: number) => void): void {
    const font = '"Noto Sans KR", sans-serif';
    const mk = (x: number, label: string, enabled: boolean, onClick: () => void): void => {
      const btn = this.add.container(x, cy).setSize(26, 20);
      const bg = this.add.rectangle(0, 0, 26, 20, 0x343a45).setStrokeStyle(1, 0x4d5667);
      const t = this.add.text(0, 0, label, { fontFamily: font, fontSize: '11px', color: enabled ? '#ffffff' : '#697285' }).setOrigin(0.5);
      btn.add([bg, t]);
      if (enabled) {
        btn.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-13, -10, 26, 20), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
        btn.on('pointerdown', onClick);
        btn.on('pointerover', () => bg.setFillStyle(0x4d5667));
        btn.on('pointerout', () => bg.setFillStyle(0x343a45));
      }
      this.tabContainer?.add(btn);
    };
    const nextX = right - 13;
    const label = this.add.text(nextX - 21, cy, `${page + 1} / ${maxPage + 1}`, {
      fontFamily: 'monospace', fontSize: '12px', color: '#F0ECE1',
    }).setOrigin(1, 0.5);
    this.tabContainer?.add(label);
    // 다시 그리면 누른 단추가 사라져 손 커서가 풀린다 — 같은 자리 단추가 아직 눌리면 되살린다
    mk(nextX, '▶', page < maxPage, () => { setPage(page + 1); this.renderCurrentTab(); if (page + 1 < maxPage) restoreHandCursor(this); });
    mk(label.x - label.width - 21, '◀', page > 0, () => { setPage(page - 1); this.renderCurrentTab(); if (page - 1 > 0) restoreHandCursor(this); });
  }

  // ─────────────────────────────────────────────
  // 2. 조과 기록 탭 렌더링
  // ─────────────────────────────────────────────
  private renderHistory(): void {
    const { width, height } = this.scale;

    // ─────────────────────────────────────────────
    // 정렬 및 필터 헤더 도구 생성
    // ─────────────────────────────────────────────
    const controlY = 160;

    // 1) 필터 텍스트 라벨
    const filterLabel = this.add.text(40, controlY, '출조지 필터:', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '12px',
      color: '#9CA3B2',
    });
    this.tabContainer?.add(filterLabel);

    // 188차 — 필터는 **실제로 낚은 곳**에서 만든다(AG ⑤c). 구 목록은 옛 FieldScene 시절 낚시터 5곳
    //   (거제·양양·제주·여수)을 박아 두어 지금 출조 구역(속초·부산 …)으로는 아무것도 걸러지지 않았다.
    //   많이 낚은 곳부터 최대 5곳 + 전체.
    const counts = new Map<string, number>();
    for (const log of GameState.player.caughtFishHistory) counts.set(log.locationId, (counts.get(log.locationId) ?? 0) + 1);
    const filters = [
      { id: 'all', label: '전체' },
      ...[...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([id]) => ({ id, label: this.locationLabel(id) ?? '그 밖의 곳' })),
    ];
    if (this.filterSpotId !== 'all' && !counts.has(this.filterSpotId)) this.filterSpotId = 'all';

    // 라벨 실측 폭 기준으로 첫 버튼을 배치 — 구 고정값(120)은 라벨(우측 끝 ≈112)과 버튼(좌측 85)이 겹쳤다
    let filterBtnX = 40 + filterLabel.width + 12;   // 버튼 좌측 끝 (폭 가변)
    filters.forEach((filter) => {
      const isSelected = this.filterSpotId === filter.id;
      const text = this.add.text(0, 0, filter.label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '9px',
        color: isSelected ? '#E5A93B' : '#ABB1BD',
      }).setOrigin(0.5);
      // 버튼 폭 = 라벨 실측 + 패딩 (122차 — 영문 'Geoje Breakwater'·'Yangyang Naksan'이 고정 70px 테두리에 닿았다)
      const w = Math.max(70, Math.ceil(text.width) + 14);
      const btn = this.add.container(filterBtnX + w / 2, controlY + 6).setInteractive(
        new Phaser.Geom.Rectangle(-w / 2, -10, w, 20),
        Phaser.Geom.Rectangle.Contains
      );
      const bg = this.add.rectangle(0, 0, w, 20, isSelected ? 0x4d5667 : 0x191c22).setStrokeStyle(1, 0x343a45);

      btn.add([bg, text]);
      btn.on('pointerdown', () => {
        this.filterSpotId = filter.id;
        this.currentPage = 0; // 필터 변경 시 페이지 초기화
        this.renderCurrentTab();
      });
      this.tabContainer?.add(btn);
      filterBtnX += w + 6;
    });

    // 2) 정렬 텍스트 라벨
    const sortLabel = this.add.text(width - 320, controlY, '정렬 방식:', {
      fontFamily: '"Noto Sans KR", sans-serif',
      fontSize: '12px',
      color: '#9CA3B2',
    });
    this.tabContainer?.add(sortLabel);

    // 정렬 버튼들 (최신순, 최대어순, 무게순)
    const sorts = [
      { id: 'latest', label: '최신순' },
      { id: 'length', label: '최대어순' },
      { id: 'weight', label: '무게순' },
    ];

    // 정렬 버튼 3개(폭 60·간격 66)를 우측 끝(width-40)에 맞춰 역산 — 라벨과 겹치지 않게
    let sortBtnX = width - 40 - 30 - 66 * (sorts.length - 1);
    sortLabel.setX(Math.min(width - 320, sortBtnX - 30 - 12 - sortLabel.width));
    sorts.forEach((sort) => {
      const isSelected = this.sortBy === sort.id;
      const btn = this.add.container(sortBtnX, controlY + 6).setInteractive(
        new Phaser.Geom.Rectangle(-30, -10, 60, 20),
        Phaser.Geom.Rectangle.Contains
      );
      const bg = this.add.rectangle(0, 0, 60, 20, isSelected ? 0x4d5667 : 0x191c22).setStrokeStyle(1, 0x343a45);
      const text = this.add.text(0, 0, sort.label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '9px',
        color: isSelected ? '#E5A93B' : '#ABB1BD',
      }).setOrigin(0.5);

      btn.add([bg, text]);
      btn.on('pointerdown', () => {
        this.sortBy = sort.id as any;
        this.currentPage = 0;
        this.renderCurrentTab();
      });
      this.tabContainer?.add(btn);
      sortBtnX += 66;
    });

    // 구분선
    const divider = this.add.graphics();
    divider.lineStyle(1.5, 0x343a45, 0.6);
    divider.lineBetween(40, 195, width - 40, 195);
    this.tabContainer?.add(divider);

    // ─────────────────────────────────────────────
    // 데이터 필터링 및 정렬 처리
    // ─────────────────────────────────────────────
    let rawLogs = [...GameState.player.caughtFishHistory];

    // 필터링
    if (this.filterSpotId !== 'all') {
      rawLogs = rawLogs.filter(log => log.locationId === this.filterSpotId);
    }

    // 정렬
    rawLogs.sort((a, b) => {
      if (this.sortBy === 'latest') {
        return new Date(b.caughtAt).getTime() - new Date(a.caughtAt).getTime();
      } else if (this.sortBy === 'length') {
        return b.lengthCm - a.lengthCm;
      } else {
        return b.weightGram - a.weightGram;
      }
    });

    // ─────────────────────────────────────────────
    // 목록 렌더링 (페이징 적용)
    // ─────────────────────────────────────────────
    const logStartY = 210;
    const logH = 50;

    const pageStart = this.currentPage * this.ITEMS_PER_PAGE;
    const pageItems = rawLogs.slice(pageStart, pageStart + this.ITEMS_PER_PAGE);

    if (pageItems.length === 0) {
      const emptyText = this.add.text(width / 2, logStartY + 100, '기록된 조과 정보가 없습니다.', {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '14px',
        color: '#697285',
      }).setOrigin(0.5);
      this.tabContainer?.add(emptyText);
    } else {
      pageItems.forEach((log, index) => {
        const itemY = logStartY + index * (logH + 10);
        const fish = FISH_DATABASE.find(f => f.id === log.fishSpeciesId);
        const spotName = this.locationLabel(log.locationId);

        const rowBg = this.add.rectangle(width / 2, itemY + logH / 2, width - 80, logH, 0x191c22).setStrokeStyle(1.0, 0x343a45);
        this.tabContainer?.add(rowBg);

        // 어종명 및 크기 정보
        const nameTxt = `${fish ? fish.nameKo : '알 수 없는 어종'}   ${log.lengthCm} cm  /  ${(log.weightGram / 1000).toFixed(2)} kg`;
        const nameTextObj = clampTextWidth(this.add.text(60, itemY + 10, nameTxt, {
          fontFamily: '"Noto Sans KR", sans-serif',
          fontSize: '14px',
          color: log.isBestRecord ? '#ffeeaa' : '#F0ECE1',
          fontStyle: log.isBestRecord ? 'bold' : 'normal',
        }), width - 200);   // 우측 왕관 배지 자리 확보
        this.tabContainer?.add(nameTextObj);

        // 왕관 표시 (최대어일 때)
        if (log.isBestRecord) {
          const crownText = this.add.text(60 + nameTextObj.width + 10, itemY + 12, '최대어', {
            fontFamily: '"Noto Sans KR", sans-serif',
            fontSize: '10px',
            color: '#ffdd44',
            fontStyle: 'bold',
          });
          this.tabContainer?.add(crownText);
        }

        // 장비, 미끼 정보 및 수온/물때 정보
        const dateStr = new Date(log.caughtAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
        const subTxt = `${spotName ?? '알 수 없는 낚시터'}  ·  ${log.tackleUsed.rigType.replace('_flowing', '').replace('_sinker', '')} (${log.baitUsed})  ·  수온 ${log.waterTempC}°C  ·  ${log.tidePhase}물  ·  ${dateStr}`;
        const subTextObj = clampTextWidth(this.add.text(60, itemY + 30, subTxt, {
          fontFamily: '"Noto Sans KR", sans-serif',
          fontSize: '11px',
          color: '#9CA3B2',
        }), width - 120);   // 행 배경(width-80) 안쪽
        this.tabContainer?.add(subTextObj);
      });
    }

    this.renderPageNav(Math.max(0, Math.ceil(rawLogs.length / this.ITEMS_PER_PAGE) - 1), width, height);
  }

  /**
   * 페이지 네비게이션 (◀ 이전 · n/N · 다음 ▶) — 두 탭이 공유.
   * 구 구현은 조과 기록 탭 안에만 있어, **도감 탭은 페이징 없이 전 어종을 그려**
   * 화면(720) 밖으로 넘쳤다 (사용자 리포트 2026-08-04 "하단이 잘림").
   */
  private renderPageNav(maxPage: number, width: number, height: number): void {
    const navY = height - 45;
    const mkBtn = (dx: number, label: string, enabled: boolean, onClick: () => void): void => {
      const btn = this.add.container(width / 2 + dx, navY).setInteractive(
        new Phaser.Geom.Rectangle(-40, -12, 80, 24),
        Phaser.Geom.Rectangle.Contains,
      );
      const bg = this.add.rectangle(0, 0, 80, 24, 0x343a45).setStrokeStyle(1.0, 0x4d5667);
      const t = this.add.text(0, 0, label, {
        fontFamily: '"Noto Sans KR", sans-serif',
        fontSize: '11px',
        color: enabled ? '#ffffff' : '#697285',
      }).setOrigin(0.5);
      btn.add([bg, t]);
      if (enabled) {
        btn.on('pointerdown', onClick);
        btn.on('pointerover', () => bg.setFillStyle(0x4d5667));
        btn.on('pointerout', () => bg.setFillStyle(0x343a45));
      }
      this.tabContainer?.add(btn);
    };

    mkBtn(-80, '◀ 이전', this.currentPage > 0, () => { this.currentPage--; this.renderCurrentTab(); });
    const pageIndexText = this.add.text(width / 2, navY, `${this.currentPage + 1} / ${maxPage + 1}`, {
      fontFamily: 'monospace', fontSize: '12px', color: '#F0ECE1',
    }).setOrigin(0.5);
    this.tabContainer?.add(pageIndexText);
    mkBtn(80, '다음 ▶', this.currentPage < maxPage, () => { this.currentPage++; this.renderCurrentTab(); });
  }
}
