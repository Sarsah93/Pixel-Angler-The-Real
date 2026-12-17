/**
 * @file FarmFieldSystem.ts
 * @description 247차 — 마당 텃밭을 칸마다 그리고, 손에 든 것으로 그 칸에 일을 하는 필드 시스템
 *              (사용자 「땅 개간 · 관리 · 씨뿌리기 · 모종 심기 등 모든 상호작용을 스타듀밸리처럼 칸 당 작물에 대해 연출과 동적 UI로 —
 *              미니게임은 해당 칸에서 상호작용 시 팝업, 끝나면 완료된 상태가 탑다운 칸에 보이게」)
 *
 * ── 칸 그림(247차 2차 — 한 칸 = 2×2 타일 · 40px. 401차부터 1px로 굽는다 — `FarmCellArt` · 셀아웃 테두리 · 세 단 음영 · 같은 상태는 한 텍스처) ──
 *  사용자 「한 칸이 캐릭터 머리보다 작아 어느 칸인지 알기 어렵다 — 2×2를 한 칸으로 · 그림도 키우고 · 밟은 칸 테두리만 약하게」.
 *  구세이브의 4×3 타일 구획(한 칸 = 1타일)은 씬이 자리가 나면 넓히고, 못 넓히면 1배로 그린다(칸 크기 = 발자국 ÷ 칸 수).
 *  흙(풀밭 · 일군 이랑 · 젖은 흙 · 퇴비 · 검은 비닐 · 짚) → 작물(모양 13가지 × 자람 · 익은 열매 · 쓰러짐 · 병 반점 · 벌레) →
 *  해 둔 일(지주 + 묶은 끈 수 · 유인망 · 방충망 · 새 그물 · 부직포 · 북준 흙 · 배추 묶은 띠) → 말리는 단 · 다 마른 단 · 서리 ·
 *  김맬 때가 된 칸의 잡초. 402차부터 칸 위 아이콘은 없다(설정 「놀이 → 텃밭 표시」로 되살린다) —
 *  할 일은 그림이 말한다(`CARE_SIGN` — 시듦 · 기욺 · 누런 잎 · 드러난 덩이 · 벌레 · 새 · 촘촘한 싹 · 곁순 · 꽃대 · 고인 물 · 서리 …).
 *
 * ── 겨누기 · 손에 든 것 ──
 *  밟고 선 칸이 그 칸이다 — 그 칸 테두리만 약하게 빛난다. 무엇을 할지는 머리 위 안내(검은 글자 · 흰 테)가 말한다.
 *  [F](또는 손 닿는 칸 왼쪽 클릭)는 퀵슬롯에 든 것을 쓴다:
 *   호미 = 일구기(김매기 · 북주기 · 캐기) · 물뿌리개 = 물 주기(누르고 있는 시간 = 양: 조금 → 보통 → 흠뻑) ·
 *   씨앗 · 모종 · 종구 = 심기 · 낫 · 수확 가위 · 쇠스랑 = 거두기 · 지주대 · 끈 · 비료 · 약 · 망 … = 그 일의 작업 장면(`FarmActions`).
 *  손에 맞는 것이 없으면 그 칸의 할 일 · 거두기 · 털기 · 텃밭 창 열기를 고른다(겹치면 선택 창).
 *  402차 — 칸을 밟고 서면(설정에 따라 [F]를 누르면) 밭 옆에 칸 카드(`ui/FarmCellCard`)가 뜬다 — 단계 · 다음까지 · 물기 · 할 일(드는 것 · 값 · 시간).
 *  나무 갓 아래 칸은 그늘(`FarmCellState.shade` — 볕 작물이 더디다) · 키 큰 칸 뒤에 서면 그 칸이 비친다.
 * ── 연출 ──
 *  흙 튐(일구기 · 캐기) · 물줄기 · 씨앗이 떨어짐 · 모종이 날아와 꽂힘 · 반짝임(작업 끝) · 거둔 것이 튀어 올라 가방으로 · 베어 눕힘.
 * ── 248차 — 땅지렁이 ──
 *  일구기 · 캐기 · 김매기 · 북주기 · 칸 비우기 뒤(그리고 비 오는 동안 텃밭 가까이에서) 흙 위로 드러난 지렁이가
 *  그 칸에서 꿈틀거린다(맵과 같은 2px 입자 · 칸마다 최대 3마리). 그 칸에서 [F](또는 손 닿는 칸 클릭)는 손에 든 것보다 먼저
 *  「지렁이 줍기」다 — 가방 생미끼 「땅지렁이」. 90초 안에 줍지 않으면 흐려지며 다시 파고든다.
 */

import Phaser from 'phaser';
import { Y_SORT } from './YSort.js';
import {
  FARM_COLS, FARM_CELLS, regionOfRegionalPlot, specialtyOf, getCrop, cellStage, cellReady, ripeStageOf, startOf, cultivationOf, cropStartOfItem, wildUnknown,
  CARE_TASK_KO, PROCESS_LAST_KO, WATER_AMOUNT_KO, SICKLE_ID, HARVEST_SCISSORS_ID, FORK_ID, DISEASE_DEFS, EARTHWORM_TUNING, itemBaseId,
  DISEASE_KO, getFarmSupply, daysToNextHarvest, processHoursLeft, cellDay, likesShade,
  type CropDef, type FarmCellState, type MapObject, type WaterAmount, type CareTaskId,
} from '@tra/core';
import { FarmStore, HOMI_ID, WATERING_CAN_ID, careGroupSeconds, type FarmActionResult, type FarmCareRow, type FarmStoreImpl } from '../../store/FarmStore.js';
import { FarmCellCard, type FarmCardModel, type FarmCardTask } from '../../ui/FarmCellCard.js';
import { farmCardMode, farmMarks, farmPrefsSig } from '../../ui/FarmPrefs.js';
import { InventoryStore, type InvItem } from '../../store/InventoryStore.js';
import { GameState } from '../../store/GameState.js';
import { addPixelIcon } from '../../ui/PixelIcon.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import { a11ySig, cv, shapeCuesOn } from '../../ui/ColorAssist.js';
import { DraggablePanel } from '../../ui/DraggablePanel.js';
import { openCareTask, openProcess, type FarmActionHost, type FarmActionWhat } from '../../ui/FarmActions.js';
import { careTaskIcon } from '../../ui/FarmWorkPanel.js';
import { maybeStartTour, type TourOptions } from '../../ui/GuideTour.js';
import { shapeOf, type Shape } from '../../data/CropShapes.js';
import { FARM_WORM_TEX } from '../../data/ForageTextures.js';
import { GAME_WIDTH } from '../../PhaserConfig.js';
import {
  CELL_ART, bakeTexture, hashStr, plantSlots, drawSoil as drawSoilArt, drawPlants as drawPlantArt, drawDeco as drawDecoArt,
  type SoilSpec, type PlantSpec, type DecoSpec, type CropSign, type SoilSign,
} from './FarmCellArt.js';
import { t as tl } from '../../i18n/I18n.js';
import type { InteractOption } from '../../ui/InteractChoicePanel.js';
import { playSfx } from '../../audio/SfxBank.js';

export interface FarmFieldHost {
  scene: Phaser.Scene;
  tr: number;
  /** 마당의 텃밭 설치물 */
  plots: () => MapObject[];
  /** 발 위치(세상 좌표) · 바라보는 쪽 */
  feet: () => { x: number; y: number };
  facing: () => 'up' | 'down' | 'left' | 'right';
  /** 마우스(세상 좌표) — 캔버스 밖이면 null */
  pointer: () => { x: number; y: number } | null;
  floatingHint: (msg: string) => void;
  pushLog: (msg: string) => void;
  /** 텃밭 창(그 칸을 고른 채로) */
  openPanel: (o: MapObject, cell: number) => void;
  openPopup: (build: (close: () => void) => DraggablePanel) => void;
  /** 가방이 바뀌었다(퀵슬롯 · 인벤토리 창 갱신) */
  inventoryChanged: () => void;
  /** 창이 떠 있거나 멈춤 · 연출 중 */
  blocked: () => boolean;
  /** 306차 — 그릴 텃밭 저장소(남의 집 구경 중이면 집주인이 보낸 집 모습 · 없으면 내 텃밭) */
  store?: () => FarmStoreImpl;
  /** 402차 — [F] 선택 창이 떠 있다(칸 카드를 그대로 둔다) */
  choiceOpen?: () => boolean;
  /** 402차 — 세상 사각형이 나무 갓 아래인 몫(0..1) — 칸 그늘 */
  shadeOf?: (x: number, y: number, w: number, h: number) => number;
  /**
   * 403차 — 구획의 칸 놓임(세상 px). 없으면 마당 규칙(설치물 발자국 · 4×3 · 칸 = 발자국 ÷ 칸 수).
   * 지역 빌린 밭(2×2 · 칸 40px)처럼 설치물이 아닌 구획이 쓴다.
   */
  layoutOf?: (o: MapObject) => FarmPlotLayout | null;
}

/** 403차 — 한 구획의 칸 놓임(세상 px) */
export interface FarmPlotLayout { x: number; y: number; cols: number; rows: number; cell: number }

/** 「가까이」를 재는 칸 — 홈타운 타일(20px) 기준으로 적어 둔 거리(타일 수)를 px로 */
const NEAR_UNIT = 20;

/** 겨눈 칸 */
interface FarmTarget { o: MapObject; idx: number }

interface CellView {
  soil: Phaser.GameObjects.Container;
  soilImg: Phaser.GameObjects.Image;
  plant: Phaser.GameObjects.Container;
  plantImg: Phaser.GameObjects.Image;
  deco: Phaser.GameObjects.Container;
  decoImg: Phaser.GameObjects.Image;
  sig: string;
  decoSig: string;
  /** 402 — 키 큰 포기 · 지주 · 터널(뒤에 선 사람을 가린다 — 비침) */
  tall?: boolean;
  ind?: Phaser.GameObjects.Image;
  indKey?: string;
  /** 251차 — 점을 만든 때의 색 보정 서명(바뀌면 다시 만든다) */
  indSig?: string;
}

/** 248차 — 흙 위로 드러난 땅지렁이 한 마리(2px 입자 그림 · 꿈틀거림) */
interface WormSprite { g: Phaser.GameObjects.Graphics; phase: number; dir: 1 | -1 }

