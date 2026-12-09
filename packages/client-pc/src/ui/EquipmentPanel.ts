/**
 * @file EquipmentPanel.ts
 * @description 장비 창 (E 키 토글, 드래그 이동 가능) — 2026-08-05 인체 배치형으로 전면 개편
 *
 * 레이아웃 (사용자 도식):
 *   - 가운데 큰 사각형 = **현재 캐릭터 렌더**
 *   - 그 위 4칸  = 머리 계열 (모자/안경/마스크/넥) — 좌우 모서리는 확장 예약 공간(빈 채로 유지)
 *   - 왼쪽 6칸   = 왼쪽 어깨 → 팔 → 손 → 손가락
 *   - 오른쪽 6칸 = 오른쪽 어깨 → 팔 → 손 → 손가락
 *   - 아래 6칸   = 하의 → 발가락 (가운데 밀착 2열 — 좌 세로 3칸 = 왼발 / 우 세로 3칸 = 오른발.
 *                  그 좌우 2열씩(6칸씩)은 추후 확장 예약 공간으로 비워둔다)
 *
 * 조작:
 *   - 슬롯 **우클릭 = 해제** (인벤토리 칸이 없으면 "아이템 창 공간이 부족합니다.")
 *   - **인벤토리에서 슬롯으로 드래그 = 장착** (`inventory-drop` 씬 이벤트 수신)
 *   - 슬롯 호버 = 아이템명/물리 파라미터 툴팁
 *   - 188차 — 조작법은 **화면 글자로 적지 않는다**(타이틀바 안내·툴팁 「우클릭 = 해제」 삭제).
 *     처음 열 때 체험 가이드(`GuideTour` — 'equipment')가 직접 해 보게 하며 가르친다.
 *
 * 좌우 한 쌍 장비(장갑·하의·양말·신발)는 한 아이템이 양쪽 슬롯에 함께 표시된다.
 */

import Phaser from 'phaser';
import { InventoryStore, InvItem } from '../store/InventoryStore.js';
import { InventoryPanel, type InvDropResult } from './InventoryPanel.js';
import { DraggablePanel } from './DraggablePanel.js';
import { buildItemDetail } from './ItemDetailPanel.js';
import { createItemIcon } from './ItemIcon.js';
import { addPixelIcon } from './PixelIcon.js';
import { clampTextWidth } from './TextFit.js';
import { GameState } from '../store/GameState.js';
import { ensureCharSheet, charFrameName, isVoxTexture, voxFrameName } from './CharacterSprite.js';
import { VOX_SEQ } from '../vox/VoxChar.js';
import { onVoxSheetReady } from '../vox/VoxSheets.js';
import { characterLook } from '../data/EquipOutfit.js';
import { CHAR_CELL, CHAR_FOOT_Y } from '@tra/core';
import { maybeStartTour, tourSeen, type TourOptions } from './GuideTour.js';
import { StoryStore } from '../store/StoryStore.js';
import { playSfx } from '../audio/SfxBank.js';

// ── 지오메트리 ──────────────────────────────────────
const S = 52;              // 소켓 한 변 (퀵슬롯과 동급)
const GAP = 6;
const PAD_X = 16;
const HEAD_COLS = 4;

const COL_L_X = PAD_X;                                   // 좌측 열 x
const CENTER_X = COL_L_X + S + 10;                       // 캐릭터 박스 x
const CENTER_W = HEAD_COLS * S + (HEAD_COLS - 1) * GAP;  // 226
const COL_R_X = CENTER_X + CENTER_W + 10;
const PANEL_W = COL_R_X + S + PAD_X;                     // 382

/** 장비창 캐릭터 미리보기 배율 — 정수만(셀 32px × 6 = 192px, 몸통 26행 = 156px) */
const EQUIP_CHAR_SCALE = 3;   // 345 — 셀이 64칸(점 1px)이 되어 6 → 3

const HEAD_Y = 46;
const BODY_Y = HEAD_Y + S + 10;                          // 캐릭터/좌우 열 시작
const COL_H = 6 * S + 5 * GAP;                           // 342
const LEGS_Y = BODY_Y + COL_H + 10;
const LEGS_H = 3 * S + 2 * GAP;                          // 168
const PANEL_H = LEGS_Y + LEGS_H + 46;                    // 하단 상태줄 포함

/**
 * 다리 블록 — 하단은 **6열 그리드 폭을 예약**하고 가운데 2열만 사용한다 (사용자 지시 2026-08-05):
 *   [예약][예약][왼발][오른발][예약][예약]  × 3행
 * 좌·우 바깥 2열(6칸씩)은 추후 확장 공간이라 비워둔다. 왼발/오른발 열은 표준 GAP으로 밀착.
 * (상단 머리 행의 좌우 모서리 빈 영역도 동일하게 확장 예약 — 슬롯을 그리지 않고 남겨둔다.)
 */
const LEGS_COLS = 6;
const LEGS_GRID_W = LEGS_COLS * S + (LEGS_COLS - 1) * GAP;      // 342
const LEGS_X0 = Math.round((PANEL_W - LEGS_GRID_W) / 2);        // 20
const LEG_L_X = LEGS_X0 + 2 * (S + GAP);                        // 왼발 열 (가운데 좌측)
const LEG_R_X = LEGS_X0 + 3 * (S + GAP);                        // 오른발 열 (가운데 우측)
/** 373 C 허리 칸 — 다리 칸 줄의 예약 자리 가운데 하의 줄 바로 바깥(왼발 열 왼쪽 · 오른발 열 오른쪽) */
const WAIST_L_X = LEGS_X0 + 1 * (S + GAP);
const WAIST_R_X = LEGS_X0 + 4 * (S + GAP);

