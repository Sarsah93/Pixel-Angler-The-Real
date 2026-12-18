/**
 * @file ChumMixBoard.ts
 * @description 407 — 활용(U) 「밑밥 품질」 탭: 1px 그림 + 손으로 개는 밑밥.
 *
 * 사용자 답(407): 탭 전부 1px · 손으로 + 빠른 단추 · 쥐어 보기 + 그림 칸 셋 · 배합 수첩 카드.
 *  - 재료: 오른쪽 재료 칸에서 통으로 끌어다 놓는다(옛 그대로).
 *  - 크릴 으깨기: 섞기 전에 통 속 크릴 덩이를 누른다(으깰수록 찰지고 물속에서 넓게 퍼진다 — core `crush01`).
 *  - 물: 바가지를 누르고 있는 동안 붓는다(떼면 멈춤). 섞은 뒤에는 바닷물을 붓는다(마른 밑밥을 되살림).
 *  - 섞기: 통 안에 원을 그린다(세 바퀴). 치대기: 섞은 반죽을 꾹 누른다(다섯 번까지).
 *  - 쥐어 보기: 한 줌 쥐었다 펴면 덩이 · 부스러짐 · 흘러내림(core `chumSqueezeResult`).
 *  - 그림 칸 셋: 가라앉기 · 퍼짐 · 잡어(core `chumMixProfile`).
 *  - 배합 수첩: 사람에게 배운 배합 카드 — 누르면 가진 재료로 통을 채운다.
 * 옛 「추천 배합」 글 다섯 줄 · 벡터 도형 통 · 회전한 봉투 연출은 걷어냈다(R11 · R15 · 1px).
 */
import Phaser from 'phaser';
import { chumSqueezeResult, itemBaseId, type ChumRecipe } from '@tra/core';
import { CoolerStore, CHUM_KNEAD_MAX, type ChumIngredientKind } from '../store/CoolerStore.js';
import { InventoryStore, refreshCondition, type InvItem } from '../store/InventoryStore.js';
import { knownChumRecipes } from '../store/ChumRecipeBook.js';
import { CHUM_GRAIN_PORTION_G } from '../data/CropItems.js';
import { playSfx } from '../audio/SfxBank.js';
import { worldLabelStyle, WORLD_LABEL_WARN } from './WorldLabel.js';
import { setSlotLabel, SLOT_LABEL_PX } from './SlotLabel.js';
import { qtyWord } from './QtyLabel.js';
import { maybeStartTour, tourSeen, type TourOptions } from './GuideTour.js';
import {
  paintChumTub, ensureChumTool, ensureSqueezeArt, ensureProfileArt, ensureChumGlyph, ensureDropArt,
  chumPileSpot, krillBlockSize, chumMassColor, type ChumTubArtState,
} from './ChumMixArt.js';

/** 통 자리(패널 안 좌표) */
export const CHUM_BOX = { x: 40, y: 120, w: 460, h: 240 };
const TUB_KEY = 'chum407_tub';
/** 섞기에 드는 바퀴 수 */
const STIR_TURNS = 3;
/** 바가지 붓는 빠르기(물 칸 / 초) */
const POUR_RATE = 1.3;

export interface ChumMixBoardOpts {
  /** 패널 왼쪽 위의 화면 자리 */
  origin: () => { x: number; y: number };
  /** 그린 뒤(화면 고정 · 글자 경계) */
  fix: () => void;
  /** 패널 깊이(끌기 그림자용) */
  depth: () => number;
  /** 패널 안 사각형 → 화면 사각형(가이드) */
  localRect: (x: number, y: number, w: number, h: number) => Phaser.Geom.Rectangle;
  panelBounds: () => Phaser.Geom.Rectangle;
  alive: () => boolean;
  /** 패널 너비(오른쪽 칸) */
  panelW: number;
  contentTop: number;
  /** 빵가루가 든 배합을 섞었을 때(경단 지급 — 패널이 한다) */
  onMixed: () => void;
}

interface Mote { x: number; y: number; vx: number; vy: number; life: number; col: number; size: number }