/** 248차 — 지렁이 색(머리 · 몸 · 환대 · 그림자) */
const WORM = { head: 0x9a3442, body: 0xd8707c, band: 0xf4b8c0, shadow: 0x1c100a };

/** 손에 들면 칸에 쓰는 도구 */
const HARVEST_TOOLS = new Set([SICKLE_ID, HARVEST_SCISSORS_ID, FORK_ID]);
/** 물 붓는 시간(ms) → 양 */
const POUR_MS = { normal: 420, deep: 1000 };
/** 손 닿는 거리 — 칸 크기의 배수(발에서 그 칸 가운데까지 · 왼쪽 클릭) */
const REACH = 1.6;
/** 칸 그림 단위 — 401차부터 한 칸 = 40(1px 굽기 · `FarmCellArt`) · 칸이 다르면 컨테이너 배율로 맞춘다 */
const ART = CELL_ART;
/** 사람 깊이는 몸 y(= 발 − 9)로 센다(`RegionFieldScene.PLAYER_FOOT_OFFSET`) — 포기 깊이를 같은 자로 맞춘다 */
const FEET_OFFSET = 9;

// ── 색 ──
const C = { leaf: 0x6cbc48 };
/** 402 — 칸 카드의 흐린 글자(`UI_TEXT.muted`와 같다) */
const UI_MUTED = '#9EA5B4';

/**
 * 402 — 할 일 → 그림 징후(사용자 「그 작은 픽셀 차이라도 유저가 보고 직접 조치를 해야 하도록」).
 * 칸 위 아이콘 대신 작물 · 흙이 그 일을 말한다. 없는 일(김매기 = 잡초 · 걷어 내기 = 병 반점)은 이미 그림에 있다.
 */
const CARE_SIGN: Partial<Record<CareTaskId, CropSign | SoilSign>> = {
  prick_out: 'crowd', thin: 'crowd', ridge_mulch: 'puddle', stake: 'flop', tie: 'flop', trellis: 'flop',
  pinch_flower: 'bud', remove_suckers: 'sucker', pinch_tip: 'tip', remove_flower: 'bolt', pollinate: 'flower', thin_fruit: 'fruitset',
  topdress: 'pale', stevia_feed: 'pale', strip_leaves: 'pale', harden_off: 'pale', cover_dark: 'pale', uncover_light: 'pale',
  spray_fungicide: 'spots', spray_phosphite: 'spots', spray_calcium: 'spots',
  spray_insecticide: 'bugs', net_cover: 'bugs', pick_pests: 'bugs', bird_net: 'birds',
  hill_up: 'tuber', acidify: 'chlor', prune: 'leggy', remove_runner: 'runner', tie_head: 'open',
  frost_cover: 'frost', straw_mulch: 'frost', tread: 'heave', water_flood: 'dry', mist: 'wilt', slit_bag: 'crowd',
};
const SOIL_SIGNS = new Set<string>(['dry', 'puddle', 'frost', 'heave']);

function produceColor(crop: CropDef, cell: FarmCellState): number {
  const ripe = ripeStageOf(cell, crop);
  switch (crop.variant?.of ?? crop.id) {
    case 'chili': case 'cheongyang': return ripe === 'red' ? 0xd8281e : ripe === 'turning' ? 0x8a2a1a : 0x3f9a3a;
    case 'tomato': case 'cherry_tomato': return 0xe0402a;
    case 'eggplant': return 0x5a2a6a;
    case 'cucumber': case 'bitter_melon': return 0x4a9a34;
    case 'zucchini': return 0x6ab04a;
    case 'korean_melon': return 0xf0d040;
    case 'watermelon': return 0x2a6a2a;
    case 'gourd': return 0xc8e8a0;
    case 'okra': return 0x6ab04a;
    case 'strawberry': return 0xe8243a;
    case 'blueberry': return 0x3a4aa8;
    case 'corn': return 0xe8d070;
    case 'soybean': case 'cowpea': return 0x8ab04a;
    case 'chamkkae': return 0x9aaa5a;
    case 'deulkkae': return 0x5a7a3a;
    case 'carrot': return 0xe8802a;
    case 'radish': case 'turnip': return 0xeef0e8;
    default: return 0xe8d070;
  }
}

/** 모양별 포기 수(20px 칸에 그릴 수) */
function plantsInCell(shape: Shape, crop: CropDef, cell: FarmCellState): number {
  const st = startOf(crop, cell.start);
  if (shape === 'vine' || shape === 'shrub') return 1;
  if (shape === 'corn' || shape === 'upright') return st?.kind === 'seedling' ? Math.min(2, st.perCell) : 2;
  if (shape === 'rosette') return crop.id === 'napa_cabbage' ? 1 : 2;
  if (shape === 'bush') return st?.kind === 'seedling' && st.perCell === 1 ? 1 : 2;
  if (shape === 'grass') return 4;
  return 3;
}
export class FarmFieldSystem {
  /** 306차 — 지금 그리는 텃밭 저장소(남의 집 구경 중이면 집주인이 보낸 집 모습) */
  private get fs(): FarmStoreImpl { return this.host.store?.() ?? FarmStore; }

  private host: FarmFieldHost;
  private views = new Map<string, CellView[]>();
  private target: FarmTarget | null = null;
  private targetG: Phaser.GameObjects.Graphics;
  private pour: { t: FarmTarget; startMs: number; viaMouse: boolean } | null = null;
  private pourG: Phaser.GameObjects.Graphics;
  private pourText: Phaser.GameObjects.Text;
  private keyUp: () => void;
  private refreshAt = 0;
  private toured = false;
  /** 밟고 선 칸이라 잠시 감춘 「지금 할 것」 아이콘 */
  private hiddenInd?: Phaser.GameObjects.Image;
  /** 하네스 · 가이드 판정 — 이 세션에서 칸에 한 일 */
  readonly did = { till: 0, water: 0, plant: 0, harvest: 0, care: 0, worms: 0 };
  /** 248차 — 드러난 지렁이 그림(`구획:칸` → 그 칸의 지렁이들) · 비 오는 날 확인 시계 */
  private wormViews = new Map<string, WormSprite[]>();
  private rainCheckAt = 0;
  /** 402차 — 칸 카드 · 그 칸을 밟은 때 · [F]로 띄운 칸(설정 「[F]를 누를 때」) */
  private card: FarmCellCard;
  private cardCell = '';
  private cardSince = 0;
  private cardKeyCell = '';
  private cardModelAt = 0;
  private cardModel: FarmCardModel | null = null;