// ── 슬롯 정의 ───────────────────────────────────────
/**
 * part 지정 = 해당 subCategory 장비 슬롯 / hand 지정 = 손 도구 슬롯 /
 * 둘 다 없으면 **예약 슬롯**(아직 아이템이 없는 부위 — 확장 자리).
 */
interface EquipSlotDef {
  key: string;
  label: string;
  /** 빈 슬롯 실루엣 (아이콘 대신 흐린 이모지) */
  /** 빈 슬롯에 그릴 픽셀 아이콘 키 (`PixelIconArt`) */
  ghost: string;
  part?: string;
  hand?: 'L' | 'R';
  /** 373 C 허리 칸(뜰채 · 갸프) */
  waist?: 'L' | 'R';
  /** 좌우 한 쌍 — 같은 아이템이 양쪽 슬롯에 표시된다 */
  pair?: boolean;
  note: string;
}

const HEAD_SLOTS: EquipSlotDef[] = [
  { key: 'hat',    label: '모자',   ghost: 'eq_hat', part: '모자', note: '일사 차단 / 보온' },
  { key: 'eye',    label: '안경',   ghost: 'eq_glasses', part: '안경', note: '편광 — 수심 경계선/여밭 투영' },
  { key: 'mask',   label: '마스크', ghost: 'eq_mask', note: '방한 / 자외선 차단 (준비 중)' },
  { key: 'neck',   label: '넥워머', ghost: 'eq_neck', note: '목 보온 (준비 중)' },
];

const LEFT_SLOTS: EquipSlotDef[] = [
  { key: 'bag',        label: '가방',     ghost: 'it_backpack', part: '가방', note: '인벤토리 칸 확장 — 벗으려면 확장 칸을 먼저 비운다' },
  { key: 'top',        label: '상의',     ghost: 'eq_shirt', part: '상의', note: '보온 / 피로도 완화' },
  { key: 'arm_l',      label: '팔(좌)',   ghost: 'eq_sleeve', note: '팔토시 — 자외선/찰과 보호 (준비 중)' },
  { key: 'glove_l',    label: '장갑',     ghost: 'eq_glove', part: '장갑', pair: true, note: '라인 컨트롤 / 보호' },
  { key: 'hand_l',     label: '손(좌)',   ghost: 'eq_hand', hand: 'L', note: '낚싯대 / 뜰채 / 회칼' },
  { key: 'ring_l',     label: '반지(좌)', ghost: 'eq_ring', note: '장신구 (준비 중)' },
];

const RIGHT_SLOTS: EquipSlotDef[] = [
  { key: 'shoulder_r', label: '어깨(우)', ghost: 'eq_shoulder', note: '어깨 보호대 (준비 중)' },
  { key: 'reel',       label: '릴',       ghost: 'it_reel', part: '릴', note: '드랙 시스템 — 릴링 속도/최대 드랙 장력' },
  { key: 'watch',      label: '시계',     ghost: 'eq_watch', part: '시계', note: '물때 사이클 표시' },
  { key: 'glove_r',    label: '장갑',     ghost: 'eq_glove', part: '장갑', pair: true, note: '라인 컨트롤 / 보호' },
  { key: 'hand_r',     label: '손(우)',   ghost: 'eq_hand', hand: 'R', note: '낚싯대 / 뜰채 / 회칼' },
  { key: 'ring_r',     label: '반지(우)', ghost: 'eq_ring', note: '장신구 (준비 중)' },
];

/** 다리 — 3행 × 좌/우 2열 (한 쌍 장비라 같은 아이템이 양쪽에 표시된다) */
const LEG_SLOTS: EquipSlotDef[] = [
  { key: 'pants', label: '하의', ghost: 'eq_pants', part: '하의', pair: true, note: '방수 / 보온' },
  { key: 'socks', label: '양말', ghost: 'eq_socks', pair: true, note: '보온 / 물집 방지 (준비 중)' },
  { key: 'shoes', label: '신발', ghost: 'eq_shoes', part: '신발', pair: true, note: '접지 마찰 계수 — 미끄러짐 방지' },
];

/** 373 C 허리 칸 둘 — 뜰채 · 갸프를 찬다(1인칭에서 곧바로 꺼낸다) */
const WAIST_SLOTS: EquipSlotDef[] = [
  { key: 'waist_l', label: '허리(좌)', ghost: 'it_net', waist: 'L', note: '뜰채 · 갸프 — 차고 있으면 곧바로 꺼낸다' },
  { key: 'waist_r', label: '허리(우)', ghost: 'it_net', waist: 'R', note: '뜰채 · 갸프 — 차고 있으면 곧바로 꺼낸다' },
];

/** 렌더된 슬롯 히트 정보 (드랍 라우팅용 — 패널 로컬 좌표) */
interface SlotRect { def: EquipSlotDef; x: number; y: number; }