export class ChumMixBoard {
  private readonly root: Phaser.GameObjects.Container;
  private tubImg?: Phaser.GameObjects.Image;
  private gaugeG?: Phaser.GameObjects.Graphics;
  private dipper?: Phaser.GameObjects.Image;
  private streamG?: Phaser.GameObjects.Graphics;
  private cursor?: Phaser.GameObjects.Image;
  private fxG?: Phaser.GameObjects.Graphics;
  private motes: Mote[] = [];
  private pouring = false;
  private stirring = false;
  private stirAcc = 0;
  private stirLast: number | null = null;
  private stirShown = 0;
  private pressAt: { x: number; y: number; t: number } | null = null;
  private dents: { x: number; y: number; k: number }[] = [];
  private squeeze: { kind: 'crumble' | 'hold' | 'drip'; firm: boolean } | null = null;
  private squeezeImg?: Phaser.GameObjects.Image;
  private lastWaterStep = -1;
  private dragItem: InvItem | null = null;
  private ghost?: Phaser.GameObjects.Container;
  private noticeText?: Phaser.GameObjects.Text;
  /** 가이드가 짚을 자리(패널 안 좌표) */
  private invRect = { x: 560, y: 96, w: 496, h: 120 };
  private bookRect = { x: 560, y: 300, w: 496, h: 160 };
  private squeezeBtnRect = { x: 0, y: 0, w: 0, h: 0 };
  private destroyed = false;

  private readonly onMove = (p: Phaser.Input.Pointer): void => this.pointerMove(p);
  private readonly onUp = (p: Phaser.Input.Pointer): void => this.pointerUp(p);
  private readonly onUpdate = (_t: number, dtMs: number): void => this.tick(Math.min(0.1, dtMs / 1000));