  constructor(host: FarmFieldHost) {
    this.host = host;
    const scene = host.scene;
    this.targetG = scene.add.graphics().setDepth(6.45);
    this.pourG = scene.add.graphics().setDepth(62);
    this.pourText = scene.add.text(0, 0, '', worldLabelStyle(11)).setOrigin(0.5, 1).setDepth(62).setVisible(false);
    // 밟은 칸 테두리 — 약하게 숨 쉬듯(사용자 「테두리만 약하게 하이라이트」)
    scene.tweens.add({ targets: this.targetG, alpha: { from: 0.75, to: 0.35 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.card = new FarmCellCard(scene);
    this.keyUp = () => this.finishPour(false);
    scene.input.keyboard?.on('keyup-F', this.keyUp);
  }

  destroy(): void {
    this.host.scene.input.keyboard?.off('keyup-F', this.keyUp);
    this.clearAll();
    this.wormViews.forEach((ws) => ws.forEach((w) => w.g.destroy()));
    this.wormViews.clear();
    this.targetG.destroy();
    this.pourG.destroy();
    this.pourText.destroy();
    this.card.destroy();
  }

  /** 칸을 밟고 섰는가 */
  get hasTarget(): boolean { return !!this.target; }

  /** 창이 떠 있는 동안 — 겨눔 · 테두리를 걷는다(씬 update가 일찍 돌아갈 때 부른다) */
  idle(): void {
    // 402 — [F] 선택 창이 떠 있는 동안은 칸 카드를 그대로 둔다(고르는 동안 보며 고른다)
    if (!(this.card.visible && this.host.choiceOpen?.())) { this.card.hide(); this.cardCell = ''; this.cardKeyCell = ''; }
    if (!this.target) return;
    this.target = null;
    this.targetG.clear();
  }

  /** 402차 — [F]를 눌렀다(씬이 선택지를 모으기 전에 부른다) — 「[F]를 누를 때」면 지금 칸의 카드를 띄운다 */
  noteInteractKey(): void {
    const t = this.target;
    if (!t) return;
    this.cardKeyCell = `${t.o.instanceId}:${t.idx}`;
    this.cardModelAt = 0;
  }

  // ═══════════════════════════════════════
  // 칸 그림
  // ═══════════════════════════════════════

  clearAll(): void {
    this.views.forEach((vs) => vs.forEach((v) => this.destroyView(v)));
    this.views.clear();
  }

  /** 403차 — 사라진 구획의 칸 그림을 걷는다(돌려준 · 거둬 간 빌린 밭) */
  dropPlot(id: string): void {
    this.views.get(id)?.forEach((v) => this.destroyView(v));
    this.views.delete(id);
  }

  private destroyView(v: CellView): void {
    v.soil.destroy(); v.plant.destroy(); v.deco.destroy(); v.ind?.destroy();
  }

  /** 모든 텃밭을 다시 맞춘다(바뀐 칸만 다시 그린다) */
  refreshAll(): void {
    for (const o of this.host.plots()) this.renderPlot(o);
  }

  /** 한 구획 — 칸마다 서명이 바뀐 것만 다시 그린다 */
  renderPlot(o: MapObject, pop?: { idx: number; part: 'plant' | 'deco' }): void {
    const plot = this.fs.has(o.instanceId) ? this.fs.plot(o.instanceId) : null;
    let vs = this.views.get(o.instanceId);
    const L = this.layout(o);
    const k = L.cell / ART;
    const n = L.cols * L.rows;
    if (!vs) {
      vs = [];
      for (let i = 0; i < n; i++) {
        const { x: x0, y: y0, s: cs } = this.cellRect(o, i);
        const sc = this.host.scene;
        const soilImg = sc.add.image(0, 0, '__DEFAULT').setOrigin(0, 0);
        const soil = sc.add.container(x0, y0, [soilImg]).setScale(k).setDepth(6.02 + y0 * (Y_SORT.k * 0.01));
        // 포기 · 지주는 서 있는 물건이다 — 사람과 같은 깊이 규칙(20 + 몸 y × 0.001)으로 앞뒤를 가린다:
        //   밑동이 사람 발보다 아래(화면 아래)면 사람 앞에 선다 → 밟고 선 칸의 작물이 사람에 가려 안 보이던 것을 막는다
        const yd = 20 + (y0 + cs - FEET_OFFSET) * Y_SORT.k;
        const plantImg = sc.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setVisible(false);
        const plant = sc.add.container(x0 + cs / 2, y0 + cs, [plantImg]).setScale(k).setDepth(yd);
        const decoImg = sc.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setVisible(false);
        const deco = sc.add.container(x0 + cs / 2, y0 + cs, [decoImg]).setScale(k).setDepth(yd + 0.00005);
        vs.push({ soil, soilImg, plant, plantImg, deco, decoImg, sig: '', decoSig: '' });
      }
      this.views.set(o.instanceId, vs);
    }
    const near = this.playerNear(o, 6);
    for (let i = 0; i < n; i++) {
      const c = plot?.cells[i];
      const v = vs[i];
      const { x: x0, y: y0, s: cs } = this.cellRect(o, i);
      // 402 — 나무 갓 아래인 몫(그늘 — core가 볕 작물의 자람을 늦춘다). 내 텃밭만 쓴다(남의 집 구경은 보기만)
      if (c && this.host.shadeOf && this.fs === FarmStore) {
        const sh = Math.round(this.host.shadeOf(x0, y0, cs, cs) * 4) / 4;
        if ((c.shade ?? 0) !== sh) { if (sh > 0) c.shade = sh; else delete c.shade; }
      }
      const sig = this.cellSig(o.instanceId, i, c);
      if (sig !== v.sig) {
        v.sig = sig;
        v.soilImg.setTexture(this.soilKey(o.instanceId, i, c));
        const pk = this.plantKey(o.instanceId, i, c);
        if (pk) v.plantImg.setTexture(pk);
        v.plantImg.setVisible(!!pk);
        v.tall = this.isTall(c);
      }
      const decoSig = this.decoSig(c);
      if (decoSig !== v.decoSig) {
        v.decoSig = decoSig;
        const dk = this.decoKey(c);
        if (dk) v.decoImg.setTexture(dk);
        v.decoImg.setVisible(!!dk);
        v.tall = this.isTall(c);
      }
      // 지금 할 것 하나 — 칸 오른쪽 위 모서리의 색 점(거둘 때 초록 · 털 때 금빛 · 할 일 주황 · 목마름 파랑) 또는 할 일 그림.
      //   402 — 기본은 그리지 않는다(작물 · 흙 그림이 말한다 — 설정 「텃밭 표시」로 점 · 그림을 되살린다)
      const marks = farmMarks();
      const ind = near && c && marks !== 'art' ? this.indicatorOf(o.instanceId, i, c) : null;
      const indSig = `${a11ySig()}|${farmPrefsSig()}`;
      if (ind !== (v.indKey ?? null) || (ind && v.indSig !== indSig)) {
        v.ind?.destroy(); v.ind = undefined; v.indKey = ind ?? undefined; v.indSig = indSig;
        if (ind) {
          const img = cs >= 32 && marks === 'icon' ? this.indicatorImage(ind, o.instanceId, i, x0 + cs - 10, y0 + 10) : null;
          const mark = img ?? this.pipImage(ind, x0 + cs - 4, y0 + 3);
          mark.setDepth(59 + y0 * (Y_SORT.k * 0.01));   // 사람 · 포기보다 위(가리지 않게) · 안내 글자(60)보다 아래
          this.host.scene.tweens.add({ targets: mark, y: mark.y - (img ? 2 : 1), duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
          v.ind = mark;
        }
      }
    }
    if (pop) {
      const v = vs[pop.idx];
      const obj = pop.part === 'plant' ? v.plant : v.deco;
      this.host.scene.tweens.add({ targets: obj, scaleY: { from: k * 0.3, to: k }, scaleX: { from: k * 1.3, to: k }, duration: 260, ease: 'Back.easeOut' });
    }
  }

  private cellSig(plotId: string, idx: number, c?: FarmCellState): string {
    if (!c) return 'none';
    const crop = c.cropId ? getCrop(c.cropId) : undefined;
    const st = cellStage(c);
    const g = Math.round((c.picks > 0 ? 0.7 + 0.3 * c.regrow : c.growth) * 12);
    const ws = this.fs.waterState(plotId, idx)?.state ?? '';
    const dz = (this.fs.diseases(plotId, idx).map((d) => `${d.id}${d.severity > 0.5 ? 2 : 1}`)).join(',');
    const weed = crop && this.fs.careRows(plotId, idx).some((r) => r.st.def.id === 'weed' && r.st.status === 'due') ? 'w' : '';
    const ripe = crop ? ripeStageOf(c, crop) ?? '' : '';
    return [c.tilled ? 1 : 0, c.cropId ?? '', st, g, ws, c.compost ? 'c' : '', dz, weed, ripe, c.lodged ? 'L' : '', c.frostedAt ? 'F' : '',
      c.process ? (c.process.dryAt ? 'D' : `d${Math.round(c.process.dryH / 24)}`) : '', wildUnknown(c) ? 'u' : '', c.moisture >= 0.6 ? 'wet' : '',
      // 402 — 그림 징후가 바뀌면 다시 굽는다(할 일이 열리고 닫힘)
      (({ plant, soil }) => `${plant.join(',')}/${soil.join(',')}`)(this.signsOf(plotId, idx, c))].join('|');
  }

  /** 해 둔 일(지주 · 망 · 덮개 · 북주기)만의 서명 — 바뀌면 그 겹만 다시 그리고 튀어나오게 한다 */
  private decoSig(c?: FarmCellState): string {
    if (!c?.cropId || c.process) return '';
    const cr = c.care ?? {};
    const keys: CareTaskId[] = ['stake', 'tie', 'trellis', 'net_cover', 'bird_net', 'frost_cover', 'hill_up', 'tie_head', 'ridge_mulch', 'straw_mulch', 'cover_dark'];
    return keys.map((k) => `${k}${cr[k]?.done ?? 0}`).join(',') + (this.recent(c, 'frost_cover') ? 'fc' : '') + (c.lodged ? 'L' : '')
      + `g${Math.round((c.picks > 0 ? 1 : c.growth) * 6)}`;   // 401차 — 터널 높이가 자람을 따른다
  }

  /** 부직포처럼 철 따라 덮는 것 — 최근(150일 안)에 했는가 */
  private recent(c: FarmCellState, k: CareTaskId): boolean {
    const r = c.care?.[k];
    return !!r && r.done > 0 && Date.now() - r.lastMs < 150 * 86_400_000;
  }

  /** 401차 — 흙 칸(1px 굽기 · `FarmCellArt.drawSoil`) */
  /** 402 — 사람을 가릴 만큼 키 큰 칸(옥수수 · 다 자란 곧은 작물 · 지주 · 유인망 · 터널) */
  private isTall(c?: FarmCellState): boolean {
    const crop = c?.cropId ? getCrop(c.cropId) : undefined;
    if (!c || !crop || c.process) return false;
    const sh = shapeOf(crop), g = c.picks > 0 ? 1 : c.growth;
    const cr = c.care ?? {};
    return (sh === 'corn' && g > 0.3) || (sh === 'upright' && g > 0.65) || (cr.stake?.done ?? 0) > 0 || (cr.trellis?.done ?? 0) > 0
      || (cr.net_cover?.done ?? 0) > 0 || (cr.bird_net?.done ?? 0) > 0;
  }

  /** 402 — 사람이 키 큰 칸 바로 뒤(위쪽 줄)에 서면 그 칸 포기 · 해 둔 일이 비친다(R10 「가리면 비친다」) */
  private fadeTall(): void {
    const f = this.host.feet();
    for (const [, vs] of this.views) for (const v of vs) {
      const behind = !!v.tall && v.plant.y > f.y && v.plant.y - 56 < f.y && Math.abs(v.plant.x - f.x) < 22;
      const a = behind ? 0.45 : 1;
      if (v.plant.alpha !== a) { v.plant.setAlpha(a); v.deco.setAlpha(a); }
    }
  }

  /** 402 — 이 칸의 그림 징후(지금 할 일 · 목마름) — 아이콘 대신 작물 · 흙이 말한다 */
  private signsOf(plotId: string, idx: number, c?: FarmCellState): { plant: CropSign[]; soil: SoilSign[] } {
    const plant = new Set<CropSign>(), soil = new Set<SoilSign>();
    if (c?.cropId && !c.process && !wildUnknown(c)) {
      for (const r of this.fs.careRows(plotId, idx)) {
        if (r.st.status !== 'due') continue;
        const sg = CARE_SIGN[r.st.def.id];
        if (!sg) continue;
        if (SOIL_SIGNS.has(sg)) soil.add(sg as SoilSign); else plant.add(sg as CropSign);
      }
    }
    if (c?.tilled && this.fs.waterState(plotId, idx)?.state === 'dry') {
      soil.add('dry');
      if (c.cropId && !c.process) plant.add('wilt');
    }
    return { plant: [...plant].sort(), soil: [...soil].sort() };
  }

  private soilKey(plotId: string, idx: number, c?: FarmCellState): string {
    const cr = c?.care ?? {};
    const crop = c?.cropId ? getCrop(c.cropId) : undefined;
    const holes = crop ? plantSlots(plantsInCell(shapeOf(crop), crop, c!)).map(([dx]) => dx) : [];
    const spec: SoilSpec = {
      tilled: !!c?.tilled, wet: !c ? 0 : c.moisture >= 0.6 ? 2 : c.moisture >= 0.3 ? 1 : 0, compost: !!c?.compost,
      film: !!c?.cropId && (cr.ridge_mulch?.done ?? 0) > 0, straw: !!c?.cropId && (cr.straw_mulch?.done ?? 0) > 0,
      holes: [...new Set(holes)], seed: idx % 4,
    };
    const soilSigns = this.signsOf(plotId, idx, c).soil;
    if (soilSigns.length) spec.signs = soilSigns;
    const j = JSON.stringify(spec);
    return bakeTexture(this.host.scene, `fcs_${hashStr(j).toString(36)}_${j.length}`, () => drawSoilArt(spec));
  }

  /** 401차 — 작물(뿌리 · 자람 · 익음 · 쓰러짐 · 병 · 벌레 · 서리 · 잡초 · 말리는 단) — 원점 = 칸 아래 가운데 */
  private plantKey(plotId: string, idx: number, c?: FarmCellState): string | null {
    if (!c?.tilled) return null;
    const crop = c.cropId ? getCrop(c.cropId) : undefined;
    const weed = !!crop && this.fs.careRows(plotId, idx).some((r) => r.st.def.id === 'weed' && r.st.status === 'due');
    if (!crop) return null;
    const stage = cellStage(c);
    const gr = c.picks > 0 ? 0.7 + 0.3 * c.regrow : c.growth;
    const shape = wildUnknown(c) ? 'rosette' : shapeOf(crop);
    const k = Math.round(Math.max(0.18, Math.min(1, 0.18 + 0.82 * gr)) * 12) / 12;
    const dz = this.fs.diseases(plotId, idx);
    const marks = dz.map((d) => {
      const pest = DISEASE_DEFS[d.id].kind !== 'disease';
      const col = pest ? (d.id === 'aphid' ? 0xc8f080 : 0x1a1a1a) : d.id === 'powdery_mildew' ? 0xf4f6f0 : d.id === 'rust' ? 0xe8781a : 0x6a4a2a;
      return { col, n: d.severity > 0.5 ? 7 : 4 };
    });
    const drying = stage === 'drying' || stage === 'dried'
      ? { bulb: crop.id === 'garlic' || crop.id === 'onion' || crop.id === 'peanut', dry: stage === 'dried',
          bulbCol: crop.id === 'onion' ? 0xc89a5a : crop.id === 'peanut' ? 0xc8a870 : 0xeee6d4 }
      : undefined;
    const spec: PlantSpec = {
      shape, cropId: crop.id, category: crop.category, k, ready: stage === 'ready',
      leaf: crop.id.startsWith('jeok') || crop.id === 'shiso' ? 0xa04a5a : shape === 'rosette' ? 0x7cc450 : C.leaf,
      fruit: produceColor(crop, c), n: plantsInCell(shape, crop, c), lean: c.lodged ? 0.6 : 0,
      seed: (idx % 3) + 1 + (hashStr(crop.id) % 97), trellis: (c.care?.trellis?.done ?? 0) > 0, weed, frost: !!c.frostedAt, marks,
      seeded: stage === 'seeded' && gr < 0.06, resting: stage === 'resting', drying,
    };
    const plantSigns = this.signsOf(plotId, idx, c).plant;
    if (plantSigns.length) spec.signs = plantSigns;
    const j = JSON.stringify(spec);
    return bakeTexture(this.host.scene, `fcp_${hashStr(j).toString(36)}_${j.length}`, () => drawPlantArt(spec));
  }

  /** 401차 — 해 둔 일(지주 · 망 · 덮개 · 북주기) */
  private decoKey(c?: FarmCellState): string | null {
    if (!c?.cropId || c.process) return null;
    const crop = getCrop(c.cropId);
    if (!crop) return null;
    const cr = c.care ?? {};
    const gr = c.picks > 0 ? 1 : c.growth;
    const spec: DecoSpec = {
      slots: plantSlots(plantsInCell(shapeOf(crop), crop, c)),
      k: Math.round(Math.max(0.18, Math.min(1, 0.18 + 0.82 * gr)) * 6) / 6,
      hill: (cr.hill_up?.done ?? 0) > 0, stakes: (cr.stake?.done ?? 0) > 0 ? 1 + (cr.tie?.done ?? 0) : 0,
      tieHead: (cr.tie_head?.done ?? 0) > 0, net: (cr.net_cover?.done ?? 0) > 0, bird: (cr.bird_net?.done ?? 0) > 0,
      frostCover: this.recent(c, 'frost_cover'), dark: (cr.cover_dark?.done ?? 0) > 0 && !(cr.uncover_light?.done ?? 0),
    };
    if (!spec.hill && !spec.stakes && !spec.tieHead && !spec.net && !spec.bird && !spec.frostCover && !spec.dark) return null;
    const j = JSON.stringify(spec);
    return bakeTexture(this.host.scene, `fcd_${hashStr(j).toString(36)}_${j.length}`, () => drawDecoArt(spec));
  }

  // ── 칸 위 「지금 할 것」 ──

  private indicatorOf(plotId: string, idx: number, c: FarmCellState): string | null {
    if (!c.cropId || wildUnknown(c)) return null;
    if (c.process?.dryAt) return 'process';
    if (cellReady(c) && !c.process && !c.nursery) return 'ready';
    const rows = this.fs.careRows(plotId, idx).filter((r) => r.st.status === 'due');
    if (rows.length) return `care:${rows[0].st.def.id}`;
    const ws = this.fs.waterState(plotId, idx);
    if (ws && ws.state === 'dry') return 'dry';
    return null;
  }

  /** 큰 칸(2×2 타일) — 지금 할 것을 16px 아이콘으로(거둘 것 · 털기 도리깨 · 목마름 물방울 · 할 일의 자재 · 도구) */
  private indicatorImage(key: string, plotId: string, idx: number, x: number, y: number): Phaser.GameObjects.Image | null {
    const scene = this.host.scene;
    const c = this.fs.plot(plotId).cells[idx];
    const crop = c?.cropId ? getCrop(c.cropId) : undefined;
    if (!crop && key !== 'dry') return null;
    if (key === 'ready' && crop) return addPixelIcon(scene, crop.harvest.ripenTo && ripeStageOf(c, crop) === 'red' ? crop.harvest.ripenTo.itemId : crop.harvest.itemId, x, y, 16);
    if (key === 'process' && crop) return addPixelIcon(scene, cultivationOf(crop).process?.last === 'thresh' ? 'it_flail' : crop.harvest.itemId, x, y, 16);
    if (key === 'dry') return addPixelIcon(scene, 'hydration', x, y, 16);
    if (key.startsWith('care:')) {
      const row = this.fs.careRows(plotId, idx).find((r) => `care:${r.st.def.id}` === key);
      return row ? careTaskIcon(scene, row.st, x, y, 16, crop) : null;
    }
    return null;
  }

  /**
   * 모서리 색 점(5px · 검은 테 · 가운데 밝은 점) — 상태별 색.
   * 251차 — 색 구분 보정 · 「모양으로도 표시」면 상태별 모양(거둘 때 네모 · 털 때 + · 목마름 물방울 · 할 일 !).
   */
  private pipImage(key: string, x: number, y: number): Phaser.GameObjects.Image {
    const col = cv(key === 'ready' ? 0x6ae08a : key === 'process' ? 0xffd257 : key === 'dry' ? 0x4fb8e0 : 0xffa040);
    const shape = shapeCuesOn() ? (key === 'ready' ? 'sq' : key === 'process' ? 'plus' : key === 'dry' ? 'drop' : 'bang') : 'sq';
    const tex = `farm_pip_${col.toString(16)}_${shape}`;
    const scene = this.host.scene;
    if (!scene.textures.exists(tex)) {
      const g = scene.add.graphics();
      // 7×7 — 글자 = 칸(# 색 · o 테). 테는 모양 둘레 한 칸
      const PIP: Record<string, string[]> = {
        sq: ['.ooooo.', 'o#####o', 'o#####o', 'o#####o', 'o#####o', 'o#####o', '.ooooo.'],
        plus: ['..ooo..', '..o#o..', 'ooo#ooo', 'o#####o', 'ooo#ooo', '..o#o..', '..ooo..'],
        drop: ['..ooo..', '.oo#oo.', '.o###o.', 'o#####o', 'o#####o', 'o#####o', '.ooooo.'],
        bang: ['.ooooo.', '.o###o.', '.o###o.', '.o###o.', '.ooooo.', '.o###o.', '.ooooo.'],
      };
      PIP[shape].forEach((row, yy) => {
        for (let xx = 0; xx < row.length; xx++) {
          if (row[xx] === '.') continue;
          g.fillStyle(row[xx] === 'o' ? 0x10141a : col, 1);
          g.fillRect(xx, yy, 1, 1);
        }
      });
      if (shape === 'sq') { g.fillStyle(0xffffff, 0.85); g.fillRect(2, 2, 2, 2); }
      g.generateTexture(tex, 7, 7);
      g.destroy();
    }
    return scene.add.image(x, y, tex);
  }

  // ═══════════════════════════════════════
  // 겨누기 · 칸 정보
  // ═══════════════════════════════════════

  /**
   * 구획의 칸 놓임 — 마당 텃밭은 발자국 ÷ 칸 수(8×6 타일 → 2타일 = 40px · 구세이브 4×3 → 20px),
   * 403차 지역 빌린 밭은 호스트가 준다(`layoutOf`).
   */
  private layout(o: MapObject): FarmPlotLayout {
    const L = this.host.layoutOf?.(o);
    if (L) return L;
    const tr = this.host.tr;
    return { x: o.tx * tr, y: o.ty * tr, cols: FARM_COLS, rows: FARM_CELLS / FARM_COLS, cell: tr * Math.max(1, Math.round((o.fw ?? FARM_COLS) / FARM_COLS)) };
  }

  /** 이 구획 한 칸의 크기(px) */
  private cellPx(o: MapObject): number {
    return this.layout(o).cell;
  }

  /** 칸 왼쪽 위(세상 좌표) · 크기 */
  private cellRect(o: MapObject, idx: number): { x: number; y: number; s: number } {
    const L = this.layout(o);
    return { x: L.x + (idx % L.cols) * L.cell, y: L.y + Math.floor(idx / L.cols) * L.cell, s: L.cell };
  }

  private cellAt(x: number, y: number): FarmTarget | null {
    for (const o of this.host.plots()) {
      const L = this.layout(o);
      const lx = Math.floor((x - L.x) / L.cell), ly = Math.floor((y - L.y) / L.cell);
      if (lx >= 0 && lx < L.cols && ly >= 0 && ly < L.rows) return { o, idx: ly * L.cols + lx };
    }
    return null;
  }

  private cellCenter(t: FarmTarget): { x: number; y: number } {
    const r = this.cellRect(t.o, t.idx);
    return { x: r.x + r.s / 2, y: r.y + r.s / 2 };
  }

  private playerNear(o: MapObject, tiles: number): boolean {
    const L = this.layout(o);
    const f = this.host.feet();
    const w = L.cols * L.cell, h = L.rows * L.cell;
    const cx = L.x + w / 2, cy = L.y + h / 2;
    return Math.abs(f.x - cx) < w / 2 + tiles * NEAR_UNIT && Math.abs(f.y - cy) < h / 2 + tiles * NEAR_UNIT;
  }

  /** 겨눈 칸 = 밟고 선 칸(발 자리) — 사용자 「경계를 캐릭터가 밟았을 때 그 칸 테두리만 약하게」 */
  private computeTarget(): FarmTarget | null {
    if (this.devLock) return this.devLock;
    const f = this.host.feet();
    return this.cellAt(f.x, f.y - 2);
  }

  update(delta: number): void {
    // 시간이 흐르면 자람 · 흙이 바뀐다 — 2초마다 다시 맞춘다(바뀐 칸만)
    this.refreshAt += delta;
    if (this.refreshAt > 2000) { this.refreshAt = 0; for (const o of this.host.plots()) this.renderPlot(o); }
    // 248차 — 비가 오면 일군 칸에서 지렁이가 기어 나온다(가까이 있을 때만) · 드러난 지렁이는 꿈틀거린다
    this.rainCheckAt += delta;
    if (this.rainCheckAt > EARTHWORM_TUNING.rainCheckMs) {
      this.rainCheckAt = 0;
      if (!this.host.blocked()) {
        for (const o of this.host.plots()) {
          if (!this.playerNear(o, 6)) continue;
          const found = this.fs.rainWorms(o.instanceId);
          if (found.length) this.host.floatingHint('빗물에 지렁이가 기어 나왔다');
        }
      }
    }
    this.syncWorms(delta);
    if (this.pour) { this.drawPour(); return; }
    const t = this.host.blocked() ? null : this.computeTarget();
    this.target = t;
    this.targetG.clear();
    // 밟고 선 칸의 「지금 할 것」 아이콘은 감춘다 — 사람 몸 위에 떠서 들고 있는 것처럼 보인다(머리 위 안내가 대신 말한다)
    const ind = t ? this.views.get(t.o.instanceId)?.[t.idx]?.ind : undefined;
    if (this.hiddenInd !== ind) { if (this.hiddenInd?.active) this.hiddenInd.setVisible(true); this.hiddenInd = ind; }
    ind?.setVisible(false);
    this.updateCard(t);
    this.fadeTall();
    if (!t) return;
    this.drawCellBorder(this.targetG, t, !!this.heldAction(t));
    if (!this.toured) { this.toured = true; maybeStartTour(this.host.scene, () => this.buildTour()); }
  }

  // ═══════════════════════════════════════
  // 402차 — 칸 카드
  // ═══════════════════════════════════════

  /** 밟은 칸의 카드 — 「밟으면」은 0.25초 서 있으면 · 「[F]를 누를 때」는 그 칸에서 [F]를 누른 뒤 */
  private updateCard(t: FarmTarget | null): void {
    const key = t ? `${t.o.instanceId}:${t.idx}` : '';
    const now = this.host.scene.time.now;
    if (key !== this.cardCell) { this.cardCell = key; this.cardSince = now; this.cardModelAt = 0; }
    if (key !== this.cardKeyCell) this.cardKeyCell = '';
    const want = !!t && (farmCardMode() === 'key' ? this.cardKeyCell === key : now - this.cardSince >= 250);
    if (!t || !want) { this.card.hide(); return; }
    // 내용은 0.5초마다 다시 맞춘다(자람 · 물기 · 가방이 바뀐다) — 자리는 매 프레임(카메라가 움직인다)
    if (!this.cardModel || now - this.cardModelAt > 500) { this.cardModel = this.cardModelOf(t); this.cardModelAt = now; }
    const L = this.layout(t.o);
    const plot = new Phaser.Geom.Rectangle(L.x, L.y, L.cols * L.cell, L.rows * L.cell);
    const r = this.cellRect(t.o, t.idx);
    this.card.show(this.cardModel, plot, new Phaser.Geom.Rectangle(r.x, r.y, r.s, r.s), (t.idx % L.cols) < L.cols / 2);
  }

  /** 402 — 칸 카드가 떠 있다(씬이 머리 위 [F] 안내를 감춘다) */
  get cardShown(): boolean { return this.card.visible; }

  /** 하네스 — 칸 카드의 화면 사각형(안 보이면 null) */
  cardRect(): Phaser.Geom.Rectangle | null { return this.card.visible ? this.card.rect() : null; }

  /** 칸 상태 → 카드 내용(단계 · 다음까지 · 흙 물기 · 지금 할 일 · 다음 할 일 · 병) */
  private cardModelOf(t: FarmTarget): FarmCardModel {
    const plotId = t.o.instanceId, idx = t.idx;
    const plot = this.fs.plot(plotId);
    const c = plot.cells[idx];
    const now = Date.now();
    const tasks: FarmCardTask[] = [];
    const ws = c?.tilled ? this.fs.waterState(plotId, idx) : null;
    const water = ws && c ? { v: Math.max(0, Math.min(1, c.moisture)), band: ws.band, state: ws.state === 'dry' || ws.state === 'low' ? 'dry' as const : ws.state === 'wet' ? 'wet' as const : 'ok' as const } : undefined;
    // 손 도구는 개체 id(`…#n` — 282차)일 수 있다 — 바탕 id로 찾는다
    const owns = (id: string): boolean => InventoryStore.items.some((i) => i.qty > 0 && itemBaseId(i.id) === id);
    const tool = (id: string): FarmCardTask['parts'][number] => ({ itemId: id, have: owns(id) ? 1 : 0, need: 1, tool: true, price: getFarmSupply(id)?.price });
    const waterTask = (): FarmCardTask => ({ name: '물 주기', icon: (sc, x, y) => addPixelIcon(sc, 'hydration', x, y, 16), parts: [tool(WATERING_CAN_ID)], secs: 0, ok: owns(WATERING_CAN_ID) });
    if (!c || !c.tilled) {
      return { title: '일구지 않은 땅', tasks: [{ name: '호미로 일구기', icon: (sc, x, y) => addPixelIcon(sc, `it_${HOMI_ID.replace(/^farm_/, '')}`, x, y, 16), parts: [tool(HOMI_ID)], secs: 0, ok: owns(HOMI_ID) }] };
    }
    const crop = c.cropId ? getCrop(c.cropId) : undefined;
    if (!crop) {
      const m: FarmCardModel = { title: '빈 칸', water, note: { text: '씨앗이나 모종을 들고 심는다', color: UI_MUTED }, tasks: [] };
      return m;
    }
    if (wildUnknown(c)) {
      return { title: '이름 모를 싹', water, note: { text: '조금 더 자라면 잎 모양으로 알아본다', color: UI_MUTED }, next: { label: '자람', v: c.growth, tail: `${Math.round(c.growth * 100)}%` }, tasks: [] };
    }
    const ready = cellReady(c) && !c.nursery;
    const fruit = crop.category === 'fruit';
    const names = fruit ? ['심음', '싹', '자람', '꽃', '거둠'] : ['심음', '싹', '자람', '거둠'];
    const last = names.length - 1;
    const g = c.picks > 0 ? 1 : c.growth;
    let at = g < 0.06 ? 0 : g < 0.2 ? 1 : last - 1;
    if (fruit && at === last - 1 && (cellDay(c, now) < 14 || c.growth < 0.55)) at = 2;
    if (ready || c.picks > 0) at = last;
    const m: FarmCardModel = { title: crop.nameKo, iconKey: crop.harvest.itemId, stages: { names, at }, water, tasks: [] };
    // 말리는 중 · 다 마름
    if (c.process) {
      const def = cultivationOf(crop).process;
      m.stages = undefined;
      if (!c.process.dryAt) {
        const left = processHoursLeft(c), total = (def?.dryDays ?? 1) * 24;
        m.note = { text: '밭에 눕혀 말리는 중' };
        m.next = { label: '다 마를 때까지', v: 1 - left / total, tail: `${Math.max(1, Math.ceil(left / 24))}일` };
      } else {
        m.next = { label: '다 말랐다', v: 1, tail: '지금', done: true };
        tasks.push({ name: PROCESS_LAST_KO[def?.last ?? 'thresh'], icon: (sc, x, y) => addPixelIcon(sc, def?.last === 'thresh' ? 'it_flail' : crop.harvest.itemId, x, y, 16), parts: [], secs: 0, ok: true });
      }
      m.water = undefined;
      m.tasks = tasks;
      return m;
    }
    if (c.resting) m.note = { text: '거둔 뒤 쉬는 중 — 철이 바뀌면 다시 올라온다', color: UI_MUTED };
    else if (c.nursery) m.note = { text: '모종을 키우는 중', color: UI_MUTED };
    else if ((c.shade ?? 0) > 0 && !likesShade(crop)) m.note = { text: '나무 그늘 — 볕이 모자라 더디 자란다', color: '#ffb070' };
    else {
      // 403차 — 빌린 밭에 그 고장 씨앗을 심었으면 거둘 때 특산(봉인)이 된다
      const region = regionOfRegionalPlot(plotId);
      const spec = region && c.seedFrom === region ? specialtyOf(crop.harvest.itemId, region) : undefined;
      if (spec) m.note = { text: `거두면 「${spec.nameKo}」`, color: '#ffe28a' };
    }
    // 다음까지
    if (!c.resting) {
      if (ready) m.next = { label: '거둘 때', v: 1, tail: '지금', done: true };
      else if (c.frostedAt) m.next = { label: '서리를 맞았다', v: c.growth, tail: '멈춤' };
      else {
        const left = daysToNextHarvest(c, plot, now);
        const prog = c.picks > 0 ? c.regrow : c.growth;
        m.next = { label: '거둘 때까지', v: prog, tail: left === null ? '철 아님' : `약 ${Math.max(1, Math.ceil(left))}일` };
      }
    }
    // 지금 할 일 — 거두기 → 물 → 관리 작업
    if (ready) tasks.push({ name: this.fs.harvestLabel(plotId, idx) ?? '거두기', icon: (sc, x, y) => addPixelIcon(sc, crop.harvest.itemId, x, y, 16), parts: [], secs: 0, ok: true });
    if (water?.state === 'dry') tasks.push(waterTask());
    const rows = this.fs.careRows(plotId, idx);
    for (const r of rows.filter((x) => x.st.status === 'due')) {
      const d = r.st.def;
      const nm = d.repeat && !d.only ? `${CARE_TASK_KO[d.id]} ${r.st.round + 1}/${r.st.total}` : CARE_TASK_KO[d.id];
      const group = r.missing.length === 0 ? this.fs.careGroup(plotId, idx, d.id) : [idx];
      const parts: FarmCardTask['parts'] = [];
      for (const n of d.needs ?? []) {
        const miss = r.missing.find((x) => x.itemId === n.itemId);
        parts.push({ itemId: n.itemId, have: miss ? miss.have : Math.max(n.qty, InventoryStore.find(n.itemId)?.qty ?? 0), need: n.qty, price: miss ? getFarmSupply(n.itemId)?.price : undefined });
      }
      for (const tl0 of d.tools ?? []) parts.push(tool(tl0));
      const st = r.st;
      tasks.push({
        name: group.length > 1 ? `${nm} (${group.length}칸)` : nm,
        icon: (sc, x, y) => careTaskIcon(sc, st, x, y, 16, crop),
        parts, secs: careGroupSeconds(d.seconds, group.length), ok: r.missing.length === 0,
      });
    }
    m.tasks = tasks;
    const up = rows.filter((r) => r.st.status === 'upcoming');
    const nx = up.filter((r) => r.st.daysLeft >= 0).sort((a, b) => a.st.daysLeft - b.st.daysLeft)[0] ?? up[0];
    if (nx) m.later = `다음 할 일  ${CARE_TASK_KO[nx.st.def.id]}  ${nx.st.daysLeft < 0 ? '거둔 뒤' : `${nx.st.daysLeft}일 뒤`}`;
    const dz = this.fs.diseases(plotId, idx);
    if (dz.length) m.sick = dz.map((d) => DISEASE_KO[d.id]);
    return m;
  }

  /**
   * 칸 테두리만 약하게(사용자 지시) — 안쪽으로 1px 들인 흰 선 + 바깥 1px 어두운 선(밝은 흙 · 풀밭 어디서도 보이게).
   * 손에 든 것을 그 칸에 쓸 수 있으면 테가 따뜻한 빛(노랑)이다.
   */
  private drawCellBorder(g: Phaser.GameObjects.Graphics, t: FarmTarget, usable: boolean): void {
    const r = this.cellRect(t.o, t.idx);
    g.lineStyle(1, 0x101418, 0.55); g.strokeRect(r.x + 0.5, r.y + 0.5, r.s - 1, r.s - 1);
    g.lineStyle(2, usable ? cv(0xffe9a0) : 0xffffff, 0.85); g.strokeRect(r.x + 2, r.y + 2, r.s - 4, r.s - 4);
    // 251차 — 「모양으로도 표시」: 쓸 수 있으면 안쪽 한 줄 더(노랑 ↔ 흰 테가 흰빛으로 섞이는 눈)
    if (usable && shapeCuesOn()) { g.lineStyle(1, cv(0xffe9a0), 0.85); g.strokeRect(r.x + 5, r.y + 5, r.s - 10, r.s - 10); }
  }

  // ═══════════════════════════════════════
  // 손에 든 것 · [F] 선택지
  // ═══════════════════════════════════════

  private held(): InvItem | undefined {
    const id = InventoryStore.quickslots[GameState.player.activeQuickslotIndex];
    return id ? InventoryStore.find(id) : undefined;
  }

  /** 손에 든 것으로 이 칸에 할 일(없으면 null) — 테두리 색 · [F] · 왼쪽 클릭 */
  private heldAction(t: FarmTarget): InteractOption | null {
    // 248차 — 드러난 지렁이가 있으면 손에 든 것보다 먼저 줍는다(곧 다시 파고든다)
    if (this.fs.wormsAt(t.o.instanceId, t.idx) > 0) return { label: '지렁이 줍기', run: () => this.pickWorms(t), action: 'farm' };
    const held = this.held();
    if (!held || held.qty <= 0) return null;
    const plotId = t.o.instanceId;
    const c = this.fs.plot(plotId).cells[t.idx];
    if (!c) return null;
    const crop = c.cropId ? getCrop(c.cropId) : undefined;
    const id = itemBaseId(held.id);   // 282차 — 물뿌리개는 손 도구라 개체 id(`…#n`)다
    if (id === HOMI_ID) {
      if (!c.tilled) return { label: '호미로 일구기', run: () => this.till(t), action: 'farm' };
      if (crop && !c.process) {
        const row = this.dueRows(t).find((r) => (r.st.def.id === 'weed' || r.st.def.id === 'hill_up') && r.missing.length === 0);
        if (row) return { label: CARE_TASK_KO[row.st.def.id], run: () => this.care(t, row.st.def.id), action: 'farm' };
        if (cellReady(c) && (cultivationOf(crop).process?.first ?? cultivationOf(crop).harvestBy) === 'dig') return { label: '호미로 캐기', run: () => this.harvest(t), action: 'farm' };
      }
      return null;
    }
    if (id === WATERING_CAN_ID) {
      if (!c.tilled) return null;
      // 이 작물이 좋아하는 양을 꼬리에(이름 모를 싹 · 빈 칸은 없이) — 「행위의 정도」
      // 안내는 짧게(사용자 「캐릭터 주변 글자가 지저분하다」) — 누르고 있는 시간 = 양은 처음 가이드 · 붓는 동안의 눈금이 말한다
      const pref = crop && !wildUnknown(c) && !c.process ? ` · ${crop.nameKo} ${WATER_AMOUNT_KO[cultivationOf(crop).water.amount]}씩` : '';
      return { label: '물 주기', hint: `[F] ${tl('물 주기')}${pref}`, run: () => this.beginPour(t, false), action: 'farm' };
    }
    if (cropStartOfItem(id)) {
      if (!c.tilled || c.cropId) return null;
      return { label: `${tl('심기')} — ${tl(held.name)}`, run: () => this.plant(t, held), action: 'farm' };
    }
    if (HARVEST_TOOLS.has(id) && crop && (cellReady(c) && !c.nursery && !c.process)) {
      return { label: this.fs.harvestLabel(plotId, t.idx) ?? '거두기', run: () => this.harvest(t), action: 'farm' };
    }
    // 자재 · 도구가 드는 할 일
    if (crop && !c.process) {
      const row = this.dueRows(t).find((r) => (r.st.def.needs?.some((n) => n.itemId === id) || r.st.def.tools?.includes(id)) && r.missing.length === 0);
      if (row) return { label: CARE_TASK_KO[row.st.def.id], run: () => this.care(t, row.st.def.id), action: 'farm' };
    }
    return null;
  }

  private dueRows(t: FarmTarget): FarmCareRow[] {
    return this.fs.careRows(t.o.instanceId, t.idx).filter((r) => r.st.status === 'due');
  }

  /** [F] 선택지 — 손에 든 것이 맞으면 그 하나, 아니면 그 칸의 털기 · 거두기 · 할 일 + 텃밭 창 */
  options(): InteractOption[] {
    const t = this.target;
    if (!t || this.pour) return [];
    const act = this.heldAction(t);
    if (act) return [act];
    const plotId = t.o.instanceId;
    const c = this.fs.plot(plotId).cells[t.idx];
    const out: InteractOption[] = [];
    if (!c) return out;
    const crop = c.cropId ? getCrop(c.cropId) : undefined;
    if (crop && c.process?.dryAt) out.push({ label: PROCESS_LAST_KO[cultivationOf(crop).process?.last ?? 'thresh'], run: () => this.process(t), action: 'farm' });
    if (crop && cellReady(c) && !c.process && !c.nursery) out.push({ label: this.fs.harvestLabel(plotId, t.idx) ?? '거두기', run: () => this.harvest(t), action: 'farm' });
    if (crop && !c.process && !wildUnknown(c)) {
      for (const r of this.dueRows(t)) {
        if (r.missing.length) continue;
        const id = r.st.def.id;
        out.push({ label: CARE_TASK_KO[id], run: () => this.care(t, id), action: 'farm' });
      }
    }
    out.push({ label: '텃밭 창 열기', note: crop ? (wildUnknown(c) ? '이름 모를 싹' : crop.nameKo) : undefined, run: () => this.host.openPanel(t.o, t.idx), action: 'obj:till' });
    return out;
  }

  /** 왼쪽 클릭 — 손 닿는 칸 위에서 손에 든 것이 그 칸에 쓰이면 처리하고 true(낚시 차지로 넘기지 않는다) */
  pointerDown(): boolean {
    if (this.host.blocked() || this.pour) return false;
    const p = this.host.pointer();
    const hit = p ? this.cellAt(p.x, p.y) : null;
    if (!hit) return false;
    // 손 닿는 칸만(밟은 칸 · 바로 이웃 칸) — 멀리 있는 칸을 누르면 낚시 차지처럼 무시
    const cc = this.cellCenter(hit);
    const f = this.host.feet();
    if (Math.hypot(cc.x - f.x, cc.y - (f.y - 4)) > this.cellPx(hit.o) * REACH) return false;
    const act = this.heldAction(hit);
    if (!act) return false;
    // 누른 칸을 잠깐 짚는다(밟은 칸이 아니어도 어느 칸에 했는지 보이게)
    const flash = this.host.scene.add.graphics().setDepth(6.46);
    this.drawCellBorder(flash, hit, true);
    this.host.scene.tweens.add({ targets: flash, alpha: 0, duration: 420, onComplete: () => flash.destroy() });
    if (itemBaseId(this.held()?.id ?? '') === WATERING_CAN_ID && this.fs.wormsAt(hit.o.instanceId, hit.idx) <= 0) { this.beginPour(hit, true); return true; }
    act.run?.();
    return true;
  }

  pointerUp(): void { if (this.pour?.viaMouse) this.finishPour(true); }

  // ═══════════════════════════════════════
  // 일 · 연출
  // ═══════════════════════════════════════

  private cellPlotId(t: FarmTarget): string { return t.o.instanceId; }

  private report(r: FarmActionResult): void {
    this.host.floatingHint(r.message);
    if (r.ok) {
      for (const h of r.harvested ?? []) this.host.pushLog(`[텃밭] ${h.name} ×${h.qty}`);
      this.host.inventoryChanged();
    }
    // 248차 — 드러난 지렁이는 다음 프레임에 그 칸에 그려진다(흙 튐을 한 번 더)
    if (r.worms?.length) this.syncWorms(0);
  }

  // ── 248차 — 땅지렁이 ──

  /** 드러난 지렁이 그림을 스토어와 맞추고 꿈틀거리게 한다(파고들기 8초 전부터 흐려진다) */
  private syncWorms(delta: number): void {
    const now = Date.now();
    const live = this.fs.exposedWorms(now);
    const keep = new Set<string>();
    const plots = this.host.plots();
    for (const w of live) {
      const o = plots.find((p) => p.instanceId === w.plotId);
      if (!o) continue;
      const key = `${w.plotId}:${w.idx}`;
      keep.add(key);
      const want = Math.min(3, w.n);
      let ws = this.wormViews.get(key);
      if (!ws || ws.length !== want) {
        ws?.forEach((x) => x.g.destroy());
        ws = this.spawnWorms(o, w.idx, want);
        this.wormViews.set(key, ws);
      }
      const left = w.untilMs - now;
      const alpha = left < 8000 ? Math.max(0.2, left / 8000) : 1;
      for (const x of ws) { x.phase += delta * 0.007; this.drawWorm(x, alpha); }
    }
    for (const [k, ws] of this.wormViews) if (!keep.has(k)) { ws.forEach((x) => x.g.destroy()); this.wormViews.delete(k); }
  }

  /** 한 칸에 지렁이 n마리 — 칸 아래쪽 흙 위(포기 밑동 양옆) · 흙이 튀며 나온다 */
  private spawnWorms(o: MapObject, idx: number, n: number): WormSprite[] {
    const scene = this.host.scene;
    const r = this.cellRect(o, idx);
    const spots: [number, number][] = [[0.28, 0.7], [0.72, 0.6], [0.5, 0.86]];
    const depth = 20 + (r.y + r.s - FEET_OFFSET) * Y_SORT.k + 0.0002;   // 그 칸 포기보다 조금 앞(잎에 묻히지 않게)
    const out: WormSprite[] = [];
    for (let k = 0; k < n; k++) {
      const [fx, fy] = spots[k];
      // 2px 격자에 맞춘다(맵 입자)
      const x = Math.round((r.x + r.s * fx) / 2) * 2, y = Math.round((r.y + r.s * fy) / 2) * 2;
      const g = scene.add.graphics().setPosition(x, y).setDepth(depth);
      out.push({ g, phase: Math.random() * Math.PI * 2, dir: k % 2 ? -1 : 1 });
      this.fxDirt(x, y, 0x6a4a2c, 4);
      scene.tweens.add({ targets: g, scaleY: { from: 0, to: 1 }, duration: 220, delay: k * 90, ease: 'Back.easeOut' });
    }
    return out;
  }

  /** 지렁이 한 마리 — 2px 마디 7개가 사인 물결로 꿈틀(머리 짙게 · 환대 밝게 · 아래 그림자) */
  private drawWorm(w: WormSprite, alpha: number): void {
    const g = w.g;
    g.clear();
    for (let i = 0; i < 7; i++) {
      const x = (i * 2 - 6) * w.dir;
      const y = Math.round(Math.sin(w.phase + i * 0.95)) * 2;
      g.fillStyle(WORM.shadow, 0.4 * alpha); g.fillRect(x, y + 2, 2, 2);
      g.fillStyle(i === 0 ? WORM.head : i === 2 || i === 3 ? WORM.band : WORM.body, alpha);
      g.fillRect(x, y, 2, 2);
    }
  }

  /** 드러난 지렁이를 줍는다 — 가방으로 날아간다 */
  private pickWorms(t: FarmTarget): void {
    const key = `${t.o.instanceId}:${t.idx}`;
    const views = this.wormViews.get(key) ?? [];
    const r = this.fs.pickWorms(t.o.instanceId, t.idx);
    if (!r.ok) { playSfx('deny'); this.host.floatingHint(r.message); return; }
    playSfx('worm');
    this.did.worms++;
    const f = this.host.feet();
    const scene = this.host.scene;
    for (const [k, v] of views.entries()) {
      const { x, y } = v.g;
      v.g.destroy();
      if (!scene.textures.exists(FARM_WORM_TEX)) continue;
      const img = scene.add.image(x, y, FARM_WORM_TEX).setDepth(21).setScale(0.5);
      scene.tweens.add({ targets: img, x: f.x, y: f.y - 26, scale: 0.3, alpha: 0.4, duration: 420, delay: k * 90, ease: 'Sine.easeIn', onComplete: () => img.destroy() });
    }
    this.wormViews.delete(key);
    this.report(r);
  }

  private till(t: FarmTarget): void {
    const r = this.fs.till(this.cellPlotId(t), t.idx);
    if (!r.ok) { playSfx('deny'); this.host.floatingHint(r.message); return; }
    playSfx('farm_till');
    this.did.till++;
    const cc = this.cellCenter(t);
    this.fxTool('it_homi', cc);
    this.fxDirt(cc.x, cc.y, 0x6a4a2c, 10);
    this.renderPlot(t.o);
    this.report(r);
  }

  private beginPour(t: FarmTarget, viaMouse: boolean): void {
    if (this.pour) return;
    if (!this.fs.plot(t.o.instanceId).cells[t.idx]?.tilled) { playSfx('deny'); this.host.floatingHint('먼저 땅을 일군다'); return; }
    this.pour = { t, startMs: performance.now(), viaMouse };
    this.pourText.setVisible(true);
    this.drawPour();
  }

  private pourAmount(): WaterAmount {
    const ms = this.pour ? performance.now() - this.pour.startMs : 0;
    return ms >= POUR_MS.deep ? 'deep' : ms >= POUR_MS.normal ? 'normal' : 'light';
  }

  /** 붓는 동안 칸 위 게이지(조금 · 보통 · 흠뻑) · 물줄기 */
  private drawPour(): void {
    const p = this.pour;
    if (!p) return;
    playSfx('farm_water');   // 252차 — 붓는 동안 이어진다(레시피 minGapMs 간격)
    const cc = this.cellCenter(p.t);
    const ms = performance.now() - p.startMs;
    const k = Math.min(1, ms / (POUR_MS.deep * 1.15));
    const g = this.pourG;
    g.clear();
    const w = 40, x = cc.x - w / 2, y = cc.y - 26;
    g.fillStyle(0x0d1a28, 0.9); g.fillRect(x, y, w, 5);
    g.fillStyle(0x4aa0e0, 1); g.fillRect(x, y, Math.round(w * k), 5);
    g.fillStyle(0xffffff, 0.7);
    g.fillRect(x + Math.round(w * POUR_MS.normal / (POUR_MS.deep * 1.15)), y - 1, 1, 7);
    g.fillRect(x + Math.round(w * POUR_MS.deep / (POUR_MS.deep * 1.15)), y - 1, 1, 7);
    // 물줄기
    g.fillStyle(0x8ddcf5, 0.9);
    for (let i = 0; i < 4; i++) g.fillRect(cc.x - 4 + i * 3, cc.y - 10 + ((Math.floor(ms / 60) + i * 3) % 8), 1, 2);
    this.pourText.setText(tl(`물 ${WATER_AMOUNT_KO[this.pourAmount()]}`)).setPosition(cc.x, y - 2);
  }

  private finishPour(viaMouse: boolean): void {
    const p = this.pour;
    if (!p || p.viaMouse !== viaMouse) return;
    const amount = this.pourAmount();
    this.pour = null;
    this.pourG.clear();
    this.pourText.setVisible(false);
    const r = this.fs.water(p.t.o.instanceId, amount, [p.t.idx]);
    if (r.ok) {
      this.did.water++;
      const cc = this.cellCenter(p.t);
      this.fxWater(cc.x, cc.y, amount);
      this.renderPlot(p.t.o);
    }
    this.report(r);
  }

  private plant(t: FarmTarget, item: InvItem): void {
    const found = cropStartOfItem(item.id);
    const r = this.fs.plant(this.cellPlotId(t), t.idx, item.id);
    if (!r.ok) { playSfx('deny'); this.host.floatingHint(r.message); return; }
    playSfx('farm_plant');
    this.did.plant++;
    const cc = this.cellCenter(t);
    const f = this.host.feet();
    const kind = found?.start.kind ?? 'seed';
    if (kind === 'seedling') {
      this.fxFly(item.iconTexture?.replace(/^px:/, '') ?? item.id, f.x, f.y - 20, cc.x, cc.y + 4, () => {
        this.fxDirt(cc.x, cc.y + 6, 0x5a3e26, 6);
        this.renderPlot(t.o, { idx: t.idx, part: 'plant' });
      });
    } else {
      this.fxSeeds(cc.x, cc.y);
      this.renderPlot(t.o, { idx: t.idx, part: 'plant' });
    }
    this.report(r);
  }

  private harvest(t: FarmTarget): void {
    const plotId = this.cellPlotId(t);
    const before = this.fs.plot(plotId).cells[t.idx];
    const crop = before?.cropId ? getCrop(before.cropId) : undefined;
    const r = this.fs.harvest(plotId, t.idx);
    if (!r.ok) { playSfx('deny'); this.host.floatingHint(r.message); return; }
    this.did.harvest++;
    const cc = this.cellCenter(t);
    const f = this.host.feet();
    const by = crop ? cultivationOf(crop).process?.first ?? cultivationOf(crop).harvestBy : 'pick';
    if (by === 'cut') this.fxTool('it_sickle', cc);
    if (by === 'dig') { this.fxTool('it_homi', cc); this.fxDirt(cc.x, cc.y, 0x6a4a2c, 8); }
    playSfx(by === 'dig' ? 'farm_dig' : 'farm_harvest');
    for (const [k, h] of (r.harvested ?? []).entries()) {
      this.host.scene.time.delayedCall(k * 120, () => this.fxFly(h.itemId.replace(/_(special|good|normal)$/, ''), cc.x, cc.y - 4, f.x, f.y - 26, undefined, true));
    }
    this.renderPlot(t.o, { idx: t.idx, part: 'plant' });
    this.report(r);
  }

  /** 작업 장면 — 관리 작업 */
  private care(t: FarmTarget, task: CareTaskId): void {
    const why = openCareTask(this.actionHost(t), this.cellPlotId(t), t.idx, task);
    if (why) this.host.floatingHint(why);
  }

  /** 작업 장면 — 털기 → 키질 */
  private process(t: FarmTarget): void {
    const why = openProcess(this.actionHost(t), this.cellPlotId(t), t.idx);
    if (why) this.host.floatingHint(why);
  }

  private actionHost(t: FarmTarget): FarmActionHost {
    return {
      scene: this.host.scene,
      openPopup: this.host.openPopup,
      at: () => ({ x: GAME_WIDTH / 2 - 300, y: 110 }),
      after: (r: FarmActionResult, what: FarmActionWhat) => this.afterScene(t, r, what),
    };
  }

  /** 장면이 끝난 뒤 — 해 둔 일이 칸에 생긴다(튀어나옴 + 반짝임) · 거둔 것은 가방으로 */
  private afterScene(t: FarmTarget, r: FarmActionResult, what: FarmActionWhat): void {
    const cc = this.cellCenter(t);
    if (r.ok) {
      if (what.kind === 'care') this.did.care++;
      this.fxSparkle(cc.x, cc.y - 6);
      if (what.kind === 'process') {
        const f = this.host.feet();
        for (const [k, h] of (r.harvested ?? []).entries()) {
          this.host.scene.time.delayedCall(k * 120, () => this.fxFly(h.itemId.replace(/_(special|good|normal)$/, ''), cc.x, cc.y - 4, f.x, f.y - 26, undefined, true));
        }
      }
    }
    this.renderPlot(t.o, r.ok ? { idx: t.idx, part: what.kind === 'care' ? 'deco' : 'plant' } : undefined);
    this.report(r);
  }

  // ── 연출 조각 ──

  /** 흙 튐 */
  private fxDirt(x: number, y: number, col: number, n: number): void {
    const scene = this.host.scene;
    for (let i = 0; i < n; i++) {
      const p = scene.add.rectangle(x, y, 2, 2, i % 3 === 0 ? 0x8a6038 : col).setDepth(6.6);
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      scene.tweens.add({ targets: p, x: x + Math.cos(a) * (6 + Math.random() * 6), y: y + Math.sin(a) * 4 - 6 - Math.random() * 4, alpha: 0, duration: 380 + Math.random() * 160, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
    }
  }

  /** 물방울 — 양에 따라 수가 다르다 */
  private fxWater(x: number, y: number, amount: WaterAmount): void {
    const scene = this.host.scene;
    const n = amount === 'deep' ? 14 : amount === 'normal' ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const sx = x - 7 + Math.random() * 14;
      const p = scene.add.rectangle(sx, y - 18 - Math.random() * 6, 1, 2, 0x8ddcf5).setDepth(6.6);
      scene.tweens.add({ targets: p, y: y + Math.random() * 6 - 2, duration: 260 + Math.random() * 140, delay: i * 30, ease: 'Quad.easeIn', onComplete: () => {
        p.destroy();
        const s = scene.add.rectangle(sx, y + 2, 3, 1, 0xbfefff, 0.9).setDepth(6.6);
        scene.tweens.add({ targets: s, scaleX: 2, alpha: 0, duration: 220, onComplete: () => s.destroy() });
      } });
    }
  }

  /** 씨앗이 이랑에 떨어진다 */
  private fxSeeds(x: number, y: number): void {
    const scene = this.host.scene;
    for (let i = 0; i < 5; i++) {
      const p = scene.add.rectangle(x - 6 + i * 3, y - 14, 1, 1, 0xd8c890).setDepth(6.6);
      scene.tweens.add({ targets: p, y: y + 3, duration: 240, delay: i * 50, ease: 'Bounce.easeOut', onComplete: () => p.destroy() });
    }
    this.host.scene.time.delayedCall(320, () => this.fxDirt(x, y + 3, 0x5a3e26, 5));
  }

  /** 반짝임(작업 끝) */
  private fxSparkle(x: number, y: number): void {
    const scene = this.host.scene;
    for (let i = 0; i < 5; i++) {
      const sx = x - 8 + Math.random() * 16, sy = y - 6 + Math.random() * 10;
      const g = scene.add.graphics().setDepth(6.7);
      g.fillStyle(0xfff4b0, 1); g.fillRect(-1, 0, 3, 1); g.fillRect(0, -1, 1, 3);
      g.setPosition(sx, sy).setScale(0.4);
      scene.tweens.add({ targets: g, scale: 1.4, alpha: 0, y: sy - 6, duration: 520, delay: i * 70, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
    }
  }

  /** 도구가 칸을 향해 한 번 휘두른다 */
  private fxTool(icon: string, cc: { x: number; y: number }): void {
    const f = this.host.feet();
    const right = cc.x >= f.x;
    const img = addPixelIcon(this.host.scene, icon, (f.x + cc.x) / 2 + (right ? 4 : -4), Math.min(f.y, cc.y) - 12, 16);
    if (!img) return;
    img.setDepth(21).setFlipX(!right).setAngle(right ? -50 : 50);
    this.host.scene.tweens.add({ targets: img, angle: right ? 40 : -40, y: img.y + 8, duration: 200, ease: 'Quad.easeIn', onComplete: () => {
      this.host.scene.tweens.add({ targets: img, alpha: 0, duration: 160, onComplete: () => img.destroy() });
    } });
  }

  /** 아이콘이 포물선으로 날아간다(모종 → 칸 · 거둔 것 → 가방) */
  private fxFly(icon: string, x0: number, y0: number, x1: number, y1: number, onLand?: () => void, toBag = false): void {
    const scene = this.host.scene;
    const img = addPixelIcon(scene, icon, x0, y0, 16);
    if (!img) { onLand?.(); return; }
    img.setDepth(21);
    const peak = Math.min(y0, y1) - 18;
    const s = { k: 0 };
    scene.tweens.add({
      targets: s, k: 1, duration: toBag ? 520 : 360, ease: 'Sine.easeInOut',
      onUpdate: () => {
        const k = s.k;
        img.setPosition(x0 + (x1 - x0) * k, (1 - k) * (1 - k) * y0 + 2 * (1 - k) * k * peak + k * k * y1);
        if (toBag) img.setScale(1 - 0.5 * k);
      },
      onComplete: () => { img.destroy(); onLand?.(); },
    });
  }

  // ═══════════════════════════════════════
  // 가이드 · 하네스
  // ═══════════════════════════════════════

  private screenRectOf(t: FarmTarget, pad = 2): Phaser.Geom.Rectangle {
    const cam = this.host.scene.cameras.main;
    const r = this.cellRect(t.o, t.idx);
    return new Phaser.Geom.Rectangle((r.x - cam.worldView.x) * cam.zoom - pad, (r.y - cam.worldView.y) * cam.zoom - pad, r.s * cam.zoom + pad * 2, r.s * cam.zoom + pad * 2);
  }

  private buildTour(): TourOptions | null {
    const t = this.target;
    if (!t) return null;
    const keep = t;
    return {
      id: 'farm_field',
      anchor: () => this.screenRectOf(keep, 40),
      alive: () => !!this.target,
      steps: [
        { text: '텃밭 한 칸(2×2)을 밟고 서면 그 칸 테두리가 약하게 빛난다. [F]는 그 칸에 한다.', target: () => this.screenRectOf(this.target ?? keep) },
        { text: '퀵슬롯에 든 것에 따라 [F]로 하는 일이 바뀐다 — 호미는 일구기, 물뿌리개는 물(누르고 있을수록 많이), 씨앗 · 모종은 심기, 지주대 · 끈 · 약은 그 일. 손 닿는 이웃 칸은 눌러서 해도 된다.', target: () => this.screenRectOf(this.target ?? keep, 6) },
        { text: '칸 오른쪽 위 그림은 지금 할 것이다 — 거둘 것 · 털 때 · 할 일의 자재 · 목마름. 손에 맞는 것이 없으면 [F]로 그 칸의 일을 고르거나 텃밭 창을 연다.', target: () => this.screenRectOf(this.target ?? keep, 10) },
      ],
    };
  }

  /** 하네스: 지금 겨눈 칸 */
  devTarget(): { plotId: string; idx: number } | null { return this.target ? { plotId: this.target.o.instanceId, idx: this.target.idx } : null; }
  /** 하네스: 칸을 직접 겨눈 채로 둔다(사람 위치와 상관없이 — 그림 · 칸 정보 확인용). idx < 0이면 푼다 */
  devAim(plotId: string, idx: number): void {
    const o = this.host.plots().find((x) => x.instanceId === plotId);
    this.devLock = o && idx >= 0 ? { o, idx } : null;
  }
  private devLock: FarmTarget | null = null;
  /** 하네스: 칸 그림 서명 */
  devSig(plotId: string, idx: number): { sig: string; deco: string; ind?: string } | null {
    const v = this.views.get(plotId)?.[idx];
    return v ? { sig: v.sig, deco: v.decoSig, ind: v.indKey } : null;
  }
  /** 하네스: 드러난 지렁이 그림 수(칸 키별) */
  devWormViews(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, ws] of this.wormViews) out[k] = ws.length;
    return out;
  }
  /** 하네스: 물 붓기(ms 만큼 누른 것으로) */
  devPour(ms: number): void {
    const t = this.target;
    if (!t) return;
    this.beginPour(t, false);
    if (this.pour) this.pour.startMs = performance.now() - ms;
    this.finishPour(false);
  }
}