export class EquipmentPanel extends DraggablePanel {
  private bodyC!: Phaser.GameObjects.Container;
  private tooltip?: Phaser.GameObjects.Container;
  private statusText!: Phaser.GameObjects.Text;
  private onChanged: () => void;
  private rects: SlotRect[] = [];
  /** 체험 가이드 — 마지막으로 마우스를 올린 슬롯 key */
  private tourHovered: string | null = null;
  /** 355 미리보기 — 바라보는 쪽(0 = 아래 · 시계 방향 45도씩 · VOX_DIRS 차례) · 동작 */
  private previewRow = 0;
  private previewAnim: 'idle' | 'walk' | 'run' | 'cast' = 'idle';
  private previewSpr?: Phaser.GameObjects.Image;
  private previewFloor?: Phaser.GameObjects.Graphics;
  private previewT = 0;
  private floorOff = 0;
  private dragX: number | null = null;
  private dragStep = 0;
  private offVox?: () => void;
  /** 체험 가이드 — 우클릭 해제가 막혔는가(가방이 꽉 참) — 막히면 벗기 체험을 넘긴다 */
  private tourUnequipFailed = false;

  constructor(scene: Phaser.Scene, x: number, y: number, onClose: () => void, onChanged: () => void) {
    super(scene, { x, y, width: PANEL_W, height: PANEL_H, title: '장비', onClose, depth: 810 });
    // 355 — 미리보기 움직임(매 프레임) · 복셀 시트가 다 구워지면 다시 그린다
    scene.events.on('update', this.tickPreview, this);
    scene.input.on('pointermove', this.onPreviewDrag, this);
    scene.input.on('pointerup', this.onPreviewDragEnd, this);
    this.offVox = onVoxSheetReady(() => { if (this.scene) this.render(); });
    this.onChanged = onChanged;
    StoryStore.emitActionOrigin('equip-open');   // 235차 — 「부족한 장비를 대조한다」(M4-04 안전 검사)

    // 188차 — 타이틀바의 조작 안내 글(「인벤토리에서 드래그 = 장착 · 우클릭 = 해제」)은 지웠다.
    //   기능을 글로 적지 않는다 — 처음 열 때 체험 가이드가 직접 해 보게 한다.
    this.statusText = scene.add.text(PANEL_W / 2, PANEL_H - 24, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#BABFC9',
      wordWrap: { width: PANEL_W - 32 }, align: 'center',
    }).setOrigin(0.5);
    this.add(this.statusText);

    this.bodyC = scene.add.container(0, 0);
    this.add(this.bodyC);
    this.render();