  constructor(private readonly scene: Phaser.Scene, parent: Phaser.GameObjects.Container, private readonly opts: ChumMixBoardOpts) {
    this.root = scene.add.container(0, 0);
    parent.add(this.root);
    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp);
    scene.events.on('update', this.onUpdate);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.input.off('pointermove', this.onMove);
    this.scene.input.off('pointerup', this.onUp);
    this.scene.events.off('update', this.onUpdate);
    this.ghost?.destroy();
    this.noticeText?.destroy();
    this.root.destroy();
  }

  // ─────────────────────────────────────────────
  // 그리기
  // ─────────────────────────────────────────────

  private text(x: number, y: number, s: string, size: number, color: string, bold = false): Phaser.GameObjects.Text {
    const t = this.scene.add.text(x, y, s, { fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal' });
    this.root.add(t);
    return t;
  }

  /** 통 안 상태(그림) */
  private tubState(): ChumTubArtState {
    const mixed = CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    return {
      ingredients: CoolerStore.chumIngredients.map((i) => ({ kind: i.kind, itemId: i.itemId })),
      water: CoolerStore.chumWaterNow(), mixed, stir: mixed ? 0 : Math.min(0.999, this.stirAcc / (Math.PI * 2 * STIR_TURNS)),
      knead: CoolerStore.chumKneads / CHUM_KNEAD_MAX, crush: CoolerStore.chumCrush, dents: this.dents,
    };
  }

  private repaintTub(): void {
    const { w, h } = CHUM_BOX;
    paintChumTub(this.scene, TUB_KEY, w, h, this.tubState());
    this.tubImg?.setTexture(TUB_KEY);
    this.drawGauge();
  }

  render(): void {
    this.root.removeAll(true);
    this.tubImg = undefined; this.dipper = undefined; this.cursor = undefined; this.squeezeImg = undefined;
    const { x: bx, y: by, w: bw, h: bh } = CHUM_BOX;
    const mixed = CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    if (!mixed) this.dents = [];

    this.text(bx, this.opts.contentTop + 56,
      mixed ? `남은 밑밥 ${CoolerStore.chumRemaining} / ${CoolerStore.chumMax}주걱` : '밑밥 통', 12, mixed ? '#7FD6A8' : '#ffe28a', true);

    // 통(1px — 1배)
    paintChumTub(this.scene, TUB_KEY, bw, bh, this.tubState());
    this.tubImg = this.scene.add.image(bx, by, TUB_KEY).setOrigin(0, 0);
    this.root.add(this.tubImg);
    const hit = this.scene.add.rectangle(bx + bw / 2, by + bh / 2, bw, bh, 0xffffff, 0.001).setInteractive();
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.tubDown(p));
    this.root.add(hit);

    // 바가지(통 오른쪽 위 밖)
    this.dipper = this.scene.add.image(bx + bw + 2, by + 8, ensureChumTool(this.scene, 'dipper')).setOrigin(0, 0);
    this.dipper.setInteractive({ useHandCursor: true });
    this.dipper.on('pointerdown', () => this.startPour());
    this.root.add(this.dipper);
    this.streamG = this.scene.add.graphics();
    this.fxG = this.scene.add.graphics();
    this.root.add([this.streamG, this.fxG]);

    // 점도 띠 · 치댄 점
    this.gaugeG = this.scene.add.graphics();
    this.root.add(this.gaugeG);
    const gl = this.text(bx, by + bh + 4, '되게', 11, '#c8a070');
    const gr = this.text(bx + 40 + 5 * 37 + 4, by + bh + 4, '질게', 11, '#6a9ac8');
    gl.setVisible(CoolerStore.chumIngredients.length > 0 || mixed); gr.setVisible(gl.visible);
    this.drawGauge();

    // 빠른 단추
    const waterNow = CoolerStore.chumWaterNow();
    const any = CoolerStore.chumIngredients.length > 0 || mixed;
    const btnY = by + bh + 34;
    const bw4 = 104, gap = 11;
    const btns: [string, boolean, () => void][] = [
      [mixed ? '해수 한 칸' : '물 한 칸', any && waterNow < 4.95, () => { if (CoolerStore.addChumWater()) { playSfx('farm_water'); this.squeeze = null; this.repaintTub(); this.render(); } }],
      [mixed ? '치대기' : '섞기', mixed ? CoolerStore.chumKneads < CHUM_KNEAD_MAX : waterNow > 0 && any, () => (mixed ? this.knead(0.5, 0.5) : this.finishMix())],
      ['쥐어 보기', mixed, () => this.doSqueeze()],
      ['비우기', CoolerStore.chumIngredients.length > 0 || CoolerStore.chumWaterAdded || CoolerStore.chumRemaining > 0, () => {
        CoolerStore.resetChumBox(); this.stirAcc = 0; this.squeeze = null; this.dents = []; this.render();
      }],
    ];
    btns.forEach(([label, on, fn], i) => {
      const x = bx + i * (bw4 + gap);
      this.button(x, btnY, bw4, 30, label, on, fn);
      if (i === 2) this.squeezeBtnRect = { x, y: btnY, w: bw4, h: 30 };
    });

    // 쥐어 보기 칸 · 그림 칸 셋
    const sy = btnY + 44;
    this.drawSqueezeBox(bx, sy, mixed);
    if (mixed) this.drawProfile(bx + 124, sy + 8);

    // 오른쪽 — 재료 칸 · 배합 수첩
    const bottom = this.drawInventory(560, this.opts.contentTop + 56, this.opts.panelW - 560 - 24);
    this.drawBook(560, bottom + 12, this.opts.panelW - 560 - 24);

    this.opts.fix();
    this.startTour();
  }

  /** 1px 단추(채운 사각형 테 — 선 긋기 대신) */
  private button(x: number, y: number, w: number, h: number, label: string, on: boolean, fn: () => void): void {
    const g = this.scene.add.graphics();
    g.fillStyle(on ? 0xe5a93b : 0x303540, 1).fillRect(x, y, w, h);
    g.fillStyle(on ? 0x3e4553 : 0x1c1f24, 1).fillRect(x + 1, y + 1, w - 2, h - 2);
    this.root.add(g);
    const t = this.text(x + w / 2, y + h / 2, label, 12, on ? '#F6D58A' : '#5C6474', true).setOrigin(0.5);
    t.setPosition(Math.round(t.x), Math.round(t.y));
    if (!on) return;
    const hit = this.scene.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', fn);
    this.root.add(hit);
  }

  /** 점도 띠 다섯 칸(가운데 황동 테) · 치댄 점 다섯 */
  private drawGauge(): void {
    const g = this.gaugeG;
    if (!g) return;
    g.clear();
    const mixed = CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    if (!(CoolerStore.chumIngredients.length > 0 || mixed)) return;
    const { x: bx, y: by, w: bw, h: bh } = CHUM_BOX;
    const y = by + bh + 8, cw = 34, ch = 10, wx = bx + 40;
    const water = CoolerStore.chumWaterNow();
    for (let i = 0; i < 5; i++) {
      const cx = wx + i * (cw + 3), fill = Math.max(0, Math.min(1, water - i));
      g.fillStyle(i === 2 ? 0xe5a93b : 0x3a4048, 1).fillRect(cx, y, cw, ch);
      g.fillStyle(0x1c1f24, 1).fillRect(cx + 1, y + 1, cw - 2, ch - 2);
      if (fill > 0) g.fillStyle(i < 2 ? 0xc8a070 : i > 2 ? 0x6a9ac8 : 0x8ab8a0, 1).fillRect(cx + 1, y + 1, Math.round((cw - 2) * fill), ch - 2);
    }
    const kx = bx + bw - 5 * 12;
    for (let i = 0; i < CHUM_KNEAD_MAX; i++) {
      g.fillStyle(mixed && i < CoolerStore.chumKneads ? 0xe5a93b : 0x2a2f36, 1).fillRect(kx + i * 12, y + 1, 8, 8);
    }
  }

  private drawSqueezeBox(x: number, y: number, mixed: boolean): void {
    if (!mixed) return;
    const g = this.scene.add.graphics();
    g.fillStyle(0x3a4048, 1).fillRect(x, y, 112, 96);
    g.fillStyle(0x15181d, 1).fillRect(x + 1, y + 1, 110, 94);
    this.root.add(g);
    if (this.squeeze) {
      const key = ensureSqueezeArt(this.scene, this.squeeze.kind, this.squeeze.firm, chumMassColor(CoolerStore.chumIngredients));
      this.squeezeImg = this.scene.add.image(x, y, key).setOrigin(0, 0);
    } else {
      this.squeezeImg = this.scene.add.image(x + 38, y + 29, ensureChumTool(this.scene, 'palm')).setOrigin(0, 0).setAlpha(0.5);
    }
    this.root.add(this.squeezeImg);
  }

  private drawProfile(x: number, y: number): void {
    const pf = CoolerStore.chumProfile();
    const cards: ['sink' | 'spread' | 'zako', number, string][] = [['sink', pf.sink01, '가라앉기'], ['spread', pf.spread01, '퍼짐'], ['zako', pf.zako01, '잡어']];
    cards.forEach(([k, v, label], i) => {
      const cx = x + i * 104;
      const g = this.scene.add.graphics();
      g.fillStyle(0x3a4048, 1).fillRect(cx - 1, y - 1, 98, 54);
      this.root.add(g);
      this.root.add(this.scene.add.image(cx, y, ensureProfileArt(this.scene, k, v)).setOrigin(0, 0));
      this.text(cx + 48, y + 58, label, 11, '#B1B7C2').setOrigin(0.5, 0);
    });
  }

  /** 재료 칸(1px 재료 그림) — 아래 끝 y를 돌려준다 */
  private drawInventory(x: number, y: number, w: number): number {
    const locked = CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    this.text(x + 2, y, '밑밥 재료', 12, locked ? '#9CA3B2' : '#ffe28a', true);
    const items = InventoryStore.items.filter((i) => i.chumKind && i.qty > 0 && (i.category === 'consumable' || i.category === 'food'));
    const cw = 92, chH = 78, gap = 6, top = y + 22;
    const kindLabel: Record<ChumIngredientKind, string> = { powder: '파우더', krill: '냉동 크릴', grain: '곡물' };
    items.forEach((item, idx) => {
      const cx = x + (idx % 5) * (cw + gap), cy = top + Math.floor(idx / 5) * (chH + gap);
      const g = this.scene.add.graphics();
      g.fillStyle(0x2f7d5a, 1).fillRect(cx, cy, cw, chH);
      g.fillStyle(locked ? 0x14181a : 0x0e2a1e, 1).fillRect(cx + 1, cy + 1, cw - 2, chH - 2);
      this.root.add(g);
      const img = this.scene.add.image(cx + cw / 2 - 16, cy + 8, ensureChumGlyph(this.scene, item.id, item.chumKind!)).setOrigin(0, 0);
      if (locked) img.setAlpha(0.45);
      this.root.add(img);
      const nm = setSlotLabel(this.scene.add.text(cx + cw / 2, cy + chH - 26, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${SLOT_LABEL_PX}px`, color: '#F0ECE1',
      }).setOrigin(0.5, 0), item.name, cw - 8);
      const kd = this.text(cx + cw / 2, cy + chH - 13, kindLabel[item.chumKind!], 9, '#A6ACB9').setOrigin(0.5, 0);
      const q = this.scene.add.text(cx + cw - 5, cy + 4, qtyWord(item, item.qty), {
        fontFamily: 'monospace', fontSize: '10px', color: '#ffe28a', fontStyle: 'bold',
      }).setOrigin(1, 0);
      this.root.add([nm, kd, q]);
      if (locked) return;
      const hit = this.scene.add.rectangle(cx + cw / 2, cy + chH / 2, cw, chH, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.startDrag(item, p));
      this.root.add(hit);
    });
    const rows = Math.max(1, Math.ceil(items.length / 5));
    if (items.length === 0) this.text(x + w / 2, top + 30, '밑밥 재료가 없다', 11, '#868FA0').setOrigin(0.5);
    const bottom = top + rows * (chH + gap);
    this.invRect = { x, y: top, w, h: rows * (chH + gap) };
    return bottom;
  }

  /** 배합 수첩 — 카드 두 줄 */
  private drawBook(x: number, y: number, w: number): void {
    this.text(x + 2, y, '배합 수첩', 12, '#ffe28a', true);
    const recipes = knownChumRecipes();
    const cw = Math.floor((w - 8) / 2), ch = 72, top = y + 22;
    const locked = CoolerStore.chumMixed || CoolerStore.chumRemaining > 0 || CoolerStore.chumIngredients.length > 0;
    recipes.forEach((r, i) => {
      const cx = x + (i % 2) * (cw + 8), cy = top + Math.floor(i / 2) * (ch + 6);
      const have = r.items.map((it) => this.ownedFor(it.itemId));
      const anyHave = have.some((n) => n > 0);
      const on = anyHave && !locked;
      const g = this.scene.add.graphics();
      g.fillStyle(on ? 0x8a6a3a : 0x3a4048, 1).fillRect(cx, cy, cw, ch);
      g.fillStyle(0x1e1a14, 1).fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
      this.root.add(g);
      this.text(cx + 8, cy + 6, r.nameKo, 12, on ? '#F6D58A' : '#8a8f98', true);
      // 물 칸 · 치대기
      for (let d = 0; d < 5; d++) this.root.add(this.scene.add.image(cx + cw - 60 + d * 9, cy + 7, ensureDropArt(this.scene, d < r.water)).setOrigin(0, 0));
      r.items.forEach((it, j) => {
        const gx = cx + 8 + j * 52, gy = cy + 30;
        const base = it.itemId === 'inv_chum_krill_block' ? 'krill' : it.itemId.includes('corn') || it.itemId.includes('apmac') ? 'grain' : 'powder';
        const img = this.scene.add.image(gx, gy, ensureChumGlyph(this.scene, it.itemId, base, 32)).setOrigin(0, 0);
        img.setAlpha(have[j]! > 0 ? 1 : 0.3);
        this.root.add(img);
        this.text(gx + 33, gy + 18, `×${it.qty}`, 11, have[j]! >= it.qty ? '#E8E2D2' : have[j]! > 0 ? '#e0a060' : '#5C6474');
      });
      if (!on) return;
      const hit = this.scene.add.rectangle(cx + cw / 2, cy + ch / 2, cw, ch, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.fillFrom(r));
      this.root.add(hit);
    });
    this.bookRect = { x, y: top, w, h: Math.ceil(recipes.length / 2) * (ch + 6) };
  }

  // ─────────────────────────────────────────────
  // 재료 넣기(끌어다 놓기 · 수첩)
  // ─────────────────────────────────────────────

  /** 그 재료로 쓸 수 있는 가방 아이템(얼지 않은 것 · 상하지 않은 것) */
  private usable(baseId: string): InvItem[] {
    const ids = baseId === 'inv_chum_krill_block' ? ['inv_chum_krill_block_thawed', 'inv_chum_krill_block'] : [baseId];
    return InventoryStore.items.filter((i) => {
      if (!ids.includes(itemBaseId(i.id)) || i.qty <= 0) return false;
      refreshCondition(i);
      return i.condition !== 'spoiled' && !(i.chumKind === 'krill' && i.condition === 'frozen');
    });
  }

  private ownedFor(baseId: string): number {
    return this.usable(baseId).reduce((s, i) => s + i.qty, 0);
  }

  /** 배합 수첩 카드 — 가진 만큼 통에 넣는다 */
  private fillFrom(r: ChumRecipe): void {
    let added = 0;
    for (const it of r.items) {
      for (let k = 0; k < it.qty; k++) {
        const src = this.usable(it.itemId)[0];
        if (!src || !src.chumKind || !InventoryStore.removeQty(src.id, 1)) break;
        CoolerStore.addChumIngredient(src.chumKind, src.name, src.id);
        added++;
      }
    }
    if (!added) { playSfx('deny'); this.notice('재료가 없다'); return; }
    playSfx('farm_fertilize');
    this.scene.events.emit('inventory-changed');
    this.render();
  }

  private startDrag(item: InvItem, p: Phaser.Input.Pointer): void {
    if (CoolerStore.chumMixed || CoolerStore.chumRemaining > 0) return;
    this.dragItem = item;
    const ghost = this.scene.add.container(p.x, p.y).setDepth(this.opts.depth() + 20).setScrollFactor(0);
    ghost.add(this.scene.add.image(0, 0, ensureChumGlyph(this.scene, item.id, item.chumKind!)).setScrollFactor(0));
    ghost.add(this.scene.add.text(0, 24, item.name, worldLabelStyle(10)).setOrigin(0.5).setScrollFactor(0));
    this.ghost = ghost;
  }

  private finishDrag(p: Phaser.Input.Pointer): void {
    const item = this.dragItem;
    this.dragItem = null;
    this.ghost?.destroy();
    this.ghost = undefined;
    if (!item) return;
    const l = this.local(p);
    const { x: bx, y: by, w: bw, h: bh } = CHUM_BOX;
    if (l.x < bx || l.x > bx + bw || l.y < by || l.y > by + bh) return;
    if (CoolerStore.chumMixed || CoolerStore.chumRemaining > 0 || !item.chumKind) return;
    // 229차 — 급랭 백크릴은 녹기 전엔 밑밥에 못 갠다 · 상한 것도 안 된다
    refreshCondition(item);
    if (item.chumKind === 'krill' && item.condition === 'frozen') { playSfx('deny'); this.notice('꽁꽁 얼어 있다'); return; }
    if (item.condition === 'spoiled') { playSfx('deny'); this.notice('상했다'); return; }
    // 284차 — g으로 세는 낟알(보리)은 한 번에 한 줌(200g)
    const use = item.unitG ? Math.ceil(CHUM_GRAIN_PORTION_G / item.unitG) : 1;
    if (item.qty < use) { playSfx('deny'); this.notice(`${CHUM_GRAIN_PORTION_G}g은 있어야 한 줌`); return; }
    if (!InventoryStore.removeQty(item.id, use)) return;
    CoolerStore.addChumIngredient(item.chumKind, item.name, item.id);
    playSfx(item.chumKind === 'krill' ? 'item_drop' : 'farm_fertilize');
    this.scene.events.emit('inventory-changed');
    this.burst(l.x, l.y, item.chumKind === 'krill' ? 0xe8a094 : item.chumKind === 'grain' ? 0xd2ae74 : 0xb06040, 18);
    this.render();
  }

  /** 통 위 한 줄(흰 테 · 경고색) — 먼저 뜬 줄은 지운다 */
  private notice(msg: string): void {
    const prev = this.noticeText;
    if (prev) { this.scene.tweens.killTweensOf(prev); prev.destroy(); }
    const { x: bx, y: by, w: bw } = CHUM_BOX;
    const t = this.scene.add.text(bx + bw / 2, by - 6, msg, worldLabelStyle(12, { ink: WORLD_LABEL_WARN })).setOrigin(0.5, 1);
    this.root.add(t);
    this.noticeText = t;
    this.opts.fix();
    this.scene.tweens.add({ targets: t, alpha: 0, delay: 1600, duration: 400, onComplete: () => { t.destroy(); if (this.noticeText === t) this.noticeText = undefined; } });
  }

  // ─────────────────────────────────────────────
  // 손 동작
  // ─────────────────────────────────────────────

  private local(p: Phaser.Input.Pointer): { x: number; y: number } {
    const o = this.opts.origin();
    return { x: p.x - o.x, y: p.y - o.y };
  }

  /** 통 누름 — 크릴 덩이면 으깨기, 섞기 전이면 젓기 시작, 섞였으면 치대기 */
  private tubDown(p: Phaser.Input.Pointer): void {
    const l = this.local(p);
    const tx = l.x - CHUM_BOX.x, ty = l.y - CHUM_BOX.y;
    const mixed = CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    if (mixed) {
      if (CoolerStore.chumKneads >= CHUM_KNEAD_MAX) { playSfx('deny'); return; }
      this.pressAt = { x: tx, y: ty, t: 0 };
      this.showCursor('palmOpen', l.x, l.y);
      return;
    }
    if (!CoolerStore.chumIngredients.length) return;
    // 크릴 덩이?
    if (CoolerStore.chumCrush < 1) {
      const b = krillBlockSize(CoolerStore.chumCrush);
      const onKrill = CoolerStore.chumIngredients.some((ing, i) => {
        if (ing.kind !== 'krill') return false;
        const s = chumPileSpot(i, CHUM_BOX.w, CHUM_BOX.h);
        return Math.abs(tx - s.x) <= b.w / 2 + 4 && Math.abs(ty - s.y) <= b.h / 2 + 4;
      });
      if (onKrill && CoolerStore.crushChumKrill(0.2)) {
        playSfx('item_drop');
        this.burst(l.x, l.y, 0xe8a094, 10);
        this.showCursor('fist', l.x, l.y, 160);
        this.repaintTub();
        return;
      }
    }
    if (CoolerStore.chumWaterNow() <= 0) { playSfx('deny'); this.notice('물부터'); return; }
    this.stirring = true;
    this.stirLast = null;
    this.showCursor('paddle', l.x, l.y);
  }

  private pointerMove(p: Phaser.Input.Pointer): void {
    this.ghost?.setPosition(p.x, p.y);
    if (!this.stirring && !this.pressAt) return;
    const l = this.local(p);
    this.cursor?.setPosition(Math.round(l.x), Math.round(l.y));
    if (!this.stirring) return;
    const cx = CHUM_BOX.x + CHUM_BOX.w / 2, cy = CHUM_BOX.y + CHUM_BOX.h / 2;
    const dx = (l.x - cx) / (CHUM_BOX.w / 2), dy = (l.y - cy) / (CHUM_BOX.h / 2);
    if (Math.hypot(dx, dy) < 0.12) { this.stirLast = null; return; }
    const a = Math.atan2(dy, dx);
    if (this.stirLast != null) {
      let d = a - this.stirLast;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      this.stirAcc += Math.abs(d);
      if (Math.abs(d) > 0.05 && Math.random() < 0.08) playSfx('knife_gut', { pitch: 0.6 });
    }
    this.stirLast = a;
    const prog = this.stirAcc / (Math.PI * 2 * STIR_TURNS);
    if (prog >= 1) { this.stirring = false; this.hideCursor(); this.finishMix(); return; }
    if (prog - this.stirShown >= 0.08) { this.stirShown = prog; this.repaintTub(); }
  }

  private pointerUp(p: Phaser.Input.Pointer): void {
    if (this.dragItem) this.finishDrag(p);
    if (this.pouring) this.stopPour();
    if (this.stirring) { this.stirring = false; this.hideCursor(); }
    if (this.pressAt) {
      const at = this.pressAt;
      this.pressAt = null;
      this.hideCursor();
      this.knead(at.x / CHUM_BOX.w, at.y / CHUM_BOX.h);
    }
  }

  /** 치대기 한 번(눌린 자리에 손바닥 자국) */
  private knead(fx: number, fy: number): void {
    if (!CoolerStore.kneadChum()) return;
    playSfx('knife_gut', { pitch: 0.7 });
    const ix = Math.max(0.08, Math.min(0.92, (fx * CHUM_BOX.w - 22) / (CHUM_BOX.w - 44)));
    const iy = Math.max(0.1, Math.min(0.9, (fy * CHUM_BOX.h - 24) / (CHUM_BOX.h - 44)));
    this.dents.push({ x: ix, y: iy, k: 1 });
    if (this.dents.length > 6) this.dents.shift();
    this.squeeze = null;
    this.render();
  }

  /** 섞기 끝(원 세 바퀴 · 또는 빠른 단추) */
  private finishMix(): void {
    if (CoolerStore.chumMixed || !CoolerStore.chumIngredients.length) return;
    playSfx('knife_gut', { pitch: 0.8 });
    CoolerStore.completeChumMix();
    this.stirAcc = 0; this.stirShown = 0;
    this.opts.onMixed();
    this.render();
  }

  private startPour(): void {
    const any = CoolerStore.chumIngredients.length > 0 || CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    if (!any) { playSfx('deny'); this.notice('재료부터'); return; }
    if (CoolerStore.chumWaterNow() >= 4.95) { playSfx('deny'); return; }
    this.pouring = true;
    this.dipper?.setTexture(ensureChumTool(this.scene, 'dipperPour'));
    playSfx('farm_water');
  }

  private stopPour(): void {
    this.pouring = false;
    this.dipper?.setTexture(ensureChumTool(this.scene, 'dipper'));
    this.streamG?.clear();
    this.squeeze = null;
    this.render();
  }

  private showCursor(kind: 'paddle' | 'palmOpen' | 'fist', x: number, y: number, lifeMs = 0): void {
    this.hideCursor();
    const c = this.scene.add.image(Math.round(x), Math.round(y), ensureChumTool(this.scene, kind)).setOrigin(0.5, kind === 'paddle' ? 0.85 : 0.5);
    this.root.add(c);
    this.cursor = c;
    this.opts.fix();
    if (lifeMs > 0) this.scene.time.delayedCall(lifeMs, () => { if (this.cursor === c) this.hideCursor(); });
  }

  private hideCursor(): void {
    this.cursor?.destroy();
    this.cursor = undefined;
  }

  /** 1px 알갱이 튐 */
  private burst(x: number, y: number, col: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 60;
      this.motes.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.5 + Math.random() * 0.3, col, size: Math.random() < 0.3 ? 2 : 1 });
    }
  }

  // ─────────────────────────────────────────────
  // 쥐어 보기
  // ─────────────────────────────────────────────

  private doSqueeze(): void {
    const r = chumSqueezeResult(CoolerStore.chumMixState());
    this.squeeze = { kind: r.kind, firm: r.firm };
    playSfx('knife_gut', { pitch: 0.5 });
    this.render();
    // 쥔 주먹 → 펴기
    const img = this.squeezeImg;
    if (!img) return;
    const x = img.x, y = img.y;
    img.setVisible(false);
    const fist = this.scene.add.image(x + 34, y + 28, ensureChumTool(this.scene, 'fist')).setOrigin(0, 0);
    this.root.add(fist);
    this.opts.fix();
    this.scene.time.delayedCall(450, () => {
      fist.destroy();
      if (this.destroyed || !img.active) return;
      img.setVisible(true);
      const col = chumMassColor(CoolerStore.chumIngredients);
      if (r.kind === 'crumble') for (let i = 0; i < 16; i++) this.motes.push({ x: x + 40 + Math.random() * 36, y: y + 62, vx: (Math.random() - 0.5) * 20, vy: 10 + Math.random() * 20, life: 0.6, col, size: 1 });
      if (r.kind === 'drip') for (let i = 0; i < 6; i++) this.motes.push({ x: x + 39 + (i % 3) * 16, y: y + 90, vx: 0, vy: 20 + i * 4, life: 0.5, col, size: 2 });
    });
  }

  // ─────────────────────────────────────────────
  // 한 프레임
  // ─────────────────────────────────────────────

  private tick(dt: number): void {
    if (this.destroyed || !this.opts.alive()) return;
    // 바가지 붓기
    if (this.pouring) {
      const added = CoolerStore.pourChumWater(dt * POUR_RATE);
      const w = CoolerStore.chumWaterNow();
      const step = Math.floor(w * 4);
      if (step !== this.lastWaterStep) { this.lastWaterStep = step; this.repaintTub(); }
      this.drawStream();
      if (added <= 0 || w >= 4.99) { playSfx('deny'); this.stopPour(); }
    }
    // 알갱이
    const g = this.fxG;
    if (g) {
      g.clear();
      this.motes = this.motes.filter((m) => (m.life -= dt) > 0);
      for (const m of this.motes) {
        m.vy += 260 * dt; m.x += m.vx * dt; m.y += m.vy * dt;
        g.fillStyle(m.col, 1).fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
      }
    }
  }

  /** 바가지에서 통으로 흐르는 물줄기(1px 점) */
  private drawStream(): void {
    const g = this.streamG, d = this.dipper;
    if (!g || !d) return;
    g.clear();
    const x0 = d.x + 3, y0 = d.y + 20, x1 = CHUM_BOX.x + CHUM_BOX.w - 70, y1 = CHUM_BOX.y + 70;
    const t = this.scene.time.now / 1000;
    for (let i = 0; i < 26; i++) {
      const u = ((i / 26) + t * 2.2) % 1;
      const x = Math.round(x0 + (x1 - x0) * u), y = Math.round(y0 + (y1 - y0) * u * u);
      g.fillStyle(i % 3 === 0 ? 0xd8f0ff : 0x6aaed6, 1).fillRect(x, y, 1, 2);
    }
  }

  // ─────────────────────────────────────────────
  // 첫 열기 가이드(가리킴 — R15)
  // ─────────────────────────────────────────────

  private tourAsked = false;

  private startTour(): void {
    if (this.tourAsked || tourSeen('chum_mix_407')) return;
    this.tourAsked = true;
    const L = (r: { x: number; y: number; w: number; h: number }): Phaser.Geom.Rectangle => this.opts.localRect(r.x, r.y, r.w, r.h);
    const tub = (): Phaser.Geom.Rectangle => L(CHUM_BOX);
    const mixed = (): boolean => CoolerStore.chumMixed || CoolerStore.chumRemaining > 0;
    maybeStartTour(this.scene, (): TourOptions | null => {
      if (!this.opts.alive()) return null;
      return {
        id: 'chum_mix_407',
        anchor: () => this.opts.panelBounds(),
        alive: () => !this.destroyed && this.opts.alive(),
        steps: [
          { text: '재료를 통에', target: () => L(this.invRect), allow: () => [L(this.invRect), tub()], wait: () => CoolerStore.chumIngredients.length > 0, skipIf: () => CoolerStore.chumIngredients.length > 0 || mixed() },
          { text: '바가지 꾹', target: () => (this.dipper ? this.opts.localRect(this.dipper.x, this.dipper.y, 60, 44) : null), wait: () => CoolerStore.chumWaterNow() > 0, skipIf: () => mixed() || CoolerStore.chumWaterNow() > 0 },
          { text: '통 안에 원', target: tub, wait: () => mixed(), skipIf: () => mixed() },
          { text: '꾹꾹 치대기', target: tub, wait: () => CoolerStore.chumKneads >= 2 },
          { text: '쥐어 보기', target: () => L(this.squeezeBtnRect), wait: () => this.squeeze != null },
          { text: '배합 수첩', target: () => L(this.bookRect) },
        ],
      };
    });
  }
}