    scene.events.on('inventory-changed', this.render, this);
    scene.events.on('inventory-drop', this.onInventoryDrop, this);
    maybeStartTour(scene, () => this.buildTour());
    // 371 — 쓰리쿼터를 배운 뒤 처음 열 때: 「던지기」 칸 → 자세 고르기를 가리킨다(R11 · R15)
    if (GameState.castThreeQuarterLearned && !tourSeen('cast_form')) maybeStartTour(scene, () => this.buildCastFormTour());
    // 371(5) — 「첫 캐스팅」을 끝낸 뒤 처음 열 때: 「던지기」 칸 → 빠르기 고르기를 가리킨다(R11 · R15)
    else if (GameState.castSpeedLearned && !tourSeen('cast_speed')) maybeStartTour(scene, () => this.buildCastSpeedTour());
  }

  /** 371 던지기 칸 · 자세 칸 자리(패널 안 좌표 — 그릴 때 적어 둔다) */
  private castChipAt: { x: number; y: number; w: number; h: number } | null = null;
  private castFormAt: { x: number; y: number; w: number; h: number } | null = null;
  private castSpeedAt: { x: number; y: number; w: number; h: number } | null = null;
  private buildCastSpeedTour(): TourOptions | null {
    if (!this.castChipAt) return null;
    const r = (a: { x: number; y: number; w: number; h: number } | null): Phaser.Geom.Rectangle | null => (a ? this.localRect(a.x, a.y, a.w, a.h) : null);
    return {
      id: 'cast_speed',
      anchor: () => this.panelBounds(),
      alive: () => this.active && !!this.scene,
      steps: [
        { text: '던지기', target: () => r(this.castChipAt), wait: () => this.previewAnim === 'cast' },
        { text: '던지기 빠르기 고르기', target: () => r(this.castSpeedAt) },
      ],
    };
  }
  private buildCastFormTour(): TourOptions | null {
    if (!this.castChipAt) return null;
    const r = (a: { x: number; y: number; w: number; h: number } | null): Phaser.Geom.Rectangle | null => (a ? this.localRect(a.x, a.y, a.w, a.h) : null);
    return {
      id: 'cast_form',
      anchor: () => this.panelBounds(),
      alive: () => this.active && !!this.scene,
      steps: [
        { text: '던지기', target: () => r(this.castChipAt), wait: () => this.previewAnim === 'cast' },
        { text: '던지기 자세 고르기', target: () => r(this.castFormAt) },
      ],
    };
  }

  // ═══════════════════════════════════════════════════
  // 렌더
  // ═══════════════════════════════════════════════════
  private render = (): void => {
    if (!this.scene) return;
    this.closeTooltip();
    this.bodyC.removeAll(true);
    this.rects = [];

    this.drawCharacterBox();

    HEAD_SLOTS.forEach((def, i) => {
      this.drawSlot(def, CENTER_X + i * (S + GAP), HEAD_Y);
    });
    LEFT_SLOTS.forEach((def, i) => this.drawSlot(def, COL_L_X, BODY_Y + i * (S + GAP)));
    RIGHT_SLOTS.forEach((def, i) => this.drawSlot(def, COL_R_X, BODY_Y + i * (S + GAP)));
    LEG_SLOTS.forEach((def, i) => {
      const ly = LEGS_Y + i * (S + GAP);
      this.drawSlot(def, LEG_L_X, ly);
      this.drawSlot(def, LEG_R_X, ly);
    });
    this.drawSlot(WAIST_SLOTS[0], WAIST_L_X, LEGS_Y);
    this.drawSlot(WAIST_SLOTS[1], WAIST_R_X, LEGS_Y);

    this.applyFix();
  };

  /** 가운데 캐릭터 렌더 박스 — 현재 플레이어 스프라이트 + 바닥 그림자 */
  private drawCharacterBox(): void {
    const g = this.scene.add.graphics();
    // 은은한 수직 그라데이션 대용 — 3겹 라운드 박스
    g.fillStyle(0x14161b, 0.96);
    g.fillRect(CENTER_X, BODY_Y, CENTER_W, COL_H);
    g.fillStyle(0x20242b, 0.55);
    g.fillRect(CENTER_X + 6, BODY_Y + 6, CENTER_W - 12, COL_H * 0.55);
    g.lineStyle(1.5, 0x4d5667, 0.9);
    g.strokeRect(CENTER_X, BODY_Y, CENTER_W, COL_H);
    this.bodyC.add(g);

    const cx = CENTER_X + CENTER_W / 2;
    const groundY = BODY_Y + COL_H - 54;

    // 발밑 광원 + 그림자
    const glow = this.scene.add.ellipse(cx, groundY + 6, 132, 34, 0x4d5667, 0.35);
    const shadow = this.scene.add.ellipse(cx, groundY + 8, 74, 18, 0x000000, 0.45);
    this.bodyC.add([glow, shadow]);

    // 캐릭터 렌더 (150차) — 구 `man-idle-front`(외부 실사 축소본)는 138차에 폐기된 옛 캐릭터다.
    //  현행 페이퍼돌 시트를 그대로 쓴다: 장비를 갈아입으면 여기에도 그대로 나타난다.
    //  ⚠ 배율은 **정수**(AGENTS §8 — 비정수 배율은 도트 격자를 무너뜨린다). 셀 32px × 6 = 192px.
    // 355 발밑 바닥 무늬 — 걷기 · 달리기 때 바라보는 쪽의 반대로 흐른다(제자리 + 바닥 흐름 · 사용자 결정)
    this.previewFloor = this.scene.add.graphics();
    this.bodyC.add(this.previewFloor);
    const texKey = ensureCharSheet(this.scene, characterLook(), EQUIP_CHAR_SCALE);
    this.previewSpr = undefined;
    if (this.scene.textures.exists(texKey)) {
      const footPad = (CHAR_CELL - 1 - CHAR_FOOT_Y) * EQUIP_CHAR_SCALE;
      const spr = this.scene.add.image(cx, groundY + footPad, texKey, charFrameName('down', 0))
        .setOrigin(0.5, 1);
      this.bodyC.add(spr);
      this.previewSpr = spr;
      // 355 동작 칸 셋 — 그 동작의 작은 캐릭터 그림(글자 대신 그림 · R15)
      if (isVoxTexture(texKey)) this.drawAnimChips(texKey, cx, BODY_Y + 30);
    }
    // 355 끌어서 돌리기 — 미리보기 칸 위를 좌우로 끌면 45도씩
    const dragHit = this.scene.add.rectangle(cx, groundY - 90, CENTER_W - 8, 200, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    dragHit.on('pointerdown', (p: Phaser.Input.Pointer) => { this.dragX = p.x; this.dragStep = 0; });
    this.bodyC.add(dragHit);
    this.applyPreviewFrame();

    const nameTxt = clampTextWidth(this.scene.add.text(cx, BODY_Y + 12, '착용 현황', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#9CA3B2',
    }).setOrigin(0.5, 0), CENTER_W - 24);
    this.bodyC.add(nameTxt);

    // 착용 요약 (부위 수 / 총 가치)
    const worn = InventoryStore.items.filter((i) => i.equipped);
    const value = worn.reduce((s, i) => s + i.basePrice, 0);
    const sum = clampTextWidth(this.scene.add.text(cx, BODY_Y + COL_H - 30,
      `${worn.length}부위 착용     ${value.toLocaleString()}원`, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#c8a060',
      }).setOrigin(0.5, 0), CENTER_W - 24);
    this.bodyC.add(sum);
  }

  /** 슬롯 하나 — 착용 아이템이 있으면 아이콘, 없으면 흐린 실루엣 + 부위명 */
  private drawSlot(def: EquipSlotDef, sx: number, sy: number): void {
    const item = this.itemOf(def);
    this.rects.push({ def, x: sx, y: sy });

    const box = this.scene.add.graphics();
    this.paintBox(box, sx, sy, !!item, false);
    this.bodyC.add(box);

    if (item) {
      const icon = createItemIcon(this.scene, sx + S / 2, sy + S / 2 - 4, item, 26);
      this.bodyC.add(icon);
      const lbl = clampTextWidth(this.scene.add.text(sx + S / 2, sy + S - 12, def.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '8px', color: '#7fe6b0',
      }).setOrigin(0.5, 0), S - 6);
      this.bodyC.add(lbl);
    } else {
      // 빈 슬롯 고스트 — 16x16 픽셀 아이콘(150차. 구 이모지는 §8-8 위반이었다)
      const ghost = addPixelIcon(this.scene, def.ghost, sx + S / 2, sy + S / 2 - 6, 24)
        ?? this.scene.add.text(sx + S / 2, sy + S / 2 - 6, '', { fontSize: '20px' }).setOrigin(0.5);
      ghost.setAlpha(def.part || def.hand || def.waist ? 0.34 : 0.17);
      const lbl = clampTextWidth(this.scene.add.text(sx + S / 2, sy + S - 13, def.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '8px',
        color: def.part || def.hand || def.waist ? '#596171' : '#33475a',
      }).setOrigin(0.5, 0), S - 6);
      this.bodyC.add([ghost, lbl]);
    }

    const hit = this.scene.add.rectangle(sx + S / 2, sy + S / 2, S, S, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', (p: Phaser.Input.Pointer) => {
      this.tourHovered = def.key;
      this.paintBox(box, sx, sy, !!item, true);
      this.showTooltip(def, item, sx, sy, p);
    });
    hit.on('pointerout', () => {
      this.paintBox(box, sx, sy, !!item, false);
      this.closeTooltip();
    });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.rightButtonDown()) this.unequipSlot(def);
      else if (item) this.setStatus(`${item.name}  ·  ${def.label}`);
      else this.setStatus(`${def.label} — ${def.note}`);
    });
    this.bodyC.add(hit);
  }

  private paintBox(g: Phaser.GameObjects.Graphics, sx: number, sy: number, filled: boolean, hover: boolean): void {
    g.clear();
    g.fillStyle(hover ? 0x292e37 : (filled ? 0x0e2a1e : 0x191c22), filled || hover ? 0.96 : 0.9);
    g.fillRect(sx, sy, S, S);
    const stroke = hover ? 0xe5a93b : (filled ? 0x2f7d5a : 0x343a45);
    g.lineStyle(hover ? 1.8 : 1.2, stroke, filled || hover ? 1 : 0.75);
    g.strokeRect(sx, sy, S, S);
  }

  /** 슬롯에 해당하는 착용 아이템 */
  private itemOf(def: EquipSlotDef): InvItem | undefined {
    if (def.hand) return InventoryStore.getHandEquipped(def.hand);
    if (def.waist) return InventoryStore.getWaistEquipped(def.waist);
    if (def.part) return InventoryStore.getEquipped(def.part);
    return undefined;
  }

  // ═══════════════════════════════════════════════════
  // 툴팁
  // ═══════════════════════════════════════════════════
  private showTooltip(def: EquipSlotDef, item: InvItem | undefined, sx: number, sy: number, _p: Phaser.Input.Pointer): void {
    this.closeTooltip();
    const lines: string[] = [];
    if (item) {
      const detail = buildItemDetail(item);
      detail.rows.slice(0, 3).forEach((r) => lines.push(`${r.label}: ${r.value}`));
    } else {
      lines.push(def.note);
    }
    const title = item ? item.name : `${def.label}${def.pair ? ' (한 쌍)' : ''} — 비어있음`;

    const W = 188;
    const tc = this.scene.add.container(0, 0);
    const t = this.scene.add.text(10, 8, title, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px',
      color: item ? '#F0ECE1' : '#9CA3B2', fontStyle: 'bold',
      wordWrap: { width: W - 20 },
    });
    const b = this.scene.add.text(10, 10 + t.height + 4, lines.join('\n'), {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '9px', color: '#B1B7C2',
      lineSpacing: 4, wordWrap: { width: W - 20 },
    });
    const H = 18 + t.height + 4 + b.height;

    // 슬롯 오른쪽에 붙이되 패널/화면 밖으로 나가지 않게 좌측으로 반전
    let tx = sx + S + 8;
    if (this.x + tx + W > 1272) tx = sx - W - 8;
    let ty = sy;
    if (this.y + ty + H > 712) ty = 712 - this.y - H;

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x121418, 0.98);
    bg.fillRect(0, 0, W, H);
    bg.lineStyle(1.2, 0xc8a060, 0.9);
    bg.strokeRect(0, 0, W, H);

    tc.add([bg, t, b]);
    tc.setPosition(tx, ty);
    this.add(tc);
    this.tooltip = tc;
    this.applyFix();
  }

  private closeTooltip(): void {
    this.tooltip?.destroy();
    this.tooltip = undefined;
  }

  // ═══════════════════════════════════════════════════
  // 장착 / 해제
  // ═══════════════════════════════════════════════════
  private unequipSlot(def: EquipSlotDef): void {
    const item = this.itemOf(def);
    if (!item) return;
    const r = InventoryStore.unequipItem(item.id);
    playSfx(r.ok ? 'unequip' : 'deny');
    if (!r.ok) this.tourUnequipFailed = true;
    this.setStatus(r.ok ? `${item.name} 해제 — 인벤토리로 옮겼습니다.` : r.reason ?? '해제할 수 없습니다.');
    if (r.ok) {
      this.render();
      this.onChanged();
      this.scene.events.emit('inventory-changed');
    }
  }

  /** 인벤토리 드래그 드랍 수신 — 패널 위에 놓였으면 해당 슬롯에 장착 시도 */
  private onInventoryDrop = (item: InvItem, p: Phaser.Input.Pointer, res: InvDropResult): void => {
    if (!this.scene || res.handled) return;
    const lx = p.x - this.x;
    const ly = p.y - this.y;
    if (lx < 0 || ly < 0 || lx > PANEL_W || ly > PANEL_H) return;   // 패널 밖
    res.handled = true;

    const hitDef = this.rects.find((r) => lx >= r.x && lx <= r.x + S && ly >= r.y && ly <= r.y + S)?.def;
    // 슬롯이 아닌 패널 여백에 놓으면 아이템에 맞는 슬롯으로 자동 배정
    const def = hitDef ?? this.autoSlotFor(item);
    if (!def) {
      playSfx('deny');
      res.message = `${item.name} — 장착할 수 있는 부위가 없습니다.`;
      return;
    }
    res.message = this.equipInto(def, item);
    this.render();
    this.setStatus(res.message);   // render()가 슬롯만 다시 그리므로 상태줄은 그 뒤에
    this.onChanged();
  };

  /** 아이템에 맞는 기본 슬롯 (손 도구는 오른손 우선) */
  private autoSlotFor(item: InvItem): EquipSlotDef | undefined {
    if (!item.equippable) return undefined;
    // 373 C 뜰채 · 갸프는 빈 허리 칸 먼저(둘 다 차 있으면 왼쪽을 갈아 끼운다)
    if (item.tool === 'net' || item.tool === 'gaff') return WAIST_SLOTS.find((d) => !InventoryStore.getWaistEquipped(d.waist!)) ?? WAIST_SLOTS[0];
    if (item.tool) return RIGHT_SLOTS.find((d) => d.hand === 'R');
    return this.rects.map((r) => r.def).find((d) => d.part === item.subCategory);
  }

  /** 슬롯에 아이템 장착 — 결과 안내 문구 반환 */
  private equipInto(def: EquipSlotDef, item: InvItem): string {
    if (!item.equippable) return `${item.name}은(는) 착용할 수 없는 아이템입니다.`;
    if (def.waist) {
      const r = InventoryStore.equipWaist(item.id, def.waist);
      playSfx(r.ok ? 'equip' : 'deny');
      return r.ok ? `${item.name} → ${def.label} 착용` : r.reason ?? '찰 수 없습니다.';
    }
    if (def.hand) {
      if (!item.tool) return `${def.label} 슬롯에는 손에 드는 도구만 장착할 수 있습니다.`;
      const r = InventoryStore.equipHand(item.id, def.hand);
      playSfx(r.ok ? 'equip' : 'deny');
      return r.ok ? `${item.name} → ${def.label} 착용` : r.reason ?? '착용할 수 없습니다.';
    }
    if (!def.part) return `${def.label} 슬롯은 준비 중입니다.`;
    if (item.tool) return `${item.name}은(는) 손 슬롯에 장착하세요.`;
    if (item.subCategory !== def.part) return `${def.label} 슬롯에는 ${def.part} 장비만 장착할 수 있습니다.`;
    const r = InventoryStore.equipItem(item.id);
    playSfx(r.ok ? 'equip' : 'deny');
    return r.ok ? `${item.name} → ${def.label} 착용` : r.reason ?? '착용할 수 없습니다.';
  }

  // ═══════════════════════════════════════════════════
  // 체험 가이드 (188차)
  // ═══════════════════════════════════════════════════
  /** 슬롯 key → 화면 사각형 */
  /** 191차 — 프롤로그 코치용 (「릴」 칸 등) */
  slotGuideRect(key: string): Phaser.Geom.Rectangle | null { return this.slotRect(key); }

  private slotRect(key: string): Phaser.Geom.Rectangle | null {
    const r = this.rects.find((x) => x.def.key === key);
    return r ? this.localRect(r.x, r.y, S, S) : null;
  }

  /** 함께 열려 있는 가방 창 (장비창과 나란히 열 수 있다 — 드래그 장착의 전제) */
  private openInventory(): InventoryPanel | undefined {
    return this.scene?.children.list.find((o): o is InventoryPanel => o instanceof InventoryPanel && o.active);
  }

  /**
   * 첫 열기 체험 가이드 — 장비창이 하는 일 = **입고 벗기**. 릴 하나로 직접 해 본다.
   *  - 릴을 이미 끼고 있으면: 우클릭으로 벗기 → 가방 열기 → 끌어다 다시 끼기.
   *  - 릴이 가방에 있으면: 가방 열기 → 끌어다 끼기 → (벗기는 말로만 — 다시 벗기면 낚시를 못 간다).
   *  - 릴이 없거나 가방이 꽉 차 벗을 수 없으면 해당 체험은 건너뛰고 설명만 남긴다.
   */
  private buildTour(): TourOptions {
    const reelWorn = (): boolean => !!InventoryStore.getEquipped('릴');
    const reelInBag = (): boolean => InventoryStore.items.some((i) => i.subCategory === '릴' && i.equippable && !i.equipped);
    const reel = (): Phaser.Geom.Rectangle | null => this.slotRect('reel');
    // 시작 시점에 갈래를 정해 둔다 — skipIf가 진행 중에 뒤집히면 「n / N」 쪽수가 흔들린다
    const plan = { worn: reelWorn(), inBag: reelInBag(), invOpen: !!this.openInventory() };
    const canEquip = plan.worn || plan.inBag;
    return {
      id: 'equipment',
      // 가방이 함께 열려 있으면 두 창을 묶은 바깥에 말풍선을 붙인다(가방 칸을 가리지 않게)
      anchor: () => {
        const inv = this.openInventory();
        const b = this.panelBounds();
        return inv ? Phaser.Geom.Rectangle.Union(b, inv.panelBounds()) : b;
      },
      alive: () => this.active && !!this.scene,
      steps: [
        {
          text: '장비\n걸친 옷과 든 도구',
          target: () => this.panelBounds(),
        },
        {
          text: '내 모습\n입은 대로 바뀐다',
          target: () => this.localRect(CENTER_X, BODY_Y, CENTER_W, COL_H),
        },
        {
          text: '마우스 올리기',
          target: reel,
          onEnter: () => { this.tourHovered = null; },
          wait: () => this.tourHovered === 'reel',
        },
        {
          text: '우클릭',
          target: reel,
          skipIf: () => !plan.worn,
          wait: () => !reelWorn() || this.tourUnequipFailed,
        },
        {
          text: '[I] 가방 열기',
          allowKeys: ['KeyI'],
          skipIf: () => !canEquip || plan.invOpen,
          wait: () => !!this.openInventory() || reelWorn(),
        },
        {
          text: '끌어 놓기',
          target: reel,
          allow: () => [reel(), this.openInventory()?.panelBounds()],
          skipIf: () => !canEquip,
          wait: () => reelWorn() || !this.openInventory(),
        },
        {
          text: '우클릭\n벗은 장비는 가방으로',
          target: reel,
          skipIf: () => plan.worn,
        },
        {
          text: '손 칸\n낚싯대는 여기에 든다',
          target: () => this.slotRect('hand_r'),
        },
      ],
    };
  }

  /**
   * 355 동작 칸(서기 · 걷기 · 달리기) — 칸마다 그 동작 첫 장의 작은 그림. 371 — 쓰리쿼터를 배웠으면 「던지기」 칸 + 자세 고르기.
   * 371(5) — 「첫 캐스팅」을 끝냈어도 「던지기」 칸이 생기고 빠르기를 고른다(자세 줄은 쓰리쿼터를 배운 뒤에만).
   */
  private drawAnimChips(texKey: string, cx: number, y: number): void {
    const learned = (GameState.castThreeQuarterLearned || GameState.castSpeedLearned) && this.scene.textures.get(texKey).has(voxFrameName(2, VOX_SEQ.cast[0]));
    const kinds: ('idle' | 'walk' | 'run' | 'cast')[] = learned ? ['idle', 'walk', 'run', 'cast'] : ['idle', 'walk', 'run'];
    if (!learned && this.previewAnim === 'cast') this.previewAnim = 'idle';
    const CW = 46, CH = 40, GAPX = 8;
    const x0 = cx - (CW * kinds.length + GAPX * (kinds.length - 1)) / 2;
    kinds.forEach((k, i) => {
      const x = x0 + i * (CW + GAPX);
      const on = this.previewAnim === k;
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x3a3020 : 0x1c2027, 1); g.fillRect(x, y, CW, CH);
      g.lineStyle(on ? 2 : 1, on ? 0xd9a441 : 0x4d5667, 1); g.strokeRect(x, y, CW, CH);
      const col = k === 'cast' ? VOX_SEQ.cast[0] + this.castFormBase() + 3 : VOX_SEQ[k][0] + (k === 'idle' ? 0 : 3);
      if (k === 'cast') this.castChipAt = { x, y, w: CW, h: CH };
      // 3배 시트를 1/6로 — 칸 32px(캐릭터 약 26px)
      const ic = this.scene.add.image(x + CW / 2, y + CH - 2, texKey, voxFrameName(2, col)).setOrigin(0.5, 0.86).setScale(1 / 6);
      const hit = this.scene.add.rectangle(x + CW / 2, y + CH / 2, CW, CH, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => { if (this.previewAnim === k) return; this.previewAnim = k; this.previewT = 0; playSfx('tab'); this.render(); });
      this.bodyC.add([g, ic, hit]);
    });
    if (this.previewAnim === 'cast') {
      let yy = y + CH + 6;
      if (GameState.castThreeQuarterLearned) yy = this.drawCastFormChips(cx, yy) + 6;
      if (GameState.castSpeedLearned) this.drawCastSpeedChips(cx, yy);
    }
  }

  /** 371(5) 던지기 빠르기 — 느리게(황동 가까이에서 느려짐 · 기본) / 빠르게(실제 빠르기) */
  private drawCastSpeedChips(cx: number, y: number): number {
    const opts: [boolean, string][] = [[false, '느리게'], [true, '빠르게']];
    const W = 74, H = 20, GAPX = 8, x0 = cx - (W * 2 + GAPX) / 2;
    const lbl = this.scene.add.text(cx, y, '던지기 빠르기', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#9CA3B2' }).setOrigin(0.5, 0);
    this.bodyC.add(lbl);
    const top = y + lbl.height + 2;
    this.castSpeedAt = { x: x0, y, w: W * 2 + GAPX, h: top + H - y };
    opts.forEach(([fast, name], i) => {
      const x = x0 + i * (W + GAPX), on = GameState.castSpeedFast === fast;
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x3a3020 : 0x1c2027, 1); g.fillRect(x, top, W, H);
      g.lineStyle(on ? 2 : 1, on ? 0xd9a441 : 0x4d5667, 1); g.strokeRect(x, top, W, H);
      const t = clampTextWidth(this.scene.add.text(x + W / 2, top + H / 2, name, { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: on ? '#f0d9a0' : '#c9ced8' }).setOrigin(0.5), W - 6);
      const hit = this.scene.add.rectangle(x + W / 2, top + H / 2, W, H, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => { if (on) return; GameState.setCastSpeedFast(fast); playSfx('tab'); this.render(); });
      this.bodyC.add([g, t, hit]);
    });
    return top + H;
  }

  /** 371 던지기 자세 — 둘 중 하나를 골라 둔다(필드에서 던질 때 쓴다) */
  private castFormBase(): number { return GameState.castForm === 'threequarter' ? 6 : 0; }   // 371(2) 자세마다 6장
  private drawCastFormChips(cx: number, y: number): number {
    const forms: ['overhead' | 'threequarter', string][] = [['overhead', '오버헤드'], ['threequarter', '쓰리쿼터']];
    const W = 74, H = 20, GAPX = 8, x0 = cx - (W * 2 + GAPX) / 2;
    const lbl = this.scene.add.text(cx, y, '던지기 자세', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#9CA3B2' }).setOrigin(0.5, 0);
    this.bodyC.add(lbl);
    const top = y + lbl.height + 2;
    this.castFormAt = { x: x0, y, w: W * 2 + GAPX, h: top + H - y };
    forms.forEach(([f, name], i) => {
      const x = x0 + i * (W + GAPX), on = GameState.castForm === f;
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x3a3020 : 0x1c2027, 1); g.fillRect(x, top, W, H);
      g.lineStyle(on ? 2 : 1, on ? 0xd9a441 : 0x4d5667, 1); g.strokeRect(x, top, W, H);
      const t = clampTextWidth(this.scene.add.text(x + W / 2, top + H / 2, name, { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: on ? '#f0d9a0' : '#c9ced8' }).setOrigin(0.5), W - 6);
      const hit = this.scene.add.rectangle(x + W / 2, top + H / 2, W, H, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => { if (on) return; GameState.setCastForm(f); this.previewT = 0; playSfx('tab'); this.render(); });
      this.bodyC.add([g, t, hit]);
    });
    return top + H;
  }

  /** 지금 방향 · 동작 · 시간에 맞는 칸 */
  private applyPreviewFrame(): void {
    const spr = this.previewSpr;
    if (!spr || !spr.active) return;
    const key = spr.texture.key;
    if (!isVoxTexture(key)) return;   // 굽는 동안의 옛 그림은 정면 한 장
    const [c0, n] = this.previewAnim === 'cast' ? [VOX_SEQ.cast[0] + this.castFormBase(), 6] : VOX_SEQ[this.previewAnim];   // 371 고른 자세의 넉 장
    const ms = this.previewAnim === 'idle' ? 300 : this.previewAnim === 'cast' ? 210 : this.previewAnim === 'walk' ? 58 : 40;
    const f = Math.floor(this.previewT / ms) % n;
    spr.setFrame(voxFrameName(this.previewRow, c0 + f));
  }

  private tickPreview(_t: number, dt: number): void {
    if (!this.active || !this.previewSpr?.active) return;
    this.previewT += dt;
    this.applyPreviewFrame();
    const g = this.previewFloor;
    if (!g?.active) return;
    // 바닥 무늬 — 타원 안의 작은 판석 점들. 걷기는 초당 40px · 달리기 80px만큼 바라보는 쪽의 반대로
    const sp = this.previewAnim === 'walk' ? 40 : this.previewAnim === 'run' ? 80 : 0;
    this.floorOff += (sp * dt) / 1000;
    const a = (this.previewRow * Math.PI) / 4;
    const vx = Math.sin(a), vy = Math.cos(a) * 0.5;   // 바닥은 납작하게(빗각)
    const cx = CENTER_X + CENTER_W / 2, cy = BODY_Y + COL_H - 54 + 6;
    const RX = 88, RY = 22, STEP = 16;
    g.clear();
    if (!sp && this.previewAnim === 'idle') { g.fillStyle(0x5a6476, 0.25); }
    const ox = -vx * this.floorOff, oy = -vy * this.floorOff;
    for (let gx = -RX - STEP; gx <= RX + STEP; gx += STEP) {
      for (let gy = -RY - STEP; gy <= RY + STEP; gy += STEP / 2) {
        let px = gx + (((ox % STEP) + STEP) % STEP), py = gy + (((oy % (STEP / 2)) + STEP / 2) % (STEP / 2));
        if (((Math.round((gy + RY + STEP) / (STEP / 2))) & 1) === 1) px += STEP / 2;
        if ((px * px) / (RX * RX) + (py * py) / (RY * RY) > 1) continue;
        const fade = 1 - ((px * px) / (RX * RX) + (py * py) / (RY * RY));
        g.fillStyle(0x7d8799, 0.18 + 0.32 * fade);
        g.fillRect(Math.round(cx + px - 3), Math.round(cy + py - 1), 6, 2);
      }
    }
  }

  private onPreviewDrag(p: Phaser.Input.Pointer): void {
    if (this.dragX === null || !this.active) return;
    if (!p.isDown) { this.dragX = null; return; }
    const step = Math.trunc((p.x - this.dragX) / 24);
    if (step === this.dragStep) return;
    // 오른쪽으로 끌면 돌림판처럼 몸이 화면 오른쪽으로 돈다(아래 → 오른쪽 아래 → 오른쪽 …)
    this.previewRow = (((this.previewRow + (step - this.dragStep)) % 8) + 8) % 8;
    this.dragStep = step;
    this.applyPreviewFrame();
  }

  private onPreviewDragEnd(): void { this.dragX = null; }

  private setStatus(msg: string): void {
    this.statusText.setText(msg);
  }

  override destroy(fromScene?: boolean): void {
    this.scene?.events?.off('inventory-changed', this.render, this);
    this.scene?.events?.off('update', this.tickPreview, this);
    this.scene?.input?.off('pointermove', this.onPreviewDrag, this);
    this.scene?.input?.off('pointerup', this.onPreviewDragEnd, this);
    this.offVox?.();
    this.scene?.events?.off('inventory-drop', this.onInventoryDrop, this);
    super.destroy(fromScene);
  }
}
